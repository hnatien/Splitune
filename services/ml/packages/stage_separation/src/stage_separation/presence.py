"""What the note and chord stages need to know about raw stems besides the audio (29 §3.3): the
run's lag against the mixture and which parts are absent. `separate` measures it and records it in
separation.json, so those stages start while `stem_post` is still encoding; `stem_post` follows the
same record."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

import numpy as np

from . import dsp
from .dsp import Audio

# Part of the `separate` cache key: another rule finds other parts.
RULE: dict[str, Any] = {
    "align_max_lag": 2048,
    "activity_rel_db": -20.0,
    "activity_abs_db": -50.0,
    "empty_active_fraction": 0.02,
    "empty_energy_ratio": 0.001,
}


@dataclass(frozen=True)
class Measured:
    activity: dsp.Activity
    energy_ratio: float  # stem energy / mixture energy
    empty: bool


def lag(mixture: Audio, stems: Iterable[Audio], rule: dict[str, Any] = RULE) -> int:
    """One lag for the run, from the sum of its stems."""
    total = np.sum(list(stems), axis=0, dtype=np.float32)
    return dsp.alignment_lag(mixture, total, max_lag=int(rule["align_max_lag"]))


def measure(
    audio: Audio, mixture: Audio, mix_energy: float, rule: dict[str, Any] = RULE
) -> Measured:
    ratio = dsp.energy(audio) / mix_energy if mix_energy > 0 else 0.0
    activity = dsp.activity(
        audio,
        mixture,
        rel_db=float(rule["activity_rel_db"]),
        abs_db=float(rule["activity_abs_db"]),
    )
    empty = activity.active_fraction < float(rule["empty_active_fraction"]) or ratio < float(
        rule["empty_energy_ratio"]
    )
    return Measured(activity, ratio, empty)
