# Storymaker film feel (package 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Agent films feel edited and acted, not just staged: cuts inside a scene, walks with planted feet and footsteps, checks for picture jumps and shot variety, and a logline plus per-scene intent in the outline. The model-facing surface stays tiny.

**Architecture:**
- Everything that changes how a film plays sits behind `style.compose: "v3"` (v2 plus film feel). New agent projects get v3; v2 and editor projects render exactly as before.
- The player does the work: camera cut ops, an automatic cut plan, a distance-driven walk clock with ramp and settle, and footfall-timed footstep sounds.
- The compile check judges the frame-probe series it already has (`pop`) and lints shot lengths.
- The studio carries a logline and scene intents from the outline into the fill packets.

**Tech Stack:**
- Go: internal/storymaker, internal/server, internal/agent.
- A plain-JS player in ui/js/storymaker, bundled by `npm run build:ui`.
- Node test scripts: `npm run test:storymaker`, `node --test`.
- Kenney "Impact Sounds" footsteps (CC0), converted with ffmpeg.

---

## Documents

- Spec: `docs/superpowers/specs/2026-11-29-storymaker-film-feel-design.md`. The user approved it on 2026-11-29 with every recommended decision.
- `design.md` (this folder) holds the binding seams: names, order and file ownership.
  - Where a part file and design.md disagree, the part file wins.
  - The part files are generated from tested commits.
- `part-P.md` through `part-F.md` (this folder) hold the tasks, generated from the drafted commits.

## How this plan was made

- Each part was drafted as real code, one commit per task. The subject format is `smf <X><n>: ...`, and the body has Test, Red and Green lines.
- Drafting ran in the scratch worktree `C:\disposable\smf\chain` on base `99acbf32e`. Part D was drafted in parallel and rebased onto part C without conflict.
- One combined review covered parts P to D. Its findings are fixed in part F; E3's doc edits came in after the review.
- The part files were generated from the commits and replayed on the base in memory: 110 files, 0 differences from the tip.
- Binary files (the 16 footstep WAVs) are not inlined. The tasks name their commit and blob, and the replay checked those too.
- Branch tips in the local repo, for cherry-picking instead of retyping:

| Branch | Tip |
|---|---|
| smf-p | 02fe60a7a |
| smf-a | e4191b9c8 |
| smf-b | 59e99f01a |
| smf-c | 3b8b60db6 |
| smf-d | 534856768 |
| smf-e | 97a4f2836 |
| smf-f | 7a059d767 |

## Batches

| Part | Tasks | Content | Depends on |
|------|-------|---------|------------|
| P | 4 (P1-P4) | Compose level v3 (Go validator, `ComposeLevel`, `SM.compose.level/isV2/isV3`, caption rule), agent projects create v3, plumbing for the codes `pop`, `shot_monotony` and `establishing_missing` | base |
| A | 7 (A1-A7) | Camera cut ops `wide`/`medium`/`close` (Go, agent schema, player); `SM.shots.shotFocus` shared with the start framing; 0.5 s minimum shot; `cutTimes` and `scene.cuts`/`scene.beatTimes`; automatic cut plan (v3); code-scene dur-0 cuts; layout under the wide window in scenes with cuts | P |
| B | 9 (B1-B9) | Ramp ease; enter/exit 0.6-2.0 s; walk clock from distance; walkWeight with start blend and settle; measured stride and contacts of the three 3D characters; 16 Kenney footstep takes; environment `surface`; footfalls and `sfx.step-<surface>` events; `sfxEventBound` | A |
| C | 4 (C1-C4) | `pop` in checks.js with exempt windows; calibration on the real agent runs (browser test); `shot_monotony` and `establishing_missing`; codes reach the check answer as advice | B |
| D | 4 (D1-D4) | Outline `logline` and `scenes[].intent` (clipped, never refused); project.json storage; fill packets carry both (at most 800 bytes of growth); camera word in the intent steers framing | C (chain only) |
| E | 3 (E1-E3) | Agent profile v8 (outline ask, cut line, footsteps clause); one real-browser test of the whole package; contract, model reference, manuals, developer doc, tool manual, AGENTS.md | D |
| F | 7 (F1-F7) | Review fixes: footsteps without hit (narration −12 LU), chained walks carry weight and phase, each walking beat keeps its own footfalls, catalog version hashes the manifest metadata, non-text outline fields are dropped instead of refusing the outline, JSON-safe lint example and a checked assertion, gofmt | E |

- Total: 38 tasks.
- Land P to F together: the profile only teaches cuts and the outline fields in E, and F fixes defects from A, B and D.

## Before you start

- **Go on this Windows box:** GOTMPDIR must be a short backslash path, for example `C:\tmp\go-build-smf`. If `no such tool "vet"` appears, set `GOTOOLCHAIN=go1.27.4`.
- **Worktrees:** they need a real copy of node_modules, because a junction breaks the Storymaker vendor check.
- **Line endings:**
  - JS sources and `scripts/storymaker-tests/*.mjs` are CRLF in Windows working trees (LF in the index). Keep each file's endings, and never use `sed -i` on them.
  - Never convert eol=lf files to CRLF.
- **Git:** never use git stash in a worktree. The stash list is shared with the main checkout.
- **Generated files:** rebuild them, never edit them by hand.
  - Bundles: `npm run build:ui`, then `npm run check:ui`.
  - Catalog: `node scripts/build-storymaker-catalog.mjs`, then `--check`.
