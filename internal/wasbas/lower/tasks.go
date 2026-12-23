package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

type taskCalls struct {
	poll, drain, ready, pause, resume, delay *ir.Func
}

func (l *lowerer) declareTasks() {
	for _, ct := range l.prog.Classes {
		if ct.IRName() == "@tasks.TaskBase" {
			l.tasks = &taskCalls{
				delay:  l.preludeFunc("tasks", "__TaskDelay"),
				poll:   l.preludeFunc("tasks", "__TaskPoll"),
				drain:  l.preludeFunc("tasks", "__TaskDrain"),
				ready:  l.preludeFunc("tasks", "__TaskReady"),
				pause:  l.preludeFunc("tasks", "__TaskPause"),
				resume: l.preludeFunc("tasks", "__TaskResume"),
			}
			return
		}
	}
}

func (fs *fnState) inTask() bool {
	if fs.l.tasks == nil || fs.proc == nil || fs.proc.Role != sema.RoleLambda {
		return false
	}
	e := fs.l.closures().expr[fs.proc]
	return e != nil && e.Async
}

func (fs *fnState) pauseTask() {
	fs.callFunc(fs.l.tasks.pause)
	fs.callFunc(fs.l.tasks.resume)
}

func (fs *fnState) splitTask() {
	l := fs.l
	resume.SplitTask(fs.f, l.funcs[fs.proc.Parent], l.tasks.pause, func(b *ir.Block) {
		// The task consumes this temporary result before checking its paused
		// flag. TYPE copies and array reads require actual initialized values.
		fs.b = b
		var results []*ir.Value
		if res := fs.proc.Result; res != nil {
			results = append(results, fs.zero(res.Type))
		}
		fs.cur().SetReturn(results...)
	})
}

// Evaluate the awaitable once. If it is pending, return to the FIFO and
// recheck the same object on resumption. The check after the suspension is
// inside the user's current exception region, so cancellation runs Finally.
func (fs *fnState) await(sel *ast.SelectorExpr) (*ir.Value, types.Type) {
	l := fs.l
	getter := l.info.Props[sel].Get
	obj, t := fs.receiver(getter)
	ct := t.(*types.ClassType)
	test, pending, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.jump(test)
	fs.b = test
	var ready *ir.Value
	if getter.Proc.Module.Name == "tasks" {
		ready = fs.callFunc(l.tasks.ready, fs.refTo(obj, l.tasks.ready.Params[0].Heap))
	} else {
		// Thread and AI Job have their own host-backed, nonblocking poll.
		p := l.memberProc(ct.Lookup("Done")[0], false)
		ready = fs.callFunc(l.funcs[p], fs.convert(obj, t, p.Me.Type))
	}
	fs.branch(ready, done, pending)
	fs.start(pending)
	fs.pauseTask()
	fs.jump(test)
	fs.seal(test)
	fs.start(done)
	me, f := fs.callee(getter, obj, t)
	return fs.finishCall(getter, f, me, nil, nil)
}
