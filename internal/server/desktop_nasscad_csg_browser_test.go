package server

import (
	"net/http"
	"net/http/httptest"
	"os"

	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// A static test server serves every neighbor. The real authenticated file
// handler denies a separate script request from this opaque built-in app.
func TestDesktopNasscadAuthenticatedCSGBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1")
	}
	installBrowserAssetDirectories(t, "..", "desktop/bundled_apps/nasscad", "desktop/pets_assets")
	const secret = "nasscad-browser-fixture"
	const entry = "Apps/nasscad/index.html"
	s, mux := newDesktopModuleAppServer(t, true, secret, "neighbor", map[string]string{"index.html": "unrelated app"})
	var requests atomic.Int32
	chain := desktopTicketMiddleware(gzipMiddleware(securityHeadersMiddleware(authMiddleware(s, mux), false, false)))
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/nasscad-manifold-wasm.js") {
			requests.Add(1)
		}
		chain.ServeHTTP(w, r)
	}))
	defer origin.Close()
	session := createSessionValue(secret, time.Now().Add(time.Hour))
	token, _, err := issueDesktopSessionTicket(secret, entry, session, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	bin, ok := launcher.LookPath()
	if !ok {
		t.Fatal("Chrome or Edge is required for the NASSCAD browser fixture")
	}
	launch := launcher.New().Bin(bin).Headless(true).NoSandbox(true).Leakless(false).Set("enable-unsafe-swiftshader")
	addr, err := launch.Launch()
	if err != nil {
		t.Fatal(err)
	}
	defer launch.Cleanup()
	defer launch.Kill()
	browser := rod.New().ControlURL(addr).Timeout(2 * time.Minute).MustConnect()
	defer func() { _ = browser.Timeout(5 * time.Second).Close() }()
	page := browser.MustPage("about:blank")
	page.MustSetViewport(640, 480, 1, false)
	if err := page.SetCookies([]*proto.NetworkCookieParam{{Name: sessionCookieName, Value: session, URL: origin.URL, HTTPOnly: true, SameSite: proto.NetworkCookieSameSiteStrict}}); err != nil {
		t.Fatal(err)
	}
	if err := (proto.NetworkSetBlockedURLs{Urls: []string{desktopNasscadEngineOrigin + "/*"}}).Call(page); err != nil {
		t.Fatal(err)
	}
	page.MustNavigate(origin.URL + desktopTicketPrefix + token + "/files/desktop/" + entry).MustWaitLoad()
	if !page.MustEval(`()=>self.origin==='null'&&typeof addPrimitive==='function'&&typeof scene!=='undefined'`).Bool() {
		t.Fatal("seeded NASSCAD did not start in its opaque workspace")
	}
	page.MustEval(`()=>{addPrimitive('cube')}`)
	page.MustWait(`()=>!_journalBusy&&!_journalQueue.length`)
	page.MustEval(`()=>{
        addPrimitive('sphere');
        objs[1].mesh.position.x=10;
        objs[1].mesh.updateMatrixWorld(true);
        selObj(objs[0],true);
    }`)
	page.MustWait(`()=>!_journalBusy&&!_journalQueue.length`)
	page.MustEval(`async()=>{await doCSG('subtract')}`)
	page.MustWait(`()=>!_csgBusy`)
	if n := requests.Load(); n != 0 {
		t.Errorf("CSG tried to load a workspace sibling %d time(s)", n)
	}
	if !page.MustEval(`()=>_csgEngine==='wasm'&&objs.length===1&&objs[0].type==='csg'&&objs[0].mesh.geometry.attributes.position.count>0`).Bool() {
		t.Fatal("Manifold did not subtract the overlapping sphere from the cube")
	}
}
