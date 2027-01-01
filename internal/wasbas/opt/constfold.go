package opt

import (
	"math"
	"math/bits"

	"aurago/internal/wasbas/ir"
)

func isConst(v *ir.Value) bool {
	switch v.Op {
	case ir.OpConstI32, ir.OpConstI64, ir.OpConstF32, ir.OpConstF64:
		return true
	}
	return false
}

func allConst(vs []*ir.Value) bool {
	for _, v := range vs {
		if !isConst(v) {
			return false
		}
	}
	return true
}

func b2i(c bool) int64 {
	if c {
		return 1
	}
	return 0
}

// constFold folds pure operations on constants, drops checks that provably pass,
// applies integer identities and turns branches on constants into jumps.
func constFold(f *ir.Func) bool {
	changed := false
	for _, b := range f.RPO() {
		if foldRemZero(b) {
			changed = true
		}
		if foldUnsignedRange(b) {
			changed = true
		}
		if foldFloatDivPow2(b) {
			changed = true
		}
		if foldWrapArith(b) {
			changed = true
		}
		dropped := filterValues(b, func(v *ir.Value) bool {
			if foldValue(v) {
				changed = true
			}
			return !passes(v)
		})
		if dropped {
			changed = true
		}
		if foldTerm(b) {
			changed = true
		}
	}
	if changed {
		f.RemoveUnreachable()
	}
	return changed
}

