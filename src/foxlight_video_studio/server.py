"""The Studio page and its API: the capability's own front door.

The child serves one page and a small JSON API on an ephemeral port under an
unguessable path prefix, and reports that URL as the ``studio`` link
surface; the dashboard opens it in a new tab, and the platform carries the
link as given (no proxying, no rewriting). Where the link can be opened from
is the capability's own choice (``reach.py``): bound on loopback, a browser
on the host; bound on the host's tailnet address as well, any browser on the
tailnet, and no other caller; bound on every interface, any browser on the
fabric, with the host's fabric address named in the link.

The server is the standard library's threaded HTTP server: every request
runs in its own thread, and the ones that need the studio (plans, the two
operation scopes, readiness, the library verbs) are handed to the child's
event loop and awaited there, so the page drives exactly the code the
descriptors drive. Media (finished clips, asset previews) and uploads are
served and taken in the handler thread, off the loop, with the same rules
the library applies everywhere: names are strict, entries are opened
without following links, bodies are bounded, and a response never carries
more than the caller asked for.

What the page may do is what an operator at the host may do: start and
cancel renders and refinements, manage the asset library. Every
state-changing request must come from the page's own origin (the browser's
``Origin`` and ``Sec-Fetch-Site`` headers are checked), and the prefix in
the path is the ticket: a link without it is refused before any route is
looked at.

For capability authors, a ``Surface`` declaration does not implement a web
server or an authentication system. Studio supplies this server and reports
its current link through SDK health messages. Link surfaces are reached
directly by the browser; the dashboard does not proxy an unreachable URL.

The reusable pattern is ``LocalCall`` -> ``Studio.local`` -> the same domain
services used by descriptor dispatch. The authority is intentionally not
the same: the page is a trusted operator entry point, and ``local`` supplies
operation effect authority rather than seeking owner admission per click.
Ticket, origin, body, path and optional peer checks constrain this entry
point; they do not create individual user identities or an OS sandbox.
Choose an appropriate admission model before copying it into a public or
multi-user service.

Handler threads perform blocking media IO. Calls needing async application
work are submitted to the child's event loop with a bounded wait. This
threaded standard-library server is a Studio implementation choice; the SDK
does not require this server or the React frontend.
"""

import asyncio
import http.server
import json
import os
import re
import secrets
import socket
import socketserver
import stat
import threading
from collections.abc import Callable, Coroutine
from pathlib import Path
from typing import Any, Final, final

from pydantic import JsonValue, ValidationError
from skulk_capability_sdk.contracts import Contract

from .assets import AssetLibrary, AssetRefused
from .contracts import MODEL_DISPLAY_NAME, TITLE
from .guides import NOTICE
from .reach import LOOPBACK_ADDRESS
from .refusals import plain_refusal
from .webapp import WebApp

TOKEN_BYTES: Final = 24
MAX_JSON_BODY: Final = 1 << 20
DISPATCH_SECONDS: Final = 25.0
"""How long a page request waits on the loop; longer than any dispatched
call's own budget so the loop's answer, not the thread's patience, decides."""
CHUNK_BYTES: Final = 1 << 18
READ_SECONDS: Final = 30.0
DRAIN_BYTES: Final = 8 << 20
NAME_PATTERN: Final = re.compile(r"^[A-Za-z0-9._-]{1,160}$")
DIGEST_PATTERN: Final = re.compile(r"^[0-9a-f]{64}$")
MEDIA_TYPES: Final[dict[str, str]] = {
    ".json": "application/json",
    ".mp4": "video/mp4",
    ".jpg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".heic": "image/heic",
    ".avif": "image/avif",
    ".wav": "audio/wav",
    ".mp3": "audio/mpeg",
    ".flac": "audio/flac",
    ".ogg": "audio/ogg",
}
SECURITY_HEADERS: Final[tuple[tuple[str, str], ...]] = (
    (
        "Content-Security-Policy",
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
        "img-src 'self' blob:; media-src 'self' blob:; connect-src 'self'; "
        "form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
    ),
    ("X-Content-Type-Options", "nosniff"),
    ("Referrer-Policy", "no-referrer"),
    ("Cache-Control", "no-store"),
    ("X-Frame-Options", "DENY"),
)

