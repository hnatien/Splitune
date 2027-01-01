"""Sung notes (23 Phases 2 and 4): one note at a time, cut from the pitch curve or by GAME's
boundary model, each with a confidence read off the curve. numpy only; the models load in
`transcribers`.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.ndimage import (  # pyright: ignore[reportMissingTypeStubs]
    median_filter as _median_filter,  # pyright: ignore[reportUnknownVariableType]
)

from .f0 import Curve

GAME_RATE = 44100
# GAME reads one stretch of singing at a time: stretches part at rests and stay under this.
GAME_MAX_S = 24.0
GAME_PAD_S = 0.15


@dataclass(frozen=True)
class SungNote:
    onset_s: float
    offset_s: float
    pitch_midi: int
    confidence_raw: float


def median_line(values: NDArray[np.float64], size: int) -> NDArray[np.float64]:
    return np.asarray(
        _median_filter(values, size=size, mode="nearest"),  # pyright: ignore[reportUnknownArgumentType]
        dtype=np.float64,
    )


def midi(hz: NDArray[np.float32]) -> NDArray[np.float64]:
    return 69.0 + 12.0 * np.log2(np.maximum(hz.astype(np.float64), 1e-6) / 440.0)


def voiced_mask(
    voicing: NDArray[np.float32], on: float, off: float, bridge: int, shortest: int
) -> NDArray[np.bool_]:
    """Voicing with hysteresis: a run starts above `on` and lasts while above `off`. Gaps of up
    to `bridge` frames inside singing close; runs under `shortest` frames go."""
    n = len(voicing)
    mask = np.zeros(n, dtype=np.bool_)
    active = False
    for i in range(n):
        active = voicing[i] >= (off if active else on)
        mask[i] = active
    # Grow each run back over the frames that led up to its `on` crossing.
    for i in range(n - 2, -1, -1):
        if mask[i + 1] and not mask[i] and voicing[i] >= off:
            mask[i] = True
    for a, b in runs(~mask):
        if a > 0 and b < n and b - a <= bridge:
            mask[a:b] = True
    for a, b in runs(mask):
        if b - a < shortest:
            mask[a:b] = False
    return mask


def runs(mask: NDArray[np.bool_]) -> list[tuple[int, int]]:
    """[start, end) of each run of True."""
    if len(mask) == 0:
        return []
    edges = np.flatnonzero(np.diff(np.concatenate(([False], mask, [False])).astype(np.int8)))
    return [(int(a), int(b)) for a, b in zip(edges[::2], edges[1::2], strict=True)]


def smooth_octaves(pitch: NDArray[np.float64], mask: NDArray[np.bool_]) -> NDArray[np.float64]:
    """Folds a short octave jump back onto the line round it: a stretch under 120 ms that sits
    10 to 14 semitones off both neighbours."""
    out = pitch.copy()
    for a, b in runs(mask):
        if b - a < 6:
            continue
        local = median_line(out[a:b], 25)
        jump = out[a:b] - local
        up = (jump > 10) & (jump < 14)
        down = (jump < -10) & (jump > -14)
        for flagged, shift in ((up, -12.0), (down, 12.0)):
            for c, d in runs(flagged):
                if d - c <= 12:
                    out[a + c : a + d] += shift
    return out


def tuning_offset(pitch: NDArray[np.float64], voicing: NDArray[np.float32], floor: float) -> float:
    """How far the singing sits from the semitone grid, in semitones (-0.5..0.5): the circular
    mean of the sure frames' distance to the nearest semitone. A recording tuned off A440, or a
    singer steadily flat, rounds to the notes meant instead of the ones below."""
    sure = pitch[voicing >= floor]
    if len(sure) < 50:
        return 0.0
    angles = 2.0 * np.pi * (sure - np.round(sure))
    strength = float(np.hypot(np.mean(np.cos(angles)), np.mean(np.sin(angles))))
    if strength < 0.15:  # spread evenly between the semitones: no grid to find
        return 0.0
    return float(np.arctan2(np.mean(np.sin(angles)), np.mean(np.cos(angles))) / (2.0 * np.pi))


def settled(line: NDArray[np.float64], how: str) -> float:
    """The pitch a note settles on. "median": of every frame. "late": of the frames after the
    first third (a voice scoops up into a note). "mode": the densest quarter-semitone of the
    frames, read to a tenth."""
    if how == "late" and len(line) >= 6:
        return float(np.median(line[len(line) // 3 :]))
    if how == "mode" and len(line) >= 6:
        grid = np.round(line * 10.0) / 10.0
        values, counts = np.unique(grid, return_counts=True)
        density = np.array([counts[np.abs(values - v) <= 0.25].sum() for v in values])
        best = values[int(np.argmax(density))]
        return float(np.median(line[np.abs(line - best) <= 0.25]))
    return float(np.median(line))


def confidence(pitch: NDArray[np.float64], voicing: NDArray[np.float32], note: int) -> float:
    """Mean voicing times the share of the note's frames within half a semitone of its pitch."""
    if len(pitch) == 0:
        return 0.0
    steady = float(np.mean(np.abs(pitch - note) <= 0.5))
    return float(np.clip(float(np.mean(voicing)) * (0.5 + 0.5 * steady), 0.0, 1.0))


