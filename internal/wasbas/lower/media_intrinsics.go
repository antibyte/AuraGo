package lower

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// mediaIntrinsic lowers the intrinsics of the media prelude (AI and media plan 1, contract C3).
// The two ErrCode rows raise their code; the three blob rows carry the statement id.
func (fs *fnState) mediaIntrinsic(c *sema.Call, name string) (*ir.Value, types.Type) {
	arg := func(i int, t types.Type) *ir.Value {
		v, vt := fs.exprT(c.Args[i])
		return fs.convert(v, vt, t)
	}
	switch name {
	case "__mediapolygon":
		intrinsicArgs(c, name, 3)
		blob, color, filled := arg(0, types.TString), arg(1, types.TInteger), arg(2, types.TInteger)
		fs.raiseIfNonZero(fs.host("wb_gfx.polygon", blob, color, filled))
	case "__mediaimagepixels":
		intrinsicArgs(c, name, 1)
		img := arg(0, types.TInteger)
		return fs.host("wb_gfx.image_pixels", img, fs.stmtVal()), types.TString
	case "__mediasetimagepixels":
		intrinsicArgs(c, name, 2)
		img, blob := arg(0, types.TInteger), arg(1, types.TString)
		fs.raiseIfNonZero(fs.host("wb_gfx.set_image_pixels", img, blob))
	case "__mediasoundsamples":
		intrinsicArgs(c, name, 1)
		snd := arg(0, types.TInteger)
		return fs.host("wb_snd.sound_samples", snd, fs.stmtVal()), types.TString
	case "__mediamicsamples":
		intrinsicArgs(c, name, 1)
		count := arg(0, types.TInteger)
		return fs.host("wb_mic.samples", count, fs.stmtVal()), types.TString
	default:
		panic(internalf("unknown media intrinsic %q", name))
	}
	return nil, types.TVoid
}
