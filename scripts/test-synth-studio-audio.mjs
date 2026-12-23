import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

class FakeParam {
  constructor(value = 0) { this.value = value; this.events = []; }
  cancelScheduledValues(time) { this.events.push(['cancel', time]); }
  setValueAtTime(value, time) { this.value = value; this.events.push(['set', value, time]); }
  setTargetAtTime(value, time, constant) { this.value = value; this.events.push(['target', value, time, constant]); }
  linearRampToValueAtTime(value, time) { this.value = value; this.events.push(['ramp', value, time]); }
  exponentialRampToValueAtTime(value, time) { this.value = value; this.events.push(['exp', value, time]); }
}

class FakeNode {
  constructor() {
    this.gain = new FakeParam();
    for (const name of ['threshold', 'knee', 'ratio', 'attack', 'release']) this[name] = new FakeParam();
    this.outputs = [];
  }
  // A real browser rejects a missing destination, so the fake does too.
  connect(destination) {
    if (!destination || typeof destination !== 'object') {
      throw new TypeError("Failed to execute 'connect' on 'AudioNode': Overload resolution failed.");
    }
    this.outputs.push(destination);
  }
  disconnect() { this.outputs.length = 0; }
}

// Walks the patched audio graph so the tests can prove that a signal really
// reaches the output. A builder that connects to a node the processor does not
// own yet silences the whole insert in the browser.
function reachable(from, to, seen = new Set()) {
  if (!from || !to) return false;
  if (from === to) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  for (const next of from.outputs || []) if (reachable(next, to, seen)) return true;
  return false;
}

class FakeAudioContext {
  constructor() { this.currentTime = 0; this.sampleRate = 44100; this.state = 'suspended'; this.destination = new FakeNode(); this.nodes = []; }
  createGain() { const node = new FakeNode(); this.nodes.push(node); return node; }
  createDynamicsCompressor() { return new FakeNode(); }
  createOscillator() { const node = new FakeNode(); node.type = 'sine'; node.frequency = new FakeParam(440); node.detune = new FakeParam(0); node.start = () => {}; node.stop = () => {}; return node; }
  createDelay() { const node = new FakeNode(); node.delayTime = new FakeParam(0); return node; }
  createBiquadFilter() { const node = new FakeNode(); node.type = 'lowpass'; node.frequency = new FakeParam(350); node.Q = new FakeParam(1); node.detune = new FakeParam(0); return node; }
  createWaveShaper() { const node = new FakeNode(); node.curve = null; node.oversample = 'none'; return node; }
  createConvolver() { const node = new FakeNode(); node.buffer = null; return node; }
  createStereoPanner() { const node = new FakeNode(); node.pan = new FakeParam(0); return node; }
  createChannelSplitter() { return new FakeNode(); }
  createChannelMerger() { return new FakeNode(); }
  createPeriodicWave() { return {}; }
  createBufferSource() { const node = new FakeNode(); node.buffer = null; node.loop = false; node.start = () => {}; node.stop = () => {}; return node; }
  createAnalyser() {
    const node = new FakeNode();
    node.fftSize = 2048;
    node.frequencyBinCount = 1024;
    node.smoothingTimeConstant = 0.75;
    node.getFloatTimeDomainData = buffer => { for (let i = 0; i < buffer.length; i++) buffer[i] = Math.sin(i / 12); };
    node.getByteFrequencyData = buffer => { for (let i = 0; i < buffer.length; i++) buffer[i] = i % 255; };
    return node;
  }
  createBuffer(channels, length) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { getChannelData: index => data[index] };
  }
  resume() { this.state = 'running'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
}

