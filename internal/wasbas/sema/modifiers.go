package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// Modifier bits for allowMods.
const (
	modShared = 1 << iota
	modOverridable
	modOverrides
	modMustOverride
	modReadOnly
	modDefault
)

// allowedMods returns the modifiers a member kind may carry in its owner
// (Part 0 sections 4.2 to 4.5) and the text WB2214 uses for it.
func allowedMods(owner types.Type, kind types.MemberKind) (int, string) {
	switch owner.(type) {
	case *types.InterfaceType:
		return modReadOnly, "an interface member"
	case *types.StructType:
		switch kind {
		case types.MemberProperty:
			return modShared | modReadOnly | modDefault, "a TYPE member"
		case types.MemberCtor:
			return 0, "a constructor"
		}
		return modShared, "a TYPE member"
	}
	switch kind {
	case types.MemberField:
		return modShared | modReadOnly, "a field"
	case types.MemberConst:
		return modShared, "a constant"
	case types.MemberMethod:
		return modShared | modOverridable | modOverrides | modMustOverride, "a method"
	case types.MemberProperty:
		return modShared | modOverridable | modOverrides | modMustOverride | modReadOnly | modDefault, "a property"
	case types.MemberCtor:
		return 0, "a constructor"
	}
	return modShared, "an operator"
}

// checkMods reports the modifiers that kind may not carry in its owner
// (WB2214) and clears them, so the member is declared without them. Shared
// excludes Overridable, Overrides, MustOverride and Default; MustOverride
// needs a MustInherit class.
func (c *checker) checkMods(ms *memberScope, kind types.MemberKind, id *ast.Ident, mods *ast.Mods) {
	allow, what := allowedMods(ms.owner, kind)
	c.allowMods(id, mods, what, allow)
	if mods.Shared {
		c.allowMods(id, mods, "a Shared member", modShared|modReadOnly)
	}
	if ct, ok := ms.owner.(*types.ClassType); ok && mods.MustOverride && !ct.MustInherit {
		c.report("WB2214", id.S, "modifier", "MustOverride", "what", "a member of a class that is not MustInherit")
	}
}

// allowMods reports WB2214 at id for every modifier of mods outside allow and
// clears it.
func (c *checker) allowMods(id *ast.Ident, mods *ast.Mods, what string, allow int) {
	check := func(set *bool, bit int, word string) {
		if *set && allow&bit == 0 {
			c.report("WB2214", id.S, "modifier", word, "what", what)
			*set = false
		}
	}
	check(&mods.Shared, modShared, "Shared")
	check(&mods.Overridable, modOverridable, "Overridable")
	check(&mods.Overrides, modOverrides, "Overrides")
	check(&mods.MustOverride, modMustOverride, "MustOverride")
	check(&mods.ReadOnly, modReadOnly, "ReadOnly")
	check(&mods.Default, modDefault, "Default")
}
