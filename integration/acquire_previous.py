"""Acquire the exact historical Store package for disposable SDK1 acceptance.

The snapshot authenticates historical fixture inputs. It is not an operator
installation or a substitute for current Store trust and revocation checks.
"""

import argparse
import hashlib
import json
import urllib.request
from pathlib import Path
from typing import cast

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from skulk_capability_sdk.contracts import Contract, canonical
from skulk_capability_sdk.storage import atomic_private, secure_directory
from skulk_capability_tools.runtime_release import SignedRuntimeRelease


class Baseline(Contract):
    """Frozen previous package identity and original publisher verification key."""

    bundle_id: str
    sequence: int
    owner: str
    sdk: str
    publisher: str
    public_key: str
    feed_url: str
    release_sha256: dict[str, str]


def download(url: str, digest: str, limit: int) -> bytes:
    """Fetch public fixture bytes with a bound and their independently pinned hash."""
    with urllib.request.urlopen(url, timeout=60) as response:
        data = response.read(limit + 1)
    if len(data) > limit or hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("historical fixture bytes differ from the signed snapshot")
    return data


def acquire(platform: str, output: Path) -> None:
    """Authenticate the historical record and every artifact without executing it."""
    baseline = Baseline.model_validate_json(
        Path(__file__).with_name("sdk1-baseline.json").read_bytes()
    )
    if output.exists():
        raise ValueError("historical acquisition requires a new directory")
    base = baseline.feed_url + platform + "/"
    raw = download(
        base + "release.json", baseline.release_sha256[platform], 4 * 1024 * 1024
    )
    record = SignedRuntimeRelease.model_validate_json(raw)
    runtime, release = record.runtime, record.runtime.release
    assert runtime.protocol == 2 and release.protocol == 1
    Ed25519PublicKey.from_public_bytes(bytes.fromhex(baseline.public_key)).verify(
        bytes.fromhex(record.signature), canonical(runtime)
    )
    assert release.publisher == baseline.publisher
    assert release.manifest.bundle_id == baseline.bundle_id
    assert release.sequence == baseline.sequence and runtime.platform == platform
    inventory = dict(wheel.distribution for wheel in runtime.wheels)
    assert inventory["skulk-capability-sdk"] == baseline.sdk
    assert inventory["skulk-capability-nodes"] == baseline.owner
    secure_directory(output)
    atomic_private(output / "release.json", raw)
    files = [("bundle.pyz", release.manifest.executable_sha256, release.artifact_size)]
    files += [(wheel.filename, wheel.sha256, wheel.size) for wheel in runtime.wheels]
    for filename, digest, size in files:
        assert Path(filename).name == filename
        data = download(base + filename, digest, size)
        assert len(data) == size
        atomic_private(output / filename, data)
    print(
        json.dumps(
            {
                "platform": platform,
                "sequence": release.sequence,
                "release_sha256": baseline.release_sha256[platform],
                "runtime_digest": runtime.digest,
                "owner": baseline.owner,
                "sdk": baseline.sdk,
                "wheel_count": len(runtime.wheels),
                "all_original_signatures_and_bytes_verified": True,
            },
            sort_keys=True,
        )
    )


def main() -> None:
    """Select one supported historical runtime and a fresh fixture directory."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--platform",
        required=True,
        choices=("macos-arm64", "linux-glibc-x86_64", "linux-glibc-aarch64"),
    )
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    acquire(cast(str, args.platform), cast(Path, args.output))


if __name__ == "__main__":
    main()
