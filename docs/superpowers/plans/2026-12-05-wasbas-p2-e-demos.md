# WasBas P2 — Part E: Demo gallery

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the 10 demo programs of the IDE example gallery (P2-1) as the embedded Go package `internal/wasbas/examples` with the Part 0 §4.5 API. Every demo is tested in the Go interpreter (L1, and L2 IDE-Run with chaos seed 1) against reviewed goldens and built for Debug, IDE-Run and Release. In Node, every demo's wasm runs for all three profiles and must match the same goldens.
**Architecture:** One folder per demo: `<id>/main.bas` and `<id>/meta.json` are embedded; `expect.out`, `expect.screen` and the optional `expect.json` are test-only files. `examples.go` loads the embedded files once (`sync.Once`), normalizes CRLF to LF, sorts by `order` and serves `List`/`Get`/`IDs` with the German or the English texts. `examples_test.go` holds `TestDemos` (goldens, `-update`), `TestDemoMeta` (layout, meta, size) and `TestExamplesAPI`. `scripts/test-wasbas.mjs` gets a demo stage after the conformance stage.
**Tech Stack:** Go standard library (`embed`, `encoding/json`, `sync`), the P1 packages `compiler`, `interp`, `ir`, `project`, `diag`, `source`, the Node 22 harness `scripts/wasbas/node-host.mjs` and `wasbas-dev build`.
**Files:**
- `internal/wasbas/examples/examples.go`: package API (`Summary`, `Detail`, `List`, `Get`, `IDs`), embed and loader
- `internal/wasbas/examples/examples_test.go`: `TestDemos`, `TestDemoMeta`, `TestExamplesAPI`, `-update` golden writer
- `internal/wasbas/examples/{mandelbrot,primes,life,hanoi,queens,sortlab,pidigits,calc,adventure,snake}/main.bas`: the ten demos
- `internal/wasbas/examples/<id>/meta.json` (10): id, order, tags, EN/DE title and description
- `internal/wasbas/examples/<id>/expect.out` (10): golden stdout, generated with `-update` and then reviewed
- `internal/wasbas/examples/<id>/expect.screen` (10): golden final screen, generated with `-update` (every demo uses `Color`)
- `internal/wasbas/examples/{life,calc,adventure,snake}/expect.json`: hand-written test input (keys or stdin)
- `scripts/test-wasbas.mjs` (modify): demo stage (§9.4) and the new summary line
---

