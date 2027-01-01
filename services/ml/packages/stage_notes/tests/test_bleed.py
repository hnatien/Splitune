"""Bass notes that leak into the guitar stem are not the guitar's (07 §6.1)."""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray
from stage_notes.bleed import without_bass
from stage_notes.transcribers import NoteEvent

RATE = 44100


def tone(midi: int, level: float, seconds: float = 2.0) -> NDArray[np.float32]:
    t = np.arange(int(seconds * RATE)) / RATE
    f0 = 440.0 * 2 ** ((midi - 69) / 12)
    wave = np.sum([np.sin(2 * np.pi * k * f0 * t) / k for k in range(1, 5)], axis=0)
    return (level * wave).astype(np.float32)


def note(pitch: int, bend: tuple[tuple[float, float], ...] = ()) -> NoteEvent:
    return NoteEvent(0.2, 1.2, pitch, 80, 0.8, bend_cents=bend)


def test_a_note_the_bass_plays_far_louder_goes() -> None:
    bass = tone(40, 0.2)
    guitar = tone(40, 0.01) + tone(59, 0.2)
    kept = without_bass([note(40), note(59)], guitar, bass, 12)
    assert [n.pitch_midi for n in kept] == [59]


def test_a_guitar_in_unison_with_the_bass_stays() -> None:
    assert len(without_bass([note(40)], tone(40, 0.1), tone(40, 0.2), 12)) == 1


def test_nothing_goes_while_the_bass_rests_or_plays_elsewhere() -> None:
    low = [note(38), note(40)]
    guitar = tone(38, 0.05) + tone(40, 0.05)
    assert without_bass(low, guitar, np.zeros(2 * RATE, dtype=np.float32), 12) == low
    assert without_bass(low, guitar, tone(33, 0.2), 12) == low


def test_bent_and_high_notes_stay() -> None:
    notes = [note(50, ((0.0, 0.0), (0.3, 200.0))), note(64)]
    silence = np.zeros(2 * RATE, dtype=np.float32)
    assert without_bass(notes, silence, tone(50, 0.2) + tone(64, 0.2), 12) == notes
