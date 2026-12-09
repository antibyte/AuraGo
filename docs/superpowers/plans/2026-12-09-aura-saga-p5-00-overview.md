# AuraSaga P5 — Vertical Slice "Das siebte Jahr" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One complete story on the AuraSaga shelf, in German, with real art, three songs, AI windows and a narrator: "Das siebte Jahr" (id `fantasy`). A tidal valley lives six years on land and one year under water, and nobody on one side sees the other. The player carries a pledge child through the seventh year and reaches one of five endings. The engine and the tools learn what this story needs: story text next to the pack, unknown words as glyphs, a few checks, `move` ending a talk, silent topics, simulator routes, a per-story picture quality and a per-place figure scale. The probe stays as the hidden dev story.

**Architecture:** No new client module. Part A moves compiled story text from `ui/lang/` to `ui/3d/aura-saga/v1/<story>/text/` (a 512 KiB cap in the compiler, the server and the client). Part B draws an unlearned word as a glyph canvas in the ending page, the journal and the records, from a sheet `glyphs_<set>` when the story ships one. Parts C to F add the checks, the `move` rule and silent topics. The story is data: nine pack JSON files, seven German Markdown sources compiled to one table, and `songs.json` with three looping songs. Its art is made by the pipeline of phase 4 (`scripts/build-aura-saga-art.py`, now with `pictureQuality`); placements of figures and props were set on the finished pictures, and a place's `stand` entry may carry `scale` and `flip`. Walkthroughs in `scripts/test-aura-saga-fantasy.mjs` and routes in `routes.json` prove every ending; a second browser smoke walks the story in a real browser.

**Tech Stack:** Node suites on the fake browser of phase 2, vanilla JavaScript classic scripts on the namespace `AuraSaga`, Python 3.13 with Pillow (the art builder only), ffmpeg 8 with `libvorbis` (the song tool), Go tests in packages `ui` and `internal/aurasaga`, one browser smoke per story in package `ui`.

**Spec:** `docs/superpowers/specs/2026-12-04-aura-saga-design.md` (sections 3, 9, 10, 13). Earlier phases: `docs/superpowers/plans/2026-12-05-aura-saga-p2-00-overview.md`, `…-p3-00-overview.md`, and the phase 4 plan (`2026-12-09-aura-saga-p4-00-overview.md`).

**Out of scope for P5:** translations (P7); the four other launch stories (P6); a quiet-turn planner for windows; hiding `ai.json` from players; the `{ending}` condition (stays false); sprite motion paths; `lazy` sheets; people with more than one extra pose; the deploy to the test server and the live checks with a real model (acceptance, section 5).

**How this plan was made.** The contract was written and reviewed before any code (a story review and a technical review changed it before the code was started). The code was then built part by part in a scratch worktree: the engine and tool changes, the German story, the art (Codex drew the raws; judged on contact sheets and composites, then on the real stage), the songs (YuE2 Studio masters), the walkthroughs and the browser smoke. A prose review changed the text and two gates of the pack, and a code review produced the guard fixes (contract section 9). Every code block in the task files is the tested file or the tested diff, copied by a script from the history of that worktree; the compiled table, the pictures and the songs are made by the commands of their steps and checked by size and SHA-256. The plan was then replayed from its own Markdown into a fresh worktree (section 6).

---

## The files of this plan

| File | Content |
|---|---|
| `2026-12-09-aura-saga-p5-00-overview.md` | This file: rules, file structure, task overview, graph checks, decisions, acceptance, dry run |
| `2026-12-09-aura-saga-p5-contract.md` | The contract (decisions D1 to D19, engine and tool changes, authoring rules, art and songs, tests, security) with the as-built notes, the known gaps and the dry-run record |
| `2026-12-09-aura-saga-p5-treatment.md` | The treatment of the story (German): the world, the chapters, the places, the people, the endings and the walkthroughs. Binding for the pack and the text |
| `2026-12-09-aura-saga-p5-style-guide.md` | The style guide of the German text (German) |
| `2026-12-09-aura-saga-p5-01-story-text.md` | Task 1: Story text next to the pack |
| `2026-12-09-aura-saga-p5-02-glyph-words.md` | Task 2: Unknown words as glyphs |
| `2026-12-09-aura-saga-p5-03-checks-engine.md` | Task 3: Checks, `move` ends a talk, silent topics, guide |
| `2026-12-09-aura-saga-p5-04-story.md` | Task 4: The story: pack, German text, songs |
| `2026-12-09-aura-saga-p5-05-walkthroughs.md` | Task 5: Simulator routes and the walkthrough suite |
| `2026-12-09-aura-saga-p5-06-art-shelf.md` | Task 6: Art, shelf entry, placement |
| `2026-12-09-aura-saga-p5-07-smoke-ui.md` | Task 7: Browser smoke and the UI fixes |

