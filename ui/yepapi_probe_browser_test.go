package ui

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestYepAPIReadOnlyProbeBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := browser.MustPage(configRefreshFixtureOrigin(t, "de", false) + "/config#yepapi").Timeout(30 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `()=>typeof renderYepAPISection==='function' && !!document.querySelector('[data-path="yepapi.enabled"]')`)
	page.MustEval(`async()=>{providersCache=[];configData.providers=[];configData.yepapi={enabled:true,provider:''};AuraConfigState.init(configData);await renderYepAPISection(null);window.__probeRequests=[];window.fetch=async(url,opts)=>{window.__probeRequests.push({url,method:opts?.method,body:JSON.parse(opts?.body||'{}')});return new Response(JSON.stringify({status:'ok',billable:false,authentication_verified:false}),{status:200,headers:{'Content-Type':'application/json'}})}}`)
	if !page.MustEval(`()=>{const button=document.querySelector('#yepapi-test-btn'),reason=document.querySelector('#yepapi-test-btn-reason'),provider=document.querySelector('[data-path="yepapi.provider"]');return button?.dataset.configActionLocked==='true'&&reason?.textContent.includes(t('config.yepapi.provider_label'))&&reason?.getAttribute('role')==='link'&&reason.dataset.focusTarget===provider?.id}`).Bool() {
		t.Fatal("an empty provider must lock the probe, name the provider field and link to it")
	}
	page.MustElement("#yepapi-test-btn-reason").MustClick()
	if !page.MustEval(`()=>document.activeElement===document.querySelector('[data-path="yepapi.provider"]')`).Bool() {
		t.Fatal("the missing-provider reason must focus the provider selector")
	}
	page.MustElement("#yepapi-test-btn").MustClick()
	if !page.MustEval(`()=>!window.__probeRequests.some(request=>request.url==='/api/yepapi/test')`).Bool() {
		details := page.MustEval(`()=>JSON.stringify({requests:window.__probeRequests.filter(request=>request.url==='/api/yepapi/test'),provider:AuraConfigState.get('yepapi.provider'),locked:document.querySelector('#yepapi-test-btn').dataset.configActionLocked})`).String()
		t.Fatalf("probe sent a request without a provider: %s", details)
	}
	page.MustEval(`async()=>{providersCache=[{id:'probe',name:'Probe',type:'yepapi'}];configData.providers=providersCache;configData.yepapi={enabled:true,provider:'probe'};AuraConfigState.init(configData);await renderYepAPISection(null);window.__probeRequests=[]}`)
	page.MustElement("#yepapi-test-btn").MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('#yepapi-test-result').dataset.state==='success'`)
	if !page.MustEval(`()=>{const requests=window.__probeRequests.filter(request=>request.url==='/api/yepapi/test');return requests.length===1 && requests[0].method==='POST' && requests[0].body.draft.yepapi.provider==='probe' && document.querySelector('#yepapi-test-result').textContent.includes('nicht geprüft') && !document.querySelector('#yepapi-test-btn').disabled}`).Bool() {
		details := page.MustEval(`()=>JSON.stringify({requests:window.__probeRequests.filter(request=>request.url==='/api/yepapi/test'),result:document.querySelector('#yepapi-test-result').textContent,button:{disabled:document.querySelector('#yepapi-test-btn').disabled,locked:document.querySelector('#yepapi-test-btn').dataset.configActionLocked}})`).String()
		t.Fatalf("probe method, result semantics or completion state is wrong: %s", details)
	}
	for _, width := range []int{390, 1440} {
		for _, theme := range []string{"dark", "light"} {
			page.MustSetViewport(width, 900, 1, width == 390)
			page.MustEval(`theme=>{document.documentElement.dataset.theme=theme;document.body.dataset.theme=theme}`, theme)
			page.MustElement("#yepapi-test-btn").MustScrollIntoView()
			page.MustEval(`()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`)
			if !page.MustEval(`()=>{const c=document.getElementById('content');return c.scrollWidth<=c.clientWidth+1}`).Bool() {
				t.Fatal("probe controls overflow")
			}
			if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
				if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("yepapi-probe-%s-%d.png", theme, width)), page.MustScreenshot(), 0600); err != nil {
					t.Fatal(err)
				}
			}
		}
	}
}
