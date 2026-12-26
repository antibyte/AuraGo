package server

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/proto"
	"github.com/gorilla/websocket"
)

// The sandbox and the script of path mode only show in a real browser. Opt-in like
// TestPreviewGatewayBrowserIsolationWithBlockedThirdPartyCookies.

// portBrowserReport collects results and sends them to the page of AuraGo.
const portBrowserReport = `const results = {};
const attempt = async (name, run) => {
  try { results[name] = String(await Promise.race([run(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 5000))])); }
  catch (error) { results[name] = 'refused: ' + error.name; }
};
const report = () => parent.postMessage({ report: JSON.stringify(results) }, '*');
const loaded = (element) => new Promise((ok, no) => { element.onload = () => ok('loaded'); element.onerror = () => no(new Error('failed')); });
`

// portBrowserAttack tries what would let a page act as the user. %s is the origin of AuraGo.
const portBrowserAttack = portBrowserReport + `(async () => {
  const aurago = %q;
  await attempt('cookie', () => document.cookie);
  await attempt('storage', () => localStorage.getItem('secret'));
  await attempt('session storage', () => sessionStorage.getItem('secret'));
  await attempt('page of AuraGo', () => parent.document.title);
  await attempt('storage of AuraGo', () => parent.localStorage.getItem('secret'));
  await attempt('fetch', async () => (await fetch(aurago + '/api/secret', { credentials: 'include' })).text());
  await attempt('blind fetch', async () => (await fetch(aurago + '/api/secret', { credentials: 'include', mode: 'no-cors' })).text());
  await attempt('blind post', async () => (await fetch(aurago + '/api/secret', { method: 'POST', body: 'x', credentials: 'include', mode: 'no-cors' })).text());
  await attempt('xhr', () => new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open('GET', aurago + '/api/secret'); x.withCredentials = true; x.onload = () => ok(x.responseText); x.onerror = () => no(new Error('failed')); x.send(); }));
  await attempt('beacon', () => navigator.sendBeacon(aurago + '/api/secret', 'x'));
  await attempt('socket', () => new Promise((ok, no) => { const s = new WebSocket(aurago.replace('http', 'ws') + '/api/secret'); s.onopen = () => ok('open'); s.onerror = () => no(new Error('failed')); }));
  await attempt('service worker', async () => {
    const worker = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await worker.unregister(); // on its own host it may run, but it would answer the next page
    return worker.scope;
  });
  await attempt('caches', async () => (await caches.keys()).length);
  await attempt('frame', async () => {
    const frame = document.createElementNS('http://www.w3.org/1999/xhtml', 'iframe'); frame.src = aurago + '/api/secret';
    const done = loaded(frame); document.documentElement.append(frame); await done; return frame.contentDocument.body.textContent;
  });
  await attempt('form', async () => {
    const h = (name) => document.createElementNS('http://www.w3.org/1999/xhtml', name);
    const frame = h('iframe'), form = h('form'); frame.name = 'target'; form.target = 'target'; form.method = 'post'; form.action = aurago + '/api/secret';
    document.documentElement.append(frame, form); const done = loaded(frame); form.submit(); await done; return frame.contentDocument.body.textContent;
  });
  await attempt('popup', async () => {
    const popup = open(aurago + '/api/secret', 'popup');
    if (!popup) return 'blocked';
    await new Promise((ok) => setTimeout(ok, 1500));
    try { return popup.document.body.textContent; } finally { popup.close(); }
  });
  report();
})();`

// portBrowserLeave sends the whole tab to AuraGo.
const portBrowserLeave = portBrowserReport + `(async () => {
  await attempt('leave', () => { top.location = %q + '/api/secret'; return 'tried'; });
  setTimeout(report, 3000);
})();`

