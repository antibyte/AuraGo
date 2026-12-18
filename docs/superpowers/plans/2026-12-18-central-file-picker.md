# Central file picker: design and implementation plan (2026-12-18)

Approved by the user on 2026-12-18 ("Ja, alles umsetzen"): new dialog plus app groups 1-3.

**Goal:** one top-tier file/folder picker for the whole virtual desktop; every app that has its own chooser uses it.

**Architecture:** the existing runtime (`ui/js/desktop/core/file-dialog-runtime.js`) stays the public entry and is split
into focused parts in the same bundle closure. Pluggable *sources* supply listings (workspace, app-supplied such as
SFTP / SSH / book sources). Native file inputs opt in with one attribute (`data-vd-picker`).

**Hard compatibility rules (impact analysis rates `showDesktopFileDialog` and `mountDesktopDialog` CRITICAL):**
- `openDesktopFileDialog`, `saveDesktopFileDialog`, `importHostFiles`, `exportWorkspaceFile`, `mountDesktopDialog` and
  `window.AuraDesktopFileDialogs.{open,save,importHostFiles,exportWorkspaceFile}` keep names, options and result shapes.
- All existing classes (`vd-file-dialog*`) and `data-file-dialog-*` / `data-path` hooks stay; new ones are added.
- Existing tests must pass unchanged unless a test lists file names that moved.

## Files

| File | Responsibility |
|---|---|
| `ui/js/desktop/core/file-dialog-runtime.js` | path/filter helpers, public API, open/save controller, import/export |
| `ui/js/desktop/core/file-dialog-sources.js` | workspace source, normalising app sources, recursive search, upload with progress, prefs (localStorage) |
| `ui/js/desktop/core/file-dialog-view.js` | picker body: sidebar, toolbar, list/grid, preview pane, keyboard; used by dialog and embed |
| `ui/js/desktop/core/file-dialog-inputs.js` | `pickFiles`, `pickInto`, document click interception for `data-vd-picker` |
| `ui/css/desktop-file-dialog.css` | the block moved out of `desktop-modals.css` plus new styles; same cascade position in the shell bundle |
| `internal/server/desktop_thumbnail_handlers.go` | `GET /api/desktop/thumbnail` |

Each JS file stays below 1100 lines. New parts go right after `file-dialog-runtime.js` in `desktopMainParts`.

## Public contract (tasks C-E rely on exactly this)

```js
window.AuraDesktopFileDialogs = {
  open(options), save(options), importHostFiles(options), exportWorkspaceFile(options), // unchanged
  pickFiles(options),        // Promise<File[]>; [] when cancelled
  pickInto(input, options),  // Promise<File[]>; sets input.files and dispatches bubbling 'input' and 'change'
  embed(host, options)       // inline picker body, see below
}
```

**New options of open/save** (all optional): `app` (id for the remembered folder; filled in automatically for
`ctx.openFileDialog/saveFileDialog`), `source` (below), `remember: false`.
Open result unchanged. Save result gains `overwrite: boolean`.

**`pickFiles({title, accept, multiple, initialPath, app, signal, filters})`**: opens the picker with the workspace AND a
prominent "This device" entry. Device choice or files dropped on the picker return those `File` objects directly (no
upload to the workspace). Chosen workspace files are read from `/api/desktop/download?path=` into `File` objects.

**`<input type="file" data-vd-picker="appid" data-vd-picker-title="..." data-vd-picker-path="Pictures">`**: a capture
click listener on `document` (uses `event.composedPath()[0]`) prevents the native chooser and calls `pickInto`. It works
for `.click()`, labels and visible inputs. `accept` and `multiple` come from the input. `capture` inputs, disabled inputs
and inputs without the attribute stay native. Without the runtime (test fixtures) the native chooser is the fallback.
Inputs that are never attached to the document do not bubble there: use `pickFiles` with a native fallback.

**Source** (for `open`, `save`, `embed`):

```js
{ id, label, icon, rootLabel,
  style: 'relative' | 'absolute',       // 'a/b' or '/a/b'; default relative
  async list(path, { signal }),          // Entry[] or { entries, path }
  mkdir: async path => {},               // optional; without it "New folder" is hidden
  home: '/home/me',                      // optional
  places: [{ path, label }], recent: [{ path, label }], readonly: false }
// Entry: { name, path, type: 'file' | 'directory', size, modified, mime_type, media_kind, disabled }
```

With a custom source: no recursive search (filter only), no thumbnails, favourites, rename or upload.

**`embed(host, {mode, source, initialPath, recent, onChange, onActivate, onError, compact})`** returns
`{ path, selection, target, navigate(path), refresh(), destroy() }`. `onChange({path, selection, target})` after every
navigation or selection; `target` is the selected folder or the current one. `onError(err, path)` returning `true` means
the app shows the error itself.

## Behaviour

