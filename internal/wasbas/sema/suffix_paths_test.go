package sema

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
)

func TestSuffixPaths(t *testing.T) {
	tests := []struct {
		name string
		src  string
		code diag.Code
	}{
		{"next", "Dim n As Integer\nFor n=1 To 2\nNext n$\n", "WB4001"},
		{"each next", "For Each n As Integer In {1,2}\nNext n$\n", "WB4001"},
		{"field", "Class Box\nPublic Value As Integer\nEnd Class\nDim b As New Box\nb.Value$ = 42\n", "WB4001"},
		{"method", "Class Box\nFunction F() As Integer\nReturn 8\nEnd Function\nEnd Class\nDim b As New Box\nPrint b.F$()\n", "WB4001"},
		{"method statement", "Class Box\nSub Run()\nEnd Sub\nEnd Class\nDim b As New Box\nb.Run$\n", "WB4001"},
		{"named argument", "Sub Emit(n As Integer)\nEnd Sub\nEmit n$:=3\n", "WB4001"},
		{"type name", "Dim x As Integer$ = 5\n", "WB4001"},
		{"new type", "Class Box\nEnd Class\nDim b As New Box$\n", "WB4001"},
		{"qb next mismatch", "'$DIALECT: QB\nDIM i AS INTEGER\nFOR i=1 TO 2\nNEXT i$\n", "WB2017"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := checkText(t, tt.src)
			for _, d := range got.all {
				if d.Code != tt.code {
					continue
				}
				if d.Span.Start.Line < 1 {
					t.Fatal("missing source location")
				}
				if tt.code == "WB4001" && (len(d.Fixes) != 1 || len(d.Fixes[0].Edits) != 1 || strings.ContainsAny(d.Fixes[0].Edits[0].Text, "$%!#&")) {
					t.Fatalf("missing suffix fix: %+v", d)
				}
				return
			}
			t.Fatalf("want %s, got %s", tt.code, messages(got.all))
		})
	}
}

func TestSuffixPathsValid(t *testing.T) {
	for _, src := range []string{
		"Print Left$(\"abc\", 2)\n",
		"'$DIALECT: QB\nDIM a%\na%=2\nFOR i%=1 TO 2\nNEXT i%\nPRINT a%\n",
		"Dim n As Integer\nFor n=1 To 2\nNext n\n",
	} {
		checkText(t, src).mustClean(t)
	}
}
