package interp

import (
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// logUnits is how many UTF-16 units of a String argument the command log keeps
// (P3 Part 0 section 7.8).
const logUnits = 64

// mediaCall performs one wb_gfx, wb_in, wb_snd or wb_io import on mc.Media or,
// for wb_io (P4c Part J, ioCall), on mc's store, and reports false for any
// other import. It records the call before it runs it (section 7.8) and
// charges new image pixel memory to the heap limit.
func (it *interp) mediaCall(mc *host.Machine, h *ir.HostImport, args []any) ([]any, bool) {
	if h.Registry == host.IdxFxStamp {
		mc.Media.Record(h.FullName(), logArgs(h.Registry, args))
		return resI32(mc.Media.EffectStamp(argI32(args, 0))), true
	}
	if h.Registry == host.IdxDrawParticle {
		mc.Media.Record(h.FullName(), logArgs(h.Registry, args))
		return resI32(mc.Media.DrawParticle(argI32(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3), argF64(args, 4), argI32(args, 5), argI32(args, 6), argF64(args, 7), argI32(args, 8))), true
	}
	if h.Registry >= host.IdxSynthPatch && h.Registry <= host.IdxSpeechVoice {
		if h.Registry < host.IdxSpeak {
			mc.Media.Record(h.FullName(), logArgs(h.Registry, args))
		}
		return it.studioCall(mc.Media, h.Registry, args), true
	}
	if h.Registry >= host.IdxJsonValid && h.Registry <= host.IdxNetClose {
		return it.dataCall(h.Registry, args), true
	}
	if h.Registry >= host.IdxGuiAdd && h.Registry <= host.IdxGuiEvent {
		mc.Media.Record(h.FullName(), logArgs(h.Registry, args))
		return it.guiCall(h.Registry, args), true
	}
	isIO := h.Registry >= host.IdxIoOpen && h.Registry <= host.IdxIoDeleteData
	isLive := h.Registry >= host.IdxSndLoopSound && h.Registry <= host.IdxGfxSIMDActive
	if (h.Registry < host.IdxGfxScreen || h.Registry > host.IdxSndBeep) && h.Registry != host.IdxQbPresent && !isIO && !isLive &&
		(h.Registry < host.IdxGfxFrameWidth || h.Registry > host.IdxGfxDrawSpriteQuad) {
		return nil, false
	}
	md := mc.Media
	md.Record(h.FullName(), logArgs(h.Registry, args))
	if isIO {
		return it.ioCall(mc, h.Registry, args), true
	}
	before := md.AllocatedBytes()
	res := it.media(md, h.Registry, args)
	if grown := md.AllocatedBytes() - before; grown > 0 {
		it.alloc(grown)
	}
	return res, true
}

// logArgs returns the BASIC-visible arguments of a call: without the trailing
// statement id of a Stmt row, i32 values as Int32, Strings cut to 64 UTF-16
// units and converted with unicode/utf16.Decode.
func logArgs(idx int, args []any) []any {
	n := len(args)
	if host.Registry[idx].Stmt {
		n--
	}
	out := make([]any, n)
	for i, a := range args[:n] {
		switch v := a.(type) {
		case int64:
			out[i] = int64(int32(v))
		case *strObj:
			if at, ok := logCount[host.Registry[idx].Module+"."+host.Registry[idx].Name]; ok && at == i {
				out[i] = int64(host.BlobCount(v.u))
				continue
			}
			out[i] = host.UTF8(v.u[:min(len(v.u), logUnits)])
		default:
			out[i] = a
		}
	}
	return out
}

// media dispatches one media import to md. ErrCode rows return their error
// number; Stmt rows raise their error at the statement id (P3-12); Booleans are
// -1 or 0.
func (it *interp) media(md *host.Media, idx int, args []any) []any {
	switch idx {
	case host.IdxGfxScreen:
		return resI32(md.Screen(argI32(args, 0), argI32(args, 1)))
	case host.IdxGfxScreenWidth:
		return resI32(md.ScreenWidth())
	case host.IdxGfxScreenHeight:
		return resI32(md.ScreenHeight())
	case host.IdxGfxClear:
		md.Clear(argI32(args, 0))
	case host.IdxGfxPset:
		md.PSet(argF64(args, 0), argF64(args, 1), argI32(args, 2))
	case host.IdxGfxLine:
		md.Line(argF64(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3), argI32(args, 4))
	case host.IdxGfxRect:
		md.Rect(argF64(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3), argI32(args, 4), argI32(args, 5))
	case host.IdxGfxCircle:
		md.Circle(argF64(args, 0), argF64(args, 1), argF64(args, 2), argI32(args, 3), argI32(args, 4))
	case host.IdxGfxEllipse:
		md.Ellipse(argF64(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3), argI32(args, 4), argI32(args, 5))
	case host.IdxGfxTriangle:
		md.Triangle(argF64(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3), argF64(args, 4), argF64(args, 5), argI32(args, 6), argI32(args, 7))
	case host.IdxGfxLineWidth:
		md.LineWidth(argF64(args, 0))
	case host.IdxGfxSetAlpha:
		md.SetAlpha(argF64(args, 0))
	case host.IdxGfxSetBlend:
		return resI32(md.SetBlend(argI32(args, 0)))
	case host.IdxGfxTextSize:
		return resI32(md.TextSize(argI32(args, 0)))
	case host.IdxGfxDrawText:
		md.DrawText(argF64(args, 0), argF64(args, 1), argStr(args, 2), argI32(args, 3))
	case host.IdxGfxCamera:
		return resI32(md.Camera(argF64(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3)))
	case host.IdxGfxCameraOff:
		md.CameraOff()
	case host.IdxGfxLoadImage:
		v, rc := md.LoadImage(argStr(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxGfxCreateImage:
		v, rc := md.CreateImage(argI32(args, 0), argI32(args, 1))
		return it.stmtValue(v, rc, args)
	case host.IdxGfxFreeImage:
		return resI32(md.FreeImage(argI32(args, 0)))
	case host.IdxGfxImageWidth:
		v, rc := md.ImageWidth(argI32(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxGfxImageHeight:
		v, rc := md.ImageHeight(argI32(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxGfxFrameWidth, host.IdxGfxFrameHeight, host.IdxGfxFrameCount:
		w, h, n, rc := md.FrameSize(argI32(args, 0))
		return it.stmtValue([3]int32{w, h, n}[idx-host.IdxGfxFrameWidth], rc, args)
	case host.IdxGfxDrawSpriteQuad:
		// Headless rendering validates the same image and frame as DrawSprite.
		return resI32(md.DrawSprite(argI32(args, 0), 0, 0, 0, 1, argI32(args, 9)))
	case host.IdxGfxSetFrames:
		return resI32(md.SetFrames(argI32(args, 0), argI32(args, 1), argI32(args, 2)))
	case host.IdxGfxDrawImage:
		return resI32(md.DrawImage(argI32(args, 0), argF64(args, 1), argF64(args, 2)))
	case host.IdxGfxDrawSprite:
		return resI32(md.DrawSprite(argI32(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3), argF64(args, 4), argI32(args, 5)))
	case host.IdxGfxSetPixel:
		return resI32(md.SetPixel(argI32(args, 0), argI32(args, 1), argI32(args, 2), argI32(args, 3)))
	case host.IdxGfxGetPixel:
		v, rc := md.GetPixel(argI32(args, 0), argI32(args, 1), argI32(args, 2))
		return it.stmtValue(v, rc, args)
	case host.IdxGfxFlip:
		if md.Flip() {
			it.halt(StopFrameLimit, "frame limit reached")
		}
	case host.IdxGfxSetFPS:
		return resI32(md.SetFPS(argI32(args, 0)))
	case host.IdxGfxDeltaTime:
		return []any{md.DeltaTime()}
	case host.IdxGfxFixedStep:
		v, rc := md.FixedStep(argF64(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxGfxMillisecs:
		return resI32(md.Millisecs())
	case host.IdxInKeyDown:
		return resI32(md.KeyDown(argI32(args, 0)))
	case host.IdxInKeyHit:
		return resI32(md.KeyHit(argI32(args, 0)))
	case host.IdxInMouseX:
		return resI32(md.MouseX())
	case host.IdxInMouseY:
		return resI32(md.MouseY())
	case host.IdxInMouseZ:
		return resI32(md.MouseZ())
	case host.IdxInMouseDown:
		return resI32(md.MouseDown(argI32(args, 0)))
	case host.IdxInMouseHit:
		return resI32(md.MouseHit(argI32(args, 0)))
	case host.IdxInJoyCount:
		return resI32(md.JoyCount())
	case host.IdxInJoyDown:
		return resI32(md.JoyDown(argI32(args, 0), argI32(args, 1)))
	case host.IdxInJoyAxis:
		return []any{md.JoyAxis(argI32(args, 0), argI32(args, 1))}
	case host.IdxInTouchCount:
		return resI32(md.TouchCount())
	case host.IdxInTouchX:
		return resI32(md.TouchX(argI32(args, 0)))
	case host.IdxInTouchY:
		return resI32(md.TouchY(argI32(args, 0)))
	case host.IdxSndLoadSound:
		v, rc := md.LoadSound(argStr(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxSndSoundLevel:
		return []any{float64(0)}
	case host.IdxSndMicLevel:
		return []any{float64(-1)}
	case host.IdxGfxSIMDActive:
		return resI32(0)
	case host.IdxSndPlaySound, host.IdxSndLoopSound:
		return resI32(md.PlaySound(argI32(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3)))
	case host.IdxSndStopSound:
		return resI32(md.StopSound(argI32(args, 0)))
	case host.IdxSndFreeSound:
		return resI32(md.FreeSound(argI32(args, 0)))
	case host.IdxSndTone:
		return resI32(md.Tone(argF64(args, 0), argI32(args, 1), argI32(args, 2)))
	case host.IdxSndBeep:
		md.Beep()
	case host.IdxQbPresent:
		// A refused frame is a bug in qbscreen.bas (P4c Part 0 section 8.3).
		if err := md.QBPresent(args[0].(*strObj).u, argI32(args, 1), argI32(args, 2), args[3].(*strObj).u); err != nil {
			it.halt(StopInternal, err.Error())
		}
	}
	return nil
}

// stmtValue is the result of a Stmt row: the value, or the error raised at the
// statement id in the last argument (P3-12). In a catchable module the error
// is recorded for wb.err_take instead, and the result is 0 (P4a Part 0
// section 9.2).
func (it *interp) stmtValue(v, rc int32, args []any) []any {
	if rc != 0 && it.catchable {
		it.errTaken = rc
		return []any{int64(0)}
	}
	if rc != 0 {
		it.raise(int(rc), int(argI32(args, len(args)-1)))
	}
	return []any{int64(v)}
}

func argF64(args []any, i int) float64 { return args[i].(float64) }

func argStr(args []any, i int) string { return host.UTF8(args[i].(*strObj).u) }

func resI32(v int32) []any { return []any{int64(v)} }