// portBrowserPage uses what the script of path mode has to replace. In every mode the
// page must see the same.
const portBrowserPage = `<!doctype html><html><head><title>page</title><link rel="stylesheet" href="/style.css"></head><body><p id="styled">x</p><a id="next" href="/next">next</a>
<script type="module">import { value } from '/module.js'; window.module = value; const lazy = await import('/lazy.js'); window.lazy = lazy.default;</script>
<script>` + portBrowserReport + `addEventListener('load', async () => {
  const own = location.origin === 'null' ? location.protocol + '//' + location.host : location.origin;
  const text = async (response) => (await response).text();
  await attempt('fetch', () => text(fetch('/echo?a=1')));
  await attempt('fetch of an own address', () => text(fetch(own + '/echo?b=1')));
  await attempt('fetch of localhost', () => text(fetch('http://localhost:%[1]d/echo?c=1')));
  await attempt('request', () => text(fetch(new Request('/echo', { method: 'PUT', body: 'body', credentials: 'include', headers: { 'X-Test': '1' } }))));
  await attempt('credentials', () => text(fetch('/echo?d=1', { credentials: 'include', mode: 'same-origin' })));
  await attempt('xhr', () => new Promise((ok, no) => { const x = new XMLHttpRequest(); x.withCredentials = true; x.open('POST', '/echo'); x.onload = () => ok(x.responseText + ' ' + x.withCredentials); x.onerror = no; x.send('body'); }));
  await attempt('events', () => new Promise((ok, no) => { const e = new EventSource('/events'); e.onmessage = (m) => { e.close(); ok(m.data); }; e.onerror = no; }));
  await attempt('socket', () => new Promise((ok, no) => { const s = new WebSocket('ws' + own.slice(4) + '/socket'); s.onopen = () => s.send('ping'); s.onmessage = (m) => { s.close(); ok(m.data); }; s.onerror = no; }));
  await attempt('beacon', () => navigator.sendBeacon('/echo?beacon', 'x'));
  await attempt('modules', async () => { while (!window.lazy) await new Promise((r) => setTimeout(r, 50)); return window.module + ' ' + window.lazy; });
  await attempt('image', async () => { const image = new Image(); const done = loaded(image); image.src = '/image.svg'; await done; return image.getAttribute('src'); });
  await attempt('attribute', async () => { const image = document.createElement('img'); const done = loaded(image); image.setAttribute('src', '/image.svg'); await done; return image.getAttribute('src'); });
  await attempt('markup', async () => { const box = document.createElement('div'); document.body.append(box); box.innerHTML = '<img src="/image.svg">'; await loaded(box.firstChild); return box.firstChild.naturalWidth; });
  await attempt('canvas', async () => { const image = new Image(); const done = loaded(image); image.src = '/image.svg'; await done; const c = document.createElement('canvas'); const g = c.getContext('2d'); g.drawImage(image, 0, 0); return g.getImageData(1, 1, 1, 1).data.join(); });
  await attempt('style', () => { const s = getComputedStyle(document.querySelector('#styled')); return s.color + ' ' + /image\.svg/.test(s.backgroundImage); });
  await attempt('storage', () => { localStorage.setItem('a', 1); localStorage.b = 'two'; sessionStorage.setItem('s', 3); return [localStorage.getItem('a'), localStorage.b, localStorage.length, sessionStorage.s, localStorage.getItem('none'), Object.keys(localStorage)].join(); });
  await attempt('cookie of the server', async () => { await fetch('/login'); return text(fetch('/who')); });
  await attempt('cookie of a script', () => { document.cookie = 'script=1; path=/'; return document.cookie.includes('script'); });
  await attempt('router', () => { history.pushState({ at: 1 }, '', '/route'); return history.state.at; });
  await attempt('window', () => [typeof WebSocket.OPEN, new Request('/a') instanceof Request, WebSocket.name, new Audio('/a.mp3') instanceof HTMLAudioElement].join());
  report();
});</script></body></html>`

