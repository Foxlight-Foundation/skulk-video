"""Materialize exact core source for compatibility tests, not a live fleet.

The capability imports no Skulk. Integration and type checks intentionally
need its host adapter, so they receive an isolated export of the commit named
by ``skulk-baseline.json``. The supplied Git checkout's active branch does not
choose the baseline. Never replace an existing destination or mutate the source
checkout as a side effect of preparing a test runtime.
"""

import argparse
import json
import subprocess
import tarfile
import tempfile
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field


class Baseline(BaseModel):
    """Pinned source provenance used by every integration experiment."""

    model_config = ConfigDict(frozen=True, strict=True, extra="forbid")
    repository: str
    branch: str
    commit: str
    version: str
    qualified_version: str | None = Field(
        default=None,
        description="Previously qualified runtime floor, distinct from source version.",
    )
    extension_requires: str
    private_patch: str | None


def main() -> None:
    """Export a new isolated tree; never edit the source checkout or replace state."""
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--destination", type=Path, required=True)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    baseline = Baseline.model_validate_json((root / "skulk-baseline.json").read_bytes())
    destination = Path(args.destination)
    if destination.exists():
        raise ValueError("destination must not exist; preserve existing runtime state")
    destination.mkdir(parents=True)
    with tempfile.TemporaryFile() as archive_file:
        subprocess.run(
            ["git", "-C", str(args.source), "archive", baseline.commit],
            check=True,
            stdout=archive_file,
        )
        archive_file.seek(0)
        with tarfile.open(fileobj=archive_file) as archive:
            archive.extractall(destination, filter="data")
    if baseline.private_patch is not None:
        subprocess.run(
            ["patch", "--dry-run", "-p1", "-i", str(root / baseline.private_patch)],
            cwd=destination,
            check=True,
        )
        subprocess.run(
            ["patch", "-p1", "-i", str(root / baseline.private_patch)],
            cwd=destination,
            check=True,
        )
    (destination / "private-baseline.json").write_text(
        json.dumps(baseline.model_dump(), indent=2) + "\n"
    )


if __name__ == "__main__":
    main()
