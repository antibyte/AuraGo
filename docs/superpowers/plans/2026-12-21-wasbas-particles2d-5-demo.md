# WasBas 2D particles — Part 5: Showcase demo Volcano Night

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Orchestration:** Test runs (go test, npm run test:wasbas, the gated rod shots) are handed to test-agent; red results go to debug-agent first and fixes to maker-agent (user's agent roster).

**Goal:** Ship the gallery demo `volcano` ("Volcano Night" / "Vulkannacht"), the showcase of the 2D particle system. It is a procedurally painted night island whose volcano smokes, glows and throws lava. It adds rain, fireworks, fireflies, an eruption, a storm of about 18,000 particles, a HUD, deterministic goldens within 80M logged L1 steps, and up to two rounds of screenshot review on the WebGL2 and Canvas2D devices, judged against "mindblowing".

**Architecture:** The demo has three BASIC files.
- `scene.bas` paints the parallax layers. Each layer goes through `Layer p`, which sets the camera for one depth. The file also holds the helpers (the demo's own LCG, triangle waves, colour maths), the four soft lights and the eleven ledge walls plus the beach ground. The lights are particle emitters whose overlapping soft dots add up to a steady glow.
- `effects.bas` builds the 28 effect emitters and the wind, lantern and mouse zones. Each frame it moves the effect state, and it draws the particle layers between the painted ones.
- `main.bas` reads the keys and the mouse, pans and shakes the camera, prewarms, draws the HUD and runs the frame loop.

All maths is exact (D13). The demo ships into the gallery from P5-1 (D9). Every later task regenerates `gallery.zip` and the goldens.

**Tech Stack:** WasBas BASIC with the `particles` prelude of Parts 2–3; Go tests in `internal/wasbas/examples`; `scripts/wasbas/build-examples.py` via `go generate`; the Node replay `npm run test:wasbas`; a rod harness on Chrome with SwiftShader in `internal/server`.

**Files:**
- `internal/wasbas/examples/volcano/main.bas`: the entry. Header, keys and mouse, camera pan and shake, prewarm, HUD, frame loop. Created in P5-1, edited in P5-2 and P5-3.
- `internal/wasbas/examples/volcano/scene.bas`: the painted layers, the helpers, the four light emitters, the ledge walls and the ground (P5-1).
- `internal/wasbas/examples/volcano/effects.bas`: the effect emitters, zones, effect state and particle layers (P5-2).
- `internal/wasbas/examples/volcano/meta.json`: gallery metadata in en and de (P5-1).
- `internal/wasbas/examples/volcano/expect.json`: the headless script. Frames in P5-1, provisional `max_steps` in P5-2, key events and the final `max_steps` in P5-4.
- `internal/wasbas/examples/volcano/expect.out`, `expect.log`: the goldens, regenerated in every task.
- `internal/wasbas/examples/examples_test.go`: `galleryIDs` (`:70`) and `wantDemos` (`:75`) (P5-1).
- `internal/wasbas/examples/gallery.zip`: the embedded gallery, regenerated whenever a `.bas` file or `meta.json` changes.
- `internal/wasbas/AGENTS.md`: the gallery counts at `:11` and `:18` (P5-1) and the gallery entry line for `volcano` (P5-5).
- `internal/server/wasbas_volcano_browser_test.go`: the gated shot harness (P5-5).
- Outside the repo: `C:/disposable/wasbas/particles2d/shots/r1/*.png` and `.../r2/*.png` (review shots, never committed).

---

## Part 0 change requests

1. **§10.1, P5 row: `go generate` runs before the `-update` golden run.**
   - **Evidence.** `TestDemos` loads every demo from the embedded zip:
     - `examples.go:26-28` (`//go:generate python ../../../scripts/wasbas/build-examples.py`, `//go:embed gallery.zip`, `var galleryZIP []byte`);
     - `examples.go:140-142` (`all()` reads `galleryZIP`);
     - `examples_test.go:152` (`IDs()`) and `:165` (`Get(id, "en")`).
     - `build-examples.py:10-15` packs `*/*.bas`, `*/meta.json` and `*/assets/*` from disk.
   - **Reason.** In the order of §10.1, `-update` either finds no `volcano` demo (P5-1) or writes goldens for stale sources (later tasks).
   - **Change.** Every P5 task runs `go generate ./internal/wasbas/examples` first, then `go test ./internal/wasbas/examples/... -run '(?i)TestDemos/all/volcano' -update -count=1 -v`, then the plain package test. The added `-v` prints the `L1: N steps` line that P5-4 needs for the budget.
2. **§11, AGENTS.md: P5-1 raises both gallery counts.**
   - **Evidence.** `internal/wasbas/AGENTS.md:18` says "separate IDs from the 58 compiler examples". §11 names only `:11` ("Keep the 58 gallery IDs").
   - **Change.** P5-1 raises both numbers by one.
3. **§13, P5-2 files: P5-2 also edits `main.bas`.**
   - **Reason.** `main.bas` gets `Import effects`, `BuildEffects`, `UpdateEffects` and the interleaved draw calls. §13 lists `effects.bas` only.
   - No conflict: P4-2 in batch B20 touches only documentation.
4. **§13, P5-5 files: P5-5 adds one AGENTS.md line.**
   - **Change.** The line is "Gallery entry N, `volcano` (Volcano Night) …", in the style of the entries at `internal/wasbas/AGENTS.md:83-92` (maintenance traps, the golden script, the budget rule, the shot harness).
   - **Commit.** It goes through `commit-hunks.mjs`. Batch B23 runs alone, so no other task edits AGENTS.md at the same time.
5. **§11, `expect.json` stages.**
   - **Change.** The full form of §11 (frames, F and Space key events, `max_steps` = 1.5 × measured) is the P5-4 state. Before that:
     - P5-1 has `{"frames": 60}`, which stays within the default 30M step budget (`examples_test.go:88`).
     - P5-2 and P5-3 use `{"frames": 125, "max_steps": 120000000}`. The 120M is the repo cap `maxDemoSteps` and is provisional, with no key events, until P5-4 measures.

---

### Task P5-1: Scene art and shipping the demo

**Files:**
- Create: `internal/wasbas/examples/volcano/scene.bas`, `internal/wasbas/examples/volcano/main.bas`, `internal/wasbas/examples/volcano/meta.json`, `internal/wasbas/examples/volcano/expect.json`
- Generate: `internal/wasbas/examples/volcano/expect.out`, `internal/wasbas/examples/volcano/expect.log`, `internal/wasbas/examples/gallery.zip`
- Modify: `internal/wasbas/examples/examples_test.go` (`:70` `galleryIDs`, `:75` `wantDemos`), `internal/wasbas/AGENTS.md` (`:11`, `:18`)
- Test: `go test ./internal/wasbas/examples/... -count=1`

**Minimal tests:**
- First, `TestDemoMeta` fails, because the new id is registered but has no folder.
- Then `TestDemos/all/volcano` writes the goldens and replays them (L1, then L2 with chaos, then the three builds).
- Finally the package test passes, including `TestEmbeddedGalleryMatchesSources`.
- No new test code.

**Design.** The screen is 960 × 540 at 60 fps.

*Camera and layers.*
- The camera centre `camX` pans between 560 and 740 with a smooth triangle wave of 48 s (`Wave`). No trigonometry is used.
- `Layer p` shows the world point `HALFW + (camX − HALFW)·p` at the screen centre. Depths:
  - sky bands and sea: 0;
  - stars: 0.08;
  - moon: 0.12;
  - clouds: 0.25;
  - far islands: 0.55;
  - volcano, beach and all particles: 1;
  - near rocks: 1.25.
- Shake offsets are added in `Layer`. Sky and sea rects have 20 px margins, and `Cls` runs every frame, so a shake never shows a stale edge.

*The volcano.*
- The volcano is a 45-point polygon with terraced flanks.
- Its eleven flat ledge tops (`ledgeXY`, including the crater floor) are particle walls reaching down to `HORIZON + 8`, so lava and rain land exactly on the drawn rock.

*Lights and palette.*
- Four light emitters keep four still soft dots alive each: rate 4 per second, life 1 s, triangle fade 0.5/0.5. The alpha sum of four evenly spaced triangle fades is constant, so the glow never flickers.
- `Relight` recolours the lights only when `heat` or `storm` has moved by 0.02, because a colour-table rebuild costs steps.
- The palette sets indigo sky and sea against orange-gold lava, with silver moonlight.
- This task ships the scene alone (lights only, no effect emitters yet).
- `meta.json` and the main header already describe the finished demo. Intermediate commits are not releases: nothing is pushed between P5-1 and P5-6.

**Breaks and fixes.**
- `TestDemoMeta` breaks between the registration step and the zip step. That is the intended first failure.
- `TestEmbeddedGalleryMatchesSources` breaks while any volcano `.bas` file exists without a regenerated zip, which is why the Generate zip step follows the file steps directly.

- [ ] **Step 1: Check the shared files and read the live counts**

`go generate` (`internal/wasbas/examples/examples.go`) and the `python -c` commands of this plan need python on PATH. The command starts with `python --version`; if it fails, stop and report.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && python --version && git status --porcelain --untracked-files=all -- internal/wasbas/examples && grep -n "const wantDemos" internal/wasbas/examples/examples_test.go && grep '^var galleryIDs' internal/wasbas/examples/examples_test.go | grep -o '"[a-z0-9]*"}$' && grep -o "Keep the [0-9]* gallery IDs" internal/wasbas/AGENTS.md && grep -o "from the [0-9]* compiler examples" internal/wasbas/AGENTS.md && git ls-files -v internal/wasbas/AGENTS.md && git diff -U0 -- internal/wasbas/AGENTS.md | grep -E '^@@ -(11|18)[ ,]'; test ! -e internal/wasbas/examples/volcano && echo free
```

Expected:
```
75:const wantDemos = 58
"puppets"}
Keep the 58 gallery IDs
from the 58 compiler examples
H internal/wasbas/AGENTS.md
free
```
- `git status` prints nothing, and the `git diff … | grep` prints nothing (no foreign hunk on lines 11 or 18).
- **Stop and report to the coordinator (D12)** if:
  - `git status` lists anything (for example the speech session's uncommitted `examples_test.go`, `gallery.zip` or a foreign demo file);
  - a foreign hunk touches AGENTS.md line 11 or 18;
  - `git ls-files -v` prints a lowercase `h` and `git show HEAD:internal/wasbas/AGENTS.md | diff - internal/wasbas/AGENTS.md` shows lines other than this task's.
- **Live state (§12.4).** If `wantDemos` prints N ≠ 58, use N+1 wherever this task writes 59 (`wantDemos`, the `"order"` in `meta.json`, both AGENTS.md counts and the commit regex). If the last id is not `"puppets"`, use the printed id as the anchor in Step 3.

- [ ] **Step 2: Impact check**

None. This task edits only data: a table literal and a constant in `examples_test.go`, plus `.bas`, JSON and Markdown files (Part 0 §12.3, "P5-1: none (data)").

- [ ] **Step 3: Register the demo (galleryIDs and wantDemos)**

Edit: `internal/wasbas/examples/examples_test.go`

Old:
```go
"wildtype", "puppets"}
```
New:
```go
"wildtype", "puppets", "volcano"}
```

Edit: `internal/wasbas/examples/examples_test.go`

Old:
```go
const wantDemos = 58
```
New:
```go
const wantDemos = 59
```

- [ ] **Step 4: See the meta test fail**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -run '(?i)TestDemoMeta' -count=1 2>&1 | tail -n 4
```

Expected: `--- FAIL: TestDemoMeta` with a message starting `IDs() = [` (the loader has 58 demos and the test wants 59, ending in `volcano`), then `FAIL`.

- [ ] **Step 5: Create scene.bas**

Run `test ! -e internal/wasbas/examples/volcano/scene.bas && echo free` (Expected: `free`).

