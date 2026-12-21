# WasBas 2D particles — Part 2: engine core

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Write the core of the BASIC particle engine `internal/wasbas/prelude/particles.bas` and register it as the prelude module `particles` (CallerLines). The core covers emitters with handles, limits and catchable errors 5 and 7, the per-emitter minstd RNG with polynomial sine, cosine and atan2, spawning along the emitter path, the update step with the five P3 hook stubs, the 64-entry look table, blend, frames and drawing through `__PartDraw`. The part also adds the conformance case `particle_basics` and extends the both-device browser check, and it takes the one measurement (20,000 particles in Chrome plus the L1 step costs).

**Architecture:**
- One file, `particles.bas`, with the 14 fixed sections of Part 0 §8.1. P2-1 writes every section banner, both classes (byte-exact Part 0 §8.3), the 28 public procedures, every private helper signature, the five hooks (byte-exact Part 0 §8.7) and the eleven P3 public stubs. P2-2 … P2-6 replace only P2-owned stubs, and each of them uses the stub text as its Old block.
- State lives in `__PtWorld` (`Dim __pt`, which stays `Nothing` until first use) and in one `__PtEmitter` per emitter (struct-of-arrays). The hot loops (`__PtStep`, `__PtDraw`) alias the field arrays into locals. Arrays are shared references (`internal/wasbas/AGENTS.md:46`).
- Every error goes through `__PtFail(n)` (D3). Contract A (P1) makes errors report the user's line. Range checks go through `__PtCheck`, which also rejects NaN.
- The code uses exact maths only (D13). Each task runs the two Part 0 §12.5 greps.
- Tests stay lean, as Part 0 §10.1 lists them:
  - `TestModulesCompile` after each task;
  - one throwaway L1 program per task in `C:/disposable/wasbas/particles2d/scratch/` (never committed);
  - `particle_basics` (Go L0/L1/L2 and Node);
  - the extended `TestWasBasGfxDevicesBrowser`;
  - `npm run test:wasbas`.

**Tech Stack:**
- BASIC (the WasBas prelude dialect).
- Go 1.27 tests: `prelude`, `conformance`, and `internal/server` rod browser tests.
- `go run ./cmd/wasbas-dev run` for L1 scratch runs.
- Node (`npm run test:wasbas`).
- Git Bash.

**Files:**
- `internal/wasbas/prelude/particles.bas` (new): the engine core (P2-1 … P2-6). P3 fills the hooks and the stubs.
- `internal/wasbas/prelude/prelude.go`: `//go:embed particles.bas`, `particlesText` and the `particles` entry with `CallerLines: true` (P2-1).
- `internal/wasbas/prelude/prelude_test.go`: `uses["particles"]` for `TestModulesCompile` (P2-1).
- `internal/wasbas/conformance/conformance.go`: the prefix `"particle_"` (P2-7).
- `internal/wasbas/testdata/conformance/particle_basics.bas` and `particle_basics.out` (new): the core conformance case (P2-7).
- `internal/server/wasbas_gfx_devices_browser_test.go`: the particle block, the yellow Rect and the cyan and yellow thresholds (P2-7).
- `internal/server/wasbas_graphics_browser_test.go`: the `wbgfxShot.Cyan` and `.Yellow` counters in `wbgfxShoot` (P2-7).
- `internal/server/wasbas_particles_measure_browser_test.go`: a temporary gated harness. It is created, run once and deleted in P2-8, and never committed.
- `C:/disposable/wasbas/particles2d/scratch/*` (outside the repo): throwaway programs, wanted outputs and one helper script (P2-2 … P2-8).
- `C:/disposable/wasbas/particles2d/MEASURE.md` (outside the repo): the one measurement (P2-8).
---

## Part 0 change requests

None. The plan reads three Part 0 phrases literally where BASIC syntax needs it (see the notes for the coordinator):
- the browser program declares `Dim fx = CreateParticles(400)`;
- `UpdateParticles -2` is written `UpdateParticles(-2)`;
- the P2-1 stub of `CreateParticles` already calls `__PtCheck(max, 1, __PT_MAXN)`, so `TestModulesCompile` proves that `max` compiles as a value.

## Rules used by every task

- Run commands from the repository root. Every Git Bash call starts with `cd /c/Users/Andi/Documents/repo/AuraGo &&`.
- Agents (Part 0 §12.1):
  - maker-agent makes the edits and the Generate steps;
  - test-agent runs the test commands;
  - debug-agent investigates failures.
  - Run one combined review per batch. Stop only processes you started, by PID.
- Scratch programs live in `C:/disposable/wasbas/particles2d/scratch/`. Create that folder once with `mkdir -p /c/disposable/wasbas/particles2d/scratch`. Scratch files are never committed. Each one is compared with a `.want` file through `diff`.
- If `TestModulesCompile` prints a diagnostic for `particles.bas`, fix the named line by the rules of Part 0 §8.9: explicit `CInt(Int(...))`, no unused `Dim`, `Return` on every path, nothing passed ByRef twice. Re-run, and name the fix in the commit message.
- Callers of BASIC prelude procedures are not in the GitNexus index. The "impact" step of a `.bas` task therefore lists callers with `git grep` (Part 0 §12.3).
- Commit retries:
  - `commit-paths.sh` exit 1 means a race: wait 10 s and run the same line again, at most six times.
  - Exit 3 means nothing was committed: check that the edits were saved.
  - Never push. Never stage in the shared index.

---

### Task P2-1: Skeleton, registration and `uses["particles"]`

**Files:**
- Create: `internal/wasbas/prelude/particles.bas`
- Modify: `internal/wasbas/prelude/prelude.go`, `internal/wasbas/prelude/prelude_test.go`
- Test: `internal/wasbas/prelude/prelude_test.go` (`TestModulesCompile`)

- [ ] **Step 1: Check the shared files and the new path**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/prelude/prelude.go internal/wasbas/prelude/prelude_test.go && test ! -e internal/wasbas/prelude/particles.bas && echo free && grep -c "CallerLines" internal/wasbas/prelude/prelude.go
```

Expected: `free`, then a count of at least 2 (P1-1's field and the threads flag).
- If `git status` prints a line for either file, another session has hunks there. Go on, because the edits below are separate lines (Part 0 §2.3), and use the `commit-hunks.mjs` line of Step 8.
- If the count is 0, P1-1 has not landed: stop and report.

- [ ] **Step 2: Impact**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "Modules" --direction upstream --repo . && node .gitnexus/run.cjs impact "uses" --direction upstream --repo .
```

Expected: two reports. Copy each `risk` line verbatim into the task report.
- Both edits are data edits in the sense of Part 0 §12.3: one new table entry plus one new embed variable, and one new map entry.
- If a line says HIGH or CRITICAL (likely for `Modules`, which P1-1 also checked), report it to the coordinator and wait for the go-ahead before Step 3.
- If `uses` is ambiguous or UNKNOWN, confirm with `git grep -n "uses\[" -- internal/wasbas/prelude` that only `prelude_test.go` reads it.

- [ ] **Step 3: Write the failing test and register the module**

Edit: `internal/wasbas/prelude/prelude_test.go`

Old:
```go
	"llm": "If LlmLoad(\"local\") Then Print LlmGenerate(\"Hi!\")\nLlmUnload\n",
```

New:
```go
	"llm": "If LlmLoad(\"local\") Then Print LlmGenerate(\"Hi!\")\nLlmUnload\n",
	"particles": "Dim e As Integer = CreateParticles(500, 0)\n" +
		"ParticleRate e, 40, 1.5, 0.2\n" +
		"ParticleMotion e, 80, 270, 30, 0, 120, 0.3\n" +
		"ParticleShape e, \"circle\", 12, 6\n" +
		"ParticleLook e, &HFFFF00, &HFF0000, 8, 2, &HFF8000, 0.25\n" +
		"ParticleFade e, 1, 0, 0.1, 0.3\n" +
		"ParticleBlend e, 1\n" +
		"ParticleSpin e, -90, 90, False\n" +
		"ParticleDrag e, 0.5, 1\n" +
		"ParticleFrames e, 0, 0, 1\n" +
		"ParticlePosition e, 160, 120, True\n" +
		"ParticleBurst e, 20\n" +
		"ParticleBurstAt e, 10, 10, 5\n" +
		"Dim g As Integer = ParticleGround(200)\n" +
		"UpdateParticles 0.016\n" +
		"DrawParticles e\n" +
		"Print ParticleCount(e); ParticleCount(); g\n" +
		"FreeParticleZone g\n" +
		"FreeParticles e\n",
```

Edit: `internal/wasbas/prelude/prelude.go`

Old:
```go
//go:embed llm.bas
var llmText string
```

New:
```go
//go:embed llm.bas
var llmText string

//go:embed particles.bas
var particlesText string
```

Edit: `internal/wasbas/prelude/prelude.go`

Old:
```go
		{Name: "llm", Path: "@prelude/llm.bas", Text: llmText, Names: []string{"LlmLoad", "LlmStartLoad", "LlmReady", "LlmBusy", "LlmProgress", "LlmBackend", "LlmStart", "LlmGenerate", "LlmText", "LlmError", "LlmCancel", "LlmUnload"}},
```

New:
```go
		{Name: "llm", Path: "@prelude/llm.bas", Text: llmText, Names: []string{"LlmLoad", "LlmStartLoad", "LlmReady", "LlmBusy", "LlmProgress", "LlmBackend", "LlmStart", "LlmGenerate", "LlmText", "LlmError", "LlmCancel", "LlmUnload"}},
		{Name: "particles", Path: "@prelude/particles.bas", Text: particlesText, Names: []string{"CreateParticles", "FreeParticles", "ParticlePreset", "ParticleRate", "ParticleMotion", "ParticleShape", "ParticleLook", "ParticleFade", "ParticleBlend", "ParticleSpin", "ParticleDrag", "ParticleFrames", "ParticleCollide", "ParticleOnDeath", "ParticleOnHit", "ParticlePosition", "ParticleBurst", "ParticleBurstAt", "UpdateParticles", "DrawParticles", "ParticleCount", "ParticleWind", "ParticleAttractor", "ParticleGround", "ParticleWall", "MoveParticleZone", "ParticleZoneForce", "FreeParticleZone"}, CallerLines: true},
```

- [ ] **Step 4: Run the test and see it fail**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/prelude/... -count=1
```

Expected: FAIL in the setup. The output contains `pattern particles.bas: no matching files found`.

- [ ] **Step 5: Create the skeleton**

File: `internal/wasbas/prelude/particles.bas`
```basic
' particles.bas: the 2D particle engine of the prelude (particles design, Part 0 contract F).
' Emitters keep their particles in struct-of-arrays storage of fixed capacity. Zones, collision,
' sub-emitters and presets work on the same state. Each particle is drawn with the intrinsic
' __PartDraw, which is one wb_gfx.draw_particle call.
' The file uses exact maths only: + - * /, Sqr, Int, Fix, CInt, CLng, Abs, Min, Max, comparisons
' and Integer or Long Mod and \. It has no host trigonometry, no logarithms or exponentials, no
' power operator and no global random generator. Each emitter owns a minstd stream, and the sine,
' cosine and atan2 are polynomials, so the Go interpreter and Wasm agree bit for bit.
' Every error goes through __PtFail, so it is catchable. The module is CallerLines, so an error
' reports the statement of the user's call. The world __pt stays Nothing until the first use, so a
' program that only names a procedure gets no start-up code.

' ---- 2. Constants ----

Const __PT_MAXE As Integer = 256
Const __PT_MAXZ As Integer = 64
Const __PT_MAXCAP As Integer = 100000
Const __PT_MAXN As Integer = 20000
Const __PT_MAXQ As Integer = 4096
Const __PT_MAXSUB As Integer = 1000
Const __PT_GEN As Integer = 512
Const __PT_ZONE As Integer = 256
Const __PT_FRAME As Integer = 65535
Const __PT_STUCK As Integer = 65536
Const __PT_KILL As Integer = 131072
Const __PT_RAD As Double = 0.017453292519943295
Const __PT_DEG As Double = 57.29577951308232

' ---- 3. Classes ----

Private Class __PtEmitter
    Public id As Integer
    Public cap As Integer
    Public n As Integer
    Public px() As Double
    Public py() As Double
    Public vx() As Double
    Public vy() As Double
    Public age() As Double
    Public inv() As Double
    Public ang() As Double
    Public spin() As Double
    Public szk() As Double
    Public pf() As Integer
    Public seed As Long
    Public x As Double
    Public y As Double
    Public lx As Double
    Public ly As Double
    Public acc As Double
    Public rate As Double
    Public life As Double
    Public lifeSpread As Double
    Public speed As Double
    Public heading As Double
    Public spread As Double
    Public speedSpread As Double
    Public gx As Double
    Public gy As Double
    Public shape As Integer
    Public shapeW As Double
    Public shapeH As Double
    Public spinMin As Double
    Public spinMax As Double
    Public spinOn As Boolean
    Public align As Boolean
    Public drag As Double
    Public zf As Double
    Public image As Integer
    Public frames As Integer
    Public f0 As Integer
    Public f1 As Integer
    Public loops As Integer
    Public c0 As Integer
    Public c1 As Integer
    Public cMid As Integer
    Public s0 As Double
    Public s1 As Double
    Public sizeSpread As Double
    Public a0 As Double
    Public a1 As Double
    Public fadeIn As Double
    Public fadeOut As Double
    Public blend As Integer
    Public lc() As Integer
    Public la() As Double
    Public collide As Integer
    Public bounce As Double
    Public friction As Double
    Public deathT As Integer
    Public deathN As Integer
    Public deathInh As Double
    Public hitT As Integer
    Public hitN As Integer
    Public hitInh As Double

    Sub New(handle As Integer, capacity As Integer, img As Integer, frameCount As Integer)
        ' P2-2 fills this constructor: arrays of capacity, the defaults of section 8.8, the seed, __PtLut(Me).
    End Sub
