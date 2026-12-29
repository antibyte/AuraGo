package examples

import (
	"archive/zip"
	"bytes"
	"context"
	"embed"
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
	"testing/fstest"
	"time"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/source"
)

var update = flag.Bool("update", false, "rewrite expect.out, expect.screen and expect.log from the L1 interpreter run")

// Only tests embed the original gallery files alongside the release archive.
//
//go:embed */*.bas */meta.json */assets/*
var gallerySources embed.FS

func TestEmbeddedGalleryMatchesSources(t *testing.T) {
	gallery, err := zip.NewReader(bytes.NewReader(galleryZIP), int64(len(galleryZIP)))
	if err != nil {
		t.Fatal(err)
	}
	count := 0
	err = fs.WalkDir(gallerySources, ".", func(name string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		count++
		want, err := gallerySources.ReadFile(name)
		if err != nil {
			return err
		}
		if strings.Count(name, "/") == 1 && (strings.HasSuffix(name, ".bas") || strings.HasSuffix(name, "/meta.json")) {
			want = bytes.ReplaceAll(want, []byte("\r\n"), []byte("\n"))
		}
		got, err := fs.ReadFile(gallery, name)
		if err != nil || !bytes.Equal(got, want) {
			t.Errorf("%s differs from the embedded gallery. Run go generate ./internal/wasbas/examples", name)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(gallery.File) != count {
		t.Fatalf("embedded gallery has %d files, want %d. Run go generate ./internal/wasbas/examples", len(gallery.File), count)
	}
}

// galleryIDs is the order of the demo gallery (Part 0 section 9.1; P4c CR-L1
// appends the eight QB demos; P6 Part F appends the three 3D demos).
var galleryIDs = []string{"mandelbrot", "primes", "life", "hanoi", "queens", "sortlab", "pidigits", "calc", "adventure", "snake", "catcher", "breaker", "cave", "swarm", "raytracer", "zxspectrum", "voxelflight", "glowdigger", "stargarden", "qb-starlight", "qb-plasma", "qb-inferno", "qb-tunnel", "qb-metaballs", "qb-ripples", "qb-julia", "qb-vector", "cascade", "orrery", "neoncity", "pulse", "wavescope", "orbitlab", "stepgrid", "webjson", "webxml", "socketlab", "koigarden", "prismpass", "silksky", "velvetkeys", "nighttrain", "coppertide", "arcadefx", "voicelink", "phaserift", "c64", "raycores", "mirrors", "aiadventure", "notegalaxy", "subtitles", "lens", "cmdbridge", "firstlight", "nightwire", "wildtype", "puppets", "volcano", "pico8", "eisenflut", "lightworks", "aether", "emberward", "riftrush", "glassworks", "pinwheel", "breakwater", "moonhop", "starbowl"}

// wantDemos is the size of the gallery (Part 0 section 9.3; P4a Part 0
// section 11.2 adds Star Garden as demo 19; P4c CR-L1 adds the QB demos 20-27;
// P6 adds the 3D demos 28-30, followed by Pulse 128).
const wantDemos = 70

// pendingDemos are gallery demos whose folders a later task adds; the gallery
// checks skip them, and shippedProblems drops their loader problems (after P6
// F2 their assets/ folders exist before their main.bas). P6 F1 lists the three
// 3D demos; F3, F4 and F5 each remove their id.
var pendingDemos = map[string]bool{}

// maxFrames is the largest frames value of an expect.json (Part 0 section 9.3).
const maxFrames = 6000

// stepBudget is the L1 step limit of a demo without max_steps (Part 0
// section 9.2).
const stepBudget = 30_000_000

// maxDemoSteps caps max_steps in expect.json. A full-screen QB demo costs
// millions of steps per frame (P4c CR-L3); its expect.json sets max_steps to
// 1.5 times its logged L1 steps, rounded up to a million.
const maxDemoSteps = 120_000_000

// l2StepFactor gives the L2 run, which adds fuel checks and resume code, room.
const l2StepFactor = 4

// runFuel is the L2 fuel refill, as in the conformance runner.
const runFuel = 10_000

// runTimeout keeps a slow or busy machine from failing a demo on wall time.
const runTimeout = time.Minute

// maxLines is the size limit of every .bas file of a demo (Part 0 section 9.2).
const maxLines = 300

// forbiddenFuncs are the RNG helpers; demos use their own LCG (Part 0 section 9.2).
var forbiddenFuncs = []string{"$rt_rnd", "$rt_rnd_arg", "$rt_rnd_seed", "$rt_randomize_timer"}

// demoFiles are the only files a demo folder may hold.
var demoFiles = map[string]bool{"main.bas": true, "meta.json": true, "expect.out": true, "expect.json": true, "expect.screen": true, "expect.log": true}

var tagPattern = regexp.MustCompile(`^[a-z]+$`)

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
	r1 := interp.Run(ctx, l1.Module, interp.Options{Stdin: in.Stdin, Keys: in.Keys, MaxSteps: limit, Timeout: runTimeout, MaxFrames: in.Frames, KeyEvents: in.KeyEvents, Assets: demoAssets(d.Assets)})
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
	opts := interp.Options{Stdin: in.Stdin, Keys: in.Keys, MaxSteps: l2StepFactor * limit, Timeout: runTimeout, Fuel: runFuel, Chaos: true, Seed: 1, MaxFrames: in.Frames, KeyEvents: in.KeyEvents, Assets: demoAssets(d.Assets)}
	checkRun(t, "L2-ide-chaos1", interp.Run(ctx, l2.Module, opts), want)

	for _, prof := range []ir.Profile{ir.ProfileDebug, ir.ProfileIDERun, ir.ProfileRelease} {
		b := compiler.Build(ctx, p, prof)
		if msgs := diagLines(b.FileSet, b.Diagnostics, diag.Error); len(msgs) > 0 || b.Wasm == nil {
			t.Errorf("build %s:\n%s", prof, strings.Join(msgs, "\n"))
		}
	}
}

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

// shippedProblems is loadProblems without the folders of pending demos, whose
// assets/ folders exist before their main.bas (P6 Part F, CR-F3).
func shippedProblems() []string {
	var out []string
	for _, p := range loadProblems() {
		if id, _, _ := strings.Cut(p, ":"); !pendingDemos[id] {
			out = append(out, p)
		}
	}
	return out
}

// demoAssets serves a demo's assets to the interpreter by their "assets/<name>"
// path (P6-15).
func demoAssets(assets []Asset) host.AssetLoader {
	return func(p string) ([]byte, bool) {
		for _, a := range assets {
			if a.Path == p {
				return a.Data, true
			}
		}
		return nil, false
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
		return fmt.Sprintf(" (stopped at the step limit after %d steps; the default limit is %d at L1, and expect.json may set max_steps up to %d, P4c CR-L3)", r.Steps, stepBudget, maxDemoSteps)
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
	if in.MaxSteps < 0 || in.MaxSteps > maxDemoSteps {
		t.Fatalf("%s/expect.json: max_steps %d is outside 0..%d", id, in.MaxSteps, maxDemoSteps)
	}
	if in.Frames < 0 || in.Frames > maxFrames {
		t.Fatalf("%s/expect.json: frames %d is outside 0..%d", id, in.Frames, maxFrames)
	}
	if len(in.KeyEvents) > 0 && in.Frames == 0 {
		t.Fatalf("%s/expect.json: key_events need frames", id)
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
	if p := shippedProblems(); len(p) > 0 {
		t.Fatalf("the loader skipped demos:\n%s", strings.Join(p, "\n"))
	}
	want, order := shippedDemos()
	if got := IDs(); !slices.Equal(got, want) {
		t.Fatalf("IDs() = %v, want %v", got, want)
	}
	entries, err := os.ReadDir(".")
	if err != nil {
		t.Fatal(err)
	}
	var dirs []string
	for _, e := range entries {
		if e.IsDir() && !pendingDemos[e.Name()] {
			dirs = append(dirs, e.Name())
		}
	}
	if sorted := slices.Sorted(slices.Values(want)); !slices.Equal(dirs, sorted) {
		t.Errorf("demo folders %v, want %v", dirs, sorted)
	}
	for _, id := range want {
		m := readMeta(t, id)
		if m.ID != id || m.Order != order[id] {
			t.Errorf("%s/meta.json: id %q order %d, want id %q order %d", id, m.ID, m.Order, id, order[id])
		}
		if len(m.Title) != 2 || m.Title["en"] == "" || m.Title["de"] == "" {
			t.Errorf("%s/meta.json: title needs exactly a non-empty en and de text, got %v", id, m.Title)
		}
		langs := []string{"en", "de"}
		if id == "lightworks" || id == "aether" || id == "emberward" || id == "riftrush" || id == "glassworks" || id == "pinwheel" || id == "breakwater" || id == "moonhop" || id == "starbowl" {
			langs = []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
		}
		if len(m.Description) != len(langs) {
			t.Errorf("%s/meta.json: want %d descriptions, got %d", id, len(langs), len(m.Description))
		}
		for _, lang := range langs {
			if strings.TrimSpace(m.Description[lang]) == "" {
				t.Errorf("%s/meta.json: missing %s description", id, lang)
			}
		}
		if len(m.Tags) == 0 || len(m.Tags) > 4 {
			t.Errorf("%s/meta.json: %d tags, want 1 to 4", id, len(m.Tags))
		}
		for _, tag := range m.Tags {
			if !tagPattern.MatchString(tag) {
				t.Errorf("%s/meta.json: tag %q is not one lowercase word", id, tag)
			}
		}
		if _, ok := readOptional(t, id, "main.bas"); !ok {
			t.Fatalf("%s/main.bas is missing", id)
		}
		files, err := os.ReadDir(id)
		if err != nil {
			t.Fatal(err)
		}
		for _, f := range files {
			if f.IsDir() && f.Name() == assetDir {
				continue
			}
			if f.IsDir() || !(demoFiles[f.Name()] || modulePattern.MatchString(f.Name())) {
				t.Errorf("%s: unexpected entry %q", id, f.Name())
			}
			if !strings.HasSuffix(f.Name(), ".bas") {
				continue
			}
			src, _ := readOptional(t, id, f.Name())
			if n := len(strings.Split(strings.TrimSuffix(src, "\n"), "\n")); n > maxLines {
				t.Errorf("%s/%s: %d lines, the limit is %d", id, f.Name(), n, maxLines)
			}
			// A QB demo starts with its dialect line (P4c CR-L2).
			if !strings.HasPrefix(src, "' ") && !strings.HasPrefix(src, "'$DIALECT: QB\n' ") {
				t.Errorf("%s/%s does not start with its header comment", id, f.Name())
			}
		}
		if _, ok := readOptional(t, id, "expect.out"); !ok {
			t.Errorf("%s/expect.out is missing", id)
		}
		// On disk, so a file the embed patterns would drop is caught too (P6-15).
		if _, err := loadAssets(os.DirFS("."), id); err != nil {
			t.Errorf("%s: %v", id, err)
		}
	}
}

// TestExamplesAPI checks List, Get and IDs: German titles for "de" with the
// English fallback, the two project files in order, and ok == false for an
// unknown id (Part 0 section 9.3).
// TestLoadDemoModules checks that module files next to main.bas are loaded,
// sorted, normalized to LF, and that other names are ignored.
func TestLoadDemoModules(t *testing.T) {
	fsys := fstest.MapFS{
		"multi/meta.json":    {Data: []byte(`{"id":"multi","order":1,"tags":["x"],"title":{"en":"T"},"description":{"en":"D"}}`)},
		"multi/main.bas":     {Data: []byte("' main.bas\nImport zeta\n")},
		"multi/zeta.bas":     {Data: []byte("' zeta.bas\r\n")},
		"multi/alpha.bas":    {Data: []byte("' alpha.bas\n")},
		"multi/Bad-Name.bas": {Data: []byte("' ignored\n")},
	}
	ds, bad := loadAll(fsys)
	if len(bad) != 0 || len(ds) != 1 {
		t.Fatalf("loadAll = %d demos, problems %v", len(ds), bad)
	}
	got := []string{}
	for _, f := range ds[0].modules {
		got = append(got, f.Path+"="+f.Text)
	}
	if want := []string{"src/alpha.bas=' alpha.bas\n", "src/zeta.bas=' zeta.bas\n"}; !reflect.DeepEqual(got, want) {
		t.Errorf("modules = %q, want %q", got, want)
	}
}

// TestLoadDemoAssets checks the assets/ folder of a demo (P6-15): sorted
// "assets/<name>" paths, and a skipped demo for another extension, an upper
// case or dot name, a subfolder, an empty file, a file over 512 KiB and more
// than 2 MiB in all. PNG and JPEG pictures are allowed (S3-T09), GIF is not.
func TestLoadDemoAssets(t *testing.T) {
	base := func(extra fstest.MapFS) fstest.MapFS {
		fsys := fstest.MapFS{
			"d/meta.json": {Data: []byte(`{"id":"d","order":1,"tags":["x"],"title":{"en":"T"},"description":{"en":"D"}}`)},
			"d/main.bas":  {Data: []byte("' d\n")},
		}
		for name, file := range extra {
			fsys[name] = file
		}
		return fsys
	}
	ds, problems := loadAll(base(fstest.MapFS{
		"d/assets/zap.wav":   {Data: []byte("RIFF")},
		"d/assets/model.glb": {Data: []byte("glTF")},
		"d/assets/pic.png":   {Data: []byte("\x89PNG")},
		"d/assets/photo.jpg": {Data: []byte("\xff\xd8")},
	}))
	if len(problems) != 0 || len(ds) != 1 {
		t.Fatalf("loadAll = %d demos, problems %v", len(ds), problems)
	}
	want := []Asset{
		{Path: "assets/model.glb", Data: []byte("glTF")},
		{Path: "assets/photo.jpg", Data: []byte("\xff\xd8")},
		{Path: "assets/pic.png", Data: []byte("\x89PNG")},
		{Path: "assets/zap.wav", Data: []byte("RIFF")},
	}
	if !reflect.DeepEqual(ds[0].assets, want) {
		t.Errorf("assets = %q, want %q", ds[0].assets, want)
	}
	half := make([]byte, maxAssetBytes)
	// Four files of 512 KiB are 2 MiB in all.
	four := fstest.MapFS{}
	for _, n := range []string{"a.wav", "b.wav", "c.png", "d.jpg"} {
		four["d/assets/"+n] = &fstest.MapFile{Data: half}
	}
	if ds, problems := loadAll(base(four)); len(problems) != 0 || len(ds) != 1 || len(ds[0].assets) != 4 {
		t.Errorf("2 MiB in all: loadAll = %d demos, problems %v; want it accepted", len(ds), problems)
	}
	bad := map[string]fstest.MapFS{
		"gif":             {"d/assets/anim.gif": {Data: []byte("GIF89a")}},
		"jpeg extension":  {"d/assets/photo.jpeg": {Data: []byte("x")}},
		"other extension": {"d/assets/notes.txt": {Data: []byte("x")}},
		"upper case":      {"d/assets/Zap.WAV": {Data: []byte("x")}},
		"dot name":        {"d/assets/..wav": {Data: []byte("x")}},
		"folder":          {"d/assets/sub/zap.wav": {Data: []byte("x")}},
		"empty":           {"d/assets/zap.wav": {}},
		"over 512 KiB":    {"d/assets/zap.wav": {Data: make([]byte, maxAssetBytes+1)}},
		"over 2 MiB":      {"d/assets/a.wav": {Data: half}, "d/assets/b.wav": {Data: half}, "d/assets/c.png": {Data: half}, "d/assets/d.jpg": {Data: half}, "d/assets/e.wav": {Data: []byte("x")}},
	}
	for name, extra := range bad {
		if ds, problems := loadAll(base(extra)); len(ds) != 0 || len(problems) != 1 {
			t.Errorf("%s: loadAll = %d demos, problems %v; want the demo skipped", name, len(ds), problems)
		}
	}
}

func TestExamplesAPI(t *testing.T) {
	ids := IDs()
	if want, _ := shippedDemos(); len(ids) != len(want) {
		t.Fatalf("IDs() = %v, want %d demos", ids, len(want))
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
		dir, err := os.ReadDir(id)
		if err != nil {
			t.Fatal(err)
		}
		for _, f := range dir {
			if modulePattern.MatchString(f.Name()) && f.Name() != "main.bas" {
				text, _ := readOptional(t, id, f.Name())
				wantFiles = append(wantFiles, project.File{Path: "src/" + f.Name(), Text: text})
			}
		}
		if !reflect.DeepEqual(got.Files, wantFiles) {
			t.Errorf("Get(%q).Files is not wasbas.json + src/main.bas + sorted modules with the demo sources", id)
		}
		if p := project.FromFiles(got.Files); p.Entry != "src/main.bas" {
			t.Errorf("Get(%q): project entry %q, want src/main.bas", id, p.Entry)
		}
	}
	if got := List("xx"); !reflect.DeepEqual(got, en) {
		t.Error("an unavailable language must fall back to English")
	}
	for i, got := range List("fr-CA") {
		m := readMeta(t, got.ID)
		want := en[i]
		if fr := m.Description["fr"]; fr != "" {
			want.Description = fr
		}
		detail, ok := Get(got.ID, "FR_CA")
		if !ok || !reflect.DeepEqual(got, want) || !reflect.DeepEqual(detail.Summary, want) {
			t.Errorf("%s: wrong language or fallback in list or detail", got.ID)
		}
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

// TestGlowdiggerEmulatorCopies keeps the emulator modules of the glowdigger
// demo byte-identical to the zxspectrum demo they are copied from.
func TestGlowdiggerEmulatorCopies(t *testing.T) {
	for _, m := range []string{"beeper", "memory", "z80regs", "z80alu", "z80xy", "z80cb", "z80ed", "z80ld", "z80", "ula", "keys"} {
		name := m + ".bas"
		want, err := os.ReadFile(filepath.Join("zxspectrum", name))
		if err != nil {
			t.Fatal(err)
		}
		got, err := os.ReadFile(filepath.Join("glowdigger", name))
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(got, want) {
			t.Errorf("glowdigger/%s differs from zxspectrum/%s; copy the file from zxspectrum/", name, name)
		}
	}
}
