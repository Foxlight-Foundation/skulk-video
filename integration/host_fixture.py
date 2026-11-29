"""The real Skulk host contract, wired to refuse every external interaction.

The SDK repository carries this inside its bridge lifespan test. A capability
that lives in its own repository needs its own copy of the fixture rather than
an import into another project's test tree, so this is that copy, reduced to
what the owner integration actually uses.
"""

from collections.abc import AsyncIterator

from skulk.extensions import (
    CapabilityDescriptor,
    CapabilityResult,
    CapabilityStreamFrame,
    CapabilityStreamSession,
    ExtensionContext,
    call_failure,
)
from skulk.shared.types.common import ModelId, NodeId


async def embed(
    texts: list[str], model_id: ModelId | None = None
) -> list[list[float]] | None:
    """No model is involved in capability integration."""
    return None


async def describe(node_id: NodeId) -> tuple[CapabilityDescriptor, ...]:
    """No remote peer is involved in this process fixture."""
    return ()


async def call(
    node_id: NodeId,
    capability_id: str,
    version: str,
    descriptor_revision: str,
    payload: dict[str, object],
    *,
    timeout_seconds: float | None = None,
) -> CapabilityResult:
    """Refuse remote traffic in the ownership fixture."""
    return call_failure("fixture", "unreachable", "no remote peer")


async def frames() -> AsyncIterator[CapabilityStreamFrame]:
    """Yield no media in the unary-only capability fixture."""
    if False:
        yield CapabilityStreamFrame(call_id="fixture", sequence=1, kind="completed")


async def stream(
    node_id: NodeId,
    capability_id: str,
    version: str,
    descriptor_revision: str,
    payload: dict[str, object],
    *,
    timeout_seconds: float | None = None,
) -> CapabilityStreamSession:
    """Refuse unused media calls."""
    return CapabilityStreamSession(
        open_result=call_failure("fixture", "unreachable", "no remote peer"),
        frames=frames(),
    )


def context(tags: set[str]) -> ExtensionContext:
    """Use the real immutable host contract with no external network access."""
    return ExtensionContext(
        node_id=NodeId("capability-host"),
        skulk_version="2.0.3",
        embed_texts=embed,
        read_cluster=lambda: (),
        advertise_capability=lambda capability: tags.add(capability),
        withdraw_capability=lambda capability: tags.discard(capability),
        describe_node=describe,
        call_capability=call,
        stream_capability=stream,
    )
