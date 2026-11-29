"""Operator housekeeping on finished takes, beside the operation journal.

The journal is the durable record of what ran and is not rewritten here. What
an operator owns is the artifact: a clip they value should survive the
journal's pruning, and one they do not want should go now. This keeps that
much, and only that much, in a small file beside the renders.

A take has two names: the operation the operator sees and the render job whose
id names the files on disk. Keeping is recorded under both, because the mark
is read by the operator and acted on by the pruner.

The SDK journal remembers operation history; this file remembers application
artifact ownership. A keep mark prevents the clip pruner in ``render.py``
from deleting that backend job's files. It does not prevent the SDK journal
from pruning old display rows or replicate a clip to another host.

Separate operation IDs from backend job IDs: the first addresses the SDK
record, the second names the collected files. Persistence is acknowledged
only after it succeeds, with an in-memory rollback on failed writes. The
small bounded mark file is a Studio policy; a different capability may need
a database or another retention/lifecycle model.
"""

import json
import threading
from pathlib import Path
from typing import Final, cast, final

from .contracts import MARKS_REPORTED, PRUNED_TRACKED, TAKES_REPORT_ID_BYTES

MAX_TRACKED: Final = MARKS_REPORTED
"""Ids remembered at most; the oldest are dropped, which only loses a mark.

The bound is the report's, because every verb answers with the whole set and
a reply has to fit one frame; see ``MARKS_REPORTED``.
"""


def _ids(value: object, limit: int = MAX_TRACKED) -> list[str]:
    """The identifiers in a stored list, ignoring anything else in the file."""
    if not isinstance(value, list):
        return []
    items = cast(list[object], value)
    # The newest are kept, which is what a write drops the oldest to reach.
    return [item for item in items if isinstance(item, str)][-limit:]


def _reported_bytes(identifier: str) -> int:
    """What one identifier costs in a JSON reply: itself, quotes and a comma."""
    return len(identifier.encode()) + 3


def _pairs(value: object) -> dict[str, str]:
    """The operation-to-job mapping in the file, ignoring anything else."""
    if not isinstance(value, dict):
        return {}
    stored = cast(dict[object, object], value)
    found = {
        key: item
        for key, item in stored.items()
        if isinstance(key, str) and isinstance(item, str)
    }
    return dict(list(found.items())[-MAX_TRACKED:])


