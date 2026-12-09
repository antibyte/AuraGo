package format

import (
	"regexp"
	"strings"
	"testing"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/source"
)

// spanText matches the " @l:c-l:c" span of a line in the .ast form.
var spanText = regexp.MustCompile(` @[0-9]+:[0-9]+-[0-9]+:[0-9]+`)

// parseDump parses text and returns its .ast form without spans and in lower
// case, because formatting moves tokens and respells keywords.
func parseDump(t *testing.T, text string) string {
	t.Helper()
	file, ds := parser.ParseFile(source.NewFileSet().Add("t.bas", text))
	if diag.HasErrors(ds) {
		t.Fatalf("parse errors: %v", ds)
	}
	var b strings.Builder
	if err := ast.Fprint(&b, file); err != nil {
		t.Fatal(err)
	}
	return strings.ToLower(spanText.ReplaceAllString(b.String(), ""))
}

// TestP4aRoundTrip formats one file with every P4a block (contract C7). The
// new blocks, accessors and multi-line lambda bodies are indented, header-only
// members are not, keywords take their canonical spelling, the result is
// stable, and it parses to the same tree. Run also covers change request 10:
// the body of a Public Sub is indented.
func TestP4aRoundTrip(t *testing.T) {
	in := lines(
		"interface IShape",
		"  function Area() as Double",
		"ReadOnly property Name as String",
		"end interface",
		"enum Colour",
		"Red",
		"        Green = 5",
		"end enum",
		"MustInherit class Shape",
		"implements IShape",
		"MustOverride function Area() as Double",
		"Public property Name as String",
		"end class",
		"class Box(Of T)",
		"inherits Shape",
		"Private items() as T",
		"Public property Count as Integer",
		"Get",
		"return 0",
		"end Get",
		"Set(value as Integer)",
		"print value",
		"end Set",
		"end property",
		"sub new(n as Integer)",
		"mybase.new()",
		"me.Count = n",
		"end sub",
		"Overrides function Area() as Double",
		"return 1",
		"end function",
		"Public shared operator +(a as Box(Of T), b as Box(Of T)) as Box(Of T)",
		"return a",
		"end operator",
		"end class",
		"type Pt",
		"X as Double",
		"sub Reset()",
		"X = 0",
		"end sub",
		"end type",
		"Public sub Run(xs() as Integer)",
		"for Each x as Integer In xs",
		"try",
		"if x > 2 then throw new Oops(x)",
		"dim o as Object = directcast(x, Object)",
		"if typeof o is Shape andalso o isnot nothing then exit try",
		"catch e as Oops When e.Code > 0",
		"print e.Code",
		"throw",
		"finally",
		"print \"done\"",
		"end try",
		"next",
		"end sub",
		"dim twice as function(Integer) as Integer = function(v as Integer) as Integer",
		"return v * 2",
		"end function",
		"Apply(sub(v as Integer)",
		"print v",
		"end sub, 3)",
	)
	want := lines(
		"Interface IShape",
		"    Function Area() As Double",
		"    ReadOnly Property Name As String",
		"End Interface",
		"Enum Colour",
		"    Red",
		"    Green = 5",
		"End Enum",
		"MustInherit Class Shape",
		"    Implements IShape",
		"    MustOverride Function Area() As Double",
		"    Public Property Name As String",
		"End Class",
		"Class Box(Of T)",
		"    Inherits Shape",
		"    Private items() As T",
		"    Public Property Count As Integer",
		"        Get",
		"            Return 0",
		"        End Get",
		"        Set(value As Integer)",
		"            Print value",
		"        End Set",
		"    End Property",
		"    Sub New(n As Integer)",
		"        MyBase.New()",
		"        Me.Count = n",
		"    End Sub",
		"    Overrides Function Area() As Double",
		"        Return 1",
		"    End Function",
		"    Public Shared Operator +(a As Box(Of T), b As Box(Of T)) As Box(Of T)",
		"        Return a",
		"    End Operator",
		"End Class",
		"Type Pt",
		"    X As Double",
		"    Sub Reset()",
		"        X = 0",
		"    End Sub",
		"End Type",
		"Public Sub Run(xs() As Integer)",
		"    For Each x As Integer In xs",
		"        Try",
		"            If x > 2 Then Throw New Oops(x)",
		"            Dim o As Object = DirectCast(x, Object)",
		"            If TypeOf o Is Shape AndAlso o IsNot Nothing Then Exit Try",
		"        Catch e As Oops When e.Code > 0",
		"            Print e.Code",
		"            Throw",
		"        Finally",
		"            Print \"done\"",
		"        End Try",
		"    Next",
		"End Sub",
		"Dim twice As Function(Integer) As Integer = Function(v As Integer) As Integer",
		"    Return v * 2",
		"End Function",
		"Apply(Sub(v As Integer)",
		"    Print v",
		"End Sub, 3)",
	)
	got := formatOK(t, in)
	if got != want {
		t.Errorf("p4a:\n--- got\n%s--- want\n%s", got, want)
	}
	if a, b := parseDump(t, in), parseDump(t, got); a != b {
		t.Errorf("formatting changed the parse:\n--- input\n%s--- output\n%s", a, b)
	}
}
