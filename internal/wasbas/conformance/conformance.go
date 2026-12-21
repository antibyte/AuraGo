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

	"aurago/internal/wasbas/interp"
)

// Prefixes are the area prefixes; every case name starts with one of them.
var Prefixes = []string{"fmt_", "num_", "str_", "ctl_", "proc_", "arr_", "type_", "io_", "data_", "rnd_", "math_", "err_", "yield_", "cls_", "fn_", "gen_", "exc_", "qb_", "qbc_", "opt_", "g3d_", "thread_", "parallel_", "media_", "ai_", "speech_", "particle_"}

var (
	nameRE      = regexp.MustCompile(`^[a-z][a-z0-9_]{2,47}$`)
	directiveRE = regexp.MustCompile(`^(wasbas|expect(?:-[a-z]+)?)[[:blank:]]*:`)
	errorSpecRE = regexp.MustCompile(`^([0-9]+)[[:blank:]]*@[[:blank:]]*([0-9]+)$`)
	pixRE       = regexp.MustCompile(`^[0-9a-f]{16}\n$`)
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
	Pix      *string // .pix hash if present: 16 lowercase hex digits (P4c F.8)
	Error    *ExpectedError
	ExitCode int
	Stop     string // "done" | "error" | "input_exhausted" | "step_limit" (Endless)
	Endless  bool
	MaxSteps int64             // 0 = default
	Assets   map[string][]byte // "assets/NAME.wav" → bytes of the NAME.wav sidecar; nil without one
	AI       []byte            // the NAME.ai.json sidecar (K13); nil without one
}

// AssetLoader returns a loader over the case assets for interp.Options.Assets,
// or nil when the case has none.
func (c *Case) AssetLoader() func(string) ([]byte, bool) {
	if len(c.Assets) == 0 {
		return nil
	}
	return func(p string) ([]byte, bool) {
		b, ok := c.Assets[p]
		return b, ok
	}
}

// ScriptAI returns a fresh scripted engine for the case, or nil when it has no
// NAME.ai.json sidecar. Load has already checked the sidecar.
func (c *Case) ScriptAI() interp.AI {
	if c.AI == nil {
		return nil
	}
	p, err := NewScriptAI(c.AI)
	if err != nil {
		return nil
	}
	return p
}

// Outcome is what a runner observed for one case.
type Outcome struct {
	Stop        string
	ExitCode    int
	Stdout      string
	Screen      string
	ErrorNumber int // 0 if none
	ErrorLine   int
	Pix         string // the run's PixelHash; "" without a QB screen (P4c F.8)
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
		if strings.HasSuffix(n, ".ai.json") {
			present[n] = true
			continue
		}
		switch ext := filepath.Ext(n); ext {
		case ".bas":
			names = append(names, strings.TrimSuffix(n, ext))
		case ".out", ".in", ".screen", ".pix", ".wav":
		default:
			problems = append(problems, n+": unexpected file (allowed: .bas .out .in .screen .pix .wav .ai.json)")
			continue
		}
		present[n] = true
	}
	for n := range present {
		base := strings.TrimSuffix(n, ".ai.json")
		if base == n {
			base = strings.TrimSuffix(n, filepath.Ext(n))
		}
		if !strings.HasSuffix(n, ".bas") && !present[base+".bas"] {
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
	if present[name+".pix"] {
		if c.Endless {
			return nil, fmt.Errorf("%s.bas: an endless case must not have %s.pix", name, name)
		}
		text, err := readText(filepath.Join(dir, name+".pix"))
		if err != nil {
			return nil, err
		}
		if !pixRE.MatchString(text) {
			return nil, fmt.Errorf("%s.pix: must be one line of 16 lowercase hex digits (P4c F.8)", name)
		}
		hash := strings.TrimSuffix(text, "\n")
		c.Pix = &hash
	}
	if present[name+".wav"] {
		b, err := os.ReadFile(filepath.Join(dir, name+".wav"))
		if err != nil {
			return nil, err
		}
		c.Assets = map[string][]byte{"assets/" + name + ".wav": b}
	}
	if present[name+".ai.json"] {
		b, err := os.ReadFile(filepath.Join(dir, name+".ai.json"))
		if err != nil {
			return nil, err
		}
		if _, err := NewScriptAI(b); err != nil {
			return nil, fmt.Errorf("%s.ai.json: %w", name, err)
		}
		c.AI = b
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
// code is compared only for runs that end with stop "done". The pixel hash
// is compared when the case has a .pix file (P4c F.8).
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
	if c.Pix != nil && o.Pix != *c.Pix {
		probs = append(probs, fmt.Sprintf("pix = %q, want %q", o.Pix, *c.Pix))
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
