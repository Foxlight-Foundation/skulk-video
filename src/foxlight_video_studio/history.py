"""Keep a descriptor's history when its contract changes.

The operation journal files every record under a scope. The studio's scope
once carried the descriptor's revision, a digest of its schemas, so a release
that changed the render contract (a new request field) filed new takes under a
new scope and listed only those: every earlier take vanished from the page,
although its record and its clip were still on disk.

The scope is now the installed node plus the descriptor's qualified identity,
which a schema change does not move. ``adopt_history`` brings records filed
under the older, revision-bearing form of that scope into it, once, before the
journal opens: the row key and scope, the input digest (recomputed exactly as
the SDK computes it, so a repeated start of an old id still reads as the same
input), the replay reservation, and the log file named after the row key.

This is a historical compatibility repair, not the normal journal API.
It is coupled to the pinned SDK's journal tables, reservation digests and log
naming. New capabilities should call ``OperationJournal`` methods and choose
stable scopes from the start. Do not take these SQL statements as a portable
migration recipe across SDK versions.

The reusable lesson is identity discipline: schema revisions can change when
fields or descriptions change; the installed node plus qualified action ID
keeps the same operation history namespace across those revision changes.
A descriptor-version change still needs an explicit compatibility decision.
The dedicated history tests prove this repair preserves existing records and
replay fences without overwriting newer data.
"""

import hashlib
import json
import sqlite3
from pathlib import Path
from typing import Final, cast

from pydantic import JsonValue
from skulk_capability_sdk.operations import input_digest, journal_key

LOG_NAME_CHARACTERS: Final = 32
"""The SDK names a log by the first 32 hex characters of its key's digest."""

KEY_SEPARATOR: Final = "\x1f"
"""What ``journal_key`` puts between a scope and an operation id."""


def log_path(logs: Path, scope: str, operation_id: str) -> Path:
    """Where the SDK keeps the log of one operation under one scope."""
    digest = hashlib.sha256(journal_key(scope, operation_id).encode()).hexdigest()
    return logs / f"{digest[:LOG_NAME_CHARACTERS]}.log"


def _has_table(connection: sqlite3.Connection, query: str) -> bool:
    return connection.execute(query).fetchone() is not None


def _revision_of(old_scope: str, prefix: str) -> bool:
    """Whether ``old_scope`` is ``prefix`` plus one revision segment."""
    rest = old_scope[len(prefix) :]
    return old_scope.startswith(prefix) and bool(rest) and "/" not in rest


def adopt_history(journal: Path, logs: Path, scope: str) -> int:
    """Move records filed under ``scope/<revision>`` into ``scope``; return how many.

    A record whose operation id already exists under ``scope`` is left where
    it is rather than overwriting the newer one. Reservations whose display
    rows were already pruned move too, keeping their original digest, so an
    old id still cannot be reused. Nothing happens when the journal does not
    exist yet. The rows move in one transaction; the log files are renamed
    only once it has committed.
    """
    if not journal.exists():
        return 0
    prefix = f"{scope}/"
    renames: list[tuple[Path, Path]] = []
    connection = sqlite3.connect(journal)
    try:
        with connection:
            # Asked in SQL rather than by comparing bare table names: the
            # release builder reads any identifier-shaped string literal as a
            # module a capability may load, and one such table name is also
            # the name of a private host module that must never be packed.
            has_records = _has_table(
                connection,
                "SELECT 1 FROM sqlite_master "
                "WHERE type = 'table' AND name = 'operations'",
            )
            has_fences = _has_table(
                connection,
                "SELECT 1 FROM sqlite_master "
                "WHERE type = 'table' AND name = 'reservations'",
            )
            if not has_records:
                return 0
            rows = cast(
                "list[tuple[str, str, str, str]]",
                connection.execute(
                    "SELECT key, operation_id, scope, input_json FROM operations "
                    "WHERE substr(scope, 1, ?) = ?",
                    (len(prefix), prefix),
                ).fetchall(),
            )
            for old_key, operation_id, old_scope, input_json in rows:
                if not _revision_of(old_scope, prefix):
                    continue
                new_key = journal_key(scope, operation_id)
                if connection.execute(
                    "SELECT 1 FROM operations WHERE key = ?", (new_key,)
                ).fetchone():
                    continue
                payload = cast("dict[str, JsonValue]", json.loads(input_json))
                digest = input_digest(scope, payload)
                connection.execute(
                    "UPDATE operations SET key = ?, scope = ?, input_digest = ? "
                    "WHERE key = ?",
                    (new_key, scope, digest, old_key),
                )
                if has_fences:
                    connection.execute(
                        "UPDATE reservations SET key = ?, input_digest = ? "
                        "WHERE key = ?",
                        (new_key, digest, old_key),
                    )
                renames.append(
                    (
                        log_path(logs, old_scope, operation_id),
                        log_path(logs, scope, operation_id),
                    )
                )
            if has_fences:
                fences = cast(
                    "list[tuple[str]]",
                    connection.execute(
                        "SELECT key FROM reservations WHERE substr(key, 1, ?) = ?",
                        (len(prefix), prefix),
                    ).fetchall(),
                )
                for (old_key,) in fences:
                    old_scope, _, operation_id = old_key.partition(KEY_SEPARATOR)
                    if not operation_id or not _revision_of(old_scope, prefix):
                        continue
                    new_key = journal_key(scope, operation_id)
                    if connection.execute(
                        "SELECT 1 FROM reservations WHERE key = ?", (new_key,)
                    ).fetchone():
                        continue
                    connection.execute(
                        "UPDATE reservations SET key = ? WHERE key = ?",
                        (new_key, old_key),
                    )
    finally:
        connection.close()
    for old_log, new_log in renames:
        if old_log.exists() and not new_log.exists():
            old_log.replace(new_log)
    return len(renames)
