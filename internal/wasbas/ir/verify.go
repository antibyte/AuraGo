package ir

import (
	"errors"
	"fmt"
	"math"
)

type verifyFail struct{ err error }

type verifier struct {
	checkFn func(*Func) bool // nil: verify every function
	m       *Module
	f       *Func
	blk     *Block
	blkPos  int
	pos     blockPos
	types   map[*HeapType]bool
	globals map[*Global]bool
	funcs   map[*Func]bool
	dom     *DomTree
	defs    defTable
}

// defSlot records where one value is defined.
type defSlot struct {
	x   *Value
	b   *Block
	idx int
}

// defTable maps values to their definition by pointer identity. Slots are indexed by
// Value.ID; a value whose ID is out of range, or whose slot another pointer holds,
// lives in the fallback map.
type defTable struct {
	slots []defSlot
	extra map[*Value]defSlot
}

func (t *defTable) reset(n int) {
	if cap(t.slots) >= n {
		t.slots = t.slots[:n]
		clear(t.slots)
	} else {
		t.slots = make([]defSlot, n)
	}
	t.extra = nil
}

func (t *defTable) lookup(a *Value) (defSlot, bool) {
	if uint(a.ID) < uint(len(t.slots)) {
		if s := t.slots[a.ID]; s.x == a {
			return s, true
		}
	}
	if t.extra != nil {
		s, ok := t.extra[a]
		return s, ok
	}
	return defSlot{}, false
}

// add records a definition; the caller has checked that a is not defined yet.
func (t *defTable) add(a *Value, b *Block, idx int) {
	if uint(a.ID) < uint(len(t.slots)) && t.slots[a.ID].x == nil {
		t.slots[a.ID] = defSlot{a, b, idx}
		return
	}
	if t.extra == nil {
		t.extra = map[*Value]defSlot{}
	}
	t.extra[a] = defSlot{a, b, idx}
}

type blockSlot struct {
	b   *Block
	pos int
}

// blockPos maps blocks to their position in f.Blocks by pointer identity, with the
// same ID-indexed slots and fallback map as defTable.
type blockPos struct {
	slots []blockSlot
	extra map[*Block]int
}

func (t *blockPos) reset(n int) {
	if cap(t.slots) >= n {
		t.slots = t.slots[:n]
		clear(t.slots)
	} else {
		t.slots = make([]blockSlot, n)
	}
	t.extra = nil
}

func (t *blockPos) get(b *Block) (int, bool) {
	if b == nil {
		return 0, false
	}
	if uint(b.ID) < uint(len(t.slots)) {
		if s := t.slots[b.ID]; s.b == b {
			return s.pos, true
		}
	}
	if t.extra != nil {
		i, ok := t.extra[b]
		return i, ok
	}
	return 0, false
}

func (t *blockPos) set(b *Block, pos int) {
	if uint(b.ID) < uint(len(t.slots)) && t.slots[b.ID].b == nil {
		t.slots[b.ID] = blockSlot{b, pos}
		return
	}
	if t.extra == nil {
		t.extra = map[*Block]int{}
	}
	t.extra[b] = pos
}

// Verify checks the Part 0 §4.8 invariants for m.Level and returns the first violation.
func Verify(m *Module) error { return VerifyFuncs(m, nil) }

// VerifyFuncs is Verify, but it checks the body of f only when check(f) is true (nil checks all).
// The module-level checks always run, and the functions are visited in module order.
func VerifyFuncs(m *Module, check func(*Func) bool) (err error) {
	defer func() {
		if r := recover(); r != nil {
			vf, ok := r.(verifyFail)
			if !ok {
				panic(r)
			}
			err = vf.err
		}
	}()
	v := &verifier{m: m, types: map[*HeapType]bool{}, globals: map[*Global]bool{}, funcs: map[*Func]bool{}, checkFn: check}
	v.module()
	return nil
}

func (v *verifier) failf(format string, args ...any) {
	msg := fmt.Sprintf(format, args...)
	if v.f != nil {
		where := "func " + v.f.Name
		if v.blk != nil {
			where += fmt.Sprintf(" b%d", v.blkPos)
		}
		msg = where + ": " + msg
	}
	panic(verifyFail{errors.New(msg)})
}

