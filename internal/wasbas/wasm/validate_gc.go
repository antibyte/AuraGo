package wasm

// GC instruction typing for funcVal: struct and array access, ref.test/ref.cast,
// br_on_cast(_fail), ref.i31 and i31.get. Split from validate_func.go to keep both
// files under the 800-line budget (Part 0 §11).

func (v *funcVal) typeOf(x uint32, kind CompKind) CompType {
	if int(x) >= len(v.c.types) {
		v.fail("type index %d out of range", x)
	}
	c := v.c.types[x].Comp
	if c.Kind != kind {
		v.fail("type %d has the wrong composite kind", x)
	}
	return c
}

func (v *funcVal) field() (uint32, FieldType) {
	x := v.u32()
	st := v.typeOf(x, CompStruct)
	f := v.u32()
	if int(f) >= len(st.Fields) {
		v.fail("field index %d out of range for type %d", f, x)
	}
	return x, st.Fields[f]
}

func (v *funcVal) array() (uint32, FieldType) {
	x := v.u32()
	return x, v.typeOf(x, CompArray).Elem
}

func (v *funcVal) mutArray() (uint32, FieldType) {
	x, e := v.array()
	if !e.Mutable {
		v.fail("array type %d is immutable", x)
	}
	return x, e
}

// topOf returns the top heap type of h's hierarchy.
func (v *funcVal) topOf(h HeapType) HeapType {
	if h.Concrete() {
		if v.c.types[h].Comp.Kind == CompFunc {
			return HeapFunc
		}
		return HeapAny
	}
	switch h {
	case HeapFunc, HeapNoFunc:
		return HeapFunc
	case HeapExtern, HeapNoExtern:
		return HeapExtern
	}
	return HeapAny
}

