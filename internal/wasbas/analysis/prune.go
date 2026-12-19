package analysis

import "aurago/internal/wasbas/ir"

// PruneUnreachable removes every function that m.Entry, m.QBFlush and m.ParRoot() cannot
// reach through direct calls and renumbers the rest. It reports whether a function went away.
func PruneUnreachable(m *ir.Module) bool {
	renumber := func() {
		for i, f := range m.Funcs {
			f.Index = i
		}
	}
	renumber()
	reach := make([]bool, len(m.Funcs))
	var work []*ir.Func
	mark := func(f *ir.Func) {
		if f != nil && !reach[f.Index] {
			reach[f.Index] = true
			work = append(work, f)
		}
	}
	mark(m.Entry)
	mark(m.QBFlush)   // the wb_qb_flush export is a root too (P4c)
	mark(m.ParRoot()) // so is $par_root, behind wb_par_worker and wb_par_resume
	for len(work) > 0 {
		f := work[len(work)-1]
		work = work[:len(work)-1]
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op == ir.OpCall {
					mark(v.Func)
				}
			}
		}
	}
	var kept []*ir.Func
	for _, f := range m.Funcs {
		if reach[f.Index] {
			kept = append(kept, f)
		}
	}
	pruned := len(kept) != len(m.Funcs)
	m.Funcs = kept
	renumber()
	return pruned
}
