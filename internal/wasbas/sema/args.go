package sema

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// candidate is one procedure a call may bind to: a module procedure or a
// member (method, constructor, accessor or operator). proc is nil for members
// without a body of their own (MustOverride and interface members).
type candidate struct {
	proc   *Proc
	member *types.Member
	sig    *types.Signature
}

// argVal is one given argument. x is the value (a NamedArg is split into name
// and x; x is nil for an omitted positional argument) and t its natural type.
// Target-typed arguments retain element or annotation types for overload
// selection and are checked against the selected parameter only once.
type argVal struct {
	x           ast.Expr
	name        *ast.Ident
	t           types.Type
	target      bool
	elems       []types.Type
	annotations []types.Type
	addresses   []*Call
}

// argMap assigns the arguments to one candidate: slot[i] is the index of the
// argument for parameter i (-1 when absent); extra lists, in order, the
// arguments that go to the ParamArray.
type argMap struct {
	slot  []int
	extra []int
}

// argVals evaluates the arguments of a call once for all candidates. A
// positional argument after a named one was WB1032 in the parser, so the call
// fails without a diagnostic of its own.
func (c *checker) argVals(args []ast.Expr) ([]argVal, bool) {
	vals := make([]argVal, len(args))
	ok, named := true, false
	for i, x := range args {
		if na, isNamed := x.(*ast.NamedArg); isNamed {
			if na.Name.Suffix != 0 && !c.qbAt(na.Name.S) {
				c.suffixError(na.Name, "WB4001")
			}
			named = true
			vals[i] = argVal{x: na.Value, name: na.Name}
		} else {
			if named {
				ok = false
			}
			vals[i] = argVal{x: x}
		}
		switch v := &vals[i]; {
		case v.x == nil:
		case targetTyped(v.x):
			v.target = true
			switch x := v.x.(type) {
			case *ast.ArrayLit:
				for _, elem := range x.Elems {
					t := c.expr(elem)
					v.elems = append(v.elems, t)
					if t == nil {
						ok = false
					}
				}
				if elem := dominantType(v.elems); elem != nil {
					v.t = types.NewArray(elem, 1)
				}
			case *ast.AddressExpr:
				v.addresses = c.addressChoices(x)
				if len(v.addresses) == 0 {
					ok = false
				}
			case *ast.LambdaExpr:
				for _, param := range x.Params {
					var t types.Type
					if param != nil && param.Type != nil {
						t = c.resolveType(param.Type)
						if t == nil {
							ok = false
						}
						if t != nil && param.Array {
							t = c.arrayOf(t, param.Rank, param.Type.S)
						}
					}
					v.annotations = append(v.annotations, t)
				}
			}
		default:
			if v.t = c.expr(v.x); v.t == nil {
				ok = false
			}
		}
	}
	return vals, ok
}

// fitsTargetVal checks only information available without checking a lambda
// body or committing a literal to a particular parameter type.
func fitsTargetVal(v argVal, to types.Type) bool {
	if !fitsTarget(v.x, to) {
		return false
	}
	switch v.x.(type) {
	case *ast.ArrayLit:
		at := to.(*types.ArrayType)
		for _, t := range v.elems {
			if !types.Widens(t, at.Elem) {
				return false
			}
		}
	case *ast.AddressExpr:
		for _, addr := range v.addresses {
			if types.Identical(addr.Proc.CallbackSignature(), to) {
				return true
			}
		}
		return false
	case *ast.LambdaExpr:
		sig := to.(*types.Signature)
		for i, t := range v.annotations {
			if t != nil && !types.Identical(t, sig.Params[i].Type) {
				return false
			}
		}
	}
	return true
}

func targetTyped(x ast.Expr) bool {
	switch x.(type) {
	case *ast.ArrayLit, *ast.LambdaExpr, *ast.AddressExpr:
		return true
	}
	return false
}

// fitsTarget reports whether a target-typed argument can bind to type to: an
// array literal needs a one-dimensional array; a lambda needs a function type
// that lambdaFits (as many parameters, Sub for Sub, Function for Function).
func fitsTarget(x ast.Expr, to types.Type) bool {
	switch x := x.(type) {
	case *ast.ArrayLit:
		at, ok := to.(*types.ArrayType)
		return ok && at.Rank == 1
	case *ast.AddressExpr:
		_, ok := to.(*types.Signature)
		return ok
	case *ast.LambdaExpr:
		sig, ok := to.(*types.Signature)
		return ok && lambdaFits(x, sig)
	}
	return true
}

