"""Local cache eviction (cache.py): LRU order, the size bound, what stays in use, and the
executor's touches that keep entries a job reads recent."""

from __future__ import annotations

import json
import os
import time
import uuid
from pathlib import Path

import pytest
from psycopg_pool import ConnectionPool
from splitune_ml_core import cache, contracts, devtools
from splitune_ml_core import queue as q
from splitune_ml_core.db import Connection
from splitune_ml_core.executor import Services, local_files_present, separated_path, touch_separated
from splitune_ml_core.paths import CONTRACT_FIXTURES_DIR
from splitune_ml_core.storage import Storage
from splitune_ml_core.worker import Worker

from .conftest import SettingsFactory

NOW_ONLY = cache.InUse(since=time.time() + 3600, paths=frozenset())


def put(path: Path, size: int, age_s: float) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"\0" * size)
    used = time.time() - age_s
    os.utime(path, (used, used))
    return path


def age(path: Path, age_s: float) -> None:
    used = time.time() - age_s
    os.utime(path, (used, used))


def test_evicts_least_recently_used_entries_until_the_cache_fits(tmp_path: Path) -> None:
    oldest = put(tmp_path / "decoded" / "a.flac", 100, 300)
    older = put(tmp_path / "decoded" / "b.flac", 100, 200)
    run = tmp_path / "separated" / "run1"
    put(run / "bass.flac", 100, 100)
    put(run / "other.flac", 100, 100)
    age(run, 100)
    # Per-job scratch is not a cache entry.
    put(tmp_path / "jobs" / "7-1" / "x.wav", 1000, 1000)

    evicted = cache.evict(tmp_path, 250, NOW_ONLY)

    assert evicted == cache.Evicted(entries=2, bytes=200, remaining_bytes=200)
    assert not oldest.exists()
    assert not older.exists()
    assert sorted(p.name for p in run.iterdir()) == ["bass.flac", "other.flac"]
    assert (tmp_path / "jobs" / "7-1" / "x.wav").exists()
    # Within the bound now: nothing more goes.
    assert cache.evict(tmp_path, 250, NOW_ONLY) == cache.Evicted(0, 0, 200)


def test_a_file_used_inside_a_separation_keeps_the_whole_run(tmp_path: Path) -> None:
    run = tmp_path / "separated" / "run1"
    put(run / "bass.flac", 100, 500)
    put(run / "other.flac", 100, 10)
    age(run, 500)
    decoded = put(tmp_path / "decoded" / "a.flac", 100, 100)

    assert cache.evict(tmp_path, 200, NOW_ONLY).entries == 1
    assert not decoded.exists()
    assert (run / "bass.flac").exists()


def test_entries_in_use_stay_even_over_the_limit(tmp_path: Path) -> None:
    kept = put(tmp_path / "decoded" / "song.flac", 100, 900)
    old = put(tmp_path / "decoded" / "old.flac", 100, 800)
    recent = put(tmp_path / "decoded" / "recent.flac", 100, 30)
    in_use = cache.InUse(since=time.time() - 60, paths=frozenset({kept}))

    evicted = cache.evict(tmp_path, 0, in_use)

    assert evicted == cache.Evicted(entries=1, bytes=100, remaining_bytes=200)
    assert kept.exists()
    assert recent.exists()
    assert not old.exists()


def test_an_empty_or_missing_cache_evicts_nothing(tmp_path: Path) -> None:
    assert cache.evict(tmp_path / "missing", 0, NOW_ONLY) == cache.Evicted(0, 0, 0)
    (tmp_path / "decoded").mkdir()
    (tmp_path / "separated").mkdir()
    assert cache.evict(tmp_path, 0, NOW_ONLY) == cache.Evicted(0, 0, 0)


def _with_job(owner: Connection, analysis_id: str, runner: q.Runner, status: str) -> None:
    kind = "beats" if runner == "python" else "finalize"
    job = q.enqueue(owner, kind, runner, {}, analysis_id=analysis_id)
    owner.execute("update jobs set status = %s where id = %s", [status, job.id])


