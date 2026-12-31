# Viewer and 3D Viewer

## Purpose

Read-only viewer for documents, spreadsheets, PDFs, Markdown and images, and the STL viewer `viewer-3d`.

## Ownership

- Files in `ui/js/desktop/apps/`: `viewer.js`, `viewer-3d.js`. Styles in `ui/css/`: `desktop-app-viewer.css`, `stl-viewer.css`.
- OpenSCAD (`../openscad/AGENTS.md`) shares `stl-viewer.css`.

## Local Contracts

- `viewer.js` / `viewer-3d.js` - Viewer and STL viewer accept optional
  `archiveEntry` with the zip `path` and `forceNew: true`. Archive members
  load from `/api/desktop/viewer/content?path=&entry=` or
  `/api/desktop/archive/entry`; Viewer hides Edit for archive members.
  Missing markdown-it shows `viewer.error` only. Viewer 3D missing
  STLLoader throws and maps `viewer.error`. Missing print-frame
  errors throw `desktop.print_failed`; the print catch still
  prefixes `viewer.error`. The Viewer window also opens browser-renderable
  stills (`png`, `jpg`, `jpeg`, `gif`, `webp`, `bmp`, `svg`, `ico`, `avif`)
  with zoom/rotate/flip/copy/download/print and an Edit in Pixel action; the
  desktop, Files and media previews route those images to the Viewer window
  (tiff/tif/ora stay in Pixel, videos stay in the Gallery lightbox).
  The image type reads its path from `currentPath` (the window's own path) for
  the inline download URL and for the Edit in Pixel action; the file name in
  the toolbar is `data-viewer-title` and carries the pixel size after load.
  Verify `TestDesktopViewerImagePathContract` and
  `TestDesktopViewerImageBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`).

### Texts and formats

- Viewer missing-markdown-it errors show `viewer.error` only. Do
  not hardcode English `markdown-it not loaded` there.
- Viewer 3D missing-STLLoader errors throw and map to
  `viewer.error`. Map the English sentinel
  `Three.js STLLoader is unavailable`. Other init failures may
  still use `viewer.error` plus `err.message`.

## Work Guidance

## Verification

## Child DOX Index

None.
