package lower

import (
	"strconv"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/types"
)

// The copy codec of thread messages (threads design section 4.5, plan C2 and C6). A value is
// written into a $sb as UTF-16 units and read back from a $rd:
//
//	scalars     i32 (2 units), i64 (4 units), a float as the bits of an i32 or i64
//	String      i32 length, then the units
//	TYPE        its fields in order
//	array       i32 rank, a (lb, len) i32 pair per dimension, then every element
//	object      i32 0 for Nothing; i32 1, i32 cid and the fields of the class for a first visit;
//	            i32 2 and the i32 visit index n for an object that was seen before
//	Function    nothing; a non-Nothing value raises error 5
//
// The first visit of an object overwrites its cid with -(n+1), where n is its place in the side
// list ($par_marks, $par_cids), so a negative cid is a back-reference. $par_unmark puts every cid
// back. The decoder numbers the objects in the same order and keeps them in $par_tab. Both lists
// belong to one top-level value: every top-level encode ends with $par_unmark (also before the
// error 5 raise), and every top-level decode starts with $par_ntab = 0 and ends with $par_untab.
// Both clear the entries they used, so the side lists do not keep the last graph reachable. Error 7 (a message above
// rtlib.MaxLen) comes from rt_sb_add* and is always fatal, so it needs no unmarking.

// codecState holds the module globals of the side lists, made on first use.
type codecState struct {
	marks, cids, nmarks *ir.Global // encoder side list: object, original cid, count
	tab, ntab           *ir.Global // decoder table: object, count
	dObj, dInt          *ir.HeapType
}

// codec returns the codec globals, creating them on first use.
func (l *lowerer) codec() *codecState {
	if l.cdc == nil {
		obj := l.objectHeap()
		c := &codecState{dObj: l.m.DataType(ir.Ref(obj)), dInt: l.m.DataType(ir.I32)}
		c.marks = l.m.AddGlobal("$par_marks", ir.Ref(c.dObj))
		c.cids = l.m.AddGlobal("$par_cids", ir.Ref(c.dInt))
		c.nmarks = l.m.AddGlobal("$par_n", ir.I32)
		c.tab = l.m.AddGlobal("$par_tab", ir.Ref(c.dObj))
		c.ntab = l.m.AddGlobal("$par_tn", ir.I32)
		l.cdc = c
	}
	return l.cdc
}

// codecKey is the name part of the codec functions of type t (plan C6). Byte and UShort have
// their own keys, because arrays of them store 8 and 16 bits unsigned.
func (l *lowerer) codecKey(t types.Type) string {
	switch t.Kind() {
	case types.Integer, types.Enum:
		return "i32"
	case types.Boolean:
		return "bool"
	case types.Byte:
		return "u8"
	case types.SByte:
		return "i8"
	case types.Short:
		return "i16"
	case types.UShort:
		return "u16"
	case types.Long:
		return "i64"
	case types.Single:
		return "f32"
	case types.Double:
		return "f64"
	case types.String, types.FixedString, types.Scalar:
		return "str"
	case types.Array:
		a := t.(*types.ArrayType)
		return "arr" + strconv.Itoa(a.Rank) + "_" + l.elemKey(a.Elem)
	case types.Struct:
		return "st_" + t.(*types.StructType).IRName()
	case types.Class, types.Interface, types.Nothing:
		return "obj"
	case types.Proc:
		return "fn"
	}
	panic(internalf("type %s has no codec", t))
}

// elemKey is codecKey for an array element: an array of a class has its own IR type, so the
// class name is part of the key.
func (l *lowerer) elemKey(t types.Type) string {
	if ct, ok := t.(*types.ClassType); ok {
		return "obj_" + ct.IRName()
	}
	return l.codecKey(t)
}

// composite reports whether values of t are coded by a generated function.
func composite(t types.Type) bool {
	switch t.Kind() {
	case types.Array, types.Struct, types.Class, types.Interface, types.Nothing:
		return true
	}
	return false
}

// hasObjects reports whether a value of t can hold an object, which is what needs the side
// lists.
func hasObjects(t types.Type, seen map[types.Type]bool) bool {
	switch t := t.(type) {
	case *types.ArrayType:
		return hasObjects(t.Elem, seen)
	case *types.StructType:
		if seen[t] {
			return false
		}
		seen[t] = true
		for _, f := range t.Fields {
			if hasObjects(f.Type, seen) {
				return true
			}
		}
		return false
	}
	switch t.Kind() {
	case types.Class, types.Interface, types.Nothing:
		return true
	}
	return false
}

