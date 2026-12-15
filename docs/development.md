# Develop and validate Video Studio

There are three different levels of running this repository. Choose the one
that matches what you want to learn.

| Path | Requirements | What it proves |
| --- | --- | --- |
| UI stories and checks | Source checkout, Node 22, npm. | Components and screens render with fixture data; frontend contracts and behavior are tested. |
| Public author build | Node 22, Python 3.13+, uv and anonymous public package access. | A source bundle built without Core, owner or kernel installed. |
| Backend and owner integration | Python 3.13+, uv, pinned public Skulk source and runtime wheels, POSIX local sockets/processes. | Planning/storage rules and the real signing/install/supervision path, against a fake HTTP backend. |
| Live rendering | Installed signed capability, compatible Skulk host, already-ready H3 placement and browser reach; a ready chat card for refinement. | Actual work on your configured hardware. This is separate from the fixture proof. |

For the first path, use [the README quick start](../README.md#try-the-ui-without-a-fleet).

## SDK access and reproducibility

The SDK and generic publisher tools are public under MIT. `pyproject.toml`
and `uv.lock` freeze public package URLs and their content hashes:

- `skulk-capability-sdk`: the authoring interface imported by the child.
- `skulk-capability-tools`: the generic author build and publisher commands.
- The `runtime` dependency group adds separately distributed owner and kernel
  wheels for installation and host-level tests.

No private Git access or repository token is required. The default contributor
environment includes host tooling; the isolated `author` group does not. To
build only the application in a separate environment:

```sh
UV_PROJECT_ENVIRONMENT=.venv-author uv sync --frozen --no-dev --group author
(cd web && npm ci --no-audit --no-fund)
UV_PROJECT_ENVIRONMENT=.venv-author uv run --no-sync python tools/pack_web.py
UV_PROJECT_ENVIRONMENT=.venv-author uv run --no-sync skulk-cap build --output .runtime/author-build
```

Use a separate checkout for this author-build path and the backend test path.
Packing adds generated UI files; the backend tests deliberately exercise an
unpacked source checkout. Start with a fresh checkout for the contributor suite.

For another build, select a fresh `--output` directory; previous build bytes
are immutable and are never overwritten.

This uses the checked-in generated `manifest.json` and packs the actual web
application. It builds an unsigned application archive; installation additionally
needs a complete signed runtime and host authorization. Packing generates the
static files and the `capability.toml` data-file table; keep those build outputs
out of source commits. The public-author CI job runs this same path and checks
that Core, owner and kernel are absent from its environment.

Studio 0.2.0 selects published SDK 1.0.4, author tools 0.2.5, kernel 0.7.2 and the
separately installed owner 0.18.3. Its signed four-platform package is published
in [Apps](https://apps.foxlight.ai/capabilities/foxlight.video-studio/). It requires
Skulk `>=2.0.3,<3`; the coordinated host release remains separate. See
[source provenance](source-provenance.md) for the source and release identities.

The source separation is still useful to learn: the capability's runtime
imports stay within the authoring interface even though this development
checkout also installs host tooling.

`uv.lock` freezes dependency resolution. `skulk-baseline.json` records the
exact Skulk commit used for compatibility checks. A source export of that
commit is needed by one unit test and by the integration/type checks; it is
not a running Skulk node and does not prepare your fleet. The current SDK1
release selects accepted Skulk `dev` commit
`04513728f1e180dcb5a5a0c273ff90d6d7093a34` (2.0.3, networking bindings 0.2.13).
That host refresh changes no Studio descriptors, schemas or state version, and
adds four-platform runtime support (`macos-arm64`, `linux-glibc-x86_64`,
`linux-glibc-aarch64` and `windows-x86_64`). The four-platform installed
qualification passed on this exact input for the issued package; previous receipts keep their
recorded source and package scope. This does not qualify a later Core revision.

Dependency changes require frozen source and protocol integration checks.
The accepted LTX-2.5 Core implementation is merged into `dev`; development
and release packaging use the same unpatched `skulk-baseline.json` commit.
That source pin is separate from GPU qualification and the recorded runtime
compatibility floor.

LTX planning tests project the real pinned Core fixture cards and serialize
real Core task/shard objects. They check HTTP compatibility without importing
Core into the child. UI stories cover distilled, guided dev, editing and
scene prompts; both form and graph consume the same workflow controls.

## Set up the backend

Commands in this guide run from the repository root unless a `cd` says
otherwise. You need Git and uv available on your command search path.

```sh
uv sync --frozen
```

On a **fresh checkout**, materialize the pinned Skulk source:

```sh
git init .runtime/public
git -C .runtime/public remote add origin https://github.com/Foxlight-Foundation/Skulk.git
git -C .runtime/public fetch --depth=1 origin "$(uv run python -c 'import json; print(json.load(open("skulk-baseline.json"))["commit"])')"
uv run python tools/prepare_skulk.py --source .runtime/public --destination .runtime/skulk
```

`prepare_skulk.py` exports the pinned commit from the supplied Git repository;
that checkout's currently checked-out branch is not what decides the export.
If an existing local Skulk repository already contains the commit, you can
use it instead of fetching another copy:

```sh
uv run python tools/prepare_skulk.py --source /absolute/path/to/Skulk --destination .runtime/skulk
```

Choose **one** setup route. The destination must not already exist: the tool
refuses to replace it, preserving possible runtime state. After a pin change,
use a fresh isolated destination or deliberately manage the old export;
do not paste the fresh-checkout commands over existing state.

The integration test also needs a complete wheelhouse for this platform:

```sh
uv run --no-sync capability-wheelhouse --lock uv.lock --spec capability.toml --native-candidate --output .runtime/wheelhouse
```

The explicit candidate option selects the qualified glibc2.34 binary floor and
permits locked prereleases when present. This final cohort uses published stable
packages. The option does not change Studio's protocol-four governed contracts. Wheel
hashes, platform matching and the Core host-version floor remain enforced.

## Run the complete checks

From the root:

```sh
uv run basedpyright
uv run ruff check
uv run ruff format --check
PYTHONPATH=.runtime/skulk/src:src:. uv run pytest -q
PYTHONPATH=.runtime/skulk/src:src:.:tests:integration uv run pytest -q integration
uv run python tools/export_schemas.py
git diff --exit-code -- schemas manifest.json
git diff --check
```

`PYTHONPATH` supplies the isolated pinned core source plus application/test
fixtures. The production child does not use it to import core. Run the
integration suite separately, as shown, so the intended test setup is clear.
The type check is strict and must report zero errors.

Then check the UI with Node 22:

```sh
cd web
node --version
npm exec --no -- node --version
npm ci --no-audit --no-fund
npm run check
npm run build-storybook
```

Backend CI runs these public dependency checks unconditionally. It does not
skip validation when a private repository token is absent. The web job also
needs no SDK credential.

## What the owner integration test does

`integration/test_owner.py` starts a loopback Skulk-shaped HTTP server. It
then generates temporary test signing/trust material, invokes the real
public publisher, stages every signed wheel through Core's `RuntimeInstaller`,
selects the runtime with `RuntimeSelector`, and starts the packaged child through
`RuntimeService` under the real owner. It then drives calls through Skulk's
managed capability adapter. The generation interpreter contains the owner but
cannot import Core; Core remains the host authority.

It checks discovery, plan/readiness replies, duplicate-start reservation,
render progress and media collection, asset import, refinement, surfaces and
clean shutdown. It inspects the archive for source/dependency boundaries.

Its video bytes and model placement are fixtures. It does not download
weights, render on a GPU, connect to your running fleet, enable provider
capacity, or prove that a fresh host has all real-engine prerequisites.
Some runtime/native-binding facts are harness stand-ins; do not copy the
fixture host context as an installation procedure. Update/restart/rollback and
physical-platform qualification are separate from this source integration test.

For examples of application behavior without a real engine, read
`tests/test_video_studio.py`, `test_guides.py`, `test_regions.py`,
`test_history.py`, and `test_speed.py`. Their names describe the invariants
being tested. Existing host-package imports in fixture tests are not the
production child's dependency pattern.

## Installed SDK1 acceptance

The release workflow also runs a separate installed transition job on macOS
arm64, Linux x86_64 and Linux aarch64. It installs the pinned full Core and
requires its real compiled bindings. `integration/acquire_previous.py` obtains
the exact previous Store sequence recorded in `integration/sdk1-baseline.json`,
checks the original publisher signature and every artifact hash, and retains its
actual SDK 0.5.0 and owner 0.9.0 wheels. It does not rebuild the old application
using the candidate SDK.

`integration/sdk1_qualification.py` then stages that package and the actual
verified candidate feed through Core's normal installer, selection and owner
service. It checks the issued application, SDK1 update, same-runtime restart,
explicit rollback and return to the candidate. Both generations write render
history; settings, clips, imported asset bytes and keep marks must survive.
Implicit rollback is refused and the highest selected sequence remains retained.

A second disposable root uses the installed old SDK to write a submission that
was in flight when its process disappeared. That record must stay interrupted
and uncertain through all five phases. Repeating its start must submit no render.
The writer uses the old SDK's identity and journal APIs, not direct SQL or a new
SDK pretending to be old.

Candidate feeds use a separate `qualification` publisher with a disposable key;
the original Store package keeps its original `foxlight` signature. A protected
distribution run uses the configured Store publisher instead. The installer
verifies both; no historical record is re-signed for the test.

These jobs use synthetic HTTP responses and media. They qualify application
storage and the installed host boundary, not GPU rendering quality, physical
fleet installation, Windows capability hosting or a production Store rollout.
The baseline trust snapshot is historical test input, not a replacement for
current Store trust or an operator installation procedure.

## Change a contract

A contract change can alter a descriptor revision and the signed manifest.
That includes changes to Pydantic model docstrings and `Field` descriptions.

1. Change the typed contract and its validators in `contracts.py`.
2. Update planning/adapters and relevant tests so execution matches the contract.
3. Export the schemas and regenerate the frontend types:

   ```sh
   uv run python tools/export_schemas.py
   cd web
   npm run gen:api
   ```

4. Review and commit both `schemas/` and `web/src/api/schema/` with the source
   change; run the complete checks. The schema tests compare generated types
   with their inputs.

Do not edit generated modules by hand or remove a real property named
`title` while stripping JSON Schema metadata titles. `schema.test.ts`
protects this distinction.

For documentation-only teaching notes, prefer module/function documentation
and ordinary comments when you intend the generated contract to stay unchanged.

## Use a live child for UI development

The child must already be running under its owner. Get the reported `studio`
surface URL; it includes a ticket path. From `web/`:

```sh
STUDIO_CHILD_URL='http://127.0.0.1:63077/s/<actual-ticket>/' npm run dev
```

The port and ticket above are placeholders. Open the Vite address it prints
(normally http://localhost:5175). The proxy forwards API, media and notice
requests to the ticket root and supplies the child's origin. See
[web/README.md](../web/README.md#use-a-running-child).

The configured `skulk_api_url` is different: it is the Skulk HTTP API base,
by default `http://127.0.0.1:52415`. It is not the Studio surface URL.

Calling `python -m foxlight_video_studio.child` without an owner-supplied
startup descriptor is not a supported standalone launch. The handshake
requires the owner's manifest, identities, socket and token.

## Understand release tooling

The generic publisher is supplied by the public tools distribution. Installation
and host authorization belong to Core and the separately distributed runtime.
Inspect their actual interfaces before following release instructions:

```sh
uv run capability-build --help
uv run capability-feed --help
```

`capability.toml` is a build specification, not the whole signed release.
`skulk-cap build` creates an unsigned archive. The lower-level signed-runtime
command `capability-build` additionally needs a generated manifest, protected signing
key, publisher identity, new sequence, expiry, state-schema identity,
permissions and output path. A v2 isolated runtime also needs its complete
protected wheelhouse. The walkthrough explains
[which component goes in which artifact](capability-walkthrough.md#packaging-and-trust).

Pack the UI before building a release:

```sh
uv run python tools/pack_web.py
```

This builds `web/dist`, copies generated assets into
`src/foxlight_video_studio/static/`, and generates the `[data_files]` table in
`capability.toml`. Those are release outputs, not source changes to commit.
The checked-in spec omits the generated table. Follow your release staging
procedure to keep generated changes out of a source PR.

Do not select a sequence by copying the integration test's `1`; its trust
root is temporary and independent of published Studio releases. Sequence
12 was the last built in the SDK repository; the bundle identity and
sequence history continue across that split. Never rebuild an already-issued
sequence. An installer treats a different digest for that identity/sequence
as a conflicting release.

Releases for distribution come from CI, not from these commands run by hand.
`.github/workflows/release.yml` packs the web app once and calls the local
`build-runtime.yml` workflow, which builds the release natively for macOS arm64,
Linux x86_64 and Linux aarch64, rebuilds it independently, checks all three
against the lock and that rebuild and signs them and their catalog in one
protected job, and uploads the feed as a workflow artifact. Every pull request
runs it with a throwaway key and retains public verification trust and an
`unsigned-for-distribution` marker beside the feed. Each release's sequence is
the run ID of the run that built it. The protected signer installs only the
public, hash-locked `authoring/requirements.txt` packages and never imports the
application or host implementation. `capability-feed --native-candidate` admits
the frozen SDK1 dependency policy while preserving governed runtime-two contracts.
Publication to the live Store remains a separate gate.

There is no production key, trust root, release feed or ready-to-install
artifact promised by these development commands. Use the qualified release
inputs and installation procedure supplied for your actual deployment.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `uv sync` cannot fetch the SDK | Anonymous access to the exact public package URLs and their locked hashes. The Node-only UI path remains available. |
| `ModuleNotFoundError: skulk` in tests | The pinned export exists and the documented `PYTHONPATH` is applied. Installing a random core version changes the compatibility proof. |
| `storage.setItem is not a function` / invalid `--localstorage-file` in web tests | Compare both Node version commands. npm may be selecting a newer Node runtime even when a shell alias reports Node 22. Use the project's Node 22 toolchain. |
| The child reports no packed app | Run `pack_web.py` before the publisher; an ordinary checkout intentionally has no committed built app. |
| Vite API calls fail or are refused as cross-site | `STUDIO_CHILD_URL` must carry the actual child port and ticket root, not the Skulk API address. |
| Studio opens but readiness is false | Read the reported reason: API availability, catalog presence, engine advertisement and a ready placement are separate facts. Studio does not place models. |
| A plan changed since review | Review again against current facts; do not remove the digest just to make a changed render start. |
| An operation is interrupted/uncertain | Read its submission state and backend reference. An absent acknowledgement is not evidence no job was created. |
| A refinement is interrupted after restart | That task lived in the old child process. A fresh explicit request is different from replaying an uncertain render create. |
| The surface only opens on the host | Check `page_reach`, the advertised address and browser routing. A `link` surface is not proxied by the dashboard. |

Page changes require a real browser pass with screenshots before merge.
Storybook and unit tests complement that check; a successful build alone
cannot show that an interaction is usable.
