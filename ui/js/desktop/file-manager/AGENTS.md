# File Manager

## Purpose

Browse and manage desktop workspace files, local folders, cloud storage and the trash. The app id is `files`.

## Ownership

- Files in `ui/js/desktop/file-manager/`, bundled to `file-manager.bundle.js`. Styles in `ui/css/`: `desktop-app-file-manager.css`. The rules that all apps share are in `../apps/AGENTS.md`.
- Related guides: `ui/js/desktop/apps/AGENTS.md`, `internal/desktop/AGENTS.md`.
- `file-manager/` (under `ui/js/desktop/file-manager/`, bundled to
  `file-manager.bundle.js`) - File Manager restore and empty-trash menus follow
  the Trash restore contract below. `advanced-actions.js` owns the properties dialog
  and its refresh checks for the original directory, pane and navigation.
  New-file templates, new-file default
  names, and ZIP/rename success toasts follow the i18n keys in Local
  Contracts. Split view measures each window's usable container width and keeps
  both pane states while showing only the active pane below the two-pane minimum;
  resizing restores the split when it fits. Resize observation is per instance
  and ends on disposal. Keep keyboard focus on a visible control or row when the
  pane layout changes, preserve each pane's scroll position, and keep the same
  tab focused. Preview entry focuses its back control, and returning to files
  focuses the toolbar toggle. Render each list or grid batch with its pane's
  files, selection and provider, even when both panes show the same path.
  Bind persistent controls once and refresh only replaced navigation controls.
  Match metadata refreshes by local provider, path and navigation generation
  for each pane independently, including an inactive local pane beside WebDAV.
  Restore the list offset after the last batch only when the user has not
  scrolled again. Resolve keyboard rename focus from the executed transfer,
  since conflict handling may have changed the destination. After a delayed
  local rename, refresh that directory in every matching view without resetting
  another pane or replacing the search field in use. Only return focus to the
  renamed row if its editor still owns keyboard focus when the listing arrives.
  Distinguish a failed metadata read after a successful rename from a failed
  PATCH. Clear the pending editor in its own pane even after a pane switch.
  Confirm the rename, suggest reloading
  the directory and keep raw response text out of the notice. Do not retry
  the rename or take focus from another window.
  Verify `TestFileManagerWindowAsyncAndRenameBrowser`,
  `TestFileManagerRenameReportsMetadataRefreshFailureBrowser`,
  `TestDesktopCloudStorageReviewBrowser`, `TestFileManagerSplitIncrementalRenderingBrowser`,
  `TestFileManagerResponsiveSplitAndPreviewFocusBrowser`
  and `TestFileManagerSelectionPreviewTabsAndTrashBrowser`.

## Local Contracts

### Texts and formats

- File Manager new-file template labels use `desktop.fm.new_file_kind_*`
  and `desktop.fm.new_file_template_label`. ZIP/rename success toasts use
  `desktop.fm.zip_created`, `desktop.fm.zip_extracted`, and
  `desktop.fm.batch_rename_success`. Preview and Quick Look chrome use
  `desktop.fm.preview_loading`, `desktop.fm.preview_unavailable`,
  `desktop.fm.quick_look_close`, and `desktop.fm.quick_look_error`.   The new-folder
  prompt default uses `desktop.fm.new_folder`. The new-file prompt and
  template filename default use `desktop.new_file_default`. Do not
  hardcode `new-file.txt` there.

### Trash restore contract

- Restore is File Manager only. The desktop trash icon keeps Open, Empty, and
  Properties — never a Restore action (no single target).
- Restore only moves paths under `trash/…` through the batch `/api/desktop/trash`
  operation. Ordinary legacy entries restore to `Desktop/<name>`. Notes under
  `Trash/Notes/<uuid>/<subpath>` restore to `Documents/Notes/<subpath>`.
  No origin is guessed for legacy ordinary entries. Conflicts require the shared
  Replace / Keep copy / Cancel dialog; replacement rechecks the observed version.
- Trash drops from desktop icons and File Manager preflight the entire selection
  server-side before moving the first entry; Notes roots and ancestors are protected.
- Readonly denies restore and empty-trash mutations. Delete inside Trash stays
  a permanent DELETE.
- Shell callbacks `restoreFromTrash` and `emptyTrash` are injected from
  `menus-and-routing.js`. Empty Trash in the File Manager empty-folder menu
  calls that callback; do not reimplement emptying in the File Manager.

## Work Guidance

## Verification

- `go test ./ui/ -run TestDesktopFileManagerTemplateI18n`
- `go test ./ui/ -run TestDesktopFileManagerNewFileDefaultI18n`

## Child DOX Index

None.
