package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

var cmpOps = map[ast.BinaryOp]ir.Op{ast.BinEq: ir.OpEq, ast.BinNe: ir.OpNe, ast.BinLt: ir.OpLt, ast.BinLe: ir.OpLe, ast.BinGt: ir.OpGt, ast.BinGe: ir.OpGe}

// exprT lowers e, applies sema's implicit conversion and returns the value with its type.
func (fs *fnState) exprT(e ast.Expr) (*ir.Value, types.Type) {
	v, t := fs.natural(e)
	if to, ok := fs.l.info.Convert[e]; ok && to != nil {
		v, t = fs.convert(v, t, to), to
	}
	return v, t
}

func (fs *fnState) natural(e ast.Expr) (*ir.Value, types.Type) {
	info := fs.l.info
	if c, ok := info.Consts[e]; ok {
		return fs.constVal(c), c.Type
	}
	if sel, ok := e.(*ast.SelectorExpr); ok {
		if sel.Await && fs.inTask() {
			return fs.await(sel)
		}
		if at := info.ArrayLengths[sel]; at != nil {
			obj, _ := fs.exprT(sel.X)
			h, _ := fs.arrHeap(at)
			n := fs.sget(h, obj, 2)
			for d := 1; d < at.Rank; d++ {
				n = fs.v(ir.OpMul, ir.I32, n, fs.sget(h, obj, 2+2*d))
			}
			return n, types.TInteger
		}
	}
	if v, t, ok := fs.objectExpr(e); ok {
		return v, t
	}
	if v, t, ok := fs.errExpr(e); ok {
		return v, t
	}
	switch e := e.(type) {
	case *ast.InitExpr:
		return fs.objectInitializer(e)
	case *ast.IfExpr:
		return fs.ifExpr(e), info.Types[e]
	case *ast.ParenExpr:
		return fs.exprT(e.X)
	case *ast.Ident:
		return fs.ident(e)
	case *ast.UnaryExpr:
		return fs.unary(e)
	case *ast.BinaryExpr:
		if e.Op == ast.BinAndAlso || e.Op == ast.BinOrElse {
			return fs.shortCircuit(e), types.TBoolean
		}
		a, at := fs.exprT(e.X)
		b, bt := fs.exprT(e.Y)
		v, t := fs.binary(e.Op, a, at, b, bt)
		return fs.binaryResult(e, v, t)
	case *ast.CallExpr:
		if sym := info.ArrayArgs[e]; sym != nil {
			return fs.load(sym), sym.Type // QB "a()": the whole array
		}
		if _, ok := info.Indexes[e]; ok {
			lv := fs.elemLval(e)
			return lv.load(), lv.t
		}
		if c := info.Calls[e]; c != nil {
			return fs.call(c)
		}
	case *ast.SelectorExpr:
		if info.Qualified[e] != nil {
			if c := info.Calls[e]; c != nil {
				return fs.call(c)
			}
			return fs.ident(e.Sel)
		}
		lv := fs.fieldLval(e)
		return lv.load(), lv.t
	case *ast.IntLit:
		if t := info.Types[e]; t != nil && t.Kind() == types.Long {
			return fs.i64(int64(e.Value)), types.TLong
		}
		return fs.i32(int64(e.Value)), types.TInteger
	case *ast.FloatLit:
		if t := info.Types[e]; t != nil && t.Kind() == types.Single {
			return fs.f32(e.Value), types.TSingle
		}
		return fs.f64(e.Value), types.TDouble
	case *ast.StringLit:
		return fs.strConst(e.Value), types.TString
	case *ast.ArrayLit:
		return fs.arrayLit(e)
	case *ast.TupleExpr:
		st := info.Types[e].(*types.StructType)
		dst := fs.newStruct(st)
		for i, item := range e.Items {
			v, _ := fs.exprT(item)
			fs.putValueField(dst, st, i, v)
		}
		return dst, st
	case *ast.AddressExpr:
		return fs.address(e)
	case *ast.LambdaExpr:
		return fs.closure(e)
	case *ast.ThreadExpr:
		return fs.threadStart(e)
	case *ast.BoolLit:
		if e.Value {
			return fs.i32(-1), types.TBoolean
		}
		return fs.i32(0), types.TBoolean
	}
	panic(internalf("expression %T is not lowered", e))
}

