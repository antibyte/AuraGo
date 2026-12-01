package desktop

import (
	"bufio"
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"aurago/internal/inventory"
	"aurago/internal/remote"
	"aurago/internal/security"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

const (
	agentTestTempDir  = "/tmp/aurago-remote.AbCdEf12"
	agentTestSudoPass = "sudo-pass-9f3k"
	agentTestToken    = "remote_tok_0123456789"
)

// fakeLinuxHost is an in-process SSH server that behaves like a non-root Linux
// host whose sudo needs a password, with an in-memory SFTP subsystem.
type fakeLinuxHost struct {
	handlers sftp.Handlers
	mu       sync.Mutex
	commands []string
	uploaded []byte
}

func (h *fakeLinuxHost) recordCommand(c string) {
	h.mu.Lock()
	h.commands = append(h.commands, c)
	h.mu.Unlock()
}

func (h *fakeLinuxHost) mkdir(p string) {
	_ = h.handlers.FileCmd.Filecmd(sftp.NewRequest("Mkdir", p))
}

func (h *fakeLinuxHost) stat(p string) (os.FileInfo, bool) {
	l, err := h.handlers.FileList.Filelist(sftp.NewRequest("Stat", p))
	if err != nil {
		return nil, false
	}
	infos := make([]os.FileInfo, 1)
	n, _ := l.ListAt(infos, 0)
	if n == 0 {
		return nil, false
	}
	return infos[0], true
}

func (h *fakeLinuxHost) exists(p string) bool {
	_, ok := h.stat(p)
	return ok
}

func (h *fakeLinuxHost) read(p string) []byte {
	info, ok := h.stat(p)
	if !ok {
		return nil
	}
	req := sftp.NewRequest("Get", p)
	req.Flags = 1 // SSH_FXF_READ
	r, err := h.handlers.FileGet.Fileread(req)
	if err != nil {
		return nil
	}
	data := make([]byte, info.Size())
	_, _ = r.ReadAt(data, 0)
	return data
}

// run answers one exec request and returns the exit status.
func (h *fakeLinuxHost) run(cmd string, stdin string) (string, uint32) {
	h.recordCommand(cmd)
	firstLine, _, _ := strings.Cut(stdin, "\n")
	installCmd := "sudo -S -p '' '" + agentTestTempDir + "/aurago-remote' --install"
	switch {
	case cmd == "uname -s; uname -m; id -u":
		return "Linux\nx86_64\n1000\n", 0
	case strings.HasPrefix(cmd, "sh -c "):
		return "passwd\n", 0
	case cmd == "sudo -S -p '' -v":
		if firstLine == agentTestSudoPass {
			return "", 0
		}
		return "Sorry, try again.\n", 1
	case strings.HasPrefix(cmd, "mktemp -d"):
		h.mkdir(agentTestTempDir)
		return agentTestTempDir + "\n", 0
	case cmd == installCmd:
		if firstLine != agentTestSudoPass {
			return "sudo: 1 incorrect password attempt\n", 1
		}
		h.mu.Lock()
		h.uploaded = h.read(agentTestTempDir + "/aurago-remote")
		h.mu.Unlock()
		return "installing as root, sudo saw " + firstLine + " and " + agentTestToken + "\n", 0
	}
	return "unexpected command\n", 127
}

func startFakeLinuxHost(t *testing.T, username, password string) (*fakeLinuxHost, net.Listener) {
	t.Helper()
	_, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	signer, err := ssh.NewSignerFromKey(priv)
	if err != nil {
		t.Fatal(err)
	}
	config := &ssh.ServerConfig{PasswordCallback: func(c ssh.ConnMetadata, pw []byte) (*ssh.Permissions, error) {
		if c.User() != username || string(pw) != password {
			return nil, fmt.Errorf("denied")
		}
		return nil, nil
	}}
	config.AddHostKey(signer)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	host := &fakeLinuxHost{handlers: sftp.InMemHandler()}
	host.mkdir("/tmp")
	var wg sync.WaitGroup
	done := make(chan struct{})
	go func() {
		defer close(done)
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			wg.Add(1)
			go func() {
				defer wg.Done()
				host.serve(conn, config)
			}()
		}
	}()
	t.Cleanup(func() {
		_ = listener.Close()
		<-done
		wg.Wait()
	})
	return host, listener
}

