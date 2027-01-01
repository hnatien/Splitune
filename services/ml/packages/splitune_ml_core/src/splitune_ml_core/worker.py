"""The ML worker: `uv run splitune-ml-worker`.

Slots claim jobs from Postgres (`runner = 'python'`) and run them through a backend: one GPU slot
for the heavy torch-island stages, a second for the light ones, and up to two CPU slots
(25-personal-mode.md §5). A slot with nothing to claim loads its stages' models, then sleeps
until `NOTIFY jobs_python` or the 5 s poll. Each running job heartbeats every 15 s; the worker
writes its `worker_heartbeats` row every 30 s and re-queues stale jobs of crashed workers.
"""

from __future__ import annotations

import logging
import os
import signal
import sys
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from types import FrameType

import psycopg
from psycopg import sql

from . import cache, register
from . import queue as q
from .backends import Backend, FixtureBackend, IslandBackend
from .contracts import PIPELINE_PROTOCOL
from .db import connect, create_pool
from .errors import StageError
from .executor import Services, execute
from .logs import configure_logging
from .settings import Settings, load_settings
from .stages import STAGES, kinds_for
from .storage import Storage
from .version import CODE_VERSION

log = logging.getLogger("splitune.worker")

UNPLANNED = {"tag", "sections"}


def keep_awake() -> None:
    """Restarts Windows' sleep timer, so the PC doesn't sleep in the middle of a song (25 §6)."""
    if sys.platform == "win32":
        import ctypes

        ctypes.windll.kernel32.SetThreadExecutionState(0x00000001)  # ES_SYSTEM_REQUIRED


class Wakeup:
    """Wakes idle slots on NOTIFY. The generation counter means a notification that arrives while
    a slot is busy claiming is not lost."""

    def __init__(self) -> None:
        self._cond = threading.Condition()
        self._generation = 0

    @property
    def generation(self) -> int:
        with self._cond:
            return self._generation

    def notify(self) -> None:
        with self._cond:
            self._generation += 1
            self._cond.notify_all()

    def wait(self, seen: int, timeout_s: float) -> None:
        with self._cond:
            if self._generation == seen:
                self._cond.wait(timeout_s)


@dataclass
class SlotState:
    name: str
    kinds: list[str]
    # Kinds it claims only when there is nothing of its own to do.
    spare: list[str] = field(default_factory=list[str])
    current_job: int | None = None
    processed: int = 0
    results: dict[str, int] = field(default_factory=dict[str, int])
    cold: list[str] = field(default_factory=list[str])  # kinds whose models are not loaded yet


