package ui

import (
	"math"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// The surface of Code Studio in a real browser: docks as isles, resizing by mouse, touch and keyboard, what a reload
// remembers, the two narrow widths, zen mode, two windows, and views that are built once and never move.

// codeStudioSurfaceFixture adds what these tests measure with.
const codeStudioSurfaceFixture = `()=>{
	const part=(selector,scope)=>(scope||csRoot()).querySelector(selector);
	const box=(element)=>{const r=element.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
	const surface=window.csSurface={
		frame:()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))),
		// The window at an exact size, whatever the desktop chose for it.
		async size(width,height,root){
			const win=(root||csRoot()).closest('.vd-window'),app=root||csRoot();
			Object.assign(win.style,{left:'0px',top:'0px',width:width+'px',height:(height||840)+'px',minWidth:'0',maxWidth:'none'});
			await surface.frame();
			win.style.width=width+(width-app.clientWidth)+'px';
			await surface.frame();await surface.frame();
			return app.clientWidth;
		},
		dock:(name,root)=>part('.cs-dock[data-dock="'+name+'"]',root),
		handle:(name,root)=>part('[data-dock-resize="'+name+'"]',root),
		point:name=>{const r=surface.handle(name).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];},
		sizes:root=>({left:surface.dock('left',root).offsetWidth,right:surface.dock('right',root).offsetWidth,bottom:surface.dock('bottom',root).offsetHeight}),
		geometry:()=>JSON.stringify(['.cs-rail','.cs-dock[data-dock="left"]','.cs-dock[data-dock="right"]','.cs-dock[data-dock="bottom"]','.cs-editor-isle','.cs-status'].map(selector=>[selector,box(part(selector))])),
		stored:()=>JSON.parse(localStorage.getItem('aurago.codeStudio.state.v2')||'{}'),
		box
	};
	return true;
}`

func newCodeStudioSurface(t *testing.T, width, height int) (*rod.Page, func(name, js string, args ...interface{}), func(), *codeStudioFixtureBackend) {
	t.Helper()
	page, backend := newCodeStudioBrowser(t)
	check := func(name, js string, args ...interface{}) {
		t.Helper()
		result, err := page.Eval(js, args...)
		if err != nil {
			t.Fatalf("%s: %v; browser errors: %s", name, err, page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
		}
		if result.Value.Str() != "" {
			t.Fatalf("%s: %s; browser errors: %s", name, result.Value.Str(), page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
		}
	}
	ready := func() {
		t.Helper()
		check("open", `async(width,height)=>{await csWait(()=>csState()?.phase==='ready'&&csState().terminalSessions[0]?.ws?.readyState===1,20000);return '';}`)
		page.MustEval(codeStudioSurfaceFixture)
		check("window size", `async(width,height)=>{const got=await csSurface.size(width,height);return got===width?'':'the app is '+got+' px wide, want '+width;}`, width, height)
	}
	page.MustSetViewport(1700, 1000, 1, false)
	ready()
	return page, check, ready, backend
}

// dragCodeStudioHandle moves a resizer with the real mouse, in steps like a hand.
func dragCodeStudioHandle(page *rod.Page, name string, dx, dy float64) {
	at := page.MustEval(`name=>csSurface.point(name)`, name).Arr()
	x, y := at[0].Num(), at[1].Num()
	page.Mouse.MustMoveTo(x, y)
	page.Mouse.MustDown(proto.InputMouseButtonLeft)
	for step := 1.0; step <= 6; step++ {
		page.Mouse.MustMoveTo(x+dx*step/6, y+dy*step/6)
	}
	page.Mouse.MustUp(proto.InputMouseButtonLeft)
	page.MustEval(`()=>csSurface.frame()`)
}

func touchCodeStudioHandle(page *rod.Page, name string, dx, dy float64) {
	at := page.MustEval(`name=>csSurface.point(name)`, name).Arr()
	x, y := at[0].Num(), at[1].Num()
	page.Touch.MustStart(&proto.InputTouchPoint{X: x, Y: y})
	for step := 1.0; step <= 6; step++ {
		page.Touch.MustMove(&proto.InputTouchPoint{X: x + dx*step/6, Y: y + dy*step/6})
		time.Sleep(15 * time.Millisecond)
	}
	page.Touch.MustEnd()
	page.MustEval(`()=>csSurface.frame()`)
}

func TestCodeStudioSurfaceDocksBrowser(t *testing.T) {
	page, check, ready, _ := newCodeStudioSurface(t, 1400, 840)
	sizes := func() (left, right, bottom float64) {
		value := page.MustEval(`()=>csSurface.sizes()`)
		return value.Get("left").Num(), value.Get("right").Num(), value.Get("bottom").Num()
	}
	expect := func(step string, left, right, bottom float64) {
		t.Helper()
		gotLeft, gotRight, gotBottom := sizes()
		if math.Abs(gotLeft-left) > 1 || math.Abs(gotRight-right) > 1 || math.Abs(gotBottom-bottom) > 1 {
			t.Fatalf("%s: docks are %v/%v/%v (left/right/bottom), want %v/%v/%v", step, gotLeft, gotRight, gotBottom, left, right, bottom)
		}
	}

	check("the right dock can be opened", `()=>{if(csRoot().dataset.right!=='open')csDeck().querySelector('[data-command="right-dock"]').click();return csRoot().dataset.right==='open'?'':'closed';}`)
	expect("standard sizes", 264, 348, 214)
	check("the isles lie beside each other with one gap", `()=>{
		const b=selector=>csSurface.box(csRoot().querySelector(selector)),problems=[];
		const rail=b('.cs-rail'),left=b('.cs-dock[data-dock="left"]'),right=b('.cs-dock[data-dock="right"]'),bottom=b('.cs-dock[data-dock="bottom"]'),editor=b('.cs-editor-isle'),body=b('.cs-body'),status=b('.cs-status');
		const near=(name,got,want)=>{if(Math.abs(got-want)>.6)problems.push(name+' '+got+' instead of '+want);};
		near('rail to left dock',left.left-rail.right,rail.right>rail.left?left.left-rail.right:0);
		near('left dock to editor',editor.left-left.right,6);
		near('editor to right dock',right.left-editor.right,6);
		near('editor to bottom dock',bottom.top-editor.bottom,6);
		near('bottom dock left',bottom.left,editor.left);near('bottom dock right',bottom.right,editor.right);
		near('left dock top',left.top,editor.top);near('right dock top',right.top,editor.top);
		near('left dock end',left.bottom,bottom.bottom);near('right dock end',right.bottom,bottom.bottom);
		if(status.top<body.bottom-.6)problems.push('the status bar covers the docks');
		if(right.right>csRoot().getBoundingClientRect().right+.6)problems.push('the right dock leaves the window');
		if(csRoot().scrollWidth>csRoot().clientWidth)problems.push('sideways scroll');
		return problems.join('; ');
	}`)

	// Mouse.
	dragCodeStudioHandle(page, "left", 60, 0)
	expect("left dock by mouse", 324, 348, 214)
	dragCodeStudioHandle(page, "right", -50, 0)
	expect("right dock by mouse", 324, 398, 214)
	dragCodeStudioHandle(page, "bottom", 0, -40)
	expect("bottom dock by mouse", 324, 398, 254)
	check("nothing stays behind from the drag", `()=>csRoot().dataset.resizing===undefined?'':'data-resizing is still there'`)

	// Touch.
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true}).Call(page); err != nil {
		t.Fatal(err)
	}
	touchCodeStudioHandle(page, "left", -30, 0)
	expect("left dock by touch", 294, 398, 254)
	touchCodeStudioHandle(page, "bottom", 0, 24)
	expect("bottom dock by touch", 294, 398, 230)
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: false}).Call(page); err != nil {
		t.Fatal(err)
	}

	// Keyboard: arrows, Shift for large steps, Home and End for the limits, Enter for the standard size.
	press := func(name string, keys ...input.Key) {
		t.Helper()
		page.MustEval(`name=>csSurface.handle(name).focus()`, name)
		for _, key := range keys {
			page.Keyboard.MustType(key)
		}
		page.MustEval(`()=>csSurface.frame()`)
	}
	press("left", input.ArrowRight)
	expect("left dock one step wider", 310, 398, 230)
	press("right", input.ArrowLeft)
	expect("right dock one step wider", 310, 414, 230)
	press("bottom", input.ArrowUp)
	expect("bottom dock one step higher", 310, 414, 246)
	press("left", input.Home)
	expect("left dock at its minimum", 200, 414, 246)
	check("the handle tells its value and limits", `()=>{
		const handle=csSurface.handle('left'),get=name=>handle.getAttribute(name);
		return get('role')==='separator'&&get('aria-orientation')==='vertical'&&get('aria-valuenow')==='200'&&get('aria-valuemin')==='200'&&Number(get('aria-valuemax'))>400&&get('aria-label')?'':handle.outerHTML;
	}`)
	press("left", input.End)
	check("the largest left dock leaves the editor its room", `()=>{
		const editor=csRoot().querySelector('.cs-editor-isle').offsetWidth;
		return editor>=320&&csSurface.dock('left').offsetWidth===Number(csSurface.handle('left').getAttribute('aria-valuemax'))?'':'editor '+editor+', dock '+csSurface.dock('left').offsetWidth;
	}`)
	press("left", input.Enter)
	expect("Enter gives the standard size", 264, 414, 246)
	at := page.MustEval(`()=>csSurface.point('right')`).Arr()
	page.Mouse.MustMoveTo(at[0].Num(), at[1].Num())
	if err := page.Mouse.Click(proto.InputMouseButtonLeft, 2); err != nil {
		t.Fatal(err)
	}
	expect("a double click gives the standard size", 264, 348, 246)

	// Each layout remembers its own arrangement.
	press("left", input.ArrowRight)
	check("the layout Review has its own docks", `async()=>{
		csDeck().querySelector('[data-deck-layout="review"]').click();await csSurface.frame();
		return csRoot().dataset.layout==='review'&&csShown(csView('git'))&&csRoot().dataset.right==='closed'&&csSurface.dock('left').offsetWidth===304?'':csRoot().outerHTML.slice(0,300);
	}`)
	press("left", input.ArrowRight)
	check("back in Code everything lies where it was", `async()=>{
		csDeck().querySelector('[data-deck-layout="code"]').click();await csSurface.frame();
		const s=csSurface.sizes();
		return csShown(csView('files'))&&csShown(csView('aura'))&&s.left===280&&s.right===348&&s.bottom===246?'':JSON.stringify(s);
	}`)

	// Zen mode takes the docks away and gives them back unchanged.
	check("zen mode and back", `async()=>{
		const before=csSurface.geometry();
		csKey(csRoot().querySelector('[data-editor]'),{key:'k',ctrlKey:true});await csSurface.frame();
		const zen=csRoot().dataset.zen==='true'&&['.cs-rail','.cs-dock[data-dock="left"]','.cs-dock[data-dock="right"]','.cs-dock[data-dock="bottom"]','.cs-status'].every(s=>!csShown(csRoot().querySelector(s)));
		if(!zen)return 'something stays on screen in zen mode';
		csRoot().querySelector('[data-zen-exit]').click();await csSurface.frame();
		return csSurface.geometry()===before?'':'the arrangement changed: '+before+' / '+csSurface.geometry();
	}`)

	// A reload brings sizes, closed docks and the active view back.
	check("change the arrangement", `()=>{csTab('problems').click();csDeck().querySelector('[data-command="right-dock"]').click();return csRoot().dataset.right==='closed'&&csShown(csView('problems'))?'':'not changed';}`)
	page.MustReload().MustWaitLoad()
	page.MustEval(`async()=>{await fixtureReady;}`)
	check("the bottom dock shows the view of before", `async()=>{await csWait(()=>csState()?.phase==='ready'&&csView('problems'),20000);csTab('terminal').click();return '';}`)
	ready()
	check("a reload keeps the arrangement", `()=>{
		const s=csSurface.sizes(),stored=csSurface.stored();
		if(csRoot().dataset.right!=='closed'||s.left!==280||s.bottom!==246)return JSON.stringify([csRoot().dataset.right,s]);
		if(stored.v!==2||stored.layouts.review.left.size!==320)return JSON.stringify(stored);
		return '';
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}

func TestCodeStudioSurfaceNarrowWindowsBrowser(t *testing.T) {
	page, check, _, _ := newCodeStudioSurface(t, 1400, 840)
	check("open a file", `async()=>{await CodeStudioApp.openFile('/workspace/main.go',true,csState().windowId);await csWait(()=>csRoot().querySelector('.cm-editor'),10000);return '';}`)

	for _, step := range []struct {
		width                       int
		mode                        string
		leftOverlay, rightOverlay   bool
		leftWithout, rightWithout   string
		editorKeepsWidthWhenOpening []string
	}{
		{900, "wide", false, false, "open", "open", nil},
		{899, "overlay-right", false, true, "open", "closed", []string{"right"}},
		{640, "overlay-right", false, true, "open", "closed", []string{"right"}},
		{639, "overlay-sides", true, true, "closed", "closed", []string{"left", "right"}},
		{390, "overlay-sides", true, true, "closed", "closed", []string{"left", "right"}},
	} {
		check("the window gets narrower", `async(width,mode,leftOverlay,rightOverlay,left,right)=>{
			const got=await csSurface.size(width),root=csRoot(),problems=[];
			if(got!==width)problems.push('width '+got);
			if(root.dataset.mode!==mode)problems.push('mode '+root.dataset.mode);
			for(const [dock,overlay,state] of [['left',leftOverlay,left],['right',rightOverlay,right]]){
				if(root.dataset[dock]!==state)problems.push(dock+' is '+root.dataset[dock]);
				if((getComputedStyle(csSurface.dock(dock)).position==='absolute')!==overlay)problems.push(dock+' overlay: the style and the model disagree');
			}
			const wide=[root,csDeck(),root.closest('.vd-window-content')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className);
			if(wide.length)problems.push('sideways scroll in '+wide.join(', '));
			// The controls of the deck lie in it completely and beside each other.
			const deck=csDeck().getBoundingClientRect(),shown=[...csDeck().querySelectorAll('button')].filter(b=>csShown(b)&&b.offsetWidth>2).map(b=>[b,b.getBoundingClientRect()]).sort((a,b)=>a[1].left-b[1].left);
			shown.forEach(([b,r],i)=>{
				const name=b.getAttribute('aria-label')||b.textContent.trim()||b.className;
				if(r.left<deck.left-.6||r.right>deck.right+.6)problems.push(name+' leaves the deck');
				if(i&&r.left<shown[i-1][1].right-.6)problems.push(name+' covers '+(shown[i-1][0].getAttribute('aria-label')||shown[i-1][0].textContent.trim()));
			});
			return problems.length?width+' px: '+problems.join('; '):'';
		}`, step.width, step.mode, step.leftOverlay, step.rightOverlay, step.leftWithout, step.rightWithout)
		for _, dock := range step.editorKeepsWidthWhenOpening {
			check("an overlay dock", `async(width,dock)=>{
				const root=csRoot(),editor=()=>JSON.stringify(csSurface.box(root.querySelector('.cs-editor-isle'))),before=editor();
				const toggle=()=>csState()&&CodeStudioApp.command('toggleDock',[dock]);
				const inside=()=>{const r=csSurface.dock(dock).getBoundingClientRect(),w=root.getBoundingClientRect();return r.left>=w.left-.6&&r.right<=w.right+.6&&r.width>150;};
				toggle();await csSurface.frame();
				if(root.dataset[dock]!=='open'||!csShown(csSurface.dock(dock))||!inside())return width+' px: the '+dock+' dock does not open inside the window';
				if(editor()!==before)return width+' px: the editor moved when the '+dock+' dock opened';
				csKey(csSurface.dock(dock).querySelector('button:not([hidden])'),{key:'Escape'});await csSurface.frame();
				if(root.dataset[dock]!=='closed')return width+' px: Escape does not close the '+dock+' dock';
				toggle();await csSurface.frame();
				csSurface.dock(dock).querySelector('[data-dock-close]').click();await csSurface.frame();
				return root.dataset[dock]==='closed'?'':width+' px: the '+dock+' dock has no working close button';
			}`, step.width, dock)
		}
	}

	// A real press beside the dock closes it, and opening a file is the end of what the dock was opened for.
	check("open the files over the editor", `async()=>{await csSurface.size(600);csRoot().querySelector('[data-activity="files"]').click();await csSurface.frame();return csRoot().dataset.left==='open'?'':'closed';}`)
	beside := page.MustEval(`()=>{const r=csRoot().querySelector('.cs-editor-isle').getBoundingClientRect();return [r.right-12,r.top+r.height/2];}`).Arr()
	page.Mouse.MustMoveTo(beside[0].Num(), beside[1].Num())
	page.Mouse.MustClick(proto.InputMouseButtonLeft)
	check("a press beside the dock closes it", `async()=>{await csSurface.frame();return csRoot().dataset.left==='closed'?'':'still open';}`)
	check("a file opened from the overlay closes it", `async()=>{
		csRoot().querySelector('[data-activity="files"]').click();await csSurface.frame();
		csRoot().querySelector('.cs-tree-item[data-file-path="/workspace/README.md"]').click();
		await csWait(()=>csState().openTabs.length===2&&csRoot().dataset.left==='closed',5000);return '';
	}`)
	check("the wide window has its docks back", `async()=>{await csSurface.size(1400);const s=csSurface.sizes();return csRoot().dataset.mode==='wide'&&csRoot().dataset.left==='open'&&csRoot().dataset.right==='open'&&s.left===264&&s.right===348?'':JSON.stringify(s);}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}

