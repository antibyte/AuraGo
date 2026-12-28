package ui

import (
	"testing"
	"time"
)

func TestConfigLocalProbeFeedbackBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := browser.MustPage(configRefreshFixtureOrigin(t, "de", false) + "/config#overview").Timeout(45 * time.Second)
	defer page.MustClose()
	page.MustWaitLoad()
	waitForJSBool(t, page, `() => !!document.querySelector('.pw-overview-card')`)
	page.MustSetViewport(390, 844, 1, true)
	page.MustEval(`async () => {
        const original=window.fetch;
        window.probeCalls=[];
        window.fetch=(url,options={})=>{
            const code={
                '/api/obsidian/status':'obsidian_tls',
                '/api/obsidian/test':'obsidian_offline',
                '/api/3d-printers/test':'printer_unreachable'
            }[String(url)];
            if (!code && options.method !== 'PUT') return original(url,options);
            probeCalls.push([String(url),options.method||'GET']);
            return Promise.resolve(new Response(JSON.stringify({code, status:'error', message:'diagnostic text'}),{
                status:code==='printer_unreachable'?200:502,headers:{'Content-Type':'application/json'}
            }));
        };
        configData.obsidian={enabled:true,host:'localhost',port:27124,api_key:'•'.repeat(8)};
        configData.three_d_printers={enabled:true,elegoo_centauri_carbon:{enabled:true,printers:[{id:'fixture',url:'ws://example.invalid/websocket'}]}};
        AuraConfigState.init(configData);
        await selectSection('obsidian');
        resetDirtySnapshot();
    }`)
	waitForJSBool(t, page, `()=>probeCalls.length>0 && document.querySelector('#obsidian-status-banner').textContent.includes('Zertifikat')`)
	waitForJSBool(t, page, `()=>document.querySelector('#obsidian-test-btn').dataset.configActionLocked === 'false'`)
	page.MustElement("#obsidian-test-btn").MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('#obsidian-test-result').textContent.includes('Local REST API')`)
	page.MustEval(`async ()=>{resetDirtySnapshot(); await selectSection('three_d_printers'); resetDirtySnapshot()}`)
	page.MustElement("#three-d-printer-test-elegoo-0").MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('#three-d-printer-test-result-elegoo-0').textContent.includes('Netzwerk')`)
	if !page.MustEval(`()=>probeCalls.map(c=>c[1]).join(',')==='GET,POST,POST'
        && !document.getElementById('content').innerText.includes('diagnostic text')
        && document.documentElement.scrollWidth <= innerWidth+1`).Bool() {
		t.Error("expected translated diagnostics without a save or page overflow")
	}
}
