# WasBas P6 — Part D: Physics bridge and positional voices

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the real runtime simulate `wb_phys` with Rapier, and give `EmitSound` HRTF positional voices (Part 0 §8). The part delivers:
- **D1:** the body of `createSim` in `physics.js`. It holds one Rapier `World` per run, makes colliders from the entity geometry, runs a fixed 1/60 s step and copies the poses back. It reports contact starts with a meaningful `CollisionSpeed`, and it frees Rapier objects on RemoveBody, FreeEntity, ClearWorld and the next run. D1 also adds the drop program `scripts/wasbas/testdata/g3d-drop.bas` and the drop stage in `scripts/test-wasbas.mjs`.
- **D2:** `audio.js` voices through a `PannerNode` (HRTF) tied to their entity, plus `dev.place`, `dev.stopEntity` and `host.snd.spatial`, with one fake-audio check in `scripts/wasbas/test-g3d-unit.mjs`.

**Architecture:**
- **Simulation object.** `createSim(host, p)` returns the sim of contract B.6 (`add`, `remove`, `material`, `damping`, `impulse`, `velocity`, `readVelocity`, `sleeping`, `step`, `gravity`, `moved`), plus `dispose` (CR-D2). Each body record gains private fields: `rb`, `col`, `rec`, `rested`, and the pre-step velocity `pvx/pvy/pvz/pstamp`. B2 sets `handle` to `null`; `add` sets it to `rb.handle`.
- **Colliders** (§8.1). `bodyGeometry` collects the vertices of the entity's own meshes in the body frame, times the entity scale. It calls `g.flush()` first, as contract B.2 asks. A primitive or built mesh is its own object. A model is its tree without the entities a program parented below it.
  - box, sphere, capsule, cylinder and cone use the bounding box, offset to its centre. A half extent never goes below 5 mm, so `CreatePlane` becomes a slab. A capsule whose Y half extent is not above its radius becomes a ball.
  - hull uses the vertices; mesh uses the triangles.
  - Empty geometry, or a hull or mesh that Rapier rejects, raises 5 (row 177, real-only).
- **Step.** `step(dt)` does the following in order:
  1. adds `dt` to the accumulator and sets the kinematic targets from the entities;
  2. while the accumulator holds at least 1/60 s (1e-9 tolerance) and fewer than 5 steps ran: stores the linear velocity of every awake body and every kinematic body, runs `world.step(queue)`, then drains the events;
  3. drops a remaining backlog of 1/60 s or more (CR-D5);
  4. copies the pose of each dynamic body to its entity while the entity is top-level. A body that stays asleep is written only once.
- **Contacts.** `p.collisions` holds at most 64 contact starts, in Rapier's drain order. The speed is `|v_a − v_b|` from the velocities before the step that reported the contact (CR-D1). A fixed body, or one that was asleep, counts as at rest.
- **Lifetime.** One live simulation exists per page or Node process. `createSim` disposes the previous run's world (`World.free`, `EventQueue.free`). RemoveBody, FreeEntity and ClearWorld remove the body with its collider. A disposed sim ignores every call (CR-D2).
- **Determinism.** Nothing reads a clock. Bodies live in insertion-ordered Sets and Maps, which are used only for lookup and for independent per-body work. Events keep Rapier's order. Each run gets a fresh `World`. The drop stage proves it with two runs in one process.
- **Voices** (D2):
  - `dev.play(buffer, volume, pan, pitch, owner, spatial)` routes a spatial voice through gain → `PannerNode` (HRTF, inverse, refDistance 3, rolloffFactor 1, maxDistance 200) → master. It sets `loop` and starts at `spatial.position` (CR-D3). The voice remembers its entity.
  - `dev.place(posOf, pose)` moves the voices; a voice whose entity was freed keeps its last position. It also sets the listener: position, forward = the pose's −Z axis, up = its +Y axis. It uses AudioParams where they exist, else `setPosition`/`setOrientation`.
  - `dev.stopEntity(h)` stops h's looping voices.
  - The 32-voice cap and `stopOwner` (StopSound, FreeSound) cover every voice.
  - `host.snd.spatial(posOf, pose)` calls `dev.place`; `gfx3d.js` already calls it in every RenderWorld.
- **Rapier calls** (`@dimforge/rapier3d-compat` 0.21.0, `node_modules/@dimforge/rapier3d-compat/dist/…`; each is also cited inline in the code):

| Need | Call and declaration |
|---|---|
| World | `new World(gravity)` pipeline/world.d.ts:44; `gravity` :20; `timestep =` :106; `step(eventQueue)` :75; `free()` :43 |
| Bodies in the world | `createRigidBody` world.d.ts:175; `createCollider(desc, parent)` :230; `removeRigidBody` :336 (also removes colliders, wakes touching bodies); `forEachActiveRigidBody` :386 |
| Events | `new EventQueue(true)` pipeline/event_queue.d.ts:75; `drainCollisionEvents(f(h1, h2, started))` :89; `free()` :79; `ActiveEvents.COLLISION_EVENTS` :13 |
| Body descs | `RigidBodyDesc.dynamic()` dynamics/rigid_body.d.ts:622; `kinematicPositionBased()` :626; `fixed()` :634; desc `setTranslation(x, y, z)` :689; `setRotation` :695; `setLinearDamping` :792; `setAngularDamping` :801 |
| Body state | `handle` rigid_body.d.ts:52; `translation(target)` :193; `rotation(target)` :200; `setTranslation(v, wake)` :230; `setLinvel(v, wake)` :237; `setRotation(q, wake)` :261; `setNextKinematicTranslation` :280; `setNextKinematicRotation` :292; `linvel(target)` :299; `wakeUp()` :401; `isSleeping()` :438; `setLinearDamping` :468; `setAngularDamping` :515; `applyImpulse(v, wake)` :541 |
| Collider descs | `ColliderDesc.ball` geometry/collider.d.ts:700; `capsule(halfHeight, r)` :707; `trimesh(Float32Array, Uint32Array)` :760; `cuboid` :768; `cylinder(halfHeight, r)` :794; `cone(halfHeight, r)` :809; `convexHull(Float32Array)` :824; desc `setTranslation` :875; `setMass` :924; `setRestitution` :946; `setFriction` :954; `setActiveEvents` :1003 |
| Collider | `handle` collider.d.ts:117; `setRestitution` :205; `setFriction` :213 |

- **Checked in `dist/rapier.mjs` and `dist/rapier_wasm3d.js`:**
  - `RigidBodyDesc.setRotation` copies its argument.
  - `linvel`/`translation`/`rotation` fill the given target.
  - When Rust rejects a hull or a trimesh, `createCollider` receives an `undefined` shape. `_assertClass(shape, RawShape)` (rapier_wasm3d.js:1349, :9545) then throws a JS `Error` inside the `try`/`finally` that restores the wasm stack pointer, before any wasm call. So catching it, removing the body and raising 5 is safe.

**Tech Stack:**
- Classic-script runtime (`ui/js/wasbas/runtime/*.js`) on the vendor globals `WasBasThree` (three 0.186.1) and `WasBasRapier` (`@dimforge/rapier3d-compat` 0.21.0).
- Web Audio `PannerNode` and `AudioListener`.
- Node ≥ 22 ES modules under `scripts/`.
- The `wasbas-dev` CLI for the drop build.

**Tasks and batches:** D1 and D2 are both batch 7 ★ and need batch 6. They share no file. Run D1 first, by convention.

