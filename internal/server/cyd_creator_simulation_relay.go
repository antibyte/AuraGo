package server

import (
	"context"
	"errors"
	"net"
	"net/netip"
	"time"

	"aurago/internal/cydcreator"
)

var errCYDTarget = errors.New("simulator target denied")

// The desktop grants one literal TCP endpoint. Resolving names, redirects,
// UDP and implicit host gateways are intentionally outside this protocol.
func cydTargetAllowed(target string) bool {
	ap, err := netip.ParseAddrPort(target)
	if err != nil || ap.String() != target || !ap.Addr().Is4() || !ap.Addr().IsGlobalUnicast() || ap.Port() == 0 {
		return false
	}
	switch ap.Port() {
	case 22, 135, 139, 445, 2375, 2376, 2377, 3389, 5985, 5986, 6443, 10250:
		return false
	}
	for _, network := range []string{"0.0.0.0/8", "100.64.0.0/10", "169.254.0.0/16", "192.0.0.0/24", "198.18.0.0/15", "224.0.0.0/3"} {
		if netip.MustParsePrefix(network).Contains(ap.Addr()) {
			return false
		}
	}
	addrs, err := net.InterfaceAddrs()
	if err != nil {
		return false
	}
	for _, a := range addrs {
		if addr, ok := a.(*net.IPNet); ok && addr.IP.Equal(net.IP(ap.Addr().AsSlice())) {
			return false
		}
	}
	return true
}

type cydSimRelay struct {
	target       string
	enabled      func() bool
	send         func(any) error
	conn         net.Conn
	done         chan struct{}
	count, bytes int
}

func (r *cydSimRelay) close() {
	if r.conn != nil {
		_ = r.conn.Close()
		<-r.done
		r.conn = nil
	}
}

func (r *cydSimRelay) handle(ctx context.Context, event cydcreator.SimulatorEvent) error {
	if r.target == "" || r.enabled == nil || !r.enabled() {
		return errCYDTarget
	}
	switch event.Type {
	case "connect":
		r.count++
		if r.conn != nil || r.count > 32 || !cydTargetAllowed(r.target) {
			return errCYDTarget
		}
		dialer := net.Dialer{Timeout: 4 * time.Second}
		conn, err := dialer.DialContext(ctx, "tcp4", r.target)
		if err != nil {
			return errCYDTarget
		}
		r.conn = conn
		r.done = make(chan struct{})
		go r.responses(ctx, conn)
	case "data":
		r.bytes += len(event.Pixels)
		if r.conn == nil || r.bytes > 4<<20 || len(event.Pixels) > 16384 {
			return errCYDTarget
		}
		_ = r.conn.SetWriteDeadline(time.Now().Add(4 * time.Second))
		if _, err := r.conn.Write(event.Pixels); err != nil {
			return errCYDTarget
		}
	case "disconnect":
		r.close()
	default:
		return errCYDTarget
	}
	return nil
}

func (r *cydSimRelay) responses(ctx context.Context, conn net.Conn) {
	defer close(r.done)
	defer conn.Close()
	stop := context.AfterFunc(ctx, func() { _ = conn.Close() })
	defer stop()
	buf := make([]byte, 16384)
	for total := 0; total < 4<<20 && ctx.Err() == nil && r.enabled(); {
		_ = conn.SetReadDeadline(time.Now().Add(10 * time.Second))
		n, err := conn.Read(buf)
		if n > 0 {
			total += n
			if r.send(cydcreator.SimulatorEvent{Type: "data", Pixels: buf[:n]}) != nil {
				return
			}
		}
		if err != nil {
			break
		}
	}
	_ = r.send(cydcreator.SimulatorEvent{Type: "disconnect"})
}
