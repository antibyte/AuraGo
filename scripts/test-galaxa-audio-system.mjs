import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function loadScript(sandbox, relPath) {
    const abs = path.resolve(relPath);
    vm.runInContext(fs.readFileSync(abs, 'utf8'), sandbox, { filename: abs });
}

class MockParam {
    constructor(val = 0) {
        this.value = val;
        this.events = [];
    }
    setValueAtTime(v, t) { this.value = v; this.events.push(['set', v, t]); }
    linearRampToValueAtTime(v, t) { this.value = v; this.events.push(['lin', v, t]); }
    exponentialRampToValueAtTime(v, t) { this.value = v; this.events.push(['exp', v, t]); }
    setTargetAtTime(v, t, tc) { this.value = v; this.events.push(['target', v, t, tc]); }
}

class MockNode {
    constructor(kind) {
        this.kind = kind;
        this.connections = [];
        this.disconnected = 0;
        this.started = false;
        this.stopped = false;
        this.stopTime = null;
        this.onended = null;
    }
    connect(target) {
        this.connections.push(target);
        return target;
    }
    disconnect() {
        this.disconnected++;
    }
    start(t) { this.started = true; this.startTime = t; }
    stop(t) { this.stopped = true; this.stopTime = t; }
}

class MockAudioContext {
    constructor() {
        this.sampleRate = 48000;
        this.currentTime = 0;
        this.state = 'running';
        this.destination = new MockNode('destination');
        this.nodes = [];
    }
    _track(node) { this.nodes.push(node); return node; }
    createGain() {
        const n = this._track(new MockNode('gain'));
        n.gain = new MockParam(1);
        return n;
    }
    createBiquadFilter() {
        const n = this._track(new MockNode('biquad'));
        n.type = 'lowpass';
        n.frequency = new MockParam(350);
        n.Q = new MockParam(1);
        n.gain = new MockParam(0);
        return n;
    }
    createConvolver() {
        const n = this._track(new MockNode('convolver'));
        n.buffer = null;
        return n;
    }
    createDynamicsCompressor() {
        const n = this._track(new MockNode('compressor'));
        n.threshold = new MockParam(-24);
        n.knee = new MockParam(30);
        n.ratio = new MockParam(12);
        n.attack = new MockParam(0.003);
        n.release = new MockParam(0.25);
        return n;
    }
    createOscillator() {
        const n = this._track(new MockNode('osc'));
        n.type = 'sine';
        n.frequency = new MockParam(440);
        n.detune = new MockParam(0);
        return n;
    }
    createBufferSource() {
        const n = this._track(new MockNode('bufferSource'));
        n.buffer = null;
        n.loop = false;
        return n;
    }
    createStereoPanner() {
        const n = this._track(new MockNode('panner'));
        n.pan = new MockParam(0);
        return n;
    }
    createBuffer(channels, length, sampleRate) {
        const data = Array.from({ length: channels }, () => new Float32Array(length));
        return {
            numberOfChannels: channels,
            length,
            sampleRate,
            getChannelData: ch => data[ch]
        };
    }
    resume() { return Promise.resolve(); }
}

