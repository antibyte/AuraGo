package wasm

import (
	"fmt"
	"runtime"
	"sync"
	"sync/atomic"
)

// vfail carries a validation error through panic/recover inside funcVal.
type vfail struct{ err error }

type ctrlFrame struct {
	op          byte
	params      []ValType
	results     []ValType
	height      int
	unreachable bool
	initSnap    []bool
}

// funcVal validates one function body or constant expression.
type funcVal struct {
	c         *modCtx
	r         *reader
	locals    []ValType
	localInit []bool
	hasNonDef bool
	results   []ValType
	stack     []ValType
	ctrls     []ctrlFrame
	constMode bool
	nGlobals  int
}

// Validate decodes bin and validates it against the WasBas feature set: MVP,
// multi-value, bulk memory (+ data count), sign extension, non-trapping
// float-to-int, GC (struct, array, sub, ref.cast, br_on_cast) and the
// fixed-width operations in simd.go.
func Validate(bin []byte) error {
	m, err := Decode(bin)
	if err != nil {
		return err
	}
	return ValidateModule(m)
}

// ValidateModule validates an in-memory module: module-level rules, constant
// expressions and every function body.
func ValidateModule(m *Module) error {
	c, err := validateModule(m)
	if err != nil {
		return err
	}
	nImpG := m.ImportCount(ExternGlobal)
	for i, g := range m.Globals {
		if err := c.validateConst(g.Init, g.Type.Type, nImpG+i); err != nil {
			return fmt.Errorf("global %d initializer: %v", i, err)
		}
	}
	for i, d := range m.Data {
		if d.Passive {
			continue
		}
		if err := c.validateConst(d.Offset, I32, len(c.globals)); err != nil {
			return fmt.Errorf("data segment %d offset: %v", i, err)
		}
	}
	nImpF := m.ImportCount(ExternFunc)
	workers := min(runtime.GOMAXPROCS(0), 8, len(m.Code))
	if workers > 1 && len(m.Code) >= 16 {
		errs := make([]error, len(m.Code))
		var next atomic.Int64
		work := func() {
			for {
				i := int(next.Add(1)) - 1
				if i >= len(m.Code) {
					return
				}
				if err := c.validateFunc(m.Funcs[i], m.Code[i]); err != nil {
					errs[i] = fmt.Errorf("function %d: %v", nImpF+i, err)
				}
			}
		}
		var wg sync.WaitGroup
		for w := 1; w < workers; w++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				work()
			}()
		}
		work()
		wg.Wait()
		for _, err := range errs {
			if err != nil {
				return err
			}
		}
		return nil
	}
	for i, fb := range m.Code {
		if err := c.validateFunc(m.Funcs[i], fb); err != nil {
			return fmt.Errorf("function %d: %v", nImpF+i, err)
		}
	}
	return nil
}

func (c *modCtx) validateConst(code []byte, want ValType, nGlobals int) error {
	v := &funcVal{c: c, r: &reader{b: code}, constMode: true, nGlobals: nGlobals}
	v.ctrls = []ctrlFrame{{results: []ValType{want}}}
	return v.run()
}

func (c *modCtx) validateFunc(typeIdx uint32, fb FuncBody) error {
	ft := c.types[typeIdx].Comp
	v := &funcVal{c: c, r: &reader{b: fb.Body}, results: ft.Results, nGlobals: len(c.globals)}
	v.locals = append(v.locals, ft.Params...)
	v.localInit = make([]bool, len(ft.Params))
	for i := range v.localInit {
		v.localInit[i] = true
	}
	total := 0
	for _, l := range fb.Locals {
		total += int(l.Count)
		if total > 50000 {
			return fmt.Errorf("more than 50000 locals")
		}
		def := l.Type.Defaultable()
		if !def {
			v.hasNonDef = true
		}
		for k := uint32(0); k < l.Count; k++ {
			v.locals = append(v.locals, l.Type)
			v.localInit = append(v.localInit, def)
		}
	}
	v.ctrls = []ctrlFrame{{results: ft.Results}}
	return v.run()
}

func (v *funcVal) run() (err error) {
	defer func() {
		if p := recover(); p != nil {
			f, ok := p.(vfail)
			if !ok {
				panic(p)
			}
			err = f.err
		}
	}()
	for {
		if v.step(v.byte()) {
			if !v.r.eof() {
				v.fail("bytes after the final end")
			}
			return nil
		}
	}
}