**Files:**
- Modify `ui/js/wasbas/runtime/physics.js`: the Rapier bridge in `createSim`, plus its helpers and header (D1).
- Create `scripts/wasbas/testdata/g3d-drop.bas`: the drop program of §8.1 (D1).
- Modify `scripts/test-wasbas.mjs`: `runDropStage`, called from `runAll` (D1).
- Modify `ui/js/wasbas/runtime/audio.js`: HRTF voices, `place`, `stopEntity`, `host.snd.spatial` and the EmitSound start position (D2).
- Modify `scripts/wasbas/test-g3d-unit.mjs`: the fake-audio check of §13 D2 (D2).

---

## Part 0 change requests

**CR-D1: `CollisionSpeed` is read before the step.**
- *Change:* In §8.1 step 5, replace "`CollisionSpeed` is `|v_a − v_b|` after the step." with "`CollisionSpeed` is `|v_a − v_b|` of the two bodies' linear velocities just before the `world.step` that reported the contact start. A fixed body, or a body that was asleep before that step, counts as at rest."
- *Evidence:*
  - `pipeline/world.d.ts:67-75` documents `step` only as "Advance the simulation by one time step". Nothing says whether the contact a step reports was already solved in that same step. If it was, the bodies leave the step with the contact resolved. With the default restitution 0 (contract B.6, `bounce: 0`), `|v_a − v_b|` after the step is then about 0 for every impact.
  - The velocities before the step are the approach speed in either order.
  - `forEachActiveRigidBody` (`world.d.ts:386`) and `linvel` (`rigid_body.d.ts:299`) read them for the awake bodies only, so a sleeping pile costs nothing.
- *Reason:* F3 `cascade` sets the impact volume from `CollisionSpeed` (§10, at most 12 sounds per frame). The drop stage checks that the fastest impact is at least 2 m/s (CR-D4).

**CR-D2: World lifetime and `sim.dispose()`.**
- *Change:* add to §8.1 after "One `World` per run":
  - `physics.js` keeps one live simulation per page or Node process. Creating the simulation of a run first frees the previous run's world (`World.free`, `EventQueue.free`).
  - `host.phys.sim.dispose()` frees it at once. A disposed simulation ignores every call.
  - RemoveBody, and FreeEntity and ClearWorld (through `entityFreed`), remove the body together with its collider (`removeRigidBody`).
  - Contract B.6's sim methods gain `dispose()`.
- *Evidence:*
  - No run-end hook exists for host modules. `runModule`'s `finish` (`scripts/wasbas/node-host.mjs:161-182`) and the runner's `finish`/`drop` (`ui/js/wasbas/runtime/runner.js:300-369`) call none, and Part D owns neither file (§3).
  - `world.d.ts:37-43` and `event_queue.d.ts:62-63, 77-79` require a manual `free()`.
  - A page runs one program at a time (runner session), and so does `scripts/test-wasbas.mjs` (sequential awaits).
- *Reason:* At most one world exists, so runs never pile up worlds. Optional, and this plan does not depend on it: to free the world exactly at run end, C2's run-end site can add `if (r.host && r.host.phys && r.host.phys.sim) r.host.phys.sim.dispose();` next to `R.g3dRender.dispose`.

**CR-D3: EmitSound passes the start position.**
- *Change:* in contract B.7, "EmitSound calls `dev.play(buffer, volume, 0, pitch, sound, {entity, loop})`" becomes `{entity, loop, position}`. `position` is the entity's world position `[x, y, z]` at EmitSound, read with `host.g3d.worldOf`.
- *Evidence:* A new `PannerNode` sits at (0, 0, 0). `host.snd.spatial` runs only in RenderWorld (B1b `render_world`).
- *Reason:* Without the start position, an impact click emitted after a frame's RenderWorld would play its first ~16 ms from the origin.

**CR-D4: Drop program and stage details.**
- *Change:* in the §8.1 drop stage:
  - "settled" means the program ends after 10 frames in a row in which every box sleeps or moves slower than 0.05 m/s;
  - the program also prints `contacts N`, `floor hits N` and `fastest N` (mm/s);
  - besides `settled` and identical stdout and command logs, the stage requires `floor hits` ≥ 20 and `fastest` ≥ 2000.
- *Evidence:* B2's stub `createSim` returns `null` (b-partial Step 6). Velocities then read 0 and no contacts happen, so a stage that checks only `settled` passes without any physics: the program would print `settled 10`.
- *Reason:* The stage must fail before D1 (test first). It must also catch a world that never moves, or a `CollisionSpeed` of 0.

**CR-D5: Step backlog.**
- *Change:* add to §8.1 step 3: "an accumulator that still holds 1/60 s after 5 steps is reset to 0; a remainder below 1/60 s (1e-9 s tolerance) carries over."
- *Evidence:* §8.1 does not say what happens to the leftover. Without a reset, one long `PhysicsStep` (for example `dt` 1 s) makes the following calls run 5 steps each until the backlog is gone.
- *Reason:* No catch-up spiral. The result is deterministic either way.

**Coordinator note (anchors and bases):**
- **`scripts/test-wasbas.mjs`:** D1 inserts `runDropStage` before `async function runAll(tmp, failures) {` (together with its `const exe` line), and adds the call after `  const demo = await runDemos(exe, tmp, failures);`.
  - Both anchors exist after A4. Neither is in `BUDGET_FILES`.
  - C2–C4 change only `BUDGET_FILES` in this file (§3 order, §13 C rows).
- **`scripts/wasbas/test-g3d-unit.mjs`:** D2 inserts above the A anchor `// Later tasks add their checks above this line (P6 Part A contract).`. C3 and C4 also insert above it, so the line stays unique.
- **Old-text bases:**
  - `physics.js`: B2's File block (b-partial, Step 6).
  - `audio.js`: the post-B2 file, dry worktree `D:/dev-scratch/wasbas-p6-dry/ui/js/wasbas/runtime/audio.js`, lines 2-5, 128-137, 183-186 and 204-231.
- **D2 loading:** the D2 check loads `gfx3d-scene.js` and `gfx3d.js` itself, unless C3/C4 already did (keys in `R.loadedScripts`).

---

### Task D1: Rapier bridge and the drop stage

**Files:**
- Create: `scripts/wasbas/testdata/g3d-drop.bas`
- Modify: `scripts/test-wasbas.mjs`
- Modify: `ui/js/wasbas/runtime/physics.js`
- Test: `scripts/test-wasbas.mjs` (the drop stage)

**Minimal tests** (§13 D1): the drop stage only. It runs the program twice in the real Node runtime and checks four things: `settled`, the floor hits, the fastest impact (CR-D4), and identical stdout and command logs.

**Breaks and fixes:** none.
- The conformance cases and the demos run in the model mode: `runModule`'s `g3dModel` defaults to true (`node-host.mjs:129`), and there `sim()` returns `null`.
- No existing case or demo imports `wb_phys` in the real mode.

- [ ] **Step 1: Impact check for the edited symbols**

