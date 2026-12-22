package sema

import (
	"strings"

	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// checkConstraints validates generic arguments in the declaring module.
func (c *checker) checkConstraints(t *template, args []types.Type, site source.Span) bool {
	if len(args) != len(t.params) {
		return false
	}
	saved := c.save()
	c.enter(t.mod)
	defer c.restore(saved)
	ok := true
	for i, p := range t.params {
		if p == nil || bad(args[i]) {
			continue
		}
		var constraint string
		valid := true
		switch {
		case strings.EqualFold(p.ConstraintKind, "Class"):
			constraint = "Class"
			_, valid = args[i].(*types.ClassType)
		case strings.EqualFold(p.ConstraintKind, "Structure"):
			constraint = "Structure"
			switch args[i].Kind() {
			case types.Class, types.Interface, types.Array, types.String, types.Proc, types.Nothing, types.Void:
				valid = false
			}
		case p.Constraint != nil:
			want := c.resolveType(p.Constraint)
			if bad(want) {
				ok = false
				continue
			}
			constraint = want.String()
			valid = types.Widens(args[i], want)
		}
		if !valid {
			c.report("WB2222", site, "name", p.Name, "type", args[i].String(), "constraint", constraint)
			ok = false
		}
	}
	return ok
}
