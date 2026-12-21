# WasBas 2D particles — Part 4: handbook and docs

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Document the 2D particle engine everywhere a WasBas user or developer looks. That means a handbook chapter, 28 reference entries, the F1 topic `particles`, the developer notes in `documentation/wasbas.md` and `internal/wasbas/AGENTS.md`, and a fresh handbook build that includes the PDF. Every example in these texts runs and gives exactly the output that is printed under it.

**Architecture:** This part writes text only and changes no engine behaviour. Three checks cover the examples:
- `go test ./internal/wasbas/manual/... -run '(?i)TestExamples'` runs the handbook examples on the interpreter at L1. It reads them from the generated `ui/wasbas-manual/examples.json` (`internal/wasbas/manual/examples_test.go:37`). Run and runtime-error examples must print their `output` block exactly. Graphics examples must end normally or at their frame limit (`internal/wasbas/manual/run.go:179-199`).
- `TestTopicExamplesRun` checks the F1 example (`internal/wasbas/reference/reference_test.go:210-230`). It must compile with no diagnostics, run to the end with stdout and come back unchanged from the formatter.
- The handbook build renders a screenshot of every graphics example. It uses Canvas2D and a virtual clock of exactly 1/60 s per frame (`scripts/wasbas-manual/shot.html`), so `UpdateParticles` without an argument is deterministic there.

Run examples print only Integer counts and the values of `RuntimeError`, and they use time steps that are exact binary fractions (1/16 and 1/32 s). They never stop on an exact life boundary, so their outputs follow from the Part 0 contracts (§8.4, §8.6, §9).

Generated handbook output is committed once, in P4-5 (D16). P4-1 and P4-2 generate it only to run the checks and then restore it (CR-3). From the P4-1 commit to the P4-5 commit, `TestFresh` is red at HEAD, because the sources are newer than `build.json`. The ai-media handbook plan of 2026-12-18 had the same gap.

**Tech Stack:**
- Handbook Markdown in `documentation/wasbas-manual/en`, with the dialect of `scripts/wasbas-manual/markdown.mjs`.
- `manual.json`.
- Go: the F1 topic table and its test.
- `npm run build:wasbas-manual`, which uses Node and Chrome.
- `go test` on the manual and reference packages.
- The GitNexus CLI.

**Files:**
- `documentation/wasbas-manual/en/54-particles.md` (new, P4-1): the chapter "2D particles".
- `documentation/wasbas-manual/manual.json` (P4-1): adds `"54-particles"` to part III, right after `"27-camera"`.
- `documentation/wasbas-manual/en/ref/c.md`, `d.md`, `f.md`, `m.md`, `p.md`, `u.md` (P4-2): the 28 reference entries, and the summaries and intros that name them.
- `documentation/wasbas-manual/en/ref/r.md` (P4-2, CR-1): the CallerLines remarks under `RuntimeError.Line` and `RuntimeError.File`.
- `documentation/wasbas-manual/en/appendix/f-glossary.md` (P4-2, CR-2): the entries Emitter, Particle and Zone.
- `internal/wasbas/reference/topics_lang.go` (P4-3): the F1 topic `particles`, after `devices`.
- `internal/wasbas/reference/reference_test.go` (P4-3): adds `"particles"` to the `TestTopics` list (D10).
- `documentation/wasbas.md` (P4-4): the prelude list, the CallerLines rule with the threads change of D5, the command-log note and the section on the `wb_gfx.draw_particle` row.
- `internal/wasbas/AGENTS.md` (P4-4): the prelude line (adds `llm`, `particles` and CallerLines) and one particles line.
- `ui/wasbas-manual/**` (generated, P4-5): handbook HTML, `examples.json`, `index.json`, screenshots, `wasbas-handbook.pdf` and `build.json`.

---

## Part 0 change requests

- **CR-1: P4-2 also edits `documentation/wasbas-manual/en/ref/r.md`.**
  - **Evidence:** `ref/r.md:799-800` says that an error raised inside built-in code "gives a line of the prelude file that RuntimeError.File names", and `ref/r.md:836` says that "An error raised inside a built-in collection names the prelude file".
  - **Why:** With CallerLines, which covers particles and, after D5, threads, this is no longer true for every prelude module. The reference must name the exception where the two properties are described.
  - **The change:** one added remark under each of the two properties (Task P4-2, Step 10).
  - Part 0 §2.2 says "No other file changes", so the file needs a CR.
- **CR-2: P4-2 also edits `documentation/wasbas-manual/en/appendix/f-glossary.md`.**
  - **Evidence:** `f-glossary.md:7` promises that every term the handbook sets in italics is in the glossary. `f-glossary.md:233` defines Particle with links to the 3D material only, and the glossary has no Emitter or Zone entry.
  - **Why:** The new chapter introduces *particle*, *emitter* and *zone* in italics.
  - **The change:** a new Emitter entry, a new Zone entry, and a Particle entry that also points to the 2D chapter (Task P4-2, Step 11).
- **CR-3: Generated output in P4-1 and P4-2 is temporary.**
  - **Evidence:** `TestExamples` reads the generated `ui/wasbas-manual/examples.json` (`internal/wasbas/manual/examples_test.go:37`). Part 0 §2.2 gives `ui/wasbas-manual/**` to P4-5 only.
  - **Why:** P4-1 and P4-2 must run `npm run build:wasbas-manual -- --no-pdf` before `TestExamples`. Spec §7 and AGENTS.md:56 ask for that build while working.
  - **The change:** After the checks, and after a look at the new pictures, P4-1 and P4-2 restore `ui/wasbas-manual` to HEAD and delete the untracked files that their own build created. Nothing generated is committed before P4-5. Restoring also keeps screenshots made with an engine that is not final yet out of the screenshot cache (D16, `scripts/wasbas-manual/screenshots.mjs` keeps an existing `img/ex-<hash>.png`).
- **CR-4: P4-3 and P4-4 run only the checks that their files can affect.**
  - **Evidence:** Part 0 §10.1 lists the reference tests and `TestExamples` for P4-1 to P4-4.
  - **P4-3:** It changes only the F1 table and its test. These feed `TestTopics` and `TestTopicExamplesRun`, not the handbook examples. It runs `go test ./internal/wasbas/reference/... -count=1` and `gofmt -l`, and skips a handbook build whose only purpose would be an unchanged `TestExamples`.
  - **P4-4:** It changes `documentation/wasbas.md` and AGENTS.md. Neither file is an input of any test or of the handbook hash (`internal/wasbas/manual/run.go:280-329`), so P4-4 runs two `grep` checks only.
  - **Why:** the user's lean-testing rule (§12.6).

---

### Task P4-1: Chapter `54-particles.md` and `manual.json`

**Files:**
- Create: `documentation/wasbas-manual/en/54-particles.md`
- Modify: `documentation/wasbas-manual/manual.json`
- Test: `internal/wasbas/manual/examples_test.go` (`TestExamples`, through a temporary build) and `internal/wasbas/reference/...` (unchanged; run as Part 0 §10.1 asks)

Agents:
- docs-agent writes the chapter.
- maker-agent edits `manual.json` and runs the Generate step.
- test-agent runs the tests.
- reader-agent looks at the pictures.

Batch B19, in parallel with P5-1. P3-5 must be committed first.

There is no failing test to write first. The examples of a new chapter do not exist before the chapter does, and their checks are the existing `TestExamples` and the build itself.

- [ ] **Step 1: Check the preconditions and the live chapter number**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && ls internal/wasbas/testdata/conformance/particle_*.bas && ls documentation/wasbas-manual/en/ | grep -E '^[0-9]{2}-' | tail -n 3 && test ! -e documentation/wasbas-manual/en/54-particles.md && echo free
```

Expected:
- `particle_basics.bas`, `particle_presets.bas` and `particle_world.bas` are listed, which shows that P2 and P3 have landed;
- then `51-threads.md`, `52-microphone-camera.md` and `53-ai-models.md`;
- then `free`.

If a `54-*.md` file exists, use the next free number N instead (§12.4). The file is then `N-particles.md`, the manual.json entry is `"N-particles"`, and P4-4 writes the same name into AGENTS.md.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- documentation/wasbas-manual/manual.json documentation/wasbas-manual/en && git status --porcelain --untracked-files=all -- ui/wasbas-manual
```

Expected: no output.
- If `manual.json` shows a foreign change on another line, go on and commit with `commit-hunks.mjs` in Step 11.
- If another file under `documentation/wasbas-manual/en` shows a foreign change, go on. `TestExamples` may then run foreign examples, so apply the 60-second rule of §12.2 to failures outside this chapter.
- If `ui/wasbas-manual` shows anything, stop and report to the coordinator. This task restores that folder in Step 9, which would wipe foreign output.

