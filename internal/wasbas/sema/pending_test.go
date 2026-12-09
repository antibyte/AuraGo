package sema

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
)

// TestPendingFeatures pins the clean WB4001 of the P4a constructs that Part E
// implements (Part B contract C5); Part E deletes the Try and Throw rows.
func TestPendingFeatures(t *testing.T) {
	for _, tc := range []struct{ src, want, feature string }{
		{"Try\n    Print 1\nCatch\nEnd Try\n", "WB4001@1:1", "Try"},
		{"Throw\n", "WB4001@1:1", "Throw"},
	} {
		k := checkText(t, tc.src)
		got := codes(k.all, diag.Error)
		if got != tc.want || !strings.Contains(messages(k.all), "'"+tc.feature+"' is not supported") {
			t.Errorf("%q: got %q, want %q (%s)\n%s", tc.src, got, tc.want, tc.feature, messages(k.all))
		}
	}
}