func sbType(l *lowerer) ir.Type { return ir.Ref(rtlib.SBType(l.m)) }
func rdType(l *lowerer) ir.Type { return ir.Ref(rtlib.RDType(l.m)) }

// callVoid calls a generated function that never raises and has no result.
func (fs *fnState) callVoid(f *ir.Func, args ...*ir.Value) {
	fs.v(ir.OpCall, ir.Void, args...).Func = f
}

// encTop encodes the top-level value v of type t into the builder sb and restores the cids.
func (fs *fnState) encTop(v *ir.Value, t types.Type, sb *ir.Value) {
	fs.encV(v, t, sb)
	if hasObjects(t, map[types.Type]bool{}) {
		fs.callVoid(fs.l.unmarkFunc())
	}
}

// decTop decodes a top-level value of type t from the reader rd.
func (fs *fnState) decTop(rd *ir.Value, t types.Type) *ir.Value {
	if hasObjects(t, map[types.Type]bool{}) {
		fs.gset(fs.l.codec().ntab, fs.i32(0))
		v := fs.decV(rd, t)
		fs.callVoid(fs.l.untabFunc())
		return v
	}
	return fs.decV(rd, t)
}

// encV writes v of type t into sb.
func (fs *fnState) encV(v *ir.Value, t types.Type, sb *ir.Value) {
	switch t.Kind() {
	case types.Integer, types.Boolean, types.Enum, types.Byte, types.SByte, types.Short, types.UShort:
		fs.rt("rt_sb_add_i32", sb, v)
	case types.Long:
		fs.rt("rt_sb_add_i64", sb, v)
	case types.Single:
		fs.rt("rt_sb_add_i32", sb, fs.v(ir.OpBits, ir.I32, v))
	case types.Double:
		fs.rt("rt_sb_add_i64", sb, fs.v(ir.OpBits, ir.I64, v))
	case types.String, types.FixedString, types.Scalar:
		fs.rt("rt_sb_add_i32", sb, fs.dop(ir.OpDataLen, ir.I32, fs.l.str, v))
		fs.rt("rt_sb_add", sb, v)
	case types.Proc:
		// A Function value cannot be copied: Nothing is fine, anything else is error 5.
		ok, bad := fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(fs.v(ir.OpTestNull, ir.I32, v), ok, bad)
		fs.start(bad)
		fs.callVoid(fs.l.unmarkFunc())
		fs.raise(fs.i32(5))
		fs.start(ok)
	default:
		arg := v
		if t.Kind() != types.Array && t.Kind() != types.Struct {
			arg = fs.refTo(v, fs.l.objectHeap())
		}
		fs.callFunc(fs.l.encFunc(t), arg, sb)
	}
}

// decV reads a value of type t from rd.
func (fs *fnState) decV(rd *ir.Value, t types.Type) *ir.Value {
	switch t.Kind() {
	case types.Integer, types.Boolean, types.Enum, types.Byte, types.SByte, types.Short, types.UShort:
		return fs.rt("rt_rd_i32", rd)
	case types.Long:
		return fs.rt("rt_rd_i64", rd)
	case types.Single:
		return fs.v(ir.OpBits, ir.F32, fs.rt("rt_rd_i32", rd))
	case types.Double:
		return fs.v(ir.OpBits, ir.F64, fs.rt("rt_rd_i64", rd))
	case types.String, types.FixedString, types.Scalar:
		return fs.rt("rt_rd_str", rd)
	case types.Proc:
		return fs.null(t)
	}
	v := fs.callFunc(fs.l.decFunc(t), rd)
	if t.Kind() == types.Class {
		return fs.refTo(v, fs.l.irType(t).Heap)
	}
	return v
}

