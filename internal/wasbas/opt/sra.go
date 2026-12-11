package opt

import "aurago/internal/wasbas/ir"

// sra is scalar replacement of aggregates (P5b-2, P5 Part 0 §17.5): the fields of a TYPE value
// that does not escape become SSA values.
// F1 stub: G1 replaces this file; until then the pass changes nothing.
func sra(pc *passCtx, f *ir.Func) bool {
	return false
}
