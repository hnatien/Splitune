from __future__ import annotations

import numpy as np
import pytest
from stage_beats import grid


def test_labels_match_music_core() -> None:
    # Same cases as packages/music-core labelBeats: pickup, long pre-roll, no downbeats.
    pickup = grid.label_beats([False, True, False, False, False, True, False], 4)
    assert pickup.bars == [-1, 0, 0, 0, 0, 1, 1]
    assert pickup.beat_in_bar == [4, 1, 2, 3, 4, 1, 2]
    late = grid.label_beats([False] * 5 + [True, False, False], 4)
    assert late.bars == [-1, 0, 0, 0, 0, 1, 1, 1]
    assert late.beat_in_bar == [4, 1, 2, 3, 4, 1, 2, 3]
    assert late.is_downbeat[1]
    none = grid.label_beats([False] * 7, 3)
    assert none.bars == [0, 0, 0, 1, 1, 1, 2]
    assert none.beat_in_bar == [1, 2, 3, 1, 2, 3, 1]


def test_modal_bar_length() -> None:
    flags = [i % 3 == 0 for i in range(12)] + [True, False, False, False]
    assert grid.modal_bar_length(flags) == 3
    assert grid.modal_bar_length([False, False]) == 4
    assert grid.modal_bar_length([True, False, True, False, False, True]) == 2  # tie → smaller


def test_bpm_and_octave_ambiguity() -> None:
    times = [0.5 + i * 0.5 for i in range(20)]
    assert abs(grid.steady_bpm(times) - 120) < 1e-9
    frames = [round(t * grid.FPS) for t in times]
    clean = np.zeros(frames[-1] + 30, dtype=np.float32)
    clean[frames] = 0.95
    assert not grid.octave_ambiguous(clean, frames, 120, margin=0.5, bpm_range=(75, 150))
    offbeats = clean.copy()
    offbeats[[f + 12 for f in frames]] = 0.7  # strong activation half-way between beats
    assert grid.octave_ambiguous(offbeats, frames, 120, margin=0.5, bpm_range=(75, 150))
    assert grid.octave_ambiguous(clean, frames, 172, margin=0.5, bpm_range=(75, 150))
    assert grid.octave_ambiguous(clean, frames, 64, margin=0.5, bpm_range=(75, 150))


def test_bpm_curve_only_for_drifting_tempo() -> None:
    steady = [i * 0.5 for i in range(33)]
    labels = grid.label_beats([i % 4 == 0 for i in range(33)], 4)
    assert grid.bpm_curve(steady, labels, 0.04) is None
    drifting: list[float] = [0.0]
    for i in range(32):
        drifting.append(drifting[-1] + 0.5 * (1 + 0.01 * i))
    curve = grid.bpm_curve(drifting, labels, 0.04)
    assert curve is not None
    assert len(curve) == 8
    assert curve[0][1] > curve[-1][1]


def on_frames(bpm: float, beats: int, start: float = 0.5) -> list[float]:
    """Beat times as the model gives them: rounded to its 20 ms frames."""
    return [round((start + i * 60 / bpm) * grid.FPS) / grid.FPS for i in range(beats)]


def test_steady_bpm_is_finer_than_the_frame_grid() -> None:
    # 60 / median gap can only say 111.1 or 115.4 here.
    assert abs(grid.steady_bpm(on_frames(113, 200)) - 113) < 0.05
    assert abs(grid.steady_bpm(on_frames(152, 200)) - 152) < 0.05


def test_steady_bpm_leaves_out_breaks_and_the_shorter_tempo() -> None:
    first = on_frames(100, 120)
    break_ = on_frames(100, 60, start=first[-1] + 7.3)
    slower = on_frames(80, 40, start=break_[-1] + 0.75)
    assert abs(grid.steady_bpm([*first, *break_, *slower]) - 100) < 0.05
    # No run of four steady beats: 60 / median gap.
    assert grid.steady_bpm([0.0, 0.5, 1.5, 2.0, 3.4]) == pytest.approx(60 / 0.75)
    assert grid.steady_bpm([0.0, 0.5]) == pytest.approx(120)


def test_tempo_window_follows_the_time_covered() -> None:
    # More beats at 140 but more time at 70: the window goes by time and leaves 140 out.
    slow = np.arange(0, 60, 60 / 70)
    fast = np.arange(slow[-1] + 60 / 140, slow[-1] + 45, 60 / 140)
    low, high = grid.tempo_window(np.concatenate([slow, fast]), 1.8, (55, 215))
    assert low <= 70 <= high < 140
    # One tempo: centred on it.
    low, high = grid.tempo_window(np.arange(0, 60, 0.5), 1.8, (55, 215))
    assert np.sqrt(low * high) == pytest.approx(120, rel=0.01)
    # At the edge of the range the window stays inside it.
    low, high = grid.tempo_window(np.arange(0, 60, 60 / 58), 1.8, (55, 215))
    assert low == pytest.approx(55)


def test_refine_reads_between_frames() -> None:
    frames = np.arange(200, dtype=np.float64)
    true = np.array([0.513, 1.207, 2.018])
    logits = np.full(200, -9.0)
    for t in true:
        logits = np.maximum(logits, 4 - (frames - t * grid.FPS) ** 2)
    rounded = np.round(true * grid.FPS) / grid.FPS
    refined = grid.refine(logits.astype(np.float32), rounded)
    assert np.allclose(refined, true, atol=0.002)
    # Nothing to hold on to: the beat stays where the path put it.
    assert grid.refine(np.zeros(200, dtype=np.float32), np.array([3.0])).tolist() == [3.0]


def test_explained_counts_beats_and_offbeats() -> None:
    times = np.arange(0, 20, 0.6)
    assert grid.explained(times + 0.02, times) == 1
    assert grid.explained(np.sort(np.concatenate([times, times[:-1] + 0.3])), times) == 1
    assert grid.explained(times[:-1] + 0.15, times) == 0


def test_free_bars_are_never_one_beat_long() -> None:
    times = np.arange(0.5, 12.5, 0.5)
    logits = np.full(700, -4.0, dtype=np.float32)
    strong = [1, 4, 5, 7, 10, 13]  # 4 and 5 are neighbours: only the surer one can stay
    for beat in strong:
        logits[round(times[beat] * grid.FPS)] = 3.0
    logits[round(times[5] * grid.FPS)] = 1.0
    down = np.flatnonzero(grid.free_bars(logits, times)).tolist()
    assert set(down) >= {1, 4, 7, 10, 13}
    assert 5 not in down
    assert min(np.diff(down)) >= 2
    assert max(np.diff(down)) <= 7
    assert grid.free_bars(logits, times[:1]) == [True]
