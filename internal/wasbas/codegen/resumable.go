package codegen

import (
	"fmt"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// stateBlocks returns the state blocks of a resumable function in state order.
func stateBlocks(f *ir.Func) ([]*ir.Block, error) {
	out := make([]*ir.Block, f.NumStates)
	for _, b := range f.Blocks {
		if b.ResumeState < 0 {
			continue
		}
		if b.ResumeState >= f.NumStates || out[b.ResumeState] != nil {
			return nil, fmt.Errorf("state %d has more than one block or is out of range", b.ResumeState)
		}
		out[b.ResumeState] = b
	}
	for k, b := range out {
		if b == nil {
			return nil, fmt.Errorf("state %d has no block", k)
		}
	}
	return out, nil
}

// emitFunction emits one IR function. A resumable function gets its state
// blocks as fixed regions 1 + k, so TermDispatch can jump to st + 1 and every
// continuation that a state block enters becomes a region entry.
// It returns the body and the statement marks (relative offset, stmt id).
func (g *gen) emitFunction(f *ir.Func) (wasm.FuncBody, [][2]int, error) {
	body, marks, vec, err := g.emitFunctionInfo(f)
	if vec {
		g.vectorized = true
	}
	return body, marks, err
}

// emitFunctionInfo is safe to call concurrently across distinct functions:
// it never mutates g and returns whether the emitted function used SIMD.
func (g *gen) emitFunctionInfo(f *ir.Func) (wasm.FuncBody, [][2]int, bool, error) {
	fc := newFctx(g, f)
	// The fuel local is loaded before the region dispatch loop, so a rewind re-entry
	// reads the refilled $wb_fuel before it jumps to its state.
	fc.fuelLoad()
	var fixed []*ir.Block
	if f.Resumable {
		states, err := stateBlocks(f)
		if err != nil {
			return wasm.FuncBody{}, nil, false, err
		}
		fixed = states
	}
	if err := emitFunc(fc, fixed); err != nil {
		return wasm.FuncBody{}, nil, false, err
	}
	body, err := fc.body()
	return body, fc.marks, fc.vectorized, err
}
