package unkernel

import (
	"context"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

type wispTestServer struct {
	url     string
	allowed atomic.Bool
}

// startWisp serves NewWispHandler on httptest. Its policy knows echo.test (127.0.0.1, admitted by the loopback escape
// hatch) and nothing else.
func startWisp(t *testing.T) *wispTestServer {
	t.Helper()
	t.Setenv("AURAGO_SSRF_ALLOW_LOOPBACK", "1")
	ts := &wispTestServer{}
	ts.allowed.Store(true)
	policy := &DialPolicy{
		Resolve: func(_ context.Context, host string) ([]netip.Addr, error) {
			if host == "echo.test" {
				return []netip.Addr{netip.MustParseAddr("127.0.0.1")}, nil
			}
			return nil, errors.New("no such host")
		},
		OwnAddrs: func() []netip.Addr { return nil },
	}
	srv := httptest.NewServer(NewWispHandler(WispOptions{
		Allowed: func(*http.Request) error {
			if ts.allowed.Load() {
				return nil
			}
			return errors.New("the guest network is switched off")
		},
		Principal:   func(*http.Request) string { return "test" },
		CheckOrigin: func(r *http.Request) bool { return r.Header.Get("Origin") != "" },
		Policy:      func() *DialPolicy { return policy },
	}))
	t.Cleanup(srv.Close)
	ts.url = "ws" + strings.TrimPrefix(srv.URL, "http")
	return ts
}

// dialWisp opens a connection and checks the handshake: CONTINUE on stream 0 with the credit.
func dialWisp(t *testing.T, ts *wispTestServer) *websocket.Conn {
	t.Helper()
	c, resp, err := websocket.DefaultDialer.Dial(ts.url, http.Header{"Origin": {"http://aurago.test"}})
	if err != nil {
		status := 0
		if resp != nil {
			status = resp.StatusCode
		}
		t.Fatalf("dial: %v (HTTP %d)", err, status)
	}
	t.Cleanup(func() { _ = c.Close() })
	if p := readWisp(t, c); p.Type != wispContinue || p.Stream != 0 || len(p.Payload) != 4 || binary.LittleEndian.Uint32(p.Payload) != wispCredit {
		t.Fatalf("handshake = %+v, want CONTINUE on stream 0 with credit %d", p, wispCredit)
	}
	return c
}

func readWisp(t *testing.T, c *websocket.Conn) wispPacket {
	t.Helper()
	_ = c.SetReadDeadline(time.Now().Add(20 * time.Second))
	kind, msg, err := c.ReadMessage()
	if err != nil {
		t.Fatalf("read: %v", err)
	}
	if kind != websocket.BinaryMessage {
		t.Fatalf("message type %d, want binary", kind)
	}
	p, err := parseWispPacket(msg)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

func sendWisp(t *testing.T, c *websocket.Conn, msg []byte) {
	t.Helper()
	if err := c.WriteMessage(websocket.BinaryMessage, msg); err != nil {
		t.Fatalf("write: %v", err)
	}
}

func connectPacket(stream uint32, streamType byte, host string, port uint16) []byte {
	payload := append([]byte{streamType, byte(port), byte(port >> 8)}, host...)
	return encodeWispPacket(wispConnect, stream, payload)
}

func echoServer(t *testing.T) uint16 {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ln.Close() })
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go func() {
				defer conn.Close()
				_, _ = io.Copy(conn, conn)
			}()
		}
	}()
	return uint16(ln.Addr().(*net.TCPAddr).Port)
}

func TestWispEchoesThroughATCPStreamAndGrantsCredit(t *testing.T) {
	ts := startWisp(t)
	port := echoServer(t)
	c := dialWisp(t, ts)
	sendWisp(t, c, connectPacket(1, wispStreamTCP, "echo.test", port))
	// The guest may send right after CONNECT, before the dial finished.
	for i := 0; i < wispCredit/2; i++ {
		sendWisp(t, c, encodeWispPacket(wispData, 1, []byte("ping")))
	}
	echoed, credit := 0, uint32(0)
	for echoed < 4*(wispCredit/2) || credit == 0 {
		p := readWisp(t, c)
		switch {
		case p.Type == wispData && p.Stream == 1:
			echoed += len(p.Payload)
		case p.Type == wispContinue && p.Stream == 1 && len(p.Payload) == 4:
			credit = binary.LittleEndian.Uint32(p.Payload)
		case p.Type == wispClose:
			t.Fatalf("stream %d closed with %x", p.Stream, p.Payload)
		}
	}
	if credit < wispCredit/2 || credit > wispCredit {
		t.Fatalf("CONTINUE credit %d, want %d..%d", credit, wispCredit/2, wispCredit)
	}
	sendWisp(t, c, wispClosePacket(1, wispCloseVoluntary))
}

func TestWispRefusesWhatThePolicyForbids(t *testing.T) {
	ts := startWisp(t)
	c := dialWisp(t, ts)
	free, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	closedPort := uint16(free.Addr().(*net.TCPAddr).Port)
	_ = free.Close()
	sendWisp(t, c, connectPacket(1, 0x02, "echo.test", 53)) // UDP
	sendWisp(t, c, connectPacket(2, wispStreamTCP, "10.0.0.1", 80))
	sendWisp(t, c, connectPacket(3, wispStreamTCP, "echo.test", 25))
	sendWisp(t, c, connectPacket(4, wispStreamTCP, "nowhere.test", 80))
	sendWisp(t, c, connectPacket(5, wispStreamTCP, "echo.test", closedPort))
	want := map[uint32]byte{1: wispCloseInvalid, 2: wispCloseBlocked, 3: wispCloseBlocked, 4: wispCloseUnreachable, 5: wispCloseRefused}
	got := map[uint32]byte{}
	for len(got) < len(want) {
		if p := readWisp(t, c); p.Type == wispClose && len(p.Payload) == 1 {
			got[p.Stream] = p.Payload[0]
		}
	}
	for id, reason := range want {
		if got[id] != reason {
			t.Errorf("stream %d closed with %#x, want %#x", id, got[id], reason)
		}
	}
}

