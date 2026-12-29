package builtins

import (
	"strings"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/types"
)

var physicsPublic, physicsPrivate = physicsExtensions()

func physicsExtensions() (list, private []*Builtin) {
	for _, c := range host.PhysicsCommands {
		var ps []Param
		for _, a := range c.Args {
			var p Param
			if a.Boolean {
				p = optArg(a.Name, tB, int64(a.Default))
			} else if a.Type == host.VI32 {
				p = arg(a.Name, tI)
				if a.Optional {
					p = optArg(a.Name, tI, int64(a.Default))
				}
			} else {
				p = arg(a.Name, tD)
				if a.Optional {
					p = optArgF(a.Name, tD, a.Default)
				}
			}
			ps = append(ps, p)
		}
		var result types.Type = tI
		if c.Boolean {
			result = tB
		} else if c.Result == host.VF64 {
			result = tD
		} else if c.Result == 0 {
			result = tV
		}
		makeBuiltin := fn
		if result == tV {
			makeBuiltin = sub
		}
		o := withStmt(ov(BindHost, c.Module+"."+c.Name, result, ps...))
		b := makeBuiltin(c.Basic, "physics", c.English, nil, o)
		b.Phase, b.DocDE = 7, c.German
		if strings.HasPrefix(c.Basic, "__") {
			private = append(private, b)
		} else {
			list = append(list, b)
		}
	}
	return list, private
}
