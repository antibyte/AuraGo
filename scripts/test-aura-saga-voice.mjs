// AuraSaga voice suite: the voice bus and ducking (audio.js), the clip player (audio-voice.js) and the narrator.
import assert from 'node:assert/strict';
import { check, summary } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const NEED = ['audio', 'audio-voice', 'narrator', 'ai-client'];
const API = '/api/desktop/aura-saga/';
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);

await check('the voice modules load and own their namespaces', () => {
    const env = loadApp(NEED, { language: 'en' });
    assert.equal(typeof env.SG.audioVoice.create, 'function');
    assert.equal(typeof env.SG.narrator.create, 'function');
});

function setup(settings) {
    const env = loadApp(NEED, { language: 'en' });
    const SG = env.SG;
    const session = { settings: Object.assign({}, SG.prefs.SETTINGS, { narrator: true, ai: true }, settings) };
    const audio = SG.audio.create(session);
    audio.unlock();
    session.audio = audio;
    const ctx = env.audio.last();
    const fin = (name) => audio.bus(name).gain.final();
    const voiceSources = () => ctx.liveSources().filter((s) => s.kind === 'bufferSource' && ctx.isConnected(s, audio.bus('voice')));
    return { env, SG, session, audio, ctx, fin, voiceSources };
}

await check('voice bus level and the duck: factors, time constants, kept through volume changes', () => {
    const { audio, fin } = setup();
    audio.setVolumes({ music: 1, ambience: 1, voice: 0.5 });
    near(fin('voice'), 0.25);
    near(fin('music'), 0.5);
    const sfxEvents = audio.bus('sfx').gain.events.length;
    audio.duck(true);
    near(fin('music'), 0.5 * 0.355);
    near(fin('ambience'), 0.6 * 0.501);
    assert.equal(audio.bus('music').gain.last().timeConstant, 0.08);
    assert.equal(audio.bus('sfx').gain.events.length, sfxEvents, 'sfx is not ducked');
    near(fin('voice'), 0.25);
    const events = audio.bus('music').gain.events.length;
    audio.duck(true);
    assert.equal(audio.bus('music').gain.events.length, events, 'a second duck(true) changes nothing');
    audio.setVolumes({ music: 0.4 });
    near(fin('music'), 0.5 * 0.16 * 0.355);
    audio.duck(false);
    near(fin('music'), 0.5 * 0.16);
    near(fin('ambience'), 0.6);
    assert.equal(audio.bus('music').gain.last().timeConstant, 0.35);
});

await check('one clip at a time on the voice bus; the duck holds 500 ms after the last clip', async () => {
    const { env, audio, fin, voiceSources } = setup();
    audio.setVolumes({ music: 1, ambience: 1 });
    env.audio.decode.duration = 1;
    const first = audio.voice.play(new ArrayBuffer(4));
    assert.equal(first.done(), false);
    await env.settle();
    assert.equal(voiceSources().length, 1);
    assert.equal(audio.voice.speaking(), true);
    near(fin('music'), 0.5 * 0.355);
    const second = audio.voice.play(new ArrayBuffer(4));
    await env.settle();
    assert.equal(first.done(), true, 'a new clip replaces the old one');
    assert.equal(voiceSources().length, 1);
    let ended = 0;
    second.onDone(() => { ended += 1; });
    env.advance(999);
    assert.equal(second.done(), false);
    await env.elapse(2);
    assert.equal(second.done(), true);
    assert.equal(ended, 1);
    assert.equal(audio.voice.speaking(), false);
    near(fin('music'), 0.5 * 0.355);
    // a clip within 500 ms keeps the duck
    env.advance(300);
    const third = audio.voice.play(new ArrayBuffer(4));
    await env.settle();
    env.advance(300);
    near(fin('music'), 0.5 * 0.355);
    third.stop();
    assert.equal(third.done(), true);
    env.advance(499);
    near(fin('music'), 0.5 * 0.355);
    env.advance(2);
    near(fin('music'), 0.5);
});

