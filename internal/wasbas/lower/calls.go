package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// userCall calls a user procedure. Arguments are evaluated left to right. A ByRef argument
// that is an lvalue is resolved to its location before the call, read for the copy-in and
// written back from the extra results afterwards (copy-in/copy-out, P0-10).
func (fs *fnState) userCall(c *sema.Call) (*ir.Value, types.Type) {
	f := fs.preludeTarget(c)
	args, outs := fs.callArgs(c, len(c.Proc.Params))
	fs.dropExtra(c)
	return fs.finishCall(c, f, nil, args, outs)
}

// callArgs evaluates the arguments of c for the first n parameters of c.Proc, in parameter
// order, converted to the parameter types. outs holds the location of each ByRef lvalue
// argument; finishCall writes it back.
func (fs *fnState) callArgs(c *sema.Call, n int) ([]*ir.Value, []*lval) {
	p := c.Proc
	args := make([]*ir.Value, n)
	outs := make([]*lval, n)
	for i, ps := range p.Params[:n] {
		var arg ast.Expr
		if i < len(c.Args) {
			arg = c.Args[i]
		}
		switch {
		case arg != nil && i < len(c.ByRefOut) && c.ByRefOut[i]:
			lv := fs.lvalue(arg)
			outs[i] = &lv
			args[i] = fs.convert(lv.load(), lv.t, ps.Type)
		case arg != nil:
			v, t := fs.exprT(arg)
			args[i] = fs.convert(v, t, ps.Type)
		case c.Pack && i == len(p.Params)-1:
			// The ParamArray gets a new array of the packed arguments (P4a-19).
			args[i] = fs.packArray(arrayOf(ps), c.Packed)
		default:
			d := defaultArg(c, ps, i)
			args[i] = fs.convert(fs.constVal(*d), d.Type, ps.Type)
		}
	}
	return args, outs
}

// finishCall calls f with me (nil for none) in front of args, writes the copy-out results
// back to outs and returns the function result with its BASIC type.
func (fs *fnState) finishCall(c *sema.Call, f *ir.Func, me *ir.Value, args []*ir.Value, outs []*lval) (*ir.Value, types.Type) {
	p := c.Proc
	if me != nil {
		args = append([]*ir.Value{me}, args...)
	}
	call := fs.callFunc(f, args...)
	result := func(i int) *ir.Value {
		if len(f.Results) == 1 {
			return call
		}
		e := fs.v(ir.OpExtract, f.Results[i], call)
		e.AuxInt = int64(i)
		return e
	}
	k := 0
	var ret *ir.Value
	if p.Result != nil {
		ret = result(0)
		k = 1
	}
	for i, ps := range p.Params {
		if !copyOut(ps) {
			continue
		}
		if i < len(outs) && outs[i] != nil {
			outs[i].store(fs.convert(result(k), ps.Type, outs[i].t))
		}
		k++
	}
	rt := c.Result
	if rt == nil {
		rt = types.TVoid
	}
	return ret, rt
}

func defaultArg(c *sema.Call, ps *sema.Symbol, i int) *types.ConstValue {
	if i < len(c.Defaults) && c.Defaults[i] != nil {
		return c.Defaults[i]
	}
	if ps.Param != nil && ps.Param.Default != nil {
		return ps.Param.Default
	}
	panic(internalf("argument %d of %s is missing", i+1, c.Proc.Name))
}
