"""The reference asset library: media files addressed by their SHA-256.

Renders and refinements attach assets by digest, so the library is the one
place bytes enter the studio. Every entry is ``<sha256>.<extension>`` in the
private ``assets`` directory; the extension records the sniffed media kind
at import and never decides anything the bytes do not agree with. Labels
are operator text kept beside the entries, never inside the wire names.

Every file operation runs in a worker thread and owns its descriptor from
open to close: entries are opened without following links, must be this
user's regular files, and imports stream through a bounded hash so a file
that grows underneath the copy is refused rather than kept.

The SDK supplies ``secure_directory`` and ``atomic_private`` as storage
primitives; it does not supply a reference library. Content addressing,
media sniffing, labels, quotas, cancellation and upload publication are this
capability's data model and policies. Imports from a path read the capability
host's filesystem, not the browser's; browser files use the upload route.

A digest is the stable reference passed in operation input, so later render
submission re-hashes and freezes the bytes before sending. A label is only
operator text. The library's thread/lock and temporary-file behavior keeps
HTTP threads and operation workers from publishing half-imported entries.
Owner-only files and no-follow opens are useful patterns for trusted local
capabilities, not a sandbox against hostile code running as the same user.
"""

import hashlib
import json
import os
import re
import stat
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Final, cast, final
from uuid import uuid4

from pydantic import ValidationError
from skulk_capability_sdk.storage import atomic_private, secure_directory

from .clips import ClipFacts, clip_facts
from .contracts import (
    MAX_LISTED_ASSETS,
    AssetKind,
    AssetRecord,
    AssetsReport,
)
from .media import KINDS, asset_dimensions
from .motion_data import MAX_MOTION_BYTES, parse_motion_data
from .render import MAX_ASSET_BYTES, MAX_ASSET_ENTRIES

ENTRY_PATTERN: Final = re.compile(r"^([0-9a-f]{64})\.([a-z0-9]{1,8})$")
LABELS_FILE: Final = "labels.json"

_CLIP_FACTS: dict[str, ClipFacts] = {}
"""Clip facts by digest; a digest names immutable bytes, so they never go stale."""
_CLIP_FACTS_KEPT: Final = 1024
MAX_LABELS_BYTES: Final = 256 * 1024
"""The labels file is a bounded map; a larger one is treated as empty."""
MAX_LABEL_CHARS: Final = 64
HEADER_BYTES: Final = 64
"""Prefix the kind is read from: an ISO base-media ``ftyp`` box lists its
compatible brands from byte 16, and a still may declare itself only there."""
STALE_IMPORT_SECONDS: Final = 3600
"""Age past which an import temporary is a leftover, not a live copy."""
MAX_LIBRARY_ASSETS: Final = 4000
"""Entries the library holds; under the listing scan bound so every asset
that was imported stays visible to list, refine, and render."""
MAX_LIBRARY_BYTES: Final = 64 * 1024 * 1024 * 1024
MAX_REPORT_BYTES: Final = 48_000
"""What one listing may encode to, inside the child's reply frame with room
for the report's own fields."""
"""Bytes the library holds in total; an import past it is refused."""


class AssetRefused(ValueError):
    """The library declined the request; the message is operator-safe."""


class ImportCancelled(AssetRefused):
    """The call that asked for the import ended before it was published."""


def canonical_bytes(record: AssetRecord) -> bytes:
    """One record the way the wire encodes it (ASCII-escaped, compact)."""
    return json.dumps(
        json.loads(record.model_dump_json()), sort_keys=True, separators=(",", ":")
    ).encode()


def sniff(header: bytes) -> str | None:
    """The extension a file's first bytes earn, or ``None`` for unknown media."""
    if header.lstrip().startswith(b"{"):
        return "json"
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if header.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "webp"
    if header[:4] == b"RIFF" and header[8:12] == b"WAVE":
        return "wav"
    if header.startswith((b"GIF87a", b"GIF89a")):
        return "gif"
    if header[4:8] == b"ftyp":
        # A still image in the ISO base-media container declares itself by
        # brand; anything else with that container is a clip.
        brands = {header[8:12], *(header[16 + 4 * i : 20 + 4 * i] for i in range(8))}
        if brands & {b"avif", b"avis"}:
            return "avif"
        if brands & {b"heic", b"heix", b"heim", b"heis", b"hevc", b"mif1", b"msf1"}:
            return "heic"
        return "mp4"
    if header.startswith(b"ID3") or header[:2] in (
        b"\xff\xfb",
        b"\xff\xf3",
        b"\xff\xf2",
    ):
        return "mp3"
    if header.startswith(b"fLaC"):
        return "flac"
    if header.startswith(b"OggS"):
        return "ogg"
    return None


