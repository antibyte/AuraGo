package lower

import (
	"math"
	"strconv"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// Parallel For lowering (threads design sections 2.3 and 4.5, plan T14). The site splits the
// iterations into K = min(n, 64) fixed chunks and sends each as a C message to a worker (or runs
// it inline, in order). The body of the loop is outlined into <parent>$par<k>, which runs the
// iterations lo..hi of one chunk and writes the reductions and the written rows to a builder:
//
//	site     start, end, step once; n; caps = $par_start_k(start, step, captures...);
//	         per chunk c: C message with the rows of every written array that the chunk covers;
//	         wait; per chunk in order: merge the reductions, write the rows back.
//	run      $par_run_k(rd, inline): reads the C message, calls the body, answers with D.
//
// Besides the captures of sema, the payload of $par_start_k holds start and step as its first two
// values (the C message carries iteration indexes, the loop variable is start + i*step).

// parPlan is what lowering decides for one loop kind.
type parPlan struct {
	// caps are the values $par_start_k takes after start and step and the body function after
	// them: the captures of sema, the start value of a Min or Max reduction that sema does not
	// capture (a module-level variable) and the module-level variables that an enclosing
	// parallel body keeps as locals.
	caps []*sema.Symbol
	// reads are the module-level variables the snapshot of $par_start_k holds.
	reads []*sema.Symbol
	// local holds the module-level symbols the body function keeps as SSA variables.
	local map[*sema.Symbol]bool
	// vsym is the loop variable.
	vsym *sema.Symbol
	// start is $par_start_<k>, body is <parent>$par<k>.
	start, body *ir.Func
}

// parPlanOf returns the plan of loop kind k, making it and the two function stubs on first use.
func (l *lowerer) parPlanOf(k *sema.ParKind) *parPlan {
	t := l.thr
	if p := t.plans[k.K]; p != nil {
		return p
	}
	p := &parPlan{local: map[*sema.Symbol]bool{}}
	t.plans[k.K] = p
	p.vsym = l.info.Uses[k.Loop.Var]
	if p.vsym == nil {
		panic(internalf("loop variable of kind %d is not resolved", k.K))
	}
	// The module-level variables that the bodies around this loop keep as locals have no
	// current value in the global of the instance that runs this loop inline: they travel as
	// captures.
	outer := map[*sema.Symbol]bool{}
	for q := k.Proc.Parent; q != nil; q = q.Parent {
		if q.Role != sema.RoleParallel {
			continue
		}
		if pk := t.byProc[q]; pk != nil {
			for s := range l.parPlanOf(pk).local {
				outer[s] = true
			}
		}
	}
	seen := map[*sema.Symbol]bool{}
	add := func(s *sema.Symbol) {
		if s != nil && !seen[s] {
			seen[s] = true
			p.caps = append(p.caps, s)
		}
	}
	for _, s := range k.Captures {
		add(s)
	}
	for _, r := range k.Reductions {
		if r.Name != "" {
			add(r.Sym)
		}
	}
	for _, s := range k.Reads {
		if outer[s] {
			add(s)
		} else {
			p.reads = append(p.reads, s)
		}
	}
	mark := func(s *sema.Symbol) {
		if l.globals[s] != nil {
			p.local[s] = true
		}
	}
	mark(p.vsym)
	for _, s := range k.Arrays {
		mark(s)
	}
	for _, r := range k.Reductions {
		mark(r.Sym)
	}
	for _, s := range k.Locals {
		mark(s)
	}
	for _, s := range p.caps {
		mark(s)
	}
	startParams := []ir.Type{ir.I64, ir.I64}
	bodyParams := []ir.Type{ir.I64, ir.I64, ir.I64, ir.I64}
	for _, s := range p.caps {
		startParams = append(startParams, l.irType(s.Type))
		bodyParams = append(bodyParams, l.irType(s.Type))
	}
	for _, s := range k.Arrays {
		bodyParams = append(bodyParams, l.irType(s.Type))
	}
	bodyParams = append(bodyParams, sbType(l))
	p.start = l.newGen("$par_start_"+strconv.Itoa(k.K), startParams, []ir.Type{ir.Ref(l.str)})
	p.body = l.m.NewFunc(k.Proc.IRName(), ir.FuncUser, bodyParams, nil)
	if k.Proc.Decl != nil {
		p.body.Src = l.src(k.Proc.Decl)
	}
	return p
}

// declareParallel makes the plans of all loop kinds once the thread state exists.
func (l *lowerer) declareParallel() {
	t := l.thr
	t.plans = map[int]*parPlan{}
	t.byProc = map[*sema.Proc]*sema.ParKind{}
	for _, k := range l.prog.ParKinds {
		if k.Loop != nil && k.Proc != nil {
			t.byProc[k.Proc] = k
		}
	}
	for _, k := range l.prog.ParKinds {
		if k.Loop != nil && k.Proc != nil {
			l.parPlanOf(k)
		}
	}
}

// loopKinds lists the kinds that are Parallel For loops.
func (l *lowerer) loopKinds() []*sema.ParKind {
	var out []*sema.ParKind
	for _, k := range l.prog.ParKinds {
		if k.Loop != nil && k.Proc != nil {
			out = append(out, k)
		}
	}
	return out
}

func hasSymbol(list []*sema.Symbol, s *sema.Symbol) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

// parLoadCap reads the current value of a captured symbol at the site.
func (fs *fnState) parLoadCap(s *sema.Symbol) *ir.Value {
	if s.Proc != nil && s == s.Proc.Me {
		v, _ := fs.me()
		return v
	}
	return fs.load(s)
}

// clampI32 limits the i64 v to the i32 range and wraps it.
func (fs *fnState) clampI32(v *ir.Value) *ir.Value {
	lo, hi := fs.i64(math.MinInt32), fs.i64(math.MaxInt32)
	v = fs.v(ir.OpSelect, ir.I64, fs.v(ir.OpLt, ir.I32, v, lo), lo, v)
	v = fs.v(ir.OpSelect, ir.I64, fs.v(ir.OpGt, ir.I32, v, hi), hi, v)
	return fs.v(ir.OpWrap, ir.I32, v)
}

// parSel is select over i64 values.
func (fs *fnState) parSel(c, a, b *ir.Value) *ir.Value { return fs.v(ir.OpSelect, ir.I64, c, a, b) }

// udiv is the unsigned 64-bit quotient a / b for b != 0, built from the signed operations: a
// divisor of 2^63 or more gives 0 or 1, a dividend of 2^63 or more is halved first and its
// quotient corrected by one step.
func (fs *fnState) udiv(a, b *ir.Value) *ir.Value {
	zero, one := fs.i64(0), fs.i64(1)
	bigB := fs.v(ir.OpLt, ir.I32, b, zero)
	bigA := fs.v(ir.OpLt, ir.I32, a, zero)
	bs := fs.parSel(bigB, one, b)
	half := fs.parSel(bigA, fs.v(ir.OpShrU, ir.I64, a, one), a)
	q0 := fs.v(ir.OpDivS, ir.I64, half, bs)
	q1 := fs.parSel(bigA, fs.v(ir.OpAdd, ir.I64, q0, q0), q0)
	rem := fs.v(ir.OpSub, ir.I64, a, fs.v(ir.OpMul, ir.I64, q1, bs))
	q2 := fs.v(ir.OpAdd, ir.I64, q1, fs.parSel(fs.v(ir.OpGeU, ir.I32, rem, bs), one, zero))
	return fs.parSel(bigB, fs.parSel(fs.v(ir.OpGeU, ir.I32, a, b), one, zero), q2)
}

// rngFuncs are $par_rng_save() -> state and $par_rng_load(state): the random state of the
// instance as a string, empty when the program draws no random numbers (fillRngFuncs).
func (l *lowerer) rngFuncs() (save, load *ir.Func) {
	save = l.newGen("$par_rng_save", nil, []ir.Type{ir.Ref(l.str)})
	load = l.newGen("$par_rng_load", []ir.Type{ir.Ref(l.str)}, nil)
	return save, load
}

// rngStateGlobals are the globals of the random generator that exist in this module.
func (l *lowerer) rngStateGlobals() []*ir.Global {
	var out []*ir.Global
	if l.usesRNG() {
		for _, g := range []string{"$rt_rng0", "$rt_rng1", "$rt_rng2", "$rt_rng3", "$rt_rnd_last"} {
			if gl := l.globalNamed(g); gl != nil {
				out = append(out, gl)
			}
		}
	}
	return out
}

// fillRngFuncs builds the bodies of the two functions of rngFuncs.
func (l *lowerer) fillRngFuncs() {
	save, load := l.rngFuncs()
	gl := l.rngStateGlobals()
	l.fillFunc(save, func(fs *fnState) {
		if len(gl) == 0 {
			fs.cur().SetReturn(fs.strConst(""))
			return
		}
		sb := fs.rt("rt_sb_new", fs.strConst(""))
		for _, g := range gl {
			v := fs.gget(g)
			if g.Type.Kind == ir.KF64 {
				fs.rt("rt_sb_add_i64", sb, fs.v(ir.OpBits, ir.I64, v))
			} else {
				fs.rt("rt_sb_add_i32", sb, v)
			}
		}
		fs.cur().SetReturn(fs.rt("rt_sb_str", sb))
	})
	l.fillFunc(load, func(fs *fnState) {
		if len(gl) > 0 {
			rd := fs.rt("rt_rd_new", load.Entry().Params[0], fs.i32(0))
			for _, g := range gl {
				if g.Type.Kind == ir.KF64 {
					fs.gset(g, fs.v(ir.OpBits, ir.F64, fs.rt("rt_rd_i64", rd)))
				} else {
					fs.gset(g, fs.rt("rt_rd_i32", rd))
				}
			}
		}
		fs.cur().SetReturn()
	})
}

// parallelFor lowers "Parallel For" at its site (plan T14, "Site").
func (fs *fnState) parallelFor(s *ast.ForStmt, k *sema.ParKind) {
	l := fs.l
	plan := l.parPlanOf(k)
	sym := fs.symOf(s.Var)
	vt := sym.Type
	start, t0 := fs.exprT(s.Start)
	start = fs.convert(start, t0, vt)
	end, t1 := fs.exprT(s.End)
	end = fs.convert(end, t1, vt)
	var step *ir.Value
	if s.Step != nil {
		v, t := fs.exprT(s.Step)
		step = fs.convert(v, t, vt)
	} else {
		step = fs.convert(fs.i32(1), types.TInteger, vt)
	}
	start64 := fs.convert(start, vt, types.TLong)
	end64 := fs.convert(end, vt, types.TLong)
	step64 := fs.convert(step, vt, types.TLong)

	// A step of 0 would never end the loop: error 5.
	zeroStep, stepOK := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.v(ir.OpEq, ir.I32, step64, fs.i64(0)), zeroStep, stepOK)
	fs.start(zeroStep)
	fs.raise(fs.i32(5))
	fs.start(stepOK)

	// n iterations, K = min(n, 64) chunks. The distance of the bounds is an unsigned 64-bit
	// value (a wrapping subtraction is exact for it) and so is the size of the step, so the
	// count is right for every pair of bounds and every step; more than 2^63-1 iterations
	// raise error 6.
	down := fs.v(ir.OpLt, ir.I32, step64, fs.i64(0))
	empty := fs.v(ir.OpSelect, ir.I32, down, fs.v(ir.OpLt, ir.I32, start64, end64), fs.v(ir.OpLt, ir.I32, end64, start64))
	diff := fs.parSel(down, fs.v(ir.OpSub, ir.I64, start64, end64), fs.v(ir.OpSub, ir.I64, end64, start64))
	astep := fs.parSel(down, fs.v(ir.OpNeg, ir.I64, step64), step64)
	quot := fs.udiv(diff, astep)
	tooMany, sizeOK := fs.f.NewBlock(), fs.f.NewBlock()
	over := fs.v(ir.OpOr, ir.I32, fs.v(ir.OpLt, ir.I32, quot, fs.i64(0)), fs.v(ir.OpEq, ir.I32, quot, fs.i64(math.MaxInt64)))
	fs.branch(fs.v(ir.OpSelect, ir.I32, empty, fs.i32(0), over), tooMany, sizeOK)
	fs.start(tooMany)
	fs.raise(fs.i32(6))
	fs.start(sizeOK)
	n := fs.parSel(empty, fs.i64(0), fs.v(ir.OpAdd, ir.I64, quot, fs.i64(1)))
	chunks := fs.parSel(fs.v(ir.OpLt, ir.I32, n, fs.i64(64)), n, fs.i64(64))
	kn := fs.v(ir.OpWrap, ir.I32, chunks)

	run, skip, join := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.v(ir.OpEq, ir.I32, n, fs.i64(0)), skip, run)
	fs.start(run)

	// An inline chunk decodes the snapshot into the module-level variables like a worker does:
	// the originals are kept here and put back before the results are merged and when an error
	// leaves the loop. The random state of this instance is kept the same way.
	origs := make([]*ir.Value, len(plan.reads))
	for i, s := range plan.reads {
		origs[i] = fs.load(s)
	}
	rngSave, rngLoad := l.rngFuncs()
	rng := fs.callFunc(rngSave)
	restore := func() {
		for i, s := range plan.reads {
			fs.store(s, origs[i])
		}
		fs.callFunc(rngLoad, rng)
	}

	args := []*ir.Value{start64, step64}
	for _, c := range plan.caps {
		args = append(args, fs.parLoadCap(c))
	}
	caps := fs.callFunc(plan.start, args...)
	open := l.preludeFunc("threads", "__ThrLoopOpen")
	lp := fs.callFunc(open, fs.i32(int64(k.K)), kn)
	var handler *ir.Block
	if fs.exc != nil {
		handler = fs.f.NewBlock()
		fs.exc.targets = append(fs.exc.targets, handler)
	}

	chunkF := l.preludeFunc("threads", "__ThrLoopChunk")
	fs.loopN(kn, func(c *ir.Value) {
		c64 := fs.v(ir.OpExtendS, ir.I64, c)
		// lo and hi are floor(c*n/K) and floor((c+1)*n/K)-1 without the product c*n, which
		// can overflow: n = a*K + r.
		a, r := fs.v(ir.OpDivS, ir.I64, n, chunks), fs.v(ir.OpRemS, ir.I64, n, chunks)
		bound := func(k *ir.Value) *ir.Value {
			whole := fs.v(ir.OpMul, ir.I64, k, a)
			return fs.v(ir.OpAdd, ir.I64, whole, fs.v(ir.OpDivS, ir.I64, fs.v(ir.OpMul, ir.I64, k, r), chunks))
		}
		lo := bound(c64)
		hi := fs.v(ir.OpSub, ir.I64, bound(fs.v(ir.OpAdd, ir.I64, c64, fs.i64(1))), fs.i64(1))
		first := fs.v(ir.OpAdd, ir.I64, start64, fs.v(ir.OpMul, ir.I64, lo, step64))
		last := fs.v(ir.OpAdd, ir.I64, start64, fs.v(ir.OpMul, ir.I64, hi, step64))
		asc := fs.v(ir.OpLt, ir.I32, first, last)
		vmin, vmax := fs.parSel(asc, first, last), fs.parSel(asc, last, first)
		seed := fs.rt("rt_rnd_fork", fs.v(ir.OpSub, ir.I32, fs.i32(-1), c))
		sb := fs.rt("rt_sb_new", fs.strConst(""))
		fs.rt("rt_sb_add", sb, fs.strConst("C"))
		fs.rt("rt_sb_add_i32", sb, fs.i32(int64(k.K)))
		fs.rt("rt_sb_add_i32", sb, c)
		fs.rt("rt_sb_add_i64", sb, lo)
		fs.rt("rt_sb_add_i64", sb, hi)
		fs.rt("rt_sb_add_i64", sb, seed)
		fs.rt("rt_sb_add_i32", sb, fs.dop(ir.OpDataLen, ir.I32, l.str, caps))
		fs.rt("rt_sb_add", sb, caps)
		lo32, hi32 := fs.clampI32(vmin), fs.clampI32(vmax)
		for _, a := range k.Arrays {
			fs.encSliceTop(fs.load(a), lo32, hi32, sb, a.Type.(*types.ArrayType))
		}
		fs.callFunc(chunkF, lp, c, fs.rt("rt_sb_str", sb))
	})
	fs.callFunc(l.preludeFunc("threads", "__ThrLoopWait"), lp)
	if handler != nil {
		fs.exc.targets = fs.exc.targets[:len(fs.exc.targets)-1]
	}
	restore()

	resultF := l.preludeFunc("threads", "__ThrLoopResult")
	fs.loopN(kn, func(c *ir.Value) {
		blob := fs.callFunc(resultF, lp, c)
		rd := fs.rt("rt_rd_new", blob, fs.i32(5))
		for _, r := range k.Reductions {
			part := fs.decTop(rd, r.Sym.Type)
			fs.parMerge(r, part)
		}
		for _, a := range k.Arrays {
			fs.decSliceTop(fs.load(a), rd, a.Type.(*types.ArrayType))
		}
	})
	fs.callFunc(l.preludeFunc("threads", "__ThrLoopClose"), lp)
	fs.jump(join)

	if handler != nil && len(handler.Preds) > 0 {
		// An error left the loop: the instance gets its module-level variables and its random
		// state back and the scheduler drops the loop state, then the error goes on. $wb_exc is
		// null while this runs, so the calls do not take the error for their own.
		fs.start(handler)
		x := fs.l.exc
		e := fs.gget(x.global)
		fs.gset(x.global, fs.null(x.exc))
		restore()
		fs.callFunc(l.preludeFunc("threads", "__ThrLoopAbort"), lp)
		fs.gset(x.global, e)
		fs.jump(fs.raiseTarget())
	}

	fs.start(skip)
	fs.jump(join)
	fs.start(join)
	// The loop variable ends on its sequential value, start + n*step.
	last := fs.v(ir.OpAdd, ir.I64, start64, fs.v(ir.OpMul, ir.I64, n, step64))
	fs.store(sym, fs.convert(last, types.TLong, vt))
}

