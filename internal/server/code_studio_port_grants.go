package server

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net"
	"net/http"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// Who may reach a port of a workspace. A grant is a capability for one port, bound to the
// session that opened it. It ends with that session, and its connections end with it.

const (
	codeStudioPortLifetime = 12 * time.Hour
	codeStudioPortGrants   = 64
	codeStudioPortTunnels  = 64 // of all grants together
	codeStudioPortWatch    = 250 * time.Millisecond
	// codeStudioPortRecheck: on an SSH host, a port can go from the workspace to somebody else.
	codeStudioPortRecheck  = 10 * time.Second
	codeStudioPortSlotWait = 5 * time.Second
)

// The three ways to a port, see codeStudioPortMiddleware.
const (
	codeStudioPortGateway   = "gateway"
	codeStudioPortLocalhost = "localhost"
	codeStudioPortPath      = "path"
)

// codeStudioPortUser is who opened a port. open stands for everybody: login was off.
type codeStudioPortUser struct {
	authorization, session string
	open                   bool
}

// same reports whether u and other are one login; its cookie is renewed from time to time.
func (u *codeStudioPortUser) same(other *codeStudioPortUser) bool {
	return u.authorization == other.authorization && u.open == other.open && sessionNonce(u.session) == sessionNonce(other.session)
}

type codeStudioPortGrant struct {
	server    *Server
	mode      string
	user      atomic.Pointer[codeStudioPortUser]
	studio    codeStudioHandlers
	workspace string
	container string // of the local workspace; another container is another workspace
	port      int
	site      string // what the address of the page depends on: the preview host or the port of AuraGo
	origin    string // of the page; "" in path mode, where it has none
	key       [32]byte
	transport *http.Transport

	ctx      context.Context // ends when the grant is revoked
	cancel   context.CancelFunc
	requests atomic.Int32
	tunnels  atomic.Int32
	used     atomic.Int64
	expires  atomic.Int64
	checking atomic.Bool

	mu      sync.Mutex // guards what a dial needs; held during a check, so parallel dials share it
	backend codeStudioProcessBackend
	hosts   []string
	checked time.Time
}

// codeStudioPortRegistry holds the grants by the SHA-256 of their token.
type codeStudioPortRegistry struct {
	mu       sync.Mutex
	grants   map[[32]byte]*codeStudioPortGrant
	watching bool
	slotOnce sync.Once
	slots    chan struct{}
}

func newCodeStudioPortToken(size int) (string, [32]byte, error) {
	raw := make([]byte, size)
	if _, err := rand.Read(raw); err != nil {
		return "", [32]byte{}, err
	}
	token := hex.EncodeToString(raw)
	return token, sha256.Sum256([]byte(token)), nil
}

func (s *Server) codeStudioPortUserOf(r *http.Request) *codeStudioPortUser {
	if authorization := r.Header.Get("Authorization"); authorization != "" {
		if _, bearer := bearerCredential(authorization); bearer {
			return &codeStudioPortUser{authorization: authorization}
		}
	}
	s.CfgMu.RLock()
	open := s.Cfg != nil && !s.Cfg.Auth.Enabled
	s.CfgMu.RUnlock()
	user := &codeStudioPortUser{open: open}
	if cookie, err := r.Cookie(sessionCookieName); err == nil && !open {
		user.session = cookie.Value
	}
	return user
}

// codeStudioPortAllowed reports whether the user of g may still use it. It is asked for
// every request and, while connections are open, four times a second.
func (s *Server) codeStudioPortAllowed(g *codeStudioPortGrant) bool {
	if g.ctx.Err() != nil || time.Now().UnixNano() >= g.expires.Load() {
		return false
	}
	remote := g.workspace != codeStudioLocalWorkspaceID
	s.CfgMu.RLock()
	cfg := s.Cfg
	if cfg == nil || !cfg.VirtualDesktop.Enabled || cfg.VirtualDesktop.ReadOnly || !cfg.VirtualDesktop.CodeStudio.Enabled ||
		(!remote && (!cfg.Docker.Enabled || cfg.Docker.ReadOnly)) {
		s.CfgMu.RUnlock()
		return false
	}
	login, secret := cfg.Auth.Enabled, cfg.Auth.SessionSecret
	s.CfgMu.RUnlock()
	user := g.user.Load()
	if token, bearer := bearerCredential(user.authorization); bearer {
		scope := desktopScopeWrite
		if remote {
			scope = desktopScopeAdmin
		}
		return desktopTokenHasScope(s, token, scope)
	}
	if !login {
		return user.open
	}
	return user.session != "" && validateSessionValue(secret, user.session)
}

