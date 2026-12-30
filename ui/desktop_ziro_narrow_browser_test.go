package ui

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

func TestDesktopZiroNarrowFrameScrollBrowser(t *testing.T) {
	bridge := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>
			html,body{margin:0;min-width:1100px;min-height:600px;font:14px sans-serif}
			main{display:flex;gap:14px;width:1100px;padding:24px;box-sizing:border-box}
			label{display:flex;flex-direction:column;gap:8px;flex:0 0 106px}
			input{box-sizing:border-box;width:100%;height:34px}
			</style><main>`)
		for i := 1; i <= 9; i++ {
			fmt.Fprintf(w, `<label>Parameter %d<input data-field="%d" aria-label="Parameter %d"></label>`, i, i, i)
		}
		fmt.Fprint(w, `</main><script>
			const params=new URLSearchParams(location.hash.slice(1)),parentOrigin=params.get('parent_origin'),challenge=params.get('aurago_ziro');
			const report=()=>{const field=document.querySelector('[data-field="9"]'),rect=field.getBoundingClientRect();parent.postMessage({ziroTest:'layout',innerWidth,clientWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,scrollLeft:document.scrollingElement.scrollLeft,fieldCount:document.querySelectorAll('input').length,last:{left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom},focused:document.activeElement?.dataset?.field||'',value:field.value},parentOrigin)};
			addEventListener('scroll',report,{passive:true});addEventListener('focusin',report);addEventListener('input',report);
			parent.postMessage({ziro:1,type:'ready',challenge},parentOrigin);report();
			addEventListener('message',event=>{if(event.data?.ziro!==1||event.data.type!=='connect'||!event.ports[0])return;const port=event.ports[0];port.onmessage=message=>{const data=message.data||{};port.postMessage({ziro:1,reply:data.id,payload:data.type==='draft'?{draft:false}:{}})}});
			</script>`)
	}))
	defer bridge.Close()
	parent := http.NewServeMux()
	parent.Handle("/js/", http.FileServer(http.FS(Content)))
	parent.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprintf(w, `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style>
			<div id="ziro-narrow-host" class="vd-window-content" style="position:fixed;left:24px;top:24px;width:390px;height:520px;box-sizing:border-box;overflow:hidden"></div>
			<script src="/js/desktop/apps/ziro-files.js"></script><script src="/js/desktop/apps/ziro-designer.js"></script><script>
			window.fixtureErrors=[];addEventListener('error',event=>fixtureErrors.push(event.message));addEventListener('unhandledrejection',event=>fixtureErrors.push(String(event.reason)));
			window.ziroNarrowBridge=%q;window.ziroScrollState=null;
			addEventListener('message',event=>{if(event.data?.ziroTest==='layout')window.ziroScrollState=event.data;});
			const host=document.getElementById('ziro-narrow-host'),deps={t:key=>key,esc:value=>String(value),api:async url=>url==='/api/desktop/ziro/open'?{url:ziroNarrowBridge}:{},openURL:'/api/desktop/ziro/open',
				makeSandboxedFrame:url=>{const frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-scripts allow-same-origin');frame.src=url;window.ziroNarrowFrame=frame;return frame;},
				registerWindowCleanup:()=>{},registerSessionAction:()=>{},decideSessionAction:async()=>null,modalDialog:async()=>null,openFileDialog:async()=>({canceled:true}),saveFileDialog:async()=>({canceled:true}),
				isReadonly:()=>false,updateContext:()=>{},setBeforeClose:()=>{},openProjectWindow:()=>false};
			ZiroDesignerApp.render(host,'ziro-narrow-fixture',{id:'store-ziro-designer'},{},deps).then(()=>window.ziroNarrowReady=true).catch(error=>fixtureErrors.push(String(error)));
			</script>`, bridge.URL)
	})
	server := httptest.NewServer(parent)
	defer server.Close()
	page := newSmokeBrowser(t).MustPage(server.URL + "/fixture").Timeout(60 * time.Second)
	t.Cleanup(func() { _ = page.Close() })
	page.MustSetViewport(1280, 720, 1, false).MustWaitLoad()
	ready := page.MustEval(`async()=>{
		for(let turn=0;turn<100;turn++){
			if(window.ziroNarrowReady&&window.ziroScrollState?.fieldCount===9&&window.ziroNarrowFrame?.contentWindow)return true;
			if(window.fixtureErrors?.length)return false;
			await new Promise(resolve=>setTimeout(resolve,50));
		}
		return false;
	}`).Bool()
	if !ready {
		state := page.MustEval(`()=>JSON.stringify({url:location.href,ready:document.readyState,readyFlag:window.ziroNarrowReady||false,errors:window.fixtureErrors||[],frame:window.ziroNarrowFrame?.outerHTML||null,host:document.getElementById('ziro-narrow-host')?.innerHTML||null,state:window.ziroScrollState})`).Str()
		t.Fatalf("Ziro fixture did not report its narrow viewport: %s", state)
	}
	if got := page.MustEval(`()=>JSON.stringify({frame:ziroNarrowFrame.getBoundingClientRect().toJSON(),state:ziroScrollState})`).Str(); !page.MustEval(`()=>{
		const frame=ziroNarrowFrame.getBoundingClientRect(),state=ziroScrollState;
		return frame.width>350&&frame.width<=390&&Math.abs(frame.width-state.innerWidth)<=1&&state.scrollWidth>=1090&&state.scrollLeft===0&&state.last.left>state.innerWidth;
	}`).Bool() {
		t.Fatalf("narrow Ziro iframe did not expose an internally scrollable viewport within a 390px window: %s", got)
	}
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true}).Call(page); err != nil {
		t.Fatal(err)
	}
	touch := func(kind proto.InputDispatchTouchEventType, points []*proto.InputTouchPoint) {
		t.Helper()
		if err := (proto.InputDispatchTouchEvent{Type: kind, TouchPoints: points}).Call(page); err != nil {
			t.Fatal(err)
		}
	}
	for gesture := 0; gesture < 4; gesture++ {
		frame := page.MustEval(`()=>ziroNarrowFrame.getBoundingClientRect().toJSON()`)
		startX := frame.Get("right").Num() - 42
		endX := frame.Get("left").Num() + 42
		y := frame.Get("top").Num() + frame.Get("height").Num()*.65
		touch(proto.InputDispatchTouchEventTypeTouchStart, []*proto.InputTouchPoint{{X: startX, Y: y}})
		for step := 1; step <= 8; step++ {
			x := startX + (endX-startX)*float64(step)/8
			touch(proto.InputDispatchTouchEventTypeTouchMove, []*proto.InputTouchPoint{{X: x, Y: y}})
		}
		touch(proto.InputDispatchTouchEventTypeTouchEnd, []*proto.InputTouchPoint{})
		page.MustWait(`()=>ziroScrollState?.scrollLeft>0`)
	}
	if got := page.MustEval(`()=>JSON.stringify(ziroScrollState)`).Str(); !page.MustEval(`()=>ziroScrollState.scrollLeft>500&&ziroScrollState.last.left<ziroScrollState.innerWidth&&ziroScrollState.last.right>0`).Bool() {
		t.Fatalf("touch swipes did not bring the final Ziro field into the narrow viewport: %s", got)
	}
	spot := page.MustEval(`()=>{const frame=ziroNarrowFrame.getBoundingClientRect(),field=ziroScrollState.last;return{x:frame.left+(field.left+field.right)/2,y:frame.top+(field.top+field.bottom)/2};}`)
	page.Mouse.MustMoveTo(spot.Get("x").Num(), spot.Get("y").Num())
	page.Mouse.MustClick(proto.InputMouseButtonLeft)
	page.MustWait(`()=>ziroScrollState?.focused==='9'`)
	page.Keyboard.MustType(input.KeyA)
	page.MustWait(`()=>ziroScrollState?.value==='a'`)
	finalState := page.MustEval(`()=>JSON.stringify({frameWidth:ziroNarrowFrame.getBoundingClientRect().width,viewport:ziroScrollState.innerWidth,documentWidth:ziroScrollState.scrollWidth,scrollLeft:ziroScrollState.scrollLeft,lastField:ziroScrollState.last,focused:ziroScrollState.focused,value:ziroScrollState.value})`).Str()
	t.Logf("390px Ziro window: %s; touch panning exposed the last field for mouse focus and keyboard input", finalState)
	if errs := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); errs != "[]" {
		t.Fatalf("browser runtime errors: %s", errs)
	}
}
