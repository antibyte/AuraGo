package host

// IdxDrawParticle is the registry index of wb_gfx.draw_particle, the one row of the 2D particle engine (particles
// Part 0 contract C). It follows the last row that was in HEAD when the row was added.
const IdxDrawParticle = 362

// particleImports is the particle row, appended as the last part of Registry. Only the prelude intrinsic
// __PartDraw reaches it; no builtin binds it.
var particleImports = []Import{
	{Module: "wb_gfx", Name: "draw_particle", Params: []ValType{VI32, VF64, VF64, VF64, VF64, VI32, VI32, VF64, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 7, Doc: "Draws one particle centred on x, y: image 0 (soft dot), -1 (streak) or a frame of a live image, size px wide, tinted rgb at alpha (0-1, times SetAlpha) with blend 0-2 for this draw only; bad image, frame or blend 5; opens the screen."},
}
