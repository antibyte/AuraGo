package resume

import (
	"math/bits"

	"aurago/internal/wasbas/ir"
)

type bitset []uint64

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
	vals       []*ir.Value
	index      []int
	indexExtra map[*ir.Value]int
	bpos       []int
	bposExtra  map[*ir.Block]int
	in         []bitset
	out        []bitset
	scratch    bitset
}

// tracked reports whether v can be live in a frame (not void, not a tuple).
func tracked(v *ir.Value) bool {
	return v != nil && v.Type.Kind != ir.KVoid && v.Type.Kind != ir.KTuple
}

func computeLiveness(f *ir.Func) *liveness {
	nv := f.NextValueID()
	nb := f.NextBlockID()
	index := make([]int, nv)
	for i := range index {
		index[i] = -1
	}
	l := &liveness{index: index, bpos: make([]int, nb)}
	for i := range l.bpos {
		l.bpos[i] = -1
	}
	for bi, b := range f.Blocks {
		if uint(b.ID) < uint(nb) {
			l.bpos[b.ID] = bi
		} else {
			if l.bposExtra == nil {
				l.bposExtra = map[*ir.Block]int{}
			}
			l.bposExtra[b] = bi
		}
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
	words := (n + 63) / 64
	numBlocks := len(f.Blocks)
	slab := make([]uint64, (2*numBlocks+1)*words)
	l.in = make([]bitset, numBlocks)
	l.out = make([]bitset, numBlocks)
	for i := 0; i < numBlocks; i++ {
		start := 2 * i * words
		l.in[i] = slab[start : start+words : start+words]
		l.out[i] = slab[start+words : start+2*words : start+2*words]
	}
	l.scratch = slab[2*numBlocks*words:]
	for changed := true; changed; {
		changed = false
		for i := numBlocks - 1; i >= 0; i-- {
			b := f.Blocks[i]
			out := l.out[i]
			clear(out)
			for _, e := range b.Term.Succs {
				if j := l.blockPos(e.To); j >= 0 {
					out.orWith(l.in[j])
				}
			}
			l.walk(b, out, l.scratch, nil)
			if !l.scratch.equal(l.in[i]) {
				copy(l.in[i], l.scratch)
				changed = true
			}
		}
	}
	return l
}

func (l *liveness) blockPos(b *ir.Block) int {
	if uint(b.ID) < uint(len(l.bpos)) {
		return l.bpos[b.ID]
	}
	if l.bposExtra != nil {
		if j, ok := l.bposExtra[b]; ok {
			return j
		}
	}
	return -1
}

func (l *liveness) add(v *ir.Value) {
	id := len(l.vals)
	l.vals = append(l.vals, v)
	if uint(v.ID) < uint(len(l.index)) {
		l.index[v.ID] = id
		return
	}
	if l.indexExtra == nil {
		l.indexExtra = map[*ir.Value]int{}
	}
	l.indexExtra[v] = id
}

func (l *liveness) idxOf(v *ir.Value) int {
	if v == nil {
		return -1
	}
	if uint(v.ID) < uint(len(l.index)) {
		return l.index[v.ID]
	}
	if l.indexExtra != nil {
		if i, ok := l.indexExtra[v]; ok {
			return i
		}
	}
	return -1
}

func (l *liveness) use(live bitset, v *ir.Value) {
	if i := l.idxOf(v); i >= 0 {
		live.set(i)
	}
}

// walk runs backward over b starting from out into live. visit(j, live) sees the set
// live right after b.Values[j]. On return live holds the live-in set (params removed).
func (l *liveness) walk(b *ir.Block, out, live bitset, visit func(j int, live bitset)) {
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
		if i := l.idxOf(v); i >= 0 {
			live.clear(i)
		}
		for _, a := range v.Args {
			l.use(live, a)
		}
	}
	for _, p := range b.Params {
		if i := l.idxOf(p); i >= 0 {
			live.clear(i)
		}
	}
}

// after returns the values live right after b.Values[j], without that value, in index order.
func (l *liveness) after(b *ir.Block, j int) []*ir.Value {
	var out []*ir.Value
	l.walk(b, l.out[l.blockPos(b)], l.scratch, func(k int, live bitset) {
		if k != j {
			return
		}
		target := b.Values[j]
		for wi, w := range live {
			for w != 0 {
				bit := bits.TrailingZeros64(w)
				v := l.vals[wi*64+bit]
				if v != target {
					out = append(out, v)
				}
				w &= w - 1
			}
		}
	})
	return out
}
