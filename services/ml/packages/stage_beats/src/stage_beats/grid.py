"""Beat-grid post-processing on beat_this output: pure functions, no torch.

- Bar labels follow music-core `labelBeats` (packages/music-core/src/grid/beatgrid.ts): beats
  before the first downbeat form a pickup bar (-1); with a full bar or more of them, earlier
  downbeats are inferred every `beats_per_bar` beats.
- BPM: one regression over the steady stretches (06 §4).
- `tempo_octave_ambiguous`: double tempo is plausible when the activation half-way between beats
  is within `margin` of the activation on the beats; half or double tempo is also flagged when
  the tracked tempo sits outside `bpm_range`, where octave errors are most common.
"""

from __future__ import annotations

import itertools
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

FPS = 50  # beat_this frame rate

Floats = NDArray[np.float64]


@dataclass(frozen=True)
class Labels:
    bars: list[int]
    beat_in_bar: list[int]
    is_downbeat: list[bool]


def modal_bar_length(is_downbeat: Sequence[bool], fallback: int = 4) -> int:
    """Most common number of beats between consecutive downbeats (smallest on ties)."""
    counts: Counter[int] = Counter()
    last = -1
    for i, down in enumerate(is_downbeat):
        if not down:
            continue
        if last >= 0:
            counts[i - last] += 1
        last = i
    if not counts:
        return fallback
    best = max(counts.values())
    return min(length for length, n in counts.items() if n == best)


def label_beats(is_downbeat: Sequence[bool], beats_per_bar: int) -> Labels:
    flags = list(is_downbeat)
    n = len(flags)
    first = flags.index(True) if True in flags else -1
    if first < 0:
        for i in range(0, n, beats_per_bar):
            flags[i] = True
        first = 0
    while first >= beats_per_bar:
        first -= beats_per_bar
        flags[first] = True
    bars: list[int] = []
    beat_in_bar: list[int] = []
    for i in range(first):
        bars.append(-1)
        beat_in_bar.append(beats_per_bar - first + i + 1)
    bar, beat = -1, 0
    for i in range(first, n):
        if flags[i]:
            bar += 1
            beat = 1
        else:
            beat += 1
        bars.append(bar)
        beat_in_bar.append(beat)
    return Labels(bars=bars, beat_in_bar=beat_in_bar, is_downbeat=flags)


def tempo_window(
    times: Floats, width: float, bpm_range: tuple[float, float]
) -> tuple[float, float]:
    """(lowest, highest) BPM of the window, `width` times wide, that covers the most time of the
    beat path; among equals the one centred on the median tempo by time."""
    intervals = np.diff(times)
    tempi = 60.0 / intervals
    low, high = bpm_range
    order = np.argsort(intervals)
    half = np.searchsorted(np.cumsum(intervals[order]), intervals.sum() / 2)
    centre = tempi[order][half] / np.sqrt(width)
    starts = np.geomspace(low, high / width, 150)
    covered = np.array(
        [intervals[(tempi >= s) & (tempi <= s * width)].sum() for s in starts], dtype=np.float64
    )
    best = starts[covered >= covered.max() - 1e-6]
    start = float(best[np.argmin(np.abs(np.log(best / centre)))])
    return start, start * width


def explained(peaks: Floats, times: Floats, tolerance_s: float = 0.05) -> float:
    """Share of the raw peaks that lie on a beat, or half-way between two (the same tempo an
    octave up is not a miss)."""
    marks = np.sort(np.concatenate([times, (times[1:] + times[:-1]) / 2]))
    right = np.clip(np.searchsorted(marks, peaks), 1, len(marks) - 1)
    distance = np.minimum(np.abs(peaks - marks[right - 1]), np.abs(peaks - marks[right]))
    return float(np.mean(distance <= tolerance_s))


def tempo_spread(times: Floats, beats: int = 4) -> float:
    """How far the tempo over `beats` beats moves within the song: p90 / p10 - 1."""
    if len(times) <= 2 * beats:
        return 0.0
    low, high = np.percentile(times[beats:] - times[:-beats], [10, 90])
    return float(high / low - 1.0)


