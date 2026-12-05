package parser

import (
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
)

var update = flag.Bool("update", false, "rewrite the testdata/parse goldens")

// goldenText is ast.Fprint output plus a "Diagnostics:" section (Part 0 section 8.3).
func goldenText(name, src string) (string, error) {
	file, ds := ParseFile(source.NewFileSet().Add(name, src))
	var b strings.Builder
	if err := ast.Fprint(&b, file); err != nil {
		return "", err
	}
	if len(ds) > 0 {
		b.WriteString("Diagnostics:\n")
		for _, d := range ds {
			fmt.Fprintf(&b, "  %s @%d:%d %s\n", d.Code, d.Span.Start.Line, d.Span.Start.Col, d.Message)
		}
	}
	return b.String(), nil
}

func TestParseGoldens(t *testing.T) {
	dir := filepath.Join("..", "testdata", "parse")
	files, err := filepath.Glob(filepath.Join(dir, "*.bas"))
	if err != nil {
		t.Fatal(err)
	}
	if len(files) == 0 {
		t.Fatal("no parse goldens found")
	}
	for _, path := range files {
		name := strings.TrimSuffix(filepath.Base(path), ".bas")
		t.Run(name, func(t *testing.T) {
			raw, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			got, err := goldenText(name+".bas", strings.ReplaceAll(string(raw), "\r\n", "\n"))
			if err != nil {
				t.Fatal(err)
			}
			astPath := strings.TrimSuffix(path, ".bas") + ".ast"
			if *update {
				if err := os.WriteFile(astPath, []byte(got), 0o644); err != nil {
					t.Fatal(err)
				}
				return
			}
			wantRaw, err := os.ReadFile(astPath)
			if err != nil {
				t.Fatal(err)
			}
			if want := strings.ReplaceAll(string(wantRaw), "\r\n", "\n"); got != want {
				t.Errorf("%s.ast mismatch\n--- got\n%s--- want\n%s", name, got, want)
			}
		})
	}
}
