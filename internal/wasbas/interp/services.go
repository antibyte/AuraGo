package interp

import (
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// Platform is installed only by the server worker. Without it the reference
// machine is deterministic and offline, exactly like the Node test host.
type Platform struct {
	Mode, User, Role, Input string
	Can                     func(string) bool
	Call                    func(string, []string) (string, string)
	jobs                    map[int32][2]string
	next                    int32
}

func (it *interp) serviceCall(h *ir.HostImport, args []any) []any {
	if it.opts.Platform == nil {
		it.opts.Platform = &Platform{Mode: "offline"}
	}
	p := it.opts.Platform
	str := func(s string) []any { return []any{it.newStr(host.UTF16(s))} }
	number := func(i int32) []any { return []any{int64(i)} }
	switch h.Name {
	case "host_mode":
		return str(p.Mode)
	case "host_version":
		return str("1")
	case "server_user":
		return str(p.User)
	case "server_role":
		return str(p.Role)
	case "host_can":
		if p.Can != nil && p.Can(argStr(args, 0)) {
			return number(-1)
		}
		return number(0)
	case "host_state", "host_error", "host_result", "host_close":
		id := argI32(args, 0)
		if id == -1 && h.Name == "host_result" {
			return str(p.Input)
		}
		r, ok := p.jobs[id]
		switch h.Name {
		case "host_close":
			delete(p.jobs, id)
			return nil
		case "host_result":
			return str(r[0])
		case "host_error":
			if id == 0 {
				return str("limit")
			}
			return str(r[1])
		}
		if !ok {
			return str("closed")
		}
		if r[1] != "" {
			return str("error")
		}
		return str("done")
	}
	if len(p.jobs) >= 32 {
		return number(0)
	}
	if p.jobs == nil {
		p.jobs = make(map[int32][2]string)
	}
	p.next++
	v, e := "", "unavailable"
	if p.Call != nil {
		a := make([]string, len(args))
		for i := range a {
			a[i] = argStr(args, i)
		}
		v, e = p.Call(h.Name, a)
	}
	p.jobs[p.next] = [2]string{v, e}
	return number(p.next)
}
