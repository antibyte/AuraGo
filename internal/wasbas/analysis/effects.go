package analysis

import (
	"strings"

	"aurago/internal/wasbas/ir"
)

// ClassKind is the kind of a memory alias class.
type ClassKind uint8

const (
	ClassNone   ClassKind = iota
	ClassGlobal           // one module global: Global
	ClassField            // one field: Heap (canonical, see CanonField) and Field
	ClassData             // the elements of one data or string heap type: Heap
	ClassAny              // all memory
)

// Class is one memory alias class.
type Class struct {
	Kind   ClassKind
	Global *ir.Global
	Heap   *ir.HeapType
	Field  int
}

// FieldKey names a canonical field.
type FieldKey struct {
	Heap  *ir.HeapType
	Field int
}

// ClassSet is a set of classes; the zero value is empty.
type ClassSet struct {
	Any     bool
	Globals map[*ir.Global]bool
	Fields  map[FieldKey]bool
	Data    map[*ir.HeapType]bool
}

// Add puts c into s. A field is kept under its canonical heap type. Once s.Any is set, the
// single classes are dropped, because Any covers them.
func (s *ClassSet) Add(c Class) {
	if s.Any {
		return
	}
	switch c.Kind {
	case ClassGlobal:
		if s.Globals == nil {
			s.Globals = map[*ir.Global]bool{}
		}
		s.Globals[c.Global] = true
	case ClassField:
		if s.Fields == nil {
			s.Fields = map[FieldKey]bool{}
		}
		s.Fields[FieldKey{Heap: CanonField(c.Heap, c.Field), Field: c.Field}] = true
	case ClassData:
		if s.Data == nil {
			s.Data = map[*ir.HeapType]bool{}
		}
		s.Data[c.Heap] = true
	case ClassAny:
		*s = ClassSet{Any: true}
	}
}

// AddAll puts every class of t into s.
func (s *ClassSet) AddAll(t *ClassSet) {
	if t.Any {
		*s = ClassSet{Any: true}
		return
	}
	for g := range t.Globals {
		s.Add(Class{Kind: ClassGlobal, Global: g})
	}
	for k := range t.Fields {
		s.Add(Class{Kind: ClassField, Heap: k.Heap, Field: k.Field})
	}
	for h := range t.Data {
		s.Add(Class{Kind: ClassData, Heap: h})
	}
}

// Has reports whether s may contain memory of class c (always true when s.Any).
// For ClassAny it reports whether s holds any class at all.
func (s *ClassSet) Has(c Class) bool {
	if s.Any {
		return true
	}
	switch c.Kind {
	case ClassGlobal:
		return s.Globals[c.Global]
	case ClassField:
		return s.Fields[FieldKey{Heap: CanonField(c.Heap, c.Field), Field: c.Field}]
	case ClassData:
		return s.Data[c.Heap]
	case ClassAny:
		return len(s.Globals)+len(s.Fields)+len(s.Data) > 0
	}
	return false
}

// Summary is what calling a function may do, callees included.
type Summary struct {
	Reads, Writes ClassSet
	Raises        bool // may stop with a runtime error (check, OpRaise, OpRefCast, host call, or a callee that may)
	Throws        bool // may write the exception global "$wb_exc"
	Suspends      bool // may reach a suspending host import
	Host          bool // may call a host import (keeps calls observable even when Wasm memory is untouched)
}

// merge adds what calling a function with summary t does to s. Throws is derived from Writes
// once the whole SCC is collected.
func (s *Summary) merge(t *Summary) {
	s.Reads.AddAll(&t.Reads)
	s.Writes.AddAll(&t.Writes)
	s.Raises = s.Raises || t.Raises
	s.Suspends = s.Suspends || t.Suspends
	s.Host = s.Host || t.Host
}

// Effects holds the summaries of one module, computed bottom-up over the SCCs of Calls(m).
type Effects struct {
	m       *ir.Module
	calls   *CallGraph
	sums    map[*ir.Func]*Summary
	outside map[*ir.Global]bool
	exc     *ir.Global
	top     *Summary
}

