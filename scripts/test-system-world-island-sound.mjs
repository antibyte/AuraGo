// Island sound and music: the music choice as pure state (phases, hysteresis, rests, flight, ducking, fallback), the
// emitter pool (4 voices, ramped takeover, near and far), and the layer inside the engine (loading, gating, dispose).
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {createFakeAudio} from './system-world-audio-fake.mjs';
import * as M from '../ui/js/desktop/apps/sysworld-music.js';
import * as I from '../ui/js/desktop/apps/sysworld-island-sound.js';
import {createCityAmbience} from '../ui/js/desktop/apps/sysworld-audio.js';

const folder=new URL('../ui/3d/system-world/island/audio/',import.meta.url);
const manifestText=readFileSync(new URL('manifest.json',folder),'utf8'),manifest=JSON.parse(manifestText).sounds;
const files=Object.fromEntries(manifest.filter(s=>s.kind==='music').map(s=>[s.id,s.file]));
const near=(a,b,msg,eps=1e-6)=>assert.ok(Math.abs(a-b)<=eps,msg+' '+a+' vs '+b);
const seeded=seed=>{let s=seed>>>0;return()=>(s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296;};
assert.equal(manifest.length,26);for(const s of manifest)assert.ok(existsSync(new URL(s.file,folder)),s.file);

// --- music choice ---------------------------------------------------------------------------------------------------
{
  assert.deepEqual([M.phaseOf(1,0),M.phaseOf(.2,.8),M.phaseOf(0,0),M.phaseOf(.3,.1)],['day','evening','night','night']);
  const s=M.createMusicState(seeded(1)),day={day:1,evening:0},eve={day:0,evening:1},night={day:0,evening:0};
  const run=(input,seconds)=>{for(let i=0;i<Math.round(seconds*20);i++)M.stepMusic(s,input,.05);};
  run(day,3);assert.equal(s.piece,'music-day');near(s.weight['music-day'],.5,'fades in over 6 s',.02);
  run(day,4);assert.equal(s.weight['music-day'],1);
  run(eve,5);run(day,1);run(eve,5);assert.equal(s.piece,'music-day','a flicker shorter than 8 s changes nothing');assert.equal(s.weight['music-day'],1);
  run(eve,3.2);assert.equal(s.piece,'music-evening');run(eve,3);near(s.weight['music-evening']+s.weight['music-day'],1,'phase cross-fade',.05);
  run(eve,3.1);assert.equal(s.weight['music-day'],0);assert.equal(s.weight['music-evening'],1);
  // flight: only after 4 s, 2.5 s in, 5 s out
  run({...eve,flying:true},3.9);assert.equal(s.piece,'music-evening','short hops keep the phase piece');
  run({...eve,flying:true},.2);assert.equal(s.piece,'music-flight');run({...eve,flying:true},2.6);assert.equal(s.weight['music-flight'],1);assert.equal(s.weight['music-evening'],0);
  run(eve,.05);assert.equal(s.piece,'music-evening');run(eve,2.5);near(s.weight['music-flight'],.49,'5 s out',.03);run(eve,2.7);assert.equal(s.weight['music-flight'],0);
  // end of a piece: 25..45 s of nature, then again
  M.endMusic(s,'music-evening');assert.ok(s.rest>=25&&s.rest<=45,'rest '+s.rest);const rest=s.rest;
  run(eve,rest-1);assert.equal(s.piece,null);assert.ok(Object.values(s.weight).every(w=>w===0),'pure nature sound');
  run(eve,1.5);assert.equal(s.piece,'music-evening');
  M.endMusic(s,'music-evening');run({...eve,flying:true},4.2);assert.equal(s.piece,'music-flight','flight ends a rest');
  // never more than two pieces audible
  const t=M.createMusicState(seeded(2));
  for(let i=0;i<4000;i++){const phase=[day,eve,night][Math.floor(i/190)%3];M.stepMusic(t,{...phase,flying:(i%700)>560},.05);
    assert.ok(Object.values(t.weight).filter(w=>w>0).length<=2,'two decks');}
  // ducking and fallback
  near(20*Math.log10(M.duckGain(true,false)),-8,'voice');near(20*Math.log10(M.duckGain(false,true)),-4,'indoors');near(20*Math.log10(M.duckGain(true,true)),-8,'voice indoors');assert.equal(M.duckGain(false,false),1);
  s.failed['music-night']=true;run(night,9);assert.equal(s.piece,null,'a failed piece is not wanted');
}
// --- music player with stand-in media elements --------------------------------------------------------------------
function fakeMedia(log){return()=>{const h={},el={paused:true,currentTime:0,duration:150,src:'',preload:'',plays:0,
  play(){this.paused=false;this.plays++;return Promise.resolve();},pause(){this.paused=true;},load(){},removeAttribute(n){if(n==='src')this.src='';},
  addEventListener(n,f){(h[n]||=new Set()).add(f);},removeEventListener(n,f){h[n]?.delete(f);},emit(n){for(const f of h[n]||[])f();},listeners:()=>Object.values(h).reduce((n,x)=>n+x.size,0)};log.push(el);return el;};}
{
  const fake=createFakeAudio(),log=[];fake.context.createMediaElementSource=()=>fake.node('media');
  const silent=M.createMusicPlayer(fake.context,{destination:fake.node('out'),media:null,url:f=>f});
  silent.setFiles(files);silent.setActive(true);silent.update(1,{day:1,evening:0});assert.equal(silent.fallback(),true,'no media: synthesis stays');assert.equal(silent.stats().elements,0);
  const before=fake.nodes.length,p=M.createMusicPlayer(fake.context,{destination:fake.node('out'),media:fakeMedia(log),url:f=>'x/'+f,timers:fake.timers,random:seeded(3)});
  p.setFiles(files);p.update(.1,{day:1,evening:0});assert.equal(log.length,0,'no element while music is not wanted');assert.equal(fake.nodes.length,before+1);
  p.setActive(true);const step=(i,sec)=>{for(let k=0;k<sec*20;k++){await0();p.update(.05,i);}};
  const await0=()=>{for(const el of log)if(!el.paused)el.currentTime+=.05;};
  step({day:1,evening:0},8);assert.equal(log.length,1);assert.equal(log[0].src,'x/music-day.ogg');near(p.stats().decks[0].gain,M.MUSIC.gain,'full level',.003);
  step({day:0,evening:1},16);const resumeAt=log[0].currentTime;assert.equal(log.length,2,'two elements at most');assert.equal(p.stats().piece,'music-evening');assert.ok(log[0].paused);
  step({day:1,evening:0},16);const d=p.stats().decks.find(x=>x.piece==='music-day');assert.ok(d,'back to day');
  const el=log.find(e=>e.src==='x/music-day.ogg');el.emit('loadedmetadata');assert.ok(el.currentTime>5,'resumes where it left off, not from the start: '+el.currentTime);assert.ok(resumeAt>10);
  el.emit('ended');step({day:1,evening:0},1);assert.equal(p.stats().piece,null);assert.ok(p.stats().rest>20);
  p.setActive(false);fake.timers.run(fake.context.currentTime+1);assert.ok(log.every(e=>e.paused),'hidden: paused');
  p.setActive(true);step({day:0,evening:0},40);const night=log.find(e=>e.src==='x/music-night.ogg');night.emit('error');assert.equal(p.fallback(),true,'a failed file brings the synthesis back');
  p.dispose();assert.ok(log.every(e=>e.paused&&!e.src&&e.listeners()===0),'no element keeps playing or listening');
  assert.equal(fake.live('media').length,0);assert.equal(fake.tasks.size,0);
}
// --- emitters -----------------------------------------------------------------------------------------------------
{
  near(I.waterGain('waterfall',5,30),1,'full inside radius');near(I.waterGain('waterfall',120,30),.25,'1/r');assert.equal(I.waterGain('stream',80,4),0,'out of reach');
  near(I.airCutoff(0),16000,'near');near(I.airCutoff(400),1200,'far',1);
  const list=Array.from({length:12},(_,i)=>({id:'fall-'+i,sound:'waterfall',x:i*40,y:0,z:0,radius:20,gain:1}));
  list.push({id:'s',sound:'stream',x:0,y:0,z:3,radius:3,gain:1});
  const out=I.mixEmitters(list,{x:0,y:0,z:0},I.createEmitterMix());
  assert.deepEqual(out.waterfall.map(v=>v.index),[0,1,2,3],'the four nearest');assert.equal(out.stream[0].index,12);
  assert.deepEqual(I.mixEmitters(list,{x:440,y:0,z:0},I.createEmitterMix()).waterfall.map(v=>v.index),[11,10,9,8]);
  // hysteresis: an incumbent 1 dB weaker keeps its place
  const two=[0,1,2,3,4].map(i=>({id:i,sound:'fountain',x:i<4?5:0,y:0,z:i<4?0:4.6,radius:2}));
  assert.ok(!I.mixEmitters(two,{x:0,y:0,z:0},I.createEmitterMix(),new Set([0,1,2,3])).fountain.some(v=>v.index===4));
}
// --- the layer: loading, pool, beds, shots, dispose ----------------------------------------------------------------
async function layerTest(tier){
  const fake=createFakeAudio(),c=fake.context,calls=[];
  const load=async p=>{calls.push(p);return p==='manifest.json'?new TextEncoder().encode(manifestText).buffer:new ArrayBuffer(8);};
  let got=null;
  // sources end at their scheduled stop time (a one-shot half a second after it started), not at once
  const make=c.createBufferSource;c.createBufferSource=()=>{const n=make();n.stop=at=>{n.stopped=true;n.stopAt=at??c.currentTime;};const start=n.start;n.start=(...a)=>{start.apply(n,a);if(!n.loop)n.stopAt=c.currentTime+.5;};return n;};
  const end=()=>{for(const n of fake.nodes)if(n.onended&&!n.ended&&n.stopAt<=c.currentTime){n.ended=true;n.onended();}};
  const layer=I.createIslandSound(c,{outdoor:fake.node('outdoor'),send:fake.node('send'),local:fake.node('local'),effects:fake.node('effects'),load,timers:fake.timers,random:seeded(4),tier,onManifest:m=>got=m});
  const falls=Array.from({length:10},(_,i)=>({id:'f'+i,sound:'waterfall',x:i*60,y:2,z:0,radius:25}));falls.push({id:'st',sound:'stream',x:0,y:2,z:4,radius:4});
  layer.setEmitters(falls);layer.setShore(()=>5);
  const l={x:0,y:2.4,z:0,fx:0,fz:-1,origin:{x:0,z:0}},w={green:1},frame={trams:[{x:100,z:100,heading:0,on:true},{x:0,z:0,heading:0,on:false}]},day={day:1,evening:0,weather:'clear'};
  const tick=async(seconds,m=day,lx=0)=>{for(let i=0;i<seconds*30;i++){c.currentTime+=1/30;l.x=l.origin.x=lx;layer.update(frame,w,l,m,c.currentTime,1/30);end();fake.timers.run(c.currentTime);
    const playing=new Map();for(const n of fake.nodes)if(n.kind==='source'&&n.started&&!n.disconnected&&n.links[0]?.kind==='filter'&&n.loop)playing.set(n.buffer,(playing.get(n.buffer)||0)+1);
    assert.ok([...playing.values()].every(n=>n<=I.POOL),'never more than four of one loop, fading ones included');assert.ok(layer.stats().water.waterfall.length<=I.POOL);
    if(i%5===0)await new Promise(r=>setImmediate(r));}};
  layer.update(frame,w,l,day,0,0);assert.equal(calls.length,0,'nothing is fetched while silent');
  layer.setActive(true);await tick(3);
  assert.equal(calls[0],'manifest.json');assert.equal(got['music-day'],'music-day.ogg');
  assert.ok(calls.indexOf('waterfall.ogg')<3&&!calls.some(x=>x.startsWith('music-')),'needed loops first; music is streamed, never decoded here');
  const ids=()=>layer.stats().water.waterfall.map(v=>v.id).sort();
  return {fake,c,layer,calls,tick,ids,frame,l,falls,end};
}
{
  const {fake,c,layer,tick,ids,frame,end}=await layerTest('high');
  assert.deepEqual(ids(),['f0','f1','f2','f3']);
  const rates=fake.nodes.filter(n=>n.kind==='source'&&n.links[0]?.kind==='filter').map(n=>n.playbackRate.value);
  assert.equal(new Set(rates.map(r=>r.toFixed(4))).size,rates.length,'neighbours run at their own rate');
  await tick(3,{day:1,evening:0,weather:'clear'},540);assert.deepEqual(ids(),['f6','f7','f8','f9'],'right voices far along the row');
  // every water gain change is a ramp from 0; a retiring voice stops after its ramp
  for(const n of fake.nodes.filter(n=>n.kind==='gain'))for(const r of n.gain.ramp)assert.equal(r[0],'target','no jumps');
  assert.ok(layer.stats().beds.surf>0&&layer.stats().beds.cicadas>0&&!layer.stats().beds.crickets,'day beds');
  await tick(4,{day:0,evening:0,weather:'clear'});assert.ok(layer.stats().beds.crickets>0&&!layer.stats().beds.cicadas,'night beds');
  await tick(2,{day:0,evening:0,weather:'rain'});assert.ok(!layer.stats().beds.crickets,'no crickets in rain');
  await tick(45);assert.equal(layer.stats().loaded.length,22,'the rest loads when idle');assert.equal(layer.stats().failed,0);
  // variants never repeat
  const played=[];for(let i=0;i<12;i++){const n=fake.nodes.length;assert.ok(layer.greet('resident-'+i,1,1));played.push(fake.nodes.slice(n).find(x=>x.kind==='source').buffer);await tick(.1);}
  for(let i=1;i<played.length;i++)assert.notEqual(played[i],played[i-1],'same hello twice');
  // one mutter at a time in the city, each robot 20..60 s apart
  await tick(5);let talks=0;const at={};
  const count=()=>fake.nodes.filter(n=>n.kind==='source'&&!n.loop&&n.started).length;
  for(let i=0;i<240*10;i++){c.currentTime+=.1;end();for(const id of['resident-0','resident-1','resident-2']){const n=count();layer.resident(id,2,2);if(count()>n){talks++;(at[id]||=[]).push(c.currentTime);}}}
  assert.ok(talks>=6&&talks<=36,'talks '+talks);for(const list of Object.values(at))for(let i=1;i<list.length;i++)assert.ok(list[i]-list[i-1]>=20,'per robot gap');
  assert.equal(layer.effect('door',2,2),true);assert.equal(layer.effect('lift',0,0),false);assert.equal(layer.event('bell',{x:0,z:-12}),true);assert.equal(layer.event('gull',{x:0,z:0}),false);
  layer.setTravel({hover:true,speed:26});await tick(2);assert.ok(layer.stats().beds.hover>0&&layer.stats().beds.wind>0);
  layer.setTravel({hover:false});
  // tram: stop (door), departure (door and bell); riding inside brings the cabin loop
  const tram=frame.trams[0];tram.x=0;tram.z=-10;await tick(1.5);
  const shotsBefore=count();for(let i=0;i<60;i++){tram.z+=.15;await tick(1/30);}assert.ok(count()-shotsBefore>=2,'departure bell and door');
  // a tram bearing down on a visitor who stands on the track rings once
  await tick(1);frame.trams[0].on=false;await tick(.2);Object.assign(tram,{on:true,x:0,z:-40});await tick(.1);
  const quiet=count();for(let i=0;i<120;i++){tram.z+=.3;await tick(1/30);if(tram.z>-2)break;}assert.equal(count()-quiet,1,'one warning bell');
  tram.z=60;
  layer.setTravel({cabin:true});await tick(2);assert.ok(layer.stats().beds['tram-ride']>0);
  layer.setActive(false);c.currentTime+=1;end();assert.equal(layer.stats().nodes,0,'silent: nothing stays');
  layer.dispose();assert.equal(fake.tasks.size,0);
}
{
  const {layer,calls,tick}=await layerTest('low');await tick(60,{day:0,evening:0,weather:'clear'});
  assert.deepEqual(layer.stats().loaded.filter(id=>['stream','fountain','crickets','cicadas','wind','hover','tram-ride'].includes(id)),[],'low: surf, waterfall and shots');
  assert.ok(calls.includes('surf.ogg')&&calls.includes('door.ogg'));layer.dispose();
}
// --- inside the engine -------------------------------------------------------------------------------------------
{
  const fake=createFakeAudio(),log=[],store=new Map(),calls=[];fake.context.createMediaElementSource=()=>fake.node('media');
  const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
  const sound=createCityAmbience(()=>{},{context:fake.context,timers:fake.timers,random:seeded(5),voice:false,storage,enabled:true,media:fakeMedia(log),
    load:async()=>{throw Error('none');},loadIsland:async p=>{calls.push(p);return p==='manifest.json'?new TextEncoder().encode(manifestText).buffer:new ArrayBuffer(8);}});
  const frame={time:0,seaTime:0,wind:{x:1,z:0,strength:.3},trams:[{x:0,z:0,heading:0,on:false},{x:0,z:0,heading:0,on:false}],companion:{on:false},doorValue:()=>0};
  const tick=async seconds=>{for(let i=0;i<seconds*30;i++){fake.context.currentTime+=1/30;sound.setListener(0,2.4,0,0,-1);sound.frame(frame);if(i%5===0)await new Promise(r=>setImmediate(r));}};
  sound.setMood({day:1,evening:0,weather:'clear'});await tick(1);assert.equal(calls.length+log.length,0,'sound not unlocked: nothing');
  sound.unlock();sound.setActive(true);await tick(8);
  assert.equal(sound.stats().synth,false,'recorded music: drone and pad are off');assert.equal(log.length,1);assert.ok(log[0].src.endsWith('island/audio/music-day.ogg'),log[0].src);
  const gates=fake.nodes.filter(n=>n.kind==='gain'&&n.gain.value===0&&n.links.some(l=>l.kind==='gain'));assert.ok(gates.length>=2);
  assert.equal(sound.stats().channels.music,1);sound.setChannel('music',0);assert.equal(JSON.parse(store.get('aurago.desktop.sysworld.channels')).music,0);
  fake.timers.run(fake.context.currentTime+1);assert.ok(log[0].paused,'music slider at 0 stops the stream');
  sound.setChannel('music',1);await tick(1);assert.equal(log[0].paused,false);
  sound.setActive(false);fake.timers.run(fake.context.currentTime+1);assert.ok(log[0].paused,'hidden');
  sound.dispose();fake.flush();assert.equal(fake.live().filter(n=>n.kind!=='destination').length,0,'no node left');assert.equal(fake.tasks.size,0,'no timer left');assert.ok(!log[0].src);
  const failing=createFakeAudio();failing.context.createMediaElementSource=()=>failing.node('media');
  const broken=createCityAmbience(()=>{},{context:failing.context,timers:failing.timers,voice:false,storage:null,enabled:true,media:fakeMedia([]),load:async()=>{throw Error('x');},loadIsland:async()=>{throw Error('404');}});
  broken.unlock();broken.setActive(true);for(let i=0;i<10;i++){failing.context.currentTime+=.1;broken.frame(frame);await new Promise(r=>setImmediate(r));}
  assert.equal(broken.stats().synth,true,'files fail: the drone and pad stay');broken.dispose();
}
console.log('System World island sound: music choice, emitter pool, loading, gating, fallback and dispose verified');