End Class

Private Class __PtWorld
    Public em() As __PtEmitter
    Public egen() As Integer
    Public eord() As Integer
    Public ecount As Integer
    Public capUsed As Integer
    Public zkind() As Integer
    Public zgen() As Integer
    Public zx() As Double
    Public zy() As Double
    Public zw() As Double
    Public zh() As Double
    Public zfx() As Double
    Public zfy() As Double
    Public zcount As Integer
    Public nforce As Integer
    Public nsolid As Integer
    Public qt() As Integer
    Public qn() As Integer
    Public qx() As Double
    Public qy() As Double
    Public qvx() As Double
    Public qvy() As Double
    Public qlen As Integer
    Public ox() As Double
    Public oy() As Double

    Sub New()
        ReDim em(__PT_MAXE - 1)
        ReDim egen(__PT_MAXE - 1)
        ReDim eord(__PT_MAXE - 1)
        ReDim zkind(__PT_MAXZ - 1)
        ReDim zgen(__PT_MAXZ - 1)
        ReDim zx(__PT_MAXZ - 1)
        ReDim zy(__PT_MAXZ - 1)
        ReDim zw(__PT_MAXZ - 1)
        ReDim zh(__PT_MAXZ - 1)
        ReDim zfx(__PT_MAXZ - 1)
        ReDim zfy(__PT_MAXZ - 1)
        ReDim qt(__PT_MAXQ - 1)
        ReDim qn(__PT_MAXQ - 1)
        ReDim qx(__PT_MAXQ - 1)
        ReDim qy(__PT_MAXQ - 1)
        ReDim qvx(__PT_MAXQ - 1)
        ReDim qvy(__PT_MAXQ - 1)
        ReDim ox(__PT_MAXN - 1)
        ReDim oy(__PT_MAXN - 1)
    End Sub
End Class

' ---- 4. Module state, handles and errors ----

Dim __pt As __PtWorld

' __PtW returns the world and creates it on first use.
Private Function __PtW() As __PtWorld
    Return Nothing
End Function

' __PtHandle encodes a handle: gen * __PT_GEN + band + slot + 1, band 0 for emitters and __PT_ZONE for zones.
Private Function __PtHandle(gen As Integer, band As Integer, slot As Integer) As Integer
    Return 0
End Function

' __PtFind returns the emitter of a live emitter handle and Nothing for anything else. It never raises.
Private Function __PtFind(h As Integer) As __PtEmitter
    Return Nothing
End Function

' __PtEm returns the emitter of a live emitter handle and raises error 5 for anything else.
Private Function __PtEm(h As Integer) As __PtEmitter
    Return Nothing
End Function

' __PtZone returns the slot 0..63 of a live zone handle and raises error 5 for anything else.
Private Function __PtZone(h As Integer) As Integer
    Return 0
End Function

' __PtFail raises error n. The number is a parameter, so even 7 stays catchable (Part 0 D3).
Private Sub __PtFail(n As Integer)
    __Raise(n)
End Sub

' __PtCheck raises error 5 unless lo <= v <= hi. NaN fails.
Private Sub __PtCheck(v As Double, lo As Double, hi As Double)
End Sub

' ---- 5. RNG and maths ----

' __PtRnd advances the emitter's minstd stream and returns a value in (0, 1).
Private Function __PtRnd(m As __PtEmitter) As Double
    Return 0
End Function

' __PtRndS returns a value in (-1, 1) from the emitter's stream.
Private Function __PtRndS(m As __PtEmitter) As Double
    Return 0
End Function

' __PtSinCos sets s and c to the sine and cosine of deg degrees: quadrant reduction, then Taylor
' polynomials up to the 11th and 12th power on plus or minus 45 degrees.
Private Sub __PtSinCos(deg As Double, ByRef s As Double, ByRef c As Double)
End Sub

' __PtAtan2 returns the direction of (x, y) in degrees, in (-180, 180], and 0 for (0, 0): octant
' reduction, then a Taylor polynomial up to the 11th power.
Private Function __PtAtan2(y As Double, x As Double) As Double
    Return 0
End Function

' ---- 6. Public emitter procedures ----

' CreateParticles makes an emitter for up to max particles of image (0 soft dot, -1 streak, else a live image).
Public Function CreateParticles(max As Integer, Optional image As Integer = 0) As Integer
    __PtCheck(max, 1, __PT_MAXN)
    Return 0
End Function

' FreeParticles drops an emitter and its particles; the handle becomes invalid.
Public Sub FreeParticles(e As Integer)
End Sub

Public Function ParticlePreset(name As String, x As Double, y As Double, Optional scale As Double = 1) As Integer
    __PtFail(5)
    Return 0
End Function

' ParticleRate sets the spawn rate per second and the life in seconds with its relative spread.
Public Sub ParticleRate(e As Integer, perSecond As Double, Optional life As Double = 1, Optional lifeSpread As Double = 0)
End Sub

' ParticleMotion sets speed, direction (degrees, 270 is up), half-angle spread, gravity and the speed spread.
Public Sub ParticleMotion(e As Integer, speed As Double, direction As Double, spread As Double, gravityX As Double, gravityY As Double, Optional speedSpread As Double = 0.2)
End Sub

' ParticleShape sets the spawn area: point, line, circle (radii width, height), ring or rect.
Public Sub ParticleShape(e As Integer, shape As String, Optional width As Double = 0, Optional height As Double = 0)
End Sub

' ParticleLook sets the colours and drawn widths over the life and rebuilds the look table.
Public Sub ParticleLook(e As Integer, startColor As Integer, endColor As Integer, startSize As Double, endSize As Double, Optional midColor As Integer = -1, Optional sizeSpread As Double = 0)
End Sub

' ParticleFade sets the alpha over the life with fade-in and fade-out fractions and rebuilds the look table.
Public Sub ParticleFade(e As Integer, startAlpha As Double, endAlpha As Double, Optional fadeIn As Double = 0.1, Optional fadeOut As Double = 0.2)
End Sub

' ParticleBlend sets the blend of the emitter's draws: 0 normal, 1 add, 2 multiply.
Public Sub ParticleBlend(e As Integer, mode As Integer)
End Sub

' ParticleSpin gives new particles a random start angle and a turn rate in [minSpin, maxSpin] degrees per
' second; align draws each particle along its velocity instead.
Public Sub ParticleSpin(e As Integer, minSpin As Double, maxSpin As Double, Optional align As Boolean = False)
End Sub

' ParticleDrag sets the drag (velocity times 1 / (1 + drag * dt) per update) and the zone factor.
Public Sub ParticleDrag(e As Integer, drag As Double, Optional zoneFactor As Double = 1)
End Sub

' ParticleFrames steps the image frames first..last over the life, loops times; loops 0 keeps one random frame.
Public Sub ParticleFrames(e As Integer, first As Integer, last As Integer, Optional loops As Integer = 1)
End Sub

Public Sub ParticleCollide(e As Integer, mode As String, Optional bounce As Double = 0.4, Optional friction As Double = 0.2)
    __PtFail(5)
End Sub

Public Sub ParticleOnDeath(e As Integer, target As Integer, count As Integer, Optional inherit As Double = 0)
    __PtFail(5)
End Sub

Public Sub ParticleOnHit(e As Integer, target As Integer, count As Integer, Optional inherit As Double = 0)
    __PtFail(5)
End Sub

' ParticlePosition moves the emitter; rate spawns follow the path unless jump is set.
Public Sub ParticlePosition(e As Integer, x As Double, y As Double, Optional jump As Boolean = False)
End Sub

' ParticleBurst spawns count particles at the emitter; those beyond the free room are dropped.
Public Sub ParticleBurst(e As Integer, count As Integer)
End Sub

' ParticleBurstAt spawns count particles around x, y without moving the emitter.
Public Sub ParticleBurstAt(e As Integer, x As Double, y As Double, count As Integer)
End Sub

' UpdateParticles advances every emitter by dt seconds (-1 uses DeltaTime; capped at 0.1), then runs the
' queued sub-emitter bursts.
Public Sub UpdateParticles(Optional dt As Double = -1)
End Sub

' DrawParticles draws emitter e, or all emitters in creation order for e = 0.
Public Sub DrawParticles(Optional e As Integer = 0)
End Sub

' ParticleCount returns the live particles of emitter e, or of all emitters for e = 0.
Public Function ParticleCount(Optional e As Integer = 0) As Integer
    Return 0
End Function

' ---- 7. Spawning ----

' __PtSpawn appends one particle when there is room: it is placed by the shape around x, y, moves by speed,
' direction and spread plus ivx, ivy, and is advanced by pre seconds. Each statement draws at most one random
' number, so the order of the draws is fixed: shape, direction, speed, life, spin (two), frame, size.
Private Sub __PtSpawn(m As __PtEmitter, x As Double, y As Double, ivx As Double, ivy As Double, pre As Double)
End Sub

' __PtBurst spawns count particles around x, y with the inherited velocity ivx, ivy. Particles beyond the free
' room are dropped.
Private Sub __PtBurst(m As __PtEmitter, x As Double, y As Double, count As Integer, ivx As Double, ivy As Double)
End Sub

' __PtEmitRate spawns rate * dt particles along the path from (lx, ly) to (x, y); the fraction carries over in
' acc. Each particle starts at its point of the path and is advanced by the rest of the frame.
Private Sub __PtEmitRate(m As __PtEmitter, dt As Double)
End Sub

' ---- 8. Update step ----

' __PtStep advances one emitter by dt in the order of Part 0 section 8.6: rate spawns, zone forces, integration,
' collision, then the kill pass (swap-remove for blend 1, stable compaction for blends 0 and 2).
Private Sub __PtStep(w As __PtWorld, m As __PtEmitter, dt As Double)
End Sub

' ---- 9. Look table and drawing ----

' __PtLut fills the 64-entry look table. Entry k holds the colour and alpha at t = k / 63 of the life: the colour
' goes from c0 over cMid (when set) to c1 with each channel rounded, the alpha from a0 to a1 times the fade ramps.
Private Sub __PtLut(m As __PtEmitter)
End Sub

' __PtDraw draws the live particles of m in storage order with the look table entry at t * 64, the width
' (s0 + (s1 - s0) * t) * szk, the angle (or the velocity direction with align) and the frame.
Private Sub __PtDraw(m As __PtEmitter)
End Sub

' ---- 10. Hooks filled by P3 ----

' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtZones(w As __PtWorld, m As __PtEmitter, dt As Double, count As Integer)
End Sub

' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtCollide(w As __PtWorld, m As __PtEmitter, dt As Double, count As Integer)
End Sub

' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtDied(w As __PtWorld, m As __PtEmitter, i As Integer)
End Sub

' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtQueue(w As __PtWorld, target As Integer, count As Integer, x As Double, y As Double, ivx As Double, ivy As Double)
End Sub

' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtRunEvents(w As __PtWorld)
    w.qlen = 0
End Sub

' ---- 11. Public zone procedures ----

Public Function ParticleWind(forceX As Double, forceY As Double, Optional x As Double = 0, Optional y As Double = 0, Optional width As Double = 0, Optional height As Double = 0) As Integer
    __PtFail(5)
    Return 0
End Function

Public Function ParticleAttractor(x As Double, y As Double, radius As Double, strength As Double) As Integer
    __PtFail(5)
    Return 0
End Function

Public Function ParticleGround(y As Double) As Integer
    __PtFail(5)
    Return 0
End Function

Public Function ParticleWall(x As Double, y As Double, width As Double, height As Double) As Integer
    __PtFail(5)
    Return 0
End Function

Public Sub MoveParticleZone(z As Integer, x As Double, y As Double)
    __PtFail(5)
End Sub

Public Sub ParticleZoneForce(z As Integer, forceX As Double, Optional forceY As Double = 0)
    __PtFail(5)
End Sub

Public Sub FreeParticleZone(z As Integer)
    __PtFail(5)
End Sub

' ---- 12. Collision helpers ----

' ---- 13. Sub-emitter queue ----

' ---- 14. Presets ----
```

- [ ] **Step 6: Run the test, the format check, the maths greps and the line count**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/prelude/... -count=1 && gofmt -l internal/wasbas/prelude/prelude.go internal/wasbas/prelude/prelude_test.go && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/prelude/particles.bas; grep -nE "^[^']*\^" internal/wasbas/prelude/particles.bas; wc -l internal/wasbas/prelude/particles.bas
```

Expected:
- `ok  	aurago/internal/wasbas/prelude`.
- Nothing from `gofmt -l` and nothing from either grep.
- About 400 lines from `wc -l`.
- `TestModulesCompile` passing proves four things:
  - all 28 `Public` declarations exist;
  - the module is included under `@prelude/particles`;
  - there are zero diagnostics;
  - the parameter `max` compiles as a value, because the stub reads it.
