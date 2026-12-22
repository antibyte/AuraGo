package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
	"strconv"
	"strings"
)

func init() {
	exprHandlers = append(exprHandlers, (*checker).tupleExpr)
}

func (c *checker) tupleExpr(e ast.Expr) (types.Type, bool) {
	tup, ok := e.(*ast.TupleExpr)
	if !ok {
		return nil, false
	}
	var elems []types.Type
	for _, item := range tup.Items {
		t := c.expr(item)
		if bad(t) {
			return nil, true
		}
		if t == types.TNothing || t == types.TVoid {
			c.report("WB2009", item.Span(), "name", "tuple item")
			return nil, true
		}
		elems = append(elems, t)
	}
	return c.valueRecord(elems, false), true
}

func (c *checker) tupleType(refs []*ast.TypeRef) types.Type {
	var elems []types.Type
	for _, ref := range refs {
		t := c.resolveType(ref)
		if bad(t) {
			return nil
		}
		elems = append(elems, t)
	}
	return c.valueRecord(elems, false)
}

// The structural type cache belongs to one program. Equal display names
// from distinct modules never make unequal field types interchangeable.
func (c *checker) valueRecord(items []types.Type, nullable bool) *types.StructType {
	for _, st := range c.records {
		if st.Nullable != nullable || len(st.Fields) != len(items) {
			continue
		}
		same := true
		for i, t := range items {
			if !types.Identical(t, st.Fields[i].Type) {
				same = false
				break
			}
		}
		if same {
			return st
		}
	}
	names := make([]string, len(items))
	st := &types.StructType{Nullable: nullable, Tuple: !nullable, Index: len(c.prog.Types), Module: "$values" + strconv.Itoa(len(c.records))}
	for i, t := range items {
		names[i] = t.String()
		name := "Item" + strconv.Itoa(i+1)
		if nullable {
			name = []string{"HasValue", "Value"}[i]
		}
		st.Fields = append(st.Fields, &types.Field{Index: i, Name: name, Type: t, ReadOnly: nullable})
	}
	if nullable {
		st.Name = names[1] + "?"
	} else {
		st.Name = "(" + strings.Join(names, ", ") + ")"
	}
	c.records = append(c.records, st)
	if c.typesOrdered {
		c.prog.Types = append(c.prog.Types, st)
	}
	return st
}
