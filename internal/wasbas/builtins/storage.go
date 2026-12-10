package builtins

// storageFn makes a P4c storage builtin (Part J, J.12): category "storage",
// Phase 4, and a Sub when o returns nothing. qbOnly hides it outside QB files
// (EOF, LOF and FREEFILE); SaveData, LoadData and DeleteData exist in both
// dialects. Every overload binds a wb_io row (P4c Part 0 section 8.2).
func storageFn(name, doc string, qbOnly bool, o Overload) *Builtin {
	b := fn(name, "storage", doc, nil, o)
	if o.Result == tV {
		b.Kind = SubKind
	}
	b.Phase = 4
	b.QBOnly = qbOnly
	return b
}
