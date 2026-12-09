# AuraSaga P4 — Asset Pipeline: Codex Art, Sprite Sheets and Songs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The test story "Die letzte Fähre" shows pictures made by Codex, animated sprites with real transparency, a cover on the shelf and a painted panel at each ending, and plays a looped song from the prologue on. A pipeline makes the art and the songs for the five stories to come: one tool draws, crops and encodes pictures and sprite sheets from a spec, another turns a master into a seamless looping song, and one check keeps spec, shelf, files, provenance and budgets in agreement. Without any art or song file the game plays exactly as after phase 3.

**Architecture:** Two tools and one check, no new client module. `scripts/build-aura-saga-art.py` (Python 3.13 with Pillow) reads `assets/aura-saga/stories/<story>/art-spec.json`; `gen` asks the Codex CLI for one raw PNG per picture or sheet, `build` crops, scales, cleans alpha and encodes WebP, writes `atlas.json` and `provenance.json` and the story's `art` and `atlas` members of `shelf.json`. `scripts/build-aura-saga-audio.mjs` turns a FLAC master into a looping Ogg Vorbis file and records it in `songs.json`. `scripts/aura-saga-assets.mjs` checks all of it and joins the linter and the test chain. On the client, `net.js` reads song bytes, `art.js` says which pictures exist, `audio-music.js` plays a song as one more kind of layer with the synth mood of the same cue as its fallback, the shelf draws the cover picture over the painted cover, and the stage shows `ending_<id>` with the ending page in its lower part. The hand-written spine stays complete: every picture and song has a painted or synthesised fallback.

**Tech Stack:** Python 3.13 with Pillow (the builder only), the Codex CLI's built-in image tool (draws the raws), ffmpeg 8 with `libvorbis` (songs); Node suites on the fake browser of phase 2; vanilla JavaScript classic scripts on the namespace `AuraSaga`, Web Audio, canvas; one browser smoke test in package `ui`.

**Spec:** `docs/superpowers/specs/2026-12-04-aura-saga-design.md` (sections 3, 9, 10 and 13, phase 4). Earlier phases: `docs/superpowers/plans/2026-12-05-aura-saga-p2-00-overview.md`, `docs/superpowers/plans/2026-12-05-aura-saga-p3-00-overview.md`.

