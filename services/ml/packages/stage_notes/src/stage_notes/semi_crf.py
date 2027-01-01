"""Transkun's note decoding (the backward Viterbi pass of its semi-CRF) on the CPU.

The package's own version launches about ten graphics-card operations for each of a segment's 690
frames, which took more than half of the piano stage. The score matrix is small enough to copy
over and decode with numpy; the intervals are the same (test_transkun.py compares them).
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray

Intervals = list[list[tuple[int, int]]]


def decode(
    score: NDArray[np.float32], skip: NDArray[np.float32], starts: list[int] | None = None
) -> Intervals:
    """The best set of non-overlapping intervals per track. `score` is [begin, track, end], `skip`
    [frame, track] the score of no event from a frame to the next, `starts` each track's first
    free frame."""
    frames, tracks, _ = score.shape
    last = frames - 1
    frame: NDArray[np.intp] = np.arange(frames, dtype=np.intp)
    alone = score[frame, :, frame]  # [frame, track]: an event that starts and ends here
    alone = np.where(alone > 0, alone, 0)
    best = np.zeros((tracks, frames), dtype=np.float32)
    best[:, last] = alone[last]
    jump = np.full((frames, tracks), -1, dtype=np.int64)  # end of the event begun here, -1 = none
    every: NDArray[np.intp] = np.arange(tracks, dtype=np.intp)
    for t in range(last - 1, -1, -1):
        ends = best[:, t + 1 :] + score[t, :, t + 1 :]
        pick = ends.argmax(axis=1)
        held = ends[every, pick]
        rest = best[:, t + 1] + skip[t]
        jump[t] = np.where(held > rest, pick + t + 1, -1)
        best[:, t] = np.maximum(held, rest) + alone[t]
    out: Intervals = []
    for track in range(tracks):
        t = starts[track] if starts is not None else 0
        ends_at, single = jump[:, track].tolist(), (alone[:, track] > 0).tolist()
        found: list[tuple[int, int]] = []
        while t < last:
            if single[t]:
                found.append((t, t))
            if ends_at[t] < 0:
                t += 1
            else:
                found.append((t, ends_at[t]))
                t = ends_at[t]
        if single[last]:
            found.append((last, last))
        out.append(found)
    return out


def install() -> None:
    """Makes the transkun package decode with it."""
    from importlib import import_module

    layer: Any = import_module("transkun.CRF.NeuralSemiCRFInterval").NeuralSemiCRFInterval
    if getattr(layer.decode, "on_cpu", False):
        return
    original: Any = layer.decode

    # The package's own argument names.
    def decode_on_cpu(
        self: Any,
        forcedStartPos: list[int] | None = None,  # noqa: N803
        forward: bool = False,
    ) -> Intervals:
        if forward:
            return original(self, forcedStartPos, forward)
        # The package keeps [end, begin, track].
        score = self.score.detach().float().permute(1, 2, 0).contiguous().cpu().numpy()
        return decode(score, self.noiseScore.detach().float().cpu().numpy(), forcedStartPos)

    decode_on_cpu.on_cpu = True  # pyright: ignore[reportFunctionMemberAccess]
    layer.decode = decode_on_cpu
