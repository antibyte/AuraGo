package opt

import (
	"strings"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// sraMaxWork bounds one run of sra: the blocks of the function times the candidate webs and
// field slots it works on. Candidate webs past the bound, in web order, stay as they are.
const sraMaxWork = 1 << 20

// sraWeb is one web: the TYPE references that copies and block params join (P5 Part 0 §17.5).
// on marks a candidate and failed a candidate that check rejected. idx numbers the candidates,
// base is the slot of field 0 (field k is slot base+k), and phis lists, per field, the blocks
// that get a param for it.
type sraWeb struct {
	heap    *ir.HeapType
	members []*ir.Value
	on      bool
	failed  bool
	idx     int
	base    int
	phis    [][]int
}

// sraPhi is a block param that sra adds for a field slot.
type sraPhi struct {
	slot int
	p    *ir.Value
}

// sraState is one run of sra over a function. A block is named by its position in blocks
// (pos), and preds lists its predecessors from the terminators, one entry per edge. webs holds
// the candidates, web maps every TYPE reference to its web, and slots maps every field slot to
// its web. merges lists, per block, the candidates whose objects meet there, and planned the
// slots that get a param there. tok and canon are the object tokens of check; phiAt and dead
// belong to the rewrite.
type sraState struct {
	f       *ir.Func
	dom     *ir.DomTree
	blocks  []*ir.Block
	pos     map[*ir.Block]int
	preds   [][]int
	uses    *analysis.UseTable
	webs    []*sraWeb
	web     map[*ir.Value]*sraWeb
	slots   []*sraWeb
	merges  [][]*sraWeb
	planned [][]int
	tok     int32
	canon   map[*ir.Value]int32
	phiAt   [][]sraPhi
	dead    map[*ir.Value]bool
}

// sra is scalar replacement of aggregates (P5b-2, P5 Part 0 §17.5): the fields of a TYPE value
// that does not escape become SSA values.
//
// A web is a set of references to one TYPE heap (an HStruct named "T_" plus the TYPE name)
// that copies and edge arguments join. It is a candidate when it holds a struct.new, its
// members are struct.new, copy and params of blocks other than the entry, and every use of a
// member is the object operand of a struct.get or struct.set, the operand of a copy, or an
// edge argument into a param of the same web. Every other use escapes the whole web: calls,
// stores into objects, arrays and globals, returns, casts, comparisons and null checks.
//
// One web may hold several objects (a struct.new in a loop, two struct.new values joined by a
// param). check gives every object a token and rejects a web unless every access and every
// edge argument refers to the object whose fields the rewrite tracks, and every read field
// has a value (change request G-2). The rewrite keeps each field in an SSA variable: a
// struct.new sets all fields from its operands, a struct.set sets one, a struct.get reads the
// current value. Field params go on the iterated dominance frontiers where the field is live
// (pruned SSA, as promote's place), and a dominator walk renames them (as promote's rename).
// The struct.new, struct.get, struct.set and copy values of the web and its params go away.
//
// When the function has a TYPE struct.new, unreachable blocks are removed first, so that every
// edge into a new param comes from a block the walks visit. A TYPE value stored in another one
// escapes while it is stored; once sra has replaced the outer value, a later fixpoint round
// may replace the inner one.
func sra(pc *passCtx, f *ir.Func) bool {
	if !sraHasNew(f) {
		return false
	}
	changed := false
	if len(f.RPO()) != len(f.Blocks) {
		f.RemoveUnreachable()
		changed = true
	}
	s := &sraState{f: f, blocks: f.Blocks, pos: make(map[*ir.Block]int, len(f.Blocks)), web: map[*ir.Value]*sraWeb{}, canon: map[*ir.Value]int32{}}
	for i, b := range s.blocks {
		s.pos[b] = i
	}
	s.uses = analysis.NewUseTable(f)
	if !s.pick(s.findWebs()) {
		return changed
	}
	s.preds = make([][]int, len(s.blocks))
	for i, b := range s.blocks {
		for _, e := range b.Term.Succs {
			j := s.pos[e.To]
			s.preds[j] = append(s.preds[j], i)
		}
	}
	s.dom = f.Dominators()
	s.place(analysis.Frontiers(f, s.dom))
	s.check(s.blocks[0], make([]int32, len(s.webs)), make([]bool, len(s.slots)))
	return s.rewrite() || changed
}

// sraHasNew reports whether f allocates a TYPE value.
func sraHasNew(f *ir.Func) bool {
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpStructNew && sraTypeHeap(v.Type) != nil {
				return true
			}
		}
	}
	return false
}

