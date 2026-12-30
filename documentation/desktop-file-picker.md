# Desktop File Picker

The virtual desktop has one file and folder picker. `ctx.openFileDialog` and `ctx.saveFileDialog` (Desktop apps), `window.AuraDesktopFileDialogs` and the SDK `dialogs.*` calls all open the same modal. Apps do not build their own choosers: a native `<input type="file">` opts in with one attribute, and a folder step inside an app mounts the picker body with `embed()`.

The picker lists the workspace by default. An app can plug in its own listing (an SSH folder, an SFTP folder) through a *source*. Recent folders, favourites, search, a preview pane, keyboard navigation, drop upload and the theme tokens come with it.

## Files

| File | Responsibility |
|---|---|
| `ui/js/desktop/core/file-dialog-runtime.js` | Public entry points, open/save controller, import and export, `window.AuraDesktopFileDialogs` |
| `ui/js/desktop/core/file-dialog-sources.js` | Workspace and app sources, entry normalising, preferences, favourites, search, upload with progress |
| `ui/js/desktop/core/file-dialog-view.js` | Picker body: sidebar, toolbar, list and grid, keyboard. Used by the dialog and by `embed()` |
| `ui/js/desktop/core/file-dialog-preview.js` | Preview pane: image, audio and video, text excerpt, metadata |
| `ui/js/desktop/core/file-dialog-inputs.js` | `pickFiles`, `pickInto` and the `data-vd-picker` click capture |
| `ui/js/desktop/core/file-conflict-runtime.js` | Remembers a confirmed overwrite and resolves 412 conflicts of writes |
| `ui/css/desktop-file-dialog.css` | Picker styles, bundled into the shell bundle |
| `internal/server/desktop_thumbnail_handlers.go` | `GET /api/desktop/thumbnail` |

The three `file-dialog-*` parts follow `file-dialog-runtime.js` in `desktopMainParts` (`scripts/build-ui-bundles.js`). Each JS file stays under 1100 lines.

## Public API

```js
window.AuraDesktopFileDialogs = {
  open(options), save(options),            // dialogs, resolve to a result object
  importHostFiles(options),                // device files uploaded to the workspace
  exportWorkspaceFile(options),            // download a workspace file
  pickFiles(options),                      // Promise<File[]>, [] when cancelled
  pickInto(input, options),                // Promise<File[]>, sets input.files
  embed(host, options)                     // inline picker body
};
```

- `pickFiles({ title, accept, multiple, initialPath, app, signal, filters })` opens the picker with the workspace and a **This device** entry. A device choice, or files dropped on the picker, return `File` objects without an upload. Workspace choices are read from `/api/desktop/download` into `File` objects.
- `pickInto(input, options)` takes `accept`, `multiple`, `data-vd-picker-title` and `data-vd-picker-path` from the input; the `data-vd-picker` value is the app id. It dispatches bubbling `input` and `change` events. If the browser refuses `input.files`, the files are returned and the input stays unchanged.
- `embed(host, { mode, source, initialPath, recent, compact, readonly, onChange, onActivate, onError })` returns `{ path, selection, target, navigate(path), refresh(), destroy() }`. `mode` is `select-folder`, `open-file`, `open-files` or `save-file`. An embedded picker never uploads. `onChange({ path, selection, target, failed })` runs after every navigation or selection; `target` is the selected folder, or the current folder when none is selected. `failed` is `true` when the last listing failed (also when `onError` returned `true` and the picker shows no error itself); `target` is then `''`. The next successful listing resets it. `onError(err, path)` returning `true` means the app shows the error itself.

## Open and save options

