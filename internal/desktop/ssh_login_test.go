package desktop

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/ed25519"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"encoding/pem"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/inventory"
	"aurago/internal/remote"

	"github.com/gorilla/websocket"
	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

// loginServer is an SSH server with a chosen way of signing in. It records
// every secret a client sent.
type loginServer struct {
	sshShell
	mu   sync.Mutex
	sent []string // "method:value"
}

func (s *loginServer) record(method, value string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sent = append(s.sent, method+":"+value)
}

func (s *loginServer) attempts() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return slices.Clone(s.sent)
}

func newSigner(t *testing.T, kind string) ssh.Signer {
	t.Helper()
	var key any
	var err error
	switch kind {
	case "ecdsa":
		key, err = ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	case "rsa":
		key, err = rsa.GenerateKey(rand.Reader, 2048)
	default:
		_, key, err = ed25519.GenerateKey(rand.Reader)
	}
	if err != nil {
		t.Fatal(err)
	}
	signer, err := ssh.NewSignerFromKey(key)
	if err != nil {
		t.Fatal(err)
	}
	return signer
}

// askCode is a keyboard-interactive step that wants one typed value.
func (s *loginServer) askCode(prompt, want string) func(ssh.ConnMetadata, ssh.KeyboardInteractiveChallenge) (*ssh.Permissions, error) {
	return func(_ ssh.ConnMetadata, challenge ssh.KeyboardInteractiveChallenge) (*ssh.Permissions, error) {
		answers, err := challenge("", "Second factor\x1b[31m\nrequired", []string{prompt}, []bool{false})
		if err != nil {
			return nil, err
		}
		s.record("keyboard-interactive", strings.Join(answers, ","))
		if len(answers) != 1 || answers[0] != want {
			return nil, errors.New("denied")
		}
		return nil, nil
	}
}

func (s *loginServer) password(want string) func(ssh.ConnMetadata, []byte) (*ssh.Permissions, error) {
	return func(_ ssh.ConnMetadata, password []byte) (*ssh.Permissions, error) {
		s.record("password", string(password))
		if string(password) != want {
			return nil, errors.New("denied")
		}
		return nil, nil
	}
}

func newLoginServer(t *testing.T, configure func(*loginServer, *ssh.ServerConfig), signers ...ssh.Signer) *loginServer {
	t.Helper()
	if len(signers) == 0 {
		signers = []ssh.Signer{newSigner(t, "ed25519")}
	}
	s := &loginServer{}
	s.hostKey = signers[0].PublicKey()
	cfg := &ssh.ServerConfig{}
	configure(s, cfg)
	for _, signer := range signers {
		cfg.AddHostKey(signer)
	}
	s.serve(t, cfg, func(c ssh.Channel) { _, _ = io.Copy(c, c) })
	return s
}

// terminalFixture is a files fixture whose logger output is kept, and every
// message the terminal sends.
type terminalFixture struct {
	*filesFixture
	logs     *lockedBuffer
	messages bytes.Buffer
}

type lockedBuffer struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (l *lockedBuffer) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.Write(p)
}

func (l *lockedBuffer) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.String()
}