const contexts = [];
class RecordingAudioContext extends FakeAudioContext {
  constructor() { super(); contexts.push(this); }
  createGain() { return Object.assign(super.createGain(), { context: this }); }
}
const audioSandbox = { console, crypto: webcrypto, TextEncoder, Blob, performance, AudioContext: RecordingAudioContext, setTimeout, clearTimeout };
audioSandbox.globalThis = audioSandbox;
audioSandbox.window = audioSandbox;
audioSandbox.self = audioSandbox;
const audioContext = vm.createContext(audioSandbox);
const loadClassic = file => vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), audioContext, { filename: file });
loadClassic('ui/js/vendor/synth-studio/gm-data.js');
loadClassic('ui/js/desktop/apps/synth-studio-presets.js');
loadClassic('ui/js/desktop/apps/synth-studio-voices.js');
loadClassic('ui/js/desktop/apps/synth-studio-fx.js');
loadClassic('ui/js/desktop/apps/synth-studio-audio.js');
const synth = audioSandbox.SynthStudioAudio.create();
await synth.unlock();
assert.equal(contexts[0].nodes[0].gain.value, 1, 'the app volume multiplier starts at unity');
assert.equal(contexts[0].nodes[1].gain.value, 0.78, 'the master strip keeps its default level');
assert.ok(Array.isArray(synth.spectrum(32)) && synth.spectrum(32).length === 32, 'the master analyser reports a spectrum');
assert.ok(Array.isArray(synth.waveform(128)) && synth.waveform(128).length === 128, 'the master analyser reports a triggered oscilloscope waveform');
assert.equal(synth.performance('stutter'), true, 'the live stutter effect is available');
assert.equal(synth.performance('filter'), true, 'the live filter drop is available');
assert.equal(synth.performance('riser'), true, 'the live HP riser effect is available');
assert.equal(synth.performance('tapestop'), true, 'the live tape stop effect is available');
assert.equal(synth.performance('dub'), true, 'the live dub throw effect is available');
assert.equal(synth.performance('roll'), true, 'the live beat roll effect is available');
assert.equal(synth.performance('no-such-effect'), false, 'unknown performance effects are ignored');
// Level taps: the output and every live bus have a stereo tap; offline renders get none (checked further down).
assert.equal(synth.trackLevel('nobody').peak, 0, 'a track without a bus is silent');
const tapped = synth.stereo();
assert.ok(tapped.left > 0.5 && tapped.right > 0.5 && tapped.left <= 1, 'the output tap reports both sides');
assert.equal(synth.stereo(), tapped, 'the reading is reused, not allocated');
synth.noteOn({ id: 'live', instrument: 'lead-saw', volume: 0.8, pan: 0, params: { tone: 0.5 }, clips: [] }, 60, 0.8)?.();
const level = synth.trackLevel('live');
assert.ok(level.peak > 0.5 && level.level > 0.3 && level.level <= level.peak, 'a live bus reports RMS level and peak');
contexts[0].state = 'suspended';
assert.equal(synth.trackLevel('live').peak, 0, 'a suspended context reads zero');
contexts[0].state = 'running';
synth.dispose();
assert.equal(synth.stereo().left, 0, 'a disposed engine reads zero');
const mutedSynth = audioSandbox.SynthStudioAudio.create();
assert.equal(mutedSynth.setVolume(0), 0);
await mutedSynth.unlock();
assert.equal(contexts[1].nodes[0].gain.value, 0, 'pre-unlock volume zero mutes the master bus');
mutedSynth.setVolume(0.4);
assert.ok(Math.abs(contexts[1].nodes[0].gain.value - 0.4) < 1e-9, 'volume changes ramp the existing master gain');
assert.equal(contexts[1].nodes[0].gain.events.at(-1)[0], 'target');
const mixTrack={id:'large-timeline',params:{tone:.4},get clips(){throw Error('Mixer must not read timeline events');}};
mutedSynth.updateTracks({tempo:120,ppq:480,tracks:[mixTrack],master:{volume:.6,echoSync:'1/8'}});
mutedSynth.dispose();