File: `internal/wasbas/examples/volcano/scene.bas`
```basic
' scene.bas - the painted night of Volcano Night: sky, stars, moon and clouds, two far islands, the terraced volcano
' with its lava rivers, the sea with the moon and lava reflections, and the beach with its lantern. Layer points the
' camera for one parallax depth, so every layer drifts at its own speed while the camera pans. The four soft lights
' (moon halo, sky glow, crater glow, lantern) are particle emitters: four still soft dots each, whose fades add up to
' a glow that never flickers. The flat tops of the ledges are particle walls, so lava and rain land where the rock is
' drawn (keep isleXY and ledgeXY in step). All motion uses triangle waves and the demo's own random generator.

Public Const SW = 960
Public Const SH = 540
Public Const HALFW = 480
Public Const HORIZON = 392
Public Const CRATERX = 640
Public Const CRATERY = 150
Public Const BEACHY = 498
Public Const LAMPX = 904
Public Const LAMPY = 446
Public Dim camX As Double = 650
Public Dim st, shakeX, shakeY, storm, flash As Double
Public Dim heat As Double = 1
Dim rng As Integer = 90210
Dim moonL, skyL, craterL, lampL As Integer
Dim litHeat As Double = -1
Dim litStorm As Double = -1
Dim starX(139), starY(139), starC(139), walls(11) As Integer
Dim isle(44), farA(6), farB(6), sand(10), rockA(6), rockB(5) As Vec2
Dim isleXY() As Integer = {226, 402, 236, 394, 252, 380, 266, 364, 278, 350, 350, 350, 346, 328, 350, 304, 420, 304, 416, 282, 420, 258, 488, 258, 485, 236, 488, 214, 548, 214, 545, 196, 548, 176, 598, 176, 597, 164, 604, 152, 614, 149, 626, 156, 640, 162, 654, 156, 666, 148, 678, 150, 684, 160, 690, 172, 736, 172, 739, 193, 736, 214, 800, 214, 803, 238, 800, 262, 868, 262, 871, 286, 868, 310, 940, 310, 943, 333, 940, 356, 1012, 356, 1026, 370, 1042, 384, 1056, 394, 1068, 402}
Dim ledgeXY() As Integer = {278, 350, 350, 350, 304, 420, 420, 258, 488, 488, 214, 548, 548, 176, 598, 598, 162, 688, 688, 172, 736, 736, 214, 800, 800, 262, 868, 868, 310, 940, 940, 356, 1012}
Dim farAXY() As Integer = {-80, 396, -10, 380, 70, 366, 140, 370, 200, 362, 270, 378, 330, 396}
Dim farBXY() As Integer = {900, 396, 950, 380, 1010, 366, 1070, 360, 1130, 368, 1190, 384, 1220, 396}
Dim sandXY() As Integer = {-60, 500, 120, 494, 300, 498, 480, 492, 660, 497, 840, 493, 1020, 498, 1200, 494, 1380, 499, 1380, 560, -60, 560}
Dim rockAXY() As Integer = {80, 560, 96, 518, 140, 498, 196, 494, 244, 512, 274, 540, 284, 560}
Dim rockBXY() As Integer = {1090, 560, 1112, 512, 1166, 490, 1226, 486, 1270, 508, 1300, 560}
Dim riverA() As Integer = {664, 154, 692, 172, 730, 178, 742, 214, 786, 222, 806, 262, 850, 270, 874, 310, 918, 318, 946, 356, 996, 364, 1030, 392}
Dim riverB() As Integer = {612, 152, 598, 176, 566, 182, 548, 214, 512, 222, 488, 258, 462, 262}
Dim riverC() As Integer = {&H5A1400, &HFF6A14, &HFFE2A0}
Dim cloudXY() As Integer = {60, 64, 230, 300, 148, 280, 540, 52, 210, 760, 118, 300, 990, 76, 250, 1200, 132, 220}

' Rand is the demo's own random generator, a 32-bit LCG (Integer arithmetic wraps): 0 .. span - 1.
Public Function Rand(span As Integer) As Integer
    rng = rng * 1103515245 + 12345
    Return ((rng \ 65536) And 32767) Mod span
End Function

' Rand01 is a random Double from 0 to 1.
Public Function Rand01() As Double
    Return Rand(10000) / 9999.0
End Function

' Tri is a triangle wave of period 1 that runs from 1 down to -1 and back; Wave rounds its corners into a swing.
Public Function Tri(u As Double) As Double
    Return 4 * Abs(u - Int(u) - 0.5) - 1
End Function

Public Function Wave(u As Double) As Double
    Dim v As Double = Tri(u)
    Return v * (1.5 - 0.5 * v * v)
End Function

' Mix blends two colours (u = 0 gives a, 1 gives b); Shade scales a colour by k from 0 to 2, clipped at white.
Public Function Mix(a As Integer, b As Integer, u As Double) As Integer
    Dim v As Double = Max(0.0, Min(1.0, u))
    Return RGB(CInt(((a \ 65536) And 255) * (1 - v) + ((b \ 65536) And 255) * v), CInt(((a \ 256) And 255) * (1 - v) + ((b \ 256) And 255) * v), CInt((a And 255) * (1 - v) + (b And 255) * v))
End Function

Public Function Shade(c As Integer, k As Double) As Integer
    Dim v As Double = Max(0.0, Min(2.0, k))
    Return RGB(Min(255, CInt(((c \ 65536) And 255) * v)), Min(255, CInt(((c \ 256) And 255) * v)), Min(255, CInt((c And 255) * v)))
End Function

' Layer points the camera for a parallax depth p: 0 stays on the screen, 1 is the island, above 1 is nearer.
Public Sub Layer(p As Double)
    Camera HALFW + (camX - HALFW) * p + shakeX, 270 + shakeY
End Sub

' SoftLight makes a light: an emitter that keeps four still soft dots alive at x, y. Their fades rise and fall in
' turn, so their sum stays steady; Relight recolours them.
Function SoftLight(x As Double, y As Double, c As Integer, size As Double) As Integer
    Dim e As Integer = CreateParticles(6)
    ParticlePosition e, x, y, True
    ParticleMotion e, 0, 0, 0, 0, 0, 0
    ParticleRate e, 4, 1, 0
    ParticleLook e, c, c, size, size
    ParticleFade e, 0.5, 0.5, 0.5, 0.5
    ParticleDrag e, 0, 0
    Return e
End Function

' ToPoly fills a polygon from a flat list of x, y pairs.
Sub ToPoly(pts() As Vec2, xy() As Integer)
    Dim i As Integer
    For i = 0 To UBound(pts)
        pts(i) = Vec2(xy(2 * i), xy(2 * i + 1))
    Next
End Sub

' BuildScene scatters the stars, makes the polygons, the ledge walls with the beach as the ground, and the lights.
Public Sub BuildScene()
    Dim i As Integer
    For i = 0 To 139
        starX(i) = Rand(1000) - 20
        starY(i) = Rand(372)
        starC(i) = Mix(&H8A94B8, &HFFF6E8, Rand01())
    Next
    ToPoly isle, isleXY
    ToPoly farA, farAXY
    ToPoly farB, farBXY
    ToPoly sand, sandXY
    ToPoly rockA, rockAXY
    ToPoly rockB, rockBXY
    For i = 0 To 10
        walls(i) = ParticleWall(ledgeXY(3 * i), ledgeXY(3 * i + 1), ledgeXY(3 * i + 2) - ledgeXY(3 * i), HORIZON + 8 - ledgeXY(3 * i + 1))
    Next
    walls(11) = ParticleGround(BEACHY)
    moonL = SoftLight(330, 112, &H303850, 240)
    skyL = SoftLight(CRATERX, CRATERY + 10, &H5A1C08, 640)
    craterL = SoftLight(CRATERX, CRATERY + 8, &HB04A14, 200)
    lampL = SoftLight(LAMPX, LAMPY, &H7A5418, 150)
End Sub

' Relight recolours the lights when the heat of the volcano or the storm has changed. Rebuilding a colour table
' costs steps, so it does not happen every frame.
Public Sub Relight()
    If Abs(heat - litHeat) < 0.02 AndAlso Abs(storm - litStorm) < 0.02 Then Exit Sub
    litHeat = heat
    litStorm = storm
    ParticleLook skyL, Shade(&H5A1C08, heat), Shade(&H5A1C08, heat), 640, 640
    ParticleLook craterL, Shade(&HB04A14, heat), Shade(&HB04A14, heat), 200, 200
    ParticleLook moonL, Shade(&H303850, 1 - 0.85 * storm), Shade(&H303850, 1 - 0.85 * storm), 240, 240
End Sub

' DrawSky paints the sky bands, the twinkling stars, the moon with its halo and the drifting clouds, lit from below
' by the lava. The storm darkens all of it.
Public Sub DrawSky()
    Dim i As Integer
    Dim k, x, y, w As Double
    Layer 0
    For i = 0 To 29
        Rect -20, i * 14 - 20, SW + 40, 15, Mix(Mix(&H03040C, &H1E1838, i / 29.0), &H0A0B11, storm * 0.75)
    Next
    If storm < 0.95 Then
        Layer 0.08
        For i = 0 To 139
            k = (0.6 + 0.4 * Tri(st * 0.4 + i * 0.137)) * (1 - storm)
            If i Mod 7 = 0 Then
                Rect starX(i), starY(i), 2, 2, Shade(starC(i), k)
            Else
                PSet starX(i), starY(i), Shade(starC(i), k)
            End If
        Next
    End If
    Layer 0.12
    DrawParticles moonL
    k = 0.8 * storm
    Circle 330, 112, 24, Mix(&HF4F0DE, &H4A4C58, k)
    Circle 323, 106, 5, Mix(&HDDD6C0, &H44464F, k)
    Circle 338, 120, 3.5, Mix(&HDDD6C0, &H44464F, k)
    Circle 334, 101, 2.5, Mix(&HE4DECA, &H44464F, k)
    Layer 0.25
    For i = 0 To 5
        x = cloudXY(3 * i) + st * 5
        x = x - 1400 * Int((x + 200) / 1400)
        y = cloudXY(3 * i + 1)
        w = cloudXY(3 * i + 2) * (1 + 0.5 * storm)
        SetAlpha 0.55 + 0.4 * storm
        Ellipse x, y, w * 0.5, 10 + 8 * storm, &H141830
        Ellipse x - w * 0.2, y - 7, w * 0.26, 9 + 6 * storm, &H181C36
        Ellipse x + w * 0.18, y + 3, w * 0.3, 7 + 6 * storm, &H12162C
        SetAlpha 1
        SetBlend 1
        Ellipse x, y + 6, w * 0.42, 4, Shade(&H3A1206, heat * Max(0.0, 1 - Abs(x - CRATERX + 0.75 * (camX - HALFW)) / 380))
        Ellipse x - w * 0.1, y - 9, w * 0.3, 2.5, Shade(&H1A1E30, 1 - storm)
        SetBlend 0
    Next
End Sub

' DrawRidges adds the glow of the volcano to the sky and lays the two far islands on the horizon.
Public Sub DrawRidges()
    Layer 1
    DrawParticles skyL
    Layer 0.55
    FillPolygon farA, Mix(&H0E1026, &H090A10, storm)
    FillPolygon farB, Mix(&H0E1026, &H090A10, storm)
End Sub

' DrawIsland draws the volcano: the dark rock, the moonlit left flank, the ledges lit by the lava above them, the two
' lava rivers, the lava lake in the crater and the crater glow.
Public Sub DrawIsland()
    Dim i As Integer
    Layer 1
    FillPolygon isle, &H120D16
    SetBlend 1
    LineWidth 2
    For i = 0 To 18
        Line isleXY(2 * i), isleXY(2 * i + 1), isleXY(2 * i + 2), isleXY(2 * i + 3), Shade(&H232842, 1 - 0.7 * storm)
    Next
    For i = 0 To 10
        Line ledgeXY(3 * i), ledgeXY(3 * i + 1), ledgeXY(3 * i + 2), ledgeXY(3 * i + 1), Shade(&H4A1A08, heat * (1 - Abs(ledgeXY(3 * i) + ledgeXY(3 * i + 2) - 2 * CRATERX) / 900.0))
    Next
    River riverA, 0
    River riverB, 0.37
    Ellipse CRATERX, CRATERY + 11, 32, 5, Shade(&HFF8A2A, heat)
    DrawParticles craterL
    LineWidth 1
    SetBlend 0
End Sub

' River draws one lava river from a flat list of points in three glowing passes, with two pulses running down it.
Sub River(xy() As Integer, ph As Double)
    Dim i, k, n As Integer
    Dim f, x, y As Double
    n = (UBound(xy) + 1) \ 2
    For k = 0 To 2
        LineWidth 7 - 3 * k
        For i = 0 To n - 2
            Line xy(2 * i), xy(2 * i + 1), xy(2 * i + 2), xy(2 * i + 3), Shade(riverC(k), heat * 0.9)
        Next
    Next
    For k = 0 To 1
        f = st * 0.11 + ph + k * 0.5
        f = (f - Int(f)) * (n - 1)
        i = CInt(Int(f))
        f = f - i
        x = xy(2 * i) + (xy(2 * i + 2) - xy(2 * i)) * f
        y = xy(2 * i + 1) + (xy(2 * i + 3) - xy(2 * i + 1)) * f
        Circle x, y, 7, Shade(&H7A2404, heat)
        Circle x, y, 2.5, Shade(&HFFE8B0, heat)
    Next
End Sub

' DrawSea draws the sea bands, the bright horizon, the lava and moon reflections that shimmer down from the horizon,
' the glow at the river mouth and rows of wave glints that drift faster the nearer they are.
Public Sub DrawSea()
    Dim i, j As Integer
    Dim k, w, x, cx, mx As Double
    Layer 0
    For i = 0 To 7
        Rect -20, HORIZON + i * 14, SW + 40, 15, Mix(Mix(&H0F1532, &H04060E, i / 7.0), &H07080D, storm * 0.6)
    Next
    SetBlend 1
    Rect -20, HORIZON - 1, SW + 40, 3, Mix(&H22264A, &H0E1018, storm)
    LineWidth 2
    cx = CRATERX - (camX - HALFW)
    mx = 330 - (camX - HALFW) * 0.12
    For j = 0 To 13
        k = 0.6 + 0.4 * Tri(st * 0.9 + j * 0.31)
        w = (16 + j * 5) * k
        Line cx - w, HORIZON + 4 + j * 7, cx + w, HORIZON + 4 + j * 7, Shade(&H6A2006, heat * (1 - j / 15.0))
        w = (6 + j * 2) * (1.4 - k)
        Line mx - w, HORIZON + 5 + j * 7, mx + w, HORIZON + 5 + j * 7, Shade(&H40465E, (1 - storm) * (1 - j / 16.0))
    Next
    Ellipse 1030 - (camX - HALFW), HORIZON + 3, 34, 4, Shade(&H5A1A04, heat)
    LineWidth 1
    For j = 0 To 9
        For i = 0 To 5
            x = i * 197 + j * 89 - (camX - HALFW) * (1 + j * 0.03) + st * (6 + j)
            x = x - 1040 * Int((x + 40) / 1040)
            Line x, HORIZON + 8 + j * 10, x + 10 + j * 2, HORIZON + 8 + j * 10, Mix(&H161E40, &H141826, storm)
        Next
    Next
    SetBlend 0
End Sub

' DrawShore draws the beach with its wet moonlit edge, the lantern on its post and the near rocks, which pass by
' faster than everything else.
Public Sub DrawShore()
    Dim i As Integer
    Layer 1
    FillPolygon sand, &H0E0B11
    SetBlend 1
    LineWidth 2
    For i = 0 To 7
        Line sandXY(2 * i), sandXY(2 * i + 1), sandXY(2 * i + 2), sandXY(2 * i + 3), Shade(&H1C2036, 1 - 0.7 * storm)
    Next
    SetBlend 0
    LineWidth 3
    Line LAMPX, BEACHY - 2, LAMPX, LAMPY + 8, &H0B0909
    Line LAMPX - 7, LAMPY + 8, LAMPX + 7, LAMPY + 8, &H0B0909
    LineWidth 1
    Rect LAMPX - 5, LAMPY - 8, 10, 15, &H2A1A10
    DrawParticles lampL
    Circle LAMPX, LAMPY, 3.4 + 0.5 * Tri(st * 6.3), &HFFF2C0
    Layer 1.25
    FillPolygon rockA, &H060509
    FillPolygon rockB, &H060509
End Sub
```