// encFunc is $enc_<key>(v, sb) of a composite type; every object type shares $enc_obj.
func (l *lowerer) encFunc(t types.Type) *ir.Func {
	switch t.Kind() {
	case types.Array:
		a := t.(*types.ArrayType)
		return l.genFunc("$enc_"+l.codecKey(t), []ir.Type{l.irType(t), sbType(l)}, nil, func(fs *fnState) {
			arr, sb := fs.f.Entry().Params[0], fs.f.Entry().Params[1]
			h, dh := fs.arrHeap(a)
			fs.rt("rt_sb_add_i32", sb, fs.i32(int64(a.Rank)))
			for d := 0; d < a.Rank; d++ {
				fs.rt("rt_sb_add_i32", sb, fs.sget(h, arr, 1+2*d))
				fs.rt("rt_sb_add_i32", sb, fs.sget(h, arr, 2+2*d))
			}
			data := fs.sget(h, arr, 0)
			et := l.irType(a.Elem)
			fs.loopN(fs.dop(ir.OpDataLen, ir.I32, dh, data), func(k *ir.Value) {
				fs.encV(fs.dop(ir.OpDataGet, et, dh, data, k), a.Elem, sb)
			})
			fs.cur().SetReturn()
		})
	case types.Struct:
		st := t.(*types.StructType)
		return l.genFunc("$enc_"+l.codecKey(t), []ir.Type{l.irType(t), sbType(l)}, nil, func(fs *fnState) {
			v, sb := fs.f.Entry().Params[0], fs.f.Entry().Params[1]
			h := l.structs[st]
			for i, f := range st.Fields {
				fs.encV(fs.sget(h, v, i), f.Type, sb)
			}
			fs.cur().SetReturn()
		})
	}
	return l.encObjFunc()
}

// decFunc is $dec_<key>(rd) of a composite type.
func (l *lowerer) decFunc(t types.Type) *ir.Func {
	switch t.Kind() {
	case types.Array:
		a := t.(*types.ArrayType)
		return l.genFunc("$dec_"+l.codecKey(t), []ir.Type{rdType(l)}, []ir.Type{l.irType(t)}, func(fs *fnState) {
			rd := fs.f.Entry().Params[0]
			fs.raiseUnless(fs.v(ir.OpEq, ir.I32, fs.rt("rt_rd_i32", rd), fs.i32(int64(a.Rank))))
			var lbs, lens []*ir.Value
			var total *ir.Value
			for d := 0; d < a.Rank; d++ {
				lb, n := fs.rt("rt_rd_i32", rd), fs.rt("rt_rd_i32", rd)
				fs.raiseUnless(fs.v(ir.OpGe, ir.I32, n, fs.i32(0)))
				lbs, lens = append(lbs, lb), append(lens, n)
				if total == nil {
					total = n
				} else {
					total = fs.rt("rt_arr_mul", total, n, fs.stmtVal())
				}
			}
			_, dh := fs.arrHeap(a)
			data := fs.newData(a, total)
			fs.loopN(total, func(k *ir.Value) {
				fs.dop(ir.OpDataSet, ir.Void, dh, data, k, fs.decV(rd, a.Elem))
			})
			fs.cur().SetReturn(fs.arrayObj(a, data, lbs, lens))
		})
	case types.Struct:
		st := t.(*types.StructType)
		return l.genFunc("$dec_"+l.codecKey(t), []ir.Type{rdType(l)}, []ir.Type{l.irType(t)}, func(fs *fnState) {
			rd := fs.f.Entry().Params[0]
			h := l.structs[st]
			obj := fs.newStruct(st)
			for i, f := range st.Fields {
				v := fs.decV(rd, f.Type)
				if a, ok := f.Type.(*types.ArrayType); ok && len(f.Dims) > 0 {
					ah, _ := fs.arrHeap(a)
					fs.sset(ah, v, 1+2*a.Rank, fs.i32(1))
				}
				fs.sset(h, obj, i, v)
			}
			fs.cur().SetReturn(obj)
		})
	}
	return l.decObjFunc()
}

// encSliceTop writes the rows vlo..vhi of the array arr (clamped to its first dimension) into sb
// in the layout of a whole array whose first dimension is only those rows (plan C6, $enc_slice_).
func (fs *fnState) encSliceTop(arr, vlo, vhi, sb *ir.Value, t *types.ArrayType) {
	fs.callFunc(fs.l.encSliceFunc(t), arr, vlo, vhi, sb)
	if hasObjects(t, map[types.Type]bool{}) {
		fs.callVoid(fs.l.unmarkFunc())
	}
}

// decSliceTop reads such an array from rd and writes its rows back into arr ($dec_slice_).
func (fs *fnState) decSliceTop(arr, rd *ir.Value, t *types.ArrayType) {
	objs := hasObjects(t, map[types.Type]bool{})
	if objs {
		fs.gset(fs.l.codec().ntab, fs.i32(0))
	}
	fs.callFunc(fs.l.decSliceFunc(t), arr, rd)
	if objs {
		fs.callVoid(fs.l.untabFunc())
	}
}

