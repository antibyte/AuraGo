### Task 10: Narrator: the voice bus, the clip player, the narrator

The narrator reads story text aloud with the voice AuraGo is configured with. Three pieces do it.

- `audio.js` stays the only module that names `AudioContext`. It gets the volume `voice` and `duck(on)`: while a clip speaks, music steps back by 9 dB and ambience by 6 dB, and they come back half a second after the last clip.
- `audio-voice.js` plays one clip at a time on the voice bus. `play(arrayBuffer)` returns a handle; a new clip stops the one before.
- `narrator.js` turns a log line into speech requests. It never holds story text and never sends any: a request names a text key of the shipped table (with the few variables that text needs) or the id of a text the server generated. It asks through `session.aiClient.speak` and plays through `session.audio.voice`.

The rule that protects the game: **a voice may cost silence, never a stuck story.** `wrap(handle, ref, state)` joins the typing of a line and its speech into one handle for the step queue. If the typing has ended and no clip has arrived within 2500 ms, the narrator gives the line up and the story goes on. A gap between the parts of a long text counts the same way. Three failed lines in a row switch the narrator off until the next story start; `busy` is tried once more after 500 ms; a text the server no longer knows stays silent and counts for nothing.

The modules are created by the flow in Task 12; here the suite puts a client and an audio object on the session itself. Contract: section 7.

**Files:**
- Test: `scripts/test-aura-saga-voice.mjs` (replaces the stub suite)
- Test: `scripts/test-aura-saga-audio.mjs` (one line)
- Modify: `scripts/aura-saga-dom-kit.mjs` (the audio fakes)
- Modify: `ui/js/desktop/apps/aura-saga/audio-voice.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/audio.js`
- Modify: `ui/js/desktop/apps/aura-saga/narrator.js` (replaces the stub)

- [ ] **Step 1: Give the fake audio context a decoder**

`env.audio.decode` sets the duration of the next decoded clip, a failure, or a delay on the fake clock; `env.audio.decoded` lists what was decoded. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/scripts/aura-saga-dom-kit.mjs b/scripts/aura-saga-dom-kit.mjs
--- a/scripts/aura-saga-dom-kit.mjs
+++ b/scripts/aura-saga-dom-kit.mjs
@@ -87,6 +87,9 @@
 //   cancelScheduledValues); param.final() = the value the last event moves towards. Sources: started, stopped, ended,
 //   startTime, stopTime; start twice or stop before start throws; ended fires at stop time or buffer end on the fake clock.
 //   Buffers hold real Float32Arrays.
+//   decodeAudioData(bytes) answers a buffer { duration, ... } from env.audio.decode = { duration: 1 (seconds or fn(bytes)), fail: false,
+//   delay: 0 (ms) }; a failed or empty decode rejects; env.audio.decoded lists { bytes, duration }. A buffer source with such a buffer
+//   ends (onended, on the fake clock) after its duration or at stop().
 import fs from 'node:fs';
 import path from 'node:path';
 import vm from 'node:vm';
@@ -1077,7 +1080,9 @@ export function createEnv(opts = {}) {
     };
 
     // -- audio --
