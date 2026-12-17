"""The sung-note rules (step 23) on synthetic curves: no weights, no audio."""

from __future__ import annotations

import itertools
from typing import Any

import numpy as np
import pytest
from numpy.typing import NDArray
from stage_notes import f0, sung
from stage_notes.f0 import Curve
from stage_notes.stage import f0_track
from stage_notes.voice import SUNG_DEFAULTS

HOP = 0.01


def hz(pitch: float) -> float:
    return 440.0 * 2.0 ** ((pitch - 69.0) / 12.0)


def curve(parts: list[tuple[float, float | None, float]]) -> Curve:
    """(seconds, MIDI pitch or None for a rest, voicing) one after the other."""
    pitches: list[float] = []
    voicing: list[float] = []
    for seconds, pitch, sure in parts:
        frames = round(seconds / HOP)
        pitches += [hz(pitch) if pitch is not None else 100.0] * frames
        voicing += [sure] * frames
    return Curve(HOP, np.array(pitches, np.float32), np.array(voicing, np.float32))


def params(**changed: Any) -> dict[str, Any]:
    return {**SUNG_DEFAULTS, **changed}


def test_runs_and_voiced_mask_hysteresis() -> None:
    assert sung.runs(np.array([0, 1, 1, 0, 1], dtype=np.bool_)) == [(1, 3), (4, 5)]
    assert sung.runs(np.zeros(0, dtype=np.bool_)) == []
    voicing = np.array([0.1, 0.35, 0.6, 0.4, 0.35, 0.2, 0.6, 0.6, 0.1, 0.45, 0.1], np.float32)
    mask = sung.voiced_mask(voicing, on=0.5, off=0.3, bridge=1, shortest=2)
    # Starts on the frame that led up to the crossing, lasts while above `off`, closes the one
    # frame gap, and the 0.45 that never reached `on` stays out.
    assert mask.tolist() == [False, True, True, True, True, True, True, True, False, False, False]


def test_a_short_voiced_run_is_dropped() -> None:
    voicing = np.array([0, 0.9, 0.9, 0, 0, 0, 0.9, 0.9, 0.9, 0.9, 0], np.float32)
    mask = sung.voiced_mask(voicing, 0.5, 0.3, bridge=1, shortest=3)
    assert sung.runs(mask) == [(6, 10)]


def test_segment_finds_the_notes_of_a_line() -> None:
    line = curve(
        [(0.2, None, 0.0), (0.5, 60, 0.9), (0.5, 64, 0.9), (0.3, None, 0.0), (0.6, 67, 0.9)]
    )
    notes = sung.segment(line, params(notes="curve"))
    assert [n.pitch_midi for n in notes] == [60, 64, 67]
    assert [n.onset_s for n in notes] == pytest.approx([0.2, 0.7, 1.5], abs=0.03)
    assert [n.offset_s for n in notes] == pytest.approx([0.7, 1.2, 2.1], abs=0.03)
    assert all(0.8 <= n.confidence_raw <= 1.0 for n in notes)


def test_vibrato_stays_one_note() -> None:
    t = np.arange(100) * HOP
    wobble = 62.0 + 0.4 * np.sin(2 * np.pi * 5.5 * t)
    line = Curve(
        HOP,
        (440.0 * 2.0 ** ((wobble - 69.0) / 12.0)).astype(np.float32),
        np.full(100, 0.9, np.float32),
    )
    notes = sung.segment(line, params(notes="curve"))
    assert [n.pitch_midi for n in notes] == [62]


def test_a_short_octave_jump_folds_back() -> None:
    pitch = np.full(60, 60.0)
    pitch[20:26] = 72.0
    smooth = sung.smooth_octaves(pitch, np.ones(60, dtype=np.bool_))
    assert smooth.tolist() == [60.0] * 60
    # A real leap of an octave that lasts is kept.
    pitch[20:] = 72.0
    assert sung.smooth_octaves(pitch, np.ones(60, dtype=np.bool_))[40] == 72.0


def test_monophonic_cuts_the_less_sure_note() -> None:
    notes = [
        sung.SungNote(0.0, 1.0, 60, 0.9),
        sung.SungNote(0.5, 1.5, 64, 0.5),
        sung.SungNote(0.2, 0.25, 72, 0.1),
    ]
    kept = sung.monophonic(notes)
    assert [(n.onset_s, n.offset_s, n.pitch_midi) for n in kept] == [(0.0, 1.0, 60), (1.0, 1.5, 64)]


