# Source provenance and releases

This is the canonical public source repository for **Skulk Video Studio** and
the installed capability **`foxlight.video-studio`**. It contains the complete
application and its authoring, validation and release workflows. It is a real
SDK application you can build and modify, not a separately maintained example.

## Initial public import

The application starts from the accepted Studio 0.2.0 source snapshot:

- Source revision: `56bc44864a8e310ce6a4d5d2e41f6f5c4ab883f9`.
- Original source tree: `0d1541ab21b8dc6351e661949f8bf76c593f8b55`.
- SDK 1.0.1, author tools 0.2.0, owner 0.18.1 and native kernel 0.7.0.
- Core compatibility baseline: `0873655451d66ed54a76153b3df5ffa0d55cf30b`
  in [skulk-baseline.json](../skulk-baseline.json).

The public repository has a clean Git history. The initial publication adds
Apache-2.0 licensing metadata, illustrated public setup instructions, source
links and a public-author CI job. It also normalizes two historical qualification CSVs to LF and removes trailing
blank lines from three test/story files, preserving their data and test logic.
It changes no application runtime code,
descriptors, generated schemas, state format or locked dependency pins.
Historical private development records remain separate. If carrying unfinished
work forward, apply reviewed patches onto this history; do not merge or push
branches that carry the old private ancestry.

## Existing signed package

Studio **0.2.0** is already available in
[Foxlight Apps](https://apps.foxlight.ai/capabilities/foxlight.video-studio/).
It requires **Skulk `>=2.0.3,<3`**; the matching Skulk host remains a release
candidate. The source opening does not make a new stable Skulk release.

- Original release/build sequence: `46237571620`.
- Application archive SHA-256:
  `561b0701c82acdc0215c110d07a1b7b34e6e09e2443e03c38e5067e939d42322`.
- Store publication run: `46278921106`.

The issued package passed 30 installed transition phases across macOS arm64,
Linux x86_64 and Linux aarch64 using the pinned real Core and compiled bindings.
The exercise used synthetic model HTTP responses and media; it did not repeat
GPU rendering or qualify Windows capability hosting.

## SDK 1.0.4 and Windows x86_64

The current Store release of Studio 0.2.0 is built from a later private source
revision, carried here as one reviewed patch:

- Source revision: `48d9377c143930ccd1669c7228f9465b752fc0c3`
  (tree `b4159905dae0419defd7f40c060e657aacd82ad7`).
- SDK 1.0.4, author tools 0.2.5, owner 0.18.3 and native kernel 0.7.2, on
  macOS arm64, Linux x86_64, Linux aarch64 and Windows x86_64.
- Core compatibility baseline: `04513728f1e180dcb5a5a0c273ff90d6d7093a34`.
- Release/build sequence: `47606108972`.

The patch adds portable private-file handling for Windows
(`src/foxlight_video_studio/_files.py`), the pins above and the Windows build
and release jobs. Private CI runner routing is not carried over. Skulk 2.5.0
release qualification installed this package from the Store and ran it on
Windows x86_64, Linux and macOS.

These historical source and run identities are provenance records, not public
Git refs in this repository. Obtain the installed package through Apps and the
Store's current verified catalog, rather than constructing an artifact URL from
an old run ID. No issued sequence or signature is replaced by this source import.

## Build and release boundaries

Follow [development.md](development.md) to build the UI and unsigned application
archive using only public packages. No account or fleet lease is required for
that author path. Full contributor checks add the public host runtime and pinned
Core source; live rendering additionally needs compatible mounted hardware.

The repository's CI builds native runtimes and exercises installed transitions.
Unconfigured runs use a disposable qualification key and carry an explicit
`unsigned-for-distribution` marker. Their artifacts are test inputs, not Store
releases. Production signing requires a separately protected environment and
publication review. No production signing credentials are included in this
repository, and the public-source opening does not move or reuse them.

## Licenses

Foxlight-authored application source is licensed under [Apache-2.0](../LICENSE).
The public authoring SDK and tools have their own MIT license. Carried model
materials retain their terms in [NOTICE](../NOTICE), and bundled fonts retain
their SIL Open Font License notices. Model licenses and trademark rights are
separate from the application's source license.
