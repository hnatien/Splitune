from __future__ import annotations

from pathlib import Path

import numpy as np
import pretty_midi  # pyright: ignore[reportMissingTypeStubs]
import pytest
from splitune_eval import beat_grid, formats

# pyright: reportUnknownMemberType=false


def test_steadiness_counts_half_tempo_time_and_odd_bars() -> None:
    steady = np.arange(0, 40, 0.5)
    down = [i % 4 == 0 for i in range(len(steady))]
    assert beat_grid.steadiness(steady, down) == {"half_double": 0, "odd_bars": 0}
    # The last 10 of 40 s at half tempo, one bar of 2 among the bars of 4.
    halved = np.concatenate([np.arange(0, 30, 0.5), np.arange(30, 41, 1.0)])
    flags = [i % 4 == 0 for i in range(len(halved))]
    flags[2] = True
    found = beat_grid.steadiness(halved, flags)
    assert found["half_double"] == pytest.approx(25, abs=0.1)
    assert found["odd_bars"] == pytest.approx(100 * 2 / 18, abs=0.1)
    assert beat_grid.steadiness(steady[:3], down[:3]) == {}


def test_accuracy_tells_the_right_level_from_an_octave_error() -> None:
    beats = np.arange(0, 60, 0.5)
    ref = formats.BeatTimes(beats, beats[::4])
    exact = beat_grid.accuracy(ref, beats, [i % 4 == 0 for i in range(len(beats))])
    assert exact == {"f": 1, "cmlt": 1, "amlt": 1, "downbeat_f": 1}
    half = beat_grid.accuracy(ref, beats[::2], [i % 2 == 0 for i in range(60)])
    assert half["cmlt"] == 0
    assert half["amlt"] == 1


@pytest.mark.parametrize(("offset", "follows"), [(0.0, True), (0.07, False)])
def test_midi_map_that_misses_its_own_notes_is_flagged(
    tmp_path: Path, offset: float, follows: bool
) -> None:
    midi = pretty_midi.PrettyMIDI(initial_tempo=100)
    track = pretty_midi.Instrument(0)
    for i in range(64):
        start = 1.2 + i * 0.3 + offset
        track.notes.append(pretty_midi.Note(80, 60, start, start + 0.2))
    midi.instruments.append(track)
    midi.write(str(tmp_path / "song.mid"))
    ref, ok = beat_grid.midi_beats(tmp_path / "song.mid", 15.0)
    assert ok is follows
    assert ref.beats[0] >= 1.2 + offset - 0.05  # from the first note ...
    assert ref.beats[-1] < 15  # ... to the end of the audio
