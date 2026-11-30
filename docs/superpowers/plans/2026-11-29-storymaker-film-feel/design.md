# Storymaker film feel: binding seams

The spec is `docs/superpowers/specs/2026-11-29-storymaker-film-feel-design.md`. The user approved it on 2026-11-29 with every
recommended decision, including decision 9 (v3 keeps the walk speed; only the legs follow `walk.stride_px`). This file fixes
names, order and file ownership, so that the parts fit together. Where a part file and this file disagree, the part file wins,
because part files are generated from tested commits.

## How the plan is drafted

- Base: local main `99acbf32e`.
- Scratch worktree: `C:\disposable\smf\chain` with a real copy of node_modules (a junction breaks the vendor check).
- One branch per part, each started from the previous part's tip: `smf-p`, `smf-a`, `smf-b`, `smf-c`, `smf-d`, `smf-e`.
- One commit per task.
  - The subject is `smf <Part><n>: <imperative title>`, for example `smf A3: drop cuts closer than 0.5 s with a warning`.
  - The body has three lines:
    - `Test: <command that proves the task>`
    - `Red: <what failed before the change>`, or `Red: n/a (docs|assets|generated)`
    - `Green: <PASS evidence>`
- Generated files (`*.bundle.js`, `ui/img/storymaker/**`, catalog output) are rebuilt in the task that needs them, never edited
  by hand.
  - Bundles: `npm run build:ui` then `npm run check:ui`.
  - Catalog: `node scripts/build-storymaker-catalog.mjs` then `--check`.
- Never convert eol=lf files to CRLF. Never use git stash (the stash is shared with the main checkout). After writing JS or Go
  with an editor tool, check that regex backslashes survived.
- Lean tests, as the user wants: the spec's test list plus a test for each fix that matters. No property, mutation or stress
  suites.

## Parts and order

| Part | Content | Depends on |
|---|---|---|
| P | Foundation: compose level v3 (Go validator, `SM.compose`, CaptionRule, agent projects create v3) and the plumbing of the three new issue codes | base |
| A | Cut ops, minimum shot length, automatic cut plan, `cutTimes`/`beatTimes`, code-scene cuts, layout under the wide window | P |
| B | Walk clock, ramp, settle, enter/exit length, 3D stride calibration, footsteps (assets, surfaces, footfalls, `sfxEventBound`) | A |
| C | `pop` from the probe, `shot_monotony`, `establishing_missing` | A (cuts, beatTimes), B (v3 fixtures) |
| D | Logline and intent: outline schema, storage, fill packets, framing hint | C (chain only) |
| E | Contract, references, manuals, tools manual, agent profile lines, the one real-browser test, AGENTS.md notes | D |

## Binding names

- Compose:
  - Go: `style.compose` accepts "", "v2" and "v3". The fix text is `Leave "compose" out, or use "v2" or "v3".`
  - Player: `SM.compose.level(story)` returns 0, 2 or 3. `SM.compose.isV2(story)` means `level(story) >= 2`.
    `SM.compose.isV3(story)` means `level(story) >= 3`.
  - Go: `StoryLayoutOptions.CaptionRule` holds for level >= 2.
  - `storymaker_agent_handlers.go` creates agent projects with `Compose: "v3"`.
- Issue codes (Go constants in `model.go`), all in `IssueAdvisory`:
  - `CodePop = "pop"`, also in `probeCodes` in `render/compilecheck.go`
  - `CodeShotMonotony = "shot_monotony"`
  - `CodeEstablishingMissing = "establishing_missing"`
  - Each one also goes into `ISSUE_CODES` in `ui/js/desktop/apps/storymaker-core.js` and into `storymaker.issue.<code>` in the
    16 locales `ui/lang/storymaker/*.json`.
- Cut ops: the camera beat's `op` gains "wide", "medium" and "close". The cut zooms are wide 1.0, medium 1.35 and close 1.9.
- Player:
  - `ui/js/storymaker/shots.js` is new. It holds `SM.shots.shotFocus(framing, subject, t, ctx)`, the cut scheduling and the
    automatic plan `SM.shots.autoCuts(scene, log, ctx)`.
  - `SM.camera.cutTimes(cam)` gives scene-local times > 0, one per frame, at most 64.
  - On the compiled timeline, `scene.cuts` holds seconds and `scene.beatTimes` holds `[{j, do, start, end}]`. They live in the
    worker only and are never in the report or the schedule.
  - Code-scene info gains `cuts`.
