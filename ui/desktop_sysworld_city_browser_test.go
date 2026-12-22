package ui

import (
	"fmt"
	"image/png"
	"math"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/proto"
)

// cityLabelsClear fails when two shown district labels overlap or one sits under the header.
const cityLabelsClear = `()=>{
    const top=document.querySelector('.sw-top').getBoundingClientRect(),hit=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
    const pins=[...document.querySelectorAll('.sw-pin')].filter(p=>p.dataset.pin!=='off'&&!p.closest('[hidden]')).map(p=>p.getBoundingClientRect());
    pins.forEach((a,i)=>{if(hit(a,top))throw Error('District label under the header');pins.slice(i+1).forEach(b=>{if(hit(a,b))throw Error('District labels overlap');});});
}`

// cityPanelsApart fails when the exploration control, rail, inspector and fixed bars overlap.
const cityPanelsApart = `()=>{
    const q=s=>{const n=document.querySelector(s);return n&&!n.closest('[hidden]')&&getComputedStyle(n).display!=='none'?n.getBoundingClientRect():null;};
    const hit=(a,b)=>a&&b&&a.width&&b.width&&a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
    for(const [a,b] of [['.sw-world>summary','.sw-rail'],['.sw-world>summary','.sw-info'],['.sw-world>summary','.sw-top'],['.sw-world>summary','.sw-bottom'],['.sw-rail','.sw-info'],['.sw-info','.sw-bottom'],['.sw-rail','.sw-bottom']])
        if(hit(q(a),q(b)))throw Error(a+' overlaps '+b+' '+JSON.stringify({a:q(a),b:q(b)}));
}`

// assertRenderedCity fails when the central canvas area of a screenshot is a flat colour. A
// broken post-processing chain (for example NaN spreading through bloom) leaves the WebGL
// canvas uniformly dark while every JavaScript-level check still passes.
func assertRenderedCity(t *testing.T, path string) {
	t.Helper()
	file, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	img, err := png.Decode(file)
	if err != nil {
		t.Fatal(err)
	}
	bounds := img.Bounds()
	var sum, squares float64
	var count int
	for y := bounds.Min.Y + bounds.Dy()*3/10; y < bounds.Min.Y+bounds.Dy()*7/10; y += 3 {
		for x := bounds.Min.X + bounds.Dx()*3/10; x < bounds.Min.X+bounds.Dx()*7/10; x += 3 {
			r, g, b, _ := img.At(x, y).RGBA()
			luma := (0.2126*float64(r) + 0.7152*float64(g) + 0.0722*float64(b)) / 257
			sum += luma
			squares += luma * luma
			count++
		}
	}
	mean := sum / float64(count)
	deviation := math.Sqrt(math.Max(0, squares/float64(count)-mean*mean))
	if deviation < 12 {
		t.Fatalf("%s: city canvas looks blank (luma mean %.1f, deviation %.1f)", filepath.Base(path), mean, deviation)
	}
}

