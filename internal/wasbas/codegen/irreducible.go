package codegen

import "aurago/internal/wasbas/ir"

// regionInfo describes one single-entry region: its own RPO, dominator tree,
// merge nodes (two or more forward in-edges) and loop headers.
type regionInfo struct {
	entry *ir.Block
	order []*ir.Block
	rpo   map[*ir.Block]int
	idom  map[*ir.Block]*ir.Block
	kids  map[*ir.Block][]*ir.Block
	merge map[*ir.Block]bool
	loop  map[*ir.Block]bool
}

// regionPlan maps every reachable block to its region entry; entries are listed
// by region number (entry 0, fixed[k] = 1 + k, then function RPO).
type regionPlan struct {
	region  map[*ir.Block]*ir.Block
	entries []*ir.Block
	num     map[*ir.Block]int
	infos   map[*ir.Block]*regionInfo
}

// planRegions splits f into single-entry reducible regions.
func planRegions(f *ir.Func, fixed []*ir.Block) *regionPlan {
	rpo := f.RPO()
	isEntry := map[*ir.Block]bool{rpo[0]: true}
	for _, b := range fixed {
		isEntry[b] = true
	}
	preds := map[*ir.Block][]*ir.Block{}
	for _, b := range rpo {
		for _, e := range b.Term.Succs {
			preds[e.To] = append(preds[e.To], b)
		}
	}
	for {
		region, conflict := assignRegions(rpo, preds, isEntry)
		if conflict != nil {
			isEntry[conflict] = true
			continue
		}
		infos := map[*ir.Block]*regionInfo{}
		split := false
		for _, e := range rpo {
			if !isEntry[e] {
				continue
			}
			ri, ok := analyzeRegion(e, region)
			if !ok {
				for b, r := range region {
					if r == e {
						isEntry[b] = true
					}
				}
				split = true
				break
			}
			infos[e] = ri
		}
		if split {
			continue
		}
		p := &regionPlan{region: region, num: map[*ir.Block]int{}, infos: infos}
		add := func(b *ir.Block) {
			if _, ok := p.num[b]; !ok {
				p.num[b] = len(p.entries)
				p.entries = append(p.entries, b)
			}
		}
		add(rpo[0])
		for _, b := range fixed {
			add(b)
		}
		for _, b := range rpo {
			if isEntry[b] {
				add(b)
			}
		}
		return p
	}
}

// assignRegions gives every non-entry block the region of its predecessors.
// It returns the first block whose predecessors lie in different regions.
func assignRegions(rpo []*ir.Block, preds map[*ir.Block][]*ir.Block, isEntry map[*ir.Block]bool) (map[*ir.Block]*ir.Block, *ir.Block) {
	region := map[*ir.Block]*ir.Block{}
	for _, b := range rpo {
		if isEntry[b] {
			region[b] = b
			continue
		}
		for _, p := range preds[b] {
			r, ok := region[p]
			if !ok {
				continue
			}
			if cur, ok := region[b]; ok && cur != r {
				return nil, b
			}
			region[b] = r
		}
	}
	for _, b := range rpo {
		if isEntry[b] {
			continue
		}
		for _, p := range preds[b] {
			if region[p] != region[b] {
				return nil, b
			}
		}
	}
	return region, nil
}

func intersect(idom []int, a, b int) int {
	for a != b {
		for a > b {
			a = idom[a]
		}
		for b > a {
			b = idom[b]
		}
	}
	return a
}

// analyzeRegion computes the region's RPO, dominators, merge nodes and loop
// headers. It reports false if the region is irreducible.
func analyzeRegion(e *ir.Block, region map[*ir.Block]*ir.Block) (*regionInfo, bool) {
	ri := &regionInfo{entry: e, rpo: map[*ir.Block]int{}, idom: map[*ir.Block]*ir.Block{}, kids: map[*ir.Block][]*ir.Block{},
		merge: map[*ir.Block]bool{}, loop: map[*ir.Block]bool{}}
	in := func(b *ir.Block) bool { return region[b] == e }
	type frame struct {
		b *ir.Block
		i int
	}
	seen := map[*ir.Block]bool{e: true}
	stack := []frame{{e, 0}}
	var post []*ir.Block
	for len(stack) > 0 {
		top := &stack[len(stack)-1]
		if top.i < len(top.b.Term.Succs) {
			s := top.b.Term.Succs[top.i].To
			top.i++
			if in(s) && !seen[s] {
				seen[s] = true
				stack = append(stack, frame{s, 0})
			}
			continue
		}
		post = append(post, top.b)
		stack = stack[:len(stack)-1]
	}
	for i := len(post) - 1; i >= 0; i-- {
		ri.rpo[post[i]] = len(ri.order)
		ri.order = append(ri.order, post[i])
	}
	preds := map[*ir.Block][]*ir.Block{}
	for _, b := range ri.order {
		for _, ed := range b.Term.Succs {
			if in(ed.To) {
				preds[ed.To] = append(preds[ed.To], b)
			}
		}
	}
	n := len(ri.order)
	idom := make([]int, n)
	for i := range idom {
		idom[i] = -1
	}
	idom[0] = 0
	for changed := true; changed; {
		changed = false
		for i := 1; i < n; i++ {
			nd := -1
			for _, p := range preds[ri.order[i]] {
				j := ri.rpo[p]
				if idom[j] < 0 {
					continue
				}
				if nd < 0 {
					nd = j
				} else {
					nd = intersect(idom, j, nd)
				}
			}
			if nd != idom[i] {
				idom[i] = nd
				changed = true
			}
		}
	}
	for i := 1; i < n; i++ {
		b, p := ri.order[i], ri.order[idom[i]]
		ri.idom[b] = p
		ri.kids[p] = append(ri.kids[p], b)
	}
	reducible := true
	for i, b := range ri.order {
		fwd := 0
		for _, p := range preds[b] {
			j := ri.rpo[p]
			if j < i {
				fwd++
				continue
			}
			ri.loop[b] = true
			k := j
			for k != i && k != 0 {
				k = idom[k]
			}
			if k != i {
				reducible = false
			}
		}
		ri.merge[b] = fwd >= 2
	}
	return ri, reducible
}