Run each call on its own.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "createSim" --direction upstream --repo .
```
Expected: `createSim` is in `ui/js/wasbas/runtime/physics.js` (B2), and its only caller is `sim()` inside `installPhysics`. The file is young, so UNKNOWN or no match is likely. On HIGH or CRITICAL, stop and report. Otherwise confirm with:

```bash
git grep -n "createSim" -- ui/js/wasbas scripts
```
Expected: the definition and `if (!p.sim) p.sim = createSim(host, p);` in `physics.js`, nothing else.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "runAll" --direction upstream --repo .
```
Expected: the name `runAll` is ambiguous: `ui/js/desktop/apps/kaggle-notebook.js` and `ui/js/desktop/apps/startrader/view2d-sky.js` have their own. Judge only the one in `scripts/test-wasbas.mjs`, whose only caller is `main` in the same file (LOW or UNKNOWN). On HIGH or CRITICAL for it, stop and report. On UNKNOWN, confirm with:

```bash
git grep -n "runAll(" -- scripts/test-wasbas.mjs
```
Expected: the definition and `summary = await runAll(tmp, failures);` in `main`.

- [ ] **Step 2: Write the failing test (the drop program and the drop stage)**

File: `scripts/wasbas/testdata/g3d-drop.bas`
```basic
' Physics drop test for the real runtime (P6 Part 0 section 8.1, exit 3).
' Twenty unit boxes, turned differently and hung at three heights, fall onto
' a static floor. Each frame steps the Rapier world by 1/60 s. The program
' counts the contact starts, the contacts with the floor and the fastest
' impact. It stops once every box has slept or moved slower than REST_SPEED
' for QUIET_FRAMES frames in a row, then prints those numbers and every box
' position in millimetres. scripts/test-wasbas.mjs runs it twice in one Node
' process and compares both runs.

Const BOX_COUNT = 20
Const MAX_FRAMES = 590
Const REST_SPEED = 0.05
Const QUIET_FRAMES = 10
Const SPACING = 2

Dim boxes(BOX_COUNT - 1) As Integer
Dim floorBox, i, c, frameNo, quiet, contacts, floorHits As Integer
Dim settledAt As Integer = -1
Dim fastest As Double

' AtRest reports whether every box sleeps or moves slower than REST_SPEED.
Function AtRest() As Boolean
    Dim k As Integer
    Dim vx, vy, vz As Double
    For k = 0 To BOX_COUNT - 1
        If Not BodySleeping(boxes(k)) Then
            vx = VelocityX(boxes(k))
            vy = VelocityY(boxes(k))
            vz = VelocityZ(boxes(k))
            If Sqr(vx * vx + vy * vy + vz * vz) >= REST_SPEED Then Return False
        End If
    Next
    Return True
End Function

' The floor: a 30 x 1 x 30 m slab whose top face lies at y = 0.
floorBox = CreateCube()
ScaleEntity floorBox, 30, 1, 30
PositionEntity floorBox, 0, -0.5, 0
AddBody floorBox, "static", "box"

' A 5 x 4 grid of boxes, 2 m apart and 2 to 4 m up. Neighbours differ in
' height, so no two boxes touch before they land.
For i = 0 To BOX_COUNT - 1
    boxes(i) = CreateCube()
    PositionEntity boxes(i), (i Mod 5) * SPACING - 4, 2 + (i Mod 3), (i \ 5) * SPACING - 3
    RotateEntity boxes(i), (i * 17) Mod 40, (i * 29) Mod 90, (i * 11) Mod 30
    AddBody boxes(i), "dynamic", "box", 1
    BodyMaterial boxes(i), 0.6, 0.1
    BodyDamping boxes(i), 0.05, 0.05
Next

For frameNo = 1 To MAX_FRAMES
    PhysicsStep 1 / 60
    For c = 0 To CollisionCount() - 1
        contacts += 1
        If CollisionSpeed(c) > fastest Then fastest = CollisionSpeed(c)
        If CollisionA(c) = floorBox Or CollisionB(c) = floorBox Then floorHits += 1
    Next
    If AtRest() Then
        quiet += 1
    Else
        quiet = 0
    End If
    If quiet >= QUIET_FRAMES Then
        settledAt = frameNo
        Exit For
    End If
    Flip
Next

Print "contacts " & contacts
Print "floor hits " & floorHits
Print "fastest " & CLng(fastest * 1000)
If settledAt > 0 Then
    Print "settled " & settledAt
Else
    Print "not settled"
End If
For i = 0 To BOX_COUNT - 1
    Print "box " & i & " " & CLng(EntityX(boxes(i)) * 1000) & " " & CLng(EntityY(boxes(i)) * 1000) & " " & CLng(EntityZ(boxes(i)) * 1000)
Next
```

Edit: `scripts/test-wasbas.mjs`
Old:
```js
async function runAll(tmp, failures) {
  const exe = path.join(tmp, process.platform === 'win32' ? 'wasbas-dev.exe' : 'wasbas-dev');
```
New:
```js
// The physics drop stage (P6 Part 0 §8.1, exit 3; change request D4). DROP_PROGRAM drops DROP_BOXES boxes on a static
// floor in the real Node runtime (three and Rapier) and steps 1/60 s per frame. It runs twice in this process. Both
// runs must settle, the floor must see at least one contact start per box, the fastest impact must reach
// DROP_MIN_IMPACT mm/s (so a world that never moves fails), and stdout and the command logs must be identical.
const DROP_PROGRAM = path.join('scripts', 'wasbas', 'testdata', 'g3d-drop.bas');
const DROP_FRAMES = 600;
const DROP_BOXES = 20;
const DROP_MIN_IMPACT = 2000;

async function runDropStage(exe, tmp, failures) {
  const wasmFile = path.join(tmp, 'g3d-drop.wasm');
  const built = runTool(exe, ['build', '--profile', 'ide', '-o', wasmFile, DROP_PROGRAM]);
  if (built.status !== 0) {
    failures.push(`physics drop: wasbas-dev build exited ${built.status}:\n${built.stderr}`);
    return;
  }
  const module = await WebAssembly.compile(readFileSync(wasmFile));
  const runs = [];
  for (let i = 0; i < 2; i++) runs.push(await runModule(module, { g3dModel: false, recordCommands: true, maxFrames: DROP_FRAMES }));
  const [first, second] = runs;
  const problems = [];
  runs.forEach((r, i) => {
    if (r.stop !== 'done' || r.detail || r.error) problems.push(`run ${i + 1}: stop ${r.stop}, error ${errorText(r.error)}${r.detail ? ': ' + r.detail : ''}`);
  });
  const settled = first.stdout.match(/^settled (\d+)$/m);
  const floorHits = Number((first.stdout.match(/^floor hits (\d+)$/m) || [])[1]);
  const fastest = Number((first.stdout.match(/^fastest (\d+)$/m) || [])[1]);
  if (!settled) problems.push('the boxes never settled:\n' + first.stdout);
  if (!(floorHits >= DROP_BOXES)) problems.push(`floor hits: want at least ${DROP_BOXES}, got ${floorHits}`);
  if (!(fastest >= DROP_MIN_IMPACT)) problems.push(`fastest impact: want at least ${DROP_MIN_IMPACT} mm/s, got ${fastest}`);
  if (second.stdout !== first.stdout) problems.push('stdout differs between the two runs:\n' + lineDiff(first.stdout, second.stdout));
  const log = (r) => ({ frames: r.frames, counts: r.commands.counts, last: r.commands.last });
  if (!sameJSON(log(first), log(second))) problems.push('command log differs between the two runs:\n' + logDiff(log(first), log(second)));
  if (problems.length > 0) {
    failures.push(`physics drop (${DROP_PROGRAM}):\n  ${problems.join('\n  ')}`);
    return;
  }
  console.log(`wasbas: physics drop settled at frame ${settled[1]}, both runs identical`);
}

async function runAll(tmp, failures) {
  const exe = path.join(tmp, process.platform === 'win32' ? 'wasbas-dev.exe' : 'wasbas-dev');
```

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  const demo = await runDemos(exe, tmp, failures);
```
New:
```js
  const demo = await runDemos(exe, tmp, failures);
  await runDropStage(exe, tmp, failures);
