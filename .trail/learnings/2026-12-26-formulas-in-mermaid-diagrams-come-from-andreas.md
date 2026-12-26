---
title: Formulas in Mermaid diagrams come from the math plugin in a file that loads only when needed
author: Andreas
date: 2026-12-26
branch: claude/loving-franklin-ac476b
cost: { minutes: 33, tokens: 275421 }
id: l-36924872
scope: repo
status: active
src: agent
touches:
  - scripts/build-browser-vendor.js
  - ui/js/vendor/mermaid.min.js
---

## Decided
Formulas in diagram labels stay on Mermaid 13 and use its optional math plugin. The formula engine (MathJax, 1.9 MB) is a file of its own that the browser fetches only for a diagram with a formula, so every other diagram stays as small as before. The Mermaid file registers the plugin itself, so chat, Desktop and Notes need no extra call.

In the code: `mermaidMathEngine` and the two `mermaid` lines in `scripts/build-browser-vendor.js`; outputs `ui/js/vendor/mermaid.min.js` and `ui/js/vendor/mermaid-math.min.js`; check `TestBrowserVendorESModules`.

## Tried and ruled out
- Going back to Mermaid 12.4.1: twice the download for every diagram, it brings back KaTeX and elkjs (EPL-2.0), and it is the last 12.x release.
- One file with everything: 0.7 MB more (gzip) for every diagram, although few contain a formula.
- Copying the plugin's engine file unchanged: it looks self-contained but imports two small helpers from Mermaid's core, and the browser fails with "Failed to resolve module specifier". It has to be bundled.
- Searching the rendered picture for the word `katex` as proof: the engine draws plain paths. Check the `role="math"` group, its label text and visible glyph paths instead.

## Watch out
- The math plugin must have exactly Mermaid's version. Raise both together.
- `npm install` of one package with npm 11.6 also rewrote unrelated `peer` and `dev` flags in the lock file. Keep only the needed entry and check it with `npm ci --dry-run` in two npm versions.
- Mermaid 13 names its bundled third-party texts `THIRD_PARTY_NOTICES`; the licence collector has to match that name.
