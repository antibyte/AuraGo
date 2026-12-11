package interp

import (
	"fmt"

	"aurago/internal/wasbas/ir"
)

type opcode uint8

const (
	opNop opcode = iota
	opConstI
	opConstF
	opConstStr
	opConstNull
	opMovI
	opMovF
	opMovR
	opAddI32
	opAddI64
	opAddF32
	opAddF64
	opSubI32
	opSubI64
	opSubF32
	opSubF64
	opMulI32
	opMulI64
	opMulF32
	opMulF64
	opNegI32
	opNegI64
	opNegF
	opDivF32
	opDivF64
	opDivS32
	opDivS64
	opRemS32
	opRemS64
	opAnd
	opOr
	opXor
	opNot
	opShl32
	opShl64
	opShrS32
	opShrS64
	opShrU32
	opShrU64
	opRotl32
	opRotl64
	opAbsF
	opFloorF
	opTruncF
	opSqrt32
	opSqrt64
	opEqI
	opNeI
	opLtI
	opLeI
	opGtI
	opGeI
	opLtU32
	opLeU32
	opGtU32
	opGeU32
	opLtU64
	opLeU64
	opGtU64
	opGeU64
	opEqF
	opNeF
	opLtF
	opLeF
	opGtF
	opGeF
	opSelI
	opSelF
	opSelR
	opExtendU
	opWrap
	opI2F32
	opI2F64
	opF2F32
	opF2I32
	opF2I64
	opBitsF32I
	opBitsI32F
	opBitsF64I
	opBitsI64F
	opCheckBounds
	opCheckNull
	opCheckDivZero
	opCheckOvAdd32
	opCheckOvAdd64
	opCheckOvSub32
	opCheckOvSub64
	opCheckOvMul32
	opCheckOvMul64
	opCheckOvDivS32
	opCheckOvDivS64
	opCheckOvMin32
	opCheckOvMin64
	opCheckF2I32
	opCheckF2I64
	opCheckNarrow
	opRaise
	opStmt
	opGGetI
	opGGetF
	opGGetR
	opGSetI
	opGSetF
	opGSetR
	opCall
	opCallHost
	opStructNew
	opSGetI
	opSGetF
	opSGetR
	opSSetI
	opSSetF
	opSSetR
	opDataNew
	opDataLen
	opDataGet
	opDataSet
	opDataCopy
	opDataFill
	opModeCheck
	opModeSet
	opFuelDec
	opFrameSave
	opFrameLoad
	opJump
	opIf
	opSwitch
	opDispatch
	opRet
	opUnreachable
	opRefCast
	opRefEq
	opTest
)

type move struct {
	k   kind
	src int32
	dst int32
}

// edge is a compiled control transfer: block-argument moves, then pc.
type edge struct {
	pc    int32
	moves []move
	par   bool
	to    *ir.Block
}

type instr struct {
	op    opcode
	a     int32
	b     int32
	c     int32
	d     int32
	e     int32
	imm   int64
	fimm  float64
	regs  []reg
	dsts  []reg
	edges []edge
	fn    *cfunc
	lay   *layout
	host  *ir.HostImport
	sym   string
}

type cfunc struct {
	f      *ir.Func
	code   []instr
	params []reg
	nI     int
	nF     int
	nR     int
}

type compiler struct {
	it  *interp
	cf  *cfunc
	reg map[*ir.Value]reg
	tup map[*ir.Value][]reg
	bpc map[*ir.Block]int32
}

func (c *compiler) newReg(t ir.Type) reg {
	switch fileOf(t) {
	case kInt:
		c.cf.nI++
		return reg{kInt, int32(c.cf.nI - 1)}
	case kFlt:
		c.cf.nF++
		return reg{kFlt, int32(c.cf.nF - 1)}
	}
	c.cf.nR++
	return reg{kRef, int32(c.cf.nR - 1)}
}