def segment(curve: Curve, params: dict[str, Any]) -> list[SungNote]:
    """Notes from the curve alone. Within a voiced run a note lasts while the pitch stays within
    `split_semitones` of its running median; a move away that holds for `hold_ms` starts the next
    one where the move began. Vibrato stays one note at its centre; notes under `min_note_ms`
    join the neighbour they are nearer in pitch."""
    hop = curve.hop_s

    def frames(ms: Any) -> int:
        return max(1, round(float(ms) / 1000.0 / hop))

    mask = voiced_mask(
        curve.voicing,
        float(params["voicing_on"]),
        float(params["voicing_off"]),
        frames(params["bridge_ms"]),
        frames(params["min_note_ms"]),
    )
    pitch = midi(curve.hz)
    if params["octave_smoothing"]:
        pitch = smooth_octaves(pitch, mask)
    if params["tuning"]:
        pitch = pitch - tuning_offset(pitch, curve.voicing, float(params["voicing_on"]))
    split = float(params["split_semitones"])
    hold = frames(params["hold_ms"])
    shortest = frames(params["min_note_ms"])
    spans: list[tuple[int, int]] = []
    for a, b in runs(mask):
        line = median_line(pitch[a:b], 5)
        pieces: list[tuple[int, int]] = []
        start = 0
        away = 0
        for i in range(1, b - a):
            centre = float(np.median(line[start : i - away])) if i - away > start else line[start]
            if abs(line[i] - centre) > split:
                away += 1
                if away >= hold:
                    pieces.append((start, i - away + 1))
                    start, away = i - away + 1, 0
            else:
                away = 0
        pieces.append((start, b - a))
        spans.extend((a + s, a + e) for s, e in join_short(pieces, line, shortest))
    notes: list[SungNote] = []
    for a, b in spans:
        if b - a < shortest:
            continue
        note = round(settled(pitch[a:b], str(params["settle"])))
        notes.append(
            SungNote(a * hop, b * hop, note, confidence(pitch[a:b], curve.voicing[a:b], note))
        )
    return merge_same(notes, float(params["bridge_ms"]) / 1000.0)


def join_short(
    pieces: list[tuple[int, int]], line: NDArray[np.float64], shortest: int
) -> list[tuple[int, int]]:
    """Joins each too-short piece of a run to the neighbour nearer in pitch."""
    pieces = list(pieces)
    while len(pieces) > 1:
        lengths = [e - s for s, e in pieces]
        i = int(np.argmin(lengths))
        if lengths[i] >= shortest:
            break
        centre = float(np.median(line[pieces[i][0] : pieces[i][1]]))
        sides = [j for j in (i - 1, i + 1) if 0 <= j < len(pieces)]
        j = min(
            sides, key=lambda k: abs(float(np.median(line[pieces[k][0] : pieces[k][1]])) - centre)
        )
        lo, hi = min(i, j), max(i, j)
        pieces[lo : hi + 1] = [(pieces[lo][0], pieces[hi][1])]
    return pieces


def merge_same(notes: list[SungNote], gap_s: float) -> list[SungNote]:
    """Joins neighbours on the same pitch that touch (a glide the splitter cut in two)."""
    out: list[SungNote] = []
    for note in notes:
        last = out[-1] if out else None
        if last and last.pitch_midi == note.pitch_midi and note.onset_s - last.offset_s < gap_s / 4:
            a, b = last.offset_s - last.onset_s, note.offset_s - note.onset_s
            out[-1] = SungNote(
                last.onset_s,
                note.offset_s,
                last.pitch_midi,
                (last.confidence_raw * a + note.confidence_raw * b) / max(a + b, 1e-9),
            )
        else:
            out.append(note)
    return out


