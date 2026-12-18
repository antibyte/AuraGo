// Package rtlib builds the WasBas runtime library as IR functions, so the
// interpreter and the wasm backend execute identical code (Part 0 D2).
package rtlib

import (
	"sort"
	"unicode/utf16"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// MaxLen is the longest string and the largest array element count (P0-26).
const MaxLen = 16777216

type spec struct {
	sig   string
	build func(g *fn)
}

var specs = map[string]spec{}

func register(name, sig string, build func(g *fn)) {
	if _, dup := specs[name]; dup {
		panic("rtlib: duplicate " + name)
	}
	specs[name] = spec{sig: sig, build: build}
}

// Require returns the IR function "$"+name, adding it (and its dependencies,
// globals and imports) to m on first use. It panics on an unknown name.
func Require(m *ir.Module, name string) *ir.Func {
	if f := m.FuncByName("$" + name); f != nil {
		return f
	}
	sp, ok := specs[name]
	if !ok {
		panic("rtlib: unknown function " + name)
	}
	params, results := parseSig(m, sp.sig)
	f := m.NewFunc("$"+name, ir.FuncRtlib, params, results)
	sp.build(&fn{m: m, f: f, b: f.Entry()})
	return f
}

// Names lists every rtlib function name, sorted.
func Names() []string {
	out := make([]string, 0, len(specs))
	for n := range specs {
		out = append(out, n)
	}
	sort.Strings(out)
	return out
}

func parseSig(m *ir.Module, sig string) ([]ir.Type, []ir.Type) {
	var params, results []ir.Type
	out := &params
	for _, c := range sig {
		if c == '>' {
			out = &results
			continue
		}
		*out = append(*out, sigType(m, c))
	}
	return params, results
}

func sigType(m *ir.Module, c rune) ir.Type {
	switch c {
	case 'i':
		return ir.I32
	case 'l':
		return ir.I64
	case 'f':
		return ir.F32
	case 'd':
		return ir.F64
	case 's':
		return ir.Ref(m.StrType())
	case 'b':
		return ir.Ref(SBType(m))
	case 'r':
		return ir.Ref(RDType(m))
	}
	panic("rtlib: bad signature letter " + string(c))
}

func resultType(rs []ir.Type) ir.Type {
	switch len(rs) {
	case 0:
		return ir.Void
	case 1:
		return rs[0]
	}
	return ir.Tuple(rs...)
}

// global finds a module global by name or adds it.
func global(m *ir.Module, name string, t ir.Type) *ir.Global {
	for _, g := range m.Globals {
		if g.Name == name {
			return g
		}
	}
	return m.AddGlobal(name, t)
}

func u64(x uint64) int64 { return int64(x) }

type vals = []*ir.Value

// fn is a small structured builder over one IR function.
type fn struct {
	m *ir.Module
	f *ir.Func
	b *ir.Block
}

func (g *fn) p(i int) *ir.Value { return g.f.Entry().Params[i] }

func (g *fn) strT() ir.Type { return ir.Ref(g.m.StrType()) }

func (g *fn) v(op ir.Op, t ir.Type, args ...*ir.Value) *ir.Value { return g.b.NewValue(op, t, args...) }

func (g *fn) i32(n int64) *ir.Value {
	x := g.v(ir.OpConstI32, ir.I32)
	x.AuxInt = int64(int32(n))
	return x
}

func (g *fn) i64(n int64) *ir.Value {
	x := g.v(ir.OpConstI64, ir.I64)
	x.AuxInt = n
	return x
}

func (g *fn) f64(f float64) *ir.Value {
	x := g.v(ir.OpConstF64, ir.F64)
	x.AuxF = f
	return x
}

func (g *fn) bin(op ir.Op, a, b *ir.Value) *ir.Value { return g.v(op, a.Type, a, b) }

func (g *fn) cmp(op ir.Op, a, b *ir.Value) *ir.Value { return g.v(op, ir.I32, a, b) }

func (g *fn) add(a, b *ir.Value) *ir.Value { return g.bin(ir.OpAdd, a, b) }

func (g *fn) sub(a, b *ir.Value) *ir.Value { return g.bin(ir.OpSub, a, b) }

func (g *fn) mul(a, b *ir.Value) *ir.Value { return g.bin(ir.OpMul, a, b) }

func (g *fn) ext(x *ir.Value) *ir.Value { return g.v(ir.OpExtendS, ir.I64, x) }

func (g *fn) wrap(x *ir.Value) *ir.Value { return g.v(ir.OpWrap, ir.I32, x) }

func (g *fn) sel(c, a, b *ir.Value) *ir.Value { return g.v(ir.OpSelect, a.Type, c, a, b) }

func (g *fn) min(a, b *ir.Value) *ir.Value { return g.sel(g.cmp(ir.OpLt, a, b), a, b) }

func (g *fn) max(a, b *ir.Value) *ir.Value { return g.sel(g.cmp(ir.OpGt, a, b), a, b) }

// sign returns -1, 0 or 1 comparing the i32 values a and b.
func (g *fn) sign(a, b *ir.Value) *ir.Value {
	return g.sel(g.cmp(ir.OpLt, a, b), g.i32(-1), g.sel(g.cmp(ir.OpGt, a, b), g.i32(1), g.i32(0)))
}

func (g *fn) heapOp(op ir.Op, t ir.Type, h *ir.HeapType, args ...*ir.Value) *ir.Value {
	x := g.v(op, t, args...)
	x.Heap = h
	return x
}

func (g *fn) slen(s *ir.Value) *ir.Value {
	return g.heapOp(ir.OpDataLen, ir.I32, g.m.StrType(), s)
}

func (g *fn) sget(s, i *ir.Value) *ir.Value {
	return g.heapOp(ir.OpDataGet, ir.I32, g.m.StrType(), s, i)
}

func (g *fn) sset(s, i, u *ir.Value) {
	g.heapOp(ir.OpDataSet, ir.Void, g.m.StrType(), s, i, u)
}

func (g *fn) snew(n, unit *ir.Value) *ir.Value {
	return g.heapOp(ir.OpDataNew, g.strT(), g.m.StrType(), n, unit)
}

func (g *fn) scopy(dst, di, src, si, n *ir.Value) {
	g.heapOp(ir.OpDataCopy, ir.Void, g.m.StrType(), dst, di, src, si, n)
}

// substr copies n units of s starting at the 0-based offset off (both in range).
func (g *fn) substr(s, off, n *ir.Value) *ir.Value {
	r := g.snew(n, g.i32(0))
	g.scopy(r, g.i32(0), s, off, n)
	return r
}

func (g *fn) cstr(text string) *ir.Value {
	x := g.v(ir.OpConstStr, g.strT())
	x.AuxInt = int64(g.m.AddString(utf16.Encode([]rune(text))))
	return x
}

func (g *fn) call(name string, args ...*ir.Value) *ir.Value {
	callee := Require(g.m, name)
	x := g.v(ir.OpCall, resultType(callee.Results), args...)
	x.Func = callee
	return x
}

func (g *fn) host(name string, args ...*ir.Value) *ir.Value {
	h := host.Use(g.m, "wb."+name)
	x := g.v(ir.OpCallHost, resultType(h.Results), args...)
	x.AuxInt = int64(h.Index)
	x.Sym = h.FullName()
	return x
}

func (g *fn) gget(gl *ir.Global) *ir.Value {
	x := g.v(ir.OpGlobalGet, gl.Type)
	x.Global = gl
	return x
}

func (g *fn) gset(gl *ir.Global, val *ir.Value) {
	x := g.v(ir.OpGlobalSet, ir.Void, val)
	x.Global = gl
}

func (g *fn) ret(vs ...*ir.Value) { g.b.SetReturn(vs...) }

// raise ends the current block with "raise num, stmt; unreachable".
func (g *fn) raise(num int64, stmt *ir.Value) {
	g.v(ir.OpRaise, ir.Void, g.i32(num), stmt)
	g.b.SetUnreachable()
}

// raiseIf raises num when cond != 0 and continues in a new block otherwise.
func (g *fn) raiseIf(cond *ir.Value, num int64, stmt *ir.Value) {
	bad := g.f.NewBlock()
	cont := g.f.NewBlock()
	g.b.SetIf(cond, ir.Edge{To: bad}, ir.Edge{To: cont})
	g.b = bad
	g.raise(num, stmt)
	g.b = cont
}

// ifElse builds a two-way branch whose arms yield values of the given types.
func (g *fn) ifElse(cond *ir.Value, types []ir.Type, then, els func() vals) vals {
	tb, eb, join := g.f.NewBlock(), g.f.NewBlock(), g.f.NewBlock()
	res := make(vals, len(types))
	for i, t := range types {
		res[i] = join.AddParam(t)
	}
	g.b.SetIf(cond, ir.Edge{To: tb}, ir.Edge{To: eb})
	g.b = tb
	tv := then()
	g.b.SetJump(join, tv...)
	g.b = eb
	ev := els()
	g.b.SetJump(join, ev...)
	g.b = join
	return res
}

// while carries vars through a loop header; body runs while cond(vars) != 0
// and returns the next vars. It returns the vars at loop exit.
func (g *fn) while(vars vals, cond func(v vals) *ir.Value, body func(v vals) vals) vals {
	head, bodyB, exit := g.f.NewBlock(), g.f.NewBlock(), g.f.NewBlock()
	hv := make(vals, len(vars))
	ev := make(vals, len(vars))
	for i, x := range vars {
		hv[i] = head.AddParam(x.Type)
		ev[i] = exit.AddParam(x.Type)
	}
	g.b.SetJump(head, vars...)
	g.b = head
	c := cond(hv)
	g.b.SetIf(c, ir.Edge{To: bodyB}, ir.Edge{To: exit, Args: hv})
	g.b = bodyB
	nv := body(hv)
	g.b.SetJump(head, nv...)
	g.b = exit
	return ev
}

// loop runs body for i in [from, to).
func (g *fn) loop(from, to *ir.Value, body func(i *ir.Value)) {
	g.while(vals{from}, func(v vals) *ir.Value { return g.cmp(ir.OpLt, v[0], to) }, func(v vals) vals {
		body(v[0])
		return vals{g.add(v[0], g.i32(1))}
	})
}

// scanFwd returns the first index in [from, to) where scanning stops, or to.
// skip=true advances over units equal to u; skip=false advances until a unit equals u.
func (g *fn) scanFwd(s, from, to *ir.Value, u int64, skip bool) *ir.Value {
	zero := g.i32(0)
	vs := g.while(vals{from, zero},
		func(v vals) *ir.Value {
			return g.bin(ir.OpAnd, g.cmp(ir.OpLt, v[0], to), g.cmp(ir.OpEq, v[1], zero))
		},
		func(v vals) vals {
			adv := g.cmp(ir.OpEq, g.sget(s, v[0]), g.i32(u))
			if !skip {
				adv = g.cmp(ir.OpEq, adv, zero)
			}
			return vals{g.sel(adv, g.add(v[0], g.i32(1)), v[0]), g.cmp(ir.OpEq, adv, zero)}
		})
	return vs[0]
}

// scanBack returns e in [lo, to] such that e == lo or s[e-1] != u, scanning down from to.
func (g *fn) scanBack(s, lo, to *ir.Value, u int64) *ir.Value {
	zero, one := g.i32(0), g.i32(1)
	vs := g.while(vals{to, zero},
		func(v vals) *ir.Value {
			return g.bin(ir.OpAnd, g.cmp(ir.OpGt, v[0], lo), g.cmp(ir.OpEq, v[1], zero))
		},
		func(v vals) vals {
			hit := g.cmp(ir.OpEq, g.sget(s, g.sub(v[0], one)), g.i32(u))
			return vals{g.sel(hit, g.sub(v[0], one), v[0]), g.cmp(ir.OpEq, hit, zero)}
		})
	return vs[0]
}
