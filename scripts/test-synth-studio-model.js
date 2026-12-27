'use strict';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const categories = ['drums', 'bass', 'leads', 'pads', 'keys'];
const named = {
    drums: [],
    bass: ['bass-sub'],
    leads: ['lead-supersaw'],
    pads: ['pad-warm'],
    keys: ['key-electric-piano']
};
const presets = categories.flatMap((category, index) => [
    { id: `${['drum', 'bass', 'lead', 'pad', 'key'][index]}-one`, category },
    { id: `${['drum', 'bass', 'lead', 'pad', 'key'][index]}-two`, category },
    ...named[category].map(id => ({ id, category }))
]);
const gm = Array.from({ length: 128 }, (_, program) => ({ id: `gm-${program}`, category: 'gm', program }));
const byId = new Map([...presets, ...gm, { id: 'drums-kit', category: 'drums' }, { id: 'gm-drums', category: 'gm' }].map(item => [item.id, item]));
const runtime = { console, crypto: globalThis.crypto, performance: globalThis.performance };
runtime.globalThis = runtime;
runtime.window = runtime;
runtime.SynthStudioPresets = { presets, gm, get: id => byId.get(id) };

function loadClassicModule(file, target = runtime) {
    const module = { exports: {} };
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), { module, exports: module.exports, globalThis: target, window: target, console }, { filename: file });
    return module.exports;
}

const Model = loadClassicModule('ui/js/desktop/apps/synth-studio-model.js');
// The demo songs live in their own file (plan 4 Task 0). The model looks them up on the same global at call time.
{
    const songs = loadClassicModule('ui/js/desktop/apps/synth-studio-demo-songs.js');
    assert.equal(typeof songs.createDemoSongs, 'function', 'the demo songs module exports createDemoSongs');
    assert.throws(() => Model.demo(), error => error && error.code === 'E_DEMO_SONGS', 'demo() reports a missing demo songs module');
    assert.throws(() => Model.template('chill'), error => error && error.code === 'E_DEMO_SONGS', 'template() reports a missing demo songs module');
    runtime.SynthStudioDemoSongs = songs;
}

runtime.self = runtime;
vm.runInNewContext(fs.readFileSync('ui/js/vendor/synth-studio/tone-midi-2.0.28.bundle.js', 'utf8'), runtime);
runtime.SynthStudioMidiLib = { Midi: runtime.Midi };
runtime.SynthStudioModel = Model;
const MIDI = loadClassicModule('ui/js/desktop/apps/synth-studio-midi.js');

function equalJSON(actual, expected, message) {
    assert.equal(JSON.stringify(actual), JSON.stringify(expected), message);
}

function code(expected) {
    return error => error && error.code === expected;
}

function expectCode(fn, expected) {
    assert.throws(fn, code(expected));
}

function midiFixture() {
    const project = Model.create('Round trip');
    project.tempo = 97;
    const bass = Model.addTrack(project, 'bass-one');
    bass.clips.push({
        id: 'bass-clip', name: 'Bass', start: 240, length: 1920,
        notes: [{ id: 'bass-note', pitch: 41, start: 120, duration: 360, velocity: 0.73 }],
        controllers: [
            { tick: 0, type: 'sustain', value: 0.75 },
            { tick: 240, type: 'modulation', value: 0.25 },
            { tick: 360, type: 'bend', value: -0.5 }
        ]
    });
    const drums = Model.addTrack(project, 'drums-kit');
    drums.clips.push({
        id: 'drum-clip', name: 'Kit', start: 0, length: 1920,
        notes: [{ id: 'drum-note', pitch: 70, start: 0, duration: 90, velocity: 0.9 }], controllers: []
    });
    for (const instrument of ['lead-one', 'pad-one', 'key-one']) {
        const track = Model.addTrack(project, instrument);
        track.clips.push({
            id: `${instrument}-clip`, name: instrument, start: 0, length: 1920,
            notes: [{ id: `${instrument}-note`, pitch: 64, start: 60, duration: 240, velocity: 0.6 }], controllers: []
        });
    }
    return project;
}

function typeZeroFixture() {
    const track = [
        0x00, 0xff, 0x03, 0x03, 0x4d, 0x49, 0x44,
        0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20,
        0x00, 0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08,
        0x00, 0x90, 0x3c, 0x64,
        0x83, 0x60, 0x80, 0x3c, 0x00,
        0x00, 0xff, 0x2f, 0x00
    ];
    return Uint8Array.from([
        0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xe0,
        0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, track.length,
        ...track
    ]);
}

class FakeInput {
    constructor(id, name) { this.id = id; this.name = name; this.state = 'connected'; this.listeners = new Set(); this.openCount = 0; this.closeCount = 0; }
    addEventListener(type, fn) { if (type === 'midimessage') this.listeners.add(fn); }
    removeEventListener(type, fn) { if (type === 'midimessage') this.listeners.delete(fn); }
    async open() { this.openCount++; return this; }
    async close() { this.closeCount++; return this; }
    send(data, receivedTime = 123.5) { for (const fn of this.listeners) fn({ data: Uint8Array.from(data), receivedTime }); }
}