Work through the task files in the order of their numbers. Each task ends with a commit and leaves the checks of its own track green.

## 0. Rules for every task

- **Where to work.** Execute this plan in its own git worktree (superpowers:using-git-worktrees), not in the shared checkout: other sessions commit there. Run every command from the root of that worktree, in a POSIX shell (Git Bash on Windows). A worktree needs a real copy of `node_modules` (a junction breaks a vendor check).
- **Code blocks are final.** A step that shows a new file gives the whole file as it was tested: write it exactly. `File:` names the path. Files use LF line endings and literal UTF-8; do not turn characters into backslash-u escapes.
- **Diff blocks.** A step with a `diff` block changes an existing file. Save the block to a file outside the repository and run `git apply <file>`. If it does not apply because the file has changed since this plan was written, make the same edits by hand: the diff shows the place and the lines. A task shows each file as the change from the state the previous task left, so the diffs of one file in two tasks apply in the order of the tasks, never to the original.
- **Generated files** are written by the command of their step and are never edited by hand: the compiled table `ui/3d/aura-saga/v1/fantasy/text/de.json`, the three Ogg files under `ui/3d/aura-saga/v1/fantasy/audio/`, and the WebP files, `atlas.json` and `provenance.json` under `ui/3d/aura-saga/v1/fantasy/art/`. Their steps print or check size and SHA-256.
- **Python.** The art builder needs Python 3.13 with Pillow (`py -3.13` on Windows). No other script or test of this plan needs Python.
- **The raws and the masters stay outside the repository**, in `C:/disposable/aura-saga-art/fantasy/`: `raw/` holds the 55 PNGs Codex drew, `songs/masters/` the three FLAC masters of the songs. They are never committed. Task 4 reads the masters, Task 6 reads `raw/`. If a folder is missing, the song tool and `gen` can make it again with the Codex CLI (`CODEX=<path of the codex binary>`) and YuE2 Studio, but they give different pictures and different music: every stand and sprite position of the pack would have to be checked again and every hash of the checks changes. Do not run `gen` when the raws are there.
- **Prompts for Codex** carry no user name, no project name and no repository path. The builder sends paths relative to the work folder; keep it that way.
- **Expected lines.** `Expected: exit code 0 and N lines that start with PASS` was measured in the dry run. A different count means something differs from the plan: stop and find out what. `Expected: FAIL` is the red step of the test-first order and must fail for the reason given. The checks of the binary files print one line and fail on any difference. Where a test cannot fail before its change (for example three tests that pick the probe by id), the step says so and there is no red step.
- **Tests.** The lists of checks are complete (contract, section 4). Add no property, mutation or stress suites. Run exactly the commands of the steps. Write `-run` patterns grouped: `(?i)(a|b)`.
- **The browser smokes** of Task 7 need `AURAGO_RUN_BROWSER_SMOKE=1` and a real Chrome. Run them outside any sandbox that keeps Chrome from starting. A skipped test proves nothing.
- **Module rules of the client** (Go guards enforce them, and they read comments too): header line `/* AuraSaga <module>: <summary>. DOM. */`; one IIFE on `AuraSaga`; fewer than 700 lines; no `.innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval(`, `new Function`, `import(`, `XMLHttpRequest`, `http://`, `https://`; browser globals and timers only in `kit.js`, `fetch(` and `new Image` only in `net.js`, `localStorage` only in `save.js`, `AudioContext` only in `audio.js`; every class name starts with `sg-`. No user-visible text in a module.
- **Security and hygiene rules** (contract, section 5) bind every task: Codex runs only in the work folder with stdin closed; the tools accept only ids that match their patterns and write only into the story's `art/` and `audio/` folders, `shelf.json`, the story's `songs.json` and the work folder; no raw PNG, FLAC master or log enters the repository; every loaded file has a byte cap and a timeout; everything shipped is made here and recorded in provenance or `songs.json`, no external asset.
- **Graph checks (root `CLAUDE.md`).** Before editing an existing function run the GitNexus impact check; section 3 lists the results measured for this plan. Three symbols are CRITICAL (`glyph`, `applyOne`, `spritesOf`) and the task that edits one carries a warning; all three are name collisions or one-line changes. Before every commit step run the change check: MCP tool `detect_changes` with `repo: "AuraGo"`, `scope: "all"` and `worktree` set to the worktree path. A result with `partial: true` or `truncated: true` is not a clean check: run it again.
- **Commits.** Never `git add -A`. A commit step stages only its own paths and commits with `-- <paths>`. Read `git diff --cached --name-only` before the commit. New files named `AGENTS.md` and everything under `docs/` are git-ignored here: such paths carry `git add -f` in their step. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push.
- **Processes.** Stop only processes you started, by their PID, never by image name. The browser smokes start their own headless Chrome and need no dev server.
- **Lean execution.** One review per task is enough; fix Critical and Important findings and do not start a second review round. The dry run already proved each task green in order.

