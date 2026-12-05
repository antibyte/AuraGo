package resume

import "aurago/internal/wasbas/ir"

type bitset []uint64

func newBitset(n int) bitset { return make(bitset, (n+63)/64) }

func (s bitset) set(i int) { s[i/64] |= 1 << (uint(i) % 64) }

func (s bitset) clear(i int) { s[i/64] &^= 1 << (uint(i) % 64) }

func (s bitset) has(i int) bool { return s[i/64]&(1<<(uint(i)%64)) != 0 }

func (s bitset) orWith(t bitset) {
	for i := range s {
		s[i] |= t[i]
	}
}

func (s bitset) equal(t bitset) bool {
	for i := range s {
		if s[i] != t[i] {
			return false
		}
	}
	return true
}

// liveness holds block live-in/live-out sets over the tracked values of one function.
type liveness struct {
	vals  []*ir.Value
	index map[*ir.Value]int
	in    map[*ir.Block]bitset
	out   map[*ir.Block]bitset
}

// tracked reports whether v can be live in a frame (not void, not a tuple).
func tracked(v *ir.Value) bool {
	return v != nil && v.Type.Kind != ir.KVoid && v.Type.Kind != ir.KTuple
}

func computeLiveness(f *ir.Func) *liveness {
	l := &liveness{index: map[*ir.Value]int{}, in: map[*ir.Block]bitset{}, out: map[*ir.Block]bitset{}}
	for _, b := range f.Blocks {
		for _, p := range b.Params {
			l.add(p)
		}
		for _, v := range b.Values {
			if tracked(v) {
				l.add(v)
			}
		}
	}
	n := len(l.vals)
	for _, b := range f.Blocks {
		l.in[b] = newBitset(n)
		l.out[b] = newBitset(n)
	}
	for changed := true; changed; {
		changed = false
		for i := len(f.Blocks) - 1; i >= 0; i-- {
			b := f.Blocks[i]
			out := newBitset(n)
			for _, e := range b.Term.Succs {
				out.orWith(l.in[e.To])
			}
			l.out[b] = out
			in := l.walk(b, out, nil)
			if !in.equal(l.in[b]) {
				l.in[b] = in
				changed = true
			}
		}
	}
	return l
}

func (l *liveness) add(v *ir.Value) {
	l.index[v] = len(l.vals)
	l.vals = append(l.vals, v)
}

func (l *liveness) use(live bitset, v *ir.Value) {
	if i, ok := l.index[v]; ok {
		live.set(i)
	}
}

// walk runs backward over b starting from out. visit(j, live) sees the set
// live right after b.Values[j]. The result is the live-in set (params removed).
func (l *liveness) walk(b *ir.Block, out bitset, visit func(j int, live bitset)) bitset {
	live := newBitset(len(l.vals))
	copy(live, out)
	if b.Term.Cond != nil {
		l.use(live, b.Term.Cond)
	}
	for _, a := range b.Term.Args {
		l.use(live, a)
	}
	for _, e := range b.Term.Succs {
		for _, a := range e.Args {
			l.use(live, a)
		}
	}
	for j := len(b.Values) - 1; j >= 0; j-- {
		v := b.Values[j]
		if visit != nil {
			visit(j, live)
		}
		if i, ok := l.index[v]; ok {
			live.clear(i)
		}
		for _, a := range v.Args {
			l.use(live, a)
		}
	}
	for _, p := range b.Params {
		live.clear(l.index[p])
	}
	return live
}

// after returns the values live right after b.Values[j], without that value, in index order.
func (l *liveness) after(b *ir.Block, j int) []*ir.Value {
	var out []*ir.Value
	l.walk(b, l.out[b], func(k int, live bitset) {
		if k != j {
			return
		}
		for i, v := range l.vals {
			if live.has(i) && v != b.Values[j] {
				out = append(out, v)
			}
		}
	})
	return out
}
