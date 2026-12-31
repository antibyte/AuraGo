# NASSCAD

## Purpose

Offline browser-based 3D parametric CAD that runs in workspace frames.

## Ownership

- Files in `ui/js/desktop/apps/`: `nasscad*.js`. Styles in `ui/css/`: `desktop-app-nasscad.css`.

## Local Contracts

- The Desktop router passes the built-in NASSCAD app's `metadata.workspace_entry` to `nasscad.js`. Accept only the 4.7.0 versioned entry (original, `-r2`, `-r3` or `-r4`) under `Apps/nasscad/`, falling back to `Apps/nasscad/index.html`. Both use `desktopEmbedURL` and the standard sandboxed frame. Verify `TestDesktopNasscadWorkspaceEntryBrowser` when revising the bundle.
- NASSCAD's version-bound `nasscad-email-frame.js` is also injected into existing workspace frames, without replacing workspace files. Its native download/picker adapters are scoped to one export and restored on completion.

### App theme bridge

- Nasscad shell paints from `--vd-mat-canvas` with `--vd-theme-app-bg` as the fallback; the bundled iframe viewport stays
  `#111318`.

## Work Guidance

## Verification

## Child DOX Index

None.