func (v *funcVal) fail(format string, args ...any) {
	panic(vfail{v.r.errorf(format, args...)})
}

func (v *funcVal) check(err error) {
	if err != nil {
		panic(vfail{err})
	}
}

func (v *funcVal) byte() byte {
	b, err := v.r.byte()
	v.check(err)
	return b
}

func (v *funcVal) u32() uint32 {
	x, err := v.r.u32()
	v.check(err)
	return x
}

func (v *funcVal) skip(n int) {
	_, err := v.r.bytes(n)
	v.check(err)
}

func (v *funcVal) heap() HeapType {
	h, err := v.r.heapType()
	v.check(err)
	if h.Concrete() && int(h) >= len(v.c.types) {
		v.fail("type index %d out of range", h)
	}
	return h
}

func (v *funcVal) valType() ValType {
	t, err := v.r.valType(false)
	v.check(err)
	if t.IsRef() && t.Heap.Concrete() && int(t.Heap) >= len(v.c.types) {
		v.fail("type index %d out of range", t.Heap)
	}
	return t
}

func (v *funcVal) push(t ValType) { v.stack = append(v.stack, t) }

func (v *funcVal) pushes(ts []ValType) {
	for _, t := range ts {
		v.push(t)
	}
}

func (v *funcVal) pop() ValType {
	f := &v.ctrls[len(v.ctrls)-1]
	if len(v.stack) == f.height {
		if f.unreachable {
			return ValType{}
		}
		v.fail("operand stack underflow")
	}
	t := v.stack[len(v.stack)-1]
	v.stack = v.stack[:len(v.stack)-1]
	return t
}

func (v *funcVal) popExpect(want ValType) ValType {
	got := v.pop()
	if !v.c.subVal(got, want) {
		v.fail("type mismatch: expected %s, found %s", want, got)
	}
	return got
}

func (v *funcVal) popsExpect(ts []ValType) []ValType {
	out := make([]ValType, len(ts))
	for i := len(ts) - 1; i >= 0; i-- {
		out[i] = v.popExpect(ts[i])
	}
	return out
}

func (v *funcVal) popsExpectDiscard(ts []ValType) {
	for i := len(ts) - 1; i >= 0; i-- {
		v.popExpect(ts[i])
	}
}

func (v *funcVal) pushCtrl(op byte, params, results []ValType) {
	var snap []bool
	if v.hasNonDef {
		snap = append([]bool(nil), v.localInit...)
	}
	v.ctrls = append(v.ctrls, ctrlFrame{op: op, params: params, results: results, height: len(v.stack), initSnap: snap})
	v.pushes(params)
}

func (v *funcVal) popCtrl() ctrlFrame {
	f := v.ctrls[len(v.ctrls)-1]
	v.popsExpectDiscard(f.results)
	if len(v.stack) != f.height {
		v.fail("%d extra values on the stack at the end of a block", len(v.stack)-f.height)
	}
	v.ctrls = v.ctrls[:len(v.ctrls)-1]
	if v.hasNonDef && f.initSnap != nil {
		copy(v.localInit, f.initSnap)
	}
	return f
}

func (v *funcVal) setUnreachable() {
	f := &v.ctrls[len(v.ctrls)-1]
	v.stack = v.stack[:f.height]
	f.unreachable = true
}

func (v *funcVal) label(l uint32) []ValType {
	if int(l) >= len(v.ctrls) {
		v.fail("label %d out of range", l)
	}
	f := v.ctrls[len(v.ctrls)-1-int(l)]
	if f.op == OpLoop {
		return f.params
	}
	return f.results
}

func (v *funcVal) local(x uint32) ValType {
	if int(x) >= len(v.locals) {
		v.fail("local index %d out of range", x)
	}
	return v.locals[x]
}

func (v *funcVal) global(x uint32) GlobalType {
	if int(x) >= v.nGlobals {
		v.fail("global index %d out of range", x)
	}
	return v.c.globals[x]
}

func (v *funcVal) needMem() {
	if v.c.numMem == 0 {
		v.fail("memory instruction without a memory")
	}
}

func (v *funcVal) memIndex() {
	if b := v.byte(); b != 0 {
		v.fail("memory index %d is outside the P1 feature set", b)
	}
	v.needMem()
}

func (v *funcVal) dataIndex(d uint32) {
	if !v.c.m.HasDataCount {
		v.fail("data index used without a data count section")
	}
	if int(d) >= len(v.c.m.Data) {
		v.fail("data index %d out of range", d)
	}
}

