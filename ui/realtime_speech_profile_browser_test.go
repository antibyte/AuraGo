package ui

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
)

func TestRealtimeSpeechProfileSelectionBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	bin, ok := browserExecutable()
	if !ok {
		t.Fatal("Chrome or Edge required")
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<!doctype html><html><head>
<link rel="stylesheet" href="/css/realtime-speech.css"></head><body>
<button data-realtime-speech-launcher>Live speech</button>
<button data-realtime-speech-launcher>Chat speech</button>
<div id="panel"></div><script>
const params=new URLSearchParams(location.search);
if(params.has('blocked'))Object.defineProperty(window,'localStorage',{get(){throw Error('Storage blocked');}});
window.runtime=window.AuraRealtimeSpeech=Object.assign(new EventTarget(),{
    state:'idle',sessionId:'',profile:null,
    config:{default_profile:'primary',profiles:[
        {id:'primary',name:'Primary',provider:'openai',enabled:true,api_key_set:true},
        {id:'local',name:'Local',provider:'speech_lab',enabled:true},
        {id:'disabled',name:'Disabled',provider:'speech_lab',enabled:false},
        {id:'no-key',name:'No key',provider:'openai',enabled:true}
    ]},
    async initialize(){},
    async start({profileId}){this.profile=this.config.profiles.find(p=>p.id===profileId);this.sessionId='test';this.state='listening';this.dispatchEvent(new Event('state'));},
    async stop(){this.profile=null;this.sessionId='';this.state='idle';this.dispatchEvent(new Event('state'));}
});
</script><script src="/js/realtime-speech/panel.js"></script><script src="/js/desktop/apps/live-speech.js"></script><script>
window.root=document.getElementById('panel');
window.speechLabReadiness={state:params.get('readiness')||'checking'};
window.remount=()=>AuraRealtimeSpeechUI.mount(root,Object.assign({surface:params.get('surface')||'webchat'},params.get('surface')==='desktop'?{compact:true,speechLabReadiness}:{}));
window.checkStatusFits=()=>{
    const panel=root.querySelector('.realtime-speech-panel');
    const state=panel.querySelector('[data-realtime-state]');
    const row=state.parentElement;
    const dot=row.querySelector('.realtime-speech-state-dot');
    for(const width of [280,300,340,520]) {
        root.style.width=width+'px';
        const text=state.getBoundingClientRect(), box=row.getBoundingClientRect();
        if(!text.width || !text.height || text.left<dot.getBoundingClientRect().right ||
            text.right>box.right+1 || text.bottom>box.bottom+1 || state.scrollHeight>state.clientHeight+1 ||
            row.scrollWidth>row.clientWidth+1 || panel.scrollWidth>panel.clientWidth+1)
            throw Error('Clipped speech status at '+width+'px: '+state.textContent);
    }
    root.style.removeProperty('width');
};
window.selected=()=>root.querySelector('[data-realtime-profile]').value;
remount();
</script></body></html>`)
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	launch := launcher.New().Bin(bin).Headless(true).NoSandbox(true)
	browser := rod.New().ControlURL(launch.MustLaunch()).MustConnect()
	defer launch.Cleanup()
	defer browser.Close()
	page := browser.MustPage(srv.URL + "/fixture")
	defer page.Close()
	page.MustWaitLoad()
	page.MustEval(`async()=>{
        if(selected()!=='primary')throw Error('Initial default missing');
        const state=root.querySelector('[data-realtime-state]');
        state.textContent='Verbindungsbereitschaftsprüfung';
        checkStatusFits();
        AuraRealtimeSpeechUI.refresh();
        const profile=root.querySelector('[data-realtime-profile]'), start=root.querySelector('[data-realtime-start]');
        const choose=id=>{profile.value=id;profile.dispatchEvent(new Event('change'));};
        const show=value=>AuraRealtimeSpeechUI.setVisible(root,value);
        const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
        const ready={enabled:true,reachable:true,asr_id:'asr',tts_id:'tts',voice:'voice',ready:true,asr_ok:true,tts_ok:true};
        let next={enabled:true,ready:false}, calls=0, signal;
        window.fetch=async(path,options)=>{
            if(path!=='/api/speech-lab/status')throw Error('Unexpected request');
            calls++;
            signal=options.signal;
            const data=next;
            return {ok:data!==null,json:async()=>data};
        };
        choose('local');await tick();
        if(!start.disabled||!state.textContent.includes('Speech Lab is not ready'))throw Error('Stopped webchat profile: '+state.textContent);
        start.dispatchEvent(new MouseEvent('click',{bubbles:true}));
        if(runtime.sessionId)throw Error('Stopped webchat profile started');
        checkStatusFits();
        show(false);AuraRealtimeSpeechUI.refresh();
        if(calls!==1)throw Error('Polling while hidden or duplicated on refresh');
        let deliver;
        next=new Promise(resolve=>{deliver=resolve;});
        show(true);await tick();
        const stale=signal;
        if(!start.disabled||!state.textContent.includes('Checking'))throw Error('Premature readiness on reopen');
        show(false);next={...ready,tts_ok:false};show(true);await tick();
        deliver(ready);await tick();
        if(!stale.aborted||!start.disabled)throw Error('Old webchat probe overrode partial readiness');
        for(const data of [null,{...ready,voice:' '},{...ready,asr_id:''},{...ready,tts_id:''},{...ready,reachable:false}]){
            show(false);next=data;show(true);await tick();
            if(!start.disabled)throw Error('Missing, unavailable or incomplete status allowed start');
        }
        show(false);next={...ready,ready:false,asr_ok:false,tts_ok:false,asr_on_demand:true,tts_on_demand:true};
        show(true);await tick();
        if(start.disabled||state.textContent!=='Ready')throw Error('On-demand speech blocked');
        const pending=signal;
        const beforeConnect=calls;
        runtime.state='connecting';runtime.dispatchEvent(new Event('state'));
        if(!pending.aborted||calls!==beforeConnect||start.disabled||!profile.disabled||state.textContent!=='Connecting'||
            start.querySelector('[data-realtime-start-label]').textContent!=='Stop')throw Error('Webchat probe or start active while connecting');
        start.click();await tick();
        if(runtime.sessionId||runtime.state!=='idle'||start.disabled||calls!==beforeConnect+1)throw Error('Failed to cancel pending start and recheck');
        const count=calls;
        choose('primary');await tick();
        if(start.disabled||!signal.aborted||calls!==count)throw Error('Probe leaked to cloud profile');
        next=ready;
    }`)
	page.MustElement("[data-realtime-profile]").MustSelect("Local")
	page.MustElement("[data-realtime-start]").MustClick()
	page.MustEval(`async()=>{if(runtime.profile.id!=='local')throw Error('Started wrong profile');await runtime.stop();remount();if(selected()!=='local')throw Error('Last active profile lost on reopen');}`)
	page.MustReload().MustWaitLoad()
	page.MustEval(`()=>{if(selected()!=='local'||runtime.sessionId)throw Error('Reload lost selection or started speech');}`)
	page.MustNavigate(srv.URL + "/fixture?surface=desktop").MustWaitLoad()
	page.MustEval(`()=>{
        if(selected()!=='local')throw Error('Desktop did not reuse the last profile');
        function checkLaunchers(description, pressed=false) {
            const buttons=document.querySelectorAll('[data-realtime-speech-launcher]');
            if(buttons.length!==2)throw Error('Missing speech launcher');
            for(const button of buttons) {
                if(button.getAttribute('aria-description')!==description || button.getAttribute('aria-pressed')!==String(pressed))
                    throw Error('Incorrect speech launcher status: '+button.outerHTML);
            }
        }
        checkLaunchers(null);
        const start=root.querySelector('[data-realtime-start]');
        const state=root.querySelector('[data-realtime-state]');
        if(!start.disabled||state.textContent!=='Checking Speech Lab profile…')throw Error('Desktop readiness mismatch: disabled='+start.disabled+', state='+state.textContent+', selected='+selected()+', readiness='+speechLabReadiness.state);
        speechLabReadiness.state='not_ready';AuraRealtimeSpeechUI.refresh();
        if(!start.disabled||!state.textContent.includes('Speech Lab is not ready'))throw Error('Unavailable Speech Lab profile looks ready or can start');
        checkStatusFits();
        checkLaunchers(null);
        start.dispatchEvent(new MouseEvent('click',{bubbles:true}));
        if(runtime.sessionId)throw Error('Programmatic click started an unavailable Speech Lab profile');
        speechLabReadiness.state='ready';AuraRealtimeSpeechUI.refresh();
        if(start.disabled||!state.textContent.includes('Speech Lab profile is ready'))throw Error('Ready Speech Lab profile remained blocked or unclear');
        state.textContent='Speech-Lab-Profil ist bereit.';
        checkStatusFits();
        AuraRealtimeSpeechUI.refresh();
        start.click();
        if(!runtime.sessionId)throw Error('Ready Speech Lab profile did not start');
        checkLaunchers('Listening',true);
        speechLabReadiness.state='not_ready';AuraRealtimeSpeechUI.refresh();
        if(start.disabled)throw Error('Speech Lab readiness loss hid the active session stop control');
        const profiles=runtime.config.profiles;
        runtime.config.profiles=[];AuraRealtimeSpeechUI.refresh();
        if(start.disabled)throw Error('No profiles hid active session stop');
        start.click();
        runtime.config.profiles=profiles;AuraRealtimeSpeechUI.refresh();
        if(runtime.sessionId)throw Error('Stop control failed after Speech Lab readiness changed');
        checkLaunchers(null);
        for(const [phase,label] of [['connecting','Connecting'],['error','Error'],['closed',null],['idle',null]]) {
            runtime.state=phase;AuraRealtimeSpeechUI.refresh();
            checkLaunchers(label);
        }
        runtime.config.profiles.find(p=>p.id==='local').enabled=false;AuraRealtimeSpeechUI.refresh();
        if(selected()!=='primary')throw Error('Disabled profile remained selected');
        runtime.config.default_profile='deleted';runtime.config.profiles=runtime.config.profiles.filter(p=>p.id!=='local');AuraRealtimeSpeechUI.refresh();
        if(selected()!=='primary')throw Error('Invalid preference/default must fall back to an available profile');
        runtime.config.profiles.forEach(p=>p.enabled=false);AuraRealtimeSpeechUI.refresh();
        if(selected()!==''||!root.querySelector('[data-realtime-start]').disabled)throw Error('Unavailable profiles remain startable');
    }`)
	page.MustNavigate(srv.URL + "/fixture?blocked=1").MustWaitLoad()
	page.MustElement("[data-realtime-profile]").MustSelect("Local")
	page.MustEval(`()=>{remount();if(selected()!=='local')throw Error('Blocked storage broke the in-memory selection');}`)
	page.MustEval(`async()=>{
        // Deliver an old successful response body after a later poll, then after disposal.
        let tick, readiness, deliver, notify;
        window.setInterval=fn=>{tick=fn; return 0;};
        window.AuraRealtimeSpeechUI={...AuraRealtimeSpeechUI,mount(el, options){readiness=options.speechLabReadiness; return ()=>{};},refresh(){}};
        const host=document.createElement('div');
        const ready={enabled:true,reachable:true,asr_id:'asr',tts_id:'tts',voice:'voice',ready:true,asr_ok:true,tts_ok:true};
        for(const [data,expected] of [[{...ready,voice:''},'not_ready'],[{...ready,ready:false,asr_ok:false,asr_on_demand:true},'ready']]){
            window.fetch=async()=>({ok:true,json:async()=>data});
            LiveSpeechApp.render('availability',{__desktopRuntime:{contentEl:()=>host}});
            await new Promise(resolve=>setTimeout(resolve,0));
            if(readiness.state!==expected)throw Error('Desktop speech status: '+readiness.state);
            LiveSpeechApp.dispose('availability');
        }
        for(const dispose of [false,true]){
            const reading=new Promise(resolve=>{notify=resolve;});
            window.fetch=async()=>({ok:true,json:()=>new Promise(resolve=>{deliver=resolve;notify();})});
            LiveSpeechApp.render('race',{__desktopRuntime:{contentEl:()=>host}});
            await reading;
            if(dispose)LiveSpeechApp.dispose('race');
            else {
                window.fetch=async()=>({ok:true,json:async()=>({enabled:true,ready:false})});
                tick();
                await new Promise(resolve=>setTimeout(resolve,0));
            }
            deliver(ready);
            await new Promise(resolve=>setTimeout(resolve,0));
            if(readiness.state!==(dispose?'checking':'not_ready'))throw Error('Stale Speech Lab readiness: '+readiness.state);
            LiveSpeechApp.dispose('race');
        }
    }`)
}
