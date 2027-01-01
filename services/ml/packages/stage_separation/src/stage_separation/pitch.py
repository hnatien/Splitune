"""The A4 offset: how far a whole recording sits from A440 (07 §6.1).

Spectral peaks (80-1000 Hz, where partials are close to harmonic), each peak's deviation from the
nearest equal-tempered semitone of A440 in cents, combined as a magnitude-weighted circular mean
over [-50, 50). The resultant length is the estimate's strength (1 = every peak agrees). A
recording a whole semitone off looks in tune: that is `stage_notes.tuning.suggest_tuning`'s job.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import cast

import numpy as np
from numpy.typing import NDArray
from scipy.signal import stft  # pyright: ignore[reportMissingTypeStubs, reportUnknownVariableType]

RATE = 44100
FFT_SIZE = 8192  # 5.4 Hz bins; peaks are refined by parabolic interpolation
HOP = 2048
LOW_HZ = 80.0
HIGH_HZ = 1000.0
PEAK_FLOOR_DB = -40.0  # peaks this far below the frame's strongest are ignored
PEAKS_PER_FRAME = 12
MAX_FRAMES = 3000  # a long song is read more coarsely (every frame up to 2.3 minutes)


@dataclass(frozen=True)
class A4Offset:
    cents: float  # the recording's offset from A440, in [-50, 50)
    strength: float  # resultant length of the weighted deviations, 0-1


def a4_offset(mono: NDArray[np.float32]) -> A4Offset:
    hop = max(HOP, len(mono) // MAX_FRAMES)
    spec = cast(
        NDArray[np.complex64],
        stft(mono, fs=RATE, nperseg=FFT_SIZE, noverlap=max(0, FFT_SIZE - hop))[2],
    )
    bin_hz = RATE / FFT_SIZE
    lo, hi = int(LOW_HZ / bin_hz), int(HIGH_HZ / bin_hz) + 1
    # (bins, frames), one guard bin each side.
    band: NDArray[np.float64] = np.log(np.abs(spec[lo - 1 : hi + 1]).astype(np.float64) + 1e-12)
    centre = band[1:-1]
    is_peak = (centre > band[:-2]) & (centre >= band[2:])
    floor = centre.max(axis=0, keepdims=True) + PEAK_FLOOR_DB / 20 * np.log(10)
    is_peak &= centre > floor
    # Each frame's strongest peaks.
    height = np.where(is_peak, centre, -np.inf)
    rows = np.argpartition(height, -PEAKS_PER_FRAME, axis=0)[-PEAKS_PER_FRAME:]
    frames: NDArray[np.intp] = np.broadcast_to(
        np.arange(centre.shape[1], dtype=np.intp), rows.shape
    )
    kept = is_peak[rows, frames]
    rows, frames = rows[kept], frames[kept]
    if rows.size == 0:
        return A4Offset(0.0, 0.0)
    a, b, c = band[rows, frames], band[rows + 1, frames], band[rows + 2, frames]
    curve = a - 2 * b + c
    delta = 0.5 * (a - c) / np.where(np.abs(curve) > 1e-12, curve, 1e-12)
    hz = (lo + rows + np.clip(delta, -0.5, 0.5)) * bin_hz
    angle: NDArray[np.float64] = 2 * np.pi * 12 * np.log2(hz / 440.0)  # one turn per semitone
    weight: NDArray[np.float64] = np.exp(b)
    x_sum, y_sum = float(np.sum(weight * np.cos(angle))), float(np.sum(weight * np.sin(angle)))
    cents = float(np.arctan2(y_sum, x_sum) * 100 / (2 * np.pi))
    strength = float(np.hypot(x_sum, y_sum) / np.sum(weight))
    return A4Offset(round(cents, 1), round(min(strength, 1.0), 3))


# How sure an estimate must be to retune audio on it. A mixture's is lower for the same offset
# (drums and voice blur it) and still lands within 10 cents of its stems'.
STEM_MIN_STRENGTH = 0.3
MIXTURE_MIN_STRENGTH = 0.2


def recording_offset(
    mixture: NDArray[np.float32], stem: NDArray[np.float32] | None = None
) -> A4Offset:
    """The recording's offset from the part's stem when that is clear, else from the mixture;
    0 cents when neither is."""
    if stem is not None:
        own = a4_offset(stem)
        if own.strength >= STEM_MIN_STRENGTH:
            return own
    whole = a4_offset(mixture)
    return whole if whole.strength >= MIXTURE_MIN_STRENGTH else A4Offset(0.0, whole.strength)