| Option | Meaning |
|---|---|
| `mode` | `open-file` (default), `open-files` (or `multiple: true`), `select-folder`. `save-file` comes from `save` |
| `title`, `filters` | `filters: [{ label, extensions: ['.md'], mimeTypes: ['image/*'] }]`. For open, the first filter is active; "All files" stays available |
| `accept` | Accept string. Derived from `filters` when omitted |
| `initialPath`, `initialFile` | Start folder. `initialFile` starts in its folder (open only) |
| `app` | App id that remembers its last folder. Filled in automatically for `ctx.openFileDialog` and `ctx.saveFileDialog` |
| `remember` | `false` skips the remembered and recent folders |
| `source` | Custom source, see below |
| `signal` | Aborting it closes the dialog with `{ canceled: true }` |
| `defaultName` or `filename`, `defaultExtension` | Save only. The name is pre-filled and its base name preselected |
| `confirmOverwrite` | `false`: no existence check and no question. See "Overwrite questions" |
| `forceExtension` | `true` appends `defaultExtension` unless the name already ends with it (case-insensitive). Without it, `defaultExtension` only fills in a name that has no extension. A suffix counts as an extension only when it is 1-10 letters or digits with at least one letter, so `Meeting 2.5` and `Dr. Smith` get the default extension while `.mp3` and `.7z` do not |
| `content` | Save only, workspace: the dialog writes the string with `PUT /api/desktop/file` (`fileEndpoint` overrides the URL) |
| `readonly` | Read-only picker. Import, new folder, rename and save are disabled; choosing still works |

Results:

- **Open:** `{ canceled, path, paths, file, files }`. `path` and `file` are the first selection. `pickFiles` adds `fileObjects` (`File[]`) and `device: true` for device files.
- **Save:** `{ canceled, path, name, overwrite }`. `overwrite` is true when an existing file was replaced.
- **Folder:** `{ canceled, path, folder: { path, name } }`. `path` is a string; `''` is the workspace root. `folder.name` is the last path segment, empty for the root.
- **Cancel:** `{ canceled: true }`.
- **`importHostFiles`:** `{ canceled, files: [{ name, path, version, size, type }], paths }`. A failed upload gives `{ canceled: true, error }`.
- **`exportWorkspaceFile`:** `{ exported: true, path, url }`.

## Custom sources

```js
{ id, label, icon, rootLabel,
  style: 'relative' | 'absolute',   // 'a/b' or '/a/b'; default relative
  async list(path, { signal }),      // Entry[], or { entries, path } to show another folder
  mkdir: async path => {},           // optional; without it "New folder" is hidden
  home: '/home/me',                  // optional
  places: [{ path, label }],
  recent: [{ path, label }],
  readonly: false }
```

An entry is `{ name, path, type: 'file' | 'directory', size, modified, mime_type, media_kind, disabled, badge: { text, title } }`. Extra fields survive. `disabled` entries are shown dimmed and cannot be selected. `badge` adds a small label to the row (the Code Studio SSH source marks git folders this way).

A custom source gets the filter and the sort, but no recursive search, no thumbnails, no favourites, no rename and no upload.

## Overwrite questions

A save asks at most once:

1. Save looks up the name in the folder, unless `confirmOverwrite: false`. An existing folder of that name blocks the save.
2. An existing file asks "Overwrite file?" through `modalDialog`.
3. A confirmed workspace overwrite is remembered for that exact path for 60 seconds (`rememberDesktopOverwrite`).
4. The write that follows gets a 412 conflict. `resolveDesktopFileConflict` (`file-conflict-runtime.js`) consumes the confirmation once and retries as replace with the server's current version. Without a confirmation it asks replace or save as a copy.

A caller that asks the question itself passes `confirmOverwrite: false`. The picker then neither asks nor remembers. GOG import, Layerling save and Ziro Designer do this.
Zipper also defers the decision to the archive write. It always starts create-only and uses the returned conflict version for an explicit replacement. A path remembered by another window cannot confirm an archive replacement.

## Preferences, favourites and recent folders

- Preferences live in `localStorage['aurago.fileDialog.v1']`: `{ view, sortBy, sortAsc, preview, hidden, recent: [] (at most 5), lastByApp: { [appId]: folder } }`. Every access is in try/catch.
- Favourites are the file manager's `localStorage['aurago.fm.favorites']`. The picker shows only local entries (no `provider` other than `local`, no `mount_id`) and writes back the other entries unchanged.
- A favourite change dispatches the window event `aurago:fm-favorites`. The file manager reloads and redraws; the picker listens to the same event and to `storage`.

