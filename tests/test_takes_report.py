"""Prune marks cover the journal's takes and a report always fits its frame."""

from pathlib import Path

import pytest

from foxlight_video_studio.contracts import (
    MARKS_REPORTED,
    PRUNED_TRACKED,
    TAKES_REPORT_ID_BYTES,
)
from foxlight_video_studio.takes import MAX_TRACKED, TakeMarks


def test_every_take_the_journal_retains_keeps_its_prune_mark(tmp_path: Path) -> None:
    marks = TakeMarks(tmp_path / "takes.json")
    jobs = tuple(f"{index:08x}-0000-0000-0000-000000000000" for index in range(300))
    marks.mark_pruned_many(jobs)
    # The newest marks survive, as many as the journal retains, and a reread
    # of the file keeps them.
    assert len(marks.pruned_jobs) == PRUNED_TRACKED
    assert jobs[-1] in marks.pruned_jobs and jobs[0] not in marks.pruned_jobs
    assert TakeMarks(tmp_path / "takes.json").pruned_jobs == marks.pruned_jobs
    # Ordinary ids leave room for every one of them, newest first.
    reported = marks.reported_pruned(0)
    assert len(reported) == PRUNED_TRACKED and reported[0] == jobs[-1]


def test_a_report_of_the_longest_ids_still_fits(tmp_path: Path) -> None:
    marks = TakeMarks(tmp_path / "takes.json")
    longest = tuple(f"{index:0128d}" for index in range(PRUNED_TRACKED))
    marks.mark_pruned_many(longest)
    others = tuple(f"{index:0128d}" for index in range(2 * MARKS_REPORTED))
    used = TakeMarks.report_bytes(others)
    reported = marks.reported_pruned(used)
    assert used + TakeMarks.report_bytes(reported) <= TAKES_REPORT_ID_BYTES
    assert reported and reported[0] == longest[-1]


def test_a_keep_past_the_bound_is_refused_rather_than_dropping_one(
    tmp_path: Path,
) -> None:
    marks = TakeMarks(tmp_path / "takes.json")
    for index in range(MAX_TRACKED):
        marks.keep(f"op-{index}", f"job-{index}", kept=True)
    with pytest.raises(ValueError, match="release one to keep another"):
        marks.keep("op-new", "job-new", kept=True)
    # Every earlier keep still protects its clip, and releasing one makes room.
    assert len(marks.kept_jobs) == MAX_TRACKED and "job-0" in marks.kept_jobs
    marks.keep("op-0", "job-0", kept=False)
    marks.keep("op-new", "job-new", kept=True)
    assert "job-new" in marks.kept_jobs


def test_a_prune_mark_outlives_a_write_that_fails(tmp_path: Path) -> None:
    marks = TakeMarks(tmp_path / "marks" / "takes.json")
    # No directory to write into: the write fails, the clip is gone either way.
    with pytest.raises(OSError):
        marks.mark_pruned("job-1")
    assert "job-1" in marks.pruned_jobs
    (tmp_path / "marks").mkdir()
    marks.mark_pruned("job-2")
    assert TakeMarks(tmp_path / "marks" / "takes.json").pruned_jobs == {
        "job-1",
        "job-2",
    }
