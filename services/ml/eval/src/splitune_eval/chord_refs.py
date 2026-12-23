"""Chord references for full band mixes, from the MIDI a song was rendered from (Slakh): per beat,
the major or minor triad that fits the sounding notes best. Drums are left out, and the bass too, so
that the reference does not favour the bass-root rule. Beats with no clear triad are not scored."""
# pyright: reportUnknownMemberType=false, reportUnknownVariableType=false, reportUnknownArgumentType=false, reportMissingTypeStubs=false

from __future__ import annotations

from itertools import pairwise
from pathlib import Path

import numpy as np
import soundfile as sf

from . import formats

NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
CLEAR = 0.05  # how much better the best triad must fit than the next


def first_seconds(source: Path, dest: Path, seconds: float) -> None:
    rate = int(sf.info(str(source)).samplerate)
    audio, _ = sf.read(str(source), frames=int(seconds * rate))
    sf.write(str(dest), audio, rate, subtype="FLOAT")


def from_midi(midi_path: Path, seconds: float) -> formats.ChordLabels:
    """One label per beat of the first `seconds`."""
    import pretty_midi

    midi = pretty_midi.PrettyMIDI(str(midi_path))
    notes = [
        n
        for i in midi.instruments
        if not i.is_drum and not 32 <= i.program <= 39
        for n in i.notes
        if n.start < seconds
    ]
    beats = midi.get_beats()
    beats = beats[beats < seconds]
    starts = np.array([n.start for n in notes])
    ends = np.array([n.end for n in notes])
    pcs = np.array([n.pitch % 12 for n in notes])
    triads = np.zeros((24, 12))
    for root in range(12):
        triads[root, [root, (root + 4) % 12, (root + 7) % 12]] = 1
        triads[12 + root, [root, (root + 3) % 12, (root + 7) % 12]] = 1
    triads /= np.sqrt(3)
    intervals: list[list[float]] = []
    labels: list[str] = []
    for t0, t1 in pairwise(beats):
        held = np.clip(np.minimum(ends, t1) - np.maximum(starts, t0), 0, None)
        chroma = np.bincount(pcs, weights=held, minlength=12)
        label = "X"
        if chroma.sum() > 0:
            fit = triads @ (chroma / np.linalg.norm(chroma))
            order = np.argsort(fit)[::-1]
            if fit[order[0]] - fit[order[1]] >= CLEAR:
                best = int(order[0])
                label = f"{NAMES[best % 12]}:{'maj' if best < 12 else 'min'}"
        intervals.append([float(t0), float(t1)])
        labels.append(label)
    return formats.ChordLabels(np.array(intervals), labels)
