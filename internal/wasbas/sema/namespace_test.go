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
