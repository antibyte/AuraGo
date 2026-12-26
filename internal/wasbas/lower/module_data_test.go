package lower_test

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// TestDataInModules reads DATA that stands in a procedure of an imported module. The items of the entry file come
// first, so Restore without a label goes back to them.
func TestDataInModules(t *testing.T) {
	const tune = "Public Function Total() As Integer\n  Dim i, v, s As Integer\n  Restore notes\n  For i = 1 To 3\n" +
		"    Read v\n    s += v\n  Next\n  Return s\nnotes:\n  Data 1, 2, 3\nEnd Function\n"
	cases := []struct{ name, main, want string }{
		{"only the module has data", "Import Tune\nPrint Total()\nDim n As Integer\nRestore\nRead n\nPrint n\n", "6\n1\n"},
		{"entry data comes first", "Import Tune\nDim n As Integer\nRead n\nPrint n\nPrint Total()\nRestore\nRead n\nPrint n\nData 40\n", "40\n6\n40\n"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			p := project.FromFiles([]project.File{{Path: "src/main.bas", Text: c.main}, {Path: "src/tune.bas", Text: tune}})
			r := compiler.IR(t.Context(), p, ir.L1, ir.ProfileIDERun)
			if r.Module == nil {
				t.Fatal(r.Diagnostics)
			}
			out := interp.Run(t.Context(), r.Module, interp.Options{MaxSteps: 100_000})
			if got := strings.ReplaceAll(out.Stdout, " ", ""); got != c.want {
				t.Errorf("stdout %q, want %q", got, c.want)
			}
		})
	}
}