```

- [ ] **Step 3: Run it and watch it fail**

```bash
npm run test:wasbas
```
Expected: the suite exits 1, and the only failure is the drop stage. The path prints with the platform's separators:
```
FAIL physics drop (scripts/wasbas/testdata/g3d-drop.bas):
  floor hits: want at least 20, got 0
  fastest impact: want at least 2000 mm/s, got 0
```
B2's stub never simulates: the boxes hang in the air, the program prints `settled 10`, and both runs are identical.
- If the build of `g3d-drop.bas` fails instead, the program does not compile in the batch-6 state. Fix the program and report the diagnostic.
- Any other failure existed before this task. Stop and report it.

- [ ] **Step 4: Implement the Rapier bridge in `physics.js`**

Edit: `ui/js/wasbas/runtime/physics.js`
Old:
```js
// (host.g3dModel, Part 0 §6.3) stores velocities and never simulates. Part D1 replaces the body of createSim with the
// Rapier world of Part 0 §8.1; until then the real mode records the bodies as the model does.
```
New:
```js
// (host.g3dModel, Part 0 §6.3) stores velocities and never simulates. The real mode runs the Rapier world of Part 0
// §8.1 (createSim, globalThis.WasBasRapier): colliders from the entity geometry, a fixed 1/60 s step, the dynamic
// poses copied to their entities and the contact starts of the last PhysicsStep.
```

Edit: `ui/js/wasbas/runtime/physics.js`
Old:
```js
  // createSim returns the simulation of host.phys p (contract B.6), or null for none. D1 replaces this body.
  function createSim(host, p) {
    return null;
  }