// issueCodeStudioPort creates a grant for g, or prolongs the one the same user has for the
// same port. The page then keeps its origin, and with it its storage. The token of the
// path mode is not kept, so that mode always gets a new one.
func (s *Server) issueCodeStudioPort(g *codeStudioPortGrant, port codeStudioPort) (*codeStudioPortGrant, string, error) {
	expires := time.Now().Add(codeStudioPortLifetime).UnixNano()
	registry := &s.codeStudioPorts
	registry.mu.Lock()
	defer registry.mu.Unlock()
	for key, existing := range registry.grants {
		if !s.codeStudioPortAllowed(existing) {
			registry.dropLocked(key)
			continue
		}
		if g.mode != codeStudioPortPath && existing.mode == g.mode && existing.site == g.site && existing.workspace == g.workspace &&
			existing.container == g.container && existing.port == g.port && existing.user.Load().same(g.user.Load()) {
			existing.user.Store(g.user.Load())
			existing.expires.Store(expires)
			existing.found(port)
			return existing, "", nil
		}
	}
	if len(registry.grants) >= codeStudioPortGrants && !registry.dropIdleLocked() {
		return nil, "", &codeStudioRemoteError{Status: http.StatusTooManyRequests, Code: "ports_too_many", Message: "Too many ports are open. Close one and try again."}
	}
	size := 32
	if g.mode == codeStudioPortLocalhost {
		size = 16 // a host label has room for 63 characters
	}
	token, key, err := newCodeStudioPortToken(size)
	if err != nil {
		return nil, "", err
	}
	if g.mode == codeStudioPortLocalhost {
		g.origin = "http://" + codeStudioPortHostPrefix + token + ".localhost:" + g.site
	}
	parent := s.integrationCtx
	if parent == nil {
		parent = context.Background()
	}
	g.server, g.key = s, key
	g.ctx, g.cancel = context.WithCancel(parent)
	g.expires.Store(expires)
	g.used.Store(time.Now().UnixNano())
	g.found(port)
	g.transport = &http.Transport{
		DialContext:           func(ctx context.Context, _, _ string) (net.Conn, error) { return g.dial(ctx) },
		MaxConnsPerHost:       16,
		MaxIdleConnsPerHost:   8,
		IdleConnTimeout:       time.Minute,
		ResponseHeaderTimeout: 2 * time.Minute,
		ExpectContinueTimeout: time.Second,
		DisableCompression:    true, // the answer passes as the server encoded it
		WriteBufferSize:       32 << 10,
		ReadBufferSize:        32 << 10,
	}
	if registry.grants == nil {
		registry.grants = map[[32]byte]*codeStudioPortGrant{}
	}
	registry.grants[key] = g
	if !registry.watching {
		registry.watching = true
		go s.watchCodeStudioPorts()
	}
	return g, token, nil
}

func (g *codeStudioPortGrant) found(port codeStudioPort) {
	g.mu.Lock()
	g.hosts, g.checked = port.Hosts, time.Now()
	g.mu.Unlock()
}

func (g *codeStudioPortGrant) revoke() {
	g.server.codeStudioPorts.mu.Lock()
	defer g.server.codeStudioPorts.mu.Unlock()
	g.server.codeStudioPorts.dropLocked(g.key)
}

func (r *codeStudioPortRegistry) dropLocked(key [32]byte) {
	if g := r.grants[key]; g != nil {
		delete(r.grants, key)
		g.cancel() // closes the connections, see dial
		g.transport.CloseIdleConnections()
	}
}

