# WasBas P1 — Part E: Conformance Corpus and Runner

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the `internal/wasbas/conformance` package (the case loader frozen in Part 0 §4.12, outcome comparison with a line diff, and a corpus lint test). Also deliver the conformance corpus `internal/wasbas/testdata/conformance/` with at least 177 hand-derived programs (`.bas` + exact `.out`, plus `.in` and `.screen` where needed), and the full Go runner (`run_test.go`) and coverage gate (`coverage_test.go`) that run every case through the interpreter at L0, L1, L2-IDE with chaos seeds 1–3, and L2-Release, and build every case for Debug, IDE-Run and Release.

**Architecture:**
- `conformance.go` uses only the standard library. `Load` reads every `.bas` in a directory in name order and validates:
  - the name pattern and area prefix;
  - the leading-comment directives of Part 0 §8.1;
  - the companion files.
  It returns `[]*Case`. `Case.Check(Outcome)` compares stop reason, exit code, runtime error number and line, stdout, and screen (only when a `.screen` exists), and prints a line diff.
- `conformance_test.go` (stdlib only, so it runs in Batch 1) tests the loader on temporary directories. It also contains `TestCorpusLint`, which every data task E2–E10 runs.
- `run_test.go` and `coverage_test.go` (E11, Batch 5) also import `compiler`, `interp`, `ir`, `wasm`, `project` and `builtins`, exactly the imports Part 0 §3 allows for this package's tests.
- Every `.out` is derived by hand from Part 0. On a mismatch, Part 0 semantics decide whether the program or the implementation is wrong. Never regenerate a `.out` from interpreter output.

**Tech Stack:** Go 1.27.4 (module `aurago`, standard library only), WasBas P1 BASIC (default dialect), bash (Git Bash) for the commit helper.

**Files (all owned by Part E, Part 0 §3):**
- `internal/wasbas/conformance/conformance.go`: `Case`, `Outcome`, `ExpectedError`, `DefaultDir`, `Load`, `(*Case).Check`, plus internal helpers and the exported convenience names `Prefixes` and `Prefix`. Nothing outside Part E relies on these two names.
- `internal/wasbas/conformance/conformance_test.go`: loader, checker and corpus lint tests (E1).
- `internal/wasbas/conformance/run_test.go`: the full runner (E11).
- `internal/wasbas/conformance/coverage_test.go`: builtin, statement-kind and per-prefix count gates (E11).
- `internal/wasbas/testdata/conformance/*.bas|*.out|*.in|*.screen`: the corpus (E1 seeds the two required endless cases; E2–E10 add the rest).

**Corpus authoring rules used throughout (from Part 0 §6.4–§6.6, §8.1, P0-3…P0-23):**
- PRINT writes `" "` + `Str(x)` for numbers unless the text starts with `-`. Nothing trails a number. Booleans print as `True`/`False` with no space. `;` writes nothing; `,` advances to the next 14-column zone (`next = ((col-1)\14+1)*14+1`; if `next > 80`, a newline). A missing final separator writes `"\n"`.
- Every `.out` ends with exactly one `"\n"`, and no program prints CR. Where a line has significant inner runs of spaces, a note before the block gives their counts.
- Float-to-integer conversions are always explicit (`CInt`/`CLng`), so the programs never depend on the implicit-narrowing rules. Doubles printed are integers, exact binary fractions, literals, or results whose shortest round-trip text is certain (§6.6 examples).
- Transcendental results are printed only after rounding, with a wide margin from the rounding boundary. `Rnd` is checked only through properties.

---

### Task E1: Conformance package, loader tests and corpus lint

