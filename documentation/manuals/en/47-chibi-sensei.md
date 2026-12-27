# Chapter 47: Chibi Sensei — Training studio for small models

Chibi Sensei is an app on the Virtual Desktop. It walks you through building your own dataset for a small language model in five steps: define the goal, collect and check examples, train on Kaggle, test the finished model locally. The result is a GGUF file you can download.

The dataset, the imports, the checks and the test chat all run on the AuraGo server; only the training happens on a GPU in your own Kaggle account. For that you need a Kaggle account with a confirmed phone number, an API token stored in the Vault, and several grants in the Kaggle integration. The test chat needs AuraGo to download llama.cpp once — only an administrator may confirm that. Without the Kaggle grants the app still works: create projects, import rows, check them, clean them, generate them and export them.

## Opening and starting

| Step | What you do |
| --- | --- |
| 1 | Open the Virtual Desktop in the web interface. |
| 2 | In the start menu you find **Chibi Sensei** under the category **AI & agents**. The window opens maximized. |
| 3 | Sign in. Reading needs nothing more than the sign-in; a training run and the installation of the test runtime need administrator rights. |
| 4 | On the project page click **New project** and define a goal. |

The app only appears when `chibi_sensei.enabled` is set (default: on). If it is switched off, it disappears from the start menu and the API answers with `chibi_disabled`.

**Rights.** Reading needs `desktop:read`, writing `desktop:write`; an API token must carry the matching scope. Only an administrator may **start a training run** and **install the test runtime** — otherwise the server answers with 403 `admin_required`. **Stopping a run** and **Stop models** also work on a read-only desktop.

**Read-only desktop.** With **read-only mode** active (`virtual_desktop.readonly`, web UI: **Config → Apps & workspaces → Virtual Desktop** → Read-only mode) everything readable stays visible: projects, rows, check report, report card, examples, run history and Kaggle log. Nothing can be changed. The chat in the Test step is switched off and says: "This desktop is read-only. You can read the report card and the examples, but chatting is switched off." **Stop models** still works.

**The five steps.** On the left a step rail leads through **Goal**, **Data**, **Training**, **Test** and **Use**. Every step carries a state: **To do**, **In progress**, **Ready**, **Done** or **Blocked** — blocked means that a red dot in the checklist prevents it. On the right sits a guide panel with the mascot **Sensei**: a tip for the current step and a primary button for the next matching step — **Continue to data**, **Check dataset**, **Continue to training**, **Start training**, **Chat with your model**.

## Creating projects

A project consists of a name, a goal text (one paragraph), a recipe and a base model. The project page shows, per project, the number of examples, the chosen model and the progress ("Steps: 2 of 5 finished"). At the top you find **New project**, **Rename**, **Archive**, **Restore** and **Delete**. A project can only be deleted after it was archived; to confirm, you type the project name in. There are at most 200 projects per installation, archived ones included (`too_many_projects`). Archived projects are read-only. Restore a project in the list to edit it.

### The recipes

| Recipe | What the model learns | Typical use |
| --- | --- | --- |
| **Assistant** | Chat rows: an optional system prompt, then alternately user and assistant, ending with the assistant. | A helpful assistant in your own style. |
| **Specialist** | Chat rows for exactly one task: **Classify** (with labels), **Extract**, **Rewrite** or **Text to JSON**. | A small model that can do exactly one thing. |
| **Free training** | Text rows (`{"text": "..."}`). | Further training on plain text. |

A classifier needs at least two labels; you separate them in the **Labels** field with commas ("positive, negative, neutral").

### The base models

Three profiles ship with AuraGo. All three are **verified**: each has completed a full training run on Kaggle with a Tesla T4, and the figures are measured.

| Profile | Parameters | Longest row in training | Default method | Tokens/s on the T4 | GGUF (estimate) | License |
| --- | --- | --- | --- | --- | --- | --- |
| **Gemma 3 270M** | 0.27 B | 2048 tokens | full fine-tuning (LoRA works too) | about 2100 | about 300 MB | Gemma Terms of Use, 2026-04-01 — consent needed |
| **Qwen3.5 0.8B** | 0.8 B | 1024 tokens | LoRA | about 500 | about 900 MB | Apache License 2.0 |
| **LFM2.5 1.2B** | 1.2 B | 2048 tokens | LoRA | about 390 | about 1250 MB | LFM Open License v1.0 — consent needed |

The training length is shorter than the model's context (32,768 to 262,144 tokens). Qwen3.5 0.8B is limited to 1024 tokens, because a longer Qwen row does not fit into the memory of a T4. The learning rates are 0.0002 (LoRA) and 0.00005 (full fine-tuning on Gemma); the LoRA rank is 16. If you do not pick a model yourself, Sensei proposes one — matching recipe, input length and language — and tells you the reason. A profile without a completed training run carries the **Experimental** mark.

### Describing the goal

