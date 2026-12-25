package lower

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// numberClones gives statement ids to the clones that sema checks for generic instances (Part 0
// P4a-9). A clone is in no file, so assignStmtIDs has not reached it. The walk takes each class
// declaration in Program.Classes order (an instance's member bodies, field initializers and
// lambdas), then the procedure bodies in Program.Procs order (the instances of generic
// procedures). Every node that a file holds already has its id and keeps it, so a program
// without generics gets no new id, and the ids of the files stay dense and in source order.
func (l *lowerer) numberClones() {
	for _, ct := range l.prog.Classes {
		if ci := l.prog.ClassInfo[ct]; ci != nil && ci.Decl != nil {
			l.assignStmtIDs(ci.Decl)
		}
	}
	for _, p := range l.prog.Procs {
		for _, s := range p.Body {
			l.assignStmtIDs(s)
		}
	}
}

// numbered reports whether assignStmtIDs has already given n its id: a statement, the
// initializer of a field or auto-property declaration, or a single-line Function lambda.
func (l *lowerer) numbered(n ast.Node) bool {
	switch n := n.(type) {
	case *ast.FieldDecl:
		_, ok := l.initIDs[n.Init]
		return ok
	case *ast.PropertyDecl:
		_, ok := l.initIDs[n.Init]
		return ok
	case *ast.LambdaExpr:
		_, ok := l.initIDs[n]
		return ok
	case ast.Stmt:
		_, ok := l.stmtIDs[n]
		return ok
	}
	return false
}

// intrinsicName is the case-folded callee name of a CallIntrinsic: "__equals", "__hash" or
// "__raise". The Call record holds no name (change request 7), so the first use indexes every
// intrinsic call of Info.Calls by its node.
func (l *lowerer) intrinsicName(c *sema.Call) string {
	if l.intr == nil {
		l.intr = map[*sema.Call]string{}
		for n, call := range l.info.Calls {
			if call != nil && call.Kind == sema.CallIntrinsic {
				l.intr[call] = strings.ToLower(calleeName(n))
			}
		}
	}
	return l.intr[c]
}

// calleeName is the name that a call node calls: the identifier of a call expression or a call
// statement, or a bare identifier; "" for anything else.
func calleeName(n ast.Node) string {
	switch n := n.(type) {
	case *ast.CallExpr:
		if id, ok := n.Fun.(*ast.Ident); ok {
			return id.Name
		}
	case *ast.CallStmt:
		if n.Name != nil {
			return n.Name.Name
		}
	case *ast.Ident:
		return n.Name
	}
	return ""
}

// preludeIntrinsic lowers a call of a prelude intrinsic (Part 0 §7.3). Sema records it as
// CallIntrinsic with the arguments in parameter order:
//   - __Equals(a, b) As Boolean compares two values of one type (equals);
//   - __Hash(x) As Integer hashes a Map or Set key (hash);
//   - __Raise(n) raises runtime error n at the current statement through fs.raise, which
//     Part E turns into a catchable RuntimeError.
func (fs *fnState) preludeIntrinsic(c *sema.Call) (*ir.Value, types.Type) {
	switch name := fs.l.intrinsicName(c); name {
	case "__equals":
		intrinsicArgs(c, name, 2)
		a, at := fs.exprT(c.Args[0])
		b, bt := fs.exprT(c.Args[1])
		return fs.equals(a, fs.convert(b, bt, at), at), types.TBoolean
	case "__hash":
		intrinsicArgs(c, name, 1)
		x, t := fs.exprT(c.Args[0])
		return fs.hash(x, t), types.TInteger
	case "__raise":
		intrinsicArgs(c, name, 1)
		n, t := fs.exprT(c.Args[0])
		fs.raise(fs.convert(n, t, types.TInteger))
		return nil, types.TVoid
	case "__errline", "__errfile":
		intrinsicArgs(c, name, 1)
		return fs.errLineFile(c.Args[0], name == "__errline")
	case "__pixnew", "__pixget", "__pixset", "__pixfill", "__pixpresent":
		return fs.pixIntrinsic(c, name)
	case "__parcores", "__parspawn", "__parpost", "__parrecv", "__parfrom", "__parwait", "__parkill", "__parstat",
		"__parencode", "__pardecode", "__parraise", "__pardispatch", "__parfork":
		return fs.parIntrinsic(c, name)
	case "__mediapolygon", "__mediaimagepixels", "__mediasetimagepixels", "__mediasoundsamples", "__mediamicsamples":
		return fs.mediaIntrinsic(c, name)
	case "__partdraw":
		return fs.partIntrinsic(c)
	case "__fxstamp":
		return fs.fxIntrinsic(c)
	case "__aillm", "__aicomplete", "__aiembed", "__aitranscribe", "__aidescribe", "__aiwait", "__aistate", "__airaw", "__aierror", "__aicancel", "__aifree",
		"__aitools", "__airun", "__aischema", "__airesult":
		return fs.aiIntrinsic(c, name)
	default:
		panic(internalf("unknown prelude intrinsic %q", name))
	}
}

