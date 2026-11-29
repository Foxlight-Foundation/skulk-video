"""This capability's own manifest rules, applied by the publisher before signing.

This function is named by ``capability.toml`` as the publisher's validator.
It is a capability authoring hook, not an installer or signing implementation:
the host publisher resolves the package, computes bytes/digests and applies
its own trust rules. Our responsibility is to reject metadata that describes
a different capability or grants a policy this source does not declare.

For another capability, generate its own reference manifest. Do not copy the
Studio bundle ID, governed policy or H3 descriptors into an unrelated bundle.
No production signing key or publisher trust material belongs in this module.
"""

from skulk_capability_sdk.contracts import Manifest

from . import contracts as studio_contracts


def validate_manifest(manifest: Manifest) -> None:
    """Refuse a manifest that is not exactly what this source tree generates.

    Every immutable field is the packaged child's: the governed effect and the
    operation exposure are what let the child grant effect authority to a render
    call, so a read-only manifest must not sign as this capability. The publisher
    already refuses to pack code resolved from outside the declared package root,
    so the manifest is compared against the same tree it packs.
    """
    reference = studio_contracts.build_manifest(
        executable=manifest.executable, executable_sha256=manifest.executable_sha256
    )
    if manifest != reference:
        raise ValueError(
            "manifest differs from build_manifest() in this source tree; "
            "regenerate it rather than editing fields"
        )
    if (
        manifest.configuration_schema
        != studio_contracts.StudioSettings.model_json_schema()
    ):
        raise ValueError("manifest settings schema differs from the packaged child")
