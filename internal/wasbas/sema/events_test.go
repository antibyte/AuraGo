package sema

import (
	"aurago/internal/wasbas/diag"
	"strings"
	"testing"
)

func TestEventDiagnostics(t *testing.T) {
	for _, tc := range []struct{ name, src, code string }{
		{"event as value", `Event Changed(n As Integer)
Dim handlers = Changed`, "WB1031"},
		{"ordinary Result field", `Class Plain
 Public Result As Integer
End Class
Dim obj As New Plain()
Print Await obj`, "WB1031"},
		{"handler signature", `Event Changed(n As Integer)
Sub Wrong(s As String)
End Sub
AddHandler Changed, AddressOf Wrong`, "WB2011"},
		{"event arity", `Event Changed(n As Integer)
RaiseEvent Changed()`, "WB2010"},
		{"plain variable", `Dim n As Integer
RaiseEvent n()`, "WB1031"},
		{"ambiguous", `Sub Show(n As Integer)
End Sub
Sub Show(s As String)
End Sub
Dim handler = AddressOf Show`, "WB2124"},
		{"publisher only", `Class Source
 Public Event Tick()
End Class
Dim origin As New Source()
RaiseEvent origin.Tick()`, "WB1031"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := checkText(t, tc.src)
			if !strings.Contains(codes(got.all, diag.Error), tc.code) {
				t.Fatalf("expected %s, got %s", tc.code, messages(got.all))
			}
		})
	}
}