@final
class TakeMarks:
    """Which takes are kept from pruning, and which the operator removed."""

    def __init__(self, path: Path) -> None:
        """Read the marks beside the renders, tolerating a file that is not there."""
        self._path = path
        self._lock = threading.Lock()
        self._kept: dict[str, str] = {}
        self._deleted: list[str] = []
        self._pruned: list[str] = []
        try:
            stored: object = json.loads(path.read_text())
        except (OSError, ValueError):
            return
        if not isinstance(stored, dict):
            return
        # The file is whatever is on disk; every value is read as unknown and
        # narrowed, so a hand-edited or older file cannot break a take.
        marks = cast(dict[str, object], stored)
        self._kept = _pairs(marks.get("kept"))
        self._deleted = _ids(marks.get("deleted"))
        self._pruned = _ids(marks.get("pruned"), PRUNED_TRACKED)

    @property
    def kept(self) -> frozenset[str]:
        """Operations the operator asked to keep."""
        with self._lock:
            return frozenset(self._kept)

    @property
    def kept_jobs(self) -> frozenset[str]:
        """The render jobs of those operations; these name the files on disk."""
        with self._lock:
            return frozenset(job for job in self._kept.values() if job)

    @property
    def deleted(self) -> frozenset[str]:
        """Takes the operator removed; their artifacts are gone."""
        with self._lock:
            return frozenset(self._deleted)

    @property
    def pruned_jobs(self) -> frozenset[str]:
        """Render jobs whose clips the pruner removed to make room."""
        with self._lock:
            return frozenset(self._pruned)

    def mark_pruned(self, job_id: str) -> None:
        """Record that the pruner removed a job's clip, so its take can say so.

        A take whose clip went to make room is still a take: the page shows it
        as removed with a way to render it again, rather than as a finished
        take with a blank still.
        """
        self.mark_pruned_many((job_id,))

    def mark_pruned_many(self, job_ids: tuple[str, ...]) -> None:
        """Record several pruned clips in one write; ``OSError`` if it fails.

        Unlike an operator's mark, this records what is already true on
        disk, so a write that fails leaves the mark in memory: the takes still
        read as removed, and the next write that lands carries it.
        """
        with self._lock:
            fresh = [job for job in dict.fromkeys(job_ids) if job not in self._pruned]
            if not fresh:
                return
            self._pruned.extend(fresh)
            del self._pruned[:-PRUNED_TRACKED]
            self._write()

    def reported_pruned(self, used: int) -> tuple[str, ...]:
        """The pruned jobs one report carries, newest first.

        ``used`` is what the report's other identifiers already take; the
        pruned marks fill the rest of ``TAKES_REPORT_ID_BYTES``.
        """
        room = TAKES_REPORT_ID_BYTES - used
        carried: list[str] = []
        with self._lock:
            for job in reversed(self._pruned):
                room -= _reported_bytes(job)
                if room < 0:
                    break
                carried.append(job)
        return tuple(carried)

    @staticmethod
    def report_bytes(identifiers: tuple[str, ...]) -> int:
        """What a set of identifiers costs in a report."""
        return sum(_reported_bytes(identifier) for identifier in identifiers)

    def keep(self, operation_id: str, job_id: str | None, kept: bool) -> None:
        """Protect a take from pruning, or release it.

        Raises ``OSError`` when the mark cannot be written, because a mark the
        operator was told was kept but that does not survive a restart is how a
        clip they wanted gets pruned away. Raises ``ValueError`` for a keep
        past ``MAX_TRACKED``: dropping the oldest mark instead would let the
        pruner remove a clip the operator was told is never removed.
        """
        with self._lock:
            if (
                kept
                and operation_id not in self._kept
                and len(self._kept) >= MAX_TRACKED
            ):
                raise ValueError(
                    f"the Studio keeps at most {MAX_TRACKED} takes; "
                    "release one to keep another"
                )
            restore = self._snapshot()
            if kept:
                # Without a job the mark still shows in the interface, and the
                # pruner simply has nothing to match; a rendered take has one.
                self._kept[operation_id] = job_id or ""
            else:
                self._kept.pop(operation_id, None)
            self._commit(restore)

    def mark_deleted(self, operation_id: str) -> None:
        """Record that a take's artifacts were removed; it also stops being kept."""
        with self._lock:
            restore = self._snapshot()
            if operation_id not in self._deleted:
                self._deleted.append(operation_id)
            del self._deleted[:-MAX_TRACKED]
            self._kept.pop(operation_id, None)
            self._commit(restore)

    def _snapshot(self) -> tuple[dict[str, str], list[str], list[str]]:
        """The marks as they stand, to put back if the write does not land."""
        return dict(self._kept), list(self._deleted), list(self._pruned)

    def _commit(self, restore: tuple[dict[str, str], list[str], list[str]]) -> None:
        """Write the mutated marks, or put the previous ones back and raise.

        The caller is told a mark did not take. Leaving the mutation in memory
        would make the next successful write persist a mark nobody confirmed.
        """
        try:
            self._write()
        except OSError:
            self._kept, self._deleted, self._pruned = restore
            raise

    def _write(self) -> None:
        body = json.dumps(
            {"kept": self._kept, "deleted": self._deleted, "pruned": self._pruned}
        )
        temporary = self._path.with_suffix(".part")
        try:
            temporary.write_text(body)
            temporary.replace(self._path)
        except OSError:
            temporary.unlink(missing_ok=True)
            raise
