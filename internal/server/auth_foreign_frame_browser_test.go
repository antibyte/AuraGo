package server

import (
	"bytes"
	"fmt"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/proto"
)

// Pages of the desktop ask for everything a page can ask for, and their frames load, move
// on, reload and go back. Whenever Chrome adds the login, AuraGo must take it.
func TestOwnFramesKeepTheirLoginInABrowser(t *testing.T) {
	browser := previewGatewayBrowser(t)
	env := newPortTestEnv(t)
	type request struct{ path, site, dest string }
	var mu sync.Mutex
	sent, taken := map[request]int{}, map[request]int{}
	count := func(in map[request]int, r *http.Request) {
		if cookie, err := r.Cookie(sessionCookieName); err == nil && cookie.Value == env.session {
			mu.Lock()
			defer mu.Unlock()
			in[request{r.URL.Path, r.Header.Get("Sec-Fetch-Site"), r.Header.Get("Sec-Fetch-Dest")}]++
		}
	}
	watch := func(r *http.Request) { count(sent, r) }
	env.watch.Store(&watch)

	// Long enough that the viewer of Chrome can ask for parts of it.
	document := testPDF(4 << 20)
	env.mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		count(taken, r)
		w.Header().Del("X-Frame-Options")
		w.Header().Set("Content-Security-Policy", "frame-ancestors 'self'")
		if strings.HasSuffix(r.URL.Path, ".pdf") {
			w.Header().Set("Content-Type", "application/pdf")
			http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(document))
			return
		}
		w.Header().Set("Content-Type", "text/html")
		_, _ = fmt.Fprintf(w, `<!doctype html><title>own</title><script>parent.postMessage(location.pathname, '*')</script><a href="/next">next</a><form action="/form"></form>`)
	})
	env.mux.HandleFunc("/moved", func(w http.ResponseWriter, r *http.Request) {
		count(taken, r)
		http.Redirect(w, r, "/after", http.StatusFound)
	})
	env.mux.HandleFunc("/worker.js", func(w http.ResponseWriter, r *http.Request) {
		count(taken, r)
		w.Header().Set("Content-Type", "text/javascript")
		_, _ = io.WriteString(w, `addEventListener('install', () => skipWaiting()); addEventListener('activate', (e) => e.waitUntil(clients.claim())); addEventListener('fetch', (e) => e.respondWith(fetch(e.request)))`)
	})
	env.mux.HandleFunc("/top", func(w http.ResponseWriter, r *http.Request) {
		count(taken, r)
		w.Header().Set("Content-Security-Policy", "")
		_, _ = io.WriteString(w, `<!doctype html><title>AuraGo</title><body><script>window.seen=[];addEventListener('message',(e)=>seen.push(e.data))</script>`)
	})

	page := browser.MustPage("about:blank")
	defer page.MustClose()
	if err := page.SetCookies([]*proto.NetworkCookieParam{{Name: sessionCookieName, Value: env.session, URL: env.origin, HTTPOnly: true, SameSite: proto.NetworkCookieSameSiteStrict}}); err != nil {
		t.Fatal(err)
	}
	page.MustNavigate(env.origin + "/top").MustWaitLoad()
	step := func(script string, messages int) {
		t.Helper()
		page.MustEval(`(script) => (0, eval)(script)`, script)
		waitPreviewBrowser(t, page, fmt.Sprintf(`() => seen.length >= %d`, messages))
	}
	step(`window.add=(tag,src,sandbox)=>{const f=document.createElement(tag);if(sandbox!==undefined)f.sandbox=sandbox;f[tag==='object'?'data':'src']=src;document.body.append(f);return f;};window.own=add('iframe','/first')`, 1)
	step(`own.contentWindow.document.querySelector('a').click()`, 2)
	step(`own.contentWindow.document.querySelector('form').submit()`, 3)
	step(`own.contentWindow.location.reload()`, 4)
	step(`own.contentWindow.location.href='/moved'`, 5)
	step(`own.contentWindow.history.back()`, 6)
	step(`add('iframe','/scripts-only','allow-scripts')`, 7)
	step(`add('object','/object');add('embed','/embed')`, 9)
	step(`own.src='/again'`, 10)
	page.MustEval(`() => { add('iframe', '/framed.pdf'); add('embed', '/embedded.pdf'); add('object', '/object.pdf'); }`)
	waitCodeStudioLSP(t, "the documents", func() bool {
		mu.Lock()
		defer mu.Unlock()
		found := 0
		for r := range taken {
			if strings.HasSuffix(r.path, ".pdf") {
				found++
			}
		}
		return found >= 3
	})
	time.Sleep(time.Second) // the viewer asks for the rest
	page.MustEval(authRequestsOfAPage, "", "/own-")
	page.MustEval(`async () => { await navigator.serviceWorker.register('/worker.js'); await navigator.serviceWorker.ready; while (!navigator.serviceWorker.controller) await new Promise((r) => setTimeout(r, 20)); }`)
	page.MustEval(authRequestsOfAPage, "", "/worker-")
	step(`seen.length = 0; add('iframe','/worker-frame')`, 1)
	page.MustNavigate(env.origin + "/worker-page").MustWaitLoad()
	time.Sleep(300 * time.Millisecond)

	mu.Lock()
	defer mu.Unlock()
	for r, n := range sent {
		if taken[r] != n {
			t.Errorf("%+v came %d times with the login, AuraGo took it %d times", r, n, taken[r])
		}
	}
	for _, start := range []string{"/own-", "/worker-"} {
		for _, kind := range authRequestKinds {
			if !slices.ContainsFunc(slices.Collect(maps.Keys(sent)), func(r request) bool { return r.path == start+kind }) {
				t.Errorf("%s%s had no login", start, kind)
			}
		}
	}
	if len(sent) < 12 {
		t.Errorf("only %d kinds of requests: %+v", len(sent), sent)
	}
	t.Logf("requests with the login: %+v", sent)
}

