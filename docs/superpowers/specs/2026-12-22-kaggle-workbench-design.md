# Kaggle Workbench: UI and UX rework

Status: design approved by the user on 2026-12-22 ("sieht super aus, so machen"). Visual reference: the mock in
`C:\disposable\kaggle-polish\mock` (`mock.js`, `kaggle.css`, `covers.js`) and its pictures in `C:\disposable\kaggle-polish\mockshots`.
The finished app has to look like those pictures or better.

## 1. Problem

The app was an API console: pick `list_datasets` from a select, press "Execute", read plain rows. Details were key/value dumps with JSON,
jobs were titled `save_kernel` plus a 32-character id, projects were hidden in the overview, Markdown was never rendered.

## 2. What the user gets

| Place | Content |
| --- | --- |
| Start | Large search with scope chips over generative art, gauges for GPU hours, TPU hours and storage, "Continue working" with recent notebooks, "Running now" with live jobs, own competitions with deadline and rank, popular datasets |
| Discover: datasets, models, notebooks, competitions, benchmarks, forums | Loads by itself, live search, sort segments, filter chips, card grid with generative covers and real numbers, load more |
| Item page | Cover header, title, actions, tabs. A page with breadcrumb, not a dialog |
| Workshop: projects | Project list and file table, upload by drop, row actions |
| Workshop: jobs | Human titles, grouped by day, live progress patched in place |
| Workshop: API console | The former operation form for all 82 operations, so no capability is lost |
| Notebook | Compact icon toolbar, kernel pill, rendered Markdown, insert bars, run button in the gutter, merged and coloured output |

## 3. Files

```
ui/js/desktop/apps/kaggle/kit.js            KaggleKit: DOM, i18n, api, format, dialogs, toast, menus, markdown, cover, event hub
ui/js/desktop/apps/kaggle/covers.js         KaggleCovers.paint(canvas, kind, seed, at)
ui/js/desktop/apps/kaggle/home.js           page "home"
ui/js/desktop/apps/kaggle/browse.js         page "browse" and the card builders (KaggleCards)
ui/js/desktop/apps/kaggle/item.js           page "item": dataset, model, notebook, benchmark, forum topic
ui/js/desktop/apps/kaggle/competition.js    page "item" for competitions
ui/js/desktop/apps/kaggle/transfers.js      KaggleTransfers: download to project, import notebook, submit to a competition, destination dialog
ui/js/desktop/apps/kaggle/projects.js       page "projects"
ui/js/desktop/apps/kaggle/jobs.js           page "jobs", KaggleJobs.title(job), row builder shared with home and the tray
ui/js/desktop/apps/kaggle/console.js        page "console" (schema form)
ui/js/desktop/apps/kaggle/notebook-model.js KaggleNotebookModel: pure document and output functions (no DOM)
ui/js/desktop/apps/kaggle/notebook-output.js KaggleNotebookOutput: output rendering
ui/js/desktop/apps/kaggle-notebook.js       KaggleNotebook(host, options): editor, drafts, sessions, runs (stays at this path)
ui/js/desktop/apps/kaggle.js                KaggleApp.render/dispose: shell, router, rail, top bar, jobs tray (stays at this path)
ui/css/desktop-app-kaggle.css               tokens, shell, controls, cards, home
ui/css/desktop-app-kaggle-browse.css        browse
ui/css/desktop-app-kaggle-item.css          item, competition, benchmark, discussion
ui/css/desktop-app-kaggle-work.css          projects, jobs, console
ui/css/desktop-app-kaggle-notebook.css      notebook
```

`module-loader.js` lists `purify.min.js`, `markdown-it.min.js`, then `kaggle/covers.js`, `kaggle/kit.js`, the page files, `kaggle-notebook.js` and last
`kaggle.js`, and the five style sheets. Every file stays below 1000 lines and is written to be read: one statement per line, no packed one-liners.
Each new JS file that calls `t(...)` or `kit.t(...)` is registered in `ui/i18n_lint_test.go` next to the existing Kaggle entries.