**Task order and batches.** Numbering follows Part 0 §13 without changes. E1 is in batch 1, E2–E5 in batch 2 (in this order, since each one raises `wantDemos`), and E6 in batch 3 (after E5 and after Part C's one-line edit to `scripts/test-wasbas.mjs`).

**Rules for every demo task.**
- Goldens come from the L1 interpreter run (`-update`) and are then reviewed against the task's checklist, which includes the Part 0 §9.3 items.
- If a demo stops with anything other than `done`, logs more than 30,000,000 L1 steps, gets a compile warning, or shows a wrong checklist value, stop and report BLOCKED with the test output. Do not raise `stepBudget` and do not edit a golden by hand.
- Demo sources must be written byte for byte as given; they are ASCII except where noted.

### Task E1: examples package, gallery tests, mandelbrot and primes

**Files:**
- Create: `internal/wasbas/examples/examples_test.go`
- Create: `internal/wasbas/examples/examples.go`
- Create: `internal/wasbas/examples/mandelbrot/main.bas`, `internal/wasbas/examples/mandelbrot/meta.json`
- Create: `internal/wasbas/examples/primes/main.bas`, `internal/wasbas/examples/primes/meta.json`
- Create (generated, reviewed): `internal/wasbas/examples/mandelbrot/expect.out`, `internal/wasbas/examples/mandelbrot/expect.screen`, `internal/wasbas/examples/primes/expect.out`, `internal/wasbas/examples/primes/expect.screen`
- Test: `internal/wasbas/examples/examples_test.go`

- [ ] **Step 1: Write the gallery tests**

File: `internal/wasbas/examples/examples_test.go`
```go
package examples

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/source"
)

var update = flag.Bool("update", false, "rewrite expect.out and expect.screen from the L1 interpreter run")

// galleryIDs is the order of the demo gallery (Part 0 section 9.1).
var galleryIDs = []string{"mandelbrot", "primes", "life", "hanoi", "queens", "sortlab", "pidigits", "calc", "adventure", "snake"}

// wantDemos is how many gallery demos exist so far; Part E raises it to 10.
const wantDemos = 2

// stepBudget is the L1 step limit of every demo (Part 0 section 9.2).
const stepBudget = 30_000_000

// l2StepFactor gives the L2 run, which adds fuel checks and resume code, room.
const l2StepFactor = 4

// runFuel is the L2 fuel refill, as in the conformance runner.
const runFuel = 10_000

// runTimeout keeps a slow or busy machine from failing a demo on wall time.
const runTimeout = time.Minute

// maxLines is the size limit of a demo's main.bas (Part 0 section 9.2).
const maxLines = 300

// forbiddenFuncs are the RNG helpers; demos use their own LCG (Part 0 section 9.2).
var forbiddenFuncs = []string{"$rt_rnd", "$rt_rnd_arg", "$rt_rnd_seed", "$rt_randomize_timer"}

// demoFiles are the only files a demo folder may hold.
var demoFiles = map[string]bool{"main.bas": true, "meta.json": true, "expect.out": true, "expect.json": true, "expect.screen": true}

var tagPattern = regexp.MustCompile(`^[a-z]+$`)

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
func TestDemos(t *testing.T) {
	start := time.Now()
	t.Run("all", func(t *testing.T) {
		for _, id := range IDs() {
			t.Run(id, func(t *testing.T) {
				t.Parallel()
				checkDemo(t, id)
			})
		}
	})
	t.Logf("%d demos in %v (budget 10 s, Part 0 section 9.2)", len(IDs()), time.Since(start).Round(time.Millisecond))
}

// checkDemo runs the checks of TestDemos for one demo.
func checkDemo(t *testing.T, id string) {
	ctx := context.Background()
	d, ok := Get(id, "en")
	if !ok {
		t.Fatalf("Get(%q) found nothing", id)
	}
	p := project.FromFiles(d.Files)
	in := readInput(t, id)
	limit := int64(stepBudget)
	if in.MaxSteps > 0 {
		limit = in.MaxSteps
	}

	l1 := compiler.IR(ctx, p, ir.L1, ir.ProfileNone)
	if msgs := diagLines(l1.FileSet, l1.Diagnostics, diag.Warning); len(msgs) > 0 || l1.Module == nil {
		t.Fatalf("L1 compile (a demo has no errors and no warnings):\n%s", strings.Join(msgs, "\n"))
	}
	for _, name := range forbiddenFuncs {
		if l1.Module.FuncByName(name) != nil {
			t.Errorf("the module contains %s; demos use their own LCG instead of Rnd and Randomize", name)
		}
	}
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

	for _, prof := range []ir.Profile{ir.ProfileDebug, ir.ProfileIDERun, ir.ProfileRelease} {
		b := compiler.Build(ctx, p, prof)
		if msgs := diagLines(b.FileSet, b.Diagnostics, diag.Error); len(msgs) > 0 || b.Wasm == nil {
			t.Errorf("build %s:\n%s", prof, strings.Join(msgs, "\n"))
		}
	}
}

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
	screen := filepath.Join(id, "expect.screen")
	if !r.ScreenTouched {
		if err := os.Remove(screen); err != nil && !errors.Is(err, fs.ErrNotExist) {
			t.Fatal(err)
		}
		return
	}
	if err := os.WriteFile(screen, []byte(r.Screen), 0o644); err != nil {
		t.Fatal(err)
	}
}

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

// runDetail explains a run that did not end normally.
func runDetail(r interp.Result) string {
	switch {
	case r.Error != nil:
		return fmt.Sprintf(" (error %d at line %d: %s)", r.Error.Number, r.Error.Line, r.Error.Message)
	case r.Internal != "":
		return " (internal: " + r.Internal + ")"
	case r.Stop == interp.StopStepLimit:
		return fmt.Sprintf(" (after %d steps; Part 0 section 9.2 allows %d at L1)", r.Steps, stepBudget)
	}
	return ""
}

// firstDiff shows the first line where want and got differ.
func firstDiff(want, got string) string {
	w, g := strings.Split(want, "\n"), strings.Split(got, "\n")
	for i := 0; i < len(w) || i < len(g); i++ {
		if i >= len(w) || i >= len(g) || w[i] != g[i] {
			var wl, gl string
			if i < len(w) {
				wl = w[i]
			}
			if i < len(g) {
				gl = g[i]
			}
			return fmt.Sprintf("line %d:\nwant %q\n got %q", i+1, wl, gl)
		}
	}
	return "(the texts are equal)"
}

// diagLines formats the diagnostics that are at least as severe as upTo
// (diag.Error is the most severe, so diag.Warning also lists errors).
func diagLines(fset *source.FileSet, ds []diag.Diagnostic, upTo diag.Severity) []string {
	var out []string
	for _, d := range ds {
		if d.Severity <= upTo {
			out = append(out, diag.Format(fset, d))
		}
	}
	return out
}

// readInput reads the optional expect.json of a demo.
func readInput(t *testing.T, id string) demoInput {
	t.Helper()
	var in demoInput
	raw, ok := readOptional(t, id, "expect.json")
	if !ok {
		return in
	}
	dec := json.NewDecoder(strings.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&in); err != nil {
		t.Fatalf("%s/expect.json: %v", id, err)
	}
	if in.MaxSteps < 0 || in.MaxSteps > stepBudget {
		t.Fatalf("%s/expect.json: max_steps %d is outside 0..%d", id, in.MaxSteps, stepBudget)
	}
	return in
}

// readGolden reads a golden file that must exist.
func readGolden(t *testing.T, id, name string) string {
	t.Helper()
	text, ok := readOptional(t, id, name)
	if !ok {
		t.Fatalf("%s/%s is missing; generate it with: go test ./internal/wasbas/examples -run TestDemos -update", id, name)
	}
	return text
}

// readOptional reads a file of a demo folder with CRLF normalized to LF;
// ok is false when the file does not exist.
func readOptional(t *testing.T, id, name string) (string, bool) {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(id, name))
	if errors.Is(err, fs.ErrNotExist) {
		return "", false
	}
	if err != nil {
		t.Fatal(err)
	}
	return strings.ReplaceAll(string(raw), "\r\n", "\n"), true
}

// readMeta reads and strictly decodes a demo's meta.json.
func readMeta(t *testing.T, id string) meta {
	t.Helper()
	raw, ok := readOptional(t, id, "meta.json")
	if !ok {
		t.Fatalf("%s/meta.json is missing", id)
	}
	m, err := decodeMeta([]byte(raw))
	if err != nil {
		t.Fatalf("%s/meta.json: %v", id, err)
	}
	return m
}

// TestDemoMeta checks the gallery layout: the ids and their order, the
// folders and their files, meta.json, and the header and size of main.bas.
func TestDemoMeta(t *testing.T) {
	if p := loadProblems(); len(p) > 0 {
		t.Fatalf("the loader skipped demos:\n%s", strings.Join(p, "\n"))
	}
	want := galleryIDs[:wantDemos]
	if got := IDs(); !slices.Equal(got, want) {
		t.Fatalf("IDs() = %v, want %v", got, want)
	}
	entries, err := os.ReadDir(".")
	if err != nil {
		t.Fatal(err)
	}
	var dirs []string
	for _, e := range entries {
		if e.IsDir() {
			dirs = append(dirs, e.Name())
		}
	}
	if sorted := slices.Sorted(slices.Values(want)); !slices.Equal(dirs, sorted) {
		t.Errorf("demo folders %v, want %v", dirs, sorted)
	}
	for i, id := range want {
		m := readMeta(t, id)
		if m.ID != id || m.Order != i+1 {
			t.Errorf("%s/meta.json: id %q order %d, want id %q order %d", id, m.ID, m.Order, id, i+1)
		}
		if len(m.Title) != 2 || m.Title["en"] == "" || m.Title["de"] == "" {
			t.Errorf("%s/meta.json: title needs exactly a non-empty en and de text, got %v", id, m.Title)
		}
		if len(m.Description) != 2 || m.Description["en"] == "" || m.Description["de"] == "" {
			t.Errorf("%s/meta.json: description needs exactly a non-empty en and de text, got %v", id, m.Description)
		}
		if len(m.Tags) == 0 || len(m.Tags) > 4 {
			t.Errorf("%s/meta.json: %d tags, want 1 to 4", id, len(m.Tags))
		}
		for _, tag := range m.Tags {
			if !tagPattern.MatchString(tag) {
				t.Errorf("%s/meta.json: tag %q is not one lowercase word", id, tag)
			}
		}
		src, ok := readOptional(t, id, "main.bas")
		if !ok {
			t.Fatalf("%s/main.bas is missing", id)
		}
		if n := len(strings.Split(strings.TrimSuffix(src, "\n"), "\n")); n > maxLines {
			t.Errorf("%s/main.bas: %d lines, the limit is %d", id, n, maxLines)
		}
		if !strings.HasPrefix(src, "' ") {
			t.Errorf("%s/main.bas does not start with its header comment", id)
		}
		files, err := os.ReadDir(id)
		if err != nil {
			t.Fatal(err)
		}
		for _, f := range files {
			if f.IsDir() || !demoFiles[f.Name()] {
				t.Errorf("%s: unexpected entry %q", id, f.Name())
			}
		}
		if _, ok := readOptional(t, id, "expect.out"); !ok {
			t.Errorf("%s/expect.out is missing", id)
		}
	}
}

// TestExamplesAPI checks List, Get and IDs: German titles for "de" with the
// English fallback, the two project files in order, and ok == false for an
// unknown id (Part 0 section 9.3).
func TestExamplesAPI(t *testing.T) {
	ids := IDs()
	if len(ids) != wantDemos {
		t.Fatalf("IDs() = %v, want %d demos", ids, wantDemos)
	}
	de, en := List("de"), List("en")
	if len(de) != len(ids) || len(en) != len(ids) {
		t.Fatalf("List(\"de\") has %d and List(\"en\") %d demos, want %d", len(de), len(en), len(ids))
	}
	for i, id := range ids {
		m := readMeta(t, id)
		wantDE := Summary{ID: id, Title: m.Title["de"], Description: m.Description["de"], Tags: m.Tags, Order: m.Order}
		wantEN := Summary{ID: id, Title: m.Title["en"], Description: m.Description["en"], Tags: m.Tags, Order: m.Order}
		if !reflect.DeepEqual(de[i], wantDE) {
			t.Errorf("List(\"de\")[%d] = %+v, want %+v", i, de[i], wantDE)
		}
		if !reflect.DeepEqual(en[i], wantEN) {
			t.Errorf("List(\"en\")[%d] = %+v, want %+v", i, en[i], wantEN)
		}
		got, ok := Get(id, "de")
		if !ok || !reflect.DeepEqual(got.Summary, wantDE) {
			t.Errorf("Get(%q, \"de\") = %+v, %v; want %+v", id, got.Summary, ok, wantDE)
		}
		src, _ := readOptional(t, id, "main.bas")
		wantFiles := []project.File{
			{Path: "wasbas.json", Text: "{\n  \"entry\": \"src/main.bas\"\n}\n"},
			{Path: "src/main.bas", Text: src},
		}
		if !reflect.DeepEqual(got.Files, wantFiles) {
			t.Errorf("Get(%q).Files is not wasbas.json + src/main.bas with the demo source", id)
		}
		if p := project.FromFiles(got.Files); p.Entry != "src/main.bas" {
			t.Errorf("Get(%q): project entry %q, want src/main.bas", id, p.Entry)
		}
	}
	if got := List("fr"); !reflect.DeepEqual(got, en) {
		t.Error("List(\"fr\") does not fall back to English")
	}
	if got := List("de-DE"); !reflect.DeepEqual(got, de) {
		t.Error("List(\"de-DE\") is not German")
	}
	if _, ok := Get("no-such-demo", "de"); ok {
		t.Error("Get of an unknown id reported ok")
	}
	list := List("en")
	list[0].Tags[0] = "changed"
	if List("en")[0].Tags[0] == "changed" {
		t.Error("List shares its Tags slices with the package")
	}
}
```

- [ ] **Step 2: Run the tests and watch them fail**

```bash
go test ./internal/wasbas/examples/ -count=1
```
Expected: FAIL, build error in the test package: `undefined: IDs` (also `undefined: Get`, `undefined: List`, `undefined: loadProblems`, `undefined: meta`, `undefined: decodeMeta`).

- [ ] **Step 3: Write the package**

File: `internal/wasbas/examples/examples.go`
```go
// Package examples is the WasBas demo gallery (Part 0 sections 4.5 and 9):
// console programs that show what WasBas can do, one folder <id>/ each with
// main.bas and meta.json. The test files next to them (expect.out,
// expect.screen, expect.json) are not embedded.
package examples

import (
	"bytes"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"sort"
	"strings"
	"sync"

	"aurago/internal/wasbas/project"
)

//go:embed */main.bas */meta.json
var demoFS embed.FS

// entryPath is where main.bas lives in the project a demo opens as.
const entryPath = "src/main.bas"

// manifestText is the wasbas.json of every demo project.
const manifestText = "{\n  \"entry\": \"src/main.bas\"\n}\n"

// Summary describes one demo in the gallery.
type Summary struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Description string   `json:"description"`
	Tags        []string `json:"tags"`
	Order       int      `json:"order"`
}

// Detail is one demo with its project files.
type Detail struct {
	Summary
	Files []project.File `json:"-"` // wasbas.json + src/main.bas, in this order
}

// meta is the decoded meta.json of a demo.
type meta struct {
	ID          string            `json:"id"`
	Order       int               `json:"order"`
	Tags        []string          `json:"tags"`
	Title       map[string]string `json:"title"`
	Description map[string]string `json:"description"`
}

// demo is one loaded demo.
type demo struct {
	meta   meta
	source string
}

var (
	loadOnce sync.Once
	demos    []demo
	problems []string
)

// List returns all demos sorted by Order, localized ("de" or EN fallback).
func List(lang string) []Summary {
	ds := all()
	out := make([]Summary, 0, len(ds))
	for _, d := range ds {
		out = append(out, d.summary(lang))
	}
	return out
}

// Get returns one demo; ok is false for an unknown id.
func Get(id, lang string) (Detail, bool) {
	for _, d := range all() {
		if d.meta.ID != id {
			continue
		}
		files := []project.File{
			{Path: project.ManifestName, Text: manifestText},
			{Path: entryPath, Text: d.source},
		}
		return Detail{Summary: d.summary(lang), Files: files}, true
	}
	return Detail{}, false
}

// IDs returns the ids in Order.
func IDs() []string {
	ds := all()
	out := make([]string, 0, len(ds))
	for _, d := range ds {
		out = append(out, d.meta.ID)
	}
	return out
}

// all returns the demos sorted by Order and loads them on first use.
func all() []demo {
	loadOnce.Do(func() { demos, problems = loadAll(demoFS) })
	return demos
}

// loadProblems lists the demo folders the loader skipped and why.
func loadProblems() []string {
	all()
	return problems
}

// loadAll loads every folder of fsys as a demo. A folder with a missing or
// invalid meta.json or main.bas is skipped and reported in the second result.
func loadAll(fsys fs.FS) ([]demo, []string) {
	entries, err := fs.ReadDir(fsys, ".")
	if err != nil {
		return nil, []string{err.Error()}
	}
	var out []demo
	var bad []string
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		d, err := loadDemo(fsys, e.Name())
		if err != nil {
			bad = append(bad, e.Name()+": "+err.Error())
			continue
		}
		out = append(out, d)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].meta.Order != out[j].meta.Order {
			return out[i].meta.Order < out[j].meta.Order
		}
		return out[i].meta.ID < out[j].meta.ID
	})
	return out, bad
}

// loadDemo reads one demo folder. The id must equal the folder name and the
// English title and description must be set; main.bas is normalized to LF.
func loadDemo(fsys fs.FS, dir string) (demo, error) {
	raw, err := fs.ReadFile(fsys, path.Join(dir, "meta.json"))
	if err != nil {
		return demo{}, err
	}
	m, err := decodeMeta(raw)
	if err != nil {
		return demo{}, fmt.Errorf("meta.json: %w", err)
	}
	if m.ID != dir {
		return demo{}, fmt.Errorf("meta.json: id %q differs from the folder name", m.ID)
	}
	if m.Title["en"] == "" || m.Description["en"] == "" {
		return demo{}, errors.New("meta.json: the English title and description are required")
	}
	src, err := fs.ReadFile(fsys, path.Join(dir, "main.bas"))
	if err != nil {
		return demo{}, err
	}
	return demo{meta: m, source: strings.ReplaceAll(string(src), "\r\n", "\n")}, nil
}

// decodeMeta parses meta.json strictly: unknown fields are an error.
func decodeMeta(raw []byte) (meta, error) {
	var m meta
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&m); err != nil {
		return meta{}, err
	}
	return m, nil
}

// summary localizes a demo. Tags is a copy, so callers may change it.
func (d demo) summary(lang string) Summary {
	return Summary{ID: d.meta.ID, Title: pick(d.meta.Title, lang), Description: pick(d.meta.Description, lang), Tags: append([]string{}, d.meta.Tags...), Order: d.meta.Order}
}

// pick returns the German text for "de", "de-DE" or "de_AT" when there is
// one, and the English text otherwise.
func pick(texts map[string]string, lang string) string {
	l := strings.ToLower(lang)
	if l == "de" || strings.HasPrefix(l, "de-") || strings.HasPrefix(l, "de_") {
		if s := texts["de"]; s != "" {
			return s
		}
	}
	return texts["en"]
}
```

- [ ] **Step 4: Write the mandelbrot demo**

File: `internal/wasbas/examples/mandelbrot/main.bas`
```basic
' Mandelbrot in colour
' ----------------------------------------------------------------------------
' Shows: Double arithmetic, nested loops, a function, DATA tables, Color,
' Locate and Timer.
'
' Every character cell is one point c of the complex plane. The program
' iterates z = z * z + c until |z| > 2 or MAXITER steps have passed. The step
' count picks a glyph and one of the 16 console colours, so bands of equal
' escape speed become coloured contour lines around the set. Points that
' never escape belong to the Mandelbrot set and stay black.
' A character cell is about twice as tall as it is wide, so a row covers
' twice the distance of a column and the set keeps its shape.

Const COLS = 80
Const ROWS = 24
Const MAXITER = 160
Const BANDS = 12
Const XMIN = -2.4
Const XMAX = 1.0
Const DX = (XMAX - XMIN) / COLS
Const DY = 2 * DX
Const YTOP = DY * ROWS / 2

' Escape returns how many steps z = z * z + c needs to leave the circle of
' radius 2, or MAXITER if it never does. zx2 and zy2 keep the squares, so a
' step costs three multiplications.
Function Escape(cx As Double, cy As Double) As Integer
    Dim zx As Double = 0
    Dim zy As Double = 0
    Dim zx2 As Double = 0
    Dim zy2 As Double = 0
    Dim n As Integer = 0
    Do While n < MAXITER AndAlso zx2 + zy2 <= 4
        zy = 2 * zx * zy + cy
        zx = zx2 - zy2 + cx
        zx2 = zx * zx
        zy2 = zy * zy
        n += 1
    Loop
    Return n
End Function

' Fixed2 writes a number of zero or more with two decimals: 0.5 -> "0.50".
Function Fixed2(x As Double) As String
    Dim hundredths As Long = CLng(Int(x * 100 + 0.5))
    Return Str(hundredths \ 100) & "." & Right("0" & Str(hundredths Mod 100), 2)
End Function

' The colour bands come from the DATA lines at the end: the highest step
' count of a band, its glyph and its colour. Fast escapes are dim blues; the
' slow ones close to the border of the set are bright.
Dim bandMax(1 To BANDS) As Integer
Dim bandGlyph(1 To BANDS) As String
Dim bandInk(1 To BANDS) As Integer
Dim b As Integer
For b = 1 To BANDS
    Read bandMax(b), bandGlyph(b), bandInk(b)
Next

Dim started As Double = Timer
Dim row As Integer
Dim col As Integer
Dim steps As Integer
Dim re As Double
Dim im As Double
Dim ink As Integer = -1

Cls
For row = 1 To ROWS
    ' Rows are centred on the real axis, so the picture is symmetric.
    im = YTOP - (row - 0.5) * DY
    For col = 1 To COLS
        re = XMIN + (col - 0.5) * DX
        steps = Escape(re, im)
        If steps >= MAXITER Then
            Print " ";
        Else
            b = 1
            Do While steps > bandMax(b)
                b += 1
            Loop
            ' Change the colour only when it differs from the cell before.
            If bandInk(b) <> ink Then
                ink = bandInk(b)
                Color ink
            End If
            Print bandGlyph(b);
        End If
    Next
    ' The row is full and the cursor waits behind column 80; end the line.
    Print
Next

' Timer counts seconds since midnight; add a day if midnight passed.
Dim seconds As Double = Timer - started
If seconds < 0 Then seconds += 86400
Dim title As String = " Mandelbrot set   re " & XMIN & " .. " & XMAX & "   " & MAXITER & " iterations"
Dim timing As String = Fixed2(seconds) & " s"
Locate 25, 1
Color 15, 1
Print title; Space(COLS - Len(title) - Len(timing)); timing;
Color 7, 0
Sleep

Data 1, ".", 1, 2, ":", 9, 3, "-", 3, 4, "=", 11
Data 5, "+", 2, 7, "*", 10, 9, "o", 14, 12, "O", 6
Data 17, "%", 12, 27, "&", 4, 50, "#", 13, 159, "@", 15
```

File: `internal/wasbas/examples/mandelbrot/meta.json`
```json
{
  "id": "mandelbrot",
  "order": 1,
  "tags": ["math", "color", "loops"],
  "title": {
    "en": "Mandelbrot in colour",
    "de": "Mandelbrot in Farbe"
  },
  "description": {
    "en": "The Mandelbrot set as 80 x 24 coloured characters: Double arithmetic, nested loops, a DATA table of 12 colour bands and the elapsed time.",
    "de": "Die Mandelbrot-Menge aus 80 x 24 farbigen Zeichen: Double-Arithmetik, verschachtelte Schleifen, eine DATA-Tabelle mit 12 Farbstufen und die Rechenzeit."
  }
}
```

- [ ] **Step 5: Write the primes demo**

File: `internal/wasbas/examples/primes/main.bas`
```basic
' Prime sieve to two million
' ----------------------------------------------------------------------------
' Shows: Boolean arrays, array parameters, integer loops, string formatting
' and raw speed.
'
' The sieve of Eratosthenes crosses out every multiple of every prime; the
' numbers that are left are the primes. This version runs on a 2-3 wheel: it
' stores only numbers of the form 6k - 1 and 6k + 1, because every other
' number is divisible by 2 or 3. That saves two thirds of the memory and of
' the work. Slot i stands for the number 3 * i + 1 + (i And 1):
' 1, 5, 7, 11, 13, 17, 19, 23, 25, ...
' The table counts the primes below each power of ten. The share column and
' the bars show how the primes thin out as the numbers grow.

Const LIMIT = 2000000
Const SLOTS = LIMIT \ 3 + 1
Const ROWCOUNT = 7
Const BARWIDTH = 30

' NumberAt returns the number that slot i stands for.
Function NumberAt(i As Integer) As Integer
    Return 3 * i + 1 + (i And 1)
End Function

' Sieve crosses out the composite numbers. The multiples of a prime p that
' survive the wheel are p * m with m = 6k - 1 or m = 6k + 1, from m = p on.
' They form two chains that grow by 6 * p, which is 2 * p slots.
Sub Sieve(crossed() As Boolean)
    Dim i As Integer = 1
    Dim p As Integer = 5
    Dim j As Integer
    Dim stride As Integer
    crossed(0) = True ' slot 0 is the number 1, which is not a prime
    Do While p * p < LIMIT
        If Not crossed(i) Then
            stride = 2 * p
            ' First chain: p * p, p * (p + 6), p * (p + 12), ...
            j = (p * p) \ 3
            Do While j < SLOTS
                crossed(j) = True
                j += stride
            Loop
            ' Second chain: from p * (p + 2) if p = 6k - 1, else from p * (p + 4).
            j = (p * (p + 4 - 2 * (i And 1))) \ 3
            Do While j < SLOTS
                crossed(j) = True
                j += stride
            Loop
        End If
        i += 1
        p = NumberAt(i)
    Loop
End Sub

' CountPrimes counts the slots first to last that are not crossed out.
Function CountPrimes(crossed() As Boolean, first As Integer, last As Integer) As Integer
    Dim i As Integer
    Dim count As Integer = 0
    For i = first To last
        If Not crossed(i) Then count += 1
    Next
    Return count
End Function

' LastSlotBelow returns the highest slot whose number is below ceiling.
Function LastSlotBelow(ceiling As Integer) As Integer
    Dim i As Integer = (ceiling - 1) \ 3
    Do While NumberAt(i) >= ceiling
        i -= 1
    Loop
    Return i
End Function

' Grouped writes n with thousands separators: 148933 -> "148,933".
Function Grouped(n As Integer) As String
    Dim digits As String = Str(n)
    Dim tail As String = ""
    Do While Len(digits) > 3
        tail = "," & Right(digits, 3) & tail
        digits = Left(digits, Len(digits) - 3)
    Loop
    Return digits & tail
End Function

' Fixed2 writes a number of zero or more with two decimals: 7.8498 -> "7.85".
Function Fixed2(x As Double) As String
    Dim hundredths As Long = CLng(Int(x * 100 + 0.5))
    Return Str(hundredths \ 100) & "." & Right("0" & Str(hundredths Mod 100), 2)
End Function

' PadLeft right-aligns text in a field of the given width.
Function PadLeft(text As String, size As Integer) As String
    If Len(text) >= size Then Return text
    Return Space(size - Len(text)) & text
End Function

Dim composite(SLOTS - 1) As Boolean
Dim bounds(1 To ROWCOUNT) As Integer
Dim below(1 To ROWCOUNT) As Integer
Dim k As Integer
Dim fromSlot As Integer = 0
Dim toSlot As Integer
Dim found As Integer = 2 ' the wheel skips 2 and 3, so they are counted here
Dim share As Double

bounds(1) = 10
For k = 2 To ROWCOUNT - 1
    bounds(k) = bounds(k - 1) * 10
Next
bounds(ROWCOUNT) = LIMIT

Dim started As Double = Timer
Sieve composite
' Count range by range, so the sieve is scanned only once.
For k = 1 To ROWCOUNT
    toSlot = LastSlotBelow(bounds(k))
    found += CountPrimes(composite, fromSlot, toSlot)
    below(k) = found
    fromSlot = toSlot + 1
Next
' The largest prime is in the last slot that is not crossed out.
Dim largest As Integer = SLOTS - 1
Do While composite(largest)
    largest -= 1
Loop
Dim seconds As Double = Timer - started
If seconds < 0 Then seconds += 86400 ' the clock passed midnight

Cls
Color 14
Print "  Prime sieve to "; Grouped(LIMIT)
Color 8
Print "  Sieve of Eratosthenes on a 2-3 wheel: only 6k - 1 and 6k + 1 are stored."
Print
Color 15
Print PadLeft("below", 13); PadLeft("primes", 13); PadLeft("share", 10)
Color 8
Print "  "; String(72, &H2500)
For k = 1 To ROWCOUNT
    share = below(k) * 100 / bounds(k)
    Color 7
    Print PadLeft(Grouped(bounds(k)), 13);
    Color 10
    Print PadLeft(Grouped(below(k)), 13);
    Color 11
    Print PadLeft(Fixed2(share), 10); " %   ";
    Color 14
    Print String(CInt(Int(share * BARWIDTH / 40 + 0.5)), &H2501)
Next
Color 8
Print "  "; String(72, &H2500)
Print
Color 7
Print "  Largest prime below "; Grouped(LIMIT); ": ";
Color 15
Print Grouped(NumberAt(largest))
Color 7
Print "  Numbers in the sieve: "; Grouped(SLOTS); " of "; Grouped(LIMIT); " (one third)"
Print "  Time: "; Fixed2(seconds); " s"
```

File: `internal/wasbas/examples/primes/meta.json`
```json
{
  "id": "primes",
  "order": 2,
  "tags": ["math", "arrays", "speed"],
  "title": {
    "en": "Prime sieve to two million",
    "de": "Primzahlsieb bis zwei Millionen"
  },
  "description": {
    "en": "The sieve of Eratosthenes on a 2-3 wheel finds all 148,933 primes below two million, counts them per power of ten and shows how they thin out.",
    "de": "Das Sieb des Eratosthenes auf einem 2-3-Rad findet alle 148.933 Primzahlen unter zwei Millionen, zählt sie je Zehnerpotenz und zeigt, wie sie seltener werden."
  }
}
```

- [ ] **Step 6: Run the tests without goldens**

```bash
go test ./internal/wasbas/examples/ -count=1
```
Expected: FAIL. Everything compiles. `TestDemos/all/mandelbrot` and `TestDemos/all/primes` fail with `mandelbrot/expect.out is missing; generate it with: go test ./internal/wasbas/examples -run TestDemos -update` (and the same for primes). `TestDemoMeta` fails only with `expect.out is missing` for both. `TestExamplesAPI` passes. If a compile error or warning is reported instead (the `L1 compile` message), stop and report BLOCKED.

- [ ] **Step 7: Generate the goldens (`-update`)**

This step writes `expect.out` and `expect.screen` for mandelbrot and primes from the L1 interpreter run, then compares the L2 chaos run and the three builds against them.
```bash
go test ./internal/wasbas/examples/ -run TestDemos -update -count=1 -v
```
Expected: PASS, with `L1: <n> steps (limit 30000000)` logged for both demos. These four files now exist: `mandelbrot/expect.out`, `mandelbrot/expect.screen`, `primes/expect.out`, `primes/expect.screen`.

- [ ] **Step 8: Review the goldens**

Open the four files and check every item. If any item fails, stop and report BLOCKED with the file content; do not edit goldens by hand.
- mandelbrot steps: the logged L1 step count is below 5,000,000.
- mandelbrot `expect.out`:
  - exactly 24 lines of 80 characters, each ending in `\n`;
  - then a 25th line of exactly 80 characters with no final newline: it starts with ` Mandelbrot set   re -2.4 .. 1   160 iterations` and ends with `0.00 s`;
  - the image lines start and end with a glyph (`.` at the far left and right), not a space;
  - a region of spaces (the set) around the middle of the picture, with the long spike at the left;
  - line k equals line 25 − k (the picture is symmetric about the real axis); at most a few cells on band borders may differ.
- mandelbrot `expect.screen`: the same 25 rows. Only the status row can lose trailing spaces (it has none), so the screen equals `expect.out` plus a final `\n`.
- primes steps: the logged L1 step count is below 30,000,000 (about 20 million expected).
- primes `expect.out` starts with `  Prime sieve to 2,000,000`. Then come the subtitle, a blank line, the header `        below       primes     share` and a rule of 72 `─`.
- primes table rows, `below` → `primes` → `share`, with one bar of `━` per row:
  - 10 → 4 → 40.00 (30 `━`);
  - 100 → 25 → 25.00;
  - 1,000 → 168 → 16.80;
  - 10,000 → 1,229 → 12.29;
  - 100,000 → 9,592 → 9.59;
  - 1,000,000 → 78,498 → 7.85;
  - 2,000,000 → **148,933** (Part 0 §9.3) → 7.45.
- primes summary lines: `  Largest prime below 2,000,000: 1,999,993`, then `  Numbers in the sieve: 666,667 of 2,000,000 (one third)`, then `  Time: 0.00 s` as the last line, ending in `\n`.
- primes `expect.screen`: the same lines, with trailing spaces removed per row.

- [ ] **Step 9: Run the full package test**

```bash
go test ./internal/wasbas/examples/ -count=1
```
Expected: `ok  aurago/internal/wasbas/examples` (TestDemos, TestDemoMeta and TestExamplesAPI pass).

- [ ] **Step 10: Vet and format**

```bash
go vet ./internal/wasbas/examples/ && gofmt -l internal/wasbas/examples
```
Expected: no output, exit status 0.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): examples package with the mandelbrot and primes demos" -- internal/wasbas/examples/examples.go internal/wasbas/examples/examples_test.go internal/wasbas/examples/mandelbrot/main.bas internal/wasbas/examples/mandelbrot/meta.json internal/wasbas/examples/mandelbrot/expect.out internal/wasbas/examples/mandelbrot/expect.screen internal/wasbas/examples/primes/main.bas internal/wasbas/examples/primes/meta.json internal/wasbas/examples/primes/expect.out internal/wasbas/examples/primes/expect.screen
```
Expected: detect-changes lists only the new `internal/wasbas/examples` files, with no `partial` or `truncated` flag. commit-paths prints one commit with 10 files.

### Task E2: life and hanoi demos

**Files:**
- Modify: `internal/wasbas/examples/examples_test.go` (`wantDemos` 2 → 4)
- Create: `internal/wasbas/examples/life/main.bas`, `internal/wasbas/examples/life/meta.json`, `internal/wasbas/examples/life/expect.json`
- Create: `internal/wasbas/examples/hanoi/main.bas`, `internal/wasbas/examples/hanoi/meta.json`
- Create (generated, reviewed): `internal/wasbas/examples/life/expect.out`, `internal/wasbas/examples/life/expect.screen`, `internal/wasbas/examples/hanoi/expect.out`, `internal/wasbas/examples/hanoi/expect.screen`
- Test: `internal/wasbas/examples/examples_test.go`

- [ ] **Step 1: Expect four demos**

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
const wantDemos = 2
```
New:
```go
const wantDemos = 4
```

