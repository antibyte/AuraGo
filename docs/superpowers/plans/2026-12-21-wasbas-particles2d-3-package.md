# WasBas 2D particles — Part 3: Full package Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the effect package of the `particles` prelude module (spec §4). Part 3 delivers:
- the global zones: wind, attractor, ground and wall, with `MoveParticleZone`, `ParticleZoneForce` and `FreeParticleZone`;
- collision with grounds and walls, in the modes bounce, stick and die;
- the sub-emitter queue for OnDeath and OnHit, with inherited velocity, the 4,096-event cap and self-targets;
- the eight presets of spec §4.1;
- the conformance cases `particle_world` and `particle_presets`.

**Architecture:**
- **What P3 edits.** P3 fills the five hooks that P2-1 left in section 10 of `internal/wasbas/prelude/particles.bas` and replaces the eleven P3-owned public stubs (Part 0 §8.7 and §9). It appends private helpers in sections 11–14 and never touches the classes (Part 0 D2).
- **Zones.**
  - Zones live in the `__PtWorld` arrays.
  - Each zone procedure checks all its arguments before it takes a slot, so an error never leaks a zone.
  - `__PtNewZone` takes the lowest free slot. `FreeParticleZone` clears the kind and raises the generation by one.
  - `nforce` and `nsolid` are kept exact, so P2's `__PtStep` skips the hooks when they are not needed.
- **Pass loops.** The force pass and the collision pass loop over the zones in slot order. For each zone they loop over the emitter's particles `[0, count)`, and they stop after the last live zone of their kind.
- **Collision.**
  - Collision uses the start positions in `w.ox` and `w.oy`.
  - A ground is a one-sided crossing test: start y < g ≤ end y.
  - A wall is a point-in-rectangle test. The entry side comes from the start position. When the start lies outside on both axes, a slab comparison decides which side was crossed last.
  - Every contact puts the particle 0.01 px outside the surface, so the next step's test sees it outside again (resting contact).
  - Every contact computes the bounced velocity: the normal part times −bounce, or 0 at or below 30 px/s, and the tangential part times 1 − friction. Bounce keeps that velocity. Stick zeroes the velocity and sets `__PT_STUCK`. Die sets `__PT_KILL`.
  - A die contact, or any contact above 30 px/s, queues OnHit with the bounced velocity times the inherit fraction.
- **Events and presets.** Events go through the 4,096-entry queue, which `UpdateParticles` runs after all emitters have stepped. A preset is a name lookup plus one `Select` that calls the public setters.
- **Maths.** P3 code uses only `+ - * /`, `Sqr`, `Abs` and comparisons. It has no RNG of its own (Part 0 D13).

**Tech Stack:**
- WasBas BASIC (the prelude).
- The Go conformance runner and `go run ./cmd/wasbas-dev run` for throwaway programs.
- The Node replay `npm run test:wasbas`.

**Files:**
- `internal/wasbas/prelude/particles.bas` (modified): section 10 hooks, section 6 stubs `ParticlePreset`, `ParticleCollide`, `ParticleOnDeath` and `ParticleOnHit`, section 11 zone procedures and helpers, sections 12–14 helpers (P3-1 … P3-4).
- `internal/wasbas/testdata/conformance/particle_world.bas` (new) and `particle_world.out` (generated): zones, collision and sub-emitters (P3-5).
- `internal/wasbas/testdata/conformance/particle_presets.bas` (new) and `particle_presets.out` (generated): the eight presets (P3-5).
- `C:/disposable/wasbas/particles2d/p3/*` (outside the repo, never committed): throwaway programs and their expected output (P3-1 … P3-4).
---

## Part 0 change requests

1. **Banner lines of sections 11–14 (§8.1).**
   - Resolved by the coordinator (2026-12-21): P2-1 already writes these four banners as exactly these single lines (dash form), and every P3 Old text and grep below uses them:
     - `' ---- 11. Public zone procedures ----`
     - `' ---- 12. Collision helpers ----`
     - `' ---- 13. Sub-emitter queue ----`
     - `' ---- 14. Presets ----`
   - Evidence: §8.1 requires the banners but pins no text. §8.7 puts the P3 helpers into sections 11–14, and §15 requires exact Old texts.
   - Reason: P3-2, P3-3 and P3-4 insert their helpers directly after these banners.
   - Fallback in each step: the step greps the banner. If P2-1 wrote other text, the executor uses the banner line that the grep prints as the Old text and keeps it unchanged at the top of New.
2. **Zone liveness (§8.4).**
   - Clarification: `__PtZone(h)` treats zone slot `s` as live when `w.zkind(s) <> 0` and `w.zgen(s)` equals the handle's generation. It fails with 5 when `__pt Is Nothing`.
   - P3 frees a slot by setting `zkind` to 0 and raising `zgen` by 1. It never takes again a slot whose `zgen` is above 4,194,303.
   - Evidence: §8.2 says "Zone kinds: 0 free"; §8.4 says "valid only if the slot is live and its egen or zgen equals gen".
   - Reason: P2-2 writes the decoder and P3-1 writes the allocation, so both must use one rule.
3. **Inherited OnHit velocity (§8.7, row `__PtCollide`).**
   - Clarification: the `vx·m.hitInh, vy·m.hitInh` in the `__PtQueue` call use the bounced velocity of the contact, in all three modes. The bounced velocity is the normal part × (−bounce), or 0 for a contact at or below 30 px/s, plus the tangential part × (1 − friction).
   - Evidence: neither the §8.7 row nor spec §4.3–4.4 says whether the velocity before or after the contact is meant.
   - Reason: after the contact a stuck particle has velocity 0 and a killed particle has none, so inherit would be pointless for stick and die. P4 documents the rule.
4. **Removing a link (§9 rows 14–15).**
   - Clarification: with `count = 0`, `target` is not checked. `ParticleOnDeath e, 0, 0` removes the link even after the old target was freed.
   - Evidence: §9 rows 14–15 say "0 removes the link".
   - Reason: a link to a freed target can be removed without first creating a dummy emitter.

## Rules for this part

- Run every command from the repository root. Start each Git Bash call with `cd /c/Users/Andi/Documents/repo/AuraGo &&` (Part 0 §12.1).
- Agents: maker-agent for edits and Generate steps, test-agent for test runs, debug-agent for failures.
- Old texts are byte-exact copies of Part 0 §8.7 (hook stubs) and §9 (public stub signature lines, each followed by `    __PtFail(5)`, then `    Return 0` for Functions, then `End Sub` or `End Function`). Every Old block occurs exactly once.
- BASIC prelude procedures are not in the GitNexus index. Each "callers" step lists them with `git grep` (Part 0 §12.3). There is no risk line to copy, so report the grep output instead.
- P3 touches no live-state value of Part 0 §12.4 and no single-line shared file of D12.
- Throwaway programs live in `C:/disposable/wasbas/particles2d/p3/`. They are never committed (Part 0 §10.1 row P2-1…P3-4).
- If a test fails in a file the task did not touch, wait 60 s and re-run it once, then report (Part 0 §12.2).

---

### Task P3-1: Zones: the seven zone procedures and `__PtZones`

**Files:**
- Modify: `internal/wasbas/prelude/particles.bas`
  - section 10: hook `__PtZones`;
  - section 11: `ParticleWind`, `ParticleAttractor`, `ParticleGround`, `ParticleWall`, `MoveParticleZone`, `ParticleZoneForce`, `FreeParticleZone`, plus the new helpers `__PtNewZone`, `__PtWindApply` and `__PtPullApply`.
- Test: `C:/disposable/wasbas/particles2d/p3/zones.bas` (throwaway) and `go test ./internal/wasbas/prelude/...`

Minimal tests (Part 0 §10.1):
- zero prelude diagnostics;
- the two maths greps;
- one throwaway run that checks handles, moves, forces, frees and errors.

Counts cannot show the physical effect of wind and attractors without collision, so P3-2 and `particle_world` (P3-5) check it.

- [ ] **Step 1: Preconditions and callers**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/prelude/particles.bas && mkdir -p /c/disposable/wasbas/particles2d/p3
```
Expected: no output.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git grep -n "__PtZones\|nforce\|ParticleWind\|ParticleAttractor\|ParticleGround\|ParticleWall\|MoveParticleZone\|ParticleZoneForce\|FreeParticleZone" -- internal/wasbas/prelude/particles.bas
```
Expected:
- the field `Public nforce As Integer`;
- the `__PtZones` stub and its one call in `__PtStep`, behind `m.zf > 0 And w.nforce > 0`;
- the seven zone stubs, whose signature lines match Part 0 §9 rows 22–28;
- possibly mentions in the header comment.

Nothing else may call these names.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git grep -n "__PtNewZone\|__PtWindApply\|__PtPullApply" -- internal/wasbas/prelude/particles.bas
```
Expected: no output, because the helper names are free.

Report "BASIC prelude, not indexed (Part 0 §12.3)" together with the grep output.

- [ ] **Step 2: Write the throwaway test**

```bash
test ! -e /c/disposable/wasbas/particles2d/p3/zones.bas && echo free
```
Expected: `free`.

File: `C:/disposable/wasbas/particles2d/p3/zones.bas`
```basic
' P3-1 throwaway: zone handles, moves, forces, frees and errors
Dim i As Integer
Dim e As Integer = CreateParticles(10)
Dim a As Integer = ParticleWind(10, 0)
Dim b As Integer = ParticleAttractor(0, 0, 50, 100)
Dim c As Integer = ParticleGround(100)
Dim d As Integer = ParticleWall(0, 0, 10, 10)
Print e & " " & a & " " & b & " " & c & " " & d
MoveParticleZone a, 5, 5
MoveParticleZone c, 0, 200
ParticleZoneForce a, 1, 2
ParticleZoneForce b, -50
FreeParticleZone b
b = ParticleAttractor(1, 1, 5, 5)
Print b
Try
    ParticleZoneForce c, 1