// foldUnsignedRange collapses signed range checks on a single integer value into one unsigned
// comparison:
//
//	(x < lo) | (x >= hi)  ->  (x - lo) >=u (hi - lo)    (lo < hi)
//	(x < lo) | (x > hi)   ->  (x - lo) >u  (hi - lo)    (lo <= hi, not full range)
//	(x >= lo) & (x < hi)  ->  (x - lo) <u  (hi - lo)    (lo < hi)
//	(x >= lo) & (x <= hi) ->  (x - lo) <=u (hi - lo)    (lo <= hi, not full range)
//
// Both raw 0/1 comparisons and BASIC 0/-1 negated comparisons are matched, preserving the exact
// output encoding (0/1 or 0/-1).
func foldUnsignedRange(b *ir.Block) bool {
	unwrapCmp := func(v *ir.Value) (cmp *ir.Value, negated bool) {
		if v.Op == ir.OpNeg && len(v.Args) == 1 && v.Type.Kind == ir.KI32 {
			negated = true
			v = v.Args[0]
		}
		if len(v.Args) != 2 || !v.Args[0].Type.IsInt() {
			return nil, false
		}
		switch v.Op {
		case ir.OpLt, ir.OpLe, ir.OpGt, ir.OpGe:
			return v, negated
		}
		return nil, false
	}
	normCmp := func(cmp *ir.Value) (op ir.Op, x *ir.Value, c int64, ok bool) {
		if isConst(cmp.Args[1]) && !isConst(cmp.Args[0]) {
			op, x = cmp.Op, cmp.Args[0]
			c = cmp.Args[1].AuxInt
		} else if isConst(cmp.Args[0]) && !isConst(cmp.Args[1]) {
			x = cmp.Args[1]
			c = cmp.Args[0].AuxInt
			switch cmp.Op {
			case ir.OpLt:
				op = ir.OpGt
			case ir.OpLe:
				op = ir.OpGe
			case ir.OpGt:
				op = ir.OpLt
			case ir.OpGe:
				op = ir.OpLe
			}
		} else {
			return 0, nil, 0, false
		}
		if x.Type.Kind == ir.KI32 {
			c = int64(int32(c))
		}
		return op, x, c, true
	}
	changed := false
	for i := 0; i < len(b.Values); i++ {
		v := b.Values[i]
		if (v.Op != ir.OpOr && v.Op != ir.OpAnd) || v.Type.Kind != ir.KI32 || len(v.Args) != 2 {
			continue
		}
		c0, neg0 := unwrapCmp(v.Args[0])
		c1, neg1 := unwrapCmp(v.Args[1])
		if c0 == nil || c1 == nil || neg0 != neg1 {
			continue
		}
		op0, x0, k0, ok0 := normCmp(c0)
		op1, x1, k1, ok1 := normCmp(c1)
		if !ok0 || !ok1 || x0 != x1 {
			continue
		}
		is32 := x0.Type.Kind == ir.KI32
		minV, maxV := int64(math.MinInt64), int64(math.MaxInt64)
		if is32 {
			minV, maxV = math.MinInt32, math.MaxInt32
		}
		var loOp, hiOp ir.Op
		if v.Op == ir.OpOr {
			loOp, hiOp = ir.OpLt, ir.OpGe
			if op0 != loOp && op1 == loOp {
				op0, op1, k0, k1 = op1, op0, k1, k0
			}
			if op0 != ir.OpLt || (op1 != ir.OpGe && op1 != ir.OpGt) {
				continue
			}
			hiOp = op1
		} else {
			loOp, hiOp = ir.OpGe, ir.OpLt
			if op0 != loOp && op1 == loOp {
				op0, op1, k0, k1 = op1, op0, k1, k0
			}
			if op0 != ir.OpGe || (op1 != ir.OpLt && op1 != ir.OpLe) {
				continue
			}
			hiOp = op1
		}
		lo, hi := k0, k1
		strict := hiOp == ir.OpGe || hiOp == ir.OpLt
		if strict {
			if lo >= hi {
				continue
			}
		} else {
			if lo > hi || (lo == minV && hi == maxV) {
				continue
			}
		}
		var uop ir.Op
		if v.Op == ir.OpOr {
			uop = ir.OpGeU
			if !strict {
				uop = ir.OpGtU
			}
		} else {
			uop = ir.OpLtU
			if !strict {
				uop = ir.OpLeU
			}
		}
		cOp := ir.OpConstI64
		if is32 {
			cOp = ir.OpConstI32
		}
		ins := 0
		lhs := x0
		span := int64(uint64(hi) - uint64(lo))
		if is32 {
			span = int64(int32(uint32(hi) - uint32(lo)))
		}
		if lo != 0 {
			loC := b.InsertValue(i+ins, cOp, x0.Type)
			loC.AuxInt = lo
			ins++
			lhs = b.InsertValue(i+ins, ir.OpSub, x0.Type, x0, loC)
			ins++
		}
		hiC := b.InsertValue(i+ins, cOp, x0.Type)
		hiC.AuxInt = span
		ins++
		if neg0 {
			cmpU := b.InsertValue(i+ins, uop, ir.I32, lhs, hiC)
			ins++
			v.Op, v.Args = ir.OpNeg, []*ir.Value{cmpU}
		} else {
			v.Op, v.Args = uop, []*ir.Value{lhs, hiC}
		}
		i += ins
		changed = true
	}
	return changed
}

// foldRemZero rewrites (x % +-2^k) == 0 / != 0 into (x & (2^k - 1)) == 0 / != 0.
// Exact for all signed dividends (including negatives and MinInt) when d != 0 and d != MinInt.
func foldRemZero(b *ir.Block) bool {
	changed := false
	for i := 0; i < len(b.Values); i++ {
		v := b.Values[i]
		if (v.Op != ir.OpEq && v.Op != ir.OpNe) || len(v.Args) != 2 || !v.Args[0].Type.IsInt() {
			continue
		}
		var r *ir.Value
		remIdx := -1
		if v.Args[1].Op == (ir.OpConstI32) || v.Args[1].Op == (ir.OpConstI64) {
			if v.Args[1].AuxInt == 0 && v.Args[0].Op == ir.OpRemS {
				r, remIdx = v.Args[0], 0
			}
		}
		if r == nil && (v.Args[0].Op == ir.OpConstI32 || v.Args[0].Op == ir.OpConstI64) {
			if v.Args[0].AuxInt == 0 && v.Args[1].Op == ir.OpRemS {
				r, remIdx = v.Args[1], 1
			}
		}
		if r == nil || len(r.Args) != 2 || !isConst(r.Args[1]) {
			continue
		}
		var d int64
		var minD int64
		if r.Type.Kind == ir.KI32 {
			d = int64(int32(r.Args[1].AuxInt))
			minD = math.MinInt32
		} else {
			d = r.Args[1].AuxInt
			minD = math.MinInt64
		}
		if d == 0 || d == minD {
			continue
		}
		mag := d
		if mag < 0 {
			mag = -mag
		}
		if mag <= 1 || mag&(mag-1) != 0 {
			continue
		}
		mask := b.InsertValue(i, r.Args[1].Op, r.Type)
		mask.AuxInt = mag - 1
		masked := b.InsertValue(i+1, ir.OpAnd, r.Type, r.Args[0], mask)
		v.Args[remIdx] = masked
		i += 2
		changed = true
	}
	return changed
}

