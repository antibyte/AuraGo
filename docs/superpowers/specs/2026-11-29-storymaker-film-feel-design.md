# Storymaker film feel (package 1)

Status: package scope (A to D) approved by the user on 2026-11-29; spec awaiting review. No plan and no code yet.
Builds on `2026-11-01-storymaker-contract.md` (§2 story format, §6 timing rules), `2026-11-22-storymaker-measured-checks-design.md`
(the frame probe, `checks.js`), `2026-11-21-storymaker-creation-modes-design.md` (free mode) and the `style.compose: "v2"` rules.

## Goal

Make agent films feel edited and acted, not just staged, without making the model-facing surface bigger. The two models in use
(agnes-3.0-flash, step-3.7-flash) failed a 14-method drawing facade, so the engine does the work. The model learns three camera
words and two optional outline fields; every refusal carries a concrete fix.

A. Shots inside a scene: instant camera cuts on the same stage, plus an automatic cut plan for long multi-actor scenes.
B. Walks with planted feet: a distance-driven walk cycle, accelerate/cruise/decelerate, a settle, automatic footsteps.
C. Checks: a `pop` finding from the frame probe and two craft lints for shot variety. None of them ever blocks.
D. Planning: a logline and a short per-scene intent in the outline, carried into the fill packets.

## Source of the ideas

The MIT-licensed "stickman-skill" (`skills/stickman`):
- `film-craft.md`: plan before drawing (logline, beat sheet with action, feeling, camera and sound), start a new space with a
  wide shot, mix shot lengths ("equal shot lengths" is a listed failure).
- `production.md`: one world per space, so each shot is only a camera on it; a walk ends with a 0.3 to 0.4 s settle.
- `engine/motion.js`: `makeWalk`, whose clock is the position along the path so a stance foot never slides; `ramp`, which
  accelerates over the first 14 %, cruises and decelerates over the last 14 %; `plants()`, the footfall times for the mix.
- `sound.md`: a footstep lands about 0.03 s before the contact.
- `scripts/audit.py`: a pop is a mean frame difference above 6/255 at 320x180 that is not at a cut.

The licence would allow reuse, but no code is copied: the player's tracks, scheduler and probe differ, so the rules are written
anew for them. The footstep recordings are Kenney "Impact Sounds" (CC0), as shipped with the skill.

## Decisions for the user

Each item is a real choice. The recommendation is what this spec describes.

1. **How a cut is written.** Recommended: three new values of the existing camera `op`. `wide`, `medium` and `close` mean
   "cut to this framing", for example `{"do":"camera","op":"close","target":"bob","cue_phrase":"..."}`. No new field is needed.
   The full schema grows by three enum values, the compact one not at all.
   Alternatives: `op:"cut"` plus a new beat field `framing`; or a scene-level `shots` array (a second timing system next to the
   beats, and one more place where cue_phrase must resolve).
2. **Opt-in.** Recommended: everything that changes how a film plays sits behind a new composition level
   `style.compose: "v3"` (= v2 plus film feel): ramp, walk clock, settle, enter/exit length, automatic cut plan and footsteps.
   New agent projects get v3. Existing v2 projects and editor projects stay as they are, and a revise job never upgrades.
   The cut ops, the checks and the outline fields need no switch.
   Alternative: the leg clock for every story (old films would change their leg motion, never their timing).
3. **Automatic cut plan.** Recommended: on in v3, done by the player, and conservative (see A).
   Alternatives: off; or the Studio writes cut beats into the story, which the model then sees and fights in patch_scene.
4. **Enter and exit length in v3.** Recommended: computed from the distance like a walk, clamped to 0.6 to 2.0 s, times the
   rhythm factor. With planted feet, today's fixed 0.6 s turns into a 6 Hz leg blur. Unclamped, the starter stride needs about
   3.8 s from off stage to the centre.
