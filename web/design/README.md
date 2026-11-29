# Design source

The Studio's visual system is the Claude Design project "Skulk Studio Night
System" (project `a7d75963-55a9-4fd1-8e28-cf641fab8980`). The token files
under `tokens/` are copied from it verbatim (2026-09-18) and are the source
of truth: `src/theme/theme.ts` is derived from them and
`src/theme/theme.test.ts` fails when the two disagree. When the design
project changes, copy the token files again and let the test say what moved.

The brand mark is `skulk-logo.svg`, copied from Skulk's own
`website/static/img/skulk-logo.svg` (2026-09-20). `src/components/SkulkMark`
carries its four paths inline so the mark takes the theme's colour; the file
here is the source to copy from again if the mark changes.

Fonts: Instrument Sans and JetBrains Mono, both SIL Open Font License,
self-hosted from the `@fontsource` packages so the page loads nothing from
the network (the design project loads them from Google Fonts).
