package ui

import (
	"encoding/base64"
	"fmt"
	"strings"
	"testing"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// freeEditorLib measures the editor canvas in paper pixels (client pixels divided by the zoom).
const freeEditorLib = `()=>{
	const host=()=>document.querySelector('.hpb-paper'), sh=()=>host().shadowRoot;
	const raf=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
	const T={host,sh,raf,
		q:s=>document.querySelector('.hpb '+s),
		wait:ms=>new Promise(r=>setTimeout(r,ms)),
		k(){return host().getBoundingClientRect().width/host().offsetWidth},
		rect(el){const h=host().getBoundingClientRect(),k=T.k(),r=el.getBoundingClientRect();return [(r.x-h.x)/k,(r.y-h.y)/k,r.width/k,r.height/k]},
		item(path){return sh().querySelector('[data-block="'+path+'"]')},
		// All item rects of one section, keyed by path.
		items(P){return Object.fromEntries([...sh().querySelectorAll('[data-block^="'+P+'.0."]')].filter(e=>e.dataset.block.split('.').length===3).map(e=>[e.dataset.block,T.rect(e)]))},
		centre(el){const r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]},
		// Page state as the canvas draws it, without selection decoration.
		snap(){return sh().querySelector('main').outerHTML.replace(/ (selected|active|lift)(?=[ "])/g,'')},
		undoable(){return !T.q('[data-do=undo]').disabled},
		handle(h){const e=[...document.querySelectorAll('.hpb-h[data-h="'+h+'"]')].find(x=>x.getBoundingClientRect().width>0);return e?T.centre(e):null},
		ghostRect(){const g=document.querySelector('.ghost-host')||sh().querySelector('.ghost-host');const p=g&&g.shadowRoot.querySelector('.field > .part');return p?T.rect(p):null},
		errors:window.__errors};
	window.T=T;
}`

// newFreeEditorPage mounts the Studio with an empty page in a 1500 x 900 window.
func newFreeEditorPage(t *testing.T) *rod.Page {
	t.Helper()
	page := newSmokeBrowser(t).MustPage(newPrecisionSmokeOrigin(t))
	t.Cleanup(page.MustClose)
	page.MustSetViewport(1500, 900, 1, false)
	page.MustSetDocumentContent(`<!doctype html><html lang="de"><head><meta charset="utf-8"></head><body style="margin:0"><div id="hp-host"></div></body></html>`)
	for _, suffix := range []string{"-preview", "-sites", "-history", "-newpage", "-icons", "-free", "-snap", "-style", "-blocks", "-canvas", "-overlay", "-drag", "-arrange", "-inspector", "-controls", "-workspace", "-layers", "-presets", "-sections", "-media", "-drafts", "-templates", "-gallery", "-publish", "-palette", "-builder", ""} {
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
	page.MustEval(`()=>{const c=HomepageStudioArrange.create;HomepageStudioArrange.create=ed=>{const a=c(ed);window.__arrange=a;window.__ed=ed;return a}}`)
	page.MustEval(`data=>{window.lang=JSON.parse(data);window.__errors=[];addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));
		const log=console.error;console.error=(...a)=>{__errors.push('console: '+a.join(' '));log.apply(console,a)}}`, string(mustReadUIFile(t, "lang/desktop/de.json")))
	mount := strings.Replace(homepageStudioSmokeMount, "const api = async path => {", `const api = async (path,options) => {
        if(path==='/api/desktop/integrations/homepage/studio-image') return {ready:false};
        if(path.includes('/studio-page')){
            if(options.method==='POST'){
                const payload=JSON.parse(options.body);
                window.doc={...payload,site_id:1,version:'v'+((window.saves=(window.saves||0)+1)),pages:[payload.page]};
            }
            return window.doc;
        }`, 1)
	mount = strings.Replace(mount, "t: key => key,", `t: key => lang[key] || key, registerSessionAction: (id,p)=>window.actions=p,
        decideSessionAction: async ()=> window.leave||'cancel', setWindowBeforeClose:(id,f)=>window.guard=f,`, 1)
	if page.MustEval(mount, strings.Replace(homepageStudioSmokeSites, "First", "Atelier Miro", 1)).Str() != "mounted" {
		t.Fatal("failed to mount")
	}
	page.MustElement("[data-hp-builder]").MustClick()
	page.MustWait(`()=>!!document.querySelector('.hpb-stage.is-empty')`)
	page.MustEval(freeEditorLib)
	return page
}

// pointer drives one real mouse gesture; the callbacks run while the button is still down.
type pointer struct {
	t    *testing.T
	page *rod.Page
}

func (p pointer) down(x, y float64) {
	p.page.Mouse.MustMoveTo(x, y).MustDown(proto.InputMouseButtonLeft)
}

func (p pointer) to(x, y float64) {
	if err := p.page.Mouse.MoveLinear(proto.Point{X: x, Y: y}, 14); err != nil {
		p.t.Fatal(err)
	}
	p.page.MustEval(`()=>T.raf()`)
}

func (p pointer) up() {
	p.page.Mouse.MustUp(proto.InputMouseButtonLeft)
	p.page.MustEval(`()=>T.wait(160)`)
}

func (p pointer) click(x, y float64) {
	p.page.Mouse.MustMoveTo(x, y)
	p.page.Mouse.MustClick(proto.InputMouseButtonLeft)
	p.page.MustEval(`()=>T.wait(120)`)
}

func (p pointer) key(k input.Key) {
	p.page.Keyboard.MustType(k)
	p.page.MustEval(`()=>T.wait(120)`)
}

// near compares two rect lists (or maps of them) and reports the largest deviation.
const freeEditorDiff = `(a,b)=>{const ka=Object.keys(a),kb=Object.keys(b);if(ka.join()!==kb.join())return 1e9;
	return Math.max(0,...ka.flatMap(k=>a[k].map((v,i)=>Math.abs(v-b[k][i]))))}`

func TestHomepageStudioFreeEditorBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newFreeEditorPage(t)
	m := pointer{t, page}
	num := func(js string, args ...any) float64 { return page.MustEval(js, args...).Num() }
	arr := func(js string) (x, y float64) {
		v := page.MustEval(js).Arr()
		return v[0].Num(), v[1].Num()
	}
	// diff measures the deviation between two JSON rect maps; the maps travel as strings.
	diff := func(a, b string) float64 {
		return num(`(a,b)=>(`+freeEditorDiff+`)(JSON.parse(a),JSON.parse(b))`, a, b)
	}
	items := func(P int) string { return page.MustEval(`P=>JSON.stringify(T.items(P))`, P).Str() }
	centreOf := func(path string) (float64, float64) {
		return arr(fmt.Sprintf(`()=>{const e=T.item(%q);e.scrollIntoView({block:'center'});return T.centre(e)}`, path))
	}
	must := func(ok bool, format string, args ...any) {
		t.Helper()
		if !ok {
			t.Fatalf(format, args...)
		}
	}
	op := func(name string) { page.MustEval(`n=>{T.q('[data-do="'+n+'"]').click();return T.wait(160)}`, name) }
	page.MustEval(`async()=>{
		const click=k=>T.q('[data-type="'+k+'"]').click();
		click('free');await T.wait(100);
		for(const k of ['shape','heading','text'])click(k);
		await T.wait(200);
	}`)
	k := num(`()=>T.k()`)
	t.Cleanup(func() {
		if errs := page.MustEval(`()=>__errors.join(' | ')`).Str(); errs != "" {
			t.Errorf("console errors or uncaught exceptions: %s", errs)
		}
	})

	step := func(name string, f func()) {
		t.Log(name)
		f()
	}
	step("palette drop lands where the ghost showed it", func() {
		before := items(0)
		tx, ty := arr(`()=>(e=>{e.scrollIntoView({block:'center'});return T.centre(e)})(T.q('[data-type=icon]'))`)
		sx, sy := arr(`()=>{const r=T.rect(T.sh().querySelector('[data-block="0"]'));const h=T.host().getBoundingClientRect(),k=T.k();return [h.x+(r[0]+300)*k,h.y+(r[1]+r[3]-80)*k]}`)
		m.down(tx, ty)
		m.to(sx, sy)
		ghost := page.MustEval(`()=>{window.__g=T.ghostRect();return !!__g}`).Bool()
		must(ghost, "no ghost while dragging a palette tile")
		m.up()
		must(num(`()=>Object.keys(T.items(0)).length`) == 4, "icon not added: %s", items(0))
		dev := num(`()=>Math.max(Math.abs(__g[0]-T.items(0)['0.0.3'][0]),Math.abs(__g[1]-T.items(0)['0.0.3'][1]))`)
		must(dev <= 1, "drop jumped by %.2f px (before %s)", dev, before)
	})

	step("move snaps, stays put after the redraw and undoes in one step", func() {
		before := items(0)
		x, y := centreOf("0.0.2")
		hx := num(`()=>T.items(0)['0.0.1'][0]`) // 3 px beside the heading's left edge, close to a second candidate
		cur := num(`()=>T.items(0)['0.0.2'][0]`)
		m.down(x, y)
		m.to(x+(hx+3-cur)*k, y+100*k)
		guides := num(`()=>{window.__mid=T.rect(T.item('0.0.2'));window.__gd=[...document.querySelectorAll('.hpb-guide')].map(e=>e.className+e.style.cssText).join('|');return document.querySelectorAll('.hpb-guide').length}`)
		m.up()
		must(guides > 0, "no snap guide while dragging")
		dev := num(`()=>Math.max(...T.rect(T.item('0.0.2')).map((v,i)=>Math.abs(v-__mid[i])))`)
		must(dev <= 1, "rect before pointerup differs from the redraw by %.2f px", dev)
		aligned := num(`()=>{const o=T.items(0),r=o['0.0.2'];delete o['0.0.2'];const ed=q=>[q[0],q[0]+q[2]/2,q[0]+q[2]];
			return Math.min(...Object.values(o).flatMap(q=>ed(q).flatMap(a=>ed(r).map(b=>Math.abs(a-b)))))}`)
		must(aligned < .5, "the moved item is not aligned with any edge or centre of another item (%.2f px)", aligned)
		others := page.MustEval(`()=>{const o=T.items(0);delete o['0.0.2'];return JSON.stringify(o)}`).Str()
		ref := page.MustEval(`b=>{const o=JSON.parse(b);delete o['0.0.2'];return JSON.stringify(o)}`, before).Str()
		must(diff(others, ref) <= .5, "other items moved: %s vs %s", others, ref)
		op("undo")
		must(diff(items(0), before) < .01, "undo did not restore all rects in one step: %s vs %s", items(0), before)
	})

	step("Escape during a drag changes neither the page nor the history", func() {
		before := items(0)
		must(page.MustEval(`()=>!T.q('[data-do=redo]').disabled`).Bool(), "redo should be available after the undo")
		x, y := centreOf("0.0.2")
		m.down(x, y)
		m.to(x+60*k, y+90*k)
		m.key(input.Escape)
		m.to(x+80*k, y+110*k)
		m.up()
		must(diff(items(0), before) < .01, "Escape did not cancel the drag: %s", items(0))
		must(page.MustEval(`()=>!T.q('[data-do=redo]').disabled`).Bool(), "the cancelled drag cleared the redo history")
		op("redo")
		must(diff(items(0), before) > 1, "redo no longer re-applies the earlier move")
	})

	step("move into another section", func() {
		page.MustEval(`async()=>{T.q('[data-type=free]').click();await T.wait(200)}`)
		n0 := num(`()=>Object.keys(T.items(0)).length`)
		x, y := centreOf("0.0.1")
		tx, ty := arr(`()=>{const e=T.sh().querySelector('[data-block="1"]');e.scrollIntoView({block:'center'});return T.centre(e)}`)
		_, y = centreOf("0.0.1")
		m.down(x, y)
		m.to(tx, ty)
		m.up()
		must(num(`()=>Object.keys(T.items(0)).length`) == n0-1 && num(`()=>Object.keys(T.items(1)).length`) == 1, "item did not move into section 1: %s %s", items(0), items(1))
		op("undo")
		must(num(`()=>Object.keys(T.items(0)).length`) == n0 && num(`()=>Object.keys(T.items(1)).length`) == 0, "undo of the section move failed")
	})

	step("resize with the corner handle", func() {
		x, y := centreOf("0.0.0")
		m.click(x, y)
		before := items(0)
		hx, hy := arr(`()=>T.handle('se')`)
		m.down(hx, hy)
		m.to(hx+40*k, hy+30*k)
		page.MustEval(`()=>{window.__mid=T.rect(T.item('0.0.0'))}`)
		m.up()
		dev := num(`()=>Math.max(...T.rect(T.item('0.0.0')).map((v,i)=>Math.abs(v-__mid[i])))`)
		must(dev <= 1, "resize jumped by %.2f px on release", dev)
		must(num(`()=>T.items(0)['0.0.0'][2]-200`) > 20, "item did not grow: %s", items(0))
		op("undo")
		must(diff(items(0), before) < .01, "one undo did not restore the size")
	})

	step("multi selection moves as one undo step", func() {
		before := items(0)
		x1, y1 := centreOf("0.0.0")
		x2, y2 := centreOf("0.0.1")
		m.click(x1, y1)
		must(page.Keyboard.Press(input.ShiftLeft) == nil, "shift")
		m.click(x2, y2)
		must(page.Keyboard.Release(input.ShiftLeft) == nil, "shift")
		must(num(`()=>T.sh().querySelectorAll('.selected').length`) == 2, "shift-click did not select two items")
		m.down(x1, y1)
		m.to(x1+50*k, y1+40*k)
		m.up()
		moved := page.MustEval(`b=>{const a=JSON.parse(b),n=T.items(0);return ['0.0.0','0.0.1'].map(p=>[n[p][0]-a[p][0],n[p][1]-a[p][1]].map(v=>Math.round(v)).join()).join('|')}`, before).Str()
		parts := strings.Split(moved, "|")
		must(parts[0] == parts[1] && parts[0] != "0,0", "selected items did not move together: %s", moved)
		op("undo")
		must(diff(items(0), before) < .01, "one undo did not restore both items")
	})

	step("phone: one moved item gets a manual frame, desktop stays", func() {
		desk := items(0)
		page.MustEval(`async()=>{T.q('[data-device=mobile]').click();await T.wait(500)}`)
		phone := items(0)
		x, y := centreOf("0.0.2")
		kk := num(`()=>T.k()`)
		m.down(x, y)
		m.to(x+15*kk, y+40*kk)
		m.up()
		moved := page.MustEval(`b=>{const a=JSON.parse(b),n=T.items(0);return Object.keys(n).filter(p=>Math.max(...n[p].map((v,i)=>Math.abs(v-a[p][i])))>.5).join()}`, phone).Str()
		must(moved == "0.0.2", "phone move changed %q instead of only 0.0.2", moved)
		page.MustEval(`async()=>{T.q('[data-device=desktop]').click();await T.wait(500)}`)
		must(diff(items(0), desk) <= .5, "desktop frames changed by a phone move: %s vs %s", items(0), desk)
	})

	step("export equals canvas at 1280, 768 and 390 px", func() {
		op("save")
		page.MustWait(`()=>!!window.doc&&!!doc.html`)
		for _, dev := range []struct {
			name  string
			width float64
		}{{"desktop", 1280}, {"tablet", 768}, {"mobile", 390}} {
			res := page.MustEval(`async(device,width)=>{
				T.q('[data-device="'+device+'"]').click();await T.wait(500);
				if(T.host().offsetWidth!==width)return 'paper is '+T.host().offsetWidth+' px wide';
				const measure=(root,k)=>{const main=root.querySelector('main').getBoundingClientRect();
					return [...root.querySelectorAll('section.free .field > .part')].map(e=>{const s=e.closest('section.free').getBoundingClientRect(),r=e.getBoundingClientRect();
						return r.width?[(r.x-main.x)/k,(r.y-s.y)/k,r.width/k,r.height/k]:null}).filter(Boolean)};
				const canvas=measure(T.sh(),T.k());
				const frame=document.createElement('iframe');
				frame.style.cssText='position:fixed;left:0;top:0;border:0;opacity:0;pointer-events:none;width:'+width+'px;height:8000px';
				frame.srcdoc=doc.html;document.body.append(frame);
				await new Promise(r=>frame.onload=r);await T.wait(200);
				const exported=measure(frame.contentDocument,1);frame.remove();
				if(canvas.length!==exported.length||!canvas.length)return 'item count '+canvas.length+' vs '+exported.length;
				const d=Math.max(...canvas.flatMap((r,i)=>r.map((v,j)=>Math.abs(v-exported[i][j]))));
				return d<=1?'':'export differs by '+d.toFixed(2)+' px: '+JSON.stringify(canvas)+' vs '+JSON.stringify(exported);
			}`, dev.name, dev.width).Str()
			must(res == "", "%s: %s", dev.name, res)
		}
		page.MustEval(`async()=>{T.q('[data-device=desktop]').click();await T.wait(400)}`)
	})

	step("convert a structured section keeps every rect", func() {
		page.MustEval(`async()=>{T.q('[data-type=hero]').click();await T.wait(250)}`)
		parts := `()=>{const s=T.sh().querySelector('[data-block].hero');const P=s.dataset.block;
			return JSON.stringify([...s.querySelectorAll('[data-field],img,.art')].filter(e=>e.getBoundingClientRect().width>0).map(e=>{const r=T.rect(e);return e.closest('.cta')?[r[0],r[1]+r[3]/2,r[2],0]:r}).sort((a,b)=>a[1]-b[1]||a[0]-b[0]))}`
		before := page.MustEval(parts).Str()
		page.MustEval(`async()=>{const s=T.sh().querySelector('.hero');s.scrollIntoView({block:'center'});await T.wait(100)}`)
		cx, cy := arr(`()=>T.centre(T.sh().querySelector('.hero [data-field]'))`)
		m.click(cx, cy)
		bx, by := arr(`()=>{const b=[...document.querySelectorAll('.hpb-convert,[data-sec=convert]')].find(e=>e.getBoundingClientRect().width>0);return b?T.centre(b):[0,0]}`)
		must(bx > 0, "no convert button for the selected section")
		m.click(bx, by)
		must(num(`()=>T.sh().querySelectorAll('.hero').length`) == 0, "the section was not converted")
		after := page.MustEval(`()=>{const f=[...T.sh().querySelectorAll('[data-block]')].filter(e=>e.dataset.block.split('.').length===1).find(e=>e.classList.contains('free')&&!e.classList.contains('hero')&&e.querySelectorAll('[data-field]').length>=3);
			return JSON.stringify([...f.querySelectorAll('[data-field],img,.art')].filter(e=>e.getBoundingClientRect().width>0).map(e=>{const r=T.rect(e);return e.closest('.cta')?[r[0],r[1]+r[3]/2,r[2],0]:r}).sort((a,b)=>a[1]-b[1]||a[0]-b[0]))}`).Str()
		d := num(`(a,b)=>{a=JSON.parse(a);b=JSON.parse(b);return a.length!==b.length?1e9:Math.max(...a.flatMap((r,i)=>r.map((v,j)=>Math.abs(v-b[i][j]))))}`, before, after)
		must(d <= 1.5, "convert moved parts by %.2f px: %s vs %s", d, before, after)
	})

	for _, id := range []string{"fjord", "flora", "haus", "yoga", "orbit"} {
		id := id
		step("converting every section of template "+id+" moves no text or picture", func() {
			photo := base64.StdEncoding.EncodeToString(mustReadUIFile(t, "img/homepage-studio/templates/"+id+".webp"))
			page.MustEval(`()=>{window.leave='keep'}`)
			res := page.MustEval(freeConvertTemplate, id, photo).Str()
			must(res == "", "%s", res)
		})
	}
}

// freeConvertTemplate loads one template, converts each convertible section and compares every text and
// picture rectangle (section relative) before and after. Texts are matched by content, pictures by order.
const freeConvertTemplate = `async(id,b64)=>{
	const T0=HomepageStudioTemplates,B=HomepageStudioBlocks,F=HomepageStudioFree,d=window.lang;
	const label=k=>d['homepage_studio.builder_'+k]||k;
	const photo='data:image/webp;base64,'+b64,photos={wheel:photo};
	T0.entries.forEach(e=>photos[e.id]=photo);
	const page=T0.build(T0.entries.find(e=>e.id===id),label,'de',photos);
	const dt=new DataTransfer();dt.items.add(new File([B.serialize(page)],'index.html',{type:'text/html'}));
	const input=document.querySelector('[data-import]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
	await T.wait(1200);
	const main=()=>T.sh().querySelector('main');
	const parts=P=>{const sec=main().children[P],o=T.rect(sec),seen={};
		return [...sec.querySelectorAll('[data-field],img,.art')].filter(e=>e.getBoundingClientRect().width>0&&(e.matches('img,.art')||(e.textContent||'').trim())).map(e=>{
			const r=T.rect(e),img=e.matches('img,.art');
			let key=img?'img':(e.textContent||'').replace(/[ \t\r\n\f]+/g,' ').trim();const rg=document.createRange();rg.selectNodeContents(e);const tw=img?0:rg.getBoundingClientRect().width;seen[key]=(seen[key]||0)+1;
			return [key+'#'+seen[key],[r[0]-o[0],r[1]-o[1],r[2],r[3]],!!e.closest('.cta'),tw]})};
	const out=[];
	for(let P=0;P<page.blocks.length;P++){
		const type=page.blocks[P].type;
		if(!F.convertible.includes(type))continue;
		main().children[P].scrollIntoView({block:'center'});await T.wait(80);
		const before=parts(P);
		if(!__arrange.convert(P)){out.push(id+' '+P+' '+type+': convert refused');continue}
		await T.wait(500);
		const after=Object.fromEntries(parts(P).map(a=>[a[0],a[1]])),afterW=Object.fromEntries(parts(P).map(a=>[a[0],a[3]]));
		const secH=[T.rect(main().children[P])[3]];
		for(const entry of before){const [key,b]=entry;
			const a=after[key];
			if(!a){out.push(id+' '+P+' '+type+': '+key+' missing after');continue}
			const cta=entry[2],dx=Math.min(Math.abs(a[0]-b[0]),Math.abs(a[0]+a[2]/2-b[0]-b[2]/2),Math.abs(a[0]+a[2]-b[0]-b[2])),dy=Math.abs((a[1]+(cta?a[3]/2:0))-(b[1]+(cta?b[3]/2:0))),dh=cta?0:Math.abs(a[3]-b[3]);
			const dt=Math.abs(afterW[key]-entry[3]);if(dt>3)out.push(id+' '+P+' '+type+': '+key.slice(0,24)+' text width '+entry[3].toFixed(1)+' -> '+afterW[key].toFixed(1));
			if(dx>1.5||dy>1.5||dh>1.5)out.push(id+' '+P+' '+type+': '+key.slice(0,24)+' dx '+(a[0]-b[0]).toFixed(1)+' dy '+(a[1]-b[1]).toFixed(1)+' dw '+(a[2]-b[2]).toFixed(1)+' dh '+(a[3]-b[3]).toFixed(1));
		}
	}
	return out.join('\n');
}`

func abs(v float64) float64 {
	if v < 0 {
		return -v
	}
	return v
}

// dragAfterResizeLib drives one mouse gesture with synthetic events. With resize, the stage gets its new width and
// the pointerdown and first pointermove follow in the same stretch of script, before the canvas has laid out again.
const dragAfterResizeLib = `()=>{
	T.resize=w=>{document.getElementById('hp-host').style.width=w+'px'};
	T.settled=async w=>{T.resize(w);await T.raf();await T.wait(200)};
	T.drag=async(el,dx,dy,resize)=>{
		if(resize)T.resize(resize);
		const [x,y]=T.centre(el);
		const fire=(type,x,y,buttons)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,composed:true,cancelable:true,
			isPrimary:true,pointerId:1,pointerType:'mouse',button:type==='pointermove'?-1:0,buttons,clientX:x,clientY:y}));
		fire('pointerdown',x,y,1);
		fire('pointermove',x+dx/8,y+dy/8,1);
		await T.raf();
		fire('pointermove',x+dx/2,y+dy/2,1);await T.raf();
		fire('pointermove',x+dx,y+dy,1);await T.raf();
		fire('pointerup',x+dx,y+dy,0);await T.wait(200);
	};
}`

// A drag that starts before the canvas has laid out a resized stage must neither be cancelled nor jump.
func TestHomepageStudioDragAfterResizeBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	noErrors := func(t *testing.T, page *rod.Page) {
		t.Helper()
		if errs := page.MustEval(`()=>T.errors.join(' | ')`).Str(); errs != "" {
			t.Errorf("console errors or uncaught exceptions: %s", errs)
		}
	}
	t.Run("palette tile", func(t *testing.T) {
		page := newFreeEditorPage(t)
		page.MustEval(dragAfterResizeLib)
		dropped := page.MustEval(`async()=>{
			const tile=T.q('.hpb-palette [data-type=hero]');
			tile.scrollIntoView({block:'center'});
			const [x,y]=T.centre(tile),r=T.host().getBoundingClientRect();
			// The paper stays centred in the narrower stage; this point is on it before and after.
			await T.drag(tile,r.x+r.width/2-100-x,r.y+60-y,1300);
			return !!T.sh().querySelector('.hero');
		}`).Bool()
		if !dropped {
			t.Error("the palette drag after a resize added no hero block")
		}
		noErrors(t, page)
	})
	t.Run("item in a free section", func(t *testing.T) {
		page := newFreeEditorPage(t)
		page.MustEval(dragAfterResizeLib)
		res := page.MustEval(`async()=>{
			T.q('[data-type=free]').click();await T.wait(100);
			T.q('[data-type=shape]').click();await T.wait(200);
			const item=()=>T.item('0.0.0'),show=async()=>{item().scrollIntoView({block:'center'});await T.raf()};
			const drag=async resize=>{await show();await T.drag(item(),90,70,resize);return T.rect(item())};
			await T.settled(1300);
			const before=T.rect(item()),settled=await drag();
			T.q('[data-do=undo]').click();await T.wait(200);
			const undone=T.rect(item());
			await T.settled(1500);
			const pending=await drag(1300);
			return {before,settled,undone,pending};
		}`)
		rect := func(key string) (r [4]float64) {
			for i, v := range res.Get(key).Arr() {
				r[i] = v.Num()
			}
			return r
		}
		before, settled, undone, pending := rect("before"), rect("settled"), rect("undone"), rect("pending")
		if abs(settled[0]-before[0]) < 20 || abs(settled[1]-before[1]) < 20 {
			t.Fatalf("the settled drag did not move the item: %v -> %v", before, settled)
		}
		for i := range before {
			if abs(undone[i]-before[i]) > .5 {
				t.Fatalf("undo did not restore the item: %v -> %v", before, undone)
			}
		}
		for i := range settled {
			if abs(pending[i]-settled[i]) > 2 {
				t.Errorf("drag with a pending re-layout ended at %v, the settled drag at %v (start %v)", pending, settled, before)
				break
			}
		}
		noErrors(t, page)
	})
}
