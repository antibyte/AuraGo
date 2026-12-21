package interp

import (
	"sort"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// Thread instances (threads design section 6, plan T9). Every instance is a clone of the
// interpreter that runs on its own goroutine, but only the baton holder runs: a goroutine
// that gives up the baton parks on its wake channel until another instance hands it back.
// The order in which instances run depends on nothing but the program, so every level, chaos
// seed and run prints the same text.
//
// Scheduling rules (the JS in-thread fallback mirrors them):
//   - Instances are ordered by id, main (0) first. "Next" means the next id after the caller,
//     wrapping from the last worker to main, that is ready.
//   - An instance is ready when it is running or preempted, when it is new, or when it is
//     blocked in wait(1) and its queue is no longer empty.
//   - wait(1) with a message queued returns at once. With an empty queue the caller blocks and
//     the baton goes to the next ready instance. When none is ready, every instance is blocked
//     and every queue is empty: main raises error 81 at its statement (a worker wakes main
//     with that error).
//   - wait(0) passes the baton to the next ready instance, if there is one, and the caller
//     stays ready.
//   - A worker that ran parQuantum steps hands the baton on at the next poll point (every
//     65,536 steps) the same way as wait(0). Main is never preempted.
//   - A worker that ends (runtime error: F message, other end: X message) posts to main and hands
//     the baton to the next ready instance.
//   - kill(w) ends worker w at once (running goroutine unwound before kill returns) and drops
//     its queue. Finished, unknown and own ids are ignored.

// parQuantum is the number of steps after which a worker hands the baton on.
const parQuantum = 100_000

// parMaxLive is the number of live workers spawn allows.
const parMaxLive = 64

// stopKilled unwinds the goroutine of a killed instance; it never reaches a Result.
const stopKilled StopReason = "par_killed"

const (
	parReady = iota
	parBlocked
	parDone
)

type parMsg struct {
	from int
	u    []uint16
}

// parInst is one instance of its scheduler.
type parInst struct {
	id       int
	it       *interp
	state    int
	q        []parMsg
	last     int
	wake     chan struct{}
	exited   chan struct{}
	killed   bool
	deadlock bool
	posts    int
	// waitStmt is the statement of the instance's pending wait(1); main raises error 81 there.
	waitStmt int
}

func (in *parInst) ready() bool {
	return in.state == parReady || (in.state == parBlocked && len(in.q) > 0)
}

// parSched is the scheduler shared by all instances of a run. live holds main and every
// instance that has not ended, ordered by id; ended instances leave it, so the scans of spawn
// and pick stay short however many threads a program has started. Ids ascend and are never
// reused (nextID).
type parSched struct {
	mc       *host.Machine
	live     []*parInst
	nextID   int
	gone     []chan struct{} // exited channels of ended instances whose goroutine may still be unwinding
	fatal    *stopSignal
	spawned  int
	stopping bool
}

// find returns the live instance with the given id, or nil.
func (s *parSched) find(id int) *parInst {
	i := sort.Search(len(s.live), func(i int) bool { return s.live[i].id >= id })
	if i < len(s.live) && s.live[i].id == id {
		return s.live[i]
	}
	return nil
}

// retire takes an ended instance out of live; shutdown still waits for its goroutine.
func (s *parSched) retire(in *parInst) {
	i := sort.Search(len(s.live), func(i int) bool { return s.live[i].id >= in.id })
	if i < len(s.live) && s.live[i] == in {
		s.live = append(s.live[:i], s.live[i+1:]...)
	}
	s.gone = append(s.gone, in.exited)
}

// self returns the scheduler and the calling instance, creating them for main on first use.
func (it *interp) self() (*parSched, *parInst) {
	if it.par == nil {
		s := &parSched{mc: it.mc}
		in := &parInst{id: 0, it: it, wake: make(chan struct{}, 1), exited: make(chan struct{})}
		s.live, s.nextID = []*parInst{in}, 1
		it.par, it.pin = s, in
	}
	return it.par, it.pin
}

func (it *interp) cores() int {
	if it.opts.Cores > 0 {
		return it.opts.Cores
	}
	return 4
}

// parCall runs the wb_par rows.
func (it *interp) parCall(h *ir.HostImport, args []any) ([]any, bool) {
	if h.Module != "wb_par" {
		return nil, false
	}
	switch h.Registry {
	case host.IdxParCores:
		return []any{int64(it.cores())}, true
	case host.IdxParSpawn:
		return []any{int64(it.parSpawn())}, true
	case host.IdxParPost:
		s, in := it.self()
		s.post(in, int(argI32(args, 0)), args[1].(*strObj).u)
		if in.id != 0 && it.opts.ParWorkerLife > 0 {
			if in.posts++; in.posts >= it.opts.ParWorkerLife {
				panic(stopSignal{reason: StopDone})
			}
		}
	case host.IdxParRecv:
		_, in := it.self()
		if len(in.q) == 0 {
			return []any{it.newStr(nil)}, true
		}
		m := in.q[0]
		in.q = in.q[1:]
		in.last = m.from
		return []any{it.newStr(m.u)}, true
	case host.IdxParFrom:
		_, in := it.self()
		return []any{int64(in.last)}, true
	case host.IdxParWait:
		s, in := it.self()
		if argI32(args, 0) != 0 {
			in.waitStmt = int(argI32(args, 1))
			s.wait1(in)
		} else {
			s.wait0(in)
		}
	case host.IdxParKill:
		s, in := it.self()
		s.kill(in, int(argI32(args, 0)))
	case host.IdxParStat:
		// The IDE indicator has no reader here.
	default:
		return nil, false
	}
	return nil, true
}

// parSpawn creates a worker instance, or returns 0 when none is possible.
func (it *interp) parSpawn() int {
	s, _ := it.self()
	if it.m.ParRoot() == nil {
		return 0
	}
	if len(s.live)-1 >= parMaxLive {
		return 0
	}
	if lim := it.opts.ParSpawnLimit; lim > 0 && s.spawned >= lim {
		return 0
	}
	s.spawned++
	// Forget the goroutines that have unwound by now.
	kept := s.gone[:0]
	for _, ch := range s.gone {
		select {
		case <-ch:
		default:
			kept = append(kept, ch)
		}
	}
	s.gone = kept
	id := s.nextID
	s.nextID++
	c := *it
	c.par, c.opts = s, it.opts
	c.opts.Seed = it.opts.Seed ^ (uint64(id) * chaosStream)
	c.gI, c.gF, c.gR = make([]int64, len(it.gI)), make([]float64, len(it.gF)), make([]any, len(it.gR))
	c.mode, c.fuel, c.cont, c.depth, c.stmt, c.errTaken = ir.ModeRun, int64(it.opts.Fuel), nil, 0, -1, 0
	c.tmpI, c.tmpF, c.tmpR = nil, nil, nil
	c.gui = guiState{}
	c.opts.AI, c.aiSt = nil, nil // an instance has no provider and its own, empty job table (G18)
	in := &parInst{id: id, it: &c, wake: make(chan struct{}, 1), exited: make(chan struct{})}
	c.pin = in
	s.live = append(s.live, in)
	go s.runWorker(in)
	return id
}

// runWorker is the goroutine of a worker instance.
func (s *parSched) runWorker(in *parInst) {
	defer close(in.exited)
	<-in.wake
	if in.killed || s.stopping {
		return
	}
	c := in.it
	root := c.m.ParRoot()
	var sig *stopSignal
	if c.m.Level == ir.L2 {
		d := newDriver(c, s.mc)
		d.entry = root
		c.host = d.call
		sig = d.run()
	} else {
		mc := s.mc
		c.host = func(x *interp, h *ir.HostImport, args []any) []any { return x.hostCall(mc, h, args) }
		sig = c.protect(func() { c.callFunc(root, nil) })
	}
	if sig != nil && sig.reason == stopKilled {
		return
	}
	s.finish(in, sig)
}

// parI32 appends an i32 as two UTF-16 units, low unit first.
func parI32(u []uint16, v int32) []uint16 {
	return append(u, uint16(uint32(v)), uint16(uint32(v)>>16))
}

// finish ends worker in, which holds the baton, after its root stopped with sig.
func (s *parSched) finish(in *parInst, sig *stopSignal) {
	main := s.live[0]
	in.state = parDone
	in.q = nil
	s.retire(in)
	if sig != nil && sig.reason != StopError && sig.reason != StopDone {
		s.fatal = sig
		s.hand(in, main)
		return
	}
	msg := []uint16{'X'}
	if sig != nil && sig.reason == StopError && sig.err != nil {
		e := sig.err
		msg = parI32([]uint16{'F'}, int32(e.Number))
		msg = parI32(msg, int32(e.Stmt))
		text := []uint16(nil)
		if e.Number == 1000 {
			text = host.UTF16(e.Message)
		}
		msg = parI32(msg, int32(len(text)))
		msg = append(msg, text...)
	}
	main.q = append(main.q, parMsg{from: in.id, u: msg})
	next := s.pick(in)
	if next == nil {
		next = main
	}
	s.hand(in, next)
}

// pick returns the next ready instance after in, cycling by id, or nil. in may have ended
// and left live already.
func (s *parSched) pick(in *parInst) *parInst {
	n := len(s.live)
	start := sort.Search(n, func(i int) bool { return s.live[i].id > in.id })
	for k := 0; k < n; k++ {
		if c := s.live[(start+k)%n]; c != in && c.ready() {
			return c
		}
	}
	return nil
}

// hand gives the baton from one instance to another; the budgets travel with it.
func (s *parSched) hand(from, to *parInst) {
	to.it.steps, to.it.heap = from.it.steps, from.it.heap
	to.it.qStart = to.it.steps
	if len(s.live) > 0 { // main alone moves the deadline (aiTimed); the others follow it
		to.it.deadline = s.live[0].it.deadline
	}
	select {
	case to.wake <- struct{}{}:
	default:
	}
}

// park blocks in until the baton returns and then applies what happened meanwhile.
func (s *parSched) park(in *parInst) {
	<-in.wake
	if in.id != 0 {
		if in.killed || s.stopping {
			panic(stopSignal{reason: stopKilled})
		}
		return
	}
	if s.fatal != nil {
		panic(*s.fatal)
	}
	if in.deadlock {
		in.deadlock = false
		in.it.raise(81, in.waitStmt)
	}
}

func (s *parSched) post(from *parInst, to int, u []uint16) {
	t := s.find(to)
	if t == nil {
		return
	}
	t.q = append(t.q, parMsg{from: from.id, u: append([]uint16(nil), u...)})
}

func (s *parSched) wait0(in *parInst) {
	if next := s.pick(in); next != nil {
		s.hand(in, next)
		s.park(in)
	}
}

func (s *parSched) wait1(in *parInst) {
	for len(in.q) == 0 {
		in.state = parBlocked
		next := s.pick(in)
		if next == nil {
			if in.id == 0 {
				in.state = parReady
				in.it.raise(81, in.waitStmt)
			}
			main := s.live[0]
			main.deadlock = true
			s.hand(in, main)
			s.park(in)
			continue
		}
		s.hand(in, next)
		s.park(in)
	}
	in.state = parReady
}

// parYield is the quantum hand-off of a worker.
func (it *interp) parYield() {
	s, in := it.par, it.pin
	if next := s.pick(in); next != nil {
		s.hand(in, next)
		s.park(in)
		return
	}
	it.qStart = it.steps
}

func (s *parSched) kill(self *parInst, w int) {
	if w <= 0 || w == self.id {
		return
	}
	t := s.find(w)
	if t == nil {
		return
	}
	t.state, t.killed, t.q = parDone, true, nil
	s.retire(t)
	select {
	case t.wake <- struct{}{}:
	default:
	}
	<-t.exited
}

// parShutdown reaps every worker goroutine at the end of a run.
func (it *interp) parShutdown() {
	s := it.par
	if s == nil {
		return
	}
	s.stopping = true
	for _, in := range s.live[1:] {
		in.killed = true
		select {
		case in.wake <- struct{}{}:
		default:
		}
		<-in.exited
	}
	for _, ch := range s.gone {
		<-ch
	}
}

// refusedInThread reports whether a host module raises error 73 inside a thread instance. The browser refuses every
// non-core host import in a thread worker (par.js createWorkerHost); Go covers the modules of the AI, media and
// speech features here. The older modules (graphics, sound, network) are not covered yet: widening the rule is this
// list.
func refusedInThread(module string) bool {
	switch module {
	case "wb_ai", "wb_mic", "wb_cam", "wb_tts":
		return true
	}
	return false
}