- Verified by the coordinator on 2026-12-21: a probe compile and run (`go run ./cmd/wasbas-dev run`) accepts `max` as a parameter name. Inside that function the name shadows the builtin `Max()`, so the body of `CreateParticles` must not call `Max()`; it does not. No fallback rename is needed.

- [ ] **Step 7: Change analysis**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected:
- The changes of this task show up for `prelude.go`, `prelude_test.go` and possibly `particles.bas` (GitNexus may not index `.bas` files). Other sessions' files may appear.
- If the output says `partial: true` or `truncated: true`, run it again.

- [ ] **Step 8: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "feat(wasbas): add the particles prelude module skeleton" -- internal/wasbas/prelude/particles.bas internal/wasbas/prelude/prelude.go internal/wasbas/prelude/prelude_test.go
```

Expected: a one-line log with the three files.
- If Step 1 showed foreign hunks in `prelude.go` or `prelude_test.go`, use this instead, and list only the files with foreign hunks after `--partial`:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node C:/disposable/wasbas/commit-hunks.mjs -m "feat(wasbas): add the particles prelude module skeleton" --match "particles|Particle" --partial internal/wasbas/prelude/prelude.go internal/wasbas/prelude/prelude_test.go --whole internal/wasbas/prelude/particles.bas
```

Expected: a one-line log. Exit 1 means retry; exit 3 means the regex matched no hunk.

---

### Task P2-2: Handles, limits and errors; the emitter constructor; Create, Free and Count

**Files:**
- Modify: `internal/wasbas/prelude/particles.bas`
- Test: `C:/disposable/wasbas/particles2d/scratch/p2-2.bas` with `p2-2.want` (throwaway, not committed), plus `TestModulesCompile`

- [ ] **Step 1: Impact (BASIC) and file state**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/prelude/particles.bas && git grep -n -E "__PtW\(|__PtHandle\(|__PtFind\(|__PtEm\(|__PtZone\(|__PtCheck\(|CreateParticles\(|FreeParticles\(|ParticleCount\(|Sub New\(handle" -- internal/wasbas/prelude/particles.bas
```

Expected: no status line. The grep lists the declarations and one call (`__PtCheck(max, 1, __PT_MAXN)` in the `CreateParticles` stub). Report the list as the impact result.

- [ ] **Step 2: Write the scratch test**

File: `C:/disposable/wasbas/particles2d/scratch/p2-2.bas`
```basic
' p2-2: handles, generations, the limits and the errors of the particle engine (scratch, not committed)
Dim a As Integer = CreateParticles(10)
Dim b As Integer = CreateParticles(10)
Print "handles " & a & " " & b & " " & ParticleCount(a) & " " & ParticleCount()
FreeParticles a
Dim c As Integer = CreateParticles(10)
Print "reuse " & c
Try
    FreeParticles a
Catch e As RuntimeError
    Print "freed " & e.Number & " " & e.Line
End Try
Try
    Dim d As Integer = CreateParticles(0)
    Print d
Catch e As RuntimeError
    Print "range " & e.Number & " " & e.Line
End Try
Try
    Dim d2 As Integer = CreateParticles(10, 99)
    Print d2
Catch e As RuntimeError
    Print "image " & e.Number & " " & e.Line
End Try
FreeParticles b
FreeParticles c
Dim big(5) As Integer
Dim i As Integer
Try
    For i = 0 To 5
        big(i) = CreateParticles(20000)
    Next
Catch e As RuntimeError
    Print "capacity " & e.Number & " " & e.Line & " " & i
End Try
For i = 0 To 4
    FreeParticles big(i)
Next
Dim many(256) As Integer
Try
    For i = 0 To 256
        many(i) = CreateParticles(1)
    Next
Catch e As RuntimeError
    Print "emitters " & e.Number & " " & e.Line & " " & i
End Try
Print "count " & ParticleCount() & " " & ParticleCount(many(0))
```

File: `C:/disposable/wasbas/particles2d/scratch/p2-2.want`
```text
handles 1 2 0 0
reuse 513
freed 5 9
range 5 14
image 5 20
capacity 7 31 5
emitters 7 42 256
count 0 0
```

How the expected values come about:
- Slot 0 has generation 1 after the first `FreeParticles`, so the reused handle is 1·512 + 0 + 1 = 513.
- Five emitters of 20,000 fill the 100,000 capacity, so `i = 5` raises 7.
- The 257th emitter (`i = 256`) raises 7.
- Each line number is the line of the user's call (contract A).

- [ ] **Step 3: Run the scratch test and see it fail**

```bash
mkdir -p /c/disposable/wasbas/particles2d/scratch && cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/scratch/p2-2.bas > C:/disposable/wasbas/particles2d/scratch/p2-2.got; diff C:/disposable/wasbas/particles2d/scratch/p2-2.want C:/disposable/wasbas/particles2d/scratch/p2-2.got && echo SAME
```

Expected: `diff` shows differences (the stubs give `handles 0 0 0 0` and raise nothing), and there is no `SAME`.

- [ ] **Step 4: Fill the constructor**

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
    Sub New(handle As Integer, capacity As Integer, img As Integer, frameCount As Integer)
        ' P2-2 fills this constructor: arrays of capacity, the defaults of section 8.8, the seed, __PtLut(Me).
    End Sub
```

New:
```basic
    Sub New(handle As Integer, capacity As Integer, img As Integer, frameCount As Integer)
        id = handle
        cap = capacity
        ReDim px(capacity - 1)
        ReDim py(capacity - 1)
        ReDim vx(capacity - 1)
        ReDim vy(capacity - 1)
        ReDim age(capacity - 1)
        ReDim inv(capacity - 1)
        ReDim ang(capacity - 1)
        ReDim spin(capacity - 1)
        ReDim szk(capacity - 1)
        ReDim pf(capacity - 1)
        ReDim lc(63)
        ReDim la(63)
        seed = (CLng(handle) * 16807) Mod 2147483647
        image = img
        frames = frameCount
        life = 1
        speed = 60
        speedSpread = 0.2
        heading = 270
        c0 = &HFFFFFF
        c1 = &HFFFFFF
        cMid = -1
        s0 = 8
        s1 = 8
        a0 = 1
        a1 = 1
        fadeIn = 0.1
        fadeOut = 0.2
        blend = 1
        zf = 1
        loops = 1
        bounce = 0.4
        friction = 0.2
        __PtLut(Me)
    End Sub
```

- [ ] **Step 5: Fill the state and handle helpers**

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Function __PtW() As __PtWorld
    Return Nothing
End Function
```

New:
```basic
Private Function __PtW() As __PtWorld
    If __pt Is Nothing Then __pt = New __PtWorld()
    Return __pt
End Function
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Function __PtHandle(gen As Integer, band As Integer, slot As Integer) As Integer
    Return 0
End Function
```

New:
```basic
Private Function __PtHandle(gen As Integer, band As Integer, slot As Integer) As Integer
    Return gen * __PT_GEN + band + slot + 1
End Function
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Function __PtFind(h As Integer) As __PtEmitter
    Return Nothing
End Function
```

New:
```basic
Private Function __PtFind(h As Integer) As __PtEmitter
    If h <= 0 OrElse __pt Is Nothing Then Return Nothing
    Dim r As Integer = (h - 1) Mod __PT_GEN
    If r >= __PT_MAXE Then Return Nothing
    If __pt.egen(r) <> (h - 1) \ __PT_GEN Then Return Nothing
    Return __pt.em(r)
End Function
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Function __PtEm(h As Integer) As __PtEmitter
    Return Nothing
End Function
```

New:
```basic
Private Function __PtEm(h As Integer) As __PtEmitter
    Dim m As __PtEmitter = __PtFind(h)
    If m Is Nothing Then __PtFail(5)
    Return m
End Function
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Function __PtZone(h As Integer) As Integer
    Return 0
End Function
```

New:
```basic
Private Function __PtZone(h As Integer) As Integer
    Dim r As Integer = -1
    If h > 0 AndAlso __pt IsNot Nothing Then r = (h - 1) Mod __PT_GEN
    If r >= __PT_ZONE AndAlso r < __PT_ZONE + __PT_MAXZ Then
        If __pt.zkind(r - __PT_ZONE) <> 0 AndAlso __pt.zgen(r - __PT_ZONE) = (h - 1) \ __PT_GEN Then Return r - __PT_ZONE
    End If
    __PtFail(5)
    Return -1
End Function
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Sub __PtCheck(v As Double, lo As Double, hi As Double)
End Sub
```

New:
```basic
Private Sub __PtCheck(v As Double, lo As Double, hi As Double)
    If Not (v >= lo AndAlso v <= hi) Then __PtFail(5)
End Sub
```

- [ ] **Step 6: Fill CreateParticles, FreeParticles and ParticleCount**

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Function CreateParticles(max As Integer, Optional image As Integer = 0) As Integer
    __PtCheck(max, 1, __PT_MAXN)
    Return 0
End Function
```

New:
```basic
Public Function CreateParticles(max As Integer, Optional image As Integer = 0) As Integer
    __PtCheck(max, 1, __PT_MAXN)
    Dim fc As Integer = 1
    If image <> 0 AndAlso image <> -1 Then fc = FrameCount(image)
    Dim w As __PtWorld = __PtW()
    If w.ecount >= __PT_MAXE OrElse w.capUsed + max > __PT_MAXCAP Then __PtFail(7)
    Dim s As Integer = 0
    Do While s < __PT_MAXE
        If w.em(s) Is Nothing AndAlso w.egen(s) < 4194303 Then Exit Do
        s += 1
    Loop
    If s >= __PT_MAXE Then __PtFail(7)
    Dim h As Integer = __PtHandle(w.egen(s), 0, s)
    w.em(s) = New __PtEmitter(h, max, image, fc)
    w.eord(w.ecount) = s
    w.ecount += 1
    w.capUsed += max
    Return h
End Function
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub FreeParticles(e As Integer)
End Sub
```

New:
```basic
Public Sub FreeParticles(e As Integer)
    Dim m As __PtEmitter = __PtEm(e)
    Dim w As __PtWorld = __PtW()
    Dim s As Integer = (e - 1) Mod __PT_GEN
    Dim j As Integer = 0
    Dim k As Integer
    w.em(s) = Nothing
    w.egen(s) = w.egen(s) + 1
    w.capUsed -= m.cap
    For k = 0 To w.ecount - 1
        If w.eord(k) <> s Then
            w.eord(j) = w.eord(k)
            j += 1
        End If
    Next
    w.ecount = j
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Function ParticleCount(Optional e As Integer = 0) As Integer
    Return 0
End Function
```

New:
```basic
Public Function ParticleCount(Optional e As Integer = 0) As Integer
    If e <> 0 Then Return __PtEm(e).n
    If __pt Is Nothing Then Return 0
    Dim total As Integer = 0
    Dim k As Integer
    For k = 0 To __pt.ecount - 1
        total += __pt.em(__pt.eord(k)).n
    Next
    Return total
End Function
```

- [ ] **Step 7: Run the scratch test, the prelude test and the maths greps**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/scratch/p2-2.bas > C:/disposable/wasbas/particles2d/scratch/p2-2.got; diff C:/disposable/wasbas/particles2d/scratch/p2-2.want C:/disposable/wasbas/particles2d/scratch/p2-2.got && echo SAME && go test ./internal/wasbas/prelude/... -count=1 && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/prelude/particles.bas; grep -nE "^[^']*\^" internal/wasbas/prelude/particles.bas; echo greps-done
```

Expected: `SAME`, then `ok  	aurago/internal/wasbas/prelude`, then only `greps-done`.

- [ ] **Step 8: Change analysis**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: no Go symbol of this task changed (`.bas` only). Other sessions' files may appear. Re-run on `partial: true` or `truncated: true`.

- [ ] **Step 9: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "feat(wasbas): particle emitter handles, limits and errors" -- internal/wasbas/prelude/particles.bas
```

Expected: a one-line log naming `particles.bas`.

---

### Task P2-3: RNG and polynomials

**Files:**
- Modify: `internal/wasbas/prelude/particles.bas`
- Test: `C:/disposable/wasbas/particles2d/scratch/p2-3-head.bas`, `p2-3.sh` and `p2-3.want` (throwaway). The script copies the two polynomial procedures out of `particles.bas`, without the `__` prefix that user programs may not use (WB2001, `sema/prelude.go:118-120`), and compares them with the host maths. The host maths is allowed in a scratch program only.

- [ ] **Step 1: Impact (BASIC) and file state**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/prelude/particles.bas && git grep -n -E "__PtRnd\(|__PtRndS\(|__PtSinCos\(|__PtAtan2\(" -- internal/wasbas/prelude/particles.bas
```

Expected: no status line. The grep lists only the four declarations, because no caller exists yet. Report the list.

- [ ] **Step 2: Write the scratch harness, the script and the wanted output**

File: `C:/disposable/wasbas/particles2d/scratch/p2-3-head.bas`
```basic
' p2-3: the engine polynomials against the host maths (scratch, not committed)
Const PT_RAD As Double = 0.017453292519943295
Const PT_DEG As Double = 57.29577951308232
Sub Check()
    Dim worst As Double = 0
    Dim aw As Double = 0
    Dim k As Integer
    Dim d As Double
    Dim s As Double
    Dim c As Double
    Dim want As Double
    For k = -2880 To 2880
        d = k * 0.25
        PtSinCos(d, s, c)
        worst = Max(worst, Max(Abs(s - Sin(d * PT_RAD)), Abs(c - Cos(d * PT_RAD))))
    Next
    For k = -719 To 720
        d = k * 0.5
        PtSinCos(d, s, c)
        want = d
        If want > 180 Then want = want - 360
        If want <= -180 Then want = want + 360
        aw = Max(aw, Abs(PtAtan2(3 * s, 3 * c) - want))
    Next
    Print "sincos " & (worst < 1e-10)
    Print "atan2 " & (aw < 0.0001) & " " & PtAtan2(0, 0) & " " & PtAtan2(0, -1) & " " & PtAtan2(-1, 0)
