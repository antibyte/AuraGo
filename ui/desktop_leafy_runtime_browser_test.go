package ui

import (
	"aurago/internal/desktop"
	"context"
	"encoding/json"
	"fmt"
	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"
)

// Exercise the real shell and lazy app modules against local, non-mutating fixtures.
func TestDesktopLeafyRuntimeBrowser(t *testing.T) {
	// Software GPU rebuilds can outlast ten seconds before CDP returns.
	const renderTimeout = 30 * time.Second
	requirePrecisionBrowserSmoke(t)
	bin, ok := browserExecutable()
	if !ok {
		t.Fatal("Chrome or Edge required")
	}
	html := readDesktopAssetText(t, "desktop.html")
	html = regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(html, "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	html = strings.Replace(html, "</head>", `<script>window.bootErrors=[];addEventListener('error',e=>bootErrors.push(e.message));</script></head>`, 1)
	html = strings.Replace(html, "</body>", `<script src="/js/shared/lazy-assets.js"></script><script src="/js/desktop/core/module-loader.js"></script><script src="/aurora-shell.js"></script><script src="/testdata/aurora-fixture.js"></script></body>`, 1)
	shell := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	cut := strings.LastIndex(shell, "    ensureDesktopRadialMenuAnchor();")
	if cut < 0 {
		t.Fatal("shell startup seam missing")
	}
	shell = shell[:cut] + `window.aurora={startDesktopSelectionDrag,updateDesktopSelectionDrag,finishDesktopSelectionDrag,renderWidgets,handleDesktopEvent,state,openApp,loadIconManifest,applyDesktopSettings,renderIcons,renderStartApps,renderStartButtonIcon,renderTaskbar,closeWindow,focusWindow,minimizeWindow,toggleMaximizeWindow,switchSpace,setWindowMenus,clearWindowMenus,showContextMenu,showDesktopContextMenu,closeContextMenu,iconMarkup,wireShellChromeControls,bindViewportMetrics,applyWindowSnap,disposeWebampMusic,handleDesktopKeydown,showWidgetManager,showAppManager,openDesktopFileDialog,openStartMenu,closeStartMenu,launchStandaloneWebamp};})();`
	apps, _ := json.Marshal(desktop.BuiltinApps())
	words := map[string]string{}
	fs.WalkDir(Content, "lang", func(path string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() && strings.HasSuffix(path, "/de.json") {
			data, _ := fs.ReadFile(Content, path)
			part := map[string]string{}
			json.Unmarshal(data, &part)
			for key, value := range part {
				words[key] = value
			}
		}
		return nil
	})
	svc, err := desktop.NewService(desktop.Config{Enabled: true, WorkspaceDir: filepath.Join(t.TempDir(), "workspace"), DBPath: filepath.Join(t.TempDir(), "desktop.db")})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Close()
	var clockMu sync.Mutex
	now := time.Date(2026, 9, 9, 12, 0, 0, 0, time.UTC)
	var seq int
	mux := http.NewServeMux()
	mux.HandleFunc("/api/desktop/plant", func(w http.ResponseWriter, r *http.Request) {
		clockMu.Lock()
		defer clockMu.Unlock()
		out, err := svc.Plant(r.Context(), now)
		w.Header().Set("Content-Type", "application/json")
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		json.NewEncoder(w).Encode(out)
	})
	mux.HandleFunc("/api/desktop/plant/actions", func(w http.ResponseWriter, r *http.Request) {
		clockMu.Lock()
		defer clockMu.Unlock()
		var a desktop.PlantAction
		json.NewDecoder(r.Body).Decode(&a)
		out, err := svc.ApplyPlantAction(r.Context(), a, now)
		w.Header().Set("Content-Type", "application/json")
		if err != nil {
			w.WriteHeader(409)
			json.NewEncoder(w).Encode(map[string]interface{}{"error": err.Error(), "snapshot": out})
			return
		}
		json.NewEncoder(w).Encode(out)
	})
	mux.HandleFunc("/fixture-grow", func(w http.ResponseWriter, r *http.Request) {
		clockMu.Lock()
		defer clockMu.Unlock()
		for h := 0; h < 24*21; h++ {
			now = now.Add(time.Hour)
			if h%24 == 0 {
				out, err := svc.Plant(context.Background(), now)
				if err != nil || out.Plant == nil {
					http.Error(w, "missing plant", 500)
					return
				}
				seq++
				_, err = svc.ApplyPlantAction(context.Background(), desktop.PlantAction{Action: "water", ID: fmt.Sprintf("fixture_water_%d", seq), Revision: out.Plant.Revision}, now)
				if err != nil {
					http.Error(w, err.Error(), 500)
					return
				}
			}
			if h%144 == 0 {
				out, _ := svc.Plant(context.Background(), now)
				seq++
				svc.ApplyPlantAction(context.Background(), desktop.PlantAction{Action: "fertilize", ID: fmt.Sprintf("fixture_feed_%d", seq), Revision: out.Plant.Revision}, now)
			}
		}
		w.Write([]byte("ok"))
	})
	mux.Handle("/files/desktop/Apps/nasscad/", http.StripPrefix("/files/desktop/Apps/nasscad/", http.FileServer(http.Dir("../internal/desktop/bundled_apps/nasscad"))))
	mux.HandleFunc("/fixture-words", func(w http.ResponseWriter, r *http.Request) { json.NewEncoder(w).Encode(words) })
	mux.Handle("/", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, ".mjs") {
			w.Header().Set("Content-Type", "text/javascript")
		}
		http.FileServer(http.FS(Content)).ServeHTTP(w, r)
	}))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		fmt.Fprint(w, html)
	})
	mux.HandleFunc("/aurora-shell.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, shell)
	})
	mux.HandleFunc("/fixture-apps", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write(apps)
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	launch := launcher.New().Bin(bin).Headless(true).NoSandbox(true).Set("enable-unsafe-swiftshader")
	browser := rod.New().ControlURL(launch.MustLaunch()).MustConnect()
	defer launch.Cleanup()
	defer browser.Close()
	page := browser.MustPage(srv.URL + "/fixture")
	defer page.Close()
	page.MustSetViewport(1920, 1080, 1, false)
	page.MustWaitLoad()
	page.Timeout(30 * time.Second).MustWait(`()=>typeof fixtureReady !== "undefined"`)
	if errors := page.MustEval(`()=>JSON.stringify(bootErrors)`).Str(); errors != "[]" {
		t.Fatal(errors)
	}
	page.Timeout(30 * time.Second).MustEval(`async()=>{await fixtureReady;await document.fonts.ready}`)
	dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR")
	if dir == "" {
		dir = filepath.Join("..", "reports", "leafy")
	}
	os.MkdirAll(dir, 0755)
	page.MustEval(`async()=>{
  await fixtureReady;
  const fetchFixture=window.fetch;
  window.fetch=(url,options)=>String(url).startsWith('/api/desktop/plant')?nativeFetch(url,options):fetchFixture(url,options);
  aurora.state.bootstrap.settings['desktop.show_widgets']=true;
  aurora.state.bootstrap.settings['appearance.wallpaper']='paper_waves';
  aurora.applyDesktopSettings();
  const workspace=document.getElementById('vd-workspace');
  workspace.addEventListener('pointerdown',aurora.startDesktopSelectionDrag);
  workspace.addEventListener('pointermove',aurora.updateDesktopSelectionDrag);
  workspace.addEventListener('pointerup',aurora.finishDesktopSelectionDrag);
  workspace.addEventListener('pointercancel',aurora.finishDesktopSelectionDrag);
  aurora.state.bootstrap.widgets=[{id:'builtin-leafy',title:'Leafy',type:'builtin',runtime:'builtin',visible:true,builtin:true,icon:'leafy'}];
  window.leafyNativeTimeout=window.setTimeout;
  window.setTimeout=(fn,delay,...args)=>{
    const id=leafyNativeTimeout(fn,delay,...args);
    if(fn.name==='refresh')window.leafyPoll={id,run:fn,delay};
    return id;
  };
  aurora.renderWidgets();
 }`)
	if err := page.Timeout(renderTimeout).Wait(rod.Eval(`()=>!!window.AuraLeafy?.active?.layout`)); err != nil {
		page.MustScreenshot(filepath.Join(dir, "startup-error.png"))
		t.Fatal(page.MustEval(`()=>JSON.stringify({errors:[...bootErrors,...fixtureErrors],card:document.getElementById('vd-widgets').innerHTML,body:document.body.dataset,metrics:window.AuraLeafy?.active?.metrics()})`).Str())
	}
	page.MustElement(".vd-leafy-shell").MustClick()
	page.Timeout(10 * time.Second).MustElement("[data-action='replant']").MustClick()
	page.Timeout(renderTimeout).MustWait(`()=>AuraLeafy.active.metrics().revision===1`)
	page.MustScreenshot(filepath.Join(dir, "desktop-seedling.png"))
	page.Timeout(10 * time.Second).MustElement(".vd-leafy-panel [data-action='close']").MustClick()
	pot := page.MustEval(`()=>{const r=document.querySelector('.vd-leafy-pot').getBoundingClientRect();window.beforePotDrag={...AuraLeafy.active.layout.root};return{x:r.x+r.width/2,y:r.y+r.height/2}}`)
	page.Mouse.MustMoveTo(pot.Get("x").Num(), pot.Get("y").Num()).MustDown(proto.InputMouseButtonLeft).MustMoveTo(pot.Get("x").Num()+150, pot.Get("y").Num()-70).MustUp(proto.InputMouseButtonLeft)
	if !page.MustEval(`()=>{const a=AuraLeafy.active.layout.root;return a.x>beforePotDrag.x+140&&a.y>beforePotDrag.y+60&&!!localStorage.getItem('aurago.leafy.anchor.v1')&&document.querySelector('.vd-leafy-panel').hidden&&!document.querySelector('[data-selection-marquee]')}`).Bool() {
		t.Fatal("dragging the pot did not move and persist Leafy independently of desktop selection")
	}
	page.MustElement(".vd-leafy-pot").MustClick()
	if page.MustEval(`()=>document.querySelector('.vd-leafy-panel').hidden`).Bool() {
		t.Fatal("a click on the pot no longer opens care")
	}
	page.MustElement(".vd-leafy-panel [data-action='close']").MustClick()
	// The pot must reach the bottom edge so the plant can stand over the dock.
	bottomPot := page.MustEval(`()=>{const r=document.querySelector('.vd-leafy-pot').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}}`)
	page.Mouse.MustMoveTo(bottomPot.Get("x").Num(), bottomPot.Get("y").Num()).MustDown(proto.InputMouseButtonLeft).MustMoveTo(bottomPot.Get("x").Num(), 1060).MustUp(proto.InputMouseButtonLeft)
	if !page.MustEval(`()=>{const pot=document.querySelector('.vd-leafy-pot').getBoundingClientRect(),grip=document.querySelector('.vd-leafy-move').getBoundingClientRect();return pot.bottom>=innerHeight-6&&grip.height>0&&grip.bottom<=innerHeight+1}`).Bool() {
		t.Fatal("the plant cannot be moved down over the dock")
	}
	page.MustScreenshot(filepath.Join(dir, "desktop-over-dock.png"))
	// Lift it again so the remaining checks keep a free pot area.
	liftPot := page.MustEval(`()=>{const r=document.querySelector('.vd-leafy-pot').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+30}}`)
	page.Mouse.MustMoveTo(liftPot.Get("x").Num(), liftPot.Get("y").Num()).MustDown(proto.InputMouseButtonLeft).MustMoveTo(liftPot.Get("x").Num(), liftPot.Get("y").Num()-200).MustUp(proto.InputMouseButtonLeft)
	// Drive the scheduled refresh across real server simulation hours, without
	// a care action, event, remount or revision change to trigger the redraw.
	for hour := 1; hour <= 2; hour++ {
		clockMu.Lock()
		now = now.Add(time.Hour)
		clockMu.Unlock()
		page.MustEval(`()=>{const p=window.leafyPoll;if(!p || p.delay!==3600000)throw Error('Hourly refresh not scheduled');clearTimeout(p.id);p.run();}`)
		page.Timeout(renderTimeout).MustWait(`hour=>AuraLeafy.active.metrics().age===hour`, hour)
		page.MustEval(`hour=>{
            const p=AuraLeafy.active;
            if(p.metrics().revision!==1 || p.layout.branches.some(b=>b.points.length!==hour+2) || p.layout.leaves.length!==3*(hour+1))throw Error('Hourly growth was not drawn without a care action');
        }`, hour)
		page.MustScreenshot(filepath.Join(dir, fmt.Sprintf("desktop-hour-%d.png", hour)))
	}
	page.MustEval(`()=>{window.setTimeout=leafyNativeTimeout;delete window.leafyNativeTimeout;delete window.leafyPoll;}`)
	page.MustEval(`async()=>{const r=await nativeFetch('/fixture-grow');if(!r.ok)throw Error(await r.text());await aurora.handleDesktopEvent({type:'plant_changed'});}`)
	page.Timeout(renderTimeout).MustWait(`()=>AuraLeafy.active.metrics().age>=500`)
	// Every seed has an outbreak within 48 biological hours. The fixture
	// advances the real service without ever treating it.
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(page); err != nil {
		t.Fatal(err)
	}
	page.MustElement(".vd-leafy-shell").MustClick()
	page.MustEval(`()=>{document.body.dataset.animations='true';}`)
	page.Timeout(renderTimeout).MustElement("[data-action='loupe']").MustClick()
	page.Timeout(renderTimeout).MustWait(`()=>!!AuraLeafy.active.metrics().focus && !document.querySelector('.vd-leafy-glass').hidden`)
	page.MustEval(`() => {
        const m=AuraLeafy.active.metrics(),glass=document.querySelector('.vd-leafy-glass canvas');
        if(m.mites!==96||!m.spots||!m.crawling||glass.width<200)throw Error('Missing active colony '+JSON.stringify(m));
        if(document.querySelector('[data-action="spray"]').disabled)throw Error('Spray unavailable');
        window.beforeMite=m;
        window.miteImage=glass.toDataURL();
    }`)
	page.Timeout(renderTimeout).MustWait(`()=> {
        const m=AuraLeafy.active.metrics();
        return m.focus && Math.hypot(m.focus.x-beforeMite.focus.x,m.focus.y-beforeMite.focus.y)>.25 &&
            document.querySelector('.vd-leafy-glass canvas').toDataURL()!==miteImage;
    }`)
	page.MustScreenshot(filepath.Join(dir, "desktop-loupe.png"))
	loupePoint := page.MustEval(`() => {
        const el=document.querySelector('.vd-leafy-canvas'),r=el.getBoundingClientRect();
        for(const leaf of AuraLeafy.active.layout.leaves) {
            const [a,b,c,d,x,y]=leaf.surface,px=x+c*.4,py=y+d*.4;
            if(Math.hypot(px-beforeMite.focus.x,py-beforeMite.focus.y)>120 &&
                document.elementFromPoint(px+r.left,py+r.top)===el)return {x:px+r.left,y:py+r.top};
        }
        throw Error('No reachable leaf for loupe');
    }`)
	page.Mouse.MustMoveTo(loupePoint.Get("x").Num(), loupePoint.Get("y").Num())
	page.MustEval(`(x,y)=>{
        const target=document.querySelector('.vd-leafy-target').getBoundingClientRect();
        if(Math.hypot(target.x+target.width/2-x,target.y+target.height/2-y)>12 || AuraLeafy.active.metrics().revision!==beforeMite.revision)
            throw Error('Loupe did not follow the leaf or changed the plant');
        document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
        if(!document.querySelector('.vd-leafy-glass').hidden||getComputedStyle(document.querySelector('.vd-leafy-canvas')).pointerEvents!=='none')
            throw Error('Loupe kept pointer capture');
        document.querySelector('.vd-leafy-panel [data-action="close"]').click();
    }`, loupePoint.Get("x").Num(), loupePoint.Get("y").Num())
	page.MustEval(`() => {
        aurora.state.bootstrap.shortcuts = [{id:'app-files', target_type:'app', target_id:'files', name:'Files'}];
        aurora.renderIcons();
    }`)
	for _, theme := range []string{"standard", "fruity-dark", "fruity-light"} {
		for _, size := range [][2]int{{1920, 1080}, {1366, 768}, {390, 844}} {
			page.MustSetViewport(size[0], size[1], 1, size[0] < 821)
			if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: size[0] < 821}).Call(page); err != nil {
				t.Fatal(err)
			}
			for _, density := range []string{"comfortable", "compact"} {
				page.MustEval(`async ([theme,density])=>{aurora.state.bootstrap.settings['appearance.density']=density;fixtureTheme(theme);await fixtureOpen('files');await fixtureOpen('settings');fixtureArrange();await new Promise(r=>setTimeout(r,250));}`, []string{theme, density})
				page.MustEval(`()=>{
                    const canvas=document.querySelector('.vd-leafy-canvas');
                    const icons=document.getElementById('vd-icons'),widgets=document.getElementById('vd-widgets');
                    const leafy=document.querySelector('.vd-leafy');
                    const win=document.querySelector('.vd-window.active'),r=win.getBoundingClientRect();
                    const x=Math.min(innerWidth-10,r.x+r.width/2),y=Math.min(innerHeight-100,r.y+r.height/2);
                    if(getComputedStyle(canvas).pointerEvents!=='none')throw Error('Foliage must remain click-through');
                    const leafyZ=Number.parseInt(getComputedStyle(leafy).zIndex,10),iconZ=Number.parseInt(getComputedStyle(icons).zIndex,10);
                    if(innerWidth<=820 ? iconZ<=leafyZ : iconZ>=leafyZ)throw Error('Desktop icons and foliage have the wrong responsive layer order');
                    const layers=[canvas,icons,widgets],saved=layers.map(el=>el.style.pointerEvents);
                    try {
                        layers.forEach(el=>el.style.pointerEvents='auto');
                        const stack=document.elementsFromPoint(x,y),foliage=stack.indexOf(canvas);
                        if(foliage<0||stack.indexOf(win)<0||stack.indexOf(win)>foliage)throw Error('Leafy covers an open window');
                        if(innerWidth>820&&[icons,widgets].some(el=>getComputedStyle(el).display!=='none'&&stack.indexOf(el)<=foliage))throw Error('Leafy must grow above desktop icons and widgets');
                        if(innerWidth<=820){const icon=document.querySelector('.vd-icon');if(!icon)throw Error('Leafy icon fixture missing');const ir=icon.getBoundingClientRect(),iconStack=document.elementsFromPoint(ir.left+ir.width/2,ir.top+ir.height/2),iconAt=iconStack.indexOf(icon),canvasAt=iconStack.indexOf(canvas);if(iconAt<0||canvasAt<0||iconAt>=canvasAt)throw Error('Narrow desktop icons must remain above Leafy');}
                    } finally {layers.forEach((el,i)=>el.style.pointerEvents=saved[i]);}
                }`)
				suffix := ""
				if density == "compact" {
					suffix = "-compact"
				}
				page.MustScreenshot(filepath.Join(dir, fmt.Sprintf("desktop-%s-%dx%d%s.png", theme, size[0], size[1], suffix)))
				page.MustEval(`()=>fixtureCloseAll()`)
			}
		}
	}
	// Desktop shortcuts remain hit-testable above foliage across the narrow breakpoints.
	for _, width := range []int{320, 390, 768} {
		page.MustSetViewport(width, 844, 1, true)
		page.MustEval(`()=>{
            const icon=document.querySelector('.vd-icon'),canvas=document.querySelector('.vd-leafy-canvas'),icons=document.getElementById('vd-icons');
            if(!icon)throw Error('Narrow desktop icon fixture missing');
            const saved=[icons.style.pointerEvents,canvas.style.pointerEvents];
            try {
                icons.style.pointerEvents='auto';canvas.style.pointerEvents='auto';
                const r=icon.getBoundingClientRect(),stack=document.elementsFromPoint(r.left+r.width/2,r.top+r.height/2);
                if(stack.indexOf(icon)<0||stack.indexOf(canvas)<0||stack.indexOf(icon)>=stack.indexOf(canvas))throw Error('Narrow desktop icon must remain hit-testable above Leafy');
            } finally {icons.style.pointerEvents=saved[0];canvas.style.pointerEvents=saved[1];}
        }`)
	}
	// Exercise native touch input in the narrow viewport, including cancellation.
	page.MustEval(`()=>{window.leafyTouchEvents=[];for(const type of ['pointerdown','pointerup','pointercancel','click'])document.addEventListener(type,e=>leafyTouchEvents.push({type,target:e.target.className,detail:e.detail,pointer:e.pointerType}),{capture:true})}`)
	touchPot := page.MustEval(`()=>{const r=document.querySelector('.vd-leafy-pot').getBoundingClientRect();window.beforeTouchDrag={...AuraLeafy.active.layout.root};return{x:r.x+r.width/2,y:r.y+r.height/2}}`)
	page.Touch.MustStart(&proto.InputTouchPoint{X: touchPot.Get("x").Num(), Y: touchPot.Get("y").Num()}).MustMove(&proto.InputTouchPoint{X: touchPot.Get("x").Num() + 70, Y: touchPot.Get("y").Num() - 35}).MustEnd()
	page.Timeout(5 * time.Second).MustWait(`()=>AuraLeafy.active.layout.root.x>beforeTouchDrag.x+60`)
	page.MustEval(`()=>{if(!document.querySelector('.vd-leafy-panel').hidden||document.querySelector('.vd-leafy-canvas').style.transform)throw Error('Touch drag opened care or kept its offset')}`)
	touchPot = page.MustEval(`()=>{const r=document.querySelector('.vd-leafy-pot').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}}`)
	page.Touch.MustTap(touchPot.Get("x").Num(), touchPot.Get("y").Num())
	if err := page.Timeout(5 * time.Second).Wait(rod.Eval(`()=>!document.querySelector('.vd-leafy-panel').hidden`)); err != nil {
		t.Fatal("touch tap did not open care", page.MustEval(`()=>JSON.stringify(leafyTouchEvents)`).Str())
	}
	page.MustEval(`()=>{if(document.querySelector('.vd-modal-backdrop'))throw Error('Opening care passed the touch click into a panel action');}`)
	page.Timeout(10 * time.Second).MustElement(".vd-leafy-panel [data-action='close']").MustClick()
	touchPot = page.MustEval(`()=>{const r=document.querySelector('.vd-leafy-pot').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}}`)
	page.Touch.MustStart(&proto.InputTouchPoint{X: touchPot.Get("x").Num(), Y: touchPot.Get("y").Num()}).MustMove(&proto.InputTouchPoint{X: touchPot.Get("x").Num() - 40, Y: touchPot.Get("y").Num() - 20})
	page.Timeout(5 * time.Second).MustWait(`()=>!!document.querySelector('.vd-leafy-dragging')`)
	page.Touch.MustCancel()
	page.Timeout(5 * time.Second).MustWait(`()=>!document.querySelector('.vd-leafy-dragging')&&!document.querySelector('.vd-leafy-canvas').style.transform`)
	page.MustSetViewport(1920, 1080, 1, false)
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: false}).Call(page); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`async()=>{fixtureTheme('standard');await new Promise(r=>setTimeout(r,250));const m=AuraLeafy.active.metrics();if(m.calls>35||m.triangles>320000)throw Error('GPU budget '+JSON.stringify(m));window.beforeLeafy=m;}`)
	t.Log("WebGL budget", page.MustEval(`()=>JSON.stringify(AuraLeafy.active.metrics())`).Str())
	page.MustEval(`async()=>{const n=AuraLeafy.active.metrics().frames;await new Promise(r=>setTimeout(r,300));if(AuraLeafy.active.metrics().frames!==n)throw Error('Idle renderer kept drawing');document.body.dataset.widgets='false';await new Promise(r=>setTimeout(r,100));const f=AuraLeafy.active.metrics().frames;await new Promise(r=>setTimeout(r,200));if(AuraLeafy.active.metrics().frames!==f||AuraLeafy.active.metrics().active)throw Error('Hidden renderer active');document.body.dataset.widgets='true';}`)
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "reduce"}}}).Call(page); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`async()=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);const original=window.setTimeout;window.setTimeout=(fn,delay,...args)=>original(fn,delay===22000?10:delay,...args);document.body.dataset.animations='true';await new Promise(r=>original(r,80));const count=AuraLeafy.active.metrics().frames;await new Promise(r=>original(r,250));if(AuraLeafy.active.metrics().frames!==count||AuraLeafy.active.metrics().crawling)throw Error('Reduced motion kept an animation active');document.body.dataset.animations='false';window.setTimeout=original;}`)
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(page); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`()=>{const move=document.querySelector('.vd-leafy-move');move.focus();move.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));if(!localStorage.getItem('aurago.leafy.anchor.v1'))throw Error('Pot position not saved');}`)
	grip := page.MustEval(`()=>{const r=document.querySelector('.vd-leafy-move').getBoundingClientRect();window.preDragRoot={...AuraLeafy.active.layout.root};window.preDragFrames=AuraLeafy.active.metrics().frames;return{x:r.x+r.width/2,y:r.y+r.height/2}}`)
	page.Mouse.MustMoveTo(grip.Get("x").Num(), grip.Get("y").Num()).MustDown(proto.InputMouseButtonLeft).MustMoveTo(grip.Get("x").Num()+45, grip.Get("y").Num()-30)
	page.MustEval(`()=>{if(AuraLeafy.active.metrics().frames!==preDragFrames)throw Error('Drag rebuilt geometry');}`)
	page.Mouse.MustUp(proto.InputMouseButtonLeft)
	page.MustEval(`()=>{if(document.querySelector('.vd-leafy-canvas').style.transform)throw Error('Drag left a canvas offset');if(AuraLeafy.active.layout.root.x<preDragRoot.x+40)throw Error('Grip did not move plant');}`)
	page.MustSetViewport(1366, 768, 2, false)
	page.MustEval(`()=>{fixtureTheme('fruity-dark');aurora.state.bootstrap.settings['appearance.density']='compact';aurora.applyDesktopSettings();}`)
	page.Timeout(renderTimeout).MustEval(`async()=>{
        await document.fonts.ready;
        window.leafySettle=()=>new Promise(resolve=>{
            let previous='',stableSince=0;
            function sample(now){
                const next=JSON.stringify([AuraLeafy.active.metrics().frames,document.querySelector('.vd-leafy-canvas').getBoundingClientRect()]);
                if(next!==previous){previous=next;stableSince=now;}
                // The runtime's resize debounce is 120 ms.
                if(now-stableSince>=150)resolve();else requestAnimationFrame(sample);
            }
            requestAnimationFrame(sample);
        });
        await leafySettle();
    }`)
	page.MustScreenshot(filepath.Join(dir, "desktop-dpr2.png"))
	page.MustEval(`()=>{if(document.querySelector('.vd-leafy-panel').hidden)document.querySelector('.vd-leafy-shell').click();}`)
	page.MustEval(`()=>{
        document.body.dataset.animations='true';
        window.leafyCutPoint=()=>{
            const c=document.querySelector('.vd-leafy-canvas'),r=c.getBoundingClientRect();
            const controls=[...document.querySelectorAll('.vd-leafy-pot,.vd-leafy-move,.vd-leafy-panel')].map(e=>e.getBoundingClientRect()).filter(r=>r.width&&r.height);
            for(const b of AuraLeafy.active.layout.branches)for(let i=2;i<b.points.length;i++){
                const a=b.points[i-1],p=b.points[i],x=r.x+(a.x+p.x)/2,y=r.bottom-(a.y+p.y)/2;
                // Native touch adjustment must not choose a nearby care or drag button.
                const nearControl=controls.some(r=>x>=r.left-24&&x<=r.right+24&&y>=r.top-24&&y<=r.bottom+24);
                if(x>10&&x<innerWidth-10&&y>50&&y<innerHeight-80&&document.elementFromPoint(x,y)===c&&!nearControl)return{x,y};
            }
            throw Error('No reachable stem outside touch adjustment');
        };
        window.leafyFetch=window.fetch;window.leafyActionRequests=[];window.leafyHoldCut=true;window.leafyHoldRead=true;
        // Let an earlier read observe the committed cut before its POST is acknowledged.
        window.leafyReadDone=new Promise(resolve=>window.leafyReadFinished=resolve);
        window.fetch=async(url,options)=>{
            if(String(url)==='/api/desktop/plant'&&leafyHoldRead){
                leafyHoldRead=false;
                await new Promise(resolve=>window.leafyReleaseRead=resolve);
                const response=await leafyFetch(url,options),read=response.json.bind(response);
                response.json=async()=>{const body=await read();setTimeout(leafyReadFinished,0);return body;};
                return response;
            }
            if(String(url)==='/api/desktop/plant/actions'){
                const action=JSON.parse(options.body);leafyActionRequests.push(action);
                if(action.action==='prune'&&leafyHoldCut){
                    await new Promise(resolve=>window.leafyReleaseCut=resolve);
                    const response=await leafyFetch(url,options);
                    leafyReleaseRead();await leafyReadDone;
                    return response;
                }
            }
            return leafyFetch(url,options);
        };
        window.leafyAnimate=Element.prototype.animate;window.leafyPauseFalls=true;
        Element.prototype.animate=function(...args){const animation=leafyAnimate.apply(this,args);if(this.classList.contains('vd-leafy-cutting-fall')&&leafyPauseFalls){animation.pause();window.leafyFall=animation;}return animation;};
    }`)
	page.MustEval(`()=>document.dispatchEvent(new CustomEvent('aurago:plant-change'))`)
	page.Timeout(10 * time.Second).MustWait(`()=>!!window.leafyReleaseRead`)
	page.Timeout(10 * time.Second).MustElement("[data-action='scissors']").MustClick()
	point := page.MustEval(`()=>leafyCutPoint()`)
	page.Mouse.MustMoveTo(point.Get("x").Num(), point.Get("y").Num())
	page.MustEval(`()=>{
        const cursor=document.querySelector('.vd-leafy-scissors-cursor');
        if(cursor.hidden||cursor.getBoundingClientRect().width!==64||getComputedStyle(document.querySelector('.vd-leafy-canvas')).cursor!=='none')throw Error('Large scissors cursor missing');
        window.leafySelected=document.querySelector('[data-branch]').value;
        if(!leafySelected||document.querySelector('[data-action="cut"]').disabled)throw Error('Hover did not enable the keyboard cut alternative');
    }`)
	page.MustScreenshot(filepath.Join(dir, "desktop-scissors.png"))
	empty := page.MustEval(`()=>{const c=document.querySelector('.vd-leafy-canvas'),r=c.getBoundingClientRect();for(let y=r.top+20;y<r.bottom;y+=30)for(let x=20;x<innerWidth;x+=30)if(document.elementFromPoint(x,y)===c&&!AuraLeafyGeometry.pick(AuraLeafy.active.layout,x-r.left,r.bottom-y))return{x,y};throw Error('No empty point');}`)
	page.Mouse.MustMoveTo(empty.Get("x").Num(), empty.Get("y").Num()).MustClick(proto.InputMouseButtonLeft)
	page.MustEval(`()=>{if(document.querySelector('[data-branch]').value!==leafySelected||document.querySelector('[data-action="cut"]').disabled||leafyActionRequests.length)throw Error('Moving away lost the preview or empty click cut a stale selection');}`)
	page.Mouse.MustMoveTo(point.Get("x").Num(), point.Get("y").Num()).MustClick(proto.InputMouseButtonLeft)
	page.Mouse.MustClick(proto.InputMouseButtonLeft)
	page.MustEval(`()=>{
        if(leafyActionRequests.length!==1||document.querySelector('.vd-leafy-cutting-fall')||!document.querySelector('[data-action="cut"]').disabled||document.querySelector('[data-selection-marquee]'))throw Error('Pending cut duplicated, animated early or selected desktop icons');
        window.leafyBeforeCut=AuraLeafy.active.layout.branches.map(b=>({id:b.id,nodes:b.points.length,parent:b.parent,attach:b.attach}));
        window.leafyHoldCut=false;leafyReleaseCut();
    }`)
	if err := page.Timeout(renderTimeout).Wait(rod.Eval(`()=>!!document.querySelector('.vd-leafy-cutting-fall')`)); err != nil {
		t.Fatalf("cutting absent: %s", page.MustEval(`()=>JSON.stringify({metrics:AuraLeafy.active.metrics(),fall:!!document.querySelector('.vd-leafy-cutting-fall'),animations:document.body.dataset.animations,paused:window.leafyFall?.playState,requests:leafyActionRequests,status:document.querySelector('.vd-leafy-status').textContent,motion:matchMedia('(prefers-reduced-motion: reduce)').matches,hidden:document.hidden,errors:[...bootErrors,...fixtureErrors]})`).Str())
	}
	page.MustEval(`()=>{
        const action=leafyActionRequests[0],b=AuraLeafy.active.layout.branches.find(b=>b.id===action.branch);
        if(!b||b.points.length!==action.node||!document.querySelector('[data-action="undo_prune"]'))throw Error('Direct click did not commit the pointed cut');
        const image=document.querySelector('.vd-leafy-cutting-fall'),pixels=image.getContext('2d').getImageData(0,0,image.width,image.height).data;
        let opaque=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i])opaque++;
        if(opaque<100||opaque>image.width*image.height*.95||getComputedStyle(image).pointerEvents!=='none'||getComputedStyle(image.parentElement).overflow!=='hidden')throw Error('Cutting is blank, opaque or not clipped behind the footer');
        for(let x=0;x<image.width;x++)if(pixels[x*4+3]||pixels[((image.height-1)*image.width+x)*4+3])throw Error('Cutting clips foliage at its top or bottom');
        leafyFall.currentTime=0;
    }`)
	page.MustScreenshot(filepath.Join(dir, "desktop-cut-start.png"))
	page.MustEval(`()=>{leafyFall.currentTime=600;}`)
	page.MustScreenshot(filepath.Join(dir, "desktop-cut-falling.png"))
	page.MustEval(`()=>{const image=document.querySelector('.vd-leafy-cutting-fall');if(new DOMMatrixReadOnly(getComputedStyle(image).transform).m42<50)throw Error('Detached branch did not fall');leafyFall.currentTime=1400;}`)
	page.MustScreenshot(filepath.Join(dir, "desktop-cut-footer.png"))
	page.MustEval(`()=>leafyFall.finish()`)
	page.Timeout(5 * time.Second).MustWait(`()=>!document.querySelector('.vd-leafy-cutting-fall')`)
	page.Timeout(10 * time.Second).MustElement("[data-action='undo_prune']").MustClick()
	page.Timeout(renderTimeout).MustWait(`()=>!document.querySelector('[data-action="undo_prune"]')`)
	page.MustEval(`()=>{if(JSON.stringify(AuraLeafy.active.layout.branches.map(b=>({id:b.id,nodes:b.points.length,parent:b.parent,attach:b.attach})))!==JSON.stringify(leafyBeforeCut))throw Error('Undo did not restore the complete branch tree');}`)
	// A competing write must refresh the state without animating a rejected cut.
	page.MustEval(`async()=>{const p=await(await nativeFetch('/api/desktop/plant')).json();const r=await nativeFetch('/api/desktop/plant/actions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'water',action_id:crypto.randomUUID(),revision:p.plant.revision})});window.leafyConflictRevision=(await r.json()).plant.revision;}`)
	point = page.MustEval(`()=>leafyCutPoint()`)
	page.Mouse.MustMoveTo(point.Get("x").Num(), point.Get("y").Num()).MustClick(proto.InputMouseButtonLeft)
	if err := page.Timeout(renderTimeout).Wait(rod.Eval(`()=>AuraLeafy.active.metrics().revision===leafyConflictRevision`)); err != nil {
		t.Fatal("conflicting cut did not refresh", page.MustEval(`()=>JSON.stringify({metrics:AuraLeafy.active.metrics(),expected:leafyConflictRevision,requests:leafyActionRequests,point:leafyCutPoint()})`).Str())
	}
	page.MustEval(`()=>{if(document.querySelector('.vd-leafy-cutting-fall')||document.querySelector('[data-action="undo_prune"]'))throw Error('Rejected cut animated or mutated the plant');document.body.dataset.animations='false';}`)
	// Preserve list-based cutting without motion as a keyboard alternative.
	page.Timeout(10 * time.Second).MustElement("[data-branch]").MustSelect("Ranke 1")
	page.Timeout(10 * time.Second).MustElement("[data-action='cut']").MustClick()
	page.Timeout(renderTimeout).MustWait(`()=>!!document.querySelector('[data-action="undo_prune"]')`)
	page.MustEval(`()=>{if(document.querySelector('.vd-leafy-cutting-fall'))throw Error('Disabled animations still fell');}`)
	page.MustScreenshot(filepath.Join(dir, "desktop-pruned.png"))
	page.Timeout(10 * time.Second).MustElement("[data-action='undo_prune']").MustClick()
	page.Timeout(renderTimeout).MustWait(`()=>!document.querySelector('[data-action="undo_prune"]')`)
	page.Timeout(10 * time.Second).MustElement("[data-action='scissors']").MustClick()
	page.Timeout(10 * time.Second).MustElement("[data-action='vacation']").MustClick()
	page.Timeout(renderTimeout).MustWait(`()=>document.querySelector('[data-action="vacation"]').textContent.includes('beenden')`)
	page.Timeout(10 * time.Second).MustElement("[data-action='vacation']").MustClick()
	page.Timeout(renderTimeout).MustWait(`()=>document.querySelector('[data-action="vacation"]').textContent==='Urlaub'`)
	page.Timeout(10 * time.Second).MustElement("[data-action='hide']").MustClick()
	page.MustEval(`()=>{if(!document.querySelector('.vd-leafy').hidden||document.querySelector('.vd-leafy-shell').hidden)throw Error('Hide lost escape control')}`)
	page.Timeout(10 * time.Second).MustElement("[data-action='hide']").MustClick()
	page.MustEval(`()=>{const c=document.querySelector('.vd-leafy-canvas');c.dispatchEvent(new Event('webglcontextlost',{cancelable:true}));}`)
	page.Timeout(renderTimeout).MustWait(`()=>AuraLeafy.active.metrics().renderer==='canvas2d'`)
	page.MustEval(`()=>{document.body.dataset.animations='false';document.querySelector('[data-action="loupe"]').click();}`)
	page.Timeout(renderTimeout).MustWait(`()=>!!AuraLeafy.active.metrics().focus&&!AuraLeafy.active.metrics().crawling`)
	page.MustEval(`()=>{if(document.querySelector('.vd-leafy-glass').hidden)throw Error('No reduced-motion loupe in 2D');document.querySelector('[data-action="loupe"]').click();}`)
	page.MustEval(`async()=>{await new Promise(r=>setTimeout(r,300))}`)
	page.MustScreenshot(filepath.Join(dir, "desktop-fallback.png"))
	page.MustEval(`async()=>{const rev=AuraLeafy.active.metrics().revision;document.querySelector('[data-action="water"]').click();for(let i=0;i<50&&AuraLeafy.active.metrics().revision===rev;i++)await new Promise(r=>setTimeout(r,20));if(AuraLeafy.active.metrics().revision!==rev+1)throw Error('Fallback care failed');}`)
	page.MustEval(`()=>{document.body.dataset.animations='true';document.querySelector('[data-action="scissors"]').click();}`)
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true}).Call(page); err != nil {
		t.Fatal(err)
	}
	point = page.Timeout(renderTimeout).MustEval(`async()=>{await leafySettle();return window.leafyTouchPoint=leafyCutPoint();}`)
	page.Touch.MustTap(point.Get("x").Num(), point.Get("y").Num())
	if err := page.Timeout(renderTimeout).Wait(rod.Eval(`()=>!!document.querySelector('.vd-leafy-cutting-fall')`)); err != nil {
		t.Fatalf("touch cutting absent: %s", page.MustEval(`()=>JSON.stringify({metrics:AuraLeafy.active.metrics(),point:leafyTouchPoint,canvas:document.querySelector('.vd-leafy-canvas').getBoundingClientRect(),requests:leafyActionRequests,status:document.querySelector('.vd-leafy-status').textContent,errors:[...bootErrors,...fixtureErrors]})`).Str())
	}
	page.MustEval(`()=>{if(!document.querySelector('.vd-leafy-scissors-cursor').hidden)throw Error('Touch left a floating mouse cursor');leafyFall.currentTime=500;}`)
	page.MustScreenshot(filepath.Join(dir, "desktop-fallback-cut.png"))
	undo := page.MustElement("[data-action='undo_prune']").MustScrollIntoView().MustShape().Box()
	page.Touch.MustTap(undo.X+undo.Width/2, undo.Y+undo.Height/2)
	page.Timeout(renderTimeout).MustWait(`()=>!document.querySelector('[data-action="undo_prune"]')&&!document.querySelector('.vd-leafy-cutting-fall')`)
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: false}).Call(page); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`()=>{document.querySelector('[data-action="scissors"]').click();if(getComputedStyle(document.querySelector('.vd-leafy-canvas')).pointerEvents!=='none'||!document.querySelector('.vd-leafy-scissors-cursor').hidden)throw Error('Putting scissors away kept capture');window.fetch=leafyFetch;Element.prototype.animate=leafyAnimate;}`)

	page.MustEval(`()=>{window.beforeSpray=AuraLeafy.active.metrics();document.querySelector('[data-action="spray"]').click();}`)
	page.Timeout(renderTimeout).MustWait(`()=>AuraLeafy.active.metrics().revision===beforeSpray.revision+1`)
	page.MustEval(`()=>{const m=AuraLeafy.active.metrics();if(m.mites||m.crawling||!m.spots||!document.querySelector('[data-action="spray"]').disabled)throw Error('Spray failed '+JSON.stringify(m));}`)
	page.MustEval(`()=>{window.lastLeafy=AuraLeafy.active;aurora.switchSpace(2);aurora.switchSpace(1);if(AuraLeafy.active!==lastLeafy)throw Error('Spaces recreated plant');}`)
	t.Log(page.MustEval(`()=>JSON.stringify(AuraLeafy.active.metrics())`).Str())
	page.MustEval(`()=>{window.leafyRevisionBeforeRemount=AuraLeafy.active.metrics().revision;const widget=aurora.state.bootstrap.widgets[0];aurora.state.bootstrap.widgets=[];aurora.renderWidgets();aurora.state.bootstrap.widgets=[widget];aurora.renderWidgets();}`)
	page.Timeout(renderTimeout).MustWait(`()=>window.AuraLeafy.active?.metrics().revision>0`)
	page.MustEval(`()=>{if(AuraLeafy.active.metrics().revision!==leafyRevisionBeforeRemount||AuraLeafy.active.metrics().mites)throw Error('Remount reset biology');if(document.querySelectorAll('.vd-leafy').length!==1)throw Error('Duplicate plant');}`)
	if errors := page.MustEval(`()=>JSON.stringify([...bootErrors,...fixtureErrors])`).Str(); errors != "[]" {
		t.Fatal(errors)
	}
	page.MustEval(`()=>{aurora.state.bootstrap.widgets=[];aurora.renderWidgets();if(AuraLeafy.active||document.querySelector('.vd-leafy,.vd-leafy-panel,.vd-leafy-shell'))throw Error('Leafy lifecycle leaked');}`)
}
