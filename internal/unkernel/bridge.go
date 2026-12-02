package unkernel

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/gorilla/websocket"
)

// Limits and timeouts of the agent bridge (Stage 3, /api/unkernel/bridge).
const (
	bridgeProtocol       = 1
	bridgeMaxPayload     = 16 << 20                  // one request's arguments or one answer
	bridgeReadLimit      = bridgeMaxPayload + 64<<10 // one WebSocket message: the payload plus the frame around it
	bridgeMaxInFlight    = 4                         // requests the page works on at once
	bridgeMaxPerLogin    = 4
	bridgeMaxConns       = 8
	bridgeMaxPages       = 16 // page ids the hub remembers for ranking
	bridgePingInterval   = 30 * time.Second
	bridgeReadTimeout    = 120 * time.Second
	bridgeHelloTimeout   = 10 * time.Second
	bridgeWriteTimeout   = 10 * time.Second // plus one second per bridgeWriteChunk of the frame
	bridgeWriteChunk     = 128 << 10
	bridgeDefaultTimeout = 30 * time.Second
	bridgeDistroMax      = 32
)

// bridgeGrace is how long Do waits for the page beyond the operation's own timeout; bridgeGateInterval is how often
// the gate is re-checked. Variables so that the tests can shorten them.
var (
	bridgeGrace        = 10 * time.Second
	bridgeGateInterval = 2 * time.Second
)

// PageStatus is what the active page last reported (zero value: no page).
type PageStatus struct {
	Open         bool      `json:"open"`
	Mode         string    `json:"mode,omitempty"` // "window" | "tab"
	Distro       string    `json:"distro,omitempty"`
	AgentAllowed bool      `json:"agent_allowed"`
	Network      bool      `json:"network"`
	Running      bool      `json:"running"`
	Since        time.Time `json:"since,omitempty"`
}

var (
	ErrNoPage       = errors.New("unkernel: no browser Linux page is open")
	ErrAgentOff     = errors.New("unkernel: the page's agent switch is off")
	ErrNotRunning   = errors.New("unkernel: the Linux in the page is not running")
	ErrBusy         = errors.New("unkernel: too many agent requests at once")
	ErrPageReplaced = errors.New("unkernel: another browser Linux page took over")
	ErrPageGone     = errors.New("unkernel: the page closed during the request")
	ErrTimeout      = errors.New("unkernel: the page did not answer in time")
	ErrTooLarge     = errors.New("unkernel: the request or answer is too large")
)

// PageError is an error the page reported (`ok:false`) other than the ones that have a sentinel above.
type PageError struct{ Code, Message string }

func (e *PageError) Error() string {
	return "unkernel: the page could not do it (" + e.Code + "): " + e.Message
}

// Hub holds the bridge connections of the browser Linux pages and the agent requests in flight. At most one page is
// active: the connected page whose first hello is the newest. The others stay connected in standby.
type Hub struct {
	logger *slog.Logger

	mu       sync.Mutex
	conns    map[*bridgeConn]struct{} // connections that sent their hello
	active   *bridgeConn
	pages    []string // page ids in first-hello order, oldest first
	nextID   uint64
	helloSeq uint64
}

// NewHub creates an empty hub. The server creates one per process and publishes it to the agent tool.
func NewHub(logger *slog.Logger) *Hub {
	if logger == nil {
		logger = slog.Default()
	}
	return &Hub{logger: logger, conns: map[*bridgeConn]struct{}{}}
}

type bridgeOutcome struct {
	result json.RawMessage
	err    error
}

type bridgeConn struct {
	ws      *websocket.Conn
	writeMu sync.Mutex // the WebSocket allows one writer at a time

	// Guarded by Hub.mu.
	hello   bool
	page    string
	seq     uint64
	status  PageStatus
	pending map[string]chan bridgeOutcome // buffer 1; deleting the entry is the only place the in-flight count drops
	closed  bool
}

// bridgeOut is a list of frames for one connection, sent after the hub lock is released.
type bridgeOut struct {
	conn *bridgeConn
	msgs [][]byte
}

