package analysis

import (
	"math"
	"slices"

	"aurago/internal/wasbas/ir"
)

// ArrayBound describes the immutable constant bounds of an array header.
// Fields[k-1] holds the constant i32 value for header field k (lb0, len0, lb1, len1, ...).
// DataLen holds the exact backing-store length when field 0 (data) is never replaced via
// OpStructSet and matches the OpDataNew allocation; otherwise it is -1.
type ArrayBound struct {
	Heap    *ir.HeapType
	Fields  []int32
	DataLen int32
}

// Equal reports whether b and o describe the same heap type, bounds and backing-store length.
func (b *ArrayBound) Equal(o *ArrayBound) bool {
	if b == o {
		return true
	}
	if b == nil || o == nil || b.Heap != o.Heap || b.DataLen != o.DataLen {
		return false
	}
	return slices.Equal(b.Fields, o.Fields)
}

// ArrayBoundsInfo holds interprocedural constant array-header facts for a module.
type ArrayBoundsInfo struct {
	Globals       map[*ir.Global]*ArrayBound
	Params        map[*ir.Value]*ArrayBound
	boundsWritten map[*ir.HeapType]bool
	dataWritten   map[*ir.HeapType]bool
}

// Same reports whether ab and o contain identical global and parameter bound facts.
func (ab *ArrayBoundsInfo) Same(o *ArrayBoundsInfo) bool {
	if ab == o {
		return true
	}
	if ab == nil || o == nil || len(ab.Globals) != len(o.Globals) || len(ab.Params) != len(o.Params) {
		return false
	}
	for g, b := range ab.Globals {
		if !b.Equal(o.Globals[g]) {
			return false
		}
	}
	for p, b := range ab.Params {
		if !b.Equal(o.Params[p]) {
			return false
		}
	}
	return true
}

// BoundOf returns the immutable constant bounds known for array header reference arr, or nil.
func (ab *ArrayBoundsInfo) BoundOf(arr *ir.Value) *ArrayBound {
	if ab == nil || arr == nil {
		return nil
	}
	arr = stripCopies(arr)
	switch arr.Op {
	case ir.OpGlobalGet:
		return ab.Globals[arr.Global]
	case ir.OpParam:
		return ab.Params[arr]
	case ir.OpStructNew:
		if arr.Heap != nil && arr.Heap.Kind == ir.HArray && !ab.boundsWritten[arr.Heap] {
			return extractStructNewBounds(arr, ab.dataWritten[arr.Heap])
		}
	}
	return nil
}

// DataLenOf returns the exact constant element count of backing-store ref data, or -1.
func (ab *ArrayBoundsInfo) DataLenOf(data *ir.Value) int32 {
	if ab == nil || data == nil {
		return -1
	}
	data = stripCopies(data)
	if data.Op == ir.OpStructGet && data.AuxInt == 0 && data.Heap != nil && data.Heap.Kind == ir.HArray && len(data.Args) == 1 {
		if b := ab.BoundOf(data.Args[0]); b != nil && b.DataLen >= 0 {
			return b.DataLen
		}
	}
	return -1
}