// foldFloatDivPow2 rewrites x / c into x * (1/c) when c and 1/c are both normal finite powers of
// two in v's float type (bit-for-bit exact under IEEE-754 round-to-nearest-even).
func foldFloatDivPow2(b *ir.Block) bool {
	changed := false
	for i := 0; i < len(b.Values); i++ {
		v := b.Values[i]
		if v.Op != ir.OpDivF || len(v.Args) != 2 {
			continue
		}
		c := v.Args[1]
		if v.Type.Kind == ir.KF64 && c.Op == ir.OpConstF64 {
			bits := math.Float64bits(c.AuxF)
			exp := (bits >> 52) & 0x7ff
			mant := bits & ((1 << 52) - 1)
			if mant != 0 || exp < 1 || exp > 2045 {
				continue
			}
			inv := 1.0 / c.AuxF
			if c.AuxF == 1.0 {
				setCopy(v, v.Args[0])
				changed = true
				continue
			}
			invC := b.InsertValue(i, ir.OpConstF64, ir.F64)
			invC.AuxF = inv
			v.Op, v.Args[1] = ir.OpMul, invC
			i++
			changed = true
		} else if v.Type.Kind == ir.KF32 && c.Op == ir.OpConstF32 {
			c32 := float32(c.AuxF)
			bits := math.Float32bits(c32)
			exp := (bits >> 23) & 0xff
			mant := bits & ((1 << 23) - 1)
			if mant != 0 || exp < 1 || exp > 253 {
				continue
			}
			inv := float32(1.0) / c32
			if c32 == 1.0 {
				setCopy(v, v.Args[0])
				changed = true
				continue
			}
			invC := b.InsertValue(i, ir.OpConstF32, ir.F32)
			invC.AuxF = float64(inv)
			v.Op, v.Args[1] = ir.OpMul, invC
			i++
			changed = true
		}
	}
	return changed
}

// foldWrapArith narrows wrap(add|sub|mul(extend|constI64, extend|constI64)) directly to i32.
func foldWrapArith(b *ir.Block) bool {
	narrowOperand := func(v *ir.Value) (src *ir.Value, k int64, isConst64 bool, ok bool) {
		switch v.Op {
		case ir.OpExtendS, ir.OpExtendU:
			if len(v.Args) == 1 && v.Args[0].Type.Kind == ir.KI32 {
				return v.Args[0], 0, false, true
			}
		case ir.OpConstI64:
			return nil, int64(int32(v.AuxInt)), true, true
		}
		return nil, 0, false, false
	}
	changed := false
	for i := 0; i < len(b.Values); i++ {
		v := b.Values[i]
		if v.Op != ir.OpWrap || v.Type.Kind != ir.KI32 || len(v.Args) != 1 {
			continue
		}
		opv := v.Args[0]
		if (opv.Op != ir.OpAdd && opv.Op != ir.OpSub && opv.Op != ir.OpMul) || len(opv.Args) != 2 {
			continue
		}
		s0, k0, c0, ok0 := narrowOperand(opv.Args[0])
		s1, k1, c1, ok1 := narrowOperand(opv.Args[1])
		if !ok0 || !ok1 || (c0 && c1) {
			continue
		}
		ins := 0
		if c0 {
			s0 = b.InsertValue(i+ins, ir.OpConstI32, ir.I32)
			s0.AuxInt = k0
			ins++
		}
		if c1 {
			s1 = b.InsertValue(i+ins, ir.OpConstI32, ir.I32)
			s1.AuxInt = k1
			ins++
		}
		v.Op, v.Args = opv.Op, []*ir.Value{s0, s1}
		i += ins
		changed = true
	}
	return changed
}