def _song_hash(owner: Connection, song_id: str) -> str:
    audio_hash = uuid.uuid4().hex * 2
    owner.execute("update songs set audio_hash = %s where id = %s", [audio_hash, song_id])
    return audio_hash


def test_in_use_covers_analyses_with_queued_or_running_python_jobs(
    owner: Connection, worker_conn: Connection, user_id: str, tmp_path: Path
) -> None:
    assert cache.in_use(worker_conn, tmp_path).since == pytest.approx(
        time.time() - cache.PROTECT_MARGIN_S, abs=5
    )
    waiting_song, waiting = devtools.seed_analysis(owner, user_id)
    running_song, running = devtools.seed_analysis(owner, user_id)
    ended_song, ended = devtools.seed_analysis(owner, user_id)
    node_song, node_only = devtools.seed_analysis(owner, user_id)
    hashes = {s: _song_hash(owner, s) for s in (waiting_song, running_song, ended_song, node_song)}
    owner.execute(
        "update analyses set created_at = now() - interval '2 hours' where id = %s", [waiting]
    )
    owner.execute(
        "update analyses set created_at = now() - interval '5 hours' where id = any(%s)",
        [[ended, node_only]],
    )
    _with_job(owner, waiting, "python", "queued")
    _with_job(owner, running, "python", "running")
    _with_job(owner, ended, "python", "done")
    _with_job(owner, node_only, "node", "queued")

    in_use = cache.in_use(worker_conn, tmp_path)

    assert in_use.since == pytest.approx(time.time() - 7200 - cache.PROTECT_MARGIN_S, abs=5)
    assert in_use.paths == {
        tmp_path / "decoded" / f"{hashes[s]}.flac" for s in (waiting_song, running_song)
    }


def test_the_worker_evicts_between_jobs_unless_the_limit_is_zero(
    owner: Connection, make_settings: SettingsFactory, user_id: str, tmp_path: Path
) -> None:
    song, analysis = devtools.seed_analysis(owner, user_id)
    _with_job(owner, analysis, "python", "queued")
    cache_dir = tmp_path / "cache"
    in_use = put(cache_dir / "decoded" / f"{_song_hash(owner, song)}.flac", 100, 9000)
    stale = put(cache_dir / "decoded" / "stale.flac", 100, 9000)

    off = Worker(make_settings(ML_CACHE_DIR=str(cache_dir), ML_CACHE_MAX_GB=0))
    try:
        off.evict_cache()
    finally:
        off.pool.close()
    assert stale.exists()

    # 100 bytes: one entry fits.
    bounded = Worker(make_settings(ML_CACHE_DIR=str(cache_dir), ML_CACHE_MAX_GB=100 / 1024**3))
    try:
        bounded.evict_cache()
    finally:
        bounded.pool.close()
    assert not stale.exists()
    assert in_use.exists()


SEPARATION = (CONTRACT_FIXTURES_DIR / "separation.json").read_bytes()


def _separation_files(services: Services) -> list[Path]:
    separation = contracts.Separation.model_validate_json(SEPARATION)
    cache_dir = services.settings.resolved_cache_dir
    return [separated_path(cache_dir, s.file) for s in separation.stems]


def test_jobs_reading_cached_stems_touch_them(
    make_settings: SettingsFactory, pool: ConnectionPool[Connection], storage: Storage
) -> None:
    services = Services(make_settings(), pool, storage)
    files = [put(path, 10, 9000) for path in _separation_files(services)]
    document = json.loads(SEPARATION)

    assert local_files_present(services, "separation", document)
    assert all(time.time() - f.stat().st_mtime < 60 for f in files)

    for f in files:
        age(f, 9000)
    touch_separated(services, SEPARATION)
    assert all(time.time() - f.stat().st_mtime < 60 for f in files)

    # A missing stem: not reusable, and the others are not marked used by the check.
    for f in files:
        age(f, 9000)
    files[0].unlink()
    assert not local_files_present(services, "separation", document)
    assert all(time.time() - f.stat().st_mtime > 8000 for f in files[1:])
