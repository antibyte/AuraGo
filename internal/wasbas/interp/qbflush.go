package interp

import (
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// qbFlush runs the module's QB flush (ir.Module.QBFlush, the export
// wb_qb_flush) once after a run that ended with sig (P4c Part 0 section 8.3,
// F.5). It runs at every level unless the run stopped with StopInternal. The
// flush starts at depth 0 with a fresh step budget and calls the host imports
// directly, also at L2; the run's step count is kept. A stop inside the flush
// turns the result into StopInternal with the message "wb_qb_flush: ...".
func (it *interp) qbFlush(sig *stopSignal, mc *host.Machine) *stopSignal {
	f := it.m.QBFlush
	if f == nil || (sig != nil && sig.reason == StopInternal) {
		return sig
	}
	steps := it.steps
	it.steps, it.depth = 0, 0
	it.host = func(x *interp, h *ir.HostImport, args []any) []any { return x.hostCall(mc, h, args) }
	stop := it.protect(func() { it.callFunc(f, nil) })
	it.steps = steps
	if stop == nil {
		return sig
	}
	msg := stop.msg
	if stop.err != nil {
		msg = stop.err.Message
	}
	if msg == "" {
		msg = string(stop.reason)
	}
	return &stopSignal{reason: StopInternal, msg: "wb_qb_flush: " + msg}
}