func newTerminalFixture(t *testing.T) *terminalFixture {
	t.Helper()
	f := &terminalFixture{filesFixture: newFilesFixture(t), logs: &lockedBuffer{}}
	f.logger = slog.New(slog.NewTextHandler(f.logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	return f
}

// next reads one status message of any type.
func (f *terminalFixture) next(t *testing.T, ws *websocket.Conn) sshAuthPromptAndStatus {
	t.Helper()
	for {
		kind, data, err := ws.ReadMessage()
		if err != nil {
			t.Fatalf("read: %v (messages %s)", err, f.messages.String())
		}
		if kind != websocket.TextMessage {
			continue
		}
		f.messages.Write(data)
		var message sshAuthPromptAndStatus
		if err := json.Unmarshal(data, &message); err != nil {
			t.Fatalf("message %q: %v", data, err)
		}
		return message
	}
}

type sshAuthPromptAndStatus struct {
	Type, Code, Reason, Message, Host, Username, Instruction string
	KeyType                                                  string `json:"key_type"`
	Prompts                                                  []sshPromptText
}

func (f *terminalFixture) expect(t *testing.T, ws *websocket.Conn, kind, code, reason string) sshAuthPromptAndStatus {
	t.Helper()
	message := f.next(t, ws)
	if message.Type != kind || message.Code != code || message.Reason != reason {
		t.Fatalf("message = %+v, want %s/%s/%s", message, kind, code, reason)
	}
	return message
}

func send(t *testing.T, ws *websocket.Conn, text string) {
	t.Helper()
	if err := ws.WriteMessage(websocket.TextMessage, []byte(text)); err != nil {
		t.Fatal(err)
	}
}

func (f *terminalFixture) noLeak(t *testing.T, secrets ...string) {
	t.Helper()
	for _, secret := range secrets {
		if strings.Contains(f.logs.String(), secret) || strings.Contains(f.messages.String(), secret) {
			t.Fatalf("%q leaked:\nlog %s\nmessages %s", secret, f.logs.String(), f.messages.String())
		}
	}
}

func filesList(f *terminalFixture) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	HandleSFTPList(f.db, f.vault, f.logger)(w, httptest.NewRequest(http.MethodGet, "/api/desktop/sftp/list?device_id=term&path=.", nil))
	return w
}

func TestSSHHostKeyAlgorithmsFollowKnownHosts(t *testing.T) {
	signers := []ssh.Signer{newSigner(t, "ecdsa"), newSigner(t, "ed25519"), newSigner(t, "rsa")}
	configure := func(s *loginServer, cfg *ssh.ServerConfig) { cfg.PasswordCallback = s.password(filesTestPassword) }
	for _, stored := range signers {
		t.Run(stored.PublicKey().Type(), func(t *testing.T) {
			f := newTerminalFixture(t)
			s := newLoginServer(t, configure, signers...)
			f.writeKnownHostsLine(t, s.listener.Addr().String(), stored.PublicKey())
			ws, _ := f.terminal(t, &s.sshShell, RemoteProxyOptions{})
			f.expect(t, ws, "connected", "", "")

			access := SSHAccess{Host: "127.0.0.1", Port: s.listener.Addr().(*net.TCPAddr).Port, Username: "u", Secret: []byte(filesTestPassword)}
			client, err := DialSSH(context.Background(), access, SSHDialOptions{})
			if err != nil {
				t.Fatalf("DialSSH: %v", err)
			}
			client.Close()
		})
	}
	t.Run("a changed key stays changed", func(t *testing.T) {
		f := newTerminalFixture(t)
		s := newLoginServer(t, configure, signers...)
		f.writeKnownHostsLine(t, s.listener.Addr().String(), newSigner(t, "ecdsa").PublicKey())
		ws, _ := f.terminal(t, &s.sshShell, RemoteProxyOptions{})
		f.expect(t, ws, "error", "ssh_host_key_changed", "")
		access := SSHAccess{Host: "127.0.0.1", Port: s.listener.Addr().(*net.TCPAddr).Port, Username: "u", Secret: []byte(filesTestPassword)}
		var hostKey *SSHHostKeyError
		if _, err := DialSSH(context.Background(), access, SSHDialOptions{}); !errors.As(err, &hostKey) || hostKey.Code != SSHHostKeyMismatch {
			t.Fatalf("DialSSH = %v", err)
		}
		if w := filesList(f); w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), `"code":"host_key_changed"`) {
			t.Fatalf("files = %d %s", w.Code, w.Body.String())
		}
		if len(s.attempts()) != 0 {
			t.Fatalf("a secret went to a changed host: %v", s.attempts())
		}
	})
	t.Run("an unknown host shows the Ed25519 key, rejecting it ends", func(t *testing.T) {
		f := newTerminalFixture(t)
		s := newLoginServer(t, configure, signers...)
		ws, _ := f.terminal(t, &s.sshShell, RemoteProxyOptions{})
		if message := f.expect(t, ws, "host_key_prompt", "unknown_host_key", ""); message.KeyType != ssh.KeyAlgoED25519 {
			t.Fatalf("key type %s", message.KeyType)
		}
		send(t, ws, `{"type":"host_key_decision","accept":false}`)
		f.expect(t, ws, "error", "ssh_host_key_rejected", "")
	})
	t.Run("no answer to the host key question", func(t *testing.T) {
		f := newTerminalFixture(t)
		s := newLoginServer(t, configure)
		ws, done := f.terminal(t, &s.sshShell, RemoteProxyOptions{hostKeyWait: 200 * time.Millisecond})
		f.expect(t, ws, "host_key_prompt", "unknown_host_key", "")
		f.expect(t, ws, "disconnected", "auth_timeout", "")
		waitClosed(t, done)
	})
}

