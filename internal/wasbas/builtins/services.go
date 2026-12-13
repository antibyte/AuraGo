package builtins

import "aurago/internal/wasbas/host"

func serviceBuiltins() []*Builtin {
	var list []*Builtin
	for _, s := range host.Services {
		var params []Param
		for _, a := range s.Args {
			switch a[0] {
			case '#':
				params = append(params, arg(a[1:], tI))
			case '?':
				d := "{}"
				if a == "?path" || a == "?body" {
					d = ""
				}
				params = append(params, optArgS(a[1:], d))
			default:
				params = append(params, arg(a, tStr))
			}
		}
		result := tI
		if s.Result == host.VStr {
			result = tStr
		} else if s.Result == 0 {
			result = tV
		} else if s.Basic == "HostCan" {
			result = tB
		}
		f := fn
		if s.Result == 0 {
			f = sub
		}
		b := f(s.Basic, "host", s.English, nil, ov(BindHost, "wb_host."+s.Name, result, params...))
		b.Phase, b.DocDE = 7, s.German
		list = append(list, b)
	}
	return list
}