func (v *funcVal) blockType() ([]ValType, []ValType) {
	b, err := v.r.peek()
	v.check(err)
	switch {
	case b == 0x40:
		v.r.pos++
		return nil, nil
	case b >= 0x63 && b <= 0x7F:
		return nil, []ValType{v.valType()}
	}
	x, err := v.r.s33()
	v.check(err)
	if x < 0 || int(x) >= len(v.c.types) || v.c.types[x].Comp.Kind != CompFunc {
		v.fail("invalid block type index %d", x)
	}
	ft := v.c.types[x].Comp
	return ft.Params, ft.Results
}

func constOp(op byte) bool {
	switch op {
	case OpI32Const, OpI64Const, OpF32Const, OpF64Const, OpRefNull, OpGlobalGet,
		OpI32Add, OpI32Sub, OpI32Mul, OpI64Add, OpI64Sub, OpI64Mul, OpEnd, OpPrefixGC:
		return true
	}
	return false
}

func constGC(sub uint32) bool {
	switch sub {
	case GCStructNew, GCStructNewDefault, GCArrayNew, GCArrayNewDefault, GCArrayNewFixed, GCRefI31:
		return true
	}
	return false
}

// step validates one instruction; it reports whether the outermost frame ended.
func (v *funcVal) step(op byte) bool {
	if v.constMode && !constOp(op) {
		v.fail("instruction %#x is not a constant instruction", op)
	}
	switch {
	case op >= OpI32Load && op <= OpI64Store32:
		v.memAccess(op)
		return false
	case op >= OpI32Eqz && op <= OpI64Extend32S:
		arg, count, result := numSig(op)
		for i := 0; i < count; i++ {
			v.popExpect(arg)
		}
		v.push(result)
		return false
	}
	switch op {
	case OpUnreachable:
		v.setUnreachable()
	case OpNop:
	case OpBlock, OpLoop:
		params, results := v.blockType()
		v.popsExpectDiscard(params)
		v.pushCtrl(op, params, results)
	case OpIf:
		params, results := v.blockType()
		v.popExpect(I32)
		v.popsExpectDiscard(params)
		v.pushCtrl(op, params, results)
	case OpElse:
		f := v.popCtrl()
		if f.op != OpIf {
			v.fail("else without if")
		}
		v.pushCtrl(OpElse, f.params, f.results)
	case OpEnd:
		f := v.popCtrl()
		if f.op == OpIf {
			if len(f.params) != len(f.results) {
				v.fail("if without else must not change the stack types")
			}
			for i := range f.params {
				if !v.c.subVal(f.params[i], f.results[i]) {
					v.fail("if without else must not change the stack types")
				}
			}
		}
		v.pushes(f.results)
		return len(v.ctrls) == 0
	case OpBr:
		v.popsExpectDiscard(v.label(v.u32()))
		v.setUnreachable()
	case OpBrIf:
		ts := v.label(v.u32())
		v.popExpect(I32)
		v.popsExpectDiscard(ts)
		v.pushes(ts)
	case OpBrTable:
		v.brTable()
	case OpReturn:
		v.popsExpectDiscard(v.results)
		v.setUnreachable()
	case OpCall:
		x := v.u32()
		if int(x) >= len(v.c.funcs) {
			v.fail("function index %d out of range", x)
		}
		ft := v.c.types[v.c.funcs[x]].Comp
		v.popsExpectDiscard(ft.Params)
		v.pushes(ft.Results)
	case OpReturnCall:
		x := v.u32()
		if int(x) >= len(v.c.funcs) {
			v.fail("function index %d out of range", x)
		}
		ft := v.c.types[v.c.funcs[x]].Comp
		v.popsExpectDiscard(ft.Params)
		if len(ft.Results) != len(v.results) {
			v.fail("return_call result count %d does not match function result count %d", len(ft.Results), len(v.results))
		}
		for i := range ft.Results {
			if !v.c.subVal(ft.Results[i], v.results[i]) {
				v.fail("return_call result %d mismatch: expected %s, found %s", i, v.results[i], ft.Results[i])
			}
		}
		v.setUnreachable()
	case OpDrop:
		v.pop()
	case OpSelect:
		v.selectUntyped()
	case OpSelectT:
		if v.u32() != 1 {
			v.fail("typed select needs exactly one type")
		}
		t := v.valType()
		v.popExpect(I32)
		v.popExpect(t)
		v.popExpect(t)
		v.push(t)
	case OpLocalGet:
		x := v.u32()
		t := v.local(x)
		if v.hasNonDef && !v.localInit[x] {
			v.fail("local %d read before initialization", x)
		}
		v.push(t)
	case OpLocalSet:
		x := v.u32()
		v.popExpect(v.local(x))
		if v.hasNonDef {
			v.localInit[x] = true
		}
	case OpLocalTee:
		x := v.u32()
		t := v.local(x)
		v.popExpect(t)
		if v.hasNonDef {
			v.localInit[x] = true
		}
		v.push(t)
	case OpGlobalGet:
		g := v.global(v.u32())
		if v.constMode && g.Mutable {
			v.fail("constant expressions cannot read mutable globals")
		}
		v.push(g.Type)
	case OpGlobalSet:
		x := v.u32()
		g := v.global(x)
		if !g.Mutable {
			v.fail("global %d is immutable", x)
		}
		v.popExpect(g.Type)
	case OpMemorySize:
		v.memIndex()
		v.push(I32)
	case OpMemoryGrow:
		v.memIndex()
		v.popExpect(I32)
		v.push(I32)
	case OpI32Const:
		_, err := v.r.s32()
		v.check(err)
		v.push(I32)
	case OpI64Const:
		_, err := v.r.s64()
		v.check(err)
		v.push(I64)
	case OpF32Const:
		v.skip(4)
		v.push(F32)
	case OpF64Const:
		v.skip(8)
		v.push(F64)
	case OpRefNull:
		v.push(RefNull(v.heap()))
	case OpRefIsNull:
		t := v.pop()
		if t.Kind != kindUnknown && !t.IsRef() {
			v.fail("ref.is_null needs a reference, found %s", t)
		}
		v.push(I32)
	case OpRefEq:
		v.popExpect(RefNull(HeapEq))
		v.popExpect(RefNull(HeapEq))
		v.push(I32)
	case OpRefAsNonNull:
		t := v.pop()
		if t.Kind == kindUnknown {
			v.push(ValType{})
		} else if !t.IsRef() {
			v.fail("ref.as_non_null needs a reference, found %s", t)
		} else {
			v.push(Ref(t.Heap))
		}
	case OpPrefixGC:
		v.gcOp(v.u32())
	case OpPrefixMisc:
		v.miscOp(v.u32())
	case OpPrefixSIMD:
		v.simdOp(v.u32())
	default:
		v.fail("opcode %#x is outside the P1 feature set", op)
	}
	return false
}

