package format

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/wasbas/source"
)

func TestRefusesSyntaxErrors(t *testing.T) {
	in := "for i = 1 to\r\n  print i\r\n"
	r := Source("bad.bas", in)
	if r.OK || r.Changed || r.Text != in || r.FileSet == nil {
		t.Fatalf("want a refusal with the input text, got OK=%v Changed=%v Text=%q", r.OK, r.Changed, r.Text)
	}
	if len(r.Diagnostics) == 0 {
		t.Fatal("want the parser diagnostics")
	}
	for _, d := range r.Diagnostics {
		if !strings.HasPrefix(string(d.Code), "WB1") {
			t.Errorf("unexpected diagnostic %s: %s", d.Code, d.Message)
		}
	}
}

func TestSafetyCheckFailure(t *testing.T) {
	fs := source.NewFileSet()
	r := finish("t.bas", "Print 1\r\n", "Print 1\n", "Print 2\n", fs)
	if r.OK || r.Changed || r.Text != "Print 1\r\n" || r.FileSet != fs {
		t.Fatalf("want a refusal with the input text, got %+v", r)
	}
	if len(r.Diagnostics) != 1 || r.Diagnostics[0].Code != "WB9001" || r.Diagnostics[0].Args["detail"] != "format safety check" {
		t.Fatalf("want one WB9001 format safety check, got %v", r.Diagnostics)
	}
}

func TestSameTokens(t *testing.T) {
	cases := []struct {
		a, b string
		want bool
	}{
		{"dim x as integer\n", "Dim X As Integer\n", true},
		{"print chr$(65)\n", "    Print Chr$(65)\n\n", true},
		{"Print \"a\"\n", "Print \"A\"\n", false},
		{"Print 1\n", "Print 1 + 0\n", false},
		{"x = 1\n", "x% = 1\n", false},
		{"? 1\n", "Print 1\n", false},
		{"Print 1\n", "Print \"1\n", false},
	}
	for _, c := range cases {
		if got := sameTokens("t.bas", c.a, c.b); got != c.want {
			t.Errorf("sameTokens(%q, %q) = %v, want %v", c.a, c.b, got, c.want)
		}
	}
}

// TestFormatCorpus formats every P1 conformance and sema program. A program that
// parses must format without a safety-check failure, and the result must be
// stable. Two programs already in the house style must come out unchanged.
func TestFormatCorpus(t *testing.T) {
	var files []string
	for _, dir := range []string{"../testdata/conformance", "../testdata/sema"} {
		m, err := filepath.Glob(filepath.Join(dir, "*.bas"))
		if err != nil || len(m) == 0 {
			t.Fatalf("no programs in %s (%v)", dir, err)
		}
		files = append(files, m...)
	}
	formatted := 0
	for _, name := range files {
		data, err := os.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		base := filepath.Base(name)
		r := Source(base, string(data))
		if !r.OK {
			for _, d := range r.Diagnostics {
				if d.Code == "WB9001" {
					t.Errorf("%s: safety check failed", base)
				}
			}
			continue
		}
		formatted++
		again := Source(base, r.Text)
		if !again.OK || again.Changed || again.Text != r.Text {
			t.Errorf("%s: not idempotent:\n--- first\n%s--- second\n%s", base, r.Text, again.Text)
		}
	}
	if formatted < 150 {
		t.Errorf("only %d programs formatted, want at least 150", formatted)
	}
	for _, name := range []string{"ctl_if_nested.bas", "ctl_goto_lineno.bas"} {
		data, err := os.ReadFile(filepath.Join("../testdata/conformance", name))
		if err != nil {
			t.Fatal(err)
		}
		if r := Source(name, string(data)); !r.OK || r.Changed {
			t.Errorf("%s: want unchanged, got OK=%v Changed=%v\n%s", name, r.OK, r.Changed, r.Text)
		}
	}
}
