"""From beat_this's frame activations to a beat path (06 §4): madmom's DBN at one tempo octave, or
the raw peaks where the tempo is free. CPU only; about 1 s for a 7-minute song.

1. A first DBN pass over the whole tempo range. It still halves or doubles the tempo for long
   stretches, because each half of the evidence fits a steady tempo.
2. A second pass inside the tempo window (narrower than an octave) that covers most of the first
   path's time. Half and double tempo do not fit into it, so those stretches get their beats at
   the activation peaks and the bars count on through the seams; a real change of tempo smaller
   than the window stays.
3. Where that path drifts and still misses the model's own peaks, the tempo is free (rubato): the
   beat peaks are kept as they are, in the most probable bars of 2 to 7 beats.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import numpy as np
from beat_this.model.postprocessor import (  # pyright: ignore[reportMissingTypeStubs]
    deduplicate_peaks,  # pyright: ignore[reportUnknownVariableType]
)
from numpy.typing import NDArray

from . import grid

Floats = NDArray[np.float64]
Logits = NDArray[np.float32]

EPSILON = 1e-5


@dataclass(frozen=True)
class Settings:
    """Values and how they were chosen: eval/results/beats/ (newest)."""

    beats_per_bar: tuple[int, ...]
    bpm_range: tuple[float, float]
    transition_lambda: int
    tempo_window: float  # highest / lowest tempo of the second pass, below 2
    free_explained: float  # free tempo: less than this share of the raw peaks is on the path ...
    free_drift: float  # ... and the path's tempo spreads by more than this


@dataclass(frozen=True)
class Track:
    times: Floats  # seconds, between frames
    is_downbeat: list[bool]
    free_tempo: bool


@lru_cache(maxsize=4)
def _tracker(beats_per_bar: tuple[int, ...], low: float, high: float, transition: int) -> Any:
    from madmom.features.downbeats import (  # pyright: ignore[reportMissingTypeStubs]
        DBNDownBeatTrackingProcessor,
    )

    return DBNDownBeatTrackingProcessor(
        beats_per_bar=list(beats_per_bar),
        min_bpm=low,
        max_bpm=high,
        fps=grid.FPS,
        transition_lambda=transition,
    )


# `peaks` and `dbn` do what beat_this's `Postprocessor` does (a test compares them), without its
# thread pool: that starts new threads on every call, and on Windows each call leaks about 2.5 MB
# in an island that never restarts.


def _peak_frames(logits: Logits) -> Floats:
    around = np.lib.stride_tricks.sliding_window_view(
        np.pad(logits, 3, constant_values=-np.inf), 7
    ).max(axis=1)
    frames = np.flatnonzero((logits == around) & (logits > 0))
    return np.asarray(deduplicate_peaks(frames, width=1), dtype=np.float64)


def peaks(beat_logits: Logits, downbeat_logits: Logits) -> tuple[Floats, list[bool]]:
    """beat_this's "minimal" method: every activation peak above 0.5, with no idea of tempo."""
    times = _peak_frames(beat_logits) / grid.FPS
    flags = [False] * len(times)
    if len(times):
        for t in _peak_frames(downbeat_logits) / grid.FPS:
            flags[int(np.argmin(np.abs(times - t)))] = True
    return times, flags


def _probability(logits: Logits) -> Floats:
    # The DBN takes logarithms: never exactly 0 or 1.
    return (1 - EPSILON) / (1 + np.exp(-logits.astype(np.float64))) + EPSILON / 2


def dbn(
    beat_logits: Logits,
    downbeat_logits: Logits,
    settings: Settings,
    bpm_range: tuple[float, float] | None = None,
) -> tuple[Floats, list[bool]]:
    """One DBN pass, over the whole tempo range unless `bpm_range` narrows it."""
    low, high = bpm_range or settings.bpm_range
    beat, downbeat = _probability(beat_logits), _probability(downbeat_logits)
    activations = np.stack([np.maximum(beat - downbeat, EPSILON / 2), downbeat], axis=1)
    tracker = _tracker(settings.beats_per_bar, low, high, settings.transition_lambda)
    found = np.asarray(tracker(activations), dtype=np.float64).reshape(-1, 2)
    return found[:, 0], [position == 1 for position in found[:, 1].tolist()]


def track(beat_logits: Logits, downbeat_logits: Logits, settings: Settings) -> Track:
    raw, _ = peaks(beat_logits, downbeat_logits)
    times, down = dbn(beat_logits, downbeat_logits, settings)
    if len(times) >= 3:
        window = grid.tempo_window(times, settings.tempo_window, settings.bpm_range)
        times, down = dbn(beat_logits, downbeat_logits, settings, window)
    free = len(raw) >= 2 and (
        len(times) < 2
        or (
            grid.explained(raw, times) < settings.free_explained
            and grid.tempo_spread(times) > settings.free_drift
        )
    )
    if free:
        times, down = raw, grid.free_bars(downbeat_logits, raw)
    return Track(grid.refine(beat_logits, times), down, free)