Catch ex As RuntimeError
    Print "force on a ground " & ex.Number & " line " & ex.Line
End Try
Try
    MoveParticleZone 258, 0, 0
Catch ex As RuntimeError
    Print "freed zone " & ex.Number
End Try
Try
    MoveParticleZone e, 0, 0
Catch ex As RuntimeError
    Print "emitter as zone " & ex.Number
End Try
Try
    d = ParticleAttractor(0, 0, 0, 1)
Catch ex As RuntimeError
    Print "radius 0 " & ex.Number
End Try
Try
    For i = 1 To 70
        c = ParticleGround(1)
    Next
Catch ex As RuntimeError
    Print "zone " & i & " " & ex.Number & " line " & ex.Line
End Try
UpdateParticles 0.05
Print "updated " & ParticleCount()
```

- [ ] **Step 3: Run it and watch it fail**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/p3/zones.bas; echo "exit $?"
```
Expected:
- stdout is empty;
- stderr has one line `runtime error 5 (…) at …:4:…`, from the `ParticleWind` stub (CallerLines puts the error on user line 4);
- `exit 4`.

- [ ] **Step 4: Fill the `__PtZones` hook**

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtZones(w As __PtWorld, m As __PtEmitter, dt As Double, count As Integer)
End Sub
```
New:
```basic
' __PtZones adds every wind and attractor acceleration, times the zone factor of m and dt, to the velocity of
' the particles [0, count) of m that are not stuck, at their positions from the start of the update (Part 0
' contract F, section 8.7). Zones act in slot order; the loop ends after the last of the w.nforce force zones.
Private Sub __PtZones(w As __PtWorld, m As __PtEmitter, dt As Double, count As Integer)
    Dim k As Integer
    Dim seen As Integer
    Dim f As Double = m.zf * dt
    For k = 0 To __PT_MAXZ - 1
        If w.zkind(k) = 1 Then
            __PtWindApply(m, count, w.zfx(k) * f, w.zfy(k) * f, w.zx(k), w.zy(k), w.zw(k), w.zh(k))
            seen += 1
        ElseIf w.zkind(k) = 2 Then
            __PtPullApply(m, count, w.zx(k), w.zy(k), w.zw(k), w.zfx(k) * f)
            seen += 1
        End If
        If seen >= w.nforce Then Exit For
    Next
End Sub
```

- [ ] **Step 5: Write the four creating procedures**

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
Public Function ParticleWind(forceX As Double, forceY As Double, Optional x As Double = 0, Optional y As Double = 0, Optional width As Double = 0, Optional height As Double = 0) As Integer
    __PtFail(5)
    Return 0
End Function
```
New:
```basic
' ParticleWind adds a wind zone: an acceleration of forceX, forceY in px/s per second inside the rectangle
' with its top left at x, y. A width or height of 0 means everywhere. A 65th zone is error 7.
Public Function ParticleWind(forceX As Double, forceY As Double, Optional x As Double = 0, Optional y As Double = 0, Optional width As Double = 0, Optional height As Double = 0) As Integer
    Dim w As __PtWorld = __PtW()
    Dim s As Integer
    __PtCheck(forceX, -1E300, 1E300)
    __PtCheck(forceY, -1E300, 1E300)
    __PtCheck(x, -1E300, 1E300)
    __PtCheck(y, -1E300, 1E300)
    __PtCheck(width, 0, 1E300)
    __PtCheck(height, 0, 1E300)
    s = __PtNewZone(1)
    w.zx(s) = x
    w.zy(s) = y
    w.zw(s) = width
    w.zh(s) = height
    w.zfx(s) = forceX
    w.zfy(s) = forceY
    Return __PtHandle(w.zgen(s), __PT_ZONE, s)
End Function
```

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
Public Function ParticleAttractor(x As Double, y As Double, radius As Double, strength As Double) As Integer
    __PtFail(5)
    Return 0
End Function
```
New:
```basic
' ParticleAttractor adds an attractor at x, y: it pulls with strength * (1 - d / radius) px/s per second
' towards the centre, falling to 0 at the radius (> 0). A negative strength repels.
Public Function ParticleAttractor(x As Double, y As Double, radius As Double, strength As Double) As Integer
    Dim w As __PtWorld = __PtW()
    Dim s As Integer
    __PtCheck(x, -1E300, 1E300)
    __PtCheck(y, -1E300, 1E300)
    __PtCheck(radius, 0, 1E300)
    __PtCheck(strength, -1E300, 1E300)
    If radius = 0 Then __PtFail(5)
    s = __PtNewZone(2)
    w.zx(s) = x
    w.zy(s) = y
    w.zw(s) = radius
    w.zfx(s) = strength
    Return __PtHandle(w.zgen(s), __PT_ZONE, s)
End Function
```

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
Public Function ParticleGround(y As Double) As Integer
    __PtFail(5)
    Return 0
End Function
```
New:
```basic
' ParticleGround adds a horizontal line at y. Particles of colliding emitters that cross it downwards collide.
Public Function ParticleGround(y As Double) As Integer
    Dim w As __PtWorld = __PtW()
    Dim s As Integer
    __PtCheck(y, -1E300, 1E300)
    s = __PtNewZone(3)
    w.zy(s) = y
    Return __PtHandle(w.zgen(s), __PT_ZONE, s)
End Function
```

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
Public Function ParticleWall(x As Double, y As Double, width As Double, height As Double) As Integer
    __PtFail(5)
    Return 0
End Function
```
New:
```basic
' ParticleWall adds a solid rectangle with its top left at x, y; width and height are > 0.
Public Function ParticleWall(x As Double, y As Double, width As Double, height As Double) As Integer
    Dim w As __PtWorld = __PtW()
    Dim s As Integer
    __PtCheck(x, -1E300, 1E300)
    __PtCheck(y, -1E300, 1E300)
    __PtCheck(width, 0, 1E300)
    __PtCheck(height, 0, 1E300)
    If width = 0 OrElse height = 0 Then __PtFail(5)
    s = __PtNewZone(4)
    w.zx(s) = x
    w.zy(s) = y
    w.zw(s) = width
    w.zh(s) = height
    Return __PtHandle(w.zgen(s), __PT_ZONE, s)