// mapArgs maps vals to the parameters of cd (Part 0 section 4.6): positional
// arguments first, then named ones; positional arguments past the fixed
// parameters go to a ParamArray. With report it gives WB2126 and WB2127 at the
// parameter name and WB2010 at name for a missing or surplus argument.
func (c *checker) mapArgs(name *ast.Ident, cd candidate, vals []argVal, report bool) (argMap, bool) {
	params := cd.sig.Params
	n := len(params)
	fixed := n
	if n > 0 && params[n-1].ParamArray {
		fixed = n - 1
	}
	m := argMap{slot: make([]int, n)}
	for i := range m.slot {
		m.slot[i] = -1
	}
	arity, ok := true, true
	for k, v := range vals {
		switch {
		case v.name != nil:
		case k < fixed:
			if v.x != nil {
				m.slot[k] = k
			}
		case fixed < n && v.x != nil:
			m.extra = append(m.extra, k)
		default:
			arity = false
		}
	}
	for k, v := range vals {
		if v.name == nil {
			continue
		}
		i := paramIndex(params[:fixed], v.name.Name)
		switch {
		case i < 0:
			ok = false
			if report {
				c.report("WB2126", v.name.S, "proc", name.Name, "name", v.name.Name)
			}
		case m.slot[i] >= 0:
			ok = false
			if report {
				c.report("WB2127", v.name.S, "name", v.name.Name)
			}
		default:
			m.slot[i] = k
		}
	}
	for i := 0; i < fixed; i++ {
		if m.slot[i] < 0 && !params[i].Optional {
			arity = false
		}
	}
	if !arity && report {
		c.report("WB2010", name.S, "name", name.Name, "expected", sigArity(params), "got", strconv.Itoa(countVals(vals)))
	}
	return m, ok && arity
}

func paramIndex(params []*types.Param, name string) int {
	for i, p := range params {
		if strings.EqualFold(p.Name, name) {
			return i
		}
	}
	return -1
}

// sigArity is the WB2010 "expected" text: "N or more" with a ParamArray.
func sigArity(params []*types.Param) string {
	required, n := 0, len(params)
	for _, p := range params {
		if !p.Optional && !p.ParamArray {
			required++
		}
	}
	if n > 0 && params[n-1].ParamArray {
		return strconv.Itoa(required) + " or more"
	}
	return arityText(required, n)
}

func countVals(vals []argVal) int {
	n := 0
	for _, v := range vals {
		if v.x != nil {
			n++
		}
	}
	return n
}

func valTypes(vals []argVal) string {
	parts := make([]string, len(vals))
	for i, v := range vals {
		if v.t != nil {
			parts[i] = v.t.String()
		}
	}
	return strings.Join(parts, ", ")
}

// fit compares the mapped arguments with the parameters: exact when every
// argument has its parameter's type, fits when each widens to it. Target-typed
// arguments must suit their parameter and are never exact; neither is packing
// into a ParamArray.
func fit(sig *types.Signature, m argMap, vals []argVal) (exact, fits bool) {
	exact, fits = true, true
	check := func(v argVal, to types.Type) {
		switch {
		case bad(to):
			exact, fits = false, false
		case v.target:
			if !types.Identical(v.t, to) || v.t == nil {
				exact = false
			}
			if !fitsTargetVal(v, to) {
				exact = false
				fits = false
			}
		case !types.Widens(v.t, to):
			exact, fits = false, false
		case !types.Identical(v.t, to):
			exact = false
		}
	}
	for i, k := range m.slot {
		if k >= 0 {
			check(vals[k], sig.Params[i].Type)
		}
	}
	n := len(sig.Params)
	if n == 0 || !sig.Params[n-1].ParamArray {
		return exact, fits
	}
	at, ok := sig.Params[n-1].Type.(*types.ArrayType)
	if !ok {
		return false, false
	}
	if len(m.extra) == 1 && passThrough(vals[m.extra[0]], at) {
		if !types.Identical(vals[m.extra[0]].t, at) {
			exact = false
		}
		return exact, fits
	}
	exact = false
	for _, k := range m.extra {
		check(vals[k], at.Elem)
	}
	return exact, fits
}

func passThrough(v argVal, at *types.ArrayType) bool {
	if _, literal := v.x.(*ast.ArrayLit); literal {
		return fitsTargetVal(v, at)
	}
	return !v.target && types.Identical(v.t, at)
}

