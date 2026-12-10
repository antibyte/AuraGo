package opt

import "aurago/internal/wasbas/ir"

// promote keeps the module globals that only $main references in SSA values (P5 Part 0 §5.1).
// B2 stub: C1 replaces this file; until then the pass changes nothing.
func promote(pc *passCtx, f *ir.Func) bool {
	return false
}