function createHarness(settings = {}) {
    const audioEl = {
        src: '', loop: false, preload: '', volume: 1, paused: true, currentTime: 0,
        addEventListener() {}, pause() { this.paused = true; }, play() { this.paused = false; return Promise.resolve(); }
    };
    const sandbox = {
        window: {},
        document: { createElement: () => audioEl },
        console,
        Math,
        Date,
        Map,
        Set,
        Object,
        Array,
        Number,
        Float32Array,
        setTimeout: () => 0,
        clearTimeout: () => {}
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    loadScript(sandbox, 'ui/js/desktop/apps/galaxa-constants.js');
    loadScript(sandbox, 'ui/js/desktop/apps/galaxa-audio-core.js');
    loadScript(sandbox, 'ui/js/desktop/apps/galaxa-audio-music.js');
    loadScript(sandbox, 'ui/js/desktop/apps/galaxa-audio-sfx.js');
    loadScript(sandbox, 'ui/js/desktop/apps/galaxa-adaptive-music.js');
    loadScript(sandbox, 'ui/js/desktop/apps/galaxa-audio.js');

    const ctx = Object.create(sandbox.GalaxaCore);
    ctx.W = 540;
    ctx.H = 720;
    ctx.state = { disposed: false };
    ctx.settings = { vol: 80, musicVol: 70, sfxVol: 85, adaptiveMusic: true, ...settings };
    ctx.G = { muted: false, vol: ctx.settings.vol / 100, biome: 'nebula', demoMode: false, combo: 0, st: 'PLAYING', freezeT: 0, timeScale: 1, superPhase: 'idle', chal: false };
    ctx.actx = new MockAudioContext();
    sandbox.GalaxaCore.createAudio(ctx);
    sandbox.GalaxaCore.createAdaptiveMusic(ctx);
    ctx.audio();
    return { ctx, audioEl, sandbox };
}

// 1. Dual-bus EQ & isolated reverb graph
{
    const { ctx } = createHarness();
    assert.ok(ctx.sfxTone && ctx.sfxTone.type === 'highshelf' && ctx.sfxTone.frequency.value === 4500);
    assert.ok(ctx.musicFilter && ctx.musicFilter.type === 'lowpass' && ctx.musicFilter.frequency.value === 18000);
    assert.ok(ctx.musicMidScoop && ctx.musicMidScoop.type === 'peaking' && ctx.musicMidScoop.frequency.value === 1900);
    assert.ok(ctx.sfxBus.connections.includes(ctx.sfxTone));
    assert.ok(ctx.sfxTone.connections.includes(ctx.masterCompressor));
    assert.ok(ctx.musicBus.connections.includes(ctx.musicFilter));
    assert.ok(ctx.musicFilter.connections.includes(ctx.musicMidScoop));
    assert.ok(ctx.musicMidScoop.connections.includes(ctx.masterCompressor));
    assert.ok(ctx.musicReverbNode && ctx.reverbNode);
    assert.equal(ctx.musicReverbNode.buffer, ctx.reverbNode.buffer, 'music and sfx convolvers should reuse IR buffer');
    assert.ok(ctx.musicReverbGain.connections.includes(ctx.musicBus), 'music reverb must feed musicBus');
    assert.ok(ctx.reverbGain.connections.includes(ctx.sfxBus), 'sfx reverb must feed sfxBus');
    assert.ok(ctx.reverbNode.buffer.length === Math.floor(48000 * 0.55), 'IR should be 0.55s');

    const beforeNodes = ctx.actx.nodes.length;
    ctx.synthTone('triangle', 440, 440, 0.2, 0.2, 270, 0, ctx.musicBus, 0, { reverb: 0.3 });
    const musicSendNodes = ctx.actx.nodes.slice(beforeNodes);
    assert.ok(musicSendNodes.some(n => n.connections.includes(ctx.musicReverbBus)), 'music reverb send must hit musicReverbBus');
    assert.ok(!musicSendNodes.some(n => n.connections.includes(ctx.reverbBus)), 'music reverb send must never hit sfx reverbBus');

    const beforeSfx = ctx.actx.nodes.length;
    ctx.synthTone('triangle', 440, 440, 0.2, 0.2, 270, 0, ctx.sfxBus, 0, { reverb: 0.3 });
    const sfxSendNodes = ctx.actx.nodes.slice(beforeSfx);
    assert.ok(sfxSendNodes.some(n => n.connections.includes(ctx.reverbBus)), 'sfx reverb send must hit sfx reverbBus');
    assert.ok(!sfxSendNodes.some(n => n.connections.includes(ctx.musicReverbBus)), 'sfx reverb send must never hit musicReverbBus');
}

// 2. pitchDur, ADSR, vibrato LFO & dispose cleanup
{
    const { ctx } = createHarness();
    const before = ctx.actx.nodes.length;
    const osc = ctx.synthTone('sawtooth', 440, 110, 0.3, 0.2, 270, 0, ctx.musicBus, 0, {
        pitchDur: 0.05, attack: 0.01, decay: 0.08, sustain: 0.5, release: 0.12, vibDepth: 7, vibRate: 6
    });
    assert.ok(osc);
    const created = ctx.actx.nodes.slice(before);
    const rampEvt = osc.frequency.events.find(e => e[0] === 'exp');
    assert.ok(rampEvt && Math.abs(rampEvt[2] - 0.05) < 1e-6, 'pitchDur must decouple frequency ramp from note duration');
    assert.ok(Math.abs(osc.stopTime - 0.42) < 1e-6, 'ADSR release must extend voice end time');
    const lfo = created.find(n => n.kind === 'osc' && n !== osc);
    assert.ok(lfo && lfo.frequency.value === 6, 'vibrato LFO must start with configured rate');
    const lfoGain = created.find(n => n.kind === 'gain' && n.connections.includes(osc.frequency));
    assert.ok(lfoGain && lfoGain.gain.value === 7, 'vibrato depth must connect to carrier frequency');
    ctx.disposeAudio();
    const statsAfter = ctx.audioStats();
    assert.equal(statsAfter.effects, 0);
    assert.equal(statsAfter.music, 0);
    for (const key of ['musicReverbBus', 'musicReverbNode', 'musicReverbGain', 'musicFilter', 'musicMidScoop', 'sfxTone', 'reverbBus', 'reverbNode', 'reverbGain']) {
        assert.ok(ctx[key].disconnected >= 1, `${key} should disconnect on dispose`);
    }
}

// 3. setMusicFilter clamping, delta skip & updateMusicAtmosphere states
{
    const { ctx } = createHarness();
    const events = ctx.musicFilter.frequency.events;
    ctx.setMusicFilter(50, 0.05);
    assert.equal(events.at(-1)[1], 300, 'filter must clamp low to 300 Hz');
    const lenBeforeSkip = events.length;
    ctx.setMusicFilter(305, 0.05);
    assert.equal(events.length, lenBeforeSkip, 'filter must skip deltas < 10 Hz');
    ctx.G.freezeT = 500; ctx.updateMusicAtmosphere();
    assert.equal(events.at(-1)[1], 880);
    ctx.G.freezeT = 0; ctx.G.timeScale = 0.5; ctx.updateMusicAtmosphere();
    assert.equal(events.at(-1)[1], 1150);
    ctx.G.timeScale = 1; ctx.G.superPhase = 'charge'; ctx.updateMusicAtmosphere();
    assert.equal(events.at(-1)[1], 1550);
    ctx.G.superPhase = 'idle'; ctx.G.st = 'SHOP'; ctx.updateMusicAtmosphere();
    assert.equal(events.at(-1)[1], 2600);
    ctx.G.st = 'PAUSED'; ctx.updateMusicAtmosphere();
    assert.equal(events.at(-1)[1], 1400);
    ctx.G.st = 'PLAYING'; ctx.updateMusicAtmosphere();
    assert.equal(events.at(-1)[1], 18000);
    ctx.G.freezeT = 500; ctx.settings.adaptiveMusic = false; ctx.updateMusicAtmosphere();
    assert.equal(events.at(-1)[1], 18000, 'disabled adaptiveMusic must hold filter open');
}

// 4. sfxCooldown (including at t=0) & burst throttling
{
    const { ctx } = createHarness();
    assert.equal(ctx.sfxCooldown('k', 0.05), false);
    assert.equal(ctx.sfxCooldown('k', 0.05), true);
    ctx.actx.currentTime = 0.06;
    assert.equal(ctx.sfxCooldown('k', 0.05), false);
    for (let i = 0; i < 80; i++) ctx.sfxCooldown('cap_' + i, 0.01);

    ctx.actx.currentTime = 1.0;
    const n0 = ctx.actx.nodes.length;
    for (let i = 0; i < 10; i++) ctx.SFX.enemyHitSfx('bee', 270);
    const hitOscs = ctx.actx.nodes.slice(n0).filter(n => n.kind === 'osc').length;
    assert.equal(hitOscs, 2, 'enemyHitSfx burst must throttle to single hit');

    ctx.actx.currentTime = 2.0;
    const n1 = ctx.actx.nodes.length;
    ctx.SFX.eExplodeTyped('bee', 'small', 270);
    const afterFirstSmall = ctx.actx.nodes.length;
    ctx.SFX.eExplodeTyped('bee', 'small', 270);
    assert.equal(ctx.actx.nodes.length, afterFirstSmall, 'small eExplodeTyped must throttle');
    ctx.SFX.eExplodeTyped('boss', 'big', 270);
    assert.ok(ctx.actx.nodes.length > afterFirstSmall, 'big/boss eExplodeTyped must never throttle');
    assert.ok(afterFirstSmall > n1);

    ctx.actx.currentTime = 3.0;
    const c0 = ctx.actx.nodes.length;
    ctx.SFX.chainLightning(0, 270);
    const c1 = ctx.actx.nodes.length;
    ctx.SFX.chainLightning(0, 270);
    assert.equal(ctx.actx.nodes.length, c1, 'same chainLightning hop must throttle');
    ctx.SFX.chainLightning(1, 270);
    assert.ok(ctx.actx.nodes.length > c1 && c1 > c0, 'distinct chainLightning hop must fire');

    ctx.actx.currentTime = 4.0;
    const g0 = ctx.actx.nodes.length;
    ctx.SFX.graze(270);
    const g1 = ctx.actx.nodes.length;
    ctx.SFX.graze(270);
    assert.equal(ctx.actx.nodes.length, g1 && g1 > g0 ? g1 : -1, 'graze must throttle');
}

// 5. Distinct 6-biome grooves, scales, filtered-noise layers & scale-harmonized SFX
{
    const { ctx } = createHarness();
    const biomes = ['nebula', 'asteroid', 'crystal', 'storm', 'blackhole', 'void'];
    const bassStyles = new Set();
    const kickSigs = new Set();
    for (const b of biomes) {
        const th = ctx.MusicEngine.themes[b];
        assert.ok(Array.isArray(th.scale) && th.scale.length >= 6, `${b} missing scale`);
        assert.ok(Array.isArray(th.kickSteps) && th.kickSteps.length >= 2, `${b} missing kickSteps`);
        assert.ok(Array.isArray(th.snareSteps) && th.snareSteps.length >= 1, `${b} missing snareSteps`);
        assert.ok(typeof th.bassStyle === 'string', `${b} missing bassStyle`);
        assert.ok(th.leadVib > 0, `${b} missing leadVib`);
        bassStyles.add(th.bassStyle);
        kickSigs.add(th.kickSteps.join(','));
    }
    assert.ok(bassStyles.size >= 4, 'all 4 bassStyle variants should be used across biomes');
    assert.ok(kickSigs.size >= 4, 'biomes should have distinct kick grooves');

    ctx.MusicEngine.playing = 'nebula';
    const nebScale = ctx.MusicEngine.getActiveScale();
    ctx.MusicEngine.playing = 'victory';
    const vicScale = ctx.MusicEngine.getActiveScale();
    assert.notEqual(nebScale.root, vicScale.root);
    assert.deepEqual(Array.from(vicScale.scale), [0, 2, 4, 5, 7, 9, 11, 12]);

    const beforeCombo = ctx.actx.nodes.length;
    ctx.SFX.combo(0);
    const vicOsc = ctx.actx.nodes.slice(beforeCombo).find(n => n.kind === 'osc');
    const expectedVic = 440 * Math.pow(2, (vicScale.root + 12 - 69) / 12);
    assert.ok(Math.abs(vicOsc.frequency.events[0][1] - expectedVic) / expectedVic < 0.05, 'combo(0) should harmonize to active scale root');

    for (const noiseBiome of ['asteroid', 'storm', 'blackhole']) {
        ctx.applyBiomeAmbient(noiseBiome);
        ctx.MusicEngine.playing = noiseBiome;
        const nStart = ctx.actx.nodes.length;
        ctx.MusicEngine.stepAt(0.2, 0);
        const addedNoise = ctx.actx.nodes.slice(nStart).filter(n => n.kind === 'bufferSource');
        assert.ok(addedNoise.some(n => n.loop === true), `${noiseBiome} ambient layer must trigger noise texture`);
    }
}

// 6. Unified adaptive music & GalagaMusic.syncVolume
{
    const { ctx, audioEl } = createHarness({ vol: 50, musicVol: 40 });
    ctx.setBaseMusicTempo(1.1);
    ctx.modulateMusic('combo', 20);
    ctx.modulateMusic('bossPhase', 2);
    ctx.modulateMusic('enemies', 25);
    ctx.modulateMusic('health', 1);
    assert.ok(Math.abs(ctx.MusicEngine.tempoMult - 1.32) < 1e-6, 'baseTempo + combo + bossPhase should compose');
    assert.equal(ctx.MusicEngine.semitoneOffset, 2);
    assert.equal(ctx.MusicEngine.intensity, 10);

    ctx.modulateMusic('enemies', 2);
    assert.equal(ctx.MusicEngine.intensity, 9, 'enemy count change must compose with combo/boss/health instead of overwriting');

    ctx.settings.adaptiveMusic = false;
    ctx.modulateMusic('combo', 40);
    assert.equal(ctx.MusicEngine.tempoMult, 1);
    assert.equal(ctx.MusicEngine.semitoneOffset, 0);
    assert.equal(ctx.MusicEngine.intensity, 4);

    ctx.GalagaMusic._ensure();
    ctx.G.vol = 0.5;
    ctx.settings.musicVol = 40;
    ctx.applyAudioSettings();
    assert.ok(Math.abs(audioEl.volume - 0.2) < 1e-6, 'GalagaMusic volume must reflect vol * musicVol / 100');
    ctx.G.muted = true;
    ctx.applyAudioSettings();
    assert.equal(audioEl.volume, 0, 'GalagaMusic volume must zero when muted');
}

console.log('galaxa audio system unit tests passed');