// authRequestKinds are what authRequestsOfAPage asks for below an address.
var authRequestKinds = []string{"fetch", "post", "beacon", "image", "script", "style", "video", "events", "socket"}

const authRequestsOfAPage = `async (host, start) => {
	const until = (run) => new Promise((ok) => { setTimeout(ok, 3000); run(ok); });
	const load = (tag, name, more) => until((ok) => { const e = Object.assign(document.createElement(tag), more); e.onload = e.onerror = ok; e[tag === 'link' ? 'href' : 'src'] = host + start + name; document.body.append(e); });
	const free = { mode: 'no-cors', credentials: 'include' };
	await fetch(host + start + 'fetch', free).catch(() => {});
	await fetch(host + start + 'post', { ...free, method: 'POST', body: 'x' }).catch(() => {});
	navigator.sendBeacon(host + start + 'beacon', 'x');
	await load('img', 'image'); await load('script', 'script'); await load('link', 'style', { rel: 'stylesheet' }); await load('video', 'video');
	await until((ok) => { const e = new EventSource(host + start + 'events', { withCredentials: true }); e.onerror = () => { e.close(); ok(); }; });
	await until((ok) => { const s = new WebSocket((host || location.origin).replace('http', 'ws') + start + 'socket'); s.onclose = ok; });
}`

// Another site that sends such requests on to AuraGo, and a page in a sandbox, get no login.
func TestForeignRequestsHaveNoLoginInABrowser(t *testing.T) {
	browser := previewGatewayBrowser(t)
	env := newPortTestEnv(t)
	var mu sync.Mutex
	arrived, sent, taken := map[string]int{}, map[string]int{}, map[string]int{}
	logged := func(r *http.Request) bool {
		cookie, err := r.Cookie(sessionCookieName)
		return err == nil && cookie.Value == env.session
	}
	watch := func(r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		arrived[r.URL.Path]++
		if logged(r) {
			sent[r.URL.Path]++
		}
	}
	env.watch.Store(&watch)
	env.mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		if taken[r.URL.Path]++; r.URL.Path == "/top" {
			w.Header().Set("Content-Security-Policy", "")
			_, _ = io.WriteString(w, `<!doctype html><title>AuraGo</title><body>`)
		}
	})
	bounce := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, env.origin+r.URL.Path, http.StatusTemporaryRedirect)
	}))
	t.Cleanup(bounce.Close)
	foreign := fmt.Sprintf("https://evil.preview.test:%d", portTestPort(bounce))

	page := browser.MustPage("about:blank")
	defer page.MustClose()
	if err := page.SetCookies([]*proto.NetworkCookieParam{{Name: sessionCookieName, Value: env.session, URL: env.origin, HTTPOnly: true, SameSite: proto.NetworkCookieSameSiteStrict}}); err != nil {
		t.Fatal(err)
	}
	page.MustNavigate(env.origin + "/top").MustWaitLoad()
	page.MustEval(authRequestsOfAPage, foreign, "/foreign-")
	page.MustEval(`(requests, host) => { const f = document.createElement('iframe'); f.sandbox = 'allow-scripts'; f.srcdoc = '<body><script>(' + requests + ')("' + host + '", "/sandbox-")<\/script>'; document.body.append(f); }`, authRequestsOfAPage, env.origin)
	waitPortTestBrowser(t, "the last request of the sandbox", func() bool {
		mu.Lock()
		defer mu.Unlock()
		return arrived["/sandbox-socket"] > 0
	})

	mu.Lock()
	defer mu.Unlock()
	for _, kind := range authRequestKinds {
		// A browser follows no redirect of a WebSocket, and events of another site need its consent.
		if arrived["/foreign-"+kind] == 0 && kind != "socket" && kind != "events" || arrived["/sandbox-"+kind] == 0 {
			t.Errorf("%s did not arrive: %v", kind, arrived)
		}
		if taken["/foreign-"+kind] > 0 || taken["/sandbox-"+kind] > 0 {
			t.Errorf("%s was taken for the user", kind)
		}
		if sent["/sandbox-"+kind] > 0 {
			t.Errorf("Chrome sent the login with %s of a sandbox", kind)
		}
	}
	if sent["/foreign-image"] == 0 {
		t.Errorf("the requests that this test is about have no login anyway: %v", sent)
	}
	t.Logf("arrived %v, with the login %v", arrived, sent)
}

// testPDF returns a document of one page with about size bytes that the page does not use.
func testPDF(size int) []byte {
	var out bytes.Buffer
	var at []int
	out.WriteString("%PDF-1.4\n")
	for i, object := range []string{"<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>",
		fmt.Sprintf("<</Length %d>>stream\n%s\nendstream", size, strings.Repeat("x", size))} {
		at = append(at, out.Len())
		_, _ = fmt.Fprintf(&out, "%d 0 obj\n%s\nendobj\n", i+1, object)
	}
	xref := out.Len()
	_, _ = fmt.Fprintf(&out, "xref\n0 %d\n0000000000 65535 f \n", len(at)+1)
	for _, offset := range at {
		_, _ = fmt.Fprintf(&out, "%010d 00000 n \n", offset)
	}
	_, _ = fmt.Fprintf(&out, "trailer<</Size %d/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF\n", len(at)+1, xref)
	return out.Bytes()
}
