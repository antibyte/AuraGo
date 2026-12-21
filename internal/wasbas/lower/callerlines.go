package lower

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
)

// CallerLines (particles Part 0 contract A, particles design section 3.4). A prelude module whose
// prelude.Module.CallerLines is set (threads, particles) reports the runtime errors raised in its code
// at the statement of the last user call into a CallerLines module. Every such call stores its
// statement id in $pre_ustmt, and the error paths inside the module report that global. Statement
// marks and debugger lines stay those of the module.

// callerLines is the CallerLines part of the lowerer (particles Part 0 contract A). It exists when the program
// includes a prelude module with CallerLines (threads, particles).
type callerLines struct {
	// ustmt is $pre_ustmt: the statement of the last user call into a CallerLines module.
	ustmt *ir.Global
	// mod holds the IR functions of the non-lambda procedures of the CallerLines modules.
	mod map[*ir.Func]bool
}

// declareCallerLines runs after every procedure has its IR function, right before declareThreads.
func (l *lowerer) declareCallerLines() {
	mod := map[*ir.Func]bool{}
	for _, p := range l.prog.Procs {
		if p.Role != sema.RoleLambda && p.Module != nil && p.Module.CallerLines {
			if f := l.funcs[p]; f != nil {
				mod[f] = true
			}
		}
	}
	if len(mod) == 0 {
		return
	}
	l.cl = &callerLines{ustmt: l.m.AddGlobal("$pre_ustmt", ir.I32), mod: mod}
}

// inCallerLines reports whether the function being lowered belongs to a CallerLines module.
func (fs *fnState) inCallerLines() bool {
	return fs.l.cl != nil && fs.proc != nil && fs.proc.Module != nil && fs.proc.Module.CallerLines
}

// noteCallerLine records the statement of a user call into a CallerLines module. Calls between
// CallerLines modules and calls inside one record nothing.
func (fs *fnState) noteCallerLine(f *ir.Func) {
	if c := fs.l.cl; c != nil && fs.proc != nil && c.mod[f] && !fs.inCallerLines() {
		fs.gset(c.ustmt, fs.stmtVal())
	}
}