await check('a clip that ends without playing still releases the duck', async () => {
    const { env, audio, fin } = setup();
    audio.setVolumes({ music: 1, ambience: 1 });
    env.audio.decode.duration = 1;
    const a = audio.voice.play(new ArrayBuffer(4));
    await env.settle();
    near(fin('music'), 0.5 * 0.355);
    env.advance(999);
    await env.elapse(2);
    assert.equal(a.done(), true);
    // the release timer runs; B is still decoding when it fires
    env.audio.decode.delay = 800;
    const b = audio.voice.play(new ArrayBuffer(4));
    env.advance(600);
    near(fin('music'), 0.5 * 0.355);
    assert.equal(b.done(), false);
    b.stop();
    assert.equal(b.done(), true);
    env.advance(501);
    near(fin('music'), 0.5);
});

await check('the clip player refuses what it cannot or must not play', async () => {
    const { env, audio, voiceSources } = setup();
    env.audio.decode.duration = 121;
    const long = audio.voice.play(new ArrayBuffer(4));
    await env.settle();
    assert.equal(long.done(), true, 'longer than 120 s');
    assert.equal(voiceSources().length, 0);
    env.audio.decode.duration = 1;
    env.audio.decode.fail = true;
    const bad = audio.voice.play(new ArrayBuffer(4));
    await env.settle();
    assert.equal(bad.done(), true, 'undecodable');
    env.audio.decode.fail = false;
    const decoded = env.audio.decoded.length;
    audio.setVolumes({ muted: true });
    const mute = audio.voice.play(new ArrayBuffer(4));
    assert.equal(mute.done(), true, 'not live: done at once');
    await env.settle();
    assert.equal(env.audio.decoded.length, decoded);
    assert.equal(audio.voice.play(new ArrayBuffer(0)).done(), true);
});

// ---- narrator ----------------------------------------------------------------------------------------------------

const PACK = { id: 'probe', v: 1, story: {} };
const TABLES = [{ 'saga.probe.x': 'Tide {meter:tide}, {record:buch}, [[word:zeichen.a]] [[word:zeichen.c]] {meter:none}', 'saga.probe.y': 'Plain.' }];
const STATE = { meters: { tide: 2, other: 9 }, records: { buch: 'ehrlich', zzz: 'q' }, sets: { zeichen: ['a', 'b'] } };
const KEY = { key: 'saga.probe.x' };

function typing() {
    let done = false;
    const subs = [];
    const h = {
        finishes: 0,
        done: () => done,
        onDone: (fn) => { if (done) fn(); else subs.push(fn); },
        finish: () => { h.finishes += 1; h.end(); },
        end: () => { if (done) return; done = true; subs.splice(0).forEach((fn) => fn()); }
    };
    return h;
}

function narratorSetup(settings) {
    const c = setup(settings);
    const ai = {
        calls: [], unavailableCalls: [], available: true,
        reply: () => ({ ok: true, value: new ArrayBuffer(8), parts: 1, cached: false, code: '' }),
        state: () => ({ narrator: { available: ai.available, reason: '', local: false } }),
        speak: (pack, ref, part, locale) => { ai.calls.push({ pack, ref, part, locale }); return Promise.resolve(ai.reply(ref, part)); },
        unavailable: (what, code) => { ai.unavailableCalls.push([what, code]); }
    };
    c.session.aiClient = ai;
    const N = c.SG.narrator.create(c.session);
    N.begin(PACK, 'en', TABLES);
    return Object.assign(c, { ai, N });
}

const fail = (code) => ({ ok: false, value: null, parts: 0, cached: false, code });