End Function
```

- [ ] **Step 6: Write move, force, free and the zone helpers**

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
Public Sub MoveParticleZone(z As Integer, x As Double, y As Double)
    __PtFail(5)
End Sub
```
New:
```basic
' MoveParticleZone moves the top left of a wind zone or wall, the centre of an attractor, or the line of a
' ground (x is then ignored).
Public Sub MoveParticleZone(z As Integer, x As Double, y As Double)
    Dim w As __PtWorld = __PtW()
    Dim s As Integer = __PtZone(z)
    __PtCheck(x, -1E300, 1E300)
    __PtCheck(y, -1E300, 1E300)
    If w.zkind(s) <> 3 Then w.zx(s) = x
    w.zy(s) = y
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
Public Sub ParticleZoneForce(z As Integer, forceX As Double, Optional forceY As Double = 0)
    __PtFail(5)
End Sub
```
New:
```basic
' ParticleZoneForce sets the acceleration of a wind zone (forceX, forceY) or the strength of an attractor
' (forceX). A ground or a wall is error 5.
Public Sub ParticleZoneForce(z As Integer, forceX As Double, Optional forceY As Double = 0)
    Dim w As __PtWorld = __PtW()
    Dim s As Integer = __PtZone(z)
    __PtCheck(forceX, -1E300, 1E300)
    __PtCheck(forceY, -1E300, 1E300)
    If w.zkind(s) = 1 Then
        w.zfx(s) = forceX
        w.zfy(s) = forceY
    ElseIf w.zkind(s) = 2 Then
        w.zfx(s) = forceX
    Else
        __PtFail(5)
    End If
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
Public Sub FreeParticleZone(z As Integer)
    __PtFail(5)
End Sub
```
New:
```basic
' FreeParticleZone removes a zone. Its handle becomes invalid; the slot is used again with the next generation.
Public Sub FreeParticleZone(z As Integer)
    Dim w As __PtWorld = __PtW()
    Dim s As Integer = __PtZone(z)
    If w.zkind(s) <= 2 Then
        w.nforce -= 1
    Else
        w.nsolid -= 1
    End If
    w.zkind(s) = 0
    w.zgen(s) = w.zgen(s) + 1
    w.zcount -= 1
End Sub

' __PtNewZone takes the lowest free zone slot for kind (1 wind, 2 attractor, 3 ground, 4 wall), clears its
' geometry and force, counts it in zcount and in nforce or nsolid, and returns the slot. A slot whose
' generation has passed 4,194,303 is never taken again (Part 0 section 8.4). A 65th live zone, or no slot
' left, is error 7.
Private Function __PtNewZone(kind As Integer) As Integer
    Dim w As __PtWorld = __PtW()
    Dim s As Integer
    If w.zcount < __PT_MAXZ Then
        For s = 0 To __PT_MAXZ - 1
            If w.zkind(s) = 0 AndAlso w.zgen(s) <= 4194303 Then
                w.zkind(s) = kind
                w.zx(s) = 0
                w.zy(s) = 0
                w.zw(s) = 0
                w.zh(s) = 0
                w.zfx(s) = 0
                w.zfy(s) = 0
                w.zcount += 1
                If kind <= 2 Then
                    w.nforce += 1
                Else
                    w.nsolid += 1
                End If
                Return s
            End If
        Next
    End If
    __PtFail(7)
    Return 0
End Function

' __PtWindApply adds ax, ay to the velocity of the particles [0, count) of m that are not stuck and lie in
' the rectangle with its top left at x, y and the size wd x ht; a width or height of 0 means everywhere.
Private Sub __PtWindApply(m As __PtEmitter, count As Integer, ax As Double, ay As Double, x As Double, y As Double, wd As Double, ht As Double)
    Dim i As Integer
    Dim x2 As Double = x + wd
    Dim y2 As Double = y + ht
    Dim everywhere As Boolean = (wd = 0) OrElse (ht = 0)
    For i = 0 To count - 1
        If (m.pf(i) And __PT_STUCK) = 0 Then
            If everywhere OrElse (m.px(i) >= x AndAlso m.px(i) <= x2 AndAlso m.py(i) >= y AndAlso m.py(i) <= y2) Then
                m.vx(i) = m.vx(i) + ax
                m.vy(i) = m.vy(i) + ay
            End If
        End If
    Next
End Sub

' __PtPullApply pulls the particles [0, count) of m that are not stuck towards cx, cy: the speed change is
' s * (1 - d / r) along the unit vector to the centre, where s is strength * zone factor * dt. Nothing
' happens at the centre itself and at or beyond the radius r.
Private Sub __PtPullApply(m As __PtEmitter, count As Integer, cx As Double, cy As Double, r As Double, s As Double)
    Dim i As Integer
    Dim dx As Double
    Dim dy As Double
    Dim d2 As Double
    Dim a As Double
    Dim r2 As Double = r * r
    Dim sr As Double = s / r
    For i = 0 To count - 1
        If (m.pf(i) And __PT_STUCK) = 0 Then
            dx = cx - m.px(i)
            dy = cy - m.py(i)
            d2 = dx * dx + dy * dy
            If d2 < r2 AndAlso d2 > 0 Then
                a = s / Sqr(d2) - sr
                m.vx(i) = m.vx(i) + dx * a
                m.vy(i) = m.vy(i) + dy * a
            End If
        End If
    Next
End Sub
```

- [ ] **Step 7: Run the prelude tests and the maths greps**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/prelude/... -count=1
```
Expected: `ok  	aurago/internal/wasbas/prelude`, with no diagnostic for `particles` from `TestModulesCompile`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/prelude/particles.bas
```
Expected: no output (exit status 1).

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nE "^[^']*\^" internal/wasbas/prelude/particles.bas
```
Expected: no output (exit status 1).

- [ ] **Step 8: Run the throwaway test and see it pass**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/p3/zones.bas; echo "exit $?"
```
Expected: stderr is empty, then this stdout and `exit 0`:
```
1 257 258 259 260
770
force on a ground 5 line 17
freed zone 5
emitter as zone 5
radius 0 5
zone 61 7 line 38
updated 0
```
Why:
- The first emitter handle is 1, and the zone handles start at 257 (Part 0 §8.4).
- The freed slot 1 comes back with generation 1, so the handle is 512 + 256 + 1 + 1 = 770.
- Four zones are live, so the 61st `ParticleGround` in the loop is the 65th zone.

- [ ] **Step 9: Detect changes and commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```
Expected: the only file of this work in the list is `internal/wasbas/prelude/particles.bas`. Other sessions' files are expected. On `partial: true` or `truncated: true`, re-run.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): add the particle zones (wind, attractor, ground, wall)" -- internal/wasbas/prelude/particles.bas
```
Expected: the commit stat names one file. Exit 1 means a race: retry after 10 s, up to six times.

### Task P3-2: Collision with grounds and walls

**Files:**
- Modify: `internal/wasbas/prelude/particles.bas`
  - section 6: `ParticleCollide`;
  - section 10: hook `__PtCollide`;
  - section 12: the new helpers `__PtGroundHits`, `__PtWallHits` and `__PtContact`.
- Test: `C:/disposable/wasbas/particles2d/p3/collide.bas` (throwaway) and `go test ./internal/wasbas/prelude/...`

Minimal tests (Part 0 §10.1): zero diagnostics, the maths greps and one throwaway run.

The throwaway counts die contacts with a ground and with two walls, and it shows that an attractor (from P3-1) pulls particles into a wall. Bounce and stick only become visible in counts once OnHit exists. P3-3 checks them with the full `particle_world` program.

- [ ] **Step 1: Preconditions, callers and the section 12 banner**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/prelude/particles.bas && git grep -n "__PtCollide\|ParticleCollide\|nsolid\|__PtQueue" -- internal/wasbas/prelude/particles.bas
```
Expected:
- git status prints nothing;
- grep shows the field `Public nsolid As Integer`;
- the `nsolid` updates in P3-1's `__PtNewZone` and `FreeParticleZone`;
- the `ParticleCollide` stub;
- the `__PtCollide` stub and its one call in `__PtStep`, behind `m.collide <> 0 And w.nsolid > 0`;
- the `__PtQueue` stub.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git grep -n "__PtGroundHits\|__PtWallHits\|__PtContact" -- internal/wasbas/prelude/particles.bas
```
Expected: no output.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -n "^' ---- 1[1-4]\. " internal/wasbas/prelude/particles.bas
```
Expected: four lines in this order: `' ---- 11. Public zone procedures ----`, `' ---- 12. Collision helpers ----`, `' ---- 13. Sub-emitter queue ----`, `' ---- 14. Presets ----` (Part 0 change request 1).

If the output differs, run `grep -n -i "collision helpers" internal/wasbas/prelude/particles.bas`. The line that is the section 12 banner (not a mention in the header comment) is then the Old text of Step 6. Keep it unchanged as the first line of New.

Report "BASIC prelude, not indexed (Part 0 §12.3)" together with the grep output.

- [ ] **Step 2: Write the throwaway test**

```bash
test ! -e /c/disposable/wasbas/particles2d/p3/collide.bas && echo free
```
Expected: `free`.

File: `C:/disposable/wasbas/particles2d/p3/collide.bas`
```basic
' P3-2 throwaway: die collisions with a ground and two walls, and an attractor pulling dust into a wall
Dim z As Integer
Sub Tick(n As Integer)
    Dim k As Integer
    For k = 1 To n
        UpdateParticles 0.05
    Next
End Sub
Function Fresh(x As Double, y As Double, speed As Double, heading As Double, burst As Integer) As Integer
    Dim h As Integer = CreateParticles(20)
    ParticleRate h, 0, 100
    ParticleMotion h, speed, heading, 0, 0, 0, 0
    ParticlePosition h, x, y, True
    ParticleCollide h, "die"
    ParticleBurst h, burst
    Return h
End Function
z = ParticleGround(98)
z = ParticleWall(495, -10, 30, 20)
z = ParticleWall(300, 0, 20, 300)
z = ParticleAttractor(500, 0, 100, 4000)
Dim rain As Integer = Fresh(0, 0, 100, 90, 10)
Dim dust As Integer = Fresh(450, 0, 0, 0, 5)
Dim side As Integer = Fresh(252, 50, 100, 0, 3)
Tick 3
Print ParticleCount(rain) & " " & ParticleCount(dust) & " " & ParticleCount(side)
Tick 1
Print ParticleCount(rain) & " " & ParticleCount(dust) & " " & ParticleCount(side)
Tick 16
Print ParticleCount(rain) & " " & ParticleCount(dust) & " " & ParticleCount(side)
Try
    ParticleCollide rain, "splat"
Catch ex As RuntimeError
    Print "mode " & ex.Number & " line " & ex.Line
End Try
Try
    ParticleCollide rain, "bounce", 1.5
Catch ex As RuntimeError
    Print "bounce " & ex.Number
End Try
ParticleCollide rain, "NONE"
Print "done"
```

- [ ] **Step 3: Run it and watch it fail**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/p3/collide.bas; echo "exit $?"
```
Expected: stdout is empty, stderr has one line `runtime error 5 (…) at …:14:…` (the `ParticleCollide` stub), and `exit 4`.

- [ ] **Step 4: Write `ParticleCollide`**

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
Public Sub ParticleCollide(e As Integer, mode As String, Optional bounce As Double = 0.4, Optional friction As Double = 0.2)
    __PtFail(5)