// dropIdleLocked makes room by ending the grant that was not used for the longest time.
func (r *codeStudioPortRegistry) dropIdleLocked() bool {
	var oldest *codeStudioPortGrant
	for _, g := range r.grants {
		if g.requests.Load() == 0 && (oldest == nil || g.used.Load() < oldest.used.Load()) {
			oldest = g
		}
	}
	if oldest == nil {
		return false
	}
	r.dropLocked(oldest.key)
	return true
}

func (r *codeStudioPortRegistry) find(token string) *codeStudioPortGrant {
	key := sha256.Sum256([]byte(token))
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.grants[key]
}

func (r *codeStudioPortRegistry) all() []*codeStudioPortGrant {
	r.mu.Lock()
	defer r.mu.Unlock()
	grants := make([]*codeStudioPortGrant, 0, len(r.grants))
	for _, g := range r.grants {
		grants = append(grants, g)
	}
	return grants
}

// watchCodeStudioPorts ends grants whose user lost the right to them. It runs while there
// are grants.
func (s *Server) watchCodeStudioPorts() {
	ticker := time.NewTicker(codeStudioPortWatch)
	defer ticker.Stop()
	registry := &s.codeStudioPorts
	for range ticker.C {
		for _, g := range registry.all() {
			if !s.codeStudioPortAllowed(g) {
				g.revoke()
				continue
			}
			if g.tunnels.Load() > 0 && !g.checking.Swap(true) {
				go func() { // the container service can be busy for seconds
					defer g.checking.Store(false)
					if g.containerReplaced() {
						g.revoke()
					}
				}()
			}
		}
		registry.mu.Lock()
		if len(registry.grants) == 0 {
			registry.watching = false
			registry.mu.Unlock()
			return
		}
		registry.mu.Unlock()
	}
}

func (g *codeStudioPortGrant) containerReplaced() bool {
	g.mu.Lock()
	backend := g.backend
	g.mu.Unlock()
	b, ok := backend.(*codeStudioLocalBackend)
	if !ok || b.container == nil || !b.container.IsRunning() {
		return false // a stopped one can start again; its programs have ended anyway
	}
	id, err := b.container.ContainerID(g.ctx)
	return err == nil && id != b.containerID
}

// takeSlot counts a tunnel. When all are taken, those that only wait for a next request
// make room.
func (r *codeStudioPortRegistry) takeSlot(ctx context.Context) (release func(), err error) {
	r.slotOnce.Do(func() { r.slots = make(chan struct{}, codeStudioPortTunnels) })
	release = sync.OnceFunc(func() { <-r.slots })
	select {
	case r.slots <- struct{}{}:
		return release, nil
	default:
	}
	for _, g := range r.all() {
		g.transport.CloseIdleConnections()
	}
	wait := time.NewTimer(codeStudioPortSlotWait)
	defer wait.Stop()
	select {
	case r.slots <- struct{}{}:
		return release, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-wait.C:
		return nil, &codeStudioRemoteError{Status: http.StatusServiceUnavailable, Code: "ports_busy",
			Message: "Too many connections to ports of workspaces are open."}
	}
}

// dial opens a connection to the server of the workspace. It keeps the container from its
// idle stop but never starts one, and it ends with the grant, with the right to run
// programs and with the Docker admission.
func (g *codeStudioPortGrant) dial(ctx context.Context) (net.Conn, error) {
	if g.ctx.Err() != nil {
		return nil, errCodeStudioPortRevoked
	}
	freeSlot, err := g.server.codeStudioPorts.takeSlot(ctx)
	if err != nil {
		return nil, err
	}
	backend, hosts, err := g.target(ctx, codeStudioPortRecheck)
	if err != nil {
		freeSlot()
		return nil, err
	}
	held, done, err := g.server.beginCodeStudioProcesses(backend, codeStudioPortLifetime)
	if err != nil {
		freeSlot()
		return nil, err
	}
	release := sync.OnceFunc(func() { done(); freeSlot() })
	dialCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	for _, end := range []context.Context{held, g.ctx} {
		defer context.AfterFunc(end, cancel)()
	}
	conn, err := backend.DialPort(dialCtx, g.port, hosts...)
	var refused *codeStudioRemoteError
	if errors.As(err, &refused) && refused.Code == "port_refused" {
		// A server that was started again can listen on another address.
		var now []string
		if backend, now, _ = g.target(ctx, time.Second); backend != nil && !slices.Equal(now, hosts) {
			conn, err = backend.DialPort(dialCtx, g.port, now...)
		}
	}
	if err != nil {
		release()
		if g.ctx.Err() != nil {
			err = errCodeStudioPortRevoked
		}
		return nil, err
	}
	g.tunnels.Add(1)
	tunnel := &codeStudioPortConn{Conn: conn, closed: make(chan struct{}), released: func() { g.tunnels.Add(-1); release() }}
	go func() {
		select {
		case <-held.Done():
		case <-g.ctx.Done():
		case <-tunnel.closed:
		}
		_ = tunnel.Close()
	}()
	return tunnel, nil
}

