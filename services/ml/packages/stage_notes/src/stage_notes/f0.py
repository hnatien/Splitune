"""Pitch curve of a sung voice: RMVPE's salience decoded to Hz and a voicing probability every
10 ms (23 Phase 3). numpy only on the outside; torch loads inside `Rmvpe`.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import librosa
import numpy as np
from numpy.typing import NDArray

RATE = 16000
HOP = 160
HOP_S = HOP / RATE
N_FFT = 1024
MEL_FMIN = 30.0
MEL_FMAX = 8000.0
BIN_CENTS = 20.0
# Bin 0 is 1997.38 cents above 10 Hz: 31.7 Hz (the checkpoint's own mapping).
CENTS_0 = 1997.3794084376191
# Seconds per forward pass, and what each pass shares with the next (the GRU reads both ways).
CHUNK_FRAMES = 3200
OVERLAP_FRAMES = 320


@dataclass(frozen=True)
class Curve:
    """Frame i is at i * hop_s. `hz` is the pitch whether or not the frame is voiced; `voicing`
    is the peak salience (0..1)."""

    hop_s: float
    hz: NDArray[np.float32]
    voicing: NDArray[np.float32]


def decode(salience: NDArray[np.float32]) -> tuple[NDArray[np.float32], NDArray[np.float32]]:
    """(frames, 360) salience → Hz from the weighted mean of the nine bins round the peak, and the
    peak itself as the voicing probability."""
    frames = salience.shape[0]
    if frames == 0:
        return np.zeros(0, np.float32), np.zeros(0, np.float32)
    padded = np.pad(salience, ((0, 0), (4, 4)))
    centre = np.argmax(salience, axis=1)
    columns = centre[:, None] + np.arange(9)[None, :]
    local = np.take_along_axis(padded, columns, axis=1)
    cents = CENTS_0 + BIN_CENTS * (columns - 4)
    weight = local.sum(axis=1)
    mean = (local * cents).sum(axis=1) / np.maximum(weight, 1e-9)
    hz = 10.0 * 2.0 ** (mean / 1200.0)
    return hz.astype(np.float32), salience.max(axis=1).astype(np.float32)


def log_mel(audio: NDArray[np.float32], basis: NDArray[np.float32]) -> NDArray[np.float32]:
    """(128, frames) log-mel of 16 kHz audio, as the checkpoint was trained on."""
    spectrum = np.abs(
        librosa.stft(audio, n_fft=N_FFT, hop_length=HOP, win_length=N_FFT, window="hann")
    )
    return np.log(np.maximum(basis @ spectrum, 1e-5)).astype(np.float32)


def mel_basis() -> NDArray[np.float32]:
    return librosa.filters.mel(
        sr=RATE, n_fft=N_FFT, n_mels=128, fmin=MEL_FMIN, fmax=MEL_FMAX, htk=True
    ).astype(np.float32)


def chunks(frames: int) -> list[tuple[int, int]]:
    """Frame ranges of the forward passes: CHUNK_FRAMES long, each sharing OVERLAP_FRAMES."""
    if frames <= CHUNK_FRAMES:
        return [(0, frames)]
    step = CHUNK_FRAMES - OVERLAP_FRAMES
    starts = range(0, max(frames - OVERLAP_FRAMES, 1), step)
    return [(s, min(s + CHUNK_FRAMES, frames)) for s in starts]


def stitch(parts: list[tuple[int, NDArray[np.float32]]], frames: int) -> NDArray[np.float32]:
    """Joins overlapping passes with a linear crossfade."""
    out = np.zeros((frames, parts[0][1].shape[1]), np.float32)
    weight = np.zeros(frames, np.float32)
    for start, part in parts:
        n = part.shape[0]
        w = np.ones(n, np.float32)
        ramp = min(OVERLAP_FRAMES, n)
        if start > 0:
            w[:ramp] = np.linspace(0.0, 1.0, ramp, endpoint=False, dtype=np.float32) + 1e-3
        if start + n < frames:
            w[-ramp:] = np.minimum(
                w[-ramp:], np.linspace(1.0, 0.0, ramp, endpoint=False, dtype=np.float32) + 1e-3
            )
        out[start : start + n] += part * w[:, None]
        weight[start : start + n] += w
    return (out / np.maximum(weight, 1e-6)[:, None]).astype(np.float32)


class Rmvpe:
    """The loaded network. `curve` takes mono audio at any rate."""

    def __init__(self, weights: str, device: str) -> None:
        import torch

        from .rmvpe_net import E2E

        self._torch: Any = torch
        self.device = device
        model = E2E()
        model.load_state_dict(torch.load(weights, map_location="cpu", weights_only=True))
        self._model: Any = model.to(device).eval()
        self._basis = mel_basis()

    def salience(self, audio16k: NDArray[np.float32]) -> NDArray[np.float32]:
        torch = self._torch
        mel = log_mel(audio16k, self._basis)
        frames = mel.shape[1]
        parts: list[tuple[int, NDArray[np.float32]]] = []
        for start, end in chunks(frames):
            piece = mel[:, start:end]
            pad = -piece.shape[1] % 32
            if pad:
                piece = np.pad(piece, ((0, 0), (0, pad)))
            with torch.inference_mode():
                hidden = self._model(torch.from_numpy(piece)[None].to(self.device))
            parts.append((start, hidden[0, : end - start].float().cpu().numpy()))
        return stitch(parts, frames)

    def curve(self, mono: NDArray[np.float32], rate: int) -> Curve:
        audio = mono if rate == RATE else librosa.resample(mono, orig_sr=rate, target_sr=RATE)
        hz, voicing = decode(self.salience(np.ascontiguousarray(audio, dtype=np.float32)))
        return Curve(HOP_S, hz, voicing)
