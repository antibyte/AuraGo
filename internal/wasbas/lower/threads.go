package lower

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// Thread lowering (threads design sections 4.5 to 4.7, plan T8). A start site calls
// $par_start_<k>, which copies the arguments and the globals that thread code reads into a
// payload and hands it to ThreadBase.__Start. A worker instance runs $par_root, whose loop
// answers every message through $par_dispatch, which picks $par_run_<k> by the kind in the
// message. The bodies of the generated functions are built after all procedures are lowered
// (fillThreads), like the statement tables.

// thrState is the thread part of the lowerer; it exists when the program includes the threads
// prelude module.
type thrState struct {
	// ustmt is $par_ustmt: the statement of the last user call into the threads prelude, so a
	// ThreadError raised there points at the user's statement (plan C9, "at the reading
	// statement").
	ustmt *ir.Global
	// mod holds the IR functions of the threads prelude procedures.
	mod map[*ir.Func]bool
	// pump is __ParPump when the program starts threads, else nil.
	pump *ir.Func
	// types is the Thread(Of R) class of each kind.
	types map[int]*types.ClassType
	// started and filled track the generated functions by name.
	filled map[string]bool
	// errClass is the prelude class ThreadError.
	errClass *types.ClassType
	// plans and byProc describe the Parallel For kinds (parallel.go).
	plans  map[int]*parPlan
	byProc map[*sema.Proc]*sema.ParKind
}

// inThreadsModule reports whether m is the threads prelude module.
func inThreadsModule(m *sema.Module) bool {
	return m != nil && m.Name == "threads" && strings.HasPrefix(m.Key, "@prelude/")
}

// declareThreads makes the thread state after every procedure has its IR function.
func (l *lowerer) declareThreads() {
	if !l.hasPrelude("threads") {
		return
	}
	t := &thrState{mod: map[*ir.Func]bool{}, types: map[int]*types.ClassType{}, filled: map[string]bool{}}
	for _, p := range l.prog.Procs {
		if p.Role != sema.RoleLambda && inThreadsModule(p.Module) {
			if f := l.funcs[p]; f != nil {
				t.mod[f] = true
			}
		}
	}
	for _, ct := range l.prog.Classes {
		if ct.IRName() == "@threads.ThreadError" {
			t.errClass = ct
		}
	}
	t.ustmt = l.m.AddGlobal("$par_ustmt", ir.I32)
	if l.prog.Threads {
		t.pump = l.preludeFunc("threads", "__ParPump")
		for _, ts := range l.info.Threads {
			if ts.Kind != nil {
				t.types[ts.Kind.K] = ts.Type
			}
		}
	}
	l.thr = t
	if l.prog.Threads {
		l.declareParallel()
	}
}

// inThreads reports whether the function being lowered belongs to the threads prelude.
func (fs *fnState) inThreads() bool {
	return fs.proc != nil && inThreadsModule(fs.proc.Module)
}

// noteThreadCall records the statement of a user call into the threads prelude.
func (fs *fnState) noteThreadCall(f *ir.Func) {
	if t := fs.l.thr; t != nil && fs.proc != nil && t.mod[f] && !fs.inThreads() {
		fs.gset(t.ustmt, fs.stmtVal())
	}
}

// pumpAfter emits the pump hook after the host call name (threads design section 4.7): Sleep,
// Flip and Input let messages for the main program move.
func (fs *fnState) pumpAfter(name string) {
	t := fs.l.thr
	if t == nil || t.pump == nil || fs.proc == nil || fs.inThreads() || fs.ins != nil {
		return
	}
	switch name {
	case "wb.sleep", "wb_gfx.flip", "wb.input_line":
		fs.callFunc(t.pump)
	}
}

// threadStart lowers "Thread F(args)": the arguments are evaluated in parameter order, then
// $par_start_<k> copies them and starts the thread. The value is the Thread(Of R) handle.
func (fs *fnState) threadStart(n ast.Node) (*ir.Value, types.Type) {
	ts := fs.l.info.Threads[n]
	if ts == nil || ts.Kind == nil || ts.Call == nil || ts.Call.Proc == nil {
		panic(internalf("thread start without its record"))
	}
	c := ts.Call
	args, _ := fs.callArgs(c, len(c.Proc.Params))
	fs.dropExtra(c)
	f := fs.l.parStartStub(ts.Kind, ts.Type)
	return fs.callFunc(f, args...), ts.Type
}

