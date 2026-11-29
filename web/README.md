# The Studio UI

The UI is a capability-owned application: Skulk opens its declared `studio`
link, and the child serves these built files beside its own HTTP API. The
browser talks to Studio, not directly to Skulk or the owner IPC socket.

For a first look, use the [root README's Storybook quick start](../README.md#try-the-ui-without-a-fleet).
Node 22 is required; the backend SDK is not needed for that path.

## The request path

```text
Component → Zustand store/helper → typed Studio client
                                  → child HTTP route → application service
                                                       → Skulk HTTP API
```

**Zustand** is the state-store library. Components subscribe to the slices
of state they display. Stores and action helpers call the client, so a
component need not know HTTP paths or poll the backend itself.

**Vite** builds/serves the app. **Storybook** runs screens and components with
fixtures. **Vitest** tests behavior. **styled-components** reads the shared
theme and produces the styles. None of these is required by the Capabilities
SDK; they are this application's frontend choices.

| Read first | What it does |
| --- | --- |
| [`src/main.tsx`](src/main.tsx) | Creates the client from the page's ticket URL, supplies the theme and mounts the app. |
| [`src/api/client.ts`](src/api/client.ts) | Speaks child routes, reports typed refusals, and builds media URLs. |
| [`src/api/schema/`](src/api/schema/) | Generated TypeScript contracts from the repository's JSON schemas. |
| [`src/app/boot.ts`](src/app/boot.ts) | Starts listings/polling and readiness refresh, and stops them on unmount. |
| [`src/state/operations.ts`](src/state/operations.ts) | Shared render/refine operation-store factory, hydration cache and bounded listing depth. |
| [`src/state/composer.ts`](src/state/composer.ts) | Draft shot, revision tracking, reviewed plan, persistence and launch. |
| [`src/state/launch.ts`](src/state/launch.ts) | New takes, seed sweeps, reruns and cancellation. |
| [`src/graph/`](src/graph/) | Derives a graph from the same shot/operation state the simple form uses. |
| [`src/screens/`](src/screens/), [`src/components/`](src/components/) | Screens composed from tested/storied components. |

The generated TypeScript types are compile-time contracts. The client checks
HTTP errors and basic object shape; it does not run full JSON Schema validation
on every reply. The child validates and generates its own responses. For a
client of an unrelated or untrusted service, choose an explicit runtime
validation strategy rather than treating a TypeScript cast as validation.

## The ticket is part of the base URL

A running child reports a URL shaped like
`http://<host>:<port>/s/<ticket>/`. `ticketRoot(location.href)` keeps that
root for **every** API/media request. It also accepts bookmarks from the old
`app/` mount. Vite assets use relative URLs so the build works at the ticket
root inside the signed archive.

Do not replace that base with the origin or the Skulk API URL. The ticket is
part of the child's operator access boundary. It is not a general-purpose
account/login system; see the [authority explanation](../docs/capability-walkthrough.md#authority-differs-between-the-two-entry-points).

## Use a running child

Start with an already-running child under its owner and copy its `studio`
surface URL. From this directory:

```sh
STUDIO_CHILD_URL='http://127.0.0.1:63077/s/<actual-ticket>/' npm run dev
```

Replace the example port and ticket. The Vite server normally listens on
port 5175. Its proxy forwards `/api`, `/media`, and `/notice` to the child
and sets the origin the child expects. `npm run dev` alone does not start
Skulk, a model, the owner or a capability child.

Browser upload uses `PUT /api/assets/upload`, separate from the typed
`video.assets` descriptor verbs. Both reach the same asset library, but there
is no `op: "upload"` SDK action. The descriptor's `import` reads a path on
the capability host; a browser file is uploaded as request bytes.

## Why a reviewed plan is temporary

Every draft edit changes its revision and clears the reviewed plan. An
async review only lands if it still belongs to that revision. The chosen
seed is copied back from the plan, and start carries the plan digest.
The draft survives reload; the reviewed plan deliberately does not.

A sweep creates new operation IDs with consecutive seeds. Later members
are planned again and checked for the same plan shape so a moved fleet
does not silently mix models, hosts or engine settings. The graph and simple
form invoke the same actions; the graph is a structured shot editor, not an
independent unrestricted ComfyUI workflow document.

## Component conventions

Each component folder holds `Name.tsx`, `Name.types.ts`, `Name.stories.tsx`,
`Name.test.tsx`, and `index.ts`; `convention.test.ts` enforces that shape.
State is one store per concern, with sibling types/tests. Components read
stores through selectors and never fetch.

Use styled-components and [`src/theme/theme.ts`](src/theme/theme.ts), whose
values are checked against the design token files. Continuous offsets or
percentages go through `.attrs`, not JSX `style` props. Fonts are self-hosted;
the packed page's content policy permits its own assets.

These conventions make the showcase consistent. A capability you author can
choose another UI framework or expose no UI at all.

## Verify and package

```sh
npm run check
npm run build-storybook
```

After a backend contract change, export schemas from the repository root,
then run `npm run gen:api` here. Commit both schemas and generated API types.

For a release, [`tools/pack_web.py`](../tools/pack_web.py) builds and copies
`dist` into the Python package and generates the spec's data-file mapping.
The build outputs are not committed. A page change also needs a real browser
interaction pass with screenshots before merge.
