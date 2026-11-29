# Chibi Sensei audit, 2026-11-28

Scope: the app as committed on `main` at `d85fe3057` (phases P1 to P3): `internal/chibisensei` (with `chatrt` and
`trainer`), `internal/server/chibi_sensei_*.go`, `internal/kaggle`, `internal/llamacpp`, the frontend in
`ui/js/desktop/apps/chibi-sensei/`, and the live instance on aurago-test.

Method: seven read-only reviews in parallel (dataset studio, run orchestrator, trainer script, test runtime,
frontend, security, test runs), a screenshot walk-through of the real UI with German texts in Chrome (24 views,
no script error, no failed request), and a look at the live logs. The coordinator re-read the code for every
finding marked "checked". Nothing was changed in the repository.

Severity: **High** = fix before real training use; **Medium** = wrong behaviour a user can hit; **Low** = minor.
"checked" = the coordinator confirmed the code path; "reported" = from the reviewer, plausible, not re-read.

## Live instance

- No warning, error or panic for Chibi Sensei in the aurago-test log since the deployment; 8 info lines only.
- The app was hardly used there: `data/chibi_sensei.db` is 200 KB and unchanged since 2026-11-26. No run exists.
- Training is still blocked there: `kaggle.allowed_machine_shapes` is empty.
- Embeddings on aurago-test use an external provider, so E1 below does not bite there.

## A. Training on Kaggle

| ID | Sev | Finding | Where | State |
| --- | --- | --- | --- | --- |
| A1 | High | One 403 on the session status read (after the 2-minute grace) ends a live run as failed; cleanup then deletes the notebook, so the model is lost. No count of consecutive failures. | `internal/kaggle/remote_jobs.go:66-68`, `:159-183`; `reconcile_running.go:50-51`; `reconcile_cleanup.go:115-141` | checked |
| A2 | High | The base-model answers can eat the training window. Base evaluation may use up to `remaining - max_train - 480 s`, and training then reserves `1.2 x` that time again for the tuned evaluation. With many samples and a slow generator (Qwen, 14 tok/s) training is shortened, or the run ends with `time_budget` before it trained. Break-even in a 50-minute session with a 12-minute budget: about 14 minutes of base answers; failure from about 19 minutes. | `trainer/chibi_train.py:1857`, `:2017-2024`, `:326-331` | checked |
| A3 | High | A trained model is thrown away on late failures. The tuned evaluation runs before `save`, so any exception there skips saving. For a failed run AuraGo downloads only the metrics and then deletes the remote resources, although an adapter may exist on Kaggle. | `trainer/chibi_train.py:2203-2217`, `:1803-1835`; `reconcile_outputs.go:264-266` | checked |
| A4 | Medium | Remote cleanup gives up on the first transient error (429, network) of the pre-delete read or on a refused delete. The private dataset or notebook stays on the user's Kaggle account and is listed as a leftover; staged files get retries, resources do not. | `reconcile_cleanup.go:118-135` | checked |
| A5 | Medium | A save job in state `unknown` keeps a compute slot for good: the run fails with `kaggle_submit_unknown`, the job is never resolved, and every later run is blocked by `kaggle_slot` until someone resolves it in the Kaggle app. | `reconcile_stages.go:311-319`; `kaggle/service.go:427-440`; `driver.go:37-43` | reported |
| A6 | Medium | A 429 on a mutation is terminal for the run (`upload_failed`, `dataset_failed`, `submit_failed`); `Retry-After` is parsed and never used. | `kaggle/client.go:98-105`; `reconcile_stages.go:186-187`, `:214-227`, `:329` | reported |
| A7 | Medium | Cancel may not stop the GPU session: it needs `kernelSessionId` from the save result, which is not promised. The run then stays `cancel_requested` until Kaggle ends the session. | `reconcile.go:347-357`; `kaggle/remote_jobs.go:255-260` | reported, needs a fixture |
| A8 | Medium | The cosine schedule is planned over `epochs x steps` but training often stops on the time budget, so the learning rate is still high at the end. | `trainer/chibi_train.py:2015`, `:2044-2046` | reported |
| A9 | Medium | Rows longer than the limit keep the first token and the tail, so the question is cut and the answer is trained in a broken context; only a secondary warning tells. | `trainer/chibi_train.py:596-597`, `:615-616` | reported |
| A10 | Medium | Permanent refusals (transfer limit, storage full, write access off) are treated as "Kaggle unavailable" and wait up to six hours before the run fails. | `reconcile_stages.go:95-118`; `reconcile.go:437-482` | reported |
| A11 | Medium | `EnsureProject` creates a second Kaggle project on any read error, not only when the folder is missing; staged files of the old one are orphaned. | `server/chibi_sensei_kaggle.go:215-226` | reported |
| A12 | Medium | Deleting a run removes the database row first; a failed file removal is only logged, so GGUF files stay on disk without a handle in the UI. | `server/chibi_sensei_runs.go:217-228` | reported |
| A13 | Medium | When the remote timeout clips the session, the 300 s training floor can exceed the session; the trainer is then killed without a status file. | `plan.go:97-106`; `preflight.go:181-183` | reported |
| A14 | Low | A job that fails validation reports `status_missing` instead of `job_invalid` (the run id is written after validation). | `trainer/chibi_train.py:1026-1029`; `outputs.go:223-224` | reported |
| A15 | Low | Evaluation loss is not time-bounded; batches are identical in every epoch; the decode fallback is slow and sticky; pip timeouts ignore the session; `transformers` is not pinned; log events beyond 200 per read are dropped; crash leftovers (`.transfer-*`, `base/*.part`). | trainer and orchestrator, see reviewer notes | reported |

