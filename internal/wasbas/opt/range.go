package opt

import "aurago/internal/wasbas/ir"

// rangeChecks is the range pass (P5 Part 0 §5.5); range is a Go keyword. It removes checks that
// integer ranges prove can never fail.
// B2 stub: C5 replaces this file; until then the pass changes nothing.
func rangeChecks(pc *passCtx, f *ir.Func) bool {
	return false
}
