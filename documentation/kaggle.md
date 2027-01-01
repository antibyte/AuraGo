# Kaggle and the Notebook IDE

AuraGo provides one Kaggle account per installation, seven native agent tools and the **Kaggle** Desktop app. The app and chat use the same services, grants, project files and durable job receipts.

To count locally managed projects in chat, ask for `kaggle_runtime` with `operation=projects`. It reads the local project list without contacting Kaggle or starting a kernel. The tool returns `status: success` and an empty `projects` array when there are no projects. Only `save_notebook` needs `notebook_json`.

## Setup

1. Open **Configuration → Kaggle** (`/config#kaggle`). Enable the integration and save the policy with the main configuration Save button.
2. Store a current Kaggle API token with **Save credentials**. Alternatively select **Legacy credentials**, save the username in configuration and store the legacy key. Blank secret fields retain existing values; the separate delete action removes a secret.
3. Test the saved credentials. The test reads account identity/quota only. It does not create, publish, execute or submit anything.
4. Enable only the required capabilities. The integration and local runtime start disabled; Kaggle starts read-only. Downloads additionally require filesystem writes. Python and writable Docker access are required for local kernels.

Secrets live in the encrypted Vault (`kaggle_api_token`, `kaggle_legacy_key`, opaque upload receipts under `kaggle_upload_`). They are registered for scrubbing and excluded from Python export. AuraGo never imports credentials from user home directories, exposes them to the browser or mounts them into a kernel. There is no OAuth flow or Kaggle chat-provider registration.

## Resource workspace

The sidebar groups the app into **Home**, **Discover** (Datasets, Models, Notebooks, Competitions, Benchmarks and Forums) and **Workshop** (Projects, Jobs and API console). On a window 559 px wide or narrower, a bottom bar offers Home, Search, Projects, Jobs and More. Browse pages filter with chips and a sort menu, show the result count and load more results with **Load more**. A failed refresh keeps the results on screen with **Not refreshed.** and a **Try again** button. Item pages load each tab when it is first opened and offer **Download to project** and **Open on Kaggle**. The **API console** lists every Kaggle operation with its exact field names; **Request as JSON** shows the request before it is sent. Deletion dialogs name the item before you confirm.

**Projects** hold imported notebooks, selected datasets and downloaded results. Images, tables, Markdown, JSON and text files open in a preview; the text preview shows only the first 200 KiB. The file list shows **Name**, **Type**, **Size** and **Changed**, and sorts when a column header is clicked. Each file's actions menu offers **Save to this computer**, **Submit to a competition** and **Delete**; notebooks open in the editor. The **Jobs** page filters by **All**, **Running**, **Needs attention** and **Finished**, groups rows by day and labels each job, for example **Done**, **Failed** or **Unclear**. The jobs tray button shows how many jobs are active. Results of actions appear as toasts, and errors stay until dismissed. The sidebar shows the Kaggle connection state and links to the Kaggle settings.

In the top bar, `/` moves to the search field, Escape clears it or moves focus to the view, and Alt+ArrowLeft goes back. Creation dialogs keep invalid input and show the error next to the field; required fields are marked. Actions that fail inside a dialog keep the typed input. Closing a dialog returns keyboard focus to the control that opened it.

| Area | Supported scope |
| --- | --- |
| Datasets | Search, metadata, file/version listing, download, upload, private creation, metadata changes, new versions, publication through metadata and deletion. |
| Models | Search, model/variant/version metadata, uploads/downloads, creation, changes and supported deletions. |
| Notebooks | Search/import, editable copies, revisioned local saves, whole-version Kaggle saves/runs, status, logs, outputs, publication and deletion. |
| Competitions | Overview/rules/pages, files, leaderboard, limits, downloads, file submission and pinned notebook-version submission, result status. |
| Benchmarks | Task creation/updates/publication, model selection, scheduling, quota/status/log/output access and tracked-run cancellation. |
| Forums | Read-only forums, topics and comments. |

