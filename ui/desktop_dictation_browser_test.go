package ui

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

// Everything the dictation module touches in the browser is stubbed: recognition, microphone, recorder,
// decoder and the voice endpoints. The test drives real clicks, key events and innerHTML re-renders.
const dictationFixtureStubs = `()=>{
	window.t=key=>key;
	window.notes=[];
	window.showDesktopNotification=payload=>notes.push(payload.message);
	window.iconMarkup=()=>'<span class="vd-dictate-icon"></span>';
	window.voiceMode='browser';
	window.recs=[];
	window.calls={gum:0,stopped:0,uploads:[],urls:[]};
	window.SpeechRecognition=class{constructor(){recs.push(this);this.started=0;}start(){this.started++;}stop(){this.stopCalled=true;setTimeout(()=>this.onend&&this.onend(),10);}abort(){this.aborted=true;}};
	navigator.mediaDevices.getUserMedia=async()=>{calls.gum++;const tracks=[{stop(){calls.stopped++;}}];return{getTracks:()=>tracks};};
	window.MediaRecorder=class{
		static isTypeSupported(){return true;}
		constructor(){this.state='inactive';this.mimeType='audio/webm';}
		start(){this.state='recording';}
		stop(){if(this.state==='inactive')return;this.state='inactive';if(this.ondataavailable)this.ondataavailable({data:new Blob([new Uint8Array(300)],{type:'audio/webm'})});setTimeout(()=>this.onstop&&this.onstop(),5);}
	};
	OfflineAudioContext.prototype.decodeAudioData=async function(){
		return{length:1600,duration:0.1,numberOfChannels:1,getChannelData:()=>Float32Array.from({length:1600},(_,i)=>Math.sin(i/10)*0.5)};
	};
	window.fetch=async(url,opts={})=>{
		const json=body=>new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}});
		calls.urls.push(String(url));
		if(url==='/api/voice/input')return json({mode:voiceMode});
		if(url==='/api/speech-lab/status')return json({enabled:true,chat_input_enabled:true,asr_ok:true});
		if(url==='/api/upload-voice'){
			if(window.hangUpload)return new Promise(()=>{});
			const file=opts.body.get('audio');
			const head=new DataView(await file.slice(0,44).arrayBuffer());
			calls.uploads.push({name:file.name,type:file.type,riff:head.getUint32(0,false),channels:head.getUint16(22,true),rate:head.getUint32(24,true),bits:head.getUint16(34,true),asr:(opts.headers||{})['X-AuraGo-ASR']||''});
			return json({transcription:'hello from lab'});
		}
		return json({});
	};
	window.until=async(check,ms=3000)=>{const stop=Date.now()+ms;while(Date.now()<stop){if(check())return true;await new Promise(r=>setTimeout(r,20));}return false;};
	window.res=(text,final)=>{const r=[{transcript:text}];r.isFinal=final;return r;};
	window.formHtml=value=>'<form id="f"><textarea id="ta">'+value+'</textarea>'+AuraDictation.buttonMarkup({target:'#ta',scope:'#f'})+'</form>';
	window.mount=html=>{document.body.innerHTML='<div class="vd-window" id="win">'+html+'</div>';};
	window.btn=()=>document.querySelector('[data-vd-dictate]');
	window.leaseFree=async()=>{try{const lease=await AuraBrowserAudioLease.acquire('dictation','probe');AuraBrowserAudioLease.release(lease.token);return true;}catch(_){return false;}};
}`

func TestDesktopDictationBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	p := newSmokeBrowser(t).MustPage(newPrecisionSmokeOrigin(t)).Timeout(60 * time.Second)
	defer p.MustClose()
	p.MustSetDocumentContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body></body></html>`)
	p.MustEval(dictationFixtureStubs)
	for _, file := range []string{"js/shared/browser-audio-lease.js", "js/desktop/core/dictation-runtime.js"} {
		if err := p.AddScriptTag("", normalizeAssetText(mustReadUIFile(t, file))); err != nil {
			t.Fatal(err)
		}
	}
	run := func(script string) map[string]any {
		t.Helper()
		var out map[string]any
		raw := p.MustEval(script).Str()
		if err := json.Unmarshal([]byte(raw), &out); err != nil {
			t.Fatalf("unexpected result %q: %v", raw, err)
		}
		if msg, bad := out["error"]; bad {
			t.Fatalf("%v", msg)
		}
		return out
	}

	// 1. Final phrases land at the cursor with spaces, existing text stays, nothing is submitted.
	got := run(`async()=>{
		mount(formHtml('Hello world'));
		window.submits=0;document.getElementById('f').addEventListener('submit',e=>{e.preventDefault();submits++;});
		const ta=document.getElementById('ta');ta.focus();ta.setSelectionRange(5,5);
		btn().click();
		if(!await until(()=>recs.length&&recs[recs.length-1].started&&btn().dataset.state==='listening'))return JSON.stringify({error:'never listening'});
		const rec=recs[recs.length-1];
		rec.onresult({results:[res('there',true)]});
		rec.onend();
		if(rec.started!==2)return JSON.stringify({error:'recognition was not restarted'});
		rec.onresult({results:[res('again',true)]});
		const value=ta.value;
		rec.onresult({results:[res('partial words',false)]});
		const pill=document.querySelector('.vd-dictate-pill');
		const interimOnlyInPill=!!pill&&pill.textContent.includes('partial words')&&ta.value===value;
		rec.onresult({results:[res('',false)]});
		return JSON.stringify({value,submits,interimOnlyInPill,pressed:btn().getAttribute('aria-pressed')});
	}`)
	if got["value"] != "Hello there again world" || got["submits"] != float64(0) || got["interimOnlyInPill"] != true || got["pressed"] != "true" {
		t.Fatalf("browser mode insertion: %v", got)
	}

	// 2. The panel is re-rendered through innerHTML while dictating; the next phrase lands in the new field.
	// 5. Esc finishes without reaching a document-level Esc handler.
	got = run(`async()=>{
		const value=document.getElementById('ta').value;
		document.getElementById('win').innerHTML=formHtml(value);
		const rec=recs[recs.length-1];
		rec.onend();
		rec.onresult({results:[res('new',true)]});
		const after=document.getElementById('ta').value;
		const listening=btn().dataset.state==='listening'&&btn().getAttribute('aria-pressed')==='true';
		window.docEsc=0;document.addEventListener('keydown',e=>{if(e.key==='Escape')docEsc++;});
		document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
		const idle=await until(()=>!document.querySelector('.vd-dictate-pill')&&btn().dataset.state==='idle');
		return JSON.stringify({after,listening,docEsc,idle,stopCalled:!!rec.stopCalled,leaseFree:await leaseFree()});
	}`)
	if got["after"] != "Hello there again new world" || got["listening"] != true {
		t.Fatalf("re-render during dictation: %v", got)
	}
	if got["docEsc"] != float64(0) || got["idle"] != true || got["stopCalled"] != true || got["leaseFree"] != true {
		t.Fatalf("Esc handling: %v", got)
	}

	// 3. Removing the window cancels: tracks are stopped, the lease is free, nothing is uploaded.
	got = run(`async()=>{
		voiceMode='speech_lab';calls.gum=0;calls.stopped=0;calls.uploads.length=0;
		mount(formHtml(''));btn().click();
		if(!await until(()=>calls.gum===1&&btn().dataset.state==='listening'))return JSON.stringify({error:'recorder never listening'});
		document.getElementById('win').remove();
		const gone=await until(()=>!document.querySelector('.vd-dictate-pill')&&calls.stopped===1,2000);
		return JSON.stringify({gone,stopped:calls.stopped,uploads:calls.uploads.length,leaseFree:await leaseFree()});
	}`)
	if got["gone"] != true || got["stopped"] != float64(1) || got["uploads"] != float64(0) || got["leaseFree"] != true {
		t.Fatalf("closing the window: %v", got)
	}

	// 4. Speech Lab mode uploads 16 kHz mono PCM16 WAV and inserts the returned transcript.
	got = run(`async()=>{
		calls.uploads.length=0;calls.urls.length=0;calls.stopped=0;
		mount(formHtml(''));btn().click();
		if(!await until(()=>btn().dataset.state==='listening'))return JSON.stringify({error:'recorder never listening'});
		btn().click();
		const done=await until(()=>document.getElementById('ta').value!=='');
		return JSON.stringify({done,value:document.getElementById('ta').value,upload:calls.uploads[0]||null,status:calls.urls.includes('/api/speech-lab/status'),stopped:calls.stopped,leaseFree:await leaseFree()});
	}`)
	upload, _ := got["upload"].(map[string]any)
	if got["value"] != "hello from lab" || got["status"] != true || got["stopped"] != float64(1) || got["leaseFree"] != true ||
		upload == nil || upload["name"] != "recording.wav" || upload["type"] != "audio/wav" ||
		upload["riff"] != float64(0x52494646) || upload["channels"] != float64(1) || upload["rate"] != float64(16000) || upload["bits"] != float64(16) {
		t.Fatalf("Speech Lab upload: %v", got)
	}

	// A late phrase after the app sent the message (field emptied) is dropped and ends the session.
	got = run(`async()=>{
		voiceMode='browser';mount(formHtml('ask'));btn().click();
		if(!await until(()=>btn().dataset.state==='listening'))return JSON.stringify({error:'never listening'});
		const rec=recs[recs.length-1];rec.onend();rec.onresult({results:[res('more',true)]});
		const ta=document.getElementById('ta');ta.value='';
		rec.onend();rec.onresult({results:[res('late',true)]});
		return JSON.stringify({value:ta.value,state:btn().dataset.state});
	}`)
	if got["value"] != "" || got["state"] != "idle" {
		t.Fatalf("late phrase after send: %v", got)
	}

	// Esc while transcribing cancels a hanging upload.
	got = run(`async()=>{
		voiceMode='speech_lab';window.hangUpload=true;calls.stopped=0;
		mount(formHtml(''));btn().click();
		if(!await until(()=>btn().dataset.state==='listening'))return JSON.stringify({error:'never listening'});
		btn().click();
		if(!await until(()=>btn().dataset.state==='transcribing'))return JSON.stringify({error:'never transcribing'});
		await new Promise(r=>setTimeout(r,100));
		document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
		const idle=await until(()=>btn().dataset.state==='idle'&&!document.querySelector('.vd-dictate-pill'),1000);
		window.hangUpload=false;
		return JSON.stringify({idle,leaseFree:await leaseFree()});
	}`)
	if got["idle"] != true || got["leaseFree"] != true {
		t.Fatalf("Esc while transcribing: %v", got)
	}

	// 7. In a modal <dialog> the pill sits in the top layer and a real Esc keeps the dialog open.
	got = run(`async()=>{
		voiceMode='browser';notes.length=0;
		document.body.innerHTML='<dialog id="dlg"><div class="vd-window" id="win">'+formHtml('')+'</div></dialog>';
		document.getElementById('dlg').showModal();document.getElementById('ta').focus();
		btn().click();
		if(!await until(()=>btn().dataset.state==='listening'))return JSON.stringify({error:'never listening'});
		const pill=document.querySelector('.vd-dictate-pill');
		return JSON.stringify({popover:!!pill&&pill.matches(':popover-open')});
	}`)
	if got["popover"] != true {
		t.Fatalf("pill is not a popover above the dialog: %v", got)
	}
	p.MustElement("#ta").MustFocus()
	if err := p.Keyboard.Type(input.Escape); err != nil {
		t.Fatal(err)
	}
	got = run(`async()=>{
		const idle=await until(()=>!document.querySelector('.vd-dictate-pill')&&btn().dataset.state==='idle');
		return JSON.stringify({idle,open:document.getElementById('dlg').open});
	}`)
	if got["idle"] != true || got["open"] != true {
		t.Fatalf("Esc in a modal dialog: %v", got)
	}

	// 6. A busy audio lease shows the notification and records nothing.
	got = run(`async()=>{
		voiceMode='browser';const gum=calls.gum,recsBefore=recs.length;notes.length=0;
		const other=await AuraBrowserAudioLease.acquire('live-speech','other-owner');
		mount(formHtml(''));btn().click();
		const shown=await until(()=>notes.includes('desktop.dictate_busy'));
		AuraBrowserAudioLease.release(other.token);
		return JSON.stringify({shown,gum:calls.gum-gum,recs:recs.length-recsBefore,state:btn().dataset.state,pill:!!document.querySelector('.vd-dictate-pill')});
	}`)
	if got["shown"] != true || got["gum"] != float64(0) || got["recs"] != float64(0) || got["state"] != "idle" || got["pill"] != false {
		t.Fatalf("busy lease: %v", got)
	}
}