// AnalyzeArrayBounds derives constant bounds for module-global arrays initialized once in
// m.Entry before any observer, and propagates uniform constant bounds to non-recursive user
// function parameters across all direct call sites.
func AnalyzeArrayBounds(m *ir.Module, e *Effects) *ArrayBoundsInfo {
	ab := &ArrayBoundsInfo{
		Globals:       map[*ir.Global]*ArrayBound{},
		Params:        map[*ir.Value]*ArrayBound{},
		boundsWritten: map[*ir.HeapType]bool{},
		dataWritten:   map[*ir.HeapType]bool{},
	}
	if m == nil || e == nil {
		return ab
	}
	hasArray := false
	for _, h := range m.Types {
		if h != nil && h.Kind == ir.HArray {
			hasArray = true
			break
		}
	}
	if !hasArray {
		return ab
	}
	funcs := make([]*ir.Func, 0, len(m.Funcs)+2)
	funcs = append(funcs, m.Funcs...)
	if _, listed := e.calls.posOf[m.QBFlush]; m.QBFlush != nil && !listed {
		funcs = append(funcs, m.QBFlush)
	}
	if _, listed := e.calls.posOf[m.ParRoot()]; m.ParRoot() != nil && !listed {
		funcs = append(funcs, m.ParRoot())
	}

	setOutsideEntry := map[*ir.Global]bool{}
	ineligible := map[*ir.Func]bool{}
	for _, f := range funcs {
		_, inGraph := e.calls.posOf[f]
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				switch v.Op {
				case ir.OpStructSet:
					if v.Heap != nil && v.Heap.Kind == ir.HArray {
						if v.AuxInt == 0 {
							ab.dataWritten[v.Heap] = true
						} else if v.AuxInt >= 1 {
							ab.boundsWritten[v.Heap] = true
						}
					}
				case ir.OpGlobalSet:
					if f != m.Entry && v.Global != nil {
						setOutsideEntry[v.Global] = true
					}
				case ir.OpCall:
					if !inGraph && v.Func != nil {
						ineligible[v.Func] = true
					}
				}
			}
		}
	}

	readInPar := map[*ir.Global]bool{}
	if pr := m.ParRoot(); pr != nil {
		parReach := reachableFuncs(e.calls, pr)
		for _, f := range parReach {
			for _, b := range f.Blocks {
				for _, v := range b.Values {
					if v.Op == ir.OpGlobalGet && v.Global != nil {
						readInPar[v.Global] = true
					}
				}
			}
		}
		if _, listed := e.calls.posOf[pr]; !listed {
			for _, b := range pr.Blocks {
				for _, v := range b.Values {
					if v.Op == ir.OpGlobalGet && v.Global != nil {
						readInPar[v.Global] = true
					}
				}
			}
		}
	}

	analyzeGlobalArrayBounds(m, e, ab, setOutsideEntry, readInPar)
	analyzeParamArrayBounds(m, e, ab, ineligible)
	return ab
}

func reachableFuncs(cg *CallGraph, root *ir.Func) []*ir.Func {
	idx, ok := cg.posOf[root]
	if !ok {
		return nil
	}
	byIdx := make([]*ir.Func, len(cg.posOf))
	for f, i := range cg.posOf {
		byIdx[i] = f
	}
	seen := map[int]bool{idx: true}
	work := []int{idx}
	var out []*ir.Func
	for len(work) > 0 {
		cur := work[len(work)-1]
		work = work[:len(work)-1]
		out = append(out, byIdx[cur])
		for _, nxt := range cg.edges[cur] {
			if !seen[nxt] {
				seen[nxt] = true
				work = append(work, nxt)
			}
		}
	}
	return out
}