// parStartStub is the empty function $par_start_<k>; fillThreads builds its body.
func (l *lowerer) parStartStub(k *sema.ParKind, ct *types.ClassType) *ir.Func {
	name := "$par_start_" + strconv.Itoa(k.K)
	if f := l.gen[name]; f != nil {
		return f
	}
	f := l.m.NewFunc(name, ir.FuncGen, l.paramTypes(k.Proc), []ir.Type{ir.Ref(l.classHeap(ct))})
	l.gen[name] = f
	l.thr.types[k.K] = ct
	return f
}

// fillFunc builds the body of an existing generated function.
func (l *lowerer) fillFunc(f *ir.Func, build func(fs *fnState)) {
	fs := newFnState(l, nil, f)
	entry := f.Entry()
	fs.sealed[entry] = true
	fs.b = entry
	build(fs)
	f.RemoveUnreachable()
}

// newGen makes a generated function whose body fillFunc builds later.
func (l *lowerer) newGen(name string, params, results []ir.Type) *ir.Func {
	if f := l.gen[name]; f != nil {
		return f
	}
	f := l.m.NewFunc(name, ir.FuncGen, params, results)
	l.gen[name] = f
	return f
}

// fillThreads builds the start functions, the run functions, the dispatcher and the worker
// root. It runs after the statement tables and before the unwind pass.
func (l *lowerer) fillThreads() {
	t := l.thr
	if t == nil || !l.prog.Threads {
		return
	}
	var kinds []*sema.ParKind
	for _, k := range l.prog.ParKinds {
		if k.Proc != nil {
			kinds = append(kinds, k)
		}
	}
	for _, k := range kinds {
		if k.Loop != nil {
			l.fillLoopStart(k)
			l.fillLoopRun(k)
			continue
		}
		l.fillStart(k)
		l.fillRun(k)
	}
	if l.gen["$par_rng_save"] != nil {
		l.fillRngFuncs()
	}
	l.fillDispatch(kinds)
	l.fillRoot()
}

// threadBaseStart is the IR function of ThreadBase.__Start(kind, payload).
func (l *lowerer) threadBaseStart() *ir.Func {
	for _, ct := range l.prog.Classes {
		if ct.IRName() != "@threads.ThreadBase" {
			continue
		}
		for _, m := range ct.Members {
			if strings.EqualFold(m.Name, "__Start") {
				if mi := l.prog.Members[m]; mi != nil && mi.Proc != nil && l.funcs[mi.Proc] != nil {
					return l.funcs[mi.Proc]
				}
			}
		}
	}
	panic(internalf("ThreadBase.__Start is missing"))
}

// noArgCtor is the constructor of ct without parameters, or nil.
func (l *lowerer) noArgCtor(ct *types.ClassType) *ir.Func {
	for _, m := range ct.Ctors() {
		if mi := l.prog.Members[m]; mi != nil && mi.Proc != nil && len(mi.Proc.Params) == 0 {
			return l.funcs[mi.Proc]
		}
	}
	return nil
}

// fillStart builds $par_start_<k>(params) -> handle: the payload is the encoded arguments
// followed by the snapshot of the globals the thread code reads (plan C2, tag T).
func (l *lowerer) fillStart(k *sema.ParKind) {
	ct := l.thr.types[k.K]
	if ct == nil {
		panic(internalf("thread kind %d has no start site", k.K))
	}
	f := l.parStartStub(k, ct)
	l.fillFunc(f, func(fs *fnState) {
		params := f.Entry().Params
		alloc := l.allocFunc(ct)
		obj := fs.v(ir.OpCall, alloc.Results[0])
		obj.Func = alloc
		if ctor := l.noArgCtor(ct); ctor != nil {
			fs.callFunc(ctor, obj)
		}
		sb := fs.rt("rt_sb_new", fs.strConst(""))
		for i, p := range k.Proc.Params {
			fs.encTop(params[i], p.Type, sb)
		}
		for _, s := range k.Reads {
			fs.encTop(fs.load(s), s.Type, sb)
		}
		payload := fs.rt("rt_sb_str", sb)
		start := l.threadBaseStart()
		fs.callFunc(start, fs.refTo(obj, start.Params[0].Heap), fs.i32(int64(k.K)), payload)
		fs.cur().SetReturn(obj)
	})
}

