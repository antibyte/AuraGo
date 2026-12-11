# WasBas P6 — Part G: Handbook chapters, reference entries, appendices, docs page and spec record

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Document P6 3D, physics and positional sound in the WasBas Handbook, the docs page and the spec. The part delivers:
- **G1:** the new Part V "3D worlds" with chapters 41–44. Reference becomes Part VI. Chapter 1 and one line of Appendix A follow the new numbering.
- **G2a:** reference entries A–C (with class `Camera3D`), WB2501 and WB6006 in Appendix A, runtime error 73 in Appendix B.
- **G2b:** reference entries E (with class `Entity` and one heading per member).
- **G3a:** reference entries F, H (new `ref/h.md`), L, M (with classes `Light`, `Material`, `Mesh`).
- **G3b:** reference entries P, R, S, T, V, W (with class `Texture`).
- **G4:** `documentation/wasbas.md` (P6 section and vendor command), the P6-18 spec record, glossary terms, `manual.json` set to `"language": "WasBas P6"` and `"coverage": "complete"`, and the full build with the PDF.

**Architecture:**
- **Sources.** English Markdown under `documentation/wasbas-manual/en/`. The handbook has no other locale: `manual.json` lists chapter paths, and the build reads `en/<path>.md` only. Part G writes English only.
- **Build.** `npm run build:wasbas-manual` (`scripts/wasbas-manual/build.mjs`) renders `ui/wasbas-manual/**`. G1–G3b use `--html-only`, which keeps the old PDF and screenshots. G4 runs the full build.
- **Checks.** No new test. Every task runs the three existing Go tests of `internal/wasbas/manual`:
  - `TestExamples` runs every example in the interpreter. `run` must end normally and match its `output` block. `runtime-error=N` must stop with N. `error=WBnnnn` must report the code. `no-run` must compile.
  - `TestFresh` compares the source hash with `ui/wasbas-manual/build.json`.
  - `TestCoverage` logs the missing names while coverage is `partial`, and fails on any missing name once G4 sets `complete`.
- **Examples (P6-19).** 3D examples use `run` (they print values the model keeps), `runtime-error`, `error` and `no-run`. No `graphics` example, so no screenshot. Examples that load a model, a texture or a sound file are `no-run`, because the handbook has no asset files. Computed doubles are printed through `CLng`, so float noise never reaches an `output` block.
- **Model.** The interpreter keeps transforms, handles, parents and every check (Part 0 §6). It returns 0 for picks and projections, never simulates physics, and gives `CollisionA/B/Speed` error 9. Every `output` block in this plan was derived from `internal/wasbas/host/g3d.go`, `g3dphys.go` and the conformance goldens `internal/wasbas/testdata/conformance/g3d_*.out` of the dry worktree.
- **Cross references.** `[[Name]]` targets of G2–G3 entries are pending until their task. While coverage is `partial`, the build only logs `pending link …`. G4's `complete` turns any unresolved link into a build error, so G4 proves that every link of G1–G3 resolves.

**Tech Stack:**
- The handbook Markdown dialect of `scripts/wasbas-manual/markdown.mjs`: front matter, `{{signatures}}`, `{{diagnostic}}`, `{{runtime}}`, `{{names}}`, `[[target|text]]`, callouts, `basic`/`output`/`syntax` fences.
- Node ≥ 22 for the build; Go for the checks (`GOCACHE=D:/gocache GOTMPDIR=D:/gotmp`).
- The PDF stage of the existing build (G4 only).

**Tasks and batches** (Part 0 §15; split by CR-G2):
- **G1:** batch 9 ★, with F1 and F2. Needs B3, B4 and B6 committed.
- **G2a, then G2b:** batch 10, with F3.
- **G3a, then G3b:** batch 11, with F4.
- **G4:** batch 13. It closes P6 and runs after all demos are signed off.
- Shared order for `manual.json` and `ui/wasbas-manual/**` (Part 0 §3): B3 → B4 → G1 → G2a → G2b → G3a → G3b → G4.

**Files:**
- Create `documentation/wasbas-manual/en/41-3d-scenes.md`, `42-3d-look.md`, `43-physics.md`, `44-3d-sound.md` (G1).
- Modify `documentation/wasbas-manual/manual.json` (G1 the part, G3a `ref/h`, G4 language and coverage).
- Modify `documentation/wasbas-manual/en/01-welcome.md` (G1).
- Modify `documentation/wasbas-manual/en/appendix/a-compile-errors.md` (G1 one line; G2a WB2501, WB6006 and the code-range table).
- Modify `documentation/wasbas-manual/en/appendix/b-runtime-errors.md` (G2a: 73).
- Modify `documentation/wasbas-manual/en/ref/a.md`, `b.md`, `c.md` (G2a); `e.md` (G2b); `f.md`, `l.md`, `m.md` (G3a); `p.md`, `r.md`, `s.md`, `t.md`, `v.md`, `w.md` (G3b).
- Create `documentation/wasbas-manual/en/ref/h.md` (G3a).
- Modify `documentation/wasbas-manual/en/appendix/f-glossary.md` (G4).
- Modify `scripts/wasbas-manual/build.mjs` and `ui/css/wasbas-manual-content.css` (G1, CR-G1).
- Modify `documentation/wasbas.md` and `docs/superpowers/specs/2026-12-04-wasbas-design.md` (G4).
- Regenerate `ui/wasbas-manual/**` (every task; G4 with the PDF).

---

## Part 0 change requests

**CR-G1: The build accepts the part id `3d`, and the content CSS gives it a colour.**
- *Change:* G1 edits two files that §3 does not list for Part G:
  - `scripts/wasbas-manual/build.mjs:28`: `PART_IDS` gains `'3d'` after `'advanced'`.
  - `ui/css/wasbas-manual-content.css:61-67`: one rule `:where(.wbm-chapter, .wbm-tint)[data-part="3d"] { --wbm-part: #0e7490; }` after the `advanced` rule.
- *Evidence:*
  - `validateManual` (`build.mjs:80-84`) rejects every part id outside `PART_IDS` with "unknown part id". P6-19 names the part id `3d`.
  - `render-html.mjs:235` writes `data-part="<id>"` on each chapter, and `wasbas-manual-view.js:103` on each sidebar group. The CSS tints both by that attribute. Without a rule, the new part has no part colour.
  - `print-html.mjs:31` (`/^[a-z0-9][a-z0-9-]*$/`) already accepts `3d`. No test pins the part list (`git grep` over `*_test.go` and `scripts/wasbas-manual/markdown.test.mjs`).
- *Reason:* The part must build and look like the others. Both files are in the handbook source hash, so `TestFresh` covers the change. Colour `#0E7490` (cyan 700) has about 5.4:1 contrast on white, close to the other part colours.

**CR-G2: G2 and G3 are split into G2a/G2b and G3a/G3b.**
- *Change:* G2a (A–C, `Camera3D`, Appendices A and B) and G2b (E, `Entity`) both run in batch 10. G3a (F, H, L, M, `Light`, `Material`, `Mesh`) and G3b (P–W, `Texture`) both run in batch 11. Each task rebuilds with `--html-only` and commits on its own.
- *Evidence:* Part G documents 101 builtins and 6 classes with 73 member headings. `Entity` alone has 39 members. One task per letter range would not fit one plan reply.
- *Reason:* Smaller commits. The §15 batches stay the same.

**Coordinator notes:**
- **FindChild wording in Part B files.** The runtime follows the settled decision "never 0". Real mode makes an empty child (`gfx3d.js:402-420`), and the model memoises a placeholder (`host/g3d.go:388-401`). Three texts still say "or 0":
  - `internal/wasbas/builtins/g3d.go:116-117` (DocEN "…, or 0.", DocDE "…, sonst 0.");
  - `internal/wasbas/host/registry.go:169` (`Doc: "…, else 0 …"`);
  - `internal/wasbas/prelude/g3d.bas:119`, the dead branch `If c = 0 Then Return Nothing` of `Entity.Child`.

  The IDE hover shows the builtin doc. Part G does not own these files. Please have Part B's owner change the doc to "Returns the handle of the named node below an entity, or of an empty child when no node has that name; never 0." / "Gibt das Handle des benannten Knotens unterhalb einer Entity zurück, sonst ein leeres Kind; nie 0." The handbook already states "never 0" and "never `Nothing`". Nothing here blocks Part G.
- **Chapter ids.** `camera` (chapter 27, the webcam) and `sound` (chapter 28) are taken. The new ids are `3d-scenes`, `3d-look`, `physics` and `3d-sound`.
- **Chapter 1 and Appendix A.** These lines name "five parts" or "Part V" as the reference: `01-welcome.md:22`, `:43-44`, `:48`, `:59`, `:157`, `:197`, `:204`, `:211-212`, and `appendix/a-compile-errors.md:1277`. G1 updates them, inside Part G's own folder.
- **Glossary.** Chapter 1 says Appendix F explains every term the book introduces in italics. Chapters 41–44 introduce these terms in italics: 3D world, entity, pitch, yaw, roll, field of view, material, texture, bloom, particle, point cloud, body, contact, picking, positional voice, listener. §12 does not list Appendix F, so G4 adds the missing terms. This is inside Part G's folder.

---

### Task G1: Part V "3D worlds" with chapters 41–44

**Batch:** 9 ★ (with F1 and F2).

**Files:**
- Create: `documentation/wasbas-manual/en/41-3d-scenes.md`, `documentation/wasbas-manual/en/42-3d-look.md`, `documentation/wasbas-manual/en/43-physics.md`, `documentation/wasbas-manual/en/44-3d-sound.md`
- Modify: `documentation/wasbas-manual/manual.json`, `documentation/wasbas-manual/en/01-welcome.md`, `documentation/wasbas-manual/en/appendix/a-compile-errors.md`, `scripts/wasbas-manual/build.mjs`, `ui/css/wasbas-manual-content.css`
- Generate: `ui/wasbas-manual/**` (`--html-only`)
- Test: `internal/wasbas/manual` (`TestExamples`, `TestFresh`, `TestCoverage`)

**Minimal tests** (§13 G1): the three existing tests. `TestExamples` runs each new example: 31 `run`, 12 `runtime-error`, 6 `error` and 8 `no-run` (57 in all).

**Breaks and fixes:** none expected.
- If an `output` block differs, first check the value against Part 0 §6 and `host/g3d.go`. If the model is right, fix the block. Never change runtime code in this part. Report a model bug instead.
- Links to entries of G2–G3 are logged as `pending link`. That is expected.

- [ ] **Step 1: Precondition**

```bash
git status --short -- documentation/wasbas-manual ui/wasbas-manual scripts/wasbas-manual ui/css/wasbas-manual-content.css
```
Expected: no output. B3 and B4 have committed their handbook changes. If a path is dirty, stop and report: another session owns it.

- [ ] **Step 2: Impact check for the edited symbol**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "validateManual" --direction upstream --repo .
```
Expected: one caller in `scripts/wasbas-manual/build.mjs` (the build's main path), LOW, or UNKNOWN for a script. On HIGH or CRITICAL, stop and report. On UNKNOWN or no match, confirm with:

```bash
git grep -n "PART_IDS\|validateManual" -- scripts/wasbas-manual
```
Expected: the `PART_IDS` definition (line 28), its two uses in `validateManual` (about lines 82-83), the definition of `validateManual` and one call. Nothing outside `build.mjs`. The CSS rule is not a code symbol.

- [ ] **Step 3: Accept the part id in the build**

Edit: `scripts/wasbas-manual/build.mjs`

Old:
```js
const PART_IDS = ['start', 'language', 'media', 'advanced', 'reference', 'appendix'];
```
New:
```js
const PART_IDS = ['start', 'language', 'media', 'advanced', '3d', 'reference', 'appendix'];
```

- [ ] **Step 4: Give the part its colour**

Edit: `ui/css/wasbas-manual-content.css`

Old:
```css
:where(.wbm-chapter, .wbm-tint)[data-part="advanced"] { --wbm-part: #6d4fc4; }
```
New:
```css
:where(.wbm-chapter, .wbm-tint)[data-part="advanced"] { --wbm-part: #6d4fc4; }
:where(.wbm-chapter, .wbm-tint)[data-part="3d"] { --wbm-part: #0e7490; }
```

- [ ] **Step 5: Add the part to `manual.json`**

Edit: `documentation/wasbas-manual/manual.json`

Old:
```json
    {"id": "reference", "numeral": "V",
```
New:
```json
    {"id": "3d", "numeral": "V", "title": "3D worlds", "color": "#0E7490", "chapters": ["41-3d-scenes", "42-3d-look", "43-physics", "44-3d-sound"]},
    {"id": "reference", "numeral": "VI",
```
Leave the rest of the reference line unchanged, including the en dash in `"Reference A–Z"`.

- [ ] **Step 6: Renumber the parts in Chapter 1 and Appendix A**

Edit: `documentation/wasbas-manual/en/01-welcome.md`

Old:
```text
  lambdas, collections and exceptions. A library adds graphics, sound and input from the keyboard, the mouse and
  gamepads.
```
New:
```text
  lambdas, collections and exceptions. A library adds 2D and 3D graphics, physics, sound and input from the
  keyboard, the mouse and gamepads.
```

Old:
```text
  (Part V) to look up any keyword, builtin, class or error.
```
New:
```text
  (Part VI) to look up any keyword, builtin, class or error.
```

Old:
```text
The book has five parts and a set of appendices.
```
New:
```text
The book has six parts and a set of appendices.
```

Old:
```text
- **Part V, Reference A–Z.** One entry
```
New:
```text
- **Part V, 3D worlds** (chapters 41 to 44). Cameras, lights and shapes, the look of a 3D world, physics and picking,
  and sounds that come from a place in the world.
- **Part VI, Reference A–Z.** One entry
```

Old:
```text
keywords, builtins and classes link to their entry in Part V.
```
New:
```text
keywords, builtins and classes link to their entry in Part VI.
```

Old:
```text
- The book has five parts and the appendices.
```
New:
```text
- The book has six parts and the appendices.
```

Old:
```text
1. Name the five parts of the book, in the order in which they appear.
```
New:
```text
1. Name the six parts of the book, in the order in which they appear.
```

Old:
```text
1. Part I, Getting started. Part II, The language. Part III, Graphics, sound and input. Part IV, Advanced. Part V,
   Reference A–Z. The appendices come after Part V.
```
New:
```text
1. Part I, Getting started. Part II, The language. Part III, Graphics, sound and input. Part IV, Advanced. Part V,
   3D worlds. Part VI, Reference A–Z. The appendices come after Part VI.
```

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`

Old:
```text
The arguments of a builtin are described in its entry in Part V.
```
New:
```text
The arguments of a builtin are described in its entry in Part VI.
```

- [ ] **Step 7: Write Chapter 41**

File: `documentation/wasbas-manual/en/41-3d-scenes.md` (the outer fence has four backticks; write only the text between them)

````markdown
---
id: 3d-scenes
title: 3D scenes
summary: Build a 3D world from a camera, lights and shapes, move, turn and group its entities, and draw it under the 2D picture.
---

The chapters before this one draw on a flat screen. This chapter adds depth. A *3D world* holds shapes at places in
space, lights that shine on them and a camera that looks at them. Each `RenderWorld` draws what the camera sees, with
light, shade and perspective. The program then draws its 2D picture on top and calls `Flip`, as in the game loops of
Part III.

Everything in a 3D world is an *entity*: a camera, a light, a cube, a loaded model, or an invisible point that holds
other entities. This chapter makes entities, moves and turns them, joins them into groups and draws the world. Chapter
[[3d-look]] gives them colours, textures, a sky and shadows. Chapter [[physics]] lets them fall and collide, and chapter
[[3d-sound]] lets them make sounds.

## Where 3D runs

The WasBas IDE runs 3D programs in the browser and draws them with WebGL2, the 3D interface of the browser. Without
WebGL2, the first 3D command stops the program with runtime error 73, [[rt73|Advanced feature unavailable]]. The message
then ends with `3D graphics need WebGL2`.

WasBas can also run a program outside the IDE:

- The interpreter, which checks every example of this handbook, and the Node runtime in its model mode keep a model of
  the world. They keep the handle, place, turn, size and parent of every entity, and they check every call. They draw
  nothing. They do not pick, load model files, play animations, move particles or simulate physics.
- The Node runtime in its real mode loads models, picks and simulates physics as the browser does. It has no screen and
  no speaker.

So the examples in this chapter print places and angles. In the IDE, the same programs also draw. A program that only
makes sense on the screen is shown without a run.

## A first scene

A 3D program needs a camera, a light and something to look at. The next program makes all three. It turns the cube a
little in every frame:

```basic no-run title="A turning cube"
' A camera, a light and a cube; each frame turns the cube and draws the world
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 1.5, 4
LookAt cam, 0, 0, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -45, 30, 0
Dim cube As Integer = CreateCube()
EntityColor cube, RGB(230, 120, 40)
Do
    TurnEntity cube, 0, 60 * DeltaTime(), 0
    RenderWorld
    Flip
Loop
```

`CreateCamera` makes the camera, `CreateLight` the light, and `CreateCube` a cube of 1 metre on each side.
`PositionEntity` puts the camera 1.5 metres up and 4 metres back. `LookAt` turns it towards the middle of the world. The
light is turned so that it shines down at 45 degrees. In the loop, `TurnEntity` turns the cube by 60 degrees per second,
because [[DeltaTime]] is the length of one frame in seconds. `RenderWorld` draws the world, and `Flip` shows the frame.

## Entities and handles

Every command that makes an entity returns its handle. A handle is an `Integer` that names the entity, as `CreateImage`
returns one for an image. The first entity of a run gets handle 1, the next one 2, and so on. Cameras, lights, shapes and
all other entities share this counter. A handle is never given out again in the same run, even after [[FreeEntity]] has
freed its entity. 0 is never a handle. Where a command takes an entity, 0 means "none" or "the scene", as the entry of
the command says.

```basic title="Handles count up from 1"
' Every entity takes the next handle; a freed handle is never given out again
Dim cam As Integer = CreateCamera()
Dim lamp As Integer = CreateLight("point")
Dim box As Integer = CreateCube()
Print "camera " & cam & ", light " & lamp & ", cube " & box
FreeEntity box
Dim ball As Integer = CreateSphere()
Print "sphere " & ball
```
```output
camera 1, light 2, cube 3
sphere 4
```

A handle that names no live entity, or an entity of the wrong kind, stops the program with runtime error 5,
[[rt5|Illegal function call]]. A run holds at most 50,000 live entities. One more raises runtime error 7.

| Kind | Made by | What it is |
|---|---|---|
| pivot | [[CreatePivot]] | an invisible point that holds other entities |
| mesh | [[CreateCube]], [[CreateSphere]], [[CreateCylinder]], [[CreateCone]], [[CreatePlane]], [[CreateTorus]] | a ready-made shape |
| built mesh | [[CreateMesh]] | a shape that you build from corners and triangles |
| model | [[LoadMesh]] | a model file from the assets folder, see [[3d-look]] |
| child | [[FindChild]] | a named part of a model |
| camera | [[CreateCamera]] | the eye that the world is drawn from |
| light | [[CreateLight]] | a light source |
| emitter, points | [[CreateEmitter]], [[CreatePoints]] | particles and point clouds, see [[3d-look]] |

## Units, axes and angles

Distances are in metres, and angles are in degrees. The X axis points to the right, the Y axis points up, and the Z axis
points out of the screen, towards you. A new entity stands at (0, 0, 0) and faces into the screen.

Forward is `-Z` for every entity. Cameras, lights, shapes and models all look along their own `-Z` axis. three.js, the
3D library that WasBas uses, turns only its cameras and lights this way. WasBas uses the rule for every kind of entity.
So a model whose front points along `+Z` in its file drives backwards when you move it forward. Turn it by 180 degrees
once after you load it.

Three angles describe a turn, the *pitch*, the *yaw* and the *roll*:

| Angle | Turns about | A positive angle |
|---|---|---|
| pitch | the X axis | raises the front |
| yaw | the Y axis | turns to the left, seen from above |
| roll | the Z axis | tilts to the left |

WasBas applies the yaw first. Then it applies the pitch about the turned X axis, and then the roll about the turned Z
axis. This order keeps the horizon level when a camera looks up and then turns.

## Moving and turning

```syntax
PositionEntity *entity*, *x*, *y*, *z* [, *global*]
MoveEntity *entity*, *x*, *y*, *z*
TranslateEntity *entity*, *x*, *y*, *z*
RotateEntity *entity*, *pitch*, *yaw*, *roll*
TurnEntity *entity*, *pitch*, *yaw*, *roll*
ScaleEntity *entity*, *x*, *y*, *z*
LookAt *entity*, *x*, *y*, *z*
PointEntity *entity*, *target*
```

| Command | What it does |
|---|---|
| `PositionEntity` | puts the entity at (*x*, *y*, *z*) in the space of its parent; with *global* `True`, in world space |
| `MoveEntity` | moves along the entity's own axes; `MoveEntity e, 0, 0, -1` is one metre forward |
| `TranslateEntity` | moves along the parent's axes, whatever the entity's turn |
| `RotateEntity` | sets the turn |
| `TurnEntity` | adds a turn about the entity's own axes |
| `ScaleEntity` | sets the size factors; 1, 1, 1 is the size it was made with |
| `LookAt` | turns the entity so that `-Z` faces a point in world space |
| `PointEntity` | turns the entity so that `-Z` faces another entity |

[[EntityX]], [[EntityY]] and [[EntityZ]] read the place back. They give the place in the parent's space, or in world
space when their second argument is `True`. [[EntityPitch]], [[EntityYaw]] and [[EntityRoll]] read the angles. After
`RotateEntity` they read back as you set them. After any other turn they are worked out again: pitch from -90 to 90, yaw
and roll from -180 to 180. [[EntityDistance]] gives the distance between two entities in world space.

The next program moves a pivot. It prints the place in millimetres, rounded with `CLng`, so that tiny rounding errors of
the turn do not show:

```basic title="Moving along the entity's own axes"
' MoveEntity follows the entity's turn; TranslateEntity does not
Sub Report(label As String, e As Integer)
    Print label & ": " & CLng(EntityX(e) * 1000) & ", " & CLng(EntityY(e) * 1000) & ", " & CLng(EntityZ(e) * 1000)
End Sub

Dim rover As Integer = CreatePivot()
PositionEntity rover, 1, 0, 0
Report "start", rover
MoveEntity rover, 0, 0, -2
Report "forward 2", rover
RotateEntity rover, 0, 90, 0
MoveEntity rover, 0, 0, -2
Report "turned left, forward 2", rover
TranslateEntity rover, 0, 0.5, 0
Report "lifted", rover
Print "yaw " & CLng(EntityYaw(rover))
```
```output
start: 1000, 0, 0
forward 2: 1000, 0, -2000
turned left, forward 2: -1000, 0, -2000
lifted: -1000, 500, -2000
yaw 90
```

The second `MoveEntity` moves the rover to the left, because a yaw of 90 degrees has turned its front to the left.
`TranslateEntity` lifts it straight up, whatever its turn.

`LookAt` and `PointEntity` turn an entity so that its front faces a point or another entity:

```basic title="Facing a point and an entity"
' LookAt turns -Z towards a point; PointEntity turns it towards an entity
Dim eye As Integer = CreatePivot()
LookAt eye, 1, 0, 0
Print "right: yaw " & CLng(EntityYaw(eye))
LookAt eye, 0, -1, -1
Print "down: pitch " & CLng(EntityPitch(eye))
Dim kite As Integer = CreatePivot()
PositionEntity kite, 3, 4, 0
PointEntity eye, kite
Print "kite: pitch " & CLng(EntityPitch(eye)) & ", yaw " & CLng(EntityYaw(eye))
Print "distance " & EntityDistance(eye, kite)
```
```output
right: yaw -90
down: pitch -45
kite: pitch 53, yaw -90
distance 5
```

## Groups of entities

```syntax
EntityParent *entity*, *parent* [, *keepWorld*]
```

`EntityParent` puts an entity below another one. The child then moves, turns and scales with its parent. A *parent* of
0 puts the entity back on the scene. With *keepWorld* `True`, the default, the child keeps its place in the world, and
its own numbers change. With `False`, the child keeps its own numbers, so it jumps to the same offset from the new
parent. A parent inside the entity's own group stops the program with runtime error 5.

```basic title="A moon that follows its planet"
' With keepWorld False, the moon's numbers are an offset from the planet
Dim planet As Integer = CreateSphere()
PositionEntity planet, 10, 0, 0
Dim moon As Integer = CreateSphere(12)
ScaleEntity moon, 0.3, 0.3, 0.3
EntityParent moon, planet, False
PositionEntity moon, 2, 0, 0
Print "local x " & EntityX(moon)
Print "world x " & EntityX(moon, True)
TurnEntity planet, 0, 90, 0
Print "after the turn: world x " & CLng(EntityX(moon, True)) & ", world z " & CLng(EntityZ(moon, True))
```
```output
local x 2
world x 12
after the turn: world x 10, world z -2
```

```basic title="Keeping the place in the world"
' With keepWorld True, the flag stays where it is, and its own numbers change
Dim hub As Integer = CreatePivot()
PositionEntity hub, 4, 0, 0
Dim flag As Integer = CreateCube()
PositionEntity flag, 5, 2, 0
EntityParent flag, hub
Print "local " & EntityX(flag) & ", " & EntityY(flag)
Print "world " & EntityX(flag, True) & ", " & EntityY(flag, True)
EntityParent flag, 0
Print "back on the scene: " & EntityX(flag)
```
```output
local 1, 2
world 5, 2
back on the scene: 5
```

[[HideEntity]] hides an entity with its whole group, and [[ShowEntity]] shows it again. [[FreeEntity]] frees the whole
group, and every handle in it becomes invalid.

## Cameras

```syntax
*camera* = CreateCamera([*fov*])
CameraFOV *camera*, *fov*
CameraRange *camera*, *near*, *far*
CameraOrtho *camera*, *height*
```

*fov* is the *field of view*: the angle from the bottom to the top of the picture, in degrees. It is 60 when you leave it
out, and it must be from 1 to 179. The width follows from the shape of the screen. A small angle zooms in. `CameraFOV`
changes it later.

A camera draws only what lies between *near* and *far* metres in front of it. They start at 0.1 and 1000. `CameraRange`
changes them: *near* must be above 0, and *far* above *near*. `CameraOrtho` switches to a picture without perspective.
*height* is the number of metres from the bottom to the top of the picture. A *height* of 0 switches perspective back
on. Values outside these ranges raise runtime error 5.

A program can make several cameras. `RenderWorld cam` draws from one of them. `RenderWorld` alone draws from the camera
that was made last and is still alive.

## Lights

```syntax
*light* = CreateLight(*kind* [, *color*] [, *intensity*])
LightColor *light*, *color*, *intensity* [, *ground*]
LightRange *light*, *distance*
LightCone *light*, *angle* [, *penumbra*]
```

*kind* is one of five words, in any case. *color* is white when you leave it out. An *intensity* of -1, the default,
picks the kind's own value:

| Kind | Default intensity | The light |
|---|---|---|
| `"ambient"` | 0.4 | the same from every side, without shading |
| `"hemisphere"` | 1 | the colour from above, a *ground* colour from below |
| `"directional"` | 2.5 | parallel rays like sunlight, along the light's `-Z` |
| `"point"` | 30 | from one point to every side |
| `"spot"` | 60 | a cone along the light's `-Z` |

A directional light shines the same everywhere, so only its turn matters. A hemisphere light starts at (0, 1, 0), so
its colour comes from above. Point and spot lights get weaker with the square of the distance. Their intensity is in
candela. `LightRange` cuts them off at a distance in metres, and 0 means no limit. `LightCone` sets the angle between the
middle of a spot's cone and its edge, above 0 and up to 90 degrees. *penumbra* softens the edge, from 0 to 1, and is 0.2
when you leave it out. A new spot has an angle of 30 degrees. `LightColor` changes colour and intensity later. Its
*ground* colour is used only by a hemisphere light.

A word that is not a light kind is compile error [[WB2501]] when you write it in quotes. A word in a variable is checked
when the program runs and gives runtime error 5.

```basic title="Lights are entities"
' Lights have handles, places and turns like every other entity
Dim fill As Integer = CreateLight("hemisphere")
LightColor fill, RGB(190, 210, 255), 0.8, RGB(70, 60, 50)
Dim lamp As Integer = CreateLight("Point", RGB(255, 200, 140), 40)
PositionEntity lamp, 0, 3, 0
LightRange lamp, 12
Dim torch As Integer = CreateLight("spot")
LightCone torch, 25, 0.3
LookAt torch, -10, 0, 0
Print "fill at y " & EntityY(fill)
Print "lamp at y " & EntityY(lamp)
Print "torch yaw " & CLng(EntityYaw(torch))
```
```output
fill at y 1
lamp at y 3
torch yaw 90
```

## Shapes

| Command | The shape |
|---|---|
| `CreateCube()` | a cube of 1 metre on each side |
| `CreateSphere([segments])` | a ball 1 metre across |
| `CreateCylinder([segments])` | a cylinder 1 metre across and 1 metre high, along Y |
| `CreateCone([segments])` | a cone 1 metre across and 1 metre high, tip up |
| `CreatePlane([divisions])` | a flat square of 1 by 1 metre in the X-Z plane, facing up |
| `CreateTorus([thickness] [, segments])` | a ring 1 metre across, with a tube *thickness* metres thick |
| `CreatePivot()` | no shape: an invisible point |

*segments* is the number of steps around a round shape, from 3 to 128, and 24 when you leave it out (32 for the torus).
More steps look smoother. *divisions* splits the plane into a grid, from 1 to 256. *thickness* is above 0 and below 1,
and 0.25 when you leave it out. Every shape is centred on its own (0, 0, 0). Use `ScaleEntity` for other sizes: a floor
of 20 by 20 metres is a plane scaled by 20, 1, 20.

`CreateMesh` makes an empty shape that you build yourself. [[AddVertex]] adds a corner and returns its index, starting
at 0. [[AddTriangle]] joins three corners. The front of a triangle is the side from which its corners run
counter-clockwise, and only the front is drawn. [[VertexColor]] colours one corner, and the colour blends across the
triangle. A built shape holds up to 1,000,000 corners and 2,000,000 triangles. An index that is not a corner raises
runtime error 9.

```basic title="A triangle of your own"
' A built mesh starts empty; AddVertex returns the index of the new corner
Dim tri As Integer = CreateMesh()
Dim a As Integer = AddVertex(tri, 0, 0, 0)
Dim b As Integer = AddVertex(tri, 1, 0, 0)
Dim c As Integer = AddVertex(tri, 0, 1, 0)
AddTriangle tri, a, b, c
VertexColor tri, a, RGB(255, 0, 0)
VertexColor tri, b, RGB(0, 255, 0)
VertexColor tri, c, RGB(0, 0, 255)
Print "corners " & a & ", " & b & ", " & c
```
```output
corners 0, 1, 2
```

The corners run counter-clockwise when you look from `+Z`, so the triangle faces a camera in front of it.

## Drawing the world

```syntax
RenderWorld [*camera*]
CameraProject *camera*, *x*, *y*, *z*
```

`RenderWorld` draws the world over the whole screen. Before it draws, it moves animations, particles and sounds on by
one frame. The screen has the size that [[Screen]] set, or 640 by 360 pixels. Draw your 2D picture after `RenderWorld`,
because `RenderWorld` covers everything that was drawn before it in the frame. Then call `Flip`. Without a live camera,
`RenderWorld` raises runtime error 5.

`CameraProject` finds the screen pixel of a point in the world. [[ProjectedX]] and [[ProjectedY]] then give the pixel. A
point behind the camera gives -1, -1. Use it to put a 2D label over a 3D object:

```basic no-run title="A label over a turning cube"
' The label follows the top of the cube; the 2D text is drawn after RenderWorld
Screen 640, 360
Dim cam As Integer = CreateCamera(50)
PositionEntity cam, 0, 1, 4
LookAt cam, 0, 0, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -40, 30, 0
Dim cube As Integer = CreateCube()
Do
    TurnEntity cube, 0, 45 * DeltaTime(), 0
    RenderWorld
    CameraProject cam, EntityX(cube, True), EntityY(cube, True) + 0.9, EntityZ(cube, True)
    If ProjectedX() >= 0 Then DrawText ProjectedX() - 20, ProjectedY(), "cube", RGB(255, 255, 255)
    DrawText 10, 10, "yaw " & CLng(EntityYaw(cube)), RGB(255, 255, 255)
    Flip
Loop
```

In the model, `CameraProject` gives 0, 0.

## The 3D classes

The prelude wraps the commands in classes. [[Entity]] holds a handle and has a member for each transform command.
[[Mesh]] makes shapes, [[Camera3D]] makes cameras, and [[Light]] makes lights. All three inherit from `Entity`. Each
member calls its command, so both styles mix freely: the `Handle` property gives the handle for a command, and
`New Entity(handle)` wraps a handle from a command.

```basic title="The same scene with classes"
' Camera3D, Mesh and Light inherit the transform members of Entity
Dim cam As New Camera3D(60)
cam.Position(0, 2, 6)
Dim box As Mesh = Mesh.Cube()
box.Position(1, 0, 0)
box.Rotate(0, 90, 0)
box.Forward(2)
Print "box at x " & CLng(box.X) & ", yaw " & CLng(box.Yaw)
Dim sun As New Light("directional")
sun.Face(0, -1, -1)
Print "sun pitch " & CLng(sun.Pitch)
Print "handles " & cam.Handle & ", " & box.Handle & ", " & sun.Handle
```
```output
box at x -1, yaw 90
sun pitch -45
handles 1, 2, 3
```

`Forward(2)` is `MoveEntity h, 0, 0, -2`, and `Face` is `LookAt`. `cam.Render()` draws from this camera.

## Common mistakes

### Drawing without a camera

`RenderWorld` needs a live camera. Without one, the program stops with runtime error 5:

```basic runtime-error=5 title="A world without a camera"
' Mistake: no CreateCamera before RenderWorld
Dim cube As Integer = CreateCube()
RenderWorld
```

Make a camera first. It does not need to be the first entity.

### A light kind that does not exist

The kind of a light is one of five words. A kind in quotes is checked before the program runs:

```basic error=WB2501 title="A light kind that does not exist"
' Mistake: there is no light kind called lamp
Dim lamp As Integer = CreateLight("lamp")
```

Use `"point"` for a lamp. Upper and lower case do not matter.

### Using an entity after FreeEntity

A freed handle names nothing, and every command with it raises runtime error 5:

```basic runtime-error=5 title="A handle after FreeEntity"
' Mistake: the box no longer exists
Dim box As Integer = CreateCube()
FreeEntity box
PositionEntity box, 0, 1, 0
```

Set the variable to 0 after `FreeEntity`, and test it before you use it.

### A group that holds itself

An entity cannot hang below its own child, because the group would hold itself:

```basic runtime-error=5 title="A group cannot hold itself"
' Mistake: the hub is the arm's parent, so the arm cannot be the hub's parent
Dim hub As Integer = CreatePivot()
Dim arm As Integer = CreatePivot()
EntityParent arm, hub
EntityParent hub, arm
```

## Summary

- A 3D world is made of entities. Each one has a handle from 1 upwards, shared by all kinds and never reused in a run.
- Distances are metres, and angles are degrees. Y points up, and forward is `-Z` for every entity.
- A turn is a yaw, then a pitch, then a roll. `RotateEntity` sets it, and `TurnEntity` adds to it.
- `MoveEntity` follows the entity's own axes. `PositionEntity` and `TranslateEntity` use the parent's axes.
- `EntityParent` builds groups. *keepWorld* `True` keeps the place in the world.
- Cameras have a field of view, a near and far range, and an orthographic mode. Lights come in five kinds.
- `RenderWorld` draws the world from a camera. Draw 2D after it, then call `Flip`.
- The browser draws with WebGL2, and without it 3D raises runtime error 73. The interpreter and the Node model mode keep
  places and turns but draw, pick and simulate nothing.

## Exercises

1. Place a pivot at (2, 0, 0). Turn it by 180 degrees with `TurnEntity`, and move it 3 metres forward. Print its place in
   whole metres.
2. A clock hand: a pivot holds a thin cube at (0, 1, 0). Turn the pivot by a roll of -90 degrees, and print the world
   place of the cube in whole metres.
3. Make a camera, then three cubes in a loop. Free the second cube and make a sphere. Print the handle of the sphere.
4. One of these lines compiles and one does not: `CreateLight("Spot")` and `CreateLight("torch")`. Which one fails, and
   why?

## Solutions

### Exercise 1

After the half turn, forward points along `+Z`:

```basic title="Solution 1: half a turn, then forward"
Dim p As Integer = CreatePivot()
PositionEntity p, 2, 0, 0
TurnEntity p, 0, 180, 0
MoveEntity p, 0, 0, -3
Print CLng(EntityX(p)) & ", " & CLng(EntityY(p)) & ", " & CLng(EntityZ(p))
```
```output
2, 0, 3
```

### Exercise 2

A negative roll turns clockwise, seen from the front, so the hand moves from 12 o'clock to 3 o'clock:

```basic title="Solution 2: a clock hand"
Dim hub As Integer = CreatePivot()
Dim hand As Integer = CreateCube()
ScaleEntity hand, 0.1, 1, 0.1
EntityParent hand, hub
PositionEntity hand, 0, 1, 0
TurnEntity hub, 0, 0, -90
Print CLng(EntityX(hand, True)) & ", " & CLng(EntityY(hand, True)) & ", " & CLng(EntityZ(hand, True))
```
```output
1, 0, 0
```

### Exercise 3

The camera is 1 and the cubes are 2, 3 and 4. Freeing cube 3 does not free its number, so the sphere gets 5:

```basic title="Solution 3: handles are not reused"
Dim cam As Integer = CreateCamera()
Dim cubes(1 To 3) As Integer
Dim i As Integer
For i = 1 To 3
    cubes(i) = CreateCube()
Next
FreeEntity cubes(2)
Print "sphere " & CreateSphere()
```
```output
sphere 5
```

### Exercise 4

`"Spot"` compiles, because the case of a light kind does not matter. `"torch"` is not a light kind, so the checker
reports WB2501:

```basic error=WB2501 title="Solution 4: torch is not a light kind"
Dim torch As Integer = CreateLight("torch")
```
````

- [ ] **Step 8: Write Chapter 42**

File: `documentation/wasbas-manual/en/42-3d-look.md` (four-backtick outer fence)

````markdown
---
id: 3d-look
title: The look of a 3D world
summary: Colour entities, share materials, put textures on them, load models and play their animations, and set up sky, fog, shadows, bloom and particles.
---

Chapter [[3d-scenes]] built a world of white shapes. This chapter gives it a look. Entities get colours and surfaces,
pictures on their faces and the parts of loaded models. The world gets a sky, fog, shadows and a glow around bright
parts. Particles add sparks and smoke.

> [!NOTE]
> The look exists only in the browser. In the interpreter and the Node runtimes, every command of this chapter checks
> its arguments, and nothing is drawn. In the interpreter and the Node model mode, `LoadMesh` makes an empty model once
> it has found the file. `FindChild` makes an empty child, `AnimationCount` is 0, and emitters make no particles. The
> handbook has no model or picture files, so the examples that load one are shown without a run.

## Colour and surface

```syntax
EntityColor *entity*, *color*
EntityPBR *entity*, *metalness*, *roughness*
EntityEmissive *entity*, *color* [, *intensity*]
EntityAlpha *entity*, *alpha*
EntityWireframe *entity*, *on*
EntityFlat *entity*, *on*
```

Each shape has a *material* that tells how its surface looks. A new shape is white, with a metalness of 0 and a
roughness of 0.5. *metalness* is 0 for wood, stone or plastic and 1 for metal. *roughness* is 0 for a mirror-smooth
surface and 1 for a matt one. Both must be from 0 to 1. `EntityEmissive` makes a surface glow by itself, without any
light. *intensity* is 1 when you leave it out and must not be negative. `EntityAlpha` makes a surface see-through: 1 is
solid and 0 is invisible. `EntityWireframe` draws only the edges, and `EntityFlat` shows each face as one flat colour.
Their *on* is `True` or `False`.

Each command changes the entity and every shape below it. On a model, it changes all its parts at once.

[[CopyEntity]] makes a copy of an entity with its parts. The copy is a new entity on the scene, with the place, turn
and size of the source. Its parts get no handles. A copy shares the materials of its source until the first change on
either side. So painting the copy does not repaint the source, and painting the source does not repaint the copy:

```basic title="Painting a copy"
' The copy starts red like its source; painting it blue leaves the source red
Dim red As Integer = CreateSphere()
EntityColor red, RGB(220, 40, 40)
EntityPBR red, 0, 0.3
Dim blue As Integer = CopyEntity(red)
EntityColor blue, RGB(40, 80, 220)
PositionEntity blue, 1.5, 0, 0
Print "spheres " & red & " and " & blue
```
```output
spheres 1 and 2
```

A copy of a model plays the same animations as its source. There is one known limit. A copy of a model with a skeleton
(a skinned model) keeps its skin on the bones of the source, so it bends only where the source bends. Load the file a
second time instead. Cameras, lights, emitters and point clouds cannot be copied, and `CopyEntity` raises runtime error
5 for them.

The [[Material]] class keeps a set of surface values and applies them to any entity:

```basic title="One material for many entities"
' ApplyTo sets colour, metalness, roughness, glow, alpha and texture in one call
Dim gold As New Material()
gold.Color = RGB(230, 180, 60)
gold.Metalness = 1
gold.Roughness = 0.25
Dim ring As Mesh = Mesh.Torus(0.15)
Dim cup As Mesh = Mesh.Cylinder()
gold.ApplyTo(ring)
gold.ApplyTo(cup)
Print "glow " & gold.Glow & ", alpha " & gold.Alpha
```
```output
glow 1, alpha 1
```

## Textures

```syntax
*texture* = LoadTexture(*path*)
*texture* = CreateTexture(*image*)
TextureRepeat *texture*, *u*, *v*
EntityTexture *entity*, *texture* [, *slot*]
FreeTexture *texture*
```

A *texture* is a picture on the faces of a shape. `LoadTexture` loads a picture file from the assets folder, as
`LoadImage` does. `CreateTexture` copies the pixels of an image that the program made, for example with
[[CreateImage]] and [[SetPixel]]. Later changes to the image do not change the texture. Textures have their own handles,
counted from 1, apart from the entities. A run holds at most 1,024 live textures.

Row 0 of the picture is the top of the texture. A transparent pixel leaves a hole in the surface. `TextureRepeat`
repeats the picture *u* times across and *v* times down a face. Both must be above 0.

`EntityTexture` puts a texture into one *slot* of the material:

| Slot | What the picture sets |
|---|---|
| `"color"` | the colour of the surface; this is the default |
| `"emissive"` | the parts that glow |
| `"normal"` | small bumps that catch the light, as a normal map |
| `"roughness"` | rough and smooth parts |
| `"bump"` | small bumps, as a height map |

A *texture* of 0 empties the slot. A slot name in quotes is checked before the program runs, and a wrong one is
[[WB2501]]. `FreeTexture` frees a texture and takes it off every material.

```basic title="A checkerboard texture"
' Paint an 8 x 8 checkerboard into an image, then put it on a floor 4 x 4 times
Dim img As Integer = CreateImage(8, 8)
Dim x As Integer
Dim y As Integer
For x = 0 To 7
    For y = 0 To 7
        If (x + y) Mod 2 = 0 Then SetPixel img, x, y, RGB(240, 240, 240) Else SetPixel img, x, y, RGB(40, 40, 40)
    Next
Next
Dim checks As Integer = CreateTexture(img)
TextureRepeat checks, 4, 4
Dim floor As Integer = CreatePlane()
ScaleEntity floor, 20, 1, 20
EntityTexture floor, checks
Print "texture " & checks & " on entity " & floor
```
```output
texture 1 on entity 1
```

## Models and animation

```syntax
*model* = LoadMesh(*path*)
*part* = FindChild(*entity*, *name*)
Animate *entity*, *clip* [, *speed*]
*count* = AnimationCount(*entity*)
```

`LoadMesh` loads a model file from the assets folder and returns the handle of the whole model. The program waits while
the file loads. It reads four formats:

- `.glb`, and `.gltf` when the file holds all its data inside it;
- `.obj`, without its `.mtl` material file;
- `.stl`, binary or text.

Files compressed with Meshopt work. A file that needs Draco or KTX2 compression, or a `.gltf` file that refers to other
files, raises runtime error 73. Its message names the reason, for example `glTF extension KHR_draco_mesh_compression is
not supported`. A path in quotes with another extension is compile error [[WB6006]]. A bad path raises runtime error 52,
and a missing file, or a file that does not decode, raises 53.

`FindChild` returns the handle of a named part of a model, such as a wheel. Upper and lower case do not match exactly:
`"wheel"` finds `Wheel`. A name with spaces or dots in the file is also found in the form that three.js stores: spaces
become `_`, and the characters `[ ] . : /` are left out. `FindChild` never returns 0. When no part has the name, it
returns an empty child that you can still move. The same name gives the same handle again:

```basic title="FindChild never returns 0"
' A cube has no part called Lid, so FindChild makes an empty child below it
Dim box As Integer = CreateCube()
Dim lid As Integer = FindChild(box, "Lid")
Print "lid " & lid & ", again " & FindChild(box, "LID")
PositionEntity lid, 0, 0.5, 0
Print "lid world y " & EntityY(lid, True)
```
```output
lid 2, again 2
lid world y 0.5
```

A model can bring *clips*, its animations. `AnimationCount` gives their number, and `Animate` plays clip 0, 1 and so on
in a loop. One clip plays at a time. *speed* is 1 when you leave it out, and 2 plays twice as fast. Playing the same clip
again only changes the speed. A clip of -1 stops the animation, and a number past the last clip does nothing. Clips move
on in each `RenderWorld`.

```basic no-run title="A model with a moving part and an animation"
' The ship comes from the assets folder of the project
Dim ship As Integer = LoadMesh("assets/ship.glb")
TurnEntity ship, 0, 180, 0
Dim flap As Integer = FindChild(ship, "LeftFlap")
TurnEntity flap, 20, 0, 0
If AnimationCount(ship) > 0 Then Animate ship, 0
```

The ship is turned by 180 degrees because its file has the front along `+Z`.

## Sky, sun and fog

```syntax
WorldClearColor *color*
WorldSky *top*, *horizon*, *ground*
WorldSun *elevation*, *azimuth* [, *turbidity*]
WorldEnvironment *intensity*
WorldExposure *exposure*
WorldFog *color*, *near*, *far*
WorldFogDensity *color*, *density*
```

Without a sky, the background has the colour of `WorldClearColor`, which starts black. `WorldSky` paints a smooth sky
from a *top* colour through a *horizon* colour to a *ground* colour. `WorldSun` draws a real sky with clouds and a sun.
*elevation* is the height of the sun above the horizon in degrees. *azimuth* is its direction, clockwise from north
(`-Z`) towards east (`+X`). *turbidity* makes the air hazier, from 1 to 20, and is 2 when you leave it out.
`WorldSky` and `WorldSun` replace each other.

A sky also lights the world. Metal surfaces mirror it, and other surfaces pick up its colour. `WorldEnvironment` scales
that light and starts at 1. `WorldExposure` makes the whole picture brighter or darker and starts at 1.

`WorldSun` does not light the world on its own. Pair it with a directional light that shines from the sun's place. The
sun sky is scaled to the brightness of WasBas lights, so a light of intensity 3 in a warm white works well. Turn it with
a pitch of `-elevation` and a yaw of `180 - azimuth`, and keep the exposure at 1. Intensities from 2.5 to 4 work.

```basic title="A sun and its light"
' The light shines from the sun's place: pitch -elevation, yaw 180 - azimuth
Dim elevation As Double = 30
Dim azimuth As Double = 135
WorldSun elevation, azimuth
WorldExposure 1
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -elevation, 180 - azimuth, 0
Print "light pitch " & CLng(EntityPitch(sun)) & ", yaw " & CLng(EntityYaw(sun))
```
```output
light pitch -30, yaw 45
```

*Fog* hides far things in a colour. `WorldFog` starts the fog at *near* metres, and at *far* metres everything is fog.
A *far* of 0 switches the fog off. `WorldFogDensity` makes fog that thickens steadily with the distance, and a
*density* of 0 switches it off. Use the fog colour as the clear colour too, so that far things fade into the background.

## Shadows

```syntax
WorldShadows *on*
LightShadow *light*, *on* [, *size*] [, *range*]
EntityShadow *entity*, *cast* [, *receive*]
```

Shadows need three things: `WorldShadows True`, a light with `LightShadow light, True`, and shapes that cast and
receive them. New shapes do both. `EntityShadow` changes that, and *receive* is `True` when you leave it out. These
arguments are Booleans, so write `True` and `False`.

*size* is the sharpness of the shadows, a power of two from 256 to 4096, and 1024 when you leave it out. *range* is in
metres and is 20 when you leave it out. A directional light's shadows cover a box around the light: *range* metres to
each side, and 4 × *range* metres forward and back along its rays. Put such a light near the middle of the scene. A
point or spot light casts shadows up to *range* metres. Ambient and hemisphere lights cast no shadows, and
`LightShadow` raises runtime error 5 for them.

```basic title="A post that casts a shadow"
' Shadows need WorldShadows, a light with LightShadow, and shapes that cast them
WorldShadows True
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -40, 150, 0
LightShadow sun, True, 2048, 8
Dim ground As Integer = CreatePlane()
ScaleEntity ground, 30, 1, 30
EntityShadow ground, False, True
Dim post As Integer = CreateCylinder()
ScaleEntity post, 0.3, 2, 0.3
PositionEntity post, 0, 1, 0
Print "shadows from light " & sun
```
```output
shadows from light 1
```

## Glow with bloom

```syntax
WorldBloom *strength*, *radius*, *threshold*
```

*Bloom* makes very bright parts glow into their surroundings. Only the brightness above *threshold* glows, and each
pixel adds at most 8 to the glow. So a sun disc or a gleam on metal gives a glow of limited size. *strength* scales the
glow: 0 switches bloom off, and 0.3 to 0.6 suits most scenes. *radius*, from 0 to 1, spreads it wider.

The threshold depends on the sky:

- Under `WorldSun`, use a threshold of 1.5. The sky away from the sun stays below it, and the glare around the sun
  glows.
- With `WorldSky`, or in a night scene, use 0.85 to 1.

An emissive surface glows when its intensity times the brightness of its colour is about 1 above the threshold. White
needs an intensity of 2.5 or more at a threshold of 1.5. The blue `RGB(80, 180, 255)` has a brightness of about 0.42,
so it needs 6. Particles are never brighter than their colour, so sparks glow only with a threshold below 1 over a dark
background, or where many of them overlap. For a sense of scale: in a test scene with the sun at 10 degrees, the sky
overhead had a brightness of 0.35, the sun disc 3,370, and a blue sphere with an emissive intensity of 6 had 2.54.

```basic title="A glowing orb under the sun"
' Threshold 1.5 under WorldSun; the orb's blue at intensity 6 is above it
WorldSun 20, 200
WorldExposure 1
WorldBloom 0.5, 0.4, 1.5
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -20, -20, 0
Dim orb As Integer = CreateSphere(48)
EntityEmissive orb, RGB(80, 180, 255), 6
Print "orb " & orb
```
```output
orb 2
```

## Particles and point clouds

```syntax
*emitter* = CreateEmitter(*max* [, *texture*])
EmitterRate *emitter*, *perSecond*, *life*
EmitterMotion *emitter*, *speed*, *spread*, *gx*, *gy*, *gz*
EmitterLook *emitter*, *startColor*, *endColor*, *startSize*, *endSize*
EmitBurst *emitter*, *count*
*cloud* = CreatePoints([*size*])
AddPoint *cloud*, *x*, *y*, *z*, *color*
```

An emitter sends out *particles*, small glowing dots for sparks, smoke or magic. *max* is the number that can live at
once, from 1 to 20,000. `EmitterRate` makes *perSecond* new particles each second, and each lives *life* seconds. A rate
of 0 makes particles only on `EmitBurst`. `EmitterMotion` sends them along the emitter's `+Y` axis at *speed* metres per
second, inside a cone of *spread* degrees (0 is a straight line, 180 is every direction). *gx*, *gy* and *gz* pull them
like gravity, in metres per second squared. `EmitterLook` blends the colour and the size from start to end. Sizes are
in metres.

Particles add their light to what lies behind them. They fade in at the start and out at the end of their life. Once
out, they move on their own, so a moving emitter leaves a trail. With a *texture*, each particle shows that picture
instead of a soft dot. A new emitter makes no particles until you set a rate or call `EmitBurst`.

```basic title="A fountain of sparks"
' 300 sparks a second rise in a 30 degree cone and fall back
Dim sparks As Integer = CreateEmitter(2000)
PositionEntity sparks, 0, 1, 0
EmitterRate sparks, 300, 1.2
EmitterMotion sparks, 2, 30, 0, -3, 0
EmitterLook sparks, RGB(255, 220, 120), RGB(255, 40, 0), 0.05, 0.01
EmitBurst sparks, 50
Print "emitter " & sparks
```
```output
emitter 1
```

A *point cloud* is a set of fixed dots, such as stars. `CreatePoints` makes an empty cloud, and *size* is the size of
each dot in screen pixels, at any distance. `AddPoint` adds a dot at a place in the cloud's own space, so the dots move
with the cloud. A cloud holds up to 200,000 dots.

```basic title="A ring of stars"
' 360 white dots on a circle of 50 metres
Dim stars As Integer = CreatePoints(2)
Dim i As Integer
For i = 0 To 359
    AddPoint stars, 50 * Cos(i * 3.14159265 / 180), 10, 50 * Sin(i * 3.14159265 / 180), RGB(255, 255, 255)
Next
Print "cloud " & stars
```
```output
cloud 1
```

## Common mistakes

### A model format that WasBas does not read

A path in quotes is checked before the program runs. An `.fbx` file is not one of the four formats:

```basic error=WB6006 title="An unsupported model format"
' Mistake: LoadMesh reads .glb, .gltf, .obj and .stl
Dim ship As Integer = LoadMesh("assets/ship.fbx")
```

Export the model as `.glb` from your 3D editor.

### A model that is not in the project

When the file is missing, `LoadMesh` raises runtime error 53:

```basic runtime-error=53 title="A model that is not in the project"
' The handbook has no assets, so the file is missing here
Dim ship As Integer = LoadMesh("assets/ship.glb")
Print "loaded " & ship
```

### A number where a Boolean belongs

`WorldShadows`, `LightShadow`, `EntityShadow`, `EntityWireframe` and `EntityFlat` take `True` or `False`. A number does
not compile:

```basic error=WB2011 title="A number for a Boolean argument"
' Mistake: write WorldShadows True
WorldShadows 1
```

### Shadows from a light that cannot cast them

Ambient and hemisphere lights have no direction, so they cast no shadows:

```basic runtime-error=5 title="Shadows from an ambient light"
' Mistake: only directional, point and spot lights cast shadows
Dim fill As Integer = CreateLight("ambient")
LightShadow fill, True
```

### A texture slot with another spelling

The slot names are fixed. A slot in quotes is checked before the program runs:

```basic error=WB2501 title="A texture slot that does not exist"
' Mistake: the slot is called color
Dim box As Integer = CreateCube()
Dim tex As Integer = CreateTexture(CreateImage(4, 4))
EntityTexture box, tex, "colour"
```

## Summary

- `EntityColor`, `EntityPBR`, `EntityEmissive`, `EntityAlpha`, `EntityWireframe` and `EntityFlat` change an entity and
  every shape below it. The `Material` class applies a set of values at once.
- A `CopyEntity` copy shares materials with its source until the first change on either side.
- Textures have their own handles. `EntityTexture` puts one into the `color`, `emissive`, `normal`, `roughness` or
  `bump` slot.
- `LoadMesh` reads `.glb`, `.gltf`, `.obj` and `.stl`. `FindChild` finds a part, and it never returns 0. `Animate`
  plays a clip.
- `WorldSun` needs a directional light of about 3, turned by pitch `-elevation` and yaw `180 - azimuth`, at exposure 1.
- Shadows need `WorldShadows True`, `LightShadow light, True` and shapes that cast them.
- Bloom: a threshold of 1.5 under `WorldSun`, 0.85 to 1 otherwise, and a strength of 0.3 to 0.6.
- Emitters send out particles that add light. Point clouds show fixed dots of a size in pixels.

## Exercises

1. Make three metal spheres side by side in a loop, with the roughness 0, 0.5 and 1. Print each handle with its
   roughness.
2. Set up a night: a dark blue clear colour, fog of the same colour from 5 to 40 metres, and a warm point light of 40
   candela that reaches 15 metres, 2.5 metres up. Print `night ready`.
3. What does `WorldFog 0, 10, 5` do?

## Solutions

### Exercise 1

The roughness is half the loop counter:

```basic title="Solution 1: three roughness values"
Dim i As Integer
Dim ball As Integer
Dim rough As Double
For i = 0 To 2
    ball = CreateSphere(32)
    PositionEntity ball, i * 1.2, 0, 0
    rough = i * 0.5
    EntityPBR ball, 1, rough
    Print "sphere " & ball & " roughness " & rough
Next
```
```output
sphere 1 roughness 0
sphere 2 roughness 0.5
sphere 3 roughness 1
```

### Exercise 2

The clear colour and the fog colour are the same, so far things fade into the night:

```basic title="Solution 2: a night scene"
WorldClearColor RGB(5, 8, 20)
WorldFog RGB(5, 8, 20), 5, 40
Dim lamp As Integer = CreateLight("point", RGB(255, 190, 120), 40)
PositionEntity lamp, 0, 2.5, 0
LightRange lamp, 15
Print "night ready"
```
```output
night ready
```

### Exercise 3

The fog would end before it starts, because *far* is above 0 but not above *near*. `WorldFog` raises runtime error 5:

```basic runtime-error=5 title="Solution 3: far before near"
WorldFog 0, 10, 5
```
````

- [ ] **Step 9: Write Chapter 43**

File: `documentation/wasbas-manual/en/43-physics.md` (four-backtick outer fence)

````markdown
---
id: physics
title: Physics and picking
summary: Give entities bodies that fall, bounce and collide, step the simulation, read the contacts, and find the entity under the mouse.
---

In a game, things fall, bounce off each other and come to rest. WasBas has a physics engine, Rapier, that does this for
you. You give an entity a *body*, and each `PhysicsStep` moves the bodies by the laws of motion. The engine places the
entities, and your program reads what happened. This chapter also shows *picking*: finding the entity under a point of
the screen, such as the mouse.

> [!NOTE]
> Physics and picking run in the browser and in the Node runtime's real mode. The interpreter, which checks the
> examples of this handbook, and the Node model mode only keep track of the bodies and check every call. `SetVelocity`
> stores a velocity, and `VelocityX`, `VelocityY` and `VelocityZ` read it back. `PhysicsStep` and `ApplyImpulse` do
> nothing, `BodySleeping` is `False`, `CollisionCount` is 0, and `CameraPick` gives 0. The examples here print only
> values that are the same everywhere.

## Bodies

```syntax
AddBody *entity*, *kind*, *shape* [, *mass*]
RemoveBody *entity*
BodyMaterial *entity*, *friction*, *bounce*
BodyDamping *entity*, *linear*, *angular*
PhysicsGravity *x*, *y*, *z*
```

`AddBody` gives an entity a body. *mass* is in kilograms and is 1 when you leave it out. There are three kinds:

| Kind | How it moves |
|---|---|
| `"dynamic"` | by gravity, pushes and contacts; the engine moves its entity |
| `"static"` | never by itself; for floors and walls |
| `"kinematic"` | where your program puts its entity; it pushes dynamic bodies out of its way |

The engine needs a simple *collider* shape for each body. `AddBody` makes it from the shape of the entity's meshes at
that moment, scaled by the entity's size:

| Shape | The collider |
|---|---|
| `"box"` | the box around the meshes |
| `"sphere"` | a ball whose radius is the largest half side of that box |
| `"capsule"` | a pill along Y; its radius is the larger half side in X and Z |
| `"cylinder"` | a cylinder along Y, with the same radius |
| `"cone"` | a cone along Y, with the same radius |
| `"hull"` | the tightest shape around all corners without dents |
| `"mesh"` | the exact triangles; for static and kinematic bodies only |

A later `ScaleEntity` does not change the collider. A plane has no height, so its box becomes a slab 1 centimetre thick.

The rules of `AddBody`:

- An entity has at most one body, and only an entity on the scene, not below a parent, can have one. Put the visible
  parts of a car below the entity that has the body.
- Pivots, cameras, lights, emitters and point clouds have no shape and cannot have a body.
- *mass* must be above 0. A dynamic body cannot have the shape `"mesh"`.
- A kind or shape in quotes is checked before the program runs, and a wrong word is [[WB2501]]. Every other mistake,
  and a model without any triangles, raises runtime error 5.

`BodyMaterial` sets *friction*, which starts at 0.5, and *bounce*, which starts at 0. 0 does not bounce, and 1 bounces
back to the same height. `BodyDamping` slows the moving and the turning down, like air. Both start at 0. None of these
may be negative. Gravity starts at (0, -9.81, 0) metres per second squared, and `PhysicsGravity` changes it.
`RemoveBody` takes the body away, and the entity stays.

```basic title="A ball above a floor"
' The floor is static; the ball is dynamic and starts moving to the right
Dim floor As Integer = CreateCube()
ScaleEntity floor, 10, 0.2, 10
AddBody floor, "static", "box"
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 3, 0
AddBody ball, "dynamic", "sphere", 0.5
BodyMaterial ball, 0.4, 0.6
SetVelocity ball, 1, 0, 0
Print "velocity x " & VelocityX(ball)
If BodySleeping(ball) Then Print "asleep" Else Print "awake"
```
```output
velocity x 1
awake
```

## Stepping the world

```syntax
PhysicsStep [*dt*]
```

`PhysicsStep` moves the world on by *dt* seconds. Leave *dt* out to use [[DeltaTime]], the length of the last frame.
The engine always works in fixed steps of 1/60 second. It runs as many steps as *dt* holds, at most 5 per call, and
keeps the rest for the next call. A rest of more than one step after 5 steps is dropped, so a long pause does not make
the world race. After the steps, each dynamic body's place and turn are copied to its entity.

Call `PhysicsStep` once per frame, before `RenderWorld`:

```basic no-run title="A drop of ten boxes"
' Ten turned boxes fall onto a floor and come to rest
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 4, 10
LookAt cam, 0, 1, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -50, 30, 0
Dim floor As Integer = CreatePlane()
ScaleEntity floor, 20, 1, 20
AddBody floor, "static", "box"
Dim i As Integer
Dim box As Integer
For i = 1 To 10
    box = CreateCube()
    PositionEntity box, (i Mod 3) * 0.4 - 0.4, 1 + i * 1.2, 0
    TurnEntity box, 10 * i, 20 * i, 0
    AddBody box, "dynamic", "box", 2
Next
Do
    PhysicsStep
    RenderWorld
    Flip
Loop
```

The transform commands of chapter [[3d-scenes]] still work on an entity with a body. On a dynamic or static body, they
move the body to the new place at once and wake it. A kinematic body follows its entity during the next step, so it
pushes what is in its way.

## Pushing and reading bodies

```syntax
ApplyImpulse *entity*, *x*, *y*, *z*
SetVelocity *entity*, *x*, *y*, *z*
*v* = VelocityX(*entity*)
*asleep* = BodySleeping(*entity*)
```

`ApplyImpulse` gives a dynamic body a push at its middle, in newton seconds along the world axes. A push of 1 changes
the speed of a 1 kilogram body by 1 metre per second. `SetVelocity` sets the speed directly, in metres per second.
Both wake the body, and both work only on dynamic bodies. [[VelocityX]], [[VelocityY]] and [[VelocityZ]] read the
speed. A body that has not moved for a while falls asleep and costs no time until something touches it.
`BodySleeping` tells whether it sleeps. A static body always sleeps. Each of these commands raises runtime error 5 for
an entity without a body.

The [[Entity]] class has the same commands as members: `Body`, `Push`, `Velocity`, `VX`, `VY`, `VZ` and `Sleeping`:

```basic title="Bodies with the Entity class"
' Body is AddBody, Velocity is SetVelocity, VY is VelocityY, Push is ApplyImpulse
Dim crate As Mesh = Mesh.Cube()
crate.Position(0, 2, 0)
crate.Body("dynamic", "box", 3)
crate.Velocity(0, 4.5, 0)
Print "vy " & crate.VY
If crate.Sleeping Then Print "asleep" Else Print "awake"
crate.Push(0, 1, 0)
```
```output
vy 4.5
awake
```

## Contacts

```syntax
*n* = CollisionCount()
*a* = CollisionA(*index*)
*b* = CollisionB(*index*)
*speed* = CollisionSpeed(*index*)
```

After each `PhysicsStep`, the engine lists the *contacts* that started during that call: pairs of bodies that began to
touch. `CollisionCount` gives their number, at most 64. Index 0 is the first. `CollisionA` and `CollisionB` give the two
entities, and `CollisionSpeed` gives how fast they met: the difference of their speeds just before the step, in metres
per second. A static or sleeping body counts as still. Use the speed for the volume of an impact sound, as chapter
[[3d-sound]] shows. An index outside the list raises runtime error 9.

Write the loop as `For i = 0 To CollisionCount() - 1`. With no contacts, the loop runs zero times:

```basic title="Reading the contacts of a step"
' One step of 1/60 second: the ball is still in the air, so nothing touches yet
Dim floor As Integer = CreateCube()
ScaleEntity floor, 10, 0.2, 10
AddBody floor, "static", "box"
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 3, 0
AddBody ball, "dynamic", "sphere"
PhysicsStep 1 / 60
Dim i As Integer
For i = 0 To CollisionCount() - 1
    Print CollisionA(i) & " hit " & CollisionB(i) & " at " & CollisionSpeed(i)
Next
Print "contacts " & CollisionCount()
```
```output
contacts 0
```

## Picking

```syntax
*hit* = CameraPick(*camera*, *x*, *y*)
*h* = PickedEntity()
*px* = PickedX()
EntityPickable *entity*, *on*
```

`CameraPick` looks from the camera through the screen pixel (*x*, *y*) and returns the nearest entity it sees there,
or 0. It sees the same picture that `RenderWorld` draws from that camera. Only visible shapes can be picked. Emitters
and point clouds never can. When the shape is a part without its own handle, such as a part of a model, the result is
the nearest entity above it that has a handle. [[PickedEntity]] repeats the result. [[PickedX]], [[PickedY]] and
[[PickedZ]] give the point that was hit, in world space. `EntityPickable entity, False` makes an entity and its parts
unpickable, down to the next entity below it that has its own handle.

```basic no-run title="Clicking boxes away"
' A left click frees the box under the mouse
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 2, 8
LookAt cam, 0, 0, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -45, 20, 0
Dim i As Integer
Dim box As Integer
Dim hit As Integer
For i = 0 To 4
    box = CreateCube()
    PositionEntity box, i * 1.5 - 3, 0, 0
Next
Do
    RenderWorld
    If MouseHit(1) Then
        hit = CameraPick(cam, MouseX(), MouseY())
        If hit <> 0 Then FreeEntity hit
    End If
    Flip
Loop
```

The model never picks. The next program prints `picked 0 at z 0` here. In the IDE, it picks the cube, handle 2, at a z
near -4.5:

```basic title="Picking in the model"
' The camera looks along -Z through the middle of the 640 x 360 screen
Dim cam As Integer = CreateCamera()
Dim box As Integer = CreateCube()
PositionEntity box, 0, 0, -5
Print "picked " & CameraPick(cam, 320, 180) & " at z " & PickedZ()
```
```output
picked 0 at z 0
```

## Common mistakes

### A body below a parent

Only an entity on the scene can have a body:

```basic runtime-error=5 title="A wheel below its car"
' Mistake: the wheel has a parent
Dim car As Integer = CreateCube()
Dim wheel As Integer = CreateCylinder()
EntityParent wheel, car
AddBody wheel, "dynamic", "cylinder"
```

Give the car the body, or give the wheel a body and no parent.

### A dynamic body with the mesh shape

Exact triangles cannot move freely. Use `"hull"` for a dynamic body with a complex shape:

```basic runtime-error=5 title="A moving body with exact triangles"
' Mistake: the shape mesh is for static and kinematic bodies
Dim rock As Integer = CreateSphere()
AddBody rock, "dynamic", "mesh"
```

### A misspelt kind

```basic error=WB2501 title="A body kind that does not exist"
' Mistake: the kind is spelt dynamic
Dim ball As Integer = CreateSphere()
AddBody ball, "dynamik", "sphere"
```

### Reading a body that is not there

`VelocityY` and the other body commands need a body:

```basic runtime-error=5 title="A velocity without a body"
' Mistake: AddBody was never called
Dim ball As Integer = CreateSphere()
Print VelocityY(ball)
```

## Summary

- `AddBody entity, kind, shape [, mass]` gives an entity on the scene a dynamic, static or kinematic body. The collider
  comes from the entity's meshes and size at that moment.
- `PhysicsStep` runs fixed steps of 1/60 second, at most 5 per call, and copies the dynamic bodies to their entities.
- `ApplyImpulse` and `SetVelocity` move dynamic bodies. `VelocityX/Y/Z` and `BodySleeping` read them.
- `CollisionCount`, `CollisionA`, `CollisionB` and `CollisionSpeed` list the contacts that started in the last step.
- `CameraPick` returns the entity under a screen pixel, or 0, and `PickedX/Y/Z` give the point that was hit.
- Physics and picking run in the browser and the Node real mode. The interpreter and the Node model mode only check the
  calls.

## Exercises

1. Make a static floor and five dynamic balls in a row. Give ball *i* (1 to 5) a bounce of *i* / 5, and print each
   handle with its bounce.
2. Make a paddle: a flat box with a kinematic body. Move it 2 metres to the right with `PositionEntity`, and print its
   x.
3. Why does `Print CollisionSpeed(0)` stop a program that has not stepped yet?

## Solutions

### Exercise 1

The floor is handle 1, so the balls are 2 to 6:

```basic title="Solution 1: five bounces"
Dim floor As Integer = CreatePlane()
ScaleEntity floor, 20, 1, 20
AddBody floor, "static", "box"
Dim i As Integer
Dim ball As Integer
For i = 1 To 5
    ball = CreateSphere()
    PositionEntity ball, i - 3, 2, 0
    AddBody ball, "dynamic", "sphere"
    BodyMaterial ball, 0.5, i / 5
    Print "ball " & ball & " bounce " & i / 5
Next
```
```output
ball 2 bounce 0.2
ball 3 bounce 0.4
ball 4 bounce 0.6
ball 5 bounce 0.8
ball 6 bounce 1
```

### Exercise 2

A kinematic body goes where its entity goes:

```basic title="Solution 2: a kinematic paddle"
Dim paddle As Integer = CreateCube()
ScaleEntity paddle, 2, 0.3, 0.5
AddBody paddle, "kinematic", "box"
PositionEntity paddle, 2, 0, 0
Print "paddle x " & EntityX(paddle)
```
```output
paddle x 2
```

### Exercise 3

The contact list is empty, so index 0 is outside it, and the program stops with runtime error 9:

```basic runtime-error=9 title="Solution 3: an empty contact list"
Print CollisionSpeed(0)
```
````

- [ ] **Step 10: Write Chapter 44**

File: `documentation/wasbas-manual/en/44-3d-sound.md` (four-backtick outer fence)

````markdown
---
id: 3d-sound
title: Sound in a 3D world
summary: Play sounds from the place of an entity, let them follow it, choose the listener, and stop looping sounds.
---

In a 3D world, a sound comes from somewhere. An engine hums where the car is, and a door creaks on the left. WasBas
plays a sound from the place of an entity. The sound then follows the entity, and it gets quieter with the distance.
Your ears are the *listener*, which is the camera unless you choose another entity. This chapter builds on the sound
effects of chapter [[sound]].

> [!NOTE]
> Only the browser plays sound. The Node runtime has no speaker, and the interpreter and the Node model mode only
> check each call. The handbook has no sound files, so the examples that load one are shown without a run.

## Sounds from a place

```syntax
EmitSound *sound*, *entity* [, *volume*] [, *pitch*] [, *looped*]
```

`EmitSound` plays a sound that [[LoadSound]] has loaded, as a *positional voice* at the entity. The voice starts at
the entity's place in the world and moves with it in each `RenderWorld`. *volume* goes from 0 to 4 and *pitch* from 0.25
to 4, as for [[PlaySound]], and both are 1 when you leave them out. *looped* is `True` for a sound that repeats until
it is stopped, such as an engine. It is `False` when you leave it out.

A sound handle that names no loaded sound, or an entity that is not alive, raises runtime error 5. Positional voices
count towards the 32 voices that can play at once, together with the voices of `PlaySound`.

```basic no-run title="A humming car and its horn"
' The hum loops at the car; Space sounds the horn from the car's place
Dim hum As Integer = LoadSound("assets/hum.wav")
Dim horn As Integer = LoadSound("assets/horn.wav")
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 2, 10
Dim car As Integer = CreateCube()
EmitSound hum, car, 0.8, 1, True
Dim t As Double
Do
    t += DeltaTime()
    PositionEntity car, 8 * Sin(t), 0, 0
    If KeyHit(KEY_SPACE) Then EmitSound horn, car
    RenderWorld
    Flip
Loop
```

The `Entity` class has the member `Emit` for the same call, as in `car.Emit(horn)`.

## How loud a voice is

A voice plays at its full volume up to 3 metres from the listener. Beyond that, the volume is 3 divided by the distance
in metres, so it halves each time the distance doubles. From 200 metres on it stays at 1.5 % of the full volume. The
listener also hears from which side the sound comes, and whether it is in front or behind. The next program computes
the volume for a few distances:

```basic title="How loud a voice is at a distance"
' Full volume up to 3 metres, then 3 / distance, never lower than at 200 metres
Function Loudness(distance As Double) As Double
    Dim d As Double = distance
    If d < 3 Then d = 3
    If d > 200 Then d = 200
    Return 3 / d
End Function

Dim far() As Double = {1, 3, 6, 12, 30, 150}
Dim x As Double
For Each x In far
    Print x & " m: " & CLng(Loudness(x) * 100) & " %"
Next
```
```output
1 m: 100 %
3 m: 100 %
6 m: 50 %
12 m: 25 %
30 m: 10 %
150 m: 2 %
```

## The listener

```syntax
SoundListener *entity*
```

The listener hears from the place of an entity, facing its `-Z`, with its `+Y` up. Each `RenderWorld` moves the
listener there. At first, the listener is the camera of the last `RenderWorld`. `SoundListener` chooses another entity,
for example the player in a game where the camera follows from behind. `SoundListener 0` goes back to the camera. A
handle that is not alive raises runtime error 5. The `Camera3D` class has `Listen()` for the same call.

```basic title="Choosing the listener"
' The player listens; then the camera listens again
Dim cam As Integer = CreateCamera()
Dim player As Integer = CreatePivot()
SoundListener player
SoundListener 0
Print "the camera listens again"
```
```output
the camera listens again
```

## Stopping voices

- [[StopSound]] and [[FreeSound]] stop every voice of a sound, positional voices included.
- [[FreeEntity]] and [[ClearWorld]] stop the looping voices of the freed entities. Their short sounds play to the end
  at the last place of the entity.
- When the program ends normally, every looping voice stops. Short sounds play to their end.

## Impact sounds

The contacts of chapter [[physics]] make good impact sounds. Play one at the first entity of each contact, louder for
a faster impact:

```basic no-run title="A click for each impact"
' The volume grows with the speed of the impact
Dim clack As Integer = LoadSound("assets/clack.wav")
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 3, 8
LookAt cam, 0, 0, 0
Dim floor As Integer = CreatePlane()
ScaleEntity floor, 20, 1, 20
AddBody floor, "static", "box"
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 4, 0
AddBody ball, "dynamic", "sphere"
BodyMaterial ball, 0.5, 0.7
Dim i As Integer
Do
    PhysicsStep
    For i = 0 To CollisionCount() - 1
        If CollisionSpeed(i) > 0.5 Then EmitSound clack, CollisionA(i), CollisionSpeed(i) / 5
    Next
    RenderWorld
    Flip
Loop
```

A volume above 4 is played at 4, so a very hard impact needs no extra check.

## Common mistakes

### A sound handle of 0

0 never names a sound. Keep the handle that `LoadSound` returns:

```basic runtime-error=5 title="A sound that was never loaded"
' Mistake: effect is still 0
Dim box As Integer = CreateCube()
Dim effect As Integer
EmitSound effect, box
```

### A listener that was freed

```basic runtime-error=5 title="A freed listener"
' Mistake: the microphone no longer exists
Dim mic As Integer = CreatePivot()
FreeEntity mic
SoundListener mic
```

Call `SoundListener 0` before you free the listener, or choose another entity.

### A loop that never ends

A looping voice plays until something stops it. When the car leaves the game, free it or stop its sound. Otherwise the
hum stays where the car was last seen.

## Summary

- `EmitSound sound, entity [, volume] [, pitch] [, looped]` plays a sound at an entity, and the sound follows it.
- Full volume up to 3 metres, then 3 divided by the distance, down to 1.5 % at 200 metres.
- The listener is the camera of the last `RenderWorld`, or the entity of `SoundListener`. `SoundListener 0` goes back to
  the camera.
- `StopSound` and `FreeSound` stop positional voices too. `FreeEntity` and `ClearWorld` stop the looping ones, and so
  does the normal end of the program.
- Only the browser plays sound. The Node runtimes and the interpreter only check the calls.

## Exercises

1. How loud is a voice 4.5 metres from the listener, in whole percent? Compute it with a program.
2. Make four pivots 5 metres from the camera: in front, right, behind and left. Play a tick at each, one after another,
   half a second apart.

## Solutions

### Exercise 1

Beyond 3 metres, the volume is 3 divided by the distance:

```basic title="Solution 1: the volume at 4.5 metres"
Print "loudness " & CLng(3 / 4.5 * 100) & " %"
```
```output
loudness 67 %
```

### Exercise 2

The camera stands at (0, 0, 0) and faces `-Z`, so the ticks come from the front, the right, behind and the left:

```basic no-run title="Solution 2: ticks around the listener"
Dim tick As Integer = LoadSound("assets/tick.wav")
Dim cam As Integer = CreateCamera()
Dim marks(0 To 3) As Integer
Dim i As Integer
For i = 0 To 3
    marks(i) = CreatePivot()
Next
PositionEntity marks(0), 0, 0, -5
PositionEntity marks(1), 5, 0, 0
PositionEntity marks(2), 0, 0, 5
PositionEntity marks(3), -5, 0, 0
For i = 0 To 3
    EmitSound tick, marks(i)
    RenderWorld
    Flip
    Sleep 500
Next
```
````

- [ ] **Step 11: Generate the HTML handbook**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp npm run build:wasbas-manual -- --html-only && git status --short -- ui/wasbas-manual
```
Expected:
- The build prints `pending link …` lines for the targets of G2–G3 (for example `CreateCube`, `Entity`, `rt73`, `WB2501`, `WB6006`). It ends with `wasbas-manual: wrote ui/wasbas-manual (N files, M examples)`, where M is 57 higher than before.
- A build error names the file and line. Fix the Markdown there; never loosen the build.
- The status lists only paths under `ui/wasbas-manual/`. It includes four new files, `chapters/3d-scenes.html`, `chapters/3d-look.html`, `chapters/physics.html` and `chapters/3d-sound.html`, plus changed `toc.json`, `index.json`, `search.json`, `examples.json`, `build.json`, `chapters/welcome.html` and `chapters/compile-errors.html`.

Review before you go on:
- Run the command a second time. `git status --short -- ui/wasbas-manual` must list the same files, and `git diff --stat -- ui/wasbas-manual` must not change between the two runs (the build is deterministic).
- `git status --short` outside `ui/wasbas-manual`, `documentation/wasbas-manual`, `scripts/wasbas-manual/build.mjs` and `ui/css/wasbas-manual-content.css` shows no new change from this task. Foreign dirty files, such as `assets/minigolf/**`, stay untouched.

- [ ] **Step 12: Run the handbook checks**

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/manual -run '(?i)(TestExamples|TestFresh|TestCoverage)' -count=1 -v
```
Expected:
- `--- PASS: TestExamples`, `--- PASS: TestFresh` and `--- PASS: TestCoverage`.
- `TestCoverage` logs `coverage is partial: N of M names have no entry`, with the P6 builtins and classes among the first missing names.
- `TestFresh` may log the PDF warning (`… the PDF is stale`) while coverage is partial.
- If an example of chapters 41–44 fails, the message names its id (`3d-scenes-N`, `3d-look-N`, `physics-N`, `3d-sound-N`). Fix it as **Breaks and fixes** says, rebuild (Step 11) and rerun.

- [ ] **Step 13: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas): handbook Part V, 3D worlds (chapters 41-44)" -- documentation/wasbas-manual/manual.json documentation/wasbas-manual/en/01-welcome.md documentation/wasbas-manual/en/appendix/a-compile-errors.md documentation/wasbas-manual/en/41-3d-scenes.md documentation/wasbas-manual/en/42-3d-look.md documentation/wasbas-manual/en/43-physics.md documentation/wasbas-manual/en/44-3d-sound.md scripts/wasbas-manual/build.mjs ui/css/wasbas-manual-content.css $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected: detect-changes reports PARTIAL because of foreign dirty files. Note that in the report. The commit names the nine source paths and the generated `ui/wasbas-manual` files, and nothing else.

### Task G2a: Reference entries A to C, the class Camera3D, WB2501, WB6006 and error 73

This task adds 34 builtin entries, the class `Camera3D` with its 7 members, 2 compile-error entries and 1 runtime-error entry. It changes Markdown only.

**Files:**
- Modify: `documentation/wasbas-manual/en/ref/a.md`. Add 7 entries: AddBody, AddPoint, AddTriangle, AddVertex, Animate, AnimationCount, ApplyImpulse.
- Modify: `documentation/wasbas-manual/en/ref/b.md`. Add 3 entries: BodyDamping, BodyMaterial, BodySleeping.
- Modify: `documentation/wasbas-manual/en/ref/c.md`. Add the class Camera3D with 7 members, plus 24 entries: CameraFOV, CameraOrtho, CameraPick, CameraProject, CameraRange, ClearWorld, CollisionA, CollisionB, CollisionCount, CollisionSpeed, CopyEntity, CreateCamera, CreateCone, CreateCube, CreateCylinder, CreateEmitter, CreateLight, CreateMesh, CreatePivot, CreatePlane, CreatePoints, CreateSphere, CreateTexture, CreateTorus.
- Modify: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`. Change two rows of the code-range table and add the entries WB2501 and WB6006.
- Modify: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`. Change the intro sentence, add a table row, extend the causes of 52 and 53, and add the entry 73.
- Regenerate: `ui/wasbas-manual/**`.

**Minimal tests:** use the existing `TestExamples`, `TestFresh` and `TestCoverage` only. Add no tests. The task adds 65 examples:
- 41 `run` examples (2 of them have an output fence);
- 16 `runtime-error`;
- 2 `error`;
- 6 `no-run`.

Every `run` output is the value the interpreter's model gives. Each was checked against `internal/wasbas/host/g3d.go`, `g3dphys.go` and the conformance goldens. The real runtime prints the same, except where an example is `no-run`.

**Breaks and fixes:**
- **An example's output differs.** The interpreter's model is the reference.
  - First check the entry text against `internal/wasbas/host/g3d.go` or `g3dphys.go`.
  - If the text still holds, correct only the `output` fence, not the program.
  - If the model contradicts the text, stop and report. Do not change any Go or JS file.
- **The build reports `unknown builtin 'X' in {{signatures}}`.** The name has a typo. The names are in `internal/wasbas/builtins/g3d.go` and `phys.go`.
- **The build reports `#### headings are only allowed inside an entry`.** The `{#ref-…}` or `{#cls-…}` anchor of the `##` or `###` heading above is missing or misspelled.
- **An `error=WB2501` or `error=WB6006` example reports `the checker does not report …`.** The sema check sees only a string literal written directly in the builtin call. Keep the literal in the call.
- **`pending link` lines for names of G2b, G3a and G3b** (for example `PhysicsStep`, `Entity`, `LoadMesh`) are expected. Coverage stays partial until G4.
- **Cosmetic, no fix here.** The signature box shows the category as `3d` in lower case, because `capitalize` in `scripts/wasbas-manual/markdown.mjs` raises only the first character. This is recorded as CR-G3 in the self-review.

- [ ] **Step 1: Precondition**

Run:
```bash
git log --oneline -3 -- documentation/wasbas-manual/manual.json
git status --short -- documentation/wasbas-manual ui/wasbas-manual
```
Expected:
- The first command shows the G1 commit `docs(wasbas): handbook Part V, 3D worlds (chapters 41-44)`.
- The second command prints nothing.

If G1 is missing, stop: this task links to the chapter ids `3d-scenes`, `3d-look`, `physics` and `3d-sound`. If a path is dirty, stop and report it. Never stash or reset.

- [ ] **Step 2: Impact analysis**

This task edits Markdown only. It changes no function, class or method, so GitNexus `impact` does not apply. Do not edit any `.go`, `.js` or `.mjs` file in this task.

- [ ] **Step 3: Edit `ref/a.md`, first insert, before `And`**

Old:
```
## And {#ref-and}
```
New: the block below, then one blank line, then `## And {#ref-and}` unchanged.

````markdown
## AddBody {#ref-addbody}

{{signatures AddBody}}

Gives an entity a physics body. From then on [[PhysicsStep]] moves the entity, and other bodies collide with it. The
collider is measured from the entity's mesh at the moment of the call.

#### Parameters
- *entity* — the handle of a top-level entity with a shape: a primitive such as [[CreateCube]], a [[CreateMesh]] mesh
  or a model from [[LoadMesh]].
- *kind* — a `String`, in any case:
  - `"dynamic"` — gravity and collisions move the body, and [[ApplyImpulse]] and [[SetVelocity]] act on it;
  - `"static"` — the body never moves by itself, like a floor or a wall;
  - `"kinematic"` — the program moves the body with the transform builtins, and it pushes dynamic bodies aside.
- *shape* — a `String`: `"box"`, `"sphere"`, `"capsule"`, `"cylinder"`, `"cone"`, `"hull"` or `"mesh"`.
- *mass* — the mass in kilograms, a `Double` that defaults to 1. It must be greater than 0. Only a dynamic body uses
  it.

#### Errors
- Compile error [[WB2501]] when *kind* or *shape* is a string literal that is not one of the words above.
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist, already has a body or has a parent;
  when it is a pivot, camera, light, emitter, point cloud or [[FindChild]] child; when *kind* or *shape* is unknown;
  when *mass* is not greater than 0; and when a dynamic body asks for the shape `"mesh"`.
- In the browser, runtime error [[rt5]] also when the entity has no usable geometry, for example a [[CreateMesh]] mesh
  without triangles, or a `"hull"` of fewer than 4 points.

#### Remarks
- The collider follows the bounding box of the mesh, times the entity's scale at the time of the call:
  - `"box"` uses the half sizes of the box;
  - `"sphere"` uses the largest half size as its radius;
  - `"capsule"`, `"cylinder"` and `"cone"` stand upright along Y, with the larger of the X and Z half sizes as their
    radius;
  - `"hull"` wraps the vertices tightly, and `"mesh"` uses the triangles themselves.
- Every half size is at least 5 mm, so a [[CreatePlane]] floor becomes a slab 1 cm thick.
- Scale an entity before `AddBody`. A later [[ScaleEntity]] changes the picture but not the collider.
- A new body has friction 0.5, bounce 0 and no damping. [[BodyMaterial]] and [[BodyDamping]] change them.
- The body belongs to its entity. [[RemoveBody]] takes it away, and [[FreeEntity]] and [[ClearWorld]] free it with the
  entity.
- The interpreter and the Node model mode check every rule except the geometry, and record the body, but they do not
  simulate it. The chapter [[physics]] explains bodies step by step.

#### Example
```basic
' A dynamic ball above a static ground; a new body is awake
Dim ground As Integer = CreateCube()
ScaleEntity ground, 10, 0.2, 10
AddBody ground, "static", "box"
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 3, 0
AddBody ball, "dynamic", "sphere", 2
Print "ball resting: " & BodySleeping(ball)
```
```output
ball resting: False
```

```basic runtime-error=5
' A pivot has no shape, so it cannot have a body
Dim hub As Integer = CreatePivot()
AddBody hub, "dynamic", "box"
```

#### See also
[[RemoveBody]] · [[PhysicsStep]] · [[BodyMaterial]] · [[ApplyImpulse]] · [[physics]]

## AddPoint {#ref-addpoint}

{{signatures AddPoint}}

Adds one coloured point to a point cloud from [[CreatePoints]].

#### Parameters
- *points* — the handle of a point cloud.
- *x*, *y*, *z* — the position of the point in metres, in the cloud's own space.
- *color* — the colour of the point, for example from [[RGB]].

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *points* is not a live point cloud.
- Runtime error [[rt7]] (Out of memory) when the cloud already holds 200,000 points.

#### Remarks
- A point keeps the size in pixels that [[CreatePoints]] set, however near or far it is.
- The cloud is an entity. Move, turn or scale it, and its points follow.
- Points are not lit by the lights, and [[CameraPick]] never hits them.
- The interpreter and the Node model mode count the points and check the limit, but keep no positions.

#### Example
```basic
' A 10 by 10 grid of points, half a metre apart
Dim cloud As Integer = CreatePoints(3)
Dim total As Integer = 0
Dim i As Integer
Dim j As Integer
For i = 0 To 9
    For j = 0 To 9
        AddPoint cloud, i / 2, 0, j / 2, RGB(80, 180, 255)
        total += 1
    Next
Next
Print "points: " & total
```
```output
points: 100
```

#### See also
[[CreatePoints]] · [[CreateEmitter]] · [[3d-look]]

## AddTriangle {#ref-addtriangle}

{{signatures AddTriangle}}

Adds a triangle to a mesh from [[CreateMesh]]. Its corners are three vertex indexes that [[AddVertex]] returned.

#### Parameters
- *mesh* — the handle of a mesh from [[CreateMesh]].
- *a*, *b*, *c* — the indexes of the three corners, each from 0 to the number of vertices minus 1.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *mesh* is not a live [[CreateMesh]] mesh. A primitive or a loaded
  model is not one.
- Runtime error [[rt9]] (Subscript out of range) when an index is below 0 or not yet a vertex of the mesh.
- Runtime error [[rt7]] (Out of memory) when the mesh already has 2,000,000 triangles.

#### Remarks
- The front of a triangle is the side from which *a*, *b*, *c* run counter-clockwise. A built mesh shows only the
  front, so a triangle seen from behind is invisible. Swap two indexes to turn it round.
- The normals come from the triangles, so lighting works without extra data. Triangles that share an index are shaded
  smoothly across their common corner.
- The triangle appears at the next [[RenderWorld]].

#### Example
```basic
' One triangle that faces +Z: its corners run counter-clockwise seen from there
Dim tri As Integer = CreateMesh()
Dim a As Integer = AddVertex(tri, 0, 0, 0)
Dim b As Integer = AddVertex(tri, 1, 0, 0)
Dim c As Integer = AddVertex(tri, 0, 1, 0)
AddTriangle tri, a, b, c
Print "corners: " & a & ", " & b & ", " & c
```
```output
corners: 0, 1, 2
```

```basic runtime-error=9
' The mesh has the vertices 0, 1 and 2, so index 3 does not exist
Dim tri As Integer = CreateMesh()
Print "vertices " & AddVertex(tri, 0, 0, 0) & " " & AddVertex(tri, 1, 0, 0) & " " & AddVertex(tri, 0, 1, 0)
AddTriangle tri, 0, 1, 3
```

#### See also
[[AddVertex]] · [[VertexColor]] · [[CreateMesh]] · [[3d-scenes]]

## AddVertex {#ref-addvertex}

{{signatures AddVertex}}

Adds a corner point to a mesh from [[CreateMesh]] and returns its index. [[AddTriangle]] joins three indexes into a
triangle.

#### Parameters
- *mesh* — the handle of a mesh from [[CreateMesh]].
- *x*, *y*, *z* — the position in metres, in the mesh's own space.
- *u*, *v* — the texture coordinates, `Double` values that default to 0. 0, 0 is the bottom left corner of a texture,
  and 1, 1 is the top right corner.

#### Returns
An `Integer`: the index of the new vertex. The first vertex is 0, the next is 1, and so on.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *mesh* is not a live [[CreateMesh]] mesh.
- Runtime error [[rt7]] (Out of memory) when the mesh already has 1,000,000 vertices.

#### Remarks
- A new vertex is white. [[VertexColor]] gives it a colour, and [[EntityColor]] tints the whole mesh on top.
- Add a corner once and use its index in several triangles. The triangles then share the corner.

#### Example
```basic
' A square from four vertices and two triangles
Dim quad As Integer = CreateMesh()
Dim a As Integer = AddVertex(quad, 0, 0, 0, 0, 0)
Dim b As Integer = AddVertex(quad, 1, 0, 0, 1, 0)
Dim c As Integer = AddVertex(quad, 1, 1, 0, 1, 1)
Dim d As Integer = AddVertex(quad, 0, 1, 0, 0, 1)
AddTriangle quad, a, b, c
AddTriangle quad, a, c, d
Print "indexes: " & a & " " & b & " " & c & " " & d
```
```output
indexes: 0 1 2 3
```

```basic runtime-error=5
' A cube is a primitive, not a CreateMesh mesh
Dim cube As Integer = CreateCube()
Print AddVertex(cube, 0, 0, 0)
```

#### See also
[[AddTriangle]] · [[VertexColor]] · [[CreateMesh]] · [[TextureRepeat]]
````

- [ ] **Step 4: Edit `ref/a.md`, second insert, before `As`**

Old:
```
## As {#ref-as}
```
New: the block below, then one blank line, then `## As {#ref-as}` unchanged.

````markdown
## Animate {#ref-animate}

{{signatures Animate}}

Plays one animation clip of a model from [[LoadMesh]] in a loop, or stops it.

#### Parameters
- *entity* — the handle of the model.
- *clip* — the number of the clip, from 0 to [[AnimationCount]] minus 1, or -1 to stop the clip that plays.
- *speed* — the playing speed, a `Double` that defaults to 1. 2 plays twice as fast, and 0 holds the current pose.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or *clip* is below -1.

#### Remarks
- One clip plays at a time. A new clip replaces the one that plays and starts from its beginning.
- `Animate` with the clip that already plays changes only its speed; the clip does not restart.
- A clip number past the last clip is ignored, so `Animate` on a primitive does nothing.
- The clip moves on in each [[RenderWorld]], by the time of the last frame.
- A [[CopyEntity]] copy of a skinned model keeps its skin bound to the bones of the original. This is a known limit:
  the copy's own clips do not move it. Load the model a second time for a second animated figure.
- The interpreter and the Node model mode check the arguments but play nothing.

#### Example
```basic
' A primitive has no clips: AnimationCount is 0 and Animate ignores clip 0
Dim cube As Integer = CreateCube()
Print "clips: " & AnimationCount(cube)
Animate cube, 0
Print "nothing to play"
```
```output
clips: 0
nothing to play
```

```basic no-run
' Play the first clip of a model at half speed
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 1.5, 4
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -45, 30, 0
Dim robot As Integer = LoadMesh("assets/robot.glb")
If AnimationCount(robot) > 0 Then Animate robot, 0, 0.5
Do
    RenderWorld
    Flip
Loop
```

#### See also
[[AnimationCount]] · [[LoadMesh]] · [[3d-look]]

## AnimationCount {#ref-animationcount}

{{signatures AnimationCount}}

Returns the number of animation clips of a model from [[LoadMesh]].

#### Parameters
- *entity* — the handle of an entity.

#### Returns
An `Integer`: the number of clips. It is 0 for an entity without clips, such as a primitive or a pivot.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The clips are numbered from 0, in the order of the model file. [[Animate]] plays them.
- A [[CopyEntity]] copy of a model has the same clips.
- In the interpreter and the Node model mode `AnimationCount` is always 0, since they do not read model files.

#### Example
```basic
' A pivot and a cube have no clips
Print "pivot: " & AnimationCount(CreatePivot()) & ", cube: " & AnimationCount(CreateCube())
```
```output
pivot: 0, cube: 0
```

#### See also
[[Animate]] · [[LoadMesh]] · [[CopyEntity]]

## ApplyImpulse {#ref-applyimpulse}

{{signatures ApplyImpulse}}

Gives a dynamic body a push at its centre. The push is an impulse along the world axes.

#### Parameters
- *entity* — the handle of an entity with a body.
- *x*, *y*, *z* — the impulse along the world X, Y and Z axes, `Double` values in newton seconds (kilogram metres per
  second).

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity has no body.

#### Remarks
- The speed changes by the impulse divided by the mass. An impulse of 5 adds 5 m/s to a body of 1 kg, and 1 m/s to a
  body of 5 kg.
- The push acts at the centre, so it does not make the body spin.
- A static or kinematic body ignores the push. A sleeping body wakes up.
- To set a speed directly, use [[SetVelocity]].
- In the interpreter and the Node model mode the push has no effect. They only check that the entity has a body.

#### Example
```basic no-run
' Press Space to make the ball jump
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 3, 8
LookAt cam, 0, 1, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -50, 30, 0
Dim ground As Integer = CreateCube()
ScaleEntity ground, 10, 0.2, 10
AddBody ground, "static", "box"
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 2, 0
AddBody ball, "dynamic", "sphere"
Do
    If KeyHit(KEY_SPACE) Then ApplyImpulse ball, 0, 5, 0
    PhysicsStep
    RenderWorld
    Flip
Loop
```

```basic runtime-error=5
' The cube has no body to push
Dim cube As Integer = CreateCube()
ApplyImpulse cube, 0, 5, 0
```

#### See also
[[SetVelocity]] · [[AddBody]] · [[PhysicsStep]] · [[physics]]
````

The front matter of `a.md` stays as it is: the file still runs from Abs to Atn.

- [ ] **Step 5: Edit `ref/b.md`, before `Boolean`**

Old:
```
## Boolean {#ref-boolean}
```
New: the block below, then one blank line, then `## Boolean {#ref-boolean}` unchanged.

````markdown
## BodyDamping {#ref-bodydamping}

{{signatures BodyDamping}}

Sets how fast a body loses its speed and its spin by itself, as if it moved through air or water.

#### Parameters
- *entity* — the handle of an entity with a body.
- *linear* — how fast the speed fades, a `Double` of 0 or more. 0, the default, keeps the speed.
- *angular* — how fast the spin fades, a `Double` of 0 or more. 0, the default, keeps the spin.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity has no body, or when *linear* or *angular* is below 0.

#### Remarks
- With a damping of 1, a body keeps about a third of its speed after one second. With 5, it stops within a second.
- Damping also works against gravity, so a damped body falls more slowly.
- The interpreter and the Node model mode check the values but do not simulate.

#### Example
```basic
' A crate in water: it slows down fast and hardly spins
Dim crate As Integer = CreateCube()
AddBody crate, "dynamic", "box", 5
BodyDamping crate, 2, 4
Print "crate " & crate & " is damped"
```
```output
crate 1 is damped
```

```basic runtime-error=5
' Damping cannot be negative
Dim crate As Integer = CreateCube()
AddBody crate, "dynamic", "box"
BodyDamping crate, -1, 0
```

#### See also
[[BodyMaterial]] · [[AddBody]] · [[SetVelocity]] · [[physics]]

## BodyMaterial {#ref-bodymaterial}

{{signatures BodyMaterial}}

Sets the friction and the bounce of a body.

#### Parameters
- *entity* — the handle of an entity with a body.
- *friction* — a `Double` of 0 or more. 0 is like ice, the default 0.5 is like wood on wood, and 1 or more grips well.
- *bounce* — a `Double` of 0 or more. 0, the default, does not bounce; 1 bounces back with almost all of the speed.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity has no body, or when *friction* or *bounce* is below
  0.

#### Remarks
- Where two bodies touch, the average of their two values counts. A ball with bounce 1 on a floor with bounce 0 comes
  back with half its speed.
- A bounce above 1 adds speed at every contact, so the body bounces higher and higher.
- Every kind of body has a material, so a static floor can be made slippery too.
- The interpreter and the Node model mode check the values but do not simulate.

#### Example
```basic
' A rubber ball on an icy floor
Dim ice As Integer = CreateCube()
ScaleEntity ice, 10, 0.2, 10
AddBody ice, "static", "box"
BodyMaterial ice, 0.02, 0.5
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 2, 0
AddBody ball, "dynamic", "sphere"
BodyMaterial ball, 0.8, 0.9
Print "materials set"
```
```output
materials set
```

#### See also
[[BodyDamping]] · [[AddBody]] · [[CollisionSpeed]] · [[physics]]

## BodySleeping {#ref-bodysleeping}

{{signatures BodySleeping}}

Returns `True` when a body has come to rest. The physics engine then stops moving it until something wakes it.

#### Parameters
- *entity* — the handle of an entity with a body.

#### Returns
A `Boolean`. A static body always counts as resting.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity has no body.

#### Remarks
- A dynamic body falls asleep after it has lain still for a short time. A push, a new speed, a move with a transform
  builtin, a new gravity or a collision wakes it.
- A game can use it to wait until a thrown dice or a stack of crates has settled.
- The interpreter and the Node model mode always return `False`.

#### Example
```basic
' A new dynamic body is awake
Dim dice As Integer = CreateCube()
AddBody dice, "dynamic", "box"
Print "settled: " & BodySleeping(dice)
```
```output
settled: False
```

#### See also
[[AddBody]] · [[PhysicsStep]] · [[ApplyImpulse]] · [[physics]]
````

The front matter of `b.md` stays as it is: Beep to ByVal.

- [ ] **Step 6: Edit `ref/c.md`, first insert, before `CameraOff`**

Old:
```
## CameraOff {#ref-cameraoff}
```
New: the block below, then one blank line, then `## CameraOff {#ref-cameraoff}` unchanged.

````markdown
## Camera3D {#cls-camera3d}

*Class*

```syntax
Dim *name* As New Camera3D([*fov*])
```

A `Camera3D` holds the handle of a camera entity. It inherits every member of [[Entity]], so `Position`, `Turn` and
`Face` move and turn the camera. It adds the camera members below, and each of them calls one builtin. `Camera3D` is
part of the prelude, so a program uses it without an `Import`.

| Member | Builtin |
|---|---|
| `New` | [[CreateCamera]] |
| `Zoom` | [[CameraFOV]] |
| `Range` | [[CameraRange]] |
| `Ortho` | [[CameraOrtho]] |
| `Pick` | [[CameraPick]] |
| `Render` | [[RenderWorld]] |
| `Listen` | [[SoundListener]] |

#### Remarks
- The camera looks along its own -Z axis, as every entity faces -Z.
- The members raise the errors of their builtins.
- `Handle` gives the camera's handle to builtins that have no member, such as [[CameraProject]].
- The chapter [[3d-scenes]] shows the class at work.

#### Example
```basic
' A camera object: zoom, range, place and aim
Dim cam As New Camera3D(75)
cam.Zoom(50)
cam.Range(0.1, 500)
cam.Position(0, 2, 6)
cam.Face(0, 0, 0)
Print "camera " & cam.Handle & " at z " & cam.Z
```
```output
camera 1 at z 6
```

#### See also
[[Entity]] · [[CreateCamera]] · [[RenderWorld]] · [[3d-scenes]]

### Camera3D.New {#cls-camera3d-new}

```syntax
New Camera3D([*fov*])
```

The constructor. It creates a perspective camera with [[CreateCamera]].

#### Parameters
- *fov* — the vertical field of view in degrees, a `Double` from 1 to 179 that defaults to 60.

#### Returns
The new `Camera3D`.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *fov* is outside 1 to 179.

#### Remarks
- [[RenderWorld]] without a camera argument draws through the newest live camera.

#### Example
```basic
' Each camera is a new entity with its own handle
Dim wide As New Camera3D()
Dim tele As New Camera3D(20)
Print "handles: " & wide.Handle & ", " & tele.Handle
```
```output
handles: 1, 2
```

#### See also
[[Camera3D]] · [[CreateCamera]]

### Camera3D.Zoom {#cls-camera3d-zoom}

```syntax
*camera*.Zoom(*fov*)
```

Sets the vertical field of view with [[CameraFOV]]. A smaller angle zooms in.

#### Parameters
- *fov* — the angle in degrees, a `Double` from 1 to 179.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *fov* is outside 1 to 179.

#### Example
```basic
' Zoom in from 60 to 30 degrees
Dim cam As New Camera3D()
cam.Zoom(30)
Print "zoomed in"
```
```output
zoomed in
```

#### See also
[[Camera3D]] · [[CameraFOV]]

### Camera3D.Range {#cls-camera3d-range}

```syntax
*camera*.Range(*near*, *far*)
```

Sets the nearest and the farthest distance that the camera draws, with [[CameraRange]].

#### Parameters
- *near* — the nearest distance in metres, a `Double` greater than 0.
- *far* — the farthest distance in metres, a `Double` greater than *near*.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *near* is not greater than 0 or *far* is not greater than *near*.

#### Example
```basic runtime-error=5
' far must lie beyond near
Dim cam As New Camera3D()
cam.Range(0.5, 2000)
Print "range 0.5 to 2000 m"
cam.Range(10, 10)
```
```output
range 0.5 to 2000 m
```

#### See also
[[Camera3D]] · [[CameraRange]]

### Camera3D.Ortho {#cls-camera3d-ortho}

```syntax
*camera*.Ortho(*height*)
```

Makes the camera orthographic with [[CameraOrtho]]: far things look as large as near ones.

#### Parameters
- *height* — the height of the view in metres, a `Double` of 0 or more. 0 makes the camera perspective again.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *height* is below 0.

#### Example
```basic
' A map view 20 m high, looking straight down
Dim cam As New Camera3D()
cam.Position(0, 30, 0)
cam.Rotate(-90, 0, 0)
cam.Ortho(20)
Print "map view from " & cam.Y & " m"
```
```output
map view from 30 m
```

#### See also
[[Camera3D]] · [[CameraOrtho]]

### Camera3D.Pick {#cls-camera3d-pick}

```syntax
*camera*.Pick(*x*, *y*)
```

Returns the entity under the screen point *x*, *y* as the camera sees it, or 0. It calls [[CameraPick]].

#### Parameters
- *x*, *y* — the point in pixels of the graphics screen, `Double` values, such as `MouseX()` and `MouseY()`.

#### Returns
An `Integer`: the handle of the entity that was hit, or 0. [[PickedX]], [[PickedY]] and [[PickedZ]] give the point
that was hit.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the camera was freed.

#### Remarks
- The interpreter and the Node model mode always return 0.

#### Example
```basic
' An empty world: the pick hits nothing
Dim cam As New Camera3D()
Print "hit: " & cam.Pick(320, 180)
```
```output
hit: 0
```

#### See also
[[Camera3D]] · [[CameraPick]] · [[PickedEntity]]

### Camera3D.Render {#cls-camera3d-render}

```syntax
*camera*.Render()
```

Draws the 3D world through this camera. It calls [[RenderWorld]].

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the camera was freed.

#### Remarks
- Call `Render` once in each frame: after the moves of the frame, before the 2D drawing that belongs on top, and
  before `Flip`.
- With two cameras, `Render` chooses the one that draws, whichever camera is the newest.

#### Example
```basic no-run
' A turning cube, drawn through a Camera3D
Dim cam As New Camera3D()
cam.Position(0, 1, 4)
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -45, 30, 0
Dim cube As Integer = CreateCube()
Do
    TurnEntity cube, 0, 60 * DeltaTime, 0
    cam.Render()
    Flip
Loop
```

#### See also
[[Camera3D]] · [[RenderWorld]]

### Camera3D.Listen {#cls-camera3d-listen}

```syntax
*camera*.Listen()
```

Makes the positional sounds heard from this camera. It calls [[SoundListener]].

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the camera was freed.

#### Remarks
- Without `Listen`, the listener is the camera of the last [[RenderWorld]], which is what most games want.
- `SoundListener 0` returns to that default.

#### Example
```basic
' Hear the world from the camera, even before the first frame
Dim cam As New Camera3D()
cam.Listen()
Print "listening from camera " & cam.Handle
```
```output
listening from camera 1
```

#### See also
[[Camera3D]] · [[SoundListener]] · [[EmitSound]] · [[3d-sound]]

## CameraFOV {#ref-camerafov}

{{signatures CameraFOV}}

Sets the vertical field of view of a camera: the angle from the bottom edge to the top edge of the picture.

#### Parameters
- *camera* — the handle of a camera.
- *fov* — the angle in degrees, a `Double` from 1 to 179.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *camera* is not a live camera or *fov* is outside 1 to 179.

#### Remarks
- A small angle zooms in, like a telephoto lens. A large one shows more, like a wide-angle lens. 50 to 75 degrees
  looks natural.
- The horizontal angle follows from the shape of the graphics screen.
- An orthographic camera ([[CameraOrtho]]) keeps the angle and uses it again when it turns perspective.

#### Example
```basic
' Zoom from the default 60 degrees to 30
Dim cam As Integer = CreateCamera()
CameraFOV cam, 30
Print "camera " & cam & " zoomed"
```
```output
camera 1 zoomed
```

```basic runtime-error=5
' 180 degrees is outside the allowed angles
Dim cam As Integer = CreateCamera()
CameraFOV cam, 180
```

#### See also
[[CreateCamera]] · [[CameraOrtho]] · [[CameraRange]] · [[3d-scenes]]
````

- [ ] **Step 7: Edit `ref/c.md`, second insert, before `Case`**

Old:
```
## Case {#ref-case}
```
New: the block below, then one blank line, then `## Case {#ref-case}` unchanged.

````markdown
## CameraOrtho {#ref-cameraortho}

{{signatures CameraOrtho}}

Makes a camera orthographic: things far away look as large as things near by, as on a map or a plan. A height of 0
makes the camera perspective again.

#### Parameters
- *camera* — the handle of a camera.
- *height* — the height of the view in metres, a `Double` of 0 or more. The width follows from the shape of the
  graphics screen.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *camera* is not a live camera or *height* is below 0.

#### Remarks
- Strategy games and puzzles often use an orthographic camera that looks down at an angle.
- The camera still looks along its -Z axis. Turn it with the transform builtins as usual.

#### Example
```basic
' A view 20 m high, looking straight down
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 30, 0
RotateEntity cam, -90, 0, 0
CameraOrtho cam, 20
Print "pitch: " & CLng(EntityPitch(cam))
```
```output
pitch: -90
```

#### See also
[[CameraFOV]] · [[Camera3D.Ortho]] · [[CreateCamera]]

## CameraPick {#ref-camerapick}

{{signatures CameraPick}}

Returns the entity under the screen point *x*, *y*, as a camera sees it. This is how a program finds what the mouse
points at.

#### Parameters
- *camera* — the handle of a camera.
- *x*, *y* — the point in pixels of the graphics screen, `Double` values. 0, 0 is the top left corner.

#### Returns
An `Integer`: the handle of the nearest entity that was hit, or 0 when nothing was hit.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *camera* is not a live camera.

#### Remarks
- Only visible meshes that can be picked are hit. [[EntityPickable]] turns picking off for an entity and for the
  meshes below it, down to the next entity with a handle. Emitters and point clouds are never hit.
- A hit on a part without its own handle, such as a mesh inside a loaded model, returns the nearest entity above it
  that has a handle: a [[FindChild]] child, or else the model.
- [[PickedEntity]] gives the same handle again, and [[PickedX]], [[PickedY]] and [[PickedZ]] give the world point
  that was hit. Each `CameraPick` replaces them.
- The interpreter and the Node model mode always return 0.

#### Example
```basic no-run
' Click a cube to colour it red
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 0, 6
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -45, 30, 0
Dim cube As Integer
Dim i As Integer
For i = 0 To 2
    cube = CreateCube()
    PositionEntity cube, i * 2 - 2, 0, 0
Next
Dim hit As Integer
Do
    If MouseHit(1) Then
        hit = CameraPick(cam, MouseX(), MouseY())
        If hit <> 0 Then EntityColor hit, RGB(255, 60, 60)
    End If
    RenderWorld
    Flip
Loop
```

#### See also
[[PickedEntity]] · [[EntityPickable]] · [[CameraProject]] · [[physics]]

## CameraProject {#ref-cameraproject}

{{signatures CameraProject}}

Works out where the world point *x*, *y*, *z* appears on the graphics screen, as a camera sees it. [[ProjectedX]] and
[[ProjectedY]] then return that screen point.

#### Parameters
- *camera* — the handle of a camera.
- *x*, *y*, *z* — the world point in metres.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *camera* is not a live camera.

#### Remarks
- The result is in pixels of the graphics screen, with 0, 0 at the top left corner, as for the 2D drawing commands.
- A point behind the camera gives -1, -1. A point in front of the camera but outside its view gives a point outside
  the screen.
- Use it to draw a name or a health bar over an entity: project the entity's position, then draw in 2D after
  [[RenderWorld]].
- The interpreter and the Node model mode give 0, 0.

#### Example
```basic no-run
' A label that floats above a moving cube
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 1, 5
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -45, 30, 0
Dim cube As Integer = CreateCube()
Dim t As Double = 0
Do
    t += DeltaTime
    PositionEntity cube, Sin(t) * 2, 0, 0
    RenderWorld
    CameraProject cam, EntityX(cube), EntityY(cube) + 0.8, EntityZ(cube)
    If ProjectedX() >= 0 Then DrawText ProjectedX() - 16, ProjectedY(), "cube"
    Flip
Loop
```

#### See also
[[ProjectedX]] · [[ProjectedY]] · [[CameraPick]] · [[DrawText]] · [[3d-scenes]]

## CameraRange {#ref-camerarange}

{{signatures CameraRange}}

Sets the nearest and the farthest distance that a camera draws. Things nearer than *near* or farther than *far* are
cut away.

#### Parameters
- *camera* — the handle of a camera.
- *near* — the nearest distance in metres, a `Double` greater than 0. A new camera uses 0.1.
- *far* — the farthest distance in metres, a `Double` greater than *near*. A new camera uses 1000.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *camera* is not a live camera, when *near* is not greater than 0,
  or when *far* is not greater than *near*.

#### Remarks
- Keep *near* as large as the scene allows. A very small *near* together with a large *far* makes distant surfaces
  flicker where they overlap.
- [[WorldFog]] can hide the far edge, so that the world fades out instead of ending sharply.

#### Example
```basic
' A large landscape: draw from half a metre up to 5 km
Dim cam As Integer = CreateCamera()
CameraRange cam, 0.5, 5000
Print "camera " & cam & " sees 5 km far"
```
```output
camera 1 sees 5 km far
```

```basic runtime-error=5
' far must be larger than near
Dim cam As Integer = CreateCamera()
CameraRange cam, 10, 5
```

#### See also
[[CameraFOV]] · [[CreateCamera]] · [[WorldFog]] · [[3d-scenes]]
````

- [ ] **Step 8: Edit `ref/c.md`, third insert, before `CLng`**

Old:
```
## CLng {#ref-clng}
```
New: the block below, then one blank line, then `## CLng {#ref-clng}` unchanged.

````markdown
## ClearWorld {#ref-clearworld}

{{signatures ClearWorld}}

Frees every entity and every texture of the 3D world at once, with their bodies and their looping sounds. Use it to
leave one level and build the next.

#### Parameters
None.

#### Errors
None.

#### Remarks
- Every old handle becomes invalid, and using one raises runtime error [[rt5]].
- The handle counters go on: the first entity after `ClearWorld` does not get handle 1 again.
- The world settings stay: the clear colour, fog, sky, sun, shadows, exposure and bloom. Images from [[CreateImage]]
  and loaded sounds stay too.
- Looping sounds of [[EmitSound]] stop. One-shot sounds play to their end.

#### Example
```basic
' Handles go on after ClearWorld
Dim a As Integer = CreateCube()
Dim b As Integer = CreateSphere()
ClearWorld
Dim c As Integer = CreateCube()
Print "before: " & a & ", " & b & "; after: " & c
```
```output
before: 1, 2; after: 3
```

```basic runtime-error=5
' The old handle is gone after ClearWorld
Dim cube As Integer = CreateCube()
ClearWorld
ShowEntity cube
```

#### See also
[[FreeEntity]] · [[FreeTexture]] · [[3d-scenes]]
````

- [ ] **Step 9: Edit `ref/c.md`, fourth insert, before `Color`**

Old:
```
## Color {#ref-color}
```
New: the block below, then one blank line, then `## Color {#ref-color}` unchanged.

````markdown
## CollisionA {#ref-collisiona}

{{signatures CollisionA}}

Returns the first entity of a collision that started in the last [[PhysicsStep]].

#### Parameters
- *index* — the number of the collision, from 0 to [[CollisionCount]] minus 1.

#### Returns
An `Integer`: the handle of one of the two entities that touched. [[CollisionB]] returns the other one.

#### Errors
- Runtime error [[rt9]] (Subscript out of range) when *index* is outside 0 to `CollisionCount() - 1`.

#### Remarks
- Which entity is A and which is B is not fixed. Test both, as the example of [[CollisionCount]] does.
- The interpreter and the Node model mode have no collisions, so every index raises 9 there.

#### Example
```basic runtime-error=9
' Without a PhysicsStep there are no collisions, so index 0 does not exist
Print "collisions: " & CollisionCount()
Print CollisionA(0)
```
```output
collisions: 0
```

#### See also
[[CollisionB]] · [[CollisionCount]] · [[CollisionSpeed]] · [[physics]]

## CollisionB {#ref-collisionb}

{{signatures CollisionB}}

Returns the second entity of a collision that started in the last [[PhysicsStep]].

#### Parameters
- *index* — the number of the collision, from 0 to [[CollisionCount]] minus 1.

#### Returns
An `Integer`: the handle of the other entity of the collision. [[CollisionA]] returns the first one.

#### Errors
- Runtime error [[rt9]] (Subscript out of range) when *index* is outside 0 to `CollisionCount() - 1`.

#### Remarks
- Which entity is A and which is B is not fixed, so test both.
- The interpreter and the Node model mode have no collisions, so every index raises 9 there.

#### Example
```basic runtime-error=9
' A collision number is never negative
Print CollisionB(-1)
```

#### See also
[[CollisionA]] · [[CollisionCount]] · [[CollisionSpeed]] · [[physics]]

## CollisionCount {#ref-collisioncount}

{{signatures CollisionCount}}

Returns the number of collisions that started in the last [[PhysicsStep]].

#### Parameters
None.

#### Returns
An `Integer` from 0 to 64.

#### Errors
None.

#### Remarks
- A collision counts once, in the step in which two bodies begin to touch. Bodies that keep touching, such as a box
  that rests on the floor, do not count again until they part and meet again.
- One step reports at most 64 collisions. Any further collisions of that step are dropped.
- Each `PhysicsStep` replaces the list, so read it right after the step.
- [[CollisionA]], [[CollisionB]] and [[CollisionSpeed]] describe each collision.
- The interpreter and the Node model mode always return 0.

#### Example
```basic
' Before the first PhysicsStep there are no collisions
Print "collisions: " & CollisionCount()
```
```output
collisions: 0
```

```basic no-run
' Print each time the ball lands on the ground
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 2, 8
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -50, 30, 0
Dim ground As Integer = CreateCube()
ScaleEntity ground, 10, 0.2, 10
AddBody ground, "static", "box"
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 4, 0
AddBody ball, "dynamic", "sphere"
BodyMaterial ball, 0.5, 0.7
Dim i As Integer
Do
    PhysicsStep
    For i = 0 To CollisionCount() - 1
        If CollisionA(i) = ball OrElse CollisionB(i) = ball Then
            Print "landed at " & CLng(CollisionSpeed(i) * 10) / 10 & " m/s"
        End If
    Next
    RenderWorld
    Flip
Loop
```

#### See also
[[CollisionA]] · [[CollisionSpeed]] · [[PhysicsStep]] · [[physics]]

## CollisionSpeed {#ref-collisionspeed}

{{signatures CollisionSpeed}}

Returns how fast the two entities of a collision moved against each other when they met, in metres per second.

#### Parameters
- *index* — the number of the collision, from 0 to [[CollisionCount]] minus 1.

#### Returns
A `Double` of 0 or more: the length of the difference of the two velocities just before the step.

#### Errors
- Runtime error [[rt9]] (Subscript out of range) when *index* is outside 0 to `CollisionCount() - 1`.

#### Remarks
- A static body and a sleeping body count as standing still.
- Use the speed to choose how loud an impact sound is, and to ignore gentle touches. The chapter [[3d-sound]] shows
  this with [[EmitSound]].
- The interpreter and the Node model mode have no collisions, so every index raises 9 there.

#### Example
```basic runtime-error=9
' There is no collision 0 before the first PhysicsStep
Print CollisionSpeed(0)
```

#### See also
[[CollisionCount]] · [[CollisionA]] · [[BodyMaterial]] · [[3d-sound]]
````

- [ ] **Step 10: Edit `ref/c.md`, fifth insert, before `Cos`**

Old:
```
## Cos {#ref-cos}
```
New: the block below, then one blank line, then `## Cos {#ref-cos}` unchanged.

````markdown
## CopyEntity {#ref-copyentity}

{{signatures CopyEntity}}

Copies an entity with everything below it and returns the handle of the copy. The copy is a new top-level entity.

#### Parameters
- *entity* — the handle of a pivot, a mesh, a model or a [[FindChild]] child.

#### Returns
An `Integer`: the handle of the copy.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist, or is a camera, a light, an emitter or
  a point cloud.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- The copy starts with the local position, rotation, scale and visibility of the original, and with its pickable
  setting. It hangs below the world even when the original has a parent, so the copy of a child can appear in
  another place.
- The entities below the original are copied too, but the copies below get no handles. Use [[FindChild]] on the copy
  to reach them.
- Copy and original share their geometry, which saves memory. They also share their materials until either one
  changes its look with a builtin such as [[EntityColor]]; from then on each has its own.
- A copy of a [[CreateMesh]] mesh is a plain mesh, so [[AddVertex]] does not work on it. A copy of a child is a model.
- The copy has no body and plays no sound. It has the animation clips of the original. A copy of a skinned model
  keeps its skin bound to the bones of the original. This is a known limit: load the model again for a second
  animated figure.

#### Example
```basic
' A row of five trees from one original
Dim tree As Integer = CreateCone()
PositionEntity tree, 0, 0.5, -3
RotateEntity tree, 0, 30, 0
Dim i As Integer
Dim twin As Integer
For i = 1 To 4
    twin = CopyEntity(tree)
    TranslateEntity twin, i * 2, 0, 0
Next
Print "last copy " & twin & " at x " & EntityX(twin) & ", yaw " & CLng(EntityYaw(twin))
```
```output
last copy 5 at x 8, yaw 30
```

```basic runtime-error=5
' A camera cannot be copied
Dim cam As Integer = CreateCamera()
Print CopyEntity(cam)
```

#### See also
[[FreeEntity]] · [[FindChild]] · [[LoadMesh]] · [[3d-look]]
````

- [ ] **Step 11: Edit `ref/c.md`, sixth insert, before `CreateImage`**

Old:
```
## CreateImage {#ref-createimage}
```
New: the block below, then one blank line, then `## CreateImage {#ref-createimage}` unchanged.

````markdown
## CreateCamera {#ref-createcamera}

{{signatures CreateCamera}}

Creates a perspective camera and returns its handle. A camera is an entity: place it and turn it like any other.

#### Parameters
- *fov* — the vertical field of view in degrees, a `Double` from 1 to 179 that defaults to 60.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *fov* is outside 1 to 179.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- A new camera stands at 0, 0, 0 and looks along -Z, as every entity faces -Z. It draws from 0.1 m to 1000 m, and
  [[CameraRange]] changes that.
- [[RenderWorld]] without a camera argument draws through the newest live camera.
- The camera of the last `RenderWorld` is also the default listener for positional sound.
- [[Camera3D]] wraps a camera in a class.

#### Example
```basic
' A camera 5 m in front of the origin, looking at it along -Z
Dim cam As Integer = CreateCamera(70)
PositionEntity cam, 0, 0, 5
Print "camera " & cam & " at z " & EntityZ(cam)
```
```output
camera 1 at z 5
```

#### See also
[[RenderWorld]] · [[CameraFOV]] · [[Camera3D]] · [[3d-scenes]]

## CreateCone {#ref-createcone}

{{signatures CreateCone}}

Creates a cone 1 m high, with a round base 1 m across, and returns its handle. The tip points up (+Y), and the cone
reaches from 0.5 m below its position to 0.5 m above it.

#### Parameters
- *segments* — the number of sides around, an `Integer` from 3 to 128 that defaults to 24. Few segments give a
  pyramid: 4 makes a four-sided one.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *segments* is outside 3 to 128.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- Like every primitive, the cone is white, with roughness 0.5 and metalness 0, and it casts and receives shadows.
- [[ScaleEntity]] changes its size.

#### Example
```basic
' A four-sided pyramid, twice as tall as wide
Dim pyramid As Integer = CreateCone(4)
ScaleEntity pyramid, 1, 2, 1
PositionEntity pyramid, 0, 1, 0
Print "pyramid " & pyramid & " stands on the ground"
```
```output
pyramid 1 stands on the ground
```

#### See also
[[CreateCylinder]] · [[CreateCube]] · [[ScaleEntity]] · [[3d-scenes]]

## CreateCube {#ref-createcube}

{{signatures CreateCube}}

Creates a cube with sides of 1 m and returns its handle. The cube is centred on its position.

#### Parameters
None.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- Like every primitive, the cube is white, with roughness 0.5 and metalness 0, and it casts and receives shadows.
- [[ScaleEntity]] turns the cube into any box. A scaled cube makes a sturdy floor for [[AddBody]].

#### Example
```basic
' A desk top: a cube scaled to 2 by 0.05 by 1 m
Dim desk As Integer = CreateCube()
ScaleEntity desk, 2, 0.05, 1
PositionEntity desk, 0, 0.75, 0
Print "desk " & desk & " at height " & EntityY(desk)
```
```output
desk 1 at height 0.75
```

#### See also
[[CreateSphere]] · [[CreatePlane]] · [[ScaleEntity]] · [[3d-scenes]]

## CreateCylinder {#ref-createcylinder}

{{signatures CreateCylinder}}

Creates a cylinder 1 m high and 1 m across and returns its handle. It stands upright along the Y axis and reaches
from 0.5 m below its position to 0.5 m above it.

#### Parameters
- *segments* — the number of sides around, an `Integer` from 3 to 128 that defaults to 24. Few segments give a
  prism: 6 makes a column with six sides.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *segments* is outside 3 to 128.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- Like every primitive, the cylinder is white, with roughness 0.5 and metalness 0, and it casts and receives shadows.
- To lay it on its side, for example as a wheel, turn it with a roll of 90.

#### Example
```basic
' A tall column with six sides
Dim column As Integer = CreateCylinder(6)
ScaleEntity column, 0.6, 4, 0.6
PositionEntity column, 0, 2, 0
Print "column " & column & " reaches up to " & (EntityY(column) + 2) & " m"
```
```output
column 1 reaches up to 4 m
```

```basic runtime-error=5
' 200 segments is more than the limit of 128
Dim pipe As Integer = CreateCylinder(200)
```

#### See also
[[CreateCone]] · [[CreateCube]] · [[ScaleEntity]] · [[3d-scenes]]

## CreateEmitter {#ref-createemitter}

{{signatures CreateEmitter}}

Creates a particle emitter and returns its handle. An emitter sends out small glowing particles for fire, sparks,
smoke or magic.

#### Parameters
- *max* — the most particles that are alive at once, an `Integer` from 1 to 20,000.
- *texture* — a texture from [[LoadTexture]] or [[CreateTexture]] for each particle, or 0, the default, for a round
  dot. Row 0 of the texture's image is the top of the particle.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *max* is outside 1 to 20,000, or *texture* is neither 0 nor a
  live texture.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- A new emitter is quiet: its rate is 0. [[EmitterRate]] makes it emit steadily, and [[EmitBurst]] releases a number
  of particles at once.
- By default each particle lives 1 second and starts at 1 m/s along the emitter's +Y axis, without gravity. It is
  white and 0.1 m large. [[EmitterMotion]] and [[EmitterLook]] change these values.
- Particles add their light to what is behind them. They fade in over the first tenth of their life and fade out
  over the last fifth.
- Particles move in the world, not with the emitter. When the emitter moves, the particles already out stay behind
  like a trail.
- While *max* particles are alive, no new particle starts until an old one dies.
- A particle's colour is at most 1 in each channel. Under the bloom threshold of 1.5 that suits [[WorldSun]], a
  particle does not glow.
- The particles advance in each [[RenderWorld]]. The interpreter and the Node model mode check the arguments but make
  no particles.

#### Example
```basic
' A fountain: 200 particles per second that live 2 seconds
Dim fountain As Integer = CreateEmitter(500)
EmitterRate fountain, 200, 2
EmitterMotion fountain, 4, 15, 0, -9.81, 0
EmitterLook fountain, RGB(120, 200, 255), RGB(20, 60, 160), 0.08, 0.02
Print "emitter " & fountain & " is running"
```
```output
emitter 1 is running
```

```basic runtime-error=5
' An emitter holds at least one particle
Dim sparks As Integer = CreateEmitter(0)
```

#### See also
[[EmitterRate]] · [[EmitBurst]] · [[EmitterMotion]] · [[EmitterLook]] · [[3d-look]]
````

- [ ] **Step 12: Edit `ref/c.md`, seventh insert, before `CRLF`**

Old:
```
## CRLF {#ref-crlf}
```
New: the block below, then one blank line, then `## CRLF {#ref-crlf}` unchanged.

````markdown
## CreateLight {#ref-createlight}

{{signatures CreateLight}}

Creates a light and returns its handle. A light is an entity: place it and turn it like any other.

#### Parameters
- *kind* — a `String`, in any case:
  - `"ambient"` — lights everything evenly, from no direction;
  - `"hemisphere"` — lights from above with *color* and from below with a ground colour, like sky and earth;
  - `"directional"` — parallel rays along the light's -Z axis, like the sun;
  - `"point"` — shines in all directions from its position, like a bulb;
  - `"spot"` — a cone of light along its -Z axis, like a torch.
- *color* — the colour of the light, an `Integer` that defaults to white (`&HFFFFFF`).
- *intensity* — the strength, a `Double` of 0 or more. The default -1 takes the value of the kind: 0.4 for ambient, 1
  for hemisphere, 2.5 for directional, 30 for point and 60 for spot.

#### Returns
An `Integer` handle.

#### Errors
- Compile error [[WB2501]] when *kind* is a string literal that is not one of the five words.
- Runtime error [[rt5]] (Illegal function call) when *kind* is unknown, or when *intensity* is below 0 and not -1.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- A directional or spot light shines along its -Z axis. Turn it with [[RotateEntity]], or aim it with [[LookAt]] or
  [[PointEntity]]. The position of a directional light does not change its light, only where its shadows are worked
  out.
- Point and spot lights grow weaker with the square of the distance, as real lamps do. [[LightRange]] cuts them off at
  a distance.
- A spot light starts with a cone of 30 degrees and a soft edge of 0.2. [[LightCone]] changes them.
- A hemisphere light starts at 0, 1, 0, and its position sets which way is up. Its ground colour starts black, and
  [[LightColor]] sets it.
- With [[WorldSun]], a directional light of colour `RGB(255, 236, 210)` and intensity 3, turned with
  `RotateEntity light, -elevation, 180 - azimuth, 0`, matches the sun in the sky.
- A light casts no shadows until [[LightShadow]] turns them on and [[WorldShadows]] allows them.

#### Example
```basic
' A warm sun at 50 degrees and a soft fill light from the sky
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -50, 30, 0
Dim fill As Integer = CreateLight("hemisphere", RGB(170, 200, 255), 0.6)
Print "sun pitch: " & CLng(EntityPitch(sun)) & ", fill height: " & EntityY(fill)
```
```output
sun pitch: -50, fill height: 1
```

```basic error=WB2501
' Mistake: "lamp" is not a light kind; a bulb is "point"
Dim lamp As Integer = CreateLight("lamp")
```

#### See also
[[LightColor]] · [[LightShadow]] · [[LightCone]] · [[WorldSun]] · [[3d-scenes]]

## CreateMesh {#ref-createmesh}

{{signatures CreateMesh}}

Creates an empty mesh that the program builds itself, and returns its handle. [[AddVertex]] adds corner points, and
[[AddTriangle]] joins them into triangles.

#### Parameters
None.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- A built mesh shows only the front of its triangles. [[AddTriangle]] explains which side is the front.
- Its vertices are white until [[VertexColor]] colours them, and its normals come from the triangles.
- Like the primitives, it is white with roughness 0.5, and it casts and receives shadows.
- Once it has triangles, a built mesh can take a body with [[AddBody]]. The shapes `"hull"` and `"mesh"` follow its
  form most closely.

#### Example
```basic
' A triangle with a red, a green and a blue corner
Dim tri As Integer = CreateMesh()
Dim a As Integer = AddVertex(tri, -1, 0, 0)
Dim b As Integer = AddVertex(tri, 1, 0, 0)
Dim c As Integer = AddVertex(tri, 0, 1.5, 0)
VertexColor tri, a, RGB(255, 0, 0)
VertexColor tri, b, RGB(0, 255, 0)
VertexColor tri, c, RGB(0, 0, 255)
AddTriangle tri, a, b, c
Print "mesh " & tri & " has corners " & a & ", " & b & ", " & c
```
```output
mesh 1 has corners 0, 1, 2
```

#### See also
[[AddVertex]] · [[AddTriangle]] · [[VertexColor]] · [[3d-scenes]]

## CreatePivot {#ref-createpivot}

{{signatures CreatePivot}}

Creates an empty entity and returns its handle. A pivot has no shape and is never drawn. It groups other entities:
move or turn the pivot, and everything below it follows.

#### Parameters
None.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- Attach entities to it with [[EntityParent]]. A pivot also makes a good centre to circle a camera around, or a point
  for a light to aim at with [[PointEntity]].
- A pivot cannot have a body, since it has no shape.

#### Example
```basic
' A pivot carries two wheels; moving the pivot moves both
Dim cart As Integer = CreatePivot()
Dim wheelA As Integer = CreateCylinder()
Dim wheelB As Integer = CreateCylinder()
PositionEntity wheelA, -1, 0, 0
PositionEntity wheelB, 1, 0, 0
EntityParent wheelA, cart
EntityParent wheelB, cart
PositionEntity cart, 0, 0, -10
Print "wheel B in the world: " & EntityX(wheelB, True) & ", " & EntityZ(wheelB, True)
```
```output
wheel B in the world: 1, -10
```

#### See also
[[EntityParent]] · [[FindChild]] · [[PointEntity]] · [[3d-scenes]]

## CreatePlane {#ref-createplane}

{{signatures CreatePlane}}

Creates a flat square, 1 m by 1 m, and returns its handle. The square lies in the XZ plane and faces up (+Y). It
makes floors, water and walls.

#### Parameters
- *divisions* — the number of squares along each side, an `Integer` from 1 to 256 that defaults to 1.
  [[EntityWireframe]] shows them as a grid.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *divisions* is outside 1 to 256.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- The plane is seen from above only. From below it is invisible.
- [[ScaleEntity]] sets its size: `ScaleEntity floor, 20, 1, 20` makes a floor of 20 by 20 m.
- With a pitch of 90 the plane stands upright and faces +Z, like a wall.
- As a body, a plane becomes a slab 1 cm thick. A scaled [[CreateCube]] makes a sturdier floor.

#### Example
```basic
' A 20 by 20 m floor, shown as a grid of 1 m squares
Dim ground As Integer = CreatePlane(20)
ScaleEntity ground, 20, 1, 20
EntityWireframe ground, True
Print "floor " & ground & " is ready"
```
```output
floor 1 is ready
```

```basic runtime-error=5
' A plane has at least one square per side
Dim tile As Integer = CreatePlane(0)
```

#### See also
[[CreateCube]] · [[ScaleEntity]] · [[EntityTexture]] · [[3d-scenes]]

## CreatePoints {#ref-createpoints}

{{signatures CreatePoints}}

Creates an empty point cloud and returns its handle. [[AddPoint]] adds coloured points to it. Point clouds draw
stars, scanned shapes and data in 3D.

#### Parameters
- *size* — the size of each point in pixels on the screen, a `Double` greater than 0 that defaults to 1.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *size* is not greater than 0.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- A point keeps its size in pixels at any distance.
- The cloud is an entity. Move, turn or scale it, and its points follow.
- [[CameraPick]] never hits a point cloud.

#### Example
```basic
' A line of 50 points that fades from yellow to red
Dim trail As Integer = CreatePoints(4)
Dim i As Integer
For i = 0 To 49
    AddPoint trail, i / 10, 0, 0, RGB(255, 255 - i * 5, 0)
Next
Print "trail " & trail & " has 50 points"
```
```output
trail 1 has 50 points
```

```basic runtime-error=5
' A point needs a size above 0
Dim stars As Integer = CreatePoints(0)
```

#### See also
[[AddPoint]] · [[CreateEmitter]] · [[3d-look]]

## CreateSphere {#ref-createsphere}

{{signatures CreateSphere}}

Creates a sphere 1 m across, with a radius of 0.5 m, and returns its handle.

#### Parameters
- *segments* — the number of segments around, an `Integer` from 3 to 128 that defaults to 24. From top to bottom
  the sphere has half as many. Few segments give a faceted ball; 48 or more look round up close.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *segments* is outside 3 to 128.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- Like every primitive, the sphere is white, with roughness 0.5 and metalness 0, and it casts and receives shadows.
- [[EntityFlat]] shows the facets of a sphere with few segments, for a low-poly look.

#### Example
```basic
' A smooth planet and a low-poly moon
Dim planet As Integer = CreateSphere(64)
Dim moon As Integer = CreateSphere(8)
ScaleEntity moon, 0.3, 0.3, 0.3
PositionEntity moon, 1.5, 0, 0
EntityFlat moon, True
Print "planet " & planet & ", moon " & moon
```
```output
planet 1, moon 2
```

```basic runtime-error=5
' A sphere needs at least 3 segments
Dim ball As Integer = CreateSphere(2)
```

#### See also
[[CreateCube]] · [[EntityFlat]] · [[ScaleEntity]] · [[3d-scenes]]

## CreateTexture {#ref-createtexture}

{{signatures CreateTexture}}

Creates a texture from the pixels of an image and returns its handle. The image comes from [[CreateImage]] or
[[LoadImage]].

#### Parameters
- *image* — the handle of an image.

#### Returns
An `Integer` texture handle. Texture handles have their own count, separate from entity handles, starting at 1.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *image* is not a live image.
- Runtime error [[rt7]] (Out of memory) when 1,024 textures are live. [[FreeTexture]] frees one.

#### Remarks
- The texture copies the pixels when it is created. A later [[SetPixel]] on the image does not change it; create a new
  texture instead.
- Row 0 of the image is the top of the texture.
- Pixels that are more than half transparent are cut out of the surface, and the other pixels are shown fully.
  [[EntityAlpha]] makes a whole entity see-through.
- [[EntityTexture]] puts the texture on an entity, and [[TextureRepeat]] tiles it.

#### Example
```basic
' A 2 by 2 checker image becomes a texture that tiles a floor
Dim img As Integer = CreateImage(2, 2)
SetPixel img, 0, 0, RGB(255, 255, 255)
SetPixel img, 1, 1, RGB(255, 255, 255)
SetPixel img, 1, 0, RGB(40, 40, 40)
SetPixel img, 0, 1, RGB(40, 40, 40)
Dim checker As Integer = CreateTexture(img)
TextureRepeat checker, 10, 10
Dim ground As Integer = CreatePlane()
ScaleEntity ground, 20, 1, 20
EntityTexture ground, checker
Print "texture " & checker & " on floor " & ground
```
```output
texture 1 on floor 1
```

#### See also
[[EntityTexture]] · [[TextureRepeat]] · [[FreeTexture]] · [[LoadTexture]] · [[3d-look]]

## CreateTorus {#ref-createtorus}

{{signatures CreateTorus}}

Creates a ring 1 m across, like a doughnut, and returns its handle. The ring stands upright in the XY plane, so its
hole faces along the Z axis.

#### Parameters
- *thickness* — how thick the tube is, a `Double` above 0 and below 1 that defaults to 0.25. The ring is 1 m across,
  so the tube is *thickness* metres thick and the hole is 1 − 2 × *thickness* metres wide.
- *segments* — the number of segments around the ring, an `Integer` from 3 to 128 that defaults to 32. The tube has
  half as many around itself.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *thickness* is not above 0 and below 1, or *segments* is outside
  3 to 128.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- Like every primitive, the ring is white, with roughness 0.5 and metalness 0, and it casts and receives shadows.
- To lay the ring flat, turn it with a pitch of 90.

#### Example
```basic
' A flat ring with a thin tube, lying on the ground
Dim ring As Integer = CreateTorus(0.1, 64)
RotateEntity ring, 90, 0, 0
PositionEntity ring, 0, 0.05, 0
Print "ring " & ring & " pitch " & CLng(EntityPitch(ring))
```
```output
ring 1 pitch 90
```

```basic runtime-error=5
' A thickness of 1 leaves no hole
Dim ring As Integer = CreateTorus(1)
```

#### See also
[[CreateSphere]] · [[CreateCylinder]] · [[RotateEntity]] · [[3d-scenes]]
````

The front matter of `c.md` stays as it is: Call to CUShort.

- [ ] **Step 13: Edit `appendix/a-compile-errors.md`, code-range table**

Edit 13a. Old:
```
| WB2401–WB2405 | checking exceptions | `Throw`, `Catch`, jumps into or out of `Try` blocks, and `Resume` without `On Error` |
```
New:
```
| WB2401–WB2405 | checking exceptions | `Throw`, `Catch`, jumps into or out of `Try` blocks, and `Resume` without `On Error` |
| WB2501 | checking 3D arguments | a light kind, body kind, body shape or texture slot that is not one of the allowed words |
```

Edit 13b. Old:
```
| WB6002–WB6005 | loading the project | the `wasbas.json` file, the entry file, missing modules; WB6003 is a warning |
```
New:
```
| WB6002–WB6006 | loading the project | the `wasbas.json` file, the entry file, missing modules, model files in an unsupported format; WB6003 is a warning |
```

- [ ] **Step 14: Edit `appendix/a-compile-errors.md`, entry WB2501 before `WB3001`**

Old:
```
## WB3001 {#wb-3001}
```
New: the block below, then one blank line, then `## WB3001 {#wb-3001}` unchanged.

````markdown
## WB2501 {#wb-2501}

{{diagnostic WB2501}}

#### Cause
Some 3D builtins take a word in a string, and the string literal in the call is not one of their words. The check
covers the light kind of [[CreateLight]], the body kind and the body shape of [[AddBody]], and the texture slot of
[[EntityTexture]]. Upper and lower case do not matter, so `"Point"` is fine. The placeholder `{value}` is the
string, `{what}` names what it should be, and `{choices}` lists the allowed words.

```basic error=WB2501 title="A light kind that does not exist"
' Mistake: there is no light kind "lamp"
Dim lamp As Integer = CreateLight("lamp")
```

#### Fix
Use one of the listed words:

```basic
' Fixed: a bulb is the light kind "point"
Dim lamp As Integer = CreateLight("point")
Print "light " & lamp
```
```output
light 1
```

The compiler checks only a string literal that is written in the call. A word in a variable, or a word that a class
such as [[Light]] passes on, is checked when the program runs, and a wrong one raises runtime error [[rt5]]. The
chapters [[3d-scenes]] and [[physics]] list the words of each builtin.
````

- [ ] **Step 15: Edit `appendix/a-compile-errors.md`, entry WB6006 before `WB9001`**

Old:
```
## WB9001 {#wb-9001}
```
New: the block below, then one blank line, then `## WB9001 {#wb-9001}` unchanged.

````markdown
## WB6006 {#wb-6006}

{{diagnostic WB6006}}

#### Cause
[[LoadMesh]] gets a string literal whose file extension is not `.glb`, `.gltf`, `.obj` or `.stl`. Upper and lower
case do not matter, so `.GLB` is fine. The placeholder `{path}` is the path in the call.

```basic error=WB6006 title="A model format WasBas cannot load"
' Mistake: FBX files are not supported
Dim robot As Integer = LoadMesh("assets/robot.fbx")
```

#### Fix
Export the model as binary glTF (`.glb`) and load that file. The example needs the file, so the checker does not run
it.

```basic no-run
Dim robot As Integer = LoadMesh("assets/robot.glb")
Print "loaded " & robot
```

A path in a variable is checked when the program runs, and an unsupported extension then raises runtime error
[[rt52]]. The chapter [[3d-look]] describes the model formats.
````

- [ ] **Step 16: Edit `appendix/b-runtime-errors.md`**

Edit 16a, the intro. Old:
```
mode and from the store builtins [[SaveData]] and [[DeleteData]]; 52 and 53 also come from the asset loaders.
```
New:
```
mode and from the store builtins [[SaveData]] and [[DeleteData]]; 52 and 53 also come from the asset loaders.
Number 73 comes only from the 3D builtins in the browser.
```

Edit 16b, the table. Old:
```
| [[rt67]] | Too many files | Yes |
```
New:
```
| [[rt67]] | Too many files | Yes |
| [[rt73]] | Advanced feature unavailable | Yes |
```

Edit 16c, the cause of 52. Old:
```
The name of an asset is not allowed. Assets are the images and sounds of the project, and an asset name must begin with
`assets/`, followed by a relative path inside that folder. A name without that prefix, such as `ship.png`, raises 52.
So does a name with a drive letter or a leading slash, and a name that uses `..` to leave the folder. The statements and
builtins that raise it are `LoadImage` and `LoadSound`, and both check the name before they look for the file.
```
New:
```
The name of an asset is not allowed. Assets are the images, sounds and models of the project, and an asset name must
begin with `assets/`, followed by a relative path inside that folder. A name without that prefix, such as `ship.png`,
raises 52. So does a name with a drive letter or a leading slash, and a name that uses `..` to leave the folder. The
builtins that raise it are `LoadImage`, `LoadSound`, [[LoadMesh]] and [[LoadTexture]], and all four check the name
before they look for the file. `LoadMesh` also raises 52 for a name in a variable whose extension is not `.glb`,
`.gltf`, `.obj` or `.stl`; the same name as a string literal is compile error [[WB6006]].
```

Edit 16d, the cause of 53. Old:
```
The asset name has the `assets/` prefix, but no file is found under it, or the file cannot be decoded as an image or a
sound. The builtins `LoadImage` and `LoadSound` raise this error. In the headless runner there are no asset files, so
every name with the `assets/` prefix raises 53 there. Check the spelling of the name and the folder of the project.
```
New:
```
The asset name has the `assets/` prefix, but no file is found under it, or the file cannot be decoded as an image, a
sound or a model. The builtins `LoadImage`, `LoadSound`, [[LoadMesh]] and [[LoadTexture]] raise this error. In the
headless runner there are no asset files, so every name with the `assets/` prefix raises 53 there. Check the spelling
of the name and the folder of the project.
```

Edit 16e, the entry 73. Old:
```
## 91 · Object variable not set {#rt-91}
```
New: the block below, then one blank line, then `## 91 · Object variable not set {#rt-91}` unchanged.

````markdown
## 73 · Advanced feature unavailable {#rt-73}

{{runtime 73}}

#### Cause
The browser cannot run a 3D feature that the program uses. The message names the cause:
- `3D graphics need WebGL2` — the graphics screen runs without WebGL2. The first 3D builtin that the program calls
  raises 73.
- `glTF extension <name> is not supported` — [[LoadMesh]] got a model that requires an extension WasBas does not
  have, such as Draco or KTX2 compression.
- `external glTF files are not supported` — a `.gltf` file refers to other files for its buffers or images.

The interpreter and the Node model mode never raise 73, so the checker cannot show it. The next program raises it in a
browser without WebGL2:

```basic no-run
' The first 3D builtin raises 73 when the browser has no WebGL2
Dim cam As Integer = CreateCamera()
Print "camera " & cam
```

#### Fix
- For WebGL2, use a current browser and turn its hardware acceleration on.
- For a model, export it again as one binary `.glb` file, without Draco or KTX2 compression. Meshopt compression
  works.
````

- [ ] **Step 17: Generate the handbook (HTML only)**

Run:
```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp npm run build:wasbas-manual -- --html-only && git status --short -- ui/wasbas-manual
```
Expected:
- `wasbas-manual: wrote ui/wasbas-manual (N files, M examples)`. M is 65 more than after G1; if it differs, recount the fences of this task.
- No problem lines.
- The `pending link` lines for the names added in this task are gone. Lines for names of G2b, G3a and G3b remain.
- `git status` lists `ui/wasbas-manual/chapters/reference-a.html`, `reference-b.html`, `reference-c.html`, the two appendix chapters, and `index.json`, `search.json`, `examples.json`, `toc.json` and `build.json`.

Run the build a second time. It must leave `git status --short -- ui/wasbas-manual` unchanged, which shows the build is deterministic. Check that no path outside `documentation/wasbas-manual/en/` and `ui/wasbas-manual/` changed in this task:
```bash
git status --short -- documentation scripts internal ui/js ui/css
```
Expected: only the five source files of this task. Foreign dirty paths from other sessions, such as `ui/css/desktop-app-minigolf.css` or `ui/js/desktop/apps/minigolf-*.js`, may show up; leave them alone.

- [ ] **Step 18: Tests**

Run:
```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/manual -run '(?i)(TestExamples|TestFresh|TestCoverage)' -count=1 -v
```
Expected:
- `--- PASS: TestExamples`, `--- PASS: TestFresh` and `--- PASS: TestCoverage`.
- `TestCoverage` logs `coverage is partial: N of M names have no entry`, with N 45 lower than after G1. The 45 names are 34 builtins, `camera3d` and its 7 members, `wb2501`, `wb6006` and `rt73`.
- `TestFresh` may warn that the PDF is stale. That is allowed while coverage is partial.

Count the PASS lines as evidence. If a test fails, apply the Breaks and fixes rules above and run the test again. Do not add a test.

- [ ] **Step 19: Commit**

Run:
```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected:
- The result is `partial` because of foreign dirty files.
- No changed code symbol comes from this task: Markdown and generated JSON/HTML only.
- If the result shows a `.go` or `.js` symbol from this task, stop.

Then run:
```bash
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas): reference A-C for 3D and physics, WB2501, WB6006 and error 73" -- documentation/wasbas-manual/en/ref/a.md documentation/wasbas-manual/en/ref/b.md documentation/wasbas-manual/en/ref/c.md documentation/wasbas-manual/en/appendix/a-compile-errors.md documentation/wasbas-manual/en/appendix/b-runtime-errors.md $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected: one new commit that contains only these paths. Never run git add, commit, stash or reset yourself, and do not push.

### Task G2b: Reference entries E and the class Entity

This task adds 22 builtin entries and the class `Entity` with its 39 members to `ref/e.md`. It changes Markdown only.

**Files:**
- Modify: `documentation/wasbas-manual/en/ref/e.md`, in three places:
  - the front matter summary and the intro sentence;
  - EmitBurst, EmitSound, EmitterLook, EmitterMotion and EmitterRate, inserted before `End`;
  - the class Entity with 39 members, then EntityAlpha, EntityColor, EntityDistance, EntityEmissive, EntityFlat, EntityParent, EntityPBR, EntityPickable, EntityPitch, EntityRoll, EntityShadow, EntityTexture, EntityWireframe, EntityX, EntityY, EntityYaw and EntityZ, inserted before `Enum`.
- Regenerate: `ui/wasbas-manual/**`.

**Minimal tests:** use the existing `TestExamples`, `TestFresh` and `TestCoverage` only. Add no tests.

The text below holds 45 examples, counted from the fences:
- 31 `run`;
- 11 `runtime-error`;
- 2 `error` (WB2011 and WB2501);
- 1 `no-run`.

Every `run` output is the interpreter model's value:
- The angles are checked against `testdata/conformance/g3d_transforms.out`.
- The handles and FindChild memoisation are checked against `g3d_handles.out` and `g3d_model.out`.
- The class behaviour is checked against `g3d_classes.out`.
- Every computed angle goes through `CLng`.

Each `run` example prints the same in the real runtime.

**Breaks and fixes:** apply the same rules as in G2a.
- **An output differs.** Check the text against `internal/wasbas/host/g3d.go` and `g3dphys.go`, then fix only the `output` fence. If the model contradicts the text, stop and report.
- **`error=WB2011` is not reported for `EntityFlat gem, 1`.** Stop and report it. Part 0 decided that a Boolean parameter does not accept an Integer. Do not change the example to make it pass.
- **`pending link` lines.** Lines for names of G3a and G3b remain: `Mesh`, `Light`, `Material`, `Texture`, `PositionEntity`, `SoundListener` and the others. That is expected.

- [ ] **Step 1: Precondition**

Run:
```bash
git log --oneline -3 -- documentation/wasbas-manual/en/ref/c.md
git status --short -- documentation/wasbas-manual ui/wasbas-manual
```
Expected:
- The first command shows the G2a commit `docs(wasbas): reference A-C for 3D and physics, WB2501, WB6006 and error 73`.
- The second command prints nothing.

If G2a is missing or a path is dirty, stop and report it. Never stash or reset.

- [ ] **Step 2: Impact analysis**

This task edits Markdown only. It changes no function, class or method, so GitNexus `impact` does not apply. Do not edit any `.go`, `.js`, `.mjs` or `.bas` file in this task.

- [ ] **Step 3: Edit the front matter and intro of `ref/e.md`**

Edit 3a. Old:
```
summary: The builtin Ellipse, the keywords, builtins and the Exception class from Else to Exp, with their forms, rules and examples.
```
New:
```
summary: The builtin Ellipse, the keywords, builtins and the classes Entity and Exception from Else to Exp, with their forms, rules and examples.
```

Edit 3b. Old:
```
This part of the reference covers every keyword and builtin whose name starts with E, and the prelude class `Exception`.
```
New:
```
This part of the reference covers every keyword and builtin whose name starts with E, and the prelude classes `Entity`
and `Exception`.
```

The title stays `Ellipse to Exp`.

- [ ] **Step 4: Edit `ref/e.md`, insert before `End`**

Old:
```
## End {#ref-end}
```
New: the block below, then one blank line, then `## End {#ref-end}` unchanged.

````markdown
## EmitBurst {#ref-emitburst}

{{signatures EmitBurst}}

Makes an emitter release *count* particles at once, for explosions, sparks and puffs of dust.

#### Parameters
- *emitter* — the handle of an emitter from [[CreateEmitter]].
- *count* — the number of particles, an `Integer` of 0 or more.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *emitter* is not a live emitter or *count* is below 0.

#### Remarks
- The particles start at the emitter's position in the world, with the motion and look that [[EmitterMotion]] and
  [[EmitterLook]] set.
- An emitter never holds more particles than the *max* of [[CreateEmitter]]. A burst starts only as many as fit.
- A burst works on a quiet emitter too, one whose rate is 0, so one emitter can serve many explosions.
- Each emitter draws its random numbers from its own sequence, so a program shows the same particles on every run.
- The interpreter and the Node model mode check the arguments but make no particles.

#### Example
```basic
' A burst of 300 sparks that fall back down
Dim sparks As Integer = CreateEmitter(300)
EmitterMotion sparks, 5, 60, 0, -9.81, 0
EmitterLook sparks, RGB(255, 220, 120), RGB(255, 60, 0), 0.05, 0.01
EmitBurst sparks, 300
Print "burst from emitter " & sparks
```
```output
burst from emitter 1
```

```basic runtime-error=5
' A burst cannot have a negative count
Dim sparks As Integer = CreateEmitter(50)
EmitBurst sparks, -1
```

#### See also
[[CreateEmitter]] · [[EmitterRate]] · [[EmitterMotion]] · [[3d-look]]

## EmitSound {#ref-emitsound}

{{signatures EmitSound}}

Plays a sound from the position of an entity. The sound is louder when the listener is near, and it comes from the
side where the entity is.

#### Parameters
- *snd* — the handle of a sound from [[LoadSound]].
- *entity* — the handle of the entity that the sound comes from.
- *volume* — a `Double` from 0 to 4 that defaults to 1. Values outside that range are clamped.
- *pitch* — a `Double` from 0.25 to 4 that defaults to 1. 2 plays an octave higher and twice as fast. Values outside
  that range are clamped.
- *looped* — a `Boolean` that defaults to `False`. With `True` the sound repeats until it is stopped.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *snd* is not a loaded sound or the entity does not exist.

#### Remarks
- The voice starts at the entity's position in the world. It follows the entity in each [[RenderWorld]].
- Within 3 m the sound plays at full volume. Farther away it drops as 3 divided by the distance: half at 6 m and a
  tenth at 30 m. Beyond 200 m it stays at its 200 m level.
- The listener is the camera of the last [[RenderWorld]], unless [[SoundListener]] chose another entity.
- At most 32 voices play at once, counting every sound of the program. A new voice then stops the oldest one.
- A looping voice stops at [[FreeEntity]] of its entity, at [[ClearWorld]], at [[StopSound]] or [[FreeSound]] of its
  sound, and when the program ends normally. A one-shot voice plays to its end.
- The interpreter and the Node model mode check the arguments but play nothing. Node has no speaker.

#### Example
```basic no-run
' A humming orb that circles the camera; listen with headphones
Dim cam As Integer = CreateCamera()
Dim orb As Integer = CreateSphere()
EntityEmissive orb, RGB(80, 180, 255), 6
Dim hum As Integer = LoadSound("assets/hum.wav")
EmitSound hum, orb, 1, 1, True
Dim t As Double = 0
Do
    t += DeltaTime
    PositionEntity orb, Sin(t) * 5, 0, Cos(t) * 5
    RenderWorld
    Flip
Loop
```

```basic runtime-error=5
' Sound 0 was never loaded
Dim bell As Integer = CreateSphere()
EmitSound 0, bell
```

#### See also
[[SoundListener]] · [[LoadSound]] · [[CollisionSpeed]] · [[3d-sound]]

## EmitterLook {#ref-emitterlook}

{{signatures EmitterLook}}

Sets how the particles of an emitter change their colour and size from birth to death.

#### Parameters
- *emitter* — the handle of an emitter.
- *startColor*, *endColor* — the colours at the start and at the end of a particle's life, for example from [[RGB]].
- *startSize*, *endSize* — the sizes in metres at the start and at the end, `Double` values of 0 or more.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *emitter* is not a live emitter, or *startSize* or *endSize* is
  below 0.

#### Remarks
- Colour and size blend evenly from the start to the end value over the life of each particle.
- A new emitter is white, with a size of 0.1 m from start to end.
- Particles add their light. Dark colours fade toward nothing, so an end colour near black makes a soft finish.
- The new look applies to particles that start afterwards.
- The interpreter and the Node model mode check the arguments only.

#### Example
```basic
' Smoke: grey puffs that grow from 0.2 m to 1.5 m
Dim smoke As Integer = CreateEmitter(200)
EmitterRate smoke, 20, 4
EmitterMotion smoke, 0.6, 15, 0, 0.2, 0
EmitterLook smoke, RGB(90, 90, 90), RGB(10, 10, 10), 0.2, 1.5
Print "smoke " & smoke & " rises"
```
```output
smoke 1 rises
```

#### See also
[[EmitterMotion]] · [[EmitterRate]] · [[CreateEmitter]] · [[3d-look]]

## EmitterMotion {#ref-emittermotion}

{{signatures EmitterMotion}}

Sets the start speed, the spread and the gravity of the particles of an emitter.

#### Parameters
- *emitter* — the handle of an emitter.
- *speed* — the start speed in metres per second, a `Double`. Each particle varies it by up to 20 percent.
- *spread* — the half angle of the cone in which the particles start, in degrees from 0 to 180. 0 sends every particle
  along the emitter's +Y axis, 90 fills a half sphere and 180 a full sphere.
- *gx*, *gy*, *gz* — the gravity of the particles along the world axes, in metres per second squared. -9.81 for *gy*
  is the gravity of the Earth.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *emitter* is not a live emitter or *spread* is outside 0 to 180.

#### Remarks
- The cone points along the emitter's own +Y axis. Turn the emitter to aim it, for example with a pitch of -90 to
  shoot forward along -Z.
- The particle gravity is separate from [[PhysicsGravity]] and needs no physics.
- The new motion applies to particles that start afterwards.
- The interpreter and the Node model mode check the arguments only.

#### Example
```basic
' Sparks in a cone of 45 degrees that fall with gravity
Dim sparks As Integer = CreateEmitter(400)
EmitterRate sparks, 200, 1
EmitterMotion sparks, 6, 45, 0, -9.81, 0
Print "sparks " & sparks & " fly"
```
```output
sparks 1 fly
```

```basic runtime-error=5
' The spread is at most 180 degrees
Dim sparks As Integer = CreateEmitter(400)
EmitterMotion sparks, 6, 200, 0, 0, 0
```

#### See also
[[EmitterLook]] · [[EmitterRate]] · [[EmitBurst]] · [[3d-look]]

## EmitterRate {#ref-emitterrate}

{{signatures EmitterRate}}

Sets how many particles an emitter makes per second and how many seconds each one lives.

#### Parameters
- *emitter* — the handle of an emitter.
- *perSecond* — the particles per second, a `Double` of 0 or more. 0 stops the stream.
- *life* — the life of each particle in seconds, a `Double` greater than 0.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *emitter* is not a live emitter, *perSecond* is below 0 or *life*
  is not greater than 0.

#### Remarks
- About *perSecond* × *life* particles are alive at once. Give [[CreateEmitter]] a *max* at least that large, or the
  stream thins out.
- A rate of 0 stops new particles, and the ones already out live to their end.
- The particles start in each [[RenderWorld]], by the time of the last frame.
- The interpreter and the Node model mode check the arguments only.

#### Example
```basic
' A campfire: 60 flames per second, each living 0.8 seconds
Dim fire As Integer = CreateEmitter(100)
EmitterRate fire, 60, 0.8
EmitterMotion fire, 1.5, 20, 0, 0.5, 0
EmitterLook fire, RGB(255, 200, 80), RGB(200, 30, 0), 0.4, 0.1
Print "fire " & fire & " is burning"
```
```output
fire 1 is burning
```

```basic runtime-error=5
' A particle must live longer than 0 seconds
Dim fire As Integer = CreateEmitter(100)
EmitterRate fire, 60, 0
```

#### See also
[[CreateEmitter]] · [[EmitBurst]] · [[EmitterMotion]] · [[3d-look]]
````

- [ ] **Step 5: Edit `ref/e.md`, insert the class Entity before `Enum`**

Old:
```
## Enum {#ref-enum}
```
New: the block below, then one blank line, then `## Enum {#ref-enum}` unchanged.

````markdown
## Entity {#cls-entity}

*Class*

```syntax
Dim *name* As New Entity(*handle*)
```

An `Entity` holds the handle of a 3D entity and offers the entity builtins as members. It is the base class of
[[Mesh]], [[Camera3D]] and [[Light]], so their objects have every member below. A program can also wrap a handle it
already has, as in `New Entity(CreatePivot())`. `Entity` is part of the prelude, so a program uses it without an
`Import`.

Each member calls one builtin with the entity's handle:

| Members | Builtins |
|---|---|
| `Position`, `Move`, `Rotate`, `Turn`, `Scale` | [[PositionEntity]], [[MoveEntity]], [[RotateEntity]], [[TurnEntity]], [[ScaleEntity]] |
| `Forward` | [[MoveEntity]] along -Z |
| `PointAt`, `Face` | [[PointEntity]], [[LookAt]] |
| `Parent` | [[EntityParent]] |
| `Show`, `Hide`, `Free` | [[ShowEntity]], [[HideEntity]], [[FreeEntity]] |
| `X`, `Y`, `Z`, `Pitch`, `Yaw`, `Roll` | [[EntityX]], [[EntityY]], [[EntityZ]], [[EntityPitch]], [[EntityYaw]], [[EntityRoll]] |
| `WorldX`, `WorldY`, `WorldZ` | [[EntityX]], [[EntityY]], [[EntityZ]] with *global* `True` |
| `DistanceTo`, `Child` | [[EntityDistance]], [[FindChild]] |
| `SetColor`, `SetPBR`, `SetEmissive`, `SetAlpha` | [[EntityColor]], [[EntityPBR]], [[EntityEmissive]], [[EntityAlpha]] |
| `SetTexture`, `SetShadows` | [[EntityTexture]], [[EntityShadow]] |
| `Body`, `Push`, `Velocity` | [[AddBody]], [[ApplyImpulse]], [[SetVelocity]] |
| `VX`, `VY`, `VZ`, `Sleeping` | [[VelocityX]], [[VelocityY]], [[VelocityZ]], [[BodySleeping]] |
| `Emit` | [[EmitSound]] |

`New` and `Handle` are described with the other members below.

#### Remarks
- The object holds only the handle. Two objects with the same handle work on the same entity. An object outlives
  [[FreeEntity]], and its members then raise runtime error [[rt5]].
- The members raise the errors of their builtins.
- Builtins without a member, such as [[EntityPickable]] or [[EntityWireframe]], take `Handle`.
- `Handle`, `X`, `Y`, `Z`, `Pitch`, `Yaw`, `Roll`, `VX`, `VY`, `VZ` and `Sleeping` are properties, read without
  parentheses.
- Every entity faces -Z. `Forward` moves along that axis, and `Face` and `PointAt` turn it toward a target.
- The chapter [[3d-scenes]] shows the 3D classes at work.

#### Example
```basic
' Wrap a handle in an Entity and use its members
Dim box As New Entity(CreateCube())
box.Position(0, 1, 0)
box.Turn(0, 45, 0)
box.Forward(2)
Print "handle " & box.Handle & " at y " & box.Y & ", yaw " & CLng(box.Yaw)
```
```output
handle 1 at y 1, yaw 45
```

#### See also
[[Mesh]] · [[Camera3D]] · [[Light]] · [[Material]] · [[3d-scenes]]

### Entity.New {#cls-entity-new}

```syntax
New Entity(*handle*)
```

The constructor. It wraps an existing entity handle and creates no entity.

#### Parameters
- *handle* — the handle of an entity, an `Integer`.

#### Returns
A new `Entity`.

#### Remarks
- The constructor does not check the handle. A wrong handle raises runtime error [[rt5]] at the first member that uses
  it.

#### Example
```basic
' Wrap the handle of a light in an Entity
Dim lamp As New Entity(CreateLight("point"))
lamp.Position(0, 3, 0)
Print "lamp " & lamp.Handle & " at y " & lamp.Y
```
```output
lamp 1 at y 3
```

#### See also
[[Entity]] · [[Entity.Handle]]

### Entity.Handle {#cls-entity-handle}

```syntax
*entity*.Handle
```

A read-only property: the handle that the object holds. Pass it to builtins that have no member.

#### Returns
An `Integer`.

#### Example
```basic
' Handle passes the entity to a builtin without a member
Dim cube As New Entity(CreateCube())
EntityWireframe cube.Handle, True
Print "wire frame on entity " & cube.Handle
```
```output
wire frame on entity 1
```

#### See also
[[Entity]] · [[Entity.New]]

### Entity.Position {#cls-entity-position}

```syntax
*entity*.Position(*x*, *y*, *z*[, *global*])
```

Places the entity at *x*, *y*, *z* with [[PositionEntity]]: in its parent's space, or in the world when *global* is
`True`.

#### Parameters
- *x*, *y*, *z* — the position in metres, `Double` values.
- *global* — a `Boolean` that defaults to `False`.

#### See also
[[PositionEntity]] · [[Entity.Move]] · [[Entity.X]]

### Entity.Move {#cls-entity-move}

```syntax
*entity*.Move(*x*, *y*, *z*)
```

Moves the entity along its own axes with [[MoveEntity]], so a turned entity moves in the direction it faces.

#### Parameters
- *x*, *y*, *z* — the distances in metres along the entity's own X, Y and Z axes, `Double` values.

#### See also
[[MoveEntity]] · [[Entity.Forward]] · [[Entity.Position]]

### Entity.Forward {#cls-entity-forward}

```syntax
*entity*.Forward(*distance*)
```

Moves the entity *distance* metres in the direction it faces, along its -Z axis. It calls [[MoveEntity]] with 0, 0,
-*distance*.

#### Parameters
- *distance* — the distance in metres, a `Double`. A negative distance moves backwards.

#### Example
```basic
' Turned to a yaw of 90 degrees, the front points along -X
Dim walker As New Entity(CreatePivot())
walker.Rotate(0, 90, 0)
walker.Forward(3)
Print "x " & CLng(walker.X) & ", z " & CLng(walker.Z)
```
```output
x -3, z 0
```

#### See also
[[Entity.Move]] · [[MoveEntity]] · [[Entity.Turn]]

### Entity.Rotate {#cls-entity-rotate}

```syntax
*entity*.Rotate(*p*, *y*, *r*)
```

Sets the rotation with [[RotateEntity]], whatever the rotation was before.

#### Parameters
- *p* — the pitch in degrees: tilt up and down.
- *y* — the yaw in degrees: turn around the vertical axis.
- *r* — the roll in degrees: bank to the side.

#### See also
[[RotateEntity]] · [[Entity.Turn]] · [[Entity.Pitch]]

### Entity.Turn {#cls-entity-turn}

```syntax
*entity*.Turn(*p*, *y*, *r*)
```

Turns the entity from its current rotation by *p*, *y* and *r* degrees around its own axes, with [[TurnEntity]].

#### Parameters
- *p*, *y*, *r* — the extra pitch, yaw and roll in degrees, `Double` values.

#### See also
[[TurnEntity]] · [[Entity.Rotate]] · [[Entity.Yaw]]

### Entity.Scale {#cls-entity-scale}

```syntax
*entity*.Scale(*x*, *y*, *z*)
```

Sets the scale along the entity's own axes with [[ScaleEntity]]. 1 is the original size.

#### Parameters
- *x*, *y*, *z* — the scale factors, `Double` values.

#### See also
[[ScaleEntity]] · [[Entity.Position]]

### Entity.PointAt {#cls-entity-pointat}

```syntax
*entity*.PointAt(*target*)
```

Turns the entity so that its front (-Z) faces another entity, with [[PointEntity]].

#### Parameters
- *target* — an `Entity`. `Nothing` raises runtime error [[rt91]] (Object variable not set).

#### Example
```basic
' Aim a spot light at a cube
Dim cube As New Entity(CreateCube())
cube.Position(3, 4, 0)
Dim spot As New Entity(CreateLight("spot"))
spot.PointAt(cube)
Print "pitch " & CLng(spot.Pitch) & ", yaw " & CLng(spot.Yaw)
```
```output
pitch 53, yaw -90
```

#### See also
[[PointEntity]] · [[Entity.Face]]

### Entity.Face {#cls-entity-face}

```syntax
*entity*.Face(*x*, *y*, *z*)
```

Turns the entity so that its front (-Z) faces the world point *x*, *y*, *z*, with [[LookAt]].

#### Parameters
- *x*, *y*, *z* — the world point in metres, `Double` values.

#### See also
[[LookAt]] · [[Entity.PointAt]]

### Entity.Parent {#cls-entity-parent}

```syntax
*entity*.Parent(*parent*[, *keepWorld*])
```

Attaches the entity to another entity with [[EntityParent]]. With `Nothing` it attaches the entity to the world.

#### Parameters
- *parent* — an `Entity`, or `Nothing` for the world.
- *keepWorld* — a `Boolean` that defaults to `True`: the entity keeps its place in the world. With `False` it keeps
  its local position, which is now measured from the parent.

#### Example
```basic
' Carry a crate on a cart, then put it down where it is
Dim cart As New Entity(CreatePivot())
cart.Position(5, 0, 0)
Dim crate As New Entity(CreateCube())
crate.Parent(cart, False)
Print "on the cart: " & crate.WorldX()
cart.Position(8, 0, 0)
Print "cart moved: " & crate.WorldX()
crate.Parent(Nothing)
Print "put down: " & crate.X
```
```output
on the cart: 5
cart moved: 8
put down: 8
```

#### See also
[[EntityParent]] · [[Entity.WorldX]]

### Entity.Show {#cls-entity-show}

```syntax
*entity*.Show()
```

Shows a hidden entity again, with [[ShowEntity]].

#### See also
[[Entity.Hide]] · [[ShowEntity]]

### Entity.Hide {#cls-entity-hide}

```syntax
*entity*.Hide()
```

Hides the entity and everything below it, with [[HideEntity]]. A hidden entity is not drawn and not picked.

#### See also
[[Entity.Show]] · [[HideEntity]]

### Entity.Free {#cls-entity-free}

```syntax
*entity*.Free()
```

Frees the entity with everything below it, its body and its looping sounds, with [[FreeEntity]]. The object stays,
but its members then raise runtime error [[rt5]].

#### See also
[[FreeEntity]] · [[ClearWorld]]

### Entity.X {#cls-entity-x}

```syntax
*entity*.X
```

A read-only property: the x position in the parent's space, from [[EntityX]].

#### Returns
A `Double` in metres.

#### See also
[[Entity.WorldX]] · [[Entity.Y]] · [[Entity.Z]]

### Entity.Y {#cls-entity-y}

```syntax
*entity*.Y
```

A read-only property: the y position in the parent's space, from [[EntityY]].

#### Returns
A `Double` in metres.

#### See also
[[Entity.WorldY]] · [[Entity.X]] · [[Entity.Z]]

### Entity.Z {#cls-entity-z}

```syntax
*entity*.Z
```

A read-only property: the z position in the parent's space, from [[EntityZ]].

#### Returns
A `Double` in metres.

#### See also
[[Entity.WorldZ]] · [[Entity.X]] · [[Entity.Y]]

### Entity.Pitch {#cls-entity-pitch}

```syntax
*entity*.Pitch
```

A read-only property: the pitch in degrees, from [[EntityPitch]].

#### Returns
A `Double`.

#### See also
[[Entity.Yaw]] · [[Entity.Roll]] · [[Entity.Rotate]]

### Entity.Yaw {#cls-entity-yaw}

```syntax
*entity*.Yaw
```

A read-only property: the yaw in degrees, from [[EntityYaw]].

#### Returns
A `Double`.

#### See also
[[Entity.Pitch]] · [[Entity.Roll]] · [[Entity.Turn]]

### Entity.Roll {#cls-entity-roll}

```syntax
*entity*.Roll
```

A read-only property: the roll in degrees, from [[EntityRoll]].

#### Returns
A `Double`.

#### See also
[[Entity.Pitch]] · [[Entity.Yaw]]

### Entity.WorldX {#cls-entity-worldx}

```syntax
*entity*.WorldX()
```

Returns the x position in the world, from [[EntityX]] with *global* `True`.

#### Returns
A `Double` in metres. For a top-level entity it equals `X`.

#### See also
[[Entity.X]] · [[Entity.Parent]]

### Entity.WorldY {#cls-entity-worldy}

```syntax
*entity*.WorldY()
```

Returns the y position in the world, from [[EntityY]] with *global* `True`.

#### Returns
A `Double` in metres.

#### See also
[[Entity.Y]] · [[Entity.WorldX]]

### Entity.WorldZ {#cls-entity-worldz}

```syntax
*entity*.WorldZ()
```

Returns the z position in the world, from [[EntityZ]] with *global* `True`.

#### Returns
A `Double` in metres.

#### See also
[[Entity.Z]] · [[Entity.WorldX]]

### Entity.DistanceTo {#cls-entity-distanceto}

```syntax
*entity*.DistanceTo(*other*)
```

Returns the distance between the two entities in the world, from [[EntityDistance]].

#### Parameters
- *other* — an `Entity`. `Nothing` raises runtime error [[rt91]] (Object variable not set).

#### Returns
A `Double` in metres.

#### Example
```basic
' Two pivots 5 m apart
Dim a As New Entity(CreatePivot())
Dim b As New Entity(CreatePivot())
b.Position(3, 4, 0)
Print "distance: " & a.DistanceTo(b)
```
```output
distance: 5
```

#### See also
[[EntityDistance]] · [[Entity.WorldX]]

### Entity.Child {#cls-entity-child}

```syntax
*entity*.Child(*name*)
```

Returns an `Entity` for the named node below this entity, from [[FindChild]]. When no node has that name, the result is
an empty child that can still be moved. It is never `Nothing`.

#### Parameters
- *name* — the name of the node in the model, a `String`. Upper and lower case do not matter.

#### Returns
A new `Entity`. The same name gives the same handle again.

#### Example
```basic
' Child returns the same handle for the same name
Dim car As New Entity(CreateCube())
Dim wheel As Entity = car.Child("wheel")
Print "wheel " & wheel.Handle & ", again " & car.Child("wheel").Handle
```
```output
wheel 2, again 2
```

#### See also
[[FindChild]] · [[LoadMesh]]

### Entity.SetColor {#cls-entity-setcolor}

```syntax
*entity*.SetColor(*c*)
```

Sets the colour of the entity and of every mesh below it, with [[EntityColor]].

#### Parameters
- *c* — the colour, for example from [[RGB]].

#### See also
[[EntityColor]] · [[Material]]

### Entity.SetPBR {#cls-entity-setpbr}

```syntax
*entity*.SetPBR(*m*, *r*)
```

Sets how metallic and how rough the entity looks, with [[EntityPBR]].

#### Parameters
- *m* — the metalness, a `Double` from 0 to 1.
- *r* — the roughness, a `Double` from 0 to 1.

#### See also
[[EntityPBR]] · [[Material]]

### Entity.SetEmissive {#cls-entity-setemissive}

```syntax
*entity*.SetEmissive(*c*[, *i*])
```

Makes the entity glow in colour *c*, with [[EntityEmissive]].

#### Parameters
- *c* — the glow colour. 0 (black) turns the glow off.
- *i* — the intensity, a `Double` of 0 or more that defaults to 1.

#### See also
[[EntityEmissive]] · [[WorldBloom]]

### Entity.SetAlpha {#cls-entity-setalpha}

```syntax
*entity*.SetAlpha(*a*)
```

Sets the opacity of the entity, with [[EntityAlpha]].

#### Parameters
- *a* — a `Double` from 0 (invisible) to 1 (solid).

#### See also
[[EntityAlpha]] · [[Entity.Hide]]

### Entity.SetTexture {#cls-entity-settexture}

```syntax
*entity*.SetTexture(*t*[, *slot*])
```

Puts a texture into a slot of the entity, with [[EntityTexture]]. `Nothing` removes the texture from the slot.

#### Parameters
- *t* — a [[Texture]], or `Nothing`.
- *slot* — `"color"`, `"emissive"`, `"normal"`, `"roughness"` or `"bump"`, a `String` that defaults to `"color"`. The
  word is checked when the program runs, so a wrong one raises runtime error [[rt5]].

#### Example
```basic
' Put a texture on a cube, then take it off again
Dim cube As New Entity(CreateCube())
Dim tex As Texture = Texture.FromImage(CreateImage(8, 8))
cube.SetTexture(tex)
cube.SetTexture(Nothing)
Print "texture " & tex.Handle & " is off again"
```
```output
texture 1 is off again
```

#### See also
[[EntityTexture]] · [[Texture]]

### Entity.SetShadows {#cls-entity-setshadows}

```syntax
*entity*.SetShadows(*cast*[, *receive*])
```

Sets whether the entity casts and receives shadows, with [[EntityShadow]].

#### Parameters
- *cast* — a `Boolean`: `True` casts shadows.
- *receive* — a `Boolean` that defaults to `True`: `True` shows the shadows of others on the entity.

#### See also
[[EntityShadow]] · [[LightShadow]]

### Entity.Body {#cls-entity-body}

```syntax
*entity*.Body(*kind*, *shape*[, *mass*])
```

Gives the entity a physics body, with [[AddBody]].

#### Parameters
- *kind* — `"dynamic"`, `"static"` or `"kinematic"`.
- *shape* — `"box"`, `"sphere"`, `"capsule"`, `"cylinder"`, `"cone"`, `"hull"` or `"mesh"`.
- *mass* — the mass in kilograms, a `Double` that defaults to 1.

#### Remarks
- The words pass through a variable, so the compiler does not check them. A wrong word raises runtime error [[rt5]].

#### See also
[[AddBody]] · [[Entity.Push]] · [[Entity.Velocity]]

### Entity.Push {#cls-entity-push}

```syntax
*entity*.Push(*x*, *y*, *z*)
```

Pushes the entity's dynamic body at its centre with an impulse along the world axes, with [[ApplyImpulse]].

#### Parameters
- *x*, *y*, *z* — the impulse in newton seconds, `Double` values.

#### See also
[[ApplyImpulse]] · [[Entity.Velocity]]

### Entity.Velocity {#cls-entity-velocity}

```syntax
*entity*.Velocity(*x*, *y*, *z*)
```

Sets the velocity of the entity's body in metres per second, with [[SetVelocity]].

#### Parameters
- *x*, *y*, *z* — the velocity along the world axes, `Double` values.

#### Example
```basic
' Throw a ball upward at 4.5 m/s
Dim ball As New Entity(CreateSphere())
ball.Body("dynamic", "sphere")
ball.Velocity(0, 4.5, 0)
Print "speed up: " & ball.VY & ", resting: " & ball.Sleeping
```
```output
speed up: 4.5, resting: False
```

#### See also
[[SetVelocity]] · [[Entity.VY]] · [[Entity.Push]]

### Entity.VX {#cls-entity-vx}

```syntax
*entity*.VX
```

A read-only property: the x velocity of the entity's body, from [[VelocityX]].

#### Returns
A `Double` in metres per second.

#### See also
[[Entity.VY]] · [[Entity.VZ]] · [[Entity.Velocity]]

### Entity.VY {#cls-entity-vy}

```syntax
*entity*.VY
```

A read-only property: the y velocity of the entity's body, from [[VelocityY]].

#### Returns
A `Double` in metres per second.

#### See also
[[Entity.VX]] · [[Entity.VZ]] · [[Entity.Velocity]]

### Entity.VZ {#cls-entity-vz}

```syntax
*entity*.VZ
```

A read-only property: the z velocity of the entity's body, from [[VelocityZ]].

#### Returns
A `Double` in metres per second.

#### See also
[[Entity.VX]] · [[Entity.VY]] · [[Entity.Velocity]]

### Entity.Sleeping {#cls-entity-sleeping}

```syntax
*entity*.Sleeping
```

A read-only property: `True` when the entity's body has come to rest, from [[BodySleeping]].

#### Returns
A `Boolean`.

#### See also
[[BodySleeping]] · [[Entity.Body]]

### Entity.Emit {#cls-entity-emit}

```syntax
*entity*.Emit(*sound*[, *volume*[, *pitch*[, *looped*]]])
```

Plays a sound from the position of the entity, with [[EmitSound]].

#### Parameters
- *sound* — the handle of a sound from [[LoadSound]].
- *volume* — a `Double` from 0 to 4 that defaults to 1.
- *pitch* — a `Double` from 0.25 to 4 that defaults to 1.
- *looped* — a `Boolean` that defaults to `False`.

#### Example
```basic runtime-error=5
' Sound 0 was never loaded, so there is nothing to play
Dim bell As New Entity(CreateSphere())
bell.Emit(0)
```

#### See also
[[EmitSound]] · [[Camera3D.Listen]] · [[3d-sound]]
````

- [ ] **Step 6: Edit `ref/e.md`, insert the Entity builtins before `Enum`**

Step 5 put the class block in front of `## Enum`. This insert lands between the end of the class block and `Enum`, which keeps the alphabetical order.

Old:
```
## Enum {#ref-enum}
```
New: the block below, then one blank line, then `## Enum {#ref-enum}` unchanged.

````markdown
## EntityAlpha {#ref-entityalpha}

{{signatures EntityAlpha}}

Sets the opacity of an entity and of every mesh below it.

#### Parameters
- *entity* — the handle of an entity.
- *alpha* — a `Double` from 0 (invisible) to 1 (solid, the default).

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or *alpha* is outside 0 to 1.

#### Remarks
- An entity with alpha 0 cannot be seen, but [[CameraPick]] still hits it. [[HideEntity]] hides it from both.
- Transparent surfaces are drawn after the solid ones. Where several transparent entities overlap, the nearer one can
  be drawn first.
- The interpreter and the Node model mode check the value but keep no materials.

#### Example
```basic
' A pane of pale blue glass
Dim glass As Integer = CreateCube()
ScaleEntity glass, 2, 1.5, 0.02
EntityColor glass, RGB(150, 220, 255)
EntityAlpha glass, 0.3
Print "glass " & glass
```
```output
glass 1
```

```basic runtime-error=5
' Alpha is at most 1
Dim glass As Integer = CreateCube()
EntityAlpha glass, 1.5
```

#### See also
[[EntityColor]] · [[HideEntity]] · [[CreateTexture]] · [[3d-look]]

## EntityColor {#ref-entitycolor}

{{signatures EntityColor}}

Sets the colour of an entity and of every mesh below it, including the entities attached to it.

#### Parameters
- *entity* — the handle of an entity.
- *color* — the colour, for example from [[RGB]].

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- A colour texture ([[EntityTexture]]) is tinted by the colour. Use white to show the texture as it is.
- A built mesh multiplies the colour with its vertex colours ([[VertexColor]]).
- Lights, cameras, emitters and point clouds have no surface; `EntityColor` changes nothing on them. [[LightColor]] and
  [[EmitterLook]] set their colours.
- A [[CopyEntity]] copy shares its materials with the original until either one changes its look, so colouring one
  never colours the other.
- The interpreter and the Node model mode keep no materials.

#### Example
```basic
' Colour a whole group through its pivot, then give the roof its own colour
Dim rig As Integer = CreatePivot()
Dim cabin As Integer = CreateCube()
Dim roof As Integer = CreateCone(4)
EntityParent cabin, rig
EntityParent roof, rig
EntityColor rig, RGB(200, 60, 40)
EntityColor roof, RGB(90, 60, 40)
Print "group " & rig & " coloured"
```
```output
group 1 coloured
```

#### See also
[[EntityPBR]] · [[EntityTexture]] · [[EntityEmissive]] · [[3d-look]]

## EntityDistance {#ref-entitydistance}

{{signatures EntityDistance}}

Returns the distance between two entities in the world.

#### Parameters
- *a*, *b* — the handles of the two entities.

#### Returns
A `Double` in metres, measured between the world positions of the two entities, whatever their parents are.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when one of the entities does not exist.

#### Remarks
- The distance runs between the entities' positions, not between their surfaces.
- The interpreter and the Node model mode compute it exactly as the browser does.

#### Example
```basic
' Two pivots 5 m apart
Dim q As Integer = CreatePivot()
Dim r As Integer = CreatePivot()
PositionEntity q, 3, 4, 0
Print "distance: " & EntityDistance(q, r)
```
```output
distance: 5
```

```basic runtime-error=5
' The second entity was freed
Dim a As Integer = CreatePivot()
Dim b As Integer = CreatePivot()
FreeEntity b
Print EntityDistance(a, b)
```

#### See also
[[EntityX]] · [[PointEntity]] · [[3d-scenes]]

## EntityEmissive {#ref-entityemissive}

{{signatures EntityEmissive}}

Makes an entity and every mesh below it glow in a colour, as if lit from inside.

#### Parameters
- *entity* — the handle of an entity.
- *color* — the glow colour. 0 (black), the default of every mesh, turns the glow off.
- *intensity* — the strength, a `Double` of 0 or more that defaults to 1.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or *intensity* is below 0.

#### Remarks
- The glow does not light other entities. Add a point light ([[CreateLight]]) at the same place for that.
- With [[WorldBloom]], a part glows when *intensity* × the brightness of *color* rises about 1 above the bloom
  threshold. Under [[WorldSun]] with threshold 1.5, white needs an intensity of 2.5 or more. A blue orb of
  `RGB(80, 180, 255)` at intensity 6 reaches about 2.5.
- An emissive texture ([[EntityTexture]] slot `"emissive"`) shows only where the glow colour is not black.
- The interpreter and the Node model mode check the value but keep no materials.

#### Example
```basic
' A bulb that glows warm white, bright enough for bloom at threshold 1.5
Dim bulb As Integer = CreateSphere()
ScaleEntity bulb, 0.2, 0.2, 0.2
EntityEmissive bulb, RGB(255, 240, 200), 3
Print "bulb " & bulb & " glows"
```
```output
bulb 1 glows
```

```basic runtime-error=5
' The intensity cannot be negative
Dim bulb As Integer = CreateSphere()
EntityEmissive bulb, RGB(255, 0, 0), -1
```

#### See also
[[WorldBloom]] · [[EntityColor]] · [[CreateLight]] · [[3d-look]]

## EntityFlat {#ref-entityflat}

{{signatures EntityFlat}}

Shades an entity and every mesh below it with flat facets, or smoothly again.

#### Parameters
- *entity* — the handle of an entity.
- *on* — a `Boolean`: `True` shows flat facets and `False` shades smoothly.

#### Errors
- Compile error [[WB2011]] when *on* is a number such as `1`. Write `True` or `False`.
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- Flat facets give a low-poly look, best with few segments, such as `CreateSphere(6)`.
- The interpreter and the Node model mode keep no materials.

#### Example
```basic
' A low-poly gem: few segments, flat facets
Dim gem As Integer = CreateSphere(6)
EntityFlat gem, True
Print "gem " & gem
```
```output
gem 1
```

```basic error=WB2011
' Mistake: the switch is a Boolean; write True, not 1
Dim gem As Integer = CreateSphere(6)
EntityFlat gem, 1
```

#### See also
[[EntityWireframe]] · [[CreateSphere]] · [[3d-look]]

## EntityParent {#ref-entityparent}

{{signatures EntityParent}}

Attaches an entity to a parent entity. From then on the entity moves, turns and scales with its parent.

#### Parameters
- *entity* — the handle of the entity to attach.
- *parent* — the handle of the new parent, or 0 for the world.
- *keepWorld* — a `Boolean` that defaults to `True`. With `True` the entity keeps its place in the world, and its
  local position changes. With `False` it keeps its local position, which is now measured from the parent.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity or the parent does not exist, or when the parent is the
  entity itself or lies below it.

#### Remarks
- [[PositionEntity]], [[EntityX]] and the other local builtins work in the parent's space. With *global* `True` they
  work in the world.
- [[HideEntity]] and [[FreeEntity]] of a parent act on everything below it.
- An entity with a parent cannot get a body ([[AddBody]]). A dynamic body moves its entity only while the entity is
  top-level.
- The interpreter and the Node model mode compute parents exactly as the browser does.

#### Example
```basic
' A moon on a turned arm: its local z becomes a world x
Dim arm As Integer = CreatePivot()
PositionEntity arm, 10, 0, 0
RotateEntity arm, 0, 90, 0
Dim moon As Integer = CreateSphere()
EntityParent moon, arm, False
PositionEntity moon, 0, 0, -2
Print "moon in the world: " & CLng(EntityX(moon, True)) & ", " & CLng(EntityZ(moon, True))
Print "moon local z: " & EntityZ(moon)
```
```output
moon in the world: 8, 0
moon local z: -2
```

```basic runtime-error=5
' An entity cannot hang below its own child
Dim arm As Integer = CreatePivot()
Dim moon As Integer = CreateSphere()
EntityParent moon, arm
EntityParent arm, moon
```

#### See also
[[CreatePivot]] · [[EntityX]] · [[FreeEntity]] · [[3d-scenes]]

## EntityPBR {#ref-entitypbr}

{{signatures EntityPBR}}

Sets how metallic and how rough an entity and every mesh below it look.

#### Parameters
- *entity* — the handle of an entity.
- *metalness* — a `Double` from 0 to 1. 0, the default, is plastic, wood or stone; 1 is metal.
- *roughness* — a `Double` from 0 to 1. 0 is a mirror finish and 1 is fully matt. The default is 0.5.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist, or *metalness* or *roughness* is
  outside 0 to 1.

#### Remarks
- Metal shows little of its own light and much of its surroundings. It looks best with [[WorldSky]] or [[WorldSun]],
  whose light the metal reflects.
- A texture in the slot `"roughness"` ([[EntityTexture]]) varies the roughness across the surface.
- The interpreter and the Node model mode check the values but keep no materials.

#### Example
```basic
' Polished gold: fully metallic and fairly smooth
Dim ring As Integer = CreateTorus()
EntityColor ring, RGB(255, 200, 80)
EntityPBR ring, 1, 0.25
Print "gold ring " & ring
```
```output
gold ring 1
```

```basic runtime-error=5
' Metalness runs from 0 to 1
Dim ring As Integer = CreateTorus()
EntityPBR ring, 2, 0.5
```

#### See also
[[EntityColor]] · [[EntityEmissive]] · [[WorldEnvironment]] · [[3d-look]]

## EntityPickable {#ref-entitypickable}

{{signatures EntityPickable}}

Sets whether [[CameraPick]] can hit an entity.

#### Parameters
- *entity* — the handle of an entity.
- *on* — a `Boolean`: `True`, the default of every entity, lets picks hit it, and `False` lets them pass through.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The setting covers the entity's meshes and the meshes below it, down to the next entity with its own handle. That
  entity keeps its own setting.
- Emitters and point clouds are never hit, whatever the setting.
- A [[CopyEntity]] copy takes the setting of the original.
- The interpreter and the Node model mode never pick, so the setting has no effect there.

#### Example
```basic
' The ground should not catch the clicks meant for the units on it
Dim ground As Integer = CreatePlane()
ScaleEntity ground, 50, 1, 50
EntityPickable ground, False
Print "ground " & ground & " ignores picks"
```
```output
ground 1 ignores picks
```

#### See also
[[CameraPick]] · [[PickedEntity]] · [[physics]]

## EntityPitch {#ref-entitypitch}

{{signatures EntityPitch}}

Returns the pitch of an entity in degrees: how far it tilts up or down.

#### Parameters
- *entity* — the handle of an entity.

#### Returns
A `Double` in degrees, relative to the parent. A positive pitch tilts the front (-Z) up.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- Pitch, yaw and roll apply in the order yaw, then pitch, then roll.
- After [[RotateEntity]] the angles read back as they were set. After [[TurnEntity]], [[LookAt]], [[PointEntity]] or
  a physics step they are worked out again from the rotation: the pitch then lies from -90 to 90, the yaw and the roll
  from -180 to 180.
- The interpreter and the Node model mode compute the angles exactly as the browser does.

#### Example
```basic
' Look at a point 1 m lower and 1 m ahead: a pitch of -45 degrees
Dim cam As Integer = CreateCamera()
LookAt cam, 0, -1, -1
Print "pitch: " & CLng(EntityPitch(cam))
```
```output
pitch: -45
```

#### See also
[[EntityYaw]] · [[EntityRoll]] · [[RotateEntity]] · [[3d-scenes]]

## EntityRoll {#ref-entityroll}

{{signatures EntityRoll}}

Returns the roll of an entity in degrees: how far it banks to the side.

#### Parameters
- *entity* — the handle of an entity.

#### Returns
A `Double` in degrees, relative to the parent.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The angles follow the rules of [[EntityPitch]].
- [[TurnEntity]] turns around the entity's own axes. A tilt followed by a turn around the entity's own up axis
  therefore reads back as a roll, as the example shows.

#### Example
```basic
' Tilt 30 degrees, then turn 90 degrees around the own up axis: the tilt becomes a roll
Dim wing As Integer = CreateCube()
RotateEntity wing, 30, 0, 0
TurnEntity wing, 0, 90, 0
Print "pitch " & CLng(EntityPitch(wing)) & ", yaw " & CLng(EntityYaw(wing)) & ", roll " & CLng(EntityRoll(wing))
```
```output
pitch 0, yaw 90, roll 30
```

#### See also
[[EntityPitch]] · [[EntityYaw]] · [[TurnEntity]]

## EntityShadow {#ref-entityshadow}

{{signatures EntityShadow}}

Sets whether an entity and every mesh below it cast shadows and receive them.

#### Parameters
- *entity* — the handle of an entity.
- *cast* — a `Boolean`: `True` casts shadows onto other entities.
- *receive* — a `Boolean` that defaults to `True`: `True` shows the shadows of other entities on this one.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- Every new mesh casts and receives shadows. Shadows appear only when [[WorldShadows]] is on and a light has
  [[LightShadow]].
- Turn casting off for entities that should not darken the world, such as glass or a distant backdrop.
- The interpreter and the Node model mode keep no shadow settings.

#### Example
```basic
' A glass pane: shadows fall on it, but it casts none
Dim pane As Integer = CreateCube()
ScaleEntity pane, 2, 1.5, 0.02
EntityAlpha pane, 0.25
EntityShadow pane, False
Print "pane " & pane & " casts no shadow"
```
```output
pane 1 casts no shadow
```

#### See also
[[WorldShadows]] · [[LightShadow]] · [[3d-look]]

## EntityTexture {#ref-entitytexture}

{{signatures EntityTexture}}

Puts a texture into one slot of an entity and of every mesh below it. Texture 0 removes the texture from the slot.

#### Parameters
- *entity* — the handle of an entity.
- *texture* — a texture from [[LoadTexture]] or [[CreateTexture]], or 0.
- *slot* — a `String` in any case that defaults to `"color"`:
  - `"color"` — the picture on the surface, tinted by [[EntityColor]];
  - `"emissive"` — where the surface glows, in the colour of [[EntityEmissive]];
  - `"normal"` — a normal map, which adds fine bumps to the lighting;
  - `"roughness"` — its green channel varies the roughness of [[EntityPBR]];
  - `"bump"` — a grey height map: bright parts look raised.

#### Errors
- Compile error [[WB2501]] when *slot* is a string literal that is not one of the five words.
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist, *slot* is unknown, or *texture* is
  neither 0 nor a live texture.

#### Remarks
- [[AddVertex]] gives a built mesh its texture coordinates. Primitives and models bring their own.
- A colour texture whose image has transparent pixels cuts those parts out of the surface.
- [[FreeTexture]] removes a texture from every slot that shows it.
- The interpreter and the Node model mode check the arguments but keep no materials.

#### Example
```basic
' A checker texture as the colour and as a bump map of a cube
Dim img As Integer = CreateImage(2, 2)
SetPixel img, 0, 0, RGB(255, 255, 255)
SetPixel img, 1, 1, RGB(255, 255, 255)
SetPixel img, 1, 0, RGB(40, 40, 40)
SetPixel img, 0, 1, RGB(40, 40, 40)
Dim checker As Integer = CreateTexture(img)
Dim cube As Integer = CreateCube()
EntityTexture cube, checker
EntityTexture cube, checker, "bump"
Print "texture " & checker & " on cube " & cube
```
```output
texture 1 on cube 1
```

```basic error=WB2501
' Mistake: the colour slot is "color", not "diffuse"
Dim cube As Integer = CreateCube()
EntityTexture cube, 0, "diffuse"
```

#### See also
[[CreateTexture]] · [[LoadTexture]] · [[TextureRepeat]] · [[3d-look]]

## EntityWireframe {#ref-entitywireframe}

{{signatures EntityWireframe}}

Draws an entity and every mesh below it as a wire frame of its triangles, or solid again.

#### Parameters
- *entity* — the handle of an entity.
- *on* — a `Boolean`: `True` draws the wire frame and `False` draws the surface.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- A wire frame shows how a mesh is built, which helps when you build one with [[AddTriangle]].
- The interpreter and the Node model mode keep no materials.

#### Example
```basic
' Show a sphere as its frame of triangles
Dim ball As Integer = CreateSphere(12)
EntityWireframe ball, True
Print "wire ball " & ball
```
```output
wire ball 1
```

#### See also
[[EntityFlat]] · [[CreateMesh]] · [[3d-look]]

## EntityX {#ref-entityx}

{{signatures EntityX}}

Returns the x position of an entity: in its parent's space, or in the world when *global* is `True`.

#### Parameters
- *entity* — the handle of an entity.
- *global* — a `Boolean` that defaults to `False`.

#### Returns
A `Double` in metres. For a top-level entity both answers are the same.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- [[EntityY]] and [[EntityZ]] give the other two coordinates in the same way.
- The interpreter and the Node model mode compute positions exactly as the browser does.

#### Example
```basic
' A cube 2 m to the right of a pivot that stands at x 10
Dim hub As Integer = CreatePivot()
PositionEntity hub, 10, 0, 0
Dim kid As Integer = CreateCube()
EntityParent kid, hub, False
PositionEntity kid, 2, 0, 0
Print "local x: " & EntityX(kid) & ", world x: " & EntityX(kid, True)
```
```output
local x: 2, world x: 12
```

```basic runtime-error=5
' The ball was freed
Dim ball As Integer = CreateSphere()
FreeEntity ball
Print EntityX(ball)
```

#### See also
[[EntityY]] · [[EntityZ]] · [[PositionEntity]] · [[EntityParent]]

## EntityY {#ref-entityy}

{{signatures EntityY}}

Returns the y position of an entity: in its parent's space, or in the world when *global* is `True`.

#### Parameters
- *entity* — the handle of an entity.
- *global* — a `Boolean` that defaults to `False`.

#### Returns
A `Double` in metres. Y points up.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Example
```basic
' A ball placed 3 m up
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 3, 0
Print "height: " & EntityY(ball)
```
```output
height: 3
```

#### See also
[[EntityX]] · [[EntityZ]] · [[PositionEntity]]

## EntityYaw {#ref-entityyaw}

{{signatures EntityYaw}}

Returns the yaw of an entity in degrees: how far it is turned around the vertical axis.

#### Parameters
- *entity* — the handle of an entity.

#### Returns
A `Double` in degrees, relative to the parent. Yaw 0 faces -Z, yaw 90 faces -X and yaw -90 faces +X.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The angles follow the rules of [[EntityPitch]].

#### Example
```basic
' Facing +X is a yaw of -90 degrees, because the front is -Z
Dim cam As Integer = CreateCamera()
LookAt cam, 1, 0, 0
Print "yaw: " & CLng(EntityYaw(cam))
```
```output
yaw: -90
```

#### See also
[[EntityPitch]] · [[EntityRoll]] · [[TurnEntity]] · [[3d-scenes]]

## EntityZ {#ref-entityz}

{{signatures EntityZ}}

Returns the z position of an entity: in its parent's space, or in the world when *global* is `True`.

#### Parameters
- *entity* — the handle of an entity.
- *global* — a `Boolean` that defaults to `False`.

#### Returns
A `Double` in metres. Every entity faces -Z, so moving forward makes z smaller while the entity is unturned.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Example
```basic
' A camera at z 10 moves 4 m forward
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 0, 10
MoveEntity cam, 0, 0, -4
Print "z: " & EntityZ(cam)
```
```output
z: 6
```

#### See also
[[EntityX]] · [[EntityY]] · [[MoveEntity]]
````

- [ ] **Step 7: Generate the handbook (HTML only)**

Run:
```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp npm run build:wasbas-manual -- --html-only && git status --short -- ui/wasbas-manual
```
Expected:
- `wasbas-manual: wrote ui/wasbas-manual (N files, M examples)`. M is 45 more than after G2a. If it differs, recount the fences of this task.
- No problem lines.
- The `pending link` lines for E names, `Entity` and `Entity.*` are gone.
- `git status` lists `ui/wasbas-manual/chapters/reference-e.html` and the index, search, examples, toc and build files. Other chapter files may change too, where their pending links now resolve.

Run the build a second time. It must leave `git status --short -- ui/wasbas-manual` unchanged, which shows the build is deterministic. Then run:
```bash
git status --short -- documentation scripts internal ui/js ui/css
```
Expected: only `documentation/wasbas-manual/en/ref/e.md` from this task. Leave foreign dirty paths alone.

- [ ] **Step 8: Tests**

Run:
```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/manual -run '(?i)(TestExamples|TestFresh|TestCoverage)' -count=1 -v
```
Expected:
- `--- PASS: TestExamples`, `--- PASS: TestFresh` and `--- PASS: TestCoverage`.
- `TestCoverage` logs `coverage is partial: N of M names have no entry`, with N 62 lower than after G2a. The 62 names are 22 builtins, `entity` and its 39 members.
- A stale-PDF warning from `TestFresh` is allowed.

Count the PASS lines as evidence. Do not add a test.

- [ ] **Step 9: Commit**

Run:
```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected: the result is `partial` because of foreign dirty files, and no code symbol comes from this task. If a `.go`, `.js` or `.bas` symbol from this task shows up, stop.

Then run:
```bash
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas): reference E for emitters and entities, class Entity" -- documentation/wasbas-manual/en/ref/e.md $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected: one new commit that contains only these paths. Never run git add, commit, stash or reset yourself, and do not push.

### Task G3a: Reference entries F, H, L and M, and the classes Light, Material and Mesh

This task adds:
- 12 builtin entries;
- the classes `Light` (5 members), `Material` (9 members) and `Mesh` (13 members);
- the new reference file `ref/h.md`.

It changes Markdown and the `manual.json` chapter list only.

**Files:**
- Modify: `documentation/wasbas-manual/en/ref/f.md`. FindChild goes before `Fix`, FreeEntity before `FreeFile`, and FreeTexture before `Function`.
- Create: `documentation/wasbas-manual/en/ref/h.md`, holding HideEntity.
- Modify: `documentation/wasbas-manual/manual.json`. Add `"ref/h"` between `"ref/g"` and `"ref/i"`.
- Modify: `documentation/wasbas-manual/en/ref/l.md`:
  - update the summary and the intro;
  - insert the class Light, LightColor, LightCone, LightRange and LightShadow before `Line`;
  - insert LoadMesh before `LoadSound`, LoadTexture before `Locate`, and LookAt before `Loop`.
- Modify: `documentation/wasbas-manual/en/ref/m.md`:
  - update the summary and the intro;
  - insert the class Material before `Max`, the class Mesh before `Mid`, and MoveEntity before `MyBase`.
- Regenerate: `ui/wasbas-manual/**`.

**Minimal tests:** use the existing `TestExamples`, `TestFresh` and `TestCoverage` only. Add no tests. The text below holds 32 examples, counted from the fences:
- 15 `run`;
- 15 `runtime-error`;
- 2 `no-run`.

Every `run` output is the interpreter model's value:
- the handles and limits come from `g3d_handles.out` and `g3d_model.out`;
- the angles were checked against `g3d_transforms.out`;
- every computed angle and every rotated position goes through `CLng`.

In the checker, asset loads stop with 53, because `documentation/wasbas-manual/assets/` does not exist. So `LoadMesh`, `LoadTexture` and `Mesh.Load` use `runtime-error=53`, `runtime-error=52` or `no-run`.

**Settled facts used:**
- The `FindChild` sentence is the settled DocEN after R3.
- The Go model raises 7 when FindChild needs a new placeholder and the entity limit is reached.
- The CR-F6 limitation appears once, in the `LoadMesh` entry, because chapter 42 does not mention it.

**Breaks and fixes:** apply the same rules as in G2a.
- **An output differs.** Check the text against `internal/wasbas/host/g3d.go`, then fix only the `output` fence. If the model contradicts the text, stop and report.
- **The build reports an unknown chapter, or a chapter missing from `manual.json`.** Check that the file is `en/ref/h.md` and that its front matter id is `reference-h`.
- **`pending link` lines.** Lines for names of G3b remain, such as `PositionEntity`, `RotateEntity`, `Texture`, `WorldShadows` and `ShowEntity`.

- [ ] **Step 1: Precondition**

Run:
```bash
git log --oneline -3 -- documentation/wasbas-manual/en/ref/e.md
git status --short -- documentation/wasbas-manual ui/wasbas-manual
```
Expected:
- The first command shows the G2b commit `docs(wasbas): reference E for emitters and entities, class Entity`.
- The second command prints nothing.

If G2b is missing or a path is dirty, stop and report it. Never stash or reset.

- [ ] **Step 2: Impact analysis**

This task edits Markdown and the JSON chapter list only. It changes no function, class or method, so GitNexus `impact` does not apply. Do not edit any `.go`, `.js`, `.mjs` or `.bas` file in this task.

- [ ] **Step 3: Edit `ref/f.md`**

The front matter stays as it is: False to Function.

Edit 3a: insert before `Fix`. Old:
```
## Fix {#ref-fix}
```
New: the block below, then one blank line, then `## Fix {#ref-fix}` unchanged.

````markdown
## FindChild {#ref-findchild}

{{signatures FindChild}}

Returns the handle of the named node below an entity, or of an empty child when no node has that name; never 0.

#### Parameters
- *entity* — the handle of an entity, usually a model from [[LoadMesh]].
- *name* — the name of the node, a `String`. Upper and lower case do not matter.

#### Returns
An `Integer` handle. It is never 0.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.
- Runtime error [[rt7]] (Out of memory) when a new handle is needed and 50,000 entities are live.

#### Remarks
- A model file names its parts, such as `Wheel` or `Door`. A name is also found in the form that three.js stores it:
  spaces become `_`, and the characters `[ ] . : /` are left out.
- When no node has the name, `FindChild` makes an empty child below the entity. The child can be moved, and other
  entities can be attached to it, so a program can mark a point on any entity.
- The same entity and name give the same handle again while the child lives.
- A child moves with its model. Move, turn, hide or colour the child to change that part alone. [[FreeEntity]] on a
  child removes that part from the model.
- A child cannot have a body. [[CopyEntity]] of a child gives a new top-level model.
- The interpreter and the Node model mode read no model files, so they always make the empty child.

#### Example
```basic
' An empty child marks the top of a pole and moves with it
Dim pole As Integer = CreateCylinder()
Dim tip As Integer = FindChild(pole, "tip")
PositionEntity tip, 0, 1, 0
PositionEntity pole, 5, 0, 0
Print "tip " & tip & " at world x " & EntityX(tip, True) & ", y " & EntityY(tip, True)
```
```output
tip 2 at world x 5, y 1
```

```basic runtime-error=5
' The cube was freed, so it has no children to find
Dim cube As Integer = CreateCube()
FreeEntity cube
Print FindChild(cube, "lid")
```

#### See also
[[LoadMesh]] · [[Entity.Child]] · [[EntityParent]] · [[3d-look]]
````

Edit 3b: insert before `FreeFile`. Old:
```
## FreeFile {#ref-freefile}
```
New: the block below, then one blank line, then `## FreeFile {#ref-freefile}` unchanged.

````markdown
## FreeEntity {#ref-freeentity}

{{signatures FreeEntity}}

Frees an entity with everything below it, its body and its looping sounds.

#### Parameters
- *entity* — the handle of an entity.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The handles of the entity and of every entity below it become invalid, and using one raises runtime error [[rt5]].
  Handles are not reused: the next entity gets a new number.
- The bodies of the freed entities leave the physics world. Their looping sounds from [[EmitSound]] stop, and one-shot
  sounds play to their end.
- Textures and images stay. [[FreeTexture]] and [[FreeImage]] free them.
- [[ClearWorld]] frees the whole world at once. To take an entity out of sight for a while, use [[HideEntity]], which
  keeps the handle.

#### Example
```basic
' Freeing a parent frees its child too; the next handle is new
Dim hub As Integer = CreatePivot()
Dim cube As Integer = CreateCube()
EntityParent cube, hub
FreeEntity hub
Dim fresh As Integer = CreatePivot()
Print "new handle: " & fresh
```
```output
new handle: 3
```

```basic runtime-error=5
' The cube was freed together with its parent
Dim hub As Integer = CreatePivot()
Dim cube As Integer = CreateCube()
EntityParent cube, hub
FreeEntity hub
ShowEntity cube
```

#### See also
[[ClearWorld]] · [[HideEntity]] · [[RemoveBody]] · [[3d-scenes]]
````

Edit 3c: insert before `Function`. Old:
```
## Function {#ref-function}
```
New: the block below, then one blank line, then `## Function {#ref-function}` unchanged.

````markdown
## FreeTexture {#ref-freetexture}

{{signatures FreeTexture}}

Frees a texture. Its handle becomes invalid.

#### Parameters
- *texture* — the handle of a texture from [[LoadTexture]] or [[CreateTexture]].

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *texture* is not a live texture.

#### Remarks
- The texture leaves every slot of every entity that showed it.
- Texture handles are not reused. Freeing makes room under the limit of 1,024 live textures.
- The image that a texture was made from stays. [[FreeImage]] frees it.

#### Example
```basic
' Free a texture; the next one gets a new handle
Dim img As Integer = CreateImage(4, 4)
Dim t1 As Integer = CreateTexture(img)
FreeTexture t1
Dim t2 As Integer = CreateTexture(img)
Print "first " & t1 & ", next " & t2
```
```output
first 1, next 2
```

```basic runtime-error=5
' A texture can be freed only once
Dim img As Integer = CreateImage(4, 4)
Dim t1 As Integer = CreateTexture(img)
FreeTexture t1
FreeTexture t1
```

#### See also
[[CreateTexture]] · [[LoadTexture]] · [[EntityTexture]] · [[3d-look]]
````

- [ ] **Step 4: Create `ref/h.md`**

File: `documentation/wasbas-manual/en/ref/h.md`

````markdown
---
id: reference-h
title: HideEntity
summary: The builtin HideEntity, with its form, rules and examples.
---

This part of the reference covers every builtin whose name starts with H. Each entry gives the form, the rules and an
example.

## HideEntity {#ref-hideentity}

{{signatures HideEntity}}

Hides an entity and everything below it. A hidden entity is not drawn, and [[CameraPick]] does not hit it.

#### Parameters
- *entity* — the handle of an entity.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- [[ShowEntity]] shows the entity again. The handle stays valid all the time.
- Hiding stops only the drawing. A body still moves and collides, a sound from [[EmitSound]] still plays, and the
  transform builtins still work.
- A hidden light gives no light, and the particles of a hidden emitter are not drawn.
- The children of a hidden entity stay hidden, even when [[ShowEntity]] shows one of them.
- The interpreter and the Node model mode record the visibility only.

#### Example
```basic
' A door that hides and comes back
Dim door As Integer = CreateCube()
HideEntity door
ShowEntity door
Print "door " & door & " is back"
```
```output
door 1 is back
```

```basic runtime-error=5
' A freed entity cannot be hidden
Dim door As Integer = CreateCube()
FreeEntity door
HideEntity door
```

#### See also
[[ShowEntity]] · [[EntityAlpha]] · [[FreeEntity]] · [[3d-scenes]]
````

The file ends with one newline after the `See also` line.

- [ ] **Step 5: Edit `manual.json`**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```
"ref/g", "ref/i"
```
New:
```
"ref/g", "ref/h", "ref/i"
```

- [ ] **Step 6: Edit `ref/l.md`**

Edit 6a, the summary. Old:
```
summary: The keywords, builtins and the List class from LBound to LTrim, with their forms, rules and examples.
```
New:
```
summary: The keywords, builtins and the classes Light and List from LBound to LTrim, with their forms, rules and examples.
```

Edit 6b, the intro. Old:
```
This part of the reference covers every keyword, builtin and prelude class whose name starts with L. The class `List`
has its own entry, and one heading for each of its members. Each entry gives the form, the rules and an example.
```
New:
```
This part of the reference covers every keyword, builtin and prelude class whose name starts with L. The classes `Light`
and `List` have their own entries, and one heading for each of their members. Each entry gives the form, the rules and
an example.
```

Edit 6c: insert before `Line`. Old:
```
## Line {#ref-line}
```
New: the block below, then one blank line, then `## Line {#ref-line}` unchanged.

````markdown
## Light {#cls-light}

*Class*

```syntax
Dim *name* As New Light(*kind*[, *color*[, *intensity*]])
```

A `Light` holds the handle of a light entity. It inherits every member of [[Entity]], so `Position`, `Rotate` and
`Face` place and aim the light. It adds the light members below, and each of them calls one builtin. `Light` is part of
the prelude, so a program uses it without an `Import`.

| Member | Builtin |
|---|---|
| `New` | [[CreateLight]] |
| `Tint` | [[LightColor]] |
| `Reach` | [[LightRange]] |
| `Cone` | [[LightCone]] |
| `CastShadows` | [[LightShadow]] with `True` |

#### Remarks
- The kind passes through a variable, so the compiler does not check it. A wrong kind raises runtime error [[rt5]]
  when the program runs, not compile error [[WB2501]].
- `CastShadows` only turns shadows on. `LightShadow light.Handle, False` turns them off.
- Directional and spot lights shine along their -Z axis, like every entity's front.

#### Example
```basic
' A warm spot light above the stage, with soft edges and shadows
Dim lamp As New Light("spot", RGB(255, 220, 180), 80)
lamp.Position(0, 4, 0)
lamp.Rotate(-90, 0, 0)
lamp.Cone(25, 0.4)
lamp.Reach(12)
lamp.CastShadows(1024, 12)
Print "lamp " & lamp.Handle & " at y " & lamp.Y
```
```output
lamp 1 at y 4
```

#### See also
[[Entity]] · [[CreateLight]] · [[Camera3D]] · [[3d-scenes]]

### Light.New {#cls-light-new}

```syntax
New Light(*kind*[, *color*[, *intensity*]])
```

The constructor. It creates a light with [[CreateLight]].

#### Parameters
- *kind* — `"ambient"`, `"hemisphere"`, `"directional"`, `"point"` or `"spot"`, in any case.
- *color* — the colour, an `Integer` that defaults to white (`&HFFFFFF`).
- *intensity* — a `Double` of 0 or more. The default -1 takes the value of the kind.

#### Returns
The new `Light`.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *kind* is unknown, or *intensity* is below 0 and not -1.

#### Example
```basic runtime-error=5
' Through the class the kind is checked when the program runs: "lamp" is not a kind
Dim lamp As New Light("lamp")
```

#### See also
[[Light]] · [[CreateLight]]

### Light.Tint {#cls-light-tint}

```syntax
*light*.Tint(*color*, *intensity*[, *ground*])
```

Sets the colour and the strength of the light, with [[LightColor]].

#### Parameters
- *color* — the colour of the light.
- *intensity* — the strength, a `Double` of 0 or more.
- *ground* — the lower colour of a hemisphere light, an `Integer` that defaults to 0 (black). Other kinds ignore it.

#### Example
```basic
' Dim a point light to a warm glow
Dim lamp As New Light("point")
lamp.Tint(RGB(255, 180, 100), 5)
Print "lamp " & lamp.Handle & " dimmed"
```
```output
lamp 1 dimmed
```

#### See also
[[Light]] · [[LightColor]]

### Light.Reach {#cls-light-reach}

```syntax
*light*.Reach(*distance*)
```

Sets how far a point or spot light reaches, with [[LightRange]].

#### Parameters
- *distance* — the reach in metres, a `Double` of 0 or more. 0 means without limit.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the light is not a point or spot light, or *distance* is below 0.

#### See also
[[Light]] · [[LightRange]]

### Light.Cone {#cls-light-cone}

```syntax
*light*.Cone(*angle*[, *penumbra*])
```

Sets the cone of a spot light, with [[LightCone]].

#### Parameters
- *angle* — the angle between the centre and the edge of the cone, in degrees above 0 and up to 90.
- *penumbra* — the soft part of the edge, a `Double` from 0 to 1 that defaults to 0.2.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the light is not a spot light, or a value is out of range.

#### See also
[[Light]] · [[LightCone]]

### Light.CastShadows {#cls-light-castshadows}

```syntax
*light*.CastShadows([*size*[, *range*]])
```

Turns the shadows of the light on, with [[LightShadow]].

#### Parameters
- *size* — the size of the shadow map in pixels, a power of two from 256 to 4096 that defaults to 1024.
- *range* — the distance in metres that the shadows cover, a `Double` that defaults to 20.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the light is ambient or hemisphere, or *size* is not allowed.

#### Remarks
- Shadows appear only while [[WorldShadows]] is on.

#### Example
```basic
' A sun with sharper shadows over a smaller area
WorldShadows True
Dim sun As New Light("directional", RGB(255, 236, 210), 3)
sun.Rotate(-50, 30, 0)
sun.CastShadows(2048, 10)
Print "sun " & sun.Handle & " casts shadows"
```
```output
sun 1 casts shadows
```

#### See also
[[Light]] · [[LightShadow]] · [[WorldShadows]]

## LightColor {#ref-lightcolor}

{{signatures LightColor}}

Sets the colour and the strength of a light. For a hemisphere light it also sets the ground colour.

#### Parameters
- *light* — the handle of a light.
- *color* — the colour of the light, for example from [[RGB]].
- *intensity* — the strength, a `Double` of 0 or more. 0 turns the light off without hiding it.
- *ground* — the lower colour of a hemisphere light, an `Integer` that defaults to 0 (black). Other kinds ignore it.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *light* is not a live light or *intensity* is below 0.

#### Remarks
- Unlike [[CreateLight]], `LightColor` has no default intensity: give the strength every time.
- Ambient and hemisphere lights light everything evenly. Keep them low, about 0.2 to 1, so that the shapes keep their
  shading.
- The interpreter and the Node model mode check the values but keep no light settings.

#### Example
```basic
' A sky-blue hemisphere light with a green ground colour
Dim fill As Integer = CreateLight("hemisphere")
LightColor fill, RGB(150, 190, 255), 0.8, RGB(60, 90, 40)
Print "fill " & fill
```
```output
fill 1
```

```basic runtime-error=5
' A cube is not a light
Dim cube As Integer = CreateCube()
LightColor cube, RGB(255, 255, 255), 1
```

#### See also
[[CreateLight]] · [[Light.Tint]] · [[LightRange]] · [[3d-scenes]]

## LightCone {#ref-lightcone}

{{signatures LightCone}}

Sets the cone of a spot light: how wide it is and how soft its edge is.

#### Parameters
- *light* — the handle of a spot light.
- *angle* — the angle between the centre and the edge of the cone, in degrees above 0 and up to 90.
- *penumbra* — the share of the cone that fades softly, a `Double` from 0 to 1 that defaults to 0.2. 0 gives a hard
  edge, and 1 fades all the way from the centre.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *light* is not a live spot light, *angle* is not above 0 and up
  to 90, or *penumbra* is outside 0 to 1.

#### Remarks
- A new spot light has an angle of 30 degrees and a penumbra of 0.2.
- The cone points along the light's -Z axis. Aim it with [[RotateEntity]], [[LookAt]] or [[PointEntity]].
- The interpreter and the Node model mode check the values only.

#### Example
```basic
' A narrow, soft-edged stage light aimed at the middle
Dim stage As Integer = CreateLight("spot", RGB(255, 245, 230), 120)
PositionEntity stage, 0, 6, 2
LookAt stage, 0, 0, 0
LightCone stage, 15, 0.6
Print "stage light " & stage
```
```output
stage light 1
```

```basic runtime-error=5
' Only a spot light has a cone
Dim bulb As Integer = CreateLight("point")
LightCone bulb, 30
```

#### See also
[[CreateLight]] · [[Light.Cone]] · [[LightRange]] · [[3d-scenes]]

## LightRange {#ref-lightrange}

{{signatures LightRange}}

Sets how far a point or spot light reaches. Beyond that distance the light is gone.

#### Parameters
- *light* — the handle of a point or spot light.
- *distance* — the reach in metres, a `Double` of 0 or more. 0, the default, means without limit.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *light* is not a live point or spot light, or *distance* is
  below 0.

#### Remarks
- Point and spot lights grow weaker with the square of the distance anyway. With a range they also fade smoothly to
  nothing at that distance, so a torch lights its own room only.
- The range of the shadows is separate. [[LightShadow]] sets it.
- The interpreter and the Node model mode check the values only.

#### Example
```basic
' A torch that lights only the 8 m around it
Dim torch As Integer = CreateLight("point", RGB(255, 170, 90), 20)
PositionEntity torch, 0, 2, 0
LightRange torch, 8
Print "torch " & torch & " reaches 8 m"
```
```output
torch 1 reaches 8 m
```

```basic runtime-error=5
' A directional light shines everywhere, so it has no range
Dim sun As Integer = CreateLight("directional")
LightRange sun, 100
```

#### See also
[[CreateLight]] · [[Light.Reach]] · [[LightShadow]] · [[3d-scenes]]

## LightShadow {#ref-lightshadow}

{{signatures LightShadow}}

Turns the shadows of a directional, point or spot light on or off.

#### Parameters
- *light* — the handle of a directional, point or spot light.
- *on* — a `Boolean`: `True` turns the shadows on.
- *size* — the size of the shadow map in pixels, an `Integer` that is a power of two from 256 to 4096. The default is
  1024.
- *range* — the distance in metres that the shadows cover, a `Double` that defaults to 20. A range of 0 or less uses 20.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *light* is not a live light, is an ambient or hemisphere light,
  or *size* is not a power of two from 256 to 4096.

#### Remarks
- Shadows appear only while [[WorldShadows]] is on. Every mesh casts and receives shadows unless [[EntityShadow]] says
  otherwise.
- A directional light works out its shadows in a box around its position: *range* metres to each side, and 4 ×
  *range* metres in front and behind. Place it above the middle of the area that needs shadows.
- Point and spot lights cast shadows up to *range* metres away. A point light's shadow costs about six times as much as
  a spot light's.
- A larger *size* gives sharper shadows and costs more memory and time. A larger *range* covers more ground but blurs
  the shadows.
- The interpreter and the Node model mode check the values only.

#### Example
```basic
' A sun that casts shadows over the 20 m around it
WorldShadows True
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -50, 30, 0
LightShadow sun, True, 2048, 20
Print "shadows from light " & sun
```
```output
shadows from light 1
```

```basic runtime-error=5
' The size of a shadow map must be a power of two, such as 1024
Dim sun As Integer = CreateLight("directional")
LightShadow sun, True, 1000
```

#### See also
[[WorldShadows]] · [[EntityShadow]] · [[Light.CastShadows]] · [[3d-look]]
````

Edit 6d: insert before `LoadSound`. Old:
```
## LoadSound {#ref-loadsound}
```
New: the block below, then one blank line, then `## LoadSound {#ref-loadsound}` unchanged.

````markdown
## LoadMesh {#ref-loadmesh}

{{signatures LoadMesh}}

Loads a 3D model from the assets folder of the project and returns the handle of the whole model. The program waits
until the file is loaded.

#### Parameters
- *path* — the path of the file. It must start with `assets/` and end in one of these formats:
  - `.glb`, and `.gltf` when the file holds all its data inside it;
  - `.obj`, without its `.mtl` material file;
  - `.stl`, binary or text.

#### Returns
An `Integer`: the handle of the model, a new top-level entity.

#### Errors
- Compile error [[WB6006]] when *path* is a string literal with another extension.
- Runtime error [[rt52]] (Bad file name or number) when *path* does not start with `assets/`, when a part of it starts
  with a dot or ends with a dot or a space, or when a path in a variable has another extension.
- Runtime error [[rt53]] (File not found) when the file is missing or cannot be decoded.
- Runtime error [[rt73]] (Advanced feature unavailable) when the model needs Draco or KTX2 compression or another glTF
  extension that WasBas lacks, or when a `.gltf` file refers to other files. Meshopt compression works.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- The parts of the model hang below the model entity. [[FindChild]] reaches a part by its name, and [[Animate]] plays
  the model's clips.
- Each `LoadMesh` makes a new, separate model. [[CopyEntity]] makes cheaper copies that share the geometry.
- Many model files face +Z. Turn such a model by a yaw of 180 degrees, so that its front faces -Z like every entity.
- The look builtins, such as [[EntityColor]], change every mesh of the model.
- A model takes a body with [[AddBody]] when it has geometry. In the browser, a model without usable geometry raises
  runtime error [[rt5]] there.
- A gallery example opened from a read-only workspace runs as a preview without a project folder. There `LoadMesh` and
  [[LoadSound]] find none of the example's assets and stop with runtime error 53.
- The interpreter and the Node model mode check the path and that the file exists, then make an empty model without
  parts or clips. The handbook's checker has no asset files, so every load stops with 53 there.

#### Example
```basic no-run
' Load a ship, turn its front to -Z and play its first clip
Dim ship As Integer = LoadMesh("assets/ship.glb")
TurnEntity ship, 0, 180, 0
If AnimationCount(ship) > 0 Then Animate ship, 0
Print "ship " & ship & " has " & AnimationCount(ship) & " clips"
```

```basic runtime-error=53
' The checker has no asset files, so the file is not found
Dim ship As Integer = LoadMesh("assets/ship.glb")
```

```basic runtime-error=52
' An asset name starts with assets/
Dim ship As Integer = LoadMesh("ship.glb")
```

#### See also
[[FindChild]] · [[Animate]] · [[CopyEntity]] · [[Mesh.Load]] · [[3d-look]]
````

Edit 6e: insert before `Locate`. Old:
```
## Locate {#ref-locate}
```
New: the block below, then one blank line, then `## Locate {#ref-locate}` unchanged.

````markdown
## LoadTexture {#ref-loadtexture}

{{signatures LoadTexture}}

Loads a picture file from the assets folder of the project as a texture and returns its handle. The program waits until
the file is loaded.

#### Parameters
- *path* — the path of the file. It must start with `assets/`, and it may name a subfolder, such as
  `assets/textures/wood.png`.

#### Returns
An `Integer` texture handle. Texture handles have their own count, separate from entity handles, starting at 1.

#### Errors
- Runtime error [[rt52]] (Bad file name or number) when *path* does not start with `assets/`, or when a part of it
  starts with a dot or ends with a dot or a space.
- Runtime error [[rt53]] (File not found) when the file is missing, cannot be decoded as a picture, or is wider or
  taller than 4096 pixels.
- Runtime error [[rt7]] (Out of memory) when 1,024 textures are live.

#### Remarks
- It reads the picture files that [[LoadImage]] reads.
- Row 0 of the picture is the top of the texture. Pixels that are more than half transparent are cut out of the
  surface.
- Load a texture once, before the frame loop. [[EntityTexture]] puts it on entities, and [[TextureRepeat]] tiles it.
- The interpreter and the Node model mode check the path and that the file exists, then return a texture handle. The
  handbook's checker has no asset files, so every load stops with 53 there.

#### Example
```basic runtime-error=53
' The checker has no asset files, so the file is not found
Dim wood As Integer = LoadTexture("assets/wood.png")
```

```basic no-run
' A wooden floor, its texture repeated 10 times each way
Dim wood As Integer = LoadTexture("assets/wood.png")
TextureRepeat wood, 10, 10
Dim floor As Integer = CreatePlane()
ScaleEntity floor, 20, 1, 20
EntityTexture floor, wood
```

#### See also
[[CreateTexture]] · [[EntityTexture]] · [[FreeTexture]] · [[3d-look]]
````

Edit 6f: insert before `Loop`. Old:
```
## Loop {#ref-loop}
```
New: the block below, then one blank line, then `## Loop {#ref-loop}` unchanged.

````markdown
## LookAt {#ref-lookat}

{{signatures LookAt}}

Turns an entity so that its front (-Z) faces the world point *x*, *y*, *z*.

#### Parameters
- *entity* — the handle of an entity.
- *x*, *y*, *z* — the world point in metres, `Double` values.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- It works for every kind of entity: cameras, lights, meshes and models alike. Every entity faces -Z.
- The entity stays upright, without roll.
- The point is in world coordinates, also for an entity with a parent.
- `LookAt` turns the entity once. To follow a moving target, call it in every frame. [[PointEntity]] aims at another
  entity.
- Straight up or straight down, the direction of the yaw is not defined. For a view straight down, use
  [[RotateEntity]] with a pitch of -90.
- The interpreter and the Node model mode compute the rotation exactly as the browser does.

#### Example
```basic
' A camera up and in front of the origin looks down at it
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 5, 5
LookAt cam, 0, 0, 0
Print "pitch " & CLng(EntityPitch(cam)) & ", yaw " & CLng(EntityYaw(cam))
```
```output
pitch -45, yaw 0
```

#### See also
[[PointEntity]] · [[RotateEntity]] · [[EntityPitch]] · [[3d-scenes]]
````

- [ ] **Step 7: Edit `ref/m.md`**

Edit 7a, the summary. Old:
```
summary: The Map class and the builtins and keywords from Max to MyBase, with their forms, rules and examples.
```
New:
```
summary: The classes Map, Material and Mesh and the builtins and keywords from Max to MyBase, with their forms, rules and examples.
```

Edit 7b, the intro. Old:
```
the form, the rules and an example. The members of `Map` have their own entries under the class.
```
New:
```
the form, the rules and an example. The members of `Map`, `Material` and `Mesh` have their own entries under their
classes.
```

Edit 7c: insert before `Max`. Old:
```
## Max {#ref-max}
```
New: the block below, then one blank line, then `## Max {#ref-max}` unchanged.

````markdown
## Material {#cls-material}

*Class*

```syntax
Dim *name* As New Material()
```

A `Material` collects the look of a surface in one object, so the same look can go onto many entities. Set its fields,
then call `ApplyTo` for each entity. `Material` is part of the prelude, so a program uses it without an `Import`.

| Field | Default | Set by `ApplyTo` with |
|---|---|---|
| `Color` | `&HFFFFFF` (white) | [[EntityColor]] |
| `Metalness` | 0 | [[EntityPBR]] |
| `Roughness` | 0.5 | [[EntityPBR]] |
| `Emissive` | 0 (no glow) | [[EntityEmissive]] |
| `Glow` | 1 | [[EntityEmissive]], as the intensity |
| `Alpha` | 1 | [[EntityAlpha]] |
| `Map` | `Nothing` | [[EntityTexture]], slot `"color"` |

#### Remarks
- A `Material` is plain data. Changing a field later changes no entity until `ApplyTo` runs again.
- `ApplyTo` sets every value, so it also undoes earlier look settings of the entity. A `Map` of `Nothing` takes the
  colour texture off.
- The values are checked when `ApplyTo` calls the builtins. A wrong value, such as a `Roughness` of 2, raises runtime
  error [[rt5]] there.
- Each entity keeps its own copy of the look, so applying a material to one entity never changes another.

#### Example
```basic
' One wooden material for three crates
Dim wood As New Material()
wood.Color = RGB(150, 100, 60)
wood.Roughness = 0.8
Dim i As Integer
Dim crate As Mesh
For i = 0 To 2
    crate = Mesh.Cube()
    crate.Position(i * 1.5, 0.5, 0)
    wood.ApplyTo(crate)
Next
Print "last crate " & crate.Handle
```
```output
last crate 3
```

#### See also
[[Entity]] · [[Mesh]] · [[Texture]] · [[3d-look]]

### Material.New {#cls-material-new}

```syntax
New Material()
```

The constructor. It creates a material with the defaults of the table above. It takes no arguments.

#### Returns
A new `Material`.

#### See also
[[Material]] · [[Material.ApplyTo]]

### Material.Color {#cls-material-color}

```syntax
*material*.Color
```

A field: the colour of the surface, an `Integer` such as the result of [[RGB]]. The default is white.

#### See also
[[EntityColor]] · [[Material]]

### Material.Metalness {#cls-material-metalness}

```syntax
*material*.Metalness
```

A field: how metallic the surface is, a `Double` from 0 to 1. The default is 0.

#### See also
[[EntityPBR]] · [[Material.Roughness]]

### Material.Roughness {#cls-material-roughness}

```syntax
*material*.Roughness
```

A field: how rough the surface is, a `Double` from 0 (mirror) to 1 (matt). The default is 0.5.

#### See also
[[EntityPBR]] · [[Material.Metalness]]

### Material.Emissive {#cls-material-emissive}

```syntax
*material*.Emissive
```

A field: the glow colour, an `Integer`. The default 0 (black) means no glow.

#### See also
[[EntityEmissive]] · [[Material.Glow]]

### Material.Glow {#cls-material-glow}

```syntax
*material*.Glow
```

A field: the intensity of the glow, a `Double` of 0 or more. The default is 1. It matters only when `Emissive` is not
black.

#### See also
[[EntityEmissive]] · [[WorldBloom]]

### Material.Alpha {#cls-material-alpha}

```syntax
*material*.Alpha
```

A field: the opacity, a `Double` from 0 (invisible) to 1 (solid). The default is 1.

#### See also
[[EntityAlpha]] · [[Material]]

### Material.Map {#cls-material-map}

```syntax
*material*.Map
```

A field: the [[Texture]] for the colour slot, or `Nothing` for no texture. The default is `Nothing`.

#### See also
[[EntityTexture]] · [[Texture]]

### Material.ApplyTo {#cls-material-applyto}

```syntax
*material*.ApplyTo(*e*)
```

Gives an entity, and every mesh below it, the look of the material. It calls [[EntityColor]], [[EntityPBR]],
[[EntityEmissive]], [[EntityAlpha]] and [[EntityTexture]] in this order.

#### Parameters
- *e* — an [[Entity]], or an object of a class that inherits from it, such as a [[Mesh]]. `Nothing` raises runtime
  error [[rt91]] (Object variable not set).

#### Errors
- Runtime error [[rt5]] (Illegal function call) when a field is out of range, the `Map` texture was freed, or the
  entity was freed.

#### Example
```basic runtime-error=5
' ApplyTo checks the values: a roughness of 2 is too high
Dim m As New Material()
m.Roughness = 2
Dim cube As Mesh = Mesh.Cube()
m.ApplyTo(cube)
```

#### See also
[[Material]] · [[Entity]]
````

Edit 7d: insert before `Mid`. Old:
```
## Mid {#ref-mid}
```
New: the block below, then one blank line, then `## Mid {#ref-mid}` unchanged.

````markdown
## Mesh {#cls-mesh}

*Class*

```syntax
Dim *name* As Mesh = Mesh.Cube()
Dim *name* As New Mesh(*handle*)
```

A `Mesh` holds the handle of an entity with a shape: a primitive, a built mesh or a loaded model. It inherits every
member of [[Entity]]. Its shared functions create the shapes, and its other members build, copy and animate them.
`Mesh` is part of the prelude, so a program uses it without an `Import`.

| Member | Builtin |
|---|---|
| `Cube`, `Sphere`, `Cylinder`, `Cone`, `Plane`, `Torus` | [[CreateCube]], [[CreateSphere]], [[CreateCylinder]], [[CreateCone]], [[CreatePlane]], [[CreateTorus]] |
| `Load`, `Build` | [[LoadMesh]], [[CreateMesh]] |
| `Vertex`, `Triangle` | [[AddVertex]], [[AddTriangle]] |
| `Copy` | [[CopyEntity]] |
| `Play` | [[Animate]] |

#### Remarks
- The shared functions are called on the class name, as in `Mesh.Sphere(32)`. Each returns a new `Mesh`.
- The path of `Load` passes through a variable, so the compiler does not check its extension. An unsupported one
  raises runtime error [[rt52]] instead of compile error [[WB6006]].
- The members raise the errors of their builtins.

#### Example
```basic
' Build a triangle with the class, and copy a cube
Dim tri As Mesh = Mesh.Build()
Print "vertices " & tri.Vertex(0, 0, 0) & " " & tri.Vertex(1, 0, 0) & " " & tri.Vertex(0, 1, 0)
tri.Triangle(0, 1, 2)
Dim box As Mesh = Mesh.Cube()
box.Position(2, 0, 0)
Dim twin As Mesh = box.Copy()
Print "twin " & twin.Handle & " at x " & twin.X
```
```output
vertices 0 1 2
twin 3 at x 2
```

#### See also
[[Entity]] · [[Material]] · [[3d-scenes]]

### Mesh.New {#cls-mesh-new}

```syntax
New Mesh(*handle*)
```

The constructor. It wraps an existing handle and creates no entity. The shared functions below call it.

#### Parameters
- *handle* — the handle of an entity, an `Integer`.

#### Returns
A new `Mesh`.

#### See also
[[Mesh]] · [[Entity.New]]

### Mesh.Cube {#cls-mesh-cube}

```syntax
Mesh.Cube()
```

Creates a cube with sides of 1 m, with [[CreateCube]], and returns it as a `Mesh`.

#### See also
[[CreateCube]] · [[Mesh]]

### Mesh.Sphere {#cls-mesh-sphere}

```syntax
Mesh.Sphere([*segments*])
```

Creates a sphere 1 m across, with [[CreateSphere]].

#### Parameters
- *segments* — an `Integer` from 3 to 128 that defaults to 24.

#### See also
[[CreateSphere]] · [[Mesh]]

### Mesh.Cylinder {#cls-mesh-cylinder}

```syntax
Mesh.Cylinder([*segments*])
```

Creates an upright cylinder 1 m high and 1 m across, with [[CreateCylinder]].

#### Parameters
- *segments* — an `Integer` from 3 to 128 that defaults to 24.

#### See also
[[CreateCylinder]] · [[Mesh]]

### Mesh.Cone {#cls-mesh-cone}

```syntax
Mesh.Cone([*segments*])
```

Creates a cone 1 m high with a base 1 m across, with [[CreateCone]].

#### Parameters
- *segments* — an `Integer` from 3 to 128 that defaults to 24.

#### See also
[[CreateCone]] · [[Mesh]]

### Mesh.Plane {#cls-mesh-plane}

```syntax
Mesh.Plane([*divisions*])
```

Creates a flat square of 1 by 1 m that faces up, with [[CreatePlane]].

#### Parameters
- *divisions* — an `Integer` from 1 to 256 that defaults to 1.

#### See also
[[CreatePlane]] · [[Mesh]]

### Mesh.Torus {#cls-mesh-torus}

```syntax
Mesh.Torus([*thickness*[, *segments*]])
```

Creates a ring 1 m across, with [[CreateTorus]].

#### Parameters
- *thickness* — the thickness of the tube in metres, above 0 and below 1. The default is 0.25.
- *segments* — an `Integer` from 3 to 128 that defaults to 32.

#### See also
[[CreateTorus]] · [[Mesh]]

### Mesh.Load {#cls-mesh-load}

```syntax
Mesh.Load(*path*)
```

Loads a model from the assets folder with [[LoadMesh]] and returns it as a `Mesh`.

#### Parameters
- *path* — the path of a `.glb`, `.gltf`, `.obj` or `.stl` file that starts with `assets/`.

#### Errors
- Runtime error [[rt52]] for a bad path or an unsupported extension, runtime error [[rt53]] for a missing file, and
  runtime error [[rt73]] for a model that needs a missing glTF extension.

#### Example
```basic runtime-error=53
' The checker has no asset files, so the file is not found
Dim ship As Mesh = Mesh.Load("assets/ship.glb")
```

#### See also
[[LoadMesh]] · [[Mesh]]

### Mesh.Build {#cls-mesh-build}

```syntax
Mesh.Build()
```

Creates an empty mesh for `Vertex` and `Triangle`, with [[CreateMesh]].

#### See also
[[CreateMesh]] · [[Mesh.Vertex]] · [[Mesh.Triangle]]

### Mesh.Vertex {#cls-mesh-vertex}

```syntax
*mesh*.Vertex(*x*, *y*, *z*[, *u*[, *v*]])
```

Adds a vertex to a mesh from `Build` and returns its index, with [[AddVertex]].

#### Parameters
- *x*, *y*, *z* — the position in metres.
- *u*, *v* — the texture coordinates, `Double` values that default to 0.

#### Returns
An `Integer`: the index of the vertex, counted from 0.

#### See also
[[AddVertex]] · [[Mesh.Triangle]]

### Mesh.Triangle {#cls-mesh-triangle}

```syntax
*mesh*.Triangle(*a*, *b*, *c*)
```

Adds a triangle of three vertex indexes to a mesh from `Build`, with [[AddTriangle]]. Its front is the side from which
the corners run counter-clockwise.

#### Parameters
- *a*, *b*, *c* — vertex indexes that `Vertex` returned.

#### See also
[[AddTriangle]] · [[Mesh.Vertex]]

### Mesh.Copy {#cls-mesh-copy}

```syntax
*mesh*.Copy()
```

Copies the mesh with everything below it, with [[CopyEntity]], and returns the copy as a new `Mesh`.

#### Returns
A new `Mesh` for the copy, a top-level entity with the same position, rotation and scale.

#### Remarks
- A copy of a mesh from `Build` is a plain mesh, so `Vertex` and `Triangle` on the copy raise runtime error [[rt5]].

#### See also
[[CopyEntity]] · [[Mesh]]

### Mesh.Play {#cls-mesh-play}

```syntax
*mesh*.Play(*clip*[, *speed*])
```

Plays an animation clip of a loaded model in a loop, with [[Animate]]. Clip -1 stops it.

#### Parameters
- *clip* — the clip number, from 0, or -1 to stop.
- *speed* — the playing speed, a `Double` that defaults to 1.

#### Example
```basic runtime-error=5
' -1 stops a clip; a number below -1 is an error
Dim cube As Mesh = Mesh.Cube()
cube.Play(-2)
```

#### See also
[[Animate]] · [[AnimationCount]] · [[Mesh.Load]]
````

Edit 7e: insert before `MyBase`. Old:
```
## MyBase {#ref-mybase}
```
New: the block below, then one blank line, then `## MyBase {#ref-mybase}` unchanged.

````markdown
## MoveEntity {#ref-moveentity}

{{signatures MoveEntity}}

Moves an entity along its own axes. A turned entity moves in the direction it faces.

#### Parameters
- *entity* — the handle of an entity.
- *x*, *y*, *z* — the distances in metres along the entity's own X, Y and Z axes, `Double` values. A negative *z*
  moves forward, since every entity faces -Z.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The entity's scale does not change the distance.
- [[TranslateEntity]] moves along the parent's axes instead, whatever way the entity is turned.
- A dynamic or static body jumps to the new place and wakes up. A kinematic body follows at the next [[PhysicsStep]].
- The interpreter and the Node model mode compute the move exactly as the browser does.

#### Example
```basic
' Turned to a yaw of 90 degrees, moving along -Z goes along -X in the world
Dim tank As Integer = CreatePivot()
RotateEntity tank, 0, 90, 0
MoveEntity tank, 0, 2, -5
Print "x " & CLng(EntityX(tank)) & ", y " & CLng(EntityY(tank)) & ", z " & CLng(EntityZ(tank))
```
```output
x -5, y 2, z 0
```

#### See also
[[TranslateEntity]] · [[PositionEntity]] · [[Entity.Forward]] · [[3d-scenes]]
````

- [ ] **Step 8: Generate the handbook (HTML only)**

Run:
```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp npm run build:wasbas-manual -- --html-only && git status --short -- ui/wasbas-manual
```
Expected:
- `wasbas-manual: wrote ui/wasbas-manual (N files, M examples)`. N is 1 higher than after G2b, because of the new `chapters/reference-h.html`. M is 32 higher. If either differs, recount.
- No problem lines.
- The `pending link` lines for the names of this task are gone.
- `git status` lists `chapters/reference-f.html`, `reference-h.html` (untracked), `reference-l.html` and `reference-m.html`, and the index, search, examples, toc and build files. Other chapter files may change too, where their pending links now resolve.

Run the build a second time. It must leave `git status --short -- ui/wasbas-manual` unchanged, which shows the build is deterministic. Then run:
```bash
git status --short -- documentation scripts internal ui/js ui/css
```
Expected: only `en/ref/f.md`, `en/ref/h.md` (untracked), `en/ref/l.md`, `en/ref/m.md` and `manual.json` from this task. Leave foreign dirty paths alone.

- [ ] **Step 9: Tests**

Run:
```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/manual -run '(?i)(TestExamples|TestFresh|TestCoverage)' -count=1 -v
```
Expected:
- `--- PASS: TestExamples`, `--- PASS: TestFresh` and `--- PASS: TestCoverage`.
- `TestCoverage` logs `coverage is partial: N of M names have no entry`, with N 42 lower than after G2b. The 42 names are:
  - 12 builtins;
  - `light` and 5 members;
  - `material` and 9 members;
  - `mesh` and 13 members.
- A stale-PDF warning from `TestFresh` is allowed.

Count the PASS lines as evidence. Do not add a test.

- [ ] **Step 10: Commit**

Run:
```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected: the result is `partial` because of foreign dirty files, and no code symbol comes from this task. If a `.go`, `.js` or `.bas` symbol from this task shows up, stop.

Then run:
```bash
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas): reference F, H, L and M for 3D, classes Light, Material and Mesh" -- documentation/wasbas-manual/manual.json documentation/wasbas-manual/en/ref/f.md documentation/wasbas-manual/en/ref/h.md documentation/wasbas-manual/en/ref/l.md documentation/wasbas-manual/en/ref/m.md $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected: one new commit that contains only these paths, including the new `ref/h.md` and `chapters/reference-h.html`. Never run git add, commit, stash or reset yourself, and do not push.

### Task G3b: Reference entries P, R, S, T, V and W, and the class Texture

This task adds:
- 33 builtin entries;
- the class `Texture` with its 6 members.

After this task every expected name has an entry. It changes Markdown only. The G3a erratum applies here: every edit gives its file's full repo-relative path, on an `Edit:` line before `Old:` and in the step heading.

One edit fixes an existing line in `ref/v.md`. The remark under `Vec3.Z` says that Z is the height "when X and Y describe the ground". That contradicts the 3D world of chapter 41, where Y is up.

**Files:**
- Modify: `documentation/wasbas-manual/en/ref/p.md`:
  - update the summary and the intro;
  - insert PhysicsGravity, PhysicsStep, PickedEntity, PickedX, PickedY and PickedZ before `Play`;
  - insert PointEntity and PositionEntity before `Preserve`;
  - insert ProjectedX and ProjectedY before `Property`.
- Modify: `documentation/wasbas-manual/en/ref/r.md`:
  - update the summary and the intro;
  - insert RemoveBody and RenderWorld before `Replace`;
  - insert RotateEntity before `RTrim`.
- Modify: `documentation/wasbas-manual/en/ref/s.md`. Insert:
  - ScaleEntity before `Screen`;
  - SetVelocity before `Sgn`;
  - ShowEntity before `Sin`;
  - SoundListener before `Space`.
- Modify: `documentation/wasbas-manual/en/ref/t.md`:
  - update the summary and the intro;
  - insert the class Texture and TextureRepeat before `Then`;
  - insert TranslateEntity before `Triangle`;
  - insert TurnEntity before `Type`.
- Modify: `documentation/wasbas-manual/en/ref/v.md`:
  - update the title, the summary and the intro;
  - fix the `Vec3.Z` remark;
  - add VelocityX, VelocityY, VelocityZ and VertexColor at the end.
- Modify: `documentation/wasbas-manual/en/ref/w.md`:
  - update the summary and the intro;
  - insert the nine World entries before `Write`.
- Regenerate: `ui/wasbas-manual/**`.

**Minimal tests:** use the existing `TestExamples`, `TestFresh` and `TestCoverage` only. Add no tests. The text below holds 55 examples, counted from the fences:
- 33 `run`;
- 17 `runtime-error`;
- 1 `error`;
- 4 `no-run`.

Every `run` output holds both in the interpreter model and in the browser:
- picks miss in an empty world, so they give 0 everywhere;
- `ProjectedY` is only compared with -1;
- velocities are read before any step;
- angles go through `CLng`;
- the position arithmetic is exact: translations and a scale of 2.

The checks behind the outputs:
- `PointEntity` (pitch 53, yaw -90, distance 5) and the two `TurnEntity` lines match `g3d_transforms.out`.
- I worked out the YXZ angles by hand against three's `setFromRotationMatrix`.

**Breaks and fixes:**
- **An output differs.** Check the text against `internal/wasbas/host/g3d.go` or `g3dphys.go`, and fix only the `output` fence. If the model contradicts the prose, stop and report.
- **The `WorldShadows 1` example does not report WB2011.** The G2b example `EntityFlat gem, 1` held with the same `Boolean` parameter type, so report the code that the checker gives. Do not change the example to another code without asking.
- **A `cls-texture-*` anchor is rejected.** Member parts must be lower-case letters only, as in `cls-texture-fromimage`.
- **`TestCoverage` logs a `first missing:` line.** Report the names. No name should remain after this task.

- [ ] **Step 1: Precondition**

Run:
```bash
git log --oneline -3 -- documentation/wasbas-manual/en/ref/h.md
git status --short -- documentation/wasbas-manual ui/wasbas-manual
```
Expected:
- The first command shows the G3a commit `docs(wasbas): reference F, H, L and M for 3D, classes Light, Material and Mesh`.
- The second command prints nothing.

If G3a is missing or a path is dirty, stop and report it. Never stash or reset.

- [ ] **Step 2: Impact analysis**

This task edits Markdown only. It changes no function, class or method, so GitNexus `impact` does not apply. Do not edit any `.go`, `.js`, `.mjs`, `.bas` or `.json` file in this task.

- [ ] **Step 3: Edit `documentation/wasbas-manual/en/ref/p.md`**

Edit 3a, the summary.
Edit: `documentation/wasbas-manual/en/ref/p.md`
Old:
```
summary: The entries from Paint to PSet, covering the QB graphics and music statements, sound, array resizing, the Print statement, class properties and the pixel command.
```
New:
```
summary: The entries from Paint to PSet, covering the QB graphics and music statements, sound, physics stepping, picking and projection results, two 3D transforms, array resizing, the Print statement, class properties and the pixel command.
```

Edit 3b, the intro.
Edit: `documentation/wasbas-manual/en/ref/p.md`
Old:
```
values, and `Property` declares a member that reads and writes like a field.
```
New:
```
values, and `Property` declares a member that reads and writes like a field. `PhysicsGravity` and `PhysicsStep` drive
the physics world, `PickedEntity`, `PickedX`, `PickedY` and `PickedZ` read the last pick, `PointEntity` and
`PositionEntity` place 3D entities, and `ProjectedX` and `ProjectedY` read the last projection.
```

Edit 3c: insert before `Play`.
Edit: `documentation/wasbas-manual/en/ref/p.md`
Old:
```
## Play {#ref-play}
```
New: the block below, then one blank line, then `## Play {#ref-play}` unchanged.

````markdown
## PhysicsGravity {#ref-physicsgravity}

{{signatures PhysicsGravity}}

Sets the gravity of the physics world, in metres per second squared along the world axes.

#### Parameters
- *x*, *y*, *z* — the pull of gravity, `Double` values. Gravity starts at 0, -9.81, 0, the gravity of the Earth.

#### Remarks
- Gravity pulls every dynamic body, whatever its mass. Static and kinematic bodies do not fall.
- A change wakes every dynamic body, so sleeping bodies start to fall in the new direction.
- 0, 0, 0 gives a world without weight, as in space.
- The interpreter and the Node model mode keep no simulation, so gravity has no effect there.

#### Example
```basic
' Moon gravity: the rock falls about six times slower than on the Earth
PhysicsGravity 0, -1.62, 0
Dim rock As Integer = CreateSphere()
PositionEntity rock, 0, 10, 0
AddBody rock, "dynamic", "sphere"
Print "rock " & rock & " falls slowly"
```
```output
rock 1 falls slowly
```

#### See also
[[PhysicsStep]] · [[AddBody]] · [[physics]]

## PhysicsStep {#ref-physicsstep}

{{signatures PhysicsStep}}

Moves the physics world on by *dt* seconds.

#### Parameters
- *dt* — the time in seconds, a `Double`. The default -1 uses [[DeltaTime]], the length of the last frame. Any
  negative value does the same.

#### Remarks
- The engine works in fixed steps of 1/60 second. It runs as many steps as *dt* holds, at most 5 per call, and keeps
  the rest for the next call. A rest of more than one step after 5 steps is dropped, so a long pause does not make the
  world race.
- After the steps, each dynamic body's place and turn are copied to its entity. Kinematic bodies follow their entities
  during the steps.
- Each `PhysicsStep` starts a new list of contacts. [[CollisionCount]] then gives the contacts that started during
  this call.
- Call it once per frame, before [[RenderWorld]]. A smaller *dt*, such as `DeltaTime() / 4`, gives slow motion.
- The interpreter and the Node model mode keep no simulation, so `PhysicsStep` does nothing there.

#### Example
```basic no-run
' Slow motion: the world moves at a quarter of the real speed
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 3, 8
LookAt cam, 0, 1, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -50, 30, 0
Dim floor As Integer = CreatePlane()
ScaleEntity floor, 20, 1, 20
AddBody floor, "static", "box"
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 6, 0
AddBody ball, "dynamic", "sphere"
BodyMaterial ball, 0.5, 0.8
Do
    PhysicsStep DeltaTime() / 4
    RenderWorld
    Flip
Loop
```

```basic
' One step of 1/60 second: the crate is still in the air, so no contact started
Dim floor As Integer = CreateCube()
ScaleEntity floor, 10, 0.2, 10
AddBody floor, "static", "box"
Dim crate As Integer = CreateCube()
PositionEntity crate, 0, 4, 0
AddBody crate, "dynamic", "box"
PhysicsStep 1 / 60
Print "contacts after one step: " & CollisionCount()
```
```output
contacts after one step: 0
```

#### See also
[[PhysicsGravity]] · [[CollisionCount]] · [[AddBody]] · [[physics]]

## PickedEntity {#ref-pickedentity}

{{signatures PickedEntity}}

Returns the entity that the last [[CameraPick]] hit, or 0.

#### Returns
An `Integer` handle. It is 0 when the last pick hit nothing, and before the first pick.

#### Remarks
- It repeats the result of `CameraPick`, so the pick can run in one place of the program and be read in another.
- Each `CameraPick` replaces the result, also when it hits nothing.
- The interpreter and the Node model mode never pick, so `PickedEntity` is always 0 there.

#### Example
```basic
' The camera looks into an empty world, so the pick misses
Dim cam As Integer = CreateCamera()
Dim hit As Integer = CameraPick(cam, 320, 180)
Print "hit " & hit & ", picked " & PickedEntity()
```
```output
hit 0, picked 0
```

#### See also
[[CameraPick]] · [[PickedX]] · [[EntityPickable]] · [[physics]]

## PickedX {#ref-pickedx}

{{signatures PickedX}}

Returns the world x coordinate of the point that the last [[CameraPick]] hit.

#### Returns
A `Double` in metres. It is 0 when the last pick hit nothing, and before the first pick.

#### Remarks
- The point lies on the surface of the entity that was hit. [[PickedY]] and [[PickedZ]] give the other coordinates.
- Use the point to place something where the player clicked, such as a marker on the ground.
- The interpreter and the Node model mode never pick, so the value is always 0 there.

#### Example
```basic no-run
' A click on the ground places a marker at the point that was hit
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 6, 8
LookAt cam, 0, 0, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -60, 30, 0
Dim ground As Integer = CreatePlane()
ScaleEntity ground, 20, 1, 20
Dim marker As Integer = CreateCone()
ScaleEntity marker, 0.3, 0.6, 0.3
Do
    If MouseHit(1) Then
        If CameraPick(cam, MouseX(), MouseY()) = ground Then
            PositionEntity marker, PickedX(), PickedY() + 0.3, PickedZ()
        End If
    End If
    RenderWorld
    Flip
Loop
```

#### See also
[[PickedY]] · [[PickedZ]] · [[PickedEntity]] · [[CameraPick]]

## PickedY {#ref-pickedy}

{{signatures PickedY}}

Returns the world y coordinate of the point that the last [[CameraPick]] hit.

#### Returns
A `Double` in metres. It is 0 when the last pick hit nothing, and before the first pick.

#### Remarks
- On flat ground, `PickedY` is the height of the ground. Add half the height of an object to stand it on that point.
- The interpreter and the Node model mode never pick, so the value is always 0 there.

#### Example
```basic
' A pick that misses leaves the point at 0, 0, 0
Dim cam As Integer = CreateCamera()
Dim hit As Integer = CameraPick(cam, 100, 100)
Print "hit " & hit & " at " & PickedX() & ", " & PickedY() & ", " & PickedZ()
```
```output
hit 0 at 0, 0, 0
```

#### See also
[[PickedX]] · [[PickedZ]] · [[CameraPick]]

## PickedZ {#ref-pickedz}

{{signatures PickedZ}}

Returns the world z coordinate of the point that the last [[CameraPick]] hit.

#### Returns
A `Double` in metres. It is 0 when the last pick hit nothing, and before the first pick.

#### Remarks
- [[Camera3D.Pick]] runs `CameraPick` too, so `PickedZ` also reads its point.
- The interpreter and the Node model mode never pick, so the value is always 0 there.

#### Example
```basic
' Camera3D.Pick runs CameraPick; the empty world gives no hit
Dim cam As New Camera3D(60)
Dim hit As Integer = cam.Pick(320, 180)
Print "hit " & hit & ", z " & PickedZ()
```
```output
hit 0, z 0
```

#### See also
[[PickedX]] · [[PickedY]] · [[CameraPick]]
````

Edit 3d: insert before `Preserve`.
Edit: `documentation/wasbas-manual/en/ref/p.md`
Old:
```
## Preserve {#ref-preserve}
```
New: the block below, then one blank line, then `## Preserve {#ref-preserve}` unchanged.

````markdown
## PointEntity {#ref-pointentity}

{{signatures PointEntity}}

Turns an entity so that its front (-Z) faces another entity.

#### Parameters
- *entity* — the handle of the entity to turn.
- *target* — the handle of the entity to face. Its position in the world counts, also when it has a parent.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when either entity does not exist.

#### Remarks
- It works for every kind of entity: cameras, lights, meshes and models alike. The entity stays upright, without roll.
- `PointEntity` turns the entity once. To follow a moving target, call it in every frame, for example for a camera that
  watches the player.
- It is [[LookAt]] with the world position of *target*. Straight above or below, the yaw is not defined.
- The interpreter and the Node model mode compute the rotation exactly as the browser does.

#### Example
```basic
' A turret at the origin aims at a target 3 m to the right and 4 m up
Dim turret As Integer = CreatePivot()
Dim target As Integer = CreateCube()
PositionEntity target, 3, 4, 0
PointEntity turret, target
Print "pitch " & CLng(EntityPitch(turret)) & ", yaw " & CLng(EntityYaw(turret)) & ", distance " & EntityDistance(turret, target)
```
```output
pitch 53, yaw -90, distance 5
```

```basic runtime-error=5
' The target was freed, so there is nothing to face
Dim turret As Integer = CreatePivot()
Dim target As Integer = CreateCube()
FreeEntity target
PointEntity turret, target
```

#### See also
[[LookAt]] · [[Entity.PointAt]] · [[EntityDistance]] · [[3d-scenes]]

## PositionEntity {#ref-positionentity}

{{signatures PositionEntity}}

Places an entity at *x*, *y*, *z* in its parent's space, or in the world when *global* is `True`.

#### Parameters
- *entity* — the handle of an entity.
- *x*, *y*, *z* — the position in metres, `Double` values.
- *global* — a `Boolean` that defaults to `False`. With `True`, *x*, *y* and *z* are world coordinates.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- For an entity without a parent, both ways are the same: the world.
- A child is placed relative to its parent, and it moves, turns and scales with the parent. [[EntityX]] with `True`
  reads the world position back.
- On an entity with a dynamic or static body, the body jumps to the new place and wakes up. A kinematic body follows at
  the next [[PhysicsStep]].
- The interpreter and the Node model mode compute positions exactly as the browser does.

#### Example
```basic
' A wheel below a car: local positions follow the car, global ones are in the world
Dim car As Integer = CreatePivot()
PositionEntity car, 10, 0, 0
Dim wheel As Integer = CreateCube()
EntityParent wheel, car, False
PositionEntity wheel, 1, 0, 0
Print "local x " & EntityX(wheel) & ", world x " & EntityX(wheel, True)
PositionEntity wheel, 4, 0, 0, True
Print "local x " & EntityX(wheel) & ", world x " & EntityX(wheel, True)
```
```output
local x 1, world x 11
local x -6, world x 4
```

#### See also
[[MoveEntity]] · [[TranslateEntity]] · [[EntityX]] · [[Entity.Position]] · [[3d-scenes]]
````

Edit 3e: insert before `Property`.
Edit: `documentation/wasbas-manual/en/ref/p.md`
Old:
```
## Property {#ref-property}
```
New: the block below, then one blank line, then `## Property {#ref-property}` unchanged.

````markdown
## ProjectedX {#ref-projectedx}

{{signatures ProjectedX}}

Returns the screen x of the point that the last [[CameraProject]] projected, or -1 when the point was behind the camera.

#### Returns
A `Double`: the pixels from the left edge of the screen. It is 0 before the first `CameraProject`.

#### Remarks
- The value is not rounded. A point in front of the camera but outside its view gives a value outside the screen: below
  0, or beyond the width.
- A point behind the camera gives -1 for both `ProjectedX` and [[ProjectedY]]. Test this before you draw a label.
- Draw the label after [[RenderWorld]], so that it shows on top of the 3D picture.
- The interpreter and the Node model mode project nothing, so the values are 0 there.

#### Example
```basic no-run
' A name tag floats above a turning crate
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 1.5, 5
LookAt cam, 0, 0, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -45, 30, 0
Dim crate As Integer = CreateCube()
Do
    TurnEntity crate, 0, 45 * DeltaTime(), 0
    RenderWorld
    CameraProject cam, 0, 1, 0
    If ProjectedX() <> -1 Then DrawText ProjectedX() - 16, ProjectedY(), "crate", RGB(255, 255, 255)
    Flip
Loop
```

```basic
' Before the first CameraProject, both values are 0
Print "x " & ProjectedX() & ", y " & ProjectedY()
```
```output
x 0, y 0
```

#### See also
[[CameraProject]] · [[ProjectedY]] · [[DrawText]] · [[3d-scenes]]

## ProjectedY {#ref-projectedy}

{{signatures ProjectedY}}

Returns the screen y of the point that the last [[CameraProject]] projected, or -1 when the point was behind the camera.

#### Returns
A `Double`: the pixels from the top edge of the screen. It is 0 before the first `CameraProject`.

#### Remarks
- Screen y grows downwards, so a point higher up in the world has a smaller `ProjectedY`.
- The interpreter and the Node model mode project nothing, so the values are 0 there.

#### Example
```basic
' A point 10 m in front of the camera is not behind it
Dim cam As Integer = CreateCamera()
CameraProject cam, 0, 2, -10
If ProjectedY() = -1 Then Print "behind the camera" Else Print "in front of the camera"
```
```output
in front of the camera
```

#### See also
[[CameraProject]] · [[ProjectedX]] · [[3d-scenes]]
````

- [ ] **Step 4: Edit `documentation/wasbas-manual/en/ref/r.md`**

Edit 4a, the summary.
Edit: `documentation/wasbas-manual/en/ref/r.md`
Old:
```
summary: The entries from Randomize to RuntimeError, covering random numbers, DATA reading, array resizing, Resume, returns, strings, colours and the runtime error class.
```
New:
```
summary: The entries from Randomize to RuntimeError, covering random numbers, DATA reading, array resizing, bodies, 3D drawing and rotation, Resume, returns, strings, colours and the runtime error class.
```

Edit 4b, the intro.
Edit: `documentation/wasbas-manual/en/ref/r.md`
Old:
```
`RuntimeError` class that a `Catch` receives.
```
New:
```
`RuntimeError` class that a `Catch` receives. The 3D builtins `RemoveBody`, `RenderWorld` and `RotateEntity` take a
body away, draw the 3D world and set the rotation of an entity.
```

Edit 4c: insert before `Replace`.
Edit: `documentation/wasbas-manual/en/ref/r.md`
Old:
```
## Replace {#ref-replace}
```
New: the block below, then one blank line, then `## Replace {#ref-replace}` unchanged.

````markdown
## RemoveBody {#ref-removebody}

{{signatures RemoveBody}}

Removes the body of an entity. The entity stays where it is.

#### Parameters
- *entity* — the handle of an entity with a body.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or has no body.

#### Remarks
- The engine no longer moves the entity, and other bodies pass through it.
- [[AddBody]] can give the entity a new body, for example of another kind.
- [[FreeEntity]] removes the body together with the entity.
- The interpreter and the Node model mode forget the recorded body.

#### Example
```basic
' A crate becomes static: remove its dynamic body and add a static one
Dim crate As Integer = CreateCube()
AddBody crate, "dynamic", "box"
RemoveBody crate
AddBody crate, "static", "box"
Print "crate " & crate & " is static now"
```
```output
crate 1 is static now
```

```basic runtime-error=5
' The cube never had a body
Dim cube As Integer = CreateCube()
RemoveBody cube
```

#### See also
[[AddBody]] · [[FreeEntity]] · [[physics]]

## RenderWorld {#ref-renderworld}

{{signatures RenderWorld}}

Draws the 3D world through a camera over the whole screen.

#### Parameters
- *camera* — the handle of a camera. The default 0 uses the newest live camera.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *camera* is not a live camera, or when it is 0 and no camera
  lives.
- Runtime error [[rt73]] (Advanced feature unavailable) on a device without WebGL2.

#### Remarks
- Before it draws, `RenderWorld` moves animations and particles on by [[DeltaTime]]. It also moves the positional
  sounds and the listener to their entities.
- It opens the graphics screen. The picture has the size that [[Screen]] set, or 640 by 360 pixels, and the camera's
  view adapts to it.
- `RenderWorld` covers everything that was drawn before it in the frame. Draw the 2D parts, such as text and a score,
  after it, then call [[Flip]].
- Call it once per frame. With several cameras, pass the one to draw.
- The interpreter and the Node model mode check the camera and open the screen, but draw nothing.

#### Example
```basic no-run
' The frame loop: move, draw the world, draw the 2D score on top, show the frame
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 2, 6
LookAt cam, 0, 0, 0
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -45, 30, 0
Dim cube As Integer = CreateCube()
Dim score As Integer
Do
    TurnEntity cube, 0, 90 * DeltaTime(), 0
    score += 1
    RenderWorld cam
    DrawText 10, 10, "score " & score, RGB(255, 255, 255)
    Flip
Loop
```

```basic runtime-error=5
' A light is not a camera
Dim cam As Integer = CreateCamera()
Dim sun As Integer = CreateLight("directional")
RenderWorld sun
```

#### See also
[[CreateCamera]] · [[Flip]] · [[Camera3D.Render]] · [[3d-scenes]]
````

Edit 4d: insert before `RTrim`.
Edit: `documentation/wasbas-manual/en/ref/r.md`
Old:
```
## RTrim {#ref-rtrim}
```
New: the block below, then one blank line, then `## RTrim {#ref-rtrim}` unchanged.

````markdown
## RotateEntity {#ref-rotateentity}

{{signatures RotateEntity}}

Sets the rotation of an entity to *pitch*, *yaw* and *roll* degrees, relative to its parent.

#### Parameters
- *entity* — the handle of an entity.
- *pitch* — the tilt around the X axis, in degrees. A positive pitch tips the front up.
- *yaw* — the turn around the Y axis, in degrees. A positive yaw turns the front from -Z towards -X, to the left seen
  from above.
- *roll* — the turn around the Z axis, in degrees. A positive roll lifts the right side.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The angles replace the old rotation. [[TurnEntity]] turns on from the current rotation instead.
- WasBas turns in this order: the yaw around Y, then the pitch around the turned X axis, then the roll around the turned
  Z axis. So yaw and pitch aim the front like a camera on a tripod.
- [[EntityPitch]], [[EntityYaw]] and [[EntityRoll]] read the angles back as they were set. After [[TurnEntity]],
  [[LookAt]] or [[PointEntity]], they come back in standard ranges: the pitch from -90 to 90, the yaw and the roll from
  -180 to 180.
- On an entity with a dynamic or static body, the body turns at once and wakes up. A kinematic body follows at the next
  [[PhysicsStep]].
- The interpreter and the Node model mode compute rotations exactly as the browser does.

#### Example
```basic
' A jet with its nose 10 degrees up, heading 45 degrees left, right wing 20 degrees down
Dim jet As Integer = CreatePivot()
RotateEntity jet, 10, 45, -20
Print "pitch " & CLng(EntityPitch(jet)) & ", yaw " & CLng(EntityYaw(jet)) & ", roll " & CLng(EntityRoll(jet))
```
```output
pitch 10, yaw 45, roll -20
```

#### See also
[[TurnEntity]] · [[LookAt]] · [[EntityYaw]] · [[Entity.Rotate]] · [[3d-scenes]]
````

- [ ] **Step 5: Edit `documentation/wasbas-manual/en/ref/s.md`**

The front matter and the intro of `s.md` already cover every builtin that starts with S, so they stay as they are.

Edit 5a: insert before `Screen`.
Edit: `documentation/wasbas-manual/en/ref/s.md`
Old:
```
## Screen {#ref-screen}
```
New: the block below, then one blank line, then `## Screen {#ref-screen}` unchanged.

````markdown
## ScaleEntity {#ref-scaleentity}

{{signatures ScaleEntity}}

Sets the scale of an entity along its own X, Y and Z axes.

#### Parameters
- *entity* — the handle of an entity.
- *x*, *y*, *z* — the scale factors, `Double` values. 1 is the original size, and 2 doubles it.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The scale replaces the old one. A cube of 1 m scaled by 4, 2, 0.2 becomes a wall 4 m wide, 2 m high and 0.2 m thick.
- The scale applies to everything below the entity too, including the distances to its children.
- [[MoveEntity]] distances are not scaled.
- The collider of a body keeps the size it had at [[AddBody]]. Scale an entity before you give it a body.
- A negative value mirrors the entity.
- The interpreter and the Node model mode compute the scale exactly as the browser does.

#### Example
```basic
' Scaling a truck by 2 also doubles the distance to its wheel
Dim truck As Integer = CreatePivot()
Dim wheel As Integer = CreateCylinder()
EntityParent wheel, truck, False
PositionEntity wheel, 3, 0, 0
ScaleEntity truck, 2, 2, 2
Print "wheel at world x " & EntityX(wheel, True)
```
```output
wheel at world x 6
```

#### See also
[[PositionEntity]] · [[RotateEntity]] · [[Entity.Scale]] · [[3d-scenes]]
````

Edit 5b: insert before `Sgn`.
Edit: `documentation/wasbas-manual/en/ref/s.md`
Old:
```
## Sgn {#ref-sgn}
```
New: the block below, then one blank line, then `## Sgn {#ref-sgn}` unchanged.

````markdown
## SetVelocity {#ref-setvelocity}

{{signatures SetVelocity}}

Sets the velocity of a body in metres per second, along the world axes.

#### Parameters
- *entity* — the handle of an entity with a body.
- *x*, *y*, *z* — the velocity along the world X, Y and Z axes, `Double` values.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or has no body.

#### Remarks
- The new velocity replaces the old one at once and wakes the body. [[ApplyImpulse]] adds a push instead.
- In the browser, `SetVelocity` acts on dynamic bodies only, and static and kinematic bodies ignore it. Move a kinematic
  body by moving its entity.
- The engine keeps velocities with about 7 significant digits, so [[VelocityX]] may return 0.1 as 0.10000000149011612.
- The interpreter and the Node model mode store the values for every kind of body, and `VelocityX`, `VelocityY` and
  `VelocityZ` read them back.

#### Example
```basic
' Throw a ball up and away from the camera
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 1, 0
AddBody ball, "dynamic", "sphere"
SetVelocity ball, 0, 6, -2
Print "vy " & VelocityY(ball) & ", vz " & VelocityZ(ball)
```
```output
vy 6, vz -2
```

```basic runtime-error=5
' A light has no body, so it has no velocity to set
Dim lamp As Integer = CreateLight("point")
SetVelocity lamp, 1, 0, 0
```

#### See also
[[ApplyImpulse]] · [[VelocityX]] · [[Entity.Velocity]] · [[physics]]
````

Edit 5c: insert before `Sin`.
Edit: `documentation/wasbas-manual/en/ref/s.md`
Old:
```
## Sin {#ref-sin}
```
New: the block below, then one blank line, then `## Sin {#ref-sin}` unchanged.

````markdown
## ShowEntity {#ref-showentity}

{{signatures ShowEntity}}

Shows a hidden entity again.

#### Parameters
- *entity* — the handle of an entity.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- A new entity is visible, so `ShowEntity` only undoes [[HideEntity]].
- It shows only this entity. A child that was hidden by its own `HideEntity` stays hidden, and nothing shows while a
  parent above is hidden.
- The interpreter and the Node model mode record the visibility only.

#### Example
```basic
' A hidden marker becomes visible again
Dim marker As Integer = CreateSphere()
HideEntity marker
ShowEntity marker
Print "marker " & marker & " is visible"
```
```output
marker 1 is visible
```

```basic runtime-error=5
' 0 is never the handle of an entity
ShowEntity 0
```

#### See also
[[HideEntity]] · [[Entity.Show]] · [[3d-scenes]]
````

Edit 5d: insert before `Space`.
Edit: `documentation/wasbas-manual/en/ref/s.md`
Old:
```
## Space {#ref-space}
```
New: the block below, then one blank line, then `## Space {#ref-space}` unchanged.

````markdown
## SoundListener {#ref-soundlistener}

{{signatures SoundListener}}

Hears positional sounds from an entity. 0 hears them from the camera of the last [[RenderWorld]].

#### Parameters
- *entity* — the handle of an entity, or 0 for the camera.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *entity* is not 0 and does not exist.

#### Remarks
- The listener hears from the place of the entity, facing its -Z, with its +Y up. Each `RenderWorld` moves the
  listener there.
- At first the listener is the camera of the last `RenderWorld`. Choose another entity when the camera follows the
  player from behind, so that sounds come from where the player is.
- When the chosen entity is freed later, the camera listens again.
- [[Camera3D.Listen]] makes a camera the listener.
- The interpreter and the Node model mode check the handle only.

#### Example
```basic
' The player hears from its own place while the camera follows behind it
Dim player As Integer = CreatePivot()
Dim cam As Integer = CreateCamera()
EntityParent cam, player
PositionEntity cam, 0, 2, 6
SoundListener player
Print "listener " & player & ", camera " & cam
```
```output
listener 1, camera 2
```

```basic runtime-error=5
' Entity 7 was never made
Dim cam As Integer = CreateCamera()
SoundListener 7
```

#### See also
[[EmitSound]] · [[Camera3D.Listen]] · [[3d-sound]]
````

- [ ] **Step 6: Edit `documentation/wasbas-manual/en/ref/t.md`**

Edit 6a, the summary.
Edit: `documentation/wasbas-manual/en/ref/t.md`
Old:
```
summary: The keywords, builtins and constants from TAB to TypeOf, with their forms, rules and examples.
```
New:
```
summary: The keywords, builtins, constants and the Texture class from TAB to TypeOf, with their forms, rules and examples.
```

Edit 6b, the intro.
Edit: `documentation/wasbas-manual/en/ref/t.md`
Old:
```
This part of the reference covers every keyword and builtin whose name starts with T, from the `TAB` constant to the
`TypeOf` operator. Each entry gives the form, the rules and an example. The statements `Try`, `Type` and `Throw` and
the operators `TypeOf` and `TryCast` belong to the exception and class features of [[exceptions]] and [[classes]].
```
New:
```
This part of the reference covers every keyword, builtin and prelude class whose name starts with T, from the `TAB`
constant to the `TypeOf` operator. Each entry gives the form, the rules and an example. The statements `Try`, `Type`
and `Throw` and the operators `TypeOf` and `TryCast` belong to the exception and class features of [[exceptions]] and
[[classes]]. The class `Texture` has its own entry, and one heading for each of its members.
```

Edit 6c: insert before `Then`.
Edit: `documentation/wasbas-manual/en/ref/t.md`
Old:
```
## Then {#ref-then}
```
New: the block below, then one blank line, then `## Then {#ref-then}` unchanged.

````markdown
## Texture {#cls-texture}

*Class*

```syntax
Dim *name* As Texture = Texture.FromImage(*image*)
Dim *name* As Texture = Texture.Load(*path*)
```

A `Texture` holds the handle of a texture. Its shared functions make textures, and its members repeat and free them.
[[Entity.SetTexture]] and the `Map` field of [[Material]] take a `Texture`. `Texture` is part of the prelude, so a
program uses it without an `Import`.

| Member | Builtin |
|---|---|
| `Load` | [[LoadTexture]] |
| `FromImage` | [[CreateTexture]] |
| `Repeat` | [[TextureRepeat]] |
| `Free` | [[FreeTexture]] |

#### Remarks
- Texture handles are counted from 1, apart from the entity handles.
- `Free` frees the texture, but the object keeps its old handle. Using it afterwards raises runtime error [[rt5]].
- The members raise the errors of their builtins.

#### Example
```basic
' A red and white tile pattern on a wall, 6 times across and 3 times down
Dim img As Integer = CreateImage(2, 2)
SetPixel img, 0, 0, RGB(200, 60, 40)
SetPixel img, 1, 0, RGB(240, 240, 240)
SetPixel img, 0, 1, RGB(240, 240, 240)
SetPixel img, 1, 1, RGB(200, 60, 40)
Dim tiles As Texture = Texture.FromImage(img)
tiles.Repeat(6, 3)
Dim wall As Mesh = Mesh.Cube()
wall.Scale(6, 3, 0.2)
wall.SetTexture(tiles)
Print "texture " & tiles.Handle & " on wall " & wall.Handle
```
```output
texture 1 on wall 1
```

#### See also
[[CreateTexture]] · [[EntityTexture]] · [[Material]] · [[3d-look]]

### Texture.New {#cls-texture-new}

```syntax
New Texture(*handle*)
```

The constructor. It wraps the handle of an existing texture and creates no texture. The shared functions call it.

#### Parameters
- *handle* — a texture handle from [[LoadTexture]] or [[CreateTexture]], an `Integer`.

#### Returns
A new `Texture`.

#### Example
```basic
' Wrap a texture handle from CreateTexture in a Texture object
Dim img As Integer = CreateImage(1, 1)
SetPixel img, 0, 0, RGB(30, 160, 60)
Dim grass As New Texture(CreateTexture(img))
Print "grass texture " & grass.Handle
```
```output
grass texture 1
```

#### See also
[[Texture]] · [[Texture.FromImage]]

### Texture.Load {#cls-texture-load}

```syntax
Texture.Load(*path*)
```

A shared function. It loads a picture file from the assets folder with [[LoadTexture]] and returns it as a `Texture`.

#### Parameters
- *path* — the path of the file. It starts with `assets/`.

#### Errors
- Runtime error [[rt52]] for a bad path, runtime error [[rt53]] for a missing or broken file, and runtime error
  [[rt7]] when 1,024 textures are live.

#### Example
```basic runtime-error=53
' The checker has no asset files, so the file is not found
Dim wood As Texture = Texture.Load("assets/wood.png")
```

#### See also
[[LoadTexture]] · [[Texture]]

### Texture.FromImage {#cls-texture-fromimage}

```syntax
Texture.FromImage(*image*)
```

A shared function. It makes a texture from a copy of an image's pixels with [[CreateTexture]] and returns it as a
`Texture`. Later changes to the image do not change the texture.

#### Parameters
- *image* — the handle of an image from [[CreateImage]] or [[LoadImage]].

#### Errors
- Runtime error [[rt5]] when *image* is not a live image, and runtime error [[rt7]] when 1,024 textures are live.

#### See also
[[CreateTexture]] · [[Texture]]

### Texture.Handle {#cls-texture-handle}

```syntax
*texture*.Handle
```

A read-only property: the texture handle that the object holds. Pass it to builtins such as [[EntityTexture]] and
[[CreateEmitter]].

#### Returns
An `Integer`.

#### See also
[[Texture]] · [[Texture.New]]

### Texture.Repeat {#cls-texture-repeat}

```syntax
*texture*.Repeat(*u*, *v*)
```

Repeats the texture *u* times across and *v* times down, with [[TextureRepeat]].

#### Parameters
- *u*, *v* — the repeats, `Double` values above 0.

#### See also
[[TextureRepeat]] · [[Texture]]

### Texture.Free {#cls-texture-free}

```syntax
*texture*.Free()
```

Frees the texture with [[FreeTexture]]. It leaves every entity that showed it.

#### Example
```basic runtime-error=5
' A texture can be freed only once
Dim img As Integer = CreateImage(1, 1)
SetPixel img, 0, 0, RGB(255, 255, 255)
Dim white As Texture = Texture.FromImage(img)
white.Free()
white.Free()
```

#### See also
[[FreeTexture]] · [[Texture]]

## TextureRepeat {#ref-texturerepeat}

{{signatures TextureRepeat}}

Repeats a texture *u* times across and *v* times down the faces that show it.

#### Parameters
- *texture* — the handle of a texture.
- *u*, *v* — the repeats, `Double` values above 0. Fractions such as 2.5 work.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *texture* is not a live texture, or *u* or *v* is not above 0.

#### Remarks
- A new texture has a repeat of 1, 1: once across each face.
- The setting belongs to the texture, so every entity that shows it repeats it the same way. For two different
  repeats, make two textures from the same image.
- Texture coordinates beyond 0 to 1 from [[AddVertex]] repeat the picture as well.
- The interpreter and the Node model mode check the values only.

#### Example
```basic
' One board pattern 12 times along a 24 m fence
Dim img As Integer = CreateImage(2, 1)
SetPixel img, 0, 0, RGB(120, 80, 40)
SetPixel img, 1, 0, RGB(200, 160, 100)
Dim boards As Integer = CreateTexture(img)
TextureRepeat boards, 12, 1
Dim fence As Integer = CreateCube()
ScaleEntity fence, 24, 1, 0.1
EntityTexture fence, boards
Print "fence " & fence & " shows texture " & boards
```
```output
fence 1 shows texture 1
```

```basic runtime-error=5
' A repeat must be above 0
Dim img As Integer = CreateImage(1, 1)
SetPixel img, 0, 0, RGB(255, 255, 255)
Dim t As Integer = CreateTexture(img)
TextureRepeat t, 0, 1
```

#### See also
[[EntityTexture]] · [[CreateTexture]] · [[Texture.Repeat]] · [[3d-look]]
````

Edit 6d: insert before `Triangle`.
Edit: `documentation/wasbas-manual/en/ref/t.md`
Old:
```
## Triangle {#ref-triangle}
```
New: the block below, then one blank line, then `## Triangle {#ref-triangle}` unchanged.

````markdown
## TranslateEntity {#ref-translateentity}

{{signatures TranslateEntity}}

Moves an entity along its parent's axes, whatever way the entity itself is turned.

#### Parameters
- *entity* — the handle of an entity.
- *x*, *y*, *z* — the distances in metres along the parent's X, Y and Z axes, `Double` values. For an entity without
  a parent, these are the world axes.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- Use it for moves that do not depend on the facing, such as wind or a conveyor belt. [[MoveEntity]] moves along the
  entity's own axes instead.
- On an entity with a dynamic or static body, the body jumps to the new place and wakes up. A kinematic body follows at
  the next [[PhysicsStep]].
- The interpreter and the Node model mode compute the move exactly as the browser does.

#### Example
```basic
' Turned to a yaw of 90 degrees, TranslateEntity still moves along the world's -Z
Dim tank As Integer = CreatePivot()
RotateEntity tank, 0, 90, 0
TranslateEntity tank, 0, 0, -5
Print "x " & EntityX(tank) & ", z " & EntityZ(tank)
```
```output
x 0, z -5
```

#### See also
[[MoveEntity]] · [[PositionEntity]] · [[Entity.Move]] · [[3d-scenes]]
````

Edit 6e: insert before `Type`.
Edit: `documentation/wasbas-manual/en/ref/t.md`
Old:
```
## Type … End Type {#ref-type}
```
New: the block below, then one blank line, then `## Type … End Type {#ref-type}` unchanged.

````markdown
## TurnEntity {#ref-turnentity}

{{signatures TurnEntity}}

Turns an entity by *pitch*, *yaw* and *roll* degrees from its current rotation, around its own axes.

#### Parameters
- *entity* — the handle of an entity.
- *pitch*, *yaw*, *roll* — the turns in degrees around the entity's own X, Y and Z axes, `Double` values.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The turns add to the current rotation. [[RotateEntity]] sets the rotation instead.
- The axes are the entity's own, so they lean with the entity. A tipped entity that turns around its own Y axis also
  rolls, as the second line of the example shows.
- For a smooth turn, use [[DeltaTime]]: `TurnEntity e, 0, 90 * DeltaTime(), 0` turns 90 degrees per second.
- Afterwards, [[EntityPitch]] gives -90 to 90, and [[EntityYaw]] and [[EntityRoll]] give -180 to 180.
- The interpreter and the Node model mode compute rotations exactly as the browser does.

#### Example
```basic
' Turns happen around the entity's own axes
Dim drone As Integer = CreatePivot()
RotateEntity drone, 0, 90, 0
TurnEntity drone, 30, 0, 0
Print "pitch " & CLng(EntityPitch(drone)) & ", yaw " & CLng(EntityYaw(drone)) & ", roll " & CLng(EntityRoll(drone))
Dim probe As Integer = CreatePivot()
RotateEntity probe, 30, 0, 0
TurnEntity probe, 0, 90, 0
Print "pitch " & CLng(EntityPitch(probe)) & ", yaw " & CLng(EntityYaw(probe)) & ", roll " & CLng(EntityRoll(probe))
```
```output
pitch 30, yaw 90, roll 0
pitch 0, yaw 90, roll 30
```

#### See also
[[RotateEntity]] · [[MoveEntity]] · [[Entity.Turn]] · [[3d-scenes]]
````

- [ ] **Step 7: Edit `documentation/wasbas-manual/en/ref/v.md`**

Edit 7a, the title and the summary.
Edit: `documentation/wasbas-manual/en/ref/v.md`
Old:
```
title: Val to Vec3
summary: The builtin Val and the prelude types Vec2 and Vec3, with their members, operators and examples.
```
New:
```
title: Val to VertexColor
summary: The builtin Val, the prelude types Vec2 and Vec3, and the builtins from VelocityX to VertexColor, with their members, operators and examples.
```

Edit 7b, the intro.
Edit: `documentation/wasbas-manual/en/ref/v.md`
Old:
```
The vector types are available in every program without an import. Each member and each operator is described with an
example.
```
New:
```
The vector types are available in every program without an import. Each member and each operator is described with an
example. The physics functions `VelocityX`, `VelocityY` and `VelocityZ` and the 3D builtin `VertexColor` follow the
vector types.
```

Edit 7c, the `Vec3.Z` remark.
Edit: `documentation/wasbas-manual/en/ref/v.md`
Old:
```
- The `Z` part is the height in a three-dimensional game, when `X` and `Y` describe the ground.
```
New:
```
- In the 3D world of WasBas, `Y` is the height, and `X` and `Z` describe the ground. See [[3d-scenes]].
```

Edit 7d: append the entries at the end of the file. The Old text is the last line of the file.
Edit: `documentation/wasbas-manual/en/ref/v.md`
Old:
```
[[Vec3]] · [[Vec3.X]] · [[Vec3.Y]]
```
New: the block below, which replaces the Old text and starts with it unchanged. The file keeps one newline at the end.

````markdown
[[Vec3]] · [[Vec3.X]] · [[Vec3.Y]]

## VelocityX {#ref-velocityx}

{{signatures VelocityX}}

Returns the velocity of a body along the world X axis, in metres per second.

#### Parameters
- *entity* — the handle of an entity with a body.

#### Returns
A `Double`.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or has no body.

#### Remarks
- In the browser, it is the engine's current velocity. [[SetVelocity]], pushes, gravity and contacts all change it. A
  static body has 0.
- The engine keeps about 7 significant digits.
- The interpreter and the Node model mode return the value of the last `SetVelocity`, and 0 before it.

#### Example
```basic
' Read back the speed of a puck along X
Dim puck As Integer = CreateCylinder()
ScaleEntity puck, 0.3, 0.05, 0.3
AddBody puck, "dynamic", "cylinder", 0.2
SetVelocity puck, 3.5, 0, 0
Print "vx " & VelocityX(puck)
```
```output
vx 3.5
```

#### See also
[[VelocityY]] · [[VelocityZ]] · [[SetVelocity]] · [[Entity.VX]] · [[physics]]

## VelocityY {#ref-velocityy}

{{signatures VelocityY}}

Returns the velocity of a body along the world Y axis, in metres per second. A negative value means it moves down.

#### Parameters
- *entity* — the handle of an entity with a body.

#### Returns
A `Double`.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or has no body.

#### Remarks
- A body that rests on the ground has a `VelocityY` near 0. Test it before you let a player jump again.
- The interpreter and the Node model mode return the value of the last [[SetVelocity]], and 0 before it.

#### Example
```basic
' A negative y velocity means the body is falling
Dim player As Integer = CreateCube()
PositionEntity player, 0, 5, 0
AddBody player, "dynamic", "box", 70
SetVelocity player, 0, -2, 0
If VelocityY(player) < 0 Then Print "falling" Else Print "rising or resting"
```
```output
falling
```

#### See also
[[VelocityX]] · [[VelocityZ]] · [[BodySleeping]] · [[Entity.VY]]

## VelocityZ {#ref-velocityz}

{{signatures VelocityZ}}

Returns the velocity of a body along the world Z axis, in metres per second. A negative value means it moves along -Z.

#### Parameters
- *entity* — the handle of an entity with a body.

#### Returns
A `Double`.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or has no body.

#### Remarks
- The interpreter and the Node model mode return the value of the last [[SetVelocity]], and 0 before it.

#### Example
```basic
' A ball rolls away from the camera, along -Z
Dim ball As Integer = CreateSphere()
AddBody ball, "dynamic", "sphere"
SetVelocity ball, 0, 0, -4
Print "vz " & VelocityZ(ball)
```
```output
vz -4
```

```basic runtime-error=5
' A cube without a body has no velocity
Dim cube As Integer = CreateCube()
Print VelocityZ(cube)
```

#### See also
[[VelocityX]] · [[VelocityY]] · [[Entity.VZ]]

## VertexColor {#ref-vertexcolor}

{{signatures VertexColor}}

Sets the colour of one vertex of a mesh from [[CreateMesh]].

#### Parameters
- *mesh* — the handle of a mesh from `CreateMesh`.
- *index* — the index of the vertex that [[AddVertex]] returned, from 0.
- *color* — the colour, for example from [[RGB]].

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *mesh* is not a live mesh from `CreateMesh`. A copy from
  [[CopyEntity]] is a plain mesh and raises it too.
- Runtime error [[rt9]] (Subscript out of range) when no vertex has that index.

#### Remarks
- New vertices are white. The colour blends smoothly across each triangle from corner to corner.
- The vertex colour is multiplied by the colour of [[EntityColor]], which starts white, so it shows as it is.
- The interpreter and the Node model mode check the values only.

#### Example
```basic
' A square whose bottom corners are grass green and whose top corners are sky blue
Dim card As Integer = CreateMesh()
Dim a As Integer = AddVertex(card, -1, 0, 0)
Dim b As Integer = AddVertex(card, 1, 0, 0)
Dim c As Integer = AddVertex(card, 1, 2, 0)
Dim d As Integer = AddVertex(card, -1, 2, 0)
AddTriangle card, a, b, c
AddTriangle card, a, c, d
VertexColor card, a, RGB(60, 160, 60)
VertexColor card, b, RGB(60, 160, 60)
VertexColor card, c, RGB(120, 180, 255)
VertexColor card, d, RGB(120, 180, 255)
Print "4 corners, 2 triangles in mesh " & card
```
```output
4 corners, 2 triangles in mesh 1
```

```basic runtime-error=9
' The mesh has the vertices 0 to 2, so index 3 does not exist
Dim tri As Integer = CreateMesh()
Dim a As Integer = AddVertex(tri, 0, 0, 0)
Dim b As Integer = AddVertex(tri, 1, 0, 0)
Dim c As Integer = AddVertex(tri, 0, 1, 0)
VertexColor tri, 3, RGB(255, 0, 0)
```

#### See also
[[AddVertex]] · [[AddTriangle]] · [[CreateMesh]] · [[3d-scenes]]
````

- [ ] **Step 8: Edit `documentation/wasbas-manual/en/ref/w.md`**

Edit 8a, the summary.
Edit: `documentation/wasbas-manual/en/ref/w.md`
Old:
```
summary: The QB frame sync Wait, the While loop, its closing keyword Wend, the Width statement and the QB statement Write, with their forms, rules and examples.
```
New:
```
summary: The QB frame sync Wait, the While loop, its closing keyword Wend, the Width statement, the 3D world settings from WorldBloom to WorldSun and the QB statement Write, with their forms, rules and examples.
```

Edit 8b, the intro.
Edit: `documentation/wasbas-manual/en/ref/w.md`
Old:
```
sets the size of the text screen, and the `Write` statement of QB mode. Each entry gives the form, the rules and an
example.
```
New:
```
sets the size of the text screen, the settings of the 3D world from `WorldBloom` to `WorldSun`, and the `Write`
statement of QB mode. Each entry gives the form, the rules and an example.
```

Edit 8c: insert before `Write`.
Edit: `documentation/wasbas-manual/en/ref/w.md`
Old:
```
## Write {#ref-write}
```
New: the block below, then one blank line, then `## Write {#ref-write}` unchanged.

````markdown
## WorldBloom {#ref-worldbloom}

{{signatures WorldBloom}}

Makes the very bright parts of the picture glow into their surroundings.

#### Parameters
- *strength* — how strong the glow is, a `Double` of 0 or more. 0 switches bloom off, and 0.3 to 0.6 suits most
  scenes.
- *radius* — how far the glow spreads, from 0 to 1.
- *threshold* — the brightness above which parts glow, 0 or more.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *strength* or *threshold* is below 0, or *radius* is outside 0
  to 1.

#### Remarks
- Bloom starts off.
- Only the brightness above *threshold* glows, and each pixel adds at most 8 to the glow. So a sun disc gives a glow of
  limited size.
- Under [[WorldSun]], use a threshold of 1.5. With [[WorldSky]], or in a night scene, use 0.85 to 1.
- An emissive surface glows when its intensity times the brightness of its colour is about 1 above the threshold.
  White needs an intensity of 2.5 or more at a threshold of 1.5. See [[EntityEmissive]].
- Particles are never brighter than their colour, so they glow only with a threshold below 1.
- The threshold applies before [[WorldExposure]], so the exposure does not change what glows.
- Bloom needs half-float render targets. On a device without them, the picture has no bloom.
- The interpreter and the Node model mode check the values only.

#### Example
```basic
' A night scene: a dark sky, a low threshold and a glowing lamp
WorldSky RGB(5, 8, 20), RGB(20, 25, 50), RGB(5, 5, 10)
WorldBloom 0.6, 0.5, 0.9
Dim lamp As Integer = CreateSphere()
EntityEmissive lamp, RGB(255, 200, 120), 3
Print "lamp " & lamp
```
```output
lamp 1
```

```basic runtime-error=5
' The radius runs from 0 to 1
WorldBloom 0.5, 1.5, 1
```

#### See also
[[EntityEmissive]] · [[WorldExposure]] · [[WorldSun]] · [[3d-look]]

## WorldClearColor {#ref-worldclearcolor}

{{signatures WorldClearColor}}

Sets the background colour of the 3D world.

#### Parameters
- *color* — the colour, for example from [[RGB]].

#### Remarks
- The background starts black. It shows wherever no shape is drawn, as long as there is no sky. [[WorldSky]] and
  [[WorldSun]] cover it.
- With fog, use the fog colour as the background colour too, so that far things fade into it.
- The interpreter and the Node model mode keep no world settings.

#### Example
```basic
' Deep space: a dark blue background without a sky
WorldClearColor RGB(5, 5, 20)
Dim cam As Integer = CreateCamera()
Print "space behind camera " & cam
```
```output
space behind camera 1
```

#### See also
[[WorldFog]] · [[WorldSky]] · [[3d-look]]

## WorldEnvironment {#ref-worldenvironment}

{{signatures WorldEnvironment}}

Sets how strongly the sky lights the world.

#### Parameters
- *intensity* — the strength of the sky light, a `Double` of 0 or more. It starts at 1.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *intensity* is below 0.

#### Remarks
- Only a sky from [[WorldSky]] or [[WorldSun]] lights the world. Without a sky, only the lights do.
- Metal surfaces mirror the sky, and other surfaces pick up its colour. 0 switches the sky light off, and the sky
  stays visible.
- The sky light needs half-float render targets. On a device without them, the sky does not light the world.
- The interpreter and the Node model mode check the value only.

#### Example
```basic
' A bright sky that lights the scene only half as strongly
WorldSky RGB(90, 140, 220), RGB(200, 210, 230), RGB(80, 70, 60)
WorldEnvironment 0.5
Print "sky light at half strength"
```
```output
sky light at half strength
```

```basic runtime-error=5
' The strength cannot be negative
WorldEnvironment -1
```

#### See also
[[WorldSky]] · [[WorldSun]] · [[EntityPBR]] · [[3d-look]]

## WorldExposure {#ref-worldexposure}

{{signatures WorldExposure}}

Sets the exposure of the tone mapping, which makes the whole picture brighter or darker.

#### Parameters
- *exposure* — a `Double` above 0. It starts at 1.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *exposure* is not above 0.

#### Remarks
- WasBas turns the light of the scene into screen colours with ACES filmic tone mapping. The exposure multiplies the
  light first: 2 makes the picture about one camera stop brighter, and 0.5 one stop darker.
- Keep 1 with [[WorldSun]] and a directional light of intensity 2.5 to 4.
- The interpreter and the Node model mode check the value only.

#### Example
```basic
' A moonlit scene, one stop brighter than normal
WorldExposure 2
Dim moon As Integer = CreateLight("directional", RGB(180, 200, 255), 0.5)
RotateEntity moon, -60, 40, 0
Print "exposure 2 for light " & moon
```
```output
exposure 2 for light 1
```

```basic runtime-error=5
' An exposure of 0 would make everything black
WorldExposure 0
```

#### See also
[[WorldBloom]] · [[WorldSun]] · [[3d-look]]

## WorldFog {#ref-worldfog}

{{signatures WorldFog}}

Fades the world into a colour between *near* and *far* metres from the camera.

#### Parameters
- *color* — the colour of the fog.
- *near* — the distance in metres where the fog starts, 0 or more.
- *far* — the distance in metres where everything is fog. It must be above *near*. 0 switches the fog off.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *near* is below 0, or *far* is above 0 but not above *near*.

#### Remarks
- `WorldFog` and [[WorldFogDensity]] replace each other. The world has one fog at most.
- The fog covers shapes, not the sky of [[WorldSky]] or [[WorldSun]]. Use the background colour of
  [[WorldClearColor]] or the horizon colour of the sky as the fog colour.
- Fog also hides how far the world reaches, so a smaller *far* lets [[CameraRange]] end earlier.
- The interpreter and the Node model mode check the values only.

#### Example
```basic
' A misty valley: clear up to 20 m, all grey at 80 m, with a matching background
WorldClearColor RGB(170, 180, 190)
WorldFog RGB(170, 180, 190), 20, 80
Print "fog from 20 m to 80 m"
```
```output
fog from 20 m to 80 m
```

```basic runtime-error=5
' The far distance must be beyond the near one
WorldFog RGB(170, 180, 190), 50, 10
```

#### See also
[[WorldFogDensity]] · [[WorldClearColor]] · [[3d-look]]

## WorldFogDensity {#ref-worldfogdensity}

{{signatures WorldFogDensity}}

Fades the world into a colour with fog that thickens steadily with the distance.

#### Parameters
- *color* — the colour of the fog.
- *density* — how thick the fog is, a `Double` of 0 or more. 0 switches the fog off.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *density* is below 0.

#### Remarks
- At a distance of 1 / *density* metres, about two thirds of what you see is fog. At twice that distance, almost
  everything is fog. So a density of 0.04 hides most things beyond 50 m.
- `WorldFogDensity` and [[WorldFog]] replace each other. The world has one fog at most.
- The fog covers shapes, not the sky. Match the fog colour to the background or the horizon.
- The interpreter and the Node model mode check the value only.

#### Example
```basic
' Thick haze: about two thirds fog at 25 m, almost all at 50 m
WorldClearColor RGB(200, 190, 170)
WorldFogDensity RGB(200, 190, 170), 0.04
Print "haze with density 0.04"
```
```output
haze with density 0.04
```

```basic runtime-error=5
' The density cannot be negative
WorldFogDensity RGB(0, 0, 0), -0.1
```

#### See also
[[WorldFog]] · [[WorldClearColor]] · [[3d-look]]

## WorldShadows {#ref-worldshadows}

{{signatures WorldShadows}}

Turns shadows on or off for the whole world.

#### Parameters
- *on* — a `Boolean`: `True` turns shadows on.

#### Remarks
- Shadows start off. They need three things: `WorldShadows True`, a light with [[LightShadow]], and shapes that cast
  and receive shadows. New shapes do both, and [[EntityShadow]] changes that.
- A switch rebuilds every material of the scene, which takes a moment. Set it once at the start.
- The argument is a `Boolean`, so write `True` or `False`. A number such as 1 is compile error [[WB2011]].
- The interpreter and the Node model mode keep no world settings.

#### Example
```basic
' Shadows on for the world, then a spot light that casts them
WorldShadows True
Dim lamp As Integer = CreateLight("spot", RGB(255, 240, 220), 60)
PositionEntity lamp, 0, 5, 0
RotateEntity lamp, -90, 0, 0
LightShadow lamp, True, 1024, 10
Print "shadows from lamp " & lamp
```
```output
shadows from lamp 1
```

```basic error=WB2011
' The argument is a Boolean, so 1 is not allowed
WorldShadows 1
```

#### See also
[[LightShadow]] · [[EntityShadow]] · [[3d-look]]

## WorldSky {#ref-worldsky}

{{signatures WorldSky}}

Shows a gradient sky that runs from the *top* colour through the *horizon* colour to the *ground* colour.

#### Parameters
- *top* — the colour straight up.
- *horizon* — the colour at the horizon.
- *ground* — the colour below the horizon.

#### Remarks
- The sky surrounds the camera behind every shape, at any distance. Fog does not cover it.
- `WorldSky` and [[WorldSun]] replace each other.
- The sky lights the world too. [[WorldEnvironment]] sets how strongly.
- With `WorldSky`, use a bloom threshold of 0.85 to 1 in [[WorldBloom]].
- The interpreter and the Node model mode keep no world settings.

#### Example
```basic
' A clear day: deep blue above, pale at the horizon, brown below
WorldSky RGB(60, 110, 200), RGB(190, 210, 235), RGB(90, 75, 60)
WorldBloom 0.4, 0.4, 0.9
Print "day sky"
```
```output
day sky
```

#### See also
[[WorldSun]] · [[WorldEnvironment]] · [[WorldClearColor]] · [[3d-look]]

## WorldSun {#ref-worldsun}

{{signatures WorldSun}}

Shows a physical sky with the sun at *elevation* and *azimuth* degrees.

#### Parameters
- *elevation* — the height of the sun above the horizon, in degrees. A negative value puts it below the horizon.
- *azimuth* — the direction of the sun in degrees, clockwise from north (-Z) towards east (+X): 0 is north, 90 east,
  180 south and 270 west.
- *turbidity* — how hazy the air is, from 1 to 20. The default is 2.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *turbidity* is outside 1 to 20.

#### Remarks
- `WorldSun` and [[WorldSky]] replace each other.
- The sun sky lights the world softly, but the sun casts no light of its own. Pair it with a directional light of
  `RGB(255, 236, 210)` at intensity 3, turned by `RotateEntity light, -elevation, 180 - azimuth, 0`. Intensities from
  2.5 to 4 work. Keep [[WorldExposure]] at 1.
- WasBas scales this sky to a tenth of the brightness of three.js's sky, so that it matches WasBas lights. In a test
  scene with the sun at 10 degrees, the sky overhead had a brightness of 0.35 and the sun disc 3,370. So use a bloom
  threshold of 1.5 under `WorldSun`.
- The interpreter and the Node model mode check the value only.

#### Example
```basic
' Evening sun in the west-south-west, with its light and a glow around it
Dim elevation As Double = 15
Dim azimuth As Double = 250
WorldSun elevation, azimuth, 4
WorldExposure 1
WorldBloom 0.4, 0.5, 1.5
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -elevation, 180 - azimuth, 0
Print "light pitch " & CLng(EntityPitch(sun)) & ", yaw " & CLng(EntityYaw(sun))
```
```output
light pitch -15, yaw -70
```

```basic runtime-error=5
' The turbidity runs from 1 to 20
WorldSun 30, 90, 25
```

#### See also
[[WorldSky]] · [[CreateLight]] · [[WorldBloom]] · [[3d-look]]
````

- [ ] **Step 9: Generate the handbook (HTML only)**

Run:
```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp npm run build:wasbas-manual -- --html-only && git status --short -- ui/wasbas-manual
```
Expected:
- `wasbas-manual: wrote ui/wasbas-manual (N files, M examples)`. N is the same as after G3a, because there is no new chapter file. M is 55 higher. If either differs, recount.
- No problem lines and no `pending link` lines. If a `pending link` line remains, it names a target that does not exist: report it with its file.
- `git status` lists:
  - `chapters/reference-p.html`, `reference-r.html`, `reference-s.html`, `reference-t.html`, `reference-v.html` and `reference-w.html`;
  - the index, search, examples, toc and build files.
- Other chapter files may change too, where their pending links now resolve.

Run the build a second time. It must leave `git status --short -- ui/wasbas-manual` unchanged, which shows the build is deterministic. Then run:
```bash
git status --short -- documentation scripts internal ui/js ui/css
```
Expected: only `en/ref/p.md`, `en/ref/r.md`, `en/ref/s.md`, `en/ref/t.md`, `en/ref/v.md` and `en/ref/w.md` from this task. Leave foreign dirty paths alone.

- [ ] **Step 10: Tests**

Run:
```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/manual -run '(?i)(TestExamples|TestFresh|TestCoverage)' -count=1 -v
```
Expected:
- `--- PASS: TestExamples`, `--- PASS: TestFresh` and `--- PASS: TestCoverage`.
- `TestCoverage` logs `coverage is partial: 0 of M names have no entry`, with no `first missing:` line. The 40 names are:
  - 33 builtins;
  - `texture` and its 6 members.
- A stale-PDF warning from `TestFresh` is allowed.

Count the PASS lines as evidence. Do not add a test.

- [ ] **Step 11: Commit**

Run:
```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected: the result is `partial` because of foreign dirty files, and no code symbol comes from this task. If a `.go`, `.js` or `.bas` symbol from this task shows up, stop.

Then run:
```bash
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas): reference P to W for 3D, physics and sound, class Texture" -- documentation/wasbas-manual/en/ref/p.md documentation/wasbas-manual/en/ref/r.md documentation/wasbas-manual/en/ref/s.md documentation/wasbas-manual/en/ref/t.md documentation/wasbas-manual/en/ref/v.md documentation/wasbas-manual/en/ref/w.md $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected: one new commit that contains only these paths. Never run git add, commit, stash or reset yourself, and do not push.

### Task G4: Docs page, spec record, glossary and the complete build

**Files**
- Modify `documentation/wasbas.md`: add a P6 section before `### Number formatting`.
- Modify `docs/superpowers/specs/2026-12-04-wasbas-design.md`: the P6-18 record, 10 edits. The spec is tracked even though `.gitignore:146` ignores `docs/superpowers/`. `commit-paths.sh` commits it with `git hash-object` and `update-index`, which ignore `.gitignore`.
- Modify `documentation/wasbas-manual/en/appendix/f-glossary.md`: add the 17 terms that chapters 41 to 44 put in italics, and widen `Handle` (16 edits).
- Modify `documentation/wasbas-manual/manual.json`: `"language": "WasBas P6"` and `"coverage": "complete"`.
- Regenerate `ui/wasbas-manual/**` with the full build, which includes `wasbas-handbook.pdf` and `build.json`.

**Notes for the executor**
- **Vendor script.** The script is `scripts/build-wasbas-vendor.mjs`. There is no `scripts/wasbas/build-vendor.mjs`. Its only flag is `--check`. The npm entries are `build:wasbas-vendor` and `check:wasbas-vendor` (`package.json:75-76`). The docs page in Step 3 uses these names.
- **Demo lines may change.** The three demo lines in Step 3 may have changed during the demo polish (F6 to F8). Step 1 reads the three `meta.json` files. If a title, an id, an order or a number in a line differs from its `meta.json` (en), use the `meta.json` value. Keep one line per demo.
- **Batch gate.** G4 runs in batch 13, after the user has signed off all three demos.
- **Example count.** G4 adds no BASIC example. The example count stays at 1639.
- **Edit format.** Every edit names its file on an `Edit:` line (G3a erratum). G4 has 28 edits: 1 in Step 3, 10 in Step 4, 16 in Step 5 and 1 in Step 6.

- [ ] **Step 1: Precondition**

Run:
```bash
git log --oneline -3 -- documentation/wasbas-manual/en/ref/w.md
git status --short -- documentation/wasbas-manual ui/wasbas-manual documentation/wasbas.md docs/superpowers/specs/2026-12-04-wasbas-design.md
git ls-files -- docs/superpowers/specs/2026-12-04-wasbas-design.md
ls internal/wasbas/examples/cascade/meta.json internal/wasbas/examples/orrery/meta.json internal/wasbas/examples/neoncity/meta.json
grep -nE '"(@dimforge/rapier3d-compat|esbuild|three)":' package.json
```
Expected:
- The first command shows the G3b commit `docs(wasbas): reference P to W for 3D, physics and sound, class Texture` on top.
- The second command prints nothing.
- The third command prints the spec path. If it prints nothing, the spec is untracked. Report that and stop.
- `ls` lists the three files.
- `grep` prints line `106:` for `"@dimforge/rapier3d-compat": "0.21.0"`, line `135:` for `"esbuild": "0.28.2"` and line `152:` for `"three": "0.186.1"`. If the numbers differ, use the printed numbers in Edits 4d and 4e instead of 106, 135 and 152 (CR-G4).

Then read the en `title`, the en `description` and the `order` of the three `meta.json` files. Compare each with its line in the `- **Demos.**` block of Step 3, and use the `meta.json` value where they differ.

If G3b is missing or a path is dirty, stop and report it. Never stash, reset or check out.

- [ ] **Step 2: Impact analysis**

This task edits Markdown and the JSON settings file only. It changes no function, class or method, so GitNexus `impact` does not apply. Do not edit any `.go`, `.js`, `.mjs` or `.bas` file in this task.

- [ ] **Step 3: Edit `documentation/wasbas.md`**

Edit 3a: insert before `### Number formatting`.
Edit: `documentation/wasbas.md`
Old:
```
### Number formatting
```
New: the block below, then one blank line, then `### Number formatting` unchanged.
````markdown
### 3D, physics and positional sound (P6)

P6 adds a 3D world, rigid-body physics and sounds that come from a place in that world. For programmers, Part V of the handbook, "3D worlds" (chapters 41 to 44), and its reference describe them. This section covers how they are built.

- **Host rows.** P6 adds 101 rows to `internal/wasbas/host/registry.go`:
  - indexes 93 to 175, import module `wb_g3d` (`gfx3d.js`): the world, cameras, entities, shapes, models, looks, lights, particles, picking and animation;
  - indexes 176 to 191, import module `wb_phys` (`physics.js`): bodies, the step and the contacts;
  - indexes 192 and 193, import module `wb_snd` (`audio.js`): `EmitSound` and `SoundListener`.
  - The BASIC side has 101 builtins and the prelude classes `Entity`, `Mesh`, `Camera3D`, `Light`, `Material` and `Texture` in `internal/wasbas/prelude/g3d.bas`.
- **Conventions.**
  - Angles are degrees and distances are metres. Gravity starts at (0, −9.81, 0).
  - The Euler order is YXZ: the yaw about Y, then the pitch about the turned X axis, then the roll about the turned Z axis. Every object that gets a handle is reordered to YXZ at that moment, so a loaded child keeps its pose.
  - Forward is −Z for every entity, as in three. Y is up.
  - Colours are `RGB()` integers, read as sRGB.
  - Entity and texture handles have separate counters. They start at 1, count up per run and are never reused. Handle 0 means none: the current camera, the scene as parent, or no texture.
- **On-demand loading** (`core.js`). A console or 2D program loads nothing new.
  - `R.importModules(bytes)` reads the import section of the wasm module. `R.ON_DEMAND` lists the vendor bundles and runtime files of `wb_g3d` and `wb_phys`. `R.scriptsFor(modules, real)` returns them in load order and leaves out files that are already loaded.
  - `wb_g3d` needs `three-core.iife.js`, `gfx3d-scene.js` and `gfx3d.js`. The real runtime adds `three-loaders.iife.js`, `gfx3d-render.js`, `gfx3d-assets.js` and `gfx3d-fx.js`.
  - `wb_phys` needs `wb_g3d` and `physics.js`. The real runtime adds `rapier.iife.js`, and `R.initVendor()` awaits Rapier's `init()`.
  - The runner adds the files as scripts from `/js/vendor/wasbas/` and `/js/wasbas/runtime/` and shows the state `loading` while they load. Node (`scripts/wasbas/node-host.mjs`) loads them with `vm`.
- **Vendor bundles** (`ui/js/vendor/wasbas/`). `scripts/build-wasbas-vendor.mjs` builds them with esbuild 0.28.2 from three 0.186.1 and `@dimforge/rapier3d-compat` 0.21.0. It refuses any other installed version; `npm ci` restores the pins.
  - `three-core.iife.js` (global `WasBasThree`): three plus `Sky`, `OutputShader`, `UnrealBloomPass` and `FullScreenQuad`.
  - `three-loaders.iife.js` (global `WasBasThreeLoaders`): `GLTFLoader`, `MeshoptDecoder`, `OBJLoader`, `MTLLoader` and `STLLoader`. They are built against the global three, so a page holds one copy of three. P6 reads no MTL file yet.
  - `rapier.iife.js` (global `WasBasRapier`): Rapier with its wasm embedded as base64, so it needs no fetch.
  - `manifest.json` records the pins and the bytes and SHA-256 of each file. `LICENSES.md` holds the licenses: three MIT, Rapier Apache-2.0 and meshoptimizer MIT.
  - Size caps catch an unexpected dependency: 1.25 MiB for the core, 512 KiB for the loaders and 6 MiB for Rapier.
  - `npm run build:wasbas-vendor` writes the five files. `npm run check:wasbas-vendor` (`--check`) rebuilds them in memory and fails if any byte differs. `npm run test:wasbas` runs the check first. The vendor files are outside the JS line budget.
- **Rendering** (`gfx3d-render.js`).
  - The WebGL2 device (P5b) gains `context()`, `beginExternal()`, `endExternal()` and `drawLayer(tex, w, h)`.
  - `RenderWorld` calls three's `renderer.resetState()` before and after each render, because the device changes GL state between three's frames. `endExternal()` then restores the device's own state.
  - The scene renders into a multisampled HalfFloat target, or an UnsignedByte target when `EXT_color_buffer_float` is missing. Bloom adds to that target when its strength is above 0. Then three's `OutputShader` (ACES filmic, exposure, sRGB) writes an RGBA8 target, and the device draws it as one full-screen layer. 2D drawing after `RenderWorld` lands on top.
  - Without WebGL2, on the Canvas2D device, every `wb_g3d` row that takes a statement id raises runtime error 73 with the detail `3D graphics need WebGL2`.
- **Model and real runtime** (P6-10).
  - The Go interpreter (`internal/wasbas/host/g3d.go`, `g3dphys.go` and `g3dmath.go`) and the Node model mode (`runModule` with `g3dModel` true, the default) keep handles, transforms, the hierarchy and the world settings. They check every call and log every `wb_g3d`, `wb_phys` and positional `wb_snd` call.
  - An f64 argument of those calls is logged as `floor(v × 1e6 + 0.5) / 1e6` (P6-11), because Go and V8 may differ in the last bit of a result.
  - Picking, physics, mesh parsing, animation and particles are not modelled, and their results are fixed:
    - `CameraPick` and the picked and projected values are 0.
    - `PhysicsStep`, `PhysicsGravity` and `ApplyImpulse` do nothing. `SetVelocity` stores a value that `VelocityX` reads back.
    - `BodySleeping` is False, and `CollisionCount` and `AnimationCount` are 0.
    - `LoadMesh` makes an empty model once it finds the file.
  - The real runtime is the browser, and Node with `g3dModel: false`, which uses three, the loaders and Rapier. Errors that depend on unmodelled state are real-only:
    - 73 when WebGL2 is missing, when a glTF needs an extension that the runtime lacks, or for a `.gltf` with external files;
    - 53 for an asset that does not decode.
  - In Node, `runModule` takes an `assets` option, a map from path to bytes. `LoadMesh`, `LoadTexture` and `LoadSound` find their files there. `LoadImage` still fails with error 53, as in P3.
- **Physics** (`physics.js`, Rapier).
  - `PhysicsStep dt` runs fixed steps of 1/60 s, at most 5 per call. Any time still owed after the fifth step is dropped. A negative `dt` uses `DeltaTime`.
  - The contact list resets at each `PhysicsStep`. It holds at most 64 contacts that started during that call.
  - `SetVelocity` and `ApplyImpulse` act on dynamic bodies only. `PhysicsGravity` wakes the dynamic bodies.
  - A transform command moves a dynamic or static body at once and wakes it. A kinematic body follows at the next step.
  - The drop stage of `npm run test:wasbas` runs `scripts/wasbas/testdata/g3d-drop.bas` twice in the real Node runtime. In it, 20 boxes fall on a floor for up to 600 frames. Both runs must settle, and their stdout and command logs must be identical.
- **Positional sound** (`audio.js`).
  - `EmitSound` plays a loaded sound as a voice at an entity, through an HRTF `PannerNode`. Each `RenderWorld` moves the voices and the listener.
  - Positional voices count towards the 32 voices of `PlaySound`.
  - The listener is the camera of the last `RenderWorld` until `SoundListener` names an entity. When that entity is freed, the camera listens again.
- **Mesh formats** (P6-14).
  - `LoadMesh` reads `.glb`, a self-contained `.gltf` (only `data:` URIs), `.obj` (MTL lines are ignored) and `.stl` (binary or ASCII). Meshopt compression works.
  - Any other extension raises error 52. A literal path with another extension is WB6006 at compile time.
- **Demo assets** (P6-15).
  - A gallery demo may have an `assets/` folder of `.glb` and `.wav` files. A name matches `^[a-z0-9][a-z0-9_-]{0,63}\.(glb|wav)$`. A file holds at most 512 KiB, and a demo at most 1 MiB in at most 32 files.
  - `internal/wasbas/examples/examples.go` embeds them, and the example detail JSON carries them as base64.
  - Opening a demo copies it to a new project, and the IDE writes the assets through `POST /api/desktop/upload`.
  - `TestDemos` and the Node demo stage pass the same files as assets.
  - `node scripts/wasbas/make-g3d-assets.mjs --fixtures` writes the test fixtures `internal/wasbas/testdata/g3d/lit-cube.glb` and `draco-required.glb`, and `--demos` writes the demo assets.
  - The script uses only our own code: a GLB writer, a PNG encoder, glTF animation channels and a WAV synthesizer.
- **Tests.**
  - `npm run test:wasbas` runs the vendor check, the Node unit tests of the 3D runtime (`scripts/wasbas/test-g3d-unit.mjs`), the demos with their assets and the physics drop stage.
  - The browser exit test `internal/server/wasbas_g3d_browser_test.go` runs the real IDE and runner in Chrome with SwiftShader WebGL. It loads the lit, textured fixture cube and checks the colours of its texture. It also checks that `CameraPick` returns the mesh at the screen centre and under a real click. Run it with `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasG3dBrowser -count=1 -timeout 15m`.
- **Demos.** Gallery demos 28 to 30 are the 3D showcase demos.
  - 28, Domino Cascade (`cascade`): a steel ball topples 377 dominoes, and a gong answers with a pour of 48 glass marbles; about 440 Rapier bodies, low-sun shadows, bloom and positional impact sounds.
  - 29, Brass Orrery (`orrery`): a generated brass GLB whose clip turns the planet arms and gears, lit by a spot key light with dust and haze. A tick loops, and clicking a planet plays a chime (`CameraPick` with `FindChild` names).
  - 30, Neon City (`neoncity`): a 60 s flyover of 576 towers with glowing windows, neon crowns, blinking aviation lights and holographic billboards; wet streets, violet haze, 3,200 stars, bloom, 61 flying cars with light trails, 5,400 raindrops, and a city hum, whooshes and a siren in 3D sound.
- **Known limits.**
  - **Gallery previews.** A read-only workspace opens a gallery example as a preview without a project folder. There, `LoadMesh` and `LoadSound` of the demo's assets stop with error 53. The 3D demos need a writable workspace, where opening a demo copies its assets.
  - **Later formats.** Draco and KTX2/basisu compression, MTL files and `.gltf` files with external buffers or images move to P7. Their decoders need fetches and blob workers, and the runner's `connect-src` has no `'self'`. A model that uses Draco raises runtime error 73 with the detail `glTF extension KHR_draco_mesh_compression is not supported`.
  - **Skinned copies.** A `CopyEntity` copy of a skinned model keeps its skin bound to the bones of the original, so it bends only where the original bends. Load the model again for a second figure.
  - **Images as textures.** `CreateTexture` copies the pixels of a loaded image or of a `SetPixel` image. Drawing 2D commands into an image moves to P7.
  - **Lost WebGL context.** three and the device have listeners for it, but no test covers it.
````

- [ ] **Step 4: Edit `docs/superpowers/specs/2026-12-04-wasbas-design.md`**

These are the P6-18 amendments. Each edit replaces its Old text with its New text.

Edit 4a, §6.1 module table.
Edit: `docs/superpowers/specs/2026-12-04-wasbas-design.md`
Old:
```
  | `wb_g3d` | 3D graphics |
  | `wb_snd` | sound |
```
New:
```
  | `wb_g3d` | 3D graphics |
  | `wb_phys` | physics: Rapier rigid bodies; loaded only when imported |
  | `wb_snd` | sound; positional voices (P6) |
```

Edit 4b, §6.1 lazy loading.
Edit: `docs/superpowers/specs/2026-12-04-wasbas-design.md`
Old:
```
- Codegen emits only imports still referenced after DCE. The build response lists the required runtime modules (e.g. `["core","console","gfx2d","audio"]`). The runner lazy-loads only those, and exports bundle only those.
```
New:
```
- Codegen emits only imports still referenced after DCE. The build response lists the required runtime modules (e.g. `["core","console","gfx2d","audio"]`). The runner reads the module's import section and loads only the needed runtime files and vendor bundles (P6: `R.importModules`, `R.ON_DEMAND` and `R.scriptsFor` in `core.js`), and exports bundle only those.
```

Edit 4c, §6.3 gfx3d.
Edit: `docs/superpowers/specs/2026-12-04-wasbas-design.md`
Old:
```
- **gfx3d (P6):** three.js scene and entity API.
  - Host side uses handles. BASIC side has prelude classes (`Entity`, `Camera3D`, `Light`, `Mesh`, `Material`, `Texture`) plus Blitz-style procedural aliases (`PositionEntity e, x, y, z`, `TurnEntity`, `MoveEntity`, `RenderWorld`).
  - Cameras (perspective/ortho); ambient, directional, point and spot lights; PBR `MeshStandardMaterial`; textures.
  - glTF animation via `AnimationMixer`.
  - Raycast picking (`CameraPick`, `EntityPick`), fog, shadows (directional/spot, opt-in), points/sprite particles, skybox/HDR environment.
  - `RenderWorld` draws into the shared canvas; 2D drawing overlays on top.
```
New:
```
- **gfx3d (P6):** three.js scene and entity API in `gfx3d-scene.js` and `gfx3d.js`, plus `gfx3d-render.js`, `gfx3d-assets.js` and `gfx3d-fx.js` in the real runtime.
  - The API is P6 Part 0 §5: 101 builtins over handles, and the prelude classes `Entity`, `Mesh`, `Camera3D`, `Light`, `Material` and `Texture` in `internal/wasbas/prelude/g3d.bas`. The procedural names follow Blitz3D (`PositionEntity e, x, y, z`, `TurnEntity`, `MoveEntity`, `RenderWorld`).
  - Conventions: degrees and metres; Euler order YXZ; forward is −Z; entity and texture handles count up from 1 per run, are never reused, and 0 means none.
  - Perspective and orthographic cameras; ambient, hemisphere, directional, point and spot lights; PBR `MeshStandardMaterial`; textures from images; built shapes and `CreateMesh` meshes.
  - `LoadMesh` models (GLB, self-contained glTF, OBJ, STL) with their glTF animation clips through `AnimationMixer`.
  - Raycast picking (`CameraPick`) and screen projection (`CameraProject`); linear and exponential fog; a gradient sky or a physical sun sky with environment light; opt-in shadow maps; exposure and bloom; particle emitters and point clouds. `EntityPick`, skyboxes and HDR environment maps are not in P6.
  - `RenderWorld` draws into the shared canvas through the WebGL2 device; 2D drawing overlays on top. Without WebGL2, every 3D call that takes a statement id raises runtime error 73.
  - Model note (P6-10): the Go interpreter and the Node model mode keep the entity transforms, validate every call and log every `wb_g3d`, `wb_phys` and positional `wb_snd` call. Picking, physics, mesh parsing, animation and particle simulation are not modelled and give fixed results. No error depends on unmodelled state, except the real-only errors of P6 Part 0 §9.
```

Edit 4d, §6.4 physics and networking.
Edit: `docs/superpowers/specs/2026-12-04-wasbas-design.md`
Old:
```
- **Physics (P6, optional):** Rapier 3D (`@dimforge/rapier3d-compat` 0.21.0, `package.json:98`; the compat build embeds its wasm, which suits single-HTML). Bodies are attached to entities: `AddBody e, "dynamic", "box"`, `PhysicsStep`. Rapier is bundled only when used.
- **Networking (decision):** none in v1. `permissions.network` in the manifest is reserved and must be empty (WB6005). The runner CSP blocks all network.
```
New:
```
- **Physics (P6, optional):** Rapier 3D (`@dimforge/rapier3d-compat` 0.21.0, `package.json:106`; the compat build embeds its wasm, which suits single-HTML). It runs in the import module `wb_phys` (`physics.js`), which loads only when a program imports it. Bodies are attached to entities: `AddBody e, "dynamic", "box"`, `PhysicsStep`. Rapier is bundled only when used.
- **Networking (decision):** none in v1. `permissions.network` in the manifest is reserved and must be empty (WB6007, reserved). The runner CSP blocks all network.
```

Edit 4e, §7 vendor bundle.
Edit: `docs/superpowers/specs/2026-12-04-wasbas-design.md`
Old:
```
- **Vendor bundle:** `ui/js/vendor/wasbas/`, built by `scripts/build-wasbas-vendor.mjs` with esbuild 0.28.2 (`package.json:127`).
  - Output: `three-core.iife.js` (global `WasBasThree`, three 0.186.1, the same version as minigolf per `ui/js/vendor/minigolf/manifest.json:2` and `package.json:144`), one IIFE per addon group (`three-gltf.iife.js` with Draco/meshopt/KTX2, `three-obj.iife.js`, `three-fbx.iife.js`, …) with three mapped to the global, and `rapier.iife.js`.
  - Records: `manifest.json` (versions, bytes, SHA-256 per file), `LICENSES.md`, and `--check` (rebuild in memory and compare).
  - The script entry `build:wasbas-vendor` / `check:wasbas-vendor` goes in `package.json`.
```
New:
```
- **Vendor bundle:** `ui/js/vendor/wasbas/`, built by `scripts/build-wasbas-vendor.mjs` with esbuild 0.28.2 (`package.json:135`).
  - Output (P6-4): `three-core.iife.js` (global `WasBasThree`, three 0.186.1, the same version as minigolf per `ui/js/vendor/minigolf/manifest.json:2` and `package.json:152`, plus `Sky`, `OutputShader`, `UnrealBloomPass` and `FullScreenQuad`), `three-loaders.iife.js` (global `WasBasThreeLoaders`: `GLTFLoader`, `MeshoptDecoder`, `OBJLoader`, `MTLLoader` and `STLLoader`, with three mapped to the global), and `rapier.iife.js` (global `WasBasRapier`, its wasm embedded).
  - P6 reads GLB, self-contained glTF (`data:` URIs only), OBJ and STL, with meshopt. Draco, KTX2/basisu, MTL files and `.gltf` files with external buffers or images move to P7: their decoders fetch files or start blob workers, and the runner's `connect-src` has no `'self'`. The other addon loaders of the table above follow in P7.
  - Records: `manifest.json` (versions, bytes, SHA-256 per file), `LICENSES.md`, and `--check` (rebuild in memory and compare byte for byte).
  - The script entries `build:wasbas-vendor` and `check:wasbas-vendor` are in `package.json`. `npm run test:wasbas` runs the check first.
```

Edit 4f, §11 command log.
Edit: `docs/superpowers/specs/2026-12-04-wasbas-design.md`
Old:
```
  - graphics/audio/3D/input calls recorded into a command log (counts per import, the last 64 entries with arguments);
```
New:
```
  - graphics/audio/3D/input calls recorded into a command log (counts per import, the last 64 entries with arguments);
  - P6: every `wb_g3d`, `wb_phys` and positional `wb_snd` call is logged, with f64 arguments rounded to 6 decimals. Entity handles, transforms and the hierarchy are modelled. Picking, physics simulation, mesh parsing, animation and particles are not, and their results are fixed (`CameraPick` 0, `CollisionCount` 0, `BodySleeping` False);
```

Edit 4g, §16 rod test.
Edit: `docs/superpowers/specs/2026-12-04-wasbas-design.md`
Old:
```
- **Rod browser smoke, one per phase:** `ui/desktop_wasbas_browser_test.go`, run as `go test ./ui -run TestDesktopWasBasBrowser -timeout 30m`.
```
New:
```
- **Rod browser smoke, one per phase:** `internal/server/wasbas_*_browser_test.go`, gated by `AURAGO_RUN_BROWSER_SMOKE=1`. P6: `internal/server/wasbas_g3d_browser_test.go`, run as `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasG3dBrowser -count=1 -timeout 15m`.
```

Edit 4h, §18 runtime error 73.
Edit: `docs/superpowers/specs/2026-12-04-wasbas-design.md`
Old:
```
- **Diagnostics and runtime errors:** `wasbas.diag.WBnnnn` and `wasbas.rt.<n>` in all 16 locales by P9 (EN+DE from P2).
```
New:
```
- **Diagnostics and runtime errors:** `wasbas.diag.WBnnnn` and `wasbas.rt.<n>` in all 16 locales by P9 (EN+DE from P2). P6 adds `wasbas.rt.73` ("Advanced feature unavailable", real runtime only), `wasbas.diag.WB2501` and `wasbas.diag.WB6006` in all 16 locales.
```

Edit 4i, §19 P6 scope.
Edit: `docs/superpowers/specs/2026-12-04-wasbas-design.md`
Old:
```
**Scope.** gfx3d per section 6.3, glTF/OBJ/STL loaders (rest in P7), Rapier physics, positional audio, vendor build script, 2 examples.
```
New:
```
**Scope.** gfx3d per section 6.3, glTF/OBJ/STL loaders (rest in P7), Rapier physics, positional audio, vendor build script, 3 showcase demos (floor 2).
```

Edit 4j, §19 P6 exit criterion 3.
Edit: `docs/superpowers/specs/2026-12-04-wasbas-design.md`
Old:
```
- A physics drop test settles deterministically in the interpreter command log.
```
New:
```
- A physics drop test settles deterministically in the headless (Node) runtime command log, identically on two runs.
```

- [ ] **Step 5: Edit `documentation/wasbas-manual/en/appendix/f-glossary.md`**

Chapter 1 says that Appendix F explains every term the book puts in italics. Chapters 41 to 44 put 17 terms in italics: 3D world, entity, pitch, yaw, roll, field of view, material, texture, bloom, particle, point cloud, body, collider, contact, picking, positional voice and listener.

Two terms need special handling:
- `Body` already exists for the body of a loop, so the physics term is `Body (physics)`.
- `3D world` starts with a digit, so it gets a new section `0–9` before `A`.

The letters stay in alphabetical order.

Edit 5a: insert before `## A`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
## A
```
New: the block below, then one blank line, then `## A` unchanged.
````markdown
## 0–9

**3D world.** The space in which a 3D program places its shapes, lights and cameras. X and Z run along the ground, and Y is the height. [[RenderWorld]] draws what a camera sees. See [[3d-scenes]] and [[RenderWorld]].
````

Edit 5b: insert before `Body`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
**Body.** The statements between For and Next, which run once in each pass of the loop. See [[loops]] and [[For]].
```
New: the block below, then one blank line, then the Old line unchanged.
````markdown
**Bloom.** A glow around the very bright parts of the 3D picture, such as a sun disc or a gleam on metal. See [[3d-look]] and [[WorldBloom]].
````

Edit 5c: insert before `Boolean`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
**Boolean.** A type whose values are True and False. Conditions are tests that give a Boolean result. See [[types]] and [[Boolean]].
```
New: the block below, then one blank line, then the Old line unchanged.
````markdown
**Body (physics).** The part of an entity that the physics engine moves. A body is dynamic, static or kinematic, and each [[PhysicsStep]] moves the bodies by the laws of motion. See [[physics]] and [[AddBody]].
````

Edit 5d: insert before `Comment`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
**Comment.** Text that explains the program to the reader. A comment starts with an apostrophe. See [[ide]].
```
New: the block below, then one blank line, then the Old line unchanged.
````markdown
**Collider.** The simple shape, such as a box or a ball, that the physics engine uses for a body. It is made from the shape of the entity's meshes when the body is added. See [[physics]] and [[AddBody]].
````

Edit 5e: insert before `Counter`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
**Counter.** The numeric variable of a For loop, which holds the current value of the loop. See [[loops]] and [[For]].
```
New: the block below, then one blank line, then the Old line unchanged.
````markdown
**Contact.** A pair of bodies that began to touch during the last physics step. See [[physics]] and [[CollisionCount]].
````

Edit 5f: insert before `Entry file`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
**Entry file.** The file that starts a project, named in the project's settings file. See [[ide]] and [[modules]].
```
New: the block below, then one blank line, then the Old line unchanged.
````markdown
**Entity.** A thing in a 3D world, such as a camera, a light, a shape, a loaded model or an invisible point that holds other entities. An Integer handle names it. See [[3d-scenes]] and [[Entity]].
````

Edit 5g: insert before `Fixed step`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
**Fixed step.** An update that runs at a fixed rate, so that a game plays at the same speed on every display. See [[complete-game]] and [[FixedStep]].
```
New: the block below, then one blank line, then the Old line unchanged.
````markdown
**Field of view.** The angle that a camera sees from the bottom to the top of the picture, in degrees. A small angle zooms in. See [[3d-scenes]] and [[CameraFOV]].
````

Edit 5h: replace `Handle`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
**Handle.** An Integer that [[CreateImage]] and [[LoadImage]] return to name an image. See [[images]].
```
New:
```
**Handle.** An Integer that names an image, a sound, an entity or a texture. For example, [[LoadImage]] returns the handle of an image, and [[CreateCube]] the handle of an entity. See [[images]] and [[3d-scenes]].
```

Edit 5i: insert before `Literal`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
**Literal.** A value that you write directly in the program, such as 5 or a text in quotation marks. Its type comes from its form. See [[types]].
```
New: the block below, then one blank line, then the Old line unchanged.
````markdown
**Listener.** The entity whose place and direction decide how the positional voices sound. It is the camera unless the program chooses another entity. See [[3d-sound]] and [[SoundListener]].
````

Edit 5j: insert before `Method`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
**Method.** A procedure that belongs to a class and works on the data of its objects. See [[classes]].
```
New: the block below, then one blank line, then the Old line unchanged.
````markdown
**Material.** The description of how a surface looks: its colour, metalness, roughness, glow and transparency. Several entities can share one material. See [[3d-look]] and [[Material]].
````

Edit 5k: insert before `Pass`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
**Pass.** One run through the body of a loop. See [[loops]].
```
New: the block below, then one blank line, then the Old line unchanged.
````markdown
**Particle.** A small glowing dot that an emitter sends out, for sparks, smoke or rain. Each particle lives for a set time and then fades out. See [[3d-look]] and [[CreateEmitter]].
````

Edit 5l: insert before `Pixel`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
**Pixel.** One of the small dots that a picture is made of. WasBas lets you set each pixel with [[SetPixel]]. See [[drawing]].
```
New: the block below, then one blank line, then the Old line unchanged.
````markdown
**Picking.** Finding the entity under a point of the screen, such as the mouse. See [[physics]] and [[CameraPick]].

**Pitch.** The angle that raises or lowers the front of an entity. It turns the entity about the X axis. See [[3d-scenes]] and [[RotateEntity]].
````

Edit 5m: insert before `Precedence`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
**Precedence.** The fixed order in which the operators of an expression are worked out. See [[variables]] and [[operators]].
```
New: the block below, then one blank line, then the Old line unchanged.
````markdown
**Point cloud.** A set of fixed dots, such as stars, that move with their entity. See [[3d-look]] and [[CreatePoints]].

**Positional voice.** A sound that plays from the place of an entity and follows it. It gets quieter with the distance from the listener. See [[3d-sound]] and [[EmitSound]].
````

Edit 5n: insert before `Runner`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
**Runner.** The pane of the IDE that shows the text screen and the graphics screen of a running program. See [[ide]].
```
New: the block below, then one blank line, then the Old line unchanged.
````markdown
**Roll.** The angle that tilts an entity to the side. It turns the entity about the Z axis. See [[3d-scenes]] and [[RotateEntity]].
````

Edit 5o: insert before `Tone`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
**Tone.** A sound that the program makes itself with [[Beep]] or [[Sound]], at a given pitch and for a given time. See [[sound]].
```
New: the block below, then one blank line, then the Old line unchanged.
````markdown
**Texture.** A picture on the faces of a shape. Textures have their own handles, apart from the entities. See [[3d-look]] and [[LoadTexture]].
````

Edit 5p: insert before `## Z`.
Edit: `documentation/wasbas-manual/en/appendix/f-glossary.md`
Old:
```
## Z
```
New: the block below, then one blank line, then `## Z` unchanged.
````markdown
## Y

**Yaw.** The angle that turns an entity to the left or the right. It turns the entity about the Y axis, and a positive yaw turns it to the left, seen from above. See [[3d-scenes]] and [[TurnEntity]].
````

- [ ] **Step 6: Edit `documentation/wasbas-manual/manual.json`**

Edit 6a: set the language and complete coverage.
Edit: `documentation/wasbas-manual/manual.json`
Old:
```
  "language": "WasBas P4c",
  "coverage": "partial",
```
New:
```
  "language": "WasBas P6",
  "coverage": "complete",
```

With `"complete"`, three checks become errors:
- an unresolved `[[target]]` in the build;
- a missing name in `TestCoverage`;
- a stale PDF in `TestFresh` and `--check`.

- [ ] **Step 7: Generate the handbook (HTML only)**

This fast build checks every link of G1 to G4 before the slow PDF build. Run:
```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp npm run build:wasbas-manual -- --html-only && git status --short -- ui/wasbas-manual
```
Expected:
- `wasbas-manual: --html-only keeps the old screenshots and PDF; ...`, then `wasbas-manual: wrote ui/wasbas-manual (N files, 1639 examples)`. N is the same as after G3b, because G4 adds no chapter file. Record N.
- There are no problem lines and no `pending link` lines.
- A `<source>:<line>: <message>` error about a link means that a `[[target]]` from G1 to G4 does not resolve. Fix the source line and run the step again. If the link is in a file from G1 to G3b, report it as an erratum of that task.

- [ ] **Step 8: Coverage test**

Run:
```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/manual -run '(?i)(TestCoverage)' -count=1 -v
```
Expected:
- `--- PASS: TestCoverage` and `ok`.
- No `no handbook entry for` line.

Do not run `TestFresh` yet. With `"complete"` it fails until Step 9 has rebuilt the PDF.

- [ ] **Step 9: Generate the full handbook with the PDF**

The full build is `npm run build:wasbas-manual` with no flag. `build.mjs` accepts only `--html-only`, `--no-pdf` and `--check`, so do not add any other flag. The build does the following:
- It compiles `cmd/wasbas-dev` with `go build`, so it needs the Go cache variables.
- It starts headless Chrome only for missing screenshots and for the PDF (`scripts/wasbas-manual/chrome.mjs`).
- Chrome is the program in `CHROME_BIN` when that variable is set. Otherwise it is the first that exists of `C:/Program Files/Google/Chrome/Application/chrome.exe`, `C:/Program Files (x86)/Google/Chrome/Application/chrome.exe` and `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`.
- The PDF stage prints the book up to three times, and each print may take up to 10 minutes.

The build can therefore take more than 10 minutes. Run it in the background with a log file, then wait until the log ends with the exit line:
```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp npm run build:wasbas-manual > C:/disposable/wasbas/p6/g4-full-build.log 2>&1; echo "exit $?" >> C:/disposable/wasbas/p6/g4-full-build.log
```
Expected log, in this order:
- `wasbas-manual: screenshots: 0 rendered, <k> kept`. P6 adds no graphics example, so every image is kept. If any image is rendered, report its example.
- Two or three `wasbas-manual: pdf: print N: …` lines.
- `wasbas-manual: pdf: <n> fonts embedded (1 as Type 3): …`. The P5 book already has this one Type 3 font, so 1 is expected; more than 1 is a finding to report.
- `wasbas-manual: pdf: <pages> pages, <bytes> bytes`.
  - The P4c book had 1034 pages for 1385 examples. At that ratio, 1639 examples give roughly 1,250 to 1,300 pages.
  - Report the page count and the byte count.
  - The count must be at most 1500 (`MAX_PAGES` in `pdf.mjs`).
- `wasbas-manual: wrote ui/wasbas-manual (N files, 1639 examples)`. N is the count of Step 7 plus 1, for the PDF.
- `exit 0`.

If the build fails:
- **`chrome: no Chrome or Edge found; set CHROME_BIN to the browser executable`:** set `CHROME_BIN` to the full path of `chrome.exe` or `msedge.exe` on this machine, and run the same command again with `CHROME_BIN=<that path>` in front.
- **`pdf: <n> pages is outside 1 to 1500`:** stop and report. Do not edit `pdf.mjs`, because it is outside Part G.
- **`chrome: … did not arrive within … s` or a start timeout:** run the build once more. If it fails again, stop and report the log.
- **Leftover processes.** The build stops only its own Chrome, by its PID. If a Chrome process from this build is left over, report its PID. Never kill processes by image name.
- **Any other error:** stop and report the last 40 lines of the log. Do not commit.

- [ ] **Step 10: Freshness check and handbook tests**

Run:
```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp node scripts/wasbas-manual/build.mjs --check
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/manual -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)'
```
Expected:
- `wasbas-manual: up to date`. It must not say "except the PDF".
- `--- PASS` lines for `TestCoverage`, `TestExamples`, `TestFresh` and `TestHashPin`, then `ok  aurago/internal/wasbas/manual`.
- `TestExamples` runs all 1639 examples. If the run exceeds the tool timeout, run it in the background with a log file, as in Step 9.
- **An `output differs` failure:** stop and report the example. G4 changed no example, so it is an erratum of an earlier task.

- [ ] **Step 11: Commit**

Run:
```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected:
- The result is `partial` because of foreign dirty files.
- No code symbol comes from this task. If a `.go`, `.js` or `.bas` symbol from this task shows up, stop.

Then run:
```bash
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas): P6 docs page, spec record and 3D glossary; handbook coverage complete with the PDF" -- documentation/wasbas.md docs/superpowers/specs/2026-12-04-wasbas-design.md documentation/wasbas-manual/en/appendix/f-glossary.md documentation/wasbas-manual/manual.json $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected:
- One new commit on main with the 4 source paths and the regenerated files under `ui/wasbas-manual/`, among them `wasbas-handbook.pdf` and `build.json`.
- `git status --short -- documentation/wasbas-manual ui/wasbas-manual documentation/wasbas.md docs/superpowers/specs/2026-12-04-wasbas-design.md` prints nothing afterwards.

Never run git add, commit, stash, reset, checkout, restore or clean, and never push.

**Manual acceptance (for the user after deployment; not a plan step):**
1. Open the handbook in the IDE. Part V "3D worlds" lists chapters 41 to 44, and the Reference A–Z is Part VI.
2. Press F1 on `RenderWorld`, `AddBody` and `EmitSound`. The handbook opens at their entries.
3. Open Appendix F. The section `0–9` and the new terms are there, and their links work.
4. Open the PDF from the handbook. Part V and the new glossary terms are in it.

## Part 0 change requests (addendum, G4)

**CR-G4. Line numbers of `package.json` in P6-18.**
- *Contract.* P6-18 says that `package.json:98` becomes `:104`, `:127` becomes `:133` and `:144` becomes `:150`.
- *Evidence.* In the dry tree (`D:/dev-scratch/wasbas-p6-dry/package.json`), `"@dimforge/rapier3d-compat": "0.21.0"` is on line 106, `"esbuild": "0.28.2"` on line 135 and `"three": "0.186.1"` on line 152. The 2-line offset most likely comes from the two vendor scripts that A1 added to `package.json:75-76`.
- *Change.* G4 writes 106, 135 and 152. Step 1 re-checks the numbers with `grep -n` when the task runs, and the executor uses the numbers it prints.
- *Reason.* The spec must point at the real lines.

**CR-G5. Wording of the §16 rod test.**
- *Contract.* P6-18 changes only the path.
- *Evidence.* The old command `go test ./ui -run TestDesktopWasBasBrowser -timeout 30m` names a test that does not exist. All five `internal/server/wasbas_*_browser_test.go` files are gated by `AURAGO_RUN_BROWSER_SMOKE=1`. The P6 command is in `internal/server/wasbas_g3d_browser_test.go:35-38`.
- *Change.* Edit 4g also replaces the command with the real one and names the gate.
- *Reason.* Without this, the path would be right and the command beside it wrong.

## Self-review

**Part 0 coverage of Part G**

| Part 0 item | Where |
|---|---|
| P6-19: the part "3D worlds" (id `3d`, numeral V) with chapters 41 to 44; the reference becomes VI; a new `ref/h.md` | G1; G3a (`ref/h.md`, `manual.json`) |
| P6-19: an entry for every new builtin, class and member, WB code and `rt73` | G2a to G3b. G4 Steps 7, 8 and 10 prove it with coverage `complete`. |
| §12 G4: docs page with the P6 section and the vendor command | G4 Step 3 |
| P6-18: spec record | G4 Step 4. §6.1 is 4a and 4b, §6.3 is 4c, §6.4 and the WB6007 line are 4d, §7 is 4e, §11 is 4f, §16 is 4g, §18 is 4h, and §19 is 4i and 4j. |
| Appendix F: the terms in italics | G4 Step 5 (17 terms, plus the widened Handle entry) |
| `manual.json`: `"WasBas P6"` and `"complete"` | G4 Step 6 |
| Full build with the PDF; `TestFresh` with a fresh PDF | G4 Steps 9 and 10 |
| CR-F6 (gallery preview without assets) | the LoadMesh entry (G3a) and the Known limits of the docs page (G4 Step 3) |
| Gallery demos 28 to 30 | the Demos block of the docs page (G4 Step 3), checked against `meta.json` in Step 1 |

**Examples and coverage per task**

| Task | New examples | Modes | Missing names (coverage test) |
|---|---|---|---|
| G1 | 57 | 31 run, 12 runtime-error, 6 error, 8 no-run | — |
| G2a | 65 | — | 144 after G2a, as the coordinator reported |
| G2b | 45 | — | 144 → 82 |
| G3a | 32 | — | 82 → 40 |
| G3b | 55 | 33 run, 17 runtime-error, 1 error, 4 no-run | 40 → 0 |
| G4 | 0 | — | complete, no missing name |

- Part G adds 254 examples in total.
- P4c ended with 1385 examples, and 1385 + 254 = 1639. This is the count in the dry tree's `ui/wasbas-manual/examples.json` after G3b (1639 `"mode"` entries).
- G4 contains no `basic` fence. I counted zero.

**Errata and corrections across Part G**
- **G1 count.** The first G1 chunk claimed 64 examples. The fence count is 57 (31 run, 12 runtime-error, 6 error, 8 no-run). Since then I count the fences before I state a total.
- **G3a erratum.** Step 5 named only `manual.json`, so the coordinator added an `Edit:` line. Since G3b, every edit carries an `Edit:` line with the full repo path, and every step heading carries the full path. All 28 edits of G4 follow this rule.
- **`v.md` fix (G3b).** The title became "Val to VertexColor". The old remark that Z is the height was replaced, because in WasBas 3D, Y is the height and X and Z describe the ground.
- **CR-G3 (cosmetic, not fixed).** `{{signatures}}` shows the category `3d` in lower case. The cause is that `capitalize` in `scripts/wasbas-manual/markdown.mjs` raises only the first character, and that character is a digit. The fix is one line in `markdown.mjs`, outside Part G's paths. It would also change the source hash, because `scripts/wasbas-manual` is hashed, and so force another PDF build. I propose it for the next handbook task.
- **Vendor script path.** The coordinator's note named `scripts/wasbas/build-vendor.mjs`. The real script is `scripts/build-wasbas-vendor.mjs` (confirmed by Glob and `scripts/test-wasbas.mjs:350`). Step 3 uses the real name.

**Glossary decisions**
- `Body (physics)` sits next to the existing loop `Body`.
- `3D world` opens a new section `0–9`. Its automatic anchor is `glossary--0-9`.
- `Collider` is added because chapter 43 puts it in italics (line 37), although my chunk-1 list missed it.
- `Handle` now covers sounds, entities and textures.
- Every new link target exists in the dry tree's `index.json` or is a chapter id: `cls-entity`, `cls-material`, `ref-rotateentity`, `ref-worldbloom`, `ref-camerafov`, `ref-camerapick`, `ref-collisioncount`, `ref-createemitter`, `ref-createpoints`, `ref-emitsound`, `ref-soundlistener`, `ref-loadtexture`, `ref-turnentity`, `ref-renderworld`, `ref-physicsstep`, `ref-addbody` and `ref-createcube`.

**Facts checked in the dry tree for Step 3 and Step 4**
- Registry rows 93 to 193, `host/registry.go:132`, `:217`, `:235`.
- `R.ON_DEMAND` and `R.scriptsFor`, `core.js:392-414`, `:474-493`, `:739-743`.
- Node `g3dModel` and `assets`, `node-host.mjs:117-158`.
- The drop stage, `test-wasbas.mjs:275-313`.
- The vendor check runs first, `test-wasbas.mjs:350`.
- The vendor pins and caps, `build-wasbas-vendor.mjs:1-40`.
- The render path, `gfx3d-render.js:6-8`, `:154`, `:178`, `:375`.
- The device hooks, `gfx-webgl.js:19-20`.
- The HRTF panner, `audio.js:6`.
- The 73 details, `gfx3d.js:17` and `gfx3d-assets.js:102-108`.
- Asset caps and the name pattern, `examples.go:69-75`.
- The asset script modes, `make-g3d-assets.mjs:5`.
- The upload route, `wasbas-project.js:288-293`.
- The exit test, `wasbas_g3d_browser_test.go:22-38`.
- The light kinds, `host/g3d.go:26`.
- The skinned-copy limit, `42-3d-look.md:56` and `ref/c.md:1641`.
- Chrome lookup, `chrome.mjs:19-47`.
- The page cap, `pdf.mjs:19`.
- The freshness rules, `build.mjs:249-271` and `fresh_test.go:39-91`.

**Placeholder scan.** No TBD or TODO. Two steps are conditional:
- Step 1 checks the line numbers of `package.json` (CR-G4).
- Step 1 checks the demo lines against `meta.json`, because the demo polish may have changed them.

**Risks in G4**
- **PDF size.** Expect about 1,250 to 1,300 pages; the cap is 1500. Step 9 stops if the cap is exceeded.
- **Build time.** The build can run longer than the tool timeout, so Step 9 runs it in the background with a log file.
- **Chrome lookup.** Chrome is found through `CHROME_BIN` or the standard paths. No new flag exists or is needed.
- **Late link failures.** A link from G1 to G3b that never resolved fails only now. Step 7 finds it before the slow build.

<!-- END OF PART G -->
