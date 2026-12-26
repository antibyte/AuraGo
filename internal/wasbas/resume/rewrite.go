package resume

import (
	"fmt"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// resumePoint is one suspending call.host or call of a may-suspend function.
type resumePoint struct {
	call    *ir.Value
	host    bool
	hostImp *ir.HostImport
	live    []*ir.Value
	results []*ir.Value
	params  []*ir.Value
	join    *ir.Block
	fetch   *ir.Block
	exit    *ir.Block
	state   *ir.Block
}

type rewriter struct {
	m      *ir.Module
	f      *ir.Func
	frame  *ir.HeapType
	layout frameLayout
	rps    []*resumePoint
	repl   map[*ir.Value]*ir.Value
	fr     *ir.Value
	entry  *ir.Block

	// routeDefs and routeVars are the extra repair inputs of H3 (route.go): frame loads in
	// hops, and values that a route carries from S_k (call results, the frame).
	routeDefs []routeDef
	routeVars []*ir.Value
}

// normalizeTuples gives every tuple call one extract per element right after
// the call, redirects all other extracts to them and deletes the old ones.
func normalizeTuples(f *ir.Func) {
	var uses *analysis.UseTable
	dead := map[*ir.Value]bool{}
	for _, b := range f.Blocks {
		for j := 0; j < len(b.Values); j++ {
			v := b.Values[j]
			if v.Op != ir.OpCall || v.Type.Kind != ir.KTuple {
				continue
			}
			if uses == nil {
				uses = analysis.NewUseTable(f)
			}
			ext := make([]*ir.Value, len(v.Type.Elems))
			for i, t := range v.Type.Elems {
				e := b.InsertValue(j+1+i, ir.OpExtract, t, v)
				e.AuxInt = int64(i)
				ext[i] = e
			}
			for _, u := range uses.Of(v) {
				if u.Kind == analysis.UseArg && u.User.Op == ir.OpExtract && !dead[u.User] && u.User != ext[u.User.AuxInt] {
					uses.Replace(u.User, ext[u.User.AuxInt])
					dead[u.User] = true
				}
			}
			j += len(ext)
		}
	}
	if len(dead) == 0 {
		return
	}
	for _, b := range f.Blocks {
		kept := b.Values[:0]
		for _, v := range b.Values {
			if !dead[v] {
				kept = append(kept, v)
			}
		}
		b.Values = kept
	}
}

func indexOf(b *ir.Block, v *ir.Value) int {
	for i, x := range b.Values {
		if x == v {
			return i
		}
	}
	return -1
}

// splitAfter moves b.Values[i+1:] and b's terminator to the empty block nb.
func splitAfter(b *ir.Block, i int, nb *ir.Block) {
	tail := b.Values[i+1:]
	nb.Values = append(nb.Values, tail...)
	for _, v := range tail {
		v.Block = nb
	}
	b.Values = b.Values[: i+1 : i+1]
	nb.Term = b.Term
	b.Term = ir.Terminator{}
}

func (r *rewriter) resolve(v *ir.Value) *ir.Value {
	for {
		n, ok := r.repl[v]
		if !ok {
			return v
		}
		v = n
	}
}

func hostCall(m *ir.Module, b *ir.Block, name string) (*ir.Value, error) {
	if _, ok := host.Lookup(name); !ok {
		return nil, fmt.Errorf("unknown host import %s", name)
	}
	h := host.Use(m, name)
	t := ir.Void
	switch len(h.Results) {
	case 0:
	case 1:
		t = h.Results[0]
	default:
		return nil, fmt.Errorf("fetch import %s has %d results", name, len(h.Results))
	}
	v := b.NewValue(ir.OpCallHost, t)
	v.AuxInt = int64(h.Index)
	v.Sym = h.FullName()
	return v, nil
}

// rewriteFunc turns the may-suspend function f into a resumable L2 function. loops
// (resume.Options.Loops) turns on the Part H steps of P5b.
func rewriteFunc(m *ir.Module, f *ir.Func, ms []bool, loops bool) error {
	f.RemoveUnreachable()
	normalizeTuples(f)
	r := &rewriter{m: m, f: f, repl: map[*ir.Value]*ir.Value{}}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			switch {
			case isSuspendingHost(m, v):
				r.rps = append(r.rps, &resumePoint{call: v, host: true, hostImp: m.Hosts[v.AuxInt]})
			case v.Op == ir.OpCall && v.Func != nil && ms[v.Func.Index]:
				r.rps = append(r.rps, &resumePoint{call: v})
			}
		}
	}
	if len(r.rps) == 0 {
		return fmt.Errorf("may-suspend function without a resume point")
	}
	if loops {
		calls := make(map[*ir.Value]bool, len(r.rps))
		for _, rp := range r.rps {
			calls[rp.call] = true
		}
		rematConsts(f, calls)
	}
	l := computeLiveness(f)
	lives := make([][]*ir.Value, len(r.rps))
	for k, rp := range r.rps {
		rp.live = l.after(rp.call.Block, indexOf(rp.call.Block, rp.call))
		lives[k] = rp.live
	}
	r.layout = layoutFrame(lives)
	r.frame = m.FrameType(frameName(m, f), r.layout.fields())
	var skipCallBlock map[*ir.Block]uint8
	for k, rp := range r.rps {
		if err := r.split(k, rp, &skipCallBlock); err != nil {
			return err
		}
	}
	if len(r.repl) > 0 {
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				for i, a := range v.Args {
					v.Args[i] = r.resolve(a)
				}
			}
			skip := uint8(0)
			if skipCallBlock != nil {
				skip = skipCallBlock[b]
			}
			if b.Term.Cond != nil && skip != 2 {
				b.Term.Cond = r.resolve(b.Term.Cond)
			}
			for i, a := range b.Term.Args {
				b.Term.Args[i] = r.resolve(a)
			}
			for si := range b.Term.Succs {
				if skip == 1 && si == 1 {
					continue
				}
				e := &b.Term.Succs[si]
				for i, a := range e.Args {
					e.Args[i] = r.resolve(a)
				}
			}
		}
	}
	var rt *routing
	if loops {
		rt = r.planRoutes()
	}
	r.fill()
	r.newEntry()
	if rt != nil {
		r.applyRoutes(rt)
	}
	f.ComputePreds()
	r.repair()
	f.Resumable = true
	f.Frame = r.frame
	f.NumStates = len(r.rps)
	return nil
}