func (it *interp) compile(cf *cfunc) error {
	c := &compiler{it: it, cf: cf, reg: map[*ir.Value]reg{}, tup: map[*ir.Value][]reg{}, bpc: map[*ir.Block]int32{}}
	f := cf.f
	for _, b := range f.Blocks {
		for _, p := range b.Params {
			c.reg[p] = c.newReg(p.Type)
		}
		for _, v := range b.Values {
			switch v.Type.Kind {
			case ir.KVoid:
			case ir.KTuple:
				rs := make([]reg, len(v.Type.Elems))
				for i, t := range v.Type.Elems {
					rs[i] = c.newReg(t)
				}
				c.tup[v] = rs
			default:
				c.reg[v] = c.newReg(v.Type)
			}
		}
	}
	for _, p := range f.Entry().Params {
		cf.params = append(cf.params, c.reg[p])
	}
	for _, b := range f.Blocks {
		c.bpc[b] = int32(len(cf.code))
		for _, v := range b.Values {
			in, err := c.value(v)
			if err != nil {
				return err
			}
			cf.code = append(cf.code, in)
		}
		in, err := c.term(b)
		if err != nil {
			return err
		}
		cf.code = append(cf.code, in)
	}
	for i := range cf.code {
		for j := range cf.code[i].edges {
			e := &cf.code[i].edges[j]
			pc, ok := c.bpc[e.to]
			if !ok {
				return fmt.Errorf("edge to a block outside the function")
			}
			e.pc = pc
		}
	}
	return nil
}

func pick4(t ir.Type, i32, i64, f32, f64 opcode) opcode {
	switch t.Kind {
	case ir.KI32:
		return i32
	case ir.KI64:
		return i64
	case ir.KF32:
		return f32
	}
	return f64
}

func movOp(k kind) opcode {
	switch k {
	case kInt:
		return opMovI
	case kFlt:
		return opMovF
	}
	return opMovR
}

func (c *compiler) regsOf(vs []*ir.Value) []reg {
	out := make([]reg, len(vs))
	for i, v := range vs {
		out[i] = c.reg[v]
	}
	return out
}

func (c *compiler) dstsOf(v *ir.Value) []reg {
	switch v.Type.Kind {
	case ir.KVoid:
		return nil
	case ir.KTuple:
		return c.tup[v]
	}
	return []reg{c.reg[v]}
}