5. **Footsteps.** Recommended: on when a v3 story has `auto_sfx` true and the environment has a surface.
   env.abstract-tech and env.board stay silent. Assets: Kenney CC0, 4 surfaces x 4 takes, in the house WAV format.
6. **Class of `pop`.** Recommended: a warning with the advisory class (one optional fix loop, never an open check, never
   blocking). Alternatives: the craft class (check loop while rounds remain, left ones become open checks) or hard.
7. **Shot lints.** Recommended: minor and advisory, only in v3 stories, so editor films get no new notes.
8. **Logline and intent.** Recommended: optional free text (logline at most 160 characters, intent at most 80), never
   refused, clipped with a repair note. A camera word in the intent steers that scene's direction framing.
   Alternative: structured `feeling`/`shot` enums. Enum refusals cost rounds, and the feelings would copy the expression list.
9. **Walk speed versus measured stride.** Recommended: v3 keeps today's walk speed (`cycle.walk.speed`, so walk timing stays
   as predictable as in v2), and only the legs follow the distance through `walk.stride_px`. If a model's measured stride is
   far from that speed, its legs simply cycle faster or slower; the feet stay planted either way.
   Alternative: the v3 walk speed follows the measured stride, which changes walk lengths in v3.

## A. Shots inside a scene

### The cut op

- **Beat:** `{"do":"camera","op":"wide"|"medium"|"close", target?, cue? | cue_phrase?, with?, delay?}`.
- **Zoom:** the §6 framings, wide 1.0, medium 1.35, close 1.9. It is the same stage, so every position stays; only the camera
  window changes. The 180-degree rule therefore holds by construction.
- **Subject:**
  - `target` (actor, instance, spot or `board`, checked by the existing `checkTarget`);
  - else the scene speaker when on stage;
  - else the first actor;
  - else the stage centre.
  - `wide` always shows the whole stage and ignores the target.
- **Framing:** one function, `shotFocus(framing, subject, t)`, is shared with the scene's starting camera. The focus point is
  `focusOf(subject, t)` at the cut time. A medium cut without a target follows the v2 caption rule (`compose.mediumFocusY`),
  exactly like a medium start framing. The camera does not follow a subject that walks after the cut.
- **Scheduling (amends §6 step 2):**
  - A cut has duration 0 and no lead.
  - It has no scheduling target, like `wait` and `sfx`, so it never waits for its subject's running beat.
  - A cue puts it on the marker. `with:"prev"` puts it at the previous beat's start. Otherwise it sits at the cursor.
  - The next beat starts at the cut.
- **Player:**
  - A cut is a zero-length segment on `zoom`, `cx` and `cy`.
  - A camera move that runs across a cut is overridden from the cut on, because the track reads the latest segment.
  - A scene with a cut has its own camera (`hasOwnCamera`), so the v2 push-in stays off.
- **Minimum shot length:** a cut less than 0.5 s after the narration start T, or after the previous cut, is dropped.
  - The player reports `invalid_value` (warning) at the beat: "This cut comes 0.3 s after the previous one; a shot shorter
    than 0.5 s flickers, so the player drops it."
  - Fix: "Cue the cut on a later phrase with cue_phrase, or remove it."

Validation (`validate.go`, camera case):
- **Op set:** zoom, pan, focus, shake, wide, medium, close.
  - An unknown op is an error `invalid_value`: "A camera op is zoom, pan, focus, shake, or a cut to wide, medium or close, not
    "cut"."
  - Fix: `Use "op": "medium" to cut to a medium shot, or "op": "zoom" to move the camera.`
- **amount or duration on a cut:** a value above 0 is a warning `invalid_value`: "A cut is instant; its duration is ignored."
  Fix: `Remove "duration", or use "op": "focus" for a camera move.`
- **Where cuts are valid:** cut ops are valid at every compose level. Stories saved before this change cannot contain them,
  because they were refused.

### Automatic cut plan (v3 only)