Known before the audit and now visible in the UI: all three presets show the same time ("about 22 min"), because
the estimate uses fixed overheads. Proposal from the review: measure the overhead per profile from the proof runs,
keep the token-based training term, then `session = ceil(1.25 x estimate + 10)`.

Rejected: "a failed base GGUF conversion aborts the run before training". That is the intended fail-fast: the same
converter is needed for the result, and without a base GGUF the stage runs a vocabulary probe for the same reason.

## B. Dataset studio

| ID | Sev | Finding | Where | State |
| --- | --- | --- | --- | --- |
| B1 | Medium | Undo writes the old revision number back. After a new edit the row reuses a revision that a stale window or an older cleaning suggestion still holds, so the revision check passes and the newer text is overwritten. | `history.go:78-81`; `rowstore.go:321`; `generate.go:594-597` | checked |
| B2 | Medium | One unusable model answer (cut at 4096 tokens, invalid JSON, provider error) ends the whole generate or clean job as failed; rows so far are kept. Withheld answers and malformed rows are skipped instead. | `server/chibi_sensei_generate.go:248-250`, `:435-436` | checked |
| B3 | Medium | An import stops silently at `import.max_rows`; the job ends as succeeded without saying that rows were left out. | `imports.go:815`, `:835-857` | checked |
| B4 | Medium | If the final job write fails (15 s, single connection busy), the job stays `running` without a goroutine and blocks new jobs of that kind until it is cancelled or the server restarts. | `jobs.go:302-313`, `:159-167` | reported |
| B5 | Medium | Long reads hold the single SQLite connection: the checks read every row in one transaction, and saving the goal recomputes every row inside its transaction. Everything else waits meanwhile. | `checks.go:403-449`; `projects.go:326-399` | reported |
| B6 | Low | The storage cap counts the database file, which never shrinks; once the cap is reached, deleting rows does not help. Source documents do not check the cap at all. | `store.go:54-62`; `server/chibi_sensei_service.go:530-541`; `server/chibi_sensei_data.go:170` | checked |
| B7 | Low | Fixes from a clean job are not re-validated against changed labels; delete-preview tokens keep full id lists; a slow subscriber loses events without resync; a clean job can outlive its deleted project. | see reviewer notes | reported |

## C. Local test runtime

| ID | Sev | Finding | Where | State |
| --- | --- | --- | --- | --- |
| C1 | Medium | On a fresh Linux install two model starts (tuned and base in one comparison) build the link directory at the same time without a lock; one can remove the other's directory or fail with "publish link directory". This is the first comparison chat on aurago-test. | `chatrt/links.go:87-96`; `chatrt/native_launcher.go` | checked (no lock), race not run |
| C2 | Medium | An install that finishes after the backend was changed still marks the runtime as installed; the next start then falls back to CPU with a sticky GPU-failure notice. | `chatrt/install.go:152-158`; `chatrt/backend.go:118-126` | reported |
| C3 | Medium | The 2-minute idle timeout runs from the response headers. A long prompt on a CPU can take longer before the first token and then fails as "generation failed". | `chatrt/client.go:23`, `:126-145` | reported, needs a run |
| C4 | Medium | A changed context size or backend does not restart a running model; the old values last until the idle stop. | `chatrt/acquire.go:133-135` | reported |
| C5 | Low | GPU use counts as verified when the log contains "offloaded", also for "offloaded 0/N layers"; every GPU start error sets the sticky fallback; a verify timeout is cached as "not installed"; a cancelled install reports `download_failed`; a stop that times out frees the slot although the process may live. | `llamacpp/server.go:40-50`; `chatrt/acquire.go:202-234`; `chatrt/install.go` | reported |
| C6 | Low | On Linux and macOS a hard kill of AuraGo leaves `llama-server` running (Windows has a job object). | `chatrt/process_other.go:7-16` | reported, documented |

