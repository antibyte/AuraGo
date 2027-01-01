package ui

import (
	"fmt"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/launcher"
)

func voxelTerritoryFixture(t *testing.T) *http.ServeMux {
	t.Helper()
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/embedded-chat", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Security-Policy", "sandbox allow-scripts allow-same-origin allow-pointer-lock")
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<!doctype html><body><main></main></body>`)
	})
	mux.HandleFunc("/api/i18n", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("sections") != "voxel_territory" || r.URL.Query().Get("lang") != "de" {
			http.Error(w, "invalid locale request", 400)
			return
		}
		data, err := fs.ReadFile(Content, "lang/desktop/de.json")
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"data":%s}`, data)
	})
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<!doctype html><html lang="de"><head><meta charset="utf-8">
<script src="/js/shared/lazy-assets.js"></script><script src="/js/desktop/core/module-loader.js"></script>
<style>html,body,#host{height:100%;margin:0;overflow:hidden}</style></head>
<body data-theme="standard"><main id="host"></main>
<script type="module">
window.errors=[];
window.menuTracks=[];
window.observerCommands=[];
// Count shader requests on each fresh device, including work that has
// started but has not finished by the first menu frame.
window.shaderCounts={};
if(window.GPUDevice){
    const create=GPUDevice.prototype.createShaderModule;
    GPUDevice.prototype.createShaderModule=function(descriptor){
        if(this===window.vtDevice){
            shaderCounts.total++;
            if(descriptor.label==='Ray-traced surfaces')shaderCounts.ray++;
            if(descriptor.label==='Voxel edges')shaderCounts.smoothing++;
            if(descriptor.label==='Comic print')shaderCounts.comic++;
        }
        return create.call(this,descriptor);
    };
}
// Hold the actual device in the fixture only, to exercise recovery mid-match.
if(window.GPUAdapter){
    const request=GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice=async function(...args){
        window.vtDevice=await request.apply(this,args);
        window.shaderCounts={total:0,ray:0,smoothing:0,comic:0};
        return window.vtDevice;
    };
}
// Inject display fixtures without altering live simulation. The rule tests
// cover actual cloud lifetime, surrender, revival and respawn ticks.
window.Worker=class extends Worker {
    postMessage(data,...rest){
        if(data.kind==='presented'){
            if(window.holdPose){
                window.heldWorker=this;
                window.heldFrame=data;
                return;
            }
            window.presentedTick=data.tick;
        }
        if(window.radioTest && ['order','slot','pause'].includes(data.kind))radioTest.push(data.code || data.kind);
        if(data.kind==='start'){
            window.lastDeployment=data.options;
            this.observing=!!data.options.botsOnly;
        }
        // A payload-free acknowledgement only releases the next snapshot.
        const ack=data.kind==='received'&&Object.keys(data).length===1;
        if(this.observing&&!ack&&!['start','pause'].includes(data.kind))observerCommands.push(data.kind);
        return super.postMessage(data,...rest);
    }
    constructor(...args){
        super(...args);
        this.addEventListener('message',({data:s})=>{
            window.liveXP=s.xp;
            if(s.botsOnly){window.liveGroups=s.groups;window.watchedRoster=s.actors}
            if(window.finishRound && s.tick>0) {
                Object.assign(s,window.finishRound);
                window.finishRound=null;
            }
            if(window.blastTick===0 && s.actors) {
                const p=s.actors[s.player];
                s.events.push({type:'blast',code:'fuel',id:p.id,time:s.time-.16,radius:5.4,
                    x:p.x+7*Math.cos(p.yaw),y:p.y+.51,z:p.z+7*Math.sin(p.yaw)});
                window.blastTick=s.tick;
            }
            if(window.screenDistance!=null && s.actors) {
                const p=s.actors[s.player], d=window.screenDistance;
                s.smoke=[{x:p.x+d*Math.cos(p.yaw),y:p.y+1.2,z:p.z+d*Math.sin(p.yaw),
                    born:s.time-3,until:s.time+7,radius:3.8}];
                window.cloudTick=s.tick;
            }
            if(window.flyover && s.actors) {
                const p=s.actors[s.player], dx=Math.cos(p.yaw), dz=Math.sin(p.yaw);
                // This spawn is indoors. Watch from above the roofs instead.
                p.y=14; p.pitch=.48;
                const x=p.x+26*dx, z=p.z+26*dz;
                s.flights=[{owner:p.id, x,z, dx:-dz,dz:dx,arrival:s.time-15/19,
                    bombs:[0,1,2].map(i=>({x:x+i*2*dz,z:z-i*2*dx,y:32-i*2.7,
                        drop:s.time-.2-i*.23,tx:x+dx,tz:z+dz}))}];
                window.flyoverTick=s.tick;
            }
            if(!window.casualty)return;
            const p=s.actors[s.player], down=window.casualty==='down';
            if(window.casualty==='critical'){
                window.firstCritical??=s.time;
                Object.assign(p,{hp:5,down:0,respawn:0,hit:window.firstCritical-1.12});
                return;
            }
            if(['hit','fading','faded'].includes(window.casualty)){
                const age={hit:0,fading:0.15,faded:1.2}[window.casualty];
                Object.assign(p,{hp:70,down:0,respawn:0,hit:s.time-age});
                s.directional=true;
                s.hitYaw=p.yaw+Math.PI/2;
                return;
            }
            if(down)window.reviveBy??=s.time+30;
            const painAt=down&&s.time>=window.reviveBy-27?window.reviveBy-27:0;
            Object.assign(p,{hp:0,down:down?window.reviveBy:0,respawn:down?0:s.time+10,hit:s.time-2,painAt});
            window.teammates=s.actors.filter(a=>a.hp&&a.team===p.team).map(a=>a.id);
        });
    }
};
// Track the Opus performances in the pain bank using decoded game buffers,
// independently of the offline format check and unrelated long effects.
const wounded=new WeakSet(), decode=AudioContext.prototype.decodeAudioData;
AudioContext.prototype.decodeAudioData=async function(data,...args){
    const opus=String.fromCharCode(...new Uint8Array(data,28,8))==='OpusHead';
    const buffer=await decode.call(this,data,...args);
    if(opus)wounded.add(buffer);
    return buffer;
};
const startSource=AudioBufferSourceNode.prototype.start;
AudioBufferSourceNode.prototype.start=function(...args){
    if(window.casualty==='down'&&wounded.has(this.buffer)){
        window.woundedSource=this;
        this.addEventListener('ended',()=>window.woundedEnded=true,{once:true});
    }
    if(window.casualty==='critical'&&this.loop&&Math.abs(this.buffer.duration-1.12)<.001){
        window.heartSource=this;
        this.addEventListener('ended',()=>window.heartEnded=true,{once:true});
    }
    if(this.loop&&this.buffer.duration>30)menuTracks.push({source:this,at:this.context.currentTime});
    return startSource.apply(this,args);
};
window.addEventListener('error',e=>errors.push(String(e.message)));
window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
const log=console.error;console.error=(...args)=>{errors.push(args.join(' '));log(...args)};
if(window.VoxelTerritoryApp)errors.push('Game loaded before launch');
try{await window.AuraDesktopModules.loadAppScript('voxel-territory')}catch(e){errors.push(String(e));window.loaded=true;throw e}
const words=window.I18N||{};
if(!words['voxel_territory.campaign'])errors.push('Missing game translations');
window.vt=()=>VoxelTerritoryApp.inspect('test');
window.key=(code,down=true)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}));
window.click=(selector,i=0)=>{
    document.querySelectorAll(selector)[i].click();
    if(vt()?.mode==='film' && !vt().film.replay)key('Space');
};
window.start=()=>VoxelTerritoryApp.render(document.querySelector('#host'),'test',{t:k=>words[k]||k,testing:!window.native,isActive:()=>window.active!==false});
window.native=location.search==='?native';
await start();window.loaded=true;
</script></body></html>`)
	})
	return mux
}

func TestDesktopVoxelTerritoryObserverWithoutPointerLockBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	server := httptest.NewServer(voxelTerritoryFixture(t))
	t.Cleanup(server.Close)
	browser := newSmokeBrowserWith(t, func(l *launcher.Launcher) {
		l.Set("disable-webgpu")
		l.Set("mute-audio")
		l.Set("enable-unsafe-swiftshader")
	})
	page := browser.MustPage("about:blank").Timeout(2 * time.Minute)
	t.Cleanup(func() { _ = page.Close() })
	page.MustSetViewport(824, 708, 1, false)
	page.MustNavigate(server.URL + "/fixture?native")
	page.MustWait(`()=>window.loaded && !!document.querySelector('.vt-observe')`)
	page.MustEval(`() => {
		window.lockAttempts=0;window.rawAttempts=0;
		HTMLCanvasElement.prototype.requestPointerLock=function(options){
			lockAttempts++;
			if(options?.unadjustedMovement){
				rawAttempts++;
				return Promise.reject(new DOMException('Raw input unavailable','NotSupportedError'));
			}
			if (window.legacyLock) {
				setTimeout(()=>document.dispatchEvent(new Event('pointerlockerror')),0);
				return;
			}
			return Promise.reject(new DOMException('Unavailable in frame','NotAllowedError'));
		};
	}`)
	page.MustElement(".vt-observe").MustClick()
	page.MustWait(`()=>vt().mode==='film'||vt().observing`)
	if page.MustEval(`()=>vt().mode==='film'`).Bool() {
		page.Keyboard.MustType(input.Space)
	}
	page.MustWait(`()=>lockAttempts>0&&vt().observing&&(vt().mode==='pause'||vt().tick>10)`)
	if !page.MustEval(`()=>vt().mode==='play'&&!vt().locked&&!!vt().camera`).Bool() {
		t.Fatal("pointer lock rejection paused a local spectator")
	}
	page.MustEval(`()=>{
		window.yawBefore=vt().camera.yaw;
		document.body.dispatchEvent(new MouseEvent('mousemove',{movementX:19,bubbles:true}));
		if(vt().camera.yaw!==yawBefore)throw Error('The observer tracked motion outside the canvas');
		document.querySelector('.vt-canvas').dispatchEvent(new MouseEvent('mousemove',{movementX:19,bubbles:true}));
	}`)
	page.MustWait(`()=>Math.abs(vt().camera.yaw-yawBefore)>0.001`)
	page.Keyboard.MustType(input.Escape)
	page.MustWait(`()=>vt().mode==='pause'`)
	page.MustEval(`()=>{window.legacyLock=true;window.lastTick=vt().tick;window.attemptsBefore=lockAttempts}`)
	page.MustElement(".vt-modal button").MustFocus()
	page.Keyboard.MustType(input.Enter)
	page.MustWait(`()=>lockAttempts>attemptsBefore && (vt().mode==='pause'||vt().tick>lastTick+8)`)
	if !page.MustEval(`()=>vt().mode==='play'&&!vt().locked&&vt().observing&&!vt().player&&observerCommands.length===0`).Bool() {
		t.Fatal("legacy pointer lock failure after Resume stopped the match or let the observer control it")
	}
	page.MustEval(`()=>{window.active=false}`)
	page.MustWait(`()=>vt().mode==='pause'`)
	page.MustEval(`()=>{window.active=true;window.lastTick=vt().tick;window.attemptsBefore=lockAttempts;window.legacyLock=false}`)
	page.MustElement(".vt-modal button").MustClick()
	page.MustWait(`()=>lockAttempts>attemptsBefore && vt().mode==='play' && vt().tick>lastTick+8`)
	page.MustEval(`()=>{key('Escape');click('.vt-modal button',3);window.attemptsBefore=lockAttempts;click('.vt-launch')}`)
	page.MustWait(`()=>lockAttempts>attemptsBefore && !vt().observing && vt().mode==='pause'`)
	if !page.MustEval(`()=>rawAttempts===1&&lockAttempts>rawAttempts`).Bool() {
		t.Fatal("unsupported raw mouse input must be tried only once per game instance")
	}
	page.MustEval(`()=>VoxelTerritoryApp.dispose('test')`)
}

func TestDesktopVoxelTerritoryBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	mux := voxelTerritoryFixture(t)
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	benchmark := os.Getenv("AURAGO_VT_BENCHMARK") == "1"
	native := os.Getenv("AURAGO_VT_WEBGPU") == "1"
	browser := newSmokeBrowserWith(t, func(l *launcher.Launcher) {
		if native || benchmark {
			l.Delete("disable-gpu")
			if os.Getenv("AURAGO_VT_UNCAPPED") == "1" {
				l.Set("disable-frame-rate-limit")
				l.Set("disable-gpu-vsync")
			}
		} else {
			l.Set("disable-webgpu")
		}
		l.Set("mute-audio")
		l.Set("enable-unsafe-swiftshader")
	})
	page := browser.MustPage("about:blank").Timeout(20 * time.Minute)
	t.Cleanup(func() { _ = page.Close() })
	page.MustSetViewport(1440, 900, 1, false)
	if benchmark {
		page.MustSetViewport(1920, 1080, 1, false)
		t.Logf("Empty browser baseline %.1f FPS", page.MustEval(`()=>new Promise(resolve=>{let start=0,n=0;function frame(t){if(!start)start=t;if(++n===61)resolve(60000/(t-start));else requestAnimationFrame(frame)}requestAnimationFrame(frame)})`).Num())
		page.MustSetViewport(1440, 900, 1, false)
	}
	if native {
		// Use the shipped Three.js build and real WebGPU pipelines on an isolated
		// page. Two different triangulations of a face must agree at every pixel.
		mux.HandleFunc("/depth-test", func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/html")
			fmt.Fprint(w, `<!doctype html><script src="/js/vendor/three.min.js"></script>