def monophonic(notes: Sequence[SungNote]) -> list[SungNote]:
    """One note at a time: where two overlap the more confident one keeps its length and the
    other is cut to what is left of it (dropped under 60 ms)."""
    kept: list[SungNote] = []
    for note in sorted(notes, key=lambda n: -n.confidence_raw):
        pieces = [(note.onset_s, note.offset_s)]
        for other in kept:
            rest: list[tuple[float, float]] = []
            for a, b in pieces:
                if other.offset_s <= a or other.onset_s >= b:
                    rest.append((a, b))
                    continue
                if other.onset_s > a:
                    rest.append((a, other.onset_s))
                if other.offset_s < b:
                    rest.append((other.offset_s, b))
            pieces = rest
        if pieces:
            a, b = max(pieces, key=lambda p: p[1] - p[0])
            if b - a >= 0.06:
                kept.append(SungNote(a, b, note.pitch_midi, note.confidence_raw))
    return sorted(kept, key=lambda n: n.onset_s)


def stretches(curve: Curve, params: dict[str, Any], seconds: float) -> list[tuple[float, float]]:
    """The stretches of singing GAME reads: voiced runs joined across rests under `rest_ms`,
    padded, none longer than GAME_MAX_S (a longer one parts at its longest rests)."""
    hop = curve.hop_s
    mask = voiced_mask(
        curve.voicing,
        float(params["voicing_on"]),
        float(params["voicing_off"]),
        max(1, round(float(params["bridge_ms"]) / 1000.0 / hop)),
        max(1, round(float(params["min_note_ms"]) / 1000.0 / hop)),
    )
    voiced = [(a * hop, b * hop) for a, b in runs(mask)]
    if not voiced:
        return []
    rest = float(params["rest_ms"]) / 1000.0

    def group(spans: list[tuple[float, float]], gap: float) -> list[list[tuple[float, float]]]:
        groups: list[list[tuple[float, float]]] = [[spans[0]]]
        for span in spans[1:]:
            if span[0] - groups[-1][-1][1] < gap:
                groups[-1].append(span)
            else:
                groups.append([span])
        return groups

    out: list[tuple[float, float]] = []
    pending = group(voiced, rest)
    while pending:
        spans = pending.pop(0)
        if spans[-1][1] - spans[0][0] <= GAME_MAX_S or len(spans) == 1:
            out.append((spans[0][0], spans[-1][1]))
            continue
        gaps = [spans[i + 1][0] - spans[i][1] for i in range(len(spans) - 1)]
        cut = int(np.argmax(gaps)) + 1
        pending[:0] = [spans[:cut], spans[cut:]]
    padded: list[tuple[float, float]] = []
    for a, b in out:
        start = max(0.0, a - GAME_PAD_S, padded[-1][1] if padded else 0.0)
        padded.append((start, min(seconds, b + GAME_PAD_S)))
    return [(a, b) for a, b in padded if b - a >= 0.2]


def with_curve(
    spans: Sequence[tuple[float, float, float]], curve: Curve, params: dict[str, Any]
) -> list[SungNote]:
    """GAME's notes (onset, offset, its own pitch) take the curve's word for the pitch when the
    note is voiced there: the median of the curve inside it. Notes the curve never voices go."""
    hop = curve.hop_s
    pitch = midi(curve.hz)
    if params["tuning"]:
        pitch = pitch - tuning_offset(pitch, curve.voicing, float(params["voicing_on"]))
    # Semitones of the recording's own tuning, when it is off A440 (the curve stays in Hz).
    off = float(params.get("a4_cents") or 0.0) / 100
    pitch = pitch - off
    floor = float(params["voicing_off"])
    notes: list[SungNote] = []
    for onset, offset, heard in spans:
        own = heard - off
        a, b = round(onset / hop), max(round(offset / hop), round(onset / hop) + 1)
        a, b = max(0, min(a, len(pitch))), max(0, min(b, len(pitch)))
        inside = curve.voicing[a:b] >= floor
        share = float(np.mean(inside)) if b > a else 0.0
        if share < float(params["min_voiced_share"]):
            continue
        if params["trim"]:
            # GAME's notes run to the next boundary; the note ends where the voice does.
            voiced = np.flatnonzero(inside)
            offset = min(offset, (a + int(voiced[-1]) + 1) * hop)
        line = pitch[a:b][inside]
        measured = settled(line, str(params["settle"]))
        note = choose_pitch(own, measured, str(params["pitch"]), float(params["pitch_margin"]))
        end = max(a + 1, min(b, round(offset / hop)))
        raw = boundary_confidence(
            pitch[a:end], curve.voicing[a:end], curve.voicing[max(0, a - 5) : a], note, floor
        )
        notes.append(SungNote(onset, offset, note, raw))
    return notes


