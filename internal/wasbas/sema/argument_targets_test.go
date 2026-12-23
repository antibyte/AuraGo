package sema

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
)

func TestArgumentTargetOverloads(t *testing.T) {
	tests := []struct {
		name      string
		src       string
		errorCode string
	}{
		{"paramarray literal", `Function Size(ParamArray xs() As Integer) As Integer
Return UBound(xs)+1
End Function
Print Size({1,2})`, ""},
		{"paramarray variable", `Function Size(ParamArray xs() As Integer) As Integer
Return UBound(xs)+1
End Function
Dim xs={1,2}
Print Size(xs)`, ""},
		{"array overload", `Function Tag(xs() As Integer) As String
Return "ints"
End Function
Function Tag(xs() As String) As String
Return "strings"
End Function
Print Tag({1,2})`, ""},
		{"lambda overload", `Function Apply(f As Function(Integer) As Integer) As Integer
Return f(7)
End Function
Function Apply(f As Function(String) As String) As String
Return f("a")
End Function
Print Apply(Function(x As Integer) x * 2)`, ""},
		{"empty array ambiguous", `Function Tag(xs() As Integer) As String
Return "ints"
End Function
Function Tag(xs() As String) As String
Return "strings"
End Function
Print Tag({})`, "WB2124"},
		{"untyped lambda ambiguous", `Function Apply(f As Function(Integer) As Integer) As Integer
Return f(7)
End Function
Function Apply(f As Function(String) As String) As String
Return f("a")
End Function
Print Apply(Function(x) x)`, "WB2124"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := checkText(t, tt.src)
			if tt.errorCode == "" {
				got.mustClean(t)
				return
			}
			if !strings.Contains(codes(got.all, diag.Error), tt.errorCode) {
				t.Fatalf("wanted %s, got %s", tt.errorCode, messages(got.all))
			}
		})
	}
}