- [ ] **Step 2: Read the final signatures from the engine**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nE "^Public (Sub|Function) " internal/wasbas/prelude/particles.bas | sed -E 's/^[0-9]+://'
```

Expected: 28 lines, equal to the signature lines of Part 0 §9, rows 1 to 28 in that order.

If row 1 reads `maxCount As Integer` (the P2-1 fallback), replace the parameter name in every P4 text:
- every `*max*` with `*maxCount*`;
- every `CreateParticles(max` with `CreateParticles(maxCount`.

This applies to this chapter, the P4-2 entries and the P4-3 topic body. Any other difference from §9 means stop and report.

- [ ] **Step 3: Read the measurement of P2-8**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && cat C:/disposable/wasbas/particles2d/MEASURE.md
```

Expected: the frame rate of 20,000 particles in Chrome on WebGL2, and the L1 steps (per particle and frame, or a total from which that follows). The chapter text below uses the spec estimates. Replace literals in the section "Speed" of Step 4 only in these cases:
- **WebGL2 below 55 fps:** if the measured rate for 20,000 particles is below 55 frames per second, replace `about 20,000 particles at 60 frames per second are possible on a desktop computer` with `20,000 particles ran at about F frames per second on the test computer`, where F is the measured rate rounded to a whole number.
- **Steps outside 70 to 80:** if the measured steps per particle and frame (update plus draw) are a value S outside 70 to 80:
  1. Replace `about 70 to 80 steps per frame` with `about S steps per frame`.
  2. Replace `1,000 particles over 600 frames take about 45 million` with the value of S × 600,000, rounded to millions.
  3. If that value is above 50 million, use `500 particles over 600 frames take about M million` instead, with M = S × 300,000, rounded to millions.

- [ ] **Step 4: Write the chapter**

File: `documentation/wasbas-manual/en/54-particles.md`

````markdown
---
id: particles
title: 2D particles
summary: Sparks, fire, smoke, rain and fireworks from emitters, with presets, layers, zones, collision, chains of emitters, speed tips and the same result on every run.
---

Many effects in a game are made of small dots by the hundred: the sparks of a hit, the smoke of a chimney, rain, snow, a magic glow or a firework. Each dot is a *particle*. It is born, moves, changes its colour and size, fades and dies, mostly within a second or two. A program could keep every dot in arrays and draw it with `Circle`, but that is a lot of work for an effect that lasts a moment. The particle commands do that work.

You create an *emitter*, which sends out particles, and tell it how they start, move and look. Then, in each frame, one call moves every particle of every emitter, and another call draws them. The engine comes with WasBas as a prelude module, so a program uses its 28 commands without an `Import`. It runs the same way in the IDE, in the interpreter and in exported apps.

This chapter builds on the frame loop of chapter [[moving-pictures]] and on `DeltaTime` from chapter [[time]]. The 3D particles of chapter [[3d-look]] are a separate system with commands of their own, such as [[CreateEmitter]].

## Emitters and particles

```syntax
*e* = CreateParticles(*max* [, *image*])
ParticleBurst *e*, *count*
ParticleRate *e*, *perSecond* [, *life* [, *lifeSpread*]]
*n* = ParticleCount([*e*])
```

`CreateParticles` creates an emitter and returns its handle, an `Integer` like the handle of an image. *max* is the largest number of particles the emitter keeps alive at once, from 1 to 20,000. The room for them is set aside at once, so choose a number that fits the effect: a burst of sparks needs a few hundred particles, a rain shower a thousand or two. *image* says what each particle looks like; the section "Images and frames" below explains it.

A new emitter is quiet. `ParticleBurst` releases *count* particles at once, and `ParticleRate` makes the emitter send out *perSecond* particles every second. *life* is how long each particle lives, in seconds, and its default is 1. `ParticleCount` returns how many particles of an emitter are alive. Without a handle, it counts the particles of all emitters.

The next program releases 50 particles that live a quarter of a second. It moves time on with `UpdateParticles`, which the next section explains, by 1/16 second per call:

```basic title="A burst that lives a quarter of a second"
' 50 particles start at once and die together after 0.25 seconds
Dim pop As Integer = CreateParticles(100)
ParticleRate pop, 0, 0.25
ParticleBurst pop, 50
Print "emitter " & pop & " has " & ParticleCount(pop) & " particles"
UpdateParticles 0.0625
UpdateParticles 0.0625
UpdateParticles 0.0625
Print "after 3 updates: " & ParticleCount(pop)
UpdateParticles 0.0625
UpdateParticles 0.0625
Print "after 5 updates: " & ParticleCount(pop)
```
```output
emitter 1 has 50 particles
after 3 updates: 50
after 5 updates: 0
```

The rate of 0 keeps the emitter from sending out more particles, and the life of 0.25 applies to the burst as well. Three updates are 0.1875 seconds, so the particles are still alive. After five updates 0.3125 seconds have passed, and all of them have died. A particle that dies is gone, and its place in the emitter is free for a new one.

An emitter never holds more than *max* particles. A burst that does not fit is cut short without an error, and a rate that would go over the limit does not wait: the particles that do not fit are dropped; the stream goes on when old particles die:

```basic title="A burst larger than the emitter"
' The emitter holds 100 particles, so 150 of the 250 are dropped
Dim small As Integer = CreateParticles(100)
ParticleBurst small, 250
Print "alive: " & ParticleCount(small)
```
```output
alive: 100
```

With a rate, the emitter sends out its particles evenly over time. 80 particles per second for a quarter of a second are 20 particles:

```basic title="A steady stream"
' 80 particles per second, for four updates of 1/16 second
Dim stream As Integer = CreateParticles(500)
ParticleRate stream, 80, 2
Dim i As Integer
For i = 1 To 4
    UpdateParticles 0.0625
Next
Print "after 0.25 seconds: " & ParticleCount(stream)
```
```output
after 0.25 seconds: 20
```

Fractions carry over from one update to the next. At 30 particles per second and 60 frames per second, a particle starts every second frame.

## The frame loop

```syntax
UpdateParticles [*dt*]
DrawParticles [*e*]
```

A particle effect lives in the frame loop of a game. Each frame does three things in this order:
1. `UpdateParticles` moves every particle of every emitter.
2. The program clears the screen and draws its scene, with `DrawParticles` where the particles belong.
3. [[Flip]] shows the frame.

`UpdateParticles` moves time on by *dt* seconds. Without *dt* it uses [[DeltaTime]], the length of the last frame, which is the right choice for a game in the browser. The interpreter and the pictures of this handbook use a fixed 1/60 second per frame. A *dt* above 0.1 counts as 0.1, so a long pause, such as a switch to another browser tab, cannot throw particles far across the screen. To pause an effect, skip `UpdateParticles`. For slow motion, pass a smaller *dt*, such as `DeltaTime() / 4`.

`DrawParticles` draws every emitter in the order in which they were created. With a handle, it draws only that emitter. Like the other drawing commands, it draws at the point of the program where it is called, and its particles appear at the next [[Flip]].

The next program is a fountain. The emitter is set up once, before the loop. In the loop, each frame updates the particles, clears the screen and draws them:

```basic graphics frames=90 title="A fountain of sparks"
' One emitter, set up once, then updated and drawn in every frame
Screen 320, 180
Dim fountain As Integer = CreateParticles(600)
ParticlePosition fountain, 160, 160, True
ParticleRate fountain, 150, 1.6
ParticleMotion fountain, 170, 270, 12, 0, 220
ParticleLook fountain, RGB(255, 250, 200), RGB(255, 80, 20), 7, 2
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(10, 12, 30)
    DrawParticles
    Flip
Next
```

The particles start at the bottom and rise at 170 pixels per second. A gravity of 220 pixels per second squared pulls them back down. Each particle lives 1.6 seconds and turns from pale yellow to red on the way. The picture shows frame 90, a second and a half after the start, when 225 particles are in the air.

> [!TIP]
> Call `UpdateParticles` once per frame, not once per emitter. A single call moves all emitters, and a second call in the same frame makes the particles move twice as fast.

`DrawParticles` leaves the setting of [[SetBlend]] alone for the other drawing commands. Each emitter has its own blend mode, which applies only to its particles. [[SetAlpha]] does act on particles: a `SetAlpha 0.5` before `DrawParticles` draws them half as opaque.

## Shaping an effect

A handful of commands set how particles start, move and look. Each one changes one emitter. You can call them at any time, also while the effect is running. The table lists them, with the values of a new emitter:

| Command | What it sets | Value of a new emitter |
|---|---|---|
| `ParticleRate e, perSecond, life, lifeSpread` | particles per second, their life in seconds, and how much the life varies | 0 per second, 1 second, 0 |
| `ParticleMotion e, speed, direction, spread, gravityX, gravityY, speedSpread` | start speed in pixels per second, direction and spread in degrees, gravity in pixels per second squared, and how much the speed varies | 60, 270 (up), 0, no gravity, 0.2 |
| `ParticleShape e, shape, width, height` | the area where particles start | `"point"` |
| `ParticleLook e, startColor, endColor, startSize, endSize, midColor, sizeSpread` | colour and size over the life | white, 8 pixels, no middle colour, 0 |
| `ParticleFade e, startAlpha, endAlpha, fadeIn, fadeOut` | opacity over the life | 1 to 1, in over the first 10 percent, out over the last 20 percent |
| `ParticleBlend e, mode` | 0 normal, 1 add or 2 multiply | 1 (add) |
| `ParticleSpin e, minSpin, maxSpin, align` | turning in degrees per second, or pointing along the motion | no turning |
| `ParticleDrag e, drag, zoneFactor` | slowing down, and how strongly zones act | no drag, 1 |
| `ParticleFrames e, first, last, loops` | the image frames over the life | frame 0 |

**Direction.** Directions are angles in degrees, as for [[DrawSprite]]: 0 points to the right, 90 down, 180 to the left and 270 up. *spread* is the half angle of the cone in which particles start. 0 sends all of them in the same direction, 30 spreads them over 60 degrees, and 180 sends them every way. Gravity is an acceleration in pixels per second squared. A positive *gravityY* pulls down, and a negative one lifts, as hot gas does.

**Spreads.** *lifeSpread*, *speedSpread* and *sizeSpread* vary each particle a little: 0.2 means up to 20 percent more or less. A little variety makes an effect look natural.

**Shapes.** The shape is the area around the emitter's position where new particles start:
- `"point"` starts all of them at one point.
- `"line"` starts them on a line from (-*width*/2, -*height*/2) to (*width*/2, *height*/2).
- `"circle"` starts them inside an ellipse with the radii *width* and *height*, and `"ring"` on its edge.
- `"rect"` starts them inside a rectangle of *width* by *height* pixels, centred on the position.

`ParticlePosition` moves the emitter.

**Colour, size and fade.** `ParticleLook` blends the colour of each particle from *startColor* to *endColor* over its life. If you give a *midColor*, the colour passes through it at half the life. The size goes from *startSize* to *endSize* pixels, and it is the width the particle is drawn with. `ParticleFade` sets the opacity in the same way, from *startAlpha* to *endAlpha*. It fades the particle in over the first fraction *fadeIn* of its life and out over the last fraction *fadeOut*.

**Blend.** Additive blending (1) adds the light of each particle to what is behind it, so crowded particles glow white-hot. It suits fire, sparks and magic. Normal blending (0) paints the particle over the background, so dark smoke can hide what is behind it. Multiply (2) darkens, for shadows and soot. The blend applies to the particles only, and [[SetBlend]] stays as it was.

**Spin and drag.** `ParticleSpin` gives each particle a random start angle and a random turn rate between *minSpin* and *maxSpin* degrees per second. The turning shows only on an image that is not round. With *align* set to `True`, each particle points along its motion instead, which suits streaks. `ParticleDrag` slows particles down as air does: in each update their speed is multiplied by 1 / (1 + *drag* × *dt*). At 60 frames per second, a drag of 2 halves the speed in about a third of a second.

The next flame is set up by hand, with every command of the table except frames:

```basic graphics frames=90 title="A gas flame, set up by hand"
' Every setting of the flame is written out
Screen 320, 180
Dim flame As Integer = CreateParticles(800)
ParticlePosition flame, 160, 150, True
ParticleShape flame, "line", 24, 0
ParticleRate flame, 260, 0.8, 0.3
ParticleMotion flame, 60, 270, 8, 0, -90, 0.4
ParticleLook flame, RGB(220, 245, 255), RGB(30, 10, 80), 20, 4, RGB(60, 130, 255), 0.3
ParticleFade flame, 0.9, 0, 0.05, 0.4
ParticleBlend flame, 1
ParticleSpin flame, -90, 90
ParticleDrag flame, 0.5
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(6, 6, 14)
    Rect 136, 150, 48, 10, RGB(70, 72, 84)
    DrawParticles flame
    Flip
Next
```

The particles start on a line 24 pixels wide. The gravity of -90 lifts them, so they rise faster and faster. They shrink from 20 to 4 pixels while their colour goes from white through blue to a dark violet, and their opacity falls from 0.9 to nothing. Where many of them overlap, the additive blend makes the flame bright.

**When a change takes effect.** `ParticleLook` and `ParticleFade` also change the particles that are already alive, because each emitter keeps one table of colours and opacities over the life. A flame that turns red when a key is pressed changes in the same frame. The 3D command [[EmitterLook]] works differently: it changes only the particles that start afterwards. Speed, direction, spread, shape, spin and life are given to each particle when it starts, so a change affects only new particles. Gravity, drag, blend and frames act on all particles from the next update or draw.

## Presets

```syntax
*e* = ParticlePreset(*name*, *x*, *y* [, *scale*])
```

`ParticlePreset` creates an emitter with ready settings for a common effect, places it at *x*, *y* and returns its handle:

| Preset | What it gives | Emits by itself |
|---|---|---|
| `"fire"` | a flame 30 pixels wide, yellow through orange to dark red, additive | 140 particles per second |
| `"smoke"` | grey puffs that grow from 14 to 70 pixels, normal blend | 22 per second |
| `"explosion"` | hot sparks in every direction that slow down quickly | no, it waits for a burst |
| `"sparks"` | fast streaks that point along their motion, fall and bounce | no, it waits for a burst |
| `"embers"` | small glowing dots that drift upwards | 30 per second |
| `"rain"` | blue-grey streaks along a line 1.3 screen widths wide, which die on grounds and walls | 600 per second |
| `"snow"` | white flakes along the same line, which stick to grounds and walls | 90 per second |
| `"magic"` | violet and blue sparkles from a ring | 60 per second |

*scale* multiplies sizes, speeds, gravity and the size of the shape, so 0.5 gives a small fire and 2 a big one. It does not change *max*. A preset is an ordinary emitter, so you can change any setting afterwards, for example with `ParticleLook` for a green fire. `"explosion"` and `"sparks"` emit nothing by themselves; they wait for `ParticleBurst` or `ParticleBurstAt`. Rain and snow measure their line with [[ScreenWidth]] when they are created, so open the screen with `Screen` first. Rain, snow and sparks only collide when there is a ground or a wall to meet; the section "Collision" below explains these.

```basic graphics frames=150 title="A campfire from three presets"
' Smoke at the back, then the logs, then the fire and the embers in front
Screen 320, 180
Dim smoke As Integer = ParticlePreset("smoke", 160, 120)
Dim fire As Integer = ParticlePreset("fire", 160, 146)
Dim embers As Integer = ParticlePreset("embers", 160, 140, 0.8)
Dim frame As Integer
For frame = 1 To 150
    UpdateParticles
    Cls RGB(8, 8, 22)
    Rect 0, 150, 320, 30, RGB(24, 20, 30)
    DrawParticles smoke
    Rect 128, 144, 64, 8, RGB(90, 54, 30)
    Rect 140, 138, 40, 8, RGB(110, 66, 36)
    DrawParticles fire
    DrawParticles embers
    Flip
Next
```

The smoke is drawn first, so the logs and the flames cover its lower part. The fire glows where its particles overlap. The embers have a scale of 0.8, so they are a little smaller and slower than the preset. The picture shows frame 150, two and a half seconds after the start.

## Layers and the camera

Because `DrawParticles` draws at the point of the program where it is called, an emitter is a layer like any other drawing. Draw it before a wall, and the wall hides it. Draw it after the wall, and it glows in front. Give each layer its own emitter and its own `DrawParticles` call: smoke at the back, then the scene, then sparks and fire, then the score.

Particles live in world coordinates. The camera of chapter [[camera]] applies to them as it does to [[DrawSprite]], so they move, scale and turn with the view. After [[CameraOff]] they are drawn in screen pixels, which suits effects of the user interface, such as a glow behind a button.

An emitter that moves leaves a trail. `ParticlePosition` moves it. The particles of the next update start spread out along the way from the old position to the new one, so even a fast emitter leaves a smooth line. With *jump* set to `True` the emitter moves without a trail, which is right for the first placement.

```basic graphics frames=90 title="A trail behind a ship, with the camera"
' The trail is drawn in the world; the label is drawn on the screen
Screen 320, 180
Dim trail As Integer = CreateParticles(800)
ParticlePosition trail, -10, 90, True
ParticleRate trail, 240, 1.2
ParticleMotion trail, 30, 180, 25, 0, 0
ParticleLook trail, RGB(140, 220, 255), RGB(40, 60, 200), 9, 2
ParticleDrag trail, 1.5
Dim shipX As Double
Dim frame As Integer
For frame = 1 To 90
    shipX = frame * 4
    ParticlePosition trail, shipX - 10, 90
    UpdateParticles
    Cls RGB(6, 8, 20)
    Camera shipX, 90
    DrawParticles trail
    Triangle shipX - 10, 82, shipX - 10, 98, shipX + 12, 90, RGB(230, 230, 240)
    CameraOff
    DrawText 8, 8, "particles " & ParticleCount(trail), RGB(255, 255, 255)
    Flip
Next
```

The ship flies 4 world units per frame, and the camera follows it. Each particle stays at the place in the world where it started, so the trail stretches out behind the ship. The label is drawn after `CameraOff`, so it stays in the corner and shows about 290 live particles.

## Images and frames

```syntax
*e* = CreateParticles(*max*, *image*)
ParticleFrames *e*, *first*, *last* [, *loops*]
```

*image* chooses what each particle looks like:
- 0 is the built-in soft dot, which suits glows, fire and smoke.
- -1 is the built-in streak, a soft line eight times as long as it is high. It is drawn *size* pixels long and *size*/8 pixels high, but at least 1 pixel high, along the angle of the particle. With `ParticleSpin e, 0, 0, True` it points along the motion, which makes rain and fast sparks.
- Any other value is an image handle from [[LoadImage]] or [[CreateImage]]. An image keeps its proportions: *size* is the drawn width, and the height follows.

The colour of the emitter tints the image. Each pixel is multiplied by the colour, so white pixels take the colour fully and black pixels stay black. Transparent pixels stay transparent. Draw particle images in white or grey, and let `ParticleLook` colour them.

An image that [[SetFrames]] has split into frames can play its frames over the life of each particle. `ParticleFrames e, first, last` steps from frame *first* to frame *last* once per life, and *loops* repeats the steps. A *loops* of 0 gives each particle one fixed frame, picked at random when it starts, for variety. Split the image with `SetFrames` before you create the emitter, then choose the frames. [[FrameCount]] tells how many frames an image has.

```basic graphics frames=90 title="Glitter from a four-frame sheet"
' A sheet of four diamonds that get smaller, drawn with SetPixel
Screen 320, 180
Dim sheet As Integer = CreateImage(32, 8)
Dim f As Integer
Dim px As Integer
Dim py As Integer
For f = 0 To 3
    For py = 0 To 7
        For px = 0 To 7
            If Abs(px * 2 - 7) + Abs(py * 2 - 7) <= 8 - f * 2 Then SetPixel sheet, f * 8 + px, py, RGB(255, 255, 255)
        Next
    Next
Next
SetFrames sheet, 8, 8
Dim glitter As Integer = CreateParticles(400, sheet)
ParticlePosition glitter, 160, 90, True
ParticleShape glitter, "ring", 50, 50
ParticleRate glitter, 90, 1.5
ParticleMotion glitter, 20, 270, 180, 0, -20
ParticleLook glitter, RGB(255, 230, 120), RGB(255, 90, 200), 16, 12, RGB(120, 220, 255)
ParticleFrames glitter, 0, 3
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(14, 10, 30)
    DrawParticles glitter
    Flip
Next
```

The sheet is drawn once with [[SetPixel]]: four white diamonds that get smaller from frame to frame. Each particle plays the four frames once over its life of 1.5 seconds, so it shrinks in steps while its colour goes from gold through light blue to pink. The particles start on a ring and drift slowly upwards.

## Zones

```syntax
*z* = ParticleWind(*forceX*, *forceY* [, *x*, *y*, *width*, *height*])
*z* = ParticleAttractor(*x*, *y*, *radius*, *strength*)
MoveParticleZone *z*, *x*, *y*
ParticleZoneForce *z*, *forceX* [, *forceY*]
FreeParticleZone *z*
```

A *zone* is an area that acts on the particles in it. Zones are shared, so every emitter feels every zone.

`ParticleWind` adds an acceleration of *forceX*, *forceY* pixels per second squared to every particle inside a rectangle. The rectangle has its top left corner at *x*, *y* and the size *width* by *height*. Without a rectangle, or with a width or height of 0, the wind blows everywhere.

`ParticleAttractor` pulls particles towards the point *x*, *y*. The pull is *strength* pixels per second squared at the centre, and it falls off evenly to nothing at the distance *radius*. A negative *strength* pushes particles away, which suits a mouse pointer that scatters a swarm.

Both commands return a zone handle:
- `MoveParticleZone` moves a zone: the top left corner of a wind, or the centre of an attractor.
- `ParticleZoneForce` changes the force of a wind or the strength of an attractor, which makes gusts and pulses.
- `FreeParticleZone` removes a zone.

Zone handles are not emitter handles, and passing one where the other is expected is runtime error 5.

Some emitters can feel zones more strongly than others. The optional *zoneFactor* of `ParticleDrag` multiplies every wind and attractor for that emitter, and 0 makes it ignore them. That keeps a heavy effect steady while light snow blows away.

```basic graphics frames=120 title="Fireflies around a moving light"
' An attractor pulls the swarm; a breeze blows along the ground
Screen 320, 180
Dim swarm As Integer = CreateParticles(600)
ParticlePosition swarm, 160, 90, True
ParticleShape swarm, "rect", 300, 160
ParticleRate swarm, 150, 3, 0.3
ParticleMotion swarm, 15, 0, 180, 0, 0
ParticleLook swarm, RGB(230, 255, 140), RGB(60, 200, 80), 6, 3
ParticleFade swarm, 1, 0.6, 0.3, 0.3
ParticleDrag swarm, 0.8
Dim lamp As Integer = ParticleAttractor(100, 80, 150, 160)
Dim breeze As Integer = ParticleWind(70, 0, 0, 130, 320, 50)
Dim frame As Integer
For frame = 1 To 120
    MoveParticleZone lamp, 100 + frame, 80
    UpdateParticles
    Cls RGB(4, 10, 18)
    Rect 0, 130, 320, 50, RGB(10, 26, 30)
    Circle 100 + frame, 80, 4, RGB(255, 240, 180)
    DrawParticles
    Flip
Next
FreeParticleZone breeze
FreeParticleZone lamp
```

The light moves one pixel to the right in each frame, and the attractor moves with it, so the swarm gathers and follows. Near the ground, the breeze pushes the fireflies to the right. Drag keeps them from speeding up without end.

## Collision

```syntax
*z* = ParticleGround(*y*)
*z* = ParticleWall(*x*, *y*, *width*, *height*)
ParticleCollide *e*, *mode* [, *bounce* [, *friction*]]
```

Grounds and walls are zones too. `ParticleGround` is a horizontal line at the height *y*, and a particle that crosses it on the way down meets it. `ParticleWall` is a solid rectangle with its top left corner at *x*, *y*. For a ground, `MoveParticleZone` changes only *y*.

Only emitters with a collision mode meet grounds and walls. `ParticleCollide` sets the mode:
- `"none"`, the mode of a new emitter: particles pass through.
- `"bounce"`: the particle bounces back. *bounce*, from 0 to 1 with a default of 0.4, is the share of its speed into the surface that it keeps. *friction*, from 0 to 1 with a default of 0.2, is the share of its speed along the surface that it loses. A particle that meets the surface at less than 30 pixels per second comes to rest on it.
- `"stick"`: the particle stops where it hits and stays there, without gravity, until it dies, as snow does.
- `"die"`: the particle dies at once, as a raindrop does.

```basic title="One ground, two modes"
' Both emitters drop 40 particles onto a ground 5 pixels below them
Dim floor As Integer = ParticleGround(5)
Dim balls As Integer = CreateParticles(40)
Dim drops As Integer = CreateParticles(40)
ParticleMotion balls, 100, 90, 0, 0, 0, 0
ParticleMotion drops, 100, 90, 0, 0, 0, 0
ParticleCollide balls, "bounce"
ParticleCollide drops, "die"
ParticleBurst balls, 40
ParticleBurst drops, 40
UpdateParticles 0.03125
Print "after 1 update: " & ParticleCount(balls) & " and " & ParticleCount(drops)
UpdateParticles 0.03125
Print "after 2 updates: " & ParticleCount(balls) & " and " & ParticleCount(drops)
```
```output
after 1 update: 40 and 40
after 2 updates: 40 and 0
```

Both emitters sit at the default position 0, 0 and send their particles straight down at 100 pixels per second, without spread. After the first update, the particles are 3.125 pixels down, still above the ground. In the second update they cross it: the bouncing ones turn back, and the dying ones are gone.

The engine tests walls at the positions of the particles after each update. A particle that moves further in one update than the wall is thick can jump over it. At 600 pixels per second and 60 frames per second, a particle moves 10 pixels per frame. Make walls at least 10 pixels thick, and thicker for faster particles. The cap of 0.1 second on *dt* keeps a long frame from making the steps much larger. A ground is a line that is tested exactly, so no particle can pass through it, however fast it is.

```basic graphics frames=120 title="Sparks that bounce off a floor and a wall"
' Every half second a burst of sparks flies up, falls and bounces
Screen 320, 180
Dim sparks As Integer = ParticlePreset("sparks", 90, 140)
Dim floor As Integer = ParticleGround(150)
Dim wall As Integer = ParticleWall(210, 60, 14, 90)
Dim frame As Integer
For frame = 1 To 120
    If frame Mod 30 = 1 Then ParticleBurst sparks, 80
    UpdateParticles
    Cls RGB(12, 12, 26)
    Rect 0, 150, 320, 30, RGB(46, 46, 66)
    Rect 210, 60, 14, 90, RGB(84, 84, 116)
    DrawParticles sparks
    Flip
Next
FreeParticleZone wall
FreeParticleZone floor
```

The sparks preset draws streaks that point along their motion and already has the mode `"bounce"`. The ground and the wall give it something to bounce off. The wall is 14 pixels thick, so even the fastest sparks cannot jump over it.

## Chains of emitters

```syntax
ParticleOnDeath *e*, *target*, *count* [, *inherit*]
ParticleOnHit *e*, *target*, *count* [, *inherit*]
```

One emitter can start another:
- With `ParticleOnDeath`, every particle of *e* that dies of old age makes the emitter *target* burst *count* particles where it died.
- With `ParticleOnHit`, the same happens when a particle of *e* hits a ground or a wall. That is when it dies there with `"die"`, or when it bounces or sticks at more than 30 pixels per second.

*inherit*, from 0 to 1, passes that share of the velocity the particle leaves the contact with (after bounce, stick or die) on to the new ones, so the pieces of a moving rocket fly on in its direction.

The bursts wait until every emitter has moved in the update. The new particles first move in the next update, so a chain never runs away inside one call. *target* may be *e* itself, which makes crackling chains; the *max* of the emitter limits them. A count of 0 removes the link. At most 4096 bursts wait per update, and further ones are dropped. If the target emitter is freed, the link does nothing.

```basic title="Sparks that crackle when they die"
' Each spark that dies of age bursts 3 crackles where it was
Dim sparks As Integer = CreateParticles(50)
Dim crackle As Integer = CreateParticles(100)
ParticleRate sparks, 0, 0.2
ParticleRate crackle, 0, 2
ParticleOnDeath sparks, crackle, 3
ParticleBurst sparks, 10
Dim i As Integer
For i = 1 To 3
    UpdateParticles 0.0625
Next
Print "after 3 updates: " & ParticleCount(sparks) & " sparks, " & ParticleCount(crackle) & " crackles"
UpdateParticles 0.0625
UpdateParticles 0.0625
Print "after 5 updates: " & ParticleCount(sparks) & " sparks, " & ParticleCount(crackle) & " crackles"
```
```output
after 3 updates: 10 sparks, 0 crackles
after 5 updates: 0 sparks, 30 crackles
```

The sparks live 0.2 seconds. After three updates of 1/16 second they are still alive. In the fourth update they die, and each death bursts 3 crackles, so 10 deaths give 30 crackles, which live 2 seconds.

A firework is a chain of this kind. Rockets rise and die, and each death bursts a ball of light from a second emitter:

```basic graphics frames=150 title="Fireworks from two emitters"
' Rockets are streaks that rise; where one dies, the explosion emitter bursts
Screen 320, 180
Dim rockets As Integer = CreateParticles(20, -1)
ParticlePosition rockets, 160, 180, True
ParticleRate rockets, 0, 0.9
ParticleMotion rockets, 230, 270, 20, 0, 120, 0.1
ParticleSpin rockets, 0, 0, True
ParticleLook rockets, RGB(255, 230, 160), RGB(255, 160, 60), 14, 10
Dim stars As Integer = ParticlePreset("explosion", 0, 0, 0.6)
ParticleOnDeath rockets, stars, 60, 0.3
Dim frame As Integer
For frame = 1 To 150
    If frame Mod 40 = 1 Then ParticleBurst rockets, 3
    UpdateParticles
    Cls RGB(4, 4, 16)
    DrawParticles
    Flip
Next
```

The rockets use the streak (image -1) and point along their motion. Each lives 0.9 seconds, which brings it near the top of the screen. Its death bursts 60 particles of the explosion preset, which take on 30 percent of the rocket's velocity. The explosion emitter sits at 0, 0, but that does not matter: chain bursts start where the old particle died.

`ParticleOnHit` makes splashes. Rain dies on the street, and each drop that dies bursts two small drops of a splash emitter:

```basic graphics frames=120 title="Rain that splashes on the street"
' The rain dies on the ground; each hit bursts 2 splash drops
Screen 320, 180
Dim rain As Integer = ParticlePreset("rain", 160, -10)
Dim splash As Integer = CreateParticles(1500)
ParticleRate splash, 0, 0.35
ParticleMotion splash, 70, 270, 50, 0, 400
ParticleLook splash, RGB(170, 200, 255), RGB(90, 110, 180), 3, 1
ParticleBlend splash, 0
Dim street As Integer = ParticleGround(150)
ParticleOnHit rain, splash, 2
Dim frame As Integer
For frame = 1 To 120
    UpdateParticles
    Cls RGB(14, 18, 30)
    Rect 0, 150, 320, 30, RGB(30, 34, 48)
    DrawParticles
    Flip
Next
FreeParticleZone street
```

## Limits and errors

The engine checks every argument. A wrong value raises runtime error [[rt5]] (Illegal function call). The causes are:
- a handle that is not a live emitter where an emitter is expected, or not a live zone where a zone is expected, such as a freed handle or a zone handle in place of an emitter handle;
- a number outside its range, such as a negative speed, a spread above 180, or a fade-in and fade-out that add up to more than 1;
- an unknown shape, mode or preset name;
- an image that does not exist, or frames that the image does not have;
- a *dt* below 0, except -1, which means `DeltaTime`.

Three limits raise runtime error [[rt7]] (Out of memory):
- a 257th emitter, because at most 256 emitters are alive at once;
- a total *max* of all live emitters above 100,000;
- a 65th zone.

A burst holds at most 20,000 particles, and a chain burst at most 1000. You can catch both errors with [[Try]]. Like every error of the particle commands, they report the line of your own statement, not a line inside the engine. The line is in [[RuntimeError.Line]] and in the error message of the IDE:

```basic title="The line of the error"
' The error names the line of your own statement
Dim spray As Integer = CreateParticles(50)
FreeParticles spray
Try
    ParticleBurst spray, 10
Catch e As RuntimeError
    Print "error " & e.Number & " in " & e.File & " at line " & e.Line
End Try
```
```output
error 5 in main.bas at line 5
```

The next program fills the total capacity with five emitters of 20,000 particles, so a sixth emitter does not fit. Freeing one emitter makes room again:

```basic title="The limit of 100,000 particles"
' Five emitters of 20,000 use the whole capacity of 100,000
Dim tanks(4) As Integer
Dim i As Integer
For i = 0 To 4
    tanks(i) = CreateParticles(20000)
Next
Try
    Print CreateParticles(1)
Catch e As RuntimeError
    Print "error " & e.Number & ": " & e.Message
End Try
FreeParticles tanks(4)
Print "after FreeParticles: emitter " & CreateParticles(1)
```
```output
error 7: Out of memory
after FreeParticles: emitter 517
```

The new emitter gets the handle 517, not 5, because a handle is never given out twice. If a program keeps an old handle by mistake, the handle raises error 5 instead of reaching the wrong emitter.

## Speed

Every particle costs work twice in each frame: once to move it and once to draw it.

In the browser, the IDE draws with WebGL2 when it can. There, about 20,000 particles at 60 frames per second are possible on a desktop computer. When the browser has no WebGL2, Canvas2D draws instead. It manages about 3,000 to 5,000 particles at 60 frames per second and slows down gently beyond that.

In the interpreter, which runs a program without a display, each particle costs about 70 to 80 steps per frame. So 1,000 particles over 600 frames take about 45 million of the 50 million steps that chapter [[performance]] describes. The table shows where the steps go:

| Work per particle and frame | Steps |
|---|---|
| moving it | 35 to 40 |
| drawing it | about 30 |
| each wind zone | 8 more |
| each attractor | 18 more |
| each ground | 4 more |
| each wall | 8 more, and about 25 on a hit |
| `align` of `ParticleSpin` | 20 more |
| keeping the order of a normal or multiply emitter | up to 20 more |

Tips for fast effects:
- Only live particles cost time. *max* costs memory, not speed, but it counts against the limit of 100,000.
- A few large particles often look better than many small ones. Soft dots that overlap look like a solid flame.
- Additive emitters are the cheapest. The order of their particles does not matter, so a dead particle is simply replaced by the last one. Normal and multiply emitters keep the oldest particle at the back, which costs a little more.
- Zones cost time for every particle of every emitter that feels them. Give an effect that needs no wind a *zoneFactor* of 0.
- Free an emitter you no longer need with `FreeParticles`, and a zone with `FreeParticleZone`.
- A game that must also run on Canvas2D should stay near a few thousand particles.

## The same result on every run

The particle engine gives the same result on every run, in the IDE, in the interpreter and in exported apps. It uses its own random numbers, one stream per emitter, started from the emitter's handle, and its own exact arithmetic for angles. So `ParticleCount` returns the same numbers everywhere, and the tests of a game can check them.

The engine does not use [[Rnd]] and does not change it. A program that uses `Rnd` and `Randomize` for its own purposes gets the same numbers with or without particles.

One thing differs. In the browser, [[DeltaTime]] depends on the speed of the computer, so a game that calls `UpdateParticles` without *dt* moves its particles by slightly different times. A program that must move its particles in the same steps on every computer passes a fixed *dt* inside a loop with [[FixedStep]]:

```basic fragment
' Fixed steps of 1/60 second, as many as the frame time allows
Do While FixedStep(1 / 60)
    UpdateParticles 1 / 60
Loop
```

## The commands at a glance

| Command | What it does |
|---|---|
| `CreateParticles` | creates an emitter |
| `ParticlePreset` | creates a ready emitter: fire, smoke, explosion, sparks, embers, rain, snow or magic |
| `FreeParticles` | removes an emitter and its particles |
| `ParticleRate` | sets the particles per second and their life |
| `ParticleMotion` | sets the speed, direction, spread and gravity |
| `ParticleShape` | sets the area where particles start |
| `ParticleLook` | sets the colour and size over the life |
| `ParticleFade` | sets the opacity over the life |
| `ParticleBlend` | sets normal, additive or multiply blending |
| `ParticleSpin` | turns particles, or points them along their motion |
| `ParticleDrag` | sets the air drag, and how strongly zones act |
| `ParticleFrames` | plays image frames over the life |
| `ParticleCollide` | sets what happens at grounds and walls |
| `ParticleOnDeath` | bursts another emitter where a particle dies |
| `ParticleOnHit` | bursts another emitter where a particle hits |
| `ParticlePosition` | moves the emitter |
| `ParticleBurst` | releases particles at once |
| `ParticleBurstAt` | releases particles at once at another place |
| `UpdateParticles` | moves all particles on by a time step |
| `DrawParticles` | draws all emitters, or one |
| `ParticleCount` | counts live particles |
| `ParticleWind` | creates a wind zone |
| `ParticleAttractor` | creates a zone that pulls or pushes |
| `ParticleGround` | creates a ground line |
| `ParticleWall` | creates a solid rectangle |
| `MoveParticleZone` | moves a zone |
| `ParticleZoneForce` | changes the force of a wind or an attractor |
| `FreeParticleZone` | removes a zone |

## Common mistakes

### Nothing moves

If particles stay where they started, or an emitter with a rate shows nothing at all, the frame loop usually lacks `UpdateParticles`. Call it once per frame, before `DrawParticles`.

### Smears instead of particles

Without `Cls` at the start of each frame, every particle leaves a smear across the screen. Clear the screen, then draw the scene and the particles.

### A handle after FreeParticles

After `FreeParticles`, the handle is no longer valid. Using it raises runtime error 5 at the line of the call:

```basic runtime-error=5 title="A freed emitter"
' Mistake: the emitter was freed, so its handle is no longer valid
Dim puff As Integer = CreateParticles(100)
FreeParticles puff
ParticleBurst puff, 10
```

Set a handle variable to 0 after you free it, and check it before you use it.

### A word that is not a shape

Shapes, collision modes and presets are words from a fixed list, and any other word raises runtime error 5:

```basic runtime-error=5 title="An unknown shape"
' Mistake: the shapes are point, line, circle, ring and rect
Dim dust As Integer = CreateParticles(100)
ParticleShape dust, "square", 20, 20
```

A square area is `"rect"` with the same width and height.

### Sparks that pass through a wall

A thin wall lets fast particles through, because the engine tests their positions only once per update. Make walls at least 10 pixels thick, or use a ground, which no particle can pass.

### Rain that falls through the floor

The rain, snow and sparks presets collide, but only with grounds and walls. Without a `ParticleGround`, the drops fall off the bottom of the screen. Add a ground where the street is.

## Summary

- `CreateParticles(max, image)` creates an emitter for up to 20,000 particles. `ParticlePreset` creates a ready one for fire, smoke, explosion, sparks, embers, rain, snow or magic.
- `ParticleBurst` and `ParticleBurstAt` release particles at once, and `ParticleRate` sends them out steadily.
- Motion, shape, look, fade, blend, spin, drag and frames have one command each. `ParticleLook` and `ParticleFade` also recolour the particles that are alive.
- In each frame, call `UpdateParticles` once, then `DrawParticles` where the layer belongs, then `Flip`. *dt* defaults to `DeltaTime` and is capped at 0.1.
- Particles follow the camera. Draw them after `CameraOff` for effects on the screen.
- Zones act on all emitters: wind, attractors, grounds and walls. `ParticleCollide` chooses bounce, stick or die. Make walls at least 10 pixels thick.
- `ParticleOnDeath` and `ParticleOnHit` chain emitters, and their bursts run at the end of the update.
- Error 5 means a bad handle or value. Error 7 means a limit: 256 emitters, 100,000 particles in all or 64 zones. Both report the line of your statement.
- Counts are the same on every run, in every place where WasBas runs.

## Exercises

1. Change the fountain of this chapter so that it sprays to the right, 30 degrees above the horizontal.
2. In a run without a display, release 20 particles with a life of half a second. Count them after 7 updates and after 9 updates of 1/16 second.
3. Count hits: let 25 particles fall onto a ground and die there, and let each hit burst one particle in a second emitter. Print how many particles the second emitter has after two updates of 1/32 second.

## Solutions

### Exercise 1

The direction 330 lies between 270 (up) and 360, which is the same as 0 (right), so it points 30 degrees above the horizontal, to the right. The emitter moves to the left edge, so the arc has room:

```basic graphics frames=90 title="Solution 1: a fountain that sprays to the right"
' The direction 330 points 30 degrees above the horizontal, to the right
Screen 320, 180
Dim fountain As Integer = CreateParticles(600)
ParticlePosition fountain, 40, 160, True
ParticleRate fountain, 150, 1.6
ParticleMotion fountain, 170, 330, 12, 0, 220
ParticleLook fountain, RGB(255, 250, 200), RGB(255, 80, 20), 7, 2
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(10, 12, 30)
    DrawParticles
    Flip
Next
```

### Exercise 2

Seven updates are 0.4375 seconds, so the particles are still alive. They die in the eighth update, at 0.5 seconds:

```basic title="Solution 2: counting a burst"
' A life of 0.5 seconds ends during the eighth update of 1/16 second
Dim pop As Integer = CreateParticles(50)
ParticleRate pop, 0, 0.5
ParticleBurst pop, 20
Dim i As Integer
For i = 1 To 7
    UpdateParticles 0.0625
Next
Print "after 7 updates: " & ParticleCount(pop)
UpdateParticles 0.0625
UpdateParticles 0.0625
Print "after 9 updates: " & ParticleCount(pop)
```
```output
after 7 updates: 20
after 9 updates: 0
```

### Exercise 3

The drops fall 3.125 pixels per update, so they cross the ground at 5 pixels in the second update. Every drop that dies there bursts one particle in the counter, which lives 10 seconds:

```basic title="Solution 3: counting hits"
' Each drop that dies on the ground bursts one particle in the counter
Dim floor As Integer = ParticleGround(5)
Dim drops As Integer = CreateParticles(25)
Dim counter As Integer = CreateParticles(100)
ParticleMotion drops, 100, 90, 0, 0, 0, 0
ParticleCollide drops, "die"
ParticleRate counter, 0, 10
ParticleOnHit drops, counter, 1
ParticleBurst drops, 25
UpdateParticles 0.03125
UpdateParticles 0.03125
Print "hits: " & ParticleCount(counter)
```
```output
hits: 25
```
````

- [ ] **Step 5: List the chapter in part III**

Edit: `documentation/wasbas-manual/manual.json`

Old:
```json
"27-camera", "28-sound"
```

New:
```json
"27-camera", "54-particles", "28-sound"
```

- [ ] **Step 6: Generate the handbook output (`--no-pdf`) for the checks**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && npm run build:wasbas-manual -- --no-pdf
```

Expected: exit status 0. The log shows:
- `screenshots: N rendered, M kept`, with N at least 10, for the 10 graphics examples of the chapter;
- `--no-pdf keeps the old wasbas-handbook.pdf, which is now stale; ...`;
- `wrote ui/wasbas-manual (...)`.

No problem lines are printed. A line `documentation/wasbas-manual/en/54-particles.md:LINE: ...` names a Markdown problem; fix it in the chapter and run again.

Review checklist:
- Only paths under `ui/wasbas-manual/` changed: run `git status --porcelain --untracked-files=all -- ui/wasbas-manual` and `git status --short -- documentation/wasbas-manual`, and compare with Step 1.
- Determinism: not checked here, because Step 9 throws this output away. P4-5 checks the committed output with `--check`.

- [ ] **Step 7: Run the checks**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/reference/... -count=1 && go test ./internal/wasbas/manual/... -run '(?i)TestExamples' -count=1 -v 2>&1 | grep -E "^(--- FAIL|ok|FAIL)|particles-" | tail -n 40
```

Expected:
- `ok  	aurago/internal/wasbas/reference`;
- `--- PASS: TestExamples/particles-1` up to `particles-22` (in the `-v` output);
- `ok  	aurago/internal/wasbas/manual`;
- no `--- FAIL`.

If a particle example fails with `output differs`, compare its program with Part 0 §8.6. If the engine disagrees with the contract, report to the coordinator. If a failure points into `particles.bas`, re-run once (Part 0 §13).

- [ ] **Step 8: Look at the chapter pictures**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node -e "const d=require('./ui/wasbas-manual/examples.json');for(const e of d.examples){if(e.chapter==='particles'&&e.image)console.log('ui/wasbas-manual/'+e.image+'  '+e.source+':'+e.line+'  '+e.title)}"
```

Expected: 10 lines, one for each graphics example of the chapter.

reader-agent opens each PNG and checks it against the text next to its example:
- the fountain arc;
- the blue flame on a burner;
- the campfire with smoke at the back;
- the blue trail behind the ship, with the label `particles` and a number;
- the glitter ring;
- the fireflies near the light;
- the sparks at the floor and the wall;
- a firework ball near the top;
- rain with splashes on the street;
- the fountain of Solution 1 spraying to the right.

No picture may be black or empty, or have particles piled up at the top left corner.

The executor looks at the pictures once. If a picture looks wrong or misses its description, the executor REPORTS it to the coordinator in its task report. There is no re-render loop.

- [ ] **Step 9: Throw the generated output away**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git restore --worktree -- ui/wasbas-manual && git ls-files --others --exclude-standard -- ui/wasbas-manual | xargs -r rm -f -- && git status --porcelain --untracked-files=all -- ui/wasbas-manual
```

Expected: no output. `ui/wasbas-manual` equals HEAD again (CR-3).

- [ ] **Step 10: Check the changes**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: of this work's files, only `documentation/wasbas-manual/en/54-particles.md` and `documentation/wasbas-manual/manual.json` appear; other sessions' files may appear as well. Markdown and JSON carry no symbols. If the result says `partial: true` or `truncated: true`, run it again.

- [ ] **Step 11: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "docs(wasbas): add the 2D particles handbook chapter" -- documentation/wasbas-manual/en/54-particles.md documentation/wasbas-manual/manual.json
```

Expected: the new commit is printed with the two files in its stat.
- Exit 1 is a race: retry after 10 s, up to six times.
- If Step 1 found a foreign hunk in `manual.json`, commit instead with:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node C:/disposable/wasbas/commit-hunks.mjs -m "docs(wasbas): add the 2D particles handbook chapter" --match "54-particles" --partial documentation/wasbas-manual/manual.json --whole documentation/wasbas-manual/en/54-particles.md
```

Expected: `commit-hunks: documentation/wasbas-manual/manual.json: 1 of N hunks`, then the commit.

---

### Task P4-2: The 28 reference entries

**Files:**
- Modify:
  - `documentation/wasbas-manual/en/ref/c.md`: entry CreateParticles and the intro.
  - `documentation/wasbas-manual/en/ref/d.md`: entry DrawParticles, the summary and the intro.
  - `documentation/wasbas-manual/en/ref/f.md`: entries FreeParticles and FreeParticleZone, the summary and the intro.
  - `documentation/wasbas-manual/en/ref/m.md`: entry MoveParticleZone, the summary and the intro.
  - `documentation/wasbas-manual/en/ref/p.md`: the 22 `Particle…` entries, the summary and the intro.
  - `documentation/wasbas-manual/en/ref/u.md`: entry UpdateParticles and the summary.
  - `documentation/wasbas-manual/en/ref/r.md` (CR-1).
  - `documentation/wasbas-manual/en/appendix/f-glossary.md` (CR-2).
  - `documentation/wasbas-manual/en/54-particles.md`: the table "The commands at a glance" becomes links.
- Test: the build itself, because an unknown `[[target]]` is an error when coverage is complete. Also `TestExamples` (through a temporary build) and the reference tests.

Agents:
- docs-agent writes the entries.
- maker-agent runs the builds.
- test-agent runs the tests.
- reader-agent looks at the pictures.

Batch B20, in parallel with P5-2. No impact run, because only Markdown changes (§12.3).

Every entry follows `ref/p.md:501` (Polygon):
- the kind line `*Sub*` or `*Function*`;
- a `syntax` block;
- `#### Parameters`;
- `#### Returns`, for functions only;
- `#### Errors`, `#### Remarks`, `#### Example` and `#### See also`.

The anchors are `{#ref-<lower case name>}`. Each entry goes in its case-insensitive alphabetical place.

- [ ] **Step 1: Check the preconditions**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- documentation/wasbas-manual/en/ref documentation/wasbas-manual/en/appendix/f-glossary.md documentation/wasbas-manual/en/54-particles.md && git status --porcelain --untracked-files=all -- ui/wasbas-manual
```

Expected: no output. Handle a foreign change as in P4-1 Step 1:
- a foreign change in one of this task's files: go on, and commit that file with `commit-hunks.mjs` in Step 17 (regex `[Pp]article|CallerLines|Emitter|Zone`);
- anything in `ui/wasbas-manual`: stop and report.

- [ ] **Step 2: Turn the table of the chapter into links**

Edit: `documentation/wasbas-manual/en/54-particles.md`

Old:
````markdown
| `CreateParticles` | creates an emitter |
| `ParticlePreset` | creates a ready emitter: fire, smoke, explosion, sparks, embers, rain, snow or magic |
| `FreeParticles` | removes an emitter and its particles |
| `ParticleRate` | sets the particles per second and their life |
| `ParticleMotion` | sets the speed, direction, spread and gravity |
| `ParticleShape` | sets the area where particles start |
| `ParticleLook` | sets the colour and size over the life |
| `ParticleFade` | sets the opacity over the life |
| `ParticleBlend` | sets normal, additive or multiply blending |
| `ParticleSpin` | turns particles, or points them along their motion |
| `ParticleDrag` | sets the air drag, and how strongly zones act |
| `ParticleFrames` | plays image frames over the life |
| `ParticleCollide` | sets what happens at grounds and walls |
| `ParticleOnDeath` | bursts another emitter where a particle dies |
| `ParticleOnHit` | bursts another emitter where a particle hits |
| `ParticlePosition` | moves the emitter |
| `ParticleBurst` | releases particles at once |
| `ParticleBurstAt` | releases particles at once at another place |
| `UpdateParticles` | moves all particles on by a time step |
| `DrawParticles` | draws all emitters, or one |
| `ParticleCount` | counts live particles |
| `ParticleWind` | creates a wind zone |
| `ParticleAttractor` | creates a zone that pulls or pushes |
| `ParticleGround` | creates a ground line |
| `ParticleWall` | creates a solid rectangle |
| `MoveParticleZone` | moves a zone |
| `ParticleZoneForce` | changes the force of a wind or an attractor |
| `FreeParticleZone` | removes a zone |
````

New:
````markdown
| [[CreateParticles]] | creates an emitter |
| [[ParticlePreset]] | creates a ready emitter: fire, smoke, explosion, sparks, embers, rain, snow or magic |
| [[FreeParticles]] | removes an emitter and its particles |
| [[ParticleRate]] | sets the particles per second and their life |
| [[ParticleMotion]] | sets the speed, direction, spread and gravity |
| [[ParticleShape]] | sets the area where particles start |
| [[ParticleLook]] | sets the colour and size over the life |
| [[ParticleFade]] | sets the opacity over the life |
| [[ParticleBlend]] | sets normal, additive or multiply blending |
| [[ParticleSpin]] | turns particles, or points them along their motion |
| [[ParticleDrag]] | sets the air drag, and how strongly zones act |
| [[ParticleFrames]] | plays image frames over the life |
| [[ParticleCollide]] | sets what happens at grounds and walls |
| [[ParticleOnDeath]] | bursts another emitter where a particle dies |
| [[ParticleOnHit]] | bursts another emitter where a particle hits |
| [[ParticlePosition]] | moves the emitter |
| [[ParticleBurst]] | releases particles at once |
| [[ParticleBurstAt]] | releases particles at once at another place |
| [[UpdateParticles]] | moves all particles on by a time step |
| [[DrawParticles]] | draws all emitters, or one |
| [[ParticleCount]] | counts live particles |
| [[ParticleWind]] | creates a wind zone |
| [[ParticleAttractor]] | creates a zone that pulls or pushes |
| [[ParticleGround]] | creates a ground line |
| [[ParticleWall]] | creates a solid rectangle |
| [[MoveParticleZone]] | moves a zone |
| [[ParticleZoneForce]] | changes the force of a wind or an attractor |
| [[FreeParticleZone]] | removes a zone |
````

- [ ] **Step 3: Run the build and see the links fail**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && npm run build:wasbas-manual -- --html-only; echo "exit $?"
```

Expected: `exit 1`. The build prints 28 problem lines of the form `...en/54-particles.md:LINE: unknown cross reference [[CreateParticles]]`, one for each name. It writes no output, because a failed build stops before `writeOutputs` (`scripts/wasbas-manual/build.mjs:335-347`).

- [ ] **Step 4: Add CreateParticles to `ref/c.md`**

Edit: `documentation/wasbas-manual/en/ref/c.md`

Old:
````markdown
[[threads]] explains them.
````

New:
````markdown
[[threads]] explains them. [[CreateParticles]] creates an emitter of the 2D particle engine of chapter [[particles]].
````

Edit: `documentation/wasbas-manual/en/ref/c.md`

Old:
````markdown
## CreatePivot {#ref-createpivot}
````

New:
````markdown
## CreateParticles {#ref-createparticles}

*Function*

```syntax
CreateParticles(*max* [, *image*])
```

Creates a 2D particle emitter and returns its handle. An emitter sends out particles for sparks, fire, smoke, rain or magic, and [[UpdateParticles]] and [[DrawParticles]] move and draw them. `CreateParticles` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *max* — the largest number of particles that are alive at once, an `Integer` from 1 to 20,000.
- *image* — what each particle looks like: 0, the default, for a soft round dot; -1 for a streak, a soft line eight times as long as it is high; or an image handle from [[LoadImage]] or [[CreateImage]].

#### Returns
An `Integer` handle. The first emitter of a program gets 1, and a handle is never given out twice.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *max* is outside 1 to 20,000, or *image* is neither 0, -1 nor a live image.
- Runtime error [[rt7]] (Out of memory) when 256 emitters are alive, or when the *max* values of all live emitters would add up to more than 100,000.
- Both errors report the line of the call.

#### Remarks
- A new emitter is quiet: its rate is 0. [[ParticleRate]] makes it emit steadily, and [[ParticleBurst]] releases particles at once.
- By default, each particle starts at the emitter's position and moves straight up at 60 pixels per second, up to 20 percent faster or slower. It lives 1 second and feels no gravity. It is white and 8 pixels wide. It fades in over the first tenth of its life and out over the last fifth, and it adds its light to what is behind it.
- The emitter starts at the position 0, 0. [[ParticlePosition]] moves it.
- The room for *max* particles is set aside at once, but only live particles cost time in each frame.
- [[ParticlePreset]] creates an emitter with ready settings for a common effect.
- The 3D emitters of [[CreateEmitter]] are a separate system.
- Chapter [[particles]] explains emitters, the frame loop and the other particle commands.

#### Example
```basic
' A new emitter is quiet until it gets a burst or a rate
Dim glow As Integer = CreateParticles(300)
Print "emitter " & glow & " has " & ParticleCount(glow) & " particles"
ParticleBurst glow, 40
Print "after the burst: " & ParticleCount(glow)
```
```output
emitter 1 has 0 particles
after the burst: 40
```

```basic runtime-error=5
' Mistake: an emitter holds at least one particle
Dim tiny As Integer = CreateParticles(0)
```

#### See also
[[ParticlePreset]] · [[FreeParticles]] · [[ParticleRate]] · [[ParticleBurst]] · [[UpdateParticles]] · [[DrawParticles]] · [[particles]]

## CreatePivot {#ref-createpivot}
````

- [ ] **Step 5: Add DrawParticles to `ref/d.md`**

Edit: `documentation/wasbas-manual/en/ref/d.md`

Old:
````markdown
summary: The keywords and builtins from Data to DrawText, with their forms, rules and examples.
````

New:
````markdown
summary: The keywords, builtins and prelude procedures from Data to DrawText, with their forms, rules and examples.
````

Edit: `documentation/wasbas-manual/en/ref/d.md`

Old:
````markdown
This part of the reference covers every keyword and builtin whose name starts with D. Each entry gives the form, the
rules and an example.
````

New:
````markdown
This part of the reference covers every keyword and builtin whose name starts with D, and the prelude procedure
[[DrawParticles]] of chapter [[particles]]. Each entry gives the form, the rules and an example.
````

Edit: `documentation/wasbas-manual/en/ref/d.md`

Old:
````markdown
## DrawSprite {#ref-drawsprite}
````

New:
````markdown
## DrawParticles {#ref-drawparticles}

*Sub*

```syntax
DrawParticles [*e*]
```

Draws the live particles of all emitters, or of one emitter. `DrawParticles` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter. 0, the default, draws all emitters in the order in which they were created.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is neither 0 nor a live emitter. The error reports the line of the call.

#### Remarks
- Like the other drawing commands, `DrawParticles` draws at the point of the program where it is called, and the particles appear at the next [[Flip]]. Call it in each frame, after [[UpdateParticles]].
- Each emitter draws with its own blend mode from [[ParticleBlend]]. The mode applies to its particles only, and [[SetBlend]] stays as it was for the drawing that follows.
- [[SetAlpha]] acts on particles too: it multiplies the opacity of each particle.
- The camera applies as it does to [[DrawSprite]], so particles live in world coordinates. After [[CameraOff]] they are drawn in screen pixels.
- An emitter with normal or multiply blending draws its oldest particles first, so newer ones lie on top.
- Before the first emitter is created, `DrawParticles` draws nothing.

#### Example
```basic graphics frames=120 title="Smoke behind a house, sparks in front"
' The smoke is drawn before the house, the sparks after it
Screen 320, 180
Dim smoke As Integer = ParticlePreset("smoke", 238, 58, 0.7)
Dim sparks As Integer = CreateParticles(300)
ParticlePosition sparks, 238, 52, True
ParticleRate sparks, 40, 0.8
ParticleMotion sparks, 60, 270, 25, 0, 50
ParticleLook sparks, RGB(255, 220, 120), RGB(255, 80, 0), 4, 1
Dim frame As Integer
For frame = 1 To 120
    UpdateParticles
    Cls RGB(20, 24, 50)
    DrawParticles smoke
    Triangle 110, 100, 290, 100, 200, 54, RGB(80, 40, 36)
    Rect 230, 52, 16, 40, RGB(60, 42, 40)
    Rect 120, 100, 160, 80, RGB(52, 38, 40)
    DrawParticles sparks
    Flip
Next
```

#### See also
[[UpdateParticles]] · [[ParticleBlend]] · [[CreateParticles]] · [[DrawSprite]] · [[particles]]

## DrawSprite {#ref-drawsprite}
````

- [ ] **Step 6: Add FreeParticles and FreeParticleZone to `ref/f.md`**

Edit: `documentation/wasbas-manual/en/ref/f.md`

Old:
````markdown
summary: The keywords and builtins from False to Function, with their forms, rules and examples.
````

New:
````markdown
summary: The keywords, builtins and prelude procedures from False to Function, with their forms, rules and examples.
````

Edit: `documentation/wasbas-manual/en/ref/f.md`

Old:
````markdown
This part of the reference covers every keyword and builtin whose name starts with F. Each entry gives the form, the
rules and an example.
````

New:
````markdown
This part of the reference covers every keyword and builtin whose name starts with F, and the prelude procedures
[[FreeParticles]] and [[FreeParticleZone]] of chapter [[particles]]. Each entry gives the form, the rules and an example.
````

Edit: `documentation/wasbas-manual/en/ref/f.md`

Old:
````markdown
## FreeSound {#ref-freesound}
````

New:
````markdown
## FreeParticles {#ref-freeparticles}

*Sub*

```syntax
FreeParticles *e*
```

Removes an emitter and all its particles. Its handle becomes invalid, and its room no longer counts against the limit of 100,000 particles. `FreeParticles` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of a live emitter.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, for example when it was freed before. The error reports the line of the call.

#### Remarks
- A handle is never given out twice. A new emitter gets a new handle, so an old handle that a program kept by mistake raises error 5 instead of reaching the wrong emitter.
- Links from [[ParticleOnDeath]] and [[ParticleOnHit]] that point at the freed emitter do nothing from then on.
- Zones are not emitters: [[FreeParticleZone]] removes a zone.

#### Example
```basic
' After FreeParticles, only the particles of the other emitter are left
Dim puffs As Integer = CreateParticles(100)
Dim glints As Integer = CreateParticles(100)
ParticleBurst puffs, 30
ParticleBurst glints, 20
FreeParticles puffs
Print "left: " & ParticleCount()
Dim fresh As Integer = CreateParticles(100)
Print "new handle: " & fresh
```
```output
left: 20
new handle: 513
```

```basic runtime-error=5
' Mistake: the handle is no longer valid after the first FreeParticles
Dim puffs As Integer = CreateParticles(100)
FreeParticles puffs
FreeParticles puffs
```

#### See also
[[CreateParticles]] · [[FreeParticleZone]] · [[ParticleCount]] · [[particles]]

## FreeParticleZone {#ref-freeparticlezone}

*Sub*

```syntax
FreeParticleZone *z*
```

Removes a zone: a wind, an attractor, a ground or a wall. Its handle becomes invalid. `FreeParticleZone` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *z* — the handle of a live zone from [[ParticleWind]], [[ParticleAttractor]], [[ParticleGround]] or [[ParticleWall]].

#### Errors
Runtime error [[rt5]] (Illegal function call) when *z* is not a live zone. An emitter handle is not a zone. The error reports the line of the call.

#### Remarks
- Particles that stuck to a removed ground or wall stay where they are until they die.
- At most 64 zones are alive at once, so freeing one makes room for a new one.
- A zone handle is never given out twice.

#### Example
```basic
' The ground is removed before the drops arrive, so none of them dies
Dim drops As Integer = CreateParticles(40)
ParticleMotion drops, 100, 90, 0, 0, 0, 0
ParticleCollide drops, "die"
Dim floor As Integer = ParticleGround(5)
FreeParticleZone floor
ParticleBurst drops, 40
UpdateParticles 0.03125
UpdateParticles 0.03125
Print "drops left: " & ParticleCount(drops)
```
```output
drops left: 40
```

#### See also
[[ParticleGround]] · [[ParticleWall]] · [[ParticleWind]] · [[ParticleAttractor]] · [[MoveParticleZone]] · [[particles]]

## FreeSound {#ref-freesound}
````

- [ ] **Step 7: Add MoveParticleZone to `ref/m.md`**

Edit: `documentation/wasbas-manual/en/ref/m.md`

Old:
````markdown
summary: The classes Map, Material and Mesh and the builtins and keywords from Max to MyBase, with their forms, rules and examples.
````

New:
````markdown
summary: The classes Map, Material and Mesh and the builtins, keywords and prelude procedures from Max to MyBase, with their forms, rules and examples.
````

Edit: `documentation/wasbas-manual/en/ref/m.md`

Old:
````markdown
the form, the rules and an example. The members of `Map`, `Material` and `Mesh` have their own entries under their
classes.
````

New:
````markdown
the form, the rules and an example. The members of `Map`, `Material` and `Mesh` have their own entries under their
classes. [[MoveParticleZone]] belongs to the 2D particle engine of chapter [[particles]].
````

Edit: `documentation/wasbas-manual/en/ref/m.md`

Old:
````markdown
## MyBase {#ref-mybase}
````

New:
````markdown
## MoveParticleZone {#ref-moveparticlezone}

*Sub*

```syntax
MoveParticleZone *z*, *x*, *y*
```

Moves a zone of the 2D particle engine. `MoveParticleZone` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *z* — the handle of a live zone.
- *x*, *y* — the new place, as `Double` values: the top left corner of a wind or a wall, or the centre of an attractor. A ground takes only *y*, its new height, and ignores *x*.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *z* is not a live zone. The error reports the line of the call.

#### Remarks
- The move applies from the next [[UpdateParticles]]. The particles do not move with the zone.
- Moving an attractor in every frame makes a swarm follow a point, such as the mouse.
- A wind made without a rectangle blows everywhere, so moving it changes nothing.

#### Example
```basic
' The ground starts far below and is moved up into the path of the drops
Dim drops As Integer = CreateParticles(40)
ParticleMotion drops, 100, 90, 0, 0, 0, 0
ParticleCollide drops, "die"
Dim floor As Integer = ParticleGround(500)
ParticleBurst drops, 40
UpdateParticles 0.03125
UpdateParticles 0.03125
Print "ground at 500: " & ParticleCount(drops)
MoveParticleZone floor, 0, 10
UpdateParticles 0.03125
UpdateParticles 0.03125
Print "ground at 10: " & ParticleCount(drops)
```
```output
ground at 500: 40
ground at 10: 0
```

#### See also
[[ParticleGround]] · [[ParticleWall]] · [[ParticleWind]] · [[ParticleAttractor]] · [[ParticleZoneForce]] · [[particles]]

## MyBase {#ref-mybase}
````

- [ ] **Step 8: Add the 22 `Particle…` entries to `ref/p.md`**

Edit: `documentation/wasbas-manual/en/ref/p.md`

Old (the whole line 4):
````markdown
summary: The entries from Paint to PSet, covering the QB graphics and music statements, sound, physics stepping, picking and projection results, two 3D transforms, array resizing, the Print statement, class properties and the pixel command.
````

New:
````markdown
summary: The entries from Paint to PSet, covering the QB graphics and music statements, sound, the 2D particle procedures, physics stepping, picking and projection results, two 3D transforms, array resizing, the Print statement, class properties and the pixel command.
````

Edit: `documentation/wasbas-manual/en/ref/p.md`

Old:
````markdown
`PositionEntity` place 3D entities, and `ProjectedX` and `ProjectedY` read the last projection.
````

New:
````markdown
`PositionEntity` place 3D entities, and `ProjectedX` and `ProjectedY` read the last projection. The 22 entries from
`ParticleAttractor` to `ParticleZoneForce` belong to the 2D particle engine of chapter [[particles]].
````

Edit: `documentation/wasbas-manual/en/ref/p.md`

Old:
````markdown
## PdfCreate {#ref-pdfcreate}
````

New:
````markdown
## ParticleAttractor {#ref-particleattractor}

*Function*

```syntax
ParticleAttractor(*x*, *y*, *radius*, *strength*)
```

Creates a zone that pulls particles towards a point, or pushes them away, and returns its handle. `ParticleAttractor` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *x*, *y* — the centre in pixels.
- *radius* — the distance in pixels at which the pull ends, a `Double` above 0.
- *strength* — the pull at the centre in pixels per second squared. A negative value pushes particles away.

#### Returns
An `Integer` zone handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *radius* is 0 or less.
- Runtime error [[rt7]] (Out of memory) when 64 zones are alive.

#### Remarks
- The pull falls off evenly from *strength* at the centre to nothing at *radius*. Particles further away feel nothing.
- Every emitter feels the attractor, multiplied by the *zoneFactor* of [[ParticleDrag]]. An emitter with a *zoneFactor* of 0 ignores it.
- [[MoveParticleZone]] moves the centre, and [[ParticleZoneForce]] changes the strength.
- Some drag from [[ParticleDrag]] keeps particles from speeding up without end around the centre.

#### Example
```basic graphics frames=120 title="A pull on the left, a push on the right"
' Dots drift to the right; the left zone pulls them in, the right zone pushes them away
Screen 320, 180
Dim drift As Integer = CreateParticles(800)
ParticlePosition drift, 0, 90, True
ParticleShape drift, "line", 0, 160
ParticleRate drift, 200, 3
ParticleMotion drift, 110, 0, 10, 0, 0, 0.3
ParticleLook drift, RGB(150, 220, 255), RGB(80, 100, 255), 4, 3
ParticleDrag drift, 0.6
Dim pull As Integer = ParticleAttractor(110, 90, 70, 220)
Dim push As Integer = ParticleAttractor(230, 90, 60, -260)
Dim frame As Integer
For frame = 1 To 120
    UpdateParticles
    Cls RGB(8, 10, 24)
    Circle 110, 90, 70, RGB(40, 60, 90), False
    Circle 230, 90, 60, RGB(90, 50, 50), False
    DrawParticles drift
    Flip
Next
FreeParticleZone push
FreeParticleZone pull
```

#### See also
[[ParticleWind]] · [[MoveParticleZone]] · [[ParticleZoneForce]] · [[FreeParticleZone]] · [[ParticleDrag]] · [[particles]]

## ParticleBlend {#ref-particleblend}

*Sub*

```syntax
ParticleBlend *e*, *mode*
```

Sets how the particles of an emitter mix with what is behind them. `ParticleBlend` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *mode* — 0 normal, 1 add or 2 multiply, the modes of [[SetBlend]].

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter or *mode* is not 0, 1 or 2. The error reports the line of the call.

#### Remarks
- A new emitter adds (1). The light of its particles adds to the picture, so crowded particles glow white-hot. That suits fire, sparks, embers and magic.
- Normal blending (0) paints each particle over the background, so dark smoke can cover what lies behind it. The oldest particles are drawn first.
- Multiply (2) darkens what lies behind, for soot and shadows.
- The mode applies to the particles of this emitter only. The [[SetBlend]] setting of the other drawing stays as it was.
- The new mode also applies to the particles that are already alive.

#### Example
```basic graphics frames=90 title="Normal, add and multiply over a bright band"
' The same grey puffs with three blend modes
Screen 320, 180
Dim i As Integer
Dim puffs As Integer
For i = 0 To 2
    puffs = CreateParticles(300)
    ParticlePosition puffs, 60 + i * 100, 150, True
    ParticleShape puffs, "circle", 10, 4
    ParticleRate puffs, 60, 2
    ParticleMotion puffs, 40, 270, 15, 0, 0
    ParticleLook puffs, RGB(120, 120, 120), RGB(70, 70, 80), 10, 34
    ParticleFade puffs, 0.8, 0, 0.1, 0.5
    ParticleBlend puffs, i
Next
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(20, 24, 40)
    Rect 0, 60, 320, 40, RGB(240, 200, 90)
    DrawParticles
    DrawText 36, 160, "normal", RGB(255, 255, 255)
    DrawText 148, 160, "add", RGB(255, 255, 255)
    DrawText 228, 160, "multiply", RGB(255, 255, 255)
    Flip
Next
```

#### See also
[[SetBlend]] · [[ParticleLook]] · [[ParticleFade]] · [[DrawParticles]] · [[particles]]

## ParticleBurst {#ref-particleburst}

*Sub*

```syntax
ParticleBurst *e*, *count*
```

Releases *count* particles at once at the emitter's position. `ParticleBurst` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *count* — the number of particles, an `Integer` from 0 to 20,000.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter or *count* is outside 0 to 20,000. The error reports the line of the call.

#### Remarks
- The particles start in the emitter's shape around its position, with the speed, direction, life and look of its settings, just like the particles of [[ParticleRate]].
- Particles that do not fit into the emitter's *max* are dropped without an error.
- The new particles first move at the next [[UpdateParticles]].
- A burst works whatever the rate is. The presets `"explosion"` and `"sparks"` emit nothing until a burst.
- [[ParticleBurstAt]] releases the particles at another place without moving the emitter.

#### Example
```basic
' The emitter holds 100 particles, so the second burst fills it and the rest is dropped
Dim pop As Integer = CreateParticles(100)
ParticleBurst pop, 60
Print "after 60: " & ParticleCount(pop)
ParticleBurst pop, 250
Print "after 250 more: " & ParticleCount(pop)
```
```output
after 60: 60
after 250 more: 100
```

#### See also
[[ParticleBurstAt]] · [[ParticleRate]] · [[CreateParticles]] · [[ParticleOnDeath]] · [[particles]]

## ParticleBurstAt {#ref-particleburstat}

*Sub*

```syntax
ParticleBurstAt *e*, *x*, *y*, *count*
```

Releases *count* particles at once around the point *x*, *y*, without moving the emitter. `ParticleBurstAt` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *x*, *y* — the centre of the burst in pixels.
- *count* — the number of particles, an `Integer` from 0 to 20,000.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter or *count* is outside 0 to 20,000. The error reports the line of the call.

#### Remarks
- The particles start in the emitter's shape around *x*, *y*. The emitter keeps its position, so its rate goes on where it was.
- One emitter can make many bursts in different places, such as a hit effect for every enemy.
- Particles that do not fit are dropped without an error.

#### Example
```basic graphics frames=45 title="Three bursts from one emitter"
' One explosion emitter bursts at three places, a quarter of a second apart
Screen 320, 180
Dim boom As Integer = ParticlePreset("explosion", 0, 0, 0.5)
Dim frame As Integer
For frame = 1 To 45
    If frame = 1 Then ParticleBurstAt boom, 70, 90, 120
    If frame = 15 Then ParticleBurstAt boom, 160, 70, 120
    If frame = 30 Then ParticleBurstAt boom, 250, 100, 120
    UpdateParticles
    Cls RGB(10, 8, 20)
    DrawParticles boom
    Flip
Next
```

#### See also
[[ParticleBurst]] · [[ParticlePosition]] · [[ParticlePreset]] · [[particles]]

## ParticleCollide {#ref-particlecollide}

*Sub*

```syntax
ParticleCollide *e*, *mode* [, *bounce* [, *friction*]]
```

Sets what the particles of an emitter do when they meet a ground or a wall. `ParticleCollide` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *mode* — `"none"`, `"bounce"`, `"stick"` or `"die"`, in upper or lower case.
- *bounce* — for `"bounce"`, the share of the speed into the surface that the particle keeps when it bounces back, from 0 to 1. The default is 0.4.
- *friction* — the share of the speed along the surface that a contact takes away, from 0 to 1. The default is 0.2.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, *mode* is another word, or *bounce* or *friction* is outside 0 to 1. The error reports the line of the call.

#### Remarks
- `"none"`, the mode of a new emitter, lets particles pass through grounds and walls.
- `"bounce"` sends a particle back. A particle that meets the surface at less than 30 pixels per second comes to rest on it.
- `"stick"` stops a particle where it hits. It stays there, without gravity, until it dies.
- `"die"` removes the particle at once. That does not count as a death for [[ParticleOnDeath]], but it fires [[ParticleOnHit]].
- With `"bounce"` and `"stick"`, a contact faster than 30 pixels per second also fires [[ParticleOnHit]].
- [[ParticleGround]] and [[ParticleWall]] make the surfaces. Make walls at least 10 pixels thick, because a particle that moves further in one update than the wall is thick can pass through it.
- Burst particles are moved and collided in their first update. Only particles that the rate spawns during an update first meet surfaces in the next update.

#### Example
```basic graphics frames=90 title="Bounce, stick and die"
' Three emitters drop dots onto the same ground, each with its own mode
Screen 320, 180
Dim floor As Integer = ParticleGround(140)
Dim modes(2) As String
modes(0) = "bounce"
modes(1) = "stick"
modes(2) = "die"
Dim i As Integer
Dim dots As Integer
For i = 0 To 2
    dots = CreateParticles(300)
    ParticlePosition dots, 60 + i * 100, 20, True
    ParticleShape dots, "line", 60, 0
    ParticleRate dots, 60, 4
    ParticleMotion dots, 20, 90, 10, 0, 300
    ParticleLook dots, RGB(255, 210, 120), RGB(255, 120, 60), 5, 5
    ParticleFade dots, 1, 1, 0, 0
    ParticleCollide dots, modes(i), 0.6
Next
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(14, 16, 32)
    Rect 0, 140, 320, 40, RGB(40, 44, 70)
    DrawParticles
    DrawText 36, 152, "bounce", RGB(220, 220, 240)
    DrawText 140, 152, "stick", RGB(220, 220, 240)
    DrawText 248, 152, "die", RGB(220, 220, 240)
    Flip
Next
```

#### See also
[[ParticleGround]] · [[ParticleWall]] · [[ParticleOnHit]] · [[particles]]

## ParticleCount {#ref-particlecount}

*Function*

```syntax
ParticleCount([*e*])
```

Returns the number of live particles of one emitter, or of all emitters. `ParticleCount` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter. 0, the default, counts the particles of all emitters.

#### Returns
An `Integer` of 0 or more. Before the first emitter is created, it is 0.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is neither 0 nor a live emitter. The error reports the line of the call.

#### Remarks
- The count changes only in [[UpdateParticles]], [[ParticleBurst]], [[ParticleBurstAt]] and [[FreeParticles]].
- With the same time steps, the engine gives the same counts in the browser, in the interpreter and in exported apps, so a test can print them.
- A heads-up display can show the count, to check how busy an effect is.

#### Example
```basic
' Two emitters, counted one by one and together
Dim sparks As Integer = CreateParticles(100)
Dim smoke As Integer = CreateParticles(100)
ParticleBurst sparks, 30
ParticleBurst smoke, 20
Print "sparks " & ParticleCount(sparks) & ", smoke " & ParticleCount(smoke) & ", all " & ParticleCount()
```
```output
sparks 30, smoke 20, all 50
```

#### See also
[[CreateParticles]] · [[UpdateParticles]] · [[particles]]

## ParticleDrag {#ref-particledrag}

*Sub*

```syntax
ParticleDrag *e*, *drag* [, *zoneFactor*]
```

Slows the particles of an emitter down, as air does, and sets how strongly zones act on them. `ParticleDrag` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *drag* — 0 or more. In each update, the speed of every particle is multiplied by 1 / (1 + *drag* × *dt*).
- *zoneFactor* — 0 or more. It multiplies the force of every wind and attractor for this emitter. The default is 1, and 0 makes the emitter ignore winds and attractors.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, or *drag* or *zoneFactor* is below 0. The error reports the line of the call.

#### Remarks
- A new emitter has no drag and a *zoneFactor* of 1.
- At 60 frames per second, a drag of 1 takes away half the speed in about 0.7 seconds, and a drag of 4 in less than 0.2 seconds. Fast bursts with strong drag spread quickly and then hang in the air, like an explosion.
- Drag acts on all live particles of the emitter from the next update.
- The *zoneFactor* does not change grounds and walls; [[ParticleCollide]] decides about those.
- An emitter with a *zoneFactor* of 0 skips the zones, which also saves time.

#### Example
```basic graphics frames=40 title="The same burst without drag and with a drag of 3"
' Left: no drag, the ring keeps growing. Right: a drag of 3, the ring slows down and hangs
Screen 320, 180
Dim loose As Integer = CreateParticles(300)
Dim held As Integer = CreateParticles(300)
ParticlePosition loose, 90, 90, True
ParticlePosition held, 230, 90, True
ParticleMotion loose, 120, 0, 180, 0, 0, 0
ParticleMotion held, 120, 0, 180, 0, 0, 0
ParticleRate loose, 0, 2
ParticleRate held, 0, 2
ParticleLook loose, RGB(255, 200, 90), RGB(255, 90, 40), 5, 3
ParticleLook held, RGB(120, 220, 255), RGB(60, 90, 255), 5, 3
ParticleDrag held, 3
ParticleBurst loose, 200
ParticleBurst held, 200
Dim frame As Integer
For frame = 1 To 40
    UpdateParticles
    Cls RGB(10, 10, 24)
    DrawParticles
    Flip
Next
```

#### See also
[[ParticleMotion]] · [[ParticleWind]] · [[ParticleAttractor]] · [[particles]]

## ParticleFade {#ref-particlefade}

*Sub*

```syntax
ParticleFade *e*, *startAlpha*, *endAlpha* [, *fadeIn* [, *fadeOut*]]
```

Sets how opaque the particles of an emitter are over their life. `ParticleFade` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *startAlpha*, *endAlpha* — the opacity at the start and at the end of the life, from 0 (invisible) to 1 (solid).
- *fadeIn* — the first part of the life, as a fraction from 0 to 1, over which a particle fades in from nothing. The default is 0.1.
- *fadeOut* — the last part of the life over which it fades out to nothing. The default is 0.2.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, an alpha is outside 0 to 1, a fade is below 0, or *fadeIn* and *fadeOut* add up to more than 1. The error reports the line of the call.

#### Remarks
- The opacity goes evenly from *startAlpha* to *endAlpha* over the life, and the two fades soften the start and the end.
- A new emitter has the values 1, 1, 0.1 and 0.2: solid, with a soft start and a soft end.
- `ParticleFade e, 1, 1, 0, 0` keeps particles solid until they vanish.
- The change also applies to the particles that are already alive. Each emitter keeps one table of opacities and colours over the life, and `ParticleFade` and [[ParticleLook]] rebuild it at once.
- [[SetAlpha]] multiplies the opacity of every particle as it is drawn.

#### Example
```basic graphics frames=120 title="Hard edges on the left, soft fades on the right"
' The same rising dots, solid on the left and faded on the right
Screen 320, 180
Dim hard As Integer = CreateParticles(400)
Dim soft As Integer = CreateParticles(400)
ParticlePosition hard, 100, 170, True
ParticlePosition soft, 220, 170, True
ParticleRate hard, 80, 2
ParticleRate soft, 80, 2
ParticleMotion hard, 70, 270, 6, 0, 0, 0
ParticleMotion soft, 70, 270, 6, 0, 0, 0
ParticleLook hard, RGB(255, 190, 90), RGB(255, 190, 90), 7, 7
ParticleLook soft, RGB(255, 190, 90), RGB(255, 190, 90), 7, 7
ParticleFade hard, 1, 1, 0, 0
ParticleFade soft, 1, 0, 0.5, 0.3
Dim frame As Integer
For frame = 1 To 120
    UpdateParticles
    Cls RGB(12, 12, 28)
    DrawParticles
    Flip
Next
```

#### See also
[[ParticleLook]] · [[ParticleBlend]] · [[SetAlpha]] · [[particles]]

## ParticleFrames {#ref-particleframes}

*Sub*

```syntax
ParticleFrames *e*, *first*, *last* [, *loops*]
```

Sets which frames of its image a particle shows over its life. `ParticleFrames` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter whose image has frames from [[SetFrames]].
- *first*, *last* — the first and the last frame, `Integer` values from 0 to one less than the [[FrameCount]] of the image. *first* must not be greater than *last*.
- *loops* — how often a particle steps from *first* to *last* over its life, an `Integer` of 0 or more. The default is 1. With 0, each particle shows one frame from *first* to *last*, picked at random when it starts.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, a frame is outside the image, *first* is greater than *last*, or *loops* is below 0. The built-in dot and streak have only frame 0. The error reports the line of the call.

#### Remarks
- Split the image with [[SetFrames]] before you create the emitter with [[CreateParticles]], then choose the frames.
- A new emitter shows frame 0.
- The frames step evenly over the life, so a particle with a longer life plays them more slowly.
- A *loops* of 0 with several frames gives variety, such as leaves or confetti of different shapes from one sheet.
- The change also applies to the particles that are alive, except with loops 0, where each live particle keeps the frame it picked at birth.

#### Example
```basic graphics frames=90 title="Three shapes, picked at random"
' A sheet of three 6 by 6 frames: a square, a plus and a dot
Screen 320, 180
Dim sheet As Integer = CreateImage(18, 6)
Dim x As Integer
Dim y As Integer
For y = 0 To 5
    For x = 0 To 5
        SetPixel sheet, x, y, RGB(255, 255, 255)
        If x = 2 Or x = 3 Or y = 2 Or y = 3 Then SetPixel sheet, 6 + x, y, RGB(255, 255, 255)
        If x >= 2 And x <= 3 And y >= 2 And y <= 3 Then SetPixel sheet, 12 + x, y, RGB(255, 255, 255)
    Next
Next
SetFrames sheet, 6, 6
Dim flakes As Integer = CreateParticles(500, sheet)
ParticlePosition flakes, 160, -10, True
ParticleShape flakes, "line", 340, 0
ParticleRate flakes, 120, 3
ParticleMotion flakes, 80, 90, 20, 0, 20
ParticleLook flakes, RGB(255, 255, 255), RGB(160, 200, 255), 12, 12
ParticleFrames flakes, 0, 2, 0
ParticleSpin flakes, -120, 120
ParticleBlend flakes, 0
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(16, 24, 48)
    DrawParticles
    Flip
Next
```

#### See also
[[SetFrames]] · [[FrameCount]] · [[CreateParticles]] · [[CreateImage]] · [[particles]]

## ParticleGround {#ref-particleground}

*Function*

```syntax
ParticleGround(*y*)
```

Creates a ground, a horizontal line at the height *y* that particles meet on their way down, and returns its zone handle. `ParticleGround` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *y* — the height of the line in pixels, a `Double`.

#### Returns
An `Integer` zone handle. The first zone of a program gets 257.

#### Errors
Runtime error [[rt7]] (Out of memory) when 64 zones are alive.

#### Remarks
- The ground reaches across the whole world from left to right. A particle meets it when it crosses the line downwards in an update. A particle that moves up through the line passes.
- Only emitters with a mode from [[ParticleCollide]] meet the ground. The particles of other emitters pass through.
- The test is exact, so no particle can pass through a ground, however fast it is.
- [[MoveParticleZone]] changes its height, and [[FreeParticleZone]] removes it. [[ParticleZoneForce]] does not apply to a ground.

#### Example
```basic
' Two emitters drop 40 particles onto one ground; one emitter bounces, the other dies
Dim floor As Integer = ParticleGround(5)
Dim balls As Integer = CreateParticles(40)
Dim drops As Integer = CreateParticles(40)
ParticleMotion balls, 100, 90, 0, 0, 0, 0
ParticleMotion drops, 100, 90, 0, 0, 0, 0
ParticleCollide balls, "bounce"
ParticleCollide drops, "die"
ParticleBurst balls, 40
ParticleBurst drops, 40
UpdateParticles 0.03125
UpdateParticles 0.03125
Print "ground " & floor & ": bounced " & ParticleCount(balls) & ", died " & (40 - ParticleCount(drops))
```
```output
ground 257: bounced 40, died 40
```

#### See also
[[ParticleWall]] · [[ParticleCollide]] · [[MoveParticleZone]] · [[FreeParticleZone]] · [[particles]]

## ParticleLook {#ref-particlelook}

*Sub*

```syntax
ParticleLook *e*, *startColor*, *endColor*, *startSize*, *endSize* [, *midColor* [, *sizeSpread*]]
```

Sets the colour and the size of the particles of an emitter over their life. `ParticleLook` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *startColor*, *endColor* — the colours at the start and at the end of the life, as [[RGB]] makes them.
- *startSize*, *endSize* — the drawn width in pixels at the start and at the end, `Double` values of 0 or more.
- *midColor* — a colour at half the life, or -1, the default, for none. With a middle colour, the colour goes from *startColor* to *midColor* and on to *endColor*.
- *sizeSpread* — varies the size of each particle by up to this fraction, from 0 to 1. The default is 0.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, a size is below 0, or *sizeSpread* is outside 0 to 1. The error reports the line of the call.

#### Remarks
- A new emitter is white, and 8 pixels wide from start to end.
- The colour of an image particle multiplies the image, so white pixels take the colour fully. The built-in dot and streak take it fully too.
- The size is the drawn width. An image keeps its proportions, and the streak (image -1 of [[CreateParticles]]) is an eighth as high as it is long, but at least 1 pixel high.
- The change also applies to the particles that are already alive. Each emitter keeps one table of colours and opacities over the life, and `ParticleLook` and [[ParticleFade]] rebuild it at once. This is unlike [[EmitterLook]] of the 3D emitters, which changes only the particles that start afterwards.
- With additive blending, dark colours fade towards nothing, so an end colour near black gives a soft finish.
- A colour keeps only its low 24 bits.

#### Example
```basic graphics frames=90 title="A column that turns blue at once"
' At frame 60, ParticleLook gives the column new colours, and every live particle changes
Screen 320, 180
Dim column As Integer = CreateParticles(500)
ParticlePosition column, 160, 170, True
ParticleShape column, "line", 30, 0
ParticleRate column, 120, 1.5
ParticleMotion column, 90, 270, 4, 0, 0
ParticleLook column, RGB(255, 255, 220), RGB(120, 0, 0), 12, 3, RGB(255, 170, 40)
Dim frame As Integer
For frame = 1 To 90
    If frame = 60 Then ParticleLook column, RGB(230, 250, 255), RGB(0, 0, 120), 12, 3, RGB(60, 150, 255)
    UpdateParticles
    Cls RGB(8, 8, 20)
    DrawParticles
    Flip
Next
```

The picture shows frame 90. Every particle is blue, including those that started yellow before frame 60.

#### See also
[[ParticleFade]] · [[ParticleBlend]] · [[RGB]] · [[EmitterLook]] · [[particles]]

## ParticleMotion {#ref-particlemotion}

*Sub*

```syntax
ParticleMotion *e*, *speed*, *direction*, *spread*, *gravityX*, *gravityY* [, *speedSpread*]
```

Sets how fast and in which direction new particles start, and the gravity on all of them. `ParticleMotion` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *speed* — the start speed in pixels per second, 0 or more.
- *direction* — the direction in degrees: 0 right, 90 down, 180 left and 270 up, as for [[DrawSprite]].
- *spread* — the half angle of the cone in which particles start, from 0 to 180. 0 sends all of them in *direction*, and 180 sends them every way.
- *gravityX*, *gravityY* — an acceleration in pixels per second squared. A positive *gravityY* pulls down, and a negative one lifts.
- *speedSpread* — varies the speed of each particle by up to this fraction, from 0 to 1. The default is 0.2.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, *speed* is below 0, *spread* is outside 0 to 180, or *speedSpread* is outside 0 to 1. The error reports the line of the call.

#### Remarks
- A new emitter sends particles straight up at 60 pixels per second, up to 20 percent faster or slower, without spread or gravity.
- Speed, direction and spread apply to the particles that start afterwards. Gravity acts on all live particles.
- At the usual screen sizes, a gravity of about 200 to 400 looks like falling objects. Smoke and flames use a small negative *gravityY*.

#### Example
```basic graphics frames=90 title="Two fountains, one in a side wind"
' Both fountains are alike, but the right one also has a gravity to the right
Screen 320, 180
Dim calm As Integer = CreateParticles(500)
Dim windy As Integer = CreateParticles(500)
ParticlePosition calm, 90, 170, True
ParticlePosition windy, 210, 170, True
ParticleRate calm, 120, 1.6
ParticleRate windy, 120, 1.6
ParticleMotion calm, 160, 270, 10, 0, 200
ParticleMotion windy, 160, 270, 10, 60, 200
ParticleLook calm, RGB(160, 230, 255), RGB(40, 90, 220), 6, 2
ParticleLook windy, RGB(160, 230, 255), RGB(40, 90, 220), 6, 2
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(8, 12, 28)
    DrawParticles
    Flip
Next
```

#### See also
[[ParticleRate]] · [[ParticleShape]] · [[ParticleDrag]] · [[ParticleWind]] · [[particles]]

## ParticleOnDeath {#ref-particleondeath}

*Sub*

```syntax
ParticleOnDeath *e*, *target*, *count* [, *inherit*]
```

Links two emitters: whenever a particle of *e* dies of old age, the emitter *target* bursts *count* particles where it died. `ParticleOnDeath` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of the emitter whose particles die.
- *target* — the handle of the emitter that bursts. It may be *e* itself.
- *count* — the number of particles per death, an `Integer` from 0 to 1000. 0 removes the link.
- *inherit* — the share of the dying particle's velocity that the new particles take on, from 0 to 1. The default is 0.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, *count* is outside 0 to 1000, *target* is not a live emitter and *count* is above 0, or *inherit* is outside 0 to 1. A *count* of 0 removes the link without checking *target*. The error reports the line of the call.

#### Remarks
- Each emitter has one death link, and a new call replaces it.
- Only a death of old age counts. A particle removed by the `"die"` mode of [[ParticleCollide]] fires [[ParticleOnHit]] instead, and [[FreeParticles]] fires nothing.
- The bursts run after every emitter has moved in [[UpdateParticles]], and their particles first move in the next update, so a chain never runs away inside one call.
- A link from an emitter to itself makes crackling chains, and the *max* of the emitter limits them.
- At most 4096 bursts wait per update, and further ones are dropped.
- If *target* is freed later, the link does nothing.
- The new particles take the shape, speed and look of *target*, plus the inherited velocity.

#### Example
```basic
' A link to itself: every spark that dies of age bursts 2 new sparks, until the emitter is full
Dim sparks As Integer = CreateParticles(50)
ParticleRate sparks, 0, 0.2
ParticleOnDeath sparks, sparks, 2
ParticleBurst sparks, 10
Dim i As Integer
For i = 1 To 12
    UpdateParticles 0.0625
    If i Mod 4 = 0 Then Print "after " & i & " updates: " & ParticleCount(sparks)
Next
```
```output
after 4 updates: 20
after 8 updates: 40
after 12 updates: 50
```

Each generation lives 0.2 seconds and dies in its fourth update. 10 deaths give 20 sparks, and 20 deaths give 40. The 80 sparks of the fourth generation (the 10 starting particles are the first) do not fit into the 50 places, so 30 of them are dropped.

#### See also
[[ParticleOnHit]] · [[ParticleBurst]] · [[ParticleRate]] · [[particles]]

## ParticleOnHit {#ref-particleonhit}

*Sub*

```syntax
ParticleOnHit *e*, *target*, *count* [, *inherit*]
```

Links two emitters: whenever a particle of *e* hits a ground or a wall, the emitter *target* bursts *count* particles where it hit. `ParticleOnHit` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of the emitter whose particles hit.
- *target* — the handle of the emitter that bursts. It may be *e* itself.
- *count* — the number of particles per hit, an `Integer` from 0 to 1000. 0 removes the link.
- *inherit* — the share of the velocity the particle leaves the contact with (after bounce, stick or die) that the new particles take on, from 0 to 1. The default is 0.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, *count* is outside 0 to 1000, *target* is not a live emitter and *count* is above 0, or *inherit* is outside 0 to 1. A *count* of 0 removes the link without checking *target*. The error reports the line of the call.

#### Remarks
- A hit is a collision of the `"die"` mode of [[ParticleCollide]], or a `"bounce"` or `"stick"` contact faster than 30 pixels per second. The limit keeps particles that rest on a surface from firing again and again.
- Each emitter has one hit link, and a new call replaces it.
- The bursts run at the end of [[UpdateParticles]], like those of [[ParticleOnDeath]], and share its limit of 4096 per update.
- Rain with a hit link to a small splash emitter makes splashes on the street.

#### Example
```basic
' Each drop that dies on the ground bursts 2 splash particles
Dim floor As Integer = ParticleGround(5)
Dim drops As Integer = CreateParticles(40)
Dim splash As Integer = CreateParticles(100)
ParticleMotion drops, 100, 90, 0, 0, 0, 0
ParticleCollide drops, "die"
ParticleOnHit drops, splash, 2
ParticleBurst drops, 40
UpdateParticles 0.03125
Print "after 1 update: " & ParticleCount(drops) & " drops, " & ParticleCount(splash) & " splashes"
UpdateParticles 0.03125
Print "after 2 updates: " & ParticleCount(drops) & " drops, " & ParticleCount(splash) & " splashes"
```
```output
after 1 update: 40 drops, 0 splashes
after 2 updates: 0 drops, 80 splashes
```

#### See also
[[ParticleOnDeath]] · [[ParticleCollide]] · [[ParticleGround]] · [[ParticleWall]] · [[particles]]

## ParticlePosition {#ref-particleposition}

*Sub*

```syntax
ParticlePosition *e*, *x*, *y* [, *jump*]
```

Moves an emitter to *x*, *y*. `ParticlePosition` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *x*, *y* — the new position in pixels, as `Double` values. The particles are drawn through the camera, so with the camera on these are world coordinates.
- *jump* — `True` moves the emitter without a trail. The default is `False`.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter. The error reports the line of the call.

#### Remarks
- In the next [[UpdateParticles]], the particles from [[ParticleRate]] start spread out along the way from the old position to the new one. So a fast emitter leaves an even trail instead of clumps.
- Use *jump* for the first placement and for a teleport. Otherwise, the first update of an emitter with a rate draws a line of particles from the position 0, 0.
- Particles that are already out stay where they are, because they move in the world, not with the emitter.
- A new emitter is at 0, 0. [[ParticlePreset]] places its emitter at the point you give.

#### Example
```basic graphics frames=36 title="A trail, and jumps without one"
' Both emitters fly right at 480 pixels per second; the top one leaves a trail, the bottom one jumps
Screen 320, 180
Dim smooth As Integer = CreateParticles(600)
Dim beads As Integer = CreateParticles(600)
ParticleRate smooth, 300, 1
ParticleRate beads, 300, 1
ParticleMotion smooth, 0, 0, 0, 0, 0, 0
ParticleMotion beads, 0, 0, 0, 0, 0, 0
ParticleLook smooth, RGB(255, 230, 140), RGB(255, 90, 30), 6, 2
ParticleLook beads, RGB(140, 230, 255), RGB(30, 90, 255), 6, 2
ParticlePosition smooth, 10, 60, True
ParticlePosition beads, 10, 120, True
Dim frame As Integer
For frame = 1 To 36
    ParticlePosition smooth, 10 + frame * 8, 60
    ParticlePosition beads, 10 + frame * 8, 120, True
    UpdateParticles
    Cls RGB(10, 10, 24)
    DrawParticles
    Flip
Next
```

#### See also
[[ParticleBurstAt]] · [[ParticleShape]] · [[CreateParticles]] · [[particles]]

## ParticlePreset {#ref-particlepreset}

*Function*

```syntax
ParticlePreset(*name*, *x*, *y* [, *scale*])
```

Creates an emitter with ready settings for a common effect, places it at *x*, *y* and returns its handle. `ParticlePreset` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *name* — the effect, in upper or lower case: `"fire"`, `"smoke"`, `"explosion"`, `"sparks"`, `"embers"`, `"rain"`, `"snow"` or `"magic"`.
- *x*, *y* — the position of the emitter in pixels.
- *scale* — multiplies sizes, speeds, gravity and the size of the shape, a `Double` above 0. The default is 1.

#### Returns
An `Integer` emitter handle, the same kind that [[CreateParticles]] returns.

#### Errors
- Runtime error [[rt5]] (Illegal function call) for any other *name*, or for a *scale* of 0 or less.
- Runtime error [[rt7]] (Out of memory) when 256 emitters are alive, or when the total capacity would go above 100,000.

#### Remarks
The presets at scale 1:

| Preset | Look | Room, and particles per second |
|---|---|---|
| `"fire"` | a flame 30 pixels wide, yellow through orange to dark red, additive | 600, 140 |
| `"smoke"` | grey puffs that grow from 14 to 70 pixels, normal blend | 300, 22 |
| `"explosion"` | hot sparks in every direction that slow down quickly | 400, bursts only |
| `"sparks"` | fast streaks that point along their motion, fall and bounce | 500, bursts only |
| `"embers"` | small glowing dots that drift upwards | 300, 30 |
| `"rain"` | blue-grey streaks along a line 1.3 screen widths wide, which die on grounds and walls | 1500, 600 |
| `"snow"` | white flakes along the same line, which stick to grounds and walls | 1200, 90 |
| `"magic"` | violet and blue sparkles from a ring | 400, 60 |

- *scale* does not change the room for particles.
- The emitter is an ordinary one, so you can change every setting afterwards, for example with [[ParticleLook]] for a green fire.
- `"explosion"` and `"sparks"` emit nothing until [[ParticleBurst]] or [[ParticleBurstAt]].
- `"rain"` and `"snow"` measure their line with [[ScreenWidth]] when they are created, so open the screen with [[Screen]] first. They and `"sparks"` collide only with the zones of [[ParticleGround]] and [[ParticleWall]].
- Wind and attractors act on embers 1.5 times as strongly, on snow 1.6 times as strongly, and on rain only 0.4 times as strongly.

#### Example
```basic graphics frames=120 title="Four presets at a smaller scale"
' Fire, smoke and magic run by themselves; the explosion waits for bursts
Screen 320, 180
Dim fire As Integer = ParticlePreset("fire", 50, 150, 0.6)
Dim smoke As Integer = ParticlePreset("smoke", 130, 150, 0.6)
Dim magic As Integer = ParticlePreset("magic", 210, 100, 0.8)
Dim boom As Integer = ParticlePreset("explosion", 280, 90, 0.5)
Dim frame As Integer
For frame = 1 To 120
    If frame Mod 40 = 30 Then ParticleBurst boom, 150
    UpdateParticles
    Cls RGB(10, 10, 26)
    DrawParticles
    Flip
Next
```

```basic runtime-error=5
' Mistake: there is no preset called lava
Dim lava As Integer = ParticlePreset("lava", 160, 90)
```

#### See also
[[CreateParticles]] · [[ParticleBurst]] · [[ParticleLook]] · [[particles]]

## ParticleRate {#ref-particlerate}

*Sub*

```syntax
ParticleRate *e*, *perSecond* [, *life* [, *lifeSpread*]]
```

Sets how many particles an emitter sends out per second, and how long each particle lives. `ParticleRate` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *perSecond* — the particles per second, 0 or more. 0 stops the stream.
- *life* — the life of each new particle in seconds, above 0. The default is 1.
- *lifeSpread* — varies the life of each particle by up to this fraction, from 0 to 1. The default is 0.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, *perSecond* is below 0, *life* is 0 or less, or *lifeSpread* is outside 0 to 1. The error reports the line of the call.

#### Remarks
- Each call sets all three values, so `ParticleRate e, 0` also sets the life back to 1 second. Pass the life again when you stop a stream, as in `ParticleRate e, 0, 2`.
- The particles of one update start spread over the time and the path of that update, so a stream stays smooth at any frame rate. Fractions carry over: at 30 per second and 60 frames per second, a particle starts every second frame.
- A full emitter sends nothing until old particles die. The excess is dropped; there is no backlog.
- The life also applies to [[ParticleBurst]], [[ParticleBurstAt]] and chain bursts. A rate of 0 with a life suits an emitter that only bursts.
- When the rate stops, the particles that are out live to their end.

#### Example
```basic
' 40 particles per second for half a second, then the stream stops
Dim stream As Integer = CreateParticles(200)
ParticleRate stream, 40
Dim i As Integer
For i = 1 To 4
    UpdateParticles 0.125
Next
Print "after 4 updates of 1/8 second: " & ParticleCount(stream)
ParticleRate stream, 0
UpdateParticles 0.125
UpdateParticles 0.125
Print "after 2 more without a rate: " & ParticleCount(stream)
```
```output
after 4 updates of 1/8 second: 20
after 2 more without a rate: 20
```

#### See also
[[ParticleBurst]] · [[ParticleMotion]] · [[UpdateParticles]] · [[particles]]

## ParticleShape {#ref-particleshape}

*Sub*

```syntax
ParticleShape *e*, *shape* [, *width* [, *height*]]
```

Sets the area around the emitter's position where new particles start. `ParticleShape` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *shape* — one of these words, in upper or lower case:
  - `"point"`: all particles start at the position;
  - `"line"`: on a line from -*width*/2, -*height*/2 to *width*/2, *height*/2 around the position;
  - `"circle"`: inside an ellipse with the radii *width* and *height*;
  - `"ring"`: on the edge of that ellipse;
  - `"rect"`: inside a rectangle of *width* by *height* pixels, centred on the position.
- *width*, *height* — the size in pixels, 0 or more. The defaults are 0.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, *shape* is another word, or a size is below 0. The error reports the line of the call.

#### Remarks
- A new emitter has the shape `"point"`.
- The shape only sets where particles start. Their direction still comes from [[ParticleMotion]].
- A wide `"line"` above the screen makes rain or snow, and a `"ring"` makes portals and halos.
- The shape moves with the emitter, as [[ParticlePosition]] describes.

#### Example
```basic graphics title="The five shapes"
' Each emitter bursts 200 dots that do not move, so the picture shows where particles start
Screen 320, 180
Dim names(4) As String
Dim wide(4) As Double
Dim high(4) As Double
names(0) = "point"
names(1) = "line"
names(2) = "circle"
names(3) = "ring"
names(4) = "rect"
wide(1) = 48
wide(2) = 24
high(2) = 24
wide(3) = 24
high(3) = 24
wide(4) = 44
high(4) = 44
Dim i As Integer
Dim dots As Integer
For i = 0 To 4
    dots = CreateParticles(200)
    ParticlePosition dots, 32 + i * 64, 80, True
    ParticleShape dots, names(i), wide(i), high(i)
    ParticleMotion dots, 0, 0, 0, 0, 0, 0
    ParticleFade dots, 1, 1, 0, 0
    ParticleLook dots, RGB(130, 210, 255), RGB(130, 210, 255), 3, 3
    ParticleBurst dots, 200
Next
Cls RGB(10, 14, 30)
DrawParticles
For i = 0 To 4
    DrawText 14 + i * 64, 136, names(i), RGB(210, 210, 230)
Next
Flip
```

#### See also
[[ParticlePosition]] · [[ParticleMotion]] · [[CreateParticles]] · [[particles]]

## ParticleSpin {#ref-particlespin}

*Sub*

```syntax
ParticleSpin *e*, *minSpin*, *maxSpin* [, *align*]
```

Makes the particles of an emitter turn, or point along their motion. `ParticleSpin` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *minSpin*, *maxSpin* — the range of turn rates in degrees per second. Each new particle gets a random rate from this range and a random start angle. A negative rate turns anticlockwise.
- *align* — `True` points each particle along its motion instead of turning it. The default is `False`.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter or *minSpin* is greater than *maxSpin*. The error reports the line of the call.

#### Remarks
- A new emitter does not turn its particles.
- Turning shows only on images that are not round. The built-in dot looks the same at every angle.
- *align* suits the streak (image -1 of [[CreateParticles]]) for rain and sparks, and images of arrows or leaves. It costs a little more time per particle.
- The turn rate is given to each particle when it starts, so a change affects only new particles.

#### Example
```basic graphics frames=90 title="Confetti that tumbles"
' Small white squares, tinted three ways, turn as they fall
Screen 320, 180
Dim chip As Integer = CreateImage(4, 4)
Dim x As Integer
Dim y As Integer
For y = 0 To 3
    For x = 0 To 3
        SetPixel chip, x, y, RGB(255, 255, 255)
    Next
Next
Dim tints(2) As Integer
tints(0) = RGB(255, 80, 120)
tints(1) = RGB(80, 220, 140)
tints(2) = RGB(255, 210, 60)
Dim i As Integer
Dim confetti As Integer
For i = 0 To 2
    confetti = CreateParticles(300, chip)
    ParticlePosition confetti, 160, 40, True
    ParticleRate confetti, 0, 2.5
    ParticleMotion confetti, 160, 270, 70, 0, 160
    ParticleLook confetti, tints(i), tints(i), 7, 7, -1, 0.4
    ParticleSpin confetti, -400, 400
    ParticleDrag confetti, 1.2
    ParticleBlend confetti, 0
    ParticleFade confetti, 1, 1, 0, 0.2
    ParticleBurst confetti, 90
Next
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(24, 22, 40)
    DrawParticles
    Flip
Next
```

#### See also
[[ParticleMotion]] · [[ParticleFrames]] · [[CreateParticles]] · [[particles]]

## ParticleWall {#ref-particlewall}

*Function*

```syntax
ParticleWall(*x*, *y*, *width*, *height*)
```

Creates a wall, a solid rectangle that particles meet, and returns its zone handle. `ParticleWall` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *x*, *y* — the top left corner in pixels.
- *width*, *height* — the size in pixels, both above 0.

#### Returns
An `Integer` zone handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *width* or *height* is 0 or less.
- Runtime error [[rt7]] (Out of memory) when 64 zones are alive.

#### Remarks
- Only emitters with a mode from [[ParticleCollide]] meet walls.
- A particle meets the wall when it ends an update inside the rectangle. The side it came from decides which way it bounces.
- A particle that moves further in one update than the wall is thick can pass through it. At 60 frames per second, a particle with a speed of 600 pixels per second moves 10 pixels per frame. So make walls at least 10 pixels thick, and thicker for faster particles.
- [[MoveParticleZone]] moves the top left corner, and [[FreeParticleZone]] removes the wall. [[ParticleZoneForce]] does not apply to a wall.

#### Example
```basic
' The particles fly right into a wall 5 pixels away and die there
Dim block As Integer = ParticleWall(5, -10, 10, 20)
Dim darts As Integer = CreateParticles(30)
ParticleMotion darts, 100, 0, 0, 0, 0, 0
ParticleCollide darts, "die"
ParticleBurst darts, 30
UpdateParticles 0.03125
Print "after 1 update: " & ParticleCount(darts)
UpdateParticles 0.03125
Print "after 2 updates: " & ParticleCount(darts)
```
```output
after 1 update: 30
after 2 updates: 0
```

#### See also
[[ParticleGround]] · [[ParticleCollide]] · [[MoveParticleZone]] · [[FreeParticleZone]] · [[particles]]

## ParticleWind {#ref-particlewind}

*Function*

```syntax
ParticleWind(*forceX*, *forceY* [, *x*, *y*, *width*, *height*])
```

Creates a wind, a zone that pushes particles with a steady acceleration, and returns its handle. `ParticleWind` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *forceX*, *forceY* — the acceleration in pixels per second squared.
- *x*, *y* — the top left corner of the rectangle where the wind blows. The defaults are 0.
- *width*, *height* — the size of the rectangle, 0 or more. With a width or a height of 0, the default, the wind blows everywhere.

#### Returns
An `Integer` zone handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *width* or *height* is below 0.
- Runtime error [[rt7]] (Out of memory) when 64 zones are alive.

#### Remarks
- Every emitter feels the wind, multiplied by the *zoneFactor* of [[ParticleDrag]]. Light particles such as snow can get a higher factor, and heavy ones 0.
- A wind is an acceleration, like gravity, so particles in it go faster and faster. Drag from [[ParticleDrag]] limits their speed, as air does.
- [[ParticleZoneForce]] changes the force, for gusts, and [[MoveParticleZone]] moves the rectangle.

#### Example
```basic graphics frames=150 title="Smoke that meets a wind high up"
' Above the line at y = 110, a wind pushes the smoke to the right
Screen 320, 180
Dim smoke As Integer = ParticlePreset("smoke", 90, 170, 0.8)
Dim gust As Integer = ParticleWind(90, 0, 0, 0, 320, 110)
Dim frame As Integer
For frame = 1 To 150
    UpdateParticles
    Cls RGB(150, 180, 210)
    Line 0, 110, 320, 110, RGB(120, 150, 180)
    DrawParticles smoke
    Flip
Next
FreeParticleZone gust
```

#### See also
[[ParticleAttractor]] · [[ParticleZoneForce]] · [[MoveParticleZone]] · [[ParticleDrag]] · [[particles]]

## ParticleZoneForce {#ref-particlezoneforce}

*Sub*

```syntax
ParticleZoneForce *z*, *forceX* [, *forceY*]
```

Changes the force of a wind or the strength of an attractor. `ParticleZoneForce` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *z* — the handle of a wind from [[ParticleWind]] or of an attractor from [[ParticleAttractor]].
- *forceX* — the new force of a wind along x, or the new strength of an attractor.
- *forceY* — the new force of a wind along y. The default is 0. An attractor ignores it.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *z* is not a live zone, or is a ground or a wall. The error reports the line of the call.

#### Remarks
- The new force applies from the next [[UpdateParticles]].
- Changing a wind a little in every frame makes gusts. A triangle wave, which rises and falls in straight steps, does this without [[Sin]].
- An attractor whose strength changes sign switches between pulling and pushing.

#### Example
```basic graphics frames=180 title="Gusts that come and go"
' The wind rises and falls in a triangle wave, and the snow sways with it
Screen 320, 180
Dim snow As Integer = ParticlePreset("snow", 160, -6)
Dim breeze As Integer = ParticleWind(0, 0)
Dim frame As Integer
Dim phase As Integer
For frame = 1 To 180
    phase = frame Mod 60
    If phase < 30 Then
        ParticleZoneForce breeze, phase * 4 - 60
    Else
        ParticleZoneForce breeze, 180 - phase * 4
    End If
    UpdateParticles
    Cls RGB(20, 28, 52)
    DrawParticles snow
    Flip
Next
FreeParticleZone breeze
```

```basic runtime-error=5
' Mistake: a ground has no force to change
Dim floor As Integer = ParticleGround(170)
ParticleZoneForce floor, 50
```

#### See also
[[ParticleWind]] · [[ParticleAttractor]] · [[MoveParticleZone]] · [[particles]]

## PdfCreate {#ref-pdfcreate}
````

- [ ] **Step 9: Add UpdateParticles to `ref/u.md`**

Edit: `documentation/wasbas-manual/en/ref/u.md`

Old:
````markdown
summary: Work with arrays, strings, URL components, loops and unsigned integers.
````

New:
````markdown
summary: Work with arrays, strings, URL components, loops, unsigned integers and the update of 2D particles.
````

Edit: `documentation/wasbas-manual/en/ref/u.md`

Old:
````markdown
## UrlDecode {#ref-urldecode}
````

New:
````markdown
## UpdateParticles {#ref-updateparticles}

*Sub*

```syntax
UpdateParticles [*dt*]
```

Moves every particle of every emitter on by *dt* seconds. New particles start, all particles move, age and meet surfaces, old ones die, and chain bursts run. `UpdateParticles` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *dt* — the time step in seconds, 0 or more. -1, the default, uses [[DeltaTime]], the length of the last frame.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *dt* is below 0 and not -1. The error reports the line of the call.

#### Remarks
- Call it once per frame, before [[DrawParticles]]. A second call in the same frame makes the effects run twice as fast.
- A *dt* above 0.1 counts as 0.1, so a long pause, such as a switch to another browser tab, cannot throw particles across walls. A *dt* of 0 moves nothing.
- The interpreter and the pictures of the handbook use a fixed 1/60 second per frame. In the browser, [[DeltaTime]] follows the real frame time.
- One update works through the emitters in the order in which they were created. Each emitter sends out the particles of its rate, feels the zones, moves its particles, lets them meet grounds and walls, and removes those whose life is over. Then the chain bursts of [[ParticleOnDeath]] and [[ParticleOnHit]] run.
- To pause the effects, skip the call. For slow motion, pass a smaller *dt*. A fixed *dt*, such as `1 / 60`, gives the same result on every computer.
- Before the first emitter is created, the call does nothing.

#### Example
```basic
' A step of 1 second counts as 0.1, so particles with a life of 0.25 seconds survive it
Dim puff As Integer = CreateParticles(100)
ParticleRate puff, 0, 0.25
ParticleBurst puff, 40
UpdateParticles 1
Print "after a step of 1 second: " & ParticleCount(puff)
UpdateParticles 0.1
UpdateParticles 0.1
Print "after two more steps of 0.1: " & ParticleCount(puff)
```
```output
after a step of 1 second: 40
after two more steps of 0.1: 0
```

```basic runtime-error=5
' Mistake: a time step cannot be negative; only -1 has a meaning
Dim fx As Integer = CreateParticles(10)
UpdateParticles -2
```

#### See also
[[DrawParticles]] · [[DeltaTime]] · [[FixedStep]] · [[ParticleRate]] · [[particles]]

## UrlDecode {#ref-urldecode}
````

- [ ] **Step 10: Add the CallerLines remarks to `ref/r.md` (CR-1)**

Edit: `documentation/wasbas-manual/en/ref/r.md`

Old:
````markdown
- An error raised inside a built-in class, such as an empty [[Stack]], gives a line of the prelude file that
  [[RuntimeError.File]] names.
````

New:
````markdown
- An error raised inside a built-in class, such as an empty [[Stack]], gives a line of the prelude file that
  [[RuntimeError.File]] names.
- An error raised inside the procedures of the particle engine of chapter [[particles]], or of the threads of chapter
  [[threads]], gives the line of your statement that called them, such as a [[ParticleBurst]] with a freed handle.
````

Edit: `documentation/wasbas-manual/en/ref/r.md`

Old:
````markdown
- An error raised inside a built-in collection names the prelude file, such as `@prelude/collections.bas`.
````

New:
````markdown
- An error raised inside a built-in collection names the prelude file, such as `@prelude/collections.bas`.
- An error raised inside the procedures of the particle engine of chapter [[particles]], or of the threads of chapter
  [[threads]], names your file: the file of the statement that called them.
````

- [ ] **Step 11: Add the glossary terms (CR-2)**

Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`

Old:
````markdown
**Endless loop.** A loop whose condition never changes, so the loop never ends. See [[loops]], [[Do]] and [[While]].
````

New:
````markdown
**Emitter.** The source of 2D particles, made by [[CreateParticles]] or [[ParticlePreset]]. It sends out particles at a rate or in bursts and keeps them until they die. An Integer handle names it. See [[particles]].

**Endless loop.** A loop whose condition never changes, so the loop never ends. See [[loops]], [[Do]] and [[While]].
````

Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`

Old:
````markdown
**Particle.** A small glowing dot that an emitter sends out, for sparks, smoke or rain. Each particle lives for a set time and then fades out. See [[3d-look]] and [[CreateEmitter]].
````

New:
````markdown
**Particle.** A small dot, streak or image that an emitter sends out, for sparks, smoke or rain. Each particle lives for a set time and then fades out. 2D particles come from [[CreateParticles]]; see [[particles]]. 3D particles come from [[CreateEmitter]]; see [[3d-look]].
````

Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`

Old (the whole line):
````markdown
**Zoom.** The scale of the camera. 1 is normal, 2 makes everything twice as large, and 0.5 halves it. See [[camera]] and [[Camera]].
````

New:
````markdown
**Zone.** An area that acts on the 2D particles of every emitter: a wind, an attractor, a ground or a wall. An Integer handle names it. See [[particles]] and [[ParticleWind]].

**Zoom.** The scale of the camera. 1 is normal, 2 makes everything twice as large, and 0.5 halves it. See [[camera]] and [[Camera]].
````

- [ ] **Step 12: Generate the handbook output (`--no-pdf`) for the checks**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && npm run build:wasbas-manual -- --no-pdf
```

Expected: exit status 0 and no problem lines. The log shows:
- `screenshots: N rendered, M kept`, with N at least 26: the 10 chapter pictures, which P4-1 threw away, and the 16 reference pictures;
- the stale-PDF note;
- `wrote ui/wasbas-manual (...)`.

Review checklist:
- Only `ui/wasbas-manual/**` changed besides this task's Markdown files (`git status --porcelain --untracked-files=all`).
- Determinism is checked in P4-5 (CR-3).

- [ ] **Step 13: Run the checks**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/reference/... -count=1 && go test ./internal/wasbas/manual/... -run '(?i)TestExamples' -count=1 -v 2>&1 | grep -E "^(--- FAIL|ok|FAIL)" | tail -n 20
```

Expected: `ok  	aurago/internal/wasbas/reference`, then `ok  	aurago/internal/wasbas/manual`, and no `--- FAIL`. The subtests `reference-c-…`, `reference-d-…`, `reference-f-…`, `reference-m-…`, `reference-p-…`, `reference-u-…` and `particles-…` pass.

If an output differs, check the example against Part 0 §8.4, §8.6 and §9, as in P4-1 Step 7.

- [ ] **Step 14: Look at the reference pictures**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node -e "const d=require('./ui/wasbas-manual/examples.json');for(const e of d.examples){const t=e.files.map(f=>f.text).join('');if(e.image&&e.chapter!=='particles'&&/CreateParticles|ParticlePreset/.test(t))console.log('ui/wasbas-manual/'+e.image+'  '+e.source+':'+e.line+'  '+e.title)}"
```

Expected: 16 lines, one for each new graphics example in the reference.

reader-agent opens each PNG and checks it against its title. Examples:
- the house with smoke behind and sparks in front;
- the two zone circles with dots gathering in the left one;
- three blend columns over the yellow band;
- the three bursts;
- bounce, stick and die above the labels;
- the small and the large ring;
- the hard and the soft column;
- falling shapes;
- the blue column;
- the two fountains;
- the trail and the beads;
- the four presets;
- the five shapes with labels;
- the confetti;
- the smoke bent above the line;
- the swaying snow.

No picture may be black or empty, or have particles piled up at the top left corner. The executor looks at the pictures once. If a picture looks wrong or misses its title, the executor REPORTS it to the coordinator in its task report. There is no re-render loop.

- [ ] **Step 15: Throw the generated output away**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git restore --worktree -- ui/wasbas-manual && git ls-files --others --exclude-standard -- ui/wasbas-manual | xargs -r rm -f -- && git status --porcelain --untracked-files=all -- ui/wasbas-manual
```

Expected: no output.

- [ ] **Step 16: Check the changes**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: of this work's files, only the nine Markdown files of this task appear; other sessions' files may appear too. If the result says `partial: true` or `truncated: true`, run it again.

- [ ] **Step 17: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "docs(wasbas): add the 28 reference entries of the 2D particle engine" -- documentation/wasbas-manual/en/ref/c.md documentation/wasbas-manual/en/ref/d.md documentation/wasbas-manual/en/ref/f.md documentation/wasbas-manual/en/ref/m.md documentation/wasbas-manual/en/ref/p.md documentation/wasbas-manual/en/ref/u.md documentation/wasbas-manual/en/ref/r.md documentation/wasbas-manual/en/appendix/f-glossary.md documentation/wasbas-manual/en/54-particles.md
```

Expected: the commit, with nine files in its stat. Exit 1 means retry after 10 s, up to six times.

If Step 1 found a foreign hunk in one of these files, commit that file with `node C:/disposable/wasbas/commit-hunks.mjs -m "…" --match "[Pp]article|CallerLines|Emitter|Zone" --partial <that file> --whole <the other files>`.

---

### Task P4-3: F1 topic `particles` and the `TestTopics` pin

**Files:**
- Modify: `internal/wasbas/reference/topics_lang.go`
- Test: `internal/wasbas/reference/reference_test.go`, which this task also modifies (`TestTopics` and `TestTopicExamplesRun`)

Agents:
- maker-agent makes the edits.
- test-agent runs the tests.

Batch B21, in parallel with P5-3. This is the only Go change of the batch.

- [ ] **Step 1: Check the preconditions and the live topic list**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/reference && grep -n '"threads", "devices", "llm"' internal/wasbas/reference/reference_test.go && grep -n 'ID:       "llm",' internal/wasbas/reference/topics_lang.go
```

Expected:
- `git status` prints nothing;
- one hit at `reference_test.go:187`;
- one hit at `topics_lang.go:368`.

If `git status` shows a foreign change in `reference_test.go` near lines 186-188, or in `topics_lang.go` next to the llm topic, stop and report. A foreign edit on the same line cannot be split from this one (D12).

- [ ] **Step 2: Run the impact checks**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "TestTopics" --direction upstream --repo . && node .gitnexus/run.cjs impact "langTopics" --direction upstream --repo .
```

Expected: report each `risk` line verbatim. `TestTopics` is a test with no callers, so expect LOW. `langTopics` feeds `topics` (`topics_lang.go:441`), so expect LOW or MEDIUM.
- HIGH or CRITICAL stops the task and goes to the coordinator.
- UNKNOWN: confirm with `git grep -n "TestTopics\|langTopics" -- internal/wasbas`. Expected hits: the test definition, the variable, and its use in `var topics`.

- [ ] **Step 3: Write the test change first**

Edit: `internal/wasbas/reference/reference_test.go`

Old:
```go
"exceptions", "threads", "devices", "llm", "ai",
```

New:
```go
"exceptions", "threads", "devices", "particles", "llm", "ai",
```

- [ ] **Step 4: Run it and see it fail**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/reference/... -run '(?i)TestTopics$' -count=1
```

Expected: `FAIL` with `40 topics, want 41`. With a different live count, the message reads `N topics, want N+1`.

- [ ] **Step 5: Add the topic**

The Old text below starts at the field name; the tabs before it stay in place. In the New text, every line after the first starts with real tab characters, as in the `devices` topic:
- two tabs for the fields;
- three tabs for the continued lines of `Body`;
- one tab for `},` and `{`.

The lines of the `Example` raw string start at column 0.

Edit: `internal/wasbas/reference/topics_lang.go`

Old:
```go
ID:       "llm",
```

New:
```go
ID:       "particles",
		Title:    "2D particles",
		Keywords: []string{"CreateParticles", "FreeParticles", "ParticlePreset", "ParticleRate", "ParticleMotion", "ParticleShape", "ParticleLook", "ParticleFade", "ParticleBlend", "ParticleSpin", "ParticleDrag", "ParticleFrames", "ParticleCollide", "ParticleOnDeath", "ParticleOnHit", "ParticlePosition", "ParticleBurst", "ParticleBurstAt", "UpdateParticles", "DrawParticles", "ParticleCount", "ParticleWind", "ParticleAttractor", "ParticleGround", "ParticleWall", "MoveParticleZone", "ParticleZoneForce", "FreeParticleZone"},
		Body: "CreateParticles(max, image) creates an emitter of up to max particles (1 to 20,000) and returns its handle. image is 0 for a soft dot, -1 for a streak or an image handle. ParticlePreset(name, x, y, scale) gives a ready emitter: fire, smoke, explosion, sparks, embers, rain, snow or magic.\n" +
			"ParticleRate, ParticleMotion (speed, direction with 270 up, spread, gravity), ParticleShape, ParticleLook, ParticleFade, ParticleBlend (0 normal, 1 add, 2 multiply), ParticleSpin, ParticleDrag and ParticleFrames set up an emitter. ParticlePosition moves it. ParticleBurst and ParticleBurstAt release particles at once.\n" +
			"Call UpdateParticles once per frame, then DrawParticles where the layer belongs. Without dt UpdateParticles uses DeltaTime, and dt is capped at 0.1. ParticleCount counts live particles.\n" +
			"ParticleWind, ParticleAttractor, ParticleGround and ParticleWall return zone handles for MoveParticleZone, ParticleZoneForce and FreeParticleZone, and are shared by all emitters. ParticleCollide picks none, bounce, stick or die. ParticleOnDeath and ParticleOnHit make another emitter burst. Errors 5 and 7 report your line, and runs give the same counts everywhere.",
		Example: `' A fountain of sparks: create an emitter, set it up, then update and draw it each frame.
Screen 320, 180
Dim fountain As Integer = CreateParticles(400)
ParticlePosition fountain, 160, 170, True
ParticleRate fountain, 80, 4
ParticleMotion fountain, 180, 270, 20, 0, 240
ParticleLook fountain, RGB(255, 240, 160), RGB(255, 60, 0), 6, 1
Dim floor As Integer = ParticleGround(172)
ParticleCollide fountain, "bounce", 0.5
Dim frame As Integer
For frame = 1 To 30
    UpdateParticles 0.0625
    Cls RGB(8, 10, 24)
    DrawParticles
    Flip
Next
Print "live sparks: " & ParticleCount(fountain)
FreeParticleZone floor
`,
	},
	{
		ID:       "llm",
```

Facts for the reviewer:
- The body must stay below the limit of 1,200 characters (`reference_test.go:199`). The length is not assumed here; Step 5b counts it. The `maxCount` fallback of P4-1 Step 2 would add 10.
- The body contains no CR, no tab, and neither of the words "trim" or "?". The latter keeps the ranking cases of `search_test.go:24-33` unchanged, since a body match ranks 3 (`search.go:100-104`).
- The example prints `live sparks: 150`. The rate is 80 per second, and 80 × 0.0625 = 5 particles per update, so 30 updates give 150. The oldest particle is younger than 1.875 seconds, which is less than its life of 4, and a bouncing particle never dies.

- [ ] **Step 5b: Count the runes of the topic body, before the tests and the commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node -e 'const s=require("fs").readFileSync("internal/wasbas/reference/topics_lang.go","utf8");const a=s.search(/ID:\s+"particles"/);const seg=s.slice(s.indexOf("Body:",a),s.indexOf("Example:",a));let t="";for(const m of seg.matchAll(/"((?:[^"\\]|\\.)*)"/g))t+=JSON.parse("\""+m[1]+"\"");console.log("body runes: "+[...t].length)'
```

Expected: `body runes: N` with N below 1200. The command joins the string literals of the `Body` field and counts the runes, as `utf8.RuneCountInString` does in `reference_test.go:199`. If N is 1200 or more, shorten the body text (for example the list of setup procedures in the second line) until N is below 1200, and run the command again. Do not run Step 6 or commit before N is below 1200.

- [ ] **Step 6: Check the format and run the tests**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -l internal/wasbas/reference/ && go test ./internal/wasbas/reference/... -count=1
```

Expected: `gofmt -l` prints nothing, then `ok  	aurago/internal/wasbas/reference`.

This covers `TestTopics`, `TestTopicExamplesRun/particles` and the search tests.
- If `gofmt -l` names `topics_lang.go`, run `gofmt -w internal/wasbas/reference/topics_lang.go` and confirm that `git diff -- internal/wasbas/reference/topics_lang.go` shows only the new topic.
- If `TestTopicExamplesRun/particles` reports `not in the formatter's style`, replace the example with the `f.Text` the test prints, but only if that text differs from the example in whitespace or case alone. Otherwise report.

The handbook build and `TestExamples` are not run here (CR-4).

- [ ] **Step 7: Check the changes**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: of this work's files, only `internal/wasbas/reference/topics_lang.go` (`langTopics`) and `internal/wasbas/reference/reference_test.go` (`TestTopics`) appear. If the result says `partial: true` or `truncated: true`, run it again.

- [ ] **Step 8: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "feat(wasbas): add the F1 topic for 2D particles" -- internal/wasbas/reference/topics_lang.go internal/wasbas/reference/reference_test.go
```

Expected: the commit, with two files in its stat. Exit 1 means retry after 10 s, up to six times.

---

### Task P4-4: `wasbas.md` and the AGENTS.md prelude line

**Files:**
- Modify: `documentation/wasbas.md` (foreign hunks expected; commit with `commit-hunks.mjs`)
- Modify: `internal/wasbas/AGENTS.md` (foreign hunks expected; commit with `commit-hunks.mjs`)
- Test: none, because neither file is a test or handbook input (CR-4). Step 5 runs grep checks instead.

Agents:
- docs-agent writes the texts.
- maker-agent commits.

Batch B22, after P4-3 and P5-1. No impact run, because only Markdown changes.

- [ ] **Step 1: Check the preconditions**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- documentation/wasbas.md internal/wasbas/AGENTS.md && git ls-files -v internal/wasbas/AGENTS.md && git log -1 --format=%s -- internal/wasbas/examples/volcano/meta.json
```

Expected:
- `git status` may list both files as `M`, because of the speech session.
- The `ls-files` line starts with `H`. A lowercase `h` means the file is flagged assume-unchanged. In that case run `git update-index --no-assume-unchanged internal/wasbas/AGENTS.md` now. Only the flag of this path is touched in the shared index, and nothing is staged there. After the commit, Step 7 sets the flag again with `git update-index --assume-unchanged internal/wasbas/AGENTS.md`.
- The log line shows a P5 commit, which proves that P5-1 has landed.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git diff -U0 -- documentation/wasbas.md internal/wasbas/AGENTS.md | grep -E '^(\+\+\+|@@)'
```

Expected: the foreign hunks, if there are any. For `documentation/wasbas.md`, compare them with these target lines:
- the command-log item "every `wb_gfx`, `wb_in` and `wb_snd` call is counted by its full name;" (today :310);
- the `**Prelude.**` bullet (:381);
- the `**Index and errors.**` bullet (:386);
- the `**Errors in the qb prelude.**` bullet (:465);
- the heading `### Browser language models (wb_ai.llm)` (:721) and the line before it.

For `internal/wasbas/AGENTS.md`, compare them with the `- Prelude files:` line (:49) and the last line before `## Child DOX Index` (:89-91).

If a foreign hunk touches one of these lines or the line next to one of them, stop and report. `commit-hunks.mjs` cannot split hunks that touch.

- [ ] **Step 2: Read the live values**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -n "IdxDrawParticle" internal/wasbas/host/registry_particles.go && ls documentation/wasbas-manual/en/ | grep particles
```

Expected:
- a line that sets `IdxDrawParticle` to `362`;
- `54-particles.md`.

If the index differs, replace `362` in the row of Step 3e with the live value. If the chapter file has another number, replace `54-particles.md` in Step 4b.

- [ ] **Step 3: Edit `documentation/wasbas.md`**

a) Command log:

Edit: `documentation/wasbas.md`

Old:
````markdown
  - every `wb_gfx`, `wb_in` and `wb_snd` call is counted by its full name;
````

New:
````markdown
  - every `wb_gfx`, `wb_in` and `wb_snd` call is counted by its full name. `wb_gfx.draw_particle` counts like the others: `DrawParticles` makes one call per particle it draws (a particle with alpha 0 or width 0 may be skipped), so a particle effect quickly fills the tail below with its unrounded arguments;
````

b) Prelude list:

Edit: `documentation/wasbas.md`

Old:
````markdown
`vec` (`Vec2`, `Vec3`), the QB modules, `sprites` (`Sprite2D`, `SpritePath`) and `g3d`.
````

New:
````markdown
`vec` (`Vec2`, `Vec3`), the QB modules, `sprites` (`Sprite2D`, `SpritePath`), `g3d`, `threads`, `media`, `ai`, `llm` and `particles` (the 28 procedures of the 2D particle engine, `CreateParticles` to `FreeParticleZone`).
````

c) The CallerLines rule, including the threads change of D5:

Edit: `documentation/wasbas.md`

Old:
````markdown
  - **Index and errors.** Prelude declarations never appear in the symbol index. A runtime error raised in prelude code reports the prelude statement (`@prelude/collections.bas`).
````

New:
````markdown
  - **Index and errors.** Prelude declarations never appear in the symbol index. A runtime error raised in prelude code reports the prelude statement (`@prelude/collections.bas`), except in the modules flagged `CallerLines`.
  - **CallerLines.** `prelude.Module.CallerLines` is set for `threads` and `particles`.
    - Every call from user code into such a module stores the statement id of the call in the global `$pre_ustmt`. Calls inside the module leave the global alone.
    - Inside the module, `stmtVal()` returns that global instead of the prelude statement. So every error raised there reports the user's calling statement, in `RuntimeError.Line` and `.File` and in the error report of a run. That covers `__Raise`, subscript and overflow checks, and the `Stmt` arguments of builtins and host rows such as `FrameCount` and `wb_gfx.draw_particle`.
    - Statement marks and debugger lines keep the prelude statements; only error values change. The global replaces the threads-only `$par_ustmt`.
    - For `threads` this changed on 2026-12-21. Before, only `__ParRaise -1` reported the caller; now every error raised inside the threads prelude does. Errors raised in a thread's own procedures keep their line in the user's code.
    - The conformance cases `exc_line_prelude`, `thread_*`, `parallel_*` and `particle_basics` cover the rule.
````

d) Cross note at the qb prelude:

Edit: `documentation/wasbas.md`

Old:
````markdown
that nobody handles reports the prelude statement. ON ERROR handlers see the user's line in ERL and RESUME.
````

New:
````markdown
that nobody handles reports the prelude statement. ON ERROR handlers see the user's line in ERL and RESUME. The qb modules are not flagged `CallerLines` (see Prelude, CallerLines), so this rule stays as it is.
````

e) The row section, inserted before the language-model section:

Edit: `documentation/wasbas.md`

Old:
````markdown
### Browser language models (wb_ai.llm)
````

New:
````markdown
### 2D particles (wb_gfx.draw_particle)

`prelude/particles.bas` is the 2D particle engine: emitters, zones, collision, sub-emitters and presets, written in BASIC. It is compiled on demand when a program names one of its 28 public procedures. The simulation is ordinary IR, so L1, L2 and exports run the same instructions.

The engine uses exact maths only: its own minstd random stream per emitter, polynomial sine, cosine and atan2, and `Sqr`. It never calls `Sin`, `Cos`, `Atn`, `Exp`, `Log` or `Rnd`, so `ParticleCount` and the command logs are bit-identical in Go and in V8.

The module is flagged `CallerLines`, so its errors 5 and 7 report the user's statement. The language side is covered by the handbook chapter 2D particles, the reference entries `CreateParticles` to `UpdateParticles` and the F1 topic `particles`. Design: `docs/superpowers/specs/2026-12-21-wasbas-particles2d-design.md`.

The engine draws through one host row. Only the prelude intrinsic `__PartDraw` reaches it; no public builtin binds it.

| Row | Function | Parameters and results | Meaning |
|---|---|---|---|
| 362 | `wb_gfx.draw_particle` | (image i32, x f64, y f64, angle f64, size f64, frame i32, rgb i32, alpha f64, blend i32) → i32 | Draws one particle and returns 0, or 5 for a bad image, frame or blend. Image 0 is the built-in soft dot, -1 the built-in streak (frame 0 only), any other value a live image. `size` is the drawn width; the height follows the frame's aspect, and the streak is size/8 high, at least 1 px. `rgb` keeps its low 24 bits and tints the image. `alpha` is clamped to 0–1 and multiplied by `SetAlpha`. `blend` 0–2 applies to this draw only; the program's `SetBlend` and `SetAlpha` stay as they were. The camera applies as for `DrawSprite`. |

**Implementation.**
- The row is ErrCode, Phase 7, `JSFile: "gfx2d.js"`, and its index is `IdxDrawParticle` in `internal/wasbas/host/registry_particles.go`.
- The Go model `Media.DrawParticle` (`host/media.go`) checks the same three things and opens the screen, and `interp/media.go` gives the row its own branch in `mediaCall`.
- In `gfx2d.js` the headless `def` only validates. WebGL2 batches runs of the same texture and blend. Canvas2D tints through a cache of tinted frames and restores the program's style before the next ordinary draw.

**Limits.**
- 256 live emitters, a total capacity of 100,000 particles (the sum of `max`), 64 zones, 4096 sub-emitter events per update, bursts of up to 20,000 particles and sub-emitter counts of up to 1000.
- `dt` is capped at 0.1 s, without sub-stepping.
- Going over the emitter, capacity or zone limit is error 7. Bad handles, ranges, strings, images or frames are error 5.

**Tests.**
- the conformance cases `particle_basics`, `particle_world` and `particle_presets`;
- the headless Node check in `scripts/wasbas/test-media-unit.mjs`;
- `TestWasBasGfxDevicesBrowser` on both devices;
- the gallery demo `volcano` with its golden.

### Browser language models (wb_ai.llm)
````

- [ ] **Step 4: Edit `internal/wasbas/AGENTS.md`**

a) The prelude line:

Edit: `internal/wasbas/AGENTS.md`

Old:
````markdown
`exceptions`, `collections`, `vec`, `qb`, `qbscreen`, `qbsound`, `sprites`, `g3d`, `threads`, `media` and `ai`. A module is included only when a user module names one of its public names. Module `ai` holds the AI procedures of the language.
````

New:
````markdown
`exceptions`, `collections`, `vec`, `qb`, `qbscreen`, `qbsound`, `sprites`, `g3d`, `threads`, `media`, `ai`, `llm` and `particles`. A module is included only when a user module names one of its public names. Module `ai` holds the AI procedures of the language. `threads` and `particles` set `CallerLines`: an error raised inside them reports the user's calling statement (`$pre_ustmt`), and the other modules report the prelude statement.
````

b) The particles line, inserted before the child index:

Edit: `internal/wasbas/AGENTS.md`

Old:
````markdown
Check `TestCoverage` against the reference entries and the F1 topic `devices`, and rebuild the handbook with `npm run build:wasbas-manual`.
````

New:
````markdown
Check `TestCoverage` against the reference entries and the F1 topic `devices`, and rebuild the handbook with `npm run build:wasbas-manual`.
- 2D particles: `prelude/particles.bas` (module `particles`, flagged `CallerLines`, 28 public procedures) draws only through the intrinsic `__PartDraw` and the append-only row `wb_gfx.draw_particle`. That row is `IdxDrawParticle` in `host/registry_particles.go`, with `Media.DrawParticle`, the `mediaCall` branch in `interp/media.go` and the `particle` method of both devices in `gfx2d.js` and `gfx-webgl.js`. The engine uses exact maths only, so counts and command logs agree in Go and Node: no `Sin`, `Cos`, `Tan`, `Atn`, `Exp`, `Log`, `Rnd`, `Randomize`, `Timer` or `^`. Check the conformance cases `particle_basics`, `particle_world` and `particle_presets`, the gallery demo `volcano`, the F1 topic `particles` and the handbook chapter `54-particles.md`. Design: `../../docs/superpowers/specs/2026-12-21-wasbas-particles2d-design.md`.
````

- [ ] **Step 5: Check the texts**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -c "draw_particle" documentation/wasbas.md && grep -c "CallerLines" documentation/wasbas.md internal/wasbas/AGENTS.md
```

Expected:
- `4`, from the command-log note, the CallerLines bullet, the heading and the table row;
- `documentation/wasbas.md:4`, from Index and errors, the CallerLines bullet, the qb note and the section paragraph (`grep -c` counts lines, one for each of these);
- `internal/wasbas/AGENTS.md:2`.

Small differences are acceptable if every edit of Steps 3 and 4 is present. Report the numbers.

- [ ] **Step 6: Check the changes**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: `documentation/wasbas.md` and `internal/wasbas/AGENTS.md` among the changed files; other sessions' files may appear too. If the result says `partial: true` or `truncated: true`, run it again.

- [ ] **Step 7: Commit only this task's hunks**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node C:/disposable/wasbas/commit-hunks.mjs -m "docs(wasbas): document the 2D particle engine, its row and the CallerLines rule" --match "particle|CallerLines" --partial documentation/wasbas.md internal/wasbas/AGENTS.md
```

Expected:
- `commit-hunks: documentation/wasbas.md: 5 of N hunks`;
- `commit-hunks: internal/wasbas/AGENTS.md: 2 of M hunks`;
- then the commit.

Exit 1 means retry after 10 s, up to six times. Exit 3 means a file has no matching hunk: check the regex against the edits.

If Step 1 cleared the assume-unchanged flag, set it again now, after the commit. This closes Step 1:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git update-index --assume-unchanged internal/wasbas/AGENTS.md && git ls-files -v internal/wasbas/AGENTS.md
```

Expected: the line starts with `h` again. Only the flag of this one path is touched in the shared index; nothing is staged there.

---

### Task P4-5: Handbook build (`--no-pdf`, then the PDF once) and commit of `ui/wasbas-manual/**`

**Files:**
- Generate: `ui/wasbas-manual/**`, which includes `chapters/*.html`, `examples.json`, `index.json`, `img/ex-*.png`, `wasbas-handbook.pdf` and `build.json`.
- Test: `internal/wasbas/manual/...` (`TestExamples`, `TestFresh`, `TestCoverage`, and the manualdata tests).

Agents:
- maker-agent runs the Generate steps.
- reader-agent reviews the pictures.
- test-agent runs the tests.

Batch B25. This task runs last, after P5-6, or after P5-5 when P5-6 is skipped (D16). The final exit check of Part 0 follows it.

- [ ] **Step 1: Check the preconditions and record the state**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --porcelain --untracked-files=all -- ui/wasbas-manual documentation/wasbas-manual scripts/wasbas-manual ui/css/wasbas-manual-content.css internal/wasbas/reference internal/wasbas/builtins internal/wasbas/diag && git status --porcelain --untracked-files=all > C:/disposable/wasbas/particles2d/p4-5-status-before.txt && wc -l < C:/disposable/wasbas/particles2d/p4-5-status-before.txt
```

Expected: the first command prints nothing; then a line count.

The first command lists every input of the handbook hash (`internal/wasbas/manual/run.go:280-343`) plus the generated set. If it prints anything, stop and report to the coordinator. Otherwise either of two things goes wrong:
- foreign uncommitted content would enter the committed `build.json`, and `TestFresh` would be red after the commit;
- foreign generated output would be mixed into this commit.

For example, the speech session's edits to `28-sound.md` must be committed first.

- [ ] **Step 2: Remove cached particle screenshots**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node -e "const d=require('./ui/wasbas-manual/examples.json');const fs=require('fs');let n=0;for(const e of d.examples){const t=e.files.map(f=>f.text).join('');if(e.image&&/CreateParticles|ParticlePreset/.test(t)&&fs.existsSync('ui/wasbas-manual/'+e.image)){fs.unlinkSync('ui/wasbas-manual/'+e.image);n++}}console.log('removed '+n+' cached particle screenshots')"
```

Expected: `removed 0 cached particle screenshots`. A higher number means another session built the handbook after P4-1, so those pictures show an older engine. They are rendered again in Step 3 (D16; `scripts/wasbas-manual/screenshots.mjs` keeps an existing file and does not render it again).

- [ ] **Step 3: Generate the handbook with screenshots (`--no-pdf`)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && npm run build:wasbas-manual -- --no-pdf
```

Expected: exit status 0 and no problem lines. The log shows:
- `screenshots: N rendered, M kept`, with N at least 26;
- the stale-PDF note;
- `wrote ui/wasbas-manual (...)`.

Review checklist:
- Only paths under `ui/wasbas-manual/` are new or changed, compared with Step 1.
- No existing screenshot changed: `git status --porcelain -- ui/wasbas-manual/img | grep '^ M'` prints nothing.

- [ ] **Step 4: Review the particle pictures**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node -e "const d=require('./ui/wasbas-manual/examples.json');for(const e of d.examples){const t=e.files.map(f=>f.text).join('');if(e.image&&/CreateParticles|ParticlePreset/.test(t))console.log('ui/wasbas-manual/'+e.image+'  '+e.source+':'+e.line+'  '+e.title)}"
```

Expected: 26 lines, 10 from `en/54-particles.md` and 16 from `en/ref/*.md`.

reader-agent opens every listed PNG and checks it:
- The effect described in the text or title is visible. The P4-1 Step 8 and P4-2 Step 14 lists say what each picture should show.
- No picture is black or empty, and no particles are piled up at the top left corner.
- Additive emitters glow, and normal emitters (smoke, splash, confetti, falling shapes) look solid.
- Labels are readable and nothing important is cut off at the edge.

The executor looks at the pictures once. If a picture looks wrong, the executor REPORTS it to the coordinator in its task report. There is no fix and no re-render loop, and no Markdown file changes in this task.

- [ ] **Step 5: Generate the full handbook with the PDF**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && npm run build:wasbas-manual
```

Expected: exit status 0. The log shows `screenshots: 0 rendered, M kept`, then `pdf: P pages, B bytes`, then `wrote ui/wasbas-manual (...)`.

Review checklist:
- `ui/wasbas-manual/wasbas-handbook.pdf` and `build.json` changed.
- No path outside `ui/wasbas-manual/` changed.

- [ ] **Step 6: Check that the output is deterministic**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && npm run build:wasbas-manual -- --check
```

Expected: `wasbas-manual: up to date` and exit status 0. Every text output builds again byte for byte, and the PDF input hash, the screenshots and `build.json` agree (`scripts/wasbas-manual/build.mjs:273-292`).

- [ ] **Step 7: Run the manual tests**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/manual/... -count=1
```

Expected:
- `ok  	aurago/internal/wasbas/manual`;
- `ok  	aurago/internal/wasbas/manual/manualdata`.

These include `TestExamples`, `TestFresh` and `TestCoverage`. `TestFresh` is green again for the first time since the P4-1 commit.

- [ ] **Step 8: Check that no foreign path changed**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --porcelain --untracked-files=all | diff C:/disposable/wasbas/particles2d/p4-5-status-before.txt - | grep -E '^[<>]' | grep -v ' ui/wasbas-manual/'
```

Expected: no output.
- Lines from other sessions that changed files in the meantime are fine; report them.
- Anything else means stop and report.

- [ ] **Step 9: Check the changes**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: of this work, only generated files under `ui/wasbas-manual/` appear. If the result says `partial: true` or `truncated: true`, run it again.

- [ ] **Step 10: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "docs(wasbas): rebuild the handbook with the 2D particles chapter and entries" -- $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```

Expected: the commit. Its stat lists `ui/wasbas-manual/chapters/54-particles.html`, the changed reference chapters, `examples.json`, `index.json`, the 26 new `img/ex-*.png`, `wasbas-handbook.pdf` and `build.json`, among others. Exit 1 means retry after 10 s, up to six times.

- [ ] **Step 11: Run the final exit check of Part 0 (B25)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/prelude/... ./internal/wasbas/host/... ./internal/wasbas/interp/... ./internal/wasbas/lower/... ./internal/wasbas/sema/... ./internal/wasbas/conformance/... ./internal/wasbas/examples/... ./internal/wasbas/reference/... ./internal/wasbas/manual/... -count=1
```

Expected: every package is `ok`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && npm run test:wasbas
```

Expected: the Node conformance run and the demo replays pass, including `volcano`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '(?i)TestWasBasGfxDevicesBrowser' -count=1 -timeout 15m
```

Expected: `ok  	aurago/internal/server`, with both devices passing.

If a test fails in a file this work did not touch, wait 60 s and re-run once, then report.
