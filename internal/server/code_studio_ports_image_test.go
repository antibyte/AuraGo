package server

import (
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/dockerutil"
	"aurago/internal/tools"

	"github.com/gorilla/websocket"
)

// portImageServer is a server without packages: a page, an echo and a WebSocket that
// answers one short text frame. Under node -e the arguments begin at argv[1].
const portImageServer = `const http = require('http'), crypto = require('crypto');
const server = http.createServer((q, s) => {
  if (q.url === '/echo') { q.pipe(s); return; }
  s.setHeader('Content-Type', 'text/html'); s.end('<html><head></head><body>node ' + q.headers.host + '</body></html>');
});
server.on('upgrade', (q, socket) => {
  const key = crypto.createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + key + '\r\n\r\n');
  socket.once('data', (d) => { const n = d[1] & 127, mask = d.subarray(2, 6), text = Buffer.from(d.subarray(6, 6 + n).map((b, i) => b ^ mask[i % 4])); socket.write(Buffer.concat([Buffer.from([0x81, n]), text])); });
  socket.on('error', () => {});
});
server.listen(Number(process.argv[1]), process.argv[2]);`

// TestCodeStudioPortsRealImage finds and opens a Node server in a container of a real Code
// Studio image. It is opt-in: AURAGO_STUDIO_IMAGE names the image, AURAGO_STUDIO_DOCKER_HOST
// overrides the Docker endpoint. The docker CLI creates and removes the container.
func TestCodeStudioPortsRealImage(t *testing.T) {
	image := strings.TrimSpace(os.Getenv("AURAGO_STUDIO_IMAGE"))
	if image == "" {
		t.Skip("set AURAGO_STUDIO_IMAGE to the tag of a Code Studio image to check ports in a real container")
	}
	tools.ConfigureRuntimePermissions(tools.RuntimePermissions{DockerEnabled: true})
	t.Cleanup(tools.ClearRuntimePermissionsForTest)
	nonce, err := newContainerTerminalNonce()
	if err != nil {
		t.Fatal(err)
	}
	name := "aurago-ports-it-" + nonce[:12]
	// The same isolation as the managed Code Studio container.
	id := strings.TrimSpace(codeStudioLSPDockerCLI(t, nil, "run", "-d", "--name", name, "--network", "none", "--user", "developer",
		"--security-opt", "no-new-privileges:true", "--cap-drop", "ALL", "--cap-add", "CHOWN", "--cap-add", "FOWNER",
		"--memory", "2048m", "--pids-limit", "512", "-e", "HOME=/home/developer", "-e", "USER=developer", image, "sleep", "infinity"))
	t.Cleanup(func() { _ = exec.Command("docker", "rm", "-f", name).Run() })

	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	s.Logger = slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelDebug}))
	s.DesktopService.CodeContainer().SetDockerClient(&fakeServerCodeContainerDocker{
		containers:    []desktop.CodeDockerContainer{{ID: id, Names: []string{"/aurago-code-studio"}}},
		inspectByName: map[string]desktop.CodeDockerInspect{id: {ID: id, Name: "/aurago-code-studio", State: desktop.CodeDockerState{Running: true}, NetworkMode: "none"}},
	})
	if _, err := s.DesktopService.CodeContainer().EnsureContainer(t.Context()); err != nil {
		t.Fatal(err)
	}
	s.Cfg.Docker.Host = dockerutil.NormalizeHost(os.Getenv("AURAGO_STUDIO_DOCKER_HOST")) // a preview ends when it changes
	h := codeStudioHandlers{server: s, docker: codeStudioDockerAdapter{cfg: tools.DockerConfig{Host: s.Cfg.Docker.Host}, logger: s.Logger}}
	b := &codeStudioLocalBackend{h: h, container: s.DesktopService.CodeContainer(), containerID: id}

	for port, host := range map[int]string{5173: "127.0.0.1", 5174: "::1", 5175: "0.0.0.0"} {
		t.Run(host, func(t *testing.T) {
			tag, err := newCodeStudioProcessTag(codeStudioProcessRun)
			if err != nil {
				t.Fatal(err)
			}
			server, err := b.StartManaged(t.Context(), codeStudioProcessSpec{Argv: []string{"node", "-e", portImageServer, "--", fmt.Sprint(port), host}, Tag: tag.String()})
			if err != nil {
				t.Fatal(err)
			}
			defer server.Close()
			said := newCodeStudioCappedBuffer(4 << 10)
			go func() { _, _ = io.Copy(io.Discard, server) }()
			go func() { _, _ = io.Copy(said, server.Stderr()) }()
			var found codeStudioPort
			for deadline := time.Now().Add(20 * time.Second); ; time.Sleep(200 * time.Millisecond) {
				ports, err := b.ListenPorts(t.Context())
				if err != nil {
					t.Fatal(err)
				}
				if at := slices.IndexFunc(ports, func(p codeStudioPort) bool { return p.Port == port }); at >= 0 {
					found = ports[at]
					break
				}
				if time.Now().After(deadline) {
					t.Fatalf("the server was not found in %+v, it said %s", ports, said.String())
				}
			}
			if found.RunID != tag.Nonce || found.Process != "node" || found.PID == 0 {
				t.Errorf("found %+v", found)
			}

			start := time.Now()
			conn, err := b.DialPort(t.Context(), port, found.Hosts...)
			if err != nil {
				t.Fatal(err)
			}
			t.Logf("a connection took %v", time.Since(start).Round(time.Millisecond))
			_ = conn.Close()

			g := portTestGrant(t, s, b, codeStudioLocalWorkspaceID, port)
			g.target.Store(newCodeStudioPortTarget(b, found))
			aurago := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				s.serveCodeStudioPort(w, r, g, "", r.URL.EscapedPath())
			}))
			defer aurago.Close()
			resp, err := http.Get(aurago.URL + "/")
			if err != nil {
				t.Fatal(err)
			}
			body, _ := io.ReadAll(resp.Body)
			_ = resp.Body.Close()
			if want := fmt.Sprintf("node localhost:%d", port); resp.StatusCode != http.StatusOK || !strings.Contains(string(body), want) {
				t.Errorf("page = %d %s", resp.StatusCode, body)
			}
			large := strings.Repeat("0123456789abcdef", 1<<18)
			resp, err = http.Post(aurago.URL+"/echo", "application/octet-stream", strings.NewReader(large))
			if err != nil {
				t.Fatal(err)
			}
			echo, err := io.ReadAll(resp.Body)
			_ = resp.Body.Close()
			if err != nil || string(echo) != large {
				t.Errorf("%d bytes of %d came back, %v", len(echo), len(large), err)
			}
			socket, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(aurago.URL, "http")+"/", http.Header{"Origin": {"null"}})
			if err != nil {
				t.Fatal(err)
			}
			defer socket.Close()
			if err := socket.WriteMessage(websocket.TextMessage, []byte("hello")); err != nil {
				t.Fatal(err)
			}
			if _, message, err := socket.ReadMessage(); err != nil || string(message) != "hello" {
				t.Errorf("socket = %q %v", message, err)
			}

			if left, err := b.EndManaged(t.Context(), tag.String()); err != nil || left.Count != 0 {
				t.Errorf("the run was not ended: %+v left, %v", left, err)
			}
			_ = socket.SetReadDeadline(time.Now().Add(10 * time.Second))
			if _, _, err := socket.ReadMessage(); err == nil || isTimeout(err) {
				t.Errorf("the socket ended with %v", err)
			}
			g.revoke()
		})
	}
	waitCodeStudioLSP(t, "the end of every tunnel in the container", func() bool {
		left := codeStudioLSPDockerCLI(t, nil, "exec", name, "sh", "-c", `for d in /proc/[0-9]*; do tr '\0' ' ' <"$d/cmdline" 2>/dev/null; echo; done | grep -E '^(node|python3) ' || true`)
		return strings.TrimSpace(left) == ""
	})
}

func isTimeout(err error) bool {
	timeout, ok := err.(net.Error)
	return ok && timeout.Timeout()
}
