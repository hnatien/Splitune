"""Bass notes that leak into the guitar stem (07 §6.1).

The guitar CRNN writes the bass it hears in the guitar stem as guitar notes. Their sign is that
the bass stem is far louder at the note's own pitch: on P2g's hard-band stems, of the notes with
the bass at least 12 dB louder at the fundamental and its octave, about 2 in 100 were right.
"""

from __future__ import annotations

from typing import cast

import numpy as np
from numpy.typing import NDArray
from scipy.signal import resample_poly  # pyright: ignore[reportMissingTypeStubs, reportUnknownVariableType]

from .transcribers import NoteEvent

DOWN = 32
RATE = 44100 / DOWN  # the partials looked at stay under 500 Hz
FFT_SIZE = 4096  # 0.34 Hz bins
MAX_SPAN_S = 1.0
HIGHEST = 60  # the bass plays nothing from middle C up
BAND_SEMITONES = 0.5


def midi_hz(pitch: float) -> float:
    return 440.0 * 2 ** ((pitch - 69) / 12)


def _low(mono: NDArray[np.float32]) -> NDArray[np.float64]:
    return cast(NDArray[np.float64], resample_poly(mono, 1, DOWN)).astype(np.float64)


def _energy(low: NDArray[np.float64], note: NoteEvent) -> float:
    start = int(note.onset_s * RATE)
    piece = low[start : int(min(note.offset_s, note.onset_s + MAX_SPAN_S) * RATE)]
    if len(piece) < 8:
        return 0.0
    power = np.abs(np.fft.rfft(piece * np.hanning(len(piece)), n=FFT_SIZE)) ** 2
    ratio = 2 ** (BAND_SEMITONES / 12)
    total = 0.0
    for pitch in (note.pitch_midi, note.pitch_midi + 12):
        hz = midi_hz(pitch)
        a, b = int(hz / ratio * FFT_SIZE / RATE), int(np.ceil(hz * ratio * FFT_SIZE / RATE)) + 1
        total += float(power[a:b].sum())
    return total


def without_bass(
    notes: list[NoteEvent],
    guitar: NDArray[np.float32],
    bass: NDArray[np.float32],
    louder_db: float,
) -> list[NoteEvent]:
    """`notes` without those where the bass stem is at least `louder_db` above the guitar stem at
    the note's fundamental and octave. Bent notes stay: a bass line has no such glide."""
    ours, theirs = _low(guitar), _low(bass)
    limit = 10 ** (louder_db / 10)

    def leaked(note: NoteEvent) -> bool:
        if note.pitch_midi >= HIGHEST or note.bend_cents:
            return False
        bass_energy = _energy(theirs, note)
        return bass_energy > 0 and bass_energy >= limit * _energy(ours, note)

    return [n for n in notes if not leaked(n)]