// The docks work while the container still starts. Moving one then must not store the half-read list of tabs.
func TestCodeStudioSurfaceKeepsTheSessionWhileOpeningBrowser(t *testing.T) {
	_, check, _, _ := newCodeStudioSurface(t, 1400, 840)
	check("open three files, one of them pinned", `async()=>{
		const id=csState().windowId;
		for(const path of ['/workspace/main.go','/workspace/README.md','/workspace/styles.css'])await CodeStudioApp.openFile(path,true,id);
		csRoot().querySelector('.cs-tab[data-tab="1"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:400,clientY:120}));
		await csWait(()=>csEntry(i18n.t('codeStudio.pinTab')),5000);csEntry(i18n.t('codeStudio.pinTab')).click();
		await csWait(()=>csState().openTabs.some(tab=>tab.pinned),5000);
		window.csSession=()=>{
			const session=JSON.parse(localStorage.getItem('aurago.codeStudio.workspaceSessions.v1')||'{}').local||{};
			return JSON.stringify([session.openTabs,session.activeTabIndex,session.pinnedTabs]);
		};
		window.csBefore=csSession();
		return csBefore.split('README.md').length===3&&csBefore.includes('styles.css')?'':'not stored: '+csBefore;
	}`)
	check("move the docks at every step of the start", `async()=>{
		const target=csState(),id=target.windowId,problems=[],original=window.fetch;
		let hold=true,waiting=[];const seen=[];
		window.fetch=async(url,options)=>{
			if(hold&&String(url).startsWith('/api/code-studio/')){seen.push(String(url));await new Promise(resolve=>waiting.push(resolve));}
			return original(url,options);
		};
		try {
			const done=CodeStudioApp.render(target.root,id,target.context);
			let steps=0;const started=Date.now();
			while(!csState().booted){
				if(Date.now()-started>20000)return 'the start does not end after '+seen.join(' ');
				await csSurface.frame();
				if(!waiting.length)continue;
				CodeStudioApp.command('toggleDock',['bottom'],id);steps++;
				if(csSession()!==csBefore)problems.push('step '+steps+' stored '+csSession());
				waiting.splice(0).forEach(resolve=>resolve());
			}
			hold=false;waiting.splice(0).forEach(resolve=>resolve());await done;
			if(steps<4)problems.push('only '+steps+' steps were seen: '+seen.join(' '));
			await csSurface.frame();
			if(csSession()!==csBefore)problems.push('after the start: '+csSession()+' instead of '+csBefore);
			const tabs=csState().openTabs.map(tab=>tab.path+(tab.pinned?' pinned':''));
			if(tabs.length!==3||!tabs.some(tab=>tab.endsWith('README.md pinned')))problems.push('restored '+tabs.join(', '));
			if((csSurface.stored().layouts.code.bottom.open===false)!==(csRoot().dataset.bottom==='closed'))problems.push('the last change of the dock is not stored');
			return problems.join('; ');
		} finally {hold=false;waiting.splice(0).forEach(resolve=>resolve());window.fetch=original;}
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}

// Only render() writes the frame. What arrives late, or is called while there is no frame, must not write one of its own:
// nobody would have wired it.
func TestCodeStudioSurfaceWritesNoFrameByItselfBrowser(t *testing.T) {
	_, check, _, _ := newCodeStudioSurface(t, 1400, 840)
	check("a live window without its frame", `async()=>{
		const app=CodeStudioApp,target=csState(),id=target.windowId,frame=[...target.root.childNodes],problems=[];
		await app.openFile('/workspace/main.go',true,id);
		target.root.replaceChildren();
		for(const [name,call] of [
			['refresh',()=>app.refreshFiles('/workspace',id)],['open',()=>app.openFile('/workspace/README.md',true,id)],['save',()=>app.saveCurrentFile(id)],
			['split',()=>app.command('splitEditor',['right'],id)],['dock',()=>app.command('toggleDock',['left'],id)],['view',()=>app.command('showView',['git'],id)],
			['run',()=>app.command('runCurrentFile',[],id)],['zen',()=>app.command('toggleZenMode',[],id)],['close',()=>app.command('closeAllTabs',[],id)],
			['policy',()=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}))]
		]){
			try{await call();}catch(error){problems.push(name+' fails: '+(error.stack||error));}
			await csSurface.frame();
			if(target.root.childNodes.length){problems.push(name+' wrote a frame');target.root.replaceChildren();}
		}
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:false}}));
		target.root.append(...frame);
		await app.render(target.root,id,target.context);await csWait(()=>csState().phase==='ready'&&csState().booted,10000);
		return problems.join('; ');
	}`)
	check("answers that arrive after the window is closed", `async()=>{
		const app=CodeStudioApp,target=csState(),id=target.windowId,root=target.root,original=window.fetch,waiting=[];
		window.fetch=async(...args)=>{await new Promise(resolve=>waiting.push(resolve));return original(...args);};
		try {
			const late=[app.openFile('/workspace/styles.css',true,id),app.refreshFiles('/workspace/src',id),app.command('showView',['git'],id)];
			await csWait(()=>waiting.length>=2,5000);
			app.dispose(id);root.replaceChildren();
			waiting.forEach(resolve=>resolve());window.fetch=original;
			await Promise.allSettled(late);await new Promise(resolve=>setTimeout(resolve,400));
			return root.childNodes.length?'a closed window got a frame: '+root.innerHTML.slice(0,120):'';
		} finally {window.fetch=original;waiting.forEach(resolve=>resolve());}
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}

