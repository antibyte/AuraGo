### Task 3: Client: cover, ending panel, songs, scene fixes, and the probe pack

The client learns to use what Tasks 1 and 2 made. Without any art or song file it plays exactly as after phase 3; every new path has a fallback. Contract: sections 6.1 to 6.7, 8.3 and the pack changes of section 5.

- **`net.js` and `art.js`.** `SG.net.paths.audio` and `SG.net.bytes` read a song: a GET of a versioned same-origin path, a 6 MiB cap on the header and on the buffer, a timeout, an abort, and the first four bytes must be `OggS`. `art.has(id)` says whether a picture is listed.
- **Songs.** `story.music` maps a music cue to a file (`pack-schema.js`, at most 16 entries). `scene.musicOf` returns a song description for such a cue, with the synth description as its `fallback`. `audio-music.js` plays it as one more kind of layer: decoded once, looped, at `SONG_LEVEL` 0.4 of the music bus, with the same crossfade; a failed load or decode plays the synth mood of the same cue and is remembered by URL. `state()` reports `idle`, `loading`, `playing` or `failed`.
- **Cover.** The shelf draws the painted cover first and swaps in the cover picture when it loads (`data-sg-cover` is `paint`, then `art`); a failed load keeps the paint.
- **Ending panel.** `stage.showEnding(id)` changes the stage to the picture `ending_<id>` when the shelf lists it; the ending page then sits in the lower part of the stage (`data-sg-art`).
- **Scene fixes.** A beat picture shows no sprites and no hotspots; the `render` step updates the stage, so a variant switched on by a rule shows its picture and sprites at once; the meters reach the stage at start and resume; a person is not drawn twice when a place sprite answers for them (`hit: { kind: 'person', id }`); `stage.artState()` and the flow snapshot report what was drawn, so the browser smoke can see it.
- **The probe's pack** names the pictures, places the sprites and the stands, and points `story.music` at `thema`.

**Warning.** This task edits five CRITICAL symbols (see the step before the edits). The test kit gets two fixes in `scripts/aura-saga-dom-kit.mjs`.

**Files:**
- Test: `scripts/test-aura-saga-dom.mjs`
- Test: `scripts/test-aura-saga-audio.mjs`
- Test: `scripts/test-aura-saga-scene.mjs`
- Test: `scripts/test-aura-saga-schema.mjs`
- Test: `scripts/test-aura-saga-stage.mjs`
- Test: `scripts/test-aura-saga-ui.mjs`
- Test: `scripts/test-aura-saga-flow.mjs`
- Modify: `scripts/aura-saga-dom-kit.mjs` (the fake audio source clears its end timer)
- Modify: `ui/js/desktop/apps/aura-saga/net.js`
- Modify: `ui/js/desktop/apps/aura-saga/art.js`
- Modify: `ui/js/desktop/apps/aura-saga/pack-schema.js`
- Modify: `ui/js/desktop/apps/aura-saga/scene.js`
- Modify: `ui/js/desktop/apps/aura-saga/audio-music.js`
- Modify: `ui/js/desktop/apps/aura-saga/stage-sprites.js`
- Modify: `ui/js/desktop/apps/aura-saga/stage-paint.js`
- Modify: `ui/js/desktop/apps/aura-saga/stage.js`
- Modify: `ui/js/desktop/apps/aura-saga/ui-shelf.js`
- Modify: `ui/js/desktop/apps/aura-saga/ui-page.js`
- Modify: `ui/js/desktop/apps/aura-saga/flow-play.js`
- Modify: `ui/js/desktop/apps/aura-saga/flow.js`
- Modify: `ui/css/desktop-app-aura-saga.css`
- Modify: `ui/3d/aura-saga/v1/probe/places.json`
- Modify: `ui/3d/aura-saga/v1/probe/people.json`
- Modify: `ui/3d/aura-saga/v1/probe/beats.json`
- Modify: `ui/3d/aura-saga/v1/probe/story.json`

- [ ] **Step 1: Write the failing checks**

Seven suites change and the kit gets two fixes: the fake audio source `stop()` clears its natural-end timer, and `FakeAudioContext.close()` clears its sources' timers. The suites check `net.paths.audio` and `net.bytes`, songs in `audio-music`, `musicOf` and a beat picture, the schema rule for `story.music`, `showEnding`, `artState` and `coverPicture`, the ending page's `data-sg-art`, the shelf cover and the flow's `render` step. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/scripts/test-aura-saga-dom.mjs b/scripts/test-aura-saga-dom.mjs
index 3a67f85d1..659043b06 100644
--- a/scripts/test-aura-saga-dom.mjs
+++ b/scripts/test-aura-saga-dom.mjs
@@ -443,4 +443,73 @@ await check('net.paths.api, send and speech: paths, bodies, codes, audio, timeou
     assert.equal(r.error, 'path');
 });
 
+await check('net.paths.audio and net.bytes: names, caps, OggS, timeout, abort', async () => {
+    const { SG, env } = loadApp(['kit', 'net'], { buildVersion: '1.2.3' });
+    const { net } = SG;
+    assert.equal(net.paths.audio('probe', 'audio/thema.ogg'), '/3d/aura-saga/v1/probe/audio/thema.ogg?v=1.2.3');
+    assert.equal(net.paths.audio('probe', 'audio/a_b-1.ogg'), '/3d/aura-saga/v1/probe/audio/a_b-1.ogg?v=1.2.3');
+    for (const file of ['', 'thema.ogg', 'audio/thema.mp3', 'audio/../x.ogg', 'audio/A.ogg', 'audio/.ogg', 'audio/a/b.ogg', '/audio/a.ogg',
+        'audio/' + 'a'.repeat(65) + '.ogg', null, 5]) assert.equal(net.paths.audio('probe', file), '', String(file));
+    for (const story of ['', 'Bad', '../x', null]) assert.equal(net.paths.audio(story, 'audio/thema.ogg'), '', String(story));
+
+    const run = async (p, ms) => {
+        if (ms) env.advance(ms);
+        await env.settle();
+        return p;
+    };
+    const P = '/3d/aura-saga/v1/probe/audio/thema.ogg';
+    const U = net.paths.audio('probe', 'audio/thema.ogg');
+    const OGG = [0x4f, 0x67, 0x67, 0x53, 1, 2, 3];
+    env.route(P, { bytes: OGG, headers: { 'Content-Type': 'text/plain' } });
+    let r = await run(net.bytes(U));
+    assert.deepEqual([r.ok, r.status, r.error], [true, 200, '']);
+    assert.deepEqual(Array.from(new Uint8Array(r.value)), OGG, 'the content type is not checked');
+    const call = env.fetches[env.fetches.length - 1];
+    assert.deepEqual([call.url, call.method, call.opts.credentials], [U, 'GET', 'same-origin']);
+    r = await run(net.bytes(P));
+    assert.equal(r.ok, true, 'a bare path gets the version');
+
+    env.route(P, { bytes: [0x52, 0x49, 0x46, 0x46, 1] });
+    r = await run(net.bytes(U));
+    assert.deepEqual([r.ok, r.error, r.value], [false, 'type', null]);
+    env.route(P, { bytes: [0x4f, 0x67, 0x67] });
+    r = await run(net.bytes(U));
+    assert.equal(r.error, 'type', 'shorter than the magic');
+    env.route(P, { status: 404 });
+    r = await run(net.bytes(U));
+    assert.deepEqual([r.ok, r.error, r.status], [false, 'http', 404]);
+    env.route(P, { bytes: OGG, headers: { 'Content-Length': String(6 * 1024 * 1024 + 1) } });
+    r = await run(net.bytes(U));
+    assert.equal(r.error, 'size', 'cap by header');
+    env.route(P, { bytes: OGG.concat(new Array(6 * 1024 * 1024).fill(0)) });
+    r = await run(net.bytes(U));
+    assert.equal(r.error, 'size', 'cap by buffer');
+    env.route(P, { reject: 'down' });
+    r = await run(net.bytes(U));
+    assert.equal(r.error, 'network');
+    env.route(P, { hang: true });
+    let p = net.bytes(U);
+    env.advance(19999);
+    await env.settle();
+    env.advance(1);
+    r = await p;
+    assert.equal(r.error, 'timeout', 'default timeout 20 s');
+    p = net.bytes(U, { timeoutMs: 500 });
+    r = await run(p, 500);
+    assert.equal(r.error, 'timeout');
+    const ctl = new AbortController();
+    p = net.bytes(U, { signal: ctl.signal });
+    await env.settle();
+    ctl.abort();
+    r = await p;
+    assert.deepEqual([r.ok, r.error], [false, 'abort']);
+    const before = env.fetches.length;
+    for (const bad of ['', null, 'https://evil.test/a.ogg', '//evil.test/a.ogg', '/a/../b.ogg']) {
+        r = await net.bytes(bad);
+        assert.deepEqual([r.ok, r.error], [false, 'path'], String(bad));
+    }
+    assert.equal(env.fetches.length, before);
+    assert.equal(env.pendingTimers(), 0);
+});
+
 summary();
```

```diff
diff --git a/scripts/test-aura-saga-audio.mjs b/scripts/test-aura-saga-audio.mjs
index d7f56920f..5316671df 100644
--- a/scripts/test-aura-saga-audio.mjs
+++ b/scripts/test-aura-saga-audio.mjs
@@ -3,7 +3,7 @@ import assert from 'node:assert/strict';
 import { check, summary } from './aura-saga-test-kit.mjs';
 import { loadApp } from './aura-saga-dom-kit.mjs';
 