// usesRNG reports whether the program draws random numbers, which is when a thread needs its
// own generator state.
func (l *lowerer) usesRNG() bool {
	for _, n := range []string{"$rt_rnd", "$rt_rnd_arg", "$rt_rnd_seed", "$rt_randomize_timer", "$rt_rng_next"} {
		if l.m.FuncByName(n) != nil {
			return true
		}
	}
	return false
}

// fillRun builds $par_run_<k>(rd, inline) -> reply for a thread kind. rd stands at unit 3 of
// the T message: id, kind, seed, the arguments, the snapshot. The reply is "R", id and the
// encoded result (True for a Sub).
func (l *lowerer) fillRun(k *sema.ParKind) {
	name := "$par_run_" + strconv.Itoa(k.K)
	f := l.newGen(name, []ir.Type{rdType(l), ir.I32}, []ir.Type{ir.Ref(l.str)})
	l.fillFunc(f, func(fs *fnState) {
		rd := f.Entry().Params[0]
		id := fs.rt("rt_rd_i32", rd)
		fs.rt("rt_rd_i32", rd)
		seed := fs.rt("rt_rd_i64", rd)
		if l.usesRNG() {
			fs.rt("rt_rnd_set", seed)
		}
		args := make([]*ir.Value, len(k.Proc.Params))
		for i, p := range k.Proc.Params {
			args[i] = fs.decTop(rd, p.Type)
		}
		for _, s := range k.Reads {
			fs.store(s, fs.decTop(rd, s.Type))
		}
		res := fs.callFunc(l.funcs[k.Proc], args...)
		sb := fs.rt("rt_sb_new", fs.strConst(""))
		fs.rt("rt_sb_add", sb, fs.strConst("R"))
		fs.rt("rt_sb_add_i32", sb, id)
		if k.Proc.Result != nil {
			fs.encTop(res, k.Proc.Result.Type, sb)
		} else {
			fs.rt("rt_sb_add_i32", sb, fs.i32(-1))
		}
		fs.cur().SetReturn(fs.rt("rt_sb_str", sb))
	})
}

// parDispatchFunc is $par_dispatch(msg) -> reply; fillDispatch builds the body.
func (l *lowerer) parDispatchFunc() *ir.Func {
	return l.newGen("$par_dispatch", []ir.Type{ir.Ref(l.str)}, []ir.Type{ir.Ref(l.str)})
}

