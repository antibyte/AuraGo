package resume

import "aurago/internal/wasbas/ir"

// SplitTask turns a parameterless task closure into a re-entrant state machine
// before L0 verification. Its private environment holds the continuation, so
// independent invocations can suspend at different sites. Browser suspension
// still uses the normal L2 stack, including while a task is executing.
func SplitTask(f, factory, pause *ir.Func, suspend func(*ir.Block)) {
	r := &rewriter{f: f}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCall && v.Func == pause {
				r.rps = append(r.rps, &resumePoint{call: v})
			}
		}
	}
	if len(r.rps) == 0 {
		return
	}
	normalizeTuples(f)
	live := computeLiveness(f)
	sets := make([][]*ir.Value, len(r.rps))
	old := f.Entry()
	env := old.Params[0]
	h := env.Type.Heap
	for i, rp := range r.rps {
		b := rp.call.Block
		for _, v := range live.after(b, indexOf(b, rp.call)) {
			if v != env {
				rp.live = append(rp.live, v)
			}
		}
		sets[i] = rp.live
	}
	layout := layoutFrame(sets)
	pc := len(h.Fields)
	h.Fields = append(h.Fields, ir.Field{Name: "$state", Type: ir.I32})
	h.Fields = append(h.Fields, layout.fields()...)
	// Only the enclosing procedure constructs this lambda's environment.
	for _, b := range factory.Blocks {
		for i, v := range b.Values {
			if v.Op != ir.OpStructNew || v.Heap != h {
				continue
			}
			tail := b.Values[i:]
			b.Values = b.Values[:i:i]
			for _, field := range h.Fields[pc:] {
				v.Args = append(v.Args, zeroValue(b, field.Type))
			}
			b.Values = append(b.Values, tail...)
			break
		}
	}

	entry := f.NewBlock()
	r.entry = entry
	f.Blocks = append([]*ir.Block{entry}, f.Blocks[:len(f.Blocks)-1]...)
	entry.Params, old.Params = old.Params, nil
	env.Block = entry
	state := entry.NewValue(ir.OpStructGet, ir.I32, env)
	state.Heap, state.AuxInt = h, int64(pc)
	edges := []ir.Edge{{To: old}}
	for k, rp := range r.rps {
		b := rp.call.Block
		rp.join, rp.state = f.NewBlock(), f.NewBlock()
		splitAfter(b, indexOf(b, rp.call), rp.join)
		save := func(index int, v *ir.Value) {
			store := b.NewValue(ir.OpStructSet, ir.Void, env, v)
			store.Heap, store.AuxInt = h, int64(index)
		}
		next := b.NewValue(ir.OpConstI32, ir.I32)
		next.AuxInt = int64(k + 1)
		save(pc, next)
		for _, x := range rp.live {
			slot := pc + 1 + layout.slotOf[x]
			save(slot, x)
			get := rp.state.NewValue(ir.OpStructGet, x.Type, env)
			get.Heap, get.AuxInt = h, int64(slot)
		}
		suspend(b)
		rp.state.SetJump(rp.join)
		edges = append(edges, ir.Edge{To: rp.state})
	}
	entry.SetSwitch(state, edges[0:len(edges)-1], edges[len(edges)-1])
	f.ComputePreds()
	r.repair()
}