// intrinsicArgs checks the arguments that sema guarantees.
func intrinsicArgs(c *sema.Call, name string, n int) {
	if len(c.Args) < n {
		panic(internalf("%s needs %d arguments, the call has %d", name, n, len(c.Args)))
	}
	for i, a := range c.Args[:n] {
		if a == nil {
			panic(internalf("argument %d of %s is missing", i+1, name))
		}
	}
}

// equals is __Equals on two values of type t, as a Boolean (-1 or 0). A TYPE uses its own
// Operator =(a As T, b As T) As Boolean when it declares one; that is user code and goes
// through callFunc. Everything else is eqValue.
func (fs *fnState) equals(a, b *ir.Value, t types.Type) *ir.Value {
	if st, ok := t.(*types.StructType); ok {
		if op := fs.l.eqOperator(st); op != nil {
			return fs.callFunc(op, a, b)
		}
	}
	return fs.eqValue(a, b, t)
}

// eqValue compares two values of type t without running user code, as a Boolean (-1 or 0):
//   - numbers, Boolean and String with =, enums by their I32 value;
//   - objects, interfaces, function values and arrays by reference, like Is;
//   - a TYPE field by field through $eq_<T>.
func (fs *fnState) eqValue(a, b *ir.Value, t types.Type) *ir.Value {
	switch t.Kind() {
	case types.Integer, types.Long, types.Single, types.Double, types.Boolean, types.String:
		return fs.compare(ir.OpEq, a, t, b, t)
	case types.Enum:
		return fs.v(ir.OpNeg, ir.I32, fs.v(ir.OpEq, ir.I32, a, b))
	case types.Class, types.Interface, types.Proc, types.Nothing, types.Array:
		return fs.v(ir.OpNeg, ir.I32, fs.v(ir.OpRefEq, ir.I32, a, b))
	case types.Struct:
		return fs.genCall(fs.l.eqFunc(t.(*types.StructType)), a, b)
	}
	panic(internalf("__Equals on %s", t))
}

// eqOperator is the IR function of the Operator = that a TYPE declares for two values of
// itself with a Boolean result, or nil when it has none.
func (l *lowerer) eqOperator(st *types.StructType) *ir.Func {
	for _, m := range types.Operators(st, "=", false) {
		if m.Sig == nil || len(m.Sig.Params) != 2 || m.Type == nil || m.Type.Kind() != types.Boolean {
			continue
		}
		if !types.Identical(m.Sig.Params[0].Type, st) || !types.Identical(m.Sig.Params[1].Type, st) {
			continue
		}
		if mi := l.prog.Members[m]; mi != nil && mi.Proc != nil {
			if f := l.funcs[mi.Proc]; f != nil && len(f.Results) == 1 {
				return f
			}
		}
	}
	return nil
}

// eqFunc is $eq_<T>(a, b), the field-by-field equality of a TYPE (Part 0 §7.3). Each field is
// compared with eqValue, so a nested TYPE goes through its own $eq_ and never through a user
// operator; a fixed-array field is compared element by element (eqFixed). The first unequal
// field returns 0, equal values return -1. It never raises.
func (l *lowerer) eqFunc(st *types.StructType) *ir.Func {
	h := l.structs[st]
	ref := ir.Ref(h)
	return l.genFunc("$eq_"+st.IRName(), []ir.Type{ref, ref}, []ir.Type{ir.I32}, func(fs *fnState) {
		a, b := fs.f.Entry().Params[0], fs.f.Entry().Params[1]
		differ := fs.f.NewBlock()
		for i, f := range st.Fields {
			x, y := fs.sget(h, a, i), fs.sget(h, b, i)
			var same *ir.Value
			if at, ok := f.Type.(*types.ArrayType); ok && len(f.Dims) > 0 {
				same = fs.eqFixed(at, x, y)
			} else {
				same = fs.eqValue(x, y, f.Type)
			}
			next := fs.f.NewBlock()
			fs.branch(same, next, differ)
			fs.start(next)
		}
		yes := fs.i32(-1)
		fs.cur().SetReturn(yes)
		fs.start(differ)
		no := fs.i32(0)
		fs.cur().SetReturn(no)
	})
}

