package server

import (
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestWasBasTransportPolicy(t *testing.T) {
	policy, page := wasbasTransport("https://desktop.test")
	if !strings.Contains(policy, "sandbox allow-scripts; default-src 'none'; script-src https://desktop.test/js/wasbas/runtime/transport.js;") ||
		strings.Contains(policy, "unsafe") || strings.Contains(policy, "allow-same-origin") ||
		!strings.Contains(policy, "frame-ancestors 'self'") || strings.Contains(page, "runner.js") || strings.Count(page, "<script") != 1 {
		t.Fatal("transport must be a separate opaque document with only the fixed transport script")
	}
}

func TestWasBasNetworkBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas browser smoke test")
	}
	var requests atomic.Int32
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { requests.Add(1); wasbasNetworkFixture(w, r) }))
	defer api.Close()
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	page := wbnbPage(t, s)
	page.MustEval(`()=>auditTest.openApp('wasbas')`)
	wbnbClick(t, page, "new project", wbnbWin+` [data-wb="new-project"]`)
	wbnbWait(t, page, "project dialog", `()=>!!document.querySelector('.vd-modal .vd-modal-input')`)
	page.MustEval(`()=>{document.querySelector('.vd-modal .vd-modal-input').value='Network';document.querySelector('.vd-modal [type="submit"]').click();}`)
	wbnbWait(t, page, "project opens", `()=>document.querySelector('.wb-app')?.dataset.project==='WasBas/Network' && !!document.querySelector('.wb-app .cm-editor')`)
	run := func(code string) {
		t.Helper()
		wbnbSetText(t, page, "network program", "Dim req As Integer\n"+code+"\n")
		wbnbClick(t, page, "run network program", wbnbWin+` [data-wb="run"]`)
	}
	decide := func(want string, allow bool) {
		t.Helper()
		wbnbWait(t, page, "permission dialog for "+want, `()=>document.querySelector('dialog.wb-network p')?.textContent.includes(`+wbnbJS(want)+`)`)
		button := "button:first-of-type"
		if allow {
			button = "button:last-of-type"
		}
		page.Timeout(10 * time.Second).MustElement("dialog.wb-network " + button).MustClick()
	}
	output := func(want ...string) {
		t.Helper()
		wbnbWait(t, page, "network program ends", `()=>document.querySelector('.wb-app').dataset.runState==='idle' && !document.querySelector('.wb-network,iframe[src*="transport=1"]')`)
		out := page.MustEval(`()=>document.querySelector('.wb-app [data-wb=console-out]').textContent`).String()
		for _, part := range want {
			if !strings.Contains(out, part) {
				t.Fatalf("missing %q in %q", part, out)
			}
		}
	}
	const wait = `
Do While NetState(req) = "pending"
    Sleep 10
Loop
Print NetState(req) & "/" & NetError(req)
`
	get := func(path string) string { return fmt.Sprintf("req = HttpGet(%q)", api.URL+path) + wait }
	run(get("/json"))
	decide("GET", false)
	output("error/Access denied")
	if requests.Load() != 0 {
		t.Fatal("request sent before permission")
	}
	run(get("/json") + `Print JsonGet(HttpBody(req), "/address/city")
NetClose req
` + get("/xml") + `Print XmlText(HttpBody(req), "/slideshow/slide[2]/title")
NetClose req
` + get("/large") + get("/redirect") + fmt.Sprintf(`req = HttpRequest("GET", "%s/slow", "{}", "", 150)`, api.URL) + wait +
		fmt.Sprintf(`req = HttpRequest("PUT", "%s/put", "{""X-Test"":""reflected""}", "payload", 3000)`, api.URL) + wait +
		`Print Str(HttpStatus(req)) & "/" & HttpHeader(req, "X-Result") & "/" & HttpBody(req)
` + fmt.Sprintf(`req = SocketOpen("%s/ws")`, "ws"+strings.TrimPrefix(api.URL, "http")) + wait +
		`Print SocketSend(req, "hello")
Do While NetState(req) = "open" And SocketAvailable(req) = 0
    Sleep 10
Loop
Print "echo/" & SocketReceive(req)
NetClose req
Print NetState(req)`)
	decide("GET", true)
	decide("PUT", true)
	decide("WebSocket", true)
	output("Hamburg", "Solar & Wind", "error/Response too large", "error/Connection failed", "error/Timeout", "201/reflected/payload", "echo/hello", "closed")
	run(get("/json"))
	wbnbWait(t, page, "fresh permission for next run", `()=>!!document.querySelector('dialog.wb-network')`)
	wbnbClick(t, page, "stop during approval", wbnbWin+` [data-wb="stop"]`)
	output()
}

func wasbasNetworkFixture(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, X-Test")
	w.Header().Set("Access-Control-Allow-Methods", "GET, PUT, POST, OPTIONS")
	w.Header().Set("Access-Control-Expose-Headers", "X-Result")
	if r.Method == "OPTIONS" {
		return
	}
	if r.Header.Get("Cookie") != "" || r.Referer() != "" {
		http.Error(w, "credentials", 403)
		return
	}
	switch r.URL.Path {
	case "/json":
		w.Header().Set("Content-Type", "application/json")
		io.WriteString(w, `{"name":"Grace","address":{"city":"Hamburg"}}`)
	case "/xml":
		w.Header().Set("Content-Type", "application/xml")
		io.WriteString(w, `<slideshow author="Grace"><slide/><slide><title>Solar &amp; Wind</title></slide></slideshow>`)
	case "/put":
		w.Header().Set("X-Result", r.Header.Get("X-Test"))
		w.WriteHeader(201)
		io.Copy(w, r.Body)
	case "/redirect":
		http.Redirect(w, r, "/json", 302)
	case "/large":
		io.WriteString(w, strings.Repeat("x", 1048577))
	case "/slow":
		select {
		case <-r.Context().Done():
		case <-time.After(4 * time.Second):
		}
	case "/ws":
		u := websocket.Upgrader{CheckOrigin: func(r *http.Request) bool { return r.Header.Get("Origin") == "null" }}
		c, err := u.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer c.Close()
		c.SetReadDeadline(time.Now().Add(20 * time.Second))
		c.SetReadLimit(65536)
		for {
			kind, b, err := c.ReadMessage()
			if err != nil {
				return
			}
			if c.WriteMessage(kind, b) != nil {
				return
			}
		}
	default:
		http.NotFound(w, r)
	}
}
