# Ziro Designer

## Purpose

Open workspace files in the Ziro Designer Store app.

## Ownership

- Files in `ui/js/desktop/apps/`: `ziro-*.js`.
- Related guides: `internal/desktopstore/ziro_designer_assets/AGENTS.md`, `internal/desktopstore/AGENTS.md`.

## Local Contracts

- `ziro-designer.js` owns the `store_ui=ziro-designer` wrapper; `ziro-files.js`
  owns bounded Shared project reads and conditional binary uploads. Load them
  through the Store renderer, including its stylesheet. Only the parent owns
  API credentials, file versions, dialogs and Shared paths. Bind a MessageChannel
  to the exact Store iframe, origin and random document challenge, and revoke
  it on navigation/disposal. Keep version/draft state per window and preserve
  partial-save progress; a cancelled recovery must retain the original draft.
  Once bound to a project, New/Open launch a separate Desktop window to isolate
  pending editor callbacks; Save As retains the current editor's file set.
  Keep the iframe's minimum width at zero so narrow windows size its viewport to
  the available content area; the editor's own horizontal overflow remains
  scrollable inside the frame.
  Snapshot every mounted editor before explicit Save/Ctrl+S and before closing.
  Match dirty state to the snapshot generation so an older acknowledgement
  cannot hide later edits. The upstream image adapter owns strict serialization,
  binary/new-file preservation and local drafts. Read `documentation/ziro-designer.md`.
  Verify `node scripts/test-ziro.mjs`, `node scripts/test-ziro-bridge.mjs` and
  `node scripts/test-ziro-browser.mjs` against the built local image.

## Work Guidance

## Verification

## Child DOX Index

None.
