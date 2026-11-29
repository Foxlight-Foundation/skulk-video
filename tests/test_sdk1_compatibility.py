"""Compare SDK1 output with independently measured pre-migration contracts."""

from pathlib import Path

from pydantic import JsonValue
from skulk_capability_sdk.contracts import Contract

from foxlight_video_studio.contracts import (
    BUNDLE_VERSION,
    StudioSettings,
    build_descriptors,
    build_manifest,
)


class Identity(Contract):
    """One historical descriptor identity, independent of its application version."""

    id: str
    version: str
    revision: str


class Snapshot(Contract):
    """Original authoring inputs and measured declarations; no runtime authority."""

    application_source: str
    sdk_source: str
    sdk_version: str
    pydantic: str
    manifest: dict[str, JsonValue]
    descriptors: tuple[Identity, ...]
    default_settings: dict[str, JsonValue]


def test_sdk1_preserves_all_legacy_contracts_and_settings() -> None:
    """Keep old operation/approval identities and defaults through SDK adoption."""
    baseline = Snapshot.model_validate_json(
        (Path(__file__).parent / "fixtures/sdk050-contracts.json").read_bytes()
    )
    assert baseline.sdk_version == "0.5.0"
    manifest = build_manifest(executable="bundle.pyz", executable_sha256="1" * 64)
    assert manifest.model_dump(mode="json") == baseline.manifest | {
        "bundle_version": BUNDLE_VERSION,
        "skulk_requires": ">=2.0.3,<3",
    }
    assert (
        tuple(
            Identity(id=item.id, version=item.version, revision=item.revision)
            for item in build_descriptors()
        )
        == baseline.descriptors
    )
    assert StudioSettings().model_dump(mode="json") == baseline.default_settings
