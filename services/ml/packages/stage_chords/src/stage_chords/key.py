"""Key estimation for chords.json: music-core's Krumhansl-Kessler estimator over the chord segments
(`node packages/music-core/src/cli.ts key`, so the shipped TypeScript code is what runs)."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from typing import Any, cast

from splitune_ml_core.errors import StageError
from splitune_ml_core.paths import REPO_ROOT

CLI = REPO_ROOT / "packages" / "music-core" / "src" / "cli.ts"


def node_binary() -> str:
    node = os.environ.get("NODE_BIN") or shutil.which("node")
    if node is None:
        raise StageError("node_missing", retry=False)
    return node


def music_core_key(segments: list[dict[str, Any]]) -> dict[str, Any]:
    result = subprocess.run(
        [node_binary(), str(CLI), "key"],
        input=json.dumps({"segments": segments}),
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    if result.returncode != 0:
        raise StageError("key_estimation_failed", retry=False)
    key = cast(dict[str, Any], json.loads(result.stdout))
    return {
        "tonic": key["tonic"],
        "mode": key["mode"],
        "confidence": round(float(key["confidence"]), 4),
    }