End Sub
```
New:
```basic
' ParticleCollide sets how e's particles meet grounds and walls: "none", "bounce" (normal speed times
' -bounce, tangential speed times 1 - friction, resting at or below 30 px/s), "stick" (stops for good) or
' "die". bounce and friction are 0-1. Particles that stuck earlier stay stuck when the mode changes.
Public Sub ParticleCollide(e As Integer, mode As String, Optional bounce As Double = 0.4, Optional friction As Double = 0.2)
    Dim m As __PtEmitter = __PtEm(e)
    Dim c As Integer
    Select Case LCase(mode)
        Case "none"
            c = 0
        Case "bounce"
            c = 1
        Case "stick"
            c = 2
        Case "die"
            c = 3
        Case Else
            __PtFail(5)
    End Select
    __PtCheck(bounce, 0, 1)
    __PtCheck(friction, 0, 1)
    m.collide = c
    m.bounce = bounce
    m.friction = friction
End Sub
```

- [ ] **Step 5: Fill the `__PtCollide` hook**

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtCollide(w As __PtWorld, m As __PtEmitter, dt As Double, count As Integer)
End Sub
```
New:
```basic
' __PtCollide tests the particles [0, count) of m, which this update integrated, against every ground and
' wall in slot order (Part 0 contract F, section 8.7). Their start positions are in w.ox and w.oy. Stuck and
' killed particles are skipped; particles born in this update (index >= count) collide from the next update
' on (D14). The loop ends after the last of the w.nsolid solid zones.
Private Sub __PtCollide(w As __PtWorld, m As __PtEmitter, dt As Double, count As Integer)
    Dim k As Integer
    Dim seen As Integer
    For k = 0 To __PT_MAXZ - 1
        If w.zkind(k) = 3 Then
            __PtGroundHits(w, m, count, w.zy(k))
            seen += 1
        ElseIf w.zkind(k) = 4 Then
            __PtWallHits(w, m, count, w.zx(k), w.zy(k), w.zx(k) + w.zw(k), w.zy(k) + w.zh(k))
            seen += 1
        End If
        If seen >= w.nsolid Then Exit For
    Next
End Sub
```

- [ ] **Step 6: Insert the collision helpers into section 12**

Edit: `internal/wasbas/prelude/particles.bas` (an anchored insertion after the section 12 banner; see Step 1 for the fallback)
Old:
```basic
' ---- 12. Collision helpers ----
```
New:
```basic
' ---- 12. Collision helpers ----

' __PtGroundHits tests the particles [0, count) of m against the ground line y = g. A particle collides when
' it crossed the line downwards in this step (start y < g <= end y); it is put 0.01 px above the line.
Private Sub __PtGroundHits(w As __PtWorld, m As __PtEmitter, count As Integer, g As Double)
    Dim i As Integer
    For i = 0 To count - 1
        If m.py(i) >= g AndAlso w.oy(i) < g Then
            If (m.pf(i) And (__PT_STUCK Or __PT_KILL)) = 0 Then
                m.py(i) = g - 0.01
                __PtContact(w, m, i, False)
            End If
        End If
    Next
End Sub

' __PtWallHits tests the particles [0, count) of m against the wall x1..x2, y1..y2. A particle that ends the
' step inside entered through the side whose slab its start position lies outside of. When the start lies
' outside on both axes, the side crossed last decides (gap x * |dy| >= gap y * |dx| means the x side). The
' particle is put 0.01 px outside that side. A particle that started inside is left alone, and a wall thinner
' than one step of motion can be tunnelled (spec 4.3).
Private Sub __PtWallHits(w As __PtWorld, m As __PtEmitter, count As Integer, x1 As Double, y1 As Double, x2 As Double, y2 As Double)
    Dim i As Integer
    Dim ox As Double
    Dim oy As Double
    Dim ex As Double
    Dim ey As Double
    For i = 0 To count - 1
        If m.px(i) >= x1 AndAlso m.px(i) <= x2 AndAlso m.py(i) >= y1 AndAlso m.py(i) <= y2 Then
            If (m.pf(i) And (__PT_STUCK Or __PT_KILL)) = 0 Then
                ox = w.ox(i)
                oy = w.oy(i)
                ex = -1
                ey = -1
                If ox < x1 Then
                    ex = x1 - ox
                ElseIf ox > x2 Then
                    ex = ox - x2
                End If
                If oy < y1 Then
                    ey = y1 - oy
                ElseIf oy > y2 Then
                    ey = oy - y2
                End If
                If ex >= 0 AndAlso (ey < 0 OrElse ex * Abs(m.py(i) - oy) >= ey * Abs(m.px(i) - ox)) Then
                    If ox < x1 Then
                        m.px(i) = x1 - 0.01
                    Else
                        m.px(i) = x2 + 0.01
                    End If
                    __PtContact(w, m, i, True)
                ElseIf ey >= 0 Then
                    If oy < y1 Then
                        m.py(i) = y1 - 0.01
                    Else
                        m.py(i) = y2 + 0.01
                    End If
                    __PtContact(w, m, i, False)
                End If
            End If
        End If
    Next
End Sub

' __PtContact answers a contact of particle i of m with a surface; the caller has already put the particle
' on the surface. vertical is True for the left and right sides of a wall (normal along x) and False for
' grounds and the top and bottom of walls (normal along y). The bounced velocity has the normal part times
' -bounce (0 at or below 30 px/s normal speed: the particle rests) and the tangential part times
' 1 - friction. bounce gives the particle that velocity, stick stops it for good and die kills it. A die
' contact, or any contact above 30 px/s, queues the OnHit burst with the bounced velocity times inherit.
Private Sub __PtContact(w As __PtWorld, m As __PtEmitter, i As Integer, vertical As Boolean)
    Dim vn As Double
    Dim vt As Double
    Dim hit As Boolean
    If vertical Then
        vn = m.vx(i)
        vt = m.vy(i)
    Else
        vn = m.vy(i)
        vt = m.vx(i)
    End If
    hit = Abs(vn) > 30
    If hit Then
        vn = -vn * m.bounce
    Else
        vn = 0
    End If
    vt = vt * (1 - m.friction)
    If m.collide = 1 Then
        If vertical Then
            m.vx(i) = vn
            m.vy(i) = vt
        Else
            m.vx(i) = vt
            m.vy(i) = vn
        End If
    ElseIf m.collide = 2 Then
        m.vx(i) = 0
        m.vy(i) = 0
        m.pf(i) = m.pf(i) Or __PT_STUCK
    Else
        m.pf(i) = m.pf(i) Or __PT_KILL
        hit = True
    End If
    If hit AndAlso m.hitN > 0 Then
        If vertical Then
            __PtQueue(w, m.hitT, m.hitN, m.px(i), m.py(i), vn * m.hitInh, vt * m.hitInh)
        Else
            __PtQueue(w, m.hitT, m.hitN, m.px(i), m.py(i), vt * m.hitInh, vn * m.hitInh)
        End If
    End If
End Sub
```

- [ ] **Step 7: Run the prelude tests and the maths greps**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/prelude/... -count=1
```
Expected: `ok  	aurago/internal/wasbas/prelude`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/prelude/particles.bas
```
Expected: no output.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nE "^[^']*\^" internal/wasbas/prelude/particles.bas
```
Expected: no output.

- [ ] **Step 8: Run the throwaway test and see it pass**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/p3/collide.bas; echo "exit $?"
```
Expected: stderr is empty, then this stdout and `exit 0`:
```
10 5 3
10 0 3
0 0 0
mode 5 line 32
bounce 5
done
```
Why (dt 0.05, drag 0 and gravity 0, so velocities stay exact):
- **rain** falls 5 px per update: y = 95 after update 19 and 100 ≥ 98 at update 20, so it dies at update 20.
- **side** moves 5 px per update from x = 252: 297 after update 9, then 302, inside the wall from 300 to 320, so it dies at update 10.
- **dust** is pulled towards (500, 0). With s = 4000·0.05 = 200, the pull per update is 200/d − 2 times the distance. That gives x = 455, 465.5, 482.55, then 507.85, which is inside the wall from 495 to 525, so it dies at update 4.

On a mismatch, hand the output to debug-agent. A wrong rain or side line points to the ground or wall test, and a wrong dust line points to `__PtPullApply`.

- [ ] **Step 9: Detect changes and commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```
Expected: the only file of this work in the list is `internal/wasbas/prelude/particles.bas`. On partial or truncated output, re-run.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): add particle collision with grounds and walls (bounce, stick, die)" -- internal/wasbas/prelude/particles.bas
```
Expected: the commit stat names one file.

### Task P3-3: Sub-emitters: OnDeath, OnHit and the event queue

**Files:**
- Modify: `internal/wasbas/prelude/particles.bas`
  - section 6: `ParticleOnDeath` and `ParticleOnHit`;
  - section 10: the hooks `__PtDied`, `__PtQueue` and `__PtRunEvents`;
  - section 13: the new helper `__PtLinkOk`.
- Test:
  - `C:/disposable/wasbas/particles2d/p3/world.bas` (throwaway; its text is the later `particle_world.bas`);
  - `C:/disposable/wasbas/particles2d/p3/world.expected`;
  - `go test ./internal/wasbas/prelude/...`.

Minimal tests: zero diagnostics, the maths greps, and one run of the full world program, whose output was worked out by hand (Part 0 §10.2). It covers:
- wind, the attractor, the ground and walls;
- bounce, stick and die;
- the OnHit and OnDeath counts, the self-target and the capacity bound;
- the zone errors.

- [ ] **Step 1: Preconditions, callers and the section 13 banner**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/prelude/particles.bas && git grep -n "__PtDied\|__PtQueue\|__PtRunEvents\|ParticleOnDeath\|ParticleOnHit\|qlen" -- internal/wasbas/prelude/particles.bas
```
Expected:
- the two public stubs;
- the three hook stubs;
- the call of `__PtDied` in the kill pass of `__PtStep` (behind `m.deathN > 0`);
- the two `__PtQueue` calls in P3-2's `__PtContact`;
- the call of `__PtRunEvents` in `UpdateParticles` (behind `w.qlen > 0`);
- the field `Public qlen As Integer`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git grep -n "__PtLinkOk" -- internal/wasbas/prelude/particles.bas; grep -n "^' ---- 13\. " internal/wasbas/prelude/particles.bas
```
Expected:
- the first command prints nothing;
- the second prints exactly `' ---- 13. Sub-emitter queue ----` with its line number. If not, use the line that `grep -n -i "sub-emitter queue"` shows as the section 13 banner as Old in Step 7 (Part 0 change request 1).

- [ ] **Step 2: Write the throwaway program**

```bash
test ! -e /c/disposable/wasbas/particles2d/p3/world.bas && test ! -e /c/disposable/wasbas/particles2d/p3/world.expected && echo free
```
Expected: `free`.

File: `C:/disposable/wasbas/particles2d/p3/world.bas`
```basic
' particle_world: wind, attractor, ground and wall zones, bounce, stick and die, OnDeath and OnHit counts, zone errors
Dim i, z, hits As Integer
Sub Show(n As Integer, title As String, em As Integer)
    Dim k As Integer
    For k = 1 To n
        UpdateParticles 0.05
    Next
    Print title & " " & ParticleCount(em) & " hits " & ParticleCount(hits)
End Sub
Function Fresh(cap As Integer, x As Double, y As Double, speed As Double, heading As Double, life As Double, zf As Double, burst As Integer) As Integer
    Dim h As Integer = CreateParticles(cap)
    ParticleRate h, 0, life
    ParticleMotion h, speed, heading, 0, 0, 0, 0
    ParticleDrag h, 0, zf
    ParticlePosition h, x, y, True
    ParticleBurst h, burst
    Return h
End Function
hits = Fresh(1000, 0, 0, 0, 0, 1000, 0, 0)
Dim wind As Integer = ParticleWind(0, 0, 150, -50, 100, 300)
Dim pull As Integer = ParticleAttractor(0, 0, 100, 4000)
Dim ground As Integer = ParticleGround(98)
z = ParticleWall(495, -10, 30, 20)
z = ParticleWall(758, -50, 20, 100)
z = ParticleWall(660, -50, 20, 100)
ParticleZoneForce wind, 0, 400
MoveParticleZone pull, 500, 0
' rain falls at 100 px/s, ignores the zones (factor 0) and dies on the ground: two hit particles each
Dim rain As Integer = Fresh(50, 0, 0, 100, 90, 1000, 0, 10)
ParticleCollide rain, "die"
ParticleOnHit rain, hits, 2
Show 19, "rain", rain
Show 1, "rain", rain
' a leaf at rest is blown down by the wind and sticks on the ground: one hit at 280 px/s
Dim leaf As Integer = Fresh(10, 200, 0, 0, 0, 1000, 1, 1)
ParticleCollide leaf, "stick"
ParticleOnHit leaf, hits, 1
Show 13, "leaf", leaf
Show 11, "leaf", leaf
' dust at rest is pulled towards the attractor into the wall around it and dies there
Dim dust As Integer = Fresh(10, 450, 0, 0, 0, 1000, 1, 5)
ParticleCollide dust, "die"
Show 3, "dust", dust
Show 1, "dust", dust
' a ball bounces off two walls at 100 and 50 px/s (two hits) and rests when it comes back at 25 px/s
Dim ball As Integer = Fresh(10, 700, 0, 100, 0, 1000, 1, 1)
ParticleCollide ball, "bounce", 0.5, 0
ParticleOnHit ball, hits, 1
Show 12, "ball", ball
Show 120, "ball", ball
' a crackle bursts two copies of itself at each death of age until its 16 places are full
Dim crackle As Integer = Fresh(16, 0, -500, 0, 0, 0.22, 1, 1)
ParticleOnDeath crackle, crackle, 2
For i = 1 To 6
    Show 5, "crackle", crackle
Next
Print "all " & ParticleCount()
Try
    ParticleBurst ground, 1
Catch ex As RuntimeError
    Print "zone as emitter " & ex.Number & " line " & ex.Line
End Try
Try
    MoveParticleZone rain, 1, 1
Catch ex As RuntimeError
    Print "emitter as zone " & ex.Number & " line " & ex.Line
End Try
Try
    For i = 1 To 70
        z = ParticleGround(5000)
    Next
Catch ex As RuntimeError
    Print "zones " & (i - 1) & " then " & ex.Number & " line " & ex.Line
End Try
FreeParticleZone z
z = ParticleGround(5000)
Print "freed zone slot reused"
```

File: `C:/disposable/wasbas/particles2d/p3/world.expected`
```
rain 10 hits 0
rain 0 hits 20
leaf 1 hits 20
leaf 1 hits 21
dust 5 hits 21
dust 0 hits 21
ball 1 hits 22
ball 1 hits 23
crackle 2 hits 23
crackle 4 hits 23
crackle 8 hits 23
crackle 16 hits 23
crackle 16 hits 23
crackle 16 hits 23
all 41
zone as emitter 5 line 59
emitter as zone 5 line 64
zones 58 then 7 line 70
freed zone slot reused
```

How the expected lines follow from the program. All motion uses dt = 0.05, drag 0, gravity 0, spread 0 and speed spread 0, so the products 100·0.05, 20·0.05, −50·0.05 and 25·0.05 are the exact doubles 5, 1, −2.5 and 1.25. The zones are wind (slot 0), pull (1), ground (2) and the walls (3–5).
- **rain:** y = 5k. It is 95 after update 19 and 100 ≥ 98 at update 20. Ten die contacts give 2 hit particles each, so hits = 20.
- **leaf:** the wind rectangle holds x 150–250 and y −50–250, and the leaf gains 20 px/s per update. Its y is k(k+1)/2: 91 at update 13 and 105 at update 14. It sticks at 280 px/s > 30, which gives 1 hit (21). As a stuck particle it makes no more contacts.
- **dust:** see the P3-2 derivation. It dies in the wall from 495 to 525 at update 4. It has no OnHit link.
- **ball:**
  - It moves from 700 at 5 px per update and hits the wall from 758 to 778 at update 12 (x = 760), so hits = 22. It bounces at −50 from 757.99.
  - At update 44 it is at 677.99, inside the wall from 660 to 680, coming from 680.49. That is 50 px/s > 30, so it bounces to +25 and hits = 23.
  - At update 107 it reaches the first wall again at 25 px/s ≤ 30. It rests there with vx = 0 and makes no hit.
  - After update 132 the counts are ball 1 and hits 23.
- **crackle:** its life is 0.22 s, so it dies at its 5th update (age about 0.25; it is about 0.2 at update 4), and each death bursts 2. That gives 2, 4, 8, 16. Then 16 deaths try 32 spawns, but only 16 places exist.
- **all:** 23 + 0 + 1 + 0 + 1 + 16 = 41.
- **errors:** the lines are those of the user's statements (CallerLines). Six zones are live, so 58 more grounds fit and the 59th call raises 7.

- [ ] **Step 3: Run it and watch it fail**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/p3/world.bas; echo "exit $?"
```
Expected: stdout is empty, stderr has `runtime error 5 (…) at …:31:…` (the `ParticleOnHit` stub), and `exit 4`.

- [ ] **Step 4: Write `ParticleOnDeath` and `ParticleOnHit`**

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
Public Sub ParticleOnDeath(e As Integer, target As Integer, count As Integer, Optional inherit As Double = 0)
    __PtFail(5)
End Sub
```
New:
```basic
' ParticleOnDeath links the deaths of age of e's particles to target: each one bursts count (0-1000)
' particles of target where it died, passing on inherit (0-1) of its velocity. target may be e itself.
' count 0 removes the link (target is then not checked). A freed target makes the link inert.
Public Sub ParticleOnDeath(e As Integer, target As Integer, count As Integer, Optional inherit As Double = 0)
    Dim m As __PtEmitter = __PtEm(e)
    If __PtLinkOk(target, count, inherit) Then
        m.deathT = target
        m.deathN = count
        m.deathInh = inherit
    Else
        m.deathT = 0
        m.deathN = 0
        m.deathInh = 0
    End If
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
Public Sub ParticleOnHit(e As Integer, target As Integer, count As Integer, Optional inherit As Double = 0)
    __PtFail(5)
End Sub
```
New:
```basic
' ParticleOnHit links the collisions of e's particles to target: a die contact, or a bounce or stick contact
' above 30 px/s, bursts count (0-1000) particles of target at the contact point, passing on inherit (0-1) of
' the bounced velocity. target may be e itself; count 0 removes the link (target is then not checked).
Public Sub ParticleOnHit(e As Integer, target As Integer, count As Integer, Optional inherit As Double = 0)
    Dim m As __PtEmitter = __PtEm(e)
    If __PtLinkOk(target, count, inherit) Then
        m.hitT = target
        m.hitN = count
        m.hitInh = inherit
    Else
        m.hitT = 0
        m.hitN = 0
        m.hitInh = 0
    End If
End Sub
```

- [ ] **Step 5: Fill `__PtDied` and `__PtQueue`**

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtDied(w As __PtWorld, m As __PtEmitter, i As Integer)
End Sub
```
New:
```basic
' __PtDied queues the OnDeath burst of particle i of m, which dies of age, at its position with its velocity
' times the inherit fraction (Part 0 contract F, section 8.7).
Private Sub __PtDied(w As __PtWorld, m As __PtEmitter, i As Integer)
    __PtQueue(w, m.deathT, m.deathN, m.px(i), m.py(i), m.vx(i) * m.deathInh, m.vy(i) * m.deathInh)
End Sub
```

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtQueue(w As __PtWorld, target As Integer, count As Integer, x As Double, y As Double, ivx As Double, ivy As Double)
End Sub
```
New:
```basic
' __PtQueue appends one sub-emitter event: target handle, count, position and inherited velocity. Beyond
' 4,096 events in one update it drops the event silently (Part 0 contract F, section 8.7).
Private Sub __PtQueue(w As __PtWorld, target As Integer, count As Integer, x As Double, y As Double, ivx As Double, ivy As Double)
    Dim k As Integer = w.qlen
    If k >= __PT_MAXQ Then Exit Sub
    w.qt(k) = target
    w.qn(k) = count
    w.qx(k) = x
    w.qy(k) = y
    w.qvx(k) = ivx
    w.qvy(k) = ivy
    w.qlen = k + 1
End Sub
```

- [ ] **Step 6: Fill `__PtRunEvents`**

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtRunEvents(w As __PtWorld)
    w.qlen = 0
End Sub
```
New:
```basic
' __PtRunEvents runs the queued bursts in queue order once every emitter has stepped, then empties the queue.
' An event whose target is no longer a live emitter is skipped, so a freed target makes the link inert. The
' new particles first move in the next update, so chains never cascade within one call (Part 0 contract F,
' section 8.7).
Private Sub __PtRunEvents(w As __PtWorld)
    Dim k As Integer
    Dim t As __PtEmitter
    For k = 0 To w.qlen - 1
        t = __PtFind(w.qt(k))
        If Not (t Is Nothing) Then __PtBurst(t, w.qx(k), w.qy(k), w.qn(k), w.qvx(k), w.qvy(k))
    Next
    w.qlen = 0
End Sub
```

- [ ] **Step 7: Insert the link helper into section 13**

Edit: `internal/wasbas/prelude/particles.bas` (an anchored insertion after the section 13 banner; see Step 1 for the fallback)
Old:
```basic
' ---- 13. Sub-emitter queue ----
```
New:
```basic
' ---- 13. Sub-emitter queue ----

' __PtLinkOk checks the arguments of a sub-emitter link: count 0-1000 and inherit 0-1 (5). It returns False
' for count 0, which removes the link; otherwise target must be a live emitter (5) and it returns True.
Private Function __PtLinkOk(target As Integer, count As Integer, inherit As Double) As Boolean
    If count < 0 Or count > __PT_MAXSUB Then __PtFail(5)
    __PtCheck(inherit, 0, 1)
    If count = 0 Then Return False
    Return Not (__PtEm(target) Is Nothing)
End Function
```

- [ ] **Step 8: Run the prelude tests and the maths greps**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/prelude/... -count=1
```
Expected: `ok  	aurago/internal/wasbas/prelude`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/prelude/particles.bas
```
Expected: no output.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nE "^[^']*\^" internal/wasbas/prelude/particles.bas
```
Expected: no output.

- [ ] **Step 9: Run the world program and compare**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/p3/world.bas > /c/disposable/wasbas/particles2d/p3/world.got; echo "exit $?"; diff --strip-trailing-cr /c/disposable/wasbas/particles2d/p3/world.got /c/disposable/wasbas/particles2d/p3/world.expected && echo same
```
Expected: no stderr, then `exit 0` and `same`.

On a difference, hand both files to debug-agent:
- a wrong `rain`, `leaf` or `ball` line points to the P3-2 contact code or to the P2 spawn and integration order (zones before integration, drag factor exactly 1);
- a wrong `crackle` line points to the kill pass, `__PtDied` or `__PtRunEvents`;
- a wrong error line points to CallerLines (P1).

If the program itself has to change, change `world.bas` and `world.expected` together and report it, because P3-5 commits the same text.

- [ ] **Step 10: Detect changes and commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```
Expected: the only file of this work in the list is `internal/wasbas/prelude/particles.bas`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): add particle sub-emitters (OnDeath, OnHit, event queue)" -- internal/wasbas/prelude/particles.bas
```
Expected: the commit stat names one file.

### Task P3-4: Presets

**Files:**
- Modify: `internal/wasbas/prelude/particles.bas`
  - section 6: `ParticlePreset`;
  - section 14: the new helpers `__PtPresetId` and `__PtPresetMake`.
- Test:
  - `C:/disposable/wasbas/particles2d/p3/presets.bas` (throwaway; its text is the later `particle_presets.bas`);
  - `go test ./internal/wasbas/prelude/...`.

Minimal tests: zero diagnostics, the maths greps, and one run of the presets program with plausibility ranges and the step count.

How the spec §4.1 table maps to calls:
- "life L±f" is `ParticleRate e, rate, L, f`, where f is the lifeSpread fraction;
- "speed S±p %" is speed S with speedSpread p/100;
- "size A→B ±p %" is sizes A and B with sizeSpread p/100;
- "X → Y → Z" is start X, mid Y and end Z;
- "spin ±a" is `ParticleSpin e, -a, a`;
- "circle r R" or "ring r R" gives both radii R;
- "line width W" has height 0;
- "the same line" (snow) is rain's line of width 1.3·ScreenWidth.

`scale` multiplies sizes, speeds, gravity and shape extents (spec §1). Settings equal to the fresh defaults of Part 0 §8.8 (direction 270, blend add, fades 1→1 with 0.1/0.2) are not repeated.

- [ ] **Step 1: Preconditions, callers and the section 14 banner**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/prelude/particles.bas && git grep -n "ParticlePreset\|__PtPresetId\|__PtPresetMake" -- internal/wasbas/prelude/particles.bas; grep -n "^' ---- 14\. " internal/wasbas/prelude/particles.bas
```
Expected:
- git status prints nothing;
- the only `ParticlePreset` hit is its stub (plus possible header comment mentions), and there are no hits for the two helper names;
- the banner line is exactly `' ---- 14. Presets ----`. If not, use the line that `grep -n -i "presets"` shows as the section 14 banner as Old in Step 5 (Part 0 change request 1).