## 1. File structure

Tools and their inputs:

| File | Responsibility |
|---|---|
| `assets/aura-saga/stories/fantasy/text/de/*.md` | The seven German text sources of the story (places, things, figures, scenes, endings, AI windows, system) |
| `ui/3d/aura-saga/v1/fantasy/{story,places,things,people,dialogue,beats,rules,windows,ai}.json` | The pack of the story |
| `ui/3d/aura-saga/v1/fantasy/text/de.json` | The compiled table (514 keys), made by `scripts/aura-saga-text.mjs fantasy` |
| `assets/aura-saga/stories/fantasy/art-spec.json` | Every prompt and processing parameter of the 38 pictures and 17 sheets, with `pictureQuality` 60 |
| `assets/aura-saga/stories/fantasy/songs.json` | The three songs: origin, licence, style, hashes, loudness |
| `assets/aura-saga/stories/fantasy/routes.json` | The routes the simulator replays as proof of the endings |
| `scripts/test-aura-saga-fantasy.mjs` | The walkthroughs of the story (every ending, every branch, the special cases) |
| `ui/desktop_aura_saga_fantasy_browser_test.go` | The browser smoke of the story |

Made by tools and shipped (about 18.0 MB together, 17 996 040 bytes): `ui/3d/aura-saga/v1/fantasy/art/` (55 WebP files, `atlas.json`, `provenance.json`: 11 133 235 bytes), `ui/3d/aura-saga/v1/fantasy/audio/` (three Ogg files: 6 862 805 bytes), and the `fantasy` entry of `ui/3d/aura-saga/v1/shelf.json`.

Changed client files (`ui/js/desktop/apps/aura-saga/`): `i18n.js`, `net.js`, `text.js`, `stage-paint.js`, `ui-log.js`, `ui-page.js`, `ui-panels.js`, `flow-play.js`, `rules.js`, `pack-schema.js`, `scene.js`, `ui-actions.js`, `ui-shelf.js`; `ui/css/desktop-app-aura-saga.css`. Changed tools: `scripts/aura-saga-{text,lint,new,test-kit,assets,sim}.mjs`, `scripts/build-aura-saga-art.py`, `internal/aurasaga/story.go`, `package.json`. No module is added, so the load order and `module-loader.js` stay as they are.

Tests: `scripts/test-aura-saga-fantasy.mjs` (new) and additions to the suites of the touched modules; the Go guards in `ui/desktop_aura_saga_*_test.go` and `internal/aurasaga/*_test.go`; the browser smokes. Guides: the root `AGENTS.md`, `assets/aura-saga/AGENTS.md` and the design document.

## 2. Task overview

