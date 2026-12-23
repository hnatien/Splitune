"""The beat path on synthetic activations (06 §4): no model weights."""

from __future__ import annotations

from collections.abc import Sequence
from pathlib import Path

import numpy as np
import pytest
import torch
from numpy.typing import NDArray
from splitune_ml_core.stage_api import StageJob
from stage_beats import grid, stage, track

Floats = NDArray[np.float64]
SETTINGS = stage.settings(stage.DEFAULTS)
SURE, SILENT = 4.0, -7.0  # logits as final0 gives them on and between clear beats


def steady(bpm: float, seconds: float, start: float = 0.5) -> Floats:
    return np.arange(start, start + seconds, 60 / bpm)


def logits(
    peaks: Floats, downbeats: Floats, seconds: float
) -> tuple[NDArray[np.float32], NDArray[np.float32]]:
    frames = np.arange(int(seconds * grid.FPS), dtype=np.float64)

    def peaked(times: Floats) -> NDArray[np.float32]:
        out = np.full(len(frames), SILENT)
        for t in times:
            out = np.maximum(out, SURE - 3 * (frames - t * grid.FPS) ** 2)
        return out.astype(np.float32)

    return peaked(peaks), peaked(downbeats)


def path(peaks: Floats, downbeats: Floats) -> track.Track:
    return track.track(*logits(peaks, downbeats, float(peaks[-1]) + 1), SETTINGS)


def bars(is_downbeat: Sequence[bool]) -> set[int]:
    return set(np.diff(np.flatnonzero(is_downbeat)).tolist())


def assert_beats(found: track.Track, true: Floats, within: float = 0.02) -> None:
    """Every true beat has one beat of the path on it (the edges may add one)."""
    assert np.abs(found.times[:, None] - true[None]).min(axis=0).max() < within
    assert abs(len(found.times) - len(true)) <= 1


@pytest.mark.parametrize("per_bar", [3, 4])
def test_steady_song(per_bar: int) -> None:
    beats = steady(113, 60)
    found = path(beats, beats[::per_bar])
    assert_beats(found, beats)
    assert bars(found.is_downbeat) == {per_bar}
    assert not found.free_tempo


def test_half_tempo_stretch_gets_its_beats_back() -> None:
    # The audit's "Mallory" case: 150 BPM, and every other beat missing for 40 of 120 s.
    beats = steady(150, 120)
    index = np.arange(len(beats))
    missing = (beats > 40) & (beats < 80) & (index % 2 == 1)
    raw, _ = track.peaks(*logits(beats[~missing], beats[::4], 122))
    assert np.diff(raw).max() == pytest.approx(0.8, abs=0.03)  # what shipped before
    found = path(beats[~missing], beats[::4])
    # Without a peak the DBN places the beat inside its beat range, a sixteenth of the beat.
    assert_beats(found, beats, within=0.05)
    assert bars(found.is_downbeat) == {4}  # no odd bar at either seam


def test_double_tempo_stretch_loses_the_extra_beats() -> None:
    beats = steady(80, 120)
    extra = (beats[:-1] + beats[1:]) / 2
    extra = extra[(extra > 50) & (extra < 80)]
    found = path(np.sort(np.concatenate([beats, extra])), beats[::4])
    assert_beats(found, beats)
    assert bars(found.is_downbeat) == {4}


def test_lasting_tempo_change_stays() -> None:
    slow = steady(90, 60)
    fast = steady(140, 60, start=float(slow[-1]) + 60 / 140)
    beats = np.concatenate([slow, fast])
    found = path(beats, beats[::4])
    assert_beats(found, beats)
    gaps = np.diff(found.times)
    assert np.median(gaps[:60]) == pytest.approx(60 / 90, abs=0.005)
    assert np.median(gaps[-100:]) == pytest.approx(60 / 140, abs=0.005)
    assert not found.free_tempo


def test_pickup_keeps_its_place() -> None:
    beats = steady(100, 60)
    found = path(beats, beats[2::4])
    labels = grid.label_beats(found.is_downbeat, 4)
    first = int(np.argmin(np.abs(found.times - beats[0])))
    assert labels.beat_in_bar[first : first + 4] == [3, 4, 1, 2]
    assert labels.bars[first : first + 3] == [-1, -1, 0]


def test_rubato_keeps_the_peaks() -> None:
    # Phrases that slow down by half and jump back, each beat a little off: no steady tempo.
    rng = np.random.default_rng(1)
    gaps = np.tile(np.concatenate([np.linspace(0.45, 1.0, 7), [1.5, 0.5]]), 14)
    beats = 0.5 + np.cumsum(gaps * rng.uniform(0.8, 1.25, len(gaps)))
    found = path(beats, beats[::3])
    assert found.free_tempo
    assert_beats(found, beats)
    assert min(bars(found.is_downbeat)) >= 2
    # A song that only drifts (a live take without a click) is not free.
    drift = 0.5 + np.cumsum(np.linspace(0.5, 0.62, 200))
    assert not path(drift, drift[::4]).free_tempo


def test_same_beats_as_beat_this_own_postprocessor() -> None:
    from beat_this.model.postprocessor import (  # pyright: ignore[reportMissingTypeStubs]
        Postprocessor,
    )

    # Smooth noise around the threshold: ties, plateaus, near misses, downbeats off the beat.
    rng = np.random.default_rng(3)
    noise = np.convolve(rng.normal(0, 6, 6004), np.ones(5) / 5, "valid").round(1)
    beat = noise.astype(np.float32)
    downbeat = np.roll(beat - 2, 2)
    for kind, ours in (
        ("minimal", track.peaks(beat, downbeat)),
        ("dbn", track.dbn(beat, downbeat, SETTINGS)),
    ):
        times, downbeats = Postprocessor(type=kind)(torch.tensor(beat), torch.tensor(downbeat))
        assert len(times) > 100
        assert np.allclose(ours[0], times)
        assert np.allclose(ours[0][np.array(ours[1])], downbeats)


def test_few_or_no_beats() -> None:
    beats = np.array([0.5, 1.0])
    found = path(beats, beats[:1])
    assert len(found.times) >= 2
    nothing = np.full(500, SILENT, dtype=np.float32)
    assert len(track.track(nothing, nothing, SETTINGS).times) == 0


def test_document_has_the_fine_tempo_and_one_metre(tmp_path: Path) -> None:
    beats = steady(113, 60)
    beat, downbeat = logits(beats, beats[::3], 61)
    job = StageJob(
        stage="beats",
        analysis_id="0192f6c4-8b00-7a00-8000-0000000000aa",
        user_id="u1",
        artefact_version=1,
        params=stage.DEFAULTS,
        inputs={},
        workdir=str(tmp_path),
        cache_dir=str(tmp_path),
        audio_hash="c" * 64,
        duration_s=61.0,
    )
    found = track.track(beat, downbeat, SETTINGS)
    document = stage.build(
        job, (1 / (1 + np.exp(-beat))).astype(np.float32), found, stage.DEFAULTS, []
    )
    assert document.bpm == pytest.approx(113, abs=0.05)
    assert document.meter.numerator == 3
    assert document.bpm_curve is None
    assert not document.tempo_octave_ambiguous