- [ ] **Step 6: Create main.bas (scene only)**

Run `test ! -e internal/wasbas/examples/volcano/main.bas && echo free` (Expected: `free`).

File: `internal/wasbas/examples/volcano/main.bas`
```basic
' Volcano Night
' ----------------------------------------------------------------------------
' Shows: the 2D particle system at full strength - presets and custom emitters, a sprite sheet that cools frame by
' frame, wind and attractor zones, bouncing, sticking and dying collisions on walls and the ground, sub-emitter chains
' that pass their speed on, additive and normal blending, prewarming, and parallax layers through the camera.
'
' A volcanic island smokes and glows under the moon. Lava fountains from the crater, blobs tumble down the ledges and
' cool to crust, rain splashes on rock and sand, and fireflies dance around the lantern on the beach. Click or
' press F for a firework, Space for an eruption, D for a storm of up to 18,000 particles, S for slow motion; the mouse
' pushes the smoke aside. Esc quits. Even the soft lights are particles: overlapping glows whose sum stays steady.
Import scene

Dim dt As Double

Screen SW, SH
SetFPS 60
BuildScene
Do
    If KeyHit(KEY_ESCAPE) Then Exit Do
    dt = Min(0.05, DeltaTime())
    st += dt
    camX = 650 + 90 * Wave(st / 48 + 0.25)
    Relight
    UpdateParticles dt
    Cls &H000000
    DrawSky
    DrawRidges
    DrawIsland
    DrawSea
    DrawShore
    Flip
Loop
```

- [ ] **Step 7: Create meta.json and expect.json**

Run `test ! -e internal/wasbas/examples/volcano/meta.json && test ! -e internal/wasbas/examples/volcano/expect.json && echo free` (Expected: `free`).

File: `internal/wasbas/examples/volcano/meta.json`
```json
{
  "id": "volcano",
  "order": 59,
  "tags": ["graphics", "particles", "showcase"],
  "title": {
    "en": "Volcano Night",
    "de": "Vulkannacht"
  },
  "description": {
    "en": "A volcanic island under the moon, built from thousands of particles: a smoke plume in gusting wind, a lava fountain whose blobs tumble down the ledges and cool to crust, rain that splashes on rock and sand, and fireflies around a lantern. Click or press F for a firework, Space for an eruption, D for a storm of up to 18,000 particles and S for slow motion; the mouse pushes the smoke aside.",
    "de": "Eine Vulkaninsel unter dem Mond, gebaut aus Tausenden Partikeln: eine Rauchsäule im böigen Wind, eine Lavafontäne, deren Brocken die Felsstufen hinunterrollen und zu Kruste abkühlen, Regen, der auf Fels und Sand spritzt, und Glühwürmchen um eine Laterne. Klick oder F zündet ein Feuerwerk, die Leertaste lässt den Vulkan ausbrechen, D bringt einen Sturm mit bis zu 18.000 Partikeln und S die Zeitlupe; die Maus schiebt den Rauch beiseite."
  }
}
```

File: `internal/wasbas/examples/volcano/expect.json`
```json
{
  "frames": 60
}
```

