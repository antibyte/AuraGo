# WasBas P5a — Part A: benchmark suite

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the P5 measurement base in place before the first optimizer pass (Part 0 §9, P5-19, exit 4). Nothing in the compiler changes. The part delivers:
- the seven kernels `nbody`, `mandelbrot`, `spectralnorm`, `fannkuch`, `sieve`, `strings` and `sprites`, plus `hello.bas` and `suspend5.bas`, in `internal/wasbas/testdata/bench`;
- seven hand-written JS references in `scripts/wasbas/bench`;
- `compiler/bench_test.go`, which holds `gen10k`, `BenchmarkCheck10k`, `BenchmarkBuildRelease10k` and the compile-only `TestBenchPrograms`;
- `scripts/wasbas/bench.mjs`, the `npm run bench:wasbas` script and one baseline run.

**Architecture:**
- **Kernels.** Each kernel prints one line, an integer checksum.
  - The sizes are `Const` lines at the top of each `.bas` file. The JS reference uses the same constant names and values, so a resize changes both files.
  - BASIC and JS do their floating-point work in the same order (the same association and the same operands), so they print the same checksum.
  - A float result becomes an integer through `CLng(Int(x * 1e9))` in BASIC and `Math.floor(x * 1e9)` in JS. No BASIC integer overflows.
- **Shapes chosen for later passes:**
  - `sieve` is module-level code, so it needs `promote` and is the `range` pattern (c).
  - `nbody` keeps `Dim bodies(4) As Body` at module level and reads it in Subs. That is the path swarm already tests. Arrays of TYPE as parameters have no conformance case.
  - `strings` builds its text in a Function with the two-concat chain `s = s + Mid$(…) + " "`. `strbuild` matches it with or without `promote`.
  - `suspend5`'s D5 has an `If n < 0 Then Return D1(n + 1)` that never runs. It puts D1 … D5 in one recursive SCC. `inline` never inlines a recursive callee (§5.7), so the depth stays 5 after D4.
- **Go.**
  - `gen10k` writes 500 functions of 20 lines each (For / If / string work / Select Case), then 500 calls and one Print. That is 10,502 lines, the same shape as the probe's generated program.
  - The two benchmarks call `Check` and `Build(Release)` in process.
  - `TestBenchPrograms` builds the nine files in all three profiles and runs nothing.
- **`bench.mjs`.** It follows §9 to the letter:
  - it builds the dev CLI as `scripts/test-wasbas.mjs:263-265` does;
  - it builds each program per profile and creates one `new WebAssembly.Module` per build;
  - it times one warm-up, then the best of `--runs` with `performance.now()`;
  - it checks that every run stops `done` and that every checksum equals the JS one;
  - it prints the table, then the hello, suspend5, sprites (and `go`) lines;
  - it writes `--json` with the §9 schema and fills only the §9 token keys with `--fill`.
  - `--kernel` takes any of the nine program names. A "full run" means all nine.
  - `sprites` reads `SPRITES` and `FRAMES` from `sprites.bas`. Its JS reference gives the checksum only and is not timed (D12).
- **Interface for Part E.** Exactly §9: the table columns, the three lines, the JSON keys and the token keys and formats.

**Tech Stack:** Go 1.27.4 (module `aurago`, standard library only), Node ≥ 22 with ES modules (`package.json` has `"type": "module"`), Git Bash.

**Tasks and batches:**
- A1 is batch 1 and independent of B1.
- A2 is batch 2 and needs A1.
- `--passes LIST` is passed through to `wasbas-dev build`, whose flag lands in B3 (batch 3). A2's own runs never use it.

