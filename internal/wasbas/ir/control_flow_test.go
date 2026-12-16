package ir

import (
	"slices"
	"testing"
)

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
