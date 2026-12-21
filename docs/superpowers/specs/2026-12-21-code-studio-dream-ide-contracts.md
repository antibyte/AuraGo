# Shared contracts for all stages

These are fixed. A plan or a maker that needs something else says so instead of inventing a second way.

## How the bundle works

`scripts/build-ui-bundles.js` concatenates the Code Studio parts into one closure (`core.js` opens it, `shortcuts.js`
closes it). `let state` is the current window instance and is swapped by `runWithInstance(instance, fn)`. Every
async callback has to re-enter with `runWithInstance`. Pure modules are UMD on `window.CodeStudio*` with Node tests.

## Extension points (stage 1 builds them in `extensions.js` and `layout.js`)

```js
// One visible view per dock. mount() runs once per instance, the first time the view is shown.
registerView({
  id: 'files', dock: 'left' | 'right' | 'bottom', order: 10,
  title: () => tr('codeStudio.viewFiles', 'Files'),
  icon: 'files',
  badge: () => null | number | string,      // cheap, called on every refresh of the rail
  when: () => true,                          // hidden from rail and tabs when false
  mount(host, instance) { return { update() {}, focus() {}, dispose() {}, actions() { return []; } }; }
});
showView(id, { focus: true }); hideDock(dock); toggleDock(dock); activeView(dock); refreshViews();
applyLayout('code' | 'debug' | 'review'); currentLayout();
// actions(): [{ id, icon, title, run, disabled, active }] are drawn in the view header.

registerCommand({ id, label: () => '', category: 'git', shortcut: 'Ctrl+I', icon: 'spark', when: () => true, run: () => {} });
runCommand(id, ...args);                     // palette, menus, shortcuts and buttons all go through this

registerEditorExtension('minimap', { order: 50, create(tab, cm) { return extension; }, enabled: () => settings.minimap });
reconfigureEditorExtension('minimap');       // one Compartment per name and editor view
registerEditorKind('diff', { title(tab), icon(tab), mount(host, tab) { return { focus() {}, dispose() {}, find?() {} }; } });
openEditorKind('diff', { key, title, ...data }, { side: false });

registerStatusItem({ id, side: 'left' | 'right', order, render: () => null | { text, icon, tone, title, run } });
registerStartSection({ id, order, column: 'main' | 'side', render(host) { return hasContent; } });

on(event, fn); emit(event, payload);         // per instance
// events: 'file-open', 'file-save', 'file-change', 'editor-focus', 'selection', 'git-status', 'problems', 'workspace',
//         'layout', 'run-start', 'run-exit', 'tests', 'ports', 'debug-state', 'agent-turn', 'settings'
```

`icon` names come from the studio's own set in `icons.js`: `csIcon(name, size)` returns inline SVG; `fileBadge(path)`
returns the language badge.

## CSS

Prefix `cs-`. Variables from SPEC section 3. Shared classes from stage 1, reused by every later stage:
`.cs-btn` (`.is-primary`, `.is-ai`, `.is-ghost`), `.cs-iconbtn`, `.cs-field`, `.cs-row` (24 px list row, `.is-active`),
`.cs-section` with `.cs-section-head`, `.cs-count`, `.cs-kbd`, `.cs-empty`, `.cs-card`, `.cs-popover`, `.cs-seg`.

## Server

Scoped routes live under `/api/code-studio/` and get the workspace from the header `X-Code-Studio-Workspace` or `?ws=`.

| Route | Purpose |
|---|---|
| `POST /ai/complete` | ghost text: `{path, language, prefix, suffix, related[]}` to `{text, slow?}` |
| `POST /ai/edit` | inline edit: `{path, language, before, selection, after, instruction, diagnostics[]}` to `{replacement, note}` |
| `POST /ai/commit-message` | staged diff to `{subject, body, truncated, skipped[]}` |
| `POST /ai/review` | `{scope:"staged"\|"worktree"\|"branch", base?}` to `{findings:[{path, line, severity, title, detail}], truncated, skipped[]}` |
| `POST /ai/pull-request` | `{provider?}` to `{title, body, compare_url, base, head, pushed}` |
| `GET /runs`, `POST /runs`, `POST /runs/{id}/stop`, `DELETE /runs/{id}` | run service |
| `GET /runs/{id}/stream?from=` (WebSocket) | output with replay by byte offset, input, resize, exit |
| `GET /ports`, `POST /ports/{port}/open` | listening ports, isolated address (`gateway`, `localhost` or `path`) |
| `GET /dap?adapter=go\|python\|node&session=&parent=` (WebSocket) | debug adapter bridge, one DAP message per text frame |
| `GET /tools` | which tools the workspace has, `image_outdated` |
| `POST /projects`, `POST /clone` | templates; clone answers with a run |
| `GET /history?path=`, `GET /history/{id}`, `POST /history/restore` | local history |
| `POST /checkpoints`, `GET /checkpoints/{id}[?path=]`, `POST /checkpoints/{id}/restore`, `DELETE /checkpoints/{id}` | agent checkpoints |
| `GET /git/graph`, `GET /git/file?ref=&path=&known=`, `POST /git/stage-content` | graph, exact file at a ref, hunk staging by content (replaces `/git/hunk`) |
| `POST /git/undo-commit`, `/git/remote`, `/git/tag`, `/git/resolve` | Git additions |
| `POST /git/commit` + `amend`, `head`; `GET /git/blame` + `rev` | extended |
| `GET /search` + `limit`, `source=git`; `GET /file` + `binary`, `size`, 413 `file_too_large` | extended |

Every `/ai/*` body may carry `provider_id` and `model`. The desktop chat context may carry `conversation_id`, `mode`
(`ask` or `agent`) and `checkpoint_id`.

## Front end additions from stage 2

`setEditorMarks(view, source, [{line, toLine, tone}])` (sources `change`, `search`, `problem`, `conflict`, `breakpoint`),
`registerLensProvider(id, {order, provide(tab, symbols)})`, `registerDocSource(type, async (source) => ({text, label, missing,
binary, truncated, readOnly}))`, diff tab data `{key, title, path, left, right, mode?, reveal?}`. Details: `plans/stage2-editor-git.md`
sections 1.0 and 1.6.

## One owner for shared server parts

- `internal/codehistory` owns one SQLite file `<DataDir>/code_studio/history.db` and the blobs below `<DataDir>/code_studio/blobs/`.
  It holds local versions **and** agent checkpoints. No checkpoint table in the desktop database.
- `internal/codehistory/sensitive.go`: `IsSensitivePath(vpath)` and `HasPrivateKey(text)`. One list for history, AI and
  checkpoints. A name that contains `secret` or `credential` counts only for data files (json, yaml, yml, toml, ini, conf, txt,
  env, properties or no extension), so source files such as `secret_store.go` stay usable.
- All route lines are registered once by the seams package; each later package replaces the stub in its own file.

Errors are `{error, code}` with a stable `code`; the UI translates codes, never shows raw internals.
