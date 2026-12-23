package sema

import "testing"

func TestNamespace(t *testing.T) {
	checkText(t, `Namespace Model
Public Const Answer = 42
Public Class Point
Public X As Integer
End Class
End Namespace
Dim p As New Model.Point
p.X = 3
Print p.X
Print Model.Answer`).mustClean(t)
}

func TestNamespacePaths(t *testing.T) {
	const lib = `Namespace Geometry
Public Const Origin = 5
End Namespace
Namespace Geometry.Planar
Public Function Center() As Integer
 Return Origin
End Function
Public Class Point
 Public x As Integer
End Class
Private Const Secret = 1
End Namespace`
	for _, tc := range []struct{ main, want string }{
		{`Import Lib
Dim a As New Lib.Geometry.Planar.Point
Print a.x`, ""},
		{`Import P = Lib.Geometry.Planar
Dim a As New P.Point
Print a.x
Print P.Center()`, ""},
		{`Import Lib
Print Lib.Geometry.Planar.Secret`, "WB2121@main.bas:2:27"},
		{`Namespace Box
Import P = Lib.Geometry.Planar
Public Function Make() As P.Point
 Return New P.Point
End Function
End Namespace
Print Box.Make().x`, ""},
	} {
		got, _ := moduleDiags(map[string]string{"main.bas": tc.main, "lib.bas": lib})
		if got != tc.want {
			t.Errorf("%s returned %q, want %q", tc.main, got, tc.want)
		}
	}
}
