package sema

import (
	"testing"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
)

const objectSrc = `Class Animal
    Protected legs As Integer
    Sub New(n As Integer)
        legs = n
    End Sub
    Overridable Function Speak() As String
        Return "..."
    End Function
    Default Property Item(i As Integer) As Integer
        Get
            Return legs + i
        End Get
        Set(value As Integer)
            legs = value
        End Set
    End Property
End Class
Class Dog
    Inherits Animal
    Sub New()
        MyBase.New(4)
    End Sub
    Overrides Function Speak() As String
        Return "Woof" & MyBase.Speak()
    End Function
End Class
Dim a As Animal = New Dog()
Print a.Speak()
a(1) = 3
Print a(2)
Dim d As Dog = Nothing
`

// findNode returns the node of type T that starts at line:col.
func findNode[T ast.Node](t *testing.T, f *ast.File, line, col int) T {
	t.Helper()
	var found T
	ok := false
	ast.Inspect(f, func(n ast.Node) bool {
		if x, is := n.(T); is && !ok {
			if s := n.Span().Start; s.Line == line && s.Col == col {
				found, ok = x, true
			}
		}
		return !ok
	})
	if !ok {
		t.Fatalf("no %T at %d:%d", found, line, col)
	}
	return found
}

func TestObjectInfo(t *testing.T) {
	k := checkText(t, objectSrc)
	if got := codes(k.all, diag.Error); got != "" {
		t.Fatalf("errors: %s\n%s", got, messages(k.all))
	}
	info := k.res.Info
	if r := info.Members[findNode[*ast.Ident](t, k.file, 4, 9)]; r == nil || !r.Me || r.Member.Name != "legs" {
		t.Errorf("legs = %+v", r)
	}
	if call := info.Calls[findNode[*ast.CallExpr](t, k.file, 21, 9)]; call == nil || call.Kind != CallCtor || !call.Base || !call.ImplicitMe {
		t.Errorf("MyBase.New(4) = %+v", call)
	}
	if call := info.Calls[findNode[*ast.CallExpr](t, k.file, 24, 25)]; call == nil || call.Kind != CallMethod || !call.Base || call.Virtual || !call.ImplicitMe || call.Recv != nil {
		t.Errorf("MyBase.Speak() = %+v", call)
	}
	newDog := findNode[*ast.NewExpr](t, k.file, 27, 19)
	if call := info.Calls[newDog]; call == nil || call.Kind != CallCtor || call.Result.String() != "Dog" {
		t.Errorf("New Dog() = %+v", call)
	}
	if to := info.Convert[newDog]; to == nil || to.String() != "Animal" {
		t.Errorf("Convert[New Dog()] = %v", to)
	}
	if call := info.Calls[findNode[*ast.CallExpr](t, k.file, 28, 7)]; call == nil || call.Kind != CallMethod || !call.Virtual || call.Recv == nil {
		t.Errorf("a.Speak() = %+v", call)
	}
	if p := info.Props[findNode[*ast.CallExpr](t, k.file, 29, 1)]; p == nil || p.Set == nil || p.Get != nil {
		t.Errorf("a(1) = 3: %+v", p)
	}
	if p := info.Props[findNode[*ast.CallExpr](t, k.file, 30, 7)]; p == nil || p.Get == nil || p.Set != nil {
		t.Errorf("a(2): %+v", p)
	}
	if to := info.Convert[findNode[*ast.NothingLit](t, k.file, 31, 16)]; to == nil || to.String() != "Dog" {
		t.Errorf("Convert[Nothing] = %v", to)
	}
}
