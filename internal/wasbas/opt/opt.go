// Package opt turns WasBas IR L0 into L1: constant folding, copy propagation,
// dead-code elimination and CFG simplification. Every pass keeps the exact
// semantics of Part 0 §4.8, including statement marks and checks that can raise.
package opt

import (
	"context"
	"errors"
	"fmt"

	"aurago/internal/wasbas/ir"
)

// Options select the passes.
type Options struct{ ConstFold, CopyProp, DCE, SimplifyCFG bool }

// DefaultOptions enables every pass.
func DefaultOptions() Options {
	return Options{ConstFold: true, CopyProp: true, DCE: true, SimplifyCFG: true}
}

type pass struct {
	name string
	on   bool
	run  func(f *ir.Func) bool
}

// maxRounds bounds the pipeline; programs usually reach the fixed point in two rounds.
const maxRounds = 8

// Run turns L0 into L1 in place (m.Level = L1) and verifies after each pass.
// A verifier failure or a pass panic is returned as "<pass>: <detail>".
func Run(m *ir.Module, o Options) error {
	return RunContext(context.Background(), m, o)
}

// RunContext is Run with cooperative cancellation: it looks at ctx before every
// round of the fixpoint loop, every pass and every function, and returns ctx.Err()
// (context.Canceled or context.DeadlineExceeded) once ctx has ended. The module is
// then partly optimized and must be discarded.
func RunContext(ctx context.Context, m *ir.Module, o Options) error {
	if m == nil {
		return errors.New("opt: nil module")
	}
	if m.Level == ir.L2 {
		return errors.New("opt: L2 modules cannot be optimized")
	}
	m.Level = ir.L1
	passes := []pass{
		{"constfold", o.ConstFold, constFold},
		{"copyprop", o.CopyProp, copyProp},
		{"dce", o.DCE, dce},
		{"simplifycfg", o.SimplifyCFG, simplifyCFG},
	}
	for round := 0; round < maxRounds; round++ {
		if err := ctx.Err(); err != nil {
			return err
		}
		changed := false
		for _, p := range passes {
			if !p.on {
				continue
			}
			if err := ctx.Err(); err != nil {
				return err
			}
			c, err := runPass(ctx, m, p)
			if err != nil {
				return err
			}
			if c || round == 0 {
				if verr := ir.Verify(m); verr != nil {
					return fmt.Errorf("%s: %v", p.name, verr)
				}
			}
			changed = changed || c
		}
		if !changed {
			break
		}
	}
	return nil
}

func runPass(ctx context.Context, m *ir.Module, p pass) (changed bool, err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("%s: internal error: %v", p.name, r)
		}
	}()
	for _, f := range m.Funcs {
		if cerr := ctx.Err(); cerr != nil {
			return changed, cerr
		}
		if len(f.Blocks) > 0 && p.run(f) {
			changed = true
		}
	}
	return changed, nil
}

// incoming maps every block to pointers at the edges that target it.
func incoming(f *ir.Func) map[*ir.Block][]*ir.Edge {
	in := make(map[*ir.Block][]*ir.Edge, len(f.Blocks))
	for _, b := range f.Blocks {
		for i := range b.Term.Succs {
			e := &b.Term.Succs[i]
			in[e.To] = append(in[e.To], e)
		}
	}
	return in
}

// removeParam deletes param k of b and the matching argument of every incoming edge.
// The caller has already replaced every use of the param or proven it dead.
func removeParam(b *ir.Block, k int, in []*ir.Edge) {
	b.Params = append(b.Params[:k], b.Params[k+1:]...)
	for i := k; i < len(b.Params); i++ {
		b.Params[i].AuxInt = int64(i)
	}
	for _, e := range in {
		e.Args = append(e.Args[:k], e.Args[k+1:]...)
	}
}

// mapOperands rewrites every operand (value args, conditions, return and edge args) through fn.
func mapOperands(f *ir.Func, fn func(*ir.Value) *ir.Value) {
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			for i, a := range v.Args {
				v.Args[i] = fn(a)
			}
		}
		if b.Term.Cond != nil {
			b.Term.Cond = fn(b.Term.Cond)
		}
		for i, a := range b.Term.Args {
			b.Term.Args[i] = fn(a)
		}
		for _, e := range b.Term.Succs {
			for i, a := range e.Args {
				e.Args[i] = fn(a)
			}
		}
	}
}

// filterValues keeps the values of b for which keep is true and reports whether any was dropped.
func filterValues(b *ir.Block, keep func(*ir.Value) bool) bool {
	kept := b.Values[:0]
	for _, v := range b.Values {
		if keep(v) {
			kept = append(kept, v)
		}
	}
	dropped := len(kept) != len(b.Values)
	for i := len(kept); i < len(b.Values); i++ {
		b.Values[i] = nil
	}
	b.Values = kept
	return dropped
}