def test_merge_same_joins_touching_notes_on_one_pitch() -> None:
    notes = [
        sung.SungNote(0.0, 0.5, 60, 0.8),
        sung.SungNote(0.5, 1.0, 60, 0.4),
        sung.SungNote(1.4, 1.8, 60, 0.6),
    ]
    merged = sung.merge_same(notes, 0.1)
    assert [(n.onset_s, n.offset_s) for n in merged] == [(0.0, 1.0), (1.4, 1.8)]
    assert merged[0].confidence_raw == pytest.approx(0.6)


def test_stretches_join_across_short_rests_and_stay_under_the_limit() -> None:
    line = curve(
        [
            (1.0, None, 0.0),
            (2.0, 60, 0.9),
            (0.2, None, 0.0),
            (2.0, 62, 0.9),
            (1.0, None, 0.0),
            (1.0, 64, 0.9),
        ]
    )
    found = sung.stretches(line, params(), 7.2)
    assert np.array(found) == pytest.approx(np.array([(0.85, 5.35), (6.05, 7.2)]), abs=0.03)
    long = curve(
        [(14.0, 60, 0.9), (0.6, None, 0.0), (9.0, 62, 0.9), (0.5, None, 0.0), (9.0, 64, 0.9)]
    )
    parts = sung.stretches(long, params(rest_ms=1000), 33.1)
    assert len(parts) == 2
    assert all(b - a <= sung.GAME_MAX_S + 2 * sung.GAME_PAD_S for a, b in parts)
    assert all(parts[i][1] <= parts[i + 1][0] + 1e-9 for i in range(len(parts) - 1))


def test_with_curve_takes_the_pitch_from_the_curve_and_ends_with_the_voice() -> None:
    line = curve([(0.5, 60.2, 0.9), (0.5, None, 0.0), (0.5, 64, 0.9)])
    spans = [(0.0, 1.0, 61.0), (1.0, 1.5, 64.2), (0.6, 0.9, 70.0)]
    notes = sung.with_curve(spans, line, params())
    # The first note keeps the curve's 60 over the model's 61 and stops where the voice does; the
    # span the curve never voices goes.
    assert [(n.onset_s, n.pitch_midi) for n in notes] == [(0.0, 60), (1.0, 64)]
    assert notes[0].offset_s == pytest.approx(0.5, abs=0.011)
    assert notes[0].confidence_raw < notes[1].confidence_raw
    untrimmed = sung.with_curve(spans, line, params(trim=False))
    assert untrimmed[0].offset_s == 1.0


def test_with_curve_keeps_the_models_octave_and_can_keep_its_pitch() -> None:
    line = curve([(0.5, 72, 0.9)])
    assert sung.with_curve([(0.0, 0.5, 60.1)], line, params())[0].pitch_midi == 60
    assert sung.with_curve([(0.0, 0.5, 71.0)], line, params(pitch="game"))[0].pitch_midi == 71


def test_choose_pitch_asks_the_curve_only_when_the_model_sits_between_two_notes() -> None:
    # Sure of its semitone: the model's pitch stands whatever the curve says.
    assert sung.choose_pitch(60.2, 61.0, "game_sure", 0.4) == 60
    # Between two notes (0.45 from 60): the curve decides, here the note above.
    assert sung.choose_pitch(60.45, 60.8, "game_sure", 0.4) == 61
    assert sung.choose_pitch(60.45, 60.1, "game_sure", 0.4) == 60
    # The curve far from the model's pitch is not a neighbour to choose: the model's stands.
    assert sung.choose_pitch(60.45, 63.0, "game_sure", 0.4) == 60
    # An octave apart: the model's octave, under every rule.
    assert sung.choose_pitch(60.45, 72.6, "game_sure", 0.4) == 60
    assert sung.choose_pitch(60.2, 72.3, "curve", 0.4) == 60
    assert sung.choose_pitch(60.2, 61.2, "curve", 0.4) == 61
    assert sung.choose_pitch(60.45, 60.8, "game", 0.4) == 60


def test_boundary_confidence_follows_the_curve_under_the_note() -> None:
    sure = np.full(40, 0.9, np.float32)
    quiet = np.zeros(5, np.float32)

    def score(pitch: float, voicing: NDArray[np.float32], before: NDArray[np.float32]) -> float:
        return sung.boundary_confidence(np.full(len(voicing), pitch), voicing, before, 60, 0.3)

    best = score(60.0, sure, quiet)
    # On its pitch, out of silence, voiced throughout: the surest note there is.
    assert best == pytest.approx(0.88, abs=0.01)
    assert score(60.0, sure, sure[:5]) < best  # sung straight out of the note before
    assert score(60.7, sure, quiet) < best  # the curve sits off the pitch
    half = sure.copy()
    half[20:] = 0.1
    assert score(60.0, half, quiet) < best  # the voice stops halfway
    # The curve never voices it and the voice was already sounding: the floor.
    assert score(60.0, np.zeros(40, np.float32), sure[:5]) == pytest.approx(0.06, abs=0.01)