// rowSize is the number of elements of one row of arr: the product of the lengths of the
// dimensions after the first.
func (fs *fnState) rowSize(h *ir.HeapType, arr *ir.Value, rank int) *ir.Value {
	size := fs.i32(1)
	for d := 1; d < rank; d++ {
		size = fs.v(ir.OpMul, ir.I32, size, fs.sget(h, arr, 2+2*d))
	}
	return size
}

// encSliceFunc is $enc_slice_<key>(a, vlo, vhi, sb). The first dimension of the written array
// runs from max(lb, vlo) to min(ub, vhi) (empty when they cross); the other dimensions are whole.
func (l *lowerer) encSliceFunc(a *types.ArrayType) *ir.Func {
	return l.genFunc("$enc_slice_"+l.codecKey(a), []ir.Type{l.irType(a), ir.I32, ir.I32, sbType(l)}, nil, func(fs *fnState) {
		p := fs.f.Entry().Params
		arr, vlo, vhi, sb := p[0], p[1], p[2], p[3]
		h, dh := fs.arrHeap(a)
		lb0, n0 := fs.sget(h, arr, 1), fs.sget(h, arr, 2)
		ub0 := fs.v(ir.OpSub, ir.I32, fs.v(ir.OpAdd, ir.I32, lb0, n0), fs.i32(1))
		rlo := fs.v(ir.OpSelect, ir.I32, fs.v(ir.OpGt, ir.I32, vlo, lb0), vlo, lb0)
		rhi := fs.v(ir.OpSelect, ir.I32, fs.v(ir.OpLt, ir.I32, vhi, ub0), vhi, ub0)
		cnt := fs.v(ir.OpAdd, ir.I32, fs.v(ir.OpSub, ir.I32, rhi, rlo), fs.i32(1))
		cnt = fs.v(ir.OpSelect, ir.I32, fs.v(ir.OpLt, ir.I32, cnt, fs.i32(0)), fs.i32(0), cnt)
		rlo = fs.v(ir.OpSelect, ir.I32, fs.v(ir.OpEq, ir.I32, cnt, fs.i32(0)), lb0, rlo)
		fs.rt("rt_sb_add_i32", sb, fs.i32(int64(a.Rank)))
		fs.rt("rt_sb_add_i32", sb, rlo)
		fs.rt("rt_sb_add_i32", sb, cnt)
		for d := 1; d < a.Rank; d++ {
			fs.rt("rt_sb_add_i32", sb, fs.sget(h, arr, 1+2*d))
			fs.rt("rt_sb_add_i32", sb, fs.sget(h, arr, 2+2*d))
		}
		row := fs.rowSize(h, arr, a.Rank)
		first := fs.v(ir.OpMul, ir.I32, fs.v(ir.OpSub, ir.I32, rlo, lb0), row)
		total := fs.v(ir.OpMul, ir.I32, cnt, row)
		data := fs.sget(h, arr, 0)
		et := l.irType(a.Elem)
		fs.loopN(total, func(k *ir.Value) {
			fs.encV(fs.dop(ir.OpDataGet, et, dh, data, fs.v(ir.OpAdd, ir.I32, first, k)), a.Elem, sb)
		})
		fs.cur().SetReturn()
	})
}