func (v *verifier) storable(t Type, what string) {
	switch t.Kind {
	case KI32, KI64, KF32, KF64:
		return
	case KRef:
		if t.Heap != nil && v.types[t.Heap] {
			return
		}
	}
	v.failf("%s has invalid type %s", what, t)
}

func (v *verifier) module() {
	m := v.m
	if m.Level > L2 {
		v.failf("unknown level %d", uint8(m.Level))
	}
	for i, h := range m.Types {
		if h == nil || h.Index != i {
			v.failf("type #%d has a wrong Index", i)
		}
		v.types[h] = true
	}
	for _, h := range m.Types {
		v.heapType(h)
	}
	for i, g := range m.Globals {
		if g == nil || g.Index != i {
			v.failf("global #%d has a wrong Index", i)
		}
		v.storable(g.Type, "global @"+g.Name)
		v.globals[g] = true
	}
	for i, h := range m.Hosts {
		if h == nil || h.Index != i {
			v.failf("import #%d has a wrong Index", i)
		}
		for _, t := range h.Params {
			v.storable(t, "import "+h.FullName())
		}
		for _, t := range h.Results {
			v.storable(t, "import "+h.FullName())
		}
	}
	for i, f := range m.Funcs {
		if f == nil || f.Index != i {
			v.failf("func #%d has a wrong Index", i)
		}
		v.funcs[f] = true
	}
	e := m.Entry
	if e == nil || !v.funcs[e] || e.Name != "$main" || len(e.Params) != 0 || len(e.Results) != 0 {
		v.failf("the entry must be \"$main\" with no params and no results")
	}
	todo := make([]*Func, 0, len(m.Funcs))
	for _, f := range m.Funcs {
		if v.checkFn == nil || v.checkFn(f) {
			todo = append(todo, f)
		}
	}
	v.functions(todo)
}

// functions checks the function bodies, concurrently when there is enough work. The module
// tables are only read from here on, and every worker has its own verifier state. The failure
// of the first function in order is the one reported.
func (v *verifier) functions(todo []*Func) {
	var workers [maxWorkers]*verifier
	failed := make([]any, len(todo))
	ForEachFunc(todo, func(worker, i int) {
		w := workers[worker]
		if w == nil {
			w = &verifier{m: v.m, types: v.types, globals: v.globals, funcs: v.funcs}
			workers[worker] = w
		}
		defer func() { failed[i] = recover() }()
		w.function(todo[i])
	})
	for _, r := range failed {
		if r != nil {
			panic(r)
		}
	}
}

func (v *verifier) heapType(h *HeapType) {
	if h.Pack != NarrowI32 && (h.Kind != HData || !h.Elem.Equal(I32) || !h.Pack.Valid()) {
		v.failf("type $%s: packed storage %s needs data of i32", h.Name, h.Pack)
	}
	switch h.Kind {
	case HString:
	case HData:
		v.storable(h.Elem, "element of $"+h.Name)
	case HArray:
		if h.Data == nil || !v.types[h.Data] || h.Data.Kind != HData || h.Rank < 1 {
			v.failf("array type $%s needs a data type and rank >= 1", h.Name)
		}
		if len(h.Fields) != 2+2*h.Rank || !h.Fields[0].Type.Equal(Ref(h.Data)) {
			v.failf("array type $%s has a wrong field layout", h.Name)
		}
		for _, f := range h.Fields[1:] {
			if !f.Type.Equal(I32) {
				v.failf("array type $%s has a wrong field layout", h.Name)
			}
		}
	case HStruct:
		for _, f := range h.Fields {
			v.storable(f.Type, "field "+f.Name+" of $"+h.Name)
		}
	case HFrame:
		if v.m.Level != L2 {
			v.failf("frame type $%s is only allowed at L2", h.Name)
		}
		if len(h.Fields) == 0 || h.Fields[0].Name != "state" || !h.Fields[0].Type.Equal(I32) {
			v.failf("frame type $%s must start with {state, i32}", h.Name)
		}
		if h.Super != nil && (!v.types[h.Super] || h.Super.Kind != HFrame || h.Super.Super != nil) {
			v.failf("frame type $%s must extend the base frame", h.Name)
		}
		for _, f := range h.Fields {
			v.storable(f.Type, "field "+f.Name+" of $"+h.Name)
		}
	case HClass:
		v.classType(h)
	default:
		v.failf("type $%s has unknown kind %d", h.Name, uint8(h.Kind))
	}
}

