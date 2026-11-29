# pyright: reportPrivateUsage=false
"""Takes survive a release that changes the render contract."""

import sqlite3
from pathlib import Path

import pytest
from pydantic import JsonValue
from skulk_capability_sdk.contracts import OperationBounds
from skulk_capability_sdk.operations import (
    OperationJournal,
    OperationLogs,
    input_digest,
    journal_key,
)

from foxlight_video_studio.contracts import RENDER_ID
from foxlight_video_studio.history import adopt_history
from tests.test_video_studio import FakeSkulk, _startup

NODE = "studio-node"
STABLE = f"{NODE}/{RENDER_ID}@1.0.0"
OLD = f"{STABLE}/da6f30b48567c225"
OLDER = f"{STABLE}/0123456789abcdef"


def _take(
    journal: OperationJournal,
    logs: OperationLogs,
    scope: str,
    operation_id: str,
    prompt: str,
) -> dict[str, JsonValue]:
    payload: dict[str, JsonValue] = {"prompt": prompt, "seed": 7}
    journal.reserve(operation_id, input_digest(scope, payload), payload, scope)
    journal.update(operation_id, scope=scope, state="succeeded", progress=1.0)
    logs.append(operation_id, f"rendered {prompt}", scope=scope)
    return payload


def test_takes_under_earlier_revisions_join_the_stable_scope(tmp_path: Path) -> None:
    data = tmp_path / "data"
    data.mkdir()
    data.chmod(0o700)
    bounds = OperationBounds()
    journal = OperationJournal(data / "operations.sqlite3", bounds)
    logs = OperationLogs(data / "logs", bounds)
    first = _take(journal, logs, OLDER, "take-1", "a fox")
    _take(journal, logs, OLD, "take-2", "a heron")
    # Another descriptor's records are never touched.
    _take(journal, logs, f"{NODE}/video.refine@1.0.0/aaaa", "refine-1", "x")

    assert adopt_history(data / "operations.sqlite3", data / "logs", STABLE) == 2
    reopened = OperationJournal(data / "operations.sqlite3", bounds)
    page = reopened.page(STABLE)
    assert [record.operation_id for record in page.operations] == ["take-2", "take-1"]
    assert reopened.page(f"{NODE}/video.refine@1.0.0/aaaa").operations
    # The log moved with its record.
    assert (
        "rendered a fox"
        in OperationLogs(data / "logs", bounds).read("take-1", 0, scope=STABLE).text
    )
    # A repeated start of an old id with the same input is the same take;
    # with another input it is refused, as before the move.
    kind, _ = reopened.reserve("take-1", input_digest(STABLE, first), first, STABLE)
    assert kind == "existing"
    other: dict[str, JsonValue] = {"prompt": "something else", "seed": 7}
    with pytest.raises(ValueError, match="different input"):
        reopened.reserve("take-1", input_digest(STABLE, other), other, STABLE)
    # Adoption is idempotent: nothing is left to move.
    assert adopt_history(data / "operations.sqlite3", data / "logs", STABLE) == 0


def test_a_pruned_take_keeps_its_fence(tmp_path: Path) -> None:
    """A reservation whose row was pruned still refuses its old id."""
    data = tmp_path / "data"
    data.mkdir()
    data.chmod(0o700)
    bounds = OperationBounds()
    journal = OperationJournal(data / "operations.sqlite3", bounds)
    logs = OperationLogs(data / "logs", bounds)
    _take(journal, logs, OLD, "pruned", "an owl")
    with sqlite3.connect(data / "operations.sqlite3") as connection:
        connection.execute(
            "DELETE FROM operations WHERE key = ?", (journal_key(OLD, "pruned"),)
        )
    adopt_history(data / "operations.sqlite3", data / "logs", STABLE)
    reopened = OperationJournal(data / "operations.sqlite3", bounds)
    payload: dict[str, JsonValue] = {"prompt": "an owl", "seed": 7}
    with pytest.raises(ValueError):
        reopened.reserve("pruned", input_digest(STABLE, payload), payload, STABLE)


def test_a_newer_take_under_the_stable_scope_is_never_overwritten(
    tmp_path: Path,
) -> None:
    data = tmp_path / "data"
    data.mkdir()
    data.chmod(0o700)
    bounds = OperationBounds()
    journal = OperationJournal(data / "operations.sqlite3", bounds)
    logs = OperationLogs(data / "logs", bounds)
    _take(journal, logs, OLD, "same-id", "old")
    _take(journal, logs, STABLE, "same-id", "new")
    assert adopt_history(data / "operations.sqlite3", data / "logs", STABLE) == 0
    record = OperationJournal(data / "operations.sqlite3", bounds).status(
        "same-id", STABLE
    )
    assert record is not None and record.input == {"prompt": "new", "seed": 7}


def test_no_journal_is_nothing_to_adopt(tmp_path: Path) -> None:
    assert adopt_history(tmp_path / "missing.sqlite3", tmp_path / "logs", STABLE) == 0


async def test_the_studio_lists_takes_from_an_earlier_release(tmp_path: Path) -> None:
    """The page the operator opens after an upgrade shows the takes it had."""
    root = tmp_path / "studio"
    startup = _startup(root)
    data = root / "data"
    data.mkdir(mode=0o700, parents=True, exist_ok=True)
    bounds = OperationBounds()
    journal = OperationJournal(data / "operations.sqlite3", bounds)
    logs = OperationLogs(data / "logs", bounds)
    _take(journal, logs, OLD, "before-upgrade", "a fox")
    from foxlight_video_studio.child import Studio

    fake = FakeSkulk()
    studio = Studio(startup, data, fake.api())
    try:
        assert studio.scope == STABLE
        listed = studio.journal.page(studio.scope)
        assert [record.operation_id for record in listed.operations] == [
            "before-upgrade"
        ]
    finally:
        await studio.api.close()
