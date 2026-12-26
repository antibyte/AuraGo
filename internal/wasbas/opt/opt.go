// Package opt turns WasBas IR L0 into L1. registry.go holds the pass table, the pass sets of
// the profiles and the --passes grammar; this file runs the pipeline of P5 Part 0 P5-7. Every
// pass keeps the exact semantics of Part 0 §4.8, including statement marks and checks that
// can raise.
package opt

import (
	"context"
	"errors"
	"fmt"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

type safeDataKey struct {
	val, data, idx *ir.Value
	header         *ir.Block
}

// passCtx is what a pass sees besides the function.
type passCtx struct {
	ctx          context.Context
	m            *ir.Module
	o            Options
	eff          *analysis.Effects // nil until effects() is called; reset before every pass run
	ab           *analysis.ArrayBoundsInfo
	inlineGrowth map[*ir.Func]int        // shared by both inlining rounds of a profiled build
	exactI32     map[*ir.Value]*ir.Value // i32 to Single conversions proven lossless by range
	safeData     map[*ir.Func]map[safeDataKey]bool

	// Skip bookkeeping: a (pass, function) pair that reported no change is not run again until
	// the function changed, or, for an effects pass, until the effects or array-bounds answers changed.
	ver       map[*ir.Func]uint64 // per-function version, 0 when absent
	epoch     uint64              // bumped by a module pass; adds to every function version
	modVer    uint64              // bumped by every change anywhere
	effVer    uint64              // bumped when a new effects snapshot differs from the previous
	last      *analysis.Effects   // previous snapshot
	lastMod   uint64              // modVer when last was computed
	abVer     uint64              // bumped when a new array-bounds snapshot differs from the previous
	lastAB    *analysis.ArrayBoundsInfo
	lastABMod uint64
	clean     map[cleanKey]cleanStamp

	// Incremental verification: the version at which each function last passed, and the module
	// tables at the last successful verify. A function that passed at its current version, with
	// unchanged tables, would pass again (ir.Verify reads a callee's Params and Results, but only
	// a module pass, which bumps epoch, changes those).
	verified map[*ir.Func]uint64
	snap     *tableSnap
}

// tableSnap is a copy of the module tables ir.Verify checks besides the function bodies.
type tableSnap struct {
	types   []*ir.HeapType
	globals []*ir.Global
	hosts   []*ir.HostImport
	funcs   []*ir.Func
	entry   *ir.Func
	parRoot *ir.Func
}

func sameSlice[T comparable](a, b []T) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

func (s *tableSnap) matches(m *ir.Module) bool {
	return s != nil && s.entry == m.Entry && s.parRoot == m.ParRoot() && sameSlice(s.types, m.Types) && sameSlice(s.globals, m.Globals) &&
		sameSlice(s.hosts, m.Hosts) && sameSlice(s.funcs, m.Funcs)
}

// verify checks the module after a pass named name. full forces a complete ir.Verify; otherwise only
// the functions that changed since they last passed are checked, unless the tables changed.
func (pc *passCtx) verify(full bool) error {
	var err error
	if full || !pc.snap.matches(pc.m) {
		err = ir.Verify(pc.m)
	} else {
		err = ir.VerifyFuncs(pc.m, func(f *ir.Func) bool {
			v, ok := pc.verified[f]
			return !ok || v != pc.version(f)
		})
	}
	if err != nil {
		return err
	}
	if pc.verified == nil {
		pc.verified = map[*ir.Func]uint64{}
	}
	for _, f := range pc.m.Funcs {
		pc.verified[f] = pc.version(f)
	}
	pc.snap = &tableSnap{
		types: append([]*ir.HeapType(nil), pc.m.Types...), globals: append([]*ir.Global(nil), pc.m.Globals...),
		hosts: append([]*ir.HostImport(nil), pc.m.Hosts...), funcs: append([]*ir.Func(nil), pc.m.Funcs...), entry: pc.m.Entry, parRoot: pc.m.ParRoot(),
	}
	return nil
}

type cleanKey struct {
	pass string
	f    *ir.Func
}

type cleanStamp struct{ ver, effVer, abVer uint64 }

// version is the version of f; it only grows, so equal versions mean an unchanged f.
func (pc *passCtx) version(f *ir.Func) uint64 { return pc.ver[f] + pc.epoch }

// effects returns analysis.Analyze(pc.m), computed once per pass run.
func (pc *passCtx) effects() *analysis.Effects {
	if pc.eff == nil {
		if pc.last != nil && pc.lastMod == pc.modVer {
			pc.eff = pc.last // nothing changed since the last snapshot: it would be recomputed equal
			return pc.eff
		}
		e := analysis.Analyze(pc.m)
		if pc.last == nil || !e.Same(pc.last) {
			pc.effVer++
		}
		pc.last, pc.lastMod, pc.eff = e, pc.modVer, e
	}
	return pc.eff
}

// arrayBounds returns analysis.AnalyzeArrayBounds(pc.m, pc.effects()), computed once per pass run.
func (pc *passCtx) arrayBounds() *analysis.ArrayBoundsInfo {
	if pc.ab == nil {
		if pc.lastAB != nil && pc.lastABMod == pc.modVer {
			pc.ab = pc.lastAB
			return pc.ab
		}
		ab := analysis.AnalyzeArrayBounds(pc.m, pc.effects())
		if pc.lastAB == nil || !ab.Same(pc.lastAB) {
			pc.abVer++
		}
		pc.lastAB, pc.lastABMod, pc.ab = ab, pc.modVer, ab
	}
	return pc.ab
}

type pass struct {
	name        string
	on          bool
	effects     bool                               // reads Effects answers: also depends on the effects version
	arrayBounds bool                               // reads ArrayBounds answers: also depends on the array-bounds version
	run         func(pc *passCtx, f *ir.Func) bool // per function with blocks, in m.Funcs order
	module      func(pc *passCtx) bool             // whole-module pass (inline); run is nil then

	// parallel: run may be called for several functions at once. It changes only its function,
	// reads no other function body and writes nothing shared (module tables, pc).
	parallel bool
	// scan replaces run for a pass with shared results: it follows the rules of parallel, and
	// the commit it returns does the shared writes, one function at a time in m.Funcs order.
	scan func(pc *passCtx, f *ir.Func) func() bool
}

// maxRounds bounds a fixpoint loop; programs usually reach the fixed point in two rounds.
const maxRounds = 8

// Run turns L0 into L1 in place (m.Level = L1) and verifies after each pass.
// A verifier failure or a pass panic is returned as "<pass>: <detail>".
func Run(m *ir.Module, o Options) error {
	return RunContext(context.Background(), m, o)
}

// RunContext is Run with cooperative cancellation: it looks at ctx before every
// round of a fixpoint loop, every pass and every function, and returns ctx.Err()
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
	_, err := pipeline(ctx, m, o)
	return err
}