// Shortcuts are written where a keyboard is at hand. On a touch device they would only take the room of the names; the
// overview that lists all of them is asked for by name and keeps them.
func TestCodeStudioSurfaceTouchShowsNoShortcutsBrowser(t *testing.T) {
	for _, touch := range []bool{false, true} {
		t.Run(map[bool]string{false: "mouse", true: "touch"}[touch], func(t *testing.T) {
			page, check, _, _ := newCodeStudioSurface(t, 1000, 800)
			if touch {
				points := 5
				if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true, MaxTouchPoints: &points}).Call(page); err != nil {
					t.Fatal(err)
				}
			}
			check("the kind of device", `touch=>{
				window.csKeysShown=(selector,scope)=>{
					const all=[...(scope||document).querySelectorAll(selector)];
					if(!all.length)return 'no shortcut is there at all';
					const shown=all.filter(csShown).map(el=>el.textContent);
					return touch&&shown.length?'writes '+shown.join(', '):!touch&&!shown.length?'hides its shortcuts':'';
				};
				return matchMedia('(hover: none) and (pointer: coarse)').matches===touch?'':'the browser does not behave like '+(touch?'a touch device':'a desktop computer');
			}`, touch)
			check("the command center", `()=>csKeysShown('.cs-kbd',csDeck())`)
			check("the start page", `async()=>{await csWait(()=>csRoot().querySelector('.cs-start .cs-kbd'),5000);return csKeysShown('.cs-start .cs-kbd');}`)
			check("the commit", `async touch=>{
				CodeStudioApp.command('showView',['git'],csState().windowId);
				const box=await csWait(()=>csRoot().querySelector('[data-git-commit-msg][placeholder]'),5000),keys=box.placeholder.includes('↵');
				return keys===!touch?'':'the field says "'+box.placeholder+'"';
			}`, touch)
			check("a menu", `async()=>{
				const file=csDeck().querySelector('[data-deck-menu-id="file"]');
				if(csShown(file))file.click();
				else{csDeck().querySelector('[data-deck-menu]').click();await csWait(()=>csEntry(file.textContent),5000);csEntry(file.textContent).click();}
				await csWait(()=>document.querySelector('.cs-menu-keys'),5000);return csKeysShown('.cs-menu-keys');
			}`)
			check("the menu closes", `async()=>{document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));await csWait(()=>!document.querySelector('.cs-menu-item'),5000);return '';}`)
			check("the palette", `async()=>{
				CodeStudioApp.command('go-to-file',[],csState().windowId);
				await csWait(()=>document.querySelector('.cs-cp-item > .cs-kbd'),5000);
				return csKeysShown('.cs-cp-item > .cs-kbd')||csKeysShown('.cs-command-palette-foot > .cs-palette-side');
			}`)
			check("the overview keeps them", `async()=>{
				csKey(document.querySelector('.cs-command-palette input'),{key:'Escape'});await csWait(()=>!document.querySelector('.cs-command-palette'),5000);
				CodeStudioApp.command('shortcuts',[],csState().windowId);
				await csWait(()=>document.querySelector('.cs-shortcut-modal .cs-kbd'),5000);return csShown(document.querySelector('.cs-shortcut-modal .cs-kbd'))?'':'the overview is empty';
			}`)
			check("no browser errors", `()=>fixtureErrors.join('\n')`)
		})
	}
}