// bridgeIn is any frame the page sends.
type bridgeIn struct {
	Type    string          `json:"type"`
	V       int             `json:"v"`
	Page    string          `json:"page"`
	Mode    string          `json:"mode"`
	Distro  string          `json:"distro"`
	Agent   bool            `json:"agent"`
	Network bool            `json:"network"`
	Running bool            `json:"running"`
	ID      string          `json:"id"`
	OK      bool            `json:"ok"`
	Result  json.RawMessage `json:"result"`
	Error   *struct {
		Code    string `json:"code"`
		Message string `json:"message"`
	} `json:"error"`
}

type bridgeRequest struct {
	Type      string          `json:"type"`
	ID        string          `json:"id"`
	Op        string          `json:"op"`
	Args      json.RawMessage `json:"args"`
	TimeoutMS int64           `json:"timeout_ms"`
}

var (
	activeFrame  = []byte(`{"type":"active"}`)
	standbyFrame = []byte(`{"type":"standby"}`)
)

func cancelFrame(id string) []byte {
	b, _ := json.Marshal(struct {
		Type string `json:"type"`
		ID   string `json:"id"`
	}{"cancel", id})
	return b
}

// Status is what the active page last reported; the zero value means that no page is connected.
func (h *Hub) Status() PageStatus {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.active == nil {
		return PageStatus{}
	}
	return h.active.status
}

