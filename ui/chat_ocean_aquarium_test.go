package ui

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"path"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
)

// The aquarium asset kit and the renderer bundle exist in the UI with the recorded size and hash,
// the kit lists every file it uses and ships no stray meshes or pictures.
func TestChatOceanAquariumKitAndBundle(t *testing.T) {
	t.Parallel()

	const dir = "3d/chat-ocean-aquarium/v1"
	type record struct {
		Bytes  int    `json:"bytes"`
		SHA256 string `json:"sha256"`
	}
	readJSON := func(name string, into any) {
		t.Helper()
		raw, err := fs.ReadFile(Content, name)
		if err != nil {
			t.Fatalf("read %s: %v", name, err)
		}
		if err := json.Unmarshal(raw, into); err != nil {
			t.Fatalf("parse %s: %v", name, err)
		}
	}
	matches := func(name string, want record) bool {
		t.Helper()
		data, err := fs.ReadFile(Content, name)
		if err != nil {
			t.Errorf("%s: %v", name, err)
			return false
		}
		sum := sha256.Sum256(data)
		return len(data) == want.Bytes && hex.EncodeToString(sum[:]) == want.SHA256
	}

	var kit struct {
		Schema int `json:"schema"`
		Plates []struct {
			Ambient string `json:"ambient"`
			Sun     string `json:"sun"`
			Data    string `json:"data"`
		} `json:"plates"`
		Fauna []struct {
			Mesh   string `json:"mesh"`
			Color  string `json:"color"`
			Normal string `json:"normal"`
			LOD    *struct {
				Mesh  string `json:"mesh"`
				Color string `json:"color"`
			} `json:"lod"`
		} `json:"fauna"`
		Files map[string]record `json:"files"`
	}
	readJSON(dir+"/manifest.json", &kit)
	if kit.Schema != 1 || len(kit.Plates) == 0 || len(kit.Fauna) == 0 || len(kit.Files) == 0 {
		t.Fatalf("kit manifest: schema %d, %d plates, %d fauna, %d files", kit.Schema, len(kit.Plates), len(kit.Fauna), len(kit.Files))
	}

	var referenced []string
	for _, plate := range kit.Plates {
		referenced = append(referenced, plate.Ambient, plate.Sun, plate.Data)
	}
	for _, animal := range kit.Fauna {
		referenced = append(referenced, animal.Mesh, animal.Color, animal.Normal)
		if animal.LOD != nil {
			referenced = append(referenced, animal.LOD.Mesh, animal.LOD.Color)
		}
	}
	for _, name := range referenced {
		if _, ok := kit.Files[name]; !ok {
			t.Errorf("kit manifest: %q is used but has no entry in files", name)
		}
	}
	for name, want := range kit.Files {
		if !matches(path.Join(dir, name), want) {
			t.Errorf("%s: size or SHA-256 differs from the kit manifest", name)
		}
	}

	total := int64(0)
	err := fs.WalkDir(Content, dir, func(name string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		info, err := entry.Info()
		if err != nil {
			return err
		}
		total += info.Size()
		if ext := path.Ext(name); ext == ".glb" || ext == ".webp" {
			if _, ok := kit.Files[name[len(dir)+1:]]; !ok {
				t.Errorf("%s is not listed in the kit manifest", name)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatalf("walk %s: %v", dir, err)
	}
	if total >= 13<<20 {
		t.Errorf("%s: %d bytes, budget is 13 MiB", dir, total)
	}

	const vendor = "js/vendor/chat-ocean-aquarium/"
	const rebuild = "run node scripts/build-chat-ocean-aquarium.js"
	var bundle struct {
		Three string `json:"three"`
		record
	}
	readJSON(vendor+"manifest.json", &bundle)
	if bundle.Three != "0.187.0" {
		t.Errorf("renderer bundle uses three %q, want 0.187.0; %s", bundle.Three, rebuild)
	}
	if !matches(vendor+"ocean-aquarium.esm.js", bundle.record) {
		t.Errorf("renderer bundle differs from its manifest; %s", rebuild)
	}
}

// The Ocean chat theme puts a live aquarium behind the chat, removes it with the theme and holds
// still under reduced motion.
func TestChatOceanAquariumBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write([]byte(`<!doctype html><html data-theme="ocean"><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/chat.bundle.css"><style>
body{height:100vh;overflow:hidden;display:flex;flex-direction:column;margin:0}
.app-header{position:relative;flex:0 0 64px;padding:0 32px}
#chat-box{flex:1;min-height:0;width:100%;padding:24px;box-sizing:border-box;overflow-y:auto}
.app-footer{position:relative;flex:0 0 80px}
.msg-row{display:flex;margin-bottom:24px}.bubble{padding:18px 24px;max-width:600px}.msg-row.user{justify-content:flex-end}
</style></head><body>
<script>
window.__errors=[];
window.addEventListener('error',e=>__errors.push(e.message));
window.addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));
window.__warnings=[];
const nativeWarn=console.warn.bind(console);
console.warn=(...a)=>{__warnings.push(a.map(String).join(' '));nativeWarn(...a)};
window.__auraOceanAquariumDebug={allowSoftware:true,tier:'low',seed:7};
// the host's own motion setting must not decide which of the two pages animates
const nativeMatchMedia=window.matchMedia.bind(window);
window.matchMedia=q=>q==='(prefers-reduced-motion: reduce)'?{matches:location.search.includes('reduce'),addEventListener(){}}:nativeMatchMedia(q);
</script>
<header class="app-header"><strong>AuraGo</strong></header>
<main id="chat-box"><div id="chat-content">
<div class="msg-row"><div class="bubble bot">Die Strömung trägt feinen Sand über das Riff.</div></div>
<div class="msg-row user"><div class="bubble user">Was schwimmt da hinten?</div></div>
<div class="msg-row"><div class="bubble bot">Ein Schwarm Sardinen zieht vorbei, dahinter ein Riffhai.</div></div>
</div></main>
<footer class="app-footer"></footer>
<script src="/js/chat/ocean-aquarium.js"></script></body></html>`))
			return
		}
		http.FileServer(http.FS(Content)).ServeHTTP(w, r)
	}))
	defer server.Close()

	// software rendering on a busy machine needs longer than the shared helper allows
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Minute)
	defer cancel()
	browser := newSmokeBrowserWith(t, func(l *launcher.Launcher) {
		l.Context(ctx).Set("enable-unsafe-swiftshader")
	}).Context(ctx)

	waitFor := func(page *rod.Page, expr string, what string) {
		t.Helper()
		deadline := time.Now().Add(150 * time.Second)
		for time.Now().Before(deadline) {
			if page.MustEval(expr).Bool() {
				return
			}
			time.Sleep(150 * time.Millisecond)
		}
		t.Fatalf("%s: %s", what, page.MustEval(`() => JSON.stringify({errors: window.__errors, warnings: window.__warnings, stats: window.__auraOceanAquarium && __auraOceanAquarium.stats()})`).String())
	}
	open := func(query string) *rod.Page {
		page := browser.MustPage("about:blank")
		page.MustSetViewport(960, 600, 1, false)
		page.MustNavigate(server.URL + query).MustWaitLoad()
		return page
	}

	page := open("/")
	waitFor(page, `() => { const s = window.__auraOceanAquarium && __auraOceanAquarium.stats();
		return !!s && s.ready && s.creatures > 0 && s.frames >= 3 && document.documentElement.dataset.oceanAquarium === 'on'; }`, "aquarium never rendered")
	result := page.MustEval(`() => {
		const canvas = document.getElementById('ocean-aquarium-canvas');
		const c = canvas.getBoundingClientRect();
		const clickThrough = [...document.querySelectorAll('.bubble')].every(bubble => {
			const b = bubble.getBoundingClientRect();
			const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
			return !!hit && hit.closest('.bubble') === bubble;
		});
		return {
			first: document.body.firstElementChild === canvas,
			covers: Math.abs(c.left) <= 1 && Math.abs(c.top) <= 1 && Math.abs(c.width - document.documentElement.clientWidth) <= 1 && Math.abs(c.height - window.innerHeight) <= 1,
			clickThrough, errors: window.__errors
		};
	}`)
	if !result.Get("first").Bool() || !result.Get("covers").Bool() || !result.Get("clickThrough").Bool() {
		t.Fatalf("aquarium layer misbehaves: %s", result.String())
	}
	if errs := result.Get("errors").Arr(); len(errs) > 0 {
		t.Fatalf("page errors: %v", errs)
	}

	gone := page.MustEval(`() => {
		document.documentElement.setAttribute('data-theme', 'dark');
		window.dispatchEvent(new CustomEvent('aurago:themechange'));
		return {
			canvas: !!document.getElementById('ocean-aquarium-canvas'),
			flag: 'oceanAquarium' in document.documentElement.dataset,
			running: __auraOceanAquarium.stats().running, errors: window.__errors
		};
	}`)
	if gone.Get("canvas").Bool() || gone.Get("flag").Bool() || gone.Get("running").Bool() || len(gone.Get("errors").Arr()) > 0 {
		t.Fatalf("leaving Ocean must remove the aquarium: %s", gone.String())
	}

	still := open("/?reduce")
	waitFor(still, `() => { const s = window.__auraOceanAquarium && __auraOceanAquarium.stats();
		return !!s && s.ready && s.reducedMotion && s.creatures > 0 && document.documentElement.dataset.oceanAquarium === 'on'; }`, "still frame never rendered")
	frames := still.MustEval(`() => __auraOceanAquarium.stats().frames`).Int()
	time.Sleep(600 * time.Millisecond) // the observation window itself, nothing to poll for
	if again := still.MustEval(`() => __auraOceanAquarium.stats().frames`).Int(); again != frames || frames < 1 {
		t.Fatalf("reduced motion must show one frozen frame: %d -> %d frames", frames, again)
	}
	if errs := still.MustEval(`() => window.__errors`).Arr(); len(errs) > 0 {
		t.Fatalf("page errors under reduced motion: %v", errs)
	}
}
