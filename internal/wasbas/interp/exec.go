package interp

import (
	"math"
	"math/bits"

	"aurago/internal/wasbas/ir"
)

func b2i(b bool) int64 {
	if b {
		return 1
	}
	return 0
}

func (it *interp) takeEdge(fr *frame, e *edge) int {
	if !e.par {
		for _, mv := range e.moves {
			switch mv.k {
			case kInt:
				fr.i[mv.dst] = fr.i[mv.src]
			case kFlt:
				fr.f[mv.dst] = fr.f[mv.src]
			default:
				fr.r[mv.dst] = fr.r[mv.src]
			}
		}
		return int(e.pc)
	}
	ti, tf, tr := it.tmpI[:0], it.tmpF[:0], it.tmpR[:0]
	for _, mv := range e.moves {
		switch mv.k {
		case kInt:
			ti = append(ti, fr.i[mv.src])
		case kFlt:
			tf = append(tf, fr.f[mv.src])
		default:
			tr = append(tr, fr.r[mv.src])
		}
	}
	var ni, nf, nr int
	for _, mv := range e.moves {
		switch mv.k {
		case kInt:
			fr.i[mv.dst] = ti[ni]
			ni++
		case kFlt:
			fr.f[mv.dst] = tf[nf]
			nf++
		default:
			fr.r[mv.dst] = tr[nr]
			nr++
		}
	}
	it.tmpI, it.tmpF, it.tmpR = ti, tf, tr
	return int(e.pc)
}

func addOv64(a, b int64) bool {
	s := a + b
	return (a^s)&(b^s) < 0
}

func subOv64(a, b int64) bool {
	s := a - b
	return (a^b)&(a^s) < 0
}

func mulOv64(a, b int64) bool {
	if a == 0 || b == 0 {
		return false
	}
	if (a == -1 && b == math.MinInt64) || (b == -1 && a == math.MinInt64) {
		return true
	}
	return (a*b)/b != a
}

func fits32(x int64) bool { return x == int64(int32(x)) }

