"""Size-bounded LRU eviction of the worker-local cache (ML_CACHE_DIR).

Two areas hold reusable entries: `decoded/<audio_hash>.flac` (decode's FLAC; a stage that finds it
gone decodes the source again) and `separated/<run>/` (one separation's raw stems; a cached
`separation` whose files are gone is a cache miss, so separate runs again). `jobs/` is per-job
scratch that the executor removes itself. An entry's recency is the newest mtime of its files and
directories: the executor touches an entry whenever a job reads it (atime is not reliable on macOS),
holding the services' cache lock, which eviction holds too, so a job either protects an entry
before eviction looks at it or finds it gone and rebuilds it.
"""

from __future__ import annotations

import os
import shutil
import time
from dataclasses import dataclass
from pathlib import Path

from .db import Connection

AREAS = ("decoded", "separated")
# Allowance for clock and timestamp differences between Postgres and this machine.
PROTECT_MARGIN_S = 60.0


@dataclass(frozen=True)
class Entry:
    path: Path  # a file (decoded/…) or a directory (separated/<run>)
    bytes: int
    used_at: float  # newest mtime, epoch seconds


@dataclass(frozen=True)
class InUse:
    since: float  # local epoch time: entries used at or after it stay
    paths: frozenset[Path]  # entries that stay whatever their age


@dataclass(frozen=True)
class Evicted:
    entries: int
    bytes: int
    remaining_bytes: int


def touch(*paths: Path) -> None:
    """Marks cache files as just used."""
    for path in paths:
        os.utime(path)


def measure(path: Path) -> Entry | None:
    """Size and recency of one entry; None when it vanished meanwhile. Files that vanish while it
    is walked (a stage's temporary files) are left out."""
    try:
        top = path.stat()
    except FileNotFoundError:
        return None
    if not path.is_dir():
        return Entry(path, top.st_size, top.st_mtime)
    size = 0
    used_at = top.st_mtime
    for root, dirs, files in os.walk(path):
        for name in [*dirs, *files]:
            try:
                stat = (Path(root) / name).stat()
            except FileNotFoundError:
                continue
            used_at = max(used_at, stat.st_mtime)
            if name in files:
                size += stat.st_size
    return Entry(path, size, used_at)


def entries(cache_dir: Path) -> list[Entry]:
    found: list[Entry] = []
    for area in AREAS:
        root = cache_dir / area
        if not root.is_dir():
            continue
        for child in root.iterdir():
            entry = measure(child)
            if entry is not None:
                found.append(entry)
    return found


def evict(cache_dir: Path, max_bytes: int, in_use: InUse) -> Evicted:
    """Deletes the least recently used entries until the cache fits `max_bytes`. Entries in use
    stay, even if the cache then stays over the limit. Each entry is measured again right before it
    goes, so one a stage has just written into is kept."""
    found = entries(cache_dir)
    total = sum(e.bytes for e in found)
    removed = 0
    freed = 0
    for entry in sorted(found, key=lambda e: e.used_at):
        if total <= max_bytes or entry.used_at >= in_use.since:
            break
        if entry.path in in_use.paths:
            continue
        current = measure(entry.path)
        if current is None:
            total -= entry.bytes
            continue
        if current.used_at >= in_use.since:
            continue
        if current.path.is_dir():
            shutil.rmtree(current.path)
        else:
            current.path.unlink()
        removed += 1
        freed += current.bytes
        total -= current.bytes
    return Evicted(entries=removed, bytes=freed, remaining_bytes=total)


def in_use(conn: Connection, cache_dir: Path) -> InUse:
    """What eviction keeps for analyses with a queued or running python job: everything used since
    the oldest of them was created (their jobs touch or write each entry they use, so that covers
    the jobs running now too), and the decoded FLAC of each one's song, which a later stage may read
    without the analysis having touched it (a reused decode). The age comes from the database's
    clock, so the two machines' clocks need not agree."""
    rows = conn.execute(
        """
        select extract(epoch from now() - a.created_at)::float8 as age_s, s.audio_hash
        from analyses a join songs s on s.id = a.song_id
        where exists (
            select 1 from jobs j
            where j.analysis_id = a.id and j.runner = 'python'
              and j.status in ('queued', 'running')
        )
        """
    ).fetchall()
    age_s = max((float(r["age_s"]) for r in rows), default=0.0)
    return InUse(
        since=time.time() - age_s - PROTECT_MARGIN_S,
        paths=frozenset(
            cache_dir / "decoded" / f"{r['audio_hash']}.flac" for r in rows if r["audio_hash"]
        ),
    )
