package format

import (
	"strings"
	"testing"
)

// lines joins ls with LF and adds the final newline.
func lines(ls ...string) string { return strings.Join(ls, "\n") + "\n" }

// formatOK formats in, requires OK and idempotence, and returns the text.
func formatOK(t *testing.T, in string) string {
	t.Helper()
	r := Source("t.bas", in)
	if !r.OK || r.FileSet == nil || len(r.Diagnostics) != 0 {
		t.Fatalf("Source refused %q: %v", in, r.Diagnostics)
	}
	if again := Source("t.bas", r.Text); !again.OK || again.Changed || again.Text != r.Text {
		t.Errorf("not idempotent:\n--- first\n%s--- second\n%s", r.Text, again.Text)
	}
	return r.Text
}

func expectFormat(t *testing.T, name, in, want string) {
	t.Helper()
	if got := formatOK(t, in); got != want {
		t.Errorf("%s:\n--- got\n%s--- want\n%s", name, got, want)
	}
}

func TestIndentsBlocks(t *testing.T) {
	in := lines(
		"sub Greet(byval n as integer)",
		"      dim i as integer",
		"\tfor i = 1 to n",
		"if i mod 2 = 0 then",
		"print \"even\"; i",
		"   elseif i = 3 then",
		"print \"three\"",
		"else",
		"print \"odd\"",
		"end if",
		"next",
		"end sub",
		"function Twice(x as integer) as integer",
		"twice = x * 2",
		"end function",
		"type Pt",
		"x as integer",
		"  y as integer",
		"end type",
		"dim k as integer",
		"select case k",
		"case 0",
		"print \"zero\"",
		"case is > 0",
		"print \"pos\"",
		"case else",
		"print \"neg\"",
		"end select",
		"do while k < 3",
		"k += 1",
		"loop",
		"while k > 0",
		"k -= 1",
		"wend",
		"Greet 4",
	)
	want := lines(
		"Sub Greet(ByVal n As integer)",
		"    Dim i As integer",
		"    For i = 1 To n",
		"        If i Mod 2 = 0 Then",
		"            Print \"even\"; i",
		"        ElseIf i = 3 Then",
		"            Print \"three\"",
		"        Else",
		"            Print \"odd\"",
		"        End If",
		"    Next",
		"End Sub",
		"Function Twice(x As integer) As integer",
		"    twice = x * 2",
		"End Function",
		"Type Pt",
		"    x As integer",
		"    y As integer",
		"End Type",
		"Dim k As integer",
		"Select Case k",
		"    Case 0",
		"        Print \"zero\"",
		"    Case Is > 0",
		"        Print \"pos\"",
		"    Case Else",
		"        Print \"neg\"",
		"End Select",
		"Do While k < 3",
		"    k += 1",
		"Loop",
		"While k > 0",
		"    k -= 1",
		"Wend",
		"Greet 4",
	)
	expectFormat(t, "blocks", in, want)
}

func TestCanonicalCase(t *testing.T) {
	in := lines(
		"dim s as string",
		"s = chr$(65) & mid(\"abc\", 2) & LEFT$(\"xy\", 1)",
		"print len(s), ucase$(s); \"dim as integer\"",
		"? \"hi\"",
	)
	want := lines(
		"Dim s As String",
		"s = Chr$(65) & Mid(\"abc\", 2) & Left$(\"xy\", 1)",
		"Print Len(s), UCase$(s); \"dim as integer\"",
		"? \"hi\"",
	)
	expectFormat(t, "case", in, want)
}

func TestUserIdentifiersStay(t *testing.T) {
	in := lines(
		"Type Box",
		"left As Integer",
		"End Type",
		"Dim b As Box",
		"Dim mid As Integer",
		"b.left = 1",
		"mid = b.left + LEN(\"x\")",
	)
	want := lines(
		"Type Box",
		"    left As Integer",
		"End Type",
		"Dim b As Box",
		"Dim mid As Integer",
		"b.left = 1",
		"mid = b.left + Len(\"x\")",
	)
	expectFormat(t, "user identifiers", in, want)
}

func TestSingleLineAndBalancedLines(t *testing.T) {
	in := lines(
		"For i = 1 To 3",
		"if i = 2 then print \"two\" else print \"other\"",
		"For j = 1 To 2: Print j: Next",
		"Next",
	)
	want := lines(
		"For i = 1 To 3",
		"    If i = 2 Then Print \"two\" Else Print \"other\"",
		"    For j = 1 To 2: Print j: Next",
		"Next",
	)
	expectFormat(t, "single-line", in, want)
}

