package desktop

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"net"
	"sync/atomic"
	"testing"
	"time"

	"golang.org/x/crypto/ssh"
)

func TestDesktopSSHDialCancelsStalledHandshake(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	accepted := make(chan net.Conn, 1)
	go func() {
		conn, err := listener.Accept()
		if err == nil {
			accepted <- conn
		}
	}()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan error, 1)
	go func() {
		_, err := dialDesktopSSH(ctx, listener.Addr().String(), &ssh.ClientConfig{User: "fixture", HostKeyCallback: ssh.InsecureIgnoreHostKey(), Timeout: 30 * time.Second})
		done <- err
	}()
	select {
	case conn := <-accepted:
		defer conn.Close()
	case <-time.After(time.Second):
		t.Fatal("no connection")
	}
	cancel()
	select {
	case err := <-done:
		if err == nil {
			t.Fatal("cancelled handshake succeeded")
		}
	case <-time.After(time.Second):
		t.Fatal("handshake did not cancel")
	}
}

// The handshake deadline is suspended while the user decides about the host key,
// re-armed afterwards and left alone when x/crypto re-keys the live connection.
func TestDesktopSSHDialDeadlineAroundHostKeyCallback(t *testing.T) {
	const timeout = 500 * time.Millisecond
	s := newSSHShell(t, nil)
	var asked atomic.Int32
	cfg := &ssh.ClientConfig{User: "u", Auth: []ssh.AuthMethod{ssh.Password("p")}, Timeout: timeout,
		Config: ssh.Config{RekeyThreshold: 1024},
		HostKeyCallback: func(string, net.Addr, ssh.PublicKey) error {
			asked.Add(1)
			time.Sleep(2 * timeout)
			return nil
		}}
	client, err := dialDesktopSSH(context.Background(), s.listener.Addr().String(), cfg)
	if err != nil {
		t.Fatalf("late host key answer: %v", err)
	}
	defer client.Close()
	time.Sleep(2 * timeout)
	for i := 0; i < 8; i++ { // enough traffic to force re-keys
		if _, _, err := client.SendRequest("keepalive@fixture", true, make([]byte, 4096)); err != nil {
			t.Fatalf("connection after the handshake: %v", err)
		}
	}
	time.Sleep(2 * timeout)
	if _, _, err := client.SendRequest("keepalive@fixture", true, nil); err != nil {
		t.Fatalf("connection after a re-key: %v", err)
	}
	if asked.Load() != 1 {
		t.Fatalf("host key callback asked %d times", asked.Load())
	}
}

func TestDesktopSSHDialTimesOutOnAStalledServer(t *testing.T) {
	silent, err := net.Listen("tcp", "127.0.0.1:0") // never speaks: stalls before the callback
	if err != nil {
		t.Fatal(err)
	}
	defer silent.Close()

	release := make(chan struct{}) // stalls authentication: after the callback
	_, private, _ := ed25519.GenerateKey(rand.Reader)
	signer, err := ssh.NewSignerFromKey(private)
	if err != nil {
		t.Fatal(err)
	}
	server := &ssh.ServerConfig{PasswordCallback: func(ssh.ConnMetadata, []byte) (*ssh.Permissions, error) {
		<-release
		return nil, nil
	}}
	server.AddHostKey(signer)
	slow, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer slow.Close()
	defer close(release)
	go func() {
		if c, err := slow.Accept(); err == nil {
			defer c.Close()
			_, _, _, _ = ssh.NewServerConn(c, server)
		}
	}()

	for _, address := range []string{silent.Addr().String(), slow.Addr().String()} {
		started := time.Now()
		client, err := dialDesktopSSH(context.Background(), address, &ssh.ClientConfig{User: "u", Timeout: 300 * time.Millisecond,
			Auth: []ssh.AuthMethod{ssh.Password("p")}, HostKeyCallback: ssh.InsecureIgnoreHostKey()})
		if err == nil {
			client.Close()
			t.Fatal("stalled handshake succeeded")
		}
		if time.Since(started) > 3*time.Second {
			t.Fatalf("stalled handshake took %v", time.Since(started))
		}
	}
}