func (v *funcVal) gcOp(sub uint32) {
	if v.constMode && !constGC(sub) {
		v.fail("GC instruction %d is not a constant instruction", sub)
	}
	switch sub {
	case GCStructNew:
		x := v.u32()
		st := v.typeOf(x, CompStruct)
		for i := len(st.Fields) - 1; i >= 0; i-- {
			v.popExpect(st.Fields[i].Type.Unpacked())
		}
		v.push(Ref(HeapType(x)))
	case GCStructNewDefault:
		x := v.u32()
		for _, f := range v.typeOf(x, CompStruct).Fields {
			if !f.Type.IsPacked() && !f.Type.Defaultable() {
				v.fail("struct.new_default needs defaultable fields")
			}
		}
		v.push(Ref(HeapType(x)))
	case GCStructGet, GCStructGetS, GCStructGetU:
		x, f := v.field()
		if f.Type.IsPacked() != (sub != GCStructGet) {
			v.fail("struct.get variant does not match the field storage type")
		}
		v.popExpect(RefNull(HeapType(x)))
		v.push(f.Type.Unpacked())
	case GCStructSet:
		x, f := v.field()
		if !f.Mutable {
			v.fail("struct field is immutable")
		}
		v.popExpect(f.Type.Unpacked())
		v.popExpect(RefNull(HeapType(x)))
	case GCArrayNew:
		x, e := v.array()
		v.popExpect(I32)
		v.popExpect(e.Type.Unpacked())
		v.push(Ref(HeapType(x)))
	case GCArrayNewDefault:
		x, e := v.array()
		if !e.Type.IsPacked() && !e.Type.Defaultable() {
			v.fail("array.new_default needs a defaultable element type")
		}
		v.popExpect(I32)
		v.push(Ref(HeapType(x)))
	case GCArrayNewFixed:
		x, e := v.array()
		n := v.u32()
		if n > 10000 {
			v.fail("array.new_fixed length %d exceeds 10000", n)
		}
		for i := uint32(0); i < n; i++ {
			v.popExpect(e.Type.Unpacked())
		}
		v.push(Ref(HeapType(x)))
	case GCArrayNewData:
		x, e := v.array()
		v.dataIndex(v.u32())
		if e.Type.IsRef() {
			v.fail("array.new_data needs a numeric element type")
		}
		v.popExpect(I32)
		v.popExpect(I32)
		v.push(Ref(HeapType(x)))
	case GCArrayGet, GCArrayGetS, GCArrayGetU:
		x, e := v.array()
		if e.Type.IsPacked() != (sub != GCArrayGet) {
			v.fail("array.get variant does not match the element storage type")
		}
		v.popExpect(I32)
		v.popExpect(RefNull(HeapType(x)))
		v.push(e.Type.Unpacked())
	case GCArraySet:
		x, e := v.mutArray()
		v.popExpect(e.Type.Unpacked())
		v.popExpect(I32)
		v.popExpect(RefNull(HeapType(x)))
	case GCArrayLen:
		v.popExpect(RefNull(HeapArray))
		v.push(I32)
	case GCArrayFill:
		x, e := v.mutArray()
		v.popExpect(I32)
		v.popExpect(e.Type.Unpacked())
		v.popExpect(I32)
		v.popExpect(RefNull(HeapType(x)))
	case GCArrayCopy:
		dx, de := v.mutArray()
		sx, se := v.array()
		if !v.c.subStorage(se.Type, de.Type) {
			v.fail("array.copy element types do not match")
		}
		v.popExpect(I32)
		v.popExpect(I32)
		v.popExpect(RefNull(HeapType(sx)))
		v.popExpect(I32)
		v.popExpect(RefNull(HeapType(dx)))
	case GCArrayInitData:
		x, e := v.mutArray()
		v.dataIndex(v.u32())
		if e.Type.IsRef() {
			v.fail("array.init_data needs a numeric element type")
		}
		v.popExpect(I32)
		v.popExpect(I32)
		v.popExpect(I32)
		v.popExpect(RefNull(HeapType(x)))
	case GCRefTest, GCRefTestNull, GCRefCast, GCRefCastNull:
		h := v.heap()
		v.popExpect(RefNull(v.topOf(h)))
		switch sub {
		case GCRefTest, GCRefTestNull:
			v.push(I32)
		case GCRefCast:
			v.push(Ref(h))
		default:
			v.push(RefNull(h))
		}
	case GCBrOnCast, GCBrOnCastFail:
		v.brOnCast(sub == GCBrOnCastFail)
	case GCRefI31:
		v.popExpect(I32)
		v.push(Ref(HeapI31))
	case GCI31GetS, GCI31GetU:
		v.popExpect(RefNull(HeapI31))
		v.push(I32)
	default:
		v.fail("GC instruction %d is outside the P1 feature set", sub)
	}
}

func (v *funcVal) brOnCast(onFail bool) {
	flags := v.byte()
	if flags > 3 {
		v.fail("invalid br_on_cast flags %#x", flags)
	}
	l := v.u32()
	h1 := v.heap()
	h2 := v.heap()
	rt1 := ValType{Kind: KindRef, Nullable: flags&1 != 0, Heap: h1}
	rt2 := ValType{Kind: KindRef, Nullable: flags&2 != 0, Heap: h2}
	if !v.c.subVal(rt2, rt1) {
		v.fail("br_on_cast target type is not a subtype of the source type")
	}
	diff := ValType{Kind: KindRef, Nullable: rt1.Nullable && !rt2.Nullable, Heap: h1}
	ts := v.label(l)
	if len(ts) == 0 {
		v.fail("br_on_cast label carries no values")
	}
	last := len(ts) - 1
	branch, rest := rt2, diff
	if onFail {
		branch, rest = diff, rt2
	}
	if !v.c.subVal(branch, ts[last]) {
		v.fail("br_on_cast target does not match the label type %s", ts[last])
	}
	v.popExpect(rt1)
	v.pushes(v.popsExpect(ts[:last]))
	v.push(rest)
}