The plan applies to a storyboard scene when all of these hold:
- the scene has no own camera;
- the speaker is a placed actor;
- at least two actors are placed;
- the scene has no block and no chart show (blocks stand in the world, and a medium shot can hide them).

How the plan is found:
- **Talking stretch:** the longest interval inside [T + 2.5 s, narration end - 1.0 s] that overlaps no window
  [start, end + 0.3 s] of a show, hide, enter, exit, walk, move, highlight, camera or say beat. Pose, gesture, emote, look,
  sfx and wait beats do not block.
- **Cuts:** if the stretch is at least 3 s long, the player cuts to medium on the speaker at its start and back to wide at
  its end. These cuts replace the push-in. Otherwise the scene keeps the push-in.
- **Guarantees:** the wide establishing shot and "nothing new appears off-frame" hold by construction. The plan is a pure
  function of the beat log.
- **Known gap:** Go's `framing_monotony` reads the story, so it does not see automatic cuts. That is accepted.

### Cuts for the checks and the layout run

- **`SM.camera.cutTimes(cam)`:** the scene-local times > 0 of zero-length zoom/cx/cy segments, one per frame, at most 64.
  - Cut beats, automatic cuts and old zero-duration camera beats all count.
  - Compile keeps `scene.cuts` and `scene.beatTimes` (`[{j, do, start, end}]`) on the timeline. They live in the worker only,
    never in the report or the schedule, so the helper workers' schedule comparison is unaffected.
- **Code scenes:** `api.camera.zoom/pan(..., {dur: 0})` is a cut. The code-scene info, which already carries `duration`,
  gains `cuts`.
- **Layout run:** in a scene with cuts, actor and prop boxes at the hold frame are measured under the base window (zoom 1).
  - An actor that a close shot leaves out is therefore not `offscreen`, and overlaps are judged on the stage.
  - Texts, blocks and the caption keep today's measurement.
  - In such a scene, the fix of `offscreen` on a block adds "or cut to a wide shot while the block is shown".

## B. Walks with planted feet (v3 only)

### The walk clock

- **Stride:** every walking interval (enter, exit, walk; code-scene walkTo) carries `stride`, in design pixels per cycle at
  the walk's mean depth scale, the same mean that `walkSeconds` already uses.
  - It is the character's `walk.stride_px` (a new catalog field: design px per cycle at depth 1 and scale 1).
  - Without that field: `cycle.walk.speed / 100 x 1920 x cycle.walk.period`, 307 px in the starter catalog.
- **Clock:** `evalEntity` gives `walkCycles = |P(t) - P(t0)| / stride`, where P is read from the actor's own x/y tracks.
  - The 2D rig samples `cycle.walk` at `frac(walkCycles)`.
  - The 3D model rig samples `walk-happy` at `frac(walkCycles) x clip duration`.
  - A stance foot then moves with the ground at any speed, ease, rhythm or explicit duration.
  - Without v3 `walkCycles` is absent, and `walkTime = t - t0` drives both rigs as today.
- **Calibration of the three model characters:** a plan task measures once with the real player:
  - the stance sole's horizontal travel per clip cycle, in design px at depth 1;
  - the clip phases of the two heel strikes (`walk.contacts`).
  - The task commits the numbers to the character table in `assets/storymaker/lib/catalog.mjs`.
  - Without `walk.contacts`, the contacts are [0, 0.5] (the two contact keys of `cycle.walk`).

### Ramp, enter/exit length and settle

- **Ramp:** a new internal ease `ramp` in `ease.js`, stickman's ramp with r = 0.14 and lead fraction 0.844 (LEAD table).
  - A story cannot name it; `isEase` is unchanged.
  - In v3, `defaultEase` returns `ramp` for enter, exit and walk, and code-scene walkTo defaults to it. An explicit `ease` wins.
- **Enter/exit length in v3:** `clamp(walkSeconds(from, to), 0.6, 2.0) x f` instead of `0.6 x f`. Walk keeps
  `walkSeconds x f`.
