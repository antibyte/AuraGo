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

func dialDesktopSSH(ctx context.Context, address string, cfg *ssh.ClientConfig) (*ssh.Client, error) {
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
	// while the host key callback runs, because that one may wait for the user.
	// x/crypto calls the callback again on every re-key: by then the session is
	// established, the deadline stays untouched and the user is not asked again.
	var (
		mu          sync.Mutex
		established bool
		acceptedKey []byte
	)
	setHandshakeDeadline := func(deadline time.Time) {
		mu.Lock()
		defer mu.Unlock()
		if !established {
			_ = conn.SetDeadline(deadline)
		}
	}
	handshake := *cfg // the caller's config stays unchanged
	if inner := cfg.HostKeyCallback; inner != nil {
		handshake.HostKeyCallback = func(hostname string, remoteAddr net.Addr, key ssh.PublicKey) error {
			mu.Lock()
			rekey, accepted := established, acceptedKey
			mu.Unlock()
			if rekey {
				if !bytes.Equal(accepted, key.Marshal()) {
					return errors.New("SSH host key changed during the session")
				}
				return nil
			}
			setHandshakeDeadline(time.Time{})
			defer func() { setHandshakeDeadline(time.Now().Add(timeout)) }()
			if err := inner(hostname, remoteAddr, key); err != nil {
				return err
			}
			mu.Lock()
			acceptedKey = key.Marshal()
			mu.Unlock()
			return nil
		}
	}
	setHandshakeDeadline(time.Now().Add(timeout))
	clientConn, channels, requests, err := ssh.NewClientConn(conn, address, &handshake)
	if err != nil {
		conn.Close()
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		clientConn.Close()
		return nil, err
	}
	mu.Lock()
	established = true
	_ = conn.SetDeadline(time.Time{})
	mu.Unlock()
	return ssh.NewClient(clientConn, channels, requests), nil
}
