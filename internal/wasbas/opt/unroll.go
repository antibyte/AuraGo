package opt

import "aurago/internal/wasbas/ir"

// unroll fully unrolls innermost loops with at most 8 iterations (P5 Part 0 §5.8).
// B2 stub: D5 replaces this file; until then the pass changes nothing.
func unroll(pc *passCtx, f *ir.Func) bool {
	return false
}