class Worker:
    def __init__(
        self,
        settings: Settings,
        backend_factory: Callable[[], Backend] | None = None,
    ) -> None:
        self.settings = settings
        url = settings.database_url.get_secret_value()
        self._url = url
        slots = settings.gpu_slots + settings.light_slots + settings.cpu_slots
        self.pool = create_pool(url, max_size=slots + 2)
        self.services = Services(settings, self.pool, Storage.from_settings(settings))
        if backend_factory is None:
            mock = settings.ml_mode == "mock"
            backend_factory = (
                (lambda: FixtureBackend(settings.fixtures_dir))
                if mock
                else (lambda: IslandBackend(settings))
            )
        self._backend_factory = backend_factory
        self.stop = threading.Event()
        self.wakeup = Wakeup()
        self.slots: list[SlotState] = []
        light = settings.light_slots
        gpu = kinds_for("gpu", light=False) if light else kinds_for("gpu")
        light_kinds = kinds_for("gpu", light=True)
        for name, count, kinds in (
            ("gpu", settings.gpu_slots, gpu),
            ("light", light, light_kinds),
            ("cpu", settings.cpu_slots, kinds_for("cpu")),
        ):
            for i in range(count):
                # Kinds the API no longer plans load only if a job for them turns up.
                cold = [k for k in kinds if k not in UNPLANNED] if settings.warm_models else []
                # A song without piano leaves the heavy slot with only the bass after separation:
                # it then takes light parts too, so they don't wait in one line.
                spare = light_kinds if name == "gpu" and light else []
                self.slots.append(SlotState(f"{name}{i}", kinds, spare=spare, cold=cold))
        self._threads: list[threading.Thread] = []

    def lock_id(self, slot: SlotState) -> str:
        return f"{self.settings.worker_id}:{slot.name}"

    # --- slots ------------------------------------------------------------------------------

    def _job_heartbeat(self, job_id: int, lock_id: str, done: threading.Event) -> None:
        keep_awake()
        while not done.wait(self.settings.job_heartbeat_s):
            keep_awake()
            try:
                with self.pool.connection() as conn:
                    if not q.heartbeat(conn, job_id, lock_id):
                        log.warning("job lock lost", extra={"job_id": job_id})
                        return
            except psycopg.Error:
                log.warning("job heartbeat failed", extra={"job_id": job_id})

    def warm(self, backend: Backend, slot: SlotState) -> None:
        """One of the slot's stages loads its models, then the slot looks for work again. A failure
        is only logged: the stage reports it when a song needs it."""
        kind = slot.cold.pop(0)
        started = time.monotonic()
        try:
            backend.warm(STAGES[kind])
        except StageError as exc:
            log.warning("warming failed", extra={"stage": kind, "error_code": exc.code})
            return
        seconds = round(time.monotonic() - started, 1)
        log.info("stage warmed", extra={"slot": slot.name, "stage": kind, "wall_s": seconds})

    def run_slot(self, slot: SlotState) -> None:
        backend = self._backend_factory()
        lock_id = self.lock_id(slot)
        try:
            while not self.stop.is_set():
                seen = self.wakeup.generation
                try:
                    with self.pool.connection() as conn:
                        host = self.settings.ml_host
                        job = q.claim(conn, "python", lock_id, slot.kinds, host=host)
                        if job is None and slot.spare:
                            job = q.claim(conn, "python", lock_id, slot.spare, host=host)
                except psycopg.Error:
                    log.warning("claim failed; retrying", extra={"slot": slot.name})
                    self.stop.wait(self.settings.poll_interval_s)
                    continue
                if job is None:
                    if slot.cold:
                        self.warm(backend, slot)
                    else:
                        self.wakeup.wait(seen, self.settings.poll_interval_s)
                    continue
                slot.current_job = job.id
                done = threading.Event()
                beat = threading.Thread(
                    target=self._job_heartbeat, args=(job.id, lock_id, done), daemon=True
                )
                beat.start()
                try:
                    status = execute(self.services, backend, job, lock_id)
                except psycopg.Error:
                    # The database is unreachable: the job goes stale and is re-queued.
                    log.exception("lost database while finishing job", extra={"job_id": job.id})
                    status = "lost"
                finally:
                    done.set()
                    beat.join()
                    slot.current_job = None
                slot.processed += 1
                slot.results[status] = slot.results.get(status, 0) + 1
                if status == "done":
                    # Jobs that depended on this one may be runnable now: don't wait for the NOTIFY
                    # to come back through the database.
                    self.wakeup.notify()
                self.evict_cache()
        finally:
            backend.close()

    def evict_cache(self) -> None:
        """Between jobs: bounds the local cache to ML_CACHE_MAX_GB (0 = off), keeping what queued
        and running jobs use (cache.in_use). A failure only delays eviction to the next job."""
        limit = self.settings.cache_max_bytes
        if limit == 0:
            return
        cache_dir = self.settings.resolved_cache_dir
        try:
            with self.services.cache_lock:
                if sum(e.bytes for e in cache.entries(cache_dir)) <= limit:
                    return
                with self.pool.connection() as conn:
                    keep = cache.in_use(conn, cache_dir)
                evicted = cache.evict(cache_dir, limit, keep)
        except (OSError, psycopg.Error):
            log.warning("cache eviction failed", exc_info=True)
            return
        log.info(
            "cache evicted",
            extra={
                "entries": evicted.entries,
                "bytes_freed": evicted.bytes,
                "bytes_left": evicted.remaining_bytes,
                "over_limit": evicted.remaining_bytes > limit,
            },
        )

    # --- background loops -------------------------------------------------------------------

    def listen(self) -> None:
        """LISTEN jobs_python on a dedicated connection; reconnects with backoff. The slots' 5 s
        poll covers notifications missed while disconnected."""
        delay = 1.0
        while not self.stop.is_set():
            try:
                with connect(self._url) as conn:
                    conn.execute(
                        sql.SQL("listen {}").format(sql.Identifier(q.channel_for("python")))
                    )
                    delay = 1.0
                    while not self.stop.is_set():
                        for _ in conn.notifies(timeout=1.0):
                            self.wakeup.notify()
            except psycopg.Error:
                log.warning("listen connection lost", extra={"retry_in_s": delay})
                self.stop.wait(delay)
                delay = min(delay * 2, 30.0)

    def write_presence(self, first: bool) -> None:
        with self.pool.connection() as conn:
            conn.execute(
                """
                insert into worker_heartbeats (worker_id, runner, hostname, version, protocol,
                                               started_at, heartbeat_at)
                values (%s, 'python', %s, %s, %s, now(), now())
                on conflict (worker_id) do update
                  set hostname = excluded.hostname, version = excluded.version,
                      protocol = excluded.protocol,
                      heartbeat_at = now(),
                      started_at = case when %s then now() else worker_heartbeats.started_at end
                """,
                [
                    self.settings.worker_id,
                    self.settings.ml_host,
                    CODE_VERSION,
                    PIPELINE_PROTOCOL,
                    first,
                ],
            )

    def housekeeping(self) -> None:
        first = True
        while not self.stop.is_set():
            try:
                self.write_presence(first)
                first = False
                with self.pool.connection() as conn:
                    requeued, failed = q.requeue_stale(conn, self.settings.stale_after_s)
                if requeued or failed:
                    log.info("stale jobs swept", extra={"requeued": requeued, "failed": failed})
                    self.wakeup.notify()
            except psycopg.Error:
                log.warning("housekeeping failed")
            self.stop.wait(self.settings.worker_heartbeat_s)

    # --- lifecycle --------------------------------------------------------------------------

    def start(self) -> None:
        targets: list[tuple[str, Callable[[], None]]] = [
            ("listen", self.listen),
            ("housekeeping", self.housekeeping),
        ]
        targets += [(f"slot-{s.name}", lambda s=s: self.run_slot(s)) for s in self.slots]
        for name, target in targets:
            thread = threading.Thread(target=target, name=name, daemon=True)
            thread.start()
            self._threads.append(thread)
        log.info(
            "worker started",
            extra={
                "worker_id": self.settings.worker_id,
                "mode": self.settings.ml_mode,
                "slots": {s.name: s.kinds for s in self.slots},
                "cache_scope": self.settings.cache_scope,
            },
        )
        if self.settings.ml_mode == "local":
            self.warn_missing_weights()

    def warn_missing_weights(self) -> None:
        """Says at start which models' weights are not in ML_MODELS_DIR, rather than letting each
        stage fail later with weights_missing."""
        models_dir = self.settings.models_dir.expanduser()
        missing = register.missing(models_dir)
        if missing:
            log.warning(
                "model weights missing; run `uv run python scripts/fetch_models.py` in services/ml",
                extra={"models_dir": str(models_dir), "records": missing},
            )

    def shutdown(self, timeout_s: float | None = None) -> None:
        """Stops claiming and waits for running jobs to finish."""
        self.stop.set()
        self.wakeup.notify()
        for thread in self._threads:
            thread.join(timeout_s)
        self.pool.close()


