package ast

import (
	"reflect"
	"strings"
	"testing"
)

// p4aFile builds a file with every P4a node: a class with a field, a constant,
// a method that holds a multi-line lambda and a Try, and a Default property; an
// interface; an enum; and a TYPE with a field and an operator. Every node gets
// its own line so that the printed spans tell the nodes apart.
func p4aFile() *File {
	line := 0
	next := func() Base {
		line++
		return b(line, 1, line, 9)
	}
	id := func(name string) *Ident { return &Ident{Base: next(), Name: name} }
	ty := func(name string) *TypeRef { return &TypeRef{Base: next(), Name: id(name)} }

	listType := &TypeRef{Base: next(), Name: id("List"), Args: []*TypeRef{ty("ListArg")}}
	field := &FieldDecl{Base: next(), Mods: Mods{Access: AccessPrivate, ReadOnly: true, Span: next().S}, Name: id("items"), Type: listType}
	limit := &ConstItem{Base: next(), Name: id("Limit"), Value: &IntLit{Base: next(), Value: 3, Text: "3"}}
	konst := &ConstStmt{Base: next(), Mods: Mods{Shared: true, Span: next().S}, Items: []*ConstItem{limit}}
	fnType := &TypeRef{Base: next(), Func: &FuncTypeRef{Base: next(), Params: []*TypeRef{ty("FnArg")}, Result: ty("FnResult")}}
	rest := &Param{Base: next(), Name: id("rest"), ParamArray: true, Type: fnType}
	baseCall := &CallExpr{Base: next(), Fun: &SelectorExpr{Base: next(), X: &MyBaseExpr{Base: next()}, Sel: id("baseCall")}, Args: []Expr{&ArrayLit{Base: next(), Elems: []Expr{id("elem")}}}}
	lambda := &LambdaExpr{Base: next(), Sub: true, Multi: true, Params: []*Param{{Base: next(), Name: id("lamParam")}}, Body: []Stmt{&ExprStmt{Base: next(), X: baseCall}}}
	throw := &ThrowStmt{Base: next(), X: &NewExpr{Base: next(), Type: ty("Oops"), Args: []Expr{&NamedArg{Base: next(), Name: id("code"), Value: id("codeValue")}}}}
	cast := &AssignStmt{Base: next(), Target: id("castTarget"), Op: Assign, Value: &CastExpr{Base: next(), Kind: CastTry, X: id("castValue"), Type: ty("CastType")}}
	catch := &CatchClause{Base: next(), Var: id("e"), Type: ty("Exception"), When: &IsExpr{Base: next(), X: id("isLeft"), Y: &NothingLit{Base: next()}, Not: true}, Body: []Stmt{cast}}
	probe := &AssignStmt{Base: next(), Target: id("flag"), Op: Assign, Value: &TypeOfExpr{Base: next(), X: id("probe"), Type: ty("ProbeType")}}
	loop := &ForEachStmt{Base: next(), Var: id("item"), Type: ty("ItemType"), In: id("source"), Body: []Stmt{probe}, NextVar: id("itemNext")}
	try := &TryStmt{Base: next(), Body: []Stmt{throw}, Catches: []*CatchClause{catch}, Finally: []Stmt{loop}, HasFinally: true}
	run := &ProcDecl{Base: next(), Mods: Mods{Access: AccessPublic, Overridable: true}, Name: id("Run"), Params: []*Param{rest}, Body: []Stmt{&AssignStmt{Base: next(), Target: id("handler"), Op: Assign, Value: lambda}, try}}
	pick := &CallExpr{Base: next(), Fun: &GenericExpr{Base: next(), X: id("Pick"), Args: []*TypeRef{ty("PickArg")}}, Args: []Expr{&MeExpr{Base: next()}}}
	get := &Accessor{Base: next(), Body: []Stmt{&ReturnStmt{Base: next(), Value: pick}}}
	set := &Accessor{Base: next(), Param: &Param{Base: next(), Name: id("value")}, Body: []Stmt{&ThrowStmt{Base: next()}}}
	prop := &PropertyDecl{Base: next(), Mods: Mods{Default: true}, Name: id("Item"), Params: []*Param{{Base: next(), Name: id("index")}}, Type: ty("ItemType2"), Get: get, Set: set}
	class := &ClassDecl{Base: next(), Public: true, MustInherit: true, Name: id("Shape"), TypeParams: []*Ident{id("T")}, Inherits: ty("Base"), Implements: []*TypeRef{ty("IShape")}, Members: []Stmt{field, konst, run, prop}}
	area := &ProcDecl{Base: next(), Function: true, Abstract: true, Name: id("Area"), Result: ty("Double")}
	iface := &InterfaceDecl{Base: next(), Name: id("IShape2"), Members: []Stmt{area}}
	enum := &EnumDecl{Base: next(), Name: id("Kind"), Members: []*EnumMember{{Base: next(), Name: id("Circle"), Value: id("CircleValue")}}}
	plus := &ProcDecl{Base: next(), Function: true, Operator: "+", Name: id("+"), TypeParams: []*Ident{id("U")}}
	vec := &TypeDecl{Base: next(), Name: id("Vec"), Fields: []*FieldDecl{{Base: next(), Name: id("X"), Type: ty("Double2"), Init: id("fieldInit")}}, Members: []Stmt{plus}}
	return &File{Base: next(), Body: []Stmt{class, iface, enum, vec}}
}