Competition rules and participation requirements must be accepted by the user on Kaggle. Organizer administration, forum posting and unsupported benchmark deletion are not exposed. Benchmark scheduling accepts one task and one model per durable job; benchmark agent execution is outside this integration.

## Permissions and limits

Remote capabilities are separately controlled by `allow_download`, `allow_create`, `allow_update`, `allow_publish`, `allow_delete`, `allow_submit`, `allow_remote_execute`, `allow_gpu`, `allow_tpu` and `allow_internet`. Local execution is controlled separately by `kaggle.local.enabled`, `kaggle.local.allow_execute` and `kaggle.local.allow_internet`. Read-only blocks remote changes and both execution modes. Project editing remains possible when filesystem writes are granted. Existing global agent, Desktop and Docker gates remain authoritative.

Writes are restricted to the authenticated owner unless `allowed_owners` explicitly includes another owner. Public creation and changes to existing public resources require publication permission. New resources default to private where supported; deleting old dataset versions also requires deletion permission. The granted agent operations need no extra per-action confirmation, subject to the existing global action policy.

`allowed_machine_shapes` (default empty) lists the Kaggle machine shapes a notebook run may request with `machineShape`; the known names are `NvidiaTeslaT4` and `NvidiaL4`. A run that names a shape must also set `enableGpu: true`, and `allow_gpu` must be granted. Unknown names are removed when the configuration loads. Custom compute images (`dockerImage`) stay unsupported.

| Default | Limit |
| --- | --- |
| One transfer | 2 GiB |
| Total managed project storage | 10 GiB |
| Concurrent remote compute | 1 job |
| Kaggle notebook run | CPU, no internet, up to 60 minutes |
| Local sessions | 1 |
| Local session resources | 2 CPU cores, 4 GiB RAM |
| Local idle timeout | 15 minutes |
| Local cell deadline | 30 minutes |

The limits are configurable. The configuration editor rejects values above 300 seconds per request, 720 minutes per remote run, 8 local sessions, 240 minutes idle and 720 minutes per cell before saving; these maxima match backend normalization. Transfers stream into temporary regular files, enforce actual byte/disk budgets, then publish atomically. Destination collisions are refused. Replacing a notebook with a verified revision counts its new size toward the storage limit. The disk still needs space for the staged copy and the free-space reserve.

In **Projects**, open the file's actions menu and choose **Delete**, then confirm in **Delete file?**. Only that copy is removed from the project. If the file changed since the list loaded, the list reloads and nothing is deleted; choose **Delete** again to confirm. AuraGo refuses the delete while a notebook kernel session for that file is active, so stop the kernel first. Projects managed by Chibi Sensei show **Managed by Chibi Sensei** and cannot be changed here. Deletion requires the integration to be enabled, Kaggle and the Desktop not read-only, and filesystem writes allowed. Paths cannot traverse projects or access symlinks/special files. ZIP archives are kept opaque, never implicitly extracted. Redirected storage requests carry no Kaggle authorization or cookies.

## Local Python versus Kaggle execution

**Local Jupyter kernel** starts an AuraGo-managed container from the notebook page. **Start kernel** opens **Select project files**, where you pick the files to copy into the session. Running a cell or **Run all** without a kernel opens the same dialog. Python cells share variables until restart, stop, revocation or idle expiry. Shift+Enter runs a code cell and moves to the next cell; on the last cell it adds a new one. **Run all** stops when a cell fails, times out or loses output; inspect the error before continuing. **Interrupt** stops the current cell and drops the queued cells. An interrupted cell shows **Run interrupted**, which is not a failure. **Restart kernel** also drops queued cells. **Stop kernel** releases the local session and its variables; start again to select different files. After an initial Docker outage, an explicit start retries cleanup. The agent can stop a session through `kaggle_runtime.stop`; disabling local execution stops affected sessions. Internet is independently opt-in (`internet: true` for an authorized runtime start); the Desktop's normal start is offline.

