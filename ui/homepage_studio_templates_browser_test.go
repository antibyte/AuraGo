package ui

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"aurago/internal/tools"
	"github.com/go-rod/rod"
)

func loadHomepageStudioEditor(t *testing.T, page *rod.Page) {
	t.Helper()
	for _, name := range []string{"icons", "free", "snap", "style", "blocks", "canvas", "overlay", "drag", "arrange", "inspector", "controls", "workspace", "layers", "presets", "sections", "media", "drafts", "templates", "gallery", "publish", "palette", "builder"} {
		if err := page.AddScriptTag("", readDesktopAssetText(t, "js/desktop/apps/homepage-studio-"+name+".js")); err != nil {
			t.Fatal(err)
		}
	}
	for _, name := range []string{"", "-builder", "-editor", "-panels", "-library", "-media"} {
		if err := page.AddStyleTag("", normalizeAssetText(mustReadUIFile(t, "css/desktop-app-homepage-studio"+name+".css"))); err != nil {
			t.Fatal(err)
		}
	}
	if err := page.AddStyleTag("", `:root{color-scheme:dark;--vd-text:#edf1f8;--vd-accent:#98dcff;--vd-theme-border:#ffffff29;--vd-theme-muted:#b1bfd8;--vd-theme-control-bg:#141e31;--vd-theme-control-hover:#1e304c;--vd-theme-accent-soft:#3269aa55;--vd-theme-accent-border:#80baff88;--vd-theme-app-bg:#101827;--vd-theme-chrome-bg:#1e2d44;--vd-theme-panel-bg:#17243a;--vd-theme-panel-bg-strong:#253957}#hp-host{width:100vw;height:100vh;display:block}#hp-host>.vd-hp-header-actions{display:none}`); err != nil {
		t.Fatal(err)
	}
}

func TestHomepageStudioTemplateCatalogue(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node required for the Studio model")
	}
	cmd := exec.Command(node, "--input-type=commonjs", "-e", `
const fs=require('node:fs'),assert=require('node:assert/strict');
global.window={};
for(const name of ['blocks','workspace','templates'])require('./js/desktop/apps/homepage-studio-'+name+'.js');
const B=window.HomepageStudioBlocks, T=window.HomepageStudioTemplates;
assert.equal(new Set(T.entries.map(it=>it.id)).size,20);
const photos={};
for(const id of [...T.entries.map(it=>it.id),'wheel']){
    const data=fs.readFileSync('img/homepage-studio/templates/'+id+'.webp');
    assert.equal(data.toString('ascii',8,12),'WEBP');
    photos[id]='data:image/webp;base64,'+data.toString('base64');
}
assert.equal(new Set(Object.values(photos)).size,21);
for(const lang of ["de","en","cs","da","el","es","fr","hi","it","ja","nl","no","pl","pt","sv","zh"]){
    const dict=JSON.parse(fs.readFileSync('lang/desktop/'+lang+'.json'));
    const label=key=>{const s=dict['homepage_studio.builder_'+key];assert(s,lang+' '+key);return s};
    for(const starter of ['portfolio','service']){
        assert.equal((B.serialize(B.newPage(starter,label,lang)).match(/<h1\b/g)||[]).length,1,lang+' '+starter);
    }
    for(const entry of T.entries){
        const p=T.build(entry,label,lang,photos);
        const html=B.serialize(p);
        assert.equal(B.serialize(B.parse(html)),html);
        assert.equal(p.lang,lang);
        assert(p.blocks.length>=5,entry.id);
        assert(!html.includes('contenteditable')&&!html.includes('Atelier Miro')&&!html.includes('studio@example.org'));
        const W=window.HomepageStudioWorkspace, issues=()=>W.check(p,['index.html'],2097024).issues;
        const warnings=issues();
        assert(warnings.length && warnings.every(i=>i.key==='href' && W.isExampleContact(i.detail)),lang+' '+entry.id);
        assert(!W.replaceContacts(p,'hello@sample.example'));
        assert(W.replaceContacts(p,'contact@studio.test'));
        assert(!B.serialize(p).includes('hello@'+entry.id+'.example'));
        assert.deepEqual(issues(),[],lang+' '+entry.id);
        if(entry.id==='fjord'){
            const d=p.blocks.find(b=>b.type==='hero').design;
            d.focalX=101;
            assert.throws(()=>B.serialize(p));
            delete d.focalX;
            d.focal=38;
            assert(B.serialize(p).includes('object-position:center 38%'));
        }
    }
}
`)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("templates: %v: %.1024s", err, out)
	}
}

func TestHomepageStudioTemplatesBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	db, err := tools.InitHomepageRegistryDB(filepath.Join(t.TempDir(), "templates.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	cfg := tools.HomepageConfig{WorkspacePath: t.TempDir(), Context: t.Context()}
	mux := http.NewServeMux()
	const base = "/img/homepage-studio/templates/"
	mux.Handle(base, http.StripPrefix(base, http.FileServer(http.Dir("img/homepage-studio/templates"))))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, `<!doctype html><html lang="de"><head><meta charset="utf-8"></head><body style="margin:0"><div id="hp-host" class="vd-hp-studio"><div class="vd-hp-header-actions" hidden></div></div></body></html>`)
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	browser := newSmokeBrowser(t)
	page := browser.MustPage(server.URL).Timeout(150 * time.Second)
	defer page.MustClose()
	page.MustSetViewport(1440, 940, 1, false)
	loadHomepageStudioEditor(t, page)
	page.MustEval(homepageStudioSitesSetup, string(mustReadUIFile(t, "lang/desktop/de.json")), "", false)
	page.MustEval(`()=>{
        window.tpl=k=>q('[data-tpl="'+k+'"]').click();
        window.shots=()=>Array.from(document.querySelectorAll('.hpt-shot'));
        window.ids=HomepageStudioTemplates.entries.map(t=>t.id);
        window.full=()=>q('.hpt-view .hpt-frame').shadowRoot;
        window.ready=()=>!q('[data-tpl=apply]').disabled;
        window.rendered=el=>el.querySelector('.hpt-frame')?.shadowRoot.querySelector('img')?.naturalWidth;
        const fetchPhoto=window.fetch;
        window.offline=true;
        window.fetch=(url,options)=>offline&&String(url).includes('/haus.webp')?
            Promise.resolve(new Response('',{status:503})):fetchPhoto(url,options);
    }`)
	page.MustElement(".hpb-empty [data-gallery]").MustClick()
	page.MustEval(`()=>assert(shots().length===20&&q('.hpb-work').inert,'template gallery')`)
	page.MustWait(`()=>shots()[0].textContent.startsWith('Bild nicht')`)
	page.MustElement("[data-template=haus]").MustClick()
	page.MustWait(`()=>q('.hpt-use [role=status]').textContent.startsWith('Bild nicht')`)
	page.MustEval(`()=>{
        assert(!ready()&&!actions.inspect().dirty,'failed image modified the draft');
        window.offline=false;
        tpl('back');
        q('[data-template=haus]').click();
    }`)
	page.MustWait(`()=>ready()`)
	page.MustEval(`()=>tpl('back')`)
	page.MustWait(`()=>shots().slice(0,12).every(rendered)`)
	page.MustEval(`()=>{
        const grid=q('.hpt-grid');
        assert(grid.scrollHeight>grid.clientHeight,'cards compressed to fit viewport');
        assert(shots().every(s=>s.parentElement.scrollHeight<=s.parentElement.clientHeight+1),'clipped template labels');
        grid.scrollTop=grid.scrollHeight;
    }`)
	page.MustWait(`()=>shots().every(rendered)||shots().some(el=>el.textContent.startsWith('Bild nicht'))`)
	page.MustEval(`()=>{assert(shots().every(rendered),'missing preview');q('.hpt-grid').scrollTop=0}`)
	page.MustWait(`()=>shots().every(s=>Math.abs(s.firstElementChild.getBoundingClientRect().width-s.clientWidth)<2)`)
	dir := os.Getenv("AURAGO_HOMEPAGE_TEMPLATES")
	shot := func(name string) {
		if dir == "" {
			return
		}
		if err := os.WriteFile(filepath.Join(dir, name+".png"), page.MustScreenshot(), 0600); err != nil {
			t.Fatal(err)
		}
	}
	shot("galerie")
	if dir != "" {
		page.MustSetViewport(1460, 1540, 1, false)
		page.MustWait(`()=>q('.hpt-grid').clientHeight>=q('.hpt-grid').scrollHeight&&shots().every(s=>Math.abs(s.firstElementChild.getBoundingClientRect().width-s.clientWidth)<2)`)
		shot("alle-vorlagen")
	}
	page.MustSetViewport(390, 800, 1, false)
	page.MustWait(`()=>q('.hpt-card').offsetWidth<390`)
	page.MustEval(`()=>{
        assert(q('.hpt').scrollWidth<=390,'gallery width');
        q('[data-category=products]').click();
        assert(document.querySelectorAll('.hpt-card:not([hidden])').length===4,'filter');
        const el=q('.hpt-filter input');
        el.value='Stacklab';el.dispatchEvent(new Event('input',{bubbles:true}));
        assert(document.querySelectorAll('.hpt-card:not([hidden])').length===1,'search');
        q('[data-template=flux]').click();
    }`)
	page.MustWait(`()=>ready()`)
	page.MustEval(`()=>tpl('mobile')`)
	page.MustWait(`()=>full().querySelector('img').naturalWidth>0`)
	shot("mobil")
	page.MustEval(`()=>{
        assert(full().querySelector('.sheet').offsetWidth===390,'mobile preview');
        tpl('back');tpl('exit');assert(!actions.inspect().dirty,'browsing changed draft');
        add('heading');field('title','Original');q('.hpb-library [data-gallery]').click();
        document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}));
        assert(!q('.hpt')&&!block('[contenteditable]'),'revoke editor');
        document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:false}}));
    }`)
	page.MustSetViewport(1440, 930, 1, false)
	page.MustEval(`()=>{
        q('.hpb-library [data-gallery]').click();
        q('[data-template=haus]').click();
        HTMLAnchorElement.prototype.click=function(){ window.download=fetch(this.href).then(r=>r.text()) };
    }`)
	page.MustWait(`()=>ready()`)
	page.MustEval(`()=>{
        tpl('next');assert(q('.hpt-zoom strong').innerText==='MISO CLUB','next');
        tpl('prev');
    }`)
	page.MustWait(`()=>ready()`)
	page.MustEval(`()=>{
        tpl('apply');assert(!q('[data-tpl=cancel]').hidden,'confirm replacement');tpl('cancel');
        tpl('apply');tpl('apply');op('undo');
        assert(block('h2').textContent==='Original','undo template');
        op('redo');assert(block('h1'),'redo template');
    }`)
	exports := make([]string, 0, 20)
	for i := 0; i < 20; i++ {
		id := page.MustEval(`i=>ids[i]`, i).Str()
		if i > 0 {
			page.MustEval(`id=>{q('.hpb-library [data-gallery]').click();q('[data-template="'+id+'"]').click()}`, id)
			page.MustWait(`()=>ready()`)
			page.MustEval(`()=>{tpl('apply');tpl('apply')}`)
		}
		html := page.MustEval(`async id=>{
            assert(block('.sheet.editing h1 [data-field=title]'),'editable title '+id);
            for(const view of ['desktop','tablet','mobile']){
                q('[data-device='+view+']').click();
                const sheet=block('.sheet');
                assert(sheet.scrollWidth<=sheet.clientWidth+1,'overflow '+id+' '+view);
                const ctas=sheet.querySelectorAll('a[href^="#"]');
                assert(ctas.length>=2&&[...ctas].every(a=>sheet.querySelector(a.getAttribute('href'))),'local links '+id);
            }
            const heading=block('h1').innerText;
            block('h1 [data-field=title]').click();field('title','Edited');
            assert(block('h1').textContent==='Edited','edit '+id);
            op('undo');assert(block('h1').innerText===heading,'undo '+id);
            if(id==='fjord'){
                const focal=()=>getComputedStyle(block('.hero img')).objectPosition;
                block('h1 [data-field=title]').click();
                assert(focal()==='79% 50%','template focal point');
                const slider=q('[data-design=focalX],[data-ctl="d:focalX"]');
                slider.value='25';slider.dispatchEvent(new Event('input',{bubbles:true}));
                assert(focal()==='25% 50%','horizontal focal control');
                op('undo');assert(focal()==='79% 50%','undo crop');
            }
            op('export');
            const source=await window.download;
            assert(HomepageStudioBlocks.parse(source).title.includes(HomepageStudioTemplates.entries.find(it=>it.id===id).name),'export '+id);
            inspect();return source;
        }`, id).Str()
		doc, err := tools.SaveHomepageStudioPage(cfg, db, tools.HomepageStudioPage{Page: "index.html", HTML: html}, slog.Default())
		if err != nil {
			t.Fatalf("%s save: %v", id, err)
		}
		loaded, err := tools.LoadHomepageStudioPage(cfg, db, doc.SiteID, doc.Page)
		if err != nil || loaded.HTML != html {
			t.Fatalf("%s reload: %v", id, err)
		}
		exports = append(exports, loaded.HTML)
	}
	ids := page.MustEval(`()=>{builder.dispose();inspect();return ids}`).Arr()

	// A fresh tab with no Studio CSS or scripts must render the saved pages.
	view := browser.MustPage("about:blank").Timeout(90 * time.Second)
	defer view.MustClose()
	var pages, previews bytes.Buffer
	files := zip.NewWriter(&pages)
	shots := zip.NewWriter(&previews)
	write := func(archive *zip.Writer, name string, data []byte) {
		t.Helper()
		if dir == "" {
			return
		}
		f, err := archive.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := f.Write(data); err != nil {
			t.Fatal(err)
		}
	}
	for i, html := range exports {
		name := fmt.Sprintf("%02d-%s", i+1, ids[i].Str())
		write(files, name+".html", []byte(html))
		view.MustSetDocumentContent(html)
		for _, width := range []int{1440, 768, 390, 320} {
			view.MustSetViewport(width, 900, 1, false)
			view.MustEval(`async name=>{
                await Promise.all([...document.images].map(img=>img.decode()));
                const root=document.documentElement;
                if (!document.images.length || document.querySelectorAll('h1').length!==1 ||
                    document.querySelector('[data-block],script,[contenteditable]') || root.scrollWidth>root.clientWidth ||
                    [...document.images].some(img=>!img.src.startsWith('data:image/webp;base64,'))) {
                    throw Error('Invalid standalone page '+name+' at '+root.clientWidth);
                }
            }`, name)
			if dir != "" && (width == 1440 || width == 390) {
				write(shots, fmt.Sprintf("%s-%d.png", name, width), view.MustScreenshot())
			}
		}
	}
	for _, archive := range []*zip.Writer{files, shots} {
		if err := archive.Close(); err != nil {
			t.Fatal(err)
		}
	}
	if dir != "" {
		for name, data := range map[string][]byte{"20-vorlagen.zip": pages.Bytes(), "40-vorschaubilder.zip": previews.Bytes()} {
			if err := os.WriteFile(filepath.Join(dir, name), data, 0600); err != nil {
				t.Fatal(err)
			}
		}
	}
}
