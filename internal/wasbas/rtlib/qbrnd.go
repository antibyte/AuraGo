package rtlib

import "aurago/internal/wasbas/ir"

// QBasic's RND and RANDOMIZE for QB files (P4b-19, research-qb-rnd.md): a
// 24-bit linear congruential generator. The global $rt_qbrnd holds the state
// XOR &H50000, so its zero initial value is the start state &H50000 and no
// code runs at program start. Modern files keep xoshiro128** (rng.go).

func init() {
	register("rt_qbrnd", ">d", buildQBRnd)
	register("rt_qbrnd_arg", "d>d", buildQBRndArg)
	register("rt_qbrnd_seed", "d>", buildQBRndSeed)
	register("rt_qbrnd_timer", ">", func(g *fn) {
		g.call("rt_qbrnd_seed", g.host("timer"))
		g.ret()
	})
}

// qbRndStart is the state before the first RANDOMIZE (P4b-19; unverified
// against QBasic and pinned by conformance).
const qbRndStart = 0x50000

func qbRndGlobal(m *ir.Module) *ir.Global { return global(m, "$rt_qbrnd", ir.I32) }

// qbState reads the generator state.
func (g *fn) qbState() *ir.Value {
	return g.bin(ir.OpXor, g.gget(qbRndGlobal(g.m)), g.i32(qbRndStart))
}

// setQBState stores the generator state s.
func (g *fn) setQBState(s *ir.Value) {
	g.gset(qbRndGlobal(g.m), g.bin(ir.OpXor, s, g.i32(qbRndStart)))
}

// qbStep stores and returns (s * &HFD43FD + &HC39EC3) AND &HFFFFFF. The i32
// product wraps, which keeps the low 24 bits exact.
func (g *fn) qbStep(s *ir.Value) *ir.Value {
	n := g.bin(ir.OpAnd, g.add(g.mul(s, g.i32(0xFD43FD)), g.i32(0xC39EC3)), g.i32(0xFFFFFF))
	g.setQBState(n)
	return n
}

// qbValue is s / 2^24, exact in f64 and in f32.
func (g *fn) qbValue(s *ir.Value) *ir.Value {
	return g.mul(g.v(ir.OpI2F, ir.F64, s), g.f64(1.0/16777216.0))
}

// buildQBRnd is RND: one step, then the new value.
func buildQBRnd(g *fn) {
	g.ret(g.qbValue(g.qbStep(g.qbState())))
}

// buildQBRndArg is RND(x): x < 0 takes the bits of Single x, adds the top byte
// to the low 24 bits and steps; x = 0 repeats the last value; else it steps.
func buildQBRndArg(g *fn) {
	x := g.p(0)
	zero := g.f64(0)
	reseed := func() vals {
		b := g.v(ir.OpBits, ir.I32, g.v(ir.OpF2F, ir.F32, x))
		s := g.add(g.bin(ir.OpAnd, b, g.i32(0xFFFFFF)), g.bin(ir.OpShrU, b, g.i32(24)))
		return vals{g.qbValue(g.qbStep(s))}
	}
	other := func() vals {
		return g.ifElse(g.cmp(ir.OpEq, x, zero), []ir.Type{ir.F64},
			func() vals { return vals{g.qbValue(g.qbState())} },
			func() vals { return vals{g.qbValue(g.qbStep(g.qbState()))} })
	}
	r := g.ifElse(g.cmp(ir.OpLt, x, zero), []ir.Type{ir.F64}, reseed, other)
	g.ret(r[0])
}

// buildQBRndSeed is RANDOMIZE n: with x the bits of Double n, state bits 8-23
// become ((x >> 24) XOR (x >> 40)) AND &HFFFF00; the low byte is kept.
func buildQBRndSeed(g *fn) {
	x := g.v(ir.OpBits, ir.I64, g.p(0))
	h := g.wrap(g.bin(ir.OpXor, g.bin(ir.OpShrU, x, g.i64(24)), g.bin(ir.OpShrU, x, g.i64(40))))
	hi := g.bin(ir.OpAnd, h, g.i32(0xFFFF00))
	lo := g.bin(ir.OpAnd, g.qbState(), g.i32(0xFF))
	g.setQBState(g.bin(ir.OpOr, hi, lo))
	g.ret()
}
