"""Recording tuning: retuning audio that is off A440 (stage_separation.pitch) and the guitar's or
bass's likely open-string tuning (07 §6.1, step 22 gap 4).
"""

from __future__ import annotations

from dataclasses import dataclass
from fractions import Fraction

import numpy as np
from numpy.typing import NDArray
from scipy.signal import (  # pyright: ignore[reportMissingTypeStubs]
    resample_poly,  # pyright: ignore[reportUnknownVariableType]
)

# Open-string tunings, string 1 (highest) first. Bass: 4 strings.
TUNINGS: dict[str, dict[str, tuple[int, ...]]] = {
    "guitar": {
        "standard": (64, 59, 55, 50, 45, 40),
        "half_step_down": (63, 58, 54, 49, 44, 39),
        "full_step_down": (62, 57, 53, 48, 43, 38),
        "drop_d": (64, 59, 55, 50, 45, 38),
        "drop_c_sharp": (63, 58, 54, 49, 44, 37),
        "drop_c": (62, 57, 53, 48, 43, 36),
    },
    "bass": {
        "standard": (43, 38, 33, 28),
        "half_step_down": (42, 37, 32, 27),
        "full_step_down": (41, 36, 31, 26),
        "drop_d": (43, 38, 33, 26),
    },
}


@dataclass(frozen=True)
class NoteLike:
    pitch_midi: int
    duration_s: float
    confidence: float


@dataclass(frozen=True)
class TuningSuggestion:
    name: str
    tuning_midi: tuple[int, ...]
    confidence: float


def suggest_tuning(
    notes: list[NoteLike],
    instrument: str,
    *,
    min_low_share: float,
    min_confidence: float,
    min_duration_s: float,
) -> TuningSuggestion:
    """The open-string tuning the notes most likely come from. A down-tuned recording sounds like
    an in-tune one in another key, so another tuning needs both (1) sustained, confident notes
    below the standard tuning's lowest string, at least `min_low_share` of them all (bleed.py takes
    out the bass's, not every one), and (2) more note time on
    its open strings than on the standard ones, which ring and are played often.

    Confidence is how far (2) goes: 0 = as much time on standard's open strings, 1 = none. The
    learner is shown the suggestion and picks; no tab is ever written in it unasked (07 §6.1)."""
    tunings = TUNINGS[instrument]
    standard = tunings["standard"]
    solid = [n for n in notes if n.confidence >= min_confidence and n.duration_s >= min_duration_s]
    low = [n for n in solid if n.pitch_midi < min(standard)]
    if not low or len(low) < min_low_share * len(solid):
        return TuningSuggestion("standard", standard, 1.0)
    lowest = sorted(n.pitch_midi for n in low)[len(low) // 10]  # robust to a stray junk note

    def open_time(tuning: tuple[int, ...]) -> float:
        return sum(n.duration_s for n in solid if n.pitch_midi in tuning)

    able = {name: open_time(t) for name, t in tunings.items() if min(t) <= lowest}
    best = max(able, key=lambda k: able[k], default="standard")
    if able.get(best, 0.0) <= open_time(standard):
        return TuningSuggestion("standard", standard, 0.0)
    confidence = 1.0 - open_time(standard) / able[best]
    return TuningSuggestion(best, tunings[best], round(confidence, 3))


def retuned(mono: NDArray[np.float32], cents: float) -> tuple[NDArray[np.float32], float]:
    """`mono` lowered by `cents` at the same sample rate (tape-speed resampling, so it is also
    slower), and the stretch factor: a time t in the result is t / stretch in `mono`."""
    ratio = Fraction(2 ** (cents / 1200)).limit_denominator(4000)
    out = resample_poly(mono, ratio.numerator, ratio.denominator)  # pyright: ignore[reportUnknownVariableType]
    return np.asarray(out, dtype=np.float32), ratio.numerator / ratio.denominator
