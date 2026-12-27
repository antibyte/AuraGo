package ir

import "slices"

// Entry returns the entry block (Blocks[0]).
func (f *Func) Entry() *Block {
	if len(f.Blocks) == 0 {
		return nil
	}
	return f.Blocks[0]
}

// NewBlock appends an empty block with ResumeState -1.
func (f *Func) NewBlock() *Block {
	b := &Block{ID: f.nextBlock, Func: f, ResumeState: -1}
	f.nextBlock++
	f.Blocks = append(f.Blocks, b)
	return b
}

func (f *Func) newValue(op Op, t Type, b *Block, args []*Value) *Value {
	v := &Value{ID: f.nextValue, Op: op, Type: t, Block: b}
	f.nextValue++
	if len(args) > 0 {
		v.Args = append([]*Value(nil), args...)
	}
	return v
}

// AddParam appends a block parameter (OpParam, AuxInt = index).
func (b *Block) AddParam(t Type) *Value {
	v := b.Func.newValue(OpParam, t, b, nil)
	v.AuxInt = int64(len(b.Params))
	b.Params = append(b.Params, v)
	return v
}

// NewValue appends a value to the block.
func (b *Block) NewValue(op Op, t Type, args ...*Value) *Value {
	v := b.Func.newValue(op, t, b, args)
	b.Values = append(b.Values, v)
	return v
}

// InsertValue inserts a value at position i of b.Values.
func (b *Block) InsertValue(i int, op Op, t Type, args ...*Value) *Value {
	v := b.Func.newValue(op, t, b, args)
	b.Values = append(b.Values, nil)
	copy(b.Values[i+1:], b.Values[i:])
	b.Values[i] = v
	return v
}

func (b *Block) removePred(p *Block) {
	for i, q := range b.Preds {
		if q == p {
			b.Preds = slices.Delete(b.Preds, i, i+1)
			return
		}
	}
}

func (b *Block) setTerm(t Terminator) {
	for _, e := range b.Term.Succs {
		if e.To != nil {
			e.To.removePred(b)
		}
	}
	b.Term = t
	for _, e := range b.Term.Succs {
		if e.To != nil {
			e.To.Preds = append(e.To.Preds, b)
		}
	}
}

func copyEdge(e Edge) Edge {
	return Edge{To: e.To, Args: append([]*Value(nil), e.Args...)}
}

// SetJump ends b with an unconditional jump.
func (b *Block) SetJump(to *Block, args ...*Value) {
	b.setTerm(Terminator{Kind: TermJump, Succs: []Edge{copyEdge(Edge{To: to, Args: args})}})
}

// SetIf ends b with a two-way branch on cond != 0.
func (b *Block) SetIf(cond *Value, then Edge, els Edge) {
	b.setTerm(Terminator{Kind: TermIf, Cond: cond, Succs: []Edge{copyEdge(then), copyEdge(els)}})
}

// SetSwitch ends b with a jump table; def is the last successor.
func (b *Block) SetSwitch(cond *Value, cases []Edge, def Edge) {
	succs := make([]Edge, 0, len(cases)+1)
	for _, e := range cases {
		succs = append(succs, copyEdge(e))
	}
	succs = append(succs, copyEdge(def))
	b.setTerm(Terminator{Kind: TermSwitch, Cond: cond, Succs: succs})
}

// SetDispatch ends b with an L2 resume dispatch over the state blocks.
func (b *Block) SetDispatch(cond *Value, states []Edge) {
	succs := make([]Edge, 0, len(states))
	for _, e := range states {
		succs = append(succs, copyEdge(e))
	}
	b.setTerm(Terminator{Kind: TermDispatch, Cond: cond, Succs: succs})
}

// SetReturn ends b with a return of vals.
func (b *Block) SetReturn(vals ...*Value) {
	b.setTerm(Terminator{Kind: TermReturn, Args: append([]*Value(nil), vals...)})
}

// SetUnreachable ends b with unreachable.
func (b *Block) SetUnreachable() {
	b.setTerm(Terminator{Kind: TermUnreachable})
}

