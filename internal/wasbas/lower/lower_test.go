package lower

import (
	"context"
	"strings"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
)

// compile checks and lowers src and fails the test on any diagnostic.
func compile(t *testing.T, src string) *ir.Module {
	t.Helper()
	res := sema.CheckSource("main.bas", src, sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("sema errors: %+v", res.Diags)
	}
	m, ds := Program(res)
	if len(ds) > 0 || m == nil {
		t.Fatalf("lower: %+v", ds)
	}
	return m
}

func lines(ls ...string) string { return strings.Join(ls, "\n") + "\n" }

type runCase struct {
	name  string
	src   string
	stdin []string
	out   string
	stop  interp.StopReason
	exit  int
	err   int
	line  int
}

func runCases(t *testing.T, cases []runCase) {
	t.Helper()
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			m := compile(t, c.src)
			r := interp.Run(context.Background(), m, interp.Options{Stdin: c.stdin})
			stop := c.stop
			if stop == "" {
				stop = interp.StopDone
			}
			if r.Stop != stop || r.ExitCode != c.exit {
				t.Fatalf("stop %s exit %d (want %s %d), error %+v, internal %q, stdout %q", r.Stop, r.ExitCode, stop, c.exit, r.Error, r.Internal, r.Stdout)
			}
			if c.err != 0 {
				if r.Error == nil || r.Error.Number != c.err || r.Error.Line != c.line {
					t.Fatalf("error %+v, want %d at line %d", r.Error, c.err, c.line)
				}
				return
			}
			if r.Stdout != c.out {
				t.Fatalf("stdout\n got %q\nwant %q", r.Stdout, c.out)
			}
		})
	}
}

func TestExpressionsAndSimpleStatements(t *testing.T) {
	sp := strings.Repeat
	runCases(t, []runCase{
		{name: "arith", src: "Print 1 + 2; 7 \x5c 2; 7 Mod 3; -7 \x5c 2\n", out: " 3 3 1-3\n"},
		{name: "zones", src: "Print 7 \x5c 2, 7 Mod 3\n", out: " 3" + sp(" ", 12) + " 1\n"},
		{name: "double", src: "Print 0.1 + 0.2\n", out: " 0.30000000000000004\n"},
		{name: "concat", src: "Print \"a\" & 1 & \"b\"; Len(\"hey\")\n", out: "a1b 3\n"},
		{name: "vars", src: "Dim x As Integer = 5\nx += 2\nPrint x * 2\n", out: " 14\n"},
		{name: "strings", src: "Dim s As String = \"ab\"\ns &= \"cd\"\nPrint s, Mid(s, 2, 2); UCase(s)\n", out: "abcd" + sp(" ", 10) + "bcABCD\n"},
		{name: "booleans", src: "Print 1 < 2; 2 < 1; Not (1 < 2); \"abc\" < \"abd\"\n", out: "TrueFalseFalseTrue\n"},
		{name: "intrinsics", src: "Print Abs(-3); Sgn(-2.5); Int(-2.5); Fix(-2.5); CInt(2.5); CInt(3.5); Min(4, 9); Max(4.5, 1)\n", out: " 3-1-3-2 2 4 4 4.5\n"},
		{name: "bitwise", src: "Print Not 0; 5 And 3; 5 Or 3; 5 Xor 3\n", out: "-1 1 7 6\n"},
		{name: "wrap", src: "Dim i As Integer = 2147483647\nPrint i + 1\n", out: "-2147483648\n"},
		{name: "single", src: "Dim f As Single = 0.1\nPrint f; f * 3\n", out: " 0.1 0.3\n"},
		{name: "str val", src: "Print Str(1.5) & \"|\" & Str(-2) & \"|\" & Val(\"12.5\") * 2\n", out: "1.5|-2|25\n"},
		{name: "implicit", src: "Option Explicit Off\ny = 2.5\nPrint y * 2\n", out: " 5\n"},
		{name: "short circuit", src: "Dim z As Integer\nPrint (z <> 0) AndAlso (1 \x5c z > 0); (z = 0) OrElse (1 \x5c z > 0)\n", out: "FalseTrue\n"},
		{name: "end", src: "Print \"a\"\nEnd 3\n", out: "a\n", exit: 3},
		{name: "div zero", src: "Dim z As Integer\nPrint 1 \x5c z\n", stop: interp.StopError, err: 11, line: 2},
		{name: "checked", src: "Option Checked On\nDim i As Integer = 2147483647\ni = i + 1\n", stop: interp.StopError, err: 6, line: 3},
		{name: "cint range", src: "Dim d As Double = 3e9\nPrint CInt(d)\n", stop: interp.StopError, err: 6, line: 2},
	})
}