WEBAPP_CSP: Final = (
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; "
    "font-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"
)
"""The packed app's policy: its own hashed modules and fonts, nothing external.

Styled-components writes its rules into style elements, hence the inline
allowance for styles; scripts stay same-origin only.
"""

UNPACKED_HTML: Final = (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">'
    f"<title>{TITLE}</title></head><body>"
    f"<h1>{TITLE}</h1>"
    "<p>This build carries no packed app. Run <code>python tools/pack_web.py</code> "
    "before <code>capability-build</code> so the release serves the Studio.</p>"
    f'<p>Powered by {MODEL_DISPLAY_NAME}. <a href="notice">Notice</a></p>'
    "</body></html>"
)
"""What the root answers when no app was packed: the fact, not a lesser page."""

LocalCall = Callable[[str, dict[str, JsonValue]], Coroutine[Any, Any, Contract]]


class Refused(ValueError):
    """A request the page made that the studio declines; the text is safe."""


@final
class StudioServer:
    """The page server for one studio child."""

    def __init__(
        self,
        *,
        local: LocalCall,
        assets: AssetLibrary,
        renders: Path,
        refinements: Path,
        webapp: WebApp,
    ) -> None:
        self.local = local
        self.assets = assets
        self.renders = renders
        self.refinements = refinements
        self.webapp = webapp
        self.token = secrets.token_urlsafe(TOKEN_BYTES)
        self.advertise: str | None = None
        """The host the link names when the server is bound beyond loopback;
        until it is set, such a server has no link to report."""
        self.admit: Callable[[str], bool] = _every_caller
        """Whether a connection from this address may be served at all."""
        self.loop: asyncio.AbstractEventLoop | None = None
        self._servers: list[_Server] = []
        self._threads: list[threading.Thread] = []

    @property
    def url(self) -> str | None:
        """The page's link while the server runs and has a host to name.

        A page served on loopback alone links loopback. Served beyond it, the
        link names the advertised host, and there is none until that is known.
        """
        if not self._servers:
            return None
        port = self._servers[0].server_address[1]
        host = LOOPBACK_ADDRESS
        if any(
            server.server_address[0] != LOOPBACK_ADDRESS for server in self._servers
        ):
            if self.advertise is None:
                return None
            host = self.advertise
        return f"http://{host}:{port}/s/{self.token}/"

    def start(
        self, loop: asyncio.AbstractEventLoop, *, bind: str = LOOPBACK_ADDRESS
    ) -> None:
        """Bind an ephemeral port on ``bind`` and serve in a daemon thread."""
        self.loop = loop
        self._serve(_Server((bind, 0), _Handler, self))

    def listen(self, host: str) -> bool:
        """Also serve on ``host`` at the page's port; false when it cannot bind.

        The address can be missing for a while, Tailscale coming up after
        the child for one, so the caller tries again rather than giving up.
        """
        if not self._servers:
            return False
        port = self._servers[0].server_address[1]
        try:
            server = _Server((host, port), _Handler, self)
        except OSError:
            return False
        self._serve(server)
        return True

    def _serve(self, server: "_Server") -> None:
        thread = threading.Thread(
            target=server.serve_forever,
            kwargs={"poll_interval": 0.5},
            name="video-studio-page",
            daemon=True,
        )
        self._servers.append(server)
        self._threads.append(thread)
        thread.start()

    def stop(self) -> None:
        """Stop serving; in-flight requests finish, new ones are refused."""
        servers, threads = self._servers, self._threads
        self._servers, self._threads = [], []
        for server in servers:
            server.shutdown()
            server.server_close()
        for thread in threads:
            thread.join(timeout=5)