// Every insert has to route both the dry and the wet path from its input to its
// output. A builder that connects to a node the processor does not own yet
// silences the whole insert in a real browser.
const FX=audioSandbox.SynthStudioFX;
const insertTypes=FX.types();
assert.ok(insertTypes.length>=21,'the effect rack offers at least twenty-one insert types');
for(const type of ['tape','autopan','ringmod','shimmer','pingpong','wavefold','formant','resonator','autofilter'])assert.ok(insertTypes.includes(type),'the effect rack offers '+type);
for (const type of insertTypes) {
  const ctx=new RecordingAudioContext();
  const processor=FX.createInsert(ctx,{type,mix:.5});
  assert.ok(processor,'the insert '+type+' builds a processor');
  assert.ok(reachable(processor.input,processor.output),'the insert '+type+' routes its dry path to the output');
  assert.ok(reachable(processor.input,processor.wet),'the insert '+type+' routes its wet path');
  processor.dispose();
}
const stripContext=new RecordingAudioContext();
const strip=FX.createMaster(stripContext,undefined);
assert.ok(reachable(strip.input,strip.output),'the master strip routes the mix to its output');
// The output ceiling is the last stage: stereo width and the momentary Live FX
// can both amplify the mix, so the limiter has to follow them.
assert.ok(reachable(strip.perfGate,strip.limiterPre),'the output ceiling follows the Live FX stage');
assert.ok(reachable(strip.limiterPost,strip.output),'the output ceiling feeds the master output');
assert.ok(reachable(strip.compressor,strip.widthMatrix.input),'the mid/side width matrix follows the compressor');
assert.ok(reachable(strip.widthMatrix.output,strip.width),'the width matrix feeds the master stage');
assert.equal(strip.widthMatrix.sideLeft.gain.value,0.5,'neutral width keeps the left side gain at unity half');
assert.equal(strip.widthMatrix.sideRight.gain.value,-0.5,'neutral width subtracts the right side');
assert.equal(strip.limiterPre.gain.value,1/FX.LIMITER_HEADROOM,'the limiter scales its input into the WaveShaper domain');
assert.equal(strip.limiterPost.gain.value,FX.LIMITER_HEADROOM,'the limiter restores unity after the curve');
const masterTransfer=value=>{
  const curve=strip.limiter.curve;
  const x=Math.max(-1,Math.min(1,value*strip.limiterPre.gain.value));
  const index=(x+1)/2*(curve.length-1),low=Math.floor(index),fraction=index-low;
  const shaped=curve[low]+((curve[low+1]??curve[low])-curve[low])*fraction;
  return shaped*strip.limiterPost.gain.value;
};
assert.equal(FX.MASTER_CEILING,0.966,'live playback and WAV export share the -0.3 dBFS ceiling');
for(const quiet of [0.02,0.1,0.25,0.5,0.7])assert.ok(Math.abs(masterTransfer(quiet)-quiet)<0.002,'clean levels pass the limiter unchanged at '+quiet);
assert.ok(masterTransfer(1)<1,'a full-scale peak is limited instead of hard-clipped');
assert.ok(Math.abs(masterTransfer(-1)+masterTransfer(1))<0.002,'the ceiling is symmetric for negative peaks');
assert.ok(Math.abs(masterTransfer(2)-FX.MASTER_CEILING)<0.001,'twice full scale lands on the shared ceiling');
assert.ok(Math.abs(masterTransfer(8)-FX.MASTER_CEILING)<0.001,'input beyond the shaper domain still lands on the ceiling');
for(let value=0;value<=8;value+=0.05)assert.ok(masterTransfer(value)<=value+0.002,'the master limiter never amplifies the mix');
const sends=FX.createSends(stripContext,undefined,.5);
assert.ok(reachable(sends.reverbIn,sends.plateGain),'the plate send reaches the master bus');
assert.ok(reachable(sends.delayIn,sends.echoGain),'the echo send reaches the master bus');
assert.equal(strip.perform('stutter',.5),true,'the master strip schedules a stutter gate');
assert.ok(strip.perfGate.gain.events.length>=17,'the stutter gate schedules every step and its release');
assert.equal(strip.perform('filter',.5),true,'the master strip schedules a filter drop');
assert.ok(strip.perfFilter.frequency.events.some(event=>event[0]==='exp'),'the filter sweep uses exponential ramps');
assert.equal(strip.perform('riser',.5),true,'the master strip schedules a high-pass riser');
assert.ok(strip.perfHighpass.frequency.events.some(event=>event[0]==='exp'),'the riser sweeps the high-pass filter');
assert.equal(strip.perform('tapestop',.5),true,'the master strip schedules a tape stop');
assert.ok(strip.perfTapeDelay.delayTime.events.filter(event=>event[0]==='ramp').length>=16,'the tape stop ramps delay quadratically');
assert.equal(strip.perform('dub',.5),true,'the master strip schedules a dub echo throw');
assert.ok(strip.perfDubSend.gain.events.some(event=>event[0]==='ramp'&&event[1]>0.5),'the dub throw pulses its echo send');
assert.equal(strip.perform('roll',.5),true,'the master strip schedules a beat roll');
assert.ok(strip.perfRollWet.gain.events.some(event=>event[0]==='ramp'&&event[1]===1),'the beat roll switches into its captured loop');
strip.resetPerformance();
assert.equal(strip.perfGate.gain.value,1,'resetting performance effects opens the gate');
assert.equal(strip.perfDubSend.gain.value,0,'resetting performance effects closes the dub send');
assert.equal(strip.perfRollWet.gain.value,0,'resetting performance effects closes the beat roll');

