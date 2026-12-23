"""An onset/offset-regression CRNN (Kong et al. 2020) behind `NoteTranscriber` (torch island):
the bass checkpoint of Riley's `xavriley/midi-transcription-models`, trained on FiloBass.

2026-12-17 (eval/results/p2b): on the separated stem it finds 0.81 of real electric bass notes
(onset F1, held out) against Basic Pitch's 0.63, and 0.96 against 0.81 on the synthetic tracks.

The network is `kong_net.NoteCRNN`; the checkpoint comes from `scripts/fetch_models.py
kong-bass` and is loaded with `weights_only=True` (it holds NumPy arrays beside the tensors, so
NumPy's array types are allowed and nothing else). Audio is cut into 10 s segments with a 5 s hop
and the middle half of each segment is kept, as piano_transcription_inference does. Decoding is
its RegressionPostProcessor: an onset is a local peak of the onset regression above the
threshold, refined to a fraction of a frame; the note ends where the frame activity falls under
its threshold or an offset peak comes first. Raw confidence is the onset peak's height.
"""

# torch.from_numpy and torch.serialization are partially typed.
# pyright: reportUnknownMemberType=false, reportPrivateImportUsage=false

from __future__ import annotations

import threading
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.signal import resample_poly  # pyright: ignore[reportMissingTypeStubs, reportUnknownVariableType]
from splitune_ml_core import contracts, register

from .transcribers import RATE, NoteEvent, models_dir, ref_for

RECORD = "kong-crnn-filobass"
GUITAR_RECORD = "kong-crnn-guitar-fl"
MODEL_RATE = 16000
FPS = 100
LOWEST = 21
SEGMENT = 10 * MODEL_RATE
MAX_FRAMES = 600  # a note with no end found is closed after 6 s
KONG_DEFAULTS: dict[str, Any] = {
    "onset_threshold": 0.3,
    "offset_threshold": 0.3,
    "frame_threshold": 0.1,
    "min_freq_hz": None,
    "max_freq_hz": None,
    "batch": 8,
}


def regression_peaks(
    reg: NDArray[np.float32], threshold: float
) -> tuple[NDArray[np.bool_], NDArray[np.float32]]:
    """Per key: frames where the regression peaks above the threshold (monotonic over two frames
    each side) and the peak's offset from the frame in frames (Kong et al. §III-D)."""
    x = reg
    peak = np.zeros(x.shape, dtype=bool)
    shift = np.zeros(x.shape, dtype=np.float32)
    if len(x) < 5:
        return peak, shift
    mid = x[2:-2]
    is_peak = (
        (mid > threshold)
        & (mid >= x[1:-3])
        & (x[1:-3] >= x[:-4])
        & (mid >= x[3:-1])
        & (x[3:-1] >= x[4:])
    )
    before, after = x[1:-3], x[3:-1]
    lower = np.where(before > after, after, before)
    gap = mid - lower
    with np.errstate(divide="ignore", invalid="ignore"):
        moved = np.where(gap > 0, (after - before) / gap / 2, 0.0)
    peak[2:-2] = is_peak
    shift[2:-2] = np.where(is_peak, moved, 0.0)
    return peak, shift


def key_notes(
    frame: NDArray[np.float32],
    onset: NDArray[np.bool_],
    offset: NDArray[np.bool_],
    frame_threshold: float,
) -> list[tuple[int, int, bool]]:
    """(first frame, last frame, ended by itself) of one key's notes: from each onset to where the
    frame activity disappears, or to an offset peak when that lies nearer the disappearance than
    the onset. A note cut by the next onset of its key did not end by itself."""
    notes: list[tuple[int, int, bool]] = []
    begin: int | None = None
    gone: int | None = None
    released: int | None = None
    total = len(frame)
    for i in [*np.flatnonzero(onset | offset | (frame <= frame_threshold)).tolist(), total - 1]:
        if begin is not None and i - begin >= MAX_FRAMES:
            notes.append((begin, begin + MAX_FRAMES, True))
            begin = gone = released = None
        if onset[i]:
            if begin is not None:
                notes.append((begin, max(i - 1, 0), False))
                gone = released = None
            begin = i
        if begin is None or i <= begin:
            continue
        if frame[i] <= frame_threshold and gone is None:
            gone = i
        if offset[i] and released is None:
            released = i
        if gone is not None:
            early = released is not None and released - begin > gone - released
            notes.append((begin, released if early and released is not None else gone, True))
            begin = gone = released = None
        elif i == total - 1:
            notes.append((begin, i, True))
            begin = None
    return notes