await check('wrap: parts in order with the next one asked while one plays, vars from the text, done exactly once', async () => {
    const { env, ai, N, voiceSources } = narratorSetup();
    ai.reply = (ref, part) => ({ ok: true, value: new ArrayBuffer(8), parts: 2, cached: false, code: '' });
    const t = typing();
    const out = N.wrap(t, KEY, STATE);
    assert.notEqual(out, t);
    assert.equal(ai.calls.length, 1, 'part 0 is asked for when the line starts');
    assert.deepEqual(JSON.parse(JSON.stringify(ai.calls[0].ref)), { key: 'saga.probe.x', vars: { meters: { tide: 2 }, records: { buch: 'ehrlich' }, known: ['zeichen.a'] } });
    assert.equal(ai.calls[0].part, 0);
    assert.equal(ai.calls[0].locale, 'en');
    await env.settle();
    assert.equal(voiceSources().length, 1);
    assert.equal(ai.calls.length, 2, 'part 1 is asked for while part 0 plays');
    assert.equal(ai.calls[1].part, 1);
    let fired = 0;
    out.onDone(() => { fired += 1; });
    t.end();
    assert.equal(out.done(), false, 'typing done, speech still running');
    await env.elapse(1000);
    assert.equal(env.audio.decoded.length, 2, 'part 1 plays after part 0');
    assert.equal(out.done(), false);
    await env.elapse(1000);
    assert.equal(out.done(), true);
    assert.equal(fired, 1);
    // the same line again is served from the clip cache
    const again = N.wrap(typing(), KEY, STATE);
    await env.settle();
    assert.equal(ai.calls.length, 2, 'no new request for a cached line');
    assert.equal(again.done(), false);
    // another variable value is another clip
    N.wrap(typing(), KEY, Object.assign({}, STATE, { meters: { tide: 3 } }));
    assert.equal(ai.calls.length, 3);
    // a generated line travels as { ai, n }
    N.wrap(typing(), { ai: '5f0c', n: 1 }, STATE);
    assert.deepEqual(JSON.parse(JSON.stringify(ai.calls[3].ref)), { ai: '5f0c', n: 1 });
});

await check('wrap: a slow voice is given up 2500 ms after the typing ended; a late clip is cached, not played', async () => {
    const { env, ai, N } = narratorSetup();
    let late = null;
    ai.reply = () => new Promise((resolve) => { late = resolve; });
    const t = typing();
    const out = N.wrap(t, KEY, STATE);
    await env.elapse(10000);
    assert.equal(out.done(), false, 'the clock starts when the typing ends');
    t.end();
    await env.elapse(2499);
    assert.equal(out.done(), false);
    await env.elapse(1);
    assert.equal(out.done(), true);
    late({ ok: true, value: new ArrayBuffer(8), parts: 1, cached: false, code: '' });
    await env.settle();
    assert.equal(env.audio.decoded.length, 0, 'not played');
    ai.reply = () => assert.fail('served from the cache');
    N.wrap(typing(), KEY, STATE);
    await env.settle();
    assert.equal(env.audio.decoded.length, 1, 'the cached clip plays for the next time');
});

await check('wrap: finish ends the typing and the speech; stop drops speech; instant lines pass through', async () => {
    const { env, ai, N, voiceSources } = narratorSetup();
    const t = typing();
    const out = N.wrap(t, KEY, STATE);
    await env.settle();
    assert.equal(voiceSources().length, 1);
    let fired = 0;
    out.onDone(() => { fired += 1; });
    out.finish();
    assert.equal(t.finishes, 1);
    assert.equal(out.done(), true);
    await env.settle();
    assert.equal(voiceSources().length, 0, 'speech stopped');
    out.finish();
    assert.equal(fired, 1);
    const t2 = typing();
    const out2 = N.wrap(t2, KEY, STATE);
    await env.settle();
    N.stop();
    await env.settle();
    assert.equal(voiceSources().length, 0);
    assert.equal(out2.done(), false, 'stop does not finish the typing');
    t2.end();
    assert.equal(out2.done(), true);
    const done = typing();
    done.end();
    assert.equal(N.wrap(done, KEY, STATE), done, 'a finished handle passes through');
    assert.equal(N.wrap(typing(), { key: 'x', ai: 'y' }, STATE).done(), false);
    const calls = ai.calls.length;
    N.wrap(typing(), { bad: 1 }, STATE);
    assert.equal(ai.calls.length, calls, 'a bad ref asks for nothing');
});

