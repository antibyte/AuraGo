// Package builtins is the single source of truth for WasBas builtins (Part 0
// section 4.6): names, aliases, overloads and their lowering bindings.
package builtins

import (
	"strings"

	"aurago/internal/wasbas/types"
)

// Kind classifies a builtin.
type Kind uint8

const (
	FuncKind Kind = iota + 1
	SubKind
	ConstKind
	SpecialKind
)

// BindKind says how lowering implements an overload.
type BindKind uint8

const (
	BindIntrinsic BindKind = iota + 1
	BindRtlib
	BindHost
	BindSpecial
	BindConst
	BindPrelude // Target "<module>.<proc>": a private procedure of a prelude module (P4b-20)
)

// Param is one builtin parameter; Type is nil when AnyArray.
type Param struct {
	Name     string
	Type     types.Type
	Optional bool
	Default  *types.ConstValue
	AnyArray bool
}

// Overload is one signature with its binding. Result is TVoid for Subs. Stmt:
// lowering appends the current stmt id (i32) as a trailing argument. ErrCode: the
// host returns an i32 error code; non-zero raises that error.
type Overload struct {
	Params  []Param
	Result  types.Type
	Bind    BindKind
	Target  string
	Stmt    bool
	ErrCode bool
}

// Builtin is one registry entry. Phase is 1 for the P1 builtins, 3 for the P3
// media builtins and 4 for the P4b builtins; DocEN is required.
type Builtin struct {
	Name      string
	Aliases   []string
	Kind      Kind
	Overloads []Overload
	Const     *types.ConstValue
	Suspends  bool
	Phase     int
	Category  string
	DocEN     string
	DocDE     string
	Example   string
	QB        []Overload // non-nil: QB files use these overloads instead of Overloads (P4b-20)
	QBOnly    bool       // the entry exists only in QB files
}

// All lists every builtin in Part 0 table order.
var All = collect()

func collect() []*Builtin {
	var all []*Builtin
	all = append(all, stringBuiltins()...)
	all = append(all, mathBuiltins()...)
	all = append(all, consoleBuiltins()...)
	all = append(all, arrayBuiltins()...)
	all = append(all, gfxBuiltins()...)
	all = append(all, inputBuiltins()...)
	all = append(all, soundBuiltins()...)
	all = append(all, g3dBuiltins()...)
	for _, b := range physBuiltins() {
		if b.Category == "physics" {
			b.Aliases = append(b.Aliases, b.Name+"3D")
		}
		all = append(all, b)
	}
	all = append(all, liveBuiltins()...)
	all = append(all, guiBuiltins()...)
	all = append(all, dataBuiltins()...)
	all = append(all, spriteBuiltins()...)
	all = append(all, studioBuiltins()...)
	all = append(all, serviceBuiltins()...)
	all = append(all, mediaBuiltins()...)
	all = append(all, aiBuiltins()...)
	all = append(all, ttsBuiltins()...)
	all = append(all, animationBuiltins()...)
	all = append(all, physicsPublic...)
	all = append(all, qbBuiltins()...)
	attachQBLists(all)
	return all
}

var index = buildIndex()

func buildIndex() map[string]*Builtin {
	m := make(map[string]*Builtin, 2*len(All))
	for _, b := range All {
		m[strings.ToLower(b.Name)] = b
		for _, a := range b.Aliases {
			m[strings.ToLower(a)] = b
		}
	}
	// The sprite prelude wraps these operations only in programs using Physics2D.
	for _, name := range []string{"physicsstep2d", "drawphysics2d", "removebody2d", "clearphysics2d"} {
		m["__"+name] = m[name]
	}
	for _, b := range physicsPrivate {
		m[strings.ToLower(b.Name)] = b
	}
	return m
}

// Lookup is case-insensitive and includes aliases.
func Lookup(name string) *Builtin { return index[strings.ToLower(name)] }

// Shorthands for the registry tables.
var (
	tI   = types.TInteger
	tL   = types.TLong
	tS   = types.TSingle
	tD   = types.TDouble
	tB   = types.TBoolean
	tStr = types.TString
	tV   = types.TVoid
)

func arg(name string, t types.Type) Param { return Param{Name: name, Type: t} }

func optArg(name string, t types.Type, def int64) Param {
	return Param{Name: name, Type: t, Optional: true, Default: &types.ConstValue{Type: t, I: def}}
}

// optArgF is optArg for a floating-point default.
func optArgF(name string, t types.Type, def float64) Param {
	return Param{Name: name, Type: t, Optional: true, Default: &types.ConstValue{Type: t, F: def}}
}

func ov(bind BindKind, target string, result types.Type, params ...Param) Overload {
	return Overload{Params: params, Result: result, Bind: bind, Target: target}
}

func withStmt(o Overload) Overload {
	o.Stmt = true
	return o
}

func fn(name, category, doc string, aliases []string, overloads ...Overload) *Builtin {
	return &Builtin{Name: name, Aliases: aliases, Kind: FuncKind, Overloads: overloads, Phase: 1, Category: category, DocEN: doc}
}

func sub(name, category, doc string, aliases []string, overloads ...Overload) *Builtin {
	b := fn(name, category, doc, aliases, overloads...)
	b.Kind = SubKind
	return b
}

func special(name, category, doc string, aliases []string) *Builtin {
	b := fn(name, category, doc, aliases, ov(BindSpecial, name, tV))
	b.Kind = SpecialKind
	return b
}

func constant(name, value, doc string) *Builtin {
	b := fn(name, "constant", doc, nil, ov(BindConst, name, tStr))
	b.Kind = ConstKind
	b.Const = &types.ConstValue{Type: types.TString, S: value}
	return b
}

// intConstant is an Integer constant builtin of the given category.
func intConstant(name string, value int64, category, doc string) *Builtin {
	b := fn(name, category, doc, nil, ov(BindConst, name, tI))
	b.Kind = ConstKind
	b.Const = &types.ConstValue{Type: types.TInteger, I: value}
	return b
}