// pipeline runs the passes in the order of P5-7. Round 0 runs promote and inline once. The
// fixpoint loop follows, then strbuild and unroll once (late). The fixpoint loop runs again
// when a late pass changed the module. pipeline returns the largest number of rounds a
// fixpoint loop ran.
func pipeline(ctx context.Context, m *ir.Module, o Options) (int, error) {
	pc := &passCtx{ctx: ctx, m: m, o: o, ver: map[*ir.Func]uint64{}, clean: map[cleanKey]cleanStamp{}}
	// After simplification a call's original exception test may no longer be
	// visible. Leave catchable programs on the original inline path.
	hasProfile := o.Inline && o.Specialize && o.Profile != nil && len(o.Profile.Hot) != 0 && !sbCatchable(m)
	if o.Inline && !sbCatchable(m) && (o.InlineSingle > 0 || hasProfile) {
		pc.inlineGrowth = make(map[*ir.Func]int)
		if hasProfile && o.Range {
			pc.exactI32 = make(map[*ir.Value]*ir.Value)
		}
	}
	early := []pass{
		{name: "promote", on: o.Promote, run: promote, effects: true},
		{name: "strchar", on: o.StrChar, run: strChar},
		{name: "inline", on: o.Inline, module: inline},
		{name: "selfinline", on: o.SelfInline, module: selfInline},
		{name: "promote", on: o.Promote, run: promote, effects: true},
	}
	fix := []pass{
		{name: "sccp", on: o.SCCP, run: sccp, parallel: true},
		{name: "constfold", on: o.ConstFold, run: func(_ *passCtx, f *ir.Func) bool { return constFold(f) }, parallel: true},
		{name: "copyprop", on: o.CopyProp, run: func(_ *passCtx, f *ir.Func) bool { return copyProp(f) }, parallel: true},
		{name: "sra", on: o.SRA, run: sra, parallel: true},
		{name: "gvn", on: o.GVN, run: gvn, effects: true, arrayBounds: true, parallel: true},
		{name: "licm", on: o.LICM, run: licm, effects: true, arrayBounds: true, parallel: true},
		{name: "range", on: o.Range, run: rangeChecks, scan: rangeAnalyze, effects: true, arrayBounds: true},
		{name: "dce", on: o.DCE, run: func(_ *passCtx, f *ir.Func) bool { return dce(f) }, parallel: true},
		{name: "simplifycfg", on: o.SimplifyCFG, run: func(_ *passCtx, f *ir.Func) bool { return simplifyCFG(f) }, parallel: true},
	}
	late := []pass{
		{name: "inline", on: pc.inlineGrowth != nil, module: specializeHotCalls},
		{name: "promote", on: o.Promote && pc.inlineGrowth != nil, run: promote, effects: true},
		{name: "strbuild", on: o.StrBuild, run: strBuild},
		{name: "unroll", on: o.Unroll, run: unroll, parallel: true},
	}
	if _, err := runOnce(pc, early); err != nil {
		return 0, err
	}
	rounds, err := fixpoint(pc, fix, true)
	if err != nil {
		return rounds, err
	}
	changed, err := runOnce(pc, late)
	if err != nil || !changed {
		return rounds, err
	}
	again, err := fixpoint(pc, fix, false)
	return max(rounds, again), err
}

