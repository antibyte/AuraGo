package ui

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/ysmood/gson"
)

// TestDesktopAuraSagaBrowserFantasy walks the public story "fantasy" (Das siebte Jahr) in the real desktop shell: the
// shelf without the dev story, the prolog with its song, a place with Lir's sprite, a drowned place in its flut variant,
// and an ending panel with glyph nodes for the Naar words the player has not learned. States are injected through the
// autosave slot, the way a stored game would arrive. See contract P5 D17.

// fantasyOpenShelf opens the app on a clean store without the dev flag and waits for the fantasy cover.
func (b *auraSagaBrowser) fantasyOpenShelf() {
	b.t.Helper()
	b.page.MustEval(`()=>{document.documentElement.lang='en';for(const k of Object.keys(localStorage))if(k.startsWith('aurago.desktop.aura-saga.'))localStorage.removeItem(k);}`)
	b.fantasyReopen()
}

func (b *auraSagaBrowser) fantasyReopen() {
	b.t.Helper()
	b.page.MustEval(`()=>auditTest.openApp('aura-saga')`)
	b.wait(40*time.Second, "shelf shown", `()=>document.querySelector('.sg-app')?.dataset.sgScreen==='shelf'&&!!document.querySelector('.sg-cover[data-sg-story="fantasy"]')`)
}

func (b *auraSagaBrowser) closeApp() {
	b.t.Helper()
	b.page.MustEval(`async()=>{await auditTest.closeWindow(auditTest.state.activeWindowId)}`)
	b.wait(10*time.Second, "window closed", `()=>!document.querySelector('.sg-app')`)
}

// fantasyResumeWith closes the app, writes a save of the fantasy story into the autosave slot and resumes it. `state`
// holds the fields that differ from a fresh game; the game normalises the rest.
func (b *auraSagaBrowser) fantasyResumeWith(state map[string]any) {
	b.t.Helper()
	b.closeApp()
	raw, err := json.Marshal(state)
	if err != nil {
		b.t.Fatal(err)
	}
	b.page.MustEval(`(raw)=>{const s=JSON.parse(raw);s.v=window.AuraSaga.VERSION;s.story='fantasy';s.seed=s.seed||'smoke';
		const env={format:'aura-saga-save',v:window.AuraSaga.VERSION,story:'fantasy',packV:1,at:Date.now(),title:'smoke',state:s,log:[]};
		localStorage.setItem('aurago.desktop.aura-saga.save.fantasy.auto.v1',JSON.stringify(env))}`, string(raw))
	b.fantasyReopen()
	b.wait(5*time.Second, "Resume offered", `()=>!!document.querySelector('.sg-cover[data-sg-story="fantasy"] button[data-sg-act="resume"]')`)
	b.page.MustElement(`.sg-cover[data-sg-story="fantasy"] button[data-sg-act="resume"]`).MustClick()
	b.wait(40*time.Second, "resumed", `()=>document.querySelector('.sg-app')?.dataset.sgScreen==='play'&&!window.AuraSagaApp.debug.snapshot().queueBusy`)
}

// fantasyArt waits until the stage shows the named picture, fully drawn, and returns the sheets drawn on it.
func (b *auraSagaBrowser) fantasyArt(label, picture string) []gson.JSON {
	b.t.Helper()
	b.wait(30*time.Second, label, fmt.Sprintf(`()=>{const a=window.AuraSagaApp.debug.snapshot().art;return !!a&&a.picture===%s&&a.pictureDrawn===true}`, auraSagaJSString(picture)))
	// Let the sprite sheets load and a frame draw them.
	b.sleep(1200 * time.Millisecond)
	return b.page.MustEval(`()=>window.AuraSagaApp.debug.snapshot().art.drawn`).Arr()
}

func drawnHas(drawn []gson.JSON, id string) bool {
	for _, d := range drawn {
		if d.Str() == id {
			return true
		}
	}
	return false
}