// fillDispatch builds $par_dispatch: a T message (tag unit 'T') runs the thread kind at unit 5 of
// its message, a C message the loop kind at unit 3 (inline when its self is -1); every other
// message and every unknown kind gives "".
func (l *lowerer) fillDispatch(kinds []*sema.ParKind) {
	f := l.parDispatchFunc()
	l.fillFunc(f, func(fs *fnState) {
		msg := f.Entry().Params[0]
		none, some, task, rest, chunk := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(fs.v(ir.OpGt, ir.I32, fs.dop(ir.OpDataLen, ir.I32, l.str, msg), fs.i32(0)), some, none)
		fs.start(some)
		tag := fs.dop(ir.OpDataGet, ir.I32, l.str, msg, fs.i32(0))
		fs.branch(fs.v(ir.OpEq, ir.I32, tag, fs.i32('T')), task, rest)
		fs.start(rest)
		fs.branch(fs.v(ir.OpEq, ir.I32, tag, fs.i32('C')), chunk, none)
		pick := func(unit int64, loops bool, inline func() *ir.Value) {
			kind := fs.rt("rt_rd_i32", fs.rt("rt_rd_new", msg, fs.i32(unit)))
			rd := fs.rt("rt_rd_new", msg, fs.i32(3))
			max := 0
			var mine []*sema.ParKind
			for _, k := range kinds {
				if (k.Loop != nil) == loops {
					mine = append(mine, k)
					if k.K > max {
						max = k.K
					}
				}
			}
			if len(mine) == 0 {
				fs.jump(none)
				return
			}
			blocks := map[int]*ir.Block{}
			cases := make([]ir.Edge, max)
			for i := range cases {
				cases[i] = ir.Edge{To: none}
			}
			for _, k := range mine {
				blocks[k.K] = fs.f.NewBlock()
				cases[k.K-1] = ir.Edge{To: blocks[k.K]}
			}
			fs.cur().SetSwitch(fs.v(ir.OpSub, ir.I32, kind, fs.i32(1)), cases, ir.Edge{To: none})
			for _, k := range mine {
				fs.start(blocks[k.K])
				r := fs.callFunc(l.gen["$par_run_"+strconv.Itoa(k.K)], rd, inline())
				fs.cur().SetReturn(r)
			}
		}
		fs.start(task)
		pick(5, false, func() *ir.Value { return fs.i32(0) })
		fs.start(chunk)
		pick(3, true, func() *ir.Value {
			self := fs.rt("rt_rd_i32", fs.rt("rt_rd_new", msg, fs.i32(1)))
			return fs.v(ir.OpEq, ir.I32, self, fs.i32(-1))
		})
		fs.start(none)
		fs.cur().SetReturn(fs.strConst(""))
	})
}

// fillRoot builds $par_root, the entry of a worker instance: the prologue of $main, then the
// worker loop of the prelude. A catchable program ends an exception that is still set through
// $wb_uncaught, so the host sees the error with its original number and line.
func (l *lowerer) fillRoot() {
	root := l.newGen("$par_root", nil, nil)
	x := l.exc
	l.fillFunc(root, func(fs *fnState) {
		if x.catchable {
			fs.host("wb.err_take")
		}
		fs.mainPrologue()
		if x.errDesc != nil {
			fs.gset(x.errDesc, fs.strConst(""))
		}
		fs.callFunc(l.preludeFunc("threads", "__ParWorkerLoop"))
		if x.catchable {
			ok, bad := fs.f.NewBlock(), fs.f.NewBlock()
			fs.branch(fs.v(ir.OpTestNull, ir.I32, fs.gget(x.global)), ok, bad)
			fs.start(bad)
			fs.v(ir.OpCall, ir.Void).Func = l.uncaughtFunc()
			fs.cur().SetUnreachable()
			fs.b = nil
			fs.start(ok)
		}
		fs.cur().SetReturn()
	})
	l.m.SetParRoot(root)
}

// parIntrinsic lowers the thread intrinsics of the threads prelude (plan C3).
func (fs *fnState) parIntrinsic(c *sema.Call, name string) (*ir.Value, types.Type) {
	arg := func(i int, t types.Type) *ir.Value {
		v, vt := fs.exprT(c.Args[i])
		return fs.convert(v, vt, t)
	}
	switch name {
	case "__parcores":
		return fs.host("wb_par.cores"), types.TInteger
	case "__parspawn":
		return fs.host("wb_par.spawn"), types.TInteger
	case "__parrecv":
		return fs.host("wb_par.recv"), types.TString
	case "__parfrom":
		return fs.host("wb_par.from"), types.TInteger
	case "__parpost":
		intrinsicArgs(c, name, 2)
		to, blob := arg(0, types.TInteger), arg(1, types.TString)
		fs.host("wb_par.post", to, blob)
	case "__parwait":
		intrinsicArgs(c, name, 1)
		fs.host("wb_par.wait", arg(0, types.TInteger), fs.gget(fs.l.thr.ustmt))
	case "__parkill":
		intrinsicArgs(c, name, 1)
		fs.host("wb_par.kill", arg(0, types.TInteger))
	case "__parstat":
		intrinsicArgs(c, name, 2)
		running, total := arg(0, types.TInteger), arg(1, types.TInteger)
		fs.host("wb_par.stat", running, total)
	case "__parfork":
		intrinsicArgs(c, name, 1)
		return fs.rt("rt_rnd_fork", arg(0, types.TInteger)), types.TLong
	case "__parencode":
		intrinsicArgs(c, name, 1)
		v, t := fs.exprT(c.Args[0])
		sb := fs.rt("rt_sb_new", fs.strConst(""))
		fs.encTop(v, t, sb)
		return fs.rt("rt_sb_str", sb), types.TString
	case "__pardecode":
		intrinsicArgs(c, name, 3)
		_, t := fs.exprT(c.Args[0])
		blob, pos := arg(1, types.TString), arg(2, types.TInteger)
		rd := fs.rt("rt_rd_new", blob, pos)
		return fs.decTop(rd, t), t
	case "__pardispatch":
		intrinsicArgs(c, name, 1)
		msg := arg(0, types.TString)
		if !fs.l.prog.Threads {
			return fs.strConst(""), types.TString
		}
		return fs.callFunc(fs.l.parDispatchFunc(), msg), types.TString
	case "__parraise":
		intrinsicArgs(c, name, 3)
		num, stmt, msg := arg(0, types.TInteger), arg(1, types.TInteger), arg(2, types.TString)
		fs.parRaise(num, stmt, msg)
	default:
		panic(internalf("unknown thread intrinsic %q", name))
	}
	return nil, types.TVoid
}