```
New:
```js
  // Rapier bridge (Part 0 §8.1, Part D1). The comments cite node_modules/@dimforge/rapier3d-compat 0.21.0:
  // dist/pipeline/world.d.ts, dist/pipeline/event_queue.d.ts, dist/dynamics/rigid_body.d.ts and
  // dist/geometry/collider.d.ts. STEP is the fixed step; a PhysicsStep runs at most STEPS_MAX of them and drops a
  // larger backlog (change request D5). MIN_HALF keeps a flat entity such as CreatePlane a 1 cm slab.
  const STEP = 1 / 60;
  const STEP_EPS = 1e-9;
  const STEPS_MAX = 5;
  const COLLISIONS_MAX = 64;
  const MIN_HALF = 0.005;

  // live is the simulation of the current run. A page or a Node process runs one program at a time, so a new
  // simulation first frees the world of the previous run (change request D2).
  let live = null;

  // shapeMeshes lists the meshes whose geometry makes rec's collider. A primitive or a built mesh is its own object;
  // a loaded model is its node tree without the entities a program parented below it (its FindChild nodes stay).
  function shapeMeshes(g, rec) {
    if (rec.kind !== 'model') return rec.obj.isMesh ? [rec.obj] : [];
    const out = [];
    const walk = function (o) {
      const h = g.handleOf.get(o);
      const other = o !== rec.obj && h !== undefined ? g.entities.get(h) : undefined;
      if (other && other.kind !== 'child') return;
      if (o.isMesh) out.push(o);
      for (const c of o.children) walk(c);
    };
    walk(rec.obj);
    return out;
  }

  // bodyGeometry returns rec's vertices in its body's frame as {pos: [x, y, z, ...], idx: [i, j, k, ...]}, or null
  // without any: each mesh's vertices through the local matrices below the entity, times the entity's scale. A body
  // belongs to a top-level entity (add_body), so that scale is its world scale (Part 0 §8.1). g.flush() first
  // rebuilds a dirty built mesh (contract B.2).
  function bodyGeometry(g, rec) {
    const THREE = g.three;
    const root = rec.obj;
    g.flush();
    root.updateWorldMatrix(false, true);
    const m = new THREE.Matrix4();
    const v = new THREE.Vector3();
    const s = root.scale;
    const pos = [];
    const idx = [];
    for (const mesh of shapeMeshes(g, rec)) {
      const attr = mesh.geometry ? mesh.geometry.getAttribute('position') : undefined;
      if (!attr || attr.count === 0) continue;
      m.identity();
      for (let o = mesh; o !== root; o = o.parent) m.premultiply(o.matrix);
      const base = pos.length / 3;
      for (let i = 0; i < attr.count; i++) {
        v.fromBufferAttribute(attr, i).applyMatrix4(m);
        pos.push(v.x * s.x, v.y * s.y, v.z * s.z);
      }
      const index = mesh.geometry.index;
      const n = index ? index.count : attr.count;
      for (let k = 0; k < n; k++) idx.push(base + (index ? index.getX(k) : k));
    }
    return pos.length > 0 ? { pos: pos, idx: idx } : null;
  }

  // colliderDesc returns the ColliderDesc of shape for geo (Part 0 §8.1), or null when geo cannot make one. The
  // primitive shapes use the bounding box and sit at its centre; a capsule whose Y half extent is not above its radius
  // becomes a ball of that radius.
  function colliderDesc(RAPIER, shape, geo) {
    const p = geo.pos;
    if (shape === 'hull') return p.length >= 12 ? RAPIER.ColliderDesc.convexHull(new Float32Array(p)) : null; // collider.d.ts:824
    if (shape === 'mesh') {
      const n = geo.idx.length - (geo.idx.length % 3);
      return n >= 3 ? RAPIER.ColliderDesc.trimesh(new Float32Array(p), Uint32Array.from(geo.idx.slice(0, n))) : null; // collider.d.ts:760
    }
    let x0 = Infinity;
    let y0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    let z1 = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      x0 = Math.min(x0, p[i]);
      x1 = Math.max(x1, p[i]);
      y0 = Math.min(y0, p[i + 1]);
      y1 = Math.max(y1, p[i + 1]);
      z0 = Math.min(z0, p[i + 2]);
      z1 = Math.max(z1, p[i + 2]);
    }
    if (!Number.isFinite(x0 + x1 + y0 + y1 + z0 + z1)) return null;
    const hx = Math.max((x1 - x0) / 2, MIN_HALF);
    const hy = Math.max((y1 - y0) / 2, MIN_HALF);
    const hz = Math.max((z1 - z0) / 2, MIN_HALF);
    const r = Math.max(hx, hz);
    let desc;
    if (shape === 'box') desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz); // collider.d.ts:768
    else if (shape === 'sphere') desc = RAPIER.ColliderDesc.ball(Math.max(hx, hy, hz)); // collider.d.ts:700
    else if (shape === 'capsule') desc = hy > r ? RAPIER.ColliderDesc.capsule(hy - r, r) : RAPIER.ColliderDesc.ball(r); // collider.d.ts:707
    else if (shape === 'cylinder') desc = RAPIER.ColliderDesc.cylinder(hy, r); // collider.d.ts:794
    else desc = RAPIER.ColliderDesc.cone(hy, r); // collider.d.ts:809
    return desc.setTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); // collider.d.ts:875
  }

  // createSim returns the Rapier simulation of host.phys p (contract B.6, Part 0 §8.1): one World per run with p's
  // gravity, a rigid body and one collider per AddBody, a fixed 1/60 s step, the dynamic poses copied to their
  // entities and the contact starts of the last PhysicsStep in p.collisions. installPhysics never calls it in the
  // model mode.
  function createSim(host, p) {
    const RAPIER = globalThis.WasBasRapier;
    if (!RAPIER || typeof RAPIER.World !== 'function') throw new Error('wasbas: WasBasRapier is not loaded');
    if (live) live.dispose();
    const pg = p.gravity;
    const start = Number.isFinite(pg.x + pg.y + pg.z) ? { x: pg.x, y: pg.y, z: pg.z } : { x: 0, y: -9.81, z: 0 };
    const world = new RAPIER.World(start); // world.d.ts:44
    world.timestep = STEP; // world.d.ts:106
    const queue = new RAPIER.EventQueue(true); // event_queue.d.ts:75
    const byCollider = new Map(); // collider handle (collider.d.ts:117) -> body
    const byRigid = new Map(); // rigid-body handle (rigid_body.d.ts:52) -> body
    const dynamic = new Set();
    const kinematic = new Set();
    const tv = { x: 0, y: 0, z: 0 };
    const tq = { x: 0, y: 0, z: 0, w: 1 };
    let acc = 0;
    let stamp = 0;
    let dead = false;

    // pose reads obj's world position and orientation into tv and tq: a top-level entity's own fields, else its
    // decomposed world matrix (g.pose). It returns false when a value is not finite.
    function pose(obj) {
      const g = host.g3d;
      if (obj.parent === g.scene) {
        tv.x = obj.position.x;
        tv.y = obj.position.y;
        tv.z = obj.position.z;
        tq.x = obj.quaternion.x;
        tq.y = obj.quaternion.y;
        tq.z = obj.quaternion.z;
        tq.w = obj.quaternion.w;
      } else {
        const w = g.pose(obj);
        tv.x = w.position[0];
        tv.y = w.position[1];
        tv.z = w.position[2];
        tq.x = w.quaternion[0];
        tq.y = w.quaternion[1];
        tq.z = w.quaternion[2];
        tq.w = w.quaternion[3];
      }
      return Number.isFinite(tv.x + tv.y + tv.z + tq.x + tq.y + tq.z + tq.w);
    }

    // keep stores b's linear velocity before the coming world step, for CollisionSpeed (change request D1).
    function keep(b) {
      const v = b.rb.linvel(tv); // rigid_body.d.ts:299
      b.pvx = v.x;
      b.pvy = v.y;
      b.pvz = v.z;
      b.pstamp = stamp;
    }

    function keepActive(rb) {
      const b = byRigid.get(rb.handle);
      if (b) keep(b);
    }

    // closing is |v_a - v_b| before the step that reported the contact; a body not kept for that step (fixed, or
    // asleep before it) was at rest.
    function closing(a, b) {
      const dx = (a.pstamp === stamp ? a.pvx : 0) - (b.pstamp === stamp ? b.pvx : 0);
      const dy = (a.pstamp === stamp ? a.pvy : 0) - (b.pstamp === stamp ? b.pvy : 0);
      const dz = (a.pstamp === stamp ? a.pvz : 0) - (b.pstamp === stamp ? b.pvz : 0);
      return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    // onCollision keeps the first COLLISIONS_MAX contact starts in Rapier's drain order; contact stops are dropped.
    function onCollision(h1, h2, started) {
      if (!started || p.collisions.length >= COLLISIONS_MAX) return;
      const a = byCollider.get(h1);
      const b = byCollider.get(h2);
      if (a && b) p.collisions.push({ a: a.h, b: b.h, speed: closing(a, b) });
    }

    // copyPose writes a dynamic body's pose to its entity while the entity is top-level; a body that stays asleep is
    // written once.
    function copyPose(b) {
      const obj = b.rec.obj;
      if (obj.parent !== host.g3d.scene) return;
      const asleep = b.rb.isSleeping(); // rigid_body.d.ts:438
      if (asleep && b.rested) return;
      b.rested = asleep;
      const t = b.rb.translation(tv); // rigid_body.d.ts:193
      obj.position.set(t.x, t.y, t.z);
      const q = b.rb.rotation(tq); // rigid_body.d.ts:200
      obj.quaternion.set(q.x, q.y, q.z, q.w);
    }

    const sim = {
      // add makes b's rigid body and collider from rec at its current pose. An entity without usable geometry raises
      // 5 (Part 0 §5.2 row 177, real-only).
      add: function (rec, b, stmt) {
        if (dead) return;
        const geo = bodyGeometry(host.g3d, rec);
        const desc = geo ? colliderDesc(RAPIER, b.shape, geo) : null;
        if (!desc) fail(5, stmt);
        desc.setFriction(b.friction).setRestitution(b.bounce); // collider.d.ts:954, :946
        desc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS); // collider.d.ts:1003, event_queue.d.ts:13
        if (b.kind === 'dynamic') desc.setMass(b.mass); // collider.d.ts:924
        let bodyDesc;
        if (b.kind === 'dynamic') bodyDesc = RAPIER.RigidBodyDesc.dynamic(); // rigid_body.d.ts:622
        else if (b.kind === 'kinematic') bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased(); // rigid_body.d.ts:626
        else bodyDesc = RAPIER.RigidBodyDesc.fixed(); // rigid_body.d.ts:634
        if (pose(rec.obj)) bodyDesc.setTranslation(tv.x, tv.y, tv.z).setRotation(tq); // rigid_body.d.ts:689, :695
        bodyDesc.setLinearDamping(b.linear).setAngularDamping(b.angular); // rigid_body.d.ts:792, :801
        const rb = world.createRigidBody(bodyDesc); // world.d.ts:175
        let col;
        try {
          col = world.createCollider(desc, rb); // world.d.ts:230
        } catch (err) {
          // A hull or triangle mesh that Rapier rejects has no shape; rapier.mjs throws before entering the wasm.
          world.removeRigidBody(rb); // world.d.ts:336
          if (b.shape === 'hull' || b.shape === 'mesh') fail(5, stmt);
          throw err;
        }
        b.rb = rb;
        b.col = col;
        b.handle = rb.handle;
        b.rec = rec;
        b.rested = false;
        b.pvx = 0;
        b.pvy = 0;
        b.pvz = 0;
        b.pstamp = -1;
        byRigid.set(rb.handle, b);
        byCollider.set(col.handle, b);
        if (b.kind === 'dynamic') dynamic.add(b);
        else if (b.kind === 'kinematic') kinematic.add(b);
      },
      // remove deletes b's rigid body with its collider (RemoveBody, FreeEntity, ClearWorld).
      remove: function (b) {
        if (!b.rb) return;
        byRigid.delete(b.rb.handle);
        byCollider.delete(b.col.handle);
        dynamic.delete(b);
        kinematic.delete(b);
        if (!dead) world.removeRigidBody(b.rb); // world.d.ts:336
        b.rb = null;
        b.col = null;
        b.handle = null;
      },
      material: function (b) {
        if (dead || !b.col) return;
        b.col.setFriction(b.friction); // collider.d.ts:213
        b.col.setRestitution(b.bounce); // collider.d.ts:205
      },
      damping: function (b) {
        if (dead || !b.rb) return;
        b.rb.setLinearDamping(b.linear); // rigid_body.d.ts:468
        b.rb.setAngularDamping(b.angular); // rigid_body.d.ts:515
      },
      // impulse and velocity act on a dynamic body only and wake it.
      impulse: function (b, x, y, z) {
        if (dead || !b.rb || b.kind !== 'dynamic' || !Number.isFinite(x + y + z)) return;
        b.rb.applyImpulse({ x: x, y: y, z: z }, true); // rigid_body.d.ts:541
        b.rested = false;
      },
      velocity: function (b, x, y, z) {
        if (dead || !b.rb || b.kind !== 'dynamic' || !Number.isFinite(x + y + z)) return;
        b.rb.setLinvel({ x: x, y: y, z: z }, true); // rigid_body.d.ts:237
        b.rested = false;
      },
      readVelocity: function (b) {
        if (dead || !b.rb) return { x: b.vx, y: b.vy, z: b.vz };
        const v = b.rb.linvel(tv); // rigid_body.d.ts:299
        return { x: v.x, y: v.y, z: v.z };
      },
      // sleeping: a static body always rests.
      sleeping: function (b) {
        if (dead || !b.rb) return false;
        return b.kind === 'static' || b.rb.isSleeping(); // rigid_body.d.ts:438
      },
      gravity: function (x, y, z) {
        if (dead || !Number.isFinite(x + y + z)) return;
        world.gravity = { x: x, y: y, z: z }; // world.d.ts:20
        for (const b of dynamic) {
          b.rb.wakeUp(); // rigid_body.d.ts:401
          b.rested = false;
        }
      },
      // moved: a transform setter changed rec. A dynamic or static body jumps there and wakes (Part 0 §8.1); a
      // kinematic body follows its entity at the next step.
      moved: function (rec, b) {
        if (dead || !b.rb || b.kind === 'kinematic' || !pose(rec.obj)) return;
        b.rb.setTranslation(tv, true); // rigid_body.d.ts:230
        b.rb.setRotation(tq, true); // rigid_body.d.ts:261
        b.rested = false;
      },
      // step is PhysicsStep dt (Part 0 §8.1, change requests D1 and D5).
      step: function (dt) {
        p.collisions = [];
        if (dead) return;
        if (dt > 0 && dt < Infinity) acc += dt;
        for (const b of kinematic) {
          if (!pose(b.rec.obj)) continue;
          b.rb.setNextKinematicTranslation(tv); // rigid_body.d.ts:280
          b.rb.setNextKinematicRotation(tq); // rigid_body.d.ts:292
        }
        let n = 0;
        while (acc + STEP_EPS >= STEP && n < STEPS_MAX) {
          stamp++;
          world.forEachActiveRigidBody(keepActive); // world.d.ts:386
          for (const b of kinematic) keep(b);
          world.step(queue); // world.d.ts:75
          queue.drainCollisionEvents(onCollision); // event_queue.d.ts:89
          acc -= STEP;
          n++;
        }
        if (acc + STEP_EPS >= STEP) acc = 0;
        for (const b of dynamic) copyPose(b);
      },
      // dispose frees the world and its event queue; the simulation then ignores every call (change request D2).
      dispose: function () {
        if (dead) return;
        dead = true;
        if (live === sim) live = null;
        for (const b of byRigid.values()) {
          b.rb = null;
          b.col = null;
          b.handle = null;
        }
        byRigid.clear();
        byCollider.clear();
        dynamic.clear();
        kinematic.clear();
        p.collisions = [];
        queue.free(); // event_queue.d.ts:79
        world.free(); // world.d.ts:43
      },
    };
    live = sim;
    return sim;
  }
