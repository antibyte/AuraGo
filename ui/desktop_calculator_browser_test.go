package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"aurago/internal/desktop"
	"github.com/go-rod/rod/lib/proto"
)

func TestDesktopCalculatorLayoutBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(readDesktopAssetText(t, "desktop.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	html = strings.Replace(html, "</body>", `<script src="/js/shared/lazy-assets.js"></script><script src="/js/desktop/core/module-loader.js"></script><script src="/calculator-shell.js"></script><script src="/testdata/aurora-fixture.js"></script></body>`, 1)
	shell := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	cut := strings.LastIndex(shell, "    ensureDesktopRadialMenuAnchor();")
	if cut < 0 {
		t.Fatal("desktop startup seam missing")
	}
	shell = shell[:cut] + `window.aurora={state,loadIconManifest,applyDesktopSettings,renderIcons,renderStartApps,renderStartButtonIcon,wireShellChromeControls,bindViewportMetrics,handleDesktopKeydown,closeContextMenu,openApp,closeWindow};})();`
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, html) })
	mux.HandleFunc("/calculator-shell.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, shell)
	})
	mux.HandleFunc("/fixture-words", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, readDesktopAssetText(t, "lang/desktop/de.json"))
	})
	mux.HandleFunc("/fixture-apps", func(w http.ResponseWriter, r *http.Request) { json.NewEncoder(w).Encode(desktop.BuiltinApps()) })
	server := httptest.NewServer(mux)
	defer server.Close()
	page := newSmokeBrowser(t).MustPage(server.URL + "/fixture").Timeout(90 * time.Second)
	defer page.Close()
	page.MustWaitLoad()
	page.MustEval(`async()=>{await fixtureReady;await AuraDesktopModules.loadAppAssets('calculator');}`)
	click := func(selector string) {
		t.Helper()
		button := page.MustElement(selector)
		point := button.MustEval(`function(){const r=this.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];}`).Arr()
		if !button.MustEval(`function(){const r=this.getBoundingClientRect();return this.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}`).Bool() {
			t.Fatalf("calculator control is covered: %s", button.MustEval(`function(){const r=this.getBoundingClientRect();return JSON.stringify({rect:r,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML});}`).Str())
		}
		page.Mouse.MustMoveTo(point[0].Num(), point[1].Num()).MustClick(proto.InputMouseButtonLeft)
	}
	selectMode := func(mode string) {
		t.Helper()
		if page.MustElement("[data-mode-select]").MustEval(`function(){return getComputedStyle(this.closest('.vd-calc-mode-select-wrap')).display!=="none";}`).Bool() {
			page.MustEval(`mode=>{const select=document.querySelector('[data-mode-select]');select.value=mode;select.dispatchEvent(new Event('change',{bubbles:true}));}`, mode)
			return
		}
		click(`[data-mode="` + mode + `"]`)
	}
	scrollClick := func(key string) {
		t.Helper()
		page.MustEval(`key=>document.querySelector('[data-key="'+key+'"]').scrollIntoView({block:'nearest'})`, key)
		click(`[data-key="` + key + `"]`)
	}
	scrollAndClickEquals := func(requireScroll bool) {
		t.Helper()
		scrollTop := page.MustEval(`()=>{
			const keys=document.querySelector('.vd-calc-keys');
			keys.scrollTop=0;
			document.querySelector('[data-key="="]').scrollIntoView({block:'nearest'});
			return keys.scrollTop;
		}`).Num()
		if requireScroll && scrollTop <= 0 {
			t.Fatal("the scientific keypad must scroll to expose the equals key")
		}
		click(`[data-key="="]`)
	}
	checkHistorySummary := func(open bool) {
		t.Helper()
		if !page.MustEval(`expectedOpen=>{
			const panel=document.querySelector('[data-history-panel]');
			const summary=panel.querySelector('summary');
			const panelRect=panel.getBoundingClientRect();
			const summaryRect=summary.getBoundingClientRect();
			return panel.open===expectedOpen && summaryRect.height>=20
				&& summaryRect.top>=panelRect.top && summaryRect.bottom<=panelRect.bottom+1
				&& panel.clientHeight+1>=summary.scrollHeight;
		}`, open).Bool() {
			t.Fatalf("calculator history summary is clipped (open=%v): %s", open, page.MustEval(`()=>{
				const panel=document.querySelector('[data-history-panel]'),summary=panel.querySelector('summary');
				return JSON.stringify({panel:panel.getBoundingClientRect().toJSON(),clientHeight:panel.clientHeight,
					panelScrollHeight:panel.scrollHeight,summary:summary.getBoundingClientRect().toJSON(),summaryScrollHeight:summary.scrollHeight});
			}`).Str())
		}
	}
	page.MustSetViewport(390, 844, 1, false)
	page.MustEval(`()=>{aurora.state.bootstrap.settings['desktop.mobile_experience']='disabled';aurora.applyDesktopSettings();}`)
	page.MustEval(`async()=>{await fixtureOpen('calculator');}`)
	settleViewport := func() {
		page.MustEval(`()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
	}
	naturalSize := page.MustEval(`()=>{
		const win=document.querySelector('.vd-window[data-app-id="calculator"]');
		return {width:parseFloat(win.style.width),height:parseFloat(win.style.height)};
	}`)
	page.MustSetViewport(844, 390, 1, false)
	settleViewport()
	shortHeight := page.MustEval(`()=>parseFloat(document.querySelector('.vd-window[data-app-id="calculator"]').style.height)`).Num()
	if shortHeight >= naturalSize.Get("height").Num() {
		t.Fatalf("calculator must fit the landscape workspace, height stayed %vpx from %vpx", shortHeight, naturalSize.Get("height").Num())
	}
	selectMode("standard")
	for _, key := range []string{"C", "7", "*", "6"} {
		scrollClick(key)
	}
	scrollAndClickEquals(false)
	if got := page.MustElement("[data-result]").MustText(); got != "42" {
		t.Fatalf("7 × 6 must work in the 844 × 390 landscape window, got %q", got)
	}
	selectMode("scientific")
	for _, key := range []string{"C", "4", "0", "+", "2"} {
		scrollClick(key)
	}
	scrollAndClickEquals(true)
	if got := page.MustElement("[data-result]").MustText(); got != "42" {
		t.Fatalf("40 + 2 must work through the scrollable scientific keypad at 844 × 390, got %q", got)
	}
	page.MustSetViewport(740, 360, 1, false)
	settleViewport()
	checkHistorySummary(false)
	click(".vd-calc-history-summary")
	checkHistorySummary(true)
	for _, key := range []string{"C", "4", "0", "+", "2"} {
		scrollClick(key)
	}
	scrollAndClickEquals(true)
	if got := page.MustElement("[data-result]").MustText(); got != "42" {
		t.Fatalf("40 + 2 must work through the scrollable scientific keypad at 740 × 360, got %q", got)
	}
	page.MustSetViewport(390, 844, 1, false)
	settleViewport()
	returnedSize := page.MustEval(`()=>{
		const win=document.querySelector('.vd-window[data-app-id="calculator"]');
		return {width:parseFloat(win.style.width),height:parseFloat(win.style.height)};
	}`)
	if returnedSize.Get("width").Num() != 380 || returnedSize.Get("height").Num() != 640 {
		t.Fatalf("calculator must restore its registered 380 × 640 size after rotation, got %v × %v",
			returnedSize.Get("width").Num(), returnedSize.Get("height").Num())
	}
	page.MustEval(`async () => {
		for (const id of aurora.state.windows.keys()) await aurora.closeWindow(id);
		await aurora.openApp('calculator',{sessionRestore:{key:'calculator-custom-size',width:320,height:480,left:16,top:16,viewportRestoreSize:{width:320,height:480}}});
	}`)
	customHeight := page.MustEval(`()=>parseFloat(document.querySelector('.vd-window[data-app-id="calculator"]').style.height)`).Num()
	if customHeight != 480 {
		t.Fatalf("calculator did not open with its saved height, got %vpx", customHeight)
	}
	page.MustSetViewport(844, 390, 1, false)
	settleViewport()
	page.MustSetViewport(390, 844, 1, false)
	settleViewport()
	if got := page.MustEval(`()=>parseFloat(document.querySelector('.vd-window[data-app-id="calculator"]').style.height)`).Num(); got != customHeight {
		t.Fatalf("calculator must restore its saved custom height after rotation, got %vpx, want %vpx", got, customHeight)
	}
	page.MustSetViewport(740, 360, 1, false)
	settleViewport()
	selectMode("scientific")
	selectMode("programmer")
	if page.MustEval(`()=>document.querySelector('[data-prog-section]').open`).Bool() {
		t.Fatal("short calculator must collapse the programmer base and readouts")
	}
	selectMode("standard")
	if page.MustEval(`()=>document.querySelector('[data-history-panel]').open`).Bool() {
		t.Fatal("short calculator must collapse history to keep keypad space")
	}
	for _, key := range []string{"C", "4", "0", "+", "2", "="} {
		page.MustEval(`key=>{const button=document.querySelector('[data-key="'+key+'"]');button.scrollIntoView({block:'nearest'});}`, key)
		click(`[data-key="` + key + `"]`)
	}
	if got := page.MustElement("[data-result]").MustText(); got != "42" {
		t.Fatalf("calculator keys must remain usable in landscape, got %q", got)
	}
	page.MustEval(`()=>[...aurora.state.windows.keys()].forEach(id=>aurora.closeWindow(id))`)
	for _, viewport := range [][2]int{{1366, 900}, {390, 667}} {
		page.MustSetViewport(viewport[0], viewport[1], 1, false)
		for _, theme := range []string{"fruity-dark", "fruity-light", "standard"} {
			page.MustEval(`async theme=>{fixtureTheme(theme);await fixtureOpen('calculator');}`, theme)
			if viewport[0] == 390 {
				selection := page.MustEval(`()=>{const select=document.querySelector('[data-mode-select]'),wrapper=select.closest('.vd-calc-mode-select-wrap');return JSON.stringify({visible:getComputedStyle(wrapper).display!=='none',label:select.getAttribute('aria-label'),options:[...select.options].map(option=>option.textContent.trim())});}`).Str()
				if !strings.Contains(selection, `"visible":true`) || !strings.Contains(selection, `"label":"`) || !strings.Contains(selection, `Wissenschaftlich`) || !strings.Contains(selection, `Programmierer`) {
					t.Fatalf("narrow calculator must expose complete translated mode names with an accessible label: %s", selection)
				}
			}
			if !page.MustEval(`()=>document.querySelector('[data-prog-section]').hidden`).Bool() {
				t.Fatal("programmer controls must be hidden when opening in standard mode")
			}
			for _, mode := range []string{"standard", "scientific", "programmer", "standard"} {
				selectMode(mode)
				if viewport[0] == 390 {
					if got := page.MustElement("[data-mode-select]").MustEval(`function(){return this.value;}`).Str(); got != mode {
						t.Fatalf("narrow mode selector shows %q after selecting %q", got, mode)
					}
				}
				if viewport[0] == 1366 && !page.MustEval(`mode=>{const tab=document.querySelector('[data-mode="'+mode+'"]'),style=tab&&getComputedStyle(tab);return tab?.getAttribute('aria-selected')==='true'&&tab.classList.contains('active')&&style.whiteSpace==='nowrap'&&style.overflowWrap==='normal'}`, mode).Bool() {
					t.Fatalf("wide calculator must show %q as the active tab", mode)
				}
				if issues := page.MustEval(`()=>{
                    const root=document.querySelector('.vd-calc'),r=root.getBoundingClientRect(),issues=[];
                    if(root.scrollWidth>root.clientWidth+1 || root.scrollHeight>root.clientHeight+1)issues.push('calculator overflows '+root.clientWidth+'x'+root.clientHeight+' with '+root.scrollWidth+'x'+root.scrollHeight);
                    for(const b of root.querySelectorAll('button')){
                        const scrollport=b.closest('.vd-calc-keys');
                        if(!scrollport)continue;
                        if(!b.getClientRects().length)continue;
                        b.scrollIntoView({block:'nearest'});
                        const k=b.getBoundingClientRect();
                        const bounds=scrollport.getBoundingClientRect();
                        if(k.left<bounds.left || k.right>bounds.right || k.top<bounds.top || k.bottom>bounds.bottom || k.height<24 || b.scrollWidth>b.clientWidth+1)issues.push('clipped key: '+b.textContent);
                        const hit=document.elementFromPoint(k.x+k.width/2,k.y+k.height/2);
                        if(!b.contains(hit))issues.push('covered key: '+b.textContent+' '+hit?.tagName+'.'+String(hit?.className||'')+' keyY='+Math.round(k.y)+' scroll='+scrollport.scrollTop+'/'+scrollport.scrollHeight+'/'+scrollport.clientHeight);
                    }
                    return issues.join('\n');
                }`).Str(); issues != "" {
					metrics := page.MustEval(`()=>{const r=s=>{const e=document.querySelector(s),b=e?.getBoundingClientRect();return b&&{x:b.x,y:b.y,width:b.width,height:b.height,bottom:b.bottom}};return JSON.stringify({window:r('.vd-window[data-app-id="calculator"]'),root:r('.vd-calc'),keys:r('.vd-calc-keys'),taskbar:r('.vd-taskbar')})}`).Str()
					t.Fatalf("%s %s at %dx%d: %s; %s", theme, mode, viewport[0], viewport[1], issues, metrics)
				}
				// Switching the mode keeps the current value, so the run starts from a clean slate.
				click(`[data-key="C"]`)
				for _, key := range []string{"7", "+", "8", "="} {
					click(`[data-key="` + key + `"]`)
				}
				if page.MustElement("[data-result]").MustText() != "15" {
					t.Fatal("calculator keys must remain usable in every mode")
				}
				if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
					if err := os.MkdirAll(dir, 0755); err != nil {
						t.Fatal(err)
					}
					page.MustScreenshot(filepath.Join(dir, fmt.Sprintf("calculator-%s-%s-%d.png", theme, mode, viewport[0])))
				}
			}
			page.MustEval(`()=>[...aurora.state.windows.keys()].forEach(id=>aurora.closeWindow(id))`)
		}
	}
	page.MustSetViewport(1280, 900, 1, false)
	page.MustEval(`async()=>{
        await fixtureOpen('calculator');
        document.querySelector('.vd-window[data-app-id="calculator"]').style.width='320px';
    }`)
	page.MustWait(`()=>parseFloat(document.querySelector('.vd-window[data-app-id="calculator"]').style.width)===320`)
	if got := page.MustEval(`()=>{const calc=document.querySelector('.vd-calc'),tabs=calc.querySelector('.vd-calc-tabs'),select=calc.querySelector('.vd-calc-mode-select'),wrap=select.closest('.vd-calc-mode-select-wrap');return JSON.stringify({width:calc.clientWidth,tabs:getComputedStyle(tabs).display,select:getComputedStyle(wrap).display,label:select.getAttribute('aria-label'),options:[...select.options].map(option=>option.textContent.trim())});}`).Str(); !strings.Contains(got, `"tabs":"none"`) || !strings.Contains(got, `"select":"block"`) || !strings.Contains(got, `Wissenschaftlich`) || !strings.Contains(got, `Programmierer`) {
		t.Fatalf("narrow calculator window must switch to complete mode names: %s", got)
	}
	for _, mode := range []string{"scientific", "programmer", "standard"} {
		selectMode(mode)
		if got := page.MustElement("[data-mode-select]").MustEval(`function(){return this.value;}`).Str(); got != mode {
			t.Fatalf("narrow window selector shows %q after selecting %q", got, mode)
		}
	}
	page.MustEval(`()=>[...aurora.state.windows.keys()].forEach(id=>aurora.closeWindow(id))`)
	if errors := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); errors != "[]" {
		t.Fatal(errors)
	}
}
