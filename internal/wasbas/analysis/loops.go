package analysis

import (
	"slices"

	"aurago/internal/wasbas/ir"
)

// Loop is a natural loop; natural loops that share a header are one Loop.
type Loop struct {
	Header   *ir.Block
	Latches  []*ir.Block // loop blocks with an edge to Header, in f.Blocks order
	Blocks   []*ir.Block // Header first, then the other blocks in reverse postorder
	Exits    []Exit      // edges from a loop block to a block outside, in Blocks then successor order
	Parent   *Loop       // innermost enclosing loop; nil for an outermost loop
	Children []*Loop
	Depth    int // 1 for an outermost loop

	forest *Forest
}

// Contains reports whether b belongs to l (blocks of nested loops included).
func (l *Loop) Contains(b *ir.Block) bool {
	if l == nil || l.forest == nil {
		return false
	}
	for x := l.forest.Innermost(b); x != nil; x = x.Parent {
		if x == l {
			return true
		}
		if x.Depth <= l.Depth {
			return false
		}
	}
	return false
}

// Exit is successor Succ of From; it leaves the loop.
type Exit struct {
	From *ir.Block
	Succ int
}

// To returns the block the exit edge enters.
func (e Exit) To() *ir.Block { return e.From.Term.Succs[e.Succ].To }

// Forest is the loop forest of one function.
type Forest struct {
	Loops       []*Loop     // every loop; a parent before its children; siblings in RPO of their headers
	Dom         *ir.DomTree // the dominator tree the forest was built from
	Irreducible bool        // a retreating edge enters a block that does not dominate its source

	// inner is the innermost loop of every loop block, indexed by Block.ID; preds lists the
	// predecessors of every reachable block from the terminators, one entry per edge.
	inner      []*Loop
	innerExtra map[*ir.Block]*Loop
	preds      [][]*ir.Block
	predsExtra map[*ir.Block][]*ir.Block
}

func (fo *Forest) getInner(b *ir.Block) *Loop {
	if b != nil && uint(b.ID) < uint(len(fo.inner)) {
		return fo.inner[b.ID]
	}
	if fo.innerExtra != nil {
		return fo.innerExtra[b]
	}
	return nil
}

func (fo *Forest) setInner(b *ir.Block, l *Loop) {
	if uint(b.ID) < uint(len(fo.inner)) {
		fo.inner[b.ID] = l
		return
	}
	if fo.innerExtra == nil {
		fo.innerExtra = map[*ir.Block]*Loop{}
	}
	fo.innerExtra[b] = l
}

func (fo *Forest) predsOf(b *ir.Block) []*ir.Block {
	if b != nil && uint(b.ID) < uint(len(fo.preds)) {
		return fo.preds[b.ID]
	}
	if fo.predsExtra != nil {
		return fo.predsExtra[b]
	}
	return nil
}

// Loops builds the forest from the current terminators.
func Loops(f *ir.Func) *Forest {
	dom := f.Dominators()
	rpo := dom.ReversePostorder()
	nb := f.NextBlockID()
	preds, predsExtra := termPredsTable(rpo, nb)
	fo := &Forest{Dom: dom, inner: make([]*Loop, nb), preds: preds, predsExtra: predsExtra}
	if len(rpo) == 0 {
		return fo
	}
	pos := make([]int, nb)
	var posExtra map[*ir.Block]int
	for i, b := range f.Blocks {
		if uint(b.ID) < uint(nb) {
			pos[b.ID] = i
		} else {
			if posExtra == nil {
				posExtra = map[*ir.Block]int{}
			}
			posExtra[b] = i
		}
	}
	posOf := func(b *ir.Block) int {
		if uint(b.ID) < uint(nb) {
			return pos[b.ID]
		}
		return posExtra[b]
	}
	var latches [][]*ir.Block
	var headers []*ir.Block
	for _, b := range rpo {
		var ls []*ir.Block
		for _, s := range fo.predsOf(b) {
			if fo.Dom.Dominates(b, s) && !slices.Contains(ls, s) {
				ls = append(ls, s)
			}
		}
		if len(ls) > 0 {
			latches = append(latches, ls)
			headers = append(headers, b)
		}
	}
	// Inner loops first: an inner header is dominated by the outer one, so it comes later in RPO.
	for i := len(headers) - 1; i >= 0; i-- {
		h := headers[i]
		l := &Loop{Header: h, Latches: latches[i], forest: fo}
		slices.SortFunc(l.Latches, func(a, b *ir.Block) int { return posOf(a) - posOf(b) })
		fo.setInner(h, l)
		fo.claim(l)
	}
	for _, h := range headers {
		l := fo.getInner(h)
		fo.Loops = append(fo.Loops, l)
		if l.Parent == nil {
			l.Depth = 1
			continue
		}
		l.Depth = l.Parent.Depth + 1
		l.Parent.Children = append(l.Parent.Children, l)
	}
	for _, b := range rpo {
		for l := fo.getInner(b); l != nil; l = l.Parent {
			l.Blocks = append(l.Blocks, b)
		}
	}
	for _, l := range fo.Loops {
		for _, b := range l.Blocks {
			for s, e := range b.Term.Succs {
				if !l.Contains(e.To) {
					l.Exits = append(l.Exits, Exit{From: b, Succ: s})
				}
			}
		}
	}
	fo.Irreducible = irreducible(f, fo.Dom)
	return fo
}

