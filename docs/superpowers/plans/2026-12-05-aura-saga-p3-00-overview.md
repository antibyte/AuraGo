# AuraSaga P3 — Server AI, Narrator, Config and Model Picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The test story "Die letzte Fähre" plays its two AI windows with generated interludes, the ferryman answers free speech, an unknown sentence is mapped to a valid command, story text can be read aloud by AuraGo's configured voice, and an administrator picks the model inside the game and on the config page. Without a model and without a voice the game plays exactly as after phase 2.

**Architecture:** A new Go package `internal/aurasaga` holds everything that needs no HTTP: the server's view of a story pack, the state digest, the gate for locked facts, the three prompts, the validation of the model's answers (a port of the client's validator), speech text and chunks, a disk cache for spoken clips, daily counters and a short-lived store of generated text. Seven endpoints under `/api/desktop/aura-saga/` use it; no endpoint relays a prompt and the narrator endpoint never takes text from a request. On the client five new modules join the 51 of phase 2: `ai-client` (the one owner of the calls), `flow-ai` (prefetch and the window wait), `flow-input` (what a typed sentence does, free talk, intent), `audio-voice` and `narrator`. The hand-written spine stays complete: every generated text has an authored fallback, and a circuit breaker switches the AI off for a while when it fails.

**Tech Stack:** Go (package `internal/aurasaga`, handlers in `internal/server`, config in `internal/config`), AuraGo's own model client with budget tracking and prompt scan, AuraGo's speech tools (`internal/tools`); vanilla JavaScript classic scripts on the namespace `AuraSaga`, Web Audio; Node suites on the fake browser of phase 2; Go guards and one browser smoke test in package `ui`.

**Spec:** `docs/superpowers/specs/2026-12-04-aura-saga-design.md` (sections 7, 8 and 12; section 13, phase 3). Earlier phases: `docs/superpowers/plans/2026-12-04-aura-saga-p1-core-engine.md`, `docs/superpowers/plans/2026-12-05-aura-saga-p2-00-overview.md`.

**Out of scope for P3:** pictures, sprite sheets and music files (P4; a generated sprite is shown through the existing cue, its clip and slot have no effect yet); the five launch stories with their `ai.json` (P5, P6); a live judgement of the quality of generated text (acceptance on a test server with a real model); a manual page for users (it comes with the first real story).

**How this plan was made.** The interface contract was written and reviewed twice (security and architecture) before any code. The code was then built part by part in a scratch worktree against that contract, tested, looked at in a real browser and reviewed. Every code block in the task files is the tested file or the tested diff, copied by a script. The plan was then replayed from its own Markdown into a fresh worktree (section 5).

---

## The files of this plan

| File | Content |
|---|---|
| `2026-12-05-aura-saga-p3-00-overview.md` | This file: rules, file structure, task overview, decisions, dry run |
| `2026-12-05-aura-saga-p3-contract.md` | The interface contract (config, package, HTTP API, model calls, narrator, client modules, tests, security rules) and the notes of what the build settled |
| `2026-12-05-aura-saga-p3-01-scaffold.md` | Task 1: Scaffold: five modules, two suites, the `reads` rule, the interface text |
| `2026-12-05-aura-saga-p3-02-config.md` | Task 2: Config: the section `aura_saga` |
| `2026-12-05-aura-saga-p3-03-config-page.md` | Task 3: Config page: the AuraSaga block |
| `2026-12-05-aura-saga-p3-04-package-stores.md` | Task 4: Package `internal/aurasaga`: speech chunks, clip cache, daily counters, text store |
| `2026-12-05-aura-saga-p3-05-package-prompts.md` | Task 5: Package `internal/aurasaga`: story view, digest, gate, prompts, validation, speech text |
| `2026-12-05-aura-saga-p3-06-server-ai.md` | Task 6: Server: router, `meta`, model route, the three AI endpoints, the model document |
| `2026-12-05-aura-saga-p3-07-server-narrate.md` | Task 7: Server: the narrator endpoint |
| `2026-12-05-aura-saga-p3-08-core.md` | Task 8: Core: the outcome of a free talk, the AI view, the `ai` log entry, three settings |
| `2026-12-05-aura-saga-p3-09-ai-client.md` | Task 9: AI client: the calls, their validation, availability and the circuit breaker |
| `2026-12-05-aura-saga-p3-10-narrator.md` | Task 10: Narrator: the voice bus, the clip player, the narrator |
| `2026-12-05-aura-saga-p3-11-menu.md` | Task 11: Menu: three settings rows, the model page, the styles |
| `2026-12-05-aura-saga-p3-12-play-flow.md` | Task 12: Play flow: AI windows, free talk, intent, narrator, the waiting mark |
| `2026-12-05-aura-saga-p3-13-smoke-guides.md` | Task 13: Browser smoke test, guides, design amendments |

Work through the task files in the order of their numbers. Each task ends with a commit and leaves the checks of its own track green.

## 0. Rules for every task

- **Where to work.** Execute this plan in its own git worktree (superpowers:using-git-worktrees), not in the shared checkout: other sessions commit there. Run every command from the root of that worktree, in a POSIX shell (Git Bash on Windows). A worktree needs a real copy of `node_modules` (a junction breaks a vendor check).
- **Code blocks are final.** A step that shows a file gives the whole file as it was tested: write it exactly. `File:` names the path. Files use LF line endings and literal UTF-8; do not turn characters into backslash-u escapes.
- **Diff blocks.** A step with a `diff` block changes an existing file. Save the block to a file outside the repository and run `git apply <file>`. If it does not apply because the file has changed since this plan was written, make the same edits by hand: the diff shows the place and the lines.
- **Generated files** are written by the command of their step. Never edit them by hand: `ui/lang/aura-saga/<locale>.json`.
- **Expected lines.** `Expected: exit code 0 and N lines that start with PASS` was measured in the dry run. A different count means something differs from the plan: stop and find out what. `Expected: FAIL` is the red step of the test-first order and must fail for the reason given.
- **Tests.** The lists of checks are complete (contract, section 9). Add no property, mutation or stress suites. Run exactly the commands of the steps. Write `-run` patterns grouped: `(?i)(a|b)`.
- **Module rules of the client** (Go guards enforce them, and they read comments too): header line `/* AuraSaga <module>: <summary>. DOM. */`; one IIFE on `AuraSaga`; fewer than 700 lines; no `.innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval(`, `new Function`, `import(`, `XMLHttpRequest`, `http://`, `https://`; browser globals and timers only in `kit.js`, `fetch(` only in `net.js`, `localStorage` only in `save.js`, `AudioContext` only in `audio.js`; every class name starts with `sg-`. No user-visible text in a module: it comes from locale keys.
- **Security rules** (contract, section 11) bind every task. The short form: no endpoint relays a prompt; free text of a request passes `CleanFreeText` and stands in its own `external_data` block; the model's answer is data, validated on the server and again in the client; nothing from a request forms a file path except the story id and the locale; every value has a cap, every call a deadline; errors and info logs carry codes, never prompts, answers or the player's words.
- **Graph checks (root `CLAUDE.md`).** Before editing an existing function run the GitNexus impact check; section 3 lists the results measured for this plan: one is CRITICAL and three are HIGH, and the tasks that touch those symbols carry a warning. Before every commit step run the change check: MCP tool `detect_changes` with `repo: "AuraGo"`, `scope: "all"` and `worktree` set to the worktree path. A result with `partial: true` or `truncated: true` is not a clean check: run it again.
- **Commits.** Never `git add -A`. A commit step stages only its own paths and commits with `-- <paths>`. Read `git diff --cached --name-only` before the commit. New files named `AGENTS.md` and everything under `docs/` are git-ignored here: such paths carry `git add -f` in their step. Commit messages end with the line `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Do not push.
- **Processes.** Stop only processes you started, by their PID, never by image name.
- **Lean execution.** One review per task is enough; fix Critical and Important findings and do not start a second review round. The dry run already proved each task green in order.

## 1. File structure

New Go package `internal/aurasaga` (no HTTP, no package-level state):

| File | Responsibility |
|---|---|
| `story.go` | The server's view of a pack and its text tables, read from the UI file system; cache of loaded stories |
| `digest.go` | Strict decode and caps of the client's state digest; `CleanFreeText`; the digest as prose |
| `gate.go` | Which facts, secrets and persona fragments a digest unlocks |
| `prompt.go` | The three prompts, their schemas, the fence for free text, the prompt ceiling |
| `validate.go` | Validation of the model's answers (port of the client's `ai-validate.js`) |
| `text.go` | A story text key and its variables as plain speech text |
| `speech.go` | Speech chunks |
| `cache.go` | Disk cache of spoken clips with a byte cap |
| `usage.go` | Daily counters for model calls and cloud voice characters |
| `aitext.go` | Generated text kept for two hours so the narrator can read it |

Server and config:

| File | Responsibility |
|---|---|
| `internal/config/aura_saga.go` | The section `aura_saga`: struct, ranges, save of the model choice |
| `internal/server/aura_saga_handlers.go` | Router, strict decode, errors, `GET meta` |
| `internal/server/aura_saga_service.go` | The runtime the handlers share |
| `internal/server/aura_saga_ai.go` | Model route, call chain, `ai/window`, `ai/talk`, `ai/intent` |
| `internal/server/aura_saga_model.go` | `GET` and `PUT ai/model` |
| `internal/server/aura_saga_narrate.go` | `POST narrate`, the table of voices and languages |
| `internal/tools/tts.go` | One new exported function `TTSCacheKey` |
| `internal/config/{config,config_types,provider_references,decisions}.go`, `internal/server/{config_handlers_main,config_patch,server,server_routes}.go`, `config_template.yaml` | Added lines that register the section, its validation and the route |

New client modules (`ui/js/desktop/apps/aura-saga/`):

| File | Responsibility |
|---|---|
| `ai-client.js` | The calls under `/api/desktop/aura-saga/`, client validation, availability, the circuit breaker |
| `flow-ai.js` | Prefetch plan after each turn, the window wait, the step list of a window view |
| `flow-input.js` | What a typed sentence does: resolve, meta words, candidates, free talk, intent |
| `audio-voice.js` | Plays one speech clip at a time on the voice bus and ducks music and ambience |
| `narrator.js` | Turns log lines into speech requests; order, clip cache, give-up rule |

Changed client files: `engine.js`, `state.js`, `interlude.js`, `log-core.js`, `prefs.js`, `ai-validate.js`, `net.js`, `audio.js`, `ui-log.js`, `ui-input.js`, `ui-menu.js`, `flow-queue.js`, `flow-play.js`, `flow.js`; `ui/css/desktop-app-aura-saga.css`; `assets/aura-saga/modules.json` and the loader list in `ui/js/desktop/core/module-loader.js`; the 16 locale sources and generated files; the linter and the test story's `windows.json`; the config page `ui/cfg/virtual_desktop.js` with its 16 language files and `ui/lang/meta.json`.

Tests: `internal/config/aura_saga_test.go`, `internal/aurasaga/*_test.go` with three golden prompts, `internal/server/aura_saga_{config,handlers,narrate}_test.go`, `scripts/test-aura-saga-{ai,voice}.mjs` and additions to the suites of phase 2, `ui/config_aura_saga_test.go`, the browser smoke test in `ui/desktop_aura_saga_browser_test.go`.

## 2. Task overview

| Task | Contract part | What it adds | `PASS` lines of the chain after it |
|---|---|---|---|
| 1 | C0 | Five new modules as stubs in the load order, two stub suites, the `reads` rule of the linter, 25 interface texts in 16 languages | 299 |
| 2 | S1 | The config section `aura_saga` with defaults, ranges, provider reference and the save of the model choice | not run (no client file changes) |
| 3 | C6 | The AuraSaga block on the config page "Virtual Desktop" with 17 texts in 16 languages | not run (no client file changes) |
| 4 | S3 | Package `internal/aurasaga`, first half: speech chunks, the clip cache, the daily counters, the store of generated text | not run (no client file changes) |
| 5 | S2 | Package `internal/aurasaga`, second half: story view, state digest, fact gate, the three prompts, answer validation, speech text | not run (no client file changes) |
| 6 | S4 | The router under `/api/desktop/aura-saga/`, `GET meta`, the model route, `ai/window`, `ai/talk`, `ai/intent`, `GET`/`PUT ai/model` | not run (no client file changes) |
| 7 | S5 | `POST narrate`: the voice table, the clip cache on disk, the daily characters of a cloud voice, the `narrator` part of `meta` | not run (no client file changes) |
| 8 | C1 | Core: `engine.applyTalk`, the AI view of an interlude, the `ai` log entry, the settings `ai`, `narrator`, `voice` | 305 |
| 9 | C2 | The intent validator, `net.send` and `net.speech`, the fake fetch for tests, the AI client with its circuit breaker | 316 |
| 10 | C3 | The voice bus with ducking, the clip player, the narrator, audio fakes for tests | 326 |
| 11 | C5 | The settings rows for AI, narrator and voice volume, the model page, their styles and the waiting mark | 330 |
| 12 | C4 | The play flow: windows fetched ahead with a 450 ms wait, free talk, the intent fallback, the narrator in the step queue, the waiting mark | 344 |
| 13 | X1 | The browser smoke test with fixtures for the six routes, the three guides, the amendments to the design document | 344 |

## 3. Graph checks measured for this plan

The root `CLAUDE.md` asks for a GitNexus impact check before an existing function, class or method is edited, and for a warning when the result is HIGH or CRITICAL. These are the results measured for this plan (`direction: "upstream"`). The index was built 26 commits before the commit this plan was written at, so every count is a lower bound: run each check again before you edit.

| Symbol | File | Risk | Task | What the plan does to it |
|---|---|---|---|---|
| `load` | `internal/config/config.go` | **CRITICAL** | 2 | Adds five default assignments and one call of `NormalizeAuraSagaConfig`. No existing line changes. |
| `validateDecisionsOnlyProviderReferences` | `internal/config/decisions.go` | **HIGH** | 2 | Adds one row to its table. |
| struct `Server` | `internal/server/server.go` | **HIGH** | 6 | Adds five unexported fields. No field changes, no constructor gets an argument. |
| `ttsCacheKey` | `internal/tools/tts.go` | **HIGH** | 7 | Not edited. A new exported function `TTSCacheKey` calls it. |
| `Config.ProviderReferences` | `internal/config/provider_references.go` | LOW | 2 | Adds one line. |
| `handleUpdateConfig` | `internal/server/config_handlers_main.go` | LOW | 2 | Adds one normalise call. |
| `applyConfigPatch` | `internal/server/config_patch.go` | LOW | 2 | Adds one normalise call. |
| `(*Server).run` | `internal/server/server_routes.go` | LOW | 6 | Adds one route. |
| `renderVirtualDesktopSection` | `ui/cfg/virtual_desktop.js` | LOW | 3 | Adds one call of the new function `vdCfgAuraSaga`. |
| `checkWindows` | `scripts/aura-saga-lint.mjs` | LOW | 1 | Adds one rule. |
| `DESKTOP_APP_ASSETS` | `ui/js/desktop/core/module-loader.js` | UNKNOWN: not in the index | 1 | Rewrites the script list of this one app. Text search: the table is read inside the file only, and Go tests of package `ui` parse it as text. |
| The functions of the AuraSaga client modules | `ui/js/desktop/apps/aura-saga/*.js` | UNKNOWN: the modules are not in the index | 8 to 12 | Text search: they are called only from that folder and from the suites `scripts/test-aura-saga-*.mjs`. |

**Warning.** `load` is CRITICAL: every start of the server and every test that reads a config runs through it. `validateDecisionsOnlyProviderReferences`, the struct `Server` and `ttsCacheKey` are HIGH. The plan keeps these edits safe by adding lines next to the same lines of a neighbour feature (Chibi Sensei, Storymaker) and by changing no existing line; `ttsCacheKey` itself is not edited at all. The steps of Task 2, Task 6 and Task 7 repeat this warning where the edit happens and say what to run afterwards. If a check now reports a higher risk than this table, or if a diff of those steps does not apply and you would have to rearrange the function to make room, stop and report before you change anything.

An UNKNOWN result is not an all-clear. For the two UNKNOWN rows the text search above is the evidence; repeat it (`DESKTOP_APP_ASSETS`, and the name of the member you change, for example `SG.interlude.open`) before you edit.

## 4. Decisions and known limits

The contract's section 0 lists the fourteen decisions D1 to D14 with their reasons. The ones a reader of the design document will not expect:

- **D1: no new section in the config sidebar.** The seven keys get a block on the existing page "Virtual Desktop", after the Storymaker block. The model can also be picked inside the game.
- **D3: read-only mode does not stop AI or voice spending.** The AI calls and the narrator call change nothing the user owns, so they run as read operations. The switches for spending are `aura_saga.ai.enabled`, `aura_saga.ai.max_calls_per_day`, `aura_saga.narrator.enabled` and `aura_saga.narrator.max_daily_cloud_chars`.
- **D4: a talk reply that names a hand-written topic hands over to that topic.** The authored lines play and the generated reply is not shown: everything the plot depends on is said in authored words.
- **D12: a window's `reads` must not name what its own trigger changes** (`place` for a window that opens on entering a place, `phase` for one that opens with a phase). The linter refuses both.
- **D13: the narrator reads in the language of the story text**, whatever `tts.language` says, for the voices that take a language (`phonon`, `sanotts`).
- **D14: the model limits are 1200, 600 and 200 output tokens and the talk deadline is 12 s.** The design said 900, 350 and 20 s.

Task 13 writes D12 to D14 and the other amendments into the design document, each marked "(amended in P3)".

Known limits of this phase:

- **No real model has answered these prompts yet.** The Go tests use a fake model, the client suites a fake server. The answer schemas use enums that include null and `type` lists; a provider that refuses them under strict `json_schema` gets one retry with `json_object`, which has no test. The first acceptance on a test server with a real model must look at: the wording of an interlude, a free-talk reply in German and English, an intent mapping, the code a refused schema gives.
- **No real voice has spoken through the narrator endpoint yet.** The Go tests use a fake voice. Every text of the test story is one speech chunk, so a text of several chunks, the answer "nothing to speak" and an oversized clip have no test on the server; the client's handling of several parts is tested against a fake server.
- **A cancelled request still costs its call.** A new sentence, a chip, Escape or the menu make the answer of a free talk or an intent call void, but the HTTP call is not aborted: the server finishes it and counts it.
- **Each change of a value a window reads asks for a new interlude ahead of time.** That is one model call each. Story authors keep `reads` short (the story guide says so); the daily counter bounds the cost.
- **Text of the player inside a prompt is HTML-escaped** by the fence (`security.IsolateExternalData`): the model sees `&lt;` where the player typed `<`. The hard rules of each prompt say so.
- **`ai.json` is readable by anyone who can open the desktop** (D2). It holds the secrets of a story. The gate keeps them out of the prompts until the player has uncovered them; it does not hide them from someone who reads the file. Every ending is readable in the shipped locale file anyway.
- **A generated text can be read aloud for two hours and not after a restart of the server** (D7). The line then stays silent; nothing is asked for again.
- **A window that was open when the game was saved reopens with its hand-written fallback** (D10). A save keeps ids, not generated pages.
- **The settings card scrolls in a low window.** Ten rows fit a window of 800 px height exactly; as soon as one row carries a reason line the card scrolls. The page stays usable.
- **A generated sprite cue shows the sheet only.** Its `clip` and `slot` are validated and carried, and take effect with the sprite sheets of phase 4.
- **The language loader of the server merges every `ui/lang/**/<locale>.json` into one table per locale.** The story text of the test story is small. Five full stories would add about 2 MB per locale to every page that loads the table. Decide before phase 5 whether story text moves out of `ui/lang/`.
- **Shared files move.** This plan was written at commit `9fc9d2d36`. It adds lines to files other work changes too: `ui/js/desktop/core/module-loader.js` (and its budget of 1100 lines), `ui/cfg/virtual_desktop.js`, `internal/server/server.go`, `internal/server/server_routes.go`, `internal/config/config.go`, `config_template.yaml`, the 16 files under `ui/lang/config/common/`. Where a diff no longer applies, the step says which lines to add by hand.

## 5. Dry run of this plan (2026-12-05)

The thirteen task files were replayed by a script that reads only their Markdown: it wrote every `File:` block, applied every `diff` block with `git apply`, ran every `Run:` command in order and compared the result with its `Expected:` line. The replay ran in a fresh worktree at `9fc9d2d36`, the commit the code was built on, with a real copy of `node_modules`. Commit steps were not executed; the script checked that every changed file is named by one.

Result:

- **82 of 82 commands gave what the plan expects.** The 19 red steps failed, each for the reason its step names: a package that does not compile yet (`internal/config`, `internal/aurasaga` twice, `internal/server` twice, `internal/tools`), a Go test of the new config rule or of the config page block, or the first new check of a Node suite.
- **All 84 `diff` blocks applied** without change.
- **The replay equals the built code:** 136 changed or new files in the worktree the code was built in, the same 136 in the replay, no difference in content (line endings set aside), and no changed file that a commit step does not name.
- **`npm run test:aura-saga`** printed 299, 305, 316, 326, 330 and 344 lines that start with `PASS` after Tasks 1, 8, 9, 10, 11 and 12, and 344 after Task 13 (295 before this plan). Tasks 2 to 7 change no client file and do not run the chain.
- **The browser smoke test passed** in headless Chrome in about 55 seconds, on the replayed files. Its fixtures were called as the walk expects: the window `begegnung` once, `ai/talk` once, `ai/intent` once, one `PUT ai/model`, one `narrate`.
- **`main` has moved since.** When the replay ended, `main` stood at `e0cfafc91`. Six files this plan changes with a `diff` block had changed there: `config_template.yaml`, `internal/config/config_types.go`, `internal/server/AGENTS.md`, `package.json`, `ui/cfg/virtual_desktop.js` and `ui/js/desktop/core/module-loader.js`. Each of the six diffs still applied to the version of `main` (`git apply --check`), and the loader list then has 1076 lines, under its budget of 1100.

What the dry run does not show:

- The commit steps and the graph checks before them were not run.
- The whole plan was not replayed on `e0cfafc91`, only the six diffs were checked there. If `main` has moved further when you start, a diff may need the edit by hand that section 0 describes.
- The full `go test ./ui`, the full `go test ./internal/server` and the other browser suites were not part of the replay. Task 2 runs the whole package `internal/config`, because it edits `load`.
- No real model and no real voice took part (section 4).
- The replay proves that the plan produces the tested code. It does not judge the code again: that was done by a security review of the server code, which found nothing of weight, a code review of the client code and a look at seven screens in a real browser. Their four findings are fixed in the code of the task files, each with a check (contract file, section 14, "Review round").
