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
GAME_SIZES = ("small", "medium", "large")
GAME_RECORD = "game-small"  # the size the shipped config uses (SUNG_DEFAULTS["game"])


def game_record(params: dict[str, Any]) -> str:
    size = str(params["game"])
    if size not in GAME_SIZES:
        raise ValueError(f"unknown GAME size {size!r}")
    return f"game-{size}"


SUNG_DEFAULTS: dict[str, Any] = {
    # "game": GAME's note boundaries, pitched by the curve; "curve": cut from the curve alone.
    "notes": "game",
    # Which GAME release draws the boundaries: "small", "medium" or "large" (register game-<size>).
    "game": "small",
    # GAME's language input: 0 unknown, 1 en, 2 ja, 3 yue, 4 zh (the release's config.json).
    "language": 0,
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
    # "curve", "game" (GAME's own pitch for every note) or "game_sure" (GAME's unless it lies
    # more than `pitch_margin` from its semitone: sung.choose_pitch).
    "pitch": "curve",
    "pitch_margin": 0.4,
}


class Sung:
    name = "sung"
    record = RECORD
    defaults = SUNG_DEFAULTS

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._rmvpe: Rmvpe | None = None
        self._games: dict[str, sung.Game] = {}

    def model_ref(self) -> contracts.ModelRef:
        return ref_for(self.record, "rmvpe/rvc")

    def extra_refs(self, params: dict[str, Any]) -> list[contracts.ModelRef]:
        if params["notes"] != "game":
            return []
        return [ref_for(game_record(params), f"game/{params['game']}-onnx")]

    def _tracker(self) -> Rmvpe:
        with self._lock:
            if self._rmvpe is None:
                from splitune_ml_core.device import torch_device

                (weights,) = register.verify(
                    register.model(RECORD), models_dir() / register.WEIGHTS_DIRS[RECORD]
                )
                self._rmvpe = Rmvpe(str(weights), torch_device())
            return self._rmvpe

    def _boundaries(self, record: str) -> sung.Game:
        with self._lock:
            if record not in self._games:
                directory = models_dir() / register.WEIGHTS_DIRS.get(record, record)
                register.verify(register.model(record), directory)

                def session(name: str) -> ort.InferenceSession:
                    ort.set_seed(0)  # pyright: ignore[reportUnknownMemberType, reportAttributeAccessIssue]
                    return ort.InferenceSession(
                        str(directory / name),
                        sess_options=bp.session_options(4),
                        providers=["CPUExecutionProvider"],
                    )

                self._games[record] = sung.Game(session)
            return self._games[record]

    def warm(self) -> None:
        self._tracker()
        self._boundaries(GAME_RECORD).restart()

    def transcribe_with_curve(
        self, mono: NDArray[np.float32], params: dict[str, Any]
    ) -> tuple[list[NoteEvent], Curve]:
        curve = self._tracker().curve(mono, RATE)
        if params["notes"] == "game":
            game = self._boundaries(game_record(params))
            game.restart()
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