- [ ] **Step 8: Maths greps and size check**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/examples/volcano/*.bas; grep -nE "^[^']*\^" internal/wasbas/examples/volcano/*.bas; wc -l internal/wasbas/examples/volcano/*.bas
```

Expected:
- Both greps print nothing.
- `wc -l` shows `scene.bas` at about 286 lines and `main.bas` at 33. Every file must be at most 300 lines.

- [ ] **Step 9: Generate gallery.zip**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go generate ./internal/wasbas/examples && sha256sum internal/wasbas/examples/gallery.zip && go generate ./internal/wasbas/examples && sha256sum internal/wasbas/examples/gallery.zip && python -c "import zipfile;print([n for n in zipfile.ZipFile('internal/wasbas/examples/gallery.zip').namelist() if n.startswith('volcano/')])" && git status --porcelain --untracked-files=all -- internal/wasbas/examples
```

Expected:
- Two `WasBas gallery: <n> files, <m> compressed bytes` lines, and two identical SHA-256 sums.
- `['volcano/main.bas', 'volcano/meta.json', 'volcano/scene.bas']`.
- `git status` shows exactly ` M internal/wasbas/examples/examples_test.go`, ` M internal/wasbas/examples/gallery.zip` and `??` lines for `volcano/expect.json`, `volcano/main.bas`, `volcano/meta.json` and `volcano/scene.bas`.

Review checklist:
- The output is deterministic: both SHA-256 sums are equal.
- No foreign path changed. Any other line in `git status` means stop and report.

- [ ] **Step 10: Generate the goldens**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -run '(?i)TestDemos/all/volcano' -update -count=1 -v 2>&1 | grep -E '(L1:|^\s*--- |^ok|FAIL)'
```

Expected:
- `L1: <N> steps (limit 30000000), 60 frames`, with N of about 1–3 million;
- `--- PASS: TestDemos/all/volcano`;
- `ok  	aurago/internal/wasbas/examples`.

Review checklist:
- `ls internal/wasbas/examples/volcano` lists exactly `expect.json expect.log expect.out main.bas meta.json scene.bas`.
- `expect.out` is empty: the demo prints nothing.
- There is no `expect.screen`; if one appears, stop (`Cls` with a colour must not touch the text screen).
- Determinism is proven by the replay in Step 11 (L1 again, plus L2 with chaos) and by the Node replay in P5-4, so no second `-update` run is needed.
- If the L1 compile reports any error or warning, allow one debug-agent attempt plus one maker-agent fix (within the maths rule; the task report names the change). If the compile is still red, stop and report to the coordinator.

- [ ] **Step 11: Run the package tests**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -count=1 2>&1 | tail -n 3
```

Expected: `ok  	aurago/internal/wasbas/examples`. If a demo other than `volcano` fails, wait 60 s, re-run once, then report (§12.2).

- [ ] **Step 12: Raise the AGENTS.md gallery counts**

Edit: `internal/wasbas/AGENTS.md`

Old:
```
Keep the 58 gallery IDs
```
New:
```
Keep the 59 gallery IDs
```

Edit: `internal/wasbas/AGENTS.md`

Old:
```
separate IDs from the 58 compiler examples
```
New:
```
separate IDs from the 59 compiler examples
```

- [ ] **Step 13: Detect changes**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected:
- The task's files appear: `examples_test.go`, `gallery.zip`, the volcano files and AGENTS.md. Other sessions' files may appear too.
- `partial` and `truncated` are false; if not, re-run.

- [ ] **Step 14: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node C:/disposable/wasbas/commit-hunks.mjs -m "feat(wasbas): add the Volcano Night demo with its painted night scene (particles P5-1)" --match "Keep the 59 gallery IDs|from the 59 compiler examples" --partial internal/wasbas/AGENTS.md --whole internal/wasbas/examples/volcano/main.bas internal/wasbas/examples/volcano/scene.bas internal/wasbas/examples/volcano/meta.json internal/wasbas/examples/volcano/expect.json internal/wasbas/examples/volcano/expect.out internal/wasbas/examples/volcano/expect.log internal/wasbas/examples/examples_test.go internal/wasbas/examples/gallery.zip
```

Expected:
- A new commit on `main` with these 9 paths. `expect.log` is listed even though `.gitignore` hides `*.log` from `git status`.
- Exit 1: retry after 10 s, up to six times. Exit 3: fix the regex.
- If Step 1 found AGENTS.md flagged `h` with only this task's lines, use `bash /c/disposable/wasbas/commit-paths.sh` with the same message and all 9 paths instead.

---

### Task P5-2: Effect wiring

**Files:**
- Create: `internal/wasbas/examples/volcano/effects.bas`
- Modify: `internal/wasbas/examples/volcano/main.bas`, `internal/wasbas/examples/volcano/expect.json`
- Generate: `internal/wasbas/examples/volcano/expect.out`, `internal/wasbas/examples/volcano/expect.log`, `internal/wasbas/examples/gallery.zip`
- Test: `go test ./internal/wasbas/examples/... -count=1`

**Minimal tests:** `TestDemos/all/volcano` fails against the P5-1 goldens (125 frames against 60), then the regenerated goldens replay; the package test passes.

**Design.**

*Effects and their order.* Back to front:
- **Fireworks** sit behind the island and the plume. Rockets rise from behind the horizon.
- **Smoke.** The `smoke` preset at scale 1.6 is lit warm at the base and turns dark violet above. The global wind zone bends it; its force is set each frame by `ParticleZoneForce` from a gust built from two smooth triangle waves.
- **Far rain.** A storm-only sheet of streaks drawn behind the island; the sea hides its lower end.
- **The island**, then the lava:
  - steam at the river mouth;
  - spatter that sticks to the ledges and cools from yellow to dark red;
  - lava blobs from a painted 4-frame 16 × 16 sheet (white-hot, orange, red with crust, dark crust with cracks). They bounce down the terraces with `"bounce"`, and each hit fires 5 sparks through `ParticleOnHit` with inherit 0.25;
  - the fountain as aligned streaks, the `fire` preset spread along the crater, the `embers` preset, and the `explosion` preset for eruptions.
- **The sea**, then the near rain:
  - the `rain` preset follows the camera. It dies on the ledges and the beach ground with `ParticleOnHit` splashes. There is no `ParticleOnDeath` splash: the beach ground kills every drop by a collision long before its life ends, and a collision kill suppresses OnDeath.
- **Fireflies** around the lantern attractor; the gust pushes them too.

*Fireworks.* A rocket is one streak. Its life is set to exactly the climb time, so its death fires a shell of 150 aligned streaks with inherit 0.3. Each shell streak's death fires 2 crackle sparks with inherit 0.15. A trail emitter follows the same analytic path, and a soft flash marks the burst. Three colour schemes rotate.

*Zone factors.* Emitters that do not need wind or the lantern get zone factor 0, so the zone loop only runs where it matters. That covers the lights, the lava emitters, the rain, the splashes and the fireworks. The rain is tilted through its heading instead of through the wind zone.

*Totals.*
- 32 emitters (4 lights and 28 effects) with a total capacity of about 32,800, against the limits of 256 emitters and 100,000 particles.
- At most 3 force zones and 12 solids, against the limit of 64 zones.
- The calm night holds about 1,300 live particles.
- The eruption, mouse and firework procedures exist from this task on; `main.bas` calls them in P5-3.

- [ ] **Step 1: Check the folder and the free name**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --porcelain --untracked-files=all -- internal/wasbas/examples; test ! -e internal/wasbas/examples/volcano/effects.bas && echo free
```

Expected: `git status` prints nothing (P5-1 is committed and no foreign demo changes exist), then `free`. Otherwise stop and report.

- [ ] **Step 2: Impact check**

None. Only `.bas` and JSON data change (Part 0 §12.3).

- [ ] **Step 3: Create effects.bas**

File: `internal/wasbas/examples/volcano/effects.bas`
```basic
' effects.bas - every particle effect of Volcano Night: the smoke plume in a gusting wind, the lava fountain with fire
' and embers, lava blobs that tumble down the ledges and cool from white-hot to crust (a 4-frame sheet), sparks where
' they strike, spatter that sticks to the rock, steam where the lava meets the sea, rain that splashes on rock and
' sand, firework chains (rocket, shell, crackle) that pass their speed on, fireflies around the lantern, a meteor now
' and then, and a mouse that pushes the smoke aside. The storm brings far rain and lightning, an eruption a fireball.
Import scene

Const RAIN_BASE = 480
Const FAR_STORM = 20000
Const ROCKETV = 430.0
Const ROCKETG = 110.0
Public Dim eruption, shake As Double
Public Dim stormOn As Boolean
Dim smoke, fire, embers, fountain, blobs, sparks, spatter, boom, steam, rain, splash, farRain, flies As Integer
Dim flashE, crackle, meteor, windZ, lampZ, mouseZ, launches As Integer
Dim rocket(2), shell(2), trail(5) As Integer
Dim trX(5), trT(5), trDur(5), boltX(10), boltY(10) As Double
Dim boltT, boltNext, meteorT As Double
Dim shellMid() As Integer = {&HFF5AC8, &H5AE0FF, &HFFC23C}
Dim shellEnd() As Integer = {&H5A1A9A, &H103C9A, &H9A2A00}

' PaintBlobs paints the 4 frames of the 16 x 16 lava blob: white-hot, orange, red with the first crust and dark crust
' with glowing cracks. The lumpy outline comes from the random generator.
Function PaintBlobs() As Integer
    Dim img As Integer = CreateImage(64, 16)
    Dim core() As Integer = {&HFFF4C0, &HFFA838, &HD8400E, &H3A1C16}
    Dim rim() As Integer = {&HFFC050, &HE85A12, &H8A1E08, &H1E100E}
    Dim f, x, y, d, c As Integer
    For f = 0 To 3
        For y = 0 To 15
            For x = 0 To 15
                d = (x - 8) * (x - 8) + (y - 8) * (y - 8) + Rand(16)
                c = rim(f)
                If d < 30 Then c = core(f)
                If d < 30 AndAlso f >= 2 AndAlso Rand(4) = 0 Then c = core(5 - f)
                If d < 56 Then SetPixel img, 16 * f + x, y, c
            Next
        Next
    Next
    SetFrames img, 16, 16
    Return img
End Function

' Lava makes an emitter on the crater floor that spawns along a line w wide, without zone forces.
Function Lava(cap As Integer, img As Integer, w As Double) As Integer
    Dim e As Integer = CreateParticles(cap, img)
    ParticlePosition e, CRATERX, CRATERY, True
    ParticleShape e, "line", w
    ParticleDrag e, 0, 0
    Return e
End Function

' Burster makes an emitter that spawns only on demand (bursts and links), with its life and motion, no zone forces.
Function Burster(cap As Integer, img As Integer, life As Double, ls As Double, v As Double, dir As Double, sp As Double, gy As Double, vs As Double) As Integer
    Dim e As Integer = CreateParticles(cap, img)
    ParticleRate e, 0, life, ls
    ParticleMotion e, v, dir, sp, 0, gy, vs
    ParticleDrag e, 0, 0
    Return e
End Function

' BuildEffects makes the wind, the lantern attractor and every emitter. Custom emitters take no zone forces unless
' the wind or the lantern should move them, because the zone loop costs steps for every particle.
Public Sub BuildEffects()
    Dim c As Integer
    windZ = ParticleWind(20, -2)
    lampZ = ParticleAttractor(LAMPX, LAMPY - 8, 170, 90)
    smoke = ParticlePreset("smoke", CRATERX, CRATERY - 4, 1.6)
    ParticleRate smoke, 16, 4.8, 0.2
    ParticleLook smoke, &H6A3A26, &H1C1B24, 30, 165, &H3A3342, 0.3: ParticleFade smoke, 0.6, 0, 0.12, 0.55
    fire = ParticlePreset("fire", CRATERX, CRATERY + 2, 1.25)
    ParticleShape fire, "line", 54: ParticleDrag fire, 0.6, 0.25
    embers = ParticlePreset("embers", CRATERX, CRATERY, 1.2)
    ParticleRate embers, 36, 2.6, 0.4
    fountain = Lava(900, -1, 26)
    ParticleSpin fountain, 0, 0, True
    ParticleLook fountain, &HFFF6C8, &H6A0C00, 11, 5, &HFF8C22: ParticleFade fountain, 1, 0.2, 0.02, 0.4
    blobs = Lava(160, PaintBlobs(), 30)
    ParticleRate blobs, 5, 3.4, 0.2: ParticleSpin blobs, -160, 160: ParticleFrames blobs, 0, 3, 1
    ParticleLook blobs, &HFFFFFF, &HFFFFFF, 13, 10, -1, 0.35: ParticleFade blobs, 1, 1, 0.02, 0.15
    ParticleBlend blobs, 0: ParticleCollide blobs, "bounce", 0.32, 0.45
    sparks = ParticlePreset("sparks", CRATERX, CRATERY, 0.6)
    ParticleRate sparks, 0, 0.6, 0.4: ParticleDrag sparks, 0.8, 0
    ParticleOnHit blobs, sparks, 5, 0.25
    spatter = Lava(500, 0, 24)
    ParticleRate spatter, 22, 3.6, 0.25: ParticleCollide spatter, "stick"
    ParticleLook spatter, &HFFE6A0, &H2A0400, 5, 3.5, &HFF5A10: ParticleFade spatter, 1, 0, 0.02, 0.5
    boom = ParticlePreset("explosion", CRATERX, CRATERY - 10, 1.5)
    ParticleDrag boom, 2.2, 0
    steam = ParticlePreset("smoke", 1030, 388, 0.75)
    ParticleRate steam, 7, 3.4, 0.25
    ParticleLook steam, &H9AA0B4, &H3A4252, 18, 90: ParticleFade steam, 0.42, 0, 0.15, 0.5
    rain = ParticlePreset("rain", camX, -40)
    ParticleDrag rain, 0, 0
    ParticleLook rain, &HA8BCE6, &H7890C0, 17, 15: ParticleFade rain, 0.5, 0.32, 0.05, 0.1
    splash = Burster(3200, 0, 0.3, 0.4, 80, 270, 50, 520, 0.5)
    ParticleLook splash, &HD8E4FF, &H7088B8, 3.2, 1.6: ParticleFade splash, 0.75, 0, 0, 0.6
    ParticleOnHit rain, splash, 2
    farRain = Burster(18000, -1, 0.82, 0.08, 600, 99, 1.5, 160, 0.06)
    ParticleShape farRain, "line", 1500: ParticleSpin farRain, 0, 0, True
    ParticleLook farRain, &H2A3450, &H1E2640, 12, 11: ParticleFade farRain, 0.6, 0.4, 0.05, 0.1
    flies = CreateParticles(180)
    ParticlePosition flies, LAMPX, LAMPY - 10, True: ParticleShape flies, "circle", 60
    ParticleRate flies, 16, 3.2, 0.35: ParticleMotion flies, 20, 0, 180, 0, 0, 0.7: ParticleDrag flies, 0.7, 1
    ParticleLook flies, &HF0FFA0, &H3A8A20, 9, 6, &HB8FF60, 0.4: ParticleFade flies, 0.95, 0, 0.3, 0.45
    flashE = Burster(24, 0, 0.4, 0, 0, 0, 0, 0, 0)
    ParticleLook flashE, &H6A5A70, &H000000, 260, 330: ParticleFade flashE, 1, 0, 0, 1
    crackle = Burster(1600, 0, 0.3, 0.5, 34, 270, 180, 60, 0.6)
    ParticleLook crackle, &HFFFFFF, &HFFE6A0, 6, 1, -1, 0.4: ParticleFade crackle, 1, 0, 0, 0.6
    meteor = Burster(4, -1, 0.9, 0, 520, 160, 0, 0, 0)
    ParticleLook meteor, &HFFFFFF, &H5A7ACC, 70, 24: ParticleFade meteor, 1, 0, 0, 0.6: ParticleSpin meteor, 0, 0, True
    For c = 0 To 2
        rocket(c) = Burster(12, -1, 1, 0, ROCKETV, 270, 0, ROCKETG, 0)
        ParticleLook rocket(c), &HFFF0C8, &HFFB050, 26, 18: ParticleFade rocket(c), 1, 0.9, 0, 0.05
        ParticleSpin rocket(c), 0, 0, True
        shell(c) = Burster(900, -1, 1.4, 0.15, 175, 270, 180, 70, 0.16)
        ParticleLook shell(c), &HFFFFFF, shellEnd(c), 15, 4, shellMid(c): ParticleFade shell(c), 1, 0, 0, 0.4
        ParticleDrag shell(c), 1.1, 0: ParticleSpin shell(c), 0, 0, True
        ParticleOnDeath rocket(c), shell(c), 150, 0.3: ParticleOnDeath shell(c), crackle, 2, 0.15
    Next
    For c = 0 To 5
        trail(c) = Burster(260, 0, 0.6, 0.4, 26, 90, 70, 90, 0.6)
        ParticleLook trail(c), &HFFE2A0, &H802008, 3.6, 1.2: ParticleFade trail(c), 0.9, 0, 0, 0.5
    Next
End Sub

' Boost sets the lava speeds and rates for the strength of the eruption (0 calm, 1 just erupted).
Sub Boost()
    ParticleRate fountain, 85 + 260 * eruption, 1.5, 0.25
    ParticleMotion fountain, 290 + 170 * eruption, 270, 15 + 10 * eruption, 0, 360, 0.3
    ParticleRate fire, 150 + 200 * eruption, 0.8, 0.3
    ParticleMotion blobs, 250 + 170 * eruption, 270, 24, 0, 340, 0.3
    ParticleMotion spatter, 230 + 150 * eruption, 270, 26, 0, 340, 0.35
End Sub

' UpdateEffects moves the effect state on by dt seconds, before UpdateParticles: the eruption, shake and storm
' levels, the gusting wind, both rains, the meteor, the rocket trails and the lightning.
Public Sub UpdateEffects(dt As Double)
    Dim s As Integer
    Dim gust As Double
    eruption = Max(0.0, eruption - dt / 2.5)
    shake = Max(0.0, shake - dt / 0.9)
    heat = 1 + 0.8 * eruption
    If stormOn Then
        storm = Min(1.0, storm + dt * 0.5)
    Else
        storm = Max(0.0, storm - dt * 0.5)
    End If
    gust = (10 + 12 * Wave(st / 7.3) + 6 * Wave(st / 2.9 + 0.37)) * (1 + 2 * storm)
    Boost
    ParticleZoneForce windZ, gust, -2
    ParticlePosition rain, camX, -40
    ParticleRate rain, RAIN_BASE * (1 + 3 * storm), 0.95, 0.1
    ParticleMotion rain, 540, 100 - gust * 0.25, 2, 0, 200, 0.03
    ParticlePosition farRain, camX, -60
    ParticleRate farRain, FAR_STORM * storm, 0.82, 0.08
    ParticleMotion farRain, 600, 99 - gust * 0.2, 1.5, 0, 160, 0.06
    meteorT -= dt
    If meteorT <= 0 AndAlso storm < 0.3 Then
        meteorT = 6 + 5 * Rand01()
        ParticleBurstAt meteor, camX - 200 + Rand(700), 30 + Rand(90), 1
    End If
    For s = 0 To 5
        If trDur(s) > 0 Then
            trT(s) = Min(trDur(s), trT(s) + dt)
            ParticlePosition trail(s), trX(s), HORIZON + 8 - ROCKETV * trT(s) + 0.5 * ROCKETG * trT(s) * trT(s)
            If trT(s) >= trDur(s) Then
                ParticleRate trail(s), 0, 0.6, 0.4
                ParticleBurstAt flashE, trX(s), HORIZON + 8 - ROCKETV * trT(s) + 0.5 * ROCKETG * trT(s) * trT(s), 1
                trDur(s) = 0
            End If
        End If
    Next
    Lightning dt
End Sub

' Lightning strikes every few seconds while the storm is strong: a jagged bolt behind the island and a flash that
' flickers out within a third of a second.
Sub Lightning(dt As Double)
    Dim i As Integer
    boltT = Max(0.0, boltT - dt)
    boltNext -= dt
    If storm > 0.6 AndAlso boltNext <= 0 Then
        boltNext = 1.6 + 4 * Rand01()
        boltT = 0.32
        boltX(0) = camX - 380 + Rand(760)
        boltY(0) = -10
        For i = 1 To 10
            boltX(i) = boltX(i - 1) + Rand(61) - 30
            boltY(i) = boltY(i - 1) + 30 + Rand(15)
        Next
    End If
    flash = boltT / 0.32 * (0.6 + 0.4 * Tri(boltT * 9))
End Sub

' LaunchFirework sends a rocket up from behind the horizon at x to burst at height y. The rocket lives exactly as
' long as its climb takes, its death fires the shell, and a trail emitter follows the same path.
Public Sub LaunchFirework(x As Double, y As Double)
    Dim c As Integer = launches Mod 3
    Dim s As Integer = launches Mod 6
    Dim d As Double = Max(80.0, Min(700.0, HORIZON + 8 - y))
    launches += 1
    trX(s) = x
    trT(s) = 0
    trDur(s) = (ROCKETV - Sqr(ROCKETV * ROCKETV - 2 * ROCKETG * d)) / ROCKETG
    ParticleRate rocket(c), 0, trDur(s), 0
    ParticleBurstAt rocket(c), x, HORIZON + 8, 1
    ParticlePosition trail(s), x, HORIZON + 8, True
    ParticleRate trail(s), 230, 0.6, 0.4
End Sub

' Erupt throws a fireball, lava blobs, spatter and smoke out of the crater and boosts the fountain. The boost, the
' heat of the lights and the camera shake fade over the next seconds (UpdateEffects).
Public Sub Erupt()
    eruption = 1
    shake = 1
    Boost
    ParticleBurst boom, 320
    ParticleBurst blobs, 24
    ParticleBurst spatter, 90
    ParticleBurst fountain, 200
    ParticleBurst embers, 70
    ParticleBurst smoke, 18
End Sub

' PushAt moves the mouse repeller to x, y (made on the first call); it blows smoke, embers and fireflies aside.
Public Sub PushAt(x As Double, y As Double)
    If mouseZ = 0 Then
        mouseZ = ParticleAttractor(x, y, 120, -2600)
    Else
        MoveParticleZone mouseZ, x, y
    End If
End Sub

' DrawSkyFx draws what happens far away, behind the island and the smoke: the meteor, the fireworks (flash, trails,
' rockets, shells, crackle) and the lightning bolt.
Public Sub DrawSkyFx()
    Dim i As Integer
    Layer 1
    DrawParticles meteor
    DrawParticles flashE
    For i = 0 To 5
        DrawParticles trail(i)
    Next
    For i = 0 To 2
        DrawParticles rocket(i)
        DrawParticles shell(i)
    Next
    DrawParticles crackle
    If boltT > 0 Then
        SetBlend 1
        SetAlpha Min(1.0, flash)
        For i = 0 To 9
            LineWidth 7
            Line boltX(i), boltY(i), boltX(i + 1), boltY(i + 1), &H3A4C9A
            LineWidth 2
            Line boltX(i), boltY(i), boltX(i + 1), boltY(i + 1), &HEAF2FF
        Next
        SetAlpha 1
        LineWidth 1
        SetBlend 0
    End If
End Sub

' DrawSmokeFx, DrawLavaFx and DrawNearFx draw the particle layers between the painted ones (order: main.bas).
Public Sub DrawSmokeFx()
    Layer 1: DrawParticles farRain: DrawParticles smoke
End Sub

Public Sub DrawLavaFx()
    Layer 1: DrawParticles steam: DrawParticles spatter: DrawParticles blobs: DrawParticles sparks
    DrawParticles fountain: DrawParticles fire: DrawParticles embers: DrawParticles boom
End Sub

Public Sub DrawNearFx()
    Layer 1: DrawParticles rain: DrawParticles splash
End Sub

' DrawFireflies draws the fireflies and, while lightning flickers, its flash over the whole picture.
Public Sub DrawFireflies()
    Layer 1
    DrawParticles flies
    If flash > 0.01 Then
        Layer 0
        SetBlend 1
        SetAlpha 0.3 * flash
        Rect -20, -20, SW + 40, SH + 40, &H9AA8D8
        SetAlpha 1
        SetBlend 0
    End If
End Sub
```

- [ ] **Step 4: Wire the effects into main.bas**

Run `git status --short -- internal/wasbas/examples/volcano/main.bas` first (Expected: nothing).

Edit: `internal/wasbas/examples/volcano/main.bas`

Old:
```basic
Import scene
```
New:
```basic
Import scene
Import effects
```

Edit: `internal/wasbas/examples/volcano/main.bas`

Old:
```basic
BuildScene
Do
```
New:
```basic
BuildScene
BuildEffects
Do
```

Edit: `internal/wasbas/examples/volcano/main.bas`

Old:
```basic
    Relight
    UpdateParticles dt
    Cls &H000000
    DrawSky
    DrawRidges
    DrawIsland
    DrawSea
    DrawShore
    Flip
```
New:
```basic
    UpdateEffects dt
    Relight
    UpdateParticles dt
    Cls &H000000
    DrawSky
    DrawSkyFx
    DrawRidges
    DrawSmokeFx
    DrawIsland
    DrawLavaFx
    DrawSea
    DrawShore
    DrawNearFx
    DrawFireflies
    Flip
```

- [ ] **Step 5: Lengthen the headless run (provisional step limit)**

Edit: `internal/wasbas/examples/volcano/expect.json`

Old:
```json
{
  "frames": 60
}
```
New:
```json
{
  "frames": 125,
  "max_steps": 120000000
}
```

- [ ] **Step 6: Maths greps and size check**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/examples/volcano/*.bas; grep -nE "^[^']*\^" internal/wasbas/examples/volcano/*.bas; wc -l internal/wasbas/examples/volcano/*.bas
```

Expected:
- Both greps print nothing.
- `effects.bas` has about 290 lines, `main.bas` 45 and `scene.bas` about 286. Each must be at most 300.

- [ ] **Step 7: Generate gallery.zip**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go generate ./internal/wasbas/examples && sha256sum internal/wasbas/examples/gallery.zip && go generate ./internal/wasbas/examples && sha256sum internal/wasbas/examples/gallery.zip && python -c "import zipfile;print([n for n in zipfile.ZipFile('internal/wasbas/examples/gallery.zip').namelist() if n.startswith('volcano/')])" && git status --porcelain --untracked-files=all -- internal/wasbas/examples
```

Expected:
- Two identical SHA-256 sums.
- `['volcano/effects.bas', 'volcano/main.bas', 'volcano/meta.json', 'volcano/scene.bas']`.
- `git status` shows only ` M …/gallery.zip`, ` M …/volcano/expect.json`, ` M …/volcano/main.bas` and `?? …/volcano/effects.bas`.

Review checklist:
- Deterministic: the SHA-256 sums are equal.
- No foreign path changed. Any other line means stop and report.

- [ ] **Step 8: See the demo test fail against the old goldens**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -run '(?i)TestDemos/all/volcano' -count=1 2>&1 | grep -E '(^\s*--- |^ok|FAIL)'
```

Expected: `--- FAIL: TestDemos/all/volcano`, because the run no longer matches the 60-frame command log of P5-1. Then `FAIL`.

- [ ] **Step 9: Generate the goldens**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -run '(?i)TestDemos/all/volcano' -update -count=1 -v 2>&1 | grep -E '(L1:|^\s*--- |^ok|FAIL)'
```

Expected:
- `L1: <N> steps (limit 120000000), 125 frames`, with N estimated at 25–42 million (central 33 million);
- `--- PASS: TestDemos/all/volcano`;
- `ok`.

Review checklist:
- `expect.out` stays empty, and no `expect.screen` exists.
- Replay determinism is checked in Step 10.
- If the run stops at the step limit, stop and report N to the coordinator (120M is more than three times the estimate). No knob is applied in P5-2.
- A compile error or warning goes to debug-agent (fix within the maths rule, report the change).

- [ ] **Step 10: Run the package tests**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -count=1 2>&1 | tail -n 3
```

Expected: `ok  	aurago/internal/wasbas/examples`.

- [ ] **Step 11: Detect changes**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: the volcano files and `gallery.zip` are listed. `partial` and `truncated` are false.

- [ ] **Step 12: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "feat(wasbas): wire the Volcano Night particle effects (particles P5-2)" -- internal/wasbas/examples/volcano/effects.bas internal/wasbas/examples/volcano/main.bas internal/wasbas/examples/volcano/expect.json internal/wasbas/examples/volcano/expect.out internal/wasbas/examples/volcano/expect.log internal/wasbas/examples/gallery.zip
```

Expected: a commit with these paths; `git log --stat` shows `effects.bas` as new. Exit 1: retry after 10 s, up to six times.

- [ ] **Step 13: Record the L1 steps**

Write N from the `L1:` line of Step 9 into the task report. The estimate is 33M (25–42M): 125 frames without a prewarm, with the costs of `C:/disposable/wasbas/particles2d/MEASURE.md`. No knob is applied here; `WARMUP` exists only from P5-3 on. If N is above 50,000,000, stop and report it to the coordinator before P5-3, which adds about 27M.

---

### Task P5-3: Interaction, HUD and prewarm

**Files:**
- Modify: `internal/wasbas/examples/volcano/main.bas`
- Generate: `internal/wasbas/examples/volcano/expect.out`, `internal/wasbas/examples/volcano/expect.log`, `internal/wasbas/examples/gallery.zip`
- Test: `go test ./internal/wasbas/examples/... -count=1`

**Minimal tests:** `TestDemos/all/volcano` fails against the P5-2 goldens (the HUD and the prewarm change the log), then passes with new goldens; the package test passes.

**Design.**

*Controls.*
- A click launches a firework at the clicked spot (y is clamped to 70–250).
- F launches the next of six preset spots around the camera. The first spot is right of the crater, away from the plume.
- Space starts an eruption: a fireball, a lava burst, a boosted fountain and a hotter glow for 2.5 s, plus a camera shake of 0.9 s with offsets from the demo's LCG.
- D toggles the storm. It eases over 2 s and brings near rain ×4, the far-rain sheets (about 18,000 particles in all with the near rain: far rain about 16,400, near rain about 1,500), a gust ×3, a darker sky and lightning.
- S toggles slow motion, easing time to 0.25. This is an extra control; see the notes.
- A mouse move moves the repeller zone, which is created on the first move. The headless mouse never moves, so the goldens never pay for it.
- Esc quits.

*Prewarm.* 48 steps of 0.1 s (4.8 s, the life of the smoke) run before the first picture, so the whole plume, the rain and the fireflies are there at once. `UpdateParticles` caps a step at 0.1 s, and a prewarm needs no finer ones. The wind clock `st` runs along and then starts again at 0, so the plume already has the bends of a gusty wind. A few drops may pass through the two lowest ledges (44 and 50 px high, 54 px per step); that is invisible.

*HUD.* The HUD is drawn after `CameraOff`:
- the title with a drop shadow;
- the subtitle;
- the live `ParticleCount()` with thousands separators, right-aligned (the monospace glyph is 0.6 × size);
- the frame rate per quarter second, the same method as `swarm/main.bas:96-103`. `Millisecs` is the virtual clock in headless runs, so the log is deterministic;
- the mode chips STORM, SLOW MOTION and ERUPTION;
- a one-line key help on the dark beach.

- [ ] **Step 1: Check the folder**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --porcelain --untracked-files=all -- internal/wasbas/examples
```

Expected: nothing. Otherwise stop and report.

- [ ] **Step 2: Impact check**

None (`.bas` data only, Part 0 §12.3).

- [ ] **Step 3: Add the HUD, the helpers and the prewarm**

Edit: `internal/wasbas/examples/volcano/main.bas`

Old:
```basic
Import effects

Dim dt As Double
```
New:
```basic
Import effects

Const WARMUP = 48
Dim dt, simDt As Double
Dim slow As Double = 1
Dim slowOn As Boolean
Dim fps, framesSeen, lastTick, lastMX, lastMY, fwNext As Integer
Dim fwDX() As Integer = {230, -250, 330, -120, 90, -340}
Dim fwY() As Integer = {96, 118, 110, 140, 86, 150}

' Thousands writes n with a comma between groups of three digits.
Function Thousands(n As Integer) As String
    If n < 1000 Then Return Str(n)
    Return Thousands(n \ 1000) & "," & Right(Str(1000 + n Mod 1000), 3)
End Function

' Chip draws a small framed caption at x on the mode row of the HUD.
Sub Chip(x As Integer, caption As String, c As Integer)
    SetAlpha 0.5
    Rect x, 72, Len(caption) * 7 + 16, 18, &H000000
    SetAlpha 1
    Rect x, 72, Len(caption) * 7 + 16, 18, c, False
    DrawText x + 8, 75, caption, c
End Sub

' DrawHud draws, on the screen, the title, the live particle count with the frame rate, the active modes and the
' keys. The rate counts the frames of each quarter second, so it shows what the machine manages.
Sub DrawHud()
    Dim tick As Integer = Millisecs()
    Dim s As String = Thousands(ParticleCount())
    Dim x As Integer = 24
    If tick - lastTick >= 250 Then
        fps = framesSeen * 1000 \ (tick - lastTick)
        framesSeen = 0
        lastTick = tick
    End If
    framesSeen += 1
    CameraOff
    TextSize 26
    DrawText 26, 20, "VOLCANO NIGHT", &H140804
    DrawText 24, 18, "VOLCANO NIGHT", &HFFD9A0
    TextSize 28
    DrawText 938 - Len(s) * 17, 16, s, &H140804
    DrawText 936 - Len(s) * 17, 14, s, &HFFF0D0
    TextSize 11
    DrawText 25, 50, "A 2D PARTICLE SHOWCASE", &H9A8AA8
    DrawText 870, 48, "PARTICLES", &HA89AB0
    If fps > 0 Then DrawText 870, 62, fps & " FPS", &H9AE0A8
    If stormOn Then
        Chip x, "STORM", &H8AA8FF
        x += 70
    End If
    If slowOn Then
        Chip x, "SLOW MOTION", &HB0FFD0
        x += 112
    End If
    If eruption > 0.05 Then Chip x, "ERUPTION", &HFF9A4A
    TextSize 12
    DrawText 24, 516, "CLICK / F  FIREWORK     SPACE  ERUPTION     D  STORM     S  SLOW MOTION     ESC  QUIT", &HA89CB8
End Sub

' Prewarm runs the effects for n steps of 0.1 s before the first picture, so the whole plume, the rain and the
' fireflies are already there when the night appears. Coarse steps are enough here and cost a sixth of fine ones. The
' wind clock runs along and starts again at 0, so the plume already has the bends of a gusty wind.
Sub Prewarm(n As Integer)
    Dim i As Integer
    For i = 1 To n
        st += 0.1
        UpdateEffects 0.1
        UpdateParticles 0.1
    Next
    st = 0
End Sub
```

- [ ] **Step 4: Add the controls, slow motion, shake and prewarm call**

Edit: `internal/wasbas/examples/volcano/main.bas`

Old:
```basic
BuildEffects
Do
    If KeyHit(KEY_ESCAPE) Then Exit Do
    dt = Min(0.05, DeltaTime())
    st += dt
    camX = 650 + 90 * Wave(st / 48 + 0.25)
    UpdateEffects dt
    Relight
    UpdateParticles dt
```
New:
```basic
BuildEffects
Prewarm WARMUP
Do
    If KeyHit(KEY_ESCAPE) Then Exit Do
    If KeyHit(KEY_F) Then
        LaunchFirework camX + fwDX(fwNext), fwY(fwNext)
        fwNext = (fwNext + 1) Mod 6
    End If
    If KeyHit(KEY_SPACE) Then Erupt
    If KeyHit(KEY_D) Then stormOn = Not stormOn
    If KeyHit(KEY_S) Then slowOn = Not slowOn
    If MouseHit(1) Then LaunchFirework MouseX() + camX - HALFW, Max(70, Min(250, MouseY()))
    If MouseX() <> lastMX Or MouseY() <> lastMY Then
        lastMX = MouseX()
        lastMY = MouseY()
        PushAt lastMX + camX - HALFW, lastMY
    End If
    dt = Min(0.05, DeltaTime())
    If slowOn Then
        slow = Max(0.25, slow - dt * 2)
    Else
        slow = Min(1.0, slow + dt * 2)
    End If
    simDt = dt * slow
    st += simDt
    camX = 650 + 90 * Wave(st / 48 + 0.25)
    shakeX = 10 * shake * shake * (2 * Rand01() - 1)
    shakeY = 7 * shake * shake * (2 * Rand01() - 1)
    UpdateEffects simDt
    Relight
    UpdateParticles simDt
```

Edit: `internal/wasbas/examples/volcano/main.bas`

Old:
```basic
    DrawFireflies
    Flip
```
New:
```basic
    DrawFireflies
    DrawHud
    Flip
```

- [ ] **Step 5: Maths greps and size check**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/examples/volcano/*.bas; grep -nE "^[^']*\^" internal/wasbas/examples/volcano/*.bas; wc -l internal/wasbas/examples/volcano/*.bas
```

Expected: both greps print nothing; `main.bas` has about 130 lines, and all files are at most 300.

- [ ] **Step 6: Generate gallery.zip**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go generate ./internal/wasbas/examples && sha256sum internal/wasbas/examples/gallery.zip && go generate ./internal/wasbas/examples && sha256sum internal/wasbas/examples/gallery.zip && git status --porcelain --untracked-files=all -- internal/wasbas/examples
```

Expected:
- Two identical SHA-256 sums.
- `git status` shows only ` M …/gallery.zip` and ` M …/volcano/main.bas`.

Review checklist:
- Deterministic: the SHA-256 sums are equal.
- No foreign path changed.

- [ ] **Step 7: See the demo test fail against the old goldens**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -run '(?i)TestDemos/all/volcano' -count=1 2>&1 | grep -E '(^\s*--- |^ok|FAIL)'
```

Expected: `--- FAIL: TestDemos/all/volcano` (the command log differs: HUD calls and prewarm). Then `FAIL`.

- [ ] **Step 8: Generate the goldens**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -run '(?i)TestDemos/all/volcano' -update -count=1 -v 2>&1 | grep -E '(L1:|^\s*--- |^ok|FAIL)'
```

Expected:
- `L1: <N> steps (limit 120000000), 125 frames`, with N estimated at 48–73 million (central 60 million);
- `--- PASS: TestDemos/all/volcano`;
- `ok`.

Review checklist:
- `expect.out` is empty, and there is no `expect.screen`.
- The last entries of `expect.log` are the HUD's `draw_text` calls, ending with the key help.
- The replay is checked in Step 9.
- A step-limit stop (120M, twice the estimate) goes to the coordinator with N; no knob is applied in P5-3.

- [ ] **Step 9: Run the package tests**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -count=1 2>&1 | tail -n 3
```

Expected: `ok  	aurago/internal/wasbas/examples`.

- [ ] **Step 10: Detect changes**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: `main.bas`, the goldens and `gallery.zip` are listed. `partial` and `truncated` are false.

- [ ] **Step 11: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "feat(wasbas): add Volcano Night controls, HUD and prewarm (particles P5-3)" -- internal/wasbas/examples/volcano/main.bas internal/wasbas/examples/volcano/expect.out internal/wasbas/examples/volcano/expect.log internal/wasbas/examples/gallery.zip
```

Expected: a commit with these paths. Exit 1: retry after 10 s, up to six times.

---

### Task P5-4: Final headless script and step budget

**Files:**
- Modify: `internal/wasbas/examples/volcano/expect.json`, and only when the budget needs it, `internal/wasbas/examples/volcano/main.bas` and `internal/wasbas/examples/volcano/effects.bas`
- Generate: `internal/wasbas/examples/volcano/expect.out`, `internal/wasbas/examples/volcano/expect.log`, and `internal/wasbas/examples/gallery.zip` (only when a `.bas` file changed)
- Test: `go test ./internal/wasbas/examples/... -count=1`, `npm run test:wasbas`

**Minimal tests:**
- The demo test fails against the P5-3 goldens, because key events were added.
- Then it passes with the new goldens.
- The package test and the Node replay of all demos pass.

**Design.**

*Headless script.* 125 frames, after 48 prewarm steps of 0.1 s:
- F at frame 1 launches spot 0, about (camX + 230, 96). The climb takes about 0.79 s, so the shell bursts near frame 49. Its streaks die from about frame 121 on and turn into crackle, which the last frames record.
- Space at frame 95 erupts. The last 30 frames record the fireball, the lava burst, the boosted fountain and fire, the hotter lights, the shake and the ERUPTION chip.

The log therefore records every effect family except the storm and slow motion. 125 frames is the least that records the crackle. The script changes only the golden; the browser runs the full night.

*Budget.*
- The logged L1 steps N must be at most 80M.
- `max_steps` = ceil(1.5·N / 1,000,000) × 1,000,000, at most 120,000,000, the repo cap `maxDemoSteps` (`examples_test.go:93`), which `pulse` already uses.
- Costs are from P2-8 (`C:/disposable/wasbas/particles2d/MEASURE.md`): 83 update and 97 draw steps per particle and frame, plus zones, collision, alignment, stable compaction and about 400 steps per spawned particle.
- The estimate is about 70M (56–84M): setup 0.4M, prewarm 11M, 125 frames at about 390k = 49M, firework 4M, eruption 6M. Rain and its splashes are almost half of a calm frame.
- Above 80M, the knobs of Step 6 lower the density in a fixed order; the caps are never touched.

- [ ] **Step 1: Check the folder**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --porcelain --untracked-files=all -- internal/wasbas/examples
```

Expected: nothing.

- [ ] **Step 2: Impact check**

None (JSON and `.bas` data only).

- [ ] **Step 3: Write the final key script**

Edit: `internal/wasbas/examples/volcano/expect.json`

Old:
```json
{
  "frames": 125,
  "max_steps": 120000000
}
```
New:
```json
{
  "frames": 125,
  "max_steps": 120000000,
  "key_events": [
    {"frame": 1, "key": "F", "hold": 1},
    {"frame": 95, "key": "SPACE", "hold": 1}
  ]
}
```

- [ ] **Step 4: See the demo test fail against the old goldens**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -run '(?i)TestDemos/all/volcano' -count=1 2>&1 | grep -E '(^\s*--- |^ok|FAIL)'
```

Expected: `--- FAIL: TestDemos/all/volcano` (the log now contains the firework and the eruption). Then `FAIL`.

- [ ] **Step 5: Generate the goldens and read the budget**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -run '(?i)TestDemos/all/volcano' -update -count=1 -v 2>&1 | grep -E '(L1:|^\s*--- |^ok|FAIL)'
```

Expected:
- `L1: <N> steps (limit 120000000), 125 frames`;
- `--- PASS: TestDemos/all/volcano`;
- `ok`.

Write N into the task report. If N ≤ 80,000,000, go to Step 7.

Review checklist:
- `expect.out` is empty, and there is no `expect.screen`.
- `expect.log` counts more `draw_particle` calls than in P5-3.
- The replay is checked in Step 8.

- [ ] **Step 6: Lower the density (only when N > 80,000,000)**

Apply the knobs in this order. After each knob, run the zip Generate step and Step 5 again, then stop as soon as N ≤ 80,000,000.
- **Knob 1, additive rain (about −2.5M).** Edit: `internal/wasbas/examples/volcano/effects.bas`. Old: `    ParticleDrag rain, 0, 0`. New: `    ParticleDrag rain, 0, 0: ParticleBlend rain, 1`. Additive rain needs no stable compaction, and over the dark night it looks almost the same.
- **Knob 2, shorter prewarm (about −7.5M).** Edit: `internal/wasbas/examples/volcano/main.bas`. Old: `Const WARMUP = 48`. New: `Const WARMUP = 24`. The plume starts half grown.
- **Knob 3, thinner rain (about −6M).** Edit: `internal/wasbas/examples/volcano/effects.bas`. Old: `Const RAIN_BASE = 480`. New: `Const RAIN_BASE = 360`.

Zip Generate step after a knob:

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go generate ./internal/wasbas/examples && sha256sum internal/wasbas/examples/gallery.zip && go generate ./internal/wasbas/examples && sha256sum internal/wasbas/examples/gallery.zip && git status --porcelain --untracked-files=all -- internal/wasbas/examples
```

Expected: two identical SHA-256 sums. `git status` lists only `gallery.zip`, `expect.json` and the edited `.bas` file.

Review checklist:
- Deterministic: the SHA-256 sums are equal.
- No foreign paths changed.
- If N is still above 80M after knob 3, stop and report all N values to the coordinator. Never raise `maxDemoSteps`, and never go below 125 frames: the crackle starts near frame 121.

- [ ] **Step 7: Set max_steps to 1.5 × N**

```bash
node -e "const n=Number(process.argv[1]);console.log(Math.ceil(n*1.5/1e6)*1e6)" <N>
```

Expected: one number M, at most 120000000, the repo cap `maxDemoSteps` (`examples_test.go:93`). Example: `106000000` for N = 70,412,345.

Edit: `internal/wasbas/examples/volcano/expect.json`

Old:
```json
  "max_steps": 120000000,
```
New:
```json
  "max_steps": <M>,
```
Write the printed M as digits only, without the angle brackets.

- [ ] **Step 8: Run the package tests**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -count=1 2>&1 | tail -n 3
```

Expected: `ok  	aurago/internal/wasbas/examples`. The L1 run fits in M, and L2 in 4 × M (`examples_test.go:171-197`).

- [ ] **Step 9: Replay in Node**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && npm run test:wasbas 2>&1 | tail -n 3
```

Expected: the last line is `wasbas: <cases> cases, <runs> runs, <K> demos OK`, with K = the live `wantDemos` (59 today).
- If only `demo volcano (…)` fails with `command log differs`, the maths diverges between the engines. Rerun the two §12.5 greps, and debug-agent compares the first differing call.
- If a foreign demo fails, wait 60 s, re-run once, then report.

- [ ] **Step 10: Maths greps and size check (only when Step 6 changed a .bas file)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/examples/volcano/*.bas; grep -nE "^[^']*\^" internal/wasbas/examples/volcano/*.bas; wc -l internal/wasbas/examples/volcano/*.bas
```

Expected: both greps print nothing, and every file is at most 300 lines.

- [ ] **Step 11: Detect changes**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: `expect.json`, the goldens and, after knobs, the `.bas` files and `gallery.zip` are listed. `partial` and `truncated` are false.

- [ ] **Step 12: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "feat(wasbas): record the final Volcano Night headless script and step budget (particles P5-4)" -- internal/wasbas/examples/volcano/expect.json internal/wasbas/examples/volcano/expect.out internal/wasbas/examples/volcano/expect.log internal/wasbas/examples/volcano/main.bas internal/wasbas/examples/volcano/effects.bas internal/wasbas/examples/gallery.zip
```

Expected: a commit. Unchanged listed files stay unchanged in it. Put N and M in the task report. Exit 1: retry after 10 s, up to six times.

---

### Task P5-5: Shot harness and review round 1

**Files:**
- Create: `internal/server/wasbas_volcano_browser_test.go`
- Modify: `internal/wasbas/AGENTS.md` (one gallery entry line), and when round 1 finds problems, the volcano `.bas` files
- Generate (only after fixes): `internal/wasbas/examples/volcano/expect.out`, `internal/wasbas/examples/volcano/expect.log`, `internal/wasbas/examples/gallery.zip`
- Test:
  - `go test ./internal/server -run '(?i)TestWasBasVolcanoShots' -count=1` (compiles, skips without the gate);
  - the gated run;
  - after fixes, `go test ./internal/wasbas/examples/... -count=1`.

**Minimal tests:**
- The harness compiles.
- The gated run takes 5 shots per device and checks:
  - the requested device in `data-gfx`;
  - the program is still running before every shot;
  - no page script errors.
- There are no pixel assertions; the review judges the pictures.

**Design.**

*Harness setup.* The harness copies the demo's `.bas` files into a workspace project, the same way `wasbas_mirrors_browser_test.go:31-62` does. Per device:
- It wraps the iframe `src` setter so the runner gets `?gfx=webgl2` or `?gfx=2d`, as in `wasbas_gfx_devices_browser_test.go:78`.
- It launches Chrome on SwiftShader WebGL (`wbgfxSwiftShader`, `:114-118`).
- It pins the runner frame to 960 × 540 at (0, 40) and runs the demo.

*Storm count.* The steady storm count is about 18,000 (farRain about 16,400 plus rain about 1,500). In the storm shot, read the HUD count and report it. Under SwiftShader the dt clamp slows simulated time, so a lower count is reported, not treated as a failure.

*Shots.*
1. calm: 5 s after the start.
2. firework: a click at 22 %/25 % of the frame, which focuses it and launches a firework there; F 0.3 s later; the shot 1.3 s after that.
3. eruption: 3 s later Space, and the shot 0.4 s after it.
4. storm: 3 s later D, and the shot after 10 s. The wait is generous because SwiftShader is slow and the simulation clamps `dt` to 0.05.
5. storm2: 1.5 s later, to catch lightning.

The shots are saved by the existing `wbmirShot` (`wasbas_mirrors_browser_test.go:80-100`) as `volcano-<mode>-<n>-<scene>.png` outside the repo.

- [ ] **Step 1: Check the files and the live entry values**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --porcelain --untracked-files=all -- internal/wasbas/examples; test ! -e internal/server/wasbas_volcano_browser_test.go && echo free; grep -o '"order": [0-9]*' internal/wasbas/examples/volcano/meta.json; grep -o 'Const WARMUP = [0-9]*' internal/wasbas/examples/volcano/main.bas; git ls-files -v internal/wasbas/AGENTS.md; git diff -U0 -- internal/wasbas/AGENTS.md | grep -c "Gallery entry 58"
```

Expected:
```
free
"order": 59
Const WARMUP = 48
H internal/wasbas/AGENTS.md
0
```
- `git status` prints nothing.
- **Live state.** The entry number in Step 9 is the printed `order`, and the prewarm count in the entry is the printed `WARMUP`.
- If the last count is not 0, the puppets entry at AGENTS.md:92 is still an uncommitted foreign line. Then use the alternative anchor in Step 9.

- [ ] **Step 2: Impact check**

None. The new test file defines new symbols only. It calls the existing helpers `wbnbPageWith`, `wbnbWait`, `wbnbClick`, `wbnbState`, `wbnbDump`, `wbnbJS`, `wbgfxSwiftShader`, `wbmirShot` and `wbmirKey` without changing them.

- [ ] **Step 3: Create the harness**

File: `internal/server/wasbas_volcano_browser_test.go`
```go
package server

import (
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// wbvolOpen copies the Volcano Night gallery demo into the project WasBas/<name>, opens it with the runner on the
// graphics device mode (webgl2 or 2d, through the ?gfx= init option of the runner frame), pins the runner frame to
// 960 x 540 at the top left, so a clipped screenshot is the canvas 1:1, runs it and checks the device.
func wbvolOpen(t *testing.T, s *Server, name, mode string) *rod.Page {
	t.Helper()
	src := filepath.Join("..", "wasbas", "examples", "volcano")
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", name)
	files := map[string]string{"wasbas.json": wbnbManifest}
	entries, err := os.ReadDir(src)
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range entries {
		if filepath.Ext(e.Name()) != ".bas" {
			continue
		}
		data, err := os.ReadFile(filepath.Join(src, e.Name()))
		if err != nil {
			t.Fatal(err)
		}
		files["src/"+e.Name()] = string(data)
	}
	for file, data := range files {
		p := filepath.Join(dir, filepath.FromSlash(file))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(data), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	page := wbnbPageWith(t, s, wbgfxSwiftShader)
	// The IDE sets frame.src to the bare runner path; the wrapped setter appends the mode (TestWasBasGfxDevicesBrowser).
	page.MustEval(`(mode)=>{const d=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,'src');Object.defineProperty(HTMLIFrameElement.prototype,'src',{configurable:true,enumerable:d.enumerable,get(){return d.get.call(this);},set(v){const s=String(v);d.set.call(this,s==='/api/desktop/wasbas/runner'?s+'?gfx='+mode:s);}});}`, mode)
	page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/` + name + `'})`)
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/`+name+`'`)
	page.MustEval(`(sel)=>{const f=document.querySelector(sel);f.style.cssText+=';position:fixed;z-index:99999;left:0;top:40px;width:960px;height:540px;border:0;'}`, wbnbWin+` .wb-runner-frame`)
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
	wbnbWait(t, page, "the program is running", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.runState==='running'`)
	frame := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustFrame()
	kind := ""
	for deadline := time.Now().Add(15 * time.Second); kind != mode && time.Now().Before(deadline); time.Sleep(250 * time.Millisecond) {
		kind = frame.MustEval(`()=>document.querySelector('canvas.wb-canvas')?.dataset.gfx||''`).String()
	}
	if kind != mode {
		t.Fatalf("the runner draws with %q, want %q\nstate: %s", kind, mode, wbnbDump(page))
	}
	return page
}

// TestWasBasVolcanoShots takes the review screenshots of the Volcano Night demo (2D particles, Part 5) on the WebGL2
// and the Canvas2D device: the calm night, two fireworks, an eruption and the storm (twice, to catch lightning).
// Gated by AURAGO_RUN_BROWSER_SMOKE=1 and WASBAS_SHOTS_DIR:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=C:/disposable/wasbas/particles2d/shots/r1 go test ./internal/server -run TestWasBasVolcanoShots -count=1 -timeout 30m
func TestWasBasVolcanoShots(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the Volcano Night screenshot harness")
	}
	dir := os.Getenv("WASBAS_SHOTS_DIR")
	if dir == "" {
		t.Skip("set WASBAS_SHOTS_DIR to a folder for the screenshots")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	for _, mode := range []string{"webgl2", "2d"} {
		t.Run(mode, func(t *testing.T) {
			page := wbvolOpen(t, s, "volcano"+mode, mode)
			seq := wbnbState(t, page).Seq
			shot := func(n int, scene string, wait time.Duration) {
				time.Sleep(wait)
				if st := wbnbState(t, page); st.Seq != seq {
					t.Fatalf("the program ended before the %s shot: %+v\nstate: %s", scene, st, wbnbDump(page))
				}
				wbmirShot(t, page, dir, fmt.Sprintf("volcano-%s-%d-%s", mode, n, scene))
			}
			shot(1, "calm", 5*time.Second)
			// The click focuses the runner and launches a firework at the clicked spot; F launches the next preset one.
			r := page.MustElement(wbnbWin + ` .wb-runner-frame`).MustShape().Box()
			page.Mouse.MustMoveTo(r.X+r.Width*0.22, r.Y+r.Height*0.25).MustClick(proto.InputMouseButtonLeft)
			time.Sleep(300 * time.Millisecond)
			wbmirKey(page, input.KeyF)
			shot(2, "firework", 1300*time.Millisecond)
			time.Sleep(3 * time.Second)
			wbmirKey(page, input.Space)
			shot(3, "eruption", 400*time.Millisecond)
			time.Sleep(3 * time.Second)
			wbmirKey(page, input.KeyD)
			shot(4, "storm", 10*time.Second)
			shot(5, "storm2", 1500*time.Millisecond)
			if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
				t.Fatalf("script errors in the page: %s\nstate: %s", got, wbnbDump(page))
			}
		})
	}
}
```

- [ ] **Step 4: Compile check (gate closed)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -l internal/server/wasbas_volcano_browser_test.go; go test ./internal/server -run '(?i)TestWasBasVolcanoShots' -count=1 -v 2>&1 | grep -E '(SKIP|^ok|FAIL)'
```

Expected: `gofmt -l` prints nothing. Then `--- SKIP: TestWasBasVolcanoShots` and `ok  	aurago/internal/server`.

- [ ] **Step 5: Take the round-1 shots**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=C:/disposable/wasbas/particles2d/shots/r1 go test ./internal/server -run '(?i)TestWasBasVolcanoShots' -count=1 -timeout 30m -v 2>&1 | grep -E '(shot |^\s*--- |^ok|FAIL)'
```

Expected:
- 10 `shot …volcano-<mode>-<n>-<scene>.png` lines (webgl2 and 2d; calm, firework, eruption, storm, storm2);
- `--- PASS: TestWasBasVolcanoShots/webgl2` and `--- PASS: TestWasBasVolcanoShots/2d`;
- `ok`.

Failure handling:
- If the run prints `the browser did not start` (SKIP), hand the command to the coordinator; Chrome may not start from the agent shell.
- On a FAIL, debug-agent reads the `state:` dump.
- The test stops its own Chrome. Never stop other Chrome processes.

- [ ] **Step 6: Review round 1 (reader-agent)**

The reader-agent opens the ten PNGs in `C:/disposable/wasbas/particles2d/shots/r1` with the Read tool. It returns the table below in its report and writes no file.

**Scoring.**
- Each webgl2 shot is scored 1–5 on composition and depth, light and colour, particle quality, the shot's must-haves, and the HUD.
- The bar is "mindblowing": a viewer stops and stares. Every webgl2 shot needs at least 4 on every criterion, plus a "yes" to that question.
- The 2d shots need the same composition with no missing layer and at least 3 (Part 0 §14 accepts Canvas2D speed).

| Shot | Must show | Fails when |
|---|---|---|
| 1 calm | <ul><li>Moon with halo and stars; clouds with orange underlight near the crater.</li><li>The terraced silhouette with glowing ledge lines; two lava rivers with bright pulses.</li><li>Crater fire, fountain arcs and embers; a tall plume, warm at the base, fading into the sky.</li><li>An orange and a silver reflection column on the sea; steam at the river mouth.</li><li>The lantern with at least 20 fireflies; fine rain streaks.</li><li>A crisp HUD: title, count with a comma, key line.</li></ul> | <ul><li>Flat or empty areas, or banding that dominates.</li><li>A grey blob for a plume.</li><li>Rain that veils the scene; HUD text over the action.</li></ul> |
| 2 firework | <ul><li>Two round bursts in different colours, each at least 150 px across.</li><li>Streaks point outwards; trails below; a sky flash.</li><li>Not hidden by the plume.</li></ul> | <ul><li>Tiny, square or clipped bursts; no trails; dull colours.</li></ul> |
| 3 eruption | <ul><li>An orange-white fireball larger than the crater; blobs and spatter in flight.</li><li>Brighter glows; the ERUPTION chip.</li></ul> | <ul><li>Barely different from calm.</li></ul> |
| 4/5 storm | <ul><li>No stars; a darker sky; dense slanted streak sheets over the whole sky and in front of the island.</li><li>Splashes on the rock and the beach; the STORM chip; a count of about 18,000 in the steady state, read from the HUD.</li><li>Lightning in one of the two shots is a bonus.</li></ul> | <ul><li>Rain hard to see.</li></ul> |
| devices | The same composition on both devices. | A layer, a glow or the streaks missing on one device. This is a device defect: report it, and do not patch it in the demo. |

Per finding, the reviewer names the shot, the problem and the lever from the table in Step 7.

- [ ] **Step 7: Apply the round-1 fixes (maker-agent; skip when Step 6 has no findings)**

The coordinator picks levers for the reported findings only. The maker-agent applies each as an exact Old/New edit of the named text; the "Try" column gives the first new value.
- Every edit keeps the §12.5 greps empty and every file at 300 lines or fewer.
- A lever that raises particle counts needs the budget re-check of Step 8.
- A finding that no lever covers (a new layer, for example) is allowed if the file limits hold; otherwise report it.

| Finding | File: text to change | Now | Try |
|---|---|---|---|
| Plume thin or patchy | effects.bas `ParticleRate smoke, 16, 4.8, 0.2` | 16 | 22 |
| Plume too dark against the sky | effects.bas `&H1C1B24, 30, 165, &H3A3342` | end/mid | `&H2A2834, 30, 165, &H4A4252` |
| Plume leans too far | effects.bas `gust = (10 + 12 * Wave(` | 10 | 6 |
| Sky glow weak / strong | scene.bas `&H5A1C08` (BuildScene and Relight, 2 places) | | `&H7A2810` / `&H401406` |
| Crater glow | scene.bas `&HB04A14` (2 places: BuildScene and Relight) | | `&HD05A18` / `&H803410` |
| Fountain weak | effects.bas `85 + 260 * eruption, 1.5` and `290 + 170 * eruption, 270` | 85, 290 | 110, 320 |
| Fountain streaks thin | effects.bas `&H6A0C00, 11, 5, &HFF8C22` | 11→5 | 14→6 |
| Blobs not readable | effects.bas `13, 10, -1, 0.35` and `ParticleRate blobs, 5,` | 13→10, 5 | 16→12, 7 |
| Ledge spatter faint | effects.bas `ParticleRate spatter, 22,` | 22 | 30 |
| Rain veils the scene | effects.bas `ParticleFade rain, 0.5, 0.32,` | 0.5/0.32 | 0.4/0.25 |
| Rain hard to see | same | | 0.6/0.42 |
| Splashes invisible | effects.bas `&H7088B8, 3.2, 1.6` | 3.2→1.6 | 4.5→2 |
| Fireflies faint or few | effects.bas `ParticleRate flies, 16,` and `&H3A8A20, 9, 6,` | 16, 9→6 | 24, 12→8 |
| Fireflies clump in one spot | effects.bas `ParticleAttractor(LAMPX, LAMPY - 8, 170, 90)` | 90 | 50 |
| Bursts small | effects.bas `Burster(900, -1, 1.4, 0.15, 175,` and `ParticleDrag shell(c), 1.1, 0` | 175, 1.1 | 220, 0.9 |
| Bursts sparse | effects.bas `ParticleOnDeath rocket(c), shell(c), 150,` | 150 | 200 |
| Crackle faint | effects.bas `ParticleOnDeath shell(c), crackle, 2,` and `&HFFE6A0, 6, 1, -1, 0.4` | 2, 6→1 | 3, 8→1.5 |
| Sky flash weak | effects.bas `ParticleLook flashE, &H6A5A70` | | `&H8A7890` |
| Eruption weak | effects.bas `ParticleBurst boom, 320`; main.bas `shakeX = 10 *` | 320, 10 | 450, 14 |
| Storm too dark | scene.bas `&H0A0B11, storm * 0.75` | 0.75 | 0.6 |
| Storm sheets faint | effects.bas `ParticleLook farRain, &H2A3450, &H1E2640` | | `&H3A4868, &H2A3450` |
| Lightning weak | effects.bas `SetAlpha 0.3 * flash` | 0.3 | 0.45 |
| Moon small | scene.bas `Circle 330, 112, 24` | 24 | 28 |
| Stars faint | scene.bas `k = (0.6 + 0.4 * Tri(` | 0.6/0.4 | 0.75/0.25 |
| Island flat | scene.bas `&H232842` (rim) and `&H4A1A08` (ledges) | | `&H343A5E`, `&H6A260C` |
| Sea reflections weak | scene.bas `&H6A2006` and `&H40465E` | | `&H8A2A08`, `&H5A6280` |
| Clouds heavy | scene.bas `SetAlpha 0.55 + 0.4 * storm` | 0.55 | 0.4 |
| HUD too small or loud | main.bas `TextSize 26`, `TextSize 28`, `&HFFD9A0` | | 30, 32, `&HFFE6C0` |

- [ ] **Step 8: Generate gallery.zip and the goldens after fixes (skip when Step 7 changed nothing)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/examples/volcano/*.bas; grep -nE "^[^']*\^" internal/wasbas/examples/volcano/*.bas; wc -l internal/wasbas/examples/volcano/*.bas; go generate ./internal/wasbas/examples && sha256sum internal/wasbas/examples/gallery.zip && go generate ./internal/wasbas/examples && sha256sum internal/wasbas/examples/gallery.zip && go test ./internal/wasbas/examples/... -run '(?i)TestDemos/all/volcano' -update -count=1 -v 2>&1 | grep -E '(L1:|^\s*--- |^ok|FAIL)'
```

Expected:
- The greps print nothing, and every file is at most 300 lines.
- Two identical SHA-256 sums.
- `L1: <N> steps (limit <M>), 125 frames` and `--- PASS: TestDemos/all/volcano`.

Review checklist:
- The output is deterministic (equal SHA-256 sums).
- `git status --porcelain --untracked-files=all -- internal/wasbas/examples` lists only volcano files and `gallery.zip`.
- If N > 80,000,000, apply the next P5-4 Step 6 knob that is not applied yet.
- If 1.5 × N exceeds the current `max_steps`, set it again by P5-4 Step 7.

- [ ] **Step 9: Add the gallery entry to AGENTS.md**

Run `git status --short -- internal/wasbas/AGENTS.md` first; foreign hunks are expected.

Edit: `internal/wasbas/AGENTS.md`

Old:
```
- A thread is another instance of the same module with its own heap; values travel as copies.
```
New:
```
- Gallery entry 59, `volcano` (Volcano Night), is the showcase of the 2D particle system: `scene.bas` paints the parallax layers and owns the four soft lights (particle emitters) and the ledge walls, `effects.bas` owns the other 28 emitters and the wind, lantern and mouse zones, `main.bas` reads the keys and draws the HUD. Keep the walls (`ledgeXY`) on the flat tops of the island polygon (`isleXY`). No host maths and no `Rnd`: the maths greps of the particles plans (Part 0 §12.5) must print nothing for its files. The goldens record 48 prewarm steps of 0.1 s, F at frame 1 and Space at frame 95; the storm, slow motion and the mouse are not recorded. 125 frames is the least that records the crackle. Keep the logged L1 steps at or below 80 M and `max_steps` at 1.5 times them, at most `maxDemoSteps`; over that, make the rain additive, shorten the prewarm or lower `RAIN_BASE`, in this order. Shots: `internal/server/wasbas_volcano_browser_test.go`.
- A thread is another instance of the same module with its own heap; values travel as copies.
```

- **Live state.** Use the `order` and `WARMUP` read in Step 1.
- **Alternative anchor.** Use it if Step 1 printed a non-zero count for "Gallery entry 58". Old: `- Gallery entry 50, \`aiadventure\` (Text Adventure with AI Parser)`. New: the entry line above, a line break, then the same Old text.

- [ ] **Step 10: Run the package tests (only after fixes)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -count=1 2>&1 | tail -n 3
```

Expected: `ok  	aurago/internal/wasbas/examples`.

- [ ] **Step 11: Detect changes**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: the harness, AGENTS.md and any fixed volcano files plus `gallery.zip` are listed. `partial` and `truncated` are false.

- [ ] **Step 12: Commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node C:/disposable/wasbas/commit-hunks.mjs -m "test(wasbas): add the Volcano Night shot harness and review round 1 (particles P5-5)" --match "Gallery entry 59, .volcano." --partial internal/wasbas/AGENTS.md --whole internal/server/wasbas_volcano_browser_test.go internal/wasbas/examples/volcano/main.bas internal/wasbas/examples/volcano/scene.bas internal/wasbas/examples/volcano/effects.bas internal/wasbas/examples/volcano/expect.json internal/wasbas/examples/volcano/expect.out internal/wasbas/examples/volcano/expect.log internal/wasbas/examples/gallery.zip
```

Expected:
- A commit with the harness, the AGENTS.md line and any changed demo files; unchanged files add nothing.
- Exit 1: retry after 10 s, up to six times. Exit 3: fix the regex to the live entry number.
- The review table and the shot paths go in the task report. If Step 6 had no findings, report that P5-6 is skipped.

---

### Task P5-6: Review round 2 (only when round 1 had findings)

**Files:**
- Modify (final fixes only): the volcano `.bas` files and `expect.json`
- Generate: `internal/wasbas/examples/volcano/expect.out`, `internal/wasbas/examples/volcano/expect.log`, `internal/wasbas/examples/gallery.zip`
- Test:
  - the gated harness (round 2);
  - `go test ./internal/wasbas/examples/... -count=1`;
  - `npm run test:wasbas` (the end-of-P5 check of §10.1).

**Minimal tests:** the round-2 shots, the package test and one Node replay. No new test code.

- [ ] **Step 1: Decide whether this task runs**

Read the P5-5 report. If round 1 had no findings, mark P5-6 as skipped and stop here. P4-5 may start (D16).

- [ ] **Step 2: Take the round-2 shots**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=C:/disposable/wasbas/particles2d/shots/r2 go test ./internal/server -run '(?i)TestWasBasVolcanoShots' -count=1 -timeout 30m -v 2>&1 | grep -E '(shot |^\s*--- |^ok|FAIL)'
```

Expected: 10 `shot` lines, both subtests PASS, and `ok`.

- [ ] **Step 3: Review round 2 (reader-agent)**

Same rubric as P5-5 Step 6, on `C:/disposable/wasbas/particles2d/shots/r2`. The reviewer also compares each shot with its round-1 file and confirms every round-1 finding as fixed or not fixed. This is the last review round. Findings left after the Step 4 fixes go to the coordinator as open items; there is no third round.

- [ ] **Step 4: Apply the round-2 fixes (maker-agent; skip when Step 3 has no findings)**

Use the lever table of P5-5 Step 7 with the same rules: exact Old/New edits, empty greps, at most 300 lines per file, and a budget re-check.

- [ ] **Step 5: Generate gallery.zip and the goldens (skip when Step 4 changed nothing)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/examples/volcano/*.bas; grep -nE "^[^']*\^" internal/wasbas/examples/volcano/*.bas; wc -l internal/wasbas/examples/volcano/*.bas; go generate ./internal/wasbas/examples && sha256sum internal/wasbas/examples/gallery.zip && go generate ./internal/wasbas/examples && sha256sum internal/wasbas/examples/gallery.zip && go test ./internal/wasbas/examples/... -run '(?i)TestDemos/all/volcano' -update -count=1 -v 2>&1 | grep -E '(L1:|^\s*--- |^ok|FAIL)'
```

Expected:
- Empty greps; every file at most 300 lines.
- Two identical SHA-256 sums.
- `L1: <N> steps (limit <M>), 125 frames`, with N ≤ 80,000,000 and `--- PASS: TestDemos/all/volcano`.

Review checklist:
- Deterministic output (equal SHA-256 sums).
- Only volcano files and `gallery.zip` changed.
- If 1.5 × N exceeds `max_steps`, use P5-4 Step 7.

- [ ] **Step 6: Run the package tests and the Node replay**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -count=1 2>&1 | tail -n 3 && npm run test:wasbas 2>&1 | tail -n 3
```

Expected: `ok  	aurago/internal/wasbas/examples`, then `wasbas: <cases> cases, <runs> runs, <K> demos OK`, with K = the live `wantDemos`.

- [ ] **Step 7: Detect changes**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```

Expected: only the volcano files and `gallery.zip` from this task are listed. `partial` and `truncated` are false.

- [ ] **Step 8: Commit (skip when Step 4 changed nothing)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash /c/disposable/wasbas/commit-paths.sh -m "feat(wasbas): apply the Volcano Night review round 2 (particles P5-6)" -- internal/wasbas/examples/volcano/main.bas internal/wasbas/examples/volcano/scene.bas internal/wasbas/examples/volcano/effects.bas internal/wasbas/examples/volcano/expect.json internal/wasbas/examples/volcano/expect.out internal/wasbas/examples/volcano/expect.log internal/wasbas/examples/gallery.zip
```

Expected: a commit. The task report carries the round-2 table and any open findings. P4-5 may start (D16).

---

## Notes and accepted risks

- The storm, slow-motion, lightning and mouse paths run only in the gated P5-5 shots, not in the goldens or the Node replay (accepted residual risk).
