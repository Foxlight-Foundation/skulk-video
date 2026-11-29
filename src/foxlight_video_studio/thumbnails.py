"""The still a take is shown by, filled in for takes recorded without one.

A render records where its clip and its thumbnail landed. Takes rendered
before the host API published the thumbnail's digest recorded no thumbnail at
all, because an unverified still is not published, so the gallery shows
placeholder art for work whose first frame is sitting in the video store.

This walks the render journal once when the child starts and fills in what it
can: the still is fetched and verified like any other render output, written
beside the clip, and the take's record is amended to name it. Nothing else in
the record is touched, and a take whose clip is gone is left alone.

This maintenance task uses the supported SDK journal status/page/update
methods to repair missing output metadata. It does not submit a render or
alter its original inputs. ``Studio.start`` owns the task's lifetime and
bounds the first pass before listings, so UI hydration does not race an
ordinary restart repair indefinitely.

The general pattern is bounded, cancellable maintenance over capability-owned
artifacts. The specific backfill exists because earlier Skulk jobs did not
publish thumbnail digests; another capability normally does not need it.
"""

import asyncio
import logging
from pathlib import Path
from typing import Final, final

from pydantic import JsonValue, ValidationError
from skulk_capability_sdk.operations import OperationJournal

from .contracts import RenderResult
from .render import SkulkRenderAdapter
from .skulk_api import ApiError, JobUnknown, UnusableReply
from .takes import TakeMarks

_log: Final = logging.getLogger(__name__)

MAX_PAGES: Final = 32
"""Pages walked at most; the journal's own retention is well inside this."""

ATTEMPTS: Final = 5
"""Sweeps at most, while the host API is still unreachable."""

RETRY_SECONDS: Final = 30.0
"""Wait between sweeps. The child starts beside the host, so the API is often
not answering yet when the first one runs, and a single attempt would leave
every take unfilled until the next restart."""


@final
class ThumbnailBackfill:
    """Fills the missing stills of retained takes, once, in the background."""

    def __init__(
        self,
        journal: OperationJournal,
        adapter: SkulkRenderAdapter,
        marks: TakeMarks,
        *,
        scope: str,
    ) -> None:
        self.journal = journal
        self.adapter = adapter
        self.marks = marks
        self.scope = scope

    async def run(self) -> int:
        """Fill the stills of retained takes; returns how many were filled.

        Never raises. A take that cannot be filled (its clip was pruned, its
        job has aged out of the video store, the still is refused) is left as
        it was and tried again on the next start. A sweep that reached no take
        because the host API was not answering is retried a few times first,
        because the child starts beside the host.
        """
        filled = 0
        for attempt in range(ATTEMPTS):
            swept, unreachable = await self.sweep()
            filled += swept
            if not unreachable:
                break
            if attempt + 1 < ATTEMPTS:
                await asyncio.sleep(RETRY_SECONDS)
        if filled:
            _log.info("filled the still of %d take(s) recorded without one", filled)
        return filled

    def mark_missing_clips(self) -> int:
        """Mark the retained takes whose clips are gone; returns how many.

        The pruner marks what it removes, but an earlier release removed
        clips without a mark. A succeeded take whose clip is not on disk, and
        that the operator did not delete, is recorded as pruned. Blocking:
        it reads the journal and the disk, so callers run it off the loop.
        Never raises; a take it cannot read is left as it was.
        """
        missing: list[str] = []
        deleted = self.marks.deleted
        offset = 0
        try:
            for _ in range(MAX_PAGES):
                page = self.journal.page(self.scope, offset)
                for row in page.operations:
                    if row.state != "succeeded" or row.operation_id in deleted:
                        continue
                    record = self.journal.status(row.operation_id, self.scope)
                    if record is None or record.result is None:
                        continue
                    try:
                        job = RenderResult.model_validate(record.result).job_id
                        clip = self.adapter.clip_of(job)
                    except (ValidationError, ApiError):
                        continue
                    if not clip.exists():
                        missing.append(job)
                if page.next_offset is None:
                    break
                offset = page.next_offset
        except (OSError, ValueError):
            _log.warning("the take journal could not be read for removed clips")
        try:
            self.marks.mark_pruned_many(tuple(missing))
        except OSError:
            _log.warning("removed clips could not be recorded")
            return 0
        return len(missing)

    async def sweep(self) -> tuple[int, bool]:
        """One walk of the retained takes: how many were filled, and whether
        the host API refused a take this pass."""
        filled = 0
        unreachable = False
        offset = 0
        for _ in range(MAX_PAGES):
            try:
                page = await asyncio.to_thread(self.journal.page, self.scope, offset)
            except (OSError, ValueError):
                _log.warning("the take journal could not be read for stills")
                return filled, unreachable
            for row in page.operations:
                if row.state != "succeeded":
                    continue
                outcome = await self._fill(row.operation_id)
                filled += 1 if outcome is True else 0
                unreachable = unreachable or outcome is None
            if page.next_offset is None:
                break
            offset = page.next_offset
        return filled, unreachable

    async def _fill(self, operation_id: str) -> bool | None:
        """Fill one take's still.

        True when one was written, False when there is nothing to do, and
        None when the host API refused, which is what a retry is for.
        """
        record = await asyncio.to_thread(self.journal.status, operation_id, self.scope)
        if record is None or record.result is None:
            return False
        stored = record.result
        try:
            result = RenderResult.model_validate(stored)
        except ValidationError:
            # A record this build cannot read is left exactly as it is.
            return False
        if result.thumbnail_path is not None:
            return False
        try:
            clip = self.adapter.clip_of(result.job_id)
        except ApiError:
            return False
        if not await self._still_here(operation_id, clip):
            return False
        try:
            target = await self.adapter.fill_thumbnail(result.job_id)
        except JobUnknown:
            # The job has aged out of the video store. Retrying cannot bring
            # it back, so this take simply has no still to be had.
            return False
        except (ApiError, UnusableReply, OSError):
            # The API is not answering yet; the caller sweeps again.
            return None
        if target is None:
            return False
        if not await self._still_here(operation_id, clip):
            # The operator deleted the take while this was downloading. The
            # page is served before the sweep runs, so this is reachable, and
            # a still left behind here would never be collected: the take has
            # no clip for the store's pruning to find it by.
            await asyncio.to_thread(target.unlink, True)
            return False
        amended: dict[str, JsonValue] = {**stored, "thumbnail_path": str(target)}
        try:
            _ = await asyncio.to_thread(
                self.journal.update, operation_id, scope=self.scope, result=amended
            )
        except ValueError:
            _log.warning("a take's still could not be recorded")
            return False
        return True

    async def _still_here(self, operation_id: str, clip: Path) -> bool:
        """Whether the take is one to fetch a still for, right now.

        A take the operator deleted has no still to show, and a take whose
        clip the store has pruned is one nobody can play.
        """
        if operation_id in self.marks.deleted:
            return False
        return await asyncio.to_thread(clip.exists)
