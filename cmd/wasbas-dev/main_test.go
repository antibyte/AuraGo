package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"

	"aurago/internal/wasbas/opt"
)

type jsonDiag struct {
	Code string
	File string
}

type jsonDecl struct {
	Name string
	Kind string
}

type checkOutput struct {
	Diagnostics []jsonDiag
	Index       struct{ Decls []jsonDecl }
}

type runOutput struct {
	Stop   string
	Stdout string
	Error  *struct{ Number, Line int }
}

type suiteOutput struct {
	Version int
	ABI     int
	Fuel    int
	Cases   []suiteCaseOutput
}

type suiteCaseOutput struct {
	Name    string
	Stdin   []string
	Endless bool
	Expect  struct{ Stdout string }
	Interp  *struct{ Stop, Stdout string }
	Builds  map[string]struct{ Wasm, Map string }
}

type corpusOutput struct {
	Version int
	F64     [][2]string
	F32     [][2]string
	Val     [][2]string
}

const inputSrc = "Dim n As String\nInput \"Name\"; n\nPrint \"Hi \"; n\n"

func runCLI(t *testing.T, args ...string) (int, string, string) {
	t.Helper()
	var stdout, stderr bytes.Buffer
	code := run(args, &stdout, &stderr)
	return code, stdout.String(), stderr.String()
}

func writeFile(t *testing.T, path, text string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

func program(t *testing.T, src string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "prog.bas")
	writeFile(t, path, src)
	return path
}