**Files:**
- Create: `internal/wasbas/conformance/conformance_test.go`
- Create: `internal/wasbas/conformance/conformance.go`
- Create: `internal/wasbas/testdata/conformance/yield_sleep.bas`
- Create: `internal/wasbas/testdata/conformance/yield_pure.bas`

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/conformance/conformance_test.go`

```go
package conformance

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// writeCaseFiles writes name/text pairs into a fresh temporary directory.
func writeCaseFiles(t *testing.T, pairs ...string) string {
	t.Helper()
	if len(pairs)%2 != 0 {
		t.Fatal("writeCaseFiles needs name/text pairs")
	}
	dir := t.TempDir()
	for i := 0; i < len(pairs); i += 2 {
		if err := os.WriteFile(filepath.Join(dir, pairs[i]), []byte(pairs[i+1]), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func TestLoadReadsCasesAndDirectives(t *testing.T) {
	dir := writeCaseFiles(t,
		"err_sample.bas", "' err_sample: an error case\r\n' expect-error: 9 @ 4\r\nDim a(2) As Integer\r\na(3) = 1\r\n",
		"err_sample.out", "partial\r\n",
		"io_sample.bas", "' io_sample: input and keys\n\n' wasbas: keys=a b \n' wasbas: max-steps=500\n' expect-stop: input_exhausted\nDim x As Integer\nInput x\n",
		"io_sample.out", "? \n",
		"io_sample.in", "1\n2\n",
		"io_sample.screen", "? 1\n",
		"yield_loop.bas", "' yield_loop: endless\n' wasbas: endless\nDo: Loop\n",
		"ctl_exit.bas", "' ctl_exit: exit code\n' expect-exit: 3\nPrint \"x\"\nEnd 3\n",
		"ctl_exit.out", "x\n",
	)
	cases, err := Load(dir)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, c := range cases {
		names = append(names, c.Name)
	}
	if got := strings.Join(names, ","); got != "ctl_exit,err_sample,io_sample,yield_loop" {
		t.Fatalf("names = %s", got)
	}
	exit, errCase, inp, endless := cases[0], cases[1], cases[2], cases[3]
	if exit.Stop != "done" || exit.ExitCode != 3 || exit.Stdout != "x\n" || exit.Stdin != nil || exit.Screen != nil || exit.Error != nil {
		t.Errorf("ctl_exit = %+v", *exit)
	}
	if errCase.Stop != "error" || errCase.Error == nil || *errCase.Error != (ExpectedError{Number: 9, Line: 4}) {
		t.Errorf("err_sample error = %+v", *errCase)
	}
	if errCase.Stdout != "partial\n" || strings.Contains(errCase.Source, "\r") {
		t.Errorf("err_sample CRLF not normalized: %q %q", errCase.Stdout, errCase.Source)
	}
	if !filepath.IsAbs(errCase.Path) || filepath.Base(errCase.Path) != "err_sample.bas" {
		t.Errorf("err_sample path = %q", errCase.Path)
	}
	if inp.Stop != "input_exhausted" || inp.Keys != "a b " || inp.MaxSteps != 500 {
		t.Errorf("io_sample directives = %+v", *inp)
	}
	if strings.Join(inp.Stdin, "|") != "1|2" || inp.Screen == nil || *inp.Screen != "? 1\n" || inp.Stdout != "? \n" {
		t.Errorf("io_sample files = %+v", *inp)
	}
	if !endless.Endless || endless.Stop != "step_limit" || endless.Stdout != "" {
		t.Errorf("yield_loop = %+v", *endless)
	}
}

func TestLoadRejectsBadCorpus(t *testing.T) {
	tests := []struct {
		name  string
		files []string
		want  string
	}{
		{"bad name", []string{"fmt_X1.bas", "' c\nPrint 1\n", "fmt_X1.out", " 1\n"}, "name must match"},
		{"bad prefix", []string{"foo_bar.bas", "' c\nPrint 1\n", "foo_bar.out", " 1\n"}, "must start with one of"},
		{"missing out", []string{"fmt_aa.bas", "' c\nPrint 1\n"}, "missing fmt_aa.out"},
		{"unknown wasbas directive", []string{"fmt_aa.bas", "' c\n' wasbas: turbo\nPrint 1\n", "fmt_aa.out", " 1\n"}, "unknown directive"},
		{"sema expectation in corpus", []string{"fmt_aa.bas", "' c\n' expect: WB2001 @1:1\nPrint 1\n", "fmt_aa.out", " 1\n"}, "unknown directive"},
		{"malformed expect-error", []string{"err_aa.bas", "' c\n' expect-error: 9 at 3\nPrint 1\n", "err_aa.out", " 1\n"}, "expect-error needs"},
		{"orphan file", []string{"fmt_bb.in", "1\n"}, "no matching .bas"},
		{"endless with out", []string{"yield_aa.bas", "' c\n' wasbas: endless\nDo: Loop\n", "yield_aa.out", "x\n"}, "must not have"},
		{"conflicting directives", []string{"yield_aa.bas", "' c\n' wasbas: endless\n' expect-exit: 1\nDo: Loop\n"}, "conflicting"},
		{"duplicate directive", []string{"ctl_aa.bas", "' c\n' expect-exit: 1\n' expect-exit: 2\nEnd 1\n", "ctl_aa.out", "x\n"}, "duplicate"},
		{"error line beyond source", []string{"err_aa.bas", "' c\n' expect-error: 5 @ 99\nPrint 1\n", "err_aa.out", " 1\n"}, "beyond"},
		{"unexpected file", []string{"notes.txt", "x"}, "unexpected file"},
		{"bad max-steps", []string{"fmt_aa.bas", "' c\n' wasbas: max-steps=0\nPrint 1\n", "fmt_aa.out", " 1\n"}, "max-steps needs"},
		{"bad expect-stop", []string{"io_aa.bas", "' c\n' expect-stop: done\nPrint 1\n", "io_aa.out", " 1\n"}, "expect-stop supports"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := writeCaseFiles(t, tt.files...)
			_, err := Load(dir)
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("Load error = %v, want it to contain %q", err, tt.want)
			}
		})
	}
}

func TestDirectivesOnlyInLeadingBlock(t *testing.T) {
	dir := writeCaseFiles(t,
		"ctl_late.bas", "' ctl_late: a directive after code is a plain comment\nPrint 1\n' wasbas: endless\n' expect-exit: 4\n",
		"ctl_late.out", " 1\n",
	)
	cases, err := Load(dir)
	if err != nil {
		t.Fatal(err)
	}
	if c := cases[0]; c.Endless || c.ExitCode != 0 || c.Stop != "done" {
		t.Fatalf("late directives were applied: %+v", *c)
	}
}

func TestParseIn(t *testing.T) {
	tests := []struct {
		text string
		want []string
	}{
		{"", []string{}},
		{"a\n", []string{"a"}},
		{"a\n\nb\n", []string{"a", "", "b"}},
		{"\n", []string{""}},
		{"x", []string{"x"}},
	}
	for _, tt := range tests {
		got := parseIn(tt.text)
		if got == nil || strings.Join(got, "|") != strings.Join(tt.want, "|") || len(got) != len(tt.want) {
			t.Errorf("parseIn(%q) = %q, want %q", tt.text, got, tt.want)
		}
	}
}

func TestCheckComparesOutcome(t *testing.T) {
	screen := "row\n"
	c := &Case{Name: "fmt_x", Stdout: "a\nb\n", Stop: "done", Screen: &screen}
	ok := Outcome{Stop: "done", Stdout: "a\nb\n", Screen: "row\n"}
	if err := c.Check(ok); err != nil {
		t.Fatalf("matching outcome rejected: %v", err)
	}
	mismatches := []struct {
		mutate func(o *Outcome)
		want   string
	}{
		{func(o *Outcome) { o.Stdout = "a\nc\n" }, "first difference at line 2"},
		{func(o *Outcome) { o.Screen = "other\n" }, "screen differs"},
		{func(o *Outcome) { o.ExitCode = 2 }, "exit code = 2, want 0"},
		{func(o *Outcome) { o.Stop = "error"; o.ErrorNumber = 5; o.ErrorLine = 3 }, "unexpected runtime error 5 @ 3"},
		{func(o *Outcome) { o.Stop = "input_exhausted" }, "stop = \"input_exhausted\", want \"done\""},
	}
	for _, m := range mismatches {
		o := ok
		m.mutate(&o)
		if err := c.Check(o); err == nil || !strings.Contains(err.Error(), m.want) {
			t.Errorf("Check(%+v) = %v, want it to contain %q", o, err, m.want)
		}
	}
	ec := &Case{Name: "err_x", Stdout: "p\n", Stop: "error", Error: &ExpectedError{Number: 9, Line: 4}}
	if err := ec.Check(Outcome{Stop: "error", Stdout: "p\n", ErrorNumber: 9, ErrorLine: 4, ExitCode: 1}); err != nil {
		t.Errorf("error case rejected (exit code must be ignored on errors): %v", err)
	}
	if err := ec.Check(Outcome{Stop: "error", Stdout: "p\n", ErrorNumber: 9, ErrorLine: 5}); err == nil || !strings.Contains(err.Error(), "runtime error 9 @ 5, want 9 @ 4") {
		t.Errorf("wrong error line accepted: %v", err)
	}
	end := &Case{Name: "yield_x", Endless: true, Stop: "step_limit"}
	if err := end.Check(Outcome{Stop: "step_limit", Stdout: "anything"}); err != nil {
		t.Errorf("endless case compared more than the stop: %v", err)
	}
	if err := end.Check(Outcome{Stop: "done"}); err == nil {
		t.Error("endless case accepted stop done")
	}
	noScreen := &Case{Name: "fmt_y", Stdout: "z\n", Stop: "done"}
	if err := noScreen.Check(Outcome{Stop: "done", Stdout: "z\n", Screen: "ignored\n"}); err != nil {
		t.Errorf("screen compared without a .screen file: %v", err)
	}
}

// TestCorpusLint checks the real corpus: names, directives and files (through
// Load) plus the statically checkable corpus rules of Part 0 section 8.1.
func TestCorpusLint(t *testing.T) {
	cases, err := Load(DefaultDir())
	if err != nil {
		t.Fatal(err)
	}
	byName := map[string]*Case{}
	for _, c := range cases {
		byName[c.Name] = c
		lines := strings.Split(strings.TrimSuffix(c.Source, "\n"), "\n")
		if !strings.HasPrefix(lines[0], "'") {
			t.Errorf("%s.bas: line 1 must be a comment saying what the program checks", c.Name)
		}
		if len(lines) > 80 {
			t.Errorf("%s.bas: %d lines; keep conformance programs short (<= 80)", c.Name, len(lines))
		}
		if strings.Contains(c.Source, "\r") {
			t.Errorf("%s.bas: contains a lone CR", c.Name)
		}
		expected := map[string]string{".out": c.Stdout}
		if c.Screen != nil {
			expected[".screen"] = *c.Screen
		}
		for ext, text := range expected {
			if strings.Contains(text, "\r") {
				t.Errorf("%s%s: contains CR (programs never print CR)", c.Name, ext)
			}
			if text != "" && !strings.HasSuffix(text, "\n") {
				t.Errorf("%s%s: must end with a newline", c.Name, ext)
			}
		}
		if c.Endless {
			if !strings.HasPrefix(c.Name, "yield_") {
				t.Errorf("%s: only yield_ cases may be endless", c.Name)
			}
			continue
		}
		if c.Stdout == "" {
			t.Errorf("%s.out: empty; every finite case prints at least one line", c.Name)
		}
		if c.Error != nil {
			code := strings.TrimSpace(lines[c.Error.Line-1])
			if code == "" || strings.HasPrefix(code, "'") {
				t.Errorf("%s.bas: expect-error line %d is blank or a comment", c.Name, c.Error.Line)
			}
		}
	}
	for _, name := range []string{"yield_sleep", "yield_pure"} {
		if c := byName[name]; c == nil || !c.Endless {
			t.Errorf("required endless case %s.bas is missing or not endless", name)
		}
	}
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `go test ./internal/wasbas/conformance/ -count=1`
Expected: FAIL. The build fails with errors such as `undefined: Load`, `undefined: Case`, `undefined: parseIn`, and the last line is `FAIL	aurago/internal/wasbas/conformance [build failed]`.

- [ ] **Step 3: Write the package**

File: `internal/wasbas/conformance/conformance.go`

```go
// Package conformance loads the WasBas conformance corpus (Part 0 section 8.1)
// and compares run outcomes with the expectations of each case.
package conformance

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
)

// Prefixes are the area prefixes; every case name starts with one of them.
var Prefixes = []string{"fmt_", "num_", "str_", "ctl_", "proc_", "arr_", "type_", "io_", "data_", "rnd_", "math_", "err_", "yield_"}

var (
	nameRE      = regexp.MustCompile(`^[a-z][a-z0-9_]{2,47}$`)
	directiveRE = regexp.MustCompile(`^(wasbas|expect(?:-[a-z]+)?)[[:blank:]]*:`)
	errorSpecRE = regexp.MustCompile(`^([0-9]+)[[:blank:]]*@[[:blank:]]*([0-9]+)$`)
)

// ExpectedError is the runtime error a case must stop with.
type ExpectedError struct{ Number, Line int }

// Case is one conformance program with its expectations.
type Case struct {
	Name     string   // base name without .bas
	Path     string   // absolute .bas path
	Source   string   // CRLF → LF
	Stdin    []string // nil if no .in
	Keys     string
	Stdout   string  // expected .out (CRLF → LF); "" if Endless
	Screen   *string // .screen if present
	Error    *ExpectedError
	ExitCode int
	Stop     string // "done" | "error" | "input_exhausted" | "step_limit" (Endless)
	Endless  bool
	MaxSteps int64 // 0 = default
}

// Outcome is what a runner observed for one case.
type Outcome struct {
	Stop        string
	ExitCode    int
	Stdout      string
	Screen      string
	ErrorNumber int // 0 if none
	ErrorLine   int
}

// DefaultDir returns the absolute path of internal/wasbas/testdata/conformance.
// It is derived from this source file (runtime.Caller). If that directory does
// not exist (for example in a -trimpath build), it searches upwards from the
// working directory.
func DefaultDir() string {
	primary := ""
	if _, file, _, ok := runtime.Caller(0); ok {
		primary = filepath.Join(filepath.Dir(file), "..", "testdata", "conformance")
		if isDir(primary) {
			return primary
		}
	}
	if wd, err := os.Getwd(); err == nil {
		for d := wd; ; d = filepath.Dir(d) {
			cand := filepath.Join(d, "internal", "wasbas", "testdata", "conformance")
			if isDir(cand) {
				return cand
			}
			if filepath.Dir(d) == d {
				break
			}
		}
	}
	return primary
}

func isDir(p string) bool {
	st, err := os.Stat(p)
	return err == nil && st.IsDir()
}

// Prefix returns the area prefix of a case name, or "" if it has none.
func Prefix(name string) string {
	for _, p := range Prefixes {
		if strings.HasPrefix(name, p) {
			return p
		}
	}
	return ""
}

// Load reads every *.bas in dir (sorted by name), validates names and
// directives, and requires .out unless the case is endless. It reports all
// problems of the directory together.
func Load(dir string) ([]*Case, error) {
	abs, err := filepath.Abs(dir)
	if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(abs)
	if err != nil {
		return nil, err
	}
	present := map[string]bool{}
	var names, problems []string
	for _, e := range entries {
		n := e.Name()
		if e.IsDir() {
			problems = append(problems, n+": unexpected directory")
			continue
		}
		switch ext := filepath.Ext(n); ext {
		case ".bas":
			names = append(names, strings.TrimSuffix(n, ext))
		case ".out", ".in", ".screen":
		default:
			problems = append(problems, n+": unexpected file (allowed: .bas .out .in .screen)")
			continue
		}
		present[n] = true
	}
	for n := range present {
		if ext := filepath.Ext(n); ext != ".bas" && !present[strings.TrimSuffix(n, ext)+".bas"] {
			problems = append(problems, n+": no matching .bas file")
		}
	}
	sort.Strings(names)
	var cases []*Case
	for _, name := range names {
		c, err := loadCase(abs, name, present)
		if err != nil {
			problems = append(problems, err.Error())
			continue
		}
		cases = append(cases, c)
	}
	if len(problems) > 0 {
		sort.Strings(problems)
		return nil, errors.New("conformance: invalid corpus:\n" + strings.Join(problems, "\n"))
	}
	return cases, nil
}

func loadCase(dir, name string, present map[string]bool) (*Case, error) {
	if !nameRE.MatchString(name) {
		return nil, fmt.Errorf("%s.bas: name must match %s", name, nameRE)
	}
	if Prefix(name) == "" {
		return nil, fmt.Errorf("%s.bas: name must start with one of %s", name, strings.Join(Prefixes, ", "))
	}
	path := filepath.Join(dir, name+".bas")
	src, err := readText(path)
	if err != nil {
		return nil, err
	}
	c := &Case{Name: name, Path: path, Source: src}
	if err := c.parseDirectives(); err != nil {
		return nil, err
	}
	out := name + ".out"
	switch {
	case c.Endless && present[out]:
		return nil, fmt.Errorf("%s.bas: an endless case must not have %s", name, out)
	case !c.Endless && !present[out]:
		return nil, fmt.Errorf("%s.bas: missing %s", name, out)
	case present[out]:
		if c.Stdout, err = readText(filepath.Join(dir, out)); err != nil {
			return nil, err
		}
	}
	if present[name+".in"] {
		text, err := readText(filepath.Join(dir, name+".in"))
		if err != nil {
			return nil, err
		}
		c.Stdin = parseIn(text)
	}
	if present[name+".screen"] {
		if c.Endless {
			return nil, fmt.Errorf("%s.bas: an endless case must not have %s.screen", name, name)
		}
		text, err := readText(filepath.Join(dir, name+".screen"))
		if err != nil {
			return nil, err
		}
		c.Screen = &text
	}
	if c.Error != nil {
		if n := lineCount(src); c.Error.Line > n {
			return nil, fmt.Errorf("%s.bas: expect-error line %d is beyond the end of the source (%d lines)", name, c.Error.Line, n)
		}
	}
	return c, nil
}

// readText reads a text file and normalizes CRLF to LF.
func readText(path string) (string, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	return strings.ReplaceAll(string(b), "\r\n", "\n"), nil
}

// parseIn splits a .in file into lines: an empty file is zero lines,
// otherwise split(trimSuffix(text, "\n"), "\n"). The result is never nil.
func parseIn(text string) []string {
	if text == "" {
		return []string{}
	}
	return strings.Split(strings.TrimSuffix(text, "\n"), "\n")
}

func lineCount(src string) int {
	return len(strings.Split(strings.TrimSuffix(src, "\n"), "\n"))
}

// parseDirectives reads the directives in the leading block of comment and
// blank lines and derives Stop.
func (c *Case) parseDirectives() error {
	seen := map[string]bool{}
	hasExit, stopInput := false, false
	for i, line := range strings.Split(c.Source, "\n") {
		t := strings.TrimLeft(line, " \t")
		if strings.TrimSpace(t) == "" {
			continue
		}
		if !strings.HasPrefix(t, "'") {
			break
		}
		body := strings.TrimLeft(t[1:], " \t")
		m := directiveRE.FindStringSubmatch(body)
		if m == nil {
			continue
		}
		value := strings.TrimLeft(body[len(m[0]):], " \t")
		key := m[1]
		if key == "wasbas" {
			switch {
			case strings.TrimSpace(value) == "endless":
				key = "wasbas: endless"
			case strings.HasPrefix(value, "keys="):
				key = "wasbas: keys"
			case strings.HasPrefix(value, "max-steps="):
				key = "wasbas: max-steps"
			}
		}
		where := fmt.Sprintf("%s.bas:%d", c.Name, i+1)
		if seen[key] {
			return fmt.Errorf("%s: duplicate directive %q", where, key)
		}
		seen[key] = true
		trimmed := strings.TrimSpace(value)
		switch key {
		case "wasbas: endless":
			c.Endless = true
		case "wasbas: keys":
			c.Keys = strings.TrimPrefix(value, "keys=")
		case "wasbas: max-steps":
			raw := strings.TrimSpace(strings.TrimPrefix(value, "max-steps="))
			n, err := strconv.ParseInt(raw, 10, 64)
			if err != nil || n <= 0 {
				return fmt.Errorf("%s: max-steps needs a positive integer, found %q", where, raw)
			}
			c.MaxSteps = n
		case "expect-error":
			sm := errorSpecRE.FindStringSubmatch(trimmed)
			num, ln := 0, 0
			if sm != nil {
				num, _ = strconv.Atoi(sm[1])
				ln, _ = strconv.Atoi(sm[2])
			}
			if sm == nil || num < 1 || ln < 1 {
				return fmt.Errorf("%s: expect-error needs '<number> @ <line>', found %q", where, trimmed)
			}
			c.Error = &ExpectedError{Number: num, Line: ln}
		case "expect-exit":
			n, err := strconv.Atoi(trimmed)
			if err != nil {
				return fmt.Errorf("%s: expect-exit needs an integer, found %q", where, trimmed)
			}
			c.ExitCode = n
			hasExit = true
		case "expect-stop":
			if trimmed != "input_exhausted" {
				return fmt.Errorf("%s: expect-stop supports only input_exhausted, found %q", where, trimmed)
			}
			stopInput = true
		default:
			return fmt.Errorf("%s: unknown directive %q", where, strings.TrimSpace(body))
		}
	}
	switch {
	case c.Endless && (c.Error != nil || hasExit || stopInput):
		return fmt.Errorf("%s.bas: conflicting directives: endless cannot be combined with expect-*", c.Name)
	case c.Error != nil && (hasExit || stopInput):
		return fmt.Errorf("%s.bas: conflicting directives: expect-error cannot be combined with expect-exit or expect-stop", c.Name)
	case hasExit && stopInput:
		return fmt.Errorf("%s.bas: conflicting directives: expect-exit and expect-stop", c.Name)
	}
	switch {
	case c.Endless:
		c.Stop = "step_limit"
	case c.Error != nil:
		c.Stop = "error"
	case stopInput:
		c.Stop = "input_exhausted"
	default:
		c.Stop = "done"
	}
	return nil
}

// Check compares o with the expectations; the error message includes a line
// diff of stdout. Endless cases check only o.Stop == "step_limit". The exit
// code is compared only for runs that end with stop "done".
func (c *Case) Check(o Outcome) error {
	if c.Endless {
		if o.Stop != "step_limit" {
			return fmt.Errorf("%s: stop = %q, want %q", c.Name, o.Stop, "step_limit")
		}
		return nil
	}
	var probs []string
	if o.Stop != c.Stop {
		probs = append(probs, fmt.Sprintf("stop = %q, want %q", o.Stop, c.Stop))
	}
	if c.Stop == "done" && o.Stop == "done" && o.ExitCode != c.ExitCode {
		probs = append(probs, fmt.Sprintf("exit code = %d, want %d", o.ExitCode, c.ExitCode))
	}
	if c.Error != nil {
		if o.ErrorNumber != c.Error.Number || o.ErrorLine != c.Error.Line {
			probs = append(probs, fmt.Sprintf("runtime error %d @ %d, want %d @ %d", o.ErrorNumber, o.ErrorLine, c.Error.Number, c.Error.Line))
		}
	} else if o.ErrorNumber != 0 {
		probs = append(probs, fmt.Sprintf("unexpected runtime error %d @ %d", o.ErrorNumber, o.ErrorLine))
	}
	if o.Stdout != c.Stdout {
		probs = append(probs, "stdout differs:\n"+lineDiff(c.Stdout, o.Stdout))
	}
	if c.Screen != nil && o.Screen != *c.Screen {
		probs = append(probs, "screen differs:\n"+lineDiff(*c.Screen, o.Screen))
	}
	if len(probs) == 0 {
		return nil
	}
	return fmt.Errorf("%s: %s", c.Name, strings.Join(probs, "\n"))
}

// lineDiff shows the first differing line with two lines of context before it
// and up to four lines of each side from there; lines are quoted so trailing
// spaces are visible.
func lineDiff(want, got string) string {
	w := strings.Split(want, "\n")
	g := strings.Split(got, "\n")
	k := 0
	for k < len(w) && k < len(g) && w[k] == g[k] {
		k++
	}
	var b strings.Builder
	fmt.Fprintf(&b, "first difference at line %d (want %d lines, got %d lines)\n", k+1, len(w), len(g))
	for i := max(0, k-2); i < k; i++ {
		fmt.Fprintf(&b, "  %4d %q\n", i+1, w[i])
	}
	for i := k; i < k+4 && i < len(w); i++ {
		fmt.Fprintf(&b, "- %4d %q\n", i+1, w[i])
	}
	for i := k; i < k+4 && i < len(g); i++ {
		fmt.Fprintf(&b, "+ %4d %q\n", i+1, g[i])
	}
	return strings.TrimSuffix(b.String(), "\n")
}
```

- [ ] **Step 4: Seed the corpus with the two required endless cases (Part 0 §8.1)**

File: `internal/wasbas/testdata/conformance/yield_sleep.bas`

```bas
' yield_sleep: an endless loop that prints and sleeps keeps yielding (Part 0 section 2, exit criterion 4)
' wasbas: endless
Dim i As Integer
Do: Print i: i += 1: Sleep 1: Loop
```

File: `internal/wasbas/testdata/conformance/yield_pure.bas`

```bas
' yield_pure: an endless pure loop yields through fuel slices (Part 0 section 2, exit criterion 4)
' wasbas: endless
Dim n As Long
Do: n += 1: Loop
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `go test ./internal/wasbas/conformance/ -count=1 -v`
Expected: these lines, followed by `ok  	aurago/internal/wasbas/conformance`:
```
--- PASS: TestLoadReadsCasesAndDirectives
--- PASS: TestLoadRejectsBadCorpus
--- PASS: TestDirectivesOnlyInLeadingBlock
--- PASS: TestParseIn
--- PASS: TestCheckComparesOutcome
--- PASS: TestCorpusLint
```
That is 6 top-level PASS lines. `TestLoadRejectsBadCorpus` also prints 14 subtest PASS lines.

- [ ] **Step 6: Format and vet**

Run: `gofmt -l internal/wasbas/conformance`
Expected: no output.
Run: `go vet ./internal/wasbas/conformance/`
Expected: no output, exit code 0.

- [ ] **Step 7: Commit**

Run from the repo root: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` (re-run it while it reports `partial: true` or `truncated: true`). The only changed Go symbols may be in `internal/wasbas/conformance`.
Then run:
```
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): conformance case loader, checker and corpus lint" -- internal/wasbas/conformance/conformance.go internal/wasbas/conformance/conformance_test.go internal/wasbas/testdata/conformance/yield_sleep.bas internal/wasbas/testdata/conformance/yield_pure.bas
```
Expected: one commit listing the 4 files.

---

### Task E2: `fmt_` cases (21 programs)

The cases cover PRINT formatting (§6.4), zones, `Str`, `&`, number text (§6.6) and two screen renderings (§6.5).

**Files:** Create the files listed in Step 1, all under `internal/wasbas/testdata/conformance/`.

- [ ] **Step 1: Write the case files**

File: `internal/wasbas/testdata/conformance/fmt_print_int.bas`

```bas
' fmt_print_int: PRINT writes a space before non-negative integers and nothing after them
Print 0
Print 7
Print -7
Print 2147483647
Print -2147483647 - 1
Print 1; 2; 3
Print -1; -2; -3
```

File: `internal/wasbas/testdata/conformance/fmt_print_int.out`

```text
 0
 7
-7
 2147483647
-2147483648
 1 2 3
-1-2-3
```

File: `internal/wasbas/testdata/conformance/fmt_print_long.bas`

```bas
' fmt_print_long: Long values print like Integers with all their digits
Dim a As Long = 2147483648
Dim b As Long = -9000000000
Print a
Print b
Print a * 2
Print 9223372036854775807
```

File: `internal/wasbas/testdata/conformance/fmt_print_long.out`

```text
 2147483648
-9000000000
 4294967296
 9223372036854775807
```

File: `internal/wasbas/testdata/conformance/fmt_print_string.bas`

```bas
' fmt_print_string: strings print as is, with no spaces added around them
Print "Hello"
Print "a"; "b"; "c"
Print "x"; 1; "y"
Print "say ""hi"""
Print ""
Print "end"
```

The fifth line of this `.out` is empty.

File: `internal/wasbas/testdata/conformance/fmt_print_string.out`

```text
Hello
abc
x 1y
say "hi"

end
```

File: `internal/wasbas/testdata/conformance/fmt_print_bool.bas`

```bas
' fmt_print_bool: Booleans print as True and False without a leading space
Dim t As Boolean = True
Dim f As Boolean
Print t
Print f
Print t; f
Print 3 > 2; 3 < 2
Print "t=" & t
Print Str(f)
```

File: `internal/wasbas/testdata/conformance/fmt_print_bool.out`

```text
True
False
TrueFalse
TrueFalse
t=True
False
```

File: `internal/wasbas/testdata/conformance/fmt_print_semicolon.bas`

```bas
' fmt_print_semicolon: a trailing semicolon keeps the cursor on the same line
Print "a";
Print "b";
Print 1;
Print
Print "c"; : Print "d"
Dim i As Integer
For i = 1 To 3
    Print i;
Next i
Print
```

File: `internal/wasbas/testdata/conformance/fmt_print_semicolon.out`

```text
ab 1
cd
 1 2 3
```

File: `internal/wasbas/testdata/conformance/fmt_print_comma.bas`

```bas
' fmt_print_comma: a comma moves to the next 14-column print zone (columns 15, 29, ...)
Print "a", "b"
Print 1, 2
Print "abcdefghijklm", "x"
Print "abcdefghijklmn", "y"
Print , "z"
```

Space counts in the `.out` (no line has trailing spaces):
- line 1: `a`, 13 spaces, `b`;
- line 2: space, `1`, 13 spaces, `2`;
- line 3: one space before `x`;
- line 4: 14 spaces before `y`;
- line 5: 14 spaces, then `z`.

File: `internal/wasbas/testdata/conformance/fmt_print_comma.out`

```text
a             b
 1             2
abcdefghijklm x
abcdefghijklmn              y
              z
```

File: `internal/wasbas/testdata/conformance/fmt_print_comma_trailing.bas`

```bas
' fmt_print_comma_trailing: a trailing comma pads to the next zone without a newline; an empty item pads again
Print "ab",
Print "cd"
Print "x",,"y"
```

Space counts in the `.out`:
- line 1: `ab`, 12 spaces, `cd`;
- line 2: `x`, 27 spaces, `y`.

File: `internal/wasbas/testdata/conformance/fmt_print_comma_trailing.out`

```text
ab            cd
x                           y
```

File: `internal/wasbas/testdata/conformance/fmt_print_zone_wrap.bas`

```bas
' fmt_print_zone_wrap: a comma after the zone at column 71 starts a new line (85 > 80)
Print 1, 2, 3, 4, 5, 6, 7
Print "done"
```

Space counts in the `.out`, line 1: a space, then `1`, then 13 spaces before each of `2` `3` `4` `5` `6`. Each digit sits at columns 2, 16, 30, 44, 58 and 72, and the line has no trailing space.

File: `internal/wasbas/testdata/conformance/fmt_print_zone_wrap.out`

```text
 1             2             3             4             5             6
 7
done
```

File: `internal/wasbas/testdata/conformance/fmt_question_alias.bas`

```bas
' fmt_question_alias: ? is an alias of PRINT
? "hello"
? 1 + 1
? "a"; "b",
? "c"
```

Space counts in the `.out`, line 3: `ab`, 12 spaces, `c`.

File: `internal/wasbas/testdata/conformance/fmt_question_alias.out`

```text
hello
 2
ab            c
```

File: `internal/wasbas/testdata/conformance/fmt_str_no_space.bas`

```bas
' fmt_str_no_space: Str and Str$ give no leading space, unlike PRINT
Print Str(42)
Print Str(-42)
Print "[" & Str(7) & "]"
Print "[" & Str(2.5) & "]"
Print "[" & Str(-0.5) & "]"
Print Len(Str(123))
Print Str$(9)
```

File: `internal/wasbas/testdata/conformance/fmt_str_no_space.out`

```text
42
-42
[7]
[2.5]
[-0.5]
 3
9
```

File: `internal/wasbas/testdata/conformance/fmt_concat_amp.bas`

```bas
' fmt_concat_amp: & converts numbers and Booleans with the Str rules
Dim n As Integer = 5
Dim d As Double = 0.25
Dim l As Long = 3000000000
Print "n=" & n
Print "d=" & d
Print "l=" & l
Print "neg=" & -n
Print "b=" & (n > 3)
Print n & d
```

File: `internal/wasbas/testdata/conformance/fmt_concat_amp.out`

```text
n=5
d=0.25
l=3000000000
neg=-5
b=True
50.25
```

File: `internal/wasbas/testdata/conformance/fmt_double_fixed.bas`

```bas
' fmt_double_fixed: Doubles print in fixed form with shortest round-trip digits
Print 2.5
Print 0.1
Print 100.0
Print 1234.5
Print 0.001
Print 7 / 2
Print 1 / 3
Print 2 / 3
Print 0.1 + 0.2
Print -0.75
```

File: `internal/wasbas/testdata/conformance/fmt_double_fixed.out`

```text
 2.5
 0.1
 100
 1234.5
 0.001
 3.5
 0.3333333333333333
 0.6666666666666666
 0.30000000000000004
-0.75
```

File: `internal/wasbas/testdata/conformance/fmt_double_large.bas`

```bas
' fmt_double_large: fixed form up to decimal exponent 15, E-notation from 16 on
Print 1e15
Print 1e16
Print 1.5e15
Print 1.5e16
Print 123456789012345.0
Print 2.0 ^ 53
Print 1e100
Print -2.5e20
```

File: `internal/wasbas/testdata/conformance/fmt_double_large.out`

```text
 1000000000000000
 1E+16
 1500000000000000
 1.5E+16
 123456789012345
 9007199254740992
 1E+100
-2.5E+20
```

File: `internal/wasbas/testdata/conformance/fmt_double_small.bas`

```bas
' fmt_double_small: fixed form down to decimal exponent -5, E-notation below
Print 0.00001
Print 0.000015
Print 0.000001
Print 0.0000015
Print 1.25e-7
Print 2.0 ^ (-10)
Print 2.0 ^ (-20)
Print -0.00003
```

File: `internal/wasbas/testdata/conformance/fmt_double_small.out`

```text
 0.00001
 0.000015
 1E-6
 1.5E-6
 1.25E-7
 0.0009765625
 9.5367431640625E-7
-0.00003
```

File: `internal/wasbas/testdata/conformance/fmt_double_special.bas`

```bas
' fmt_double_special: IEEE division by zero gives Inf and NaN, overflow gives Inf, minus zero prints as 0
Dim z As Double = 0
Dim one As Double = 1
Dim big As Double = 1e308
Print one / z
Print -one / z
Print z / z
Print -z
Print "[" & Str(one / z) & "]"
Print big * 10
```

File: `internal/wasbas/testdata/conformance/fmt_double_special.out`

```text
 Inf
-Inf
 NaN
 0
[Inf]
 Inf
```

File: `internal/wasbas/testdata/conformance/fmt_single.bas`

```bas
' fmt_single: Singles print the fewest digits that round-trip in single precision
Dim a As Single = 0.1
Dim b As Single = 0.2
Dim one As Single = 1
Dim three As Single = 3
Print a
Print a + b
Print one / three
Print a * 3
Print 0.1 + 0.2
```

File: `internal/wasbas/testdata/conformance/fmt_single.out`

```text
 0.1
 0.3
 0.33333334
 0.3
 0.30000000000000004
```

File: `internal/wasbas/testdata/conformance/fmt_single_large.bas`

```bas
' fmt_single_large: Singles use fixed form for exponents -5..7 and E-notation outside
Dim s As Single = 16777216
Dim t As Single = 10000000
Dim u As Single = 0.00001
Dim v As Single = 0.000001
Print s
Print s + 1
Print t
Print t * 10
Print u
Print v
```

File: `internal/wasbas/testdata/conformance/fmt_single_large.out`

```text
 16777216
 16777216
 10000000
 1E+8
 0.00001
 1E-6
```

File: `internal/wasbas/testdata/conformance/fmt_constants.bas`

```bas
' fmt_constants: the builtin string constants LF, QUOTE, CRLF and TAB
Print "a" & LF & "b"
Print QUOTE & "q" & QUOTE
Print Len(CRLF); Asc(CRLF); Asc(Right(CRLF, 1))
Print Len(TAB); Asc(TAB)
```

File: `internal/wasbas/testdata/conformance/fmt_constants.out`

```text
a
b
"q"
 2 13 10
 1 9
```

File: `internal/wasbas/testdata/conformance/fmt_print_mixed.bas`

```bas
' fmt_print_mixed: numbers, strings and separators mixed in one PRINT
Dim x As Integer = -3
Dim y As Double = 1.5
Print "x="; x; " y="; y
Print x; y; "!"
Print "sum", x + y
```

Space counts in the `.out`, line 3: `sum`, 11 spaces, `-1.5`.

File: `internal/wasbas/testdata/conformance/fmt_print_mixed.out`

```text
x=-3 y= 1.5
-3 1.5!
sum           -1.5
```

File: `internal/wasbas/testdata/conformance/fmt_screen_basic.bas`

```bas
' fmt_screen_basic: the final screen holds the printed rows with trailing spaces removed
Print "one", "two"
Print "  indented"
Print 42;
Print "!"
```

Space counts, the same in `.out` and `.screen`:
- line 1: `one`, 11 spaces, `two`;
- line 2: starts with 2 spaces.

File: `internal/wasbas/testdata/conformance/fmt_screen_basic.out`

```text
one           two
  indented
 42!
```

File: `internal/wasbas/testdata/conformance/fmt_screen_basic.screen`

```text
one           two
  indented
 42!
```

File: `internal/wasbas/testdata/conformance/fmt_screen_wrap.bas`

```bas
' fmt_screen_wrap: text longer than 80 columns wraps on the screen but not in the stdout stream
Print String(85, "x")
Print "next"
```

Character counts:
- `.out` line 1 is 85 `x`.
- `.screen` line 1 is 80 `x`, and line 2 is 5 `x`.

File: `internal/wasbas/testdata/conformance/fmt_screen_wrap.out`

```text
xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
next
```

File: `internal/wasbas/testdata/conformance/fmt_screen_wrap.screen`

```text
xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
xxxxx
next
```

- [ ] **Step 2: Run the corpus lint**

Run: `go test ./internal/wasbas/conformance/ -run '(?i)corpus' -count=1 -v`
Expected: `--- PASS: TestCorpusLint`, then `ok  	aurago/internal/wasbas/conformance`.
Before committing, verify by hand:
- each `.out` line with a space count in a note has exactly that many spaces;
- `fmt_screen_wrap.out` line 1 has 85 characters, and `.screen` line 1 has 80.

For example, use Git Bash `awk '{ print length }' FILE`.

- [ ] **Step 3: Commit**

Run from the repo root: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` (re-run while `partial: true` or `truncated: true`). This task changes no Go symbols.
Then run:
```
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): conformance corpus fmt_ cases" -- internal/wasbas/testdata/conformance/fmt_print_int.bas internal/wasbas/testdata/conformance/fmt_print_int.out internal/wasbas/testdata/conformance/fmt_print_long.bas internal/wasbas/testdata/conformance/fmt_print_long.out internal/wasbas/testdata/conformance/fmt_print_string.bas internal/wasbas/testdata/conformance/fmt_print_string.out internal/wasbas/testdata/conformance/fmt_print_bool.bas internal/wasbas/testdata/conformance/fmt_print_bool.out internal/wasbas/testdata/conformance/fmt_print_semicolon.bas internal/wasbas/testdata/conformance/fmt_print_semicolon.out internal/wasbas/testdata/conformance/fmt_print_comma.bas internal/wasbas/testdata/conformance/fmt_print_comma.out internal/wasbas/testdata/conformance/fmt_print_comma_trailing.bas internal/wasbas/testdata/conformance/fmt_print_comma_trailing.out internal/wasbas/testdata/conformance/fmt_print_zone_wrap.bas internal/wasbas/testdata/conformance/fmt_print_zone_wrap.out internal/wasbas/testdata/conformance/fmt_question_alias.bas internal/wasbas/testdata/conformance/fmt_question_alias.out internal/wasbas/testdata/conformance/fmt_str_no_space.bas internal/wasbas/testdata/conformance/fmt_str_no_space.out internal/wasbas/testdata/conformance/fmt_concat_amp.bas internal/wasbas/testdata/conformance/fmt_concat_amp.out internal/wasbas/testdata/conformance/fmt_double_fixed.bas internal/wasbas/testdata/conformance/fmt_double_fixed.out internal/wasbas/testdata/conformance/fmt_double_large.bas internal/wasbas/testdata/conformance/fmt_double_large.out internal/wasbas/testdata/conformance/fmt_double_small.bas internal/wasbas/testdata/conformance/fmt_double_small.out internal/wasbas/testdata/conformance/fmt_double_special.bas internal/wasbas/testdata/conformance/fmt_double_special.out internal/wasbas/testdata/conformance/fmt_single.bas internal/wasbas/testdata/conformance/fmt_single.out internal/wasbas/testdata/conformance/fmt_single_large.bas internal/wasbas/testdata/conformance/fmt_single_large.out internal/wasbas/testdata/conformance/fmt_constants.bas internal/wasbas/testdata/conformance/fmt_constants.out internal/wasbas/testdata/conformance/fmt_print_mixed.bas internal/wasbas/testdata/conformance/fmt_print_mixed.out internal/wasbas/testdata/conformance/fmt_screen_basic.bas internal/wasbas/testdata/conformance/fmt_screen_basic.out internal/wasbas/testdata/conformance/fmt_screen_basic.screen internal/wasbas/testdata/conformance/fmt_screen_wrap.bas internal/wasbas/testdata/conformance/fmt_screen_wrap.out internal/wasbas/testdata/conformance/fmt_screen_wrap.screen
```
Expected: one commit listing the 44 files.

### Task E3: `num_` cases (26 programs)

The cases cover integer wrap, promotion (P0-16), `/`, `\`, `Mod` and rounding, `^` (P0-5), bitwise and Boolean logic, literals (P0-14, P0-11), inference, conversions, `Int/Fix/Abs/Sgn`, `Option Explicit Off`, `Option Checked`, `Const`, compound assignment, multi-variable `Dim`, `Dim Shared` and `Let`.

**Files:** Create the files listed in Step 1, all under `internal/wasbas/testdata/conformance/`.

- [ ] **Step 1: Write the case files**

File: `internal/wasbas/testdata/conformance/num_int_wrap.bas`

```bas
' num_int_wrap: Integer arithmetic wraps in two's complement by default
Dim a As Integer = 2147483647
Dim b As Integer = -2147483647 - 1
Dim m As Integer = 65536
Print a + 1
Print b - 1
Print m * m
Print -b
Print a * 2
```

File: `internal/wasbas/testdata/conformance/num_int_wrap.out`

```text
-2147483648
 2147483647
 0
-2147483648
-2
```

File: `internal/wasbas/testdata/conformance/num_long_wrap.bas`

```bas
' num_long_wrap: Long arithmetic is 64-bit and wraps at its limits
Dim a As Long = 9223372036854775807
Dim i As Integer = 2147483647
Dim big As Long = 3000000000
Print a + 1
Print i + 1
Print CLng(i) + 1
Print big * 3
```

File: `internal/wasbas/testdata/conformance/num_long_wrap.out`

```text
-9223372036854775808
-2147483648
 2147483648
 9000000000
```

File: `internal/wasbas/testdata/conformance/num_promotion.bas`

```bas
' num_promotion: mixed operands promote to the wider type (Integer < Long < Single < Double)
Dim i As Integer = 2147483647
Dim l As Long = 1
Dim d As Double = 0.5
Dim s As Single = 0.5
Print i + l
Print i + d
Print s + d
Print l + s
```

File: `internal/wasbas/testdata/conformance/num_promotion.out`

```text
 2147483648
 2147483647.5
 1
 1.5
```

File: `internal/wasbas/testdata/conformance/num_div_float.bas`

```bas
' num_div_float: / gives a Double, or a Single only when both operands are Single
Dim a As Integer = 7
Dim b As Integer = 2
Dim x As Single = 1
Dim y As Single = 3
Print a / b
Print 1 / 4
Print x / y
Print x / 3
Print 10 / 4 * 2
```

File: `internal/wasbas/testdata/conformance/num_div_float.out`

```text
 3.5
 0.25
 0.33333334
 0.3333333333333333
 5
```

File: `internal/wasbas/testdata/conformance/num_intdiv.bas`

```bas
' num_intdiv: \ divides integers and truncates toward zero
Dim a As Long = 10000000000
Print 7 \ 2
Print -7 \ 2
Print 7 \ -2
Print -7 \ -2
Print 100 \ 7
Print a \ 3
```

File: `internal/wasbas/testdata/conformance/num_intdiv.out`

```text
 3
-3
-3
 3
 14
 3333333333
```

File: `internal/wasbas/testdata/conformance/num_mod.bas`

```bas
' num_mod: Mod takes the sign of the dividend
Dim a As Long = 10000000001
Print 7 Mod 3
Print -7 Mod 3
Print 7 Mod -3
Print -7 Mod -3
Print 6 Mod 3
Print a Mod 10
```

File: `internal/wasbas/testdata/conformance/num_mod.out`

```text
 1
-1
 1
-1
 0
 1
```

File: `internal/wasbas/testdata/conformance/num_intdiv_float.bas`

```bas
' num_intdiv_float: \ and Mod round float operands half to even before dividing
Print 7.5 \ 2
Print 6.5 \ 2
Print 2.5 Mod 2
Print 3.5 Mod 2
Print -2.5 \ 1
Print 9.4 \ 2.6
```

File: `internal/wasbas/testdata/conformance/num_intdiv_float.out`

```text
 4
 3
 0
 0
-2
 3
```

File: `internal/wasbas/testdata/conformance/num_pow.bas`

```bas
' num_pow: ^ yields a Double; integer exponents are exact; ^ binds tighter than unary minus
Print 2 ^ 10
Print 2 ^ 0
Print 3 ^ 3
Print (-2) ^ 3
Print -2 ^ 2
Print 2 ^ (-2)
Print 1.5 ^ 2
Print 10 ^ 15
```

File: `internal/wasbas/testdata/conformance/num_pow.out`

```text
 1024
 1
 27
-8
-4
 0.25
 2.25
 1000000000000000
```

File: `internal/wasbas/testdata/conformance/num_bitwise.bas`

```bas
' num_bitwise: And Or Xor Not Eqv Imp are bitwise on integers
Dim a As Integer = 12
Dim b As Integer = 10
Print a And b
Print a Or b
Print a Xor b
Print Not a
Print a Eqv b
Print a Imp b
Print &HFF And 15
```

File: `internal/wasbas/testdata/conformance/num_bitwise.out`

```text
 8
 14
 6
-13
-7
-5
 15
```

File: `internal/wasbas/testdata/conformance/num_bool_logic.bas`

```bas
' num_bool_logic: logic on Booleans gives Booleans; mixing with integers uses -1 and 0
Dim t As Boolean = True
Dim f As Boolean = False
Print t And f
Print t Or f
Print t Xor t
Print Not f
Print t And 6
Print CInt(t)
Print f Or 0
```

File: `internal/wasbas/testdata/conformance/num_bool_logic.out`

```text
False
True
False
True
 6
-1
 0
```

File: `internal/wasbas/testdata/conformance/num_compare.bas`

```bas
' num_compare: comparisons give Booleans across numeric types
Dim i As Integer = 3
Dim d As Double = 3.0
Dim l As Long = 4
Print i = d
Print i <> d
Print i < l
Print l <= i
Print d >= 3
Print 0.1 + 0.2 = 0.3
Print 2.5 > 2
```

File: `internal/wasbas/testdata/conformance/num_compare.out`

```text
True
False
True
False
True
False
True
```

File: `internal/wasbas/testdata/conformance/num_hex_literals.bas`

```bas
' num_hex_literals: &H, &O and &B literals take the unsigned value of their digits; _ separates digits
Print &HFF
Print &H7FFFFFFF
Print &HFFFFFFFF
Print &O17
Print &B1010
Print 1_000_000
Print &HFFFFFFFF + 1
```

File: `internal/wasbas/testdata/conformance/num_hex_literals.out`

```text
 255
 2147483647
 4294967295
 15
 10
 1000000
 4294967296
```

File: `internal/wasbas/testdata/conformance/num_literal_suffix.bas`

```bas
' num_literal_suffix: the literal suffixes % & ! # choose the literal type
Dim s = 1! / 3!
Dim d = 1# / 3#
Dim l = 5&
Print s
Print d
Print l * 1000000000
Print 7% \ 2%
```

File: `internal/wasbas/testdata/conformance/num_literal_suffix.out`

```text
 0.33333334
 0.3333333333333333
 5000000000
 3
```

File: `internal/wasbas/testdata/conformance/num_infer.bas`

```bas
' num_infer: Dim with an initializer infers the type of the value
Dim i = 5
Dim l = 3000000000
Dim d = 2.5
Dim s = "text"
Dim b = True
Print i \ 2
Print l + l
Print d * 2
Print s & "!"
Print b
i = i * 1000000000
Print i
```

File: `internal/wasbas/testdata/conformance/num_infer.out`

```text
 2
 6000000000
 5
text!
True
 705032704
```

File: `internal/wasbas/testdata/conformance/num_conv_cint.bas`

```bas
' num_conv_cint: CInt and CLng round half to even; CInt(True) is -1
Print CInt(2.5)
Print CInt(3.5)
Print CInt(-2.5)
Print CInt(-3.5)
Print CInt(2.4999)
Print CLng(1e10 + 0.5)
Print CLng(-7.5)
Print CInt(True)
```

File: `internal/wasbas/testdata/conformance/num_conv_cint.out`

```text
 2
 4
-2
-4
 2
 10000000000
-8
-1
```

File: `internal/wasbas/testdata/conformance/num_conv_csng_cdbl.bas`

```bas
' num_conv_csng_cdbl: CSng and CDbl convert; Booleans become -1 and 0
Print CSng(0.1)
Print CDbl(CSng(0.5))
Print CDbl(7) / 2
Print CSng(16777217)
Print CDbl(True)
Print CSng(False)
Print CDbl(CSng(0.1)) = 0.1
```

File: `internal/wasbas/testdata/conformance/num_conv_csng_cdbl.out`

```text
 0.1
 0.5
 3.5
 16777216
-1
 0
False
```

File: `internal/wasbas/testdata/conformance/num_int_fix.bas`

```bas
' num_int_fix: Int floors and Fix truncates; both keep the operand type
Dim s As Single = -1.5
Print Int(2.7)
Print Int(-2.7)
Print Fix(2.7)
Print Fix(-2.7)
Print Int(-0.5)
Print Int(7)
Print Fix(-3)
Print Int(s); Fix(s)
```

File: `internal/wasbas/testdata/conformance/num_int_fix.out`

```text
 2
-3
 2
-2
-1
 7
-3
-2-1
```

File: `internal/wasbas/testdata/conformance/num_abs_sgn.bas`

```bas
' num_abs_sgn: Abs keeps the type (the Integer minimum wraps); Sgn gives -1, 0 or 1
Dim m As Integer = -2147483647 - 1
Dim l As Long = -5000000000
Print Abs(-5)
Print Abs(-2.5)
Print Abs(m)
Print Sgn(-7)
Print Sgn(0)
Print Sgn(0.25)
Print Abs(l); Sgn(l)
```

File: `internal/wasbas/testdata/conformance/num_abs_sgn.out`

```text
 5
 2.5
-2147483648
-1
 0
 1
 5000000000-1
```

File: `internal/wasbas/testdata/conformance/num_explicit_off.bas`

```bas
' num_explicit_off: with Option Explicit Off an undeclared name is a Double variable
Option Explicit Off
x = 7 / 2
y = 5
z = x + y
Print x
Print y
Print z
w = 1
w = w / 4
Print w
```

File: `internal/wasbas/testdata/conformance/num_explicit_off.out`

```text
 3.5
 5
 8.5
 0.25
```

File: `internal/wasbas/testdata/conformance/num_checked_ok.bas`

```bas
' num_checked_ok: Option Checked On does not change results that fit
Option Checked On
Dim a As Integer = 2147483646
Dim l As Long = 9223372036854775806
a += 1
l += 1
Print a
Print l
Print -a
```

File: `internal/wasbas/testdata/conformance/num_checked_ok.out`

```text
 2147483647
 9223372036854775807
-2147483647
```

File: `internal/wasbas/testdata/conformance/num_checked_off.bas`

```bas
' num_checked_off: Option Checked Off keeps the default wrapping
Option Checked Off
Dim a As Integer = 2147483647
a += 1
Print a
Print a - 1
```

File: `internal/wasbas/testdata/conformance/num_checked_off.out`

```text
-2147483648
 2147483647
```

File: `internal/wasbas/testdata/conformance/num_single_vs_double.bas`

```bas
' num_single_vs_double: the same sums in Single and in Double precision
Dim s As Single
Dim d As Double
Dim h As Single = 0.5
Dim i As Integer
For i = 1 To 10
    s += h
    d += 0.5
Next
Print s; d
Dim a As Single = 0.1
Dim b As Single = 0.2
Print a + b; 0.1 + 0.2
```

File: `internal/wasbas/testdata/conformance/num_single_vs_double.out`

```text
 5 5
 0.3 0.30000000000000004
```

File: `internal/wasbas/testdata/conformance/num_const.bas`

```bas
' num_const: Const declares named constants, with or without a type, from folded expressions
Const Max = 100
Const Half As Double = 0.5
Const Greeting = "hi"
Const Twice = Max * 2
Print Max
Print Half
Print Greeting & "!"
Print Twice + 1
Print Max \ 3
```

File: `internal/wasbas/testdata/conformance/num_const.out`

```text
 100
 0.5
hi!
 201
 33
```

File: `internal/wasbas/testdata/conformance/num_compound_assign.bas`

```bas
' num_compound_assign: += -= *= \= /= ^= &= update a variable in place
Dim i As Integer = 10
Dim d As Double = 3
Dim s As String = "a"
i += 5
Print i
i -= 3
Print i
i *= 4
Print i
i \= 5
Print i
d /= 4
Print d
d ^= 2
Print d
s &= "bc"
s &= 1
Print s
```

File: `internal/wasbas/testdata/conformance/num_compound_assign.out`

```text
 15
 12
 48
 9
 0.75
 0.5625
abc1
```

File: `internal/wasbas/testdata/conformance/num_dim_multi.bas`

```bas
' num_dim_multi: Dim a, b As Integer types both names; several declarations per Dim; Dim Shared at top level
Dim a, b As Integer
Dim c As Double, t As String
a = 7
b = 2
c = 7
t = "r"
Print a \ b; c / b; t
Dim Shared g As Long = 1
Print g + a
```

File: `internal/wasbas/testdata/conformance/num_dim_multi.out`

```text
 3 3.5r
 8
```

File: `internal/wasbas/testdata/conformance/num_let.bas`

```bas
' num_let: the optional Let keyword assigns like a plain =
Dim x As Integer
Let x = 5
Let x = x * 3
Print x
```

File: `internal/wasbas/testdata/conformance/num_let.out`

```text
 15
```

- [ ] **Step 2: Run the corpus lint**

Run: `go test ./internal/wasbas/conformance/ -run '(?i)corpus' -count=1 -v`
Expected: `--- PASS: TestCorpusLint`, then `ok  	aurago/internal/wasbas/conformance`.

- [ ] **Step 3: Commit**

Run from the repo root: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` (re-run while `partial: true` or `truncated: true`). This task changes no Go symbols.
Then run:
```
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): conformance corpus num_ cases" -- internal/wasbas/testdata/conformance/num_int_wrap.bas internal/wasbas/testdata/conformance/num_int_wrap.out internal/wasbas/testdata/conformance/num_long_wrap.bas internal/wasbas/testdata/conformance/num_long_wrap.out internal/wasbas/testdata/conformance/num_promotion.bas internal/wasbas/testdata/conformance/num_promotion.out internal/wasbas/testdata/conformance/num_div_float.bas internal/wasbas/testdata/conformance/num_div_float.out internal/wasbas/testdata/conformance/num_intdiv.bas internal/wasbas/testdata/conformance/num_intdiv.out internal/wasbas/testdata/conformance/num_mod.bas internal/wasbas/testdata/conformance/num_mod.out internal/wasbas/testdata/conformance/num_intdiv_float.bas internal/wasbas/testdata/conformance/num_intdiv_float.out internal/wasbas/testdata/conformance/num_pow.bas internal/wasbas/testdata/conformance/num_pow.out internal/wasbas/testdata/conformance/num_bitwise.bas internal/wasbas/testdata/conformance/num_bitwise.out internal/wasbas/testdata/conformance/num_bool_logic.bas internal/wasbas/testdata/conformance/num_bool_logic.out internal/wasbas/testdata/conformance/num_compare.bas internal/wasbas/testdata/conformance/num_compare.out internal/wasbas/testdata/conformance/num_hex_literals.bas internal/wasbas/testdata/conformance/num_hex_literals.out internal/wasbas/testdata/conformance/num_literal_suffix.bas internal/wasbas/testdata/conformance/num_literal_suffix.out internal/wasbas/testdata/conformance/num_infer.bas internal/wasbas/testdata/conformance/num_infer.out internal/wasbas/testdata/conformance/num_conv_cint.bas internal/wasbas/testdata/conformance/num_conv_cint.out internal/wasbas/testdata/conformance/num_conv_csng_cdbl.bas internal/wasbas/testdata/conformance/num_conv_csng_cdbl.out internal/wasbas/testdata/conformance/num_int_fix.bas internal/wasbas/testdata/conformance/num_int_fix.out internal/wasbas/testdata/conformance/num_abs_sgn.bas internal/wasbas/testdata/conformance/num_abs_sgn.out internal/wasbas/testdata/conformance/num_explicit_off.bas internal/wasbas/testdata/conformance/num_explicit_off.out internal/wasbas/testdata/conformance/num_checked_ok.bas internal/wasbas/testdata/conformance/num_checked_ok.out internal/wasbas/testdata/conformance/num_checked_off.bas internal/wasbas/testdata/conformance/num_checked_off.out internal/wasbas/testdata/conformance/num_single_vs_double.bas internal/wasbas/testdata/conformance/num_single_vs_double.out internal/wasbas/testdata/conformance/num_const.bas internal/wasbas/testdata/conformance/num_const.out internal/wasbas/testdata/conformance/num_compound_assign.bas internal/wasbas/testdata/conformance/num_compound_assign.out internal/wasbas/testdata/conformance/num_dim_multi.bas internal/wasbas/testdata/conformance/num_dim_multi.out internal/wasbas/testdata/conformance/num_let.bas internal/wasbas/testdata/conformance/num_let.out
```
Expected: one commit listing the 52 files.

---

### Task E4: `str_` cases (25 programs)

The cases cover every P1 string builtin and its `$` alias, `Val` (§6.6), the case mapping and trimming rules (P0-12), comparison and `Replace` (P0-13), UTF-16 code units, and concatenation.

**Files:** Create the files listed in Step 1, all under `internal/wasbas/testdata/conformance/`.

- [ ] **Step 1: Write the case files**

File: `internal/wasbas/testdata/conformance/str_len.bas`

```bas
' str_len: Len counts UTF-16 code units; an unassigned String is empty
Dim s As String
Print Len("")
Print Len("abc")
Print Len("äöü")
Print Len("a" & "bc" & "def")
Print Len(s)
```

File: `internal/wasbas/testdata/conformance/str_len.out`

```text
 0
 3
 3
 6
 0
```

File: `internal/wasbas/testdata/conformance/str_mid.bas`

```bas
' str_mid: Mid with two and three arguments; a start past the end gives ""
Dim s As String = "Hello, World"
Print Mid(s, 8)
Print Mid(s, 1, 5)
Print Mid(s, 5, 1)
Print Mid(s, 12, 5)
Print "[" & Mid(s, 13) & "]"
Print "[" & Mid(s, 3, 0) & "]"
Print Mid$(s, 8, 3)
```

File: `internal/wasbas/testdata/conformance/str_mid.out`

```text
World
Hello
o
d
[]
[]
Wor
```

File: `internal/wasbas/testdata/conformance/str_left_right.bas`

```bas
' str_left_right: Left and Right take the first or last n units; n >= Len gives the whole string
Dim s As String = "abcdef"
Print Left(s, 2)
Print Right(s, 3)
Print Left(s, 10)
Print Right(s, 6)
Print "[" & Left(s, 0) & "]"
Print "[" & Right(s, 0) & "]"
Print Left$("xyz", 1); Right$("xyz", 1)
```

File: `internal/wasbas/testdata/conformance/str_left_right.out`

```text
ab
def
abcdef
abcdef
[]
[]
xz
```

File: `internal/wasbas/testdata/conformance/str_instr.bas`

```bas
' str_instr: InStr finds a substring (1-based), optionally from a start position
Dim s As String = "banana"
Print InStr(s, "an")
Print InStr(s, "x")
Print InStr(3, s, "an")
Print InStr(5, s, "an")
Print InStr(7, s, "a")
Print InStr(2, s, "")
Print InStr(s, "banana")
Print InStr("abc", "abcd")
```

File: `internal/wasbas/testdata/conformance/str_instr.out`

```text
 2
 0
 4
 0
 0
 2
 1
 0
```

File: `internal/wasbas/testdata/conformance/str_case.bas`

```bas
' str_case: UCase and LCase map ASCII and Latin-1 letters only (not U+00F7, U+00D7, U+00DF, U+00FF)
Print UCase("Hello, World 123")
Print LCase("Hello, World 123")
Print UCase("äöüéñ")
Print LCase("ÄÖÜÉÑ")
Print UCase("straße")
Print LCase$("ABC"); UCase$("def")
Print UCase("÷×ÿ"); LCase("×")
```

File: `internal/wasbas/testdata/conformance/str_case.out`

```text
HELLO, WORLD 123
hello, world 123
ÄÖÜÉÑ
äöüéñ
STRAßE
abcDEF
÷×ÿ×
```

File: `internal/wasbas/testdata/conformance/str_trim.bas`

```bas
' str_trim: Trim, LTrim and RTrim remove spaces (U+0020) only
Dim s As String = "  a b  "
Print "[" & Trim(s) & "]"
Print "[" & LTrim(s) & "]"
Print "[" & RTrim(s) & "]"
Print Len(Trim(TAB & "x "))
Print "[" & Trim("   ") & "]"
Print "[" & Trim$(" q ") & LTrim$(" r") & RTrim$("s ") & "]"
```

Space counts in the `.out`:
- line 2: `[a b`, 2 spaces, `]`;
- line 3: `[`, 2 spaces, `a b]`.

File: `internal/wasbas/testdata/conformance/str_trim.out`

```text
[a b]
[a b  ]
[  a b]
 2
[]
[qrs]
```

File: `internal/wasbas/testdata/conformance/str_str_val.bas`

```bas
' str_str_val: Str and Val convert between numbers and text (Val stops at the first invalid character)
Print Str(12) & Str(-3) & Str(0.5)
Print Val("42")
Print Val("  12abc")
Print Val("-3.5e2")
Print Val("1e")
Print Val(".5")
Print Val("")
Print Val("- 3")
Print Val("1_000")
Print Val("-0")
```

File: `internal/wasbas/testdata/conformance/str_str_val.out`

```text
12-30.5
 42
 12
-350
 1
 0.5
 0
 0
 1
 0
```

File: `internal/wasbas/testdata/conformance/str_val_radix.bas`

```bas
' str_val_radix: Val reads &H, &O and &B prefixes and stops at the first invalid digit
Print Val("&HFF")
Print Val("&hff")
Print Val("&O17")
Print Val("&B101")
Print Val("&H1G")
Print Val("&HFFFFFFFF")
Print Val("  &B11")
Print Val("&")
```

File: `internal/wasbas/testdata/conformance/str_val_radix.out`

```text
 255
 255
 15
 5
 1
 4294967295
 3
 0
```

File: `internal/wasbas/testdata/conformance/str_val_exponent.bas`

```bas
' str_val_exponent: Val exponents (E and D), signs, a bare decimal point and exponent clamping
Print Val("1.5D3")
Print Val("2E-2")
Print Val("+7")
Print Val("12.")
Print Val("3.25xyz")
Print Val("1e+2")
Print Val("5e999999999")
```

File: `internal/wasbas/testdata/conformance/str_val_exponent.out`

```text
 1500
 0.02
 7
 12
 3.25
 100
 Inf
```

File: `internal/wasbas/testdata/conformance/str_chr_asc.bas`

```bas
' str_chr_asc: Chr and Asc convert between UTF-16 code units and strings
Print Chr(65) & Chr(66) & Chr$(67)
Print Asc("A")
Print Asc("abc")
Print Asc(Chr(228))
Print Chr(228)
Print Asc("€")
Print Len(Chr(0))
```

File: `internal/wasbas/testdata/conformance/str_chr_asc.out`

```text
ABC
 65
 97
 228
ä
 8364
 1
```

File: `internal/wasbas/testdata/conformance/str_string_space.bas`

```bas
' str_string_space: String repeats a character (by code or first unit), Space makes spaces
Print String(5, "*")
Print String(3, 65)
Print String(4, "xyz")
Print "[" & Space(3) & "]"
Print "[" & String(0, "a") & "]"
Print "[" & Space$(0) & String$(2, "-") & "]"
```

Space counts in the `.out`, line 4: `[`, 3 spaces, `]`.

File: `internal/wasbas/testdata/conformance/str_string_space.out`

```text
*****
AAA
xxxx
[   ]
[]
[--]
```

File: `internal/wasbas/testdata/conformance/str_replace.bas`

```bas
' str_replace: Replace is case-sensitive, non-overlapping and left to right; an empty find returns s
Print Replace("a-b-c", "-", "+")
Print Replace("aaa", "aa", "b")
Print Replace("ABab", "a", "x")
Print Replace("abc", "", "x")
Print Replace("hello", "l", "")
Print Replace("abc", "abc", "abcabc")
Print Replace("xyz", "q", "r")
```

File: `internal/wasbas/testdata/conformance/str_replace.out`

```text
a+b+c
ba
ABxb
abc
heo
abcabc
xyz
```

File: `internal/wasbas/testdata/conformance/str_compare.bas`

```bas
' str_compare: string comparison is ordinal by UTF-16 code unit
Print "a" < "b"
Print "B" < "a"
Print "abc" < "abd"
Print "ab" < "abc"
Print "" < "a"
Print "abc" = "abc"
Print "abc" = "ABC"
Print "Z" > "ä"
Print "x" <> "y"
```

File: `internal/wasbas/testdata/conformance/str_compare.out`

```text
True
True
True
True
True
True
False
False
True
```

File: `internal/wasbas/testdata/conformance/str_concat.bas`

```bas
' str_concat: + joins two strings; & joins anything with Str conversion
Dim a As String = "foo"
Dim b As String = "bar"
Dim s As String
Print a + b
Print a & b
Print a + "" + b
Print a & 1 & 2.5 & True
Print 1 & 2
s = s + "x"
s = s & s
Print s
```

File: `internal/wasbas/testdata/conformance/str_concat.out`

```text
foobar
foobar
foobar
foo12.5True
12
xx
```

File: `internal/wasbas/testdata/conformance/str_build.bas`

```bas
' str_build: building a string in a loop with & and a single-line If
Dim s As String
Dim i As Integer
For i = 1 To 5
    s = s & i
    If i < 5 Then s = s & ","
Next
Print s
Print Len(s)
```

File: `internal/wasbas/testdata/conformance/str_build.out`

```text
1,2,3,4,5
 9
```

File: `internal/wasbas/testdata/conformance/str_reverse.bas`

```bas
' str_reverse: reverse a string with Mid and a backwards For loop
Dim s As String = "WasBas"
Dim r As String
Dim i As Integer
For i = Len(s) To 1 Step -1
    r = r & Mid(s, i, 1)
Next
Print r
```

File: `internal/wasbas/testdata/conformance/str_reverse.out`

```text
saBsaW
```

File: `internal/wasbas/testdata/conformance/str_unicode.bas`

```bas
' str_unicode: non-ASCII text is held as UTF-16 code units and printed as UTF-8
Dim s As String = "Grüße, 世界"
Print s
Print Len(s)
Print Mid(s, 8, 2)
Print Asc(Mid(s, 8, 1))
Print InStr(s, "世")
```

File: `internal/wasbas/testdata/conformance/str_unicode.out`

```text
Grüße, 世界
 9
世界
 19990
 8
```

File: `internal/wasbas/testdata/conformance/str_surrogate.bas`

```bas
' str_surrogate: a character outside the BMP takes two UTF-16 code units
Dim s As String = "a😀b"
Print Len(s)
Print Asc(Mid(s, 2, 1))
Print Asc(Mid(s, 3, 1))
Print Mid(s, 2, 2)
Print Chr(55357) & Chr(56832)
```

File: `internal/wasbas/testdata/conformance/str_surrogate.out`

```text
 4
 55357
 56832
😀
😀
```

File: `internal/wasbas/testdata/conformance/str_empty_ops.bas`

```bas
' str_empty_ops: string functions applied to the empty string
Dim e As String
Print "[" & UCase(e) & Trim(e) & Left(e, 3) & Right(e, 3) & Mid(e, 1) & "]"
Print InStr(e, "a")
Print Len(Replace(e, "a", "b"))
Print Val(e)
Print e = ""
```

File: `internal/wasbas/testdata/conformance/str_empty_ops.out`

```text
[]
 0
 0
 0
True
```

File: `internal/wasbas/testdata/conformance/str_number_text.bas`

```bas
' str_number_text: Str of every P1 scalar type
Dim i As Integer = -12
Dim l As Long = 12345678901
Dim s As Single = 0.25
Dim d As Double = 1e-7
Dim b As Boolean = True
Print Str(i); "|"; Str(l); "|"; Str(s); "|"; Str(d); "|"; Str(b)
```

File: `internal/wasbas/testdata/conformance/str_number_text.out`

```text
-12|12345678901|0.25|1E-7|True
```

File: `internal/wasbas/testdata/conformance/str_padding.bas`

```bas
' str_padding: right-align numbers with Space and Len
Dim n As Integer
Dim t As String
For n = 1 To 1000 Step 333
    t = Str(n)
    Print Space(6 - Len(t)) & t
Next
```

Space counts in the `.out`: the four lines start with 5, 3, 3 and 2 spaces.

File: `internal/wasbas/testdata/conformance/str_padding.out`

```text
     1
   334
   667
  1000
```

File: `internal/wasbas/testdata/conformance/str_count_words.bas`

```bas
' str_count_words: count words with InStr from a moving start position
Dim s As String = "the quick brown fox"
Dim count As Integer = 1
Dim p As Integer = InStr(s, " ")
Do While p > 0
    count += 1
    p = InStr(p + 1, s, " ")
Loop
Print count
```

File: `internal/wasbas/testdata/conformance/str_count_words.out`

```text
 4
```

File: `internal/wasbas/testdata/conformance/str_char_codes.bas`

```bas
' str_char_codes: walk a string code unit by code unit
Dim s As String = "AZaz09"
Dim i As Integer
For i = 1 To Len(s)
    Print Asc(Mid(s, i, 1));
Next
Print
```

File: `internal/wasbas/testdata/conformance/str_char_codes.out`

```text
 65 90 97 122 48 57
```

File: `internal/wasbas/testdata/conformance/str_caesar.bas`

```bas
' str_caesar: a Caesar shift with Asc, Chr and Mod
Dim s As String = "Hello"
Dim r As String
Dim i As Integer
Dim c As Integer
For i = 1 To Len(s)
    c = Asc(Mid(s, i, 1))
    If c >= 97 And c <= 122 Then c = (c - 97 + 3) Mod 26 + 97
    If c >= 65 And c <= 90 Then c = (c - 65 + 3) Mod 26 + 65
    r = r & Chr(c)
Next
Print r
```

File: `internal/wasbas/testdata/conformance/str_caesar.out`

```text
Khoor
```

File: `internal/wasbas/testdata/conformance/str_replace_chain.bas`

```bas
' str_replace_chain: chained Replace calls and the length difference they cause
Dim s As String = "one two two three"
Dim t As String = Replace(s, "two", "2")
Print t
Print Len(s) - Len(t)
Print Replace(Replace(t, "one", "1"), "three", "3")
```

File: `internal/wasbas/testdata/conformance/str_replace_chain.out`

```text
one 2 2 three
 4
1 2 2 3
```

- [ ] **Step 2: Run the corpus lint**

Run: `go test ./internal/wasbas/conformance/ -run '(?i)corpus' -count=1 -v`
Expected: `--- PASS: TestCorpusLint`, then `ok  	aurago/internal/wasbas/conformance`.

- [ ] **Step 3: Commit**

Run from the repo root: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` (re-run while `partial: true` or `truncated: true`). This task changes no Go symbols.
Then run:
```
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): conformance corpus str_ cases" -- internal/wasbas/testdata/conformance/str_len.bas internal/wasbas/testdata/conformance/str_len.out internal/wasbas/testdata/conformance/str_mid.bas internal/wasbas/testdata/conformance/str_mid.out internal/wasbas/testdata/conformance/str_left_right.bas internal/wasbas/testdata/conformance/str_left_right.out internal/wasbas/testdata/conformance/str_instr.bas internal/wasbas/testdata/conformance/str_instr.out internal/wasbas/testdata/conformance/str_case.bas internal/wasbas/testdata/conformance/str_case.out internal/wasbas/testdata/conformance/str_trim.bas internal/wasbas/testdata/conformance/str_trim.out internal/wasbas/testdata/conformance/str_str_val.bas internal/wasbas/testdata/conformance/str_str_val.out internal/wasbas/testdata/conformance/str_val_radix.bas internal/wasbas/testdata/conformance/str_val_radix.out internal/wasbas/testdata/conformance/str_val_exponent.bas internal/wasbas/testdata/conformance/str_val_exponent.out internal/wasbas/testdata/conformance/str_chr_asc.bas internal/wasbas/testdata/conformance/str_chr_asc.out internal/wasbas/testdata/conformance/str_string_space.bas internal/wasbas/testdata/conformance/str_string_space.out internal/wasbas/testdata/conformance/str_replace.bas internal/wasbas/testdata/conformance/str_replace.out internal/wasbas/testdata/conformance/str_compare.bas internal/wasbas/testdata/conformance/str_compare.out internal/wasbas/testdata/conformance/str_concat.bas internal/wasbas/testdata/conformance/str_concat.out internal/wasbas/testdata/conformance/str_build.bas internal/wasbas/testdata/conformance/str_build.out internal/wasbas/testdata/conformance/str_reverse.bas internal/wasbas/testdata/conformance/str_reverse.out internal/wasbas/testdata/conformance/str_unicode.bas internal/wasbas/testdata/conformance/str_unicode.out internal/wasbas/testdata/conformance/str_surrogate.bas internal/wasbas/testdata/conformance/str_surrogate.out internal/wasbas/testdata/conformance/str_empty_ops.bas internal/wasbas/testdata/conformance/str_empty_ops.out internal/wasbas/testdata/conformance/str_number_text.bas internal/wasbas/testdata/conformance/str_number_text.out internal/wasbas/testdata/conformance/str_padding.bas internal/wasbas/testdata/conformance/str_padding.out internal/wasbas/testdata/conformance/str_count_words.bas internal/wasbas/testdata/conformance/str_count_words.out internal/wasbas/testdata/conformance/str_char_codes.bas internal/wasbas/testdata/conformance/str_char_codes.out internal/wasbas/testdata/conformance/str_caesar.bas internal/wasbas/testdata/conformance/str_caesar.out internal/wasbas/testdata/conformance/str_replace_chain.bas internal/wasbas/testdata/conformance/str_replace_chain.out
```
Expected: one commit listing the 50 files.

---

### Task E5: `ctl_` cases (27 programs, 4 of them `ctl_goto_*`)

The cases cover `If` (block and single-line), `Select Case` (values, lists, ranges, `Is`, strings, `Case Else`, `Exit Select`), `For` (P0-17: test before the body, end and step evaluated once, final value), all `Do` forms, `While/Wend`, `Exit`/`Continue`, `GoTo` (labels, line numbers, irreducible loops, one of them inside a resumable Sub), `End [code]`, `Stop`, short-circuit operators, statement syntax, and block-scoped `Dim` (P0-7).

**Files:** Create the files listed in Step 1, all under `internal/wasbas/testdata/conformance/`.

- [ ] **Step 1: Write the case files**

File: `internal/wasbas/testdata/conformance/ctl_if_block.bas`

```bas
' ctl_if_block: block If with ElseIf and Else
Dim n As Integer
For n = 1 To 4
    If n = 1 Then
        Print "one"
    ElseIf n = 2 Then
        Print "two"
    ElseIf n = 3 Then
        Print "three"
    Else
        Print "many"
    End If