// sraTypeHeap returns the TYPE or array-header heap t refers to: an HStruct whose name starts
// with "T_" (lower/structs.go declareStructs) or an HArray header. It returns nil for class,
// closure, cell, frame, builder and data heaps.
func sraTypeHeap(t ir.Type) *ir.HeapType {
	if t.Kind != ir.KRef || t.Heap == nil {
		return nil
	}
	if t.Heap.Kind == ir.HArray || (t.Heap.Kind == ir.HStruct && strings.HasPrefix(t.Heap.Name, "T_")) {
		return t.Heap
	}
	return nil
}

// findWebs groups the TYPE references of f into webs with a union-find over slice indices: a
// copy joins its operand, an edge argument joins the param it feeds. Webs come in the order of
// their first member (blocks in order, params before values) and are entered in s.web.
func (s *sraState) findWebs() []*sraWeb {
	var refs []*ir.Value
	index := map[*ir.Value]int{}
	add := func(v *ir.Value) {
		if sraTypeHeap(v.Type) != nil {
			index[v] = len(refs)
			refs = append(refs, v)
		}
	}
	for _, b := range s.blocks {
		for _, p := range b.Params {
			add(p)
		}
		for _, v := range b.Values {
			add(v)
		}
	}
	parent := make([]int, len(refs))
	for i := range parent {
		parent[i] = i
	}
	find := func(i int) int {
		for parent[i] != i {
			parent[i] = parent[parent[i]]
			i = parent[i]
		}
		return i
	}
	union := func(x, y *ir.Value) {
		i, okx := index[x]
		j, oky := index[y]
		if !okx || !oky {
			return
		}
		i, j = find(i), find(j)
		if i > j {
			i, j = j, i
		}
		parent[j] = i
	}
	for _, b := range s.blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCopy && len(v.Args) == 1 {
				union(v, v.Args[0])
			}
		}
		for _, e := range b.Term.Succs {
			for k, a := range e.Args {
				if k < len(e.To.Params) {
					union(a, e.To.Params[k])
				}
			}
		}
	}
	var webs []*sraWeb
	byRoot := make([]*sraWeb, len(refs))
	for i, v := range refs {
		r := find(i)
		w := byRoot[r]
		if w == nil {
			w = &sraWeb{heap: v.Type.Heap}
			byRoot[r] = w
			webs = append(webs, w)
		}
		w.members = append(w.members, v)
		s.web[v] = w
	}
	return webs
}

// pick marks the local webs as candidates, in web order, until the work bound would be
// exceeded; it numbers them and gives their fields slots. It reports whether there is one.
func (s *sraState) pick(webs []*sraWeb) bool {
	work := 0
	for _, w := range webs {
		if !s.local(w) {
			continue
		}
		work += (1 + len(w.heap.Fields)) * len(s.blocks)
		if work > sraMaxWork {
			break
		}
		w.on, w.idx, w.base = true, len(s.webs), len(s.slots)
		w.phis = make([][]int, len(w.heap.Fields))
		for range w.heap.Fields {
			s.slots = append(s.slots, w)
		}
		s.webs = append(s.webs, w)
	}
	return len(s.webs) > 0
}

// local reports whether w may be replaced (§17.5): it holds a struct.new, its members are
// struct.new, copy and params of blocks other than the entry, all of one heap, and every use
// of a member stays in the web (inWeb). A member of any other kind (an entry param, a call
// result, a load, a cast, a null) or any other use escapes the whole web.
func (s *sraState) local(w *sraWeb) bool {
	entry := s.blocks[0]
	hasNew := false
	for _, m := range w.members {
		switch {
		case m.Type.Heap != w.heap:
			return false
		case m.Op == ir.OpStructNew:
			hasNew = true
		case m.Op == ir.OpCopy:
		case m.Op == ir.OpParam && m.Block != entry:
		default:
			return false
		}
		for _, u := range s.uses.Of(m) {
			if !s.inWeb(w, u) {
				return false
			}
		}
	}
	return hasNew
}

// inWeb reports whether use u of a member of w keeps the object inside w: the object operand
// of a struct.get or struct.set of w's heap, the operand of a copy, or an edge argument into a
// param of w. Storing a member with struct.set (Args[1]) escapes (change request G-1).
func (s *sraState) inWeb(w *sraWeb, u analysis.Use) bool {
	switch u.Kind {
	case analysis.UseArg:
		switch x := u.User; x.Op {
		case ir.OpCopy:
			return true
		case ir.OpStructGet, ir.OpStructSet:
			return u.Index == 0 && x.Heap == w.heap
		}
	case analysis.UseEdge:
		e := u.Block.Term.Succs[u.Succ]
		return u.Index < len(e.To.Params) && s.web[e.To.Params[u.Index]] == w
	}
	return false
}