var errCodeStudioPortRevoked = &codeStudioRemoteError{Status: http.StatusForbidden, Code: "port_expired",
	Message: "The access to this port has ended. Open it again from Code Studio."}

// target returns where to dial. What belongs to the workspace of an SSH host is looked up
// again when that is older than maxAge; in the container everything belongs to it.
func (g *codeStudioPortGrant) target(ctx context.Context, maxAge time.Duration) (codeStudioProcessBackend, []string, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.workspace == codeStudioLocalWorkspaceID {
		hosts := slices.Clone(g.hosts)
		for _, host := range codeStudioLoopbackHosts {
			if !slices.Contains(hosts, host) {
				hosts = append(hosts, host)
			}
		}
		return g.backend, hosts, nil
	}
	if time.Since(g.checked) <= maxAge {
		return g.backend, g.hosts, nil
	}
	b, err := g.studio.codeStudioBackendByID(ctx, g.workspace) // it can be removed meanwhile
	if err != nil {
		return nil, nil, err
	}
	processes, err := codeStudioProcessesOf(b)
	if err != nil {
		return nil, nil, err
	}
	port, err := findCodeStudioPort(ctx, processes, g.port)
	if err != nil {
		return nil, nil, err
	}
	g.backend, g.hosts, g.checked = processes, port.Hosts, time.Now()
	return g.backend, g.hosts, nil
}

// findCodeStudioPort looks for a port that is offered and takes local connections.
func findCodeStudioPort(ctx context.Context, b codeStudioProcessBackend, number int) (codeStudioPort, error) {
	ports, err := b.ListenPorts(ctx)
	if err != nil {
		return codeStudioPort{}, err
	}
	at := slices.IndexFunc(ports, func(p codeStudioPort) bool { return p.Port == number && !p.Internal })
	if at < 0 {
		return codeStudioPort{}, &codeStudioRemoteError{Status: http.StatusConflict, Code: "port_not_listening",
			Message: "No program of this workspace listens on this port."}
	}
	if len(ports[at].Hosts) == 0 {
		return codeStudioPort{}, &codeStudioRemoteError{Status: http.StatusConflict, Code: "port_not_loopback",
			Message: "This server listens on " + strings.Join(ports[at].Addresses, ", ") + " only. Let it listen on localhost."}
	}
	return ports[at], nil
}

// codeStudioPortConn gives back what its tunnel holds when nothing of the tunnel is left.
type codeStudioPortConn struct {
	net.Conn
	released func()
	closed   chan struct{}
	once     sync.Once
}

func (c *codeStudioPortConn) CloseWrite() error {
	if closer, ok := c.Conn.(interface{ CloseWrite() error }); ok {
		return closer.CloseWrite()
	}
	return errors.New("this connection has no half-close")
}

func (c *codeStudioPortConn) Close() error {
	err := net.ErrClosed
	c.once.Do(func() {
		close(c.closed)
		err = c.Conn.Close()
		if tunnel, ok := c.Conn.(*codeStudioTunnelConn); ok {
			go func() { <-tunnel.gone; c.released() }()
			return
		}
		c.released()
	})
	return err
}