- **Mounting:** the overlay becomes `<dialog class="vd-file-dialog-backdrop">` opened with `showModal()`, so it is above
  native app dialogs and fullscreen. The inner `<form class="vd-file-dialog" role="dialog" aria-modal>` stays.
  `mountDesktopDialog` mounts into an open `dialog.vd-file-dialog-backdrop` first, then fullscreen element, then body,
  so confirm/conflict modals show above the picker. Native `cancel` is prevented and routed through our cancel, which does
  nothing while saving. A document-level Escape (existing test) keeps working. Focus returns to the opener.
- **Toolbar:** back, forward, up, breadcrumbs that turn into a path field (click the empty area or Ctrl+L), search,
  new folder, sort menu (name, date, size, type; asc/desc), grid/list, preview toggle, favourite star, hidden files.
- **Sidebar:** Recent folders (max 5), Favourites, Places (current roots with icons), Sources / This device.
- **Favourites:** the file manager's `localStorage['aurago.fm.favorites']`. Entries are strings or storage objects; show
  only local ones, preserve the others untouched. After a change dispatch `window` event `aurago:fm-favorites`; the file
  manager listens, reloads and re-renders.
- **Prefs:** `localStorage['aurago.fileDialog.v1'] = {view, sortBy, sortAsc, preview, hidden, recent:[], lastByApp:{}}`,
  every access in try/catch.
- **Start folder:** open: `initialFile` folder, remembered folder of the app, `initialPath`, `Documents`. Save: explicit
  `initialPath`, remembered, `Documents`. A missing remembered folder falls back to `initialPath`. Missing `initialPath`:
  open goes to the nearest existing parent; save shows an empty folder with the "created when you save" hint.
- **Filters:** the first app filter is active by default for open; "All files" stays available.
- **List:** columns name, modified, type, size (from `size` bytes; the old `size_human` never existed). Rows stay
  `button.vd-file-dialog-row[data-path]`; the list gets `data-view="list|grid"`. Render in chunks of 300 with a sentinel.
  Loading skeleton, empty state, error state with Retry. A stale response never replaces a newer folder.
- **Thumbnails:** `<img loading="lazy" decoding="async" src="/api/desktop/thumbnail?path=&size=256&v=<modified>">` for
  png, jpeg, gif, webp, bmp; icon on error.
- **Preview pane:** image (size 640) with dimensions, audio/video via `/api/desktop/download?path=&inline=1` with
  `preload="metadata"`, text up to 256 KB via `textContent` (first 4000 characters), otherwise icon and metadata.
- **Search:** filters the folder at once; after 300 ms `GET /api/desktop/search?query=&path=&limit=100` adds results from
  subfolders with their parent path. Aborted on change.
- **Selection:** click, Ctrl/Cmd, Shift range, Ctrl+A (multi). Touch: a tap toggles in multi mode. In folder mode files are
  shown dimmed and cannot be selected.
- **Keyboard:** roving tabindex, arrows (2D in grid), Home/End/PageUp/PageDown, Enter opens, Backspace or Alt+Up up,
  Alt+Left/Right history, type-ahead, F2 rename, Ctrl+L path, Ctrl+F or `/` search, Escape clears the search first and then
  cancels. Handled keys do not reach the app underneath.