## D. Frontend

| ID | Sev | Finding | Where | State |
| --- | --- | --- | --- | --- |
| D1 | Medium | Errors of archive, restore and delete in the project list vanish at once: the handler sets the error and then calls `refresh()`, which clears it first. | `chibi-sensei-projects.js:222`, `:243-247`, `:265-269` | checked |
| D2 | Medium | The Kaggle log of a running run never refreshes: it is loaded once per run. | `chibi-sensei-run.js:658` | checked |
| D3 | Medium | Every poll tick (2.5 s) rebuilds the job strip and the run list, so keyboard focus is lost and screen readers re-read the progress. | `chibi-sensei.js:459`, `:471`; `chibi-sensei-data.js:191-194`; `chibi-sensei-run.js:420-431` | reported |
| D4 | Medium | The table is emptied and reloaded on every row event, without debounce: flicker during generation and cleaning. | `chibi-sensei-table.js:337-338`, `:284` | reported |
| D5 | Medium | After a change in another window, saving a preset or override in Training fails with "changed in the meantime" on every retry; there is no reload path as in the Goal step. | `chibi-sensei-training.js:512`, `:661` | reported |
| D6 | Low | The Training hint stays at "Sensei is checking what the run needs" when the preflight failed or was never loaded. Seen in the walk-through. | `chibi-sensei-steps.js:79`; `chibi-sensei-training.js:739` | checked on screen |
| D7 | Low | A finished run still says "Läuft seit ...": the label ignores the terminal state. | `chibi-sensei-run.js:501-507` | checked |
| D8 | Low | No plural handling: "1 Beispiele", "1 Antworten sind sehr kurz.", "1 Beispiele sind exakte Duplikate." | `ui/lang/chibi_sensei/*.json` (`footer.examples`, `check.short_answer`, `check.duplicates`, `projects.rows`) | checked on screen |
| D9 | Low | A checks error of one project shows in the next project; the live stream state is never shown (the `too_many_streams` text is unreachable); a read-only switch during an answer says "stopped by you"; only the 20 newest runs can be tested; `streaming_unsupported` has no text. | see reviewer notes | reported |

## E. User experience (from the walk-through and the texts)

- **E1 Preflight wall.** The first visit to Training shows "Punkte, die den Start verhindern: 15" in three columns.
  Each title states the fulfilled condition ("Die Kaggle-Integration ist eingeschaltet") next to "Verhindert den
  Start", which reads as a contradiction. Better: one "Kaggle einrichten" card with the one enable action while
  Kaggle is off, the single items collapsed, and blocked items worded as what is missing.
- **E2 Presets.** Same time on all three cards, plus lines such as "Lernrate: 0.00005" and "Batch: 1 x 1" on the
  default view. Keep time, examples and split; move the rest under "Erweitert".
- **E3 Disabled without a reason.** "Mit Sensei erzeugen" and "Mit Sensei bereinigen" are greyed out with an empty
  tooltip when no generator model is available (`chibi-sensei-data.js:477-482`).
- **E4 Goal.** The hint says "Wähle zuerst ein Rezept und ein Basismodell und beschreibe die Aufgabe" although a
  recipe and a model are preselected; only the text is missing. The red "Beschreibe zuerst die Aufgabe" shows on an
  untouched field.
- **E5 Placeholders for missing features.** The Sensei-chat line in every step's panel, the disabled "Hugging Face
  - Später" button, a "Hugging Face" source filter no row can have, and the Use step.
- **E6 Layout.** The content does not use the window height: the table and the chat scroll inside a short box while
  a blank band stays below. In a small window the Sensei bar takes about a quarter of the height and pushes the
  chat input out of view.
- **E7 Filters.** Three dropdowns all read "Alle" with no label; the sort label is cut off ("Reihenfolge des Hinzu").
- **E8 Dead ends.** Training without data has no "Zu den Daten" button; a failed project list has no retry; "Im
  Chat ausprobieren" explains its disabled state only in a tooltip; removing a source document asks nothing;
  upload and packaging show no size or estimate.
