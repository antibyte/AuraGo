package sema

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
)

// TestPendingFeatures pins the clean WB4001 of the P4a constructs that later
// parts implement (Part B contract C5). Part C deletes the function type,
// generic and lambda rows, Part E the Try and Throw rows.
func TestPendingFeatures(t *testing.T) {
	for _, tc := range []struct{ src, want, feature string }{
		{"Dim f As Function(Integer) As Integer\n", "WB4001@1:10", "Function types"},
		{"Dim p As Pair(Of Integer)\n", "WB4001@1:10", "Generics"},
		{"Dim g = Function(x As Integer) x * 2\n", "WB4001@1:9", "Lambda"},
		{"Dim m = Pick(Of Integer)(1, 2)\n", "WB4001@1:9", "Generics"},
		{"Try\n    Print 1\nCatch\nEnd Try\n", "WB4001@1:1", "Try"},
		{"Throw\n", "WB4001@1:1", "Throw"},
		{"Class Box(Of T)\nEnd Class\n", "WB4001@1:7", "Generics"},
		{"Sub Swap(Of T)(a As T)\nEnd Sub\n", "WB4001@1:5", "Generics"},
	} {
		k := checkText(t, tc.src)
		got := codes(k.all, diag.Error)
		if got != tc.want || !strings.Contains(messages(k.all), "'"+tc.feature+"' is not supported") {
			t.Errorf("%q: got %q, want %q (%s)\n%s", tc.src, got, tc.want, tc.feature, messages(k.all))
		}
	}
}