- [ ] **Step 2: Run the tests and watch them fail**

```bash
go test ./internal/wasbas/examples/ -count=1
```
Expected: FAIL. `TestDemoMeta` reports `IDs() = [mandelbrot primes], want [mandelbrot primes life hanoi]`. `TestExamplesAPI` reports `IDs() = [mandelbrot primes], want 4 demos`. `TestDemos` passes.

- [ ] **Step 3: Write the life demo**

File: `internal/wasbas/examples/life/main.bas`
```basic
' Game of Life
' ----------------------------------------------------------------------------
' Shows: 2D arrays with wrap-around, DATA strings, animation with Locate and
' Sleep, and InKey.
'
' John Conway's cellular automaton: a live cell with two or three live
' neighbours survives, a dead cell with exactly three is born, and every
' other cell dies or stays empty. The field wraps around at its edges, so a
' glider that leaves at the bottom comes back at the top. It starts with Bill
' Gosper's glider gun, which fires a new glider every 30 generations.
' Each cell keeps the number of its live neighbours. A generation first
' collects the cells that change and then toggles them; only a toggled cell
' updates the counts of its eight neighbours, so quiet regions cost little.

Const FH = 21
Const FW = 78
Const TOP = 3
Const LEFTCOL = 2
Const GENERATIONS = 120
Const DELAY = 50

Dim alive(1 To FH, 1 To FW) As Boolean
Dim nbrs(1 To FH, 1 To FW) As Integer
Dim rowUp(1 To FH) As Integer
Dim rowDown(1 To FH) As Integer
Dim colLeft(1 To FW) As Integer
Dim colRight(1 To FW) As Integer
Dim changeY(1 To FH * FW) As Integer
Dim changeX(1 To FH * FW) As Integer
Dim population As Integer = 0
Dim generation As Integer = 0

' Ink gives every band of 13 columns its own colour.
Function Ink(x As Integer) As Integer
    Select Case x \ 13
        Case 0
            Ink = 9
        Case 1
            Ink = 11
        Case 2
            Ink = 10
        Case 3
            Ink = 14
        Case 4
            Ink = 12
        Case Else
            Ink = 13
    End Select
End Function

' Toggle flips one cell, draws it and updates the counts of its neighbours.
Sub Toggle(y As Integer, x As Integer)
    Dim above As Integer = rowUp(y)
    Dim beneath As Integer = rowDown(y)
    Dim west As Integer = colLeft(x)
    Dim east As Integer = colRight(x)
    Dim delta As Integer = 1
    alive(y, x) = Not alive(y, x)
    Locate TOP + y - 1, LEFTCOL + x - 1
    If alive(y, x) Then
        Color Ink(x)
        Print "O";
        population += 1
    Else
        Print " ";
        population -= 1
        delta = -1
    End If
    nbrs(above, west) += delta
    nbrs(above, x) += delta
    nbrs(above, east) += delta
    nbrs(y, west) += delta
    nbrs(y, east) += delta
    nbrs(beneath, west) += delta
    nbrs(beneath, x) += delta
    nbrs(beneath, east) += delta
End Sub

' NextGeneration finds every cell that changes, then toggles them all. The
' two passes keep the counts of the old generation while deciding.
Sub NextGeneration()
    Dim y As Integer
    Dim x As Integer
    Dim n As Integer
    Dim count As Integer = 0
    Dim c As Integer
    For y = 1 To FH
        For x = 1 To FW
            n = nbrs(y, x)
            If alive(y, x) Then
                If n < 2 Or n > 3 Then
                    count += 1
                    changeY(count) = y
                    changeX(count) = x
                End If
            ElseIf n = 3 Then
                count += 1
                changeY(count) = y
                changeX(count) = x
            End If
        Next
    Next
    For c = 1 To count
        Toggle changeY(c), changeX(c)
    Next
    generation += 1
End Sub

' ShowStatus writes the generation and the number of live cells.
Sub ShowStatus()
    Locate 1, 50
    Color 7
    Print "generation " & Right("   " & Str(generation), 4) & "   cells " & Right("    " & Str(population), 5);
End Sub

' DrawFrame draws a box around the field.
Sub DrawFrame()
    Dim y As Integer
    Color 8
    Locate TOP - 1, LEFTCOL - 1
    Print Chr(&H250C); String(FW, &H2500); Chr(&H2510);
    For y = TOP To TOP + FH - 1
        Locate y, LEFTCOL - 1
        Print Chr(&H2502);
        Locate y, LEFTCOL + FW
        Print Chr(&H2502);
    Next
    Locate TOP + FH, LEFTCOL - 1
    Print Chr(&H2514); String(FW, &H2500); Chr(&H2518);
End Sub

' Wrap-around tables: above row 1 is the last row, left of column 1 the last
' column, and so on.
Dim row As Integer
Dim col As Integer
For row = 1 To FH
    rowUp(row) = row - 1
    rowDown(row) = row + 1
Next
rowUp(1) = FH
rowDown(FH) = 1
For col = 1 To FW
    colLeft(col) = col - 1
    colRight(col) = col + 1
Next
colLeft(1) = FW
colRight(FW) = 1

Cls
DrawFrame
Locate 1, 2
Color 15
Print "Conway's Game of Life";
Color 8
Print "  -  Gosper glider gun";

' The gun, one DATA string per row; "O" is a live cell.
Dim pattern As String
For row = 1 To 9
    Read pattern
    For col = 1 To Len(pattern)
        If Mid(pattern, col, 1) = "O" Then Toggle row + 1, col + 1
    Next
Next
ShowStatus

Dim g As Integer
Dim k As String
Do
    For g = 1 To GENERATIONS
        Sleep DELAY
        NextGeneration
        ShowStatus
    Next
    ' Wait for a key: Q quits, any other key runs the next generations.
    Locate 25, 2
    Color 14
    Print "Q quits, any other key runs " & GENERATIONS & " more generations.";
    Sleep
    k = InKey
    Do While InKey <> ""
    Loop
    Locate 25, 2
    Print Space(60);
Loop Until k = "" OrElse UCase(k) = "Q"

Locate 25, 2
Color 7
Print "Stopped after " & generation & " generations.";

Data "........................O..........."
Data "......................O.O..........."
Data "............OO......OO............OO"
Data "...........O...O....OO............OO"
Data "OO........O.....O...OO.............."
Data "OO........O...O.OO....O.O..........."
Data "..........O.....O.......O..........."
Data "...........O...O...................."
Data "............OO......................"
```

File: `internal/wasbas/examples/life/meta.json`
```json
{
  "id": "life",
  "order": 3,
  "tags": ["simulation", "animation", "arrays"],
  "title": {
    "en": "Game of Life",
    "de": "Spiel des Lebens"
  },
  "description": {
    "en": "Conway's Game of Life on a field that wraps around at its edges: a Gosper glider gun fires gliders for 120 generations. Q quits.",
    "de": "Conways Spiel des Lebens auf einem Feld, das an den Rändern umläuft: Eine Gosper-Gleiterkanone schießt 120 Generationen lang Gleiter. Q beendet."
  }
}
```

The test input: the key `q` is read after the last generation (Part 0 §9.1).

File: `internal/wasbas/examples/life/expect.json`
```json
{
  "keys": "q"
}
```

- [ ] **Step 4: Write the hanoi demo**

File: `internal/wasbas/examples/hanoi/main.bas`
```basic
' Towers of Hanoi
' ----------------------------------------------------------------------------
' Shows: recursion, 2D arrays, string building and text animation with
' Locate, Color and Sleep.
'
' Move the tower of discs from peg A to peg C. Only one disc moves at a time,
' and a disc never lies on a smaller one. The recursive idea: to move n discs
' from A to C, move the top n - 1 discs out of the way to B, move the largest
' disc to C, then move the n - 1 discs from B on top of it. That takes
' 2^n - 1 moves, the minimum. Every move is animated: the disc rises above
' the pegs, slides across and drops.

Const DISCS = 6
Const BASEROW = 12
Const LIFTROW = 4
Const HALF = 6
Const DELAY = 15

Dim pegCol(1 To 3) As Integer
Dim stack(1 To 3, 1 To DISCS) As Integer
Dim height(1 To 3) As Integer
Dim moves As Integer = 0
Dim totalMoves As Integer = CInt(2 ^ DISCS) - 1

' DiscInk gives every disc size its own colour.
Function DiscInk(size As Integer) As Integer
    Select Case size
        Case 1
            DiscInk = 12
        Case 2
            DiscInk = 14
        Case 3
            DiscInk = 10
        Case 4
            DiscInk = 11
        Case 5
            DiscInk = 9
        Case Else
            DiscInk = 13
    End Select
End Function

' DrawDisc draws a disc of the given size centred on column centre.
Sub DrawDisc(size As Integer, row As Integer, centre As Integer)
    Locate row, centre - size
    Color DiscInk(size)
    Print Chr(&H255E); String(2 * size - 1, &H2550); Chr(&H2561);
End Sub

' EraseAt clears the space of the widest disc. On the pegs it redraws the rod.
Sub EraseAt(row As Integer, centre As Integer)
    Locate row, centre - HALF
    If row > LIFTROW Then
        Color 8
        Print Space(HALF); Chr(&H2551); Space(HALF);
    Else
        Print Space(2 * HALF + 1);
    End If
End Sub

' ShowMove writes the move counter and the progress bar.
Sub ShowMove(size As Integer, fromPeg As Integer, toPeg As Integer)
    Locate BASEROW + 3, 20
    Color 15
    Print "Move " & Right(" " & Str(moves), 2) & " of " & totalMoves & ":  disc " & size & " from " & Mid("ABC", fromPeg, 1) & " to " & Mid("ABC", toPeg, 1);
    Locate BASEROW + 5, 9
    Color 10
    Print String(moves, &H2501);
    Color 8
    Print String(totalMoves - moves, &H2500);
End Sub

' MoveDisc takes the top disc of fromPeg, lifts it above the pegs, slides it
' across and drops it onto toPeg.
Sub MoveDisc(fromPeg As Integer, toPeg As Integer)
    Dim size As Integer = stack(fromPeg, height(fromPeg))
    Dim row As Integer = BASEROW - height(fromPeg) + 1
    Dim x As Integer = pegCol(fromPeg)
    Dim stepX As Integer = 5
    Dim landing As Integer
    height(fromPeg) -= 1
    moves += 1
    ShowMove size, fromPeg, toPeg
    Do While row > LIFTROW
        EraseAt row, x
        row -= 1
        DrawDisc size, row, x
        Sleep DELAY
    Loop
    If pegCol(toPeg) < x Then stepX = -5
    Do While x <> pegCol(toPeg)
        EraseAt row, x
        x += stepX
        DrawDisc size, row, x
        Sleep DELAY
    Loop
    landing = BASEROW - height(toPeg)
    Do While row < landing
        EraseAt row, x
        row += 1
        DrawDisc size, row, x
        Sleep DELAY
    Loop
    height(toPeg) += 1
    stack(toPeg, height(toPeg)) = size
End Sub

' Solve moves n discs from fromPeg to toPeg and uses viaPeg as the spare.
Sub Solve(n As Integer, fromPeg As Integer, toPeg As Integer, viaPeg As Integer)
    If n = 0 Then Exit Sub
    Solve n - 1, fromPeg, viaPeg, toPeg
    MoveDisc fromPeg, toPeg
    Solve n - 1, viaPeg, toPeg, fromPeg
End Sub

Dim p As Integer
Dim r As Integer
Dim s As Integer
pegCol(1) = 15
pegCol(2) = 40
pegCol(3) = 65

Cls
Locate 1, 3
Color 14
Print "Towers of Hanoi";
Color 8
Print "  -  " & DISCS & " discs, one move at a time, never on a smaller disc";

' The rods, the base and the peg names.
For p = 1 To 3
    For r = LIFTROW + 1 To BASEROW
        EraseAt r, pegCol(p)
    Next
Next
Locate BASEROW + 1, 3
Color 6
Print String(75, &H2550);
For p = 1 To 3
    Locate BASEROW + 1, pegCol(p)
    Color 6
    Print Chr(&H2569);
    Locate BASEROW + 2, pegCol(p)
    Color 7
    Print Mid("ABC", p, 1);
Next

' All discs start on peg A, the largest at the bottom.
For s = DISCS To 1 Step -1
    height(1) += 1
    stack(1, height(1)) = s
    DrawDisc s, BASEROW - height(1) + 1, pegCol(1)
Next
Sleep 400

Solve DISCS, 1, 3, 2

Locate BASEROW + 7, 9
Color 14
Print "Solved in " & moves & " moves - the minimum for " & DISCS & " discs is 2^" & DISCS & " - 1 = " & totalMoves & ".";
Color 7
Sleep
```