- **E9 Small visual flaws.** The "Empfohlen" badge loses its background on an unselected card; the flag chip sticks
  to "Von Hand" without a gap; the "Beispiel hinzugefügt" notice covers toolbar buttons; the Sensei primary button
  says "Mit Deinem Modell chatten" while the chat is already open.
- **E10 German texts.** Eight wording fixes are listed in the frontend review (for example `runtime.install_ask`
  has an agreement error; "Gedächtnis des Modells" for the context).

## F. Security

No critical and no high finding. Every fix claimed in the P2 and P3 plan records was found in the code.

| ID | Sev | Finding | Where |
| --- | --- | --- | --- |
| F1 | Medium | Starting a training run needs only the desktop write scope. A bearer token without the admin scope can spend the operator's Kaggle GPU quota and send a dataset to Kaggle once an admin has enabled Kaggle. The browser session is always admin, so this concerns API tokens. | `server/chibi_sensei_runs.go:69`, `:120` |
| F2 | Medium | Missing limits: source documents skip the storage cap (checked), the number of projects is unlimited, import jobs have no global cap and read their file outside the read semaphore. | `server/chibi_sensei_data.go:170`; `projects.go:127`; `server/chibi_sensei_files.go:247-255` |
| F3 | Low | File imports resolve admin-configured media mounts before the workspace, so content outside the workspace can enter a dataset that a run uploads to Kaggle. | `server/chibi_sensei_files.go:30`; `internal/desktop/service_media.go:29` |
| F4 | Low | The runtime key is sent to whatever answers `/health` on the chosen loopback port (local race). | `chatrt/native_process.go:113`; `chatrt/client.go:113` |
| F5 | Low | Applying clean suggestions without a list accepts every fix (API callers only); signed URLs are not redacted in notebook log text; projects are not separated per token (by design). | `server/chibi_sensei_generate.go:529-533`; `kaggle/logs.go:113` |

Hardening ideas: with login disabled every LAN client reaches the admin routes; hashed and fully pinned trainer
requirements; an absolute path for `nvidia-smi`. Accepted and documented: `llama-server` parses the GGUF natively
without an OS sandbox.

## G. Outside the app: embeddings on Linux

- **G1 (Medium for AuraGo).** Confirmed in the code: the native llama.cpp path of the embeddings uses the same
  archive and unpacker as the test runtime but has no link step. The unpacker skips links
  (`internal/onnxrt/assets.go:691-696`), the child cannot load `libllama*.so.0`, and the embedder notices only
  after its 2-minute health wait (`internal/embeddings/llama_embedder.go:241-264`). It affects Linux installs that
  run local embeddings without the Docker sidecar. Settle it with
  `AURAGO_GRANITE_INTEGRATION=1 go test ./internal/embeddings -run TestLlamaCPUIntegration` on Linux.

## H. Optimization

Quick wins (small effort):
1. Emit run and job updates only on change and poll less while the event stream is open: about 80 % fewer
   requests during a run, and D3 goes away.
2. Debounce the table reload and keep the rows until the answer arrives (D4).
3. Read the Kaggle log less often: the whole log (up to 16 MiB) is downloaded every 60 s, so traffic grows with
   the square of the run time. Cache the Kaggle identity for five minutes (halves the status calls).
4. Cap the base evaluation by time and charge it once (A2): 10 to 25 minutes more training for Qwen.
5. Cache a successful runtime verification per process: each model start re-hashes the archives and every file.
6. One query instead of up to 200 for the suggestion list; one `IN` query per chunk for duplicate checks.

Medium effort:
7. Time-aware learning-rate schedule (A8) and a time estimate from measured values.
8. Page the checks outside a transaction and batch the recompute (B5).
9. Stream the import file instead of holding about three copies in memory.
10. Keep the best adapter by validation loss; save before the tuned evaluation (A3).

## I. Tests

Run on `main`, Windows, no browser or real-runtime gates set.

- All green: `go vet` (chibisensei, llamacpp, kaggle); `go test` of chibisensei, chatrt, trainer, kaggle, llamacpp
  (236 top-level tests, 5 gated skips); `internal/config` (459); the Chibi and Kaggle subset of `internal/server`
  (51 pass, 7 browser or real-runtime tests skipped); the Chibi tests in `./ui` (10); the node model test (244
  checks). Three repeated runs of the chibisensei tree showed no flaky test.