// parMerge combines the partial value of reduction r of one chunk into the variable.
func (fs *fnState) parMerge(r sema.Reduction, part *ir.Value) {
	t := r.Sym.Type
	cur := fs.load(r.Sym)
	var v *ir.Value
	switch {
	case r.Name == "min" || r.Name == "max":
		op := ir.OpLt
		if r.Name == "max" {
			op = ir.OpGt
		}
		v = fs.v(ir.OpSelect, fs.l.irType(t), fs.v(op, ir.I32, part, cur), part, cur)
	default:
		op := ast.BinAdd
		if r.Op == ast.AssignMul {
			op = ast.BinMul
		}
		res, rt := fs.binary(op, cur, t, part, t)
		v = fs.convert(res, rt, t)
	}
	fs.store(r.Sym, v)
}

// lowerParBodies builds the outlined body function of every Parallel For.
func (l *lowerer) lowerParBodies() {
	if l.thr == nil || !l.prog.Threads {
		return
	}
	for _, k := range l.loopKinds() {
		if l.cancelled() {
			return
		}
		l.lowerParBody(k)
	}
}

// lowerParBody builds <parent>$par<k>(lo, hi, start, step, captures..., slices..., out): it runs
// the iterations lo..hi, then writes the reductions and the written rows to out.
func (l *lowerer) lowerParBody(k *sema.ParKind) {
	plan := l.parPlanOf(k)
	p := k.Proc
	f := plan.body
	fs := newFnState(l, p, f)
	fs.asLocal = plan.local
	entry := f.Entry()
	fs.sealed[entry] = true
	fs.b = entry
	params := entry.Params
	lo, hi, start, step := params[0], params[1], params[2], params[3]
	i := 4
	for _, s := range plan.caps {
		fs.writeVar(s, params[i])
		i++
	}
	for _, a := range k.Arrays {
		fs.writeVar(a, params[i])
		i++
	}
	out := params[i]
	for _, s := range k.Locals {
		fs.writeVar(s, fs.zero(s.Type))
	}
	for _, r := range k.Reductions {
		if r.Name != "" {
			if !hasSymbol(plan.caps, r.Sym) {
				panic(internalf("reduction %s of kind %d has no start value", r.Sym.Name, k.K))
			}
			continue
		}
		if r.Op == ast.AssignMul {
			fs.writeVar(r.Sym, fs.convert(fs.i32(1), types.TInteger, r.Sym.Type))
		} else {
			fs.writeVar(r.Sym, fs.zero(r.Sym.Type))
		}
	}
	fs.exit = f.NewBlock()
	fs.excBegin()

	iv := &tempVar{t: types.TLong}
	fs.writeVar(iv, lo)
	head, body, done := f.NewBlock(), f.NewBlock(), f.NewBlock()
	fs.jump(head)
	fs.b = head
	idx := fs.readVar(iv)
	fs.branch(fs.v(ir.OpGt, ir.I32, idx, hi), done, body)
	fs.start(body)
	v := fs.v(ir.OpAdd, ir.I64, start, fs.v(ir.OpMul, ir.I64, idx, step))
	fs.store(plan.vsym, fs.convert(v, types.TLong, plan.vsym.Type))
	fs.stmts(p.Body)
	fs.writeVar(iv, fs.v(ir.OpAdd, ir.I64, idx, fs.i64(1)))
	fs.jump(head)
	fs.seal(head)
	fs.start(done)

	for _, r := range k.Reductions {
		fs.encTop(fs.load(r.Sym), r.Sym.Type, out)
	}
	for _, a := range k.Arrays {
		fs.encTop(fs.load(a), a.Type, out)
	}
	fs.finishLabels()
	fs.jump(fs.exit)
	fs.seal(fs.exit)
	fs.b = fs.exit
	fs.exit.SetReturn()
	fs.flushReplaced()
	fs.excEnd()
	f.RemoveUnreachable()
}