// cand returns the web of v when it is a candidate, else nil.
func (s *sraState) cand(v *ir.Value) *sraWeb {
	if w := s.web[v]; w != nil && w.on {
		return w
	}
	return nil
}

// place plans the field params (pruned SSA, as promote's place): at the iterated dominance
// frontier of the blocks that define a field (a struct.new of the web, a struct.set of the
// field), where the field is live on entry. Liveness follows the terminator preds. It also
// lists the merge blocks of every candidate, the iterated dominance frontier of its struct.new
// blocks, where check starts a new object token.
func (s *sraState) place(df map[*ir.Block][]*ir.Block) {
	nb := len(s.blocks)
	def := make([][]bool, len(s.slots))
	live := make([][]bool, len(s.slots))
	defs := make([][]int, len(s.slots))
	work := make([][]int, len(s.slots))
	news := make([][]int, len(s.webs))
	for k := range s.slots {
		def[k], live[k] = make([]bool, nb), make([]bool, nb)
	}
	mark := func(k, i int) {
		if !def[k][i] {
			def[k][i] = true
			defs[k] = append(defs[k], i)
		}
	}
	for i, b := range s.blocks {
		for _, v := range b.Values {
			switch v.Op {
			case ir.OpStructNew:
				w := s.cand(v)
				if w == nil {
					break
				}
				if nl := news[w.idx]; len(nl) == 0 || nl[len(nl)-1] != i {
					news[w.idx] = append(nl, i)
				}
				for k := range w.heap.Fields {
					mark(w.base+k, i)
				}
			case ir.OpStructGet, ir.OpStructSet:
				w := s.cand(v.Args[0])
				if w == nil {
					break
				}
				k := w.base + int(v.AuxInt)
				if v.Op == ir.OpStructSet {
					mark(k, i)
				} else if !def[k][i] && !live[k][i] {
					live[k][i] = true
					work[k] = append(work[k], i)
				}
			}
		}
	}
	s.planned = make([][]int, nb)
	for k, w := range s.slots {
		wl := work[k]
		for len(wl) > 0 {
			i := wl[len(wl)-1]
			wl = wl[:len(wl)-1]
			for _, p := range s.preds[i] {
				if !live[k][p] && !def[k][p] {
					live[k][p] = true
					wl = append(wl, p)
				}
			}
		}
		for _, i := range s.frontier(df, defs[k], live[k]) {
			s.planned[i] = append(s.planned[i], k)
			w.phis[k-w.base] = append(w.phis[k-w.base], i)
		}
	}
	s.merges = make([][]*sraWeb, nb)
	for _, w := range s.webs {
		for _, i := range s.frontier(df, news[w.idx], nil) {
			s.merges[i] = append(s.merges[i], w)
		}
	}
}

// frontier returns the iterated dominance frontier of the blocks in from, in work-list order.
// With live set it keeps, and goes on from, only the blocks where live is true.
func (s *sraState) frontier(df map[*ir.Block][]*ir.Block, from []int, live []bool) []int {
	var out []int
	placed := make([]bool, len(s.blocks))
	queued := make([]bool, len(s.blocks))
	q := append([]int(nil), from...)
	for _, i := range q {
		queued[i] = true
	}
	for len(q) > 0 {
		i := q[len(q)-1]
		q = q[:len(q)-1]
		for _, y := range df[s.blocks[i]] {
			j := s.pos[y]
			if placed[j] || (live != nil && !live[j]) {
				continue
			}
			placed[j] = true
			out = append(out, j)
			if !queued[j] {
				queued[j] = true
				q = append(q, j)
			}
		}
	}
	return out
}

