package ir

import (
	"slices"
	"testing"
)

func TestDominatorsDeepDiamonds(t *testing.T) {
	f := NewModule("diamonds").NewFunc("$main", FuncMain, nil, nil)
	head := f.Entry()
	for range 256 {
		left, right, join := f.NewBlock(), f.NewBlock(), f.NewBlock()
		head.SetIf(c32(head, 1), Edge{To: left}, Edge{To: right})
		left.SetJump(join)
		right.SetJump(join)
		head = join
	}
	head.SetReturn()
	d := f.Dominators()
	for i := 0; i < len(f.Blocks)-1; i += 3 {
		root, left, right, join := f.Blocks[i], f.Blocks[i+1], f.Blocks[i+2], f.Blocks[i+3]
		kids := d.Children(root)
		if !slices.Equal(kids, []*Block{right, left, join}) || cap(kids) != len(kids) ||
			!d.Dominates(root, head) || d.Dominates(left, join) || d.Dominates(join, right) || d.Dominates(right, left) {
			t.Fatalf("wrong child order, slice bounds or dominance at block %d", i)
		}
	}
}

func TestDominatorsAndRebuiltPredecessors(t *testing.T) {
	f := NewModule("cfg").NewFunc("$main", FuncMain, nil, nil)
	root, head, body, exit, dead := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	head.ID, body.ID, exit.ID = root.ID, -1, 1000000
	root.SetJump(head)
	head.SetSwitch(c32(head, 0), []Edge{{To: body}, {To: body}}, Edge{To: exit})
	body.SetJump(head)
	exit.SetReturn()
	dead.SetJump(exit)
	for range 2 {
		f.ComputePreds()
		if !slices.Equal(body.Preds, []*Block{head, head}) || !slices.Equal(exit.Preds, []*Block{head, dead}) {
			t.Fatal("lost parallel edges or predecessor order")
		}
	}
	// Compute dominance from terminators even when cached predecessor lists are stale.
	exit.Preds = nil
	d := f.Dominators()
	if !slices.Equal(d.ReversePostorder(), f.RPO()) || d.Idom(exit) != head || d.Idom(body) != head ||
		d.Idom(head) != root || d.Dominates(root, dead) || !d.Dominates(root, exit) {
		t.Fatal("incorrect dominance for duplicate edges, sparse IDs or unreachable blocks")
	}
	head.SetJump(exit)
	f.RemoveUnreachable()
	if !slices.Equal(exit.Preds, []*Block{head}) || !slices.Equal(head.Preds, []*Block{root}) ||
		!slices.Equal(f.Dominators().Children(head), []*Block{exit}) {
		t.Fatal("stale predecessors after pruning")
	}
}
