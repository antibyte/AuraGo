package sema

import (
	"aurago/internal/wasbas/diag"
	"testing"
)

// These are declaration errors even when no concrete calls are made.
func TestGenericDispatchContracts(t *testing.T) {
	for _, test := range []struct {
		name, src string
		code      diag.Code
	}{
		{"missing", `MustInherit Class A
MustOverride Function F(Of T)(v As T) As T
End Class
Class B
Inherits A
End Class`, "WB2206"},
		{"result", `Class A
Overridable Function F(Of T)(v As T) As T
 Return v
End Function
End Class
Class B
Inherits A
Overrides Function F(Of U)(v As U) As Integer
 Return 1
End Function
End Class`, "WB2207"},
		{"orphan", `Class A
Overrides Sub F(Of T)(v As T)
End Sub
End Class`, "WB2207"},
		{"hidden", `Class A
Overridable Sub F(Of T)(v As T)
End Sub
End Class
Class B
Inherits A
Sub F(Of U)(v As U)
End Sub
End Class`, "WB2208"},
		{"constraint", `Interface Contract
Sub F(Of T As Class)(v As T)
End Interface
Class Box
Implements Contract
Public Sub F(Of T)(v As T)
End Sub
End Class`, "WB2206"},
		{"private", `Interface Contract
Sub F(Of T)(v As T)
End Interface
Class Box
Implements Contract
Private Sub F(Of T)(v As T)
End Sub
End Class`, "WB2206"},
		{"instance", `Class Box
Overridable Sub F(Of T)(v As T)
End Sub
End Class
Box.F(Of Integer)(1)`, "WB2209"},
	} {
		t.Run(test.name, func(t *testing.T) {
			got := checkText(t, test.src)
			if codes(got.all, diag.Error, test.code) == "" {
				t.Fatalf("want %s, got %s", test.code, messages(got.all))
			}
		})
	}
}