def choose_pitch(own: float, measured: float, how: str, margin: float) -> int:
    """A note's semitone from GAME's pitch for it (`own`) and the curve's inside it (`measured`).
    "game": GAME's. "curve": the curve's. "game_sure": GAME's, unless it sits more than `margin`
    of a semitone from the one it rounds to (between two notes) and the curve is within a
    semitone and a half of it: then the curve's. An octave apart is the curve's slip or GAME's,
    and GAME's pitch decides which octave."""
    if how == "game" or abs(measured - own) > 6.0:
        return round(own)
    if how == "game_sure":
        unsure = abs(own - round(own)) > margin and abs(measured - own) <= 1.5
        return round(measured) if unsure else round(own)
    return round(measured)


# Fitted on the P2v fit split (eval/results/p2v): a logistic over four signals of a note being
# right in onset and pitch. Held-out AUROC 0.68 (solo singer 0.75, real pop 0.65).
CONFIDENCE_BIAS = -2.979
CONFIDENCE_WEIGHTS = (0.935, 1.463, 1.239, 1.387)


def boundary_confidence(
    pitch: NDArray[np.float64],
    voicing: NDArray[np.float32],
    before: NDArray[np.float32],
    note: int,
    floor: float,
) -> float:
    """How sure a note from GAME's boundaries is, 0..1, from the curve under it:
    - the share of its voiced frames within half a semitone of its pitch;
    - how close the curve's median is to its pitch (1 at the pitch, 0 a semitone away or more);
    - how quiet the voice was in the 50 ms before it (a note out of silence has a clear start);
    - the share of its frames the curve voices."""
    inside = voicing >= floor
    line = pitch[inside]
    agree = float(np.mean(np.abs(line - note) <= 0.5)) if len(line) else 0.0
    close = max(0.0, 1.0 - abs(float(np.median(line)) - note)) if len(line) else 0.0
    lead = 1.0 - (float(np.mean(before)) if len(before) else 0.0)
    share = float(np.mean(inside)) if len(inside) else 0.0
    w = CONFIDENCE_WEIGHTS
    score = CONFIDENCE_BIAS + w[0] * agree + w[1] * close + w[2] * lead + w[3] * share
    return float(1.0 / (1.0 + np.exp(-score)))


class Game:
    """GAME's five ONNX graphs (openvpi/GAME ONNX.md): encoder → boundary model looped as D3PM
    steps → note presence and pitch."""

    def __init__(self, session: Callable[[str], Any]) -> None:
        self._session = session
        self._encoder = session("encoder.onnx")
        self._segmenter: Any = None
        self._estimator = session("estimator.onnx")
        self._dur2bd = session("dur2bd.onnx")
        self._bd2dur = session("bd2dur.onnx")

    def restart(self) -> None:
        """Before each song: the boundary model samples noise in its graph from a generator that
        only a new session resets, so without this the same song gives other notes. Takes
        0.2 s."""
        self._segmenter = self._session("segmenter.onnx")

    def notes(
        self, mono: NDArray[np.float32], params: dict[str, Any]
    ) -> list[tuple[float, float, float]]:
        """(onset s, offset s, MIDI pitch) of one stretch of 44.1 kHz audio."""
        duration = np.array([len(mono) / GAME_RATE], np.float32)
        x_seg, x_est, mask_t = self._encoder.run(
            None, {"waveform": mono[None].astype(np.float32), "duration": duration}
        )
        known = self._dur2bd.run(None, {"durations": duration[None], "maskT": mask_t})[0]
        boundaries = known
        steps = int(params["steps"])
        for i in range(steps):
            boundaries = self._segmenter.run(
                None,
                {
                    "x_seg": x_seg,
                    "language": np.array([int(params["language"])], np.int64),
                    "known_boundaries": known,
                    "prev_boundaries": boundaries,
                    "t": np.array([i / steps], np.float32),
                    "maskT": mask_t,
                    "threshold": np.array(float(params["boundary_threshold"]), np.float32),
                    "radius": np.array(2, np.int64),
                },
            )[0]
        durations, mask_n = self._bd2dur.run(None, {"boundaries": boundaries, "maskT": mask_t})
        presence, scores = self._estimator.run(
            None,
            {
                "x_est": x_est,
                "boundaries": boundaries,
                "maskT": mask_t,
                "maskN": mask_n,
                "threshold": np.array(float(params["presence_threshold"]), np.float32),
            },
        )
        out: list[tuple[float, float, float]] = []
        t = 0.0
        for length, present, pitch, real in zip(
            durations[0], presence[0], scores[0], mask_n[0], strict=True
        ):
            if not real:
                continue
            if present:
                out.append((t, t + float(length), float(pitch)))
            t += float(length)
        return out
