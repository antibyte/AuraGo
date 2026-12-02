package unkernel

import (
	"context"
	"errors"
	"net/netip"
	"testing"
)

// testPolicy resolves a few fixed names and treats 8.8.4.4 and 2001:4860:4860::8888 as the AuraGo host's own addresses.
func testPolicy(allowLAN bool, hosts ...string) *DialPolicy {
	names := map[string][]netip.Addr{
		"public.test": {netip.MustParseAddr("93.184.216.34")},
		"nas.lan":     {netip.MustParseAddr("192.168.1.10")},
		"mixed.test":  {netip.MustParseAddr("93.184.216.34"), netip.MustParseAddr("10.0.0.7")},
		"rebind.test": {netip.MustParseAddr("127.0.0.1")},
		"mapped.test": {netip.MustParseAddr("::ffff:169.254.169.254")},
	}
	return &DialPolicy{
		AllowLAN:     allowLAN,
		AllowedHosts: hosts,
		Resolve: func(_ context.Context, host string) ([]netip.Addr, error) {
			if a, ok := names[host]; ok {
				return a, nil
			}
			return nil, errors.New("no such host")
		},
		OwnAddrs: func() []netip.Addr {
			return []netip.Addr{netip.MustParseAddr("8.8.4.4"), netip.MustParseAddr("2001:4860:4860::8888")}
		},
	}
}

func TestDialPolicyAllowsPublicAndGuardsTheRest(t *testing.T) {
	t.Setenv("AURAGO_SSRF_ALLOW_LOOPBACK", "")
	for _, tc := range []struct {
		name   string
		policy *DialPolicy
		host   string
		port   uint16
		want   byte // 0: allowed
	}{
		{"public literal", testPolicy(false), "93.184.216.34", 443, 0},
		{"public name", testPolicy(false), "Public.Test.", 80, 0},
		{"public IPv6 in brackets", testPolicy(false), "[2606:4700:4700::1111]", 443, 0},
		{"port 25", testPolicy(false), "93.184.216.34", 25, wispCloseBlocked},
		{"port 0", testPolicy(false), "93.184.216.34", 0, wispCloseInvalid},
		{"bad name", testPolicy(false), "exa mple.test", 80, wispCloseInvalid},
		{"empty name", testPolicy(false), "", 80, wispCloseInvalid},
		{"unknown name", testPolicy(false), "nowhere.test", 80, wispCloseUnreachable},
		{"loopback", testPolicy(false), "127.0.0.1", 80, wispCloseBlocked},
		{"loopback by name", testPolicy(false), "rebind.test", 80, wispCloseBlocked},
		{"metadata", testPolicy(true, "169.254.0.0/16"), "169.254.169.254", 80, wispCloseBlocked},
		{"mapped metadata", testPolicy(true, "169.254.0.0/16"), "mapped.test", 80, wispCloseBlocked},
		{"aws metadata v6", testPolicy(true, "fd00::/8"), "fd00:ec2::254", 80, wispCloseBlocked},
		{"cgnat", testPolicy(true, "100.64.0.0/10"), "100.64.0.1", 80, wispCloseBlocked},
		{"multicast", testPolicy(false), "224.0.0.251", 5353, wispCloseBlocked},
		{"benchmark range", testPolicy(false), "198.18.0.5", 80, wispCloseBlocked},
		{"own v4", testPolicy(false), "8.8.4.4", 443, wispCloseBlocked},
		{"own v6", testPolicy(false), "2001:4860:4860::8888", 443, wispCloseBlocked},
		{"lan without the switch", testPolicy(false, "10.0.0.0/8"), "10.0.0.7", 80, wispCloseBlocked},
		{"lan not listed", testPolicy(true), "10.0.0.7", 80, wispCloseBlocked},
		{"lan by cidr", testPolicy(true, "10.0.0.0/24"), "10.0.0.7", 80, 0},
		{"lan by host:port", testPolicy(true, "nas.lan:445"), "nas.lan", 445, 0},
		{"lan by host:port, other port", testPolicy(true, "nas.lan:445"), "nas.lan", 80, wispCloseBlocked},
		{"lan by ip:port", testPolicy(true, "192.168.1.10:8080"), "192.168.1.10", 8080, 0},
		{"mixed answers", testPolicy(false), "mixed.test", 443, wispCloseBlocked},
		{"bad entry ignored", testPolicy(true, "not an entry", "10.0.0.0/24"), "10.0.0.7", 80, 0},
	} {
		addrs, got := tc.policy.destinations(context.Background(), tc.host, tc.port)
		if got != tc.want || (got == 0) != (len(addrs) > 0) {
			t.Errorf("%s: reason %#x, addresses %v, want %#x", tc.name, got, addrs, tc.want)
		}
	}
}

func TestDialPolicyLoopbackNeedsTheEscapeHatch(t *testing.T) {
	t.Setenv("AURAGO_SSRF_ALLOW_LOOPBACK", "1")
	if _, got := testPolicy(false).destinations(context.Background(), "127.0.0.1", 8080); got != 0 {
		t.Fatalf("loopback with AURAGO_SSRF_ALLOW_LOOPBACK=1 = %#x, want allowed", got)
	}
	if _, got := testPolicy(false).destinations(context.Background(), "10.0.0.7", 80); got != wispCloseBlocked {
		t.Fatalf("the escape hatch opened the LAN: %#x", got)
	}
}