The notebook bar has a back link to the project, **Save**, **More actions** (**Export**, **Add Python cell**, **Add Markdown cell**, **Clear all outputs**, **Restart and run all**, and **Stop kernel** while a kernel runs), the kernel status, which shows **Start kernel**, **Kernel ready**, **Starting**, **Running** or **Stopping**, and **Run all**. **Interrupt** appears only while a cell runs. **On Kaggle** opens **Run on Kaggle**. The status line shows **Saving…**, **Not saved** or **Saved**, and a cell can clear its own output. Ctrl/Cmd+S saves. Escape first leaves the cell; pressed again, it leaves the notebook for its project. Moving or deleting a cell keeps the keyboard focus on the affected cell. An empty notebook shows **This notebook has no cells yet.** with **Code** and **Text** insert bars.

Edits and outputs are saved as browser drafts after a short pause and flushed on close. Larger drafts use IndexedDB. If the browser cannot store a draft, a persistent warning advises you to export the notebook. Use **Save** for a revisioned project copy. A save that is on its way when the window closes still finishes.

If another window or the agent saved the notebook in the meantime, a line above the cells says so and stays until you choose. **Keep my version** saves your content over the newer one. **Load the saved version** drops the unsaved changes of this window; it asks first if there are any. The same line appears when a recovered draft is based on an older version. **Export** keeps a copy of your content before you decide.

Outputs received during a save remain unsaved until a later save includes them. Editing a cell during its prerequisite save prevents that execution, so an older saved source cannot masquerade as the current draft. A successful save retires the unchanged recovered draft without removing newer work from another window. If Docker cannot confirm container removal, cleanup remains pending and retains its session slot until a retry succeeds.

**Run on Kaggle** sends the notebook as it is shown now and runs it from top to bottom on Kaggle. The dialog asks for a title of 5 to 50 characters and shows the resulting `kaggle.com/code` address. It also sets the owner when several are allowed, the visibility (private by default; public only when publishing is allowed), the GPU, TPU and internet switches when the policy grants them, a GPU type when GPU is allowed (**NVIDIA T4 (16 GB)** or **NVIDIA L4 (24 GB)**), and the Kaggle data sources you add explicitly. Local variables and files you did not select are not sent. The agent's `save_kernel` uses `kernelExecutionType: QUICK_SAVE` (save without execution) when the field is omitted; `SAVE_AND_RUN_ALL` runs the whole version and needs `allow_remote_execute`. The Desktop always sends `SAVE_AND_RUN_ALL`. Interactive remote Kaggle cells are unsupported.

For a notebook with missing cell IDs, `load_notebook` also returns `cell_ids` in document order. Explicit IDs take precedence over generated IDs. A missing ID uses `cell-N` for zero-based position N and the first free numeric suffix on collision. A file with duplicate explicit IDs must be corrected before execution.

The IDE preserves nbformat 4 metadata, unknown fields, attachments and original output bundles. Saves require the current content revision. A conflict preserves the local draft for export; it never replaces a newer server revision. Each output carries session, notebook revision, cell and execution identity. Edited content does not receive late output. HTML is sanitized and displayed in an opaque sandboxed iframe; JavaScript and widget extensions remain inert while their original data survives export.

Closing a window detaches observers and timers. Jobs continue, and local sessions remain available until their idle limit. Backend shutdown removes owned containers and loses variables. After restart AuraGo reconciles known remote references and marks interrupted uncertain operations explicitly. Neither reconnect nor restart automatically reruns code. SSE replay retains at most 10,000 events/64 MiB; an expired replay window is reported rather than silently appearing complete.

### Cancellation and uncertain outcomes

Wait for a tracked notebook run to finish before saving another version of the same notebook. Kaggle status describes the latest session. AuraGo checks the current version before attributing a terminal result. A missing version, a superseding save or an unresolved version check at timeout leaves the job `unknown`.

