# AuraSaga P2 — Stage, Play Screen, Audio, Saves, Locales and Registration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** AuraSaga becomes a playable app on the AuraGo virtual desktop: the test story "Die letzte Fähre" runs from the shelf to each of its endings with a canvas stage, typed and clicked commands, procedural sound, saves and settings, with interface text and parser words in all 16 UI languages.

**Architecture:** The phase 1 engine stays untouched. Eight new DOM-free core modules decide what to show (command sentences, offers, scene description, pacing, the saved log, settings); 26 DOM modules show it. Four seams keep the app testable in Node and easy to audit: browser globals only in `kit.js`, network reads only in `net.js`, `localStorage` only in `save.js`, the audio context only in `audio.js`. The play screen runs in the language the story is told in, the menus in the UI language. The hand-written story is complete without the server: the AI narrator and the voice (phase 3) get declared seams (`SG.ports`) that this phase never calls.

**Tech Stack:** Vanilla JavaScript (ES2020 classic scripts on the namespace `AuraSaga`, no build step for the app's own files), Canvas 2D, Web Audio, `localStorage`; one stylesheet scoped to `.sg-app` that reads the desktop material tokens `--vd-mat-*`; Node 20+ suites on a `node:vm` sandbox with a fake browser; Go guards and one browser smoke test in package `ui`.

**Spec:** `docs/superpowers/specs/2026-12-04-aura-saga-design.md` (section 13, phase 2, and the sections it names) and `docs/superpowers/specs/2026-12-04-aura-saga-story-bible.md`. Phase 1: `docs/superpowers/plans/2026-12-04-aura-saga-p1-core-engine.md`.

**Out of scope for P2:** server endpoints, the AI narrator and AI interludes, the spoken narrator (P3; the seams are declared here); pictures, sprite sheets and music files made with Codex CLI and YuE2 Studio (P4; the stage and the audio are ready for them and show a designed backdrop and play generated sound until then); the five launch stories and their translations (P5 and P6); a native reader's check of the sentence templates (P7).

**How this plan was made.** The interface contract was written and reviewed twice before any code. The code was then built part by part in a scratch worktree against that contract, tested, and reviewed. Every code block in the task files is the tested file, copied by a script. The plan was then replayed from its own Markdown into a fresh worktree (section 5).

---

## The files of this plan

| File | Content |
|---|---|
| `2026-12-05-aura-saga-p2-00-overview.md` | This file: rules, file structure, task overview, decisions, dry run |
| `2026-12-05-aura-saga-p2-contract.md` | The interface contract (module tables, shapes, screen flow, DOM skeleton, keys, tests, security rules) and the notes of what the build settled |
| `2026-12-05-aura-saga-p2-01-scaffold.md` | Task 1: Scaffold: 51 modules, stubs, test kit |
| `2026-12-05-aura-saga-p2-02-command-language.md` | Task 2: Command language: `words`, `sentence`, `offers`, the locale sources and their generator |
| `2026-12-05-aura-saga-p2-03-scene-core.md` | Task 3: Scene and pacing core: `scene`, `pacing`, `interlude`, `log-core`, `prefs`, the shelf file |
| `2026-12-05-aura-saga-p2-04-foundation.md` | Task 4: Foundation: `kit`, `net`, the fake browser for tests, the Go guards for DOM modules |
| `2026-12-05-aura-saga-p2-05-locales.md` | Task 5: Locales: interface text, parser words and golden phrases for all 16 languages |
| `2026-12-05-aura-saga-p2-06-storage.md` | Task 6: Storage and locale loading: `i18n`, `save` |
| `2026-12-05-aura-saga-p2-07-stage.md` | Task 7: Stage: `art`, `stage-paint`, `stage-grade`, `stage-fx`, `stage-sprites`, `stage` |
| `2026-12-05-aura-saga-p2-08-audio.md` | Task 8: Audio: `audio-synth`, `audio-music`, `audio-ambience`, `audio` |
| `2026-12-05-aura-saga-p2-09-widgets.md` | Task 9: Play widgets: `ui-log`, `ui-input`, `ui-actions`, `ui-hud`, `ui-panels`, `ui-page` |
| `2026-12-05-aura-saga-p2-10-flow.md` | Task 10: Flow and screens: `ui-shelf`, `ui-menu`, `flow-queue`, `flow-play`, `flow`, `app` |
| `2026-12-05-aura-saga-p2-11-look-registration.md` | Task 11: Look and registration: the stylesheet, the icon, the app in the desktop |
| `2026-12-05-aura-saga-p2-12-smoke-and-guides.md` | Task 12: Browser smoke test, the two guides, the final run |

Work through the task files in the order of their numbers. Each task ends with a commit and leaves the whole chain green.

## 0. Rules for every task

- **Where to work.** Execute this plan in its own git worktree (superpowers:using-git-worktrees), not in the shared checkout: other sessions commit there. Run every command from the root of that worktree, in a POSIX shell (Git Bash on Windows): some commands use `!`, pipes and single quotes. A worktree needs a real copy of `node_modules` (a junction breaks a vendor check) before Task 11.
- **Code blocks are final.** A step that shows a file gives the whole file as it was tested: write it exactly. `File:` names the path. Files use LF line endings and literal UTF-8; do not turn characters into backslash-u escapes.
- **Diff blocks.** A step with a `diff` block changes an existing file. Save the block to a file outside the repository and run `git apply <file>`. If it does not apply because the file has changed since this plan was written, make the same edits by hand: the diff shows the place and the lines.
- **Generated files** are written by the command of their step. Never edit them by hand: `ui/lang/aura-saga/<locale>.json`, `ui/lang/aura-saga/probe/de.json`, `ui/js/desktop/bundles/main.bundle.js`.
- **Expected lines.** `Expected: exit code 0 and N lines that start with PASS` was measured in the dry run. A different count means something differs from the plan: stop and find out what. `Expected: FAIL` is the red step of the test-first order and must fail for the reason given.
- **Tests.** The lists of checks are complete (contract, section 12.1). Add no property, mutation or stress suites. Run exactly the commands of the steps.
- **Module rules** (Go guards enforce them, and they read comments too): header line `/* AuraSaga <module>: <summary>. DOM-free. */` for a core module and `... DOM. */` for a DOM module; one IIFE on `AuraSaga`; fewer than 700 lines; no `.innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval(`, `new Function`, `import(`, `XMLHttpRequest`, `http://`, `https://`; browser globals only in `kit.js`, `fetch(` and `new Image` only in `net.js`, `localStorage` only in `save.js`, `AudioContext` only in `audio.js`; every class name starts with `sg-`.
- **Text.** No user-visible text in a module. It comes from locale keys, and there is no literal fallback such as `t('key') || 'text'`. No external fonts, libraries or network assets.
- **Graph checks (root `CLAUDE.md`).** Before editing an existing function run the GitNexus impact check; Task 11 lists the results measured for this plan. Before every commit step run the change check: MCP tool `detect_changes` with `repo: "AuraGo"`, `scope: "all"` and `worktree` set to the worktree path. A result with `partial: true` or `truncated: true` is not a clean check: run it again.
- **Commits.** Never `git add -A`. A commit step stages only its own paths and commits with `-- <paths>`. Read `git diff --cached --name-only` before the commit. New files named `AGENTS.md` and everything under `docs/` are git-ignored here: such paths carry `git add -f` in their step. Commit messages end with the line `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Do not push.
- **Processes.** Stop only processes you started, by their PID, never by image name.
- **Lean execution.** One review per task is enough; fix Critical and Important findings and do not start a second review round. The dry run already proved each task green in order.

## 1. File structure

New core modules (`ui/js/desktop/apps/aura-saga/`, DOM-free, Node-tested):

| File | Responsibility |
|---|---|
| `words.js` | Interface text with story override and rotating variants; the `lang` bundle |
| `sentence.js` | Build the sentence of a command from templates; resolve typed text (meta word, exact match, parser) |
| `offers.js` | What the widgets may offer now, per mode; reasons and costs; two-step verbs |
| `scene.js` | Scene description from state and sticky presentation; effect, grade and look tables; music choice; data check for the linter |
| `pacing.js` | Events of a turn → ordered steps for the queue |
| `interlude.js` | Hand-written fallback of an AI window as lines and options |
| `log-core.js` | Shapes, cleaning and saving of the visible log |
| `prefs.js` | Cleaning of settings and progress; start and ending notes |

New DOM modules (same folder):

| File | Responsibility |
|---|---|
| `kit.js` | The one door to the browser: elements, events, clock, randomness, motion and activity |
| `net.js` | The one door to the network: validated same-origin paths, caps, timeouts, result objects |
| `i18n.js` | Locale choice, table loading, the `T` facade |
| `save.js` | The one door to storage: slots, settings as patches, progress, autosave, backups of damaged data |
| `art.js` | Pictures and sprite atlas (used from P4), frame timing |
| `stage-paint.js` | Backdrop, covers, ornaments, word glyphs |
| `stage-grade.js` | Colour grades and vignette |
| `stage-fx.js` | Procedural effects |
| `stage-sprites.js` | Sprite layout, animation, hit tests |
| `stage.js` | The canvas pipeline and its frame loop |
| `audio-synth.js` | Noise, voices, interface sounds |
| `audio-music.js` | Generative music by preset and mood |
| `audio-ambience.js` | Ambience beds with timed events |
| `audio.js` | Audio context, unlock, buses, volumes |
| `ui-log.js` | The story page: typewriter, glyph words, candidate chips |
| `ui-input.js` | The command line: history, completion, pending ghost |
| `ui-actions.js` | Chips, compass, verb keys, inventory |
| `ui-hud.js` | Meters, place, save marks |
| `ui-panels.js` | Slots, word sets, journal, records |
| `ui-page.js` | The sheet over the stage: choices, interlude options, ending |
| `ui-shelf.js` | The shelf of stories |
| `ui-menu.js` | The overlay menu: save, load, settings, help |
| `flow-queue.js` | Plays steps with timers; skip, pause, resume |
| `flow-play.js` | The turn runner |
| `flow.js` | Screens, boot, key routing |
| `app.js` | Desktop entry `AuraSagaApp`, one session per window |

Other files:

| Path | Responsibility |
|---|---|
| `assets/aura-saga/modules.json` | Load order of the 51 modules (`file`, `kind`) |
| `assets/aura-saga/i18n/<locale>.json` (16) | Interface text and sentence templates (source) |
| `assets/aura-saga/lexicon/<locale>.json` (16) | Parser words (source; three exist from phase 1) |
| `assets/aura-saga/parser-golden/<locale>.json` (16) | Typed phrases and the command each resolves to |
| `ui/lang/aura-saga/<locale>.json` (16) | Shipped locale files (generated) |
| `ui/3d/aura-saga/v1/shelf.json` | The list of stories for the shelf (written by hand in this phase) |
| `ui/3d/aura-saga/v1/probe/story.json`, `places.json` | The test story gets its presentation data |
| `ui/css/desktop-app-aura-saga.css` | The one stylesheet |
| `ui/img/desktop-icons/aura-saga.svg` | The app icon |
| `scripts/aura-saga-i18n.mjs` | Generator and checker of the shipped locale files |
| `scripts/aura-saga-dom-kit.mjs` | The fake browser for the DOM suites |
| `scripts/aura-saga-sentence-scene.mjs` | A synthetic scene for the sentence and locale suites |
| `scripts/test-aura-saga-{sentence,i18n,scene,dom,store,stage,audio,ui,flow}.mjs` | The nine new suites |
| `ui/desktop_aura_saga_test.go`, `ui/desktop_aura_saga_data_test.go`, `ui/desktop_aura_saga_registration_test.go`, `ui/desktop_aura_saga_browser_test.go` | Go guards and the browser smoke test |
| `internal/desktop/types.go`, `ui/js/desktop/core/{module-loader,desktop-foundation,menus-and-routing,window-shell-runtime,session-runtime}.js`, `ui/js/desktop/bundles/main.bundle.js`, `ui/lang/desktop/<locale>.json` (16) | Registration of the app in the desktop |

## 2. Task overview

| Task | Contract part | What it adds | `PASS` lines of the chain after it |
|---|---|---|---|
| 1 | 0 | The 34 new modules as stubs, the load order, the test kit for two kinds of module | 204 |
| 2 | A | Command sentences, offers, English and German interface text, the locale generator | 221 |
| 3 | B | Scene description, pacing, interlude fallback, saved log, settings; presentation data of the test story; the shelf file | 236 |
| 4 | C | The browser and network seams, the fake browser for tests, Go guards for DOM modules | 240 |
| 5 | A2 | Interface text, parser words and golden phrases in 16 languages; the 16 shipped locale files | 253 |
| 6 | C2 | Locale loading and the text facade; saves, settings, progress, autosave | 260 |
| 7 | D | The canvas stage: backdrop, sprites, effects, grades, frame loop | 268 |
| 8 | E | Procedural audio: interface sounds, generative music, ambience | 275 |
| 9 | F | The six play widgets | 285 |
| 10 | G | Shelf, menu, step queue, turn runner, screens, desktop entry | 295 |
| 11 | H, I | The stylesheet, the icon, registration in the desktop, Go guards for both | 295 |
| 12 | I | The browser smoke test, the two guides, the final run | 295 |

## 3. Decisions taken while building

The contract file holds the full list (its sections 15 and 19 and the build notes at its end). The ones a reader of the code meets first:

- **No audio files in this phase.** All sound is generated. `kind: 'file'` in a music description is reserved for phase 4.
- **Built-in tables are small on purpose:** three grades (`dusk`, `night`, `candle`), three ambience beds (`water`, `wind`, `room`) with the event kinds `drip`, `gust`, `creak`. A story defines others in its own data.
- **The phase 1 parser is unchanged.** A sentence a button shows is matched exactly first; only free typing reaches the parser. The destination-name form of "go" is used only when the name is unique and holds no direction, go or verb word.
- **Sticky presentation** (picture, grade, music, ambience set by cues) is saved as the last entry of the log, so a loaded game looks and sounds as it did.
- **Settings are written as patches**, because two windows of the app can be open at once.
- **A damaged save is never an error screen.** The shelf says so and offers "Begin"; the raw text is kept once as a backup. If that backup cannot be stored because storage is full, the slot is still overwritten by the next write: a slot that can never be written again would be worse than losing data that was already unreadable.
- **The shelf file is written by hand.** The test story is listed with `"shelf": "dev"`: it shows while no real story exists, and later only with the dev flag.
- **Topics in a conversation are numbered chips** in the chip row; the verb keys dim outside exploring.
- **`SG.ports = { ai: null, voice: null }`** is declared in `flow.js` and never called in this phase.
- **Two languages on purpose.** The play screen (log, command line, keys, HUD, panels, the sheet over the stage) is written through `T.p` and `T.line` in the language the story is told in. Shelf, menu, loading and error screens are written through `T.t` in the desktop language. A German story on an English desktop therefore shows a German play screen and an English menu.
- **The repository's static key lint skips the app's folder** (`ui/i18n_lint_test.go`, Task 10). The folder uses short keys under `saga.ui.` and has its own check of every literal key (`TestAuraSagaLiteralTextKeysExist`, Task 11).
- **Shared tests that were already failing for other apps** are not repaired by this plan. Where a step runs such a test, its command asks only whether the output names this app.

## 4. Known limits carried to later phases

- Pictures, sprites and the atlas are proven with fakes only; real files arrive in phase 4.
- The sound has been measured in tests (graph, levels, voice limits), not judged by ear. The tables `SFX`, `CALM`, `ODDS`, `BEDS` and `EVENTS` are the place to tune it.
- The sentence templates of the inflected languages (`cs`, `el`, `pl`, `hi`) show names in their base form. A native reader checks all 16 in phase 7.
- A condition of the form `{ ending }` cannot be written in pack data yet (phase 1 limit); no story needs it.
- `ai.json` of a pack is reachable as a static file. It holds no secrets; phase 3 moves the personas behind the server.
- Two browser tabs that play the same story share its autosave, and the tab that played last wins. The desktop opens one AuraSaga window per page, so this needs two tabs.
- The suites do not prove four rules that the code review checked with its own scripts: a destructive action arms on the first press, a damaged slot row in the menu is inert, the forced autosave on menu open, and the limit of one storage warning per session.
- At the smallest window size (720×520) the stage is a strip 80 to 90 px tall: the bars of the narrow layout need most of the height. A taller narrow window gives it 16:9. Folding the key bar into a drawer would free the room; no story needs it yet, because the app opens maximized.
- Not covered by a test: the narrow layout at sizes other than 760×560, and the focus rules against a real second desktop window (the suites use a fake shell). A resize between the two layouts got assertions after the final review; the focus fallback on the app root is tested only for the case in which it must not act (contract, last section).
- The sprite draw loop allocates one options object per sprite and frame, and a voice pushed out by the 16-voice limit still sounds for about 50 ms. Neither is audible or measurable in the test story.

## 5. Dry run of this plan (2026-12-05)

The twelve task files were replayed by a script that reads only their Markdown: it wrote every `File:` block, applied every `diff` block with `git apply`, ran every `Run:` command in order and compared the result with its `Expected:` line. The replay ran in a fresh worktree of `main` at `5768650a2` with a real copy of `node_modules`. Commit steps were not executed; the script checked that every changed file is named by one.

Result:

- **65 of 65 commands gave what the plan expects.** The 16 red steps failed, each on the check its step names (the first failing line was a `FAIL` of the new suite, the missing export of the generator stub, `TestAuraSagaShelf`, `TestAuraSagaUiLocales`, `TestAuraSagaStylesheetScoped`, or a key of `ui-shelf.js` in the static key lint).
- **All 38 `diff` blocks applied** without change. `main` did not touch any of those files between the base the code was built on (`c89cccff9`) and the base of the replay.
- **The replay equals the built code:** 148 changed or new files in the worktree the code was built in, the same 148 in the replay, no difference in content (line endings set aside), and no changed file that a commit step does not name. This includes `main.bundle.js`, which `npm run build:ui` wrote in both.
- **`npm run test:aura-saga`** printed 204, 221, 236, 240, 253, 260, 268, 275, 285 and 295 lines that start with `PASS` after Tasks 1 to 10, and 295 after Tasks 11 and 12 (201 before this plan).
- **The browser smoke test passed** in headless Chrome in about 40 seconds, on the replayed files.

What the dry run does not show:

- The commit steps and the graph checks before them were not run.
- Three shared tests were failing on `main` for other apps when the replay ran: `TestDesktopBuiltinAppNamesExistInAllLanguages` (a missing name key of SVG Magic), `TestDesktopAppMaterialsAdoptedByApps` (the stylesheets of System Guard and Disk Management) and `TestFrontend_StaticI18nKeysExistInEnglishBundle` (keys of `svg-magic.js`). The plan does not repair them; its commands ask whether such a test names AuraSaga.
- The full `go test ./ui` run and the other browser suites were not part of the replay.
- The replay proves that the plan produces the tested code. It does not judge the code again: that was done by three reviews of the built parts, whose findings are worked in (contract file, section 20).
