package opt

import (
	"slices"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// specializeHotCalls revisits the surviving direct calls after propagation,
// range analysis and dead-code elimination have exposed constants and small
// bodies. The ordinary fixpoint after the late passes simplifies the copies.
func specializeHotCalls(pc *passCtx) bool {
	changed := runInliner(pc, true)
	pc.exactI32 = nil
	return changed
}

// All WasBas calls are direct. Collect every site, including cold paths never
// taken in training. Do not change entry points or recursive components.
func (in *inliner) specializeParameters(pc *passCtx) bool {
	sites := make(map[*ir.Func][]*ir.Value)
	for _, f := range in.m.Funcs {
		if pc.ctx.Err() != nil {
			return false
		}
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op != ir.OpCall || len(v.Args) == 0 {
					continue
				}
				g := v.Func
				if g.Kind != ir.FuncUser || in.calls.Recursive[g] ||
					g == in.m.Entry || g == in.m.QBFlush || g == in.m.ParRoot() || len(g.Blocks) == 0 {
					continue
				}
				if in.profile != nil {
					if !in.profile.Hot[g.Name] {
						continue
					}
				} else if in.calls.Sites[g] < 2 || !slices.ContainsFunc(g.Params, ir.Type.IsFloat) {
					continue
				}
				sites[g] = append(sites[g], v)
			}
		}
	}
	changed := false
	for _, f := range in.m.Funcs {
		if pc.ctx.Err() != nil {
			return changed
		}
		calls := sites[f]
		if len(calls) == 0 {
			continue
		}
		b := f.Entry()
		// In ordinary Release builds, specialize shared helpers only when
		// this removes an exact integer round trip (e.g. pixel coordinates).
		// A profile can also justify specializing constants on their own.
		var uses *analysis.UseTable
		converted := false
		if pc.o.Range {
			for i, p := range b.Params {
				if !p.Type.IsFloat() || !exactIntegerSites(pc, calls, i) {
					continue
				}
				if uses == nil {
					uses = analysis.NewUseTable(f)
				}
				if onlyIntConversions(uses.Of(p)) {
					specializeInteger(f, calls, i, uses.Of(p))
					converted = true
				}
			}
		}
		if !converted && in.profile == nil {
			continue
		}
		changed = changed || converted
		// Dropping an argument leaves all earlier indices valid.
		for i := len(b.Params) - 1; i >= 0; i-- {
			p := b.Params[i]
			a := calls[0].Args[i]
			if isConst(a) && in.growth[f] < inlineGrowthCap && sameArgument(calls, i, a) {
				c := b.InsertValue(0, a.Op, a.Type)
				c.AuxInt, c.AuxF = a.AuxInt, a.AuxF
				f.ReplaceUses(p, c)
				removeParam(b, i, nil)
				f.Params = slices.Delete(f.Params, i, i+1)
				for _, call := range calls {
					call.Args = slices.Delete(call.Args, i, i+1)
				}
				in.growth[f]++
				changed = true
			}
		}
	}
	return changed
}

// Compare literal bits, including the sign of floating-point zero.
func sameArgument(calls []*ir.Value, i int, first *ir.Value) bool {
	for _, call := range calls[1:] {
		a := call.Args[i]
		if !isConst(a) || sccpConstOf(a) != sccpConstOf(first) {
			return false
		}
	}
	return true
}

// Every Integer fits in a Double. Single needs the range proof as well.
func exactIntegerSites(pc *passCtx, calls []*ir.Value, i int) bool {
	for _, call := range calls {
		a := call.Args[i]
		if a.Op != ir.OpI2F || a.Args[0].Type.Kind != ir.KI32 || a.Type.Kind == ir.KF32 && pc.exactI32[a.Block.Func][a] != a.Args[0] {
			return false
		}
	}
	return true
}

func onlyIntConversions(uses []analysis.Use) bool {
	for _, u := range uses {
		if u.Kind != analysis.UseArg || u.Index != 0 {
			return false
		}
		v := u.User
		if v.Op == ir.OpF2I && v.Type.Kind == ir.KI32 || v.Op == ir.OpCheckF2I && v.AuxInt == int64(ir.KI32) {
			continue
		}
		return false
	}
	return len(uses) != 0
}

// A private float parameter used only by CInt can travel as Integer.
// The checked conversion cannot fail because the round trip is exact.
func specializeInteger(f *ir.Func, calls []*ir.Value, i int, uses []analysis.Use) {
	for _, call := range calls {
		call.Args[i] = call.Args[i].Args[0]
	}
	p := f.Entry().Params[i]
	p.Type, f.Params[i] = ir.I32, ir.I32
	// analysis.Uses reports operands in block order. Filter each block once.
	var filtered *ir.Block
	for _, u := range uses {
		if u.User.Op == ir.OpCheckF2I {
			if u.Block != filtered {
				filterValues(u.Block, func(v *ir.Value) bool { return v.Op != ir.OpCheckF2I || v.Args[0] != p })
				filtered = u.Block
			}
		} else {
			u.User.Op = ir.OpCopy
		}
	}
}

// Prefer compact arithmetic where the caller supplies a constant.
func (in *inliner) hotSite(x *inlineInfo, call *ir.Value) bool {
	// Function counts cannot distinguish a hot site from a cold one.
	// Limit duplication across the module as well as within each caller.
	if !x.leaf || x.loops || x.size > 2*in.budget || x.size*in.calls.Sites[call.Func] > 4*in.budget {
		return false
	}
	for _, a := range call.Args {
		if isConst(a) {
			return true
		}
	}
	return x.size <= in.budget
}