// fixpoint runs the passes of fix in rounds until a round changes nothing, at most maxRounds
// rounds, and returns the number of rounds it ran. first marks the first fixpoint loop of the
// pipeline: its round 0 verifies after every enabled pass, as P1 did.
func fixpoint(pc *passCtx, fix []pass, first bool) (int, error) {
	for round := 0; round < maxRounds; round++ {
		if err := pc.ctx.Err(); err != nil {
			return round, err
		}
		changed := false
		for _, p := range fix {
			c, err := runStep(pc, p, first && round == 0)
			if err != nil {
				return round + 1, err
			}
			changed = changed || c
		}
		if !changed {
			return round + 1, nil
		}
	}
	return maxRounds, nil
}

// runOnce runs each pass of ps once and reports whether any of them changed the module.
func runOnce(pc *passCtx, ps []pass) (bool, error) {
	changed := false
	for _, p := range ps {
		c, err := runStep(pc, p, false)
		if err != nil {
			return changed, err
		}
		changed = changed || c
	}
	return changed, nil
}

// runStep runs p when it is on. It verifies the module when the pass changed it, and also when
// always is set.
func runStep(pc *passCtx, p pass, always bool) (bool, error) {
	if !p.on {
		return false, nil
	}
	if err := pc.ctx.Err(); err != nil {
		return false, err
	}
	c, err := runPass(pc, p)
	if err != nil {
		return c, err
	}
	if c || always {
		if verr := pc.verify(false); verr != nil {
			return c, fmt.Errorf("%s: %v", p.name, verr)
		}
	}
	return c, nil
}

