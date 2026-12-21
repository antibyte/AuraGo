package radar

import (
	"context"
	"fmt"
	"net"
	"net/netip"
	"os"
	"regexp"
	"runtime"
	"slices"
	"strings"
)

const (
	// MaxQuickPrefixBits caps Quick Scan to /20 (4,094 usable IPv4 hosts).
	MaxQuickPrefixBits = 20
	// MaxDeepPrefixBits caps Deep Scan to /22 (1,022 usable IPv4 hosts).
	MaxDeepPrefixBits = 22
)

var (
	privatePrefixes = []netip.Prefix{
		netip.MustParsePrefix("10.0.0.0/8"),
		netip.MustParsePrefix("172.16.0.0/12"),
		netip.MustParsePrefix("192.168.0.0/16"),
		netip.MustParsePrefix("169.254.0.0/16"),
		netip.MustParsePrefix("100.64.0.0/10"), // Tailscale / CGNAT
		netip.MustParsePrefix("fc00::/7"),
		netip.MustParsePrefix("fe80::/10"),
	}
	loopbackPrefixes = []netip.Prefix{
		netip.MustParsePrefix("127.0.0.0/8"),
		netip.MustParsePrefix("::1/128"),
	}
)

// IsAllowedTargetAddr reports whether addr lies within private LAN, link-local,
// or Tailscale ranges (plus loopback when allowLoopback is true).
func IsAllowedTargetAddr(addr netip.Addr, allowLoopback bool) bool {
	if !addr.IsValid() {
		return false
	}
	addr = addr.Unmap()
	for _, p := range privatePrefixes {
		if p.Contains(addr) {
			return true
		}
	}
	if allowLoopback {
		for _, p := range loopbackPrefixes {
			if p.Contains(addr) {
				return true
			}
		}
	}
	return false
}

// ValidateTargetHost validates a single IPv4/IPv6 target address.
func ValidateTargetHost(raw string, allowLoopback bool) (netip.Addr, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return netip.Addr{}, fmt.Errorf("target host is required")
	}
	addr, err := netip.ParseAddr(trimmed)
	if err != nil {
		return netip.Addr{}, fmt.Errorf("invalid IP address %q: %w", trimmed, err)
	}
	addr = addr.Unmap().WithZone("")
	if !IsAllowedTargetAddr(addr, allowLoopback) {
		return netip.Addr{}, fmt.Errorf("target %s is outside allowed private LAN ranges", addr)
	}
	if addr.IsUnspecified() || addr.IsMulticast() {
		return netip.Addr{}, fmt.Errorf("target %s cannot be scanned", addr)
	}
	return addr, nil
}

// ValidateTargetSubnet validates a CIDR subnet and expands all scannable IPv4 host
// addresses (excluding network and broadcast addresses for prefixes <= /30).
func ValidateTargetSubnet(cidr string, mode ScanMode, allowLoopback bool) (netip.Prefix, []netip.Addr, error) {
	trimmed := strings.TrimSpace(cidr)
	if trimmed == "" {
		return netip.Prefix{}, nil, fmt.Errorf("subnet CIDR is required")
	}
	prefix, err := netip.ParsePrefix(trimmed)
	if err != nil {
		return netip.Prefix{}, nil, fmt.Errorf("invalid subnet CIDR %q: %w", trimmed, err)
	}
	prefix = prefix.Masked()
	if !prefix.Addr().Is4() {
		return netip.Prefix{}, nil, fmt.Errorf("only IPv4 subnets are supported for sweep scans (got %s)", prefix)
	}
	if !IsAllowedTargetAddr(prefix.Addr(), allowLoopback) {
		return netip.Prefix{}, nil, fmt.Errorf("subnet %s is outside allowed private LAN ranges", prefix)
	}
	last := lastAddr(prefix)
	if !IsAllowedTargetAddr(last, allowLoopback) {
		return netip.Prefix{}, nil, fmt.Errorf("subnet %s extends outside allowed private LAN ranges", prefix)
	}
	minBits := MaxQuickPrefixBits
	if mode == ScanModeDeep {
		minBits = MaxDeepPrefixBits
	}
	if prefix.Bits() < minBits {
		return netip.Prefix{}, nil, fmt.Errorf("subnet %s is too large for %s scan (maximum /%d)", prefix, mode, minBits)
	}
	addrs := expandIPv4Prefix(prefix)
	return prefix, addrs, nil
}

func lastAddr(prefix netip.Prefix) netip.Addr {
	b := prefix.Addr().As4()
	hostBits := 32 - prefix.Bits()
	val := uint32(b[0])<<24 | uint32(b[1])<<16 | uint32(b[2])<<8 | uint32(b[3])
	if hostBits >= 32 {
		val = 0xffffffff
	} else {
		val |= (uint32(1) << hostBits) - 1
	}
	return netip.AddrFrom4([4]byte{byte(val >> 24), byte(val >> 16), byte(val >> 8), byte(val)})
}