def test_decode_reads_pitch_between_bins() -> None:
    salience = np.zeros((2, 360), np.float32)
    salience[0, 100] = 0.8
    salience[0, 101] = 0.8
    found, voicing = f0.decode(salience)
    cents = 1200.0 * np.log2(found[0] / 10.0)
    assert cents == pytest.approx(f0.CENTS_0 + f0.BIN_CENTS * 100.5, abs=0.01)
    assert voicing.tolist() == pytest.approx([0.8, 0.0])
    assert f0.decode(np.zeros((0, 360), np.float32))[0].shape == (0,)


def test_chunks_cover_every_frame_and_stitch_restores_a_constant() -> None:
    assert f0.chunks(1000) == [(0, 1000)]
    frames = 7000
    spans = f0.chunks(frames)
    assert spans[0][0] == 0
    assert spans[-1][1] == frames
    assert all(b - a <= f0.CHUNK_FRAMES for a, b in spans)
    assert all(spans[i][1] - spans[i + 1][0] >= f0.OVERLAP_FRAMES for i in range(len(spans) - 1))
    parts = [(a, np.full((b - a, 3), 0.5, np.float32)) for a, b in spans]
    assert np.allclose(f0.stitch(parts, frames), 0.5, atol=1e-5)


def test_f0_track_rounds_for_the_artefact() -> None:
    track = f0_track(
        Curve(HOP, np.array([220.04, 440.06], np.float32), np.array([0.123, 0.987], np.float32))
    )
    assert track["hop_s"] == HOP
    assert track["hz"] == pytest.approx([220.0, 440.1])
    assert track["voicing_prob"] == pytest.approx([0.12, 0.99])


def voice(pitches: list[int], rate: int) -> NDArray[np.float32]:
    """A sung-like line: each pitch held 0.6 s with harmonics and a little vibrato, 0.25 s rests."""
    out: list[NDArray[np.float64]] = [np.zeros(int(0.3 * rate))]
    for pitch in pitches:
        t = np.arange(int(0.6 * rate)) / rate
        wobble = pitch + 0.2 * np.sin(2 * np.pi * 5.5 * t)
        phase = 2 * np.pi * np.cumsum(440.0 * 2.0 ** ((wobble - 69.0) / 12.0)) / rate
        tone = sum(np.sin(h * phase) / h**1.5 for h in range(1, 9))
        fade = np.minimum(1.0, np.minimum(t, t[-1] - t) / 0.03)
        out += [tone * fade, np.zeros(int(0.25 * rate))]
    line = np.concatenate(out)
    return (0.3 * line / np.max(np.abs(line))).astype(np.float32)


@pytest.mark.models
def test_the_sung_chain_on_a_synthetic_voice() -> None:
    from splitune_ml_core import register
    from stage_notes import transcribers
    from stage_notes import voice as sung_voice

    try:
        for record in (sung_voice.RECORD, sung_voice.GAME_RECORD):
            register.verify(
                register.model(record), transcribers.models_dir() / register.WEIGHTS_DIRS[record]
            )
    except Exception:
        pytest.skip("RMVPE or GAME weights not installed (scripts/fetch_models.py rmvpe game)")
    pitches = [57, 60, 64, 62]
    mono = voice(pitches, transcribers.RATE)
    chain = sung_voice.Sung()
    notes, line = chain.transcribe_with_curve(mono, params(notes="curve"))
    assert [n.pitch_midi for n in notes] == pitches
    assert [n.onset_s for n in notes] == pytest.approx([0.3, 1.15, 2.0, 2.85], abs=0.05)
    assert line.hop_s == pytest.approx(0.01)
    assert len(line.hz) == pytest.approx(len(mono) / transcribers.RATE / 0.01, abs=2)
    # Voiced while a note sounds, unvoiced in the rests.
    assert float(line.voicing[60]) > 0.5
    assert float(line.voicing[100]) < 0.3
    assert float(line.hz[60]) == pytest.approx(hz(57), rel=0.03)
    # GAME's boundaries: one note at a time, each inside the voiced stretches, on the sung pitches.
    found, _ = chain.transcribe_with_curve(mono, params())
    assert found
    assert all(a.offset_s <= b.onset_s + 1e-6 for a, b in itertools.pairwise(found))
    assert {n.pitch_midi for n in found} <= set(pitches)
    assert all(0.0 <= n.confidence_raw <= 1.0 for n in found)