func TestControlFlowAndCalls(t *testing.T) {
	runCases(t, []runCase{
		{name: "if", src: lines("Dim x As Integer = 5", "If x > 3 Then", "  Print \"big\"", "ElseIf x > 1 Then", "  Print \"mid\"", "Else", "  Print \"small\"", "End If", "If x = 5 Then Print \"five\" Else Print \"other\""), out: "big\nfive\n"},
		{name: "elseif", src: lines("Dim x As Integer = 2", "If x > 3 Then", "  Print \"big\"", "ElseIf x > 1 Then", "  Print \"mid\"", "Else", "  Print \"small\"", "End If"), out: "mid\n"},
		{name: "select", src: lines("Dim i As Integer", "For i = 1 To 6", "  Select Case i", "    Case 1", "      Print \"one\";", "    Case 2, 3", "      Print \"few\";", "    Case 4 To 5", "      Print \"some\";", "    Case Is > 5", "      Print \"many\";", "  End Select", "Next", "Print", "Dim s As String = \"b\"", "Select Case s", "  Case \"a\"", "    Print 1", "  Case \"b\", \"c\"", "    Print 2", "  Case Else", "    Print 3", "End Select"), out: "onefewfewsomesomemany\n 2\n"},
		{name: "for step", src: lines("Dim i As Integer", "For i = 10 To 1 Step -3", "  Print i;", "Next", "Print", "For i = 1 To 0", "  Print \"never\"", "Next", "Print i"), out: " 10 7 4 1\n 1\n"},
		{name: "for double", src: lines("Dim d As Double", "For d = 0 To 1 Step 0.25", "  Print d;", "Next d", "Print"), out: " 0 0.25 0.5 0.75 1\n"},
		{name: "do forms", src: lines("Dim n As Integer", "Do While n < 3", "  n += 1", "Loop", "Print n;", "Do", "  n -= 1", "Loop Until n <= 0", "Print n;", "Do", "  n += 2", "  If n > 5 Then", "    Exit Do", "  End If", "Loop", "Print n;", "While n > 0", "  n -= 4", "Wend", "Print n"), out: " 3 0 6-2\n"},
		{name: "continue", src: lines("Dim i As Integer, s As Integer", "For i = 1 To 5", "  If i Mod 2 = 0 Then", "    Continue For", "  End If", "  s += i", "Next", "Print s"), out: " 9\n"},
		{name: "exit for in select", src: lines("Dim i As Integer", "For i = 1 To 10", "  Select Case i", "    Case 3", "      Exit For", "  End Select", "Next", "Print i"), out: " 3\n"},
		{name: "goto", src: lines("Dim i As Integer", "again:", "i += 1", "If i < 3 Then", "  GoTo again", "End If", "Print i", "GoTo done", "Print \"skipped\"", "done:", "Print \"end\""), out: " 3\nend\n"},
		{name: "recursion", src: lines("Function Fib(n As Integer) As Integer", "  If n < 2 Then", "    Fib = n", "  Else", "    Fib = Fib(n - 1) + Fib(n - 2)", "  End If", "End Function", "Print Fib(15)"), out: " 610\n"},
		{name: "return and exit", src: lines("Function Sign(x As Double) As Integer", "  If x > 0 Then", "    Return 1", "  End If", "  If x < 0 Then", "    Sign = -1", "    Exit Function", "  End If", "  Return 0", "End Function", "Print Sign(2.5); Sign(-1); Sign(0)"), out: " 1-1 0\n"},
		{name: "byref", src: lines("Sub Exchange(ByRef a As Integer, ByRef b As Integer)", "  Dim t As Integer = a", "  a = b", "  b = t", "End Sub", "Sub Bump(ByVal a As Integer)", "  a += 1", "End Sub", "Dim x As Integer = 1, y As Integer = 2", "Exchange x, y", "Bump x", "Print x; y"), out: " 2 1\n"},
		{name: "optional", src: lines("Function Add(a As Integer, Optional b As Integer = 10) As Integer", "  Add = a + b", "End Function", "Print Add(1); Add(1, 2)"), out: " 11 3\n"},
		{name: "static and globals", src: lines("Dim total As Integer", "Sub Acc(ByRef v As Integer)", "  Static calls As Integer", "  calls += 1", "  total += v", "  v = calls", "End Sub", "Dim k As Integer = 5", "Acc k", "Acc k + 1", "Print total; k"), out: " 7 1\n"},
		{name: "parenless call", src: lines("Function Greet() As String", "  Greet = \"hi\"", "End Function", "Print Greet & \"!\"; Greet()"), out: "hi!hi\n"},
		{name: "end in sub", src: lines("Sub Quit()", "  End 4", "End Sub", "Print \"x\"", "Quit", "Print \"y\""), out: "x\n", exit: 4},
		{name: "error in function", src: lines("Function Div(a As Integer, b As Integer) As Integer", "  Div = a \x5c b", "End Function", "Print Div(1, 0)"), stop: interp.StopError, err: 11, line: 2},
	})
}

func TestStmtIDsAndShape(t *testing.T) {
	m := compile(t, "Dim a As Integer\nPrint a\n\nPrint 2\n")
	if m.Level != ir.L0 || m.Entry == nil || m.Entry.Name != "$main" || len(m.Stmts) != 3 || m.Stmts[2].Line != 4 || len(m.Files) != 1 || m.Files[0] != "main.bas" {
		t.Fatalf("module shape: level %s, stmts %+v, files %v", m.Level, m.Stmts, m.Files)
	}
	var ids []int64
	for _, b := range m.Entry.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpStmtMark {
				ids = append(ids, v.AuxInt)
			}
		}
	}
	if len(ids) != 3 || ids[0] != 0 || ids[1] != 1 || ids[2] != 2 {
		t.Fatalf("stmt marks %v", ids)
	}
	found := false
	for _, h := range m.Hosts {
		found = found || h.FullName() == "wb.print_str"
	}
	if !found {
		t.Fatal("wb.print_str is not imported")
	}
}