```

- [ ] **Step 5: Run the checks and watch the stage pass**

```bash
node --check ui/js/wasbas/runtime/physics.js && npm run test:wasbas
```
Expected:
- `node --check` prints nothing.
- The suite is green and prints `wasbas: physics drop settled at frame N, both runs identical`, with N below 590, before its summary lines. The line budget still passes (`physics.js` is about 420 lines).
- If the stage reports that the two runs differ, stop and report the diff. Do not loosen the comparison: the runs must match.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): Rapier physics bridge and the drop stage" -- ui/js/wasbas/runtime/physics.js scripts/test-wasbas.mjs scripts/wasbas/testdata/g3d-drop.bas
```
Expected: detect-changes reports PARTIAL because of foreign dirty files (note it in the report). The commit names three paths.

### Task D2: HRTF positional voices

**Files:**
- Modify: `ui/js/wasbas/runtime/audio.js`
- Modify: `scripts/wasbas/test-g3d-unit.mjs`
- Test: `scripts/wasbas/test-g3d-unit.mjs`

**Minimal tests** (§13 D2): one `test-g3d-unit.mjs` check with a fake audio device. It shows that:
- `EmitSound` plays a looping HRTF voice at the entity;
- `RenderWorld` passes the entity's world position through `spatial()`, and the camera pose to the listener (a camera turned 90°, so the orientation formula is covered);
- `FreeEntity` stops the looping voice.

**Breaks and fixes:** none.
- No existing check calls `R.createAudioDevice` (`git grep` in Step 1 shows only `runner.js`).
- In Node, `dev` is `null`, so `emit_sound` behaves as before.

- [ ] **Step 1: Impact check for the edited symbols**

```bash
for s in installAudio createAudioDevice; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: both are in `ui/js/wasbas/runtime/audio.js` and are reached dynamically: `R.modules.audio` from `createHost`, and `R.createAudioDevice` from `runner.js`. So UNKNOWN is likely. `installAudio` also names an unrelated helper in `scripts/test-terminal-modem.mjs`; judge only `audio.js`. On HIGH or CRITICAL, stop and report. Otherwise confirm with:

```bash
git grep -n -e "installAudio" -e "createAudioDevice" -- ui/js/wasbas scripts/wasbas
```
Expected:
- in `audio.js`: the two definitions, `R.createAudioDevice = createAudioDevice;` and `R.modules.audio = installAudio;`;
- in `runner.js`: `audioDevice: R.createAudioDevice(),`;
- nothing under `scripts/wasbas` yet.

No impact step is needed for `test-g3d-unit.mjs`: the check is a new top-level call and edits no symbol.

- [ ] **Step 2: Write the failing check**

Edit: `scripts/wasbas/test-g3d-unit.mjs`
Old:
```js
// Later tasks add their checks above this line (P6 Part A contract).
```
New:
```js
// --- audio.js: positional voices (D2) ---