func analyzeGlobalArrayBounds(m *ir.Module, e *Effects, ab *ArrayBoundsInfo, setOutsideEntry, readInPar map[*ir.Global]bool) {
	if m.Entry == nil || len(m.Entry.Blocks) == 0 {
		return
	}
	fo := Loops(m.Entry)
	if fo.Irreducible {
		return
	}
	entry := m.Entry.Entry()
	for _, b := range m.Entry.Blocks {
		for _, succ := range b.Term.Succs {
			if succ.To == entry {
				return
			}
		}
	}
	valPos := map[*ir.Value]int{}
	entrySets := map[*ir.Global][]*ir.Value{}
	for _, b := range m.Entry.Blocks {
		for i, v := range b.Values {
			valPos[v] = i
			if v.Op == ir.OpGlobalSet && v.Global != nil {
				entrySets[v.Global] = append(entrySets[v.Global], v)
			}
		}
	}
	rpo := m.Entry.RPO()
	strictlyAfter := func(init, obs *ir.Value) bool {
		if obs.Block == init.Block {
			return valPos[obs] > valPos[init]
		}
		return fo.Dom.Dominates(init.Block, obs.Block)
	}
	for _, g := range m.Globals {
		if !isArrayRef(g.Type) || ab.boundsWritten[g.Type.Heap] || setOutsideEntry[g] || readInPar[g] {
			continue
		}
		if m.QBFlush != nil && e.Func(m.QBFlush).Reads.Has(Class{Kind: ClassGlobal, Global: g}) {
			continue
		}
		sets := entrySets[g]
		var initSet *ir.Value
		switch len(sets) {
		case 1:
			initSet = sets[0]
		case 2:
			s0, s1 := sets[0], sets[1]
			if s0.Block == entry && s1.Block == entry {
				if valPos[s0] < valPos[s1] {
					initSet = s1
				} else {
					initSet = s0
				}
			} else if s0.Block == entry {
				initSet = s1
			} else if s1.Block == entry {
				initSet = s0
			} else {
				continue
			}
		default:
			continue
		}
		if initSet.Block == nil || !fo.Dom.Dominates(entry, initSet.Block) || fo.Innermost(initSet.Block) != nil {
			continue
		}
		bound := extractStructNewBounds(initSet.Args[0], ab.dataWritten[g.Type.Heap])
		if bound == nil {
			continue
		}
		cls := Class{Kind: ClassGlobal, Global: g}
		ok := true
		for _, b := range rpo {
			for _, v := range b.Values {
				var observes bool
				switch v.Op {
				case ir.OpGlobalGet:
					observes = v.Global == g
				case ir.OpCall:
					observes = v.Func == nil || e.Func(v.Func).Reads.Has(cls)
				case ir.OpCallHost:
					observes = true
				}
				if observes && !strictlyAfter(initSet, v) {
					ok = false
					break
				}
			}
			if !ok {
				break
			}
		}
		if ok {
			ab.Globals[g] = bound
		}
	}
}

func analyzeParamArrayBounds(m *ir.Module, e *Effects, ab *ArrayBoundsInfo, ineligible map[*ir.Func]bool) {
	cg := e.calls
	eligible := func(g *ir.Func) bool {
		return g != nil && g.Kind == ir.FuncUser && !cg.Recursive[g] && !ineligible[g] &&
			g != m.Entry && g != m.QBFlush && g != m.ParRoot() && len(g.Blocks) > 0 && cg.Sites[g] > 0
	}
	hasArrayParam := false
	for _, f := range m.Funcs {
		if !eligible(f) {
			continue
		}
		for _, p := range f.Params {
			if isArrayRef(p) && !ab.boundsWritten[p.Heap] {
				hasArrayParam = true
				break
			}
		}
		if hasArrayParam {
			break
		}
	}
	if !hasArrayParam {
		return
	}
	paramState := map[*ir.Value]uint8{} // 0=top, 1=known, 2=bottom
	paramBound := map[*ir.Value]*ArrayBound{}
	meetParam := func(p *ir.Value, b *ArrayBound) {
		if b == nil {
			paramState[p] = 2
			paramBound[p] = nil
			return
		}
		switch paramState[p] {
		case 0:
			paramState[p] = 1
			paramBound[p] = b
		case 1:
			if !paramBound[p].Equal(b) {
				paramState[p] = 2
				paramBound[p] = nil
			}
		}
	}

	// SCCs are ordered callees-first; reverse order visits callers before callees.
	for i := len(cg.SCCs) - 1; i >= 0; i-- {
		for _, f := range cg.SCCs[i] {
			if len(f.Blocks) == 0 {
				continue
			}
			if eligible(f) {
				for _, p := range f.Entry().Params {
					if paramState[p] == 1 && paramBound[p] != nil {
						ab.Params[p] = paramBound[p]
					}
				}
			}
			rpo := f.RPO()
			preds := termPreds(rpo)
			visited := make(map[*ir.Block]bool, len(rpo))
			valBound := map[*ir.Value]*ArrayBound{}
			for _, b := range rpo {
				if b == f.Entry() {
					for _, p := range b.Params {
						if bound := ab.Params[p]; bound != nil {
							valBound[p] = bound
						}
					}
				} else {
					for k, p := range b.Params {
						if !isArrayRef(p.Type) || ab.boundsWritten[p.Type.Heap] {
							continue
						}
						if bound := meetBlockParam(b, k, p, preds[b], visited, valBound); bound != nil {
							valBound[p] = bound
						}
					}
				}
				visited[b] = true
				for _, v := range b.Values {
					switch v.Op {
					case ir.OpCopy:
						if len(v.Args) == 1 {
							if bound := valBound[v.Args[0]]; bound != nil {
								valBound[v] = bound
							}
						}
					case ir.OpGlobalGet:
						if bound := ab.Globals[v.Global]; bound != nil {
							valBound[v] = bound
						}
					case ir.OpStructNew:
						if v.Heap != nil && v.Heap.Kind == ir.HArray && !ab.boundsWritten[v.Heap] {
							if bound := extractStructNewBounds(v, ab.dataWritten[v.Heap]); bound != nil {
								valBound[v] = bound
							}
						}
					case ir.OpCall:
						g := v.Func
						if !eligible(g) {
							continue
						}
						params := g.Entry().Params
						for idx, arg := range v.Args {
							if idx >= len(params) {
								break
							}
							p := params[idx]
							if !isArrayRef(p.Type) || ab.boundsWritten[p.Type.Heap] {
								continue
							}
							meetParam(p, valBound[arg])
						}
					}
				}
			}
		}
	}
}