// Do sends one request to the active page and waits for its result. timeout is the operation's own timeout; Do waits
// timeout plus a grace period at most, then sends cancel and returns ErrTimeout. Cancelling ctx sends cancel and
// returns ctx.Err(). Arguments over 16 MiB give ErrTooLarge before anything is sent; a page whose agent switch is
// off gives ErrAgentOff and a page without a running Linux ErrNotRunning, both without a request frame.
func (h *Hub) Do(ctx context.Context, op string, args any, timeout time.Duration) (json.RawMessage, error) {
	if timeout <= 0 {
		timeout = bridgeDefaultTimeout
	}
	raw, err := json.Marshal(args)
	if err != nil {
		return nil, fmt.Errorf("unkernel: encode the request arguments: %w", err)
	}
	if len(raw) > bridgeMaxPayload {
		return nil, ErrTooLarge
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	c, id, ch, err := h.begin()
	if err != nil {
		return nil, err
	}
	frame, err := json.Marshal(bridgeRequest{Type: "request", ID: id, Op: op, Args: raw, TimeoutMS: timeout.Milliseconds()})
	if err == nil {
		err = c.send(frame)
	}
	if err != nil {
		_ = c.ws.Close()
		if !h.take(c, id) {
			out := <-ch // the connection ended first and has answered already
			return out.result, out.err
		}
		return nil, ErrPageGone
	}
	timer := time.NewTimer(timeout + bridgeGrace)
	defer timer.Stop()
	select {
	case out := <-ch:
		return out.result, out.err
	case <-timer.C:
		return h.abort(c, id, ch, ErrTimeout)
	case <-ctx.Done():
		return h.abort(c, id, ch, ctx.Err())
	}
}

// begin reserves a request slot on the active page.
func (h *Hub) begin() (*bridgeConn, string, chan bridgeOutcome, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	c := h.active
	switch {
	case c == nil:
		return nil, "", nil, ErrNoPage
	case !c.status.AgentAllowed:
		return nil, "", nil, ErrAgentOff
	case !c.status.Running:
		return nil, "", nil, ErrNotRunning
	case len(c.pending) >= bridgeMaxInFlight:
		return nil, "", nil, ErrBusy
	}
	h.nextID++
	id := "r" + strconv.FormatUint(h.nextID, 10)
	ch := make(chan bridgeOutcome, 1)
	c.pending[id] = ch
	return c, id, ch, nil
}

// take removes a pending request; false when the connection or a result removed it first.
func (h *Hub) take(c *bridgeConn, id string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	if _, ok := c.pending[id]; !ok {
		return false
	}
	delete(c.pending, id)
	return true
}

// abort ends a request the caller gave up on: the page gets a cancel frame, unless an answer arrived meanwhile.
func (h *Hub) abort(c *bridgeConn, id string, ch chan bridgeOutcome, why error) (json.RawMessage, error) {
	if !h.take(c, id) {
		out := <-ch
		return out.result, out.err
	}
	go c.sendAll([][]byte{cancelFrame(id)})
	return nil, why
}

// register admits a connection after its hello and elects the active page.
func (h *Hub) register(c *bridgeConn, in *bridgeIn) []bridgeOut {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.helloSeq++
	c.hello, c.page, c.seq = true, in.Page, h.helloSeq
	distro := cutDistro(in.Distro)
	c.status = PageStatus{Open: true, Mode: in.Mode, Distro: distro, AgentAllowed: in.Agent, Network: in.Network, Running: in.Running, Since: time.Now()}
	if h.rank(in.Page) < 0 {
		h.pages = append(h.pages, in.Page)
		if len(h.pages) > bridgeMaxPages {
			h.pages = h.pages[1:]
		}
	}
	h.conns[c] = struct{}{}
	h.logger.Debug("[unkernel] browser Linux page connected", "page", in.Page, "mode", in.Mode, "distro", c.status.Distro)
	return h.elect(c)
}

// cutDistro shortens a distro name to bridgeDistroMax bytes without splitting a UTF-8 sequence.
func cutDistro(s string) string {
	if len(s) <= bridgeDistroMax {
		return s
	}
	n := bridgeDistroMax
	for n > 0 && !utf8.RuneStart(s[n]) {
		n--
	}
	return s[:n]
}

func (h *Hub) rank(page string) int {
	for i, p := range h.pages {
		if p == page {
			return i
		}
	}
	return -1
}

// newer reports whether a outranks b: the newer first hello of the page id, then the newer connection of one page.
func (h *Hub) newer(a, b *bridgeConn) bool {
	if ra, rb := h.rank(a.page), h.rank(b.page); ra != rb {
		return ra > rb
	}
	return a.seq > b.seq
}

// elect makes the best connection active and returns the frames that follow: standby for a page that lost the role
// (its pending requests fail with ErrPageReplaced and get a cancel), active for the new one, standby for a joining
// page that did not win. The caller holds h.mu and sends the frames after releasing it. self is the connection that
// just joined, or nil.
func (h *Hub) elect(self *bridgeConn) []bridgeOut {
	var best *bridgeConn
	for c := range h.conns {
		if best == nil || h.newer(c, best) {
			best = c
		}
	}
	old := h.active
	h.active = best
	var out []bridgeOut
	if old != nil && old != best {
		if _, connected := h.conns[old]; connected {
			msgs := [][]byte{standbyFrame}
			for id, ch := range old.pending {
				ch <- bridgeOutcome{err: ErrPageReplaced}
				delete(old.pending, id)
				msgs = append(msgs, cancelFrame(id))
			}
			out = append(out, bridgeOut{old, msgs})
		}
	}
	if best != nil && best != old {
		out = append(out, bridgeOut{best, [][]byte{activeFrame}})
	}
	if self != nil && self != best {
		out = append(out, bridgeOut{self, [][]byte{standbyFrame}})
	}
	return out
}

// remove forgets a closed connection: its requests fail with ErrPageGone and, if it was active, the newest
// remaining page takes over.
func (h *Hub) remove(c *bridgeConn) []bridgeOut {
	h.mu.Lock()
	defer h.mu.Unlock()
	if c.closed {
		return nil
	}
	c.closed = true
	delete(h.conns, c)
	for id, ch := range c.pending {
		ch <- bridgeOutcome{err: ErrPageGone}
		delete(c.pending, id)
	}
	if h.active != c {
		return nil
	}
	h.active = nil
	return h.elect(nil)
}

// update applies a state frame. A standby page's state is kept for the day it becomes active, but changes nothing
// the hub reports meanwhile.
func (h *Hub) update(c *bridgeConn, in *bridgeIn) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if !c.hello || c.closed {
		return
	}
	c.status.AgentAllowed, c.status.Network, c.status.Running = in.Agent, in.Network, in.Running
	if in.Mode == "window" || in.Mode == "tab" {
		c.status.Mode = in.Mode
	}
}