- [ ] **Step 2: Write the throwaway program**

```bash
test ! -e /c/disposable/wasbas/particles2d/p3/presets.bas && echo free
```
Expected: `free`.

File: `C:/disposable/wasbas/particles2d/p3/presets.bas`
```basic
' particle_presets: each of the eight presets for 60 updates of 1/60 s above a ground, with a burst for the burst-only ones
Dim names() As String
names = {"fire", "smoke", "EXPLOSION", "sparks", "embers", "Rain", "snow", "magic"}
Dim i, k, e, half As Integer
Dim gnd As Integer = ParticleGround(300)
For i = 0 To 7
    e = ParticlePreset(names(i), 320, 180)
    If i = 2 Or i = 3 Then ParticleBurst e, 120
    For k = 1 To 60
        UpdateParticles 1 / 60
        If k = 30 Then half = ParticleCount(e)
    Next
    Print names(i) & " " & half & " " & ParticleCount(e)
    FreeParticles e
Next
Try
    e = ParticlePreset("lava", 0, 0)
Catch ex As RuntimeError
    Print "unknown preset " & ex.Number & " line " & ex.Line
End Try
Try
    e = ParticlePreset("fire", 0, 0, 0)
Catch ex As RuntimeError
    Print "scale 0 " & ex.Number & " line " & ex.Line
End Try
e = ParticlePreset("Fire", 320, 180, 2)
For k = 1 To 30
    UpdateParticles 1 / 60
Next
Print "fire x2 " & ParticleCount(e)
FreeParticleZone gnd
```