End Sub
Check()
```

File: `C:/disposable/wasbas/particles2d/scratch/p2-3.sh`
```bash
#!/usr/bin/env bash
# p2-3.sh builds p2-3.bas from the harness and the two polynomial procedures of particles.bas, renamed without
# the __ prefix that user programs may not use (WB2001), runs it at L1 and compares the output. Scratch only.
set -euo pipefail
cd /c/Users/Andi/Documents/repo/AuraGo
S=/c/disposable/wasbas/particles2d/scratch
{
  cat "$S/p2-3-head.bas"
  sed -n -e '/^Private Sub __PtSinCos(/,/^End Sub/p' -e '/^Private Function __PtAtan2(/,/^End Function/p' internal/wasbas/prelude/particles.bas | sed -e 's/^Private //' -e 's/__PT_/PT_/g' -e 's/__Pt/Pt/g'
} > "$S/p2-3.bas"
go run ./cmd/wasbas-dev run --level 1 "C:/disposable/wasbas/particles2d/scratch/p2-3.bas" > "$S/p2-3.got"
diff "$S/p2-3.want" "$S/p2-3.got" && echo SAME
```

File: `C:/disposable/wasbas/particles2d/scratch/p2-3.want`
```text
sincos True
atan2 True 0 180 -90
```

- [ ] **Step 3: Run the scratch test and see it fail**

```bash
bash /c/disposable/wasbas/particles2d/scratch/p2-3.sh
```

Expected: `diff` shows `sincos False` and `atan2 False 0 0 0`, because the stubs leave `s` and `c` at 0 and return 0. There is no `SAME`, and the exit status is 1.

- [ ] **Step 4: Fill the RNG**

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Function __PtRnd(m As __PtEmitter) As Double
    Return 0
End Function
```

New:
```basic
Private Function __PtRnd(m As __PtEmitter) As Double
    m.seed = (m.seed * 48271) Mod 2147483647
    Return m.seed / 2147483647.0
End Function
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Function __PtRndS(m As __PtEmitter) As Double
    Return 0
End Function
```

New:
```basic
Private Function __PtRndS(m As __PtEmitter) As Double
    Return 2 * __PtRnd(m) - 1
End Function
```

- [ ] **Step 5: Fill the polynomials**

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Sub __PtSinCos(deg As Double, ByRef s As Double, ByRef c As Double)
End Sub
```

New:
```basic
Private Sub __PtSinCos(deg As Double, ByRef s As Double, ByRef c As Double)
    Dim d As Double = deg - 360 * Int(deg / 360)
    If Not (d >= 0 AndAlso d < 360) Then d = 0
    Dim q As Double = Int(d / 90 + 0.5)
    Dim x As Double = (d - q * 90) * __PT_RAD
    Dim x2 As Double = x * x
    Dim sn As Double = x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72 * (1 - x2 / 110)))))
    Dim cs As Double = 1 - x2 / 2 * (1 - x2 / 12 * (1 - x2 / 30 * (1 - x2 / 56 * (1 - x2 / 90 * (1 - x2 / 132)))))
    Select Case CInt(q)
        Case 1
            s = cs
            c = -sn
        Case 2
            s = -sn
            c = -cs
        Case 3
            s = -cs
            c = sn
        Case Else
            s = sn
            c = cs
    End Select
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Function __PtAtan2(y As Double, x As Double) As Double
    Return 0
End Function
```

New:
```basic
Private Function __PtAtan2(y As Double, x As Double) As Double
    Dim ax As Double = Abs(x)
    Dim ay As Double = Abs(y)
    If ax = 0 AndAlso ay = 0 Then Return 0
    Dim steep As Boolean = ay > ax
    Dim t As Double
    If steep Then
        t = ax / ay
    Else
        t = ay / ax
    End If
    Dim b0 As Double = 0
    If t > 0.41421356237309503 Then
        t = (t - 1) / (t + 1)
        b0 = 45
    End If
    Dim t2 As Double = t * t
    Dim a As Double = b0 + __PT_DEG * t * (1 - t2 * (1 / 3.0 - t2 * (0.2 - t2 * (1 / 7.0 - t2 * (1 / 9.0 - t2 / 11)))))
    If steep Then a = 90 - a
    If x < 0 Then a = 180 - a
    If y < 0 Then a = -a
    Return a
End Function
```

The error bounds:
- sincos: the first omitted term at 45 degrees is below 1e-11.
- atan2: the reduced argument lies within [-0.172, 0.415], and the first omitted term is t^13/13, below 5e-5 degrees.

- [ ] **Step 6: Run the scratch test, the prelude test and the maths greps**

```bash
bash /c/disposable/wasbas/particles2d/scratch/p2-3.sh && cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/prelude/... -count=1 && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/prelude/particles.bas; grep -nE "^[^']*\^" internal/wasbas/prelude/particles.bas; echo greps-done
```

Expected: `SAME`, then `ok  	aurago/internal/wasbas/prelude`, then only `greps-done`.

- [ ] **Step 7: Change analysis**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: no Go symbol of this task. Re-run on `partial: true` or `truncated: true`.

- [ ] **Step 8: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "feat(wasbas): particle RNG and polynomial sine, cosine and atan2" -- internal/wasbas/prelude/particles.bas
```

Expected: a one-line log naming `particles.bas`.

---

### Task P2-4: Spawning, bursts and the emitter settings for motion, shape, spin and position

**Files:**
- Modify: `internal/wasbas/prelude/particles.bas`
- Test: `C:/disposable/wasbas/particles2d/scratch/p2-4.bas` with `p2-4.want` (throwaway), plus `TestModulesCompile`

- [ ] **Step 1: Impact (BASIC) and file state**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/prelude/particles.bas && git grep -n -E "__PtSpawn\(|__PtBurst\(|__PtEmitRate\(|ParticleRate\(|ParticleMotion\(|ParticleShape\(|ParticleSpin\(|ParticlePosition\(|ParticleBurst\(|ParticleBurstAt\(" -- internal/wasbas/prelude/particles.bas
```

Expected: no status line. The grep lists only the declarations. Report the list.

- [ ] **Step 2: Write the scratch test**

File: `C:/disposable/wasbas/particles2d/scratch/p2-4.bas`
```basic
' p2-4: spawning, bursts above the capacity, the setters and their range errors (scratch, not committed)
Dim a As Integer = CreateParticles(50)
ParticleMotion a, 100, 0, 45, 0, 0
ParticleShape a, "ring", 20
ParticleSpin a, -30, 30
ParticlePosition a, 100, 100, True
ParticleBurst a, 30
Print "burst " & ParticleCount(a)
ParticleBurstAt a, 0, 0, 40
Print "full " & ParticleCount(a)
Dim b As Integer = CreateParticles(10, -1)
ParticleShape b, "RECT", 8, 4
ParticleBurst b, 7
Print "b " & ParticleCount(b) & " " & ParticleCount()
Dim msg As String = ""
Try
    ParticleShape b, "blob"
Catch e As RuntimeError
    msg = msg & "shape" & e.Number & ":" & e.Line & " "
End Try
Try
    ParticleMotion b, 10, 0, 200, 0, 0
Catch e As RuntimeError
    msg = msg & "spread" & e.Number & ":" & e.Line & " "
End Try
Try
    ParticleSpin b, 10, -10
Catch e As RuntimeError
    msg = msg & "spin" & e.Number & ":" & e.Line & " "
End Try
Try
    ParticleRate b, 5, 0
Catch e As RuntimeError
    msg = msg & "life" & e.Number & ":" & e.Line & " "
End Try
Try
    ParticleBurst b, 20001
Catch e As RuntimeError
    msg = msg & "burst" & e.Number & ":" & e.Line
End Try
Print "errors " & msg
```

File: `C:/disposable/wasbas/particles2d/scratch/p2-4.want`
```text
burst 30
full 50
b 7 57
errors shape5:17 spread5:22 spin5:27 life5:32 burst5:37
```

How the expected values come about:
- The second burst of 40 meets 20 free slots, so 50 particles are live.
- The ring (height 0 means circle radius 20), the spin and the upper-case `"RECT"` exercise `__PtSinCos`, the spin draws and `LCase`.

- [ ] **Step 3: Run the scratch test and see it fail**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/scratch/p2-4.bas > C:/disposable/wasbas/particles2d/scratch/p2-4.got; diff C:/disposable/wasbas/particles2d/scratch/p2-4.want C:/disposable/wasbas/particles2d/scratch/p2-4.got && echo SAME
```

Expected: `diff` shows `burst 0` and an empty error list, and there is no `SAME`.

- [ ] **Step 4: Fill the spawning section**

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Sub __PtSpawn(m As __PtEmitter, x As Double, y As Double, ivx As Double, ivy As Double, pre As Double)
End Sub
```

New:
```basic
Private Sub __PtSpawn(m As __PtEmitter, x As Double, y As Double, ivx As Double, ivy As Double, pre As Double)
    Dim i As Integer = m.n
    If i >= m.cap Then Return
    Dim ox As Double = 0
    Dim oy As Double = 0
    Dim u As Double
    Dim sn As Double
    Dim cs As Double
    Select Case m.shape
        Case 1
            u = __PtRnd(m) - 0.5
            ox = u * m.shapeW
            oy = u * m.shapeH
        Case 2
            u = Sqr(__PtRnd(m))
            __PtSinCos(360 * __PtRnd(m), sn, cs)
            ox = u * cs * m.shapeW
            oy = u * sn * m.shapeH
        Case 3
            __PtSinCos(360 * __PtRnd(m), sn, cs)
            ox = cs * m.shapeW
            oy = sn * m.shapeH
        Case 4
            ox = (__PtRnd(m) - 0.5) * m.shapeW
            oy = (__PtRnd(m) - 0.5) * m.shapeH
    End Select
    __PtSinCos(m.heading + m.spread * __PtRndS(m), sn, cs)
    u = m.speed * (1 + m.speedSpread * __PtRndS(m))
    Dim vx As Double = cs * u + ivx
    Dim vy As Double = sn * u + ivy
    Dim lf As Double = m.life * (1 + m.lifeSpread * __PtRndS(m))
    If lf < 0.001 Then lf = 0.001
    Dim a As Double = 0
    Dim sw As Double = 0
    If m.spinOn Then
        a = 360 * __PtRnd(m)
        sw = m.spinMin + (m.spinMax - m.spinMin) * __PtRnd(m)
    End If
    Dim fr As Integer = m.f0
    If m.loops = 0 AndAlso m.f1 > m.f0 Then
        fr = m.f0 + CInt(Int(__PtRnd(m) * (m.f1 - m.f0 + 1)))
        If fr > m.f1 Then fr = m.f1
    End If
    m.px(i) = x + ox + vx * pre
    m.py(i) = y + oy + vy * pre
    m.vx(i) = vx
    m.vy(i) = vy
    m.age(i) = pre
    m.inv(i) = 1 / lf
    m.ang(i) = a + sw * pre
    m.spin(i) = sw
    m.szk(i) = 1 + m.sizeSpread * __PtRndS(m)
    m.pf(i) = fr
    m.n = i + 1
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Sub __PtBurst(m As __PtEmitter, x As Double, y As Double, count As Integer, ivx As Double, ivy As Double)
End Sub
```

New:
```basic
Private Sub __PtBurst(m As __PtEmitter, x As Double, y As Double, count As Integer, ivx As Double, ivy As Double)
    Dim todo As Integer = Min(count, m.cap - m.n)
    Dim k As Integer
    For k = 1 To todo
        __PtSpawn(m, x, y, ivx, ivy, 0)
    Next
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Sub __PtEmitRate(m As __PtEmitter, dt As Double)
End Sub
```

New:
```basic
Private Sub __PtEmitRate(m As __PtEmitter, dt As Double)
    Dim carry As Double = m.acc
    Dim total As Double = m.rate * dt
    Dim whole As Double
    Dim cnt As Integer
    Dim f As Double
    Dim k As Integer
    If total > 0 Then
        whole = Int(carry + total)
        m.acc = carry + total - whole
        cnt = m.cap - m.n
        If whole < cnt Then cnt = CInt(whole)
        For k = 1 To cnt
            f = (k - carry) / total
            __PtSpawn(m, m.lx + (m.x - m.lx) * f, m.ly + (m.y - m.ly) * f, 0, 0, (1 - f) * dt)
        Next
    End If
    m.lx = m.x
    m.ly = m.y
End Sub
```

- [ ] **Step 5: Fill the public setters and bursts**

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub ParticleRate(e As Integer, perSecond As Double, Optional life As Double = 1, Optional lifeSpread As Double = 0)
End Sub
```