// claim walks backwards from the latches of l to its header and claims every block on the way.
// A block that already belongs to an inner loop stands for that whole loop: its outermost loop
// so far becomes a child of l, and the walk goes on from that loop's header.
func (fo *Forest) claim(l *Loop) {
	work := append([]*ir.Block(nil), l.Latches...)
	for len(work) > 0 {
		b := work[len(work)-1]
		work = work[:len(work)-1]
		if b == l.Header {
			continue
		}
		top := fo.getInner(b)
		if top == nil {
			fo.setInner(b, l)
			work = append(work, fo.predsOf(b)...)
			continue
		}
		for top.Parent != nil {
			top = top.Parent
		}
		if top != l {
			top.Parent = l
			work = append(work, fo.predsOf(top.Header)...)
		}
	}
}

// Innermost returns the innermost loop that contains b, or nil.
func (fo *Forest) Innermost(b *ir.Block) *Loop {
	if fo == nil {
		return nil
	}
	return fo.getInner(b)
}

// termPredsTable lists the predecessors of the blocks reached from rpo, packed into one
// contiguous backing slice indexed by Block.ID.
func termPredsTable(rpo []*ir.Block, nb int) ([][]*ir.Block, map[*ir.Block][]*ir.Block) {
	counts := make([]int, nb)
	total := 0
	for _, b := range rpo {
		for _, e := range b.Term.Succs {
			if uint(e.To.ID) < uint(nb) {
				counts[e.To.ID]++
				total++
			}
		}
	}
	data := make([]*ir.Block, total)
	preds := make([][]*ir.Block, nb)
	off := 0
	for i, c := range counts {
		if c > 0 {
			preds[i] = data[off : off : off+c]
			off += c
		}
	}
	var extra map[*ir.Block][]*ir.Block
	for _, b := range rpo {
		for _, e := range b.Term.Succs {
			if uint(e.To.ID) < uint(nb) {
				preds[e.To.ID] = append(preds[e.To.ID], b)
				continue
			}
			if extra == nil {
				extra = map[*ir.Block][]*ir.Block{}
			}
			extra[e.To] = append(extra[e.To], b)
		}
	}
	return preds, extra
}

// termPreds lists the predecessors of the blocks reached from rpo, taken from the terminators:
// one entry per edge, sources in rpo order.
func termPreds(rpo []*ir.Block) map[*ir.Block][]*ir.Block {
	preds := make(map[*ir.Block][]*ir.Block, len(rpo))
	for _, b := range rpo {
		for _, e := range b.Term.Succs {
			preds[e.To] = append(preds[e.To], b)
		}
	}
	return preds
}

// irreducible reports whether a DFS from the entry finds a retreating edge (its target is on the
// DFS stack, as in resume's backEdges) whose target does not dominate its source.
func irreducible(f *ir.Func, dom *ir.DomTree) bool {
	if len(f.Blocks) == 0 {
		return false
	}
	type frame struct {
		b *ir.Block
		i int
	}
	const onStack, done = 1, 2
	nb := f.NextBlockID()
	state := make([]uint8, nb)
	var extra map[*ir.Block]uint8
	getState := func(b *ir.Block) uint8 {
		if uint(b.ID) < uint(nb) {
			return state[b.ID]
		}
		return extra[b]
	}
	setState := func(b *ir.Block, s uint8) {
		if uint(b.ID) < uint(nb) {
			state[b.ID] = s
			return
		}
		if extra == nil {
			extra = map[*ir.Block]uint8{}
		}
		extra[b] = s
	}
	stack := make([]frame, 1, min(len(f.Blocks), 64))
	stack[0] = frame{f.Blocks[0], 0}
	setState(f.Blocks[0], onStack)
	for len(stack) > 0 {
		top := &stack[len(stack)-1]
		if top.i == len(top.b.Term.Succs) {
			setState(top.b, done)
			stack = stack[:len(stack)-1]
			continue
		}
		from, to := top.b, top.b.Term.Succs[top.i].To
		top.i++
		switch getState(to) {
		case 0:
			setState(to, onStack)
			stack = append(stack, frame{to, 0})
		case onStack:
			if !dom.Dominates(to, from) {
				return true
			}
		}
	}
	return false
}

// Frontiers returns the dominance frontier of every reachable block (Cooper, Harvey and Kennedy).
// The entry block counts as a join point when it has a predecessor, because the function entry
// reaches it too.
func Frontiers(f *ir.Func, dom *ir.DomTree) map[*ir.Block][]*ir.Block {
	rpo := dom.ReversePostorder()
	preds, predsExtra := termPredsTable(rpo, f.NextBlockID())
	predsOf := func(b *ir.Block) []*ir.Block {
		if uint(b.ID) < uint(len(preds)) {
			return preds[b.ID]
		}
		return predsExtra[b]
	}
	df := make(map[*ir.Block][]*ir.Block, len(rpo))
	for _, b := range rpo {
		df[b] = nil
	}
	for i, b := range rpo {
		ps := predsOf(b)
		if len(ps) < 2 && (i != 0 || len(ps) == 0) {
			continue
		}
		stop := dom.Idom(b)
		for _, p := range ps {
			for r := p; r != nil && r != stop; r = dom.Idom(r) {
				if l := df[r]; len(l) > 0 && l[len(l)-1] == b {
					break
				}
				df[r] = append(df[r], b)
			}
		}
	}
	return df
}
