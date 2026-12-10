package ir

// classType checks an HClass (Part 0 P4a §8.1): storable fields, an earlier HClass as Super, and
// the fields of Super as an exact prefix of the fields.
func (v *verifier) classType(h *HeapType) {
	for _, f := range h.Fields {
		v.storable(f.Type, "field "+f.Name+" of $"+h.Name)
	}
	s := h.Super
	if s == nil {
		return
	}
	if !v.types[s] || s.Kind != HClass || s.Index >= h.Index {
		v.failf("class type $%s must extend an earlier class type", h.Name)
	}
	if len(s.Fields) > len(h.Fields) {
		v.failf("class type $%s does not start with the fields of $%s", h.Name, s.Name)
	}
	for i, f := range s.Fields {
		if !h.Fields[i].Type.Equal(f.Type) {
			v.failf("class type $%s does not start with the fields of $%s", h.Name, s.Name)
		}
	}
}

// object checks the object operand of struct.get and struct.set: Ref(h), or a reference to a
// class derived from h when h is a class.
func (v *verifier) object(x *Value, h *HeapType) {
	t := x.Args[0].Type
	if h.Kind == HClass && t.Kind == KRef && t.Heap != nil && t.Heap.Kind == HClass && t.Heap.DerivesFrom(h) {
		return
	}
	v.arg(x, 0, Ref(h))
}

// refOp checks the P4a reference and test ops and reports false for every other op. A test op
// takes the operands of its check without the trailing stmt id and yields an i32.
func (v *verifier) refOp(x *Value) bool {
	a := x.Args
	switch x.Op {
	case OpRefCast:
		v.want(x, 1)
		h := v.heap(x, HClass)
		src := a[0].Type
		v.check(x, src.Kind == KRef && src.Heap != nil && src.Heap.Kind == HClass, "needs a class reference operand")
		v.check(x, src.Heap.DerivesFrom(h) || h.DerivesFrom(src.Heap), "the classes are unrelated")
		v.result(x, Ref(h))
	case OpRefEq:
		v.want(x, 2)
		v.check(x, a[0].Type.Kind == KRef && a[1].Type.Kind == KRef, "needs ref operands")
		v.result(x, I32)
	case OpTestBounds:
		v.want(x, 2)
		v.arg(x, 0, I32)
		v.arg(x, 1, I32)
		v.result(x, I32)
	case OpTestNull:
		v.want(x, 1)
		v.check(x, a[0].Type.Kind == KRef, "needs a ref operand")
		v.result(x, I32)
	case OpTestDivZero:
		v.want(x, 1)
		v.check(x, a[0].Type.IsInt(), "needs an integer operand")
		v.result(x, I32)
	case OpTestOverflow:
		switch ArithKind(x.AuxInt) {
		case ArithAdd, ArithSub, ArithMul, ArithDivS:
			v.want(x, 2)
			v.check(x, a[0].Type.IsInt(), "needs integer operands")
			v.arg(x, 1, a[0].Type)
		case ArithNeg, ArithAbs:
			v.want(x, 1)
			v.check(x, a[0].Type.IsInt(), "needs an integer operand")
		default:
			v.check(x, false, "unknown arithmetic kind")
		}
		v.result(x, I32)
	case OpTestF2I:
		v.want(x, 1)
		v.check(x, a[0].Type.IsFloat(), "needs a float operand")
		v.check(x, x.AuxInt == int64(KI32) || x.AuxInt == int64(KI64), "AuxInt must be KI32 or KI64")
		v.result(x, I32)
	case OpTestNarrow:
		v.want(x, 1)
		v.narrowKind(x)
		v.result(x, I32)
	default:
		return false
	}
	return true
}

// narrowKind checks the AuxInt of check.narrow and test.narrow and the operand
// type it implies (P4b section 7.1).
func (v *verifier) narrowKind(x *Value) {
	k := NarrowKind(x.AuxInt)
	v.check(x, k.Valid(), "unknown narrow kind")
	v.arg(x, 0, k.Operand())
}