check('EmitSound plays an HRTF voice at its entity; RenderWorld moves it and the listener (D2)', () => {
  loadVendorNode(['three-core.iife.js']);
  for (const file of ['gfx3d-scene.js', 'gfx3d.js']) {
    const key = 'runtime/' + file;
    if (R.loadedScripts.has(key)) continue;
    const filename = path.join(RUNTIME_DIR, file);
    vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
    R.loadedScripts.add(key);
  }
  // A fake Web Audio context: every AudioParam is {value: 0}; the contexts, sources and panners stay readable.
  const made = { contexts: [], sources: [], panners: [] };
  const param = () => ({ value: 0 });
  const node = (fields) => Object.assign({ connect() {} }, fields);
  class FakeAudioContext {
    constructor() {
      made.contexts.push(this);
      this.state = 'running';
      this.currentTime = 0;
      this.destination = node({});
      this.listener = {};
      for (const name of ['position', 'forward', 'up']) for (const axis of 'XYZ') this.listener[name + axis] = param();
    }
    resume() {
      return Promise.resolve();
    }
    createGain() {
      return node({ gain: param() });
    }
    createStereoPanner() {
      return node({ pan: param() });
    }
    createPanner() {
      const panner = node({ positionX: param(), positionY: param(), positionZ: param() });
      made.panners.push(panner);
      return panner;
    }
    createBufferSource() {
      const src = node({ playbackRate: param(), loop: false, started: false, stopped: false });
      src.start = () => {
        src.started = true;
      };
      src.stop = () => {
        src.stopped = true;
      };
      made.sources.push(src);
      return src;
    }
  }
  const saved = globalThis.AudioContext;
  globalThis.AudioContext = FakeAudioContext;
  let device;
  try {
    device = R.createAudioDevice();
  } finally {
    if (saved === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = saved;
  }
  const host = R.createHost({ g3dModel: true, audioDevice: device });
  const g3d = host.imports.wb_g3d;
  const STMT = 1;
  const xyz = (o, name) => ['X', 'Y', 'Z'].map((axis) => o[name + axis].value);
  const near = (got, want, what) => assert.ok(got.every((v, i) => Math.abs(v - want[i]) < 1e-9), `${what}: want ${want}, got ${got}`);
  const cam = g3d.create_camera(60, STMT);
  const box = g3d.create_cube(STMT);
  g3d.position_entity(box, 1, 2, -3, 0, STMT);
  host.imports.wb_snd.emit_sound(host.snd.addSound({}), box, 0.5, 1, -1, STMT);
  assert.equal(made.sources.length, 1, 'one voice');
  assert.equal(made.sources[0].loop, true, 'a looped EmitSound loops');
  assert.equal(made.panners.length, 1, 'one PannerNode');
  const pan = made.panners[0];
  assert.deepEqual([pan.panningModel, pan.distanceModel, pan.refDistance, pan.rolloffFactor, pan.maxDistance], ['HRTF', 'inverse', 3, 1, 200]);
  near(xyz(pan, 'position'), [1, 2, -3], 'voice at EmitSound');
  g3d.position_entity(box, 4, 0.5, 0, 0, STMT);
  g3d.position_entity(cam, 0, 1, 5, 0, STMT);
  g3d.rotate_entity(cam, 0, 90, 0, STMT);
  g3d.render_world(cam, STMT);
  near(xyz(pan, 'position'), [4, 0.5, 0], 'voice after RenderWorld');
  const listener = made.contexts[0].listener;
  near(xyz(listener, 'position'), [0, 1, 5], 'listener position');
  near(xyz(listener, 'forward'), [-1, 0, 0], 'listener forward (camera yaw 90)');
  near(xyz(listener, 'up'), [0, 1, 0], 'listener up');
  g3d.free_entity(box, STMT);
  assert.equal(made.sources[0].stopped, true, 'FreeEntity stops the looping voice');
});

// Later tasks add their checks above this line (P6 Part A contract).
```

- [ ] **Step 3: Run it and watch it fail**

```bash
node scripts/wasbas/test-g3d-unit.mjs
```
Expected: exit 1, with:
```
FAIL EmitSound plays an HRTF voice at its entity; RenderWorld moves it and the listener (D2)
  a looped EmitSound loops
```
followed by `g3d unit: 1 of N checks failed`. N is A's 6 checks plus C3's and C4's, plus this one. The post-B2 `dev.play` ignores the spatial argument and uses the stereo panner. Every other check passes.

- [ ] **Step 4: Add the positional voices to `audio.js`**

Edit: `ui/js/wasbas/runtime/audio.js`
Old:
```js
// the sound handles, the checks and the 6 imports of module "wb_snd", plus the runner's Web Audio device.
// DOM-free at load time, so Node loads it through vm. Without options.audioDevice (Node) the imports keep
// handles and validation only. With the device, effects play on up to 32 voices (a new one stops the oldest)
// and tones queue behind each other without blocking (P3-17).
```
New:
```js
// the sound handles, the checks and the 8 imports of module "wb_snd", plus the runner's Web Audio device.
// DOM-free at load time, so Node loads it through vm. Without options.audioDevice (Node) the imports keep
// handles and validation only. With the device, effects play on up to 32 voices (a new one stops the oldest)
// and tones queue behind each other without blocking (P3-17). P6 (Part 0 §8.2): an EmitSound voice goes through
// an HRTF PannerNode at its entity; RenderWorld moves the voices and the listener through host.snd.spatial.
```

Edit: `ui/js/wasbas/runtime/audio.js`
Old:
```js
    // freeEntity stops the looping voices of a freed entity (called by gfx3d-scene.js; D2 adds dev.stopEntity).
    s.freeEntity = function (h) {
      if (dev && typeof dev.stopEntity === 'function') dev.stopEntity(h);
    };
    def('emit_sound', 'iiddit', function (snd, h, volume, pitch, looped, stmt) {
      const sound = sounds.get(snd);
      if (!sound || !liveEntity(h)) throw new R.WasBasRuntimeError(5, stmt);
      wake();
      if (dev) dev.play(sound.buffer, clampOr(volume, 0, 4, 1), 0, clampOr(pitch, 0.25, 4, 1), snd, { entity: h, loop: looped !== 0 });
    });
```
New:
```js
    // freeEntity stops the looping voices of a freed entity (called by gfx3d-scene.js).
    s.freeEntity = function (h) {
      if (dev && typeof dev.stopEntity === 'function') dev.stopEntity(h);
    };
    // spatial moves every positional voice to its entity (posOf(h) is [x, y, z], or null for a freed entity) and the
    // listener to pose ({position, quaternion} or null); gfx3d.js calls it in every RenderWorld (contract B.7).
    s.spatial = function (posOf, pose) {
      if (dev && typeof dev.place === 'function') dev.place(posOf, pose);
    };
    def('emit_sound', 'iiddit', function (snd, h, volume, pitch, looped, stmt) {
      const sound = sounds.get(snd);
      if (!sound || !liveEntity(h)) throw new R.WasBasRuntimeError(5, stmt);
      wake();
      if (!dev) return;
      // The voice starts at the entity's world position (change request D3).
      const e = host.g3d.worldOf(host.g3d.entities.get(h).obj);
      const spatial = { entity: h, loop: looped !== 0, position: [e[12], e[13], e[14]] };
      dev.play(sound.buffer, clampOr(volume, 0, 4, 1), 0, clampOr(pitch, 0.25, 4, 1), snd, spatial);
    });
```

Edit: `ui/js/wasbas/runtime/audio.js`
Old:
```js
    function stopVoice(voice) {
      remove(voices, voice);
      stopNode(voice.src);
    }
```
New:
```js
    function stopVoice(voice) {
      remove(voices, voice);
      stopNode(voice.src);
    }

    // setPosition places a PannerNode or the AudioListener through its position AudioParams, or through the older
    // setPosition method where they are missing. A non-finite position is skipped (an AudioParam would throw).
    function setPosition(node, x, y, z) {
      if (!Number.isFinite(x + y + z)) return;
      if (node.positionX) {
        node.positionX.value = x;
        node.positionY.value = y;
        node.positionZ.value = z;
      } else {
        node.setPosition(x, y, z);
      }
    }

    // listen puts the context listener at pose ({position: [3], quaternion: [x, y, z, w]}, contract B.7): forward is
    // the pose's -Z axis and up its +Y axis (Part 0 §8.2), through AudioParams where the browser has them, else
    // through setOrientation.
    function listen(pose) {
      const listener = ctx.listener;
      const q = pose.quaternion;
      const x = q[0];
      const y = q[1];
      const z = q[2];
      const w = q[3];
      const fx = -2 * (x * z + w * y);
      const fy = -2 * (y * z - w * x);
      const fz = 2 * (x * x + y * y) - 1;
      const ux = 2 * (x * y - w * z);
      const uy = 1 - 2 * (x * x + z * z);
      const uz = 2 * (y * z + w * x);
      if (!Number.isFinite(fx + fy + fz + ux + uy + uz)) return;
      setPosition(listener, pose.position[0], pose.position[1], pose.position[2]);
      if (listener.forwardX) {
        listener.forwardX.value = fx;
        listener.forwardY.value = fy;
        listener.forwardZ.value = fz;
        listener.upX.value = ux;
        listener.upY.value = uy;
        listener.upZ.value = uz;
      } else {
        listener.setOrientation(fx, fy, fz, ux, uy, uz);
      }
    }

    // spatialNode is the PannerNode of a positional voice (Part 0 §8.2), placed at position [x, y, z] when given.
    function spatialNode(position) {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 3;
      panner.rolloffFactor = 1;
      panner.maxDistance = 200;
      if (position) setPosition(panner, position[0], position[1], position[2]);
      return panner;
    }
```

Edit: `ui/js/wasbas/runtime/audio.js`
Old:
```js
      play: function (buffer, volume, pan, pitch, owner) {
        if (!buffer) return;
        ensure();
        if (voices.length >= VOICES_MAX) stopVoice(voices[0]);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = pitch;
        const gain = ctx.createGain();
        gain.gain.value = volume;
        src.connect(gain);
        if (typeof ctx.createStereoPanner === 'function') {
          const panner = ctx.createStereoPanner();
          panner.pan.value = pan;
          gain.connect(panner);
          panner.connect(master);
        } else {
          gain.connect(master);
        }
        const voice = { src: src, owner: owner };
        voices.push(voice);
        src.onended = function () {
          remove(voices, voice);
        };
        src.start();
      },
      stopOwner: function (owner) {
        for (const voice of voices.slice()) if (voice.owner === owner) stopVoice(voice);
      },
```
New:
```js
      // play starts a voice; VOICES_MAX covers every voice. spatial ({entity, loop, position}, P6 EmitSound) routes it
      // through an HRTF PannerNode instead of the stereo panner, loops it when asked and ties it to its entity.
      play: function (buffer, volume, pan, pitch, owner, spatial) {
        if (!buffer) return;
        ensure();
        if (voices.length >= VOICES_MAX) stopVoice(voices[0]);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = pitch;
        const gain = ctx.createGain();
        gain.gain.value = volume;
        src.connect(gain);
        const voice = { src: src, owner: owner, entity: 0, panner: null };
        if (spatial) {
          src.loop = !!spatial.loop;
          voice.entity = spatial.entity;
          voice.panner = spatialNode(spatial.position);
          gain.connect(voice.panner);
          voice.panner.connect(master);
        } else if (typeof ctx.createStereoPanner === 'function') {
          const panner = ctx.createStereoPanner();
          panner.pan.value = pan;
          gain.connect(panner);
          panner.connect(master);
        } else {
          gain.connect(master);
        }
        voices.push(voice);
        src.onended = function () {
          remove(voices, voice);
        };
        src.start();
      },
      stopOwner: function (owner) {
        for (const voice of voices.slice()) if (voice.owner === owner) stopVoice(voice);
      },
      // stopEntity stops the looping voices of entity h (FreeEntity, ClearWorld); its one-shot voices play out.
      stopEntity: function (h) {
        for (const voice of voices.slice()) if (voice.entity === h && voice.src.loop) stopVoice(voice);
      },
      // place moves every positional voice to posOf(entity) (null: the entity was freed and the voice keeps its last
      // position) and the listener to pose (null: unchanged). host.snd.spatial calls it in every RenderWorld.
      place: function (posOf, pose) {
        if (!ctx) return;
        for (const voice of voices) {
          if (!voice.panner) continue;
          const p = posOf(voice.entity);
          if (p) setPosition(voice.panner, p[0], p[1], p[2]);
        }
        if (pose) listen(pose);
      },
```

- [ ] **Step 5: Run the checks and watch them pass**

```bash
node --check ui/js/wasbas/runtime/audio.js && node scripts/wasbas/test-g3d-unit.mjs
```
Expected: `node --check` prints nothing, and the unit run prints `g3d unit: N checks OK`, with the same N as in Step 3.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): HRTF positional voices for EmitSound" -- ui/js/wasbas/runtime/audio.js scripts/wasbas/test-g3d-unit.mjs
```
Expected: detect-changes reports PARTIAL because of foreign dirty files (note it in the report). The commit names two paths.

## Self-review

- **Part 0 coverage:**
  - §8.1:
    - one world per run with PhysicsGravity, created on the first `wb_phys` call through B2's `sim()`;
    - colliders for all seven shapes from the bounding box, vertices or triangles, times the scale, at AddBody;
    - `setMass` for dynamic bodies;
    - a later ScaleEntity leaves the collider alone;
    - the step order 1–5, with CR-D1 and CR-D5;
    - a transform setter moves and wakes the body (`moved`);
    - the drop stage, refined by CR-D4.
  - Freeing: RemoveBody, FreeEntity and ClearWorld go through `remove`/`entityFreed`; the run end goes through the next `createSim` or `dispose` (CR-D2).
  - §8.2: HRTF panner settings, loop, entity link, `spatial` positions, a freed entity keeps its last position, the listener pose, the 32-voice cap, StopSound and FreeSound through `stopOwner`, and looping voices stopped on FreeEntity.
  - §13: D1 has the drop stage only, D2 has one fake-audio check. §15: batch 7, D1 and D2. §3: only D's files plus `test-g3d-unit.mjs` (D2 in its order).
- **Placeholder scan:** every File and Edit block holds complete code. "N" appears only in Expected lines, for counts that depend on C3/C4 or on the simulation.
- **Names and signatures:**
  - The `wb_phys` imports are untouched (B2 defs).
  - The sim methods match B.6, plus `dispose` (CR-D2). Body fields `friction`, `bounce`, `linear`, `angular`, `vx/vy/vz`, `mass`, `kind`, `shape`, `h` and `handle` match B2. `p.collisions` holds `{a, b, speed}`.
  - B.7: `s.spatial(posOf, pose)` with pose `{position: [3], quaternion: [4]}`; `s.freeEntity` calls `dev.stopEntity`; `dev.play(..., owner, spatial)` gets `{entity, loop, position}` (CR-D3).
  - Import calls in the check follow §5.1/§5.3 signatures: `create_camera 'dt'`, `create_cube 't'`, `position_entity 'idddit'`, `rotate_entity 'idddt'`, `render_world 'it'`, `free_entity 'it'`, `emit_sound 'iiddit'`.
  - BASIC names come from §5: `CreateCube`, `ScaleEntity`, `PositionEntity`, `RotateEntity`, `AddBody`, `BodyMaterial`, `BodyDamping`, `PhysicsStep`, `CollisionCount/A/B/Speed`, `BodySleeping`, `VelocityX/Y/Z`, `EntityX/Y/Z`.
- **Generate and commit lines:** no Generate steps. D1 commits `ui/js/wasbas/runtime/physics.js`, `scripts/test-wasbas.mjs` and `scripts/wasbas/testdata/g3d-drop.bas`. D2 commits `ui/js/wasbas/runtime/audio.js` and `scripts/wasbas/test-g3d-unit.mjs`. Every path is explicit, and no out-of-repo path is committed.