// decSliceFunc is $dec_slice_<key>(a, rd): it reads an array written by $enc_slice_ (or the
// whole slice array of a worker) and stores its rows into a. Rank, the other dimensions and the
// row range must match a, else error 5.
func (l *lowerer) decSliceFunc(a *types.ArrayType) *ir.Func {
	return l.genFunc("$dec_slice_"+l.codecKey(a), []ir.Type{l.irType(a), rdType(l)}, nil, func(fs *fnState) {
		p := fs.f.Entry().Params
		arr, rd := p[0], p[1]
		h, dh := fs.arrHeap(a)
		fs.raiseUnless(fs.v(ir.OpEq, ir.I32, fs.rt("rt_rd_i32", rd), fs.i32(int64(a.Rank))))
		lb, cnt := fs.rt("rt_rd_i32", rd), fs.rt("rt_rd_i32", rd)
		fs.raiseUnless(fs.v(ir.OpGe, ir.I32, cnt, fs.i32(0)))
		for d := 1; d < a.Rank; d++ {
			rlb, rn := fs.rt("rt_rd_i32", rd), fs.rt("rt_rd_i32", rd)
			fs.raiseUnless(fs.v(ir.OpAnd, ir.I32, fs.v(ir.OpEq, ir.I32, rlb, fs.sget(h, arr, 1+2*d)), fs.v(ir.OpEq, ir.I32, rn, fs.sget(h, arr, 2+2*d))))
		}
		lb0, n0 := fs.sget(h, arr, 1), fs.sget(h, arr, 2)
		off := fs.v(ir.OpSub, ir.I32, lb, lb0)
		fits := fs.v(ir.OpAnd, ir.I32, fs.v(ir.OpGe, ir.I32, off, fs.i32(0)), fs.v(ir.OpLe, ir.I32, fs.v(ir.OpAdd, ir.I32, off, cnt), n0))
		fs.raiseUnless(fs.v(ir.OpOr, ir.I32, fs.v(ir.OpEq, ir.I32, cnt, fs.i32(0)), fits))
		row := fs.rowSize(h, arr, a.Rank)
		first := fs.v(ir.OpMul, ir.I32, off, row)
		total := fs.v(ir.OpMul, ir.I32, cnt, row)
		data := fs.sget(h, arr, 0)
		fs.loopN(total, func(k *ir.Value) {
			fs.dop(ir.OpDataSet, ir.Void, dh, data, fs.v(ir.OpAdd, ir.I32, first, k), fs.decV(rd, a.Elem))
		})
		fs.cur().SetReturn()
	})
}

// raiseUnless raises error 5 (a damaged message) unless the Boolean c holds.
func (fs *fnState) raiseUnless(c *ir.Value) {
	ok, bad := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(c, ok, bad)
	fs.start(bad)
	fs.raise(fs.i32(5))
	fs.start(ok)
}

// codecClasses are the classes the object codec knows: every class that can be instantiated.
func (l *lowerer) codecClasses() []*types.ClassType {
	var out []*types.ClassType
	for _, ct := range l.prog.Classes {
		if !ct.MustInherit {
			out = append(out, ct)
		}
	}
	return out
}

// encObjFunc is $enc_obj(v, sb): one dispatcher over every class (plan C6).
func (l *lowerer) encObjFunc() *ir.Func {
	obj := l.objectHeap()
	return l.genFunc("$enc_obj", []ir.Type{ir.Ref(obj), sbType(l)}, nil, func(fs *fnState) {
		v, sb := fs.f.Entry().Params[0], fs.f.Entry().Params[1]
		nothing, live := fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(fs.v(ir.OpTestNull, ir.I32, v), nothing, live)
		fs.start(nothing)
		fs.rt("rt_sb_add_i32", sb, fs.i32(0))
		fs.cur().SetReturn()
		fs.start(live)
		cid := fs.sget(obj, v, 0)
		seen, first := fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(fs.v(ir.OpLt, ir.I32, cid, fs.i32(0)), seen, first)
		fs.start(seen)
		fs.rt("rt_sb_add_i32", sb, fs.i32(2))
		fs.rt("rt_sb_add_i32", sb, fs.v(ir.OpSub, ir.I32, fs.i32(-1), cid))
		fs.cur().SetReturn()
		fs.start(first)
		n := fs.v(ir.OpCall, ir.I32, v, cid)
		n.Func = l.markFunc()
		fs.sset(obj, v, 0, fs.v(ir.OpSub, ir.I32, fs.i32(-1), n))
		fs.rt("rt_sb_add_i32", sb, fs.i32(1))
		fs.rt("rt_sb_add_i32", sb, cid)
		bad := fs.f.NewBlock()
		blocks := make([]*ir.Block, len(l.prog.Classes))
		cases := make([]ir.Edge, len(l.prog.Classes))
		for i, ct := range l.prog.Classes {
			cases[i] = ir.Edge{To: bad}
			if !ct.MustInherit {
				blocks[i] = fs.f.NewBlock()
				cases[i] = ir.Edge{To: blocks[i]}
			}
		}
		fs.cur().SetSwitch(cid, cases, ir.Edge{To: bad})
		for i, ct := range l.prog.Classes {
			if blocks[i] == nil {
				continue
			}
			fs.start(blocks[i])
			fs.callFunc(l.encClassFunc(ct), fs.refTo(v, l.classHeap(ct)), sb)
			fs.cur().SetReturn()
		}
		fs.start(bad)
		fs.callVoid(l.unmarkFunc())
		fs.raise(fs.i32(5))
	})
}

