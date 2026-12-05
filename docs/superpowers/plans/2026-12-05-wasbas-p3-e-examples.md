# WasBas P3 — Part E: Examples

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the four P3 gallery demos (Part 0 §9.1: `catcher` 11, `breaker` 12, `cave` 13, `swarm` 14) as endless frame-loop programs. Each one runs headless to `frame_limit` with scripted key events. Its command log is compared with a reviewed `expect.log` golden in the Go interpreter (L1, and L2 IDE-Run with chaos seed 1) and in Node for the Debug, IDE-Run and Release builds.
**Architecture:**
- `examples_test.go` gains:
  - `expect.json` fields `frames` and `key_events`;
  - the `expect.log` golden, written by `-update` and compared after a canonical JSON round trip;
  - the stop `frame_limit` for demos with frames;
  - the 14-id gallery.
- Part 0 §13 ships demos 11 and 14 (E2) before 12 and 13 (E3). A `pendingDemos` set bridges that gap, so the gallery checks stay green between the two tasks; E3 empties it.
- The Node demo stage in `scripts/test-wasbas.mjs` passes `keyEvents`, `maxFrames` and `recordCommands` to `runModule` and compares `{frames, counts, last}` with `expect.log`.
- The server count pin follows `examples.IDs()`.

**Tech Stack:**
- Go standard library (`encoding/json`, `bytes`) and the WasBas packages `compiler`, `interp`, `host`, `ir`, `project`;
- the Node 22 harness `scripts/wasbas/node-host.mjs` (as extended by Part C);
- `wasbas-dev build`.

**Files:**
- `internal/wasbas/examples/examples_test.go` (modify): frames, key events, `expect.log`, `frame_limit`, 14 ids, `pendingDemos`
- `scripts/test-wasbas.mjs` (modify, `runDemos` and two new helpers only; Part C owns `BUDGET_FILES`)
- `internal/server/wasbas_handlers_test.go` (modify, `TestWasBasExamplesListIsLocalized` only): the count pin of 10
- `internal/wasbas/examples/{catcher,breaker,cave,swarm}/main.bas`, `meta.json`, `expect.json`: written by hand
- `internal/wasbas/examples/{catcher,breaker,cave,swarm}/expect.out`, `expect.log`: generated with `-update`, then reviewed
---

**Task order and batches.**
- E1 is in batch 4. It needs A4 (interpreter options, result and log) and C1–C4 (`runModule` with `maxFrames`, `keyEvents`, `recordCommands`, and the result fields `frames` and `commands`).
- E2 and E3 are in batch 5, E2 first, because each one edits `pendingDemos`.

**What E1 relies on (Part 0 §4.6, §4.7, §7.9).**
- Go:
  - `interp.Options.KeyEvents []host.KeyEvent`, plus the existing `MaxFrames`;
  - `interp.Result.Frames int` and `interp.Result.Log host.CommandLog`;
  - `host.KeyEvent{Frame, Key, Hold}`, `host.Command{Name, Args}` and `host.CommandLog{Counts, Last}` with the JSON tags of §4.6;
  - `interp.StopFrameLimit` (already in `interp/interp.go:21`).
- Node: `runModule(bytes, {keyEvents, maxFrames, recordCommands, ...})`, stop `'frame_limit'`, and the result fields `frames` and `commands: {counts, last}`.