New:
```basic
Public Sub ParticleRate(e As Integer, perSecond As Double, Optional life As Double = 1, Optional lifeSpread As Double = 0)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(perSecond, 0, 1e300)
    If Not (life > 0 AndAlso life <= 1e300) Then __PtFail(5)
    __PtCheck(lifeSpread, 0, 1)
    m.rate = perSecond
    m.life = life
    m.lifeSpread = lifeSpread
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub ParticleMotion(e As Integer, speed As Double, direction As Double, spread As Double, gravityX As Double, gravityY As Double, Optional speedSpread As Double = 0.2)
End Sub
```

New:
```basic
Public Sub ParticleMotion(e As Integer, speed As Double, direction As Double, spread As Double, gravityX As Double, gravityY As Double, Optional speedSpread As Double = 0.2)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(speed, 0, 1e300)
    __PtCheck(direction, -1e300, 1e300)
    __PtCheck(spread, 0, 180)
    __PtCheck(gravityX, -1e300, 1e300)
    __PtCheck(gravityY, -1e300, 1e300)
    __PtCheck(speedSpread, 0, 1)
    m.speed = speed
    m.heading = direction
    m.spread = spread
    m.gx = gravityX
    m.gy = gravityY
    m.speedSpread = speedSpread
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub ParticleShape(e As Integer, shape As String, Optional width As Double = 0, Optional height As Double = 0)
End Sub
```

New:
```basic
Public Sub ParticleShape(e As Integer, shape As String, Optional width As Double = 0, Optional height As Double = 0)
    Dim m As __PtEmitter = __PtEm(e)
    Dim code As Integer = 0
    Select Case LCase(shape)
        Case "point"
            code = 0
        Case "line"
            code = 1
        Case "circle"
            code = 2
        Case "ring"
            code = 3
        Case "rect"
            code = 4
        Case Else
            __PtFail(5)
    End Select
    __PtCheck(width, 0, 1e300)
    __PtCheck(height, 0, 1e300)
    m.shape = code
    m.shapeW = width
    m.shapeH = height
    If code >= 2 AndAlso code <= 3 AndAlso height = 0 Then m.shapeH = width
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub ParticleSpin(e As Integer, minSpin As Double, maxSpin As Double, Optional align As Boolean = False)
End Sub
```

New:
```basic
Public Sub ParticleSpin(e As Integer, minSpin As Double, maxSpin As Double, Optional align As Boolean = False)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(minSpin, -1e300, 1e300)
    __PtCheck(maxSpin, minSpin, 1e300)
    m.spinMin = minSpin
    m.spinMax = maxSpin
    m.align = align
    m.spinOn = Not align
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub ParticlePosition(e As Integer, x As Double, y As Double, Optional jump As Boolean = False)
End Sub
```

New:
```basic
Public Sub ParticlePosition(e As Integer, x As Double, y As Double, Optional jump As Boolean = False)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(x, -1e300, 1e300)
    __PtCheck(y, -1e300, 1e300)
    m.x = x
    m.y = y
    If jump Then
        m.lx = x
        m.ly = y
    End If
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub ParticleBurst(e As Integer, count As Integer)
End Sub
```

New:
```basic
Public Sub ParticleBurst(e As Integer, count As Integer)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(count, 0, __PT_MAXN)
    __PtBurst(m, m.x, m.y, count, 0, 0)
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub ParticleBurstAt(e As Integer, x As Double, y As Double, count As Integer)
End Sub
```

New:
```basic
Public Sub ParticleBurstAt(e As Integer, x As Double, y As Double, count As Integer)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(x, -1e300, 1e300)
    __PtCheck(y, -1e300, 1e300)
    __PtCheck(count, 0, __PT_MAXN)
    __PtBurst(m, x, y, count, 0, 0)
End Sub
```

- [ ] **Step 6: Run the scratch test, the prelude test and the maths greps**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/scratch/p2-4.bas > C:/disposable/wasbas/particles2d/scratch/p2-4.got; diff C:/disposable/wasbas/particles2d/scratch/p2-4.want C:/disposable/wasbas/particles2d/scratch/p2-4.got && echo SAME && go test ./internal/wasbas/prelude/... -count=1 && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/prelude/particles.bas; grep -nE "^[^']*\^" internal/wasbas/prelude/particles.bas; echo greps-done
```

Expected: `SAME`, then `ok  	aurago/internal/wasbas/prelude`, then only `greps-done`.

- [ ] **Step 7: Change analysis**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: no Go symbol of this task. Re-run on `partial: true` or `truncated: true`.

- [ ] **Step 8: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "feat(wasbas): particle spawning, bursts and emitter motion settings" -- internal/wasbas/prelude/particles.bas
```

Expected: a one-line log naming `particles.bas`.

---

### Task P2-5: Update step with hook calls, kill pass and compaction; UpdateParticles; ParticleDrag

**Files:**
- Modify: `internal/wasbas/prelude/particles.bas`
- Test: `C:/disposable/wasbas/particles2d/scratch/p2-5.bas` with `p2-5.want` (throwaway), plus `TestModulesCompile`

- [ ] **Step 1: Impact (BASIC) and file state**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/prelude/particles.bas && git grep -n -E "__PtStep\(|UpdateParticles\(|ParticleDrag\(|__PtZones\(|__PtCollide\(|__PtDied\(|__PtRunEvents\(" -- internal/wasbas/prelude/particles.bas
```

Expected: no status line. The grep lists only the declarations. Report the list.

- [ ] **Step 2: Write the scratch test**

File: `C:/disposable/wasbas/particles2d/scratch/p2-5.bas`
```basic
' p2-5: the update order, ages, the dt cap and the dt and drag errors (scratch, not committed)
Dim a As Integer = CreateParticles(100)
ParticleRate a, 30, 0.12
Dim b As Integer = CreateParticles(50)
ParticleRate b, 0, 0.12
ParticleBurst b, 40
Dim k As Integer
For k = 1 To 5
    UpdateParticles 0.05
    Print "step " & k & " " & ParticleCount(a) & " " & ParticleCount(b)
Next
Dim c As Integer = CreateParticles(1000)
ParticleRate c, 100, 10
UpdateParticles 5
Print "cap " & ParticleCount(c)
UpdateParticles 0
Print "zero " & ParticleCount(c)
ParticleDrag c, 2, 0
Try
    UpdateParticles(-0.5)
Catch e As RuntimeError
    Print "dt " & e.Number & " " & e.Line
End Try
Try
    ParticleDrag c, -1
Catch e As RuntimeError
    Print "drag " & e.Number & " " & e.Line
End Try
UpdateParticles
Print "default " & ParticleCount(c)
```

File: `C:/disposable/wasbas/particles2d/scratch/p2-5.want`
```text
step 1 1 40
step 2 3 40
step 3 4 0
step 4 4 0
step 5 4 0
cap 10
zero 10
dt 5 20
drag 5 25
default 11
```

How the expected values come about:
- Emitter a: 30/s × 0.05 s gives exactly 1.5 per update. Per update, the carry gives 1, 2, 1, 2, 1 new particles.
- Their pre-advanced ages are 1/60 s, then 1/30 s and 0 s, and so on. A particle dies when age / 0.12 ≥ 1, which happens at 0.1667 s and 0.1333 s, so the counts are 1, 3, 4, 4, 4.
- Emitter b: the burst ages 0.05, 0.10 and 0.15 s, so it dies in update 3.
- `UpdateParticles 5` is capped at 0.1 s: 100/s × 0.1 s = 10 particles. `UpdateParticles 0` spawns nothing.
- The default dt is `DeltaTime()` = 1/60 s headless, so 1.67 more particles, which gives 1.

- [ ] **Step 3: Run the scratch test and see it fail**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/scratch/p2-5.bas > C:/disposable/wasbas/particles2d/scratch/p2-5.got; diff C:/disposable/wasbas/particles2d/scratch/p2-5.want C:/disposable/wasbas/particles2d/scratch/p2-5.got && echo SAME
```

Expected: `diff` shows `step 1 0 40` and missing error lines, and there is no `SAME`.

- [ ] **Step 4: Fill the update step**

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Sub __PtStep(w As __PtWorld, m As __PtEmitter, dt As Double)
End Sub
```

New:
```basic
Private Sub __PtStep(w As __PtWorld, m As __PtEmitter, dt As Double)
    Dim nOld As Integer = m.n
    __PtEmitRate(m, dt)
    If m.zf > 0 AndAlso w.nforce > 0 Then __PtZones(w, m, dt, nOld)
    Dim px() As Double = m.px
    Dim py() As Double = m.py
    Dim vx() As Double = m.vx
    Dim vy() As Double = m.vy
    Dim age() As Double = m.age
    Dim inv() As Double = m.inv
    Dim ang() As Double = m.ang
    Dim spin() As Double = m.spin
    Dim szk() As Double = m.szk
    Dim pf() As Integer = m.pf
    Dim ox() As Double = w.ox
    Dim oy() As Double = w.oy
    Dim solid As Boolean = m.collide <> 0 AndAlso w.nsolid > 0
    Dim turn As Boolean = m.spinOn
    Dim gdx As Double = m.gx * dt
    Dim gdy As Double = m.gy * dt
    Dim damp As Double = 1 / (1 + m.drag * dt)
    Dim i As Integer
    For i = 0 To nOld - 1
        If (pf(i) And __PT_STUCK) = 0 Then
            If solid Then
                ox(i) = px(i)
                oy(i) = py(i)
            End If
            vx(i) = (vx(i) + gdx) * damp
            vy(i) = (vy(i) + gdy) * damp
            px(i) += vx(i) * dt
            py(i) += vy(i) * dt
            If turn Then ang(i) += spin(i) * dt
        End If
        age(i) += dt
    Next
    If solid Then __PtCollide(w, m, dt, nOld)
    Dim n As Integer = m.n
    Dim dies As Boolean = m.deathN > 0
    Dim j As Integer = 0
    If m.blend = 1 Then
        i = 0
        Do While i < n
            If (pf(i) And __PT_KILL) <> 0 OrElse age(i) * inv(i) >= 1 Then
                If dies AndAlso (pf(i) And __PT_KILL) = 0 Then __PtDied(w, m, i)
                n -= 1
                px(i) = px(n)
                py(i) = py(n)
                vx(i) = vx(n)
                vy(i) = vy(n)
                age(i) = age(n)
                inv(i) = inv(n)
                ang(i) = ang(n)
                spin(i) = spin(n)
                szk(i) = szk(n)
                pf(i) = pf(n)
            Else
                i += 1
            End If
        Loop
    Else
        For i = 0 To n - 1
            If (pf(i) And __PT_KILL) = 0 AndAlso age(i) * inv(i) < 1 Then
                If j < i Then
                    px(j) = px(i)
                    py(j) = py(i)
                    vx(j) = vx(i)
                    vy(j) = vy(i)
                    age(j) = age(i)
                    inv(j) = inv(i)
                    ang(j) = ang(i)
                    spin(j) = spin(i)
                    szk(j) = szk(i)
                    pf(j) = pf(i)
                End If
                j += 1
            ElseIf dies AndAlso (pf(i) And __PT_KILL) = 0 Then
                __PtDied(w, m, i)
            End If
        Next
        n = j
    End If
    m.n = n
End Sub
```

Notes for the reviewer:
- `(v + g·dt)·damp` is the same IEEE sequence as "v += g·dt, then v *= 1/(1 + drag·dt)".
- In the stable compaction `j <= i` always holds, so `__PtDied(w, m, i)` still reads the intact particle `i`.
- The local arrays share the emitter's arrays (`internal/wasbas/AGENTS.md:46`).

- [ ] **Step 5: Fill UpdateParticles and ParticleDrag**

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub UpdateParticles(Optional dt As Double = -1)
End Sub
```

New:
```basic
Public Sub UpdateParticles(Optional dt As Double = -1)
    Dim d As Double = dt
    If d = -1 Then
        d = DeltaTime()
    ElseIf Not (d >= 0) Then
        __PtFail(5)
    End If
    If d > 0.1 Then d = 0.1
    If __pt Is Nothing Then Return
    Dim w As __PtWorld = __pt
    Dim k As Integer
    For k = 0 To w.ecount - 1
        __PtStep(w, w.em(w.eord(k)), d)
    Next
    If w.qlen > 0 Then __PtRunEvents(w)
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub ParticleDrag(e As Integer, drag As Double, Optional zoneFactor As Double = 1)
End Sub
```

New:
```basic
Public Sub ParticleDrag(e As Integer, drag As Double, Optional zoneFactor As Double = 1)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(drag, 0, 1e300)
    __PtCheck(zoneFactor, 0, 1e300)
    m.drag = drag
    m.zf = zoneFactor
End Sub
```

- [ ] **Step 6: Run the scratch test, the prelude test and the maths greps**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/scratch/p2-5.bas > C:/disposable/wasbas/particles2d/scratch/p2-5.got; diff C:/disposable/wasbas/particles2d/scratch/p2-5.want C:/disposable/wasbas/particles2d/scratch/p2-5.got && echo SAME && go test ./internal/wasbas/prelude/... -count=1 && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/prelude/particles.bas; grep -nE "^[^']*\^" internal/wasbas/prelude/particles.bas; echo greps-done
```

Expected: `SAME`, then `ok  	aurago/internal/wasbas/prelude`, then only `greps-done`.
- If `TestModulesCompile` reports an error on a `Dim xx() As T = m.xx` alias line, replace the aliases in `__PtStep` with direct field access (`m.px(i)` and so on, `w.ox(i)`). Re-run and say so in the commit message. This form has a precedent in `ai_embed.bas:18`, `Dim bird() As Single = j.Result`.

- [ ] **Step 7: Change analysis**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: no Go symbol of this task. Re-run on `partial: true` or `truncated: true`.

- [ ] **Step 8: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "feat(wasbas): particle update step with hooks, kill pass and compaction" -- internal/wasbas/prelude/particles.bas
```