func printFile(t *testing.T, f *File) string {
	t.Helper()
	var sb strings.Builder
	if err := Fprint(&sb, f); err != nil {
		t.Fatal(err)
	}
	return sb.String()
}

// TestClone checks Clone on a tree with every P4a node: the copy prints the
// same (spans kept), shares no node with the original, keeps sharing inside
// the tree, and leaves nil and typed nil alone.
func TestClone(t *testing.T) {
	orig := p4aFile()
	dup := Clone(orig).(*File)
	want := printFile(t, orig)
	if got := printFile(t, dup); got != want {
		t.Fatalf("clone prints differently:\n--- clone\n%s--- original\n%s", got, want)
	}
	if !strings.Contains(want, `mods="Private ReadOnly"`) || !strings.Contains(want, "kind=try") || !strings.Contains(want, `operator="+"`) {
		t.Errorf("Fprint lost a new scalar:\n%s", want)
	}
	seen := map[uintptr]bool{}
	Inspect(orig, func(n Node) bool {
		seen[reflect.ValueOf(n).Pointer()] = true
		return true
	})
	Inspect(dup, func(n Node) bool {
		if seen[reflect.ValueOf(n).Pointer()] {
			t.Errorf("the clone shares a %T with the original", n)
		}
		return true
	})
	dup.Body[0].(*ClassDecl).Name.Name = "Changed"
	if got := printFile(t, orig); got != want {
		t.Error("changing the clone changed the original")
	}
	shared := &TypeRef{Base: b(1, 8, 1, 9), Name: &Ident{Base: b(1, 8, 1, 9), Name: "T"}}
	dim := &DimStmt{Base: b(1, 1, 1, 9), Vars: []*DimVar{{Base: b(1, 1, 1, 2), Name: &Ident{Name: "a"}, Type: shared}, {Base: b(1, 3, 1, 9), Name: &Ident{Name: "b"}, Type: shared}}}
	cd := Clone(dim).(*DimStmt)
	if cd.Vars[0].Type != cd.Vars[1].Type || cd.Vars[0].Type == shared {
		t.Error("a TypeRef shared by two DimVars must stay shared inside the clone, and only there")
	}
	if Clone(nil) != nil {
		t.Error("Clone(nil) is not nil")
	}
	var noIdent *Ident
	if got, ok := Clone(noIdent).(*Ident); !ok || got != nil {
		t.Errorf("Clone of a typed nil = %#v", got)
	}
}

// TestInspectP4a checks that Inspect reaches a name inside every new container,
// in source order.
func TestInspectP4a(t *testing.T) {
	var names []string
	Inspect(p4aFile(), func(n Node) bool {
		if id, ok := n.(*Ident); ok {
			names = append(names, id.Name)
		}
		return true
	})
	want := "Shape T Base IShape items List ListArg Limit Run rest FnArg FnResult handler lamParam baseCall elem " +
		"Oops code codeValue e Exception isLeft castTarget castValue CastType item ItemType source flag probe ProbeType itemNext " +
		"Item index ItemType2 Pick PickArg value IShape2 Area Double Kind Circle CircleValue Vec X Double2 fieldInit + U"
	if got := strings.Join(names, " "); got != want {
		t.Errorf("Inspect names =\n%s\nwant\n%s", got, want)
	}
}