**Rules for every demo task.**
- **Goldens.** They come from the L1 interpreter run (`-update`, scoped to the task's demos so the P2 goldens are not rewritten). Each one is then reviewed against the task's checklist.
- **When to stop.** Stop and report BLOCKED with the test output if a demo:
  - stops with anything other than `frame_limit`;
  - uses more than 30,000,000 L1 steps;
  - gets a compile warning or error;
  - fails a checklist item.
- **What not to change.** Do not raise `stepBudget`, do not change `frames` or `key_events`, do not edit a golden by hand, and do not change a program to make a check pass.
- **Byte for byte.** Write the sources exactly as given. `main.bas` and `expect.json` are ASCII; `meta.json` contains German umlauts as UTF-8 characters.
- **Design rules** (Part 0 §9.2, all four demos follow them):
  - `Screen` is the first statement;
  - an endless `Do … Flip … Loop`;
  - `If KeyHit(KEY_ESCAPE) Then End`;
  - no `Rnd`/`Randomize`, but an own 32-bit LCG (`seed = seed * 1103515245 + 12345`, which wraps). The three games seed it from `Millisecs()` at the first press;
  - no assets: sprites come from `CreateImage`/`SetPixel` or primitives, sounds from `Sound`.
- **No host math.** The demos use no `Sin`, `Cos`, `Tan`, `Atn`, `Exp`, `Log` and no `^`. These go through the `wb.math_*` host imports, which are not bit-identical between Go and V8, so a logged argument could differ in Node. See change request 2.
- **Key names** in `key_events` are written in upper case, exactly as in the key table (`SPACE`, `RIGHT`, `EQUALS`, …). See change request 3.
- **Frame counting** (§7.5, §7.8): with `frames: N` a run executes frame bodies 0…N and calls `Flip` N+1 times. The last call stops the run and is still logged. So `wb_gfx.flip` and every once-per-frame call count N+1. A key event `{frame F, hold H}` is down in frame bodies F…F+H−1, and its hit counter is set in body F. `Millisecs()` in body k is `floor(k*1000/60)`, which is 166 in body 10, so all three games seed with 166.

**Headless budget** (estimates; the checklists hold the limits):

| demo | frames | key events | per-frame work | L1 steps |
|---|---|---|---|---|
| catcher | 360 | SPACE@10, RIGHT@170 ×40, LEFT@300 ×70 | ≤ 6 sprites, 2 images, 2–5 texts | ≈ 1 M |
| swarm | 20 | EQUALS@3, MINUS@8, MINUS@13 | 4,500–5,500 sprites | ≈ 11–12 M |
| breaker | 480 | SPACE@10, SPACE@220, LEFT@300 ×20, RIGHT@440 ×60 | 1 wall image, 3 sprites, ≤ 24 sparks | ≈ 2–4 M (the wall is 44,800 `SetPixel`) |
| cave | 600 | SPACE@10, then 15 holds of 20 frames (SPACE and UP alternately) | 40 triangles, 2 sprites, 2 `FixedStep` | ≈ 1–3 M |

### Task E1: frame-loop demos in the gallery tests, the Node demo stage and the count pins

**Files:**
- Modify: `internal/wasbas/examples/examples_test.go`
- Modify: `scripts/test-wasbas.mjs` (`runDemos` plus the helpers `sameJSON` and `logDiff`)
- Modify: `internal/server/wasbas_handlers_test.go` (`TestWasBasExamplesListIsLocalized`)
- Test: `go test ./internal/wasbas/examples/ -count=1`, `go test ./internal/server -run 'TestWasBasExamplesListIsLocalized' -count=1`, `npm run test:wasbas`

This task adds no new test (Part 0 §11: "E1 harness changes — covered by E2/E3 goldens"). Its runs prove that the 10 P2 demos still pass through the changed harness.

- [ ] **Step 1: Check that Parts A and C have landed**

```bash
grep -rhE '^\s+KeyEvents +\[\]host\.KeyEvent' internal/wasbas/interp/ | wc -l
grep -rhE '^\s+Log +host\.CommandLog' internal/wasbas/interp/ | wc -l
grep -rhE '^\s+Frames +int' internal/wasbas/interp/ | wc -l
grep -rhE '^type (KeyEvent|Command|CommandLog) struct' internal/wasbas/host/ | sort
grep -c "maxFrames" scripts/wasbas/node-host.mjs; grep -c "keyEvents" scripts/wasbas/node-host.mjs; grep -c "recordCommands" scripts/wasbas/node-host.mjs; grep -c "frame_limit" scripts/wasbas/node-host.mjs
```
Expected:
- lines 1–3: at least `1` each;
- line 4: `type Command struct {`, `type CommandLog struct {` and `type KeyEvent struct {`;
- line 5: four numbers, each at least `1`.

If any is `0` or missing, A4 or C1 has not landed. Stop and report BLOCKED with the output.

- [ ] **Step 2: Impact analysis for the edited functions**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkDemo" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "writeGoldens" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkRun" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "readInput" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestDemos" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestDemoMeta" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestExamplesAPI" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "runDemos" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestWasBasExamplesListIsLocalized" --direction upstream --repo .
```
Expected:
- **Callers.** `checkDemo` is called by `TestDemos`. `writeGoldens`, `checkRun` and `readInput` are called by `checkDemo`. The three `Test…` functions are test entry points without callers. `runDemos` is called only by `runAll` in `scripts/test-wasbas.mjs`. Where the tool lists several symbols with the same name, use the one in the file named here.
- **Risk.** LOW, or UNKNOWN (the index lacks most WasBas symbols). Confirm UNKNOWN with:

```bash
grep -nE "\b(checkDemo|writeGoldens|checkRun|readInput)\(" internal/wasbas/examples/*.go
grep -n "runDemos(" scripts/test-wasbas.mjs
```
Expected:
- the four helpers appear only in `examples_test.go`, each as its definition plus calls inside `TestDemos`/`checkDemo` (they are package-private, so no other package can call them);
- `runDemos(` appears twice: its definition and the call in `runAll`.

If any impact run reports HIGH or CRITICAL, stop and report BLOCKED with the output.

- [ ] **Step 3: Check the edit anchors**

```bash
F=internal/wasbas/examples/examples_test.go
grep -c 'const wantDemos = 10$' $F; grep -c 'func writeGoldens(t \*testing.T, id string, r interp.Result) {' $F; grep -c 'func checkRun(t \*testing.T, label string, r interp.Result, wantOut, wantScreen string, hasScreen bool) {' $F
grep -c 'want := galleryIDs\[:wantDemos\]' $F; grep -c 'if len(ids) != wantDemos {' $F; grep -c '"expect.screen": true}$' $F
grep -c "stop: want done, got" scripts/test-wasbas.mjs; grep -c "keys: input.keys || '', debugMap });" scripts/test-wasbas.mjs
grep -c 'len(ids) != 10 {' internal/server/wasbas_handlers_test.go; grep -c 'if len(fallback.Examples) != 10 {' internal/server/wasbas_handlers_test.go
```
Expected: every count is `1`. If one differs, another task has changed these lines. Stop and report BLOCKED with the current lines.

- [ ] **Step 4: Edit `examples_test.go`**

Apply the eleven edits in order.

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
import (
	"context"
	"encoding/json"
```
New:
```go
import (
	"bytes"
	"context"
	"encoding/json"
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/interp"
```
New:
```go
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
var update = flag.Bool("update", false, "rewrite expect.out and expect.screen from the L1 interpreter run")

// galleryIDs is the order of the demo gallery (Part 0 section 9.1).
var galleryIDs = []string{"mandelbrot", "primes", "life", "hanoi", "queens", "sortlab", "pidigits", "calc", "adventure", "snake"}

// wantDemos is how many gallery demos exist so far; Part E raises it to 10.
const wantDemos = 10
```
New:
```go
var update = flag.Bool("update", false, "rewrite expect.out, expect.screen and expect.log from the L1 interpreter run")

// galleryIDs is the order of the demo gallery (Part 0 section 9.1).
var galleryIDs = []string{"mandelbrot", "primes", "life", "hanoi", "queens", "sortlab", "pidigits", "calc", "adventure", "snake", "catcher", "breaker", "cave", "swarm"}

// wantDemos is the size of the gallery (Part 0 section 9.3).
const wantDemos = 14

// pendingDemos are gallery demos whose folders a later task of the P3 Part E
// plan adds; the gallery checks skip them. E3 leaves this map empty.
var pendingDemos = map[string]bool{"catcher": true, "breaker": true, "cave": true, "swarm": true}

// maxFrames is the largest frames value of an expect.json (Part 0 section 9.3).
const maxFrames = 6000
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
var demoFiles = map[string]bool{"main.bas": true, "meta.json": true, "expect.out": true, "expect.json": true, "expect.screen": true}
```
New:
```go
var demoFiles = map[string]bool{"main.bas": true, "meta.json": true, "expect.out": true, "expect.json": true, "expect.screen": true, "expect.log": true}
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
// demoInput is the optional expect.json of a demo (Part 0 section 9.3).
type demoInput struct {
	Stdin    []string `json:"stdin"`
	Keys     string   `json:"keys"`
	MaxSteps int64    `json:"max_steps"`
}

// TestDemos runs every demo in the interpreter at L1 and at L2 IDE-Run with
// chaos seed 1, compares stdout and the final screen with the goldens, and
// builds it for Debug, IDE-Run and Release (Part 0 section 9.3). With -update
// it first rewrites expect.out and expect.screen from the L1 run.
```
New:
```go
// demoInput is the optional expect.json of a demo (Part 0 section 9.3). A
// demo with frames runs until its Flip limit with the scripted key events.
type demoInput struct {
	Stdin     []string        `json:"stdin"`
	Keys      string          `json:"keys"`
	MaxSteps  int64           `json:"max_steps"`
	Frames    int             `json:"frames"`
	KeyEvents []host.KeyEvent `json:"key_events"`
}

// demoLog is the content of expect.log: the completed frames and the command
// log of the run (Part 0 section 7.8).
type demoLog struct {
	Frames int            `json:"frames"`
	Counts map[string]int `json:"counts"`
	Last   []host.Command `json:"last"`
}

// goldens is the expected outcome of a demo run: the stop reason, stdout, the
// optional final screen and, for a demo with frames, the canonical command
// log ("" otherwise).
type goldens struct {
	stop      interp.StopReason
	out       string
	screen    string
	hasScreen bool
	log       string
}

// TestDemos runs every demo in the interpreter at L1 and at L2 IDE-Run with
// chaos seed 1, compares stdout, the final screen and, for a demo with frames,
// the stop frame_limit and the command log with the goldens, and builds it for
// Debug, IDE-Run and Release (Part 0 section 9.3). With -update it first
// rewrites expect.out, expect.screen and expect.log from the L1 run.
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
	r1 := interp.Run(ctx, l1.Module, interp.Options{Stdin: in.Stdin, Keys: in.Keys, MaxSteps: limit, Timeout: runTimeout})
	t.Logf("L1: %d steps (limit %d)", r1.Steps, limit)
	if *update {
		writeGoldens(t, id, r1)
	}
	wantOut := readGolden(t, id, "expect.out")
	wantScreen, hasScreen := readOptional(t, id, "expect.screen")
	checkRun(t, "L1", r1, wantOut, wantScreen, hasScreen)

	l2 := compiler.IR(ctx, p, ir.L2, ir.ProfileIDERun)
	if msgs := diagLines(l2.FileSet, l2.Diagnostics, diag.Error); len(msgs) > 0 || l2.Module == nil {
		t.Fatalf("L2 compile:\n%s", strings.Join(msgs, "\n"))
	}
	opts := interp.Options{Stdin: in.Stdin, Keys: in.Keys, MaxSteps: l2StepFactor * limit, Timeout: runTimeout, Fuel: runFuel, Chaos: true, Seed: 1}
	checkRun(t, "L2-ide-chaos1", interp.Run(ctx, l2.Module, opts), wantOut, wantScreen, hasScreen)
```
New:
```go
	r1 := interp.Run(ctx, l1.Module, interp.Options{Stdin: in.Stdin, Keys: in.Keys, MaxSteps: limit, Timeout: runTimeout, MaxFrames: in.Frames, KeyEvents: in.KeyEvents})
	t.Logf("L1: %d steps (limit %d), %d frames", r1.Steps, limit, r1.Frames)
	if *update {
		writeGoldens(t, id, in, r1)
	}
	want := readGoldens(t, id, in)
	checkRun(t, "L1", r1, want)

	l2 := compiler.IR(ctx, p, ir.L2, ir.ProfileIDERun)
	if msgs := diagLines(l2.FileSet, l2.Diagnostics, diag.Error); len(msgs) > 0 || l2.Module == nil {
		t.Fatalf("L2 compile:\n%s", strings.Join(msgs, "\n"))
	}
	opts := interp.Options{Stdin: in.Stdin, Keys: in.Keys, MaxSteps: l2StepFactor * limit, Timeout: runTimeout, Fuel: runFuel, Chaos: true, Seed: 1, MaxFrames: in.Frames, KeyEvents: in.KeyEvents}
	checkRun(t, "L2-ide-chaos1", interp.Run(ctx, l2.Module, opts), want)
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
// writeGoldens stores the L1 outcome as expect.out and, when the program used
// Cls, Locate, Color or Width, as expect.screen.
func writeGoldens(t *testing.T, id string, r interp.Result) {
	t.Helper()
	if r.Stop != interp.StopDone || r.ExitCode != 0 {
		t.Fatalf("-update: L1 ended with %s, exit code %d%s; goldens not written", r.Stop, r.ExitCode, runDetail(r))
	}
	if err := os.WriteFile(filepath.Join(id, "expect.out"), []byte(r.Stdout), 0o644); err != nil {
		t.Fatal(err)
	}
```
New:
```go
// writeGoldens stores the L1 outcome: expect.out; expect.screen when the
// program used Cls, Locate, Color or Width; and, for a demo with frames, the
// command log as expect.log.
func writeGoldens(t *testing.T, id string, in demoInput, r interp.Result) {
	t.Helper()
	if r.Stop != wantStop(in) || r.ExitCode != 0 {
		t.Fatalf("-update: L1 ended with %s (want %s), exit code %d%s; goldens not written", r.Stop, wantStop(in), r.ExitCode, runDetail(r))
	}
	if err := os.WriteFile(filepath.Join(id, "expect.out"), []byte(r.Stdout), 0o644); err != nil {
		t.Fatal(err)
	}
	if in.Frames > 0 {
		text, err := formatLog(logOf(r))
		if err != nil {
			t.Fatalf("-update: %s/expect.log: %v", id, err)
		}
		if err := os.WriteFile(filepath.Join(id, "expect.log"), []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
// checkRun compares one interpreter run with the goldens.
func checkRun(t *testing.T, label string, r interp.Result, wantOut, wantScreen string, hasScreen bool) {
	t.Helper()
	if r.Stop != interp.StopDone || r.ExitCode != 0 {
		t.Errorf("%s: ended with %s, exit code %d%s", label, r.Stop, r.ExitCode, runDetail(r))
		return
	}
	if r.Stdout != wantOut {
		t.Errorf("%s: stdout differs from expect.out\n%s", label, firstDiff(wantOut, r.Stdout))
	}
	if hasScreen && r.Screen != wantScreen {
		t.Errorf("%s: screen differs from expect.screen\n%s", label, firstDiff(wantScreen, r.Screen))
	}
}
```
New:
```go
// wantStop is how a demo run must end: frame_limit for a demo with frames,
// done for the others (Part 0 section 9.3).
func wantStop(in demoInput) interp.StopReason {
	if in.Frames > 0 {
		return interp.StopFrameLimit
	}
	return interp.StopDone
}

// readGoldens reads the goldens of a demo: expect.out, the optional
// expect.screen and, for a demo with frames, expect.log.
func readGoldens(t *testing.T, id string, in demoInput) goldens {
	t.Helper()
	g := goldens{stop: wantStop(in), out: readGolden(t, id, "expect.out")}
	g.screen, g.hasScreen = readOptional(t, id, "expect.screen")
	if in.Frames > 0 {
		text, err := canonicalLog(readGolden(t, id, "expect.log"))
		if err != nil {
			t.Fatalf("%s/expect.log: %v", id, err)
		}
		g.log = text
	}
	return g
}

// checkRun compares one interpreter run with the goldens.
func checkRun(t *testing.T, label string, r interp.Result, want goldens) {
	t.Helper()
	if r.Stop != want.stop || r.ExitCode != 0 {
		t.Errorf("%s: ended with %s (want %s), exit code %d%s", label, r.Stop, want.stop, r.ExitCode, runDetail(r))
		return
	}
	if r.Stdout != want.out {
		t.Errorf("%s: stdout differs from expect.out\n%s", label, firstDiff(want.out, r.Stdout))
	}
	if want.hasScreen && r.Screen != want.screen {
		t.Errorf("%s: screen differs from expect.screen\n%s", label, firstDiff(want.screen, r.Screen))
	}
	if want.log == "" {
		return
	}
	got, err := formatLog(logOf(r))
	if err == nil {
		got, err = canonicalLog(got)
	}
	if err != nil {
		t.Errorf("%s: command log: %v", label, err)
	} else if got != want.log {
		t.Errorf("%s: command log differs from expect.log\n%s", label, firstDiff(want.log, got))
	}
}

// logOf is the expect.log value of a run. Empty counts, last and args are
// written as {} and [], never as null.
func logOf(r interp.Result) demoLog {
	l := demoLog{Frames: r.Frames, Counts: r.Log.Counts, Last: make([]host.Command, len(r.Log.Last))}
	if l.Counts == nil {
		l.Counts = map[string]int{}
	}
	for i, c := range r.Log.Last {
		if c.Args == nil {
			c.Args = []any{}
		}
		l.Last[i] = c
	}
	return l
}

// formatLog writes a log in the layout of expect.log: frames and counts on one
// line each, then one line per entry of last, so a review reads call by call.
func formatLog(l demoLog) (string, error) {
	counts, err := compactJSON(l.Counts)
	if err != nil {
		return "", err
	}
	var b strings.Builder
	fmt.Fprintf(&b, "{\n  \"frames\": %d,\n  \"counts\": %s,\n  \"last\": [", l.Frames, counts)
	for i, c := range l.Last {
		entry, err := compactJSON(c)
		if err != nil {
			return "", err
		}
		if i > 0 {
			b.WriteString(",")
		}
		b.WriteString("\n    " + entry)
	}
	if len(l.Last) > 0 {
		b.WriteString("\n  ")
	}
	b.WriteString("]\n}\n")
	return b.String(), nil
}

// canonicalLog parses a log strictly and formats it again, so two logs are
// equal exactly when their JSON values are (Part 0 section 7.8).
func canonicalLog(text string) (string, error) {
	var l demoLog
	dec := json.NewDecoder(strings.NewReader(text))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&l); err != nil {
		return "", err
	}
	if l.Counts == nil || l.Last == nil {
		return "", errors.New("counts and last must be present")
	}
	return formatLog(l)
}

// compactJSON encodes v on one line without HTML escaping, as Part 0
// section 7.8 asks of Go.
func compactJSON(v any) (string, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return "", err
	}
	return strings.TrimSuffix(buf.String(), "\n"), nil
}

// shippedDemos lists the gallery demos that exist so far, in gallery order,
// with their order numbers (positions in galleryIDs, counted from 1).
func shippedDemos() ([]string, map[string]int) {
	var ids []string
	order := map[string]int{}
	for i, id := range galleryIDs[:wantDemos] {
		if !pendingDemos[id] {
			ids = append(ids, id)
			order[id] = i + 1
		}
	}
	return ids, order
}
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
	if in.MaxSteps < 0 || in.MaxSteps > stepBudget {
		t.Fatalf("%s/expect.json: max_steps %d is outside 0..%d", id, in.MaxSteps, stepBudget)
	}
	return in
}
```
New:
```go
	if in.MaxSteps < 0 || in.MaxSteps > stepBudget {
		t.Fatalf("%s/expect.json: max_steps %d is outside 0..%d", id, in.MaxSteps, stepBudget)
	}
	if in.Frames < 0 || in.Frames > maxFrames {
		t.Fatalf("%s/expect.json: frames %d is outside 0..%d", id, in.Frames, maxFrames)
	}
	if len(in.KeyEvents) > 0 && in.Frames == 0 {
		t.Fatalf("%s/expect.json: key_events need frames", id)
	}
	return in
}
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
	want := galleryIDs[:wantDemos]
	if got := IDs(); !slices.Equal(got, want) {
```
New:
```go
	want, order := shippedDemos()
	if got := IDs(); !slices.Equal(got, want) {
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
	for i, id := range want {
		m := readMeta(t, id)
		if m.ID != id || m.Order != i+1 {
			t.Errorf("%s/meta.json: id %q order %d, want id %q order %d", id, m.ID, m.Order, id, i+1)
		}
```
New:
```go
	for _, id := range want {
		m := readMeta(t, id)
		if m.ID != id || m.Order != order[id] {
			t.Errorf("%s/meta.json: id %q order %d, want id %q order %d", id, m.ID, m.Order, id, order[id])
		}
```

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
	ids := IDs()
	if len(ids) != wantDemos {
		t.Fatalf("IDs() = %v, want %d demos", ids, wantDemos)
	}
```
New:
```go
	ids := IDs()
	if want, _ := shippedDemos(); len(ids) != len(want) {
		t.Fatalf("IDs() = %v, want %d demos", ids, len(want))
	}
```

- [ ] **Step 5: Edit the Node demo stage**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
// runDemos builds every gallery demo for each profile with wasbas-dev and checks
// the wasm run against the Go goldens (Part 0 section 9.4).
```
New:
```js
// sameJSON compares two parsed JSON values: numbers and strings with ===, arrays
// element by element, objects by their key sets and values (Part 0 section 7.8).
function sameJSON(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameJSON(v, b[i]));
  }
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    return sameJSON(ka, kb) && ka.every((k) => sameJSON(a[k], b[k]));
  }
  return a === b;
}

// logDiff names the first differences between two command logs.
function logDiff(want, got) {
  const out = [];
  if (want.frames !== got.frames) out.push(`    frames: want ${want.frames}, got ${got.frames}`);
  const wc = want.counts || {};
  const gc = got.counts || {};
  for (const name of [...new Set([...Object.keys(wc), ...Object.keys(gc)])].sort()) {
    if (wc[name] !== gc[name]) out.push(`    counts[${name}]: want ${wc[name]}, got ${gc[name]}`);
  }
  const wl = want.last || [];
  const gl = got.last || [];
  for (let i = 0; i < Math.max(wl.length, gl.length); i++) {
    if (!sameJSON(wl[i], gl[i])) {
      out.push(`    last[${i}]: want ${JSON.stringify(wl[i])}, got ${JSON.stringify(gl[i])}`);
      break;
    }
  }
  return out.slice(0, 12).join('\n');
}

// runDemos builds every gallery demo for each profile with wasbas-dev and checks
// the wasm run against the Go goldens (Part 0 section 9.4). A demo with frames
// must stop with frame_limit and match expect.log as well.
```

Edit: `scripts/test-wasbas.mjs`
Old:
```js
    const input = existsSync(inputFile) ? JSON.parse(readFileSync(inputFile, 'utf8')) : {};
```
New:
```js
    const input = existsSync(inputFile) ? JSON.parse(readFileSync(inputFile, 'utf8')) : {};
    const frames = input.frames > 0 ? input.frames : 0;
    const logFile = path.join(dir, 'expect.log');
    if (frames > 0 && !existsSync(logFile)) {
      failures.push(`demo ${id}: expect.log is missing`);
      continue;
    }
    const wantLog = frames > 0 ? JSON.parse(readFileSync(logFile, 'utf8')) : null;
    const wantStop = frames > 0 ? 'frame_limit' : 'done';
```

Edit: `scripts/test-wasbas.mjs`
Old:
```js
      const r = await runModule(readFileSync(wasmFile), { stdin: input.stdin || [], keys: input.keys || '', debugMap });
      runs++;
      const problems = [];
      if (r.detail) problems.push(`${r.stop}: ${r.detail}`);
      if (r.stop !== 'done') problems.push(`stop: want done, got ${r.stop}`);
      if (r.exitCode !== 0) problems.push(`exit code: want 0, got ${r.exitCode}`);
      if (r.stdout !== wantOut) problems.push('stdout differs from expect.out:\n' + lineDiff(wantOut, r.stdout));
      if (wantScreen !== null && r.screen !== wantScreen) problems.push('screen differs from expect.screen:\n' + lineDiff(wantScreen, r.screen));
      if (problems.length > 0) failures.push(`${label}:\n  ${problems.join('\n  ')}`);
```
New:
```js
      const r = await runModule(readFileSync(wasmFile), {
        stdin: input.stdin || [],
        keys: input.keys || '',
        keyEvents: input.key_events || [],
        maxFrames: frames,
        recordCommands: frames > 0,
        debugMap,
      });
      runs++;
      const problems = [];
      if (r.detail) problems.push(`${r.stop}: ${r.detail}`);
      if (r.stop !== wantStop) problems.push(`stop: want ${wantStop}, got ${r.stop}`);
      if (r.exitCode !== 0) problems.push(`exit code: want 0, got ${r.exitCode}`);
      if (r.stdout !== wantOut) problems.push('stdout differs from expect.out:\n' + lineDiff(wantOut, r.stdout));
      if (wantScreen !== null && r.screen !== wantScreen) problems.push('screen differs from expect.screen:\n' + lineDiff(wantScreen, r.screen));
      if (wantLog !== null) {
        const gotLog = { frames: r.frames, counts: r.commands ? r.commands.counts : undefined, last: r.commands ? r.commands.last : undefined };
        if (!sameJSON(wantLog, gotLog)) problems.push('command log differs from expect.log:\n' + logDiff(wantLog, gotLog));
      }
      if (problems.length > 0) failures.push(`${label}:\n  ${problems.join('\n  ')}`);
```

- [ ] **Step 6: Let the server count pin follow the package**

Today `TestWasBasExamplesListIsLocalized` pins 10 demos and order = position + 1. Between E2 and E3 the gallery has 12 demos with orders 1–11 and 14, so the test takes the ids and orders from the examples package. That package pins the exact list itself (`TestDemoMeta`).

Edit: `internal/server/wasbas_handlers_test.go`
Old:
```go
	ids := examples.IDs()
	if len(got.Examples) != 10 || len(want) != 10 || len(english) != 10 || len(ids) != 10 {
		t.Fatalf("examples = %d (package: %d de, %d en, %d ids), want 10", len(got.Examples), len(want), len(english), len(ids))
	}
	german := 0
	for i, ex := range got.Examples {
		if ex.ID != ids[i] || ex.Order != i+1 {
			t.Fatalf("example %d = %s order %d, want %s order %d", i, ex.ID, ex.Order, ids[i], i+1)
		}
```
New:
```go
	ids := examples.IDs()
	if len(ids) < 10 || len(got.Examples) != len(ids) || len(want) != len(ids) || len(english) != len(ids) {
		t.Fatalf("examples = %d (package: %d de, %d en, %d ids), want all package demos and at least 10", len(got.Examples), len(want), len(english), len(ids))
	}
	german := 0
	for i, ex := range got.Examples {
		if ex.ID != ids[i] || ex.Order != want[i].Order {
			t.Fatalf("example %d = %s order %d, want %s order %d", i, ex.ID, ex.Order, ids[i], want[i].Order)
		}
```

Edit: `internal/server/wasbas_handlers_test.go`
Old:
```go
	if len(fallback.Examples) != 10 {
		t.Fatalf("lang=xx: %d examples, want 10", len(fallback.Examples))
	}
```
New:
```go
	if len(fallback.Examples) != len(ids) {
		t.Fatalf("lang=xx: %d examples, want %d", len(fallback.Examples), len(ids))
	}
```

- [ ] **Step 7: Run the Go checks**

```bash
go test ./internal/wasbas/examples/ -count=1
go vet ./internal/wasbas/examples/ && gofmt -l internal/wasbas/examples internal/server/wasbas_handlers_test.go
go test ./internal/server -run 'TestWasBasExamplesListIsLocalized' -count=1
```
Expected:
- `ok  aurago/internal/wasbas/examples` (the 10 P2 demos, unchanged behaviour);
- no vet output, and `gofmt -l` prints nothing. If it lists a file, run `gofmt -w` on that file (formatting only) and repeat;
- `ok  aurago/internal/server`.

- [ ] **Step 8: Run the Node harness**

```bash
node --check scripts/test-wasbas.mjs
npm run test:wasbas
```
Expected: `node --check` prints nothing. The last lines of `npm run test:wasbas` include `wasbas: … cases, … runs, 10 demos OK`.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): frame-loop demos in the gallery tests and the Node demo stage" -- internal/wasbas/examples/examples_test.go scripts/test-wasbas.mjs internal/server/wasbas_handlers_test.go
```
Expected:
- detect-changes shows only these three paths, with no `partial` or `truncated` flag;
- commit-paths prints one commit with 3 files.

### Task E2: catcher and swarm

**Files:**
- Modify: `internal/wasbas/examples/examples_test.go` (`pendingDemos`)
- Create: `internal/wasbas/examples/catcher/main.bas`, `meta.json`, `expect.json`
- Create: `internal/wasbas/examples/swarm/main.bas`, `meta.json`, `expect.json`
- Create (generated, reviewed): `internal/wasbas/examples/catcher/expect.out`, `expect.log`, `internal/wasbas/examples/swarm/expect.out`, `expect.log`
- Test: `go test ./internal/wasbas/examples/ -count=1`, `npm run test:wasbas`

- [ ] **Step 1: Impact check**

This task edits no function, only the value of `pendingDemos`.
```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "pendingDemos" --direction upstream --repo .
grep -n "pendingDemos" internal/wasbas/examples/*.go
```
Expected:
- risk LOW or UNKNOWN;
- the grep lists the declaration and the one read in `shippedDemos`, both in `examples_test.go`.

On HIGH or CRITICAL, stop and report BLOCKED.

- [ ] **Step 2: Mark catcher and swarm as shipped**

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
var pendingDemos = map[string]bool{"catcher": true, "breaker": true, "cave": true, "swarm": true}
```
New:
```go
var pendingDemos = map[string]bool{"breaker": true, "cave": true}
```

- [ ] **Step 3: Write the catcher demo**

How the run goes, for the review in Step 8 (hand simulation):
- SPACE in frame 10 starts the game, and `Millisecs()` gives 166 as the seed.
- The first star spawns in frame 30 above the basket (x 320). It falls at 2.4 px per frame and is caught in frame 172, while RIGHT (frames 170–209) moves the basket from 320 to 560.
- A comet spawned in frame 80 at x 551 falls into the waiting basket in frame 293.
- LEFT (frames 300–360) moves the basket from 560 to 194.
- Expected end: `SCORE 10`, `LIVES 2`, 5 tones.

File: `internal/wasbas/examples/catcher/main.bas`
```basic
' Star Catcher
' ----------------------------------------------------------------------------
' Shows: a graphics screen, sprites painted pixel by pixel with CreateImage
' and SetPixel, a frame loop with Flip, keyboard and mouse input, tones with
' Sound and a home-made random generator.
'
' Stars and comets fall from the night sky. Move the woven basket with the
' arrow keys or the mouse: a caught star is worth 10 points, a caught comet
' costs one of three lives. The objects fall faster as the score grows.
' Space, Enter or a click starts a game; Esc quits.
' Every picture is made in code at start: the stars and hills of the sky are
' painted once into one big image, the sprites into small ones. The random
' generator is seeded from Millisecs() when the first game starts, so every
' game differs, while a headless test run with its virtual clock repeats.

Const SW = 640
Const SH = 360
Const MAXOBJ = 6
Const BASKETW = 56
Const BASKETY = 328
Const SPEED = 6

Screen SW, SH

' The falling objects live in parallel arrays. objKind is 0 for a free
' slot, 1 for a star and 2 for a comet.
Dim objX(MAXOBJ - 1) As Double, objY(MAXOBJ - 1) As Double, objV(MAXOBJ - 1) As Double
Dim objKind(MAXOBJ - 1) As Integer
Dim starImg, cometImg, basketImg, sky As Integer
Dim score, mode, spawnWait, seed As Integer ' mode: 0 title, 1 playing, 2 game over
Dim lives As Integer = 3
Dim lastMouse As Integer = -1
Dim basketX As Double = SW / 2
Dim seeded, first, press As Boolean

' NextRandom returns 0 to span - 1 from a 32-bit linear congruential
' generator. Integer arithmetic wraps around, which the formula relies on.
Function NextRandom(span As Integer) As Integer
    seed = seed * 1103515245 + 12345
    Return ((seed \ 65536) And 32767) Mod span
End Function

' MakeStar paints a star: a white-hot core, a golden body and four rays.
Function MakeStar() As Integer
    Dim img As Integer = CreateImage(11, 11)
    Dim x, y, d As Integer
    For y = 0 To 10
        For x = 0 To 10
            d = Abs(x - 5) + Abs(y - 5)
            If d <= 1 Then
                SetPixel img, x, y, RGB(255, 255, 230)
            ElseIf d <= 3 Then
                SetPixel img, x, y, RGB(255, 200, 60)
            ElseIf x = 5 Or y = 5 Then
                SetPixel img, x, y, RGB(255, 230 - d * 15, 90)
            End If
        Next
    Next
    Return img
End Function

' MakeComet paints a red-hot head with a tail that cools towards the
' upper left.
Function MakeComet() As Integer
    Dim img As Integer = CreateImage(14, 14)
    Dim x, y, d As Integer
    For y = 0 To 13
        For x = 0 To 13
            d = (x - 9) * (x - 9) + (y - 9) * (y - 9)
            If d <= 9 Then
                SetPixel img, x, y, RGB(255, 240 - d * 12, 200 - d * 20)
            ElseIf Abs(x - y) <= 1 And x < 9 Then
                SetPixel img, x, y, RGB(110 + x * 15, 40 + x * 8, 30)
            End If
        Next
    Next
    Return img
End Function

' MakeBasket weaves a basket from two straw colours under a dark rim; its
' sides slope inwards towards the bottom.
Function MakeBasket() As Integer
    Dim img As Integer = CreateImage(BASKETW, 18)
    Dim x, y As Integer
    For y = 0 To 17
        For x = y \ 3 To BASKETW - 1 - y \ 3
            If y < 3 Then
                SetPixel img, x, y, RGB(150, 95, 40)
            ElseIf ((x \ 4) + (y \ 3)) Mod 2 = 0 Then
                SetPixel img, x, y, RGB(222, 176, 96)
            Else
                SetPixel img, x, y, RGB(184, 132, 64)
            End If
        Next
    Next
    Return img
End Function

' MakeSky paints the backdrop once: 140 stars and a row of hills. The rest
' stays transparent, so the dark blue of Cls shows through.
Function MakeSky() As Integer
    Dim img As Integer = CreateImage(SW, SH)
    Dim n, x, y As Integer
    For n = 1 To 140
        x = NextRandom(SW)
        y = NextRandom(SH - 60)
        SetPixel img, x, y, RGB(140 + NextRandom(110), 150 + NextRandom(100), 210)
    Next
    For x = 0 To SW - 1
        For y = SH - 12 - Abs((x Mod 160) - 80) \ 6 To SH - 1
            SetPixel img, x, y, RGB(18, 34 + (y Mod 5) * 4, 30)
        Next
    Next
    Return img
End Function

' StartGame seeds the random generator on the first press, empties the sky
' and resets score and lives.
Sub StartGame()
    Dim n As Integer
    If Not seeded Then
        seed = Millisecs()
        seeded = True
    End If
    For n = 0 To MAXOBJ - 1
        objKind(n) = 0
    Next
    score = 0
    lives = 3
    spawnWait = 20
    first = True
    mode = 1
    Sound 523, 70, 1
    Sound 784, 120, 1
End Sub

' Spawn drops a new object from the top into a free slot. The first one of
' a game is a star above the middle; later ones fall anywhere, and about
' every fourth is a comet.
Sub Spawn()
    Dim n As Integer
    For n = 0 To MAXOBJ - 1
        If objKind(n) = 0 Then
            objY(n) = -12
            objV(n) = 1.5 + score / 200 + NextRandom(10) / 10
            objKind(n) = 1
            objX(n) = SW / 2
            If first Then
                first = False
            Else
                objX(n) = 20 + NextRandom(SW - 40)
                If NextRandom(4) = 0 Then objKind(n) = 2
            End If
            Exit Sub
        End If
    Next
End Sub

' Collect handles a caught object: a star scores with a rising chime, a
' comet costs a life with a low buzz. The last life ends the game.
Sub Collect(n As Integer)
    If objKind(n) = 1 Then
        score += 10
        Sound 880, 50, 2
        Sound 1320, 90, 2
    Else
        lives -= 1
        Sound 150, 220, 3
        If lives = 0 Then mode = 2
    End If
    objKind(n) = 0
End Sub

' MoveObjects lets every object fall. The basket catches what reaches its
' rim within its width; the ground swallows the rest. A countdown spawns
' the next object, sooner as the score grows.
Sub MoveObjects()
    Dim n As Integer
    For n = 0 To MAXOBJ - 1
        If objKind(n) <> 0 Then
            objY(n) += objV(n)
            If objY(n) >= BASKETY And objY(n) < BASKETY + 10 And Abs(objX(n) - basketX) < BASKETW / 2 Then
                Collect n
            ElseIf objY(n) > SH + 10 Then
                objKind(n) = 0
            End If
        End If
    Next
    spawnWait -= 1
    If spawnWait <= 0 Then
        Spawn
        spawnWait = Max(15, 40 + NextRandom(30) - score \ 20)
    End If
End Sub

' MoveBasket follows the arrow keys, or the mouse as soon as it moves.
Sub MoveBasket()
    Dim mx As Integer = MouseX()
    If KeyDown(KEY_LEFT) Then basketX -= SPEED
    If KeyDown(KEY_RIGHT) Then basketX += SPEED
    If mx <> lastMouse Then
        If lastMouse >= 0 Then basketX = mx
        lastMouse = mx
    End If
    If basketX < BASKETW / 2 Then basketX = BASKETW / 2
    If basketX > SW - BASKETW / 2 Then basketX = SW - BASKETW / 2
End Sub

' DrawScene paints one frame: backdrop, objects, basket and texts.
Sub DrawScene()
    Dim n As Integer
    Cls RGB(6, 8, 28)
    DrawImage sky, 0, 0
    For n = 0 To MAXOBJ - 1
        If objKind(n) = 1 Then DrawSprite starImg, objX(n), objY(n)
        If objKind(n) = 2 Then DrawSprite cometImg, objX(n), objY(n)
    Next
    DrawImage basketImg, basketX - BASKETW / 2, BASKETY
    DrawText 12, 8, "SCORE " & score, RGB(255, 220, 120)
    DrawText SW - 92, 8, "LIVES " & lives, RGB(255, 130, 110)
    If mode = 0 Then
        TextSize 32
        DrawText 214, 130, "STAR CATCHER", RGB(255, 240, 180)
        TextSize 16
        DrawText 162, 180, "Arrow keys or the mouse move the basket.", RGB(200, 210, 255)
        DrawText 196, 204, "Space, Enter or a click starts.", RGB(200, 210, 255)
    ElseIf mode = 2 Then
        TextSize 32
        DrawText 236, 140, "GAME OVER", RGB(255, 150, 130)
        TextSize 16
        DrawText 186, 186, "Space, Enter or a click: new game", RGB(200, 210, 255)
    End If
End Sub

' Paint the pictures, then run one frame per Flip until Esc.
starImg = MakeStar()
cometImg = MakeComet()
basketImg = MakeBasket()
sky = MakeSky()
Do
    If KeyHit(KEY_ESCAPE) Then End
    press = KeyHit(KEY_SPACE) Or KeyHit(KEY_ENTER) Or MouseHit(1)
    If mode = 1 Then
        MoveBasket
        MoveObjects
    ElseIf press Then
        StartGame
    End If
    DrawScene
    Flip
Loop
```

File: `internal/wasbas/examples/catcher/meta.json`
```json
{
  "id": "catcher",
  "order": 11,
  "tags": ["game", "sprites", "sound"],
  "title": {
    "en": "Star Catcher",
    "de": "Sternenfänger"
  },
  "description": {
    "en": "Catch falling stars in a woven basket and dodge the comets, with the arrow keys or the mouse. Sprites painted pixel by pixel, a frame loop, score, lives and tones.",
    "de": "Fange fallende Sterne mit einem geflochtenen Korb und weiche den Kometen aus, mit den Pfeiltasten oder der Maus. Pixelweise gemalte Sprites, eine Bildschleife, Punkte, Leben und Töne."
  }
}
```

File: `internal/wasbas/examples/catcher/expect.json`
```json
{
  "frames": 360,
  "key_events": [
    {"frame": 10, "key": "SPACE", "hold": 1},
    {"frame": 170, "key": "RIGHT", "hold": 40},
    {"frame": 300, "key": "LEFT", "hold": 70}
  ]
}
```

- [ ] **Step 4: Write the swarm demo**

File: `internal/wasbas/examples/swarm/main.bas`
```basic
' Sprite Swarm
' ----------------------------------------------------------------------------
' Shows: thousands of DrawSprite calls per frame, Double arrays as particle
' state, KeyHit for the + and - keys, Millisecs for a frame-rate readout,
' SetAlpha for a see-through bar and a home-made random generator.
'
' 5,000 glowing orbs bounce around the screen. Press + or the up arrow for
' 500 more, - or the down arrow for 500 fewer (from 100 up to 20,000), and
' watch the frame rate in the bar at the top. Esc quits.
' The four orb pictures are painted pixel by pixel at start. Every orb keeps
' its position, its velocity and its picture in arrays. The readout counts
' the frames of each quarter second and divides by the time that really
' passed, so it shows what the machine manages, not what was asked for.

Const SW = 640
Const SH = 360
Const MAXORBS = 20000
Const FIRST = 5000
Const CHANGE = 500
Const FEWEST = 100
Const BARH = 26

Screen SW, SH

Dim px(MAXORBS - 1) As Double, py(MAXORBS - 1) As Double
Dim vx(MAXORBS - 1) As Double, vy(MAXORBS - 1) As Double
Dim look(MAXORBS - 1) As Integer
Dim orb(3) As Integer
Dim count, fps, framesSeen, lastTick As Integer
Dim seed As Integer = 2026
Dim plus, minus As Boolean

' NextRandom returns 0 to span - 1 from a 32-bit linear congruential
' generator. Integer arithmetic wraps around, which the formula relies on.
Function NextRandom(span As Integer) As Integer
    seed = seed * 1103515245 + 12345
    Return ((seed \ 65536) And 32767) Mod span
End Function

' MakeOrb paints one 7 x 7 orb: a pale core, a coloured body and a glint.
Function MakeOrb(r As Integer, g As Integer, b As Integer) As Integer
    Dim img As Integer = CreateImage(7, 7)
    Dim x, y, d As Integer
    For y = 0 To 6
        For x = 0 To 6
            d = (x - 3) * (x - 3) + (y - 3) * (y - 3)
            If d <= 2 Then
                SetPixel img, x, y, RGB((r + 255) \ 2, (g + 255) \ 2, (b + 255) \ 2)
            ElseIf d <= 10 Then
                SetPixel img, x, y, RGB(r, g, b)
            End If
        Next
    Next
    SetPixel img, 2, 2, RGB(255, 255, 255)
    Return img
End Function

' AddOrbs gives the orbs fromIdx to toIdx - 1 a random place, speed and
' picture. The speeds avoid zero, so every orb moves.
Sub AddOrbs(fromIdx As Integer, toIdx As Integer)
    Dim i As Integer
    For i = fromIdx To toIdx - 1
        px(i) = 8 + NextRandom(SW - 16)
        py(i) = BARH + 8 + NextRandom(SH - BARH - 16)
        vx(i) = (NextRandom(40) - 19.5) / 10
        vy(i) = (NextRandom(40) - 19.5) / 10
        look(i) = orb(NextRandom(4))
    Next
End Sub

' MoveAndDraw moves every orb one frame, bounces it off the screen edges
' and the bar, and draws it.
Sub MoveAndDraw()
    Dim i As Integer
    Dim x, y As Double
    Cls RGB(4, 6, 18)
    For i = 0 To count - 1
        x = px(i) + vx(i)
        y = py(i) + vy(i)
        If x < 4 Or x > SW - 4 Then
            vx(i) = -vx(i)
            x = px(i) + vx(i)
        End If
        If y < BARH + 4 Or y > SH - 4 Then
            vy(i) = -vy(i)
            y = py(i) + vy(i)
        End If
        px(i) = x
        py(i) = y
        DrawSprite look(i), x, y
    Next
End Sub

' ShowRate draws the bar. Every quarter second it turns the frames counted
' since the last update into frames per second.
Sub ShowRate()
    Dim tick As Integer = Millisecs()
    If tick - lastTick >= 250 Then
        fps = framesSeen * 1000 \ (tick - lastTick)
        framesSeen = 0
        lastTick = tick
    End If
    framesSeen += 1
    SetAlpha 0.6
    Rect 0, 0, SW, BARH, RGB(0, 0, 0)
    SetAlpha 1
    DrawText 10, 5, count & " sprites", RGB(255, 255, 255)
    If fps > 0 Then
        DrawText 160, 5, fps & " fps", RGB(140, 255, 160)
    Else
        DrawText 160, 5, "measuring", RGB(140, 255, 160)
    End If
    DrawText 260, 5, "+/- or arrows: more or fewer, Esc quits", RGB(170, 180, 210)
End Sub

' Paint the four orbs, scatter the first 5,000 and run until Esc.
orb(0) = MakeOrb(255, 120, 90)
orb(1) = MakeOrb(110, 200, 255)
orb(2) = MakeOrb(150, 255, 120)
orb(3) = MakeOrb(255, 210, 90)
count = FIRST
AddOrbs 0, count
Do
    If KeyHit(KEY_ESCAPE) Then End
    plus = KeyHit(KEY_EQUALS) Or KeyHit(KEY_UP)
    minus = KeyHit(KEY_MINUS) Or KeyHit(KEY_DOWN)
    If plus And count < MAXORBS Then
        AddOrbs count, Min(count + CHANGE, MAXORBS)
        count = Min(count + CHANGE, MAXORBS)
    End If
    If minus Then count = Max(count - CHANGE, FEWEST)
    MoveAndDraw
    ShowRate
    Flip
Loop
```

File: `internal/wasbas/examples/swarm/meta.json`
```json
{
  "id": "swarm",
  "order": 14,
  "tags": ["graphics", "performance"],
  "title": {
    "en": "Sprite Swarm",
    "de": "Sprite-Schwarm"
  },
  "description": {
    "en": "5,000 bouncing sprites with a frame-rate readout; + and - (or the up and down arrows) change the number by 500, from 100 to 20,000.",
    "de": "5.000 hüpfende Sprites mit Bildraten-Anzeige; + und - (oder die Pfeiltasten hoch und runter) ändern die Anzahl um 500, von 100 bis 20.000."
  }
}
```

File: `internal/wasbas/examples/swarm/expect.json`
```json
{
  "frames": 20,
  "key_events": [
    {"frame": 3, "key": "EQUALS", "hold": 1},
    {"frame": 8, "key": "MINUS", "hold": 1},
    {"frame": 13, "key": "MINUS", "hold": 1}
  ]
}
```

- [ ] **Step 5: Static checks**

```bash
grep -nwiE 'rnd|randomize|sin|cos|tan|atn|exp|log' internal/wasbas/examples/catcher/main.bas internal/wasbas/examples/swarm/main.bas
grep -n '\^' internal/wasbas/examples/catcher/main.bas internal/wasbas/examples/swarm/main.bas
wc -l internal/wasbas/examples/catcher/main.bas internal/wasbas/examples/swarm/main.bas
```
Expected:
- the two greps print nothing;
- `wc` shows 251 and 135 lines (the limit is 300).

- [ ] **Step 6: Run the new demos and watch them fail on the missing goldens**

```bash
go test ./internal/wasbas/examples/ -run 'TestDemos/all/(catcher|swarm)$' -count=1
```
Expected: FAIL with `catcher/expect.out is missing; generate it with: …` and `swarm/expect.out is missing; …`.

Any other message means the source does not compile cleanly or the run does not stop with `frame_limit`. Examples are `L1 compile (a demo has no errors and no warnings)` or an `ended with …` line. In that case stop and report BLOCKED with the output.

- [ ] **Step 7: Generate the goldens (`-update`)**

This is the `go test ./internal/wasbas/examples -run TestDemos -update` of Part 0 §9.3, scoped to the two new demos so the P2 goldens are not rewritten.
```bash
go test ./internal/wasbas/examples/ -run 'TestDemos/all/(catcher|swarm)$' -update -count=1 -v
```
Expected:
- PASS for `TestDemos/all/catcher` and `TestDemos/all/swarm`;
- they log `L1: <n> steps (limit 30000000), 360 frames` and `…, 20 frames`;
- `expect.out` and `expect.log` now exist in both folders, and no `expect.screen` exists.

- [ ] **Step 8: Review the goldens**

Check every item. If one fails, stop and report BLOCKED with the file; do not edit goldens by hand. In `expect.log`, `counts` is one line with the names in alphabetical order, and `last` has one call per line, oldest first.

**catcher**
- **Steps:** below 30,000,000 (about 1 million expected).
- **expect.out:** empty (0 bytes); there is no `catcher/expect.screen`.
- **frames:** `"frames": 360`.
- **Exact counts.** These show that the counts match the frames: 361 frame bodies, the last one stopped by its `Flip`, and the game running from frame 11 on.

  | name | count | name | count |
  |---|---|---|---|
  | `wb_gfx.screen` | 1 | `wb_gfx.text_size` | 20 |
  | `wb_gfx.create_image` | 4 | `wb_gfx.flip` | 361 |
  | `wb_gfx.millisecs` | 1 | `wb_in.key_hit` | 1083 |
  | `wb_gfx.clear` | 361 | `wb_in.mouse_hit` | 361 |
  | `wb_gfx.draw_image` | 722 | `wb_in.key_down` | 700 |
  | `wb_gfx.draw_text` | 752 | `wb_in.mouse_x` | 350 |

- **Remaining names:**
  - `wb_gfx.set_pixel` > 10,000;
  - `wb_gfx.draw_sprite` > 0;
  - `wb_snd.tone` ≥ 4 (the hand simulation gives 5);
  - no other names appear.
- **last:**
  - 64 entries; the final one is `{"name":"wb_gfx.flip","args":[]}`.
  - The basket entries `{"name":"wb_gfx.draw_image","args":[3,X,328]}` lower X by 6 from frame to frame and end at X = 166 (basket centre 194). This is the LEFT key as movement.
  - The sky entries are `[4,0,0]`.
  - The `draw_sprite` entries use handle 1 (star) or 2 (comet) with y between −12 and 338.
  - `draw_text` shows `SCORE n` with n ≥ 10, a multiple of 10 (the catch; simulation `SCORE 10`), and `LIVES n` with 1 ≤ n ≤ 3 (simulation `LIVES 2`).
  - No `GAME OVER` text appears.

**swarm**
- **Steps:** below 30,000,000 (about 11–12 million expected).
- **expect.out:** empty; there is no `swarm/expect.screen`.
- **frames:** `"frames": 20`.
- **Exact counts.** Every name appears with exactly this count, and no other name appears:

  | name | count | name | count |
  |---|---|---|---|
  | `wb_gfx.screen` | 1 | `wb_gfx.set_alpha` | 42 |
  | `wb_gfx.create_image` | 4 | `wb_gfx.rect` | 21 |
  | `wb_gfx.set_pixel` | 152 | `wb_gfx.draw_text` | 63 |
  | `wb_gfx.clear` | 21 | `wb_gfx.flip` | 21 |
  | `wb_gfx.draw_sprite` | 103500 | `wb_in.key_hit` | 105 |
  | `wb_gfx.millisecs` | 21 | | |

  103,500 = 3 × 5,000 + 5 × 5,500 + 5 × 5,000 + 8 × 4,500: EQUALS in frame 3 added 500, and MINUS in frames 8 and 13 took 500 away each time.
- **last:** 56 `wb_gfx.draw_sprite` entries `[h,x,y,0,1,0]` with h from 1 to 4, 0 < x < 640 and 26 < y < 360, then in this order:
  - `wb_gfx.millisecs` `[]`;
  - `wb_gfx.set_alpha` `[0.6]`;
  - `wb_gfx.rect` `[0,0,640,26,0,f]`, where f is the filled flag;
  - `wb_gfx.set_alpha` `[1]`;
  - `wb_gfx.draw_text` `[10,5,"4500 sprites",16777215]`;
  - `wb_gfx.draw_text` `[160,5,"60 fps",9240480]`;
  - `wb_gfx.draw_text` `[260,5,"+/- or arrows: more or fewer, Esc quits",11187410]`;
  - `wb_gfx.flip` `[]`.

- [ ] **Step 9: Run the full package test**

```bash
go test ./internal/wasbas/examples/ -count=1
```
Expected: `ok  aurago/internal/wasbas/examples` (12 demos; L1 and L2 logs equal the goldens).

- [ ] **Step 10: Vet and format**

```bash
go vet ./internal/wasbas/examples/ && gofmt -l internal/wasbas/examples
```
Expected: no output, exit status 0.

- [ ] **Step 11: Run the Node harness**

```bash
npm run test:wasbas
```
Expected: `wasbas: … cases, … runs, 12 demos OK`. A `command log differs from expect.log` failure means Go and JS disagree; report BLOCKED with the lines.

- [ ] **Step 12: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): catcher and swarm graphics demos" -- internal/wasbas/examples/examples_test.go internal/wasbas/examples/catcher/main.bas internal/wasbas/examples/catcher/meta.json internal/wasbas/examples/catcher/expect.json internal/wasbas/examples/catcher/expect.out internal/wasbas/examples/catcher/expect.log internal/wasbas/examples/swarm/main.bas internal/wasbas/examples/swarm/meta.json internal/wasbas/examples/swarm/expect.json internal/wasbas/examples/swarm/expect.out internal/wasbas/examples/swarm/expect.log
```
Expected:
- detect-changes shows only these paths, with no `partial` or `truncated` flag;
- commit-paths prints one commit with 11 files.

### Task E3: breaker and cave

**Files:**
- Modify: `internal/wasbas/examples/examples_test.go` (`pendingDemos` becomes empty)
- Modify: `internal/wasbas/examples/examples.go` (one package-doc line, Part 0 §15)
- Create: `internal/wasbas/examples/breaker/main.bas`, `meta.json`, `expect.json`
- Create: `internal/wasbas/examples/cave/main.bas`, `meta.json`, `expect.json`
- Create (generated, reviewed): `internal/wasbas/examples/breaker/expect.out`, `expect.log`, `internal/wasbas/examples/cave/expect.out`, `expect.log`
- Test: `go test ./internal/wasbas/examples/ -count=1`, `go test ./internal/server -run 'TestWasBasExamplesListIsLocalized' -count=1`, `npm run test:wasbas`

- [ ] **Step 1: Impact check**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "pendingDemos" --direction upstream --repo .
grep -n "pendingDemos" internal/wasbas/examples/*.go
```
Expected: the same as in E2 Step 1. On HIGH or CRITICAL, stop and report BLOCKED.

- [ ] **Step 2: Mark breaker and cave as shipped**

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
var pendingDemos = map[string]bool{"breaker": true, "cave": true}
```
New:
```go
var pendingDemos = map[string]bool{}
```

The gallery now also holds graphics programs, so the package doc says so (a comment only, no impact check needed):

Edit: `internal/wasbas/examples/examples.go`
Old:
```go
// console programs that show what WasBas can do, one folder <id>/ each with
```
New:
```go
// console and graphics programs that show what WasBas can do, one folder <id>/ each with
```

- [ ] **Step 3: Write the breaker demo**

How the run goes, for the review (hand simulation):
- SPACE in frame 10 starts and launches; seed 166 gives vx −0.5.
- In frame 53 the ball breaks the bottom-row prism of column index 4 (+10).
- The paddle, still at x 320, returns it in frame 96 (ball x 277, inside the 45 px reach).
- Near frame 139 it breaks another bottom-row prism (+10), then hits the left wall.
- It falls past the paddle near frame 192 (`BALLS 2`).
- SPACE in frame 220 launches the next ball.
- LEFT (frames 300–319) moves the paddle from 320 to 180, and RIGHT (frames 440–480) moves it to 467.
- Only two launches happen, so the game cannot end.

File: `internal/wasbas/examples/breaker/main.bas`
```basic
' Prism Breaker
' ----------------------------------------------------------------------------
' Shows: a wall painted once into an image and erased pixel by pixel, ball
' physics, mouse, touch and keyboard control, additive light with SetBlend,
' sparks as particles, Sound effects and a home-made random generator.
'
' Bounce the ball into the wall of glass prisms. Steer the paddle with the
' mouse, a finger or the arrow keys; Space or a click launches the ball.
' Where the ball meets the paddle decides the angle it leaves at. Higher
' rows are worth more, and a cleared wall comes back for another round. A
' game has three balls; Esc quits.
' The whole wall is one image: a broken prism is erased from it with
' SetPixel, so drawing the wall costs a single DrawImage per frame. The glow
' around the ball and the sparks use additive blending, so overlapping light
' grows brighter instead of hiding what lies below.

Const SW = 640
Const SH = 360
Const COLS = 10
Const ROWS = 5
Const CELLW = 60
Const CELLH = 20
Const WALLX = 20
Const WALLY = 40
Const PADW = 80
Const PADY = 340
Const PADSPEED = 7
Const BALLSPEED = 4.5
Const SPARKS = 24

Screen SW, SH

' Prism state and row colours, spark directions and the spark ring buffer.
Dim alive(ROWS - 1, COLS - 1) As Boolean
Dim hueR(ROWS - 1) As Integer, hueG(ROWS - 1) As Integer, hueB(ROWS - 1) As Integer
Dim dirX(7) As Double, dirY(7) As Double
Dim sparkX(SPARKS - 1) As Double, sparkY(SPARKS - 1) As Double
Dim sparkVX(SPARKS - 1) As Double, sparkVY(SPARKS - 1) As Double
Dim sparkLife(SPARKS - 1) As Integer, sparkRow(SPARKS - 1) As Integer
Dim wall, ballImg, glowImg, padImg As Integer
Dim mode, score, prismsLeft, nextSpark, seed, entry As Integer ' mode: 0 title, 1 ball waits, 2 ball flies, 3 game over
Dim balls As Integer = 3
Dim lastMouse As Integer = -1
Dim ballX, ballY, vx, vy As Double
Dim padX As Double = SW / 2
Dim seeded, press As Boolean

' NextRandom returns 0 to span - 1 from a 32-bit linear congruential
' generator. Integer arithmetic wraps around, which the formula relies on.
Function NextRandom(span As Integer) As Integer
    seed = seed * 1103515245 + 12345
    Return ((seed \ 65536) And 32767) Mod span
End Function

' PaintPrism paints prism (r, c) into the wall image: a light rim at the top
' and left, a dark edge at the bottom and right, and two faces split by the
' diagonal.
Sub PaintPrism(r As Integer, c As Integer)
    Dim x, y, ink As Integer
    Dim rim As Integer = RGB(Min(hueR(r) + 80, 255), Min(hueG(r) + 80, 255), Min(hueB(r) + 80, 255))
    Dim faceA As Integer = RGB(hueR(r), hueG(r), hueB(r))
    Dim faceB As Integer = RGB(hueR(r) * 3 \ 4, hueG(r) * 3 \ 4, hueB(r) * 3 \ 4)
    Dim edge As Integer = RGB(hueR(r) \ 3, hueG(r) \ 3, hueB(r) \ 3)
    For y = 2 To CELLH - 3
        For x = 2 To CELLW - 3
            If y = 2 Or x = 2 Then
                ink = rim
            ElseIf y = CELLH - 3 Or x = CELLW - 3 Then
                ink = edge
            ElseIf (x - 2) * (CELLH - 4) < (CELLH - 3 - y) * (CELLW - 4) Then
                ink = faceA
            Else
                ink = faceB
            End If
            SetPixel wall, c * CELLW + x, r * CELLH + y, ink
        Next
    Next
End Sub

' BuildWall raises a full wall; prisms that still stand are not repainted.
Sub BuildWall()
    Dim r, c As Integer
    For r = 0 To ROWS - 1
        For c = 0 To COLS - 1
            If Not alive(r, c) Then
                PaintPrism r, c
                alive(r, c) = True
            End If
        Next
    Next
    prismsLeft = ROWS * COLS
End Sub

' MakeSprites paints the ball, the soft glow around it and the paddle.
Sub MakeSprites()
    Dim x, y, d As Integer
    ballImg = CreateImage(11, 11)
    glowImg = CreateImage(25, 25)
    padImg = CreateImage(PADW, 10)
    For y = 0 To 24
        For x = 0 To 24
            d = (x - 12) * (x - 12) + (y - 12) * (y - 12)
            If d <= 25 Then SetPixel ballImg, x - 7, y - 7, RGB(255, 255 - d * 3, 220 - d * 4)
            If d < 144 Then SetPixel glowImg, x, y, RGB((144 - d) \ 8, (144 - d) \ 3, (144 - d) \ 2)
        Next
    Next
    For y = 0 To 9
        For x = 0 To PADW - 1
            If (x >= 3 And x < PADW - 3) Or (y >= 2 And y <= 7) Then SetPixel padImg, x, y, RGB(90 + y * 14, 200 - y * 6, 255)
        Next
    Next
End Sub

' Launch sends the ball up from the paddle at a slightly random angle.
Sub Launch()
    vx = (NextRandom(7) - 3) / 2
    vy = -BALLSPEED
    mode = 2
    Sound 520, 40, 0
End Sub

' StartGame seeds the random generator on the first press, mends the wall
' and launches the first of three balls.
Sub StartGame()
    If Not seeded Then
        seed = Millisecs()
        seeded = True
    End If
    BuildWall
    score = 0
    balls = 3
    Launch
End Sub

' Smash breaks prism (r, c): it scores by row, erases the prism from the
' wall image, rings a tone that rises with the row and throws eight sparks.
Sub Smash(r As Integer, c As Integer)
    Dim x, y, k As Integer
    alive(r, c) = False
    prismsLeft -= 1
    score += (ROWS - r) * 10
    For y = 2 To CELLH - 3
        For x = 2 To CELLW - 3
            SetPixel wall, c * CELLW + x, r * CELLH + y, -1
        Next
    Next
    Sound 520 + (ROWS - r) * 110, 60, 2
    For k = 0 To 7
        sparkX(nextSpark) = WALLX + c * CELLW + CELLW \ 2
        sparkY(nextSpark) = WALLY + r * CELLH + CELLH \ 2
        sparkVX(nextSpark) = dirX(k) * (2 + NextRandom(3))
        sparkVY(nextSpark) = dirY(k) * (2 + NextRandom(3))
        sparkLife(nextSpark) = 24
        sparkRow(nextSpark) = r
        nextSpark = (nextSpark + 1) Mod SPARKS
    Next
    If prismsLeft = 0 Then BuildWall
End Sub

' LoseBall counts a ball that fell past the paddle; the next one waits on it.
Sub LoseBall()
    balls -= 1
    Sound 160, 300, 3
    If balls = 0 Then mode = 3 Else mode = 1
End Sub

' MoveBall moves the flying ball one frame and bounces it off the side
' walls, the ceiling, the paddle and the prisms.
Sub MoveBall()
    Dim r, c As Integer
    ballX += vx
    ballY += vy
    If ballX < 6 Or ballX > SW - 6 Then
        vx = -vx
        ballX += vx
        Sound 300, 20, 0
    End If
    If ballY < 6 Then
        vy = -vy
        ballY += vy
        Sound 300, 20, 0
    End If
    ' The further from the paddle's centre the ball lands, the flatter it leaves.
    If vy > 0 And ballY >= PADY - 10 And ballY <= PADY + 2 And Abs(ballX - padX) < PADW / 2 + 5 Then
        vy = -BALLSPEED
        vx = (ballX - padX) / 12
        Sound 440, 30, 1
    End If
    ' A prism under the ball centre that still stands breaks and bounces it.
    If ballY >= WALLY And ballY < WALLY + ROWS * CELLH And ballX >= WALLX And ballX < WALLX + COLS * CELLW Then
        r = CInt(Int((ballY - WALLY) / CELLH))
        c = CInt(Int((ballX - WALLX) / CELLW))
        If alive(r, c) Then
            vy = -vy
            Smash r, c
        End If
    End If
    If ballY > SH + 12 Then LoseBall
End Sub

' MovePaddle follows the arrow keys, or the mouse (or a finger) as soon as
' it moves. A waiting ball rides on the paddle.
Sub MovePaddle()
    Dim mx As Integer = MouseX()
    If KeyDown(KEY_LEFT) Then padX -= PADSPEED
    If KeyDown(KEY_RIGHT) Then padX += PADSPEED
    If mx <> lastMouse Then
        If lastMouse >= 0 Then padX = mx
        lastMouse = mx
    End If
    If padX < PADW / 2 Then padX = PADW / 2
    If padX > SW - PADW / 2 Then padX = SW - PADW / 2
    If mode <> 2 Then
        ballX = padX
        ballY = PADY - 9
    End If
End Sub

' DrawScene paints one frame. The glow and the sparks are added as light;
' each spark moves, falls a little and fades while it is drawn.
Sub DrawScene()
    Dim k, row, life As Integer
    Cls RGB(10, 8, 24)
    DrawImage wall, WALLX, WALLY
    SetBlend 1
    DrawSprite glowImg, ballX, ballY
    For k = 0 To SPARKS - 1
        If sparkLife(k) > 0 Then
            sparkLife(k) -= 1
            sparkX(k) += sparkVX(k)
            sparkY(k) += sparkVY(k)
            sparkVY(k) += 0.15
            row = sparkRow(k)
            life = sparkLife(k)
            Rect sparkX(k) - 2, sparkY(k) - 2, 4, 4, RGB(hueR(row) * life \ 24, hueG(row) * life \ 24, hueB(row) * life \ 24)
        End If
    Next
    SetBlend 0
    DrawSprite padImg, padX, PADY
    DrawSprite ballImg, ballX, ballY
    DrawText 12, 10, "SCORE " & score, RGB(255, 230, 150)
    DrawText SW - 92, 10, "BALLS " & balls, RGB(170, 230, 255)
    If mode = 0 Then
        TextSize 32
        DrawText 196, 170, "PRISM BREAKER", RGB(255, 240, 200)
        TextSize 16
        DrawText 136, 214, "Mouse, finger or arrow keys move the paddle.", RGB(200, 210, 255)
        DrawText 190, 238, "Space or a click starts the game.", RGB(200, 210, 255)
    ElseIf mode = 3 Then
        TextSize 32
        DrawText 236, 180, "GAME OVER", RGB(255, 160, 140)
        TextSize 16
        DrawText 214, 226, "Space or a click: new game", RGB(200, 210, 255)
    End If
End Sub

' Read the colours and directions, paint the pictures, then run until Esc.
For entry = 0 To ROWS - 1
    Read hueR(entry), hueG(entry), hueB(entry)
Next
For entry = 0 To 7
    Read dirX(entry), dirY(entry)
Next
wall = CreateImage(COLS * CELLW, ROWS * CELLH)
MakeSprites
BuildWall
Do
    If KeyHit(KEY_ESCAPE) Then End
    press = KeyHit(KEY_SPACE) Or MouseHit(1)
    MovePaddle
    Select Case mode
        Case 0, 3
            If press Then StartGame
        Case 1
            If press Then Launch
        Case Else
            MoveBall
    End Select
    DrawScene
    Flip
Loop

' Row colours (red, green, blue from the top row down) and unit vectors
' for the eight spark directions.
Data 255, 80, 110, 255, 170, 60, 140, 235, 90, 70, 200, 255, 175, 110, 255
Data 1, 0, 0.7071, 0.7071, 0, 1, -0.7071, 0.7071
Data -1, 0, -0.7071, -0.7071, 0, -1, 0.7071, -0.7071
```

File: `internal/wasbas/examples/breaker/meta.json`
```json
{
  "id": "breaker",
  "order": 12,
  "tags": ["game", "mouse", "sound"],
  "title": {
    "en": "Prism Breaker",
    "de": "Prismenbrecher"
  },
  "description": {
    "en": "Bounce a ball into a wall of glass prisms with the mouse, a finger or the arrow keys. Sparks in additive light, a wall painted into one image and sound effects.",
    "de": "Lenke einen Ball mit Maus, Finger oder Pfeiltasten in eine Wand aus Glasprismen. Funken in additivem Licht, eine in ein Bild gemalte Wand und Soundeffekte."
  }
}
```

File: `internal/wasbas/examples/breaker/expect.json`
```json
{
  "frames": 480,
  "key_events": [
    {"frame": 10, "key": "SPACE", "hold": 1},
    {"frame": 220, "key": "SPACE", "hold": 1},
    {"frame": 300, "key": "LEFT", "hold": 20},
    {"frame": 440, "key": "RIGHT", "hold": 60}
  ]
}
```

- [ ] **Step 4: Write the cave demo**

How the run goes, for the review (hand simulation):
- SPACE in frame 10 starts the flight at y 170.
- Each frame one fixed step moves the ship 3 px to the right.
- Thrust is held in frames 21–40, 61–80, …, 581–600, so the ship swings between y 170 and 190.
- Within the first 28 segments the cave gap is at least 186 px, and its centre stays between 120 and 240. Whatever the random walk, the rock stays above y 147 and below y 213, so the ship (±6 px) cannot crash in this run.
- In frame 600 the ship is at x 2090, `DISTANCE 177 m`.

File: `internal/wasbas/examples/cave/main.bas`
```basic
' Cave Flyer
' ----------------------------------------------------------------------------
' Shows: a scrolling, tilting Camera, physics in fixed time steps with
' FixedStep, keyboard, mouse and gamepad input (JoyDown), a ring buffer for
' an endless level, triangles, sprites painted in code and Sound.
'
' Fly a small ship through an endless cave. Hold Space, the up arrow, the
' mouse button or gamepad button 0 to climb; let go to sink. The cave gets
' narrower the further you fly, and touching the rock ends the flight.
' Space, a click or button 0 starts a new one; Esc quits.
' The physics runs in fixed steps of 1/60 s, so the ship flies the same on
' fast and slow displays: FixedStep tells how many steps the time since the
' last frame holds. The cave is made of segments 80 pixels wide; a ring of
' 16 of them holds the part around the ship, and new ones are added ahead
' as it flies. The camera follows the ship and leans with its climb.

Const SW = 640
Const SH = 360
Const SEG = 80
Const RING = 16
Const DT = 1 / 60
Const PULL = 0.2
Const FLY = 3
Const STARTX = 320
Const STARTY = 170

Screen SW, SH

' capTop and capBot hold the rock edges of the segments in the ring.
Dim capTop(RING - 1) As Integer, capBot(RING - 1) As Integer
Dim shipImg, flameImg, mode, made, center, seed, best As Integer ' mode: 0 title, 1 flying, 2 crashed
Dim shipX As Double = STARTX
Dim shipY As Double = STARTY
Dim vy As Double
Dim thrust, seeded, pad, padWas, press As Boolean

' NextRandom returns 0 to span - 1 from a 32-bit linear congruential
' generator. Integer arithmetic wraps around, which the formula relies on.
Function NextRandom(span As Integer) As Integer
    seed = seed * 1103515245 + 12345
    Return ((seed \ 65536) And 32767) Mod span
End Function

' MakeShip paints the ship (a hull, a cockpit and a red fin) and its flame.
Sub MakeShip()
    Dim x, y As Integer
    shipImg = CreateImage(26, 14)
    flameImg = CreateImage(8, 10)
    For y = 0 To 13
        For x = 0 To 25
            If (x - 15) * (x - 15) + (y - 6) * (y - 6) <= 6 Then
                SetPixel shipImg, x, y, RGB(120, 220, 255)
            ElseIf (x - 12) * (x - 12) * 16 + (y - 8) * (y - 8) * 144 <= 2304 Then
                SetPixel shipImg, x, y, RGB(215 - y * 7, 220 - y * 7, 235 - y * 5)
            ElseIf x <= 6 And y >= x + 1 And y < 8 Then
                SetPixel shipImg, x, y, RGB(220, 70, 60)
            End If
        Next
    Next
    For y = 0 To 9
        For x = 0 To 7
            If Abs(2 * x - 7) <= 10 - y Then
                If y < 4 Then
                    SetPixel flameImg, x, y, RGB(255, 240, 150)
                Else
                    SetPixel flameImg, x, y, RGB(255, 150 - y * 10, 40)
                End If
            End If
        Next
    Next
End Sub

' AddSegment appends the next segment to the ring. The gap shrinks from 240
' to 110 pixels while its centre wanders up and down.
Sub AddSegment()
    Dim gap As Integer = Max(110, 240 - 2 * made)
    Dim k As Integer = made Mod RING
    center = center + NextRandom(41) - 20
    If center < 120 Then center = 120
    If center > 240 Then center = 240
    capTop(k) = center - gap \ 2
    capBot(k) = center + gap \ 2
    made += 1
End Sub

' FillCave adds segments until the cave reaches far enough ahead of the ship.
Sub FillCave()
    Do While made * SEG < shipX + 720
        AddSegment
    Loop
End Sub

' Distance is how far the ship has flown, in metres of 10 pixels.
Function Distance() As Integer
    Return CInt(Int((shipX - STARTX) / 10))
End Function

' StartGame seeds the random generator on the first press and builds a new
' cave in front of the ship.
Sub StartGame()
    If Not seeded Then
        seed = Millisecs()
        seeded = True
    End If
    shipX = STARTX
    shipY = STARTY
    vy = 0
    made = 0
    center = 180
    FillCave
    mode = 1
    Sound 330, 80, 1
    Sound 660, 120, 1
End Sub

' Crash ends the flight; the best distance stays for the next one.
Sub Crash()
    mode = 2
    thrust = False
    best = Max(best, Distance())
    Sound 120, 250, 3
    Sound 70, 450, 3
End Sub

' StepShip advances the ship by one fixed step of 1/60 s and checks it
' against the rock edges, interpolated between the segments around it.
Sub StepShip()
    Dim j, k, k1 As Integer
    Dim f, top, bot As Double
    thrust = KeyDown(KEY_SPACE) Or KeyDown(KEY_UP) Or MouseDown(1) Or JoyDown(0)
    If thrust Then vy -= PULL Else vy += PULL
    If vy < -4 Then vy = -4
    If vy > 4 Then vy = 4
    shipY += vy
    shipX += FLY
    FillCave
    j = CInt(Int(shipX / SEG))
    f = (shipX - j * SEG) / SEG
    k = j Mod RING
    k1 = (j + 1) Mod RING
    top = capTop(k) + (capTop(k1) - capTop(k)) * f
    bot = capBot(k) + (capBot(k1) - capBot(k)) * f
    If shipY - 6 < top Or shipY + 6 > bot Then Crash
End Sub

' DrawScene paints one frame: cave and ship through the camera, which looks
' ahead of the ship and leans with its climb, then the texts without it.
Sub DrawScene()
    Dim j, k, k1 As Integer
    Dim x As Double
    Dim k0 As Integer = CInt(Int((shipX - 180) / SEG))
    Cls RGB(12, 10, 26)
    Camera shipX + 160, SH / 2, 1, vy * 1.5
    For j = k0 To k0 + 9
        k = j Mod RING
        k1 = (j + 1) Mod RING
        x = j * SEG
        Triangle x, -60, x + SEG, -60, x, capTop(k), RGB(74, 58, 96)
        Triangle x + SEG, -60, x + SEG, capTop(k1), x, capTop(k), RGB(74, 58, 96)
        Triangle x, SH + 60, x + SEG, SH + 60, x, capBot(k), RGB(58, 70, 90)
        Triangle x + SEG, SH + 60, x + SEG, capBot(k1), x, capBot(k), RGB(58, 70, 90)
    Next
    If thrust Then DrawSprite flameImg, shipX - 4, shipY + 10, vy * 4
    DrawSprite shipImg, shipX, shipY, vy * 4
    CameraOff
    DrawText 12, 10, "DISTANCE " & Distance() & " m", RGB(255, 230, 160)
    DrawText SW - 130, 10, "BEST " & best & " m", RGB(170, 220, 255)
    If mode = 0 Then
        TextSize 32
        DrawText 226, 130, "CAVE FLYER", RGB(255, 240, 200)
        TextSize 16
        DrawText 96, 180, "Hold Space, Up, the mouse button or pad button 0 to climb.", RGB(200, 210, 255)
        DrawText 186, 204, "Space, a click or button 0 starts.", RGB(200, 210, 255)
    ElseIf mode = 2 Then
        TextSize 32
        DrawText 254, 140, "CRASHED", RGB(255, 150, 130)
        TextSize 16
        DrawText 172, 186, "Space, a click or button 0: fly again", RGB(200, 210, 255)
    End If
End Sub

' Paint the sprites and a first cave for the title, then run until Esc.
MakeShip
center = 180
FillCave
Do
    If KeyHit(KEY_ESCAPE) Then End
    ' Physics first: one step for every 1/60 s since the last frame.
    Do While FixedStep(DT)
        If mode = 1 Then StepShip
    Loop
    ' A pad button has no hit counter, so a press is down now but not before.
    pad = JoyDown(0)
    press = KeyHit(KEY_SPACE) Or KeyHit(KEY_UP) Or MouseHit(1) Or (pad And (Not padWas))
    padWas = pad
    If mode <> 1 And press Then StartGame
    DrawScene
    Flip
Loop
```

File: `internal/wasbas/examples/cave/meta.json`
```json
{
  "id": "cave",
  "order": 13,
  "tags": ["game", "camera", "physics"],
  "title": {
    "en": "Cave Flyer",
    "de": "Höhlenflieger"
  },
  "description": {
    "en": "Steer a ship through an endless cave: hold Space, the up arrow or gamepad button 0 to climb. A scrolling, tilting camera and physics in fixed steps.",
    "de": "Steuere ein Schiff durch eine endlose Höhle: Leertaste, Pfeil nach oben oder Gamepad-Taste 0 halten, um zu steigen. Eine mitlaufende, kippende Kamera und Physik in festen Schritten."
  }
}
```

File: `internal/wasbas/examples/cave/expect.json`
```json
{
  "frames": 600,
  "key_events": [
    {"frame": 10, "key": "SPACE", "hold": 1},
    {"frame": 21, "key": "SPACE", "hold": 20},
    {"frame": 61, "key": "UP", "hold": 20},
    {"frame": 101, "key": "SPACE", "hold": 20},
    {"frame": 141, "key": "UP", "hold": 20},
    {"frame": 181, "key": "SPACE", "hold": 20},
    {"frame": 221, "key": "UP", "hold": 20},
    {"frame": 261, "key": "SPACE", "hold": 20},
    {"frame": 301, "key": "UP", "hold": 20},
    {"frame": 341, "key": "SPACE", "hold": 20},
    {"frame": 381, "key": "UP", "hold": 20},
    {"frame": 421, "key": "SPACE", "hold": 20},
    {"frame": 461, "key": "UP", "hold": 20},
    {"frame": 501, "key": "SPACE", "hold": 20},
    {"frame": 541, "key": "UP", "hold": 20},
    {"frame": 581, "key": "SPACE", "hold": 20}
  ]
}
```

- [ ] **Step 5: Static checks**

```bash
grep -nwiE 'rnd|randomize|sin|cos|tan|atn|exp|log' internal/wasbas/examples/breaker/main.bas internal/wasbas/examples/cave/main.bas
grep -n '\^' internal/wasbas/examples/breaker/main.bas internal/wasbas/examples/cave/main.bas
wc -l internal/wasbas/examples/breaker/main.bas internal/wasbas/examples/cave/main.bas
```
Expected:
- the two greps print nothing;
- `wc` shows 287 and 199 lines (the limit is 300).

- [ ] **Step 6: Run the new demos and watch them fail on the missing goldens**

```bash
go test ./internal/wasbas/examples/ -run 'TestDemos/all/(breaker|cave)$' -count=1
```
Expected: FAIL with `breaker/expect.out is missing; …` and `cave/expect.out is missing; …`. Any other message: stop and report BLOCKED with the output.

- [ ] **Step 7: Generate the goldens (`-update`)**

```bash
go test ./internal/wasbas/examples/ -run 'TestDemos/all/(breaker|cave)$' -update -count=1 -v
```
Expected:
- PASS for both, logging `…, 480 frames` and `…, 600 frames`;
- `expect.out` and `expect.log` exist in both folders, and no `expect.screen` exists.

- [ ] **Step 8: Review the goldens**

Check every item. If one fails, stop and report BLOCKED with the file; do not edit goldens by hand.

**breaker**
- **Steps:** below 30,000,000 (about 2–4 million expected).
- **expect.out:** empty; there is no `breaker/expect.screen`.
- **frames:** `"frames": 480`.
- **Exact counts.** There are 481 frame bodies; the title shows in frames 0–9, and the game cannot end with two launches.

  | name | count | name | count |
  |---|---|---|---|
  | `wb_gfx.screen` | 1 | `wb_gfx.draw_text` | 992 |
  | `wb_gfx.create_image` | 4 | `wb_gfx.text_size` | 20 |
  | `wb_gfx.millisecs` | 1 | `wb_gfx.flip` | 481 |
  | `wb_gfx.clear` | 481 | `wb_in.key_hit` | 962 |
  | `wb_gfx.draw_image` | 481 | `wb_in.mouse_hit` | 481 |
  | `wb_gfx.set_blend` | 962 | `wb_in.key_down` | 962 |
  | `wb_gfx.draw_sprite` | 1443 | `wb_in.mouse_x` | 481 |

- **Remaining names:**
  - `wb_snd.tone` ≥ 3: the launch in frame 10, the first prism, and the paddle bounce in frame 96;
  - `wb_gfx.set_pixel` ≥ 45,696: the wall's 44,800 plus 896 per erased prism;
  - `wb_gfx.rect` ≥ 192: 8 sparks × 24 frames per broken prism;
  - no other names appear.
- **last:**
  - the final entry is `{"name":"wb_gfx.flip","args":[]}`;
  - the paddle entries `{"name":"wb_gfx.draw_sprite","args":[4,X,340,0,1,0]}` raise X by 7 from frame to frame and end at X = 467. That is RIGHT from frame 440, after LEFT in frames 300–319 moved the paddle from 320 to 180;
  - the wall entries are `[1,20,40]`;
  - `set_blend` alternates `[1]` and `[0]`;
  - the glow `[3,…]` and the ball `[2,…]` share x and y within a frame;
  - `draw_text` shows `SCORE n` with n ≥ 10, a multiple of 10 (simulation ≥ 20), and `BALLS 1` or `BALLS 2`;
  - no `GAME OVER` text appears.

**cave**
- **Steps:** below 30,000,000 (about 1–3 million expected).
- **expect.out:** empty; there is no `cave/expect.screen`.
- **frames:** `"frames": 600`.
- **Exact counts.** Every name appears with exactly this count, and no other name appears except `wb_gfx.set_pixel` (> 0):

  | name | count | name | count |
  |---|---|---|---|
  | `wb_gfx.screen` | 1 | `wb_gfx.text_size` | 20 |
  | `wb_gfx.create_image` | 2 | `wb_gfx.fixed_step` | 1201 |
  | `wb_gfx.millisecs` | 1 | `wb_gfx.flip` | 601 |
  | `wb_snd.tone` | 2 | `wb_in.key_hit` | 1803 |
  | `wb_gfx.clear` | 601 | `wb_in.mouse_hit` | 601 |
  | `wb_gfx.camera` | 601 | `wb_in.key_down` | 1180 |
  | `wb_gfx.camera_off` | 601 | `wb_in.mouse_down` | 590 |
  | `wb_gfx.triangle` | 24040 | `wb_in.joy_down` | 1191 |
  | `wb_gfx.draw_sprite` | 901 | | |
  | `wb_gfx.draw_text` | 1232 | | |

  What some of these numbers show:
  - `draw_sprite` 901 = 601 ship sprites + 300 flame sprites. The flame shows in the 15 key holds of 20 frames, so the key events show up as thrust.
  - `fixed_step` 1201 = one False before the first `Flip`, then one True and one False per frame.
  - `tone` 2 = only the start tones, so there was no crash.
- **last.** The 64 entries are the last 14 calls of frame 599 and the 50 calls of frame 600:
  - two `wb_gfx.fixed_step` entries `[0.016666666666666666]`;
  - `wb_gfx.camera` `[2250,180,1,a]` with a within 0.001 of −3;
  - 40 `wb_gfx.triangle` entries of 8 arguments each;
  - `wb_gfx.draw_sprite` entries for frame 599 `[1,2087,y,…,1,0]` with y within 0.001 of 181, and for frame 600 the flame `[2,2086,…]` and the ship `[1,2090,y,…,1,0]` with y within 0.001 of 179;
  - `draw_text` with `DISTANCE 176 m` and then `DISTANCE 177 m`, each followed by `BEST 0 m`;
  - no `CRASHED`.

- [ ] **Step 9: Run the package and server tests**

```bash
go test ./internal/wasbas/examples/ -count=1
go vet ./internal/wasbas/examples/ && gofmt -l internal/wasbas/examples
go test ./internal/server -run 'TestWasBasExamplesListIsLocalized' -count=1
```
Expected:
- `ok  aurago/internal/wasbas/examples` (14 demos: `TestDemoMeta` now sees all of `galleryIDs` with orders 1–14);
- no vet or gofmt output;
- `ok  aurago/internal/server`.

- [ ] **Step 10: Run the Node harness**

```bash
npm run test:wasbas
```
Expected: `wasbas: … cases, … runs, 14 demos OK`.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): breaker and cave graphics demos complete the P3 gallery" -- internal/wasbas/examples/examples_test.go internal/wasbas/examples/examples.go internal/wasbas/examples/breaker/main.bas internal/wasbas/examples/breaker/meta.json internal/wasbas/examples/breaker/expect.json internal/wasbas/examples/breaker/expect.out internal/wasbas/examples/breaker/expect.log internal/wasbas/examples/cave/main.bas internal/wasbas/examples/cave/meta.json internal/wasbas/examples/cave/expect.json internal/wasbas/examples/cave/expect.out internal/wasbas/examples/cave/expect.log
```
Expected:
- detect-changes shows only these paths, with no `partial` or `truncated` flag;
- commit-paths prints one commit with 12 files.

## Change requests to Part 0

1. **The task split and the gallery order clash with the P2 gallery tests.**
   - *Evidence:*
     - Part 0 §13 ships `catcher` (11) and `swarm` (14) in E2, and `breaker` (12) and `cave` (13) in E3.
     - `internal/wasbas/examples/examples_test.go:272` requires `IDs() == galleryIDs[:wantDemos]`, and `:291` requires `order == position + 1`.
     - `internal/server/wasbas_handlers_test.go:350`, `:355` and `:370` pin 10 demos and `Order == i+1`.
     - After E2 the gallery has orders 1–11 and 14, which no prefix with `order == i+1` can describe.
   - *What this plan does:* a `pendingDemos` set and `shippedDemos()` in `examples_test.go`; E3 empties the set, leaving `galleryIDs` at 14 and `wantDemos` at 14. The server test follows `examples.IDs()` with at least 10 demos, while `TestDemoMeta` keeps pinning the exact list.
   - *Proposed fix:* approve this. The alternative is to swap the split to E2 = catcher + breaker and E3 = cave + swarm, which would keep the prefix and make `pendingDemos` unnecessary.

2. **Host math is not bit-identical between Go and Node.**
   - *Evidence:*
     - `internal/wasbas/builtins/math.go:41-43` binds `Sin`/`Cos`/`Tan` (and likewise `Atn`, `Exp`, `Log`, `^`) to the `wb.math_*` host imports.
     - `internal/wasbas/host/machine.go:168-171` evaluates them with Go `math.Sin`, while the JS runtime uses `Math.sin`. These may differ in the last bit.
     - A demo whose logged arguments depend on them could pass in Go and fail the Node comparison of `last`.
   - *What this plan does:* none of the four demos uses them; spark directions come from DATA unit vectors.
   - *Proposed fix:* add to §9.2: "Demos with `frames` use no `Sin`, `Cos`, `Tan`, `Atn`, `Exp`, `Log` or `^` (host math is not bit-identical between engines)."

3. **Key names: case sensitivity is defined only for Go.**
   - *Evidence:* §4.5 (overview line 345) makes Go `KeyCode` case-insensitive. §7.6 (lines 616–618) says nothing about how `input.js` matches names. §4.7 test 2 and §10 use the lower-case `"right"`.
   - *What this plan does:* writes the table names in upper case (`SPACE`, `EQUALS`, …), which works with either matching.
   - *Proposed fix:* §7.6: "Key names are matched case-insensitively in Go and JS."

4. **`Command.Args` may be nil.**
   - *Evidence:* §4.6 (lines 388–396) says `Counts` and `Last` are "never nil", but says nothing about `Args`. An argument-less call such as `flip` could then serialize as `null` in Go and `[]` in JS.
   - *What this plan does:* `logOf` turns nil into `[]`.
   - *Proposed fix:* §4.6: "`Args` is never nil (`[]` for a call without arguments)."

5. **"The counts match the frames" is ambiguous.**
   - *Evidence:* §7.5 step 1 (line 587) together with §7.8 "recorded … whether it then fails or not" (line 640) means a run with `frames: N` logs N+1 `wb_gfx.flip` calls and N+1 bodies' worth of per-frame calls. §9.3 (line 746) only says "the counts match the frames".
   - *Proposed fix:* §9.3: "with `frames: N`, `wb_gfx.flip` and every once-per-frame call count N+1."

6. **Swarm keys.**
   - *Evidence:* §9.1 (line 729) says "+/−". In the key table (§4.5) "+" is Shift+`EQUALS` on US layouts, a different key on others, and there is no numpad row.
   - *What this plan does:* `swarm` also accepts ↑/↓.
   - *Proposed fix:* §9.1 row 14: "+/− or ↑/↓ change the count by 500".

7. **The package doc of `examples.go` is out of date.**
   - *Evidence:* `internal/wasbas/examples/examples.go:1-2` says the gallery holds "console programs". With P3 it also holds graphics programs, and §3 gives `examples.go` to no P3 part.
   - *Proposed fix:* allow E3 (or the docs task C6) to change that one comment line to "console and graphics programs".