func (fs *fnState) ident(e *ast.Ident) (*ir.Value, types.Type) {
	info := fs.l.info
	if p := info.Results[e]; p != nil && p.Result != nil {
		return fs.load(p.Result), p.Result.Type
	}
	if c := info.Calls[e]; c != nil {
		return fs.call(c)
	}
	sym := fs.symOf(e)
	if sym.Kind == sema.SymConst && sym.Const != nil {
		return fs.constVal(*sym.Const), sym.Const.Type
	}
	if sym.Kind == sema.SymBuiltin && sym.Builtin != nil && sym.Builtin.Const != nil {
		return fs.constVal(*sym.Builtin.Const), sym.Builtin.Const.Type
	}
	return fs.load(sym), sym.Type
}

func (fs *fnState) unary(e *ast.UnaryExpr) (*ir.Value, types.Type) {
	v, t := fs.exprT(e.X)
	it := fs.l.irType(t)
	small := types.IsSmallInt(t)
	switch e.Op {
	case ast.UnaryPlus:
		return v, t
	case ast.UnaryNeg:
		if small {
			return fs.fitSmall(fs.v(ir.OpNeg, it, v), t), t
		}
		if it.IsInt() && fs.l.checked {
			fs.check(ir.ArithNeg, v)
		}
		return fs.v(ir.OpNeg, it, v), t
	}
	if small {
		// Not of a Byte or UShort leaves the range, so Not always wraps (P4b section 7.2).
		return fs.wrapSmall(fs.v(ir.OpNot, it, v), t), t
	}
	return fs.v(ir.OpNot, it, v), t
}

// binary lowers a binary operator on evaluated operands (also used by compound assignment).
func (fs *fnState) binary(op ast.BinaryOp, a *ir.Value, at types.Type, b *ir.Value, bt types.Type) (*ir.Value, types.Type) {
	if op != ast.BinConcat && (at.Kind() == types.Scalar || bt.Kind() == types.Scalar) {
		return fs.scalarBinary(op, a, at, b, bt)
	}
	switch op {
	case ast.BinShl, ast.BinShr:
		t := types.Promote(at, bt)
		x, y := fs.convert(a, at, t), fs.convert(b, bt, t)
		irop := ir.OpShl
		if op == ast.BinShr {
			irop = ir.OpShrS
		}
		v := fs.v(irop, fs.l.irType(t), x, y)
		if types.IsSmallInt(t) {
			v = fs.wrapSmall(v, t)
		}
		return v, t
	case ast.BinConcat:
		return fs.rt("rt_str_concat", fs.toStr(a, at), fs.toStr(b, bt)), types.TString
	case ast.BinPow:
		if r, ok := fs.powConst(a, at, b); ok {
			return r, types.TDouble
		}
		return fs.rt("rt_pow", fs.convert(a, at, types.TDouble), fs.convert(b, bt, types.TDouble)), types.TDouble
	case ast.BinAdd, ast.BinSub, ast.BinMul:
		if op == ast.BinAdd && at.Kind() == types.String {
			return fs.rt("rt_str_concat", a, b), types.TString
		}
		t := types.Promote(at, bt)
		it := fs.l.irType(t)
		x, y := fs.convert(a, at, t), fs.convert(b, bt, t)
		irop, kind := ir.OpAdd, ir.ArithAdd
		if op == ast.BinSub {
			irop, kind = ir.OpSub, ir.ArithSub
		} else if op == ast.BinMul {
			irop, kind = ir.OpMul, ir.ArithMul
		}
		if types.IsSmallInt(t) {
			return fs.fitSmall(fs.v(irop, it, x, y), t), t
		}
		if it.IsInt() && fs.l.checked {
			fs.check(kind, x, y)
		}
		return fs.v(irop, it, x, y), t
	case ast.BinDiv:
		var t types.Type = types.TDouble
		if at.Kind() == types.Single && bt.Kind() == types.Single {
			t = types.TSingle
		}
		return fs.v(ir.OpDivF, fs.l.irType(t), fs.convert(a, at, t), fs.convert(b, bt, t)), t
	case ast.BinIntDiv, ast.BinMod:
		t := intDivType(at, bt)
		it := fs.l.irType(t)
		x, y := fs.convert(a, at, t), fs.convert(b, bt, t)
		fs.checkOp(ir.OpCheckDivZero, 0, y)
		if op == ast.BinMod {
			return fs.v(ir.OpRemS, it, x, y), t
		}
		if types.IsSmallInt(t) {
			return fs.fitSmall(fs.v(ir.OpDivS, it, x, y), t), t
		}
		if fs.l.checked {
			fs.check(ir.ArithDivS, x, y)
		}
		return fs.v(ir.OpDivS, it, x, y), t
	case ast.BinAnd, ast.BinOr, ast.BinXor, ast.BinEqv, ast.BinImp:
		v, t := fs.logic(op, a, at, b, bt)
		if (op == ast.BinEqv || op == ast.BinImp) && types.IsSmallInt(t) {
			v = fs.wrapSmall(v, t) // Eqv and Imp use Not (P4b section 7.2)
		}
		return v, t
	}
	if irop, ok := cmpOps[op]; ok {
		return fs.compare(irop, a, at, b, bt), types.TBoolean
	}
	panic(internalf("binary operator %d is not lowered", op))
}