## Keyboard

| Keys | Action |
|---|---|
| Arrows, Home, End, PageUp, PageDown | Move the active row (arrows are 2D in grid view; Home, End, one page) |
| Enter | Open a folder; select a file (save: fill the name) |
| Space, Ctrl or Cmd + click | Toggle; Shift + click selects a range (multi) |
| Ctrl or Cmd + A | Select all selectable items (multi) |
| Backspace, Alt + Up | Parent folder |
| Alt + Left, Alt + Right | Back, forward |
| Ctrl or Cmd + L | Path field (Enter navigates, Escape cancels) |
| Ctrl or Cmd + F, `/` | Search (`/` also works from outside the list) |
| F2 | Rename the active item (workspace, not read-only) |
| Letters | Type-ahead to the next matching name |
| Escape | Clears the search first, then cancels |
| Ctrl or Cmd + Enter (folder mode) | Choose the target folder |

Handled keys do not reach the app underneath. Focus returns to the opener when the dialog closes.

## Thumbnails

`GET /api/desktop/thumbnail?path=<workspace path>&size=<64..1024, default 256>` (`GET` and `HEAD`) needs Desktop read permission. The path goes through the same opener as `/api/desktop/preview`.

- **Formats:** JPEG, PNG, GIF (first frame) and WebP. BMP, AVIF, SVG and other types answer 415. The list sends BMP thumbnails anyway, so BMP rows show their icon.
- **Limits:** a file above the Desktop max file size answers 413. The pixel count is read from the header before any decode; above 50 million pixels it answers 413. Undecodable data answers 415 and an unreadable file 400.
- **Output:** the picture fits inside `size` x `size` and is never upscaled. JPEG is EXIF-oriented with `decisions.OrientImage`. The result is JPEG quality 82, or PNG when a scaled pixel is transparent.
- **Concurrency:** at most two decodes at once. Reading and decoding happen inside the slot; a waiting request that is cancelled gets 503.
- **Caching:** an in-memory LRU of 64 MB, keyed by path, size, modification time and file size. The ETag comes from the same key; a matching `If-None-Match` answers 304 before any decode. Responses carry `Cache-Control: private, max-age=86400` and `X-Content-Type-Options: nosniff`.
- **Headers:** `X-Image-Width` and `X-Image-Height` give the original size after orientation, exposed through `Access-Control-Expose-Headers`.
- **Errors:** decode and pixel-limit errors are `no-store` without an ETag. Errors before the picture is read (bad size, path, type, file size) are plain JSON errors without cache headers.

The picker uses size 64 for list rows, 256 for grid tiles and 640 for the preview pane. The `v` parameter is the entry's `modified` value (its size when that is missing), so a changed file gets a new URL.

## SDK bridge for sandboxed apps

Sandboxed apps call `dialogs.openFile`, `saveFile`, `importFiles` and `exportFile`, which reach `dialog:*` messages in `core/sdk-events-bootstrap.js`. Open and export need `files:read` or `filesystem:read`; save and import need `files:write` or `filesystem:write`.

`sdkFileDialogOptions` removes `filesEndpoint`, `fileEndpoint`, `uploadURL`, `uploadEndpoint`, `source`, `app`, `device` and `asFiles`, then sets `app` to the client's app id. An app cannot steer endpoints or borrow another app's remembered folder.

Known gap: `dialog:export-file` passes its payload to `exportWorkspaceFile` unchanged, so `url` and `href` are not filtered.

## Apps that use the picker

- **`embed()`:** Code Studio's SSH folder dialog (`apps/code-studio/workspace-connect-folders.js`, host `[data-wsd-embed]`, source `ssh-<device>`, absolute style). The host is hidden while a host-key or error card shows.
- **Custom source with open or save:** the Bookshelf folder chooser (`apps/bookshelf.js`, `remember: false`) and Quick Connect SFTP copy and move (`apps/quickconnect-launchpad-chat.js`, save mode, absolute SFTP source, `remember: false`). The SFTP navigator aborts `nav.dialogController` on dispose.
- **`pickFiles`:** Code Studio (`apps/code-studio/file-uploads.js`).
- **`data-vd-picker`:** 21 desktop files, for example Writer, Notes, Mailer compose, Video Studio, Synth Studio, Bookshelf, Personal Radio, TubeWatch and the Homepage Studio media input.