const stopped=[],detune=new FakeParam(),voice={sources:[{stop:at=>stopped.push(at),detune}],envelopes:[],releaseSeconds:.3,startTime:0,endTime:Infinity};
audioSandbox.SynthStudioVoices.releaseVoice(voice,4);
audioSandbox.SynthStudioVoices.releaseVoice(voice,2);
assert.equal(voice.releaseAt,2,'a scene can shorten an already scheduled note release');
assert.ok(stopped.at(-1)<2.35,'native source stop is moved to the earlier scene boundary');
audioSandbox.SynthStudioVoices.releaseVoice(voice,3);
assert.equal(voice.releaseAt,2,'a later note-off cannot extend the released voice');
const releasedState=audioSandbox.SynthStudioVoices.makeTrackState();releasedState.voices.add(voice);
audioSandbox.SynthStudioVoices.applyController({},releasedState,null,{},'bend',1,2.1);
assert.equal(detune.events.length,0,'a new scene does not bend a previous release tail');

// A release must not change the note before its end. The evaluator replays FakeParam events like the Web Audio timeline:
// a cancel removes every event from its time on, a set steps, a ramp is linear from the previous event.
const paramAt=(events,time,initial=1)=>{
  let line=[];
  for(const event of events){
    if(event[0]==='cancel')line=line.filter(entry=>entry[2]<event[1]);
    else line.push(event);
  }
  line=line.map((entry,order)=>({entry,order})).sort((a,b)=>a.entry[2]-b.entry[2]||a.order-b.order).map(item=>item.entry);
  let value=initial,previous={value:initial,time:0};
  for(const [kind,target,at] of line){
    if(time<at)return kind==='ramp'?previous.value+(target-previous.value)*(time-previous.time)/(at-previous.time):value;
    value=target;previous={value:target,time:at};
  }
  return value;
};
// One envelope with the four events createVoice writes: set 0, ramp to peak, set peak after the hold, ramp to peak*sustain.
const envelopeVoice=()=>{
  const gain={gain:new FakeParam()},op={s:.2},peak=1,attack=.3,hold=.1,decay=1;
  gain.gain.setValueAtTime(0,0);gain.gain.linearRampToValueAtTime(peak,attack);
  gain.gain.setValueAtTime(peak,attack+hold);gain.gain.linearRampToValueAtTime(peak*op.s,attack+hold+decay);
  return {sources:[],envelopes:[{gain,op,peak,attack,hold,decay,release:.1}],releaseSeconds:.1,startTime:0,endTime:Infinity};
};
const envelopeParam=voice=>voice.envelopes[0].gain.gain;
const unreleased=envelopeVoice();
for(const [phase,end] of [['attack',.2],['hold',.35],['decay',.7],['sustain',1.6]]){
  const voice=envelopeVoice();
  audioSandbox.SynthStudioVoices.releaseVoice(voice,end);
  const events=envelopeParam(voice).events;
  for(const fraction of [.05,.3,.6,.9,.999]){
    const time=end*fraction;
    assert.ok(Math.abs(paramAt(events,time)-paramAt(envelopeParam(unreleased).events,time))<.005,'a note ending in the '+phase+' follows its unreleased envelope at '+time.toFixed(3)+' s');
  }
  assert.ok(Math.abs(paramAt(events,end-1e-6)-paramAt(events,end))<.01,'a note ending in the '+phase+' has no step at its end');
  assert.ok(Math.abs(paramAt(events,end+.1))<1e-6,'a note ending in the '+phase+' is silent after its release');
}
const atStart=envelopeVoice();
audioSandbox.SynthStudioVoices.releaseVoice(atStart,0);
assert.ok([0,.05,.1].every(time=>Math.abs(paramAt(envelopeParam(atStart).events,time))<1e-9),'a release at the start time stays silent instead of ramping from the default gain');
const shortened=envelopeVoice();
audioSandbox.SynthStudioVoices.releaseVoice(shortened,.9);
audioSandbox.SynthStudioVoices.releaseVoice(shortened,.5);
for(const time of [.1,.3,.45,.499])assert.ok(Math.abs(paramAt(envelopeParam(shortened).events,time)-paramAt(envelopeParam(unreleased).events,time))<.005,'an earlier second release keeps the original line up to the new end at '+time+' s');
assert.ok(Math.abs(paramAt(envelopeParam(shortened).events,.6))<1e-6,'an earlier second release ends at the new end plus the release');