File: `internal/wasbas/examples/hanoi/meta.json`
```json
{
  "id": "hanoi",
  "order": 4,
  "tags": ["recursion", "animation"],
  "title": {
    "en": "Towers of Hanoi",
    "de": "Türme von Hanoi"
  },
  "description": {
    "en": "Six discs move from peg A to peg C in 63 moves, the minimum. Recursion finds the moves, and every move is animated.",
    "de": "Sechs Scheiben wandern in 63 Zügen, dem Minimum, von Stab A nach Stab C. Die Rekursion findet die Züge, und jeder Zug ist animiert."
  }
}
```

- [ ] **Step 5: Generate the goldens (`-update`)**

This step writes `expect.out` and `expect.screen` for life and hanoi only, from the L1 run.
```bash
go test ./internal/wasbas/examples/ -run 'TestDemos/all/(life|hanoi)$' -update -count=1 -v
```
Expected: PASS for `TestDemos/all/life` and `TestDemos/all/hanoi`, each logging `L1: <n> steps (limit 30000000)`. The four golden files now exist.

- [ ] **Step 6: Review the goldens**

Check every item. If an item fails, stop and report BLOCKED with the file; do not edit goldens by hand.
- life steps: below 30,000,000 (about 10 million expected).
- life `expect.out`: one single line without `\n`, because all output uses `Locate`. It starts with `┌` followed by 78 `─` and `┐`, and ends with `Stopped after 120 generations.`.
- life `expect.screen` (rows as rendered, trailing spaces removed):
  - row 1: ` Conway's Game of Life  -  Gosper glider gun`, and from column 50 `generation  120   cells` plus the cell count;
  - row 2: `┌` + 78 `─` + `┐`;
  - rows 3–23: `│` at columns 1 and 80, with `O` cells inside;
  - the field shows the glider gun near the upper left and several five-cell gliders further down and to the right; the shapes need not be intact;
  - row 24: `└` + 78 `─` + `┘`;
  - row 25: ` Stopped after 120 generations.`.
- hanoi steps: below 1,000,000.
- hanoi `expect.out`: one single line without `\n`, ending with `Solved in 63 moves - the minimum for 6 discs is 2^6 - 1 = 63.` (Part 0 §9.3: 63 moves).
- hanoi `expect.screen` rows:
  - row 1: `  Towers of Hanoi  -  6 discs, one move at a time, never on a smaller disc`;
  - rows 5–12: the rods `║` at columns 15 and 40;
  - peg C (centre column 65) holds all six discs, from `╞═╡` on row 7 down to `╞═══════════╡` on row 12, and its rod shows on rows 5–6;
  - row 13: `═` from column 3 to 77, with `╩` at columns 15, 40 and 65;
  - row 14: `A`, `B` and `C` under the pegs;
  - row 15: `Move 63 of 63:  disc 1 from B to C`, starting at column 20;
  - row 17: 63 `━` from column 9;
  - row 19: the solved line.

- [ ] **Step 7: Run the full package test**

```bash
go test ./internal/wasbas/examples/ -count=1
```
Expected: `ok  aurago/internal/wasbas/examples`.

- [ ] **Step 8: Vet and format**

```bash
go vet ./internal/wasbas/examples/ && gofmt -l internal/wasbas/examples
```
Expected: no output, exit status 0.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): life and hanoi demos" -- internal/wasbas/examples/examples_test.go internal/wasbas/examples/life/main.bas internal/wasbas/examples/life/meta.json internal/wasbas/examples/life/expect.json internal/wasbas/examples/life/expect.out internal/wasbas/examples/life/expect.screen internal/wasbas/examples/hanoi/main.bas internal/wasbas/examples/hanoi/meta.json internal/wasbas/examples/hanoi/expect.out internal/wasbas/examples/hanoi/expect.screen
```
Expected: detect-changes shows only these paths, with no `partial` or `truncated` flag. commit-paths prints one commit with 10 files.

### Task E3: queens and sortlab demos

**Files:**
- Modify: `internal/wasbas/examples/examples_test.go` (`wantDemos` 4 → 6)
- Create: `internal/wasbas/examples/queens/main.bas`, `internal/wasbas/examples/queens/meta.json`
- Create: `internal/wasbas/examples/sortlab/main.bas`, `internal/wasbas/examples/sortlab/meta.json`
- Create (generated, reviewed): `internal/wasbas/examples/queens/expect.out`, `internal/wasbas/examples/queens/expect.screen`, `internal/wasbas/examples/sortlab/expect.out`, `internal/wasbas/examples/sortlab/expect.screen`
- Test: `internal/wasbas/examples/examples_test.go`

- [ ] **Step 1: Expect six demos**

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
const wantDemos = 4
```
New:
```go
const wantDemos = 6
```

- [ ] **Step 2: Run the tests and watch them fail**

```bash
go test ./internal/wasbas/examples/ -count=1
```
Expected: FAIL. `TestDemoMeta` reports `IDs() = [mandelbrot primes life hanoi], want [mandelbrot primes life hanoi queens sortlab]`. `TestExamplesAPI` reports `want 6 demos`.

- [ ] **Step 3: Write the queens demo**

File: `internal/wasbas/examples/queens/main.bas`
```basic
' N queens
' ----------------------------------------------------------------------------
' Shows: backtracking recursion, bit operations with And, Or and Not, Long
' counters, a table, and a chess board drawn with box characters.
'
' Place N queens on an N x N board so that no two attack each other: no two
' share a row, a column or a diagonal. The search fills the board row by row.
' Three bit masks remember the attacked columns and the squares attacked
' along both diagonals; free And -free picks the lowest free square in one
' step. When a row has no free square left, the search backs up and tries the
' next square in the row before. N = 2 and N = 3 have no solution at all.

Const MAXN = 10
Const SHOWN = 8
Const BOARDTOP = 3
Const BOARDLEFT = 42

Dim fullMask As Integer
Dim boardSize As Integer
Dim solutions As Long
Dim nodes As Long
Dim placed(1 To MAXN) As Integer
Dim firstBoard(1 To MAXN) As Integer

' ColumnOf turns a single bit into its column number: 1 -> 1, 2 -> 2, 4 -> 3.
Function ColumnOf(bit As Integer) As Integer
    Dim c As Integer = 1
    Dim rest As Integer = bit
    Do While rest > 1
        rest \= 2
        c += 1
    Loop
    Return c
End Function

' Place tries every free square of the given row. cols holds the attacked
' columns; diagL and diagR hold the squares attacked along the diagonals,
' already shifted to this row.
Sub Place(row As Integer, cols As Integer, diagL As Integer, diagR As Integer)
    Dim free As Integer
    Dim bit As Integer
    Dim i As Integer
    If cols = fullMask Then
        ' Every column holds a queen: one more solution.
        solutions += 1
        If boardSize = SHOWN AndAlso solutions = 1 Then
            For i = 1 To SHOWN
                firstBoard(i) = placed(i)
            Next
        End If
        Exit Sub
    End If
    free = fullMask And Not (cols Or diagL Or diagR)
    Do While free <> 0
        bit = free And -free ' the lowest free square
        free -= bit
        nodes += 1
        placed(row) = ColumnOf(bit)
        Place row + 1, cols Or bit, (diagL Or bit) * 2, (diagR Or bit) \ 2
    Loop
End Sub

' BoardLine builds one horizontal line of the board from three corner or
' junction characters.
Function BoardLine(leftCh As Integer, midCh As Integer, rightCh As Integer) As String
    Dim s As String = Chr(leftCh)
    Dim c As Integer
    For c = 1 To SHOWN - 1
        s &= String(3, &H2500) & Chr(midCh)
    Next
    Return s & String(3, &H2500) & Chr(rightCh)
End Function

' Grouped writes a number with thousands separators: 34815 -> "34,815".
Function Grouped(value As Long) As String
    Dim digits As String = Str(value)
    Dim tail As String = ""
    Do While Len(digits) > 3
        tail = "," & Right(digits, 3) & tail
        digits = Left(digits, Len(digits) - 3)
    Loop
    Return digits & tail
End Function

' PadLeft right-aligns text in a field of the given width.
Function PadLeft(text As String, size As Integer) As String
    If Len(text) >= size Then Return text
    Return Space(size - Len(text)) & text
End Function

' Fixed2 writes a number of zero or more with two decimals: 0.5 -> "0.50".
Function Fixed2(x As Double) As String
    Dim hundredths As Long = CLng(Int(x * 100 + 0.5))
    Return Str(hundredths \ 100) & "." & Right("0" & Str(hundredths Mod 100), 2)
End Function

Dim n As Integer
Dim started As Double = Timer
Dim seconds As Double
Dim rank As Integer
Dim square As Integer

Cls
Color 14
Print "  N queens - every solution by backtracking"
Print
Color 15
Print PadLeft("N", 7); PadLeft("solutions", 13); PadLeft("nodes", 13)
Color 8
Print "    "; String(29, &H2500)
For n = 1 To MAXN
    fullMask = fullMask * 2 + 1
    boardSize = n
    solutions = 0
    nodes = 0
    Place 1, 0, 0, 0
    Color 7
    Print PadLeft(Str(n), 7);
    Color 10
    Print PadLeft(Grouped(solutions), 13);
    Color 11
    Print PadLeft(Grouped(nodes), 13)
Next
seconds = Timer - started
If seconds < 0 Then seconds += 86400 ' the clock passed midnight
Color 8
Print "    "; String(29, &H2500)
Print
Color 7
Print "  A node is one queen placed"
Print "  while searching."
Print "  Time: "; Fixed2(seconds); " s"

' The first solution for N = 8, drawn on the right.
Locate BOARDTOP, BOARDLEFT + 2
Color 14
Print "First solution for N = " & SHOWN;
Locate BOARDTOP + 1, BOARDLEFT + 2
Color 8
Print "  a   b   c   d   e   f   g   h";
Locate BOARDTOP + 2, BOARDLEFT + 2
Print BoardLine(&H250C, &H252C, &H2510);
For rank = 1 To SHOWN
    Locate BOARDTOP + 1 + 2 * rank, BOARDLEFT
    Color 7
    Print Str(SHOWN + 1 - rank); " ";
    For square = 1 To SHOWN
        Color 8
        Print Chr(&H2502);
        If firstBoard(rank) = square Then
            Color 14
            Print " Q ";
        ElseIf (rank + square) Mod 2 = 1 Then
            Print " . ";
        Else
            Print "   ";
        End If
    Next
    Color 8
    Print Chr(&H2502);
    Locate BOARDTOP + 2 + 2 * rank, BOARDLEFT + 2
    If rank < SHOWN Then
        Print BoardLine(&H251C, &H253C, &H2524);
    Else
        Print BoardLine(&H2514, &H2534, &H2518);
    End If
Next
Color 7
```

File: `internal/wasbas/examples/queens/meta.json`
```json
{
  "id": "queens",
  "order": 5,
  "tags": ["recursion", "puzzle", "bits"],
  "title": {
    "en": "N queens",
    "de": "N-Damen-Problem"
  },
  "description": {
    "en": "Backtracking with bit masks counts every solution of the N queens puzzle for N = 1 to 10 and draws the first solution for N = 8.",
    "de": "Backtracking mit Bitmasken zählt alle Lösungen des N-Damen-Problems für N = 1 bis 10 und zeichnet die erste Lösung für N = 8."
  }
}
```

- [ ] **Step 4: Write the sortlab demo**