Next
```

File: `internal/wasbas/testdata/conformance/ctl_if_block.out`

```text
one
two
three
many
```

File: `internal/wasbas/testdata/conformance/ctl_if_single.bas`

```bas
' ctl_if_single: single-line If with and without Else, with two statements, and numeric conditions
Dim x As Integer = 5
If x > 3 Then Print "big"
If x > 9 Then Print "huge"
If x Mod 2 = 0 Then Print "even" Else Print "odd"
If x = 5 Then Print "a"; : Print "b"
If x Then Print "nonzero"
If 0 Then Print "never" Else Print "zero is false"
```

File: `internal/wasbas/testdata/conformance/ctl_if_single.out`

```text
big
odd
ab
nonzero
zero is false
```

File: `internal/wasbas/testdata/conformance/ctl_if_nested.bas`

```bas
' ctl_if_nested: nested block Ifs inside nested loops
Dim a As Integer
Dim b As Integer
For a = 0 To 1
    For b = 0 To 1
        If a = 1 Then
            If b = 1 Then
                Print "both"
            Else
                Print "a only"
            End If
        ElseIf b = 1 Then
            Print "b only"
        Else
            Print "none"
        End If
    Next
Next
```

File: `internal/wasbas/testdata/conformance/ctl_if_nested.out`

```text
none
b only
a only
both
```

File: `internal/wasbas/testdata/conformance/ctl_short_circuit.bas`

```bas
' ctl_short_circuit: AndAlso and OrElse skip the right side; And and Or evaluate both, left to right
Function Probe(v As Boolean, tag As String) As Boolean
    Print tag;
    Return v