func (f *terminalFixture) writeKnownHostsLine(t *testing.T, address string, key ssh.PublicKey) {
	t.Helper()
	if err := os.WriteFile(f.knownHostsPath(), []byte(knownhosts.Line([]string{address}, key)+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
}

func TestSSHStoredPasswordKeyboardInteractive(t *testing.T) {
	t.Run("keyboard-interactive only", func(t *testing.T) {
		f := newTerminalFixture(t)
		s := newLoginServer(t, func(s *loginServer, cfg *ssh.ServerConfig) {
			cfg.KeyboardInteractiveCallback = s.askCode("(u@codehost) Password: ", filesTestPassword)
		})
		f.trust(t, &s.sshShell)
		ws, _ := f.terminal(t, &s.sshShell, RemoteProxyOptions{})
		f.expect(t, ws, "connected", "", "")
		if w := filesList(f); w.Code != http.StatusOK {
			t.Fatalf("files = %d %s", w.Code, w.Body.String())
		}
		f.noLeak(t, filesTestPassword)
	})
	t.Run("a wrong stored password is one attempt", func(t *testing.T) {
		f := newTerminalFixture(t)
		s := newLoginServer(t, func(s *loginServer, cfg *ssh.ServerConfig) {
			cfg.PasswordCallback = s.password("something else")
			cfg.KeyboardInteractiveCallback = s.askCode("Password: ", "something else")
		})
		f.trust(t, &s.sshShell)
		f.addDevice(t, s)
		if w := filesList(f); w.Code != http.StatusBadGateway || !strings.Contains(w.Body.String(), "unable to authenticate") {
			t.Fatalf("files = %d %s", w.Code, w.Body.String())
		}
		if got := s.attempts(); !slices.Equal(got, []string{"password:" + filesTestPassword}) {
			t.Fatalf("attempts = %v", got)
		}
	})
	t.Run("a server without a keyboard-interactive device", func(t *testing.T) {
		f := newTerminalFixture(t)
		s := newLoginServer(t, func(s *loginServer, cfg *ssh.ServerConfig) {
			cfg.KeyboardInteractiveCallback = func(ssh.ConnMetadata, ssh.KeyboardInteractiveChallenge) (*ssh.Permissions, error) {
				return nil, errors.New("no device")
			}
		})
		f.trust(t, &s.sshShell)
		client, err := dialWith(s, filesTestPassword)
		if client != nil || !isSSHAuthFailure(err) {
			t.Fatalf("dial = %v", err)
		}
		ws, _ := f.terminal(t, &s.sshShell, RemoteProxyOptions{})
		f.expect(t, ws, "error", "ssh_auth_failed", "")
	})
}

func dialWith(s *loginServer, password string) (*ssh.Client, error) {
	return DialSSH(context.Background(), SSHAccess{Host: "127.0.0.1", Port: s.listener.Addr().(*net.TCPAddr).Port,
		Username: "u", Secret: []byte(password)}, SSHDialOptions{})
}

// addDevice stores the terminal device without opening a terminal.
func (f *terminalFixture) addDevice(t *testing.T, s *loginServer) {
	t.Helper()
	if err := inventory.AddDevice(f.db, inventory.DeviceRecord{ID: "term", Name: "term", Type: "server", Protocol: inventory.ProtocolSSH,
		IPAddress: "127.0.0.1", Port: s.listener.Addr().(*net.TCPAddr).Port, Username: "u", VaultSecretID: "files/pw"}); err != nil {
		t.Fatal(err)
	}
}

// noStoredPassword adds the terminal device without a secret.
func (f *terminalFixture) noStoredPassword(t *testing.T, s *loginServer, options RemoteProxyOptions) (*websocket.Conn, <-chan struct{}) {
	t.Helper()
	if err := f.vault.WriteSecret("files/pw", ""); err != nil {
		t.Fatal(err)
	}
	return f.terminal(t, &s.sshShell, options)
}

func TestSSHTerminalAsksForThePassword(t *testing.T) {
	const right, wrong = "typed-right-password", "typed-wrong-password"
	configure := func(s *loginServer, cfg *ssh.ServerConfig) {
		cfg.PasswordCallback = s.password(right)
		cfg.MaxAuthTries = 20
	}

	t.Run("after the host key, wrong then right", func(t *testing.T) {
		f := newTerminalFixture(t)
		s := newLoginServer(t, configure)
		ws, _ := f.noStoredPassword(t, s, RemoteProxyOptions{})
		f.expect(t, ws, "host_key_prompt", "unknown_host_key", "")
		send(t, ws, `{"type":"host_key_decision","accept":true}`)
		message := f.expect(t, ws, "auth_prompt", "password", "missing")
		if message.Username != "u" || message.Host != s.listener.Addr().String() || len(message.Prompts) != 1 || message.Prompts[0].Echo {
			t.Fatalf("prompt = %+v", message)
		}
		send(t, ws, `{"type":"resize","cols":10,"rows":10}`) // ignored
		send(t, ws, `{"type":"auth_answer","answers":["`+wrong+`"]}`)
		f.expect(t, ws, "auth_prompt", "password", "rejected")
		send(t, ws, `{"type":"auth_answer","answers":["`+right+`"]}`)
		f.expect(t, ws, "connected", "", "")
		f.noLeak(t, right, wrong)
	})
	t.Run("three questions, then it fails", func(t *testing.T) {
		f := newTerminalFixture(t)
		s := newLoginServer(t, configure)
		f.trust(t, &s.sshShell)
		ws, _ := f.noStoredPassword(t, s, RemoteProxyOptions{})
		for _, reason := range []string{"missing", "rejected", "rejected"} {
			f.expect(t, ws, "auth_prompt", "password", reason)
			send(t, ws, `{"type":"auth_answer","answers":["`+wrong+`"]}`)
		}
		f.expect(t, ws, "error", "ssh_auth_failed", "")
		if got := s.attempts(); len(got) != 3 {
			t.Fatalf("attempts = %v", got)
		}
		f.noLeak(t, wrong)
	})
	t.Run("a rejected stored password", func(t *testing.T) {
		f := newTerminalFixture(t)
		s := newLoginServer(t, configure)
		f.trust(t, &s.sshShell)
		ws, _ := f.terminal(t, &s.sshShell, RemoteProxyOptions{})
		f.expect(t, ws, "auth_prompt", "password", "rejected")
		send(t, ws, `{"type":"auth_answer","answers":["`+right+`"]}`)
		f.expect(t, ws, "connected", "", "")
		f.noLeak(t, right, filesTestPassword)
	})
	t.Run("a rejected stored key", func(t *testing.T) {
		f := newTerminalFixture(t)
		s := newLoginServer(t, func(s *loginServer, cfg *ssh.ServerConfig) {
			configure(s, cfg)
			cfg.PublicKeyCallback = func(ssh.ConnMetadata, ssh.PublicKey) (*ssh.Permissions, error) { return nil, errors.New("denied") }
		})
		f.trust(t, &s.sshShell)
		_, key, err := ed25519.GenerateKey(rand.Reader)
		if err != nil {
			t.Fatal(err)
		}
		block, err := ssh.MarshalPrivateKey(key, "")
		if err != nil {
			t.Fatal(err)
		}
		if err := f.vault.WriteSecret("files/pw", string(pem.EncodeToMemory(block))); err != nil {
			t.Fatal(err)
		}
		ws, _ := f.terminal(t, &s.sshShell, RemoteProxyOptions{})
		f.expect(t, ws, "auth_prompt", "password", "rejected")
		send(t, ws, `{"type":"auth_answer","answers":["`+right+`"]}`)
		f.expect(t, ws, "connected", "", "")
	})
	for name, answer := range map[string]string{
		"cancel":            `{"type":"auth_answer","cancel":true}`,
		"wrong count":       `{"type":"auth_answer","answers":["a","b"]}`,
		"too long":          `{"type":"auth_answer","answers":["` + strings.Repeat("x", sshAnswerLimit+1) + `"]}`,
		"not a string list": `{"type":"auth_answer","answers":"a"}`,
	} {
		t.Run(name, func(t *testing.T) {
			f := newTerminalFixture(t)
			s := newLoginServer(t, func(s *loginServer, cfg *ssh.ServerConfig) {
				cfg.PasswordCallback = s.password(right)
				cfg.KeyboardInteractiveCallback = s.askCode("Password: ", right)
			})
			f.trust(t, &s.sshShell)
			ws, done := f.noStoredPassword(t, s, RemoteProxyOptions{})
			f.expect(t, ws, "auth_prompt", "password", "missing")
			send(t, ws, answer)
			f.expect(t, ws, "disconnected", "auth_cancelled", "")
			waitClosed(t, done)
			if got := s.attempts(); len(got) != 0 {
				t.Fatalf("attempts after cancel = %v", got)
			}
		})
	}
	t.Run("no answer in time", func(t *testing.T) {
		f := newTerminalFixture(t)
		s := newLoginServer(t, configure)
		f.trust(t, &s.sshShell)
		ws, done := f.noStoredPassword(t, s, RemoteProxyOptions{hostKeyWait: 200 * time.Millisecond})
		f.expect(t, ws, "auth_prompt", "password", "missing")
		f.expect(t, ws, "disconnected", "auth_timeout", "")
		waitClosed(t, done)
		if got := s.attempts(); len(got) != 0 {
			t.Fatalf("attempts = %v", got)
		}
	})
	t.Run("the browser closes during the question", func(t *testing.T) {
		f := newTerminalFixture(t)
		s := newLoginServer(t, configure)
		f.trust(t, &s.sshShell)
		ws, done := f.noStoredPassword(t, s, RemoteProxyOptions{})
		f.expect(t, ws, "auth_prompt", "password", "missing")
		_ = ws.Close()
		waitClosed(t, done)
		if got := s.attempts(); len(got) != 0 {
			t.Fatalf("attempts = %v", got)
		}
	})
	t.Run("the answer takes longer than the handshake timeout", func(t *testing.T) {
		s := newLoginServer(t, configure)
		deadline := &sshHandshakeDeadline{}
		config := &ssh.ClientConfig{User: "u", HostKeyCallback: ssh.InsecureIgnoreHostKey(), Timeout: 500 * time.Millisecond}
		if err := remote.SetSSHAuth(config, nil, func(remote.SSHQuestion) ([]string, error) {
			defer deadline.suspend()()
			time.Sleep(time.Second)
			return []string{right}, nil
		}); err != nil {
			t.Fatal(err)
		}
		client, err := dialDesktopSSH(context.Background(), s.listener.Addr().String(), config, deadline)
		if err != nil {
			t.Fatal(err)
		}
		client.Close()
	})
}

func TestSSHSecondStep(t *testing.T) {
	const code = "918273645"
	configure := func(s *loginServer, cfg *ssh.ServerConfig) {
		password := s.password(filesTestPassword)
		cfg.PasswordCallback = func(meta ssh.ConnMetadata, candidate []byte) (*ssh.Permissions, error) {
			if _, err := password(meta, candidate); err != nil {
				return nil, err
			}
			return nil, &ssh.PartialSuccessError{Next: ssh.ServerAuthCallbacks{
				KeyboardInteractiveCallback: s.askCode("Verification code:", code)}}
		}
	}
	f := newTerminalFixture(t)
	s := newLoginServer(t, configure)
	f.trust(t, &s.sshShell)
	ws, _ := f.terminal(t, &s.sshShell, RemoteProxyOptions{})
	message := f.expect(t, ws, "auth_prompt", "question", "next_step")
	if message.Instruction != "Second factor[31m required" || len(message.Prompts) != 1 || message.Prompts[0].Text != "Verification code:" {
		t.Fatalf("prompt = %+v", message)
	}
	send(t, ws, `{"type":"auth_answer","answers":["`+code+`"]}`)
	f.expect(t, ws, "connected", "", "")

	w := filesList(f)
	if w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), `"code":"ssh_interactive_login_required"`) {
		t.Fatalf("files = %d %s", w.Code, w.Body.String())
	}
	if _, err := dialWith(s, filesTestPassword); !errors.Is(err, remote.ErrSSHQuestion) {
		t.Fatalf("DialSSH = %v", err)
	}
	f.noLeak(t, code, filesTestPassword)
}