func (h *fakeLinuxHost) serve(conn net.Conn, config *ssh.ServerConfig) {
	defer conn.Close()
	sconn, channels, requests, err := ssh.NewServerConn(conn, config)
	if err != nil {
		return
	}
	defer sconn.Close()
	go ssh.DiscardRequests(requests)
	var sessions sync.WaitGroup
	defer sessions.Wait()
	for nc := range channels {
		if nc.ChannelType() != "session" {
			_ = nc.Reject(ssh.UnknownChannelType, "session only")
			continue
		}
		ch, reqs, err := nc.Accept()
		if err != nil {
			return
		}
		sessions.Add(1)
		go func() {
			defer sessions.Done()
			for req := range reqs {
				switch req.Type {
				case "exec":
					var p struct{ Command string }
					_ = ssh.Unmarshal(req.Payload, &p)
					_ = req.Reply(true, nil)
					stdin, _ := io.ReadAll(bufio.NewReader(ch))
					out, status := h.run(p.Command, string(stdin))
					_, _ = io.WriteString(ch, out)
					_, _ = ch.SendRequest("exit-status", false, ssh.Marshal(struct{ Status uint32 }{status}))
					_ = ch.Close()
					return
				case "subsystem":
					_ = req.Reply(true, nil)
					srv := sftp.NewRequestServer(ch, h.handlers)
					_ = srv.Serve()
					_ = srv.Close()
					return
				default:
					_ = req.Reply(false, nil)
				}
			}
		}()
	}
}

type agentHooks struct {
	mu          sync.Mutex
	personalize int
	discarded   []string
	audits      []string
}

func (a *agentHooks) options(binary []byte) RemoteAgentInstallOptions {
	return RemoteAgentInstallOptions{
		Enabled:         func() bool { return true },
		SupervisorURL:   func(*http.Request) (string, error) { return "wss://aura.example/api/remote/ws", nil },
		BinaryAvailable: func(goos, goarch string) bool { return goos == "linux" && goarch == "amd64" },
		Personalize: func(_ *http.Request, goos, goarch, name string) (RemoteAgentPersonalized, error) {
			a.mu.Lock()
			a.personalize++
			a.mu.Unlock()
			return RemoteAgentPersonalized{Binary: binary, EnrollmentID: "enr-1", Secrets: []string{agentTestToken}}, nil
		},
		Discard: func(id string) {
			a.mu.Lock()
			a.discarded = append(a.discarded, id)
			a.mu.Unlock()
		},
		WaitConnected: func(context.Context, string) (string, bool) { return "remote-dev-1", true },
		Audit: func(_ *http.Request, event string, fields map[string]string) {
			a.mu.Lock()
			a.audits = append(a.audits, event+":"+fields["code"])
			a.mu.Unlock()
		},
	}
}