End Function
Print Probe(False, "a") AndAlso Probe(True, "b")
Print Probe(True, "c") OrElse Probe(True, "d")
Print Probe(False, "e") And Probe(True, "f")
Print Probe(True, "g") Or Probe(False, "h")
```

File: `internal/wasbas/testdata/conformance/ctl_short_circuit.out`

```text
aFalse
cTrue
efFalse
ghTrue
```

File: `internal/wasbas/testdata/conformance/ctl_select_int.bas`

```bas
' ctl_select_int: Select Case with single values, lists, To ranges, Is and Case Else
Dim n As Integer
For n = 0 To 12 Step 3
    Select Case n
        Case 0
            Print n; " zero"
        Case 1, 2, 3
            Print n; " small"
        Case 4 To 7
            Print n; " medium"
        Case Is > 10
            Print n; " large"
        Case Else
            Print n; " other"
    End Select
Next
```

File: `internal/wasbas/testdata/conformance/ctl_select_int.out`

```text
 0 zero
 3 small
 6 medium
 9 other
 12 large
```

File: `internal/wasbas/testdata/conformance/ctl_select_string.bas`

```bas
' ctl_select_string: Select Case on strings with values, an ordinal To range and Is
Dim words(4) As String
words(0) = "apple" : words(1) = "kiwi" : words(2) = "zebra" : words(3) = "" : words(4) = "Mango"
Dim i As Integer
For i = 0 To 4
    Select Case words(i)
        Case ""
            Print "empty"
        Case "apple", "pear"
            Print "pome"
        Case "a" To "m"
            Print "a-m: "; words(i)
        Case Is >= "n"
            Print "n+: "; words(i)
        Case Else
            Print "else: "; words(i)
    End Select
Next
```

File: `internal/wasbas/testdata/conformance/ctl_select_string.out`

```text
pome
a-m: kiwi
n+: zebra
empty
else: Mango
```

File: `internal/wasbas/testdata/conformance/ctl_select_first_match.bas`

```bas
' ctl_select_first_match: only the first matching Case runs; no match and no Case Else runs nothing
Dim x As Double = 2.5
Select Case x
    Case Is < 3
        Print "below 3"
    Case 2 To 4
        Print "2 to 4"
    Case Else
        Print "else"
End Select
Select Case 7
    Case 1 To 5
        Print "no"
End Select
Print "end"
```

File: `internal/wasbas/testdata/conformance/ctl_select_first_match.out`

```text
below 3
end
```

File: `internal/wasbas/testdata/conformance/ctl_exit_select.bas`

```bas
' ctl_exit_select: Exit Select leaves the Select block early
Dim i As Integer
For i = 1 To 3
    Select Case i
        Case 2
            Print "two";
            If i = 2 Then Exit Select
            Print " never";
        Case Else
            Print i;
    End Select
    Print "|";
Next
Print
```

File: `internal/wasbas/testdata/conformance/ctl_exit_select.out`

```text
 1|two| 3|
```

File: `internal/wasbas/testdata/conformance/ctl_for_basic.bas`

```bas
' ctl_for_basic: For counts up; afterwards the variable holds the first value past the end
Dim i As Integer
For i = 1 To 5
    Print i;
Next i
Print
Print i
For i = 1 To 10 Step 3
    Print i;
Next
Print
Print i
```

File: `internal/wasbas/testdata/conformance/ctl_for_basic.out`

```text
 1 2 3 4 5
 6
 1 4 7 10
 13
```

File: `internal/wasbas/testdata/conformance/ctl_for_negative.bas`

```bas
' ctl_for_negative: For with a negative Step counts down and stops below the end
Dim i As Integer
For i = 5 To 1 Step -2
    Print i;
Next
Print
Print i
For i = 3 To 1 Step -1
    Print i;
Next
Print
```

File: `internal/wasbas/testdata/conformance/ctl_for_negative.out`

```text
 5 3 1
-1
 3 2 1
```

File: `internal/wasbas/testdata/conformance/ctl_for_zero_trips.bas`

```bas
' ctl_for_zero_trips: the For test runs before the body, so a loop may run zero times
Dim i As Integer
Dim n As Integer
For i = 5 To 1
    n += 1
Next
Print n; i
For i = 1 To 0 Step -1
    n += 1
Next
Print n; i
```

File: `internal/wasbas/testdata/conformance/ctl_for_zero_trips.out`

```text
 0 5
 2-1
```

File: `internal/wasbas/testdata/conformance/ctl_for_once.bas`

```bas
' ctl_for_once: the For end value and step are evaluated only once
Dim i As Integer
Dim last As Integer = 3
Dim stp As Integer = 1
For i = 1 To last Step stp
    last = 10
    stp = 5
    Print i;
Next
Print
Print last; stp
```

File: `internal/wasbas/testdata/conformance/ctl_for_once.out`

```text
 1 2 3
 10 5
```

File: `internal/wasbas/testdata/conformance/ctl_for_double.bas`

```bas
' ctl_for_double: a Double loop variable with exact fractional steps up and down
Dim d As Double
For d = 0 To 1 Step 0.25
    Print d;
Next
Print
For d = 1 To 0 Step -0.5
    Print d;
Next
Print
```

File: `internal/wasbas/testdata/conformance/ctl_for_double.out`

```text
 0 0.25 0.5 0.75 1
 1 0.5 0
```

File: `internal/wasbas/testdata/conformance/ctl_for_nested_exit.bas`

```bas
' ctl_for_nested_exit: Exit For leaves only the inner loop; Continue For goes to the next value
Dim i As Integer
Dim j As Integer
For i = 1 To 3
    For j = 1 To 3
        If j = 2 Then Continue For
        If i = 2 Then Exit For
        Print i * 10 + j;
    Next
Next
Print
```

File: `internal/wasbas/testdata/conformance/ctl_for_nested_exit.out`

```text
 11 13 31 33
```

File: `internal/wasbas/testdata/conformance/ctl_do_while.bas`

```bas
' ctl_do_while: Do While and Do Until test before the body
Dim n As Integer = 1
Do While n < 100
    n *= 3
Loop
Print n
n = 1
Do Until n >= 100
    n *= 2
Loop
Print n
Do While False
    Print "never"
Loop
Print "end"
```

File: `internal/wasbas/testdata/conformance/ctl_do_while.out`

```text
 243
 128
end
```

File: `internal/wasbas/testdata/conformance/ctl_loop_while.bas`

```bas
' ctl_loop_while: Loop While and Loop Until test after the body, so it runs at least once
Dim n As Integer = 10
Do
    Print n;
    n += 1
Loop While n < 3
Print
n = 0
Do
    n += 1
    Print n;
Loop Until n = 3
Print
```

File: `internal/wasbas/testdata/conformance/ctl_loop_while.out`

```text
 10
 1 2 3
```

File: `internal/wasbas/testdata/conformance/ctl_do_exit_continue.bas`

```bas
' ctl_do_exit_continue: Exit Do and Continue Do in a plain Do ... Loop
Dim n As Integer
Do
    n += 1
    If n Mod 2 = 0 Then Continue Do
    If n > 7 Then Exit Do
    Print n;
Loop
Print
Print n
```

File: `internal/wasbas/testdata/conformance/ctl_do_exit_continue.out`

```text
 1 3 5 7
 9
```

File: `internal/wasbas/testdata/conformance/ctl_while_wend.bas`

```bas
' ctl_while_wend: While ... Wend with Continue While and Exit While
Dim n As Integer
While n < 10
    n += 1
    If n = 3 Then Continue While
    If n = 6 Then Exit While
    Print n;
Wend
Print
Print n
```

File: `internal/wasbas/testdata/conformance/ctl_while_wend.out`

```text
 1 2 4 5
 6
```

File: `internal/wasbas/testdata/conformance/ctl_goto_irreducible.bas`

```bas
' ctl_goto_irreducible: GoTo into the middle of a loop gives a loop with two entries (irreducible CFG)
Dim n As Integer = 0
If n = 0 Then GoTo SecondHalf
FirstHalf:
n += 1
Print "A"; n
SecondHalf:
n += 2
Print "B"; n
If n < 7 Then GoTo FirstHalf
Print "done"
```

File: `internal/wasbas/testdata/conformance/ctl_goto_irreducible.out`

```text
B 2
A 3
B 5
A 6
B 8
done
```

File: `internal/wasbas/testdata/conformance/ctl_goto_irreducible_sub.bas`

```bas
' ctl_goto_irreducible_sub: an irreducible GoTo loop inside a Sub that also sleeps (resumable at L2)
Sub Walk(start As Integer)
    Dim k As Integer = start
    If k Mod 2 = 1 Then GoTo OddStep
EvenStep:
    Print "even"; k
    k += 1
    Sleep 10
OddStep:
    Print "odd"; k
    k += 1
    If k < 5 Then GoTo EvenStep
End Sub
Walk 1
Walk 2
Print Timer
```

File: `internal/wasbas/testdata/conformance/ctl_goto_irreducible_sub.out`

```text
odd 1
even 2
odd 3
even 4
odd 5
even 2
odd 3
even 4
odd 5
 0.04
```

File: `internal/wasbas/testdata/conformance/ctl_goto_lineno.bas`

```bas
' ctl_goto_lineno: numeric line labels as GoTo targets
Dim i As Integer
10 i += 1
20 If i < 3 Then GoTo 10
30 Print "i ="; i
GoTo 50
40 Print "skipped"
50 Print "end"
```

File: `internal/wasbas/testdata/conformance/ctl_goto_lineno.out`

```text
i = 3
end
```

File: `internal/wasbas/testdata/conformance/ctl_goto_forward.bas`

```bas
' ctl_goto_forward: GoTo forward skips statements; GoTo backward repeats them
Dim n As Integer
Print "start"
GoTo Skip
Print "never"
Skip:
n += 1
Print "pass"; n
If n < 3 Then GoTo Skip
Print "end"
```

File: `internal/wasbas/testdata/conformance/ctl_goto_forward.out`

```text
start
pass 1
pass 2
pass 3
end
```

File: `internal/wasbas/testdata/conformance/ctl_end_code.bas`

```bas
' ctl_end_code: End with a code stops the program with that exit code
' expect-exit: 3
Print "before"
End 3
Print "after"
```

File: `internal/wasbas/testdata/conformance/ctl_end_code.out`

```text
before
```

File: `internal/wasbas/testdata/conformance/ctl_end_in_sub.bas`

```bas
' ctl_end_in_sub: End inside a procedure stops the whole program
' expect-exit: 7
Sub Finish(code As Integer)
    Print "finishing"
    End code
End Sub
Dim i As Integer
For i = 1 To 5
    Print i
    If i = 2 Then Finish 7
Next
```

File: `internal/wasbas/testdata/conformance/ctl_end_in_sub.out`

```text
 1
 2
finishing
```

File: `internal/wasbas/testdata/conformance/ctl_end_plain.bas`

```bas
' ctl_end_plain: End without a code exits with code 0; Stop is a no-op in P1
Print "a"
Stop
Print "b"
End
Print "c"
```

File: `internal/wasbas/testdata/conformance/ctl_end_plain.out`

```text
a
b
```

File: `internal/wasbas/testdata/conformance/ctl_statement_syntax.bas`

```bas
' ctl_statement_syntax: colons, explicit line continuation, REM and block comments
Dim a As Integer: Dim b As Integer
a = 1: b = 2: Print a + b
REM this whole line is a comment
Print a + _
      b * 10
/' a block comment
   over two lines '/
Print "after block"; /' inline '/ " comment"
Dim total As Integer = (a + _
    b)
Print total
```

File: `internal/wasbas/testdata/conformance/ctl_statement_syntax.out`

```text
 3
 21
after block comment
 3
```

File: `internal/wasbas/testdata/conformance/ctl_dim_block_scope.bas`

```bas
' ctl_dim_block_scope: a Dim inside a block is re-initialized every time it runs
Dim i As Integer
For i = 1 To 3
    Dim t As Integer
    Dim u As Integer = 10
    t += i
    u += i
    Print t; u
Next
```

File: `internal/wasbas/testdata/conformance/ctl_dim_block_scope.out`

```text
 1 11
 2 12
 3 13
```

- [ ] **Step 2: Run the corpus lint**

Run: `go test ./internal/wasbas/conformance/ -run '(?i)corpus' -count=1 -v`
Expected: `--- PASS: TestCorpusLint`, then `ok  	aurago/internal/wasbas/conformance`.

- [ ] **Step 3: Commit**

Run from the repo root: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` (re-run while `partial: true` or `truncated: true`). This task changes no Go symbols.
Then run:
```
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): conformance corpus ctl_ cases" -- internal/wasbas/testdata/conformance/ctl_if_block.bas internal/wasbas/testdata/conformance/ctl_if_block.out internal/wasbas/testdata/conformance/ctl_if_single.bas internal/wasbas/testdata/conformance/ctl_if_single.out internal/wasbas/testdata/conformance/ctl_if_nested.bas internal/wasbas/testdata/conformance/ctl_if_nested.out internal/wasbas/testdata/conformance/ctl_short_circuit.bas internal/wasbas/testdata/conformance/ctl_short_circuit.out internal/wasbas/testdata/conformance/ctl_select_int.bas internal/wasbas/testdata/conformance/ctl_select_int.out internal/wasbas/testdata/conformance/ctl_select_string.bas internal/wasbas/testdata/conformance/ctl_select_string.out internal/wasbas/testdata/conformance/ctl_select_first_match.bas internal/wasbas/testdata/conformance/ctl_select_first_match.out internal/wasbas/testdata/conformance/ctl_exit_select.bas internal/wasbas/testdata/conformance/ctl_exit_select.out internal/wasbas/testdata/conformance/ctl_for_basic.bas internal/wasbas/testdata/conformance/ctl_for_basic.out internal/wasbas/testdata/conformance/ctl_for_negative.bas internal/wasbas/testdata/conformance/ctl_for_negative.out internal/wasbas/testdata/conformance/ctl_for_zero_trips.bas internal/wasbas/testdata/conformance/ctl_for_zero_trips.out internal/wasbas/testdata/conformance/ctl_for_once.bas internal/wasbas/testdata/conformance/ctl_for_once.out internal/wasbas/testdata/conformance/ctl_for_double.bas internal/wasbas/testdata/conformance/ctl_for_double.out internal/wasbas/testdata/conformance/ctl_for_nested_exit.bas internal/wasbas/testdata/conformance/ctl_for_nested_exit.out internal/wasbas/testdata/conformance/ctl_do_while.bas internal/wasbas/testdata/conformance/ctl_do_while.out internal/wasbas/testdata/conformance/ctl_loop_while.bas internal/wasbas/testdata/conformance/ctl_loop_while.out internal/wasbas/testdata/conformance/ctl_do_exit_continue.bas internal/wasbas/testdata/conformance/ctl_do_exit_continue.out internal/wasbas/testdata/conformance/ctl_while_wend.bas internal/wasbas/testdata/conformance/ctl_while_wend.out internal/wasbas/testdata/conformance/ctl_goto_irreducible.bas internal/wasbas/testdata/conformance/ctl_goto_irreducible.out internal/wasbas/testdata/conformance/ctl_goto_irreducible_sub.bas internal/wasbas/testdata/conformance/ctl_goto_irreducible_sub.out internal/wasbas/testdata/conformance/ctl_goto_lineno.bas internal/wasbas/testdata/conformance/ctl_goto_lineno.out internal/wasbas/testdata/conformance/ctl_goto_forward.bas internal/wasbas/testdata/conformance/ctl_goto_forward.out internal/wasbas/testdata/conformance/ctl_end_code.bas internal/wasbas/testdata/conformance/ctl_end_code.out internal/wasbas/testdata/conformance/ctl_end_in_sub.bas internal/wasbas/testdata/conformance/ctl_end_in_sub.out internal/wasbas/testdata/conformance/ctl_end_plain.bas internal/wasbas/testdata/conformance/ctl_end_plain.out internal/wasbas/testdata/conformance/ctl_statement_syntax.bas internal/wasbas/testdata/conformance/ctl_statement_syntax.out internal/wasbas/testdata/conformance/ctl_dim_block_scope.bas internal/wasbas/testdata/conformance/ctl_dim_block_scope.out
```
Expected: one commit listing the 54 files.

---

### Task E6: `proc_` cases (22 programs)

The cases cover `Sub`/`Function`, `Call`, `Return`, result variables (P0-18), ByVal defaults, ByRef copy-in/copy-out (D4, P0-10) including copy-back order, temporaries, elements and fields, `Optional`, recursion, mutual recursion, `Exit Sub/Function`, `Static` (P0-19), globals (P0-7), shadowing, zero-argument calls and argument evaluation order.

**Files:** Create the files listed in Step 1, all under `internal/wasbas/testdata/conformance/`.

- [ ] **Step 1: Write the case files**

File: `internal/wasbas/testdata/conformance/proc_sub_basic.bas`

```bas
' proc_sub_basic: a Sub with parameters, called without and with Call
Sub Greet(name As String, times As Integer)
    Dim i As Integer
    For i = 1 To times
        Print "Hi "; name
    Next
End Sub
Greet "Ann", 2
Call Greet("Bob", 1)
```

File: `internal/wasbas/testdata/conformance/proc_sub_basic.out`

```text
Hi Ann
Hi Ann
Hi Bob
```

File: `internal/wasbas/testdata/conformance/proc_function_return.bas`

```bas
' proc_function_return: Return gives the function result
Function Square(x As Integer) As Integer
    Return x * x
End Function
Function Half(x As Double) As Double
    Return x / 2
End Function
Print Square(7)
Print Half(5)
Print Square(Square(3))
Print Square(3) + Half(1)
```

File: `internal/wasbas/testdata/conformance/proc_function_return.out`

```text
 49
 2.5
 81
 9.5
```

File: `internal/wasbas/testdata/conformance/proc_function_name_assign.bas`

```bas
' proc_function_name_assign: assigning to the function name sets the result; the bare name reads it
Function SumTo(n As Integer) As Long
    Dim i As Integer
    For i = 1 To n
        SumTo = SumTo + i
    Next
End Function
Function Label(n As Integer) As String
    Label = "#"
    If n > 0 Then Label = Label & n
End Function
Print SumTo(100)
Print Label(5); Label(0)
```

File: `internal/wasbas/testdata/conformance/proc_function_name_assign.out`

```text
 5050
#5#
```

File: `internal/wasbas/testdata/conformance/proc_byval_default.bas`

