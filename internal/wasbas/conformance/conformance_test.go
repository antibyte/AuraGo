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

func TestLoadAcceptsP4aPrefixes(t *testing.T) {
	var pairs []string
	for _, p := range []string{"cls_", "fn_", "gen_", "exc_"} {
		pairs = append(pairs, p+"probe.bas", "' "+p+"probe: prefix check\nPrint 1\n", p+"probe.out", " 1\n")
	}
	cases, err := Load(writeCaseFiles(t, pairs...))
	if err != nil {
		t.Fatal(err)
	}
	if len(cases) != 4 {
		t.Fatalf("loaded %d cases, want 4", len(cases))
	}
}

// TestLoadAcceptsQBPrefixes loads one qb_ and one qbc_ case (P4b-24), reads
// a .pix written with CRLF (P4c F.8, CR-F21) and pins the lint's line
// limits: 200 for qbc_, 80 for every other prefix.
func TestLoadAcceptsQBPrefixes(t *testing.T) {
	var pairs []string
	for _, p := range []string{"qb_", "qbc_"} {
		pairs = append(pairs, p+"probe.bas", "'$DIALECT: QB\n' "+p+"probe: prefix check\nPRINT 1\n", p+"probe.out", " 1\n")
	}
	pairs = append(pairs, "qb_probe.pix", "0123456789abcdef\r\n")
	cases, err := Load(writeCaseFiles(t, pairs...))
	if err != nil {
		t.Fatal(err)
	}
	if len(cases) != 2 || Prefix(cases[0].Name) != "qb_" || Prefix(cases[1].Name) != "qbc_" {
		t.Fatalf("loaded %d cases with the wrong prefixes", len(cases))
	}
	if p := cases[0].Pix; p == nil || *p != "0123456789abcdef" || cases[1].Pix != nil {
		t.Error("qb_probe.pix was not read as the hash 0123456789abcdef")
	}
	if lineLimit("qbc_probe") != 200 || lineLimit("qb_probe") != 80 || lineLimit("fmt_probe") != 80 {
		t.Error("the lint allows 200 lines for qbc_ and 80 for every other prefix")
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
		{"upper-case pix", []string{"fmt_aa.bas", "' c\nPrint 1\n", "fmt_aa.out", " 1\n", "fmt_aa.pix", "0123456789ABCDEF\n"}, "16 lowercase hex digits"},
		{"empty pix", []string{"fmt_aa.bas", "' c\nPrint 1\n", "fmt_aa.out", " 1\n", "fmt_aa.pix", "\n"}, "16 lowercase hex digits"},
		{"endless with pix", []string{"yield_aa.bas", "' c\n' wasbas: endless\nDo: Loop\n", "yield_aa.pix", "0123456789abcdef\n"}, "must not have yield_aa.pix"},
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
	hash := "0123456789abcdef"
	withPix := &Case{Name: "qb_p", Stdout: "z\n", Stop: "done", Pix: &hash}
	if err := withPix.Check(Outcome{Stop: "done", Stdout: "z\n", Pix: hash}); err != nil {
		t.Errorf("matching pixel hash rejected: %v", err)
	}
	if err := withPix.Check(Outcome{Stop: "done", Stdout: "z\n"}); err == nil || !strings.Contains(err.Error(), `pix = "", want "0123456789abcdef"`) {
		t.Errorf("a run without a QB screen matched a .pix: %v", err)
	}
	if err := noScreen.Check(Outcome{Stop: "done", Stdout: "z\n", Pix: hash}); err != nil {
		t.Errorf("pix compared without a .pix file: %v", err)
	}
}

// lineLimit is the lint's line limit for a case: 200 for the QB corpus (qbc_),
// 80 for every other prefix (P4b-24).
func lineLimit(name string) int {
	if strings.HasPrefix(name, "qbc_") {
		return 200
	}
	return 80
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
		if limit := lineLimit(c.Name); len(lines) > limit {
			t.Errorf("%s.bas: %d lines; keep conformance programs short (<= %d)", c.Name, len(lines), limit)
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