| Task | Contract part | What it adds | `PASS` lines of the chain after it |
|---|---|---|---|
| 1 | A | Story text next to the pack: `ui/3d/aura-saga/v1/<story>/text/`, a 512 KiB cap, the new Go guard `TestAuraSagaStoryText` | 373 |
| 2 | B | Unknown words as glyphs in the ending page, the journal and the records; `plain(segs, opts)`; glyph art from a sheet `glyphs_<set>` | 375 |
| 3 | C, D, E, F | The checks (ending-line cap, window sprites, shelf endings), `move` ends a talk, silent topics, the guard fixes and the guide corrections | 382 |
| 4 | story | The story "Das siebte Jahr": the pack, about 14,400 words of German, the compiled table and three songs | 382 |
| 5 | story tests | The simulator's routes, `routes.json` and the walkthrough suite of the story | 419 |
| 6 | art | The art spec and the 55 pictures and sheets, `pictureQuality`, the shelf entry, the placement and `stand` scale, the lint in the chain | 420 |
| 7 | D17 | The browser smoke of the story, and the two UI fixes the German text needed | 422 |

Task 5 is reordered against the scratch worktree: there the walkthrough suite was committed before the pack it reads. Task 6 holds the art, the shelf entry and the figure placement together, because the placement was set on the finished pictures and the shelf entry needs the art to pass its asset check.

## 3. Graph checks measured for this plan

The root `CLAUDE.md` asks for a GitNexus impact check before an existing function, class or method is edited, and for a warning when the result is HIGH or CRITICAL. These are the results measured for this plan (`direction: "upstream"`). The index was built at `931b0315a`, three commits before the base of this plan; none of those commits touches AuraSaga. Every count is a lower bound: run each check again before you edit.

| Symbol | File | Risk | Real callers (name collisions in other apps removed) | Task | What the plan does to it |
|---|---|---|---|---|---|
| `plain` | `ui/js/desktop/apps/aura-saga/text.js` | HIGH (15 direct) | `flow-play.js` `plainOf`, `ui-panels.js` `plainOf`, `aura-saga-sim.mjs` `textWords`, the suites flow, text, probe, ui. The other hits are another app's own `plain`. | 2 | A second, optional argument. The default for an unknown word changes from `‹id›` to `…`, so the four asserting tests and the simulator's word count change in the same task. |
| `glyph` | `ui/js/desktop/apps/aura-saga/stage-paint.js` | **CRITICAL** (39 direct) | `ui-log.js` `wordNode`, `ui-panels.js` `wordsBody`, `test-aura-saga-stage.mjs`. The other 36 are `glyph` helpers of other apps. | 2 | The signature stays; the art comes in through a setter. Without a sheet the procedural rune of phase 2 is drawn byte for byte as before (the stage suite proves it). |
| `applyOne` | `ui/js/desktop/apps/aura-saga/rules.js` | **CRITICAL** (via `apply`, depth 2) | `apply`, then the engine and the triggers; the suites engine, probe, rules, stage, ui. The depth-2 files of other apps are collisions on `apply`. | 3 | Only the `move` case changes: it ends an open talk. The engine, probe and rules suites run in full. |
| `spritesOf` | `ui/js/desktop/apps/aura-saga/scene.js` | **CRITICAL** | `scene.describe` (one caller by the index; the rest are name collisions) | 6 | One line: a person's automatic sprite takes `scale` and `flip` from the place's `stand` entry, with the old values as defaults. |
| `checkDialogue` | `ui/js/desktop/apps/aura-saga/pack-schema.js` | LOW | `run`, then `check` | 3 | `lines` may be 0 when the topic's `do` plays a beat. |
| `Loader.Text` | `internal/aurasaga/story.go` | LOW (6) | the narrate and ai handlers | 1 | Only the path and the byte cap change. |
| `storyTable` | `ui/js/desktop/apps/aura-saga/net.js` | UNKNOWN; text search: `i18n.js` (`loadStory`), `test-aura-saga-dom.mjs` | the story table of the client | 1 | The path changes; `uiTable` and `LANG_BASE` stay. |
| `readTable` | `scripts/aura-saga-test-kit.mjs` | MEDIUM (6) | the suites lint, probe, scene, sim, store (`serveTables`) | 1 | It throws on a missing file instead of returning `{}`. Every caller passes the new path in the same task. |
| `checkWords` | `scripts/aura-saga-lint.mjs` | LOW | `lintFiles` | 3 | A cap per ending line. |
| `checkAssets`, `usage` | `scripts/aura-saga-assets.mjs` | LOW | `lintStory`, the asset suite | 3 | Window sprites count as used; the shelf's `endings` must equal the story's. |
| `buildCompass` (the exit buttons), the shelf's cover builder | `ui-actions.js`, `ui-shelf.js` | not measured (members of the app's own objects; the index does not resolve them) | Text search: called only from the same module and from the suite `test-aura-saga-ui.mjs` | 7 | A size class on a long exit name; a `focusin` listener on a cover. Both add; neither changes what a caller receives. |
| `validate_spec`, `cmd_build` | `scripts/build-aura-saga-art.py` | not measured (Python, not indexed) | The command line only | 6 | One validation rule and one argument of the WebP encoder. |

