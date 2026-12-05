package ir

// DomTree is the dominator tree of a function's reachable blocks
// (Cooper, Harvey and Kennedy, iterating in reverse postorder).
type DomTree struct {
	order    []*Block
	index    map[*Block]int
	idom     []int
	children [][]*Block
	pre      []int
	post     []int
}

// Dominators computes the dominator tree from the current terminators.
func (f *Func) Dominators() *DomTree {
	rpo := f.RPO()
	n := len(rpo)
	d := &DomTree{order: rpo, index: make(map[*Block]int, n), idom: make([]int, n), children: make([][]*Block, n), pre: make([]int, n), post: make([]int, n)}
	for i, b := range rpo {
		d.index[b] = i
		d.idom[i] = -1
	}
	if n == 0 {
		return d
	}
	preds := make([][]int, n)
	for i, b := range rpo {
		for _, e := range b.Term.Succs {
			if j, ok := d.index[e.To]; ok {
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
			k := d.index[kids[top.c]]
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
	_, ok := d.index[b]
	return ok
}

// Idom returns the immediate dominator; nil for the entry and unreachable blocks.
func (d *DomTree) Idom(b *Block) *Block {
	i, ok := d.index[b]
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
	ia, oka := d.index[a]
	ib, okb := d.index[b]
	if !oka || !okb {
		return false
	}
	return d.pre[ia] <= d.pre[ib] && d.post[ib] <= d.post[ia]
}

// Children returns the blocks immediately dominated by b, in reverse postorder.
func (d *DomTree) Children(b *Block) []*Block {
	i, ok := d.index[b]
	if !ok {
		return nil
	}
	return d.children[i]
}