func expandIPv4Prefix(prefix netip.Prefix) []netip.Addr {
	startB := prefix.Addr().As4()
	endB := lastAddr(prefix).As4()
	start := uint32(startB[0])<<24 | uint32(startB[1])<<16 | uint32(startB[2])<<8 | uint32(startB[3])
	end := uint32(endB[0])<<24 | uint32(endB[1])<<16 | uint32(endB[2])<<8 | uint32(endB[3])
	if prefix.Bits() <= 30 && end-start >= 2 {
		start++
		end--
	}
	count := int(end-start) + 1
	out := make([]netip.Addr, 0, count)
	for cur := start; ; cur++ {
		out = append(out, netip.AddrFrom4([4]byte{byte(cur >> 24), byte(cur >> 16), byte(cur >> 8), byte(cur)}))
		if cur == end {
			break
		}
	}
	return out
}

func prefixHostCount(prefix netip.Prefix) int {
	if !prefix.Addr().Is4() {
		return 0
	}
	bits := 32 - prefix.Bits()
	if bits <= 0 {
		return 1
	}
	if bits == 1 {
		return 2
	}
	if bits > 16 {
		return 65534
	}
	return (1 << bits) - 2
}

// ListInterfaces returns scannable local IPv4 interfaces with metadata and
// best-effort default route / gateway detection.
func ListInterfaces(ctx context.Context) ([]InterfaceInfo, error) {
	ifaces, err := net.Interfaces()
	if err != nil {
		return nil, fmt.Errorf("list interfaces: %w", err)
	}
	defaultIP := detectDefaultLocalIPv4()
	defaultGW := detectDefaultGateway(ctx)

	var out []InterfaceInfo
	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		var ipv4 netip.Prefix
		var ipv6s []string
		for _, a := range addrs {
			ipn, ok := a.(*net.IPNet)
			if !ok {
				continue
			}
			addr, ok := netip.AddrFromSlice(ipn.IP)
			if !ok {
				continue
			}
			addr = addr.Unmap()
			ones, _ := ipn.Mask.Size()
			if addr.Is4() {
				if IsAllowedTargetAddr(addr, false) && !ipv4.IsValid() {
					// Clamp display CIDR suggestion for huge corporate/VPN masks (e.g. /8 -> /24)
					if ones < MaxQuickPrefixBits {
						ones = 24
					}
					ipv4 = netip.PrefixFrom(addr, ones)
				}
			} else if addr.Is6() && (addr.IsLinkLocalUnicast() || IsAllowedTargetAddr(addr, false)) {
				ipv6s = appendUniqueString(ipv6s, addr.String())
			}
		}
		if !ipv4.IsValid() {
			continue
		}
		nameLower := strings.ToLower(iface.Name)
		isDocker := strings.HasPrefix(nameLower, "docker") || strings.HasPrefix(nameLower, "veth") || strings.HasPrefix(nameLower, "br-")
		isTailscale := strings.HasPrefix(nameLower, "tailscale") || strings.HasPrefix(nameLower, "ts") || netip.MustParsePrefix("100.64.0.0/10").Contains(ipv4.Addr())
		isVirtual := isDocker || isTailscale || isVirtualInterfaceName(nameLower)
		isDefault := defaultIP.IsValid() && ipv4.Addr() == defaultIP

		gw := ""
		masked := ipv4.Masked()
		if defaultGW.IsValid() && masked.Contains(defaultGW) {
			gw = defaultGW.String()
		}

		out = append(out, InterfaceInfo{
			Name:        iface.Name,
			IPv4:        ipv4.Addr().String(),
			CIDR:        masked.String(),
			IPv6s:       ipv6s,
			MAC:         normalizeMAC(iface.HardwareAddr.String()),
			Gateway:     gw,
			MTU:         iface.MTU,
			IsDefault:   isDefault,
			IsVirtual:   isVirtual,
			IsDocker:    isDocker,
			IsTailscale: isTailscale,
			HostCount:   prefixHostCount(masked),
		})
	}

	// Sort: default interface first, then physical LAN interfaces, then virtual.
	slices.SortFunc(out, func(a, b InterfaceInfo) int {
		if a.IsDefault != b.IsDefault {
			if a.IsDefault {
				return -1
			}
			return 1
		}
		if a.IsVirtual != b.IsVirtual {
			if !a.IsVirtual {
				return -1
			}
			return 1
		}
		return strings.Compare(a.Name, b.Name)
	})
	return out, nil
}

func isVirtualInterfaceName(name string) bool {
	for _, p := range []string{"virbr", "vmnet", "vboxnet", "hyper-v", "wsl", "vethernet", "tun", "tap", "wg", "cni", "flannel", "calico", "podman", "lxc"} {
		if strings.HasPrefix(name, p) || strings.Contains(name, p) {
			return true
		}
	}
	return false
}

