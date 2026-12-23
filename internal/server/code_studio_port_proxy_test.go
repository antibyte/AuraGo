package server

import (
	"bytes"
	"context"
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/desktop"

	"github.com/gorilla/websocket"
)

func portTestServer(t *testing.T, handler http.HandlerFunc) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	return server
}

func TestCodeStudioPortPages(t *testing.T) {
	server := portTestServer(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/":
			w.Header().Set("Content-Type", "text/html")
			w.Header().Set("Etag", `"v1"`)
			_, _ = io.WriteString(w, `<html><head><link rel="stylesheet" href="/a.css"></head><body><a href="/next">x</a></body></html>`)
		case "/a.css":
			w.Header().Set("Content-Type", "text/css")
			w.Header().Set("Link", `</font.woff2>; rel=preload; as=font, <https://cdn.example/x>; rel=preconnect`)
			_, _ = io.WriteString(w, `a{background:url(/x.png)}`)
		case "/moved":
			http.Redirect(w, r, "http://"+r.Host+"/next?a=1", http.StatusMovedPermanently)
		case "/echo":
			_, _ = fmt.Fprintf(w, "%s %s ", r.Method, r.URL.RequestURI())
			_, _ = io.Copy(w, r.Body)
		default:
			http.NotFound(w, r)
		}
	})
	eachPortTestMode(t, func(t *testing.T, mode string) {
		env := newPortTestEnv(t, server)
		o := env.open(t, mode, server)
		prefix, origin := "", o.base
		if mode == codeStudioPortPath {
			prefix, origin = codeStudioPortPrefix+o.token(), codeStudioPortPrefix+o.token()
		}
		resp, body := env.get(t, o, "/", "Sec-Fetch-Dest", "iframe")
		if resp.StatusCode != http.StatusOK || !strings.Contains(body, `href="`+prefix+`/a.css"`) || !strings.Contains(body, `href="`+prefix+`/next"`) {
			t.Errorf("page = %d %s", resp.StatusCode, body)
		}
		if shim := strings.Contains(body, prefix+codeStudioPortShimPath+`"`); shim != (mode == codeStudioPortPath) {
			t.Errorf("script in the page: %t", shim)
		}
		if resp, body := env.get(t, o, "/a.css"); body != `a{background:url(`+prefix+`/x.png)}` ||
			resp.Header.Get("Link") != `<`+prefix+`/font.woff2>; rel=preload; as=font, <https://cdn.example/x>; rel=preconnect` {
			t.Errorf("style = %s, link = %s", body, resp.Header.Get("Link"))
		}
		if resp, _ := env.get(t, o, "/moved"); resp.StatusCode != http.StatusMovedPermanently || resp.Header.Get("Location") != origin+"/next?a=1" || resp.Header.Get("Cache-Control") != "no-store" {
			t.Errorf("redirect = %d %v", resp.StatusCode, resp.Header)
		}
		sent := env.send(t, http.MethodPut, o.base+"/echo?q=a%20b", strings.NewReader("body"), append(o.headers, "Origin", o.origin())...)
		if answer, _ := io.ReadAll(sent.Body); string(answer) != "PUT /echo?q=a%20b body" {
			t.Errorf("answer = %q", answer)
		}
		if resp, _ := env.get(t, o, "/missing"); resp.StatusCode != http.StatusNotFound {
			t.Errorf("missing file = %d", resp.StatusCode)
		}
	})
}

