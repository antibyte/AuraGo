# Chibi Sensei audit, 2026-12-03

Third audit of the app, after `2026-11-28-chibi-sensei-audit.md` (fixed in e0aacd1d3) and the second round in
3324ad6de. Scope: errors, plus whether the implementation is complete and works. Code state: local main 461f6093e.

Method: eight read-only reviews in parallel (Kaggle run orchestration, trainer, preflight/plan/service, dataset
storage, imports/generation/jobs, local test runtime, frontend, security), one test run, and a read-only look at
the live instance. Every finding marked **confirmed** was checked against the code by the coordinator; the others are
the reviewers' findings with a plausible code path, not checked a second time.

## Summary

- No critical or high finding. The security review found nothing new; the earlier findings F1, F2, F4 and F5 are
  still fixed (F3 and the llama-server OS sandbox remain deferred on purpose).
- Six medium findings, all confirmed: the test runtime can stay "ready" after its files are gone, disabling the app
  strands an active run, CSV/JSONL imports lose umlauts from Windows-1252 files without a word, applying cleaning
  suggestions hides skipped rows (backend and frontend disagree on a field type), a cancelled import leaves its rows
  without a note or undo, and Dedupe can delete a training row in favour of an excluded duplicate.
- All test suites are green. The backend/frontend contract matches apart from the items below.
- Complete: P1, P2 and the agreed core of P3. Not built: P4 and P5 (no plans yet), and the P3 parts the user moved
  to a follow-up (LLM judge, provider column, Docker sidecar).
- Nobody has used the app for real yet: the live instance has one project, no rows, no jobs and no runs, and
  training is blocked there by configuration (`kaggle.allowed_machine_shapes: []`).

## Tests (2026-12-03, Windows)

| Command | Result |
| --- | --- |
| `go vet` chibisensei, llamacpp, kaggle (Windows and `GOOS=linux`) | clean |
| `go test ./internal/chibisensei/... ./internal/llamacpp/... ./internal/kaggle/...` | 612 pass, 0 fail, 7 skip |
| `go test ./internal/server -run '(?i)chibi'` | 85 pass, 0 fail, 3 skip |
| `go test ./internal/config ./internal/desktop -run '(?i)chibi'` | 7 pass |
| `go test ./ui -run '(?i)(chibi\|i18n\|translation\|locale)'` | 736 pass, 0 fail, 2 skip |
| `node scripts/test-chibi-sensei-model.mjs` | ok, 339 checks |
| `npm run check:ui` | all bundles verified |

All skips are gated by environment (browser smoke, real llama.cpp, proof bundle) or by Windows symlink rights (the
four `EnsureArchiveLinks` tests, covered on Linux in the earlier audit). The trainer self-test ran and passed.

## Live instance (aurago-test, read-only)

- Checkout 7ac3b3bae (merge of origin/main at 461f6093e), service restarted 2026-12-03 07:52: current code.
- `data/chibi_sensei.db`: 1 project, 0 dataset rows, 0 jobs, 0 runs. No Chibi warning or error in `aurago.log`.
- `chibi_sensei.enabled` and `runtime.enabled` are on; all Kaggle grants are on, but
  `kaggle.allowed_machine_shapes` is `[]`, so the preflight item `kaggle_machine_shape` blocks every training start
  until an administrator adds `NvidiaTeslaT4`.

## Medium findings (all confirmed)

**M1. The test runtime stays "ready" after its files are gone, and every chat fails until a restart.**
`internal/chibisensei/chatrt/install.go:59-63` returns the cached `m.installed` without looking at the disk. When a
launch finds the runtime missing or changed, `native_launcher.go:117-118` returns `ErrNotInstalled`, which
`acquire.go:251` treats as non-sticky; nothing resets the cache. Scenario: an antivirus quarantines
`llama-server.exe` or someone cleans the cache folder. The UI keeps the composer and shows no install button, and
each `POST /runtime/chat` answers `start_failed` until AuraGo restarts. Fix: clear `m.installed` when a launch
returns `ErrNotInstalled`, so the next status read verifies again.

