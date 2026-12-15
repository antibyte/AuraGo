package ui

import (
	"testing"
)

func TestConfigNanoBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	origin := configRefreshFixtureOrigin(t, "de", false)
	page := newSmokeBrowser(t).MustPage()
	defer page.MustClose()
	page.MustEvalOnNewDocument(`(() => {
  const request = window.fetch.bind(window);
  const settings = {enabled:false,backend:'auto',device:'auto',cpu_fallback:true,cpu_threads:0,language:'auto',transcript_mode:'clean',keep_loaded:true,idle_timeout_seconds:0};
  window.nanoWrites = [];
  window.fetch = async (input, init) => {
    const url = new URL(input.url || input, location.href);
    if (!url.pathname.startsWith('/api/local-asr/')) return request(input,init);
    if (init?.method === 'POST') {
        const body = JSON.parse(init.body);
        window.nanoWrites.push(body);
        Object.assign(settings, body.settings, {enabled:true});
        return new Response('{}', {status:202});
    }
    return new Response(JSON.stringify({settings,selected:settings.enabled,ffmpeg:true,status:{
        version:'0.8.59',backends:['vulkan','cpu'],download_bytes:442145044,installed_bytes:529959476,
        free_bytes:3000000000,loaded:settings.enabled,device:{backend:'vulkan',name:'Intel Arc B580'},
        installed:settings.enabled,test_ms:settings.enabled?87:0}}),{status:200});
  };
 })()`)
	page.MustNavigate(origin + "/config#overview").MustWaitLoad()
	waitForJSBool(t, page, `() => !!document.querySelector('.pw-overview-card')`)
	page.MustEval(`async()=>{await selectSection('whisper',{scrollBehavior:'auto'}); resetDirtySnapshot();window.showConfirm=async()=>true}`)
	if msg := page.MustEval(`()=>{
  const root=document.querySelector('#nano-asr-panel');
  if(!root || !root.textContent.includes('443 MB') || !root.textContent.includes('2 GB') || root.textContent.includes('config.nano.') || nanoWrites.length || window.AuraConfigState.isDirty()) return document.querySelector('#content').innerText.slice(0,1200);
  return '';
 }`).String(); msg != "" {
		t.Fatal(msg)
	}
	page.MustSetViewport(390, 844, 1, true)
	if !page.MustEval(`()=>{const p=document.querySelector('#nano-asr-panel');return p.scrollWidth<=p.clientWidth+2}`).Bool() {
		t.Fatal("Nano panel overflows portrait viewport")
	}
	page.MustEval(`()=>{document.querySelector('[data-nano=cpu_fallback]').click();}`)
	page.MustWait(`()=>!document.querySelector('[data-nano-action=install]').disabled`)
	page.MustEval(`()=>document.querySelector('[data-nano-action=install]').click()`)
	waitForJSBool(t, page, `()=>window.nanoWrites.length===1 && document.querySelector('#nano-asr-panel').textContent.includes('Intel Arc B580')`)
	if !page.MustEval(`()=>!nanoWrites[0].settings.cpu_fallback && nanoWrites[0].confirm && document.querySelector('[data-path="whisper.mode"]').value==='cohere_nano' && !window.AuraConfigState.isDirty()`).Bool() {
		t.Fatal("activation did not preserve the checked options or left a stale draft")
	}

	// Load the actual lazy Desktop recorder and send a synthetic local WAV.
	if !page.MustEval(`async()=>{
    await new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.onload=resolve;script.onerror=reject;script.src='/js/chat/modules/voice-recorder.js';document.head.append(script);
    });
    const recorder=window.VoiceRecorder;
    const nativeFetch=window.fetch;
    let sent,raw,transcript;
    window.fetch=async (url,init)=>{
        if(url==='/api/voice/input')return Response.json({mode:'cohere_nano'});
        if(url!=='/api/upload-voice')return nativeFetch(url,init);
        sent=init.headers['X-AuraGo-ASR'];
        raw=await init.body.get('audio').arrayBuffer();
        return Response.json({transcription:'sample'});
    };
    recorder.onTranscription=t=>{transcript=t};
    recorder.onError=()=>{};
    const wav=new Uint8Array(44+8000);
    wav.set([82,73,70,70,0,0,0,0,87,65,86,69,102,109,116,32,16,0,0,0,1,0,1,0,64,31,0,0,128,62,0,0,2,0,16,0,100,97,116,97]);
    const v=new DataView(wav.buffer);v.setUint32(4,wav.length-8,true);v.setUint32(40,8000,true);
    await recorder.upload(new Blob([wav],{type:'audio/wav'}),await recorder.inputMode());
    window.fetch=nativeFetch;
    return transcript==='sample' && sent==='cohere_nano' && new DataView(raw).getUint32(24,true)===16000 && raw.byteLength===16044;
 }`).Bool() {
		t.Fatal("recorder lost local route or PCM conversion")
	}
}
