package ui

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/proto"
)

// TestDesktopInfraHeaderActionFitsBrowser covers the inspector header action: one compact button on one line with the
// short label of the target app (the full sentence is its title and aria-label), left aligned under the pills. It checks
// every locale and every linkable app, plus the "Edit" button of an asset without an app link, and that the tab strip
// fits without a scrollbar at 360 px in German and English.
func TestDesktopInfraHeaderActionFitsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	fixture := newInfraAppBrowserFixture()
	fixture.world(25)
	linked := map[string]string{"fixture-node-0003": "quick-connect", "fixture-node-0004": "network-cameras", "fixture-node-0005": "software-store", "fixture-node-0006": "meshcore", "fixture-node-0007": "docker-manager"}
	for _, node := range fixture.nodes {
		if app, ok := linked[node["id"].(string)]; ok {
			node["app_links"] = []any{map[string]any{"app": app, "target_id": "target-" + app}}
		}
	}
	page := infraBrowserPageWithFixture(t, fixture)
	defer page.Close()
	page.MustSetViewport(1920, 1200, 1, false)
	openInfraBrowserApp(page)
	page.MustWait(`()=>document.querySelectorAll('[data-nodes] [data-node]').length>0`)
	page.MustEval(`()=>{const win=document.querySelector('.vd-window[data-app-id="infra"]');win.classList.remove('maximized','vd-mobile-forced-maximized');win.style.right='auto';win.style.width='1500px';win.style.height='900px';win.style.left='210px';win.style.top='70px';}`)
	page.MustWait(`()=>document.querySelector('.infra-app').clientWidth>1000`)
	page.MustEval(`()=>{
		window.infraHeaderAction=()=>{
			const button=document.querySelector('[data-inspector] .infra-head-cta .infra-button');
			if(!button) return JSON.stringify({missing:true});
			const box=button.getBoundingClientRect(),range=document.createRange();
			range.selectNodeContents(button);
			const text=range.getBoundingClientRect(),column=document.querySelector('[data-inspector] .infra-head-main').getBoundingClientRect();
			const near=(a,b)=>a<=b+1;
			return JSON.stringify({label:button.textContent.trim(),aria:button.getAttribute('aria-label')||'',
				fitsHeight:button.scrollHeight<=button.clientHeight+1,fitsWidth:button.scrollWidth<=button.clientWidth+1,
				textInside:near(box.top,text.top)&&near(text.bottom,box.bottom)&&near(box.left,text.left)&&near(text.right,box.right),
				insideColumn:near(column.left,box.left)&&near(box.right,column.right),lines:Math.round(text.height/parseFloat(getComputedStyle(button).lineHeight)),
				inspectorWidth:Math.round(document.querySelector('[data-inspector]').getBoundingClientRect().width)});
		};
	}`)

	// Every asset in turn, so each locale repaints the header; the order never repeats an asset back to back.
	assets := []struct{ id, app string }{{"fixture-node-0003", "quick-connect"}, {"fixture-node-0004", "network-cameras"}, {"fixture-node-0005", "software-store"}, {"fixture-node-0006", "meshcore"}, {"fixture-node-0007", "docker-manager"}, {"fixture-node-0010", ""}}
	checked := 0
	for _, code := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		var all map[string]any
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/desktop/"+code+".json")), &all); err != nil {
			t.Fatal(err)
		}
		words := map[string]any{}
		for key, value := range all {
			if strings.HasPrefix(key, "desktop.infra") || strings.HasPrefix(key, "desktop.app_infra") || key == "desktop.app_docker_manager" {
				words[key] = value
			}
		}
		page.MustEval(`(words)=>Object.assign(window.fixtureWords,words)`, words)
		if code == "de" || code == "en" {
			// At the default 360 px the four tabs fit without a scrollbar in German and English.
			page.MustEval(`()=>document.querySelector('[data-node="fixture-node-0003"]').click()`)
			page.MustWait(`()=>!!document.querySelector('[data-inspector-tabs]')`)
			if !page.MustEval(`()=>{const s=document.querySelector('[data-inspector-tabs]');return s.scrollWidth<=s.clientWidth+1&&getComputedStyle(s).scrollbarWidth==='none'}`).Bool() {
				t.Fatalf("%s: the inspector tab strip overflows at the default width or still shows a scrollbar", code)
			}
		}
		for _, asset := range assets {
			page.MustEval(`(id)=>document.querySelector('[data-node="'+id+'"]').click()`, asset.id)
			if asset.app != "" {
				page.MustWait(`(app)=>document.querySelector('[data-inspector] [data-action="open-first-app"]')?.dataset.openApp===app`, asset.app)
			} else {
				page.MustWait(`()=>!!document.querySelector('[data-inspector] [data-action="edit-details"]')`)
			}
			var got struct {
				Missing, FitsHeight, FitsWidth, TextInside, InsideColumn bool
				Label, Aria                                              string
				Lines, InspectorWidth                                    int
			}
			if err := json.Unmarshal([]byte(page.MustEval(`()=>infraHeaderAction()`).Str()), &got); err != nil {
				t.Fatal(err)
			}
			if got.Missing || !got.FitsHeight || !got.FitsWidth || !got.TextInside || !got.InsideColumn || got.Label == "" || got.InspectorWidth != 360 {
				t.Fatalf("%s, %s: the header action %q does not sit inside its box at the default inspector width: %+v", code, asset.id, got.Label, got)
			}
			checked++
			if got.Lines > 1 {
				t.Fatalf("%s, %s: the header action %q wraps to %d lines; it must stay on one line", code, asset.id, got.Label, got.Lines)
			}
			if asset.app != "" {
				key := "desktop.infra_app_" + strings.ReplaceAll(asset.app, "-", "_")
				if asset.app == "docker-manager" {
					key = "desktop.app_docker_manager"
				}
				short := words[key].(string)
				full := strings.ReplaceAll(words["desktop.infra_open_in_app"].(string), "{app}", short)
				if got.Label != short || got.Aria != full {
					t.Fatalf("%s, %s: the header action reads %q with aria-label %q; want the short label %q and the full sentence %q", code, asset.id, got.Label, got.Aria, short, full)
				}
			}
		}
	}
	t.Logf("%d header actions fit their box on one line", checked)
	requireInfraBrowserClean(t, page)
}

