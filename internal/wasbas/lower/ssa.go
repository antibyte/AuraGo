package lower

import (
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// tempVar is an SSA variable that is not a BASIC symbol (short-circuit results and similar).
type tempVar struct{ t types.Type }

type phiReq struct {
	key   any
	param *ir.Value
}

// fnState lowers one function. Variables are SSA-converted on the fly (Braun et al. 2013);
// block parameters play the role of phis.
type fnState struct {
	l    *lowerer
	proc *sema.Proc
	f    *ir.Func
	b    *ir.Block
	exit *ir.Block
	sid  int

	defs       map[*ir.Block]map[any]*ir.Value
	sealed     map[*ir.Block]bool
	incomplete map[*ir.Block][]phiReq
	replaced   map[*ir.Value]*ir.Value

	ins      *ir.Block
	insAt    int
	prologue int

	flow flowState

	// Closures (D5): the symbols whose current cell is the SSA variable cellKey{sym}, and Me
	// inside a lambda with its type.
	cells  map[*sema.Symbol]bool
	envMe  *ir.Value
	meType types.Type

	// Exceptions (E3): the state of catchable mode, nil outside it.
	exc *excFn

	// QB (P4b C3): the GOSUB return stack of this procedure, nil until first use.
	qb *qbFn

	// asLocal holds the module-level symbols that the outlined body of a Parallel For keeps as
	// plain SSA variables: loop variable, reductions, written arrays and inner For variables.
	asLocal map[*sema.Symbol]bool
}

func newFnState(l *lowerer, p *sema.Proc, f *ir.Func) *fnState {
	return &fnState{l: l, proc: p, f: f, sid: -1, defs: map[*ir.Block]map[any]*ir.Value{}, sealed: map[*ir.Block]bool{}, incomplete: map[*ir.Block][]phiReq{}}
}

// cur returns the current block. After a terminator it starts a fresh, sealed block
// without predecessors for the dead code that follows; RemoveUnreachable drops it.
func (fs *fnState) cur() *ir.Block {
	if fs.b == nil {
		fs.b = fs.f.NewBlock()
		fs.sealed[fs.b] = true
	}
	return fs.b
}

// jump ends the current block with a jump to `to` (no-op in dead code).
func (fs *fnState) jump(to *ir.Block) {
	if fs.b != nil {
		fs.b.SetJump(to)
		fs.b = nil
	}
}

// v appends a value to the current block, or inserts it into the entry prologue inside atEntry.
func (fs *fnState) v(op ir.Op, t ir.Type, args ...*ir.Value) *ir.Value {
	if fs.ins != nil {
		v := fs.ins.InsertValue(fs.insAt, op, t, args...)
		fs.insAt++
		return v
	}
	return fs.cur().NewValue(op, t, args...)
}

// atEntry runs build with emission redirected to the entry prologue; the values dominate everything.
func (fs *fnState) atEntry(build func() *ir.Value) *ir.Value {
	saved, savedAt := fs.ins, fs.insAt
	fs.ins, fs.insAt = fs.f.Entry(), fs.prologue
	v := build()
	fs.prologue = fs.insAt
	fs.ins, fs.insAt = saved, savedAt
	return v
}

func (fs *fnState) varType(key any) types.Type {
	switch k := key.(type) {
	case *sema.Symbol:
		return k.Type
	case *tempVar:
		return k.t
	}
	panic(internalf("unknown SSA variable %T", key))
}

func (fs *fnState) writeVar(key any, v *ir.Value) { fs.writeIn(fs.cur(), key, v) }

func (fs *fnState) readVar(key any) *ir.Value { return fs.readIn(fs.cur(), key) }

func (fs *fnState) writeIn(b *ir.Block, key any, v *ir.Value) {
	m := fs.defs[b]
	if m == nil {
		m = map[any]*ir.Value{}
		fs.defs[b] = m
	}
	m[key] = v
}

func (fs *fnState) resolve(v *ir.Value) *ir.Value {
	if fs.replaced == nil {
		return v
	}
	r, ok := fs.replaced[v]
	if !ok {
		return v
	}
	root := r
	for {
		next, ok := fs.replaced[root]
		if !ok {
			break
		}
		root = next
	}
	fs.replaced[v] = root
	return root
}

func (fs *fnState) flushReplaced() {
	if len(fs.replaced) == 0 {
		return
	}
	for _, b := range fs.f.Blocks {
		for _, v := range b.Values {
			for i, a := range v.Args {
				v.Args[i] = fs.resolve(a)
			}
		}
		if b.Term.Cond != nil {
			b.Term.Cond = fs.resolve(b.Term.Cond)
		}
		for i, a := range b.Term.Args {
			b.Term.Args[i] = fs.resolve(a)
		}
		for _, e := range b.Term.Succs {
			for i, a := range e.Args {
				e.Args[i] = fs.resolve(a)
			}
		}
	}
	fs.replaced = nil
}

func (fs *fnState) readIn(b *ir.Block, key any) *ir.Value {
	if v, ok := fs.defs[b][key]; ok {
		return fs.resolve(v)
	}
	var v *ir.Value
	preds := uniqueBlocks(b.Preds)
	switch {
	case !fs.sealed[b]:
		v = b.AddParam(fs.keyIR(key))
		fs.incomplete[b] = append(fs.incomplete[b], phiReq{key, v})
	case len(preds) == 0:
		v = fs.keyZero(key)
	case len(preds) == 1:
		v = fs.readIn(preds[0], key)
	default:
		v = b.AddParam(fs.keyIR(key))
		fs.writeIn(b, key, v)
		v = fs.fillPhi(b, key, v)
	}
	fs.writeIn(b, key, v)
	return v
}

// seal marks b as having all its predecessors and completes its pending params.
func (fs *fnState) seal(b *ir.Block) {
	if fs.sealed[b] {
		return
	}
	fs.sealed[b] = true
	for _, r := range fs.incomplete[b] {
		fs.fillPhi(b, r.key, r.param)
	}
	delete(fs.incomplete, b)
}

// fillPhi appends the argument for param to every edge into b, then drops param if it is trivial.
func (fs *fnState) fillPhi(b *ir.Block, key any, param *ir.Value) *ir.Value {
	for _, p := range uniqueBlocks(b.Preds) {
		for i := range p.Term.Succs {
			if p.Term.Succs[i].To == b {
				arg := fs.readIn(p, key)
				p.Term.Succs[i].Args = append(p.Term.Succs[i].Args, arg)
			}
		}
	}
	return fs.dropTrivial(b, key, param)
}

func (fs *fnState) dropTrivial(b *ir.Block, key any, param *ir.Value) *ir.Value {
	idx := -1
	for i, p := range b.Params {
		if p == param {
			idx = i
		}
	}
	if idx < 0 {
		return param
	}
	var edges []*ir.Edge
	for _, p := range uniqueBlocks(b.Preds) {
		for i := range p.Term.Succs {
			if p.Term.Succs[i].To == b {
				edges = append(edges, &p.Term.Succs[i])
			}
		}
	}
	var same *ir.Value
	for _, e := range edges {
		a := fs.resolve(e.Args[idx])
		if a == param || a == same {
			continue
		}
		if same != nil {
			return param
		}
		same = a
	}
	if same == nil {
		same = fs.keyZero(key)
	}
	b.Params = append(b.Params[:idx], b.Params[idx+1:]...)
	for k := idx; k < len(b.Params); k++ {
		b.Params[k].AuxInt = int64(k)
	}
	for _, e := range edges {
		e.Args = append(e.Args[:idx], e.Args[idx+1:]...)
	}
	if fs.replaced == nil {
		fs.replaced = map[*ir.Value]*ir.Value{}
	}
	fs.replaced[param] = same
	return same
}

func uniqueBlocks(bs []*ir.Block) []*ir.Block {
	if len(bs) <= 1 {
		return bs
	}
	if len(bs) == 2 {
		if bs[0] == bs[1] {
			return bs[:1]
		}
		return bs
	}
	if len(bs) <= 8 {
		out := make([]*ir.Block, 0, len(bs))
		for _, b := range bs {
			dup := false
			for _, q := range out {
				if q == b {
					dup = true
					break
				}
			}
			if !dup {
				out = append(out, b)
			}
		}
		return out
	}
	out := make([]*ir.Block, 0, len(bs))
	seen := make(map[*ir.Block]bool, len(bs))
	for _, b := range bs {
		if !seen[b] {
			seen[b] = true
			out = append(out, b)
		}
	}
	return out
}

func (fs *fnState) i32(n int64) *ir.Value {
	v := fs.v(ir.OpConstI32, ir.I32)
	v.AuxInt = int64(int32(n))
	return v
}

func (fs *fnState) i64(n int64) *ir.Value {
	v := fs.v(ir.OpConstI64, ir.I64)
	v.AuxInt = n
	return v
}

func (fs *fnState) f32(x float64) *ir.Value {
	v := fs.v(ir.OpConstF32, ir.F32)
	v.AuxF = float64(float32(x))
	return v
}

func (fs *fnState) f64(x float64) *ir.Value {
	v := fs.v(ir.OpConstF64, ir.F64)
	v.AuxF = x
	return v
}

func (fs *fnState) strConst(s string) *ir.Value {
	v := fs.v(ir.OpConstStr, ir.Ref(fs.l.str))
	v.AuxInt = int64(fs.l.m.AddString(host.UTF16(s)))
	return v
}

// zeroIR returns the numeric zero of an IR type.
func (fs *fnState) zeroIR(t ir.Type) *ir.Value {
	switch t.Kind {
	case ir.KI64:
		return fs.i64(0)
	case ir.KF32:
		return fs.f32(0)
	case ir.KF64:
		return fs.f64(0)
	}
	return fs.i32(0)
}

// zero returns the default value of a BASIC type: 0, "", an unallocated array or a fresh TYPE value.
func (fs *fnState) zero(t types.Type) *ir.Value {
	switch t.Kind() {
	case types.Array:
		return fs.emptyArray(t.(*types.ArrayType))
	case types.Struct:
		return fs.newStruct(t.(*types.StructType))
	case types.Scalar:
		return fs.strConst(types.ScalarDefault(t))
	case types.String:
		return fs.strConst("")
	case types.FixedString:
		return fs.strConst(spaces(t.(*types.FixedStringType).N))
	case types.Class, types.Interface, types.Nothing, types.Proc:
		return fs.null(t)
	}
	return fs.zeroIR(fs.l.irType(t))
}

func (fs *fnState) zeroAtEntry(t types.Type) *ir.Value {
	return fs.atEntry(func() *ir.Value { return fs.zero(t) })
}

// constVal materializes a constant in its own type.
func (fs *fnState) constVal(c types.ConstValue) *ir.Value {
	switch c.Type.Kind() {
	case types.Integer, types.Boolean, types.Enum, types.Byte, types.SByte, types.Short, types.UShort:
		return fs.i32(c.I)
	case types.Long:
		return fs.i64(c.I)
	case types.Single:
		return fs.f32(c.F)
	case types.Double:
		return fs.f64(c.F)
	case types.String, types.Scalar:
		return fs.strConst(c.S)
	}
	panic(internalf("constant of type %s", c.Type))
}

// stmtVal is the statement id that errors report. Inside a CallerLines module it is $pre_ustmt, the
// statement of the user's call (particles Part 0 contract A); elsewhere the current statement.
func (fs *fnState) stmtVal() *ir.Value {
	if fs.inCallerLines() {
		return fs.gget(fs.l.cl.ustmt)
	}
	return fs.i32(int64(fs.sid))
}

func (fs *fnState) mark(id int) {
	fs.sid = id
	fs.v(ir.OpStmtMark, ir.Void).AuxInt = int64(id)
}

// rt calls the rtlib function name. In catchable mode a function that can raise
// a catchable error is followed by the $wb_exc test, because the unwind pass
// makes it return with the error in $wb_exc (Part 0 P4a section 9.1.4).
func (fs *fnState) rt(name string, args ...*ir.Value) *ir.Value {
	f := rtlib.Require(fs.l.m, name)
	t := ir.Void
	if len(f.Results) == 1 {
		t = f.Results[0]
	}
	v := fs.v(ir.OpCall, t, args...)
	v.Func = f
	if fs.exc != nil && rtThrows(f, map[*ir.Func]bool{}) {
		fs.afterCall()
	}
	return v
}

// host calls the import "wb.<name>" with its logical result type.
func (fs *fnState) host(name string, args ...*ir.Value) *ir.Value {
	h := host.Use(fs.l.m, name)
	t := ir.Void
	if len(h.Results) == 1 {
		t = h.Results[0]
	}
	v := fs.v(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = h.FullName()
	if fs.exc != nil && host.Registry[h.Registry].Stmt {
		fs.takeErr()
	}
	fs.pumpAfter(name)
	return v
}

// check emits check.overflow of the given kind (operands, then the stmt id).
func (fs *fnState) check(kind ir.ArithKind, args ...*ir.Value) {
	fs.checkOp(ir.OpCheckOverflow, int64(kind), args...)
}

// raise ends the current block with raise num + unreachable. In catchable
// mode it takes the raise path of raiseTo instead (Part 0 P4a §9.1.3); that
// covers raiseIfNonZero, raiseWhen (casts.go) and __Raise (intrinsics.go).
func (fs *fnState) raise(num *ir.Value) {
	if fs.exc != nil {
		fs.raiseTo(num)
		return
	}
	st := fs.stmtVal()
	b := fs.cur()
	b.NewValue(ir.OpRaise, ir.Void, num, st)
	b.SetUnreachable()
	fs.b = nil
}

// raiseIfNonZero raises rc when it is not 0 (ErrCode imports).
func (fs *fnState) raiseIfNonZero(rc *ir.Value) {
	bad, ok := fs.f.NewBlock(), fs.f.NewBlock()
	fs.cur().SetIf(rc, ir.Edge{To: bad}, ir.Edge{To: ok})
	fs.seal(bad)
	fs.seal(ok)
	fs.b = bad
	fs.raise(rc)
	fs.b = ok
}