// A key that was accepted is not reported as refused when a code must follow.
func TestSSHSecondStepAfterTheKey(t *testing.T) {
	const code = "918273645"
	_, key, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	block, err := ssh.MarshalPrivateKey(key, "")
	if err != nil {
		t.Fatal(err)
	}
	f := newTerminalFixture(t)
	s := newLoginServer(t, func(s *loginServer, cfg *ssh.ServerConfig) {
		cfg.PublicKeyCallback = func(ssh.ConnMetadata, ssh.PublicKey) (*ssh.Permissions, error) {
			return nil, &ssh.PartialSuccessError{Next: ssh.ServerAuthCallbacks{
				KeyboardInteractiveCallback: s.askCode("Verification code:", code)}}
		}
	})
	f.trust(t, &s.sshShell)
	if err := f.vault.WriteSecret("files/pw", string(pem.EncodeToMemory(block))); err != nil {
		t.Fatal(err)
	}
	ws, _ := f.terminal(t, &s.sshShell, RemoteProxyOptions{})
	f.expect(t, ws, "auth_prompt", "question", "next_step")
	send(t, ws, `{"type":"auth_answer","answers":["`+code+`"]}`)
	f.expect(t, ws, "connected", "", "")
	if w := filesList(f); w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), `"code":"ssh_interactive_login_required"`) {
		t.Fatalf("files = %d %s", w.Code, w.Body.String())
	}
}