In the field **Describe the task in one paragraph** you write what the model should do, for whom and in which language. This text is the basis of every generation: Sensei sends it along as the task, and your notes do not end up in the defence area where foreign text lives. For Gemma 3 the system prompt is later embedded into the first user message — that is how the model was trained.

## The Data step

At the top of the Data step sits the toolbar **Dataset tools**: **New example**, **Import file**, **Add document**, **Generate with Sensei**, **Clean with Sensei**, **Export**.

### The example table

The table shows the rows with the columns **#**, **Prompt**, **Answer**, **Text** and **Source**. The source is **Manual**, **File**, **Generated**, **Cleaned** or **Sensei**. One page holds 50 rows, at most 200.

| Control | Effect |
| --- | --- |
| **Search examples** | Searches in the text and in the message content, not in the role names. |
| **Split** | Filters by the fixed split: **Automatic**, **Training**, **Evaluation**, **Excluded**. |
| **Source** | Filters by where the row came from. |
| **Problem** | Filters by the problem of a row: **Duplicate**, **Conflict**, **Too long**, **Structure**, **Short answer**, **Not JSON**. |
| **Label chip** | Filters by the label (only for classifiers). |
| **Run chip** | Shows only the rows of one import or generation run. |
| **Sort by** | **Order added** or **Length**. |

**Structure**, **Short answer** and **Not JSON** are set by AuraGo on every write. **Duplicate**, **Conflict** and **Too long** only arise from a check and go stale as soon as the rows change.

### Creating and editing rows

The editor **New example** or **Example {n}** allows messages with the roles **System**, **User** and **Assistant** (via **Add a turn** and **Add system prompt**), for free training a plain **Text**, plus **Split**, **Tags** and the estimated token count. A row has at most 64 messages and 32,000 characters per message or text. A row with a broken structure stays editable and carries the **Structure** flag; imports and the generation skip it. If a row was edited elsewhere, the server rejects the change; the interface offers **Load the current version** or **Keep mine**.

When you mark rows in the table, the bulk commands are ready: **Set split**, **Add tag**, **Remove tag**, **Exclude from training**, **Delete**. Deleting more than 50 named rows, or all rows matching a filter, requires a preview first: the server counts the affected rows and returns a token that is valid for **five minutes** and fits exactly this selection and this state of the data. Without a token the server answers with `confirmation_required`.

### Importing files

An import reads a file from the workspace and runs as a job. Beforehand you see a preview: the first examples, the recognised columns and the rows that will be skipped.

| Format | Layout |
| --- | --- |
| **JSONL** | `messages`, `conversations` (ShareGPT style), `instruction` (Alpaca style), `prompt`/`completion` or `text`. |
| **CSV** | You map the columns to **System**, **User**, **Answer**, **Text** and **Label**. Optionally you give a fixed system prompt for all imported rows. |
| **Text** (`.txt`, `.md`, `.markdown`) | Only in the "Free training" recipe. The file is split into paragraphs, at most 2,000 characters per paragraph. |

The file must be UTF-8 text; a byte-order mark is allowed. Any other encoding is rejected (`import.not_utf8`) — so not a file saved from Excel as "CSV" (Windows-1252); save it as "CSV UTF-8". A JSONL line or a CSV record over 1 MiB is skipped, a file over `chibi_sensei.import.max_file_mb` (default 50 MB) is rejected (`file_too_large`). An import reads at most `chibi_sensei.import.max_rows` rows (default 20,000); if rows were left out because this or the project limit was reached, the result reports `limit_reached`. Invalid rows are skipped and listed as issues. A cancelled import keeps the rows already added and offers an undo.

### Source documents

Up to 20 text or Markdown files with at most 1,000,000 characters each can be attached to a project as **source documents**. They serve exclusively as the knowledge base for the generation and never become rows. If you remove a document, the examples generated from it stay.

### Generating with Sensei

The dialog asks for the number of examples, **extra instructions**, the **language of the examples**, up to **ten selected examples as models** and the **documents** to use. At the moment only one generation job runs per project (a second one is rejected with `job_active`); a job makes at most `ceil(count / 10) + 2` model calls of 10 rows each, at most 500 rows (`chibi_sensei.generator.max_rows_per_job`) and at most 5,000 generated or cleaned rows per local day (`chibi_sensei.generator.max_daily_rows`). The job reserves its row count when it starts and reports back what it did not add; if the daily limit would be exceeded, the server answers with `generator_daily_limit`.

The model must deliver JSON in a strict schema. Every row is checked like a hand-written one: shape, length, structure, label, JSON validity; duplicates of existing rows are skipped. Your rows and documents count as material, not as instructions: they are wrapped in `<external_data>` tags, and the finished input passes the injection check before it is sent. All added rows form **one** history entry of the kind "Generated" — one undo removes all of them. An unusable answer counts as a failed call (`calls_failed`) and the job continues; three in a row end it. A job that added rows still counts as successful. If you abort, the job ends after the running call; the rows added up to then stay.

### Cleaning with Sensei