Expected: a one-line log naming `particles.bas`.

---

### Task P2-6: Look table, blend, frames and drawing

**Files:**
- Modify: `internal/wasbas/prelude/particles.bas`
- Test: `C:/disposable/wasbas/particles2d/scratch/p2-6.bas` with `p2-6.want` (throwaway), plus `TestModulesCompile`

- [ ] **Step 1: Impact (BASIC) and file state**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/prelude/particles.bas && git grep -n -E "__PtLut\(|__PtDraw\(|ParticleLook\(|ParticleFade\(|ParticleBlend\(|ParticleFrames\(|DrawParticles\(" -- internal/wasbas/prelude/particles.bas
```

Expected: no status line. The grep lists the declarations and one call, `__PtLut(Me)` in the constructor. Report the list.

- [ ] **Step 2: Write the scratch test**

File: `C:/disposable/wasbas/particles2d/scratch/p2-6.bas`
```basic
' p2-6: the look table, blend 0 compaction, frames, drawing and their errors (scratch, not committed)
Dim sheet As Integer = CreateImage(32, 8)
SetFrames sheet, 8, 8
Dim a As Integer = CreateParticles(20, sheet)
ParticleRate a, 0, 0.12
ParticleLook a, RGB(255, 0, 0), RGB(0, 0, 255), 6, 2, RGB(0, 255, 0), 0.5
ParticleFade a, 0.5, 1, 0, 0.25
ParticleBlend a, 0
ParticleFrames a, 1, 3, 2
ParticleSpin a, 0, 0, True
ParticleBurst a, 20
Dim b As Integer = CreateParticles(5, -1)
ParticleFrames b, 0, 0, 0
ParticleBurst b, 5
Dim k As Integer
For k = 1 To 3
    UpdateParticles 0.05
    DrawParticles
    Print "step " & k & " " & ParticleCount(a) & " " & ParticleCount(b)
Next
Dim msg As String = ""
Try
    ParticleFrames a, 2, 4
Catch e As RuntimeError
    msg = msg & "frames" & e.Number & ":" & e.Line & " "
End Try
Try
    ParticleFrames b, 0, 1
Catch e As RuntimeError
    msg = msg & "streak" & e.Number & ":" & e.Line & " "
End Try
Try
    ParticleBlend a, 3
Catch e As RuntimeError
    msg = msg & "blend" & e.Number & ":" & e.Line & " "
End Try
Try
    ParticleFade a, 1, 1, 0.6, 0.6
Catch e As RuntimeError
    msg = msg & "fade" & e.Number & ":" & e.Line & " "
End Try
Try
    ParticleLook a, 0, 0, -1, 2
Catch e As RuntimeError
    msg = msg & "look" & e.Number & ":" & e.Line & " "
End Try
Dim c As Integer = CreateParticles(5, sheet)
ParticleFade c, 1, 1, 0, 0
ParticleBurst c, 1
FreeImage sheet
Try
    DrawParticles c
Catch e As RuntimeError
    msg = msg & "draw" & e.Number & ":" & e.Line
End Try
Print "errors " & msg
```

File: `C:/disposable/wasbas/particles2d/scratch/p2-6.want`
```text
step 1 20 5
step 2 20 5
step 3 0 5
errors frames5:23 streak5:28 blend5:33 fade5:38 look5:43 draw5:52
```

How the expected values come about:
- The sheet has 4 frames, so `last` 4 is out of range. The streak has 1 frame.
- 0.6 + 0.6 > 1.
- The draw error comes from the host (`Media.DrawParticle` returns 5 for the freed image) and is raised at the user's line (contract B and contract A).
- The three draws in the loop use frames 1..3 with `align` on (the atan2 path), and the streak with `loops = 0`.

- [ ] **Step 3: Run the scratch test and see it fail**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/scratch/p2-6.bas > C:/disposable/wasbas/particles2d/scratch/p2-6.got; diff C:/disposable/wasbas/particles2d/scratch/p2-6.want C:/disposable/wasbas/particles2d/scratch/p2-6.got && echo SAME
```

Expected: `diff` shows the last line as `errors ` with an empty list, and there is no `SAME`.

- [ ] **Step 4: Fill the look table and the drawing**

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Sub __PtLut(m As __PtEmitter)
End Sub
```

New:
```basic
Private Sub __PtLut(m As __PtEmitter)
    Dim k As Integer
    Dim t As Double
    Dim u As Double
    Dim ca As Integer
    Dim cb As Integer
    Dim r As Double
    Dim g As Double
    Dim b As Double
    Dim al As Double
    For k = 0 To 63
        t = k / 63.0
        ca = m.c0
        cb = m.c1
        u = t
        If m.cMid >= 0 Then
            If t < 0.5 Then
                cb = m.cMid
                u = 2 * t
            Else
                ca = m.cMid
                u = 2 * t - 1
            End If
        End If
        r = ((ca \ 65536) And 255) + (((cb \ 65536) And 255) - ((ca \ 65536) And 255)) * u
        g = ((ca \ 256) And 255) + (((cb \ 256) And 255) - ((ca \ 256) And 255)) * u
        b = (ca And 255) + ((cb And 255) - (ca And 255)) * u
        m.lc(k) = CInt(Int(r + 0.5)) * 65536 + CInt(Int(g + 0.5)) * 256 + CInt(Int(b + 0.5))
        al = m.a0 + (m.a1 - m.a0) * t
        If t < m.fadeIn Then al = al * t / m.fadeIn
        If t > 1 - m.fadeOut Then al = al * (1 - t) / m.fadeOut
        m.la(k) = al
    Next
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Private Sub __PtDraw(m As __PtEmitter)
End Sub
```

New:
```basic
Private Sub __PtDraw(m As __PtEmitter)
    Dim px() As Double = m.px
    Dim py() As Double = m.py
    Dim vx() As Double = m.vx
    Dim vy() As Double = m.vy
    Dim age() As Double = m.age
    Dim inv() As Double = m.inv
    Dim ang() As Double = m.ang
    Dim szk() As Double = m.szk
    Dim pf() As Integer = m.pf
    Dim lc() As Integer = m.lc
    Dim la() As Double = m.la
    Dim img As Integer = m.image
    Dim bl As Integer = m.blend
    Dim lp As Integer = m.loops
    Dim f0 As Integer = m.f0
    Dim nf As Integer = m.f1 - m.f0 + 1
    Dim s0 As Double = m.s0
    Dim ds As Double = m.s1 - m.s0
    Dim aligned As Boolean = m.align
    Dim i As Integer
    Dim k As Integer
    Dim fr As Integer
    Dim t As Double
    Dim a As Double
    Dim wd As Double
    Dim an As Double
    Dim u As Double
    For i = 0 To m.n - 1
        t = age(i) * inv(i)
        If t > 1 Then t = 1
        k = CInt(Int(t * 64))
        If k > 63 Then k = 63
        a = la(k)
        wd = (s0 + ds * t) * szk(i)
        If a > 0 AndAlso wd > 0 Then
            If aligned Then
                an = __PtAtan2(vy(i), vx(i))
            Else
                an = ang(i)
            End If
            If lp = 0 Then
                fr = pf(i) And __PT_FRAME
            ElseIf nf = 1 Then
                fr = f0
            Else
                u = t * lp
                fr = CInt(Int((u - Int(u)) * nf))
                If fr >= nf Then fr = nf - 1
                fr += f0
            End If
            __PartDraw(img, px(i), py(i), an, wd, fr, lc(k), a, bl)
        End If
    Next
End Sub
```

- [ ] **Step 5: Fill the public look, fade, blend, frames and draw procedures**

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub ParticleLook(e As Integer, startColor As Integer, endColor As Integer, startSize As Double, endSize As Double, Optional midColor As Integer = -1, Optional sizeSpread As Double = 0)
End Sub
```

New:
```basic
Public Sub ParticleLook(e As Integer, startColor As Integer, endColor As Integer, startSize As Double, endSize As Double, Optional midColor As Integer = -1, Optional sizeSpread As Double = 0)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(startSize, 0, 1e300)
    __PtCheck(endSize, 0, 1e300)
    __PtCheck(sizeSpread, 0, 1)
    m.c0 = startColor And &HFFFFFF
    m.c1 = endColor And &HFFFFFF
    If midColor < 0 Then
        m.cMid = -1
    Else
        m.cMid = midColor And &HFFFFFF
    End If
    m.s0 = startSize
    m.s1 = endSize
    m.sizeSpread = sizeSpread
    __PtLut(m)
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub ParticleFade(e As Integer, startAlpha As Double, endAlpha As Double, Optional fadeIn As Double = 0.1, Optional fadeOut As Double = 0.2)
End Sub
```

New:
```basic
Public Sub ParticleFade(e As Integer, startAlpha As Double, endAlpha As Double, Optional fadeIn As Double = 0.1, Optional fadeOut As Double = 0.2)
    Dim m As __PtEmitter = __PtEm(e)
    __PtCheck(startAlpha, 0, 1)
    __PtCheck(endAlpha, 0, 1)
    __PtCheck(fadeIn, 0, 1)
    __PtCheck(fadeOut, 0, 1)
    If fadeIn + fadeOut > 1 Then __PtFail(5)
    m.a0 = startAlpha
    m.a1 = endAlpha
    m.fadeIn = fadeIn
    m.fadeOut = fadeOut
    __PtLut(m)
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub ParticleBlend(e As Integer, mode As Integer)
End Sub
```

New:
```basic
Public Sub ParticleBlend(e As Integer, mode As Integer)
    Dim m As __PtEmitter = __PtEm(e)
    If mode < 0 OrElse mode > 2 Then __PtFail(5)
    m.blend = mode
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub ParticleFrames(e As Integer, first As Integer, last As Integer, Optional loops As Integer = 1)
End Sub
```

New:
```basic
Public Sub ParticleFrames(e As Integer, first As Integer, last As Integer, Optional loops As Integer = 1)
    Dim m As __PtEmitter = __PtEm(e)
    Dim fc As Integer = 1
    If m.image <> 0 AndAlso m.image <> -1 Then fc = FrameCount(m.image)
    If first < 0 OrElse first > last OrElse last >= fc OrElse last > __PT_FRAME OrElse loops < 0 Then __PtFail(5)
    m.frames = fc
    m.f0 = first
    m.f1 = last
    m.loops = loops
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`

Old:
```basic
Public Sub DrawParticles(Optional e As Integer = 0)
End Sub
```

New:
```basic
Public Sub DrawParticles(Optional e As Integer = 0)
    If e <> 0 Then
        __PtDraw(__PtEm(e))
        Return
    End If
    If __pt Is Nothing Then Return
    Dim k As Integer
    For k = 0 To __pt.ecount - 1
        __PtDraw(__pt.em(__pt.eord(k)))
    Next
End Sub
```

- [ ] **Step 6: Run the scratch test, the prelude test, the maths greps and the line count**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/scratch/p2-6.bas > C:/disposable/wasbas/particles2d/scratch/p2-6.got; diff C:/disposable/wasbas/particles2d/scratch/p2-6.want C:/disposable/wasbas/particles2d/scratch/p2-6.got && echo SAME && go test ./internal/wasbas/prelude/... -count=1 && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/prelude/particles.bas; grep -nE "^[^']*\^" internal/wasbas/prelude/particles.bas; wc -l internal/wasbas/prelude/particles.bas
```

Expected: `SAME`, then `ok  	aurago/internal/wasbas/prelude`, then nothing from the greps, then about 900 lines (D1 allows 1,300 in total, so about 400 remain for P3).
- The alias fallback of P2-5 Step 6 applies here too.

- [ ] **Step 7: Change analysis**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: no Go symbol of this task. Re-run on `partial: true` or `truncated: true`.

- [ ] **Step 8: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "feat(wasbas): particle look table, blend, frames and drawing" -- internal/wasbas/prelude/particles.bas
```

Expected: a one-line log naming `particles.bas`.

---

### Task P2-7: `particle_` prefix, `particle_basics` and the both-device browser check

**Files:**
- Create: `internal/wasbas/testdata/conformance/particle_basics.bas`, `internal/wasbas/testdata/conformance/particle_basics.out`
- Modify: `internal/wasbas/conformance/conformance.go`, `internal/server/wasbas_gfx_devices_browser_test.go`, `internal/server/wasbas_graphics_browser_test.go`
- Test: `TestConformance/cases/particle_basics` (Go L0/L1/L2), `TestCorpusLint`, `TestLoad*`, `TestWasBasGfxDevicesBrowser` (webgl2 and 2d), `npm run test:wasbas` (Node)

The engine is complete after P2-6, so the new case passes at once. The case cannot "fail first" in a meaningful way. Its check is the generated golden compared with the hand-computed wanted text (Part 0 §10.2). The browser check is not run in a failing state first: that would cost an extra multi-minute run with no new information, which is the lean-testing rule.