// The offline render creates the voices of a long song one slice (a second) at a time while the context is suspended.
// SlicingOfflineContext stops at every registered suspend time, like a browser; a subclass without suspend() is Firefox.
const offlineContexts = [];
class SlicingOfflineContext extends FakeAudioContext {
  constructor(channels, length, rate) { super(); this.length = length; this.sampleRate = rate; this.sources = []; this.suspends = []; this.wake = null; offlineContexts.push(this); }
  track(node) {
    Object.assign(node, { createdAt: this.currentTime, startAt: null, stopAt: null, stopPlannedAt: null, playbackRate: new FakeParam(1) });
    node.start = at => { node.startAt = at; };
    node.stop = at => { node.stopAt = at; node.stopPlannedAt = this.currentTime; };
    this.sources.push(node);
    return node;
  }
  createGain() { return Object.assign(super.createGain(), { context: this }); }
  createAnalyser() { offlineAnalysers++; return super.createAnalyser(); }
  createOscillator() { return this.track(super.createOscillator()); }
  createBufferSource() { return this.track(super.createBufferSource()); }
  suspend(at) { return new Promise(resolve => this.suspends.push({ at, resolve })); }
  resume() { const wake = this.wake; this.wake = null; if (wake) wake(); return Promise.resolve(); }
  async startRendering() {
    while (this.suspends.length) {
      this.suspends.sort((a, b) => a.at - b.at);
      const next = this.suspends.shift();
      this.currentTime = Math.floor(next.at * this.sampleRate / 128) * 128 / this.sampleRate;
      await new Promise(done => { this.wake = done; next.resolve(); });
    }
    const data = [new Float32Array(this.length), new Float32Array(this.length)];
    return { length: this.length, sampleRate: this.sampleRate, getChannelData: index => data[index] };
  }
}
class FirefoxOfflineContext extends SlicingOfflineContext { constructor(...args) { super(...args); this.suspend = undefined; } }
class FailingOfflineContext extends SlicingOfflineContext {
  createOscillator() { if (this.currentTime > 5) throw new Error('slice failure'); return super.createOscillator(); }
}
const slicePresets = audioSandbox.SynthStudioPresets.presets;
const sliceTick = seconds => Math.round(seconds * 960);
const sliceNote = (id, seconds, length, pitch) => ({ id, pitch, start: sliceTick(seconds), duration: sliceTick(length), velocity: 0.8 });
const sliceTrack = (id, instrument, notes, controllers = [], extra = {}) => ({ id, name: id, instrument, volume: 0.8, pan: 0, params: { tone: 0.5, release: 0.4 }, clips: [{ id: id + '-clip', name: id, start: 0, length: sliceTick(40), notes, controllers }], ...extra });
const sliceProject = {
  tempo: 120, ppq: 480, metronome: true, loop: { enabled: false, start: 0, end: 0 },
  tracks: [
    // The pedal holds the notes from 8 s to 14 s; a bend and a modulation arrive 2.6 s and 3.6 s after the first held note began.
    sliceTrack('pad', slicePresets.find(p => p.category === 'pads').id, Array.from({ length: 50 }, (_, i) => sliceNote('p' + i, i * 0.7, 0.5, 48 + (i * 5) % 19)), [
      { tick: sliceTick(8), type: 'sustain', value: 1 }, { tick: sliceTick(11), type: 'bend', value: 0.5 },
      { tick: sliceTick(12), type: 'modulation', value: 0.8 }, { tick: sliceTick(14), type: 'sustain', value: 0 }
    ], { automation: [{ tick: sliceTick(5), parameter: 'tone', value: 0.2 }, { tick: sliceTick(25), parameter: 'tone', value: 0.8 }] }),
    // Released in the middle of a long decay.
    sliceTrack('keys', slicePresets.find(p => p.category === 'keys').id, [sliceNote('k1', 20, 0.2, 60), sliceNote('k2', 24, 0.2, 67)]),
    sliceTrack('muted', 'drums-kit', [sliceNote('m1', 3, 0.2, 36)], [], { mute: true }),
    sliceTrack('drums', 'drums-kit', Array.from({ length: 30 }, (_, i) => sliceNote('d' + i, 1 + i * 1.2, 0.1, [36, 38, 42][i % 3]))),
    { id: 'audio', name: 'audio', instrument: 'audio', volume: 0.8, pan: 0, params: {}, clips: [{ id: 'late-clip', name: 'late', start: sliceTick(33), length: sliceTick(2), notes: [], controllers: [], audio: {} }] }
  ]
};
let offlineAnalysers = 0;
const renderSliced = async Context => {
  audioSandbox.OfflineAudioContext = Context;
  offlineContexts.length = 0;
  offlineAnalysers = 0;
  await audioSandbox.SynthStudioAudio.renderWav(sliceProject, { audioBuffer: () => ({ duration: 2, numberOfChannels: 1, isClip: true }) });
  return offlineContexts[0];
};
const clipSource = context => context.sources.find(source => source.buffer && source.buffer.isClip);
const noteSources = context => context.sources.filter(source => source !== clipSource(context));
const sliced = await renderSliced(SlicingOfflineContext);
assert.equal(offlineAnalysers, 1, 'an offline render builds no level tap (only the analyser of the master strip)');
const upFront = await renderSliced(FirefoxOfflineContext);
assert.ok(noteSources(sliced).length > 200, 'the slicing project makes a few hundred sources');
// A vibrato oscillator (5.4 Hz) is created with its voice but starts when the modulation arrives, which can be seconds later.
for (const source of noteSources(sliced).filter(source => source.frequency?.value !== 5.4)) {
  assert.ok(source.startAt !== null && source.createdAt <= source.startAt && source.startAt - source.createdAt <= 2.2, 'a source is created at most 2.2 s before it starts (created ' + source.createdAt + ', starts ' + source.startAt + ')');
  assert.equal(source.stopPlannedAt, source.createdAt, 'the release of a voice is planned in the slice that creates it: a voice carries everything up to its release, so the render does not depend on where the slices fall');
}
assert.ok(noteSources(upFront).some(source => source.startAt - source.createdAt > 30), 'without suspend() every voice is created up front, so the slicing check discriminates');
assert.equal(clipSource(sliced).createdAt, 0, 'an audio clip is connected from the start: a stereo source switches the pan law of its bus');
assert.equal(clipSource(sliced).startAt, 33);
const signature = context => JSON.stringify(context.sources.map(source => [source.startAt, source.stopAt, source.frequency?.events, source.detune?.events, source.outputs[0]?.gain?.events]));
assert.equal(signature(sliced), signature(upFront), 'the sliced render schedules the same sources and parameter events as one that creates every voice up front');
const released = noteSources(sliced).filter(source => source.stopAt < 28 && Math.abs(source.stopAt - source.startAt - 0.05) > 1e-9);
assert.ok(released.length > 100 && released.every(source => source.outputs[0].outputs.length === 0), 'voices that ended well before the last slice are disconnected');
await assert.rejects(renderSliced(FailingOfflineContext), /slice failure/, 'an exception in a later slice rejects renderWav instead of leaving the context suspended');
delete audioSandbox.OfflineAudioContext;

await import('./test-synth-studio-voices-presets.mjs');
await import('./test-synth-studio-scheduler.mjs');
console.log('Synth Studio audio master level, voices, presets and scheduler checks passed.');
