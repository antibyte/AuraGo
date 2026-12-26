package radar

import (
	"context"
	"time"
)

// MonitorCandidates never follows a hostname, a random MAC or a public
// address. A stale neighbor for the previous address may coexist with a new one.
func MonitorCandidates(m Monitor, neighbors []NeighborEntry, scanned string) []string {
	ips := []string{m.IP}
	if m.MAC == "" {
		return ips
	}
	for _, n := range neighbors {
		if n.IsIPv6 || normalizeMAC(n.MAC) != m.MAC {
			continue
		}
		if ip, err := ValidateTargetHost(n.IP, false); err == nil && ip.Is4() {
			ips = appendUniqueString(ips, ip.String())
		}
	}
	if ip, err := ValidateTargetHost(scanned, false); err == nil && ip.Is4() {
		ips = appendUniqueString(ips, ip.String())
	}
	return ips
}

// A neighbor table is only a hint. Require an actual response and never
// identify an unrelated host that moved into the monitored address as recovery.
func CheckMonitor(ctx context.Context, m Monitor, neighbors []NeighborEntry, scanned string) (string, MonitorSignal) {
	return checkCandidates(ctx, m, MonitorCandidates(m, neighbors, scanned), monitorPing, ReadNeighbors)
}

func checkCandidates(ctx context.Context, m Monitor, ips []string, probe func(context.Context, string) MonitorSignal, read func(context.Context) []NeighborEntry) (string, MonitorSignal) {
	if len(ips) > 4 {
		return m.IP, ProbeUnknown
	}
	result := ProbeOffline
	confirmed := ""
	for _, ip := range ips {
		addr, err := ValidateTargetHost(ip, false)
		if err != nil || ctx.Err() != nil {
			return m.IP, ProbeUnknown
		}
		switch probe(ctx, addr.String()) {
		case ProbeUnknown:
			result = ProbeUnknown
		case ProbeOnline:
			if m.MAC == "" {
				return ip, ProbeOnline
			}
			match, other := false, false
			for _, n := range read(ctx) {
				if n.IP != ip || n.IsIPv6 {
					continue
				}
				mac := normalizeMAC(n.MAC)
				if mac == m.MAC {
					match = true
				} else if mac != "" {
					other = true
				}
			}
			if match && other {
				return m.IP, ProbeUnknown
			}
			if other {
				continue
			}
			if !match {
				// In particular, a routed response alone cannot establish
				// identity for a MAC-bound monitor.
				result = ProbeUnknown
				continue
			}
			if confirmed != "" && confirmed != ip {
				return m.IP, ProbeUnknown
			}
			confirmed = ip
		}
	}
	if ctx.Err() != nil {
		return m.IP, ProbeUnknown
	}
	if confirmed != "" {
		return confirmed, ProbeOnline
	}
	return m.IP, result
}

func monitorPing(ctx context.Context, ip string) MonitorSignal {
	for _, privileged := range []bool{true, false} {
		_, _, ok, socketErr := singleICMPPing(ctx, ip, 700*time.Millisecond, privileged)
		if ok {
			return ProbeOnline
		}
		if !socketErr || ctx.Err() != nil {
			break
		}
	}
	_, ok, observed := tcpLiveness(ctx, ip, 500*time.Millisecond, true)
	if ctx.Err() != nil || !observed {
		return ProbeUnknown
	}
	if ok {
		return ProbeOnline
	}
	return ProbeOffline
}