## Native file inputs

```html
<input type="file" data-vd-picker="cheater" data-vd-picker-title="Attach" data-vd-picker-path="Documents">
```

A capture click listener on `document` (it reads `event.composedPath()[0]`) prevents the native chooser and calls `pickInto`. It works for `.click()`, labels and visible inputs. `accept` and `multiple` come from the input. Inputs with `capture`, disabled inputs and inputs without the attribute stay native. An input that is never attached to the document does not bubble there: call `pickFiles` and keep the native input as fallback.

`ui/desktop_file_input_picker_test.go` (`TestDesktopNativeFileInputsUseCentralPicker`) scans `ui/js/desktop` (bundles and vendor excluded). Every file with native file inputs needs at least as many opt-ins (`data-vd-picker`, `dataset.vdPicker` or `pickFiles(`) as native inputs, or an entry in `nativeFileInputAllowlist`, which gives a count and a reason.

| Allowlisted file | Why the input stays native |
|---|---|
| `apps/code-studio/workspace-connect-form.js` | SSH key file, read from the device and never from the workspace |
| `apps/quickconnect-launchpad-chat.js` | Certificate and SFTP upload inputs, tied to a remote host |
| `apps/tresor.js` | Vault import reads a device file on purpose |
| `apps/findit-items.js` | Camera capture (`capture=environment`) |
| `file-manager/actions-operations.js` | The file manager's own upload |
| `core/file-dialog-*.js` | The picker's own hidden inputs (import, device choice) |

Do not add a new allowlist entry for a file chooser. Use the picker.

## Theme hooks

- Classes: `vd-file-dialog-backdrop` (the modal `<dialog>`), `vd-file-dialog` (the form), `vd-file-dialog-row` (rows, with `data-path`), `vd-file-dialog-sidebar-item`, `vd-file-dialog-preview`, `vd-file-dialog-list` (`data-view="list|grid"`), `vd-file-dialog-toolbar`. Attributes: `data-file-dialog-mode`, `data-view`, `data-preview`, `data-fd-action`, `data-fd-kind`.
- `ui/css/desktop-file-dialog.css` uses only `--vd-*`, `--ds-*` and `--vd-mat-*` tokens, each with a fallback, so every theme applies. It also covers reduced motion and forced colours.
- Below 680 px the picker becomes a full-screen sheet with a scrolling place row, 44 px rows and no preview pane.

## Tests

- `go test ./ui -run 'DesktopFileDialog|DesktopSDKExposesFileDialogs|DesktopFirstPartyAppsReceiveFileDialogCallbacks|DesktopNativeFileInputsUseCentralPicker' -count=1`
- `go test ./internal/server -run DesktopThumbnail -count=1`
- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopFilePickerBrowser -count=1`: keyboard selection, grid and list, overwrite asked once, `data-vd-picker` input, embed with a custom source
- `npm run build:ui` and `npm run check:ui` after any change under `ui/js/desktop/core/file-dialog-*` or `ui/css/desktop-file-dialog.css`

## As built: details worth knowing

- **Search hits in save mode:** selecting a hit from a subfolder fills the name and saves next to the hit (overwrite check, result path and remembered folder use the hit's folder) while the name is unchanged. The footer shows that folder. Editing the name or navigating returns to the current folder.
- **Refresh:** `refresh()` during a running navigation reloads the pending target instead of aborting it. With an active search it re-runs the subfolder search and drops vanished hits from the selection.
- **SDK:** `dialog:open-file` only opens (`open-file`, `open-files`, `select-folder`; `content`, `confirmOverwrite` and `readonly` are stripped), `dialog:save-file` only saves, and `confirmOverwrite` is stripped on save and import so apps cannot switch the question off.
- **Overwrite memory:** when the dialog's own `content` write fails, the remembered confirmation is forgotten again.
- **Sizes** use the UI language for the decimal separator.
