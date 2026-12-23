package desktop

import (
	"bytes"
	"context"
	"errors"
	"net"
	"sync"
	"time"

	"golang.org/x/crypto/ssh"
)

// sshHandshakeDeadline bounds the handshake of one connection. It is suspended
// while the user is asked something.
type sshHandshakeDeadline struct {
	mu          sync.Mutex
	conn        net.Conn
	timeout     time.Duration
	established bool
}

// suspend lifts the deadline; the returned function gives the handshake a whole
// new one. Once the session is established both leave the connection alone.
func (d *sshHandshakeDeadline) suspend() func() {
	d.set(false)
	return func() { d.set(true) }
}

func (d *sshHandshakeDeadline) set(armed bool) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.conn == nil || d.established {
		return
	}
	var deadline time.Time
	if armed {
		deadline = time.Now().Add(d.timeout)
	}
	_ = d.conn.SetDeadline(deadline)
}

// dialDesktopSSH connects and signs in. An auth method that waits for the user
// passes the deadline it suspends.
func dialDesktopSSH(ctx context.Context, address string, cfg *ssh.ClientConfig, asking ...*sshHandshakeDeadline) (*ssh.Client, error) {
	timeout := cfg.Timeout
	if timeout <= 0 {
		timeout = 30 * time.Second
	}
	dialer := net.Dialer{Timeout: timeout}
	conn, err := dialer.DialContext(ctx, "tcp", address)
	if err != nil {
		return nil, err
	}
	stop := context.AfterFunc(ctx, func() { _ = conn.Close() })
	defer stop()
	// The handshake deadline protects against a stalled server. It is suspended
	// while the host key callback runs or the user is asked for input.
	// x/crypto calls the host key callback again on every re-key: by then the session is
	// established, the deadline stays untouched and the user is not asked again.
	deadline := &sshHandshakeDeadline{}
	if len(asking) > 0 {
		deadline = asking[0]
	}
	deadline.mu.Lock()
	deadline.conn, deadline.timeout = conn, timeout
	deadline.mu.Unlock()
	var acceptedKey []byte // guarded by deadline.mu
	handshake := *cfg      // the caller's config stays unchanged
	if inner := cfg.HostKeyCallback; inner != nil {
		handshake.HostKeyCallback = func(hostname string, remoteAddr net.Addr, key ssh.PublicKey) error {
			deadline.mu.Lock()
			rekey, accepted := deadline.established, acceptedKey
			deadline.mu.Unlock()
			if rekey {
				if !bytes.Equal(accepted, key.Marshal()) {
					return errors.New("SSH host key changed during the session")
				}
				return nil
			}
			defer deadline.suspend()()
			if err := inner(hostname, remoteAddr, key); err != nil {
				return err
			}
			deadline.mu.Lock()
			acceptedKey = key.Marshal()
			deadline.mu.Unlock()
			return nil
		}
	}
	deadline.set(true)
	clientConn, channels, requests, err := ssh.NewClientConn(conn, address, &handshake)
	if err != nil {
		conn.Close()
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		clientConn.Close()
		return nil, err
	}
	deadline.mu.Lock()
	deadline.established = true
	_ = conn.SetDeadline(time.Time{})
	deadline.mu.Unlock()
	return ssh.NewClient(clientConn, channels, requests), nil
}