**Size estimates** (the coordinator's dry run measures them and changes both files of a kernel if needed):

| Kernel | Size | Basis |
|---|---|---|
| mandelbrot | 600×400 | 2× the probe's 400×300 |
| sieve | 2M ×5 | the probe |
| nbody | 500,000 steps | |
| spectralnorm | N=1000, 40M `A(i,j)` | |
| fannkuch | 9, ×4 | |
| strings | 20 × 5,000 words | quadratic before `strbuild`, ≤ 3 s |
| sprites | 10,000 × 150 frames | |

**Files:**
- Create `internal/wasbas/testdata/bench/nbody.bas`: five bodies in an array of `TYPE Body`.
- Create `internal/wasbas/testdata/bench/mandelbrot.bas`: escape counts in a Function with Double locals.
- Create `internal/wasbas/testdata/bench/spectralnorm.bas`: Double arrays passed to Subs, a call per matrix element.
- Create `internal/wasbas/testdata/bench/fannkuch.bas`: integer arrays, permutations and flips.
- Create `internal/wasbas/testdata/bench/sieve.bas`: module-level Eratosthenes (for `promote` and `range` pattern c).
- Create `internal/wasbas/testdata/bench/strings.bas`: an `s = s + x` loop, then InStr, Mid$ and Len work.
- Create `internal/wasbas/testdata/bench/sprites.bas`: CreateImage, N DrawSprite per frame, F Flips, a position checksum.
- Create `internal/wasbas/testdata/bench/hello.bas`: `Print "Hello, world!"` (size probe).
- Create `internal/wasbas/testdata/bench/suspend5.bas`: `Sleep 0` 20,000 times at call depth 5.
- Create `scripts/wasbas/bench/{nbody,mandelbrot,spectralnorm,fannkuch,sieve,strings,sprites}.js`: the JS references, each with `export function run()`.
- Create `internal/wasbas/compiler/bench_test.go`: `gen10k`, `BenchmarkCheck10k`, `BenchmarkBuildRelease10k`, `TestBenchPrograms`.
- Create `scripts/wasbas/bench.mjs`: the benchmark driver (A2).
- Modify `package.json`: one script line, `bench:wasbas` (A2).
- Out of the repo (A2, never committed): `C:/disposable/wasbas/p5/fill-check.md` (a `--fill` check) and `C:/disposable/wasbas/p5/bench-baseline.json` (the P5a baseline).

---

## Part 0 change requests

None.

---

### Task A1: Benchmark kernels, JS references and compile benchmarks

**Files:**
- Create: the nine `internal/wasbas/testdata/bench/*.bas` files and the seven `scripts/wasbas/bench/*.js` files listed above.
- Test: create `internal/wasbas/compiler/bench_test.go`.

**Minimal tests** (§11 A1):
- `TestBenchPrograms`;
- both benchmarks compile and run once with `-benchtime 1x`.

**No impact step:** this task only creates files and edits no existing symbol. The test helpers use the prefixes `bench` and `gen10k`, which collide with nothing in `compiler/*_test.go` (`hello`, `hasCode`, `setSlots`, `waitInFlight`, `cancelledCtx`, `busyProgram`).

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/compiler/bench_test.go`
```go
package compiler

import (
	"context"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// benchPrograms are the files of testdata/bench (P5 Part 0 §9) in Glob order: the seven
// kernels that scripts/wasbas/bench.mjs times against their JS references, the hello world
// size probe and the depth-5 suspend probe.
var benchPrograms = []string{
	"fannkuch.bas", "hello.bas", "mandelbrot.bas", "nbody.bas", "sieve.bas",
	"spectralnorm.bas", "sprites.bas", "strings.bas", "suspend5.bas",
}

// TestBenchPrograms builds every bench program in Debug, IDE-Run and Release with no error
// diagnostic. Nothing runs in Go; npm run bench:wasbas runs the programs in Node.
func TestBenchPrograms(t *testing.T) {
	paths, err := filepath.Glob(filepath.Join("..", "testdata", "bench", "*.bas"))
	if err != nil {
		t.Fatal(err)
	}
	names := make([]string, len(paths))
	for i, p := range paths {
		names[i] = filepath.Base(p)
	}
	if !slices.Equal(names, benchPrograms) {
		t.Fatalf("testdata/bench holds %v, want %v", names, benchPrograms)
	}
	for _, path := range paths {
		for _, prof := range []ir.Profile{ir.ProfileDebug, ir.ProfileIDERun, ir.ProfileRelease} {
			p, err := project.Load(path)
			if err != nil {
				t.Fatalf("%s: %v", path, err)
			}
			res := Build(context.Background(), p, prof)
			if diag.HasErrors(res.Diagnostics) || res.Wasm == nil {
				t.Errorf("%s (%v): build failed: %v", filepath.Base(path), prof, res.Diagnostics)
			}
		}
	}
}

// gen10kBody is the body of every function gen10k writes: a For loop with an If, string work
// and a Select Case. With the header line and a blank line, each function has 20 lines.
const gen10kBody = `    Dim t As Double = 0
    Dim k As Integer
    For k = 1 To a
        If k Mod 3 = 0 Then
            t = t + b * k
        Else
            t = t - Sqr(b + k)
        End If
    Next
    Dim s As String = "v" & Str(a)
    If Len(s) > 3 Then t = t + 1
    Select Case a
        Case 1: t = t * 2
        Case 2 To 5: t = t / 2
        Case Else: t = t + 0.5
    End Select
    Return t
End Function

`

// gen10k returns a deterministic program of 10,502 lines (P5 Part 0 §9): 500 functions of
// 20 lines, then 500 calls from the main program and one Print.
func gen10k() string {
	var sb strings.Builder
	for i := range 500 {
		fmt.Fprintf(&sb, "Function F%d(a As Integer, b As Double) As Double\n", i)
		sb.WriteString(gen10kBody)
	}
	sb.WriteString("Dim acc As Double = 0\n")
	for i := range 500 {
		fmt.Fprintf(&sb, "acc = acc + F%d(%d, 0.%d)\n", i, i%7+1, i%10)
	}
	sb.WriteString("Print acc\n")
	return sb.String()
}

// BenchmarkCheck10k measures Check (parse and sema) of the gen10k program in process.
func BenchmarkCheck10k(b *testing.B) {
	src := gen10k()
	b.ResetTimer()
	for range b.N {
		res := Check(context.Background(), project.Single("gen10k.bas", src))
		if diag.HasErrors(res.Diagnostics) {
			b.Fatalf("Check of gen10k.bas: %v", res.Diagnostics)
		}
	}
}

// BenchmarkBuildRelease10k measures the Release build of the gen10k program in process.
func BenchmarkBuildRelease10k(b *testing.B) {
	src := gen10k()
	b.ResetTimer()
	for range b.N {
		res := Build(context.Background(), project.Single("gen10k.bas", src), ir.ProfileRelease)
		if res.Wasm == nil {
			b.Fatalf("Release build of gen10k.bas gave no wasm: %v", res.Diagnostics)
		}
	}
}
```

- [ ] **Step 2: Run the test and see it fail**

```bash
go test ./internal/wasbas/compiler -run '(?i)(TestBenchPrograms)' -count=1
```
Expected: FAIL, with `bench_test.go:NN: testdata/bench holds [], want [fannkuch.bas hello.bas mandelbrot.bas nbody.bas sieve.bas spectralnorm.bas sprites.bas strings.bas suspend5.bas]`.

- [ ] **Step 3: Create the nine bench programs**

File: `internal/wasbas/testdata/bench/nbody.bas`
```basic
' nbody: five bodies in an array of TYPE Body, advanced STEPS times; prints Int(energy * 1e9)
Const STEPS = 500000
Const NBODIES = 5
Const PI = 3.141592653589793
Const SOLAR_MASS = 4 * PI * PI
Const DAYS_PER_YEAR = 365.24

Type Body
    x As Double
    y As Double
    z As Double
    vx As Double
    vy As Double
    vz As Double
    mass As Double
End Type

Dim bodies(NBODIES - 1) As Body

Sub SetBody(idx As Integer, x As Double, y As Double, z As Double, vx As Double, vy As Double, vz As Double, mass As Double)
    bodies(idx).x = x
    bodies(idx).y = y
    bodies(idx).z = z
    bodies(idx).vx = vx
    bodies(idx).vy = vy
    bodies(idx).vz = vz
    bodies(idx).mass = mass
End Sub

Sub OffsetMomentum()
    Dim px As Double = 0
    Dim py As Double = 0
    Dim pz As Double = 0
    Dim i As Integer
    For i = 0 To NBODIES - 1
        px = px + bodies(i).vx * bodies(i).mass
        py = py + bodies(i).vy * bodies(i).mass
        pz = pz + bodies(i).vz * bodies(i).mass
    Next
    bodies(0).vx = -px / SOLAR_MASS
    bodies(0).vy = -py / SOLAR_MASS
    bodies(0).vz = -pz / SOLAR_MASS
End Sub

Sub Advance(dt As Double)
    Dim i As Integer
    Dim j As Integer
    Dim dx As Double
    Dim dy As Double
    Dim dz As Double
    Dim d2 As Double
    Dim mag As Double
    For i = 0 To NBODIES - 1
        For j = i + 1 To NBODIES - 1
            dx = bodies(i).x - bodies(j).x
            dy = bodies(i).y - bodies(j).y
            dz = bodies(i).z - bodies(j).z
            d2 = dx * dx + dy * dy + dz * dz
            mag = dt / (d2 * Sqr(d2))
            bodies(i).vx = bodies(i).vx - dx * bodies(j).mass * mag
            bodies(i).vy = bodies(i).vy - dy * bodies(j).mass * mag
            bodies(i).vz = bodies(i).vz - dz * bodies(j).mass * mag
            bodies(j).vx = bodies(j).vx + dx * bodies(i).mass * mag
            bodies(j).vy = bodies(j).vy + dy * bodies(i).mass * mag
            bodies(j).vz = bodies(j).vz + dz * bodies(i).mass * mag
        Next
    Next
    For i = 0 To NBODIES - 1
        bodies(i).x = bodies(i).x + dt * bodies(i).vx
        bodies(i).y = bodies(i).y + dt * bodies(i).vy
        bodies(i).z = bodies(i).z + dt * bodies(i).vz
    Next
End Sub

Function Energy() As Double
    Dim e As Double = 0
    Dim i As Integer
    Dim j As Integer
    Dim dx As Double
    Dim dy As Double
    Dim dz As Double
    For i = 0 To NBODIES - 1
        e = e + 0.5 * bodies(i).mass * (bodies(i).vx * bodies(i).vx + bodies(i).vy * bodies(i).vy + bodies(i).vz * bodies(i).vz)
        For j = i + 1 To NBODIES - 1
            dx = bodies(i).x - bodies(j).x
            dy = bodies(i).y - bodies(j).y
            dz = bodies(i).z - bodies(j).z
            e = e - bodies(i).mass * bodies(j).mass / Sqr(dx * dx + dy * dy + dz * dz)
        Next
    Next
    Return e
End Function

SetBody 0, 0, 0, 0, 0, 0, 0, SOLAR_MASS
SetBody 1, 4.84143144246472090e+00, -1.16032004402742839e+00, -1.03622044471123109e-01, 1.66007664274403694e-03 * DAYS_PER_YEAR, 7.69901118419740425e-03 * DAYS_PER_YEAR, -6.90460016972063023e-05 * DAYS_PER_YEAR, 9.54791938424326609e-04 * SOLAR_MASS
SetBody 2, 8.34336671824457987e+00, 4.12479856412430479e+00, -4.03523417114321381e-01, -2.76742510726862411e-03 * DAYS_PER_YEAR, 4.99852801234917238e-03 * DAYS_PER_YEAR, 2.30417297573763929e-05 * DAYS_PER_YEAR, 2.85885980666130812e-04 * SOLAR_MASS
SetBody 3, 1.28943695621391310e+01, -1.51111514016986312e+01, -2.23307578892655734e-01, 2.96460137564761618e-03 * DAYS_PER_YEAR, 2.37847173959480950e-03 * DAYS_PER_YEAR, -2.96589568540237556e-05 * DAYS_PER_YEAR, 4.36624404335156298e-05 * SOLAR_MASS
SetBody 4, 1.53796971148509165e+01, -2.59193146099879641e+01, 1.79258772950371181e-01, 2.68067772490389322e-03 * DAYS_PER_YEAR, 1.62824170038242295e-03 * DAYS_PER_YEAR, -9.51592254519715870e-05 * DAYS_PER_YEAR, 5.15138902046611451e-05 * SOLAR_MASS
OffsetMomentum
Dim n As Integer
For n = 1 To STEPS
    Advance 0.01
Next
Print CLng(Int(Energy() * 1e9))
```

File: `internal/wasbas/testdata/bench/mandelbrot.bas`
```basic
' mandelbrot: escape counts over a GRID_W x GRID_H grid in a Function with Double locals; prints the total
Const GRID_W = 600
Const GRID_H = 400
Const MAX_ITER = 500

Function Escape(cx As Double, cy As Double, maxIter As Integer) As Integer
    Dim zx As Double = 0
    Dim zy As Double = 0
    Dim zx2 As Double = 0
    Dim zy2 As Double = 0
    Dim n As Integer = 0
    Do While n < maxIter AndAlso zx2 + zy2 <= 4
        zy = 2 * zx * zy + cy
        zx = zx2 - zy2 + cx
        zx2 = zx * zx
        zy2 = zy * zy
        n += 1
    Loop
    Return n
End Function

Dim total As Integer = 0
Dim y As Integer
Dim x As Integer
For y = 0 To GRID_H - 1
    For x = 0 To GRID_W - 1
        total += Escape(-2.0 + x * 3.0 / GRID_W, -1.2 + y * 2.4 / GRID_H, MAX_ITER)
    Next
Next
Print total
```

File: `internal/wasbas/testdata/bench/spectralnorm.bas`
```basic
' spectralnorm: spectral norm of the N x N matrix A(i, j) = 1 / ((i + j) * (i + j + 1) / 2 + i + 1); prints Int(norm * 1e9)
Const N = 1000

Function EvalA(i As Integer, j As Integer) As Double
    Return 1.0 / ((i + j) * (i + j + 1) \ 2 + i + 1)
End Function

Sub MultiplyAv(src() As Double, dst() As Double)
    Dim i As Integer
    Dim j As Integer
    Dim acc As Double
    For i = 0 To N - 1
        acc = 0
        For j = 0 To N - 1
            acc += EvalA(i, j) * src(j)
        Next
        dst(i) = acc
    Next
End Sub

Sub MultiplyAtv(src() As Double, dst() As Double)
    Dim i As Integer
    Dim j As Integer
    Dim acc As Double
    For i = 0 To N - 1
        acc = 0
        For j = 0 To N - 1
            acc += EvalA(j, i) * src(j)
        Next
        dst(i) = acc
    Next
End Sub

Sub MultiplyAtAv(src() As Double, dst() As Double, tmp() As Double)
    MultiplyAv src, tmp
    MultiplyAtv tmp, dst
End Sub

Dim uVec(N - 1) As Double
Dim vVec(N - 1) As Double
Dim tVec(N - 1) As Double
Dim k As Integer
For k = 0 To N - 1
    uVec(k) = 1
Next
For k = 1 To 10
    MultiplyAtAv uVec, vVec, tVec
    MultiplyAtAv vVec, uVec, tVec
Next
Dim vBv As Double = 0
Dim vv As Double = 0
For k = 0 To N - 1
    vBv += uVec(k) * vVec(k)
    vv += vVec(k) * vVec(k)
Next
Print CLng(Int(Sqr(vBv / vv) * 1e9))
```

File: `internal/wasbas/testdata/bench/fannkuch.bas`
```basic
' fannkuch: fannkuch-redux of FANN_N, REPS times; prints the sum of checksum * 100 + maxflips
Const FANN_N = 9
Const REPS = 4

Function Fannkuch(n As Integer) As Integer
    Dim perm(n - 1) As Integer
    Dim perm1(n - 1) As Integer
    Dim count(n - 1) As Integer
    Dim maxFlips As Integer = 0
    Dim checksum As Integer = 0
    Dim permCount As Integer = 0
    Dim r As Integer = n
    Dim done As Boolean = False
    Dim i As Integer
    Dim k As Integer
    Dim t As Integer
    Dim flips As Integer
    Dim perm0 As Integer
    For i = 0 To n - 1
        perm1(i) = i
    Next
    Do While Not done
        Do While r <> 1
            count(r - 1) = r
            r -= 1
        Loop
        For i = 0 To n - 1
            perm(i) = perm1(i)
        Next
        flips = 0
        k = perm(0)
        Do While k <> 0
            For i = 0 To (k - 1) \ 2
                t = perm(i)
                perm(i) = perm(k - i)
                perm(k - i) = t
            Next
            flips += 1
            k = perm(0)
        Loop
        If flips > maxFlips Then maxFlips = flips
        If permCount Mod 2 = 0 Then
            checksum += flips
        Else
            checksum -= flips
        End If
        Do
            If r = n Then
                done = True
                Exit Do
            End If
            perm0 = perm1(0)
            For i = 0 To r - 1
                perm1(i) = perm1(i + 1)
            Next
            perm1(r) = perm0
            count(r) = count(r) - 1
            If count(r) > 0 Then Exit Do
            r += 1
        Loop
        permCount += 1
    Loop
    Return checksum * 100 + maxFlips
End Function

Dim total As Integer = 0
Dim rep As Integer
For rep = 1 To REPS
    total += Fannkuch(FANN_N)
Next
Print total
```

File: `internal/wasbas/testdata/bench/sieve.bas`
```basic
' sieve: Eratosthenes up to N, REPS times, as module-level code on purpose (promote); prints the prime count
Const N = 2000000
Const REPS = 5
Dim flags(N) As Integer
Dim count As Integer = 0
Dim rep As Integer
Dim i As Integer
Dim j As Integer
For rep = 1 To REPS
    count = 0
    For i = 2 To N
        flags(i) = 1
    Next
    For i = 2 To N
        If flags(i) = 1 Then
            count += 1
            For j = i + i To N Step i
                flags(j) = 0
            Next
        End If
    Next
Next
Print count
```

File: `internal/wasbas/testdata/bench/strings.bas`
```basic
' strings: s = s + x in a loop builds a text of words, then InStr, Mid$ and Len scan it; prints a checksum
Const REPS = 20
Const WORDS = 5000
Const ALPHA = "abcdefghijklmnopqrstuvwxyz"

Function Build(n As Integer, seed As Integer) As String
    Dim s As String = ""
    Dim i As Integer
    For i = 1 To n
        s = s + Mid$(ALPHA, 1 + ((i * 7 + seed) Mod 23), 1 + ((i + seed) Mod 4)) + " "
    Next
    Return s
End Function

Function Score(s As String) As Long
    Dim spaces As Integer = 0
    Dim hits As Integer = 0
    Dim codes As Long = 0
    Dim p As Integer = InStr(s, " ")
    Do While p > 0
        spaces += 1
        p = InStr(p + 1, s, " ")
    Loop
    p = InStr(s, "de")
    Do While p > 0
        hits += 1
        p = InStr(p + 1, s, "de")
    Loop
    Dim k As Integer
    For k = 1 To Len(s) Step 7
        codes += Asc(Mid$(s, k, 1))
    Next
    Return Len(s) + spaces * 3 + hits * 5 + codes
End Function

Dim total As Long = 0
Dim r As Integer
For r = 1 To REPS
    total += Score(Build(WORDS, r))
Next
Print total
```

File: `internal/wasbas/testdata/bench/sprites.bas`
```basic
' sprites: SPRITES sprites per frame for FRAMES frames with DrawSprite and Flip; prints a position checksum
Const SPRITES = 10000
Const FRAMES = 150
Const SW = 640
Const SH = 360

Screen SW, SH
Dim px(SPRITES - 1) As Integer
Dim py(SPRITES - 1) As Integer
Dim vx(SPRITES - 1) As Integer
Dim vy(SPRITES - 1) As Integer
Dim img As Integer = CreateImage(8, 8)
Dim i As Integer
Dim f As Integer
Dim x As Integer
Dim y As Integer
Dim total As Long = 0
For y = 0 To 7
    For x = 0 To 7
        If (x + y) Mod 3 <> 0 Then SetPixel img, x, y, RGB(255, 200, 80)
    Next
Next
For i = 0 To SPRITES - 1
    px(i) = (i * 37) Mod SW
    py(i) = (i * 91) Mod SH
    vx(i) = 1 + (i Mod 5)
    vy(i) = 1 + ((i \ 5) Mod 4)
    If i Mod 2 = 1 Then vx(i) = -vx(i)
Next
For f = 1 To FRAMES
    Cls RGB(4, 6, 18)
    For i = 0 To SPRITES - 1
        x = px(i) + vx(i)
        If x < 0 Or x >= SW Then
            vx(i) = -vx(i)
            x = px(i) + vx(i)
        End If
        y = py(i) + vy(i)
        If y < 0 Or y >= SH Then
            vy(i) = -vy(i)
            y = py(i) + vy(i)
        End If
        px(i) = x
        py(i) = y
        DrawSprite img, x, y
    Next
    Flip
Next
For i = 0 To SPRITES - 1
    total = total + px(i) * 3 + py(i) * 7
Next
Print total
```

File: `internal/wasbas/testdata/bench/hello.bas`
```basic
Print "Hello, world!"
```

File: `internal/wasbas/testdata/bench/suspend5.bas`
```basic
' suspend5: Sleep 0 at call depth 5 (main, D1 ... D5), 20,000 times; prints 20000
' The n < 0 branch never runs: it puts D1 ... D5 on one call cycle, so inlining keeps the depth.
Function D1(n As Integer) As Integer
    Return D2(n)
End Function

Function D2(n As Integer) As Integer
    Return D3(n)
End Function

Function D3(n As Integer) As Integer
    Return D4(n)
End Function

Function D4(n As Integer) As Integer
    Return D5(n)
End Function

Function D5(n As Integer) As Integer
    If n < 0 Then Return D1(n + 1)
    Dim k As Integer
    Dim count As Integer = 0
    For k = 1 To 20000
        Sleep 0
        count += 1
    Next
    Return count + n
End Function

Print D1(0)
```

- [ ] **Step 4: Create the seven JS references**

File: `scripts/wasbas/bench/nbody.js`
```javascript
// JS reference of internal/wasbas/testdata/bench/nbody.bas for scripts/wasbas/bench.mjs (P5 Part 0
// section 9). Same constants and the same floating-point operation order, so both print the same checksum.
const STEPS = 500000;
const NBODIES = 5;
const PI = 3.141592653589793;
const SOLAR_MASS = 4 * PI * PI;
const DAYS_PER_YEAR = 365.24;

function body(x, y, z, vx, vy, vz, mass) {
  return { x, y, z, vx, vy, vz, mass };
}

function offsetMomentum(bodies) {
  let px = 0;
  let py = 0;
  let pz = 0;
  for (let i = 0; i < NBODIES; i++) {
    const b = bodies[i];
    px += b.vx * b.mass;
    py += b.vy * b.mass;
    pz += b.vz * b.mass;
  }
  bodies[0].vx = -px / SOLAR_MASS;
  bodies[0].vy = -py / SOLAR_MASS;
  bodies[0].vz = -pz / SOLAR_MASS;
}

function advance(bodies, dt) {
  for (let i = 0; i < NBODIES; i++) {
    const bi = bodies[i];
    for (let j = i + 1; j < NBODIES; j++) {
      const bj = bodies[j];
      const dx = bi.x - bj.x;
      const dy = bi.y - bj.y;
      const dz = bi.z - bj.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const mag = dt / (d2 * Math.sqrt(d2));
      bi.vx -= dx * bj.mass * mag;
      bi.vy -= dy * bj.mass * mag;
      bi.vz -= dz * bj.mass * mag;
      bj.vx += dx * bi.mass * mag;
      bj.vy += dy * bi.mass * mag;
      bj.vz += dz * bi.mass * mag;
    }
  }
  for (let i = 0; i < NBODIES; i++) {
    const b = bodies[i];
    b.x += dt * b.vx;
    b.y += dt * b.vy;
    b.z += dt * b.vz;
  }
}

function energy(bodies) {
  let e = 0;
  for (let i = 0; i < NBODIES; i++) {
    const bi = bodies[i];
    e += 0.5 * bi.mass * (bi.vx * bi.vx + bi.vy * bi.vy + bi.vz * bi.vz);
    for (let j = i + 1; j < NBODIES; j++) {
      const bj = bodies[j];
      const dx = bi.x - bj.x;
      const dy = bi.y - bj.y;
      const dz = bi.z - bj.z;
      e -= (bi.mass * bj.mass) / Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
  }
  return e;
}

export function run() {
  const bodies = [
    body(0, 0, 0, 0, 0, 0, SOLAR_MASS),
    body(4.84143144246472090e+00, -1.16032004402742839e+00, -1.03622044471123109e-01, 1.66007664274403694e-03 * DAYS_PER_YEAR, 7.69901118419740425e-03 * DAYS_PER_YEAR, -6.90460016972063023e-05 * DAYS_PER_YEAR, 9.54791938424326609e-04 * SOLAR_MASS),
    body(8.34336671824457987e+00, 4.12479856412430479e+00, -4.03523417114321381e-01, -2.76742510726862411e-03 * DAYS_PER_YEAR, 4.99852801234917238e-03 * DAYS_PER_YEAR, 2.30417297573763929e-05 * DAYS_PER_YEAR, 2.85885980666130812e-04 * SOLAR_MASS),
    body(1.28943695621391310e+01, -1.51111514016986312e+01, -2.23307578892655734e-01, 2.96460137564761618e-03 * DAYS_PER_YEAR, 2.37847173959480950e-03 * DAYS_PER_YEAR, -2.96589568540237556e-05 * DAYS_PER_YEAR, 4.36624404335156298e-05 * SOLAR_MASS),
    body(1.53796971148509165e+01, -2.59193146099879641e+01, 1.79258772950371181e-01, 2.68067772490389322e-03 * DAYS_PER_YEAR, 1.62824170038242295e-03 * DAYS_PER_YEAR, -9.51592254519715870e-05 * DAYS_PER_YEAR, 5.15138902046611451e-05 * SOLAR_MASS),
  ];
  offsetMomentum(bodies);
  for (let n = 1; n <= STEPS; n++) advance(bodies, 0.01);
  return Math.floor(energy(bodies) * 1e9);
}
```

File: `scripts/wasbas/bench/mandelbrot.js`
```javascript
// JS reference of internal/wasbas/testdata/bench/mandelbrot.bas for scripts/wasbas/bench.mjs (P5 Part 0
// section 9). Same grid and the same operation order, so both print the same total.
const GRID_W = 600;
const GRID_H = 400;
const MAX_ITER = 500;

function escapeCount(cx, cy, maxIter) {
  let zx = 0;
  let zy = 0;
  let zx2 = 0;
  let zy2 = 0;
  let n = 0;
  while (n < maxIter && zx2 + zy2 <= 4) {
    zy = 2 * zx * zy + cy;
    zx = zx2 - zy2 + cx;
    zx2 = zx * zx;
    zy2 = zy * zy;
    n++;
  }
  return n;
}

export function run() {
  let total = 0;
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      total += escapeCount(-2.0 + (x * 3.0) / GRID_W, -1.2 + (y * 2.4) / GRID_H, MAX_ITER);
    }
  }
  return total;
}
```

File: `scripts/wasbas/bench/spectralnorm.js`
```javascript
// JS reference of internal/wasbas/testdata/bench/spectralnorm.bas for scripts/wasbas/bench.mjs (P5 Part 0
// section 9). Same N and the same summation order, so both print the same checksum.
const N = 1000;

function evalA(i, j) {
  return 1 / (((i + j) * (i + j + 1)) / 2 + i + 1);
}

function multiplyAv(src, dst) {
  for (let i = 0; i < N; i++) {
    let acc = 0;
    for (let j = 0; j < N; j++) acc += evalA(i, j) * src[j];
    dst[i] = acc;
  }
}

function multiplyAtv(src, dst) {
  for (let i = 0; i < N; i++) {
    let acc = 0;
    for (let j = 0; j < N; j++) acc += evalA(j, i) * src[j];
    dst[i] = acc;
  }
}

function multiplyAtAv(src, dst, tmp) {
  multiplyAv(src, tmp);
  multiplyAtv(tmp, dst);
}

export function run() {
  const u = new Float64Array(N).fill(1);
  const v = new Float64Array(N);
  const t = new Float64Array(N);
  for (let k = 1; k <= 10; k++) {
    multiplyAtAv(u, v, t);
    multiplyAtAv(v, u, t);
  }
  let vBv = 0;
  let vv = 0;
  for (let k = 0; k < N; k++) {
    vBv += u[k] * v[k];
    vv += v[k] * v[k];
  }
  return Math.floor(Math.sqrt(vBv / vv) * 1e9);
}
```

File: `scripts/wasbas/bench/fannkuch.js`
```javascript
// JS reference of internal/wasbas/testdata/bench/fannkuch.bas for scripts/wasbas/bench.mjs (P5 Part 0
// section 9): fannkuch-redux, REPS times; the sum of checksum * 100 + maxflips.
const FANN_N = 9;
const REPS = 4;

function fannkuch(n) {
  const perm = new Int32Array(n);
  const perm1 = new Int32Array(n);
  const count = new Int32Array(n);
  let maxFlips = 0;
  let checksum = 0;
  let permCount = 0;
  let r = n;
  for (let i = 0; i < n; i++) perm1[i] = i;
  for (;;) {
    while (r !== 1) {
      count[r - 1] = r;
      r--;
    }
    perm.set(perm1);
    let flips = 0;
    for (let k = perm[0]; k !== 0; k = perm[0]) {
      for (let i = 0, j = k; i < j; i++, j--) {
        const t = perm[i];
        perm[i] = perm[j];
        perm[j] = t;
      }
      flips++;
    }
    if (flips > maxFlips) maxFlips = flips;
    checksum += permCount % 2 === 0 ? flips : -flips;
    for (;;) {
      if (r === n) return checksum * 100 + maxFlips;
      const perm0 = perm1[0];
      for (let i = 0; i < r; i++) perm1[i] = perm1[i + 1];
      perm1[r] = perm0;
      count[r]--;
      if (count[r] > 0) break;
      r++;
    }
    permCount++;
  }
}

export function run() {
  let total = 0;
  for (let rep = 1; rep <= REPS; rep++) total += fannkuch(FANN_N);
  return total;
}
```

File: `scripts/wasbas/bench/sieve.js`
```javascript
// JS reference of internal/wasbas/testdata/bench/sieve.bas for scripts/wasbas/bench.mjs (P5 Part 0
// section 9): Eratosthenes up to N, REPS times, over 32-bit flags like the BASIC Integer array.
const N = 2000000;
const REPS = 5;

export function run() {
  const flags = new Int32Array(N + 1);
  let count = 0;
  for (let rep = 1; rep <= REPS; rep++) {
    count = 0;
    for (let i = 2; i <= N; i++) flags[i] = 1;
    for (let i = 2; i <= N; i++) {
      if (flags[i] === 1) {
        count++;
        for (let j = i + i; j <= N; j += i) flags[j] = 0;
      }
    }
  }
  return count;
}
```

File: `scripts/wasbas/bench/strings.js`
```javascript
// JS reference of internal/wasbas/testdata/bench/strings.bas for scripts/wasbas/bench.mjs (P5 Part 0
// section 9). BASIC positions count from 1, JS indexes from 0; the text and the checksum are the same.
const REPS = 20;
const WORDS = 5000;
const ALPHA = 'abcdefghijklmnopqrstuvwxyz';

function build(n, seed) {
  let s = '';
  for (let i = 1; i <= n; i++) {
    const start = (i * 7 + seed) % 23;
    const len = 1 + ((i + seed) % 4);
    s = s + ALPHA.slice(start, start + len) + ' ';
  }
  return s;
}

function score(s) {
  let spaces = 0;
  let hits = 0;
  let codes = 0;
  for (let p = s.indexOf(' '); p >= 0; p = s.indexOf(' ', p + 1)) spaces++;
  for (let p = s.indexOf('de'); p >= 0; p = s.indexOf('de', p + 1)) hits++;
  for (let k = 0; k < s.length; k += 7) codes += s.charCodeAt(k);
  return s.length + spaces * 3 + hits * 5 + codes;
}

export function run() {
  let total = 0;
  for (let r = 1; r <= REPS; r++) total += score(build(WORDS, r));
  return total;
}
```

File: `scripts/wasbas/bench/sprites.js`
```javascript
// JS reference of internal/wasbas/testdata/bench/sprites.bas for scripts/wasbas/bench.mjs (P5 Part 0
// section 9): the same motion without drawing. bench.mjs uses it for the checksum only (no JS timing).
const SPRITES = 10000;
const FRAMES = 150;
const SW = 640;
const SH = 360;

export function run() {
  const px = new Int32Array(SPRITES);
  const py = new Int32Array(SPRITES);
  const vx = new Int32Array(SPRITES);
  const vy = new Int32Array(SPRITES);
  for (let i = 0; i < SPRITES; i++) {
    px[i] = (i * 37) % SW;
    py[i] = (i * 91) % SH;
    vx[i] = 1 + (i % 5);
    vy[i] = 1 + (Math.trunc(i / 5) % 4);
    if (i % 2 === 1) vx[i] = -vx[i];
  }
  for (let f = 1; f <= FRAMES; f++) {
    for (let i = 0; i < SPRITES; i++) {
      let x = px[i] + vx[i];
      if (x < 0 || x >= SW) {
        vx[i] = -vx[i];
        x = px[i] + vx[i];
      }
      let y = py[i] + vy[i];
      if (y < 0 || y >= SH) {
        vy[i] = -vy[i];
        y = py[i] + vy[i];
      }
      px[i] = x;
      py[i] = y;
    }
  }
  let total = 0;
  for (let i = 0; i < SPRITES; i++) total += px[i] * 3 + py[i] * 7;
  return total;
}
```

- [ ] **Step 5: Run the test and the benchmarks once, then gofmt and vet**

```bash
go test ./internal/wasbas/compiler -run '(?i)(TestBenchPrograms)' -bench '^(BenchmarkCheck10k|BenchmarkBuildRelease10k)$' -benchtime 1x -count=1
```
Expected:
- one line `BenchmarkCheck10k-<n>  1  <ns> ns/op`;
- one line `BenchmarkBuildRelease10k-<n>  1  <ns> ns/op`;
- then `PASS` and `ok  aurago/internal/wasbas/compiler`.

```bash
go test ./internal/wasbas/compiler/ -count=1
```
Expected: `ok  aurago/internal/wasbas/compiler`. `TestBuildStopsAtDeadline` is wall-clock sensitive. If only it fails, rerun it alone before you treat it as a failure.

```bash
gofmt -l internal/wasbas/compiler
go vet ./internal/wasbas/compiler
```
Expected: both print nothing.

- [ ] **Step 6: Check that the JS references load and run**

This is a sanity check, not a test. A2 compares the checksums with the wasm runs.

```bash
node --input-type=module -e 'import { pathToFileURL } from "node:url"; for (const k of ["nbody", "mandelbrot", "spectralnorm", "fannkuch", "sieve", "strings", "sprites"]) { const m = await import(pathToFileURL("scripts/wasbas/bench/" + k + ".js").href); console.log(k, String(m.run())); }'
```
Expected: seven lines of the form `<kernel> <integer>`:
- `sieve 148933` (the primes up to 2,000,000);
- `fannkuch 3451720`, which is 4 × (8629 × 100 + 30) from the published fannkuch-redux(9) values;
- `spectralnorm` a 10-digit number that starts with `127422`;
- `nbody` a negative 9-digit number near `-169000000`;
- `mandelbrot`, `strings` and `sprites` positive integers.

If fannkuch differs from 3451720, write the value in the report. The value that counts is the one BASIC and JS share, which A2 checks.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): benchmark kernels, JS references and compile benchmarks" -- internal/wasbas/compiler/bench_test.go internal/wasbas/testdata/bench/nbody.bas internal/wasbas/testdata/bench/mandelbrot.bas internal/wasbas/testdata/bench/spectralnorm.bas internal/wasbas/testdata/bench/fannkuch.bas internal/wasbas/testdata/bench/sieve.bas internal/wasbas/testdata/bench/strings.bas internal/wasbas/testdata/bench/sprites.bas internal/wasbas/testdata/bench/hello.bas internal/wasbas/testdata/bench/suspend5.bas scripts/wasbas/bench/nbody.js scripts/wasbas/bench/mandelbrot.js scripts/wasbas/bench/spectralnorm.js scripts/wasbas/bench/fannkuch.js scripts/wasbas/bench/sieve.js scripts/wasbas/bench/strings.js scripts/wasbas/bench/sprites.js
```
Expected:
- detect-changes lists only new files. PARTIAL is expected because other sessions leave dirty files; note it in the report.
- The helper prints the new commit on `main`.

### Task A2: `bench.mjs`, `npm run bench:wasbas` and the baseline run

**Files:**
- Create: `scripts/wasbas/bench.mjs`.
- Modify: `package.json` (one script line).
- Out of the repo: `C:/disposable/wasbas/p5/fill-check.md` and `C:/disposable/wasbas/p5/bench-baseline.json`.

**Minimal tests** (§11 A2): none in Go.
- `npm run bench:wasbas -- --runs 1` matches every checksum against JS and exits 0.
- Two usage calls check exit 2.
- The baseline run also checks `--fill` on a scratch file outside the repo.

**No impact step:** `package.json` is configuration, not a Go or JS symbol, and `bench.mjs` is new.

- [ ] **Step 1: Add the npm script**

Edit: `package.json`
Old:
```json
    "test:wasbas": "node scripts/test-wasbas.mjs",
```
New:
```json
    "test:wasbas": "node scripts/test-wasbas.mjs",
    "bench:wasbas": "node scripts/wasbas/bench.mjs",
```

- [ ] **Step 2: Run it and see it fail**

```bash
npm run bench:wasbas -- --runs 1
```
Expected: FAIL. Node reports `Error: Cannot find module '…/scripts/wasbas/bench.mjs'` (`MODULE_NOT_FOUND`), and npm exits 1.

- [ ] **Step 3: Create `bench.mjs`**

File: `scripts/wasbas/bench.mjs`
```javascript
// WasBas benchmark suite (P5 Part 0 section 9). Measured, not gated: no time or ratio fails it.
// It builds the programs of internal/wasbas/testdata/bench with wasbas-dev in the Release, IDE-Run and
// Debug profiles, runs them in this Node process through node-host.mjs (one warm-up, then the best of
// --runs), checks every printed checksum against the JS reference in scripts/wasbas/bench and prints a
// table. Run from the repo root: npm run bench:wasbas -- [options]
//   --kernel NAME[,NAME...]  only these programs (nbody, mandelbrot, spectralnorm, fannkuch, sieve,
//                            strings, sprites, hello, suspend5)
//   --runs N                 timed runs after the warm-up (default 5)
//   --passes LIST            passed to wasbas-dev build (the flag exists from P5a task B3 on)
//   --json FILE              write the numbers as JSON
//   --go                     also run the Go compile benchmarks
//   --fill FILE              replace every [[MEASURED:<key>]] token in FILE (needs a full run and --go)
// Exit codes: 0 ok, 1 build, run or checksum failure, 2 usage.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT, runModule } from './node-host.mjs';

const USAGE = 'usage: node scripts/wasbas/bench.mjs [--kernel NAME[,NAME…]] [--runs N] [--passes LIST] [--json FILE] [--go] [--fill FILE]';
// KERNELS are the rows of the table, in table order. PROGRAMS are the names --kernel accepts.
const KERNELS = ['nbody', 'mandelbrot', 'spectralnorm', 'fannkuch', 'sieve', 'strings'];
const PROGRAMS = [...KERNELS, 'sprites', 'hello', 'suspend5'];
const PROFILES = ['release', 'ide', 'debug'];
const RUN_OPTS = { fuel: 1000000, maxYields: 1000000 };
const BENCH_DIR = path.join('internal', 'wasbas', 'testdata', 'bench');
const JS_DIR = path.join(REPO_ROOT, 'scripts', 'wasbas', 'bench');
const HELLO_TEXT = 'Hello, world!';
const SUSPENDS = 20000;
const GO_ARGS = ['test', './internal/wasbas/compiler', '-run', '^$', '-bench', '^(BenchmarkCheck10k|BenchmarkBuildRelease10k)$', '-benchtime', '5x', '-count', '1'];
const KERNEL_KEYS = ['js_ms', 'release_ms', 'ide_ms', 'release_ratio', 'debug_ratio', 'ide_overhead', 'release_bytes'];
// FILL_KEYS are the [[MEASURED:<key>]] keys of Part 0 section 9.
const FILL_KEYS = new Set([
  ...KERNELS.flatMap((k) => KERNEL_KEYS.map((f) => `${k}.${f}`)),
  'hello.release_bytes',
  'hello.ide_bytes',
  'sprites.release_ms_per_frame',
  'sprites.ide_ms_per_frame',
  'suspend5.ide_us',
  'suspend5.release_us',
  'go.check10k_ms',
  'go.build10k_release_ms',
  'env.node',
  'env.cpu',
  'env.commit',
  'env.date',
]);

class Usage extends Error {}
class Failure extends Error {}

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const fixed = (x, digits) => (finite(x) ? x.toFixed(digits) : '-');
const ratio = (x) => (finite(x) ? `${x.toFixed(2)}x` : '-');
const round3 = (x) => (finite(x) ? Math.round(x * 1000) / 1000 : null);

// percent formats a fraction as a signed whole percent: 0.18 -> "+18%", -0.03 -> "-3%".
function percent(x) {
  if (!finite(x)) return '-';
  const p = Math.round(x * 100) || 0;
  return `${p >= 0 ? '+' : ''}${p}%`;
}

// grouped formats a whole number with ',' as the thousands separator.
function grouped(n) {
  return finite(n) ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '-';
}

function parseArgs(argv) {
  const o = { programs: PROGRAMS.slice(), runs: 5, passes: '', json: '', go: false, fill: '', help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eq = arg.startsWith('--') ? arg.indexOf('=') : -1;
    const flag = eq > 0 ? arg.slice(0, eq) : arg;
    const value = () => {
      if (eq > 0) return arg.slice(eq + 1);
      if (i + 1 >= argv.length) throw new Usage(`${flag} needs a value`);
      i++;
      return argv[i];
    };
    switch (flag) {
      case '-h':
      case '--help':
        o.help = true;
        break;
      case '--kernel': {
        const names = value().split(',').map((s) => s.trim()).filter((s) => s !== '');
        const unknown = names.filter((n) => !PROGRAMS.includes(n));
        if (names.length === 0 || unknown.length > 0) {
          throw new Usage(`--kernel: unknown kernel ${JSON.stringify(unknown.join(','))} (valid: ${PROGRAMS.join(', ')})`);
        }
        o.programs = PROGRAMS.filter((n) => names.includes(n));
        break;
      }
      case '--runs': {
        const text = value();
        if (!/^\d+$/.test(text) || Number(text) < 1) throw new Usage(`--runs: want a whole number of at least 1, got ${JSON.stringify(text)}`);
        o.runs = Number(text);
        break;
      }
      case '--passes':
        o.passes = value().trim();
        break;
      case '--json':
        o.json = value();
        break;
      case '--fill':
        o.fill = value();
        break;
      case '--go':
        if (eq > 0) throw new Usage('--go takes no value');
        o.go = true;
        break;
      default:
        throw new Usage(`unknown argument ${JSON.stringify(arg)}`);
    }
  }
  if (o.fill && (o.programs.length !== PROGRAMS.length || !o.go)) throw new Usage('--fill needs a full run (no --kernel subset) and --go');
  if (o.fill && !existsSync(o.fill)) throw new Usage(`--fill: ${o.fill} does not exist`);
  return o;
}

function tool(cmd, args, options) {
  const r = spawnSync(cmd, args, { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 << 20, ...options });
  if (r.error) throw new Failure(`${cmd}: ${r.error.message}`);
  return r;
}

// buildCli builds the dev CLI like scripts/test-wasbas.mjs does.
function buildCli(tmp) {
  const exe = path.join(tmp, process.platform === 'win32' ? 'wasbas-dev.exe' : 'wasbas-dev');
  const r = tool('go', ['build', '-o', exe, './cmd/wasbas-dev'], { stdio: 'inherit' });
  if (r.status !== 0) throw new Failure('go build ./cmd/wasbas-dev failed');
  return exe;
}

// build compiles one program for one profile and returns the compiled module and the wasm size.
function build(ctx, name, profile) {
  const out = path.join(ctx.tmp, `${name}.${profile}.wasm`);
  const args = ['build', '--profile', profile, '-o', out];
  if (ctx.passes) args.push('--passes', ctx.passes);
  args.push(path.join(BENCH_DIR, `${name}.bas`));
  const r = tool(ctx.exe, args);
  if (r.status !== 0) throw new Failure(`${name} (${profile}): wasbas-dev build exited ${r.status}:\n${(r.stderr || '').trim()}`);
  const bytes = readFileSync(out);
  return { module: new WebAssembly.Module(bytes), bytes: bytes.length };
}

async function reference(name) {
  let mod;
  try {
    mod = await import(pathToFileURL(path.join(JS_DIR, `${name}.js`)).href);
  } catch (err) {
    throw new Failure(`${name}: cannot load the JS reference: ${err && err.message ? err.message : String(err)}`);
  }
  if (typeof mod.run !== 'function') throw new Failure(`${name}: the JS reference exports no run()`);
  return mod;
}

// timed calls fn once to warm up and then runs more times. Every result must pass check, which returns
// '' or what is wrong. It returns the best time of the timed calls in ms and the last result.
async function timed(label, runs, fn, check) {
  let best = Infinity;
  let last;
  for (let i = 0; i <= runs; i++) {
    const t0 = performance.now();
    let v = fn();
    if (v instanceof Promise) v = await v;
    const ms = performance.now() - t0;
    const problem = check(v);
    if (problem) throw new Failure(`${label}: ${problem}`);
    if (i > 0) best = Math.min(best, ms);
    last = v;
  }
  return { ms: best, last };
}

// expectRun checks a runModule result: stop done, the printed line equal to want, and the frame count.
function expectRun(want, frames) {
  return (r) => {
    if (r.stop !== 'done') {
      const e = r.error ? ` (runtime error ${r.error.number})` : '';
      return `stopped with ${r.stop}${e}${r.detail ? ': ' + r.detail : ''}`;
    }
    const got = r.stdout.trim();
    if (got !== want) return `printed ${JSON.stringify(got)}, the JS reference gives ${JSON.stringify(want)}`;
    if (frames !== undefined && r.frames !== frames) return `ran ${r.frames} frames, want ${frames}`;
    return '';
  };
}

async function measureKernel(ctx, name) {
  const mods = {};
  for (const profile of PROFILES) mods[profile] = build(ctx, name, profile);
  const ref = await reference(name);
  let want = null;
  const js = await timed(`${name} (js)`, ctx.runs, () => ref.run(), (v) => {
    const text = String(v);
    if (want === null) want = text;
    return text === want ? '' : `the JS reference gave ${want}, then ${text}`;
  });
  const row = { checksum: want, js_ms: js.ms };
  for (const profile of PROFILES) {
    const w = await timed(`${name} (${profile})`, ctx.runs, () => runModule(mods[profile].module, RUN_OPTS), expectRun(want));
    row[`${profile}_ms`] = w.ms;
  }
  for (const profile of PROFILES) row[`${profile}_bytes`] = mods[profile].bytes;
  return row;
}

// constValue reads "Const NAME = <digits>" from a program text.
function constValue(src, name) {
  const m = new RegExp(`^Const ${name} = (\\d+)`, 'm').exec(src);
  if (!m) throw new Failure(`sprites.bas has no line "Const ${name} = <number>"`);
  return Number(m[1]);
}

async function measureSprites(ctx) {
  const src = readFileSync(path.join(REPO_ROOT, BENCH_DIR, 'sprites.bas'), 'utf8');
  const sprites = constValue(src, 'SPRITES');
  const frames = constValue(src, 'FRAMES');
  const mods = {};
  for (const profile of PROFILES) mods[profile] = build(ctx, 'sprites', profile);
  const want = String((await reference('sprites')).run());
  const out = { sprites, frames };
  const opts = { ...RUN_OPTS, maxFrames: frames + 1 };
  for (const profile of PROFILES) {
    const w = await timed(`sprites (${profile})`, ctx.runs, () => runModule(mods[profile].module, opts), expectRun(want, frames));
    out[`${profile}_ms_per_frame`] = w.ms / frames;
  }
  return out;
}

async function measureHello(ctx) {
  const out = {};
  for (const profile of PROFILES) {
    const b = build(ctx, 'hello', profile);
    await timed(`hello (${profile})`, 0, () => runModule(b.module, RUN_OPTS), expectRun(HELLO_TEXT));
    out[`${profile}_bytes`] = b.bytes;
  }
  return out;
}

// measureSuspend times suspend5 and divides by the yields of the run: microseconds per suspend+resume.
async function measureSuspend(ctx) {
  const out = { yields: 0, ide_us: NaN, release_us: NaN };
  for (const profile of ['release', 'ide']) {
    const label = `suspend5 (${profile})`;
    const b = build(ctx, 'suspend5', profile);
    const w = await timed(label, ctx.runs, () => runModule(b.module, RUN_OPTS), expectRun(String(SUSPENDS)));
    if (w.last.yields < SUSPENDS) throw new Failure(`${label}: ${w.last.yields} yields, want at least ${SUSPENDS}`);
    if (profile === 'release') out.yields = w.last.yields;
    out[`${profile}_us`] = (w.ms * 1000) / w.last.yields;
  }
  return out;
}

function goBench() {
  const r = tool('go', GO_ARGS);
  if (r.status !== 0) throw new Failure(`go test -bench exited ${r.status}:\n${r.stdout}${r.stderr}`);
  const ms = (name) => {
    const m = new RegExp(`^${name}(?:-\\d+)?\\s+\\d+\\s+([\\d.]+) ns/op`, 'm').exec(r.stdout);
    return m ? Number(m[1]) / 1e6 : NaN;
  };
  const out = { check10k_ms: ms('BenchmarkCheck10k'), build10k_release_ms: ms('BenchmarkBuildRelease10k') };
  if (!finite(out.check10k_ms) || !finite(out.build10k_release_ms)) throw new Failure(`go benchmarks: no ns/op in the output:\n${r.stdout}`);
  return out;
}

function environment() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const git = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' });
  const cpus = os.cpus();
  return {
    iso: now.toISOString(),
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    commit: git.status === 0 ? git.stdout.trim() : '',
    node: process.version,
    v8: process.versions.v8,
    cpu: cpus.length > 0 ? cpus[0].model.trim() : '',
  };
}

function report(res) {
  const names = KERNELS.filter((k) => res.kernels[k]);
  if (names.length > 0) {
    const rows = [['kernel', 'js ms', 'release ms', 'rel/js', 'ide ms', 'ide/rel', 'debug ms', 'dbg/rel', 'release B']];
    for (const k of names) {
      const r = res.kernels[k];
      rows.push([k, fixed(r.js_ms, 1), fixed(r.release_ms, 1), ratio(r.release_ms / r.js_ms), fixed(r.ide_ms, 1), percent(r.ide_ms / r.release_ms - 1), fixed(r.debug_ms, 1), ratio(r.debug_ms / r.release_ms), grouped(r.release_bytes)]);
    }
    const widths = rows[0].map((_, c) => Math.max(...rows.map((row) => row[c].length)));
    for (const row of rows) console.log(row.map((cell, c) => (c === 0 ? cell.padEnd(widths[c]) : cell.padStart(widths[c]))).join('  '));
  }
  const h = res.hello;
  if (h) console.log(`hello: release ${grouped(h.release_bytes)} B, ide ${grouped(h.ide_bytes)} B, debug ${grouped(h.debug_bytes)} B`);
  const u = res.suspend5;
  if (u) console.log(`suspend5: ide ${fixed(u.ide_us, 1)} us, release ${fixed(u.release_us, 1)} us per suspend+resume`);
  const s = res.sprites;
  if (s) console.log(`sprites: release ${fixed(s.release_ms_per_frame, 2)} ms, ide ${fixed(s.ide_ms_per_frame, 2)} ms, debug ${fixed(s.debug_ms_per_frame, 2)} ms per frame (${s.sprites} sprites, ${s.frames} frames)`);
  const g = res.go;
  if (g) console.log(`go: check10k ${fixed(g.check10k_ms, 1)} ms, build10k release ${fixed(g.build10k_release_ms, 1)} ms`);
}

function jsonDoc(opts, res, env) {
  const doc = { version: 1, date: env.iso, commit: env.commit, node: env.node, v8: env.v8, cpu: env.cpu, passes: opts.passes, runs: opts.runs, kernels: {} };
  for (const k of KERNELS) {
    const r = res.kernels[k];
    if (!r) continue;
    doc.kernels[k] = {
      checksum: r.checksum,
      js_ms: round3(r.js_ms),
      release_ms: round3(r.release_ms),
      ide_ms: round3(r.ide_ms),
      debug_ms: round3(r.debug_ms),
      release_bytes: r.release_bytes,
      ide_bytes: r.ide_bytes,
      debug_bytes: r.debug_bytes,
    };
  }
  const s = res.sprites;
  if (s) {
    doc.sprites = {
      sprites: s.sprites,
      frames: s.frames,
      release_ms_per_frame: round3(s.release_ms_per_frame),
      ide_ms_per_frame: round3(s.ide_ms_per_frame),
      debug_ms_per_frame: round3(s.debug_ms_per_frame),
    };
  }
  if (res.hello) doc.hello = { release_bytes: res.hello.release_bytes, ide_bytes: res.hello.ide_bytes, debug_bytes: res.hello.debug_bytes };
  const u = res.suspend5;
  if (u) doc.suspend5 = { yields: u.yields, ide_us: round3(u.ide_us), release_us: round3(u.release_us) };
  if (res.go) doc.go = { check10k_ms: round3(res.go.check10k_ms), build10k_release_ms: round3(res.go.build10k_release_ms) };
  return doc;
}

// fillValues maps every FILL_KEYS key that has a measured value to its text (Part 0 section 9 formats).
function fillValues(res, env) {
  const v = new Map();
  const put = (key, text) => {
    if (text !== '-' && text !== '') v.set(key, text);
  };
  for (const k of KERNELS) {
    const r = res.kernels[k];
    if (!r) continue;
    put(`${k}.js_ms`, fixed(r.js_ms, 1));
    put(`${k}.release_ms`, fixed(r.release_ms, 1));
    put(`${k}.ide_ms`, fixed(r.ide_ms, 1));
    put(`${k}.release_ratio`, ratio(r.release_ms / r.js_ms));
    put(`${k}.debug_ratio`, ratio(r.debug_ms / r.release_ms));
    put(`${k}.ide_overhead`, percent(r.ide_ms / r.release_ms - 1));
    put(`${k}.release_bytes`, grouped(r.release_bytes));
  }
  if (res.hello) {
    put('hello.release_bytes', grouped(res.hello.release_bytes));
    put('hello.ide_bytes', grouped(res.hello.ide_bytes));
  }
  if (res.sprites) {
    put('sprites.release_ms_per_frame', fixed(res.sprites.release_ms_per_frame, 2));
    put('sprites.ide_ms_per_frame', fixed(res.sprites.ide_ms_per_frame, 2));
  }
  if (res.suspend5) {
    put('suspend5.ide_us', fixed(res.suspend5.ide_us, 1));
    put('suspend5.release_us', fixed(res.suspend5.release_us, 1));
  }
  if (res.go) {
    put('go.check10k_ms', fixed(res.go.check10k_ms, 1));
    put('go.build10k_release_ms', fixed(res.go.build10k_release_ms, 1));
  }
  put('env.node', env.node);
  put('env.cpu', env.cpu);
  put('env.commit', env.commit);
  put('env.date', env.date);
  return v;
}

// fillFile replaces every token in file, or nothing when a key is unknown or has no value.
function fillFile(file, values) {
  const text = readFileSync(file, 'utf8');
  const unknown = new Set();
  const missing = new Set();
  let count = 0;
  for (const m of text.matchAll(/\[\[MEASURED:([^\]]*)\]\]/g)) {
    count++;
    if (!FILL_KEYS.has(m[1])) unknown.add(m[1]);
    else if (!values.has(m[1])) missing.add(m[1]);
  }
  const problems = [...[...unknown].map((k) => `unknown key ${k}`), ...[...missing].map((k) => `no value for ${k}`)];
  if (problems.length === 0 && count > 0) {
    writeFileSync(file, text.replace(/\[\[MEASURED:([^\]]*)\]\]/g, (_, key) => values.get(key)));
  }
  return { count, problems };
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    if (!(err instanceof Usage)) throw err;
    console.error(`bench: ${err.message}`);
    console.error(USAGE);
    process.exit(2);
  }
  if (opts.help) {
    console.log(USAGE);
    return;
  }
  console.log(`wasbas bench: node ${process.version} (V8 ${process.versions.v8}), runs ${opts.runs}, passes ${opts.passes || '(profile defaults)'}`);
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'wasbas-bench-'));
  const failures = [];
  const note = (err) => failures.push(err instanceof Failure ? err.message : err && err.stack ? err.stack : String(err));
  const res = { kernels: {}, sprites: null, hello: null, suspend5: null, go: null };
  try {
    const ctx = { exe: buildCli(tmp), tmp, passes: opts.passes, runs: opts.runs };
    for (const name of opts.programs) {
      console.error(`bench: ${name}`);
      try {
        if (name === 'sprites') res.sprites = await measureSprites(ctx);
        else if (name === 'hello') res.hello = await measureHello(ctx);
        else if (name === 'suspend5') res.suspend5 = await measureSuspend(ctx);
        else res.kernels[name] = await measureKernel(ctx, name);
      } catch (err) {
        note(err);
      }
    }
    if (opts.go) {
      console.error('bench: go benchmarks');
      try {
        res.go = goBench();
      } catch (err) {
        note(err);
      }
    }
  } catch (err) {
    note(err);
  }
  report(res);
  if (failures.length > 0) {
    for (const f of failures) console.error(`FAIL ${f}`);
    console.error(`bench: ${failures.length} failure(s); build output kept in ${tmp}`);
    process.exit(1);
  }
  rmSync(tmp, { recursive: true, force: true });
  const env = environment();
  if (opts.json) {
    const file = path.resolve(opts.json);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(jsonDoc(opts, res, env), null, 2) + '\n');
    console.log(`bench: wrote ${file}`);
  }
  if (opts.fill) {
    const file = path.resolve(opts.fill);
    const r = fillFile(file, fillValues(res, env));
    if (r.problems.length > 0) {
      for (const p of r.problems) console.error(`FAIL --fill: ${p}`);
      console.error(`bench: ${file} is unchanged`);
      process.exit(1);
    }
    console.log(`bench: filled ${r.count} token(s) in ${file}`);
  }
  console.log('wasbas bench: OK');
}

await main();
```

- [ ] **Step 4: Check the usage errors**

```bash
node scripts/wasbas/bench.mjs --kernel bogus; echo "exit $?"
```
Expected: `bench: --kernel: unknown kernel "bogus" (valid: nbody, mandelbrot, spectralnorm, fannkuch, sieve, strings, sprites, hello, suspend5)`, then the usage line, then `exit 2`.

```bash
node scripts/wasbas/bench.mjs --fill documentation/wasbas.md; echo "exit $?"
```
Expected: `bench: --fill needs a full run (no --kernel subset) and --go`, then the usage line, then `exit 2`. `git status --short documentation/wasbas.md` still shows the file as unmodified by this step.

- [ ] **Step 5: Run the suite once per profile**

```bash
npm run bench:wasbas -- --runs 1
```
Expected: exit 0. Progress lines (`bench: nbody` …) go to stderr. Stdout holds:
- the header `wasbas bench: node v… (V8 …), runs 1, passes (profile defaults)`;
- the table header `kernel  js ms  release ms  rel/js  ide ms  ide/rel  debug ms  dbg/rel  release B`;
- six rows, `nbody` through `strings`;
- the lines `hello: …`, `suspend5: … us per suspend+resume`, `sprites: … per frame (10000 sprites, 150 frames)`;
- `wasbas bench: OK`.

There is no `FAIL` line, which means every run stopped `done` and every checksum equals the JS reference.

- [ ] **Step 6: Generate the baseline numbers and check `--fill`**

This is a scratch file outside the repo. It is never committed.

File: `C:/disposable/wasbas/p5/fill-check.md`
```markdown
# bench.mjs fill check (P5a task A2, out of the repo)

| Kernel | js ms | release ms | ide ms | rel/js | dbg/rel | ide overhead | release B |
|---|---|---|---|---|---|---|---|
| nbody | [[MEASURED:nbody.js_ms]] | [[MEASURED:nbody.release_ms]] | [[MEASURED:nbody.ide_ms]] | [[MEASURED:nbody.release_ratio]] | [[MEASURED:nbody.debug_ratio]] | [[MEASURED:nbody.ide_overhead]] | [[MEASURED:nbody.release_bytes]] |
| mandelbrot | [[MEASURED:mandelbrot.js_ms]] | [[MEASURED:mandelbrot.release_ms]] | [[MEASURED:mandelbrot.ide_ms]] | [[MEASURED:mandelbrot.release_ratio]] | [[MEASURED:mandelbrot.debug_ratio]] | [[MEASURED:mandelbrot.ide_overhead]] | [[MEASURED:mandelbrot.release_bytes]] |
| spectralnorm | [[MEASURED:spectralnorm.js_ms]] | [[MEASURED:spectralnorm.release_ms]] | [[MEASURED:spectralnorm.ide_ms]] | [[MEASURED:spectralnorm.release_ratio]] | [[MEASURED:spectralnorm.debug_ratio]] | [[MEASURED:spectralnorm.ide_overhead]] | [[MEASURED:spectralnorm.release_bytes]] |
| fannkuch | [[MEASURED:fannkuch.js_ms]] | [[MEASURED:fannkuch.release_ms]] | [[MEASURED:fannkuch.ide_ms]] | [[MEASURED:fannkuch.release_ratio]] | [[MEASURED:fannkuch.debug_ratio]] | [[MEASURED:fannkuch.ide_overhead]] | [[MEASURED:fannkuch.release_bytes]] |
| sieve | [[MEASURED:sieve.js_ms]] | [[MEASURED:sieve.release_ms]] | [[MEASURED:sieve.ide_ms]] | [[MEASURED:sieve.release_ratio]] | [[MEASURED:sieve.debug_ratio]] | [[MEASURED:sieve.ide_overhead]] | [[MEASURED:sieve.release_bytes]] |
| strings | [[MEASURED:strings.js_ms]] | [[MEASURED:strings.release_ms]] | [[MEASURED:strings.ide_ms]] | [[MEASURED:strings.release_ratio]] | [[MEASURED:strings.debug_ratio]] | [[MEASURED:strings.ide_overhead]] | [[MEASURED:strings.release_bytes]] |

Hello world: release [[MEASURED:hello.release_bytes]] B, IDE-Run [[MEASURED:hello.ide_bytes]] B.
Sprites: release [[MEASURED:sprites.release_ms_per_frame]] ms, IDE-Run [[MEASURED:sprites.ide_ms_per_frame]] ms per frame.
Suspend + resume at depth 5: IDE-Run [[MEASURED:suspend5.ide_us]] us, release [[MEASURED:suspend5.release_us]] us.
Compile time: check [[MEASURED:go.check10k_ms]] ms, Release build [[MEASURED:go.build10k_release_ms]] ms.
Node [[MEASURED:env.node]], [[MEASURED:env.cpu]], [[MEASURED:env.date]], commit [[MEASURED:env.commit]].
```

```bash
node scripts/wasbas/bench.mjs --go --json C:/disposable/wasbas/p5/bench-baseline.json --fill C:/disposable/wasbas/p5/fill-check.md
```
Expected: exit 0. The run builds the CLI, runs all nine programs best-of-5 and runs the Go benchmarks; this takes a few minutes. Close other heavy work first. Output: the table, the hello, suspend5, sprites and `go:` lines, then:
- `bench: wrote C:\disposable\wasbas\p5\bench-baseline.json`;
- `bench: filled 54 token(s) in C:\disposable\wasbas\p5\fill-check.md`;
- `wasbas bench: OK`.

```bash
grep -c "\[\[MEASURED:" C:/disposable/wasbas/p5/fill-check.md
```
Expected: `0`.

Review checklist (put it in the report; nothing here is a gate):
- [ ] `bench-baseline.json` has `version` 1, six `kernels`, `sprites`, `hello`, `suspend5` and `go`. Every `checksum` is a non-empty integer text.
- [ ] Sizes against Part 0 §9:
  - `release_ms` is in 50–300 for nbody, mandelbrot, spectralnorm, fannkuch and sieve;
  - `strings.release_ms` ≤ 3000;
  - `js_ms` ≥ 5 for all six;
  - `sprites.release_ms_per_frame × frames` is in 50–300.

  If a value is outside its range, report the numbers. The coordinator then changes that kernel's `Const` in both the `.bas` and the `.js` (A1 files); this task does not.
- [ ] Report `hello.release_bytes` against the 4 KB target (exit target f), and the `go` values against targets g (Check ≤ 150 ms, Release build ≤ 1.5 s). Report them only, do not fail on them.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): bench.mjs and npm run bench:wasbas" -- package.json scripts/wasbas/bench.mjs
```
Expected:
- detect-changes shows the new script and the `package.json` line. PARTIAL is expected because other sessions leave dirty files; note it.
- The helper prints the new commit on `main`.
- `C:/disposable/…` files are never committed.

## Self-review

- **Part 0 coverage:**
  - §9 kernels: all nine files exist with the required features.
    - sieve is module-level.
    - nbody uses an array of `TYPE Body`.
    - strings has `s = s + x` plus Len, Mid$ and InStr.
    - sprites uses `CreateImage`, N × `DrawSprite` per frame, F × `Flip` and a position checksum.
    - hello prints `Print "Hello, world!"`.
    - suspend5 runs main → D1…D5 with `For k = 1 To 20000` / `Sleep 0` and prints 20000.
  - Each program prints exactly one integer line.
  - The JS references are seven ES modules with `export function run()`.
  - The Go side has `gen10k`, `BenchmarkCheck10k`, `BenchmarkBuildRelease10k` (`b.Fatal` without wasm) and `TestBenchPrograms` (three profiles, no execution).
  - `bench.mjs` covers the usage text, the CLI build as in test-wasbas, `build --profile P -o <tmp>/<k>.<P>.wasm [--passes LIST] <bas>`, one `new WebAssembly.Module` per build, `runModule` with fuel 1e6 and maxYields 1e6, one warm-up plus best of `--runs` (default 5), sprites with `maxFrames F + 1` and ms / F, the done and checksum checks with exit 1, the table columns and order, the three lines, the `--go` command and ns/op parsing, the JSON schema and key order, `--fill` (needs a full run and `--go`; unknown or missing keys exit 1 and leave the file unchanged; all 54 keys and formats), and exit codes 0, 1 and 2.
  - `package.json` gets the exact script line.
  - §11 A1 and A2 tests are exactly as listed, plus two cheap usage calls and the `--fill` check that the baseline step uses.
  - §3 ownership is respected; §12 commit procedure is followed.
- **Placeholders:** none. Every file is complete. The expected checksums in A1 Step 6 are the known ones (sieve 148933; fannkuch 3451720 from the published 8629 / 30), and the others are described by shape only.
- **Type consistency** with the real code at 2aae3648b:
  - `Check(ctx, *project.Project) *CheckResult`;
  - `Build(ctx, *project.Project, ir.Profile) *BuildResult` with `.Wasm` and `.Diagnostics`;
  - `project.Single(path, text)` and `project.Load(path)`;
  - `diag.HasErrors`;
  - `ir.ProfileDebug`, `ProfileIDERun`, `ProfileRelease`;
  - node-host's `REPO_ROOT` and `runModule(input, opts)` with the result fields `stop`, `stdout`, `error.number`, `detail`, `yields` and `frames`;
  - `maxFrames` throws `frame_limit` only on Flip number F+1 (`gfx2d.js:111`);
  - `wb.sleep` always suspends (`core.js:486`).
  - BASIC idioms checked against the handbook and the corpus: Integer is 32 bits and Long 64; `\` and `Mod` precedence; `Mid$` is an alias; `InStr(start, s, find)`; `Int` keeps the type; `Case x: stmt`; forward calls; variable array bounds; arrays passed by reference.
  - No identifier is shadowed, and none clashes with a builtin or a prelude name (`Width` was avoided; `FANN_N` and `spaces` avoid case-insensitive clashes with `n` and `WORDS`).
- **Goldens and commits:**
  - No `.l0.ir`, `.l1.ir` or L2 golden is touched, and no handbook input is touched.
  - A1's commit names all 17 paths; A2's names `package.json` and `scripts/wasbas/bench.mjs`.
  - The out-of-repo files are not in any commit line, and `fill-check.md` is the last File block of A2.
- **Risks for the dry run:**
  - Kernel sizes are estimates and may need a resize of both files of a kernel. The coordinator fixes them.
  - `--passes` fails until B3 adds the CLI flag; no A2 step uses it.
