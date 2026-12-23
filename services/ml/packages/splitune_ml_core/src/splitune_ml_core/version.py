"""The checkout this process runs."""

from __future__ import annotations

import subprocess
from pathlib import Path

from . import __version__


def code_version() -> str:
    """worker_heartbeats.version: the checkout's commit, so a worker's code can be compared with
    the app's deploy (status.md "Production"); the package version where git can't tell."""
    try:
        done = subprocess.run(
            ["git", "rev-parse", "--short=12", "HEAD"],
            cwd=Path(__file__).parent,
            capture_output=True,
            text=True,
            timeout=5,
            check=True,
        )
    except (OSError, subprocess.SubprocessError):
        return __version__
    return done.stdout.strip() or __version__


CODE_VERSION = code_version()
