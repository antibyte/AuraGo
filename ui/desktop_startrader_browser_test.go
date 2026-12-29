package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// startraderStubFrame mirrors the stub music frame of scripts/startrader-dev-server.mjs: same
// postMessage protocol as strudel-player.js, no audio, so no autoplay policy is involved.
const startraderStubFrame = `<!doctype html><html><head><meta charset="utf-8"><meta name="startrader-parent" content="__ORIGIN__"></head><body style="margin:0;background:transparent"><script>
(function () {
    var meta = document.querySelector('meta[name="startrader-parent"]');
    var origin = meta ? meta.content : '*';
    function send(type, request, message) {
        var msg = { startrader: 1, type: type, request: request };
        if (message) msg.message = message;
        parent.postMessage(msg, origin);
    }
    addEventListener('message', function (event) {
        var data = event.data;
        if (event.source !== parent || !data || data.startrader !== 1) return;
        if (data.type === 'play') send('playing', data.request);
    });
    send('ready', 0, 'gain:native');
})();
</script></body></html>`

// newStarTraderServer serves ui/ like the siblings do and adds what the harness page needs that is no plain
// file: the page itself, its module list (vendor files, then the game modules of assets/startrader/modules.json,
// as the Node dev server builds it) and the stub music frame.
func newStarTraderServer(t *testing.T) *httptest.Server {
	t.Helper()
	harness, err := os.ReadFile(filepath.Join("testdata", "startrader-harness.html"))
	if err != nil {
		t.Fatal(err)
	}
	manifestData, err := os.ReadFile(filepath.Join("..", "assets", "startrader", "modules.json"))
	if err != nil {
		t.Fatal(err)
	}
	var manifest struct {
		Vendor  []string `json:"vendor"`
		Base    string   `json:"base"`
		Modules []struct {
			File string `json:"file"`
		} `json:"modules"`
	}
	if err := json.Unmarshal(manifestData, &manifest); err != nil {
		t.Fatalf("parse assets/startrader/modules.json: %v", err)
	}
	type moduleEntry struct {
		Path   string `json:"path"`
		Exists bool   `json:"exists"`
	}
	paths := append([]string{}, manifest.Vendor...)
	for _, m := range manifest.Modules {
		paths = append(paths, manifest.Base+m.File)
	}
	list := make([]moduleEntry, 0, len(paths))
	for _, p := range paths {
		_, statErr := os.Stat(filepath.FromSlash(strings.TrimPrefix(p, "/")))
		list = append(list, moduleEntry{Path: p, Exists: statErr == nil})
	}
	modulesJSON, err := json.Marshal(map[string]any{"modules": list})
	if err != nil {
		t.Fatal(err)
	}

	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	page := func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write(harness)
	}
	mux.HandleFunc("/harness", page)
	mux.HandleFunc("/harness/", page)
	mux.HandleFunc("/harness/modules.json", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = w.Write(modulesJSON)
	})
	var server *httptest.Server
	mux.HandleFunc("/api/desktop/startrader/strudel", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("X-Frame-Options", "SAMEORIGIN")
		_, _ = w.Write([]byte(strings.Replace(startraderStubFrame, "__ORIGIN__", server.URL, 1)))
	})
	server = httptest.NewServer(mux)
	t.Cleanup(server.Close)
	return server
}

func TestDesktopStarTraderBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	server := newStarTraderServer(t)
	browser := newSmokeBrowserWith(t, func(l *launcher.Launcher) { l.Set("mute-audio") })
	page := browser.MustPage("about:blank").Timeout(90 * time.Second)
	t.Cleanup(func() { _ = page.Close() })
	page.MustSetViewport(1280, 860, 1, false)
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(page); err != nil {
		t.Fatalf("enable dialogue animation: %v", err)
	}

	// Page exceptions and console errors of the whole run. Ignored: messages about blocked audio autoplay or a
	// suspended AudioContext, which a headless Chrome may log before any user gesture and which are no game fault.
	var mu sync.Mutex
	var problems []string
	go page.EachEvent(func(e *proto.RuntimeExceptionThrown) {
		mu.Lock()
		defer mu.Unlock()
		text := ""
		if e.ExceptionDetails.Exception != nil {
			text = e.ExceptionDetails.Exception.Description
		}
		problems = append(problems, fmt.Sprintf("exception: %s %s", e.ExceptionDetails.Text, text))
	}, func(e *proto.RuntimeConsoleAPICalled) {
		if e.Type != proto.RuntimeConsoleAPICalledTypeError {
			return
		}
		parts := make([]string, 0, len(e.Args))
		for _, a := range e.Args {
			parts = append(parts, a.Value.String())
		}
		text := strings.Join(parts, " ")
		lower := strings.ToLower(text)
		if strings.Contains(lower, "autoplay") || strings.Contains(lower, "audiocontext was not allowed") {
			return
		}
		mu.Lock()
		problems = append(problems, "console error: "+text)
		mu.Unlock()
	}, func(e *proto.LogEntryAdded) {
		// Failed resource loads (404 and the like) are reported by the browser as log entries, not console calls.
		if e.Entry.Level == proto.LogLogEntryLevelError {
			mu.Lock()
			problems = append(problems, fmt.Sprintf("log error: %s %s", e.Entry.Text, e.Entry.URL))
			mu.Unlock()
		}
	})()
	if err := (proto.LogEnable{}).Call(page); err != nil {
		t.Fatalf("enable the log domain: %v", err)
	}
	started := time.Now()
	noProblems := func(label string) {
		t.Helper()
		t.Logf("%6.1fs %s", time.Since(started).Seconds(), label)
		mu.Lock()
		defer mu.Unlock()
		if len(problems) > 0 {
			t.Fatalf("%s: %d page exception(s) or console error(s):\n%s", label, len(problems), strings.Join(problems, "\n"))
		}
	}
	// waitOr waits for a page condition and fails with the game's own snapshot instead of a bare timeout.
	waitOr := func(timeout time.Duration, label, condition string) {
		t.Helper()
		if err := page.Timeout(timeout).Wait(rod.Eval(condition)); err != nil {
			snap := page.MustEval(`()=>{const d=window.StarTraderApp&&window.StarTraderApp.debug;if(!d)return 'no debug object';const s=d.snapshot();return JSON.stringify({state:s.state,sub:s.sub,overlay:s.overlay,errors:s.errors,out:document.getElementById('harness-out')?.textContent})}`).Str()
			t.Fatalf("%s: %v; game state: %s", label, err, snap)
		}
	}
	appState := func() string {
		return page.MustEval(`()=>document.querySelector('.stt-app')?.dataset.sttState||''`).Str()
	}

	// 1. Boot: the title screen.
	page.MustNavigate(server.URL + "/harness/?view=2d&quality=low&lang=en&guide=on").MustWaitLoad()
	waitOr(40*time.Second, "boot: harness finished", `()=>document.getElementById('harness-out')?.dataset.state==='ok'`)
	if !page.MustEval(`()=>!!window.StarTraderApp?.debug&&typeof window.StarTraderApp.debug.newGame==='function'&&!!window.StarTrader`).Bool() {
		t.Fatalf("boot: window.StarTraderApp.debug is missing; harness says: %s", page.MustEval(`()=>document.getElementById('harness-out').textContent`).Str())
	}
	waitOr(10*time.Second, "boot: title screen shown", `()=>document.querySelector('.stt-app')?.dataset.sttState==='title'&&!!document.querySelector('.stt-title .stt-title__menu')`)
	noProblems("after boot")

	// 2. New career: the hub.
	if !page.MustEval(`async()=>!!(await window.StarTraderApp.debug.newGame({seed:'ANDROMEDA',scenario:'trader',name:'Smoke',difficulty:'normal'}))`).Bool() {
		t.Fatalf("new career: debug.newGame resolved without a world; game state: %s", page.MustEval(`()=>JSON.stringify(window.StarTraderApp.debug.snapshot().errors)`).Str())
	}
	waitOr(15*time.Second, "new career: hub shown", `()=>document.querySelector('.stt-app')?.dataset.sttState==='hub'&&!!document.querySelector('.stt-hub .stt-hub__name')`)
	planet := strings.TrimSpace(page.MustEval(`()=>document.querySelector('.stt-hub__head .stt-hub__name').textContent`).Str())
	if planet == "" {
		t.Fatal("new career: the hub head shows no planet name")
	}
	t.Logf("docked at %q", planet)
	waitOr(10*time.Second, "new career: at least four goods cards", `()=>document.querySelectorAll('.stt-hub__content .stt-good').length>=4`)
	waitOr(5*time.Second, "new career: credits in the hub footer", `()=>/\d/.test(document.querySelector('.stt-hub__foot .stt-hub__credits')?.textContent||'')`)
	// Visible text that is a raw translation key means the key is missing from the locale file.
	missingKeys := `()=>{const out=[];const w=document.createTreeWalker(document.querySelector('.stt-app'),NodeFilter.SHOW_TEXT);while(w.nextNode()){const n=w.currentNode,s=n.nodeValue.trim();if(s.startsWith('startrader.')&&n.parentElement&&n.parentElement.getClientRects().length)out.push(s)}return JSON.stringify(out)}`
	if got := page.MustEval(missingKeys).Str(); got != "[]" {
		t.Fatalf("new career: hub shows missing translations: %s", got)
	}
	noProblems("after the new career")

	// A tab change alone must persist the guide even when the captain quits immediately.
	waitOr(5*time.Second, "welcome guide", `()=>StarTraderApp.debug.world().flags.guide===StarTrader.guide.STAGE.WELCOME`)
	page.MustEval(`()=>document.querySelectorAll('.stt-hub__tabs [role="tab"]')[6].click()`)
	waitOr(5*time.Second, "welcome dismissed", `()=>StarTraderApp.debug.world().flags.guide===StarTrader.guide.STAGE.RUN`)
	quitAndContinue := func() {
		t.Helper()
		page.MustEval(`()=>StarTraderApp.debug.overlay('pause')`)
		page.MustElement(".stt-pause__menu button:last-child").MustClick()
		page.MustElement(".stt-title__btn--continue").MustClick()
		waitOr(10*time.Second, "continue after tab change", `()=>StarTraderApp.debug.snapshot().state==='hub'`)
	}
	quitAndContinue()
	if !page.MustEval(`()=>StarTraderApp.debug.world().flags.guide===StarTrader.guide.STAGE.RUN`).Bool() {
		t.Fatal("the welcome guide returned after continuing the saved career")
	}
	page.MustEval(`()=>document.querySelectorAll('.stt-hub__tabs [role="tab"]')[2].click()`)
	waitOr(5*time.Second, "outfitter guide tip", `()=>document.querySelector('.stt-guide-coach')?.dataset.sub==='tip'`)
	page.MustEval(`()=>document.querySelectorAll('.stt-hub__tabs [role="tab"]')[0].click()`)
	quitAndContinue()
	if !page.MustEval(`()=>StarTrader.guide.tabSeen(StarTraderApp.debug.world(),'outfitter')`).Bool() {
		t.Fatal("the outfitter tip was forgotten after continuing the saved career")
	}

	// 3. The other hub tabs. A tab the dock does not offer is disabled and the hub falls back to the market.
	opened := 0
	for _, tab := range []string{"shipyard", "outfitter", "admin", "map", "status"} {
		enabled := page.MustEval(`tab=>{const i=['market','shipyard','outfitter','cantina','admin','map','status'].indexOf(tab);const b=document.querySelectorAll('.stt-hub__tabs [role="tab"]')[i];return !!b&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'}`, tab).Bool()
		if !enabled {
			t.Logf("tab %s is not offered at %q, skipped", tab, planet)
			continue
		}
		page.MustEval(`tab=>window.StarTraderApp.debug.goto('hub',{tab})`, tab)
		waitOr(10*time.Second, "hub tab "+tab+" shown", fmt.Sprintf(`()=>{const a=document.querySelector('.stt-app');return a.dataset.sttState==='hub'&&a.dataset.sttSub==='%s'&&document.querySelector('.stt-hub')?.dataset.tab==='%s'&&document.querySelector('.stt-hub__content').children.length>0}`, tab, tab))
		page.MustEval(`()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`)
		if got := page.MustEval(missingKeys).Str(); got != "[]" {
			t.Fatalf("hub tab %s shows missing translations: %s", tab, got)
		}
		opened++
	}
	if opened < 3 {
		t.Fatalf("only %d of the five other hub tabs could be opened; outfitter, map and status are always offered", opened)
	}
	page.MustEval(`()=>window.StarTraderApp.debug.goto('hub',{tab:'market'})`)
	waitOr(10*time.Second, "back to the market tab", `()=>document.querySelector('.stt-hub')?.dataset.tab==='market'&&document.querySelectorAll('.stt-hub__content .stt-good').length>=4`)
	noProblems("after the hub tabs")

	// 4. Launch: flight state, 2D canvas, HUD, movement.
	dockID := page.MustEval(`()=>window.StarTraderApp.debug.world().loc.dock||''`).Str()
	if dockID == "" {
		t.Fatal("launch: the world names no dock before launch")
	}
	if !page.MustEval(`()=>window.StarTraderApp.debug.launch()`).Bool() {
		t.Fatalf("launch: debug.launch() returned false; game state: %s", page.MustEval(`()=>JSON.stringify(window.StarTraderApp.debug.snapshot().errors)`).Str())
	}
	waitOr(20*time.Second, "launch: flight state", `()=>window.StarTraderApp.debug.snapshot().state==='space'&&!!window.StarTraderApp.debug.sim()`)
	waitOr(10*time.Second, "launch: 2D canvas with a size", `()=>{const c=document.querySelector('canvas.stt-view2d');return !!c&&c.width>0&&c.height>0&&c.getBoundingClientRect().width>0&&c.getBoundingClientRect().height>0}`)
	waitOr(10*time.Second, "launch: HUD present", `()=>{const h=document.querySelector('.stt-hud');return !!h&&h.getClientRects().length>0}`)
	// Distinct colours on a 24x24 grid of the canvas; a canvas that was never drawn is one flat colour.
	colours := page.MustEval(`()=>{const c=document.querySelector('canvas.stt-view2d'),x=c.getContext('2d'),seen=new Set();for(let i=0;i<24;i++)for(let j=0;j<24;j++){const d=x.getImageData(Math.floor((i+.5)*c.width/24),Math.floor((j+.5)*c.height/24),1,1).data;seen.add(d[0]+','+d[1]+','+d[2]+','+d[3])}return seen.size}`).Int()
	if colours < 2 {
		t.Fatalf("launch: the 2D canvas is blank (%d distinct colour in 576 sampled pixels)", colours)
	}
	before := page.MustEval(`()=>{const p=window.StarTraderApp.debug.sim().ents[0];return [p.x,p.y]}`).Arr()
	page.MustEval(`()=>{window.StarTraderApp.debug.step(180,{thrust:1,turn:0.3,fire:false,fire2:false,aimX:0,aimY:0,aim:false,boost:false});return true}`)
	after := page.MustEval(`()=>{const p=window.StarTraderApp.debug.sim().ents[0];return [p.x,p.y]}`).Arr()
	if len(before) != 2 || len(after) != 2 {
		t.Fatalf("launch: no player position in the sim (before=%v after=%v)", before, after)
	}
	bx, by, ax, ay := before[0].Num(), before[1].Num(), after[0].Num(), after[1].Num()
	finite := func(v float64) bool { return v-v == 0 }
	if !finite(ax) || !finite(ay) {
		t.Fatalf("launch: the player position is not finite after 180 steps: %v,%v", ax, ay)
	}
	if ax == bx && ay == by {
		t.Fatalf("launch: the player did not move in 180 steps with full thrust (still at %v,%v)", ax, ay)
	}
	noProblems("after the flight")

	// 5. Dock again at the dock we launched from.
	if !page.MustEval(`id=>window.StarTraderApp.debug.dock(id)`, dockID).Bool() {
		t.Fatalf("dock: debug.dock(%q) returned false", dockID)
	}
	waitOr(20*time.Second, "dock: back in the hub", `()=>document.querySelector('.stt-app')?.dataset.sttState==='hub'&&!!document.querySelector('.stt-hub .stt-hub__name')`)
	if got := appState(); got != "hub" {
		t.Fatalf("dock: state is %q, want hub", got)
	}

	// 6. Answer a call using the small HUD button without a target. Background time must not reveal the conversation.
	page.MustEval(`()=>StarTraderApp.debug.launch()`)
	waitOr(15*time.Second, "second launch", `()=>StarTraderApp.debug.snapshot().state==='space' && !!StarTraderApp.debug.sim() && !!document.querySelector('.stt-actbar-btn[data-action="hail"]')`)
	if !page.MustEval(`() => {
		const d = StarTraderApp.debug, s = d.sim(), w = d.world(), p = s.ents[0];
		d.freeze(true);
		const ship = StarTrader.sim.spawn(s, w, {minDist:0, role:'trader', hull:'mule', at:{kind:'point', x:p.x+370, y:p.y}});
		s.target = 0;
		s.hail = s.signal = null;
		s.flags.hailCool = 0;
		return !!StarTrader.simHails.request(s, w, ship, 'trader', {});
	}`).Bool() {
		t.Fatal("could not start a hail")
	}
	waitOr(5*time.Second, "incoming call enabled", `()=>document.querySelector('.stt-actbar-btn[data-action="hail"]')?.getAttribute('aria-disabled')==='false'`)
	if !page.MustEval(`async () => {
		const d = StarTraderApp.debug;
		document.querySelector('.stt-actbar-btn[data-action="hail"]').click();
		d.step(1, {});
		const text = document.querySelector('.stt-comm__shown');
		if (!text || d.snapshot().overlay !== 'comm') return false;
		if (text.textContent || !document.querySelector('.stt-comm__text.stt-is-typing')) return false;
		window.__sttActive = false;
		document.dispatchEvent(new Event('visibilitychange'));
		await new Promise(resolve => setTimeout(resolve, 450));
		const held = text.textContent.length === 0;
		window.__sttActive = true;
		document.dispatchEvent(new Event('visibilitychange'));
		await new Promise(requestAnimationFrame);
		// At 40 characters per second, even a capped 100 ms frame reveals only four.
		return held && text.textContent.length <= 4;
	}`).Bool() {
		t.Fatal("call did not open or continued typing in the background")
	}
	waitOr(5*time.Second, "conversation resumes", `()=>document.querySelector('.stt-comm__shown')?.textContent.length>0`)

	// 7. The whole run.
	if got := page.MustEval(`()=>JSON.stringify(window.StarTraderApp.debug.snapshot().errors)`).Str(); got != "[]" {
		t.Fatalf("the game recorded internal errors: %s", got)
	}
	noProblems("at the end of the run")
}
