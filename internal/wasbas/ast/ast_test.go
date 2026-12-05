package ast

import (
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/source"
)

var (
	_ Expr = (*CallExpr)(nil)
	_ Expr = (*BadExpr)(nil)
	_ Stmt = (*ProcDecl)(nil)
	_ Stmt = (*TypeDecl)(nil)
	_ Stmt = (*LineInputStmt)(nil)
	_ Stmt = (*BadStmt)(nil)
	_ Node = (*CaseItem)(nil)
	_ Node = (*File)(nil)
)

func b(l1, c1, l2, c2 int) Base {
	return Base{S: source.Span{Start: source.Pos{Line: l1, Col: c1}, End: source.Pos{Line: l2, Col: c2}}}
}

func sampleFile() *File {
	x := &Ident{Base: b(1, 5, 1, 6), Name: "x"}
	ty := &TypeRef{Base: b(1, 10, 1, 17), Name: &Ident{Base: b(1, 10, 1, 17), Name: "Integer"}}
	sum := &BinaryExpr{Base: b(1, 20, 1, 25), Op: BinAdd,
		X: &IntLit{Base: b(1, 20, 1, 21), Value: 1, Text: "1"},
		Y: &IntLit{Base: b(1, 24, 1, 25), Value: 2, Text: "2"}}
	dim := &DimStmt{Base: b(1, 1, 1, 25), Vars: []*DimVar{{Base: b(1, 5, 1, 25), Name: x, Type: ty, Init: sum}}}
	pr := &PrintStmt{Base: b(2, 1, 2, 10), Items: []*PrintItem{{Base: b(2, 7, 2, 10),
		Value: &Ident{Base: b(2, 7, 2, 9), Name: "s", Suffix: '$'}, Sep: ';'}}}
	call := &CallStmt{Base: b(3, 1, 3, 13), Name: &Ident{Base: b(3, 1, 3, 7), Name: "Locate"},
		Args: []Expr{nil, &FloatLit{Base: b(3, 10, 3, 13), Value: 2.5, Text: "2.5"}}}
	return &File{Base: b(1, 1, 4, 1), Body: []Stmt{dim, pr, call}}
}

func TestFprint(t *testing.T) {
	var sb strings.Builder
	if err := Fprint(&sb, sampleFile()); err != nil {
		t.Fatal(err)
	}
	want := `File @1:1-4:1
  Body:
    DimStmt @1:1-1:25
      Vars:
        DimVar @1:5-1:25
          Name:
            Ident @1:5-1:6 name="x"
          Type:
            TypeRef @1:10-1:17
              Name:
                Ident @1:10-1:17 name="Integer"
          Init:
            BinaryExpr @1:20-1:25 op=add
              X:
                IntLit @1:20-1:21 value=1 text="1"
              Y:
                IntLit @1:24-1:25 value=2 text="2"
    PrintStmt @2:1-2:10
      Items:
        PrintItem @2:7-2:10 sep=;
          Value:
            Ident @2:7-2:9 name="s" suffix=$
    CallStmt @3:1-3:13
      Name:
        Ident @3:1-3:7 name="Locate"
      Args:
        nil
        FloatLit @3:10-3:13 value=2.5 text="2.5"
`
	if got := sb.String(); got != want {
		t.Fatalf("Fprint =\n%s\nwant\n%s", got, want)
	}
}

func TestFprintScalars(t *testing.T) {
	f := &File{Base: b(1, 1, 1, 30), Body: []Stmt{
		&IfStmt{Base: b(1, 1, 1, 30), Cond: &BoolLit{Base: b(1, 4, 1, 8), Value: true}, SingleLine: true, HasElse: true},
		&ExitStmt{Base: b(1, 1, 1, 9), Kind: BlockFunction},
		&ProcDecl{Base: b(1, 1, 1, 9), Params: []*Param{{Base: b(1, 1, 1, 9), Mode: ModeByRef, Array: true, Rank: 2}}},
	}}
	var sb strings.Builder
	if err := Fprint(&sb, f); err != nil {
		t.Fatal(err)
	}
	want := `File @1:1-1:30
  Body:
    IfStmt @1:1-1:30 hasElse=true singleLine=true
      Cond:
        BoolLit @1:4-1:8 value=true
    ExitStmt @1:1-1:9 kind=function
    ProcDecl @1:1-1:9
      Params:
        Param @1:1-1:9 mode=byref array=true rank=2
`
	if got := sb.String(); got != want {
		t.Fatalf("Fprint =\n%s\nwant\n%s", got, want)
	}
}

func typeNames(n Node, skip func(Node) bool) string {
	var names []string
	Inspect(n, func(m Node) bool {
		names = append(names, strings.TrimPrefix(fmt.Sprintf("%T", m), "*ast."))
		return skip == nil || !skip(m)
	})
	return strings.Join(names, " ")
}

func TestInspectOrderAndSkip(t *testing.T) {
	f := sampleFile()
	want := "File DimStmt DimVar Ident TypeRef Ident BinaryExpr IntLit IntLit PrintStmt PrintItem Ident CallStmt Ident FloatLit"
	if got := typeNames(f, nil); got != want {
		t.Errorf("Inspect order =\n%s\nwant\n%s", got, want)
	}
	skipDim := func(n Node) bool {
		_, ok := n.(*DimStmt)
		return ok
	}
	want = "File DimStmt PrintStmt PrintItem Ident CallStmt Ident FloatLit"
	if got := typeNames(f, skipDim); got != want {
		t.Errorf("Inspect with skip =\n%s\nwant\n%s", got, want)
	}
	loop := &DoStmt{Base: b(1, 1, 3, 10), Test: DoPost, Cond: &BoolLit{Base: b(3, 12, 3, 16)},
		Body: []Stmt{&StopStmt{Base: b(2, 1, 2, 5)}}}
	if got := typeNames(loop, nil); got != "DoStmt StopStmt BoolLit" {
		t.Errorf("post-test Do order = %s", got)
	}
	Inspect(nil, func(Node) bool { t.Fatal("nil must not be visited"); return true })
	var noIdent *Ident
	Inspect(noIdent, func(Node) bool { t.Fatal("typed nil must not be visited"); return true })
}

func TestEnumNames(t *testing.T) {
	cases := []struct{ got, want string }{
		{BinIntDiv.String(), "intdiv"},
		{BinIntDiv.Symbol(), "\x5c"},
		{BinMod.Symbol(), "Mod"},
		{BinOrElse.String(), "orelse"},
		{UnaryNot.String(), "not"},
		{UnaryNeg.Symbol(), "-"},
		{ModeByRef.String(), "byref"},
		{ModeDefault.String(), "default"},
		{AssignConcat.String(), "concat"},
		{CaseRange.String(), "range"},
		{DoPost.String(), "post"},
		{BlockFunction.Title(), "Function"},
		{BlockSelect.String(), "select"},
		{BinaryOp(99).String(), "invalid(99)"},
	}
	for _, c := range cases {
		if c.got != c.want {
			t.Errorf("got %q, want %q", c.got, c.want)
		}
	}
	if AssignIntDiv.Binary() != BinIntDiv || AssignAdd.Binary() != BinAdd || Assign.Binary() != 0 {
		t.Error("AssignOp.Binary is wrong")
	}
}