// intOf is the type that comparisons and logic use for t: Integer for a Boolean or an enum
// (Part 0 §4.6), t itself otherwise.
func intOf(t types.Type) types.Type {
	if k := t.Kind(); k == types.Boolean || k == types.Enum {
		return types.TInteger
	}
	return t
}

// compare returns a Boolean (-1/0); strings compare ordinally through rt_str_cmp, and = and <>
// through rt_str_eq (reference test, then length, then units).
func (fs *fnState) compare(op ir.Op, a *ir.Value, at types.Type, b *ir.Value, bt types.Type) *ir.Value {
	var c *ir.Value
	if at.Kind() == types.String {
		c = fs.strCompare(op, a, b)
	} else {
		t := types.Promote(intOf(at), intOf(bt))
		c = fs.v(op, ir.I32, fs.convert(a, at, t), fs.convert(b, bt, t))
	}
	return fs.v(ir.OpNeg, ir.I32, c)
}

// strCompare is the 0/1 result of a String comparison. An operand that is the constant "" turns
// = and <> into a length test.
func (fs *fnState) strCompare(op ir.Op, a, b *ir.Value) *ir.Value {
	if op != ir.OpEq && op != ir.OpNe {
		return fs.v(op, ir.I32, fs.rt("rt_str_cmp", a, b), fs.i32(0))
	}
	var r *ir.Value
	switch {
	case fs.emptyStr(b):
		r = fs.v(ir.OpEq, ir.I32, fs.dop(ir.OpDataLen, ir.I32, fs.l.str, a), fs.i32(0))
	case fs.emptyStr(a):
		r = fs.v(ir.OpEq, ir.I32, fs.dop(ir.OpDataLen, ir.I32, fs.l.str, b), fs.i32(0))
	default:
		r = fs.rt("rt_str_eq", a, b)
	}
	if op == ir.OpNe {
		return fs.v(ir.OpEq, ir.I32, r, fs.i32(0))
	}
	return r
}

// emptyStr reports whether v is the constant "".
func (fs *fnState) emptyStr(v *ir.Value) bool {
	return v.Op == ir.OpConstStr && len(fs.l.m.Strings[v.AuxInt]) == 0
}

// logic lowers And/Or/Xor/Eqv/Imp: Boolean when both sides are Boolean, else on the promoted integer type.
func (fs *fnState) logic(op ast.BinaryOp, a *ir.Value, at types.Type, b *ir.Value, bt types.Type) (*ir.Value, types.Type) {
	var t types.Type = types.TBoolean
	if at.Kind() != types.Boolean || bt.Kind() != types.Boolean {
		t = types.Promote(intOf(at), intOf(bt))
	}
	it := fs.l.irType(t)
	x, y := fs.convert(a, at, t), fs.convert(b, bt, t)
	switch op {
	case ast.BinAnd:
		return fs.v(ir.OpAnd, it, x, y), t
	case ast.BinOr:
		return fs.v(ir.OpOr, it, x, y), t
	case ast.BinXor:
		return fs.v(ir.OpXor, it, x, y), t
	case ast.BinEqv:
		return fs.v(ir.OpNot, it, fs.v(ir.OpXor, it, x, y)), t
	}
	return fs.v(ir.OpOr, it, fs.v(ir.OpNot, it, x), y), t
}