func setInt(v *ir.Value, n int64) {
	v.Args, v.AuxF = nil, 0
	if v.Type.Kind == ir.KI32 {
		v.Op, v.AuxInt = ir.OpConstI32, int64(int32(n))
		return
	}
	v.Op, v.AuxInt = ir.OpConstI64, n
}

func setFloat(v *ir.Value, x float64) {
	v.Args, v.AuxInt = nil, 0
	if v.Type.Kind == ir.KF32 {
		v.Op, v.AuxF = ir.OpConstF32, float64(float32(x))
		return
	}
	v.Op, v.AuxF = ir.OpConstF64, x
}

func setCopy(v, x *ir.Value) {
	v.Op, v.Args, v.AuxInt, v.AuxF = ir.OpCopy, []*ir.Value{x}, 0, 0
}

// foldValue rewrites v in place into a constant or a copy and reports whether it did.
func foldValue(v *ir.Value) bool {
	if _, ok := ir.CheckOf(v.Op); ok {
		return foldTest(v)
	}
	a := v.Args
	if v.Op == ir.OpSelect {
		unwrapped := false
		for a[0].Op == ir.OpNeg && a[0].Type.Kind == ir.KI32 && len(a[0].Args) == 1 && a[0].Args[0].Type.Kind == ir.KI32 {
			a[0] = a[0].Args[0]
			unwrapped = true
		}
		if isConst(a[0]) {
			if a[0].AuxInt != 0 {
				setCopy(v, a[1])
			} else {
				setCopy(v, a[2])
			}
			return true
		}
		if a[1] == a[2] {
			setCopy(v, a[1])
			return true
		}
		if a[0].Op == ir.OpEq && len(a[0].Args) == 2 {
			var x *ir.Value
			if a[0].Args[1].Op == ir.OpConstI32 && a[0].Args[1].AuxInt == 0 && a[0].Args[0].Type.Kind == ir.KI32 {
				x = a[0].Args[0]
			} else if a[0].Args[0].Op == ir.OpConstI32 && a[0].Args[0].AuxInt == 0 && a[0].Args[1].Type.Kind == ir.KI32 {
				x = a[0].Args[1]
			}
			if x != nil {
				v.Args = []*ir.Value{x, a[2], a[1]}
				return true
			}
		}
		if unwrapped {
			return true
		}
	}
	if v.Op == ir.OpWrap && len(a) == 1 && (a[0].Op == ir.OpExtendS || a[0].Op == ir.OpExtendU) && len(a[0].Args) == 1 && a[0].Args[0].Type.Kind == ir.KI32 {
		setCopy(v, a[0].Args[0])
		return true
	}
	if len(a) == 0 || !allConst(a) {
		return identity(v)
	}
	switch len(a) {
	case 1:
		return foldUnary(v, a[0])
	case 2:
		return foldBinary(v, a[0], a[1])
	}
	return false
}