-    env.audio = { contexts: [], last() { return this.contexts[this.contexts.length - 1] || null; } };
+    // decode: what decodeAudioData answers: duration (seconds, or a function of the bytes), fail, delay (ms on the fake clock).
+    // decoded: one { bytes, duration } per successful decode.
+    env.audio = { contexts: [], decode: { duration: 1, fail: false, delay: 0 }, decoded: [], last() { return this.contexts[this.contexts.length - 1] || null; } };
     class FakeParam {
         constructor(owner, name, value, ctx) { this.owner = owner; this.name = name; this._value = value; this.defaultValue = value; this.events = []; this._ctx = ctx; }
         get value() { return this._value; }
@@ -1182,7 +1187,19 @@ export function createEnv(opts = {}) {
         resume() { this.calls.push('resume'); if (this.state === 'closed') return Promise.reject(domError('InvalidStateError')); this._set('running'); return Promise.resolve(); }
         suspend() { this.calls.push('suspend'); if (this.state === 'closed') return Promise.reject(domError('InvalidStateError')); this._set('suspended'); return Promise.resolve(); }
         close() { this.calls.push('close'); this._set('closed'); return Promise.resolve(); }
-        decodeAudioData() { return Promise.reject(domError('EncodingError', 'no audio files in the fake')); }
+        decodeAudioData(data) {
+            const cfg = env.audio.decode;
+            const size = data && typeof data.byteLength === 'number' ? data.byteLength : 0;
+            if (cfg.fail || size === 0) return Promise.reject(domError('EncodingError', 'unable to decode audio data'));
+            const duration = Number(typeof cfg.duration === 'function' ? cfg.duration(data) : cfg.duration);
+            const rate = this.sampleRate;
+            const buffer = {
+                numberOfChannels: 1, sampleRate: rate, duration, length: Math.max(1, Math.round(duration * rate)),
+                getChannelData: () => new Float32Array(1)
+            };
+            env.audio.decoded.push({ bytes: size, duration });
+            return new Promise((resolve) => { if (cfg.delay > 0) setTimer(() => resolve(buffer), cfg.delay, false); else resolve(buffer); });
+        }
         createGain() { const n = new FakeAudioNode(this, 'gain'); n._param('gain', 1); return n; }
         createDynamicsCompressor() {
             const n = new FakeAudioNode(this, 'dynamicscompressor');
```

- [ ] **Step 2: Write the failing suite**

File: `scripts/test-aura-saga-voice.mjs`

```js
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
```

- [ ] **Step 3: Set the voice volume in one check of the audio suite**

The voice bus follows the setting `voice` from now on; the check of the square-law volumes sets it to 1 as it does for the others. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/scripts/test-aura-saga-audio.mjs b/scripts/test-aura-saga-audio.mjs
--- a/scripts/test-aura-saga-audio.mjs
+++ b/scripts/test-aura-saga-audio.mjs
@@ -60,7 +60,7 @@ await check('silent before unlock; unlock builds bus graph', async () => {
 
 await check('square-law volumes and mute', async () => {
     const { env, audio } = setup();
-    audio.setVolumes({ music: 0.4, ambience: 1, sfx: 0.5, muted: false });
+    audio.setVolumes({ music: 0.4, ambience: 1, sfx: 0.5, voice: 1, muted: false });
     audio.unlock();
     const fin = (n) => audio.bus(n).gain.final();
     const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);
```

- [ ] **Step 4: Run the voice suite and see it fail**

The two modules are still the stubs of Task 1.

Run: `node scripts/test-aura-saga-voice.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL the voice modules load and own their namespaces`

- [ ] **Step 5: Write `audio-voice.js`: the clip player**

File: `ui/js/desktop/apps/aura-saga/audio-voice.js`

```js
/* AuraSaga audio-voice: decodes and plays one speech clip at a time on the voice bus, asks for ducking. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MAX_CLIP_S = 120;       // a longer clip is refused
    const UNDUCK_MS = 500;        // the duck ends this long after the last clip

    function isBytes(b) {
        return !!b && typeof b === 'object' && typeof b.byteLength === 'number' && b.byteLength > 0;
    }

    // A clip handle: done() tells whether it ended (played, refused, failed or stopped), onDone(fn) runs once.
    function makeHandle(onStop) {
        let done = false;
        const subs = [];
        const h = {
            done: function () { return done; },
            onDone: function (fn) {
                if (typeof fn !== 'function') return;
                if (done) fn(); else subs.push(fn);
            },
            stop: function () { onStop(); }
        };
        h.settle = function () {
            if (done) return false;
            done = true;
            subs.splice(0).forEach(function (fn) { fn(); });
            return true;
        };
        return h;
    }

    // `audio` is the audio object of audio.js: ctx(), bus(name), live(), duck(on).
    function create(audio) {
        let current = null;        // { handle, source, playing }
        let cancelUnduck = null;
        let ducking = false;
        let disposed = false;

        function stopUnduck() {
            if (cancelUnduck) cancelUnduck();
            cancelUnduck = null;
        }

        function duck(on) {
            if (ducking === on) return;
            ducking = on;
            try { audio.duck(on); } catch (err) { /* the audio object is gone */ }
        }

        function scheduleUnduck() {
            stopUnduck();
            cancelUnduck = SG.kit.clock.after(UNDUCK_MS, function () {
                cancelUnduck = null;
                if (!current) duck(false);
            });
        }

        function finish(clip) {
            if (clip.source) {
                clip.source.onended = null;
                try { clip.source.stop(); } catch (err) { /* not started or ended */ }
                try { clip.source.disconnect(); } catch (err) { /* already apart */ }
                clip.source = null;
            }
            if (current === clip) {
                current = null;
                if (ducking) scheduleUnduck();
            }
            clip.playing = false;
            clip.handle.settle();
        }

        function begin(clip, buffer) {
            if (disposed || clip.over || current !== clip) { finish(clip); return; }
            const ctx = audio.ctx();
            const bus = audio.bus('voice');
            if (!ctx || !bus || !audio.live() || !buffer || !(buffer.duration > 0) || buffer.duration > MAX_CLIP_S) {
                finish(clip);
                return;
            }
            let source = null;
            try {
                source = ctx.createBufferSource();
                source.buffer = buffer;
                source.connect(bus);
                source.onended = function () { finish(clip); };
                clip.source = source;
                clip.playing = true;
                source.start(0);
            } catch (err) {
                finish(clip);
                return;
            }
            stopUnduck();
            duck(true);
        }

        const voice = {
            // arrayBuffer: the encoded clip (decoding may detach it, so pass a copy you want to keep).
            play: function (arrayBuffer) {
                const clip = { handle: null, source: null, playing: false, over: false };
                clip.handle = makeHandle(function () { clip.over = true; finish(clip); });
                if (disposed || !isBytes(arrayBuffer) || !audio.live()) {
                    clip.over = true;
                    clip.handle.settle();
                    return clip.handle;
                }
                if (current) finish(current);
                current = clip;
                let decoding = null;
                try {
                    decoding = audio.ctx().decodeAudioData(arrayBuffer);
                } catch (err) {
                    decoding = null;
                }
                if (!decoding || typeof decoding.then !== 'function') {
                    finish(clip);
                    return clip.handle;
                }
                decoding.then(function (buffer) { begin(clip, buffer); }, function () { finish(clip); });
                return clip.handle;
            },
            speaking: function () { return !!current && current.playing; },
            stop: function () {
                if (current) {
                    current.over = true;
                    finish(current);
                }
            },
            dispose: function () {
                if (disposed) return;
                voice.stop();
                disposed = true;
                stopUnduck();
                duck(false);
            }
        };
        return voice;
    }

    SG.audioVoice = { MAX_CLIP_S: MAX_CLIP_S, UNDUCK_MS: UNDUCK_MS, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 6: Add the voice volume, the duck and the player to `audio.js`**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/audio.js b/ui/js/desktop/apps/aura-saga/audio.js
--- a/ui/js/desktop/apps/aura-saga/audio.js
+++ b/ui/js/desktop/apps/aura-saga/audio.js
@@ -5,7 +5,10 @@
 
     // Base level of each bus; the user volume is applied squared on top.
     const BASE = { music: 0.5, ambience: 0.6, sfx: 0.8, voice: 1 };
-    const VOLUME_KEYS = ['music', 'ambience', 'sfx'];
+    const VOLUME_KEYS = ['music', 'ambience', 'sfx', 'voice'];
+    const DUCK = { music: 0.355, ambience: 0.501 };   // -9 dB and -6 dB while a clip speaks
+    const DUCK_DOWN_S = 0.08;    // time constants of the duck going down and coming back
+    const DUCK_UP_S = 0.35;
     const SETTLE_S = 0.05;       // time constant of every volume change
     const SUSPEND_MS = 220;      // master fades over 200 ms before the context is suspended
 
@@ -18,7 +21,11 @@
 
     function create(session) {
         const defaults = SG.prefs && SG.prefs.SETTINGS ? SG.prefs.SETTINGS : { music: 0.6, ambience: 0.7, sfx: 0.8, muted: false };
-        const settings = { music: defaults.music, ambience: defaults.ambience, sfx: defaults.sfx, muted: !!defaults.muted };
+        const settings = {
+            music: defaults.music, ambience: defaults.ambience, sfx: defaults.sfx,
+            voice: typeof defaults.voice === 'number' ? defaults.voice : 0.8, muted: !!defaults.muted
+        };
+        let ducked = false;
         let ctx = null;
         let master = null;
         let comp = null;
@@ -40,17 +47,19 @@
 
         function targetOf(name) {
             if (settings.muted) return 0;
-            const v = name === 'voice' ? 1 : settings[name];
-            return BASE[name] * v * v;
+            const v = settings[name];
+            return BASE[name] * v * v * (ducked && DUCK[name] ? DUCK[name] : 1);
         }
 
-        function applyVolumes(immediate) {
+        // `only` limits the change to some buses (the duck touches music and ambience).
+        function applyVolumes(immediate, timeConstant, only) {
             if (!ctx) return;
             Object.keys(BASE).forEach(function (name) {
+                if (only && only.indexOf(name) < 0) return;
                 const g = buses[name].gain;
                 const target = targetOf(name);
                 if (immediate) g.value = target;
-                else g.setTargetAtTime(target, ctx.currentTime, SETTLE_S);
+                else g.setTargetAtTime(target, ctx.currentTime, timeConstant || SETTLE_S);
             });
         }
 
@@ -125,6 +134,14 @@
             tell();
         };
 
+        // While a speech clip plays the music and the ambience step back; the factor stays through volume changes.
+        audio.duck = function (on) {
+            const want = !!on;
+            if (want === ducked) return;
+            ducked = want;
+            applyVolumes(false, want ? DUCK_DOWN_S : DUCK_UP_S, ['music', 'ambience']);
+        };
+
         audio.setActive = function (b) {
             active = !!b;
             if (!ctx || disposed) return;
@@ -157,6 +174,7 @@
         audio.dispose = function () {
             if (disposed) return;
             if (suspendOff) { suspendOff(); suspendOff = null; }
+            audio.voice.dispose();
             audio.music.dispose();
             audio.ambience.dispose();
             disposed = true;
@@ -170,6 +188,7 @@
 
         audio.music = SG.audioMusic.create(audio);
         audio.ambience = SG.audioAmbience.create(audio);
+        audio.voice = SG.audioVoice.create(audio);
         return audio;
     }
 
```

- [ ] **Step 7: Write `narrator.js`**

File: `ui/js/desktop/apps/aura-saga/narrator.js`

```js
/* AuraSaga narrator: turns log lines into speech requests, order, look-ahead, clip cache. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const GIVE_UP_MS = 2500;          // speech must have started this long after the typing ended
    const RETRY_MS = 500;             // one retry after `busy`
    const MAX_FAILED_LINES = 3;       // in a row: the narrator is off until begin()
    const CACHE_CLIPS = 24;
    const CACHE_BYTES = 12 * 1024 * 1024;
    const MAX_PART = 63;
    const MAX_READ = 32;
    const MARKER = /\{(meter|record):([a-z0-9_.]+)\}|\[\[word:([a-z0-9_]+)\.([a-z0-9_]+)\]\]/g;
    // Codes that switch the narrator off with its reason until the next refresh; they do not count as a failed line.
    const OFF_CODES = ['daily_limit', 'narrator_off', 'language', 'not_configured'];

    function hasOwn(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    // A handle that is done at once, with the members of both kinds of handle.
    function doneHandle() {
        return {
            done: function () { return true; },
            onDone: function (fn) { if (typeof fn === 'function') fn(); },
            finish: function () {},
            stop: function () {}
        };
    }

    function validRef(ref) {
        if (!ref || typeof ref !== 'object') return false;
        if (typeof ref.key === 'string' && ref.key && ref.ai === undefined) return true;
        return typeof ref.ai === 'string' && !!ref.ai && ref.key === undefined && Number.isInteger(ref.n) && ref.n >= 0;
    }

    function create(session) {
        const kit = SG.kit;
        const cache = new Map();      // least recently used first
        const lines = new Set();
        const reads = new Set();
        let cacheBytes = 0;
        let pack = null;
        let lang = '';
        let tables = [];
        let epoch = 0;
        let failed = 0;
        let off = false;
        let disposed = false;

        function on() {
            if (disposed || off || !pack || !session || !session.settings || !session.settings.narrator) return false;
            const ai = session.aiClient;
            const st = ai && typeof ai.state === 'function' ? ai.state() : null;
            if (!st || !st.narrator || !st.narrator.available) return false;
            const au = session.audio;
            return !!(au && au.voice && typeof au.live === 'function' && au.live());
        }

        // ---- clip cache ----

        function cacheGet(k) {
            const e = cache.get(k);
            if (!e) return null;
            cache.delete(k);
            cache.set(k, e);
            return e;
        }

        function cachePut(k, e) {
            if (e.bytes > CACHE_BYTES) return;
            const old = cache.get(k);
            if (old) {
                cache.delete(k);
                cacheBytes -= old.bytes;
            }
            cache.set(k, e);
            cacheBytes += e.bytes;
            while (cache.size > CACHE_CLIPS || cacheBytes > CACHE_BYTES) {
                const first = cache.keys().next().value;
                cacheBytes -= cache.get(first).bytes;
                cache.delete(first);
            }
        }

        function cacheClear() {
            cache.clear();
            cacheBytes = 0;
        }

        // ---- what the server needs to know about a key ----

        // The meters, records and learned words whose markers occur in the text of the key.
        function varsOf(key, state) {
            const out = {};
            const text = SG.text && typeof SG.text.lookup === 'function' ? SG.text.lookup(tables, key) : null;
            if (typeof text !== 'string' || !state || typeof state !== 'object') return out;
            const meters = {};
            const records = {};
            const known = [];
            const re = new RegExp(MARKER.source, 'g');
            let m = re.exec(text);
            while (m !== null) {
                if (m[3] !== undefined) {
                    const learned = hasOwn(state.sets, m[3]) && Array.isArray(state.sets[m[3]]) ? state.sets[m[3]] : [];
                    const word = m[3] + '.' + m[4];
                    if (learned.indexOf(m[4]) >= 0 && known.indexOf(word) < 0) known.push(word);
                } else if (m[1] === 'meter') {
                    if (hasOwn(state.meters, m[2]) && Number.isFinite(state.meters[m[2]])) meters[m[2]] = Math.trunc(state.meters[m[2]]);
                } else if (hasOwn(state.records, m[2]) && typeof state.records[m[2]] === 'string') {
                    records[m[2]] = state.records[m[2]];
                }
                m = re.exec(text);
            }
            if (Object.keys(meters).length) out.meters = meters;
            if (Object.keys(records).length) out.records = records;
            if (known.length) out.known = known;
            return out;
        }

        function speakRef(ref, state) {
            if (typeof ref.key === 'string') {
                const vars = ref.vars && typeof ref.vars === 'object' && !state ? ref.vars : varsOf(ref.key, state);
                return { key: ref.key, vars: vars };
            }
            return { ai: ref.ai, n: ref.n };
        }

        function keyOf(line, part) {
            const r = line.ref;
            const what = r.key !== undefined ? r.key + '|' + JSON.stringify(r.vars) : 'ai:' + r.ai + ':' + r.n;
            return [pack ? pack.id : '', lang, what, part].join('|');
        }

        // ---- one line ----

        function check(line) {
            if (!line.over || !line.typed || line.fired) return;
            line.fired = true;
            line.subs.splice(0).forEach(function (fn) { fn(); });
        }

        function cancelTimers(line) {
            if (line.cancelGive) line.cancelGive();
            if (line.cancelRetry) line.cancelRetry();
            line.cancelGive = null;
            line.cancelRetry = null;
        }

        // The speech of a line is over: spoken, failed, given up or stopped.
        function endSpeech(line) {
            if (line.over) return;
            line.over = true;
            cancelTimers(line);
            lines.delete(line);
            const h = line.playing;
            line.playing = null;
            if (h) {
                try { h.stop(); } catch (err) { /* the player is gone */ }
            }
            check(line);
        }

        function failLine(line) {
            failed += 1;
            if (failed >= MAX_FAILED_LINES) off = true;
            endSpeech(line);
        }

        // Starts the give-up clock once the typing is over and nothing plays.
        function arm(line) {
            if (line.over || !line.typed || line.playing || line.cancelGive) return;
            line.cancelGive = kit.clock.after(GIVE_UP_MS, function () {
                line.cancelGive = null;
                if (!line.over && !line.playing) endSpeech(line);
            });
        }

        function playPart(line, entry) {
            const idx = line.next;
            line.next += 1;
            if (line.cancelGive) line.cancelGive();
            line.cancelGive = null;
            failed = 0;
            let h = null;
            try {
                h = session.audio.voice.play(entry.buf.slice(0));
            } catch (err) {
                h = null;
            }
            if (!h || h.done()) {
                endSpeech(line);
                return;
            }
            line.playing = h;
            h.onDone(function () {
                if (line.playing !== h) return;
                line.playing = null;
                pump(line);
                arm(line);
            });
            // The next part is asked for while this one plays (after `playing` is set, so a cached part waits its turn).
            if (idx + 1 < line.parts) request(line, idx + 1);
        }

        function pump(line) {
            if (line.over || line.playing) return;
            const entry = line.ready[line.next];
            if (entry) playPart(line, entry);
            else if (line.parts > 0 && line.next >= line.parts) endSpeech(line);
        }

        function arrive(line, part, entry) {
            if (!line.parts) line.parts = Math.min(MAX_PART + 1, entry.parts);
            line.ready[part] = entry;
            pump(line);
        }

        function onAnswer(line, part, k, ep, retried, res) {
            if (ep !== epoch || disposed) return;
            if (res && res.ok && res.value && res.value.byteLength > 0) {
                const entry = { buf: res.value, parts: res.parts > 0 ? res.parts : 1, bytes: res.value.byteLength };
                cachePut(k, entry);
                if (!line.over) arrive(line, part, entry);
                return;
            }
            if (res && res.ok) {
                endSpeech(line);          // nothing speakable
                return;
            }
            const code = res && typeof res.code === 'string' ? res.code : 'network';
            if (OFF_CODES.indexOf(code) >= 0) {
                if (session.aiClient && typeof session.aiClient.unavailable === 'function') session.aiClient.unavailable('narrator', code);
                endSpeech(line);
                return;
            }
            if (code === 'unknown_text' || code === 'abort') {
                endSpeech(line);
                return;
            }
            if (line.over) return;
            if (code === 'busy' && !retried) {
                line.cancelRetry = kit.clock.after(RETRY_MS, function () {
                    line.cancelRetry = null;
                    if (!line.over && ep === epoch) ask(line, part, k, true);
                });
                return;
            }
            failLine(line);
        }

        function ask(line, part, k, retried) {
            const ep = epoch;
            let p = null;
            try {
                p = session.aiClient.speak(pack, line.ref, part, lang);
            } catch (err) {
                p = null;
            }
            if (!p || typeof p.then !== 'function') {
                onAnswer(line, part, k, ep, retried, { ok: false, code: 'invalid' });
                return;
            }
            p.then(function (res) { onAnswer(line, part, k, ep, retried, res); },
                function () { onAnswer(line, part, k, ep, retried, { ok: false, code: 'network' }); });
        }

        function request(line, part) {
            if (line.over || part > MAX_PART || line.asked[part]) return;
            if (line.parts > 0 && part >= line.parts) return;
            line.asked[part] = true;
            const k = keyOf(line, part);
            const hit = cacheGet(k);
            if (hit) arrive(line, part, hit);
            else ask(line, part, k, false);
        }

        function makeLine(ref, state, typed) {
            const line = {
                ref: speakRef(ref, state), parts: 0, next: 0, ready: {}, asked: {}, playing: null,
                typed: typed, over: false, fired: false, subs: [], cancelGive: null, cancelRetry: null
            };
            lines.add(line);
            return line;
        }

        // `handle` is the typing handle of the line (done(), onDone(fn), finish()); `ref` is { key, vars? } or { ai, n }; `state`
        // is the game state at the time the line is typed (for the variables of a key).
        function wrap(handle, ref, state) {
            if (!handle || typeof handle.done !== 'function' || handle.done() || !validRef(ref) || !on()) return handle;
            const line = makeLine(ref, state, false);
            const out = {
                done: function () { return line.fired; },
                onDone: function (fn) {
                    if (typeof fn !== 'function') return;
                    if (line.fired) fn(); else line.subs.push(fn);
                },
                finish: function () {
                    if (line.fired) return;
                    endSpeech(line);
                    if (!handle.done()) handle.finish();
                    typingEnded(line);
                }
            };
            handle.onDone(function () { typingEnded(line); });
            request(line, 0);
            return out;
        }

        function typingEnded(line) {
            if (line.typed) return;
            line.typed = true;
            if (!line.over) {
                pump(line);
                arm(line);
            }
            check(line);
        }

        // Lines shown without typing (the ending page), spoken one after the other.
        function read(refs, state) {
            const list = (Array.isArray(refs) ? refs : []).filter(validRef).slice(0, MAX_READ);
            if (!list.length || !on()) return doneHandle();
            const subs = [];
            let over = false;
            let current = null;
            const rd = {
                done: function () { return over; },
                onDone: function (fn) {
                    if (typeof fn !== 'function') return;
                    if (over) fn(); else subs.push(fn);
                },
                stop: function () {
                    list.length = 0;
                    const c = current;
                    current = null;
                    if (c) endSpeech(c);
                    end();
                }
            };
            rd.finish = rd.stop;
            function end() {
                if (over) return;
                over = true;
                reads.delete(rd);
                subs.splice(0).forEach(function (fn) { fn(); });
            }
            function next() {
                if (over) return;
                const ref = list.shift();
                if (!ref || !on()) {
                    list.length = 0;
                    end();
                    return;
                }
                const line = makeLine(ref, state, true);
                current = line;
                line.subs.push(function () {
                    if (current !== line) return;
                    current = null;
                    next();
                });
                request(line, 0);
                arm(line);
            }
            reads.add(rd);
            next();
            return rd;
        }

        function stop() {
            Array.from(reads).forEach(function (rd) { rd.stop(); });
            Array.from(lines).forEach(function (line) { endSpeech(line); });
        }

        return {
            // Story start: `pack` and `lang` name the story, `textTables` are the text tables of the shown language
            // (as SG.text.lookup takes them); the clip cache and the failure count start over.
            begin: function (newPack, newLang, textTables) {
                stop();
                epoch += 1;
                cacheClear();
                failed = 0;
                off = false;
                pack = newPack || null;
                lang = typeof newLang === 'string' ? newLang : '';
                tables = textTables || [];
            },
            on: on,
            wrap: wrap,
            read: read,
            stop: stop,
            dispose: function () {
                if (disposed) return;
                stop();
                disposed = true;
                epoch += 1;
                cacheClear();
            }
        };
    }

    SG.narrator = { GIVE_UP_MS: GIVE_UP_MS, RETRY_MS: RETRY_MS, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 8: Run the voice suite and the audio suite**

Run: `node scripts/test-aura-saga-voice.mjs`

Expected: exit code 0 and 11 lines that start with `PASS`.

Run: `node scripts/test-aura-saga-audio.mjs`

Expected: exit code 0 and 7 lines that start with `PASS`.

- [ ] **Step 9: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 326 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 10: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add scripts/test-aura-saga-voice.mjs scripts/test-aura-saga-audio.mjs scripts/aura-saga-dom-kit.mjs ui/js/desktop/apps/aura-saga/audio-voice.js ui/js/desktop/apps/aura-saga/audio.js ui/js/desktop/apps/aura-saga/narrator.js
git diff --cached --name-only
git commit -m "feat(aura-saga): narrator with voice bus, ducking and clip player" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/test-aura-saga-voice.mjs scripts/test-aura-saga-audio.mjs scripts/aura-saga-dom-kit.mjs ui/js/desktop/apps/aura-saga/audio-voice.js ui/js/desktop/apps/aura-saga/audio.js ui/js/desktop/apps/aura-saga/narrator.js
```