func meetBlockParam(b *ir.Block, k int, p *ir.Value, preds []*ir.Block, visited map[*ir.Block]bool, valBound map[*ir.Value]*ArrayBound) *ArrayBound {
	var out *ArrayBound
	var last *ir.Block
	seen := false
	for _, pr := range preds {
		if pr == last {
			continue
		}
		last = pr
		if !visited[pr] {
			return nil
		}
		for _, e := range pr.Term.Succs {
			if e.To != b || k >= len(e.Args) {
				continue
			}
			a := e.Args[k]
			if a == p {
				continue
			}
			ab := valBound[a]
			if ab == nil {
				return nil
			}
			if !seen {
				out = ab
				seen = true
			} else if !out.Equal(ab) {
				return nil
			}
		}
	}
	return out
}

func extractStructNewBounds(v *ir.Value, dataWritten bool) *ArrayBound {
	v = stripCopies(v)
	if v == nil || v.Op != ir.OpStructNew || v.Heap == nil || v.Heap.Kind != ir.HArray ||
		len(v.Args) != len(v.Heap.Fields) || len(v.Args) < 4 || len(v.Args)%2 != 0 {
		return nil
	}
	// Exclude the last flag from the dimension pairs.
	fields := make([]int32, len(v.Args)-2)
	total := int64(1)
	for k := 1; k <= len(fields); k++ {
		a := stripCopies(v.Args[k])
		if a == nil || a.Op != ir.OpConstI32 {
			return nil
		}
		val := int32(a.AuxInt)
		fields[k-1] = val
		if k%2 == 0 {
			if val < 0 {
				return nil
			}
			n := int64(val)
			if n > 0 && total > math.MaxInt32/n {
				return nil
			}
			total *= n
		}
	}
	dataLen := int32(-1)
	if !dataWritten {
		d := stripCopies(v.Args[0])
		if d != nil && d.Op == ir.OpDataNew && len(d.Args) >= 1 {
			n := stripCopies(d.Args[0])
			if n != nil && n.Op == ir.OpConstI32 && int64(int32(n.AuxInt)) == total {
				dataLen = int32(total)
			}
		}
	}
	return &ArrayBound{Heap: v.Heap, Fields: fields, DataLen: dataLen}
}

func stripCopies(v *ir.Value) *ir.Value {
	for i := 0; i < 8 && v != nil && v.Op == ir.OpCopy && len(v.Args) == 1; i++ {
		v = v.Args[0]
	}
	return v
}