// identity simplifies integer identities (both sides), absorbing constants, and self-identities.
func identity(v *ir.Value) bool {
	if len(v.Args) != 2 || !v.Type.IsInt() {
		return false
	}
	a0, a1 := v.Args[0], v.Args[1]
	c0, c1 := isConst(a0), isConst(a1)
	if a0 == a1 && !c0 {
		switch v.Op {
		case ir.OpSub, ir.OpXor:
			setInt(v, 0)
			return true
		case ir.OpAnd, ir.OpOr:
			setCopy(v, a0)
			return true
		}
	}
	if !c0 && c1 {
		c := a1.AuxInt
		switch v.Op {
		case ir.OpAdd, ir.OpSub, ir.OpXor, ir.OpShl, ir.OpShrS, ir.OpShrU, ir.OpRotl:
			if c == 0 {
				setCopy(v, a0)
				return true
			}
		case ir.OpMul:
			if c == 1 {
				setCopy(v, a0)
				return true
			}
			if c == 0 {
				setInt(v, 0)
				return true
			}
			if c == -1 {
				v.Op, v.Args = ir.OpNeg, []*ir.Value{a0}
				return true
			}
		case ir.OpAnd:
			if c == -1 {
				setCopy(v, a0)
				return true
			}
			if c == 0 {
				setInt(v, 0)
				return true
			}
		case ir.OpOr:
			if c == 0 {
				setCopy(v, a0)
				return true
			}
			if c == -1 {
				setInt(v, -1)
				return true
			}
		}
		return false
	}
	if c0 && !c1 {
		c := a0.AuxInt
		switch v.Op {
		case ir.OpAdd, ir.OpOr, ir.OpXor:
			if c == 0 {
				setCopy(v, a1)
				return true
			}
			if v.Op == ir.OpOr && c == -1 {
				setInt(v, -1)
				return true
			}
		case ir.OpMul:
			if c == 1 {
				setCopy(v, a1)
				return true
			}
			if c == 0 {
				setInt(v, 0)
				return true
			}
			if c == -1 {
				v.Op, v.Args = ir.OpNeg, []*ir.Value{a1}
				return true
			}
		case ir.OpAnd:
			if c == -1 {
				setCopy(v, a1)
				return true
			}
			if c == 0 {
				setInt(v, 0)
				return true
			}
		}
	}
	return false
}

func foldUnary(v, x *ir.Value) bool {
	switch v.Op {
	case ir.OpNeg:
		if x.Type.IsInt() {
			setInt(v, -x.AuxInt)
		} else {
			setFloat(v, -x.AuxF)
		}
	case ir.OpNot:
		setInt(v, ^x.AuxInt)
	case ir.OpAbsF:
		setFloat(v, math.Abs(x.AuxF))
	case ir.OpFloor:
		setFloat(v, math.Floor(x.AuxF))
	case ir.OpTrunc:
		setFloat(v, math.Trunc(x.AuxF))
	case ir.OpSqrt:
		setFloat(v, math.Sqrt(x.AuxF))
	case ir.OpExtendS, ir.OpWrap:
		setInt(v, int64(int32(x.AuxInt)))
	case ir.OpExtendU:
		setInt(v, int64(uint32(x.AuxInt)))
	case ir.OpI2F:
		if v.Type.Kind == ir.KF32 {
			setFloat(v, float64(float32(x.AuxInt)))
		} else {
			setFloat(v, float64(x.AuxInt))
		}
	case ir.OpF2F:
		setFloat(v, x.AuxF)
	case ir.OpF2I:
		return foldF2I(v, x.AuxF)
	case ir.OpBits:
		return foldBits(v, x)
	default:
		return false
	}
	return true
}

// foldF2I rounds half to even; out-of-range or NaN inputs stay for the runtime (check.f2i guards them).
func foldF2I(v *ir.Value, x float64) bool {
	if math.IsNaN(x) {
		return false
	}
	if v.Type.Kind == ir.KI32 {
		if x < -2147483648.5 || x >= 2147483647.5 {
			return false
		}
	} else if x < -9223372036854775808.0 || x >= 9223372036854775808.0 {
		return false
	}
	setInt(v, int64(math.RoundToEven(x)))
	return true
}

// foldBits reinterprets the bits; NaN payloads are never folded.
func foldBits(v, x *ir.Value) bool {
	switch v.Type.Kind {
	case ir.KI32:
		if math.IsNaN(x.AuxF) {
			return false
		}
		setInt(v, int64(int32(math.Float32bits(float32(x.AuxF)))))
	case ir.KI64:
		if math.IsNaN(x.AuxF) {
			return false
		}
		setInt(v, int64(math.Float64bits(x.AuxF)))
	case ir.KF32:
		r := math.Float32frombits(uint32(x.AuxInt))
		if math.IsNaN(float64(r)) {
			return false
		}
		setFloat(v, float64(r))
	case ir.KF64:
		r := math.Float64frombits(uint64(x.AuxInt))
		if math.IsNaN(r) {
			return false
		}
		setFloat(v, r)
	default:
		return false
	}
	return true
}