// encClassFunc is $enc_cls_<IRName>(v, sb): the fields of class ct, base fields first.
func (l *lowerer) encClassFunc(ct *types.ClassType) *ir.Func {
	h := l.classHeap(ct)
	return l.genFunc("$enc_cls_"+ct.IRName(), []ir.Type{ir.Ref(h), sbType(l)}, nil, func(fs *fnState) {
		v, sb := fs.f.Entry().Params[0], fs.f.Entry().Params[1]
		for i, f := range ct.Fields {
			fs.encV(fs.sget(h, v, i+1), f.Type, sb)
		}
		fs.cur().SetReturn()
	})
}

// decObjFunc is $dec_obj(rd): the object, Nothing, or an earlier object of the same value.
func (l *lowerer) decObjFunc() *ir.Func {
	obj := l.objectHeap()
	c := l.codec()
	return l.genFunc("$dec_obj", []ir.Type{rdType(l)}, []ir.Type{ir.Ref(obj)}, func(fs *fnState) {
		rd := fs.f.Entry().Params[0]
		tag := fs.rt("rt_rd_i32", rd)
		nothing, first, back, bad := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
		fs.cur().SetSwitch(tag, []ir.Edge{{To: nothing}, {To: first}, {To: back}}, ir.Edge{To: bad})
		fs.start(nothing)
		null := fs.dop(ir.OpConstNull, ir.Ref(obj), obj)
		fs.cur().SetReturn(null)
		fs.start(back)
		n := fs.rt("rt_rd_i32", rd)
		inside, out := fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(fs.v(ir.OpLtU, ir.I32, n, fs.gget(c.ntab)), inside, out)
		fs.start(inside)
		old := fs.dop(ir.OpDataGet, ir.Ref(obj), c.dObj, fs.gget(c.tab), n)
		fs.cur().SetReturn(old)
		fs.start(out)
		fs.raise(fs.i32(5))
		fs.start(first)
		cid := fs.rt("rt_rd_i32", rd)
		blocks := make([]*ir.Block, len(l.prog.Classes))
		cases := make([]ir.Edge, len(l.prog.Classes))
		for i, ct := range l.prog.Classes {
			cases[i] = ir.Edge{To: bad}
			if !ct.MustInherit {
				blocks[i] = fs.f.NewBlock()
				cases[i] = ir.Edge{To: blocks[i]}
			}
		}
		fs.cur().SetSwitch(cid, cases, ir.Edge{To: bad})
		for i, ct := range l.prog.Classes {
			if blocks[i] == nil {
				continue
			}
			fs.start(blocks[i])
			alloc := l.allocFunc(ct)
			o := fs.v(ir.OpCall, alloc.Results[0])
			o.Func = alloc
			ov := fs.refTo(o, obj)
			fs.callVoid(l.regFunc(), ov)
			fs.callFunc(l.decClassFunc(ct), o, rd)
			fs.cur().SetReturn(ov)
		}
		fs.start(bad)
		fs.raise(fs.i32(5))
	})
}

// decClassFunc is $dec_cls_<IRName>(o, rd): it reads the fields of class ct into o.
func (l *lowerer) decClassFunc(ct *types.ClassType) *ir.Func {
	h := l.classHeap(ct)
	return l.genFunc("$dec_cls_"+ct.IRName(), []ir.Type{ir.Ref(h), rdType(l)}, nil, func(fs *fnState) {
		o, rd := fs.f.Entry().Params[0], fs.f.Entry().Params[1]
		for i, f := range ct.Fields {
			fs.sset(h, o, i+1, fs.decV(rd, f.Type))
		}
		fs.cur().SetReturn()
	})
}

