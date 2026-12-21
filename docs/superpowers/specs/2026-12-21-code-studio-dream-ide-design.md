# Code Studio: the dream IDE

Status: direction and full scope approved by the user on 2026-12-21 (clickable mock, all five stages).

The user's words: "baue code studio zu einem sensationell guten ide um. mach daraus den traum jeden entwicklers mit
durchdachter anordnung mit intelligenten funktionen, genialem look and feel, allen wichtigen features und
integrationen." and "akzeptiere keine kompromisse bei den subagenten, maximale qualität ist gefordert."

Reference material:

- Approved mock: `C:/disposable/code-studio-dream/mock/code-studio-entwurf.html` (sources `style.css`, `parts.js`,
  `scenes.js` next to it, screenshots in `mock/shots`). The shipped UI has to look like it.
- Today's state: `notes/inventory-frontend.md`, `notes/inventory-backend.md`, screenshots `shots/before`.
- Preview harness: `harness/server.mjs` (real shell and bundle, mocked API, demo project `demo/`) and
  `harness/shot.mjs` (screenshots over CDP).

## 1. Problems of today's UI

1. Five stacked bars (title, menus, toolbar, tabs, breadcrumbs) take 176 px before the first line of code.
2. Views open in three places: explorer left, Git and agent right, search as a bar on top.
3. The agent panel is wider than its slot at 1600 px; the close and send buttons are cut off.
4. Coloured desktop icons and line icons are mixed. Selection paints a heavy accent block.
5. The terminal is pure black in every theme. The diff has no syntax colours.
6. The output of a run is not connected to anything: no exit code, no problems, no tests.
7. AI exists only as a chat that returns one code block.

## 2. Decisions

1. **One bar.** Code Studio puts its deck into the window title bar: menus, layout switch, command center, run
   control, dock toggles, window buttons. The desktop shell gets a small general service for that. Themes with a
   global menu bar (Fruity) keep the menus there.
2. **One place per purpose.** Left dock = find and navigate (Files, Search, Source control, Debug, Tests, Tasks in
   code). Right dock = assist (Aura, Preview). Bottom dock = run (Terminal, Problems, Output, Tests, Ports, Debug
   console, Git history). Exactly one view is visible per dock. Every dock can be resized and closed. Sizes and the
   open view persist per layout.
3. **Layouts** Code, Debug and Review are remembered arrangements, not modes with different features. Starting a debug
   session switches to Debug, ending it goes back. Opening a diff does not switch by itself.
4. **Calm surfaces.** Docks and editor are rounded surfaces (10 px) with 6 px gaps on a darker canvas. A density
   setting "compact" removes gaps and radii. One accent (the desktop accent) for the user's primary actions and the
   active rail item; one second colour (`--cs-ai`, AuraGo teal) only for AI. Selection is a quiet raised surface, never
   an accent block.
5. **Colours follow the desktop theme** (all shipped themes, see `DesktopThemeIDs()`: Standard, Fruity light and dark, Minimal light and dark and the skins) through the existing `--vd-theme-*` and `--vd-mat-*`
   tokens. Syntax colours come from `--cs-syn-*` variables. Extra editor colour themes only swap these variables.
6. **AI suggestions while typing are off until the user turns them on** (status bar switch, start page hint), because
   each pause sends code to the configured model and costs tokens. Inline edit, commit message and review run only on
   request.
7. **Agent changes are reversible.** Before an agent turn Code Studio records a checkpoint. After the turn it shows a
   card with the changed files: keep, review, reset.
8. **No new trust.** Every new endpoint uses the existing permission gates, read-only switch, path sanitising and
   workspace header. Code from the workspace never runs on AuraGo's origin with the session.
9. **Nothing external.** No CDN, no web fonts, no telemetry. New npm packages are vendored into the existing bundles
   (`@codemirror/merge`, MIT).
10. **Container image.** Stage 4 and 5 add tools to `deploy/docker/Dockerfile.code-studio`. The image is built and
    tested locally only; publishing needs the user's own yes. Old images keep working: a missing tool is named in the
    UI, nothing breaks.
11. **Existing behaviour stays** unless this spec replaces it: shortcuts, sessions per workspace, SSH workspaces, LSP,
    dirty-tab safety, read-only mode, WasBas support, a11y roles and keyboard paths.
12. **Languages.** All new strings are `codeStudio.*` keys in the 16 locale files `ui/lang/desktop/*.json`. The user's
    language is German: use "du", short verbs, no jargon where a plain word exists.
13. **Honest states.** No invented numbers, no buttons without function, no placeholder views. A view that needs
    something missing says what and how to fix it.