func TestSSHPasswordQuestionRecognition(t *testing.T) {
	for prompt, want := range map[string]bool{
		"Password: ": true, "(dev@code) Password: ": true, "root@tokenhost's password:": true, "Passwort: ": true,
		"Verification code:": false, "One-time password (OATH) for x": false, "OTP: ": false, "Passcode: ": false,
		"Token: ": false, "Enter 2FA value": false, "New password: ": false, "Current password: ": false,
		"Password for u@host:": true, "Mot de passe : ": true, "密码：": true,
		"Verifizierungscode: ": false, "Einmal-Passwort: ": false, "PIN: ": false, "Response: ": false, "": false,
	} {
		t.Run(prompt, func(t *testing.T) {
			asked := false
			config := &ssh.ClientConfig{}
			if err := remote.SetSSHAuth(config, []byte("stored-secret"), func(q remote.SSHQuestion) ([]string, error) {
				asked = true
				return nil, errors.New("stop")
			}); err != nil {
				t.Fatal(err)
			}
			s := newLoginServer(t, func(s *loginServer, cfg *ssh.ServerConfig) {
				cfg.KeyboardInteractiveCallback = s.askCode(prompt, "stored-secret")
			})
			config.User, config.HostKeyCallback = "u", ssh.InsecureIgnoreHostKey()
			client, err := dialDesktopSSH(context.Background(), s.listener.Addr().String(), config)
			if client != nil {
				client.Close()
			}
			if (err == nil) != want || asked == want {
				t.Fatalf("answered automatically = %v, asked = %v, err %v", err == nil, asked, err)
			}
		})
	}
}

