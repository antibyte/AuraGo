package opt

import "aurago/internal/wasbas/ir"

// foldTest turns a test op whose constant operands prove that its check would pass into
// const.i32 0 and reports whether it changed v. passes reads only the operands, which a test op
// shares with its check (the check's stmt operand is never read).
func foldTest(v *ir.Value) bool {
	chk, ok := ir.CheckOf(v.Op)
	if !ok || !passes(&ir.Value{Op: chk, Args: v.Args, AuxInt: v.AuxInt}) {
		return false
	}
	setInt(v, 0)
	return true
}