## 3. Visual system

Token values for the Standard theme, dark / light. Other themes derive theirs from the desktop tokens.

| Role | Variable | Dark | Light |
|---|---|---|---|
| canvas behind the surfaces | `--cs-canvas` | #0c0f14 | #e3e7ec |
| surface | `--cs-isle` | #141920 | #fbfcfd |
| raised (inputs, cards, hover) | `--cs-raise` | #1a2029 | #f1f3f6 |
| raised 2 (selection, active tab) | `--cs-raise-2` | #212934 | #e5e9ee |
| hairline / strong line | `--cs-line` / `--cs-line-2` | white 6.5 % / 11 % | ink 9 % / 16 % |
| text, soft, muted, faint | `--cs-text`, `--cs-soft`, `--cs-muted`, `--cs-faint` | #dbe1ea #aeb7c4 #7f8a99 #566070 | #1d2530 #435062 #667385 #97a1af |
| AI | `--cs-ai`, `--cs-ai-soft` | #35d0b0 | #0b8f76 |
| ok, warn, bad, info | `--cs-success`, `--cs-warning`, `--cs-danger`, `--cs-info` | #58c98b #efb354 #f2707c #6fb1ff | #23905a #a86d08 #c93d4c #2468c9 |
| syntax: keyword, function, type, string, number, comment, plain | `--cs-syn-*` | #8ab6ff #ebc889 #63d2bd #a9d8a0 #f3a683 #667385 #c3cbd7 | #2b5fc4 #8d5b05 #0a7f6b #3d7a2c #b3501c #8792a1 #3b4757 |

- UI font: the desktop UI font (Geist), 12.5 px. Code font: Geist Mono, JetBrains Mono, Cascadia Code, then system;
  default 13 px with line height 1.55. Font, size and line height are settings.
- Text contrast at least 4.5:1 for text and soft, 3:1 for muted on every surface. `--cs-faint` is for line numbers and
  decoration only.
- Row height 24 px, tabs 28 px in a 36 px strip, deck 44 px, status bar 26 px. Compact density: 22, 26, 32, 40, 24.
- One icon family: 24 px grid, 1.5 px stroke, round caps, drawn inline, `currentColor`. File types are small text badges
  (GO, TS, PY) in the language's colour. No desktop theme icons and no emoji inside Code Studio.
- Motion: 120 to 180 ms for docks, popovers and the palette, transform and opacity only, none with reduced motion.
- Focus is always visible. Hover never moves layout.

## 4. Stages

### Stage 1: surface

1. Shell service for a title bar slot. Contract: `ctx.setWindowTitlebarSlot(windowId, element | null, options)`; option
   `inlineMenus` puts the menu bar into the same row. The slot keeps window dragging on empty space, double click to
   maximise, snap, touch and the window buttons of every theme. Without the slot nothing changes for other apps.
2. Layout engine: view registry, three docks, layouts, resize with keyboard support, persistence with migration from
   `aurago.codeStudio.state.v1`, narrow windows (below 900 px the right dock overlays, below 640 px both side docks do,
   the deck keeps command center, run and one menu button).
3. Files view with project title, quiet tree with indent guides, Git colours, inline actions on hover, sections
   Outline and Timeline below.
4. Search as a left view with replace, options as toggles, grouped results. Source control as a left view.
5. Aura and Preview as right views. The panel never overflows.
6. Command center: opens from the deck, Ctrl+P (files and symbols), Ctrl+Shift+P or `>` (commands), `@` symbols in the
   file, `#` symbols in the project, `:` line, `?` help. Mixed results in groups when no prefix is typed. The last row
   asks Aura with the typed text. Ctrl+Enter opens to the side. No full-screen blur.
7. Start page when no file is open: headline with the real project state, Aura prompt, recent files, workspaces, run
   entries, open TODOs. Sections without content are left out.
8. Tabs, breadcrumbs with folder and symbol menus, status bar, terminal list, terminal colours from the theme.
9. Syntax colours through `--cs-syn-*` and colour themes: Desktop (default), Aura, Nordlicht, Glut, Papier, Kontrast.
   Command "Colour theme" with live preview while moving through the list.
10. Settings as a tab, searchable, sections Appearance, Editor, Files, AI, Keyboard.

### Stage 2: editor and Git

1. Minimap (canvas, code colours, viewport, click and drag) with marks for changes, search hits, problems, breakpoints.
2. Indent guides, sticky scroll for enclosing blocks, colour swatches in CSS, matching tag/bracket emphasis.
3. Change marks in the gutter against HEAD, updated while typing. A click shows the old lines inline with stage,
   revert and next/previous.