```bas
' proc_byval_default: parameters are ByVal by default, so changes stay inside the procedure
Sub Change(x As Integer, ByVal s As String)
    x = 99
    s = "changed"
    Print x; s
End Sub
Dim a As Integer = 1
Dim t As String = "orig"
Change a, t
Print a; t
```

File: `internal/wasbas/testdata/conformance/proc_byval_default.out`

```text
 99changed
 1orig
```

File: `internal/wasbas/testdata/conformance/proc_byref_basic.bas`

```bas
' proc_byref_basic: ByRef copies the final parameter value back into the variable
Sub Inc(ByRef x As Integer)
    x += 1
End Sub
Sub Swap(ByRef a As String, ByRef b As String)
    Dim t As String = a
    a = b
    b = t
End Sub
Dim n As Integer = 5
Dim p As String = "left"
Dim q As String = "right"
Inc n
Inc n
Print n
Swap p, q
Print p; " "; q
```

File: `internal/wasbas/testdata/conformance/proc_byref_basic.out`

```text
 7
right left
```

File: `internal/wasbas/testdata/conformance/proc_byref_element.bas`

```bas
' proc_byref_element: ByRef copy-out works for array elements and TYPE fields
Type Pair
    a As Integer
    b As Integer
End Type
Sub Double2(ByRef x As Integer)
    x *= 2
End Sub
Dim arr(3) As Integer
Dim p As Pair
arr(2) = 21
Double2 arr(2)
Print arr(2)
p.b = 4
Double2 p.b
Print p.a; p.b
```

File: `internal/wasbas/testdata/conformance/proc_byref_element.out`

```text
 42
 0 8
```

File: `internal/wasbas/testdata/conformance/proc_byref_copyout.bas`

```bas
' proc_byref_copyout: ByRef is copy-in/copy-out, so the copy-back after the call overwrites the global
Dim g As Integer = 1
Sub SetBoth(ByRef x As Integer)
    x = 10
    g = 20
    Print "inside"; x; g
End Sub
SetBoth g
Print "after"; g
```

File: `internal/wasbas/testdata/conformance/proc_byref_copyout.out`

```text
inside 10 20
after 10
```

File: `internal/wasbas/testdata/conformance/proc_byref_temp.bas`

```bas
' proc_byref_temp: a non-variable ByRef argument gets a temporary and nothing is copied back
Sub Bump(ByRef x As Integer)
    x += 100
    Print x
End Sub
Dim v As Integer = 1
Bump v + 0
Print v
Bump 5
Bump v
Print v
```

File: `internal/wasbas/testdata/conformance/proc_byref_temp.out`

```text
 101
 1
 105
 101
 101
```

File: `internal/wasbas/testdata/conformance/proc_optional.bas`

```bas
' proc_optional: Optional parameters take their constant default when omitted
Sub Show(text As String, Optional times As Integer = 2, Optional sep As String = "-")
    Dim i As Integer
    Dim s As String
    For i = 1 To times
        s = s & text
        If i < times Then s = s & sep
    Next
    Print s
End Sub
Function Area(w As Double, Optional h As Double = 1) As Double
    Return w * h
End Function
Show "ab"
Show "ab", 3
Show "ab", 3, "+"
Print Area(2.5); Area(2.5, 2)
```

File: `internal/wasbas/testdata/conformance/proc_optional.out`

```text
ab-ab
ab-ab-ab
ab+ab+ab
 2.5 5
```

File: `internal/wasbas/testdata/conformance/proc_recursion_fact.bas`

```bas
' proc_recursion_fact: recursive factorial with a Long result
Function Fact(n As Integer) As Long
    If n <= 1 Then Return 1
    Return n * Fact(n - 1)
End Function
Dim i As Integer
For i = 0 To 20 Step 5
    Print i; Fact(i)
Next
```

File: `internal/wasbas/testdata/conformance/proc_recursion_fact.out`

```text
 0 1
 5 120
 10 3628800
 15 1307674368000
 20 2432902008176640000
```

File: `internal/wasbas/testdata/conformance/proc_recursion_fib.bas`

```bas
' proc_recursion_fib: doubly recursive Fibonacci
Function Fib(n As Integer) As Integer
    If n < 2 Then Return n
    Return Fib(n - 1) + Fib(n - 2)
End Function
Dim i As Integer
For i = 0 To 10
    Print Fib(i);
Next
Print
Print Fib(20)
```

File: `internal/wasbas/testdata/conformance/proc_recursion_fib.out`

```text
 0 1 1 2 3 5 8 13 21 34 55
 6765
```

File: `internal/wasbas/testdata/conformance/proc_mutual_recursion.bas`

```bas
' proc_mutual_recursion: two functions that call each other; the callee may be declared later
Function IsEven(n As Integer) As Boolean
    If n = 0 Then Return True
    Return IsOdd(n - 1)
End Function
Function IsOdd(n As Integer) As Boolean
    If n = 0 Then Return False
    Return IsEven(n - 1)
End Function
Print IsEven(10); IsOdd(7); IsEven(3)
```

File: `internal/wasbas/testdata/conformance/proc_mutual_recursion.out`

```text
TrueTrueFalse
```

File: `internal/wasbas/testdata/conformance/proc_exit_sub_function.bas`

```bas
' proc_exit_sub_function: Exit Sub and Exit Function leave early; Exit Function keeps the result so far
Sub Count(limit As Integer)
    Dim i As Integer
    For i = 1 To 10
        If i > limit Then Exit Sub
        Print i;
    Next
    Print " (full)";
End Sub
Function FirstDiv(n As Integer) As Integer
    FirstDiv = -1
    Dim d As Integer
    For d = 2 To n - 1
        If n Mod d = 0 Then
            FirstDiv = d
            Exit Function
        End If
    Next
End Function
Count 3
Print
Count 20
Print
Print FirstDiv(91); FirstDiv(13)
```

File: `internal/wasbas/testdata/conformance/proc_exit_sub_function.out`

```text
 1 2 3
 1 2 3 4 5 6 7 8 9 10 (full)
 7-1
```

File: `internal/wasbas/testdata/conformance/proc_return_in_sub.bas`

```bas
' proc_return_in_sub: Return without a value leaves a Sub
Sub Check(n As Integer)
    If n < 0 Then
        Print "negative"
        Return
    End If
    Print "ok"; n
End Sub
Check 5
Check -1
Check 0
```

File: `internal/wasbas/testdata/conformance/proc_return_in_sub.out`

```text
ok 5
negative
ok 0
```

File: `internal/wasbas/testdata/conformance/proc_static.bas`

```bas
' proc_static: Static locals are initialized once at program start and keep their value between calls
Function NextId() As Integer
    Static counter As Integer = 100
    counter += 1
    Return counter
End Function
Sub Tick()
    Static n As Integer
    n += 1
    Print "tick"; n
End Sub
Print NextId(); NextId(); NextId()
Tick
Tick
```

File: `internal/wasbas/testdata/conformance/proc_static.out`

```text
 101 102 103
tick 1
tick 2
```

File: `internal/wasbas/testdata/conformance/proc_globals.bas`

```bas
' proc_globals: top-level Dim and Dim Shared variables are visible in every procedure
Dim total As Integer
Dim Shared label As String = "sum"
Sub Add(n As Integer)
    total += n
End Sub
Sub Report()
    Print label; "="; total
End Sub
Add 3
Add 4
Report
label = "total"
Report
```

File: `internal/wasbas/testdata/conformance/proc_globals.out`

```text
sum= 7
total= 7
```

File: `internal/wasbas/testdata/conformance/proc_shadow_global.bas`

```bas
' proc_shadow_global: a local may shadow a global of the same name
Dim x As Integer = 1
Sub Local1()
    Dim x As Integer = 50
    x += 1
    Print "local"; x
End Sub
Local1
Print "global"; x
```

File: `internal/wasbas/testdata/conformance/proc_shadow_global.out`

```text
local 51
global 1
```

File: `internal/wasbas/testdata/conformance/proc_zero_arg.bas`

```bas
' proc_zero_arg: zero-parameter functions may be called with or without ()
Function Seven() As Integer
    Return 7
End Function
Function Hello() As String
    Hello = "hello"
End Function
Print Seven
Print Seven() * 2
Print Hello & " " & Hello()
```

File: `internal/wasbas/testdata/conformance/proc_zero_arg.out`

```text
 7
 14
hello hello
```

File: `internal/wasbas/testdata/conformance/proc_hanoi.bas`

```bas
' proc_hanoi: recursive Towers of Hanoi; counts the moves and prints the first three of each run
Dim moves As Long
Sub Hanoi(n As Integer, src As String, dst As String, via As String)
    If n = 0 Then Exit Sub
    Hanoi n - 1, src, via, dst
    moves += 1
    If moves <= 3 Then Print "move "; src; "->"; dst
    Hanoi n - 1, via, dst, src
End Sub
Hanoi 3, "A", "C", "B"
Print moves
moves = 0
Hanoi 10, "A", "C", "B"
Print moves
```

File: `internal/wasbas/testdata/conformance/proc_hanoi.out`

```text
move A->C
move A->B
move C->B
 7
move A->B
move A->C
move B->C
 1023
```

File: `internal/wasbas/testdata/conformance/proc_string_recursion.bas`

```bas
' proc_string_recursion: recursive functions on strings
Function Rev(s As String) As String
    If Len(s) <= 1 Then Return s
    Return Rev(Mid(s, 2)) & Left(s, 1)
End Function
Function Pal(s As String) As Boolean
    Return s = Rev(s)
End Function
Print Rev("recursion")
Print Pal("level"); Pal("levels")
```

File: `internal/wasbas/testdata/conformance/proc_string_recursion.out`

```text
noisrucer
TrueFalse
```

File: `internal/wasbas/testdata/conformance/proc_byref_types.bas`

```bas
' proc_byref_types: ByRef for Long, Double, Boolean and String parameters at once
Sub Update(ByRef pl As Long, ByRef pd As Double, ByRef pb As Boolean, ByRef ps As String)
    pl = pl * 1000000
    pd = pd / 4
    pb = Not pb
    ps = ps & "!"
End Sub
Dim l As Long = 5000
Dim d As Double = 1
Dim b As Boolean
Dim s As String = "hey"
Update l, d, b, s
Print l; d; b; s
```

File: `internal/wasbas/testdata/conformance/proc_byref_types.out`

```text
 5000000000 0.25Truehey!
```

File: `internal/wasbas/testdata/conformance/proc_nested_calls.bas`

```bas
' proc_nested_calls: calls as arguments are evaluated left to right
Dim trace As String
Function T(v As Integer) As Integer
    trace = trace & v
    Return v
End Function
Function Add3(a As Integer, b As Integer, c As Integer) As Integer
    Return a + b + c
End Function
Print Add3(T(1), T(2), Add3(T(3), T(4), T(5)))
Print trace
```

File: `internal/wasbas/testdata/conformance/proc_nested_calls.out`

```text
 15
12345
```

- [ ] **Step 2: Run the corpus lint**

Run: `go test ./internal/wasbas/conformance/ -run '(?i)corpus' -count=1 -v`
Expected: `--- PASS: TestCorpusLint`, then `ok  	aurago/internal/wasbas/conformance`.

- [ ] **Step 3: Commit**

Run from the repo root: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` (re-run while `partial: true` or `truncated: true`). This task changes no Go symbols.
Then run:
```
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): conformance corpus proc_ cases" -- internal/wasbas/testdata/conformance/proc_sub_basic.bas internal/wasbas/testdata/conformance/proc_sub_basic.out internal/wasbas/testdata/conformance/proc_function_return.bas internal/wasbas/testdata/conformance/proc_function_return.out internal/wasbas/testdata/conformance/proc_function_name_assign.bas internal/wasbas/testdata/conformance/proc_function_name_assign.out internal/wasbas/testdata/conformance/proc_byval_default.bas internal/wasbas/testdata/conformance/proc_byval_default.out internal/wasbas/testdata/conformance/proc_byref_basic.bas internal/wasbas/testdata/conformance/proc_byref_basic.out internal/wasbas/testdata/conformance/proc_byref_element.bas internal/wasbas/testdata/conformance/proc_byref_element.out internal/wasbas/testdata/conformance/proc_byref_copyout.bas internal/wasbas/testdata/conformance/proc_byref_copyout.out internal/wasbas/testdata/conformance/proc_byref_temp.bas internal/wasbas/testdata/conformance/proc_byref_temp.out internal/wasbas/testdata/conformance/proc_optional.bas internal/wasbas/testdata/conformance/proc_optional.out internal/wasbas/testdata/conformance/proc_recursion_fact.bas internal/wasbas/testdata/conformance/proc_recursion_fact.out internal/wasbas/testdata/conformance/proc_recursion_fib.bas internal/wasbas/testdata/conformance/proc_recursion_fib.out internal/wasbas/testdata/conformance/proc_mutual_recursion.bas internal/wasbas/testdata/conformance/proc_mutual_recursion.out internal/wasbas/testdata/conformance/proc_exit_sub_function.bas internal/wasbas/testdata/conformance/proc_exit_sub_function.out internal/wasbas/testdata/conformance/proc_return_in_sub.bas internal/wasbas/testdata/conformance/proc_return_in_sub.out internal/wasbas/testdata/conformance/proc_static.bas internal/wasbas/testdata/conformance/proc_static.out internal/wasbas/testdata/conformance/proc_globals.bas internal/wasbas/testdata/conformance/proc_globals.out internal/wasbas/testdata/conformance/proc_shadow_global.bas internal/wasbas/testdata/conformance/proc_shadow_global.out internal/wasbas/testdata/conformance/proc_zero_arg.bas internal/wasbas/testdata/conformance/proc_zero_arg.out internal/wasbas/testdata/conformance/proc_hanoi.bas internal/wasbas/testdata/conformance/proc_hanoi.out internal/wasbas/testdata/conformance/proc_string_recursion.bas internal/wasbas/testdata/conformance/proc_string_recursion.out internal/wasbas/testdata/conformance/proc_byref_types.bas internal/wasbas/testdata/conformance/proc_byref_types.out internal/wasbas/testdata/conformance/proc_nested_calls.bas internal/wasbas/testdata/conformance/proc_nested_calls.out
```
Expected: one commit listing the 44 files.

---

### Task E7: `arr_` cases (17 programs)

The cases cover fixed arrays with runtime and negative bounds, multi-dimensional arrays (row-major, ranks 2 and 3), dynamic arrays (P0-8: unallocated means `0 To -1`), `ReDim` with and without `Preserve` (including a changed lower bound and a rank-2 Preserve), `Erase`, array parameters, defaults, and arrays declared in loops.

**Files:** Create the files listed in Step 1, all under `internal/wasbas/testdata/conformance/`.

- [ ] **Step 1: Write the case files**

File: `internal/wasbas/testdata/conformance/arr_basic.bas`

```bas
' arr_basic: Dim a(5) covers 0 To 5 and starts zeroed
Dim a(5) As Integer
Dim i As Integer
Print a(3)
For i = 0 To 5
    a(i) = i * i
Next
For i = 0 To 5
    Print a(i);
Next
Print
Print LBound(a); UBound(a)
```

File: `internal/wasbas/testdata/conformance/arr_basic.out`

```text
 0
 0 1 4 9 16 25
 0 5
```

File: `internal/wasbas/testdata/conformance/arr_bounds_to.bas`

```bas
' arr_bounds_to: explicit lower bounds, including negative ones
Dim a(1 To 5) As Integer
Dim b(-2 To 2) As String
Dim i As Integer
For i = -2 To 2
    b(i) = "b" & i
Next
Print LBound(a); UBound(a)
Print LBound(b); UBound(b)
Print b(-2); b(0); b(2)
```

File: `internal/wasbas/testdata/conformance/arr_bounds_to.out`

```text
 1 5
-2 2
b-2b0b2
```

File: `internal/wasbas/testdata/conformance/arr_2d.bas`

```bas
' arr_2d: a two-dimensional array with LBound/UBound per dimension
Dim m(2, 3) As Integer
Dim r As Integer
Dim c As Integer
For r = 0 To 2
    For c = 0 To 3
        m(r, c) = r * 10 + c
    Next
Next
For r = 0 To 2
    For c = 0 To 3
        Print m(r, c);
    Next
    Print
Next
Print UBound(m, 1); UBound(m, 2); LBound(m, 2)
```

File: `internal/wasbas/testdata/conformance/arr_2d.out`

```text
 0 1 2 3
 10 11 12 13
 20 21 22 23
 2 3 0
```

File: `internal/wasbas/testdata/conformance/arr_3d.bas`

```bas
' arr_3d: a three-dimensional Long array with mixed bounds
Dim cube(1 To 2, 0 To 2, 3) As Long
Dim i As Integer, j As Integer, k As Integer
Dim total As Long
For i = 1 To 2
    For j = 0 To 2
        For k = 0 To 3
            cube(i, j, k) = i * 100 + j * 10 + k
            total += cube(i, j, k)
        Next
    Next
Next
Print total
Print cube(2, 1, 3)
Print UBound(cube, 3); LBound(cube, 1)
```

File: `internal/wasbas/testdata/conformance/arr_3d.out`

```text
 3876
 213
 3 1
```

File: `internal/wasbas/testdata/conformance/arr_dynamic.bas`

```bas
' arr_dynamic: an unallocated dynamic array is 0 To -1 until ReDim allocates it; ReDim zeroes it
Dim a() As Integer
Print LBound(a); UBound(a)
ReDim a(3)
Print LBound(a); UBound(a); a(3)
a(3) = 7
ReDim a(1 To 2)
Print LBound(a); UBound(a); a(2)
```

File: `internal/wasbas/testdata/conformance/arr_dynamic.out`

```text
 0-1
 0 3 0
 1 2 0
```

File: `internal/wasbas/testdata/conformance/arr_redim_preserve.bas`

```bas
' arr_redim_preserve: ReDim Preserve keeps the values in the common index range, also when the lower bound moves
Dim a() As Integer
Dim i As Integer
ReDim a(1 To 3)
For i = 1 To 3
    a(i) = i * 10
Next
ReDim Preserve a(1 To 5)
For i = 1 To 5
    Print a(i);
Next
Print
ReDim Preserve a(2 To 4)
For i = 2 To 4
    Print a(i);
Next
Print
ReDim Preserve a(1)
Print UBound(a); a(0); a(1)
```

File: `internal/wasbas/testdata/conformance/arr_redim_preserve.out`

```text
 10 20 30 0 0
 20 30 0
 1 0 0
```

File: `internal/wasbas/testdata/conformance/arr_redim_preserve_2d.bas`

```bas
' arr_redim_preserve_2d: ReDim Preserve of a two-dimensional array keeps elements by index
Dim m(,) As Integer
Dim r As Integer, c As Integer
ReDim m(1, 1)
For r = 0 To 1
    For c = 0 To 1
        m(r, c) = (r + 1) * 10 + c + 1
    Next
Next
ReDim Preserve m(2, 2)
For r = 0 To 2
    For c = 0 To 2
        Print m(r, c);
    Next
    Print
Next
```

File: `internal/wasbas/testdata/conformance/arr_redim_preserve_2d.out`

```text
 11 12 0
 21 22 0
 0 0 0
```

File: `internal/wasbas/testdata/conformance/arr_strings.bas`

```bas
' arr_strings: String array elements start as empty strings
Dim names(3) As String
Dim i As Integer
Dim s As String
names(1) = "Ann"
names(3) = "Cy"
For i = 0 To 3
    s = s & "[" & names(i) & "]"
Next
Print s
Print Len(names(0))
```

File: `internal/wasbas/testdata/conformance/arr_strings.out`

```text
[][Ann][][Cy]
 0
```

File: `internal/wasbas/testdata/conformance/arr_param.bas`

```bas
' arr_param: arrays are passed to procedures by reference
Sub Fill(a() As Integer, v As Integer)
    Dim i As Integer
    For i = LBound(a) To UBound(a)
        a(i) = v + i
    Next
End Sub
Function Total(a() As Integer) As Long
    Dim i As Integer
    For i = LBound(a) To UBound(a)
        Total = Total + a(i)
    Next
End Function
Dim nums(1 To 4) As Integer
Fill nums, 10
Print nums(1); nums(4)
Print Total(nums)
```

File: `internal/wasbas/testdata/conformance/arr_param.out`

```text
 11 14
 50
```

File: `internal/wasbas/testdata/conformance/arr_runtime_bounds.bas`

```bas
' arr_runtime_bounds: fixed arrays may have bounds computed at run time
Dim n As Integer = 4
Dim a(n * 2) As Integer
Dim b(n To n + 2) As Double
Print UBound(a)
Print LBound(b); UBound(b)
b(n + 1) = 2.5
Print b(5)
```

File: `internal/wasbas/testdata/conformance/arr_runtime_bounds.out`

```text
 8
 4 6
 2.5
```

File: `internal/wasbas/testdata/conformance/arr_erase.bas`

```bas
' arr_erase: Erase releases a dynamic array (UBound -1); ReDim allocates it again, zeroed
Dim a() As Integer
ReDim a(2)
a(1) = 5
Erase a
Print UBound(a)
ReDim a(2)
Print a(1); UBound(a)
```

File: `internal/wasbas/testdata/conformance/arr_erase.out`

```text
-1
 0 2
```

File: `internal/wasbas/testdata/conformance/arr_bubble_sort.bas`

```bas
' arr_bubble_sort: sort eight numbers in place
Dim a(7) As Integer
Dim i As Integer, j As Integer, t As Integer
a(0) = 5: a(1) = 3: a(2) = 8: a(3) = 1: a(4) = 9: a(5) = 2: a(6) = 7: a(7) = 4
For i = 0 To 6
    For j = 0 To 6 - i
        If a(j) > a(j + 1) Then
            t = a(j): a(j) = a(j + 1): a(j + 1) = t
        End If
    Next
Next
For i = 0 To 7
    Print a(i);
Next
Print
```

File: `internal/wasbas/testdata/conformance/arr_bubble_sort.out`

```text
 1 2 3 4 5 7 8 9
```

File: `internal/wasbas/testdata/conformance/arr_double_avg.bas`

```bas
' arr_double_avg: a Double array, its sum and its average
Dim v(3) As Double
Dim s As Double
Dim i As Integer
v(0) = 1.5: v(1) = 2.25: v(2) = 0.75: v(3) = 3.5
For i = 0 To 3
    s += v(i)
Next
Print s
Print s / 4
```

File: `internal/wasbas/testdata/conformance/arr_double_avg.out`

```text
 8
 2
```

File: `internal/wasbas/testdata/conformance/arr_boolean.bas`

```bas
' arr_boolean: Boolean arrays start False; a sieve of the primes below 30
Dim composite(29) As Boolean
Dim i As Integer, j As Integer
For i = 2 To 29
    If Not composite(i) Then
        Print i;
        For j = i * i To 29 Step i
            composite(j) = True
        Next
    End If
Next
Print
```

File: `internal/wasbas/testdata/conformance/arr_boolean.out`

```text
 2 3 5 7 11 13 17 19 23 29
```

File: `internal/wasbas/testdata/conformance/arr_dim_in_loop.bas`

```bas
' arr_dim_in_loop: an array declared in a loop body is fresh on every iteration
Dim k As Integer
For k = 1 To 3
    Dim tmp(2) As Integer
    tmp(k - 1) += k
    Print tmp(0); tmp(1); tmp(2)
Next
```

File: `internal/wasbas/testdata/conformance/arr_dim_in_loop.out`

```text
 1 0 0
 0 2 0
 0 0 3
```

File: `internal/wasbas/testdata/conformance/arr_matrix_mult.bas`

```bas
' arr_matrix_mult: multiply two 2x2 matrices
Dim a(1, 1) As Integer, b(1, 1) As Integer, c(1, 1) As Integer
Dim i As Integer, j As Integer, k As Integer
a(0, 0) = 1: a(0, 1) = 2: a(1, 0) = 3: a(1, 1) = 4
b(0, 0) = 5: b(0, 1) = 6: b(1, 0) = 7: b(1, 1) = 8
For i = 0 To 1
    For j = 0 To 1
        For k = 0 To 1
            c(i, j) += a(i, k) * b(k, j)
        Next
    Next
Next
Print c(0, 0); c(0, 1)
Print c(1, 0); c(1, 1)
```

File: `internal/wasbas/testdata/conformance/arr_matrix_mult.out`

```text
 19 22
 43 50
```

File: `internal/wasbas/testdata/conformance/arr_ubound_dims.bas`

```bas
' arr_ubound_dims: LBound and UBound of every dimension, before and after ReDim of a rank-2 dynamic array
Dim g(,) As String
Print UBound(g, 1); UBound(g, 2)
ReDim g(1 To 3, -1 To 1)
Print LBound(g); UBound(g); LBound(g, 2); UBound(g, 2)
g(3, -1) = "corner"
Print g(3, -1); Len(g(1, 0))
```

File: `internal/wasbas/testdata/conformance/arr_ubound_dims.out`

```text
-1-1
 1 3-1 1