// choose picks among the mapped candidates (P0-40 rules): the unique exact
// one, else the one whose parameter types all widen to those of every other
// fitting candidate. It returns -1 and the number of fitting candidates when
// there is none.
func choose(cands []candidate, maps []argMap, mapped []bool, vals []argVal) (int, int) {
	var exact, fits []int
	for i, cd := range cands {
		if !mapped[i] {
			continue
		}
		e, f := fit(cd.sig, maps[i], vals)
		if e {
			exact = append(exact, i)
		}
		if f {
			fits = append(fits, i)
		}
	}
	if len(exact) == 1 {
		return exact[0], len(fits)
	}
	best := -1
	for _, a := range fits {
		isBest := true
		for _, b := range fits {
			if a != b && !moreSpecificCand(cands[a], cands[b], maps[a], maps[b], vals) {
				isBest = false
				break
			}
		}
		if isBest {
			if best >= 0 {
				return -1, len(fits)
			}
			best = a
		}
	}
	return best, len(fits)
}

// argParam is the parameter type argument k binds to under m (the element
// type for a ParamArray argument), or nil.
func argParam(cd candidate, m argMap, k int) types.Type {
	for i, s := range m.slot {
		if s == k {
			return cd.sig.Params[i].Type
		}
	}
	n := len(cd.sig.Params)
	if n == 0 {
		return nil
	}
	at, ok := cd.sig.Params[n-1].Type.(*types.ArrayType)
	if !ok {
		return nil
	}
	for _, e := range m.extra {
		if e == k {
			return at.Elem
		}
	}
	return nil
}

func argParamVal(cd candidate, m argMap, k int, v argVal) types.Type {
	if len(m.extra) == 1 && m.extra[0] == k && len(cd.sig.Params) > 0 {
		if at, ok := cd.sig.Params[len(cd.sig.Params)-1].Type.(*types.ArrayType); ok && passThrough(v, at) {
			return at
		}
	}
	return argParam(cd, m, k)
}

func moreSpecificCand(a, b candidate, ma, mb argMap, vals []argVal) bool {
	for k, v := range vals {
		if v.x == nil {
			continue
		}
		pa, pb := argParamVal(a, ma, k, v), argParamVal(b, mb, k, v)
		if la, ok := v.x.(*ast.ArrayLit); ok && la != nil {
			aa, aok := pa.(*types.ArrayType)
			ab, bok := pb.(*types.ArrayType)
			if aok && bok && types.NarrowerOrEqual(aa.Elem, ab.Elem) {
				continue
			}
		}
		if pa != nil && pb != nil && !types.NarrowerOrEqual(pa, pb) {
			return false
		}
	}
	return true
}

// bindCall binds args to one of cands at name. A single candidate reports its
// own argument errors. With several, the chosen one is bound; WB2124 when
// several fit equally well, WB2011 when none fits. It returns nil after an
// error. Kind is CallUser; callers set CallMethod or CallCtor.
func (c *checker) bindCall(name *ast.Ident, cands []candidate, args []ast.Expr) *Call {
	vals, ok := c.argVals(args)
	if !ok || len(cands) == 0 {
		return nil
	}
	if len(cands) == 1 {
		m, ok := c.mapArgs(name, cands[0], vals, true)
		if !ok {
			return nil
		}
		return c.bindMapped(cands[0], m, vals)
	}
	maps := make([]argMap, len(cands))
	mapped := make([]bool, len(cands))
	for i, cd := range cands {
		maps[i], mapped[i] = c.mapArgs(name, cd, vals, false)
	}
	best, nfits := choose(cands, maps, mapped, vals)
	switch {
	case best >= 0:
		return c.bindMapped(cands[best], maps[best], vals)
	case nfits == 0:
		c.report("WB2011", name.S, "name", name.Name, "args", valTypes(vals))
	default:
		c.report("WB2124", name.S, "name", name.Name, "count", strconv.Itoa(nfits))
	}
	return nil
}

// bindMapped binds the mapped arguments to cd. Target-typed arguments are
// checked against their parameter type; every argument goes through
// bindTyped; absent ones take their default; a ParamArray gets packed elements
// or the one array passed through.
func (c *checker) bindMapped(cd candidate, m argMap, vals []argVal) *Call {
	params := cd.sig.Params
	n := len(params)
	res := &Call{Kind: CallUser, Proc: cd.proc, Member: cd.member, Result: cd.sig.Result}
	res.Args = make([]ast.Expr, n)
	res.Defaults = make([]*types.ConstValue, n)
	res.ByRefOut = make([]bool, n)
	ok := true
	var seen []*Symbol
	for i, k := range m.slot {
		if k < 0 {
			res.Defaults[i] = params[i].Default
			continue
		}
		v := vals[k]
		if v.name != nil && c.qbAt(v.name.S) {
			c.checkSuffix(v.name, params[i].Type)
		}
		t := v.t
		if v.target {
			t = c.exprWant(v.x, params[i].Type)
		}
		res.Args[i] = v.x
		if !c.bindTyped(res, i, params[i], v.x, t, cd.proc, &seen) {
			ok = false
		}
	}
	if n > 0 && params[n-1].ParamArray && !c.bindPack(res, params[n-1], m, vals) {
		ok = false
	}
	if !ok {
		return nil
	}
	return res
}