func (v *verifier) function(f *Func) {
	v.f, v.blk = f, nil
	m := v.m
	if len(f.Blocks) == 0 {
		v.failf("no blocks")
	}
	if m.Level != L2 && f.Resumable {
		v.failf("resumable function at %s", m.Level)
	}
	if f.Resumable {
		if f.Frame == nil || f.Frame.Kind != HFrame || !v.types[f.Frame] {
			v.failf("a resumable function needs a frame type")
		}
		if f.NumStates < 1 {
			v.failf("a resumable function needs NumStates >= 1")
		}
	}
	v.pos.reset(f.nextBlock)
	for i, b := range f.Blocks {
		if b == nil || b.Func != f {
			v.failf("block %d does not belong to the function", i)
		}
		if _, dup := v.pos.get(b); dup {
			v.failf("block %d is listed twice", i)
		}
		v.pos.set(b, i)
	}
	entry := f.Blocks[0]
	if len(entry.Params) != len(f.Params) {
		v.failf("entry has %d params, the function %d", len(entry.Params), len(f.Params))
	}
	for i, p := range entry.Params {
		if p == nil || !p.Type.Equal(f.Params[i]) {
			v.failf("entry param %d does not match the function params", i)
		}
	}
	var states []int
	if f.Resumable {
		states = make([]int, f.NumStates)
	}
	for i, b := range f.Blocks {
		v.blk, v.blkPos = b, i
		for _, e := range b.Term.Succs {
			if e.To == nil {
				v.failf("nil successor")
			}
			if _, ok := v.pos.get(e.To); !ok {
				v.failf("successor is not in this function")
			}
			if e.To == entry {
				v.failf("the entry block has predecessors")
			}
		}
		if m.Level != L2 && b.ResumeState != -1 {
			v.failf("ResumeState %d at %s", b.ResumeState, m.Level)
		}
		if f.Resumable && b.ResumeState >= 0 {
			if b.ResumeState >= f.NumStates {
				v.failf("ResumeState %d >= NumStates %d", b.ResumeState, f.NumStates)
			}
			states[b.ResumeState]++
		}
	}
	v.blk = nil
	if f.Resumable {
		for s := 0; s < f.NumStates; s++ {
			if states[s] != 1 {
				v.failf("state %d has %d blocks, want exactly 1", s, states[s])
			}
		}
	}
	v.dom = f.Dominators()
	v.defs.reset(f.nextValue)
	for i, b := range f.Blocks {
		v.blk, v.blkPos = b, i
		for j, p := range b.Params {
			if p == nil || p.Op != OpParam || p.Block != b || p.AuxInt != int64(j) {
				v.failf("bad block param %d", j)
			}
			v.storable(p.Type, "block param")
			v.define(p, b, -1)
		}
		for j, x := range b.Values {
			if x == nil || x.Block != b {
				v.failf("value %d does not belong to the block", j)
			}
			if x.Op == OpParam {
				v.failf("v%d: param op outside the param list", x.ID)
			}
			v.define(x, b, j)
		}
	}
	for i, b := range f.Blocks {
		v.blk, v.blkPos = b, i
		for j, x := range b.Values {
			for _, a := range x.Args {
				v.use(a, b, j, x.Op == OpExtract)
			}
			v.value(x)
			if x.Op == OpRaise || (x.Op == OpCallHost && m.Hosts[x.AuxInt].NoReturn) {
				if j != len(b.Values)-1 || b.Term.Kind != TermUnreachable {
					v.failf("v%d: %s must be the last value of a block that ends with unreachable", x.ID, x.Op)
				}
			}
		}
		v.term(b)
	}
	v.blk = nil
}

func (v *verifier) define(x *Value, b *Block, idx int) {
	if _, dup := v.defs.lookup(x); dup {
		v.failf("v%d is defined twice", x.ID)
	}
	v.defs.add(x, b, idx)
}

func (v *verifier) blockIndex(b *Block) int {
	i, _ := v.pos.get(b)
	return i
}

