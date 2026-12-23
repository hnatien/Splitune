import re
import subprocess

import pytest
import splitune_ml_core
from splitune_ml_core import version


def test_exposes_semver_version() -> None:
    assert re.fullmatch(r"\d+\.\d+\.\d+", splitune_ml_core.__version__)


def test_heartbeat_version_is_the_checkout_commit() -> None:
    assert re.fullmatch(r"[0-9a-f]{12}", version.code_version())


def test_heartbeat_version_falls_back_without_git(monkeypatch: pytest.MonkeyPatch) -> None:
    def no_git(*_args: object, **_kwargs: object) -> None:
        raise FileNotFoundError("git")

    monkeypatch.setattr(subprocess, "run", no_git)
    assert version.code_version() == splitune_ml_core.__version__