// run executes cf in fr until it returns; results go to caller registers dsts.
func (it *interp) run(cf *cfunc, fr *frame, caller *frame, dsts []reg) {
	if it.opts.CallCounts != nil && cf.f.Kind == ir.FuncUser {
		it.opts.CallCounts[cf.f.Name]++
	}
	code := cf.code
	I, F, R := fr.i, fr.f, fr.r
	maxSteps := it.opts.MaxSteps
	pc := 0
	for {
		in := &code[pc]
		pc++
		it.steps++
		if it.steps > maxSteps {
			it.halt(StopStepLimit, "step limit reached")
		}
		if it.steps&0xFFFF == 0 {
			it.poll()
		}
		switch in.op {
		case opConstI:
			I[in.d] = in.imm
		case opConstF:
			F[in.d] = in.fimm
		case opConstStr:
			R[in.d] = it.strs[in.imm]
		case opConstNull:
			R[in.d] = nil
		case opMovI:
			I[in.d] = I[in.a]
		case opMovF:
			F[in.d] = F[in.a]
		case opMovR:
			R[in.d] = R[in.a]
		case opAddI32:
			I[in.d] = int64(int32(I[in.a] + I[in.b]))
		case opAddI64:
			I[in.d] = I[in.a] + I[in.b]
		case opAddF32:
			x := float32(F[in.a]) + float32(F[in.b])
			F[in.d] = float64(x)
		case opAddF64:
			F[in.d] = float64(F[in.a] + F[in.b])
		case opSubI32:
			I[in.d] = int64(int32(I[in.a] - I[in.b]))
		case opSubI64:
			I[in.d] = I[in.a] - I[in.b]
		case opSubF32:
			x := float32(F[in.a]) - float32(F[in.b])
			F[in.d] = float64(x)
		case opSubF64:
			F[in.d] = float64(F[in.a] - F[in.b])
		case opMulI32:
			I[in.d] = int64(int32(I[in.a]) * int32(I[in.b]))
		case opMulI64:
			I[in.d] = I[in.a] * I[in.b]
		case opMulF32:
			x := float32(F[in.a]) * float32(F[in.b])
			F[in.d] = float64(x)
		case opMulF64:
			F[in.d] = float64(F[in.a] * F[in.b])
		case opNegI32:
			I[in.d] = int64(-int32(I[in.a]))
		case opNegI64:
			I[in.d] = -I[in.a]
		case opNegF:
			F[in.d] = -F[in.a]
		case opDivF32:
			x := float32(F[in.a]) / float32(F[in.b])
			F[in.d] = float64(x)
		case opDivF64:
			F[in.d] = float64(F[in.a] / F[in.b])
		case opDivS32:
			I[in.d] = int64(int32(I[in.a]) / int32(I[in.b]))
		case opDivS64:
			I[in.d] = I[in.a] / I[in.b]
		case opRemS32:
			I[in.d] = int64(int32(I[in.a]) % int32(I[in.b]))
		case opRemS64:
			I[in.d] = I[in.a] % I[in.b]
		case opAnd:
			I[in.d] = I[in.a] & I[in.b]
		case opOr:
			I[in.d] = I[in.a] | I[in.b]
		case opXor:
			I[in.d] = I[in.a] ^ I[in.b]
		case opNot:
			I[in.d] = ^I[in.a]
		case opShl32:
			I[in.d] = int64(int32(I[in.a]) << (uint32(I[in.b]) & 31))
		case opShl64:
			I[in.d] = I[in.a] << (uint64(I[in.b]) & 63)
		case opShrS32:
			I[in.d] = int64(int32(I[in.a]) >> (uint32(I[in.b]) & 31))
		case opShrS64:
			I[in.d] = I[in.a] >> (uint64(I[in.b]) & 63)
		case opShrU32:
			I[in.d] = int64(int32(uint32(I[in.a]) >> (uint32(I[in.b]) & 31)))
		case opShrU64:
			I[in.d] = int64(uint64(I[in.a]) >> (uint64(I[in.b]) & 63))
		case opRotl32:
			I[in.d] = int64(int32(bits.RotateLeft32(uint32(I[in.a]), int(I[in.b]&31))))
		case opRotl64:
			I[in.d] = int64(bits.RotateLeft64(uint64(I[in.a]), int(I[in.b]&63)))
		case opAbsF:
			F[in.d] = math.Abs(F[in.a])
		case opFloorF:
			F[in.d] = math.Floor(F[in.a])
		case opTruncF:
			F[in.d] = math.Trunc(F[in.a])
		case opSqrt32:
			F[in.d] = float64(float32(math.Sqrt(F[in.a])))
		case opSqrt64:
			F[in.d] = math.Sqrt(F[in.a])
		case opEqI:
			I[in.d] = b2i(I[in.a] == I[in.b])
		case opNeI:
			I[in.d] = b2i(I[in.a] != I[in.b])
		case opLtI:
			I[in.d] = b2i(I[in.a] < I[in.b])
		case opLeI:
			I[in.d] = b2i(I[in.a] <= I[in.b])
		case opGtI:
			I[in.d] = b2i(I[in.a] > I[in.b])
		case opGeI:
			I[in.d] = b2i(I[in.a] >= I[in.b])
		case opLtU32:
			I[in.d] = b2i(uint32(I[in.a]) < uint32(I[in.b]))
		case opLeU32:
			I[in.d] = b2i(uint32(I[in.a]) <= uint32(I[in.b]))
		case opGtU32:
			I[in.d] = b2i(uint32(I[in.a]) > uint32(I[in.b]))
		case opGeU32:
			I[in.d] = b2i(uint32(I[in.a]) >= uint32(I[in.b]))
		case opLtU64:
			I[in.d] = b2i(uint64(I[in.a]) < uint64(I[in.b]))
		case opLeU64:
			I[in.d] = b2i(uint64(I[in.a]) <= uint64(I[in.b]))
		case opGtU64:
			I[in.d] = b2i(uint64(I[in.a]) > uint64(I[in.b]))
		case opGeU64:
			I[in.d] = b2i(uint64(I[in.a]) >= uint64(I[in.b]))
		case opEqF:
			I[in.d] = b2i(F[in.a] == F[in.b])
		case opNeF:
			I[in.d] = b2i(F[in.a] != F[in.b])
		case opLtF:
			I[in.d] = b2i(F[in.a] < F[in.b])
		case opLeF:
			I[in.d] = b2i(F[in.a] <= F[in.b])
		case opGtF:
			I[in.d] = b2i(F[in.a] > F[in.b])
		case opGeF:
			I[in.d] = b2i(F[in.a] >= F[in.b])
		case opSelI:
			if I[in.a] != 0 {
				I[in.d] = I[in.b]
			} else {
				I[in.d] = I[in.c]
			}
		case opSelF:
			if I[in.a] != 0 {
				F[in.d] = F[in.b]
			} else {
				F[in.d] = F[in.c]
			}
		case opSelR:
			if I[in.a] != 0 {
				R[in.d] = R[in.b]
			} else {
				R[in.d] = R[in.c]
			}
		case opExtendU:
			I[in.d] = int64(uint32(I[in.a]))
		case opWrap:
			I[in.d] = int64(int32(I[in.a]))
		case opI2F32:
			F[in.d] = float64(float32(I[in.a]))
		case opI2F64:
			F[in.d] = float64(I[in.a])
		case opF2F32:
			F[in.d] = float64(float32(F[in.a]))
		case opF2I32:
			I[in.d] = int64(int32(math.RoundToEven(F[in.a])))
		case opF2I64:
			I[in.d] = int64(math.RoundToEven(F[in.a]))
		case opBitsF32I:
			I[in.d] = int64(int32(math.Float32bits(float32(F[in.a]))))
		case opBitsI32F:
			F[in.d] = float64(math.Float32frombits(uint32(I[in.a])))
		case opBitsF64I:
			I[in.d] = int64(math.Float64bits(F[in.a]))
		case opBitsI64F:
			F[in.d] = math.Float64frombits(uint64(I[in.a]))
		case opCheckBounds:
			if uint32(I[in.a]) >= uint32(I[in.b]) {
				it.raise(9, int(I[in.c]))
			}
		case opCheckNull:
			if R[in.a] == nil {
				it.raise(91, int(I[in.b]))
			}
		case opCheckDivZero:
			if I[in.a] == 0 {
				it.raise(11, int(I[in.b]))
			}
		case opCheckOvAdd32:
			if !fits32(I[in.a] + I[in.b]) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvAdd64:
			if addOv64(I[in.a], I[in.b]) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvSub32:
			if !fits32(I[in.a] - I[in.b]) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvSub64:
			if subOv64(I[in.a], I[in.b]) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvMul32:
			if !fits32(I[in.a] * I[in.b]) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvMul64:
			if mulOv64(I[in.a], I[in.b]) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvDivS32:
			if I[in.a] == math.MinInt32 && I[in.b] == -1 {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvDivS64:
			if I[in.a] == math.MinInt64 && I[in.b] == -1 {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvMin32:
			if I[in.a] == math.MinInt32 {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvMin64:
			if I[in.a] == math.MinInt64 {
				it.raise(6, int(I[in.c]))
			}
		case opCheckF2I32:
			if x := F[in.a]; !(x >= -2147483648.5 && x < 2147483647.5) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckF2I64:
			if x := F[in.a]; !(x >= -9223372036854775808.0 && x < 9223372036854775808.0) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckNarrow:
			if !narrowFits(in.e, I[in.a]) {
				it.raise(6, int(I[in.c]))
			}
		case opRaise:
			it.raise(int(I[in.a]), int(I[in.b]))
		case opStmt:
			it.stmt = int(in.imm)
		case opGGetI:
			I[in.d] = it.gI[in.a]
		case opGGetF:
			F[in.d] = it.gF[in.a]
		case opGGetR:
			R[in.d] = it.gR[in.a]
		case opGSetI:
			it.gI[in.a] = I[in.b]
		case opGSetF:
			it.gF[in.a] = F[in.b]
		case opGSetR:
			it.gR[in.a] = R[in.b]
		case opCall:
			if it.depth >= it.opts.MaxDepth {
				it.raise(28, -1)
			}
			callee := in.fn
			nf := newFrame(callee)
			for i, r := range in.regs {
				p := callee.params[i]
				switch r.k {
				case kInt:
					nf.i[p.i] = I[r.i]
				case kFlt:
					nf.f[p.i] = F[r.i]
				default:
					nf.r[p.i] = R[r.i]
				}
			}
			it.depth++
			it.run(callee, nf, fr, in.dsts)
			it.depth--
		case opCallHost:
			args := make([]any, len(in.regs))
			for i, r := range in.regs {
				args[i] = getAny(fr, r)
			}
			it.commands[in.sym]++
			if it.host == nil {
				it.halt(StopInternal, "no host bound for "+in.sym)
			}
			res := it.host(it, in.host, args)
			for i, r := range in.dsts {
				setAny(fr, r, res[i])
			}
		case opStructNew:
			o := it.newStruct(in.lay)
			for i, r := range in.regs {
				f := in.lay.fields[i]
				switch f.k {
				case kInt:
					o.i[f.i] = I[r.i]
				case kFlt:
					o.f[f.i] = F[r.i]
				default:
					o.r[f.i] = R[r.i]
				}
			}
			R[in.d] = o
		case opSGetI:
			I[in.d] = R[in.a].(*structObj).i[in.b]
		case opSGetF:
			F[in.d] = R[in.a].(*structObj).f[in.b]
		case opSGetR:
			R[in.d] = R[in.a].(*structObj).r[in.b]
		case opSSetI:
			R[in.a].(*structObj).i[in.b] = I[in.c]
		case opSSetF:
			R[in.a].(*structObj).f[in.b] = F[in.c]
		case opSSetR:
			R[in.a].(*structObj).r[in.b] = R[in.c]
		case opDataNew:
			n := I[in.a]
			switch in.c {
			case dataFlt:
				R[in.d] = it.newData(in.c, n, 0, F[in.b], nil)
			case dataRef:
				R[in.d] = it.newData(in.c, n, 0, 0, R[in.b])
			default:
				if in.imm != 0 {
					R[in.d] = it.newPacked(in.imm, n, I[in.b])
				} else {
					R[in.d] = it.newData(in.c, n, I[in.b], 0, nil)
				}
			}
		case opDataLen:
			switch o := R[in.a].(type) {
			case *strObj:
				I[in.d] = int64(len(o.u))
			case *intData:
				I[in.d] = int64(len(o.v))
			case *fltData:
				I[in.d] = int64(len(o.v))
			case *refData:
				I[in.d] = int64(len(o.v))
			default:
				it.halt(StopInternal, "data.len on a non-data value")
			}
		case opDataGet:
			idx := I[in.b]
			switch o := R[in.a].(type) {
			case *strObj:
				I[in.d] = int64(o.u[idx])
			case *intData:
				if o.pack != 0 {
					I[in.d] = packLoad(o.pack, o.v[idx])
				} else {
					I[in.d] = o.v[idx]
				}
			case *fltData:
				F[in.d] = o.v[idx]
			case *refData:
				R[in.d] = o.v[idx]
			default:
				it.halt(StopInternal, "data.get on a non-data value")
			}
		case opDataSet:
			idx := I[in.b]
			switch o := R[in.a].(type) {
			case *strObj:
				o.u[idx] = uint16(I[in.c])
			case *intData:
				if o.pack != 0 {
					o.v[idx] = packStore(o.pack, I[in.c])
				} else {
					o.v[idx] = I[in.c]
				}
			case *fltData:
				o.v[idx] = F[in.c]
			case *refData:
				o.v[idx] = R[in.c]
			default:
				it.halt(StopInternal, "data.set on a non-data value")
			}
		case opDataCopy:
			di, si, n := I[in.b], I[in.d], I[in.e]
			switch dst := R[in.a].(type) {
			case *strObj:
				copy(dst.u[di:di+n], R[in.c].(*strObj).u[si:si+n])
			case *intData:
				copy(dst.v[di:di+n], R[in.c].(*intData).v[si:si+n])
			case *fltData:
				copy(dst.v[di:di+n], R[in.c].(*fltData).v[si:si+n])
			case *refData:
				copy(dst.v[di:di+n], R[in.c].(*refData).v[si:si+n])
			default:
				it.halt(StopInternal, "data.copy on a non-data value")
			}
		case opDataFill:
			i0, n := I[in.b], I[in.d]
			switch o := R[in.a].(type) {
			case *strObj:
				for k := i0; k < i0+n; k++ {
					o.u[k] = uint16(I[in.c])
				}
			case *intData:
				x := I[in.c]
				if o.pack != 0 {
					x = packStore(o.pack, x)
				}
				for k := i0; k < i0+n; k++ {
					o.v[k] = x
				}
			case *fltData:
				for k := i0; k < i0+n; k++ {
					o.v[k] = F[in.c]
				}
			case *refData:
				for k := i0; k < i0+n; k++ {
					o.v[k] = R[in.c]
				}
			default:
				it.halt(StopInternal, "data.fill on a non-data value")
			}
		case opModeCheck:
			I[in.d] = b2i(it.mode == in.imm)
		case opModeSet:
			it.mode = in.imm
		case opFuelDec:
			it.fuel = int64(int32(it.fuel - in.imm))
			I[in.d] = b2i(it.fuel < 0)
		case opFrameSave:
			o := it.newStruct(in.lay)
			o.i[in.lay.fields[0].i] = in.imm
			for i, r := range in.regs {
				f := in.lay.fields[i+1]
				switch f.k {
				case kInt:
					o.i[f.i] = I[r.i]
				case kFlt:
					o.f[f.i] = F[r.i]
				default:
					o.r[f.i] = R[r.i]
				}
			}
			it.cont = append(it.cont, o)
		case opFrameLoad:
			n := len(it.cont)
			if n == 0 {
				it.halt(StopInternal, "frame.load on an empty continuation stack")
			}
			o := it.cont[n-1]
			it.cont = it.cont[:n-1]
			if o.l.h != in.lay.h {
				it.halt(StopInternal, "frame.load found $"+o.l.h.Name+", want $"+in.lay.h.Name)
			}
			R[in.d] = o
		case opJump:
			pc = it.takeEdge(fr, &in.edges[0])
		case opIf:
			if I[in.a] != 0 {
				pc = it.takeEdge(fr, &in.edges[0])
			} else {
				pc = it.takeEdge(fr, &in.edges[1])
			}
		case opSwitch:
			k := I[in.a]
			last := int64(len(in.edges) - 1)
			if k < 0 || k >= last {
				k = last
			}
			pc = it.takeEdge(fr, &in.edges[k])
		case opDispatch:
			k := I[in.a]
			if k < 0 || k >= int64(len(in.edges)) {
				it.halt(StopInternal, "dispatch state out of range")
			}
			pc = it.takeEdge(fr, &in.edges[k])
		case opRet:
			for i, r := range in.regs {
				dst := dsts[i]
				switch r.k {
				case kInt:
					caller.i[dst.i] = I[r.i]
				case kFlt:
					caller.f[dst.i] = F[r.i]
				default:
					caller.r[dst.i] = R[r.i]
				}
			}
			return
		case opRefCast:
			R[in.d] = it.refCast(R[in.a], in.lay)
		case opRefEq:
			I[in.d] = b2i(R[in.a] == R[in.b])
		case opTest:
			I[in.d] = b2i(testHolds(opcode(in.imm), in, I, F, R))
		case opUnreachable:
			it.halt(StopInternal, "unreachable executed in "+cf.f.Name)
		default:
			it.halt(StopInternal, "unknown interpreter opcode")
		}
	}
}