- [ ] **Step 3: Run it and watch it fail**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/p3/presets.bas; echo "exit $?"
```
Expected: stdout is empty, stderr has `runtime error 5 (…) at …:7:…` (the `ParticlePreset` stub), and `exit 4`.

- [ ] **Step 4: Write `ParticlePreset`**

Edit: `internal/wasbas/prelude/particles.bas`
Old:
```basic
Public Function ParticlePreset(name As String, x As Double, y As Double, Optional scale As Double = 1) As Integer
    __PtFail(5)
    Return 0
End Function
```
New:
```basic
' ParticlePreset creates a configured emitter (spec 4.1) at x, y without a trail and returns its handle. scale
' (> 0) multiplies sizes, speeds, gravity and shape extents; every setting can be changed afterwards. An
' unknown name is error 5, and no emitter is created then. Burst-only presets wait for ParticleBurst.
Public Function ParticlePreset(name As String, x As Double, y As Double, Optional scale As Double = 1) As Integer
    Dim id As Integer = __PtPresetId(name)
    Dim h As Integer
    If id = 0 Then __PtFail(5)
    __PtCheck(scale, 0, 1E300)
    If scale = 0 Then __PtFail(5)
    __PtCheck(x, -1E300, 1E300)
    __PtCheck(y, -1E300, 1E300)
    h = __PtPresetMake(id, scale)
    ParticlePosition h, x, y, True
    Return h
