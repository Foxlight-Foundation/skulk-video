"""Where the Studio page can be opened from: the address its link names.

The child serves its page itself. Bound on loopback, only a browser on the
host can open it; bound on every interface, the link the dashboard carries
must name an address every browser on the fabric can route to. Skulk already
knows the host's interfaces (``/state.nodeNetwork``), so the page picks from
those: the tailnet address first (the fabric's own overlay reaches it from
anywhere the dashboard is opened), then a private LAN address, and nothing
when the host has neither. The choice is a pure function of the address list
so it can be tested without a network.

This module supplies the fallback address choice when the SDK startup
record has no ``serve_host``. With a supplied host address, ``Studio.start``
uses SDK serving helpers and binds loopback plus that tailnet address instead.
Without one it binds all interfaces and advertises a selected fabric address;
that fallback has different peer policy. Address selection alone does not
admit users or authenticate a browser.

The constants are Studio configuration vocabulary, not SDK-wide serving
requirements. ``loopback`` is useful for local development and the isolated
owner test; a different application must decide its own reachable surface
and authentication model.
"""

import ipaddress
from collections.abc import Iterable
from typing import Final

LOOPBACK: Final = "loopback"
"""Serve on 127.0.0.1 only: a browser on the host, or the operator's tunnel."""

FABRIC: Final = "fabric"
"""Serve on every interface and link the host's fabric address."""

LOOPBACK_ADDRESS: Final = "127.0.0.1"
ALL_INTERFACES: Final = "0.0.0.0"

_TAILNET: Final = ipaddress.ip_network("100.64.0.0/10")
_LAN: Final = (
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("192.168.0.0/16"),
)
_CONTAINER: Final = ipaddress.ip_network("172.16.0.0/12")


def choose_advertised(addresses: Iterable[str]) -> str | None:
    """The address to name in the page's link, or ``None`` when none will do.

    IPv4 only: an IPv6 literal needs brackets and often a zone, and the
    fabric's hosts carry IPv4 on the interfaces that matter. Loopback and
    link-local addresses are never advertised. The 172.16/12 block ranks last
    because container bridges live there beside real LANs; a public address
    is not the fabric and is never chosen.
    """
    tailnet: str | None = None
    lan: str | None = None
    container: str | None = None
    for text in addresses:
        try:
            address = ipaddress.ip_address(text)
        except ValueError:
            continue
        if address.version != 4 or address.is_loopback or address.is_link_local:
            continue
        if address in _TAILNET:
            tailnet = tailnet or text
        elif any(address in block for block in _LAN):
            lan = lan or text
        elif address in _CONTAINER:
            container = container or text
    return tailnet or lan or container
