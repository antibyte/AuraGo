//go:build windows || linux || darwin

package systemguard

import (
	"context"
	"errors"
	"net"
	"os"
	"testing"
	"time"
)

func TestSystemGuardNativeListeners(t *testing.T) {
	tcp, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer tcp.Close()
	udp, err := net.ListenPacket("udp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer udp.Close()
	expected := map[string]int{"tcp": tcp.Addr().(*net.TCPAddr).Port, "udp": udp.LocalAddr().(*net.UDPAddr).Port}
	if tcp6, err := net.Listen("tcp6", "[::1]:0"); err == nil {
		defer tcp6.Close()
		expected["tcp6"] = tcp6.Addr().(*net.TCPAddr).Port
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	rows, _, err := localSockets(ctx)
	if errors.Is(err, errUnavailable) {
		t.Skip("local socket tables are unavailable to the test process")
	}
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range rows {
		key := row.Protocol
		if row.Address == "::1" {
			key += "6"
		}
		if expected[key] == row.Port && row.Binding == "loopback" && row.PID == os.Getpid() {
			delete(expected, key)
		}
	}
	if len(expected) != 0 {
		t.Fatalf("local listener inventory missed fixture ports: %v", expected)
	}
}

func TestSystemGuardBindingEvidence(t *testing.T) {
	for _, tc := range []struct{ address, want string }{
		{"127.0.0.1", "loopback"}, {"::ffff:127.0.0.1", "loopback"},
		{"::1", "loopback"}, {"0.0.0.0", "all"}, {"::", "all"}, {"192.0.2.1", "interface"},
	} {
		if got, ok := NewSocket("tcp", tc.address, 8080, 0, ""); !ok || got.Binding != tc.want {
			t.Errorf("binding for %s = %+v (%v), want %s", tc.address, got, ok, tc.want)
		}
	}
	var report Report
	socket, _ := NewSocket("tcp", "::", 8080, 0, "fixture")
	report.AddPublished([]Socket{socket, socket}, false)
	if len(report.Published) != 1 || len(report.Findings) != 1 || report.Findings[0].Severity != "info" {
		t.Fatalf("published binding evidence = %+v", report)
	}
}
