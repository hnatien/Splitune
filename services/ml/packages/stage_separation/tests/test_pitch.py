"""How far a recording sits from A440 (07 §6.1)."""

from __future__ import annotations

import numpy as np
import pytest
from numpy.typing import NDArray
from stage_separation import pitch
from stage_separation.pitch import RATE, a4_offset, recording_offset


def tones(midi: list[int], cents: float, seconds: float = 1.0) -> NDArray[np.float32]:
    """Harmonic tones (4 partials) in sequence, every pitch `cents` off equal temperament."""
    t = np.arange(int(seconds * RATE)) / RATE
    parts: list[NDArray[np.float64]] = []
    for m in midi:
        f0 = 440.0 * 2 ** ((m - 69 + cents / 100) / 12)
        parts.append(np.sum([np.sin(2 * np.pi * k * f0 * t) / k for k in range(1, 5)], axis=0))
    return (np.concatenate(parts) * 0.2).astype(np.float32)


@pytest.mark.parametrize("cents", [0.0, 20.0, -35.0, 45.0])
def test_a4_offset_finds_the_detuning(cents: float) -> None:
    est = a4_offset(tones([45, 52, 57, 60, 64, 67], cents))
    assert est.cents == pytest.approx(cents, abs=3.0)
    assert est.strength > 0.8


def test_a4_offset_of_silence_is_zero() -> None:
    est = a4_offset(np.zeros(RATE, dtype=np.float32))
    assert (est.cents, est.strength) == (0.0, 0.0)


def test_a_long_recording_reads_the_same_as_a_short_one(monkeypatch: pytest.MonkeyPatch) -> None:
    audio = tones([45, 52, 57, 60, 64, 67], -35.0)
    monkeypatch.setattr(pitch, "MAX_FRAMES", 60)
    assert a4_offset(audio).cents == pytest.approx(-35.0, abs=3.0)


def test_recording_offset_takes_a_clear_stem_else_the_mixture_else_nothing() -> None:
    noise = np.random.default_rng(0).standard_normal(4 * RATE).astype(np.float32)
    flat, sharp = tones([45, 52, 57, 60], -35.0), tones([45, 52, 57, 60], 30.0)
    assert recording_offset(sharp, flat).cents == pytest.approx(-35.0, abs=3.0)
    assert recording_offset(sharp, noise).cents == pytest.approx(30.0, abs=3.0)
    assert recording_offset(noise).cents == 0.0
