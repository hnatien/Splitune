"""Guitar notes from the guitar-fl CRNN with their strings from Guitab E25 (torch island).

2026-12-17 (eval/results/p2g/2026-12-18-guitar-fl.md): the onset/offset-regression CRNN of
kong.py with Riley's `guitar-fl.pth` hears amped electric guitar better than Guitab, but it names
pitches only, and the tab needs a string per note. E25 answers that for a note it did not extract
itself: its posterior for the fret that plays the note's pitch on each string, over the note's
first frames (guitab.pitch_string_probs). A CRNN note E25 also found (same pitch, onsets within
`fl_match_ms`) takes E25's own string probabilities. music-core's fret DP then uses the cue as it
does for Guitab's notes.

Everything else stays Guitab's: A4 compensation (the CRNN hears the same retuned audio) and bends
from Basic Pitch's contour. The CRNN runs on the graphics card while the other two run on the CPU.
"""

from __future__ import annotations

import math
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from typing import Any

import numpy as np
from numpy.typing import NDArray
from splitune_ml_core import contracts

from . import guitab, kong, tuning
from .guitab import GUITAB_DEFAULTS
from .transcribers import A4_MIN_CENTS, NoteEvent, get

GUITAB_FL_DEFAULTS: dict[str, Any] = {
    **GUITAB_DEFAULTS,
    # Fit split of P2g, hard stems (15 combinations): onset 0.5 gives the best mean onset F1 of
    # the three sources (0.763; 0.739 at the checkpoint's 0.3) and frame 0.3 the best note ends.
    "fl_onset_threshold": 0.5,
    "fl_offset_threshold": 0.3,
    "fl_frame_threshold": 0.3,
    "fl_match_ms": 50.0,
    "batch": 8,
}


# A note's confidence from the CRNN's own score and E25's for the same note: a logistic fitted on
# P2g's fit split, hard stems, the three sources weighing the same. Two models agreeing says more
# than one model's score: held-out AUROC of a right note 0.848 -> 0.889, and the wrong notes it
# marks doubtful (under 0.4) 32% -> 44% (2027-01-01).
AGREED_WEIGHTS = (2.463, -1.409, 4.428, -2.369)  # log-odds of the CRNN's, heard by E25, E25's, bias
# Basic Pitch's bent notes that the CRNN missed: 42 of 54 were right, whatever their own score.
BENT_CONFIDENCE = 0.78


def agreed_confidence(own: float, other: float | None) -> float:
    """`own` is the CRNN's score, `other` E25's for the same pitch and onset (None: not heard)."""
    p = min(max(own, 1e-4), 1 - 1e-4)
    w = AGREED_WEIGHTS
    z = w[0] * math.log(p / (1 - p)) + w[3]
    if other is not None:
        z += w[1] + w[2] * other
    return round(1 / (1 + math.exp(-z)), 4)


def with_strings(
    heard: list[NoteEvent],
    own: list[NoteEvent],
    tab: NDArray[np.float32],
    stretch: float,
    frames: int,
    match_s: float,
) -> list[NoteEvent]:
    """`heard` (the CRNN's notes, real pitch and time) with the two models' agreed confidence and
    string probabilities: those of the
    E25 note at the same pitch and onset, else E25's posterior for the pitch at the onset. `tab`
    is E25's posterior on audio stretched by `stretch`."""
    by_pitch: dict[int, list[NoteEvent]] = {}
    for note in own:
        by_pitch.setdefault(note.pitch_midi, []).append(note)
    out: list[NoteEvent] = []
    for note in heard:
        twins = [
            t for t in by_pitch.get(note.pitch_midi, []) if abs(t.onset_s - note.onset_s) <= match_s
        ]
        if twins:
            probs = min(twins, key=lambda t: abs(t.onset_s - note.onset_s)).string_probs
        else:
            start = max(0, round(note.onset_s * guitab.FPS * stretch))
            probs = guitab.pitch_string_probs(tab, start, note.pitch_midi, frames)
        out.append(
            NoteEvent(
                onset_s=note.onset_s,
                offset_s=note.offset_s,
                pitch_midi=note.pitch_midi,
                velocity=note.velocity,
                confidence_raw=agreed_confidence(
                    note.confidence_raw,
                    max((t.confidence_raw for t in twins), default=None),
                ),
                string_probs=probs if probs and any(probs) else None,
            )
        )
    return out


class GuitabFl:
    name = "guitab_fl"
    record = kong.GUITAR_RECORD
    defaults = GUITAB_FL_DEFAULTS

    def model_ref(self) -> contracts.ModelRef:
        return self.crnn().model_ref()

    @staticmethod
    def crnn() -> kong.KongGuitar:
        found = get("kong_guitar")
        assert isinstance(found, kong.KongGuitar)
        return found

    @staticmethod
    def tabber() -> guitab.Guitab:
        found = get("guitab")
        assert isinstance(found, guitab.Guitab)
        return found

    def warm(self) -> None:
        for model in (self.crnn(), self.tabber(), get("basic_pitch")):
            model.warm()

    def heard(self, mono: NDArray[np.float32], params: dict[str, Any]) -> list[NoteEvent]:
        """The CRNN's notes in the recording's own time and pitch."""
        cents = float(params.get("a4_cents") or 0.0)
        audio, stretch = mono, 1.0
        if abs(cents) >= A4_MIN_CENTS:
            audio, stretch = tuning.retuned(mono, cents)
        decoding = {
            **kong.KONG_DEFAULTS,
            "onset_threshold": params["fl_onset_threshold"],
            "offset_threshold": params["fl_offset_threshold"],
            "frame_threshold": params["fl_frame_threshold"],
            "batch": params["batch"],
        }
        return [
            NoteEvent(
                onset_s=e.onset_s / stretch,
                offset_s=e.offset_s / stretch,
                pitch_midi=e.pitch_midi,
                velocity=e.velocity,
                confidence_raw=e.confidence_raw,
            )
            for e in self.crnn().transcribe(audio, decoding)
        ]

    def transcribe(self, mono: NDArray[np.float32], params: dict[str, Any]) -> list[NoteEvent]:
        tabber = self.tabber()
        with ThreadPoolExecutor(max_workers=2) as cpu:
            posteriors = cpu.submit(tabber.posteriors, mono, float(params.get("a4_cents") or 0.0))
            bends = cpu.submit(tabber.bend_pass, mono, params) if params["bends"] else None
            heard = self.heard(mono, params)
            tab, onset, stretch = posteriors.result()
            bent = [e for e in bends.result() if e.bend_cents] if bends is not None else []
        own = tabber.events(tab, onset, stretch, params)
        notes = with_strings(
            heard,
            own,
            tab,
            stretch,
            int(params["fret_frames"]),
            float(params["fl_match_ms"]) / 1000.0,
        )
        if not params["string_cue"]:
            notes = [
                NoteEvent(n.onset_s, n.offset_s, n.pitch_midi, n.velocity, n.confidence_raw)
                for n in notes
            ]
        if not bent:
            return notes
        bent = [replace(b, confidence_raw=BENT_CONFIDENCE) for b in bent]
        return guitab.with_bends(notes, bent, own)