func TestWispGateOriginAndConnectionLimit(t *testing.T) {
	ts := startWisp(t)
	status := func(origin string) int {
		h := http.Header{}
		if origin != "" {
			h.Set("Origin", origin)
		}
		c, resp, err := websocket.DefaultDialer.Dial(ts.url, h)
		if err == nil {
			t.Cleanup(func() { _ = c.Close() })
			return http.StatusSwitchingProtocols
		}
		if resp == nil {
			t.Fatalf("dial: %v", err)
		}
		return resp.StatusCode
	}
	if got := status(""); got != http.StatusForbidden {
		t.Errorf("no Origin: HTTP %d, want 403", got)
	}
	for i := 0; i < wispMaxPerLogin; i++ {
		dialWisp(t, ts)
	}
	if got := status("http://aurago.test"); got != http.StatusTooManyRequests {
		t.Errorf("connection %d of one login: HTTP %d, want 429", wispMaxPerLogin+1, got)
	}
	ts.allowed.Store(false)
	if got := status("http://aurago.test"); got != http.StatusForbidden {
		t.Errorf("switched off: HTTP %d, want 403", got)
	}
}

func TestWispClosesWhenTheGateCloses(t *testing.T) {
	ts := startWisp(t)
	c := dialWisp(t, ts)
	ts.allowed.Store(false)
	_ = c.SetReadDeadline(time.Now().Add(3 * wispGateInterval))
	for {
		_, _, err := c.ReadMessage()
		if err == nil {
			continue
		}
		var ce *websocket.CloseError
		if !errors.As(err, &ce) || ce.Code != websocket.ClosePolicyViolation {
			t.Fatalf("read after the gate closed: %v, want close 1008", err)
		}
		return
	}
}

func TestWispRevokesAnOpenLANStream(t *testing.T) {
	var policy atomic.Pointer[DialPolicy]
	own := func() []netip.Addr { return nil }
	policy.Store(&DialPolicy{AllowLAN: true, AllowedHosts: []string{"192.168.10.0/24"}, OwnAddrs: own})
	srv := httptest.NewServer(NewWispHandler(WispOptions{
		Allowed:     func(*http.Request) error { return nil },
		Principal:   func(*http.Request) string { return "test" },
		CheckOrigin: func(*http.Request) bool { return true },
		Policy:      policy.Load,
		Dial: func(context.Context, string) (net.Conn, error) {
			client, peer := net.Pipe()
			go func() {
				defer peer.Close()
				_, _ = io.Copy(peer, peer)
			}()
			return client, nil
		},
	}))
	defer srv.Close()
	c := dialWisp(t, &wispTestServer{url: "ws" + strings.TrimPrefix(srv.URL, "http")})
	sendWisp(t, c, connectPacket(1, wispStreamTCP, "192.168.10.2", 443))
	sendWisp(t, c, connectPacket(2, wispStreamTCP, "8.8.8.8", 443))
	echo := func(id uint32) {
		t.Helper()
		sendWisp(t, c, encodeWispPacket(wispData, id, []byte("echo")))
		if p := readWisp(t, c); p.Type != wispData || p.Stream != id || string(p.Payload) != "echo" {
			t.Fatalf("stream %d reply = %+v", id, p)
		}
	}
	echo(1)
	echo(2)
	policy.Store(&DialPolicy{AllowLAN: true, AllowedHosts: []string{"192.168.11.0/24"}, OwnAddrs: own})
	if p := readWisp(t, c); p.Type != wispClose || p.Stream != 1 || string(p.Payload) != string([]byte{wispCloseBlocked}) {
		t.Fatalf("LAN revocation = %+v", p)
	}
	echo(2)
}

func TestWispClosedDialKeepsItsSlotUntilItUnwinds(t *testing.T) {
	entered, cancelled, release := make(chan struct{}), make(chan struct{}), make(chan struct{})
	h := &wispHandler{opts: WispOptions{
		Policy: func() *DialPolicy { return &DialPolicy{OwnAddrs: func() []netip.Addr { return nil }} },
		Dial: func(ctx context.Context, _ string) (net.Conn, error) {
			close(entered)
			<-ctx.Done()
			close(cancelled)
			<-release
			return nil, ctx.Err()
		},
	}}
	defer close(release)
	s := newWispSession(h, nil, httptest.NewRequest(http.MethodGet, "/", nil))
	p, err := parseWispPacket(connectPacket(1, wispStreamTCP, "8.8.8.8", 443))
	if err != nil {
		t.Fatal(err)
	}
	s.connect(p)
	select {
	case <-entered:
	case <-time.After(time.Second):
		t.Fatal("dial did not start")
	}
	s.mu.Lock()
	first := s.streams[1]
	s.mu.Unlock()
	s.closeStream(first, 0, false)
	select {
	case <-cancelled:
	case <-time.After(time.Second):
		t.Fatal("closing the stream did not cancel its dial")
	}
	s.mu.Lock()
	slots := s.slots
	s.mu.Unlock()
	if slots != 1 {
		t.Fatalf("slots while the cancelled dial is unwinding = %d, want 1", slots)
	}
}