// A press shows on the control itself, never on a row or tab around the button that is pressed.
func TestCodeStudioSurfacePressedLookBrowser(t *testing.T) {
	page, check, _, _ := newCodeStudioSurface(t, 1500, 900)
	check("ready", `async()=>{
		const id=csState().windowId;
		await CodeStudioApp.openFile('/workspace/main.go');CodeStudioApp.command('showView',['git'],id);
		await csWait(()=>csShown(csRoot().querySelector('[data-git-file]')),5000);
		// Nothing is run by the presses of this test.
		addEventListener('click',event=>{if(event.isTrusted){event.preventDefault();event.stopImmediatePropagation();}},true);
		window.csLit=()=>[...document.querySelectorAll('.code-studio *, .cs-deck *')].filter(el=>el.matches(':active')&&getComputedStyle(el).backgroundImage!=='none').map(el=>el.classList[0]||el.tagName).join(' ');
		return '';
	}`)
	for _, step := range []struct{ view, control, lit string }{
		{"git", ".cs-rail-btn[data-activity=files]", "cs-rail-btn"},
		{"git", ".cs-git .cs-btn", "cs-btn"},
		{"git", "[data-git-file]", "cs-row"},
		{"git", "[data-git-file] [data-git-stage]", "cs-iconbtn"},
		{"files", ".cs-tree-item", "cs-tree-item"},
		{"files", ".cs-tree-item .cs-file-actions .cs-iconbtn", "cs-file-action"},
		{"files", ".cs-dock-tab[data-dock-tab=problems]", "cs-dock-tab"},
		{"files", ".cs-tab .cs-tab-name", "cs-tab"},
		{"files", ".cs-deck [data-command=sidebar]", "cs-iconbtn"},
		{"files", ".cs-deck-palette", "cs-deck-center"},
		{"files", ".cs-deck-project", "cs-deck-project"},
	} {
		place := page.MustEval(`async(view,selector)=>{
			CodeStudioApp.command('showView',[view],csState().windowId);await csFrame();
			const el=[...document.querySelectorAll(selector)].find(el=>csShown(el)&&!el.disabled);if(!el)return null;
			const r=el.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];
		}`, step.view, step.control)
		if place.Nil() {
			t.Errorf("%s is not there", step.control)
			continue
		}
		at := place.Arr()
		page.Mouse.MustMoveTo(at[0].Num(), at[1].Num())
		check("rest of "+step.control, `()=>csLit()`)
		page.Mouse.MustDown(proto.InputMouseButtonLeft)
		check("press on "+step.control, `want=>{const lit=csLit();return lit===want?'':'shows on "'+lit+'" instead of "'+want+'"';}`, step.lit)
		page.Mouse.MustUp(proto.InputMouseButtonLeft)
	}
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}

