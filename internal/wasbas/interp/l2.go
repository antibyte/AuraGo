package interp

import (
	"math/rand/v2"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// chaosStream is the second PCG seed word of Part 0 §4.9.
const chaosStream = 0x9E3779B97F4A7C15

// driver plays the host side of the L2 protocol (Part 0 §5.4) for one run.
type driver struct {
	it       *interp
	entry    *ir.Func
	mc       *host.Machine
	rng      *rand.Rand
	req      *ir.HostImport
	args     []any
	pending  any
	ready    bool
	suspends int
}

func newDriver(it *interp, mc *host.Machine) *driver {
	d := &driver{it: it, mc: mc, entry: it.m.Entry}
	if it.opts.Chaos {
		d.rng = rand.New(rand.NewPCG(it.opts.Seed, chaosStream))
	}
	return d
}

func isFetch(h *ir.HostImport) bool {
	return h.Registry == host.IdxResI32 || h.Registry == host.IdxResF64 || h.Registry == host.IdxResStr
}

// call is the hostFunc at L2. Suspending imports return a status (0 = continue, 1 = suspend);
// the res_* fetches hand out the stored result; everything else runs synchronously.
func (d *driver) call(it *interp, h *ir.HostImport, args []any) []any {
	switch {
	case isFetch(h):
		if !d.ready {
			it.halt(StopInternal, h.FullName()+" without a pending result")
		}
		v := d.pending
		d.pending, d.ready = nil, false
		return []any{v}
	case h.Suspends:
		if d.req != nil {
			it.halt(StopInternal, "suspending call while a request is pending")
		}
		if d.rng != nil && d.rng.Uint64()&1 == 1 {
			d.req, d.args = h, args
			return []any{int64(1)}
		}
		d.complete(h, args)
		return []any{int64(0)}
	}
	return it.hostCall(d.mc, h, args)
}

// complete performs a suspending request and stores its logical result for the fetch.
func (d *driver) complete(h *ir.HostImport, args []any) {
	res := d.it.hostCall(d.mc, h, args)
	if h.Fetch == "" {
		return
	}
	if len(res) != 1 {
		d.it.halt(StopInternal, h.FullName()+" produced no result to fetch")
	}
	d.pending, d.ready = res[0], true
}

// perform carries out the pending request, as the host does before calling wb_resume.
func (d *driver) perform() {
	h, args := d.req, d.args
	d.req, d.args = nil, nil
	d.complete(h, args)
}

// enter is wb_main (resume false) or wb_resume (resume true). It reports whether $main suspended.
func (d *driver) enter(resume bool) bool {
	it := d.it
	if resume {
		if it.mode != ir.ModeUnwinding || len(it.cont) == 0 {
			it.halt(StopInternal, "wb_resume precondition failed")
		}
		it.mode = ir.ModeRewinding
	} else if it.mode != ir.ModeRun || len(it.cont) != 0 {
		it.halt(StopInternal, "wb_main precondition failed")
	}
	it.fuel = int64(it.opts.Fuel)
	it.callFunc(d.entry, nil)
	switch {
	case it.mode == ir.ModeUnwinding:
		if len(it.cont) == 0 {
			it.halt(StopInternal, "suspended without a saved frame")
		}
		if d.req == nil {
			it.halt(StopInternal, "suspended without a pending request")
		}
		return true
	case it.mode == ir.ModeRewinding:
		it.halt(StopInternal, "resume did not reach the suspended call")
	case len(it.cont) != 0:
		it.halt(StopInternal, "frames left on the continuation stack")
	}
	return false
}

// run calls wb_main, then performs each pending request and calls wb_resume until $main finishes.
func (d *driver) run() *stopSignal {
	resume := false
	for {
		suspended := false
		if sig := d.it.protect(func() { suspended = d.enter(resume) }); sig != nil {
			return sig
		}
		if !suspended {
			return nil
		}
		d.suspends++
		if sig := d.it.protect(d.perform); sig != nil {
			return sig
		}
		resume = true
	}
}
