package ui

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"testing"
	"time"

	"aurago/internal/tools"
	"github.com/go-rod/rod/lib/proto"
)

func TestHomepageStudioDesignModel(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node required for the Studio model")
	}
	cmd := exec.Command(node, "--input-type=commonjs", "-e", `
		const assert = require('node:assert/strict');
		global.window = {};
		for (const name of ['blocks', 'workspace']) require('./js/desktop/apps/homepage-studio-' + name + '.js');
		const B = window.HomepageStudioBlocks, W = window.HomepageStudioWorkspace;
		const label = key => key, page = B.newPage('', label, 'de');
		page.accent = '#c6ff45';
		const hero = B.makeBlock('hero', label);
		page.blocks.push(hero);
		hero.title = 'Ton & Licht';
		assert.equal(B.accentInk(page),'#000000');
		const legacy = structuredClone(page);
		delete legacy.autoInk;
		const old = B.serialize(legacy);
		assert(old.includes('--button:#ffffff;'));
		assert.equal(B.serialize(B.parse(old)),old);
		assert(W.check(legacy,['index.html'],2e6).issues.some(i=>i.key==='contrast'));
		B.mark(hero, 'title', 0, 5, 'bold');
		B.mark(hero, 'title', 4, 11, 'italic');
		B.mark(hero, 'title', 4, 5, 'ink', '#22aaff');
		B.mark(hero, 'title', 4, 5, 'link', '#hello');
		assert.deepEqual(hero.marks.title[1], [4,5,3,'#hello','#22aaff']);
		assert(B.render(page).includes('>&amp;</a>'));
		B.editText(hero, 'title', 'Mein Ton & Licht');
		assert.deepEqual(hero.marks.title[1], [9,10,3,'#hello','#22aaff']);
		B.mark(hero, 'title', 9, 10, 'reset');
		assert.equal(hero.marks.title.length,2);
		B.editText(hero, 'title', '');
		assert(!hero.marks);
		hero.title = 'Ton';
		hero.design = {layout:'cover',mobileSize:32,tabletPad:16,visible:'noTablet'};
		assert.deepEqual(B.parse(B.serialize(page)),page);
		for (const invalid of [{heading:'h1 onclick=x'},{layout:'absolute'},{gap:100},{edge:'#123;display:none'},{mobileSize:'12px'},{css:'*{}'}]){
			const bad=structuredClone(page);bad.blocks[0].design=invalid;
			assert.throws(()=>B.serialize(bad));
		}
		for (const run of [[0,4,0,'',''],[0,1,1,'javascript:bad',''],[0,1,1,'','red;'],[2,1,2,'','']]){
			const bad=structuredClone(page);bad.blocks[0].marks={title:[run]};
			assert.throws(()=>B.serialize(bad));
		}
		const row = B.makeBlock('columns', label);
		page.blocks.push(row);
		row.anchor = 'info';
		const button = B.makeBlock('button',label);
		button.href='#info';row.cols[1].push(button);
		const copy = W.copy(row,page);
		assert.equal(copy.anchor,'info-2');
		assert.equal(copy.cols[1][0].href,'#info-2');
		assert.equal(button.href,'#info');
		assert.throws(()=>W.zip([['../page.html',new Uint8Array()]]));
	`)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("editor model: %v: %.800s", err, out)
	}
}