// shortCircuit lowers AndAlso/OrElse to a Boolean through a temporary SSA variable.
func (fs *fnState) shortCircuit(e *ast.BinaryExpr) *ir.Value {
	tmp := &tempVar{t: types.TBoolean}
	isAnd := e.Op == ast.BinAndAlso
	c := fs.cond(e.X)
	short := int64(0)
	if !isAnd {
		short = -1
	}
	fs.writeVar(tmp, fs.i32(short))
	rhs, done := fs.f.NewBlock(), fs.f.NewBlock()
	if isAnd {
		fs.cur().SetIf(c, ir.Edge{To: rhs}, ir.Edge{To: done})
	} else {
		fs.cur().SetIf(c, ir.Edge{To: done}, ir.Edge{To: rhs})
	}
	fs.seal(rhs)
	fs.b = rhs
	fs.writeVar(tmp, fs.boolOf(e.Y))
	fs.jump(done)
	fs.seal(done)
	fs.b = done
	return fs.readVar(tmp)
}

// truth returns i32 1/0 for v != 0.
func (fs *fnState) truth(v *ir.Value, t types.Type) *ir.Value {
	return fs.v(ir.OpNe, ir.I32, v, fs.zeroIR(fs.l.irType(t)))
}

// cond lowers a condition to an i32 that is non-zero for true.
func (fs *fnState) cond(e ast.Expr) *ir.Value {
	v, t := fs.exprT(e)
	if k := t.Kind(); k == types.Boolean || k == types.Integer {
		return v
	}
	return fs.truth(v, t)
}

// boolOf lowers e to a Boolean -1/0.
func (fs *fnState) boolOf(e ast.Expr) *ir.Value {
	v, t := fs.exprT(e)
	if t.Kind() == types.Boolean {
		return v
	}
	return fs.v(ir.OpNeg, ir.I32, fs.truth(v, t))
}

// convert performs a numeric/Boolean conversion; identical types are a no-op. Nothing and
// reference conversions go through convertRef.
func (fs *fnState) convert(v *ir.Value, from, to types.Type) *ir.Value {
	if to == nil || from == nil || types.Identical(from, to) {
		return v
	}
	if st, ok := to.(*types.StructType); ok && st.Nullable {
		dst := fs.newStruct(st)
		if from != types.TNothing {
			fs.sset(fs.l.structs[st], dst, 0, fs.i32(-1))
			fs.putValueField(dst, st, 1, fs.convert(v, from, st.Fields[1].Type))
		}
		return dst
	}
	if to.Kind() == types.Scalar {
		return fs.scalarOp(to, "cast", fs.toStr(v, from), fs.strConst(""))
	}
	if from.Kind() == types.Scalar && to == types.TString {
		return v
	}
	if r, ok := fs.convertRef(v, from, to); ok {
		return r
	}
	if r, ok := fs.convertFixed(v, from, to); ok {
		return r
	}
	if r, ok := fs.convertSmall(v, from, to); ok {
		return r
	}
	// A Boolean or an enum value is its Integer value; an Integer becomes an enum unchecked
	// (Part 0 §4.6).
	fk := from.Kind()
	if fk == types.Boolean || fk == types.Enum {
		fk = types.Integer
	}
	switch to.Kind() {
	case types.Enum:
		if fk == types.Integer {
			return v
		}
	case types.Integer:
		switch fk {
		case types.Integer:
			return v
		case types.Long:
			fs.checkOp(ir.OpCheckNarrow, 0, v)
			return fs.v(ir.OpWrap, ir.I32, v)
		case types.Single, types.Double:
			return fs.f2i(v, ir.KI32)
		}
	case types.Long:
		switch fk {
		case types.Integer:
			return fs.v(ir.OpExtendS, ir.I64, v)
		case types.Single, types.Double:
			return fs.f2i(v, ir.KI64)
		}
	case types.Single:
		switch fk {
		case types.Integer, types.Long:
			return fs.v(ir.OpI2F, ir.F32, v)
		case types.Double:
			return fs.v(ir.OpF2F, ir.F32, v)
		}
	case types.Double:
		switch fk {
		case types.Integer, types.Long:
			return fs.v(ir.OpI2F, ir.F64, v)
		case types.Single:
			return fs.v(ir.OpF2F, ir.F64, v)
		}
	case types.Boolean:
		if types.IsNumeric(from) {
			return fs.v(ir.OpNeg, ir.I32, fs.truth(v, from))
		}
	}
	panic(internalf("cannot convert %s to %s", from, to))
}