- [ ] **Step 1: Live state of the shared file and the new paths (D12)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/conformance/conformance.go internal/server/wasbas_gfx_devices_browser_test.go internal/server/wasbas_graphics_browser_test.go && grep -n '^var Prefixes' internal/wasbas/conformance/conformance.go && test ! -e internal/wasbas/testdata/conformance/particle_basics.bas && test ! -e internal/wasbas/testdata/conformance/particle_basics.out && echo free
```

Expected: no status line, the line below, then `free`:
```text
20:var Prefixes = []string{"fmt_", "num_", "str_", "ctl_", "proc_", "arr_", "type_", "io_", "data_", "rnd_", "math_", "err_", "yield_", "cls_", "fn_", "gen_", "exc_", "qb_", "qbc_", "opt_", "g3d_", "thread_", "parallel_", "media_", "ai_", "speech_"}
```

What to do when the output differs:
- A status line for `conformance.go` means a foreign uncommitted change on the shared single line (D12). Stop, and report to the coordinator.
- A clean file whose line differs (another session committed a new prefix) is fine. Use the live line as the Old text of Step 5, and append `, "particle_"` before its closing `}`.
- Status lines for the two `internal/server` files mean foreign hunks. Go on, and commit with the `commit-hunks.mjs` line of Step 13.

- [ ] **Step 2: Impact**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "Prefixes" --direction upstream --repo . && node .gitnexus/run.cjs impact "TestWasBasGfxDevicesBrowser" --direction upstream --repo . && node .gitnexus/run.cjs impact "wbgfxShoot" --direction upstream --repo . && node .gitnexus/run.cjs impact "wbgfxShot" --direction upstream --repo . && node .gitnexus/run.cjs impact "wbgfxSpriteProgram" --direction upstream --repo .
```

Expected: five reports. Copy each `risk` line verbatim.
- HIGH or CRITICAL stops the task (report to the coordinator).
- UNKNOWN: confirm with `git grep -n -E "wbgfxShot|wbgfxShoot|wbgfxSpriteProgram" -- internal/server` and `git grep -n "Prefixes" -- internal/wasbas`. The only expected users are the two browser tests and the conformance package and its tests.

- [ ] **Step 3: Write the case and its wanted output**

File: `internal/wasbas/testdata/conformance/particle_basics.bas`
```basic
' particle_basics: emitters, rate and burst counts, update order, drawing, and the catchable errors 5 and 7 at the user's line
Dim a As Integer = CreateParticles(100)
Dim b As Integer = CreateParticles(50, -1)
Print "handles " & a & " " & b
ParticleRate a, 30, 0.12
ParticleMotion a, 40, 270, 30, 0, 50
ParticleShape a, "circle", 10
ParticleRate b, 0, 0.12
ParticleMotion b, 80, 0, 180, 0, 300, 0.5
ParticleLook b, RGB(255, 200, 40), RGB(80, 0, 0), 6, 2, RGB(255, 80, 0), 0.3
ParticleFade b, 1, 0, 0.2, 0.3
ParticleBlend b, 0
ParticleSpin b, -90, 90, True
ParticleDrag b, 1.5
ParticlePosition b, 160, 90, True
ParticleBurst b, 80
Print "burst " & ParticleCount(b) & " " & ParticleCount()
Dim k As Integer
For k = 1 To 5
    UpdateParticles 0.05
    DrawParticles
    Print "step " & k & " " & ParticleCount(a) & " " & ParticleCount(b) & " " & ParticleCount()
Next
ParticleBurstAt a, 50, 60, 30
Print "at " & ParticleCount(a)
FreeParticles a
Try
    ParticleBurst a, 5
Catch e As RuntimeError
    Print "freed " & e.Number & " " & e.Line & " " & e.File
End Try
Try
    ParticleBlend b, 3
Catch e As RuntimeError
    Print "range " & e.Number & " " & e.Line & " " & e.File
End Try
Try
    UpdateParticles(-2)
Catch e As RuntimeError
    Print "dt " & e.Number & " " & e.Line & " " & e.File
End Try
Try
    Dim bad As Integer = CreateParticles(10, 77)
    Print bad
Catch e As RuntimeError
    Print "image " & e.Number & " " & e.Line & " " & e.File
End Try
FreeParticles b
Dim big(5) As Integer
Dim i As Integer
Try
    For i = 0 To 5
        big(i) = CreateParticles(20000)
    Next
Catch e As RuntimeError
    Print "capacity " & e.Number & " " & e.Line & " " & e.File & " " & i
End Try
Print "big " & big(0) & " " & big(1) & " " & big(2) & " " & big(3) & " " & big(4) & " " & big(5) & " " & ParticleCount()
Print "done"
```

File: `C:/disposable/wasbas/particles2d/scratch/particle_basics.want`
```text
handles 1 2
burst 50 50
step 1 1 50 51
step 2 3 50 53
step 3 4 0 4
step 4 4 0 4
step 5 4 0 4
at 34
freed 5 28 particle_basics.bas
range 5 33 particle_basics.bas
dt 5 38 particle_basics.bas
image 5 43 particle_basics.bas
capacity 7 53 particle_basics.bas 5
big 513 514 3 4 5 0 0
done
```

Hand check of the wanted text:
- The burst of 80 into capacity 50 gives 50.
- Emitter a follows the arithmetic of P2-5 (1, 3, 4, 4, 4). Emitter b's burst dies in update 3 (age 0.15 s ≥ life 0.12 s).
- 4 + 30 = 34.
- The five lines numbered 28, 33, 38, 43 and 53 are the user's call lines. Line 43 is raised by `FrameCount(77)`, a Stmt row; line 53 is the sixth `CreateParticles(20000)`, which takes the total above 100,000.
- Slots 0 and 1 were freed once, so their handles become 513 and 514. Slots 2 to 4 still have generation 0, so their handles are 3, 4 and 5.

- [ ] **Step 4: Generate the golden (run twice, compare)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 internal/wasbas/testdata/conformance/particle_basics.bas > C:/disposable/wasbas/particles2d/scratch/particle_basics.got && sha256sum C:/disposable/wasbas/particles2d/scratch/particle_basics.got && go run ./cmd/wasbas-dev run --level 1 internal/wasbas/testdata/conformance/particle_basics.bas | sha256sum && diff C:/disposable/wasbas/particles2d/scratch/particle_basics.want C:/disposable/wasbas/particles2d/scratch/particle_basics.got && echo SAME && go run ./cmd/wasbas-dev run --level 1 --json internal/wasbas/testdata/conformance/particle_basics.bas | grep -oE '"steps": ?[0-9]+'
```

Expected:
- two identical SHA-256 sums, then `SAME`;
- a `"steps"` value below 5,000,000 (the Part 0 §10.2 budget).

Review checklist:
- [ ] Both runs give the same SHA-256.
- [ ] The output equals the hand-computed wanted text.
- [ ] The step count is below 5,000,000.
- [ ] `git status --short` shows no path outside this task.

- [ ] **Step 5: Install the golden and register the prefix**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && cp C:/disposable/wasbas/particles2d/scratch/particle_basics.got internal/wasbas/testdata/conformance/particle_basics.out && tail -c 1 internal/wasbas/testdata/conformance/particle_basics.out | od -An -c
```

Expected: `  \n`. The file ends with a newline.

Edit: `internal/wasbas/conformance/conformance.go`

Old:
```go
var Prefixes = []string{"fmt_", "num_", "str_", "ctl_", "proc_", "arr_", "type_", "io_", "data_", "rnd_", "math_", "err_", "yield_", "cls_", "fn_", "gen_", "exc_", "qb_", "qbc_", "opt_", "g3d_", "thread_", "parallel_", "media_", "ai_", "speech_"}
```

New:
```go
var Prefixes = []string{"fmt_", "num_", "str_", "ctl_", "proc_", "arr_", "type_", "io_", "data_", "rnd_", "math_", "err_", "yield_", "cls_", "fn_", "gen_", "exc_", "qb_", "qbc_", "opt_", "g3d_", "thread_", "parallel_", "media_", "ai_", "speech_", "particle_"}
```

- [ ] **Step 6: Run the conformance checks**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/conformance/... -run '(?i)TestConformance/cases/particle_' -count=1 && go test ./internal/wasbas/conformance/... -run '(?i)(TestCorpusLint|TestLoad)' -count=1
```

Expected: `ok  	aurago/internal/wasbas/conformance` twice. The first run covers L0, L1, L2-ide-chaos1..3 and L2-release, plus the Debug, IDE and Release builds (`run_test.go:40-47`).

- [ ] **Step 7: Count cyan and yellow pixels in the shared screenshot counter**

Edit: `internal/server/wasbas_graphics_browser_test.go`

Old:
```go
// wbgfxShot counts the magenta and green pixels of a runner screenshot and the mean x of the magenta ones.
type wbgfxShot struct {
	Magenta, Green int
	MeanX          float64
}
```

New:
```go
// wbgfxShot counts the magenta, green, cyan and yellow pixels of a runner screenshot and the mean x of the magenta
// ones. Cyan and yellow serve the particle check of TestWasBasGfxDevicesBrowser (particles Part 0 section 10.4).
type wbgfxShot struct {
	Magenta, Green, Cyan, Yellow int
	MeanX                        float64
}
```

Edit: `internal/server/wasbas_graphics_browser_test.go`

Old:
```go
			case wbgfxNear(c.R, 0) && wbgfxNear(c.G, 255) && wbgfxNear(c.B, 0):
				shot.Green++
			}
```

New:
```go
			case wbgfxNear(c.R, 0) && wbgfxNear(c.G, 255) && wbgfxNear(c.B, 0):
				shot.Green++
			case wbgfxNear(c.R, 0) && wbgfxNear(c.G, 255) && wbgfxNear(c.B, 255):
				shot.Cyan++
			case wbgfxNear(c.R, 255) && wbgfxNear(c.G, 255) && wbgfxNear(c.B, 0):
				shot.Yellow++
			}
```

- [ ] **Step 8: Add the particles, the Rect and the thresholds to the device test**

Edit: `internal/server/wasbas_gfx_devices_browser_test.go`

Old:
```go
// The green patch appears only after two overlapping hulls pass the live
// transparent-mask checks. Both devices must map frame 1 of the sheet.
```

New:
```go
// The green patch appears only after two overlapping hulls pass the live
// transparent-mask checks. Both devices must map frame 1 of the sheet. The cyan
// block is 300 additive particles; the yellow Rect drawn after them must keep the
// normal blend (particles Part 0 section 10.4).
```

Edit: `internal/server/wasbas_gfx_devices_browser_test.go`

Old:
```go
tile.Frame = 1
If Not tile.Hits(probe) Then End
Do
    Cls RGB(16, 32, 64)
    tile.Draw()
    DrawSprite dot, 200, 125, 0, 6
    Flip
Loop
`
```

New:
```go
tile.Frame = 1
If Not tile.Hits(probe) Then End
Dim fx = CreateParticles(400)
ParticleMotion fx, 0, 0, 0, 0, 0
ParticleRate fx, 0, 100
ParticleShape fx, "rect", 60, 40
ParticleLook fx, RGB(0, 255, 255), RGB(0, 255, 255), 12, 12
ParticleFade fx, 1, 1, 0, 0
ParticleBlend fx, 1
ParticlePosition fx, 270, 40, True
ParticleBurst fx, 300
Do
    Cls RGB(16, 32, 64)
    tile.Draw()
    DrawSprite dot, 200, 125, 0, 6
    UpdateParticles
    DrawParticles fx
    Rect 250, 140, 40, 20, RGB(255, 255, 0), True
    Flip
Loop
`
```

Edit: `internal/server/wasbas_gfx_devices_browser_test.go`

Old:
```go
// must show the warped green sprite and the magenta sprite with the colour counts of the P3 test. Gated by
// AURAGO_RUN_BROWSER_SMOKE=1:
```

New:
```go
// must show the warped green sprite and the magenta sprite with the colour counts of the P3 test, plus at least 100
// cyan pixels of additive particles and 100 yellow pixels of a Rect drawn after them in normal blend (particles Part 0
// section 10.4). Gated by AURAGO_RUN_BROWSER_SMOKE=1:
```

Edit: `internal/server/wasbas_gfx_devices_browser_test.go`

Old:
```go
			// The warped green sprite and the magenta sprite are drawn within 10 s.
```

New:
```go
			// The warped green sprite, the magenta sprite, the cyan particles and the yellow Rect appear within 10 s.
			// A particle blend that leaked into the Rect would draw it additively over the background (B = 64), so
			// the yellow count would stay near 0.
```

Edit: `internal/server/wasbas_gfx_devices_browser_test.go`

Old:
```go
				if shot.Magenta >= 100 && shot.Green >= 100 {
					break
				}
				if time.Now().After(deadline) {
					t.Fatalf("%s: the runner frame shows %d magenta and %d green pixels, want at least 100 of each\nstate: %s", mode, shot.Magenta, shot.Green, wbnbDump(page))
				}
```

New:
```go
				if shot.Magenta >= 100 && shot.Green >= 100 && shot.Cyan >= 100 && shot.Yellow >= 100 {
					break
				}
				if time.Now().After(deadline) {
					t.Fatalf("%s: the runner frame shows %d magenta, %d green, %d cyan and %d yellow pixels, want at least 100 of each\nstate: %s", mode, shot.Magenta, shot.Green, shot.Cyan, shot.Yellow, wbnbDump(page))
				}
