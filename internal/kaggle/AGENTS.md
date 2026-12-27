# Kaggle platform integration

## Purpose

Native Kaggle resource access, permissions, bounded transfers and durable operation receipts shared by agent and Desktop.

## Ownership

This package owns the Kaggle API contract. `internal/notebooks` owns local notebooks and kernels; server owns HTTP authentication and lifetime. This contract also binds config, agent, UI, release and training integration.

In-process caller: Chibi Sensei drives Kaggle only through `internal/server/chibi_sensei_kaggle.go` (its `KaggleDriver`), with the server's snapshot access. It gates mutations before `Execute`, uses `RemoveFile` only for files it staged and `ReadKernelLog` only for its own run notebooks; see `../chibisensei/AGENTS.md`. `RefreshNotebook` shares the monitor’s account and version checks, persists the live receipt and returns read errors while the job remains active.

## Local Contracts

- Passive status checks the secret for the selected mode and requires a username for legacy credentials. Only the explicit test proves connectivity.
- Fixed API operations come from the pinned official SDK. HTTP POST is not a mutation classification. Never expose an arbitrary service, URL or raw authenticated request.
- Secrets come only from the Vault. Register before network access; never export tokens, signed storage URLs or local paths to the model or browser.
- `cleanOutput` is the only path from a Kaggle answer to `Result.Data` and to a stored job result. Beyond the credential keys (`token`, `accessToken`, `refreshToken`, `*createUrl*`, `*downloadUrl*`, `*signedUrl*`) it drops the `url` of every file entry (an object with a `fileName`, or an element of a list whose key ends in `files`) and every URL value that grants access by itself: user info, a signing or token query parameter, or a `kaggleusercontent.com` host (`credentialURL` in `output_urls.go`). Inside longer text such a URL becomes `[download URL removed]`. File listings (`list_kernel_session_output`, `list_dataset_files`, `list_data_files`, submissions) therefore return names without download URLs; files leave Kaggle only through the `download_*` operations. Kaggle page links (`https://www.kaggle.com/...`) stay. A new answer shape that carries a download URL under another position needs a rule and a table case in `TestKaggleCleanOutputURLRules`.
- Upload receipts store `kaggle_upload_<job-id>` Vault references in SQLite, never bearer material. The `kaggle_` Python-export denylist covers these slots too.
- Enabled/read-only and operation grants are checked against current configuration. Public mutations additionally require publish; writes default to the authenticated owner. Downloads require local write permission separately.
- Persist admission before mutations. Unknown remote outcomes are never replayed. Repeated request IDs return their original receipt only when the account and canonical request match.
- `Cancel` on a local job ends it `cancelled` with no error unless a mutation may have reached Kaggle, then `unknown` (upload: before the storage PUT `cancelled`, during or after it `unknown`; a transfer that already completed stays `completed`). Only `Cancel` carries the cause `errCancelledByUser`; shutdown and revocation do not read as a user cancel. A request whose context ended before it was sent returns the context error, never an uncertain `APIError`.
- A `running` or `queued` write only changes a `queued` or `running` job.
- When a poll has verified an account other than a `remote_running` or `cancel_requested` job's account, the job ends `unknown` ("This run belongs to the previous Kaggle account ...") for administrator resolution. A failed identity read changes nothing.
- `Job.Subject` (`subject` in job JSON and events) is derived at read time from a fixed whitelist of the stored request (`subject.go`): reference, title, project file, project ID, run flag. Never add tokens, contents, descriptions or URLs; strings are capped at 200 runes. A new durable operation needs its case there and in `TestKaggleJobSubject`.
- An explicit administrator confirmation that no remote execution remains may atomically change only `unknown` to `resolved_unknown`. This releases its compute slot without claiming success or cancellation; preserve the account, request, idempotency binding, result and error. Update the timestamp and emit one job event; repeats return the existing receipt. This local cleanup needs no Kaggle credentials/network, survives disabled/read-only policy, and is never an agent tool operation.
- Claim the original run atomically before any catalog, Jobs, runtime or timeout cancellation. Keep command acknowledgements separate. A stale poll cannot revoke a claim and an uncertain response cannot trigger a replay. Benchmark cancellation accepts only recorded run IDs. SaveKernel does not promise a session ID: offer the Kaggle website when cancellation cannot be addressed safely, never infer a session from a kernel/version ID.
- Wire enums use SDK names (`QUICK_SAVE`, `SAVE_AND_RUN_ALL`). Structured benchmark slugs and run-ID wrappers are validated against the pinned SDK; heterogeneous agent fields use JSON strings decoded before validation.
- Nonempty dataset metadata errors fail the operation even on HTTP 200. Keep raw error contents out of job messages.
- Local project quota counts committed bytes. Credit a replaced file only after checking its revision under the file lock. Preserve the physical staging reserve. Desktop deletion uses a listing stamp through `DeleteFileVersion` with live write grants. The trusted `RemoveFile` helper remains internal to cleanup.
- `filesMu` is never held while bytes are transferred. `WriteFileVersion` checks policy, revision and quota and creates the staging file under the lock, copies without it, then re-checks policy, revision, target type and quota under the lock before the rename. Running staging files (`Service.staging`) do not count in these two quota checks, so parallel transfers can stage more than `MaxStorageMB` but never publish past it; the 64 MiB free-space reserve is also checked while writing.
- `NewService` removes leftover staging files once: regular files named `.transfer-<32 hex>` that are direct children of a project directory.
- Downloads stage bounded regular files and publish atomically. Storage redirects are uncredentialed and SSRF-checked. Never extract an archive implicitly.
- Scope is datasets, models/variants/versions, notebooks, competition participation, benchmark tasks and read-only forums. Unsupported benchmark deletion is absent.
- `kaggle.allowed_machine_shapes` is the only gate for `save_kernel.machineShape` (the SDK has no enum). `NormalizeKaggleConfig` keeps the names of `config.KaggleMachineShapes` in canonical spelling and order; `CheckGrants` requires a listed name, `enableGpu: true` and `allow_gpu`. `dockerImage` stays refused. `WithConfigSnapshot` copies the list and `intersectConfig` intersects it, like `allowed_owners`.
- Notebook sessions are addressed by `userName` and `kernelSlug`. A version number is not a `versionLabel` (Kaggle answers 404 "Kernel version with label ... not found"), so AuraGo's own status and log reads send none and read the notebook's latest version and session.
- `save_kernel` answers `ref` as `/code/<owner>/<slug>` (`create_dataset`: `/datasets/<owner>/<slug>`), `get_kernel` and the request slug as `<owner>/<slug>`. `notebookRef` accepts both notebook forms and nothing else; Use the result reference first and fall back to the request slug. Serialize saves for an active or unresolved account and slug. Reconcile untraceable active runs as `unknown` at admission, startup and polling. Confirm terminal status against `get_kernel.metadata.currentVersionNumber`. A superseded version or a version still unverifiable at timeout needs administrator review.
- A `remote_running` or `cancel_requested` notebook job ends when its status read is a `NotFound` (`endMissingNotebook`): the own account's notebook (403) counts as gone only after `notFoundNeeded` (3) not-found answers in a row that span `notFoundSpan` (60 s) once the job is older than `notebookGoneGrace` (2 min); the run of answers lives in the stored result (`not_found_count`, `not_found_since`, so it survives a restart) and any answered status read resets it. The job ends `failed`, or `cancelled` after `cancel_requested` ("The Kaggle notebook no longer exists"). Any 403 or 404 ("No runs found") once the job is older than `remote_timeout_minutes` ends it at once ("Kaggle reports no run for this notebook"). Both store `remote_status` `NOT_FOUND` and keep the rest of the result. Other errors and younger jobs keep waiting.
- `pollRemote` and `ReadKernelLog` read the account name through `cachedIdentity` (5 minutes, keyed by a hash of the credentials, so a credentials change misses); mutations always ask Kaggle themselves.
- `Execute` wraps a grant or policy refusal in `*PolicyRefusal` (same text), so an in-process caller can tell a permanent refusal from a transient failure. A job that failed with HTTP 429 stores `{"http_status":429,"retry_after_seconds":n}` as its result; other failures store none.
- `ReadKernelLog` is the only non-durable download-grant path: download grant, filesystem write and network; owner equal to the authenticated account; `get_kernel_session_logs_stream` (`userName`, `kernelSlug`, `waitForLogsUrlSeconds`, no version) through the raw client request; a storage redirect through `storageFactory`; a sliding 16 MiB tail window (`kernelLogReadCap`) drained up to 128 MiB (`kernelLogDrainCap`), tracking `first` non-whitespace byte for `headByte == '{'` object rejection; scrubbed text and the last `maxBytes`. A running session answers a `text/event-stream` (`data: {stream entry}` events) that replays the log and stays open until the session ends, a finished one a JSON array. The read is bounded by `kernelLogStreamMax` (45 s for request and read) and `kernelLogIdle` (3 s without a byte after the headers); for an event stream the idle end, the overall bound and a transport error return what arrived, any other content type returns the read error, and the caller's own context end is always an error. It writes no job row and no project file. 404, 204 or an empty body mean no log yet (empty, nil); a JSON object body is refused. Do not expose it as an agent operation or HTTP route without a receipt decision.
- Kaggle answers a read of a missing resource with 403 `PERMISSION_DENIED`, not 404, and the same 403 for a foreign private resource. `NotFound` covers both statuses (not an uncertain error). `checkResource` lets `save_kernel` create a notebook on 404, or on 403 only when the slug's owner is the authenticated account; a 403 for another allowed owner stays an error. Other operations keep a failed pre-read as an error.
- `RemoveFile` deletes one regular project file under `filesMu`; a missing file is success; invalid names, symlinks and directories are refused. It applies no policy gate: in-process callers apply their own, and there is no HTTP or agent route.

