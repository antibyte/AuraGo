package unkernel

import (
	"context"
	"errors"
	"net"
	"net/netip"
	"strconv"
	"strings"
	"sync"
	"time"

	"aurago/internal/security"
)

// DialPolicy decides where guest connections may go (design §5).
//   - Public addresses: always allowed.
//   - LAN addresses (RFC 1918, ULA): only with AllowLAN and a matching AllowedHosts entry.
//   - Never: loopback, link-local, cloud metadata, CGNAT, multicast, the AuraGo host's own addresses, port 25.
//
// It resolves host names itself and checks every answer, so a stream dials only checked addresses (no DNS
// rebinding). One blocked answer blocks the host.
type DialPolicy struct {
	AllowLAN bool
	// AllowedHosts: "host:port" or CIDR entries (unkernel.network.allowed_hosts), used only with AllowLAN. Entries
	// that are neither are ignored.
	AllowedHosts []string
	// Resolve looks up a host name; nil uses net.DefaultResolver. Tests and the browser smoke test set it.
	Resolve func(ctx context.Context, host string) ([]netip.Addr, error)
	// OwnAddrs lists the AuraGo host's addresses; nil reads its network interfaces (cached for 30 s).
	OwnAddrs func() []netip.Addr
}

var (
	lanPrefixes = []netip.Prefix{
		netip.MustParsePrefix("10.0.0.0/8"),
		netip.MustParsePrefix("172.16.0.0/12"),
		netip.MustParsePrefix("192.168.0.0/16"),
		netip.MustParsePrefix("fc00::/7"),
	}
	// awsMetadataV6 lies in the ULA range; an allowed_hosts entry must never open it.
	awsMetadataV6 = netip.MustParseAddr("fd00:ec2::254")
)

// destinations resolves a CONNECT's host and returns the addresses it may dial, or the Wisp CLOSE reason that
// refuses it: invalid (0x41), unreachable (0x42), timeout (0x43) or blocked (0x48).
func (p *DialPolicy) destinations(ctx context.Context, rawHost string, port uint16) ([]netip.Addr, byte) {
	host, literal, ok := wispHost(rawHost)
	if !ok || port == 0 {
		return nil, wispCloseInvalid
	}
	if port == 25 {
		return nil, wispCloseBlocked
	}
	addrs := []netip.Addr{literal}
	if !literal.IsValid() {
		found, err := p.resolve(ctx, host)
		if err != nil || len(found) == 0 {
			if errors.Is(err, context.DeadlineExceeded) || ctx.Err() != nil {
				return nil, wispCloseTimeout
			}
			return nil, wispCloseUnreachable
		}
		addrs = addrs[:0]
		for _, a := range found {
			addrs = append(addrs, a.Unmap())
		}
	}
	for _, a := range addrs {
		if !p.allowed(a, host, port) {
			return nil, wispCloseBlocked
		}
	}
	return addrs, 0
}

func (p *DialPolicy) allowed(a netip.Addr, host string, port uint16) bool {
	if !a.IsValid() {
		return false
	}
	if a.IsLoopback() {
		return security.LoopbackEscapeHatch()
	}
	if p.own(a) || a == awsMetadataV6 {
		return false
	}
	if !security.IsRestrictedNetworkIP(net.IP(a.AsSlice())) {
		return true
	}
	return p.AllowLAN && isLANAddr(a) && p.listed(a, host, port)
}

func isLANAddr(a netip.Addr) bool {
	for _, prefix := range lanPrefixes {
		if prefix.Contains(a) {
			return true
		}
	}
	return false
}

// listed reports whether an AllowedHosts entry names this destination. An entry matches when it is either:
//   - a CIDR that contains the address, or
//   - a host:port with the CONNECT's host name or the address itself, and the same port.
func (p *DialPolicy) listed(a netip.Addr, host string, port uint16) bool {
	for _, raw := range p.AllowedHosts {
		entry := strings.TrimSpace(raw)
		if prefix, err := netip.ParsePrefix(entry); err == nil {
			if prefix.Contains(a) {
				return true
			}
			continue
		}
		h, portText, err := net.SplitHostPort(entry)
		if err != nil {
			continue
		}
		n, err := strconv.ParseUint(portText, 10, 16)
		if err != nil || uint16(n) != port {
			continue
		}
		h = strings.TrimSuffix(strings.ToLower(h), ".")
		if ip, err := netip.ParseAddr(h); err == nil {
			if ip.Unmap() == a {
				return true
			}
		} else if h == host {
			return true
		}
	}
	return false
}

var ownAddrs struct {
	sync.Mutex
	at   time.Time
	list []netip.Addr
}

// interfaceAddrs lists the addresses of this host's network interfaces, cached for 30 s.
func interfaceAddrs() []netip.Addr {
	ownAddrs.Lock()
	defer ownAddrs.Unlock()
	if !ownAddrs.at.IsZero() && time.Since(ownAddrs.at) < 30*time.Second {
		return ownAddrs.list
	}
	var list []netip.Addr
	if addrs, err := net.InterfaceAddrs(); err == nil {
		for _, a := range addrs {
			if n, ok := a.(*net.IPNet); ok {
				if ip, ok := netip.AddrFromSlice(n.IP); ok {
					list = append(list, ip.Unmap())
				}
			}
		}
	}
	ownAddrs.list, ownAddrs.at = list, time.Now()
	return list
}

func (p *DialPolicy) own(a netip.Addr) bool {
	list := p.OwnAddrs
	if list == nil {
		list = interfaceAddrs
	}
	for _, o := range list() {
		if o == a {
			return true
		}
	}
	return false
}

func (p *DialPolicy) resolve(ctx context.Context, host string) ([]netip.Addr, error) {
	if p.Resolve != nil {
		return p.Resolve(ctx, host)
	}
	return net.DefaultResolver.LookupNetIP(ctx, "ip", host)
}

// wispHost normalizes a CONNECT host and returns the lower-case name and, for a literal, its address. A host is
// either:
//   - an IP literal (IPv6 with or without brackets, no zone), or
//   - a DNS name of letters, digits, hyphens and underscores in dot-separated labels, at most 253 characters.
func wispHost(raw string) (string, netip.Addr, bool) {
	host := strings.TrimSuffix(strings.ToLower(raw), ".")
	if host == "" || len(host) > 253 {
		return "", netip.Addr{}, false
	}
	if a, err := netip.ParseAddr(strings.TrimSuffix(strings.TrimPrefix(host, "["), "]")); err == nil {
		if a.Zone() != "" {
			return "", netip.Addr{}, false
		}
		return host, a.Unmap(), true
	}
	for _, label := range strings.Split(host, ".") {
		if label == "" || len(label) > 63 {
			return "", netip.Addr{}, false
		}
		for _, c := range label {
			if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-' || c == '_') {
				return "", netip.Addr{}, false
			}
		}
	}
	return host, netip.Addr{}, true
}