func (v *funcVal) brTable() {
	n := v.u32()
	if int(n) > len(v.r.b)-v.r.pos {
		v.fail("br_table length %d exceeds the body", n)
	}
	labels := make([]uint32, n)
	for i := range labels {
		labels[i] = v.u32()
	}
	def := v.u32()
	v.popExpect(I32)
	dts := v.label(def)
	for _, l := range labels {
		ts := v.label(l)
		if len(ts) != len(dts) {
			v.fail("br_table targets have different arities")
		}
		v.pushes(v.popsExpect(ts))
	}
	v.popsExpectDiscard(dts)
	v.setUnreachable()
}

func (v *funcVal) selectUntyped() {
	v.popExpect(I32)
	t1 := v.pop()
	t2 := v.pop()
	if t1.IsRef() || t2.IsRef() {
		v.fail("select without a type cannot take references")
	}
	if t1.Kind != kindUnknown && t2.Kind != kindUnknown && t1.Kind != t2.Kind {
		v.fail("select operands differ: %s and %s", t2, t1)
	}
	if t1.Kind == kindUnknown {
		v.push(t2)
		return
	}
	v.push(t1)
}

func memSig(op byte) (ValType, uint32, bool) {
	switch op {
	case OpI32Load:
		return I32, 2, false
	case OpI64Load:
		return I64, 3, false
	case OpF32Load:
		return F32, 2, false
	case OpF64Load:
		return F64, 3, false
	case OpI32Load8S, OpI32Load8U:
		return I32, 0, false
	case OpI32Load16S, OpI32Load16U:
		return I32, 1, false
	case OpI64Load8S, OpI64Load8U:
		return I64, 0, false
	case OpI64Load16S, OpI64Load16U:
		return I64, 1, false
	case OpI64Load32S, OpI64Load32U:
		return I64, 2, false
	case OpI32Store:
		return I32, 2, true
	case OpI64Store:
		return I64, 3, true
	case OpF32Store:
		return F32, 2, true
	case OpF64Store:
		return F64, 3, true
	case OpI32Store8:
		return I32, 0, true
	case OpI32Store16:
		return I32, 1, true
	case OpI64Store8:
		return I64, 0, true
	case OpI64Store16:
		return I64, 1, true
	}
	return I64, 2, true
}