- **Blends:** `evalEntity` also gives `walkWeight` (0 to 1).
  - Start: the weight rises over the first 0.18 s of a walk. The 3D rig has this today; the 2D rig gains it.
  - Settle: in v3 the end blend no longer runs inside the walk. After t1 the cycle holds its phase at t1, and the weight falls
    to 0 over 0.35 s while the actor stands. When a new walk starts, it wins.
  - Turning: the turn into and out of profile follows the weight. The 3D rotation is interpolated; the 2D rig switches its
    view at weight 0.5.
  - The settle adds no scene time and does not change `entityEnd`; it ends inside the layout run's 0.5 s hold margin.
- **Determinism:** `walkCycles`, `walkWeight` and the settle are pure functions of t, the entity's tracks and its walk
  intervals. No state carries across frames, so a frame renders the same in any order and in any worker.

### Footsteps

- **When:** a v3 story with `style.auto_sfx` true, in a scene whose environment entry has `surface`.
- **Footfall times:** a footstep falls wherever `walkCycles` crosses n + c, for a contact c and n = 0, 1, ...
  - Only strictly after t0 + 0.05 s and up to t1.
  - Only while the actor is visible (alpha > 0.05).
  - Times are solved by bisection (40 iterations) on the monotone distance. Walks with ease back-out or bounce-out get none.
- **Sound and take:** the sound is `sfx.step-<surface>`. The take comes from `pickTake(sceneId, j, entry, k, lastTake)`, with k
  the footfall index.
- **Event time:** footfall - 0.03 s - take impact, clamped at 0.
- **Cap:** at most 40 per walking beat (`MAX_FOOTFALLS` in `walk.js`).
- **Go:** `sfxEventBound` adds 40 for each enter, exit and walk beat of a storyboard scene when the story is v3 with auto_sfx.
  It is an upper bound and does not look at the surface. A test pins the 40 against `walk.js`.
- **Assets:** 16 takes, `assets/storymaker/sfx/step-{wood,concrete,carpet,grass}_{1..4}.wav`, from the skill's Kenney files.
  - The originals are `skills/stickman/sfx/footstep-{carpet,concrete,grass,wood}-00{0..3}.ogg` in github.com/michxlai/stickman-skill
    (Kenney "Impact Sounds", CC0 per its `sfx/CREDITS.txt`). The plan task downloads them once into an empty scratch folder,
    converts them and commits only the WAV results.
  - Converted to the house format: 48 kHz mono PCM16, loudest 50 ms at -18 LUFS, sample peak at most -1.5 dBFS, measured
    onset/peak/impact, align peak.
  - Source: `{"kind":"recording","basis":"Kenney Impact Sounds footstep_<surface>_00N","url":"https://kenney.nl/assets/impact-sounds"}`.
  - `hit` has `dip_db` 0 and an `over_db` set by ear with earshot.
  - Also needed: rows in the README sha256 table and in `sfx.test.mjs`, a CC0 row in `licences/THIRD_PARTY_LIBRARIES.md`, and
    catalog name keys in the 16 locales. Nothing is fetched at build or run time.
- **Surfaces** (new catalog field `surface` on environments):

  | Surface | Environments |
  |---|---|
  | carpet | office |
  | wood | home-office, living-room, classroom, plain-stage |
  | concrete | server-room, laboratory, workshop, medical-office, city-street |
  | grass | park |
  | none (silent) | abstract-tech, board |

- **Free mode:** code scenes emit no sfx events, so walks in code scenes get no footsteps.

## C. Checks

### `pop` (frame probe, catalog and free mode)

The check reads the probe's existing per-frame `d` series: no extra rendering, same 20 s deadline.

