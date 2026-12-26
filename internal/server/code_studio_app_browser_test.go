package server

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/webassets"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// TestCodeStudioDesktopAppInABrowser opens the project of the template desktop-app in the real
// desktop page, behind the middleware of the server and with a login:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestCodeStudioDesktopAppInABrowser
func TestCodeStudioDesktopAppInABrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to open the app in Chrome")
	}
	p := newProjectTest(t, false)
	p.post(t, p.h.handleProjects, map[string]any{"template": "desktop-app", "name": "shopping"}, http.StatusCreated)
	p.Cfg.Auth.Enabled, p.Cfg.WebConfig.Enabled = true, true
	p.Cfg.Server.UILanguage = "en"
	p.Cfg.Directories.WorkspaceDir = t.TempDir()

	p.DesktopHub = desktop.NewHub(8)
	for _, setting := range []string{"desktop.show_widgets", "pet.enabled", "windows.animations", "windows.restore_session"} {
		if err := p.DesktopService.SetSetting(t.Context(), setting, "false", desktop.SourceUser); err != nil {
			t.Fatal(err)
		}
	}
	files, version := uiFiles, uiBuildVersion
	uiFiles, uiBuildVersion = webassets.Files{FS: os.DirFS(filepath.Join("..", "..", "ui"))}, "test"
	t.Cleanup(func() { uiFiles, uiBuildVersion = files, version })
	mux := http.NewServeMux()
	if _, err := p.registerUIRoutes(mux, make(chan struct{})); err != nil {
		t.Fatal(err)
	}
	for route, handler := range map[string]http.HandlerFunc{
		"/api/desktop/bootstrap":            handleDesktopBootstrap(p.Server),
		"/api/desktop/settings":             handleDesktopSettings(p.Server),
		"/api/desktop/files":                handleDesktopFiles(p.Server),
		"/api/desktop/file":                 handleDesktopFile(p.Server),
		"/api/desktop/apps":                 handleDesktopApps(p.Server),
		"/api/desktop/embed-token":          handleDesktopEmbedToken(p.Server),
		"/api/desktop/ws":                   handleDesktopWS(p.Server),
		"/api/code-studio/projects/publish": p.h.handlePublishProject,
	} {
		mux.HandleFunc(route, handler)
	}
	srv := httptest.NewServer(desktopTicketMiddleware(securityHeadersMiddleware(authMiddleware(p.Server, mux), false, false)))
	t.Cleanup(srv.Close)

	chrome, ok := launcher.LookPath()
	if !ok {
		t.Skip("NOT CHECKED: no Chrome is installed")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 8*time.Minute)
	t.Cleanup(cancel)
	l := launcher.New().Context(ctx).Bin(chrome).Headless(true).NoSandbox(true).Set("disable-gpu").Set("disable-dev-shm-usage").
		Set("host-resolver-rules", "MAP * ~NOTFOUND , EXCLUDE 127.0.0.1") // no Internet
	control, err := l.Launch()
	if err != nil {
		t.Skipf("NOT CHECKED: the browser did not start: %v", err)
	}
	t.Cleanup(l.Cleanup)
	browser := rod.New().Context(ctx).ControlURL(control).MustConnect()
	t.Cleanup(func() { _ = browser.Close() })
	page := browser.MustPage().Timeout(7 * time.Minute)
	page.MustSetViewport(1280, 900, 1, false)
	page.MustSetCookies(&proto.NetworkCookieParam{Name: sessionCookieName, URL: srv.URL,
		HTTPOnly: true, SameSite: proto.NetworkCookieSameSiteStrict,
		Value: createSessionValue(p.Cfg.Auth.SessionSecret, time.Now().Add(time.Hour))})

	var problems lockedLog
	go page.EachEvent(func(e *proto.RuntimeExceptionThrown) {
		fmt.Fprintln(&problems, e.ExceptionDetails.Text, e.ExceptionDetails.URL, e.ExceptionDetails.LineNumber)
	}, func(e *proto.NetworkResponseReceived) {
		if e.Response.Status >= 400 {
			fmt.Fprintln(&problems, e.Response.Status, e.Response.URL)
		}
	}, func(e *proto.NetworkLoadingFailed) { fmt.Fprintln(&problems, e.ErrorText, e.BlockedReason) })()

	const window = `.vd-window[data-app-id="shopping"]`
	step := func(name string, do func()) {
		t.Helper()
		if err := rod.Try(do); err != nil {
			text, _ := page.Timeout(5 * time.Second).Eval(`()=>document.body.innerText.slice(0,1500)`)
			t.Fatalf("%s: %v\npage: %v\nproblems: %s\nlog: %s", name, err, text, problems.text(), p.log.text())
		}
	}
	// open starts the app from the start menu, as a user does, and returns its page.
	open := func() (frame *rod.Page) {
		t.Helper()
		step("open the app", func() {
			page.MustNavigate(srv.URL + "/desktop").MustWaitLoad()
			page.Timeout(time.Minute).MustElement("#vd-start-button").MustClick()
			page.Timeout(time.Minute).MustElement(`#vd-start-rail [data-category="installed"]`).MustClick()
			page.Timeout(time.Minute).MustElement(`#vd-start-apps [data-app-id="shopping"]`).MustClick()
			frame = page.Timeout(time.Minute).MustElement(window + " iframe.vd-generated-frame").MustFrame()
			frame.Timeout(time.Minute).MustElement(".status")
		})
		return frame
	}
	shows := func(frame *rod.Page, want string) {
		t.Helper()
		step("wait for "+want, func() {
			frame.Timeout(time.Minute).MustWait(`want => document.body.innerText.replace(/\s+/g, ' ').includes(want)`, want)
		})
	}
	file := func(want string) {
		t.Helper()
		var got string
		for range 100 {
			content, _ := os.ReadFile(filepath.Join(p.dir, "Documents", "shopping.md"))
			if got = string(content); got == want {
				return
			}
			time.Sleep(100 * time.Millisecond)
		}
		t.Fatalf("Documents/shopping.md = %q, want %q\nlog: %s", got, want, p.log.text())
	}

	app := open()
	shows(app, "Nothing to do")
	step("use the style sheet of the template", func() {
		app.Timeout(time.Minute).MustWait(`() => getComputedStyle(document.querySelector('.ad-panel')).alignContent === 'start'`)
	})
	step("add two items", func() {
		for _, item := range []string{"Milk", "Bread & <b>butter</b>"} {
			app.MustElement("form input").MustInput(item)
			app.MustElement(`form button[type="submit"]`).MustClick()
			app.Timeout(time.Minute).MustElementR(".item span", strings.Fields(item)[0])
		}
	})
	file("# Shopping\n\n- [ ] Milk\n- [ ] Bread & <b>butter</b>\n")
	step("tick the first item", func() { app.MustElement(`.item input[type="checkbox"]`).MustClick() })
	shows(app, "1 open, 1 done. Saved in Documents/shopping.md")
	file("# Shopping\n\n- [x] Milk\n- [ ] Bread & <b>butter</b>\n")

	app = open()
	shows(app, "1 open, 1 done.")
	step("use the menu of the window", func() {
		page.MustElementR(window+" .vd-window-menu-button", "List").MustClick()
		page.MustElementR(window+" .vd-window-menu-item", "Remove done items").MustClick()
	})
	shows(app, "1 open, 0 done.")
	file("# Shopping\n\n- [ ] Bread & <b>butter</b>\n")

	// A changed page runs only after it was published again.
	for name, change := range map[string][2]string{
		"index.html": {"</body>", `<link rel="stylesheet" href="css/own.css"><img id="own" src="img/own.svg" alt=""></body>`},
		"style.css":  {".new-item {", "body { color: rgb(1, 2, 3); }\n\n.new-item {"},
	} {
		content, err := os.ReadFile(filepath.Join(p.dir, "Apps", "shopping", name))
		if err != nil {
			t.Fatal(err)
		}
		p.write(t, "Apps/shopping/"+name, strings.Replace(string(content), change[0], change[1], 1))
	}
	// Files of its own, in folders. The page has an origin of its own and no cookie.
	p.write(t, "Apps/shopping/css/own.css", "body { outline: 3px solid rgb(4, 5, 6); }\n")
	p.write(t, "Apps/shopping/img/own.svg", `<svg xmlns="http://www.w3.org/2000/svg" width="7" height="5"></svg>`)
	p.DesktopService.InvalidateApps()
	publish := func() int {
		return page.MustEval(`async () => (await fetch('/api/code-studio/projects/publish', {method: 'POST',
			headers: {'Content-Type': 'application/json'}, body: '{"dir":"/workspace/Apps/shopping"}'})).status`).Int()
	}
	step("refuse the changed page", func() {
		status := page.MustEval(`async () => (await fetch('/files/desktop/Apps/shopping/index.html')).status`).Int()
		if status != http.StatusConflict {
			t.Fatalf("the desktop serves a changed file: %d", status)
		}
		if status = publish(); status != http.StatusOK {
			t.Fatalf("publish = %d\nlog: %s", status, p.log.text())
		}
	})
	app = open()
	shows(app, "1 open, 0 done.")
	step("use the published style", func() {
		app.Timeout(time.Minute).MustWait(`() => getComputedStyle(document.body).color === 'rgb(1, 2, 3)'`)
	})
	step("use the own files of the app", func() {
		app.Timeout(time.Minute).MustWait(`() => getComputedStyle(document.body).outlineColor === 'rgb(4, 5, 6)' && document.getElementById('own').naturalWidth === 7`)
	})
	step("remove the last item", func() { app.MustElement(`button[title="Remove"]`).MustClick() })
	shows(app, "Nothing to do")
	file("# Shopping\n\n")
}