func (c *compiler) value(v *ir.Value) (instr, error) {
	a := func(i int) int32 { return c.reg[v.Args[i]].i }
	d := c.reg[v].i
	t := v.Type
	switch v.Op {
	case ir.OpConstI32, ir.OpConstI64:
		return instr{op: opConstI, d: d, imm: v.AuxInt}, nil
	case ir.OpConstF32, ir.OpConstF64:
		return instr{op: opConstF, d: d, fimm: v.AuxF}, nil
	case ir.OpConstStr:
		return instr{op: opConstStr, d: d, imm: v.AuxInt}, nil
	case ir.OpConstNull:
		return instr{op: opConstNull, d: d}, nil
	case ir.OpCopy:
		return instr{op: movOp(fileOf(t)), a: a(0), d: d}, nil
	case ir.OpAdd:
		return instr{op: pick4(t, opAddI32, opAddI64, opAddF32, opAddF64), a: a(0), b: a(1), d: d}, nil
	case ir.OpSub:
		return instr{op: pick4(t, opSubI32, opSubI64, opSubF32, opSubF64), a: a(0), b: a(1), d: d}, nil
	case ir.OpMul:
		return instr{op: pick4(t, opMulI32, opMulI64, opMulF32, opMulF64), a: a(0), b: a(1), d: d}, nil
	case ir.OpNeg:
		return instr{op: pick4(t, opNegI32, opNegI64, opNegF, opNegF), a: a(0), d: d}, nil
	case ir.OpDivF:
		return instr{op: pick4(t, opNop, opNop, opDivF32, opDivF64), a: a(0), b: a(1), d: d}, nil
	case ir.OpDivS:
		return instr{op: pick4(t, opDivS32, opDivS64, opNop, opNop), a: a(0), b: a(1), d: d}, nil
	case ir.OpRemS:
		return instr{op: pick4(t, opRemS32, opRemS64, opNop, opNop), a: a(0), b: a(1), d: d}, nil
	case ir.OpAnd:
		return instr{op: opAnd, a: a(0), b: a(1), d: d}, nil
	case ir.OpOr:
		return instr{op: opOr, a: a(0), b: a(1), d: d}, nil
	case ir.OpXor:
		return instr{op: opXor, a: a(0), b: a(1), d: d}, nil
	case ir.OpNot:
		return instr{op: opNot, a: a(0), d: d}, nil
	case ir.OpShl:
		return instr{op: pick4(t, opShl32, opShl64, opNop, opNop), a: a(0), b: a(1), d: d}, nil
	case ir.OpShrS:
		return instr{op: pick4(t, opShrS32, opShrS64, opNop, opNop), a: a(0), b: a(1), d: d}, nil
	case ir.OpShrU:
		return instr{op: pick4(t, opShrU32, opShrU64, opNop, opNop), a: a(0), b: a(1), d: d}, nil
	case ir.OpRotl:
		return instr{op: pick4(t, opRotl32, opRotl64, opNop, opNop), a: a(0), b: a(1), d: d}, nil
	case ir.OpAbsF:
		return instr{op: opAbsF, a: a(0), d: d}, nil
	case ir.OpFloor:
		return instr{op: opFloorF, a: a(0), d: d}, nil
	case ir.OpTrunc:
		return instr{op: opTruncF, a: a(0), d: d}, nil
	case ir.OpSqrt:
		return instr{op: pick4(t, opNop, opNop, opSqrt32, opSqrt64), a: a(0), d: d}, nil
	case ir.OpEq, ir.OpNe, ir.OpLt, ir.OpLe, ir.OpGt, ir.OpGe:
		k := int(v.Op - ir.OpEq)
		if v.Args[0].Type.IsFloat() {
			return instr{op: opEqF + opcode(k), a: a(0), b: a(1), d: d}, nil
		}
		return instr{op: opEqI + opcode(k), a: a(0), b: a(1), d: d}, nil
	case ir.OpLtU, ir.OpLeU, ir.OpGtU, ir.OpGeU:
		k := opcode(v.Op - ir.OpLtU)
		if v.Args[0].Type.Kind == ir.KI64 {
			return instr{op: opLtU64 + k, a: a(0), b: a(1), d: d}, nil
		}
		return instr{op: opLtU32 + k, a: a(0), b: a(1), d: d}, nil
	case ir.OpSelect:
		op := map[kind]opcode{kInt: opSelI, kFlt: opSelF, kRef: opSelR}[fileOf(t)]
		return instr{op: op, a: a(0), b: a(1), c: a(2), d: d}, nil
	case ir.OpExtendS:
		return instr{op: opMovI, a: a(0), d: d}, nil
	case ir.OpExtendU:
		return instr{op: opExtendU, a: a(0), d: d}, nil
	case ir.OpWrap:
		return instr{op: opWrap, a: a(0), d: d}, nil
	case ir.OpI2F:
		return instr{op: pick4(t, opNop, opNop, opI2F32, opI2F64), a: a(0), d: d}, nil
	case ir.OpF2F:
		return instr{op: pick4(t, opNop, opNop, opF2F32, opMovF), a: a(0), d: d}, nil
	case ir.OpF2I:
		return instr{op: pick4(t, opF2I32, opF2I64, opNop, opNop), a: a(0), d: d}, nil
	case ir.OpBits:
		op := map[ir.Kind]opcode{ir.KF32: opBitsF32I, ir.KI32: opBitsI32F, ir.KF64: opBitsF64I, ir.KI64: opBitsI64F}[v.Args[0].Type.Kind]
		return instr{op: op, a: a(0), d: d}, nil
	case ir.OpCheckBounds:
		return instr{op: opCheckBounds, a: a(0), b: a(1), c: a(2)}, nil
	case ir.OpCheckNull:
		return instr{op: opCheckNull, a: a(0), b: a(1)}, nil
	case ir.OpCheckDivZero:
		return instr{op: opCheckDivZero, a: a(0), b: a(1)}, nil
	case ir.OpCheckOverflow:
		w64 := v.Args[0].Type.Kind == ir.KI64
		var op opcode
		switch ir.ArithKind(v.AuxInt) {
		case ir.ArithAdd:
			op = opCheckOvAdd32
		case ir.ArithSub:
			op = opCheckOvSub32
		case ir.ArithMul:
			op = opCheckOvMul32
		case ir.ArithDivS:
			op = opCheckOvDivS32
		default:
			op = opCheckOvMin32
		}
		if w64 {
			op++
		}
		if op == opCheckOvMin32 || op == opCheckOvMin64 {
			return instr{op: op, a: a(0), c: a(1)}, nil
		}
		return instr{op: op, a: a(0), b: a(1), c: a(2)}, nil
	case ir.OpCheckF2I:
		op := opCheckF2I32
		if v.AuxInt == int64(ir.KI64) {
			op = opCheckF2I64
		}
		return instr{op: op, a: a(0), c: a(1)}, nil
	case ir.OpCheckNarrow:
		return instr{op: opCheckNarrow, a: a(0), c: a(1), e: int32(v.AuxInt)}, nil
	case ir.OpRaise:
		return instr{op: opRaise, a: a(0), b: a(1)}, nil
	case ir.OpStmtMark:
		return instr{op: opStmt, imm: v.AuxInt}, nil
	case ir.OpGlobalGet:
		g := c.it.gReg[v.Global]
		return instr{op: opGGetI + opcode(g.k), a: g.i, d: d}, nil
	case ir.OpGlobalSet:
		g := c.it.gReg[v.Global]
		return instr{op: opGSetI + opcode(g.k), a: g.i, b: a(0)}, nil
	case ir.OpCall:
		return instr{op: opCall, fn: c.it.funcs[v.Func.Index], regs: c.regsOf(v.Args), dsts: c.dstsOf(v)}, nil
	case ir.OpCallHost:
		return instr{op: opCallHost, host: c.it.m.Hosts[v.AuxInt], sym: v.Sym, regs: c.regsOf(v.Args), dsts: c.dstsOf(v)}, nil
	case ir.OpExtract:
		src := c.tup[v.Args[0]][v.AuxInt]
		return instr{op: movOp(src.k), a: src.i, d: d}, nil
	case ir.OpStructNew:
		return instr{op: opStructNew, lay: c.it.layoutOf(v.Heap), regs: c.regsOf(v.Args), d: d}, nil
	case ir.OpStructGet:
		f := c.it.layoutOf(v.Heap).fields[v.AuxInt]
		return instr{op: opSGetI + opcode(f.k), a: a(0), b: f.i, d: d}, nil
	case ir.OpStructSet:
		f := c.it.layoutOf(v.Heap).fields[v.AuxInt]
		return instr{op: opSSetI + opcode(f.k), a: a(0), b: f.i, c: a(1)}, nil
	case ir.OpDataNew:
		return instr{op: opDataNew, a: a(0), b: a(1), c: dataClass(v.Heap), d: d, imm: int64(v.Heap.Pack)}, nil
	case ir.OpDataLen:
		return instr{op: opDataLen, a: a(0), d: d}, nil
	case ir.OpDataGet:
		return instr{op: opDataGet, a: a(0), b: a(1), c: dataClass(v.Heap), d: d}, nil
	case ir.OpDataSet:
		return instr{op: opDataSet, a: a(0), b: a(1), c: a(2), e: dataClass(v.Heap)}, nil
	case ir.OpDataCopy:
		return instr{op: opDataCopy, a: a(0), b: a(1), c: a(2), d: a(3), e: a(4)}, nil
	case ir.OpDataFill:
		return instr{op: opDataFill, a: a(0), b: a(1), c: a(2), d: a(3), e: dataClass(v.Heap)}, nil
	case ir.OpModeCheck:
		return instr{op: opModeCheck, imm: v.AuxInt, d: d}, nil
	case ir.OpModeSet:
		return instr{op: opModeSet, imm: v.AuxInt}, nil
	case ir.OpFuelDec:
		return instr{op: opFuelDec, imm: v.AuxInt, d: d}, nil
	case ir.OpSaveFrame:
		return instr{op: opFrameSave, lay: c.it.layoutOf(v.Heap), regs: c.regsOf(v.Args), imm: v.AuxInt}, nil
	case ir.OpLoadFrame:
		return instr{op: opFrameLoad, lay: c.it.layoutOf(v.Heap), d: d}, nil
	}
	if in, ok := c.refOp(v); ok {
		return in, nil
	}
	return instr{}, fmt.Errorf("op %s is not executable", v.Op)
}