def _open_regular(path: Path) -> int:
    """Open an entry without following a link; it must be this user's regular file."""
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        info = os.fstat(descriptor)
        if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid():
            raise AssetRefused("the file is not this user's regular file")
    except BaseException:
        os.close(descriptor)
        raise
    return descriptor


@final
class AssetLibrary:
    """The studio's asset directory and its label map."""

    def __init__(self, directory: Path) -> None:
        secure_directory(directory)
        self.directory = directory
        self._publish = threading.Lock()
        self.sweep_temporaries()

    def sweep_temporaries(self) -> None:
        """Remove import temporaries older than the stale bound.

        A copy that was still running when the process ended leaves its
        private temporary behind; the next start clears it. Live imports are
        younger than the bound and untouched.
        """
        cutoff = time.time() - STALE_IMPORT_SECONDS
        try:
            with os.scandir(self.directory) as entries:
                for index, entry in enumerate(entries):
                    if index >= MAX_ASSET_ENTRIES:
                        break
                    if not entry.name.startswith(".import-"):
                        continue
                    try:
                        info = entry.stat(follow_symlinks=False)
                        if stat.S_ISREG(info.st_mode) and info.st_mtime < cutoff:
                            os.unlink(entry.path)
                    except OSError:
                        continue
        except OSError:
            return

    # -- reads -------------------------------------------------------------

    def _entries(self) -> list[tuple[str, str, int, int]]:
        """``(sha256, extension, size, mtime)`` of every well-formed entry, bounded."""
        found: list[tuple[str, str, int, int]] = []
        with os.scandir(self.directory) as entries:
            for index, entry in enumerate(entries):
                if index >= MAX_ASSET_ENTRIES:
                    break
                match = ENTRY_PATTERN.match(entry.name)
                if match is None or match.group(2) not in KINDS:
                    continue
                try:
                    info = entry.stat(follow_symlinks=False)
                except OSError:
                    continue
                if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid():
                    continue
                found.append(
                    (match.group(1), match.group(2), info.st_size, int(info.st_mtime))
                )
        return found

    def _read_labels(self) -> dict[str, str]:
        path = self.directory / LABELS_FILE
        try:
            descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
        except OSError:
            return {}
        try:
            info = os.fstat(descriptor)
            if not stat.S_ISREG(info.st_mode) or info.st_size > MAX_LABELS_BYTES:
                return {}
            raw = os.read(descriptor, MAX_LABELS_BYTES)
        finally:
            os.close(descriptor)
        try:
            loaded: object = json.loads(raw)
        except ValueError:
            return {}
        if not isinstance(loaded, dict):
            return {}
        labels: dict[str, str] = {}
        for key, value in cast("dict[object, object]", loaded).items():
            if (
                isinstance(key, str)
                and isinstance(value, str)
                and re.fullmatch(r"[0-9a-f]{64}", key)
                and 0 < len(value) <= MAX_LABEL_CHARS
            ):
                labels[key] = value
        return labels

    def _write_labels(self, labels: dict[str, str]) -> None:
        encoded = json.dumps(labels, sort_keys=True, separators=(",", ":")).encode()
        if len(encoded) > MAX_LABELS_BYTES:
            # Written past the read bound, the map would read back empty and
            # every label would vanish at once; refuse this one instead.
            raise AssetRefused("the label map is full")
        atomic_private(self.directory / LABELS_FILE, encoded)

    def clip(self, sha256: str, extension: str = "mp4") -> ClipFacts | None:
        """A library clip's facts, read once: an entry's digest names its
        bytes, so what was read stays true for as long as the entry exists.

        Only facts that were read are kept. A probe that found nothing (the
        entry not there yet, a read that failed) is tried again next time,
        so an import that lands later is read then.
        """
        cached = _CLIP_FACTS.get(sha256)
        if cached is not None:
            return cached
        facts = clip_facts(self.directory / f"{sha256}.{extension}")
        if facts is None:
            return None
        if len(_CLIP_FACTS) >= _CLIP_FACTS_KEPT:
            _CLIP_FACTS.pop(next(iter(_CLIP_FACTS)))
        _CLIP_FACTS[sha256] = facts
        return facts

    def report(self, *, imported: str | None = None) -> AssetsReport:
        """The bounded listing, newest first."""
        entries = self._entries()
        labels = self._read_labels()
        entries.sort(key=lambda item: (item[3], item[0]), reverse=True)
        records: list[AssetRecord] = []
        encoded = 0
        for sha256, extension, size, mtime in entries[:MAX_LISTED_ASSETS]:
            kind, media_type = KINDS[extension]
            shape = (
                asset_dimensions(self.directory, sha256) if kind == "image" else None
            )
            clip = self.clip(sha256, extension) if kind == "video" else None
            if clip is not None:
                shape = (clip.width, clip.height)
            try:
                record = AssetRecord(
                    sha256=sha256,
                    kind=kind,
                    media_type=media_type,
                    size_bytes=size,
                    width=None if shape is None else shape[0],
                    height=None if shape is None else shape[1],
                    # A fact outside what the record admits is unknown, never a
                    # reason to drop the clip from the listing.
                    fps=None
                    if clip is None or clip.fps is None or not 0 < clip.fps <= 1000
                    else clip.fps,
                    frame_count=None
                    if clip is None or clip.frame_count is None or clip.frame_count < 1
                    else clip.frame_count,
                    seconds=None
                    if clip is None or clip.seconds is None or clip.seconds <= 0
                    else clip.seconds,
                    label=labels.get(sha256),
                    added_at=max(mtime, 0),
                )
            except ValidationError:
                continue
            # The reply must fit the wire frame however the labels escape, so
            # the listing is bounded by what it encodes to, not by a count.
            encoded += len(canonical_bytes(record)) + 1
            if encoded > MAX_REPORT_BYTES:
                break
            records.append(record)
        return AssetsReport(
            assets=tuple(records),
            count=len(entries),
            truncated=len(entries) > len(records),
            imported=imported,
        )

    def kinds_of(self, digests: list[str]) -> dict[str, AssetKind]:
        """The media kind of each digest that is in the library."""
        wanted = set(digests)
        found: dict[str, AssetKind] = {}
        for sha256, extension, _size, _mtime in self._entries():
            if sha256 in wanted and sha256 not in found:
                found[sha256] = KINDS[extension][0]
        return found

    # -- writes ------------------------------------------------------------

    def import_file(
        self, source: str, cancelled: Callable[[], bool] = lambda: False
    ) -> str:
        """Copy one media file on this host into the library; returns its digest.

        The source is opened without following a final link and must be this
        user's regular file within the size bound; its first bytes must name
        a media kind the studio accepts. The copy streams through the digest
        into a private temporary entry that is renamed onto its content
        name, so a half-written import is never listed and an asset already
        present is simply reported. ``cancelled`` is asked between chunks and
        before publication: once the call that asked is gone, the copy stops
        and nothing lands.
        """
        path = Path(source)
        if not path.is_absolute():
            raise AssetRefused("the import path must be absolute")
        descriptor = _open_regular(path)
        try:
            if os.fstat(descriptor).st_size > MAX_ASSET_BYTES:
                raise AssetRefused("the file exceeds the asset size bound")
            return self._ingest(lambda size: os.read(descriptor, size), cancelled)[0]
        finally:
            os.close(descriptor)

    def import_stream(
        self,
        read: Callable[[int], bytes],
        declared_size: int,
        cancelled: Callable[[], bool] = lambda: False,
    ) -> str:
        """Ingest bytes a caller streams in (an upload); returns the digest.

        ``read`` is asked for at most the given number of bytes at a time
        and returns empty at the end; the declared size is checked against
        the bound before a byte is read and against the bytes that arrive.
        """
        if declared_size < 0 or declared_size > MAX_ASSET_BYTES:
            raise AssetRefused("the file exceeds the asset size bound")
        remaining = declared_size

        def bounded(size: int) -> bytes:
            nonlocal remaining
            if remaining <= 0:
                return b""
            chunk = read(min(size, remaining))
            remaining -= len(chunk)
            return chunk

        # The declared length is checked before anything is published, so a
        # short body never lands and never has to be taken back.
        return self._ingest(bounded, cancelled, complete=lambda: remaining == 0)[0]

    def _ingest(
        self,
        read: Callable[[int], bytes],
        cancelled: Callable[[], bool],
        complete: Callable[[], bool] = lambda: True,
    ) -> tuple[str, bool]:
        """Stream bytes through the digest into a private entry, then publish.

        ``complete`` is asked once the bytes have ended and must say the
        caller received everything it declared; otherwise nothing is
        published. Returns the digest and whether this call published a new
        entry (as opposed to finding the bytes already held).
        """
        temporary = self.directory / f".import-{uuid4().hex}"
        target_descriptor = os.open(
            temporary,
            os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW,
            0o600,
        )
        try:
            digest = hashlib.sha256()
            copied = 0
            header = b""
            extension: str | None = None
            try:
                while True:
                    if cancelled():
                        raise ImportCancelled("the import was cancelled")
                    chunk = read(1 << 20)
                    if not chunk:
                        break
                    if extension is None:
                        header += chunk[: HEADER_BYTES - len(header)]
                        if len(header) >= HEADER_BYTES:
                            extension = sniff(header)
                            if extension is None:
                                raise AssetRefused(
                                    "the file is not a media kind the studio accepts"
                                )
                    copied += len(chunk)
                    if extension == "json" and copied > MAX_MOTION_BYTES:
                        raise AssetRefused("motion track data exceeds the 4 MiB bound")
                    if copied > MAX_ASSET_BYTES:
                        raise AssetRefused("the file exceeds the asset size bound")
                    digest.update(chunk)
                    view = memoryview(chunk)
                    while view:
                        written = os.write(target_descriptor, view)
                        view = view[written:]
                os.fsync(target_descriptor)
            finally:
                os.close(target_descriptor)
            if extension is None and header:
                # Shorter than the prefix: what there is still names a kind.
                extension = sniff(header)
            if extension is None:
                raise AssetRefused("the file is not a media kind the studio accepts")
            if not complete():
                raise AssetRefused("the upload ended before its declared size")
            if extension == "json":
                try:
                    parse_motion_data(temporary.read_bytes())
                except ValueError as error:
                    raise AssetRefused(
                        "JSON assets must contain bounded complete Motion Track paths"
                    ) from error
            sha256 = digest.hexdigest()
            final_path = self.directory / f"{sha256}.{extension}"
            # Admission and publication are one critical section: two copies
            # finishing together must not both pass the capacity check on the
            # same snapshot and both land.
            with self._publish:
                try:
                    existing = final_path.lstat()
                except FileNotFoundError:
                    existing = None
                if existing is not None:
                    if (
                        not stat.S_ISREG(existing.st_mode)
                        or existing.st_uid != os.getuid()
                    ):
                        # Something under the content name that is not this
                        # user's file is never taken as the asset, nor replaced.
                        raise AssetRefused(
                            "the library entry under that digest is not usable"
                        )
                    if existing.st_size == copied:
                        # The same bytes are already here under their own
                        # name; the copy is redundant and the entry is the answer.
                        temporary.unlink(missing_ok=True)
                        return sha256, False
                    # A damaged entry (the name's bytes but not its size) is
                    # replaced by the verified copy, atomically.
                else:
                    # Only a new entry counts against the capacity, so the
                    # check follows the hash: bytes already held never grow
                    # the library.
                    held = self._entries()
                    if len(held) >= MAX_LIBRARY_ASSETS:
                        raise AssetRefused("the library holds as many assets as it can")
                    if sum(item[2] for item in held) + copied > MAX_LIBRARY_BYTES:
                        raise AssetRefused("the library holds as many bytes as it can")
                if cancelled():
                    raise ImportCancelled("the import was cancelled")
                os.rename(temporary, final_path)
            return sha256, True
        except BaseException:
            temporary.unlink(missing_ok=True)
            raise

    def entry_path(self, sha256: str) -> Path | None:
        """The entry holding this digest, when the library has it."""
        return self._entry_path(sha256)

    def _entry_path(self, sha256: str) -> Path | None:
        for digest, extension, _size, _mtime in self._entries():
            if digest == sha256:
                return self.directory / f"{digest}.{extension}"
        return None

    def label(self, sha256: str, label: str) -> None:
        """Set or clear the operator label of one asset."""
        if self._entry_path(sha256) is None:
            raise AssetRefused("no such asset in the library")
        labels = self._read_labels()
        text = label.strip()
        if text:
            labels[sha256] = text[:MAX_LABEL_CHARS]
        else:
            labels.pop(sha256, None)
        self._write_labels(labels)

    def remove(self, sha256: str) -> None:
        """Remove one asset and its label; a missing asset is a refusal."""
        path = self._entry_path(sha256)
        if path is None:
            raise AssetRefused("no such asset in the library")
        try:
            path.unlink()
        except FileNotFoundError:
            pass
        labels = self._read_labels()
        if sha256 in labels:
            del labels[sha256]
            self._write_labels(labels)