corner 0
```

- [ ] **Step 2: Run the corpus lint**

Run: `go test ./internal/wasbas/conformance/ -run '(?i)corpus' -count=1 -v`
Expected: `--- PASS: TestCorpusLint`, then `ok  	aurago/internal/wasbas/conformance`.

- [ ] **Step 3: Commit**

Run from the repo root: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` (re-run while `partial: true` or `truncated: true`). This task changes no Go symbols.
Then run:
```
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): conformance corpus arr_ cases" -- internal/wasbas/testdata/conformance/arr_basic.bas internal/wasbas/testdata/conformance/arr_basic.out internal/wasbas/testdata/conformance/arr_bounds_to.bas internal/wasbas/testdata/conformance/arr_bounds_to.out internal/wasbas/testdata/conformance/arr_2d.bas internal/wasbas/testdata/conformance/arr_2d.out internal/wasbas/testdata/conformance/arr_3d.bas internal/wasbas/testdata/conformance/arr_3d.out internal/wasbas/testdata/conformance/arr_dynamic.bas internal/wasbas/testdata/conformance/arr_dynamic.out internal/wasbas/testdata/conformance/arr_redim_preserve.bas internal/wasbas/testdata/conformance/arr_redim_preserve.out internal/wasbas/testdata/conformance/arr_redim_preserve_2d.bas internal/wasbas/testdata/conformance/arr_redim_preserve_2d.out internal/wasbas/testdata/conformance/arr_strings.bas internal/wasbas/testdata/conformance/arr_strings.out internal/wasbas/testdata/conformance/arr_param.bas internal/wasbas/testdata/conformance/arr_param.out internal/wasbas/testdata/conformance/arr_runtime_bounds.bas internal/wasbas/testdata/conformance/arr_runtime_bounds.out internal/wasbas/testdata/conformance/arr_erase.bas internal/wasbas/testdata/conformance/arr_erase.out internal/wasbas/testdata/conformance/arr_bubble_sort.bas internal/wasbas/testdata/conformance/arr_bubble_sort.out internal/wasbas/testdata/conformance/arr_double_avg.bas internal/wasbas/testdata/conformance/arr_double_avg.out internal/wasbas/testdata/conformance/arr_boolean.bas internal/wasbas/testdata/conformance/arr_boolean.out internal/wasbas/testdata/conformance/arr_dim_in_loop.bas internal/wasbas/testdata/conformance/arr_dim_in_loop.out internal/wasbas/testdata/conformance/arr_matrix_mult.bas internal/wasbas/testdata/conformance/arr_matrix_mult.out internal/wasbas/testdata/conformance/arr_ubound_dims.bas internal/wasbas/testdata/conformance/arr_ubound_dims.out
```
Expected: one commit listing the 34 files.

### Task E8: `type_` cases (13 programs)

The cases cover TYPE defaults and field access, deep copy on assignment (P0-9): nested TYPEs, fixed array fields, and array fields of TYPEs. They also cover ByVal and ByRef TYPE parameters, arrays of TYPEs, a Function that returns a TYPE, globals, and a block-scoped TYPE `Dim`.

**Files:** Create the files listed in Step 1, all under `internal/wasbas/testdata/conformance/`.

- [ ] **Step 1: Write the case files**

File: `internal/wasbas/testdata/conformance/type_basic.bas`

```bas
' type_basic: TYPE fields start at their defaults and are read and written with .
Type Point
    x As Integer
    y As Integer
End Type
Dim p As Point
Print p.x; p.y
p.x = 3
p.y = -4
Print p.x; p.y
Print p.x * p.x + p.y * p.y
```

File: `internal/wasbas/testdata/conformance/type_basic.out`

```text
 0 0
 3-4
 25
```

File: `internal/wasbas/testdata/conformance/type_mixed_fields.bas`

```bas
' type_mixed_fields: fields of every P1 scalar type and their defaults
Type Rec
    i As Integer
    l As Long
    s As Single
    d As Double
    b As Boolean
    t As String
End Type
Dim r As Rec
Print r.i; r.l; r.s; r.d; r.b; "[" & r.t & "]"
r.i = 1: r.l = 5000000000: r.s = 0.5: r.d = 0.25: r.b = True: r.t = "x"
Print r.i; r.l; r.s; r.d; r.b; "[" & r.t & "]"
```

File: `internal/wasbas/testdata/conformance/type_mixed_fields.out`

```text
 0 0 0 0False[]
 1 5000000000 0.5 0.25True[x]
```

File: `internal/wasbas/testdata/conformance/type_copy.bas`

```bas
' type_copy: assigning a TYPE copies it; later changes do not affect the copy
Type Point
    x As Integer
    y As Integer
End Type
Dim a As Point
Dim b As Point
a.x = 1: a.y = 2
b = a
b.x = 10
Print a.x; a.y
Print b.x; b.y
a = b
a.y = 99
Print b.y; a.y
```

File: `internal/wasbas/testdata/conformance/type_copy.out`

```text
 1 2
 10 2
 2 99
```

File: `internal/wasbas/testdata/conformance/type_nested.bas`

```bas
' type_nested: a TYPE that contains TYPEs is copied deeply
Type Point
    x As Integer
    y As Integer
End Type
Type Rect
    tl As Point
    br As Point
    name As String
End Type
Dim r As Rect
Dim s As Rect
r.tl.x = 1: r.tl.y = 2: r.br.x = 5: r.br.y = 7: r.name = "box"
s = r
s.br.x = 50
s.name = "copy"
Print r.br.x; " "; r.name
Print s.br.x; " "; s.name
Print (r.br.x - r.tl.x) * (r.br.y - r.tl.y)
```

File: `internal/wasbas/testdata/conformance/type_nested.out`

```text
 5 box
 50 copy
 20
```

File: `internal/wasbas/testdata/conformance/type_array_field.bas`

```bas
' type_array_field: a fixed array field is part of the value and is copied element by element
Type Board
    cells(1 To 3) As Integer
    owner As String
End Type
Dim a As Board
Dim b As Board
Dim i As Integer
For i = 1 To 3
    a.cells(i) = i * 11
Next
a.owner = "ann"
b = a
b.cells(2) = 0
Print a.cells(1); a.cells(2); a.cells(3); " "; a.owner
Print b.cells(1); b.cells(2); b.cells(3); " "; b.owner
Print LBound(a.cells); UBound(a.cells)
```

File: `internal/wasbas/testdata/conformance/type_array_field.out`

```text
 11 22 33 ann
 11 0 33 ann
 1 3
```

File: `internal/wasbas/testdata/conformance/type_byval_param.bas`

```bas
' type_byval_param: a ByVal TYPE parameter is a copy, so the caller's value is unchanged
Type Point
    x As Integer
    y As Integer
End Type
Sub Move(p As Point)
    p.x += 100
    Print "inside"; p.x
End Sub
Function SumOf(p As Point) As Integer
    Return p.x + p.y
End Function
Dim q As Point
q.x = 1: q.y = 2
Move q
Print "outside"; q.x
Print SumOf(q)
```

File: `internal/wasbas/testdata/conformance/type_byval_param.out`

```text
inside 101
outside 1
 3
```

File: `internal/wasbas/testdata/conformance/type_byref_param.bas`

```bas
' type_byref_param: a ByRef TYPE parameter passes the struct itself
Type Counter
    n As Integer
    label As String
End Type
Sub Bump(ByRef c As Counter)
    c.n += 1
    c.label = c.label & "+"
End Sub
Dim k As Counter
k.label = "k"
Bump k
Bump k
Print k.n; " "; k.label
```

File: `internal/wasbas/testdata/conformance/type_byref_param.out`

```text
 2 k++
```

File: `internal/wasbas/testdata/conformance/type_array_of.bas`

```bas
' type_array_of: an array of TYPE values; each element is its own struct
Type Point
    x As Integer
    y As Integer
End Type
Dim pts(3) As Point
Dim i As Integer
Dim sx As Integer
For i = 0 To 3
    pts(i).x = i
    pts(i).y = i * i
Next
pts(0) = pts(3)
pts(3).x = -1
For i = 0 To 3
    Print pts(i).x; pts(i).y; "|";
Next
Print
For i = 0 To 3
    sx += pts(i).x
Next
Print sx
```

File: `internal/wasbas/testdata/conformance/type_array_of.out`

```text
 3 9| 1 1| 2 4|-1 9|
 5
```

File: `internal/wasbas/testdata/conformance/type_func_return.bas`

```bas
' type_func_return: a Function returns a TYPE value, by Return or through its result variable
Type Point
    x As Double
    y As Double
End Type
Function MakePoint(x As Double, y As Double) As Point
    Dim p As Point
    p.x = x
    p.y = y
    Return p
End Function
Function Mid2(a As Point, b As Point) As Point
    Mid2.x = (a.x + b.x) / 2
    Mid2.y = (a.y + b.y) / 2
End Function
Dim m As Point
m = Mid2(MakePoint(0, 0), MakePoint(3, 5))
Print m.x; m.y
```

File: `internal/wasbas/testdata/conformance/type_func_return.out`

```text
 1.5 2.5
```

File: `internal/wasbas/testdata/conformance/type_global_in_sub.bas`

```bas
' type_global_in_sub: a global TYPE variable is visible and writable in procedures
Type Settings
    volume As Integer
    title As String
End Type
Dim cfg As Settings
Sub Configure()
    cfg.volume = 7
    cfg.title = "Game"
End Sub
Configure
Print cfg.title; cfg.volume
```

File: `internal/wasbas/testdata/conformance/type_global_in_sub.out`

```text
Game 7
```

File: `internal/wasbas/testdata/conformance/type_array_field_of_type.bas`

```bas
' type_array_field_of_type: a fixed array field whose elements are TYPEs is copied deeply
Type Point
    x As Integer
    y As Integer
End Type
Type Path
    pts(2) As Point
    count As Integer
End Type
Dim a As Path
Dim b As Path
Dim i As Integer
For i = 0 To 2
    a.pts(i).x = i + 1
    a.pts(i).y = (i + 1) * 10
Next
a.count = 3
b = a
b.pts(1).y = 0
Print a.pts(1).x; a.pts(1).y; b.pts(1).y; b.count
```

File: `internal/wasbas/testdata/conformance/type_array_field_of_type.out`

```text
 2 20 0 3
```

File: `internal/wasbas/testdata/conformance/type_dim_in_loop.bas`

```bas
' type_dim_in_loop: a TYPE declared in a loop body is re-initialized on every iteration
Type Acc
    total As Integer
End Type
Dim i As Integer
For i = 1 To 3
    Dim a As Acc
    a.total += i
    Print a.total;
Next
Print
```

File: `internal/wasbas/testdata/conformance/type_dim_in_loop.out`

```text
 1 2 3
```

File: `internal/wasbas/testdata/conformance/type_swap.bas`

```bas
' type_swap: swapping two TYPE values through a temporary
Type Card
    rank As Integer
    suit As String
End Type
Dim a As Card
Dim b As Card
Dim t As Card
a.rank = 12: a.suit = "hearts"
b.rank = 1: b.suit = "spades"
t = a
a = b
b = t
Print a.rank; " "; a.suit
Print b.rank; " "; b.suit
```

File: `internal/wasbas/testdata/conformance/type_swap.out`

```text
 1 spades
 12 hearts
```

- [ ] **Step 2: Run the corpus lint**

Run: `go test ./internal/wasbas/conformance/ -run '(?i)corpus' -count=1 -v`
Expected: `--- PASS: TestCorpusLint`, then `ok  	aurago/internal/wasbas/conformance`.

- [ ] **Step 3: Commit**

Run from the repo root: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` (re-run while `partial: true` or `truncated: true`). This task changes no Go symbols.
Then run:
```
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): conformance corpus type_ cases" -- internal/wasbas/testdata/conformance/type_basic.bas internal/wasbas/testdata/conformance/type_basic.out internal/wasbas/testdata/conformance/type_mixed_fields.bas internal/wasbas/testdata/conformance/type_mixed_fields.out internal/wasbas/testdata/conformance/type_copy.bas internal/wasbas/testdata/conformance/type_copy.out internal/wasbas/testdata/conformance/type_nested.bas internal/wasbas/testdata/conformance/type_nested.out internal/wasbas/testdata/conformance/type_array_field.bas internal/wasbas/testdata/conformance/type_array_field.out internal/wasbas/testdata/conformance/type_byval_param.bas internal/wasbas/testdata/conformance/type_byval_param.out internal/wasbas/testdata/conformance/type_byref_param.bas internal/wasbas/testdata/conformance/type_byref_param.out internal/wasbas/testdata/conformance/type_array_of.bas internal/wasbas/testdata/conformance/type_array_of.out internal/wasbas/testdata/conformance/type_func_return.bas internal/wasbas/testdata/conformance/type_func_return.out internal/wasbas/testdata/conformance/type_global_in_sub.bas internal/wasbas/testdata/conformance/type_global_in_sub.out internal/wasbas/testdata/conformance/type_array_field_of_type.bas internal/wasbas/testdata/conformance/type_array_field_of_type.out internal/wasbas/testdata/conformance/type_dim_in_loop.bas internal/wasbas/testdata/conformance/type_dim_in_loop.out internal/wasbas/testdata/conformance/type_swap.bas internal/wasbas/testdata/conformance/type_swap.out
```
Expected: one commit listing the 26 files.

---

### Task E9: `io_`, `data_`, `rnd_` and `math_` cases (23 programs: 9 io, 5 data, 4 rnd, 5 math)

The cases cover:
- `Input` prompts, echo and fields (P0-21), `Line Input`, input exhaustion, `InKey` with keys (P0-22), and virtual `Sleep`/`Timer`;
- `Cls`/`Locate`/`Color`/`Width` with `.screen` (§6.5, P0-34), and scrolling;
- DATA rules (P0-20);
- RNG properties only (P0-23);
- exact `Sqr`, and transcendental results only after rounding (P0-5);
- `Min`/`Max`.

A negative argument to a Sub (`Sleep`, `Randomize`) is always written in parentheses, `Sleep (-1)`, so it cannot be parsed as a subtraction.

**Files:** Create the files listed in Step 1, all under `internal/wasbas/testdata/conformance/`.

- [ ] **Step 1: Write the case files**

File: `internal/wasbas/testdata/conformance/io_input_prompt.bas`

```bas
' io_input_prompt: Input prompts (; adds "? ", a comma adds nothing, no prompt prints "? ") and the host echo
Dim name As String
Dim age As Integer
Dim x As Double
Input "Name"; name
Input "Age: ", age
Input x
Print "Hello "; name; ", age"; age; ", x ="; x
```

File: `internal/wasbas/testdata/conformance/io_input_prompt.in`

```text
Bob
42
2.5
```

File: `internal/wasbas/testdata/conformance/io_input_prompt.out`

```text
Name? Bob
Age: 42
? 2.5
Hello Bob, age 42, x = 2.5
```

File: `internal/wasbas/testdata/conformance/io_input_fields.bas`

```bas
' io_input_fields: one Input reads comma-separated fields; quoted fields keep commas; missing fields are "" or 0
Dim a As String
Dim b As Double
Dim c As String
Dim d As Integer
Input a, b, c, d
Print "["; a; "]"; b; "["; c; "]"; d
Input a, b
Print "["; a; "]"; b
Input c
Print "["; c; "]"
```

Space counts in the `.in`:
- line 1: two spaces before `hello`, and one space before the following ` , 7`;
- line 2: two leading spaces before `x`.

No line ends with a space.

File: `internal/wasbas/testdata/conformance/io_input_fields.in`

```text
"Smith, John", 3.5,  hello world , 7, extra
  x
""
```

Space counts in the `.out`:
- line 1: the echoed `.in` line 1 after `? `;
- line 3: `?`, 3 spaces, `x`.

File: `internal/wasbas/testdata/conformance/io_input_fields.out`

```text
? "Smith, John", 3.5,  hello world , 7, extra
[Smith, John] 3.5[hello world] 7
?   x
[x] 0
? ""
[]
```

File: `internal/wasbas/testdata/conformance/io_line_input.bas`

```bas
' io_line_input: Line Input reads the whole line (commas, quotes, leading spaces); its prompt is printed verbatim
Dim s As String
Line Input "Text: "; s
Print "["; s; "]"
Line Input s
Print Len(s)
```

Line 2 of the `.in` starts with 2 spaces.

File: `internal/wasbas/testdata/conformance/io_line_input.in`

```text
a, "b", c
  lead
```

File: `internal/wasbas/testdata/conformance/io_line_input.out`

```text
Text: a, "b", c
[a, "b", c]
  lead
 6
```

File: `internal/wasbas/testdata/conformance/io_input_exhausted.bas`

```bas
' io_input_exhausted: asking for a line after the last input line stops the run with input_exhausted
' expect-stop: input_exhausted
Dim s As String
Dim total As Integer
Do
    Print "line"
    Line Input s
    total += CInt(Val(s))
    Print "total"; total
Loop
```

File: `internal/wasbas/testdata/conformance/io_input_exhausted.in`

```text
3
4
```

File: `internal/wasbas/testdata/conformance/io_input_exhausted.out`

```text
line
3
total 3
line
4
total 7
line
```

File: `internal/wasbas/testdata/conformance/io_inkey.bas`

```bas
' io_inkey: InKey returns the queued keys one code unit at a time, then ""
' wasbas: keys=ab c
Dim k As String
Dim i As Integer
For i = 1 To 5
    k = InKey
    Print i; "["; k; "]"
Next
Print "[" & InKey$() & "]"
```

File: `internal/wasbas/testdata/conformance/io_inkey.out`

```text
 1[a]
 2[b]
 3[ ]
 4[c]
 5[]
[]
```

File: `internal/wasbas/testdata/conformance/io_sleep_timer.bas`

```bas
' io_sleep_timer: headless Timer is virtual: it starts at 0 and advances only through Sleep (milliseconds)
Sleep 1500
Print Timer
Sleep 250
Sleep 250
Print Timer
Sleep (-1)
Sleep
Print Timer
Sleep 0
Print Timer * 1000
```

File: `internal/wasbas/testdata/conformance/io_sleep_timer.out`

```text
 1.5
 2
 2
 2000
```

File: `internal/wasbas/testdata/conformance/io_cls_locate.bas`

```bas
' io_cls_locate: Cls and Locate change only the screen, never the stdout stream
Print "gone"
Cls
Print "first"
Locate 3, 5
Print "here"
Locate 2, 3
Print "mid"
Locate , 10
Print "col";
Locate 5
Print "row5"
```

File: `internal/wasbas/testdata/conformance/io_cls_locate.out`

```text
gone
first
here
mid
colrow5
```

Space counts in the `.screen`:
- line 2: 2 spaces, then `mid`;
- line 3: 4 spaces, `here`, 1 space, `col`;
- line 4: empty;
- line 5: 12 spaces, then `row5`.

File: `internal/wasbas/testdata/conformance/io_cls_locate.screen`

```text
first
  mid
    here col

            row5
```

File: `internal/wasbas/testdata/conformance/io_color_width.bas`

```bas
' io_color_width: Color changes no text; Width 40 clears the screen and moves the zone limit to column 40
Print "before"
Color 14, 1
Print "colored"
Color , 0
Width 40
Print "a", "b", "c", "d"
Print "x"
```

Space counts, the same in `.out` and `.screen`: in the `a b c` line, 13 spaces after `a` and 13 spaces after `b`.

File: `internal/wasbas/testdata/conformance/io_color_width.out`

```text
before
colored
a             b             c
d
x
```

File: `internal/wasbas/testdata/conformance/io_color_width.screen`

```text
a             b             c
d
x
```

File: `internal/wasbas/testdata/conformance/io_screen_scroll.bas`

```bas
' io_screen_scroll: printing past row 25 scrolls the screen; the stdout stream keeps every line
Dim i As Integer
For i = 1 To 30
    Print i
Next
```

File: `internal/wasbas/testdata/conformance/io_screen_scroll.out`

```text
 1
 2
 3
 4
 5
 6
 7
 8
 9
 10
 11
 12
 13
 14
 15
 16
 17
 18
 19
 20
 21
 22
 23
 24
 25
 26
 27
 28
 29
 30
```

File: `internal/wasbas/testdata/conformance/io_screen_scroll.screen`

```text
 7
 8
 9
 10
 11
 12
 13
 14
 15
 16
 17
 18
 19
 20
 21
 22
 23
 24
 25
 26
 27
 28
 29
 30
```

File: `internal/wasbas/testdata/conformance/data_read_basic.bas`

```bas
' data_read_basic: Read takes DATA items in order into numeric and string variables
Dim a As Integer
Dim b As Double
Dim s As String
Read a, b, s
Print a; b; " "; s
Read a, s
Print a; " "; s
Data 10, 2.5, "ten"
Data -3, "minus, three"
```

File: `internal/wasbas/testdata/conformance/data_read_basic.out`

```text
 10 2.5 ten
-3 minus, three
```

File: `internal/wasbas/testdata/conformance/data_number_text.bas`

```bas
' data_number_text: reading a DATA number into a String gives its source text as written
Dim s As String
Dim d As Double
Dim i As Integer
For i = 1 To 4
    Read s
    Print "["; s; "]"
Next
Restore
Read d
Print d
Data 1.50, -007, +25, 2.5e1
```

File: `internal/wasbas/testdata/conformance/data_number_text.out`

```text
[1.50]
[-007]
[+25]
[2.5e1]
 1.5
```

File: `internal/wasbas/testdata/conformance/data_restore_label.bas`

```bas
' data_restore_label: Restore without a label goes to the first item; with a label to the first item after it
Dim n As Integer
Dim i As Integer
Restore Second
Read n
Print n
Restore
Read n
Print n
Restore Second
For i = 1 To 3
    Read n
    Print n;
Next
Print
First:
Data 1, 2
Second:
Data 30, 40
Data 50
```

File: `internal/wasbas/testdata/conformance/data_restore_label.out`

```text
 30
 1
 30 40 50
```

File: `internal/wasbas/testdata/conformance/data_loop_sum.bas`

```bas
' data_loop_sum: read a count followed by that many values
Dim count As Integer
Dim v As Double
Dim total As Double
Dim i As Integer
Read count
For i = 1 To count
    Read v
    total += v
Next
Print count; total; total / count
Data 4
Data 0.5, 1.25, 2, 4.25
```

File: `internal/wasbas/testdata/conformance/data_loop_sum.out`

```text
 4 8 2
```

File: `internal/wasbas/testdata/conformance/data_in_sub.bas`

```bas
' data_in_sub: Read and Restore inside a procedure use the one program-wide DATA table
Function NextWord() As String
    Dim w As String
    Read w
    Return w
End Function
Print NextWord(); " "; NextWord()
Restore
Print NextWord()
Data "alpha", "beta"
```

File: `internal/wasbas/testdata/conformance/data_in_sub.out`

```text
alpha beta
alpha
```

File: `internal/wasbas/testdata/conformance/rnd_range.bas`

```bas
' rnd_range: Rnd() is always in [0, 1); Int(Rnd * 6) + 1 hits every die face in 600 throws
Dim i As Integer
Dim bad As Integer
Dim missing As Integer
Dim r As Double
Dim faces(1 To 6) As Integer
For i = 1 To 600
    r = Rnd()
    If r < 0 Or r >= 1 Then bad += 1
    faces(CInt(Int(r * 6)) + 1) += 1
Next
Print "out of range:"; bad
For i = 1 To 6
    If faces(i) = 0 Then missing += 1
Next
Print "missing faces:"; missing
Print "total:"; faces(1) + faces(2) + faces(3) + faces(4) + faces(5) + faces(6)
```

File: `internal/wasbas/testdata/conformance/rnd_range.out`

```text
out of range: 0
missing faces: 0
total: 600
```

File: `internal/wasbas/testdata/conformance/rnd_seed_repeat.bas`

```bas
' rnd_seed_repeat: Randomize with the same seed repeats the sequence; another seed gives another one
Dim a(4) As Double
Dim i As Integer
Dim same As Boolean = True
Randomize 42
For i = 0 To 4
    a(i) = Rnd
Next
Randomize 42
For i = 0 To 4
    If Rnd <> a(i) Then same = False
Next
Print "same:"; same
Randomize 43
Print "differs:"; Rnd <> a(0)
```

File: `internal/wasbas/testdata/conformance/rnd_seed_repeat.out`

```text
same:True
differs:True
```

File: `internal/wasbas/testdata/conformance/rnd_arg_forms.bas`

```bas
' rnd_arg_forms: Rnd(x) with x < 0 reseeds, x = 0 repeats the last value, x > 0 draws the next one
Dim a As Double, b As Double, c As Double, d As Double
a = Rnd(-7)
b = Rnd(-7)
Print "reseed equal:"; a = b
c = Rnd(1)
Print "next differs:"; c <> b
d = Rnd(0)
Print "repeat equal:"; d = c
Randomize (-7)
Print "Randomize -7 = Rnd(-7):"; Rnd() = a
```

File: `internal/wasbas/testdata/conformance/rnd_arg_forms.out`

```text
reseed equal:True
next differs:True
repeat equal:True
Randomize -7 = Rnd(-7):True
```

File: `internal/wasbas/testdata/conformance/rnd_start_seed.bas`

```bas
' rnd_start_seed: the program starts seeded with 0.0; Randomize without an argument seeds from the virtual Timer
Dim first As Double = Rnd()
Dim t As Double
Randomize 0
Print "start = seed 0:"; Rnd() = first
Randomize
Print "timer seed at 0 s:"; Rnd() = first
Sleep 1500
Randomize
t = Rnd()
Randomize 1.5
Print "timer seed at 1.5 s:"; Rnd() = t
```

File: `internal/wasbas/testdata/conformance/rnd_start_seed.out`

```text
start = seed 0:True
timer seed at 0 s:True
timer seed at 1.5 s:True
```

File: `internal/wasbas/testdata/conformance/math_sqr.bas`

```bas
' math_sqr: Sqr is the correctly rounded IEEE square root
Print Sqr(16)
Print Sqr(2)
Print Sqr(0.25)
Print Sqr(0)
Print Sqr(1024)
Print Sqr(2) * Sqr(2) = 2
```

File: `internal/wasbas/testdata/conformance/math_sqr.out`

```text
 4
 1.4142135623730951
 0.5
 0
 32
