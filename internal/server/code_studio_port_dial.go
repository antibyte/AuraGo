package server

import (
	"context"
	"errors"
	"net"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"
)

// The connections of a grant to the server of its workspace. An SSH host can stop answering
// at any point, so whoever waits for one leaves with his own context, and everything that
// ends a connection returns at once.

// How long somebody waits for a host. The reason that a tunnel gives itself comes first.
var (
	codeStudioPortLookupWait = 10 * time.Second
	codeStudioPortDialWait   = codeStudioTunnelStart + time.Second
)

// codeStudioPortTarget is where a grant dials. It is replaced, never changed.
type codeStudioPortTarget struct {
	backend codeStudioProcessBackend
	hosts   []string
	checked time.Time
}

// newCodeStudioPortTarget: in the container every address belongs to the workspace, so a
// server that comes back on another one is found without a look.
func newCodeStudioPortTarget(b codeStudioProcessBackend, port codeStudioPort) *codeStudioPortTarget {
	target := &codeStudioPortTarget{backend: b, hosts: slices.Clone(port.Hosts), checked: time.Now()}
	if _, local := b.(*codeStudioLocalBackend); local {
		for _, host := range codeStudioLoopbackHosts {
			if !slices.Contains(target.hosts, host) {
				target.hosts = append(target.hosts, host)
			}
		}
	}
	return target
}

// codeStudioPortLookup is one look at the ports of a host, for all who need it meanwhile.
type codeStudioPortLookup struct {
	ctx    context.Context // ends the wait, even when the look itself goes on
	done   chan struct{}
	target *codeStudioPortTarget
	err    error
}

var errCodeStudioPortHostSilent = &codeStudioRemoteError{Status: http.StatusGatewayTimeout, Code: "port_timeout",
	Message: "The server did not answer in time."}

// current returns where to dial. What belongs to the workspace of an SSH host is looked up
// again when that is older than maxAge; in the container everything belongs to it.
func (g *codeStudioPortGrant) current(ctx context.Context, maxAge time.Duration) (*codeStudioPortTarget, error) {
	target := g.target.Load()
	if g.workspace == codeStudioLocalWorkspaceID || time.Since(target.checked) <= maxAge {
		return target, nil
	}
	look := g.look()
	select {
	case <-look.done:
	case <-look.ctx.Done():
	case <-ctx.Done():
	}
	select {
	case <-look.done:
		return look.target, look.err
	default:
	}
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	return nil, errCodeStudioPortHostSilent
}

// look joins the look that is under way or starts one. One that got stuck stays the only
// one, so a silent host costs a grant a single goroutine, however often its page asks.
func (g *codeStudioPortGrant) look() *codeStudioPortLookup {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.lookup != nil {
		return g.lookup
	}
	ctx, cancel := context.WithTimeout(g.ctx, codeStudioPortLookupWait)
	look := &codeStudioPortLookup{ctx: ctx, done: make(chan struct{})}
	g.lookup = look
	go func() {
		defer cancel()
		if look.target, look.err = g.find(ctx); look.err == nil {
			g.target.Store(look.target)
		}
		g.mu.Lock()
		g.lookup = nil
		g.mu.Unlock()
		close(look.done)
	}()
	return look
}

func (g *codeStudioPortGrant) find(ctx context.Context) (*codeStudioPortTarget, error) {
	b, err := g.studio.codeStudioBackendByID(ctx, g.workspace) // it can be removed meanwhile
	if err != nil {
		return nil, err
	}
	processes, err := codeStudioProcessesOf(b)
	if err != nil {
		return nil, err
	}
	port, err := findCodeStudioPort(ctx, processes, g.port)
	if err != nil {
		return nil, err
	}
	return newCodeStudioPortTarget(processes, port), nil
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
	dialCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	defer context.AfterFunc(g.ctx, cancel)()
	target, err := g.current(dialCtx, codeStudioPortRecheck) // before the slot: others need those
	if err != nil {
		return nil, g.dialError(err)
	}
	freeSlot, err := g.server.codeStudioPorts.takeSlot(dialCtx)
	if err != nil {
		return nil, g.dialError(err)
	}
	held, done, err := g.server.beginCodeStudioProcesses(target.backend, codeStudioPortLifetime)
	if err != nil {
		freeSlot()
		return nil, err
	}
	release := sync.OnceFunc(func() { done(); freeSlot() })
	defer context.AfterFunc(held, cancel)()
	conn, err := dialCodeStudioPort(dialCtx, target, g.port)
	var refused *codeStudioRemoteError
	if errors.As(err, &refused) && refused.Code == "port_refused" {
		// A server that was started again can listen on another address.
		if now, _ := g.current(dialCtx, time.Second); now != nil && !slices.Equal(now.hosts, target.hosts) {
			conn, err = dialCodeStudioPort(dialCtx, now, g.port)
		}
	}
	if err != nil {
		release()
		return nil, g.dialError(err)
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

func (g *codeStudioPortGrant) dialError(err error) error {
	switch {
	case g.ctx.Err() != nil:
		return errCodeStudioPortRevoked
	case errors.Is(err, context.DeadlineExceeded):
		return errCodeStudioPortHostSilent
	}
	return err
}

// dialCodeStudioPort leaves with ctx or after codeStudioPortDialWait, whatever the host does.
// What comes too late is closed.
func dialCodeStudioPort(ctx context.Context, target *codeStudioPortTarget, port int) (net.Conn, error) {
	ctx, cancel := context.WithTimeout(ctx, codeStudioPortDialWait)
	defer cancel()
	type answer struct {
		conn net.Conn
		err  error
	}
	answers := make(chan answer, 1)
	go func() {
		conn, err := target.backend.DialPort(ctx, port, target.hosts...)
		answers <- answer{conn, err}
	}()
	select {
	case got := <-answers:
		return got.conn, got.err
	case <-ctx.Done():
		go func() {
			if late := <-answers; late.err == nil {
				_ = late.conn.Close()
			}
		}()
		return nil, ctx.Err()
	}
}

var errCodeStudioPortRevoked = &codeStudioRemoteError{Status: http.StatusForbidden, Code: "port_expired",
	Message: "The access to this port has ended. Open it again from Code Studio."}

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

// Close returns at once. The tunnel tells its host about the end, and http.Transport holds
// locks while it closes a connection.
func (c *codeStudioPortConn) Close() error {
	c.once.Do(func() {
		close(c.closed)
		go func() {
			_ = c.Conn.Close()
			if tunnel, ok := c.Conn.(*codeStudioTunnelConn); ok {
				<-tunnel.gone
			}
			c.released()
		}()
	})
	return nil
}
