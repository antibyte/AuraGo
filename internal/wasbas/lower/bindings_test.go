package lower

import (
	"fmt"
	"testing"

	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/types"
)

var intrinsics = map[string]bool{"len": true, "abs": true, "sgn": true, "int": true, "fix": true, "cint": true, "clng": true, "csng": true, "cdbl": true, "min": true, "max": true, "copyarray": true, "lbound": true, "ubound": true, "rgb": true}

func hostVal(t types.Type) host.ValType {
	if t == nil {
		return 0
	}
	switch t.Kind() {
	case types.Integer, types.Boolean:
		return host.VI32
	case types.Long:
		return host.VI64
	case types.Single:
		return host.VF32
	case types.Double:
		return host.VF64
	case types.String:
		return host.VStr
	}
	return 0
}

func hasResult(t types.Type) bool { return t != nil && t.Kind() != types.Void }

// TestBuiltinBindings cross-checks every builtin overload against rtlib and the host registry.
func TestBuiltinBindings(t *testing.T) {
	rt := map[string]bool{}
	for _, n := range rtlib.Names() {
		rt[n] = true
	}
	for _, b := range builtins.All {
		for i, ov := range b.Overloads {
			where := fmt.Sprintf("%s overload %d (%s)", b.Name, i, ov.Target)
			switch ov.Bind {
			case builtins.BindIntrinsic:
				if !intrinsics[ov.Target] {
					t.Errorf("%s: unknown intrinsic", where)
				}
			case builtins.BindRtlib:
				if !rt[ov.Target] {
					t.Errorf("%s: not an rtlib function", where)
					continue
				}
				m := ir.NewModule("b")
				f := rtlib.Require(m, ov.Target)
				want := len(ov.Params)
				if ov.Stmt {
					want++
				}
				if len(f.Params) != want {
					t.Errorf("%s: rtlib has %d params, want %d", where, len(f.Params), want)
					continue
				}
				for k, p := range ov.Params {
					if vt := hostVal(p.Type); vt != 0 && !f.Params[k].Equal(host.IRType(m, vt)) {
						t.Errorf("%s: param %d is %s", where, k, f.Params[k])
					}
				}
				if ov.Stmt && !f.Params[want-1].Equal(ir.I32) {
					t.Errorf("%s: stmt param is %s", where, f.Params[want-1])
				}
				if hasResult(ov.Result) != (len(f.Results) == 1) || (hasResult(ov.Result) && !f.Results[0].Equal(host.IRType(m, hostVal(ov.Result)))) {
					t.Errorf("%s: results %v for %v", where, f.Results, ov.Result)
				}
			case builtins.BindHost:
				imp, ok := host.Lookup(ov.Target)
				if !ok {
					t.Errorf("%s: not a host import", where)
					continue
				}
				want := len(ov.Params)
				if imp.Stmt {
					want++
				}
				if len(imp.Params) != want || imp.ErrCode != ov.ErrCode || imp.Stmt != (ov.Stmt && !ov.ErrCode) || imp.Suspends != b.Suspends {
					t.Errorf("%s: import %+v does not match the overload", where, imp)
					continue
				}
				for k, p := range ov.Params {
					if hostVal(p.Type) != imp.Params[k] {
						t.Errorf("%s: param %d type %v, import has %v", where, k, p.Type, imp.Params[k])
					}
				}
				switch {
				case ov.ErrCode:
					if hasResult(ov.Result) || len(imp.Results) != 1 || imp.Results[0] != host.VI32 {
						t.Errorf("%s: ErrCode import must return one VI32 and the builtin nothing", where)
					}
				case hasResult(ov.Result):
					if len(imp.Results) != 1 || imp.Results[0] != hostVal(ov.Result) {
						t.Errorf("%s: import results %v for %v", where, imp.Results, ov.Result)
					}
				default:
					if len(imp.Results) != 0 {
						t.Errorf("%s: import returns %v for a Sub", where, imp.Results)
					}
				}
			}
		}
	}
}
