"""`sung`: the vocal transcriber (23 Phases 3 and 4). RMVPE measures the pitch curve; the notes
come from GAME's boundaries with the curve's pitch (`notes: game`) or from the curve alone
(`notes: curve`). Runs in the torch island: RMVPE on its device, GAME's ONNX graphs on the CPU.
"""

from __future__ import annotations

import threading
from typing import Any

import numpy as np
import onnxruntime as ort  # pyright: ignore[reportMissingTypeStubs]
from numpy.typing import NDArray
from splitune_ml_core import contracts, register

from . import basic_pitch as bp
from . import sung
from .f0 import Curve, Rmvpe
from .transcribers import RATE, NoteEvent, models_dir, ref_for

RECORD = "rmvpe"
GAME_RECORD = "game-small"

SUNG_DEFAULTS: dict[str, Any] = {
    # "game": GAME's note boundaries, pitched by the curve; "curve": cut from the curve alone.
    "notes": "game",
    # Voicing probability at which singing starts / below which it stops (hysteresis).
    "voicing_on": 0.5,
    "voicing_off": 0.3,
    "bridge_ms": 40.0,
    "min_note_ms": 60.0,
    "octave_smoothing": True,
    # Round to the semitone grid the singing sits on, not A440's (sung.tuning_offset).
    "tuning": False,
    # How a note's pitch is read off the curve: "median", "late" or "mode" (sung.settled).
    "settle": "median",
    # Only with `notes: curve`: how far the pitch moves, and for how long, to start a note.
    "split_semitones": 0.7,
    "hold_ms": 50.0,
    # Only with `notes: game`: GAME's D3PM steps and thresholds, and how it is fed.
    "steps": 8,
    "boundary_threshold": 0.2,
    "presence_threshold": 0.2,
    "rest_ms": 400.0,
    "min_voiced_share": 0.3,
    "trim": True,
    # GAME places a note about two frames after the voice starts it (P2v fit split).
    "shift_ms": -20.0,
    "pitch": "curve",  # or "game": GAME's own pitch for every note
}


class Sung:
    name = "sung"
    record = RECORD
    defaults = SUNG_DEFAULTS

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._rmvpe: Rmvpe | None = None
        self._game: sung.Game | None = None

    def model_ref(self) -> contracts.ModelRef:
        return ref_for(self.record, "rmvpe/rvc")

    def extra_refs(self, params: dict[str, Any]) -> list[contracts.ModelRef]:
        return [ref_for(GAME_RECORD, "game/small-onnx")] if params["notes"] == "game" else []

    def _tracker(self) -> Rmvpe:
        with self._lock:
            if self._rmvpe is None:
                from splitune_ml_core.device import torch_device

                (weights,) = register.verify(
                    register.model(RECORD), models_dir() / register.WEIGHTS_DIRS[RECORD]
                )
                self._rmvpe = Rmvpe(str(weights), torch_device())
            return self._rmvpe

    def _boundaries(self) -> sung.Game:
        with self._lock:
            if self._game is None:
                directory = models_dir() / register.WEIGHTS_DIRS[GAME_RECORD]
                register.verify(register.model(GAME_RECORD), directory)

                def session(name: str) -> ort.InferenceSession:
                    return ort.InferenceSession(
                        str(directory / name),
                        sess_options=bp.session_options(4),
                        providers=["CPUExecutionProvider"],
                    )

                self._game = sung.Game(session)
            return self._game

    def transcribe_with_curve(
        self, mono: NDArray[np.float32], params: dict[str, Any]
    ) -> tuple[list[NoteEvent], Curve]:
        curve = self._tracker().curve(mono, RATE)
        if params["notes"] == "game":
            game = self._boundaries()
            spans: list[tuple[float, float, float]] = []
            for a, b in sung.stretches(curve, params, len(mono) / RATE):
                piece = mono[round(a * RATE) : round(b * RATE)]
                shift = a + float(params["shift_ms"]) / 1000.0
                spans.extend(
                    (max(0.0, shift + on), max(0.0, shift + off), pitch)
                    for on, off, pitch in game.notes(piece, params)
                )
            found = sung.with_curve(spans, curve, params)
        else:
            found = sung.segment(curve, params)
        events = [
            NoteEvent(
                onset_s=n.onset_s,
                offset_s=n.offset_s,
                pitch_midi=int(np.clip(n.pitch_midi, 21, 108)),
                velocity=80,
                confidence_raw=n.confidence_raw,
            )
            for n in sung.monophonic(found)
        ]
        return events, curve

    def transcribe(self, mono: NDArray[np.float32], params: dict[str, Any]) -> list[NoteEvent]:
        return self.transcribe_with_curve(mono, params)[0]
