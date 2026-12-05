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
	p := c.Proc
	f := fs.l.funcs[p]
	if f == nil {
		panic(internalf("procedure %s has no IR function", p.Name))
	}
	args := make([]*ir.Value, len(p.Params))
	outs := make([]*lval, len(p.Params))
	for i, ps := range p.Params {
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
		default:
			d := defaultArg(c, ps, i)
			args[i] = fs.convert(fs.constVal(*d), d.Type, ps.Type)
		}
	}
	t := ir.Void
	switch len(f.Results) {
	case 0:
	case 1:
		t = f.Results[0]
	default:
		t = ir.Tuple(f.Results...)
	}
	call := fs.v(ir.OpCall, t, args...)
	call.Func = f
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
		if outs[i] != nil {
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