class ShutdownSignals:
    """SIGINT/SIGTERM handler: the first signal starts a graceful shutdown, a second one forces
    exit. A repeat of the same signal within `duplicate_window_s` does not count: a terminal
    Ctrl-C reaches both `uv run` and the worker, and uv forwards its copy a moment later."""

    def __init__(
        self,
        duplicate_window_s: float = 1.0,
        clock: Callable[[], float] = time.monotonic,
        force_exit: Callable[[], None] = lambda: os._exit(1),
    ) -> None:
        self.stopping = threading.Event()
        self._duplicate_window_s = duplicate_window_s
        self._clock = clock
        self._force_exit = force_exit
        self._first: tuple[int, float] | None = None

    def __call__(self, signum: int, _frame: FrameType | None) -> None:
        now = self._clock()
        if self._first is None:
            self._first = (signum, now)
            log.info("shutting down; finishing running jobs", extra={"signal": signum})
            self.stopping.set()
            return
        first_signum, first_at = self._first
        if signum == first_signum and now - first_at < self._duplicate_window_s:
            return
        log.warning("second signal; exiting now")
        self._force_exit()


def main() -> None:
    settings = load_settings()
    configure_logging(settings.log_level)
    worker = Worker(settings)
    signals = ShutdownSignals()
    signal.signal(signal.SIGTERM, signals)
    signal.signal(signal.SIGINT, signals)
    worker.start()
    while not signals.stopping.wait(1.0):
        pass
    worker.shutdown()
    log.info("worker stopped")
