package server

import (
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/proto"
)

// AuraGo itself opens the page of a port, so to a browser a redirect of that page is one of
// AuraGo, and it adds even a cookie with SameSite=Strict. Opt-in like
// TestCodeStudioPortsInABrowser.

// portRedirectSeen counts the requests for a page of AuraGo, those with a cookie, and
// those that AuraGo took for the user.
type portRedirectSeen struct{ all, strict, lax, login int }

func TestCodeStudioPortRedirectsInABrowser(t *testing.T) {
	var mu sync.Mutex
	var locations []string // by the number in "/to/<n>"
	aurago := ""
	bounce := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { // a foreign host
		mu.Lock()
		defer mu.Unlock()
		http.Redirect(w, r, aurago+"/api/secret?row=foreign"+r.URL.Query().Get("by"), http.StatusFound)
	}))
	t.Cleanup(bounce.Close)
	second := map[string]bool{}
	server := portTestServer(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		if row, ok := strings.CutPrefix(r.URL.Path, "/to/"); ok {
			number, header, _ := strings.Cut(row, "/")
			at, _ := strconv.Atoi(number)
			mu.Lock()
			location := locations[at]
			if header == "later" { // the first time a page, then a redirect
				if second[location] {
					header = "Location"
				}
				second[location] = true
			}
			mu.Unlock()
			switch header {
			case "Location":
				w.Header().Set("Location", location)
				w.WriteHeader(http.StatusFound)
			case "link":
				_, _ = io.WriteString(w, `<title>link</title><a href="Location">x</a><script>document.querySelector('a').click()</script>`)
			case "form":
				if r.Method == http.MethodPost {
					w.Header().Set("Location", location)
					w.WriteHeader(http.StatusTemporaryRedirect)
					return
				}
				_, _ = io.WriteString(w, `<title>form</title><form method="post"><input name="a" value="1"></form><script>document.forms[0].submit()</script>`)
			case "later":
				_, _ = io.WriteString(w, `<title>later</title>`)
			case "worker":
				_, _ = io.WriteString(w, `<title>worker</title><script>(async () => { await navigator.serviceWorker.register('/worker.js'); await navigator.serviceWorker.ready;
while (!navigator.serviceWorker.controller) await new Promise((r) => setTimeout(r, 20)); document.title = 'works'; })()</script>`)
			case "Refresh":
				w.Header().Set("Refresh", "0; url="+location)
			case "meta":
				_, _ = fmt.Fprintf(w, `<meta http-equiv=refresh content="0; url=%s">`, location)
			}
			return
		}
		if r.URL.Path == "/worker.js" {
			w.Header().Set("Content-Type", "text/javascript")
			_, _ = io.WriteString(w, `addEventListener('install', () => skipWaiting()); addEventListener('activate', (e) => e.waitUntil(clients.claim()));
addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request)); });`)
			return
		}
		_, _ = fmt.Fprintf(w, `<!doctype html><title>port</title><script>parent.postMessage({inside:%q}, '*')</script>`, r.URL.RequestURI())
	})

	eachPortTestPlace(t, func(t *testing.T, mode string, lan bool) {
		browser := previewGatewayBrowser(t) // one for each, because its time is limited
		env := newPortTestEnv(t, server)
		env.mux.HandleFunc("/frames", func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/html")
			_, _ = io.WriteString(w, `<!doctype html><title>AuraGo</title><script>window.seen=[];addEventListener('message',(e)=>seen.push(e.data.code||e.data.inside))</script>`)
		})
		seen := map[string]portRedirectSeen{}
		watch := func(r *http.Request) {
			if r.URL.Path != "/api/secret" || strings.HasPrefix(r.Host, codeStudioPortHostPrefix) || strings.Contains(r.Host, ".preview.test") {
				return // the last two are hosts of the page
			}
			strict, _ := r.Cookie(sessionCookieName)
			lax, _ := r.Cookie("lax")
			mu.Lock()
			defer mu.Unlock()
			row := seen[r.URL.Query().Get("row")]
			row.all++
			if strict != nil {
				row.strict++
			}
			if lax != nil {
				row.lax++
			}
			seen[r.URL.Query().Get("row")] = row
		}
		env.watch.Store(&watch)
		env.mux.HandleFunc("/api/secret", func(_ http.ResponseWriter, r *http.Request) { // behind the login
			mu.Lock()
			defer mu.Unlock()
			row := seen[r.URL.Query().Get("row")]
			row.login++
			seen[r.URL.Query().Get("row")] = row
		})
		agent, origin := portTestChrome, env.origin
		switch mode {
		case codeStudioPortGateway:
			env.CfgMu.Lock()
			env.Cfg.Server.PreviewDomain, env.Cfg.Server.PreviewEnabled, env.Cfg.Server.HTTPS.Domain = "preview.test", true, "aura.test"
			env.CfgMu.Unlock()
			origin = "https://aura.test" + env.secure[strings.LastIndexByte(env.secure, ':'):]
		case codeStudioPortPath:
			agent = portTestSafari
			if lan {
				origin = portTestLAN(env)
			}
		}
		scheme, authority, _ := strings.Cut(origin, "://")
		upwards := []string{"../../../api/secret", "/../../../api/secret", "/%2e%2e/%2E%2e/%2e%2e/api/secret", `..\..\..\api\secret`, "/.\t./.\t./../api/secret", scheme + ":../../../api/secret"}
		named := []string{origin + "/api/secret", "//" + authority + "/api/secret", `/\` + authority + "/api/secret", "/\t/" + authority + "/api/secret", scheme + ":///" + authority + "/api/secret", strings.ToUpper(scheme) + "://x@" + authority + "/api/secret"}
		mu.Lock()
		aurago = origin
		clear(second)
		locations = nil
		for i, location := range slices.Concat(upwards, named) {
			locations = append(locations, fmt.Sprintf("%s?row=%d", location, i))
		}
		all := len(locations)
		evil := "https://evil.preview.test:" + strconv.Itoa(portTestPort(bounce)) + "/"
		locations = append(locations, origin+"/api/secret?row=meta", origin+"/api/secret?row=direct")
		meta, direct := all, all+1
		foreign := map[string]int{} // rows that lead over the foreign host
		for _, row := range []string{"frame", "refresh frame", "tab", "refresh", "page", "link", "form", "reload", "worker", "server"} {
			foreign[row] = len(locations)
			locations = append(locations, evil+"?by=+"+url.QueryEscape(row))
		}
		mu.Unlock()

		page := func() *rod.Page {
			page := browser.MustPage("about:blank")
			secure := strings.HasPrefix(origin, "https")
			if err := page.SetCookies([]*proto.NetworkCookieParam{
				{Name: sessionCookieName, Value: env.session, URL: origin, HTTPOnly: true, Secure: secure, SameSite: proto.NetworkCookieSameSiteStrict},
				{Name: "lax", Value: "1", URL: origin, HTTPOnly: true, Secure: secure, SameSite: proto.NetworkCookieSameSiteLax},
			}); err != nil {
				t.Fatal(err)
			}
			return page.MustNavigate(origin + "/frames").MustWaitLoad()
		}
		open := func(path string) string {
			address := env.request(t, mode, origin, portTestPort(server), path, env.session, agent).URL
			if mode == codeStudioPortPath {
				address = origin + address
			}
			return address
		}
		requests := func() map[string]portRedirectSeen {
			mu.Lock()
			defer mu.Unlock()
			return maps.Clone(seen)
		}

		// In frames: an answer that is refused tells its code, one that stays shows the page.
		frames := page()
		var want []string
		for i := range all {
			for _, header := range []string{"Location", "Refresh"} {
				if i < len(upwards) || mode == codeStudioPortPath {
					want = append(want, fmt.Sprintf("/api/secret?row=%d", i))
				} else {
					want = append(want, "port_redirect_blocked")
				}
				frames.MustEval(`(src, sandbox) => { const f = document.createElement('iframe'); if (sandbox) f.sandbox = sandbox; f.src = src; document.body.append(f); }`,
					open(fmt.Sprintf("/to/%d/%s", i, header)), map[bool]string{true: "allow-scripts allow-forms allow-modals allow-popups allow-downloads"}[mode == codeStudioPortPath])
			}
		}
		waitPreviewBrowser(t, frames, fmt.Sprintf(`() => seen.length >= %d`, len(want)))
		var got []string
		if err := json.Unmarshal([]byte(frames.MustEval(`() => JSON.stringify(seen)`).Str()), &got); err != nil {
			t.Fatal(err)
		}
		slices.Sort(got)
		slices.Sort(want)
		if !slices.Equal(got, want) {
			t.Errorf("the frames show %q, want %q", got, want)
		}
		// Over a foreign host. If the way to it began at AuraGo, Chrome would add the cookie at
		// its end, so it must not even arrive: by plain HTTP, AuraGo could not tell.
		stranger := func(row string) {
			t.Helper()
			waitPortTestBrowser(t, "the foreign "+row, func() bool { return requests()["foreign "+row].all > 0 })
			mu.Lock()
			defer mu.Unlock()
			got := seen["foreign "+row]
			if delete(seen, "foreign "+row); got.strict != 0 || got.login != 0 {
				t.Errorf("foreign %s: %+v", row, got)
			}
			t.Logf("foreign %s: %+v", row, got)
		}
		for row, header := range map[string]string{"frame": "Location", "refresh frame": "Refresh"} {
			frames.MustEval(`(src) => { const f = document.createElement('iframe'); f.src = src; document.body.append(f); }`, open(fmt.Sprintf("/to/%d/%s", foreign[row], header)))
			stranger(row)
		}
		frames.MustClose()

		// In a tab, opened by the page of AuraGo.
		visit := func(address string) (title, text string) {
			tab := page()
			defer tab.MustClose()
			tab.MustEval(`(to) => { setTimeout(() => { location.href = to; }); }`, address)
			waitPreviewBrowser(t, tab, `() => document.title !== 'AuraGo' && document.readyState === 'complete'`)
			time.Sleep(300 * time.Millisecond) // a refresh follows
			_ = tab.WaitLoad()
			return tab.MustEval(`() => document.title`).Str(), tab.MustEval(`() => document.body?.innerText ?? ''`).Str()
		}
		for _, i := range []int{0, 1, 2, len(upwards), len(upwards) + 1, len(upwards) + 2} {
			for _, header := range []string{"Location", "Refresh"} {
				title, text := visit(open(fmt.Sprintf("/to/%d/%s", i, header)))
				if stays := i < len(upwards) || mode == codeStudioPortPath; stays != (title == "port") || stays == strings.Contains(text, "redirect was stopped") {
					t.Errorf("%s %q in a tab shows %q %q", header, locations[i], title, text)
				}
			}
		}
		if got := requests(); len(got) != 0 {
			t.Errorf("redirects reached AuraGo: %+v", got)
		}

		// A page that moves on by itself is a stranger for the browser: no strict cookie.
		visit(open(fmt.Sprintf("/to/%d/meta", meta)))
		if got := requests()["meta"]; got.strict != 0 {
			t.Errorf("a page that moved on by itself had the login: %+v", got)
		}
		// Without the check: the server itself, not through AuraGo.
		visit(fmt.Sprintf("http://localhost:%d/to/%d/Location", portTestPort(server), direct))
		if got := requests()["direct"]; got.strict == 0 || got.login == 0 {
			t.Errorf("the redirect that this test is about does nothing: %+v", got)
		}
		visit(fmt.Sprintf("http://localhost:%d/to/%d/Location", portTestPort(server), foreign["server"]))
		if got := requests()["foreign server"]; got.strict == 0 || got.login == 0 {
			t.Errorf("the way over a foreign host that this test is about does nothing: %+v", got)
		}
		for row, how := range map[string]string{"tab": "Location", "refresh": "Refresh", "page": "meta", "link": "link", "form": "form"} {
			visit(open(fmt.Sprintf("/to/%d/%s", foreign[row], how)))
			stranger(row)
		}
		// A page that AuraGo has opened keeps its beginning when it is loaded again.
		tab := page()
		tab.MustEval(`(to) => { setTimeout(() => { location.href = to; }); }`, open(fmt.Sprintf("/to/%d/later", foreign["reload"])))
		waitPreviewBrowser(t, tab, `() => document.title === 'later'`)
		if err := (proto.PageReload{}).Call(tab); err != nil {
			t.Fatal(err)
		}
		stranger("reload")
		tab.MustClose()
		if mode != codeStudioPortPath { // there are no workers
			tab := page()
			tab.MustEval(`(to) => { setTimeout(() => { location.href = to; }); }`, open(fmt.Sprintf("/to/%d/worker", foreign["worker"])))
			waitPreviewBrowser(t, tab, `() => document.title === 'works'`)
			tab.MustClose()
			visit(open(fmt.Sprintf("/to/%d/Location", foreign["worker"])))
			stranger("worker")
		}
		t.Logf("what reached AuraGo: %+v", requests())
	})
}

// What follow returns must mean the same to a browser as what the server has sent.
func TestCodeStudioPortAddressesAgreeWithTheBrowser(t *testing.T) {
	browser := previewGatewayBrowser(t)
	var texts []string
	for _, tc := range portRedirectTests {
		texts = append(texts, tc.in)
	}
	parts := []string{"/", "/", `\`, "..", "%2e", "%2E.", ".", "a", "B", "?", "#", ":", "@", "http:", "https:", "HTTPS:", "//", "localhost", "aurago.example.org", ":5173", ":443", ":80", ":0", ":", "\t", "\n", " ", "\x01",
		"%", "%41", "%zz", "%2f", "[::1]", "[::ffff:127.0.0.1]", "127.1", "0x7f", "0177", "1", ".", "\u3002", "\uff41", "\u00ad", "\u00e4", "xn--", "\"", "<", ">", "|", "^", "{", "'", "mailto:", "&", "=", "-", "_", "+", ";", ","}
	random := rand.New(rand.NewPCG(3, 4))
	for range 40_000 {
		text := ""
		for range 1 + random.IntN(7) {
			text += parts[random.IntN(len(parts))]
		}
		texts = append(texts, text)
	}
	page := browser.MustPage("about:blank")
	for _, scheme := range []string{"https", "http"} {
		base := codeStudioPortAddress{scheme: scheme, host: "localhost", port: "5173", path: "/app/page", query: "?q=1"}
		type pair struct {
			Raw, Mine string
			Valid     bool
		}
		pairs := make([]pair, len(texts))
		for i, text := range texts {
			to, ok := base.resolve(text)
			pairs[i] = pair{text, "", ok}
			if ok {
				pairs[i].Mine = to.String()
			}
		}
		text := page.MustEval(`(pairs, base) => {
			const read = (text, base) => { try { return new URL(text, base).href; } catch { return null; } };
			const wrong = [], strict = [];
			let files = 0;
			for (const { Raw, Mine, Valid } of pairs) {
				const want = read(Raw, base);
				// Chrome on Windows reads drives and shares from a| and two backslashes. No redirect leads there.
				if (want?.startsWith('file:') || (Valid && want === null && read(Raw.replaceAll('\\', '/'), base) === read(Mine))) { files++; continue; }
				if (Valid ? read(Mine) !== want && !(want === null && !/^https?:/.test(Mine)) : want !== null) (Valid ? wrong : strict).push([Raw, Mine, want]);
			}
			return JSON.stringify({ wrong: wrong.length, examples: wrong.slice(0, 20), strict: strict.length, refused: strict.slice(0, 10), files });
		}`, pairs, base.String()).Str()
		var result struct {
			Wrong, Strict, Files int
			Examples, Refused    [][]any
		}
		if err := json.Unmarshal([]byte(text), &result); err != nil {
			t.Fatal(err)
		}
		if result.Wrong > 0 {
			t.Errorf("%s: %d of %d addresses mean something else: %q", scheme, result.Wrong, len(texts), result.Examples)
		}
		t.Logf("%s: %d addresses agree, %d are files on Windows, %d are refused although the browser takes them: %q", scheme,
			len(texts)-result.Wrong-result.Strict-result.Files, result.Files, result.Strict, result.Refused)
	}
}
