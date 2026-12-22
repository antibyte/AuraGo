package lower

import (
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/sema"
)

func TestArrayValueSemantics(t *testing.T) {
	runCases(t, []runCase{
		{name: "dynamic field", src: `Type Box
 xs As Integer()
End Type
Dim source = {1, 2}
Dim a As Box
a.xs = source
Dim b As Box = a
source(0) = 99
Print a.xs(0); b.xs(0)
b.xs(0) = 7
Print source(0); a.xs(0); b.xs(0)
`, out: " 99 1\n 99 99 7\n"},
		{name: "field operations", src: `Type Inner
 xs(,) As String
End Type
Type Box
 child As Inner
End Type
Dim a As Box, b As Box
ReDim a.child.xs(-1 To 0, 3 To 4)
a.child.xs(-1, 4) = "a"
b = a
ReDim Preserve b.child.xs(-1 To 2, 3 To 5)
Print b.child.xs(-1, 4); LBound(b.child.xs); UBound(b.child.xs, 2)
Erase b.child.xs
Print UBound(b.child.xs); a.child.xs(-1, 4); UBound(a.child.xs, 2)
a = b
Print UBound(a.child.xs)
`, out: "a-1 5\n-1a 4\n-1\n"},
		{name: "fixed through parameter", src: `Sub Clear(xs() As Integer)
 Erase xs
End Sub
Dim a(1 To 3) As Integer
a(1) = 5
Clear a
Print LBound(a); UBound(a); a(1)
`, out: " 1 3 0\n"},
		{name: "resize through alias", src: `Type Box
 xs(1) As Integer
End Type
Dim b As Box
Dim aliasArray = b.xs
ReDim aliasArray(3)
`, stop: interp.StopError, err: 9, line: 6},
		{name: "byval array", src: `Sub Edit(ByVal xs() As Integer)
 xs(0) = 3
 ReDim Preserve xs(4)
End Sub
Sub Share(ByRef xs() As Integer)
 xs(0) = 4
End Sub
Dim a = {1,2}
Edit a
Print a(0); UBound(a)
Share a
Print a(0)
`, out: " 1 1\n 4\n"},
	})
}

func TestFixedFieldCannotBeRebound(t *testing.T) {
	for _, op := range []string{"b.xs = {31,32,33}", "b.xs = {31}", "ReDim b.xs(9)"} {
		r := sema.CheckSource("main.bas", lines("Type Box", " xs(1) As Integer", "End Type", "Dim b As Box", op), sema.DefaultOptions())
		if !r.HasErrors() {
			t.Errorf("accepted %s", op)
		}
	}
}