// check walks the dominator tree from b and fails every candidate the rewrite would get wrong
// (change request G-2). A web can hold several objects, so check names them: a struct.new
// starts a new object token, and so does a merge block of the web, for the objects its params
// receive. in holds, per candidate, the token whose fields the rewrite tracks at the start of b
// (0: no object yet), and inDef whether each slot has a value; b works on copies. A param takes
// the token of its block, a copy the token of its operand. Every struct.get, struct.set and
// edge argument must refer to the tracked object; every struct.get must read a slot that has a
// value, and so must every edge into a planned field param.
func (s *sraState) check(b *ir.Block, in []int32, inDef []bool) {
	id := append([]int32(nil), in...)
	def := append([]bool(nil), inDef...)
	i := s.pos[b]
	for _, w := range s.merges[i] {
		s.tok++
		id[w.idx] = s.tok
	}
	for _, p := range b.Params {
		if w := s.cand(p); w != nil {
			s.canon[p] = id[w.idx]
		}
	}
	for _, k := range s.planned[i] {
		def[k] = true
	}
	for _, v := range b.Values {
		switch v.Op {
		case ir.OpStructNew:
			if w := s.cand(v); w != nil {
				s.tok++
				id[w.idx], s.canon[v] = s.tok, s.tok
				for k := range w.heap.Fields {
					def[w.base+k] = true
				}
			}
		case ir.OpCopy:
			if s.cand(v) != nil {
				s.canon[v] = s.canon[v.Args[0]]
			}
		case ir.OpStructGet, ir.OpStructSet:
			w := s.cand(v.Args[0])
			if w == nil {
				break
			}
			k := w.base + int(v.AuxInt)
			if !s.current(w, id, v.Args[0]) || (v.Op == ir.OpStructGet && !def[k]) {
				w.failed = true
			}
			if v.Op == ir.OpStructSet {
				def[k] = true
			}
		}
	}
	for _, e := range b.Term.Succs {
		for _, a := range e.Args {
			if w := s.cand(a); w != nil && !s.current(w, id, a) {
				w.failed = true
			}
		}
		for _, k := range s.planned[s.pos[e.To]] {
			if !def[k] {
				s.slots[k].failed = true
			}
		}
	}
	for _, c := range s.dom.Children(b) {
		s.check(c, id, def)
	}
}

// current reports whether r, a member of w, refers to the object whose fields the rewrite
// tracks under the tokens id.
func (s *sraState) current(w *sraWeb, id []int32, r *ir.Value) bool {
	return id[w.idx] != 0 && s.canon[r] == id[w.idx]
}

// rewrite replaces the candidates that passed check: it adds their field params, renames
// (rename), drops their struct.new, struct.get, struct.set and copy values and removes their
// params with the matching edge arguments. It reports whether a web was replaced.
func (s *sraState) rewrite() bool {
	s.phiAt = make([][]sraPhi, len(s.blocks))
	some := false
	for _, w := range s.webs {
		if w.failed {
			continue
		}
		some = true
		for k, blocks := range w.phis {
			slot := w.base + k
			for _, i := range blocks {
				s.phiAt[i] = append(s.phiAt[i], sraPhi{slot: slot, p: s.blocks[i].AddParam(w.heap.Fields[k].Type)})
			}
		}
	}
	if !some {
		return false
	}
	s.dead = map[*ir.Value]bool{}
	s.rename(s.blocks[0], make([]*ir.Value, len(s.slots)))
	in := incoming(s.f)
	for _, b := range s.blocks {
		filterValues(b, func(v *ir.Value) bool { return !s.dead[v] })
		for k := len(b.Params) - 1; k >= 0; k-- {
			if s.done(b.Params[k]) != nil {
				removeParam(b, k, in[b])
			}
		}
	}
	return true
}

// rename walks the dominator tree from b, as promote's rename. in holds the value of every
// slot at the end of b's immediate dominator; b works on its own copy. A struct.new sets the
// slots of its web from its operands, a struct.set sets one slot, a struct.get is replaced by
// the slot's value, and every edge into a block with field params passes the slot values.
func (s *sraState) rename(b *ir.Block, in []*ir.Value) {
	cur := append([]*ir.Value(nil), in...)
	for _, ph := range s.phiAt[s.pos[b]] {
		cur[ph.slot] = ph.p
	}
	for _, v := range b.Values {
		switch v.Op {
		case ir.OpStructNew:
			if w := s.done(v); w != nil {
				for k, a := range v.Args {
					cur[w.base+k] = a
				}
				s.dead[v] = true
			}
		case ir.OpCopy:
			if s.done(v) != nil {
				s.dead[v] = true
			}
		case ir.OpStructGet:
			if w := s.done(v.Args[0]); w != nil {
				s.uses.Replace(v, cur[w.base+int(v.AuxInt)])
				s.dead[v] = true
			}
		case ir.OpStructSet:
			if w := s.done(v.Args[0]); w != nil {
				cur[w.base+int(v.AuxInt)] = v.Args[1]
				s.dead[v] = true
			}
		}
	}
	for j := range b.Term.Succs {
		e := &b.Term.Succs[j]
		for _, ph := range s.phiAt[s.pos[e.To]] {
			e.Args = append(e.Args, cur[ph.slot])
		}
	}
	for _, c := range s.dom.Children(b) {
		s.rename(c, cur)
	}
}

// done returns the web of v when the rewrite replaces it, else nil.
func (s *sraState) done(v *ir.Value) *sraWeb {
	if w := s.cand(v); w != nil && !w.failed {
		return w
	}
	return nil
}