func (v *funcVal) memAccess(op byte) {
	t, natural, store := memSig(op)
	align := v.u32()
	v.u32()
	if align >= 64 {
		v.fail("multiple memories are outside the P1 feature set")
	}
	if align > natural {
		v.fail("alignment %d exceeds natural alignment %d", align, natural)
	}
	v.needMem()
	if store {
		v.popExpect(t)
		v.popExpect(I32)
		return
	}
	v.popExpect(I32)
	v.push(t)
}

// numSig returns the signature of a numeric opcode in 0x45..0xC4 without allocating.
func numSig(op byte) (ValType, int, ValType) {
	switch {
	case op == OpI32Eqz:
		return I32, 1, I32
	case op <= OpI32GeU:
		return I32, 2, I32
	case op == OpI64Eqz:
		return I64, 1, I32
	case op <= OpI64GeU:
		return I64, 2, I32
	case op <= OpF32Ge:
		return F32, 2, I32
	case op <= OpF64Ge:
		return F64, 2, I32
	case op <= OpI32Popcnt:
		return I32, 1, I32
	case op <= OpI32Rotr:
		return I32, 2, I32
	case op <= OpI64Popcnt:
		return I64, 1, I64
	case op <= OpI64Rotr:
		return I64, 2, I64
	case op <= OpF32Sqrt:
		return F32, 1, F32
	case op <= OpF32Copysign:
		return F32, 2, F32
	case op <= OpF64Sqrt:
		return F64, 1, F64
	case op <= OpF64Copysign:
		return F64, 2, F64
	case op == OpI32WrapI64:
		return I64, 1, I32
	case op <= OpI32TruncF32U:
		return F32, 1, I32
	case op <= OpI32TruncF64U:
		return F64, 1, I32
	case op <= OpI64ExtendI32U:
		return I32, 1, I64
	case op <= OpI64TruncF32U:
		return F32, 1, I64
	case op <= OpI64TruncF64U:
		return F64, 1, I64
	case op <= OpF32ConvertI32U:
		return I32, 1, F32
	case op <= OpF32ConvertI64U:
		return I64, 1, F32
	case op == OpF32DemoteF64:
		return F64, 1, F32
	case op <= OpF64ConvertI32U:
		return I32, 1, F64
	case op <= OpF64ConvertI64U:
		return I64, 1, F64
	case op == OpF64PromoteF32:
		return F32, 1, F64
	case op == OpI32ReinterpretF32:
		return F32, 1, I32
	case op == OpI64ReinterpretF64:
		return F64, 1, I64
	case op == OpF32ReinterpretI32:
		return I32, 1, F32
	case op == OpF64ReinterpretI64:
		return I64, 1, F64
	case op <= OpI32Extend16S:
		return I32, 1, I32
	}
	return I64, 1, I64
}

func (v *funcVal) miscOp(sub uint32) {
	switch sub {
	case MiscI32TruncSatF32S, MiscI32TruncSatF32U:
		v.popExpect(F32)
		v.push(I32)
	case MiscI32TruncSatF64S, MiscI32TruncSatF64U:
		v.popExpect(F64)
		v.push(I32)
	case MiscI64TruncSatF32S, MiscI64TruncSatF32U:
		v.popExpect(F32)
		v.push(I64)
	case MiscI64TruncSatF64S, MiscI64TruncSatF64U:
		v.popExpect(F64)
		v.push(I64)
	case MiscMemoryInit:
		v.dataIndex(v.u32())
		v.memIndex()
		v.popExpect(I32)
		v.popExpect(I32)
		v.popExpect(I32)
	case MiscDataDrop:
		v.dataIndex(v.u32())
	case MiscMemoryCopy:
		v.memIndex()
		v.memIndex()
		v.popExpect(I32)
		v.popExpect(I32)
		v.popExpect(I32)
	case MiscMemoryFill:
		v.memIndex()
		v.popExpect(I32)
		v.popExpect(I32)
		v.popExpect(I32)
	default:
		v.fail("misc instruction %d is outside the P1 feature set", sub)
	}
}
