package lower

import (
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// preludeTarget is the callee of a user call. A QB console builtin bound to
// the prelude (BindPrelude Cls, Color, Locate) calls the procedure that the
// redirect table names; every other call calls fs.target(c).
func (fs *fnState) preludeTarget(c *sema.Call) *ir.Func {
	if c.Builtin != nil && c.Overload != nil && c.Overload.Bind == builtins.BindPrelude {
		if p, ok := qbPieces[c.Builtin.Name]; ok {
			t := fs.l.qbRedirect(p)
			if t.module == "" {
				panic(internalf("%s is redirected to a host import", c.Builtin.Name))
			}
			return fs.l.preludeFunc(t.module, t.proc)
		}
	}
	return fs.target(c)
}

// dropExtra evaluates the QB arguments beyond the procedure's parameters
// (LOCATE's cursor, start and stop) for their errors and drops the values.
func (fs *fnState) dropExtra(c *sema.Call) {
	for _, e := range c.Extra {
		fs.exprT(e)
	}
}

// fitArgs converts each argument to its parameter's float width: a QB
// overload takes a Single where its target takes an f64 (B.2). Other
// arguments stay as they are.
func (fs *fnState) fitArgs(params []ir.Type, args []*ir.Value) []*ir.Value {
	for i, a := range args {
		if i < len(params) {
			args[i] = fs.fitIR(a, params[i])
		}
	}
	return args
}

// fitIR converts v between f32 and f64 when want is the other float type;
// any other pair is returned unchanged.
func (fs *fnState) fitIR(v *ir.Value, want ir.Type) *ir.Value {
	if v == nil || !v.Type.IsFloat() || !want.IsFloat() || v.Type.Kind == want.Kind {
		return v
	}
	return fs.v(ir.OpF2F, want, v)
}

// fitResult converts the float result v of a target to the overload's
// result type res (Single or Double); anything else is returned unchanged.
func (fs *fnState) fitResult(v *ir.Value, res types.Type) *ir.Value {
	if v == nil || res == nil || !v.Type.IsFloat() {
		return v
	}
	switch res.Kind() {
	case types.Single:
		return fs.fitIR(v, ir.F32)
	case types.Double:
		return fs.fitIR(v, ir.F64)
	}
	return v
}

// fitRt fits args to the parameters of the rtlib function name.
func (fs *fnState) fitRt(name string, args []*ir.Value) []*ir.Value {
	return fs.fitArgs(rtlib.Require(fs.l.m, name).Params, args)
}

// fitHost fits args to the parameters of the host import name.
func (fs *fnState) fitHost(name string, args []*ir.Value) []*ir.Value {
	return fs.fitArgs(host.Use(fs.l.m, name).Params, args)
}
