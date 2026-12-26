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
	n := len(rpo)
	nb := f.NextBlockID()
	pos := make([]int, nb)
	for i := range pos {
		pos[i] = -1
	}
	var posExtra map[*ir.Block]int
	for i, b := range rpo {
		if uint(b.ID) < uint(nb) && pos[b.ID] < 0 {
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
			if p := pos[b.ID]; p >= 0 && rpo[p] == b {
				return p
			}
		}
		if posExtra != nil {
			if p, ok := posExtra[b]; ok {
				return p
			}
		}
		return -1
	}
	isEntry := make([]bool, n)
	isEntry[0] = true
	for _, b := range fixed {
		if i := posOf(b); i >= 0 {
			isEntry[i] = true
		}
	}
	counts := make([]int, n)
	totalPreds := 0
	for _, b := range rpo {
		for _, e := range b.Term.Succs {
			if j := posOf(e.To); j >= 0 {
				counts[j]++
				totalPreds++
			}
		}
	}
	predData := make([]int, totalPreds)
	preds := make([][]int, n)
	off := 0
	for i, c := range counts {
		if c > 0 {
			preds[i] = predData[off : off : off+c]
			off += c
		}
	}
	for i, b := range rpo {
		for _, e := range b.Term.Succs {
			if j := posOf(e.To); j >= 0 {
				preds[j] = append(preds[j], i)
			}
		}
	}
	for {
		region, conflicts := assignRegions(n, preds, isEntry)
		if conflicts > 0 {
			continue
		}
		infos := make(map[*ir.Block]*regionInfo, n)
		split := false
		for i, e := range rpo {
			if !isEntry[i] {
				continue
			}
			ri, ok := analyzeRegion(e, i, region, posOf)
			if !ok {
				for j, r := range region {
					if r == i {
						isEntry[j] = true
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
		regMap := make(map[*ir.Block]*ir.Block, n)
		for i, b := range rpo {
			regMap[b] = rpo[region[i]]
		}
		p := &regionPlan{region: regMap, num: make(map[*ir.Block]int, len(fixed)+4), infos: infos}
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
		for i, b := range rpo {
			if isEntry[i] {
				add(b)
			}
		}
		return p
	}
}

// assignRegions gives every non-entry block the region of its predecessors.
// It marks every conflicting block as a new region entry in a single pass and
// returns the number of new entries added.
func assignRegions(n int, preds [][]int, isEntry []bool) ([]int, int) {
	region := make([]int, n)
	for i := range region {
		region[i] = -1
	}
	conflicts := 0
	for i := 0; i < n; i++ {
		if isEntry[i] {
			region[i] = i
			continue
		}
		for _, p := range preds[i] {
			r := region[p]
			if r < 0 {
				continue
			}
			if cur := region[i]; cur >= 0 && cur != r {
				isEntry[i] = true
				region[i] = i
				conflicts++
				break
			}
			region[i] = r
		}
	}
	for i := 0; i < n; i++ {
		if isEntry[i] {
			continue
		}
		for _, p := range preds[i] {
			if region[p] != region[i] {
				isEntry[i] = true
				conflicts++
				break
			}
		}
	}
	return region, conflicts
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
func analyzeRegion(e *ir.Block, eIdx int, region []int, posOf func(*ir.Block) int) (*regionInfo, bool) {
	single := true
	selfLoop := false
	for _, ed := range e.Term.Succs {
		j := posOf(ed.To)
		if j < 0 || region[j] != eIdx {
			continue
		}
		if ed.To == e {
			selfLoop = true
		} else {
			single = false
			break
		}
	}
	if single {
		ri := &regionInfo{
			entry: e,
			order: []*ir.Block{e},
			rpo:   map[*ir.Block]int{e: 0},
		}
		if selfLoop {
			ri.loop = map[*ir.Block]bool{e: true}
		}
		return ri, true
	}
	ri := &regionInfo{entry: e, rpo: map[*ir.Block]int{}, idom: map[*ir.Block]*ir.Block{}, kids: map[*ir.Block][]*ir.Block{},
		merge: map[*ir.Block]bool{}, loop: map[*ir.Block]bool{}}
	in := func(b *ir.Block) bool {
		j := posOf(b)
		return j >= 0 && region[j] == eIdx
	}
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
	n := len(post)
	ri.order = make([]*ir.Block, n)
	for i := 0; i < n; i++ {
		b := post[n-1-i]
		ri.rpo[b] = i
		ri.order[i] = b
	}
	preds := make([][]int, n)
	for i, b := range ri.order {
		for _, ed := range b.Term.Succs {
			if in(ed.To) {
				j := ri.rpo[ed.To]
				preds[j] = append(preds[j], i)
			}
		}
	}
	idom := make([]int, n)
	for i := range idom {
		idom[i] = -1
	}
	idom[0] = 0
	for changed := true; changed; {
		changed = false
		for i := 1; i < n; i++ {
			nd := -1
			for _, j := range preds[i] {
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
		for _, j := range preds[i] {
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