func foldBinary(v, x, y *ir.Value) bool {
	if r, ok := compare(v.Op, x, y); ok {
		setInt(v, b2i(r))
		return true
	}
	if x.Type.IsInt() {
		return foldIntBinary(v, x.AuxInt, y.AuxInt, x.Type.Kind == ir.KI32)
	}
	return foldFloatBinary(v, x.AuxF, y.AuxF, x.Type.Kind == ir.KF32)
}

func compare(op ir.Op, x, y *ir.Value) (bool, bool) {
	if x.Type.IsFloat() {
		return compareFloat(op, x.AuxF, y.AuxF)
	}
	a, b := x.AuxInt, y.AuxInt
	ua, ub := uint64(a), uint64(b)
	if x.Type.Kind == ir.KI32 {
		ua, ub = uint64(uint32(a)), uint64(uint32(b))
	}
	switch op {
	case ir.OpEq:
		return a == b, true
	case ir.OpNe:
		return a != b, true
	case ir.OpLt:
		return a < b, true
	case ir.OpLe:
		return a <= b, true
	case ir.OpGt:
		return a > b, true
	case ir.OpGe:
		return a >= b, true
	case ir.OpLtU:
		return ua < ub, true
	case ir.OpLeU:
		return ua <= ub, true
	case ir.OpGtU:
		return ua > ub, true
	case ir.OpGeU:
		return ua >= ub, true
	}
	return false, false
}

// compareFloat is ordered: NaN makes every comparison false except ne.
func compareFloat(op ir.Op, a, b float64) (bool, bool) {
	switch op {
	case ir.OpEq:
		return a == b, true
	case ir.OpNe:
		return a != b, true
	case ir.OpLt:
		return a < b, true
	case ir.OpLe:
		return a <= b, true
	case ir.OpGt:
		return a > b, true
	case ir.OpGe:
		return a >= b, true
	}
	return false, false
}

func foldIntBinary(v *ir.Value, a, b int64, is32 bool) bool {
	w := uint64(63)
	if is32 {
		w = 31
	}
	switch v.Op {
	case ir.OpAdd:
		setInt(v, a+b)
	case ir.OpSub:
		setInt(v, a-b)
	case ir.OpMul:
		setInt(v, a*b)
	case ir.OpDivS:
		if b == 0 {
			return false
		}
		if b == -1 {
			setInt(v, -a)
		} else {
			setInt(v, a/b)
		}
	case ir.OpRemS:
		if b == 0 {
			return false
		}
		if b == -1 {
			setInt(v, 0)
		} else {
			setInt(v, a%b)
		}
	case ir.OpAnd:
		setInt(v, a&b)
	case ir.OpOr:
		setInt(v, a|b)
	case ir.OpXor:
		setInt(v, a^b)
	case ir.OpShl:
		setInt(v, int64(uint64(a)<<(uint64(b)&w)))
	case ir.OpShrS:
		if is32 {
			setInt(v, int64(int32(a)>>(uint64(b)&w)))
		} else {
			setInt(v, a>>(uint64(b)&w))
		}
	case ir.OpShrU:
		if is32 {
			setInt(v, int64(uint32(a)>>(uint64(b)&w)))
		} else {
			setInt(v, int64(uint64(a)>>(uint64(b)&w)))
		}
	case ir.OpRotl:
		if is32 {
			setInt(v, int64(int32(bits.RotateLeft32(uint32(a), int(b&31)))))
		} else {
			setInt(v, int64(bits.RotateLeft64(uint64(a), int(b&63))))
		}
	default:
		return false
	}
	return true
}