class FakeAccess {
    constructor(inputs) { this.inputs = new Map(inputs.map(input => [input.id, input])); this.listeners = new Set(); }
    addEventListener(type, fn) { if (type === 'statechange') this.listeners.add(fn); }
    removeEventListener(type, fn) { if (type === 'statechange') this.listeners.delete(fn); }
    stateChange(port) { for (const fn of this.listeners) fn({ port }); }
}

async function testMidiInput() {
    const input = new FakeInput('keyboard-1', 'Keyboard');
    const access = new FakeAccess([input]);
    let requestOptions;
    const descriptor = Object.getOwnPropertyDescriptor(runtime, 'navigator');
    Object.defineProperty(runtime, 'navigator', {
        configurable: true,
        value: { requestMIDIAccess: async options => { requestOptions = options; return access; } }
    });
    try {
        const notesOn = [], notesOff = [], controls = [], states = [];
        const device = MIDI.create({ onNoteOn: e => notesOn.push(e), onNoteOff: e => notesOff.push(e), onController: e => controls.push(e), onState: e => states.push(e) });
        equalJSON(await device.connect(), [{ id: 'keyboard-1', name: 'Keyboard' }]);
        equalJSON(requestOptions, { sysex: false });
        await device.select('keyboard-1');
        assert.equal(input.openCount, 1);
        input.send([0x90, 60, 127]);
        input.send([0xb0, 64, 127]);
        input.send([0xe0, 0, 64]);
        equalJSON(notesOn.map(e => [e.pitch, e.velocity, e.time]), [[60, 1, 123.5]]);
        equalJSON(controls.map(e => e.type), ['sustain', 'bend']);
        input.state = 'disconnected';
        access.stateChange(input);
        assert.equal(input.listeners.size, 0);
        assert.equal(notesOff.length, 1);
        assert.equal(notesOff[0].released, true);
        assert.equal(states.at(-1).status, 'disconnected');
        device.dispose();
        assert.equal(access.listeners.size, 0);
    } finally {
        if (descriptor) Object.defineProperty(runtime, 'navigator', descriptor);
        else delete runtime.navigator;
    }

    const saved = Object.getOwnPropertyDescriptor(runtime, 'navigator');
    Object.defineProperty(runtime, 'navigator', { configurable: true, value: { requestMIDIAccess: async () => { throw Object.assign(new Error('blocked'), { name: 'NotAllowedError' }); } } });
    try {
        const states = [];
        const device = MIDI.create({ onState: state => states.push(state) });
        await assert.rejects(device.connect(), code('E_MIDI_DENIED'));
        assert.equal(states.at(-1).status, 'denied');
    } finally {
        if (saved) Object.defineProperty(runtime, 'navigator', saved);
        else delete runtime.navigator;
    }

    const unsupportedDescriptor = Object.getOwnPropertyDescriptor(runtime, 'navigator');
    Object.defineProperty(runtime, 'navigator', { configurable: true, value: {} });
    try {
        const states = [];
        const device = MIDI.create({ onState: state => states.push(state) });
        await assert.rejects(device.connect(), code('E_MIDI_UNSUPPORTED'));
        assert.equal(states.at(-1).status, 'unsupported');
    } finally {
        if (unsupportedDescriptor) Object.defineProperty(runtime, 'navigator', unsupportedDescriptor);
        else delete runtime.navigator;
    }
}

async function testMidiGeneration() {
    let resolveAccess;
    const descriptor = Object.getOwnPropertyDescriptor(runtime, 'navigator');
    Object.defineProperty(runtime, 'navigator', { configurable: true, value: { requestMIDIAccess: () => new Promise(resolve => { resolveAccess = resolve; }) } });
    try {
        const states = [];
        const device = MIDI.create({ onState: state => states.push(state) });
        const pending = device.connect();
        device.disconnect();
        const lateAccess = new FakeAccess([new FakeInput('late', 'Late')]);
        resolveAccess(lateAccess);
        equalJSON(await pending, []);
        assert.equal(lateAccess.listeners.size, 0, 'a late permission result is not attached after disconnect');
        assert.equal(states.at(-1).status, 'disconnected');
    } finally {
        if (descriptor) Object.defineProperty(runtime, 'navigator', descriptor);
        else delete runtime.navigator;
    }

    class DeferredInput extends FakeInput {
        open() { this.openCount++; return new Promise(resolve => { this.finishOpen = () => resolve(this); }); }
    }
    const first = new DeferredInput('first', 'First');
    const second = new DeferredInput('second', 'Second');
    const access = new FakeAccess([first, second]);
    const saved = Object.getOwnPropertyDescriptor(runtime, 'navigator');
    Object.defineProperty(runtime, 'navigator', { configurable: true, value: { requestMIDIAccess: async () => access } });
    try {
        const seen = [];
        const device = MIDI.create({ onNoteOn: event => seen.push(event.pitch) });
        await device.connect();
        const selectingFirst = device.select('first');
        const selectingSecond = device.select('second');
        first.finishOpen();
        second.finishOpen();
        await Promise.all([selectingFirst, selectingSecond]);
        first.send([0x90, 60, 100]);
        second.send([0x90, 62, 100]);
        equalJSON(seen, [62], 'only the latest selected input is active');
        assert.equal(first.listeners.size, 0);
        assert.equal(second.listeners.size, 1);
        device.dispose();
        assert.equal(second.listeners.size, 0, 'dispose removes the selected input handler');
    } finally {
        if (saved) Object.defineProperty(runtime, 'navigator', saved);
        else delete runtime.navigator;
    }
}

