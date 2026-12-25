package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

func TestHomepageStudioBuilderLocales(t *testing.T) {
	var keys []string
	for _, lang := range strings.Fields("en cs da de el es fr hi it ja nl no pl pt sv zh") {
		var dict map[string]string
		if err := json.Unmarshal(mustReadUIFile(t, "lang/desktop/"+lang+".json"), &dict); err != nil {
			t.Fatal(err)
		}
		if lang == "en" {
			for k := range dict {
				if strings.HasPrefix(k, "homepage_studio.builder_") {
					keys = append(keys, k)
				}
			}
			if len(keys) < 80 {
				t.Fatal("missing visual editor locale")
			}
			for _, key := range strings.Fields("spread ai aiPrompt aiNotice aiGenerate aiInsert aiWorking aiLimit aiFailed typography checks scan responsive zip outline copy paste pasteStyle publish pub_service pub_review pub_notice pub_replace pub_unconfirmed") {
				if dict["homepage_studio.builder_"+key] == "" {
					t.Errorf("missing builder translation for %s", key)
				}
			}
		}
		for _, k := range keys {
			if strings.TrimSpace(dict[k]) == "" {
				t.Errorf("%s missing %s", lang, k)
			}
		}
	}
	source := readDesktopAssetText(t, "js/desktop/core/module-loader.js")
	last := -1
	for _, file := range []string{"homepage-studio-icons.js", "homepage-studio-free.js", "homepage-studio-snap.js", "homepage-studio-style.js", "homepage-studio-blocks.js", "homepage-studio-canvas.js", "homepage-studio-overlay.js", "homepage-studio-drag.js", "homepage-studio-arrange.js", "homepage-studio-inspector.js", "homepage-studio-controls.js", "homepage-studio-workspace.js", "homepage-studio-layers.js", "homepage-studio-presets.js", "homepage-studio-sections.js", "homepage-studio-media.js", "homepage-studio-drafts.js", "homepage-studio-templates.js", "homepage-studio-gallery.js", "homepage-studio-publish.js", "homepage-studio-palette.js", "homepage-studio-builder.js", "homepage-studio.js"} {
		i := strings.Index(source, "/js/desktop/apps/"+file)
		if i <= last {
			t.Fatalf("missing or misplaced %s", file)
		}
		last = i
	}
	for _, css := range []string{"builder", "editor", "panels", "library", "media"} {
		if !strings.Contains(source, "desktop-app-homepage-studio-"+css+".css") {
			t.Fatalf("missing %s style", css)
		}
	}
}

func newHomepageStudioBuilderPage(t *testing.T) *rod.Page {
	t.Helper()
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(newPrecisionSmokeOrigin(t))
	t.Cleanup(func() { page.MustClose() })
	page.MustWaitLoad()
	page.MustSetViewport(1240, 760, 1, false)
	page.MustSetDocumentContent(`<!doctype html><html lang="de"><head><meta charset="utf-8"></head><body style="margin:0"><div id="hp-host"></div></body></html>`)
	for _, suffix := range []string{"-preview", "-sites", "-history", "-designs", "-newpage", "-icons", "-free", "-snap", "-style", "-blocks", "-canvas", "-overlay", "-drag", "-arrange", "-inspector", "-controls", "-workspace", "-layers", "-sections", "-media", "-drafts", "-templates", "-gallery", "-publish", "-palette", "-builder", ""} {
		if err := page.AddScriptTag("", readDesktopAssetText(t, "js/desktop/apps/homepage-studio"+suffix+".js")); err != nil {
			t.Fatal(err)
		}
	}
	for _, suffix := range []string{"", "-newpage", "-builder", "-editor", "-panels", "-library", "-media"} {
		if err := page.AddStyleTag("", normalizeAssetText(mustReadUIFile(t, "css/desktop-app-homepage-studio"+suffix+".css"))); err != nil {
			t.Fatal(err)
		}
	}
	if err := page.AddStyleTag("", `:root{color-scheme:dark;--vd-text:#e3e7ed;--vd-accent:#76b3ff;--vd-theme-border:#ffffff24;--vd-theme-muted:#a3adbd;--vd-theme-control-bg:#ffffff09;--vd-theme-control-hover:#ffffff1a;--vd-theme-accent-soft:#3269aa55;--vd-theme-accent-border:#80baff88;--vd-theme-app-bg:#161a21;--vd-theme-chrome-bg:#1e242f;--vd-theme-panel-bg:#222733;--vd-theme-panel-bg-strong:#282e38} #hp-host{width:100vw;height:100vh}`); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`data=>{window.lang=JSON.parse(data);window.errors=[];addEventListener('error',e=>errors.push(e.message))}`, string(mustReadUIFile(t, "lang/desktop/de.json")))
	return page
}