func TestRemoteAgentInstallOverSSH(t *testing.T) {
	previous := remote.InsecureHostKey
	remote.InsecureHostKey = true
	t.Cleanup(func() { remote.InsecureHostKey = previous })

	const deviceID = "agent-dev"
	const loginPassword = "login-pass-x1"
	host, listener := startFakeLinuxHost(t, "alice", loginPassword)

	db, err := inventory.InitDB(filepath.Join(t.TempDir(), "inventory.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	vault, err := security.NewVault("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", filepath.Join(t.TempDir(), "vault.bin"))
	if err != nil {
		t.Fatal(err)
	}
	if err := vault.WriteSecret("agent/pw", loginPassword); err != nil {
		t.Fatal(err)
	}
	addr := listener.Addr().(*net.TCPAddr)
	if err := inventory.AddDevice(db, inventory.DeviceRecord{
		ID: deviceID, Name: "Lab box", Type: "server", Protocol: inventory.ProtocolSSH,
		IPAddress: addr.IP.String(), Port: addr.Port, Username: "alice", VaultSecretID: "agent/pw",
	}); err != nil {
		t.Fatal(err)
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	binary := append([]byte("ELF-GENERIC"), []byte("\x00TRAILER "+agentTestToken)...)
	hooks := &agentHooks{}
	opts := hooks.options(binary)

	call := func(handler http.HandlerFunc, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, path+"?device_id="+deviceID, strings.NewReader(body))
		rec := httptest.NewRecorder()
		handler(rec, req)
		return rec
	}
	decode := func(rec *httptest.ResponseRecorder) map[string]any {
		var m map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &m); err != nil {
			t.Fatalf("response is not JSON: %s", rec.Body.String())
		}
		return m
	}

	// Probe: read-only detection.
	rec := call(HandleRemoteAgentProbe(db, vault, logger, opts), "/api/desktop/remote-agent/probe", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("probe = %d %s", rec.Code, rec.Body.String())
	}
	probe := decode(rec)
	want := map[string]any{
		"remote_control_enabled": true, "supervisor_url": "wss://aura.example/api/remote/ws", "supervisor_error": "",
		"os": "linux", "arch": "amd64", "platform_supported": true, "binary_available": true,
		"privilege": "sudo_password", "ssh_user": "alice", "stored_password": true, "installed": false,
		"insecure_host_key": true,
	}
	for k, v := range want {
		if probe[k] != v {
			t.Errorf("probe[%s] = %v, want %v", k, probe[k], v)
		}
	}

	install := HandleRemoteAgentInstall(db, vault, logger, opts)

	// Wrong sudo password: refused before a token is issued or anything uploaded.
	rec = call(install, "/api/desktop/remote-agent/install", `{"sudo_password":"nope"}`)
	if m := decode(rec); rec.Code != http.StatusForbidden || m["code"] != "sudo_password_wrong" {
		t.Fatalf("wrong password = %d %v", rec.Code, m)
	}
	hooks.mu.Lock()
	issued := hooks.personalize
	hooks.mu.Unlock()
	if issued != 0 {
		t.Fatalf("a token was issued before the sudo password was accepted")
	}
	for _, c := range host.commands {
		if strings.HasPrefix(c, "mktemp") {
			t.Fatalf("host was touched after a wrong password: %v", host.commands)
		}
	}

	// Success.
	rec = call(install, "/api/desktop/remote-agent/install", `{"sudo_password":"`+agentTestSudoPass+`"}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("install = %d %s", rec.Code, rec.Body.String())
	}
	res := decode(rec)
	if res["ok"] != true || res["os"] != "linux" || res["arch"] != "amd64" || res["updated"] != false ||
		res["connected"] != true || res["remote_device_id"] != "remote-dev-1" {
		t.Errorf("install JSON = %v", res)
	}
	out, _ := res["output"].(string)
	if strings.Contains(out, agentTestSudoPass) || strings.Contains(out, agentTestToken) || !strings.Contains(out, "***") {
		t.Errorf("output not scrubbed: %q", out)
	}
	if !bytes.Equal(host.uploaded, binary) {
		t.Errorf("host saw %q, want the personalized binary", host.uploaded)
	}
	for _, c := range host.commands {
		if strings.Contains(c, agentTestSudoPass) || strings.Contains(c, loginPassword) || strings.Contains(c, agentTestToken) {
			t.Errorf("secret in exec command: %q", c)
		}
	}
	if host.exists(agentTestTempDir+"/aurago-remote") || host.exists(agentTestTempDir) {
		t.Error("temp file or directory left behind")
	}
	if len(hooks.discarded) != 0 {
		t.Errorf("successful install discarded its token: %v", hooks.discarded)
	}
	if got := strings.Join(hooks.audits, ","); got != "desktop_remote_agent_install_failed:sudo_password_wrong,desktop_remote_agent_installed:" {
		t.Errorf("audits = %s", got)
	}
}
