# WasBas 2D particle system: design

Status: approved by the user on 2026-12-21 ("Design freigeben"). Fixed decisions: the full effect package, the engine in Wasm as a prelude module, one showcase demo, lean testing.

## 0. Summary

A new prelude module, `particles` (`internal/wasbas/prelude/particles.bas`), holds the whole engine in BASIC: emitters, zones, collision, sub-emitters and presets. It is compiled into a program only when the program mentions one of its 28 public names. Each particle is drawn through one new host import, `wb_gfx.draw_particle`. That import tints an image (or a built-in soft dot or streak) and sets a blend mode for that one draw only.

The simulation is ordinary IR, so the Go interpreter (L1), the IDE run (L2) and exports all execute the same instructions. The prelude has its own RNG and its own polynomial trigonometry, so results are bit-identical everywhere. That means `ParticleCount` and the command-log goldens match on every engine.

## 1. BASIC API

The conventions are those of 2D drawing:
- pixels and seconds, with screen y pointing down;
- angles in degrees with the same sense as `DrawSprite` (0 = right, 90 = down, clockwise on screen);
- colours `&HRRGGBB` from `RGB()`;
- blend modes 0 normal, 1 add, 2 multiply, as in `SetBlend` (`builtins/gfx.go:42-43`).

The 3D names (`CreateEmitter` … `EmitBurst`, `builtins/g3d.go:199-208`) are host builtins, so the 2D family uses the `Particle…` names. The argument order follows the 3D calls: `ParticleRate(e, perSecond, life)`, `ParticleLook(e, startColor, endColor, startSize, endSize)` and `ParticleBurst(e, count)`.

A corpus search found none of the 28 names as identifiers. It covered `internal/wasbas/testdata`, `examples`, the conformance cases and the handbook. "particle" appears only in comments (neoncity, orrery, phaserift, swarm). A user declaration with the same name would win silently over the prelude name, as for every prelude name.

### Emitters