func TestCodeStudioPortStreams(t *testing.T) {
	more := make(chan struct{})
	var written atomic.Int64
	ended := make(chan struct{}, 8)
	const size = 96 << 20
	server := portTestServer(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/events":
			w.Header().Set("Content-Type", "text/event-stream")
			_, _ = io.WriteString(w, "data: 1\n\n")
			w.(http.Flusher).Flush()
			<-more
			_, _ = io.WriteString(w, "data: 2\n\n")
			w.(http.Flusher).Flush()
			<-r.Context().Done()
			ended <- struct{}{}
		case "/large":
			chunk := bytes.Repeat([]byte("0123456789abcdef"), 4<<10)
			for written.Store(0); written.Load() < size; {
				n, err := w.Write(chunk)
				if err != nil {
					return
				}
				written.Add(int64(n))
			}
		case "/upload":
			sum := sha256.New()
			n, err := io.Copy(sum, r.Body)
			_, _ = fmt.Fprintf(w, "%d %x %v", n, sum.Sum(nil), err)
		case "/cut":
			w.Header().Set("Content-Length", "100")
			_, _ = io.WriteString(w, "part")
			w.(http.Flusher).Flush()
			panic(http.ErrAbortHandler)
		}
	})
	eachPortTestMode(t, func(t *testing.T, mode string) {
		env := newPortTestEnv(t, server)
		o := env.open(t, mode, server)

		resp := env.send(t, http.MethodGet, o.base+"/events", nil, o.headers...)
		event := make([]byte, 9)
		if _, err := io.ReadFull(resp.Body, event); err != nil || string(event) != "data: 1\n\n" {
			t.Fatalf("first event = %q %v", event, err)
		}
		start := time.Now()
		more <- struct{}{}
		if _, err := io.ReadFull(resp.Body, event); err != nil || string(event) != "data: 2\n\n" || time.Since(start) > 2*time.Second {
			t.Errorf("second event = %q %v after %v", event, err, time.Since(start))
		}
		_ = resp.Body.Close()
		select {
		case <-ended:
		case <-time.After(5 * time.Second):
			t.Error("the server did not hear that the browser is gone")
		}

		// A page that takes nothing: the server waits, AuraGo does not collect.
		resp = env.send(t, http.MethodGet, o.base+"/large", nil, o.headers...)
		var before, after runtime.MemStats
		runtime.ReadMemStats(&before)
		previous := int64(-1)
		for previous != written.Load() {
			previous = written.Load()
			time.Sleep(300 * time.Millisecond)
		}
		runtime.GC()
		runtime.ReadMemStats(&after)
		t.Logf("%d MiB sent before anything was read, heap %+d KiB", previous>>20, (int64(after.HeapAlloc)-int64(before.HeapAlloc))>>10)
		if previous >= size/2 {
			t.Errorf("%d bytes were taken from the server without a reader", previous)
		}
		if n, err := io.Copy(io.Discard, resp.Body); n != size || err != nil {
			t.Errorf("%d bytes of %d, %v", n, size, err)
		}

		upload := bytes.Repeat([]byte("upload\x00\xff"), 1<<20)
		sent := env.send(t, http.MethodPost, o.base+"/upload", bytes.NewReader(upload), append(o.headers, "Origin", o.origin())...)
		if answer, _ := io.ReadAll(sent.Body); string(answer) != fmt.Sprintf("%d %x <nil>", len(upload), sha256.Sum256(upload)) {
			t.Errorf("upload = %s", answer)
		}

		cut := env.send(t, http.MethodGet, o.base+"/cut", nil, o.headers...)
		if body, err := io.ReadAll(cut.Body); err == nil {
			t.Errorf("a cut answer looks complete: %q", body)
		}
	})
}

func portTestSocketServer(t *testing.T) *httptest.Server {
	upgrader := websocket.Upgrader{Subprotocols: []string{"vite-hmr"}} // checks the origin as development servers do
	return portTestServer(t, func(w http.ResponseWriter, r *http.Request) {
		if !websocket.IsWebSocketUpgrade(r) {
			w.Header().Set("Content-Type", "text/event-stream")
			_, _ = io.WriteString(w, "data: 1\n\n")
			w.(http.Flusher).Flush()
			<-r.Context().Done()
			return
		}
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		for {
			kind, message, err := conn.ReadMessage()
			if err != nil || conn.WriteMessage(kind, message) != nil {
				return
			}
		}
	})
}

