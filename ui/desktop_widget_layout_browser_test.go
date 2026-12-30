package ui

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/proto"
)

func TestDesktopWidgetLayoutBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	shell := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	cut := strings.LastIndex(shell, "    ensureDesktopRadialMenuAnchor();")
	if cut < 0 {
		t.Fatal("shell startup seam missing")
	}
	shell = shell[:cut] + `
window.layout = {state, updateWidgetCard, resizeWidgetToContent, alignDefaultBuiltinWidgetStack, wireDraggableWidget, syncWidgetGrid};
window.t = key => key;
api = async (url, options) => {
    if (url !== '/api/desktop/widgets' || options.method !== 'POST') throw Error('unexpected request');
    const record = JSON.parse(options.body);
    state.bootstrap.widgets = state.bootstrap.widgets.map(w => w.id === record.id ? record : w);
    localStorage.setItem('layout', JSON.stringify(state.bootstrap.widgets));
    window.saved = record;
};
loadBootstrap = async () => state.bootstrap.widgets.forEach((w, i) => updateWidgetCard(document.querySelector('[data-widget-id="'+w.id+'"]'), w, i));
state.bootstrap = {widgets: JSON.parse(localStorage.getItem('layout') || 'null') || [
    {id:'builtin-weather', type:'builtin', w:320, x:0, y:0},
    {id:'builtin-sysmon', type:'builtin', w:460, x:0, y:0},
    {id:'builtin-printer', type:'builtin', w:300, x:400, y:160},
    {id:'custom', type:'html', entry:'custom.html', w:600, x:48, y:160, config:{keep:'yes'}},
    {id:'sticky', type:'sticky-note', w:220, x:400, y:400, config:{text:'Remember',auto_size:false}}
]};
for (const [i, widget] of state.bootstrap.widgets.entries()) {
    const card = document.createElement('article');
    document.querySelector('#vd-widgets').appendChild(card);
    updateWidgetCard(card, widget, i);
    if (widget.type !== 'sticky-note') card.style.setProperty('--vd-widget-auto-height', '120px');
    wireDraggableWidget(card, widget);
}
})();`
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `<html><link rel="stylesheet" href="/css/desktop-widgets.css"><style>*{box-sizing:border-box}body{margin:0}#vd-workspace{position:relative;width:1103px;height:803px}</style><div id="vd-workspace"><div id="vd-widgets" class="vd-widgets"></div></div><script>window.errors=[];window.addEventListener('error',e=>errors.push(e.message));</script><script src="/shell.js"></script></html>`)
	})
	mux.HandleFunc("/shell.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, shell)
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	page := newSmokeBrowser(t).MustPage(server.URL + "/fixture").Timeout(30 * time.Second)
	defer page.Close()
	page.MustSetViewport(1200, 950, 1, false)
	page.MustWaitLoad()
	if !page.MustEval(`()=>document.querySelectorAll('.vd-widget').length===5 && [...document.querySelectorAll('.vd-widget')].every(c=>c.offsetWidth===320 && c.offsetLeft%8===0 && c.offsetTop%8===0)`).Bool() {
		t.Fatalf("all widget types must restore at weather width on the shared grid: %s", page.MustEval(`()=>JSON.stringify({errors,cards:[...document.querySelectorAll('.vd-widget')].map(c=>({id:c.dataset.widgetId,w:c.offsetWidth,x:c.offsetLeft,y:c.offsetTop}))})`).Str())
	}
	if !page.MustEval(`()=>{layout.alignDefaultBuiltinWidgetStack();const w=document.querySelector('[data-widget-id="builtin-weather"]'),s=document.querySelector('[data-widget-id="builtin-sysmon"]');return s.offsetLeft===w.offsetLeft && s.offsetTop%8===0 && s.offsetTop>=w.offsetTop+w.offsetHeight+8}`).Bool() {
		t.Fatal("default widget stack must keep its gap and grid alignment")
	}
	// Verify live mouse snapping before release, then the persisted/reloaded geometry.
	page.Mouse.MustMoveTo(60, 165).MustDown(proto.InputMouseButtonLeft).MustMoveTo(67, 178)
	if !page.MustEval(`()=>{const c=document.querySelector('[data-widget-id="custom"]');return c.offsetLeft===56 && c.offsetTop===176 && c.classList.contains('vd-dragging') && !window.saved}`).Bool() {
		t.Fatal("widget must snap during movement")
	}
	page.Mouse.MustUp(proto.InputMouseButtonLeft)
	waitForJSBool(t, page, `()=>saved?.x===56 && saved?.y===176 && saved?.w===320 && saved?.config.keep==='yes'`)
	page.MustReload().MustWaitLoad()
	if !page.MustEval(`()=>{const c=document.querySelector('[data-widget-id="custom"]');return c.offsetLeft===56 && c.offsetTop===176 && c.offsetWidth===320}`).Bool() {
		t.Fatal("reload must retain snapped geometry")
	}
	page.Mouse.MustMoveTo(68, 181).MustDown(proto.InputMouseButtonLeft).MustMoveTo(1190, 940).MustUp(proto.InputMouseButtonLeft)
	waitForJSBool(t, page, `()=>saved?.x===768 && saved?.y===672`)
	if !page.MustEval(`()=>{const c=document.querySelector('[data-widget-id="custom"]');layout.resizeWidgetToContent('custom',{width:900,viewportWidth:280,height:80});return c.offsetWidth===320 && parseFloat(c.style.getPropertyValue('--vd-widget-frame-height'))>=80}`).Bool() {
		t.Fatal("iframe resize must adapt height without widening the card")
	}
	// Interactive controls and readonly cards must never initiate a drag.
	page.MustEval(`()=>{const c=document.querySelector('[data-widget-id="custom"]');c.innerHTML='<button>Action</button>';window.saved=null;}`)
	page.MustElement("[data-widget-id=custom] button").MustClick()
	page.MustEval(`()=>layout.state.bootstrap.readonly=true`)
	page.Mouse.MustMoveTo(780, 677).MustDown(proto.InputMouseButtonLeft).MustMoveTo(800, 690).MustUp(proto.InputMouseButtonLeft)
	if !page.MustEval(`()=>!window.saved && document.querySelector('[data-widget-id="custom"]').offsetLeft===768`).Bool() {
		t.Fatal("controls and readonly state must prevent widget dragging")
	}
	// A pinned widget keeps its place: the drag is refused and no position is stored.
	page.MustEval(`()=>layout.state.bootstrap.readonly=false`)
	page.MustEval(`()=>{const w=layout.state.bootstrap.widgets.find(w=>w.id==='builtin-sysmon');w.config=Object.assign({},w.config,{pinned:true});layout.updateWidgetCard(document.querySelector('[data-widget-id="builtin-sysmon"]'),w,0);const c=document.querySelector('[data-widget-id="builtin-sysmon"]');window.pinnedBefore={x:c.offsetLeft,y:c.offsetTop};window.saved=null;}`)
	pinStart := page.MustEval(`()=>{const r=document.querySelector('[data-widget-id="builtin-sysmon"]').getBoundingClientRect();return {x:r.left+16,y:r.top+16};}`)
	pinX, pinY := pinStart.Get("x").Num(), pinStart.Get("y").Num()
	page.Mouse.MustMoveTo(pinX, pinY).MustDown(proto.InputMouseButtonLeft).MustMoveTo(pinX+140, pinY+140).MustUp(proto.InputMouseButtonLeft)
	if !page.MustEval(`()=>{const c=document.querySelector('[data-widget-id="builtin-sysmon"]');return !window.saved && c.offsetLeft===window.pinnedBefore.x && c.offsetTop===window.pinnedBefore.y && c.classList.contains('vd-widget-pinned') && !!c.querySelector('.vd-widget-pin')}`).Bool() {
		t.Fatal("a pinned widget must keep its position and show a pin badge")
	}
	if !page.MustEval(`()=>{document.querySelector('#vd-workspace').style.width='300px';layout.state.bootstrap.widgets.forEach((w,i)=>layout.updateWidgetCard(document.querySelector('[data-widget-id="'+w.id+'"]'),w,i));return [...document.querySelectorAll('.vd-widget')].every(c=>c.offsetWidth===284 && c.offsetLeft===8 && c.offsetLeft+c.offsetWidth<=300)}`).Bool() {
		t.Fatal("all widgets must fit a narrow workspace with the same width")
	}
	page.MustEval(`()=>{
	 const icons=document.createElement('div');icons.id='vd-icons';
	 icons.innerHTML='<button class="vd-icon" style="position:absolute;left:110px;top:18px;width:92px;height:88px">Shortcut</button>';
	 document.querySelector('#vd-workspace').appendChild(icons);
	 const host=document.querySelector('#vd-widgets'), workspace=document.querySelector('#vd-workspace');
	 workspace.style.width=innerWidth+'px'; workspace.style.height=innerHeight+'px';
	 for (const id of ['builtin-weather','builtin-sysmon']) {
	  const widget=layout.state.bootstrap.widgets.find(item=>item.id===id);
	  widget.x=1200; widget.y=id==='builtin-weather'?288:8;
	  layout.updateWidgetCard(host.querySelector('[data-widget-id="'+id+'"]'),widget,0);
	 }
	 const mesh={id:'builtin-meshcore',type:'builtin',w:320,x:872,y:8};
	 layout.state.bootstrap.widgets.push(mesh);
	 const card=document.createElement('article'); card.className='vd-widget'; host.appendChild(card);
	 layout.updateWidgetCard(card,mesh,layout.state.bootstrap.widgets.length-1);
	 card.innerHTML='<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">'+Array.from({length:6},(_,i)=>'<button type="button" data-mesh-action="'+i+'">Action '+(i+1)+'</button>').join('')+'</div>';
	 layout.wireDraggableWidget(card,mesh);
	}`)
	for _, width := range []int{1280, 1024, 821, 1281, 1440, 1527} {
		page.MustSetViewport(width, 768, 1, false)
		page.MustEval(`()=>{const workspace=document.querySelector('#vd-workspace');workspace.style.width=innerWidth+'px';workspace.style.height=innerHeight+'px';layout.syncWidgetGrid();}`)
		if !page.MustEval(`()=>{
		 const host=document.querySelector('#vd-widgets'), cards=[...host.querySelectorAll(':scope > .vd-widget')];
		 const mesh=host.querySelector('[data-widget-id="builtin-meshcore"]');
		 mesh.scrollIntoView({block:'nearest'});
		 const buttons=[...mesh.querySelectorAll('[data-mesh-action]')];
		 const overlaps=(a,b)=>{const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();return x.left<y.right&&x.right>y.left&&x.top<y.bottom&&x.bottom>y.top};
		 const laidOut=cards.every((card,i)=>cards.slice(i+1).every(other=>!overlaps(card,other)));
		 const reachable=buttons.length===6&&buttons.every(button=>{const r=button.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&hit&&(hit===button||button.contains(hit))&&r.bottom<=mesh.getBoundingClientRect().bottom+0.5;});
		 return document.elementFromPoint(156,62)?.classList.contains('vd-icon')&&getComputedStyle(host).display==='grid'&&getComputedStyle(mesh).position==='relative'&&laidOut&&reachable&&mesh.style.left==='872px'&&mesh.style.top==='8px';
		}`).Bool() {
			t.Fatalf("%d px temporary widget grid must separate saved collisions and keep every MeshCore action reachable", width)
		}
	}
	// Restoring the profile while narrow clamps the inline position, not the saved coordinates.
	page.MustEval(`()=>{const card=document.querySelector('[data-widget-id="builtin-sysmon"]');layout.updateWidgetCard(card, card._widgetData, 0);layout.syncWidgetGrid();}`)
	page.MustSetViewport(820, 768, 1, false)
	if !page.MustEval(`()=>getComputedStyle(document.querySelector('#vd-widgets')).display==='none'`).Bool() {
		t.Fatal("mobile widgets must stay in the drawer")
	}
	for _, width := range []int{1528, 1920} {
		page.MustSetViewport(width, 1080, 1, false)
		page.MustEval(`()=>{const workspace=document.querySelector('#vd-workspace');workspace.style.width=innerWidth+'px';workspace.style.height=innerHeight+'px';layout.syncWidgetGrid();}`)
		if !page.MustEval(`()=>{const mesh=document.querySelector('[data-widget-id="builtin-meshcore"]');return getComputedStyle(document.querySelector('#vd-widgets')).display!=='grid'&&getComputedStyle(mesh).position==='absolute'&&document.querySelector('[data-widget-id="builtin-sysmon"]').offsetLeft===1200&&mesh.offsetLeft===872&&mesh.offsetTop===8&&mesh.style.left==='872px'&&mesh.style.top==='8px'}`).Bool() {
			t.Fatalf("returning to %d px must restore saved widget positions unchanged", width)
		}
	}
}
