package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
)

// TestDesktopMinigolfModelsBrowser drives the live course renderer through the optional model pack
// (ui/3d/minigolf/models-v1): the pack loads beside the kits, Pirate Bay, the Jungle Temple and
// Ember Caldera draw the replaced props, the moon keeps its kit props, every model is fetched once,
// and a course still plays with its kit props when the pack is missing.
func TestDesktopMinigolfModelsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	packData, err := os.ReadFile("3d/minigolf/models-v1/manifest.json")
	if err != nil {
		t.Fatal(err)
	}
	var pack struct {
		Models []struct {
			Look  string `json:"look"`
			Model string `json:"model"`
		} `json:"models"`
	}
	if err := json.Unmarshal(packData, &pack); err != nil {
		t.Fatal(err)
	}
	if len(pack.Models) == 0 {
		t.Fatal("the model pack has no models")
	}
	courseData, err := os.ReadFile("3d/minigolf/manifest.json")
	if err != nil {
		t.Fatal(err)
	}
	var courseManifest struct {
		Courses []struct {
			ID    string `json:"id"`
			World string `json:"world"`
		} `json:"courses"`
	}
	if err := json.Unmarshal(courseData, &courseManifest); err != nil {
		t.Fatal(err)
	}
	// The hole grid follows the manifest, so new worlds need no test change here.
	holeCount := len(courseManifest.Courses)
	firstCourseOf := func(world string) string {
		for _, course := range courseManifest.Courses {
			if course.World == world {
				return course.ID
			}
		}
		t.Fatalf("the manifest has no course of the world %s", world)
		return ""
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	artifactDir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR")
	if artifactDir != "" {
		if err := os.MkdirAll(artifactDir, 0755); err != nil {
			t.Fatal(err)
		}
	}
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/css/desktop-shell.bundle.css"><link rel="stylesheet" href="/css/desktop-app-minigolf.css">
<style>html,body{margin:0;width:100%;height:100%;overflow:hidden}body{font-family:system-ui,sans-serif}
#golf-host.vd-window{position:relative!important;display:block;inset:auto!important;transform:none!important;width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;border:0!important;border-radius:0!important;box-shadow:none!important;backdrop-filter:none!important;overflow:hidden!important}</style>
</head><body class="desktop-body" data-theme="standard" data-fruity-mode="light"><main class="vd-window" id="golf-host"></main><script type="module" src="/testdata/minigolf-fixture.js"></script></body></html>`)
	})
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	browser := newSmokeBrowserWith(t, func(l *launcher.Launcher) {
		l.Set("mute-audio")
		l.Set("enable-unsafe-swiftshader")
	})
	page := browser.MustPage("about:blank").Timeout(10 * time.Minute)
	t.Cleanup(func() { _ = page.Close() })
	page.MustSetViewport(1280, 760, 1, false)
	page.MustNavigate(server.URL + "/fixture").MustWaitLoad()
	page.MustWait(`()=>!!window.golfFixture?.inspect && window.golfFixture.inspect().loading===false && window.golfFixture.inspect().panel==='menu'`)

	shot := func(name string) {
		if artifactDir != "" {
			page.MustEval(`()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
			page.MustScreenshot(filepath.Join(artifactDir, "minigolf-models-"+name+".png"))
		}
	}
	// Training, the hole tile, Start: the same menu path the desktop uses.
	load := func(id, look string, replaced int) {
		t.Helper()
		if page.MustEval(`()=>{const p=golfFixture.inspect().panel;return p!=='pause'&&p!=='menu'}`).Bool() {
			page.MustElement(`.mg-topbar [data-action="pause"]`).MustClick()
			page.MustWait(`()=>golfFixture.inspect().panel==='pause'`)
		}
		if page.MustEval(`()=>golfFixture.inspect().panel==='pause'`).Bool() {
			page.MustElement(`.mg-panel [data-action="menu"]`).MustClick()
		}
		page.MustWait(`()=>{const s=golfFixture.inspect();return s.panel==='menu'&&s.menuStep==='home'}`)
		page.MustElement(`[data-round="practice"]`).MustClick()
		page.MustWait(fmt.Sprintf(`()=>golfFixture.inspect().menuStep==='holes'&&document.querySelectorAll('[data-hole-id]').length===%d`, holeCount))
		page.MustElement(`[data-hole-id="` + id + `"]`).MustClick()
		page.MustWait(`()=>golfFixture.inspect().menuStep==='players'`)
		page.MustElement(`[data-action="start"]`).MustClick()
		condition := `(id,look,pack)=>{const s=golfFixture.inspect(),g=s.graphics;return !s.loading&&s.course===id&&!!g&&g.look===look&&g.props>0&&g.pack===pack}`
		if err := page.Timeout(60 * time.Second).Wait(rod.Eval(condition, id, look, replaced)); err != nil {
			t.Fatalf("%s: %v; state: %s", id, err, page.MustEval(`()=>JSON.stringify({course:golfFixture.inspect().course,graphics:golfFixture.inspect().graphics,errors:golfFixture.errors})`).Str())
		}
		// A freshly loaded course flies the camera from tee to cup; a wheel event ends the flight.
		page.MustEval(`()=>{const c=document.querySelector('.mg-canvas canvas');if(c)c.dispatchEvent(new WheelEvent('wheel',{bubbles:true}));return true}`)
		// The coach bubble sits over the scene: skip it, so the screenshots show the props.
		if page.MustEval(`()=>{const c=document.querySelector('.mg-coach');return !!c&&!c.hidden&&!!c.querySelector('[data-action="tutorial-skip"]')}`).Bool() {
			page.MustElement(`.mg-coach [data-action="tutorial-skip"]`).MustClick()
			page.MustWait(`()=>document.querySelector('.mg-coach')?.hidden===true`)
		}
	}

	/* ---- with the pack: every model of a look replaces its kit prop --------------------------------- */
	pirate, temple, volcano, moon := 0, 0, 0, 0
	for _, model := range pack.Models {
		switch model.Look {
		case "pirate":
			pirate++
		case "temple":
			temple++
		case "volcano":
			volcano++
		case "moon":
			moon++
		}
	}
	load("pirate-04", "pirate", pirate)
	shot("pirate")
	// temple-10 is the only course with the rock islet, so all four temple models show up here.
	load("temple-10", "temple", pirate+temple)
	shot("temple")
	load(firstCourseOf("volcano"), "volcano", pirate+temple+volcano)
	shot("volcano")
	load("moon-18", "moon", pirate+temple+volcano+moon)
	shot("moon")

	// How often the page fetched each file of the pack: the manifest once, every model of a loaded look once.
	var count map[string]int
	counts := page.MustEval(`()=>{const count={};for(const path of golfFixture.assetRequests.filter(path=>path.includes('/3d/minigolf/models-v1/')).map(path=>path.split('?')[0]))count[path]=(count[path]||0)+1;return JSON.stringify(count)}`).Str()
	if err := json.Unmarshal([]byte(counts), &count); err != nil {
		t.Fatal(err)
	}
	if count["/3d/minigolf/models-v1/manifest.json"] != 1 {
		t.Fatalf("the pack manifest was fetched %d times: %s", count["/3d/minigolf/models-v1/manifest.json"], counts)
	}
	for _, model := range pack.Models {
		want := 0
		if model.Look == "pirate" || model.Look == "temple" || model.Look == "volcano" || model.Look == "moon" {
			want = 1
		}
		if got := count["/3d/minigolf/models-v1/"+model.Model]; got != want {
			t.Fatalf("%s was fetched %d times, want %d: %s", model.Model, got, want, counts)
		}
	}

	/* ---- without the pack: the kit props stay and the course plays -------------------------------- */
	page.MustEval(`()=>{const inner=window.fetch;window.__fetch=inner;window.fetch=(input,init)=>{const raw=typeof input==='string'?input:input.url;if(raw.includes('/3d/minigolf/models-v1/'))return Promise.resolve(new Response('no pack',{status:404}));return inner(input,init);};return true}`)
	page.MustEval(`()=>{golfFixture.reopen();return true}`)
	page.MustWait(`()=>!!window.golfFixture?.inspect && window.golfFixture.inspect().loading===false && window.golfFixture.inspect().panel==='menu'`)
	load("pirate-04", "pirate", 0)
	shot("pirate-without-pack")
	page.MustEval(`()=>{window.fetch=window.__fetch;return true}`)

	if errors := page.MustEval(`()=>golfFixture.errors`).JSON("", " "); errors != "[]" {
		t.Fatalf("browser reported uncaught errors: %s", errors)
	}
}