async function main() {
    const Music=loadClassicModule('ui/js/desktop/apps/synth-studio-music.js');
    const Performance=loadClassicModule('ui/js/desktop/apps/synth-studio-performance.js');
    loadClassicModule('ui/js/desktop/apps/synth-studio-voices.js');loadClassicModule('ui/js/desktop/apps/synth-studio-audio.js');
    const takeSource=Model.create('Source'),takeTrack=Model.addTrack(takeSource,'gm-0'),takeClip=Model.createClip('gm-0');
    takeClip.notes=[{id:'held',pitch:60,start:0,duration:120,velocity:.8}];takeClip.controllers=[{tick:0,type:'sustain',value:1},{tick:960,type:'sustain',value:0},{tick:240,type:'bend',value:.2}];takeTrack.clips=[takeClip];takeSource.tempo=40;
    const sourceBefore=JSON.stringify(takeSource),take=Performance.createTake(takeSource,{start:0,end:1920},runtime.SynthStudioAudio.prepareRender);
    assert.ok(take.limit<64*1920&&take.limit>1920,'take stops before five-minute WAV limit including tails');
    const linear=take.render(3840);assert.equal(linear.tracks[0].clips.length,2);assert.equal(linear.tracks[0].clips[0].notes[0].duration,960,'sustain is baked into editable note length');assert.equal(linear.loop.enabled,false);
    assert.equal(Performance.flatten(takeSource,[{at:0,start:0,end:1920}],480).tracks[0].clips[0].notes[0].duration,480,'section boundary releases held notes');
    take.scene({start:1920,end:3840,name:'Break'},1920);assert.equal(take.render(3840).tracks[0].clips[1].notes.length,0);
    take.automation(takeTrack.id,[{tick:120,parameter:'tone',value:.1},{tick:480,parameter:'tone',value:.8}],960);
    assert.ok(take.render(1920).tracks[0].automation.some(p=>p.parameter==='tone'&&p.value===.8));assert.equal(JSON.stringify(takeSource),sourceBefore,'take does not mutate its source');
    const reduced=Performance.reducePoints([{tick:0,parameter:'tone',value:.2},{tick:1,parameter:'tone',value:.2},{tick:2,parameter:'tone',value:.2}]);assert.equal(reduced.length,2,'point reduction retains gesture endpoints');
    const wrapped=Model.clone(takeSource).tracks[0];Performance.mergeGesture(wrapped,[{tick:0,parameter:'tone',value:.2},{tick:120,parameter:'tone',value:.4},{tick:0,parameter:'tone',value:.7}]);assert.equal(wrapped.automation.filter(p=>p.tick===0).length,1);
    const v2=Model.demo(),legacy=JSON.parse(JSON.stringify(v2));legacy.version=1;delete legacy.harmony;delete legacy.scenes;delete legacy.master;legacy.tracks.forEach(t=>{delete t.automation;delete t.fx;t.params={...t.params,chorus:0,phaser:0};});
    equalJSON(Model.validate(legacy),legacy,'v1 remains v1 and is not mutated');
    const upgraded=Model.upgrade(legacy);assert.equal(upgraded.version,3);equalJSON(upgraded.harmony,{root:0,scale:'major',snap:false});assert.equal(legacy.version,1);
    assert.equal(upgraded.tracks[0].params.chorus,undefined,'v2 mixer values move into the effect chain');
    assert.ok(upgraded.tracks.every(track=>Array.isArray(track.fx.inserts)),'v3 gives every track an effect chain');
    assert.ok(upgraded.master&&typeof upgraded.master.volume==='number','v3 carries a master strip');
    assert.ok(['threshold','ratio','knee','attack','release','width'].every(key=>typeof upgraded.master[key]==='number'),'v3 carries the adjustable compressor and width');
    const animated=Model.clone(v2);animated.scenes=[{id:'scene-one',name:'Intro',start:0,end:1920}];animated.tracks[0].automation=[{tick:120,parameter:'tone',value:.7}];
    equalJSON(Model.validate(JSON.stringify(animated)),animated,'v2 fields round trip');
    expectCode(()=>Model.validate({...v2,harmony:{root:12,scale:'major',snap:false}}),'E_PROJECT_TICK');
    expectCode(()=>Model.validate({...v2,scenes:[{id:'bad',name:'Bad',start:1,end:1920}]}),'E_PROJECT_TICK');
    const over=Model.clone(animated);over.tracks[0].automation=Array.from({length:50000},(_,tick)=>({tick,parameter:'tone',value:.5}));expectCode(()=>Model.validate(over),'E_PROJECT_LIMIT');
    for(const scale of ['major','minor','dorian','phrygian','lydian','mixolydian','harmonic_minor','pentatonic_minor','hirajoshi'])for(let root=0;root<12;root++)for(let degree=0;degree<8;degree++){
        const harmony={root,scale,snap:false},chord=Music.chord(harmony,degree,true);assert.equal(chord.length,4);assert.ok(chord.every(p=>Music.inScale(p,harmony)&&p<=127));
        for(let pitch=0;pitch<128;pitch++)assert.ok(Music.inScale(Music.fit(pitch,harmony),harmony));
    }
    for(const scale of Model.SCALES)assert.equal(Model.validate({...v2,harmony:{root:2,scale,snap:true}}).harmony.scale,scale,'all musical scales validate in project harmony');
    expectCode(()=>Model.validate({...v2,harmony:{root:0,scale:'unknown-mode',snap:false}}),'E_PROJECT_TYPE');
    equalJSON(Music.arpPitches([60,64,67,72],{order:'converge',octaves:1}),[60,72,64,67],'converge arpeggiates outside in');
    equalJSON(Music.arpPitches([60,64,67,72],{order:'diverge',octaves:1}),[67,64,72,60],'diverge arpeggiates inside out');
    equalJSON(Music.arpPitches([60,64,67,72],{order:'pinky',octaves:1}),[60,72,64,72,67,72],'top pedal alternates each lower note with the top note');
    const melHarmony={root:9,scale:'lydian',snap:true};
    const melA=Music.melody(melHarmony,1920*4,{melody_density:0.7,melody_range:2,melody_seed:'aurora'});
    assert.ok(melA.length>=4,'melody generator writes a multi-note motif');
    equalJSON(melA,Music.melody(melHarmony,1920*4,{melody_density:0.7,melody_range:2,melody_seed:'aurora'}),'melody generator is deterministic for a seed');
    assert.ok(melA.every(n=>Music.inScale(n.pitch,melHarmony)&&n.start>=0&&n.start+n.duration<=1920*4),'melody stays inside key, scale and clip');
    const harmSrc=[{id:'h1',pitch:60,start:0,duration:240,velocity:.8},{id:'h2',pitch:64,start:240,duration:240,velocity:.75}];
    const harmThird=Music.harmonize(harmSrc,1920,{root:0,scale:'major',snap:false},{harmony_interval:'third'});
    assert.equal(harmThird.length,4,'harmonizer adds a scale-locked harmony voice');
    assert.ok(harmThird.every(n=>Music.inScale(n.pitch,{root:0,scale:'major',snap:false})),'harmonized pitches stay in scale');
    const harmOct=Music.harmonize(harmSrc,1920,{root:0,scale:'major',snap:false},{harmony_interval:'octave'});
    assert.ok(harmOct.some(n=>n.pitch===72)&&harmOct.some(n=>n.pitch===76),'octave harmonizer adds +12 semitones');
    for(const prog of ['dreamy','darkwave','trance'])assert.ok(Music.progression({root:0,scale:'minor',snap:false},1920*4,{progression:prog,progression_rate:1,seventh:false,song_gate:.9}).length>=12,'new progression '+prog+' writes chords');
    const acidBass=Music.bassline({root:0,scale:'minor',snap:false},1920*2,{progression:'darkwave',progression_rate:1,bass_style:'acid',bass_gate:.8});
    assert.ok(acidBass.length>=16&&acidBass.every(n=>n.start+n.duration<=3840),'acid bass writes syncopated 16th-note bounce');
    const notes=[{id:'input',pitch:61,start:1800,duration:120,velocity:1}],before=JSON.stringify(notes),settings={seed:'audible',density:2,swing:.6,humanize:1,lockPitch:false,lockRhythm:false};
    const variant=Music.variation(notes,1920,v2.harmony,settings);equalJSON(variant,Music.variation(notes,1920,v2.harmony,settings));assert.equal(JSON.stringify(notes),before);
    assert.ok(variant.every(n=>n.start>=0&&n.start+n.duration<=1920&&n.velocity<=1&&n.pitch<=127));
    equalJSON(Music.variation(notes,1920,v2.harmony,{...settings,lockPitch:true,lockRhythm:true}).map(n=>[n.pitch,n.start,n.duration]),notes.map(n=>[n.pitch,n.start,n.duration]));
    for(const order of ['up','down','pendulum','random']){const settings={order,division:32,octaves:3,gate:.7,seed:'42'},arp=Music.arpeggio([60,64,67],1920,settings);assert.equal(arp.length,32);equalJSON(arp,Music.arpeggio([60,64,67],1920,settings));assert.ok(arp.every((n,i)=>n.pitch===Music.arpPitch([60,64,67],settings,i)&&n.start+n.duration<=1920));}
    const chordArp=Music.arpeggio([60,64,67],1920,{order:'chord',division:16,octaves:1,gate:.5});
    assert.equal(chordArp.length,48,'chord arpeggios strike the whole chord on every step');
    equalJSON(chordArp.slice(0,3).map(n=>[n.pitch,n.start]),[[60,0],[64,0],[67,0]]);
    const strumArp=Music.arpeggio([60,64,67],1920,{order:'strum',division:16,octaves:1,gate:.5});
    equalJSON(strumArp.slice(0,3).map(n=>n.start),[0,10,20],'strum arpeggios offset each voice');
    assert.ok(chordArp.concat(strumArp).every(n=>n.start+n.duration<=1920));
    for(const steps of [16,32])for(let hits=0;hits<=steps;hits++)for(const rotation of [0,1,7])assert.equal(Music.rhythm(1920,{steps,hits,rotation,pitch:36,accent:4}).length,hits);
    const grooveInput=[{id:'a',pitch:60,start:10,duration:100,velocity:.5},{id:'b',pitch:64,start:250,duration:90,velocity:.9}],grooveBefore=JSON.stringify(grooveInput);
    const grooved=Music.groove(grooveInput,1920,{grid:16,quantize:1,swing:0,humanize:0,transpose:2,seed:'g'});
    equalJSON(grooved.map(n=>[n.pitch,n.start]),[[62,0],[66,240]],'groove quantizes and transposes without touching the source');
    assert.equal(JSON.stringify(grooveInput),grooveBefore,'groove leaves its input untouched');
    equalJSON(Music.groove(grooveInput,1920,{grid:16,quantize:0,swing:.5,humanize:1,transpose:0,seed:'g'}),Music.groove(grooveInput,1920,{grid:16,quantize:0,swing:.5,humanize:1,transpose:0,seed:'g'}),'seeded humanisation is repeatable');
    const swung=Music.groove([{id:'s',pitch:60,start:120,duration:120,velocity:.8}],1920,{grid:16,swing:.5,humanize:0,quantize:0,transpose:0});
    assert.equal(swung[0].start,150,'swing delays the second grid slot');
    const onbeat=Music.groove([{id:'s',pitch:60,start:240,duration:120,velocity:.8}],1920,{grid:16,swing:.5,humanize:0,quantize:0,transpose:0});
    assert.equal(onbeat[0].start,240,'swing leaves the first grid slot alone');
    const reversed=Music.reverseNotes([{id:'r',pitch:60,start:120,duration:240,velocity:.8}],1920);
    equalJSON(reversed.map(n=>[n.pitch,n.start,n.duration]),[[60,1560,240]],'reverse mirrors notes inside the clip');
    const progressionNotes=Music.progression({root:0,scale:'major',snap:false},1920*4,{progression:'pop',progression_rate:1,seventh:false,song_gate:1});
    assert.equal(progressionNotes.length,12,'a four-bar pop progression writes four triads');
    equalJSON(progressionNotes.slice(0,3).map(n=>n.pitch),[60,64,67],'the first pop chord is the tonic triad');
    assert.equal(Music.progression({root:0,scale:'major',snap:false},1920,{progression:'pop',progression_rate:1,seventh:true,song_gate:1}).length,4,'seventh chords add the fourth voice');
    equalJSON(Music.progression({root:0,scale:'minor',snap:false},1920,{progression:'minor',progression_rate:1,seventh:false,song_gate:1}).slice(0,3).map(n=>n.pitch),[60,63,67],'minor progressions use the natural minor scale');
    const bassOctaves=Music.bassline({root:0,scale:'major',snap:false},1920*4,{progression:'pop',progression_rate:2,bass_style:'octave',bass_gate:1});
    assert.equal(bassOctaves.length,32,'octave bass pulses one eighth note per step');
    equalJSON(bassOctaves.slice(0,2).map(n=>n.pitch),[36,48],'octave bass alternates root and octave');
    assert.ok(bassOctaves.every(n=>n.pitch>=24&&n.pitch<=60&&n.start+n.duration<=7680));
    assert.equal(Music.bassline({root:0,scale:'major',snap:false},1920*4,{progression:'pop',progression_rate:2,bass_style:'root',bass_gate:1}).length,2,'root bass holds one note per chord');
    assert.throws(()=>Music.groove([{}],0,{}));
    assert.throws(()=>Music.arpeggio([60],10000000,{division:32,octaves:1,order:'up',gate:.5}));
    const project = Model.create('Test');
    const clean = Model.validate(project);
    clean.name = 'changed';
    assert.equal(project.name, 'Test', 'validation returns an isolated clone');
    expectCode(() => Model.validate({ ...project, extra: 'script' }), 'E_PROJECT_FIELD_UNKNOWN');
    expectCode(() => Model.validate({ ...project, tempo: Infinity }), 'E_PROJECT_NUMBER');
    expectCode(() => Model.validate({ ...project, tempo: 39 }), 'E_PROJECT_NUMBER');
    expectCode(() => Model.validate({ ...project, tempo: 241 }), 'E_PROJECT_NUMBER');
    assert.equal(Model.validate({ ...project, tempo: 40 }).tempo, 40);
    assert.equal(Model.validate({ ...project, tempo: 240 }).tempo, 240);
    expectCode(() => Model.validate({ ...project, version: 999 }), 'E_PROJECT_VERSION');
    expectCode(() => Model.validate({ ...project, name: '<bad\nname>' }), 'E_PROJECT_TEXT');
    expectCode(() => Model.validate({ ...project, tracks: [null] }), 'E_PROJECT_TYPE');
    expectCode(() => Model.validate('{bad json'), 'E_PROJECT_JSON');
    expectCode(() => Model.validate('"' + 'é'.repeat(2_621_441) + '"'), 'E_PROJECT_SIZE');
    expectCode(() => Model.create('x'.repeat(97)), 'E_PROJECT_TEXT');
    expectCode(() => Model.addTrack(project, 'unknown-preset'), 'E_PROJECT_INSTRUMENT');
    const noCryptoRuntime = { SynthStudioPresets: runtime.SynthStudioPresets };
    const noCryptoModel = loadClassicModule('ui/js/desktop/apps/synth-studio-model.js', noCryptoRuntime);
    const fallbackIds = [noCryptoModel.newID('track'), noCryptoModel.newID('clip')];
    assert.ok(fallbackIds.every(value => /^[A-Za-z0-9_-]{1,100}$/.test(value)));
    assert.notEqual(fallbackIds[0], fallbackIds[1]);

    for (let i = 0; i < 15; i++) Model.addTrack(project, 'gm-0');
    Model.addTrack(project, 'drums-kit');
    expectCode(() => Model.addTrack(project, 'gm-1'), 'E_PROJECT_LIMIT');
    expectCode(() => Model.addTrack(project, 'gm-drums'), 'E_PROJECT_LIMIT');
    assert.equal(Model.validate(project).tracks.length, 16);

    const legacyProject = Model.create('Legacy Params');
    const legacyTrack = Model.addTrack(legacyProject, 'gm-0');
    legacyTrack.params = { tone: 0.5, attack: 0.01, release: 0.3, reverb: 0.1, delay: 0.2 };
    const validatedLegacy = Model.validate(legacyProject);
    assert.equal(validatedLegacy.tracks[0].params.resonance, 0);
    assert.equal(validatedLegacy.tracks[0].params.drive, 0);
    assert.equal(validatedLegacy.tracks[0].params.reverb, 0.1);
    assert.equal(validatedLegacy.tracks[0].params.delay, 0.2);
    legacyTrack.params = { ...validatedLegacy.tracks[0].params, resonance: 0.65, drive: 0.4 };
    const validatedFx = Model.validate(legacyProject);
    assert.equal(validatedFx.tracks[0].params.resonance, 0.65);
    assert.equal(validatedFx.tracks[0].params.drive, 0.4);
    expectCode(() => Model.validate({ ...legacyProject, tracks: [{ ...legacyTrack, params: { ...legacyTrack.params, drive: 1.5 } }] }), 'E_PROJECT_NUMBER');

    legacyTrack.fx = { inserts: [Model.insertSpec('chorus', { mix: 0.4 })] };
    const validatedChain = Model.validate(legacyProject);
    assert.equal(validatedChain.tracks[0].fx.inserts[0].type, 'chorus');
    assert.equal(validatedChain.tracks[0].fx.inserts[0].mix, 0.4);
    assert.equal(validatedChain.tracks[0].fx.inserts.length, 1);
    legacyTrack.fx = { inserts: [Model.insertSpec('tape', { mix: 0.4 })] };
    assert.equal(Model.validate(legacyProject).tracks[0].fx.inserts[0].type, 'tape', 'the creative tape insert validates');
    for (const newFx of ['shimmer', 'pingpong', 'wavefold', 'formant', 'resonator', 'autofilter']) {
        legacyTrack.fx = { inserts: [Model.insertSpec(newFx)] };
        assert.equal(Model.validate(legacyProject).tracks[0].fx.inserts[0].type, newFx, `the ${newFx} insert validates with defaults`);
    }
    expectCode(() => Model.validate({ ...legacyProject, tracks: [{ ...legacyTrack, fx: { inserts: [{ ...Model.insertSpec('resonator'), freq: 2000 }] } }] }), 'E_PROJECT_NUMBER');
    expectCode(() => Model.validate({ ...legacyProject, tracks: [{ ...legacyTrack, fx: { inserts: [{ type: 'no-such-fx' }] } }] }), 'E_PROJECT_FX');
    expectCode(() => Model.validate({ ...legacyProject, tracks: [{ ...legacyTrack, fx: { inserts: [{ type: 'chorus', mix: 2 }] } }] }), 'E_PROJECT_NUMBER');
    expectCode(() => Model.validate({ ...legacyProject, tracks: [{ ...legacyTrack, fx: { inserts: new Array(5).fill(Model.insertSpec('chorus')) } }] }), 'E_PROJECT_LIMIT');
    expectCode(() => Model.validate({ ...legacyProject, version: 2, master: undefined }), 'E_PROJECT_FIELD_UNKNOWN');
    expectCode(() => Model.validate({ ...legacyProject, master: { ...legacyProject.master, echoSync: '4/4' } }), 'E_PROJECT_TYPE');

    const v2fixture = JSON.parse(JSON.stringify(Model.demo()));
    v2fixture.version = 2; delete v2fixture.master;
    v2fixture.tracks.forEach(track => { track.params.chorus = 0.35; track.params.phaser = 0.15; delete track.fx; });
    const migrated = Model.upgrade(v2fixture);
    assert.equal(migrated.version, 3);
    assert.equal(migrated.tracks[0].params.chorus, undefined);
    assert.equal(migrated.tracks[0].params.phaser, undefined);
    equalJSON(migrated.tracks[0].fx.inserts.map(insert => insert.type), ['chorus', 'phaser']);
    assert.equal(migrated.tracks[0].fx.inserts[0].mix, 0.35);

    const demo = Model.demo();
    assert.equal(demo.tracks.length, 5);
    assert.equal(demo.version, 3);
    assert.equal(demo.scenes.length, 2);
    assert.equal(demo.loop.end, Model.BAR * 32);
    assert.ok(demo.tracks.every(track => track.clips.length > 0 && track.clips.every(clip => clip.length % Model.BAR === 0 && clip.length <= Model.BAR * 4)), 'showcase clips are whole-bar phrases of up to four bars');
    assert.ok(demo.tracks.some(track => track.clips.some(clip => clip.length === Model.BAR * 4)), 'the showcase is composed from four-bar phrases');
    assert.ok(demo.tracks.some(track => track.automation.length > 0), 'the showcase ships automation curves');
    assert.ok(demo.tracks.every(track => Array.isArray(track.fx.inserts)), 'every showcase track carries an effect chain');
    assert.ok(new Set(demo.tracks.flatMap(track => track.clips.map(clip => clip.start))).size >= 9, 'the showcase arrangement spans many bars');
    assert.equal(Math.max(...demo.tracks.flatMap(track => track.clips.map(clip => clip.start + clip.length))), Model.BAR * 32, 'the showcase covers the whole loop');
    assert.ok(demo.tracks.every(track => track.clips.some(clip => clip.notes.length > 0)), 'every showcase track is audible');
    equalJSON(Model.demos().map(item => item.id), ['neon-sketch', 'velvet-horizon', 'solar-pulse'], 'three showcase demo songs are listed');
    for (const [id, expectedName, expectedTempo] of [['velvet-horizon', 'Velvet Horizon', 94], ['solar-pulse', 'Solar Pulse', 128]]) {
        const extra = Model.demo(id);
        assert.equal(extra.name, expectedName);
        assert.equal(extra.tempo, expectedTempo);
        assert.equal(extra.version, 3);
        assert.equal(extra.loop.end, Model.BAR * 32);
        assert.equal(extra.tracks.length, 6);
        assert.ok(extra.scenes.length >= 2, id + ' ships scenes');
        assert.ok(extra.tracks.some(track => track.automation.length > 0), id + ' ships automation');
        assert.ok(extra.tracks.every(track => track.clips.length > 0 && track.clips.some(clip => clip.notes.length > 0)), id + ' tracks are audible');
        assert.equal(Math.max(...extra.tracks.flatMap(track => track.clips.map(clip => clip.start + clip.length))), Model.BAR * 32, id + ' covers the full 32-bar loop');
    }
    for (const style of ['electronic', 'chill', 'retro']) {
        const built = Model.template(style, style);
        assert.equal(built.tracks.length, 5);
        assert.ok(built.tracks.every(track => track.clips.length > 0));
        assert.equal(built.tempo, { electronic: 124, chill: 84, retro: 108 }[style]);
    }
    assert.notEqual(JSON.stringify(Model.template('electronic')), JSON.stringify(Model.template('chill')), 'templates are distinct arrangements');
    equalJSON([...new Set(demo.tracks.map(track => byId.get(track.instrument).category))], categories);
    assert.equal(Model.patterns.length, 15);
    equalJSON(Model.patterns.map(pattern => pattern.name), ['Rock beat', 'Offbeat groove', 'Hat pattern', 'Snare fill', 'Octave bass', 'Walking bass', 'Pulsing bass', 'Stepped melody', 'Echo melody', 'Rising line', 'Open chord', 'Rising chord', 'Chord rhythm', 'Arpeggio', 'Fast arpeggio']);
    equalJSON(categories, [...new Set(Model.patterns.map(pattern => pattern.category))]);
    equalJSON(categories.map(category => Model.patterns.filter(pattern => pattern.category === category).length), [4, 3, 3, 2, 3]);
    const patternCopy = Model.cloneClip(Model.patterns[0].clip, 1920);
    assert.notEqual(patternCopy.id, Model.patterns[0].clip.id);
    assert.notEqual(patternCopy.notes[0].id, Model.patterns[0].clip.notes[0].id);
    assert.equal(patternCopy.start, 1920);

    const eventClip = { id: 'clip-a', name: 'Events', start: 0, length: 480, notes: [
        { id: 'n1', pitch: 60, start: 0, duration: 120, velocity: 0.8 },
        { id: 'n2', pitch: 60, start: 120, duration: 120, velocity: 0.8 }
    ], controllers: [{ tick: 120, type: 'sustain', value: 1 }] };
    function projectWithClip(clip) {
        const project = Model.create('Clip validation');
        Model.addTrack(project, 'gm-0').clips.push(clip);
        return project;
    }
    const noteAtClipEnd = { ...eventClip, notes: [...eventClip.notes, { id: 'n3', pitch: 62, start: 480, duration: 1, velocity: 0.8 }] };
    expectCode(() => Model.validate(projectWithClip(noteAtClipEnd)), 'E_PROJECT_TICK');
    const notePastClipEnd = { ...eventClip, length: 239 };
    expectCode(() => Model.validate(projectWithClip(notePastClipEnd)), 'E_PROJECT_TICK');
    const controllerAtClipEnd = { ...eventClip, controllers: [...eventClip.controllers, { tick: 480, type: 'modulation', value: 0.5 }] };
    expectCode(() => Model.validate(projectWithClip(controllerAtClipEnd)), 'E_PROJECT_TICK');
    equalJSON(Model.events(eventClip).filter(event => event.tick === 120).map(event => event.type), ['noteOff', 'controller', 'noteOn']);
    assert.equal(Model.endTick({ ...eventClip, start: 960 }), 1440);
    const duplicate = Model.create('Duplicate');
    const duplicateTrack = Model.addTrack(duplicate, 'gm-0');
    duplicateTrack.clips.push({ ...eventClip, notes: [eventClip.notes[0], { ...eventClip.notes[1], id: 'n1' }] });
    expectCode(() => Model.validate(duplicate), 'E_PROJECT_ID_DUPLICATE');

    const history = Model.history(Model.create('History'), 2);
    const first = history.current();
    first.name = 'First edit';
    history.commit(first);
    assert.equal(history.canUndo(), true);
    history.undo();
    assert.equal(history.current().name, 'History');
    history.redo();
    assert.equal(history.current().name, 'First edit');
    const next = history.current();
    next.name = 'Second edit';
    history.commit(next);
    const last = history.current();
    last.name = 'Third edit';
    history.commit(last);
    history.undo();
    assert.equal(history.current().name, 'Second edit', 'history retains only the bounded tail');

    const midiBytes = MIDI.exportFile(midiFixture());
    assert.ok(ArrayBuffer.isView(midiBytes));
    assert.equal((midiBytes[8] << 8) | midiBytes[9], 1, 'exports Standard MIDI Type 1');
    const exported = new runtime.Midi(midiBytes);
    equalJSON(exported.tracks.map(track => [track.instrument.number, track.channel]), [[38, 0], [0, 9], [81, 1], [89, 2], [4, 3]], 'custom synth patches use documented GM approximations and drums use channel 10');
    const imported = MIDI.importFile(Uint8Array.from(midiBytes));
    assert.ok(Math.abs(imported.tempo - 97) < 0.001);
    const importedBass = imported.tracks.find(track => track.instrument === 'gm-38');
    const importedDrums = imported.tracks.find(track => track.instrument === 'gm-drums');
    assert.ok(importedBass && importedDrums);
    equalJSON(importedDrums.clips[0].notes.map(note => note.pitch), [70]);
    assert.ok(Math.abs(importedBass.clips[0].notes[0].velocity - 0.73) < 0.01);
    equalJSON([importedBass.clips[0].notes[0].start, importedBass.clips[0].notes[0].duration], [360, 360], 'MIDI note timing and duration survive roundtrip');
    equalJSON(importedBass.clips[0].controllers.map(event => event.type).sort(), ['bend', 'modulation', 'sustain']);
    assert.ok(Math.abs(importedBass.clips[0].controllers.find(event => event.type === 'bend').value + 0.5) < 0.01);
    assert.ok(Math.abs(importedBass.clips[0].controllers.find(event => event.type === 'sustain').value - 0.75) < 0.01);
    const typeZero = MIDI.importFile(typeZeroFixture());
    assert.equal(typeZero.tracks[0].instrument, 'gm-0');
    equalJSON([typeZero.tracks[0].clips[0].notes[0].pitch, typeZero.tracks[0].clips[0].notes[0].duration], [60, 480]);
    const controllerAtBarEnd = new runtime.Midi();
    controllerAtBarEnd.header.setTempo(120);
    controllerAtBarEnd.addTrack().addCC({ number: 64, ticks: Model.BAR, value: 0.5 });
    const boundaryImport = MIDI.importFile(controllerAtBarEnd.toArray());
    assert.equal(boundaryImport.tracks[0].clips[0].length, Model.BAR * 2, 'MIDI clip extends past controllers at a bar boundary');

    expectCode(() => MIDI.importFile(new Uint8Array(13)), 'E_MIDI_SIZE');
    const formatTwo = Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 2, 0, 1, 1, 0xe0]);
    expectCode(() => MIDI.importFile(formatTwo), 'E_MIDI_FORMAT_2');
    const smpte = Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0xe7, 0x28]);
    expectCode(() => MIDI.importFile(smpte), 'E_MIDI_SMPTE');

    const changedTempo = new runtime.Midi();
    changedTempo.header.tempos = [{ ticks: 0, bpm: 120 }, { ticks: 480, bpm: 90 }];
    changedTempo.header.update();
    changedTempo.addTrack().addNote({ midi: 60, ticks: 0, durationTicks: 120, velocity: 0.8 });
    expectCode(() => MIDI.importFile(changedTempo.toArray()), 'E_MIDI_TEMPO_CHANGES');
    const outOfRangeTempo = new runtime.Midi();
    outOfRangeTempo.header.setTempo(250);
    outOfRangeTempo.addTrack().addNote({ midi: 60, ticks: 0, durationTicks: 120, velocity: 0.8 });
    expectCode(() => MIDI.importFile(outOfRangeTempo.toArray()), 'E_MIDI_TEMPO');
    const unsupportedCC = new runtime.Midi();
    unsupportedCC.header.setTempo(120);
    unsupportedCC.addTrack().addCC({ number: 7, ticks: 0, value: 0.5 });
    expectCode(() => MIDI.importFile(unsupportedCC.toArray()), 'E_MIDI_CONTROLLER_UNSUPPORTED');

    const changedSignature = new runtime.Midi();
    changedSignature.header.timeSignatures = [{ ticks: 0, timeSignature: [3, 4] }];
    changedSignature.header.update();
    changedSignature.addTrack().addNote({ midi: 60, ticks: 0, durationTicks: 120, velocity: 0.8 });
    expectCode(() => MIDI.importFile(changedSignature.toArray()), 'E_MIDI_TIME_SIGNATURE');

    await testMidiInput();
    await testMidiGeneration();
    process.stdout.write('Synth Studio model/MIDI checks passed.\n');
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
