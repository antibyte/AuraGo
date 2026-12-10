package lower

import (
	"math"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/types"
)

// declareStructs creates one HStruct "T_<Name>" per TYPE, in dependency order (nested TYPEs first).
func (l *lowerer) declareStructs() {
	for _, st := range l.prog.Types {
		fields := make([]ir.Field, len(st.Fields))
		for i, f := range st.Fields {
			fields[i] = ir.Field{Name: f.Name, Type: l.irType(f.Type)}
		}
		l.structs[st] = l.m.StructType("T_"+st.IRName(), fields)
	}
}

// genFunc returns the generated function name, building it on first use.
func (l *lowerer) genFunc(name string, params, results []ir.Type, build func(fs *fnState)) *ir.Func {
	if f := l.gen[name]; f != nil {
		return f
	}
	f := l.m.NewFunc(name, ir.FuncGen, params, results)
	l.gen[name] = f
	fs := newFnState(l, nil, f)
	fs.sealed[f.Entry()] = true
	fs.b = f.Entry()
	build(fs)
	f.RemoveUnreachable()
	return f
}

// newFunc is $new_<Name>: a fresh value with default fields.
func (l *lowerer) newFunc(st *types.StructType) *ir.Func {
	h := l.structs[st]
	return l.genFunc("$new_"+st.IRName(), nil, []ir.Type{ir.Ref(h)}, func(fs *fnState) {
		vals := make([]*ir.Value, len(st.Fields))
		for i, f := range st.Fields {
			if at, ok := f.Type.(*types.ArrayType); ok && len(f.Dims) > 0 {
				vals[i] = fs.fixedArray(at, f.Dims)
				continue
			}
			vals[i] = fs.zero(f.Type)
		}
		obj := fs.dop(ir.OpStructNew, ir.Ref(h), h, vals...)
		fs.cur().SetReturn(obj)
	})
}

// copyFunc is $copy_<Name>(dst, src): deep copy (strings shared, nested TYPEs and fixed arrays copied).
func (l *lowerer) copyFunc(st *types.StructType) *ir.Func {
	h := l.structs[st]
	ref := ir.Ref(h)
	return l.genFunc("$copy_"+st.IRName(), []ir.Type{ref, ref}, nil, func(fs *fnState) {
		dst, src := fs.f.Entry().Params[0], fs.f.Entry().Params[1]
		for i, f := range st.Fields {
			v := fs.sget(h, src, i)
			switch ft := f.Type.(type) {
			case *types.StructType:
				fs.copyCall(ft, fs.sget(h, dst, i), v)
			case *types.ArrayType:
				fs.copyArrayData(ft, fs.sget(h, dst, i), v)
			default:
				fs.sset(h, dst, i, v)
			}
		}
		fs.cur().SetReturn()
	})
}

// fixedArray allocates a fixed array field with constant bounds. Bounds that a Dim would
// reject raise when the field is allocated: 9 for a bound outside the Integer range or a
// negative length, 7 for more than rtlib.MaxLen elements. So every array object keeps
// 0 <= len <= MaxLen and lb + len - 1 inside the Integer range, which the optimizer's range
// pass relies on (P5a change request C5-3).
func (fs *fnState) fixedArray(t *types.ArrayType, dims []types.Dim) *ir.Value {
	var lbs, lens []*ir.Value
	total, bad := int64(1), int64(0)
	for _, d := range dims {
		n := d.Upper - d.Lower + 1
		switch {
		case bad != 0:
		case d.Lower < math.MinInt32 || d.Upper > math.MaxInt32 || n < 0:
			bad = 9
		case n > rtlib.MaxLen || total*n > rtlib.MaxLen:
			bad = 7
		default:
			total *= n
		}
		lbs = append(lbs, fs.i32(d.Lower))
		lens = append(lens, fs.i32(n))
	}
	if bad != 0 {
		fail, ok := fs.f.NewBlock(), fs.f.NewBlock()
		fs.cur().SetIf(fs.i32(1), ir.Edge{To: fail}, ir.Edge{To: ok})
		fs.seal(fail)
		fs.seal(ok)
		fs.b = fail
		fs.raise(fs.i32(bad))
		fs.b = ok
		total = 1
	}
	return fs.arrayObj(t, fs.newData(t, fs.i32(total)), lbs, lens)
}

// copyArrayData copies the elements of two arrays with identical constant bounds.
func (fs *fnState) copyArrayData(t *types.ArrayType, dst, src *ir.Value) {
	h, dh := fs.arrHeap(t)
	dd, sd := fs.sget(h, dst, 0), fs.sget(h, src, 0)
	n := fs.dop(ir.OpDataLen, ir.I32, dh, sd)
	if st, ok := t.Elem.(*types.StructType); ok {
		et := fs.l.irType(st)
		fs.loopN(n, func(k *ir.Value) {
			fs.copyCall(st, fs.dop(ir.OpDataGet, et, dh, dd, k), fs.dop(ir.OpDataGet, et, dh, sd, k))
		})
		return
	}
	fs.dop(ir.OpDataCopy, ir.Void, dh, dd, fs.i32(0), sd, fs.i32(0), n)
}

func (fs *fnState) copyCall(st *types.StructType, dst, src *ir.Value) {
	fs.v(ir.OpCall, ir.Void, dst, src).Func = fs.l.copyFunc(st)
}

func (fs *fnState) newStruct(st *types.StructType) *ir.Value {
	f := fs.l.newFunc(st)
	v := fs.v(ir.OpCall, f.Results[0])
	v.Func = f
	return v
}

// assignStruct copies src deeply into the existing value at lv (P0-9).
func (fs *fnState) assignStruct(lv lval, src *ir.Value) {
	st, ok := lv.t.(*types.StructType)
	if !ok {
		panic(internalf("TYPE assignment to %s", lv.t))
	}
	fs.copyCall(st, lv.load(), src)
}

func (fs *fnState) fieldLval(e *ast.SelectorExpr) lval {
	f := fs.l.info.Fields[e]
	if f == nil {
		panic(internalf("field %s is not resolved", e.Sel.Name))
	}
	base, bt := fs.exprT(e.X)
	st, ok := bt.(*types.StructType)
	if !ok {
		panic(internalf("field access on %s", bt))
	}
	h := fs.l.structs[st]
	return lval{t: f.Type, load: func() *ir.Value { return fs.sget(h, base, f.Index) }, store: func(v *ir.Value) { fs.sset(h, base, f.Index, v) }}
}

// copyInParams copies every ByVal TYPE parameter at entry, so the caller's value is never changed.
func (fs *fnState) copyInParams() {
	if fs.proc == nil {
		return
	}
	for _, ps := range fs.proc.Params {
		st, ok := ps.Type.(*types.StructType)
		if !ok || ps.Param == nil || ps.Param.ByRef {
			continue
		}
		c := fs.newStruct(st)
		fs.copyCall(st, c, fs.readVar(ps))
		fs.writeVar(ps, c)
	}
}