func TestSSHTerminalAndFilesErrorCodes(t *testing.T) {
	for _, tc := range []struct {
		name, code string
		files      int // HTTP status of the Files tab with the same code, 0 = not reached
		change     func(t *testing.T, f *terminalFixture, device *inventory.DeviceRecord)
	}{
		{"protocol", "ssh_protocol_mismatch", 0, func(_ *testing.T, _ *terminalFixture, d *inventory.DeviceRecord) { d.Protocol = inventory.ProtocolVNC }},
		{"user name", "ssh_username_missing", http.StatusConflict, func(_ *testing.T, _ *terminalFixture, d *inventory.DeviceRecord) { d.Username = "" }},
		{"vault secret", "ssh_credential_unavailable", http.StatusConflict, func(_ *testing.T, _ *terminalFixture, d *inventory.DeviceRecord) { d.VaultSecretID = "files/none" }},
		{"linked credential", "ssh_credential_unavailable", http.StatusConflict, func(_ *testing.T, _ *terminalFixture, d *inventory.DeviceRecord) { d.CredentialID = "gone" }},
		{"unreachable", "ssh_unreachable", 0, func(t *testing.T, _ *terminalFixture, d *inventory.DeviceRecord) { d.Port = 1 }},
		{"known_hosts", "ssh_known_hosts_unreadable", 0, func(t *testing.T, f *terminalFixture, _ *inventory.DeviceRecord) {
			if err := os.Mkdir(f.knownHostsPath(), 0o700); err != nil {
				t.Fatal(err)
			}
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := newTerminalFixture(t)
			s := newLoginServer(t, func(s *loginServer, cfg *ssh.ServerConfig) { cfg.PasswordCallback = s.password(filesTestPassword) })
			device := inventory.DeviceRecord{ID: "term", Name: "term", Type: "server", Protocol: inventory.ProtocolSSH,
				IPAddress: "127.0.0.1", Port: s.listener.Addr().(*net.TCPAddr).Port, Username: "u", VaultSecretID: "files/pw"}
			tc.change(t, f, &device)
			if err := inventory.AddDevice(f.db, device); err != nil {
				t.Fatal(err)
			}
			server := httptest.NewServer(HandleSSHProxy(f.db, f.vault, f.logger))
			t.Cleanup(server.Close)
			ws, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+"?device_id=term", http.Header{"Origin": {server.URL}})
			if err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = ws.Close() })
			_ = ws.SetReadDeadline(time.Now().Add(20 * time.Second))
			f.expect(t, ws, "error", tc.code, "")
			if tc.files != 0 {
				if w := filesList(f); w.Code != tc.files || !strings.Contains(w.Body.String(), `"code":"`+tc.code+`"`) {
					t.Fatalf("files = %d %s", w.Code, w.Body.String())
				}
			}
		})
	}
	t.Run("unknown device", func(t *testing.T) {
		f := newTerminalFixture(t)
		server := httptest.NewServer(HandleSSHProxy(f.db, f.vault, f.logger))
		t.Cleanup(server.Close)
		ws, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+"?device_id=none", http.Header{"Origin": {server.URL}})
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = ws.Close() })
		f.expect(t, ws, "error", "device_not_found", "")
	})
	t.Run("no stored secret without a user", func(t *testing.T) {
		f := newTerminalFixture(t)
		s := newLoginServer(t, func(s *loginServer, cfg *ssh.ServerConfig) { cfg.PasswordCallback = s.password("x") })
		if err := f.vault.WriteSecret("files/pw", ""); err != nil {
			t.Fatal(err)
		}
		f.addDevice(t, s)
		if w := filesList(f); w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), `"code":"ssh_secret_missing"`) {
			t.Fatalf("files = %d %s", w.Code, w.Body.String())
		}
		agent := &remoteAgentDeps{db: f.db, vault: f.vault, logger: f.logger}
		var fe *fileAccessError
		if _, err := agent.connect(t.Context(), "term"); !errors.As(err, &fe) || fe.Status != http.StatusConflict || fe.Code != "ssh_secret_missing" {
			t.Fatalf("agent install = %v", err)
		}
		if got := s.attempts(); len(got) != 0 {
			t.Fatalf("attempts = %v", got)
		}
	})
}