File: `internal/wasbas/examples/sortlab/main.bas`
```basic
' SortLab
' ----------------------------------------------------------------------------
' Shows: TYPE records, arrays of records, ByRef parameters, recursion, a
' home-made random number generator and a bar chart.
'
' Five sort algorithms sort the same 3,000 records. A record has a key, an id
' and a tag. Records compare by key, and by id when the keys are equal, so
' every algorithm must end with exactly the same order. Less counts the
' comparisons and SwapRec the swaps. Both take their records ByRef, so a
' record is never copied just to look at it. The keys come from a linear
' congruential generator (LCG) with a fixed seed: every run sorts the same
' data on every computer.

Const N = 3000
Const ALGOS = 5
Const BARWIDTH = 46

Type Rec
    key As Integer
    id As Integer
    tag As String
End Type

Dim master(1 To N) As Rec
Dim recs(1 To N) As Rec
Dim buf(1 To N) As Rec
Dim spare As Rec
Dim pivot As Rec
Dim compares As Long
Dim swaps As Long
Dim seed As Long = 20261205

' NextRandom advances the LCG and returns a number from 0 to span - 1. The
' high bits of the state are the most random ones.
Function NextRandom(ByRef state As Long, span As Integer) As Integer
    state = (state * 1103515245 + 12345) Mod 2147483648
    Return CInt((state \ 65536) Mod span)
End Function

' Less reports whether record a sorts before record b.
Function Less(ByRef a As Rec, ByRef b As Rec) As Boolean
    compares += 1
    If a.key <> b.key Then Return a.key < b.key
    Return a.id < b.id
End Function

' SwapRec exchanges two records; spare holds one of them for a moment.
Sub SwapRec(ByRef a As Rec, ByRef b As Rec)
    swaps += 1
    spare = a
    a = b
    b = spare
End Sub

' Shell sort: insertion sort over the shrinking gaps 1093, 364, ..., 4, 1.
Sub ShellSort()
    Dim gap As Integer = 1
    Dim i As Integer, j As Integer
    Do While gap < N \ 3
        gap = gap * 3 + 1
    Loop
    Do While gap >= 1
        For i = gap + 1 To N
            j = i
            Do While j > gap
                If Not Less(recs(j), recs(j - gap)) Then Exit Do
                SwapRec recs(j), recs(j - gap)
                j -= gap
            Loop
        Next
        gap \= 3
    Loop
End Sub

' Comb sort: bubble sort over gaps that shrink by a factor of 1.3.
Sub CombSort()
    Dim gap As Integer = N
    Dim sorted As Boolean = False
    Dim i As Integer
    Do While (gap > 1) Or (Not sorted)
        gap = (gap * 10) \ 13
        If gap < 1 Then gap = 1
        sorted = True
        For i = 1 To N - gap
            If Less(recs(i + gap), recs(i)) Then
                SwapRec recs(i), recs(i + gap)
                sorted = False
            End If
        Next
    Loop
End Sub

' Heap sort: SiftDown lets a record sink until both children are smaller.
Sub SiftDown(start As Integer, last As Integer)
    Dim root As Integer = start
    Dim child As Integer
    Do While root * 2 <= last
        child = root * 2
        If child < last AndAlso Less(recs(child), recs(child + 1)) Then child += 1
        If Not Less(recs(root), recs(child)) Then Exit Sub
        SwapRec recs(root), recs(child)
        root = child
    Loop
End Sub

Sub HeapSort()
    Dim i As Integer
    For i = N \ 2 To 1 Step -1
        SiftDown i, N
    Next
    For i = N To 2 Step -1
        SwapRec recs(1), recs(i)
        SiftDown 1, i - 1
    Next
End Sub

' Merge sort: sort both halves, then merge them through buf. It moves
' records instead of swapping them; each move counts in swaps.
Sub MergeSort(lo As Integer, hi As Integer)
    Dim middle As Integer, i As Integer, j As Integer, k As Integer
    If hi <= lo Then Exit Sub
    middle = (lo + hi) \ 2
    MergeSort lo, middle
    MergeSort middle + 1, hi
    i = lo
    j = middle + 1
    For k = lo To hi
        If j > hi OrElse (i <= middle AndAlso (Not Less(recs(j), recs(i)))) Then
            buf(k) = recs(i)
            i += 1
        Else
            buf(k) = recs(j)
            j += 1
        End If
    Next
    For k = lo To hi
        recs(k) = buf(k)
    Next
    swaps += hi - lo + 1
End Sub

' Quick sort: the median of three records is the pivot; then both parts are
' sorted on their own.
Sub QuickSort(lo As Integer, hi As Integer)
    Dim middle As Integer, i As Integer, j As Integer
    If hi <= lo Then Exit Sub
    middle = (lo + hi) \ 2
    If Less(recs(middle), recs(lo)) Then SwapRec recs(middle), recs(lo)
    If Less(recs(hi), recs(lo)) Then SwapRec recs(hi), recs(lo)
    If Less(recs(hi), recs(middle)) Then SwapRec recs(hi), recs(middle)
    pivot = recs(middle)
    i = lo
    j = hi
    Do While i <= j
        Do While Less(recs(i), pivot)
            i += 1
        Loop
        Do While Less(pivot, recs(j))
            j -= 1
        Loop
        If i <= j Then
            SwapRec recs(i), recs(j)
            i += 1
            j -= 1
        End If
    Loop
    QuickSort lo, j
    QuickSort i, hi
End Sub

' MakeRecords fills master with random keys from 0 to 9999 and short tags.
Sub MakeRecords()
    Dim i As Integer
    For i = 1 To N
        master(i).key = NextRandom(seed, 10000)
        master(i).id = i
        master(i).tag = Chr(65 + NextRandom(seed, 26)) & Chr(97 + NextRandom(seed, 26)) & Chr(97 + NextRandom(seed, 26))
    Next
End Sub

' ResetRecords copies the unsorted records into recs (a deep copy each).
Sub ResetRecords()
    Dim i As Integer
    For i = 1 To N
        recs(i) = master(i)
    Next
End Sub

' IsSorted checks the order and that every id is still there.
Function IsSorted() As Boolean
    Dim i As Integer
    Dim idSum As Long = recs(1).id
    For i = 2 To N
        If Less(recs(i), recs(i - 1)) Then Return False
        idSum += recs(i).id
    Next
    Return idSum = CLng(N) * (N + 1) \ 2
End Function

' Grouped writes a number with thousands separators: 34815 -> "34,815".
Function Grouped(value As Long) As String
    Dim digits As String = Str(value)
    Dim tail As String = ""
    Do While Len(digits) > 3
        tail = "," & Right(digits, 3) & tail
        digits = Left(digits, Len(digits) - 3)
    Loop
    Return digits & tail
End Function

' PadLeft right-aligns text in a field of the given width.
Function PadLeft(text As String, size As Integer) As String
    If Len(text) >= size Then Return text
    Return Space(size - Len(text)) & text
End Function

' Fixed2 writes a number of zero or more with two decimals: 0.5 -> "0.50".
Function Fixed2(x As Double) As String
    Dim hundredths As Long = CLng(Int(x * 100 + 0.5))
    Return Str(hundredths \ 100) & "." & Right("0" & Str(hundredths Mod 100), 2)
End Function

Dim names(1 To ALGOS) As String, okay(1 To ALGOS) As Boolean
Dim compareCount(1 To ALGOS) As Long, swapCount(1 To ALGOS) As Long
Dim seconds(1 To ALGOS) As Double
Dim started As Double
Dim algo As Integer, slot As Integer
Dim most As Long = 1

MakeRecords
For algo = 1 To ALGOS
    Read names(algo)
    ResetRecords
    compares = 0
    swaps = 0
    started = Timer
    Select Case algo
        Case 1
            ShellSort
        Case 2
            CombSort
        Case 3
            HeapSort
        Case 4
            MergeSort 1, N
        Case Else
            QuickSort 1, N
    End Select
    seconds(algo) = Timer - started
    If seconds(algo) < 0 Then seconds(algo) += 86400 ' the clock passed midnight
    compareCount(algo) = compares
    swapCount(algo) = swaps
    okay(algo) = IsSorted()
    If compareCount(algo) + swapCount(algo) > most Then most = compareCount(algo) + swapCount(algo)
Next

Cls
Color 14: Print "  SortLab - five algorithms sort the same "; Grouped(N); " records"
Color 8: Print "  Records compare by key (0 to 9999), then by id. Data from a fixed-seed LCG."
Print
Color 15: Print "  "; Left("algorithm" & Space(14), 14); PadLeft("compares", 10); PadLeft("swaps", 10); PadLeft("check", 9); PadLeft("time", 9)
Color 8: Print "  "; String(52, &H2500)
For algo = 1 To ALGOS
    Color 7: Print "  "; Left(names(algo) & Space(14), 14);
    Color 11: Print PadLeft(Grouped(compareCount(algo)), 10);
    Color 13: Print PadLeft(Grouped(swapCount(algo)), 10);
    If okay(algo) Then
        Color 10: Print PadLeft("sorted", 9);
    Else
        Color 12: Print PadLeft("WRONG", 9);
    End If
    Color 7: Print PadLeft(Fixed2(seconds(algo)) & " s", 9)
Next
Color 8: Print "  "; String(52, &H2500)
Print
' The chart: heavy bars for comparisons, light bars for swaps, scaled to the
' algorithm with the most work.
Color 7: Print "  "; Left("work:" & Space(14), 14);
Color 11: Print String(3, &H2501); " compares   ";
Color 13: Print String(3, &H2500); " swaps"
For algo = 1 To ALGOS
    Color 7: Print "  "; Left(names(algo) & Space(14), 14);
    Color 11: Print String(CInt(compareCount(algo) * BARWIDTH \ most), &H2501);
    Color 13: Print String(CInt(swapCount(algo) * BARWIDTH \ most), &H2500)
Next
Print
Color 7: Print "  Smallest keys:";
For slot = 1 To 5
    Print "  " & recs(slot).key & " (" & recs(slot).tag & ")";
Next
Print
Color 8: Print "  Merge sort moves records through a buffer; its swaps column counts moves."
Print "  An insertion sort would need about "; Grouped(CLng(N) * (N - 1) \ 4); " compares here."
Color 7: Print "  Press a key.";
Sleep

Data "Shell sort", "Comb sort", "Heap sort", "Merge sort", "Quick sort"
```

File: `internal/wasbas/examples/sortlab/meta.json`
```json
{
  "id": "sortlab",
  "order": 6,
  "tags": ["algorithms", "types", "byref"],
  "title": {
    "en": "SortLab",
    "de": "SortLab"
  },
  "description": {
    "en": "Five sort algorithms race on the same 3,000 TYPE records from a home-made random generator, with comparisons, swaps and a bar chart.",
    "de": "Fünf Sortierverfahren treten mit denselben 3.000 TYPE-Datensätzen aus einem eigenen Zufallsgenerator an, mit Vergleichen, Vertauschungen und Balkendiagramm."
  }
}
```

- [ ] **Step 5: Generate the goldens (`-update`)**

This step writes `expect.out` and `expect.screen` for queens and sortlab only, from the L1 run.
```bash
go test ./internal/wasbas/examples/ -run 'TestDemos/all/(queens|sortlab)$' -update -count=1 -v
```
Expected: PASS for both subtests, each logging `L1: <n> steps (limit 30000000)`. The four golden files now exist.

- [ ] **Step 6: Review the goldens**

Check every item. If an item fails, stop and report BLOCKED with the file; do not edit goldens by hand.
- queens steps: below 5,000,000.
- queens `expect.out`:
  - starts with `  N queens - every solution by backtracking`, a blank line, the header `      N    solutions        nodes` and a rule of 29 `─`;
  - the solutions column for N = 1 … 10 reads 1, 0, 0, 2, 10, 4, 40, 92, 352, 724 (Part 0 §9.3);
  - nodes: N = 1 → 1, N = 2 → 2, N = 3 → 5, then growing to five digits for N = 10;
  - then the closing rule and `  Time: 0.00 s`.
- queens `expect.screen`:
  - the table on the left;
  - from column 44, row 3: `First solution for N = 8`;
  - row 4: the file letters `a` … `h`;
  - rows 5–21: a board of `┌───┬` … `┐`, `├───┼` … `┤` and `└───┴` … `┘`;
  - rank labels `8` … `1` at column 42;
  - one ` Q ` per rank: rank 8 file a, 7 e, 6 h, 5 f, 4 c, 3 g, 2 b, 1 d (the solution 1 5 8 6 3 7 2 4);
  - ` . ` on the dark squares.
- sortlab steps: below 30,000,000 (about 20 million expected).
- sortlab `expect.out`:
  - header lines, then five rows (Shell sort, Comb sort, Heap sort, Merge sort, Quick sort);
  - every row ends `sorted` and `0.00 s`; compares and swaps are non-zero and different per algorithm;
  - the legend line `  work:` with `━━━ compares` and `─── swaps`;
  - five bars of at most 46 characters each;
  - `  Smallest keys:` followed by five entries with non-decreasing keys;
  - `  Merge sort moves records through a buffer; its swaps column counts moves.`;
  - `  An insertion sort would need about 2,249,250 compares here.`;
  - the last text is `  Press a key.` with no final newline.
- sortlab `expect.screen`: the same 23 rows; no row scrolled away (row 1 is the title).

- [ ] **Step 7: Run the full package test**

```bash
go test ./internal/wasbas/examples/ -count=1
```
Expected: `ok  aurago/internal/wasbas/examples`.

- [ ] **Step 8: Vet and format**

```bash
go vet ./internal/wasbas/examples/ && gofmt -l internal/wasbas/examples
```
Expected: no output, exit status 0.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): queens and sortlab demos" -- internal/wasbas/examples/examples_test.go internal/wasbas/examples/queens/main.bas internal/wasbas/examples/queens/meta.json internal/wasbas/examples/queens/expect.out internal/wasbas/examples/queens/expect.screen internal/wasbas/examples/sortlab/main.bas internal/wasbas/examples/sortlab/meta.json internal/wasbas/examples/sortlab/expect.out internal/wasbas/examples/sortlab/expect.screen
```
Expected: detect-changes shows only these paths, with no `partial` or `truncated` flag. commit-paths prints one commit with 9 files.

### Task E4: pidigits and calc demos

**Files:**
- Modify: `internal/wasbas/examples/examples_test.go` (`wantDemos` 6 → 8)
- Create: `internal/wasbas/examples/pidigits/main.bas`, `internal/wasbas/examples/pidigits/meta.json`
- Create: `internal/wasbas/examples/calc/main.bas`, `internal/wasbas/examples/calc/meta.json`, `internal/wasbas/examples/calc/expect.json`
- Create (generated, reviewed): `internal/wasbas/examples/pidigits/expect.out`, `internal/wasbas/examples/pidigits/expect.screen`, `internal/wasbas/examples/calc/expect.out`, `internal/wasbas/examples/calc/expect.screen`
- Test: `internal/wasbas/examples/examples_test.go`

- [ ] **Step 1: Expect eight demos**

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
const wantDemos = 6
```
New:
```go
const wantDemos = 8
```

- [ ] **Step 2: Run the tests and watch them fail**

```bash
go test ./internal/wasbas/examples/ -count=1
```
Expected: FAIL. `TestDemoMeta` reports `IDs() = [mandelbrot primes life hanoi queens sortlab], want [... pidigits calc]`. `TestExamplesAPI` reports `want 8 demos`.

- [ ] **Step 3: Write the pidigits demo**

File: `internal/wasbas/examples/pidigits/main.bas`
```basic
' 1,000 digits of pi
' ----------------------------------------------------------------------------
' Shows: Long arithmetic in arrays, nested loops, carries and string padding.
'
' A spigot algorithm lets the digits of pi drip out four at a time, using
' nothing but integer arithmetic. It starts from the series
'   pi = 2 + 1/3 * (2 + 2/5 * (2 + 3/7 * (2 + ...)))
' and treats it as a number in a mixed radix whose digits are all 2. Each
' pass multiplies that number by 10,000 and carries from right to left; the
' integer part that falls out is the next group of four decimals. Each group
' needs 14 terms less than the one before, so the work shrinks as it goes.
' A group can come out as 10,000 or more; Normalize pushes that carry into
' the groups before it at the end. Two extra groups guard the last digits.

Const DECIMALS = 1000
Const GROUPCOUNT = (DECIMALS + 1 + 3) \ 4 + 2
Const TERMCOUNT = GROUPCOUNT * 14

' Spigot fills groups(1 To GROUPCOUNT) with four digits each, before the
' carries are fixed. terms holds the digits of the mixed-radix number.
Sub Spigot(terms() As Long, groups() As Long)
    Dim b As Integer
    Dim k As Integer
    Dim c As Integer = TERMCOUNT
    Dim d As Long
    Dim den As Long
    Dim carry As Long = 0
    For b = 0 To TERMCOUNT - 1
        terms(b) = 2000
    Next
    For k = 1 To GROUPCOUNT
        d = 0
        For b = c To 2 Step -1
            d += terms(b) * 10000
            den = 2 * b - 1
            terms(b) = d Mod den
            d = (d \ den) * (b - 1)
        Next
        d += terms(1) * 10000
        terms(1) = 0
        groups(k) = carry + d \ 10000
        carry = d Mod 10000
        c -= 14
    Next
End Sub

' Normalize moves the carry of every group of 10,000 or more to the left.
Sub Normalize(groups() As Long)
    Dim k As Integer
    For k = GROUPCOUNT To 2 Step -1
        groups(k - 1) += groups(k) \ 10000
        groups(k) = groups(k) Mod 10000
    Next
End Sub

' PadLeft right-aligns text in a field of the given width.
Function PadLeft(text As String, size As Integer) As String
    If Len(text) >= size Then Return text
    Return Space(size - Len(text)) & text
End Function

' Fixed2 writes a number of zero or more with two decimals: 0.5 -> "0.50".
Function Fixed2(x As Double) As String
    Dim hundredths As Long = CLng(Int(x * 100 + 0.5))
    Return Str(hundredths \ 100) & "." & Right("0" & Str(hundredths Mod 100), 2)
End Function

Dim termArr(TERMCOUNT) As Long
Dim groupArr(1 To GROUPCOUNT) As Long
Dim digits As String = ""
Dim k As Integer
Dim r As Integer
Dim blk As Integer

Dim started As Double = Timer
Spigot termArr, groupArr
Normalize groupArr
' Four digits per group; the two guard groups are left out. The first group
' is 3141, so digits holds "3" followed by the decimals.
For k = 1 To GROUPCOUNT - 2
    digits &= Right("000" & Str(groupArr(k)), 4)
Next
Dim seconds As Double = Timer - started
If seconds < 0 Then seconds += 86400 ' the clock passed midnight

Cls
Color 14
Print "  1,000 decimals of pi from a spigot algorithm"
Color 8
Print "  " & TERMCOUNT & " terms of a mixed-radix series, Long integers only"
Print
For r = 0 To 19
    If r = 0 Then
        Color 15
        Print "  3.";
    Else
        Print "    ";
    End If
    Color 11
    For blk = 0 To 4
        Print Mid(digits, 2 + 50 * r + 10 * blk, 10); " ";
    Next
    Color 8
    Print PadLeft(Str(50 * (r + 1)), 5)
Next
Print
Color 7
Print "  Time: "; Fixed2(seconds); " s";
```

