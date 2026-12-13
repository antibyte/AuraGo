package sema

import (
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

type checked struct {
	file *ast.File
	res  *Result
	fs   *source.FileSet
	all  []diag.Diagnostic
}

// checkText parses and checks src as "main.bas" and merges the parse and sema
// diagnostics (CheckSource arrives in Task A13).
func checkText(t *testing.T, src string) checked {
	t.Helper()
	fs := source.NewFileSet()
	file, parseDiags := parser.ParseFile(fs.Add("main.bas", src))
	res := Check(fs, []*ast.File{file}, DefaultOptions())
	all := append(append([]diag.Diagnostic{}, parseDiags...), res.Diags...)
	diag.Sort(all)
	return checked{file: file, res: res, fs: fs, all: all}
}

// codes renders the diagnostics of one severity as "CODE@line:col"; when only
// is given, other codes are skipped.
func codes(ds []diag.Diagnostic, sev diag.Severity, only ...diag.Code) string {
	var out []string
	for _, d := range ds {
		if d.Severity != sev || (len(only) > 0 && !hasCode(only, d.Code)) {
			continue
		}
		out = append(out, fmt.Sprintf("%s@%d:%d", d.Code, d.Span.Start.Line, d.Span.Start.Col))
	}
	return strings.Join(out, " ")
}

func hasCode(list []diag.Code, code diag.Code) bool {
	for _, c := range list {
		if c == code {
			return true
		}
	}
	return false
}

func messages(ds []diag.Diagnostic) string {
	var b strings.Builder
	for _, d := range ds {
		fmt.Fprintf(&b, "%s @%d:%d %s\n", d.Code, d.Span.Start.Line, d.Span.Start.Col, d.Message)
	}
	return b.String()
}

func (k checked) mustClean(t *testing.T) {
	t.Helper()
	if got := codes(k.all, diag.Error); got != "" {
		t.Fatalf("unexpected errors: %s\n%s", got, messages(k.all))
	}
}

func typeName(t types.Type) string {
	if t == nil {
		return "<nil>"
	}
	return t.String()
}

func symbolNames(list []*Symbol) string {
	parts := make([]string, len(list))
	for i, s := range list {
		parts[i] = s.Name + " " + typeName(s.Type)
	}
	return strings.Join(parts, ", ")
}

func initOf(f *ast.File, i int) ast.Expr { return f.Body[i].(*ast.DimStmt).Vars[0].Init }

func TestProgramTables(t *testing.T) {
	k := checkText(t, "Type Rect\n    tl As Point\n    br As Point\nEnd Type\n"+
		"Type Point\n    x As Integer\n    y As Integer\nEnd Type\n"+
		"Const Max = 10\nDim total As Long\nDim Shared names(Max) As String\n"+
		"Sub Show(r As Rect, Optional times As Integer = 2)\n    Static calls As Integer\n    Dim i As Integer = times\nEnd Sub\n"+
		"Function Area(r As Rect) As Long\n    Dim w As Long = r.br.x - r.tl.x\nEnd Function\n")
	k.mustClean(t)
	p := k.res.Program
	var names []string
	for i, st := range p.Types {
		if st.Index != i {
			t.Errorf("Types[%d].Index = %d", i, st.Index)
		}
		names = append(names, st.Name)
	}
	if got := strings.Join(names, " "); got != "Point Rect" {
		t.Errorf("Types = %s, want dependency order Point Rect", got)
	}
	if got := symbolNames(p.Globals); got != "total Long, names String()" {
		t.Errorf("Globals = %s", got)
	}
	if got := symbolNames(p.Statics); got != "calls Integer" {
		t.Errorf("Statics = %s", got)
	}
	if len(p.Procs) != 2 || p.Procs[0].Sig.String() != "Sub(Rect, Integer)" || p.Procs[1].Sig.String() != "Function(Rect) As Long" {
		t.Fatalf("Procs = %+v", p.Procs)
	}
	show := p.Procs[0]
	if d := show.Sig.Params[1].Default; d == nil || d.I != 2 || !show.Sig.Params[1].Optional {
		t.Errorf("times default = %+v", d)
	}
	if got := symbolNames(show.Params); got != "r Rect, times Integer" {
		t.Errorf("Show params = %s", got)
	}
	if got := symbolNames(show.Locals); got != "i Integer" {
		t.Errorf("Show locals = %s", got)
	}
	if r := p.Procs[1].Result; r == nil || r.Kind != SymResult || r.Type != types.TLong || show.Result != nil {
		t.Errorf("results: Area %+v, Show %+v", p.Procs[1].Result, show.Result)
	}
	if len(p.Main.Body) != 3 || p.Main.Sym != nil || p.Main.Name != "" {
		t.Errorf("Main = %d statements, name %q", len(p.Main.Body), p.Main.Name)
	}
	for i, s := range p.Symbols {
		if s.ID != i {
			t.Fatalf("Symbols[%d].ID = %d", i, s.ID)
		}
	}
	if !p.Options.Explicit || p.Options.Checked {
		t.Errorf("Options = %+v", p.Options)
	}
}

func TestDeclarationErrors(t *testing.T) {
	cases := []struct{ src, want string }{
		{"Dim a As Integer\nDim a As Long\n", "WB2002@2:5"},
		{"Sub S(x As Integer, x As Long)\nEnd Sub\n", "WB2002@1:21"},
		{"Sub S()\n    Dim x As Integer\n    Dim x As Long\nEnd Sub\n", "WB2002@3:9"},
		{"Dim x As Integer\nSub S()\n    Dim x As Long\nEnd Sub\n", ""},
		{"Sub S()\nEnd Sub\nDim s As Integer\n", "WB2002@3:5"},
		{"Type T\n    a As Integer\n    a As Long\nEnd Type\n", "WB2002@3:5"},
		{"Static s As Integer\n", "WB2016@1:1"},
		{"Dim v\n", "WB2009@1:5"},
		{"Function F()\nEnd Function\n", "WB2009@1:10"},
		{"Dim p As Pointt\n", "WB2006@1:10"},
		{"Type A\n    b As B\nEnd Type\nType B\n    a As A\nEnd Type\n", "WB2118@1:6"},
		{"Type N\n    n As N\nEnd Type\n", "WB2118@1:6"},
		{"Type T\n    a(\"x\") As Integer\nEnd Type\n", "WB2109@2:5"},
		{"Sub S(Optional a As Integer = 1, b As Integer)\nEnd Sub\n", "WB2012@1:34"},
		{"Sub S(Optional a As Integer)\nEnd Sub\n", "WB2013@1:16"},
		{"Dim n% As Integer\n", "WB4004@1:5"},
		{"Dim i As Integer = 3000000000\n", "WB2113@1:20"},
		{"Dim b As Boolean = 1\n", "WB2104@1:20"},
		{"Dim l As Long = 5\nDim i As Integer = l\n", "WB2105@2:20"},
		{"Dim s = \"a\" + 1\n", "WB2102@1:13"},
		{"Dim t = -\"a\"\n", "WB2103@1:9"},
		{"Const Z = 1 \x5c 0\n", "WB2114@1:11"},
		{"Sub S()\n    Dim n As Integer\n    Const C = n\nEnd Sub\n", "WB2112@3:15"},
		{"Type P\n    x As Integer\nEnd Type\nDim p As P\nDim a = p.z\nDim n As Integer\nDim b = n.x\n", "WB2110@5:11 WB2111@7:9"},
		{"Dim a = b\n", "WB2001@1:9"},
		{"x:\nx:\n", "WB2008@2:1"},
		{"Dim a(3) As Integer\nReDim a(5)\n", "WB2116@2:7"},
		{"Dim m(,) As Integer\nReDim m(5)\n", "WB2117@2:7"},
		{"Dim x As Integer\nReDim x(5)\n", "WB2107@2:7"},
		{"Dim d() As Integer\nReDim d(5) As String\n", "WB2104@2:15"},
		{"Dim d() As Integer\nReDim Preserve d(1 To 5)\n", ""},
		{"Dim x As Integer\nErase x\n", "WB2107@2:7"},
	}
	for _, c := range cases {
		k := checkText(t, c.src)
		if got := codes(k.all, diag.Error); got != c.want {
			t.Errorf("%q:\n got  %s\n want %s\n%s", c.src, got, c.want, messages(k.all))
		}
	}
}

func TestInferredTypesAndFolding(t *testing.T) {
	k := checkText(t, "Dim a = 7 \x5c 2\nDim b = 7 / 2\nDim c = 1! / 3!\nDim d = 2 ^ 2\nDim e = \"n\" & 5\n"+
		"Dim f = 5 > 3\nDim g = True And 3\nDim h = 3000000000\nDim k = -2147483648\n"+
		"Dim m = -2147483648%\nDim n = 2.5 \x5c 1\nDim o = 1& + 1\nDim p = 1.5! * 2\nDim q = 5 Mod 3\n")
	k.mustClean(t)
	want := "a Integer, b Double, c Single, d Double, e String, f Boolean, g Integer, h Long, " +
		"k Long, m Integer, n Long, o Long, p Single, q Integer"
	if got := symbolNames(k.res.Program.Globals); got != want {
		t.Errorf("Globals =\n%s\nwant\n%s", got, want)
	}
	single := types.NewFloat(types.TSingle, float64(float32(1)/float32(3))).String()
	values := []string{"3", "3.5", single, "4", "\"n5\"", "True", "3", "3000000000", "-2147483648", "-2147483648", "2", "2", "3", "2"}
	for i, w := range values {
		v, ok := k.res.Info.Consts[initOf(k.file, i)]
		if !ok || v.String() != w {
			t.Errorf("const %d = %v (%v), want %s", i, v, ok, w)
		}
	}
	div := initOf(k.file, 1).(*ast.BinaryExpr)
	if k.res.Info.Convert[div.X] != types.TDouble || k.res.Info.Convert[div.Y] != types.TDouble {
		t.Error("the operands of / must convert to Double")
	}
	cat := initOf(k.file, 4).(*ast.BinaryExpr)
	if _, ok := k.res.Info.Convert[cat.Y]; ok || k.res.Info.Types[cat] != types.TString {
		t.Error("& must not convert its operands and must give String")
	}
}

func TestConversionsRecorded(t *testing.T) {
	k := checkText(t, "Dim l As Long = 1\nDim d As Double = 1\nDim s As Single = 0.1\nDim i As Integer = 2.5\n"+
		"Dim j As Integer = 2.0\nDim x As Double = 2\nDim y As Integer = x * 2\n")
	k.mustClean(t)
	want := []types.Type{types.TLong, types.TDouble, types.TSingle, types.TInteger, types.TInteger, types.TDouble, types.TInteger}
	for i, w := range want {
		if got := k.res.Info.Convert[initOf(k.file, i)]; got != w {
			t.Errorf("Convert[init %d] = %v, want %v", i, got, w)
		}
	}
	if got := codes(k.all, diag.Warning, "WB3101"); got != "WB3101@4:20 WB3101@7:20" {
		t.Errorf("WB3101 warnings = %q", got)
	}
	mul := initOf(k.file, 6).(*ast.BinaryExpr)
	if k.res.Info.Convert[mul.Y] != types.TDouble || k.res.Info.Types[mul] != types.TDouble {
		t.Error("x * 2 must be Double with the 2 converted")
	}
}

func TestIndex(t *testing.T) {
	k := checkText(t, "Const K = 2\nType P\n    x As Integer\nEnd Type\nDim g As P\n"+
		"Sub S(a As Integer)\n    Dim b As Integer = a + K + g.x\nL1:\nEnd Sub\n")
	k.mustClean(t)
	ix := k.res.Index
	var decls []string
	for _, d := range ix.Decls {
		decls = append(decls, fmt.Sprintf("%d %s %s %q @%d:%d c%d", d.ID, d.Kind, d.Name, d.Type, d.Span.Start.Line, d.Span.Start.Col, d.Container))
	}
	wantDecls := []string{
		"0 type P \"P\" @2:6 c-1",
		"1 field x \"Integer\" @3:5 c0",
		"2 constant K \"Integer\" @1:7 c-1",
		"3 sub S \"Sub(Integer)\" @6:5 c-1",
		"4 parameter a \"Integer\" @6:7 c3",
		"5 label L1 \"\" @8:1 c3",
		"6 variable g \"P\" @5:5 c-1",
		"7 variable b \"Integer\" @7:9 c3",
	}
	if got, want := strings.Join(decls, "\n"), strings.Join(wantDecls, "\n"); got != want {
		t.Errorf("decls =\n%s\nwant\n%s", got, want)
	}
	var refs []string
	for _, r := range ix.Refs {
		refs = append(refs, fmt.Sprintf("%d@%d:%d", r.Decl, r.Span.Start.Line, r.Span.Start.Col))
	}
	if got := strings.Join(refs, " "); got != "0@5:10 4@7:24 2@7:28 6@7:32 1@7:34" {
		t.Errorf("refs = %s", got)
	}
	js := ix.JSON(k.fs)
	if len(js.Decls) != 8 || js.Decls[0].File != "main.bas" || js.Decls[0].Range.Start != (diag.JSONPos{Line: 2, Col: 6}) || len(js.Refs) != 5 || js.Refs[4].Decl != 1 {
		t.Errorf("JSON = %+v", js)
	}
}

func TestDataTable(t *testing.T) {
	k := checkText(t, "Data 1, \"two\", -3.5\nFirst:\nData &H10, 2D1\nSub S()\n    Data 7\nEnd Sub\nLast:\n")
	k.mustClean(t)
	p := k.res.Program
	var items []string
	for _, d := range p.Data {
		if d.String {
			items = append(items, d.Text)
		} else {
			items = append(items, fmt.Sprintf("%s=%g", d.Text, d.Num))
		}
	}
	if got := strings.Join(items, " "); got != "1=1 two -3.5=-3.5 &H10=16 2D1=20 7=7" {
		t.Errorf("Data = %s", got)
	}
	first, last := p.Main.Labels["first"], p.Main.Labels["last"]
	if first == nil || last == nil || p.DataLabels[first] != 3 || p.DataLabels[last] != 6 {
		t.Errorf("DataLabels: first %v last %v map %v", first, last, p.DataLabels)
	}
}

func TestExplicitOff(t *testing.T) {
	k := checkText(t, "Option Explicit Off\nDim a = b + 1\n")
	k.mustClean(t)
	p := k.res.Program
	if got := symbolNames(p.Globals); got != "b Double, a Double" || p.Options.Explicit {
		t.Errorf("Globals = %s, options %+v", got, p.Options)
	}
	if b := p.Globals[0]; b.Decl.IsValid() || b.Storage != StorageGlobal || !b.Used {
		t.Errorf("implicit b = %+v", b)
	}
}

func TestNoFiles(t *testing.T) {
	r := Check(source.NewFileSet(), nil, DefaultOptions())
	if r.Program == nil || r.Program.Main == nil || r.Index == nil || r.HasErrors() {
		t.Fatalf("empty check: %+v", r)
	}
}

func TestCalls(t *testing.T) {
	k := checkText(t, "Function Add(a As Integer, Optional b As Integer = 10) As Integer\n"+
		"    Dim r As Integer = a + b\nEnd Function\n"+
		"Sub Inc(ByRef x As Integer, ByRef y As Long)\nEnd Sub\n"+
		"Dim n As Integer = Add(1)\nDim m As Integer = Add(1, 2)\nDim l As Long\n"+
		"Inc n, l\nInc n + 1, 5\n"+
		"Dim s As String = Left$(\"abc\", 2)\nDim v As Double = Sqr(2)\nDim w As Double = Timer\n"+
		"Dim arr(3) As Integer\nDim e As Integer = arr(2)\nDim u As Integer = UBound(arr)\n")
	k.mustClean(t)
	info := k.res.Info
	callAt := func(n ast.Node) *Call {
		t.Helper()
		cl := info.Calls[n]
		if cl == nil {
			t.Fatalf("no call recorded for %T at %v", n, n.Span().Start)
		}
		return cl
	}
	add := callAt(initOf(k.file, 2))
	if add.Kind != CallUser || add.Proc.Name != "Add" || add.Args[1] != nil || add.Defaults[1] == nil || add.Defaults[1].I != 10 || add.Defaults[0] != nil || add.Result != types.TInteger {
		t.Errorf("Add(1) = %+v", add)
	}
	if two := callAt(initOf(k.file, 3)); two.Defaults[1] != nil || two.Args[1] == nil {
		t.Errorf("Add(1, 2) = %+v", two)
	}
	byRef := callAt(k.file.Body[5])
	if len(byRef.ByRefOut) != 2 || !byRef.ByRefOut[0] || !byRef.ByRefOut[1] {
		t.Errorf("Inc n, l ByRefOut = %v", byRef.ByRefOut)
	}
	if n := info.Uses[k.file.Body[5].(*ast.CallStmt).Args[0].(*ast.Ident)]; n == nil || !n.Written || !n.Used {
		t.Errorf("n after ByRef = %+v", n)
	}
	temp := callAt(k.file.Body[6])
	if temp.ByRefOut[0] || temp.ByRefOut[1] || info.Convert[temp.Args[1]] != types.TLong {
		t.Errorf("Inc n + 1, 5 = %+v", temp)
	}
	if left := callAt(initOf(k.file, 7)); left.Kind != CallBuiltin || left.Builtin.Name != "Left" || left.Overload.Target != "rt_str_left" {
		t.Errorf("Left$ = %+v", left)
	}
	sqr := callAt(initOf(k.file, 8))
	if sqr.Overload.Target != "rt_sqr" || info.Convert[sqr.Args[0]] != types.TDouble || sqr.Result != types.TDouble {
		t.Errorf("Sqr(2) = %+v", sqr)
	}
	if timer := callAt(initOf(k.file, 9)); timer.Builtin.Name != "Timer" || len(timer.Args) != 0 {
		t.Errorf("Timer = %+v", timer)
	}
	elem := initOf(k.file, 11).(*ast.CallExpr)
	if ix := info.Indexes[elem]; ix == nil || ix.Array.String() != "Integer()" || len(ix.Subscripts) != 1 || info.Types[elem] != types.TInteger {
		t.Errorf("arr(2) index = %+v", info.Indexes[elem])
	}
	ub := callAt(initOf(k.file, 12))
	if ub.Overload.Target != "ubound" || ub.Args[1] != nil || ub.Defaults[1] == nil || ub.Defaults[1].I != 1 {
		t.Errorf("UBound(arr) = %+v", ub)
	}
}

func TestCallErrors(t *testing.T) {
	cases := []struct{ src, want string }{
		{"Sub S(a As Integer)\nEnd Sub\nS\n", "WB2010@3:1"},
		{"Sub S()\nEnd Sub\nDim x As Integer = S()\n", "WB2005@3:20"},
		{"Sub S()\nEnd Sub\nDim y = S\n", "WB2005@3:9"},
		{"Dim x As Integer\nx 1\n", "WB2004@2:1"},
		{"Dim y = Foo(1)\n", "WB2001@1:9"},
		{"Dim s As String = Left(1, 2)\n", "WB2011@1:19"},
		{"Dim n As Integer\nDim y = n(1)\n", "WB2107@2:9"},
		{"Dim y = CRLF(1)\n", "WB2107@1:9"},
		{"Dim a(2, 2) As Integer\nDim y = a(1)\n", "WB2108@2:9"},
		{"Sub T(ByRef x As Long)\nEnd Sub\nDim i As Integer\nT i\n", "WB2015@4:3"},
		{"Dim l As Long = 5\nDim a(3) As Integer\nDim y = a(l)\n", "WB2105@3:11"},
		{"Dim y = Len()\n", "WB2010@1:9"},
		{"Function F(a As Integer, Optional b As Integer = 1) As Integer\nEnd Function\nDim y = F()\n", "WB2010@3:9"},
		{"Sub V(v() As Double)\nEnd Sub\nDim a(3) As Integer\nV a\n", "WB2101@4:3"},
		{"Function Seven() As Integer\nEnd Function\nDim y As Integer = Seven + Seven()\n", ""},
	}
	for _, c := range cases {
		k := checkText(t, c.src)
		if got := codes(k.all, diag.Error); got != c.want {
			t.Errorf("%q:\n got  %s\n want %s\n%s", c.src, got, c.want, messages(k.all))
		}
	}
}

func TestByRefAliasWarning(t *testing.T) {
	k := checkText(t, "Dim g As Integer\nSub P(ByRef a As Integer, ByRef b As Integer)\n    Dim t As Integer = g\nEnd Sub\nP g, g\n")
	k.mustClean(t)
	if got := codes(k.all, diag.Warning, "WB3204"); got != "WB3204@5:3 WB3204@5:6" {
		t.Errorf("WB3204 = %q\n%s", got, messages(k.all))
	}
}

func TestStatementErrors(t *testing.T) {
	k := checkText(t, "Const K = 1\nDim n As Integer\nDim s As String\nDim a(3) As Integer\n"+
		"K = 2\na = 1\nInput s, a\nLine Input n\nIf s Then n = 1\nFor s = 1 To 3\nNext\n"+
		"GoTo Nowhere\nLen(s) = 1\nn += \"x\"\nSelect Case n\nCase \"a\"\nEnd Select\nPrint a\n"+
		"If n > 0 Then\n    Dim inner As Integer = n\n    If n > 1 Then\n        Dim inner As Long\n    End If\nEnd If\n")
	want := "WB2003@5:1 WB4001@6:1 WB4001@7:10 WB2104@8:12 WB2106@9:4 WB2115@10:5 WB2007@12:6 " +
		"WB2014@13:1 WB2102@14:6 WB2102@16:6 WB2101@18:7 WB2002@22:13"
	if got := codes(k.all, diag.Error); got != want {
		t.Errorf("errors:\n got  %s\n want %s\n%s", got, want, messages(k.all))
	}
	all := messages(k.all)
	for _, text := range []string{"Assignment needs a variable, array element or field", "'Array assignment' is not supported"} {
		if !strings.Contains(all, text) {
			t.Errorf("missing message %q in\n%s", text, all)
		}
	}
}

func TestStatementInfo(t *testing.T) {
	k := checkText(t, "Dim total As Long\nDim d As Double = 1\nDim i As Integer\nDim words As String\n"+
		"For i = 1 To 10 Step 2\n    total += i\nNext i\n"+
		"d /= 4\nwords &= 1\n"+
		"Select Case d\nCase 1 To 3, Is > 2.5\n    total = 0\nEnd Select\n"+
		"If total > 0 Then\n    Dim tmp As Integer = 1\n    total = tmp\nElse\n    Dim tmp As String = \"x\"\n    words = tmp\nEnd If\n"+
		"GoTo Done\nDone:\nRestore Done\n"+
		"Function Twice(x As Integer) As Integer\n    Twice = x * 2\nEnd Function\n")
	k.mustClean(t)
	info, body := k.res.Info, k.file.Body
	loop := body[4].(*ast.ForStmt)
	iSym := info.Uses[loop.Var]
	if iSym == nil || iSym.Name != "i" || info.Uses[loop.NextVar] != iSym || !iSym.Written || !iSym.Used {
		t.Fatalf("For variable = %+v, Next variable = %+v", iSym, info.Uses[loop.NextVar])
	}
	add := loop.Body[0].(*ast.AssignStmt)
	if got := typeName(info.Convert[add.Value]); got != "Long" {
		t.Errorf("total += i converts i to %s, want Long", got)
	}
	if got := typeName(info.Convert[body[5].(*ast.AssignStmt).Value]); got != "Double" {
		t.Errorf("d /= 4 converts 4 to %s, want Double", got)
	}
	if to, ok := info.Convert[body[6].(*ast.AssignStmt).Value]; ok {
		t.Errorf("words &= 1 converts its operand to %s", typeName(to))
	}
	items := body[7].(*ast.SelectStmt).Cases[0].Items
	if typeName(info.Convert[items[0].X]) != "Double" || typeName(info.Convert[items[0].Y]) != "Double" {
		t.Errorf("Case 1 To 3 bounds convert to %s and %s", typeName(info.Convert[items[0].X]), typeName(info.Convert[items[0].Y]))
	}
	if to, ok := info.Convert[items[1].X]; ok {
		t.Errorf("Is > 2.5 converts to %s", typeName(to))
	}
	if got := symbolNames(k.res.Program.Main.Locals); got != "tmp Integer, tmp String" {
		t.Errorf("Main locals = %s", got)
	}
	if got := symbolNames(k.res.Program.Globals); got != "total Long, d Double, i Integer, words String" {
		t.Errorf("Globals = %s", got)
	}
	label := body[10].(*ast.LabelStmt)
	goTo, restore := body[9].(*ast.GoToStmt), body[11].(*ast.RestoreStmt)
	if info.Labels[goTo.Label] != label || info.Labels[restore.Label] != label {
		t.Errorf("label targets = %v, %v", info.Labels[goTo.Label], info.Labels[restore.Label])
	}
	if sym := info.Uses[goTo.Label]; sym == nil || sym.Kind != SymLabel || sym.Label != label {
		t.Errorf("GoTo label symbol = %+v", sym)
	}
	set := body[12].(*ast.ProcDecl).Body[0].(*ast.AssignStmt).Target.(*ast.Ident)
	p := k.res.Program.Procs[0]
	if info.Results[set] != p || info.Uses[set] != p.Result || !p.Result.Written {
		t.Errorf("Twice = x * 2: Results %v, Uses %+v", info.Results[set], info.Uses[set])
	}
}

func TestFlowWarnings(t *testing.T) {
	k := checkText(t, "Dim unused As Integer\nDim kept As Integer\nkept = 1\n"+
		"Sub S()\n    Print \"a\"\n    Exit Sub\n    Print \"b\"\n    Print \"c\"\nagain:\n    Print \"d\"\nEnd Sub\n"+
		"Function NoValue() As Integer\n    Print \"x\"\nEnd Function\n"+
		"Function Stops() As Integer\n    End\nEnd Function\n"+
		"Function Fine() As Integer\n    Return 1\nEnd Function\n"+
		"End\nPrint \"after\"\nData 1, 2\n")
	k.mustClean(t)
	want := "WB3001@1:5 WB3002@7:5 WB3003@12:10 WB3002@22:1"
	if got := codes(k.all, diag.Warning, "WB3001", "WB3002", "WB3003"); got != want {
		t.Errorf("warnings:\n got  %s\n want %s\n%s", got, want, messages(k.all))
	}
}

func TestCheckSource(t *testing.T) {
	res := CheckSource("main.bas", "x = 1\nPrint x\n", DefaultOptions())
	if got := codes(res.Diags, diag.Error); got != "WB2001@1:1 WB2001@2:7" {
		t.Errorf("Explicit On: %s", got)
	}
	res = CheckSource("main.bas", "x = 1\nPrint x\n", Options{Explicit: false, Checked: true})
	if res.HasErrors() || len(res.Files) != 1 || res.FileSet.Path(0) != "main.bas" || !res.Program.Options.Checked {
		t.Fatalf("Explicit Off: %d files, options %+v\n%s", len(res.Files), res.Program.Options, messages(res.Diags))
	}
	if got := symbolNames(res.Program.Globals); got != "x Double" {
		t.Errorf("implicit globals = %s", got)
	}
	res = CheckSource("main.bas", "Print 1 +\nPrint y\n", DefaultOptions())
	if got := codes(res.Diags, diag.Error); got != "WB1010@1:10 WB2001@2:7" {
		t.Errorf("parse and sema errors = %s", got)
	}
}

func TestCheckProject(t *testing.T) {
	p := project.FromFiles([]project.File{
		{Path: "wasbas.json", Text: `{"entry": "src/app.bas", "backend": {"queries": {}}, "options": {"explicit": false, "checked": true, "fast": 1}, "extra": true}`},
		{Path: "src/app.bas", Text: "x = 1\nPrint x\n"},
		{Path: "main.bas", Text: "* 1\n"},
	})
	res := CheckProject(p)
	if res.HasErrors() || len(res.Files) != 1 || res.Files[0].Source.Path != "src/app.bas" {
		t.Fatalf("%d files, diagnostics:\n%s", len(res.Files), messages(res.Diags))
	}
	if o := res.Program.Options; o.Explicit || !o.Checked {
		t.Errorf("manifest options = %+v", o)
	}
	var fields []string
	for _, d := range res.Diags {
		if d.Code == "WB6003" {
			fields = append(fields, d.Args["field"])
		}
	}
	if got := strings.Join(fields, " "); got != "extra options.fast" {
		t.Errorf("WB6003 fields = %q", got)
	}
}

func TestCheckProjectErrors(t *testing.T) {
	many := make([]project.File, 201)
	for i := range many {
		many[i] = project.File{Path: fmt.Sprintf("f%03d.bas", i), Text: "Print 1\n"}
	}
	entry := project.File{Path: "main.bas", Text: "Print 1\n"}
	cases := []struct {
		name  string
		files []project.File
		want  string
	}{
		{"invalid json", []project.File{{Path: "wasbas.json", Text: "{"}, entry}, "WB6002@0:0"},
		{"oversized manifest", []project.File{{Path: "wasbas.json", Text: `{"dialect": "default"}` + strings.Repeat(" ", project.MaxManifestBytes)}, entry}, "WB6002@0:0"},
		{"qb dialect", []project.File{{Path: "wasbas.json", Text: `{"dialect": "qb"}`}, entry}, ""},
		{"missing entry", []project.File{{Path: "wasbas.json", Text: `{"entry": "nope.bas"}`}, entry}, "WB6004@0:0"},
		{"no files", nil, "WB6004@0:0"},
		{"long line", []project.File{{Path: "main.bas", Text: "Print 1\n" + strings.Repeat("x", 10001) + "\n"}}, "WB5004@2:1"},
		{"too large", []project.File{{Path: "main.bas", Text: strings.Repeat("a", 2<<20+1)}}, "WB5003@0:0"},
		{"too many files", many, "WB5005@0:0"},
	}
	for _, c := range cases {
		res := CheckProject(project.FromFiles(c.files))
		if res == nil || res.Program == nil || res.Info == nil || res.Index == nil || res.FileSet == nil {
			t.Fatalf("%s: incomplete result %+v", c.name, res)
		}
		if got := codes(res.Diags, diag.Error); got != c.want {
			t.Errorf("%s: errors = %s, want %s\n%s", c.name, got, c.want, messages(res.Diags))
		}
	}
	if res := CheckProject(nil); res == nil || res.Program == nil || !res.HasErrors() {
		t.Fatal("CheckProject(nil) must return a result with WB6004")
	}
}

// TestCheckProjectQBModule checks the dialect records of a modern entry that
// imports a module the manifest makes QB (CR-B3, P4b-4, P4b-9).
func TestCheckProjectQBModule(t *testing.T) {
	res := CheckProject(project.FromFiles([]project.File{
		{Path: "wasbas.json", Text: `{"dialect": "qb"}`},
		{Path: "main.bas", Text: "'$DIALECT: MODERN\nImport Util\nHello\n"},
		{Path: "util.bas", Text: "SUB Hello\n    PRINT 1\nEND SUB\n"},
	}))
	if res.HasErrors() {
		t.Fatalf("diagnostics:\n%s", messages(res.Diags))
	}
	got := map[string]string{}
	for _, m := range res.Program.Modules {
		got[m.Name] = fmt.Sprintf("%s qb=%v explicit=%v", m.Dialect, res.Program.QBFiles[m.File.Source.ID], m.Explicit)
	}
	if got["main"] != "modern qb=false explicit=true" || got["util"] != "qb qb=true explicit=false" || len(res.Program.QBFiles) != 1 {
		t.Errorf("modules = %v, QBFiles = %v", got, res.Program.QBFiles)
	}
	if !res.Program.Options.Checked {
		t.Error("a program with a QB file runs checked (P4b-9)")
	}
}
