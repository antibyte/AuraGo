package unkernel

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/gorilla/websocket"
)

// Limits and timeouts of the Wisp endpoint (design §5).
const (
	wispCredit       = 32             // packets announced per TCP stream
	wispQueue        = 2 * wispCredit // packets a stream holds: its credit plus what was in flight when it was granted
	wispMaxStreams   = 128            // streams per connection
	wispMaxBuffered  = 16 << 20       // guest bytes waiting for destinations, per connection
	wispReadLimit    = 72 << 10       // one WebSocket message; the client's DATA carries up to 64 KiB
	wispReadChunk    = 32 << 10       // destination bytes per DATA packet
	wispMaxPerLogin  = 4              // the guest, apk's index prefetch and running downloads
	wispMaxConns     = 16
	wispDialTimeout  = 10 * time.Second
	wispStallTimeout = 60 * time.Second // a destination that takes no guest data for this long
	wispIdleTimeout  = 30 * time.Minute
	wispPingInterval = 30 * time.Second
	wispReadTimeout  = 75 * time.Second
	wispWriteTimeout = 10 * time.Second
	wispGateInterval = 2 * time.Second
)

// WispOptions wires the Wisp endpoint (internal/server/unkernel_routes.go). Allowed, Principal, CheckOrigin and
// Policy are required.
type WispOptions struct {
	// Allowed returns nil when r may use the guest network now: both switches on, the login rule met, the session
	// still valid. It runs at the handshake and every two seconds while the connection lives; its error text is the
	// 403 body.
	Allowed func(r *http.Request) error
	// Principal names the login, for the per-login connection limit.
	Principal func(r *http.Request) string
	// CheckOrigin refuses cross-site WebSocket handshakes.
	CheckOrigin func(r *http.Request) bool
	// Policy returns the current policy for new destinations and connected LAN streams.
	Policy func() *DialPolicy
	Logger *slog.Logger
	// Dial connects to a checked address ("ip:port"); nil uses a net.Dialer.
	Dial func(ctx context.Context, address string) (net.Conn, error)
}

type wispHandler struct {
	opts     WispOptions
	logger   *slog.Logger
	upgrader websocket.Upgrader
	mu       sync.Mutex
	total    int
	perLogin map[string]int
}

// NewWispHandler serves the guest network: Wisp v1 over a WebSocket (design §5).
func NewWispHandler(opts WispOptions) http.Handler {
	h := &wispHandler{opts: opts, logger: opts.Logger, perLogin: map[string]int{}}
	if h.logger == nil {
		h.logger = slog.Default()
	}
	if h.opts.Dial == nil {
		h.opts.Dial = func(ctx context.Context, address string) (net.Conn, error) {
			var d net.Dialer
			return d.DialContext(ctx, "tcp", address)
		}
	}
	h.upgrader = websocket.Upgrader{ReadBufferSize: 64 << 10, WriteBufferSize: 64 << 10, CheckOrigin: opts.CheckOrigin}
	return h
}