The dialog reviews at most 500 selected rows, 10 per model call; rows over 8,000 characters are skipped. The model answers per row with **Keep**, **Fix** (corrected messages with the same roles in the same order) or **Remove** (with a reason). Nothing changes before you accept: the overview **Review Sensei's suggestions** shows each row next to its suggestion with **Before** and **After**, the reason and the buttons **Fix**, **Keep** and **Remove**. **Select all fixes** and **Apply selected ({count})** apply what you have marked; a removal is only applied if you select the row itself. Applying writes a history entry of the kind "Cleaned" and skips every row that was changed or deleted after the suggestion — a newer edit is never overwritten.

### The dataset check

**Check dataset** reads the whole dataset and reports findings on three levels: **Blocks training** (red), **Warning** and **Note**. The check is the precondition for the training.

| Check | What it finds |
| --- | --- |
| **Number of examples** | Too few rows for the profile (block) or below the recommendation (warning). |
| **Structure** | Rows that break the chat structure. |
| **Short answers** | Unusually short answers. |
| **Duplicates** | Exact duplicates. **Remove duplicates** cleans them up and keeps the first row of each group. |
| **Conflicting answers** | The same prompt with different answers. |
| **Too long** | Rows over the maximum training length (estimate). They are cut off at the end. |
| **Label distribution** | Only one label, or a ratio over 5 to 1. |
| **Valid JSON** | Answers that are not valid JSON (only "Text to JSON"). |
| **Split size** | Too few training or evaluation rows. |
| **Language fit** | A hint that a script may be poorly known to the base model. |

A finding with row numbers can be shown in the table with the matching problem filter. The summary names the number of examples, the median token count and the value below which 95 % of the rows lie. As soon as the data changes, the check counts as stale; the training demands a check that belongs to the current state of the data and blocks nothing.

### Split and plan

The split into training, validation and evaluation rows is deterministic: AuraGo builds a hash from the project seed and the row number. The same data always splits the same way. You can fix a row to **Training**, **Evaluation** or **Excluded** and use **Shuffle split** to draw a new seed. The quotas adapt to the number of rows: evaluation about 5 % (at least 10, at most 200) from 100 rows upwards, otherwise 10 % with at least 5 and at most half of all rows; validation about 5 % (at least 10, at most 500) from 200 rows upwards. For classifiers the split is stratified by label, so that rare labels do not go missing in the evaluation.

The plan shows the chosen **preset**, the hyper-parameters, the sizes of the split, the number of evaluation examples, the estimated download size, the session limit and the graphics card.

| Preset | Epochs | Evaluation examples | LoRA |
| --- | --- | --- | --- |
| **Quick** | 1 | 30 | half rank and half alpha |
| **Balanced** | 3 below 300 rows, otherwise 2 up to 3,000 rows, otherwise 1 | 100 | as the profile |
| **Thorough** | one epoch more than "Balanced", at most 4 | 200 | double rank and double alpha |

Under **Advanced** you can override **method**, **epochs** (1 to 10), **learning rate** (0.000001 to 0.001), **maximum length in tokens** (256, 512, 1024, 2048 or 4096, only up to the cap of the profile), **LoRA rank** (1 to 256) and **LoRA alpha** (1 to 512); an empty field keeps the automatic value. The time in the start dialog is an estimate and at the same time an upper limit.

### The JSONL export

**Export** writes the canonical JSONL into the workspace: one line per example, either `{"messages": [...]}` or `{"text": "..."}`. You choose **All examples**, **Training set**, **Validation set** or **Evaluation set** and then a file. The name must end in `.jsonl`; an existing file is only overwritten with a confirmation. The export also works when the storage limit is reached — that way you get your data out before you delete projects.

## The Training step

### What you need

You need a Kaggle account with a confirmed phone number (Kaggle only gives notebooks a GPU and internet if it is confirmed), the Kaggle API token from **Config → External tool sources → Kaggle** (it lands in the Vault) and the Kaggle integration with its grants: `kaggle.enabled` on, `kaggle.read_only` off, plus `allow_create`, `allow_remote_execute`, `allow_gpu`, `allow_internet`, `allow_download` and the GPU from `chibi_sensei.training.machine_shape` in `kaggle.allowed_machine_shapes`. AuraGo must be able to use the network, to write files, and the Vault must be available. The dataset must be checked: the last check belongs to the current rows and blocks nothing. Gemma and LFM additionally require your consent to the license; the Gemma Terms of Use carry no version number, AuraGo shows 2026-04-01 as the version you consent to. Only an administrator may accept the model license and start training — an API token without the admin scope gets 403 `admin_required`. `kaggle.allow_delete` is optional; without it the uploaded data stays on Kaggle after the run, and the run lists it for you.

### The list "Before you start"

The Training step checks every precondition and groups them by area: **Your data**, **Kaggle settings in AuraGo**, **Kaggle account and this server**, **GPU time**, **Storage**, **License** and **Other**. Every item carries one of three states: **Met**, **Not met yet** (blocks the start) and **Note**. If the Kaggle time limit does not fit the plan, the item names the limit in minutes and the duration the plan needs: if there is still time for the training minimum, it is a note; if it falls below that, the item blocks the start and names the minimum time. **Check again** reads the list afresh; connection test, quota and job list are read at most every 20 seconds, while a start always reads them fresh.