func TestCodeStudioSurfaceKeepsViewsBrowser(t *testing.T) {
	_, check, _, backend := newCodeStudioSurface(t, 1400, 840)
	backend.mu.Lock()
	backend.files["/workspace/index.html"] = "<!doctype html><html><head><title>Fixture</title></head><body><h1>Vorschau</h1></body></html>"
	backend.mu.Unlock()
	check("preview and terminal are there", `async()=>{
		await CodeStudioApp.openFile('/workspace/index.html',true,csState().windowId);
		csRoot().querySelector('[data-hp-eye]').click();
		const frame=csView('preview').querySelector('[data-hp-frame]');
		window.kept={frame,loads:0,xterm:csRoot().querySelector('.xterm'),socket:csState().ws,moves:[]};
		frame.addEventListener('load',()=>kept.loads++);
		// The preview is ready as soon as its page reports, which is before the frame has loaded.
		await csWait(()=>csState().htmlPreview?.status==='ready'&&kept.loads===1,15000);
		kept.loads=0;
		csState().terminalSessions[0].term.write('bleibt stehen');
		await csWait(()=>csState().terminalSessions[0].term.buffer.active.getLine(csState().terminalSessions[0].term.buffer.active.cursorY).translateToString().includes('bleibt stehen'),5000);
		// Every view that leaves its dock would be built again or would load its frame again.
		kept.observer=new MutationObserver(list=>list.forEach(record=>record.removedNodes.forEach(node=>{if(node.matches?.('.cs-view'))kept.moves.push(node.dataset.view);})));
		csRoot().querySelectorAll('.cs-dock-body').forEach(body=>kept.observer.observe(body,{childList:true}));
		return '';
	}`)
	check("views survive everything that changes the frame", `async()=>{
		const press=async selector=>{csDeck().querySelector(selector).click();await csSurface.frame();};
		csTab('aura').click();await csSurface.frame();
		csTab('preview').click();await csSurface.frame();
		await press('[data-command="right-dock"]');await press('[data-command="right-dock"]');
		await press('[data-command="bottom-dock"]');await press('[data-command="bottom-dock"]');
		csTab('problems').click();csTab('output').click();csTab('terminal').click();
		await press('[data-deck-layout="review"]');await press('[data-deck-layout="code"]');
		CodeStudioApp.command('toggleZenMode');await csSurface.frame();CodeStudioApp.command('toggleZenMode');await csSurface.frame();
		await csSurface.size(620);await csSurface.size(850);await csSurface.size(1400);
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:false}}));
		const settings=codeStudioTest.state.bootstrap.settings;settings['appearance.theme']='fruity';settings['appearance.fruity_mode']='light';codeStudioTest.applyDesktopSettings();
		await csSurface.frame();
		await new Promise(resolve=>setTimeout(resolve,400));
		const problems=[],term=csState().terminalSessions[0].term;
		if(kept.moves.length)problems.push('views left their dock: '+kept.moves.join(', '));
		if(csView('preview').querySelector('[data-hp-frame]')!==kept.frame||!kept.frame.isConnected)problems.push('the preview has another frame');
		if(kept.loads)problems.push('the preview loaded '+kept.loads+' times again');
		if(csRoot().querySelector('.xterm')!==kept.xterm||csState().ws!==kept.socket||kept.socket.readyState!==1)problems.push('the terminal was built or connected again');
		if(!Array.from({length:term.buffer.active.length},(_,i)=>term.buffer.active.getLine(i).translateToString()).some(line=>line.includes('bleibt stehen')))problems.push('the terminal lost its screen');
		if(document.querySelectorAll('.cs-view[data-view="terminal"]').length!==1)problems.push('two terminals');
		return problems.join('; ');
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}

// Where the shell offers no title bar slot, or refuses it, the deck lies in the app itself with everything it has.
func TestCodeStudioSurfaceOwnBarBrowser(t *testing.T) {
	_, check, _, _ := newCodeStudioSurface(t, 1400, 840)
	check("a refused slot gives an own bar", `async()=>{
		const host=document.createElement('div');host.style.cssText='position:fixed;inset:0 auto auto 0;width:1100px;height:700px;z-index:99999';document.body.append(host);
		let asked=0;
		await CodeStudioApp.render(host,'own-bar',{setWindowTitlebarSlot:()=>{asked++;return false;}});
		const target=CodeStudioApp.instances.get('own-bar');
		await csWait(()=>target.phase==='ready',15000);
		const deck=csDeck(target),root=host.querySelector('[data-code-studio]'),problems=[];
		if(asked!==1)problems.push('the slot was asked for '+asked+' times');
		if(deck.dataset.place!=='app'||root.firstElementChild!==deck)problems.push('the deck is not the first row of the app');
		if(deck.getBoundingClientRect().bottom>host.querySelector('.cs-body').getBoundingClientRect().top+.6)problems.push('the deck covers the docks');
		for(const selector of ['[data-deck-menu-id="file"]','[data-ws-switcher]','[data-action="command-palette"]','[data-action="run"]','[data-command="right-dock"]'])if(!csShown(deck.querySelector(selector)))problems.push(selector+' is missing');
		// The second window starts with the start page, which has the window for itself.
		if(root.dataset.left!=='closed')problems.push('the start page does not have the window for itself');
		deck.querySelector('[data-command="sidebar"]').click();
		if(root.dataset.left!=='open'||csRoot().dataset.left!=='open')problems.push('the button of the own bar works on the wrong window');
		deck.querySelector('[data-command="sidebar"]').click();
		if(root.dataset.left!=='closed'||csRoot().dataset.left!=='open')problems.push('the button of the own bar works on the wrong window');
		CodeStudioApp.dispose('own-bar');
		if(CodeStudioApp.instances.has('own-bar')||document.contains(deck))problems.push('the bar outlives its window');
		host.remove();
		return problems.join('; ');
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}

func TestCodeStudioSurfaceTwoWindowsBrowser(t *testing.T) {
	_, check, _, _ := newCodeStudioSurface(t, 1400, 840)
	check("count what a window holds on to", `()=>{
		// Listeners on the document and the window, observers and intervals that are still there.
		const open=window.csOpen={listeners:new Map(),observers:new Set(),intervals:new Set()};
		const add=EventTarget.prototype.addEventListener,remove=EventTarget.prototype.removeEventListener,key=(target,type,options)=>(target===window?'window':target===document?'document':'body')+' '+type+(options===true||options?.capture?' capture':'');
		const shared=target=>target===window||target===document||target===document.body||target===document.documentElement;
		EventTarget.prototype.addEventListener=function(type,fn,options){
			if(shared(this)&&fn&&!options?.once){const id=key(this,type,options);if(!open.listeners.has(id))open.listeners.set(id,new Set());open.listeners.get(id).add(fn);options?.signal?.addEventListener('abort',()=>open.listeners.get(id).delete(fn));}
			return add.call(this,type,fn,options);
		};
		EventTarget.prototype.removeEventListener=function(type,fn,options){if(shared(this))open.listeners.get(key(this,type,options))?.delete(fn);return remove.call(this,type,fn,options);};
		for(const name of ['ResizeObserver','MutationObserver','IntersectionObserver']){
			const observe=window[name].prototype.observe,disconnect=window[name].prototype.disconnect;
			window[name].prototype.observe=function(...args){open.observers.add(this);return observe.apply(this,args);};
			window[name].prototype.disconnect=function(){open.observers.delete(this);return disconnect.call(this);};
		}
		const start=window.setInterval,stop=window.clearInterval;
		window.setInterval=(...args)=>{const id=start(...args);open.intervals.add(id);return id;};
		window.clearInterval=id=>{open.intervals.delete(id);stop(id);};
		window.csOpenCount=()=>JSON.stringify({listeners:[...open.listeners].filter(([,set])=>set.size).map(([id,set])=>id+' x'+set.size).sort(),observers:open.observers.size,intervals:open.intervals.size});
		return '';
	}`)
	openSecond := `async()=>{
		const first=[...CodeStudioApp.instances.values()][0];
		codeStudioTest.openApp('code-studio',{path:'/workspace/src',forceNew:true});
		await csWait(()=>CodeStudioApp.instances.size===2&&[...CodeStudioApp.instances.values()].every(s=>s.phase==='ready'),20000);
		window.windowA=first;window.windowB=[...CodeStudioApp.instances.values()].find(s=>s!==first);
		// A second window comes back with the docks it had. The terminal of a closed one starts when it is shown.
		CodeStudioApp.command('showView',['terminal'],windowB.windowId);
		await csWait(()=>[windowA,windowB].every(s=>s.terminalSessions[0]?.ws?.readyState===1),20000);
		return '';
	}`
	closeSecond := `async()=>{
		const socket=windowB.terminalSessions[0].ws,deck=csDeck(windowB),root=windowB.root;
		codeStudioTest.closeWindow(windowB.windowId);
		await csWait(()=>CodeStudioApp.instances.size===1&&socket.readyState===3,5000);
		await csSurface.frame();
		return document.contains(deck)||document.contains(root)?'parts of the closed window are still in the page':'';
	}`
	// The first round also sets up what the desktop itself keeps for good.
	check("open a second window", openSecond)
	check("two windows are independent", `async()=>{
		const rootOf=target=>target.root.querySelector('[data-code-studio]'),problems=[],a=rootOf(windowA),b=rootOf(windowB);
		await csSurface.size(1300,800,a);await csSurface.size(1000,700,b);
		const state=root=>JSON.stringify([root.dataset.left,root.dataset.right,root.dataset.bottom,root.dataset.layout,root.dataset.zen]);
		const before=state(a);
		csDeck(windowB).querySelector('[data-command="bottom-dock"]').click();
		csDeck(windowB).querySelector('[data-deck-layout="review"]').click();
		b.querySelector('[data-activity="search"]').click();
		if(b.dataset.layout!=='review'||!csShown(b.querySelector('.cs-view[data-view="search"]')))problems.push('the second window did not follow its own buttons');
		if(state(a)!==before)problems.push('the first window changed with the second one');
		if(a.querySelector('.cs-view[data-view="search"]'))problems.push('the first window built the view of the second one');
		await CodeStudioApp.openFile('/workspace/main.go',true,windowA.windowId);
		await CodeStudioApp.openFile('/workspace/README.md',true,windowB.windowId);
		if(windowA.openTabs.length!==1||windowB.openTabs.length!==1)problems.push('tabs went to the other window');
		// The keyboard belongs to the window it is in.
		const shown=b.dataset.left;
		a.querySelector('.cm-content').focus();
		csKey(a.querySelector('.cm-content'),{key:'b',ctrlKey:true});
		if(a.dataset.left!=='closed'||b.dataset.left!==shown)problems.push('Ctrl+B reached the wrong window');
		csKey(a.querySelector('.cm-content'),{key:'b',ctrlKey:true});
		const ids=[...document.querySelectorAll('[id^="cs-"]')].map(el=>el.id),twice=ids.filter((id,i)=>ids.indexOf(id)!==i);
		if(twice.length)problems.push('ids used twice: '+twice.join(', '));
		return problems.join('; ');
	}`)
	check("while nothing has the focus, the keys go to the active window", `async()=>{
		const rootOf=target=>target.root.querySelector('[data-code-studio]'),a=rootOf(windowA),b=rootOf(windowB),problems=[];
		const press=()=>{document.activeElement.blur();const was=[a.dataset.left,b.dataset.left];csKey(document.body,{key:'b',ctrlKey:true});return [a.dataset.left!==was[0],b.dataset.left!==was[1]].join();};
		const activate=target=>target.root.closest('.vd-window').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
		activate(windowB);
		if(press()!=='false,true'||press()!=='false,true')problems.push('the second window is active and did not get Ctrl+B alone');
		activate(windowA);
		if(press()!=='true,false'||press()!=='true,false')problems.push('the first window is active and did not get Ctrl+B alone');
		CodeStudioApp.command('shortcuts',[],windowA.windowId);
		const dialog=await csWait(()=>document.querySelector('.cs-shortcut-modal'),3000);
		if(press()!=='false,false')problems.push('a key went past an open dialog');
		csKey(dialog.querySelector('button, input'),{key:'Escape'});await csWait(()=>!document.querySelector('.cs-shortcut-modal'),3000);
		windowA.root.closest('.vd-window').querySelector('[data-action="minimize"]').click();
		await csWait(()=>!csShown(windowA.root),5000);
		if(press()!=='false,false')problems.push('a minimised window took the key');
		activate(windowA);await csWait(()=>csShown(windowA.root),5000);
		return problems.join('; ');
	}`)
	check("close the second window", closeSecond)
	check("remember what is open now", `()=>{window.csBefore=csOpenCount();return '';}`)
	check("open it again", openSecond)
	check("use it", `async()=>{
		const b=windowB.root.querySelector('[data-code-studio]'),run=(name,...args)=>CodeStudioApp.command(name,args,windowB.windowId);
		await CodeStudioApp.openFile('/workspace/main.go',true,windowB.windowId);
		run('showView','git');run('showView','search');run('showView','aura');run('showView','problems');run('splitEditor','right');
		csDeck(windowB).querySelector('[data-ws-switcher]').click();await csWait(()=>document.querySelector('.cs-menu'),3000);
		return b.isConnected?'':'gone';
	}`)
	check("close it with a menu open", closeSecond)
	check("a closed window leaves nothing behind", `()=>{
		const problems=[],after=csOpenCount();
		if(after!==csBefore)problems.push('before '+csBefore+', after '+after);
		if(document.querySelector('.cs-menu, .cs-popover, .cs-modal-backdrop'))problems.push('a menu or dialog of the closed window is still there');
		if(windowB.terminalSessions.some(s=>s.ws&&s.ws.readyState<2))problems.push('a terminal is still connected');
		return problems.join('; ');
	}`)
	check("the first window still works", `()=>{const a=windowA.root.querySelector('[data-code-studio]'),was=a.dataset.bottom;csDeck(windowA).querySelector('[data-command="bottom-dock"]').click();return a.dataset.bottom!==was?'':'its buttons are dead';}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}

// While the app starts, and while the first data comes in, the parts of the frame keep their places.
func TestCodeStudioSurfaceOpensWithoutJumpsBrowser(t *testing.T) {
	_, check, _, _ := newCodeStudioSurface(t, 1400, 840)
	check("open a window and watch the frame", `async()=>{
		await CodeStudioApp.openFile('/workspace/main.go',true,csState().windowId);
		await csWait(()=>csRoot().querySelector('.cm-editor'),10000);
		const first=[...CodeStudioApp.instances.values()][0],seen=new Map(),order=['.cs-rail','.cs-dock[data-dock="left"]','.cs-dock[data-dock="right"]','.cs-dock[data-dock="bottom"]','.cs-editor-isle','.cs-tab-bar','.cs-crumbs','.cs-status'];
		let running=true,frames=0;
		codeStudioTest.openApp('code-studio',{path:'/workspace/src',forceNew:true});
		const second=()=>[...CodeStudioApp.instances.values()].find(s=>s!==first);
		const watch=()=>{
			const root=second()?.root?.querySelector('[data-code-studio]');
			if(root&&root.clientWidth){
				frames++;
				const origin=root.getBoundingClientRect();
				order.forEach(selector=>{
					const el=root.querySelector(selector);if(!csShown(el))return;
					const r=el.getBoundingClientRect(),at=[r.left-origin.left,r.top-origin.top,r.width,r.height].map(v=>Math.round(v)).join(' ');
					if(!seen.has(selector))seen.set(selector,[]);
					if(seen.get(selector).at(-1)!==at)seen.get(selector).push(at);
				});
			}
			if(running)requestAnimationFrame(watch);
		};
		watch();
		await csWait(()=>second()?.phase==='ready'&&second().terminalSessions[0]?.ws?.readyState===1&&second().gitIsRepo===true,20000);
		await new Promise(resolve=>setTimeout(resolve,500));running=false;
		const moved=[...seen].filter(([,places])=>places.length>1).map(([selector,places])=>selector+': '+places.join(' -> '));
		if(frames<5||seen.size<6)return 'only '+frames+' frames and '+seen.size+' parts were seen';
		return moved.join('; ');
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}