func TestLabels(t *testing.T) {
	in := lines(
		"Dim i As Integer",
		"    10 i += 1",
		"  20    If i < 3 Then GoTo 10",
		"For i = 1 To 2",
		"   again:",
		"Next",
		"30: Print i",
	)
	want := lines(
		"Dim i As Integer",
		"10 i += 1",
		"20 If i < 3 Then GoTo 10",
		"For i = 1 To 2",
		"again:",
		"Next",
		"30: Print i",
	)
	expectFormat(t, "labels", in, want)
}

func TestComments(t *testing.T) {
	in := lines(
		"' header",
		"For i = 1 To 2",
		"' inside",
		"        rem also inside",
		"Print i ' trailing comment stays   ",
		"/' block",
		"   kept as is '/",
		"Next",
	)
	want := lines(
		"' header",
		"For i = 1 To 2",
		"    ' inside",
		"    rem also inside",
		"    Print i ' trailing comment stays",
		"    /' block",
		"   kept as is '/",
		"Next",
	)
	expectFormat(t, "comments", in, want)
}

func TestContinuationLines(t *testing.T) {
	in := lines(
		"Dim total As Integer",
		"For i = 1 To 1",
		"total = 1 + _",
		"        2 + _",
		"  3",
		"Print (total +",
		"     1)",
		"Next",
	)
	want := lines(
		"Dim total As Integer",
		"For i = 1 To 1",
		"    total = 1 + _",
		"        2 + _",
		"  3",
		"    Print (total +",
		"     1)",
		"Next",
	)
	expectFormat(t, "continuation", in, want)
}

func TestLineEndsAndWhitespace(t *testing.T) {
	r := Source("t.bas", "Print 1   \r\nPrint 2\t\r\n\r\n\rPrint 3\r\n\r\n")
	if !r.OK || !r.Changed || r.Text != "Print 1\nPrint 2\n\n\nPrint 3\n" {
		t.Errorf("CRLF, CR and trailing blanks: OK=%v Changed=%v Text=%q", r.OK, r.Changed, r.Text)
	}
	cases := []struct {
		in, want string
		changed  bool
	}{
		{"", "", false},
		{"Print 1", "Print 1\n", true},
		{"Print 1\n", "Print 1\n", false},
		{"  \n\n", "", true},
	}
	for _, c := range cases {
		r := Source("t.bas", c.in)
		if !r.OK || r.Text != c.want || r.Changed != c.changed {
			t.Errorf("Source(%q) = OK %v, %q, changed %v; want %q, changed %v", c.in, r.OK, r.Text, r.Changed, c.want, c.changed)
		}
	}
}

// TestQBFileUnchanged: a QB file comes back as it is, line ends included (P4b-3).
func TestQBFileUnchanged(t *testing.T) {
	in := "'$DIALECT: QB\r\nif x then   print 1\r\n"
	r := Source("t.bas", in)
	if !r.OK || r.Changed || r.Text != in {
		t.Errorf("QB file: OK=%v Changed=%v Text=%q", r.OK, r.Changed, r.Text)
	}
}

func TestParallelForAndThread(t *testing.T) {
	in := lines(
		"Parallel For y = 0 To 9",
		"img(y) = y",
		"Next y",
		"Thread Worker(1)",
		"Dim t = Thread Calc(2)",
	)
	want := lines(
		"Parallel For y = 0 To 9",
		"    img(y) = y",
		"Next y",
		"Thread Worker(1)",
		"Dim t = Thread Calc(2)",
	)
	expectFormat(t, "parallel for", in, want)
}

func TestToolSubAndWhen(t *testing.T) {
	in := lines(
		"Tool Sub Open(target As String) When \"open\", \"close\"",
		"Print target",
		"End Sub",
		"Class Door",
		"Public Tool Sub Knock()",
		"Print 1",
		"End Sub",
		"End Class",
	)
	want := lines(
		"Tool Sub Open(target As String) When \"open\", \"close\"",
		"    Print target",
		"End Sub",
		"Class Door",
		"    Public Tool Sub Knock()",
		"        Print 1",
		"    End Sub",
		"End Class",
	)
	expectFormat(t, "tool sub", in, want)
}
