package opt

import "aurago/internal/wasbas/ir"

// licm hoists loop-invariant pure values and safe loads into a loop preheader (P5 Part 0 §5.4).
// B2 stub: C4 replaces this file; until then the pass changes nothing.
func licm(pc *passCtx, f *ir.Func) bool {
	return false
}