File: `internal/wasbas/examples/pidigits/meta.json`
```json
{
  "id": "pidigits",
  "order": 7,
  "tags": ["math", "arrays"],
  "title": {
    "en": "1,000 digits of pi",
    "de": "1.000 Stellen von Pi"
  },
  "description": {
    "en": "A spigot algorithm computes 1,000 decimals of pi with nothing but Long arithmetic in an array and prints them in blocks of ten.",
    "de": "Ein Tröpfel-Algorithmus berechnet 1.000 Nachkommastellen von Pi nur mit Long-Arithmetik in einem Array und gibt sie in Zehnerblöcken aus."
  }
}
```

- [ ] **Step 4: Write the calc demo**

File: `internal/wasbas/examples/calc/main.bas`
```basic
' Calculator
' ----------------------------------------------------------------------------
' Shows: string parsing with Mid, a recursive-descent parser, functions that
' call each other recursively, Select Case on strings, Line Input, and error
' messages instead of crashes.
'
' Type an expression and the calculator prints its value. The grammar has
' one function per precedence level, from the loosest to the tightest:
'   expression = term { (+ | -) term }
'   term       = unary { (* | /) unary }
'   unary      = (- | +) unary | power
'   power      = atom [ ^ unary ]
'   atom       = number | name | name ( expression ) | ( expression )
' So -2 ^ 2 is -4, and 2 ^ 3 ^ 2 is 2 ^ 9. Every function reads characters
' through Peek, which skips spaces. The first error is kept in problem; the
' loops then stop and the error is printed instead of a value.

Const MAXVARS = 40

Dim src As String
Dim pos As Integer
Dim problem As String
Dim varName(1 To MAXVARS) As String
Dim varValue(1 To MAXVARS) As Double
Dim varCount As Integer = 0

' Fail records the first error; later ones would only be follow-up errors.
Sub Fail(message As String)
    If problem = "" Then problem = message
End Sub

' Peek skips spaces and returns the next character, or "" at the end.
Function Peek() As String
    Do While Mid(src, pos, 1) = " "
        pos += 1
    Loop
    Return Mid(src, pos, 1)
End Function

Function IsDigit(c As String) As Boolean
    Return c <> "" AndAlso c >= "0" AndAlso c <= "9"
End Function

Function IsLetter(c As String) As Boolean
    Return c <> "" AndAlso LCase(c) >= "a" AndAlso LCase(c) <= "z"
End Function

' ReadNumber reads digits with an optional decimal point.
Function ReadNumber() As Double
    Dim start As Integer = pos
    Do While IsDigit(Mid(src, pos, 1)) OrElse Mid(src, pos, 1) = "."
        pos += 1
    Loop
    Return Val(Mid(src, start, pos - start))
End Function

' ReadName reads a name made of letters and digits, in lower case.
Function ReadName() As String
    Dim start As Integer = pos
    Do While IsLetter(Mid(src, pos, 1)) OrElse IsDigit(Mid(src, pos, 1))
        pos += 1
    Loop
    Return LCase(Mid(src, start, pos - start))
End Function

' FindVar returns the slot of a variable, or 0.
Function FindVar(vname As String) As Integer
    Dim i As Integer
    For i = 1 To varCount
        If varName(i) = vname Then Return i
    Next
    Return 0
End Function

Function LookupVar(vname As String) As Double
    Dim i As Integer = FindVar(vname)
    If i > 0 Then Return varValue(i)
    Fail "unknown variable '" & vname & "'"
    Return 0
End Function

Sub SetVar(vname As String, value As Double)
    Dim i As Integer = FindVar(vname)
    If i = 0 Then
        If varCount = MAXVARS Then
            Fail "too many variables"
            Exit Sub
        End If
        varCount += 1
        i = varCount
        varName(i) = vname
    End If
    varValue(i) = value
End Sub

' CallFunction applies a built-in function to its argument.
Function CallFunction(fname As String, arg As Double) As Double
    Select Case fname
        Case "sqr"
            If arg < 0 Then
                Fail "sqr of a negative number"
            Else
                CallFunction = Sqr(arg)
            End If
        Case "sin"
            CallFunction = Sin(arg)
        Case "cos"
            CallFunction = Cos(arg)
        Case "abs"
            CallFunction = Abs(arg)
        Case "int"
            CallFunction = Int(arg)
        Case Else
            Fail "unknown function '" & fname & "'"
    End Select
End Function

Function ParseAtom() As Double
    Dim c As String = Peek()
    Dim word As String
    Dim value As Double = 0
    If c = "(" Then
        pos += 1
        value = ParseExpr()
        If Peek() = ")" Then
            pos += 1
        Else
            Fail "missing )"
        End If
    ElseIf IsDigit(c) OrElse c = "." Then
        value = ReadNumber()
    ElseIf IsLetter(c) Then
        word = ReadName()
        If Peek() = "(" Then
            pos += 1
            value = ParseExpr()
            If Peek() = ")" Then
                pos += 1
                value = CallFunction(word, value)
            Else
                Fail "missing )"
            End If
        Else
            value = LookupVar(word)
        End If
    ElseIf c = "" Then
        Fail "unexpected end of input"
    Else
        Fail "unexpected '" & c & "'"
    End If
    Return value
End Function

' ParsePower: the exponent is a unary, so 2 ^ 3 ^ 2 groups to the right.
Function ParsePower() As Double
    Dim base As Double = ParseAtom()
    If Peek() = "^" Then
        pos += 1
        Return base ^ ParseUnary()
    End If
    Return base
End Function

Function ParseUnary() As Double
    Dim c As String = Peek()
    If c = "-" Then
        pos += 1
        Return -ParseUnary()
    ElseIf c = "+" Then
        pos += 1
        Return ParseUnary()
    End If
    Return ParsePower()
End Function

Function ParseTerm() As Double
    Dim value As Double = ParseUnary()
    Dim rhs As Double
    Dim op As String
    Do While problem = ""
        op = Peek()
        If op <> "*" AndAlso op <> "/" Then Exit Do
        pos += 1
        rhs = ParseUnary()
        If op = "*" Then
            value *= rhs
        ElseIf rhs = 0 Then
            Fail "division by zero"
        Else
            value /= rhs
        End If
    Loop
    Return value
End Function

Function ParseExpr() As Double
    Dim value As Double = ParseTerm()
    Dim op As String
    Do While problem = ""
        op = Peek()
        If op <> "+" AndAlso op <> "-" Then Exit Do
        pos += 1
        If op = "+" Then
            value += ParseTerm()
        Else
            value -= ParseTerm()
        End If
    Loop
    Return value
End Function

' Nice rounds to 10 decimals, so 2.0000000000000004 prints as 2.
Function Nice(x As Double) As String
    If Abs(x) < 100000 Then Return Str(Int(x * 1E10 + 0.5) / 1E10)
    Return Str(x)
End Function

' Evaluate handles one input line: "name = expression" or an expression.
Sub Evaluate(entry As String)
    Dim target As String = ""
    Dim value As Double
    src = entry
    pos = 1
    problem = ""
    If IsLetter(Peek()) Then
        target = ReadName()
        If Peek() = "=" Then
            pos += 1
        Else
            target = ""
            pos = 1
        End If
    End If
    value = ParseExpr()
    If problem = "" AndAlso Peek() <> "" Then Fail "unexpected '" & Peek() & "'"
    If problem = "" AndAlso target <> "" Then SetVar target, value
    If problem = "" Then SetVar "ans", value
    If problem <> "" Then
        Color 12
        Print "  error: "; problem
    ElseIf target <> "" Then
        Color 11
        Print "  "; target; " = "; Nice(value)
    Else
        Color 10
        Print "  = "; Nice(value)
    End If
    Color 7
End Sub

Sub ShowHelp()
    Color 15
    Print "  Operators:  + - * / ^  and ( )"
    Print "  Functions:  sqr sin cos abs int"
    Print "  Variables:  name = expression;  ans is the last result"
    Print "  Commands:   vars  help  quit"
    Color 7
End Sub

Sub ShowVars()
    Dim i As Integer
    For i = 1 To varCount
        Print "  "; varName(i); " = "; Nice(varValue(i))
    Next
End Sub

Dim text As String
SetVar "pi", 3.141592653589793
SetVar "e", 2.718281828459045
SetVar "ans", 0
Cls
Color 14
Print "WasBas calculator"
Color 8
Print "Type an expression, name = expression, help or quit."
Color 7
Do
    Line Input "calc> "; text
    text = Trim(text)
    Select Case LCase(text)
        Case ""
            ' an empty line does nothing
        Case "quit", "exit"
            Exit Do
        Case "help"
            ShowHelp
        Case "vars"
            ShowVars
        Case Else
            Evaluate text
    End Select
Loop
Color 14
Print "Bye."
Color 7
```

File: `internal/wasbas/examples/calc/meta.json`
```json
{
  "id": "calc",
  "order": 8,
  "tags": ["parsing", "strings", "input"],
  "title": {
    "en": "Calculator",
    "de": "Taschenrechner"
  },
  "description": {
    "en": "An interactive calculator with a recursive-descent parser: precedence, powers, variables, sqr sin cos abs int, and clear error messages.",
    "de": "Ein interaktiver Taschenrechner mit rekursivem Abstiegsparser: Vorrang, Potenzen, Variablen, sqr sin cos abs int und klare Fehlermeldungen."
  }
}
```

File: `internal/wasbas/examples/calc/expect.json`
```json
{
  "stdin": [
    "help",
    "1 + 2 * 3",
    "(1 + 2) * 3",
    "2 ^ 10",
    "2 ^ 3 ^ 2",
    "-2 ^ 2",
    "r = 5",
    "area = pi * r ^ 2",
    "sqr(2) * sqr(2)",
    "sin(pi / 6) + cos(0)",
    "abs(-7.5) + int(3.99)",
    "ans * 2",
    "10 / (5 - 5)",
    "3 * (4 + 5",
    "2 $ 3",
    "foo + 1",
    "sqr(-1)",
    "vars",
    "quit"
  ]
}
```

- [ ] **Step 5: Generate the goldens (`-update`)**

This step writes `expect.out` and `expect.screen` for pidigits and calc only, from the L1 run.
```bash
go test ./internal/wasbas/examples/ -run 'TestDemos/all/(pidigits|calc)$' -update -count=1 -v
```
Expected: PASS for both subtests, each logging `L1: <n> steps (limit 30000000)`. The four golden files now exist.

- [ ] **Step 6: Review the goldens**

Check every item. If an item fails, stop and report BLOCKED with the file; do not edit goldens by hand.
- pidigits steps: below 30,000,000 (about 15 million expected).
- pidigits `expect.out` lines:
  1. `  1,000 decimals of pi from a spigot algorithm`
  2. `  3542 terms of a mixed-radix series, Long integers only`
  3. blank
  4. `  3.1415926535 8979323846 2643383279 5028841971 6939937510    50` (Part 0 §9.3: π starts `3.1415926535 8979323846`)
  5. `    5820974944 5923078164 0628620899 8628034825 3421170679   100`
  6. `    8214808651 3282306647 0938446095 5058223172 5359408128   150`
  7. `    4811174502 8410270193 8521105559 6446229489 5493038196   200`
  - … 20 digit lines in total; line 23 ends with ` 1000`;
  - line 24 is blank;
  - line 25 is `  Time: 0.00 s` with no final newline.
- pidigits `expect.screen`: the same 25 rows (nothing scrolled; row 1 is the title).
- calc steps: below 1,000,000.
- calc `expect.out` starts with `WasBas calculator`, `Type an expression, name = expression, help or quit.`, `calc> help` and the four help lines. Each input line is echoed after `calc> `, and each result matches the arithmetic (Part 0 §9.3):
  - `calc> 1 + 2 * 3` → `  = 7`
  - `calc> (1 + 2) * 3` → `  = 9`
  - `calc> 2 ^ 10` → `  = 1024`
  - `calc> 2 ^ 3 ^ 2` → `  = 512`
  - `calc> -2 ^ 2` → `  = -4`
  - `calc> r = 5` → `  r = 5`
  - `calc> area = pi * r ^ 2` → `  area = 78.5398163397`
  - `calc> sqr(2) * sqr(2)` → `  = 2`
  - `calc> sin(pi / 6) + cos(0)` → `  = 1.5`
  - `calc> abs(-7.5) + int(3.99)` → `  = 10.5`
  - `calc> ans * 2` → `  = 21`
  - `calc> 10 / (5 - 5)` → `  error: division by zero`
  - `calc> 3 * (4 + 5` → `  error: missing )`
  - `calc> 2 $ 3` → `  error: unexpected '$'`
  - `calc> foo + 1` → `  error: unknown variable 'foo'`
  - `calc> sqr(-1)` → `  error: sqr of a negative number`
  - `calc> vars` → `  pi = 3.1415926536`, `  e = 2.7182818285`, `  ans = 21`, `  r = 5`, `  area = 78.5398163397`
  - `calc> quit` → `Bye.` (the last line, ending with `\n`)
- calc `expect.screen`: the last 24 or 25 lines of the same text; the top lines have scrolled away.

- [ ] **Step 7: Run the full package test**

```bash
go test ./internal/wasbas/examples/ -count=1
```
Expected: `ok  aurago/internal/wasbas/examples`.

- [ ] **Step 8: Vet and format**

```bash
go vet ./internal/wasbas/examples/ && gofmt -l internal/wasbas/examples
```
Expected: no output, exit status 0.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): pidigits and calc demos" -- internal/wasbas/examples/examples_test.go internal/wasbas/examples/pidigits/main.bas internal/wasbas/examples/pidigits/meta.json internal/wasbas/examples/pidigits/expect.out internal/wasbas/examples/pidigits/expect.screen internal/wasbas/examples/calc/main.bas internal/wasbas/examples/calc/meta.json internal/wasbas/examples/calc/expect.json internal/wasbas/examples/calc/expect.out internal/wasbas/examples/calc/expect.screen
```
Expected: detect-changes shows only these paths, with no `partial` or `truncated` flag. commit-paths prints one commit with 10 files.

### Task E5: adventure and snake demos

**Files:**
- Modify: `internal/wasbas/examples/examples_test.go` (`wantDemos` 8 → 10)
- Create: `internal/wasbas/examples/adventure/main.bas`, `internal/wasbas/examples/adventure/meta.json`, `internal/wasbas/examples/adventure/expect.json`
- Create: `internal/wasbas/examples/snake/main.bas`, `internal/wasbas/examples/snake/meta.json`, `internal/wasbas/examples/snake/expect.json`
- Create (generated, reviewed): `internal/wasbas/examples/adventure/expect.out`, `internal/wasbas/examples/adventure/expect.screen`, `internal/wasbas/examples/snake/expect.out`, `internal/wasbas/examples/snake/expect.screen`
- Test: `internal/wasbas/examples/examples_test.go`

- [ ] **Step 1: Expect all ten demos**

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
const wantDemos = 8
```
New:
```go
const wantDemos = 10
```

- [ ] **Step 2: Run the tests and watch them fail**

```bash
go test ./internal/wasbas/examples/ -count=1
```
Expected: FAIL. `TestDemoMeta` reports `IDs() = [mandelbrot primes life hanoi queens sortlab pidigits calc], want [... adventure snake]`. `TestExamplesAPI` reports `want 10 demos`.

- [ ] **Step 3: Write the adventure demo**