func TestCodeStudioPortWebSocket(t *testing.T) {
	server := portTestSocketServer(t)
	eachPortTestMode(t, func(t *testing.T, mode string) {
		env := newPortTestEnv(t, server)
		o := env.open(t, mode, server)
		conn, resp, err := env.socket(t, o, "/hmr?token=1", "Sec-WebSocket-Protocol", "vite-hmr")
		if err != nil {
			t.Fatalf("%v %v", err, resp)
		}
		if conn.Subprotocol() != "vite-hmr" {
			t.Errorf("protocol = %q", conn.Subprotocol())
		}
		for _, message := range [][]byte{[]byte("hello"), bytes.Repeat([]byte{0, 0xff, '\n'}, 300_000)} {
			if err := conn.WriteMessage(websocket.BinaryMessage, message); err != nil {
				t.Fatal(err)
			}
			if _, got, err := conn.ReadMessage(); err != nil || !bytes.Equal(got, message) {
				t.Fatalf("%d bytes came back, %v", len(got), err)
			}
		}
		if _, resp, err := env.socket(t, o, "/hmr", "Origin", env.origin); err == nil || resp == nil || resp.StatusCode != http.StatusForbidden {
			t.Errorf("a socket of AuraGo's page: %v %v", resp, err)
		}
	})
}

// Everything that ends the right to a port ends its open connections.
func TestCodeStudioPortConnectionsEndWithTheRight(t *testing.T) {
	server := portTestSocketServer(t)
	config := func(change func(env *portTestEnv)) func(*testing.T, *portTestEnv) {
		return func(_ *testing.T, env *portTestEnv) {
			env.CfgMu.Lock()
			defer env.CfgMu.Unlock()
			change(env)
		}
	}
	for name, tc := range map[string]struct {
		mode string
		end  func(*testing.T, *portTestEnv)
	}{
		"logout": {codeStudioPortPath, func(t *testing.T, env *portTestEnv) {
			resp, body := env.read(t, http.MethodPost, env.origin+"/api/auth/logout", "Origin", env.origin, "Cookie", sessionCookieName+"="+env.session)
			if resp.StatusCode != http.StatusOK {
				t.Fatalf("logout = %d %s", resp.StatusCode, body)
			}
		}},
		"logout with a gateway": {codeStudioPortGateway, func(t *testing.T, env *portTestEnv) {
			r := httptest.NewRequest(http.MethodPost, "/", nil)
			r.AddCookie(&http.Cookie{Name: sessionCookieName, Value: env.session})
			if !revokeRequestSession(env.Server, r) {
				t.Fatal("logout failed")
			}
		}},
		"read-only":            {codeStudioPortLocalhost, config(func(env *portTestEnv) { env.Cfg.VirtualDesktop.ReadOnly = true })},
		"read-only gateway":    {codeStudioPortGateway, config(func(env *portTestEnv) { env.Cfg.VirtualDesktop.ReadOnly = true })},
		"desktop disabled":     {codeStudioPortPath, config(func(env *portTestEnv) { env.Cfg.VirtualDesktop.Enabled = false })},
		"code studio disabled": {codeStudioPortPath, config(func(env *portTestEnv) { env.Cfg.VirtualDesktop.CodeStudio.Enabled = false })},
		"docker disabled":      {codeStudioPortPath, config(func(env *portTestEnv) { env.Cfg.Docker.Enabled = false })},
		"docker read-only":     {codeStudioPortPath, config(func(env *portTestEnv) { env.Cfg.Docker.ReadOnly = true })},
		"another container": {codeStudioPortPath, func(t *testing.T, env *portTestEnv) {
			env.container.containers = []desktop.CodeDockerContainer{{ID: "code-2", Names: []string{"/aurago-code-studio"}}}
			env.container.inspectByName = map[string]desktop.CodeDockerInspect{"code-2": {ID: "code-2", Name: "/aurago-code-studio", State: desktop.CodeDockerState{Running: true}, NetworkMode: "none"}}
			if id, err := env.DesktopService.CodeContainer().EnsureContainer(t.Context()); err != nil || id != "code-2" {
				t.Fatalf("container = %q %v", id, err)
			}
		}},
	} {
		t.Run(name, func(t *testing.T) {
			env := newPortTestEnv(t, server)
			o := env.open(t, tc.mode, server)
			conn, _, err := env.socket(t, o, "/hmr")
			if err != nil {
				t.Fatal(err)
			}
			if err := conn.WriteMessage(websocket.TextMessage, []byte("x")); err != nil {
				t.Fatal(err)
			}
			if _, _, err := conn.ReadMessage(); err != nil {
				t.Fatal(err)
			}
			events := env.send(t, http.MethodGet, o.base+"/events", nil, o.headers...)
			if _, err := io.ReadFull(events.Body, make([]byte, 9)); err != nil {
				t.Fatal(err)
			}
			ends := make(chan string, 2)
			go func() { _, _, _ = conn.ReadMessage(); ends <- "socket" }()
			go func() { _, _ = io.Copy(io.Discard, events.Body); ends <- "events" }()
			tc.end(t, env)
			start := time.Now()
			for range 2 {
				select {
				case what := <-ends:
					t.Logf("%s ended after %v", what, time.Since(start).Round(time.Millisecond))
				case <-time.After(3 * time.Second):
					t.Fatal("a connection stays open")
				}
			}
			resp, body := env.get(t, o, "/")
			if resp.StatusCode != http.StatusForbidden {
				t.Errorf("a new request = %d %s", resp.StatusCode, body)
			}
		})
	}
}

