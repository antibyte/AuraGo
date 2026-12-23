package ui

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

// Real app assets, entirely local network, media and telephony fixtures.
func TestDesktopFritzDeluxeBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowserWith(t, nil)
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<!doctype html><meta charset="UTF-8"><link rel="stylesheet" href="/css/desktop-app-fritz-deluxe.css">
 <style>body{margin:0}#app{height:100vh}</style><div id="app"></div>
 <script src="/js/desktop/apps/fritz-tv.js"></script><script src="/js/desktop/apps/fritz-deluxe.js"></script>
 <script>
 const tMap=`+readDesktopAssetText(t, "lang/desktop/de.json")+`;
 let connected=false, guest=false, dialed='',changes=0,boxCalls=0;
 const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 window.AuraTeeVeeCatalog={fetchCatalog:async()=>({entries:[{name:'Web TV',id:'local',country:'DE',url:'/fixture.mp4',favoriteKey:'web:1'}]})};
 const reply=(obj)=>new Response(JSON.stringify({revision:'test',...obj}),{status:200});
 window.fetch=async(path,opts)=>{
 const k=path.split('?')[0].split('/').pop();
 if(k==='connect')connected=true;
 if(k==='sessions')return new Response(JSON.stringify({error:'busy'}),{status:429});
 if(k==='action'){const body=JSON.parse(opts.body);if(body.Action==='wifi'||body.action==='wifi'){guest=true;changes++;}
    if(body.action==='dial'&&body.confirmed&&body.target==='DECT 1'&&body.value==='012345') boxCalls++;}
 return reply({
 status:{connected,host:'fritz.box',web:'http://fritz.box',authenticated:true,reuse:true,provider:'Test ASR'},
 capabilities:{model:'FRITZ!Box 6591 Cable',version:'8.20',web:'http://fritz.box',services:{'X_AVM-DE_TAM':{MarkMessage:true},'X_AVM-DE_Media':{GetInfo:true},'X_VoIP':{'X_AVM-DE_DialNumber':true}}},
 internet:{status:{connected:true},link:{access_type:'Cable',max_downstream_bps:1000000000,max_upstream_bps:50000000},monitor:{downstream_bytes_per_s:[1,3,7,6,9,13,9,6,11,8,7,9,10].map(n=>n*1e6),upstream_bytes_per_s:[3,2,1,2,3,5,4,2,3,2,1,4,3].map(n=>n*2e5)}},
 wlan:{radios:[
   {ID:'1',Name:'Heimnetz',Kind:'normal',Band:'2400',Channel:1,Encryption:'11iandWPA3',Enabled:true,Switchable:true},
   {ID:'2',Name:'Heimnetz 5',Kind:'normal',Band:'5000',Channel:112,Encryption:'11iandWPA3',Enabled:true,Switchable:true},
   {ID:'3',Name:'Gäste',Kind:'guest',Channel:1,Encryption:'11i',Enabled:guest,Switchable:true}]},
 network:{hosts:[{name:'Test',active:true}],mesh:[
   {device_name:'Box',mesh_role:'master',node_interfaces:[{uid:'one',node_links:[{node_interface_1_uid:'one',node_interface_2_uid:'two'}]}]},
   {device_name:'Repeater',node_interfaces:[{uid:'two'}]}]},
 calls:{device:'DECT 1',calls:[{type:'3',called:'012345',number:'999'}]},
 contacts:{books:{0:[{name:'Ada <img onerror=alert()>',numbers:['012345']}]}},
 mailboxes:{boxes:[{Index:2,Name:'Büro',Active:true,Messages:[{ID:'test',Name:'Lea Müller',Date:'23.12.26 14:32',Duration:'00:28',Number:'012345',Text:'Der Termin passt. Rufst Du mich noch kurz zurück?'}]}]},
 channels:{channels:[{id:'one',name:'Kabel <b>HD</b>'}]}
 }[k]||{});
 };
 FritzDeluxeApp.render(document.querySelector('#app'),'one',{esc,t:k=>tMap[k]||k,openApp:(app,c)=>{dialed=app+':'+c.dial}});
 </script>`)
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	page := browser.MustPage(server.URL + "/fixture").Timeout(60 * time.Second)
	defer page.Close()
	page.MustSetViewport(1090, 710, 1, false)
	page.MustWaitLoad()
	shoot := func(name string) {
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			if e := os.MkdirAll(dir, 0755); e != nil {
				t.Fatal(e)
			}
			if e := os.WriteFile(filepath.Join(dir, "fritz-deluxe-"+name+".png"), page.MustScreenshot(), 0644); e != nil {
				t.Fatal(e)
			}
		}
	}
	waitForJSBool(t, page, `()=>!!document.querySelector('[data-login]')`)
	shoot("setup")
	page.MustElement("[data-login] button").MustClick()
	waitForJSBool(t, page, `()=>!!document.querySelector('[data-monitor]') && !!document.querySelector('main [data-do=callback]')`)
	shoot("overview")
	page.MustElement("[data-do=callback]").MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('dialog').open`)
	if !page.MustEval(`()=>dialed==='' && !document.querySelector('input[value=box]').disabled`).Bool() {
		t.Fatal("callback bypassed choices")
	}
	page.MustElement("dialog .fdx-primary").MustClick()
	waitForJSBool(t, page, `()=>dialed==='sip-phone:012345'`)
	for i, area := range []string{"mail", "contacts", "calls"} {
		if i == 0 {
			page.MustElement("nav [data-value=phone]").MustClick()
		}
		waitForJSBool(t, page, `()=>!!document.querySelector('main .fdx-tools [data-value=calls]')`)
		page.MustEval(`area=>document.querySelector('main .fdx-tools [data-value='+area+']').click()`, area)
		waitForJSBool(t, page, fmt.Sprintf(`()=>!!document.querySelector('main .fdx-tools [data-value=%s].fdx-primary')`, area))
		page.MustElement("main [data-do=callback]").MustClick()
		waitForJSBool(t, page, `()=>document.querySelector('dialog').open`)
		if !page.MustEval(`()=>!document.querySelector('main article img') && document.querySelector('dialog h2').textContent==='012345'`).Bool() {
			t.Fatalf("invalid callback target in %s", area)
		}
		page.MustEval(`()=>{dialed=''}`)
		page.MustElement("dialog .fdx-primary").MustClick()
		waitForJSBool(t, page, `()=>dialed==='sip-phone:012345'`)
		page.MustElement("main [data-do=callback]").MustClick()
		waitForJSBool(t, page, `()=>document.querySelector('dialog').open`)
		page.MustElement("dialog input[value=box]").MustClick()
		if n := page.MustEval(`()=>boxCalls`).Int(); n != i {
			t.Fatal("router called before confirmation")
		}
		page.MustElement("dialog .fdx-primary").MustClick()
		waitForJSBool(t, page, fmt.Sprintf(`()=>boxCalls===%d && !document.querySelector('.fdx[aria-busy]') && !!document.querySelector('main [data-do=callback]')`, i+1))
	}
	page.MustElement("nav [data-value=network]").MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('.fdx-map ul li')?.textContent.includes('Repeater')`)
	page.MustElement("nav [data-value=wlan]").MustClick()
	waitForJSBool(t, page, `()=>{
	    const labels=[...document.querySelectorAll('main .fdx-line b')].map(el=>el.textContent);
	    return labels.filter(s=>s==='WPA2 + WPA3 (Übergangsmodus)').length===2 &&
	        labels.includes('WPA2') && !document.querySelector('main').textContent.includes('11i');
	}`)
	shoot("wlan")
	page.MustSetViewport(360, 780, 1, false)
	if !page.MustEval(`()=>[...document.querySelectorAll('main,main .fdx-line')].every(el=>el.scrollWidth<=el.clientWidth+1)`).Bool() {
		t.Fatal("wireless security label overflows the narrow view")
	}
	page.MustSetViewport(1090, 710, 1, false)
	page.MustElement("nav [data-value=overview]").MustClick()
	page.MustElement("main [data-value=guest]").MustClick()
	page.MustElement(".fdx-toggle").MustClick()
	page.MustElement("dialog .fdx-primary").MustClick()
	waitForJSBool(t, page, `()=>changes===1 && !!document.querySelector('.fdx-toggle.is-on')`)
	page.MustElement("[data-do=layout]").MustClick()
	waitForJSBool(t, page, `()=>!!document.querySelector('.fdx-classic main .fdx-grid')`)
	shoot("classic")
	page.MustElement("[data-do=layout]").MustClick()
	waitForJSBool(t, page, `()=>!!document.querySelector('[data-monitor]')`)
	for _, width := range []int{990, 690, 360} {
		page.MustSetViewport(width, 780, 1, false)
		if !page.MustEval(`()=>['.fdx header','.fdx main'].every(s=>{const el=document.querySelector(s);return el.scrollWidth<=el.clientWidth+1})`).Bool() {
			t.Fatalf("overflow at %d", width)
		}
		shoot(fmt.Sprint(width))
	}
	page.MustEval(`()=>document.querySelector('main [data-value=tv]').click()`)
	waitForJSBool(t, page, `()=>document.querySelector('[data-do=watch]')?.textContent.includes('<b>HD</b>')`)
	page.MustElement("[data-do=watch]").MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('.fdx-notice')?.textContent===tMap['desktop.fdx_cable_error']`)
	page.MustElement("[data-do=favorite]").MustClick()
	page.MustElement("[data-value=online]").MustClick()
	waitForJSBool(t, page, `()=>document.querySelector('[data-do=watch]')?.textContent.includes('Web TV')`)
	page.MustEval(`()=>FritzDeluxeApp.dispose('one')`)
	if page.MustHas(".fdx") {
		t.Fatal("window not released")
	}
}