// foldFloatBinary rounds every result explicitly, so the Go compiler cannot fuse operations.
func foldFloatBinary(v *ir.Value, a, b float64, is32 bool) bool {
	if is32 {
		x, y := float32(a), float32(b)
		switch v.Op {
		case ir.OpAdd:
			setFloat(v, float64(float32(x+y)))
		case ir.OpSub:
			setFloat(v, float64(float32(x-y)))
		case ir.OpMul:
			setFloat(v, float64(float32(x*y)))
		case ir.OpDivF:
			setFloat(v, float64(float32(x/y)))
		default:
			return false
		}
		return true
	}
	switch v.Op {
	case ir.OpAdd:
		setFloat(v, float64(a+b))
	case ir.OpSub:
		setFloat(v, float64(a-b))
	case ir.OpMul:
		setFloat(v, float64(a*b))
	case ir.OpDivF:
		setFloat(v, float64(a/b))
	default:
		return false
	}
	return true
}

// passes reports a check whose constant operands prove that it can never raise.
func passes(v *ir.Value) bool {
	a := v.Args
	switch v.Op {
	case ir.OpCheckBounds:
		return isConst(a[0]) && isConst(a[1]) && uint32(a[0].AuxInt) < uint32(a[1].AuxInt)
	case ir.OpCheckDivZero:
		return isConst(a[0]) && a[0].AuxInt != 0
	case ir.OpCheckNarrow:
		lo, hi := ir.NarrowKind(v.AuxInt).Range()
		return isConst(a[0]) && a[0].AuxInt >= lo && a[0].AuxInt <= hi
	case ir.OpCheckF2I:
		if !isConst(a[0]) || math.IsNaN(a[0].AuxF) {
			return false
		}
		x := a[0].AuxF
		if v.AuxInt == int64(ir.KI32) {
			return x >= -2147483648.5 && x < 2147483647.5
		}
		return x >= -9223372036854775808.0 && x < 9223372036854775808.0
	case ir.OpCheckOverflow:
		k := ir.ArithKind(v.AuxInt)
		if k == ir.ArithNeg || k == ir.ArithAbs {
			return isConst(a[0]) && !overflows(k, a[0], a[0])
		}
		return isConst(a[0]) && isConst(a[1]) && !overflows(k, a[0], a[1])
	}
	return false
}

// overflows reports whether the exact result of k is not representable in x's type.
func overflows(k ir.ArithKind, x, y *ir.Value) bool {
	a, b := x.AuxInt, y.AuxInt
	if x.Type.Kind == ir.KI32 {
		var r int64
		switch k {
		case ir.ArithAdd:
			r = a + b
		case ir.ArithSub:
			r = a - b
		case ir.ArithMul:
			r = a * b
		case ir.ArithNeg, ir.ArithAbs:
			r = -a
		case ir.ArithDivS:
			return a == math.MinInt32 && b == -1
		default:
			return true
		}
		return r != int64(int32(r))
	}
	switch k {
	case ir.ArithAdd:
		return (b > 0 && a > math.MaxInt64-b) || (b < 0 && a < math.MinInt64-b)
	case ir.ArithSub:
		return (b < 0 && a > math.MaxInt64+b) || (b > 0 && a < math.MinInt64+b)
	case ir.ArithMul:
		if a == 0 || b == 0 {
			return false
		}
		r := a * b
		return r/b != a || (a == -1 && b == math.MinInt64) || (b == -1 && a == math.MinInt64)
	case ir.ArithNeg, ir.ArithAbs:
		return a == math.MinInt64
	case ir.ArithDivS:
		return a == math.MinInt64 && b == -1
	}
	return true
}

// foldTerm turns if/switch on a constant into a jump along the chosen edge.
func foldTerm(b *ir.Block) bool {
	t := b.Term
	if t.Cond == nil || !isConst(t.Cond) {
		return false
	}
	var e ir.Edge
	switch t.Kind {
	case ir.TermIf:
		e = t.Succs[1]
		if t.Cond.AuxInt != 0 {
			e = t.Succs[0]
		}
	case ir.TermSwitch:
		e = t.Succs[len(t.Succs)-1]
		if c := t.Cond.AuxInt; c >= 0 && c < int64(len(t.Succs)-1) {
			e = t.Succs[c]
		}
	default:
		return false
	}
	b.SetJump(e.To, e.Args...)
	return true
}
