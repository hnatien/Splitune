"""The bass CRNN's decoding (kong.py) and, with the weights installed, the model on a tone."""

from __future__ import annotations

import numpy as np
import pytest
from numpy.typing import NDArray
from stage_notes import kong


def posteriors(frames: int) -> NDArray[np.float32]:
    return np.zeros((frames, 4, 88), dtype=np.float32)


def bump(track: NDArray[np.float32], at: int, values: tuple[float, ...]) -> None:
    half = len(values) // 2
    track[at - half : at - half + len(values)] = values


def test_a_peak_is_found_once_and_moved_towards_its_higher_neighbour() -> None:
    reg = np.zeros((40, 1), dtype=np.float32)
    bump(reg[:, 0], 10, (0.1, 0.3, 0.6, 0.5, 0.2))
    bump(reg[:, 0], 25, (0.05, 0.1, 0.2, 0.1, 0.05))  # under the threshold
    peak, shift = kong.regression_peaks(reg, 0.3)
    assert np.flatnonzero(peak[:, 0]).tolist() == [10]
    # Kong et al. §III-D: (after - before) / (peak - lower neighbour) / 2 = 0.2 / 0.3 / 2.
    assert shift[10, 0] == pytest.approx(1 / 3)


def test_a_note_ends_where_the_frame_activity_disappears() -> None:
    post = posteriors(300)
    key = 40 - kong.LOWEST
    bump(post[:, 0, key], 50, (0.2, 0.5, 0.9, 0.5, 0.2))
    post[50:120, 2, key] = 0.8
    post[50, 3, key] = 0.5
    (note,) = kong.decode(post, dict(kong.KONG_DEFAULTS))
    assert note.pitch_midi == 40
    assert note.onset_s == pytest.approx(0.5)
    assert note.offset_s == pytest.approx(1.2)
    assert note.confidence_raw == pytest.approx(0.9)
    assert note.velocity == 64


def test_an_offset_peak_near_the_disappearance_ends_the_note_first() -> None:
    post = posteriors(300)
    bump(post[:, 0, 10], 50, (0.2, 0.5, 0.9, 0.5, 0.2))
    post[50:120, 2, 10] = 0.8
    bump(post[:, 1, 10], 110, (0.1, 0.4, 0.8, 0.4, 0.1))
    (note,) = kong.decode(post, dict(kong.KONG_DEFAULTS))
    assert note.offset_s == pytest.approx(1.1)


def test_a_second_onset_of_the_same_key_cuts_the_first_note() -> None:
    post = posteriors(300)
    for at in (50, 90):
        bump(post[:, 0, 10], at, (0.2, 0.5, 0.9, 0.5, 0.2))
    post[50:150, 2, 10] = 0.8
    first, second = kong.decode(post, dict(kong.KONG_DEFAULTS))
    assert (first.onset_s, first.offset_s) == (pytest.approx(0.5), pytest.approx(0.89))
    assert (second.onset_s, second.offset_s) == (pytest.approx(0.9), pytest.approx(1.5))


def test_a_note_that_never_ends_is_closed_at_the_last_frame_or_after_six_seconds() -> None:
    post = posteriors(900)
    bump(post[:, 0, 10], 50, (0.2, 0.5, 0.9, 0.5, 0.2))
    post[:, 2, 10] = 0.8
    (note,) = kong.decode(post, dict(kong.KONG_DEFAULTS))
    assert note.offset_s == pytest.approx(6.5)
    (short,) = kong.decode(post[:200], dict(kong.KONG_DEFAULTS))
    assert short.offset_s == pytest.approx(1.99)


def test_pitches_outside_the_range_are_left_out() -> None:
    post = posteriors(100)
    for pitch in (28, 40, 88):  # E1, E2, E6
        bump(post[:, 0, pitch - kong.LOWEST], 30, (0.2, 0.5, 0.9, 0.5, 0.2))
        post[30:60, 2, pitch - kong.LOWEST] = 0.8
    params = {**kong.KONG_DEFAULTS, "min_freq_hz": 30, "max_freq_hz": 600}
    assert [n.pitch_midi for n in kong.decode(post, params)] == [28, 40]
    assert len(kong.decode(post, dict(kong.KONG_DEFAULTS))) == 3


def test_segments_are_stitched_from_their_middle_halves() -> None:
    # Three 8-frame segments (plus the extra centred frame) at a 4-frame hop cover 16 frames.
    segments = np.stack(
        [np.arange(start, start + 9, dtype=np.float32)[:, None] for start in (0, 4, 8)]
    )
    assert kong.stitched(segments)[:, 0].tolist() == list(range(16))
    assert kong.stitched(segments[:1])[:, 0].tolist() == list(range(9))


@pytest.mark.models
def test_the_bass_model_on_a_plucked_line() -> None:
    from splitune_ml_core import register
    from splitune_ml_core.errors import StageError
    from stage_notes import transcribers

    try:
        register.verify(
            register.model(kong.RECORD),
            transcribers.models_dir() / register.WEIGHTS_DIRS[kong.RECORD],
        )
    except StageError as error:
        if error.code != "weights_missing":
            raise
        pytest.skip("bass weights not installed (scripts/fetch_models.py kong-bass)")
    rate = transcribers.RATE
    pitches = [40, 43, 45, 47]  # E2 G2 A2 B2
    parts = [np.zeros(int(0.3 * rate))]
    for pitch in pitches:
        t = np.arange(int(0.5 * rate)) / rate
        hz = 440.0 * 2.0 ** ((pitch - 69) / 12.0)
        tone = sum(np.sin(2 * np.pi * hz * h * t) / h**1.2 for h in range(1, 7))
        parts += [tone * np.exp(-3.0 * t) * np.minimum(1.0, t / 0.005), np.zeros(int(0.1 * rate))]
    line = np.concatenate(parts)
    mono = (0.4 * line / np.max(np.abs(line))).astype(np.float32)
    chain = transcribers.get("kong")
    notes = chain.transcribe(mono, {**chain.defaults, "min_freq_hz": 30, "max_freq_hz": 600})
    assert [n.pitch_midi for n in notes] == pitches
    assert [n.onset_s for n in notes] == pytest.approx([0.3, 0.9, 1.5, 2.1], abs=0.03)
    assert all(0.3 < n.confidence_raw <= 1.0 for n in notes)
