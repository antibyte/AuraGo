package sema

import (
	"testing"

	"aurago/internal/wasbas/diag"
)

// TestGenericDepth pins WB5009: every instance of Box nests the next one in a
// field, so the chain stops at depth 16 with one error at the user's site.
func TestGenericDepth(t *testing.T) {
	src := "Class Box(Of T)\n    Public Inner As Box(Of Box(Of T))\nEnd Class\nDim b As Box(Of Integer)\nPrint b Is Nothing\n"
	k := checkText(t, src)
	if got := codes(k.all, diag.Error); got != "WB5009@4:10" {
		t.Errorf("got %q, want WB5009@4:10\n%s", got, messages(k.all))
	}
}
