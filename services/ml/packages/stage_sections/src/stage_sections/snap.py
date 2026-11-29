"""allin1 segments → contract SectionSegments on the beat grid (pure; 21 V3 "boundaries snap to
downbeats").

allin1 labels map one to one onto `SectionLabel` (it has no `prechorus`); `start` and `end` (the
silence before and after the music) join their neighbours. Interior boundaries move to the nearest
downbeat of beats.json (ties to the earlier one). A segment that snaps to nothing, or that is
shorter than `min_bars` bars after snapping, joins the segment before it (the first one joins the
next). The first segment starts at 0 and the last ends at the song's end; ids are `s0000`, `s0001`…
"""

from __future__ import annotations

import bisect
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any

LABELS: dict[str, str] = {
    "intro": "intro",
    "verse": "verse",
    "chorus": "chorus",
    "bridge": "bridge",
    "solo": "solo",
    "inst": "inst",
    "outro": "outro",
    "break": "break",
}
EDGE_LABELS = frozenset({"start", "end"})


@dataclass(frozen=True)
class RawSegment:
    start: float  # seconds on the decoded-PCM timeline
    end: float
    label: str  # allin1's functional label


@dataclass
class _Piece:
    t0: float
    label: str
    confidence: float


def section_label(label: str) -> str:
    return LABELS.get(label, "unknown")


def nearest_downbeat(t: float, downbeats: Sequence[float]) -> float:
    i = bisect.bisect_left(downbeats, t)
    candidates = downbeats[max(0, i - 1) : i + 1]
    return min(candidates, key=lambda d: (abs(d - t), d))


def bar_count(t0: float, t1: float, downbeats: Sequence[float]) -> int:
    """Downbeats in [t0, t1): the bars a segment starts."""
    return bisect.bisect_left(downbeats, t1) - bisect.bisect_left(downbeats, t0)


def _snap(pieces: list[_Piece], downbeats: Sequence[float], duration_s: float) -> list[_Piece]:
    kept: list[_Piece] = []
    for piece in pieces:
        if not kept:
            kept.append(_Piece(0.0, piece.label, 1.0))
            continue
        t0 = nearest_downbeat(piece.t0, downbeats)
        if t0 >= duration_s:
            continue  # the previous segment runs to the end
        previous = kept[-1]
        if t0 <= previous.t0:
            # The previous segment snapped to nothing: this one takes its place.
            first = len(kept) == 1
            confidence = 1.0 if first else max(previous.confidence, piece.confidence)
            kept[-1] = _Piece(previous.t0, piece.label, confidence)
            continue
        kept.append(_Piece(t0, piece.label, piece.confidence))
    return kept


def _join_short(
    pieces: list[_Piece], downbeats: Sequence[float], duration_s: float, min_bars: int
) -> list[_Piece]:
    out = list(pieces)
    while len(out) > 1:
        ends = [p.t0 for p in out[1:]] + [duration_s]
        short = next(
            (i for i, p in enumerate(out) if bar_count(p.t0, ends[i], downbeats) < min_bars), None
        )
        if short is None:
            break
        if short == 0:
            following = out[1]
            out[0:2] = [_Piece(0.0, following.label, 1.0)]
        else:
            del out[short]
    return out


def build(
    raw: Sequence[RawSegment],
    downbeats: Sequence[float],
    duration_s: float,
    *,
    min_bars: int,
    confidence: Callable[[float], float],
) -> list[dict[str, Any]]:
    """Contract SectionSegment dicts; empty when allin1 found no musical segment."""
    beats = sorted(downbeats)
    pieces = [
        _Piece(s.start, section_label(s.label), confidence(s.start))
        for s in sorted(raw, key=lambda s: (s.start, s.end))
        if s.label not in EDGE_LABELS and s.end > s.start and s.start < duration_s
    ]
    if not pieces:
        return []
    pieces = _join_short(_snap(pieces, beats, duration_s), beats, duration_s, min_bars)
    ends = [p.t0 for p in pieces[1:]] + [duration_s]
    return [
        {
            "id": f"s{i:04d}",
            "t0": round(p.t0, 4),
            "t1": round(end, 4) if i < len(pieces) - 1 else duration_s,
            "label": p.label,
            "boundary_confidence": round(min(1.0, max(0.0, p.confidence)), 4),
        }
        for i, (p, end) in enumerate(zip(pieces, ends, strict=True))
    ]