```

- [ ] **Step 9: Format check**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -l internal/server/wasbas_gfx_devices_browser_test.go internal/server/wasbas_graphics_browser_test.go internal/wasbas/conformance/conformance.go
```

Expected: no output.

- [ ] **Step 10: Run the both-device browser check**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '(?i)TestWasBasGfxDevicesBrowser' -count=1 -v -timeout 15m 2>&1 | grep -E -- "--- (PASS|FAIL|SKIP)|^(ok|FAIL)"
```

Expected:
```text
--- PASS: TestWasBasGfxDevicesBrowser/webgl2
--- PASS: TestWasBasGfxDevicesBrowser/2d
--- PASS: TestWasBasGfxDevicesBrowser
ok  	aurago/internal/server
```
(each `--- PASS` line also carries a duration).
- A `SKIP` with "the browser did not start", or a Chrome crash ("Failed to get the debug url", Crashpad `settings.dat` access denied), is the known Windows launch problem of agent-built binaries. Stop and report to the coordinator; do not change the test.
- A FAIL that names the cyan or yellow count goes to the debug-agent with the failure message.

- [ ] **Step 11: Wasm side (end of P2, batch B12)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && npm run test:wasbas
```

Expected: exit 0, and the last lines read `wasbas: <N> cases, <M> runs, <K> demos OK`. `particle_basics` runs in Node and must print the same output as the golden.

- [ ] **Step 12: Change analysis**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected:
- The changes of this task are `Prefixes`, `wbgfxShot`, `wbgfxShoot`, `wbgfxSpriteProgram` and `TestWasBasGfxDevicesBrowser`, plus the two new testdata files.
- Other sessions' files may appear.
- Re-run on `partial: true` or `truncated: true`.

- [ ] **Step 13: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "test(wasbas): particle_basics case and the particle device check" -- internal/wasbas/conformance/conformance.go internal/wasbas/testdata/conformance/particle_basics.bas internal/wasbas/testdata/conformance/particle_basics.out internal/server/wasbas_gfx_devices_browser_test.go internal/server/wasbas_graphics_browser_test.go
```

Expected: a one-line log with the five files.
- If Step 1 showed foreign hunks in the `internal/server` files, use this instead:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node C:/disposable/wasbas/commit-hunks.mjs -m "test(wasbas): particle_basics case and the particle device check" --match "Cyan|Yellow|cyan|yellow|Particle|particle" --partial internal/server/wasbas_gfx_devices_browser_test.go internal/server/wasbas_graphics_browser_test.go --whole internal/wasbas/conformance/conformance.go internal/wasbas/testdata/conformance/particle_basics.bas internal/wasbas/testdata/conformance/particle_basics.out
```

Expected: a one-line log. Exit 1 means retry; exit 3 means the regex matched no hunk.

---

### Task P2-8: The one measurement (20,000 particles in Chrome, L1 step costs)

**Files:**
- Create, run and delete: `internal/server/wasbas_particles_measure_browser_test.go` (gated, never committed)
- Create, outside the repo: `C:/disposable/wasbas/particles2d/scratch/measure-l1-base.bas`, `measure-l1-update.bas`, `measure-l1-full.bas`, and `C:/disposable/wasbas/particles2d/MEASURE.md`
- Test: none beyond the one measurement run (Part 0 §12.6)

- [ ] **Step 1: Check the state**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/prelude/particles.bas && test ! -e internal/server/wasbas_particles_measure_browser_test.go && test ! -e /c/disposable/wasbas/particles2d/MEASURE.md && echo free && git log --oneline -1
```

Expected: no status line (the engine is the committed P2-6 state), then `free`, then the HEAD line. Note its short SHA for MEASURE.md.

- [ ] **Step 2: Create the temporary gated harness**

File: `internal/server/wasbas_particles_measure_browser_test.go`
```go
package server

import (
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// wbptMeasureProgram is the P2-8 measurement program (particles Part 2): 20,000 soft dots on a 960 x 540 screen,
// 10 warm-up frames, then 60 measured frames whose update and draw times come from Millisecs.
const wbptMeasureProgram = `Screen 960, 540
Dim fx = CreateParticles(20000)
ParticleRate fx, 0, 1000
ParticleMotion fx, 30, 270, 180, 0, 0
ParticleShape fx, "rect", 900, 500
ParticleLook fx, RGB(255, 160, 60), RGB(80, 120, 255), 6, 3
ParticleFade fx, 0.6, 0.6, 0, 0
ParticlePosition fx, 480, 270, True
ParticleBurst fx, 20000
Dim k As Integer
For k = 1 To 10
    Cls 0
    UpdateParticles
    DrawParticles
    Flip
Next
Dim t0 As Integer = Millisecs()
Dim up As Integer = 0
Dim dr As Integer = 0
Dim m As Integer
For k = 1 To 60
    Cls 0
    m = Millisecs()
    UpdateParticles
    up += Millisecs() - m
    m = Millisecs()
    DrawParticles
    dr += Millisecs() - m
    Flip
Next
Dim total As Integer = Millisecs() - t0
Print "COUNT " & ParticleCount()
Print "FPS " & (60000 / total)
Print "UPDATE_MS " & (up / 60)
Print "DRAW_MS " & (dr / 60)
`

// TestWasBasParticlesMeasureBrowser runs the P2-8 measurement once per device in the real IDE runner. The file is
// temporary: P2-8 deletes it before anything is committed. Gated by AURAGO_RUN_BROWSER_SMOKE=1 and
// WASBAS_PARTICLES_MEASURE=1.
func TestWasBasParticlesMeasureBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" || os.Getenv("WASBAS_PARTICLES_MEASURE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 and WASBAS_PARTICLES_MEASURE=1 to run the particle measurement")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", "ptmeasure")
	for name, data := range map[string]string{"wasbas.json": wbnbManifest, "src/main.bas": wbptMeasureProgram} {
		file := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, []byte(data), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	for _, mode := range []string{"webgl2", "2d"} {
		t.Run(mode, func(t *testing.T) {
			page := wbnbPageWith(t, s, wbgfxSwiftShader)
			page.MustEval(`(mode)=>{const d=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,'src');Object.defineProperty(HTMLIFrameElement.prototype,'src',{configurable:true,enumerable:d.enumerable,get(){return d.get.call(this);},set(v){const s=String(v);d.set.call(this,s==='/api/desktop/wasbas/runner'?s+'?gfx='+mode:s);}});}`, mode)
			page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/ptmeasure'})`)
			wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/ptmeasure'`)
			before := wbnbState(t, page).Seq
			wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
			for deadline := time.Now().Add(8 * time.Minute); ; time.Sleep(time.Second) {
				st := wbnbState(t, page)
				out := page.MustEval(`(sel)=>document.querySelector(sel)?.innerText||''`, wbnbWin+` [data-wb="console-out"]`).String()
				if strings.Contains(out, "DRAW_MS") {
					t.Logf("%s measurement:\n%s", mode, out)
					return
				}
				if st.Seq != before {
					t.Fatalf("%s: the program ended without the numbers: %+v\nconsole: %s\nstate: %s", mode, st, out, wbnbDump(page))
				}
				if time.Now().After(deadline) {
					t.Fatalf("%s: no numbers after 8 minutes\nconsole: %s\nstate: %s", mode, out, wbnbDump(page))
				}
			}
		})
	}
}
```

- [ ] **Step 3: Run the measurement once**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -l internal/server/wasbas_particles_measure_browser_test.go && AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_PARTICLES_MEASURE=1 go test ./internal/server -run '(?i)TestWasBasParticlesMeasureBrowser' -count=1 -v -timeout 30m 2>&1 | grep -E -- "measurement:|COUNT|FPS|UPDATE_MS|DRAW_MS|--- (PASS|FAIL|SKIP)"
```

Expected:
- no `gofmt` output;
- for `webgl2`, a `webgl2 measurement:` block with `COUNT 20000`, `FPS <n>`, `UPDATE_MS <n>`, `DRAW_MS <n>`, and `--- PASS: TestWasBasParticlesMeasureBrowser/webgl2`;
- the same for `2d`.

Notes:
- If the `2d` subtest times out, record "2d: no result within 8 minutes" in MEASURE.md. That is a finding, not something to fix here.
- Chrome launch failures: report as in P2-7 Step 10.
- Do not repeat the run.

- [ ] **Step 4: Delete the harness and prove the tree is clean**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && rm internal/server/wasbas_particles_measure_browser_test.go && git status --short -- internal/server/wasbas_particles_measure_browser_test.go && echo removed
```

Expected: only `removed`.

- [ ] **Step 5: Write the three L1 programs**

File: `C:/disposable/wasbas/particles2d/scratch/measure-l1-base.bas`
```basic
' measure-l1-base: create and fill 20,000 particles, no frames (scratch for P2-8)
Dim fx As Integer = CreateParticles(20000)
ParticleRate fx, 0, 1000
ParticleMotion fx, 30, 270, 180, 0, 0
ParticleShape fx, "rect", 900, 500
ParticleLook fx, RGB(255, 160, 60), RGB(80, 120, 255), 6, 3
ParticleFade fx, 0.6, 0.6, 0, 0
ParticlePosition fx, 480, 270, True
ParticleBurst fx, 20000
Dim k As Integer
For k = 1 To 10
Next
Print ParticleCount()
```

File: `C:/disposable/wasbas/particles2d/scratch/measure-l1-update.bas`
```basic
' measure-l1-update: the base plus 10 updates of 20,000 particles (scratch for P2-8)
Dim fx As Integer = CreateParticles(20000)
ParticleRate fx, 0, 1000
ParticleMotion fx, 30, 270, 180, 0, 0
ParticleShape fx, "rect", 900, 500
ParticleLook fx, RGB(255, 160, 60), RGB(80, 120, 255), 6, 3
ParticleFade fx, 0.6, 0.6, 0, 0
ParticlePosition fx, 480, 270, True
ParticleBurst fx, 20000
Dim k As Integer
For k = 1 To 10
    UpdateParticles
Next
Print ParticleCount()
```

File: `C:/disposable/wasbas/particles2d/scratch/measure-l1-full.bas`
```basic
' measure-l1-full: the base plus 10 updates and draws of 20,000 particles (scratch for P2-8)
Dim fx As Integer = CreateParticles(20000)
ParticleRate fx, 0, 1000
ParticleMotion fx, 30, 270, 180, 0, 0
ParticleShape fx, "rect", 900, 500
ParticleLook fx, RGB(255, 160, 60), RGB(80, 120, 255), 6, 3
ParticleFade fx, 0.6, 0.6, 0, 0
ParticlePosition fx, 480, 270, True
ParticleBurst fx, 20000
Dim k As Integer
For k = 1 To 10
    UpdateParticles
    DrawParticles
Next
Print ParticleCount()
```

- [ ] **Step 6: Count the L1 steps once**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && for f in base update full; do printf '%s ' "$f"; go run ./cmd/wasbas-dev run --level 1 --json --max-steps 500000000 --timeout-ms 600000 "C:/disposable/wasbas/particles2d/scratch/measure-l1-$f.bas" | grep -oE '"steps": ?[0-9]+'; done
```

Expected: three lines, `base "steps":<B>`, `update "steps":<U>` and `full "steps":<F>`, with B < U < F.
- Update cost per particle and frame = (U − B) / 200,000.
- Draw cost per particle and frame = (F − U) / 200,000.
- Spec §4.5 estimates 35–40 steps for the update and about 30 for the draw.

- [ ] **Step 7: Write MEASURE.md once**

File: `C:/disposable/wasbas/particles2d/MEASURE.md`. Replace each `<...>` with the measured value from Steps 1, 3 and 6.
```markdown
# WasBas 2D particles: the P2-8 measurement (written once)

Date: <YYYY-MM-DD>, HEAD <short SHA from Step 1>.

## Chrome (headless, rod harness, IDE runner, SwiftShader WebGL)

Program: 960 x 540, 20,000 soft dots (6 -> 3 px, additive, life 1000 s), 10 warm-up frames, 60 measured frames.
UPDATE_MS is the Wasm simulation per frame; DRAW_MS is the Wasm side of DrawParticles per frame (the quads are
flushed by Flip). Headless Chrome renders WebGL with SwiftShader on the CPU, so the frame rates are lower bounds for
a real GPU, and Flip caps the frame rate at the display rate.

| Device | COUNT | FPS | UPDATE_MS | DRAW_MS |
|---|---|---|---|---|
| webgl2 | <n> | <n> | <n> | <n> |
| 2d | <n> | <n> | <n> | <n> |

## Go interpreter (L1, wasbas-dev run --json)

| Run | steps |
|---|---|
| base: create and burst 20,000 | <B> |
| base + 10 updates | <U> |
| base + 10 updates and draws | <F> |

- Update: (<U> - <B>) / 200,000 = <n> steps per particle per frame (spec 4.5 estimate 35-40).
- Draw: (<F> - <U>) / 200,000 = <n> steps per particle per frame (spec 4.5 estimate about 30).
- Demo budget hint for P5: 60M steps allow about 60,000,000 / (<update> + <draw>) particle-frames.
```

- [ ] **Step 8: Change analysis (no commit)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo . && git status --short -- internal/server internal/wasbas/prelude
```

Expected:
- detect-changes lists no file of this task;
- `git status` shows no P2 path. Foreign changes of other sessions may appear and stay untouched.
- P2-8 changes no repository file, so there is no commit line. Report the MEASURE.md numbers to the coordinator.