// f2i rounds half to even with a range check (error 6).
func (fs *fnState) f2i(v *ir.Value, k ir.Kind) *ir.Value {
	fs.checkOp(ir.OpCheckF2I, int64(k), v)
	t := ir.I32
	if k == ir.KI64 {
		t = ir.I64
	}
	return fs.v(ir.OpF2I, t, v)
}

// toStr is the Str conversion used by & (P0-3).
func (fs *fnState) toStr(v *ir.Value, t types.Type) *ir.Value {
	if st, ok := t.(*types.StructType); ok && st.Nullable {
		h := fs.l.structs[st]
		value := fs.toStr(fs.sget(h, v, 1), st.Fields[1].Type)
		return fs.v(ir.OpSelect, value.Type, fs.sget(h, v, 0), value, fs.strConst("Nothing"))
	}
	switch t.Kind() {
	case types.Integer, types.Enum, types.Byte, types.SByte, types.Short, types.UShort:
		return fs.rt("rt_str_i32", v)
	case types.Long:
		return fs.rt("rt_str_i64", v)
	case types.Single:
		return fs.host("wb.fmt_f32", v)
	case types.Double:
		return fs.host("wb.fmt_f64", v)
	case types.Boolean:
		return fs.rt("rt_str_bool", v)
	case types.String, types.FixedString, types.Scalar:
		return v
	}
	panic(internalf("cannot convert %s to String", t))
}

func (fs *fnState) call(c *sema.Call) (*ir.Value, types.Type) {
	switch c.Kind {
	case sema.CallUser:
		return fs.userCall(c)
	case sema.CallMethod:
		return fs.methodCall(c)
	case sema.CallCtor:
		return fs.ctorCall(c)
	case sema.CallClosure:
		return fs.closureCall(c)
	case sema.CallIntrinsic:
		return fs.preludeIntrinsic(c)
	}
	return fs.builtinCall(c)
}

func (fs *fnState) builtinCall(c *sema.Call) (*ir.Value, types.Type) {
	ov := c.Overload
	if ov == nil || ov.Bind == builtins.BindConst {
		if c.Builtin != nil && c.Builtin.Const != nil {
			return fs.constVal(*c.Builtin.Const), c.Builtin.Const.Type
		}
		panic(internalf("builtin call without an overload"))
	}
	args, ts := fs.args(c, ov.Params)
	switch ov.Bind {
	case builtins.BindIntrinsic:
		if ov.Target == "cint" && ov.Result != nil {
			// "cint" converts to the overload's Result (B.2): Integer for the modern
			// CInt, Short for QB's CINT, Integer for QB's CLNG, a small kind for
			// CByte..CUShort.
			return fs.convert(args[0], ts[0], ov.Result), ov.Result
		}
		return fs.intrinsic(ov.Target, args, ts)
	case builtins.BindRtlib:
		if ov.Stmt {
			args = append(args, fs.stmtVal())
		}
		args = fs.fitRt(ov.Target, args) // QB overloads: Single arguments of f64 targets (B.2)
		return fs.fitResult(fs.rt(ov.Target, args...), ov.Result), ov.Result
	case builtins.BindHost:
		if ov.Stmt && !ov.ErrCode {
			args = append(args, fs.stmtVal()) // P3-12: the host raises the error itself
		}
		args = fs.fitHost(ov.Target, args)
		if ov.Target == "wb.sleep" && fs.inTask() {
			fs.callFunc(fs.l.tasks.delay, args...)
			fs.pauseTask()
			return nil, types.TVoid
		}
		v := fs.host(ov.Target, args...)
		if ov.ErrCode {
			fs.raiseIfNonZero(v)
			return nil, types.TVoid
		}
		return fs.fitResult(v, ov.Result), ov.Result
	}
	panic(internalf("builtin %s cannot be called here", c.Builtin.Name))
}