- **Rule:** frame n is a pop when both hold:
  - d[n] >= 0.025 (stickman's 6/255);
  - d[n] >= 3 x max(d[n-1], d[n+1]). This is a one-frame spike, so walks, pans, shakes and spring entries never count.
- **Exempt windows:**
  - each scene from its start frame to its settled frame + 1 (cuts between scenes and entry transitions);
  - frames f-1 to f+1 around every cut (`scene.cuts`);
  - frames f-1 to f+1 around every burned caption line change;
  - frame 0;
  - any reported flash window.
- **Output:** one finding per scene, the largest spike, with `at_seconds` scene-local.
- **Calibration:** the first plan task runs the probe on the real fixtures (agent-firewall-run, agent-varied). It should find
  no pop there; if needed, the threshold is tuned within 0.02 to 0.04.

The message is "The picture jumps at once at 2.4 s without a cut." Path and fix depend on the scene:

- **Storyboard scene, a beat starts or ends within one frame** (from `scene.beatTimes`):
  - Path: `/scenes/i/beats/j`.
  - Fix: "Beat j (show) changes the picture at once. Let it change over at least 0.3 s ("entry":"fade" or "pop" for show,
    "duration":0.4 for hide and move), or hide the jump behind a cut: add {"do":"camera","op":"medium","with":"prev"} right
    after it. Send patch_scene with the whole beats list, then check again."
- **Storyboard scene, no beat found:** path `/scenes/i`, the same advice without a beat number.
- **Code scene:** "Something in the drawing jumps at once here. Tween it over at least 0.3 s (fadeIn or moveTo with dur 0.3 or
  more), or make it a camera cut with api.camera.zoom(1.35, {start: 2.4, dur: 0}). Change the source with put_code, activate
  it with put_scene, then check again."

### Shot lints (player lint, v3 storyboard scenes)

A shot runs from a scene's settled frame, or from a cut, to the next cut or to the next scene's start frame.

- **`shot_monotony`** (whole film):
  - Fires when the film has at least 5 shots and every shot length is within ±20 % of the median.
  - One finding at `/scenes`, naming the longest storyboard scene with an actor.
  - Fix: "In scene s3 cut closer in the middle of the narration: add
    {"do":"camera","op":"medium","target":"anna","cue_phrase":"Daten sicher"} with patch_scene and the whole beats list. Mix
    short shots (1 to 2 s) with long ones (4 to 6 s)."
  - The phrase is the two middle words of that narration, with markers and punctuation stripped, so it always resolves.
- **`establishing_missing`** (one scene):
  - Fires for a storyboard scene with at least one cut, whose first shot is not wide, in a new place (the first scene, or a
    different environment from the scene before).
  - Path: `/scenes/i/camera`.
  - Fix: "Show the new place whole before the first cut: patch_scene with {"camera":{"framing":"wide"}}. Keep the cut beats."

### New codes

| Code | Measured | Severity | Class | Modes |
|---|---|---|---|---|
| `pop` | page frame probe | warning | advisory | catalog and free |
| `shot_monotony` | player lint, film | minor | advisory | catalog, v3 |
| `establishing_missing` | player lint, scene | minor | advisory | catalog, v3 |

Each code needs:
- a constant in `model.go`;
- an entry in `IssueAdvisory`, so it never blocks and is never an open check;
- `pop` also in the `probeCodes` allowlist in `render/compilecheck.go`;
- an entry in `ISSUE_CODES` in `storymaker-core.js` and in its pinned list in `ui/desktop_storymaker_guards_test.go`;
- `storymaker.issue.<code>` in all 16 locales (a real translation each);
- a row in the contract's issue table.

## D. Planning

- **Outline data:** gains `logline` and a per-scene `intent`, for example:
  `{"template":"concept_explainer","logline":"Anna learns that one password is not enough.","scenes":[{"id":"s1","narration":"...","intent":"worried; close on Anna"}]}`.
  - Both fields are optional and never refused.
  - Text longer than 160 or 80 characters is clipped at a word boundary and reported in the answer's repairs (`noteRepairs`).
- **Prompt:** the outline workflow asks in one line: "Add logline: the film in one sentence. Give each scene an intent: the
  feeling and the camera (wide, medium or close)." The example and the outline tool schema show both fields.