File: `internal/wasbas/examples/adventure/main.bas`
```basic
' The Lighthouse
' ----------------------------------------------------------------------------
' Shows: a world read from DATA, TYPE records with an array field, Select
' Case on verbs, UCase, LCase, Trim, InStr, Left and Mid, and word wrapping.
'
' A storm is coming in, the lighthouse is dark and its keeper is gone. Find
' a way into the tower and light the lamp before the ship hits the rocks.
' Rooms and items are records filled from the DATA lines at the end. A room
' has six exits (north, south, east, west, up, down); 0 means no way.
' Commands are a verb and a noun: TAKE OIL, OPEN DOOR, GO NORTH or just N.

Const ROOMCOUNT = 6
Const THINGCOUNT = 5
Const CARRIED = 0
Const MAXCARRY = 3
Const WRAPAT = 76
Const ITEMOIL = 1
Const ITEMMATCHES = 3
Const ITEMKEY = 5
Const DOORROOM = 5
Const LAMPROOM = 6

Type Room
    title As String
    text As String
    exits(1 To 6) As Integer
End Type

Type Thing
    tag As String
    label As String
    detail As String
    place As Integer
End Type

Dim rooms(1 To ROOMCOUNT) As Room
Dim things(1 To THINGCOUNT) As Thing
Dim here As Integer = 1
Dim turns As Integer, carrying As Integer
Dim doorOpen As Boolean, finished As Boolean

' Wrap prints text in lines of at most WRAPAT characters, broken at spaces.
Sub Wrap(text As String)
    Dim rest As String = text
    Dim cut As Integer
    Do While Len(rest) > WRAPAT
        cut = WRAPAT + 1
        Do While Mid(rest, cut, 1) <> " "
            cut -= 1
        Loop
        Print Left(rest, cut - 1)
        rest = Mid(rest, cut + 1)
    Loop
    Print rest
End Sub

' DirName and DirIndex translate between exit numbers and direction words.
Function DirName(d As Integer) As String
    Return RTrim(Mid("north south east  west  up    down  ", 6 * d - 5, 6))
End Function

Function DirIndex(word As String) As Integer
    Dim d As Integer
    For d = 1 To 6
        If word = UCase(DirName(d)) OrElse word = UCase(Left(DirName(d), 1)) Then Return d
    Next
    Return 0
End Function

' FindThing returns the item whose tag is word, or 0.
Function FindThing(word As String) As Integer
    Dim t As Integer
    For t = 1 To THINGCOUNT
        If things(t).tag = word Then Return t
    Next
    Return 0
End Function

' Has reports whether the player carries item t.
Function Has(t As Integer) As Boolean
    Return t > 0 AndAlso things(t).place = CARRIED
End Function

' Describe shows the room, the items in it and its exits.
Sub Describe()
    Dim t As Integer, d As Integer
    Dim ways As String = ""
    Print
    Color 14
    Print rooms(here).title
    Color 7
    Wrap rooms(here).text
    If here = DOORROOM AndAlso doorOpen Then Print "The iron door stands open."
    If here = DOORROOM AndAlso (Not doorOpen) Then Print "The iron door is shut and locked."
    Color 11
    For t = 1 To THINGCOUNT
        If things(t).place = here Then Print "You see "; things(t).label; "."
    Next
    For d = 1 To 6
        If rooms(here).exits(d) > 0 Then ways &= " " & DirName(d)
    Next
    Color 8
    Print "Exits:"; ways
    Color 7
End Sub

' Walk follows exit d; the locked iron door blocks the way up.
Sub Walk(d As Integer)
    If rooms(here).exits(d) = 0 Then
        Print "You can't go that way."
    ElseIf here = DOORROOM AndAlso d = 5 AndAlso (Not doorOpen) Then
        Print "The iron door is locked."
    Else
        here = rooms(here).exits(d)
        Describe
    End If
End Sub

' TakeThing picks up an item; MAXCARRY items fill both hands.
Sub TakeThing(word As String)
    Dim t As Integer = FindThing(word)
    If word = "" Then
        Print "Take what?"
    ElseIf Has(t) Then
        Print "You already have it."
    ElseIf t = 0 OrElse things(t).place <> here Then
        Print "There is no "; LCase(word); " here."
    ElseIf carrying >= MAXCARRY Then
        Print "Your hands are full. Drop something first."
    Else
        things(t).place = CARRIED
        carrying += 1
        Print "Taken: "; things(t).label; "."
    End If
End Sub

Sub DropThing(word As String)
    Dim t As Integer = FindThing(word)
    If Has(t) Then
        things(t).place = here
        carrying -= 1
        Print "Dropped: "; things(t).label; "."
    Else
        Print "You don't have that."
    End If
End Sub

Sub Inventory()
    Dim t As Integer
    If carrying = 0 Then Print "You carry nothing."
    For t = 1 To THINGCOUNT
        If Has(t) Then Print "You carry "; things(t).label; "."
    Next
End Sub

' OpenDoor unlocks the iron door when the player has the key.
Sub OpenDoor()
    If here <> DOORROOM Then
        Print "There is nothing here to open."
    ElseIf doorOpen Then
        Print "The door is already open."
    ElseIf Not Has(ITEMKEY) Then
        Print "The door is locked. You need a key."
    Else
        doorOpen = True
        Print "The brass key turns with a screech, and the iron door swings open."
    End If
End Sub

' Examine (or READ) shows the description of an item that is at hand.
Sub Examine(word As String)
    Dim t As Integer = FindThing(word)
    If word = "DOOR" AndAlso here = DOORROOM Then
        Print "A heavy iron door with a big brass keyhole."
    ElseIf t = 0 Then
        Print "You see nothing special."
    ElseIf Has(t) OrElse things(t).place = here Then
        Wrap things(t).detail
    Else
        Print "There is no "; LCase(word); " here."
    End If
End Sub

' LightLamp is the goal: it needs the matches and the oil in the lamp room.
Sub LightLamp()
    If here <> LAMPROOM Then
        Print "There is nothing here to light."
    ElseIf Not Has(ITEMMATCHES) Then
        Print "You have nothing to light it with."
    ElseIf Not Has(ITEMOIL) Then
        Print "You strike a match, but the lamp is dry. It needs oil."
    Else
        Color 14
        Wrap "You pour the oil into the lamp and strike a match. The wick catches, the great lens begins to turn, and a beam of light sweeps across the water. Far out, the ship sounds its horn and turns away from the rocks."
        Color 10
        Print "*** You saved the ship in " & turns & " turns! ***"
        Color 7
        finished = True
    End If
End Sub

Sub ShowHelp()
    Print "Walk with N, S, E, W, U, D or GO NORTH. Verbs: LOOK, TAKE, DROP,"
    Print "INVENTORY (I), EXAMINE (X), READ, OPEN, LIGHT, HELP and QUIT."
End Sub

Dim i As Integer, dirNo As Integer, way As Integer, gap As Integer
Dim words As String, cmd As String, verb As String, noun As String

' A room is a title, six exits and a description; an item is a tag, a
' label, a description and the room where it starts.
For i = 1 To ROOMCOUNT
    Read words
    rooms(i).title = words
    For dirNo = 1 To 6
        Read way
        rooms(i).exits(dirNo) = way
    Next
    Read words
    rooms(i).text = words
Next
For i = 1 To THINGCOUNT
    Read words
    things(i).tag = words
    Read words
    things(i).label = words
    Read words
    things(i).detail = words
    Read way
    things(i).place = way
Next

Cls
Color 14
Print "THE LIGHTHOUSE"
Color 8
Print "A storm is coming in. Type HELP for the commands."
Color 7
Describe
Do While Not finished
    Line Input "> "; cmd
    cmd = UCase(Trim(cmd))
    If cmd <> "" Then
        turns += 1
        gap = InStr(cmd, " ")
        If gap > 0 Then
            verb = Left(cmd, gap - 1)
            noun = Trim(Mid(cmd, gap + 1))
        Else
            verb = cmd
            noun = ""
        End If
        If verb = "GO" Then
            verb = noun
            noun = ""
        End If
        If DirIndex(verb) > 0 Then
            Walk DirIndex(verb)
        Else
            Select Case verb
                Case "LOOK", "L"
                    Describe
                Case "TAKE", "GET"
                    TakeThing noun
                Case "DROP"
                    DropThing noun
                Case "INVENTORY", "INV", "I"
                    Inventory
                Case "EXAMINE", "X", "READ"
                    Examine noun
                Case "OPEN", "UNLOCK"
                    OpenDoor
                Case "LIGHT"
                    LightLamp
                Case "HELP"
                    ShowHelp
                Case "QUIT"
                    Print "You turn your back on the storm and go home."
                    finished = True
                Case Else
                    Print "I don't know how to "; LCase(verb); "."
            End Select
        End If
    End If
Loop

Data "Stormy Beach", 2, 0, 0, 0, 0, 0, "Waves crash onto a strip of sand below the cliffs, and a narrow path climbs north. High above, the lighthouse is dark. Out at sea the lights of a ship drift closer to the rocks."
Data "Cliff Path", 0, 1, 5, 3, 0, 0, "The wind tears at your coat on the path along the cliff. The beach lies to the south, a cottage crouches to the west, and the lighthouse rises to the east."
Data "Keeper's Cottage", 0, 0, 2, 0, 0, 4, "A small room with a cold stove and an unmade bed. The keeper is nowhere to be seen. A trapdoor leads down into a cellar; the door to the path is east."
Data "Cellar", 0, 0, 0, 0, 3, 0, "A damp cellar full of ropes, nets and empty crates. A ladder leads up to the cottage."
Data "Foot of the Lighthouse", 0, 0, 0, 2, 6, 0, "The white tower rises into the rain. An iron door leads to the stairs up, and the cliff path runs back to the west."
Data "Lamp Room", 0, 0, 0, 0, 0, 5, "The great lamp sits inside its glass lens at the top of the tower. Through the windows you see the ship drifting toward the rocks. The stairs lead down."
Data "OIL", "a can of lamp oil", "A heavy can, washed up by the storm. It is full of lamp oil.", 1
Data "SHELL", "a spiral shell", "A pink spiral shell. Hold it to your ear and you hear the sea.", 1
Data "MATCHES", "a box of matches", "A tin box of matches. They are still dry.", 3
Data "LOGBOOK", "the keeper's logbook", "The last entry reads: Storm coming. Lost the oil can on the beach. Left the tower key in the cellar. Must fetch both!", 3
Data "KEY", "a brass key", "A heavy brass key. Its tag says: TOWER.", 4
```

File: `internal/wasbas/examples/adventure/meta.json`
```json
{
  "id": "adventure",
  "order": 9,
  "tags": ["game", "strings", "data"],
  "title": {
    "en": "The Lighthouse",
    "de": "Der Leuchtturm"
  },
  "description": {
    "en": "A small text adventure: the lighthouse keeper is gone and a ship is in danger. Six rooms from DATA, items, a locked door and a goal.",
    "de": "Ein kleines Textabenteuer (auf Englisch): Der Leuchtturmwärter ist fort, und ein Schiff ist in Gefahr. Sechs Räume aus DATA, Gegenstände, eine verschlossene Tür und ein Ziel."
  }
}
```

The walkthrough wins in 27 commands. It shows the locked door, the dry lamp, the full hands and the inventory on the way.

File: `internal/wasbas/examples/adventure/expect.json`
```json
{
  "stdin": [
    "look",
    "take shell",
    "n",
    "w",
    "read logbook",
    "take matches",
    "d",
    "take key",
    "x key",
    "u",
    "e",
    "e",
    "u",
    "open door",
    "u",
    "light lamp",
    "d",
    "w",
    "s",
    "take oil",
    "drop shell",
    "take oil",
    "i",
    "n",
    "e",
    "u",
    "light lamp"
  ]
}
```

- [ ] **Step 4: Write the snake demo**

File: `internal/wasbas/examples/snake/main.bas`
```basic
' Snake
' ----------------------------------------------------------------------------
' Shows: real-time input with InKey (arrow keys and WASD), Sleep as the game
' clock, a ring buffer, a 2D Boolean array and a home-made random generator.
'
' Steer the snake to the stars. Every star makes it longer and faster. The
' game ends when the snake hits the wall or its own body. Arrow keys arrive
' from InKey as two characters, Chr(0) and a letter: H up, P down, K left and
' M right. The body lives in a ring buffer: the head index moves forward one
' slot per tick, and the tail is snakeLen - 1 slots behind it.

Const FW = 60
Const FH = 18
Const FX = 10
Const FY = 3
Const MAXLEN = FW * FH

Dim occupied(1 To FH, 1 To FW) As Boolean
Dim bodyX(MAXLEN - 1) As Integer
Dim bodyY(MAXLEN - 1) As Integer
Dim head As Integer
Dim snakeLen As Integer
Dim dx As Integer = 1
Dim dy As Integer = 0
Dim foodX As Integer
Dim foodY As Integer
Dim score As Integer = 0
Dim delay As Integer = 120
Dim seed As Integer = 2026
Dim wantQuit As Boolean = False

' NextRandom returns a number from 1 to span from a small LCG.
Function NextRandom(span As Integer) As Integer
    seed = (seed * 75 + 74) Mod 65537
    Return 1 + seed Mod span
End Function

' Plot draws text at field cell (x, y) in the given colour.
Sub Plot(x As Integer, y As Integer, ink As Integer, text As String)
    Locate FY + y, FX + x
    Color ink
    Print text;
End Sub

' PlaceFood puts a star on a random free cell.
Sub PlaceFood()
    Do
        foodX = NextRandom(FW)
        foodY = NextRandom(FH)
    Loop While occupied(foodY, foodX)
    Plot foodX, foodY, 12, "*"
End Sub

' DrawFrame draws the double-line wall around the field.
Sub DrawFrame()
    Dim y As Integer
    Color 9
    Locate FY, FX
    Print Chr(&H2554); String(FW, &H2550); Chr(&H2557);
    For y = 1 To FH
        Locate FY + y, FX
        Print Chr(&H2551);
        Locate FY + y, FX + FW + 1
        Print Chr(&H2551);
    Next
    Locate FY + FH + 1, FX
    Print Chr(&H255A); String(FW, &H2550); Chr(&H255D);
End Sub

' ShowScore writes the score line above the field.
Sub ShowScore()
    Locate 1, FX
    Color 15
    Print "SNAKE";
    Color 7
    Print "   score " & Right("    " & Str(score), 4) & "   length " & Right("   " & Str(snakeLen), 3);
End Sub

' InitSnake lays a snake of four cells in the middle row, heading right.
Sub InitSnake()
    Dim i As Integer
    snakeLen = 4
    For i = 0 To snakeLen - 1
        bodyX(i) = 7 + i
        bodyY(i) = FH \ 2
        occupied(bodyY(i), bodyX(i)) = True
        Plot bodyX(i), bodyY(i), 10, "o"
    Next
    head = snakeLen - 1
    Plot bodyX(head), bodyY(head), 14, "@"
End Sub

' ReadKey reads at most one key per tick and turns the snake. Turning back
' into its own neck is ignored.
Sub ReadKey()
    Dim k As String = InKey
    Dim nx As Integer = dx
    Dim ny As Integer = dy
    If k = Chr(0) Then k = k & InKey ' an arrow key: Chr(0) and a letter
    Select Case k
        Case "w", "W", Chr(0) & "H"
            nx = 0
            ny = -1
        Case "s", "S", Chr(0) & "P"
            nx = 0
            ny = 1
        Case "a", "A", Chr(0) & "K"
            nx = -1
            ny = 0
        Case "d", "D", Chr(0) & "M"
            nx = 1
            ny = 0
        Case "q", "Q", Chr(27)
            wantQuit = True
    End Select
    If nx <> -dx Or ny <> -dy Then
        dx = nx
        dy = ny
    End If
End Sub

' StepSnake moves the snake one cell; it returns False when the snake crashes.
Function StepSnake() As Boolean
    Dim nx As Integer = bodyX(head) + dx
    Dim ny As Integer = bodyY(head) + dy
    Dim tail As Integer
    Dim eating As Boolean
    If nx < 1 Or nx > FW Or ny < 1 Or ny > FH Then Return False
    eating = (nx = foodX And ny = foodY)
    If Not eating Then
        ' The tail moves on first, so the head may take its old cell.
        tail = (head - snakeLen + 1 + MAXLEN) Mod MAXLEN
        occupied(bodyY(tail), bodyX(tail)) = False
        Plot bodyX(tail), bodyY(tail), 0, " "
        snakeLen -= 1
    End If
    If occupied(ny, nx) Then Return False
    Plot bodyX(head), bodyY(head), 10, "o"
    head = (head + 1) Mod MAXLEN
    bodyX(head) = nx
    bodyY(head) = ny
    occupied(ny, nx) = True
    snakeLen += 1
    Plot nx, ny, 14, "@"
    If eating Then
        score += 10
        If delay > 60 Then delay -= 5
        ShowScore
        PlaceFood
    End If
    Return True
End Function

Cls
DrawFrame
InitSnake
ShowScore
PlaceFood
Locate FY + FH + 3, FX
Color 8
Print "Arrow keys or WASD steer, Q quits. Press a key to start.";
Sleep
Do
    ReadKey
    If wantQuit Then Exit Do
    If Not StepSnake() Then Exit Do
    Sleep delay
Loop

' The game-over box in the middle of the field.
Color 15, 4
Locate FY + 7, FX + 18
Print Space(24);
Locate FY + 8, FX + 18
Print "       GAME  OVER       ";
Locate FY + 9, FX + 18
Print "     score " & Right("   " & Str(score), 4) & "         ";
Locate FY + 10, FX + 18
Print Space(24);
Color 7, 0
Locate FY + FH + 3, FX
Print "Thanks for playing. Press a key." & Space(24);
Sleep
```

