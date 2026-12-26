package templates

import (
	"bufio"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"testing"
	"time"
)

var printedURL = regexp.MustCompile(`http://127\.0\.0\.1:[0-9]+`)

// start runs a server until the end of the test and returns the address it prints.
func start(t *testing.T, cmd *exec.Cmd) string {
	t.Helper()
	out, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	cmd.Stderr = os.Stderr
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cmd.Process.Kill() })
	line, err := bufio.NewReader(out).ReadString('\n')
	url := printedURL.FindString(line)
	if url == "" {
		t.Fatalf("no address in %q (%v)", line, err)
	}
	return url
}

// waitForEnd expects that the program ends by itself and without an error.
func waitForEnd(t *testing.T, cmd *exec.Cmd) {
	t.Helper()
	ended := make(chan error, 1)
	go func() { ended <- cmd.Wait() }()
	select {
	case err := <-ended:
		if err != nil {
			t.Errorf("end after Ctrl-C: %v", err)
		}
	case <-time.After(time.Minute):
		t.Error("the program goes on after Ctrl-C")
	}
}

func get(t *testing.T, url string) (int, string) {
	t.Helper()
	answer, err := http.Get(url)
	if err != nil {
		t.Fatal(err)
	}
	defer answer.Body.Close()
	body, err := io.ReadAll(answer.Body)
	if err != nil {
		t.Fatal(err)
	}
	return answer.StatusCode, string(body)
}

func checkGoService(t *testing.T, program string) {
	t.Helper()
	cmd := exec.Command(program, "-addr", "127.0.0.1:0")
	url := start(t, cmd)
	if status, body := get(t, url); status != http.StatusOK || !strings.Contains(body, "GET    /api/notes") {
		t.Errorf("overview: %d %s", status, body)
	}
	if status, body := get(t, url+"/api/notes"); status != http.StatusOK || body != "[]\n" {
		t.Errorf("notes: %d %s", status, body)
	}

	taken := exec.Command(program, "-addr", strings.TrimPrefix(url, "http://"))
	if out, err := taken.CombinedOutput(); err == nil || !strings.Contains(string(out), "-addr") {
		t.Errorf("a second server on the same port: %v %s", err, out)
	}
	if runtime.GOOS == "windows" {
		t.Log("NOT CHECKED: a program cannot send Ctrl-C to one other program on Windows")
		return
	}
	if err := cmd.Process.Signal(os.Interrupt); err != nil {
		t.Fatal(err)
	}
	waitForEnd(t, cmd)
}

func TestWebAppServesReloadsAndPassesItsTests(t *testing.T) {
	_, dir := write(t, "web-app", "my-app")
	node := tool(t, "node")
	if out := run(t, dir, nil, node, "--test"); !strings.Contains(out, "fail 0") || strings.Contains(out, "pass 0") {
		t.Errorf("node --test: %s", out)
	}

	// The second script plays Ctrl-C, which no other program can send on Windows.
	stop := filepath.Join(t.TempDir(), "stop")
	signal := `data:text/javascript,import{existsSync}from"node:fs";setInterval(()=>existsSync(process.env.STOP)&&process.emit("SIGINT"),50).unref()`
	cmd := exec.Command(node, "--import", signal, "dev/server.mjs")
	cmd.Dir, cmd.Env = dir, append(os.Environ(), "STOP="+stop, "PORT=", "HOST=")
	url := start(t, cmd)

	if status, body := get(t, url); status != http.StatusOK || !strings.Contains(body, `<script src="@dev/client.js">`) || !strings.Contains(body, "<title>My app</title>") {
		t.Errorf("page: %d %s", status, body)
	}
	for path, want := range map[string]int{
		"/index.html": 200, "/src/main.js": 200, "/src/style.css": 200, "/src/icon.svg": 200, "/@dev/client.js": 200,
		"/package.json": 404, "/dev/server.mjs": 404, "/.gitignore": 404, "/src": 404, "/src/missing.js": 404,
		"/src/..%2fpackage.json": 404, "/%2e%2e%2fpackage.json": 404, "/src/%zz": 404,
	} {
		if status := getRaw(t, url, path); status != want {
			t.Errorf("%s: %d, want %d", path, status, want)
		}
	}

	events, err := http.Get(url + "/@dev/events")
	if err != nil {
		t.Fatal(err)
	}
	defer events.Body.Close()
	lines := bufio.NewScanner(events.Body)
	next := func(want string) {
		t.Helper()
		for lines.Scan() {
			if strings.Contains(lines.Text(), want) {
				return
			}
		}
		t.Fatalf("no %q in the events: %v", want, lines.Err())
	}
	next("event: hello")
	// Many editors write a new file and put it in the place of the old one.
	fresh := filepath.Join(dir, "src", "main.js.new")
	if err := os.WriteFile(fresh, []byte("console.log('new');\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(fresh, filepath.Join(dir, "src", "main.js")); err != nil {
		t.Fatal(err)
	}
	next("main.js\"")

	if err := os.WriteFile(stop, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	waitForEnd(t, cmd)
}

// getRaw sends the path as it is, while the HTTP client would refuse or clean some of them.
func getRaw(t *testing.T, url, path string) int {
	t.Helper()
	conn, err := net.Dial("tcp", strings.TrimPrefix(url, "http://"))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if _, err := io.WriteString(conn, "GET "+path+" HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n"); err != nil {
		t.Fatal(err)
	}
	answer, err := http.ReadResponse(bufio.NewReader(conn), nil)
	if err != nil {
		t.Fatal(err)
	}
	defer answer.Body.Close()
	return answer.StatusCode
}