**M2. Disabling Chibi Sensei strands an active run, which can then no longer be cancelled.**
`chibiSenseiAuthorize` (`internal/server/chibi_sensei_service.go:417-419`) answers 403 `chibi_disabled` for every
route, cancel included (`chibi_sensei_runs.go:198`). The runtime and its reconcile loop stay open after the switch
(they close only at shutdown, `server.go:988`), so the loop keeps polling Kaggle, downloading and cleaning up while
the app is hidden and cancel is refused. Fix: let stop operations (run cancel, job cancel, runtime stop) pass the
feature-flag gate, or stop and cancel the runtime's work when the flag goes off.

**M3. CSV and JSONL imports turn non-UTF-8 text into replacement characters without a warning.**
Documents refuse such files (`internal/chibisensei/documents.go:56-58`, `document.not_utf8`), but the CSV and JSONL
import paths have no UTF-8 check, and the text path repairs silently (`imports.go:689-691`,
`strings.ToValidUTF8`). Scenario: a German Excel CSV (Windows-1252 by default) with "Käse" is stored with a raw
0xE4 byte; every JSON answer and the JSONL export show "K\uFFFDse", and no issue is reported. Fix: check UTF-8 in
the import preview and refuse (or report per row) like documents do; optionally offer Windows-1252 decoding.

**M4. Applying cleaning suggestions hides the skipped rows (backend and frontend disagree on `skipped`).**
The backend returns a count, `Skipped int json:"skipped"` (`internal/chibisensei/generate.go:599`); the frontend
expects a list of row ids (`ui/js/desktop/apps/chibi-sensei/chibi-sensei-generate.js:421`,
`Array.isArray(res.skipped)`). The skipped branch (lines 423-438) never runs. Scenario: a row changed after the
cleaning job, the server applies the others and skips it, the UI says "N applied", closes the review and drops the
entry, so the skipped suggestion can no longer be reviewed. Fix: return the skipped row ids (the UI already handles
a list) or read the count and keep the dialog open.

**M5. A cancelled (or failed) import or generation keeps its rows without a note or an undo bar.**
The backend keeps the added rows and sets `batch_id` (`imports.go:851-853`, `generate.go:219-223`), but the import
view returns early for any state other than `succeeded` (`chibi-sensei-data.js:547-552`, a failure shows only the
error), and the generator does the same (`chibi-sensei-generate.js:99-100`). Scenario: the user cancels an import
at 6,000 of 20,000 rows; 6,000 rows stay in the dataset, nothing says so, and the undo bar is not offered (the batch
is only reachable through History). Fix: on `cancelled` and `failed`, report `rows_added` and set `inst.lastBatch`
when a `batch_id` is present.

**M6. Dedupe can delete a training row and keep its excluded duplicate.**
`Dedupe` (`internal/chibisensei/history.go:271-289`) walks every row by `seq` with no split filter, while the
duplicates check (`checks.go:126`, non-excluded rows only) and the split ignore excluded rows. Scenario: row 3 is
excluded with text X, row 9 is a train row with text X; Dedupe keeps row 3 and deletes row 9, the training set loses
the example, and the check afterwards reports nothing. Fix: skip `split='exclude'` rows in Dedupe (or prefer the
non-excluded row of a group).

## Low findings

Confirmed:
- **L1 Storage cap counts the database only.** `chibiStoreFull` (`chibi_sensei_service.go:535-537`) measures
  `st.SizeBytes()`, not the GGUF and run files that `chibi_sensei.storage.max_gb` is documented to cover; only the
  training disk check counts files.
- **L2 Cancel waits while Kaggle reads fail.** `stepRunning` (`reconcile_running.go:71-78`) and the starting step
  (`reconcile_stages.go:318-328`) go to `blocked` on a read error without looking at `CancelRequested`; a cancel then
  waits until the deadline plus grace (running) or up to six hours (starting), and the single run slot stays taken.
- **L3 A conflicting shared base GGUF fails a finished run.** `reconcile_outputs.go:337-343`: when the declared base
  GGUF differs from the stored `base_gguf` row, the run fails `checksum_mismatch` before downloading the intact tuned
  model. Rare (the conversion is pinned), but the GPU time is lost; skipping the base file would keep the run.