// split is phase A for resume point k: it cuts the block after the call.
func (r *rewriter) split(k int, rp *resumePoint, skipCallBlock *map[*ir.Block]uint8) error {
	f, v := r.f, rp.call
	b := v.Block
	i := indexOf(b, v)
	switch {
	case v.Type.Kind == ir.KTuple:
		rp.results = b.Values[i+1 : i+1+len(v.Type.Elems)]
		rp.results = append([]*ir.Value(nil), rp.results...)
		i += len(v.Type.Elems)
	case v.Type.Kind != ir.KVoid:
		rp.results = []*ir.Value{v}
	}
	rp.join = f.NewBlock()
	for _, x := range rp.results {
		p := rp.join.AddParam(x.Type)
		r.repl[x] = p
		rp.params = append(rp.params, p)
	}
	splitAfter(b, i, rp.join)
	if !rp.host {
		rp.exit = f.NewBlock()
		c := b.NewValue(ir.OpModeCheck, ir.I32)
		c.AuxInt = ir.ModeUnwinding
		if *skipCallBlock == nil {
			*skipCallBlock = map[*ir.Block]uint8{}
		}
		(*skipCallBlock)[b] = 1
		b.SetIf(c, ir.Edge{To: rp.exit}, ir.Edge{To: rp.join, Args: rp.results})
		return nil
	}
	h := rp.hostImp
	next := rp.join
	if h.Fetch != "" {
		rp.fetch = f.NewBlock()
		res, err := hostCall(r.m, rp.fetch, "wb."+h.Fetch) // fetch imports always live in module wb
		if err != nil {
			return err
		}
		if len(rp.params) == 1 {
			if !res.Type.Equal(rp.params[0].Type) {
				return fmt.Errorf("fetch result %s does not match %s", res.Type, rp.params[0].Type)
			}
			rp.fetch.SetJump(rp.join, res)
		} else {
			rp.fetch.SetJump(rp.join)
		}
		next = rp.fetch
	} else if len(rp.params) != 0 {
		return fmt.Errorf("suspending import %s has a result but no fetch import", h.FullName())
	}
	v.Type = ir.I32
	rp.exit = f.NewBlock()
	if *skipCallBlock == nil {
		*skipCallBlock = map[*ir.Block]uint8{}
	}
	(*skipCallBlock)[b] = 2
	b.SetIf(v, ir.Edge{To: rp.exit}, ir.Edge{To: next})
	return nil
}