func (v *verifier) use(a *Value, b *Block, idx int, allowTuple bool) {
	if a == nil {
		v.failf("nil operand")
	}
	def, ok := v.defs.lookup(a)
	if !ok {
		v.failf("operand v%d is not defined in this function", a.ID)
	}
	if a.Type.Kind == KTuple && !allowTuple {
		v.failf("tuple v%d may only be used by extract", a.ID)
	}
	if a.Type.Kind == KVoid {
		v.failf("void v%d is used as an operand", a.ID)
	}
	if !v.dom.reachable(b) {
		return
	}
	db := def.b
	if db == b {
		if def.idx >= idx {
			v.failf("v%d is used before its definition", a.ID)
		}
		return
	}
	if !v.dom.Dominates(db, b) {
		v.failf("v%d (defined in b%d) does not dominate its use", a.ID, v.blockIndex(db))
	}
}

func (v *verifier) term(b *Block) {
	t := b.Term
	f := v.f
	end := len(b.Values)
	if t.Cond != nil {
		v.use(t.Cond, b, end, false)
	}
	for _, a := range t.Args {
		v.use(a, b, end, false)
	}
	for _, e := range t.Succs {
		if len(e.Args) != len(e.To.Params) {
			v.failf("edge to b%d passes %d args, want %d", v.blockIndex(e.To), len(e.Args), len(e.To.Params))
		}
		for i, a := range e.Args {
			v.use(a, b, end, false)
			if !a.Type.Equal(e.To.Params[i].Type) {
				v.failf("edge to b%d: arg %d has type %s, want %s", v.blockIndex(e.To), i, a.Type, e.To.Params[i].Type)
			}
		}
	}
	cond := func(name string) {
		if t.Cond == nil || !t.Cond.Type.Equal(I32) {
			v.failf("%s needs an i32 condition", name)
		}
	}
	switch t.Kind {
	case TermNone:
		v.failf("block has no terminator")
	case TermJump:
		if len(t.Succs) != 1 || t.Cond != nil || len(t.Args) != 0 {
			v.failf("malformed jump")
		}
	case TermIf:
		if len(t.Succs) != 2 || len(t.Args) != 0 {
			v.failf("malformed if")
		}
		cond("if")
	case TermSwitch:
		if len(t.Succs) < 1 || len(t.Args) != 0 {
			v.failf("malformed switch")
		}
		cond("switch")
	case TermDispatch:
		if v.m.Level != L2 || !f.Resumable {
			v.failf("dispatch is only allowed in resumable L2 functions")
		}
		cond("dispatch")
		if len(t.Succs) != f.NumStates {
			v.failf("dispatch lists %d blocks, want %d", len(t.Succs), f.NumStates)
		}
		for i, e := range t.Succs {
			if e.To.ResumeState != i {
				v.failf("dispatch must list the state blocks in state order")
			}
		}
	case TermReturn:
		if len(t.Succs) != 0 || len(t.Args) != len(f.Results) {
			v.failf("return passes %d values, want %d", len(t.Args), len(f.Results))
		}
		for i, a := range t.Args {
			if !a.Type.Equal(f.Results[i]) {
				v.failf("return value %d has type %s, want %s", i, a.Type, f.Results[i])
			}
		}
	case TermUnreachable:
		if len(t.Succs) != 0 || len(t.Args) != 0 || t.Cond != nil {
			v.failf("malformed unreachable")
		}
	default:
		v.failf("unknown terminator kind %d", uint8(t.Kind))
	}
}

func resultType(rs []Type) Type {
	switch len(rs) {
	case 0:
		return Void
	case 1:
		return rs[0]
	}
	return Tuple(rs...)
}

func elemOf(h *HeapType) Type {
	if h.Kind == HString {
		return I32
	}
	return h.Elem
}

func (v *verifier) check(x *Value, ok bool, what string) {
	if !ok {
		v.failf("v%d %s: %s", x.ID, x.Op, what)
	}
}

func (v *verifier) want(x *Value, n int) {
	if len(x.Args) != n {
		v.failf("v%d %s: want %d args, have %d", x.ID, x.Op, n, len(x.Args))
	}
}

func (v *verifier) arg(x *Value, i int, want Type) {
	if got := x.Args[i].Type; !got.Equal(want) {
		v.failf("v%d %s: arg %d has type %s, want %s", x.ID, x.Op, i, got, want)
	}
}