## 4. Kit contract

`const kit = window.KaggleKit.create({ ctx, root, windowId })`. `ctx` is the desktop context `{ esc, t, api }`. All pages use only this kit.

```
kit.t(key, ...args)            ctx.t('kaggle.' + key), then {0} {1} are replaced
kit.lang                       document language, used for Intl
kit.h(tag, props, ...children) DOM element. props: class, text, attributes, data: {}, on: { click }, vars: { '--x': '1' }. null children are skipped.
                               Never innerHTML with data.
kit.icon(name)                 <svg class="kg-i"> from the icon set of the mock (extend it in the same 1.65 stroke style)
kit.button({ key|label, icon, variant, action, onClick, reason, title, size })
                               variant: primary | quiet | danger | undefined; icon-only when neither key nor label is visible (then title is required and
                               becomes aria-label); action sets data-action; reason disables the button and becomes its title. onClick may be async: the
                               button is busy meanwhile (aria-busy, spinner) and an exception goes to kit.fail(err, button)
kit.link({ key|label, href, icon })   external link: target=_blank rel="noopener noreferrer"
kit.api(path, options)         JSON call to /api/kaggle + path; aborts on dispose; throws KaggleKit.ApiError { status, message, server }.
                               `server` keeps the server text. 409 shows t('conflict') followed by the server text when they differ; a notebook save shows the conflict line with two ways out instead.
kit.op(domain, operation, parameters, extra)   POST /operations. Read operations resolve with `data`. Others get an id and resolve with `{ job }`; the job goes into the hub
kit.can(grant, operation)      '' or the reason why this grant is not available (the logic of `unavailable()` in the old kaggle.js, unchanged in meaning)
kit.status / kit.refreshStatus()
kit.projects(force)            cached GET /projects; kit.project(id)
kit.bytes(n) kit.count(n) kit.number(n) kit.date(v) kit.ago(v) kit.until(v) kit.seconds(v)
                               Intl based. bytes: "66 MB" (decimal units as on Kaggle). count: compact "1,2 Mio." from 10 000 on, plain below. ago/until through
                               Intl.RelativeTimeFormat up to years. seconds: tolerant parser for a protobuf duration (number, "41400s", "11:30:00", {seconds}); null when unreadable
kit.skeleton(kind, count)      kind: card | row | text | gauge; shaped like the content, shimmer only without reduced motion
kit.empty({ icon, title, text, action })   kit.failure(err, retry)   local states inside a section
kit.toast(text, { tone, action: { label, run }, sticky })   bottom centre of the window, one at a time, tone: ok | info | warn | bad; errors are sticky, role=alert
kit.fail(err, source)          inline in an open dialog (its role=alert), else toast tone bad
kit.dialog({ title, body, submit: { key, variant, run }, cancelKey, wide })   native <dialog>, resolves with the return value of run or null on cancel. An exception of run
                               stays visible in the dialog. Focus goes to the first field and returns to the opener. `kit.confirm({ title, text, detail, key, danger })`
kit.field({ label, control, hint, required, error })   labelled field; the marker is .kg-required
kit.menu(anchor, items)        items: { key|label, icon, run, danger, reason, href }; arrow keys, Escape, closes on blur
kit.tabs(items, active, onSelect)   role=tablist with roving focus
kit.markdown(source, { html, base })   element.kg-prose. markdown-it (html:false, linkify) or, for text/html, the HTML itself; both through DOMPurify with a fixed tag list.
                               Images are replaced by their alt text as a link: no external request ever leaves the window. Links open in a new tab, http(s) only
kit.cover(kind, seed, { at, class })   <canvas aria-hidden> painted when visible (IntersectionObserver) and repainted on resize
kit.ring({ value, tone, label, size })   the gauge of the mock
kit.copy(text, button)         clipboard with fallback; the button shows "Copied" and always returns to its own label
kit.site(domain, ref)          public Kaggle page or ''
kit.ref(item)                  normalised reference (old referenceOf)
kit.announce(text)             polite live region
kit.hub                        EventTarget-like: on(type, fn) returns off. Types: jobs, job, live, status, session, cell, reset, error
kit.hub.jobs()                 sorted array; kit.hub.active(); kit.hub.load(); kit.hub.live
kit.hub.source                 object with addEventListener/removeEventListener for the notebook editor (survives a reconnect)
kit.titles                     Map ref -> title, filled by every list, used for job titles
kit.go(route, { replace })  kit.back()  kit.route
kit.onDispose(fn)
```

