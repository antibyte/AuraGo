package rtlib

import "aurago/internal/wasbas/ir"

func init() {
	register("rt_rng_next", ">i", buildRngNext)
	register("rt_rnd", ">d", buildRnd)
	register("rt_rnd_arg", "d>d", buildRndArg)
	register("rt_rnd_seed", "d>", buildRndSeed)
	register("rt_rnd_fork", "i>l", buildRndFork)
	register("rt_rnd_set", "l>", buildRndSet)
	register("rt_randomize_timer", ">", func(g *fn) {
		g.call("rt_rnd_seed", g.host("timer"))
		g.ret()
	})
}

func rngState(m *ir.Module) [4]*ir.Global {
	return [4]*ir.Global{global(m, "$rt_rng0", ir.I32), global(m, "$rt_rng1", ir.I32), global(m, "$rt_rng2", ir.I32), global(m, "$rt_rng3", ir.I32)}
}

func rndLast(m *ir.Module) *ir.Global { return global(m, "$rt_rnd_last", ir.F64) }

// buildRngNext is one xoshiro128** step (Part 0 §4.9 "RNG (exact)").
func buildRngNext(g *fn) {
	st := rngState(g.m)
	s0, s1, s2, s3 := g.gget(st[0]), g.gget(st[1]), g.gget(st[2]), g.gget(st[3])
	res := g.mul(g.bin(ir.OpRotl, g.mul(s1, g.i32(5)), g.i32(7)), g.i32(9))
	t := g.bin(ir.OpShl, s1, g.i32(9))
	s2 = g.bin(ir.OpXor, s2, s0)
	s3 = g.bin(ir.OpXor, s3, s1)
	s1 = g.bin(ir.OpXor, s1, s2)
	s0 = g.bin(ir.OpXor, s0, s3)
	s2 = g.bin(ir.OpXor, s2, t)
	s3 = g.bin(ir.OpRotl, s3, g.i32(11))
	g.gset(st[0], s0)
	g.gset(st[1], s1)
	g.gset(st[2], s2)
	g.gset(st[3], s3)
	g.ret(res)
}

// buildRnd returns u32(next()) * 2^-32 and stores it in $rt_rnd_last.
func buildRnd(g *fn) {
	u := g.call("rt_rng_next")
	d := g.mul(g.v(ir.OpI2F, ir.F64, g.v(ir.OpExtendU, ir.I64, u)), g.f64(1.0/4294967296.0))
	g.gset(rndLast(g.m), d)
	g.ret(d)
}

// buildRndArg: x < 0 reseeds then draws; x = 0 repeats the last value; else draws (P0-23).
func buildRndArg(g *fn) {
	x := g.p(0)
	zero := g.f64(0)
	reseed := func() vals {
		g.call("rt_rnd_seed", x)
		return vals{g.call("rt_rnd")}
	}
	other := func() vals {
		return g.ifElse(g.cmp(ir.OpEq, x, zero), []ir.Type{ir.F64},
			func() vals { return vals{g.gget(rndLast(g.m))} },
			func() vals { return vals{g.call("rt_rnd")} })
	}
	r := g.ifElse(g.cmp(ir.OpLt, x, zero), []ir.Type{ir.F64}, reseed, other)
	g.ret(r[0])
}

// splitmix returns the advanced state and the next splitmix64 output.
func (g *fn) splitmix(z *ir.Value) (*ir.Value, *ir.Value) {
	z = g.add(z, g.i64(u64(0x9E3779B97F4A7C15)))
	r := g.mul(g.bin(ir.OpXor, z, g.bin(ir.OpShrU, z, g.i64(30))), g.i64(u64(0xBF58476D1CE4E5B9)))
	r = g.mul(g.bin(ir.OpXor, r, g.bin(ir.OpShrU, r, g.i64(27))), g.i64(u64(0x94D049BB133111EB)))
	r = g.bin(ir.OpXor, r, g.bin(ir.OpShrU, r, g.i64(31)))
	return z, r
}

func buildRndSeed(g *fn) {
	g.seedState(g.v(ir.OpBits, ir.I64, g.p(0)))
	g.ret()
}

// seedState seeds rng0-rng3 from two splitmix64 steps of z (the shared tail of Randomize).
func (g *fn) seedState(z *ir.Value) {
	z, a := g.splitmix(z)
	_, b := g.splitmix(z)
	lo := func(v *ir.Value) *ir.Value { return g.wrap(v) }
	hi := func(v *ir.Value) *ir.Value { return g.wrap(g.bin(ir.OpShrU, v, g.i64(32))) }
	s0, s1, s2, s3 := lo(a), hi(a), lo(b), hi(b)
	all := g.bin(ir.OpOr, g.bin(ir.OpOr, s0, s1), g.bin(ir.OpOr, s2, s3))
	s0 = g.sel(g.cmp(ir.OpEq, all, g.i32(0)), g.i32(1), s0)
	st := rngState(g.m)
	g.gset(st[0], s0)
	g.gset(st[1], s1)
	g.gset(st[2], s2)
	g.gset(st[3], s3)
}

// buildRndFork: rt_rnd_fork(k) is splitmix64 of (a ^ rotl(b, 17) ^ k*0x9E3779B97F4A7C15), where a and
// b are the generator state as two 64-bit words (rng0 low, rng1 high; rng2 low, rng3 high). It
// does not change the state.
func buildRndFork(g *fn) {
	st := rngState(g.m)
	word := func(lo, hi *ir.Global) *ir.Value {
		l := g.v(ir.OpExtendU, ir.I64, g.gget(lo))
		h := g.v(ir.OpExtendU, ir.I64, g.gget(hi))
		return g.bin(ir.OpOr, l, g.bin(ir.OpShl, h, g.i64(32)))
	}
	a, b := word(st[0], st[1]), word(st[2], st[3])
	x := g.bin(ir.OpXor, a, g.bin(ir.OpRotl, b, g.i64(17)))
	x = g.bin(ir.OpXor, x, g.mul(g.ext(g.p(0)), g.i64(u64(0x9E3779B97F4A7C15))))
	_, r := g.splitmix(x)
	g.ret(r)
}

// buildRndSet: rt_rnd_set(seed) seeds the generator from an integer and clears $rt_rnd_last.
func buildRndSet(g *fn) {
	g.seedState(g.p(0))
	g.gset(rndLast(g.m), g.f64(0))
	g.ret()
}