func TestUsageErrors(t *testing.T) {
	if code, _, _ := runCLI(t); code != 2 {
		t.Fatalf("no args: exit %d, want 2", code)
	}
	if code, _, stderr := runCLI(t, "frobnicate"); code != 2 || !strings.Contains(stderr, "unknown command") {
		t.Fatalf("unknown command: exit %d stderr %q", code, stderr)
	}
	if code, _, _ := runCLI(t, "check"); code != 2 {
		t.Fatalf("check without PATH: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "check", filepath.Join(t.TempDir(), "missing.bas")); code != 2 {
		t.Fatalf("check of a missing file: exit %d, want 2", code)
	}
}

func TestCheckText(t *testing.T) {
	code, stdout, _ := runCLI(t, "check", program(t, "Print x\n"))
	if code != 1 || !strings.Contains(stdout, "WB2001") || !strings.Contains(stdout, "prog.bas:1:") {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
	if code, stdout, _ := runCLI(t, "check", program(t, "Print 1\n")); code != 0 || stdout != "" {
		t.Fatalf("clean program: exit %d stdout %q", code, stdout)
	}
}

func TestCheckJSON(t *testing.T) {
	code, stdout, _ := runCLI(t, "check", "--json", program(t, "Dim a As Integer\na = 1\nPrint a\n"))
	if code != 0 || !strings.Contains(stdout, "\"diagnostics\":[]") {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
	var got checkOutput
	if err := json.Unmarshal([]byte(stdout), &got); err != nil {
		t.Fatal(err)
	}
	found := false
	for _, d := range got.Index.Decls {
		found = found || (d.Name == "a" && d.Kind == "variable")
	}
	if !found {
		t.Fatalf("index has no variable a: %+v", got.Index.Decls)
	}
	code, stdout, _ = runCLI(t, "check", program(t, "Print x\n"), "--json")
	if code != 1 {
		t.Fatalf("errors: exit %d", code)
	}
	got = checkOutput{}
	if err := json.Unmarshal([]byte(stdout), &got); err != nil {
		t.Fatal(err)
	}
	if len(got.Diagnostics) == 0 || got.Diagnostics[0].Code != "WB2001" || got.Diagnostics[0].File != "prog.bas" {
		t.Fatalf("diagnostics %+v", got.Diagnostics)
	}
}

func TestDumpTokensAndAST(t *testing.T) {
	path := program(t, "Print 1\n")
	code, stdout, _ := runCLI(t, "dump", "--tokens", path)
	if code != 0 || !strings.Contains(stdout, "1:7 INT \"1\"") {
		t.Fatalf("tokens: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "dump", path)
	if code != 0 || !strings.Contains(stdout, "PrintStmt") {
		t.Fatalf("ast: exit %d stdout %q", code, stdout)
	}
	if code, _, _ := runCLI(t, "dump", "--tokens", "--ast", path); code != 2 {
		t.Fatalf("--tokens --ast: exit %d, want 2", code)
	}
	code, _, stderr := runCLI(t, "dump", program(t, "Print (1\n"))
	if code != 1 || stderr == "" {
		t.Fatalf("parse error: exit %d stderr %q", code, stderr)
	}
}

func TestIRLevelsAndFunc(t *testing.T) {
	path := program(t, "Print 1 + 2\n")
	code, stdout, _ := runCLI(t, "ir", "--level", "0", path)
	if code != 0 || !strings.HasPrefix(stdout, "module ") || !strings.Contains(stdout, "level=L0") {
		t.Fatalf("L0: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "ir", "--level", "2", "--profile", "release", path)
	if code != 0 || !strings.Contains(stdout, "level=L2 profile=release") {
		t.Fatalf("L2: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "ir", "--func", "$main", path)
	if code != 0 || !strings.Contains(stdout, "func @$main(") {
		t.Fatalf("--func: exit %d stdout %q", code, stdout)
	}
	if code, _, _ := runCLI(t, "ir", "--func", "Nope", path); code != 2 {
		t.Fatalf("unknown func: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "ir", "--level", "3", path); code != 2 {
		t.Fatalf("bad level: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "ir", program(t, "Print x\n")); code != 1 {
		t.Fatalf("compile error: exit %d, want 1", code)
	}
}

func TestBuildWritesWasmAndMap(t *testing.T) {
	path := program(t, "Print \"Hello\"\n")
	dir := t.TempDir()
	out, mapPath := filepath.Join(dir, "out.wasm"), filepath.Join(dir, "out.map.json")
	code, stdout, stderr := runCLI(t, "build", "--profile", "ide", "-o", out, "--map", mapPath, path)
	if code != 0 {
		t.Fatalf("exit %d stderr %q", code, stderr)
	}
	data, err := os.ReadFile(out)
	if err != nil || !strings.HasPrefix(string(data), "\x00asm") {
		t.Fatalf("bad wasm: %v", err)
	}
	if want := out + " " + strconv.Itoa(len(data)) + " bytes (profile ide)\n"; stdout != want {
		t.Fatalf("stdout %q, want %q", stdout, want)
	}
	var m struct {
		Version int
		Profile string
	}
	raw, err := os.ReadFile(mapPath)
	if err != nil || json.Unmarshal(raw, &m) != nil || m.Version != 1 || m.Profile != "ide" {
		t.Fatalf("bad map %q: %v", raw, err)
	}
}

func TestBuildErrors(t *testing.T) {
	out := filepath.Join(t.TempDir(), "out.wasm")
	if code, _, stderr := runCLI(t, "build", "--profile", "release", "-o", out, program(t, "Print x\n")); code != 1 || !strings.Contains(stderr, "WB2001") {
		t.Fatalf("compile error: exit %d stderr %q", code, stderr)
	}
	if _, err := os.Stat(out); err == nil {
		t.Fatal("build wrote a module despite errors")
	}
	path := program(t, "Print 1\n")
	if code, _, _ := runCLI(t, "build", "--profile", "ide", path); code != 2 {
		t.Fatalf("missing -o: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "build", "--profile", "fast", "-o", out, path); code != 2 {
		t.Fatalf("bad profile: exit %d, want 2", code)
	}
}

func TestRunLevels(t *testing.T) {
	path := program(t, "Print 1 + 2\n")
	for _, args := range [][]string{{"--level", "0"}, {"--level", "1"}, {"--level", "2"}, {"--level", "2", "--profile", "release"}, {"--level", "2", "--profile", "debug", "--chaos", "3"}} {
		code, stdout, stderr := runCLI(t, append(append([]string{"run"}, args...), path)...)
		if code != 0 || stdout != " 3\n" {
			t.Fatalf("%v: exit %d stdout %q stderr %q", args, code, stdout, stderr)
		}
	}
}

func TestRunStdinAndChaos(t *testing.T) {
	path := program(t, inputSrc)
	stdin := filepath.Join(t.TempDir(), "in.txt")
	writeFile(t, stdin, "Bob\r\n")
	for _, args := range [][]string{{"--level", "1"}, {"--level", "2", "--chaos", "1"}, {"--level", "2", "--chaos", "2"}} {
		code, stdout, stderr := runCLI(t, append(append([]string{"run", "--stdin", stdin}, args...), path)...)
		if code != 0 || stdout != "Name? Bob\nHi Bob\n" {
			t.Fatalf("%v: exit %d stdout %q stderr %q", args, code, stdout, stderr)
		}
	}
}

func TestRunInputExhausted(t *testing.T) {
	code, stdout, stderr := runCLI(t, "run", program(t, inputSrc))
	if code != 5 || stdout != "Name? " || !strings.Contains(stderr, "stopped: input_exhausted") {
		t.Fatalf("exit %d stdout %q stderr %q", code, stdout, stderr)
	}
}

func TestRunRuntimeError(t *testing.T) {
	code, _, stderr := runCLI(t, "run", program(t, "Dim a(2) As Integer\na(5) = 1\n"))
	if code != 4 || !strings.Contains(stderr, "runtime error 9 (Subscript out of range) at prog.bas:2:1") {
		t.Fatalf("exit %d stderr %q", code, stderr)
	}
}

func TestRunEndCode(t *testing.T) {
	code, stdout, stderr := runCLI(t, "run", program(t, "Print \"x\"\nEnd 3\n"))
	if code != 0 || stdout != "x\n" || !strings.Contains(stderr, "exit code 3") {
		t.Fatalf("exit %d stdout %q stderr %q", code, stdout, stderr)
	}
}

func TestRunJSON(t *testing.T) {
	code, stdout, _ := runCLI(t, "run", "--json", program(t, "Print 1 + 2\n"))
	var got runOutput
	if code != 0 || json.Unmarshal([]byte(stdout), &got) != nil || got.Stop != "done" || got.Stdout != " 3\n" || got.Error != nil {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "run", "--json", "--level", "2", program(t, "Dim a(2) As Integer\na(5) = 1\n"))
	got = runOutput{}
	if code != 4 || json.Unmarshal([]byte(stdout), &got) != nil || got.Stop != "error" || got.Error == nil || got.Error.Number != 9 || got.Error.Line != 2 {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
}

func TestRunFlagErrors(t *testing.T) {
	path := program(t, "Print 1\n")
	for _, args := range [][]string{{"--chaos", "1"}, {"--level", "2", "--fuel", "0"}, {"--profile", "fast"}, {"--level", "2", "--chaos", "x"}} {
		if code, _, _ := runCLI(t, append(append([]string{"run"}, args...), path)...); code != 2 {
			t.Fatalf("%v: exit %d, want 2", args, code)
		}
	}
	if code, _, _ := runCLI(t, "run", "--stdin", filepath.Join(t.TempDir(), "none.txt"), path); code != 2 {
		t.Fatalf("missing stdin file: exit %d, want 2", code)
	}
}

func TestNumCorpus(t *testing.T) {
	dir := t.TempDir()
	a, b := filepath.Join(dir, "a.json"), filepath.Join(dir, "b.json")
	for _, p := range []string{a, b} {
		if code, _, stderr := runCLI(t, "numcorpus", "--out", p, "--seed", "7"); code != 0 {
			t.Fatalf("exit %d stderr %q", code, stderr)
		}
	}
	da, errA := os.ReadFile(a)
	db, errB := os.ReadFile(b)
	if errA != nil || errB != nil || !bytes.Equal(da, db) {
		t.Fatal("numcorpus output differs for one seed")
	}
	var c corpusOutput
	if err := json.Unmarshal(da, &c); err != nil {
		t.Fatal(err)
	}
	if c.Version != 1 || len(c.F64) < 10000 || len(c.F32) < 8000 || len(c.Val) < 2000 {
		t.Fatalf("version %d sizes %d/%d/%d", c.Version, len(c.F64), len(c.F32), len(c.Val))
	}
	if !slices.Contains(c.F64, [2]string{"3fb999999999999a", "0.1"}) || !slices.Contains(c.F32, [2]string{"3dcccccd", "0.1"}) || !slices.Contains(c.Val, [2]string{"&HFF", "406fe00000000000"}) {
		t.Fatal("corpus lacks the 0.1 / Single 0.1 / &HFF entries")
	}
	if code, _, _ := runCLI(t, "numcorpus"); code != 2 {
		t.Fatalf("missing --out: exit %d, want 2", code)
	}
}

func TestBuildSuite(t *testing.T) {
	suite := t.TempDir()
	writeFile(t, filepath.Join(suite, "fmt_hello.bas"), "Print \"Hello\"\n")
	writeFile(t, filepath.Join(suite, "fmt_hello.out"), "Hello\n")
	writeFile(t, filepath.Join(suite, "yield_pure.bas"), "' wasbas: endless\nDim n As Long\nDo: n += 1: Loop\n")
	out := t.TempDir()
	code, _, stderr := runCLI(t, "build-suite", "--out", out, "--suite", suite)
	if code != 0 {
		t.Fatalf("exit %d stderr %q", code, stderr)
	}
	raw, err := os.ReadFile(filepath.Join(out, "manifest.json"))
	if err != nil {
		t.Fatal(err)
	}
	var m suiteOutput
	if err := json.Unmarshal(raw, &m); err != nil {
		t.Fatal(err)
	}
	if m.Version != 1 || m.ABI != 1 || m.Fuel != 10000 || len(m.Cases) != 2 || !strings.Contains(string(raw), "\"stdin\":[]") {
		t.Fatalf("manifest header %+v", m)
	}
	hello, endless := m.Cases[0], m.Cases[1]
	if hello.Name != "fmt_hello" || hello.Expect.Stdout != "Hello\n" || hello.Interp == nil || hello.Interp.Stop != "done" || hello.Interp.Stdout != "Hello\n" {
		t.Fatalf("fmt_hello %+v", hello)
	}
	for _, prof := range []string{"debug", "ide", "release"} {
		b, ok := hello.Builds[prof]
		if !ok {
			t.Fatalf("fmt_hello has no %s build", prof)
		}
		data, err := os.ReadFile(filepath.Join(out, filepath.FromSlash(b.Wasm)))
		if err != nil || !strings.HasPrefix(string(data), "\x00asm") {
			t.Fatalf("%s wasm: %v", prof, err)
		}
		if _, err := os.Stat(filepath.Join(out, filepath.FromSlash(b.Map))); err != nil {
			t.Fatalf("%s map: %v", prof, err)
		}
	}
	if endless.Name != "yield_pure" || !endless.Endless || endless.Interp != nil || len(endless.Builds) != 2 {
		t.Fatalf("yield_pure %+v", endless)
	}
	if _, ok := endless.Builds["release"]; ok {
		t.Fatal("endless case must not have a release build")
	}
	out2 := t.TempDir()
	if code, _, stderr := runCLI(t, "build-suite", "--out", out2, "--suite", suite, "--filter", "^fmt_", "--profiles", "release"); code != 0 {
		t.Fatalf("filtered: exit %d stderr %q", code, stderr)
	}
	raw, _ = os.ReadFile(filepath.Join(out2, "manifest.json"))
	m = suiteOutput{}
	if err := json.Unmarshal(raw, &m); err != nil || len(m.Cases) != 1 || len(m.Cases[0].Builds) != 1 {
		t.Fatalf("filtered manifest %s", raw)
	}
	if code, _, _ := runCLI(t, "build-suite", "--suite", suite); code != 2 {
		t.Fatalf("missing --out: exit %d, want 2", code)
	}
}

// TestQBShot writes the QB screen shown at the end of a run as a PNG (P4c
// F.8): 320x200 at --scale 1, palette entry 4 (AA0000) at (1, 0). A run
// without a QB screen exits 1.
func TestQBShot(t *testing.T) {
	src := program(t, "'$DIALECT: QB\nSCREEN 13\nPSET (1, 0), 4\n")
	out := filepath.Join(t.TempDir(), "shot.png")
	if code, _, stderr := runCLI(t, "qbshot", "--scale", "1", src, out); code != 0 {
		t.Fatalf("exit %d stderr %q", code, stderr)
	}
	f, err := os.Open(out)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	img, err := png.Decode(f)
	if err != nil {
		t.Fatal(err)
	}
	r, g, b, _ := img.At(1, 0).RGBA()
	r0, g0, b0, _ := img.At(0, 0).RGBA()
	if img.Bounds().Dx() != 320 || img.Bounds().Dy() != 200 || r>>8 != 0xAA || g != 0 || b != 0 || r0|g0|b0 != 0 {
		t.Fatalf("bounds %v, (1, 0) = %d %d %d, (0, 0) = %d %d %d", img.Bounds(), r>>8, g>>8, b>>8, r0>>8, g0>>8, b0>>8)
	}
	if code, _, _ := runCLI(t, "qbshot", program(t, "'$DIALECT: QB\nPRINT 1\n"), out); code != 1 {
		t.Fatalf("a run without a QB screen: exit %d, want 1", code)
	}
}

// TestManualDataCommands checks that reference and diagnostics print one JSON
// document with a version field, followed by exactly one newline.
func TestManualDataCommands(t *testing.T) {
	for _, name := range []string{"reference", "diagnostics"} {
		code, stdout, stderr := runCLI(t, name)
		if code != 0 {
			t.Fatalf("%s: exit %d, stderr %s", name, code, stderr)
		}
		if !strings.HasSuffix(stdout, "}\n") || strings.HasSuffix(stdout, "\n\n") {
			t.Fatalf("%s: output must end with the JSON and one newline", name)
		}
		var doc struct {
			Version *int `json:"version"`
		}
		if err := json.Unmarshal([]byte(stdout), &doc); err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if doc.Version == nil || *doc.Version < 1 {
			t.Fatalf("%s: missing version field", name)
		}
	}
	if code, _, _ := runCLI(t, "diagnostics", "extra"); code != 2 {
		t.Fatalf("diagnostics with an argument: exit %d, want 2", code)
	}
}

// TestPassesCommandAndFlag pins the passes table with the toggle rows, the --passes error text,
// that a build with the three P5b toggles off works, and that an empty pass list at L1 prints
// like L0 except the level (P5 Part 0 §8, P5b-1).
func TestPassesCommandAndFlag(t *testing.T) {
	row := func(a, b, c string) string { return fmt.Sprintf("%-12s %-17s %s\n", a, b, c) }
	want := row("PASS", "PROFILES", "DESCRIPTION")
	for _, p := range opt.Passes {
		profiles := "ide,release"
		if p.Name == "selfinline" {
			profiles = "release"
		}
		want += row(p.Name, profiles, p.Desc)
	}
	want += row("fuelthin", "debug,ide", "no fuel check in short counted loops; the enclosing check pays their trips")
	want += row("packed", "debug,ide,release", "8/16-bit storage for small types and, in Release with range, proven private Integer buffers")
	want += row("resumeloops", "debug,ide,release", "resumable loops stay reducible: fuel wrapper headers, loop-safe resume entries, rematerialized constants")
	want += row("peephole", "debug,ide,release", "fold copies, negations and integer constants, including constant Integer division in Release")
	want += row("literals", "ide,release", "reuse short string literals in loops")
	want += row("arrayloops", "release", "use bulk operations and specialize independent counted array updates")
	want += row("simd", "release", "vectorize profitable repeated updates with SIMD128 (requires arrayloops)")
	code, stdout, stderr := runCLI(t, "passes")
	if code != 0 || stderr != "" || stdout != want || strings.Count(stdout, "\n") != 1+len(opt.Passes)+len(passToggles) {
		t.Fatalf("passes: exit %d, stderr %q, stdout:\n%s", code, stderr, stdout)
	}
	if code, _, stderr := runCLI(t, "passes", "x"); code != 2 || stderr != "passes: takes no arguments\n" {
		t.Fatalf("passes x: exit %d, stderr %q", code, stderr)
	}
	path := program(t, "Print 1 + 2\n")
	out := filepath.Join(t.TempDir(), "out.wasm")
	code, _, stderr = runCLI(t, "build", "--profile", "ide", "-o", out, "--passes", "bogus", path)
	if want := "build: --passes: unknown pass \"bogus\" (valid: constfold, copyprop, dce, simplifycfg, promote, sccp, gvn, licm, range, strbuild, inline, unroll, sra, strchar, selfinline, fuelthin, packed, resumeloops, peephole, literals, arrayloops, simd, default, none, all)\n"; code != 2 || stderr != want {
		t.Fatalf("build --passes bogus: exit %d, stderr %q", code, stderr)
	}
	code, _, stderr = runCLI(t, "build", "--profile", "ide", "-o", out, "--passes", "-packed,-resumeloops,-peephole", path)
	if code != 0 {
		t.Fatalf("build --passes -packed,-resumeloops,-peephole: exit %d, stderr %q", code, stderr)
	}
	if _, err := os.Stat(out); err != nil {
		t.Fatalf("build with the P5b toggles off wrote no module: %v", err)
	}
	_, l0, _ := runCLI(t, "ir", "--level", "0", path)
	code, none, stderr := runCLI(t, "ir", "--passes", "none", path)
	if code != 0 || none != strings.Replace(l0, "level=L0", "level=L1", 1) {
		t.Fatalf("ir --passes none: exit %d, stderr %q, stdout:\n%s", code, stderr, none)
	}
}
