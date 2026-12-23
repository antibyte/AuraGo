package desktop

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/json"
	"encoding/pem"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/inventory"
	"aurago/internal/remote"

	"github.com/gorilla/websocket"
	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

// sshShell is a local SSH server whose shell is scripted by the test. It accepts
// every password and counts the attempts.
type sshShell struct {
	listener  net.Listener
	hostKey   ssh.PublicKey
	passwords atomic.Int32
}

func newSSHShell(t *testing.T, script func(ssh.Channel)) *sshShell {
	t.Helper()
	_, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	signer, err := ssh.NewSignerFromKey(private)
	if err != nil {
		t.Fatal(err)
	}
	s := &sshShell{hostKey: signer.PublicKey()}
	cfg := &ssh.ServerConfig{PasswordCallback: func(ssh.ConnMetadata, []byte) (*ssh.Permissions, error) {
		s.passwords.Add(1)
		return nil, nil
	}}
	cfg.AddHostKey(signer)
	s.serve(t, cfg, script)
	return s
}

// serve accepts connections with cfg. It runs script for a shell, ends an exec
// at once and offers an in-memory SFTP subsystem.
func (s *sshShell) serve(t *testing.T, cfg *ssh.ServerConfig, script func(ssh.Channel)) {
	t.Helper()
	var err error
	if s.listener, err = net.Listen("tcp", "127.0.0.1:0"); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.listener.Close() })
	go func() {
		for {
			c, err := s.listener.Accept()
			if err != nil {
				return
			}
			go func() {
				defer c.Close()
				server, channels, requests, err := ssh.NewServerConn(c, cfg)
				if err != nil {
					return
				}
				defer server.Close()
				go ssh.DiscardRequests(requests)
				for newChannel := range channels {
					channel, channelRequests, err := newChannel.Accept()
					if err != nil {
						return
					}
					go func() {
						for request := range channelRequests {
							_ = request.Reply(true, nil)
							if request.Type == "shell" && script != nil {
								go script(channel)
							}
							if request.Type == "subsystem" {
								go func() {
									_ = sftp.NewRequestServer(channel, sftp.InMemHandler()).Serve()
									_ = channel.Close()
								}()
							}
						}
					}()
				}
			}()
		}
	}()
}

// terminal stores a device for the shell, serves the proxy and opens it. done is
// closed when the proxy handler has returned.
func (f *filesFixture) terminal(t *testing.T, s *sshShell, options RemoteProxyOptions) (ws *websocket.Conn, done <-chan struct{}) {
	t.Helper()
	if err := inventory.AddDevice(f.db, inventory.DeviceRecord{ID: "term", Name: "term", Type: "server", Protocol: inventory.ProtocolSSH,
		IPAddress: "127.0.0.1", Port: s.listener.Addr().(*net.TCPAddr).Port, Username: "u", VaultSecretID: "files/pw"}); err != nil {
		t.Fatal(err)
	}
	finished := make(chan struct{})
	proxy := HandleSSHProxy(f.db, f.vault, f.logger, options)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer close(finished)
		proxy(w, r)
	}))
	t.Cleanup(server.Close)
	ws, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+"?device_id=term", http.Header{"Origin": {server.URL}})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ws.Close() })
	_ = ws.SetReadDeadline(time.Now().Add(10 * time.Second))
	return ws, finished
}

func (f *filesFixture) trust(t *testing.T, s *sshShell) {
	t.Helper()
	line := knownhosts.Line([]string{s.listener.Addr().String()}, s.hostKey) + "\n"
	if err := os.WriteFile(f.knownHostsPath(), []byte(line), 0o600); err != nil {
		t.Fatal(err)
	}
}

// readUntil reads until a status message of the given type and returns it with
// the terminal output received before it.
func readUntil(t *testing.T, ws *websocket.Conn, messageType string) (sshStatusMessage, []byte) {
	t.Helper()
	var output bytes.Buffer
	for {
		kind, data, err := ws.ReadMessage()
		if err != nil {
			t.Fatalf("waiting for %q: %v (after %d output bytes)", messageType, err, output.Len())
		}
		if kind == websocket.BinaryMessage {
			output.Write(data)
			continue
		}
		var message sshStatusMessage
		if err := json.Unmarshal(data, &message); err != nil {
			t.Fatalf("status message %q: %v", data, err)
		}
		if message.Type != messageType {
			t.Fatalf("waiting for %q, got %s", messageType, data)
		}
		return message, output.Bytes()
	}
}

// expectEnd reads the one "disconnected" message and requires nothing after it.
func expectEnd(t *testing.T, ws *websocket.Conn, code string) []byte {
	t.Helper()
	message, output := readUntil(t, ws, "disconnected")
	if message.Code != code || message.Message == "" || message.LimitMinutes != 0 {
		t.Fatalf("end message = %+v, want code %s", message, code)
	}
	if kind, data, err := ws.ReadMessage(); err == nil {
		t.Fatalf("message after the end: kind %d, %q", kind, data)
	}
	return output
}

func tick(channel ssh.Channel, count int, every time.Duration) {
	for i := 0; i < count; i++ {
		if _, err := channel.Write([]byte("tick\n")); err != nil {
			return
		}
		time.Sleep(every)
	}
}