- **L4 Slot wait error runs a job without a slot.** `jobs.go:333-343`: when the queued-to-running update fails
  (database busy for 5 s), the job function still runs its model calls and writes rows, beyond the two-slot cap, and
  the job then ends `failed`.
- **L5 Row search misses escaped text.** `rowstore.go:393` uses `LIKE` on `messages_json`, where quotes, backslashes
  and newlines are JSON-escaped; `say "hi"` or `C:\temp` find no chat row, and "user" or "content" match every chat
  row.
- **L6 Trainer failure `time_budget` has no failure text.** The script raises it as a failure code
  (`chibi_train.py:2120`, `:2200`); `FAIL_KEYS` in `chibi-sensei-run.js:36-72` has no `time_budget` (nor
  `trainer_failed`), so the user sees the generic "unknown failure".
- **L7 Error codes missing in the frontend list.** `ERROR_CODES` (`chibi-sensei-core.js:318`) lacks
  `invalid_request`, `storage_unavailable`, `desktop_unavailable`, `precondition_invalid`, `configuration_invalid`,
  `config_save_failed`, `csrf_check_failed`, `invalid_import` and `file_not_found`; these show the generic sentence
  plus the English server text. Related: the artifact kind `log_tail` falls back to the "other" label
  (`chibi-sensei-run.js:105-109`), and the row validation reasons (`chibi_sensei.row.*`) are not in the locales.

Reported by the reviewers, plausible, not checked a second time:
- Project delete removes run files before the database delete commits (`chibi_sensei_projects.go:243-258`); a run
  started in between, or a file removal that fails, leaves rows without files.
- `ListRows` reads count, page and `data_rev` in separate statements (`rowstore.go:439-458`).
- A batch left open by a crash is never pruned (`history.go:331-336`; no startup step closes orphaned batches).
- Start checks and `Submit` read the configuration at different moments (`chibi_sensei_runs.go:156-169`,
  `reconcile.go:222-228`); the driver gates still stop Kaggle writes.
- Opening the runtime holds `chibiSenseiMu`, so every route waits during the open (`chibi_sensei_service.go:197-226`).
- Import memory: the preview reads the whole file for 200 lines, and a text paragraph without blank lines is copied
  several times, including a `[]rune` copy (`chibi_sensei_files.go:141-163`, `imports.go:682-721`).
- Cancel is not checked while JSONL or CSV parsing skips invalid lines (`imports.go:436`, `:604`).
- An empty user message is accepted in chat rows (`rows.go:124-130`), unlike the flat formats.
- Local file errors in the download stage are classified as a Kaggle outage with the six-hour wait
  (`reconcile_outputs.go:165-169`, `:213-217`).
- A transient read error on the shared base GGUF deletes it (`reconcile_outputs.go:600-603`).
- A deleted notebook ends as `status_missing`; the cause is lost (`reconcile_running.go:40`, `:97-100`).
- Log growth detection stops at the 16 MiB read cap, so long logs are read every 3 min (`reconcile_running.go:197-249`).
- A failed write leaves a `.part` file under `base/` that counts against storage (`snapshot.go:278-281`).
- A NUL byte in a model answer makes the rest of that chat unsendable (`chibi_sensei_chat_request.go:93`).
- An install request for another backend joins the running install of the old one (`chatrt/install.go:142-146`).
- The 300 ms health grace does not cover a llama-server that fails its bind later, so a stranger on that loopback
  port could receive the first chat request with the key (`native_process.go:116-147`; needs a port collision).
- `env_check` maps any unexpected exception to `env_no_gpu` (`chibi_train.py:2303`, `:2328`).
- On project open a failed run or job list is shown as empty (`chibi-sensei.js:221-244`).

Deferred items that still apply (from the 2026-11-28 list): log events beyond 200 per read are dropped
(`reconcile_running.go:259-280`), the "offloaded 0/N layers" GPU check in `internal/llamacpp/server.go:46`, and a
job that outlives its project ends as `internal`.

## Completeness against the spec