// fillLoopStart builds $par_start_<k>(start, step, captures...) -> payload: start and step, the
// encoded captures and the snapshot of the globals the loop code reads. A copy that cannot be
// made raises error 5 here, at the site.
func (l *lowerer) fillLoopStart(k *sema.ParKind) {
	plan := l.parPlanOf(k)
	f := plan.start
	l.fillFunc(f, func(fs *fnState) {
		params := f.Entry().Params
		sb := fs.rt("rt_sb_new", fs.strConst(""))
		fs.rt("rt_sb_add_i64", sb, params[0])
		fs.rt("rt_sb_add_i64", sb, params[1])
		for i, s := range plan.caps {
			fs.encTop(params[2+i], s.Type, sb)
		}
		for _, s := range plan.reads {
			fs.encTop(fs.load(s), s.Type, sb)
		}
		fs.cur().SetReturn(fs.rt("rt_sb_str", sb))
	})
}

// globalNamed finds a module global by name, or nil.
func (l *lowerer) globalNamed(name string) *ir.Global {
	for _, g := range l.m.Globals {
		if g.Name == name {
			return g
		}
	}
	return nil
}

// fillLoopRun builds $par_run_<k>(rd, inline) -> reply for a loop kind. rd stands at unit 3 of
// the C message (after self): loop, chunk, lo, hi, seed, the captures string (start, step, the
// captures, the snapshot) and the slices. A chunk starts from the snapshot on every instance:
// it stores the snapshot into the globals, so what the body changes through calls is a copy.
// An inline run (self -1) leaves the originals to its site, which puts them back (parallelFor).
// The reply is "D", loop, chunk, the reductions and the written rows. inline is not used.
func (l *lowerer) fillLoopRun(k *sema.ParKind) {
	plan := l.parPlanOf(k)
	name := "$par_run_" + strconv.Itoa(k.K)
	f := l.newGen(name, []ir.Type{rdType(l), ir.I32}, []ir.Type{ir.Ref(l.str)})
	rng := l.usesRNG()
	if rng {
		rtlib.Require(l.m, "rt_rnd_set")
	}
	l.fillFunc(f, func(fs *fnState) {
		rd := f.Entry().Params[0]
		loop := fs.rt("rt_rd_i32", rd)
		chunk := fs.rt("rt_rd_i32", rd)
		lo := fs.rt("rt_rd_i64", rd)
		hi := fs.rt("rt_rd_i64", rd)
		seed := fs.rt("rt_rd_i64", rd)
		n := fs.rt("rt_rd_i32", rd)
		pos0 := fs.rt("rt_rd_pos", rd)
		buf := fs.sget(rtlib.RDType(l.m), rd, 0)
		if rng {
			fs.rt("rt_rnd_set", seed)
		}
		start := fs.rt("rt_rd_i64", rd)
		step := fs.rt("rt_rd_i64", rd)
		args := []*ir.Value{lo, hi, start, step}
		for _, s := range plan.caps {
			args = append(args, fs.decTop(rd, s.Type))
		}
		for _, s := range plan.reads {
			fs.store(s, fs.decTop(rd, s.Type))
		}
		rows := fs.rt("rt_rd_new", buf, fs.v(ir.OpAdd, ir.I32, pos0, n))
		for _, a := range k.Arrays {
			args = append(args, fs.decTop(rows, a.Type))
		}
		sb := fs.rt("rt_sb_new", fs.strConst(""))
		fs.rt("rt_sb_add", sb, fs.strConst("D"))
		fs.rt("rt_sb_add_i32", sb, loop)
		fs.rt("rt_sb_add_i32", sb, chunk)
		args = append(args, sb)
		fs.callFunc(plan.body, args...)
		fs.cur().SetReturn(fs.rt("rt_sb_str", sb))
	})
}
