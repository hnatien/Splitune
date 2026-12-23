"""Worker configuration from the environment (names follow the repo's `.env.example`)."""

from __future__ import annotations

import os
import socket
import sys
from pathlib import Path
from typing import Literal

from pydantic import AliasChoices, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


def find_env_files(start: Path | None = None) -> tuple[Path, ...]:
    """The file named by `SPLITUNE_ENV_FILE`, else `.env` from the nearest directory (cwd upwards).

    The Mac's production workers (launchd) name `.env.worker`, which holds their whole
    configuration; everything else reads only the local `.env`, so a development worker never
    reaches production (25-personal-mode.md §6).
    """
    named = os.environ.get("SPLITUNE_ENV_FILE")
    if named:
        path = Path(named).expanduser()
        if not path.is_file():
            raise FileNotFoundError(f"SPLITUNE_ENV_FILE {path} does not exist")
        return (path,)
    here = (start or Path.cwd()).resolve()
    for directory in (here, *here.parents):
        if (directory / ".env").is_file():
            return (directory / ".env",)
    return ()


def _default_worker_id() -> str:
    return f"ml-{socket.gethostname().split('.')[0].lower()}"


class Settings(BaseSettings):
    # Empty values in .env mean "unset" (defaults and alias fallbacks apply).
    model_config = SettingsConfigDict(extra="ignore", frozen=True, env_ignore_empty=True)

    # The restricted ml_worker role. Railway: its TCP proxy URL with ml_worker credentials.
    database_url: SecretStr = Field(
        validation_alias=AliasChoices("ML_DATABASE_URL", "DATABASE_PUBLIC_URL")
    )

    s3_endpoint: str = Field(validation_alias="S3_ENDPOINT")
    s3_region: str = Field(default="us-east-1", validation_alias="S3_REGION")
    s3_bucket: str = Field(validation_alias="S3_BUCKET")
    s3_access_key_id: SecretStr = Field(validation_alias="S3_ACCESS_KEY_ID")
    s3_secret_access_key: SecretStr = Field(validation_alias="S3_SECRET_ACCESS_KEY")
    s3_force_path_style: bool = Field(default=False, validation_alias="S3_FORCE_PATH_STYLE")

    cache_scope: Literal["global", "user"] = Field(default="global", validation_alias="CACHE_SCOPE")
    ml_mode: Literal["mock", "local"] = Field(default="mock", validation_alias="ML_MODE")
    log_level: str = Field(default="info", validation_alias="LOG_LEVEL")

    worker_id: str = Field(default_factory=_default_worker_id, validation_alias="ML_WORKER_ID")
    # The machine whose disk holds this worker's ML_CACHE_DIR. Decode pins an analysis' python
    # jobs to it (decoded audio and raw stems stay local), so it must be stable and shared by
    # every worker process on the machine, and differ between machines.
    ml_host: str = Field(
        default_factory=socket.gethostname, min_length=1, validation_alias="ML_HOST"
    )
    # 25-personal-mode.md §5: one GPU job at a time, at most two CPU jobs.
    gpu_slots: int = Field(
        default=1, ge=0, le=4, validation_alias=AliasChoices("ML_GPU_SLOTS", "ML_MPS_SLOTS")
    )
    # A second GPU slot, for the stages that need little of the card (StageSpec.light): it writes
    # chords and three parts while the first writes piano and bass. Unset = 1 beside a GPU slot; 0
    # on macOS, where both would share the system's memory.
    gpu_light_slots: int | None = Field(
        default=None, ge=0, le=2, validation_alias="ML_GPU_LIGHT_SLOTS"
    )
    # Load the models while there is nothing to do, so the first song doesn't wait for them.
    warm_models: bool = Field(default=True, validation_alias="ML_WARM_MODELS")
    cpu_slots: int = Field(default=2, ge=0, le=8, validation_alias="ML_CPU_SLOTS")
    # auto = CUDA when available, else MPS, else CPU.
    torch_device: Literal["auto", "cuda", "mps", "cpu"] = Field(
        default="auto", validation_alias="ML_TORCH_DEVICE"
    )

    @property
    def light_slots(self) -> int:
        if self.gpu_slots == 0:
            return 0
        if self.gpu_light_slots is not None:
            return self.gpu_light_slots
        return 0 if sys.platform == "darwin" else 1

    # Decoded FLAC intermediates and per-job scratch space stay on the Mac's disk.
    cache_dir: Path = Field(default=Path("~/.cache/splitune/ml"), validation_alias="ML_CACHE_DIR")
    # Size bound of its decoded and separated entries, least recently used first (cache.py);
    # 0 = never evict.
    cache_max_gb: float = Field(default=20.0, ge=0, validation_alias="ML_CACHE_MAX_GB")
    # Model weights fetched outside the torch hub cache (separation models, the tagger's ONNX),
    # verified against compliance/register before loading.
    models_dir: Path = Field(
        default=Path("~/.cache/splitune/models"), validation_alias="ML_MODELS_DIR"
    )
    # Per-instrument separation model map; empty = services/ml/config/separation.personal.yaml.
    separation_config: Path | None = Field(default=None, validation_alias="ML_SEPARATION_CONFIG")
    # Directory holding the ffmpeg/ffprobe binaries; empty = look them up on PATH.
    ffmpeg_bin_dir: Path | None = Field(default=None, validation_alias="FFMPEG_BIN_DIR")
    # Island venvs live in <islands_dir>/<name>/.venv (default services/ml/islands).
    # ML_ISLAND_PYTHON runs every island with one interpreter instead (tests, one-venv setups).
    islands_dir: Path | None = Field(default=None, validation_alias="ML_ISLANDS_DIR")
    island_python: Path | None = Field(default=None, validation_alias="ML_ISLAND_PYTHON")
    # Golden fixtures served by ML_MODE=mock.
    fixtures_dir: Path | None = Field(default=None, validation_alias="ML_FIXTURES_DIR")

    poll_interval_s: float = Field(default=5.0, gt=0, validation_alias="ML_POLL_INTERVAL_S")
    job_heartbeat_s: float = Field(default=15.0, gt=0, validation_alias="ML_JOB_HEARTBEAT_S")
    worker_heartbeat_s: float = Field(default=30.0, gt=0, validation_alias="ML_WORKER_HEARTBEAT_S")
    stale_after_s: float = Field(default=120.0, gt=0, validation_alias="ML_STALE_AFTER_S")

    @property
    def resolved_cache_dir(self) -> Path:
        return self.cache_dir.expanduser()

    @property
    def cache_max_bytes(self) -> int:
        return int(self.cache_max_gb * 1024**3)


def load_settings() -> Settings:
    files = find_env_files()
    # Real environment variables win over the files (pydantic-settings precedence).
    return Settings(_env_file=files or None)  # pyright: ignore[reportCallIssue]