await check('read: the lines of the ending one after the other; stop ends it', async () => {
    const { env, ai, N, voiceSources } = narratorSetup();
    const h = N.read([KEY, { key: 'saga.probe.y' }], STATE);
    assert.equal(ai.calls.length, 1, 'no look-ahead across lines');
    await env.settle();
    assert.equal(voiceSources().length, 1);
    await env.elapse(1000);
    assert.equal(ai.calls.length, 2);
    assert.equal(ai.calls[1].ref.key, 'saga.probe.y');
    assert.equal(h.done(), false);
    await env.elapse(1000);
    assert.equal(h.done(), true);
    const h2 = N.read([{ key: 'saga.probe.y' }, { ai: 'a', n: 0 }], STATE);
    await env.settle();
    h2.stop();
    assert.equal(h2.done(), true);
    await env.elapse(5000);
    assert.equal(voiceSources().length, 0);
    assert.equal(ai.calls.length, 2, 'the first line came from the cache, the second was never asked for');
    assert.equal(N.read([], STATE).done(), true);
});

await check('failure codes: busy retries once, unknown_text is silent, three failed lines switch off until begin', async () => {
    const { env, ai, N } = narratorSetup();
    // busy: one retry after 500 ms
    let n = 0;
    ai.reply = () => (n++ === 0 ? fail('busy') : { ok: true, value: new ArrayBuffer(8), parts: 1, cached: false, code: '' });
    N.wrap(typing(), KEY, STATE);
    await env.settle();
    env.advance(499);
    assert.equal(ai.calls.length, 1);
    await env.elapse(1);
    assert.equal(ai.calls.length, 2);
    assert.equal(env.audio.decoded.length, 1);
    // unknown_text: the line stays silent, nothing counts
    ai.reply = () => fail('unknown_text');
    for (let i = 0; i < 4; i += 1) {
        const t = typing();
        const out = N.wrap(t, { ai: 'gone' + i, n: 0 }, STATE);
        await env.settle();
        t.end();
        assert.equal(out.done(), true);
    }
    assert.equal(N.on(), true);
    // three failed lines in a row
    ai.reply = () => fail('network');
    for (let i = 0; i < 3; i += 1) {
        assert.equal(N.on(), true, 'line ' + i);
        const t = typing();
        const out = N.wrap(t, { ai: 'f' + i, n: 0 }, STATE);
        await env.settle();
        t.end();
        assert.equal(out.done(), true);
    }
    assert.equal(N.on(), false);
    assert.equal(ai.unavailableCalls.length, 0);
    N.begin(PACK, 'en', TABLES);
    assert.equal(N.on(), true);
    // the settings switch, the availability and the audio state
    ai.available = false;
    assert.equal(N.on(), false);
    ai.available = true;
    env.audio.last().state = 'closed';
    assert.equal(N.on(), false);
});

await check('unavailable reasons: the server codes switch the narrator off through the client', async () => {
    const c = narratorSetup();
    for (const code of ['daily_limit', 'narrator_off', 'language', 'not_configured']) {
        c.ai.unavailableCalls.length = 0;
        c.ai.reply = () => fail(code);
        const t = typing();
        const out = c.N.wrap(t, { ai: 'id' + code, n: 0 }, STATE);
        await c.env.settle();
        t.end();
        assert.deepEqual(c.ai.unavailableCalls, [['narrator', code]]);
        assert.equal(out.done(), true);
    }
    // with the real client: the reason shows in its state and the narrator is off
    const env = loadApp(NEED, { language: 'en' });
    const SG = env.SG;
    env.json(API + 'meta', { ai: { enabled: true, available: true, reason: '', model: 'm', fallback: false }, narrator: { enabled: true, available: true, reason: '', local: true }, admin: true, readonly: false });
    env.route(API + 'narrate', { status: 400, code: 'language' });
    const session = { settings: Object.assign({}, SG.prefs.SETTINGS, { narrator: true, ai: true }) };
    session.audio = SG.audio.create(session);
    session.audio.unlock();
    session.aiClient = SG.aiClient.create(session);
    await session.aiClient.refresh('en');
    const N = SG.narrator.create(session);
    N.begin(PACK, 'en', TABLES);
    assert.equal(N.on(), true);
    const t = typing();
    N.wrap(t, KEY, STATE);
    await env.settle();
    assert.equal(env.requests(API + 'narrate').length, 1);
    const st = session.aiClient.state();
    assert.equal(st.narrator.available, false);
    assert.equal(st.narrator.reason, 'language');
    assert.equal(N.on(), false);
});

summary();