False
```

File: `internal/wasbas/testdata/conformance/math_trig_rounded.bas`

```bas
' math_trig_rounded: Sin, Cos, Tan and Atn printed only after rounding, far from a rounding boundary
Print Int(Sin(1) * 1000000 + 0.5)
Print Int(Cos(1) * 1000000 + 0.5)
Print Int(Tan(1) * 1000000 + 0.5)
Print Int(Atn(1) * 4 * 10000 + 0.5)
Print Int(Sin(0) * 1000 + 0.5); Int(Cos(0) * 1000 + 0.5)
```

File: `internal/wasbas/testdata/conformance/math_trig_rounded.out`

```text
 841471
 540302
 1557408
 31416
 0 1000
```

File: `internal/wasbas/testdata/conformance/math_exp_log.bas`

```bas
' math_exp_log: Exp, Log and a non-integer ^ printed only after rounding, far from a rounding boundary
Print Int(Exp(1) * 1000000 + 0.5)
Print Int(Log(10) * 1000000 + 0.5)
Print Int(Exp(Log(5)) * 1000 + 0.5)
Print Int(2 ^ 0.5 * 1000 + 0.5)
Print Int(Log(Exp(2)) * 100 + 0.5)
```

File: `internal/wasbas/testdata/conformance/math_exp_log.out`

```text
 2718282
 2302585
 5000
 1414
 200
```

File: `internal/wasbas/testdata/conformance/math_min_max.bas`

```bas
' math_min_max: Min and Max for the Integer, Long, Double and Single overloads
Dim a As Long = 5000000000
Dim b As Long = 4000000000
Dim s As Single = 0.5
Dim t As Single = 0.25
Print Min(3, 5); Max(3, 5)
Print Min(-2, -7); Max(-2, -7)
Print Min(a, b); Max(a, b)
Print Min(2.5, 1.5); Max(2.5, 1.5)
Print Min(s, t); Max(s, t)
```

File: `internal/wasbas/testdata/conformance/math_min_max.out`

```text
 3 5
-7-2
 4000000000 5000000000
 1.5 2.5
 0.25 0.5
```

File: `internal/wasbas/testdata/conformance/math_sqr_exact.bas`

```bas
' math_sqr_exact: Sqr of exact squares and an integer square root via Int and CLng
Dim x As Integer
Dim n As Long = 1000000
Dim r As Long
For x = 1 To 5
    Print Sqr(x * x * 9);
Next
Print
r = CLng(Int(Sqr(n)))
Print r; r * r = n
```

File: `internal/wasbas/testdata/conformance/math_sqr_exact.out`

```text
 3 6 9 12 15
 1000True
```

- [ ] **Step 2: Run the corpus lint**

Run: `go test ./internal/wasbas/conformance/ -run '(?i)corpus' -count=1 -v`
Expected: `--- PASS: TestCorpusLint`, then `ok  	aurago/internal/wasbas/conformance`.
Check the noted space counts in `io_input_fields.in/.out`, `io_line_input.in/.out`, `io_cls_locate.screen` and `io_color_width.out/.screen` with `awk '{ print length ": " $0 }' FILE` in Git Bash.

- [ ] **Step 3: Commit**

Run from the repo root: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` (re-run while `partial: true` or `truncated: true`). This task changes no Go symbols.
Then run:
```
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): conformance corpus io_, data_, rnd_ and math_ cases" -- internal/wasbas/testdata/conformance/io_input_prompt.bas internal/wasbas/testdata/conformance/io_input_prompt.in internal/wasbas/testdata/conformance/io_input_prompt.out internal/wasbas/testdata/conformance/io_input_fields.bas internal/wasbas/testdata/conformance/io_input_fields.in internal/wasbas/testdata/conformance/io_input_fields.out internal/wasbas/testdata/conformance/io_line_input.bas internal/wasbas/testdata/conformance/io_line_input.in internal/wasbas/testdata/conformance/io_line_input.out internal/wasbas/testdata/conformance/io_input_exhausted.bas internal/wasbas/testdata/conformance/io_input_exhausted.in internal/wasbas/testdata/conformance/io_input_exhausted.out internal/wasbas/testdata/conformance/io_inkey.bas internal/wasbas/testdata/conformance/io_inkey.out internal/wasbas/testdata/conformance/io_sleep_timer.bas internal/wasbas/testdata/conformance/io_sleep_timer.out internal/wasbas/testdata/conformance/io_cls_locate.bas internal/wasbas/testdata/conformance/io_cls_locate.out internal/wasbas/testdata/conformance/io_cls_locate.screen internal/wasbas/testdata/conformance/io_color_width.bas internal/wasbas/testdata/conformance/io_color_width.out internal/wasbas/testdata/conformance/io_color_width.screen internal/wasbas/testdata/conformance/io_screen_scroll.bas internal/wasbas/testdata/conformance/io_screen_scroll.out internal/wasbas/testdata/conformance/io_screen_scroll.screen internal/wasbas/testdata/conformance/data_read_basic.bas internal/wasbas/testdata/conformance/data_read_basic.out internal/wasbas/testdata/conformance/data_number_text.bas internal/wasbas/testdata/conformance/data_number_text.out internal/wasbas/testdata/conformance/data_restore_label.bas internal/wasbas/testdata/conformance/data_restore_label.out internal/wasbas/testdata/conformance/data_loop_sum.bas internal/wasbas/testdata/conformance/data_loop_sum.out internal/wasbas/testdata/conformance/data_in_sub.bas internal/wasbas/testdata/conformance/data_in_sub.out internal/wasbas/testdata/conformance/rnd_range.bas internal/wasbas/testdata/conformance/rnd_range.out internal/wasbas/testdata/conformance/rnd_seed_repeat.bas internal/wasbas/testdata/conformance/rnd_seed_repeat.out internal/wasbas/testdata/conformance/rnd_arg_forms.bas internal/wasbas/testdata/conformance/rnd_arg_forms.out internal/wasbas/testdata/conformance/rnd_start_seed.bas internal/wasbas/testdata/conformance/rnd_start_seed.out internal/wasbas/testdata/conformance/math_sqr.bas internal/wasbas/testdata/conformance/math_sqr.out internal/wasbas/testdata/conformance/math_trig_rounded.bas internal/wasbas/testdata/conformance/math_trig_rounded.out internal/wasbas/testdata/conformance/math_exp_log.bas internal/wasbas/testdata/conformance/math_exp_log.out internal/wasbas/testdata/conformance/math_min_max.bas internal/wasbas/testdata/conformance/math_min_max.out internal/wasbas/testdata/conformance/math_sqr_exact.bas internal/wasbas/testdata/conformance/math_sqr_exact.out
```
Expected: one commit listing the 53 files.

---

### Task E10: `err_` and `yield_` cases (22 err + 5 yield programs; with E1's two endless cases, 29 in the group)

**`err_` cases:**
- Each raises one runtime error that P1 can raise (4, 5, 6, 9, 11, 13; never 7 or 28), from a single-line statement whose line is in the `' expect-error:` header.
- The stdout printed before the error is the `.out`.
- Line numbers count every line of the file, including the header comments.

**`yield_` cases:**
- They are finite and keep values live across suspensions:
  - Sleep in loops;
  - Input;
  - a call chain with locals of every type, TYPEs and arrays;
  - recursion;
  - a long pure loop that is sliced by fuel.
- Under L2-IDE chaos they suspend often, so they test the resumable transform (P0-32, §5.4).

**Files:** Create the files listed in Step 1, all under `internal/wasbas/testdata/conformance/`.

- [ ] **Step 1: Write the case files**

File: `internal/wasbas/testdata/conformance/err_div_zero.bas`

```bas
' err_div_zero: / by zero gives Inf, \ by zero raises error 11 at its statement
' expect-error: 11 @ 6
Dim z As Integer
Print "before"
Print 10 / z
Print 10 \ z
Print "after"
```

File: `internal/wasbas/testdata/conformance/err_div_zero.out`

```text
before
 Inf
```

File: `internal/wasbas/testdata/conformance/err_mod_zero.bas`

```bas
' err_mod_zero: Mod by zero raises error 11, also with Long operands
' expect-error: 11 @ 7
Dim a As Long = 7
Dim b As Long = 0
Print a Mod 2
b = b * 3
Print a Mod b
```

File: `internal/wasbas/testdata/conformance/err_mod_zero.out`

```text
 1
```

File: `internal/wasbas/testdata/conformance/err_intdiv_rounded_zero.bas`

```bas
' err_intdiv_rounded_zero: float operands of \ are rounded first, so 0.4 becomes a zero divisor
' expect-error: 11 @ 6
Dim x As Double = 5
Dim y As Double = 0.4
Print x \ 0.6
Print x \ y
```

File: `internal/wasbas/testdata/conformance/err_intdiv_rounded_zero.out`

```text
 5
```

File: `internal/wasbas/testdata/conformance/err_subscript.bas`

```bas
' err_subscript: an index past the upper bound raises error 9
' expect-error: 9 @ 7
Dim a(10) As Integer
a(10) = 1
a(0) = 2
Print a(0) + a(10)
a(11) = 3
```

File: `internal/wasbas/testdata/conformance/err_subscript.out`

```text
 3
```

File: `internal/wasbas/testdata/conformance/err_subscript_2d.bas`

```bas
' err_subscript_2d: each dimension is checked, even when the flat element index would be in range
' expect-error: 9 @ 6
Dim m(2, 3) As Integer
m(2, 3) = 5
Print m(2, 3)
Print m(1, 4)
```

File: `internal/wasbas/testdata/conformance/err_subscript_2d.out`

```text
 5
```

File: `internal/wasbas/testdata/conformance/err_unallocated.bas`

```bas
' err_unallocated: any access to an unallocated dynamic array raises error 9
' expect-error: 9 @ 5
Dim a() As Integer
Print UBound(a)
a(0) = 1
```

File: `internal/wasbas/testdata/conformance/err_unallocated.out`

```text
-1
```

File: `internal/wasbas/testdata/conformance/err_ubound_dim.bas`

```bas
' err_ubound_dim: LBound/UBound with a dimension outside 1..rank raise error 9
' expect-error: 9 @ 6
Dim a(4) As Integer
Dim d As Integer = 1
Print UBound(a, d)
Print UBound(a, d + 1)
```

File: `internal/wasbas/testdata/conformance/err_ubound_dim.out`

```text
 4
```

File: `internal/wasbas/testdata/conformance/err_mid_start.bas`

```bas
' err_mid_start: Mid with a start below 1 raises error 5
' expect-error: 5 @ 6
Dim s As String = "abc"
Dim p As Integer = 1
Print Mid(s, p)
Print Mid(s, p - 1)
```

File: `internal/wasbas/testdata/conformance/err_mid_start.out`

```text
abc
```

File: `internal/wasbas/testdata/conformance/err_chr_range.bas`

```bas
' err_chr_range: Chr outside 0..65535 raises error 5
' expect-error: 5 @ 6
Dim c As Integer = 65535
Print Len(Chr(c))
c = c + 1
Print Chr(c)
```

File: `internal/wasbas/testdata/conformance/err_chr_range.out`

```text
 1
```

File: `internal/wasbas/testdata/conformance/err_asc_empty.bas`

```bas
' err_asc_empty: Asc of an empty string raises error 5
' expect-error: 5 @ 5
Dim s As String = "x"
Print Asc(s)
Print Asc(Mid(s, 2))
```

File: `internal/wasbas/testdata/conformance/err_asc_empty.out`

```text
 120
```

File: `internal/wasbas/testdata/conformance/err_left_negative.bas`

```bas
' err_left_negative: a negative length for Left, Right or Space raises error 5; zero is fine
' expect-error: 5 @ 6
Dim n As Integer = 0
Print "[" & Left("abc", n) & Space(n) & "]"
n = n - 1
Print Right("abc", n)
```

File: `internal/wasbas/testdata/conformance/err_left_negative.out`

```text
[]
```

File: `internal/wasbas/testdata/conformance/err_cint_overflow.bas`

```bas
' err_cint_overflow: CInt is valid below 2147483647.5; that value itself raises error 6
' expect-error: 6 @ 6
Dim d As Double = 2147483647.25
Print CInt(d)
d = 2147483647.5
Print CInt(d)
```

File: `internal/wasbas/testdata/conformance/err_cint_overflow.out`

```text
 2147483647
```

File: `internal/wasbas/testdata/conformance/err_clng_narrow.bas`

```bas
' err_clng_narrow: CInt of a Long outside the Integer range raises error 6
' expect-error: 6 @ 6
Dim l As Long = 2147483647
Print CInt(l)
l = l + 1
Print CInt(l)
```

File: `internal/wasbas/testdata/conformance/err_clng_narrow.out`

```text
 2147483647
```

File: `internal/wasbas/testdata/conformance/err_checked_add.bas`

```bas
' err_checked_add: under Option Checked On an Integer overflow raises error 6
' expect-error: 6 @ 7
Option Checked On
Dim a As Integer = 2147483646
a = a + 1
Print a
a = a + 1
Print "never"
```

File: `internal/wasbas/testdata/conformance/err_checked_add.out`

```text
 2147483647
```

File: `internal/wasbas/testdata/conformance/err_checked_in_sub.bas`

```bas
' err_checked_in_sub: a checked Long overflow inside a Sub is reported at the Sub's statement line
' expect-error: 6 @ 6
Option Checked On
Sub Grow(v As Long)
    Print v
    Print v * 10
End Sub
Grow 1
Grow 1000000000000000000
```

File: `internal/wasbas/testdata/conformance/err_checked_in_sub.out`

```text
 1
 10
 1000000000000000000
```

File: `internal/wasbas/testdata/conformance/err_sqr_negative.bas`

```bas
' err_sqr_negative: Sqr of a negative number raises error 5
' expect-error: 5 @ 6
Dim x As Double = 4
Print Sqr(x)
x = -x
Print Sqr(x)
```

File: `internal/wasbas/testdata/conformance/err_sqr_negative.out`

```text
 2
```

File: `internal/wasbas/testdata/conformance/err_log_zero.bas`

```bas
' err_log_zero: Log of zero raises error 5
' expect-error: 5 @ 5
Dim x As Double = 1
Print Int(Log(x) * 1000 + 0.5)
Print Log(x - 1)
```

File: `internal/wasbas/testdata/conformance/err_log_zero.out`

```text
 0
```

File: `internal/wasbas/testdata/conformance/err_data_end.bas`

```bas
' err_data_end: reading past the last DATA item raises error 4
' expect-error: 4 @ 7
Dim n As Integer
Dim i As Integer
For i = 1 To 3
    Print "reading"; i
    Read n
Next
Data 1, 2
```

File: `internal/wasbas/testdata/conformance/err_data_end.out`

```text
reading 1
reading 2
reading 3
```

File: `internal/wasbas/testdata/conformance/err_data_type.bas`

```bas
' err_data_type: reading a quoted DATA string into a numeric variable raises error 13
' expect-error: 13 @ 7
Dim s As String
Dim n As Integer
Read s
Print s
Read n
Data "first", "second"
```

File: `internal/wasbas/testdata/conformance/err_data_type.out`

```text
first
```

File: `internal/wasbas/testdata/conformance/err_locate_range.bas`

```bas
' err_locate_range: Locate outside the 80x25 screen raises error 5
' expect-error: 5 @ 6
Locate 25, 80
Color 15, 0
Print "ok"
Locate 26, 1
```

File: `internal/wasbas/testdata/conformance/err_locate_range.out`

```text
ok
```

File: `internal/wasbas/testdata/conformance/err_color_range.bas`

```bas
' err_color_range: Color outside 0..15 raises error 5
' expect-error: 5 @ 5
Color 0, 15
Print "ok"
Color 16
```

File: `internal/wasbas/testdata/conformance/err_color_range.out`

```text
ok
```

File: `internal/wasbas/testdata/conformance/err_width_value.bas`

```bas
' err_width_value: Width accepts only 40 or 80 columns and 25, 43 or 50 rows
' expect-error: 5 @ 6
Width 80, 50
Width 40
Print "ok"
Width 80, 30
```

File: `internal/wasbas/testdata/conformance/err_width_value.out`

```text
ok
```

File: `internal/wasbas/testdata/conformance/yield_sleep_loop.bas`

```bas
' yield_sleep_loop: a finite loop that sleeps on every pass keeps its String and Double state across suspensions
Dim i As Integer
Dim s As String
Dim d As Double = 0.5
For i = 1 To 5
    s = s & i
    d = d * 2
    Sleep 100
Next
Print s; d; Timer
```

File: `internal/wasbas/testdata/conformance/yield_sleep_loop.out`

```text
12345 16 0.5
```

File: `internal/wasbas/testdata/conformance/yield_input_loop.bas`

```bas
' yield_input_loop: values read by Input survive the suspensions of the later reads
Dim a As Integer, b As Integer, c As Integer
Input a
Input b
Input c
Print a + b + c; a * b * c
```

File: `internal/wasbas/testdata/conformance/yield_input_loop.in`

```text
2
3
4
```

File: `internal/wasbas/testdata/conformance/yield_input_loop.out`

```text
? 2
? 3
? 4
 9 24
```

File: `internal/wasbas/testdata/conformance/yield_nested_frames.bas`

```bas
' yield_nested_frames: Sleep deep in a call chain with live Long, Single, Boolean, TYPE and array locals in each frame
Type Pt
    x As Integer
    y As Integer
End Type
Function Inner(n As Integer, tag As String) As String
    Dim l As Long = 10000000000
    Dim f As Single = 0.25
    Sleep 5
    Return tag & n & "/" & (l + n) & "/" & f
End Function
Function Middle(k As Integer) As String
    Dim p As Pt
    Dim arr(2) As Integer
    Dim b As Boolean = True
    p.x = k: p.y = k * 2
    arr(1) = k * 3
    Dim r As String = Inner(k + 1, "in")
    Return r & "|" & p.x & "," & p.y & "," & arr(1) & "," & b
End Function
Dim i As Integer
For i = 1 To 2
    Print Middle(i)
Next
Print Timer
```

File: `internal/wasbas/testdata/conformance/yield_nested_frames.out`

```text
in2/10000000002/0.25|1,2,3,True
in3/10000000003/0.25|2,4,6,True
 0.01
```

File: `internal/wasbas/testdata/conformance/yield_recursive_sleep.bas`

```bas
' yield_recursive_sleep: recursion with a Sleep at every level resumes each frame correctly
Function Depth(n As Integer) As Integer
    If n = 0 Then Return 0
    Sleep 1
    Dim below As Integer = Depth(n - 1)
    Return below + n
End Function
Print Depth(10)
Print Timer
```

File: `internal/wasbas/testdata/conformance/yield_recursive_sleep.out`

```text
 55
 0.01
```

File: `internal/wasbas/testdata/conformance/yield_fuel_loop.bas`

```bas
' yield_fuel_loop: a long pure loop is sliced by fuel checks and still computes the right sum
Dim i As Long
Dim total As Long
For i = 1 To 50000
    total += i
Next
Print total
```

File: `internal/wasbas/testdata/conformance/yield_fuel_loop.out`

```text
 1250025000
```

- [ ] **Step 2: Run the corpus lint**

Run: `go test ./internal/wasbas/conformance/ -run '(?i)corpus' -count=1 -v`
Expected: `--- PASS: TestCorpusLint`, then `ok  	aurago/internal/wasbas/conformance`. The lint confirms that every `expect-error` line exists and is a code line. Also check by hand that each header line number matches the faulting statement, for example with `grep -n "" FILE`.

- [ ] **Step 3: Commit**

Run from the repo root: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` (re-run while `partial: true` or `truncated: true`). This task changes no Go symbols.
Then run:
```
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): conformance corpus err_ and yield_ cases" -- internal/wasbas/testdata/conformance/err_div_zero.bas internal/wasbas/testdata/conformance/err_div_zero.out internal/wasbas/testdata/conformance/err_mod_zero.bas internal/wasbas/testdata/conformance/err_mod_zero.out internal/wasbas/testdata/conformance/err_intdiv_rounded_zero.bas internal/wasbas/testdata/conformance/err_intdiv_rounded_zero.out internal/wasbas/testdata/conformance/err_subscript.bas internal/wasbas/testdata/conformance/err_subscript.out internal/wasbas/testdata/conformance/err_subscript_2d.bas internal/wasbas/testdata/conformance/err_subscript_2d.out internal/wasbas/testdata/conformance/err_unallocated.bas internal/wasbas/testdata/conformance/err_unallocated.out internal/wasbas/testdata/conformance/err_ubound_dim.bas internal/wasbas/testdata/conformance/err_ubound_dim.out internal/wasbas/testdata/conformance/err_mid_start.bas internal/wasbas/testdata/conformance/err_mid_start.out internal/wasbas/testdata/conformance/err_chr_range.bas internal/wasbas/testdata/conformance/err_chr_range.out internal/wasbas/testdata/conformance/err_asc_empty.bas internal/wasbas/testdata/conformance/err_asc_empty.out internal/wasbas/testdata/conformance/err_left_negative.bas internal/wasbas/testdata/conformance/err_left_negative.out internal/wasbas/testdata/conformance/err_cint_overflow.bas internal/wasbas/testdata/conformance/err_cint_overflow.out internal/wasbas/testdata/conformance/err_clng_narrow.bas internal/wasbas/testdata/conformance/err_clng_narrow.out internal/wasbas/testdata/conformance/err_checked_add.bas internal/wasbas/testdata/conformance/err_checked_add.out internal/wasbas/testdata/conformance/err_checked_in_sub.bas internal/wasbas/testdata/conformance/err_checked_in_sub.out internal/wasbas/testdata/conformance/err_sqr_negative.bas internal/wasbas/testdata/conformance/err_sqr_negative.out internal/wasbas/testdata/conformance/err_log_zero.bas internal/wasbas/testdata/conformance/err_log_zero.out internal/wasbas/testdata/conformance/err_data_end.bas internal/wasbas/testdata/conformance/err_data_end.out internal/wasbas/testdata/conformance/err_data_type.bas internal/wasbas/testdata/conformance/err_data_type.out internal/wasbas/testdata/conformance/err_locate_range.bas internal/wasbas/testdata/conformance/err_locate_range.out internal/wasbas/testdata/conformance/err_color_range.bas internal/wasbas/testdata/conformance/err_color_range.out internal/wasbas/testdata/conformance/err_width_value.bas internal/wasbas/testdata/conformance/err_width_value.out internal/wasbas/testdata/conformance/yield_sleep_loop.bas internal/wasbas/testdata/conformance/yield_sleep_loop.out internal/wasbas/testdata/conformance/yield_input_loop.bas internal/wasbas/testdata/conformance/yield_input_loop.in internal/wasbas/testdata/conformance/yield_input_loop.out internal/wasbas/testdata/conformance/yield_nested_frames.bas internal/wasbas/testdata/conformance/yield_nested_frames.out internal/wasbas/testdata/conformance/yield_recursive_sleep.bas internal/wasbas/testdata/conformance/yield_recursive_sleep.out internal/wasbas/testdata/conformance/yield_fuel_loop.bas internal/wasbas/testdata/conformance/yield_fuel_loop.out
```
Expected: one commit listing the 55 files.

---

### Task E11: Full runner (`run_test.go`) and coverage gates (`coverage_test.go`)

E11 needs D1 (the `compiler` facade) and E1–E10. It runs in Batch 5.

The corpus now has 203 cases:

| Group | Cases |
|---|---|
| fmt | 21 |
| num | 26 |
| str | 25 |
| ctl | 27 |
| proc | 22 |
| arr | 17 |
| type | 13 |
| io/data/rnd/math | 23 |
| err | 22 |
| yield | 7 |

**Files:**
- Create: `internal/wasbas/conformance/coverage_test.go` (imports `builtins` only, plus the stdlib)
- Create: `internal/wasbas/conformance/run_test.go` (imports `compiler`, `interp`, `ir`, `project`, `wasm`, plus the stdlib)

Neither file imports `diag`, `sema` or `ast`, which keeps the test imports exactly as Part 0 §3 lists them. Diagnostics are inspected through their fields and `Severity.String()`.

- [ ] **Step 1: Write the coverage gates**

File: `internal/wasbas/conformance/coverage_test.go`

```go
package conformance

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/builtins"
)

// token is one unit of the coarse BASIC scanner used by the coverage gates.
type token struct {
	kind byte   // 'i' identifier or keyword (lower case), 'n' number, 's' string, 'p' punctuation, 'l' newline
	text string // "" for strings
}

// twoCharOps lists the two-character operators the scanner keeps together.
const twoCharOps = "|<=|>=|<>|+=|-=|*=|/=|\x5c=|^=|&=|"

func isIdentStart(c byte) bool {
	return c == '_' || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c >= 0x80
}