// runPass runs p once over the module.
//
// A per-function pass sees the functions that have blocks, and ctx is checked before each of
// them. A parallel pass, or one with scan, may run them concurrently (ir.ForEachFunc); the
// result is that of m.Funcs order, because shared state is only updated here afterwards, in
// that order. Every other pass runs in m.Funcs order. A module pass is called once, and ctx is
// checked after it. Effects are recomputed for every run. A panic becomes
// "<pass>: internal error: <panic>"; of several the one of the first function wins.
func runPass(pc *passCtx, p pass) (changed bool, err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("%s: internal error: %v", p.name, r)
		}
	}()
	pc.eff = nil
	pc.ab = nil
	if p.module != nil {
		changed = p.module(pc)
		if changed {
			pc.epoch++
			pc.modVer++
			pc.safeData = nil
		}
		return changed, pc.ctx.Err()
	}
	var todo []*ir.Func
	var effVer, abVer uint64
	for _, f := range pc.m.Funcs {
		if cerr := pc.ctx.Err(); cerr != nil {
			return false, cerr
		}
		if len(f.Blocks) == 0 {
			continue
		}
		if p.effects && pc.eff == nil {
			// Snapshots exist before any function runs and stay read-only until the
			// next pass run, so concurrent calls may share them.
			pc.effects()
			effVer = pc.effVer
			if p.arrayBounds {
				pc.arrayBounds()
				abVer = pc.abVer
			}
		}
		if st, ok := pc.clean[cleanKey{p.name, f}]; ok && st.ver == pc.version(f) && (!p.effects || st.effVer == effVer) && (!p.arrayBounds || st.abVer == abVer) {
			continue
		}
		todo = append(todo, f)
	}
	did := make([]bool, len(todo))
	var commits []func() bool
	// The range walk writes pc.exactI32 in a profiled build.
	scan := p.scan != nil && pc.exactI32 == nil
	if scan {
		commits = make([]func() bool, len(todo))
	}
	call := func(_, i int) {
		switch {
		case pc.ctx.Err() != nil:
		case scan:
			commits[i] = p.scan(pc, todo[i])
		default:
			did[i] = p.run(pc, todo[i])
		}
	}
	if scan || p.parallel {
		ir.ForEachFunc(todo, call)
	} else {
		for i := range todo {
			call(0, i)
		}
	}
	if cerr := pc.ctx.Err(); cerr != nil {
		return false, cerr
	}
	for i, f := range todo {
		if scan && commits[i] != nil {
			did[i] = commits[i]()
		}
		key := cleanKey{p.name, f}
		if did[i] {
			changed = true
			pc.ver[f]++
			pc.modVer++
			delete(pc.clean, key)
		} else {
			pc.clean[key] = cleanStamp{ver: pc.version(f), effVer: effVer, abVer: abVer}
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

type edgeTable struct {
	slots [][]*ir.Edge
	extra map[*ir.Block][]*ir.Edge
}

// incomingTable maps every block to pointers at the edges targeting it in one contiguous backing slice.
func incomingTable(f *ir.Func) edgeTable {
	nb := f.NextBlockID()
	counts := make([]int, nb)
	total := 0
	for _, b := range f.Blocks {
		for i := range b.Term.Succs {
			to := b.Term.Succs[i].To
			if uint(to.ID) < uint(nb) {
				counts[to.ID]++
				total++
			}
		}
	}
	data := make([]*ir.Edge, total)
	slots := make([][]*ir.Edge, nb)
	off := 0
	for i, c := range counts {
		if c > 0 {
			slots[i] = data[off : off : off+c]
			off += c
		}
	}
	var extra map[*ir.Block][]*ir.Edge
	for _, b := range f.Blocks {
		for i := range b.Term.Succs {
			e := &b.Term.Succs[i]
			if uint(e.To.ID) < uint(nb) {
				slots[e.To.ID] = append(slots[e.To.ID], e)
				continue
			}
			if extra == nil {
				extra = map[*ir.Block][]*ir.Edge{}
			}
			extra[e.To] = append(extra[e.To], e)
		}
	}
	return edgeTable{slots: slots, extra: extra}
}

func (t edgeTable) of(b *ir.Block) []*ir.Edge {
	if uint(b.ID) < uint(len(t.slots)) {
		return t.slots[b.ID]
	}
	if t.extra != nil {
		return t.extra[b]
	}
	return nil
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
