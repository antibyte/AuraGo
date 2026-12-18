package interp

import (
	"math"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// logCount names the String arguments that the command log keeps as an element
// count instead of text: the point blob of wb_gfx.polygon (argument 0) and the
// pixel blob of wb_gfx.set_image_pixels (argument 1). The JS runtime has the
// same map (LOG_COUNT in core.js).
var logCount = map[string]int{"wb_gfx.polygon": 0, "wb_gfx.set_image_pixels": 1}

// deviceCall performs one media row 315-335 (pixels, polygons, sound samples,
// microphone, camera) and reports false for any other import. Rows 315-319 are
// recorded in the command log; the microphone and camera rows never are. The
// stand-ins have no device: the microphone is silent and off, and the camera
// never delivers a frame.
func (it *interp) deviceCall(mc *host.Machine, h *ir.HostImport, args []any) ([]any, bool) {
	if h.Registry < host.IdxGfxPolygon || h.Registry > host.IdxCamHeight {
		return nil, false
	}
	md := mc.Media
	if h.Registry <= host.IdxSndSoundSamples {
		md.Record(h.FullName(), logArgs(h.Registry, args))
	}
	before := md.AllocatedBytes()
	res := it.device(md, h.Registry, args)
	if grown := md.AllocatedBytes() - before; grown > 0 {
		it.alloc(grown)
	}
	return res, true
}

// device dispatches one media row to md. Blob arguments are read from the
// String objects without a UTF-8 round trip; blob results are built from
// UTF-16 units.
func (it *interp) device(md *host.Media, idx int, args []any) []any {
	switch idx {
	case host.IdxGfxPolygon:
		return resI32(md.Polygon(argU16(args, 0)))
	case host.IdxGfxImagePixels:
		u, rc := md.ImagePixels(argI32(args, 0))
		return it.stmtStr(u, rc, args)
	case host.IdxGfxSetImagePixels:
		return resI32(md.SetImagePixels(argI32(args, 0), argU16(args, 1)))
	case host.IdxGfxDrawImageRect:
		return resI32(md.DrawImageRect(argI32(args, 0), argF64(args, 3), argF64(args, 4)))
	case host.IdxSndSoundSamples:
		u, rc := md.SoundSamples(argI32(args, 0))
		return it.stmtStr(u, rc, args)
	case host.IdxMicRequest, host.IdxMicStop, host.IdxMicUtterance, host.IdxMicState, host.IdxCamState, host.IdxCamFrame:
		return resI32(0)
	case host.IdxMicOff, host.IdxMicStart, host.IdxCamOff:
		return nil
	case host.IdxMicRecord:
		s := argF64(args, 0)
		if !(s >= 0.1 && s <= 30) || math.IsNaN(s) {
			return it.stmtValue(0, 5, args)
		}
		return resI32(0)
	case host.IdxMicSamples:
		u, rc := md.MicSamples(argI32(args, 0))
		return it.stmtStr(u, rc, args)
	case host.IdxCamRequest:
		w, hh := argI32(args, 0), argI32(args, 1)
		if w < 16 || w > 1280 || hh < 16 || hh > 960 {
			return it.stmtValue(0, 5, args)
		}
		if _, rc := md.LiveImage(); rc != 0 {
			return it.stmtValue(0, rc, args)
		}
		return resI32(0)
	case host.IdxCamImage:
		v, rc := md.LiveImage()
		return it.stmtValue(v, rc, args)
	case host.IdxCamSnapshot:
		v, rc := md.CamSnapshot()
		return it.stmtValue(v, rc, args)
	case host.IdxCamWidth:
		w, _ := md.LiveSize()
		return resI32(w)
	case host.IdxCamHeight:
		_, hh := md.LiveSize()
		return resI32(hh)
	}
	return nil
}