<script type="importmap">{"imports":{"three":"/depth-three.js"}}</script>`)
		})
		mux.HandleFunc("/depth-three.js", func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/javascript")
			fmt.Fprint(w, `export const {AdditiveBlending,DoubleSide,Color,Matrix4,Vector3,Frustum,Sphere,Data3DTexture,DataTexture,FloatType,RGBAFormat,RedFormat,LinearFilter,RepeatWrapping}=window.THREE;`)
		})
		page.MustNavigate(server.URL + "/depth-test")
		page.MustWaitLoad()
		page.MustEval(`async()=>{
            const {nativeRenderer,prepareWebGPU}=await import(location.origin+'/js/desktop/apps/voxel-territory/webgpu.js');
            const {fixtureGrid}=await import(location.origin+'/js/desktop/apps/voxel-territory/fixture-grid.js');
            const T=window.THREE, gpu=await prepareWebGPU();
            if(!gpu)throw Error('missing native depth test device');
            const canvas=()=>Object.assign(document.createElement('canvas'),{width:192,height:192});
            const view=canvas(), read=canvas().getContext('2d',{willReadFrequently:true});
            const engine=nativeRenderer(view,gpu), fixtures=fixtureGrid();
            try {
                const camera=new T.PerspectiveCamera(70,1,.04,250),hud=new T.PerspectiveCamera(48,1,.03,10);
                const scene=new T.Scene(), overlay=new T.Scene(), sun=new T.DirectionalLight();
                scene.fog=new T.FogExp2(0,0);
                const world={index:1,site:{sky:0},cuts:[],openings:[],lights:[],fixtureGrid:fixtures,
                    exposure:{texture:new T.DataTexture(new Uint8Array(4),1,1)}};
                fixtures.update(world,false,0);
                const plate=new T.Group();
                const front=new T.Mesh(new T.PlaneGeometry(1,1,8,7),new T.MeshBasicMaterial({color:0x00ff00}));
                const back=new T.Mesh(new T.PlaneGeometry(1.2,1.2),new T.MeshBasicMaterial({color:0xff0000}));
                plate.add(front,back);
                scene.add(plate);
                plate.position.set(29,2.3,-13);
                plate.rotation.y=.39;
                for(const [distance,gap] of [[40,.001],[160,.003],[40,0]]){
                    front.position.z=gap;
                    front.scale.setScalar(distance);
                    back.scale.setScalar(distance);
                    for(let i=0;i<8;i++){
                        camera.position.set(29+i*.02,2.3,-13+distance+i*.009);
                        camera.lookAt(plate.position);
                        engine.draw(scene,camera,overlay,hud,sun,{intensity:0},null,world,null,null,0,0,1,performance.now());
                        read.drawImage(view,0,0);
                        const pixels=read.getImageData(56,56,80,80).data;
                        // Equal depth gives the later draw priority. With positive
                        // relief the first draw must occlude the second one.
                        for(let p=0;p<pixels.length;p+=4)if(pixels[p+(gap?1:0)]<120||pixels[p+(gap?0:1)]>40)
                            throw Error('unstable face at '+distance+' m, gap '+gap+', frame '+i);
                        await gpu.device.queue.onSubmittedWorkDone();
                    }
                }
                // A tilted plate exposes pixel stairs. Flat paint and the result after
                // switching the effect back off must keep their original colours.
                front.position.z=1;
                front.rotation.z=.32;
                const platePixels=async options=>{
                    engine.draw(scene,camera,overlay,hud,sun,{intensity:0},null,world,null,null,0,0,1,performance.now(),options);
                    read.drawImage(view,0,0);
                    const rgba=read.getImageData(0,0,192,192).data;
                    await gpu.device.queue.onSubmittedWorkDone();
                    return rgba;
                };
                const plain=await platePixels(), smooth=await platePixels({smoothing:true});
                const ink=await platePixels({comic:true}), both=await platePixels({comic:true,smoothing:true});
                const restored=await platePixels();
                if(!ink.some((v,i)=>v<plain[i]-5)||!both.some((v,i)=>v<smooth[i]-5)||!both.some((v,i)=>v!==ink[i]))
                    throw Error('missing ink or smoothing pass');
                // A neutral print darkens each colour channel by the same factor.
                for(let i=0;i<plain.length;i+=4){
                    for(let c=0;c<3;c++){
                        const j=i+(c+1)%3;
                        if(ink[i+c]>plain[i+c]+1||Math.abs(ink[i+c]*plain[j]-ink[j]*plain[i+c])>255)
                            throw Error('comic changed the original colour');
                    }
                }
                front.rotation.z=0;
                let changed=0;
                for(let y=2;y<190;y++)for(let x=2;x<190;x++){
                    const p=4*(y*192+x);
                    if(plain[p]!==restored[p])throw Error('smoothing leaked into normal rendering');
                    if(Math.abs(smooth[p]-plain[p])<=1)continue;
                    const neighbours=[0,-1,1,-2,2,-192,192,-384,384].map(offset=>plain[p+4*offset]);
                    const lo=Math.min(...neighbours),hi=Math.max(...neighbours);
                    if(smooth[p]<lo-1||smooth[p]>hi+1)throw Error('smoothing exceeded the local colour range');
                    if(smooth[p]>lo&&smooth[p]<hi)changed++;
                }
                if(changed<60)throw Error('no visible smoothing along the diagonal edges');
                // The nearer translucent pane must dominate the centre
                // pixel from either side. Move only the camera between draws.
                plate.position.set(0,0,0);
                plate.rotation.y=0;
                for(const pane of [front,back]){
                    pane.scale.setScalar(6);
                    pane.position.z=pane===front?1:-1;
                    Object.assign(pane.material,{side:T.DoubleSide,transparent:true,opacity:.65,depthWrite:false});
                }
                for(const side of [-1,1,-1]){
                    camera.position.set(0,0,side*3);
                    camera.lookAt(plate.position);
                    engine.draw(scene,camera,overlay,hud,sun,{intensity:0},null,world,null,null,0,0,1,performance.now());
                    read.drawImage(view,0,0);
                    const [r,g]=read.getImageData(96,96,1,1).data;
                    if((g-r)*side<15)throw Error('wrong alpha order '+side+' '+[r,g]);
                    await gpu.device.queue.onSubmittedWorkDone();
                }
                // Four lamps behind the eye can outrank the one lighting the wall.
                back.visible=false;
                front.material=new T.MeshLambertMaterial({color:0x808080});
                world.lights.push([3,0,17],[-3,0,17],[4,0,17],[-4,0,17],[0,0,2.4]);
                const wall=async z=>{
                    camera.position.z=z;
                    camera.lookAt(plate.position);
                    fixtures.update(world,false,0);
                    return (await platePixels())[4*(96*192+96)];
                };
                const far=await wall(12), near=await wall(8);
                world.lights.pop();
                const dark=await wall(8);
                if(Math.abs(far-near)>3 || near-dark<18)
                    throw Error('unstable wall lamp '+[far,near,dark]);
                if(gpu.error())throw Error(gpu.error());
            } finally {fixtures.texture.dispose();engine.dispose()}
            return true;
        }`)
		t.Log("Verified WebGPU alpha order, coplanar faces, distant relief, edge-only smoothing and wall lamps")
	}
	// OpenGame allows local UI actions but blocks HTML form submission.
	page.MustNavigate(server.URL + "/embedded-chat")
	page.MustWaitLoad()
	page.MustEval(`async () => {
        const {roster,teamFeed} = await import('/js/desktop/apps/voxel-territory/online-menu.js');
        const layer = document.querySelector('main'), sent = [];
        const eu = 'https://auragobot.de', us = 'https://us.auragobot.de';
        const calls = [], tabs = [];
        let release;
        const pending = new Promise(resolve => release = resolve);
        window.open = url => tabs.push(url);
        window.fetch = async url => {
            calls.push(url);
            if (url === eu + '/v1/info') await pending;
            else if (url !== us + '/v1/info') throw Error('Unexpected game host');
            return Response.json({version:'dev', index:url.startsWith(us) ? 6 : 0, teamSize:8});
        };
        const lobby = server => roster(layer, k => k, server, {team:0,role:0}, () => {}, () => {});
        const buttons = () => layer.querySelectorAll('.vt-region');
        await lobby();
        buttons()[1].click();
        if (tabs.length !== 1 || tabs[0] !== us + '/play/?lang=de#multiplayer' || calls.length)
            throw Error('Desktop must open only the requested region without contacting either host');
        const loading = lobby(eu);
        await buttons()[1].onclick();
        release();
        await loading;
        if (!buttons()[1].disabled || !layer.querySelector('.vt-netStatus').textContent.includes('mapName6') ||
            calls.join() !== [eu+'/v1/info',us+'/v1/info'].join() || tabs.length !== 1)
            throw Error('Stale region response or popup in embedded lobby');
        await lobby(location.origin);
        if (buttons().length) throw Error('A private host must not advertise other servers');
        let closed = 0;
        teamFeed(document.body, k => k).open(layer, (k, m) => sent.push([k, m.text]), () => closed++);
        layer.querySelector('input').value = '  Ready  ';
        layer.querySelector('.vt-launch').click();
        if (closed !== 1 || JSON.stringify(sent) !== '[["chat","Ready"]]') throw Error('Embedded chat submission');
    }`)
	page.MustNavigate(server.URL + "/fixture")
	page.MustWait(`()=>window.loaded`)
	check := func() {
		t.Helper()
		if errors := page.MustEval(`()=>errors.join('\n')`).Str(); errors != "" {
			t.Fatal(errors)
		}
	}
	shot := func(name string) {
		if os.Getenv("AURAGO_VT_SURVEY") != "1" {
			return
		}
		page.MustEval(`()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true))))`)
		path := filepath.Join("reports", "voxel-territory", name+".png")
		if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
			t.Fatal(err)
		}
		page.MustScreenshot(path)
	}
	check()
	page.MustWait(`()=>vt()?.mode==='menu'&&document.querySelector('.vt-canvas').width>300`)
	if !page.MustEval(`()=>vt().teamSize===16&&
        document.querySelector('.vt-size[aria-pressed=true]')?.textContent==='16 × 16'&&
        document.querySelector('.vt-lobby')?.dataset.mood==='night'&&
        getComputedStyle(document.querySelector('.vt-canvas')).filter.includes('grayscale(1)')&&
        getComputedStyle(document.querySelector('.vt-sheet')).filter==='none'`).Bool() {
		t.Fatal("expected a full roster and monochrome footage behind the menu")
	}
	if page.MustElement(".vt-music").MustAttribute("aria-pressed") == nil {
		t.Fatal("missing music toggle")
	}
	if !page.MustEval(`()=>document.querySelector('.vt-music').getAttribute('aria-pressed')==='true'`).Bool() {
		page.MustElement(".vt-music").MustClick()
	}
	// Allow the 201-second stereo track to decode during shader compilation.
	page.Timeout(time.Minute).MustWait(`()=>menuTracks.length===1&&menuTracks[0].source.context.state==='running'`)
	if !page.MustEval(`()=>{const b=menuTracks[0].source.buffer;
        if(Math.abs(b.duration-201)>.02||b.numberOfChannels!==2)return false;
        const samples=b.getChannelData(0);
        const peak=(a,z)=>samples.subarray(a*b.sampleRate,z*b.sampleRate).reduce((v,x)=>Math.max(v,Math.abs(x)),0);
        return peak(178,188)>.02&&peak(190,197)>.0005&&peak(200.5,201)<.001;
    }`).Bool() {
		t.Fatal("menu theme is missing its final accent or quiet ending")
	}
	shot("menu")
	if os.Getenv("AURAGO_VT_FULL_THEME") == "1" {
		page.MustWait(`()=>menuTracks[0].source.context.currentTime-menuTracks[0].at>203`)
		t.Log("Played the full title and crossed the loop boundary")
	}
	if os.Getenv("AURAGO_VT_SURVEY") == "1" || os.Getenv("AURAGO_VT_AUDIO") == "1" {
		decoded := page.MustEval(`async()=>{
            const ctx=new OfflineAudioContext(2,1,48000);
            const {audio}=await(await fetch('/js/vendor/voxel-territory/manifest.json')).json();
            const files=Object.keys(audio);
            const beds=new Set('sea wind ridge rain works rail frost crypt passage'.split(' ').map(id=>'foley/'+id+'.ogg'));
            const grenades=['','-2','-3','-4'].map(take=>'foley/hand-grenade'+take+'.ogg');
            const reports=['luger','mp40','thompson','k43','mg42'].map(id=>'foley/shot-'+id+'.ogg');
            const falls=['','-2','-3','-4','-5'].map(take=>'foley/fall'+take+'.ogg');
            const impacts=['rocket','mortar'].flatMap(id=>['','-2','-3','-4','-5'].map(t=>'foley/'+id+'-impact'+t+'.ogg'));
            const reloads=['carbine','pistol','compact','scope','heavy'].map(id=>'foley/reload-'+id+'.ogg');
            const contacts=['stone','wood','metal','glass','dirt','snow','water'].map(id=>'foley/strike-'+id+'.ogg');
            contacts.push('foley/near-head.ogg');
            const distinct=[...contacts,...reports,...falls,...grenades,...impacts,...reloads,'foley/grenade-impact.ogg','foley/grenade-soft.ogg',
                'foley/mortar-launch.ogg','foley/blast-dry.ogg','foley/rocket-launch.ogg','foley/blast-heavy.ogg'];
            if(!distinct.every(path=>audio[path])||new Set(distinct.map(path=>audio[path].sha256)).size!==distinct.length)
                throw Error('missing or duplicate gunshot, collapse, launch, impact or explosion sound');
            for(const pair of [['rocket-launch','shot2'],['mortar-impact','blast-heavy'],['gas-grenade','vent']]){
                const [grenade,other]=pair.map(id=>audio['foley/'+id+'.ogg']);
                if(!grenade||!other||grenade.sha256===other.sha256)throw Error('missing ordnance recording '+pair[0]);
            }
            if(!audio['foley/projector.ogg']||!audio['music/briefing.ogg']||!audio['music/training.ogg'])throw Error('missing film sound');
            for(const lang of ['en','de']){
                for(let id=0;id<10;id++)if(!audio['briefing/'+lang+'-'+id+'.ogg'])throw Error('missing film narration');
                if(files.filter(p=>p.startsWith('tunnel/'+lang+'-')).length!==13 ||
                   files.filter(p=>p.startsWith('tunnel/'+lang+'-fight-')).length!==6)throw Error('missing tunnel voices');
                const warnings=['','-2','-3','-4'].map(suffix=>audio['warning/'+lang+'-grenade'+suffix+'.ogg']);
                if(!warnings.every(Boolean)||new Set(warnings.map(w=>w.sha256)).size!==4)throw Error('missing or duplicate grenade warning');
                    if(files.filter(p=>p.startsWith('radio/'+lang+'-aside-')).length!==25)throw Error('missing radio chatter');
                for(let n=17;n<=20;n++)if(!audio['pain/'+lang+'-'+n+'.ogg'])throw Error('missing wounded voice '+lang+n);
            }
            const tools=['ratchet','handsaw','hammer'].map(id=>'foley/'+id+'.ogg');
            const physical=['trunk-snap','pressure','pack-medical','pack-ammo'].map(id=>'foley/'+id+'.ogg');
            if(!physical.every(path=>audio[path])||new Set(physical.map(path=>audio[path].sha256)).size!==4)
                throw Error('missing or duplicate physical effect');
            if(!audio['foley/helmet.ogg']||!tools.every(path=>audio[path]))throw Error('missing repair or helmet audio');
            const endings=['music/dawn.ogg','music/iron.ogg'];
            if(!endings.every(path=>audio[path])||audio[endings[0]].sha256===audio[endings[1]].sha256)
                throw Error('missing distinct victory cues');
            const calls='start medic supply here help yes no done lost revived thanks win defeat last thirty contact airstrike tank-repair tank-stop wagon-repair wagon-stop depot-guard depot-defuse'.split(' ');
            for(const lang of ['en','de'])for(const code of calls){
                const count=code==='airstrike'?3:['thirty','win','defeat'].includes(code)?5:4;
                const variants=Array.from({length:count},(_,i)=>audio['radio/'+lang+'-'+code+(i?'-'+(i+1):'')+'.ogg']?.sha256);
                if(!variants.every(Boolean)||new Set(variants).size!==count)throw Error('missing radio variants '+lang+' '+code);
            }
            for(let i=1;i<=16;i++)if(!audio['pain/'+i+'.ogg'])throw Error('missing wounded voice '+i);
            for(let i=1;i<=8;i++)if(!audio['pain/hit-'+i+'.ogg'])throw Error('missing hit voice '+i);
            // Overlap fetch and decode while the flyover is rendering. Keep
            // the number of decoded buffers in flight bounded on CI.
            async function checkClip(path){
                const response=await fetch('/3d/voxel-territory/'+path);
                if(!response.ok)throw Error(path);
                const clip=await ctx.decodeAudioData(await response.arrayBuffer());
                if(path.startsWith('briefing/')){
                    const [min,max]=path.endsWith('-9.ogg')?[26,34]:[10,17.6];
                    if(clip.duration<min||clip.duration>max)throw Error('film speech length '+path);
                }
                if(path.startsWith('pain/hit-')){
                    if(clip.duration<0.18||clip.duration>0.35)throw Error('invalid hit reflex '+path);
                }else if(path.startsWith('pain/rise-')){
                    if(clip.duration<0.4||clip.duration>1.5)throw Error('invalid recovery effort '+path);
                }else if(path.startsWith('pain/')&&(clip.duration<1.2||clip.duration>9))throw Error('invalid voice '+path);
                if(path.startsWith('medic/')&&clip.duration>3.5)throw Error('medic line outlasts treatment '+path);
                const broadcast=path.startsWith('music/valve-');
                const stereo=(path.startsWith('music/')&&!broadcast)||beds.has(path);
                if(clip.duration<.01||clip.numberOfChannels!==(stereo?2:1))throw Error('audio format '+path);
                for(let ch=0;ch<clip.numberOfChannels;ch++){
                    const samples=clip.getChannelData(ch);
                    if(!samples.every(v=>Number.isFinite(v)&&Math.abs(v)<1)||!samples.some(v=>Math.abs(v)>.035))
                        throw Error('silent or clipped channel '+path);
                    if(path==='foley/post-radio.ogg'&&(Math.abs(clip.duration-10)>.002||Math.abs(samples[0]-samples.at(-1))>.065))
                        throw Error('field radio loop duration or seam');
                    if(broadcast&&(Math.abs(clip.duration-30)>.002||Math.abs(samples[0]-samples.at(-1))>.065))
                        throw Error('valve radio loop duration or seam '+path);
                    if(tools.includes(path)&&(clip.duration<4||Math.abs(samples[0]-samples.at(-1))>.065))
                        throw Error('broken repair loop '+path);
                    if(contacts.includes(path)){
                        const count=['foley/strike-metal.ogg','foley/strike-wood.ogg','foley/strike-stone.ogg'].includes(path)?6:5;
                        if(samples.length!==count*24000)throw Error('wrong slot count '+path);
                        const takes=new Set();
                        for(let i=0;i<samples.length;i+=24000){
                            const attack=samples.subarray(i,i+1920);
                            if(!attack.some(v=>Math.abs(v)>.12)||samples.subarray(i+22200,i+24000).some(v=>Math.abs(v)>.002))
                                throw Error('late or overlapping contact '+path);
                            takes.add(attack.join(','));
                        }
                        if(takes.size!==count)throw Error('duplicate contact '+path);
                    }
                    if(reports.includes(path)&&(clip.duration>=1||!samples.subarray(0,clip.sampleRate*.02).some(v=>Math.abs(v)>.15)))
                        throw Error('late or extended firearm report '+path);
                    if(falls.includes(path)&&(clip.duration<2||!samples.subarray(0,clip.sampleRate*.08).some(v=>Math.abs(v)>.05)
                        ||samples.subarray(-480).some(v=>Math.abs(v)>.015)))throw Error('late or truncated collapse '+path);
                    if(path==='foley/rocket-launch.ogg'&&!samples.subarray(0,2400).some(v=>Math.abs(v)>.15))
                        throw Error('late rocket launch');
                    if(impacts.includes(path)&&(clip.duration<1.7||!samples.subarray(0,clip.sampleRate*.02).some(v=>Math.abs(v)>.15)))
                        throw Error('late or truncated ordnance impact '+path);
                    if(reloads.includes(path)&&(clip.duration<1||!samples.subarray(0,clip.sampleRate*.1).some(v=>Math.abs(v)>.1)))
                        throw Error('late or truncated reload '+path);
                    if(path==='foley/mortar-launch.ogg'&&(clip.duration<2||!samples.subarray(0,clip.sampleRate*.1).some(v=>Math.abs(v)>.1)
                        ||samples.subarray(0,clip.sampleRate*.21).some(v=>Math.abs(v)>.4)
                        ||!samples.subarray(clip.sampleRate*.22,clip.sampleRate*.26).some(v=>Math.abs(v)>.55)))
                        throw Error('missing mortar slide or mistimed ignition');
                    if(grenades.includes(path)&&(clip.duration<5.9||clip.duration>6.001||
                        !samples.subarray(0,960).some(v=>Math.abs(v)>.15)))throw Error('late or truncated grenade '+path);
                    if(path==='foley/dry-fire.ogg'&&(clip.duration>.2||!samples.subarray(0,1200).some(v=>Math.abs(v)>.12)))
                        throw Error('late or repeated trigger click');
                    if(path==='music/promotion.ogg'&&(clip.duration<2||clip.duration>3.2))
                        throw Error('incomplete or overlong promotion cue');
                    if(path==='foley/helmet.ogg'&&clip.duration>.25)throw Error('long helmet cue');
                    if(beds.has(path)&&(clip.duration<15||Math.abs(samples[0]-samples.at(-1))>.065))
                        throw Error('broken ambience seam '+path);
                    if(endings.includes(path)&&(Math.abs(clip.duration-15)>.02||
                        samples.subarray(-4800).some(v=>Math.abs(v)>.002)))
                        throw Error('missing orchestral release '+path);
                }
            }
            const pending=files.values();
            await Promise.all(Array.from({length:8},async()=>{
                for(const path of pending)await checkClip(path);
            }));
            return files.length;
        }`).Int()
		if decoded != 507 {
			t.Fatalf("expected 507 audio clips, got %d", decoded)
		}
		t.Logf("Decoded %d audio clips", decoded)
	}
	check()
	page.MustEval(`()=>click('.vt-gear')`)
	page.Timeout(15 * time.Second).MustWait(`()=>document.querySelectorAll('.vt-bind').length===19`)
	if !page.MustEval(`()=>Array.from(document.querySelectorAll('.vt-bind')).some(b=>
        b.textContent==='T' && b.parentElement.textContent.includes('Schubsen'))`).Bool() {
		t.Fatal("missing default shove binding")
	}
	if !page.MustEval(`()=>{const q=document.querySelector('.vt-quality');
        return document.querySelector('.vt-dialog .vt-hint').textContent.includes(vt().graphics.backend)&&
            document.querySelector('.vt-byline').textContent.includes('AuraGo contributors · antibyte')&&
            q?.value==='4'&&q.options.length===5&&q.options[4].text.includes('50 FPS')&&
            !q.disabled&&!document.querySelector('.vt-raytracing').checked&&
            document.querySelector('.vt-raytracing').disabled===!vt().graphics.rayAvailable&&
            q.options[3].disabled===!vt().graphics.ultraAvailable&&vt().graphics.fps===0&&
            (!vt().graphics.ultraAvailable||vt().graphics.level===3)}`).Bool() {
		t.Fatal("automatic graphics, renderer capabilities or menu timing mismatch")
	}
	if native && !page.MustEval(`()=>vt().graphics.backend==='WebGPU'&&vt().graphics.traced&&vt().graphics.submissions>0&&
        vt().graphics.rayAvailable&&vt().graphics.rayReady===false&&!vt().graphics.rays&&
        shaderCounts.total>0&&shaderCounts.ray===0&&shaderCounts.smoothing===0&&shaderCounts.comic===0`).Bool() {
		t.Fatalf("expected classic WebGPU without ray shader preparation, got %s", page.MustEval(`()=>JSON.stringify(vt().graphics)`).Str())
	}
	if !native && !benchmark && page.MustEval(`()=>vt().graphics.backend`).Str() != "WebGL 2" {
		t.Fatal("WebGL fallback not selected")
	}
	shot("graphics")
	comic := os.Getenv("AURAGO_VT_COMIC") == "1"
	smoothing := os.Getenv("AURAGO_VT_SMOOTHING") == "1"
	if !page.MustEval(`(print,smooth)=>{
        const c=document.querySelector('.vt-comic'),s=document.querySelector('.vt-smoothing');
        if(!c||!s||c.checked||s.checked||!c.labels[0].textContent.includes('Comic')||
            !s.labels[0].textContent.includes('Kantenglättung'))return false;
        s.labels[0].click();if(!s.checked)return false;
        c.labels[0].click();if(!c.checked||!s.checked)return false;
        const r=document.querySelector('.vt-raytracing'),q=document.querySelector('.vt-quality');
        if(!r.labels[0].textContent.includes('Raytracing'))return false;
        if(!r.disabled){
            r.labels[0].click();
            if(!r.checked||!q.disabled||q.value!=='3'||!c.checked||!s.checked)return false;
            r.click();
            if(r.checked||q.disabled||q.value!=='4'||!c.checked||!s.checked)return false;
        }
        if(!print)c.click();
        if(!smooth)s.click();
        return c.checked===print&&s.checked===smooth;
    }`, comic, smoothing).Bool() {
		t.Fatal("expected independent settings for classic quality, RT4, ink and smoothing")
	}
	if !page.MustEval(`()=>{const box=document.querySelector('.vt-showFps');
        if(!box||box.checked||!box.labels[0].textContent.includes('FPS'))return false;
        box.labels[0].click();return box.checked}`).Bool() {
		t.Fatal("expected an opt-in frame counter with a clickable label")
	}
	quality := func(value, level int) {
		t.Helper()
		page.MustEval(`value=>{const q=document.querySelector('.vt-quality');
            q.value=value;q.dispatchEvent(new Event('change'));click('.vt-launch')}`, value)
		page.Timeout(time.Minute).MustWait(`(value,level)=>vt().graphics.choice===value&&vt().graphics.level===level`, value, level)
		check()
	}
	initial := page.MustEval(`()=>vt().graphics.level`).Int()
	quality(1, 1)
	page.MustEval(`()=>click('.vt-gear')`)
	if initial == 3 {
		quality(3, 3)
		if page.MustEval(`()=>vt().graphics.rays`).Bool() {
			t.Fatal("manual Ultra enabled ray tracing")
		}
		shot("ultra")
		page.MustEval(`()=>click('.vt-gear')`)
		if native {
			if !page.MustEval(`()=>vt().graphics.rayAvailable&&!vt().graphics.rayReady&&shaderCounts.ray===0`).Bool() {
				t.Fatal("classic presets must keep ray tracing selectable without compiling it")
			}
			t.Logf("Classic startup shader modules %d", page.MustEval(`()=>shaderCounts.total`).Int())
			page.MustEval(`()=>{click('.vt-raytracing');click('.vt-launch')}`)
			page.Timeout(time.Minute).MustWait(`()=>vt().mode==='menu'&&(vt().graphics.rays||!vt().graphics.rayAvailable)`)
			if !page.MustEval(`()=>vt().graphics.rayReady&&vt().graphics.rays&&vt().graphics.rtTier===4&&shaderCounts.ray===1`).Bool() {
				t.Fatalf("fixed ray tracing did not start at RT4: %s", page.MustEval(`()=>JSON.stringify([vt().graphics,shaderCounts])`).Str())
			}
			if !page.MustEval(`(print,smooth)=>shaderCounts.comic===Number(print)&&shaderCounts.smoothing===Number(smooth)`, comic, smoothing).Bool() {
				t.Fatal("expected only the selected screen shaders, reused across classic and ray-traced frames")
			}
			shot("raytracing")
			if !page.MustEval(`()=>menuTracks.length===1`).Bool() {
				t.Fatal("switching graphics restarted the title")
			}
			page.MustEval(`async()=>{menuTracks.length=0;await start()}`)
			page.Timeout(time.Minute).MustWait(`()=>menuTracks.length===1`)
			page.Timeout(time.Minute).MustWait(`()=>vt()?.mode==='menu'&&vt().graphics.submissions>0`)
			if !page.MustEval(`()=>vt().graphics.choice===5&&vt().graphics.rayReady&&vt().graphics.rtTier===4&&shaderCounts.ray===1`).Bool() {
				t.Fatal("saved ray tracing did not prepare before the first menu frame")
			}
			t.Logf("Ray tracing startup shader modules %d", page.MustEval(`()=>shaderCounts.total`).Int())
			page.MustEval(`()=>click('.vt-gear')`)
			if !page.MustEval(`()=>{const r=document.querySelector('.vt-raytracing'),q=document.querySelector('.vt-quality');
                if(!r.checked||!q.disabled)return false;
                r.click();return !q.disabled&&q.value==='3'}`).Bool() {
				t.Fatal("clearing RT4 did not restore the saved classic preset")
			}
		}
	}
	quality(4, initial)
	if page.MustEval(`()=>vt().graphics.rays||vt().graphics.rtTier>0`).Bool() {
		t.Fatal("automatic mode retained ray tracing after the checkbox was cleared")
	}
	t.Logf("Initial rendering settings %s", page.MustEval(`()=>JSON.stringify(vt().graphics)`).Str())
	// Keep the full-size quality probes, surveys and hardware measurements.
	// Reuse the compact desktop viewport for input checks on software WebGL.
	compact := !native && !benchmark && os.Getenv("AURAGO_VT_SURVEY") != "1" && os.Getenv("AURAGO_VT_POINTER") != "1"
	inputTimeout := 5 * time.Second
	if compact {
		// On SwiftShader, an Ultra frame can stall the main thread longer
		// than a UI transition. Use the actual low preset for interaction.
		page.MustEval(`()=>click('.vt-gear')`)
		quality(0, 0)
		inputTimeout = 15 * time.Second
		page.MustSetViewport(820, 570, 1, false)
		// Lower only the WebGL backing resolution. Keep the HUD and hit
		// targets at the original CSS size while the real worker advances.
		page.MustEval(`()=>{Object.assign(document.querySelector('.vt-canvas').style,{
            width:'50%',height:'50%',transformOrigin:'0 0',transform:'scale(2)'})}`)
	}
	if !page.MustEval(`()=>{const delay=()=>document.querySelectorAll('.vt-toggles select')[1];
        if(delay()?.selectedOptions[0]?.textContent!=='10 s'||!delay().getAttribute('aria-label'))return false;
        delay().selectedIndex=1;delay().dispatchEvent(new Event('change'));
        click('.vt-option',3);
        if(delay())return false;
        click('.vt-option',4);
        if(delay()?.selectedOptions[0]?.textContent!=='3 s')return false;
        click('.vt-option',0);
        if(delay()?.selectedOptions[0]?.textContent!=='3 s')return false;
        delay().selectedIndex=0;delay().dispatchEvent(new Event('change'));
        return true}`).Bool() {
		t.Fatal("respawn delay must persist across round types and stay hidden in single-life games")
	}
	// Exercise both briefing sizes, then use an eight-player side for the
	// checkpoint. The later spectator session saves a separate preference.
	if !page.MustEval(`()=>{click('.vt-option',4);
        const large=document.querySelector('.vt-task').textContent.includes('32');
        click('.vt-size',0);
        const small=document.querySelector('.vt-task').textContent.includes('16');
        click('.vt-option',0);
        return large&&small&&vt().teamSize===8}`).Bool() {
		t.Fatal("briefing does not reflect team size")
	}
	if !page.MustEval(`()=>{const seen=new Set();
        for(let i=0;i<5;i++){
            click('.vt-roles .vt-option',i);
            const task=document.querySelector('.vt-roleTask');
            if(!task?.offsetHeight||task.textContent.length<24||task.textContent.includes('voxel_territory.'))return false;
            seen.add(task.textContent);
        }
        click('.vt-roles .vt-option',2);
        return seen.size===5}`).Bool() {
		t.Fatal("class selection did not explain each role")
	}
	if !page.MustEval(`()=>menuTracks.length===1&&document.querySelector('.vt-music').getAttribute('aria-pressed')==='true'`).Bool() {
		t.Fatal("settings or class selection restarted the title")
	}
	page.MustElement(".vt-music").MustClick()
	page.MustWait(`()=>document.querySelector('.vt-music').getAttribute('aria-pressed')==='false'`)
	page.MustElement(".vt-music").MustClick()
	page.MustWait(`()=>menuTracks.length===2`)
	page.MustElement(".vt-launch").MustClick()
	page.Timeout(25 * time.Second).MustWait(`()=>vt().mode==='film' && vt().film.time>.65 && vt().tick===0 &&
        vt().film.voice==='briefing/de-0' && document.querySelector('.vt-titles')?.width>300 &&
        getComputedStyle(document.querySelector('.vt-canvas')).filter.includes('grayscale')`)
	shot("film-start")
	page.Timeout(18 * time.Second).MustWait(`()=>vt().film?.time>6.5 && vt().tick===0`)
	shot("film-orders")
	page.Timeout(32 * time.Second).MustWait(`()=>vt().mode==='play' && vt().tick>0`)
	t.Log("First briefing played through with the simulation clock frozen")
	page.MustWait(`()=>vt()?.actors===16&&vt().tick>10&&document.querySelector('.vt-objective').textContent.length>0`)
	check()
	if !page.MustEval(`()=>vt().wasm.view && vt().wasm.simulation`).Bool() {
		t.Fatal("WebAssembly inactive in the renderer or match worker")
	}
	if page.MustEval(`()=>document.querySelector('.vt-film')!==null||getComputedStyle(document.querySelector('.vt-canvas')).filter!=='none'`).Bool() {
		t.Fatal("newsreel effect leaked into gameplay")
	}
	t.Log("WebAssembly active in view and simulation")
	if !page.MustEval(`() => {
            const face = document.querySelector('.vt-portrait'), dial = document.querySelector('.vt-mini');
            if (!face?.classList.contains('vt-pixels') || !dial || !face.offsetWidth || !dial.offsetWidth || dial.offsetWidth !== dial.offsetHeight) return false;
            if (!document.querySelector('.vt-meter').textContent.includes('1/3')) return false;
            const pixels = face.getContext('2d').getImageData(0, 0, face.width, face.height).data;
            return pixels[3] < 16 && pixels[4 * (face.height * face.width / 2 + face.width / 2) + 3] > 200 &&
                document.querySelector('.vt-hp').textContent.endsWith(' HP');
        }`).Bool() {
		t.Fatal("expected a round compass, stage counter and voxel portrait with an opaque face")
	}
	page.Timeout(20 * time.Second).MustWait(`()=>{const fps=document.querySelector('.vt-fps');
        const time=document.querySelector('.vt-timer').getBoundingClientRect();
        return fps?.offsetWidth>0&&fps.getBoundingClientRect().top>=time.bottom&&
            vt().graphics.fps>0&&fps.textContent===vt().graphics.fps+' FPS'}`)
	shot("play")
	// Withhold only the presentation signal. The normal receipt messages
	// must not allow stale sprint input to advance during a rendering stall.
	page.MustWait(`()=>window.presentedTick>0`)
	page.MustEval(`()=>{window.heldFrame=null;window.holdPose=true}`)
	page.Timeout(10 * time.Second).MustWait(`()=>!!window.heldFrame`)
	time.Sleep(350 * time.Millisecond)
	if !page.MustEval(`() => {
        const ahead=vt().tick-window.presentedTick;
        window.holdPose=false;
        window.heldWorker.postMessage(window.heldFrame);
        window.resumeTick=window.heldFrame.tick;
        window.heldWorker=window.heldFrame=null;
        return ahead>0 && ahead<=6;
    }`).Bool() {
		t.Fatal("simulation exceeded the six-step presentation budget")
	}
	page.Timeout(10 * time.Second).MustWait(`()=>vt().tick>window.resumeTick+6`)
	t.Log("Simulation bounded during display stall and resumed after presentation")
	if comic {
		shot("comic")
	} else if smoothing {
		shot("smoothing")
	}
	for i, name := range []string{"smoke", "smoke-inside"} {
		page.MustEval(`d=>{window.screenDistance=d; window.cloudTick=0}`, 8-8*i)
		page.Timeout(12 * time.Second).MustWait(`()=>window.cloudTick>0&&vt().tick>=window.cloudTick`)
		page.MustEval(`()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))`)
		if native && !page.MustEval(`()=>vt().graphics.backend==='WebGPU'&&vt().graphics.volumes>0`).Bool() {
			t.Fatal("WebGPU smoke volume missing")
		}
		shot(name)
		check()
	}
	page.MustEval(`()=>{window.screenDistance=null}`)
	restartMatch := func() {
		t.Helper()
		page.MustEval(`()=>{key('Escape');click('.vt-modal button',4)}`)
		page.MustWait(`()=>vt().mode==='menu'&&!vt().worker`)
		page.MustEval(`()=>click('.vt-launch')`)
		page.MustWait(`()=>vt().mode==='play'&&vt().actors===16&&vt().tick>10`)
	}
	if compact {
		// The worker keeps advancing during slow software-rendered smoke
		// frames. Start input checks with a fresh, controllable player.
		restartMatch()
	}
	// Deliver both pointer and compatibility mouse events, with a cursor
	// warp between two genuine reports. Only the latter should affect aim.
	page.MustEval(`() => {
        window.beforeTurn=vt().player;
        key('ShiftLeft');key('KeyW');key('KeyD');
        const pointer=new PointerEvent('pointermove',{pointerType:'mouse',movementX:1044});
        const mouse=new MouseEvent('mousemove',{movementX:1044});
        Object.defineProperty(pointer,'timeStamp',{value:mouse.timeStamp});
        Object.defineProperty(pointer,'getCoalescedEvents',{value:()=>[28,1024,-8].map(movementX=>
            ({movementX,movementY:0,timeStamp:mouse.timeStamp}))});
        document.dispatchEvent(pointer);
        document.dispatchEvent(mouse);
        key('KeyD',false);key('KeyA');
        document.dispatchEvent(new MouseEvent('mousemove',{movementX:-1270,movementY:720}));
        for(const code of ['KeyA','KeyW','ShiftLeft'])key(code,false);
    }`)
	page.Timeout(inputTimeout).MustWait(`() => {
        const {player:p,eye}=vt(), diff=a=>Math.atan2(Math.sin(a),Math.cos(a));
        return Math.abs(diff(p.yaw-beforeTurn.yaw)-.044)<1e-6&&Math.abs(p.pitch-beforeTurn.pitch)<1e-6&&
            Math.abs(diff(eye.yaw-p.yaw))<.001&&Math.hypot(eye.x-p.x,eye.z-p.z)<.1;
    }`)
	t.Log("Rapid sprint reversal preserved the intended turn in the worker and displayed camera")
	page.MustEval(`()=>{key("KeyC");key("KeyC",false)}`)
	page.Timeout(inputTimeout).MustWait(`()=>vt().player.height===1.18`)
	page.MustEval(`()=>{key("KeyC");key("KeyC",false)}`)
	page.Timeout(inputTimeout).MustWait(`()=>vt().player.height===1.75`)
	page.MustEval(`()=>{key("Digit7");key("Digit7",false)}`)
	page.Timeout(max(inputTimeout, 6*time.Second)).MustWait(`()=>vt().player.slot===10 && document.querySelector('.vt-count').textContent.includes('Mine')`)
	page.Timeout(inputTimeout).MustWait(`()=>document.querySelector('.vt-notice').textContent.includes('Mine legen')`)
	shot("engineer")
	page.MustEval(`()=>{const c=document.querySelector('.vt-canvas');
        for(const type of ['mousedown','mouseup']) c.dispatchEvent(new MouseEvent(type,{bubbles:true,button:0}))}`)
	page.Timeout(inputTimeout).MustWait(`()=>vt().mineCount>=1 && vt().player.charge<.7`)
	page.MustEval(`()=>{key("Digit2");key("Digit2",false)}`)
	page.Timeout(inputTimeout).MustWait(`()=>vt().player.slot===2&&vt().player.pistol===8`)
	page.MustEval(`()=>{key("Digit3");key("Digit3",false)}`)
	if !page.MustEval(`()=>vt().player.role===2`).Bool() {
		t.Fatal("class selection lost on deployment")
	}
	page.MustEval(`()=>key("KeyQ")`)
	page.Timeout(inputTimeout).MustWait(`()=>vt().player.lean<-.1`)
	page.MustEval(`()=>{key("KeyQ",false);window.initialPos=vt().player;key("KeyW")}`)
	page.MustWait(`()=>Math.hypot(vt().player.x-initialPos.x,vt().player.z-initialPos.z)>.14`)
	page.MustEval(`()=>{key('KeyW',false);key('Tab')}`)
	page.MustWait(`()=>document.querySelectorAll('.vt-score').length===16`)
	page.MustEval(`()=>{key('Tab');key('KeyL');click('.vt-modal button',3)}`)
	// Slow software rendering can leave the squad fighting for many seconds
	// during the preceding checks. Issue both orders before the first losses.
	restartMatch()
	page.MustEval(`()=>key('KeyG')`)
	page.MustWait(`()=>vt().mode==='map'`)
	shot("supplies")
	page.MustElement(".vt-fullmap").MustClick()
	page.Timeout(10 * time.Second).MustWait(`()=>vt().mode==='play'&&vt().order?.ids.length===2`)
	page.MustEval(`()=>{window.radioTest=[];window.beforeV=vt();key('KeyW');key('KeyV')}`)
	// Advance beyond the worker's six-tick presentation limit with the menu still open.
	page.Timeout(inputTimeout).MustWait(`()=>vt().mode==='radio'&&vt().tick>beforeV.tick+12&&
        vt().frames>beforeV.frames+1&&Math.hypot(vt().player.x-beforeV.player.x,vt().player.z-beforeV.player.z)>.1`)
	page.MustEval(`()=>key('KeyW',false)`)
	page.Timeout(inputTimeout).MustWait(`()=>vt().mode==='radio'&&vt().player.speed<.05`)
	shot("live-radio")
	page.MustEval(`()=>{
        const digits=()=>Array.from(document.querySelectorAll('.vt-modal kbd'),k=>k.textContent).join('');
        key('Digit5');key('Digit5',false);
        if(digits()!=='1234') throw Error('radio shortcuts or invalid choice');
        click('.vt-modal button',3);
        for(const code of ['Digit3','Numpad2','Digit1']){
            key('KeyV');key(code);
            window.dispatchEvent(new KeyboardEvent('keydown',{code,repeat:true}));
            key(code,false);key('KeyV',false);
        }
        if(radioTest.join()!=='help,here,supply,medic')throw Error('wrong radio or weapon command '+radioTest);
        delete window.radioTest;
    }`)
	page.Timeout(10 * time.Second).MustWait(`()=>vt().mode==='play'&&vt().order?.code==='medic'`)
	page.MustEval(`()=>{window.casualty='hit'}`)
	page.Timeout(10 * time.Second).MustWait(`()=>{
        const arc=document.querySelector('.vt-bearing');
        const alpha=Number(getComputedStyle(document.querySelector('.vt-flash')).opacity);
        const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
        return Math.abs(alpha-(reduced ? .2 : .82))<.01 && !arc.hidden &&
            arc.style.transform.includes('rotate(1.570');
    }`)
	shot("damage")
	page.MustEval(`()=>{window.casualty='fading'}`)
	page.Timeout(10 * time.Second).MustWait(`()=>{
        const flash=getComputedStyle(document.querySelector('.vt-flash'));
        const peak=matchMedia('(prefers-reduced-motion: reduce)').matches ? .2 : .82;
        return Math.abs(Number(flash.opacity)-peak/2)<.01 && flash.backgroundImage.includes('radial-gradient')
            && flash.backgroundImage.includes('rgba(228, 20, 16, 0)');
    }`)
	page.MustEval(`()=>{window.casualty='faded'}`)
	page.Timeout(10 * time.Second).MustWait(`()=>getComputedStyle(document.querySelector('.vt-flash')).opacity==='0' && document.querySelector('.vt-bearing').hidden`)
	page.MustEval(`()=>{window.casualty='critical'}`)
	page.Timeout(10 * time.Second).MustWait(`()=>window.heartSource?.loop&&
        Number(getComputedStyle(document.querySelector('.vt-flash')).opacity)>.08`)
	shot("heartbeat")
	page.MustEval(`()=>{window.casualty='faded'}`)
	page.Timeout(10 * time.Second).MustWait(`()=>window.heartEnded&&
        getComputedStyle(document.querySelector('.vt-flash')).opacity==='0'`)
	t.Log("Verified 5 HP heartbeat and vignette, including recovery")
	page.MustEval(`()=>{window.casualty='down'}`)
	page.Timeout(8 * time.Second).MustWait(`()=>vt().watching===-1&&/30 s[\s\S]*Leertaste/.test(document.querySelector('.vt-status').textContent)`)
	shot("wounded")
	if os.Getenv("AURAGO_VT_SURVEY") == "1" {
		page.Timeout(20 * time.Second).MustWait(`()=>!!window.woundedSource`)
	}
	page.MustEval(`()=>{window.casualty='out'}`)
	if os.Getenv("AURAGO_VT_SURVEY") == "1" {
		page.Timeout(2 * time.Second).MustWait(`()=>window.woundedEnded===true`)
		t.Log("Played a wounded voice and stopped it on entering the respawn queue")
	}
	page.Timeout(8 * time.Second).MustWait(`()=>window.teammates.includes(vt().watching)&&/10 s/.test(document.querySelector('.vt-status').textContent)`)
	shot("watch")
	// Both mouse handlers are synchronous. Check the round trip against
	// one roster before another worker snapshot changes who is available.
	page.MustEval(`()=>{const first=vt().watching;
        window.cycle=button=>document.querySelector('.vt-canvas')
            .dispatchEvent(new MouseEvent('mousedown',{button,bubbles:true}));
        cycle(0);
        if(vt().watching===first||!teammates.includes(vt().watching))throw Error('camera did not advance to a teammate');
        cycle(2);
        if(vt().watching!==first)throw Error('camera did not return to the first teammate');
    }`)
	page.MustEval(`()=>{window.casualty=null}`)
	page.Timeout(8 * time.Second).MustWait(`()=>vt().watching===-1&&vt().player.hp>0&&!document.querySelector('.vt-status').textContent`)
	check()
	page.MustEval(`()=>{window.blastTick=0}`)
	page.Timeout(12 * time.Second).MustWait(`()=>window.blastTick>0&&vt().tick>=window.blastTick`)
	page.MustEval(`()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))`)
	shot("blast")
	check()
	page.MustEval(`()=>{window.active=false}`)
	page.MustWait(`()=>vt().mode==='pause'`)
	page.MustEval(`()=>{window.active=true;click('.vt-modal button')}`)
	page.MustWait(`()=>vt().mode==='play'`)
	page.MustEval(`()=>{key('Escape');click('.vt-modal button',4)}`)
	page.MustWait(`()=>vt().mode==='menu'&&!vt().worker&&!!document.querySelector('.vt-resume')`)
	page.MustEval(`()=>{click('.vt-option',1);document.querySelectorAll('.vt-choices')[1].children[1].click()}`)
	for i := 1; i < 5; i++ {
		if i == 2 || i == 3 {
			page.MustEval(`i=>click('.vt-size',i===2?1:0)`, i)
		}
		page.MustEval(`i=>{if(i<=3)click('.vt-arrow');click('.vt-tab',i===1?3:i%3);document.querySelectorAll('.vt-choices')[2].children[i].click()}`, i)
		shot(fmt.Sprintf("map-%d", i))
		page.MustEval(`()=>click('.vt-launch')`)
		page.MustWait(`i=>vt().index===i&&vt().team===1&&vt().player?.role===i&&vt().tick>10&&document.querySelector('.vt-objective').textContent.length>0`, i)
		if i == 2 {
			page.Timeout(inputTimeout).MustWait(`()=>vt().actors===32&&vt().player.id===16&&
                document.querySelector('.vt-roster').textContent.split('\n').length===15`)
			page.MustEval(`()=>key('Tab')`)
			page.MustWait(`()=>document.querySelectorAll('.vt-score').length===32&&
                document.querySelectorAll('.vt-ownScore').length===1`)
			shot("large-scoreboard")
			page.MustEval(`()=>key('Tab')`)
		} else if !page.MustEval(`()=>vt().actors===16`).Bool() {
			t.Fatal("unexpected roster size")
		}
		shot(fmt.Sprintf("action-%d", i))
		if i == 3 {
			page.MustEval(`()=>{key("KeyB");key("KeyB",false)}`)
			page.Timeout(inputTimeout).MustWait(`()=>vt().player.slot===7 && document.querySelector('.vt-notice').textContent.includes('/2')`)
			shot("air-marker")
			page.MustEval(`()=>{key("Digit3");key("Digit3",false);window.flyover=true}`)
			page.Timeout(inputTimeout).MustWait(`()=>vt().player.slot===3 && window.flyoverTick>0`)
			shot("flyover")
			page.MustEval(`()=>{window.flyover=false}`)
			check()
		}
		if i == 4 {
			page.MustEval(`()=>{key("KeyB");key("KeyB",false)}`)
			page.Timeout(inputTimeout).MustWait(`()=>vt().player.slot===7 && !!document.querySelector('.vt-optics')`)
			shot("binoculars")
			page.MustEval(`()=>{key("Digit3");key("Digit3",false);document.querySelector('.vt-canvas').dispatchEvent(new MouseEvent("mousedown",{bubbles:true,button:2}))}`)
			page.Timeout(inputTimeout).MustWait(`()=>vt().player.slot===3 && !!document.querySelector('.vt-scope')`)
			shot("scope")
			page.MustEval(`()=>document.querySelector('.vt-canvas').dispatchEvent(new MouseEvent("mouseup",{bubbles:true,button:2}))`)
		}
		if i == 1 || i == 3 {
			page.MustEval(`()=>{key("Digit6");key("Digit6",false)}`)
			page.Timeout(inputTimeout).MustWait(`()=>vt().player.slot===6 && /Medipack|Munition/.test(document.querySelector('.vt-count').textContent)`)
			page.MustEval(`()=>{const c=document.querySelector('.vt-canvas');
                for(const type of ['mousedown','mouseup']) c.dispatchEvent(new MouseEvent(type,{bubbles:true,button:0}))}`)
			page.Timeout(inputTimeout).MustWait(`()=>vt().player.charge<.9 && vt().packCount>12`)
			if i == 1 {
				shot("medic")
				page.MustEval(`()=>key("Digit5")`)
				page.Timeout(inputTimeout).MustWait(`()=>vt().player.slot===5 && vt().player.syringes===10`)
			}
			page.MustEval(`()=>key("Digit3")`)
			page.Timeout(inputTimeout).MustWait(`()=>vt().player.slot===3`)
		}
		check()
		page.MustEval(`()=>{key('Escape');click('.vt-modal button',4)}`)
	}
	page.MustEval(`()=>click('.vt-tab',2)`)
	page.MustWait(`()=>vt().index===5`)
	shot("winter")
	page.MustSetViewport(820, 570, 1, false)
	shot("narrow")
	page.MustEval(`()=>click('.vt-launch')`)
	page.MustWait(`()=>vt().index===5&&vt().tick>10`)
	shot("winter-play")
	page.MustEval(`()=>{key('Escape');click('.vt-modal button',4);document.querySelectorAll('.vt-choices')[2].children[0].click();click('.vt-launch')}`)
	page.Timeout(10 * time.Second).MustWait(`()=>vt()?.player?.role===0&&vt().tick>10`)
	page.MustEval(`()=>{key("Digit5");key("Digit5",false)}`)
	page.Timeout(inputTimeout).MustWait(`()=>vt().player.slot===5 && /Panzerfaust/.test(document.querySelector('.vt-count').textContent)`)
	shot("launcher")
	page.MustEval(`()=>{key("Digit6");key("Digit6",false)}`)
	page.Timeout(inputTimeout).MustWait(`()=>vt().player.slot===6 && vt().player.shells===3 && document.querySelector('.vt-count').textContent.includes('Mörser')`)
	shot("mortar")
	page.MustEval(`()=>{key("Digit1");key("Digit1",false)}`)
	page.Timeout(inputTimeout).MustWait(`()=>vt().player.slot===1 && document.querySelector('.vt-count').textContent.includes('Messer')`)
	shot("knife")
	page.MustEval(`()=>{const c=document.querySelector('.vt-canvas');
        for(const type of ['mousedown','mouseup']) c.dispatchEvent(new MouseEvent(type,{bubbles:true,button:0}))}`)
	page.Timeout(inputTimeout).MustWait(`()=>vt().player.swing>0 && vt().player.shells===3`)
	page.MustEval(`()=>{key('Escape');click('.vt-modal button',4);click('.vt-arrow');click('.vt-tab',1)}`)
	page.MustWait(`()=>vt().index===6 && document.querySelector('.vt-mission').textContent==='Frostpass'&&document.querySelector('.vt-lobby').dataset.mood==='snow'`)
	shot("frostpass")
	page.MustElement(".vt-training").MustClick()
	page.Timeout(25 * time.Second).MustWait(`()=>vt().film?.voice==='briefing/de-9' && vt().film.time>5 &&
        vt().film.replay && !vt().worker && !document.querySelector('.vt-filmSubtitle')`)
	shot("class-film")
	page.MustElement(".vt-skipFilm").MustClick()
	page.MustWait(`()=>vt().mode==='menu' && vt().index===6 && !vt().worker`)
	page.MustElement(".vt-replay").MustClick()
	page.Timeout(20 * time.Second).MustWait(`()=>vt().film?.replay && vt().film.time>.7 && !vt().worker`)
	shot("film-replay")
	page.MustElement(".vt-skipFilm").MustClick()
	page.MustWait(`()=>vt().mode==='menu' && !vt().worker`)
	page.MustEval(`()=>click('.vt-launch')`)
	page.MustWait(`()=>vt().index===6 && vt().tick>10 && /Panzer/.test(document.querySelector('.vt-objective').textContent)`)
	shot("frostpass-escort")
	check()
	t.Log("Seven missions loaded")
	for i, mode := range []string{"stopwatch", "survival"} {
		page.MustEval(`i=>{key('Escape');click('.vt-modal button',4);click('.vt-option',i+2);click('.vt-launch')}`, i)
		page.Timeout(2*inputTimeout).MustWait(`mode=>vt().rules===mode && vt().tick>10`, mode)
		check()
	}
	page.MustEval(`()=>{key('Escape');click('.vt-modal button',4);click('.vt-option',4);click('.vt-launch')}`)
	page.Timeout(2 * inputTimeout).MustWait(`()=>vt().rules==='panzerfaust'&&vt().tick>10&&
        vt().player?.slot===5&&vt().player.role===0&&/Panzerfaust\s*∞/.test(document.querySelector('.vt-count').textContent)`)
	page.MustEval(`()=>{key('KeyV');key('Digit2');
        if(document.querySelectorAll('.vt-modal kbd').length!==1)throw Error('launcher radio');
        key('Digit1');key('Digit1',false);key('KeyV',false)}`)
	page.Timeout(inputTimeout).MustWait(`()=>vt().mode==='play'&&vt().order?.code==='here'&&vt().player.slot===5`)
	page.MustEval(`()=>{for(const k of ['Digit1','Digit4','KeyL','KeyR']){key(k);key(k,false)}
        document.querySelector('.vt-canvas').dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}))}`)
	page.Timeout(inputTimeout).MustWait(`()=>vt().player.shot>=0&&vt().player.slot===5&&vt().player.charge<1`)
	page.MustEval(`()=>{document.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,button:0}))}`)
	shot("panzerfaust")
	check()
	t.Log("Medic and supply packs, equipment switching and three extra modes verified")
	if !compact {
		page.MustSetViewport(1440, 900, 1, false)
	}
	page.MustEval(`()=>{key('Escape');click('.vt-modal button',3);click('.vt-option',0);click('.vt-size',1);
            window.preWatchStats=document.querySelector('.vt-service').textContent;click('.vt-observe')}`)
	page.Timeout(max(2*inputTimeout, 15*time.Second)).MustWait(`()=>vt().observing&&vt().actors===32&&vt().tick>10&&vt().camera&&
            [...document.querySelectorAll('.vt-counter span')].every(e=>e.textContent.endsWith('/16'))&&
            !vt().player&&document.querySelector('.vt-identity').textContent==='Freiflug'&&
            getComputedStyle(document.querySelector('.vt-reticle')).display==='none'`)
	shot("free-flight")
	page.MustEval(`()=>{window.initialEye=vt().camera;key('KeyW');key('Space');key('ShiftLeft');
            document.dispatchEvent(new MouseEvent('mousemove',{movementX:66,movementY:-66}))}`)
	page.Timeout(2 * inputTimeout).MustWait(`()=>vt().camera.x>initialEye.x+.15&&vt().camera.y>initialEye.y+.08&&vt().camera.yaw!==initialEye.yaw`)
	page.MustEval(`()=>{key('KeyW',false);key('Space',false);key('ShiftLeft',false);window.freeEye=vt().camera;
            key('KeyV');key('KeyL');key('Digit4');key('KeyR');cycle(0)}`)
	// The match goes on meanwhile and the camera skips the fallen: the first button selects the first
	// soldier still alive, the second one steps back from there to the last.
	page.Timeout(2 * inputTimeout).MustWait(`()=>{
        const {watching:id,camera}=vt(), name=watchedRoster[id]?.name;
        return id>=0&&!camera&&!!name&&watchedRoster.slice(0,id).every(a=>!a.hp)&&
            document.querySelector('.vt-identity').textContent.includes(name);
    }`)
	page.MustEval(`()=>cycle(2)`)
	page.Timeout(2 * inputTimeout).MustWait(`()=>{
        const id=vt().watching, name=watchedRoster[id]?.name;
        return id>=16&&!!name&&watchedRoster.slice(id+1).every(a=>!a.hp)&&
            document.querySelector('.vt-identity').textContent.includes(name);
    }`)
	shot("bot-view")
	page.MustEval(`()=>{window.detachedID=vt().watching;window.detachFrom=watchedRoster[detachedID];key('Space');key('Space',false)}`)
	page.Timeout(2 * inputTimeout).MustWait(`()=>{
        const {watching,camera:c}=vt(), a=detachFrom;
        return watching===-1&&c&&Math.hypot(c.x-a.x,c.y-a.y-a.height*.9,c.z-a.z)<3&&c.x!==freeEye.x;
    }`)
	page.MustEval(`()=>{key('KeyF');key('KeyF',false);key('Tab')}`)
	page.MustWait(`()=>vt().watching>=0&&(vt().watching===detachedID||!watchedRoster[detachedID].hp)&&
            document.querySelectorAll('.vt-score').length===32`)
	page.MustEval(`()=>{key('Tab');key('KeyG');click('.vt-fullmap')}`)
	if !page.MustEval(`()=>vt().mode==='map'&&!vt().order&&observerCommands.length===0`).Bool() {
		t.Fatal("observer input leaked into the match")
	}
	if os.Getenv("AURAGO_VT_SURVEY") == "1" {
		// Open the map on a real trio, preview a member and select that camera.
		page.MustEval(`()=>key('KeyG')`)
		page.Timeout(25 * time.Second).MustWait(`()=>{
            if(!window.liveGroups?.some(ids=>ids.length===3))return false;
            key('KeyG');
            const member=document.querySelector('.vt-watchRow .vt-watchBot:nth-child(3)');
            if(!member){key('KeyG');return false}
            member.focus();
            return true;
        }`)
		shot("trio-map")
		if !page.MustEval(`()=>{
            const member=document.querySelector('.vt-watchRow .vt-watchBot:nth-child(3)');
            const name=member.textContent;
            const id=window.watchedRoster.find(a=>a.name===name)?.id;
            member.click();
            return vt().mode==='play'&&vt().watching===id&&!vt().camera&&!vt().order&&observerCommands.length===0;
        }`).Bool() {
			t.Fatal("group selection failed or affected the match")
		}
		page.Timeout(15 * time.Second).MustWait(`()=>{
            const name=window.watchedRoster[vt().watching]?.name;
            const strip=document.querySelector('.vt-identity').textContent;
            return name&&strip.includes(name)&&strip.split(name).length===2;
        }`)
		shot("trio")
		page.MustEval(`()=>key('KeyG')`)
	}
	page.MustEval(`()=>{key('KeyG');key('Escape')}`)
	if !page.MustEval(`()=>document.querySelectorAll('.vt-modal button').length===4`).Bool() {
		t.Fatal("observer was offered class changes")
	}
	if native {
		if !page.MustEval(`()=>vt().graphics.backend==='WebGPU'&&vt().graphics.completed>0&&!document.querySelector('[data-fallback]')`).Bool() {
			t.Fatal("WebGPU stopped before the device loss test")
		}
		if comic {
			shot("comic-gpu")
		}
		page.MustEval(`()=>{window.beforeLoss=vt();window.vtDevice.destroy();click('.vt-modal button')}`)
		page.Timeout(20 * time.Second).MustWait(`()=>vt().graphics.backend==='WebGL 2'&&vt().mode==='play'&&
            vt().observing&&vt().index===beforeLoss.index&&vt().tick>beforeLoss.tick&&vt().frames>beforeLoss.frames+2&&
            document.querySelector('[data-fallback]')?.getContext('webgl2')!=null`)
		if comic {
			shot("comic-gl")
		} else if smoothing {
			shot("smoothing-gl")
		}
		page.MustEval(`()=>key('Escape')`)
		page.MustWait(`()=>vt().mode==='pause'`)
		check()
		t.Log("WebGPU device loss recovered with WebGL 2 inside the same match")
	}
	page.MustEval(`()=>{window.finishRound={winner:1};click('.vt-modal button')}`)
	page.Timeout(10 * time.Second).MustWait(`()=>vt().mode==='result'&&document.querySelector('.vt-heading').textContent.includes('Achse')`)
	page.Timeout(12 * time.Second).MustWait(`()=>{
        const box=document.querySelector('.vt-result .vt-dialog')?.getBoundingClientRect();
        const canvas=document.querySelector('.vt-game').getBoundingClientRect();
        return vt().outro?.elapsed>.4&&vt().outro.camera.y>4&&box?.width<500&&
            box.top>canvas.top+canvas.height*.45&&canvas.bottom-box.bottom<50;
    }`)
	shot("victory")
	page.MustEval(`()=>click('.vt-result .vt-launch')`)
	page.Timeout(15 * time.Second).MustWait(`()=>vt().observing&&vt().index===6&&vt().actors===32&&vt().tick>5`)
	page.MustEval(`()=>{window.finishRound={winner:0}}`)
	page.MustWait(`()=>document.querySelector('.vt-result .vt-launch')?.textContent.includes('Sternwarte')`)
	page.MustEval(`()=>click('.vt-result .vt-option')`)
	page.MustWait(`()=>vt().mode==='menu'&&!vt().worker&&!!document.querySelector('.vt-resume')`)
	check()
	if !page.MustEval(`()=>document.querySelector('.vt-service').textContent===preWatchStats`).Bool() {
		t.Fatal("observer match counted toward profile statistics")
	}
	t.Log("Read-only free flight, both teams, camera switching, results and overlay controls verified")
	page.MustEval(`()=>VoxelTerritoryApp.dispose('test')`)
	page.MustWait(`()=>!vt()&&!document.querySelector('#host canvas')`)
	page.MustEval(`()=>start()`)
	page.MustWait(`()=>vt()?.mode==='menu'&&!!document.querySelector('.vt-resume')`)
	if !page.MustEval(`()=>document.querySelector('.vt-size[aria-pressed=true]').textContent==='16 × 16'`).Bool() {
		t.Fatal("team size preference lost on reopen")
	}
	page.MustEval(`()=>click('.vt-gear')`)
	if !page.MustEval(`()=>{const box=document.querySelector('.vt-showFps');
        if(!box.checked)return false;box.click();return true}`).Bool() {
		t.Fatal("frame counter preference lost on reopen")
	}
	if !page.MustEval(`(print,smooth)=>{
        const c=document.querySelector('.vt-comic'),s=document.querySelector('.vt-smoothing');
        if(c.checked!==print||s.checked!==smooth)return false;
        if(print)c.click();if(smooth)s.click();click('.vt-launch');return true;
    }`, comic, smoothing).Bool() {
		t.Fatal("screen effect preference lost on reopen")
	}
	page.MustEval(`()=>click('.vt-resume')`)
	page.Timeout(15 * time.Second).MustWait(`()=>vt().tick>5&&vt().actors===16&&vt().player.role===2&&vt().index===0&&vt().team===0`)
	if page.MustEval(`()=>document.querySelector('.vt-fps').offsetWidth`).Int() != 0 {
		t.Fatal("disabled frame counter still visible")
	}
	t.Log("Stored campaign resumed")
	// Complete only the current snapshot. The next map must get a real new worker.
	page.MustEval(`()=>{window.finishRound={winner:1,xp:[0,0,57,0,0,11,6]}}`)
	page.Timeout(10 * time.Second).MustWait(`()=>vt().mode==='result'&&
        document.querySelector('.vt-result .vt-launch')?.textContent.includes('Frostpass')&&
        !!document.querySelector('.vt-countdown')`)
	shot("campaign-next")
	page.Timeout(35 * time.Second).MustWait(`()=>vt().mode==='play'&&vt().index===6&&vt().tick>5`)
	if !page.MustEval(`()=>vt().team===0&&vt().actors===16&&vt().player.role===2&&
        lastDeployment.xp.join(',')==='0,0,57,0,0,11,6'`).Bool() {
		t.Fatal("automatic campaign advance lost the player's team, size, class or XP")
	}
	page.MustEval(`()=>{window.finishRound={events:[{type:'promotion',id:vt().player.id,team:0,grade:2,code:2,stars:2}]}}`)
	page.Timeout(10 * time.Second).MustWait(`()=>!!document.querySelector('.vt-promotion:not([hidden]) svg')`)
	if !page.MustEval(`()=>{const line=document.querySelector('.vt-promotionText span');
        if(!line?.textContent.includes('befördert'))return false;
        const range=document.createRange();
        for(const word of ['befördert','promoted']){
            line.textContent=word;
            range.selectNodeContents(line);
            if(range.getClientRects().length!==1)return false;
        }
        return true}`).Bool() {
		t.Fatal("promotion split a word across lines")
	}
	page.MustEval(`()=>{key('Escape');click('.vt-modal button',2);click('.vt-rankReset button');click('.vt-rankReset button')}`)
	if !page.MustEval(`()=>liveXP[2]>=57&&document.querySelectorAll('.vt-rankReset button').length===1`).Bool() {
		t.Fatal("cancelling the rank reset changed the campaign")
	}
	page.MustEval(`()=>{click('.vt-rankReset button');click('.vt-rankReset button',1)}`)
	page.Timeout(5 * time.Second).MustWait(`()=>liveXP.every(x=>x===0)&&vt().index===6&&
        document.querySelector('.vt-promotion').hidden&&!!document.querySelector('.vt-rankReset [role=status]')`)
	page.MustEval(`()=>{click('.vt-launch');click('.vt-modal button')}`)
	page.MustWait(`()=>vt().mode==='play'`)
	t.Log("Verified promotion layout and confirmed rank reset in a paused campaign")
	page.MustEval(`()=>{window.finishRound={winner:0}}`)
	page.MustWait(`()=>vt().mode==='result'`)
	page.MustEval(`()=>click('.vt-result .vt-launch')`)
	page.Timeout(15 * time.Second).MustWait(`()=>vt().index===2&&vt().player&&vt().tick>5`)
	page.MustEval(`()=>{window.finishRound={winner:0}}`)
	page.MustWait(`()=>vt().mode==='result'`)
	if page.MustEval(`()=>!!document.querySelector('.vt-result .vt-launch')`).Bool() {
		t.Fatal("campaign continued past its final mission")
	}
	page.MustEval(`()=>{click('.vt-result .vt-option');click('.vt-tab',1)}`)
	if !page.MustEval(`()=>vt().index===6&&!document.querySelector('.vt-resume')&&
        document.querySelector('.vt-formats .vt-option').classList.contains('vt-chosen')`).Bool() {
		t.Fatal("stale campaign checkpoint or map selection silently changed the format")
	}
	page.MustEval(`()=>{click('.vt-option',1);click('.vt-launch')}`)
	page.Timeout(15 * time.Second).MustWait(`()=>vt().index===6&&vt().tick>5`)
	page.MustEval(`()=>{window.finishRound={winner:0}}`)
	page.MustWait(`()=>vt().mode==='result'`)
	if page.MustEval(`()=>!!document.querySelector('.vt-result .vt-launch')`).Bool() {
		t.Fatal("single map continued into a campaign")
	}
	page.MustEval(`()=>{click('.vt-result .vt-option');click('.vt-option',0)}`)
	// Fail at construction, before a Worker can register its error handler.
	if !page.MustEval(`() => {
        const Worker = window.Worker;
        try {
            window.Worker = class { constructor() { throw new Error('test worker unavailable'); } };
            click('.vt-launch');
        } finally { window.Worker = Worker; }
        return vt().mode === 'menu' && !!document.querySelector('.vt-error');
    }`).Bool() {
		t.Fatal("blocked worker did not leave a usable menu")
	}
	// A synchronous audio failure must still leave a timed, skippable reel.
	page.MustEval(`() => {
        const original = Object.getOwnPropertyDescriptor(window, 'AudioContext');
        try {
            Object.defineProperty(window, 'AudioContext', {configurable:true, get() {
                window.audioRejected = true;
                throw new Error('test film audio unavailable');
            }});
            click('.vt-replay');
        } finally { Object.defineProperty(window, 'AudioContext', original); }
    }`)
	page.Timeout(15 * time.Second).MustWait(`()=>window.audioRejected && vt().film?.time > 0.1`)
	page.MustEval(`()=>{key('Space');key('Space',false);click('.vt-launch')}`)
	page.Timeout(15 * time.Second).MustWait(`()=>vt().mode==='play'&&vt().index===0&&vt().tick>5`)
	check()
	t.Log("Recovered from blocked worker construction and unavailable film audio")
	t.Log("Campaign advanced on timeout and click, preserved XP, and stopped at chapter and single-map boundaries")
	if os.Getenv("AURAGO_VT_POINTER") == "1" {
		page.MustEval(`()=>{VoxelTerritoryApp.dispose('test');window.native=true;return start()}`)
		page.MustElement(".vt-launch").MustClick()
		page.Timeout(10 * time.Second).MustWait(`()=>vt().locked||vt().mode==='pause'`)
		if !page.MustEval(`()=>document.pointerLockElement===document.querySelector('.vt-canvas')`).Bool() {
			t.Fatal("failed to obtain pointer lock")
		}
		t.Log("Pointer captured")
		// The pointer can lock before the worker has sent its first playable frame.
		page.Timeout(10 * time.Second).MustWait(`()=>vt().mode==='play'&&vt().tick>5&&vt().frames>1`)
		page.MustEval(`()=>{window.beforeV=vt();key('KeyV');key('KeyV',false)}`)
		page.Timeout(10 * time.Second).MustWait(`()=>vt().mode==='radio'&&!vt().locked&&vt().tick>beforeV.tick+12`)
		page.MustElement("[data-radio-key='1']").MustClick()
		page.Timeout(10 * time.Second).MustWait(`()=>vt().mode==='play'&&vt().locked`)
		page.MustEval(`()=>{window.beforeV=vt();key('KeyV');key('Digit1');key('Digit1',false);key('KeyV',false)}`)
		page.Timeout(10 * time.Second).MustWait(`()=>vt().mode==='play'&&vt().locked&&vt().tick>beforeV.tick+30`)
		t.Log("Radio kept the match running and returned mouse control after click and shortcut")
		page.MustEval(`()=>document.exitPointerLock()`)
		page.Timeout(10 * time.Second).MustWait(`()=>vt().mode==='pause'`)
		page.MustElement(".vt-modal button").MustClick()
		page.Timeout(10 * time.Second).MustWait(`()=>vt().mode==='play'&&vt().locked&&vt().tick>5`)
		t.Log("Pointer lock restored")
		page.MustEval(`()=>{window.finishRound={winner:0}}`)
		page.Timeout(10 * time.Second).MustWait(`()=>vt().mode==='result'&&!document.pointerLockElement`)
		page.Timeout(35 * time.Second).MustWait(`()=>vt().index===6&&(vt().mode==='pause'||vt().locked&&vt().tick>5)`)
		if !page.MustEval(`()=>vt().mode==='play'&&document.pointerLockElement===document.querySelector('.vt-canvas')`).Bool() {
			t.Fatal("automatic campaign advance did not restore pointer lock")
		}
		t.Log("Automatic map change recaptured the pointer without another click")
	}
	if benchmark {
		page.MustSetViewport(1920, 1080, 1, false)
		result := page.MustEval(`()=>new Promise((resolve,reject)=>{
            const canvas=document.querySelector('[data-fallback]')||document.querySelector('.vt-canvas');
            const gl=vt().graphics.backend==='WebGPU'?null:canvas.getContext('webgl2');
            const debug=gl?.getExtension('WEBGL_debug_renderer_info');
            const device=gl?gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL??gl.RENDERER):vt().graphics.adapter;
            let start=0,previous=0,delays=[],first;
            function sample(t){
                if(!start){start=t;first=vt();key('KeyW');}
                if(previous)delays.push(t-previous);
                previous=t;
                if(t-start>2500)key('KeyW',false);
                if(t-start<10000)return requestAnimationFrame(sample);
                const last=vt(), frames=gl ? last.frames-first.frames : last.graphics.completed-first.graphics.completed;
                if(last.tick<=first.tick||last.frames<=first.frames||last.mode!=='play')return reject(Error('no active render loop'));
                resolve(JSON.stringify({device,actors:last.actors,graphics:last.graphics,width:canvas.width,height:canvas.height,frames,
                    ticks:last.tick-first.tick,ms:t-start,fps:frames*1000/(t-start),
                    p95:delays.sort((a,b)=>a-b)[Math.floor(.95*delays.length)]}));
            }
            requestAnimationFrame(sample);
        })`).Str()
		if native && page.MustEval(`()=>vt().graphics.backend`).Str() != "WebGPU" {
			t.Fatal("WebGPU benchmark silently switched backends")
		}
		t.Logf("1080p sample %s", result)
		page.MustEval(`()=>{window.screenDistance=0;window.cloudTick=0}`)
		page.Timeout(10 * time.Second).MustWait(`()=>window.cloudTick>0&&vt().tick>=window.cloudTick`)
		t.Logf("Inside smoke %s", page.MustEval(`()=>new Promise(resolve=>{
            const first=vt(), start=performance.now();
            function sample(t){
                if(t-start<4000)return requestAnimationFrame(sample);
                window.screenDistance=null;
                const last=vt(), frames=first.graphics.backend==='WebGPU'
                    ? last.graphics.completed-first.graphics.completed : last.frames-first.frames;
                resolve(JSON.stringify({fps:frames*1000/(t-start),graphics:last.graphics}));
            }
            requestAnimationFrame(sample);
        })`).Str())
		check()
		// Limit presentation only after the hardware sample. Keep the simulation
		// and input clocks live while exercising the full Ultra-to-classic switch.
		page.MustEval(`()=>{window.originalRAF=window.requestAnimationFrame;
            window.requestAnimationFrame=cb=>setTimeout(()=>window.originalRAF(cb),55)}`)
		page.Timeout(16 * time.Second).MustWait(`()=>{
            const g=vt().graphics;
            return g.choice===4 && g.fps>0 && g.fps<30 && g.level<3 && g.scale<1;
        }`)
		page.MustEval(`()=>{window.requestAnimationFrame=window.originalRAF;window.active=false}`)
		page.MustWait(`()=>vt().mode==='pause'`)
		page.MustEval(`()=>{window.active=true;click('.vt-modal button',2)}`)
		if !page.MustEval(`()=>{
            const g=vt().graphics,q=document.querySelector('.vt-quality');
            return q.value==='4'&&document.querySelector('.vt-dialog .vt-hint').textContent.includes(
                q.options[g.level].text+' · '+Math.round(g.scale*100)+' % · '+g.fps+' FPS');
        }`).Bool() {
			t.Fatal("automatic quality changed the saved selection or lost the active frame rate")
		}
		t.Logf("Throttled rendering settings %s", page.MustEval(`()=>JSON.stringify(vt().graphics)`).Str())
		shot("adaptive")
		check()
	}
	page.MustEval(`()=>VoxelTerritoryApp.dispose('test')`)
	check()
	if os.Getenv("AURAGO_VT_PREVIEW") == "1" {
		asset, err := filepath.Abs(filepath.Join("reports", "voxel-territory", "Voxel-Territory.html"))
		if err != nil {
			t.Fatal(err)
		}
		if _, err := os.Stat(asset); err != nil {
			t.Fatal("run node scripts/preview-voxel-territory.mjs before the preview test", err)
		}
		local := url.URL{Scheme: "file", Path: "/" + strings.TrimPrefix(filepath.ToSlash(asset), "/")}
		page.MustNavigate(local.String())
		page.Timeout(20 * time.Second).MustWait(`()=>window.VoxelTerritoryApp?.inspect('preview')?.mode==='menu'`)
		previewBackend := page.MustEval(`()=>VoxelTerritoryApp.inspect('preview').graphics.backend`).Str()
		if (native && previewBackend != "WebGPU") || (!native && !benchmark && previewBackend != "WebGL 2") {
			t.Fatalf("unexpected renderer in the standalone file %q", previewBackend)
		}
		page.MustElement("#credits").MustClick()
		page.MustWait(`()=>document.querySelector('dialog').open&&document.querySelector('dialog').textContent.includes('AuraGo contributors · antibyte')`)
		page.MustElement("dialog button").MustClick()
		page.MustEval(`()=>{window.problems=[];window.addEventListener('error',e=>problems.push(e.message),true);window.addEventListener('unhandledrejection',e=>problems.push(String(e.reason)));
        document.addEventListener('pointerlockerror',()=>problems.push('pointerlockerror'));
        document.addEventListener('click',e=>problems.push(e.target.tagName+' '+e.target.className),true);
        }`)
		page.MustElement(".vt-launch").MustClick()
		if page.MustEval(`()=>!!document.querySelector('.vt-skipFilm')`).Bool() {
			page.MustEval(`()=>window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space'}))`)
		}
		if !page.MustEval(`()=>new Promise(resolve=>{let start=performance.now();
            function poll(){
                const s=VoxelTerritoryApp.inspect('preview');
                if(s?.locked&&s.actors===32&&s.tick>40&&s.frames>2&&s.wasm.view&&s.wasm.simulation)return resolve(true);
                if(performance.now()-start>6000)return resolve(false);
                setTimeout(poll,40);
            }
            poll();
        })`).Bool() {
			shot("preview-failed")
			t.Fatalf("local play failed %s", page.MustEval(`()=>JSON.stringify([VoxelTerritoryApp.inspect('preview'),window.problems,document.body.innerText.slice(0,200)])`).Str())
		}
		if page.MustEval(`()=>performance.getEntriesByType('resource').some(r=>r.name.startsWith('http'))`).Bool() {
			t.Fatal("network request in offline preview")
		}
		shot("offline")
		page.MustEval(`()=>VoxelTerritoryApp.dispose('preview')`)
		t.Log("Local file preview captured the pointer and ran a match without network requests")
	}
}