func TestHomepageStudioBuilderBrowser(t *testing.T) {
	page := newHomepageStudioBuilderPage(t)
	mount := strings.Replace(homepageStudioSmokeMount, "const api = async path => {", `const api = async (path,options) => {
        if(path==='/api/desktop/integrations/homepage/studio-image'){
            if(!options.method) return {ready:!!window.aiReady};
            const body=JSON.parse(options.body);
            if(options.method!=='POST'||Object.keys(body).join()!=='prompt') throw Error('image request');
            window.requests.push(body.prompt);
            if(body.prompt==='limit') throw {status:429};
            if(body.prompt==='wait'){
                window.pending=options.signal;
                await new Promise(resolve=>window.release=resolve);
            }
            return {url:'/files/generated_images/generated.png'};
        }
        if(path.includes('/studio-page')){
            if(options.method==='POST'){
                const payload=JSON.parse(options.body);
                window.saves=(window.saves||0)+1;
                if(window.conflict) throw {status:409};
                window.doc={...payload,site_id:1,version:'v'+saves,pages:[payload.page]};
            }
            return window.doc;
        }`, 1)
	mount = strings.Replace(mount, "t: key => key,", `t: key => lang[key] || key, registerSessionAction: (id,p)=>window.actions=p,
        decideSessionAction: async ()=> 'cancel', setWindowBeforeClose:(id,f)=>window.guard=f,`, 1)
	if page.MustEval(mount, strings.Replace(homepageStudioSmokeSites, "First", "Atelier Miro", 1)).Str() != "mounted" {
		t.Fatal("failed to mount")
	}
	shot := func(name string) {
		if dir := os.Getenv("AURAGO_HOMEPAGE_SCREENSHOTS"); dir != "" {
			if err := os.MkdirAll(dir, 0700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(dir, name+".png"), page.MustScreenshot(), 0600); err != nil {
				t.Fatal(err)
			}
		}
	}
	page.MustElement("[data-hp-builder]").MustClick()
	page.MustWait(`()=>!!document.querySelector('.hpb-stage.is-empty')`)
	page.MustEval(`()=>{window.requests=[]}`)
	shot("builder-empty")
	// Match a narrow orange banner beside a taller quotation in a three-column row.
	page.MustSetViewport(1536, 850, 1, false)
	page.MustEval(`()=>{
        const q=s=>document.querySelector('.hpb '+s), board=q('.hpb-paper').shadowRoot;
        const tile=k=>q('[data-type="'+k+'"]').click();
        tile('thirds');q('[data-column="0.0"]').click();tile('banner');
        board.querySelector('.thirds').click();q('[data-column="0.1"]').click();tile('quote');
        board.querySelector('.banner').click();
        const radius=q('[data-key=radius],[data-ctl="k:radius"]');
        radius.value='32';radius.dispatchEvent(new Event('input',{bubbles:true}));
    }`)
	if !page.MustHas(".hpb [data-align=center]") {
		t.Fatal("banner has no centering control")
	}
	page.MustElement(".hpb [data-align=center]").MustClick()
	checkBanner := func() {
		t.Helper()
		if !page.MustEval(`()=>{
            const banner=document.querySelector('.hpb-paper').shadowRoot.querySelector('.banner');
            const rect=el=>el.getBoundingClientRect(), box=rect(banner), slot=rect(banner.parentElement);
            return ['h2','.cta'].every(key=>{
                const child=rect(banner.querySelector(key));
                return Math.abs(child.left+child.width/2-box.left-box.width/2)<1 && child.width<=box.width;
            }) && Math.abs(box.top+box.height/2-slot.top-slot.height/2)<1;
        }`).Bool() {
			t.Fatal("banner, title or action is off center")
		}
	}
	checkBanner()
	shot("builder-banner")
	page.MustEval(`()=>document.querySelector('.hpb [data-do=preview]').click()`)
	checkBanner()
	page.MustEval(`()=>{
        const q=s=>document.querySelector('.hpb '+s);
        q('[data-do=preview]').click();
        q('[data-do=undo]').click();
        if(!q('.hpb-paper').shadowRoot.querySelector('.banner .line')) throw Error('undo banner');
        q('[data-do=redo]').click();
    }`)
	checkBanner()
	page.MustEval(`()=>{
        const undo=()=>document.querySelector('.hpb [data-do=undo]');
        for(let i=0;i<8&&!undo().disabled;i++) undo().click();
    }`)
	page.MustSetViewport(1240, 760, 1, false)
	page.MustWait(`()=>!!document.querySelector('.hpb-stage.is-empty')`)
	coords := page.MustEval(`()=>{
        window.q=s=>document.querySelector('.hpb '+s);
        window.events=[];
        for(const evt of ['dragstart','dragover','drop','dragend'])document.addEventListener(evt,e=>events.push(e.type),true);
        window.board=q('.hpb-paper').shadowRoot;
        window.block=s=>board.querySelector(s);
        window.op=k=>q('[data-do="'+k+'"]').click();
        const rect=q('[data-type=hero]').getBoundingClientRect(), zone=q('.hpb-paper').getBoundingClientRect();
        return [rect.x+rect.width/2,rect.y+rect.height/2,zone.x+zone.width/2,zone.y+2]
    }`).Arr()
	x, y := coords[0].Num(), coords[1].Num()
	dx, dy := coords[2].Num(), coords[3].Num()
	page.Mouse.MustMoveTo(x, y).MustDown(proto.InputMouseButtonLeft)
	if err := page.Mouse.MoveLinear(proto.Point{X: dx, Y: dy}, 12); err != nil {
		t.Fatal(err)
	}
	page.Mouse.MustUp(proto.InputMouseButtonLeft)
	page.MustEval(`()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`)
	if !page.MustEval(`()=>!!block('.hero')`).Bool() {
		t.Fatalf("palette pointer drag failed: %s", page.MustEval(`()=>errors.join(',')`))
	}
	// The section line must not show through the expanded insert button.
	page.Mouse.MustMoveTo(0, 0)
	plus := page.MustElement(`.hpb-plus[data-gap="1"]:not([hidden])`)
	offset := plus.MustEval(`function(){
        const box=this.getBoundingClientRect(), icon=this.querySelector('svg').getBoundingClientRect();
        return Math.hypot(icon.x+icon.width/2-box.x-box.width/2, icon.y+icon.height/2-box.y-box.height/2);
    }`).Num()
	if offset > .5 {
		t.Errorf("section insert icon is %.2f px off center", offset)
	}
	plus.MustHover()
	if !plus.MustEval(`async function(){
        const label=this.querySelector('span');
        await Promise.all(this.getAnimations({subtree:true}).map(a=>a.finished));
        return this.matches(':hover') && !this.title && label.textContent===this.getAttribute('aria-label') &&
            label.clientWidth>0 && label.clientWidth>=label.scrollWidth &&
            getComputedStyle(this).backgroundColor.startsWith('rgb(');
    }`).Bool() {
		t.Error("section insert button needs one complete, accessible label on an opaque background")
	}
	shot("builder-insert-hover")
	title := page.MustEval(`async()=>{
        const assert=(test,msg)=>{if(!test)throw new Error(msg+' '+errors.join(','))};
        const tile=k=>q('[data-type="'+k+'"]').click();
        const set=(el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}))};
        assert(!q('[data-ai]:not([hidden])')&&q('[data-image]'),'upload without image provider');
        const at=block('h1 [data-field]').getBoundingClientRect();
        return [at.x+at.width/2,at.y+at.height/2];
    }`).Arr()
	// Inline text editing: a real double click opens the field, select all and typing replace the headline.
	page.Mouse.MustMoveTo(title[0].Num(), title[1].Num())
	if err := page.Mouse.Click(proto.InputMouseButtonLeft, 2); err != nil {
		t.Fatal(err)
	}
	if err := page.KeyActions().Press(input.ControlLeft).Type('a').Release(input.ControlLeft).Do(); err != nil {
		t.Fatal(err)
	}
	page.MustInsertText("Mein Atelier")
	move := page.MustEval(`async()=>{
        const assert=(test,msg)=>{if(!test)throw new Error(msg+' '+errors.join(','))};
        const tile=k=>q('[data-type="'+k+'"]').click();
        const set=(el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}))};
        assert(q('[data-key=title]').value==='Mein Atelier','inline');
        set(q('[data-key=bg],[data-ctl="k:bg"]'),'#e5e0d3');
        assert(block('.hero').style.background.includes('229'),'color');
        tile('columns');q('[data-column="1.0"]').click();tile('quote');
        assert(block('[data-slot="1.0"] .quote'),'column insertion');
        op('duplicate');assert(board.querySelectorAll('.quote').length===2,'duplicate');
        op('undo');assert(board.querySelectorAll('.quote').length===1,'undo');
        op('redo');op('delete');
        const from=block('.quote').getBoundingClientRect(), to=block('[data-slot="1.1"]').getBoundingClientRect();
        return [from.left+from.width/2,from.top+from.height/2,to.left+to.width/2,to.top+to.height/2];
    }`).Arr()
	// Column children move with a real pointer drag: press on the body, pass the threshold, release in the other column.
	page.Mouse.MustMoveTo(move[0].Num(), move[1].Num()).MustDown(proto.InputMouseButtonLeft)
	if err := page.Mouse.MoveLinear(proto.Point{X: move[2].Num(), Y: move[3].Num()}, 14); err != nil {
		t.Fatal(err)
	}
	page.Mouse.MustUp(proto.InputMouseButtonLeft)
	result := page.MustEval(`async()=>{
        const assert=(test,msg)=>{if(!test)throw new Error(msg+' '+errors.join(','))};
        const tile=k=>q('[data-type="'+k+'"]').click();
        const set=(el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}))};
        await new Promise(r=>setTimeout(r,120));
        assert(block('[data-slot="1.1"] .quote')&&!block('[data-slot="1.0"] .quote'),'move between columns');
        op('undo');op('page');
        set(q('[data-key=title]'),'Unterwegs');
        assert(actions.inspect().dirty && !await guard(),'close guard');
        q('[data-device=mobile]').click();
        assert(q('.hpb-paper').offsetWidth===390,'device');
        op('preview');assert(!block('[contenteditable]')&&!block('.grip'),'preview');op('preview');
        q('[data-device=fluid]').click();
        const before=actions.inspect();
        const receipt=await actions.save(before.revision);
        assert(receipt?.revision===actions.inspect().revision&&!actions.inspect().dirty,'session save');
        assert(doc.html.includes('Mein Atelier')&&doc.html.includes('Unterwegs')&&!doc.html.includes('data-grip'),'save');
        op('close');await new Promise(r=>setTimeout(r,50));
        window.aiReady=true;
        document.querySelector('[data-hp-builder]').click();
        await new Promise(r=>setTimeout(r,80));
        window.board=q('.hpb-paper').shadowRoot;
        assert(block('h1')?.textContent==='Mein Atelier'&&block('.quote'),'reopen');
        tile('footer');window.conflict=true;op('save');await new Promise(r=>setTimeout(r,30));
        assert(actions.inspect().dirty&&q('.hpb-message').classList.contains('is-error'),'retain on conflict');
        window.conflict=false;op('undo');
        assert(!actions.inspect().dirty && q('[data-key=description]'), 'undo after conflict');
        assert(!__hpCalls.some(p=>p.includes('chat')),'unexpected chat request');
        assert(!errors.length,'browser errors');
        return board.querySelectorAll('[data-block]').length;
    }`)
	if result.Int() != 3 {
		t.Fatalf("unexpected block count %s", result)
	}
	shot("builder-editor")
	page.MustEval(`()=>{op('newPage');q('[data-slug]').value='atelier';op('create')}`)
	page.MustWait(`()=>!!q('.hpb-stage.is-empty')`)
	page.MustEval(`()=>q('[data-layout=portfolio]').click()`)
	page.MustEval(`()=>{
        block('.nav').click(); op('addLink');
        for(const [key,value] of [['label1','Start'],['href1','index.html']]) {
            const el=q('[data-key="'+key+'"]');
            el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));
        }
        if(!block('.nav [href="index.html"]') || block('.nav [href="index.html"]').textContent!=='Start') throw new Error('navigation');
        op('page');
    }`)
	shot("builder-portfolio")
	page.MustSetViewport(390, 720, 1, false)
	page.MustWait(`()=>getComputedStyle(q('.hpb-small')).display==='flex'`)
	shot("builder-narrow")
	if !page.MustEval(`()=>{op('blocks');return q('.hpb-library').offsetWidth>0&&document.body.scrollWidth<=390}`).Bool() {
		t.Fatal("narrow window")
	}
	shot("builder-mobile")
	page.MustEval(`()=>{op('blocks');op('save')}`)
	page.MustWait(`()=>!actions.inspect().dirty`)
	if !page.MustEval(`()=>doc.page==='atelier.html' && doc.site_id===1 && !doc.html.includes('contenteditable')`).Bool() {
		t.Fatal("subpage not saved")
	}
	// Pass an actual PNG File through the upload control, then reopen the
	// corresponding standalone HTML in a fresh document without saving it.
	page.MustEval(`async()=>{
        window.pick=(el,file)=>{
            const transfer=new DataTransfer();
            transfer.items.add(file);
            el.files=transfer.files;
            el.dispatchEvent(new Event('change',{bubbles:true}));
        };
        block('.gallery').click();
        const c=document.createElement('canvas');
        c.width=36;c.height=24;
        const ctx=c.getContext('2d');
        ctx.fillStyle='#cc5622';ctx.fillRect(0,0,36,24);
        const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));
        const realFetch=window.fetch;
        window.fetch=(url,options)=>url==='/files/generated_images/generated.png'
            ? Promise.resolve(new Response(blob)) : realFetch(url,options);
        pick(q('[data-image="2"]'),new File([blob],'studio.png',{type:'image/png'}));
    }`)
	page.MustWait(`()=>block('.gallery img')?.naturalWidth===36`)
	page.MustEval(`()=>{
        const alt=q('[data-key=alt2]');
        alt.value='Druckprobe';alt.dispatchEvent(new Event('input',{bubbles:true}));
        op('save');
    }`)
	page.MustWait(`()=>!actions.inspect().dirty && doc.html.includes('Druckprobe')`)
	page.MustEval(`()=>pick(q('[data-import]'), new File([doc.html],'atelier.html',{type:'text/html'}))`)
	page.MustWait(`()=>actions.inspect().dirty && block('img')?.naturalHeight===24`)
	imported := page.MustEval(`()=>({alt:block('img').alt,site:q('[data-sites]').value,embedded:doc.html.split('data:image/').length-1,errors})`)
	if imported.Get("alt").Str() != "Druckprobe" || imported.Get("site").Str() != "0" || imported.Get("embedded").Int() != 1 || len(imported.Get("errors").Arr()) != 0 {
		t.Fatalf("standalone page import: %s", imported.JSON("", "  "))
	}
	page.MustEval(`()=>{
        block('.gallery').click();op('props');
        if(document.querySelectorAll('.hpb [data-ai]:not([hidden])').length!==3 || requests.length) throw Error('configuration');
        q('[data-ai="3"]').click();
        if(!q('[data-generate]').disabled) throw Error('empty prompt');
        window.generate=prompt=>{
            const el=q('[data-prompt]');
            el.value=prompt;el.dispatchEvent(new Event('input',{bubbles:true}));
            q('[data-generate]').click();
        };
        generate('limit');
    }`)
	page.MustWait(`()=>q('.hpb-ai [role=status]').textContent===lang['homepage_studio.builder_aiLimit']`)
	page.MustEval(`()=>generate('  forest  ')`)
	page.MustWait(`()=>!q('[data-insert]').hidden && q('.hpb-ai img').naturalWidth===36`)
	if !page.MustEval(`()=>requests.join(',')==='limit,forest' && !block('.gallery img:nth-child(3)') &&
        q('.hpb-ai section').getBoundingClientRect().right<=390 && q('.hpb-work').inert`).Bool() {
		t.Fatal("generation should prepare a local preview only")
	}
	shot("builder-image-preview")
	page.MustEval(`()=>{
        q('[data-alt]').value='Wald';q('[data-insert]').click();
        if(block('.gallery img:nth-child(3)')?.alt!=='Wald'||block('.gallery img:nth-child(2)')?.alt!=='Druckprobe') throw Error('wrong gallery slot');
        op('undo');if(block('.gallery img:nth-child(3)')) throw Error('undo image');
        op('redo');op('save');
    }`)
	page.MustWait(`()=>!actions.inspect().dirty && doc.html.includes('Wald')`)
	if !page.MustEval(`()=>doc.html.split('data:image/').length===3 && !doc.html.includes('forest') &&
        !doc.html.includes('/files/') && !doc.html.includes('data-ai') && !errors.length`).Bool() {
		t.Fatal("export must contain only embedded images and public alt text")
	}
	if !page.MustEval(`()=>{
        q('[data-ai=""]').click();generate('wait');
        document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}));
        release();
        op('preview');return pending.aborted && !q('.hpb-ai') && !block('[contenteditable]')&&q('[data-do=save]').disabled;
    }`).Bool() {
		t.Fatal("read-only state")
	}
	if !page.MustEval(`()=>!block('.gallery img:first-child') && !actions.inspect().dirty && !errors.length`).Bool() {
		t.Fatal("late image applied after revocation")
	}
	if !page.MustEval(`()=>{HomepageStudioApp.dispose('test-window');return !window.actions&&!window.guard&&!document.querySelector('.hpb')}`).Bool() {
		t.Fatal("builder cleanup")
	}
}