// Analyze computes the summary of every function of m; the functions of one SCC share one
// summary. A function that is not in m.Funcs (one that a pass adds later) gets the summary
// that may do everything.
func Analyze(m *ir.Module) *Effects {
	e := &Effects{m: m, calls: Calls(m), sums: map[*ir.Func]*Summary{}, outside: map[*ir.Global]bool{}}
	for _, g := range m.Globals {
		if g.Name == "$wb_exc" {
			e.exc = g
		}
	}
	e.top = &Summary{Reads: ClassSet{Any: true}, Writes: ClassSet{Any: true}, Raises: true, Throws: e.exc != nil, Suspends: true}
	for _, f := range m.Funcs {
		e.markOutside(f)
	}
	if _, listed := e.calls.posOf[m.QBFlush]; m.QBFlush != nil && !listed {
		e.markOutside(m.QBFlush)
	}
	if _, listed := e.calls.posOf[m.ParRoot()]; m.ParRoot() != nil && !listed {
		e.markOutside(m.ParRoot())
	}
	merged := map[*Summary]*Summary{}
	for _, comp := range e.calls.SCCs {
		s := &Summary{}
		for _, f := range comp {
			e.collect(s, f, merged)
		}
		s.Throws = e.exc != nil && s.Writes.Has(Class{Kind: ClassGlobal, Global: e.exc})
		for _, f := range comp {
			e.sums[f] = s
		}
	}
	return e
}

// markOutside records every global that f reads or writes, unless f is the entry function.
func (e *Effects) markOutside(f *ir.Func) {
	if f == e.m.Entry {
		return
	}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if (v.Op == ir.OpGlobalGet || v.Op == ir.OpGlobalSet) && v.Global != nil {
				e.outside[v.Global] = true
			}
		}
	}
}

// collect adds the direct effects of f and the summaries of its callees outside the SCC to s.
// merged remembers into which SCC summary a callee summary was merged last, so that every
// callee summary is merged once per SCC.
func (e *Effects) collect(s *Summary, f *ir.Func, merged map[*Summary]*Summary) {
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			switch v.Op {
			case ir.OpGlobalGet, ir.OpStructGet, ir.OpDataGet, ir.OpDataLen:
				s.Reads.Add(e.Read(v))
			case ir.OpGlobalSet:
				s.Writes.Add(Class{Kind: ClassGlobal, Global: v.Global})
			case ir.OpStructSet:
				s.Writes.Add(Class{Kind: ClassField, Heap: v.Heap, Field: int(v.AuxInt)})
			case ir.OpDataSet, ir.OpDataFill:
				s.Writes.Add(Class{Kind: ClassData, Heap: v.Heap})
			case ir.OpDataCopy:
				s.Reads.Add(Class{Kind: ClassData, Heap: v.Heap})
				s.Writes.Add(Class{Kind: ClassData, Heap: v.Heap})
			case ir.OpCall:
				cs := e.sums[v.Func]
				if cs == nil {
					if _, known := e.calls.posOf[v.Func]; known {
						continue // same SCC: its values are collected directly
					}
					cs = e.top
				}
				if merged[cs] != s {
					merged[cs] = s
					s.merge(cs)
				}
			case ir.OpCallHost:
				s.Host = true
				s.Raises = true
				h := e.host(v)
				if h == nil || h.Suspends {
					s.Suspends = true
				}
				// Non-suspending host calls without QBFlush never touch WasmGC heaps or module globals.
				if e.m.QBFlush != nil || h == nil || h.Suspends {
					s.Reads.Add(Class{Kind: ClassAny})
					s.Writes.Add(Class{Kind: ClassAny})
				}
			case ir.OpRaise, ir.OpRefCast:
				s.Raises = true
			case ir.OpModeCheck, ir.OpModeSet, ir.OpFuelDec, ir.OpSaveFrame, ir.OpLoadFrame:
				s.Reads.Add(Class{Kind: ClassAny})
				s.Writes.Add(Class{Kind: ClassAny})
			default:
				if _, check := ir.TestOf(v.Op); check {
					s.Raises = true
				}
			}
		}
	}
}

// host returns the import that host call v calls, or nil when the index is out of range.
func (e *Effects) host(v *ir.Value) *ir.HostImport {
	if v.AuxInt < 0 || int(v.AuxInt) >= len(e.m.Hosts) {
		return nil
	}
	return e.m.Hosts[v.AuxInt]
}

// Func returns the summary of f; a function the analysis has not seen may do everything.
func (e *Effects) Func(f *ir.Func) *Summary {
	if s := e.sums[f]; s != nil {
		return s
	}
	return e.top
}

// sameSet reports whether a and b hold the same classes.
func (a *ClassSet) sameSet(b *ClassSet) bool {
	if a.Any != b.Any || len(a.Globals) != len(b.Globals) || len(a.Fields) != len(b.Fields) || len(a.Data) != len(b.Data) {
		return false
	}
	for g, ok := range a.Globals {
		if b.Globals[g] != ok {
			return false
		}
	}
	for k, ok := range a.Fields {
		if b.Fields[k] != ok {
			return false
		}
	}
	for h, ok := range a.Data {
		if b.Data[h] != ok {
			return false
		}
	}
	return true
}