func (h *wispHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		writeText(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	if err := h.opts.Allowed(r); err != nil {
		writeText(w, http.StatusForbidden, err.Error())
		return
	}
	if !websocket.IsWebSocketUpgrade(r) {
		writeText(w, http.StatusBadRequest, "the guest network needs a WebSocket upgrade")
		return
	}
	if !h.opts.CheckOrigin(r) {
		writeText(w, http.StatusForbidden, "cross-origin WebSocket refused")
		return
	}
	login := h.opts.Principal(r)
	if !h.acquire(login) {
		writeText(w, http.StatusTooManyRequests, "too many guest network connections")
		return
	}
	defer h.release(login)
	conn, err := h.upgrader.Upgrade(w, r, nil)
	if err != nil {
		return // Upgrade answered the client already.
	}
	newWispSession(h, conn, r).run()
}

func (h *wispHandler) acquire(login string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.total >= wispMaxConns || h.perLogin[login] >= wispMaxPerLogin {
		return false
	}
	h.total++
	h.perLogin[login]++
	return true
}

func (h *wispHandler) release(login string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.total--
	h.perLogin[login]--
	if h.perLogin[login] <= 0 {
		delete(h.perLogin, login)
	}
}

type wispSession struct {
	h         *wispHandler
	conn      *websocket.Conn
	req       *http.Request
	ctx       context.Context
	cancel    context.CancelFunc
	writeMu   sync.Mutex
	mu        sync.Mutex // streams, slots and buffered
	streams   map[uint32]*wispStream
	slots     int // includes a closed stream until its dial has unwound
	buffered  int
	closeOnce sync.Once
}

type wispStream struct {
	id     uint32
	ctx    context.Context
	cancel context.CancelFunc
	queue  chan []byte
	done   chan struct{}
	connMu sync.Mutex
	conn   net.Conn
	lan    wispLANDestination // guarded by connMu; zero for other destinations
	active atomic.Int64       // unix nanoseconds of the last data either way
}

type wispLANDestination struct {
	addr netip.Addr
	host string
	port uint16
}

func newWispSession(h *wispHandler, conn *websocket.Conn, r *http.Request) *wispSession {
	ctx, cancel := context.WithCancel(r.Context())
	return &wispSession{h: h, conn: conn, req: r, ctx: ctx, cancel: cancel, streams: map[uint32]*wispStream{}}
}

func (s *wispSession) run() {
	defer s.closeAll()
	s.conn.SetReadLimit(wispReadLimit)
	_ = s.conn.SetReadDeadline(time.Now().Add(wispReadTimeout))
	s.conn.SetPongHandler(func(string) error { return s.conn.SetReadDeadline(time.Now().Add(wispReadTimeout)) })
	if s.write(wispContinuePacket(0, wispCredit)) != nil {
		return
	}
	go s.watch()
	for {
		kind, msg, err := s.conn.ReadMessage()
		if err != nil {
			return
		}
		_ = s.conn.SetReadDeadline(time.Now().Add(wispReadTimeout))
		if kind != websocket.BinaryMessage {
			s.closeWith(websocket.CloseUnsupportedData, "binary Wisp packets only")
			return
		}
		p, err := parseWispPacket(msg)
		if err != nil {
			s.closeWith(websocket.CloseProtocolError, err.Error())
			return
		}
		// CONTINUE from a client and unknown types (a v2 INFO packet) are ignored.
		switch p.Type {
		case wispConnect:
			s.connect(p)
		case wispData:
			s.data(p)
		case wispClose:
			s.mu.Lock()
			st := s.streams[p.Stream]
			s.mu.Unlock()
			s.closeStream(st, 0, false)
		}
	}
}

// watch re-checks the gate, pings the browser and closes idle streams.
func (s *wispSession) watch() {
	tick := time.NewTicker(wispGateInterval)
	defer tick.Stop()
	lastPing := time.Now()
	for {
		select {
		case <-s.ctx.Done():
			return
		case now := <-tick.C:
			if s.h.opts.Allowed(s.req) != nil {
				s.closeWith(websocket.ClosePolicyViolation, "the guest network was switched off")
				return
			}
			s.revokeLANStreams()
			if now.Sub(lastPing) >= wispPingInterval {
				lastPing = now
				if s.conn.WriteControl(websocket.PingMessage, nil, now.Add(wispWriteTimeout)) != nil {
					s.shutdown()
					return
				}
			}
			s.closeIdle(now)
		}
	}
}

func (s *wispSession) connect(p wispPacket) {
	info, ok := parseWispConnect(p.Payload)
	if p.Stream == 0 || !ok || info.StreamType != wispStreamTCP {
		_ = s.write(wispClosePacket(p.Stream, wispCloseInvalid)) // UDP too (design §5)
		return
	}
	s.mu.Lock()
	if previous := s.streams[p.Stream]; previous != nil {
		s.mu.Unlock()
		s.closeStream(previous, wispCloseInvalid, true)
		return
	}
	if s.slots >= wispMaxStreams {
		s.mu.Unlock()
		_ = s.write(wispClosePacket(p.Stream, wispCloseThrottled))
		return
	}
	ctx, cancel := context.WithCancel(s.ctx)
	st := &wispStream{id: p.Stream, ctx: ctx, cancel: cancel, queue: make(chan []byte, wispQueue), done: make(chan struct{})}
	st.touch()
	s.streams[p.Stream] = st
	s.slots++
	s.mu.Unlock()
	go s.dial(st, info)
}

// dial resolves and checks the destination, connects, then copies both ways until the stream ends.
func (s *wispSession) dial(st *wispStream, info wispConnectInfo) {
	defer func() {
		s.mu.Lock()
		s.slots--
		s.mu.Unlock()
	}()
	ctx, cancel := context.WithTimeout(st.ctx, wispDialTimeout)
	defer cancel()
	addrs, reason := s.h.opts.Policy().destinations(ctx, info.Host, info.Port)
	if reason != 0 {
		if reason == wispCloseBlocked {
			s.h.logger.Debug("[unkernel] guest connection blocked by policy", "host", info.Host, "port", info.Port)
		}
		s.closeStream(st, reason, true)
		return
	}
	var conn net.Conn
	var err error
	var chosen netip.Addr
	for _, a := range addrs {
		if conn, err = s.h.opts.Dial(ctx, netip.AddrPortFrom(a, info.Port).String()); err == nil {
			chosen = a
			break
		}
	}
	if err != nil {
		s.closeStream(st, dialFailure(ctx, err), true)
		return
	}
	cancel()
	var lan wispLANDestination
	if isLANAddr(chosen) {
		host, _, _ := wispHost(info.Host)
		lan = wispLANDestination{addr: chosen, host: host, port: info.Port}
		if !s.h.opts.Policy().allowed(lan.addr, lan.host, lan.port) {
			_ = conn.Close()
			s.closeStream(st, wispCloseBlocked, true)
			return
		}
	}
	if !st.attach(conn, lan) {
		_ = conn.Close() // the guest closed the stream while it dialed
		return
	}
	go s.toGuest(st, conn)
	s.toDestination(st, conn)
}

// dialFailure maps a failed dial to its CLOSE reason. Windows reports a refusal as WSAECONNREFUSED, which is not
// syscall.ECONNREFUSED, hence the text check.
func dialFailure(ctx context.Context, err error) byte {
	var netErr net.Error
	if ctx.Err() != nil || (errors.As(err, &netErr) && netErr.Timeout()) {
		return wispCloseTimeout
	}
	if errors.Is(err, syscall.ECONNREFUSED) || strings.Contains(strings.ToLower(err.Error()), "refused") {
		return wispCloseRefused
	}
	return wispCloseUnreachable
}

// toGuest copies destination bytes to the guest as DATA packets; the WebSocket is the back pressure.
func (s *wispSession) toGuest(st *wispStream, conn net.Conn) {
	buf := make([]byte, wispReadChunk)
	for {
		n, err := conn.Read(buf)
		if n > 0 {
			st.touch()
			if s.write(encodeWispPacket(wispData, st.id, buf[:n])) != nil {
				s.shutdown()
				return
			}
		}
		if err != nil {
			reason := wispCloseNetwork
			if errors.Is(err, io.EOF) {
				reason = wispCloseVoluntary
			}
			s.closeStream(st, reason, true)
			return
		}
	}
}

// toDestination writes the guest's queued DATA to the destination and grants new credit as the queue drains.
func (s *wispSession) toDestination(st *wispStream, conn net.Conn) {
	written := 0
	for {
		select {
		case <-st.done:
			return
		case data := <-st.queue:
			s.release(len(data))
			_ = conn.SetWriteDeadline(time.Now().Add(wispStallTimeout))
			if _, err := conn.Write(data); err != nil {
				reason := wispCloseNetwork
				var netErr net.Error
				if errors.As(err, &netErr) && netErr.Timeout() {
					reason = wispCloseTransfer
				}
				s.closeStream(st, reason, true)
				return
			}
			st.touch()
			written++
			if queued := len(st.queue); written >= wispCredit/2 && queued <= wispCredit/2 {
				written = 0
				if s.write(wispContinuePacket(st.id, uint32(wispCredit-queued))) != nil {
					s.shutdown()
					return
				}
			}
		}
	}
}

func (s *wispSession) data(p wispPacket) {
	if len(p.Payload) == 0 {
		return
	}
	s.mu.Lock()
	st := s.streams[p.Stream]
	if st == nil {
		s.mu.Unlock()
		return // a stream that closed meanwhile
	}
	if s.buffered+len(p.Payload) > wispMaxBuffered {
		s.mu.Unlock()
		s.closeStream(st, wispCloseThrottled, true)
		return
	}
	select {
	case st.queue <- p.Payload:
		s.buffered += len(p.Payload)
		s.mu.Unlock()
		st.touch()
	default:
		s.mu.Unlock()
		s.closeStream(st, wispCloseThrottled, true) // the client ignored its credit
	}
}

// closeStream only ends the current instance of the stream, even if a dial returns after its ID was reused.
func (s *wispSession) closeStream(st *wispStream, reason byte, notify bool) bool {
	if st == nil {
		return false
	}
	s.mu.Lock()
	if s.streams[st.id] != st {
		s.mu.Unlock()
		return false
	}
	delete(s.streams, st.id)
	s.mu.Unlock()
	st.cancel()
	if conn := st.detach(); conn != nil {
		_ = conn.Close()
	}
	close(st.done)
	for drained := false; !drained; {
		select {
		case data := <-st.queue:
			s.release(len(data))
		default:
			drained = true
		}
	}
	if notify {
		_ = s.write(wispClosePacket(st.id, reason))
	}
	return true
}

func (s *wispSession) revokeLANStreams() {
	policy := s.h.opts.Policy()
	var revoked []*wispStream
	s.mu.Lock()
	for _, st := range s.streams {
		st.connMu.Lock()
		lan := st.lan
		st.connMu.Unlock()
		if lan.addr.IsValid() && !policy.allowed(lan.addr, lan.host, lan.port) {
			revoked = append(revoked, st)
		}
	}
	s.mu.Unlock()
	// Close the TCP connections before notifying a potentially slow browser.
	for i := range revoked {
		if !s.closeStream(revoked[i], 0, false) {
			revoked[i] = nil
		}
	}
	for _, st := range revoked {
		if st != nil && s.write(wispClosePacket(st.id, wispCloseBlocked)) != nil {
			s.shutdown()
			return
		}
	}
}

func (s *wispSession) closeIdle(now time.Time) {
	var idle []*wispStream
	s.mu.Lock()
	for _, st := range s.streams {
		if now.Sub(time.Unix(0, st.active.Load())) > wispIdleTimeout {
			idle = append(idle, st)
		}
	}
	s.mu.Unlock()
	for _, st := range idle {
		s.closeStream(st, wispCloseTransfer, true)
	}
}

func (s *wispSession) release(n int) {
	s.mu.Lock()
	s.buffered -= n
	s.mu.Unlock()
}

// write sends one packet; the WebSocket allows one writer at a time.
func (s *wispSession) write(msg []byte) error {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	_ = s.conn.SetWriteDeadline(time.Now().Add(wispWriteTimeout))
	return s.conn.WriteMessage(websocket.BinaryMessage, msg)
}

func (s *wispSession) closeWith(code int, text string) {
	_ = s.conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(code, text), time.Now().Add(time.Second))
	s.shutdown()
}

func (s *wispSession) shutdown() {
	s.closeOnce.Do(func() {
		s.cancel()
		_ = s.conn.Close()
	})
}

// closeAll ends the session: the WebSocket, then every stream and its destination.
func (s *wispSession) closeAll() {
	s.shutdown()
	s.mu.Lock()
	streams := make([]*wispStream, 0, len(s.streams))
	for _, st := range s.streams {
		streams = append(streams, st)
	}
	s.mu.Unlock()
	for _, st := range streams {
		s.closeStream(st, 0, false)
	}
}

func (st *wispStream) touch() { st.active.Store(time.Now().UnixNano()) }

// attach hands the dialed connection to the stream; false when the stream closed meanwhile.
func (st *wispStream) attach(conn net.Conn, lan wispLANDestination) bool {
	st.connMu.Lock()
	defer st.connMu.Unlock()
	select {
	case <-st.ctx.Done():
		return false
	default:
		st.conn = conn
		st.lan = lan
		return true
	}
}

func (st *wispStream) detach() net.Conn {
	st.connMu.Lock()
	defer st.connMu.Unlock()
	conn := st.conn
	st.conn = nil
	return conn
}