**Out of scope for P4:** the art and the songs of the five launch stories (P5, P6); a real YuE2 song (the probe's song is a synthetic test master); tuning the song level by ear on a real system; the glyph atlas for `[[word:...]]`; window pictures chosen by the AI; `lazy` sheets; people with several poses (apart from the one extra sheet of the child in the flood).

**How this plan was made.** The interface contract was written and reviewed before any code. The code was then built part by part in a scratch worktree against that contract and tested. The pictures and sprite sheets were made for real with Codex, then judged on contact sheets and composites, and again on the real stage in a real browser (cover, prologue, shore dry and flooded, an ending), which moved some stands and sprites and removed the procedural water band from the places that have a picture. A combined review of all parts found no Critical and three Important points; they are fixed, each with a check (contract file, section 13). Every code block in the task files is the tested file or the tested diff, copied by a script; the binary files are made by the commands of their steps. The plan was then replayed from its own Markdown into a fresh worktree (section 5).

---

## The files of this plan

| File | Content |
|---|---|
| `2026-12-09-aura-saga-p4-00-overview.md` | This file: rules, file structure, task overview, graph checks, decisions, dry run |
| `2026-12-09-aura-saga-p4-contract.md` | The contract (decisions, work folder and the Codex call, the art spec, the builder, the probe's art, client, song tool, checks, security rules) and the notes of what the build settled |
| `2026-12-09-aura-saga-p4-01-art-builder.md` | Task 1: Art builder and the probe's art |
| `2026-12-09-aura-saga-p4-02-song-tool.md` | Task 2: Song tool and the probe's song |
| `2026-12-09-aura-saga-p4-03-client.md` | Task 3: Client: cover, ending panel, songs, scene fixes, and the probe pack |
| `2026-12-09-aura-saga-p4-04-asset-checks.md` | Task 4: Asset checks and budgets |
| `2026-12-09-aura-saga-p4-05-smoke-guides.md` | Task 5: Browser smoke, guide, design amendments |

Work through the task files in the order of their numbers. Each task ends with a commit and leaves the checks of its own track green.

## 0. Rules for every task

- **Where to work.** Execute this plan in its own git worktree (superpowers:using-git-worktrees), not in the shared checkout: other sessions commit there. Run every command from the root of that worktree, in a POSIX shell (Git Bash on Windows). A worktree needs a real copy of `node_modules` (a junction breaks a vendor check).
- **Code blocks are final.** A step that shows a file gives the whole file as it was tested: write it exactly. `File:` names the path. Files use LF line endings and literal UTF-8; do not turn characters into backslash-u escapes.
- **Diff blocks.** A step with a `diff` block changes an existing file. Save the block to a file outside the repository and run `git apply <file>`. If it does not apply because the file has changed since this plan was written, make the same edits by hand: the diff shows the place and the lines.
- **Generated files** are written by the command of their step and are never edited by hand: the WebP files, `atlas.json` and `provenance.json` under `ui/3d/aura-saga/v1/probe/art/`, the `art` and `atlas` members of `ui/3d/aura-saga/v1/shelf.json`, `ui/3d/aura-saga/v1/probe/audio/thema.ogg`, and the numbers inside `songs.json`.
- **Python.** The art builder needs Python 3.13 with Pillow (`py -3.13` on Windows). No other script or test of this plan needs Python.
- **The raws.** The raw PNGs Codex drew stay outside the repository, in `C:/disposable/aura-saga-art/probe/` (`raw/`, `logs/`, `songs/`). They are never committed (contract, D2). Task 1 reads `raw/`. When the folder is missing, `gen` draws the pictures again with `CODEX` set to the Codex binary (`CODEX=<path of the codex binary>`; `codex` on `PATH` when `CODEX` is unset). Codex draws different pictures every time: after a redraw every stand and every sprite position of the pack must be checked again, and the hashes of Task 1's check change. Do not run `gen` when the raws are there.
- **Prompts for Codex** carry no user name, no project name and no repository path. The builder sends paths relative to the work folder; keep it that way.
- **The master of the song** is never written into the work folder of the raws: Task 2 renders it into a folder beside the worktree.
- **Expected lines.** `Expected: exit code 0 and N lines that start with PASS` was measured in the dry run. A different count means something differs from the plan: stop and find out what. `Expected: FAIL` is the red step of the test-first order and must fail for the reason given. The checks of the binary files print one line and fail on any difference.
- **Tests.** The lists of checks are complete (contract, section 8). Add no property, mutation or stress suites. Run exactly the commands of the steps. Write `-run` patterns grouped: `(?i)(a|b)`.
- **The browser smoke test** of Task 5 needs `AURAGO_RUN_BROWSER_SMOKE=1` and a real Chrome. Run it outside any sandbox that keeps Chrome from starting. A skipped test proves nothing.
- **Module rules of the client** (Go guards enforce them, and they read comments too): header line `/* AuraSaga <module>: <summary>. DOM. */`; one IIFE on `AuraSaga`; fewer than 700 lines; no `.innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval(`, `new Function`, `import(`, `XMLHttpRequest`, `http://`, `https://`; browser globals and timers only in `kit.js`, `fetch(` and `new Image` only in `net.js`, `localStorage` only in `save.js`, `AudioContext` only in `audio.js`; every class name starts with `sg-`. No user-visible text in a module.
- **Security and hygiene rules** (contract, section 10) bind every task: Codex runs only in the work folder with stdin closed; the tools accept only ids that match their patterns and write only into the story's `art/` and `audio/` folders, `shelf.json`, the story's `songs.json` and the work folder; no raw PNG, FLAC master or log enters the repository; every loaded file has a byte cap and a timeout; everything shipped is made here and recorded in provenance or `songs.json`, no external asset.
- **Graph checks (root `CLAUDE.md`).** Before editing an existing function run the GitNexus impact check; section 3 lists the results measured for this plan: five CRITICAL symbols, all in Task 3, and the task carries the warning. Before every commit step run the change check: MCP tool `detect_changes` with `repo: "AuraGo"`, `scope: "all"` and `worktree` set to the worktree path. A result with `partial: true` or `truncated: true` is not a clean check: run it again.
- **Commits.** Never `git add -A`. A commit step stages only its own paths and commits with `-- <paths>`. Read `git diff --cached --name-only` before the commit. New files named `AGENTS.md` and everything under `docs/` are git-ignored here: such paths carry `git add -f` in their step. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push.
- **Processes.** Stop only processes you started, by their PID, never by image name.
- **Lean execution.** One review per task is enough; fix Critical and Important findings and do not start a second review round. The dry run already proved each task green in order.

## 1. File structure

Tools and their inputs:

| File | Responsibility |
|---|---|
| `scripts/build-aura-saga-art.py` | `gen`, `build` and `contact` for a story's pictures and sprite sheets; writes the art folder, the atlas, provenance and the shelf members |
| `assets/aura-saga/stories/probe/art-spec.json` | Every prompt and every processing parameter of the probe's 12 pictures and 4 sheets |
| `scripts/build-aura-saga-audio.mjs` | Master (FLAC) to looping Ogg; `--make-test-master`; the manifest |
| `assets/aura-saga/stories/probe/songs.json` | The probe's song: origin, licence, style, hashes, loudness |
| `scripts/aura-saga-assets.mjs` | `checkAssets` and `webpSize`: spec, shelf, files, provenance, atlas and songs agree |

Made by those tools and shipped (about 1.94 MB together): `ui/3d/aura-saga/v1/probe/art/` (12 picture WebP files, 4 sheet WebP files, `atlas.json`, `provenance.json`), `ui/3d/aura-saga/v1/probe/audio/thema.ogg`, and the two members of the probe's entry in `ui/3d/aura-saga/v1/shelf.json`.

Changed client files (`ui/js/desktop/apps/aura-saga/`): `net.js`, `art.js`, `pack-schema.js`, `scene.js`, `audio-music.js`, `stage-sprites.js`, `stage-paint.js`, `stage.js`, `ui-shelf.js`, `ui-page.js`, `flow-play.js`, `flow.js`; `ui/css/desktop-app-aura-saga.css`; the probe's `places.json`, `people.json`, `beats.json` and `story.json`; the test kit `scripts/aura-saga-dom-kit.mjs`; `scripts/aura-saga-lint.mjs`. No module is added, so the load order and `module-loader.js` stay as they are.

Tests: `scripts/test-aura-saga-assets.mjs` (new) and additions to `scripts/test-aura-saga-{dom,audio,scene,schema,stage,ui,flow}.mjs`; the browser smoke test `ui/desktop_aura_saga_browser_test.go`. Guides: `assets/aura-saga/AGENTS.md` and the design document.

## 2. Task overview

| Task | Contract part | What it adds | `PASS` lines of the chain after it |
|---|---|---|---|
| 1 | A | The art builder, the probe's art spec and the 12 pictures, 4 sprite sheets, atlas and provenance it makes | not run (no suite or client file changes) |
| 2 | D | The song tool, the probe's `songs.json` and its looping test song `thema.ogg` | not run (no suite or client file changes) |
| 3 | C and B (pack) | The client: cover, ending panel, looping songs, the scene fixes the pictures need, and the probe's pack that uses them | 356 |
| 4 | B | The asset checks: spec, shelf, files, provenance, atlas and songs agree; budgets; the linter reports what they find | 372 |
| 5 | E | The browser smoke walks cover, pictures, sprites, song and an ending panel; the guide and the design amendments | 372 |

## 3. Graph checks measured for this plan

The root `CLAUDE.md` asks for a GitNexus impact check before an existing function, class or method is edited, and for a warning when the result is HIGH or CRITICAL. These are the results measured for this plan (`direction: "upstream"`, `summaryOnly: true`). The index was built 8 commits before the commit the code was built on, so every count is a lower bound: run each check again before you edit.

| Symbol | File | Risk | Direct callers (index) | Task | What the plan does to it |
|---|---|---|---|---|---|
| `spritesOf` | `ui/js/desktop/apps/aura-saga/scene.js` | **CRITICAL** | 1 (`describe`) | 3 | Adds one condition to the test that skips a person's automatic sprite (a sprite that answers for the person). |
| `musicOf` | `ui/js/desktop/apps/aura-saga/scene.js` | **CRITICAL** (partial) | 7 | 3 | Returns a song description when `story.music` names the cue; the synth description stays the fallback. |
| `describe` | `ui/js/desktop/apps/aura-saga/scene.js` | **CRITICAL** (partial) | 62 | 3 | A beat picture gives empty `sprites` and `hotspots`. |
| `draw` | `ui/js/desktop/apps/aura-saga/stage-sprites.js` | **CRITICAL** (partial) | 135 | 3 | Returns the list of sheet ids it drew; it drew nothing differently. |
| `showEnding` | `ui/js/desktop/apps/aura-saga/flow-play.js` | **CRITICAL** | 2 | 3 | Passes `art: stage.showEnding(id)` to the ending page. |
| `coverNode` | `ui/js/desktop/apps/aura-saga/ui-shelf.js` | LOW | 1 | 3 | Marks the cover `paint` and swaps in the cover picture when it loads. |
| `lintStory` | `scripts/aura-saga-lint.mjs` | LOW | 2 | 4 | Appends the findings of `checkAssets`. `lintFiles` is not edited. |
| `auraSagaVersioned` | `ui/desktop_aura_saga_browser_test.go` | LOW | 1 | 5 | Sets `nosniff` on a 200 answer too. |
| The other functions of the AuraSaga client modules (`stage.create`, `net`, `art.create`, `audio-music` `create`, `flow-play` `start`/`resumeFrom`/render step, `flow.snapshot`, `ui-page.ending`, `pack-schema` story rule) and the test kit (`FakeSource.stop`, `FakeAudioContext.close`) | `ui/js/desktop/apps/aura-saga/*.js`, `scripts/aura-saga-dom-kit.mjs` | UNKNOWN: members of objects the index does not resolve, or new symbols (`artState`, `check_id`) | – | 3 | Text search: they are called only from that folder and from the suites `scripts/test-aura-saga-*.mjs`. |

**Warning.** Five rows are CRITICAL. Read them before you call them dangerous: the AuraSaga client modules are classic scripts that hang their functions on one namespace object, and the index matches common names such as `describe` and `draw` across the whole repository (62 and 135 "direct callers", nearly all in other apps), and three of the five results are marked `partial`. A text search over `ui/js/desktop/apps/aura-saga/` and `scripts/` finds the real callers: `spritesOf` and `musicOf` are called from `scene.describe` and from `flow-play.js`; `describe` from `flow-play.js` and the suites; `stageSprites.draw` from `stage.js`; `flowPlay.showEnding` from the end of a beat in `flow-play.js`. Every change keeps the old shape of what the caller receives (an extra field or an extra return value no old caller reads), and Task 3's steps repeat this warning where the edit happens. If a check now reports a higher risk than this table, or a diff of those steps does not apply and you would have to rearrange the function to make room, stop and report before you change anything.

An UNKNOWN result is not an all-clear. For the UNKNOWN row the text search above is the evidence; repeat it for the member you change before you edit.

## 4. Decisions and known limits

The contract's section 0 lists the seventeen decisions D1 to D17 with their reasons. The ones a reader of the design document will not expect:

- **D2: the raws stay outside the repository.** The raw PNGs live in `C:/disposable/aura-saga-art/<story>/raw/`, one fixed folder per story, and this plan's Task 1 reads them. The WebP files are the pictures that were looked at; provenance records each raw's SHA-256. A lost raw means a redraw with `gen`: Codex draws other pictures, every stand and sprite position of the pack must be checked again, and the hashes of Task 1's check change.
- **D3: Python for the builder, Node for everything that runs in the chain.** Node has no image library in this repository, and Pillow does the LANCZOS scaling, premultiplied alpha and WebP. The asset check that guards the files is a Node suite; no test needs Python or Codex.
- **D6: a sheet is a grid with real alpha, cropped to the union of its frames.** All frames of a sheet are cut to the same box and the pivot is at the feet, so the figure does not jump. A sheet whose frames boil on the stage ships as a single still frame. The boat's clip leaves out the frame that lacks the mooring rope.
- **D9: at an ending the stage shows the picture `ending_<id>` and the ending page moves to the lower part of the stage.** Without the picture, in the narrow layout and on a low stage the full page of phase 2 stays.
- **D10 and D13: a song is one more kind of layer, read as bytes.** `story.music` maps a cue to a file; a cue that is not in the map stays a mood of the procedural music. The client accepts a song only when its first four bytes are `OggS`, because the asset server sets the content type from the operating system's table. A song that cannot be loaded plays the procedural mood of the same cue.
- **D12: the probe's song is a synthetic master, rendered by the tool itself.** It proves the pipeline and is not music of the quality phase 5 needs. The prompt for a real YuE2 replacement is in contract section 7 (solo cello and soft felt piano, D dorian, slow, no drums, no vocals); replacing it is an optional step for the user, one command with `--accept-new-master thema`.
- **D14: the song plays at `SONG_LEVEL = 0.4` of the music bus.** The songs are normalised to -16 LUFS and the procedural voices never exceed 0.12.
- **D16: the probe's art and song ship.** They are about 1.94 MB together (the contract guessed 3.5 MB before the build), because the probe is the only story on the shelf until phase 5.
- **D17: the first deploy to the test server is part of the acceptance.** After landing, the user checks the cover, a place picture, a sprite and the song through the real asset server with the 64-character build version. Phase 2 and 3 each found a fault there that no fixture had.
- **Added by the build: the shore has no `pegel` band.** The procedural water line looked crude over the painted pictures (a flat translucent rectangle with a hard edge across the gravel and the child's legs), so `ufer` and its flood variant no longer use it, and the asset check warns about `pegel` on a place or variant that has a picture. The suites that test the effect add it to their own copy of the pack.

Known limits of this phase:

- **The test song is not real music.** A singing bowl over a warm pad; the bell every five seconds is audible as a pattern. Fine for a test master, not for a story.
- **`SONG_LEVEL` 0.4 has not been tuned by ear on a real system.** It was measured (-16.3 LUFS around the loop seam as in the middle, no clipping, no audible click) and listened to through the browser the smoke test uses, which is muted.
- **The first real server has not served these files.** Cover, a place picture, a sprite and the song are checked by the user on the test server (D17).
- **At 1280×800 the probe's ending text is taller than the panel.** The panel (55 % of a 450 px stage) scrolls to the focused button and its top padding scrolls away; everything stays readable.
- **A failed song stays off until the page is reloaded, and the synth plays instead.** A network or timeout failure is remembered by URL for the session; a delayed retry could come later.
- **The size caps run after the body is buffered.** The client reads the `content-length` header first, but a same-origin answer without one is read whole before the cap fires. The files are the product's own.
- **The builder's writes are not atomic.** A failed `build` leaves the files it had written; it checks everything before it writes, patches `shelf.json` last, and is fixed by running it again.
- **The builder has no automated check with a stand-in Codex.** A `CODEX` value ending in `.py` runs a script through the current Python, but no test uses it; `gen` was exercised on real Codex only.
- **`pegel` only on places without a picture.** The asset check warns when it is set on one that has a picture; it does not refuse, so a story can still choose the band.
- **The pictures are tied to their placements.** The coordinates of stands and sprites in `places.json` were set on these pictures (checked on composites and on the real stage). A redrawn picture needs the same check.
- **Shared files move.** This plan was written at commit `cc83021af`. It changes `package.json`, `scripts/aura-saga-lint.mjs`, `ui/desktop_aura_saga_browser_test.go` and the client modules of AuraSaga with diffs; the dry run lists which of them changed on `main` since.

## 5. Dry run of this plan (2026-12-09)

The five task files were replayed by a script that reads only their Markdown: it wrote every `File:` block, applied every `diff` block with `git apply`, ran every `Run:` command in order and compared the result with its `Expected:` line. The replay ran in a fresh worktree at `cc83021af`, the commit the code was built on, with a real copy of `node_modules`. Commit steps were not executed; the script checked that every changed file is named by one. The replay ran twice, the second time on the final Markdown with the measured `PASS` counts written into it.

Result:

- **37 of 37 commands gave what the plan expects.** The 10 red steps failed, each for the reason its step names: the art builder and the song tool refuse a story that has no spec or manifest; the seven client suites each fail on their first new check (`net.paths.audio` is not a function, `music.state` is not a function, `d0.image` is `null` instead of `steg`, no `story.music` rule, `showEnding` is not a function, no `data-sg-art`, no `data-sg-cover="art"`); and the asset suite cannot find `scripts/aura-saga-assets.mjs`.
- **All 30 `diff` blocks applied** without change.
- **The art build gave the same files.** `build` printed `built 12 pictures, 4 sheets, 1715883 bytes`; all 16 WebP files, `atlas.json` and `provenance.json` equal their recorded sizes and hashes, each raw equals the hash recorded in provenance, and the shelf list equals the 16 names.
- **The song encode is byte-identical.** The test master rendered into the scratch folder has the SHA-256 `c4fa4b89...45ba`, the same as the master in the work folder of the raws; `thema.ogg` is 219543 bytes with SHA-256 `c70feccc...8c86`. Encoding the existing master a second time gave the same file.
- **The replay equals the built code:** 56 changed or new files in the worktree the code was built in, the same 56 in the replay, no difference in content (line endings set aside), the 17 binaries equal by SHA-256, and no changed file that a commit step does not name.
- **`npm run test:aura-saga`** printed 356 lines that start with `PASS` after Task 3 and 372 after Task 4 and Task 5 (the asset suite adds 16). Tasks 1 and 2 change no suite and do not run the chain.
- **The Go guards** (`go test ./ui -run "(?i)(AuraSaga)"`) passed after Tasks 3, 4 and 5.
- **The browser smoke test passed** in headless Chrome on the replayed files, run outside the shell sandbox. It walks the cover, the prologue picture and the song, the place `steg` with the ferryman, and the ending `bleiben` with its panel, and saw no 409, no unexpected fixture call and no page error.
- **`main` has not moved.** When the replay ended, `main` still stood at `cc83021af`. Each of the 30 diffs was checked against the version of its file on `main` (`git apply --check`, in a temporary folder): all 30 apply.

What the dry run does not show:

- The commit steps and the graph checks before them were not run.
- The replay read the raws of the work folder; it did not run `gen`. A redraw by Codex is not reproducible and would change every placement (section 4).
- The full `go test ./ui`, the other browser suites and the Go packages outside `ui` were not part of the replay.
- No real server has served the files, and nobody has heard the song through speakers (section 4).
- The replay proves that the plan produces the tested code. It does not judge the code again: that was done by the combined review of the parts and by looking at the composites and at the real stage in a browser (contract file, section 13).