| Call | Ranges, defaults, meaning |
|---|---|
| `CreateParticles(max, Optional image = 0) As Integer` | `max` is 1–20,000, as in 3D (`host/g3d.go` fxRow). `image`: 0 = built-in soft dot, -1 = built-in streak, otherwise a live image. Fresh defaults: rate 0, life 1 s, speed 60 px/s ±20 %, direction 270 (up), spread 0, no gravity, point shape, white, size 8→8, fade 1→1 with 10 % in and 20 % out, blend 1 (add), no spin or drag, position (0, 0). The 3D defaults are additive, ±20 % and the same fade. |
| `FreeParticles e` | Drops the emitter and its particles. The handle becomes invalid. |
| `ParticlePreset(name, x, y, Optional scale = 1) As Integer` | Creates a configured emitter at x, y (see 4.1). `scale` multiplies sizes, speeds, gravity and shape extents. |
| `ParticleRate e, perSecond, Optional life = 1, Optional lifeSpread = 0` | perSecond ≥ 0, life > 0, lifeSpread 0–1 (± fraction). |
| `ParticleMotion e, speed, direction, spread, gravityX, gravityY, Optional speedSpread = 0.2` | speed ≥ 0 in px/s, spread 0–180 (half angle), gravity in px/s², speedSpread 0–1. |
| `ParticleShape e, shape, Optional width = 0, Optional height = 0` | `"point"`, `"line"` (centred, from -w/2,-h/2 to w/2,h/2), `"circle"` (filled ellipse with radii w, h), `"ring"` (its edge) or `"rect"` (centred). |
| `ParticleLook e, startColor, endColor, startSize, endSize, Optional midColor = -1, Optional sizeSpread = 0` | Sizes ≥ 0 in px (the drawn width). midColor is the colour at half life when ≥ 0. sizeSpread 0–1. |
| `ParticleFade e, startAlpha, endAlpha, Optional fadeIn = 0.1, Optional fadeOut = 0.2` | Alphas 0–1. Fades are fractions of the life, sum ≤ 1. |
| `ParticleBlend e, mode` | 0, 1 or 2. Normal blend makes dark smoke possible. |
| `ParticleSpin e, minSpin, maxSpin, Optional align = False` | Random start angle and a random turn rate in [min, max] deg/s. `align` turns each particle along its velocity instead (streaks, sparks). |
| `ParticleDrag e, drag, Optional zoneFactor = 1` | drag ≥ 0: each frame the velocity is multiplied by 1/(1 + drag·dt). zoneFactor ≥ 0 scales wind and attractors for this emitter; 0 makes it immune. |
| `ParticleFrames e, first, last, Optional loops = 1` | Steps the image frames from first to last over the life, `loops` times. With loops 0 each particle keeps one random frame. Checked against `FrameCount(image)`. |
| `ParticleCollide e, mode, Optional bounce = 0.4, Optional friction = 0.2` | `"none"`, `"bounce"`, `"stick"` or `"die"`. bounce and friction 0–1. |
| `ParticleOnDeath e, target, count, Optional inherit = 0` | When a particle of e dies of age, `target` bursts `count` (0–1000) particles there. `inherit` (0–1) passes on that fraction of the dying particle's velocity. |
| `ParticleOnHit e, target, count, Optional inherit = 0` | The same, for collisions (see 4.4). count 0 removes the link. |
| `ParticlePosition e, x, y, Optional jump = False` | Moves the emitter. Rate spawns between two updates are spread along the path, so a moving emitter leaves a trail. `jump` moves without a trail. |
| `ParticleBurst e, count` | count 0–20,000. Particles beyond the free room are dropped silently. |
| `ParticleBurstAt e, x, y, count` | A burst around x, y without moving the emitter. |
| `UpdateParticles Optional dt = -1` | Advances every emitter, zone event and sub-emitter. -1 uses `DeltaTime`, like `PhysicsStep` (`builtins/phys.go:44`). dt is capped at 0.1. |
| `DrawParticles Optional e = 0` | Draws one emitter, or all of them in creation order when e is 0. |
| `ParticleCount(Optional e = 0) As Integer` | The live particles of one emitter, or of all of them. |

### Zones

Zones are global. Every emitter feels them, scaled by its zoneFactor. Grounds and walls affect only emitters whose collide mode is not "none".

| Call | Meaning |
|---|---|
| `ParticleWind(forceX, forceY, Optional x = 0, y = 0, width = 0, height = 0) As Integer` | An acceleration in px/s² inside the rectangle. Width or height 0 means everywhere. |
| `ParticleAttractor(x, y, radius, strength) As Integer` | Pulls towards x, y with a linear falloff to 0 at the radius. A negative strength repels. |
| `ParticleGround(y) As Integer` | A horizontal line. Particles crossing it downwards collide. |
| `ParticleWall(x, y, width, height) As Integer` | A solid rectangle. |
| `MoveParticleZone z, x, y` | Moves a zone (for a ground, only y counts). |
| `ParticleZoneForce z, forceX, Optional forceY = 0` | Changes wind (x, y) or attractor strength (forceX), for example for gusts. |
| `FreeParticleZone z` | Removes a zone. |

### Errors

- **Error 5:** a bad or freed handle, a zone handle where an emitter is expected (or the other way round), any value outside the ranges above, an unknown shape, mode or preset string, an invalid image or frame, or a dt below 0 other than -1.
- **Error 7:** the 257th live emitter, a total capacity (sum of `max`) above 100,000, or the 65th zone.

Both errors point at the user's statement (see 3.4).

## 2. Frame model

The program calls `UpdateParticles` once per frame and `DrawParticles` where the layer belongs, in immediate mode. For example: background, `DrawParticles smoke`, terrain, `DrawParticles lava`, HUD.