// growList makes room for one more element of the data array in global g, whose count is the
// i32 n: it creates the array (16 entries) when the global is still null and doubles it when
// it is full. The element type of the array is elem and fill its default.
func (fs *fnState) growList(g *ir.Global, dh *ir.HeapType, n *ir.Value, fill func() *ir.Value) {
	m := fs.gget(g)
	alloc, check, grow, join := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.v(ir.OpTestNull, ir.I32, m), alloc, check)
	fs.start(alloc)
	fs.gset(g, fs.dop(ir.OpDataNew, ir.Ref(dh), dh, fs.i32(16), fill()))
	fs.jump(join)
	fs.start(check)
	size := fs.dop(ir.OpDataLen, ir.I32, dh, m)
	fs.branch(fs.v(ir.OpEq, ir.I32, n, size), grow, join)
	fs.start(grow)
	bigger := fs.dop(ir.OpDataNew, ir.Ref(dh), dh, fs.v(ir.OpMul, ir.I32, size, fs.i32(2)), fill())
	fs.dop(ir.OpDataCopy, ir.Void, dh, bigger, fs.i32(0), m, fs.i32(0), size)
	fs.gset(g, bigger)
	fs.jump(join)
	fs.start(join)
}

// markFunc is $par_mark(obj, cid) -> n: it appends the object and its class id to the side list
// and returns the index.
func (l *lowerer) markFunc() *ir.Func {
	c := l.codec()
	obj := l.objectHeap()
	return l.genFunc("$par_mark", []ir.Type{ir.Ref(obj), ir.I32}, []ir.Type{ir.I32}, func(fs *fnState) {
		v, cid := fs.f.Entry().Params[0], fs.f.Entry().Params[1]
		n := fs.gget(c.nmarks)
		fs.growList(c.marks, c.dObj, n, func() *ir.Value { return fs.dop(ir.OpConstNull, ir.Ref(obj), obj) })
		fs.growList(c.cids, c.dInt, n, func() *ir.Value { return fs.i32(0) })
		fs.dop(ir.OpDataSet, ir.Void, c.dObj, fs.gget(c.marks), n, v)
		fs.dop(ir.OpDataSet, ir.Void, c.dInt, fs.gget(c.cids), n, cid)
		fs.gset(c.nmarks, fs.v(ir.OpAdd, ir.I32, n, fs.i32(1)))
		fs.cur().SetReturn(n)
	})
}

// unmarkFunc is $par_unmark(): it gives every marked object its class id back and empties the
// side list, so the list does not keep the copied graph reachable.
func (l *lowerer) unmarkFunc() *ir.Func {
	c := l.codec()
	obj := l.objectHeap()
	return l.genFunc("$par_unmark", nil, nil, func(fs *fnState) {
		n := fs.gget(c.nmarks)
		fs.loopN(n, func(k *ir.Value) {
			o := fs.dop(ir.OpDataGet, ir.Ref(obj), c.dObj, fs.gget(c.marks), k)
			cid := fs.dop(ir.OpDataGet, ir.I32, c.dInt, fs.gget(c.cids), k)
			fs.sset(obj, o, 0, cid)
			fs.dop(ir.OpDataSet, ir.Void, c.dObj, fs.gget(c.marks), k, fs.dop(ir.OpConstNull, ir.Ref(obj), obj))
		})
		fs.gset(c.nmarks, fs.i32(0))
		fs.cur().SetReturn()
	})
}

// untabFunc is $par_untab(): the decoder drops the objects of its table once a top-level value
// is complete.
func (l *lowerer) untabFunc() *ir.Func {
	c := l.codec()
	obj := l.objectHeap()
	return l.genFunc("$par_untab", nil, nil, func(fs *fnState) {
		fs.loopN(fs.gget(c.ntab), func(k *ir.Value) {
			fs.dop(ir.OpDataSet, ir.Void, c.dObj, fs.gget(c.tab), k, fs.dop(ir.OpConstNull, ir.Ref(obj), obj))
		})
		fs.gset(c.ntab, fs.i32(0))
		fs.cur().SetReturn()
	})
}

// regFunc is $par_reg(obj): the decoder appends an object to its table.
func (l *lowerer) regFunc() *ir.Func {
	c := l.codec()
	obj := l.objectHeap()
	return l.genFunc("$par_reg", []ir.Type{ir.Ref(obj)}, nil, func(fs *fnState) {
		v := fs.f.Entry().Params[0]
		n := fs.gget(c.ntab)
		fs.growList(c.tab, c.dObj, n, func() *ir.Value { return fs.dop(ir.OpConstNull, ir.Ref(obj), obj) })
		fs.dop(ir.OpDataSet, ir.Void, c.dObj, fs.gget(c.tab), n, v)
		fs.gset(c.ntab, fs.v(ir.OpAdd, ir.I32, n, fs.i32(1)))
		fs.cur().SetReturn()
	})
}