- Not run: the race detector (cgo is off and there is no C compiler on this machine), so concurrency findings such
  as C1 and B4 have no tool evidence either way. `go build ./...` over the whole repository did not finish within
  the time limit; the Chibi packages, `internal/server` and `./ui` each build in seconds.
- Coverage: chibisensei 80.9 %, chatrt 73.8 %, trainer 98.1 %, llamacpp 79.6 %; the 18 handler files 71.0 % on
  average. Weak spots: `chibi_sensei_kaggle.go` 28 %, `chibi_sensei_jobs.go` 59 %, and the native runtime code
  (`Launch`, `startServer`, `Chat`, `Stop`, `writeArchiveLinks` at 0 %), which only the gated real-runtime tests
  reach.
- Gaps that match findings above: the link step under two parallel starts (C1), a model process that dies during
  start or chat, cleanup with a transient Kaggle error (A4), a 403 during a live run (A1), `CancelProject`,
  `persistProgress` with a failing write (B4), bulk selection with stale ids, restart while waiting for the Kaggle
  dataset, `Reseed` after edits.

## Remediation (2026-11-29, branch `fix/chibi-sensei-audit`)

Fixed, each with tests, after two review rounds (dataset: no finding; runtime: 4; Kaggle and trainer: 6, all fixed):

| Area | Fixed | Commit subject |
| --- | --- | --- |
| Kaggle run | A1, A4, A5, A6, A10, A11, A12, A13, the time estimate, F1, the URL redaction of F5; A7 as a flag (`cancel.remote_stop_unconfirmed`), no session id is available to stop a session | "Kaggle run fixes ...", "review fixes for the Kaggle run and the trainer" |
| Trainer | A2, A3 (non-fatal tuned evaluation, files of a failed run, adapter rescue), A14, and of A15 the evaluation-loss deadline and the pip timeout | "trainer keeps the training window and the trained model" |
| Dataset studio | B1, B2, B3, B4, B5 (paged checks read only), B6, F2, the accept rule of F5, the label re-check of B7 | "dataset studio fixes ..." |
| Test runtime | C1, C2, C3, C4, C6, and of C5 the fallback, caching, cancel code and slot counting; F4 as an alive check | "test runtime fixes ...", "review fixes for the test runtime" |
| Frontend | D1 to D9, E1 to E10 | "frontend fixes ...", "clearer guidance, layout and texts ..." |

Proven beyond the Windows test runs: the runtime package on a Linux host (cross-compiled test binary on aurago-test:
the instance-replacement tests 100 times each, the whole package three times, the parent-death signal and the
concurrent link step), and the real frontend in Chrome (browser smoke test and a 24-view walk-through, no script
error, no failed request).

Not proven: every change to `trainer/chibi_train.py`. The script's self-test (15 checks) and the dry run cover them;
no Kaggle run was possible. Before relying on them, one proof run per base model should show an unchanged healthy
run, the `base_eval_budget` line, and a training window of at least the training budget.

Deferred on purpose:
- A8 (learning-rate schedule on a time stop), A9 (truncation of long rows) and the rest of A15 (rebucketing, the
  decode fallback, pinning `transformers`, log events beyond 200 per read, crash leftovers): they change training
  behaviour and need a proof run.
- The "offloaded" check of C5 in `internal/llamacpp`: shared with the embeddings, needs real GPU logs.
- F3 (imports from media mounts) and the per-token separation of projects: design decisions, not bugs.
- G1 (embeddings on Linux): outside the app, proposed as its own task.
- The rest of B5 (recompute inside the goal save) and of B7 (token size, event resync, a clean job that outlives its
  project).

Known after the fixes:
- The base evaluation now protects the whole training window, so with many evaluation samples the base answers can
  be shortened (`eval_samples_shortened`) where the old code shortened the training instead.
- A run or plan token that is open across the upgrade fails on the changed profile hash; do not upgrade while a run
  is active.
- `TestParseKernelLogStreamKeyFloodIsLinear` (a 5 s bound, unchanged by this work) fails when the machine is at
  full load and passes alone.
- In a 900 x 640 window the chat's message field stays visible and the conversation is reached by scrolling.

## Not covered by this audit

- No real Kaggle run and no real training: the trainer findings rest on reading the script, and A2, A7 and A8 need a
  run to measure.
- macOS, Vulkan and CUDA for the test runtime, and the Docker image.
- The 14 non-German, non-English locales; `de.json` was only searched, not read in full.
- The live app on aurago-test was not clicked through (it needs the user's login); the walk-through used the real
  frontend and handlers on a test server with a simulated chat runtime.