File: `internal/wasbas/examples/snake/meta.json`
```json
{
  "id": "snake",
  "order": 10,
  "tags": ["game", "input", "animation"],
  "title": {
    "en": "Snake",
    "de": "Snake"
  },
  "description": {
    "en": "Classic Snake in the console: steer with the arrow keys or WASD, eat the stars, and hit neither the wall nor yourself.",
    "de": "Das klassische Snake in der Konsole: mit Pfeiltasten oder WASD steuern, Sterne fressen und weder die Wand noch sich selbst treffen."
  }
}
```

The keys, one key event per tick, are:
- `d`;
- Arrow Up (`\u0000H`);
- 6 × `w`: the snake eats the first star at (11, 2) on tick 8;
- Arrow Right (`\u0000M`);
- 37 × `d`;
- 16 × `s`: the snake eats the second star at (49, 18) on tick 62.

With no key left, tick 63 runs into the bottom wall (score 20, length 6). The food positions come from the LCG seeds 20950, 63973, 13848, 55619.

File: `internal/wasbas/examples/snake/expect.json`
```json
{
  "keys": "d\u0000Hwwwwww\u0000Mdddddddddddddddddddddddddddddddddddddssssssssssssssss"
}
```

- [ ] **Step 5: Check the hand-written inputs**

```bash
node -e "const k=require('./internal/wasbas/examples/snake/expect.json').keys; console.log(k.length, k.split('d').length-1, k.split('s').length-1, k.split('w').length-1, k.split(String.fromCharCode(0)).length-1)"
node -e "console.log(require('./internal/wasbas/examples/adventure/expect.json').stdin.length, require('./internal/wasbas/examples/calc/expect.json').stdin.length)"
```
Expected: `64 38 16 6 2`, then `27 19`. If the first line differs, fix `snake/expect.json` so that there are exactly 37 `d` after `\u0000M` and 16 `s` at the end, then re-run.

- [ ] **Step 6: Generate the goldens (`-update`)**

This step writes `expect.out` and `expect.screen` for adventure and snake only, from the L1 run.
```bash
go test ./internal/wasbas/examples/ -run 'TestDemos/all/(adventure|snake)$' -update -count=1 -v
```
Expected: PASS for both subtests, each logging `L1: <n> steps (limit 30000000)`. The four golden files now exist.

- [ ] **Step 7: Review the goldens**

Check every item. If an item fails, stop and report BLOCKED with the file; do not edit goldens by hand.
- adventure steps: below 2,000,000.
- adventure `expect.out`:
  - starts with `THE LIGHTHOUSE`, `A storm is coming in. Type HELP for the commands.`, a blank line and `Stormy Beach`;
  - the room text wrapped at 76 columns, then `You see a can of lamp oil.`, `You see a spiral shell.` and `Exits: north`;
  - every command is echoed after `> `;
  - in order, it contains:
    - `Taken: a spiral shell.`;
    - the logbook entry after `> read logbook`;
    - `Taken: a box of matches.`, `Taken: a brass key.` and the key text after `> x key`;
    - `The iron door is shut and locked.` in the description of the Foot of the Lighthouse;
    - `The iron door is locked.` after the first `> u` there;
    - `The brass key turns with a screech, and the iron door swings open.`;
    - `You strike a match, but the lamp is dry. It needs oil.`;
    - `Your hands are full. Drop something first.`;
    - `Dropped: a spiral shell.` and then `Taken: a can of lamp oil.`;
    - after `> i`: `You carry a can of lamp oil.`, `You carry a box of matches.` and `You carry a brass key.`;
  - the win text ends the output; its last line is `*** You saved the ship in 27 turns! ***`, ending with `\n` (Part 0 §9.3).
- adventure `expect.screen`: the last 25 lines of that text (it scrolled), ending with the win line.
- snake steps: below 1,000,000.
- snake `expect.out`: one single line without `\n` that ends with `Thanks for playing. Press a key.` followed by 24 spaces.
- snake `expect.screen`:
  - row 1, from column 10: `SNAKE   score   20   length   6`;
  - rows 3–22: the `╔══…══╗` / `║` / `╚══…══╝` wall at columns 10–71;
  - a star `*` at row 6, column 19 (field cell 9, 3);
  - the snake in column 59: head `@` on row 21 and five `o` above it on rows 16–20;
  - the box rows 10–13, columns 28–51, with `GAME  OVER` on row 11 and `score   20` on row 12;
  - row 24, from column 10: `Thanks for playing. Press a key.`.

- [ ] **Step 8: Run the full package test and check its time**

```bash
go test ./internal/wasbas/examples/ -count=1 -v -run TestDemos
```
Expected: PASS for all 10 subtests, and a final log line `10 demos in <t> (budget 10 s, Part 0 section 9.2)` with `<t>` at most 10 s. If `<t>` is above 10 s, report the time and the per-demo step counts; this is not a test failure.

```bash
go test ./internal/wasbas/examples/ -count=1
```
Expected: `ok  aurago/internal/wasbas/examples`.

- [ ] **Step 9: Vet and format**

```bash
go vet ./internal/wasbas/examples/ && gofmt -l internal/wasbas/examples
```
Expected: no output, exit status 0.

- [ ] **Step 10: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): adventure and snake demos complete the gallery" -- internal/wasbas/examples/examples_test.go internal/wasbas/examples/adventure/main.bas internal/wasbas/examples/adventure/meta.json internal/wasbas/examples/adventure/expect.json internal/wasbas/examples/adventure/expect.out internal/wasbas/examples/adventure/expect.screen internal/wasbas/examples/snake/main.bas internal/wasbas/examples/snake/meta.json internal/wasbas/examples/snake/expect.json internal/wasbas/examples/snake/expect.out internal/wasbas/examples/snake/expect.screen
```
Expected: detect-changes shows only these paths, with no `partial` or `truncated` flag. commit-paths prints one commit with 11 files.

### Task E6: Node demo stage and editor unit tests in the WasBas harness

**Files:**
- Modify: `scripts/test-wasbas.mjs`
  - demo stage after the conformance stage (Part 0 §9.4) and the new summary line;
  - call to Part F's `scripts/wasbas/test-editor-unit.mjs` next to the runtime and runner unit calls;
  - that file added to `BUDGET_FILES`.
- Test: `npm run test:wasbas`

Run this task after Part C task C2 and Part F task F2 (both batch 2). It is in batch 3.

- [ ] **Step 1: Impact analysis for the edited functions**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "runAll" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "main" --direction upstream --repo .
```
Expected:
- `runAll` is called only by `main` in `scripts/test-wasbas.mjs`.
- `main` is the script entry point. If the tool lists several symbols named `main`, use the one in `scripts/test-wasbas.mjs`.
- Risk is LOW, or UNKNOWN for the top-level `await main()`. Confirm UNKNOWN with a text search of `scripts/test-wasbas.mjs`.

If either reports HIGH or CRITICAL, stop and report BLOCKED with the output.

- [ ] **Step 2: Check the anchors and Part F's file**

```bash
test -f scripts/wasbas/test-editor-unit.mjs && echo present
grep -c "test-editor-unit" scripts/test-wasbas.mjs; grep -c "editorUnit" scripts/test-wasbas.mjs
grep -c "import { mkdtempSync, readFileSync, rmSync } from 'node:fs';" scripts/test-wasbas.mjs; grep -c "^  path.join(ROOT, 'scripts', 'wasbas', 'test-runtime-unit.mjs')," scripts/test-wasbas.mjs; grep -c "^  const tmp = mkdtempSync(path.join(os.tmpdir(), 'wasbas-'));" scripts/test-wasbas.mjs
grep -c "^async function runAll(tmp, failures) {" scripts/test-wasbas.mjs; grep -c "let summary = { values: 0, cases: 0, runs: 0 };" scripts/test-wasbas.mjs; grep -c 'runs OK`);' scripts/test-wasbas.mjs
```
Expected:
- line 1: `present`;
- line 2: `0` and `0`;
- line 3: `1`, `1` and `1`;
- line 4: `1`, `1` and `1`.

If `present` is missing, F2 has not landed yet. If a count differs, another part has changed these lines. In both cases stop and report BLOCKED with the current lines. Part C's runner-unit call after the "runtime unit tests failed" block is expected and does not affect these anchors.

- [ ] **Step 3: Import the extra fs helpers**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
```
New:
```js
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
```

- [ ] **Step 4: Put the editor unit tests under the line budget**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  path.join(ROOT, 'scripts', 'wasbas', 'test-runtime-unit.mjs'),
```
New:
```js
  path.join(ROOT, 'scripts', 'wasbas', 'test-runtime-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-editor-unit.mjs'),
```

- [ ] **Step 5: Run the editor unit tests after the runtime and runner unit tests**

This step inserts the call above the temp-dir line, so it lands after the runtime unit block and after Part C's runner-unit block, whatever C2's exact text is.

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'wasbas-'));
```
New:
```js
  const editorUnit = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-editor-unit.mjs')], { cwd: ROOT, stdio: 'inherit' });
  if (editorUnit.status !== 0) {
    console.error('wasbas: editor unit tests failed');
    process.exit(1);
  }
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'wasbas-'));
```

- [ ] **Step 6: Add the demo stage**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
async function runAll(tmp, failures) {
```
New:
```js
const DEMO_DIR = path.join(ROOT, 'internal', 'wasbas', 'examples');
const DEMO_PROFILES = ['debug', 'ide', 'release'];

// readGoldenText reads a golden file with CRLF normalized to LF (Windows checkouts).
function readGoldenText(file) {
  return readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
}

// runDemos builds every gallery demo for each profile with wasbas-dev and checks
// the wasm run against the Go goldens (Part 0 section 9.4).
async function runDemos(exe, tmp, failures) {
  const ids = readdirSync(DEMO_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(path.join(DEMO_DIR, d.name, 'main.bas')))
    .map((d) => d.name)
    .sort();
  if (ids.length === 0) failures.push(`no demos in ${path.relative(ROOT, DEMO_DIR)}`);
  let runs = 0;
  for (const id of ids) {
    const dir = path.join(DEMO_DIR, id);
    if (!existsSync(path.join(dir, 'expect.out'))) {
      failures.push(`demo ${id}: expect.out is missing`);
      continue;
    }
    const wantOut = readGoldenText(path.join(dir, 'expect.out'));
    const screenFile = path.join(dir, 'expect.screen');
    const wantScreen = existsSync(screenFile) ? readGoldenText(screenFile) : null;
    const inputFile = path.join(dir, 'expect.json');
    const input = existsSync(inputFile) ? JSON.parse(readFileSync(inputFile, 'utf8')) : {};
    for (const profile of DEMO_PROFILES) {
      const label = `demo ${id} (${profile})`;
      const wasmFile = path.join(tmp, `${id}-${profile}.wasm`);
      const mapFile = path.join(tmp, `${id}-${profile}.map.json`);
      const built = runTool(exe, ['build', '--profile', profile, '-o', wasmFile, '--map', mapFile, path.join('internal', 'wasbas', 'examples', id)]);
      if (built.status !== 0) {
        failures.push(`${label}: wasbas-dev build exited ${built.status}:\n${built.stderr}`);
        continue;
      }
      const debugMap = JSON.parse(readFileSync(mapFile, 'utf8'));
      const r = await runModule(readFileSync(wasmFile), { stdin: input.stdin || [], keys: input.keys || '', debugMap });
      runs++;
      const problems = [];
      if (r.detail) problems.push(`${r.stop}: ${r.detail}`);
      if (r.stop !== 'done') problems.push(`stop: want done, got ${r.stop}`);
      if (r.exitCode !== 0) problems.push(`exit code: want 0, got ${r.exitCode}`);
      if (r.stdout !== wantOut) problems.push('stdout differs from expect.out:\n' + lineDiff(wantOut, r.stdout));
      if (wantScreen !== null && r.screen !== wantScreen) problems.push('screen differs from expect.screen:\n' + lineDiff(wantScreen, r.screen));
      if (problems.length > 0) failures.push(`${label}:\n  ${problems.join('\n  ')}`);
    }
  }
  return { demos: ids.length, runs };
}

async function runAll(tmp, failures) {
```

- [ ] **Step 7: Run the demo stage after the conformance stage**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
    if (suiteRun.status !== 3) return { values, cases: 0, runs: 0 };
  }
  const { cases, runs } = await runSuite(suiteDir, failures);
  return { values, cases, runs };
}
```
New:
```js
    if (suiteRun.status !== 3) return { values, cases: 0, runs: 0, demos: 0 };
  }
  const { cases, runs } = await runSuite(suiteDir, failures);
  const demo = await runDemos(exe, tmp, failures);
  return { values, cases, runs: runs + demo.runs, demos: demo.demos };
}
```

- [ ] **Step 8: Count the demos in the summary**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  let summary = { values: 0, cases: 0, runs: 0 };
```
New:
```js
  let summary = { values: 0, cases: 0, runs: 0, demos: 0 };
```

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  console.log(`wasbas: ${summary.cases} cases, ${summary.runs} runs OK`);
```
New:
```js
  console.log(`wasbas: ${summary.cases} cases, ${summary.runs} runs, ${summary.demos} demos OK`);
```

- [ ] **Step 9: Run the Node harness**

```bash
npm run test:wasbas
```
Expected: exit status 0.
- The output shows, in this order, the runtime unit tests, Part C's runner unit tests and then Part F's editor unit tests. The output format of each comes from its own part.
- The last two lines are `wasbas: number cross-check <n> values OK` and `wasbas: <cases> cases, <runs> runs, 10 demos OK`. `<runs>` is the previous conformance run count plus 30.

If the harness stops with `wasbas: editor unit tests failed`, that is a Part F failure; report it as BLOCKED and quote the editor test output. On a demo failure, each `FAIL demo <id> (<profile>)` line names the stop reason and the first lines that differ. Report these as BLOCKED, too; do not edit goldens.

- [ ] **Step 10: Check the line budget and the Go side once more**

```bash
node -e "console.log(require('fs').readFileSync('scripts/test-wasbas.mjs','utf8').split('\n').length)"
go test ./internal/wasbas/... -count=1
```
Expected:
- a line count below 1100, about 285 plus whatever Part C added;
- then `ok` for every package under `internal/wasbas`, including `internal/wasbas/examples`.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): run the demo gallery and the editor unit tests in the Node harness" -- scripts/test-wasbas.mjs
```
Expected:
- detect-changes shows only `scripts/test-wasbas.mjs` and has no `partial` or `truncated` flag;
- commit-paths prints one commit with 1 file.