// Same reports whether e and o answer Func, Writes, Read and MainOnly identically: the same
// functions have summaries with equal content (Reads, Writes, Raises, Throws, Suspends), and the
// outside set and the exception global match. Summaries shared per SCC are compared by content.
func (e *Effects) Same(o *Effects) bool {
	if e == o {
		return true
	}
	if e == nil || o == nil || e.exc != o.exc || len(e.sums) != len(o.sums) || len(e.outside) != len(o.outside) {
		return false
	}
	for g := range e.outside {
		if !o.outside[g] {
			return false
		}
	}
	for f, s := range e.sums {
		t, ok := o.sums[f]
		if !ok {
			return false
		}
		if s == t {
			continue
		}
		if s.Raises != t.Raises || s.Throws != t.Throws || s.Suspends != t.Suspends || s.Host != t.Host ||
			!s.Reads.sameSet(&t.Reads) || !s.Writes.sameSet(&t.Writes) {
			return false
		}
	}
	return true
}

// Calls returns the call graph the summaries were built from.
func (e *Effects) Calls() *CallGraph { return e.calls }

// MainOnly reports whether no function other than m.Entry contains a GlobalGet or GlobalSet of g.
// Every function of the module counts: user, rtlib, generated, lambdas and m.QBFlush.
func (e *Effects) MainOnly(g *ir.Global) bool { return g != nil && !e.outside[g] }

// Read returns the class a load reads (GlobalGet, StructGet, DataGet, DataLen), else Class{}.
func (e *Effects) Read(v *ir.Value) Class {
	switch v.Op {
	case ir.OpGlobalGet:
		return Class{Kind: ClassGlobal, Global: v.Global}
	case ir.OpStructGet:
		return Class{Kind: ClassField, Heap: CanonField(v.Heap, int(v.AuxInt)), Field: int(v.AuxInt)}
	case ir.OpDataGet, ir.OpDataLen:
		return Class{Kind: ClassData, Heap: v.Heap}
	}
	return Class{}
}

// Writes reports whether v may write memory of class c. A call or host call never writes a
// global that only m.Entry touches. Apart from that, a host call writes everything, and a call
// writes what its callee summary writes. ClassAny asks whether v writes anything at all.
func (e *Effects) Writes(v *ir.Value, c Class) bool {
	if c.Kind == ClassNone {
		return false
	}
	switch v.Op {
	case ir.OpCall, ir.OpCallHost:
		if c.Kind == ClassAny {
			if v.Op == ir.OpCallHost {
				return true
			}
			cs := e.Func(v.Func)
			return cs.Host || cs.Writes.Has(c)
		}
		if c.Kind == ClassGlobal && e.MainOnly(c.Global) {
			return false
		}
		if v.Op == ir.OpCallHost {
			if e.m.QBFlush == nil {
				if h := e.host(v); h != nil && !h.Suspends {
					return false
				}
			}
			return true
		}
		return e.Func(v.Func).Writes.Has(c)
	case ir.OpGlobalSet:
		return c.Kind == ClassAny || (c.Kind == ClassGlobal && c.Global == v.Global)
	case ir.OpStructSet:
		f := int(v.AuxInt)
		return c.Kind == ClassAny || (c.Kind == ClassField && c.Field == f && CanonField(c.Heap, c.Field) == CanonField(v.Heap, f))
	case ir.OpDataSet, ir.OpDataFill, ir.OpDataCopy:
		return c.Kind == ClassAny || (c.Kind == ClassData && c.Heap == v.Heap)
	case ir.OpModeSet, ir.OpFuelDec, ir.OpSaveFrame:
		return true
	}
	return false
}

// Pure reports ops without memory access, allocation, raise or mark.
func Pure(v *ir.Value) bool {
	switch v.Op {
	case ir.OpConstI32, ir.OpConstI64, ir.OpConstF32, ir.OpConstF64, ir.OpConstNull, ir.OpCopy,
		ir.OpAdd, ir.OpSub, ir.OpMul, ir.OpNeg, ir.OpDivF, ir.OpDivS, ir.OpRemS,
		ir.OpAnd, ir.OpOr, ir.OpXor, ir.OpNot, ir.OpShl, ir.OpShrS, ir.OpShrU, ir.OpRotl,
		ir.OpAbsF, ir.OpFloor, ir.OpTrunc, ir.OpSqrt,
		ir.OpEq, ir.OpNe, ir.OpLt, ir.OpLe, ir.OpGt, ir.OpGe, ir.OpLtU, ir.OpLeU, ir.OpGtU, ir.OpGeU,
		ir.OpSelect, ir.OpExtendS, ir.OpExtendU, ir.OpWrap, ir.OpI2F, ir.OpF2F, ir.OpF2I, ir.OpBits,
		ir.OpExtract, ir.OpRefEq:
		return true
	}
	_, test := ir.CheckOf(v.Op)
	return test
}

