"""String assignment for the guitar CRNN's notes (guitab_fl.py) and, with the weights installed,
the two models together on plucked tones."""

from __future__ import annotations

import numpy as np
import pytest
from numpy.typing import NDArray
from stage_notes import guitab, guitab_fl, kong
from stage_notes.transcribers import NoteEvent


def posterior(frames: int) -> NDArray[np.float32]:
    """E25's tab posterior with every string silent."""
    tab = np.zeros((frames, 6, guitab.N_FRETS + 1), dtype=np.float32)
    tab[:, :, 0] = 1.0
    return tab


def sound(tab: NDArray[np.float32], start: int, column: int, fret: int, level: float) -> None:
    tab[start : start + 20, column, 0] = 1.0 - level
    tab[start : start + 20, column, fret + 1] = level


def heard(onset_s: float, pitch: int) -> NoteEvent:
    return NoteEvent(onset_s, onset_s + 0.3, pitch, 80, 0.9)


def test_a_note_guitab_missed_takes_its_string_from_the_posterior_at_its_onset() -> None:
    tab = posterior(200)
    start = round(1.0 * guitab.FPS)
    sound(tab, start, 2, 7, 0.6)  # A3 on the D string (column 2), 7th fret
    sound(tab, start, 3, 2, 0.2)  # and, weaker, on the G string, 2nd fret
    (note,) = guitab_fl.with_strings([heard(1.0, 57)], [], tab, 1.0, 3, 0.05)
    assert note.string_probs == pytest.approx((0.0, 0.0, 0.25, 0.75, 0.0, 0.0))
    assert (note.onset_s, note.pitch_midi) == (1.0, 57)
    assert note.confidence_raw == guitab_fl.agreed_confidence(0.9, None)


def test_a_note_guitab_also_found_takes_guitabs_own_string_probabilities() -> None:
    own = NoteEvent(1.03, 1.4, 57, 90, 0.8, string_probs=(0.0, 0.0, 0.9, 0.1, 0.0, 0.0))
    far = NoteEvent(1.2, 1.5, 57, 90, 0.8, string_probs=(0.0, 0.0, 0.0, 1.0, 0.0, 0.0))
    other = NoteEvent(1.0, 1.4, 59, 90, 0.8, string_probs=(0.0, 1.0, 0.0, 0.0, 0.0, 0.0))
    (note,) = guitab_fl.with_strings(
        [heard(1.0, 57)], [far, other, own], posterior(200), 1.0, 3, 0.05
    )
    assert note.string_probs == own.string_probs


def test_a_note_guitab_hears_on_no_string_gets_no_cue() -> None:
    (note,) = guitab_fl.with_strings([heard(1.0, 57)], [], posterior(200), 1.0, 3, 0.05)
    assert note.string_probs is None


def test_a_recording_off_a440_is_read_where_guitab_heard_it() -> None:
    # E25 heard the recording retuned, so slower: the note's frame moves with time.
    tab = posterior(400)
    stretch = 1.5
    sound(tab, round(1.0 * guitab.FPS * stretch), 2, 7, 0.6)
    (note,) = guitab_fl.with_strings([heard(1.0, 57)], [], tab, stretch, 3, 0.05)
    assert note.string_probs == pytest.approx((0.0, 0.0, 0.0, 1.0, 0.0, 0.0))


@pytest.mark.models
def test_both_models_on_plucked_tones() -> None:
    from splitune_ml_core import register
    from splitune_ml_core.errors import StageError
    from stage_notes import transcribers

    try:
        for record in (kong.GUITAR_RECORD, "guitab-e25"):
            register.verify(
                register.model(record), transcribers.models_dir() / register.WEIGHTS_DIRS[record]
            )
    except StageError as error:
        if error.code != "weights_missing":
            raise
        pytest.skip("guitar weights not installed (scripts/fetch_models.py kong-guitar guitab)")
    rate = transcribers.RATE
    pitches = [52, 55, 57, 59]  # E3 G3 A3 B3
    parts = [np.zeros(int(0.3 * rate))]
    for pitch in pitches:
        t = np.arange(int(0.5 * rate)) / rate
        hz = 440.0 * 2.0 ** ((pitch - 69) / 12.0)
        tone = sum(np.sin(2 * np.pi * hz * h * t) / h**1.2 for h in range(1, 9))
        parts += [tone * np.exp(-3.0 * t) * np.minimum(1.0, t / 0.005), np.zeros(int(0.1 * rate))]
    line = np.concatenate(parts)
    mono = (0.4 * line / np.max(np.abs(line))).astype(np.float32)
    chain = transcribers.get("guitab_fl")
    notes = chain.transcribe(mono, {**chain.defaults, "string_cue": True, "bends": False})
    assert [n.pitch_midi for n in notes] == pitches
    assert [n.onset_s for n in notes] == pytest.approx([0.3, 0.9, 1.5, 2.1], abs=0.03)
    assert all(n.string_probs is None or len(n.string_probs) == 6 for n in notes)
    assert chain.model_ref().model_id == "kong-crnn/guitar-fl"


def test_two_models_agreeing_is_surer_than_one() -> None:
    sure = guitab_fl.agreed_confidence(0.75, 0.9)
    alone = guitab_fl.agreed_confidence(0.75, None)
    assert sure > 0.9 > 0.6 > alone
    assert guitab_fl.agreed_confidence(0.5, None) < 0.2  # marked doubtful
    assert guitab_fl.agreed_confidence(0.9, None) > alone
    # The ends of the scale have no log-odds; they still give a confidence.
    assert guitab_fl.agreed_confidence(0.0, None) == 0
    assert guitab_fl.agreed_confidence(1.0, 1.0) == 1