// parRaise is __ParRaise(num, stmt, msg) (plan C9): a stmt of -1 stands for the statement of
// the last user call into the threads prelude. A catchable program raises a ThreadError; any
// other program stops with the error, with the message for a user exception (1000).
func (fs *fnState) parRaise(num, stmt, msg *ir.Value) {
	t := fs.l.thr
	st := fs.v(ir.OpSelect, ir.I32, fs.v(ir.OpEq, ir.I32, stmt, fs.i32(-1)), fs.gget(t.ustmt), stmt)
	x := fs.l.exc
	if fs.exc != nil {
		te := t.errClass
		var ctor *ir.Func
		for _, m := range te.Ctors() {
			if mi := fs.l.prog.Members[m]; mi != nil && mi.Proc != nil && len(mi.Proc.Params) == 2 {
				ctor = fs.l.funcs[mi.Proc]
			}
		}
		if ctor == nil {
			panic(internalf("ThreadError.New(number, message) is missing"))
		}
		alloc := fs.l.allocFunc(te)
		obj := fs.v(ir.OpCall, alloc.Results[0])
		obj.Func = alloc
		fs.callFunc(ctor, obj, num, msg)
		fs.fieldSet(obj, x.exc, x.stmtField, st)
		fs.gset(x.global, fs.refTo(obj, fs.l.classHeap(x.exc)))
		fs.jump(fs.raiseTarget())
		return
	}
	user, other := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.v(ir.OpEq, ir.I32, num, fs.i32(1000)), user, other)
	fs.start(user)
	fs.host("wb.rt_exc", fs.i32(1000), st, msg)
	fs.cur().SetUnreachable()
	fs.b = nil
	fs.start(other)
	fs.host("wb.rt_error", num, st)
	fs.cur().SetUnreachable()
	fs.b = nil
}

// uncaughtThreadError is the ThreadError branch of $wb_uncaught (plan C9): number 1000 stops
// with the message, any other number with the number. It ends the current block; the caller
// continues in the block that is returned for any other exception.
func (l *lowerer) uncaughtThreadError(fs *fnState, e, st *ir.Value) {
	x := l.exc
	te := l.thr.errClass
	mine, rest := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.instanceOf(e, te), mine, rest)
	fs.start(mine)
	num := fs.fieldGet(fs.refTo(e, l.classHeap(x.rt)), x.rt, x.numField)
	user, other := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.v(ir.OpEq, ir.I32, num, fs.i32(1000)), user, other)
	fs.start(user)
	text := fs.callFunc(l.funcs[x.errText], e)
	fs.host("wb.rt_exc", fs.i32(1000), st, text)
	fs.cur().SetUnreachable()
	fs.b = nil
	fs.start(other)
	fs.host("wb.rt_error", num, st)
	fs.cur().SetUnreachable()
	fs.b = nil
	fs.start(rest)
}
