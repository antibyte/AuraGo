package sema

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
)

// semaTestDir holds the expectation programs (Part 0 section 8.2).
const semaTestDir = "../testdata/sema"

var expectItem = regexp.MustCompile(`^(WB[0-9]{4}) @([0-9]+):([0-9]+)$`)

// expectation is one expected diagnostic: its code and 1-based start.
type expectation struct {
	code diag.Code
	line int
	col  int
}

func (e expectation) String() string { return fmt.Sprintf("%s @%d:%d", e.code, e.line, e.col) }

// parseExpects collects the "' expect: CODE @line:col, ..." items of text.
func parseExpects(text string) ([]expectation, error) {
	var out []expectation
	for n, line := range strings.Split(text, "\n") {
		i := strings.Index(line, "' expect:")
		if i < 0 {
			continue
		}
		for _, item := range strings.Split(line[i+len("' expect:"):], ",") {
			m := expectItem.FindStringSubmatch(strings.TrimSpace(item))
			if m == nil {
				return nil, fmt.Errorf("line %d: malformed expectation %q", n+1, strings.TrimSpace(item))
			}
			l, _ := strconv.Atoi(m[2])
			c, _ := strconv.Atoi(m[3])
			out = append(out, expectation{code: diag.Code(m[1]), line: l, col: c})
		}
	}
	return out, nil
}

// expectFiles lists the expectation programs in name order.
func expectFiles(t *testing.T) []string {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(semaTestDir, "*.bas"))
	if err != nil || len(files) == 0 {
		t.Fatalf("no sema expectation programs in %s (%v)", semaTestDir, err)
	}
	sort.Strings(files)
	return files
}

// readExpects reads one program and its expectations.
func readExpects(t *testing.T, path string) (string, []expectation) {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	want, err := parseExpects(string(data))
	if err != nil {
		t.Fatalf("%s: %v", filepath.Base(path), err)
	}
	return string(data), want
}

// renderSet sorts and de-duplicates expectations for comparison.
func renderSet(list []expectation) string {
	seen := map[string]bool{}
	var out []string
	for _, e := range list {
		if s := e.String(); !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	sort.Strings(out)
	return strings.Join(out, ", ")
}

// TestExpect runs every testdata/sema program through CheckSource. All errors
// must match the expectations exactly; warnings are compared only for the
// warning codes the program expects somewhere.
func TestExpect(t *testing.T) {
	for _, path := range expectFiles(t) {
		name := filepath.Base(path)
		t.Run(strings.TrimSuffix(name, ".bas"), func(t *testing.T) {
			text, want := readExpects(t, path)
			warn := map[diag.Code]bool{}
			for _, e := range want {
				if entry, ok := diag.Lookup(e.code); ok && entry.Severity == diag.Warning {
					warn[e.code] = true
				}
			}
			res := CheckSource(name, text, DefaultOptions())
			var got []expectation
			for _, d := range res.Diags {
				if d.Severity == diag.Error || (d.Severity == diag.Warning && warn[d.Code]) {
					got = append(got, expectation{code: d.Code, line: d.Span.Start.Line, col: d.Span.Start.Col})
				}
			}
			if g, w := renderSet(got), renderSet(want); g != w {
				t.Errorf("diagnostics differ\n got: %s\nwant: %s\nall:\n%s", g, w, messages(res.Diags))
			}
		})
	}
}
