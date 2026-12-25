package lower

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// partIntrinsic lowers __PartDraw(image, x, y, angle, size, frame, rgb, alpha, blend) of the particles prelude
// (particles Part 0 contract B): one wb_gfx.draw_particle call. Its error code is raised at stmtVal(), which
// in the CallerLines module particles is the user's statement.
func (fs *fnState) partIntrinsic(c *sema.Call) (*ir.Value, types.Type) {
	intrinsicArgs(c, "__partdraw", 9)
	want := [9]types.Type{types.TInteger, types.TDouble, types.TDouble, types.TDouble, types.TDouble, types.TInteger, types.TInteger, types.TDouble, types.TInteger}
	args := make([]*ir.Value, 9)
	for i, t := range want {
		v, vt := fs.exprT(c.Args[i])
		args[i] = fs.convert(v, vt, t)
	}
	fs.raiseIfNonZero(fs.host("wb_gfx.draw_particle", args...))
	return nil, types.TVoid
}

// The prelude computes motion, colour, pose and timing. Only rasterization
// crosses the host boundary, with one stamp per visible layer or particle.
func (fs *fnState) fxIntrinsic(c *sema.Call) (*ir.Value, types.Type) {
	intrinsicArgs(c, "__fxstamp", 11)
	want := [...]types.Type{types.TInteger, types.TInteger, types.TDouble, types.TDouble, types.TDouble, types.TDouble, types.TDouble, types.TDouble, types.TDouble, types.TInteger, types.TDouble}
	args := make([]*ir.Value, len(want))
	for i, t := range want {
		v, vt := fs.exprT(c.Args[i])
		args[i] = fs.convert(v, vt, t)
	}
	fs.raiseIfNonZero(fs.host("wb_fx.stamp", args...))
	return nil, types.TVoid
}