func (v *verifier) result(x *Value, want Type) {
	if !x.Type.Equal(want) {
		v.failf("v%d %s: result has type %s, want %s", x.ID, x.Op, x.Type, want)
	}
}

func (v *verifier) heap(x *Value, kinds ...HeapKind) *HeapType {
	h := x.Heap
	v.check(x, h != nil && v.types[h], "heap type missing or not in the module")
	for _, k := range kinds {
		if h.Kind == k {
			return h
		}
	}
	v.check(x, false, "wrong heap type kind for this op")
	return nil
}

func (v *verifier) field(x *Value, h *HeapType) Field {
	v.check(x, x.AuxInt >= 0 && x.AuxInt < int64(len(h.Fields)), "field index out of range")
	return h.Fields[x.AuxInt]
}

func (v *verifier) value(x *Value) {
	m := v.m
	a := x.Args
	t := x.Type
	switch x.Op {
	case OpConstI32:
		v.want(x, 0)
		v.result(x, I32)
		v.check(x, x.AuxInt == int64(int32(x.AuxInt)), "constant out of i32 range")
	case OpConstI64:
		v.want(x, 0)
		v.result(x, I64)
	case OpConstF32:
		v.want(x, 0)
		v.result(x, F32)
		v.check(x, math.IsNaN(x.AuxF) || float64(float32(x.AuxF)) == x.AuxF, "constant is not float32-exact")
	case OpConstF64:
		v.want(x, 0)
		v.result(x, F64)
	case OpConstStr:
		v.want(x, 0)
		v.check(x, t.Kind == KRef && t.Heap != nil && t.Heap.Kind == HString && v.types[t.Heap], "result must be ref $str")
		v.check(x, x.AuxInt >= 0 && x.AuxInt < int64(len(m.Strings)), "string index out of range")
	case OpConstNull:
		v.want(x, 0)
		v.result(x, Ref(v.heap(x, HString, HData, HArray, HStruct, HFrame, HClass)))
	case OpCopy:
		v.want(x, 1)
		v.check(x, t.Kind != KVoid && t.Kind != KTuple, "cannot copy void or tuple values")
		v.arg(x, 0, t)
	case OpAdd, OpSub, OpMul:
		v.want(x, 2)
		v.check(x, isNum(t), "needs a numeric type")
		v.arg(x, 0, t)
		v.arg(x, 1, t)
	case OpNeg:
		v.want(x, 1)
		v.check(x, isNum(t), "needs a numeric type")
		v.arg(x, 0, t)
	case OpDivF:
		v.want(x, 2)
		v.check(x, t.IsFloat(), "needs a float type")
		v.arg(x, 0, t)
		v.arg(x, 1, t)
	case OpDivS, OpRemS, OpAnd, OpOr, OpXor, OpShl, OpShrS, OpShrU, OpRotl:
		v.want(x, 2)
		v.check(x, t.IsInt(), "needs an integer type")
		v.arg(x, 0, t)
		v.arg(x, 1, t)
	case OpNot:
		v.want(x, 1)
		v.check(x, t.IsInt(), "needs an integer type")
		v.arg(x, 0, t)
	case OpAbsF, OpFloor, OpTrunc, OpSqrt:
		v.want(x, 1)
		v.check(x, t.IsFloat(), "needs a float type")
		v.arg(x, 0, t)
	case OpEq, OpNe, OpLt, OpLe, OpGt, OpGe:
		v.want(x, 2)
		v.check(x, isNum(a[0].Type), "needs numeric operands")
		v.arg(x, 1, a[0].Type)
		v.result(x, I32)
	case OpLtU, OpLeU, OpGtU, OpGeU:
		v.want(x, 2)
		v.check(x, a[0].Type.IsInt(), "needs integer operands")
		v.arg(x, 1, a[0].Type)
		v.result(x, I32)
	case OpSelect:
		v.want(x, 3)
		v.arg(x, 0, I32)
		v.check(x, t.Kind != KVoid && t.Kind != KTuple, "cannot select void or tuple values")
		v.arg(x, 1, t)
		v.arg(x, 2, t)
	case OpExtendS, OpExtendU:
		v.want(x, 1)
		v.arg(x, 0, I32)
		v.result(x, I64)
	case OpWrap:
		v.want(x, 1)
		v.arg(x, 0, I64)
		v.result(x, I32)
	case OpI2F:
		v.want(x, 1)
		v.check(x, a[0].Type.IsInt() && t.IsFloat(), "i2f converts int to float")
	case OpF2F:
		v.want(x, 1)
		v.check(x, a[0].Type.IsFloat() && t.IsFloat() && a[0].Type.Kind != t.Kind, "f2f converts between f32 and f64")
	case OpF2I:
		v.want(x, 1)
		v.check(x, a[0].Type.IsFloat() && t.IsInt(), "f2i converts float to int")
	case OpBits:
		v.want(x, 1)
		k := a[0].Type.Kind
		ok := (k == KF32 && t.Kind == KI32) || (k == KI32 && t.Kind == KF32) || (k == KF64 && t.Kind == KI64) || (k == KI64 && t.Kind == KF64)
		v.check(x, ok, "bits reinterprets f32<->i32 or f64<->i64")
	case OpCheckBounds:
		v.want(x, 3)
		v.arg(x, 0, I32)
		v.arg(x, 1, I32)
		v.arg(x, 2, I32)
		v.result(x, Void)
	case OpCheckNull:
		v.want(x, 2)
		v.check(x, a[0].Type.Kind == KRef, "needs a ref operand")
		v.arg(x, 1, I32)
		v.result(x, Void)
	case OpCheckDivZero:
		v.want(x, 2)
		v.check(x, a[0].Type.IsInt(), "needs an integer operand")
		v.arg(x, 1, I32)
		v.result(x, Void)
	case OpCheckOverflow:
		switch ArithKind(x.AuxInt) {
		case ArithAdd, ArithSub, ArithMul, ArithDivS:
			v.want(x, 3)
			v.check(x, a[0].Type.IsInt(), "needs integer operands")
			v.arg(x, 1, a[0].Type)
			v.arg(x, 2, I32)
		case ArithNeg, ArithAbs:
			v.want(x, 2)
			v.check(x, a[0].Type.IsInt(), "needs an integer operand")
			v.arg(x, 1, I32)
		default:
			v.check(x, false, "unknown arithmetic kind")
		}
		v.result(x, Void)
	case OpCheckF2I:
		v.want(x, 2)
		v.check(x, a[0].Type.IsFloat(), "needs a float operand")
		v.arg(x, 1, I32)
		v.check(x, x.AuxInt == int64(KI32) || x.AuxInt == int64(KI64), "AuxInt must be KI32 or KI64")
		v.result(x, Void)
	case OpCheckNarrow:
		v.want(x, 2)
		v.narrowKind(x)
		v.arg(x, 1, I32)
		v.result(x, Void)
	case OpRaise:
		v.want(x, 2)
		v.arg(x, 0, I32)
		v.arg(x, 1, I32)
		v.result(x, Void)
	case OpStmtMark:
		v.want(x, 0)
		v.result(x, Void)
		if x.AuxInt < 0 || x.AuxInt >= int64(len(m.Stmts)) {
			v.failf("v%d %s: stmt id %d out of range", x.ID, x.Op, x.AuxInt)
		}
	case OpGlobalGet:
		v.want(x, 0)
		v.check(x, x.Global != nil && v.globals[x.Global], "global is not in the module")
		v.result(x, x.Global.Type)
	case OpGlobalSet:
		v.want(x, 1)
		v.check(x, x.Global != nil && v.globals[x.Global], "global is not in the module")
		v.arg(x, 0, x.Global.Type)
		v.result(x, Void)
	case OpCall:
		v.check(x, x.Func != nil && v.funcs[x.Func], "callee is not in the module")
		v.check(x, len(a) == len(x.Func.Params), "argument count does not match the callee")
		for i := range a {
			v.arg(x, i, x.Func.Params[i])
		}
		v.result(x, resultType(x.Func.Results))
	case OpCallHost:
		v.check(x, x.AuxInt >= 0 && x.AuxInt < int64(len(m.Hosts)), "import index out of range")
		h := m.Hosts[x.AuxInt]
		v.check(x, x.Sym == h.FullName(), "Sym does not match the import")
		v.check(x, len(a) == len(h.Params), "argument count does not match the import")
		for i := range a {
			v.arg(x, i, h.Params[i])
		}
		if m.Level == L2 && h.Suspends {
			v.result(x, I32)
			v.check(x, v.f.Resumable, "a suspending import may only be called from a resumable function")
		} else {
			v.result(x, resultType(h.Results))
		}
	case OpExtract:
		v.want(x, 1)
		tt := a[0].Type
		v.check(x, tt.Kind == KTuple, "needs a tuple operand")
		v.check(x, x.AuxInt >= 0 && x.AuxInt < int64(len(tt.Elems)), "element index out of range")
		v.result(x, tt.Elems[x.AuxInt])
	case OpStructNew:
		h := v.heap(x, HStruct, HArray, HFrame, HClass)
		v.check(x, len(a) == len(h.Fields), "field count does not match")
		for i := range a {
			v.arg(x, i, h.Fields[i].Type)
		}
		v.result(x, Ref(h))
	case OpStructGet:
		v.want(x, 1)
		h := v.heap(x, HStruct, HArray, HFrame, HClass)
		v.object(x, h)
		v.result(x, v.field(x, h).Type)
	case OpStructSet:
		v.want(x, 2)
		h := v.heap(x, HStruct, HArray, HFrame, HClass)
		v.object(x, h)
		v.arg(x, 1, v.field(x, h).Type)
		v.result(x, Void)
	case OpDataNew:
		v.want(x, 2)
		h := v.heap(x, HData, HString)
		v.arg(x, 0, I32)
		v.arg(x, 1, elemOf(h))
		v.result(x, Ref(h))
	case OpDataLen:
		v.want(x, 1)
		h := v.heap(x, HData, HString)
		v.arg(x, 0, Ref(h))
		v.result(x, I32)
	case OpDataGet:
		v.want(x, 2)
		h := v.heap(x, HData, HString)
		v.arg(x, 0, Ref(h))
		v.arg(x, 1, I32)
		v.result(x, elemOf(h))
	case OpDataSet:
		v.want(x, 3)
		h := v.heap(x, HData, HString)
		v.arg(x, 0, Ref(h))
		v.arg(x, 1, I32)
		v.arg(x, 2, elemOf(h))
		v.result(x, Void)
	case OpDataCopy:
		v.want(x, 5)
		h := v.heap(x, HData, HString)
		v.arg(x, 0, Ref(h))
		v.arg(x, 1, I32)
		v.arg(x, 2, Ref(h))
		v.arg(x, 3, I32)
		v.arg(x, 4, I32)
		v.result(x, Void)
	case OpDataFill:
		v.want(x, 4)
		h := v.heap(x, HData, HString)
		v.arg(x, 0, Ref(h))
		v.arg(x, 1, I32)
		v.arg(x, 2, elemOf(h))
		v.arg(x, 3, I32)
		v.result(x, Void)
	case OpModeCheck:
		v.want(x, 0)
		v.result(x, I32)
		v.check(x, x.AuxInt >= ModeRun && x.AuxInt <= ModeRewinding, "mode out of range")
	case OpModeSet:
		v.want(x, 0)
		v.result(x, Void)
		v.check(x, x.AuxInt >= ModeRun && x.AuxInt <= ModeRewinding, "mode out of range")
	case OpFuelDec:
		v.want(x, 0)
		v.result(x, I32)
		v.check(x, x.AuxInt > 0, "fuel weight must be positive")
	case OpSaveFrame:
		h := v.heap(x, HFrame)
		v.check(x, len(a) == len(h.Fields)-1, "frame.save needs one value per field after state")
		for i := range a {
			v.arg(x, i, h.Fields[i+1].Type)
		}
		v.check(x, x.AuxInt >= 0, "state must be >= 0")
		v.result(x, Void)
	case OpLoadFrame:
		v.want(x, 0)
		v.result(x, Ref(v.heap(x, HFrame)))
	default:
		v.check(x, v.refOp(x), "unknown op")
	}
	if isL2Op(x.Op) {
		v.check(x, m.Level == L2, "L2 op at "+m.Level.String())
		v.check(x, v.f.Resumable, "L2 op needs a resumable function")
	}
}
