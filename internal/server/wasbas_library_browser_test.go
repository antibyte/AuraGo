package server

import (
	"context"
	"encoding/base64"
	"fmt"
	"os"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"

	"aurago/internal/config"
	openai "github.com/sashabaranov/go-openai"
)

// Exercise the actual Studio packs, Desktop storage and downloaded player.
// Only the chat responses are local fixtures.
func TestWasBasLibraryBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("requires Chrome")
	}
	var calls atomic.Int32
	var source string
	s := wasbasGeneratorServer(t, func(context.Context, openai.ChatCompletionRequest) (string, error) {
		if calls.Add(1) == 1 {
			return `{"wasbas_search_assets":[{"kind":"2d","query":"explosion"}]}`, nil
		}
		return source, nil
	})
	s.Cfg.Providers = []config.ProviderEntry{{ID: "chat", Type: "openai", Name: "Studio", Model: "demo-model"}}
	l := wasbasWithLibrary(t, s)
	idx, err := l.catalog()
	if err != nil {
		t.Fatal(err)
	}
	first := func(kind, query string) *wasbasAsset {
		t.Helper()
		a, n := idx.find(wasbasAssetQuery{kind, query}, 0, 1)
		if n == 0 {
			t.Fatal("missing fixture", query)
		}
		return a[0]
	}
	sprite := first("2d", "explosion")
	source = fmt.Sprintf("Dim gmExplosion As Integer = LoadImage(%q)\nPrint ImageWidth(gmExplosion)\n", sprite.Path)
	page := wbnbPageWith(t, s, wbgfxSwiftShader)
	click := func(sel string) { t.Helper(); wbnbClick(t, page, sel, sel) }
	page.MustEval(`()=>{
		const original=HTMLAnchorElement.prototype.click;
		HTMLAnchorElement.prototype.click=function(){
			if(!this.download||!this.href.startsWith('blob:'))return original.call(this);
			fetch(this.href).then(r=>r.text()).then(html=>{
				const f=document.createElement('iframe');
				f.id='offline';
				// Keep the opaque player onscreen. Chrome can suspend its
				// requestAnimationFrame (Flip) in an offscreen nested frame.
				f.style.cssText='position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;border:0';
				f.srcdoc=html;
				document.body.append(f);
			});
		};
		auditTest.openApp('wasbas');
	}`)
	click("[data-wb=generate-start]")
	wbnbWait(t, page, "configured routes", `()=>!!document.querySelector('[data-agent=provider]:enabled')`)
	if !page.MustEval(`()=>{
		const p=document.querySelector('[data-agent=provider]'),m=document.querySelector('[data-agent=model]');
		p.value='chat';p.dispatchEvent(new Event('change'));
		if(m.disabled||m.value!=='demo-model'||!m.list.options.length)return false;
		p.value='';p.dispatchEvent(new Event('change'));
		const prompt=document.querySelector('[data-agent=prompt]');prompt.value='Show the explosion sprite';prompt.dispatchEvent(new Event('input'));
		return m.value==='test' && !!document.querySelector('[data-agent=assets]:enabled:not(:checked)')?.offsetWidth;
	}`).Bool() {
		t.Fatal("route did not populate model")
	}
	click("[data-agent=assets]")
	wbxShot(t, page, "wasbas-provider")
	click("[data-agent=submit]")
	wbnbWait(t, page, "generated image", `()=>document.querySelector('.wb-app .cm-content')?.textContent.includes('gmExplosion') && !!document.querySelector('.wb-tab[data-dirty=true]')`)
	if calls.Load() != 2 {
		t.Fatal("unexpected generation calls", calls.Load())
	}

	download := func(items ...*wasbasAsset) {
		t.Helper()
		files, err := l.files(items)
		if err != nil {
			t.Fatal(err)
		}
		click(".wb-toolbar [data-wb=export]")
		wbnbWait(t, page, "asset list", `()=>!!document.querySelector('.wb-export [data-wb=download]:enabled')`)
		if n := page.MustEval(`()=>document.querySelectorAll('.wb-export .wb-asset-list input:checked:disabled').length`).Int(); n != len(files) {
			t.Fatalf("locked files %d, want %d", n, len(files))
		}
		page.MustEval(`()=>{document.querySelector('.wb-export [data-wb=filename]').value='SpaceDemo'}`)
		wbxShot(t, page, fmt.Sprintf("wasbas-package-%d", len(files)))
		click(".wb-export [data-wb=download]")
		wbnbWait(t, page, "standalone player", `()=>!!document.querySelector('#offline')?.contentDocument?.querySelector('#stage iframe')`)
		for name, data := range files {
			if !page.MustEval(`(name,expected)=>{
				const doc=document.querySelector('#offline').contentDocument;
				return JSON.parse(doc.querySelector('#package').textContent).assets[name]===expected;
			}`, name, base64.StdEncoding.EncodeToString(data)).Bool() {
				t.Fatalf("wrong exported bytes for %s", name)
			}
		}
		wbnbWait(t, page, "standalone exit", `()=>{
			const doc=document.querySelector('#offline').contentDocument;
			return !!doc.querySelector('#stop')?.disabled || !!doc.querySelector('#notice')?.textContent;
		}`)
		if notice := page.MustEval(`()=>document.querySelector('#offline').contentDocument.querySelector('#notice').textContent`).Str(); notice != "" {
			t.Fatal("offline load failed", notice)
		}
		if !page.MustEval(`()=>{
			const win=document.querySelector('#offline').contentWindow,doc=win.document;
			const label=JSON.parse(doc.querySelector('#package').textContent).labels['wasbas.run.done'];
			return doc.querySelector('#status').textContent===label.replace('{code}','0') &&
				!win.performance.getEntriesByType('resource').some(e=>e.name.includes('/api/'));
		}`).Bool() {
			t.Fatal("standalone player failed to finish offline", page.MustEval(`()=>document.querySelector('#offline').contentDocument.querySelector('#status').textContent`).Str())
		}
		page.MustEval(`()=>document.querySelector('#offline').remove()`)
	}
	download(sprite)
	insert := func(kind, query, loader string) *wasbasAsset {
		t.Helper()
		a := first(kind, query)
		click("[data-wb=insert-asset]")
		click(`.wb-catalog button[data-kind="` + kind + `"]`)
		page.MustEval(`q=>{const e=document.querySelector('.wb-catalog input');e.value=q;e.dispatchEvent(new Event('input'))}`, query)
		wbnbWait(t, page, "loaded preview "+query, `()=>{const tile=document.querySelector('.wb-catalog-grid>div');return !!tile && (tile.querySelector('img')?.naturalWidth>0||!!tile.querySelector('audio[controls]'))}`)
		click(".wb-catalog-grid button")
		if kind == "sheet" || kind == "2d" && a.Frames > 1 {
			wbnbWait(t, page, "animated preview "+query, `()=>document.querySelector('.wb-catalog canvas')?.dataset.frame !== undefined`)
		}
		if kind == "sheet" {
			// A user may opt out of automatic motion. Choose a cell on
			// another row, then explicitly play the clip in either mode.
			if !page.MustEval(`()=>{
				const d=document.querySelector('.wb-catalog'),select=d.querySelector('select');
				select.value='#11';select.dispatchEvent(new Event('change'));
				return d.querySelector('pre').textContent.includes('.Frame = 11');
			}`).Bool() {
				t.Fatal("missing cell selection")
			}
			wbnbWait(t, page, "second grid row", `()=>document.querySelector('.wb-catalog canvas')?.dataset.frame==='11'`)
			page.MustEval(`()=>{const select=document.querySelector('.wb-catalog select');select.value='0';select.dispatchEvent(new Event('change'))}`)
			wbnbWait(t, page, "sheet playback ready", `()=>!!document.querySelector('.wb-catalog [data-preview]:enabled:not([hidden])')`)
			click(".wb-catalog [data-preview]")
			wbnbWait(t, page, "ranger advances past first cell", `()=>Number(document.querySelector('.wb-catalog canvas').dataset.frame)>0`)
			var frames []string
			for _, frame := range a.Clips[0].Frames {
				frames = append(frames, strconv.Itoa(frame))
			}
			if !page.MustEval(`frames=>document.querySelector('.wb-catalog pre').textContent.includes(frames)`, "{"+strings.Join(frames, ", ")+"}").Bool() {
				t.Fatal("missing ordered frames")
			}
		}
		if kind == "3d" && len(a.Clips) > 0 {
			if !page.MustEval(`()=>{
				const d=document.querySelector('.wb-catalog'),select=d.querySelector('select');
				if (!d.querySelector('pre').textContent.includes('"swim"')) return false;
				select.selectedIndex=1;select.dispatchEvent(new Event('change'));
				return d.querySelector('pre').textContent.includes('"walk"');
			}`).Bool() {
				t.Fatal("clip selection did not update loader")
			}
		}
		if !page.MustEval(`(path,loader)=>{
			const d=document.querySelector('.wb-catalog'),code=d.querySelector('pre').textContent;
			return code.includes(loader+'("'+path+'")') && code.includes("  ' ") && d.scrollWidth<=d.clientWidth+1 && d.getBoundingClientRect().right<=innerWidth+1;
		}`, a.Path, loader).Bool() {
			t.Fatalf("unexpected snippet or overflow %s", query)
		}
		wbxShot(t, page, "wasbas-picker-"+kind)
		click(".wb-catalog [data-insert]")
		wbnbWait(t, page, "insert "+query, `()=>!document.querySelector('.wb-catalog[open]')`)
		if !page.MustEval(`path=>document.querySelector('.wb-app .cm-content').textContent.includes(path)`, a.Path).Bool() {
			t.Fatal("missing insertion", query)
		}
		return a
	}
	page.MustSetViewport(390, 844, 1, false)
	mesh := insert("3d", "airliner", "LoadMesh")
	page.MustSetViewport(1280, 920, 1, false)
	click(".wb-toolbar [data-wb=keep]")
	wbnbWait(t, page, "project name", `()=>!!document.querySelector('.vd-modal-input')`)
	page.MustEval(`()=>{document.querySelector('.vd-modal-input').value='Space';document.querySelector('.vd-modal [type=submit]').click()}`)
	wbnbWait(t, page, "saved project", `()=>document.querySelector('.wb-app').dataset.project==='WasBas/Space'||!!document.querySelector('.wb-flash[data-kind=error]')`)
	if msg := page.MustEval(`()=>document.querySelector('.wb-flash[data-kind=error]')?.textContent||''`).Str(); msg != "" {
		wbxShot(t, page, "save-failed")
		t.Fatal("saving generated project:", msg)
	}
	// Simulate a delayed event on a discarded audio result. No playback
	// is needed to verify that the new selection remains empty.
	click("[data-wb=insert-asset]")
	click(".wb-catalog button[data-kind=sound]")
	wbnbWait(t, page, "audio preview", `()=>!!document.querySelector('.wb-catalog audio')`)
	if !page.MustEval(`()=>{
		const old=document.querySelector('.wb-catalog audio');
		document.querySelector('.wb-catalog button[data-kind="3d"]').click();
		old.dispatchEvent(new Event('play'));
		return !old.hasAttribute('src') && document.querySelector('.wb-catalog [data-insert]').disabled;
	}`).Bool() {
		t.Fatal("old sound reselected after switching catalog")
	}
	click(".wb-catalog [data-close]")
	sound := insert("sound", "forest-day", "LoadSound")
	insert("2d", "explosion", "LoadImage")
	if !page.MustEval(`()=>{const code=document.querySelector('.wb-app .cm-content').textContent;return /SetFrames gmExplosion2/i.test(code)&&code.includes('LoadMesh')&&code.includes('LoadSound')}`).Bool() {
		t.Fatal("reused asset must get independent handle and frames")
	}
	clip := insert("2d", "animals-boar-hit-up-right", "LoadImage")
	download(sprite, mesh, sound, clip)
	page.MustSetViewport(390, 844, 1, false)
	sheet := insert("sheet", "ranger_idle", "LoadImage")
	page.MustSetViewport(1280, 920, 1, false)
	diver := insert("3d", "diver brass swim", "LoadMesh")
	download(sprite, mesh, sound, clip, sheet, diver)
	wbnbSetText(t, page, "offline animation checks", fmt.Sprintf(`Screen 320, 180
Dim tiles As SpriteSheet = SpriteSheet.Load("%s", 64, 64)
If tiles.Count <> 120 Then End 1
Dim hero As Sprite2D = tiles.CreateSprite(160, 90)
Dim cells = {0, 1, 2, 1}
tiles.Sequence("idle", cells, 4)
tiles.Play(hero, "idle")
hero.Update(0.75)
If hero.Frame <> 1 Then End 2
Dim modelID As Integer = LoadMesh("%s")
If AnimationCount(modelID) <> 18 OrElse AnimationName(modelID, 1) <> "walk" Then End 3
Dim twin As Integer = CopyEntity(modelID)
PlayAnimation modelID, "SWIM"
PlayAnimation twin, "hit", 1, False
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 1, 5
RenderWorld cam
hero.Draw()
Flip
If Not AnimationPlaying(modelID) OrElse Not AnimationPlaying(twin) Then End 4
Animate twin, -1
If Not AnimationPlaying(modelID) OrElse AnimationPlaying(twin) Then End 5
`, sheet.Path, diver.Path))
	download(sprite, mesh, sound, clip, sheet, diver)
	// Export looks for actual BASIC string literals. Comments and quoted
	// examples must not make an otherwise complete project unexportable.
	wbnbSetText(t, page, "inactive references", `' LoadImage("assets/gm-000000000000-missing.png")
Rem LoadMesh("assets/gm-000000000000-missing.glb")
/'
LoadSound("assets/gm-000000000000-missing.wav")
'/
Print "Example ""assets/gm-000000000000-missing.png"""`)
	click(".wb-toolbar [data-wb=export]")
	wbnbWait(t, page, "check comments", `()=>!!document.querySelector('.wb-export [data-wb=download]:enabled,.wb-export [role=status][data-error=true]')`)
	if !page.MustEval(`()=>!!document.querySelector('.wb-export [data-wb=download]:enabled')`).Bool() {
		t.Error("comments or quoted examples blocked export")
	}
	click(".wb-export [data-wb=cancel-export]")
	wbnbSetText(t, page, "missing imported asset", `Dim missingID As Integer = LoadImage("assets/gm-000000000000-missing.png")`)
	click(".wb-toolbar [data-wb=export]")
	wbnbWait(t, page, "missing asset warning", `()=>!!document.querySelector('.wb-export [role=status][data-error=true]')`)
	if !page.MustEval(`()=>document.querySelector('.wb-export [data-wb=download]').disabled && document.querySelector('.wb-export [role=status]').textContent.includes('missing.png')`).Bool() {
		t.Fatal("export must block a missing asset")
	}
	click(".wb-export [data-wb=cancel-export]")
	page.MustEval(`async()=>{
		const {EditorView}=await import('/js/vendor/codemirror-bundle.esm.js');
		window.wbView=EditorView.findFromDOM(document.querySelector('.wb-app .cm-editor'));
		window.wbPlace=(source,pos)=>wbView.dispatch({changes:{from:0,to:wbView.state.doc.length,insert:source},selection:{anchor:pos}});
		wbPlace("Option Explicit On\nImport Math\nPrint 42\n",0);
	}`)
	insert("2d", "explosion", "LoadImage")
	if !page.MustEval(`()=>wbView.state.doc.toString().startsWith("Option Explicit On\nImport Math\nDim ")`).Bool() {
		t.Error("loader precedes a mandatory directive")
	}
	page.MustEval(`()=>wbPlace("Print 1 + _\n  2\n",14)`)
	insert("2d", "explosion", "LoadImage")
	if !page.MustEval(`()=>wbView.state.doc.toString().endsWith("Print 1 + _\n  2\n")`).Bool() {
		t.Error("insertion split a continued statement")
	}
	page.MustEval(`()=>{
		const form=WasBasIDE.formSource;
		const src=form.generate(form.parse(''));
		wbPlace(src,src.indexOf('GuiAdd')+3);
	}`)
	insert("2d", "explosion", "LoadImage")
	if !page.MustEval(`()=>WasBasIDE.formSource.parse(wbView.state.doc.toString())?.before.includes('LoadImage')`).Bool() {
		t.Error("insertion damaged the designer block")
	}
	click(".wb-toolbar [data-wb=server]")
	click(".wb-services [data-service=source]")
	wbnbWait(t, page, "server module", `()=>!!document.querySelector('.wb-tab[aria-selected=true][data-path="server/api.bas"]')`)
	if !page.MustEval(`()=>document.querySelector('[data-wb=insert-asset]').disabled`).Bool() {
		t.Error("client loader available in server code")
	}
}