// TestDesktopInfraHeaderActionTouchSizeBrowser keeps the header action at the 44 px touch size of every Infra button: the
// header rule is more specific than the generic coarse-pointer rule, so it has to restate that size.
func TestDesktopInfraHeaderActionTouchSizeBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	fixture := newInfraAppBrowserFixture()
	fixture.world(25)
	for _, node := range fixture.nodes {
		if node["id"] == "fixture-node-0003" {
			node["app_links"] = []any{map[string]any{"app": "quick-connect", "target_id": "target-quick-connect"}}
		}
	}
	page := infraBrowserPageWithFixture(t, fixture)
	defer page.Close()
	page.MustSetViewport(1920, 1200, 1, false)
	points := 5
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true, MaxTouchPoints: &points}).Call(page); err != nil {
		t.Fatal(err)
	}
	if !page.MustEval(`()=>matchMedia('(pointer: coarse)').matches`).Bool() {
		t.Fatal("touch emulation did not switch the primary pointer to coarse")
	}
	openInfraBrowserApp(page)
	page.MustWait(`()=>document.querySelectorAll('[data-nodes] [data-node]').length>0`)
	page.MustEval(`()=>{const win=document.querySelector('.vd-window[data-app-id="infra"]');win.classList.remove('maximized','vd-mobile-forced-maximized');win.style.right='auto';win.style.width='1500px';win.style.height='900px';win.style.left='210px';win.style.top='70px';}`)
	page.MustWait(`()=>document.querySelector('.infra-app').clientWidth>1000`)
	// Edit (an asset without an app link) and the primary open action (an asset with one) are both header actions.
	for _, asset := range []struct{ id, action string }{{"fixture-node-0010", "edit-details"}, {"fixture-node-0003", "open-first-app"}} {
		page.MustEval(`(id)=>document.querySelector('[data-node="'+id+'"]').click()`, asset.id)
		page.MustWait(`(action)=>!!document.querySelector('[data-inspector] .infra-head-cta [data-action="'+action+'"]')`, asset.action)
		if got := page.MustEval(`(action)=>document.querySelector('[data-inspector] .infra-head-cta [data-action="'+action+'"]').getBoundingClientRect().height`, asset.action).Num(); got < 43.5 {
			t.Fatalf("on a touch screen the header action %s is %.1f px high; want at least 44", asset.action, got)
		}
	}
	requireInfraBrowserClean(t, page)
}