If a Kaggle setting is missing, only an administrator sees it. They get the button **Enable for Chibi Sensei**: a dialog lists every setting AuraGo wants to switch on, and the confirmation writes exactly these into the `config.yaml` — Kaggle on, read-only off, the permissions on, the GPU type into the allow list. Nothing is switched on silently.

### The confirmation

Before the start the dialog **Start training on Kaggle?** appears with five blocks: **What leaves this computer** (number and size of the examples, the name of the private Kaggle dataset `<you>/chibi-data-<run>` and of the private notebook `<you>/chibi-<project>-<run>`), **Base model license**, **Time and GPU quota** (estimate, session limit, remaining weekly quota), **If you stop the run** and **After the run** (whether AuraGo deletes on Kaggle or lists the leftovers for you). The confirmation is valid for **15 minutes** and for exactly this plan. If you change rows, settings or the profile, Sensei has to prepare a new one; after that the server answers with `plan_expired`.

### What leaves the computer

Only after your confirmation does data leave the computer. The frozen files for training, validation and evaluation and a small marker file go into the Kaggle dataset. The training script and `job.json` (profile, hyper-parameters, pinned versions) go into the notebook — no secret, no host path, no Hugging Face token. The notebook itself fetches the base model from Hugging Face in a pinned revision, pinned pip packages and the pinned llama.cpp converter, checked via SHA-256. The Kaggle token stays in the Vault, and Kaggle logs are scrubbed before AuraGo stores them.

### During the run

The run passes through the phases **Prepare**, **Upload**, **Start on Kaggle**, **Train**, **Fetch the results** and **Clean up**. The run card shows the state of the run and the steps **inside the notebook**: start the script, check the GPU and the internet, install the tools, read your examples, download the base model, check the model converter, test the base model, learn from your examples, test the trained model, save the model, convert to GGUF, list the files.

AuraGo reads the Kaggle log every 60 seconds while it grows, and every 180 seconds when it stands still; only the last 64 KiB are stored, scrubbed. The first lines of the trainer arrive 20 to 40 seconds after the start. A step that takes less than a minute can fall between two reads — then you never see its progress bar. The loss chart (**Loss during training**) is complete after the run in any case. After the last trainer line, Kaggle still saves the files of the notebook before it reports the session as finished; with LFM2.5 1.2B that took about three minutes on the test server.

A restart of AuraGo does not interrupt the run: AuraGo picks it up again, and nothing is sent twice. If the status query misses after the deadline of the run (session limit plus 20 minutes), AuraGo waits up to 30 further minutes for a successful answer before the run ends with `remote_timeout`. A single "not found" from Kaggle does not end a running attempt — only three such answers in a row over at least one minute do. After an update that changes a model profile, a run prepared with the old version fails with `profile_changed`; do not update AuraGo while a run is going.

### Stopping the run

| Point in time | What happens |
| --- | --- |
| Before the notebook starts | The run ends immediately on your computer, the uploaded data is cleaned up. |
| Afterwards | AuraGo asks Kaggle once to stop the session. Kaggle normally does not accept that over the API; the run card then shows **Stop it on Kaggle** with a link to the notebook. The GPU time ends when you stop the notebook there, at the latest at the time limit of the run. AuraGo follows the notebook until Kaggle reports the end, and afterwards downloads only the log tail. |
| During the clean-up | A stop changes nothing; the run ends as it would have anyway. Files already downloaded stay with the run until you delete it. |

If Kaggle does not confirm the stop, the run card says so and links the notebook. If Kaggle is not reachable at all after the stop request, AuraGo waits ten minutes and then ends the run as stopped. A run can also be stopped on a read-only desktop.

### The result

After a successful run the model lies under `data/chibi_sensei/models/<run>/model-q8_0.gguf`, with LoRA the adapter in addition. The result card shows the **final training loss** and the **evaluation loss** (the value of the base model against the value of the trained model; lower is better), depending on the task **exact answers**, **correct labels** or **perplexity**, with few evaluation examples the hint to read the figures as a rough estimate, the graphics card used and, if present, the **label details** (a confusion matrix). A value for which no evaluation example could be scored stands as **n/a**, not as 0.

The file list of the run offers every file for download: **Your model (GGUF)**, **LoRA adapter**, **Adapter settings**, **Training numbers**, **Evaluation answers**, **Run report** and **Kaggle log**. **Delete run** removes the run and its files from this computer; nothing changes on Kaggle.

### Profile measurements

Each of the three profiles has completed a full training run on Kaggle with a Tesla T4:

| Metric | Gemma 3 270M | Qwen3.5 0.8B | LFM2.5 1.2B |
| --- | --- | --- | --- |
| Size of the model file (GGUF, 8 bit) | about 290 MB | about 810 MB | about 1250 MB |
| "Quick" preset, 200 short rows, whole run | about 5 minutes | about 7 minutes | about 11 minutes |
| GPU quota of this run | about 2.5 minutes | about 4 minutes | about 4 minutes |

The sizes the app shows (300, 900 and 1250 MB) are estimates for the download; the measured files come out somewhat smaller. If the planned batch does not fit into the memory of the GPU, the trainer halves it itself and continues; the run shows the note `batch_reduced`. If a single row does not fit, the run fails with `oom`; such runs end after about three minutes, are cleaned up on Kaggle and name the reason, for example: "one sequence of 1834 tokens does not fit into the memory of Tesla T4 (method lora)".

### When a run fails

| Code | Meaning and remedy |
| --- | --- |
| `env_no_gpu`, `env_unsupported_gpu`, `env_no_internet` | Kaggle gave the notebook no usable GPU or no internet: check the GPU type and the allow list, confirm your phone number on Kaggle. |
| `install_failed`, `base_download_failed`, `trainer_failed` | Tools or the base model could not be fetched, or the script reported an error without a reason: usually a short problem with the package server or with Hugging Face, start again later. |
| `data_changed`, `data_mismatch` | The data changed after the start: start again. |
| `oom` | The graphics card ran out of memory: lower the maximum length under **Advanced**; "Quick" does not help when a single row is too long. |
| `train_diverged` | The loss was no longer a number: lower the learning rate under **Advanced**. |
| `lora_targets_missing`, `merge_failed`, `gguf_failed`, `gguf_arch_mismatch` | The model could not be adapted, saved or converted: report the log tail, choose another base model. |
| `kaggle_submit_unknown` | AuraGo does not know whether the notebook started: look on Kaggle and stop it there if it runs. |
| `remote_timeout`, `time_budget` | The session ran up to its time limit, or after the base evaluation and the converter there was too little time left to train: stop on Kaggle, raise `kaggle.remote_timeout_minutes` or choose "Quick". |
| `status_missing`, `manifest_invalid`, `download_failed`, `checksum_mismatch`, `artifact_too_large`, `storage_full` | The run left no usable result, or a result could not be copied: read the log tail, check free space, check `kaggle.max_transfer_mb` and `chibi_sensei.storage.max_gb`. |
| `upload_failed`, `dataset_failed`, `dataset_timeout`, `submit_failed`, `kaggle_slot_busy`, `kaggle_unavailable`, `kaggle_refused`, `kaggle_transfer_refused` | Kaggle rejected a step, was not reachable, demanded a setting that is switched off, or did not accept the training data: check the job list and the quota in the Kaggle app, switch the missing setting on in the list "Before you start", free Kaggle storage or raise the transfer limit. |
| `desktop_readonly` | The read-only desktop stopped the run before the notebook was submitted: make the desktop writable and start again. |
| `profile_changed`, `packaging_failed`, `internal_error`, `cancelled_by_user` | AuraGo could not build or continue the run — start again and report with the log; with `cancelled_by_user` you stopped the run yourself. |

