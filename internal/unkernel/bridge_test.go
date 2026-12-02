package unkernel

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

type bridgeTestServer struct {
	hub     *Hub
	url     string
	allowed atomic.Bool
}

// startBridge serves NewBridgeHandler on httptest with a hub of its own.
func startBridge(t *testing.T) *bridgeTestServer {
	t.Helper()
	ts := &bridgeTestServer{hub: NewHub(nil)}
	ts.allowed.Store(true)
	srv := httptest.NewServer(NewBridgeHandler(ts.hub, BridgeOptions{
		Allowed: func(*http.Request) error {
			if ts.allowed.Load() {
				return nil
			}
			return errors.New("agent access is switched off")
		},
		Principal:   func(*http.Request) string { return "test" },
		CheckOrigin: func(r *http.Request) bool { return r.Header.Get("Origin") != "" },
	}))
	t.Cleanup(srv.Close)
	ts.url = "ws" + strings.TrimPrefix(srv.URL, "http")
	return ts
}

// shortBridgeTimings shortens the grace period and the gate interval for one test.
func shortBridgeTimings(t *testing.T, grace, gate time.Duration) {
	t.Helper()
	oldGrace, oldGate := bridgeGrace, bridgeGateInterval
	bridgeGrace, bridgeGateInterval = grace, gate
	t.Cleanup(func() { bridgeGrace, bridgeGateInterval = oldGrace, oldGate })
}

// bridgePage is the browser side of one connection; a goroutine reads its frames, so a quiet period can be checked
// without breaking the connection (a WebSocket read that timed out cannot be repeated).
type bridgePage struct {
	t      *testing.T
	ws     *websocket.Conn
	events chan pageEvent
}

type pageEvent struct {
	frame map[string]any
	err   error
}

func dialBridge(t *testing.T, ts *bridgeTestServer) *bridgePage {
	t.Helper()
	ws, resp, err := websocket.DefaultDialer.Dial(ts.url, http.Header{"Origin": {"http://aurago.test"}})
	if err != nil {
		status := 0
		if resp != nil {
			status = resp.StatusCode
		}
		t.Fatalf("dial: %v (HTTP %d)", err, status)
	}
	t.Cleanup(func() { _ = ws.Close() })
	page := &bridgePage{t: t, ws: ws, events: make(chan pageEvent, 64)}
	go func() {
		for {
			var frame map[string]any
			if err := ws.ReadJSON(&frame); err != nil {
				page.events <- pageEvent{err: err}
				return
			}
			page.events <- pageEvent{frame: frame}
		}
	}()
	return page
}

func (p *bridgePage) send(frame map[string]any) {
	p.t.Helper()
	if err := p.ws.WriteJSON(frame); err != nil {
		p.t.Fatalf("write %v: %v", frame, err)
	}
}

func (p *bridgePage) hello(id string, agent, running bool) {
	p.t.Helper()
	p.send(map[string]any{"type": "hello", "v": 1, "page": id, "mode": "tab", "distro": "alpine", "agent": agent, "network": true, "running": running})
}

// event waits for the next frame or the end of the connection.
func (p *bridgePage) event() pageEvent {
	p.t.Helper()
	select {
	case ev := <-p.events:
		return ev
	case <-time.After(10 * time.Second):
		p.t.Fatal("no frame within 10 s")
		return pageEvent{}
	}
}

// next reads one frame from the server.
func (p *bridgePage) next() map[string]any {
	p.t.Helper()
	ev := p.event()
	if ev.err != nil {
		p.t.Fatalf("read: %v", ev.err)
	}
	return ev.frame
}

func (p *bridgePage) expect(typ string) map[string]any {
	p.t.Helper()
	frame := p.next()
	if frame["type"] != typ {
		p.t.Fatalf("frame = %v, want type %q", frame, typ)
	}
	return frame
}

// silent fails when a frame arrives within 300 ms.
func (p *bridgePage) silent() {
	p.t.Helper()
	select {
	case ev := <-p.events:
		p.t.Fatalf("unexpected event %v, %v", ev.frame, ev.err)
	case <-time.After(300 * time.Millisecond):
	}
}

const (
	pageA = "00000000000000aa"
	pageB = "00000000000000bb"
)

type doResult struct {
	raw json.RawMessage
	err error
}

func startDo(h *Hub, ctx context.Context, op string, args any, timeout time.Duration) chan doResult {
	ch := make(chan doResult, 1)
	go func() {
		raw, err := h.Do(ctx, op, args, timeout)
		ch <- doResult{raw, err}
	}()
	return ch
}