Event hub: one EventSource per window, from the status cursor. On `error` with `readyState === CLOSED`, or without any reopening for 20 s, it creates a new
source with the last seen event id and a backoff of 1, 2, 5, 10, 30 s, and reloads jobs and status after the reconnect. `reset` reloads. Job merge rules
(`updated` ordering, snapshot plus buffered events, 200 finished rows) stay as in the old code.

Pages: `window.KagglePages[name] = { mount(host, route, kit) }`, returning `{ dispose(), search(), leave() }` (all optional; `leave()` may veto with false).
A page renders its frame at once and loads sections independently: one failing section never empties the page. A page checks its own `disposed` flag after every await.

Routes: `{page:'home'}`, `{page:'browse',domain,query,filters}`, `{page:'item',domain,ref,tab,item}`, `{page:'projects',project}`,
`{page:'notebook',project,file}`, `{page:'jobs',filter}`, `{page:'console',domain,operation,parameters}`. The shell keeps a history stack with scroll position and
page state (query, filters, loaded items), so that Back returns to the same list at the same place without a new request.

Hooks for tests: `.kg-app`, `.kg-nav[data-page]` / `[data-domain]` with `aria-current="page"`, `.kg-nav-count`, `.kg-account`, `[data-action]` on every command,
`.kg-card[data-ref]`, `.kg-job[data-job]` with `[data-status]`, `.kg-file[data-file]`, `.kg-omni input`, `.kg-toast`, `dialog.kg-dialog`, `[role=tab][data-tab]`.
The notebook keeps: `.kg-notebook`, `.kg-cells`, `.kg-cell[data-cell-id]`, `.kg-outputs`, `.kg-output`, `.kg-html-output`, `.kg-state`, `.cm-content`,
`data-action` = `save export add_code add_markdown local run_all interrupt restart stop_kernel kaggle_run run_cell up down clear_output remove_cell`.

## 5. Look

- Base is `mock/kaggle.css`. Surfaces, text, borders, radii, shadows only from `--vd-mat-*`, `--vd-text`, `--vd-accent`; status tones mixed with the ink as in the mock.
- Cover palettes live only in artwork. The theme accent marks actions, the current place and focus. No second accent, no purple or blue gradient.
- In the current rail entry the icon takes the text colour (`currentColor`); in the light Fruity theme the accent icon vanished on the accent fill.
- Code colours: one set for dark, one for light (`body[data-scheme="light"]`, `body[data-theme="fruity"]:not([data-fruity-mode="dark"])`: check how the other apps decide), at least 4.5:1.
- Sentence case labels, tabular numbers, headings with tight tracking, `text-wrap: balance`. No uppercase labels, no dots or pills as decoration.
- Hover, active, `:focus-visible` (2 px ring, never on headings after a mouse navigation) and disabled states for every control. Motion only on transform/opacity, off with `prefers-reduced-motion`.
- Container queries on `.kg-host`: from 980 px full layout; below 860 px the rail becomes a 56 px icon rail with tooltips; below 560 px the rail becomes a bottom bar with
  five entries (Start, Search, Projects, Jobs, More), cards in one column, the item sidebar above the tabs, dialogs as sheets. Nothing scrolls sideways at 360 px except code and tables.
- No external asset, font, image or request.