**Warning.** Three rows are CRITICAL. Read them before you call them dangerous: the AuraSaga client modules are classic scripts that hang their functions on one namespace object, and the index matches common names such as `plain`, `glyph` and `apply` across the whole repository. `glyph` has three real callers of 39 reported; `spritesOf` has one. `applyOne` is the one with a real blast radius, because every effect of the engine goes through it, so Task 3 runs the engine, probe and rules suites in full and changes only one `case`. Every change keeps the old shape of what the caller receives. If a check now reports a higher risk than this table, or a diff of a task does not apply and you would have to rearrange a function to make room, stop and report before you change anything.

An UNKNOWN result is not an all-clear. For the UNKNOWN rows the text search is the evidence; repeat it for the member you change before you edit.

## 4. Decisions and known limits

The contract's section 0 lists the nineteen decisions D1 to D19 with their reasons, and section 9 lists what the build settled differently. The ones a reader of the design document will not expect:

- **D2 and D3: story text leaves `ui/lang/`.** The server merges every JSON under `ui/lang/` by basename into one global table per locale and hands it to the login page, so five stories in 16 locales would add about 2 MB per locale there. Compiled tables go to `ui/3d/aura-saga/v1/<story>/text/<locale>.json`, which the versioned asset handler serves. One story table is capped at 512 KiB on disk (compiler, server, a separate client constant); the 3 MiB text budget per story stays.
- **D4 and D5: an unlearned word never shows its id.** The ending page, the journal and the records draw it as a glyph canvas; a learned word is its gloss. The glyph is frame i of a sheet `glyphs_<set>` when the story ships one with a frame per member, and the procedural rune otherwise. Authoring rule: a marker stands where the sentence survives without it.
- **D7: the art fits the budget by quality, not by count.** 38 pictures and 17 sheets at WebP quality 60 take 11 133 235 bytes; with the songs (6 862 805 bytes) the story is 878 328 bytes below the 18 MiB budget. The margin is thin: one more large picture needs a lower quality or a cut. The raws are never committed; a redraw changes every hash and every placement.
- **D8: the water is painted, never overlaid.** Eight places have a flooded picture, two of them a knee-deep picture as well; the other knee-deep stages change text, ambience, grade and two sprites. No `pegel` band over a painting.
- **D9: two hidden clocks.** `stunde` (+1 per player command) and `sturmzeit` (+1 per command in the storm chapter) are `once: false` rules; the tide rises by floors of these clocks, so the climax is never empty and never locked out. `wilde_flut` ends the story at `sturmzeit` 40 or `stunde` 135.
- **D10 to D12: gates test facts, AI stays out of the plot.** No counters for words or evidence: seven `inSet` for the gate, flags for the proofs, `any` of `all` pairs for "two proofs". The only hidden meters besides the clocks are `naehe` and `nachbarn`. No AI bundle touches a key flag. Lir speaks no Arrun: her topics are silent and play a beat.
- **D13: `move` ends a talk.** A small core change in `rules.js`; without it a beat that moves the player during a talk leaves the player talking to someone in another place.
- **D14: the proof of the endings is scripted, not searched.** A 21-place story with two clocks is too big for the state search; `search incomplete` is expected. Every ending, every branch option and the special cases of the treatment have a walkthrough, and `routes.json` is replayed by the simulator.
- **D6: the songs are YuE2 output, instrumental, 360 s budget.** The masters (242, 251 and 266 s) stay in the work folder; the seeds and library ids are in contract section 3. Licence: `unverified`.
- **D17 and D18: smoke in the plan, deploy and play-through after it.** The browser smoke is part of the plan; the deploy, the live model checks and the author's play-through are not.