End Function
```

- [ ] **Step 5: Insert the preset table into section 14**

Edit: `internal/wasbas/prelude/particles.bas` (an anchored insertion after the section 14 banner; see Step 1 for the fallback)
Old:
```basic
' ---- 14. Presets ----
```
New:
```basic
' ---- 14. Presets ----

' __PtPresetId is the number 1-8 of a preset name in any case (spec 4.1), or 0 for an unknown name.
Private Function __PtPresetId(name As String) As Integer
    Select Case LCase(name)
        Case "fire"
            Return 1
        Case "smoke"
            Return 2
        Case "explosion"
            Return 3
        Case "sparks"
            Return 4
        Case "embers"
            Return 5
        Case "rain"
            Return 6
        Case "snow"
            Return 7
        Case "magic"
            Return 8
    End Select
    Return 0
End Function

' __PtPresetMake creates the emitter of preset id with the settings of spec 4.1. "life L +- f" is
' ParticleRate's lifeSpread f; speed and size spreads are fractions. k multiplies sizes, speeds, gravity and
' shape extents. Rain and snow emit along a line 1.3 screen widths wide (ScreenWidth at creation time).
' Settings equal to the fresh defaults (Part 0 section 8.8) are not repeated.
Private Function __PtPresetMake(id As Integer, k As Double) As Integer
    Dim h As Integer
    Select Case id
        Case 1
            ' fire
            h = CreateParticles(600)
            ParticleRate h, 140, 0.9, 0.3
            ParticleMotion h, 70 * k, 270, 14, 0, -60 * k, 0.35
            ParticleDrag h, 0.6
            ParticleShape h, "line", 30 * k
            ParticleLook h, &HFFF0A0, &H5A0A00, 22 * k, 6 * k, &HFF7A1A, 0.3
            ParticleFade h, 0.9, 0, 0.05, 0.3
            ParticleSpin h, -90, 90
        Case 2
            ' smoke
            h = CreateParticles(300)
            ParticleRate h, 22, 3.2, 0.25
            ParticleMotion h, 40 * k, 270, 12, 0, -12 * k, 0.3
            ParticleDrag h, 0.4
            ParticleShape h, "circle", 8 * k, 8 * k
            ParticleLook h, &H5A5A5A, &H2A2A2E, 14 * k, 70 * k, -1, 0.25
            ParticleFade h, 0.55, 0, 0.15, 0.5
            ParticleBlend h, 0
            ParticleSpin h, -30, 30
        Case 3
            ' explosion (burst only)
            h = CreateParticles(400)
            ParticleRate h, 0, 0.7, 0.4
            ParticleMotion h, 260 * k, 270, 180, 0, 120 * k, 0.6
            ParticleDrag h, 2.2
            ParticleLook h, &HFFFFE0, &H401000, 18 * k, 4 * k, &HFF9020, 0.4
            ParticleFade h, 1, 0, 0, 0.4
        Case 4
            ' sparks (burst only)
            h = CreateParticles(500, -1)
            ParticleRate h, 0, 0.8, 0.4
            ParticleMotion h, 220 * k, 270, 70, 0, 420 * k, 0.5
            ParticleDrag h, 0.8
            ParticleLook h, &HFFFFC0, &HFF6000, 4 * k, 1.5 * k
            ParticleSpin h, 0, 0, True
            ParticleCollide h, "bounce", 0.35, 0.3
        Case 5
            ' embers
            h = CreateParticles(300)
            ParticleRate h, 30, 2.5, 0.4
            ParticleMotion h, 50 * k, 270, 30, 0, -25 * k, 0.5
            ParticleDrag h, 0.3, 1.5
            ParticleShape h, "circle", 12 * k, 12 * k
            ParticleLook h, &HFFC060, &HB02000, 4 * k, 2 * k
        Case 6
            ' rain
            h = CreateParticles(1500, -1)
            ParticleRate h, 600, 1.4, 0.1
            ParticleMotion h, 520 * k, 100, 2, 0, 200 * k, 0.1
            ParticleDrag h, 0, 0.4
            ParticleShape h, "line", 1.3 * ScreenWidth() * k
            ParticleLook h, &HB0C8FF, &H8098D0, 18 * k, 18 * k
            ParticleFade h, 0.55, 0.4
            ParticleBlend h, 0
            ParticleSpin h, 0, 0, True
            ParticleCollide h, "die"
        Case 7
            ' snow
            h = CreateParticles(1200)
            ParticleRate h, 90, 9, 0.2
            ParticleMotion h, 35 * k, 90, 25, 0, 6 * k, 0.4
            ParticleDrag h, 0.5, 1.6
            ParticleShape h, "line", 1.3 * ScreenWidth() * k
            ParticleLook h, &HFFFFFF, &HE8F0FF, 5 * k, 4 * k, -1, 0.5
            ParticleFade h, 0.9, 0.9
            ParticleBlend h, 0
            ParticleSpin h, -60, 60
            ParticleCollide h, "stick"
        Case 8
            ' magic
            h = CreateParticles(400)
            ParticleRate h, 60, 1.6, 0.3
            ParticleMotion h, 30 * k, 270, 180, 0, -20 * k, 0.5
            ParticleDrag h, 1.2
            ParticleShape h, "ring", 18 * k, 18 * k
            ParticleLook h, &HE0B0FF, &H2040A0, 7 * k, k, &H60A0FF
            ParticleSpin h, -180, 180
    End Select
    Return h
End Function
```

- [ ] **Step 6: Run the prelude tests, the maths greps and the line count**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/prelude/... -count=1
```
Expected: `ok  	aurago/internal/wasbas/prelude`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/prelude/particles.bas
```
Expected: no output. The word "explosion" does not match, because the pattern needs a word boundary after `exp`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nE "^[^']*\^" internal/wasbas/prelude/particles.bas; wc -l internal/wasbas/prelude/particles.bas
```
Expected: the grep prints nothing. Report the line count; P3 adds about 480 lines. Part 0 D1 sets a target of at most 1,300. That is a target and not a gate, so report a higher count to the coordinator and go on.

- [ ] **Step 7: Run the presets program and check the ranges**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 C:/disposable/wasbas/particles2d/p3/presets.bas > /c/disposable/wasbas/particles2d/p3/presets.got; echo "exit $?"; cat /c/disposable/wasbas/particles2d/p3/presets.got
```
Expected: no stderr and `exit 0`. The output has eleven lines, and each count lies in its range (the half count after 30 updates, then the count after 60):

| Line | half | full | Reason |
|---|---|---|---|
| `fire` | 68–71 | 100–140 | 140/s; the shortest life is 0.63 s, so nothing dies before 0.5 s |
| `smoke` | 10–12 | 21–23 | 22/s; life ≥ 2.4 s |
| `EXPLOSION` | 85–120 | 0 | burst 120; life 0.42–0.98 s |
| `sparks` | 100–120 | 5–45 | burst 120; life 0.48–1.12 s; bouncing on the ground kills nothing |
| `embers` | 14–16 | 29–31 | 30/s; life ≥ 1.5 s |
| `Rain` | 100–170 | 100–170 | 600/s; each drop dies on the ground at y = 300 after about 0.22 s |
| `snow` | 44–46 | 89–91 | 90/s; it falls only about 35 px in 1 s and never reaches the ground |
| `magic` | 29–31 | 59–61 | 60/s; life ≥ 1.12 s |

The last three lines read exactly `unknown preset 5 line 17`, `scale 0 5 line 22` and `fire x2 <68–71>`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 --json C:/disposable/wasbas/particles2d/p3/presets.bas | grep -o '"steps":[0-9]*'
```
Expected: `"steps":N` with N below 5,000,000 (Part 0 §10.2); about 2 to 3 million is expected. If N is over, hand it to the coordinator. Do not lower the counts by changing the preset table.

- [ ] **Step 8: Detect changes and commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```
Expected: the only file of this work in the list is `internal/wasbas/prelude/particles.bas`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): add the eight particle presets" -- internal/wasbas/prelude/particles.bas
```
Expected: the commit stat names one file.

### Task P3-5: Conformance cases `particle_world` and `particle_presets`

**Files:**
- Create: `internal/wasbas/testdata/conformance/particle_world.bas`
- Create: `internal/wasbas/testdata/conformance/particle_world.out` (generated)
- Create: `internal/wasbas/testdata/conformance/particle_presets.bas`
- Create: `internal/wasbas/testdata/conformance/particle_presets.out` (generated)
- Test:
  - `go test ./internal/wasbas/conformance/... -run '(?i)TestConformance/cases/particle_'` (six interpreter runs plus three builds per case, `run_test.go:40-47,60-86`);
  - `TestCorpusLint`;
  - `npm run test:wasbas` (Node replay of every case, `scripts/test-wasbas.mjs:1-3`).

Minimal tests: exactly the two cases of Part 0 §10.2 plus the end-of-P3 Node run (§13 B18). The `particle_` prefix exists since P2-7, so `conformance.go` is not touched.

- [ ] **Step 1: Preconditions**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && for f in particle_world.bas particle_world.out particle_presets.bas particle_presets.out; do test ! -e internal/wasbas/testdata/conformance/$f && echo "free $f"; done; grep -c '"particle_"' internal/wasbas/conformance/conformance.go
```
Expected: four `free …` lines and `1` (the prefix from P2-7).

- [ ] **Step 2: Create the two case programs**

File: `internal/wasbas/testdata/conformance/particle_world.bas`
```basic
' particle_world: wind, attractor, ground and wall zones, bounce, stick and die, OnDeath and OnHit counts, zone errors
Dim i, z, hits As Integer
Sub Show(n As Integer, title As String, em As Integer)
    Dim k As Integer
    For k = 1 To n
        UpdateParticles 0.05
    Next
    Print title & " " & ParticleCount(em) & " hits " & ParticleCount(hits)
