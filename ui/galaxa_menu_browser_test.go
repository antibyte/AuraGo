package ui

import (
	"os"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

func TestGalaxaMenuKeyboardBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1")
	}
	server := galaxaArcadeServer(t)
	page := newGalaxaSmokeBrowser(t).NoDefaultDevice().MustPage().Timeout(120 * time.Second)
	defer page.Close()
	page.MustSetViewport(1000, 850, 1, false)
	page.MustNavigate(server.URL + "/fixture").MustWaitLoad()
	page.MustWait(`()=>!!document.querySelector('[data-title-action="start"]')`)
	page.MustElement("[data-title-action=start]").MustFocus()
	if !page.MustEval(`() => {
		const b = document.activeElement;
		return b.textContent.includes('Enter') && b.getAttribute('aria-keyshortcuts') === 'Enter Space'
			&& document.querySelectorAll('[data-title-action="ship"][aria-pressed=true]').length === 1;
	}`).Bool() {
		t.Fatal("start shortcut or ship selection missing")
	}
	if !page.MustEval(`()=>['start','settings','daily','relics','mode'].every(id =>
		document.querySelector('[data-title-action="'+id+'"]')?.getBoundingClientRect().width > 0)`).Bool() {
		t.Fatal("a title control is missing")
	}
	page.MustElement("[data-ship=interceptor]").MustFocus()
	page.Keyboard.MustType(input.Space)
	page.MustWait(`()=>document.activeElement.getAttribute('aria-pressed')==='true' && game.settings.ship==='interceptor'`)
	page.MustElement("[data-title-action=mode]").MustFocus()
	page.Keyboard.MustType(input.Enter)
	page.MustWait(`()=>game.settings.mode==='endless' && !!document.activeElement.getAttribute('aria-label')`)
	page.Keyboard.MustType(input.KeyS)
	page.MustWait(`()=>document.activeElement.dataset.setting==='sound'`)
	if !page.MustEval(`() => {
		const controls = document.querySelectorAll('[data-setting]');
		return controls.length === 14 && Array.from(controls).every(c =>
			(c.getAttribute('aria-label') || c.textContent).trim() && c.getBoundingClientRect().width > 0);
	}`).Bool() {
		t.Fatal("a setting is missing its control or accessible name")
	}
	page.Keyboard.MustType(input.ArrowDown, input.ArrowRight)
	page.MustWait(`() => document.activeElement.dataset.setting === 'difficulty' &&
		document.activeElement.dataset.value === 'hard' && game.settings.diff === 'hard'`)
	page.Keyboard.MustType(input.ArrowDown, input.Home)
	page.MustWait(`() => document.activeElement.type === 'range' &&
		game.settings.vol === 0 && document.activeElement.getAttribute('aria-valuetext') === '0%'`)
	page.Keyboard.MustType(input.Escape)
	page.MustWait(`()=>document.activeElement.dataset.titleAction==='settings'`)
	page.Keyboard.MustType(input.Enter)
	page.MustWait(`()=>document.activeElement.dataset.setting==='sound'`)
	page.MustEval(`()=>{Object.assign(document.getElementById('host').style,{width:'340px',height:'470px'})}`)
	page.MustElement("[data-setting=quit]").MustFocus()
	page.Keyboard.MustType(input.Space)
	page.MustWait(`()=>document.activeElement.dataset.titleAction==='settings'`)
	page.MustElement("[data-title-action=start]").MustClick()
	page.MustWait(`()=>!document.querySelector('.galaxa-title-controls') && !document.querySelector('.galaxa-settings-controls')`)
	if !page.MustEval(`()=>['STAGE_INTRO','PLAYING'].includes(game.G.st) && errors.length===0`).Bool() {
		t.Fatal("start action left menu controls visible or did not enter the game")
	}
	if err := page.Keyboard.Press(input.ArrowLeft); err != nil {
		t.Fatal(err)
	}
	pressed := page.MustEval(`()=>game.G.kb.l`).Bool()
	if err := page.Keyboard.Release(input.ArrowLeft); err != nil {
		t.Fatal(err)
	}
	if !pressed || page.MustEval(`()=>game.G.kb.l`).Bool() {
		t.Fatal("the native start action did not return movement keys to the game")
	}
}

func TestGalaxaPauseControlsBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1")
	}
	server := galaxaArcadeServer(t)
	page := newGalaxaSmokeBrowser(t).NoDefaultDevice().MustPage().Timeout(30 * time.Second)
	defer page.Close()
	page.MustSetViewport(390, 844, 1, false)
	page.MustNavigate(server.URL + "/fixture").MustWaitLoad()
	page.MustWait(`()=>!!document.querySelector('[data-title-action="start"]')`)
	page.MustEval(`()=>{
		const host=document.getElementById('host');host.style.width='390px';host.style.height='844px';
		cancelAnimationFrame(game.rafId);game.rafId=0;game.GalagaMusic.stop();game.resetRun(19);game.startStage();
		game.G.st='PLAYING';game.G.p.inv=1e8;game.renderFrame();game.rafId=requestAnimationFrame(game.loop);
	}`)

	if err := page.Keyboard.Press(input.Escape); err != nil {
		t.Fatal(err)
	}
	if err := page.Keyboard.Release(input.Escape); err != nil {
		t.Fatal(err)
	}
	page.MustWait(`()=>game.G.st==='PAUSED'&&document.activeElement?.dataset.pauseAction==='resume'`)
	if !page.MustEval(`()=>{
		const menu=document.querySelector('.galaxa-pause-controls'),buttons=[...document.querySelectorAll('[data-pause-action]')];
		return menu?.getAttribute('role')==='group'&&menu.getAttribute('aria-label')===game.t('galaxa.paused')&&
			buttons.length===3&&['resume','restart','quit'].every((name,i)=>buttons[i].getAttribute('aria-label')===game.t('galaxa.'+name))&&
			buttons.every(button=>button.getBoundingClientRect().width>0&&button.getBoundingClientRect().height>0);
	}`).Bool() {
		t.Fatal("pause actions are not visible native controls with accessible names")
	}
	if !page.MustEval(`()=>{
		const names=['resume','restart','quit'].map(name=>game.t('galaxa.'+name)),drawn=[];
		const draw=game.c.fillText;
		game.c.fillText=function(text,...args){if(names.includes(String(text)))drawn.push(String(text));return draw.apply(this,[text,...args])};
		try{game.renderFrame()}finally{game.c.fillText=draw}
		const buttons=[...document.querySelectorAll('[data-pause-action]')];
		return drawn.length===0&&buttons.every((button,index)=>button.textContent===names[index]);
	}`).Bool() {
		t.Fatal("pause action names were duplicated in canvas text or missing from native controls")
	}
	if err := page.Keyboard.Press(input.ArrowDown); err != nil {
		t.Fatal(err)
	}
	if err := page.Keyboard.Release(input.ArrowDown); err != nil {
		t.Fatal(err)
	}
	page.MustWait(`()=>game.G.pauseSel===1&&document.activeElement?.dataset.pauseAction==='restart'`)
	if err := page.Keyboard.Press(input.ArrowUp); err != nil {
		t.Fatal(err)
	}
	if err := page.Keyboard.Release(input.ArrowUp); err != nil {
		t.Fatal(err)
	}
	page.MustWait(`()=>game.G.pauseSel===0&&document.activeElement?.dataset.pauseAction==='resume'`)
	page.MustEval(`()=>{window.resumeClickCount=0;document.querySelector('[data-pause-action="resume"]').addEventListener('click',()=>window.resumeClickCount++)}`)
	if err := page.Keyboard.Press(input.Enter); err != nil {
		t.Fatal(err)
	}
	if err := page.Keyboard.Release(input.Enter); err != nil {
		t.Fatal(err)
	}
	time.Sleep(100 * time.Millisecond)
	resumeResult := page.MustEval(`()=>JSON.stringify({state:game.G.st,previous:game.G._prevSt,active:document.activeElement?.id,action:document.activeElement?.dataset.pauseAction,clicks:window.resumeClickCount,menu:!!document.querySelector('.galaxa-pause-controls')})`).Str()
	if !page.MustEval(`()=>game.G.st==='PLAYING'&&!document.querySelector('.galaxa-pause-controls')&&document.activeElement.id==='host'&&window.resumeClickCount===1`).Bool() {
		t.Fatalf("keyboard Resume did not activate exactly once and return focus: %s", resumeResult)
	}

	if err := (proto.InputDispatchKeyEvent{Type: proto.InputDispatchKeyEventTypeKeyDown, Key: "Escape", Code: "Escape", WindowsVirtualKeyCode: 27}).Call(page); err != nil {
		t.Fatal(err)
	}
	time.Sleep(350 * time.Millisecond)
	if err := (proto.InputDispatchKeyEvent{Type: proto.InputDispatchKeyEventTypeKeyDown, Key: "Escape", Code: "Escape", WindowsVirtualKeyCode: 27, AutoRepeat: true}).Call(page); err != nil {
		t.Fatal(err)
	}
	if err := (proto.InputDispatchKeyEvent{Type: proto.InputDispatchKeyEventTypeKeyUp, Key: "Escape", Code: "Escape", WindowsVirtualKeyCode: 27}).Call(page); err != nil {
		t.Fatal(err)
	}
	page.MustWait(`()=>game.G.st==='PAUSED'&&document.activeElement?.dataset.pauseAction==='resume'`)
	if err := page.Keyboard.Press(input.Escape); err != nil {
		t.Fatal(err)
	}
	if err := page.Keyboard.Release(input.Escape); err != nil {
		t.Fatal(err)
	}
	page.MustWait(`()=>game.G.st==='PLAYING'`)

	page.MustEval(`()=>{
		const buttons=Array.from({length:16},()=>({pressed:false}));
		window.pausePad={axes:[0,0],buttons};
		Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[window.pausePad]});
	}`)
	if err := page.Keyboard.Press(input.Escape); err != nil {
		t.Fatal(err)
	}
	if err := page.Keyboard.Release(input.Escape); err != nil {
		t.Fatal(err)
	}
	page.MustWait(`()=>game.G.st==='PAUSED'`)
	page.MustEval(`()=>{
		window.pauseActionCount=0;const action=game.activatePauseSelection;
		game.activatePauseSelection=index=>{window.pauseActionCount++;return action(index)};
		window.pausePad.buttons[13].pressed=true;
	}`)
	page.MustWait(`()=>game.G.pauseSel===1&&document.activeElement?.dataset.pauseAction==='restart'`)
	page.MustEval(`()=>{window.pausePad.buttons[13].pressed=false;window.pausePad.buttons[0].pressed=true}`)
	page.MustWait(`()=>game.G.st==='TITLE'&&!!document.querySelector('[data-title-action="start"]')&&window.pauseActionCount===1`)
	time.Sleep(150 * time.Millisecond)
	if !page.MustEval(`()=>game.G.st==='TITLE'&&!!document.querySelector('[data-title-action="start"]')&&window.pauseActionCount===1`).Bool() {
		t.Fatal("a held gamepad confirm activated the title action a second time")
	}
	page.MustEval(`()=>{window.pausePad.buttons[0].pressed=false}`)

	page.MustElement(`[data-title-action="start"]`).MustClick()
	page.MustWait(`()=>['STAGE_INTRO','PLAYING'].includes(game.G.st)`)
	page.MustEval(`()=>{game.G.st='PLAYING';game.G.p.inv=1e8;game.G.kb.p=false;game.renderFrame()}`)
	if err := page.Keyboard.Press(input.Escape); err != nil {
		t.Fatal(err)
	}
	if err := page.Keyboard.Release(input.Escape); err != nil {
		t.Fatal(err)
	}
	page.MustWait(`()=>game.G.st==='PAUSED'&&!!document.querySelector('[data-pause-action="quit"]')`)
	page.MustEval(`()=>{window.quitClickCount=0;document.querySelector('[data-pause-action="quit"]').addEventListener('click',()=>window.quitClickCount++)}`)
	page.MustEval(`()=>{window.pauseCanvasPointerUps=0;document.querySelector('.galaxa-canvas').addEventListener('pointerup',()=>window.pauseCanvasPointerUps++)}`)
	point := page.MustEval(`()=>{const r=document.querySelector('[data-pause-action="quit"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}}`)
	if err := page.Mouse.MoveTo(proto.Point{X: point.Get("x").Num(), Y: point.Get("y").Num()}); err != nil {
		t.Fatal(err)
	}
	if !page.MustEval(`()=>document.querySelector('[data-pause-action="quit"]:hover')!==null`).Bool() {
		t.Fatal("pause action did not receive pointer hover")
	}
	if err := page.Mouse.Click(proto.InputMouseButtonLeft, 1); err != nil {
		t.Fatal(err)
	}
	page.MustWait(`()=>game.G.st==='TITLE'&&document.activeElement?.dataset.titleAction==='start'&&window.quitClickCount===1`)
	if !page.MustEval(`()=>window.pauseCanvasPointerUps===0&&window.pauseActionCount===2`).Bool() {
		t.Fatal("pointer action reached the canvas or activated more than once")
	}
	page.MustElement(`[data-title-action="start"]`).MustClick()
	page.MustWait(`()=>['STAGE_INTRO','PLAYING'].includes(game.G.st)`)
	page.MustEval(`()=>{game.G.st='PLAYING';game.G.p.inv=1e8;game.renderFrame()}`)
	if err := page.Keyboard.Press(input.Escape); err != nil {
		t.Fatal(err)
	}
	if err := page.Keyboard.Release(input.Escape); err != nil {
		t.Fatal(err)
	}
	page.MustWait(`()=>game.G.st==='PAUSED'&&!!document.querySelector('[data-pause-action="quit"]')`)
	page.MustEval(`()=>document.querySelector('[data-pause-action="quit"]').addEventListener('click',()=>window.quitClickCount++)`)
	points := 1
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true, MaxTouchPoints: &points}).Call(page); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = (proto.EmulationSetTouchEmulationEnabled{Enabled: false}).Call(page) }()
	point = page.MustEval(`()=>{const r=document.querySelector('[data-pause-action="quit"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}}`)
	if err := (proto.InputDispatchTouchEvent{Type: proto.InputDispatchTouchEventTypeTouchStart, TouchPoints: []*proto.InputTouchPoint{{X: point.Get("x").Num(), Y: point.Get("y").Num()}}}).Call(page); err != nil {
		t.Fatal(err)
	}
	time.Sleep(50 * time.Millisecond)
	if err := (proto.InputDispatchTouchEvent{Type: proto.InputDispatchTouchEventTypeTouchEnd, TouchPoints: []*proto.InputTouchPoint{}}).Call(page); err != nil {
		t.Fatal(err)
	}
	page.MustWait(`()=>game.G.st==='TITLE'&&document.activeElement?.dataset.titleAction==='start'&&window.quitClickCount===2`)
	if !page.MustEval(`()=>window.pauseCanvasPointerUps===0&&window.pauseActionCount===3`).Bool() {
		t.Fatal("touch action reached the canvas or activated more than once")
	}
	if !page.MustEval(`()=>errors.length===0`).Bool() {
		t.Fatal("pause controls raised a browser error")
	}
}