func TestDesktopAuraSagaBrowserFantasy(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	b := newAuraSagaBrowser(t, 1280, 800)
	page := b.page

	// 1. The shelf without the dev flag: the fantasy cover with its picture and title, no probe.
	b.fantasyOpenShelf()
	if got := b.str(`()=>document.querySelector('.sg-cover[data-sg-story="fantasy"] .sg-cover-title')?.textContent||''`); got != "Das siebte Jahr" {
		t.Fatalf("shelf: the fantasy cover title is %q", got)
	}
	b.wait(20*time.Second, "fantasy cover picture", `()=>document.querySelector('.sg-cover[data-sg-story="fantasy"]')?.dataset.sgCover==='art'`)
	if n := b.page.MustEval(`()=>document.querySelectorAll('.sg-cover[data-sg-story="probe"]').length`).Int(); n != 0 {
		t.Fatalf("shelf: the probe cover is shown without the dev flag")
	}
	if n := b.page.MustEval(`()=>document.querySelectorAll('.sg-cover').length`).Int(); n != 2 {
		t.Fatalf("shelf: %d covers, want fantasy and schwarzstart", n)
	}
	b.shot(20, "fantasy-shelf")
	b.check("fantasy shelf")

	// 2. Begin: the prolog plays and its song is requested and playing.
	b.wait(10*time.Second, "the fantasy cover has focus", `()=>document.activeElement&&document.activeElement.dataset&&document.activeElement.dataset.sgStory==='fantasy'`)
	b.key(input.Enter)
	b.wait(40*time.Second, "play screen", `()=>document.querySelector('.sg-app')?.dataset.sgScreen==='play'`)
	b.finishText("fantasy prolog")
	if got := b.str(`()=>window.AuraSagaApp.debug.snapshot().placeId`); got != "tam" {
		t.Fatalf("prolog: the place is %q, want tam", got)
	}
	b.wait(20*time.Second, "prolog picture drawn", `()=>{const a=window.AuraSagaApp.debug.snapshot().art;return !!a&&a.picture==='prolog'&&a.pictureDrawn===true}`)
	b.wait(20*time.Second, "the prolog song plays", `()=>{const m=window.AuraSagaApp.debug.snapshot().music;return !!m&&m.kind==='song'&&m.id==='schwellenlied'&&m.status==='playing'}`)
	if !page.MustEval(`()=>performance.getEntriesByType('resource').some(e=>/\/fantasy\/audio\/schwellenlied\.ogg/.test(e.name))`).Bool() {
		t.Fatalf("prolog: no request for fantasy/audio/schwellenlied.ogg; game: %s", b.snapshot())
	}
	b.shot(21, "fantasy-prolog")
	b.check("fantasy prolog")

	// 3. Tam's hut after the choice "verstecken": Lir stands on the stage with her sprite.
	b.fantasyResumeWith(map[string]any{"place": "tam", "chapter": 1, "phase": 0, "turns": 30, "flags": map[string]bool{"lir_verstecken": true}, "records": map[string]string{"lir": "verstecken"}})
	drawn := b.fantasyArt("Tam's hut picture", "tam")
	if !drawnHas(drawn, "lir") {
		t.Fatalf("Tam's hut: Lir's sprite is not drawn, drawn sheets: %v; game: %s", drawn, b.snapshot())
	}
	b.shot(22, "fantasy-tam-lir")
	b.check("fantasy tam with Lir")

	// 4. The market with the tide high: the flut variant picture is the one loaded, not the dry one.
	b.fantasyResumeWith(map[string]any{"place": "markt", "chapter": 1, "phase": 1, "turns": 60, "meters": map[string]int{"tide": 5}})
	drawn = b.fantasyArt("drowned market picture", "markt_flut")
	if !drawnHas(drawn, "fische") {
		t.Fatalf("drowned market: the flut variant's fish sprite is not drawn, drawn sheets: %v; game: %s", drawn, b.snapshot())
	}
	if got := b.str(`()=>window.AuraSagaApp.debug.snapshot().art.picture`); got == "markt" || got == "markt_nass" {
		t.Fatalf("drowned market: the stage shows the dry picture %q", got)
	}
	b.shot(23, "fantasy-markt-flut")
	b.check("fantasy drowned market")

	// 5. An ending whose text holds Naar words the player has not learned: the panel shows glyph nodes, not ids or markup.
	b.fantasyResumeWith(map[string]any{"place": "markt", "chapter": 2, "phase": 1, "turns": 200, "ending": "pfandkind"})
	b.wait(30*time.Second, "ending page", `()=>!!document.querySelector('.sg-page[data-sg-page="ending"]')`)
	b.wait(20*time.Second, "ending picture", `()=>{const a=window.AuraSagaApp.debug.snapshot().art;return !!a&&a.picture==='ending_pfandkind'&&a.pictureDrawn===true}`)
	glyphs := b.str(`()=>JSON.stringify(Array.from(document.querySelectorAll('.sg-page[data-sg-page="ending"] canvas.sg-glyph')).map(c=>c.dataset.sgSet+'.'+c.dataset.sgId))`)
	if !strings.Contains(glyphs, "flutworte.pfand") {
		t.Fatalf("ending: no glyph node for flutworte.pfand in the ending panel; glyphs %s; game: %s", glyphs, b.snapshot())
	}
	text := b.str(`()=>document.querySelector('.sg-page[data-sg-page="ending"]').textContent`)
	if strings.Contains(text, "[[word") || strings.Contains(text, "flutworte.") || strings.Contains(text, "flutworte") {
		t.Fatalf("ending: the panel shows raw word markup or an id: %q", text)
	}
	colours := page.MustEval(`()=>{const c=document.querySelector('.sg-page[data-sg-page="ending"] canvas.sg-glyph');const g=c.getContext('2d').getImageData(0,0,c.width,c.height).data,seen=new Set();for(let i=0;i<g.length;i+=4)seen.add(g[i]+','+g[i+1]+','+g[i+2]+','+g[i+3]);return seen.size}`).Int()
	if colours < 2 {
		t.Fatalf("ending: the glyph canvas is blank (%d distinct pixels)", colours)
	}
	b.sleep(1800 * time.Millisecond)
	b.shot(24, "fantasy-ending-glyph")
	b.check("fantasy ending")

	if stale := b.fx.count("stale-version"); stale != 0 {
		t.Fatalf("version rule: %d request(s) carried another build version", stale)
	}
	if bad := b.fx.unexpected(); len(bad) > 0 {
		t.Fatalf("fixtures: requests no route answers: %v", bad)
	}
	b.check("end of the fantasy run")
}