// finish delivers a result; one for an unknown id (a cancelled or replaced request) is ignored.
func (h *Hub) finish(c *bridgeConn, in *bridgeIn) {
	h.mu.Lock()
	ch, ok := c.pending[in.ID]
	if ok {
		delete(c.pending, in.ID)
	}
	h.mu.Unlock()
	if ok {
		ch <- outcomeOf(in)
	}
}

func outcomeOf(in *bridgeIn) bridgeOutcome {
	if in.OK {
		res := in.Result
		if len(res) == 0 || string(res) == "null" {
			res = json.RawMessage("{}")
		}
		return bridgeOutcome{result: res}
	}
	code, message := "failed", ""
	if in.Error != nil {
		if in.Error.Code != "" {
			code = in.Error.Code
		}
		message = in.Error.Message
	}
	switch code {
	case "agent_off":
		return bridgeOutcome{err: ErrAgentOff}
	case "not_running":
		return bridgeOutcome{err: ErrNotRunning}
	case "too_large":
		return bridgeOutcome{err: ErrTooLarge}
	case "standby":
		return bridgeOutcome{err: ErrPageReplaced}
	}
	return bridgeOutcome{err: &PageError{Code: code, Message: message}}
}

// dispatch sends the frames of elect and remove. The joining connection's own frames go first and synchronously (its
// read loop is the caller); the others go from their own goroutine, so one stalled page cannot hold up the rest.
func (h *Hub) dispatch(out []bridgeOut, self *bridgeConn) {
	for _, o := range out {
		if o.conn == self {
			o.conn.sendAll(o.msgs)
		} else {
			go o.conn.sendAll(o.msgs)
		}
	}
}

// send writes one text frame; the write deadline grows with the frame's size.
func (c *bridgeConn) send(msg []byte) error {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	_ = c.ws.SetWriteDeadline(time.Now().Add(bridgeWriteTimeout + time.Duration(len(msg)/bridgeWriteChunk)*time.Second))
	return c.ws.WriteMessage(websocket.TextMessage, msg)
}

// sendAll writes frames in order; a failed write ends the connection.
func (c *bridgeConn) sendAll(msgs [][]byte) {
	for _, m := range msgs {
		if err := c.send(m); err != nil {
			_ = c.ws.Close()
			return
		}
	}
}

// BridgeOptions wires the bridge endpoint (internal/server/unkernel_routes.go). All three funcs are required.
type BridgeOptions struct {
	// Allowed returns nil when r may use the bridge now; it runs at the handshake and every two seconds while the
	// connection lives. Its error text is the 403 body.
	Allowed     func(*http.Request) error
	Principal   func(*http.Request) string
	CheckOrigin func(*http.Request) bool
	Logger      *slog.Logger
}

type bridgeHandler struct {
	hub      *Hub
	opts     BridgeOptions
	logger   *slog.Logger
	upgrader websocket.Upgrader
	mu       sync.Mutex
	total    int
	perLogin map[string]int
}

// NewBridgeHandler serves the agent bridge of the browser Linux page: JSON text frames over a WebSocket.
func NewBridgeHandler(h *Hub, opts BridgeOptions) http.Handler {
	b := &bridgeHandler{hub: h, opts: opts, logger: opts.Logger, perLogin: map[string]int{}}
	if b.logger == nil {
		b.logger = slog.Default()
	}
	b.upgrader = websocket.Upgrader{ReadBufferSize: 64 << 10, WriteBufferSize: 64 << 10, CheckOrigin: opts.CheckOrigin}
	return b
}