## 6. Behaviour rules

- Search: `/` focuses, Escape clears, 350 ms debounce, Enter searches at once. Results stay visible while the next answer loads (dimmed, `aria-busy`), an outdated answer is dropped.
- Browse per domain: `datasets.list_datasets` (search, group, sortBy, pageToken), `models.list_models`, `notebooks.list_kernels`, `competitions.list_competitions` (group),
  `benchmarks.list_benchmark_tasks` (regexFilter: the text is escaped), `forums.list_topics` (searchQuery, sortBy, category). "Mine" chips use the group or owner parameter.
- Every item offers "Open on Kaggle" when `kit.site` knows the page, and "Copy reference" in the menu.
- Download to a project: the dialog offers the existing projects and "New project" inline, prefilled with the file name; it works without a project. Without the download grant
  the button is disabled with the reason and a link to the settings.
- Import notebook: `.ipynb` content is stored as it is. A script kernel (R or Python script) is converted: Python becomes a one-cell notebook, any other language shows a clear
  message and offers the page on Kaggle. The missing-project case creates one inline. A name clash suggests a free name.
- Submit to a competition: from a project file (upload plus submission) or from a finished notebook version, with the remaining submissions, a required confirmation and the description.
- Job rows: title from operation and `job.subject`, product name from `kit.titles` when known, otherwise the slug; time, amount, state in words; Cancel; "Open output" for finished runs;
  "Clear up" for `unknown` with the existing confirmation. Technical data (operation, id, account, raw result) sits in an expandable area with a copy button.
  Rows are patched, never rebuilt, so focus and expansion survive. Filters: all, running, needs attention (failed and unknown), finished.
- Remote notebook run: dialog with title (prefilled, required), slug preview, private (default) or public, GPU / TPU / internet switches and machine shape only as far as `policy` allows,
  data sources as chips. The existing payload rules stay (owner, frozen content, `SAVE_AND_RUN_ALL`).
- Notebook keyboard: Shift+Enter runs and moves on (adds a cell at the end), Ctrl/Cmd+Enter runs, Ctrl/Cmd+S saves, Escape leaves the editor, then A/B insert, D D deletes, M/Y change type,
  arrow keys move. A deleted cell offers Undo in the toast. Cells are moved, inserted and removed in place: other editors keep their undo history.
- Outputs: consecutive stream chunks of one name merge; `\r` and `\b` are applied; ANSI SGR colours map to theme-aware classes, other escapes are removed; `clear_output` with `wait` clears on
  the next output; `update_display_data` replaces the display with the same `display_id`; long output folds at 24 lines or 400 px with "Show all"; pandas tables are rendered as native sanitised
  tables in theme colours when the HTML consists of plain table markup, anything else stays in the sandboxed iframe (sandbox="", CSP, DOMPurify), which now follows the theme and its content height.
- Starting work without a kernel: "Run" on a cell or "Run all" starts the kernel first and then runs, instead of an error.
- All rules of `ui/js/desktop/apps/AGENTS.md`, section Kaggle, about drafts, revisions, races, early events, secrets, version pinning and disposal stay valid.

## 7. Texts

New keys go to `C:\disposable\kaggle-polish\i18n\<area>.json` as `{ "kaggle.key": { "en": "...", "de": "..." } }`; `node C:\disposable\kaggle-polish\i18n\merge.mjs` merges all
fragments into the sixteen files of `ui/lang/kaggle` (other languages get the English text until the translation pass). Never edit the locale files by hand. German uses "Du",
short and concrete, no exclamation marks. Buttons name the action. Errors say what happened and what helps.

## 8. Checks

Harness `C:\disposable\kaggle-polish\harness` with the mock API (states demo, empty, error, disabled, nocreds, readonly), pictures in dark and light, 1180, 760 and 390 px.
Existing Go browser tests are adapted to the new markup and keep their intent. New Node test for `notebook-model.js`. One browser test for the workbench flow.
