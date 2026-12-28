package ui

import (
	"testing"
	"time"
)

func TestCYDLongDeviceURLKeepsActionsInViewportBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOrigin(t, "en", false) + "/config#overview").Timeout(60 * time.Second)
	defer func() {
		page.MustEval(`()=>window.removeEventListener('beforeunload',handleConfigBeforeUnload)`)
		page.MustClose()
	}()
	waitForJSBool(t, page, `()=>!!document.querySelector('.pw-overview-card')`)
	page.MustEval(`()=>{
        const original=window.fetch;
        window.fetch=(url,options={})=>{
            const path=String(url);
            const json=body=>Promise.resolve(new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}}));
            if(path==='/api/cyd/status')return json({enabled:true,devices:[],device_url:'https://display.example.invalid/api/device/very-long-unbroken-route/with-a-synthetic-token-placeholder/0123456789abcdef0123456789abcdef'});
            if(path==='/api/cyd/firmware/status')return json({provision_offset:2031616,variants:[{id:'cyd',available:true,version:'0.2.1',parts:[]},{id:'cyd2usb',available:true,version:'0.2.1',parts:[]}]});
            return original(url,options);
        };
    }`)
	page.MustEval(`async()=>{await selectSection('cyd',{scrollBehavior:'auto'});}`)
	waitForJSBool(t, page, `()=>document.getElementById('cyd-device-url')?.textContent.includes('very-long-unbroken-route')`)
	for _, width := range []int{320, 350, 390, 430, 450} {
		page.MustSetViewport(width, 844, 1, false)
		page.MustEval(`()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
		result := page.MustEval(`()=>{
            const code=document.getElementById('cyd-device-url');
            const rect=element=>{const r=element?.getBoundingClientRect();return r?{left:r.left,right:r.right,width:r.width,bottom:r.bottom}:null;};
            const buttons=['cyd-flash-btn','cyd-copy-url-btn','cyd-create-token-btn','cyd-test-btn'].map(id=>({id,...rect(document.getElementById(id))}));
            return JSON.stringify({viewport:innerWidth,page:document.documentElement.scrollWidth,code:rect(code),codeScroll:code?.scrollWidth||0,codeClient:code?.clientWidth||0,buttons});
        }`).String()
		if !page.MustEval(`()=>{
            const code=document.getElementById('cyd-device-url');
            const buttons=['cyd-flash-btn','cyd-copy-url-btn','cyd-create-token-btn','cyd-test-btn'].map(id=>document.getElementById(id));
            const codeRect=code?.getBoundingClientRect();
            return document.documentElement.scrollWidth<=innerWidth+1&&codeRect&&codeRect.left>=-1&&codeRect.right<=innerWidth+1&&code.scrollWidth<=code.clientWidth+1&&buttons.every(button=>{const r=button?.getBoundingClientRect();return r&&r.left>=-1&&r.right<=innerWidth+1;});
        }`).Bool() {
			t.Fatalf("CYD long URL or actions overflow at %dpx: %s", width, result)
		}
	}
}