// eqFixed compares two fixed arrays of one TYPE field element by element. Their bounds are the
// field's constant bounds, so only the elements can differ.
func (fs *fnState) eqFixed(t *types.ArrayType, x, y *ir.Value) *ir.Value {
	h, dh := fs.arrHeap(t)
	xd, yd := fs.sget(h, x, 0), fs.sget(h, y, 0)
	et := fs.l.irType(t.Elem)
	all := &tempVar{t: types.TBoolean}
	fs.writeVar(all, fs.i32(-1))
	fs.loopN(fs.dop(ir.OpDataLen, ir.I32, dh, xd), func(k *ir.Value) {
		e := fs.eqValue(fs.dop(ir.OpDataGet, et, dh, xd, k), fs.dop(ir.OpDataGet, et, dh, yd, k), t.Elem)
		fs.writeVar(all, fs.v(ir.OpAnd, ir.I32, fs.readVar(all), e))
	})
	return fs.readVar(all)
}

// hash is __Hash(x) for a key of type t (Part 0 §7.3): Integer, Boolean and enums are their
// own hash; Long folds its halves with xor; Single and Double hash their bits, with -0 taken
// as +0 because = treats both as equal; String is $hash_str. Every engine runs this IR, so the
// results are identical everywhere.
func (fs *fnState) hash(x *ir.Value, t types.Type) *ir.Value {
	switch t.Kind() {
	case types.Integer, types.Boolean, types.Enum:
		return x
	case types.Long:
		return fs.fold64(x)
	case types.Single:
		return fs.v(ir.OpBits, ir.I32, fs.plusZero(x, ir.F32))
	case types.Double:
		return fs.fold64(fs.v(ir.OpBits, ir.I64, fs.plusZero(x, ir.F64)))
	case types.String:
		return fs.genCall(fs.l.hashStrFunc(), x)
	}
	panic(internalf("__Hash on %s", t))
}

// fold64 is the low half of the i64 x xor its high half.
func (fs *fnState) fold64(x *ir.Value) *ir.Value {
	hi := fs.v(ir.OpWrap, ir.I32, fs.v(ir.OpShrU, ir.I64, x, fs.i64(32)))
	return fs.v(ir.OpXor, ir.I32, fs.v(ir.OpWrap, ir.I32, x), hi)
}

// plusZero maps -0 to +0 and leaves every other value of the float type t alone.
func (fs *fnState) plusZero(x *ir.Value, t ir.Type) *ir.Value {
	z := fs.zeroIR(t)
	return fs.v(ir.OpSelect, t, fs.v(ir.OpEq, ir.I32, x, z), z, x)
}

// hashStrFunc is $hash_str(s), FNV-1a over the UTF-16 units of s (change request 6): it starts
// at 2166136261, then xors in each unit and multiplies by 16777619, in wrapping 32-bit
// arithmetic. It is pure IR, so every engine computes the same value, and it never raises.
func (l *lowerer) hashStrFunc() *ir.Func {
	return l.genFunc("$hash_str", []ir.Type{ir.Ref(l.str)}, []ir.Type{ir.I32}, func(fs *fnState) {
		s := fs.f.Entry().Params[0]
		h := &tempVar{t: types.TInteger}
		fs.writeVar(h, fs.i32(2166136261))
		fs.loopN(fs.dop(ir.OpDataLen, ir.I32, l.str, s), func(k *ir.Value) {
			u := fs.dop(ir.OpDataGet, ir.I32, l.str, s, k)
			fs.writeVar(h, fs.v(ir.OpMul, ir.I32, fs.v(ir.OpXor, ir.I32, fs.readVar(h), u), fs.i32(16777619)))
		})
		res := fs.readVar(h)
		fs.cur().SetReturn(res)
	})
}

// genCall calls a generated function that never raises ($eq_<T>, $hash_str). It does not go
// through callFunc, so Part E attaches no unwind check to it.
func (fs *fnState) genCall(f *ir.Func, args ...*ir.Value) *ir.Value {
	v := fs.v(ir.OpCall, f.Results[0], args...)
	v.Func = f
	return v
}
