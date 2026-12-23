package interp

import (
	"context"
	"fmt"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// Run executes m at m.Level. It never panics (panics become StopInternal).
// L0 and L1 run suspending imports synchronously. L2 runs through the driver in l2.go,
// which implements wb_main/wb_resume (Part 0 §5.4).
func Run(ctx context.Context, m *ir.Module, opts Options) (res Result) {
	res = Result{Stop: StopInternal, Commands: map[string]int{}, Log: host.CommandLog{Counts: map[string]int{}, Last: []host.Command{}}, AssetsMissing: []string{}}
	defer func() {
		if r := recover(); r != nil {
			res.Stop, res.Internal = StopInternal, fmt.Sprint(r)
		}
	}()
	if m == nil || m.Entry == nil {
		res.Internal = "module without $main"
		return res
	}
	it, err := newInterp(ctx, m, opts)
	if err != nil {
		res.Internal = err.Error()
		return res
	}
	mc := host.NewMachine(host.MachineOptions{Stdin: opts.Stdin, Keys: opts.Keys, StartMs: opts.StartMs, MaxOutput: it.opts.MaxOutput, MaxFrames: opts.MaxFrames, KeyEvents: opts.KeyEvents, Assets: opts.Assets})
	it.mc = mc
	defer it.parShutdown()
	if opts.AI != nil {
		defer opts.AI.Close()
	}
	if m.Level == ir.L2 {
		d := newDriver(it, mc)
		it.host = d.call
		res = it.result(d.run(), mc)
		res.Suspends, res.Slices = d.suspends, it.commands["wb.slice"]
		return res
	}
	it.host = func(x *interp, h *ir.HostImport, args []any) []any { return x.hostCall(mc, h, args) }
	return it.result(it.protect(func() { it.callFunc(m.Entry, nil) }), mc)
}

// result runs the QB flush (qbFlush, P4c Part 0 section 8.3) and then fills
// the Result of a run that ended with sig.
func (it *interp) result(sig *stopSignal, mc *host.Machine) Result {
	sig = it.qbFlush(sig, mc)
	res := Result{Stop: StopDone, Stdout: mc.Stdout(), Screen: mc.Screen.Render(), ScreenTouched: mc.Touched, Steps: it.steps, VirtualMs: mc.ClockMs, Commands: it.commands, Frames: mc.Media.Frames(), Log: mc.Media.Log(), AssetsMissing: mc.Media.AssetsMissing()}
	res.PixelHash, res.QBFrame = mc.Media.PixelHash(), mc.Media.QBFrame()
	if sig != nil {
		res.Stop, res.ExitCode, res.Error = sig.reason, sig.exit, sig.err
		if sig.reason == StopInternal {
			res.Internal = sig.msg
		}
	}
	return res
}

func (it *interp) newStr(u []uint16) *strObj {
	it.alloc(16 + 8*int64(len(u)))
	return &strObj{u: u}
}

func (it *interp) hostErr(err error) {
	switch err {
	case nil:
	case host.ErrOutputLimit:
		it.halt(StopOutputLimit, "output limit exceeded")
	case host.ErrInputExhausted:
		it.halt(StopInputExhausted, "no input line left")
	default:
		it.halt(StopInternal, err.Error())
	}
}

func argI32(args []any, i int) int32 { return int32(args[i].(int64)) }

// hostCall performs one import synchronously and returns its logical results.
// At L2 the driver uses it to complete suspending requests; the res_* fetches are the driver's.
func (it *interp) hostCall(mc *host.Machine, h *ir.HostImport, args []any) []any {
	if h.Module == "wb_host" {
		return it.serviceCall(h, args)
	}
	if it.pin != nil && it.pin.id != 0 && refusedInThread(h.Module) {
		it.raise(73, -1)
	}
	if h.Module == "wb" && h.Name == "scalar_op" {
		text := types.ScalarOp(argStr(args, 0), argStr(args, 1), argStr(args, 2), argStr(args, 3))
		return []any{it.newStr(host.UTF16(text))}
	}
	if h.Module == "wb" && (h.Name == "format_i64" || h.Name == "format_f64") {
		spec := argStr(args, 1)
		var s string
		if h.Name == "format_i64" {
			s = host.FormatNumber(args[0].(int64), 0, true, spec)
		} else {
			s = host.FormatNumber(0, args[0].(float64), false, spec)
		}
		return []any{it.newStr(host.UTF16(s))}
	}
	switch h.Registry {
	case host.IdxPrintStr:
		it.hostErr(mc.Print(args[0].(*strObj).u))
	case host.IdxPrintZone:
		it.hostErr(mc.PrintZone())
	case host.IdxCls:
		mc.Cls()
	case host.IdxLocate:
		return []any{int64(mc.Locate(argI32(args, 0), argI32(args, 1)))}
	case host.IdxColor:
		return []any{int64(mc.Color(argI32(args, 0), argI32(args, 1)))}
	case host.IdxWidth:
		return []any{int64(mc.Width(argI32(args, 0), argI32(args, 1)))}
	case host.IdxInputLine:
		line, err := mc.ReadLine()
		it.hostErr(err)
		return []any{it.newStr(line)}
	case host.IdxInkey:
		return []any{it.newStr(mc.InKey())}
	case host.IdxSleep:
		mc.Sleep(argI32(args, 0))
	case host.IdxTimer:
		return []any{mc.Timer()}
	case host.IdxSlice:
		it.fuel = int64(it.opts.Fuel)
	case host.IdxRtError:
		it.raise(int(argI32(args, 0)), int(argI32(args, 1)))
	case host.IdxErrTake:
		n := it.errTaken
		it.errTaken = 0
		return []any{int64(n)}
	case host.IdxRtExc:
		e := it.rtErr(int(argI32(args, 0)), int(argI32(args, 1)))
		e.Message = argStr(args, 2)
		panic(stopSignal{reason: StopError, err: e})
	case host.IdxEnd:
		panic(stopSignal{reason: StopDone, exit: int(argI32(args, 0))})
	case host.IdxMathSin, host.IdxMathCos, host.IdxMathTan, host.IdxMathAtan, host.IdxMathExp, host.IdxMathLog:
		return []any{host.MathF64(h.Registry, args[0].(float64), 0)}
	case host.IdxMathPow:
		return []any{host.MathF64(h.Registry, args[0].(float64), args[1].(float64))}
	case host.IdxFmtF64:
		return []any{it.newStr(host.FormatF64(args[0].(float64)))}
	case host.IdxFmtF32:
		return []any{it.newStr(host.FormatF32(args[0].(float64)))}
	case host.IdxParseF64:
		return []any{host.ParseF64(args[0].(*strObj).u)}
	default:
		if res, ok := it.parCall(h, args); ok {
			return res
		}
		if res, ok := it.g3dCall(mc, h, args); ok {
			return res
		}
		if res, ok := it.deviceCall(mc, h, args); ok {
			return res
		}
		if res, ok := it.aiCall(mc, h, args); ok {
			return res
		}
		if res, ok := it.ttsCall(h, args); ok {
			return res
		}
		if res, ok := it.mediaCall(mc, h, args); ok {
			return res
		}
		it.halt(StopInternal, "host import "+h.FullName()+" cannot run at "+it.m.Level.String())
	}
	return nil
}
