package server

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/proto"
)

// An app that is being developed signs its user in at another host and gets him back at
// the address of its preview. Opt-in like TestCodeStudioPortsInABrowser.
func TestCodeStudioPortSignInInABrowser(t *testing.T) {
	browser := previewGatewayBrowser(t)
	var mu sync.Mutex
	var base string // of the app, as its developer has registered it
	states := map[string]bool{}
	downloads := 0

	provider := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		back := func() string {
			return r.FormValue("redirect_uri") + "?" + url.Values{"code": {"42"}, "state": {r.FormValue("state")}}.Encode()
		}
		switch r.URL.Path {
		case "/authorize":
			w.Header().Set("Content-Type", "text/html")
			_, _ = fmt.Fprintf(w, `<!doctype html><title>provider</title><a id="allow" href="/allow?%s">Allow</a><script>if (parent !== window) document.querySelector('a').click()</script>`, r.URL.RawQuery)
		case "/allow":
			http.Redirect(w, r, back(), http.StatusFound)
		case "/file.zip":
			mu.Lock()
			downloads++
			mu.Unlock()
			w.Header().Set("Content-Disposition", `attachment; filename="file.zip"`)
			_, _ = io.WriteString(w, "PK")
		}
	}))
	t.Cleanup(provider.Close)
	foreign := "https://login.localhost:" + strconv.Itoa(portTestPort(provider))

	app := portTestServer(t, func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		// Without cookies, in path mode, an app has only its own memory.
		signedIn := base != "" && states["done"]
		if cookie, err := r.Cookie("session"); err == nil && cookie.Value == "42" {
			signedIn = true
		}
		w.Header().Set("Content-Type", "text/html")
		switch r.URL.Path {
		case "/":
			_, _ = io.WriteString(w, `<!doctype html><title>app</title><a id="in" href="/login">Sign in</a><a id="file" href="/download">Download</a>`)
		case "/private", "/login":
			if signedIn && r.URL.Path == "/private" {
				_, _ = io.WriteString(w, `<!doctype html><title>private</title><script>parent.postMessage('private', '*')</script>`)
				return
			}
			state := fmt.Sprint("state-", len(states))
			states[state] = true
			w.Header().Set("Set-Cookie", "state="+state+"; Path=/; HttpOnly; SameSite=Lax")
			http.Redirect(w, r, foreign+"/authorize?"+url.Values{"redirect_uri": {base + "/callback"}, "state": {state}}.Encode(), http.StatusFound)
		case "/callback":
			state := r.FormValue("state")
			cookie, err := r.Cookie("state")
			if r.FormValue("code") != "42" || !states[state] || (err == nil && cookie.Value != state) || (err != nil && !strings.Contains(base, codeStudioPortPrefix)) {
				w.WriteHeader(http.StatusBadRequest)
				_, _ = fmt.Fprintf(w, `<title>refused</title>%s, cookies %q`, r.URL.RawQuery, r.Header.Values("Cookie"))
				return
			}
			states["done"] = err != nil
			w.Header().Set("Set-Cookie", "session=42; Path=/; HttpOnly; SameSite=Lax")
			http.Redirect(w, r, "/private", http.StatusSeeOther)
		case "/download":
			http.Redirect(w, r, foreign+"/file.zip", http.StatusFound)
		}
	})

	eachPortTestPlace(t, func(t *testing.T, mode string, lan bool) {
		for _, place := range []string{"tab", "frame"} {
			t.Run(place, func(t *testing.T) {
				env := newPortTestEnv(t, app) // a new app without a session
				env.mux.HandleFunc("/frames", func(w http.ResponseWriter, _ *http.Request) {
					w.Header().Set("Content-Type", "text/html")
					_, _ = io.WriteString(w, `<!doctype html><title>AuraGo</title><body><script>window.seen=[];addEventListener('message',(e)=>seen.push(e.data))</script>`)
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
				own := browser.MustIncognito()
				defer own.MustClose()
				page := own.MustPage("about:blank")
				if err := page.SetCookies([]*proto.NetworkCookieParam{{Name: sessionCookieName, Value: env.session, URL: origin, HTTPOnly: true, Secure: strings.HasPrefix(origin, "https"), SameSite: proto.NetworkCookieSameSiteStrict}}); err != nil {
					t.Fatal(err)
				}
				page.MustNavigate(origin + "/frames").MustWaitLoad()
				open := func(path string) string {
					address := env.request(t, mode, origin, portTestPort(app), path, env.session, agent).URL
					if mode == codeStudioPortPath {
						address = origin + address
					}
					return address
				}
				first := open("/private")
				mu.Lock()
				clear(states)
				if mode == codeStudioPortGateway {
					base = "https://" + strings.Split(first, "/")[2]
				} else {
					base = strings.TrimSuffix(first, "/private")
				}
				mu.Unlock()

				if place == "frame" {
					page.MustEval(`(src, sandbox) => { const f = document.createElement('iframe'); if (sandbox) f.sandbox = sandbox; f.src = src; document.body.append(f); }`, first,
						map[bool]string{true: "allow-scripts allow-forms allow-modals allow-popups allow-downloads"}[mode == codeStudioPortPath])
					waitPreviewBrowser(t, page, `() => seen.includes('private')`)
					return
				}

				// AuraGo opens a page that sends its user to the provider at once.
				visit := func(address string) {
					page.MustEval(`(to) => { setTimeout(() => { location.href = to; }); }`, address)
				}
				title := func(want string) {
					t.Helper()
					waitPortTestTitle(t, page, want)
				}
				visit(first)
				title("provider")
				// The page in between is no stop on the way back: it would lead here again.
				page.MustNavigateBack()
				title("AuraGo")
				page.MustNavigateForward()
				title("provider")
				page.MustElement("#allow").MustClick()
				title("private")

				// The app stays when it only offers a file of another host.
				visit(open("/"))
				title("app")
				page.MustElement("#file").MustClick()
				waitPortTestBrowser(t, "the download", func() bool {
					mu.Lock()
					defer mu.Unlock()
					return downloads > 0
				})
				mu.Lock()
				downloads = 0
				mu.Unlock()
				if lan { // where the browser does not say who asks for the file
					title("Opening another website")
					page.MustNavigateBack()
				}
				title("app")
				page.MustElement("#in").MustClick()
				title("provider")
				page.MustElement("#allow").MustClick()
				title("private")
			})
		}
	})
}

// eachPortTestPlace adds path mode by plain HTTP to the modes, as in a home network. There
// a browser names neither the site nor the destination of its requests.
func eachPortTestPlace(t *testing.T, test func(t *testing.T, mode string, lan bool)) {
	t.Run("path by plain HTTP", func(t *testing.T) { test(t, codeStudioPortPath, true) })
	eachPortTestMode(t, func(t *testing.T, mode string) { test(t, mode, false) })
}

// portTestLAN is AuraGo under a name that is not this machine for a browser.
func portTestLAN(env *portTestEnv) string {
	return "http://aura.test" + env.origin[strings.LastIndexByte(env.origin, ':'):]
}

// waitPortTestTitle waits for a page that may change several times on the way.
func waitPortTestTitle(t *testing.T, page *rod.Page, want string) {
	t.Helper()
	waitPortTestBrowser(t, "the page "+want, func() bool {
		result, err := page.Eval(`() => document.readyState === 'complete' ? document.title : ''`)
		return err == nil && result.Value.Str() == want
	})
}

func waitPortTestBrowser(t *testing.T, what string, done func() bool) {
	t.Helper()
	for deadline := time.Now().Add(30 * time.Second); !done(); time.Sleep(20 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatalf("timed out: %s", what)
		}
	}
}
