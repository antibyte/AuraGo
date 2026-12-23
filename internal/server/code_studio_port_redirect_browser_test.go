package server

import (
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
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
	browser := previewGatewayBrowser(t)
	var mu sync.Mutex
	var locations []string // by the number in "/to/<n>"
	aurago := ""
	bounce := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { // a foreign host
		mu.Lock()
		defer mu.Unlock()
		http.Redirect(w, r, aurago+"/api/secret?row=foreign"+r.URL.Query().Get("by"), http.StatusFound)
	}))
	t.Cleanup(bounce.Close)
	server := portTestServer(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		if row, ok := strings.CutPrefix(r.URL.Path, "/to/"); ok {
			number, header, _ := strings.Cut(row, "/")
			at, _ := strconv.Atoi(number)
			mu.Lock()
			location := locations[at]
			mu.Unlock()
			switch header {
			case "Location":
				w.Header().Set("Location", location)
				w.WriteHeader(http.StatusFound)
			case "Refresh":
				w.Header().Set("Refresh", "0; url="+location)
			case "meta":
				_, _ = fmt.Fprintf(w, `<meta http-equiv=refresh content="0; url=%s">`, location)
			}
			return
		}
		_, _ = fmt.Fprintf(w, `<!doctype html><title>port</title><script>parent.postMessage({inside:%q}, '*')</script>`, r.URL.RequestURI())
	})

	eachPortTestMode(t, func(t *testing.T, mode string) {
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
		}
		scheme, authority, _ := strings.Cut(origin, "://")
		upwards := []string{"../../../api/secret", "/../../../api/secret", "/%2e%2e/%2E%2e/%2e%2e/api/secret", `..\..\..\api\secret`, "/.\t./.\t./../api/secret", scheme + ":../../../api/secret"}
		named := []string{origin + "/api/secret", "//" + authority + "/api/secret", `/\` + authority + "/api/secret", "/\t/" + authority + "/api/secret", scheme + ":///" + authority + "/api/secret", strings.ToUpper(scheme) + "://x@" + authority + "/api/secret"}
		mu.Lock()
		aurago = origin
		locations = nil
		for i, location := range slices.Concat(upwards, named) {
			locations = append(locations, fmt.Sprintf("%s?row=%d", location, i))
		}
		all := len(locations)
		evil := "https://evil.preview.test:" + strconv.Itoa(portTestPort(bounce)) + "/"
		locations = append(locations, evil, evil+"?by=+page", origin+"/api/secret?row=meta", origin+"/api/secret?row=direct", evil+"?by=+frame", evil+"?by=+refresh")
		mu.Unlock()
		foreign, foreignByPage, meta, direct, foreignFrame := all, all+1, all+2, all+3, all+4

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
		// The way through a foreign host is open, and Chrome adds the cookie at its end. In a
		// frame AuraGo does not take it for the user.
		for i, header := range []string{"Location", "Refresh"} {
			row := []string{"foreign frame", "foreign refresh"}[i]
			frames.MustEval(`(src) => { const f = document.createElement('iframe'); f.src = src; document.body.append(f); }`, open(fmt.Sprintf("/to/%d/%s", foreignFrame+i, header)))
			waitCodeStudioLSP(t, "the "+row, func() bool { return requests()[row].all > 0 })
			got := requests()[row]
			if got.login != 0 || header == "Location" && got.strict == 0 {
				t.Errorf("%s: %+v", row, got)
			}
			mu.Lock()
			delete(seen, row)
			mu.Unlock()
			t.Logf("%s: %+v", row, got)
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
		// Not prevented in a tab: the server sends the browser to a foreign host, and that one
		// sends it to AuraGo. Only if the page itself goes there, the login stays away.
		visit(open(fmt.Sprintf("/to/%d/Location", foreign)))
		visit(open(fmt.Sprintf("/to/%d/meta", foreignByPage)))
		if got := requests()["foreign page"]; got.strict != 0 {
			t.Errorf("a page that left by itself had the login on its way back: %+v", got)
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