func await(t *testing.T, ch chan doResult) doResult {
	t.Helper()
	select {
	case res := <-ch:
		return res
	case <-time.After(10 * time.Second):
		t.Fatal("Do did not return")
		return doResult{}
	}
}

func waitStatus(t *testing.T, h *Hub, ok func(PageStatus) bool) PageStatus {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for {
		if st := h.Status(); ok(st) {
			return st
		}
		if time.Now().After(deadline) {
			t.Fatalf("status = %+v", h.Status())
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestBridgeNoPage(t *testing.T) {
	h := NewHub(nil)
	if st := h.Status(); st.Open {
		t.Fatalf("status = %+v, want no page", st)
	}
	if _, err := h.Do(context.Background(), "exec", map[string]any{}, time.Second); !errors.Is(err, ErrNoPage) {
		t.Fatalf("Do = %v, want ErrNoPage", err)
	}
}

func TestBridgeDiscardsRequestsThatLoseTheirActivation(t *testing.T) {
	h := NewHub(nil)
	connect := func(id string) *bridgeConn {
		c := &bridgeConn{wake: make(chan struct{}, 1), pending: map[string]*bridgePending{}}
		h.register(c, &bridgeIn{Page: id, Running: true, Agent: true})
		return c
	}
	first := connect("0000000000000001")
	target := h.Status().Target
	frame, _ := h.nextFrame(first)
	if string(frame.data) != string(activeFrame) {
		t.Fatalf("first frame was %q", frame.data)
	}
	for _, queued := range []bool{false, true} {
		c, id, pending, err := h.begin(t.Context(), target, "write_file")
		if err != nil {
			t.Fatal(err)
		}
		if queued {
			h.enqueueRequest(c, id, []byte(`{"type":"request"}`))
		}
		second := connect("0000000000000002")
		if !queued {
			h.enqueueRequest(c, id, []byte(`{"type":"request"}`))
		}
		if got := (<-pending.answer).err; !errors.Is(got, ErrPageReplaced) || errors.Is(got, ErrOutcomeUnknown) {
			t.Fatalf("unsent operation = %v", got)
		}
		frame, _ = h.nextFrame(first)
		if string(frame.data) != string(standbyFrame) {
			t.Fatalf("first page received %q after takeover", frame.data)
		}
		if frame, _ = h.nextFrame(first); frame.data != nil {
			t.Fatalf("first page received a stale frame %q", frame.data)
		}
		h.remove(second)
		frame, _ = h.nextFrame(first)
		if string(frame.data) != string(activeFrame) {
			t.Fatalf("return to first page = %q", frame.data)
		}
		if _, err := h.DoForTarget(t.Context(), target, "write_file", nil, time.Second); !errors.Is(err, ErrPageReplaced) {
			t.Fatalf("old activation accepted after return: %v", err)
		}
		target = h.Status().Target
	}
}

func TestBridgeRoundTripAndPageErrors(t *testing.T) {
	ts := startBridge(t)
	page := dialBridge(t, ts)
	page.hello(pageA, true, true)
	page.expect("active")
	st := waitStatus(t, ts.hub, func(s PageStatus) bool { return s.Open })
	if st.Mode != "tab" || st.Distro != "alpine" || !st.AgentAllowed || !st.Network || !st.Running {
		t.Fatalf("status = %+v", st)
	}

	res := startDo(ts.hub, context.Background(), "exec", map[string]any{"command": "uname"}, 5*time.Second)
	req := page.expect("request")
	args, _ := req["args"].(map[string]any)
	if req["op"] != "exec" || args["command"] != "uname" || req["timeout_ms"] != float64(5000) || req["id"] == "" {
		t.Fatalf("request = %v", req)
	}
	page.send(map[string]any{"type": "result", "id": req["id"], "ok": true, "result": map[string]any{"exit_code": 0, "stdout": "Linux\n"}})
	got := await(t, res)
	if got.err != nil || !strings.Contains(string(got.raw), `"stdout":"Linux\n"`) {
		t.Fatalf("Do = %s, %v", got.raw, got.err)
	}

	for _, tc := range []struct {
		code string
		want error
	}{
		{"agent_off", ErrAgentOff}, {"not_running", ErrNotRunning}, {"too_large", ErrTooLarge}, {"standby", ErrPageReplaced},
	} {
		res := startDo(ts.hub, context.Background(), "read_file", map[string]any{"path": "/etc/hostname"}, 5*time.Second)
		req := page.expect("request")
		page.send(map[string]any{"type": "result", "id": req["id"], "ok": false, "error": map[string]any{"code": tc.code, "message": "m"}})
		if got := await(t, res); !errors.Is(got.err, tc.want) {
			t.Errorf("code %s: Do = %v, want %v", tc.code, got.err, tc.want)
		}
	}
	res = startDo(ts.hub, context.Background(), "read_file", map[string]any{"path": "/x"}, 5*time.Second)
	req = page.expect("request")
	page.send(map[string]any{"type": "result", "id": req["id"], "ok": false, "error": map[string]any{"code": "failed", "message": "cat: /x: No such file"}})
	var pe *PageError
	if got := await(t, res); !errors.As(got.err, &pe) || pe.Code != "failed" || pe.Message != "cat: /x: No such file" {
		t.Fatalf("Do = %v, want a PageError", got.err)
	}
	// A result for an id nobody waits for is ignored.
	page.send(map[string]any{"type": "result", "id": "r999", "ok": true, "result": map[string]any{}})
}

func TestBridgeRefusesWithoutARequestFrame(t *testing.T) {
	ts := startBridge(t)
	page := dialBridge(t, ts)
	page.hello(pageA, false, true)
	page.expect("active")
	waitStatus(t, ts.hub, func(s PageStatus) bool { return s.Open })
	if _, err := ts.hub.Do(context.Background(), "exec", map[string]any{}, time.Second); !errors.Is(err, ErrAgentOff) {
		t.Fatalf("Do = %v, want ErrAgentOff", err)
	}
	page.silent()
	page.send(map[string]any{"type": "state", "agent": true, "network": true, "running": false})
	waitStatus(t, ts.hub, func(s PageStatus) bool { return s.AgentAllowed })
	if _, err := ts.hub.Do(context.Background(), "exec", map[string]any{}, time.Second); !errors.Is(err, ErrNotRunning) {
		t.Fatalf("Do = %v, want ErrNotRunning", err)
	}
	page.silent()
}

func TestBridgeNewestPageWinsAndSurvivorsTakeOver(t *testing.T) {
	ts := startBridge(t)
	a := dialBridge(t, ts)
	a.hello(pageA, true, true)
	a.expect("active")
	waitStatus(t, ts.hub, func(s PageStatus) bool { return s.Open })

	res := startDo(ts.hub, context.Background(), "exec", map[string]any{"command": "sleep 60"}, time.Minute)
	req := a.expect("request")

	b := dialBridge(t, ts)
	b.hello(pageB, true, true)
	b.expect("active")
	a.expect("standby")
	if cancel := a.expect("cancel"); cancel["id"] != req["id"] {
		t.Fatalf("cancel = %v, want id %v", cancel, req["id"])
	}
	if got := await(t, res); !errors.Is(got.err, ErrPageReplaced) || !errors.Is(got.err, ErrOutcomeUnknown) {
		t.Fatalf("sent mutation = %v, want an unknown outcome after replacement", got.err)
	}

	// The old page reconnects with its page id: it keeps its old rank and stays in standby.
	_ = a.ws.Close()
	a2 := dialBridge(t, ts)
	a2.hello(pageA, true, true)
	a2.expect("standby")
	res = startDo(ts.hub, context.Background(), "exec", map[string]any{"command": "id"}, 5*time.Second)
	req = b.expect("request")
	b.send(map[string]any{"type": "result", "id": req["id"], "ok": true, "result": map[string]any{"exit_code": 0}})
	if got := await(t, res); got.err != nil {
		t.Fatalf("Do on the newest page = %v", got.err)
	}

	// Closing the active page promotes the newest remaining one.
	_ = b.ws.Close()
	a2.expect("active")
	waitStatus(t, ts.hub, func(s PageStatus) bool { return s.Open && s.Mode == "tab" })
	res = startDo(ts.hub, context.Background(), "exec", map[string]any{"command": "id"}, 5*time.Second)
	req = a2.expect("request")
	a2.send(map[string]any{"type": "result", "id": req["id"], "ok": true, "result": map[string]any{}})
	if got := await(t, res); got.err != nil {
		t.Fatalf("Do after the promotion = %v", got.err)
	}

	// A closing page fails what it still held.
	res = startDo(ts.hub, context.Background(), "exec", map[string]any{"command": "sleep 60"}, time.Minute)
	a2.expect("request")
	_ = a2.ws.Close()
	if got := await(t, res); !errors.Is(got.err, ErrPageGone) {
		t.Fatalf("Do on a closed page = %v, want ErrPageGone", got.err)
	}
	waitStatus(t, ts.hub, func(s PageStatus) bool { return !s.Open })
}

func TestBridgeTimeoutSendsCancel(t *testing.T) {
	shortBridgeTimings(t, 50*time.Millisecond, 2*time.Second)
	ts := startBridge(t)
	page := dialBridge(t, ts)
	page.hello(pageA, true, true)
	page.expect("active")
	waitStatus(t, ts.hub, func(s PageStatus) bool { return s.Open })
	res := startDo(ts.hub, context.Background(), "exec", map[string]any{"command": "sleep 60"}, 100*time.Millisecond)
	req := page.expect("request")
	if cancel := page.expect("cancel"); cancel["id"] != req["id"] {
		t.Fatalf("cancel = %v, want id %v", cancel, req["id"])
	}
	if got := await(t, res); !errors.Is(got.err, ErrTimeout) {
		t.Fatalf("Do = %v, want ErrTimeout", got.err)
	}
	// The late answer is ignored and the slot is free again.
	page.send(map[string]any{"type": "result", "id": req["id"], "ok": true, "result": map[string]any{}})
	ctx, stop := context.WithCancel(context.Background())
	res = startDo(ts.hub, ctx, "exec", map[string]any{"command": "sleep 60"}, time.Minute)
	req = page.expect("request")
	stop()
	if cancel := page.expect("cancel"); cancel["id"] != req["id"] {
		t.Fatalf("cancel after ctx = %v, want id %v", cancel, req["id"])
	}
	if got := await(t, res); !errors.Is(got.err, context.Canceled) {
		t.Fatalf("Do after ctx cancel = %v, want context.Canceled", got.err)
	}
}

func TestBridgeBusyAndTooLarge(t *testing.T) {
	ts := startBridge(t)
	page := dialBridge(t, ts)
	page.hello(pageA, true, true)
	page.expect("active")
	waitStatus(t, ts.hub, func(s PageStatus) bool { return s.Open })
	ctx, stop := context.WithCancel(context.Background())
	var pending []chan doResult
	for i := 0; i < bridgeMaxInFlight; i++ {
		pending = append(pending, startDo(ts.hub, ctx, "exec", map[string]any{"command": "sleep 60"}, time.Minute))
		page.expect("request")
	}
	if _, err := ts.hub.Do(context.Background(), "exec", map[string]any{}, time.Second); !errors.Is(err, ErrBusy) {
		t.Fatalf("5th request = %v, want ErrBusy", err)
	}
	stop()
	for _, ch := range pending {
		if got := await(t, ch); !errors.Is(got.err, context.Canceled) {
			t.Fatalf("Do = %v, want context.Canceled", got.err)
		}
	}
	big := map[string]any{"content_base64": strings.Repeat("A", bridgeMaxPayload+1)}
	if _, err := ts.hub.Do(context.Background(), "write_file", big, time.Second); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("oversized args = %v, want ErrTooLarge", err)
	}
}

func TestBridgeGateHelloAndConnectionRules(t *testing.T) {
	shortBridgeTimings(t, 10*time.Second, 50*time.Millisecond)
	ts := startBridge(t)

	// The first frame must be a valid hello.
	bad := dialBridge(t, ts)
	bad.send(map[string]any{"type": "state"})
	var ce *websocket.CloseError
	if ev := bad.event(); !errors.As(ev.err, &ce) || ce.Code != websocket.CloseProtocolError {
		t.Fatalf("state first: %v %v, want close 1002", ev.frame, ev.err)
	}

	// Without an Origin the handshake is refused.
	if _, resp, err := websocket.DefaultDialer.Dial(ts.url, nil); err == nil || resp == nil || resp.StatusCode != http.StatusForbidden {
		t.Fatalf("no Origin: %v %+v", err, resp)
	}

	page := dialBridge(t, ts)
	page.hello(pageA, true, true)
	page.expect("active")
	ts.allowed.Store(false)
	if ev := page.event(); !errors.As(ev.err, &ce) || ce.Code != websocket.ClosePolicyViolation {
		t.Fatalf("after the gate closed: %v %v, want close 1008", ev.frame, ev.err)
	}
	waitStatus(t, ts.hub, func(s PageStatus) bool { return !s.Open })
	if _, resp, err := websocket.DefaultDialer.Dial(ts.url, http.Header{"Origin": {"http://aurago.test"}}); err == nil || resp == nil || resp.StatusCode != http.StatusForbidden {
		t.Fatalf("switched off: %v %+v", err, resp)
	}
}