On the **Jobs** page, a completed notebook run has **Open output**, which opens the notebook's **Output** tab at that run's version. Files there download into a project at that version. If the version is no longer current, the tab says so and offers **Show the current version**. A download without a known version asks **Which version?** for a numeric version.

Mutations are never retried after a lost response. An optional 32-hex request `id` binds the account and canonical arguments; repeating it returns the existing receipt. `unknown` remains visible and retains a remote compute slot when applicable. Do not create a replacement job merely to hide uncertainty.

An administrator can use **Release slot** on the **Jobs** page for an `unknown` receipt, but only when `status.can_resolve_unknown` is true. The dialog keeps **Release slot** disabled until the box **I checked on Kaggle that the job is no longer running.** is ticked. This changes only the local status to `resolved_unknown`: it does **not** stop a Kaggle job or establish success/cancellation. The original account, request, idempotency key, result and error remain intact, and the release emits a job event. Repeating the release returns the same receipt; other job states cannot be released this way. The action works with Kaggle disabled/read-only, without credentials or network access. There is no automatic release or agent-tool equivalent.

Benchmark cancellation uses recorded run IDs only. Its request is durably claimed before sending, and completion requires a remote terminal state. A configured remote timeout requests cancellation of a tracked benchmark run. Failed/uncertain cancellations remain visible and are not automatically repeated.

A cancellation sent through any interface claims the same run. A completed cancellation command acknowledges the request only. Check the original job for the final outcome.

Remote cancel buttons show a disabled reason when credentials or global network access are missing. Local job cancellation stays available; administrative cancellation does not require Kaggle execution/write grants to remain enabled.

The pinned SDK's `SaveKernel` response does **not** promise a `kernelSessionId`, while its cancellation endpoint requires one. AuraGo does not derive or guess that ID from a kernel ID or version number. A notebook run without a known session ID shows **Stop on Kaggle**, a link to the notebook on Kaggle, with the hint that AuraGo does not know the session of this run and it can only be stopped on Kaggle. If a session ID is supplied, AuraGo can request cancellation and follow the confirmed state. Notebook timeouts are also sent in the run request. This upstream limitation must not be presented as automatic cancellation support.

## Agent and HTTP contracts

Tools: `kaggle_datasets`, `kaggle_models`, `kaggle_notebooks`, `kaggle_competitions`, `kaggle_benchmarks`, `kaggle_forums`, `kaggle_runtime`. The six platform tools take a fixed `operation`, its `parameters`, optional idempotency `id`, and `project_id`/`file` for transfers. Operation-specific structures with incompatible shapes use JSON strings in the agent schema; the backend decodes and validates the selected SDK structure. Successful uploads return `upload:<job-id>` references, never storage tokens.

The runtime tool manages projects, revisioned notebook files and local sessions. `events` takes an `after` cursor and returns up to 100 events plus `next_cursor` and `gap`; use it to observe local cell output in chat. `read_file` returns a bounded UTF-8 preview. `jobs` returns durable remote receipts. All external results pass the agent's existing protection/isolation path.

HTTP routes under `/api/kaggle/` include `status`, `capabilities`, `test`, `quotas`, `operations`, `runtime`, `projects`, `jobs` and `events`. They use existing Desktop authentication/scopes and browser CSRF rules. POST operation classification is semantic: Kaggle also uses POST for reads. Credential changes require global administrator permission. Notebook PUT uses `If-Match` or create-only `If-None-Match: *`. For local deletion send `DELETE /api/kaggle/projects/{id}/files/{name}` with the listing's quoted `stamp` in `If-Match`. The server returns 428 for a missing precondition and 409 for a changed file. Each Desktop window shares one event stream initialized from `status.event_cursor`. SSE supports `Last-Event-ID` and rechecks credentials during long connections.

