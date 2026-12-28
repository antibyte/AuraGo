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
	for _, connection := range connections {
		if len(rows) > MaxSockets {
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
		if socket, ok := NewSocket(protocol, address, int(connection.Laddr.Port), int(connection.Pid), ""); ok {
			rows = append(rows, socket)
		}
	}
	// A slow process lookup must not discard ports already returned by the OS.
	names := map[int32]string{int32(os.Getpid()): "AuraGo"}
	for i := range rows {
		if ctx.Err() != nil {
			return rows, true, nil
		}
		pid := int32(rows[i].PID)
		name, found := names[pid]
		if !found && pid > 0 && len(names) < 128 {
			if proc, err := process.NewProcessWithContext(ctx, pid); err == nil {
				name, _ = proc.NameWithContext(ctx)
			}
			names[pid] = name
		}
		rows[i].Service = name
	}
	return rows, socketCoveragePartial(), nil
}