func TestCodeStudioPortTokenOfADesktopClient(t *testing.T) {
	server := portTestSocketServer(t)
	env := newPortTestEnv(t, server)
	token, meta, err := env.TokenManager.Create("client", []string{desktopScopeRead, desktopScopeWrite}, nil)
	if err != nil {
		t.Fatal(err)
	}
	resp, body := env.read(t, http.MethodPost, fmt.Sprintf("%s/api/code-studio/ports/%d/open", env.origin, portTestPort(server)), "Authorization", "Bearer "+token, "User-Agent", portTestSafari)
	if resp.StatusCode != http.StatusOK || strings.Contains(body, token) {
		t.Fatalf("open = %d %s", resp.StatusCode, body)
	}
	grants := env.codeStudioPorts.all()
	if len(grants) != 1 || !env.codeStudioPortAllowed(grants[0]) {
		t.Fatalf("grants = %d", len(grants))
	}
	if err := env.TokenManager.Delete(meta.ID); err != nil {
		t.Fatal(err)
	}
	waitCodeStudioLSP(t, "the end of the grant", func() bool { return len(env.codeStudioPorts.all()) == 0 })
	waitCodeStudioLSP(t, "the end of the watch", func() bool {
		env.codeStudioPorts.mu.Lock()
		defer env.codeStudioPorts.mu.Unlock()
		return !env.codeStudioPorts.watching
	})
}

// The context of a grant follows the server, so a shutdown does not wait for open pages.
func TestCodeStudioPortsEndWithTheServer(t *testing.T) {
	server := portTestSocketServer(t)
	env := newPortTestEnv(t, server)
	ctx, stop := context.WithCancel(t.Context())
	env.integrationCtx = ctx
	conn, _, err := env.socket(t, env.open(t, codeStudioPortPath, server), "/hmr")
	if err != nil {
		t.Fatal(err)
	}
	stop()
	_ = conn.SetReadDeadline(time.Now().Add(5 * time.Second))
	if _, _, err := conn.ReadMessage(); err == nil || strings.Contains(err.Error(), "timeout") {
		t.Errorf("the socket ended with %v", err)
	}
}