// saveAndReturn appends "frame.save $F k(slots)" and a return of dummies to b.
func (r *rewriter) saveAndReturn(b *ir.Block, k int, rp *resumePoint) {
	args := make([]*ir.Value, len(r.layout.slots))
	for _, x := range rp.live {
		args[r.layout.slotOf[x]] = r.resolve(x)
	}
	for s, t := range r.layout.slots {
		if args[s] == nil {
			args[s] = zeroValue(b, t)
		}
	}
	sv := b.NewValue(ir.OpSaveFrame, ir.Void, args...)
	sv.Heap = r.frame
	sv.AuxInt = int64(k)
	b.SetReturn(zeroValues(b, r.f.Results)...)
}

// fill is phase B: exit blocks, the dispatch block R and the state blocks.
func (r *rewriter) fill() {
	f := r.f
	for k, rp := range r.rps {
		if rp.host {
			ms := rp.exit.NewValue(ir.OpModeSet, ir.Void)
			ms.AuxInt = ir.ModeUnwinding
		}
		r.saveAndReturn(rp.exit, k, rp)
	}
	disp := f.NewBlock()
	r.fr = disp.NewValue(ir.OpLoadFrame, ir.Ref(r.frame))
	r.fr.Heap = r.frame
	st := disp.NewValue(ir.OpStructGet, ir.I32, r.fr)
	st.Heap = r.frame
	edges := make([]ir.Edge, len(r.rps))
	for k, rp := range r.rps {
		rp.state = f.NewBlock()
		rp.state.ResumeState = k
		edges[k] = ir.Edge{To: rp.state}
	}
	disp.SetDispatch(st, edges)
	for _, rp := range r.rps {
		s := rp.state
		for _, x := range rp.live {
			// rp.live was computed before split, and split retypes a suspending host call with a
			// result to the i32 mode result. The frame slot keeps the value's real type.
			g := s.NewValue(ir.OpStructGet, r.layout.slots[r.layout.slotOf[x]], r.fr)
			g.Heap = r.frame
			g.AuxInt = int64(r.layout.slotOf[x] + 1)
		}
		if rp.host {
			ms := s.NewValue(ir.OpModeSet, ir.Void)
			ms.AuxInt = ir.ModeRun
			if rp.fetch != nil {
				s.SetJump(rp.fetch)
			} else {
				s.SetJump(rp.join)
			}
			continue
		}
		callee := rp.call.Func
		again := s.NewValue(ir.OpCall, rp.call.Type, zeroValues(s, callee.Params)...)
		again.Func = callee
		res := []*ir.Value{}
		switch {
		case again.Type.Kind == ir.KTuple:
			for i, t := range again.Type.Elems {
				e := s.NewValue(ir.OpExtract, t, again)
				e.AuxInt = int64(i)
				res = append(res, e)
			}
		case again.Type.Kind != ir.KVoid:
			res = append(res, again)
		}
		c := s.NewValue(ir.OpModeCheck, ir.I32)
		c.AuxInt = ir.ModeUnwinding
		s.SetIf(c, ir.Edge{To: rp.exit}, ir.Edge{To: rp.join, Args: res})
	}
	r.entry = disp
}

// newEntry creates E = "mode.check 2; if then R() else oldEntry()" as Blocks[0].
func (r *rewriter) newEntry() {
	f := r.f
	disp := r.entry
	old := f.Blocks[0]
	e := f.NewBlock()
	f.Blocks = append([]*ir.Block{e}, f.Blocks[:len(f.Blocks)-1]...)
	e.Params = old.Params
	for _, p := range e.Params {
		p.Block = e
	}
	old.Params = nil
	m2 := e.NewValue(ir.OpModeCheck, ir.I32)
	m2.AuxInt = ir.ModeRewinding
	e.SetIf(m2, ir.Edge{To: disp}, ir.Edge{To: old})
	r.entry = e
}
