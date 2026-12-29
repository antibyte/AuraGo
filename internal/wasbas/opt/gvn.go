package opt

import (
	"math"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// gvnMaxBlocks is the largest function whose loads merge across blocks (P5 Part 0 §5.3).
const gvnMaxBlocks = 1000

// gvnKey identifies a value up to value numbering: op, result type, Heap, Global, Func, AuxInt,
// AuxF bits and up to three numbered operands.
type gvnKey struct {
	op     ir.Op
	kind   ir.Kind
	theap  *ir.HeapType
	heap   *ir.HeapType
	global *ir.Global
	fn     *ir.Func
	aux    int64
	auxF   uint64
	n      int
	a      [3]*ir.Value
}

// gvnFold turns v into the constant k after the dominator walk completes.
type gvnFold struct {
	v *ir.Value
	k int64
}

// gvnLoad is a known memory value: what a load with its key gives, and the class it reads.
type gvnLoad struct {
	val   *ir.Value
	class analysis.Class
}

// gvnWriter names a writer by what it may write, so that each kind of writer is tested once.
type gvnWriter struct {
	op     ir.Op
	fn     *ir.Func
	global *ir.Global
	heap   *ir.HeapType
	field  int64
	ref    *ir.Value
	idx    *ir.Value
}

func isFreshAlloc(v *ir.Value) bool {
	return v != nil && (v.Op == ir.OpDataNew || v.Op == ir.OpStructNew || v.Op == ir.OpConstStr)
}

type gvnFieldWrite struct {
	anyOther bool
	fresh    map[*ir.Value]bool
}

type gvnBetween struct {
	w    *ir.Value
	wild bool
}

// gvnState is one run of gvn over a function.
type gvnState struct {
	e           *analysis.Effects
	ab          *analysis.ArrayBoundsInfo
	catchable   bool
	trig        bool
	f           *ir.Func
	dom         *ir.DomTree
	uses        *analysis.UseTable
	preds       map[*ir.Block][]*ir.Block
	cross       bool
	consts      map[gvnKey]*ir.Value
	pure        map[gvnKey]*ir.Value
	undo        []gvnKey
	writers     map[*ir.Block][]*ir.Value
	fieldWrites map[analysis.FieldKey]gvnFieldWrite
	dead        map[*ir.Value]bool
	folds       []gvnFold
	changed     bool
}

// gvn is global value numbering over the dominator tree (P5 Part 0 §5.3, change requests C3-1
// and C3-2). A scoped table makes a value visible in the subtree of its definition.
//
// Pure values merge when op, type, Heap, Global, AuxInt, AuxF bits and the numbered operands
// match; Add, Mul, And, Or, Xor, Eq and Ne sort their operands. Constants are numbered by
// content but never replaced. Release can also merge pure trig imports by import index.
// Allocations, other calls, StmtMark, Raise and params never merge. A
// check is dropped when a check with the same op, AuxInt and operands (the trailing stmt
// operand aside) dominates it: that check stopped the program or passed on the same operands.
//
// A load is replaced by a known value: an earlier identical load, the value of a GlobalSet or
// StructSet (forwarding), or an operand of a StructNew (allocation forwarding). A known value
// stays known only while no value on any path may write the class the load reads
// (analysis.Effects: calls by summary, host calls write everything but main-only globals).
// Between a block and its immediate dominator, every block on a path that does not pass the
// dominator again counts, so a loop header sees the writers of its whole loop, back edges
// included. Functions with more than gvnMaxBlocks blocks merge loads only inside a block. A
// field load of a StructNew whose field neither the function nor any callee writes always gives
// the StructNew operand (the function-wide allocation rule).
func gvn(pc *passCtx, f *ir.Func) bool {
	s := &gvnState{
		e:         pc.effects(),
		ab:        pc.arrayBounds(),
		catchable: sbCatchable(pc.m),
		trig:      pc.o.Specialize,
		f:         f,
		dom:       f.Dominators(),
		uses:      analysis.NewUseTable(f),
		preds:     map[*ir.Block][]*ir.Block{},
		cross:     len(f.Blocks) <= gvnMaxBlocks,
		consts:    map[gvnKey]*ir.Value{},
		pure:      map[gvnKey]*ir.Value{},
		writers:     map[*ir.Block][]*ir.Value{},
		fieldWrites: map[analysis.FieldKey]gvnFieldWrite{},
		dead:        map[*ir.Value]bool{},
	}
	if s.cross {
		for _, b := range s.dom.ReversePostorder() {
			for _, e := range b.Term.Succs {
				s.preds[e.To] = append(s.preds[e.To], b)
			}
		}
	}
	s.walk(f.Entry(), nil)
	if !s.changed {
		return false
	}
	for _, fd := range s.folds {
		if s.dead[fd.v] {
			continue
		}
		fd.v.Func, fd.v.Heap, fd.v.Global, fd.v.Sym = nil, nil, nil, ""
		setInt(fd.v, fd.k)
	}
	for _, b := range f.Blocks {
		filterValues(b, func(v *ir.Value) bool { return !s.dead[v] })
	}
	return true
}

// walk numbers the values of b and of the blocks b dominates. avail holds the loads known at the
// start of b; b's values extend and kill it, and every child starts from its own copy (enter).
func (s *gvnState) walk(b *ir.Block, avail map[gvnKey]gvnLoad) {
	mark := len(s.undo)
	if avail == nil && len(b.Values) > 0 {
		avail = map[gvnKey]gvnLoad{}
	}
	for _, v := range b.Values {
		s.value(v, avail)
	}
	kids := s.dom.Children(b)
	for i, c := range kids {
		if i == len(kids)-1 {
			s.walk(c, s.enterInPlace(b, c, avail))
			avail = nil
		} else {
			s.walk(c, s.enter(b, c, avail))
		}
	}
	for _, k := range s.undo[mark:] {
		delete(s.pure, k)
	}
	s.undo = s.undo[:mark]
}

// value numbers one value of the current block.
func (s *gvnState) value(v *ir.Value, avail map[gvnKey]gvnLoad) {
	switch {
	case isConst(v) || v.Op == ir.OpConstNull:
		s.num(v)
	case v.Op == ir.OpGlobalGet || v.Op == ir.OpStructGet || v.Op == ir.OpDataGet || v.Op == ir.OpDataLen:
		s.load(v, avail)
	case v.Op == ir.OpCopy:
		// copyprop removes copies.
	case gvnIsCheck(v):
		s.check(v)
	case !s.catchable && gvnIsPureDimCall(v):
		s.dimCall(v)
	case analysis.Pure(v) || s.trig && pureTrig(v):
		s.number(v)
	default:
		s.effect(v, avail)
	}
}

// keyOf is the key of v over its first n operands, or false when n is above three.
func (s *gvnState) keyOf(v *ir.Value, n int) (gvnKey, bool) {
	k := gvnKey{op: v.Op, kind: v.Type.Kind, theap: v.Type.Heap, heap: v.Heap, global: v.Global, aux: v.AuxInt, auxF: math.Float64bits(v.AuxF), n: n}
	if n > len(k.a) {
		return k, false
	}
	for i := 0; i < n; i++ {
		k.a[i] = s.num(v.Args[i])
	}
	if n == 2 && gvnCommutes(v.Op) && k.a[1].ID < k.a[0].ID {
		k.a[0], k.a[1] = k.a[1], k.a[0]
	}
	return k, true
}

// num is the value number of operand a: the first constant seen with a's content, else a.
// Merged values need no entry, because their uses already point at the leader.
func (s *gvnState) num(a *ir.Value) *ir.Value {
	if !isConst(a) && a.Op != ir.OpConstNull {
		return a
	}
	k := gvnConstKey(a)
	if c := s.consts[k]; c != nil {
		return c
	}
	s.consts[k] = a
	return a
}

// number merges pure v into an identical value that dominates it, or makes v that value.
func (s *gvnState) number(v *ir.Value) {
	k, ok := s.keyOf(v, len(v.Args))
	if !ok {
		return
	}
	if u := s.pure[k]; u != nil {
		if u.Type.Equal(v.Type) {
			s.replace(v, u)
		}
		return
	}
	s.pure[k] = v
	s.undo = append(s.undo, k)
}

// check drops check v when a check with the same op, AuxInt and operands, the trailing stmt
// operand aside, dominates it; otherwise v becomes visible to the checks it dominates.
func (s *gvnState) check(v *ir.Value) {
	k, ok := s.keyOf(v, len(v.Args)-1)
	if !ok {
		return
	}
	if s.pure[k] != nil {
		s.dead[v] = true
		s.changed = true
		return
	}
	s.pure[k] = v
	s.undo = append(s.undo, k)
}

// dimCall CSEs $rt_arr_dim(lb, ub, stmt) and $rt_arr_mul(c, n, stmt) in non-catchable modules:
// a dominating call either halted the program or returned the exact same value for the same (lb, ub).
func (s *gvnState) dimCall(v *ir.Value) {
	k := gvnKey{
		op:   ir.OpCall,
		fn:   v.Func,
		kind: v.Type.Kind,
		n:    2,
		a:    [3]*ir.Value{s.num(v.Args[0]), s.num(v.Args[1])},
	}
	if u := s.pure[k]; u != nil {
		if u.Type.Equal(v.Type) {
			s.replace(v, u)
		}
		return
	}
	s.pure[k] = v
	s.undo = append(s.undo, k)
}

func gvnIsPureDimCall(v *ir.Value) bool {
	return v.Op == ir.OpCall && v.Func != nil && v.Func.Kind == ir.FuncRtlib &&
		(v.Func.Name == "$rt_arr_dim" || v.Func.Name == "$rt_arr_mul") && len(v.Args) == 3
}

// replace moves every use of v to u and drops v.
func (s *gvnState) replace(v, u *ir.Value) {
	s.uses.Replace(v, u)
	s.dead[v] = true
	s.changed = true
}

// load replaces load v by the known value of its key, or by a StructNew operand under the
// function-wide rule; otherwise v becomes the known value of its key.
func (s *gvnState) load(v *ir.Value, avail map[gvnKey]gvnLoad) {
	k := s.loadKey(v)
	if l, ok := avail[k]; ok && l.val.Type.Equal(v.Type) {
		s.replace(v, l.val)
		return
	}
	if x := s.fromNew(v); x != nil {
		s.replace(v, x)
		return
	}
	if kConst, ok := s.fromArrayBound(v); ok {
		s.folds = append(s.folds, gvnFold{v: v, k: kConst})
		s.changed = true
		avail[k] = gvnLoad{val: v, class: analysis.Class{Kind: analysis.ClassNone}}
		return
	}
	class := s.e.Read(v)
	if v.Op == ir.OpDataLen {
		class = analysis.Class{Kind: analysis.ClassNone}
	}
	avail[k] = gvnLoad{val: v, class: class}
}

func (s *gvnState) fromArrayBound(v *ir.Value) (int64, bool) {
	if s.ab == nil || v.Type.Kind != ir.KI32 {
		return 0, false
	}
	if v.Op == ir.OpStructGet && v.Heap != nil && v.Heap.Kind == ir.HArray && v.AuxInt >= 1 && len(v.Args) == 1 {
		if b := s.ab.BoundOf(v.Args[0]); b != nil && int(v.AuxInt)-1 < len(b.Fields) {
			return int64(b.Fields[v.AuxInt-1]), true
		}
	}
	if v.Op == ir.OpDataLen && len(v.Args) == 1 {
		if n := s.ab.DataLenOf(v.Args[0]); n >= 0 {
			return int64(n), true
		}
	}
	return 0, false
}

// loadKey is the key of load v. A field load keys on the canonical field (CanonField), so loads
// of one field through a base class and through a derived class match.
func (s *gvnState) loadKey(v *ir.Value) gvnKey {
	switch v.Op {
	case ir.OpGlobalGet:
		return gvnKey{op: ir.OpGlobalGet, global: v.Global}
	case ir.OpStructGet:
		return s.fieldKey(v.Heap, int(v.AuxInt), v.Args[0])
	case ir.OpDataGet:
		return s.dataKey(v.Heap, v.Args[0], v.Args[1])
	case ir.OpDataLen:
		return s.dataLenKey(v.Heap, v.Args[0])
	}
	k, _ := s.keyOf(v, len(v.Args))
	return k
}

// dataKey is the key of a load of element idx of data ref data through heap type h.
func (s *gvnState) dataKey(h *ir.HeapType, data, idx *ir.Value) gvnKey {
	return gvnKey{op: ir.OpDataGet, heap: h, n: 2, a: [3]*ir.Value{s.num(data), s.num(idx)}}
}

// dataLenKey is the key of the immutable length of data/string ref data.
func (s *gvnState) dataLenKey(h *ir.HeapType, data *ir.Value) gvnKey {
	return gvnKey{op: ir.OpDataLen, heap: h, n: 1, a: [3]*ir.Value{s.num(data)}}
}

// fieldKey is the key of a load of field k of ref r through heap type h.
func (s *gvnState) fieldKey(h *ir.HeapType, k int, r *ir.Value) gvnKey {
	return gvnKey{op: ir.OpStructGet, heap: analysis.CanonField(h, k), aux: int64(k), n: 1, a: [3]*ir.Value{s.num(r)}}
}

// fromNew is the function-wide allocation rule of §5.3: a load of field k of a StructNew value
// gives operand k when neither f nor any callee may write that field.
func (s *gvnState) fromNew(v *ir.Value) *ir.Value {
	if v.Op != ir.OpStructGet {
		return nil
	}
	r, k := v.Args[0], int(v.AuxInt)
	if r.Op != ir.OpStructNew || k >= len(r.Args) || !r.Args[k].Type.Equal(v.Type) {
		return nil
	}
	c := gvnField(v.Heap, k)
	fk := analysis.FieldKey{Heap: c.Heap, Field: k}
	fw, known := s.fieldWrites[fk]
	if !known {
		for _, b := range s.f.Blocks {
			for _, x := range b.Values {
				if !s.e.Writes(x, c) {
					continue
				}
				if x.Op == ir.OpStructSet && len(x.Args) > 0 && isFreshAlloc(x.Args[0]) {
					if fw.fresh == nil {
						fw.fresh = map[*ir.Value]bool{}
					}
					fw.fresh[x.Args[0]] = true
					continue
				}
				fw.anyOther = true
				fw.fresh = nil
				break
			}
			if fw.anyOther {
				break
			}
		}
		s.fieldWrites[fk] = fw
	}
	if fw.anyOther || fw.fresh[r] {
		return nil
	}
	return r.Args[k]
}

// kills reports whether writer w may overwrite the known load l with key k.
// Distinct fresh allocations (data.new/struct.new/const.str) and distinct constant indices on
// the same data ref never alias.
func (s *gvnState) kills(w *ir.Value, k gvnKey, l gvnLoad) bool {
	if !s.e.Writes(w, l.class) {
		return false
	}
	switch k.op {
	case ir.OpDataGet:
		lData, lIdx := k.a[0], k.a[1]
		switch w.Op {
		case ir.OpDataSet:
			wData, wIdx := s.num(w.Args[0]), s.num(w.Args[1])
			if wData != lData && isFreshAlloc(wData) && isFreshAlloc(lData) {
				return false
			}
			if wData == lData && wIdx.Op == ir.OpConstI32 && lIdx.Op == ir.OpConstI32 && wIdx.AuxInt != lIdx.AuxInt {
				return false
			}
		case ir.OpDataFill, ir.OpDataCopy:
			wData := s.num(w.Args[0])
			if wData != lData && isFreshAlloc(wData) && isFreshAlloc(lData) {
				return false
			}
		}
	case ir.OpStructGet:
		lObj := k.a[0]
		if w.Op == ir.OpStructSet && len(w.Args) > 0 {
			wObj := s.num(w.Args[0])
			if wObj != lObj && isFreshAlloc(wObj) && isFreshAlloc(lObj) {
				return false
			}
		}
	}
	return true
}

// effect handles every other value. A StructNew makes its operands the known values of its
// fields. A writer kills the known values it may overwrite; a GlobalSet or StructSet then makes
// its value known (forwarding). Deleting from avail while ranging over it only drops entries,
// so the result does not depend on map order.
func (s *gvnState) effect(v *ir.Value, avail map[gvnKey]gvnLoad) {
	if v.Op == ir.OpStructNew {
		for k, x := range v.Args {
			avail[s.fieldKey(v.Heap, k, v)] = gvnLoad{val: x, class: gvnField(v.Heap, k)}
		}
		return
	}
	if v.Op == ir.OpDataNew {
		avail[s.dataLenKey(v.Heap, v)] = gvnLoad{val: v.Args[0], class: analysis.Class{Kind: analysis.ClassNone}}
		return
	}
	if !s.e.Writes(v, analysis.Class{Kind: analysis.ClassAny}) {
		return
	}
	for k, l := range avail {
		if s.kills(v, k, l) {
			delete(avail, k)
		}
	}
	switch v.Op {
	case ir.OpGlobalSet:
		avail[gvnKey{op: ir.OpGlobalGet, global: v.Global}] = gvnLoad{val: v.Args[0], class: analysis.Class{Kind: analysis.ClassGlobal, Global: v.Global}}
	case ir.OpStructSet:
		k := int(v.AuxInt)
		avail[s.fieldKey(v.Heap, k, v.Args[0])] = gvnLoad{val: v.Args[1], class: gvnField(v.Heap, k)}
	case ir.OpDataSet:
		// Packed arrays and strings truncate i32 on write, so only forward unpacked HData stores.
		if v.Heap != nil && v.Heap.Kind == ir.HData && v.Heap.Pack == ir.NarrowI32 {
			avail[s.dataKey(v.Heap, v.Args[0], v.Args[1])] = gvnLoad{
				val:   v.Args[2],
				class: analysis.Class{Kind: analysis.ClassData, Heap: v.Heap},
			}
		}
	}
}

// enter returns the loads known at the start of child c: those known at the end of its
// immediate dominator that no writer between the two blocks may overwrite.
func (s *gvnState) enter(parent, c *ir.Block, out map[gvnKey]gvnLoad) map[gvnKey]gvnLoad {
	if !s.cross || len(out) == 0 {
		return nil
	}
	var ws []gvnBetween
	if ps := s.preds[c]; !(len(ps) == 1 && ps[0] == parent) {
		ws = s.between(c)
	}
	in := make(map[gvnKey]gvnLoad, len(out))
	for k, l := range out {
		killed := false
		for _, bw := range ws {
			if (bw.wild && s.e.Writes(bw.w, l.class)) || (!bw.wild && s.kills(bw.w, k, l)) {
				killed = true
				break
			}
		}
		if !killed {
			in[k] = l
		}
	}
	return in
}

// enterInPlace filters out in place for the last dominator-tree child of parent,
// avoiding a map copy.
func (s *gvnState) enterInPlace(parent, c *ir.Block, out map[gvnKey]gvnLoad) map[gvnKey]gvnLoad {
	if !s.cross || len(out) == 0 {
		return nil
	}
	ps := s.preds[c]
	if len(ps) == 1 && ps[0] == parent {
		return out
	}
	ws := s.between(c)
	if len(ws) == 0 {
		return out
	}
	for k, l := range out {
		for _, bw := range ws {
			if (bw.wild && s.e.Writes(bw.w, l.class)) || (!bw.wild && s.kills(bw.w, k, l)) {
				delete(out, k)
				break
			}
		}
	}
	return out
}

// between lists the writers, one per gvnWriter, of the blocks on a path from the end of
// idom(c) to the start of c that does not pass idom(c) again. Distinct (ref, idx) keys per
// (op, heap) base are capped at 8, falling back to a wildcard writer for that base.
func (s *gvnState) between(c *ir.Block) []gvnBetween {
	const maxPerBase = 8
	stop := s.dom.Idom(c)
	seen := map[*ir.Block]bool{}
	var work []*ir.Block
	push := func(ps []*ir.Block) {
		for _, p := range ps {
			if p != stop && !seen[p] {
				seen[p] = true
				work = append(work, p)
			}
		}
	}
	push(s.preds[c])
	var out []gvnBetween
	have := map[gvnWriter]bool{}
	baseCount := map[gvnWriter]int{}
	wildBase := map[gvnWriter]bool{}
	for len(work) > 0 {
		b := work[len(work)-1]
		work = work[:len(work)-1]
		for _, w := range s.blockWriters(b) {
			k := s.writerOf(w)
			if have[k] {
				continue
			}
			if k.ref != nil || k.idx != nil {
				base := gvnWriter{op: k.op, fn: k.fn, global: k.global, heap: k.heap, field: k.field}
				if wildBase[base] {
					continue
				}
				if baseCount[base] >= maxPerBase {
					wildBase[base] = true
					out = append(out, gvnBetween{w: w, wild: true})
					continue
				}
				baseCount[base]++
			}
			have[k] = true
			out = append(out, gvnBetween{w: w})
		}
		push(s.preds[b])
	}
	return out
}

// blockWriters lists the values of b that may write memory.
func (s *gvnState) blockWriters(b *ir.Block) []*ir.Value {
	if ws, ok := s.writers[b]; ok {
		return ws
	}
	var ws []*ir.Value
	for _, v := range b.Values {
		if s.e.Writes(v, analysis.Class{Kind: analysis.ClassAny}) && !(s.trig && pureTrig(v)) {
			ws = append(ws, v)
		}
	}
	s.writers[b] = ws
	return ws
}

// gvnConstKey is the content of constant c: op, type, AuxInt and AuxF bits.
func gvnConstKey(c *ir.Value) gvnKey {
	return gvnKey{op: c.Op, kind: c.Type.Kind, theap: c.Type.Heap, aux: c.AuxInt, auxF: math.Float64bits(c.AuxF)}
}

// gvnField is the class of field k of heap type h.
func gvnField(h *ir.HeapType, k int) analysis.Class {
	return analysis.Class{Kind: analysis.ClassField, Heap: analysis.CanonField(h, k), Field: k}
}

// gvnIsCheck reports a check op, the ops with a trailing stmt operand.
func gvnIsCheck(v *ir.Value) bool {
	_, ok := ir.TestOf(v.Op)
	return ok
}

// gvnCommutes reports the ops whose two operands gvn sorts.
func gvnCommutes(op ir.Op) bool {
	switch op {
	case ir.OpAdd, ir.OpMul, ir.OpAnd, ir.OpOr, ir.OpXor, ir.OpEq, ir.OpNe:
		return true
	}
	return false
}

// writerOf names writer v by what Effects.Writes and kills look at for its op.
func (s *gvnState) writerOf(v *ir.Value) gvnWriter {
	w := gvnWriter{op: v.Op}
	switch v.Op {
	case ir.OpCall:
		w.fn = v.Func
	case ir.OpGlobalSet:
		w.global = v.Global
	case ir.OpStructSet:
		w.heap, w.field = analysis.CanonField(v.Heap, int(v.AuxInt)), v.AuxInt
		if len(v.Args) > 0 && isFreshAlloc(s.num(v.Args[0])) {
			w.ref = s.num(v.Args[0])
		}
	case ir.OpDataSet:
		w.heap = v.Heap
		if len(v.Args) >= 2 {
			r := s.num(v.Args[0])
			if isFreshAlloc(r) {
				w.ref = r
			}
			if idx := s.num(v.Args[1]); idx.Op == ir.OpConstI32 {
				w.idx = idx
			}
		}
	case ir.OpDataFill, ir.OpDataCopy:
		w.heap = v.Heap
		if len(v.Args) > 0 && isFreshAlloc(s.num(v.Args[0])) {
			w.ref = s.num(v.Args[0])
		}
	}
	return w
}