`POST /api/kaggle/jobs/{id}/resolve-unknown` accepts `{"confirmed_inactive":true}`. It requires Desktop write access (`desktop:write` or `desktop:admin` for tokens) **and** global `admin`; authenticated browser owners use the existing admin identity and same-origin CSRF check. `status.can_resolve_unknown` exposes this capability. Missing confirmation returns 400, a missing receipt 404 and any state other than `unknown`/`resolved_unknown` 409. It performs no Kaggle request.

State is held in `data/kaggle.db` and `data/kaggle/projects/`. The database is part of the existing protected SQLite inventory and backup handling. Upload receipt secrets remain in the Vault. Preserve both the project files and normal encrypted Vault/database backups when migrating an installation.

Chibi Sensei uses two in-process helpers that are not agent tools or HTTP routes: a read of its own notebook's session log (download grant and filesystem write, own account only, no job receipt and no project file, at most 16 MiB, scrubbed) and the removal of its staged project files.

Answers never carry download URLs. File listings (notebook session output, dataset files, competition files, submissions) return file names only, and any URL that would grant access by itself is removed from results, job receipts and logs. To get a file, use the matching download operation: it stores the file in a project and reports the project, the file name and the size.

## Runtime delivery and verification

`internal/notebooks/docker.go` pins the published runtime OCI index `ghcr.io/antibyte/aurago-kaggle-notebook@sha256:591a7ef45ba78931aa9468bb55957c2918d7fefb271aeb70d734d12e0ca60eac` (protocol tag `protocol-1-20261026`). Inspection, pulling and container creation use this exact digest; a missing or failed image never falls back to a tag. Its Dockerfile uses the 2026-10-26 scipy-notebook multiarch OCI digest `sha256:0698ec1bc3ecf0ff30e571af74816459f1a2947b560236af0d28e13900a3b296`. Each session uses UID/GID 1000:100, a read-only root, dropped capabilities, no-new-privileges, CPU/RAM/PID limits, bounded private tmpfs, no published port and no host or Docker-socket mounts. A fixed `jupyter_client` bridge communicates over Docker exec attach with bounded JSON frames.

The existing Docker publication workflow builds and smokes amd64/arm64 before publishing/signing the notebook image. Manual dispatch can select `kaggle-notebook`; normal release tags include it. The image must be published before an installation can pull it. Bump the runtime image tag when the bridge protocol/image changes, verify the workflow signature and both platform manifests, then update the runtime index digest; do not silently replace a published contract. The full Desktop resources remain part of the backend's version-bound asset package.

Useful checks:

```sh
python scripts/generate-kaggle-contracts.py --check
go test ./internal/kaggle ./internal/notebooks ./internal/config
go test ./internal/server ./internal/agent ./internal/tools -run Kaggle
docker build -t aurago/kaggle-notebook:test deploy/docker/kaggle-notebook
python scripts/test-kaggle-runtime.py --image aurago/kaggle-notebook:test
# Optional real Docker manager and browser fixtures:
AURAGO_KAGGLE_DOCKER_SMOKE=1 AURAGO_KAGGLE_TEST_IMAGE=aurago/kaggle-notebook:test go test ./internal/notebooks
AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run 'TestKaggle.*Browser'
AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run Kaggle
# Linux:
go test -race -p 1 ./internal/kaggle ./internal/notebooks
node scripts/build-ui-bundles.js --check
```

Training contracts and the manual router live in agotrain; follow [training.md](training.md) for sequential source/training pins. Fixture tests establish request formats, state transitions and permissions. Actual Kaggle writes require dedicated test resources and credentials; public submissions are never an automatic CI smoke.

Sources: [Kaggle API](https://www.kaggle.com/docs/api), [official notebook client documentation](https://github.com/Kaggle/kaggle-cli/blob/main/docs/kernels.md), [official SDK](https://github.com/Kaggle/kaggle-sdk-python), [Jupyter client API](https://jupyter-client.readthedocs.io/en/stable/api/jupyter_client.html). Contract generation pins `kagglesdk 0.1.38` and verifies its wheel SHA-256; no Kaggle CLI is installed at runtime.