- **Storage:** `project.json` gains `Project.Logline` and `Project.Intents` (scene id to intent). The outline writes them next
  to `SetAgentMeta`, the same way as the template; the latest accepted outline wins. The story format does not change.
- **Fill packet (catalog and free, compact included):** `logline` at the top level and `scene.intent`.
  - Growth is at most 160 + 80 characters plus the keys: about 280 bytes in Latin script, up to about 760 bytes in CJK.
    A test caps it at 800.
  - The free API card (2388 of 2400 bytes) is untouched.
- **Framing hint (catalog fill):** when the intent contains exactly one of the words wide, medium or close (ASCII, any case,
  whole word), it replaces `direction.framing` for that scene, and the worked example follows it. `DirectionPlan` and the craft
  lint keep the role-based plan.
- **Unchanged:** the check and revise packets.

## Catalog mode and free mode

| Feature | Catalog (storyboard scenes) | Free (code scenes) |
|---|---|---|
| Cut op | yes | no beats; `dur: 0` camera tweens count as cuts for `pop` and the layout run |
| Automatic cut plan, shot lints | v3 | no |
| Walk clock, ramp, settle | v3 | v3 for walkTo, no API change |
| Footsteps | v3 with auto_sfx | no |
| `pop` | yes | yes, with a put_code fix |
| Logline, intent | carried, plus the framing hint | carried only |

## Backwards compatibility

- **Rendering:** a story without "v3" renders exactly as before. The cut ops are new syntax. Ramp, walk clock, settle,
  enter/exit length, the automatic cut plan and footsteps are v3 only. The catalog additions (4 sounds, `surface`, `walk`) are
  read only by v3 code, or by an sfx beat that names one of the sounds.
- **compose:** the validator accepts "", "v2" and "v3"; fix `Leave "compose" out, or use "v2" or "v3".`
  - v3 includes every v2 rule: `SM.compose.isV2` becomes "level >= 2", `StoryLayoutOptions.CaptionRule` uses level >= 2, and
    compile passes the stage the v2 rules for v3.
  - The test that refuses v3 changes to refuse v4.
- **Findings:** `pop` can appear in the compile report of an old story. The layout change only touches scenes with cuts,
  including old zero-duration camera beats. Both change findings, never frames.
- **Agent:** `storymaker_agent_handlers.go` creates projects with compose "v3". A v3 film differs from v2 by design: ramp
  walks, longer enters and exits, automatic cuts, footsteps.

## Tests (lean)

- **A:**
  - JS: a cut at a cue (zero-length segments, zoom 1.9, the default subject); a cut 0.3 s later is dropped with its warning;
    `cutTimes`.
  - JS: a v3 two-actor scene goes wide, medium, wide at the talking stretch; the same story at v2 has no cuts and keeps the
    push-in.
  - Go `validate`: the three ops are accepted; "cut" is refused with its fix; a duration on a cut gives a warning.
- **B:**
  - JS: in v3, `walkCycles x stride` equals the distance travelled at sampled times (ramp, linear, rhythm calm); the ramp speed
    is 0 at both ends; `walkWeight` settles from 1 to 0 over 0.35 s; a v2 fixture's compile report and sampled actor states
    equal today's (golden).
  - JS: footfall times increase, the count matches the cycles, takes rotate, the cap of 40 holds; there are none without v3,
    auto_sfx or a surface.
  - Go: `sfxEventBound`, with 40 pinned against `walk.js`.
  - assets: `sfx.test.mjs` covers the 16 takes; the catalog test checks surface values and walk numbers.
- **C:**
  - JS: the pop rule on synthetic series. A spike is found. The same spike at a scene start, in a transition, at a cut ±1 or
    at a caption change is not. A continuous ramp is not. One finding per scene, naming the beat.
  - JS: `shot_monotony` and `establishing_missing` on two small v3 fixtures; neither at v2.
  - Go: classification (advisory, never blocking, `probeCodes` keeps `pop`), the guard list, the locale keys.
