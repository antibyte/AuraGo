# Todo

## Purpose

Task management connected to the backend planner. Its code is part of `planning-gallery-music.js`.

## Ownership

- Files in `ui/js/desktop/apps/`: `planning-gallery-music.js`. Styles in `ui/css/`: `desktop-app-planning.css`.
- Related guides: `internal/planner/AGENTS.md`.
- `planning-gallery-music.js` - Planner/todo.
  Bundled in the main shell. The date field shows the civil day and omits
  an unchanged `due_date`. Loads keep a generation and refresh every 60
  seconds while the window is visible. Read-only mode disables edits and
  shows `desktop.todo_readonly`. An empty filter uses `desktop.todo_empty`.
  The three columns stack on the todo frame's inline size, not the viewport.
  Mutation errors use `desktop.request_failed`. Todo empty-state
  load failures use `desktop.load_failed`. Verify `TestDesktopAuroraBrowser`.

## Local Contracts

- The todo window stays readable while it refreshes: a reload restores the
  focused field, the caret inside it and the checklist item the user was
  typing in. The detail form marks itself as changed
  (`desktop.todo_unsaved_changes`) as soon as a field differs from the stored
  task, and Escape returns the form to the stored values. Ctrl/Cmd+S saves the
  open task, Escape clears the search or leaves the list, and the arrow keys
  walk the task list. The sidebar shows how many tasks each filter holds, the
  list shows how many are visible, and the search narrows by title and
  description.
- Every todo request reports itself in the pane (`desktop.todo_saved`,
  `desktop.todo_created`, `desktop.todo_completed`, `desktop.todo_reopened`,
  `desktop.todo_deleted`, `desktop.todo_failed`) instead of only in a desktop
  toast. An empty list explains itself (`desktop.todo_empty_title`,
  `desktop.todo_empty_hint`, `desktop.todo_no_results`,
  `desktop.todo_clear_search`, `desktop.todo_select_hint`,
  `desktop.todo_checklist_empty`), and the state, the reminder, the due day and
  the overdue warning travel as chips whose tone mixes the theme text, so they
  stay readable on the light and on the dark surface of every theme. Keep all
  `desktop.todo_*` keys in every `ui/lang/desktop/*.json`. Verify
  `go test ./ui -run TestDesktopTodo -count=1`.
- Give the quick-add title its own row at Todo pane widths up to 460 px.
- The todo window reads calm: every filter carries a glyph, every chip and the
  priority carry a dot, the priority sits with the other facts of the task
  instead of in the corner, the progress is a thin measure beside its number
  and an overdue task carries a red edge rather than a red card. A finished task
  is struck through. The search field clears itself through a button of the app
  and through Escape, and the reading position of the list and of the open task
  survives the rebuild that every load causes. The dangerous action waits on the
  far side of the action row and only colours itself when the pointer aims at
  it. Verify `TestDesktopTodoBrowser` and
  `TestDesktopTodoPolishCarriesGlyphsAndKeepsTheReadingPosition`.

## Work Guidance

## Verification

## Child DOX Index

None.