- Walk: `ui/js/storymaker/walk.js` is new.
  - `SM.walk.cycles(entity, t)` and `SM.walk.weight(entity, t)`.
  - `SM.walk.footfalls(scene, entity, interval, catalog)` gives `[{t, k}]`.
  - `SM.walk.MAX_FOOTFALLS = 40`.
  - The `ramp` ease lives in `ease.js`; `isEase` does not accept it.
  - Walking intervals carry `stride`.
  - `evalEntity` gives `walkCycles` and `walkWeight` in v3.
- Catalog fields: `environment.surface` is one of "carpet", "wood", "concrete" or "grass", or absent. `character.walk` is
  `{stride_px, contacts:[c1, c2]}`.
- Sounds: `sfx.step-wood`, `sfx.step-concrete`, `sfx.step-carpet` and `sfx.step-grass`, 4 takes each.
- Planning:
  - Outline data gains `logline` (at most 160 characters) and `scenes[].intent` (at most 80). Both are optional; over-long text
    is clipped at a word boundary and noted in the repairs.
  - Storage: `Project.Logline` and `Project.Intents` (`map[sceneID]string`).
  - Fill packet: `logline` at the top level and `scene.intent`. A test caps the growth at 800 bytes.

## File ownership (shared files)

| File | Part and change |
|---|---|
| `internal/storymaker/validate.go` | P compose; A camera ops |
| `internal/storymaker/model.go` | P codes; A and B comments only |
| `internal/storymaker/issues.go` | P |
| `internal/storymaker/render/compilecheck.go` | P probeCodes |
| `internal/storymaker/render/report.go` | B sfxEventBound |
| `internal/storymaker/studio_story.go`, `project.go`, `studio_packet.go` | D |
| `internal/agent/native_tools_storymaker.go` | A op enum; D outline schema |
| `internal/server/storymaker_agent_handlers.go` | P v3 |
| `internal/server/storymaker_agent_profile.go` | E only (all prompt lines in one place) |
| `ui/js/storymaker/compose.js` | P |
| `ui/js/storymaker/beats.js` | A cut scheduling; B enter/exit length and stride |
| `ui/js/storymaker/compile.js` | A cuts and beatTimes; C lint hooks |
| `ui/js/storymaker/camera.js` | A |
| `ui/js/storymaker/codescene.js` | A dur-0 cuts; B walkTo ramp |
| `ui/js/storymaker/scene.js`, `render.js`, `model-rig.js`, `motion.js`, `ease.js` | B |
| `ui/js/storymaker/layout.js` | A |
| `ui/js/storymaker/checks.js` | C pop |
| `ui/js/storymaker/lint.js` | C shot lints |
| `ui/js/storymaker/host-render.js` | C, only if the probe must pass cuts or caption changes |
| `scripts/storymaker-bundle-parts.js` | A shots.js; B walk.js |
| `assets/storymaker/lib/catalog.mjs` | B |
| `ui/lang/storymaker/*.json` | P issue keys; B catalog name keys |
| `ui/js/desktop/apps/storymaker-core.js`, `ui/desktop_storymaker_guards_test.go` | P |
| Contract, references, manuals | E |

## Test commands

```
go build ./...
go vet ./internal/storymaker/... ./internal/server/ ./internal/agent/
go test ./internal/storymaker/... -count=1 -timeout 25m
go test ./internal/server -run "(?i)storymaker" -count=1 -timeout 25m
go test ./internal/agent -run "(?i)storymaker" -count=1
go test ./ui -run "(?i)storymaker" -count=1
npm run test:storymaker
node --test assets/storymaker/test/
npm run check:ui
```

- JS player tests live in `scripts/storymaker-tests/NN-*.mjs` and run through `npm run test:storymaker`. New modules:
  - `36-shots.mjs` (A)
  - `37-walk.mjs` (B)
  - `38-film-checks.mjs` (C)
- Go environment on this box: GOTMPDIR is a short backslash path such as `C:\tmp\go-build-smf`. If `no such tool "vet"`
  appears, set `GOTOOLCHAIN=go1.27.4`.
- An untracked half-written file from another session never appears in the scratch worktree, but if one breaks a build, report
  it and do not edit it.