// Speculable reports pure ops that never trap, so they may run on a path that did not run them.
// An integer DivS or RemS qualifies only with a constant divisor other than 0 (codegen handles
// the divisor -1 without a trap).
func Speculable(v *ir.Value) bool {
	if !Pure(v) {
		return false
	}
	if (v.Op == ir.OpDivS || v.Op == ir.OpRemS) && v.Type.IsInt() {
		d := v.Args[1]
		return (d.Op == ir.OpConstI32 || d.Op == ir.OpConstI64) && d.AuxInt != 0
	}
	return true
}

// NonNull lists the refs of f that cannot be null: StructNew, DataNew and ConstStr results,
// array header and TYPE struct refs (see arrayRefNonNull) and block params all of whose incoming
// args are non-null (cycles count as non-null). catchable is true for a module with the exception
// global "$wb_exc": there a throwing callee returns a null ref until the caller's exception test.
// params adds the array and TYPE struct params of the entry block.
func NonNull(f *ir.Func, catchable, params bool) map[*ir.Value]bool {
	nn := map[*ir.Value]bool{}
	in := map[*ir.Value][]*ir.Value{}
	for _, p := range f.Entry().Params {
		if params && (isArrayRef(p.Type) || isTypeStructRef(p.Type)) {
			nn[p] = true
		}
	}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpStructNew || v.Op == ir.OpDataNew || v.Op == ir.OpConstStr || arrayRefNonNull(v, catchable) {
				nn[v] = true
			}
		}
		for _, e := range b.Term.Succs {
			for i, a := range e.Args {
				if i < len(e.To.Params) && e.To.Params[i].Type.Kind == ir.KRef {
					p := e.To.Params[i]
					in[p] = append(in[p], a)
				}
			}
		}
	}
	// Optimistic start: every ref param of a non-entry block with incoming args is non-null.
	var cand []*ir.Value
	for _, b := range f.Blocks {
		if b == f.Entry() {
			continue
		}
		for _, p := range b.Params {
			if len(in[p]) > 0 {
				nn[p] = true
				cand = append(cand, p)
			}
		}
	}
	feeds := map[*ir.Value][]*ir.Value{}
	var work []*ir.Value
	for _, p := range cand {
		bad := false
		for _, a := range in[p] {
			feeds[a] = append(feeds[a], p)
			bad = bad || !nn[a]
		}
		if bad {
			work = append(work, p)
		}
	}
	// Refute: a param with a possibly-null arg is possibly null, and so are the params it feeds.
	for len(work) > 0 {
		p := work[len(work)-1]
		work = work[:len(work)-1]
		if !nn[p] {
			continue
		}
		delete(nn, p)
		work = append(work, feeds[p]...)
	}
	return nn
}

func isArrayRef(t ir.Type) bool {
	return t.Kind == ir.KRef && t.Heap != nil && t.Heap.Kind == ir.HArray
}

func isTypeStructRef(t ir.Type) bool {
	return t.Kind == ir.KRef && t.Heap != nil && t.Heap.Kind == ir.HStruct && strings.HasPrefix(t.Heap.Name, "T_")
}

// arrayRefNonNull: lowering never stores a null array header or TYPE struct (every variable,
// global, TYPE or class field and array element starts as an empty array or a fresh TYPE value;
// Nothing and Erase assign one; ReDim and Erase change array headers in place), and such an
// argument is never a call result before the exception test. The one null is the result of a
// callee that threw, in a catchable module; field 0 of a header, its data, is always allocated.
func arrayRefNonNull(v *ir.Value, catchable bool) bool {
	switch v.Op {
	case ir.OpGlobalGet, ir.OpStructGet, ir.OpDataGet:
		if isArrayRef(v.Type) || isTypeStructRef(v.Type) {
			return true
		}
		return v.Op == ir.OpStructGet && v.AuxInt == 0 && v.Heap != nil && v.Heap.Kind == ir.HArray
	case ir.OpCall, ir.OpExtract:
		return !catchable && (isArrayRef(v.Type) || isTypeStructRef(v.Type))
	}
	return false
}

// CanonField returns the heap type that owns field index field of h: for a class, the topmost
// ancestor (Super chain) that still has that field; otherwise h.
func CanonField(h *ir.HeapType, field int) *ir.HeapType {
	if h == nil || h.Kind != ir.HClass {
		return h
	}
	for h.Super != nil && field < len(h.Super.Fields) {
		h = h.Super
	}
	return h
}