// Succs lists the successor blocks in edge order (duplicates kept).
func (b *Block) Succs() []*Block {
	out := make([]*Block, len(b.Term.Succs))
	for i, e := range b.Term.Succs {
		out[i] = e.To
	}
	return out
}

// ComputePreds rebuilds every block's Preds (one entry per edge).
func (f *Func) ComputePreds() {
	for _, b := range f.Blocks {
		clear(b.Preds)
		b.Preds = b.Preds[:0]
	}
	for _, b := range f.Blocks {
		for _, e := range b.Term.Succs {
			e.To.Preds = append(e.To.Preds, b)
		}
	}
}

// RemoveUnreachable drops blocks not reachable from the entry and recomputes Preds.
func (f *Func) RemoveUnreachable() {
	if len(f.Blocks) == 0 {
		return
	}
	seen := make([]*Block, f.nextBlock)
	var extra map[*Block]bool
	visit := func(b *Block) bool {
		if uint(b.ID) < uint(len(seen)) {
			if seen[b.ID] == b {
				return false
			}
			if seen[b.ID] == nil {
				seen[b.ID] = b
				return true
			}
		}
		if extra[b] {
			return false
		}
		if extra == nil {
			extra = map[*Block]bool{}
		}
		extra[b] = true
		return true
	}
	stack := make([]*Block, 1, min(len(f.Blocks), 64))
	stack[0] = f.Blocks[0]
	visit(f.Blocks[0])
	reached := 1
	for len(stack) > 0 {
		b := stack[len(stack)-1]
		stack = stack[:len(stack)-1]
		for _, e := range b.Term.Succs {
			if visit(e.To) {
				reached++
				stack = append(stack, e.To)
			}
		}
	}
	if reached < len(f.Blocks) {
		isSeen := func(b *Block) bool {
			if uint(b.ID) < uint(len(seen)) && seen[b.ID] == b {
				return true
			}
			return extra != nil && extra[b]
		}
		kept := make([]*Block, 0, reached)
		for _, b := range f.Blocks {
			if isSeen(b) {
				kept = append(kept, b)
			}
		}
		f.Blocks = kept
	}
	f.ComputePreds()
}

// RPO returns the reachable blocks in reverse postorder (entry first).
func (f *Func) RPO() []*Block {
	if len(f.Blocks) == 0 {
		return nil
	}
	type frame struct {
		b *Block
		i int
	}
	// seen is indexed by Block.ID and holds the visited pointer; blocks whose ID is out
	// of range or whose slot another block holds are tracked in extra.
	seen := make([]*Block, f.nextBlock)
	var extra map[*Block]bool
	visit := func(b *Block) bool {
		if uint(b.ID) < uint(len(seen)) {
			if seen[b.ID] == b {
				return false
			}
			if seen[b.ID] == nil {
				seen[b.ID] = b
				return true
			}
		}
		if extra[b] {
			return false
		}
		if extra == nil {
			extra = map[*Block]bool{}
		}
		extra[b] = true
		return true
	}
	post := make([]*Block, 0, len(f.Blocks))
	stack := make([]frame, 1, 32)
	stack[0].b = f.Blocks[0]
	visit(f.Blocks[0])
	for len(stack) > 0 {
		top := &stack[len(stack)-1]
		succs := top.b.Term.Succs
		if top.i < len(succs) {
			s := succs[top.i].To
			top.i++
			if visit(s) {
				stack = append(stack, frame{s, 0})
			}
			continue
		}
		post = append(post, top.b)
		stack = stack[:len(stack)-1]
	}
	for i, j := 0, len(post)-1; i < j; i, j = i+1, j-1 {
		post[i], post[j] = post[j], post[i]
	}
	return post
}

// ReplaceUses replaces every use of old (value args, conditions, return and edge args) with new.
func (f *Func) ReplaceUses(old, new *Value) {
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			for i, a := range v.Args {
				if a == old {
					v.Args[i] = new
				}
			}
		}
		if b.Term.Cond == old {
			b.Term.Cond = new
		}
		for i, a := range b.Term.Args {
			if a == old {
				b.Term.Args[i] = new
			}
		}
		for _, e := range b.Term.Succs {
			for i, a := range e.Args {
				if a == old {
					e.Args[i] = new
				}
			}
		}
	}
}
