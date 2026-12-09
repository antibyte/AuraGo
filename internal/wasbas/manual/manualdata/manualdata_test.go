package manualdata

import (
	"slices"
	"strconv"
	"testing"

	"aurago/internal/wasbas/diag"
)

// TestRuntimeErrors checks that RuntimeErrors is sorted and that every number
// has a real message, not the default "Runtime error N" (Part 0 section 5.4).
func TestRuntimeErrors(t *testing.T) {
	if !slices.IsSorted(RuntimeErrors) {
		t.Errorf("RuntimeErrors is not sorted: %v", RuntimeErrors)
	}
	for _, n := range RuntimeErrors {
		if msg := diag.RuntimeMessage(n); msg == "Runtime error "+strconv.Itoa(n) {
			t.Errorf("runtime error %d has only the default message", n)
		}
	}
}