func detectDefaultLocalIPv4() netip.Addr {
	conn, err := net.Dial("udp4", "1.1.1.1:53")
	if err != nil {
		return netip.Addr{}
	}
	defer conn.Close()
	udpAddr, ok := conn.LocalAddr().(*net.UDPAddr)
	if !ok {
		return netip.Addr{}
	}
	addr, ok := netip.AddrFromSlice(udpAddr.IP)
	if !ok {
		return netip.Addr{}
	}
	return addr.Unmap()
}

// DetectDockerNetworkMode classifies whether Radar runs natively, in host-networked
// Docker, or inside an isolated bridge-networked container where L2 ARP/mDNS is limited.
func DetectDockerNetworkMode(inDocker bool, ifaces []InterfaceInfo) DockerNetworkNotice {
	if !inDocker {
		return DockerNetworkNotice{InDocker: false, NetworkMode: "native", LimitedL2: false}
	}
	dockerBridge := netip.MustParsePrefix("172.16.0.0/12")
	hasPhysicalLAN := false
	defaultLooksBridge := false
	for _, iface := range ifaces {
		addr, err := netip.ParseAddr(iface.IPv4)
		if err != nil {
			continue
		}
		if iface.IsDefault && dockerBridge.Contains(addr) && !iface.IsTailscale {
			defaultLooksBridge = true
		}
		if !iface.IsVirtual && !dockerBridge.Contains(addr) {
			hasPhysicalLAN = true
		}
	}
	// If inside Docker and the default interface is in 172.16/12 with no physical LAN interface,
	// we are almost certainly in Docker bridge mode (unless explicitly mounted with LAN).
	if defaultLooksBridge && !hasPhysicalLAN {
		return DockerNetworkNotice{InDocker: true, NetworkMode: "bridge", LimitedL2: true}
	}
	if _, err := os.Stat("/.dockerenv"); err == nil && !hasPhysicalLAN && len(ifaces) == 1 {
		return DockerNetworkNotice{InDocker: true, NetworkMode: "bridge", LimitedL2: true}
	}
	return DockerNetworkNotice{InDocker: true, NetworkMode: "host", LimitedL2: false}
}

var gatewayRouteRe = regexp.MustCompile(`(?m)^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d{1,3}(?:\.\d{1,3}){3})\s`)

func parseWindowsRouteGateway(content string) netip.Addr {
	if m := gatewayRouteRe.FindStringSubmatch(content); len(m) == 2 {
		if addr, err := netip.ParseAddr(m[1]); err == nil && addr.IsValid() && !addr.IsUnspecified() {
			return addr
		}
	}
	return netip.Addr{}
}

func detectDefaultGateway(ctx context.Context) netip.Addr {
	switch runtime.GOOS {
	case "linux":
		if data, err := os.ReadFile("/proc/net/route"); err == nil {
			if gw := parseProcNetRouteGateway(string(data)); gw.IsValid() {
				return gw
			}
		}
	case "windows":
		if out, err := runBoundedCommand(ctx, "route", "print", "0.0.0.0"); err == nil {
			if gw := parseWindowsRouteGateway(string(out)); gw.IsValid() {
				return gw
			}
		}
	case "darwin", "freebsd", "openbsd", "netbsd":
		if out, err := runBoundedCommand(ctx, "route", "-n", "get", "default"); err == nil {
			for _, line := range strings.Split(string(out), "\n") {
				trimmed := strings.TrimSpace(line)
				if strings.HasPrefix(trimmed, "gateway:") {
					ipStr := strings.TrimSpace(strings.TrimPrefix(trimmed, "gateway:"))
					if addr, err := netip.ParseAddr(ipStr); err == nil {
						return addr
					}
				}
			}
		}
	}
	return netip.Addr{}
}

// parseProcNetRouteGateway parses Linux /proc/net/route hex gateway for 00000000.
func parseProcNetRouteGateway(content string) netip.Addr {
	lines := strings.Split(content, "\n")
	for _, line := range lines[1:] {
		fields := strings.Fields(line)
		if len(fields) < 3 || fields[1] != "00000000" {
			continue
		}
		hexGW := fields[2]
		if len(hexGW) != 8 || hexGW == "00000000" {
			continue
		}
		var b [4]byte
		ok := true
		for i := 0; i < 4; i++ {
			hi, ok1 := hexVal(hexGW[i*2])
			lo, ok2 := hexVal(hexGW[i*2+1])
			if !ok1 || !ok2 {
				ok = false
				break
			}
			// /proc/net/route stores IPv4 in little-endian order on x86/arm64 LE.
			b[3-i] = (hi << 4) | lo
		}
		if ok {
			addr := netip.AddrFrom4(b)
			if addr.IsValid() && !addr.IsUnspecified() {
				return addr
			}
		}
	}
	return netip.Addr{}
}
