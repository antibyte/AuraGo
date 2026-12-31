# Zipper

## Purpose

ZIP archive manager: browse, extract and create archives.

## Ownership

- Files in `ui/js/desktop/apps/`: `zipper.js`. Styles in `ui/css/`: `zipper.css`.

## Local Contracts

- `zipper.js` - Archive browser for ZIP, tar, tar.gz, tar.bz2, tar.xz,
  tar.zst and single-file compression, plus 7-Zip-style and Linux filesystem
  images when the host has a userspace reader. List/create/extract, desktop
  and host file drops, breadcrumb navigation. Creation stays ZIP unless the
  name ends in `.tar`, `.tar.gz`, `.tgz`, `.tar.xz`, `.txz`, `.tar.zst` or
  `.tzst`. Other suffixes, including `.7z` and `.img`, are saved as `.zip`.
  Double-click, Enter, or File → Open preview a member without
  extracting the whole archive. Images, text, audio, and video render in an
  in-app overlay from `GET /api/desktop/archive/entry`. PDF, Markdown, and
  Office files open Viewer with `{ path, archiveEntry, forceNew: true }`; STL
  opens Viewer 3D the same way. Executables and other blocked types stay
  closed. Symlinks in filesystem images stay in the list
  (`zipper.skipped_links`) and are not extracted. Visible strings use
  `zipper.*` in all 16 `ui/lang/desktop/*.json` files. The open-dialog filter
  uses `desktop.file_dialog_zip`. Only show direct children in the current
  directory. Preserve empty folders during ZIP and TAR creation, listing and extraction.
  Count files and folders across the archive, including implicit parent folders.
  Use `desktop.fm.items_one` for one item. Only files contribute to byte totals.
  Use `desktop.fm.empty_folder` inside empty directories and
  `zipper.empty_archive` for an empty archive root. With no archive open, explain the empty
  state once beside the open action. Reserve the toolbar for the path and
  the footer for progress or results. Both extraction commands open the picker and
  continue the requested extraction after its listing loads successfully.
  Cancelling or failing to load leaves the workspace unchanged; stale list
  responses cannot replace a newer archive. `desktopIsArchiveFile`,
  `fileManagerIsArchive` and `isOpenableArchive` share one extension pattern;
  bookshelf formats still win. `ui/img/zipper-logo.webp` is a transparent
  ImageGen logo loaded through the versioned asset helper. Ask about archive replacements
  through the versioned write conflict only. Open the returned copy path and refresh matching
  local File Manager views after packing or extraction. Cancellation keeps the previous status.
  Verify `TestDesktopZipperExtractWithoutArchiveBrowser`. `ui/css/zipper.css`
  centers it behind the independently scrolling archive list, below the header
  and empty message. It dims when entries are visible. Keep the image
  decorative and pointer-transparent.
  Exposes `window.ZipperApp`.

### App theme bridge

- Zipper local `--zipper-*` aliases map to `--vd-mat-*` tokens with `--vd-theme-*` fallbacks; the in-app preview
  overlay uses `--vd-theme-panel-bg`.

### Texts and formats

- Zipper status uses `zipper.selected` and `zipper.compressed_size`.
  Zipper sizes use `desktop.bytes`, `desktop.kib`, `desktop.mib`,
  `desktop.gib`, and `desktop.tib`. The open-dialog filter uses
  `desktop.file_dialog_zip`. Do not hardcode `selected`,
  `compressed`, `ZIP Archives`, or `B`/`KiB`/`MiB` there. Zipper
  `t` stays key-only.

## Work Guidance

## Verification

- `go test ./ui/ -run TestDesktopZipperFilterI18n`

## Child DOX Index

None.