-const NEED = ['kit', 'audio-synth', 'audio-music', 'audio-ambience', 'audio'];
+const NEED = ['kit', 'net', 'audio-synth', 'audio-music', 'audio-ambience', 'audio'];
 const j = (v) => JSON.parse(JSON.stringify(v));
 const pack = (extra) => ({
     story: Object.assign({
@@ -352,4 +352,217 @@ await check('every SFX id renders; at most 16 voices', async () => {
     assert.equal(S.voices(ctx), 0);
 });
 
+// ---- songs ----------------------------------------------------------------------------------
+
+const OGG = [0x4f, 0x67, 0x67, 0x53, 0, 2, 0, 0];
+const songPath = (story, name) => '/3d/aura-saga/v1/' + story + '/audio/' + (name || 'thema') + '.ogg';
+const song = (file, fallback) => ({ kind: 'song', id: 'thema', file: file || 'audio/thema.ogg', fallback: fallback || { kind: 'synth', preset: 'calm', mood: 'tense' } });
+
+function songSetup(opts) {
+    const s = setup(Object.assign({ buildVersion: 'v1' }, opts));
+    s.NEED = null;
+    s.audio.music.setStory(pack());
+    s.env.route(songPath('probe'), { bytes: OGG });
+    s.env.route(songPath('probe', 'zwei'), { bytes: OGG });
+    s.env.route(songPath('probe', 'drei'), { bytes: OGG });
+    s.env.route(songPath('other'), { bytes: OGG });
+    s.music = s.audio.music;
+    s.count = (path) => s.env.requests(path).length;
+    s.sources = () => s.env.audio.last().nodesOf('bufferSource').filter((n) => n.loop && n.started && !n.stopped);
+    return s;
+}
+
+await check('song: a looped buffer plays at SONG_LEVEL; the same URL keeps it; synth layers stay out of its way', async () => {
+    const { env, audio, music, count, sources } = songSetup();
+    audio.unlock();
+    assert.deepEqual(j(music.state()), { kind: 'none', id: null, status: 'idle' });
+    music.play(song());
+    assert.deepEqual(j(music.state()), { kind: 'song', id: 'thema', status: 'loading' });
+    await env.elapse(100);
+    assert.deepEqual(j(music.state()), { kind: 'song', id: 'thema', status: 'playing' });
+    const ctx = env.audio.last();
+    const [src] = sources();
+    assert.ok(src && src.loop === true && src.started, 'one looped source');
+    assert.ok(ctx.reaches(src, audio.bus('music')));
+    const gain = ctx.nodes.find((n) => n.kind === 'gain' && ctx.isConnected(src, n));
+    assert.equal(gain.gain.events[0].value, 0);
+    assert.equal(gain.gain.final(), 0.4, 'SONG_LEVEL');
+    const t = gain.gain.last();
+    assert.equal(t.type, 'target');
+    assert.equal(count(songPath('probe')), 1);
+    assert.equal(env.fetches[0].url, songPath('probe') + '?v=v1');
+
+    const nodes = ctx.nodes.length;
+    music.play(song());
+    music.play(song('audio/thema.ogg', { kind: 'synth', preset: 'calm', mood: 'end' }));
+    await env.elapse(20000);
+    assert.equal(count(songPath('probe')), 1, 'same key: no second request');
+    assert.equal(sources().length, 1);
+    assert.ok(ctx.nodes.length === nodes, 'the scheduler makes no notes for a song: ' + (ctx.nodes.length - nodes) + ' new nodes');
+    assert.equal(ctx.nodesOf('oscillator').length, 0);
+    audio.setActive(false);
+    assert.equal(sources().length, 1, 'setActive(false) leaves the song to the suspended context');
+    audio.setActive(true);
+
+    music.stop(500);
+    assert.deepEqual(j(music.state()), { kind: 'none', id: null, status: 'idle' });
+    await env.elapse(2000);
+    assert.equal(sources().length, 0, 'stop stops the source');
+    music.play(song());
+    await env.elapse(100);
+    assert.equal(count(songPath('probe')), 1, 'the decoded buffer is cached');
+    assert.equal(sources().length, 1);
+    audio.dispose();
+    assert.equal(sources().length, 0, 'dispose stops the source');
+});
+
+await check('song: a wish before the unlock starts on ready; a synth cue crossfades into a song', async () => {
+    const { env, audio, music, sources } = songSetup();
+    music.play(song());
+    assert.equal(env.fetches.length, 0, 'nothing before the unlock');
+    assert.equal(music.state().status, 'idle');
+    audio.unlock();
+    await env.elapse(100);
+    assert.equal(music.state().status, 'playing');
+    assert.equal(sources().length, 1);
+    music.play(calmCue);
+    await env.elapse(4000);
+    assert.deepEqual(j(music.state()), { kind: 'synth', id: 'calm', status: 'playing' });
+    assert.equal(sources().length, 0, 'the song retired');
+    assert.ok(env.audio.last().nodesOf('oscillator').length > 0, 'the scheduler runs for the synth layer again');
+    // the song replaces a playing synth layer only once it is decoded
+    env.audio.decode.delay = 3000;
+    music.play(song('audio/zwei.ogg'));
+    assert.equal(music.state().status, 'loading');
+    await env.elapse(1000);
+    assert.equal(env.audio.last().liveSources().filter((s) => s.kind === 'oscillator').length > 0, true, 'the previous layer keeps playing while loading');
+    await env.elapse(3000);
+    assert.equal(music.state().status, 'playing');
+    assert.equal(sources().length, 1);
+});
+
+await check('song: a failed load or decode plays the fallback and is remembered; abort is not', async () => {
+    const { SG, env, audio, music, count } = songSetup();
+    audio.unlock();
+    env.route(songPath('probe'), { status: 404 });
+    music.play(song());
+    await env.elapse(200);
+    assert.deepEqual(j(music.state()), { kind: 'song', id: 'thema', status: 'failed' });
+    await env.elapse(4000);
+    assert.ok(env.audio.last().nodesOf('oscillator').length > 0, 'the fallback synth mood plays');
+    music.play(calmCue);
+    music.play(song());
+    await env.elapse(200);
+    assert.equal(count(songPath('probe')), 1, 'the failure is remembered by URL: no new request');
+    assert.equal(music.state().status, 'failed');
+
+    // not an Ogg file, and an undecodable one
+    env.route(songPath('probe', 'zwei'), { bytes: [1, 2, 3, 4, 5] });
+    music.play(song('audio/zwei.ogg'));
+    await env.elapse(200);
+    assert.equal(music.state().status, 'failed');
+    env.audio.decode.fail = true;
+    music.play(song('audio/drei.ogg'));
+    await env.elapse(200);
+    assert.equal(music.state().status, 'failed');
+    env.audio.decode.fail = false;
+    music.play(song('audio/drei.ogg'));
+    await env.elapse(200);
+    assert.equal(count(songPath('probe', 'drei')), 1);
+    assert.equal(music.state().status, 'failed', 'a decode failure is remembered too');
+
+    // an empty URL (a file name the path builder refuses) is a failure without a request
+    const before = env.fetches.length;
+    music.play(song('audio/../x.ogg'));
+    assert.equal(music.state().status, 'failed');
+    assert.equal(env.fetches.length, before);
+
+    // an abort says nothing about the file
+    const real = SG.net.bytes;
+    let calls = 0;
+    SG.net.bytes = (url, o) => { calls += 1; return Promise.resolve({ ok: false, value: null, status: 0, error: 'abort' }); };
+    music.play(song('audio/zwei.ogg').file === '' ? song() : { kind: 'song', id: 'a', file: 'audio/abgebrochen.ogg', fallback: calmCue });
+    await env.elapse(200);
+    assert.notEqual(music.state().status, 'failed');
+    music.play(calmCue);
+    music.play({ kind: 'song', id: 'a', file: 'audio/abgebrochen.ogg', fallback: calmCue });
+    await env.elapse(200);
+    assert.equal(calls, 2, 'asked again');
+    SG.net.bytes = real;
+});
+
+await check('song: a newer play and a stop during the load win', async () => {
+    const { env, audio, music, sources, count } = songSetup();
+    audio.unlock();
+    env.audio.decode.delay = 2000;
+    music.play(song());
+    await env.elapse(500);
+    music.play(song('audio/zwei.ogg'));
+    await env.settle();
+    await env.elapse(3000);
+    assert.equal(sources().length, 1, 'only the newer song plays');
+    assert.deepEqual(j(music.state()), { kind: 'song', id: 'thema', status: 'playing' });
+    assert.equal(count(songPath('probe')), 1);
+    assert.equal(sources()[0].buffer, env.audio.last().nodesOf('bufferSource').filter((n) => n.loop)[0].buffer);
+    assert.equal(env.audio.last().nodesOf('bufferSource').filter((n) => n.loop).length, 1, 'the older load started nothing');
+
+    music.play(song('audio/drei.ogg'));
+    await env.settle();
+    await env.elapse(500);
+    music.stop();
+    await env.elapse(5000);
+    assert.equal(env.audio.last().nodesOf('bufferSource').filter((n) => n.loop).length, 1, 'a stop during the load starts nothing');
+    assert.deepEqual(j(music.state()), { kind: 'none', id: null, status: 'idle' });
+    // the load that ended is cached: playing it again needs no request
+    music.play(song('audio/drei.ogg'));
+    await env.elapse(100);
+    assert.equal(count(songPath('probe', 'drei')), 1);
+
+    // dispose during a load: nothing starts afterwards
+    const d = songSetup();
+    d.audio.unlock();
+    d.env.audio.decode.delay = 2000;
+    d.music.play(song());
+    await d.env.settle();
+    await d.env.elapse(500);
+    d.audio.dispose();
+    await d.env.elapse(3000);
+    assert.equal(d.env.audio.last().nodesOf('bufferSource').filter((n) => n.loop).length, 0);
+});
+
+await check('song: the cache is keyed by URL and holds two; a buffer over MAX_SONG_S is refused', async () => {
+    const { env, audio, music, count } = songSetup();
+    audio.unlock();
+    // two stories with the same file name are two entries
+    music.play(song());
+    await env.elapse(100);
+    music.setStory(pack({ id: 'other' }));
+    music.play(song());
+    await env.elapse(100);
+    assert.equal(count(songPath('probe')) + count(songPath('other')), 2);
+    music.play(song('audio/zwei.ogg'));
+    await env.elapse(100);
+    // the oldest (probe thema) was dropped: it is fetched again, the newest stay cached
+    music.setStory(pack({ id: 'probe' }));
+    music.play(song('audio/zwei.ogg'));
+    await env.elapse(100);
+    assert.equal(count(songPath('probe', 'zwei')), 1, 'a cached entry is not fetched again');
+    music.play(song());
+    await env.elapse(100);
+    assert.equal(count(songPath('probe')), 2, 'the oldest entry was dropped');
+    assert.equal(music.state().status, 'playing');
+
+    env.audio.decode.duration = 240;
+    music.play(song('audio/drei.ogg'));
+    await env.elapse(100);
+    assert.equal(music.state().status, 'playing', '240 s is allowed');
+    env.audio.decode.duration = 240.5;
+    env.route(songPath('probe', 'vier'), { bytes: OGG });
+    music.play(song('audio/vier.ogg'));
+    await env.elapse(100);
+    assert.equal(music.state().status, 'failed', 'over 240 s is refused');
+    await env.elapse(4000);
+    assert.ok(env.audio.last().nodesOf('oscillator').length > 0, 'the fallback synth mood plays instead');
+});
+
 summary();
```

```diff
diff --git a/scripts/test-aura-saga-scene.mjs b/scripts/test-aura-saga-scene.mjs
index 71862578d..9ac7031c2 100644
--- a/scripts/test-aura-saga-scene.mjs
+++ b/scripts/test-aura-saga-scene.mjs
@@ -30,7 +30,7 @@ await check('describe merges place, variant, sticky', () => {
     assert.equal(d0.place, 'steg');
     assert.equal(d0.title, 'saga.probe.place.steg.name');
     assert.equal(d0.seed, 'place:steg:');
-    assert.equal(d0.image, null);
+    assert.equal(d0.image, 'steg');
     same(d0.fx.map((f) => [f.id, f.type, f.pass]), [['dunst', 'fog', 'back']]);
     assert.equal(d0.ambience, 'wasser');
     assert.equal(d0.grade, null);
@@ -43,7 +43,9 @@ await check('describe merges place, variant, sticky', () => {
     same(SG.scene.describe(pack, start.state, sticky).fx.map((f) => f.id), ['dunst', 'staub']);
     assert.equal(SG.scene.describe(pack, at('haus'), sticky).grade, 'candle');
     // The variant of the flooded shore has its own seed and replaces nothing it does not carry.
-    const flut = SG.scene.describe(pack, at('ufer', { meters: Object.assign({}, start.state.meters, { tide: 2 }) }), none());
+    // The probe draws its water level into the pictures; the pegel effect is covered on a copy of the pack.
+    const tidal = build((f) => { f.places.ufer.fx.push('pegel'); });
+    const flut = SG.scene.describe(tidal, at('ufer', { meters: Object.assign({}, start.state.meters, { tide: 2 }) }), none());
     assert.equal(flut.variant, 'flut');
     assert.equal(flut.seed, 'place:ufer:flut');
     same(flut.fx.map((f) => f.id), ['dunst', 'pegel']);
@@ -51,6 +53,8 @@ await check('describe merges place, variant, sticky', () => {
     const rich = build((f) => {
         const ufer = f.places.ufer;
         ufer.image = 'plate';
+        delete ufer.sprites; // the probe's boat would be a second sprite here
+        delete f.places.steg.stand; // this check is about the automatic x of a person without a stand
         ufer.hotspots = [{ kind: 'thing', id: 'fluss', rect: [0.1, 0.2, 0.3, 0.4] }, { kind: 'exit', id: 'up', rect: [0, 0, 1, 1] },
             { kind: 'thing', id: 'ruder', rect: [0, 0, 1, 1] }, { kind: 'person', id: 'kind', rect: [0.5, 0.5, 0.2, 7] }];
         ufer.stand = { kind: { x: 0.4, y: 0.9 } };
@@ -77,6 +81,42 @@ await check('describe merges place, variant, sticky', () => {
     same([wet.fx.length, wet.ambience, wet.grade], [0, 'wind', 'night']);
     const steg = SG.scene.describe(rich, start.state, none());
     same(steg.sprites.map((s) => [s.sheet, s.x]), [['fm_sheet', 0.3]]);
+    // A beat picture is another place: no sprites and no hotspots of the current one.
+    const beat = SG.scene.describe(rich, at('ufer'), { grade: null, music: null, fx: [], sprites: ['geist'] }, { beatImage: 'szene' });
+    same([beat.image, beat.sprites, beat.hotspots], ['szene', [], []]);
+    assert.ok(SG.scene.describe(rich, start.state, none()).sprites.length > 0, 'the same place has sprites without the picture');
+});
+
+await check('a variant sprite that answers for a person replaces the automatic one', () => {
+    const tide = (n) => at('ufer', { meters: Object.assign({}, start.state.meters, { tide: n }) });
+    const flood = SG.scene.describe(pack, tide(2), none()).sprites;
+    const answers = flood.filter((s) => s.hit && s.hit.kind === 'person' && s.hit.id === 'kind');
+    assert.equal(answers.length, 1);
+    assert.equal(answers[0].sheet, 'kind_flut');
+    same([answers[0].x, answers[0].y], [0.47, 0.825]);
+    assert.equal(flood.some((s) => s.key === 'person:kind'), false);
+    const dry = SG.scene.describe(pack, tide(0), none()).sprites.filter((s) => s.key === 'person:kind');
+    assert.equal(dry.length, 1);
+    assert.equal(dry[0].sheet, 'kind');
+    same([dry[0].x, dry[0].y], [0.3, 0.9]);
+});
+
+await check('musicOf: a cue in story.music is a song with its synth mood as fallback', () => {
+    const songs = build((f) => { f.story.music = { thema: 'audio/thema.ogg', tense: 'audio/angst.ogg' }; });
+    // the schema refuses bad files, so the runtime check is exercised on a pack changed after the build
+    const loose = { story: { synth: 'calm', music: { thema: 'audio/thema.ogg', bad: 'audio/x.mp3', evil: '../a.ogg' } } };
+    const music = (id, p) => SG.scene.musicOf(p || songs, Object.assign(none(), { music: id }));
+    same(music('thema'), { kind: 'song', id: 'thema', file: 'audio/thema.ogg', fallback: { kind: 'synth', preset: 'calm', mood: 'calm' } });
+    same(music('tense'), { kind: 'song', id: 'tense', file: 'audio/angst.ogg', fallback: { kind: 'synth', preset: 'calm', mood: 'tense' } });
+    same(music('bad', loose), { kind: 'synth', preset: 'calm', mood: 'calm' });
+    same(music('evil', loose), { kind: 'synth', preset: 'calm', mood: 'calm' });
+    same(music('end'), { kind: 'synth', preset: 'calm', mood: 'end' });
+    same(music('none'), { kind: 'none' });
+    same(music('constructor'), { kind: 'synth', preset: 'calm', mood: 'calm' });
+    // each song desc carries its own copy of the fallback
+    assert.notEqual(music('thema').fallback, music('thema').fallback);
+    same(SG.scene.describe(songs, start.state, Object.assign(none(), { music: 'thema' })).music.kind, 'song');
+    same(music('thema', build((f) => { delete f.story.music; })), { kind: 'synth', preset: 'calm', mood: 'calm' }); // a pack without songs
 });
 
 await check('fx ids resolve to defs or built-ins, unknown dropped, limits applied', () => {
@@ -92,7 +132,7 @@ await check('fx ids resolve to defs or built-ins, unknown dropped, limits applie
     assert.equal(fx[1].params.alpha, 0.8);
     assert.equal(fx[1].pass, 'front');
     assert.equal(fx[0].params.maxParticles, 400);
-    const pegel = SG.scene.describe(pack, at('ufer'), none()).fx.filter((f) => f.id === 'pegel')[0];
+    const pegel = SG.scene.describe(build((f) => { f.places.ufer.fx.push('pegel'); }), at('ufer'), none()).fx.filter((f) => f.id === 'pegel')[0];
     same(pegel.params.levels, [0.88, 0.82, 0.74, 0.66]);
     assert.equal(pegel.params.meter, 'tide');
     const many = build((f) => { f.places.steg.fx = Object.keys(SG.scene.FX_TYPES); });
@@ -264,7 +304,8 @@ await check('pacing stops at choices, window, ending; ending last', () => {
     const both = plan([choices, { t: 'ending', id: 'nacht' }]);
     same(stepKinds(both), ['pause', 'ending']);
     // Pauses between the lines of one beat grow with the words and a speaker change adds 200 ms.
-    const two = plan([txt(key('beat', 'prolog', 1)), txt(key('beat', 'prolog', 2))]);
+    // prolog now carries a picture: its stageImage step is not part of the pacing under test
+    const two = plan([txt(key('beat', 'prolog', 1)), txt(key('beat', 'prolog', 2))]).filter((s) => s.s !== 'stageImage');
     const words = two[0].words;
     same([two[1].s, two[1].ms], ['pause', Math.min(1200, 350 + 15 * words)]);
     const talk = plan([txt(key('greet', 'faehrmann', 'default'), 'faehrmann'), txt(key('topic', 'faehrmann', 'fahrt', 1), 'kind')]);
@@ -292,7 +333,9 @@ await check('pacing beat image override, also for a beat without lines', () => {
     // The picture decides the scene: beatImage overrides the place picture.
     assert.equal(SG.scene.describe(shown, start.state, none(), { beatImage: 'prolog_bild' }).image, 'prolog_bild');
     // A beat without a picture inserts nothing.
-    assert.equal(stepKinds(plan(start.events)).indexOf('stageImage'), -1);
+    const bare = build((f) => { delete f.beats.prolog.scene; });
+    const bareSteps = SG.pacing.plan(bare, lang, SG.engine.start(bare, 'seed').events, { command: null, reduced: false, prevChapter: null });
+    assert.equal(stepKinds(bareSteps).indexOf('stageImage'), -1);
 });
 
 await check('interlude fallback lines and option keys; null without fallback', () => {
```

```diff
diff --git a/scripts/test-aura-saga-schema.mjs b/scripts/test-aura-saga-schema.mjs
index 5595e4037..cdf0878a7 100644
--- a/scripts/test-aura-saga-schema.mjs
+++ b/scripts/test-aura-saga-schema.mjs
@@ -80,6 +80,25 @@ await check('valid pack has no errors', () => {
     assert.deepEqual(j(SG.packSchema.check(validPack())), []);
 });
 
+await check('story.music: an object of up to 16 cue ids with audio/<name>.ogg files', () => {
+    const errorsOf = (music) => {
+        const files = validPack();
+        files.story.music = music;
+        return j(SG.packSchema.check(files));
+    };
+    assert.deepEqual(errorsOf({ thema: 'audio/thema.ogg', other_1: 'audio/a-b_c.ogg' }), []);
+    assert.deepEqual(errorsOf({}), []);
+    const has = (errors, fragment) => errors.some((e) => e.startsWith('story.json: ') && e.includes(fragment));
+    assert.ok(has(errorsOf([]), 'music: must be an object'));
+    for (const bad of ['thema.ogg', 'audio/thema.mp3', 'audio/../a.ogg', 'audio/A.ogg', 'audio/a/b.ogg', 'https://x.test/a.ogg', 5, null]) {
+        assert.ok(has(errorsOf({ thema: bad }), 'music.thema: must be a file like audio/name.ogg'), String(bad));
+    }
+    assert.ok(has(errorsOf({ 'Bad-Id': 'audio/a.ogg' }), 'invalid cue id "Bad-Id"'));
+    const many = {};
+    for (let i = 0; i < 17; i++) many['s' + i] = 'audio/s' + i + '.ogg';
+    assert.ok(has(errorsOf(many), 'at most 16'));
+});
+
 await check('exports file and node lists', () => {
     assert.deepEqual(j(SG.packSchema.FILES), ['story', 'places', 'things', 'people', 'dialogue', 'beats', 'rules', 'windows', 'ai']);
     assert.equal(SG.packSchema.CONDITIONS.length, 16);
```

```diff
diff --git a/scripts/test-aura-saga-stage.mjs b/scripts/test-aura-saga-stage.mjs
index 9c235f0d3..e2a2bed51 100644
--- a/scripts/test-aura-saga-stage.mjs
+++ b/scripts/test-aura-saga-stage.mjs
@@ -473,4 +473,74 @@ await check('art requests only listed files', async () => {
     assert.deepEqual(pic.env.images.requests.map((u) => u.split('?')[0].slice(ART.length)).sort(), ['steg.webp', 'weg.webp']);
 });
 
+await check('showEnding swaps to the panel picture; artState and sprite ids; coverPicture', async () => {
+    // without a listed panel nothing changes
+    const none = setup({ assets: { art: ['steg'], atlas: false } });
+    none.stage.show(none.scene({ image: 'steg' }), { fadeMs: 0 });
+    assert.equal(none.stage.showEnding('gut'), false);
+    assert.equal(none.stage.artState().picture, 'steg');
+    // the stand-in art of a stage made without an art object
+    const bare = SG_bare();
+    assert.equal(bare.showEnding('gut'), false);
+    function SG_bare() {
+        const t = setup();
+        const s = t.SG.stage.create(t.host, t.session);
+        s.show(t.scene(), { fadeMs: 0 });
+        return s;
+    }
+
+    const t = setup({ assets: { art: ['steg', 'guide', 'ending_gut', 'ending_boese'], atlas: true } });
+    const { env, SG, scene, stage } = t;
+    env.json(ART + 'atlas.json', ATLAS);
+    for (const f of ['steg', 'ending_gut']) env.images.set(ART + f + '.webp', { w: 1600, h: 900 });
+    env.images.set(ART + 'guide.webp', { w: 128, h: 64 });
+    env.images.set(ART + 'ending_boese.webp', { error: true });
+    const sprite = { key: 'p0', sheet: 'guide', clip: null, x: 0.5, y: 0.9, layer: 1, scale: 1, flip: false, h: null, hit: null };
+    stage.show(scene({ image: 'steg', sprites: [sprite], hotspots: [{ kind: 'thing', id: 'fluss', rect: [0.1, 0.5, 0.2, 0.2] }] }), { fadeMs: 0 });
+    await env.settle();
+    env.frames(3);
+    let st = plain(stage.artState());
+    assert.deepEqual(st, { picture: 'steg', pictureDrawn: true, sheets: ['guide'], drawn: ['guide'] });
+
+    // a failed picture keeps the scene (true is still returned at once)
+    assert.equal(stage.showEnding('boese'), true);
+    await env.settle();
+    env.advance(2000);
+    assert.equal(stage.artState().picture, 'steg');
+
+    assert.equal(stage.showEnding('gut'), true, 'listed: true at once');
+    assert.equal(stage.artState().picture, 'steg', 'the scene changes only after the load');
+    await env.settle();
+    env.advance(2000);
+    st = plain(stage.artState());
+    assert.equal(st.picture, 'ending_gut');
+    assert.equal(st.pictureDrawn, true, 'the picture is there at the first frame, not the plate');
+    assert.deepEqual(st.drawn, [], 'no sprites on the panel picture');
+    // no hotspots: a click on the old hotspot reports nothing
+    const seen = [];
+    stage.onHit((h) => seen.push(h));
+    env.fire(stage.canvas, 'click', { clientX: 128, clientY: 216, button: 0 });
+    assert.equal(seen.length, 0);
+
+    // a stage disposed during the load keeps nothing
+    const late = setup({ assets: { art: ['steg', 'ending_gut'], atlas: false } });
+    late.env.images.set(ART + 'ending_gut.webp', { w: 1600, h: 900, delay: 50 });
+    late.stage.show(late.scene({ image: 'steg' }), { fadeMs: 0 });
+    assert.equal(late.stage.showEnding('gut'), true);
+    late.stage.dispose();
+    await late.env.settle();
+    late.env.advance(2000);
+
+    // the cover picture: cover-fit over the whole canvas, then the frame line
+    const cv = SG.kit.canvas(320, 180);
+    const g = cv.getContext('2d');
+    SG.stagePaint.coverPicture(cv, { naturalWidth: 1600, naturalHeight: 900 }, scene().look);
+    assert.equal(g.images.length, 1);
+    assert.deepEqual(plain(g.images[0].slice(1)), [0, 0, 320, 180], 'a 16:9 picture fits exactly');
+    assert.ok(g.ofOp('strokeRect').length >= 1, 'the frame line');
+    const sq = SG.kit.canvas(320, 180).getContext('2d');
+    SG.stagePaint.coverPicture(sq.canvas, { naturalWidth: 900, naturalHeight: 900 }, scene().look);
+    assert.deepEqual(plain(sq.images[0].slice(1)), [0, -70, 320, 320], 'a square picture is cropped to fill');
+});
+
 summary();
```

```diff
diff --git a/scripts/test-aura-saga-ui.mjs b/scripts/test-aura-saga-ui.mjs
index 0283259c7..e2687302b 100644
--- a/scripts/test-aura-saga-ui.mjs
+++ b/scripts/test-aura-saga-ui.mjs
@@ -521,6 +521,13 @@ await check('page numbers and keys pick', () => {
     assert.equal(env.document.activeElement, ends[1], 'default is back to the shelf');
     env.pressKey(null, 'ArrowLeft');
     assert.equal(env.document.activeElement, ends[0]);
+    assert.equal(page.el.hasAttribute('data-sg-art'), false, 'no panel picture, the full page');
+    page.ending({ title: 'Ankunft', lines: ['Das Boot legt an.'], found: 1, total: 3, isNew: false, art: true });
+    assert.equal(page.el.getAttribute('data-sg-art'), '1', 'the ending page carries data-sg-art');
+    page.choices([{ id: 'a', label: 'Weiter' }], { kind: 'beat' });
+    assert.equal(page.el.hasAttribute('data-sg-art'), false, 'the next page drops it');
+    page.ending({ title: 'Ankunft', lines: [], found: 0, total: 0, art: false });
+    assert.equal(page.el.hasAttribute('data-sg-art'), false);
     page.dispose();
 });
 
```

```diff
diff --git a/scripts/test-aura-saga-flow.mjs b/scripts/test-aura-saga-flow.mjs
index 8270d8873..8d3a66dc8 100644
--- a/scripts/test-aura-saga-flow.mjs
+++ b/scripts/test-aura-saga-flow.mjs
@@ -110,6 +110,31 @@ await check('boot shows probe in dev interim', async () => {
     ctx.app.dispose('w1');
 });
 
+await check('shelf cover: paint first, art once loaded, paint on a failure', async () => {
+    const shelfWith = (art) => Object.assign({}, SHELF, { stories: SHELF.stories.map((e) => (e.id === 'probe' ? Object.assign({}, e, { art, atlas: false }) : e)) });
+    const coverUrl = '/3d/aura-saga/v1/probe/art/cover.webp';
+    const good = setup();
+    good.env.json('/3d/aura-saga/v1/shelf.json', shelfWith(['cover']));
+    good.env.images.set(coverUrl, { w: 1600, h: 900 });
+    await open(good);
+    assert.equal(good.env.byData(rootOf(good), 'story', 'probe').getAttribute('data-sg-cover'), 'art');
+    const canvas = good.env.find(good.env.byData(rootOf(good), 'story', 'probe'), 'sg-cover-art');
+    assert.ok(canvas.getContext('2d').images.some((a) => a[0] && a[0].naturalWidth === 1600), 'the picture is drawn on the cover');
+    good.app.dispose('w1');
+    const bad = setup();
+    bad.env.json('/3d/aura-saga/v1/shelf.json', shelfWith(['cover']));
+    bad.env.images.set(coverUrl, { error: true });
+    await open(bad);
+    assert.equal(bad.env.byData(rootOf(bad), 'story', 'probe').getAttribute('data-sg-cover'), 'paint');
+    bad.app.dispose('w1');
+    const none = setup();
+    none.env.json('/3d/aura-saga/v1/shelf.json', shelfWith([]));
+    await open(none);
+    assert.equal(none.env.byData(rootOf(none), 'story', 'probe').getAttribute('data-sg-cover'), 'paint', 'no cover listed: no request');
+    assert.equal(none.env.images.requests.length, 0);
+    none.app.dispose('w1');
+});
+
 await check('begin plays prolog then explore with offers', async () => {
     const ctx = setup();
     await open(ctx);
@@ -144,7 +169,9 @@ await check('begin plays prolog then explore with offers', async () => {
     assert.ok(ctx.env.byData(root, 'dir', 'n'), 'the compass has an exit north');
     assert.ok(ctx.env.byData(root, 'meter', 'watches'), 'the HUD shows the watches');
     const s = snap(ctx);
-    assert.deepEqual(Object.keys(s).sort(), ['frames', 'meterIds', 'mode', 'placeId', 'queueBusy', 'saveStatus', 'screen', 'storyId', 'turns'].sort());
+    assert.deepEqual(Object.keys(s).sort(), ['art', 'frames', 'meterIds', 'mode', 'music', 'placeId', 'queueBusy', 'saveStatus', 'screen', 'storyId', 'turns'].sort());
+    assert.deepEqual(Object.keys(s.art).sort(), ['drawn', 'picture', 'pictureDrawn', 'sheets']);
+    assert.deepEqual(Object.keys(s.music).sort(), ['id', 'kind', 'status']);
     assert.equal(s.mode, 'explore');
     assert.equal(s.placeId, 'steg');
     assert.deepEqual(plain(s.meterIds), ['watches', 'tide', 'helfer']);
@@ -211,6 +238,47 @@ await check('typed walkthrough to ueberfahrt', async () => {
     ctx.app.dispose('w1');
 });
 
+// Records what the play flow tells the stage: meters first (start and resume), updates at every render step.
+function spyStage(ctx) {
+    const log = [];
+    const make = ctx.SG.stage.create;
+    ctx.SG.stage.create = (...a) => {
+        const st = make(...a);
+        const setMeter = st.setMeter;
+        const update = st.update;
+        const show = st.show;
+        st.setMeter = (id, v) => { log.push('meter:' + id + '=' + v); return setMeter(id, v); };
+        st.update = (scene) => { log.push('update:' + scene.place); return update(scene); };
+        st.show = (scene, o) => { log.push('show:' + scene.place); return show(scene, o); };
+        return st;
+    };
+    return log;
+}
+
+await check('meters reach the stage at start and resume; render steps update the stage', async () => {
+    const ctx = setup();
+    const log = spyStage(ctx);
+    await begin(ctx);
+    const first = log.findIndex((e) => !e.startsWith('meter:'));
+    assert.ok(first >= 3, 'every meter is fed before the first show or update: ' + log.slice(0, 6).join(','));
+    assert.deepEqual(log.slice(0, 3).map((e) => e.split(':')[1].split('=')[0]).sort(), ['helfer', 'tide', 'watches']);
+    await say(ctx, 'gehe zu Fährhaus');
+    assert.equal(log.filter((e) => e === 'update:haus').length > 0, true, 'the render step updates the stage with the new place');
+    await say(ctx, 'Warten');
+    ctx.env.advance(3000);
+    await ctx.env.settle(4);
+    ctx.app.dispose('w1');
+    ctx.host.replaceChildren();
+    log.length = 0;
+    await open(ctx);
+    const resume = ctx.env.byData(rootOf(ctx), 'act', 'resume');
+    assert.ok(resume, 'the autosave offers Resume');
+    ctx.env.click(resume);
+    await ctx.env.settle();
+    assert.ok(log.length >= 3 && log.slice(0, 3).every((e) => e.startsWith('meter:')), 'resume feeds the meters first: ' + log.slice(0, 5).join(','));
+    ctx.app.dispose('w1');
+});
+
 await check('begegnung plays a fallback and applies mut', async () => {
     const ctx = setup();
     await begin(ctx);
@@ -561,12 +629,10 @@ await check('dispose stops loop, audio and timers', async () => {
     assert.ok(snap(ctx).frames > 0, 'the stage drew frames');
     ctx.app.dispose('w1');
     assert.ok(audio.calls.includes('close'), 'the audio context is closed');
-    // The fake audio sources keep their scheduled "ended" callbacks after stop(); they die out on their own.
-    assert.ok(ctx.env.pendingTimers() <= 4, 'only the fake source end callbacks are left');
+    assert.equal(ctx.env.pendingTimers(), 0, 'no timer is pending right after the dispose');
     assert.equal(ctx.env.pendingFrames(), 0, 'no frame is requested');
     assert.equal(snap(ctx), null);
     assert.equal(ctx.env.find(ctx.host, 'sg-app'), null);
-    ctx.env.advance(5000);
     await ctx.env.settle();
     assert.equal(ctx.env.pendingTimers(), 0);
 });
```

```diff
diff --git a/scripts/aura-saga-dom-kit.mjs b/scripts/aura-saga-dom-kit.mjs
index 382f82196..4838ec206 100644
--- a/scripts/aura-saga-dom-kit.mjs
+++ b/scripts/aura-saga-dom-kit.mjs
@@ -1142,7 +1142,12 @@ export function createEnv(opts = {}) {
         }
         _schedule(atSeconds) {
             const delay = Math.max(0, (atSeconds - this.context.currentTime) * 1000);
-            setTimer(() => this._end(), delay, false);
+            if (this._timer !== undefined) clearTimer(this._timer);
+            this._timer = setTimer(() => this._end(), delay, false);
+        }
+        _clearTimer() {
+            if (this._timer !== undefined) clearTimer(this._timer);
+            this._timer = undefined;
         }
         start(when = 0, offset = 0, duration) {
             if (this.started) throw domError('InvalidStateError', 'start called twice');
@@ -1186,7 +1191,12 @@ export function createEnv(opts = {}) {
         }
         resume() { this.calls.push('resume'); if (this.state === 'closed') return Promise.reject(domError('InvalidStateError')); this._set('running'); return Promise.resolve(); }
         suspend() { this.calls.push('suspend'); if (this.state === 'closed') return Promise.reject(domError('InvalidStateError')); this._set('suspended'); return Promise.resolve(); }
-        close() { this.calls.push('close'); this._set('closed'); return Promise.resolve(); }
+        close() {
+            this.calls.push('close');
+            this.nodes.forEach((n) => { if (typeof n._clearTimer === 'function') n._clearTimer(); });
+            this._set('closed');
+            return Promise.resolve();
+        }
         decodeAudioData(data) {
             const cfg = env.audio.decode;
             const size = data && typeof data.byteLength === 'number' ? data.byteLength : 0;
```

- [ ] **Step 2: Run the seven suites and see each one fail**

Each suite fails on its first new check, because the code and the pack do not know the new things yet.

Run: `node scripts/test-aura-saga-dom.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL net.paths.audio and net.bytes: names, caps, OggS, timeout, abort`

Run: `node scripts/test-aura-saga-audio.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL song: a looped buffer plays at SONG_LEVEL; the same URL keeps it; synth layers stay out of its way`

Run: `node scripts/test-aura-saga-scene.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL describe merges place, variant, sticky`

Run: `node scripts/test-aura-saga-schema.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL story.music: an object of up to 16 cue ids with audio/<name>.ogg files`

Run: `node scripts/test-aura-saga-stage.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL showEnding swaps to the panel picture; artState and sprite ids; coverPicture`

Run: `node scripts/test-aura-saga-ui.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL page numbers and keys pick`

Run: `node scripts/test-aura-saga-flow.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL shelf cover: paint first, art once loaded, paint on a failure`

- [ ] **Step 3: Check the blast radius before you edit**

The root `CLAUDE.md` asks for a GitNexus impact check before an existing function is edited. Five symbols this task edits are CRITICAL; the plan's overview (section 3) has the table. Read it before you call them dangerous: the AuraSaga modules are classic scripts that hang their functions on one namespace object, and the index matches common names such as `describe` and `draw` across the whole repository. Three of the five results are marked `partial`. A text search over `ui/js/desktop/apps/aura-saga/` and `scripts/` finds the real callers.

| Symbol | File | Risk | Real callers (text search) | What this task does to it |
|---|---|---|---|---|
| `spritesOf` | `scene.js` | **CRITICAL** | `scene.describe`, `flow-play.js` | One more condition in the test that skips a person's automatic sprite. |
| `musicOf` | `scene.js` | **CRITICAL** (partial) | `scene.describe`, `flow-play.js` | Returns a song description when `story.music` names the cue; the synth description stays the fallback. |
| `describe` | `scene.js` | **CRITICAL** (partial) | `flow-play.js`, the suites | A beat picture gives empty `sprites` and `hotspots`. |
| `draw` | `stage-sprites.js` | **CRITICAL** (partial) | `stage.js` | Returns the list of sheet ids it drew; it draws nothing differently. |
| `showEnding` | `flow-play.js` | **CRITICAL** | the end of a beat in `flow-play.js` | Passes `art: stage.showEnding(id)` to the ending page. |

Every change keeps the old shape of what a caller receives: an extra field, or an extra return value that no old caller reads. If a check reports a higher risk than this, or a diff of these steps does not apply and you would have to rearrange a function to make room, stop and report before you change anything.

Run the check again before you edit (`impact` with `target` set to the symbol and `direction: "upstream"`). If a result is now higher than the table says, stop and report it before you change anything. An UNKNOWN result is not an all-clear: repeat the text search.


- [ ] **Step 4: Read songs and name pictures: `net.js` and `art.js`**

Text search: `SG.net` is used by `art.js`, `ai-client.js`, `narrator.js` and the suites; the change adds two members and keeps the others. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/net.js b/ui/js/desktop/apps/aura-saga/net.js
index 89bed0fd0..bb76744a5 100644
--- a/ui/js/desktop/apps/aura-saga/net.js
+++ b/ui/js/desktop/apps/aura-saga/net.js
@@ -10,9 +10,11 @@
     const VERSION_RE = /^[A-Za-z0-9._-]{1,128}$/;
     const NAME_RE = /^[a-z0-9_-]{1,64}$/;
     const WEBP_RE = /^[a-z0-9_-]{1,64}\.webp$/;
+    const AUDIO_FILE_RE = /^audio\/[a-z0-9_-]{1,64}\.ogg$/;
+    const MAX_SONG_BYTES = 6 * 1024 * 1024;
     const SAFE_PATH_RE = /^\/[A-Za-z0-9._\/-]*$/;
     const MAX_IMAGE_SIDE = 4096;
-    const DEFAULTS = { maxChars: 1048576, jsonMs: 8000, imageMs: 15000 };
+    const DEFAULTS = { maxChars: 1048576, jsonMs: 8000, imageMs: 15000, bytesMs: 20000 };
 
     function version() {
         const v = root.BUILD_VERSION;
@@ -94,6 +96,9 @@
         art: function (story, file) {
             const f = artFile(file);
             return isStoryId(story) && f ? url(BASE + story + '/art/' + f) : '';
+        },
+        audio: function (story, file) {
+            return isStoryId(story) && typeof file === 'string' && AUDIO_FILE_RE.test(file) ? url(BASE + story + '/' + file) : '';
         }
     };
 
@@ -339,5 +344,50 @@
         });
     }
 
-    SG.net = { url: url, paths: paths, json: json, send: send, speech: speech, image: image };
+    // Song bytes of a versioned path. The content type is not checked (the asset server's MIME table varies); the
+    // file must start with "OggS".
+    function bytes(target, opts) {
+        const o = opts || {};
+        const timeoutMs = positive(o.timeoutMs, DEFAULTS.bytesMs);
+        const href = typeof target === 'string' ? url(target) : '';
+        if (!href) return Promise.resolve(fail('path'));
+        let controller = null;
+        return guarded(o, timeoutMs, function (finish) {
+            if (typeof AbortController === 'function') controller = new AbortController();
+            fetch(href, {
+                method: 'GET',
+                credentials: 'same-origin',
+                signal: controller ? controller.signal : undefined
+            }).then(function (res) {
+                const status = res && typeof res.status === 'number' ? res.status : 0;
+                if (status < 200 || status > 299) {
+                    finish(fail('http', status));
+                    return null;
+                }
+                const length = Number(headerOf(res, 'content-length'));
+                if (Number.isFinite(length) && length > MAX_SONG_BYTES) {
+                    finish(fail('size', status));
+                    return null;
+                }
+                return res.arrayBuffer().then(function (buf) {
+                    if (!buf || typeof buf.byteLength !== 'number' || buf.byteLength > MAX_SONG_BYTES) {
+                        finish(fail('size', status));
+                        return;
+                    }
+                    const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
+                    if (head.length < 4 || head[0] !== 0x4f || head[1] !== 0x67 || head[2] !== 0x67 || head[3] !== 0x53) {
+                        finish(fail('type', status));
+                        return;
+                    }
+                    finish({ ok: true, value: buf, status: status, error: '' });
+                });
+            }).catch(function () {
+                finish(fail('network'));
+            });
+        }, function () {
+            if (controller) controller.abort();
+        });
+    }
+
+    SG.net = { url: url, paths: paths, json: json, send: send, speech: speech, image: image, bytes: bytes };
 })(typeof window !== 'undefined' ? window : globalThis);
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/art.js b/ui/js/desktop/apps/aura-saga/art.js
index fd8841e82..c4c498f1e 100644
--- a/ui/js/desktop/apps/aura-saga/art.js
+++ b/ui/js/desktop/apps/aura-saga/art.js
@@ -204,7 +204,9 @@
             return typeof id === 'string' && NAME_RE.test(id) ? picture('ending_' + id) : Promise.resolve(null);
         }
 
-        return { picture: picture, atlas: atlas, sheet: sheet, info: info, frameAt: frameAt, drawFrame: drawFrame, cover: cover, ending: ending };
+        function has(id) { return typeof id === 'string' && NAME_RE.test(id) && listed[id] === true; }
+
+        return { has: has, picture: picture, atlas: atlas, sheet: sheet, info: info, frameAt: frameAt, drawFrame: drawFrame, cover: cover, ending: ending };
     }
 
     SG.art = { create: create };
```

- [ ] **Step 5: Songs: `pack-schema.js`, `scene.js` and `audio-music.js`**

`scene.js` carries three of the CRITICAL symbols (`musicOf`, `describe`, `spritesOf`). The song description is an addition; the synth description is what any other cue returns. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/pack-schema.js b/ui/js/desktop/apps/aura-saga/pack-schema.js
index d820d2a81..b210d1040 100644
--- a/ui/js/desktop/apps/aura-saga/pack-schema.js
+++ b/ui/js/desktop/apps/aura-saga/pack-schema.js
@@ -19,6 +19,8 @@
     const TRIGGERS = ['enter', 'phase'];
     const RESERVED_VERBS = ['go', 'topic', 'leave', 'choose', 'slot'];
     const ID_RE = /^[a-z][a-z0-9_]{0,39}$/;
+    const SONG_FILE_RE = /^audio\/[a-z0-9_-]{1,64}\.ogg$/;
+    const MAX_SONGS = 16;
 
     function isId(s) { return typeof s === 'string' && ID_RE.test(s); }
     function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
@@ -349,7 +351,20 @@
             if (!isObj(vb) || TARGETS.indexOf(vb.target) < 0) err(cx, F, at(p, 'target'), 'must be one of ' + TARGETS.join(', '));
         });
         if (s.endings !== undefined) idList(cx, F, 'endings', s.endings, false);
-        ['grades', 'music'].forEach((k) => { if (s[k] !== undefined && !isObj(s[k])) err(cx, F, k, 'must be an object'); });
+        if (s.grades !== undefined && !isObj(s.grades)) err(cx, F, 'grades', 'must be an object');
+        if (s.music !== undefined) {
+            if (!isObj(s.music)) err(cx, F, 'music', 'must be an object');
+            else {
+                const keys = Object.keys(s.music);
+                if (keys.length > MAX_SONGS) err(cx, F, 'music', 'has ' + keys.length + ' songs, at most ' + MAX_SONGS);
+                keys.forEach((k) => {
+                    if (!isId(k)) err(cx, F, at('music', k), 'invalid cue id ' + q(k));
+                    if (typeof s.music[k] !== 'string' || !SONG_FILE_RE.test(s.music[k])) {
+                        err(cx, F, at('music', k), 'must be a file like audio/name.ogg');
+                    }
+                });
+            }
+        }
         if (s.synth !== undefined && typeof s.synth !== 'string' && !isObj(s.synth)) err(cx, F, 'synth', 'must be a string or an object');
     }
 
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/scene.js b/ui/js/desktop/apps/aura-saga/scene.js
index b1f118ca5..a49580884 100644
--- a/ui/js/desktop/apps/aura-saga/scene.js
+++ b/ui/js/desktop/apps/aura-saga/scene.js
@@ -14,6 +14,8 @@
     });
     const MOODS = Object.freeze(['calm', 'tense', 'end']);
     const AMBIENCE_IDS = Object.freeze(['water', 'wind', 'room']);
+    // Own copy of the song file pattern (net.js and the schema have theirs; this is a core module).
+    const SONG_FILE_RE = /^audio\/[a-z0-9_-]{1,64}\.ogg$/;
     const MAX_FX = 6;
     const MAX_SPRITES = 24;
     const MAX_HOTSPOTS = 64;
@@ -170,7 +172,13 @@
             extra = obj(synth.moods);
         }
         const mood = MOODS.indexOf(id) >= 0 || own(extra, id) ? id : 'calm';
-        return { kind: 'synth', preset: preset, mood: mood };
+        const synthDesc = { kind: 'synth', preset: preset, mood: mood };
+        // A cue that is a key of story.music plays that song; the synth mood it would give is its fallback.
+        const songs = obj(pack.story.music);
+        if (own(songs, id) && typeof songs[id] === 'string' && SONG_FILE_RE.test(songs[id])) {
+            return { kind: 'song', id: id, file: songs[id], fallback: synthDesc };
+        }
+        return synthDesc;
     }
 
     // ---- sticky presentation ----------------------------------------------------------------
@@ -258,7 +266,11 @@
         view.people.forEach(function (id) {
             const person = pack.people[id];
             if (!person || typeof person.sheet !== 'string' || !NAME_RE.test(person.sheet)) return;
-            if (out.some(function (s) { return s.sheet === person.sheet; })) return;
+            // No automatic sprite when a place or variant sprite already shows this person: it uses the person's
+            // sheet, or it answers for the person (hit person:<id>), e.g. a variant that swaps in another sheet.
+            if (out.some(function (s) {
+                return s.sheet === person.sheet || (s.hit && s.hit.kind === 'person' && s.hit.id === id);
+            })) return;
             const at = own(stand, id) && SG.util.isObj(stand[id]) ? stand[id] : null;
             if (!at) auto += 1;
             out.push({
@@ -316,8 +328,9 @@
             image: beatImage || (typeof view.image === 'string' ? view.image : null),
             title: SG.pack.textKey(pack, 'place', view.place, 'name'),
             seed: 'place:' + view.place + ':' + (view.variant || ''),
-            sprites: spritesOf(pack, state, view, pick, st),
-            hotspots: hotspotsOf(view, pick('hotspots')),
+            // A beat picture is another place: no sprites or hotspots of the current one.
+            sprites: beatImage ? [] : spritesOf(pack, state, view, pick, st),
+            hotspots: beatImage ? [] : hotspotsOf(view, pick('hotspots')),
             fx: fxList(pack, arr(pick('fx')).concat(st.fx)),
             grade: gradeKnown(pack, placeGrade) ? placeGrade : st.grade,
             ambience: ambienceKnown(pack, ambience) ? ambience : null,
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/audio-music.js b/ui/js/desktop/apps/aura-saga/audio-music.js
index f15867ccc..8d8a54103 100644
--- a/ui/js/desktop/apps/aura-saga/audio-music.js
+++ b/ui/js/desktop/apps/aura-saga/audio-music.js
@@ -15,6 +15,9 @@
     const VOICE_NAMES = ['pad', 'pluck', 'bell', 'bass', 'pulse'];
     const MOOD_NAMES = ['calm', 'tense', 'end'];
     const LEVEL_CAP = 0.12;      // no voice is ever louder than this, whatever a story asks for
+    const SONG_LEVEL = 0.4;      // songs are normalised to -16 LUFS, the synth voices stay below 0.12
+    const MAX_SONG_S = 240;      // a decoded song is about 23 MB per minute
+    const SONG_CACHE = 2;
 
     // The built-in preset. Numbers live here, the scheduler below has none of its own.
     const CALM = {
@@ -139,7 +142,13 @@
         let pumpOff = null;
         let disposed = false;
         let layerCount = 0;
+        let gen = 0;              // bumped when the wanted music changes, so a late song load does nothing
+        let loading = null;       // URL of the song being loaded for the current wish
+        let controller = null;
+        const cache = [];         // { url, promise }: in-flight or decoded songs, oldest first
+        const failed = Object.create(null);
         const timers = [];
+        const retired = [];       // layers fading out, killed by a timer or by dispose
 
         function ctx() { return audio.ctx(); }
         function ready() { return !disposed && !!ctx() && !!audio.bus('music'); }
@@ -168,7 +177,12 @@
         function retire(l, ms) {
             fade(l, 0, ms);
             l.dead = true;
-            later(ms + 600, function () { kill(l); });
+            retired.push(l);
+            later(ms + 600, function () {
+                const i = retired.indexOf(l);
+                if (i >= 0) retired.splice(i, 1);
+                kill(l);
+            });
         }
 
         function configOf(desc) {
@@ -272,13 +286,13 @@
 
         function pump() {
             pumpOff = null;
-            if (!layer || layer.dead || !canRun || !ready()) return;
+            if (!layer || layer.dead || layer.song || !canRun || !ready()) return;
             schedule(layer);
             pumpOff = SG.kit.clock.after(PUMP_MS, pump);
         }
 
         function arm() {
-            if (pumpOff || !layer || layer.dead || !canRun || !ready()) return;
+            if (pumpOff || !layer || layer.dead || layer.song || !canRun || !ready()) return;
             pumpOff = SG.kit.clock.after(PUMP_MS, pump);
         }
 
@@ -286,32 +300,140 @@
             if (pumpOff) { pumpOff(); pumpOff = null; }
         }
 
-        function apply() {
-            if (!ready()) return;
-            if (!wanted || wanted.kind !== 'synth') {
-                if (layer) { retire(layer, SILENCE_MS); layer = null; }
-                disarm();
-                return;
-            }
-            const key = keyOf(wanted);
+        function silence() {
+            if (layer) { retire(layer, SILENCE_MS); layer = null; }
+            disarm();
+        }
+
+        function applySynth(d) {
+            const key = keyOf(d);
             if (layer && !layer.dead && layer.key === key) { arm(); return; }
             if (layer) retire(layer, CROSSFADE_MS);
-            layer = startLayer(wanted, CROSSFADE_MS);
+            layer = startLayer(d, CROSSFADE_MS);
             disarm();
             arm();
         }
 
+        // ---- songs: decoded once per URL, looped (the loop is baked into the file) ------------------
+
+        function songFail(error) { return { ok: false, buffer: null, error: error }; }
+
+        function decode(bytes) {
+            return new Promise(function (resolve) {
+                const c = ctx();
+                if (!c) { resolve(songFail('context')); return; }
+                let p;
+                try { p = c.decodeAudioData(bytes); } catch (err) { resolve(songFail('decode')); return; }
+                Promise.resolve(p).then(function (buf) {
+                    if (!buf || !(buf.duration > 0)) resolve(songFail('decode'));
+                    else if (buf.duration > MAX_SONG_S) resolve(songFail('long'));
+                    else resolve({ ok: true, buffer: buf, error: '' });
+                }, function () { resolve(songFail('decode')); });
+            });
+        }
+
+        // The cached promise of a song's decoded buffer; only successes stay cached.
+        function songBuffer(url) {
+            for (let i = 0; i < cache.length; i++) if (cache[i].url === url) return cache[i].promise;
+            if (!controller && typeof AbortController === 'function') controller = new AbortController();
+            const entry = { url: url, promise: null };
+            entry.promise = SG.net.bytes(url, { signal: controller ? controller.signal : undefined }).then(function (r) {
+                return r.ok ? decode(r.value) : songFail(r.error || 'network');
+            }).then(function (r) {
+                if (!r.ok) {
+                    const i = cache.indexOf(entry);
+                    if (i >= 0) cache.splice(i, 1);
+                }
+                return r;
+            });
+            cache.push(entry);
+            if (cache.length > SONG_CACHE) cache.shift();
+            return entry.promise;
+        }
+
+        function startSong(url, buffer) {
+            const c = ctx();
+            const g = c.createGain();
+            g.gain.value = 0;
+            g.connect(audio.bus('music'));
+            const src = c.createBufferSource();
+            src.buffer = buffer;
+            src.loop = true;
+            src.connect(g);
+            src.start(0);
+            const l = { key: url, gain: g, handles: [src], dead: false, song: true };
+            if (layer) retire(layer, CROSSFADE_MS);
+            layer = l;
+            disarm();
+            fade(l, SONG_LEVEL, CROSSFADE_MS);
+        }
+
+        function songFailed(w) {
+            if (w.fallback) applySynth(w.fallback); else silence();
+        }
+
+        function applySong(w) {
+            const url = w.url;
+            if (!url || failed[url] === true) { songFailed(w); return; }
+            if (layer && !layer.dead && layer.key === url) return;
+            if (loading === url) return;
+            loading = url;
+            const mine = gen;
+            songBuffer(url).then(function (r) {
+                if (mine !== gen || disposed) return;
+                loading = null;
+                if (!r.ok) {
+                    // Our own abort or a vanished context is no verdict on the file.
+                    if (r.error === 'abort' || r.error === 'context') return;
+                    failed[url] = true;
+                    songFailed(w);
+                    return;
+                }
+                if (ready()) startSong(url, r.buffer);
+            });
+        }
+
+        function apply() {
+            if (!ready()) return;
+            if (!wanted) { loading = null; silence(); return; }
+            if (wanted.kind === 'song') { applySong(wanted); return; }
+            loading = null;
+            applySynth(wanted);
+        }
+
+        function synthOf(d) {
+            return d && d.kind === 'synth' ? { kind: 'synth', preset: String(d.preset || 'calm'), mood: String(d.mood || 'calm') } : null;
+        }
+
+        function wantedOf(desc) {
+            if (desc && desc.kind === 'song') {
+                const file = typeof desc.file === 'string' ? desc.file : '';
+                const url = SG.net && SG.net.paths ? SG.net.paths.audio(story.id, file) : '';
+                return { kind: 'song', id: String(desc.id || ''), url: url, fallback: synthOf(desc.fallback) };
+            }
+            return synthOf(desc);
+        }
+
+        function wishKey(w) {
+            if (!w) return '';
+            return w.kind === 'song' ? 'song|' + w.url + '|' + w.id : keyOf(w);
+        }
+
         return {
             setStory: function (pack) {
                 const s = pack && pack.story ? pack.story : {};
                 story = { id: typeof s.id === 'string' ? s.id : '', cfg: s.synth === undefined ? null : resolve(s.synth) };
             },
             play: function (desc) {
-                wanted = desc && desc.kind === 'synth' ? { kind: 'synth', preset: String(desc.preset || 'calm'), mood: String(desc.mood || 'calm') } : null;
+                const next = wantedOf(desc);
+                if (wishKey(next) !== wishKey(wanted)) { gen += 1; loading = null; }
+                wanted = next;
                 apply();
             },
             stop: function (fadeMs) {
                 wanted = null;
+                gen += 1;
+                loading = null;
                 if (!ready() || !layer) return;
                 retire(layer, num(fadeMs, 0, 20000, SILENCE_MS));
                 layer = null;
@@ -324,10 +446,28 @@
             // Called by audio after the context exists: starts what was asked for before the unlock.
             ready: apply,
             preset: function () { return story.cfg || CALM; },
+            state: function () {
+                const w = wanted;
+                const live = function (key) { return !!layer && !layer.dead && layer.key === key; };
+                if (!w) return { kind: 'none', id: null, status: 'idle' };
+                if (w.kind === 'song') {
+                    let status = 'idle';
+                    if (!w.url || failed[w.url] === true) status = 'failed';
+                    else if (live(w.url)) status = 'playing';
+                    else if (loading === w.url) status = 'loading';
+                    return { kind: 'song', id: w.id, status: status };
+                }
+                return { kind: 'synth', id: w.mood, status: live(keyOf(w)) ? 'playing' : 'idle' };
+            },
             dispose: function () {
                 disposed = true;
+                gen += 1;
+                loading = null;
+                if (controller) controller.abort();
+                cache.length = 0;
                 disarm();
                 timers.splice(0).forEach(function (cancel) { cancel(); });
+                retired.splice(0).forEach(function (l) { try { kill(l); } catch (err) { /* context closed */ } });
                 if (layer) { try { kill(layer); } catch (err) { /* context closed */ } }
                 layer = null;
                 wanted = null;
```

- [ ] **Step 6: The stage: `stage-sprites.js`, `stage-paint.js` and `stage.js`**

`stage-sprites.js` `draw` is CRITICAL by the index and has one real caller, `stage.js`; it now returns the ids of the sheets it drew. `stage.js` stays under 700 lines. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/stage-sprites.js b/ui/js/desktop/apps/aura-saga/stage-sprites.js
index 9baa921aa..2563a9295 100644
--- a/ui/js/desktop/apps/aura-saga/stage-sprites.js
+++ b/ui/js/desktop/apps/aura-saga/stage-sprites.js
@@ -42,15 +42,18 @@
     }
 
     // opts: { reduced, alpha }. With reduced motion every sprite holds frame 0 of its clip.
+    // Returns the sheet ids it drew (for the debug snapshot).
     function draw(ctx, lay, layer, t, opts) {
-        if (!lay || !lay.art) return;
+        const drawn = [];
+        if (!lay || !lay.art) return drawn;
         const o = opts || {};
         for (let i = 0; i < lay.items.length; i++) {
             const it = lay.items[i];
             if (!it.ready || it.layer !== layer) continue;
             const frame = o.reduced ? lay.art.frameAt(it.clipKey, 0) : lay.art.frameAt(it.clipKey, t);
-            lay.art.drawFrame(ctx, it.sheet, frame, it.x, it.ay, it.cellH, { flip: it.flip, alpha: o.alpha });
+            if (lay.art.drawFrame(ctx, it.sheet, frame, it.x, it.ay, it.cellH, { flip: it.flip, alpha: o.alpha }) !== false) drawn.push(it.sheet);
         }
+        return drawn;
     }
 
     function inside(r, px, py) {
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/stage-paint.js b/ui/js/desktop/apps/aura-saga/stage-paint.js
index c218c8c94..314d28a4f 100644
--- a/ui/js/desktop/apps/aura-saga/stage-paint.js
+++ b/ui/js/desktop/apps/aura-saga/stage-paint.js
@@ -537,6 +537,25 @@
         drawOrnament(ctx, o.look && o.look.ornament ? o.look.ornament : 'rule', w * 0.2, top + lines.length * px * 1.2, w * 0.6, px * 0.9, rgba(c.accent, 0.85));
     }
 
+    // The cover picture, cover-fit over the whole canvas, with the thin inner frame the painted cover has.
+    function coverPicture(canvas, img, look) {
+        const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
+        if (!ctx || !img) return;
+        const w = canvas.width;
+        const h = canvas.height;
+        const iw = img.naturalWidth || img.width || w;
+        const ih = img.naturalHeight || img.height || h;
+        const k = Math.max(w / iw, h / ih);
+        ctx.save();
+        ctx.imageSmoothingEnabled = true;
+        ctx.imageSmoothingQuality = 'high';
+        ctx.drawImage(img, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
+        ctx.strokeStyle = rgba(palOf(look).accent, 0.45);
+        ctx.lineWidth = Math.max(1, w / 160);
+        ctx.strokeRect(w * 0.04, h * 0.04, w * 0.92, h * 0.92);
+        ctx.restore();
+    }
+
     // A rune-like mark: strokes on a 3 by 3 grid chosen by the hash of the member id; the set decides the frame.
     // Only ids are used, never story text.
     function glyph(canvas, setId, memberId, look) {
@@ -588,5 +607,5 @@
         ctx.restore();
     }
 
-    SG.stagePaint = { backdrop: backdrop, plate: plate, cover: cover, ornament: ornament, glyph: glyph };
+    SG.stagePaint = { backdrop: backdrop, plate: plate, cover: cover, coverPicture: coverPicture, ornament: ornament, glyph: glyph };
 })(typeof window !== 'undefined' ? window : globalThis);
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/stage.js b/ui/js/desktop/apps/aura-saga/stage.js
index cca7f30d8..8b87b001a 100644
--- a/ui/js/desktop/apps/aura-saga/stage.js
+++ b/ui/js/desktop/apps/aura-saga/stage.js
@@ -33,6 +33,8 @@
     // Used when the caller passes no art object: nothing loads and nothing draws from sheets.
     const NO_ART = Object.freeze({
         picture: function () { return Promise.resolve(null); },
+        has: function () { return false; },
+        ending: function () { return Promise.resolve(null); },
         sheet: function () { return Promise.resolve(false); },
         info: function () { return null; },
         frameAt: function () { return 0; },
@@ -69,7 +71,7 @@
         let reduced = kit.reduced(sess.settings);
         let bw = canvas.width;
         let bh = canvas.height;
-        let cur = null;                 // { scene, pic, phase, sx, sy, plate, plateKey }
+        let cur = null;                 // { scene, pic, phase, sx, sy, plate, plateKey, sheets, picDrawn }
         let layout = null;
         let layoutDirty = true;
         let dirty = true;
@@ -85,6 +87,7 @@
         const meters = Object.create(null);
         const loaded = Object.create(null);
         let loadedCount = 0;
+        let drawnIds = [];              // sheet ids drawn in the last frame
         let pack = null;
         let hovered = null;
         let hoverBox = null;
@@ -218,6 +221,7 @@
                 const ih = pic.naturalHeight || pic.height || 900;
                 const k = Math.max(bw / iw, bh / ih);
                 ctx.drawImage(pic, (bw - iw * k) / 2, (bh - ih * k) / 2, iw * k, ih * k);
+                cur.picDrawn = true;
                 return;
             }
             const key = bw + 'x' + bh;
@@ -242,21 +246,22 @@
             }
             const sprites = layout.items.length > 0;
             spriteOpts.reduced = reduced;
+            drawnIds = [];
             driftNow(now);
             enterWorld();
             drawPicture();
-            if (sprites) SG.stageSprites.draw(ctx, layout, 0, t, spriteOpts);
+            if (sprites) drawnIds = drawnIds.concat(SG.stageSprites.draw(ctx, layout, 0, t, spriteOpts));
             ctx.restore();
             drawFx(PASSES[0], now);
             if (sprites) {
                 enterWorld();
-                SG.stageSprites.draw(ctx, layout, 1, t, spriteOpts);
+                drawnIds = drawnIds.concat(SG.stageSprites.draw(ctx, layout, 1, t, spriteOpts));
                 ctx.restore();
             }
             drawFx(PASSES[1], now);
             if (sprites) {
                 enterWorld();
-                SG.stageSprites.draw(ctx, layout, 2, t, spriteOpts);
+                drawnIds = drawnIds.concat(SG.stageSprites.draw(ctx, layout, 2, t, spriteOpts));
                 ctx.restore();
             }
             drawFx(PASSES[2], now);
@@ -349,7 +354,8 @@
                 if (seen[s.sheet]) return;
                 seen[s.sheet] = true;
                 art.sheet(s.sheet).then(function (ok) {
-                    if (disposed || !ok) return;
+                    if (disposed || !ok || cur !== entry) return;
+                    if (entry.sheets.indexOf(s.sheet) < 0) entry.sheets.push(s.sheet);
                     layoutDirty = true;
                     markDirty();
                 });
@@ -370,7 +376,7 @@
             cur = {
                 scene: scene, pic: scene.image && loaded[scene.image] ? loaded[scene.image] : null,
                 phase: rg.next(), sx: (rg.next() < 0.5 ? -1 : 1) * (0.5 + 0.5 * rg.next()), sy: (rg.next() < 0.5 ? -1 : 1) * (0.5 + 0.5 * rg.next()),
-                plate: null, plateKey: ''
+                plate: null, plateKey: '', sheets: [], picDrawn: false
             };
             sceneStart = kit.clock.now();
             layoutDirty = true;
@@ -418,6 +424,20 @@
             return swap(scene, Math.max(0, Math.min(5000, wanted)));
         }
 
+        // The ending panel: true at once when the story lists the picture; the scene changes once it has loaded.
+        // A failed load or a disposed stage keeps the current scene.
+        function showEnding(id) {
+            const name = 'ending_' + id;
+            if (!art.has(name)) return false;
+            art.ending(id).then(function (img) {
+                if (disposed || !img || !cur) return;
+                remember(name, img);
+                const s = Object.assign({}, cur.scene, { image: name, sprites: [], hotspots: [], fx: [], grade: null, seed: 'ending:' + id });
+                swap(s, 1500);
+            });
+            return true;
+        }
+
         // Cue-driven changes of the same place: grade mix, effects in or out, sprites. A new place or picture fades.
         function update(scene) {
             if (disposed || !scene) return;
@@ -605,6 +625,11 @@
             canvas: canvas,
             show: show,
             update: update,
+            showEnding: showEnding,
+            artState: function () {
+                const id = cur && cur.scene.image ? cur.scene.image : null;
+                return { picture: id, pictureDrawn: !!cur && cur.picDrawn, sheets: cur ? cur.sheets.slice() : [], drawn: drawnIds.slice() };
+            },
             card: showCard,
             hover: setLabel,
             onHit: function (fn) { onHitFn = typeof fn === 'function' ? fn : null; },
```

- [ ] **Step 7: The shelf, the ending page, the flow and the style sheet**

`flow-play.js` `showEnding` is CRITICAL: it now passes `art` to the page and nothing else about it changes. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/ui-shelf.js b/ui/js/desktop/apps/aura-saga/ui-shelf.js
index 0ea6399db..fb8f290a5 100644
--- a/ui/js/desktop/apps/aura-saga/ui-shelf.js
+++ b/ui/js/desktop/apps/aura-saga/ui-shelf.js
@@ -91,6 +91,8 @@
             }, session.signal));
         }
 
+        let arts = Object.create(null);   // one art object per story and shelf render
+
         function coverNode(entry, prog, slots) {
             const title = titleOf(entry);
             const look = SG.scene.look({ story: { look: entry.look } });
@@ -101,7 +103,16 @@
             const art = kit.canvas(COVER_W, COVER_H);
             art.className = 'sg-cover-art';
             SG.stagePaint.cover(art, { look: look, title: title, seed: entry.id });
+            kit.attr(node, 'data-sg-cover', 'paint');
             node.appendChild(art);
+            if (Array.isArray(entry.art) && entry.art.indexOf('cover') >= 0) {
+                if (!arts[entry.id]) arts[entry.id] = SG.art.create(entry.id, { art: entry.art }, session.signal);
+                arts[entry.id].cover().then(function (img) {
+                    if (!img || !node.parentNode || (session.signal && session.signal.aborted)) return;
+                    SG.stagePaint.coverPicture(art, img, look);
+                    kit.attr(node, 'data-sg-cover', 'art');
+                });
+            }
             if (entry.shelf === 'dev') node.appendChild(kit.el('span', 'sg-cover-ribbon', T.t('shelf.test')));
             node.appendChild(kit.el('h2', 'sg-cover-title', title));
             node.appendChild(kit.el('p', 'sg-cover-tag', textOf(entry.tagline, entry)));
@@ -132,6 +143,7 @@
                 kit.clear(row);
                 kit.clear(notesEl);
                 covers = [];
+                arts = Object.create(null);
                 const list = Array.isArray(entries) ? entries : [];
                 const stories = progress && progress.stories ? progress.stories : {};
                 const all = Array.isArray(notes) ? notes.slice() : [];
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/ui-page.js b/ui/js/desktop/apps/aura-saga/ui-page.js
index ef55b9c09..edd99208e 100644
--- a/ui/js/desktop/apps/aura-saga/ui-page.js
+++ b/ui/js/desktop/apps/aura-saga/ui-page.js
@@ -45,6 +45,7 @@
             at = 0;
             kind = KINDS.indexOf(nextKind) >= 0 ? nextKind : 'beat';
             kit.attr(el, 'data-sg-page', kind);
+            kit.attr(el, 'data-sg-art', false);
             kit.attr(el, 'hidden', false);
             open = true;
         }
@@ -133,6 +134,7 @@
                 if (disposed) return;
                 const v = view || {};
                 reset('ending');
+                if (v.art === true) kit.attr(el, 'data-sg-art', '1');
                 el.appendChild(kit.el('h2', 'sg-page-title', v.title || ''));
                 (Array.isArray(v.lines) ? v.lines : []).forEach(function (t) {
                     el.appendChild(kit.el('p', 'sg-page-text', t));
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/flow-play.js b/ui/js/desktop/apps/aura-saga/flow-play.js
index bb77e7b4c..66ea61761 100644
--- a/ui/js/desktop/apps/aura-saga/flow-play.js
+++ b/ui/js/desktop/apps/aura-saga/flow-play.js
@@ -187,6 +187,7 @@
             session.audio.music.play(SG.scene.musicOf(pack, { music: 'end' }));
             sfx('ending');
             page.ending({
+                art: stage.showEnding(id),
                 title: plainOf(text.titleKey), lines: text.lineKeys.map(plainOf), isNew: isNew,
                 found: SG.prefs.found(session.progress, pack.id).length, total: pack.story.endings.length
             });
@@ -319,7 +320,10 @@
                     }
                     return null;
                 case 'ending': endingStep(step); return null;
-                case 'render': renderUi(step.hud !== false); return null;
+                case 'render':
+                    stage.update(sceneDesc());
+                    renderUi(step.hud !== false);
+                    return null;
                 default:
                     return null;
             }
@@ -537,9 +541,14 @@
             autosaver = SG.save.autosaver(session.store, { onResult: onSaved });
         }
 
+        function feedMeters() {
+            Object.keys(state.meters).forEach(function (id) { stage.setMeter(id, state.meters[id]); });
+        }
+
         function resumeFrom(loaded) {
             state = loaded.state;
             sticky = loaded.sticky;
+            feedMeters();
             log.restore(loaded.entries, state);
             renderUi(true);
             sceneShown = true;
@@ -587,6 +596,7 @@
                 } else {
                     const begun = SG.engine.start(pack, typeof o.seed === 'string' ? o.seed : 'seed');
                     state = begun.state;
+                    feedMeters();
                     hud.render(pack, state, lang);
                     pendingSave = 'forced';
                     queue.push(plan(begun.events, null, null));
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/flow.js b/ui/js/desktop/apps/aura-saga/flow.js
index 95fe5d0aa..f619de132 100644
--- a/ui/js/desktop/apps/aura-saga/flow.js
+++ b/ui/js/desktop/apps/aura-saga/flow.js
@@ -414,7 +414,9 @@
                     frames: session.stage ? session.stage.frames() : 0,
                     queueBusy: p ? p.queueBusy : false,
                     saveStatus: !session.store.available ? 'off' : (session.saveStatus || 'none'),
-                    meterIds: p ? p.meterIds : []
+                    meterIds: p ? p.meterIds : [],
+                    art: session.stage ? session.stage.artState() : null,
+                    music: session.audio.music.state()
                 };
             },
             dispose: function () {
```

```diff
diff --git a/ui/css/desktop-app-aura-saga.css b/ui/css/desktop-app-aura-saga.css
index 7103d084d..dab9c6781 100644
--- a/ui/css/desktop-app-aura-saga.css
+++ b/ui/css/desktop-app-aura-saga.css
@@ -154,6 +154,17 @@
     box-shadow: 0 -8px 22px rgba(0, 0, 0, .4);
 }
 .sg-app .sg-page[data-sg-page=ending] { top: 0; max-height: none; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; border-top: 0; box-shadow: none; }
+/* with an ending picture the page sits in the lower part of the stage; the full page stays where it would cover the panel anyway */
+.sg-app .sg-page[data-sg-page=ending][data-sg-art] {
+    top: auto; max-height: 55%; justify-content: flex-start; overflow-y: auto; padding-top: 22px;
+    background: color-mix(in srgb, var(--sg-paper) 92%, transparent); border-top: 1px solid var(--sg-frame);
+}
+.sg-app[data-sg-layout=narrow] .sg-page[data-sg-page=ending][data-sg-art] {
+    top: 0; max-height: none; justify-content: center; background: var(--sg-paper); border-top: 0;
+}
+@container sg (max-height: 460px) {
+    .sg-app .sg-page[data-sg-page=ending][data-sg-art] { top: 0; max-height: none; justify-content: center; background: var(--sg-paper); border-top: 0; }
+}
 .sg-app .sg-page-title {
     font-size: 1.05em; font-weight: 600; text-align: center; font-variant-caps: all-small-caps; letter-spacing: .16em;
     color: var(--sg-accent-ink); padding-bottom: 6px; margin-bottom: 6px; border-bottom: 1px solid var(--sg-hair);
```

- [ ] **Step 8: Give the probe its pictures, sprites and song**

The pack files live in `ui/3d/aura-saga/v1/probe/`. Places name their pictures; the people name their sheets; `ufer` and its flood variant place `boot` and `kind_flut`; `story.json` gets `music`. A beat picture is another place, so the prologue shows no ferryman. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/3d/aura-saga/v1/probe/places.json b/ui/3d/aura-saga/v1/probe/places.json
index 30059c217..39f489204 100644
--- a/ui/3d/aura-saga/v1/probe/places.json
+++ b/ui/3d/aura-saga/v1/probe/places.json
@@ -1,12 +1,15 @@
 {
   "steg": {
+    "image": "steg",
     "exits": { "n": { "to": "haus" }, "down": { "to": "ufer" } },
     "things": ["fluss", "bank"],
     "people": [ { "id": "faehrmann" } ],
+    "stand": { "faehrmann": { "x": 0.66, "y": 0.445 } },
     "fx": ["dunst"],
     "ambience": "wasser"
   },
   "haus": {
+    "image": "haus",
     "open": { "phase": "daemmerung" },
     "exits": { "s": { "to": "steg" }, "in": { "to": "kammer", "when": { "has": "schluessel" } } },
     "things": ["buch", "schrank", { "id": "lampe", "when": { "not": { "flag": "found_lampe" } } }],
@@ -15,6 +18,7 @@
     "grade": "candle"
   },
   "kammer": {
+    "image": "kammer",
     "exits": { "out": { "to": "haus" }, "down": { "to": "ufer" } },
     "things": [ { "id": "brief", "when": { "not": { "flag": "found_brief" } } } ],
     "fx": ["lampe"],
@@ -22,23 +26,29 @@
     "grade": "candle"
   },
   "ufer": {
+    "image": "ufer",
     "exits": { "up": { "to": "steg" } },
     "things": ["fluss", { "id": "muschel", "when": { "not": { "flag": "found_muschel" } } }],
     "people": [ { "id": "kind" } ],
-    "fx": ["dunst", "pegel"],
+    "stand": { "kind": { "x": 0.30, "y": 0.90 } },
+    "sprites": [ { "sheet": "boot", "x": 0.80, "y": 0.60, "layer": 0, "scale": 1 } ],
+    "fx": ["dunst"],
     "ambience": "wasser",
     "variants": [
-      { "id": "flut", "when": { "meter": "tide", "gte": 2 }, "text": true,
+      { "id": "flut", "when": { "meter": "tide", "gte": 2 }, "text": true, "image": "ufer_flut",
+        "sprites": [ { "sheet": "boot", "x": 0.72, "y": 0.78, "layer": 0, "scale": 1.8 }, { "sheet": "kind_flut", "x": 0.47, "y": 0.825, "layer": 1, "hit": { "kind": "person", "id": "kind" } } ],
         "exits": { "up": null, "boat": { "to": "kahn" } } }
     ]
   },
   "kahn": {
+    "image": "kahn",
     "exits": { "out": { "to": "ufer" } },
     "things": ["ruder"],
-    "fx": ["dunst", "pegel"],
+    "fx": ["dunst"],
     "ambience": "wasser"
   },
   "drueben": {
+    "image": "drueben",
     "exits": {},
     "ambience": "wind"
   }
```

```diff
diff --git a/ui/3d/aura-saga/v1/probe/people.json b/ui/3d/aura-saga/v1/probe/people.json
index 9d261ec67..a55d1f5c6 100644
--- a/ui/3d/aura-saga/v1/probe/people.json
+++ b/ui/3d/aura-saga/v1/probe/people.json
@@ -1,4 +1,4 @@
 {
-  "faehrmann": { "dialogue": "faehrmann", "ai": "faehrmann" },
-  "kind": { "dialogue": "kind" }
+  "faehrmann": { "dialogue": "faehrmann", "ai": "faehrmann", "sheet": "faehrmann" },
+  "kind": { "dialogue": "kind", "sheet": "kind" }
 }
```

```diff
diff --git a/ui/3d/aura-saga/v1/probe/beats.json b/ui/3d/aura-saga/v1/probe/beats.json
index d0415e104..b0d991564 100644
--- a/ui/3d/aura-saga/v1/probe/beats.json
+++ b/ui/3d/aura-saga/v1/probe/beats.json
@@ -1,5 +1,5 @@
 {
-  "prolog": { "lines": 3 },
+  "prolog": { "lines": 3, "scene": { "image": "prolog", "music": "thema" } },
   "eintrag": {
     "lines": 2,
     "choices": [
```

```diff
diff --git a/ui/3d/aura-saga/v1/probe/story.json b/ui/3d/aura-saga/v1/probe/story.json
index 953afb09b..9032dac6a 100644
--- a/ui/3d/aura-saga/v1/probe/story.json
+++ b/ui/3d/aura-saga/v1/probe/story.json
@@ -18,6 +18,7 @@
   "endings": ["ueberfahrt", "bleiben", "nacht"],
   "grades": { "nacht": { "tint": "#1a2a4a", "mode": "multiply", "amount": 0.55, "vignette": 0.35 } },
   "synth": "calm",
+  "music": { "thema": "audio/thema.ogg" },
   "look": {
     "palette": { "ink": "#1d2730", "paper": "#d9d2c2", "accent": "#b4643c", "shade": "#3a4a58", "glow": "#f2c879" },
     "type": "serif",
```

- [ ] **Step 9: Run the seven suites**

Run: `node scripts/test-aura-saga-dom.mjs`

Expected: exit code 0 and 6 lines that start with `PASS`.

Run: `node scripts/test-aura-saga-audio.mjs`

Expected: exit code 0 and 12 lines that start with `PASS`.

Run: `node scripts/test-aura-saga-scene.mjs`

Expected: exit code 0 and 19 lines that start with `PASS`.

Run: `node scripts/test-aura-saga-schema.mjs`

Expected: exit code 0 and 13 lines that start with `PASS`.

Run: `node scripts/test-aura-saga-stage.mjs`

Expected: exit code 0 and 9 lines that start with `PASS`.

Run: `node scripts/test-aura-saga-ui.mjs`

Expected: exit code 0 and 16 lines that start with `PASS`.

Run: `node scripts/test-aura-saga-flow.mjs`

Expected: exit code 0 and 12 lines that start with `PASS`.

- [ ] **Step 10: Check the line budgets of the changed modules**

Run: `test "$(wc -l < ui/js/desktop/apps/aura-saga/stage.js)" -lt 700 && test "$(wc -l < ui/js/desktop/apps/aura-saga/flow-play.js)" -lt 700 && test "$(wc -l < ui/js/desktop/apps/aura-saga/audio-music.js)" -lt 700`

Expected: exit code 0. The command prints nothing.

- [ ] **Step 11: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 356 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 12: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add scripts/test-aura-saga-dom.mjs scripts/test-aura-saga-audio.mjs scripts/test-aura-saga-scene.mjs scripts/test-aura-saga-schema.mjs scripts/test-aura-saga-stage.mjs scripts/test-aura-saga-ui.mjs scripts/test-aura-saga-flow.mjs scripts/aura-saga-dom-kit.mjs ui/js/desktop/apps/aura-saga/net.js ui/js/desktop/apps/aura-saga/art.js ui/js/desktop/apps/aura-saga/pack-schema.js ui/js/desktop/apps/aura-saga/scene.js ui/js/desktop/apps/aura-saga/audio-music.js ui/js/desktop/apps/aura-saga/stage-sprites.js ui/js/desktop/apps/aura-saga/stage-paint.js ui/js/desktop/apps/aura-saga/stage.js ui/js/desktop/apps/aura-saga/ui-shelf.js ui/js/desktop/apps/aura-saga/ui-page.js ui/js/desktop/apps/aura-saga/flow-play.js ui/js/desktop/apps/aura-saga/flow.js ui/css/desktop-app-aura-saga.css ui/3d/aura-saga/v1/probe/places.json ui/3d/aura-saga/v1/probe/people.json ui/3d/aura-saga/v1/probe/beats.json ui/3d/aura-saga/v1/probe/story.json
git diff --cached --name-only
git commit -m "feat(aura-saga): cover picture, ending panel, looping songs and the scene fixes the pictures need" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-aura-saga-dom.mjs scripts/test-aura-saga-audio.mjs scripts/test-aura-saga-scene.mjs scripts/test-aura-saga-schema.mjs scripts/test-aura-saga-stage.mjs scripts/test-aura-saga-ui.mjs scripts/test-aura-saga-flow.mjs scripts/aura-saga-dom-kit.mjs ui/js/desktop/apps/aura-saga/net.js ui/js/desktop/apps/aura-saga/art.js ui/js/desktop/apps/aura-saga/pack-schema.js ui/js/desktop/apps/aura-saga/scene.js ui/js/desktop/apps/aura-saga/audio-music.js ui/js/desktop/apps/aura-saga/stage-sprites.js ui/js/desktop/apps/aura-saga/stage-paint.js ui/js/desktop/apps/aura-saga/stage.js ui/js/desktop/apps/aura-saga/ui-shelf.js ui/js/desktop/apps/aura-saga/ui-page.js ui/js/desktop/apps/aura-saga/flow-play.js ui/js/desktop/apps/aura-saga/flow.js ui/css/desktop-app-aura-saga.css ui/3d/aura-saga/v1/probe/places.json ui/3d/aura-saga/v1/probe/people.json ui/3d/aura-saga/v1/probe/beats.json ui/3d/aura-saga/v1/probe/story.json
```
