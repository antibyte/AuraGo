package interp

import (
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// g3dCall performs one import on the 3D model of mc.Media (P6 Part 0 §6.4, contract B.9): the wb_g3d and
// wb_phys rows and the positional wb_snd rows. It reports false for any other import. Like mediaCall it records the
// call first, through Media.Record, which rounds the f64 arguments (P6-11). The model gets the BASIC arguments by
// type, without the statement id. An error of a Stmt row is raised at the statement id or, in a catchable module,
// recorded for wb.err_take (stmtValue); the result is then 0.
func (it *interp) g3dCall(mc *host.Machine, h *ir.HostImport, args []any) ([]any, bool) {
	if h.Registry < 0 || h.Registry >= len(host.Registry) {
		return nil, false
	}
	row := host.Registry[h.Registry]
	if row.Phase != 6 && row.Module != "wb_g3d" && row.Module != "wb_phys2" && row.Module != "wb_phys" {
		return nil, false
	}
	mc.Media.Record(h.FullName(), logArgs(h.Registry, args))
	n := len(row.Params)
	if row.Stmt {
		n--
	}
	var a host.G3dArgs
	for i, t := range row.Params[:n] {
		switch t {
		case host.VF64:
			a.F = append(a.F, argF64(args, i))
		case host.VStr:
			a.S = append(a.S, argStr(args, i))
		default:
			a.I = append(a.I, argI32(args, i))
		}
	}
	r := mc.Media.G3d().Call(h.Registry, a)
	if r.Err == 0 && (h.Registry == host.IdxG3dRenderWorld || h.Registry == host.IdxG3dClearWorld) {
		mc.Media.ClearEffects()
	}
	if r.Err != 0 {
		it.stmtValue(0, r.Err, args)
		r = host.G3dResult{}
	}
	switch {
	case len(row.Results) == 0:
		return nil, true
	case row.Results[0] == host.VF64:
		return []any{r.F}, true
	case row.Results[0] == host.VStr:
		// The headless model never decodes clips.
		return []any{it.newStr(nil)}, true
	}
	return resI32(r.I), true
}
