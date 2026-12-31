# Notes

## Purpose

Markdown notes stored under Documents/Notes, with links, graph, templates and search.

## Ownership

- Files in `ui/js/desktop/apps/`: `notes*`. Styles in `ui/css/`: `desktop-app-notes.css`, `desktop-app-notes-nav.css`.

## Local Contracts

- Notes uses the compact Autor-style shell with library, links, graph, outline, tasks,
  info and AI panels, an inline find bar,
  global Fruity menus and a responsive flowing note surface. Markdown stays authoritative
  under Documents/Notes. notes.js owns each window, versioned /api/desktop/notes I/O,
  explicit IndexedDB recovery and the shared OfficeSession close/save lifecycle.
- notes-editor.js uses local Milkdown/Crepe/Kit 7.27.0 (MIT), public ProseMirror APIs
  and the existing CodeMirror bundle. Rich editing is default; unsupported syntax and
  notes above 200k characters remain in source mode. notes-frontmatter.js preserves
  unknown fields and line endings while updating tags. No obsolete NotesList or
  NotesToolbar runtime remains. Load order: frontmatter, index, templates, writer-session,
  editor, panels, sidebar, palette, graph, entry.
- Notes task rows come from the live editor and versioned index previews. Keep the
  scanner in notes-index.js aligned with internal/desktop/notes_scan.go. Check the
  original version, draft state and task identity after guarded navigation. Change
  checkboxes through undoable editor transactions only. The all-notes view excludes
  templates and trash. Local dates use a trailing `@YYYY-MM-DD` or `📅 YYYY-MM-DD`.
  Related notes use current tags and shared destinations without fetching note bodies.
  Only explicit insertions change text. Verify the notes-*.test.cjs suite and
  testdata/notes-tasks-functional.js through TestDesktopNotesAppBrowser.
- The notes.meta.json sidecar keeps version/pinned/sort/last_note. Full-text search is
  server-side, shared with desktop_notes; no browser 500-file index. Relative attachments
  and link destinations survive moves; user trash preserves original folder paths.
  Attachment uploads use `If-None-Match: *` even with unique filenames.
  A missing sidecar returns 404 through the real Notes handler so first use can
  create it conditionally; wrapped filesystem errors must retain that status.
- Agent Notes access is list/search/read/create only in native APIs, including
  agent-created notes. Permitted local execution follows the sandbox setting;
  disabled isolation or explicit unsafe fallback can bypass native file guards.
  Active isolation still checks Notes write-path overlap. See documentation/desktop-notes.md.
- Keep .vd-notes-app and .vd-notes-toolbar for the common theme bridge. Use the shared
  icon renderer and notes/writer/common translations in all 16 Desktop locales.
  Validate TestDesktopNotesAppBrowser, the AURAGO_NOTES_MATRIX shell fixture, vendor
  --check and OfficeSession tests. The API, permission and packaging contracts are in
  documentation/desktop-notes.md.

### Texts and formats

- Notes `notifyError` uses `desktop.request_failed`. Keep Notes rename conflicts on
  `desktop.notes_rename_exists` via `notesCode`. Notes uses `state.t(key)` with no fallback
  string. Do not dump `err.message` there except the rename
  conflict.

## Work Guidance

## Verification

## Child DOX Index

None.
