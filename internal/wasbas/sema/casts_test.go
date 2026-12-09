package sema

import (
	"testing"

	"aurago/internal/wasbas/ast"
)

// TestCastInfo checks the conversions recorded for CInt and CType on enums
// and numbers, enum comparisons, Select Case and Print on an enum, and the
// folding of a constant CType.
func TestCastInfo(t *testing.T) {
	k := checkText(t, "Enum Color\n    Red\n    Green\nEnd Enum\nDim c As Color = Color.Green\n"+
		"Dim n As Integer = CInt(c)\nDim d As Double = CType(c, Double)\nDim back As Color = CType(n, Color)\n"+
		"Dim k As Integer = CType(3.75, Integer)\nIf c = Color.Red Then Print c & \"!\"\n"+
		"Select Case c\nCase Color.Red\n    Print c\nEnd Select\n")
	k.mustClean(t)
	info := k.res.Info
	if got := typeName(info.Convert[initOf(k.file, 2).(*ast.CallExpr).Args[0]]); got != "Integer" {
		t.Errorf("CInt(c) converts c to %s, want Integer", got)
	}
	if got := typeName(info.Convert[initOf(k.file, 3).(*ast.CastExpr).X]); got != "Double" {
		t.Errorf("CType(c, Double) converts c to %s, want Double", got)
	}
	if got := typeName(info.Convert[initOf(k.file, 4).(*ast.CastExpr).X]); got != "Color" {
		t.Errorf("CType(n, Color) converts n to %s, want Color", got)
	}
	if v, ok := info.Consts[initOf(k.file, 5)]; !ok || v.I != 4 || typeName(v.Type) != "Integer" {
		t.Errorf("CType(3.75, Integer) folds to %+v (%v), want Integer 4", v, ok)
	}
}