def _every_caller(address: str) -> bool:
    """The default: a page bound on loopback or every interface admits anyone
    who reaches it, and its ticket and origin checks do the rest."""
    return True


class _Server(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False

    def __init__(
        self,
        address: tuple[str, int],
        handler: type[http.server.BaseHTTPRequestHandler],
        studio: StudioServer,
    ) -> None:
        # An IPv6 serve address needs an IPv6 socket; the class default is IPv4.
        if ":" in address[0]:
            self.address_family = socket.AF_INET6
        super().__init__(address, handler)
        self.studio = studio

    def server_bind(self) -> None:
        """Bind without naming the server by a reverse lookup of its address.

        The lookup HTTPServer makes can stall on a tailnet address behind a
        slow resolver, and binding runs on the child's event loop; the page
        never uses the name.
        """
        socketserver.TCPServer.server_bind(self)
        host, port = self.server_address[:2]
        self.server_name = str(host)
        self.server_port = int(port)


def split_range(header: str | None, size: int) -> tuple[int, int] | None:
    """One byte range inside the file, or ``None`` for the whole file."""
    if header is None:
        return None
    match = re.fullmatch(r"bytes=(\d*)-(\d*)", header.strip())
    if match is None or size == 0:
        raise Refused("range")
    first, last = match.group(1), match.group(2)
    if first == "" and last == "":
        raise Refused("range")
    if first == "":
        count = min(int(last), size)
        return size - count, size - 1
    start = int(first)
    end = min(int(last), size - 1) if last else size - 1
    if start > end or start >= size:
        raise Refused("range")
    return start, end


class _Handler(http.server.BaseHTTPRequestHandler):
    """One request; every branch answers exactly once."""

    protocol_version = "HTTP/1.0"
    # A socket that goes quiet mid-request (an upload the browser abandoned)
    # ends the handler instead of holding its thread and temporary forever.
    timeout = READ_SECONDS
    server: _Server  # pyright: ignore[reportIncompatibleVariableOverride]

    def version_string(self) -> str:
        """No software versions in the Server header."""
        return "SkulkVideoStudio"

    def parse_request(self) -> bool:
        """Refuse a caller the page is not served to before any route is read."""
        if not super().parse_request():
            return False
        if not self.server.studio.admit(str(self.client_address[0])):
            self._refuse(403, "open the Studio from a machine on its host's tailnet")
            return False
        return True

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        # Paths carry the ticket; nothing about a request is logged.
        return

    # -- plumbing ----------------------------------------------------------

    def _send(
        self,
        status: int,
        body: bytes,
        content_type: str,
        extra: tuple[tuple[str, str], ...] = (),
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        # A caller's header replaces the fixed one of the same name rather
        # than doubling it: hashed build assets override the page's no-store.
        overridden = {name for name, _ in extra}
        fixed = tuple(
            header for header in SECURITY_HEADERS if header[0] not in overridden
        )
        for name, value in (*fixed, *extra):
            self.send_header(name, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, status: int, payload: object) -> None:
        self._send(
            status,
            json.dumps(payload, separators=(",", ":")).encode(),
            "application/json",
        )

    def _refuse(self, status: int, message: str) -> None:
        self._json(status, {"error": message})

    def _route(self) -> str | None:
        """The path after the ticket prefix, or ``None`` when the ticket is wrong."""
        prefix = f"/s/{self.server.studio.token}"
        path = self.path.split("?", 1)[0].split("#", 1)[0]
        head, sep, rest = path.partition("/s/")
        if head or not sep:
            return None
        token, _slash, remainder = rest.partition("/")
        if not secrets.compare_digest(f"/s/{token}", prefix):
            return None
        return "/" + remainder

    def _same_origin(self) -> bool:
        """State changes come from the page itself, never another site.

        The page's origin is the link's host at the bound port; a browser on
        the host may also have opened it on loopback.
        """
        port = self.server.server_address[1]
        origins = {f"http://{LOOPBACK_ADDRESS}:{port}"}
        advertised = self.server.studio.advertise
        if advertised is not None:
            origins.add(f"http://{advertised}:{port}")
        origin = self.headers.get("Origin")
        if origin is not None and origin not in origins:
            return False
        site = self.headers.get("Sec-Fetch-Site")
        return site in (None, "same-origin", "none")

    def _read_json(self) -> dict[str, JsonValue]:
        length = int(self.headers.get("Content-Length") or 0)
        if length < 0 or length > MAX_JSON_BODY:
            # Drain a modestly oversized body so the browser reads the
            # refusal instead of a reset; past that the connection just ends.
            remaining = length if 0 <= length <= DRAIN_BYTES else 0
            while remaining > 0:
                chunk = self.rfile.read(min(CHUNK_BYTES, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
            raise Refused("the request body is too large")
        raw = self.rfile.read(length) if length else b"{}"
        try:
            loaded: object = json.loads(raw)
        except ValueError as error:
            raise Refused("the request body is not JSON") from error
        if not isinstance(loaded, dict):
            raise Refused("the request body is not an object")
        return {str(key): value for key, value in loaded.items()}  # pyright: ignore[reportUnknownVariableType, reportUnknownArgumentType]

    def _dispatch(self, kind: str, payload: dict[str, JsonValue]) -> Contract:
        loop = self.server.studio.loop
        assert loop is not None
        future = asyncio.run_coroutine_threadsafe(
            self.server.studio.local(kind, payload), loop
        )
        try:
            return future.result(DISPATCH_SECONDS)
        except TimeoutError:
            future.cancel()
            raise Refused("the studio did not answer in time") from None

    def _answer(self, kind: str, payload: dict[str, JsonValue]) -> None:
        try:
            outcome = self._dispatch(kind, payload)
        except ValidationError as error:
            self._refuse(400, plain_refusal(error))
            return
        except Refused as error:
            self._refuse(400, str(error))
            return
        except ValueError as error:
            # Plan, refine, library, and render refusals carry fixed
            # operator-safe text by contract.
            self._refuse(409, str(error)[:256])
            return
        except Exception:  # noqa: BLE001 - the page gets a typed failure, never a trace
            self._refuse(502, "the studio could not complete the request")
            return
        self._send(200, outcome.model_dump_json().encode(), "application/json")

    def _send_file(self, path: Path, content_type: str) -> None:
        """Whole or one-range file body from an entry opened without links."""
        try:
            descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
        except OSError:
            self._refuse(404, "not found")
            return
        try:
            info = os.fstat(descriptor)
            if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid():
                self._refuse(404, "not found")
                return
            try:
                span = split_range(self.headers.get("Range"), info.st_size)
            except Refused:
                self._send(
                    416,
                    b"",
                    "text/plain",
                    (("Content-Range", f"bytes */{info.st_size}"),),
                )
                return
            start, end = span if span is not None else (0, info.st_size - 1)
            length = max(0, end - start + 1)
            self.send_response(206 if span is not None else 200)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(length))
            self.send_header("Accept-Ranges", "bytes")
            if span is not None:
                self.send_header("Content-Range", f"bytes {start}-{end}/{info.st_size}")
            for name, value in SECURITY_HEADERS:
                self.send_header(name, value)
            self.end_headers()
            if self.command == "HEAD":
                return
            os.lseek(descriptor, start, os.SEEK_SET)
            remaining = length
            while remaining > 0:
                chunk = os.read(descriptor, min(CHUNK_BYTES, remaining))
                if not chunk:
                    break
                self.wfile.write(chunk)
                remaining -= len(chunk)
        finally:
            os.close(descriptor)

    # -- verbs -------------------------------------------------------------

    def do_HEAD(self) -> None:  # noqa: N802 - the base class names the verbs
        self.do_GET()

    def do_GET(self) -> None:  # noqa: N802
        route = self._route()
        if route is None:
            self._refuse(404, "not found")
            return
        packed = self.server.studio.webapp.lookup(route)
        if packed is not None:
            body, content_type, cache = packed
            self._send(
                200,
                body,
                content_type,
                (("Content-Security-Policy", WEBAPP_CSP), ("Cache-Control", cache)),
            )
            return
        if route == "/":
            # A packed app answered above; without one the root says so.
            self._send(
                200,
                UNPACKED_HTML.encode(),
                "text/html; charset=utf-8",
                (("Content-Security-Policy", WEBAPP_CSP),),
            )
            return
        if route == "/notice":
            body = (
                f"{TITLE}\n\n{NOTICE}\n\nPowered by {MODEL_DISPLAY_NAME}.\n"
            ).encode()
            self._send(200, body, "text/plain; charset=utf-8")
            return
        if route == "/api/readiness":
            self._answer("readiness", {})
            return
        if route.startswith("/media/renders/"):
            name = route.removeprefix("/media/renders/")
            suffix = Path(name).suffix
            if NAME_PATTERN.match(name) is None or suffix not in MEDIA_TYPES:
                self._refuse(404, "not found")
                return
            self._send_file(self.server.studio.renders / name, MEDIA_TYPES[suffix])
            return
        if route.startswith("/media/assets/"):
            digest = route.removeprefix("/media/assets/")
            if DIGEST_PATTERN.match(digest) is None:
                self._refuse(404, "not found")
                return
            entry = self.server.studio.assets.entry_path(digest)
            if entry is None or entry.suffix not in MEDIA_TYPES:
                self._refuse(404, "not found")
                return
            self._send_file(entry, MEDIA_TYPES[entry.suffix])
            return
        if route.startswith("/api/refinement/"):
            name = route.removeprefix("/api/refinement/")
            if NAME_PATTERN.match(name) is None:
                self._refuse(404, "not found")
                return
            self._send_file(
                self.server.studio.refinements / f"{name}.txt",
                "text/plain; charset=utf-8",
            )
            return
        self._refuse(404, "not found")

    def do_POST(self) -> None:  # noqa: N802
        route = self._route()
        if route is None:
            self._refuse(404, "not found")
            return
        if not self._same_origin():
            self._refuse(403, "cross-site requests are refused")
            return
        kinds = {
            "/api/readiness": "readiness",
            "/api/plan": "plan",
            "/api/render": "render",
            "/api/refine": "refine",
            "/api/assets": "assets",
            "/api/takes": "takes",
        }
        kind = kinds.get(route)
        if kind is None:
            self._refuse(404, "not found")
            return
        try:
            payload = self._read_json()
        except Refused as error:
            self._refuse(400, str(error))
            return
        self._answer(kind, payload)

    def do_PUT(self) -> None:  # noqa: N802
        route = self._route()
        if route is None:
            self._refuse(404, "not found")
            return
        if not self._same_origin():
            self._refuse(403, "cross-site requests are refused")
            return
        if route != "/api/assets/upload":
            self._refuse(404, "not found")
            return
        try:
            length = int(self.headers.get("Content-Length") or -1)
        except ValueError:
            length = -1
        if length < 0:
            self._refuse(411, "an upload declares its length")
            return
        try:
            imported = self.server.studio.assets.import_stream(self.rfile.read, length)
        except AssetRefused as error:
            self._refuse(409, str(error))
            return
        except OSError:
            self._refuse(500, "the upload could not be stored")
            return
        try:
            report = self._dispatch("assets", {"op": "list"})
        except Exception:  # noqa: BLE001 - the import landed; the listing is best effort
            self._json(200, {"imported": imported})
            return
        listing = json.loads(report.model_dump_json())
        listing["imported"] = imported
        self._json(200, listing)
