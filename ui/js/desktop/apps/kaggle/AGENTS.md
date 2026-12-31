# Kaggle

## Purpose

Explore Kaggle resources and edit notebooks with local Python or complete Kaggle runs.

## Ownership

- Files in `ui/js/desktop/apps/`: `kaggle.js`, `kaggle-notebook*.js`, `kaggle/`. Styles in `ui/css/`: `desktop-app-kaggle*.css`.
- Related guides: `internal/kaggle/AGENTS.md`, `internal/notebooks/AGENTS.md`.

## Local Contracts

- `kaggle.js` owns the shell, navigation, router, jobs tray and event hub wiring. Pages in `kaggle/*.js` register `window.KagglePages[name]`; benchmarks and forum topics register `window.KaggleItemPages`. `kaggle-notebook.js` and `kaggle/notebook-*.js` own nbformat-4 editing, revision conflicts, drafts and local-kernel observation. Local cells and full Kaggle versions remain separate actions; remote submission freezes document content and explicitly selects data sources.
- Reuse CodeMirror, keep unknown metadata/attachments/original MIME bundles, and match output to session, revision, cell and execution. A changed draft cannot receive stale output. Buffer early events while execution HTTP responses are pending. Reconnect never reruns code; expired replay windows are visible.
- Track document changes (including outputs) separately from source generations. Save acknowledgements only clear the exact saved content; execution refuses a source changed during its prerequisite save. Retire only an unchanged recovered draft after a successful save, preserving newer drafts in other windows.
- Creation dialogs keep invalid or conflicting input and inline errors visible, focus the invalid field and give it an accessible name. CodeMirror editors identify their cell. Browse uses filter chips; the API console keeps optional fields in a collapsed group.
- Share one event stream per window from the status cursor. Batch job events and resync on gaps. Reserve completion frames when buffering early output. Stop Run all on error, timeout, lost output or session loss. Keep notebook IDs aligned with `internal/notebooks`.
- Flush debounced drafts on close and page hide. Use IndexedDB for large drafts and show export advice if storage fails. Conflicting drafts stay exportable. A 409 on save shows the conflict line (`showConflict`) with its two exits, `keepMine` and `loadSaved`; never leave a stale revision without a way out. A recovered draft that equals the saved document is dropped (`isSaved`), because only the answer of its save was lost. Notebook saves pass `outlive: true` to `kit.api`, so closing the window does not abort them.
- HTML outputs use DOMPurify plus an opaque sandboxed iframe with CSP. Notebook JavaScript, widgets and remote resources stay inert. On close, dispose editors, requests, modal promises and SSE observers; backend jobs and kernels remain owned by their services.
- Report actions through toasts (`kit.toast`), inline dialog errors (`kit.fail`) and failure cards (`kit.failure`). Every view shows a loading state and a retry card when it fails. Required fields carry the `.kg-required` marker. The notebook marks the running cell, enables interruption only while a cell runs and labels outputs as standard output or error output.
- Keep read parameters immutable across Refresh and Load more. Invalidate controls and stale responses on input changes. Confirm deletions with the target name. Render operation-specific list keys alongside metadata. Competition topics advance a numeric page. Pin output downloads to a verified version or request an explicit version.
- Container queries: `.kg-host` is the container `kg`, `.kg-scroll` is `kgview`, and the notebook uses `kgnb`. All copy belongs to the sixteen `lang/kaggle` locale sets, checked by `TestKaggleLocalesComplete` in `ui/kaggle_locales_test.go`. Domain contracts: `internal/kaggle/AGENTS.md` and `internal/notebooks/AGENTS.md`.
- `TestKaggleWorkbenchBrowser` covers the shell, navigation, account, jobs tray, search, item pages, keyboard, dialogs, both layouts and first-run setup. `TestKaggleNotebookBrowser` covers notebook windows, save conflicts and both ways out, project navigation, dialog validation and early events. `node scripts/test-kaggle-notebook-model.mjs` checks the document model without a browser. Run browser tests with `AURAGO_RUN_BROWSER_SMOKE=1`.
- `TestKaggleNotebookDraftRacesBrowser` controls save acknowledgements and output timing. `AURAGO_KAGGLE_AUDIT_URL_FILE` on the main browser test exposes its local fixture for a bounded manual review; write `<file>.stop` to close it. The fixture uses no Kaggle account.
- `TestKaggleDesktopRegressionBrowser` covers the API console confirmation before delete, numbered topic pages, in-place job row updates and pinned output versions. `TestKaggleJobControlsBrowser` covers job controls in both themes.
- Jobs expose manual slot release only for `unknown` receipts when `status.can_resolve_unknown` is true. Require an unchecked confirmation that the administrator verified inactivity on Kaggle; explain that release stops no remote work and proves no outcome. Preserve dialog input on failure and prevent duplicate submissions. Remote cancel needs credentials and network; local cancellation and administrative cleanup remain possible with Kaggle disabled or read-only.

## Work Guidance

## Verification

## Child DOX Index

None.