- **D:**
  - Go: an outline with logline and intents is saved to `project.json`; over-long text is clipped with a note; missing fields
    are accepted; both fill packets carry the fields within 800 bytes; an intent "close" sets the direction framing.
  - Go: the outline schema has the fields.
- **One real-browser test** (`AURAGO_RUN_BROWSER_SMOKE=1`): a v3 check run with two actors, a walk on env.office with auto_sfx,
  a close cut and one show with entry none. Expected: `pop` at that show and none at the cut, `sfx.step-carpet` audio events,
  and no `offscreen` for the actor the close shot leaves out.
- **Acceptance** with a real model on aurago-test is the user's job.

## Out of scope

- Props in hands and hand-offs.
- A look pass (blur, vignette, grain, depth of field).
- Symbolic void scenes.
- Idea pitches and packaging.
- Not in this package either:
  - footsteps in code scenes, and a cut line on the free API card;
  - a camera that follows a walking subject;
  - lints for match on action, eyeline and shock cuts;
  - an editor switch for v3, and upgrading v2 projects;
  - stride calibration for user characters (`my.` and `lib.`).

## Files expected to change

- **A, cuts:**
  - `internal/storymaker`: validate.go, model.go (comments), voices.go (comment), studio_check.go (CaptionRule), compose tests.
  - `internal/server/storymaker_agent_handlers.go` (v3).
  - `internal/agent/native_tools_storymaker.go` (op enum) and tests.
  - `ui/js/storymaker`: new shots.js (shotFocus, cut op, automatic plan), camera.js (cutTimes), beats.js, compose.js (level),
    compile.js (cuts, beatTimes), layout.js, codescene.js, and worker-scene.js or host-core.js (code-scene cuts).
  - `scripts/storymaker-bundle-parts.js` and the generated bundles.
  - `reference/animation.md`, plus one house-style line in `internal/server/storymaker_agent_profile.go`.
- **B, walks and footsteps:**
  - `ui/js/storymaker`: new walk.js (clock, contacts, footfalls, weights), scene.js, render.js, model-rig.js, model-render.js,
    motion.js (ramp default, LEAD), ease.js, beats.js, codescene.js (walkTo).
  - `internal/storymaker/render/report.go` and its test.
  - `assets/storymaker`: lib/catalog.mjs, sfx/step-*.wav, README.md, test/sfx.test.mjs, test/catalog.test.mjs.
  - `scripts/build-storymaker-catalog.mjs` if its copy list is explicit.
  - Generated: `ui/img/storymaker/catalog.json` and `ui/img/storymaker/sfx/`.
  - `ui/lang/storymaker/*.json` (catalog names), `licences/THIRD_PARTY_LIBRARIES.md`, and the auto_sfx line in
    `storymaker_agent_profile.go`.
- **C, checks:**
  - `ui/js/storymaker`: checks.js, lint.js, compile.js.
  - `internal/storymaker`: model.go, issues.go and tests; `render/compilecheck.go` (probeCodes).
  - `ui/js/desktop/apps/storymaker-core.js`, `ui/desktop_storymaker_guards_test.go`, `ui/lang/storymaker/*.json`.
- **D, planning:**
  - `internal/storymaker`: studio_story.go, project.go, studio_packet.go and tests.
  - `internal/agent/native_tools_storymaker.go` (outline schema).
  - `internal/server/storymaker_agent_profile.go` (outline workflow and example).
- **Docs:**
  - The contract: §2 (compose v3, the op values), §3 (environment `surface`, character `walk`), §6 (cuts in the scheduler, v3
    walks, footsteps under Auto-SFX), and the issue table.
  - `documentation/manuals/{en,de}/34-storymaker.md`, `documentation/storymaker.md`, `prompts/tools_manuals/storymaker.md`,
    `reference/animation.md`.