def decode(posteriors: NDArray[np.float32], params: dict[str, Any]) -> list[NoteEvent]:
    """`posteriors` is [frames, 4, keys]: onset regression, offset regression, frame, velocity."""
    onset_reg, offset_reg, frame, velocity = (posteriors[:, k] for k in range(4))
    onsets, onset_shift = regression_peaks(onset_reg, float(params["onset_threshold"]))
    offsets, offset_shift = regression_peaks(offset_reg, float(params["offset_threshold"]))
    low = params["min_freq_hz"]
    high = params["max_freq_hz"]
    events: list[NoteEvent] = []
    for key in range(posteriors.shape[2]):
        pitch = key + LOWEST
        hz = 440.0 * 2.0 ** ((pitch - 69) / 12.0)
        if (low is not None and hz < float(low)) or (high is not None and hz > float(high)):
            continue
        if not onsets[:, key].any():
            continue
        for begin, end, ended in key_notes(
            frame[:, key], onsets[:, key], offsets[:, key], float(params["frame_threshold"])
        ):
            start = (begin + float(onset_shift[begin, key])) / FPS
            stop = (end + (float(offset_shift[end, key]) if ended else 0.0)) / FPS
            events.append(
                NoteEvent(
                    onset_s=max(0.0, start),
                    offset_s=max(stop, start + 1.0 / FPS),
                    pitch_midi=pitch,
                    velocity=int(np.clip(round(127 * float(velocity[begin, key])), 1, 127)),
                    confidence_raw=float(np.clip(onset_reg[begin, key], 0.0, 1.0)),
                )
            )
    events.sort(key=lambda e: (e.onset_s, e.pitch_midi))
    return events


def stitched(segments: NDArray[np.float32]) -> NDArray[np.float32]:
    """Segments [n, frames + 1, ...] at half-segment hops → one sequence: the first three
    quarters of the first, the middle half of the others, the rest of the last."""
    if len(segments) == 1:
        return segments[0]
    body = segments[:, :-1]
    quarter = body.shape[1] // 4
    parts = [body[0, : 3 * quarter]]
    parts += [body[i, quarter : 3 * quarter] for i in range(1, len(body) - 1)]
    parts.append(body[-1, quarter:])
    return np.concatenate(parts, axis=0)


class Kong:
    name = "kong"
    record = RECORD
    model_id = "kong-crnn/filobass-20000"
    defaults = KONG_DEFAULTS

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._model: Any = None

    def model_ref(self) -> contracts.ModelRef:
        return ref_for(self.record, self.model_id)

    def _load(self) -> Any:
        with self._lock:
            if self._model is None:
                import torch
                from numpy._core import multiarray  # pyright: ignore[reportMissingImports]
                from splitune_ml_core.device import torch_device

                from .kong_net import NoteCRNN

                (path,) = register.verify(
                    register.model(self.record),
                    models_dir() / register.WEIGHTS_DIRS[self.record],
                )
                # The checkpoint pickles NumPy arrays (its sampler state) under NumPy 1 names.
                allowed: list[Any] = [
                    (multiarray._reconstruct, "numpy.core.multiarray._reconstruct"),  # pyright: ignore[reportUnknownMemberType]
                    (multiarray.scalar, "numpy.core.multiarray.scalar"),
                    np.ndarray,
                    np.dtype,
                    *{type(np.dtype(t)) for t in ("f4", "f8", "i4", "i8", "u1", "b1")},
                ]
                with torch.serialization.safe_globals(allowed):
                    state = torch.load(str(path), map_location="cpu", weights_only=True)
                model = NoteCRNN()
                model.load_state_dict(state["model"])
                self._model = model.eval().to(torch_device())
            return self._model

    def warm(self) -> None:
        self._load()

    def posteriors(self, mono: NDArray[np.float32], batch: int) -> NDArray[np.float32]:
        """[frames, 4, keys] at 100 fps over the whole input."""
        import torch

        model = self._load()
        audio = np.asarray(resample_poly(mono, MODEL_RATE, RATE), dtype=np.float32)
        padded = np.pad(audio, (0, -len(audio) % SEGMENT))
        starts = range(0, max(len(padded) - SEGMENT, 0) + 1, SEGMENT // 2)
        device = next(model.parameters()).device
        out: list[NDArray[np.float32]] = []
        with torch.no_grad():
            for k in range(0, len(starts), batch):
                chunk = np.stack([padded[s : s + SEGMENT] for s in starts[k : k + batch]])
                out.append(model(torch.from_numpy(chunk).to(device)).float().cpu().numpy())
        frames = stitched(np.concatenate(out, axis=0))
        return frames[: int(np.ceil(len(audio) * FPS / MODEL_RATE)) + 1]

    def transcribe(self, mono: NDArray[np.float32], params: dict[str, Any]) -> list[NoteEvent]:
        if len(mono) < MODEL_RATE // 10:
            return []
        return decode(self.posteriors(mono, int(params["batch"])), params)


class KongGuitar(Kong):
    """The same network with the repository's `guitar-fl.pth` (guitab_fl.py gives its notes
    their strings; on its own it has none, so it is not a `notes.guitar` transcriber)."""

    name = "kong_guitar"
    record = GUITAR_RECORD
    model_id = "kong-crnn/guitar-fl"