// Reuse the real Desktop shell/asset router, with bounded read-only data fixtures.
func verifySystemWorldCity(t *testing.T, page *rod.Page, dir string) {
	t.Helper()
	viewport := func(w, h int, dpr float64, touch bool) {
		page.MustSetViewport(w, h, dpr, touch)
		if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: touch}).Call(page); err != nil {
			t.Fatal(err)
		}
		page.MustEval(`async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))}`)
	}
	page.MustEval(`()=>{
        localStorage.setItem('aurago.desktop.sysworld.quality','high');
        localStorage.setItem('aurago.desktop.sysworld.sound','false');
        localStorage.removeItem('aurago.desktop.sysworld.volume');localStorage.removeItem('aurago.desktop.sysworld.channels');
        window.cityAudioContexts=[];window.cityOriginalAudio=window.AudioContext;
        window.AudioContext=class extends cityOriginalAudio{constructor(...args){super(...args);cityAudioContexts.push(this);}};
        window.cityIssueSeverity='warning';
        window.cityErrors=[];addEventListener('error',e=>cityErrors.push(e.message));
        addEventListener('unhandledrejection',e=>cityErrors.push(String(e.reason)));
        const cityConsoleError=console.error.bind(console);
        console.error=(...args)=>{const text=args.map(String).join(' ');if(/THREE|shader|WebGL/i.test(text))cityErrors.push(text.slice(0,900));cityConsoleError(...args);};
        window.cityNativeFetch=window.fetch;window.cityFailures=false;window.cityCalls={};
        window.cityHandlers=new Map();
        window.AuraSSE={on:(type,fn)=>{if(!cityHandlers.has(type))cityHandlers.set(type,new Set());cityHandlers.get(type).add(fn)},
            off:(type,fn)=>cityHandlers.get(type)?.delete(fn)};
        window.cityEmit=(type,data)=>{for(const fn of cityHandlers.get(type)||[])fn(data)};
        window.fetch=(url,opts={})=>{
            const path=String(url);cityCalls[path]=(cityCalls[path]||0)+1;
            if(path==='/api/desktop/system-world/voice'){
                if(opts.method!=='POST')throw Error('Voice must use protected POST');
                const rate=16000,length=rate*2,bytes=new ArrayBuffer(44+length*2),view=new DataView(bytes);
                const ascii=(at,text)=>{for(let i=0;i<text.length;i++)view.setUint8(at+i,text.charCodeAt(i));};
                ascii(0,'RIFF');view.setUint32(4,36+length*2,true);ascii(8,'WAVEfmt ');view.setUint32(16,16,true);
                view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);
                view.setUint16(32,2,true);view.setUint16(34,16,true);ascii(36,'data');view.setUint32(40,length*2,true);
                for(let i=0;i<length;i++)view.setInt16(44+i*2,Math.sin(i/rate*220*Math.PI*2)*16000*Math.min(1,i/500,(length-i)/500),true);
                return Promise.resolve(new Response(bytes,{headers:{'Content-Type':'audio/wav'}}));
            }
            if(path==='/api/desktop/system-world/memory-artifacts'){
                if(opts.method&&opts.method!=='GET')throw Error('Artifacts must use GET');
                if(opts.cache!=='no-store')throw Error('Artifacts must not be cached');
                if(window.cityArtifactsDown)return Promise.resolve(new Response('{}',{status:503}));
                return Promise.resolve(new Response(JSON.stringify({artifacts:['Andi bevorzugt kurze Antworten auf Deutsch.','Der Homelab-Cluster nutzt Proxmox mit drei Knoten und ZFS-Spiegel.','Nightly maintenance läuft um 03:00 Uhr.','MQTT-Broker: mosquitto auf Port 1883.','<script>alert(1)</script> Gedächtnis darf nie als Markup gelten.']}),{headers:{'Content-Type':'application/json'}}));
            }
            const fixtures={
                '/api/desktop/system-world/snapshot':{at:Date.now(),metrics:{cpu:12,ram:24,disk:38,uptime:60},entities:[{id:'mission:m1',kind:'mission',district:'missions',label:'Morning briefing',state:'running',at:Date.now(),actions:['cancel']}]},
                '/api/desktop/integrations/dashboard/overview':{agent:{model:'AuraGo Spark',provider:'Local',personality:'Thinker',context_window:32768,busy:false},missions:{total:12,running:2,queued:3},integrations:{home_assistant:true,docker:true,telegram:false,mqtt:true,meshcore:true,proxmox:true}},
                '/api/desktop/integrations/dashboard/memory':{vectordb_entries:4216,core_memory_facts:68,journal_entries:129,notes_count:48,chat_messages:1864},
                '/api/desktop/integrations/dashboard/activity':{coagents:[{id:'c1',name:'Research',status:'running',model:'Spark'}],cron_jobs:[{id:'cron1',name:'Nightly care',expr:'0 3 * * *'}]},
                '/api/desktop/integrations/missions/v2':{missions:[{id:'m1',name:'Morning briefing',status:'running',run_count:24,success_rate:.96},{id:'m2',name:'Library maintenance',status:'queued'}]},
                '/api/desktop/integrations/containers':[{id:'docker1',name:'Home Assistant',state:'running',image:'homeassistant:stable'}],
                '/api/desktop/integrations/daemons':[{id:'d1',name:'Indexer',status:'running',restarts:0}],
                '/api/desktop/integrations/dashboard/tool-stats':{top_tools:[{name:'web_search',count:152},{name:'read_file',count:84}]},
                '/api/desktop/integrations/budget':{spent:2.34},
                '/api/desktop/integrations/knowledge-graph/nodes?limit=300':{nodes:[{id:'n1',label:'AuraGo',type:'project',access_count:48},{id:'n2',label:'Andi',type:'person',access_count:129}]},
                '/api/desktop/integrations/knowledge-graph/edges?limit=500':{edges:[{source:'n1',target:'n2',relation:'maintained by'}]},
                '/api/desktop/integrations/operational-issues?status=open&limit=100':{items:cityIssueSeverity?[{id:'op1',title:'MQTT reconnect',severity:cityIssueSeverity,occurrences:2}]:[],total:cityIssueSeverity?1:0},
            };
            if(cityFailures&&path==='/api/desktop/integrations/dashboard/overview')return Promise.resolve(new Response('{}',{status:503}));
            if(path in fixtures)return Promise.resolve(new Response(JSON.stringify(fixtures[path]),{headers:{'Content-Type':'application/json'}}));
            return cityNativeFetch(url,opts);
        };
    }`)
	page.Timeout(45 * time.Second).MustEval(`async()=>{await fixtureOpen('system-world');window.cityId=aurora.state.activeWindowId;}`)
	page.Timeout(90 * time.Second).MustWait(`()=>!!(SysWorldApp.inspect(cityId)?.frames>4)`)
	page.MustEval(`()=>{
        if(SysWorldApp.inspect(cityId).entityCount<20)throw Error('Missing real-data entities');
        if(window.THREE)throw Error('City must not install legacy/global THREE');
        const app=document.querySelector('.sysworld');
        if(/sysworld\.city\./.test(app.innerText))throw Error('Untranslated city control');
        if(app.querySelector('.sw-message:not([hidden])'))throw Error('City asset load failed');
        const loading=app.querySelector('.sw-loading');
        if(!app.classList.contains('sw-ready'))throw Error('City canvas never revealed');
        if(!loading.classList.contains('sw-done')||loading.getAttribute('aria-valuenow')!=='100')throw Error('Loading card did not finish');
    }`)
	page.Timeout(45 * time.Second).MustWait(`()=>!!(SysWorldApp.inspect(cityId)?.life?.robots===5||SysWorldApp.inspect(cityId)?.life?.robotError)`)
	page.MustEval(`()=>{const state=SysWorldApp.inspect(cityId);if(state.life.robots!==5)throw Error('Five original robot models missing');if(state.sound.state!=='uninitialized')throw Error('Sound started without opt-in');
        const requests=Object.entries(cityCalls).filter(([url])=>url.includes('island/kit/robot-courier.lod1.glb'));if(requests.length!==1||requests[0][1]!==1)throw Error('Robot asset must load once: '+JSON.stringify(requests));}`)
	// The meshopt-compressed companion must decode in a real browser, keep its
	// named joints and load exactly once. A failed load would hide the walker.
	page.Timeout(30 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId)?.companion?.loaded===true`)
	page.MustEval(`()=>{const c=SysWorldApp.inspect(cityId).companion;
        if(c.failed||c.joints!==13)throw Error('Companion model or joints missing: '+JSON.stringify(c));
        const requests=Object.entries(cityCalls).filter(([url])=>url.includes('spot.glb'));
        if(requests.length!==1||requests[0][1]!==1)throw Error('Companion asset must load once');}`)
	page.Timeout(20 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId)?.artifacts?.source==='live'&&SysWorldApp.inspect(cityId)?.hologram?.artifacts===5`)
	// Surface detail: all six generated maps on high, patched kit materials and no failed map.
	page.Timeout(20 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId)?.surfaces?.textures===6`)
	page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId).surfaces;if(s.detail!==2||s.failures||s.materials<20||s.bytes<100000)throw Error('Surface detail inactive: '+JSON.stringify(s));}`)
	// Window interiors: kit v3 panes on the shared interior material, full level on high.
	page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId);if(!s.windows||s.windows.level!==2||s.windows.meshes<10||s.kitModels.v3<14)throw Error('Window interiors inactive: '+JSON.stringify({windows:s.windows,kits:s.kitModels}));}`)
	page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId);if(!s.lobbies||s.lobbies.level!==0||s.lobbies.shown.length)throw Error('Lobby interiors must not load at the overview: '+JSON.stringify(s.lobbies));}`)
	page.Timeout(30 * time.Second).MustWait(`()=>{const s=SysWorldApp.inspect(cityId);return !!s.harbour&&s.harbour.craft===5&&s.gulls.loaded;}`)
	page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId);if(s.furniture<300||s.nearHidden!==true||s.gulls.count!==12||s.harbour.buoys!==6||typeof s.atmosphere.wind!=='number'||s.particles.steam>60||s.particles.fireflies>200)throw Error('City life incomplete: '+JSON.stringify({f:s.furniture,n:s.nearHidden,h:s.harbour,g:s.gulls,p:s.particles,w:s.atmosphere.wind}));}`)
	page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId);const f=s.furnitureLod;if(!f||f.designs<5||f.pieces<280||f.near>f.far)throw Error('Furniture near and far sets missing at the overview: '+JSON.stringify(f));}`)
	page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId),dump=JSON.stringify(s);
        if(/Proxmox|alert\(1\)|Gedächtnis/.test(dump))throw Error('Diagnostics leak memory text');
        if(!(cityCalls['/api/desktop/system-world/memory-artifacts']>=1&&cityCalls['/api/desktop/system-world/memory-artifacts']<=2))throw Error('Artifact feed must poll once per interval');
        if(s.hologram.source!=='live'||s.atmosphere.stars<1000||s.atmosphere.post!==true||s.drones.drones!==6)throw Error('Hologram, atmosphere or drones inactive: '+dump);
        if(s.life.navigation.states.some(state=>state!=='cruise'&&state!=='turn'))throw Error('Unknown robot state');}`)
	if os.Getenv("AURAGO_SYSTEM_WORLD_JITTER") == "1" {
		// The headless browser reports "prefers-reduced-motion: reduce" and would
		// freeze the city. The measurement phase switches motion on over the real
		// control, so the sampled residents are the ones the user sees.
		page.MustEval(`()=>{const motion=document.querySelector('select[data-world-motion]');if(!motion)throw Error('Motion control missing');motion.value='on';motion.dispatchEvent(new Event('change'));document.querySelector('[data-sw-mode="orbit"]').click();}`)
		page.Timeout(10 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId)?.motion?.reduced===false`)
		t.Logf("motion: %s", page.MustEval(`()=>JSON.stringify({reduced:SysWorldApp.inspect(cityId).motion,media:matchMedia('(prefers-reduced-motion: reduce)').matches,animations:document.body.dataset.animations})`).Str())
		metrics := page.Timeout(120 * time.Second).MustEval(`async()=>{
            const samples=[];
            const end=Date.now()+30000;
            while(Date.now()<end){
                await new Promise(r=>setTimeout(r,100));
                const s=SysWorldApp.inspect(cityId);
                samples.push({t:Date.now(),visible:s.visible,reduced:s.motion?.reduced,frames:s.frames,
                    traffic:(s.traffic?.poses||[]).map(p=>[p.id,+p.x.toFixed(2),+p.z.toFixed(2),+p.heading.toFixed(3),+p.blocked.toFixed(2),p.obstruction||'']),
                    patrol:(s.life?.positions||[]).map(p=>[p[0],p[2]]),
                    residents:(s.experience?.society?.residents||[]).map(r=>[r.id,r.state,r.x,r.z,r.heading])});
            }
            return JSON.stringify(samples);
        }`).Str()
		if err := os.WriteFile(filepath.Join(dir, "jitter-samples.json"), []byte(metrics), 0o644); err != nil {
			t.Fatal(err)
		}
		t.Logf("jitter samples: %d bytes", len(metrics))
		return
	}
	if os.Getenv("AURAGO_SYSTEM_WORLD_AUDIO") == "1" {
		// The mix is measured on the master bus, so the numbers are the ones the
		// speakers would receive. Each channel is muted in turn to see what the
		// robot foley really contributes to the mix.
		citySoundButton(page)
		page.Timeout(10 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId)?.sound?.state==='running'`)
		// The headless browser reports "prefers-reduced-motion: reduce" and would
		// freeze the city. A frozen city has no footfalls, so the robot foley would
		// have nothing to play.
		page.MustEval(`()=>{const motion=document.querySelector('select[data-world-motion]');if(!motion)throw Error('Motion control missing');motion.value='on';motion.dispatchEvent(new Event('change'));document.querySelector('[data-sw-mode="orbit"]').click();}`)
		page.Timeout(10 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId)?.motion?.reduced===false`)
		page.Timeout(10 * time.Second).MustWait(`()=>!SysWorldApp.inspect(cityId).flying`)
		measure := func(label string) string {
			return page.Timeout(30 * time.Second).MustEval(`async()=>{
                const samples=[];
                const end=Date.now()+4000;
                while(Date.now()<end){await new Promise(requestAnimationFrame);samples.push(SysWorldApp.inspect(cityId).sound.rms);}
                const sorted=[...samples].sort((a,b)=>a-b);
                const f=SysWorldApp.inspect(cityId).sound.foley;
                return JSON.stringify({frames:samples.length,max:+sorted.at(-1).toFixed(5),p95:+sorted[Math.floor(sorted.length*.95)].toFixed(5),
                    median:+sorted[Math.floor(sorted.length*.5)].toFixed(5),above1:samples.filter(v=>v>.001).length,
                    foley:{played:f.played,steps:f.steps,voices:f.voices,rejected:f.rejected}});
            }`).Str()
		}
		setChannel := func(index int, value float64) {
			page.MustEval(`()=>{const ranges=[...document.querySelectorAll('.sw-mixer input[type=range]')];if(ranges.length!==4)throw Error('Audio mixer missing');window.cityAudioRanges=ranges.slice(1);}`)
			page.MustEval(`()=>{const input=window.cityAudioRanges[` + fmt.Sprint(index) + `];input.value=String(` + fmt.Sprint(int(value*100)) + `);input.dispatchEvent(new Event('input'));}`)
		}
		t.Logf("overview all: %s", measure("overview-all"))
		setChannel(0, 0)
		t.Logf("overview no ambience: %s", measure("overview-no-ambience"))
		setChannel(1, 0)
		t.Logf("overview no ambience, no effects: %s", measure("overview-effects-off"))
		setChannel(0, 1)
		setChannel(1, 1)
		page.MustEval(`()=>{document.querySelector('[data-sw-mode="street"]').click();document.querySelector('[data-sw-district="agent"]').click();}`)
		page.Timeout(12 * time.Second).MustWait(`()=>!SysWorldApp.inspect(cityId).flying`)
		t.Logf("street all: %s", measure("street-all"))
		setChannel(0, 0)
		t.Logf("street no ambience: %s", measure("street-no-ambience"))
		setChannel(0, 1)
		return
	}
	page.Timeout(10 * time.Second).MustWait(`()=>!SysWorldApp.inspect(cityId).flying`)
	page.MustScreenshot(filepath.Join(dir, "city-overview-first.png"))
	assertRenderedCity(t, filepath.Join(dir, "city-overview-first.png"))
	page.MustEval(`()=>{if([...document.querySelectorAll('.sw-pin')].filter(p=>p.dataset.pin!=='off').length<3)throw Error('Overview hides district labels');}`)
	page.MustEval(cityLabelsClear)
	if errors := page.MustEval(`()=>JSON.stringify(cityErrors)`).Str(); errors != "[]" {
		t.Fatal(errors)
	}
	if os.Getenv("AURAGO_SYSTEM_WORLD_FIRST") == "1" {
		return
	}
	if os.Getenv("AURAGO_SYSTEM_WORLD_MODELS") == "1" {
		verifySystemWorldModels(t, page, dir)
		return
	}
	if os.Getenv("AURAGO_SYSTEM_WORLD_LIVING") == "1" {
		verifySystemWorldLiving(t, page, dir)
		return
	}
	if os.Getenv("AURAGO_SYSTEM_WORLD_MOTION") == "1" {
		verifySystemWorldMotion(t, page, dir)
		return
	}
	if os.Getenv("AURAGO_SYSTEM_WORLD_STRESS") == "1" {
		verifySystemWorldStress(t, page, dir)
		return
	}
	if os.Getenv("AURAGO_SYSTEM_WORLD_EXPANSION") == "1" {
		verifySystemWorldExpansion(t, page, dir)
		return
	}
	for _, size := range []struct {
		w, h int
		dpr  float64
	}{{1920, 1080, 1}, {1366, 768, 1}, {430, 932, 2}} {
		viewport(size.w, size.h, size.dpr, size.w < 600)
		for _, theme := range []string{"standard", "fruity-light", "fruity-dark"} {
			for _, density := range []string{"comfortable", "compact"} {
				page.MustEval(`([theme,density])=>{aurora.state.bootstrap.settings['appearance.density']=density;fixtureTheme(theme)}`, []string{theme, density})
				time.Sleep(150 * time.Millisecond)
				page.MustScreenshot(filepath.Join(dir, fmt.Sprintf("city-%s-%s-%dx%d.png", theme, density, size.w, size.h)))
				page.MustEval(`()=>{
                    const r=document.querySelector('.sysworld').getBoundingClientRect();
                    for(const s of ['.sw-top','.sw-bottom','.sw-info','.sw-quality']){
                        const e=document.querySelector(s);if(e.hidden)continue;const b=e.getBoundingClientRect();
                        if(b.left<r.left-1||b.right>r.right+1||b.bottom>r.bottom+1)throw Error('Outside city: '+s);
                    }
                }`)
				page.MustEval(cityLabelsClear)
				if size.w < 600 && theme == "standard" && density == "comfortable" {
					page.MustEval(`()=>{const rail=document.querySelector('.sw-rail');if(!rail.hidden)throw Error('District list must start closed');
                        document.querySelector('.sw-rail-toggle').click();
                        if(!rail.classList.contains('sw-open')||rail.getBoundingClientRect().width<200||document.activeElement!==document.querySelector('.sw-search'))throw Error('District drawer did not open');
                        document.querySelector('[data-sw-district="agent"]').click();if(rail.classList.contains('sw-open'))throw Error('Choosing a district must close the drawer');}`)
				}
				page.MustEval(cityPanelsApart)
				page.MustEval(`()=>{
                    const panel=document.querySelector('.sw-world');panel.open=true;
                    for(const section of panel.querySelectorAll('details'))section.open=true;
                    const r=document.querySelector('.sysworld').getBoundingClientRect(),b=panel.getBoundingClientRect();
                    if(b.left<r.left-1||b.right>r.right+1||b.bottom>r.bottom+1)throw Error('World controls overflow');
                    const input=panel.querySelector('select');input.focus();
                    if(document.activeElement!==input)throw Error('World controls cannot focus');
                    const style=getComputedStyle(input);
                    const lum=value=>{const c=value.match(/[\d.]+/g).slice(0,3).map(n=>Number(n)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722;};
                    const fg=lum(style.color),bg=lum(style.backgroundColor);
                    if((Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05)<4.5)throw Error('Focused world control lacks contrast: '+style.color+' / '+style.backgroundColor);
                }`)
				page.MustScreenshot(filepath.Join(dir, fmt.Sprintf("world2-controls-%s-%s-%dx%d.png", theme, density, size.w, size.h)))
				page.MustEval(`()=>{const p=document.querySelector('.sw-world');p.open=false;for(const s of p.querySelectorAll('details'))s.open=false;}`)
			}
		}
	}
	viewport(1366, 768, 1, false)
	page.MustEval(`()=>{fixtureTheme('standard');document.querySelector('[data-sw-district="infra"]').click()}`)
	page.Timeout(20 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).selected==='infra'`)
	page.MustScreenshot(filepath.Join(dir, "city-infrastructure.png"))
	page.MustEval(`()=>{
        const search=document.querySelector('.sw-search');search.value='telegram';search.dispatchEvent(new Event('input'));
        document.querySelector('.sw-results [data-entity="integration:telegram"]').click();
        if(document.querySelector('.sw-state').dataset.state!=='disabled')throw Error('False online status');
        search.value='';search.dispatchEvent(new Event('input'));
        document.querySelector('[data-sw-district="integrations"]').click();
        if(!document.querySelector('.sw-info-body').textContent.includes('nicht geprüft'))throw Error('Missing connection disclaimer');
    }`)
	page.MustEval(`()=>{document.querySelector('[data-sw-action="close"]').click();document.querySelector('[data-sw-mode="street"]').click()}`)
	page.Timeout(20 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).mode==='street'`)
	page.Timeout(5 * time.Second).MustWait(`()=>!document.getAnimations().some(a=>a.effect?.target?.classList?.contains('sw-fade'))`)
	page.MustScreenshot(filepath.Join(dir, "city-street.png"))
	assertRenderedCity(t, filepath.Join(dir, "city-street.png"))
	before := page.MustEval(`()=>SysWorldApp.inspect(cityId).position`).JSON("", "")
	page.MustEval(`()=>{const c=document.querySelector('.sysworld-gl');c.focus();c.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW',key:'w',bubbles:true}));}`)
	time.Sleep(400 * time.Millisecond)
	page.MustEval(`()=>document.querySelector('.sysworld-gl').dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW',key:'w',bubbles:true}))`)
	if after := page.MustEval(`()=>SysWorldApp.inspect(cityId).position`).JSON("", ""); after == before {
		t.Fatal("Street movement did not move")
	}
	page.MustEval(`()=>{const c=document.querySelector('.sw-compass');if(c.hidden||!c.querySelector('.sw-compass-dial').style.getPropertyValue('--h')||c.querySelectorAll('.sw-compass-district[data-state]').length!==7)throw Error('Street compass inactive');}`)
	page.MustEval(`()=>{document.querySelector('[data-sw-mode="map"]').click();}`)
	page.Timeout(20 * time.Second).MustWait(`()=>!SysWorldApp.inspect(cityId).raf`)
	page.MustEval(`()=>{const m=document.querySelector('.sw-map');
        if(m.hidden||m.querySelectorAll('.sw-map-block[data-state]').length!==7||m.querySelectorAll('.sw-map-stop').length!==7||m.querySelectorAll('.sw-map-pavilion').length!==3||!m.querySelector('.sw-map-tram')||!m.querySelector('.sw-map-picture').getAttribute('href').includes('/island/views/map.webp'))throw Error('Map plan incomplete');
        if(!/^translate\([-\d.]+ [-\d.]+\) rotate\([-\d.]+\)$/.test(m.querySelector('.sw-map-camera').getAttribute('transform')||''))throw Error('Map lacks the camera position');
        if(getComputedStyle(document.querySelector('.sw-world')).display!=='none')throw Error('Exploration control covers the map');}`)
	page.MustScreenshot(filepath.Join(dir, "city-map.png"))
	page.MustEval(`()=>{document.querySelector('[data-sw-mode="orbit"]').click();aurora.minimizeWindow(cityId)}`)
	page.Timeout(20 * time.Second).MustWait(`()=>!SysWorldApp.inspect(cityId).raf`)
	paused := page.MustEval(`()=>SysWorldApp.inspect(cityId).frames`).Int()
	time.Sleep(200 * time.Millisecond)
	if got := page.MustEval(`()=>SysWorldApp.inspect(cityId).frames`).Int(); got != paused {
		t.Fatal("Hidden city still renders")
	}
	page.MustEval(`()=>aurora.focusWindow(cityId)`)
	page.Timeout(20 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).raf`)
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "reduce"}}}).Call(page); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`()=>{document.querySelector('[data-sw-mode="tour"]').click();if(SysWorldApp.inspect(cityId).mode!=='orbit')throw Error('Reduced motion must suppress the tour');}`)
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(page); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`()=>{document.body.dataset.animations='true';aurora.state.bootstrap.settings['appearance.animations']=true;}`)
	page.MustEval(`()=>{document.querySelector('[data-sw-mode="orbit"]').click();document.querySelector('[data-sw-action="close"]').click();}`)
	time.Sleep(1200 * time.Millisecond)
	page.MustEval(`()=>{if(SysWorldApp.inspect(cityId).life.transmissions.length)throw Error('Idle city invents radio traffic');
        window.cityRadioTools=['recall_memory','home_assistant','docker','explore_kg','co_agents'];
        cityRadioTools.forEach((tool,i)=>cityEmit('agent_action',{id:'radio-'+i,tool_name:tool,state:'started',updated_at:new Date().toISOString()}));}`)
	page.Timeout(10 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).life.transmissions.length===5`)
	time.Sleep(600 * time.Millisecond)
	page.MustScreenshot(filepath.Join(dir, "city-radio-outgoing.png"))
	page.MustEval(`()=>{if(SysWorldApp.inspect(cityId).life.transmissions.some(p=>p.from!=='agent'))throw Error('Wrong outbound source');
        cityRadioTools.forEach((tool,i)=>cityEmit('agent_action',{id:'radio-'+i,tool_name:tool,state:i===2?'failed':'succeeded',state_history:['started'],updated_at:new Date().toISOString()}));}`)
	page.Timeout(10 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).life.transmissions.some(p=>p.to==='agent'&&p.state==='failed')`)
	time.Sleep(600 * time.Millisecond)
	page.MustScreenshot(filepath.Join(dir, "city-radio-return.png"))
	page.Timeout(6 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).life.transmissions.length===0`)
	page.MustEval(`()=>document.querySelector('[data-sw-mode="tour"]').click()`)
	page.Timeout(20 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).mode==='tour'`)
	page.Timeout(10 * time.Second).MustWait(`()=>{const t=document.querySelector('.sw-tour');return !t.hidden&&!!t.querySelector('.sw-tour-title').textContent&&/\d/.test(t.querySelector('.sw-eyebrow').textContent);}`)
	page.MustEval(`()=>{window.cityRobotBefore=JSON.stringify(SysWorldApp.inspect(cityId).life.positions);}`)
	time.Sleep(650 * time.Millisecond)
	page.MustEval(`()=>{if(JSON.stringify(SysWorldApp.inspect(cityId).life.positions)===cityRobotBefore)throw Error('Robots do not move');cityIssueSeverity='error';SysWorld.data.refresh();}`)
	page.Timeout(20 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).life.signals.find(s=>s.id==='operations').state==='error'`)
	page.MustEval(`()=>{document.querySelector('[data-sw-district="operations"]').click();window.cityPulse=SysWorldApp.inspect(cityId).life.signals.find(s=>s.id==='operations').intensity;}`)
	time.Sleep(450 * time.Millisecond)
	page.MustEval(`()=>{if(Math.abs(SysWorldApp.inspect(cityId).life.signals.find(s=>s.id==='operations').intensity-cityPulse)<.005)throw Error('Operation error does not pulse');}`)
	page.MustScreenshot(filepath.Join(dir, "city-robots-alert.png"))
	page.MustEval(`()=>{document.querySelector('input[data-world-weather][value=rain]').click();}`)
	citySoundButton(page)
	page.Timeout(10 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).sound.state==='running'&&SysWorldApp.inspect(cityId).sound.rms>.0001`)
	page.MustEval(`()=>{if(SysWorldApp.inspect(cityId).sound.effects.weather!=='rain')throw Error('Audio lost the environment selected before unmute');document.querySelector('input[data-world-weather][value=clear]').click();}`)
	// The place-aware soundscape: limiter, zone weights, spaces and the moving sources all report, within the node budget.
	page.Timeout(10 * time.Second).MustWait(`()=>typeof SysWorldApp.inspect(cityId).sound.soundscape.zones?.harbour==='number'`)
	page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId).sound;if(!s.limiter||s.limiter.trim<.5||typeof s.soundscape.zones?.harbour!=='number'||!s.soundscape.space||!s.soundscape.layers?.movers||!s.graph||s.graph.nodes>400)throw Error('Soundscape incomplete: '+JSON.stringify({limiter:s.limiter,zones:s.soundscape.zones,space:s.soundscape.space,graph:s.graph}));}`)
	// The CC0 recordings are served by the app itself: every recording of the current tier has to load and decode.
	page.Timeout(30 * time.Second).MustWait(`()=>{const r=SysWorldApp.inspect(cityId).sound.soundscape.layers.recordings;return !!r&&r.failed===0&&r.loaded.length===(r.tier==='low'?3:6)&&(r.tier==='low'||(r.shots.failed===0&&r.shots.loaded.includes('tram')&&r.shots.loaded.includes('steps')));}`)
	t.Log(page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId).sound,r=s.soundscape.layers.recordings;return 'recordings: tier='+r.tier+' loaded='+r.loaded.join(',')+' failed='+r.failed+' shots='+r.shots.loaded.join(',')+' shotsFailed='+r.shots.failed+' nodes='+s.graph.nodes;}`).String())
	page.MustEval(`()=>{document.querySelector('[data-sw-mode="orbit"]').click();}`)
	page.Timeout(10 * time.Second).MustWait(`()=>!SysWorldApp.inspect(cityId).flying`)
	// The residents answer for themselves: the foley has to build voices, not only
	// count strides. A silent foley is invisible in the mix, so it is asserted here.
	page.Timeout(30 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).sound.foley.played>0`)
	// The first footfall can come from a distant resident and still be a valid
	// voice. Wait for a nearby one to answer instead of sampling that first
	// far step; the assertion below still requires a voice above the city bed.
	page.Timeout(30 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).sound.foley.peak>=.025`)
	page.MustEval(`()=>{const f=SysWorldApp.inspect(cityId).sound.foley;if(f.played<1||f.steps<1)throw Error('Residents stay silent: '+JSON.stringify(f));if(f.peak<.025)throw Error('Robot sounds stay under the city bed: '+JSON.stringify(f));}`)
	t.Logf("city foley: %s", page.MustEval(`()=>JSON.stringify(SysWorldApp.inspect(cityId).sound.foley)`).Str())
	page.MustEval(`()=>{window.cityDistantVoice=SysWorldApp.inspect(cityId).sound.voice.gain;document.querySelector('[data-sw-mode="street"]').click();document.querySelector('[data-sw-district="agent"]').click();}`)
	page.Timeout(12 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).sound.voice.state==='speaking'`)
	page.MustEval(`()=>{const v=SysWorldApp.inspect(cityId).sound.voice;
        if(v.distance>8||v.gain<.45||v.gain<cityDistantVoice*3||v.gain>.6)throw Error('Tower distance gain incorrect: '+JSON.stringify({voice:v,distant:cityDistantVoice,position:SysWorldApp.inspect(cityId).position}));
        if(!cityCalls['/api/desktop/system-world/voice'])throw Error('No TTS request');}`)
	page.MustEval(`async()=>{let power=0;for(let i=0;i<30;i++){await new Promise(requestAnimationFrame);power+=SysWorldApp.inspect(cityId).sound.rms**2;}const rms=Math.sqrt(power/30);if(rms>.05)throw Error('Mixed voice too loud: '+rms);}`)
	page.MustEval(`()=>document.querySelector('.sysworld').closest('.vd-window').classList.remove('active')`)
	page.Timeout(10 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).sound.state==='suspended'`)
	page.MustEval(`()=>{const v=SysWorldApp.inspect(cityId).sound.voice;if(v.state!=='idle'||v.pending||v.scheduled)throw Error('Inactive tower retains voice work')}`)
	page.MustEval(`()=>aurora.focusWindow(cityId)`)
	page.Timeout(10 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).sound.state==='running'`)
	viewport(430, 932, 2, true)
	page.MustEval(`()=>{const r=document.querySelector('.sysworld').getBoundingClientRect();for(const [opener,selector] of [['open-sound','.sw-volume'],['open-sound','[data-sw-action="sound"]'],['open-picture','.sw-quality']]){if(document.querySelector(selector).closest('.sw-pop').hidden)document.querySelector('[data-sw-action="'+opener+'"]').click();const b=document.querySelector(selector).getBoundingClientRect();if(b.left<r.left||b.right>r.right||b.bottom>r.bottom||!document.querySelector(selector).contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))throw Error('Sound control obscured: '+selector+' '+JSON.stringify({bounds:b,app:r,viewport:[innerWidth,innerHeight],touch:matchMedia('(pointer:coarse)').matches}));}}`)
	page.MustScreenshot(filepath.Join(dir, "city-touch-sound.png"))
	viewport(1366, 768, 1, false)
	page.MustEval(`()=>{if(SysWorldApp.inspect(cityId).sound.rms>.05)throw Error('Ambience too loud');document.querySelector('[data-sw-mode="map"]').click();}`)
	page.Timeout(10 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).sound.state==='suspended'`)
	page.MustEval(`()=>{const v=SysWorldApp.inspect(cityId).sound.voice;if(v.state!=='idle'||v.pending||v.scheduled)throw Error('Inactive tower retains voice work')}`)
	page.MustEval(`()=>document.querySelector('[data-sw-mode="orbit"]').click()`)
	page.Timeout(10 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).sound.state==='running'`)
	page.MustEval(`()=>aurora.minimizeWindow(cityId)`)
	page.Timeout(10 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).sound.state==='suspended'&&!SysWorldApp.inspect(cityId).raf`)
	page.MustEval(`()=>aurora.focusWindow(cityId)`)
	page.Timeout(10 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).sound.state==='running'`)
	citySoundButton(page)
	page.Timeout(10 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).sound.state==='suspended'`)
	page.MustEval(`()=>{const v=SysWorldApp.inspect(cityId).sound.voice;if(v.state!=='idle'||v.pending||v.scheduled)throw Error('Inactive tower retains voice work')}`)
	page.MustEval(`()=>{document.body.dataset.animations='false';}`)
	time.Sleep(100 * time.Millisecond)
	page.MustEval(`()=>{window.cityReducedPositions=JSON.stringify(SysWorldApp.inspect(cityId).life.positions);window.cityReducedPulse=SysWorldApp.inspect(cityId).life.signals.find(s=>s.id==='operations').intensity;}`)
	time.Sleep(250 * time.Millisecond)
	page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId);if(JSON.stringify(s.life.positions)!==cityReducedPositions||s.life.signals.find(s=>s.id==='operations').intensity!==cityReducedPulse)throw Error('Reduced motion must freeze residents and pulse');document.body.dataset.animations='true';cityIssueSeverity='';SysWorld.data.refresh();}`)
	page.Timeout(20 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).life.signals.find(s=>s.id==='operations').state==='idle'`)
	page.MustEval(`()=>document.querySelector('[data-sw-district="memory"]').click()`)
	page.Timeout(20 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).mode==='orbit'`)
	time.Sleep(1500 * time.Millisecond)
	page.MustScreenshot(filepath.Join(dir, "city-memory-hologram.png"))
	page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId);if(s.hologram.switches<1||s.hologram.shown<0)throw Error('Hologram never cycles memory artifacts');}`)
	page.MustEval(`()=>{window.citySelected=SysWorldApp.inspect(cityId).selected;cityEmit('system_metrics',{cpu:{usage_percent:63},memory:{used_percent:24}});if(SysWorldApp.inspect(cityId).selected!==citySelected)throw Error('Live update moved focus');}`)
	page.MustEval(`()=>{if(document.querySelector('.sw-spark polyline').getAttribute('points').split(' ').length<2)throw Error('CPU history missing');}`)
	// Hover: a throttled raycast highlights the district's label and shows the pointer cursor.
	page.Timeout(20 * time.Second).MustEval(`async()=>{
        const c=document.querySelector('.sysworld-gl'),r=c.getBoundingClientRect();
        for(let y=.3;y<.8;y+=.05)for(let x=.3;x<.72;x+=.04){
            c.dispatchEvent(new PointerEvent('pointermove',{clientX:r.left+r.width*x,clientY:r.top+r.height*y,bubbles:true,pointerType:'mouse'}));
            await new Promise(res=>setTimeout(res,90));
            const id=SysWorldApp.inspect(cityId).hovered;
            if(!id)continue;
            if(c.style.cursor!=='pointer'||!document.querySelector('.sw-pin[data-district="'+id+'"]').classList.contains('sw-hot'))throw Error('Hover feedback missing');
            c.dispatchEvent(new PointerEvent('pointerleave'));if(SysWorldApp.inspect(cityId).hovered)throw Error('Hover outlives the pointer');return id;
        }
        throw Error('No district answers the pointer');
    }`)
	// Photo mode: H hides the interface, the saved image is the rendered frame, Escape only leaves photo mode.
	page.MustEval(`()=>{const c=document.querySelector('.sysworld-gl');c.focus();c.dispatchEvent(new KeyboardEvent('keydown',{key:'h',code:'KeyH',bubbles:true}));
        const hidden=s=>getComputedStyle(document.querySelector(s)).display==='none';
        if(!SysWorldApp.inspect(cityId).photo||!hidden('.sw-top')||!hidden('.sw-labels')||!hidden('.sw-world')||document.querySelector('.sw-photo-bar').hidden)throw Error('Photo mode keeps the interface');}`)
	photoBytes := page.Timeout(20 * time.Second).MustEval(`async()=>{
        let blob,name;const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
        URL.createObjectURL=b=>{blob=b;return create.call(URL,b);};HTMLAnchorElement.prototype.click=function(){name=this.download;};
        try{document.querySelector('[data-sw-action="photo-save"]').click();for(let i=0;i<100&&!name;i++)await new Promise(r=>setTimeout(r,50));}
        finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}
        if(!blob||!/^aurago-system-world-\d{8}-\d{6}\.png$/.test(name||''))throw Error('No photo download: '+name);
        const head=new Uint8Array(await blob.slice(0,4).arrayBuffer());
        if(blob.type!=='image/png'||head[1]!==80||head[2]!==78||head[3]!==71)throw Error('Photo is not a PNG');
        return blob.size;
    }`).Int()
	if photoBytes < 50000 {
		t.Fatalf("photo looks empty: %d bytes", photoBytes)
	}
	page.MustEval(`()=>{document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));const s=SysWorldApp.inspect(cityId);
        if(s.photo||s.mode!=='orbit'||getComputedStyle(document.querySelector('.sw-top')).display==='none')throw Error('Escape must only leave photo mode');}`)
	page.MustEval(`()=>{const select=document.querySelector('.sw-quality');select.value='low';select.dispatchEvent(new Event('change'));}`)
	page.Timeout(20 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).tier==='low'&&SysWorldApp.inspect(cityId).cachedModels>20`)
	page.MustScreenshot(filepath.Join(dir, "city-low.png"))
	assertRenderedCity(t, filepath.Join(dir, "city-low.png"))
	page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId);if(s.atmosphere.tier!=='low'||s.atmosphere.post!==false)throw Error('Low tier must disable the atmosphere post pass');if(s.surfaces.detail!==0)throw Error('Low tier must disable surface detail');}`)
	page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId);if(s.windows.level!==0)throw Error('Low tier must use flat window cells: '+JSON.stringify(s.windows));}`)
	page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId);if(s.lobbies.level!==null||s.lobbies.shown.length)throw Error('Low tier must keep the lobby stand-ins: '+JSON.stringify(s.lobbies));}`)
	page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId);if(s.furnitureLod!==null)throw Error('Low tier keeps one furniture batch: '+JSON.stringify(s.furnitureLod));}`)
	page.MustEval(`()=>{const s=SysWorldApp.inspect(cityId);if(s.gulls.count!==0||s.particles.steam!==0||s.particles.fireflies!==0||s.atmosphere.wind!==0||s.harbour.lod!==2)throw Error('Low tier must drop gulls, steam, fireflies and wind and park the boats: '+JSON.stringify({g:s.gulls,p:s.particles,w:s.atmosphere.wind,h:s.harbour}));}`)
	page.MustEval(`()=>{const select=document.querySelector('.sw-quality');select.value='high';select.dispatchEvent(new Event('change'));document.querySelector('[data-sw-mode="orbit"]').click();}`)
	page.Timeout(20 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).tier==='high'`)
	metrics := page.MustEval(`async()=>{const frames=[];let last=performance.now();for(let i=0;i<120;i++){await new Promise(requestAnimationFrame);const now=performance.now();if(i>10)frames.push(now-last);last=now;}frames.sort((a,b)=>a-b);return JSON.stringify({meanMS:frames.reduce((a,b)=>a+b,0)/frames.length,p95MS:frames[Math.floor(frames.length*.95)],...SysWorldApp.inspect(cityId)},null,2)}`).Str()
	os.WriteFile(filepath.Join(dir, "city-performance.json"), []byte(metrics), 0644)
	page.MustEval(`()=>document.querySelector('[data-sw-mode="map"]').click()`)
	baseline := page.MustEval(`async()=>{const frames=[];let last=performance.now();for(let i=0;i<60;i++){await new Promise(requestAnimationFrame);const now=performance.now();if(i>10)frames.push(now-last);last=now;}return JSON.stringify({mapBaselineMeanMS:frames.reduce((a,b)=>a+b,0)/frames.length},null,2)}`).Str()
	os.WriteFile(filepath.Join(dir, "city-frame-baseline.json"), []byte(baseline), 0644)
	page.MustEval(`()=>document.querySelector('[data-sw-mode="orbit"]').click()`)

	page.MustEval(`()=>{const c=document.querySelector('.sysworld-gl');c.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()}`)
	page.Timeout(20 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId).mode==='map'&&!SysWorldApp.inspect(cityId).raf`)
	page.MustScreenshot(filepath.Join(dir, "city-context-loss.png"))
	os.WriteFile(filepath.Join(dir, "city-diagnostics.json"), []byte(page.MustEval(`()=>JSON.stringify(SysWorldApp.inspect(cityId),null,2)`).Str()), 0644)
	page.MustEval(`async()=>{await aurora.closeWindow(cityId);}`)
	page.Timeout(10 * time.Second).MustWait(`()=>SysWorldApp.inspect(cityId)===null`)
	page.MustEval(`()=>{for(const s of cityHandlers.values())if(s.size)throw Error('Leaked SSE handlers');for(const c of cityAudioContexts)if(c.state!=='closed')throw Error('Leaked audio context');}`)
	if errors := page.MustEval(`()=>JSON.stringify(cityErrors)`).Str(); errors != "[]" {
		t.Fatal(errors)
	}
}

// citySoundButton presses the mute button, opening the sound popover first. The press must be a
// real click so the browser allows audio to start.
func citySoundButton(page *rod.Page) {
	page.MustEval(`()=>{if(document.querySelector('[data-sw-action="sound"]').closest('.sw-pop').hidden)document.querySelector('[data-sw-action="open-sound"]').click()}`)
	page.MustElement(`[data-sw-action="sound"]`).MustClick()
}