## Work Guidance

- Keep the curated operation catalog, agent schemas, UI capabilities and training contracts aligned. Upstream SDK snapshots are protocol evidence, not executable runtime dependencies.
- Every background job belongs to the server lifetime; UI disconnection does not cancel it. Revocation prevents publication and new remote side effects.
- Attach `BeginJob` before exposing a service to preserve the host's revocation/publication gate. Keep active receipts beyond the completed-history window; SSE replay is bounded to 10,000 events and 64 MiB.

## Verification

Run the package tests and focused config, server, tools, agent and UI suites. Use local HTTP fixtures for writes; live tests require dedicated test resources.

Cancel, lock scope, account change, staging sweep and job subject: `workbench_fixes_test.go` here, in `internal/notebooks` and `internal/server` (`kaggle_workbench_fixes_test.go`).

Machine shapes, log reads and file removal: `TestKaggleMachineShape*`, `TestKaggleReadKernelLog*` (event stream, JSON stall, caller context), notebook polling `TestKaggleNotebookRef`, `TestKagglePollRemoteNotebookReachesTerminal`, `TestKagglePollRemoteNotebookGone`, `TestKaggleRemoveFilePathSafety`, missing resources `TestKaggleNotFound` and `TestKaggleSaveKernelCreatesWhenKaggleDeniesTheMissingNotebook`, and in `internal/config` `TestKaggleMachineShapes*` and `TestChibiSenseiTrainingConfig`.

Receipt and status checks include `TestKaggleReceiptValidation`, `TestKaggleVersionAndCancellationOrdering`, `TestKaggleMetadataErrorEnvelope` and `TestKaggleStatusUsesSelectedCredentials`.

Output cleaning: `TestKaggleCleanOutputDropsKernelOutputURLs`, `TestKaggleCleanOutputURLRules` and `TestKaggleExecuteListKernelSessionOutputHidesURLs`.

## Child DOX Index

None.