The camera is applied by the host draw, exactly like `DrawSprite`, so particles live in world coordinates. `CameraOff` before `DrawParticles` gives screen-space effects.

Pause means skipping `UpdateParticles`, and slow motion means passing a scaled dt. No extra API (YAGNI).

Headless runs see a `DeltaTime` of 1/60, the browser 0–0.25 (`gfx2d.js:139-153`). The 0.1 cap keeps a tab switch from tunnelling particles through walls.

One update:
1. Spawn by rate along the emitter path. New particles are pre-advanced by their sub-frame offset, so fast streams do not band.
2. Integrate with semi-implicit Euler: v += (gravity + zone forces)·dt, then drag, then p += v·dt, then spin.
3. Test collisions and kill dead particles, queueing sub-emitter events.
4. Run the queued bursts.

Particles spawned by events move from the next update on, so chains never cascade within one call.

## 3. Architecture

### 3.1 Binding

A prelude module is a BASIC file embedded and listed in `prelude/prelude.go` (`Modules()` lines 63-77). Its `Names` list decides inclusion: a user file that mentions a Name (any case) pulls the module in (`sema/prelude.go:44-91`, `:140-153`).

The `BindPrelude` route from the builtins catalog is reserved for QB (`builtins/builtins_test.go:146-150`). Non-QB modules (`media.bas`, `llm.bas`, `threads`) expose plain `Public Sub`/`Function`s instead, so `particles` does the same. It is appended after `llm` with `//go:embed particles.bas`, and its Names are the 28 public procedures. Procedures a program never calls are pruned at L2.

The prelude reaches the host through one new intrinsic, `__PartDraw`, following `__MediaPolygon`:
- an entry `{9, TVoid}` in the intrinsics table of `sema/prelude.go` (277-332);
- lowering next to `lower/media_intrinsics.go` as `fs.raiseIfNonZero(fs.host("wb_gfx.draw_particle", …))`.

The prelude also calls the existing builtins `DeltaTime`, `FrameCount` and `ScreenWidth`.

### 3.2 State layout and handles

Each emitter is a private class with struct-of-arrays storage of fixed capacity, allocated at create time:
- Double arrays `px py vx vy age inv ang spin szk`, where `inv` = 1/life and `szk` is the size factor;
- one Integer array `pf` holding the frame and flags (stuck);
- the settings;
- a 64-entry colour and alpha lookup table. `ParticleLook` and `ParticleFade` rebuild the table, so drawing costs a lookup instead of a gradient.

Dead particles are removed by swap-remove for additive emitters, where order does not matter. Normal and multiply emitters keep their draw order (oldest first) by stable in-place compaction during the update pass.