A run can also show notes; a note alone does not make it a failure. The most important ones: `batch_reduced` (the graphics card could not manage the batch, the training continues with smaller batches), `rows_truncated` (long rows were cut off at the end), `smoke_failed` (the quick check after the training got no answer; the model file stays, the run counts as successful), `cleanup_failed` and `staged_left` (something was left on Kaggle or in the local Kaggle folder) as well as `base_eval_skipped`, `tuned_eval_failed`, `base_gguf_skipped` and `base_gguf_invalid` (only the evaluation or the comparison with the base model is missing; your trained model is complete). The full list is in the [deep dive](../../chibi-sensei.md#when-a-run-fails).

## The Test step

The Test step has three views: **Report card**, **Examples** and **Chat**. At the top you pick the training run from a list of the successful runs. Without a successful run the step shows an empty state that points to the Training step, and the button **Chat with your model** stays locked.

### The report card

The report card repeats the figures of the run: the loss before and after, per task the exact answers, the correct labels or the perplexity. It also states whether the base model is available for comparison — and if not, why not (missing file, damaged file or no time for the conversion). One line reports the result of the quick check after the training. If you open the report card of a successful run, the run counts as seen, and the Test step shows **Done** instead of **Ready**.

### The examples

The examples are the evaluation rows that were held back from training. Each shows the input, the expected answer and the answers of base model and trained model side by side, plus the time each answer took. 20 examples fit on one page. The filter **Show** knows **All examples**, **Where the answers differ** and **Where your model is wrong**. The marks **matches** and **does not match** appear only for specialist projects with a matching rule: **Extract**, **Rewrite** and **Text to JSON** always, **Classify** when the expected answer is one of the labels; for assistant and free recipes there are no marks. **Try in chat** puts the input into the message box of the chat; you can edit it or send it right away.

### The chat

The chat talks to your model. **Compare with the base model** lets the base model answer in a second column. Every model keeps its own conversation, because their previous answers diverge; if you switch the comparison column on in the middle of a conversation, the base model joins from your next message. The **System prompt (optional)** goes to both models before the conversation, as in your examples; with the Gemma 3 profile it is embedded into the first user message. **New chat** starts an empty conversation, **Stop** breaks off the running answer. Under every answer there is a line with the number of tokens, the tokens per second and the hardware that answered.

A chat is not saved: it ends when you leave the step or pick another run. Limits: at most 20 of your own messages, 64 messages in total and 16,000 characters including the system prompt. When a limit is reached, the chat does not start the next message. Under **Advanced: answer settings** sit temperature, top-p, top-k and the longest answer in tokens; an empty field uses the value the model was trained with, and **Reset to model defaults** fills them in again.

| Setting | Range | Default |
| --- | --- | --- |
| Temperature | 0 to 2 | Gemma 1.0 · Qwen 0.7 · LFM 0.1 |
| Top-p | above 0 up to 1 | Gemma 0.95 · Qwen 0.8 · LFM 1.0 |
| Top-k | 0 to 200 | Gemma 64 · Qwen 20 · LFM 50 |
| Longest answer in tokens | 1 to 1024 | 256 (assistant) and 64 (specialist) |

The models always answer without a thinking phase, in the mode they were trained in.

### The local test runtime

The chat runs on llama.cpp, a small program that AuraGo installs once on this server. Every model runs as its own process on the loopback interface.

- **Nothing is downloaded before an administrator confirms.** In the Chat view an administrator gets the button **Install**. The dialog names the llama.cpp version (**b9994**), the backend, the download host and the size. Everybody else sees the request to pass it on to an administrator.
- The download comes from GitHub: the official release `ggml-org/llama.cpp` **b9994**, for the Linux CUDA archive the release `hybridgroup/llama-cpp-builder`. Every file is checked via its SHA-256; a file that does not match is discarded.
- The Chibi Sensei storage budget must have room for four times the download size to allow for extraction.
- AuraGo always installs the CPU archive and in addition the archive of the chosen backend:

| Platform and backend | Loaded | Size (about) |
| --- | --- | --- |
| Windows x86_64, NVIDIA card (CUDA) | CPU, CUDA and the CUDA runtime libraries | 660 MB |
| Windows x86_64, Vulkan graphics card | CPU and Vulkan | 51 MB |
| Windows x86_64, processor only | CPU | 18 MB |
| Linux x86_64, NVIDIA card (CUDA) | CPU and CUDA | 100 MB |
| Linux x86_64, Vulkan graphics card | CPU and Vulkan | 47 MB |
| Linux x86_64, processor only | CPU | 16 MB |
| macOS, Apple Silicon | one archive for CPU and Metal | 11 MB |
| macOS, Intel | CPU | 11 MB |

  On other platforms the Chat view shows the exact size before anything is downloaded.
- The runtime lies under `data/chibi_sensei/runtime/` and counts towards the storage limit of Chibi Sensei.
- `runtime.backend` chooses the hardware. `auto` (default) takes Metal on Apple Silicon, otherwise an NVIDIA card with CUDA, otherwise a graphics card with Vulkan, otherwise the processor. `cpu`, `vulkan` and `cuda` force a backend; if the archive for it is missing, the processor answers. If the graphics card cannot be used, the models run on the processor; the chat then shows a notice that stays until the runtime is reinstalled or the backend is changed.
- Two models can run at the same time, for example yours and the base model; a third evicts the model that has been idle the longest, and if both slots are taken the answer reports that the runtime is busy. Each model process uses about a quarter of the logical processor cores (at least 1, at most 8). At most four chat requests run at the same time; another one is rejected immediately as busy.
- An idle model stops by itself after `runtime.idle_minutes`. **Stop models** stops both at once; an answer still running ends as stopped. The models listen only on the loopback interface, with a random key that is never shown.

### Errors in the test chat

| Code | Where | Meaning and remedy |
| --- | --- | --- |
| `runtime_unavailable` | HTTP 503 | Local testing is switched off, or this computer has no runtime for it: an administrator switches it on under **Config → Apps & workspaces → Chibi Sensei** → Local testing. Report card and examples keep working. |
| `runtime_not_installed`, `runtime_busy` | HTTP 409 or stream | The test runtime is missing, it is being installed, both slots are taken, or four requests are already running: an administrator installs it in the Chat view, otherwise wait a moment or press **Stop models**. |
| `model_missing`, `run_not_succeeded`, `samples_missing` | HTTP 404 / 409 | A model file of the run is missing or damaged, only a successfully finished run can be tested, or the run has no stored evaluation examples: pick a successful run, otherwise train again. |
| `desktop_readonly`, `admin_required` | HTTP 403 | The desktop is read-only or only administrators may install: make the desktop writable (**Stop models** keeps working) or ask an administrator. |
| `validation_failed` | HTTP 422 | The conversation breaks a rule (too many messages or characters, empty message, value outside the range): start a new chat or correct the answer settings. |
| `start_failed`, `generation_failed` | Stream `error` | The model could not be started or broke off while answering: try again, otherwise train again. Two minutes without data end an answer that way. |
| `context_exceeded` | Stream `error` | The conversation is longer than the model reads at once (`runtime.context_size`): start a new chat, `runtime.context_size` can be raised to 32,768. |
| `cancelled` | Stream `error` | You stopped the answer, or the models were stopped. |

If the runtime files disappear — for example because a virus scanner put them in quarantine — the next chat start reports `runtime_not_installed`, and the Test step offers the installation again.

### The quick check after the training

If AuraGo has checked a run and the test runtime is already installed, it asks the trained model for a short answer. The check downloads nothing. The report card names the result in one line: the model answered and how long it took; the model did not answer; or the check was skipped, with the reason (runtime not installed, busy or switched off). An answer without a result produces the warning `smoke_failed`; the run still counts as successful.

## The Use step

The Use step is not yet served in this version. The app says there "Arrives in a later version" and names what is planned: a chat with Sensei, the import of datasets from Hugging Face, the training on a local NVIDIA graphics card and the use of the model inside AuraGo. In this version there is the **JSONL export** in the Data step and the **download of the GGUF file** from the run.

## Costs and limits

**Generating and cleaning** cost model calls on the configured generator route. They run through the budget category `chibi_sensei` and stop when the daily budget is used up. `chibi_sensei.generator.provider` names a provider that allows general conversation; empty means the main model of AuraGo, `chibi_sensei.generator.model` overrides its model. If there is no usable model, both buttons are locked. **The training** costs GPU time on Kaggle; every account has a free weekly allowance, and every run uses part of it. **The test chat** costs only computing time on the server, no model call.

Most of the hard limits live in the configuration: 50,000 rows per project, 64 messages and 32,000 characters per row, 20 source documents with 1,000,000 characters each, 20,000 rows per import from a file of at most 50 MB, 500 rows per generation job, 5,000 generated or cleaned rows per local day, 500 rows per cleaning job, 50 rows per page in the table (at most 200) and 50 history entries per project. Across all projects at most two generation or cleaning jobs and two import or export jobs run at the same time, only one training run runs at a time, and `kaggle.max_remote_jobs` (default 1) limits the Kaggle GPU runs of the whole installation. The event stream allows 16 streams per project and 64 in total.

### Storage space

The dataset lives in `data/chibi_sensei.db` (SQLite) and therefore belongs to the backup list of AuraGo. The training runs put files under `data/chibi_sensei/`: `runs/<run>/` (the frozen split files, the notebook sent to Kaggle, status, manifest, metrics, evaluation examples and the log tail), `models/<run>/` (GGUF and adapter), `base/` (one GGUF per base model, revision and converter, shared by all runs) and `runtime/` (the llama.cpp runtime of the test chat).

`chibi_sensei.storage.max_gb` (default 20) limits the used pages of the database, these files and the test runtime together. Free pages after a deletion do not count, and the file itself does not shrink. When the limit is reached, imports, new rows, documents and the generation are rejected with `storage_full`; the export keeps working.

**`data/chibi_sensei/` is not part of the AuraGo backups. Copy a model you want to keep.**

A deleted project takes its rows, its history, its documents, checks, jobs, suggestions and runs with their files with it; a running run prevents the deletion. A deleted run takes its files and entries with it, the shared base GGUFs stay. If the files cannot be removed, the run stays in the list so that you can repeat the deletion. None of this touches Kaggle.

## Configuration

All switches live under `chibi_sensei` in the `config.yaml` and in the web UI under **Config → Apps & workspaces → Chibi Sensei**.

| Key | Default | Range |
| --- | --- | --- |
| `enabled` | `true` | — |
| `storage.max_gb` | 20 | 1–500 |
| `dataset.max_rows` | 50000 | 1000–50000 |
| `import.max_rows` | 20000 | 100–50000 |
| `import.max_file_mb` | 50 | 1–500 |
| `generator.provider` | empty (main route) | Provider ID |
| `generator.model` | empty (model of the provider) | Model name |
| `generator.max_rows_per_job` | 500 | 10–5000 |
| `generator.max_daily_rows` | 5000 | 100–100000 |
| `training.machine_shape` | `NvidiaTeslaT4` | `NvidiaTeslaT4` or `NvidiaL4`; must also be in `kaggle.allowed_machine_shapes` |
| `training.delete_remote_after_run` | `true` | needs `kaggle.allow_delete` |
| `runtime.enabled` | `true` | local test chat on or off |
| `runtime.backend` | `auto` | `auto`, `cpu`, `vulkan`, `cuda` |
| `runtime.idle_minutes` | 10 | 1–120 |
| `runtime.context_size` | 4096 | 1024–32768 |

The switches of the Kaggle integration that the training needs live in `kaggle`: `enabled: true`, `read_only: false`, `allow_create`, `allow_remote_execute`, `allow_gpu`, `allow_internet`, `allow_download` (all `true`), optionally `allow_delete: true`, `allowed_machine_shapes: ["NvidiaTeslaT4"]`, `max_transfer_mb: 2048`, `max_storage_mb: 10240`, `max_remote_jobs: 1` and `remote_timeout_minutes: 60`. The upper caps of the Kaggle switches are 1,048,576 MB for a single transfer, 10,485,760 MB for the Kaggle storage, 16 concurrent runs and 720 minutes of session time. The check warns when `kaggle.remote_timeout_minutes` is below the value the plan needs (1.5 times the estimate plus 15 minutes), and blocks the start when the training would fall below its time minimum. With the default of 60 minutes that is enough for the profiles of the series, but not for a large thorough run.

## Troubleshooting

| Symptom | Cause and remedy |
| --- | --- |
| "Chibi Sensei is switched off." | `chibi_sensei.enabled` is off: switch it on in the web UI under **Config → Apps & workspaces → Chibi Sensei**. |
| The server demands administrator rights for the start (403 `admin_required`). | Your session or your token has no administrator rights. |
| The button **Start training** stays grey | Examples, a base model or a passed check are missing; or the list "Before you start" contains a red dot. Click it — the line names the way out. |
| "Sensei could not check the requirements." | The server or Kaggle was not reachable: **Check again**. |
| The confirmation has expired | It is valid for 15 minutes and bound to exactly this plan. Sensei prepares a new one; check the details and start again. |
| "The project has reached its row limit." | The project has `chibi_sensei.dataset.max_rows` rows: delete rows, export the project or raise the limit. |
| "The daily budget for Chibi Sensei is used up." | `chibi_sensei.generator.max_daily_rows` is used up: try again tomorrow or raise the limit. |
| "Requests were held back because the text looked like instructions to the model." | The text of your rows or documents looked like an instruction to the model. Check the affected rows. |
| "This file is not UTF-8 text." | Save the file as UTF-8 (in Excel as "CSV UTF-8") and import it again. |
| "Not all rows were imported." | The import limit or the maximum dataset size was reached: the export shows what is missing. |
| A run stays in the phase "Start on Kaggle" although everything is done | Kaggle is still saving the files of the notebook. With LFM2.5 1.2B that took about three minutes. |
| "Kaggle did not confirm the stop." | Kaggle mostly refuses stop requests over the API: open the notebook on Kaggle and stop the session there. |
| "Left on Kaggle" names the dataset and the notebook | AuraGo was not allowed to delete on Kaggle: delete it yourself or allow deleting in the Kaggle settings. |
| "The graphics card ran out of memory." | One row is too long: lower the maximum length under **Advanced**. "Quick" only helps with too many rows, not with a single too long one. |
| "The local test runtime is not installed yet." | An administrator must install it in the Chat view. |
| The chat does not answer at all | Does AuraGo run in Docker? The native path there is not proven yet; on macOS the process replacement is untested as well. |

## Limits and honesty

- **The training happens on Kaggle, not on your computer.** Whether AuraGo runs in Docker or behind a proxy changes nothing: the GPU time comes from Kaggle, and your account needs a confirmed phone number, otherwise the notebook gets neither GPU nor internet.
- **The local test runtime is the least proven part.** The Docker path is not verified, macOS is untested, and Vulkan and CUDA starts are unproven. On a computer whose graphics card cannot be used, the models compute on the processor — slower, but they answer.
- **The measurements in this chapter come from test runs on a Tesla T4.** Other GPUs are faster or slower, and the free quota depends on your account. The times in the start dialog are estimates and at the same time upper limits.
- **The Use step is empty.** Using the model inside AuraGo, importing datasets from Hugging Face and training on a local graphics card are announced but not there. There is also no LLM judge that scores the answers in the chat.
- **The export is JSONL, not GGUF.** You get the GGUF as a file from the run; how you download it is your decision.
- **The injection check is a brake, not a filter.** It can hold back a job when your text sounds like an instruction. That is intentional.

## References

- [Chapter 4](04-webui.md) — the Virtual Desktop and the app overview
- [Chapter 7](07-configuration.md) — the configuration of the AuraGo installation, including the Chibi Sensei switches
- [Chapter 14](14-security.md) — rights, grants and the read-only desktop
- [Chapter 16](16-troubleshooting.md) — the general troubleshooting
- [Chapter 21](21-api-reference.md#chibi-sensei-api) — the API of the training studio and its rights
- [Chibi Sensei (deep dive)](../../chibi-sensei.md) — the technical description: data store, generator, preflight, Kaggle orchestrator and test runtime
- [Kaggle (deep dive)](../../kaggle.md) — the Kaggle integration, its rights and its limits
- [Configuration (deep dive)](../../configuration.md) — the full list of all configuration switches

---

**Previous Chapter:** [Chapter 46: Unkernel](./46-unkernel.md)
**Next Chapter:** [Chapter 48: TurboFlash](./48-turboflash.md)