func TestSSHTerminalEndsWithReason(t *testing.T) {
	t.Run("output alone keeps the session alive, silence ends it", func(t *testing.T) {
		f := newFilesFixture(t)
		s := newSSHShell(t, func(c ssh.Channel) { tick(c, 15, 100*time.Millisecond) })
		f.trust(t, s)
		ws, _ := f.terminal(t, s, RemoteProxyOptions{IdleTimeout: 600 * time.Millisecond})
		readUntil(t, ws, "connected")
		if output := expectEnd(t, ws, "idle_timeout"); bytes.Count(output, []byte("tick")) != 15 {
			t.Fatalf("idle limit cut the output: %q", output)
		}
	})
	t.Run("session limit", func(t *testing.T) {
		f := newFilesFixture(t)
		s := newSSHShell(t, func(c ssh.Channel) { tick(c, 100, 50*time.Millisecond) })
		f.trust(t, s)
		ws, done := f.terminal(t, s, RemoteProxyOptions{MaxSessionDuration: 800 * time.Millisecond})
		readUntil(t, ws, "connected")
		expectEnd(t, ws, "session_limit")
		waitClosed(t, done)
	})
	t.Run("shell exit delivers the last output first", func(t *testing.T) {
		f := newFilesFixture(t)
		big := bytes.Repeat([]byte("x"), 1<<20)
		s := newSSHShell(t, func(c ssh.Channel) {
			_, _ = c.Write(big)
			_, _ = c.Write([]byte("THE-END"))
			_, _ = c.SendRequest("exit-status", false, ssh.Marshal(struct{ Status uint32 }{0}))
			_ = c.Close()
		})
		f.trust(t, s)
		ws, done := f.terminal(t, s, RemoteProxyOptions{})
		readUntil(t, ws, "connected")
		output := expectEnd(t, ws, "session_ended")
		if len(output) != len(big)+7 || !bytes.HasSuffix(output, []byte("THE-END")) {
			t.Fatalf("output before session_ended = %d bytes", len(output))
		}
		waitClosed(t, done)
	})
	t.Run("a vanished browser frees the session", func(t *testing.T) {
		f := newFilesFixture(t)
		s := newSSHShell(t, func(c ssh.Channel) { tick(c, 1000, 20*time.Millisecond) })
		f.trust(t, s)
		// The client never reads again, so it answers no ping.
		_, done := f.terminal(t, s, RemoteProxyOptions{pingInterval: 100 * time.Millisecond})
		waitClosed(t, done)
	})
}

func waitClosed(t *testing.T, done <-chan struct{}) {
	t.Helper()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("the proxy handler did not return")
	}
}

func TestSSHTerminalSurvivesTheHostKeyPrompt(t *testing.T) {
	f := newFilesFixture(t) // no known_hosts yet
	s := newSSHShell(t, func(c ssh.Channel) { _, _ = io.Copy(c, c) })
	ws, _ := f.terminal(t, s, RemoteProxyOptions{hostKeyWait: time.Second})
	readUntil(t, ws, "host_key_prompt")
	if err := ws.WriteMessage(websocket.TextMessage, []byte(`{"type":"host_key_decision","accept":true}`)); err != nil {
		t.Fatal(err)
	}
	readUntil(t, ws, "connected")
	time.Sleep(1200 * time.Millisecond) // past the prompt's read deadline
	if err := ws.WriteMessage(websocket.BinaryMessage, []byte("alive")); err != nil {
		t.Fatal(err)
	}
	if kind, data, err := ws.ReadMessage(); err != nil || kind != websocket.BinaryMessage || string(data) != "alive" {
		t.Fatalf("echo after the prompt = %d %q %v", kind, data, err)
	}
}

func TestSSHUnusableKeyIsNeverSentAsPassword(t *testing.T) {
	f := newFilesFixture(t)
	_, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	block, err := ssh.MarshalPrivateKeyWithPassphrase(private, "", []byte("phrase"))
	if err != nil {
		t.Fatal(err)
	}
	if err := f.vault.WriteSecret("files/pw", string(pem.EncodeToMemory(block))); err != nil {
		t.Fatal(err)
	}
	s := newSSHShell(t, nil)
	f.trust(t, s)
	ws, _ := f.terminal(t, s, RemoteProxyOptions{}) // adds the device "term"
	if message, _ := readUntil(t, ws, "error"); message.Code != remote.CodeSSHKeyUnusable || strings.Contains(message.Message, "BEGIN") {
		t.Fatalf("terminal error = %+v", message)
	}

	w := httptest.NewRecorder()
	HandleSFTPList(f.db, f.vault, f.logger)(w, httptest.NewRequest(http.MethodGet, "/api/desktop/sftp/list?device_id=term&path=.", nil))
	if w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), `"code":"ssh_key_unusable"`) {
		t.Fatalf("files = %d %s", w.Code, w.Body.String())
	}

	agent := &remoteAgentDeps{db: f.db, vault: f.vault, logger: f.logger}
	_, err = agent.connect(t.Context(), "term")
	if fe, ok := err.(*fileAccessError); !ok || fe.Status != http.StatusConflict || fe.Code != remote.CodeSSHKeyUnusable {
		t.Fatalf("agent install connect = %v", err)
	}
	if n := s.passwords.Load(); n != 0 {
		t.Fatalf("the server received %d password attempts", n)
	}
}