def free_bars(downbeat_logits: NDArray[np.float32], times: Floats, longest: int = 7) -> list[bool]:
    """Most probable downbeats among given beats when bars have 2 to `longest` beats. The raw
    downbeat peaks of free-tempo music often fall on neighbouring beats, which prints 1/4 bars."""
    n = len(times)
    frames = np.round(times * FPS).astype(int)
    # Two frames around the beat: the two peaks need not coincide.
    near = [downbeat_logits[max(0, f - 2) : f + 3] for f in frames]
    # Log odds of "downbeat here"; clipped so that one very sure frame cannot outvote a phrase.
    odds = np.array([np.clip(x.max(), -7, 7) if len(x) else -7.0 for x in near])
    best = np.full(n, -np.inf)
    previous = np.full(n, -1)
    for i in range(n):
        if i < longest:
            best[i] = odds[i]  # the first downbeat, after a pickup
        for j in range(max(0, i - longest), i - 1):
            if best[j] + odds[i] > best[i]:
                best[i], previous[i] = best[j] + odds[i], j
    flags = [False] * n
    tail = max(0, n - longest)
    i = tail + int(np.argmax(best[tail:]))
    while i >= 0:
        flags[i] = True
        i = int(previous[i])
    return flags


def refine(logits: NDArray[np.float32], times: Floats) -> Floats:
    """Beat times between the 20 ms frames: the vertex of the parabola through the logit peak
    next to each beat (within one frame) and its neighbours. A beat without a peak stays."""
    out = times.copy()
    for n, t in enumerate(times):
        i = round(float(t) * FPS)
        lo, hi = max(1, i - 1), min(len(logits) - 2, i + 1)
        if hi < lo:
            continue
        j = lo + int(np.argmax(logits[lo : hi + 1]))
        left, top, right = (float(v) for v in logits[j - 1 : j + 2])
        curvature = left - 2 * top + right
        if top >= left and top >= right and curvature < 0:
            out[n] = (j + 0.5 * (left - right) / curvature) / FPS
    return out


def steady_bpm(times: Sequence[float], tolerance: float = 0.12) -> float:
    """Tempo of the steady stretches: one slope fitted through every run of 4 or more beats whose
    gaps stay within `tolerance` of the median gap. 60 / median gap when there is no such run."""
    t = np.asarray(times, dtype=np.float64)
    intervals = np.diff(t)
    median = float(np.median(intervals))
    breaks = np.flatnonzero(np.abs(intervals / median - 1) > tolerance) + 1
    cross = square = 0.0
    for run in np.split(t, breaks):
        if len(run) < 4:
            continue
        x = np.arange(len(run)) - (len(run) - 1) / 2
        cross += float(np.dot(x, run))
        square += float(np.dot(x, x))
    return 60.0 * square / cross if square else 60.0 / median


def octave_ambiguous(
    activation: NDArray[np.float32],
    beat_frames: Sequence[int],
    bpm: float,
    *,
    margin: float,
    bpm_range: tuple[float, float],
) -> bool:
    if not bpm_range[0] <= bpm < bpm_range[1]:
        return True
    on: list[float] = []
    mid: list[float] = []
    for a, b in itertools.pairwise(beat_frames):
        lo, hi = a + int(0.35 * (b - a)), a + int(np.ceil(0.65 * (b - a)))
        if hi <= lo:
            continue
        on.append(float(activation[a]))
        mid.append(float(activation[lo:hi].max()))
    if not on:
        return False
    return float(np.median(mid)) >= margin * float(np.median(on))


def bpm_curve(
    times: Sequence[float], labels: Labels, spread: float
) -> list[tuple[float, float]] | None:
    """(downbeat time, bar BPM) per bar, only when the bar tempo drifts by more than `spread`
    (relative p10-p90 range), e.g. live takes without a click."""
    t = np.asarray(times, dtype=np.float64)
    curve: list[tuple[float, float]] = []
    starts = [i for i, down in enumerate(labels.is_downbeat) if down]
    for s, e in zip(starts, [*starts[1:], len(t) - 1], strict=False):
        if e - s < 1:
            continue
        curve.append(
            (round(float(t[s]), 4), round(float(60.0 / np.median(np.diff(t[s : e + 1]))), 2))
        )
    if len(curve) < 4:
        return None
    tempos = np.array([b for _, b in curve])
    p10, p50, p90 = np.percentile(tempos, [10, 50, 90])
    return curve if (p90 - p10) / p50 > spread else None
