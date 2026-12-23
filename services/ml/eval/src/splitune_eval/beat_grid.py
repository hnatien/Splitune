"""Scores of the beat grid (08 §3 "Beats"): against a true beat map, and its steadiness where there
is none. `regression_values` is the part the regression suite runs."""
# pyright: reportUnknownMemberType=false, reportUnknownVariableType=false, reportUnknownArgumentType=false, reportMissingTypeStubs=false

from __future__ import annotations

import statistics
from collections import Counter
from collections.abc import Sequence
from pathlib import Path

import mir_eval
import numpy as np
from numpy.typing import NDArray

from . import formats
from .local import LocalRun

Floats = NDArray[np.float64]

VARIANT = (
    f"mir_eval {mir_eval.__version__}: beat and downbeat F-measure ±70 ms, CMLt/AMLt at 17.5 % "
    "tolerance, first 5 s trimmed. Half/double: share of the time between beats whose gap is "
    "1.75-2.3 or 0.43-0.58 times the song's median gap. Odd bars: share of bars that do not have "
    "the song's most common number of beats"
)


def steadiness(times: Floats, is_downbeat: Sequence[bool]) -> dict[str, float]:
    """Needs no reference: `half_double` and `odd_bars`, in percent."""
    gaps = np.diff(times)
    if len(gaps) < 4:
        return {}
    ratio = gaps / np.median(gaps)
    off = ((ratio > 1.75) & (ratio < 2.3)) | ((ratio > 0.43) & (ratio < 0.58))
    bars = Counter(np.diff(np.flatnonzero(is_downbeat)).tolist())
    total = sum(bars.values())
    modal = bars.most_common(1)[0][1] if bars else 0
    return {
        "half_double": 100 * float(gaps[off].sum() / gaps.sum()),
        "odd_bars": 100 * (1 - modal / total) if total else 0.0,
    }


def accuracy(
    ref: formats.BeatTimes, times: Floats, is_downbeat: Sequence[bool]
) -> dict[str, float]:
    trim = mir_eval.beat.trim_beats
    beats, estimate = trim(ref.beats), trim(times)
    _, cmlt, _, amlt = mir_eval.beat.continuity(beats, estimate)
    scores = {
        "f": float(mir_eval.beat.f_measure(beats, estimate)),
        "cmlt": float(cmlt),
        "amlt": float(amlt),
    }
    if ref.downbeats is not None:
        down = trim(times[np.asarray(is_downbeat, dtype=bool)])
        scores["downbeat_f"] = float(mir_eval.beat.f_measure(trim(ref.downbeats), down))
    return scores


def midi_beats(path: Path, duration_s: float) -> tuple[formats.BeatTimes, bool]:
    """Beat map of a Slakh `all_src.mid` from its first note on, and whether the notes follow it.
    Some of Slakh's source MIDIs were played in freely, or start off their own grid: there the map
    is not where the beat is heard. Judged from the MIDI alone: the notes' phase within a sixteenth
    must agree (mean resultant ≥ 0.25) and sit on the line (within 0.04 beats)."""
    import pretty_midi

    midi = pretty_midi.PrettyMIDI(str(path))
    onsets = np.array(sorted(n.start for i in midi.instruments for n in i.notes))
    beats, downbeats = midi.get_beats(), midi.get_downbeats()
    inside = onsets[(onsets >= beats[0]) & (onsets < beats[-1])]
    phase = np.exp(2j * np.pi * 4 * np.interp(inside, beats, np.arange(len(beats)))).mean()
    follows = bool(abs(phase) >= 0.25 and abs(np.angle(phase)) / (8 * np.pi) <= 0.04)

    def heard(times: Floats) -> Floats:
        return times[(times >= onsets[0] - 0.05) & (times < duration_s)]

    return formats.BeatTimes(heard(beats), heard(downbeats)), follows


def regression_values(
    root: Path, tracks: Sequence[str], work: Path
) -> tuple[dict[str, float], dict[str, float]]:
    """Means over BabySlakh full mixes through the shipped `decode` → `beats` stages: (values,
    seconds), keys `beats/...` as `regress.Measured` takes them. `beats/half_double` and
    `beats/odd_bars` are percentages where lower is better."""
    run = LocalRun(work / "beats")
    rows: dict[str, list[float]] = {}
    seconds = 0.0
    for name in tracks:
        decoded = run.decode(root / name / "mix.wav")
        out = run.run("beats", {}, decoded)
        seconds += float(out.metrics.get("gpu_s", out.metrics.get("cpu_s", 0.0)))
        est = formats.beats(Path(out.files["beats"]))
        assert est.downbeats is not None
        flags = np.isin(est.beats, est.downbeats).tolist()
        ref, _ = midi_beats(root / name / "all_src.mid", decoded.duration_s)
        for key, value in (accuracy(ref, est.beats, flags) | steadiness(est.beats, flags)).items():
            rows.setdefault(f"beats/{key}", []).append(value)
    return {k: statistics.fmean(v) for k, v in rows.items()}, {"beats/model": seconds}
