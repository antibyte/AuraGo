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
const wantDemos = 10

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
