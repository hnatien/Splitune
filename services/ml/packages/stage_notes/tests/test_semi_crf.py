"""The CPU decoder of Transkun's semi-CRF finds the best intervals."""

from __future__ import annotations

from itertools import combinations, pairwise

import numpy as np
import pytest
from numpy.typing import NDArray
from stage_notes.semi_crf import Intervals, decode


def total(
    found: list[tuple[int, int]], score: NDArray[np.float32], skip: NDArray[np.float32]
) -> float:
    """The semi-CRF's score of one track's intervals: theirs plus every step without an event."""
    value = sum(float(score[a, b]) for a, b in found)
    inside = {t for a, b in found for t in range(a, b)}
    return value + sum(float(skip[t]) for t in range(len(skip)) if t not in inside)


def best_by_trying_all(score: NDArray[np.float32], skip: NDArray[np.float32]) -> float:
    frames = len(score)
    spans = list(combinations(range(frames), 2))
    best = -np.inf
    for n in range(frames):
        for chosen in combinations(spans, n):
            if all(a[1] <= b[0] for a, b in pairwise(chosen)):
                # A one-frame event fits wherever no longer one is running.
                running = {t for a, b in chosen for t in range(a + 1, b)}
                singles = [(t, t) for t in range(frames) if score[t, t] > 0 and t not in running]
                best = max(best, total([*chosen, *singles], score, skip))
    return best


@pytest.mark.parametrize("seed", range(5))
def test_it_finds_the_best_intervals(seed: int) -> None:
    rng = np.random.default_rng(seed)
    score = rng.normal(0, 1, (5, 3, 5)).astype(np.float32)
    skip = rng.normal(0, 1, (4, 3)).astype(np.float32)
    found: Intervals = decode(score, skip)
    for track in range(3):
        assert total(found[track], score[:, track], skip[:, track]) == pytest.approx(
            best_by_trying_all(score[:, track], skip[:, track]), abs=1e-4
        )


def test_a_track_starts_where_the_last_segment_left_it() -> None:
    score = np.full((6, 1, 6), -5, dtype=np.float32)
    score[0, 0, 2] = score[3, 0, 5] = 4
    skip = np.zeros((5, 1), dtype=np.float32)
    assert decode(score, skip) == [[(0, 2), (3, 5)]]
    assert decode(score, skip, [3]) == [[(3, 5)]]