// Verify the real shell routing, lazy dependencies and lifecycle. The cable
// transport is simulated, but both players decode an actual local HLS segment.
func TestDesktopFritzDeluxeShellBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	html := readDesktopAssetText(t, "desktop.html")
	html = regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(html, "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	shell := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	cut := strings.LastIndex(shell, "    ensureDesktopRadialMenuAnchor();")
	if cut < 0 {
		t.Fatal("desktop startup missing")
	}
	shell = shell[:cut] + `window.fdTest={state,openApp,closeWindow,minimizeWindow,focusWindow,loadIconManifest};})();`
	html = strings.Replace(html, "</body>", `<script src="/js/desktop/core/module-loader.js"></script><script src="/shell.js"></script><script>
	window.loadErrors=[];
	window.addEventListener('securitypolicyviolation', e=>loadErrors.push(e.violatedDirective));
	window.addEventListener('error', e=>loadErrors.push(e.message));
	window.addEventListener('unhandledrejection', e=>loadErrors.push(String(e.reason)));
	const nativeFetch=window.fetch.bind(window);
	let opened=0,stopped=0,holdTuning=false,waiting=false,aborted=0;
	const attempts=[];
	let allowCaps,allowNetwork,networkRequests=0;
	const capsGate=new Promise(resolve=>{allowCaps=resolve});
	const networkGate=new Promise(resolve=>{allowNetwork=resolve});
	window.fetch=async (url,options)=>{
	    const path=String(url).split('?')[0];
	    if(path.includes('iptv-org.github.io')){
	        const catalog={'streams.json':[{channel:'Local.de',url:'https://tv.example.invalid/hls/master.m3u8'}],
	            'channels.json':[{id:'Local.de',name:'Test Web TV',country:'DE',languages:['deu']}]};
	        return new Response(JSON.stringify(catalog[path.split('/').pop()]||[]));
	    }
	    if(path.startsWith('/api/desktop/fritz-deluxe/')){
	        const k=path.split('/').pop();
	        if(k==='capabilities')await capsGate;
	        if(k==='network' && String(url).includes('summary=1')){networkRequests++;await networkGate}
	        if(options?.method==='DELETE')stopped++;
	        if(k==='sessions'){
	            if(holdTuning){
	                waiting=true;
	                return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>{
	                    aborted++; waiting=false;
	                    reject(new DOMException('Stopped','AbortError'));
	                },{once:true}));
	            }
	            opened++;
	            attempts.push([JSON.parse(options.body).convert,stopped]);
	        }
	        const data={status:{connected:true},capabilities:{model:'FRITZ!Box 6591 Cable',version:'8.20',web:'http://fritz.box',services:{'X_AVM-DE_Media':{GetInfo:true}}},
	          wlan:{radios:[{Kind:'normal',Enabled:true}]},internet:{status:{connected:true}},network:{active_hosts:23},mailboxes:{boxes:[]},
	          channels:{channels:[{id:'one',name:'Test HD'}]},sessions:{url:'/cable/index.m3u8',id:'lease'}};
	        return new Response(JSON.stringify(data[k]||{}));
	    }
	    if(path.startsWith('/api/'))return new Response('{}');
	    return nativeFetch(url,options);
	};
	(async()=>{
	    const words=await (await nativeFetch('/lang/desktop/de.json')).json();
	    window.i18n={t:key=>words[key]||key,getLanguage:()=> 'de'};
	    window.t=key=>words[key]||key;
	    fdTest.state.bootstrap={enabled:true,builtin_apps:[{id:'fritz-deluxe',name:'Fritz Deluxe',icon:'fritz-deluxe'},{id:'teevee',name:'TeeVee',icon:'teevee'}],apps:[],widgets:[],shortcuts:[],desktop_files:[],settings:{'appearance.theme':'standard','windows.restore_session':false}};
	    document.body.dataset.theme='standard';document.body.dataset.animations='false';
	    document.getElementById('vd-disabled').hidden=true;
	    await fdTest.loadIconManifest();
	    document.addEventListener('playing',ev=>{if(ev.target.tagName==='VIDEO')ev.target.loop=true;},true);
	    fdTest.openApp('fritz-deluxe');
	})();
	</script></body>`, 1)
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/shell.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, shell)
	})
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Content-Security-Policy", "connect-src 'self' blob:")
		fmt.Fprint(w, html)
	})
	mux.HandleFunc("/api/desktop/teevee/stream", func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Query().Get("url") {
		case "https://tv.example.invalid/hls/master.m3u8":
			w.Header().Set("Content-Type", "application/vnd.apple.mpegurl")
			fmt.Fprint(w, "#EXTM3U\n#EXT-X-TARGETDURATION:3\n#EXTINF:3.0,\n/api/desktop/teevee/stream?url=https%3A%2F%2Fcdn.example.invalid%2Fsegment.ts\n#EXT-X-ENDLIST\n")
		case "https://cdn.example.invalid/segment.ts":
			w.Header().Set("Content-Type", "video/mp2t")
			http.ServeFile(w, r, "testdata/teevee-test.ts")
		default:
			t.Errorf("unexpected proxy target %q", r.URL.Query().Get("url"))
			http.NotFound(w, r)
		}
	})
	mux.HandleFunc("/cable/index.m3u8", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/vnd.apple.mpegurl")
		fmt.Fprint(w, "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:3\n#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:3.0,\nsegment.ts\n#EXT-X-ENDLIST\n")
	})
	mux.HandleFunc("/cable/segment.ts", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "video/mp2t")
		http.ServeFile(w, r, "testdata/teevee-test.ts")
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	p := newSmokeBrowser(t).MustPage().Timeout(90 * time.Second)
	defer p.Close()
	p.MustSetViewport(1600, 970, 1, false)
	p.MustNavigate(srv.URL + "/fixture")
	p.MustWaitLoad()
	defer func() {
		if t.Failed() {
			t.Log(p.MustEval(`()=>JSON.stringify([window.loadErrors,document.body.innerText.slice(-400)])`).Str())
		}
	}()
	waitForJSBool(t, p, `()=>!!document.querySelector('.fdx [data-monitor]')`)
	// No timing thresholds. Keep the router blocked until both layouts can
	// be used, then hold the device count while unrelated cards finish.
	p.MustElement(".fdx [data-do=layout]").MustClick()
	waitForJSBool(t, p, `()=>!!document.querySelector('.fdx-classic main [data-value=network]')`)
	p.MustEval(`()=>allowCaps()`)
	waitForJSBool(t, p, `()=>networkRequests===1 &&
	    document.querySelector('.fdx main [data-value=wlan] b')?.textContent==='An' &&
	    document.querySelector('.fdx main [data-value=internet] b')?.textContent==='Online'`)
	if !p.MustEval(`()=>document.querySelector('.fdx main [data-value=network] b').textContent==='…' &&
	    !window.Hls && !window.AuraTeeVeeCatalog && !window.AuraTeeVeePlayback`).Bool() {
		t.Fatal("pending host count or deferred TV startup was lost")
	}
	p.MustElement(".fdx [data-do=layout]").MustClick()
	p.MustEval(`()=>{document.querySelector('.fdx main [data-value=guest]').focus();allowNetwork()}`)
	waitForJSBool(t, p, `()=>document.querySelector('.fdx main [data-value=network] small')?.textContent==='23'`)
	if !p.MustEval(`()=>networkRequests===1 && document.activeElement.dataset.value==='guest'`).Bool() {
		t.Fatal("a late response changed focus or layout switching restarted the request")
	}
	shoot := func(name string) {
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			if err := os.MkdirAll(dir, 0755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(dir, "fritz-deluxe-"+name+".png"), p.MustScreenshot(), 0644); err != nil {
				t.Fatal(err)
			}
		}
	}
	shoot("shell")
	p.MustElement(".fdx main [data-value=tv]").MustClick()
	p.MustElement(".fdx [data-value=online]").MustClick()
	waitForJSBool(t, p, `()=>document.querySelector('.fdx [data-do=watch]')?.textContent.includes('Test Web TV')`)
	p.MustElement(".fdx [data-do=watch]").MustClick()
	waitForJSBool(t, p, `()=>document.querySelector('.fdx video')?.currentTime>0`)
	if !p.MustEval(`()=>opened===0 && stopped===0`).Bool() {
		t.Fatal("Internet TV opened a cable tuner")
	}
	if !p.MustEval(`()=>!loadErrors.length`).Bool() {
		t.Fatal("Internet TV must use the same-origin proxy on its first HLS request")
	}
	p.MustElement(".fdx [data-do=stop]").MustClick()
	p.MustElement(".fdx [data-value=cable]").MustClick()
	waitForJSBool(t, p, `()=>document.querySelector('.fdx [data-do=watch]')?.textContent.includes('Test HD')`)
	p.MustEval(`()=>{holdTuning=true}`)
	p.MustElement(".fdx [data-do=watch]").MustClick()
	waitForJSBool(t, p, `()=>waiting`)
	p.MustElement(".fdx [data-do=stop]").MustClick()
	waitForJSBool(t, p, `()=>aborted===1 && !waiting && stopped===0`)
	p.MustEval(`()=>{holdTuning=false}`)
	p.MustElement(".fdx [data-do=watch]").MustClick()
	waitForJSBool(t, p, `()=>document.querySelector('.fdx video')?.currentTime>0`)
	shoot("tv")
	// Simulate a broadcast which Chrome cannot decode without conversion.
	p.MustEval(`()=>{
	    const v=document.querySelector('.fdx video');
	    Object.defineProperty(v,'error',{configurable:true,value:{code:3}});
	    v.dispatchEvent(new Event('error'));
	    delete v.error;
	}`)
	waitForJSBool(t, p, `()=>opened===2 && document.querySelector('.fdx video')?.currentTime>0`)
	if !p.MustEval(`()=>JSON.stringify(attempts)==='[[false,0],[true,1]]'`).Bool() {
		t.Fatal("HD retry must release the original session before conversion")
	}
	p.MustElement(".fdx [data-do=teevee]").MustClick()
	waitForJSBool(t, p, `()=>document.querySelector('[data-app-id=teevee] video')?.currentTime>0 && !document.querySelector('.fdx video').getAttribute('src')`)
	if !p.MustEval(`()=>opened===2 && stopped===1`).Bool() {
		t.Fatal("handoff opened another tuner or released the original")
	}
	waitForJSBool(t, p, `()=>document.querySelector('[data-filter=dvbc] img')?.complete`)
	if !p.MustEval(`()=>document.querySelector('[data-filter=dvbc] img').naturalWidth>0`).Bool() {
		t.Fatal("DVB-C filter icon failed to load")
	}
	p.MustElement("[data-filter=all]").MustClick()
	p.MustElementR("[data-channel-play]", "Test Web TV").MustClick()
	waitForJSBool(t, p, `()=>stopped===2 && document.querySelector('[data-app-id=teevee] video')?.currentTime>0`)
	if !p.MustEval(`()=>opened===2 && !loadErrors.length`).Bool() {
		t.Fatal("TeeVee issued a blocked request or opened an extra tuner")
	}
	p.MustEval(`()=>{holdTuning=true}`)
	p.MustElementR("[data-channel-play]", "Test HD").MustClick()
	waitForJSBool(t, p, `()=>waiting`)
	p.MustEval(`()=>[...fdTest.state.windows.keys()].forEach(id=>fdTest.closeWindow(id))`)
	waitForJSBool(t, p, `()=>aborted===2 && !waiting && stopped===2 && !document.querySelector('.fdx') && !loadErrors.length`)
}