// Create actual sites from a blank canvas, through the same controls as the
// desktop. Only the API transport is a fixture. The registry, page validation,
// ledger writes, version checks, renderer and ZIP download are real.
func TestHomepageStudioSitesBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	dir := os.Getenv("AURAGO_HOMEPAGE_EXAMPLES")
	db, err := tools.InitHomepageRegistryDB(filepath.Join(t.TempDir(), "registry.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	workspace := t.TempDir()
	mux := http.NewServeMux()
	mux.HandleFunc("/api/desktop/integrations/homepage/studio-page", func(w http.ResponseWriter, r *http.Request) {
		cfg := tools.HomepageConfig{WorkspacePath: workspace, Context: r.Context()}
		var doc tools.HomepageStudioPage
		var err error
		if r.Method == http.MethodPost {
			if err = json.NewDecoder(r.Body).Decode(&doc); err == nil {
				doc, err = tools.SaveHomepageStudioPage(cfg, db, doc, slog.Default())
			}
		} else {
			id, _ := strconv.ParseInt(r.URL.Query().Get("site_id"), 10, 64)
			doc, err = tools.LoadHomepageStudioPage(cfg, db, id, r.URL.Query().Get("page"))
		}
		if err != nil {
			t.Logf("page API: %v", err)
			http.Error(w, "page", http.StatusConflict)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(doc)
	})
	if dir != "" {
		for _, name := range []string{"clay", "wheel"} {
			mux.HandleFunc("/"+name+".png", func(w http.ResponseWriter, r *http.Request) {
				http.ServeFile(w, r, filepath.Join(dir, "ton-licht", name+".png"))
			})
		}
	}
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, `<!doctype html><html lang="de"><head><meta charset="utf-8"></head><body style="margin:0"><div id="hp-host" class="vd-hp-root vd-hp-studio"><div class="vd-hp-header-actions" hidden></div></div></body></html>`)
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	browser := newSmokeBrowser(t)
	for _, site := range []struct{ folder, second string }{{"ton-licht", "kurse"}, {"nachtform", "programm"}} {
		t.Run(site.folder, func(t *testing.T) {
			page := browser.MustPage(server.URL).Timeout(90 * time.Second)
			defer page.MustClose()
			page.MustWaitLoad()
			page.MustSetViewport(1520, 930, 1, false)
			loadHomepageStudioEditor(t, page)
			page.MustEval(homepageStudioSitesSetup, string(mustReadUIFile(t, "lang/desktop/de.json")), site.second, dir != "")
			write := func(name string, data []byte) {
				if dir == "" {
					return
				}
				if err := os.WriteFile(filepath.Join(dir, name), data, 0600); err != nil {
					t.Fatal(err)
				}
			}
			title := page.MustEval(homepageStudioSitesHome).Arr()
			// A real double click opens the headline for editing; the toolbar follows the selected word.
			page.Mouse.MustMoveTo(title[0].Num(), title[1].Num())
			if err := page.Mouse.Click(proto.InputMouseButtonLeft, 2); err != nil {
				t.Fatal(err)
			}
			page.MustEval(homepageStudioSitesSelect)
			page.MustWait(`()=>!!q('[data-mark=italic]')&&!q('.hpb-format').hidden`)
			drag := page.MustEval(`async()=>{
				q('[data-mark=italic]').click();
				await new Promise(r=>setTimeout(r,200));
				assert(block('.hero h1 [style*="italic"]'),'range styling');
				q('[data-mark=link]').click();
				const link=q('.hpb-format [type=text]');
				link.value='javascript:bad';q('[data-mark=apply]').click();
				assert(link.getAttribute('aria-invalid')==='true','invalid link');
				link.value=second+'.html';q('[data-mark=apply]').click();
				assert(block('.hero h1 a').getAttribute('href')===second+'.html','range link');
				op('undo'); assert(!block('.hero h1 a')&&block('.hero h1 [style*="italic"]'),'undo mark');
				op('redo'); assert(block('.hero h1 a'),'redo mark'); op('undo');
				tab('checks');
				assert(q('.hpb-list [data-file]')?.innerText.includes(second+'.html'),'detect missing page');
				q('.hpb-list [data-file]').click();
				assert(block('.nav.selected'),'jump to nav');
				tab('outline'); q('[data-jump="1"]').click();
				const source=q('[data-jump="1"]').getBoundingClientRect(), dest=q('[data-jump="3"]').getBoundingClientRect();
				return [source.x+source.width/2,source.y+source.height/2,dest.x+dest.width/2,dest.y+2];
			}`).Arr()
			// The layers list reorders by pointer: press the second row, pass the threshold, release at the upper edge of the footer row (the row below an open container would drop into it).
			page.Mouse.MustMoveTo(drag[0].Num(), drag[1].Num()).MustDown(proto.InputMouseButtonLeft)
			if err := page.Mouse.MoveLinear(proto.Point{X: drag[2].Num(), Y: drag[3].Num()}, 10); err != nil {
				t.Fatal(err)
			}
			page.Mouse.MustUp(proto.InputMouseButtonLeft)
			page.MustEval(`async()=>{
				await new Promise(r=>setTimeout(r,120));
				assert(block('[data-block="2"]').classList.contains('hero'),'outline reorder');
				op('undo');
				assert(block('[data-block="1"]').classList.contains('hero'),'outline undo');
				q('[data-device=mobile]').click();
				assert(getComputedStyle(block('.hero h1')).fontSize=== (night?'54px':'44px'),'mobile type');
				q('[data-device=tablet]').click();
				assert(getComputedStyle(block('.hero h1')).fontSize=== (night?'78px':'50px'),'tablet type');
				q('[data-device=desktop]').click();
				q('details[data-section=responsive]').open=true;
				q('[data-tog="v:d"]').click();
				assert(getComputedStyle(block('.hero')).display==='none','hide at desktop');
				op('undo'); assert(block('.hero').offsetHeight,'restore visibility');
				assert(q('.hpb-library').offsetWidth>0&&q('.hpb-settings').offsetWidth>0,'editor panels');
				q('details[data-section=typography]').open=true;
				q('details[data-section=typography]').scrollIntoView({block:'start'});
				inspect();
			}`)
			if dir != "" {
				write(site.folder+"-editor.png", page.MustScreenshot())
			}
			wait := func() {
				page.MustWait(`()=>!q('.hpb-work').inert`)
				if msg := page.MustEval(`()=>q('.hpb-message.is-error:not([hidden])')?.textContent||errors.join(', ')`).Str(); msg != "" {
					t.Fatal(msg)
				}
			}
			save := func() {
				page.MustEval(`()=>op('save')`)
				wait()
				if page.MustEval(`()=>actions.inspect().dirty`).Bool() {
					t.Fatal("save left a dirty draft")
				}
			}
			save()
			page.MustEval(`()=>{
				block('.footer').click();op('copy');
				op('newPage');
				q('[data-slug]').value=second;
				q('[data-reuse]').value='reuse';
				op('create');
			}`)
			page.MustWait(`()=>q('.hpb-file').innerText===second+'.html'`)
			page.MustEval(homepageStudioSitesSecond)
			save()
			page.MustEval(`()=>{tab('checks');op('scan')}`)
			wait()
			if result := page.MustEval(`()=>q('.hpb-list [data-file]')||q('.hpb-list').querySelectorAll('p').length!==2?q('.hpb-list').innerText:''`).Str(); result != "" {
				t.Fatalf("unresolved checks: %s", result)
			}
			page.MustEval(`()=>{op('preview');block('nav a.link').click()}`)
			page.MustWait(`()=>q('.hpb-file').textContent==='index.html'||q('.hpb-message.is-error')`)
			wait()
			page.MustEval(`()=>{
				assert(block('.hero h1 [style*="italic"]'),'saved marks');
				assert(!block('[contenteditable]')&&block('.hero img'),'preview');
				op('preview');window.unreadable=true;op('zip');
			}`)
			page.MustWait(`()=>!q('.hpb-work').inert`)
			page.MustEval(`()=>{
				assert(q('.hpb-message.is-error:not([hidden])')&&!window.downloadStarted,'no partial ZIP');
				window.unreadable=false;
				op('zip');
			}`)
			wait()
			page.MustWait(`()=>!!window.downloaded`)
			raw, err := base64.StdEncoding.DecodeString(page.MustEval(`()=>downloaded.split(',')[1]`).Str())
			if err != nil {
				t.Fatal(err)
			}
			archive, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
			if err != nil || len(archive.File) != 2 {
				t.Fatalf("website archive: %v", err)
			}
			offline := t.TempDir()
			for _, filename := range []string{"index.html", site.second + ".html"} {
				f, err := archive.Open(filename)
				if err != nil {
					t.Fatal(err)
				}
				html, err := io.ReadAll(f)
				f.Close()
				if err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(filepath.Join(offline, filename), html, 0600); err != nil {
					t.Fatal(err)
				}
				write(filepath.Join(site.folder, filename), html)
			}
			write(site.folder+".zip", raw)
			static := httptest.NewServer(http.FileServer(http.Dir(offline)))
			defer static.Close()
			view := browser.MustPage(static.URL).Timeout(45 * time.Second)
			defer view.MustClose()
			for _, width := range []int{1440, 768, 390, 320} {
				view.MustSetViewport(width, 900, 1, false)
				for i := 0; i < 2; i++ {
					view.MustWaitLoad()
					view.MustEval(`async expect=>{
						await Promise.all([...document.images].map(img=>img.decode()));
						const h1=document.querySelectorAll('h1'), w=document.documentElement;
						if(h1.length!==1||document.querySelector('[data-block],script')||!document.querySelector('nav a[href="'+expect+'"]')||w.scrollWidth>w.clientWidth)
							throw Error('invalid site '+location.pathname+' '+w.scrollWidth+'/'+w.clientWidth);
						const cards=[...document.querySelectorAll('.price')];
						if(w.clientWidth>640&&cards.length){
							const tops=cards.map(card=>card.querySelector('.cta').getBoundingClientRect().top);
							if(Math.max(...tops)-Math.min(...tops)>1)throw Error('uneven cards '+tops);
						}
						const faq=document.querySelector('details');
						if(faq){faq.querySelector('summary').click();if(!faq.open)throw Error('faq');faq.open=false}
					}`, []string{site.second + ".html", "index.html"}[i])
					if dir != "" && (width == 1440 || width == 390) {
						write(fmt.Sprintf("%s-%d-%d.png", site.folder, i, width), view.MustScreenshot())
					}
					view.MustElement("nav a.link").MustClick()
					view.MustWait(fmt.Sprintf(`()=>location.pathname===%q`, []string{"/" + site.second + ".html", "/"}[i]))
				}
			}
		})
	}
}

const homepageStudioSitesSetup = `(dict,slug,photos)=>{
	const lang=JSON.parse(dict);
	window.errors=[];
	addEventListener('error',e=>errors.push(e.message));
	addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
	const root=document.querySelector('#hp-host');
	const context={
		registerSessionAction:(id,actions)=>window.actions=actions,
		api:async(path,options)=>{
			if(path.endsWith('/studio-image'))return {ready:false};
			if(window.unreadable&&path.endsWith(slug+'.html'))throw {status:409};
			const response=await fetch(path,options);
			if(!response.ok)throw {status:response.status};
			return response.json();
		}
	};
	window.builder=HomepageStudioBuilder.create({root,context,windowId:'test',state:{modules:{}},tr:key=>lang[key]||key});
	root.querySelector('[data-hp-builder]').click();
	const q=sel=>root.querySelector('.hpb '+sel);
	if (!q('.hpb-paper')) throw Error('editor did not mount: '+errors.join(', '));
	const board=q('.hpb-paper').shadowRoot;
	function assert(ok,what){if(!ok)throw Error(what)}
	function set(el,v){
		assert(el,'missing field for '+v);
		el.value=v;
		assert(el.value===String(v),'invalid field value '+v);
		el.dispatchEvent(new Event('input',{bubbles:true}));
		if(el.type==='range'||el.type==='color')el.dispatchEvent(new Event('change',{bubbles:true}));
	}
	const add=type=>q('[data-type="'+type+'"]').click();
	const op=key=>q('[data-do="'+key+'"]').click();
	const tab=key=>q('[data-tab="'+key+'"]').click();
	const block=sel=>board.querySelector(sel);
	const field=(k,v)=>set(q('.hpb-props [data-key="'+k+'"],.hpb-props [data-ctl="k:'+k+'"]'),v);
	const design=(k,v)=>set(q('.hpb-props [data-design="'+k+'"],.hpb-props [data-ctl="d:'+k+'"]'),v);
	const fill=values=>Object.entries(values).forEach(([k,v])=>field(k,v));
	const style=values=>Object.entries(values).forEach(([k,v])=>design(k,v));
	const align=key=>q('[data-align="'+key+'"]').click();
	const inspect=()=>assert(!errors.length,errors.join(', '));
	const night=slug==='programm';
	// These are the edited contacts of the completed fixtures. Untouched .example links must fail review.
	const mail=night?'hallo@nachtform.test':'post@tonundlicht.test';
	const photo=async(name,alt)=>{
		let blob;
		if(photos&&!night) blob=await (await fetch('/'+name+'.png')).blob();
		else {
			const canvas=document.createElement('canvas');
			canvas.width=1560;canvas.height=920;
			const c=canvas.getContext('2d');
			c.fillStyle=night?'#09081a':'#d18b60';c.fillRect(0,0,1560,920);
			c.globalCompositeOperation='lighter';
			for(let i=0;i<5;i++){
				const x=[1200,1100,1520,970,360][i],y=[200,670,550,450,900][i];
				const g=c.createRadialGradient(x,y,0,x,y,650);
				g.addColorStop(0,['#5907af','#012392','#b91026','#201272','#390355'][i]);
				g.addColorStop(1,'#000000');c.fillStyle=g;c.fillRect(0,0,1560,920);
			}
			for(let j=0;j<320;j++){
				c.beginPath();
				const s=j/320;
				for(let x=-15;x<1580;x+=3){
					const y=465+130*Math.sin(x/241+s*3)+
						(36+Math.pow(x/1560,1.3)*350)*Math.cos(1.7+x/163+s*4.2)+58*Math.sin(x/88+3*s)+160*s;
					c.lineTo(x,y);
				}
				c.strokeStyle='hsla('+(165+155*s)+',95%,66%,'+(j%15===0?.85:.22)+')';
				c.lineWidth=j%15===0?1.5:.65;c.stroke();
			}
			blob=await new Promise(r=>canvas.toBlob(r));
		}
		const drag=new DataTransfer();
		drag.items.add(new File([blob],name+'.png',{type:'image/png'}));
		if(name==='clay'&&!night) {
			const drop=target=>{
				const r=target.getBoundingClientRect();
				for(const event of ['dragover','drop'])q('.hpb-stage').dispatchEvent(new DragEvent(event,{
					clientX:r.x+r.width/2,clientY:r.y+r.height/2,bubbles:true,cancelable:true,dataTransfer:drag
				}));
			};
			drop(block('.hero h1'));
			for(let i=0;i<500&&!block('.image img');i++)await new Promise(r=>setTimeout(r,10));
			assert(block('.image img'),'insert photo on drop');
			op('undo');
			assert(!block('.image img'),'undo photo drop');
			drop(block('.hero .art'));
		}else{
			const el=q('[data-image=""]');el.files=drag.files;el.dispatchEvent(new Event('change',{bubbles:true}));
		}
		for(let i=0;i<500&&!q('[data-key=alt]');i++)await new Promise(r=>setTimeout(r,10));
		field('alt',alt);
		assert(block('.selected img'),'replace placeholder');
	};
	Object.assign(window,{q,assert,op,tab,add,block,field,design,fill,style,align,photo,inspect,night,mail,second:slug});
	const click=HTMLAnchorElement.prototype.click;
	HTMLAnchorElement.prototype.click=function(){
		if(!this.download)return click.call(this);
		window.downloadStarted=true;
		fetch(this.href).then(r=>r.blob()).then(blob=>{
			assert(blob.type==='application/zip','archive type');
			const reader=new FileReader();reader.onload=()=>window.downloaded=reader.result;reader.readAsDataURL(blob);
		});
	};
}`

const homepageStudioSitesHome = `async()=>{
	fill(night?{
		title:'Nachtform — Licht und Klang in Leipzig',description:'Drei Live-Sets und eine raumfüllende Lichtinstallation am 12. Juni im Depot Nord in Leipzig.',
		paper:'#0c0b15',ink:'#f7f6ff',accent:'#c6ff45',font:4,headingFont:4,width:1230
	}:{
		title:'Ton & Licht — Keramik aus Leipzig',description:'Eine offene Keramikwerkstatt im Leipziger Westen. Entdecke handgedrehte Gefäße und kleine Kurse an der Töpferscheibe.',
		paper:'#f9f5eb',ink:'#322c22',accent:'#9e4226',font:4,headingFont:1,width:1190
	});
	add('nav');
	fill({title:night?'NF / 27':'Ton & Licht',label:night?'Programm ↗':'Kurse & Termine ↗',href:second+'.html',pad:22});
	op('addLink');fill({label0:night?'Ort':'Werkstatt',href0:'#info'});
	add('hero');
	fill(night?{
		eyebrow:'12 JUN 2027     /     DEPOT NORD     /     LEIPZIG',title:'Nachtform',
		text:'Ein Abend für Licht und elektronischen Klang.\nDrei Live-Sets, ein Raum, bis zwei Uhr morgens.',
		label:'Zum Programm ↗',href:'programm.html',pad:60
	}:{
		eyebrow:'Handgedreht in Leipzig',title:'Ton in guten Händen.',
		text:'Krüge, Schalen und kleine Becher aus Steinzeug. In unserer offenen Werkstatt kannst Du selbst an die Scheibe.',
		label:'Kurs finden ↗',href:'kurse.html',pad:32
	});
	if(night){style({layout:'cover'});await new Promise(r=>setTimeout(r,250))}
	style(night?{headingSize:134,tracking:-4,mobileSize:54,tabletSize:78,cta:'pill',shade:24,mobilePad:44,gap:26}:
		{headingSize:91,mobileSize:44,tabletSize:50,cta:'pill',ratio:47,gap:28,crop:'square',mobilePad:20});
	await photo('clay',night?'Violette und türkisfarbene Lichtspuren':'Krug und Schalen aus Steinzeug im Sonnenlicht');
	if(night){
		add('columns');field('pad',46);field('anchor','info');style({ratio:38,valign:'middle',gap:36});
		q('[data-column="2.0"]').click();add('heading');field('title','Der Ort');field('fg','#c6ff45');
		block('.columns').click();q('[data-column="2.1"]').click();add('text');
		fill({text:'Depot Nord, Halle 3 · Leipzig\nEinlass ab 19 Uhr. Die Halle ist ebenerdig zugänglich. Rollstuhlplätze gibt es direkt am Mischpult.',size:21});
		block('.columns').click();
	}else{
		add('split');fill({anchor:'info',title:'Am Anfang steht ein Klumpen Ton.',text:'Mittwochs öffnen wir die Werkstatt. Schau von 14 bis 18 Uhr beim Drehen zu oder such Dir ein Stück aus dem letzten Brand aus.',pad:60,bg:'#efe8d8'});
		await photo('wheel','Hände formen eine Schale auf der Töpferscheibe');
		style({crop:'landscape',focal:62,gap:48,mobileSize:31,tabletSize:36});
	}
	add('footer');
	fill({text:night?'© 2027 Nachtform  /  Leipzig':'© Ton & Licht · Leipzig, Plagwitz',label:mail,href:'mailto:'+mail,pad:24});
	const at=block('.hero [data-field=title]').getBoundingClientRect();
	return [at.x+at.width/2,at.y+at.height/2];
}`

// homepageStudioSitesSelect marks a word of the headline that is open for editing.
const homepageStudioSitesSelect = `()=>{
	const el=block('.hero [data-field=title]');
	assert(el.isContentEditable,'headline is not open for editing');
	const r=document.createRange(), start=night?5:7;
	r.setStart(el.firstChild,start);
	r.setEnd(el.firstChild,night?9:12);
	getSelection().removeAllRanges();getSelection().addRange(r);
}`

const homepageStudioSitesSecond = `async()=>{
	assert(block('.nav')&&block('.footer')&&!block('.hero'),'reuse site chrome');
	fill({title:night?'Programm — Nachtform':'Kurse — Ton & Licht',description:night?'Einlass, Spielzeiten und Plätze für die drei Live-Sets.':'Zwei Tage an der Scheibe. Alle Termine, Preise und Hinweise zur Anmeldung.'});
	block('.footer').click();op('delete');op('paste');
	assert(block('.footer a').textContent===mail,'paste across pages');
	block('.nav').click();
	fill({label:'← Startseite',href:'index.html',label0:night?'Einlass':'Fragen',href0:'#info'});
	add('heading');
	fill({title:night?'Programm':'Zeit für Ton',pad:38,fg:night?'#c6ff45':'#9e4226'});
	style({heading:'h1'});
	add('text');
	fill({text:night?'Samstag, 12. Juni 2027   /   Halle 3   /   Ein Abendticket für alle drei Sets.':'Unsere Wochenendkurse sind für vier Personen. Ton, Glasur und beide Brände sind im Preis enthalten.',pad:16});
	add(night?'thirds':'columns');style({gap:18,valign:'stretch'});field('pad',38);
	const tickets=night?[
		['20.00','Iris Feld','Ein modularer Synthesizer lässt die Schatten der Halle wandern.'],
		['22.00','Raum 04','Tiefe Bässe und schmale Lichtkegel wandern durch das Publikum.'],
		['00.30','Onda','Ein Live-Set aus gebrochenen Rhythmen und analogen Projektionen.']
	]:[
		['165 €','Erste Schalen','17. und 18. April · 10–14 Uhr\nLerne den Ton zu zentrieren und drehe Deine ersten Schalen.'],
		['180 €','Becher & Henkel','8. und 9. Mai · 10–14 Uhr\nFür alle mit etwas Übung. Wir ziehen Wände hoch und setzen Henkel an.']
	];
	for(const [i,[value,title,text]] of tickets.entries()){
		block(night?'.thirds':'.columns').click();q('[data-column="2.'+i+'"]').click();add('price');
		fill({value,title,text,href:'mailto:'+mail,label:night?'Abendticket anfragen ↗':'Platz anfragen ↗'});
		if(!i){
			fill({pad:32,bg:night?'#1a182b':'#efe8d8',radius:8});
			style({border:1});await new Promise(r=>setTimeout(r,250));style({edge:night?'#49456a':'#d4c7b3',cta:'outline',inset:23,mobilePad:24,tabletSize:21});op('copy');
		}else op('pasteStyle');
		assert(q('[data-design=border],[data-ctl="d:border"]').value==='1'&&parseFloat(getComputedStyle(block('.selected')).borderTopWidth)>0,'style pasted '+i);
	}
	block(night?'.thirds':'.columns').click();
	add('faq');
	fill({title:night?'Wann öffnen die Türen?':'Wann kann ich meine Keramik abholen?',text:night?'Der Einlass beginnt um 19 Uhr. Mit Deinem Abendticket kannst Du die Halle verlassen und wiederkommen.':'Nach etwa vier Wochen sind die Stücke gebrannt. Wir schreiben Dir, sobald alles abholbereit ist.',anchor:'info',pad:28});
	add('banner');align('center');
	fill({title:night?'Der ganze Abend für 24 €':'Lieber erst mal reinschauen?',href:'mailto:'+mail,label:night?'Ticket anfragen ↗':'Schreib uns ↗',pad:42});
	style({cta:'pill'});
	inspect();
}`