4. Blame of the current line at its end; full blame gutter stays.
5. LSP: outline and breadcrumbs from documentSymbol, project symbols, inlay hints, reference counts above functions,
   go to implementation and type definition, call hierarchy. The regex outline stays as fallback.
6. Diff editor on `@codemirror/merge`: side by side and unified, syntax colours, word differences, collapsed unchanged
   parts, stage or revert per change, keyboard next/previous.
7. Git history view with a commit graph, refs, search, commit details. Merge conflicts inline: ours, theirs, both, next.
   Amend, remote add, tag, and undo last commit complete the workbench.
8. Local history: a version per save (deduplicated, capped), timeline together with Git commits, compare and restore.
9. Viewers: Markdown preview with live update, images with zoom and size, large and binary files with a clear message.
10. Snippets for the main languages, expand selection, tab drag into a split.
11. Tasks in code: TODO, FIXME, HACK, XXX across the project, grouped by file.

### Stage 3: AI in the editor

1. Suggestions while typing: ghost text, Tab accepts all, Ctrl+Right one word, Esc rejects. Debounced, cancelled on the
   next key, cached, never while a completion list is open, never in ignored or secret-looking files.
2. Inline edit (Ctrl+I or the selection bar): prompt in the editor, result as an inline diff, accept, reject, retry.
3. Selection bar with Edit, Explain, Fix, Test, Document. Appears after a short rest and never covers the selection.
4. Aura panel: streaming answer, visible steps, context chips (file, selection, problems, diff, terminal output),
   `@` to add files and symbols, modes Ask and Agent, conversations per workspace, stop.
5. Checkpoints and the change card with keep, review (diff editor) and reset. Works for local and SSH workspaces.
6. "Fix with Aura" on problems, failed tests and failed runs, with the exact output as context.
7. Commit message from the staged diff, review of the diff with findings at their lines, pull request text with a link
   to the host's compare page (GitHub, GitLab, Gitea, Forgejo).

### Stage 4: run, test, ports

1. Run entries found in the project (package.json scripts, Makefile, Go main packages, Python, Cargo, WasBas, compose)
   plus own entries in `.code-studio/run.json`. The run control in the deck starts, restarts and stops the selected one.
2. Run service: processes with live output, exit code, stop of the whole process group, list, reattach after a reload,
   caps. Runs appear in the terminal list. File positions in the output are links and feed Problems.
3. Test view: discovery and results for Go, Vitest/Jest/node:test, pytest, Cargo. Run all, file, single, failed; marks
   next to the test function; failure text with expected and actual; status bar summary.
4. Ports: listening ports of the workspace are detected and opened in the preview dock or a browser tab through an
   authenticated proxy that also works without container network and over SSH.
5. New project templates (Go service, web app, Python, AuraGo desktop app, WasBas) and Git clone from the start page.

### Stage 5: debugger

1. Debug Adapter Protocol through the same bridge as LSP: Delve (Go), debugpy (Python), js-debug (Node, TypeScript).
2. Breakpoints in the gutter, conditions, hit counts, log points; saved per workspace.
3. Debug view: variables with lazy expansion and edit, watch, call stack with threads, breakpoints. Floating controls,
   current line, inline values, hover values, debug console with evaluation.
4. Debug the current file, a run entry or a single test.

## 5. Structure rules

- New code goes into new files below `ui/js/desktop/apps/code-studio/`, each with one purpose and below 600 lines.
  `core.js` shrinks: what a new module replaces is deleted, not kept beside it.
- Pure logic (layout model, diff marks, minimap layout, matchers, DAP state, suggestion cache) lives in UMD modules
  without DOM and has Node tests, like `workspace-model.js`.
- CSS is split by area: `ui/css/code-studio.css` (tokens, layout) plus `code-studio-<area>.css`. Rules that no longer
  match anything are removed.
- Go: new files `internal/server/code_studio_<area>.go`; the `codeStudioBackend` interface is the only way to files and
  processes, so every feature works for local and SSH workspaces or says why not.
- Views talk to the layout engine only through the registry. No view touches another view's DOM.

## 6. Quality bar

- Tests: focused ones for behaviour that can break. No duplicate checks, no mutation runs.
- Every stage ends with: bundle check, Go vet and the affected Go packages, the Code Studio browser tests, a review by a
  second agent, a security review where endpoints changed, and screenshots in several themes, sizes and both modes
  which the main session judges against the mock.
- Commits go to the branch `code-studio-dream` in its own worktree. Nothing is pushed or deployed.
