"""The built Studio web app, packed as data files and served from the bundle.

The app is a Vite build (``web/dist``) copied into ``static/`` at release
time and declared through the capability spec's ``data_files``; at runtime it
is read through ``importlib.resources`` so the same code serves it from a
checkout and from the signed ``bundle.pyz``. Only files the build produced are
served: a request is matched against the packed manifest, never against a
filesystem path, so the token-scoped page cannot be used to read anything
else.

The SDK supplies the surface vocabulary; the application supplies the UI
and resource loader. This loader contains no route to Skulk and no owner
logic. The publisher's data-file mapping determines which built assets enter
the archive; indexing those resources gives the server a fixed file set.

Use this pattern for capability-owned static assets when a filesystem-only
loader would fail inside a zipapp. The React build, MIME allow-list, old
bookmark mount and cache choices are Studio policy. Check the actual packed
artifact: a successful source build is not proof that its UI was included.
"""

from importlib import resources
from importlib.resources.abc import Traversable
from typing import Final

STATIC_PACKAGE: Final = "foxlight_video_studio.static"

MIME_TYPES: Final[dict[str, str]] = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".txt": "text/plain; charset=utf-8",
}

CACHE_HASHED: Final = "public, max-age=31536000, immutable"
"""Vite names built assets by content hash, so they may be cached for good."""

CACHE_PAGE: Final = "no-store"
"""The page itself is looked up on every load so a new release shows at once."""

MOUNT: Final = "/app/"
"""The mount the app was served under while the old page kept the root.

The app is the root now; the mount still answers so a bookmark from before
keeps working, and a request under it is the same file set.
"""


class WebApp:
    """The packed app: its file set, read once, and a lookup by request path."""

    def __init__(self, root: Traversable | None = None) -> None:
        """Index the packed files; an empty index means no app was packed.

        ``root`` names a directory to serve instead of the packed package,
        which is how tests and a development checkout point at a build.
        """
        self._files: dict[str, Traversable] = {}
        if root is None:
            try:
                root = resources.files(STATIC_PACKAGE)
            except (ModuleNotFoundError, TypeError):
                return
        self._index(root, "")

    def _index(self, node: Traversable, prefix: str) -> None:
        for child in node.iterdir():
            name = child.name
            if name.startswith((".", "__")):
                continue
            path = f"{prefix}{name}"
            if child.is_dir():
                self._index(child, path + "/")
            elif "." in name and name.rsplit(".", 1)[1].lower() in {
                suffix.lstrip(".") for suffix in MIME_TYPES
            }:
                self._files[path] = child

    @property
    def available(self) -> bool:
        """Whether a built app is packed; without one the child serves nothing."""
        return "index.html" in self._files

    def lookup(self, route: str) -> tuple[bytes, str, str] | None:
        """Body, content type and cache policy for ``route``, or ``None``.

        The root and the old mount serve the page; a top-level packed file
        or one under ``assets/`` is named exactly beneath either (Vite writes
        relative asset URLs, so the page works from both); nothing else is
        served. Hashed build assets are immutable.
        """
        if route in ("/", MOUNT, MOUNT + "index.html"):
            # The old mount served the page by name too; a bookmark of it lives on.
            path = "index.html"
        elif route.startswith(MOUNT):
            path = route.removeprefix(MOUNT)
        else:
            path = route.removeprefix("/")
        # The page is the root itself; a top-level packed file (the fonts
        # NOTICE) or a hashed asset is named exactly. API routes carry no
        # dot, so a packed name cannot shadow one.
        if path == "index.html" and route not in ("/", MOUNT, MOUNT + "index.html"):
            return None
        if "/" in path and not path.startswith("assets/"):
            return None
        entry = self._files.get(path)
        if entry is None:
            return None
        suffix = "." + path.rsplit(".", 1)[-1].lower()
        cache = CACHE_HASHED if path.startswith("assets/") else CACHE_PAGE
        return entry.read_bytes(), MIME_TYPES[suffix], cache
