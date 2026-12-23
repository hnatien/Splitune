"""Does the recording have keys? PANNs Cnn14 (ONNX, CPU) on the mixture, asked only by the piano
rescue in `separate` when the chain's piano stem is near silent (06 §2, step 29).

The song is cut into 10 s windows (the tagger's training clip length); the probability is the mean
over the most confident quarter of windows, so keys that play in only some sections still count.
"""

from __future__ import annotations

import math
import threading
from typing import cast

import numpy as np
import onnxruntime as ort  # pyright: ignore[reportMissingTypeStubs]
from numpy.typing import NDArray
from scipy.signal import resample_poly  # pyright: ignore[reportMissingTypeStubs, reportUnknownVariableType]
from splitune_ml_core import contracts, register

from .dsp import RATE

RECORD = "panns-cnn14"
MODEL_ID = "panns/cnn14"
MODEL_RATE = 32000
BATCH = 4
WINDOW_S = 10
TOP_FRACTION = 0.25
MIN_LAST_WINDOW_S = 2
# AudioSet indices (class_labels_indices.csv): Keyboard (musical), Piano, Electric piano, Organ,
# Electronic organ, Hammond organ, Synthesizer, Harpsichord. The piano part covers keys generally.
KEYS_CLASSES = (152, 153, 154, 155, 156, 157, 158, 160)

_lock = threading.Lock()
_session: ort.InferenceSession | None = None


def model_ref() -> contracts.ModelRef:
    record = register.model(RECORD)
    return contracts.ModelRef(
        model_id=MODEL_ID,
        version=record.version,
        weights_sha256=record.weights.sha256,
        provider="self_hosted",
        register_tier=record.tier,
    )


def session() -> ort.InferenceSession:
    """Verified against the register on first use, then kept for the island's lifetime."""
    global _session
    with _lock:
        if _session is None:
            from .models import models_dir

            (path,) = register.verify(register.model(RECORD), models_dir() / "panns")
            options = ort.SessionOptions()  # pyright: ignore[reportUnknownMemberType, reportUnknownVariableType]
            options.intra_op_num_threads = 6  # the graphics card waits for the answer
            _session = ort.InferenceSession(
                str(path),
                sess_options=options,  # pyright: ignore[reportUnknownArgumentType]
                providers=["CPUExecutionProvider"],
            )
        return _session


def windows(mono32k: NDArray[np.float32]) -> NDArray[np.float32]:
    size = WINDOW_S * MODEL_RATE
    count = max(1, math.ceil(len(mono32k) / size))
    if count > 1 and len(mono32k) - (count - 1) * size < MIN_LAST_WINDOW_S * MODEL_RATE:
        count -= 1  # a short tail would be mostly padding
    padded = np.zeros(count * size, dtype=np.float32)
    used = min(len(mono32k), count * size)
    padded[:used] = mono32k[:used]
    return padded.reshape(count, size)


def infer(batch: NDArray[np.float32]) -> NDArray[np.float32]:
    sess = session()
    outputs = [
        cast(
            list[NDArray[np.float32]],
            sess.run(None, {"waveform": batch[i : i + BATCH]}),  # pyright: ignore[reportUnknownMemberType]
        )[0]
        for i in range(0, len(batch), BATCH)
    ]
    return np.concatenate(outputs, axis=0)


def top_mean(values: NDArray[np.float32]) -> float:
    k = max(1, math.ceil(len(values) * TOP_FRACTION))
    return float(np.sort(values)[-k:].mean())


def keys_prob(audio: NDArray[np.float32]) -> float:
    """P(keys are present) of a 44.1 kHz stereo recording. Raises StageError without its weights."""
    mono = audio.mean(axis=1)
    resampled = np.asarray(resample_poly(mono, MODEL_RATE, RATE), dtype=np.float32)
    clipwise = infer(windows(resampled))
    return round(min(1.0, max(0.0, top_mean(clipwise[:, list(KEYS_CLASSES)].max(axis=1)))), 4)