// bindPack binds the ParamArray arguments. One argument of the array type
// itself is passed through; otherwise every argument becomes an element of a
// new array (Pack is set even when there are none).
func (c *checker) bindPack(res *Call, prm *types.Param, m argMap, vals []argVal) bool {
	at, isArray := prm.Type.(*types.ArrayType)
	if !isArray {
		return false
	}
	if len(m.extra) == 1 && passThrough(vals[m.extra[0]], at) {
		v := vals[m.extra[0]]
		if v.target && c.exprWant(v.x, at) == nil {
			return false
		}
		res.Args[len(res.Args)-1] = v.x
		return true
	}
	res.Pack = true
	ok := true
	for _, k := range m.extra {
		v := vals[k]
		t := v.t
		if v.target {
			t = c.exprWant(v.x, at.Elem)
		}
		if !c.coerce(v.x, t, at.Elem, ctxConvert) {
			ok = false
		}
		res.Packed = append(res.Packed, v.x)
	}
	return ok
}

// candidates turns members into candidates, each with its own Proc.
func (c *checker) candidates(ms []*types.Member) []candidate {
	out := make([]candidate, 0, len(ms))
	for _, m := range ms {
		if m.Sig == nil {
			continue
		}
		var p *Proc
		if info := c.prog.Members[m]; info != nil {
			p = info.Proc
		}
		out = append(out, candidate{proc: p, member: m, sig: m.Sig})
	}
	return out
}

// procCall binds a call of the module procedure sym (P4a-17 to P4a-19). A
// single procedure called with plain positional arguments keeps the P1
// userCall path. Overloads, named arguments, a ParamArray and target-typed
// arguments go through bindCall. Info.Uses of the name ends up at the chosen
// overload's symbol.
func (c *checker) procCall(name *ast.Ident, sym *Symbol, args []ast.Expr) *Call {
	procs := sym.Overloads
	if len(procs) == 0 {
		procs = []*Proc{sym.Proc}
	}
	if len(procs) == 1 && plainArgs(args) && !hasParamArray(procs[0].Sig) {
		return c.userCall(name, procs[0], args)
	}
	cands := make([]candidate, len(procs))
	for i, p := range procs {
		cands[i] = candidate{proc: p, sig: p.Sig}
	}
	res := c.bindCall(name, cands, args)
	if res != nil && res.Proc != nil && res.Proc.Sym != nil {
		c.info.Uses[name] = res.Proc.Sym
	}
	return res
}

// plainArgs reports positional arguments without array literals or lambdas.
func plainArgs(args []ast.Expr) bool {
	for _, x := range args {
		if _, named := x.(*ast.NamedArg); named || targetTyped(x) {
			return false
		}
	}
	return true
}

// hasParamArray reports a signature whose last parameter is a ParamArray.
func hasParamArray(sig *types.Signature) bool {
	return sig != nil && len(sig.Params) > 0 && sig.Params[len(sig.Params)-1].ParamArray
}

// methodCall binds a call of the methods ms (the accessible overloads of one
// name) at name.
func (c *checker) methodCall(name *ast.Ident, ms []*types.Member, args []ast.Expr) *Call {
	res := c.bindCall(name, c.candidates(ms), args)
	if res != nil {
		res.Kind = CallMethod
	}
	return res
}

// propGet binds the Get accessor of property m to the index arguments args. A
// property without Get was WB2216 at its declaration.
func (c *checker) propGet(name *ast.Ident, m *types.Member, args []ast.Expr) *Call {
	info := c.prog.Members[m]
	if !m.HasGet || m.Sig == nil || info == nil {
		c.exprs(args)
		return nil
	}
	res := c.bindCall(name, []candidate{{proc: info.Get, member: m, sig: m.Sig}}, args)
	if res != nil {
		res.Kind = CallMethod
	}
	return res
}

// setterCall derives the Set call of a property write from its Get call: the
// same receiver and index arguments, the Set accessor's Proc and no result.
// Lowering appends the converted value as the last argument.
func (c *checker) setterCall(pr *PropRef) *Call {
	set := *pr.Get
	set.Result = types.TVoid
	set.Proc = nil
	if info := c.prog.Members[pr.Member]; info != nil {
		set.Proc = info.Set
	}
	set.ByRefOut = make([]bool, len(pr.Get.ByRefOut))
	return &set
}