Known limits of this phase:

- **The art budget has less than 1 MB of headroom.** See D7.
- **The app root has no `lang` attribute,** so `hyphens: auto` does not hyphenate; the size classes of long exit names carry the fit.
- **"A public story hides dev stories" is proven only by the browser smoke.** No Node suite asserts it.
- **Most routes do not pin their window answers.** Only routes with a `windows` list are strict; the others take the first option of each fallback.
- **Shelf listeners accumulate across re-renders until dispose.** A pattern the shelf had before this phase; the new `focusin` listener follows it.
- **The probe's browser walk is flaky at one check** (the busy mark of an AI intent call; the fixture answers at once). Task 7 retries the walk up to three times; the check is older than this phase.
- **The songs have not been heard on a real system through the real asset server,** and `SONG_LEVEL` was set in phase 4 on a synthetic song. Part of the acceptance.
- **The pictures are tied to their placements.** The coordinates of stands, sprites and the `scale` of figures in `places.json` were set on these pictures. A redrawn picture needs the same check (`contact` writes contact sheets for it).
- **A failed song stays off until the page is reloaded** and the synth plays instead (phase 4).
- **Shared files move.** This plan was written at commit `391336ae9`. It changes `package.json`, `AGENTS.md`, `assets/aura-saga/AGENTS.md`, the design document, `scripts/aura-saga-*.mjs`, `scripts/build-aura-saga-art.py`, the client modules of AuraSaga, `ui/css/desktop-app-aura-saga.css` and the Go tests of the app with diffs; the dry run lists which of them changed on `main` since.

## 5. Acceptance that this plan does not close (D18)

- **Deploy to the test server.** The first deploy of the story to aurago-test is part of the acceptance: the cover, a place picture, a sprite, a song and the glyph sheet must come through the real asset server with the 64-character build version. Phases 2 to 4 each found a fault there that no fixture had.
- **Live checks with a real model.** The AI windows, including the AI choosing a window picture (`fund_wasser` and `packen` list `images`) and whether the bundle ids carry enough meaning; the narrator with the server's voice; the story-table path through the server's text loader with a real session.
- **The play-through.** The author plays the slice from the cover to an ending (design section 13, "Gate"), and judges the text, the pictures, the songs and the pacing. Nothing in the dry run replaces this.
- **Licence of the songs.** `songs.json` records `licence: "unverified"`; the decision whether the YuE2 music may ship is open.

## 6. Dry run of this plan (2026-12-09)

The seven task files were replayed by a script that reads only their Markdown: it wrote every `File:` block, applied every `diff` block with `git apply`, ran every `Run:` command in order and compared the result with its `Expected:` line. The replay ran in a fresh worktree at `391336ae9` (the code was built on `be2246bfa`; the one commit in between is a docs-only commit of another project), with a real copy of `node_modules`. Commit steps were not executed; the script checked that every changed file is named by one (the harness itself committed once per task, only to be able to resume from a checkpoint). The replay ran in three passes: the first time on the Markdown as first assembled, the second time on the final Markdown with the measured `PASS` counts written into it (Tasks 1 to 4 in one pass; Tasks 5 to 7 again after the last change to a diff, see below).

Result:

- **53 of 53 commands gave what the plan expects.** The 18 commands that must fail failed (the red steps and the refusals), each for the reason its step names: the story-text checks cannot find the moved table (`compile`, `probe`, `lint`, and `go test ./internal/aurasaga`: `TestTextFallsBackKeyByKey`); the three glyph suites fail on their first new check (`plain joins segments`, the glyph sheet, unknown words in the ending page, the journal and the records); the four check suites each fail on their new negative (`a window sprite sheet that the atlas lacks`, `an ending line over 160 words`, `a move in a beat choice played from a topic ends the talk`, `topic lines: 0 needs a beat effect`); the story does not exist (`aura-saga-text.mjs fantasy --check` and the lint refuse it); the simulator suite cannot import `checkRoutes`; the scene suite lacks `scale` and `flip`; the builder refuses an unknown story; the UI suite lacks the exit size classes.
- **All 67 `diff` blocks applied** without change, and 21 `File:` blocks were written.
- **The compiled table, the songs and the art came out as recorded.** `aura-saga-text.mjs fantasy` wrote `de.json` of 108 724 bytes with 514 keys (sha256 `b735e0ce`). The song tool encoded the three Ogg files from the masters (2 502 687, 2 163 592 and 2 196 526 bytes) and left `songs.json` unchanged. `build` printed `built 38 pictures, 17 sheets, 11133235 bytes`; all 55 WebP files, `atlas.json` and `provenance.json` equal their recorded sizes and hashes, each raw equals the hash recorded in provenance, and the shelf list equals the 55 names. With the songs the story takes 17 996 040 bytes of the 18 874 368 of the budget.
- **The replay equals the built code:** 132 changed or new files in the scratch worktree, the same 132 in the replay, no difference in content (line endings set aside), the 58 binaries (55 WebP and 3 Ogg) equal by SHA-256, and no changed file that a commit step does not name.
- **`npm run test:aura-saga`** printed 373, 375, 382, 382, 419, 420 and 422 lines that start with `PASS` after Tasks 1 to 7 (Task 4 adds no suite to the chain; Task 5 adds the fantasy suite with 33 and the simulator suite with 4; Task 6 adds one scene case (the lint prints no `PASS` line); Task 7 adds two UI cases). The fantasy suite alone prints 33.
- **The Go guards** (`go test ./ui -run "(?i)(AuraSaga)"`) passed after every task, and `go test ./internal/aurasaga` after Task 1. A last run on the finished replay passed as well.
- **Both browser smokes passed** in headless Chrome on the replayed files, run outside the shell sandbox: `TestDesktopAuraSagaBrowser` (the probe, behind the dev flag, 80 to 90 seconds) and `TestDesktopAuraSagaBrowserFantasy` (12 to 23 seconds), also together with the command `go test ./ui/ -run '(?i)(TestDesktopAuraSagaBrowser)'`.
- **`main` moved during the dry run.** It stood at `391336ae9` when the replay base was made and was at `416e2c4df` at the end (21 commits of other work, none of them in AuraSaga, among them a change to the `package.json` line next to the chain and to `AGENTS.md`). Each of the 67 diffs was checked against that version of its file (`git apply --check`, in a temporary folder, the diffs of one file applied in task order): all 67 apply. The `package.json` diffs carry one line of context instead of three, because the line below the chain script changed on `main`; with three lines they did not apply.

What the dry run found and the plan now says:

- The suite `test-aura-saga-new.mjs` passes before the move of the probe's table, so it is not a red step of Task 1.
- Git leaves an empty `ui/lang/aura-saga/probe/` after the move, and the new guard `TestAuraSagaStoryText` fails on it: the move step removes the folder.
- The lint of the story is not clean after Task 4: it reports the sixteen `assets:` errors for the sheets that the art of Task 6 provides. The step says so and checks that they are the only errors.
- The probe's browser walk is timing-dependent at one check older than this phase (the busy mark of an AI intent call). It failed in 2 of about 7 runs; Task 7 runs it up to three times. The fantasy walk never failed.

What the dry run does not show:

- The commit steps and the graph checks before them were not run. The impact results in section 3 of the overview were measured at the index of `931b0315a`; the index was stale during the dry run.
- The replay read the raws and the masters of the work folder; it did not run `gen` or YuE2 Studio. A redraw or a new song is not reproducible and would change every placement and every hash. The Ogg and WebP bytes match on the machine of the dry run (ffmpeg 8.1.1, Pillow 12.2.0); other builds of those tools may give other bytes, and the checks then fail by hash although the files are fine.
- The full `go test ./ui`, the other browser suites and the Go packages outside `ui` and `internal/aurasaga` were not part of the replay.
- No real server has served these files, and nobody has listened to the songs through speakers or played the story with a real model: that is the acceptance of section 5.
- The replay proves that the plan produces the tested code. It does not judge the code or the story again: that was done by the story review, the prose review, the code review and by looking at contact sheets, composites and the real stage.