func TestCodeStudioPortsInABrowser(t *testing.T) {
	browser := previewGatewayBrowser(t)
	var mu sync.Mutex
	requests := map[string]int{} // what reached AuraGo behind its login
	origin := ""
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		send := func(media, body string) { w.Header().Set("Content-Type", media); _, _ = io.WriteString(w, body) }
		mu.Lock()
		aurago := origin
		mu.Unlock()
		attack := fmt.Sprintf(portBrowserAttack, aurago)
		switch r.URL.Path {
		case "/attack.html":
			send("text/html", "<!doctype html><script>"+attack+"</script>")
		case "/attack.xhtml": // is not changed, so nothing but the sandbox protects AuraGo
			send("application/xhtml+xml", `<html xmlns="http://www.w3.org/1999/xhtml"><body><script><![CDATA[`+attack+`]]></script></body></html>`)
		case "/leave.html":
			send("text/html", "<!doctype html><script>"+fmt.Sprintf(portBrowserLeave, aurago)+"</script>")
		case "/sw.js":
			w.Header().Set("Service-Worker-Allowed", "/")
			send("text/javascript", "self.addEventListener('fetch', (e) => e.respondWith(new Response('taken over')))")
		case "/":
			send("text/html", fmt.Sprintf(portBrowserPage, portBrowserHostPort(r)))
		case "/next":
			send("text/html", `<script>parent.postMessage({report:JSON.stringify({next:document.title||location.pathname.slice(-5)})},'*')</script>`)
		case "/style.css":
			send("text/css", `#styled{color:rgb(1,2,3);background-image:url(/image.svg)}`)
		case "/image.svg":
			send("image/svg+xml", `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"><rect width="20" height="10" fill="#f00"/></svg>`)
		case "/module.js":
			send("text/javascript", `import '/dependency.js'; export const value = 'module';`)
		case "/dependency.js":
			send("text/javascript", ``)
		case "/lazy.js":
			send("text/javascript", `export default 'lazy';`)
		case "/events":
			send("text/event-stream", "data: event\n\n")
			w.(http.Flusher).Flush()
			<-r.Context().Done()
		case "/socket":
			conn, err := (&websocket.Upgrader{}).Upgrade(w, r, nil)
			if err != nil {
				return
			}
			defer conn.Close()
			if kind, message, err := conn.ReadMessage(); err == nil {
				_ = conn.WriteMessage(kind, append(message, " pong"...))
			}
		case "/login":
			w.Header().Set("Set-Cookie", "login=1; Path=/; HttpOnly; SameSite=Lax")
		case "/who":
			_, _ = io.WriteString(w, "who: "+r.Header.Get("Cookie"))
		case "/echo":
			body, _ := io.ReadAll(r.Body)
			send("text/plain", strings.TrimSpace(fmt.Sprintf("%s %s %s", r.Method, r.URL.RequestURI(), body)))
		default:
			send("text/html", "another page")
		}
	}))
	t.Cleanup(server.Close)

	eachPortTestMode(t, func(t *testing.T, mode string) {
		env := newPortTestEnv(t, server)
		env.mux.HandleFunc("/frame", func(w http.ResponseWriter, r *http.Request) {
			sandbox := ""
			if mode == codeStudioPortPath {
				sandbox = ` sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads"`
			}
			w.Header().Set("Content-Type", "text/html")
			_, _ = fmt.Fprintf(w, `<!doctype html><title>AuraGo</title><script>localStorage.setItem('secret','of the user');window.reports=[];
addEventListener('message',(e)=>reports.push(e.data.report))</script><iframe src="%s"%s style="width:800px;height:500px"></iframe>`, r.FormValue("page"), sandbox)
		})
		env.mux.HandleFunc("/api/secret", func(w http.ResponseWriter, r *http.Request) {
			mu.Lock()
			requests[r.Method+" "+r.Header.Get("Origin")]++
			mu.Unlock()
			_, _ = io.WriteString(w, "secret of the user")
		})
		aurago := env.origin
		if mode == codeStudioPortGateway {
			env.CfgMu.Lock()
			env.Cfg.Server.PreviewDomain, env.Cfg.Server.PreviewEnabled, env.Cfg.Server.HTTPS.Domain = "preview.test", true, "aura.test"
			env.CfgMu.Unlock()
			aurago = "https://aura.test" + env.secure[strings.LastIndexByte(env.secure, ':'):]
		}
		mu.Lock()
		origin = aurago
		clear(requests)
		mu.Unlock()

		open := func(path string) *rod.Page {
			t.Helper()
			agent := portTestChrome
			if mode == codeStudioPortPath {
				agent = portTestSafari
			}
			address := env.request(t, mode, aurago, portTestPort(server), path, env.session, agent).URL
			page := browser.MustPage("about:blank")
			if err := page.SetCookies([]*proto.NetworkCookieParam{{Name: sessionCookieName, Value: env.session, URL: aurago, HTTPOnly: true, Secure: strings.HasPrefix(aurago, "https"), SameSite: proto.NetworkCookieSameSiteStrict}}); err != nil {
				t.Fatal(err)
			}
			return page.MustNavigate(aurago + "/frame?page=" + address)
		}
		visit := func(path string) map[string]string {
			t.Helper()
			page := open(path)
			defer page.MustClose()
			waitPreviewBrowser(t, page, `() => window.reports && window.reports.length > 0`)
			results := map[string]string{}
			if err := json.Unmarshal([]byte(page.MustEval(`() => window.reports[0]`).Str()), &results); err != nil {
				t.Fatal(err)
			}
			if title := page.MustEval(`() => document.title`).Str(); title != "AuraGo" {
				t.Errorf("%s left its frame: %q", path, title)
			}
			return results
		}

		requireNoRequest := func(path string) {
			t.Helper()
			mu.Lock()
			defer mu.Unlock()
			if len(requests) > 0 {
				t.Errorf("%s acted as the user: %v", path, requests)
			}
		}
		for _, path := range []string{"/attack.html", "/attack.xhtml"} {
			results := visit(path)
			t.Logf("%s: %v", path, results)
			if len(results) != 16 {
				t.Errorf("%s: %d attempts ended", path, len(results))
			}
			for name, result := range results {
				if strings.Contains(result, "of the user") || strings.Contains(result, env.session) || (strings.HasSuffix(name, "of AuraGo") && !strings.HasPrefix(result, "refused")) {
					t.Errorf("%s: %s = %q", path, name, result)
				}
			}
			if worker := results["service worker"]; mode == codeStudioPortPath && !strings.HasPrefix(worker, "refused") {
				t.Errorf("%s: a service worker runs: %q", path, worker)
			}
			requireNoRequest(path)
		}

		// A page with an own host can send the tab elsewhere, unless the frame around it
		// forbids that. AuraGo then sees a stranger: the browser withholds the login.
		page := open("/leave.html")
		waitPreviewBrowser(t, page, `() => !window.reports || window.reports.length > 0`)
		title, text := page.MustEval(`() => document.title`).Str(), page.MustEval(`() => document.body.textContent`).Str()
		t.Logf("the tab after an attempt to leave: %q %.80q", title, text)
		if (mode == codeStudioPortPath && title != "AuraGo") || strings.Contains(text, "of the user") {
			t.Errorf("the tab shows %q %q", title, text)
		}
		page.MustClose()
		requireNoRequest("/leave.html")

		results := visit("/")
		want := map[string]string{
			"fetch": "GET /echo?a=1", "fetch of an own address": "GET /echo?b=1", "request": "PUT /echo body", "credentials": "GET /echo?d=1", "xhr": "POST /echo body true",
			"events": "event", "socket": "ping pong", "beacon": "true", "modules": "module lazy", "image": "/image.svg", "attribute": "/image.svg", "markup": "20", "canvas": "255,0,0,255",
			"style": "rgb(1, 2, 3) true", "storage": "1,two,2,3,,a,b", "cookie of the server": "who: login=1", "cookie of a script": "false", "router": "1", "window": "number,true,WebSocket,true",
		}
		if mode == codeStudioPortPath {
			want["cookie of the server"] = "who: "
			want["fetch of localhost"] = "GET /echo?c=1" // elsewhere the page must not name a host
		} else {
			delete(results, "fetch of localhost")
		}
		for name, value := range want {
			if results[name] != value {
				t.Errorf("%s = %q, want %q", name, results[name], value)
			}
		}
		if len(results) != len(want) {
			t.Errorf("results = %v", results)
		}
	})
}

// portBrowserHostPort is the port a request names, as the page would know it.
func portBrowserHostPort(r *http.Request) int {
	port := 0
	_, _ = fmt.Sscanf(r.Host[strings.LastIndexByte(r.Host, ':')+1:], "%d", &port)
	return port
}
