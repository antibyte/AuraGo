//go:build windows || darwin

package systemguard

import (
	"context"
	"os"
	"syscall"

	gonet "github.com/shirou/gopsutil/v4/net"
	"github.com/shirou/gopsutil/v4/process"
)

func localSockets(ctx context.Context) ([]Socket, bool, error) {
	connections, err := gonet.ConnectionsWithContext(ctx, "inet")
	if err != nil {
		return nil, false, err
	}
	// Windows' collector can suppress errors from the OS tables. An empty
	// snapshot does not establish that the inspection succeeded.
	if len(connections) == 0 {
		return nil, false, errUnavailable
	}
	var rows []Socket
	names := make(map[int32]string)
	for _, connection := range connections {
		if ctx.Err() != nil || len(rows) > MaxSockets {
			return rows, true, nil
		}
		var protocol string
		switch {
		case connection.Type == syscall.SOCK_STREAM && connection.Status == "LISTEN":
			protocol = "tcp"
		case connection.Type == syscall.SOCK_DGRAM && connection.Raddr.Port == 0:
			protocol = "udp"
		default:
			continue
		}
		address := connection.Laddr.IP
		if address == "*" || address == "" {
			address = "0.0.0.0"
			if connection.Family == syscall.AF_INET6 {
				address = "::"
			}
		}
		pid := connection.Pid
		name, found := names[pid]
		if !found && pid > 0 && len(names) < 128 {
			if pid == int32(os.Getpid()) {
				name = "AuraGo"
			} else if proc, err := process.NewProcessWithContext(ctx, pid); err == nil {
				name, _ = proc.NameWithContext(ctx)
			}
			names[pid] = name
		}
		if socket, ok := NewSocket(protocol, address, int(connection.Laddr.Port), int(pid), name); ok {
			rows = append(rows, socket)
		}
	}
	return rows, socketCoveragePartial(), nil
}