- **Footstep assets (B6):** the plan takes the exact bytes from the drafted commit. How they were made:
  - The originals are `skills/stickman/sfx/footstep-{carpet,concrete,grass,wood}-00{0..3}.ogg` from github.com/michxlai/stickman-skill (Kenney "Impact Sounds", CC0 per its `sfx/CREDITS.txt`), downloaded once into an empty scratch folder.
  - Each was converted to 48 kHz mono PCM16. Leading silence is trimmed to 10 ms before the first sample above 1 % of the peak, the tail to 10 ms after the last sample above 0.1 %, with a 10 ms fade-out.
  - The gain puts the loudest 50 ms at -18 LUFS, lowered further if the sample peak would pass -1.5 dBFS.
  - Onset is the first sample at 10 % of the peak; peak and impact are the largest sample.
  - The conversion script lives outside the repo at `C:\disposable\smf\tools\convert-steps.mjs`.
- **3D stride (B5):** `scripts/measure-storymaker-walk.mjs` (committed) re-measures `stride_px` and `contacts` if the character models change.
- **Timeouts:** under machine load, internal/storymaker/render and the server storymaker tests can pass Go's default 10 minutes. Use `-timeout 25m`.

## Batch-end checks

```
go build ./...
go vet ./internal/storymaker/... ./internal/server/ ./internal/agent/
go test ./internal/storymaker/... -count=1 -timeout 25m
go test ./internal/server -run "(?i)storymaker" -count=1 -timeout 25m
go test ./internal/agent -run "(?i)storymaker" -count=1
go test ./ui -run "(?i)storymaker" -count=1
npm run test:storymaker
node --test assets/storymaker/test/*.test.mjs
npm run check:ui
node scripts/build-storymaker-catalog.mjs --check
AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/storymaker/render -run "TestFilmFeelRealRun|TestCompileCheckRealRunsPopOnlyAtTheStamp" -count=1 -timeout 25m
```

The final state on the drafting chain (smf-f):
- Every line was green except one: `glyphs.test.mjs` "--check fails when glyphs.json differs" fails before this package too. It copies a hand-picked folder list into a temp dir without `assets/storymaker/icons`.
- `npm run test:storymaker`: 365 passed.

## Deviations from the spec and from design.md

- **Explicit `wide` is no own camera.** ApplyDefaults writes `camera.framing: "wide"` into every scene, so an explicit wide cannot be told apart from the default. It therefore does not count as an own camera (the same as the v2 push-in), and two-actor v3 scenes with framing wide still get the automatic cut plan. A non-wide framing, a target or a camera beat counts. The contract and the developer doc say so.
- **Clipped outline text is not reported through `noteRepairs`.** `noteRepairs` only carries umlaut fixes. The outline answer reports it in `clipped` (`{field, limit, was}` or `{field, note}`) plus `clipped_note`.
- **Stride includes the actor's scale.** Stride is `stride_px` × mean depth scale × the actor's `baseScale`, so the feet stay planted for scaled cast members.
- **Catalog fields live in other files.** The 3D characters' `walk` lives in `assets/storymaker/lib/model-characters.mjs`, and `surface` in `raster-catalog.mjs`, both validated in `raster-validate.mjs`. design.md had named `catalog.mjs`.
- **Footsteps have no `hit`.** The spec wanted a hit with over_db set by ear. F1 removes it, so steps sit at the plain sfx reference (narration I − 12 LU), like the repeated typing sounds.
- **Catalog version.** The version now hashes `catalog.json` with its version blanked (F4), so metadata-only changes move it. The new version on the chain is `a764ff4878a5`.
- **Walk planning moved to walk.js.** `SM.walk.planner` holds the walk planning and enter/exit lengths, because `beats.js` hit the 600-line static guard (580 now). `stepEvents` also lives in walk.js.
- **Early first cut.** A cut less than 0.5 s after the narration start says "...after the narration start". A cut with no cue at the first beat is therefore always dropped.
- **Chained walks.** A walk that starts within 0.35 s of the previous walk's end carries that walk's settle weight and cycle count (F2), instead of starting at weight 0 and phase 0.
- **Profile lines.** The cut line is in both the normal house style and the compact rules (rule 10). The profile name is `storymaker/v8/`.
- **The E2 browser test** reads the audio events through `Deps.ReportObserver` during a real render, because `CompileCheck` does not parse audio events. Its show beat is a full-frame chart: a small prop or headline popping in stays under the 0.025 threshold.

## Known limits and open items

- **Pop only sees large jumps.** It catches full-frame-scale jumps (d ≥ 0.025 at 64 px). Small elements popping in are not reported. That keeps false positives at zero on the real runs (largest non-exempt ratio 2.29 there).
- **Probe deadline.** The 20 s probe deadline does not reach the last scenes of long films. `flash_unverified` fires there, and those frames are not judged for pop either.
- **`framing_monotony` misses automatic cuts.** It reads the story, not the automatic cuts (accepted in the spec).
- **Carpet takes.** Takes 2 and 3 are byte-identical upstream, so carpet has three real variants.
- **CJK narration.** It yields no `shot_monotony` example phrase, because the middle-word split finds fewer than two tokens.
- **Pre-existing crash.** An `exit` with `to: "door"` on plain-stage throws a null `.x` in v2 and v3 alike. It is not touched here.
- **For the user on aurago-test:** footstep loudness and taste by ear, and how the automatic cut plan reads in real films.

## Execution

The drafted commits can be cherry-picked per part (smf-p ... smf-f) into an execution worktree. Each part is then reviewed and its batch-end checks run.