// args evaluates builtin arguments (or their defaults) and converts them to the parameter types.
func (fs *fnState) args(c *sema.Call, params []builtins.Param) ([]*ir.Value, []types.Type) {
	vals := make([]*ir.Value, len(params))
	ts := make([]types.Type, len(params))
	for i, p := range params {
		var v *ir.Value
		var t types.Type
		switch {
		case i < len(c.Args) && c.Args[i] != nil:
			v, t = fs.exprT(c.Args[i])
		case i < len(c.Defaults) && c.Defaults[i] != nil:
			v, t = fs.constVal(*c.Defaults[i]), c.Defaults[i].Type
		case p.Default != nil:
			v, t = fs.constVal(*p.Default), p.Default.Type
		default:
			panic(internalf("missing argument %d", i+1))
		}
		if p.Type != nil {
			v, t = fs.convert(v, t, p.Type), p.Type
		}
		vals[i], ts[i] = v, t
	}
	return vals, ts
}

// intrinsic lowers the BindIntrinsic builtins of Part 0 §4.6.
func (fs *fnState) intrinsic(name string, args []*ir.Value, ts []types.Type) (*ir.Value, types.Type) {
	if name == "copyarray" {
		at := ts[0].(*types.ArrayType)
		return fs.cloneArray(at, args[0]), at
	}
	if name == "lbound" || name == "ubound" {
		return fs.bound(name, args, ts), types.TInteger
	}
	x, t := args[0], ts[0]
	it := fs.l.irType(t)
	isF := types.IsFloat(t)
	switch name {
	case "len":
		v := fs.v(ir.OpDataLen, ir.I32, x)
		v.Heap = fs.l.str
		return v, types.TInteger
	case "abs":
		if isF {
			return fs.v(ir.OpAbsF, it, x), t
		}
		if fs.l.checked {
			fs.check(ir.ArithAbs, x)
		}
		neg := fs.v(ir.OpNeg, it, x)
		return fs.v(ir.OpSelect, it, fs.v(ir.OpLt, ir.I32, x, fs.zeroIR(it)), neg, x), t
	case "sgn":
		z := fs.zeroIR(it)
		gt := fs.v(ir.OpGt, ir.I32, x, z)
		lt := fs.v(ir.OpLt, ir.I32, x, z)
		return fs.v(ir.OpSub, ir.I32, gt, lt), types.TInteger
	case "int", "fix":
		if !isF {
			return x, t
		}
		op := ir.OpFloor
		if name == "fix" {
			op = ir.OpTrunc
		}
		return fs.v(op, it, x), t
	case "cint":
		return fs.convert(x, t, types.TInteger), types.TInteger
	case "clng":
		return fs.convert(x, t, types.TLong), types.TLong
	case "csng":
		return fs.convert(x, t, types.TSingle), types.TSingle
	case "cdbl":
		return fs.convert(x, t, types.TDouble), types.TDouble
	case "rgb":
		mask := func(v *ir.Value) *ir.Value { return fs.v(ir.OpAnd, ir.I32, v, fs.i32(255)) }
		r := fs.v(ir.OpShl, ir.I32, mask(x), fs.i32(16))
		g := fs.v(ir.OpShl, ir.I32, mask(args[1]), fs.i32(8))
		return fs.v(ir.OpOr, ir.I32, fs.v(ir.OpOr, ir.I32, r, g), mask(args[2])), types.TInteger
	case "min", "max":
		y := args[1]
		op := ir.OpLt
		if name == "max" {
			op = ir.OpGt
		}
		return fs.v(ir.OpSelect, it, fs.v(op, ir.I32, y, x), y, x), t
	}
	panic(internalf("unknown intrinsic %s", name))
}