Handles are never reused. A handle is `gen·512 + band + slot + 1`, where `band` is 0 for emitters (256 slots) and 256 for zones (64 slots). Decoding costs one `Mod` and one `\`. A stale or wrong-kind handle fails the generation check and gives error 5.

### 3.3 Limits and memory

- 256 live emitters, each with `max` 1–20,000.
- 100,000 total capacity, which is about 7.6 MB of arrays (9 Doubles and 1 Integer per particle).
- 64 zones in total (wind, attractor, ground, wall).
- 4096 sub-emitter events per update; extra events are dropped.
- Burst `count` up to 20,000; sub-emitter `count` up to 1000.

### 3.4 Errors and user-line attribution

Today an error raised inside prelude code reports the prelude statement (`documentation/wasbas.md:386`, `:465`, conformance `exc_line_prelude`). Only threads attribute errors to the user. They keep `$par_ustmt` (`lower/threads.go:23-26`, `:65`), set by `noteThreadCall` on every user→threads call (`threads.go:85-90`, called from `callFunc`, `lower/members.go:22`). That global is read only by `__ParRaise` (`threads.go:436-441`).

Proposal: generalize this into a `CallerLines` flag on `prelude.Module`, set for `threads` and `particles`.
- The lowerer keeps one global `$pre_ustmt`.
- Every user call into a CallerLines module stores `stmtVal()` into it. Calls inside the module do not.
- Inside such a module, `fs.stmtVal()` (`lower/ssa.go:312`) returns that global instead of the constant statement id.

Every error path follows automatically, because `fs.raise` (`ssa.go:361-371`), `raiseTo` (`lower/exceptions.go:218-230`), overflow checks and the Stmt arguments of host calls all go through `stmtVal()`. That covers `__Raise(5)`, error 5 from `draw_particle` or `FrameCount`, and subscript errors.

Threads keep their behaviour: `__ParRaise` with -1 reads the shared global. The plan must audit every `stmtVal()` use (statement marks, debugger lines) and keep marks untouched. Only error values change. The Go interpreter runs the same IR, so L1 and L2 agree.

### 3.5 Determinism

- `Sin`, `Cos`, `Tan`, `Atn` and `Exp` are host imports: `Math.*` in JS (`core.js:941-944`) and Go `math` (`host/machine.go:181-199`). The docs admit "Go and V8 may differ in the last bit" (`documentation/wasbas.md:598`). That is why g3d and physics log arguments are rounded (`host/cmdlog.go:55-60`), but `wb_gfx` arguments are logged unrounded.
- `Log` uses host `math_log`.
- `Rnd` is exact (rtlib xoshiro128**), but it is global program state, and gallery demos must not pull in `$rt_rnd` (`examples/examples_test.go:107-108`, `:180-183`).

A single last-bit difference would change spawn angles, then collisions, then counts. So the prelude uses only `+ - * /`, `Sqr` (an exact `OpSqrt`, `rtlib/numbers.go`), comparisons and integer maths, and:
- **RNG:** a Long minstd stream per emitter, `s = (s * 48271) Mod 2147483647`, seeded from the handle. Long is 64-bit, so the product (< 2^47) never overflows, even under `Option Checked On` (`lower/lower.go:111`; QB programs are checked by default). `r = s / 2147483647.0`. The program's own `Rnd` sequence is not disturbed.
- **sin/cos:** quadrant reduction plus a Taylor polynomial up to x^11/x^12 on ±π/4.
- **atan2:** an octant reduction plus a minimax polynomial, used only for `align`.

All of these are exactly rounded IEEE operations, the same in Wasm and in the Go interpreter. The existing goldens already rely on that.

### 3.6 Host import

```
wb_gfx.draw_particle(image i32, x f64, y f64, angle f64, size f64, frame i32, rgb i32, alpha f64, blend i32) -> i32
```

The row is ErrCode, Phase 7, `JSFile: "gfx2d.js"`, at the next free index after the last row in HEAD at execution time (362 if the speech P1 rows wb_tts 351–361 land first). It lives in a new file `host/registry_particles.go` as `IdxDrawParticle`, appended as the last part of the `Registry` expression (`host/registry.go:34`), after the speech rows if they have landed. Rows are append-only (AGENTS.md).

Arguments:
- `image`: 0 = soft dot, -1 = streak (frame must be 0), otherwise a live image.
- `size`: the drawn width in px. The height follows the frame aspect; for the streak it is size/8 with a minimum of 1 px.
- `rgb`: masked to 24 bits.
- `alpha`: clamped to 0–1, then multiplied by the global `SetAlpha`.
- `blend`: 0–2. It applies to this draw only, and the program's `SetBlend` and `SetAlpha` state stays unchanged.

No public builtin binds the row; only `__PartDraw` reaches it.

### 3.7 Go model

`md.DrawParticle` in `host/media.go` checks, like `DrawSprite` (`media.go:316-323`):
- the image is 0, -1 or live;
- the frame is in range;
- the blend is 0–2.

It sets `md.open` and returns 0 or 5. The call is recorded by the existing `mediaCall` → `md.Record` path. Its arguments come from exact prelude maths, so the Go and Node logs agree.

The new index (see 3.6) lies outside every range of `interp/media.go` `mediaCall` (16-47), so it gets its own branch there. Without it, `interp/hostcall.go:137-154` would halt.

### 3.8 JS on both devices

`gfx2d.js` gets `def('draw_particle', 'iddddiidi', …)`. It validates the call like `draw_sprite` (`gfx2d.js:363-372`) and calls a new device method `particle(…)`. In headless mode it only validates. No new runtime file is needed.

**WebGL2** (`gfx-webgl.js`):
- `build()` (241-297) also creates a 64×64 LINEAR premultiplied radial "dot" texture and a 64×8 "streak", next to `gpu.white`, so both survive a context restore.
- `begin(token, need)` (341-347) gets an optional blend override, so a run of particles with the same texture and blend stays in one batch.
- The colour word is `premul(rgb, alpha·globalAlpha)` (79-84). The shader already multiplies texture by vertex colour, so tint costs nothing.
- The quad is built like `sprite()` (750-766), with the camera matrix.

**Canvas2D** (`gfx2d.js` device):
- Tinting uses a cache of tinted frames keyed by image, frame and colour quantized to 5 bits per channel, LRU up to 256 entries.
- The dot and streak are tinted with `source-in`. Image frames use `multiply` followed by `destination-in`, which keeps the binary alpha. White skips the cache.
- Each draw uses the `setTransform` plus `drawImage` path of `sprite()` (671-680), with smoothing on for the dot and streak.
- `globalAlpha` and `globalCompositeOperation` (`BLENDS`, line 27) are set per draw only when they change.
- A `styleDirty` flag makes `world()` and `sprite()` re-apply the program's style (`applyStyle`, 456-460) on the next ordinary draw.

## 4. Full-package features

### 4.1 Presets (scale 1)

| Preset | Main settings |
|---|---|
| fire | max 600, rate 140, life 0.9±0.3, speed 70±35 %, dir 270, spread 14, gravity (0,-60), drag 0.6, line width 30; &HFFF0A0 → mid &HFF7A1A → &H5A0A00, size 22→6 ±30 %; fade 0.9→0 (0.05/0.3); add; spin ±90 |
| smoke | max 300, rate 22, life 3.2±0.25, speed 40±30 %, spread 12, gravity (0,-12), drag 0.4, circle r 8; &H5A5A5A → &H2A2A2E, size 14→70 ±25 %; fade 0.55→0 (0.15/0.5); normal; spin ±30 |
| explosion | max 400, rate 0 (burst only), life 0.7±0.4, speed 260±60 %, spread 180, gravity (0,120), drag 2.2; &HFFFFE0 → &HFF9020 → &H401000, size 18→4 ±40 %; fade 1→0 (0/0.4); add |
| sparks | image -1, max 500, rate 0, life 0.8±0.4, speed 220±50 %, spread 70, gravity (0,420), drag 0.8; &HFFFFC0 → &HFF6000, size 4→1.5; align; collide bounce 0.35, friction 0.3 |
| embers | max 300, rate 30, life 2.5±0.4, speed 50±50 %, spread 30, gravity (0,-25), drag 0.3, zoneFactor 1.5, circle r 12; &HFFC060 → &HB02000, size 4→2; add |
| rain | image -1, max 1500, rate 600, life 1.4±0.1, speed 520±10 %, dir 100, spread 2, gravity (0,200), zoneFactor 0.4, line width 1.3·ScreenWidth; &HB0C8FF → &H8098D0, size 18; alpha 0.55→0.4; normal; align; collide die |
| snow | max 1200, rate 90, life 9±0.2, speed 35±40 %, dir 90, spread 25, gravity (0,6), drag 0.5, zoneFactor 1.6, the same line; white → &HE8F0FF, size 5→4 ±50 %; alpha 0.9; normal; spin ±60; collide stick |
| magic | max 400, rate 60, life 1.6±0.3, speed 30±50 %, spread 180, gravity (0,-20), drag 1.2, ring r 18; &HE0B0FF → &H60A0FF → &H2040A0, size 7→1; add; spin ±180 |

Presets return an ordinary handle. Every setting can be changed afterwards. Burst-only presets wait for `ParticleBurst` or `ParticleBurstAt`.

### 4.2 Zones

- **Wind** is an acceleration inside an axis-aligned rectangle (or everywhere).
- **Attractors** add `strength·(1 − d/r)` towards the centre, normalized with `Sqr`.

Both are multiplied by the emitter's zoneFactor. Emitters with factor 0 skip the zone loop.

### 4.3 Collision

**Ground:** an exact crossing test, old y < g ≤ new y.

**Walls:** a point-in-rectangle test. The entry side is found from the previous position, and that velocity component is reflected. A wall thinner than speed·dt can be tunnelled; the handbook recommends walls of at least 10 px, and the 0.1 dt cap bounds this.

Modes:
- **bounce:** normal velocity ×(−bounce), tangential velocity ×(1 − friction). Below 30 px/s normal speed the particle rests on the surface.
- **stick:** the particle stops and ignores gravity until it dies (snow).
- **die:** the particle is killed.

### 4.4 Sub-emitters

- A natural death queues the OnDeath burst.
- A "die" collision, or a bounce or stick contact above 30 px/s normal speed, queues the OnHit burst. The threshold avoids resting-contact spam.

Events run after all emitters have stepped. A self-target is allowed (crackle chains) and is bounded by the capacity limit and by the 4096-event cap. A freed target makes the link inert.

### 4.5 Cost per particle (IR steps, estimates)

| Work | Steps per particle per frame |
|---|---|
| Base update | 35–40 |
| Draw (lookup table plus host call) | about 30 |
| Each wind zone | +8 |
| Each attractor | +18 |
| Each ground | +4 |
| Each wall | +8, and about 25 on a hit |
| align (atan2) | +20 |
| Stable compaction (normal blend) | up to +20 |

## 5. Performance

- **Wasm:** about 70–80 IR ops per particle per frame, plus one Wasm→JS call that emits one quad. That is an estimated 0.1–0.3 µs per particle, so 20,000 particles at 60 fps on WebGL2 is plausible: one or a few batches, at most 6·16,384 vertices per batch (`gfx-webgl.js` header).
- **Canvas2D:** limited by `drawImage` with a transform, about 3,000–5,000 particles at 60 fps. Beyond that, the frame rate drops gracefully.
- **Go interpreter:** steps scale linearly.

**Demo budget:** at most 60M logged L1 steps, which gives `max_steps` 90M (1.5×, below the 120M cap, `examples_test.go:93`). The estimate assumes about 100 headless frames with an average of about 4,000 live particles, plus a prewarm.

P2 measures once, with a 20k run in Chrome and the L1 step count, and writes both down. There are no repeated benchmark rounds.

## 6. Testing (lean)

Pins that change:
- `host/host_test.go:12`: the row count rises by one (the live count plus one), plus `IdxDrawParticle ==` the new index from 3.6.
- `scripts/wasbas/test-runtime-unit.mjs:944,950`: device method count 23 → 24. The file sits at 1093 of 1100 lines, so the edit must not add lines.
- `prelude/prelude_test.go`: a `uses["particles"]` program for `TestModulesCompile`.
- `examples_test.go:75`: `wantDemos` raised by one from its live value, and the "N gallery IDs" count in AGENTS.md raised by one from its live value.
- `conformance/conformance.go:20`: a new prefix `particle_`.

Nothing else changes:
- `js_sync_test` compares automatically.
- `builtins_test` counts stay, because no builtin is added and the new row is Phase 7.
- `BUDGET_FILES` stays, because no new JS file is added. `gfx2d.js` (792 lines) and `gfx-webgl.js` (872) stay below 1,100.

New checks:
1. Three conformance cases (≤ 80 lines each, interpreter vs Wasm), which also prove determinism:
   - `particle_basics`: create, rate, burst, counts over N updates, error 5 and error 7 with `Try`/`Catch` showing `e.Line` = the user's line;
   - `particle_world`: wind, attractor, ground, wall, bounce/stick/die, OnDeath/OnHit counts;
   - `particle_presets`: each preset for 60 frames, printing counts.
2. One headless Node check in `scripts/wasbas/test-media-unit.mjs`: `draw_particle` returns 0, or 5 for a bad image, frame or blend.
3. One check on both devices: extend `TestWasBasGfxDevicesBrowser` (`internal/server/wasbas_gfx_devices_browser_test.go:51-110`, webgl2 and 2d). It counts tinted additive pixels and checks that a later `Rect` still draws with normal blend.
4. The demo golden. `npm run test:wasbas` replays it in Node and compares stdout and `expect.log` with the Go golden (`scripts/test-wasbas.mjs:220-288`).

## 7. Handbook and docs

- A new chapter `documentation/wasbas-manual/en/54-particles.md`, listed in part III after `27-camera` in `manual.json`. It covers concepts, the frame loop, layering, presets, zones, collision, sub-emitters, performance tips and determinism.
- 28 reference entries in `ref/c.md`, `d.md`, `f.md`, `m.md`, `p.md` and `u.md`, in the style of `Polygon` (`ref/p.md:501`: "*Sub*" plus a `syntax` block).
- An F1 topic `particles` in `reference/topics_lang.go` that lists all 28 names as Keywords, like `devices` (330-366).

DocDE and `TestCoverage` do not apply. Prelude procedures are not in `builtins.All`, and `PreludeNames` covers only classes and types (`manual/run.go:403-429`). The entries are written anyway.

`documentation/wasbas.md` updates:
- the prelude module list (381-387);
- the new row with its index (see 3.6) and its meaning;
- the command-log note (309-313);
- the CallerLines rule next to the prelude error text (386, 465).

Run `npm run build:wasbas-manual -- --no-pdf` while working, and the PDF build once at the end.

## 8. Showcase demo: "Volcano Night" (id `volcano`, gallery entry: the next free number at execution time, 59 if the speech demo 58 lands first)

The demo uses procedural art only, with no external assets. It has two or three `.bas` files of at most 300 lines each (scene, effects, main), category graphics, `meta.json` in en and de, and a regenerated `gallery.zip`.

The scene is a night island under a moon and stars, with a dark sea that reflects the lava glow. The camera pans slowly. Layers, back to front:
- **Smoke plume:** smoke with normal blend, bent by a gusting wind zone (`ParticleZoneForce` over time).
- **Lava fountain:** fire, embers, and lava blobs whose 4-frame sheet (`CreateImage`/`SetPixel`, `ParticleFrames`) cools from yellow to crust. The blobs bounce and stick on the slope walls.
- **Rain:** aligned streaks that die on the ground and on the rock walls. The OnHit link fires a splash emitter.
- **Fireworks:** a rocket whose OnDeath fires a burst, whose OnDeath fires a crackle (sub-emitter chain with inherited velocity).
- **Fireflies:** around a lantern attractor. The mouse is a repeller (`MoveParticleZone`).

Controls: a click (or F) launches a firework with `ParticleBurstAt`. Space triggers an eruption: an explosion plus camera shake. D raises the storm density four times, up to about 20,000 particles.

A HUD after `CameraOff` shows `ParticleCount` and fps. The demo prewarms 120 updates at the start.

The golden uses `expect.json` key events (F and Space) so headless runs cover the bursts and the chain. Values that feed the engine or the logged draws avoid `Sin`/`Cos`/`Atn`/`Exp`/`Log` (exact maths: linear pans, triangle waves), and the demo never calls `Rnd`.

Screenshot review gets its own part. A rod harness, like the gfx-devices browser test, shoots fixed frames on `?gfx=webgl2` and `?gfx=2d` into `WASBAS_SHOTS_DIR`: calm, eruption, firework, storm. A reviewer judges them against "mindblowing" and the fixes are applied. At most two rounds.

## 9. Parts and order

1. **P1 Foundation (8 tasks):**
   - the CallerLines generalization plus its `stmtVal` audit (2 tasks);
   - the registry row, Idx constant and `host_test` pin;
   - the `__PartDraw` intrinsic;
   - the Go model and the interp branch;
   - WebGL2 textures, the `begin` override and the `particle` method;
   - the Canvas2D tint cache and style restore;
   - the headless def, the Node check and the 23 → 24 pin.
2. **P2 Engine core (8 tasks):**
   - the module skeleton, registration and `prelude_test`;
   - handles, limits and errors;
   - the RNG and polynomials;
   - spawning (rate, bursts, shapes, path);
   - the update step (motion, drag, spin, kill);
   - the lookup table, blend, frames and draw;
   - `particle_basics` plus the both-device browser check;
   - the one measurement.
3. **P3 Full package (5 tasks):** zones; collision; sub-emitter queue; presets; `particle_world` plus `particle_presets`.
4. **P4 Handbook and docs (5 tasks):** the chapter and `manual.json`; the reference entries; the F1 topic; `wasbas.md` and AGENTS.md; the builds including the PDF.
5. **P5 Showcase demo (6 tasks):** scene art; effect wiring; interaction and HUD; goldens, `wantDemos` and `gallery.zip`; screenshot review on both devices (up to 2 rounds).

P4 and P5 can run in parallel after P3. The total is about 32 tasks.

## 10. Risks and open questions

- **CallerLines touches lowering for every prelude error path.** Mitigations: the audit of `stmtVal()` uses, the existing `exc_line_prelude` and thread conformance cases, and the new `particle_basics` case.
- **Cross-engine drift.** Any host maths in the engine breaks the goldens. The prelude must stay free of `Sin`/`Cos`/`Atn`/`Exp`/`Log`/`Rnd`; the plan adds a grep line to the P2 review.
- **L1 step budget.** If the demo exceeds 60M steps, lower the headless density (fewer prewarm frames, a lower base rate) rather than raising the cap.
- **Canvas2D speed.** Accepted, with graceful degradation; the demo is tuned for WebGL2.
- **Wall tunnelling** for thin walls (documented; the dt cap bounds it).
- **Resolved at approval:**
  - (a) `ParticleLook` and `ParticleFade` also recolour live particles (one lookup table per emitter). This differs from the 3D emitter and is documented in the chapter and in the reference entries of both calls.
  - (b) The built-in streak is `image = -1`. It is documented, with no named constant.
  - (c) `draw_particle` gets no public builtin.
  - (d) dt is capped at 0.1 without sub-stepping.

## 11. Coordination with the speech work

The Phonon speech session runs in parallel with this work. It touches `registry.go`, `host_test.go`, `js_sync_test.go`, `examples_test.go`, AGENTS.md, `documentation/wasbas.md` and `gallery.zip`. Its P1 edits are uncommitted in `host_test.go`, `js_sync_test.go` and `registry.go`, and it appends the `wb_tts` rows 351–361.

Plans for this work do not hard-code registry indices, row counts or demo numbers. They read them from the live state when they run. The particle row takes the next free index after the last row in HEAD, and the host_test row count rises by one from its live value. The particle demo takes the next free gallery number, and `wantDemos` and the AGENTS.md count rise by one from their live values.

Execution commits only its own hunks. It uses the temp-index helpers `commit-paths.sh` and `commit-hunks.mjs`, so that it does not commit the speech session's edits in the same files.