End Sub
Function Fresh(cap As Integer, x As Double, y As Double, speed As Double, heading As Double, life As Double, zf As Double, burst As Integer) As Integer
    Dim h As Integer = CreateParticles(cap)
    ParticleRate h, 0, life
    ParticleMotion h, speed, heading, 0, 0, 0, 0
    ParticleDrag h, 0, zf
    ParticlePosition h, x, y, True
    ParticleBurst h, burst
    Return h
End Function
hits = Fresh(1000, 0, 0, 0, 0, 1000, 0, 0)
Dim wind As Integer = ParticleWind(0, 0, 150, -50, 100, 300)
Dim pull As Integer = ParticleAttractor(0, 0, 100, 4000)
Dim ground As Integer = ParticleGround(98)
z = ParticleWall(495, -10, 30, 20)
z = ParticleWall(758, -50, 20, 100)
z = ParticleWall(660, -50, 20, 100)
ParticleZoneForce wind, 0, 400
MoveParticleZone pull, 500, 0
' rain falls at 100 px/s, ignores the zones (factor 0) and dies on the ground: two hit particles each
Dim rain As Integer = Fresh(50, 0, 0, 100, 90, 1000, 0, 10)
ParticleCollide rain, "die"
ParticleOnHit rain, hits, 2
Show 19, "rain", rain
Show 1, "rain", rain
' a leaf at rest is blown down by the wind and sticks on the ground: one hit at 280 px/s
Dim leaf As Integer = Fresh(10, 200, 0, 0, 0, 1000, 1, 1)
ParticleCollide leaf, "stick"
ParticleOnHit leaf, hits, 1
Show 13, "leaf", leaf
Show 11, "leaf", leaf
' dust at rest is pulled towards the attractor into the wall around it and dies there
Dim dust As Integer = Fresh(10, 450, 0, 0, 0, 1000, 1, 5)
ParticleCollide dust, "die"
Show 3, "dust", dust
Show 1, "dust", dust
' a ball bounces off two walls at 100 and 50 px/s (two hits) and rests when it comes back at 25 px/s
Dim ball As Integer = Fresh(10, 700, 0, 100, 0, 1000, 1, 1)
ParticleCollide ball, "bounce", 0.5, 0
ParticleOnHit ball, hits, 1
Show 12, "ball", ball
Show 120, "ball", ball
' a crackle bursts two copies of itself at each death of age until its 16 places are full
Dim crackle As Integer = Fresh(16, 0, -500, 0, 0, 0.22, 1, 1)
ParticleOnDeath crackle, crackle, 2
For i = 1 To 6
    Show 5, "crackle", crackle
Next
Print "all " & ParticleCount()
Try
    ParticleBurst ground, 1
Catch ex As RuntimeError
    Print "zone as emitter " & ex.Number & " line " & ex.Line
End Try
Try
    MoveParticleZone rain, 1, 1
Catch ex As RuntimeError
    Print "emitter as zone " & ex.Number & " line " & ex.Line
End Try
Try
    For i = 1 To 70
        z = ParticleGround(5000)
    Next
Catch ex As RuntimeError
    Print "zones " & (i - 1) & " then " & ex.Number & " line " & ex.Line
End Try
FreeParticleZone z
z = ParticleGround(5000)
Print "freed zone slot reused"
```

File: `internal/wasbas/testdata/conformance/particle_presets.bas`
```basic
' particle_presets: each of the eight presets for 60 updates of 1/60 s above a ground, with a burst for the burst-only ones
Dim names() As String
names = {"fire", "smoke", "EXPLOSION", "sparks", "embers", "Rain", "snow", "magic"}
Dim i, k, e, half As Integer
Dim gnd As Integer = ParticleGround(300)
For i = 0 To 7
    e = ParticlePreset(names(i), 320, 180)
    If i = 2 Or i = 3 Then ParticleBurst e, 120
    For k = 1 To 60
        UpdateParticles 1 / 60
        If k = 30 Then half = ParticleCount(e)
    Next
    Print names(i) & " " & half & " " & ParticleCount(e)
    FreeParticles e
Next
Try
    e = ParticlePreset("lava", 0, 0)
Catch ex As RuntimeError
    Print "unknown preset " & ex.Number & " line " & ex.Line
End Try
Try
    e = ParticlePreset("fire", 0, 0, 0)
Catch ex As RuntimeError
    Print "scale 0 " & ex.Number & " line " & ex.Line
End Try
e = ParticlePreset("Fire", 320, 180, 2)
For k = 1 To 30
    UpdateParticles 1 / 60
Next
Print "fire x2 " & ParticleCount(e)
FreeParticleZone gnd
```

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && cmp internal/wasbas/testdata/conformance/particle_world.bas /c/disposable/wasbas/particles2d/p3/world.bas && cmp internal/wasbas/testdata/conformance/particle_presets.bas /c/disposable/wasbas/particles2d/p3/presets.bas && wc -l internal/wasbas/testdata/conformance/particle_world.bas internal/wasbas/testdata/conformance/particle_presets.bas
```
Expected: both `cmp` print nothing, and `wc` shows 77 and 31 lines, below the limit of 80 (`conformance_test.go:235-240,256`). If a `cmp` reports a difference, P3-3 or P3-4 changed its throwaway. In that case copy the throwaway over the new file and say so in the report.

- [ ] **Step 3: Run the corpus lint and watch it fail**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/conformance/... -run '(?i)TestCorpusLint' -count=1
```
Expected: FAIL with `particle_presets.bas: missing particle_presets.out` and `particle_world.bas: missing particle_world.out` (`conformance.go:208-209`).

- [ ] **Step 4: Generate the two `.out` goldens**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && for c in particle_world particle_presets; do go run ./cmd/wasbas-dev run --level 1 internal/wasbas/testdata/conformance/$c.bas > internal/wasbas/testdata/conformance/$c.out; echo "$c exit $?"; done
```
Expected: `particle_world exit 0` and `particle_presets exit 0`, with no stderr. `run` writes only the program's stdout to stdout (`cmd/wasbas-dev/build.go:344-348`).

Review checklist:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && for c in particle_world particle_presets; do go run ./cmd/wasbas-dev run --level 1 internal/wasbas/testdata/conformance/$c.bas > /c/disposable/wasbas/particles2d/p3/$c.again; sha256sum internal/wasbas/testdata/conformance/$c.out /c/disposable/wasbas/particles2d/p3/$c.again; done
```
Expected: each pair shows the same SHA-256, so the output is deterministic.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && diff --strip-trailing-cr internal/wasbas/testdata/conformance/particle_world.out /c/disposable/wasbas/particles2d/p3/world.expected && diff --strip-trailing-cr internal/wasbas/testdata/conformance/particle_presets.out /c/disposable/wasbas/particles2d/p3/presets.got && echo same
```
Expected: `same`. This is the hand check: the world output equals the derivation of P3-3 Step 2, and the presets output equals the run whose ranges P3-4 checked.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go run ./cmd/wasbas-dev run --level 1 --json internal/wasbas/testdata/conformance/particle_world.bas | grep -o '"steps":[0-9]*'; git status --short -- internal/wasbas/testdata/conformance
```
Expected: the step count is below 5,000,000 (about half a million is expected). git status shows exactly the four new files as `??`, so no foreign path changed.

- [ ] **Step 5: Run the conformance cases and the lint**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/conformance/... -run '(?i)TestConformance/cases/particle_' -count=1
```
Expected: `ok  	aurago/internal/wasbas/conformance`. This covers `particle_basics`, `particle_presets` and `particle_world` at L0, L1, the three chaos runs at L2-IDE and L2-Release, plus the three builds.

If `particle_basics` fails, an earlier P3 task broke the engine. Fix it in `particles.bas` in this task, re-run, and add the file to the commit with the reason in the message.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/conformance/... -run '(?i)TestCorpusLint' -count=1
```
Expected: `ok  	aurago/internal/wasbas/conformance`.

- [ ] **Step 6: Run the Node replay (end of P3)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && npm run test:wasbas
```
Expected: the run ends with `wasbas: <N> cases, <M> runs, <D> demos OK` (`scripts/test-wasbas.mjs:654`). The new cases give the same stdout in V8 as in Go, which shows that the engine maths are bit-identical (spec §3.5).

- [ ] **Step 7: Detect changes and commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```
Expected: this work's files in the list are exactly the four conformance files, plus `particles.bas` only if Step 5 had to fix it. On partial or truncated output, re-run.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): add the particle_world and particle_presets conformance cases" -- internal/wasbas/testdata/conformance/particle_world.bas internal/wasbas/testdata/conformance/particle_world.out internal/wasbas/testdata/conformance/particle_presets.bas internal/wasbas/testdata/conformance/particle_presets.out
```
Expected: the commit stat names four files. If Step 5 changed `internal/wasbas/prelude/particles.bas`, add that path to the list and use the subject `test(wasbas): add the particle_world and particle_presets cases and fix <what>`.