- **Save:** live name check (empty, `/`, `\`, control characters, `.`/`..`), default extension, existing folder of that name
  blocks, existing file asks to overwrite (the never-called `confirmOverwrite` is finally used). The base name without
  extension is preselected.
- **No double question:** a confirmed overwrite is remembered once for that exact path (60 s).
  `resolveDesktopFileConflict` consumes it and continues as `replace` with the server's current version. Save callers that
  already ask themselves pass `confirmOverwrite: false`.
- **Upload:** Import button and drag and drop with progress (XHR); a 412 goes through `resolveDesktopFileConflict`.
- **Rename:** `PATCH /api/desktop/file {old_path,new_path}`. **New folder:** `POST /api/desktop/directory`.
- **Read-only desktop:** no import, new folder, rename or save. Choosing files still works.
- **SDK bridge:** sandboxed apps must not steer endpoints: strip `filesEndpoint`, `fileEndpoint`, `uploadURL`,
  `uploadEndpoint`, `source`, `app` from `dialog:*` payloads and set `app` to the client's app id.
- **Mobile (max-width 680px):** full-screen sheet, places as a scrolling chip row, 44 px rows, no side preview pane.
- **Accessibility:** listbox/option with `aria-selected`, `aria-multiselectable`, live region for counts and errors, visible
  focus, reduced motion, forced colours, text size 125/150 %.
- **Theming:** only existing `--vd-*` / `--ds-*` / `--vd-mat-*` tokens with fallbacks, so all themes apply. Existing
  per-theme rules keep matching.

## Thumbnail endpoint

`GET /api/desktop/thumbnail?path=<workspace path>&size=<64..1024, default 256>`; `requireDesktopPermission(..., desktopScopeRead)`
and `svc.OpenPreviewFile` like the preview handler. 415 for types Go cannot decode (svg, avif). Check `image.DecodeConfig`
first and refuse more than 50 megapixels with 413. Fit inside size x size, never upscale, apply EXIF orientation (reuse a
helper if the repo has one). PNG when the source has alpha, otherwise JPEG quality 82. At most 2 decodes at once, waiting
respects the request context. In-memory LRU (max 64 MB) keyed by path, size, mtime, file size. ETag from the same key, 304
before decoding, `Cache-Control: private, max-age=86400`, `X-Content-Type-Options: nosniff`.

## i18n

Keys `desktop.file_dialog_<suffix>` in all 16 `ui/lang/desktop/*.json`; placeholders `{{name}}`, `{{count}}`, `{{percent}}`
stay untranslated. Existing 27 keys stay.

| suffix | en | de |
|---|---|---|
| back | Back | Zurück |
| forward | Forward | Vorwärts |
| up | Parent folder | Übergeordneter Ordner |
| path_label | Folder path | Ordnerpfad |
| new_folder | New folder | Neuer Ordner |
| new_folder_name | Folder name | Ordnername |
| rename | Rename | Umbenennen |
| view_grid | Grid view | Kachelansicht |
| view_list | List view | Listenansicht |
| sort | Sort | Sortieren |
| sort_name | Name | Name |
| sort_date | Date modified | Änderungsdatum |
| sort_size | Size | Größe |
| sort_type | Type | Typ |
| sort_asc | Ascending | Aufsteigend |
| sort_desc | Descending | Absteigend |
| preview | Preview | Vorschau |
| no_preview | No preview available | Keine Vorschau verfügbar |
| dimensions | Dimensions | Abmessungen |
| recent | Recent | Zuletzt verwendet |
| favorites | Favorites | Favoriten |
| places | Places | Orte |
| sources | Sources | Quellen |
| favorite_add | Add to favorites | Zu Favoriten hinzufügen |
| favorite_remove | Remove from favorites | Aus Favoriten entfernen |
| this_device | This device | Dieses Gerät |
| choose_device | Choose from this device | Von diesem Gerät wählen |
| drop_hint | Drop files here | Dateien hierher ziehen |
| uploading | Uploading {{name}}: {{percent}} % | {{name}} wird hochgeladen: {{percent}} % |
| reading | Reading {{name}} | {{name}} wird gelesen |
| read_error | Could not read {{name}}. | {{name}} konnte nicht gelesen werden. |
| selected_count | {{count}} selected | {{count}} ausgewählt |
| items_count | {{count}} items | {{count}} Elemente |
| search_subfolders | From subfolders | Aus Unterordnern |
| search_truncated | Only the first results are shown. | Nur die ersten Treffer werden angezeigt. |
| hidden_files | Show hidden files | Versteckte Dateien anzeigen |
| select_here | Use this folder | Diesen Ordner verwenden |
| name_invalid | A name cannot contain / or \ and cannot be . or .. | Ein Name darf kein / oder \ enthalten und nicht . oder .. sein. |
| name_exists | An item with this name already exists. | Ein Element mit diesem Namen existiert bereits. |
| folder_missing | This folder does not exist yet. It is created when you save. | Dieser Ordner existiert noch nicht. Er wird beim Speichern angelegt. |
| folder_not_found | Folder not found. | Ordner nicht gefunden. |
| retry | Retry | Erneut versuchen |

## Tasks

- **A Thumbnail endpoint** (Go): handler, route next to `/api/desktop/preview`, one focused test file (scaling, alpha, 415,
  413 on the pixel limit, 304, permission). Any route/doc registry test that lists routes.
- **B Core picker** (JS/CSS): the four core files, CSS, `build-ui-bundles.js`, `menus-and-routing.js` (automatic `app` id in
  `withDesktopFileDialogs`; `extractDesktopZip` uses folder mode), `file-conflict-runtime.js`, `sdk-events-bootstrap.js`,
  file manager favourites listener, en + de keys, one rod browser test `ui/desktop_file_picker_browser_test.go`.
- **C Typed paths and foreign stores:** C1 `zipper.js` (new archive: save, extract: folder), `file-manager/advanced-actions.js`
  `extractZip`, `planning-gallery-music.js` load folder (2x), Quick Connect SFTP copy and move (save mode with an SFTP
  source). C2 `bookshelf.js` folder chooser (source, modal) and Code Studio SSH workspace dialog (`embed`, keeping host list,
  trust step, errors and footer).
- **D Native inputs:** add `data-vd-picker` in every app listed in the inventory, `pickFiles` for detached inputs, and the guard
  test `ui/desktop_file_input_picker_test.go`: every `type="file"` / `.type = 'file'` under `ui/js/desktop` either opts in or is on
  an allowlist with a reason. Allowlist: SSH key (code-studio/workspace.js), certificate (quickconnect), Tresor file, camera
  capture inputs, file-manager and SFTP upload (device to store is their purpose), the runtime's own inputs.
  Audit of all save callers: exactly one overwrite question each.
- **E i18n and docs:** 14 further languages, `documentation/` page, AGENTS.md entries.
- **F Verification:** `npm run build:ui`, `npm run check:ui`, focused Go tests, browser test, screenshots in several themes and
  mobile, one combined review, security look at thumbnail, SDK bridge and path handling.

Tests stay minimal by user rule: one focused test per real risk, no mutation or exhaustive sweeps.