func (c *compiler) edge(e ir.Edge) edge {
	out := edge{to: e.To}
	dsts := map[reg]bool{}
	for i, a := range e.Args {
		src, dst := c.reg[a], c.reg[e.To.Params[i]]
		if src == dst {
			continue
		}
		out.moves = append(out.moves, move{k: src.k, src: src.i, dst: dst.i})
		dsts[dst] = true
	}
	for _, mv := range out.moves {
		if dsts[reg{mv.k, mv.src}] {
			out.par = true
		}
	}
	return out
}

func (c *compiler) term(b *ir.Block) (instr, error) {
	t := b.Term
	edges := make([]edge, len(t.Succs))
	for i, e := range t.Succs {
		edges[i] = c.edge(e)
	}
	switch t.Kind {
	case ir.TermJump:
		return instr{op: opJump, edges: edges}, nil
	case ir.TermIf:
		return instr{op: opIf, a: c.reg[t.Cond].i, edges: edges}, nil
	case ir.TermSwitch:
		return instr{op: opSwitch, a: c.reg[t.Cond].i, edges: edges}, nil
	case ir.TermDispatch:
		return instr{op: opDispatch, a: c.reg[t.Cond].i, edges: edges}, nil
	case ir.TermReturn:
		return instr{op: opRet, regs: c.regsOf(t.Args)}, nil
	case ir.TermUnreachable:
		return instr{op: opUnreachable}, nil
	}
	return instr{}, fmt.Errorf("block without a terminator")
}
