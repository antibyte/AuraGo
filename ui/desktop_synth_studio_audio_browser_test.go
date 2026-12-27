package ui

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestDesktopSynthStudioAudioBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	mux := http.NewServeMux()
	mux.Handle("/js/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/artifact", func(w http.ResponseWriter, r *http.Request) {
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			if err := os.MkdirAll(dir, 0o755); err != nil {
				t.Fatal(err)
			}
			body, err := io.ReadAll(r.Body)
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(dir, "neon-sketch-demo.wav"), body, 0o644); err != nil {
				t.Fatal(err)
			}
		}
		if _, err := io.Copy(io.Discard, r.Body); err != nil {
			t.Error(err)
			http.Error(w, "artifact upload failed", http.StatusBadRequest)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<!doctype html><html><head><meta charset="utf-8"></head><body>
<button id="audio-gesture">Enable audio</button>
<script src="/js/vendor/synth-studio/gm-data.js"></script>
<script src="/js/desktop/apps/synth-studio-presets.js"></script>
<script src="/js/desktop/apps/synth-studio-model.js"></script>
<script src="/js/desktop/apps/synth-studio-demo-songs.js"></script>
<script src="/js/desktop/apps/synth-studio-fx.js"></script>
<script src="/js/desktop/apps/synth-studio-voices.js"></script>
<script src="/js/desktop/apps/synth-studio-audio.js"></script>
</body></html>`)
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	page := newSmokeBrowser(t).MustPage().Timeout(300 * time.Second)
	defer page.Close()
	page.MustNavigate(srv.URL + "/fixture").MustWaitLoad()
	if !page.MustEval(`async()=>{
 const original=AudioContext.prototype.resume;let finish;
 AudioContext.prototype.resume=function(){return new Promise(resolve=>{finish=resolve})};
 const player=SynthStudioAudio.create();let ticks=0;
 const project={version:3,tempo:120,ppq:480,tracks:[{id:'race',instrument:'lead-saw',clips:[{start:0,length:120,notes:[{pitch:60,start:0,duration:120,velocity:0.7}],controllers:[]}]}]};
 const pending=player.play(project,0,()=>ticks++);player.stop();finish();await pending;
 AudioContext.prototype.resume=original;
 player.dispose();return ticks===0;
}`).Bool() {
		t.Fatal("stop before AudioContext unlock completion allowed a stale playback start")
	}
	page.MustEval(`()=>{window.audioTestPlayer=SynthStudioAudio.create();document.querySelector('#audio-gesture').onclick=()=>{window.audioReady=audioTestPlayer.unlock()}}`)
	page.MustElement("#audio-gesture").MustClick()
	result := page.MustEval(`async()=>{
 await window.audioReady;
 const check=(condition,message)=>{if(!condition)throw Error(message)};
 const catalog=window.SynthStudioPresets;
 check(catalog.categories.length===5,'five preset categories');
 check(catalog.presets.length===120,'120 curated presets');
 check(['drums','bass','leads','pads','keys'].every(category=>catalog.presets.filter(p=>p.category===category).length===24),'24 presets in each category');
 check(catalog.gm.length===128&&catalog.gm[0].id==='gm-0'&&catalog.gm[127].id==='gm-127','128 GM melodic patches');
 check(catalog.drums.length===24&&catalog.get('drum-shaker').drumNote===70&&catalog.get('drum-cowbell').drumNote===56,'twenty-four standard-note kit sounds');
 check(window.SynthStudioGMData.drums.length===47,'GM drum map spans notes 35 through 81');

 const masterSpec={volume:1,low:0,mid:0,high:0,threshold:0,ratio:1,knee:0,attack:0.003,release:0.18,width:1};
 // Measure the output ceiling through real Web Audio nodes. Feeding the
 // limiter stage directly isolates it from the compressor's start-up transient.
 const limiterLevels={};
 for(const [name,level] of [['quiet',0.25],['knee',0.7],['hot',2]]){
  const ctx=new OfflineAudioContext(2,2048,44100);
  const strip=SynthStudioFX.createMaster(ctx,masterSpec);
  strip.perfGate.disconnect();
  const tone=ctx.createBuffer(2,2048,44100);
  for(let channel=0;channel<2;channel++)tone.getChannelData(channel).fill(level);
  const source=ctx.createBufferSource();source.buffer=tone;source.connect(strip.limiterPre);source.start(0);
  limiterLevels[name]=(await ctx.startRendering()).getChannelData(0)[1948];
 }
 check(Math.abs(limiterLevels.quiet-0.25)<0.001,'the master ceiling leaves clean levels untouched');
 check(Math.abs(limiterLevels.knee-0.7)<0.001,'the master ceiling stays transparent up to its knee');
 check(Math.abs(limiterLevels.hot-SynthStudioFX.MASTER_CEILING)<0.001,'a hot peak lands on the shared output ceiling instead of the PCM rails');
 // The full strip must keep a centred signal centred and at its level, and a
 // hard-left signal out of the right channel: the mid/side matrix is neutral at
 // width 1. Render long enough for the compressor detector to settle.
 const stripLevels=async(width,left,right)=>{
  const frames=44100;
  const ctx=new OfflineAudioContext(2,frames,44100);
  const strip=SynthStudioFX.createMaster(ctx,{...masterSpec,width});
  const tone=ctx.createBuffer(2,frames,44100);
  tone.getChannelData(0).fill(left);tone.getChannelData(1).fill(right);
  const source=ctx.createBufferSource();source.buffer=tone;source.connect(strip.input);source.start(0);
  const rendered=await ctx.startRendering();
  return {left:rendered.getChannelData(0)[frames-100],right:rendered.getChannelData(1)[frames-100]};
 };
 const centred=await stripLevels(1,0.25,0.25);
 check(Math.abs(centred.left-0.25)<0.01&&Math.abs(centred.right-0.25)<0.01,'neutral stereo width preserves level and centre '+JSON.stringify(centred));
 const panned=await stripLevels(1,0.25,0);
 check(Math.abs(panned.left-0.25)<0.01&&Math.abs(panned.right)<0.01,'neutral stereo width keeps a hard-left signal out of the right channel '+JSON.stringify(panned));
 const widened=await stripLevels(2,1.5,0);
 check(Math.abs(widened.left)<=SynthStudioFX.MASTER_CEILING+0.01&&Math.abs(widened.right)<=SynthStudioFX.MASTER_CEILING+0.01,'the ceiling also catches a widened hot peak '+JSON.stringify(widened));

 const makeProject=(instrument,notes)=>({version:3,name:'Audio test',tempo:120,ppq:480,beatsPerBar:4,loop:{enabled:false,start:0,end:0},tracks:[{id:'track',name:'Track',instrument,volume:0.8,pan:0,mute:false,solo:false,params:{tone:0.5,resonance:0,drive:0,attack:0.01,release:0.12,reverb:0,delay:0},clips:[{id:'clip',name:'Clip',start:0,length:notes.length?notes.at(-1).start+notes.at(-1).duration:0,notes,controllers:[]}]}]});
 const render=(instrument,notes)=>window.SynthStudioAudio.renderWav(makeProject(instrument,notes));
 const readPCM=async blob=>{
   const bytes=await blob.arrayBuffer(),view=new DataView(bytes);
   check(view.getUint32(0,false)===0x52494646&&view.getUint32(8,false)===0x57415645,'valid RIFF/WAVE header');
   check(view.getUint16(22,true)===2&&view.getUint32(24,true)===44100&&view.getUint16(34,true)===16,'stereo 44.1 kHz PCM16');
   check(view.getUint32(40,true)===bytes.byteLength-44,'valid PCM data length');
   const samples=new Int16Array(bytes,44),rms=(start,end)=>{
     let sum=0,count=0;
     for(let frame=Math.max(0,Math.floor(start*44100));frame<Math.min(view.getUint32(40,true)/4,Math.ceil(end*44100));frame++){
       const l=samples[frame*2]/32768,r=samples[frame*2+1]/32768;sum+=l*l+r*r;count+=2;
     }
     return count?Math.sqrt(sum/count):0;
   };
   for(const sample of samples)check(Number.isFinite(sample),'finite PCM sample');
   return {bytes:bytes.byteLength,rms,samples};
 };
 const held=await readPCM(await render('lead-saw',[{id:'held',pitch:60,start:0,duration:480,velocity:0.9}]));
 check(held.rms(0.2,0.42)>0.01,'held note remains audible before note-off');
 check(held.rms(1.2,1.4)<0.001,'released note fades to silence');

 const movement=makeProject('lead-saw',[{id:'moving',pitch:84,start:0,duration:1920,velocity:.8}]);
 movement.tracks[0].params.tone=0;
 const still=await readPCM(await SynthStudioAudio.renderWav(movement));
 movement.tracks[0].automation=[{tick:960,parameter:'tone',value:1},{tick:1440,parameter:'reverb',value:.6}];
 const moving=await readPCM(await SynthStudioAudio.renderWav(movement));
 check(Math.abs(still.rms(.2,.8)-moving.rms(.2,.8))<.001,'automation leaves earlier PCM unchanged');
 let movementDifference=0;for(let i=44100*2;i<44100*3;i++)movementDifference+=Math.abs(still.samples[i]-moving.samples[i]);
 check(movementDifference>10000,'WAV contains scheduled sound movement');
 check(SynthStudioAudio.prepareRender(movement).selected.filter(e=>e.type==='automation').length===2,'offline and live share automation event preparation');
 const sliceNote=(id,start,duration,pitch)=>({id,pitch,start,duration,velocity:.8});
 const sliceTrack=(id,instrument,notes,controllers=[],automation=[])=>({...makeProject(instrument,notes).tracks[0],id,name:id,automation,clips:[{id:id+'-clip',name:id,start:0,length:5760,notes,controllers}]});
 const slicedProject=makeProject('lead-saw',[]);
 slicedProject.tracks=[
  sliceTrack('bass','bass-acid',[sliceNote('b0',0,480,36),sliceNote('b1',1920,240,43),sliceNote('b2',3840,480,38)],[],[{tick:2880,parameter:'tone',value:.9}]),
  sliceTrack('pad',SynthStudioPresets.presets.find(p=>p.category==='pads').id,[sliceNote('p0',0,240,60),sliceNote('p1',480,240,64),sliceNote('p2',960,240,67)],[{tick:0,type:'sustain',value:1},{tick:2400,type:'bend',value:.6},{tick:3000,type:'modulation',value:.8},{tick:4300,type:'sustain',value:0}]),
  sliceTrack('drums','drums-kit',[0,960,1920,2880,3840,4800].map((start,i)=>sliceNote('d'+i,start,60,[36,38,42][i%3])))];
 const slicedPCM=await readPCM(await SynthStudioAudio.renderWav(slicedProject));
 const suspendOffline=OfflineAudioContext.prototype.suspend;let upFrontPCM;
 try{OfflineAudioContext.prototype.suspend=undefined;upFrontPCM=await readPCM(await SynthStudioAudio.renderWav(slicedProject))}finally{OfflineAudioContext.prototype.suspend=suspendOffline}
 let slicedPeak=0,slicedWorst=0;for(let i=0;i<slicedPCM.samples.length;i++){slicedPeak=Math.max(slicedPeak,Math.abs(slicedPCM.samples[i]));slicedWorst=Math.max(slicedWorst,Math.abs(slicedPCM.samples[i]-upFrontPCM.samples[i]))}
 check(slicedPCM.samples.length===upFrontPCM.samples.length&&slicedPeak>1000&&slicedWorst<=16,'the sliced render equals a render that creates every voice up front (peak '+slicedPeak+', largest difference '+slicedWorst+' LSB)');

 // A note sounds the same until its end, however long it is: the release must not flatten the running attack or decay.
 const presetList=SynthStudioPresets.presets.filter(p=>p.patch);
 const untilEnd={'long decay':{preset:presetList.find(p=>p.category==='keys'&&p.patch.decay>=.6&&p.patch.sustain<.1),attack:.01},'slow attack':{preset:presetList.find(p=>p.id==='lead-saw'),attack:.8}};
 const renderNote=async(entry,duration)=>{const project=makeProject(entry.preset.id,[{id:'n',pitch:60,start:0,duration,velocity:.8}]);project.tracks[0].params.attack=entry.attack;return readPCM(await SynthStudioAudio.renderWav(project))};
 for(const [name,entry] of Object.entries(untilEnd)){
  const preset=entry.preset,short=await renderNote(entry,480),long=await renderNote(entry,2880);
  let peak=0,worst=0;for(let i=0;i<Math.floor(.49*44100)*2;i++){peak=Math.max(peak,Math.abs(short.samples[i]));worst=Math.max(worst,Math.abs(short.samples[i]-long.samples[i]))}
  check(peak>1000&&worst<=16,'a 0.5 s note ('+name+', '+preset.id+') sounds like the 3 s note until its end (peak '+peak+', largest difference '+worst+' LSB)');
 }
 // Live: the release is planned 0.12 s before the note end instead of up front.
 const liveVoice=async early=>{
  const context=new OfflineAudioContext(2,44100,44100),mix=SynthStudioVoices.makeMix(context,{}),track=makeProject(untilEnd['long decay'].preset.id,[]).tracks[0];
  const bus=SynthStudioVoices.createTrackBus(context,mix,track),voice=SynthStudioVoices.createVoice(context,mix,bus,SynthStudioVoices.makeTrackState(),track,60,.8,0,SynthStudioVoices.operatorsFor(track,60));
  if(early)SynthStudioVoices.releaseVoice(voice,.5);else context.suspend(.38).then(()=>{SynthStudioVoices.releaseVoice(voice,.5);context.resume()});
  return (await context.startRendering()).getChannelData(0);
 };
 const liveEarly=await liveVoice(true),liveLate=await liveVoice(false);
 let liveWorst=0,livePeak=0;for(let i=0;i<liveEarly.length;i++){livePeak=Math.max(livePeak,Math.abs(liveEarly[i]));liveWorst=Math.max(liveWorst,Math.abs(liveEarly[i]-liveLate[i]))}
 check(livePeak>0.03&&liveWorst<0.001,'a release planned 0.12 s ahead gives the same render as one planned up front (peak '+livePeak+', largest difference '+liveWorst+')');

 const sustained=makeProject('lead-saw',[{id:'sustain',pitch:60,start:0,duration:48,velocity:0.9}]);
 sustained.tracks[0].clips[0].length=240;
 sustained.tracks[0].clips[0].controllers=[{tick:0,type:'sustain',value:1}];
 const sustainedProject=makeProject('lead-saw',sustained.tracks[0].clips[0].notes);
 sustainedProject.tracks[0].clips[0].length=240;
 sustainedProject.tracks[0].clips[0].controllers=[{tick:0,type:'sustain',value:1}];
 const naturalProjectWav=await readPCM(await window.SynthStudioAudio.renderWav(sustainedProject));
 check(naturalProjectWav.rms(0.62,0.8)<0.001,'natural arrangement end releases a sustain-held voice');
 const heldBySustain=makeProject('lead-saw',Array.from({length:257},(_,i)=>({id:'s'+i,pitch:60,start:i*2,duration:1,velocity:0.5})));
 heldBySustain.tracks[0].clips[0].controllers=[{tick:0,type:'sustain',value:1},{tick:800,type:'sustain',value:0}];
 let sustainCode='';try{await window.SynthStudioAudio.renderWav(heldBySustain)}catch(error){sustainCode=error.code}
 check(sustainCode==='SYNTH_STUDIO_RENDER_BUDGET','sustain-held notes count toward the overlap safety budget');

	const sparse=Array.from({length:160},(_,i)=>({id:'n'+i,pitch:48+(i%25),start:i*96,duration:48,velocity:0.75}));
 const long=await readPCM(await render('lead-saw',sparse));
	check(long.bytes>3_000_000,'long arrangement rendered a substantial WAV');
	for(const i of [8,70,150]){
   const start=i*96/960+0.012;
   check(long.rms(start,start+0.035)>0.003,'long arrangement keeps late notes audible at index '+i);
 }

 const one=[{id:'one',pitch:69,start:0,duration:180,velocity:0.8}];
 const saw=await readPCM(await render('lead-saw',one));
 const bell=await readPCM(await render('key-bell',one));
 let difference=0;
 for(let i=0;i<Math.min(saw.samples.length,bell.samples.length);i++)difference+=Math.abs(saw.samples[i]-bell.samples[i]);
 check(difference>100000,'different presets render distinct timbres');

 const fxProj=makeProject('lead-supersaw',one);
 fxProj.tracks[0].params={tone:0.7,resonance:0.5,drive:0.45,attack:0.01,release:0.15,reverb:0.25,delay:0.2};
 fxProj.tracks[0].fx={inserts:[{type:'chorus',mix:0.55,rate:0.6,depth:0.4,feedback:0.1,tone:0.3},{type:'phaser',mix:0.4,rate:0.42,depth:0.5,feedback:0.35,tone:0.35}]};
  const fxRendered=await readPCM(await window.SynthStudioAudio.renderWav(fxProj));
  check(fxRendered.rms(0.05,0.18)>0.01,'new supersaw preset and full FX chain render audible output');

  for(const fxType of ['shimmer','pingpong','wavefold','formant','resonator','autofilter']){
   const pFx=makeProject('lead-supersaw',one);
   pFx.tracks[0].fx={inserts:[SynthStudioModel.insertSpec(fxType,{mix:0.7})]};
   const outFx=await readPCM(await window.SynthStudioAudio.renderWav(pFx));
   check(outFx.rms(0.04,0.22)>0.005,'new insert '+fxType+' renders audible stereo PCM output');
  }

  // Dense projects must export with their peaks intact: the exporter scales
  // the mixdown to its ceiling instead of hard-clipping at the PCM rails.
  const hot=makeProject('lead-saw',Array.from({length:16},(_,i)=>({id:'h'+i,pitch:60+i%3,start:i*120,duration:120,velocity:0.95})));
  hot.tracks[0].volume=1.4;
  hot.master={volume:1.2,low:0,mid:0,high:0,threshold:0,ratio:1,width:1,plateSize:0.5,plateDecay:0.65,echoFeedback:0.28,echoSync:'1/8'};
  const hotWav=await readPCM(await window.SynthStudioAudio.renderWav(hot));
  let maxAbs=0,rails=0;
  for(const sample of hotWav.samples){const a=Math.abs(sample);if(a>maxAbs)maxAbs=a;if(sample===32767||sample===-32768)rails++;}
  check(maxAbs>1000,'the overdriven export still carries audio');
  check(rails===0,'hot mixes export without hard-clipped samples');
  check(maxAbs<=32767*0.97+1,'the export ceiling keeps the peak below full scale');

 const overlap=makeProject('lead-saw',Array.from({length:257},(_,i)=>({id:'o'+i,pitch:60,start:0,duration:480,velocity:0.6})));
 let overlapCode='';try{await window.SynthStudioAudio.renderWav(overlap)}catch(error){overlapCode=error.code}
 check(overlapCode==='SYNTH_STUDIO_RENDER_BUDGET','overlap safety budget is enforced');
 const tooLong=makeProject('lead-saw',[{id:'long',pitch:60,start:0,duration:288000,velocity:0.7}]);
 let exportCode='';try{await window.SynthStudioAudio.renderWav(tooLong)}catch(error){exportCode=error.code}
 check(exportCode==='export_limit','five-minute export ceiling includes the effect tail');

	const player=window.audioTestPlayer;
 const loopProject=makeProject('lead-saw',[{id:'loop',pitch:60,start:0,duration:120,velocity:0.5}]);
 loopProject.tempo=300;loopProject.loop={enabled:true,start:0,end:120};
 loopProject.tracks[0].clips[0].length=120;
 loopProject.tracks[0].clips[0].controllers=[{tick:60,type:'sustain',value:1},{tick:60,type:'bend',value:0.5},{tick:60,type:'modulation',value:0.8}];
 let previousTick=-1,wraps=0;
 const loopDone=player.play(loopProject,0,tick=>{if(previousTick>=0&&tick<previousTick-10)wraps++;previousTick=tick});
 await new Promise(resolve=>setTimeout(resolve,320));
 player.stop();await loopDone;
 check(wraps>=2,'loop playback crosses multiple controller-reset cycles');
 check(typeof player.panic==='function'&&player.panic()===true,'live input panic is available without a sequencer');
 const release=player.noteOn('audition',60,0.5);
 player.addController('audition','sustain',1);
 release();
 check(player.panic('audition')===true,'live panic releases sustain-held voices by track');
 player.dispose();

 // The recomposed showcase renders as an actual song: a quiet intro, a lifted
 // chorus, a stripped break and a hot finale. Section loudness is measured
 // from the same offline render the WAV export uses, and the mix is uploaded
 // as an artifact when AURAGO_BROWSER_ARTIFACT_DIR is set.
 const demo=SynthStudioModel.demo();
 const demoBlob=await window.SynthStudioAudio.renderWav(demo);
 const demoWav=await readPCM(demoBlob);
 const bar=60/demo.tempo*4;
 const section=(from,to)=>demoWav.rms(from*bar,to*bar-.1);
 const sections={intro:section(0,4),verse:section(4,12),build:section(12,16),chorus:section(16,24),break:section(24,28),finale:section(28,32)};
 check(sections.chorus>sections.verse,'the chorus lifts over the verse');
 check(sections.break<sections.chorus,'the break strips the arrangement down');
 check(sections.break<sections.intro||sections.break<sections.verse,'the break is the quietest full section');
 check(sections.finale>sections.break+.02,'the finale returns with energy');
 check(demoWav.rms(15*bar,16*bar)>demoWav.rms(12*bar,13*bar),'the build crescendos into the chorus');
 let demoPeak=0,demoRails=0;
 for(const sample of demoWav.samples){const a=Math.abs(sample);if(a>demoPeak)demoPeak=a;if(sample===32767||sample===-32768)demoRails++;}
 check(demoRails===0,'the showcase exports without hard-clipped samples');
 check(demoPeak>10000,'the showcase exports with audible level');
 for(const extraId of ['velvet-horizon','solar-pulse']){
  const extra=SynthStudioModel.demo(extraId);
  const extraBlob=await window.SynthStudioAudio.renderWav(extra);
  const extraWav=await readPCM(extraBlob);
  let extraPeak=0,extraRails=0;
  for(const sample of extraWav.samples){const a=Math.abs(sample);if(a>extraPeak)extraPeak=a;if(sample===32767||sample===-32768)extraRails++;}
  check(extraRails===0,extraId+' exports without hard-clipped samples');
  check(extraPeak>8000,extraId+' exports with audible level');
 }
 const upload=await fetch('/artifact',{method:'POST',body:demoBlob});
 check(upload.ok,'the fixture accepts the complete WAV upload');
 return JSON.stringify({ok:true,notes:sparse.length,longWavBytes:long.bytes,heldRms:held.rms(0.2,0.42),sections});
}`).Str()
	if result == "" || result[0] != '{' || result[len(result)-1] != '}' {
		t.Fatalf("audio browser test returned unexpected result: %s", result)
	}
	if result[6:10] != "true" {
		t.Fatalf("audio browser assertions failed: %s", result)
	}
}