func isIdentChar(c byte) bool {
	return isIdentStart(c) || isDigit(c)
}

func isDigit(c byte) bool {
	return c >= '0' && c <= '9'
}

// scan splits BASIC source into coarse tokens. Comments are dropped, a string
// literal is one 's' token, a block comment is one 'p' token, REM is one
// "rem" token (the rest of its line is dropped), a lone '_' is the
// continuation token, and a '$' after an identifier is dropped.
func scan(src string) []token {
	toks := []token{{'l', "\n"}}
	i := 0
	for i < len(src) {
		c := src[i]
		switch {
		case c == '\n':
			toks = append(toks, token{'l', "\n"})
			i++
		case c == ' ' || c == '\t' || c == '\r':
			i++
		case c == '\'':
			for i < len(src) && src[i] != '\n' {
				i++
			}
		case c == '/' && i+1 < len(src) && src[i+1] == '\'':
			end := strings.Index(src[i+2:], "'/")
			if end < 0 {
				i = len(src)
			} else {
				i += 2 + end + 2
			}
			toks = append(toks, token{'p', "/''/"})
		case c == '"':
			j := i + 1
			for j < len(src) && src[j] != '\n' {
				if src[j] == '"' {
					if j+1 < len(src) && src[j+1] == '"' {
						j += 2
						continue
					}
					break
				}
				j++
			}
			i = j + 1
			toks = append(toks, token{'s', ""})
		case c == '_' && (i+1 >= len(src) || !isIdentChar(src[i+1])):
			toks = append(toks, token{'p', "_"})
			i++
		case isIdentStart(c):
			j := i
			for j < len(src) && isIdentChar(src[j]) {
				j++
			}
			word := strings.ToLower(src[i:j])
			if j < len(src) && src[j] == '$' {
				j++
			}
			i = j
			toks = append(toks, token{'i', word})
			if word == "rem" {
				for i < len(src) && src[i] != '\n' {
					i++
				}
			}
		case isDigit(c) || (c == '.' && i+1 < len(src) && isDigit(src[i+1])):
			j := i + 1
			for j < len(src) {
				d := src[j]
				expSign := (d == '-' || d == '+') && strings.IndexByte("eEdD", src[j-1]) >= 0
				if !isIdentChar(d) && d != '.' && !expSign {
					break
				}
				j++
			}
			toks = append(toks, token{'n', src[i:j]})
			i = j
		case c == '&' && i+2 < len(src) && strings.IndexByte("hHoObB", src[i+1]) >= 0 && isIdentChar(src[i+2]):
			j := i + 2
			for j < len(src) && isIdentChar(src[j]) {
				j++
			}
			toks = append(toks, token{'n', src[i:j]})
			i = j
		default:
			if i+1 < len(src) && strings.Contains(twoCharOps, "|"+src[i:i+2]+"|") {
				toks = append(toks, token{'p', src[i : i+2]})
				i += 2
			} else {
				toks = append(toks, token{'p', src[i : i+1]})
				i++
			}
		}
	}
	return append(toks, token{'l', "\n"})
}

// match reports whether pat occurs as a run of consecutive tokens in toks.
// Pattern elements: "<id>" any identifier or keyword, "<num>" any number,
// "\n" a newline, "<any>" any token except a newline, "<...>" any run of
// tokens without a newline (possibly empty); anything else matches a
// non-string token with exactly that text.
func match(toks []token, pat []string) bool {
	for i := range toks {
		if matchAt(toks, i, pat) {
			return true
		}
	}
	return false
}

func matchAt(toks []token, i int, pat []string) bool {
	if len(pat) == 0 {
		return true
	}
	if pat[0] == "<...>" {
		for j := i; j <= len(toks); j++ {
			if matchAt(toks, j, pat[1:]) {
				return true
			}
			if j < len(toks) && toks[j].kind == 'l' {
				return false
			}
		}
		return false
	}
	if i >= len(toks) {
		return false
	}
	tk := toks[i]
	var ok bool
	switch pat[0] {
	case "<id>":
		ok = tk.kind == 'i'
	case "<num>":
		ok = tk.kind == 'n'
	case "<any>":
		ok = tk.kind != 'l'
	case "\n":
		ok = tk.kind == 'l'
	default:
		ok = tk.kind != 's' && tk.text == pat[0]
	}
	return ok && matchAt(toks, i+1, pat[1:])
}

func wordsAt(toks []token, i int, words []string) bool {
	for k, w := range words {
		if i+k >= len(toks) || toks[i+k].kind == 's' || toks[i+k].text != w {
			return false
		}
	}
	return true
}

// statementStart reports whether toks[i] begins a statement: after a newline,
// ':', Then, Else, or a numeric line label at the start of a line.
func statementStart(toks []token, i int) bool {
	if i == 0 {
		return true
	}
	p := toks[i-1]
	switch {
	case p.kind == 'l', p.kind == 'p' && p.text == ":", p.kind == 'i' && (p.text == "then" || p.text == "else"):
		return true
	case p.kind == 'n':
		return i >= 2 && toks[i-2].kind == 'l'
	}
	return false
}

func endsBlock(next token) bool {
	if next.kind != 'i' {
		return false
	}
	switch next.text {
	case "if", "sub", "function", "select", "type":
		return true
	}
	return false
}

// builtinUsed reports whether any program uses b (by name or alias):
// functions followed by "(" (or anywhere if they have a zero-parameter
// overload), constants anywhere, Subs and special forms at statement start
// (End not followed by If/Sub/Function/Select/Type).
func builtinUsed(b *builtins.Builtin, progs [][]token) bool {
	zeroArg := false
	for _, ov := range b.Overloads {
		if len(ov.Params) == 0 {
			zeroArg = true
		}
	}
	for _, name := range append([]string{b.Name}, b.Aliases...) {
		words := strings.Fields(strings.ToLower(strings.TrimSuffix(name, "$")))
		if len(words) == 0 {
			continue
		}
		for _, toks := range progs {
			for i := range toks {
				if !wordsAt(toks, i, words) {
					continue
				}
				next := token{kind: 'l', text: "\n"}
				if i+len(words) < len(toks) {
					next = toks[i+len(words)]
				}
				switch b.Kind {
				case builtins.FuncKind:
					if zeroArg || next.text == "(" {
						return true
					}
				case builtins.ConstKind:
					return true
				default:
					if statementStart(toks, i) && !(strings.EqualFold(b.Name, "End") && endsBlock(next)) {
						return true
					}
				}
			}
		}
	}
	return false
}

// statementKinds are the P1 statement kinds and syntax forms (Part 0
// section 2) that at least one conformance program must contain.
var statementKinds = []struct {
	name string
	pats [][]string
}{
	{"Dim with As", [][]string{{"dim", "<id>", "as"}}},
	{"Dim with an inferred type", [][]string{{"dim", "<id>", "="}}},
	{"Dim of several names", [][]string{{"dim", "<id>", ",", "<id>", "as"}}},
	{"Dim of a fixed array", [][]string{{"dim", "<id>", "(", "<num>"}}},
	{"Dim of a dynamic array", [][]string{{"dim", "<id>", "(", ")"}}},
	{"Dim of a rank-2 dynamic array", [][]string{{"dim", "<id>", "(", ",", ")"}}},
	{"Dim Shared", [][]string{{"dim", "shared"}}},
	{"Const", [][]string{{"const", "<id>", "="}}},
	{"Const with As", [][]string{{"const", "<id>", "as"}}},
	{"Static", [][]string{{"static"}}},
	{"Option Explicit Off", [][]string{{"option", "explicit", "off"}}},
	{"Option Checked On", [][]string{{"option", "checked", "on"}}},
	{"Option Checked Off", [][]string{{"option", "checked", "off"}}},
	{"ReDim", [][]string{{"redim", "<id>"}}},
	{"ReDim Preserve", [][]string{{"redim", "preserve"}}},
	{"ReDim with To", [][]string{{"redim", "<...>", "to"}}},
	{"Erase", [][]string{{"erase"}}},
	{"Type ... End Type", [][]string{{"end", "type"}}},
	{"field access", [][]string{{"<id>", ".", "<id>"}}},
	{"nested field access", [][]string{{"<id>", ".", "<id>", ".", "<id>"}}},
	{"array field element", [][]string{{"<id>", ".", "<id>", "("}}},
	{"Sub", [][]string{{"\n", "sub", "<id>"}}},
	{"Function", [][]string{{"\n", "function", "<id>"}}},
	{"ByRef", [][]string{{"byref"}}},
	{"ByVal", [][]string{{"byval"}}},
	{"Optional", [][]string{{"optional"}}},
	{"Exit Sub", [][]string{{"exit", "sub"}}},
	{"Exit Function", [][]string{{"exit", "function"}}},
	{"Exit For", [][]string{{"exit", "for"}}},
	{"Exit Do", [][]string{{"exit", "do"}}},
	{"Exit While", [][]string{{"exit", "while"}}},
	{"Exit Select", [][]string{{"exit", "select"}}},
	{"Continue For", [][]string{{"continue", "for"}}},
	{"Continue Do", [][]string{{"continue", "do"}}},
	{"Continue While", [][]string{{"continue", "while"}}},
	{"Return with a value", [][]string{{"return", "<any>"}}},
	{"Return without a value", [][]string{{"return", "\n"}}},
	{"Call", [][]string{{"call", "<id>", "("}}},
	{"Let", [][]string{{"let"}}},
	{"block If", [][]string{{"then", "\n"}}},
	{"ElseIf", [][]string{{"elseif"}}},
	{"block Else", [][]string{{"\n", "else", "\n"}}},
	{"single-line If", [][]string{{"then", "<any>"}}},
	{"single-line If with Else", [][]string{{"then", "<any>", "<...>", "else", "<any>"}}},
	{"Select Case", [][]string{{"select", "case"}}},
	{"Case list", [][]string{{"case", "<...>", ","}}},
	{"Case To", [][]string{{"case", "<...>", "to"}}},
	{"Case Is", [][]string{{"case", "is"}}},
	{"Case Else", [][]string{{"case", "else"}}},
	{"For ... Next", [][]string{{"next"}}},
	{"For with Step", [][]string{{"step"}}},
	{"Next with a variable", [][]string{{"next", "<id>"}}},
	{"Do While", [][]string{{"do", "while"}}},
	{"Do Until", [][]string{{"do", "until"}}},
	{"Loop While", [][]string{{"loop", "while"}}},
	{"Loop Until", [][]string{{"loop", "until"}}},
	{"Do ... Loop", [][]string{{"do", "\n"}, {"do", ":"}}},
	{"While ... Wend", [][]string{{"wend"}}},
	{"GoTo label", [][]string{{"goto", "<id>"}}},
	{"GoTo line number", [][]string{{"goto", "<num>"}}},
	{"name label", [][]string{{"\n", "<id>", ":", "\n"}}},
	{"line number label", [][]string{{"\n", "<num>"}}},
	{"End with a code", [][]string{{"end", "<num>"}}},
	{"End without a code", [][]string{{"\n", "end", "\n"}}},
	{"Stop", [][]string{{"stop"}}},
	{"+=", [][]string{{"+="}}},
	{"-=", [][]string{{"-="}}},
	{"*=", [][]string{{"*="}}},
	{"/=", [][]string{{"/="}}},
	{"integer-division assignment", [][]string{{"\x5c="}}},
	{"^=", [][]string{{"^="}}},
	{"&=", [][]string{{"&="}}},
	{"Data", [][]string{{"data"}}},
	{"Read", [][]string{{"read"}}},
	{"Restore", [][]string{{"restore", "\n"}}},
	{"Restore label", [][]string{{"restore", "<id>"}}},
	{"Print", [][]string{{"print"}}},
	{"? alias", [][]string{{"\n", "?"}}},
	{"Print separator ;", [][]string{{";"}}},
	{"Print separator ,", [][]string{{"print", "<...>", ","}}},
	{"Input", [][]string{{"\n", "input"}}},
	{"Line Input", [][]string{{"line", "input"}}},
	{"REM", [][]string{{"rem"}}},
	{"block comment", [][]string{{"/''/"}}},
	{"line continuation", [][]string{{"_", "\n"}}},
	{"colon separator", [][]string{{"<any>", ":", "<id>"}}},
	{"AndAlso", [][]string{{"andalso"}}},
	{"OrElse", [][]string{{"orelse"}}},
	{"And", [][]string{{"and"}}},
	{"Or", [][]string{{"or"}}},
	{"Xor", [][]string{{"xor"}}},
	{"Not", [][]string{{"not"}}},
	{"Eqv", [][]string{{"eqv"}}},
	{"Imp", [][]string{{"imp"}}},
	{"Mod", [][]string{{"mod"}}},
	{"integer division", [][]string{{"\x5c"}}},
	{"power", [][]string{{"^"}}},
	{"<>", [][]string{{"<>"}}},
	{"<=", [][]string{{"<="}}},
	{">=", [][]string{{">="}}},
}

func TestScanTokens(t *testing.T) {
	src := "Print \"a'b\" ' c\nx &= 1: REM y\n/' z '/ Mid$(s, 2) _\nDim h = &HFF + 1e-6\n"
	var parts []string
	for _, tk := range scan(src) {
		switch tk.kind {
		case 'l':
			parts = append(parts, "NL")
		case 's':
			parts = append(parts, "STR")
		default:
			parts = append(parts, tk.text)
		}
	}
	want := "NL print STR NL x &= 1 : rem NL /''/ mid ( s , 2 ) _ NL dim h = &HFF + 1e-6 NL NL"
	if got := strings.Join(parts, " "); got != want {
		t.Errorf("scan =\n%s\nwant\n%s", got, want)
	}
}

func TestMatchPatterns(t *testing.T) {
	single := scan("If a Then b = 1 Else b = 2\n")
	block := scan("If a Then\n  b = 1\nEnd If\n")
	checks := []struct {
		toks []token
		pat  []string
		want bool
	}{
		{single, []string{"then", "<any>", "<...>", "else", "<any>"}, true},
		{block, []string{"then", "<any>"}, false},
		{block, []string{"then", "\n"}, true},
		{block, []string{"end", "if"}, true},
		{single, []string{"<id>", "=", "<num>"}, true},
		{block, []string{"then", "<...>", "end"}, false},
	}
	for i, c := range checks {
		if got := match(c.toks, c.pat); got != c.want {
			t.Errorf("check %d: match(%q) = %v, want %v", i, c.pat, got, c.want)
		}
	}
}

// TestCorpusCounts enforces the per-prefix minimums of Part 0 section 13 and
// exit criterion 1 (>= 150 programs).
func TestCorpusCounts(t *testing.T) {
	cases, err := Load(DefaultDir())
	if err != nil {
		t.Fatal(err)
	}
	count := map[string]int{}
	gotos := 0
	for _, c := range cases {
		count[Prefix(c.Name)]++
		if strings.HasPrefix(c.Name, "ctl_goto_") {
			gotos++
		}
	}
	groups := []struct {
		prefixes []string
		min      int
	}{
		{[]string{"fmt_"}, 20},
		{[]string{"num_"}, 25},
		{[]string{"str_"}, 25},
		{[]string{"ctl_"}, 25},
		{[]string{"proc_"}, 20},
		{[]string{"arr_"}, 15},
		{[]string{"type_"}, 12},
		{[]string{"io_", "data_", "rnd_", "math_"}, 20},
		{[]string{"err_", "yield_"}, 15},
	}
	for _, g := range groups {
		n := 0
		for _, p := range g.prefixes {
			n += count[p]
		}
		if n < g.min {
			t.Errorf("%s: %d cases, need >= %d", strings.Join(g.prefixes, "/"), n, g.min)
		}
	}
	if gotos < 2 {
		t.Errorf("ctl_goto_*: %d cases, need >= 2 (irreducible control flow)", gotos)
	}
	if len(cases) < 177 {
		t.Errorf("corpus has %d cases, need >= 177", len(cases))
	}
}

// TestCorpusCoverage requires every P1 builtin (Part 0 section 4.6) and every
// P1 statement kind to appear in at least one conformance program.
func TestCorpusCoverage(t *testing.T) {
	cases, err := Load(DefaultDir())
	if err != nil {
		t.Fatal(err)
	}
	progs := make([][]token, 0, len(cases))
	for _, c := range cases {
		progs = append(progs, scan(c.Source))
	}
	for _, b := range builtins.All {
		if b.Phase != 1 {
			continue
		}
		if !builtinUsed(b, progs) {
			t.Errorf("builtin %s is not used by any conformance program", b.Name)
		}
	}
	for _, k := range statementKinds {
		found := false
		for _, toks := range progs {
			for _, pat := range k.pats {
				if match(toks, pat) {
					found = true
				}
			}
		}
		if !found {
			t.Errorf("statement kind %q does not appear in any conformance program", k.name)
		}
	}
}
```

- [ ] **Step 2: Run the coverage gates**

Run: `go test ./internal/wasbas/conformance/ -run '(?i)(ScanTokens|MatchPatterns|CorpusCounts|CorpusCoverage)' -count=1 -v`
Expected: these 4 PASS lines, followed by `ok  	aurago/internal/wasbas/conformance`:
```
--- PASS: TestScanTokens
--- PASS: TestMatchPatterns
--- PASS: TestCorpusCounts
--- PASS: TestCorpusCoverage
```
If `TestCorpusCoverage` names a missing builtin or kind, add a short case for it in the matching prefix, with a hand-derived `.out`. Never weaken the gate.

- [ ] **Step 3: Write the runner**

File: `internal/wasbas/conformance/run_test.go`

```go
package conformance

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/wasm"
)

// runnerFuel is the L2 fuel refill of the conformance runner (Part 0 section 5.6).
const runnerFuel = 10_000

// endlessMaxSteps is the step limit for endless cases (Part 0 section 8.1).
const endlessMaxSteps = 200_000

// runSpec is one interpreter run of a case.
type runSpec struct {
	label   string
	level   ir.Level
	profile ir.Profile
	chaos   bool
	seed    uint64
}

var finiteRuns = []runSpec{
	{label: "L0", level: ir.L0, profile: ir.ProfileNone},
	{label: "L1", level: ir.L1, profile: ir.ProfileNone},
	{label: "L2-ide-chaos1", level: ir.L2, profile: ir.ProfileIDERun, chaos: true, seed: 1},
	{label: "L2-ide-chaos2", level: ir.L2, profile: ir.ProfileIDERun, chaos: true, seed: 2},
	{label: "L2-ide-chaos3", level: ir.L2, profile: ir.ProfileIDERun, chaos: true, seed: 3},
	{label: "L2-release", level: ir.L2, profile: ir.ProfileRelease},
}

var endlessRuns = []runSpec{
	{label: "L0", level: ir.L0, profile: ir.ProfileNone},
	{label: "L1", level: ir.L1, profile: ir.ProfileNone},
	{label: "L2-ide-chaos1", level: ir.L2, profile: ir.ProfileIDERun, chaos: true, seed: 1},
}

// TestConformance runs every corpus case through the interpreter at L0, L1,
// L2-IDE with chaos seeds 1-3 (fuel 10,000) and L2-Release, and builds it for
// Debug, IDE-Run and Release with no error diagnostics and a valid module
// (Part 0 section 8.1). Endless cases run at L0, L1 and L2-IDE (chaos seed 1)
// with MaxSteps 200,000, expect step_limit, and are built for Debug and IDE-Run.
func TestConformance(t *testing.T) {
	cases, err := Load(DefaultDir())
	if err != nil {
		t.Fatal(err)
	}
	start := time.Now()
	t.Run("cases", func(t *testing.T) {
		for _, c := range cases {
			t.Run(c.Name, func(t *testing.T) {
				t.Parallel()
				runs, maxSteps := finiteRuns, c.MaxSteps
				profiles := []ir.Profile{ir.ProfileDebug, ir.ProfileIDERun, ir.ProfileRelease}
				if c.Endless {
					runs, maxSteps = endlessRuns, endlessMaxSteps
					profiles = profiles[:2]
				}
				for _, spec := range runs {
					runCase(t, c, spec, maxSteps)
				}
				for _, prof := range profiles {
					buildCase(t, c, prof)
				}
			})
		}
	})
	t.Logf("%d cases in %v (budget 25 s, Part 0 section 11)", len(cases), time.Since(start).Round(time.Millisecond))
}

// runCase lowers the case to spec.level, runs it in the interpreter and
// compares the outcome with the expectations.
func runCase(t *testing.T, c *Case, spec runSpec, maxSteps int64) {
	t.Helper()
	ctx := context.Background()
	res := compiler.IR(ctx, project.Single(c.Name+".bas", c.Source), spec.level, spec.profile)
	var errs []string
	for _, d := range res.Diagnostics {
		if d.Severity.String() == "error" {
			errs = append(errs, fmt.Sprintf("%d:%d %s %s", d.Span.Start.Line, d.Span.Start.Col, d.Code, d.Message))
		}
	}
	if len(errs) > 0 || res.Module == nil {
		t.Errorf("%s: compile failed:\n%s", spec.label, strings.Join(errs, "\n"))
		return
	}
	opts := interp.Options{Stdin: c.Stdin, Keys: c.Keys, MaxSteps: maxSteps}
	if spec.level == ir.L2 {
		opts.Fuel = runnerFuel
		opts.Chaos = spec.chaos
		opts.Seed = spec.seed
	}
	r := interp.Run(ctx, res.Module, opts)
	o := Outcome{Stop: string(r.Stop), ExitCode: r.ExitCode, Stdout: r.Stdout, Screen: r.Screen}
	if r.Error != nil {
		o.ErrorNumber = r.Error.Number
		o.ErrorLine = r.Error.Line
	}
	if err := c.Check(o); err != nil {
		detail := ""
		if r.Stop == interp.StopInternal {
			detail = "\ninternal: " + r.Internal
		}
		t.Errorf("%s: %v%s", spec.label, err, detail)
	}
}

// buildCase compiles the case to wasm for one profile and validates it again.
func buildCase(t *testing.T, c *Case, prof ir.Profile) {
	t.Helper()
	b := compiler.Build(context.Background(), project.Single(c.Name+".bas", c.Source), prof)
	var errs []string
	for _, d := range b.Diagnostics {
		if d.Severity.String() == "error" {
			errs = append(errs, fmt.Sprintf("%d:%d %s %s", d.Span.Start.Line, d.Span.Start.Col, d.Code, d.Message))
		}
	}
	if len(errs) > 0 || b.Wasm == nil {
		t.Errorf("build %s failed:\n%s", prof, strings.Join(errs, "\n"))
		return
	}
	if err := wasm.Validate(b.Wasm); err != nil {
		t.Errorf("build %s: wasm.Validate: %v", prof, err)
	}
}
```

- [ ] **Step 4: Run the full runner**

Run: `go test ./internal/wasbas/conformance/ -run '^TestConformance$' -count=1 -v`
Expected:
- 203 lines `--- PASS: TestConformance/cases/<name>`;
- `--- PASS: TestConformance/cases` and `--- PASS: TestConformance`;
- the log line `203 cases in <duration> (budget 25 s, Part 0 section 11)`, with a duration of at most 25 s;
- `ok  	aurago/internal/wasbas/conformance`.

Count the PASS lines with `go test ./internal/wasbas/conformance/ -run '^TestConformance$' -count=1 -v | grep -c -- '--- PASS: TestConformance/cases/'` in Git Bash. Expected: `203`.

Triage for every failing case (Part 0 §8.1):
1. Read the diff that `Case.Check` prints.
2. Derive the correct output again from Part 0 (§6.4–§6.6, P0-3…P0-23).
3. If the implementation deviates, fix the owning part's code (B, C or D) and re-run.
4. If the program or `.out` is wrong, fix the corpus file by hand. Only replace a program when it relies on behaviour that Part 0 does not define.
5. Never copy interpreter output into a `.out`.

If the duration is above 25 s, check for runs that are not parallel (the `t.Parallel()` call) or slow cases (`yield_fuel_loop`, `proc_recursion_fib`) before changing any budget.

- [ ] **Step 5: Package-wide check, format and vet**

Run: `go test ./internal/wasbas/conformance/ -count=1`
Expected: `ok  	aurago/internal/wasbas/conformance` within the 25 s budget (all tests, including E1's).
Run: `gofmt -l internal/wasbas/conformance`
Expected: no output.
Run: `go vet ./internal/wasbas/conformance/`
Expected: no output, exit code 0.
Run: `go test ./internal/wasbas/... -count=1`
Expected: every package `ok`, within 60 s in total (Part 0 §11).

- [ ] **Step 6: Commit**

Run from the repo root: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` (re-run while `partial: true` or `truncated: true`). The only changed Go symbols may be in `internal/wasbas/conformance` (test-only symbols: `runSpec`, `runCase`, `buildCase`, `scan`, `match`, `builtinUsed`, `statementKinds` and so on).
Then run:
```
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): conformance runner at L0/L1/L2 with chaos and coverage gates" -- internal/wasbas/conformance/run_test.go internal/wasbas/conformance/coverage_test.go
```
Expected: one commit listing the 2 files. If triage in Step 4 changed corpus files or other parts' files, commit those separately with their own paths. Use `fix(wasbas): …` for implementation fixes and `test(wasbas): correct <case> expectation per Part 0 §x` for corpus fixes, stating the deciding Part 0 rule in the message.