| Phase | State |
| --- | --- |
| P1 Foundation and dataset studio | Complete: projects, rows, imports, documents, dedupe, checks, split, export, plan, generation and cleaning, 16 locales. |
| P2 Kaggle training | Complete; all three profiles passed real proof runs on 2026-11-25. The trainer changes from the 2026-11-28 audit (base evaluation budget, adapter rescue, time bounds) are covered only by the self-test and dry run; one proof run per base model is still owed. |
| P3 Test and compare | Core complete: runtime install, chat, base-versus-tuned comparison, report card, samples, automatic smoke. Moved to a follow-up by the user: LLM judge, provider as third column, Docker sidecar. Unverified: Vulkan, CUDA, macOS, a real tuned-versus-base pair. |
| P4 Hugging Face import, Sensei agent panel, use in AuraGo | Not started (no plan); the Use step shows what is planned. |
| P5 Local NVIDIA training | Not started (no plan). |

No stub, TODO or half-wired route was found in P1 to P3: every API call of the frontend has a handler with the
same method, request bodies match the Go decoders, and the `job.json`, `@@chibi` event, status and manifest
contracts between the trainer and the Go code agree.

## Housekeeping

- Commit 1bf5eecd1 (`docs(chibi-sensei): apps guide notes for the audit fixes`) is still only on
  `fix/chibi-sensei-audit` (worktree `.worktrees/chibi-audit`). `ui/js/desktop/apps/AGENTS.md` is clean in the main
  checkout now and the change applies to main without conflict, so it can land and the worktree and branch can go.
  Done: it is carried on the remediation branch as 8e97792df.

## Remediation (2026-12-03, branch `fix/chibi-sensei-audit-3`)

The user asked to fix the medium and the confirmed low findings. Fixed, each with a test:

| Finding | Fix |
| --- | --- |
| M1 | A launch that finds the runtime files gone drops the cached install state (`forgetInstalled`); the chat stream says `runtime_not_installed` and the Test step reloads the runtime status, so the install card returns. |
| M2 | `OrchestratorConfig.Disabled`: while `chibi_sensei.enabled` is off, the loop cancels the active run through the normal cancel path (`cancelIfDisabled`). |
| M3 | Imports refuse non-UTF-8 files with the file issue `import.not_utf8` (all formats, no silent repair); the preview shows whole-file issues above the sample instead of as "line 0". |
| M4 | The apply answer adds `skipped_ids`; the review keeps those rows open. |
| M5 | A cancelled or failed import or generation that added rows says how many and offers undo; a generate batch the user undid while the job ran reports no rows (found by the review, same rule as imports). |
| M6 | Dedupe skips excluded rows. |
| L1 | `chibiStoreFull` adds the size of `data/chibi_sensei/` (cached 30 s) to the database size. |
| L2 | `blocked`: a cancelled running or starting run whose Kaggle status stays unreadable for 10 minutes after the stop attempt ends cancelled, marked unconfirmed. |
| L3 | A differing base GGUF declaration reuses the intact stored file (artifact with the stored size and hash) and logs a warning instead of failing the run. |
| L4 | A failed slot wait runs the job function with a cancelled context and ends the job failed. |
| L5 | Row search: `text LIKE`, or for chat rows a JSON-escaped prefilter plus `json_each` over the message contents. |
| L6 | `FAIL_KEYS.time_budget` with title and fix text. |
| L7 | Eleven error codes added to `ERROR_CODES`; guard test `TestChibiSenseiEveryBackendErrorCodeHasAText`; `log_tail` label; texts for row and import issues. 35 new keys in all 16 locales. |

Documentation: `documentation/chibi-sensei.md` describes the changed behaviour.

Verified on the branch (Windows): `go vet` (also `GOOS=linux`), chibisensei/llamacpp/kaggle 619 pass, server Chibi
subset 87 pass (plus the review-fix test), config/desktop 7 pass, ui Chibi+i18n 737 pass, node model test 339
checks. One combined review of the branch found the undone-batch case above; its test fails without the fix.
Not verified: a browser run of the changed views, a real Kaggle run (M2, L2, L3 rest on the fake-Kaggle tests), and
the 14 machine-translated locales beyond the guard tests.

## Not covered

- No real Kaggle run, no real training and no browser walk-through in this audit; the live app was not clicked.
- Vulkan, CUDA, macOS and the Docker image for the test runtime.
- The 14 locales other than German and English were checked only for key counts.
