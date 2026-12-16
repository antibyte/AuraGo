package ir

// DomTree is the dominator tree of a function's reachable blocks
// (Cooper, Harvey and Kennedy, iterating in reverse postorder).
type DomTree struct {
	order    []*Block
	slots    []int32 // by Block.ID: position in order plus one, 0 when empty
	extra    map[*Block]int
	idom     []int
	children [][]*Block
	pre      []int
	post     []int
}

// ReversePostorder returns the read-only traversal used to build this tree.
func (d *DomTree) ReversePostorder() []*Block { return d.order }

// edgeRows reserves one contiguous buffer for all adjacency lists. A full
// slice expression prevents an append in one row from touching another row.
func edgeRows[T any](counts []int) [][]T {
	total := 0
	for _, n := range counts {
		total += n
	}
	data := make([]T, total)
	rows := make([][]T, len(counts))
	for i, n := range counts {
		if n > 0 {
			rows[i] = data[:0:n]
			data = data[n:]
		}
	}
	return rows
}

// Dominators computes the dominator tree from the current terminators.
func (f *Func) Dominators() *DomTree {
	rpo := f.RPO()
	n := len(rpo)
	indices := make([]int, 3*n)
	d := &DomTree{order: rpo, slots: make([]int32, f.nextBlock), idom: indices[:n:n], pre: indices[n : 2*n : 2*n], post: indices[2*n:]}
	for i, b := range rpo {
		d.set(b, i)
		d.idom[i] = -1
	}
	if n == 0 {
		return d
	}
	// Reuse the traversal numbers as scratch until the tree is complete.
	counts := d.pre
	for _, b := range rpo {
		for _, e := range b.Term.Succs {
			if j, ok := d.lookup(e.To); ok {
				counts[j]++
			}
		}
	}
	preds := edgeRows[int](counts)
	for i, b := range rpo {
		for _, e := range b.Term.Succs {
			if j, ok := d.lookup(e.To); ok {
				preds[j] = append(preds[j], i)
			}
		}
	}
	d.idom[0] = 0
	for changed := true; changed; {
		changed = false
		for i := 1; i < n; i++ {
			nd := -1
			for _, p := range preds[i] {
				if d.idom[p] == -1 {
					continue
				}
				if nd == -1 {
					nd = p
				} else {
					nd = d.intersect(p, nd)
				}
			}
			if nd != d.idom[i] {
				d.idom[i] = nd
				changed = true
			}
		}
	}
	clear(counts)
	for i := 1; i < n; i++ {
		if p := d.idom[i]; p >= 0 {
			counts[p]++
		}
	}
	d.children = edgeRows[*Block](counts)
	for i := 1; i < n; i++ {
		if p := d.idom[i]; p >= 0 {
			d.children[p] = append(d.children[p], rpo[i])
		}
	}
	type item struct{ i, c int }
	clock := 0
	d.pre[0] = clock
	clock++
	stack := []item{{0, 0}}
	for len(stack) > 0 {
		top := &stack[len(stack)-1]
		kids := d.children[top.i]
		if top.c < len(kids) {
			k, _ := d.lookup(kids[top.c])
			top.c++
			d.pre[k] = clock
			clock++
			stack = append(stack, item{k, 0})
			continue
		}
		d.post[top.i] = clock
		clock++
		stack = stack[:len(stack)-1]
	}
	return d
}

// lookup finds b by pointer identity: the ID-indexed slot first, then the fallback
// map for blocks whose ID is out of range or whose slot another block holds.
func (d *DomTree) lookup(b *Block) (int, bool) {
	if b == nil {
		return 0, false
	}
	if uint(b.ID) < uint(len(d.slots)) {
		if k := int(d.slots[b.ID]); k > 0 && d.order[k-1] == b {
			return k - 1, true
		}
	}
	if d.extra != nil {
		i, ok := d.extra[b]
		return i, ok
	}
	return 0, false
}

func (d *DomTree) set(b *Block, i int) {
	if uint(b.ID) < uint(len(d.slots)) && d.slots[b.ID] == 0 {
		d.slots[b.ID] = int32(i + 1)
		return
	}
	if d.extra == nil {
		d.extra = map[*Block]int{}
	}
	d.extra[b] = i
}

func (d *DomTree) intersect(a, b int) int {
	for a != b {
		for a > b {
			a = d.idom[a]
		}
		for b > a {
			b = d.idom[b]
		}
	}
	return a
}

func (d *DomTree) reachable(b *Block) bool {
	_, ok := d.lookup(b)
	return ok
}

// Idom returns the immediate dominator; nil for the entry and unreachable blocks.
func (d *DomTree) Idom(b *Block) *Block {
	i, ok := d.lookup(b)
	if !ok || i == 0 {
		return nil
	}
	return d.order[d.idom[i]]
}

// Dominates reports whether a dominates b (every block dominates itself).
// Unreachable blocks dominate nothing and are dominated by nothing but themselves.
func (d *DomTree) Dominates(a, b *Block) bool {
	if a == b {
		return true
	}
	ia, oka := d.lookup(a)
	ib, okb := d.lookup(b)
	if !oka || !okb {
		return false
	}
	return d.pre[ia] <= d.pre[ib] && d.post[ib] <= d.post[ia]
}

// Children returns the blocks immediately dominated by b, in reverse postorder.
func (d *DomTree) Children(b *Block) []*Block {
	i, ok := d.lookup(b)
	if !ok {
		return nil
	}
	return d.children[i]
}
