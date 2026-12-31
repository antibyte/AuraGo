# Editor

## Purpose

Edit workspace text files in a plain window with the shared file, edit, agent and help menus.

## Ownership

- Files in `ui/js/desktop/apps/`: `editor-filemenu.js`. Styles in `ui/css/`: `desktop-app-office.css`.

## Local Contracts

- `editor-filemenu.js` implements `renderFiles`, file management helpers and the inline text
  editor with window menus (file, edit, agent, help). Fallback file-list
  empty-state load failures use `desktop.load_failed`. Bundled in the
  main shell bundle (`desktopMainParts` in `build-ui-bundles.js`) because
  it is referenced directly by the desktop foundation runtime.
  Failed text-file loads retain Retry/New/Open and block editing/saving the
  unloaded document. A 404 starts an empty buffer only for explicit creation;
  restored/opened files keep load intent through both shell entry points.
  Clear their persisted path only on confirmed 404s, retaining temporary failures
  for Retry. Verify `TestDesktopFileLoadRecoveryBrowser`.
  The native text editor keeps its active path visible and uses the translated
  app name plus path as the textarea's accessible name. New and Save As stay
  available in the file menu and toolbar after loading; Save As honors the picker
  overwrite decision and writes with the target file's version or create-only
  precondition. New, Open and close must preserve the dirty guard and refuse a
  replacement while a save or Save As picker is in flight. Verify the same browser
  test for source preservation, conflict rejection, cancel/save choices, late
  save completion and returning focus to the Save As button after cancellation.
  Keep focus if it moved elsewhere while the picker was open.

### Texts and formats

- Editor fallback file-list empty-state load failures reuse
  `desktop.load_failed`. Do not dump raw `err.message` there.

## Work Guidance

## Verification

## Child DOX Index

None.