func (b *bridgeHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		writeText(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	if err := b.opts.Allowed(r); err != nil {
		writeText(w, http.StatusForbidden, err.Error())
		return
	}
	if !websocket.IsWebSocketUpgrade(r) {
		writeText(w, http.StatusBadRequest, "the agent bridge needs a WebSocket upgrade")
		return
	}
	if !b.opts.CheckOrigin(r) {
		writeText(w, http.StatusForbidden, "cross-origin WebSocket refused")
		return
	}
	login := b.opts.Principal(r)
	if !b.acquire(login) {
		writeText(w, http.StatusTooManyRequests, "too many agent bridge connections")
		return
	}
	defer b.release(login)
	ws, err := b.upgrader.Upgrade(w, r, nil)
	if err != nil {
		return // Upgrade answered the client already.
	}
	b.serve(ws, r)
}

func (b *bridgeHandler) acquire(login string) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.total >= bridgeMaxConns || b.perLogin[login] >= bridgeMaxPerLogin {
		return false
	}
	b.total++
	b.perLogin[login]++
	return true
}

func (b *bridgeHandler) release(login string) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.total--
	b.perLogin[login]--
	if b.perLogin[login] <= 0 {
		delete(b.perLogin, login)
	}
}

// serve runs one connection: hello first, then state and result frames until it ends.
func (b *bridgeHandler) serve(ws *websocket.Conn, r *http.Request) {
	c := &bridgeConn{ws: ws, pending: map[string]chan bridgeOutcome{}}
	ctx, cancel := context.WithCancel(r.Context())
	var once sync.Once
	shutdown := func() { once.Do(func() { cancel(); _ = ws.Close() }) }
	closeWith := func(code int, text string) {
		_ = ws.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(code, text), time.Now().Add(time.Second))
		shutdown()
	}
	defer func() {
		shutdown()
		b.hub.dispatch(b.hub.remove(c), nil)
	}()
	ws.SetReadLimit(bridgeReadLimit)
	_ = ws.SetReadDeadline(time.Now().Add(bridgeHelloTimeout))
	ws.SetPongHandler(func(string) error { return ws.SetReadDeadline(time.Now().Add(bridgeReadTimeout)) })
	go b.watch(ctx, ws, r, closeWith, shutdown)
	greeted := false
	for {
		kind, msg, err := ws.ReadMessage()
		if err != nil {
			return
		}
		_ = ws.SetReadDeadline(time.Now().Add(bridgeReadTimeout))
		if kind != websocket.TextMessage {
			closeWith(websocket.CloseUnsupportedData, "JSON text frames only")
			return
		}
		var in bridgeIn
		if err := json.Unmarshal(msg, &in); err != nil {
			closeWith(websocket.CloseProtocolError, "invalid JSON frame")
			return
		}
		if !greeted && in.Type != "hello" {
			closeWith(websocket.CloseProtocolError, "the first frame must be hello")
			return
		}
		switch in.Type {
		case "hello":
			if greeted || in.V != bridgeProtocol || !validPageID(in.Page) || (in.Mode != "window" && in.Mode != "tab") {
				closeWith(websocket.CloseProtocolError, "invalid hello")
				return
			}
			greeted = true
			b.hub.dispatch(b.hub.register(c, &in), c)
		case "state":
			b.hub.update(c, &in)
		case "result":
			b.hub.finish(c, &in)
		}
		// Other frame types are ignored, so a newer page can add some.
	}
}

// watch re-checks the gate and pings the browser.
func (b *bridgeHandler) watch(ctx context.Context, ws *websocket.Conn, r *http.Request, closeWith func(int, string), shutdown func()) {
	tick := time.NewTicker(bridgeGateInterval)
	defer tick.Stop()
	lastPing := time.Now()
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-tick.C:
			if b.opts.Allowed(r) != nil {
				closeWith(websocket.ClosePolicyViolation, "AuraGo agent access was switched off")
				return
			}
			if now.Sub(lastPing) >= bridgePingInterval {
				lastPing = now
				if ws.WriteControl(websocket.PingMessage, nil, now.Add(bridgeWriteTimeout)) != nil {
					shutdown()
					return
				}
			}
		}
	}
}

// validPageID accepts the page's 16 hex digits.
func validPageID(id string) bool {
	if len(id) != 16 {
		return false
	}
	for _, r := range id {
		if (r < '0' || r > '9') && (r < 'a' || r > 'f') && (r < 'A' || r > 'F') {
			return false
		}
	}
	return true
}
