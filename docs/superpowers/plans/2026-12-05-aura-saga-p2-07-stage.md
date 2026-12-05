### Task 7: Stage: `art`, `stage-paint`, `stage-grade`, `stage-fx`, `stage-sprites`, `stage`

The stage is one canvas above the log. It draws the scene description of `scene.describe`: a picture or, while there is none, a designed backdrop painted from the story look and a seed; sprites; procedural effects (fog, dust, rain, candle, waterline and others) in three passes; a colour grade; a chapter card; a hover label. Pictures and sprite sheets arrive in phase 4, so in this phase every scene shows the backdrop.

The frame loop is the part to get right: an idle stage requests no frames at all, a moving one is capped at 30 frames a second, an inactive window stops, and reduced motion draws no particles. Contract: sections 6 and 18.

**Files:**
- Modify: `ui/js/desktop/apps/aura-saga/art.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/stage-paint.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/stage-grade.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/stage-fx.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/stage-sprites.js` (replaces the stub)
- Modify: `ui/js/desktop/apps/aura-saga/stage.js` (replaces the stub)
- Test: `scripts/test-aura-saga-stage.mjs`

- [ ] **Step 1: Write the failing suite**

The suite replaces the stub of Task 1. Its checks are the complete test list of this task.

File: `scripts/test-aura-saga-stage.mjs`

```js
// AuraSaga stage suite: art, stage-paint, stage-grade, stage-fx, stage-sprites and stage against the fake browser.
import assert from 'node:assert/strict';
import { check, summary, readPackFiles } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const NEED = ['kit', 'net', 'scene', 'art', 'stage-paint', 'stage-grade', 'stage-fx', 'stage-sprites', 'stage'];
const plain = (v) => JSON.parse(JSON.stringify(v));
const DIR = 'ui/3d/aura-saga/v1/probe';

function setup(opts) {
    const env = loadApp(NEED, opts);
    const SG = env.SG;
    const files = plain(readPackFiles(DIR));
    files.ai = { persons: { faehrmann: {} } };
    const pack = SG.pack.build(files);
    const state = SG.engine.start(pack, 'seed').state;
    const base = plain(SG.scene.describe(pack, state, SG.scene.emptySticky()));
    const ctl = new AbortController();
    const host = env.mount();
    const motion = opts && opts.motion ? opts.motion : 'system';
    const session = {
        shell: env.shell, signal: ctl.signal, settings: { motion },
        T: { t: (k) => k, name: (kind, id) => (kind === 'place' ? 'Der ' + id : id) }
    };
    const art = SG.art.create('probe', (opts && opts.assets) || { art: [], atlas: false }, ctl.signal);
    const stage = SG.stage.create(host, session, art);
    env.setSize(stage.canvas, 640, 360);
    const scene = (patch) => Object.assign(plain(base), patch || {});
    return { env, SG, pack, state, base, scene, stage, art, ctl, host, ctx: stage.canvas.getContext('2d'), session };
}

// Waits for a promise that depends on the fake clock (fetch, image load).
async function got(env, promise) {
    let done = false;
    let value;
    promise.then((v) => { value = v; done = true; });
    for (let i = 0; i < 40 && !done; i += 1) await env.elapse(5);
    assert.ok(done, 'promise did not settle');
    return value;
}

const spec = (SG, type, extra) => {
    const params = { maxParticles: 400 };
    const defs = SG.scene.FX_TYPES[type].params;
    for (const k of Object.keys(defs)) params[k] = Array.isArray(defs[k].def) ? defs[k].def.slice() : defs[k].def;
    return { id: type, type, pass: SG.scene.FX_TYPES[type].pass, params: Object.assign(params, extra || {}) };
};

await check('missing picture paints a backdrop with three or more fills', () => {
    const { env, SG, scene, stage, ctx } = setup();
    const s = scene();
    stage.show(s, { fadeMs: 0 });
    env.frames(3);
    assert.ok(stage.frames() >= 1);
    const plateDraw = ctx.images.find((a) => a[0] && a[0].tagName === 'CANVAS' && a[0] !== stage.canvas);
    assert.ok(plateDraw, 'the stage draws the cached plate');
    const plateCtx = plateDraw[0].getContext('2d');
    assert.ok(plateCtx.distinctFillStyles().length >= 3, 'plate fill styles: ' + plateCtx.distinctFillStyles().length);

    const paint = (seed, title) => {
        const c = SG.kit.canvas(640, 360);
        const g = c.getContext('2d');
        SG.stagePaint.backdrop(g, 640, 360, { look: s.look, seed, title });
        return g;
    };
    const a = paint(s.seed, 'Der Steg');
    assert.ok(a.distinctFillStyles().length >= 3);
    assert.ok(a.distinctColors().length >= 3);
    assert.deepEqual(plain(paint(s.seed, 'Der Steg').fills.map((f) => f.key)), plain(a.fills.map((f) => f.key)), 'same place, same picture');
    const keys = new Set();
    for (const seed of ['place:steg:', 'place:haus:', 'place:ufer:', 'place:keller:', 'place:turm:', 'place:wald:']) {
        keys.add(paint(seed, '').fills.map((f) => f.key).join('|'));
    }
    assert.equal(keys.size, 6, 'different places look different');
    const texts = paint(s.seed, 'x'.repeat(100)).ofOp('fillText').map((c) => c.args[0]);
    assert.ok(texts.length > 0 && texts.every((t) => Array.from(t).length <= 60), 'title text is capped');
    assert.equal(paint(s.seed, '').count('fillText'), 0, 'no text without a title');
    // covers, ornaments and glyphs paint too
    const cv = SG.kit.canvas(240, 320);
    SG.stagePaint.cover(cv, { look: s.look, title: 'Die letzte Faehre', seed: 'cover' });
    assert.ok(cv.getContext('2d').distinctFillStyles().length >= 3);
    for (const kind of SG.scene.ORNAMENTS) {
        const oc = SG.kit.canvas(240, 22);
        SG.stagePaint.ornament(oc, kind, s.look);
        assert.ok(oc.getContext('2d').count('stroke') > 0, kind);
    }
    const gc = SG.kit.canvas(28, 28);
    SG.stagePaint.glyph(gc, 'ruf', 'wort_a', s.look);
    assert.ok(gc.getContext('2d').count('stroke') >= 2);
});

await check('idle stage requests no frames; running stage caps at 30 fps', () => {
    const idle = setup();
    idle.stage.show(idle.scene({ fx: [], sprites: [] }), { fadeMs: 0 });
    idle.env.frames(4);
    const drawn = idle.stage.frames();
    const requested = idle.env.frameRequests;
    assert.ok(drawn >= 1);
    idle.env.advance(3000);
    assert.equal(idle.env.frameRequests, requested, 'no frame requested while nothing moves');
    assert.equal(idle.stage.frames(), drawn);
    assert.equal(idle.env.pendingFrames(), 0);

    const run = setup();
    run.stage.show(run.scene(), { fadeMs: 0 });
    assert.ok(run.scene().fx.some((f) => f.type === 'fog'), 'the probe place has fog');
    run.env.advance(500);
    const before = run.stage.frames();
    run.env.advance(1000);
    const per = run.stage.frames() - before;
    assert.ok(per <= 30 && per >= 25, 'frames in one second: ' + per);
    run.env.advance(181000);
    const b2 = run.stage.frames();
    run.env.advance(1000);
    const slow = run.stage.frames() - b2;
    assert.ok(slow <= 11 && slow >= 8, 'idle frames in one second: ' + slow);
    run.stage.dispose();
    run.env.advance(100);
    assert.equal(run.env.pendingFrames(), 0, 'dispose cancels the loop');

    // A glitch-only scene draws only while a burst runs; the next burst waits on a timer.
    const glitch = setup();
    glitch.stage.show(glitch.scene({ fx: [spec(glitch.SG, 'glitch')], sprites: [], drift: false, image: null }), { fadeMs: 0 });
    glitch.env.advance(500);
    const g0 = glitch.stage.frames();
    glitch.env.advance(60000);
    const gDrawn = glitch.stage.frames() - g0;
    assert.ok(gDrawn >= 1 && gDrawn < 150, 'glitch frames in 60 s: ' + gDrawn + ' (bursts only)');
    glitch.stage.dispose();
    glitch.env.advance(100);
    assert.equal(glitch.env.pendingTimers(), 0, 'dispose cancels the burst timer');
    const gReq = glitch.env.frameRequests;
    glitch.env.advance(120000);
    assert.equal(glitch.env.frameRequests, gReq);

    const still = setup({ motion: 'reduced' });
    still.stage.show(still.scene({ fx: [spec(still.SG, 'glitch')], sprites: [], drift: false, image: null }), { fadeMs: 0 });
    still.env.advance(500);
    const r0 = still.env.frameRequests;
    still.env.advance(120000);
    assert.equal(still.env.frameRequests, r0, 'no bursts in reduced motion');

    // The timer goes with the effect when the next scene drops it.
    const swap = setup();
    swap.stage.show(swap.scene({ fx: [spec(swap.SG, 'glitch')], sprites: [], drift: false, image: null }), { fadeMs: 0 });
    swap.env.advance(200);
    swap.stage.update(swap.scene({ fx: [], sprites: [], drift: false, image: null }));
    swap.env.advance(2000);
    const w0 = swap.env.frameRequests;
    swap.env.advance(120000);
    assert.equal(swap.env.frameRequests, w0, 'a removed glitch does not wake the stage');
});

await check('inactive stops frames, active redraws once', () => {
    const run = setup();
    run.stage.show(run.scene(), { fadeMs: 0 });
    run.env.advance(300);
    run.env.setActive(false);
    run.env.advance(500);
    const requested = run.env.frameRequests;
    const drawn = run.stage.frames();
    run.env.advance(2000);
    assert.equal(run.env.frameRequests, requested, 'no frame requests while inactive');
    assert.equal(run.stage.frames(), drawn);
    run.env.setActive(true);
    run.env.advance(600);
    assert.ok(run.stage.frames() > drawn, 'resumes after the shell is active again');

    const idle = setup();
    idle.stage.show(idle.scene({ fx: [], sprites: [] }), { fadeMs: 0 });
    idle.env.advance(300);
    const base = idle.stage.frames();
    idle.stage.setActive(false);
    idle.env.advance(1000);
    assert.equal(idle.stage.frames(), base);
    idle.stage.setActive(true);
    idle.env.advance(1000);
    assert.equal(idle.stage.frames(), base + 1, 'one redraw on return');
    idle.env.advance(1000);
    assert.equal(idle.stage.frames(), base + 1);

    // After dispose a public call starts no timer.
    const gone = setup();
    gone.stage.show(gone.scene({ fx: [], sprites: [] }), { fadeMs: 0 });
    gone.env.advance(300);
    gone.stage.dispose();
    gone.env.advance(100);
    const timers = gone.env.pendingTimers();
    gone.stage.card('late', 1000);
    gone.stage.hover('late');
    gone.stage.setMeter('tide', 1);
    assert.equal(gone.env.pendingTimers(), timers, 'card after dispose starts no timer');
    assert.equal(gone.env.pendingFrames(), 0);
});

await check('reduced motion: no particle draws, short fade', async () => {
    const fxScene = (t) => t.scene({
        fx: [spec(t.SG, 'rain'), spec(t.SG, 'fog'), spec(t.SG, 'candle')].map((d) => ({ ...d }))
    });
    const full = setup();
    full.stage.show(fxScene(full), { fadeMs: 0 });
    full.env.advance(300);
    assert.ok(full.ctx.count('stroke') > 0, 'rain strokes in full motion');

    const red = setup({ motion: 'reduced' });
    red.stage.show(fxScene(red), { fadeMs: 0 });
    red.env.advance(300);
    assert.equal(red.ctx.count('stroke'), 0, 'no rain in reduced motion');
    assert.ok(red.ctx.images.some((a) => a[0] && a[0].width === 512), 'fog is drawn as one still frame');
    const requested = red.env.frameRequests;
    red.env.advance(2000);
    assert.equal(red.env.frameRequests, requested, 'nothing moves, no frames');

    // a short fade: 450 ms asked, at most 120 ms taken
    let done = false;
    red.stage.show(red.scene({ seed: 'place:haus:' }), { fadeMs: 450 }).then(() => { done = true; });
    await red.env.elapse(150);
    assert.equal(done, true, 'reduced fade ends within 150 ms');
    let slowDone = false;
    full.stage.show(full.scene({ seed: 'place:haus:' }), { fadeMs: 450 }).then(() => { slowDone = true; });
    await full.env.elapse(150);
    assert.equal(slowDone, false);
    await full.env.elapse(400);
    assert.equal(slowDone, true);
    // the setting can change at run time
    full.stage.setReduced(true);
    const before = full.ctx.count('stroke');
    full.env.advance(300);
    assert.equal(full.ctx.count('stroke'), before);
});

await check('grade presets and story overrides', () => {
    const { env, SG, pack, scene, stage, ctx } = setup();
    const g = SG.stageGrade;
    assert.deepEqual(plain(g.resolve(pack, 'night')), plain(SG.scene.GRADE_PRESETS.night));
    assert.equal(g.resolve(pack, 'nope'), null);
    assert.equal(g.resolve(pack, null), null);
    const own = { story: { grades: {
        night: { tint: '#112233', mode: 'screen', amount: 0.5, vignette: 7, desat: 'x', evil: 1 },
        broken: { tint: 'red', mode: 'xor', amount: -3 }
    } } };
    const night = g.resolve(own, 'night');
    assert.equal(night.tint, '#112233');
    assert.equal(night.mode, 'screen');
    assert.equal(night.vignette, 1);
    assert.equal(night.desat, 0);
    assert.equal(night.evil, undefined);
    const broken = g.resolve(own, 'broken');
    assert.equal(broken.mode, 'multiply');
    assert.equal(broken.amount, 0);
    assert.equal(g.resolve(own, 'dusk').tint, '#ff9a5a', 'presets stay available');
    const half = g.mix(g.resolve(pack, 'dusk'), g.resolve(pack, 'night'), 0.5);
    assert.ok(Math.abs(half.amount - 0.4) < 1e-9);
    assert.ok(Math.abs(half.vignette - 0.3) < 1e-9);
    assert.equal(g.mix(null, g.resolve(pack, 'night'), 0).amount, 0);
    assert.equal(g.mix(g.resolve(pack, 'night'), null, 1).amount, 0);
    assert.equal(g.mix(g.resolve(pack, 'dusk'), g.resolve(pack, 'night'), 1).tint, '#1a2a4a');

    const c = SG.kit.canvas(100, 60).getContext('2d');
    g.apply(c, 100, 60, g.resolve(pack, 'candle'), 0);
    const tint = c.fills.find((f) => f.key === '#ffb060');
    assert.ok(tint && tint.alpha > 0.3 && tint.alpha < 0.42, 'candle tint with flicker');
    assert.ok(c.fills.some((f) => f.op === 'fillRect' && typeof f.style === 'object'), 'vignette gradient');
    assert.equal(c.globalCompositeOperation, 'source-over');

    // the stage uses the pack's overrides, and cues mix the grade over time
    stage.setPack(own);
    stage.show(scene({ grade: 'night', fx: [] }), { fadeMs: 0 });
    env.frames(3);
    assert.ok(ctx.fills.some((f) => f.style === '#112233'), 'story grade reaches the canvas');
    stage.update(scene({ grade: null, fx: [] }));
    env.advance(600);
    ctx.clearCalls();
    env.frames(4);
    const mid = ctx.fills.filter((f) => f.style === '#112233');
    assert.ok(mid.length > 0 && mid.every((f) => f.alpha > 0.05 && f.alpha < 0.45), 'half way the tint is weaker than before');
    env.advance(1500);
    ctx.clearCalls();
    env.frames(2);
    assert.ok(!ctx.fills.some((f) => f.style === '#112233'), 'the grade is gone after the mix');
});

await check('every fx type creates and draws in its pass', () => {
    const { env, SG, scene, stage, ctx } = setup();
    const types = Object.keys(SG.scene.FX_TYPES);
    assert.equal(types.length, 10);
    for (const type of types) {
        const extra = type === 'glitch' ? { rate: 2 } : type === 'dust' ? { beam: [0.2, 0.1, 0.3, 0.6] } : {};
        const fx = SG.stageFx.create(spec(SG, type, extra), 'place:steg:');
        assert.equal(fx.type, type);
        assert.equal(fx.pass, SG.scene.FX_TYPES[type].pass, type);
        const c = SG.kit.canvas(320, 180).getContext('2d');
        for (let i = 0; i < 60; i++) {
            env.advance(100);   // glitch bursts come from a timer
            fx.update(0.1);
            fx.draw(c, 320, 180, { t: i * 100, reduced: false, alpha: 1, meters: {} });
        }
        assert.ok(c.calls.length > 0, type + ' draws');
        assert.equal(typeof fx.moving, 'boolean');
    }
    // the particle budget is kept
    const rain = SG.stageFx.create(spec(SG, 'rain', { density: 1, maxParticles: 50 }), 's');
    const rc = SG.kit.canvas(320, 180).getContext('2d');
    rain.draw(rc, 320, 180, { t: 0, reduced: false, alpha: 1, meters: {} });
    assert.equal(rc.count('moveTo'), 50);
    assert.equal(SG.stageFx.create({ type: 'nope', params: {} }, 's'), null);

    // the waterline follows its meter through the levels
    const wl = SG.stageFx.create(spec(SG, 'waterline', { meter: 'pegel', levels: [0.9, 0.6, null, 0.3], wave: 0 }), 's');
    const wc = SG.kit.canvas(100, 100).getContext('2d');
    wl.draw(wc, 100, 100, { t: 0, reduced: false, alpha: 1, meters: { pegel: 1 } });
    assert.equal(wc.ofOp('fill')[0] && Math.round(wc.ofOp('moveTo')[0].args[1]), 100);
    const top = wc.ofOp('lineTo')[0].args[1];
    assert.ok(Math.abs(top - 60) < 1e-6, 'level 1 sits at y 0.6, got ' + top);

    // the stage draws back, then front, then post effects
    const defs = [spec(SG, 'candle'), spec(SG, 'rain'), spec(SG, 'fog')];
    stage.show(scene({ fx: defs }), { fadeMs: 0 });
    env.frames(3);
    const calls = ctx.calls;
    const fog = calls.findIndex((c) => c.op === 'drawImage' && c.args[0] && c.args[0].width === 512);
    const rainAt = calls.findIndex((c) => c.op === 'stroke');
    const candle = calls.findIndex((c, i) => i > rainAt && c.op === 'fillRect' && c.fillStyle && typeof c.fillStyle === 'object');
    assert.ok(fog >= 0 && rainAt > fog && candle > rainAt, [fog, rainAt, candle].join(' '));
});

const ATLAS = {
    version: 1,
    sheets: {
        guide: {
            file: 'guide.webp', w: 128, h: 64, cols: 2, rows: 1, cw: 64, ch: 64, pivot: 'feet', refH: 300, default: 'idle',
            clips: { idle: { frames: 2, ms: 100, loop: true } },
            frames: [[0, 0, 64, 64, 0, 0], [64, 0, 64, 64, 0, 0]]
        },
        ghost: { file: 'ghost.webp', w: 64, h: 64, cols: 1, rows: 1, cw: 64, ch: 64 }
    }
};
const ART = '/3d/aura-saga/v1/probe/art/';

await check('hotspot and sprite hit test by normalised coords', async () => {
    const t = setup({ assets: { art: ['guide'], atlas: true } });
    const { env, SG, scene, stage, art } = t;
    env.json(ART + 'atlas.json', ATLAS);
    env.images.set(ART + 'guide.webp', { w: 128, h: 64 });
    assert.equal(await got(env, art.sheet('guide')), true);
    const sprite = { key: 'p0', sheet: 'guide', clip: null, x: 0.5, y: 0.9, layer: 1, scale: 1, flip: false, h: null, hit: { kind: 'person', id: 'fuehrer' } };
    const spots = [
        { kind: 'thing', id: 'fluss', rect: [0.1, 0.5, 0.2, 0.2] },
        { kind: 'exit', id: 'n', rect: [0.45, 0.4, 0.2, 0.3] }
    ];
    const lay = SG.stageSprites.layout({ sprites: [sprite] }, art, 1600, 900);
    assert.equal(lay.items.length, 1);
    assert.equal(lay.items[0].ready, true);
    const [bx, by, bwid, bht] = lay.items[0].box;
    assert.ok(Math.abs(bht - 300) < 1e-6 && Math.abs(bx + bwid / 2 - 800) < 1e-6 && Math.abs(by + bht - 810) < 1e-6, 'feet pivot, refH 300 on a 900 frame');
    const hit = (x, y) => SG.stageSprites.hit(lay, spots, x * 1600, y * 900, 1600, 900);
    assert.deepEqual(plain(hit(0.2, 0.6)), { kind: 'thing', id: 'fluss' });
    assert.deepEqual(plain(hit(0.5, 0.8)), { kind: 'person', id: 'fuehrer' });
    assert.deepEqual(plain(hit(0.5, 0.45)), { kind: 'exit', id: 'n' }, 'hotspots win over sprites');
    assert.equal(hit(0.9, 0.1), null);
    assert.equal(hit(0.05, 0.95), null);
    assert.equal(SG.stageSprites.animated(lay), true);
    assert.deepEqual(plain(SG.stageSprites.boxOf(lay, spots, { kind: 'thing', id: 'fluss' }, 1600, 900)), [160, 450, 320, 180]);

    // frames and drawing
    assert.equal(art.frameAt('guide:idle', 0), 0);
    assert.equal(art.frameAt('guide:idle', 100), 1);
    assert.equal(art.frameAt('guide', 250), 0);
    const c = SG.kit.canvas(1600, 900).getContext('2d');
    SG.stageSprites.draw(c, lay, 1, 100, {});
    assert.equal(c.images.length, 1);
    assert.deepEqual(plain(c.images[0].slice(1, 5)), [64, 0, 64, 64]);
    SG.stageSprites.draw(c, lay, 1, 100, { reduced: true });
    assert.deepEqual(plain(c.images[1].slice(1, 5)), [0, 0, 64, 64], 'reduced motion holds frame 0');
    SG.stageSprites.draw(c, lay, 0, 0, {});
    assert.equal(c.images.length, 2, 'only the asked layer');
    const missing = SG.stageSprites.layout({ sprites: [{ ...sprite, sheet: 'unknown' }] }, art, 1600, 900);
    assert.equal(missing.items[0].ready, false);
    assert.equal(SG.stageSprites.hit(missing, [], 800, 700, 1600, 900), null);
    SG.stageSprites.draw(c, missing, 1, 0, {});
    assert.equal(c.images.length, 2, 'a sprite without sheet draws nothing');

    // the stage reports hits to the widgets: hover, leave and click
    const seen = [];
    stage.onHit((h, button, x, y) => seen.push([h && h.id, button, x, y]));
    stage.show(scene({ sprites: [sprite], hotspots: spots }), { fadeMs: 0 });
    await env.settle();
    env.frames(2);
    env.fire(stage.canvas, 'pointermove', { clientX: 128, clientY: 216 });
    env.fire(stage.canvas, 'pointermove', { clientX: 130, clientY: 218 });
    assert.deepEqual(seen, [['fluss', -1, 128, 216]], 'hover reports once per change');
    env.fire(stage.canvas, 'click', { clientX: 128, clientY: 216, button: 0 });
    assert.deepEqual(seen[1], ['fluss', 0, 128, 216]);
    env.fire(stage.canvas, 'click', { clientX: 600, clientY: 10, button: 0 });
    assert.equal(seen.length, 2, 'a click on nothing reports nothing');
    env.fire(stage.canvas, 'pointerleave', {});
    assert.deepEqual(seen[2], [null, -1, 0, 0]);
    env.fire(stage.canvas, 'pointermove', { clientX: 320, clientY: 290 });
    assert.equal(seen[3][0], 'fuehrer');
    stage.hover('Der Fuehrer');
    assert.equal(env.find(stage.el, 'sg-hot-label').textContent, 'Der Fuehrer');
    stage.hover(null);
    assert.equal(env.find(stage.el, 'sg-hot-label').hasAttribute('hidden'), true);
    stage.card('Kapitel eins', 1600);
    const card = env.find(stage.el, 'sg-card');
    assert.equal(card.hasAttribute('hidden'), false);
    env.advance(1700);
    assert.equal(card.hasAttribute('hidden'), true);
    // without hotspots and sprites the stage is not clickable
    stage.update(scene({ sprites: [], hotspots: [], seed: scene().seed }));
    seen.length = 0;
    env.fire(stage.canvas, 'click', { clientX: 128, clientY: 216, button: 0 });
    assert.equal(seen.length, 0);
});

await check('art requests only listed files', async () => {
    const t = setup({ assets: { art: ['cover', 'guide', 'broken', 'ending_gut'], atlas: true } });
    const { env, SG, art } = t;
    env.json(ART + 'atlas.json', ATLAS);
    for (const f of ['cover', 'guide', 'ending_gut']) env.images.set(ART + f + '.webp', { w: 1600, h: 900 });
    env.images.set(ART + 'broken.webp', { error: true });
    env.images.set(ART + 'unlisted.webp', { w: 10, h: 10 });

    assert.ok(await got(env, art.picture('cover')));
    assert.ok(await got(env, art.cover()));
    assert.ok(await got(env, art.ending('gut')));
    assert.equal(await got(env, art.picture('broken')), null);
    assert.equal(await got(env, art.picture('broken')), null);
    assert.equal(await got(env, art.picture('unlisted')), null);
    assert.equal(await got(env, art.picture(null)), null);
    assert.equal(await got(env, art.picture('../cover')), null);
    assert.equal(await got(env, art.picture('Cover')), null);
    assert.equal(await got(env, art.ending('boese')), null);
    assert.equal(await got(env, art.sheet('ghost')), false, 'a sheet file that the shelf does not list');
    assert.equal(await got(env, art.sheet('nosuch')), false);
    assert.equal(await got(env, art.sheet('guide')), true);
    assert.equal(await got(env, art.sheet('guide')), true);
    const asked = env.images.requests.map((u) => u.split('?')[0].slice(ART.length)).sort();
    assert.deepEqual(asked, ['broken.webp', 'cover.webp', 'ending_gut.webp', 'guide.webp'], 'each listed file once, nothing else');
    assert.deepEqual([...new Set(env.fetches.map((f) => f.path))], [ART + 'atlas.json']);
    assert.equal(env.fetches.length, 1, 'the atlas is fetched once');

    // no atlas in the shelf entry: no request at all
    const quiet = setup({ assets: { art: [], atlas: false } });
    assert.equal(await got(quiet.env, quiet.art.atlas()), null);
    assert.equal(await got(quiet.env, quiet.art.sheet('guide')), false);
    assert.equal(await got(quiet.env, quiet.art.cover()), null);
    assert.equal(quiet.env.fetches.length + quiet.env.images.requests.length, 0);

    // a broken atlas is a failed load, not an error
    const bad = setup({ assets: { art: ['guide'], atlas: true } });
    bad.env.json(ART + 'atlas.json', { version: 2, sheets: {} });
    assert.equal(await got(bad.env, bad.art.atlas()), null);
    assert.equal(await got(bad.env, bad.art.sheet('guide')), false);
    bad.env.images.set(ART + 'guide.webp', { w: 1, h: 1 });
    assert.equal(bad.env.images.requests.length, 0);
    assert.equal(bad.art.frameAt('guide:idle', 500), 0);
    assert.equal(bad.art.drawFrame(SG.kit.canvas(10, 10).getContext('2d'), 'guide', 0, 5, 5, 10), false);

    // the stage loads a listed picture and falls back to the plate when it fails
    const pic = setup({ assets: { art: ['steg', 'weg'], atlas: false } });
    pic.env.images.set(ART + 'steg.webp', { w: 1600, h: 900 });
    pic.env.images.set(ART + 'weg.webp', { error: true });
    pic.stage.show(pic.scene({ image: 'steg' }), { fadeMs: 0 });
    await pic.env.settle();
    pic.env.advance(100);
    assert.ok(pic.ctx.images.some((a) => a[0] && a[0].naturalWidth === 1600), 'the picture is drawn');
    pic.ctx.clearCalls();
    pic.stage.show(pic.scene({ image: 'weg', seed: 'place:haus:' }), { fadeMs: 0 });
    await pic.env.settle();
    pic.env.advance(100);
    assert.ok(pic.ctx.images.some((a) => a[0] && a[0].tagName === 'CANVAS' && a[0] !== pic.stage.canvas), 'a failed picture shows the backdrop');
    assert.deepEqual(pic.env.images.requests.map((u) => u.split('?')[0].slice(ART.length)).sort(), ['steg.webp', 'weg.webp']);
});

summary();
```

- [ ] **Step 2: Run the suite and see it fail**

It fails because the modules of this task are still the empty stubs of Task 1.

Run: `node scripts/test-aura-saga-stage.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL missing picture paints a backdrop with three or more fills`

- [ ] **Step 3: Write `art.js`: pictures, atlas, frame timing**

File: `ui/js/desktop/apps/aura-saga/art.js`

```js
/* AuraSaga art: picture and atlas loading, frame timing and negative cache. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const NAME_RE = /^[a-z0-9_-]{1,64}$/;
    const FILE_RE = /^[a-z0-9_-]{1,64}\.webp$/;
    const CLIP_RE = /^[a-z0-9_]{1,40}$/;
    const MAX_SHEETS = 32;
    const MAX_FRAMES = 256;
    const MAX_SIDE = 4096;

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function int(v, lo, hi, def) {
        return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : def;
    }

    // Frame entries are [sx, sy, sw, sh, ox, oy]: the source rectangle in the sheet and where it sits inside the cell.
    function cleanFrames(raw, w, h, cols, rows, cw, ch) {
        const out = [];
        if (Array.isArray(raw)) {
            raw.slice(0, MAX_FRAMES).forEach(function (f) {
                if (!Array.isArray(f) || f.length < 4 || !f.every(function (n) { return typeof n === 'number' && Number.isFinite(n); })) return;
                const sx = Math.max(0, Math.round(f[0]));
                const sy = Math.max(0, Math.round(f[1]));
                const sw = Math.round(f[2]);
                const sh = Math.round(f[3]);
                if (sw < 1 || sh < 1 || sx + sw > w || sy + sh > h) return;
                out.push([sx, sy, sw, sh, Math.max(0, Math.round(f[4] || 0)), Math.max(0, Math.round(f[5] || 0))]);
            });
            if (out.length) return out;
        }
        // without a frame list the sheet is a plain grid of cells
        for (let r = 0; r < rows && out.length < MAX_FRAMES; r++) {
            for (let c = 0; c < cols && out.length < MAX_FRAMES; c++) {
                if ((c + 1) * cw <= w && (r + 1) * ch <= h) out.push([c * cw, r * ch, cw, ch, 0, 0]);
            }
        }
        return out;
    }

    // A clip lists frame indices: `frames` is a count (from `from`) or a list of indices.
    function cleanClip(raw, count) {
        if (raw === null || typeof raw !== 'object') return null;
        let idx = [];
        if (Array.isArray(raw.frames)) {
            idx = raw.frames.filter(function (n) { return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < count; }).slice(0, 64);
        } else {
            const from = int(raw.from, 0, count - 1, 0);
            const n = int(raw.frames, 1, 64, 1);
            for (let i = 0; i < n && from + i < count; i++) idx.push(from + i);
        }
        if (!idx.length) return null;
        return { idx: idx, ms: int(raw.ms, 40, 2000, 120), loop: raw.loop !== false };
    }

    function cleanSheet(raw) {
        if (raw === null || typeof raw !== 'object' || typeof raw.file !== 'string' || !FILE_RE.test(raw.file)) return null;
        const w = int(raw.w, 1, MAX_SIDE, 0);
        const h = int(raw.h, 1, MAX_SIDE, 0);
        const cols = int(raw.cols, 1, 64, 1);
        const rows = int(raw.rows, 1, 64, 1);
        const cw = int(raw.cw, 1, MAX_SIDE, 0);
        const ch = int(raw.ch, 1, MAX_SIDE, 0);
        if (!w || !h || !cw || !ch) return null;
        const frames = cleanFrames(raw.frames, w, h, cols, rows, cw, ch);
        if (!frames.length) return null;
        const clips = Object.create(null);
        let first = '';
        if (raw.clips !== null && typeof raw.clips === 'object') {
            Object.keys(raw.clips).slice(0, 32).forEach(function (name) {
                const c = CLIP_RE.test(name) ? cleanClip(raw.clips[name], frames.length) : null;
                if (c) {
                    clips[name] = c;
                    if (!first) first = name;
                }
            });
        }
        if (!first) {
            clips.idle = { idx: [0], ms: 120, loop: true };
            first = 'idle';
        }
        return {
            file: raw.file, w: w, h: h, cw: cw, ch: ch, frames: frames, clips: clips,
            pivot: raw.pivot === 'center' ? 'center' : 'feet',
            refH: typeof raw.refH === 'number' && Number.isFinite(raw.refH) ? Math.max(8, Math.min(2000, raw.refH)) : ch,
            default: typeof raw.default === 'string' && own(clips, raw.default) ? raw.default : first,
            lazy: raw.lazy === true
        };
    }

    function cleanAtlas(raw) {
        if (raw === null || typeof raw !== 'object' || raw.version !== 1 || raw.sheets === null || typeof raw.sheets !== 'object') return null;
        const sheets = Object.create(null);
        Object.keys(raw.sheets).slice(0, MAX_SHEETS).forEach(function (id) {
            const s = NAME_RE.test(id) ? cleanSheet(raw.sheets[id]) : null;
            if (s) sheets[id] = s;
        });
        return { sheets: sheets };
    }

    function listOf(assets) {
        const set = Object.create(null);
        const names = assets && Array.isArray(assets.art) ? assets.art : [];
        names.slice(0, 256).forEach(function (n) {
            if (typeof n === 'string' && NAME_RE.test(n)) set[n] = true;
        });
        return set;
    }

    // Requests only what the story's shelf entry lists (`assets` = { art: [names], atlas: boolean }). Every result,
    // failures included, is cached for the session, and no function throws.
    function create(storyId, assets, signal) {
        const listed = listOf(assets);
        const atlasListed = !!(assets && assets.atlas === true);
        const pictures = Object.create(null);
        const sheets = Object.create(null);
        const images = Object.create(null);
        let atlasPromise = null;
        let atlasValue = null;

        function picture(id) {
            if (typeof id !== 'string' || !NAME_RE.test(id) || listed[id] !== true) return Promise.resolve(null);
            if (own(pictures, id)) return pictures[id];
            const url = SG.net.paths.art(storyId, id);
            pictures[id] = url ? SG.net.image(url, { signal: signal }).then(function (r) { return r.ok ? r.value : null; }) : Promise.resolve(null);
            return pictures[id];
        }

        function atlas() {
            if (!atlasListed) return Promise.resolve(null);
            if (atlasPromise) return atlasPromise;
            const url = SG.net.paths.art(storyId, 'atlas');
            atlasPromise = url ? SG.net.json(url, { signal: signal }).then(function (r) {
                atlasValue = r.ok ? cleanAtlas(r.value) : null;
                return atlasValue;
            }) : Promise.resolve(null);
            return atlasPromise;
        }

        // Resolves true when the sheet's image is loaded and its description is usable.
        function sheet(id) {
            if (typeof id !== 'string' || !NAME_RE.test(id)) return Promise.resolve(false);
            if (own(sheets, id)) return sheets[id];
            sheets[id] = atlas().then(function (a) {
                if (!a || !own(a.sheets, id)) return false;
                const file = a.sheets[id].file;
                const bare = file.slice(0, -5);
                if (listed[bare] !== true) return false;
                const url = SG.net.paths.art(storyId, file);
                if (!url) return false;
                return SG.net.image(url, { signal: signal }).then(function (r) {
                    if (!r.ok) return false;
                    images[id] = r.value;
                    return true;
                });
            }, function () { return false; });
            return sheets[id];
        }

        // The cleaned description of a sheet whose image is loaded, else null.
        function info(id) {
            return atlasValue && own(images, id) && own(atlasValue.sheets, id) ? atlasValue.sheets[id] : null;
        }

        // clipKey is '<sheet>' (default clip) or '<sheet>:<clip>'. Returns the index into the sheet's frame list.
        function frameAt(clipKey, t) {
            const cut = typeof clipKey === 'string' ? clipKey.indexOf(':') : -1;
            const sid = cut < 0 ? clipKey : clipKey.slice(0, cut);
            const s = info(sid);
            if (!s) return 0;
            const name = cut < 0 ? s.default : clipKey.slice(cut + 1);
            const clip = own(s.clips, name) ? s.clips[name] : s.clips[s.default];
            const time = typeof t === 'number' && Number.isFinite(t) && t > 0 ? t : 0;
            const step = Math.floor(time / clip.ms);
            return clip.idx[clip.loop ? step % clip.idx.length : Math.min(step, clip.idx.length - 1)];
        }

        // Draws one frame so that the sheet's pivot sits at (x, y); `h` is the height of a whole cell on the canvas.
        // opts: { flip, alpha }. Draws nothing when the sheet is not loaded.
        function drawFrame(ctx, sheetId, frame, x, y, h, opts) {
            const s = info(sheetId);
            if (!s || !ctx || !(h > 0)) return false;
            const f = s.frames[frame] || s.frames[0];
            const k = h / s.ch;
            const left = -s.cw * k / 2 + f[4] * k;
            const top = (s.pivot === 'feet' ? -s.ch * k : -s.ch * k / 2) + f[5] * k;
            const o = opts || {};
            ctx.save();
            if (typeof o.alpha === 'number') ctx.globalAlpha *= Math.max(0, Math.min(1, o.alpha));
            ctx.translate(x, y);
            if (o.flip) ctx.scale(-1, 1);
            ctx.drawImage(images[sheetId], f[0], f[1], f[2], f[3], left, top, f[2] * k, f[3] * k);
            ctx.restore();
            return true;
        }

        function cover() { return picture('cover'); }

        function ending(id) {
            return typeof id === 'string' && NAME_RE.test(id) ? picture('ending_' + id) : Promise.resolve(null);
        }

        return { picture: picture, atlas: atlas, sheet: sheet, info: info, frameAt: frameAt, drawFrame: drawFrame, cover: cover, ending: ending };
    }

    SG.art = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Write `stage-paint.js`: backdrop, covers, ornaments, word glyphs**

File: `ui/js/desktop/apps/aura-saga/stage-paint.js`

```js
/* AuraSaga stage-paint: the designed look without pictures: backdrop plate, covers, ornaments and word glyphs. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const HEX = /^#[0-9a-fA-F]{6}$/;
    const TAU = Math.PI * 2;
    const MAX_TITLE = 60;
    const CACHE_MAX = 6;
    const FONTS = Object.freeze({
        serif: 'Georgia, "Times New Roman", serif',
        humanist: '"Segoe UI", "Gill Sans", Candara, sans-serif',
        grotesk: 'Arial, "Helvetica Neue", sans-serif',
        mono: 'Consolas, "Courier New", monospace',
        slab: 'Rockwell, "Courier New", serif'
    });
    const FALLBACK_PALETTE = { ink: '#1d2730', paper: '#d9d2c2', accent: '#b4643c', shade: '#3a4a58', glow: '#f2c879' };

    // ---- colour helpers ---------------------------------------------------------------------

    function rgb(hex) {
        if (typeof hex !== 'string' || !HEX.test(hex)) return [128, 128, 128];
        return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    }

    function mixc(a, b, t) {
        return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }

    function rgba(c, a) {
        return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + (Math.round(a * 1000) / 1000) + ')';
    }

    function palOf(look) {
        const p = look && look.palette ? look.palette : FALLBACK_PALETTE;
        return { ink: rgb(p.ink), paper: rgb(p.paper), accent: rgb(p.accent), shade: rgb(p.shade), glow: rgb(p.glow) };
    }

    function fontOf(look) {
        const t = look && typeof look.type === 'string' ? look.type : 'serif';
        return Object.prototype.hasOwnProperty.call(FONTS, t) ? FONTS[t] : FONTS.serif;
    }

    // Text drawn on a canvas is at most 60 code points.
    function clip(text) {
        return Array.from(typeof text === 'string' ? text : '').slice(0, MAX_TITLE).join('');
    }

    function vgrad(ctx, y0, y1, stops) {
        const g = ctx.createLinearGradient(0, y0, 0, y1);
        for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
        return g;
    }

    function dot(ctx, x, y, r) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
    }

    function hair(ctx, x0, x1, y) {
        ctx.beginPath();
        ctx.moveTo(x0, y);
        ctx.lineTo(x1, y);
        ctx.stroke();
    }

    // ---- ornaments --------------------------------------------------------------------------

    // A centred motif with a hairline on each side, inside the box (x, y, w, h).
    function drawOrnament(ctx, kind, x, y, w, h, color) {
        const cx = x + w / 2;
        const cy = y + h / 2;
        const s = Math.min(h * 0.4, w * 0.2);
        ctx.save();
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = Math.max(1, h / 14);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (kind === 'wave') {
            ctx.beginPath();
            const n = 48;
            for (let i = 0; i <= n; i++) {
                const u = i / n;
                const px = x + w * 0.04 + w * 0.92 * u;
                const py = cy + Math.sin(u * TAU * 3) * s * 0.55 * Math.sin(u * Math.PI);
                if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.stroke();
        } else if (kind === 'circuit') {
            const run = w * 0.3;
            for (let d = -1; d <= 1; d += 2) {
                ctx.beginPath();
                ctx.moveTo(cx + d * s * 0.6, cy);
                ctx.lineTo(cx + d * s * 1.6, cy);
                ctx.lineTo(cx + d * s * 2.1, cy - s * 0.6);
                ctx.lineTo(cx + d * run, cy - s * 0.6);
                ctx.stroke();
                dot(ctx, cx + d * run, cy - s * 0.6, s * 0.14);
                hair(ctx, cx + d * s * 2.4, x + w * (d < 0 ? 0.04 : 0.96), cy + s * 0.5);
            }
            dot(ctx, cx, cy, s * 0.32);
        } else {
            hair(ctx, x + w * 0.04, cx - s * 1.5, cy);
            hair(ctx, cx + s * 1.5, x + w * 0.96, cy);
            ctx.beginPath();
            if (kind === 'knot') {
                ctx.arc(cx - s * 0.4, cy, s * 0.62, 0, TAU);
                ctx.moveTo(cx + s * 1.02, cy);
                ctx.arc(cx + s * 0.4, cy, s * 0.62, 0, TAU);
            } else if (kind === 'star') {
                for (let i = 0; i < 4; i++) {
                    const a = i * Math.PI / 4;
                    ctx.moveTo(cx - Math.cos(a) * s, cy - Math.sin(a) * s);
                    ctx.lineTo(cx + Math.cos(a) * s, cy + Math.sin(a) * s);
                }
            } else if (kind === 'leaf') {
                ctx.moveTo(cx - s, cy);
                ctx.quadraticCurveTo(cx, cy - s * 0.95, cx + s, cy);
                ctx.quadraticCurveTo(cx, cy + s * 0.95, cx - s, cy);
                ctx.moveTo(cx - s, cy);
                ctx.lineTo(cx + s * 0.7, cy);
            } else if (kind === 'frost') {
                for (let i = 0; i < 3; i++) {
                    const a = i * Math.PI / 3;
                    const ax = Math.cos(a) * s;
                    const ay = Math.sin(a) * s;
                    ctx.moveTo(cx - ax, cy - ay);
                    ctx.lineTo(cx + ax, cy + ay);
                    for (let d = -1; d <= 1; d += 2) {
                        const bx = cx + ax * 0.55 * d;
                        const by = cy + ay * 0.55 * d;
                        ctx.moveTo(bx, by);
                        ctx.lineTo(bx + Math.cos(a + 1.05 * d) * s * 0.3, by + Math.sin(a + 1.05 * d) * s * 0.3);
                        ctx.moveTo(bx, by);
                        ctx.lineTo(bx + Math.cos(a - 1.05 * d) * s * 0.3, by + Math.sin(a - 1.05 * d) * s * 0.3);
                    }
                }
            } else {
                ctx.moveTo(cx - s * 0.7, cy);
                ctx.lineTo(cx, cy - s * 0.7);
                ctx.lineTo(cx + s * 0.7, cy);
                ctx.lineTo(cx, cy + s * 0.7);
                ctx.closePath();
            }
            ctx.stroke();
            if (kind === 'rule' || kind === 'star') dot(ctx, cx, cy, s * 0.14);
        }
        ctx.restore();
    }

    function ornament(canvas, kind, look) {
        const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
        if (!ctx) return;
        const w = canvas.width;
        const h = canvas.height;
        const k = SG.scene && SG.scene.ORNAMENTS.indexOf(kind) >= 0 ? kind : 'rule';
        ctx.clearRect(0, 0, w, h);
        drawOrnament(ctx, k, 0, 0, w, h, rgba(palOf(look).accent, 0.85));
    }

    // ---- backdrop pieces --------------------------------------------------------------------

    function cloud(ctx, rg, w, y, col, alpha) {
        const cx = w * (0.1 + 0.8 * rg.next());
        const rx = w * (0.12 + 0.2 * rg.next());
        const ry = rx * (0.045 + 0.04 * rg.next());
        ctx.fillStyle = rgba(col, alpha);
        for (let i = 0; i < 4; i++) {
            ctx.beginPath();
            ctx.ellipse(cx, y, rx * (1 - i * 0.18), ry * (1 - i * 0.15), 0, 0, TAU);
            ctx.fill();
        }
    }

    function ridge(ctx, w, h, rg, baseY, amp, col, haze, alpha) {
        const steps = 72;
        const f1 = 1.1 + rg.next() * 1.5;
        const f2 = 2.6 + rg.next() * 2.4;
        const f3 = 6 + rg.next() * 5;
        const p1 = rg.next() * TAU;
        const p2 = rg.next() * TAU;
        const p3 = rg.next() * TAU;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const n = 0.55 * Math.sin(u * f1 * TAU + p1) + 0.3 * Math.sin(u * f2 * TAU + p2) + 0.15 * Math.sin(u * f3 * TAU + p3);
            ctx.lineTo(u * w, baseY - amp * (0.5 + 0.5 * n));
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = vgrad(ctx, baseY - amp, baseY + amp * 0.5, [[0, rgba(col, alpha)], [1, rgba(mixc(col, haze, 0.6), alpha)]]);
        ctx.fill();
        // soft foot: the ridge dissolves into mist
        ctx.fillStyle = vgrad(ctx, baseY - amp * 0.2, baseY + amp * 0.55, [[0, rgba(haze, 0)], [1, rgba(haze, 0.32)]]);
        ctx.fillRect(0, baseY - amp * 0.2, w, amp * 0.75);
    }

    function tree(ctx, rg, x, baseY, th, col) {
        const pine = rg.next() < 0.5;
        const trunk = pine ? 0.3 : 0.68;
        ctx.fillStyle = col;
        ctx.fillRect(x - th * 0.018, baseY - th * trunk, th * 0.036, th * trunk);
        ctx.beginPath();
        if (pine) {
            for (let i = 0; i < 4; i++) {
                const top = baseY - th * (1 - i * 0.2);
                const half = th * (0.1 + i * 0.07);
                const bot = top + th * 0.34;
                ctx.moveTo(x, top);
                ctx.lineTo(x + half, bot);
                ctx.lineTo(x - half, bot);
                ctx.closePath();
            }
        } else {
            for (let i = 0; i < 5; i++) {
                const r = th * (0.16 + 0.07 * rg.next());
                const px = x + (rg.next() - 0.5) * th * 0.34;
                const py = baseY - th * (0.62 + 0.18 * rg.next());
                ctx.moveTo(px + r, py);
                ctx.arc(px, py, r, 0, TAU);
            }
        }
        ctx.fill();
    }

    function blades(ctx, w, h, rg, topY, col) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(0, h);
        let x = 0;
        while (x < w) {
            const bw = 4 + rg.next() * 9;
            const bh = h * (0.008 + 0.04 * rg.next() * rg.next());
            ctx.lineTo(x, topY);
            ctx.lineTo(x + bw * 0.5 + (rg.next() - 0.5) * bw, topY - bh);
            x += bw;
        }
        ctx.lineTo(w, topY);
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
    }

    function glowAt(ctx, w, h, lx, ly, r, col, a) {
        const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, r);
        g.addColorStop(0, rgba(col, a));
        g.addColorStop(0.35, rgba(col, a * 0.32));
        g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
    }

    function sky(ctx, w, h, rg, c, horizon) {
        const top = mixc(c.shade, c.ink, 0.5);
        const mid = mixc(c.shade, c.haze, 0.45);
        ctx.fillStyle = rgba(mixc(c.ink, c.shade, 0.4), 1);
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = vgrad(ctx, 0, horizon, [[0, rgba(top, 1)], [0.55, rgba(mid, 1)], [1, rgba(mixc(c.haze, c.paper, 0.18), 1)]]);
        ctx.fillRect(0, 0, w, horizon + 1);
        for (let i = 0; i < 4; i++) cloud(ctx, rg, w, horizon * (0.18 + 0.55 * rg.next()), mixc(c.paper, c.glow, 0.5), 0.035 + 0.03 * rg.next());
    }

    // A distant cabin with a lit window: a second, small light that gives the eye somewhere to rest.
    function cabin(ctx, w, h, rg, c) {
        const cw = w * (0.022 + 0.01 * rg.next());
        const x = w * (0.18 + 0.64 * rg.next());
        const y = h * 0.66;
        ctx.fillStyle = rgba(c.ink, 0.82);
        ctx.fillRect(x, y - cw * 0.8, cw, cw * 0.8);
        ctx.beginPath();
        ctx.moveTo(x - cw * 0.12, y - cw * 0.8);
        ctx.lineTo(x + cw * 0.5, y - cw * 1.35);
        ctx.lineTo(x + cw * 1.12, y - cw * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = rgba(mixc(c.glow, c.paper, 0.2), 0.95);
        ctx.fillRect(x + cw * 0.3, y - cw * 0.58, cw * 0.28, cw * 0.28);
        glowAt(ctx, w, h, x + cw * 0.44, y - cw * 0.44, cw * 2.6, c.glow, 0.28);
    }

    function paintLand(ctx, w, h, rg, c, light) {
        sky(ctx, w, h, rg, c, h * 0.62);
        glowAt(ctx, w, h, light.x, light.y, w * 0.55, c.glow, 0.5);
        ctx.fillStyle = rgba(mixc(c.glow, c.paper, 0.6), 0.85);
        dot(ctx, light.x, light.y, h * 0.03);
        for (let i = 0; i < 4; i++) {
            const col = mixc(c.haze, c.ink, 0.28 + i * 0.19);
            ridge(ctx, w, h, rg, h * (0.5 + 0.075 * i), h * (0.1 + 0.03 * i), col, c.haze, 0.96);
            if (i === 2 && rg.next() < 0.6) cabin(ctx, w, h, rg, c);
        }
        const count = 2 + rg.int(3);
        for (let i = 0; i < count; i++) {
            const left = rg.next() < 0.5;
            const x = w * (left ? 0.04 + 0.26 * rg.next() : 0.7 + 0.26 * rg.next());
            tree(ctx, rg, x, h * (0.86 + 0.04 * rg.next()), h * (0.28 + 0.2 * rg.next()), rgba(mixc(c.ink, c.shade, 0.15), 0.94));
        }
        blades(ctx, w, h, rg, h * 0.92, rgba(c.ink, 1));
    }

    function paintWater(ctx, w, h, rg, c, light) {
        const horizon = h * (0.54 + 0.06 * rg.next());
        const ly = Math.min(light.y, horizon - h * 0.04);
        sky(ctx, w, h, rg, c, horizon);
        glowAt(ctx, w, h, light.x, ly, w * 0.5, c.glow, 0.5);
        ctx.fillStyle = rgba(mixc(c.glow, c.paper, 0.6), 0.85);
        dot(ctx, light.x, ly, h * 0.026);
        ridge(ctx, w, h, rg, horizon + h * 0.004, h * 0.07, mixc(c.haze, c.shade, 0.45), c.haze, 0.9);
        ridge(ctx, w, h, rg, horizon + h * 0.012, h * 0.04, mixc(c.haze, c.ink, 0.4), c.haze, 0.85);
        ctx.fillStyle = vgrad(ctx, horizon, h, [[0, rgba(mixc(c.haze, c.shade, 0.35), 1)], [0.5, rgba(mixc(c.shade, c.ink, 0.35), 1)], [1, rgba(c.ink, 1)]]);
        ctx.fillRect(0, horizon + h * 0.012, w, h - horizon);
        // the light's reflection and ripple lines, denser and wider towards the viewer
        for (let i = 0; i < 70; i++) {
            const u = rg.next();
            const y = horizon + h * 0.02 + (h - horizon) * u * u;
            const len = w * (0.01 + 0.05 * u) * (0.4 + rg.next());
            const x = light.x + (rg.next() - 0.5) * w * 0.1 * (0.3 + u) - len / 2;
            ctx.fillStyle = rgba(c.glow, 0.05 + 0.2 * (1 - u) * rg.next());
            ctx.fillRect(x, y, len, 1 + u * 2);
            ctx.fillStyle = rgba(c.paper, 0.025 + 0.04 * rg.next());
            ctx.fillRect(w * rg.next(), y, w * (0.03 + 0.12 * rg.next()), 1 + u * 1.5);
        }
        ctx.fillStyle = rgba(c.ink, 0.96);
        ctx.beginPath();
        ctx.moveTo(0, h);
        ctx.lineTo(0, h * 0.8);
        ctx.quadraticCurveTo(w * 0.12, h * (0.84 + 0.04 * rg.next()), w * 0.3, h * 0.97);
        ctx.lineTo(w * 0.34, h);
        ctx.closePath();
        ctx.fill();
        if (rg.next() < 0.6) {
            const fromX = w * 0.9;
            const toX = w * (0.5 + 0.12 * rg.next());
            const toY = horizon + (h - horizon) * 0.35;
            ctx.fillStyle = rgba(c.ink, 0.88);
            for (let i = 0; i < 9; i++) {
                const u = i / 8;
                const py = h * 0.97 + (toY - h * 0.97) * u;
                const ph = h * 0.1 * (1 - u * 0.75);
                ctx.fillRect(fromX + (toX - fromX) * u - 2 + u, py - ph, 4 - u * 2.4, ph + h * 0.02);
            }
            ctx.beginPath();
            ctx.moveTo(fromX + w * 0.03, h * 0.9);
            ctx.lineTo(toX, toY - h * 0.1);
            ctx.lineTo(toX + 4, toY - h * 0.09);
            ctx.lineTo(fromX + w * 0.03, h * 0.92);
            ctx.closePath();
            ctx.fill();
        }
        blades(ctx, w, h, rg, h * 0.975, rgba(c.ink, 1));
    }

    function paintRoom(ctx, w, h, rg, c, light) {
        const floor = h * 0.72;
        ctx.fillStyle = vgrad(ctx, 0, floor, [[0, rgba(mixc(c.ink, c.shade, 0.35), 1)], [1, rgba(mixc(c.shade, c.haze, 0.35), 1)]]);
        ctx.fillRect(0, 0, w, floor + 1);
        const stripe = w / (14 + rg.int(8));
        for (let x = 0; x < w; x += stripe) {
            ctx.fillStyle = rgba(c.ink, 0.05 + 0.05 * rg.next());
            ctx.fillRect(x, 0, w * 0.012, floor);
        }
        // window with an arched head, a shaft of light and a pool on the floor
        const ww = w * (0.1 + 0.05 * rg.next());
        const wh = h * 0.36;
        const wx = light.x - ww / 2;
        const wy = h * 0.14;
        ctx.beginPath();
        ctx.moveTo(wx, wy + wh);
        ctx.lineTo(wx, wy + ww / 2);
        ctx.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0);
        ctx.lineTo(wx + ww, wy + wh);
        ctx.closePath();
        ctx.fillStyle = vgrad(ctx, wy, wy + wh, [[0, rgba(mixc(c.glow, c.paper, 0.5), 0.95)], [1, rgba(c.glow, 0.85)]]);
        ctx.fill();
        ctx.strokeStyle = rgba(c.ink, 0.55);
        ctx.lineWidth = Math.max(2, w * 0.004);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(wx + ww / 2, wy);
        ctx.lineTo(wx + ww / 2, wy + wh);
        ctx.moveTo(wx, wy + wh * 0.5);
        ctx.lineTo(wx + ww, wy + wh * 0.5);
        ctx.stroke();
        glowAt(ctx, w, h, light.x, wy + wh * 0.4, w * 0.5, c.glow, 0.42);
        const dir = light.x < w / 2 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(wx, wy + wh);
        ctx.lineTo(wx + ww, wy + wh);
        ctx.lineTo(wx + ww + dir * w * 0.2 + ww * 0.6, h);
        ctx.lineTo(wx + dir * w * 0.2 - ww * 0.2, h);
        ctx.closePath();
        ctx.fillStyle = vgrad(ctx, wy + wh, h, [[0, rgba(c.glow, 0.2)], [1, rgba(c.glow, 0.03)]]);
        ctx.fill();
        ctx.fillStyle = vgrad(ctx, floor, h, [[0, rgba(mixc(c.shade, c.ink, 0.5), 1)], [1, rgba(c.ink, 1)]]);
        ctx.fillRect(0, floor, w, h - floor);
        ctx.strokeStyle = rgba(c.paper, 0.06);
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = -6; i <= 6; i++) {
            ctx.moveTo(light.x + i * w * 0.02, floor);
            ctx.lineTo(light.x + i * w * 0.2, h);
        }
        for (let i = 1; i < 6; i++) {
            const y = floor + (h - floor) * (i / 6) * (i / 6);
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
        }
        ctx.stroke();
        ctx.fillStyle = rgba(c.glow, 0.17);
        ctx.beginPath();
        ctx.ellipse(light.x + dir * w * 0.12, h * 0.9, w * 0.14, h * 0.045, 0, 0, TAU);
        ctx.fill();
        // dark furniture at the edges
        const side = rg.next() < 0.5 ? 0 : 1;
        const cx0 = side ? w * 0.82 : -w * 0.02;
        ctx.fillStyle = rgba(c.ink, 0.95);
        ctx.fillRect(cx0, h * 0.34, w * 0.2, h * 0.7);
        ctx.fillRect(cx0 - w * 0.008, h * 0.325, w * 0.216, h * 0.02);
        ctx.fillStyle = rgba(c.paper, 0.07);
        for (let i = 1; i < 5; i++) ctx.fillRect(cx0 + w * 0.012, h * (0.34 + 0.13 * i), w * 0.176, Math.max(1, h * 0.004));
        ctx.beginPath();
        ctx.ellipse(side ? w * 0.18 : w * 0.82, h * 0.96, w * 0.18, h * 0.07, 0, 0, TAU);
        ctx.fill();
    }

    function finish(ctx, w, h, rg, c) {
        const v = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.3, w / 2, h * 0.45, Math.hypot(w, h) * 0.62);
        v.addColorStop(0, rgba(c.ink, 0));
        v.addColorStop(1, rgba(c.ink, 0.55));
        ctx.fillStyle = v;
        ctx.fillRect(0, 0, w, h);
        const n = Math.min(3600, Math.round(w * h / 600));
        const tones = ['rgba(255,255,255,0.045)', 'rgba(0,0,0,0.06)'];
        for (let g = 0; g < tones.length; g++) {
            ctx.fillStyle = tones[g];
            ctx.beginPath();
            for (let i = 0; i < n / 2; i++) ctx.rect(rg.next() * w, rg.next() * h, 1.4, 1.4);
            ctx.fill();
        }
    }

    function plateTitle(ctx, w, h, look, c, text) {
        let px = Math.max(10, Math.round(h * 0.05));
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = px + 'px ' + fontOf(look);
        while (px > 10 && ctx.measureText(text).width > w * 0.72) {
            px -= 1;
            ctx.font = px + 'px ' + fontOf(look);
        }
        const tw = ctx.measureText(text).width;
        const y = h * 0.8;
        ctx.fillStyle = rgba(c.ink, 0.6);
        ctx.fillText(text, w / 2 + 1, y + 1);
        ctx.fillStyle = rgba(c.paper, 0.86);
        ctx.fillText(text, w / 2, y);
        ctx.restore();
        const ow = Math.max(tw * 0.9, w * 0.22);
        drawOrnament(ctx, look && look.ornament ? look.ornament : 'rule', w / 2 - ow / 2, y + px * 0.8, ow, px * 0.9, rgba(c.accent, 0.8));
    }

    // Paints the whole plate into `ctx2d`: sky or wall, far shapes, near shapes, ground or water, light, vignette and
    // grain. The same seed gives the same image; a different seed gives another composition.
    function backdrop(ctx, w, h, opts) {
        const o = opts || {};
        const c = palOf(o.look);
        const rg = SG.rng.fromSeed(typeof o.seed === 'string' ? o.seed : 'plate', 'backdrop');
        c.haze = mixc(c.paper, c.glow, 0.3 + 0.3 * rg.next());
        const kind = rg.int(3);
        const light = { x: w * (0.2 + 0.6 * rg.next()), y: h * (kind === 2 ? 0.3 : 0.2 + 0.18 * rg.next()) };
        ctx.save();
        if (kind === 0) paintLand(ctx, w, h, rg, c, light);
        else if (kind === 1) paintWater(ctx, w, h, rg, c, light);
        else paintRoom(ctx, w, h, rg, c, light);
        finish(ctx, w, h, rg, c);
        const text = clip(o.title);
        if (text) plateTitle(ctx, w, h, o.look, c, text);
        ctx.restore();
    }

    // The plate on an offscreen canvas, cached per place and size: a frame then costs one drawImage.
    const cache = [];
    function plate(w, h, opts) {
        const o = opts || {};
        const look = o.look || {};
        const p = look.palette || FALLBACK_PALETTE;
        const key = [o.seed, Math.round(w), Math.round(h), clip(o.title), p.ink, p.paper, p.accent, p.shade, p.glow, look.type, look.ornament].join('|');
        for (let i = 0; i < cache.length; i++) if (cache[i].key === key) return cache[i].canvas;
        const canvas = SG.kit.canvas(w, h);
        const ctx = canvas.getContext('2d');
        if (ctx) backdrop(ctx, canvas.width, canvas.height, o);
        cache.push({ key: key, canvas: canvas });
        if (cache.length > CACHE_MAX) cache.shift();
        return canvas;
    }

    // ---- covers and glyphs ------------------------------------------------------------------

    function cover(canvas, opts) {
        const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
        if (!ctx) return;
        const o = opts || {};
        const w = canvas.width;
        const h = canvas.height;
        const c = palOf(o.look);
        backdrop(ctx, w, h, { look: o.look, seed: typeof o.seed === 'string' ? o.seed : 'cover', title: '' });
        ctx.save();
        ctx.strokeStyle = rgba(c.accent, 0.45);
        ctx.lineWidth = Math.max(1, w / 160);
        ctx.strokeRect(w * 0.04, h * 0.04, w * 0.92, h * 0.92);
        const lines = [];
        clip(o.title).split(/\s+/).filter(Boolean).forEach(function (word) {
            const last = lines.length - 1;
            if (last >= 0 && (lines[last] + ' ' + word).length <= 14) lines[last] += ' ' + word;
            else if (lines.length < 3) lines.push(word);
            else lines[last] += ' ' + word;
        });
        let px = Math.max(10, Math.round(h * 0.085));
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = px + 'px ' + fontOf(o.look);
        while (px > 10 && lines.some(function (l) { return ctx.measureText(l).width > w * 0.82; })) {
            px -= 1;
            ctx.font = px + 'px ' + fontOf(o.look);
        }
        const top = h * 0.36 - (lines.length - 1) * px * 0.6;
        lines.forEach(function (l, i) {
            ctx.fillStyle = rgba(c.ink, 0.6);
            ctx.fillText(l, w / 2 + 1, top + i * px * 1.2 + 1);
            ctx.fillStyle = rgba(c.paper, 0.92);
            ctx.fillText(l, w / 2, top + i * px * 1.2);
        });
        ctx.restore();
        drawOrnament(ctx, o.look && o.look.ornament ? o.look.ornament : 'rule', w * 0.2, top + lines.length * px * 1.2, w * 0.6, px * 0.9, rgba(c.accent, 0.85));
    }

    // A rune-like mark: strokes on a 3 by 3 grid chosen by the hash of the member id; the set decides the frame.
    // Only ids are used, never story text.
    function glyph(canvas, setId, memberId, look) {
        const ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
        if (!ctx) return;
        const c = palOf(look);
        const w = canvas.width;
        const h = canvas.height;
        const u = Math.min(w, h);
        const ox = (w - u) / 2;
        const oy = (h - u) / 2;
        const rg = SG.rng.fromSeed('glyph:' + String(memberId));
        const frame = SG.rng.hash32('set:' + String(setId)) % 4;
        ctx.clearRect(0, 0, w, h);
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = rgba(c.accent, 0.7);
        ctx.lineWidth = Math.max(1, u * 0.06);
        ctx.beginPath();
        if (frame === 1) {
            ctx.moveTo(ox + u * 0.16, oy + u * 0.92);
            ctx.lineTo(ox + u * 0.84, oy + u * 0.92);
        } else if (frame === 2) {
            ctx.arc(w / 2, h / 2, u * 0.45, 0, TAU);
        } else if (frame === 3) {
            ctx.moveTo(ox + u * 0.3, oy + u * 0.06);
            ctx.lineTo(ox + u * 0.7, oy + u * 0.06);
        }
        ctx.stroke();
        ctx.strokeStyle = rgba(c.ink, 0.92);
        ctx.fillStyle = rgba(c.ink, 0.92);
        ctx.lineWidth = Math.max(1.2, u * 0.095);
        let ci = rg.int(3);
        let cj = rg.int(3);
        ctx.beginPath();
        ctx.moveTo(ox + u * (0.24 + 0.26 * ci), oy + u * (0.24 + 0.26 * cj));
        const segs = 3 + rg.int(3);
        for (let i = 0; i < segs; i++) {
            let ni = rg.int(3);
            const nj = rg.int(3);
            if (ni === ci && nj === cj) ni = (ni + 1) % 3;
            ci = ni;
            cj = nj;
            ctx.lineTo(ox + u * (0.24 + 0.26 * ci), oy + u * (0.24 + 0.26 * cj));
        }
        ctx.stroke();
        dot(ctx, ox + u * (0.24 + 0.26 * rg.int(3)), oy + u * (0.24 + 0.26 * rg.int(3)), Math.max(1, u * 0.07));
        ctx.restore();
    }

    SG.stagePaint = { backdrop: backdrop, plate: plate, cover: cover, ornament: ornament, glyph: glyph };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 5: Write `stage-grade.js`: grades and vignette**

File: `ui/js/desktop/apps/aura-saga/stage-grade.js`

```js
/* AuraSaga stage-grade: grading presets, blending and vignette. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const HEX = /^#[0-9a-fA-F]{6}$/;
    const MODES = Object.freeze(['multiply', 'screen', 'overlay', 'soft-light', 'color']);
    // The neutral grade: no tint, only a faint vignette that every picture gets.
    const NONE = Object.freeze({ tint: '#000000', mode: 'multiply', amount: 0, vignette: 0.2, desat: 0, lift: 0, flicker: 0 });

    let vigCache = { w: 0, h: 0, q: -1, grad: null };

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function unit(v, def) {
        return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : def;
    }

    // Story grades come straight from story.json, so every field is cleaned here.
    function clean(raw, base) {
        const r = raw !== null && typeof raw === 'object' ? raw : {};
        return {
            tint: typeof r.tint === 'string' && HEX.test(r.tint) ? r.tint : base.tint,
            mode: MODES.indexOf(r.mode) >= 0 ? r.mode : base.mode,
            amount: unit(r.amount, base.amount),
            vignette: unit(r.vignette, base.vignette),
            desat: unit(r.desat, base.desat),
            lift: unit(r.lift, base.lift),
            flicker: unit(r.flicker, base.flicker)
        };
    }

    // Story override first, then the built-in preset; unknown ids give null (no grade).
    function resolve(pack, id) {
        if (typeof id !== 'string') return null;
        const grades = pack && pack.story ? pack.story.grades : null;
        if (own(grades, id)) return clean(grades[id], NONE);
        const presets = SG.scene ? SG.scene.GRADE_PRESETS : null;
        return own(presets, id) ? clean(presets[id], NONE) : null;
    }

    function rgb(hex) {
        return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    }

    function hex2(n) {
        const s = Math.max(0, Math.min(255, Math.round(n))).toString(16);
        return s.length < 2 ? '0' + s : s;
    }

    // A null grade is the neutral one. Numbers blend linearly; the mode of the nearer end wins.
    function mix(a, b, k) {
        const x = a || NONE;
        const y = b || NONE;
        const t = Math.max(0, Math.min(1, Number.isFinite(k) ? k : 0));
        const ca = rgb(x.tint);
        const cb = rgb(y.tint);
        // an end without tint takes the colour of the other end, so the blend does not pass through black
        const from = x.amount === 0 ? cb : ca;
        const to = y.amount === 0 ? ca : cb;
        const lerp = function (p, q) { return p + (q - p) * t; };
        return {
            tint: '#' + hex2(lerp(from[0], to[0])) + hex2(lerp(from[1], to[1])) + hex2(lerp(from[2], to[2])),
            mode: t < 0.5 ? x.mode : y.mode,
            amount: lerp(x.amount, y.amount),
            vignette: lerp(x.vignette, y.vignette),
            desat: lerp(x.desat, y.desat),
            lift: lerp(x.lift, y.lift),
            flicker: lerp(x.flicker, y.flicker)
        };
    }

    // The same wobble the candle effect uses, in [-1, 1].
    function wobble(t) {
        return Math.sin(t * 0.013) * 0.5 + Math.sin(t * 0.031 + 1.3) * 0.3 + Math.sin(t * 0.07 + 2.1) * 0.2;
    }

    function vignetteGradient(ctx, w, h, amount) {
        const q = Math.round(amount * 50);
        if (vigCache.grad && vigCache.w === w && vigCache.h === h && vigCache.q === q) return vigCache.grad;
        const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.hypot(w, h) * 0.52);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,' + (q / 50 * 0.85).toFixed(3) + ')');
        vigCache = { w: w, h: h, q: q, grad: g };
        return g;
    }

    // Draws the grade over the finished picture: desaturation, tint, lift, then the vignette. `t` is in milliseconds.
    function apply(ctx, w, h, grade, t) {
        const g = grade || NONE;
        ctx.save();
        if (g.desat > 0.002) {
            ctx.globalCompositeOperation = 'saturation';
            ctx.globalAlpha = g.desat;
            ctx.fillStyle = '#808080';
            ctx.fillRect(0, 0, w, h);
        }
        if (g.amount > 0.002) {
            const flick = g.flicker > 0 ? 1 + g.flicker * wobble(t) : 1;
            ctx.globalCompositeOperation = g.mode;
            ctx.globalAlpha = Math.max(0, Math.min(1, g.amount * flick));
            ctx.fillStyle = g.tint;
            ctx.fillRect(0, 0, w, h);
        }
        if (g.lift > 0.002) {
            ctx.globalCompositeOperation = 'screen';
            ctx.globalAlpha = g.lift * 0.25;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
        }
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        if (g.vignette > 0.002) {
            ctx.fillStyle = vignetteGradient(ctx, w, h, g.vignette);
            ctx.fillRect(0, 0, w, h);
        }
        ctx.restore();
    }

    SG.stageGrade = { NONE: NONE, resolve: resolve, mix: mix, apply: apply, wobble: wobble };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 6: Write `stage-fx.js`: procedural effects**

File: `ui/js/desktop/apps/aura-saga/stage-fx.js`

```js
/* AuraSaga stage-fx: procedural stage effects: rain, snow, dust, embers, fog, smoke, leaves, waterline, glitch and candle. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const TAU = Math.PI * 2;
    const FOG_W = 512;
    const FOG_H = 128;

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function wobble(t) {
        return Math.sin(t * 0.013) * 0.5 + Math.sin(t * 0.031 + 1.3) * 0.3 + Math.sin(t * 0.07 + 2.1) * 0.2;
    }

    function rgbaOf(hex, a) {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
    }

    // The particle count never exceeds params.maxParticles; `share` is the fraction of the budget this type uses.
    function countOf(p, share) {
        const cap = Math.max(0, Math.min(400, Math.floor(p.maxParticles)));
        if (!(p.density > 0)) return 0;
        return Math.max(1, Math.min(cap, Math.round(p.density * cap * share)));
    }

    function circles(ctx, xs, ys, rs, n, w, h, scale) {
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
            const x = xs[i] * w;
            const r = rs[i] * scale;
            ctx.moveTo(x + r, ys[i] * h);
            ctx.arc(x, ys[i] * h, r, 0, TAU);
        }
        ctx.fill();
    }

    // ---- falling things ---------------------------------------------------------------------

    function makeRain(p, rg) {
        const n = countOf(p, 1);
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const v = new Float32Array(n);
        const l = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            x[i] = rg.next();
            y[i] = rg.next();
            v[i] = 0.7 + 0.6 * rg.next();
            l[i] = 0.6 + 0.8 * rg.next();
        }
        const sin = Math.sin(p.angle * Math.PI / 180);
        const cos = Math.cos(p.angle * Math.PI / 180);
        return {
            moving: n > 0,
            update: function (dt) {
                for (let i = 0; i < n; i++) {
                    y[i] += v[i] * p.speed * dt * 1.4 * cos;
                    x[i] += v[i] * p.speed * dt * 1.4 * sin * 0.56;
                    if (y[i] > 1.05) { y[i] -= 1.1; x[i] = rg.next(); }
                    if (x[i] > 1.05) x[i] -= 1.1;
                    else if (x[i] < -0.05) x[i] += 1.1;
                }
            },
            draw: function (ctx, w, h, fc) {
                if (fc.reduced || n === 0) return;
                ctx.save();
                ctx.strokeStyle = p.color;
                ctx.globalAlpha = p.alpha * fc.alpha;
                ctx.lineWidth = Math.max(1, h / 520);
                ctx.beginPath();
                for (let i = 0; i < n; i++) {
                    const len = l[i] * p.length * 0.05 * h;
                    const x1 = x[i] * w;
                    const y1 = y[i] * h;
                    ctx.moveTo(x1 - sin * len, y1 - cos * len);
                    ctx.lineTo(x1, y1);
                }
                ctx.stroke();
                ctx.restore();
            }
        };
    }

    function makeSnow(p, rg) {
        const n = countOf(p, 0.8);
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const r = new Float32Array(n);
        const ph = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            x[i] = rg.next();
            y[i] = rg.next();
            r[i] = 0.5 + rg.next();
            ph[i] = rg.next() * TAU;
        }
        let clock = 0;
        return {
            moving: n > 0,
            update: function (dt) {
                clock += dt;
                for (let i = 0; i < n; i++) {
                    y[i] += (0.04 + 0.05 * r[i]) * p.speed * dt * 3;
                    x[i] += Math.sin(clock * 0.8 + ph[i]) * p.drift * dt * 0.05;
                    if (y[i] > 1.03) { y[i] = -0.03; x[i] = rg.next(); }
                    if (x[i] > 1.03) x[i] -= 1.06;
                    else if (x[i] < -0.03) x[i] += 1.06;
                }
            },
            draw: function (ctx, w, h, fc) {
                if (fc.reduced || n === 0) return;
                ctx.save();
                ctx.fillStyle = p.color;
                ctx.globalAlpha = p.alpha * fc.alpha;
                circles(ctx, x, y, r, n, w, h, h * 0.0035 * p.size * 2);
                ctx.restore();
            }
        };
    }

    function makeDust(p, rg) {
        const n = countOf(p, 0.5);
        const b = p.beam;
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const r = new Float32Array(n);
        const ph = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const inside = b && rg.next() < 0.7;
            x[i] = inside ? b[0] + b[2] * rg.next() : rg.next();
            y[i] = inside ? b[1] + b[3] * rg.next() : rg.next();
            r[i] = 0.5 + rg.next();
            ph[i] = rg.next() * TAU;
        }
        let clock = 0;
        return {
            moving: n > 0 && p.speed > 0,
            update: function (dt) {
                clock += dt;
                for (let i = 0; i < n; i++) {
                    x[i] += Math.cos(clock * 0.35 + ph[i]) * p.speed * dt * 0.05;
                    y[i] += Math.sin(clock * 0.27 + ph[i]) * p.speed * dt * 0.035 - p.speed * dt * 0.006;
                    if (y[i] < -0.02) y[i] = 1.02;
                    else if (y[i] > 1.02) y[i] = -0.02;
                    if (x[i] < -0.02) x[i] = 1.02;
                    else if (x[i] > 1.02) x[i] = -0.02;
                }
            },
            draw: function (ctx, w, h, fc) {
                if (fc.reduced) return;
                ctx.save();
                ctx.fillStyle = p.color;
                if (b) {
                    // a faint cone of light under the beam rectangle, two nested shapes for a soft edge
                    for (let k = 0; k < 2; k++) {
                        const inset = k * b[2] * 0.22;
                        ctx.globalAlpha = 0.05 * p.alpha * fc.alpha / 0.35;
                        ctx.beginPath();
                        ctx.moveTo((b[0] + b[2] * 0.3 + inset) * w, b[1] * h);
                        ctx.lineTo((b[0] + b[2] * 0.7 - inset) * w, b[1] * h);
                        ctx.lineTo((b[0] + b[2] + inset * 0.2) * w, (b[1] + b[3]) * h);
                        ctx.lineTo((b[0] - inset * 0.2) * w, (b[1] + b[3]) * h);
                        ctx.closePath();
                        ctx.fill();
                    }
                }
                ctx.globalAlpha = Math.min(1, p.alpha * 1.6) * fc.alpha;
                circles(ctx, x, y, r, n, w, h, h * 0.0022 * p.size * 2);
                ctx.restore();
            }
        };
    }

    function makeEmbers(p, rg) {
        const n = countOf(p, 0.4);
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const r = new Float32Array(n);
        const v = new Float32Array(n);
        const ph = new Float32Array(n);
        const reach = 0.25 + 0.5 * p.rise;
        for (let i = 0; i < n; i++) {
            x[i] = 0.1 + 0.8 * rg.next();
            y[i] = p.originY - reach * rg.next();
            r[i] = 0.5 + rg.next();
            v[i] = 0.6 + 0.8 * rg.next();
            ph[i] = rg.next() * TAU;
        }
        let clock = 0;
        return {
            moving: n > 0,
            update: function (dt) {
                clock += dt;
                for (let i = 0; i < n; i++) {
                    y[i] -= v[i] * p.rise * dt * 0.18;
                    x[i] += Math.sin(clock * 1.3 + ph[i]) * dt * 0.012;
                    if (y[i] < p.originY - reach) { y[i] = p.originY; x[i] = 0.1 + 0.8 * rg.next(); }
                }
            },
            draw: function (ctx, w, h, fc) {
                if (fc.reduced || n === 0) return;
                ctx.save();
                ctx.fillStyle = p.color;
                ctx.globalAlpha = p.glow * 0.22 * fc.alpha;
                circles(ctx, x, y, r, n, w, h, h * 0.011);
                ctx.globalAlpha = Math.min(1, 0.4 + p.glow * 0.6) * fc.alpha;
                circles(ctx, x, y, r, n, w, h, h * 0.0034);
                ctx.restore();
            }
        };
    }

    function makeLeaves(p, rg) {
        const n = countOf(p, 0.3);
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        const rot = new Float32Array(n);
        const vr = new Float32Array(n);
        const sz = new Float32Array(n);
        const ph = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            x[i] = rg.next();
            y[i] = rg.next();
            rot[i] = rg.next() * TAU;
            vr[i] = (rg.next() - 0.5) * 3;
            sz[i] = 0.6 + 0.8 * rg.next();
            ph[i] = rg.next() * TAU;
        }
        let clock = 0;
        return {
            moving: n > 0,
            update: function (dt) {
                clock += dt;
                for (let i = 0; i < n; i++) {
                    y[i] += (0.05 + 0.04 * sz[i]) * dt;
                    x[i] += (p.wind * 0.12 + Math.sin(clock * 1.1 + ph[i]) * 0.03) * dt;
                    rot[i] += vr[i] * dt;
                    if (y[i] > 1.05) { y[i] = -0.05; x[i] = rg.next(); }
                    if (x[i] > 1.05) x[i] -= 1.1;
                    else if (x[i] < -0.05) x[i] += 1.1;
                }
            },
            draw: function (ctx, w, h, fc) {
                if (fc.reduced || n === 0) return;
                ctx.save();
                ctx.globalAlpha = 0.9 * fc.alpha;
                for (let i = 0; i < n; i++) {
                    ctx.fillStyle = p.colors[i % p.colors.length];
                    ctx.save();
                    ctx.translate(x[i] * w, y[i] * h);
                    ctx.rotate(rot[i]);
                    ctx.beginPath();
                    ctx.ellipse(0, 0, h * 0.011 * sz[i], h * 0.0055 * sz[i], 0, 0, TAU);
                    ctx.fill();
                    ctx.restore();
                }
                ctx.restore();
            }
        };
    }

    // ---- atmosphere -------------------------------------------------------------------------

    // Soft blobs on a small tiling strip, painted once; a frame then costs two drawImage calls per layer.
    function fogStrip(p, rg) {
        const strip = SG.kit.canvas(FOG_W, FOG_H);
        const c = strip.getContext('2d');
        if (!c) return strip;
        for (let i = 0; i < 16; i++) {
            const bx = rg.next() * FOG_W;
            const by = FOG_H * (0.45 + 0.5 * rg.next());
            const br = FOG_H * (0.35 + 0.5 * rg.next());
            for (let k = -1; k <= 1; k++) {
                const g = c.createRadialGradient(bx + k * FOG_W, by, 0, bx + k * FOG_W, by, br);
                g.addColorStop(0, rgbaOf(p.color, 0.5));
                g.addColorStop(1, rgbaOf(p.color, 0));
                c.fillStyle = g;
                c.fillRect(bx + k * FOG_W - br, by - br, br * 2, br * 2);
            }
        }
        return strip;
    }

    function makeFog(p, rg) {
        let strip = null;
        let clock = 0;
        const layers = Math.max(1, Math.min(5, Math.round(p.layers)));
        const phase = new Float32Array(layers);
        for (let j = 0; j < layers; j++) phase[j] = rg.next();
        return {
            moving: p.speed > 0,
            update: function (dt) { clock += dt; },
            draw: function (ctx, w, h, fc) {
                if (!strip) strip = fogStrip(p, rg);
                ctx.save();
                ctx.globalAlpha = Math.min(1, p.density * 0.9 / Math.sqrt(layers)) * fc.alpha;
                for (let j = 0; j < layers; j++) {
                    const lh = h * p.height * (0.55 + 0.45 * (j + 1) / layers);
                    const off = fc.reduced ? phase[j] : (phase[j] + clock * p.speed * (0.5 + 0.35 * j) * 0.2) % 1;
                    const dx = -off * w;
                    ctx.drawImage(strip, 0, 0, FOG_W, FOG_H, dx, h - lh, w, lh);
                    ctx.drawImage(strip, 0, 0, FOG_W, FOG_H, dx + w, h - lh, w, lh);
                }
                ctx.restore();
            }
        };
    }

    function makeSmoke(p, rg) {
        const n = Math.min(Math.floor(p.maxParticles), 6 + Math.round(p.rate * 18));
        const age = new Float32Array(n);
        const life = new Float32Array(n);
        const dx = new Float32Array(n);
        const ph = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            life[i] = 3 + 3 * rg.next();
            age[i] = life[i] * rg.next();
            dx[i] = (rg.next() - 0.5) * 0.01;
            ph[i] = rg.next() * TAU;
        }
        return {
            moving: p.rate > 0,
            update: function (dt) {
                for (let i = 0; i < n; i++) {
                    age[i] += dt;
                    if (age[i] > life[i]) { age[i] -= life[i]; dx[i] = (rg.next() - 0.5) * 0.01; }
                }
            },
            draw: function (ctx, w, h, fc) {
                if (fc.reduced || p.rate <= 0) return;
                ctx.save();
                ctx.fillStyle = p.color;
                for (let i = 0; i < n; i++) {
                    const u = age[i] / life[i];
                    ctx.globalAlpha = p.alpha * (1 - u) * Math.min(1, u * 6) * fc.alpha;
                    const x = (p.x + dx[i] + Math.sin(age[i] * 0.9 + ph[i]) * 0.012 * u * 4) * w;
                    const y = (p.y - p.rise * u * 0.4) * h;
                    ctx.beginPath();
                    ctx.arc(x, y, p.width * w * (0.5 + 2.2 * u), 0, TAU);
                    ctx.fill();
                }
                ctx.restore();
            }
        };
    }

    function makeWaterline(p, rg) {
        const shimmer = new Float32Array(6);
        for (let i = 0; i < shimmer.length; i++) shimmer[i] = rg.next();
        let cur = -1;
        let want = p.y;
        let clock = 0;
        const levelFor = function (fc) {
            if (p.levels && p.meter && own(fc.meters, p.meter)) {
                const idx = Math.max(0, Math.min(p.levels.length - 1, Math.round(fc.meters[p.meter])));
                if (typeof p.levels[idx] === 'number') return p.levels[idx];
            }
            return p.y;
        };
        return {
            moving: p.wave > 0 || !!p.levels,
            update: function (dt) {
                clock += dt;
                if (cur >= 0) cur += (want - cur) * Math.min(1, dt * 2);
            },
            draw: function (ctx, w, h, fc) {
                want = levelFor(fc);
                if (cur < 0 || fc.reduced) cur = want;
                const y = cur * h;
                const amp = fc.reduced ? 0 : p.wave * h;
                const t = fc.reduced ? 0 : clock;
                ctx.save();
                ctx.fillStyle = p.color;
                ctx.globalAlpha = Math.min(1, p.alpha * 0.85) * fc.alpha;
                ctx.beginPath();
                ctx.moveTo(0, h);
                const steps = 40;
                for (let i = 0; i <= steps; i++) {
                    const x = i / steps * w;
                    ctx.lineTo(x, y + amp * Math.sin(i * 0.9 + t * 1.6));
                }
                ctx.lineTo(w, h);
                ctx.closePath();
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                for (let i = 0; i < shimmer.length; i++) {
                    const u = (i + 1) / (shimmer.length + 1);
                    const ry = y + (h - y) * u * u + amp * 0.5 * Math.sin(t * 1.3 + i);
                    const rw = w * (0.06 + 0.1 * shimmer[i]);
                    ctx.globalAlpha = p.reflect * 0.22 * (1 - u * 0.6) * fc.alpha;
                    ctx.fillRect(w * shimmer[i] * 0.9 + amp * 3 * Math.sin(t * 0.7 + i), ry, rw, Math.max(1, h / 450));
                }
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = Math.max(1, h / 450);
                ctx.globalAlpha = p.alpha * 0.4 * fc.alpha;
                ctx.beginPath();
                for (let i = 0; i <= steps; i++) {
                    const x = i / steps * w;
                    if (i === 0) ctx.moveTo(x, y + amp * Math.sin(t * 1.6));
                    else ctx.lineTo(x, y + amp * Math.sin(i * 0.9 + t * 1.6));
                }
                ctx.stroke();
                ctx.restore();
            }
        };
    }

    // ---- post effects -----------------------------------------------------------------------

    // Bursts come from a timer, not from a roll on every frame: between bursts the effect does not move, so the
    // stage can stop drawing. The timer calls hooks.wake() when a burst starts; update() only runs the burst down.
    function makeGlitch(p, rg, hooks) {
        const bands = Math.max(1, Math.round(p.bands));
        const by = new Float32Array(bands);
        const bh = new Float32Array(bands);
        const bx = new Float32Array(bands);
        let left = 0;
        let cancel = null;
        let gone = false;

        function arm() {
            if (gone || !(p.rate > 0)) return;
            const gap = Math.max(0.25, Math.min(60, -Math.log(1 - rg.next()) / p.rate));
            cancel = SG.kit.clock.after(gap * 1000, function () {
                cancel = null;
                if (gone) return;
                if (hooks.reduced()) { arm(); return; }
                left = 0.08 + 0.2 * rg.next();
                for (let i = 0; i < bands; i++) {
                    by[i] = rg.next();
                    bh[i] = 0.01 + 0.05 * rg.next();
                    bx[i] = (rg.next() - 0.5) * 0.12 * p.strength;
                }
                hooks.wake();
            });
        }
        arm();

        return {
            get moving() { return left > 0; },
            update: function (dt) {
                if (left <= 0) return;
                left -= dt;
                if (left <= 0) { left = 0; arm(); }
            },
            dispose: function () {
                gone = true;
                if (cancel) cancel();
                cancel = null;
            },
            draw: function (ctx, w, h, fc) {
                if (fc.reduced || left <= 0) return;
                ctx.save();
                ctx.globalAlpha = fc.alpha;
                for (let i = 0; i < bands; i++) {
                    const y = Math.floor(by[i] * (h - 2));
                    const hh = Math.max(1, Math.floor(bh[i] * h));
                    if (ctx.canvas) ctx.drawImage(ctx.canvas, 0, y, w, hh, bx[i] * w, y, w, hh);
                    ctx.fillStyle = i % 2 ? 'rgba(0,255,255,0.5)' : 'rgba(255,0,200,0.5)';
                    ctx.globalAlpha = 0.2 * p.strength * fc.alpha;
                    ctx.fillRect(0, y, w, Math.max(1, hh * 0.25));
                    ctx.globalAlpha = fc.alpha;
                }
                ctx.restore();
            }
        };
    }

    function makeCandle(p) {
        let grad = null;
        let gw = 0;
        let gh = 0;
        return {
            moving: p.flicker > 0,
            update: function () {},
            draw: function (ctx, w, h, fc) {
                if (!grad || gw !== w || gh !== h) {
                    const r = p.radius * Math.max(w, h);
                    grad = ctx.createRadialGradient(p.x * w, p.y * h, 0, p.x * w, p.y * h, r);
                    grad.addColorStop(0, rgbaOf(p.warmth, 0.6));
                    grad.addColorStop(0.45, rgbaOf(p.warmth, 0.22));
                    grad.addColorStop(1, rgbaOf(p.warmth, 0));
                    gw = w;
                    gh = h;
                }
                const k = fc.reduced ? 1 : 1 + p.flicker * 0.3 * wobble(fc.t);
                ctx.save();
                ctx.globalCompositeOperation = 'screen';
                ctx.globalAlpha = Math.max(0, Math.min(1, k * 0.9)) * fc.alpha;
                ctx.fillStyle = grad;
                ctx.fillRect(0, 0, w, h);
                ctx.restore();
            }
        };
    }

    const MAKERS = Object.freeze({
        rain: makeRain, snow: makeSnow, dust: makeDust, embers: makeEmbers, fog: makeFog, smoke: makeSmoke,
        leaves: makeLeaves, waterline: makeWaterline, glitch: makeGlitch, candle: makeCandle
    });

    // `def` is one entry of scene.fx ({ id, type, pass, params }); the params are already cleaned.
    // `frameCtx` of draw: { t (ms), reduced, alpha (0..1 fade of the effect), meters: { id: value } }.
    // `hooks` is { wake(), reduced() }: effects with their own timers call wake() when they start to move.
    function create(def, seed, hooks) {
        const d = def !== null && typeof def === 'object' ? def : {};
        if (!own(MAKERS, d.type) || d.params === null || typeof d.params !== 'object') return null;
        const rg = SG.rng.fromSeed(String(seed), String(d.id || d.type), d.type);
        const h = {
            wake: hooks && typeof hooks.wake === 'function' ? hooks.wake : function () {},
            reduced: hooks && typeof hooks.reduced === 'function' ? hooks.reduced : function () { return false; }
        };
        const inner = MAKERS[d.type](d.params, rg, h);
        return {
            type: d.type,
            pass: d.pass === 'front' || d.pass === 'post' ? d.pass : 'back',
            get moving() { return inner.moving; },
            update: function (dt) { inner.update(dt); },
            dispose: function () { if (typeof inner.dispose === 'function') inner.dispose(); },
            draw: function (ctx, w, h, frameCtx) { inner.draw(ctx, w, h, frameCtx); }
        };
    }

    SG.stageFx = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 7: Write `stage-sprites.js`: sprite layout and hit tests**

File: `ui/js/desktop/apps/aura-saga/stage-sprites.js`

```js
/* AuraSaga stage-sprites: sprite layout, animation and hit tests. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const FRAME_H = 900;

    // Positions each sprite of the scene on a w by h canvas. A sprite whose sheet is not loaded yet (or failed) is kept
    // as `ready: false` and draws nothing. Items are ordered by layer, then by y, so nearer sprites come later.
    function layout(scene, art, w, h) {
        const items = [];
        const list = scene && Array.isArray(scene.sprites) ? scene.sprites : [];
        list.forEach(function (s, index) {
            const info = art ? art.info(s.sheet) : null;
            if (!info) {
                items.push({ sprite: s, ready: false, layer: s.layer, y: s.y, index: index });
                return;
            }
            const clipName = s.clip && Object.prototype.hasOwnProperty.call(info.clips, s.clip) ? s.clip : info.default;
            const drawnH = (s.h !== null && s.h !== undefined ? s.h : info.refH) * h / FRAME_H * s.scale;
            const k = drawnH / info.ch;
            const x = s.x * w;
            const y = s.y * h;
            const top = info.pivot === 'feet' ? y - drawnH : y - drawnH / 2;
            const f0 = info.frames[info.clips[clipName].idx[0]] || info.frames[0];
            items.push({
                sprite: s, ready: true, layer: s.layer, y: s.y, index: index,
                sheet: s.sheet, clipKey: s.sheet + ':' + clipName, x: x, ay: y, cellH: drawnH, flip: s.flip === true,
                frames: info.clips[clipName].idx.length,
                // trimmed rectangle of the first frame: the area that answers a pointer
                box: [x - info.cw * k / 2 + f0[4] * k, top + f0[5] * k, f0[2] * k, f0[3] * k]
            });
        });
        items.sort(function (a, b) { return a.layer - b.layer || a.y - b.y || a.index - b.index; });
        return { items: items, w: w, h: h, art: art };
    }

    function animated(lay) {
        if (!lay) return false;
        for (let i = 0; i < lay.items.length; i++) if (lay.items[i].ready && lay.items[i].frames > 1) return true;
        return false;
    }

    // opts: { reduced, alpha }. With reduced motion every sprite holds frame 0 of its clip.
    function draw(ctx, lay, layer, t, opts) {
        if (!lay || !lay.art) return;
        const o = opts || {};
        for (let i = 0; i < lay.items.length; i++) {
            const it = lay.items[i];
            if (!it.ready || it.layer !== layer) continue;
            const frame = o.reduced ? lay.art.frameAt(it.clipKey, 0) : lay.art.frameAt(it.clipKey, t);
            lay.art.drawFrame(ctx, it.sheet, frame, it.x, it.ay, it.cellH, { flip: it.flip, alpha: o.alpha });
        }
    }

    function inside(r, px, py) {
        return px >= r[0] && px <= r[0] + r[2] && py >= r[1] && py <= r[1] + r[3];
    }

    // (x, y) in canvas pixels of a w by h canvas. Hotspots come first, then sprites that carry a `hit`, nearest first.
    // Both are searched from the end of their list, so the later entry wins where they overlap.
    function hit(lay, hotspots, x, y, w, h) {
        const spots = Array.isArray(hotspots) ? hotspots : [];
        for (let i = spots.length - 1; i >= 0; i--) {
            const r = spots[i].rect;
            if (inside([r[0] * w, r[1] * h, r[2] * w, r[3] * h], x, y)) return { kind: spots[i].kind, id: spots[i].id };
        }
        if (lay) {
            for (let i = lay.items.length - 1; i >= 0; i--) {
                const it = lay.items[i];
                if (it.ready && it.sprite.hit && inside(it.box, x, y)) return { kind: it.sprite.hit.kind, id: it.sprite.hit.id };
            }
        }
        return null;
    }

    // The rectangle (canvas pixels) that a hit refers to, for the hover outline; null when it is gone.
    function boxOf(lay, hotspots, found, w, h) {
        if (!found) return null;
        const spots = Array.isArray(hotspots) ? hotspots : [];
        for (let i = spots.length - 1; i >= 0; i--) {
            if (spots[i].kind === found.kind && spots[i].id === found.id) {
                const r = spots[i].rect;
                return [r[0] * w, r[1] * h, r[2] * w, r[3] * h];
            }
        }
        if (lay) {
            for (let i = lay.items.length - 1; i >= 0; i--) {
                const it = lay.items[i];
                if (it.ready && it.sprite.hit && it.sprite.hit.kind === found.kind && it.sprite.hit.id === found.id) return it.box;
            }
        }
        return null;
    }

    SG.stageSprites = { layout: layout, animated: animated, draw: draw, hit: hit, boxOf: boxOf };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 8: Write `stage.js`: the canvas pipeline and its frame loop**

File: `ui/js/desktop/apps/aura-saga/stage.js`

```js
/* AuraSaga stage: the single canvas pipeline: crossfade, drift, layers, grade, card, hover label and frame loop. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const FRAME_MS = 33.3;          // at most 30 frames per second
    const IDLE_FRAME_MS = 100;      // 10 per second after 180 s without input
    const IDLE_AFTER_MS = 180000;
    const CAP_TOLERANCE_MS = 2;     // vsync jitter: a frame 31.3 ms after the last one may draw
    const FADE_MS = 450;
    const REDUCED_FADE_MS = 120;
    const GRADE_MS = 1200;
    const FX_FADE_S = 0.8;
    const DRIFT_PERIOD_MS = 40000;
    const MAX_W = 1920;
    const MAX_H = 1080;
    const MAX_TEXT = 60;
    const PASSES = ['back', 'front', 'post'];

    function clip(text) {
        return Array.from(typeof text === 'string' ? text : '').slice(0, MAX_TEXT).join('');
    }

    function smooth(k) {
        const x = Math.max(0, Math.min(1, k));
        return x * x * (3 - 2 * x);
    }

    function sameHit(a, b) {
        return a === b || (!!a && !!b && a.kind === b.kind && a.id === b.id);
    }

    // Used when the caller passes no art object: nothing loads and nothing draws from sheets.
    const NO_ART = Object.freeze({
        picture: function () { return Promise.resolve(null); },
        sheet: function () { return Promise.resolve(false); },
        info: function () { return null; },
        frameAt: function () { return 0; },
        drawFrame: function () { return false; }
    });

    function create(parent, session, artApi) {
        const kit = SG.kit;
        const art = artApi || NO_ART;
        const sess = session || {};
        const signal = sess.signal;
        const wrap = kit.el('div', 'sg-stage-wrap');
        const canvas = kit.el('canvas', 'sg-stage');
        const label = kit.el('span', 'sg-hot-label');
        const card = kit.el('div', 'sg-card');
        const cardOrn = kit.el('canvas', 'sg-orn');
        const cardText = kit.el('span', 'sg-card-text');
        kit.attr(canvas, 'role', 'img');
        kit.attr(canvas, 'aria-label', textOf('saga.ui.a11y.stage'));
        kit.attr(label, 'hidden', true);
        kit.attr(card, 'hidden', true);
        kit.attr(cardOrn, 'width', 240);
        kit.attr(cardOrn, 'height', 22);
        card.appendChild(cardOrn);
        card.appendChild(cardText);
        wrap.appendChild(canvas);
        wrap.appendChild(label);
        wrap.appendChild(card);
        if (parent) parent.appendChild(wrap);
        const ctx = canvas.getContext('2d');

        let disposed = false;
        let active = true;
        let reduced = kit.reduced(sess.settings);
        let bw = canvas.width;
        let bh = canvas.height;
        let cur = null;                 // { scene, pic, phase, sx, sy, plate, plateKey }
        let layout = null;
        let layoutDirty = true;
        let dirty = true;
        let frameCancel = null;
        let lastDraw = null;
        let drawCount = 0;
        let lastInput = kit.clock.now();
        let sceneStart = lastInput;
        let fade = null;                // { start, ms, resolve, cancel }
        let snap = null;
        let grade = { from: null, to: null, start: 0, ms: 0 };
        const fxs = [];                 // { fx, id, key, a, target }
        const meters = Object.create(null);
        const loaded = Object.create(null);
        let loadedCount = 0;
        let pack = null;
        let hovered = null;
        let hoverBox = null;
        let onHitFn = null;
        let cardCancel = null;
        let dS = 1;
        let dX = 0;
        let dY = 0;
        const frameCtx = { t: 0, reduced: false, alpha: 1, meters: meters };
        const spriteOpts = { reduced: false, alpha: 1 };
        const offs = [];

        function textOf(key) {
            const T = sess.T;
            if (!T || typeof T.p !== 'function') return '';
            const s = T.p(key);
            return typeof s === 'string' ? s : '';
        }

        function titleOf(scene) {
            const T = sess.T;
            if (!T || typeof T.name !== 'function') return '';
            const s = T.name('place', scene.place);
            return typeof s === 'string' ? s : '';
        }

        // ---- frame loop -------------------------------------------------------------------

        function gradeMixing(now) {
            return grade.ms > 0 && now < grade.start + grade.ms;
        }

        function needsFrames(now) {
            if (fade || gradeMixing(now)) return true;
            for (let i = 0; i < fxs.length; i++) if (fxs[i].a !== fxs[i].target) return true;
            if (reduced) return false;
            if (cur && cur.pic && cur.scene.drift) return true;
            for (let i = 0; i < fxs.length; i++) if (fxs[i].fx.moving) return true;
            return !!layout && SG.stageSprites.animated(layout);
        }

        function schedule() {
            if (frameCancel || disposed || !active || !cur) return;
            if (!dirty && !needsFrames(kit.clock.now())) return;
            frameCancel = kit.clock.frame(tick);
        }

        function tick(now) {
            frameCancel = null;
            if (disposed || !active || !cur) return;
            const cap = now - lastInput > IDLE_AFTER_MS ? IDLE_FRAME_MS : FRAME_MS;
            if (lastDraw !== null && now - lastDraw < cap - CAP_TOLERANCE_MS) {
                frameCancel = kit.clock.frame(tick);
                return;
            }
            const dt = lastDraw === null ? 0 : Math.min(0.1, (now - lastDraw) / 1000);
            lastDraw = now;
            step(now, dt);
            render(now);
            drawCount += 1;
            dirty = false;
            schedule();
        }

        function markDirty() {
            dirty = true;
            schedule();
        }

        function input() {
            lastInput = kit.clock.now();
        }

        function step(now, dt) {
            for (let i = fxs.length - 1; i >= 0; i--) {
                const e = fxs[i];
                if (!reduced) e.fx.update(dt);
                if (e.a !== e.target) {
                    const d = dt / FX_FADE_S;
                    e.a = e.a < e.target ? Math.min(e.target, e.a + d) : Math.max(e.target, e.a - d);
                    if (reduced) e.a = e.target;
                }
                if (e.target === 0 && e.a === 0) dropFx(i);
            }
            if (grade.ms > 0 && now >= grade.start + grade.ms) {
                grade.from = grade.to;
                grade.ms = 0;
            }
        }

        // ---- drawing ----------------------------------------------------------------------

        function driftNow(now) {
            if (!cur.pic || !cur.scene.drift || reduced) {
                dS = 1;
                dX = 0;
                dY = 0;
                return;
            }
            const u = smooth(Math.abs(((now - sceneStart) / DRIFT_PERIOD_MS + cur.phase) % 1 * 2 - 1));
            dS = 1.04 + 0.04 * u;
            const amp = Math.min(0.03, (dS - 1) / 2 - 0.002);
            dX = bw * amp * cur.sx * (2 * u - 1);
            dY = bh * amp * cur.sy * (2 * u - 1);
        }

        function enterWorld() {
            ctx.save();
            if (dS !== 1) {
                ctx.translate(bw / 2 + dX, bh / 2 + dY);
                ctx.scale(dS, dS);
                ctx.translate(-bw / 2, -bh / 2);
            }
        }

        function drawFx(pass, now) {
            frameCtx.t = now - sceneStart;
            frameCtx.reduced = reduced;
            for (let i = 0; i < fxs.length; i++) {
                const e = fxs[i];
                if (e.fx.pass !== pass || e.a <= 0) continue;
                frameCtx.alpha = e.a;
                e.fx.draw(ctx, bw, bh, frameCtx);
            }
        }

        function drawPicture() {
            const pic = cur.pic;
            if (pic) {
                const iw = pic.naturalWidth || pic.width || 1600;
                const ih = pic.naturalHeight || pic.height || 900;
                const k = Math.max(bw / iw, bh / ih);
                ctx.drawImage(pic, (bw - iw * k) / 2, (bh - ih * k) / 2, iw * k, ih * k);
                return;
            }
            const key = bw + 'x' + bh;
            if (!cur.plate || cur.plateKey !== key) {
                cur.plate = SG.stagePaint.plate(bw, bh, { look: cur.scene.look, seed: cur.scene.seed, title: titleOf(cur.scene) });
                cur.plateKey = key;
            }
            ctx.drawImage(cur.plate, 0, 0);
        }

        function currentGrade(now) {
            if (!gradeMixing(now)) return grade.to;
            return SG.stageGrade.mix(grade.from, grade.to, smooth((now - grade.start) / grade.ms));
        }

        function render(now) {
            const scene = cur.scene;
            const t = now - sceneStart;
            if (layoutDirty) {
                layout = SG.stageSprites.layout(scene, art, bw, bh);
                layoutDirty = false;
            }
            const sprites = layout.items.length > 0;
            spriteOpts.reduced = reduced;
            driftNow(now);
            enterWorld();
            drawPicture();
            if (sprites) SG.stageSprites.draw(ctx, layout, 0, t, spriteOpts);
            ctx.restore();
            drawFx(PASSES[0], now);
            if (sprites) {
                enterWorld();
                SG.stageSprites.draw(ctx, layout, 1, t, spriteOpts);
                ctx.restore();
            }
            drawFx(PASSES[1], now);
            if (sprites) {
                enterWorld();
                SG.stageSprites.draw(ctx, layout, 2, t, spriteOpts);
                ctx.restore();
            }
            drawFx(PASSES[2], now);
            SG.stageGrade.apply(ctx, bw, bh, currentGrade(now), now);
            if (hoverBox) drawHover();
            if (fade) {
                const k = (now - fade.start) / fade.ms;
                if (snap && k < 1) {
                    ctx.save();
                    ctx.globalAlpha = 1 - smooth(k);
                    ctx.drawImage(snap, 0, 0, bw, bh);
                    ctx.restore();
                }
            }
        }

        function drawHover() {
            const glow = cur.scene.look && cur.scene.look.palette ? cur.scene.look.palette.glow : '#ffffff';
            enterWorld();
            ctx.strokeStyle = glow;
            ctx.shadowColor = glow;
            ctx.shadowBlur = 8;
            ctx.lineWidth = Math.max(1, bw / 1200);
            ctx.globalAlpha = 0.85;
            ctx.strokeRect(hoverBox[0], hoverBox[1], hoverBox[2], hoverBox[3]);
            ctx.restore();
        }

        // ---- scene changes ----------------------------------------------------------------

        function resolveGrade(id) {
            return id ? SG.stageGrade.resolve(pack, id) : null;
        }

        function fxKey(d) {
            return d.id + '|' + d.type + '|' + JSON.stringify(d.params);
        }

        const fxHooks = { wake: function () { if (!disposed) markDirty(); }, reduced: function () { return reduced; } };

        function dropFx(i) {
            const e = fxs.splice(i, 1)[0];
            if (e && e.fx.dispose) e.fx.dispose();
        }

        function syncFx(list, instant, seed) {
            for (let i = 0; i < fxs.length; i++) fxs[i].keep = false;
            for (let i = 0; i < list.length; i++) {
                const d = list[i];
                const key = fxKey(d);
                let found = null;
                for (let j = 0; j < fxs.length; j++) if (fxs[j].key === key) found = fxs[j];
                if (found) {
                    found.keep = true;
                    found.target = 1;
                    continue;
                }
                const fx = SG.stageFx.create(d, seed, fxHooks);
                if (fx) fxs.push({ fx: fx, id: d.id, key: key, a: instant ? 1 : 0, target: 1, keep: true });
            }
            for (let i = fxs.length - 1; i >= 0; i--) {
                if (fxs[i].keep) continue;
                if (instant) dropFx(i);
                else fxs[i].target = 0;
            }
        }

        function remember(id, img) {
            if (loadedCount >= 8) {
                Object.keys(loaded).forEach(function (k) { delete loaded[k]; });
                loadedCount = 0;
            }
            loaded[id] = img;
            loadedCount += 1;
        }

        function loadAssets(entry) {
            const scene = entry.scene;
            if (scene.image && !entry.pic) {
                art.picture(scene.image).then(function (img) {
                    if (disposed || !img) return;
                    remember(scene.image, img);
                    if (cur !== entry) return;
                    entry.pic = img;
                    markDirty();
                });
            }
            const seen = Object.create(null);
            scene.sprites.forEach(function (s) {
                if (seen[s.sheet]) return;
                seen[s.sheet] = true;
                art.sheet(s.sheet).then(function (ok) {
                    if (disposed || !ok) return;
                    layoutDirty = true;
                    markDirty();
                });
            });
        }

        function finishFade() {
            if (!fade) return;
            const f = fade;
            fade = null;
            f.cancel();
            f.resolve();
            markDirty();
        }

        function enter(scene) {
            const rg = SG.rng.fromSeed(scene.seed, 'drift');
            cur = {
                scene: scene, pic: scene.image && loaded[scene.image] ? loaded[scene.image] : null,
                phase: rg.next(), sx: (rg.next() < 0.5 ? -1 : 1) * (0.5 + 0.5 * rg.next()), sy: (rg.next() < 0.5 ? -1 : 1) * (0.5 + 0.5 * rg.next()),
                plate: null, plateKey: ''
            };
            sceneStart = kit.clock.now();
            layoutDirty = true;
            hovered = null;
            hoverBox = null;
            loadAssets(cur);
        }

        function takeSnap() {
            if (!snap || snap.width !== bw || snap.height !== bh) snap = kit.canvas(bw, bh);
            const c = snap.getContext('2d');
            if (!c) return false;
            c.clearRect(0, 0, bw, bh);
            c.drawImage(canvas, 0, 0, bw, bh);
            return true;
        }

        function sceneKey(scene) {
            return scene.seed + '|' + (scene.image || '');
        }

        function swap(scene, fadeMs) {
            input();
            finishFade();
            const ms = reduced ? Math.min(fadeMs, REDUCED_FADE_MS) : fadeMs;
            const had = !!cur && drawCount > 0 && ms > 0 && takeSnap();
            enter(scene);
            const g = resolveGrade(scene.grade);
            grade = { from: g, to: g, start: 0, ms: 0 };
            syncFx(scene.fx, true, scene.seed);
            let promise = Promise.resolve();
            if (had) {
                const start = kit.clock.now();
                promise = new Promise(function (resolve) {
                    fade = { start: start, ms: ms, resolve: resolve, cancel: kit.clock.after(ms + 20, finishFade) };
                });
            }
            markDirty();
            return promise;
        }

        function show(scene, opts) {
            if (disposed || !scene) return Promise.resolve();
            const wanted = opts && typeof opts.fadeMs === 'number' && Number.isFinite(opts.fadeMs) ? opts.fadeMs : FADE_MS;
            return swap(scene, Math.max(0, Math.min(5000, wanted)));
        }

        // Cue-driven changes of the same place: grade mix, effects in or out, sprites. A new place or picture fades.
        function update(scene) {
            if (disposed || !scene) return;
            if (!cur) {
                swap(scene, 0);
                return;
            }
            if (sceneKey(scene) !== sceneKey(cur.scene)) {
                swap(scene, FADE_MS);
                return;
            }
            input();
            const now = kit.clock.now();
            const next = resolveGrade(scene.grade);
            const from = currentGrade(now);
            cur.scene = scene;
            if (JSON.stringify(next) !== JSON.stringify(grade.to)) {
                grade = { from: from, to: next, start: now, ms: reduced ? REDUCED_FADE_MS : GRADE_MS };
            }
            syncFx(scene.fx, false, scene.seed);
            layoutDirty = true;
            loadAssets(cur);
            markDirty();
        }

        // ---- card, label, pointer ---------------------------------------------------------

        function showCard(text, ms) {
            if (disposed) return;
            input();
            if (cardCancel) cardCancel();
            const s = clip(text);
            if (!s) {
                kit.attr(card, 'hidden', true);
                return;
            }
            cardText.textContent = s;
            const look = cur && cur.scene.look ? cur.scene.look : null;
            SG.stagePaint.ornament(cardOrn, look ? look.ornament : 'rule', look);
            kit.attr(card, 'hidden', false);
            const wait = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? Math.min(ms, 10000) : 1600;
            cardCancel = kit.clock.after(wait, function () {
                cardCancel = null;
                kit.attr(card, 'hidden', true);
            });
        }

        function setLabel(text) {
            const s = clip(text);
            if (!s) {
                kit.attr(label, 'hidden', true);
                return;
            }
            label.textContent = s;
            kit.attr(label, 'hidden', false);
        }

        function pointer(ev) {
            const rect = canvas.getBoundingClientRect();
            const cx = typeof ev.clientX === 'number' ? ev.clientX : 0;
            const cy = typeof ev.clientY === 'number' ? ev.clientY : 0;
            const out = { hit: null, cx: cx, cy: cy, lx: cx - rect.left, ly: cy - rect.top };
            if (!cur || !(rect.width > 0) || !(rect.height > 0)) return out;
            if (cur.scene.hotspots.length === 0 && cur.scene.sprites.length === 0) return out;
            if (layoutDirty) {
                layout = SG.stageSprites.layout(cur.scene, art, bw, bh);
                layoutDirty = false;
            }
            // undo the camera drift that the last frame applied, so hotspots follow the picture
            const px = (out.lx / rect.width * bw - bw / 2 - dX) / dS + bw / 2;
            const py = (out.ly / rect.height * bh - bh / 2 - dY) / dS + bh / 2;
            out.hit = SG.stageSprites.hit(layout, cur.scene.hotspots, px, py, bw, bh);
            return out;
        }

        function onMove(ev) {
            input();
            const p = pointer(ev);
            if (!sameHit(p.hit, hovered)) {
                hovered = p.hit;
                hoverBox = p.hit ? SG.stageSprites.boxOf(layout, cur.scene.hotspots, p.hit, bw, bh) : null;
                canvas.style.cursor = p.hit ? 'pointer' : '';
                markDirty();
                if (onHitFn) onHitFn(p.hit, -1, p.cx, p.cy);
            }
            label.style.left = p.lx + 'px';
            label.style.top = p.ly + 'px';
        }

        function onLeave() {
            if (!hovered) return;
            hovered = null;
            hoverBox = null;
            canvas.style.cursor = '';
            kit.attr(label, 'hidden', true);
            markDirty();
            if (onHitFn) onHitFn(null, -1, 0, 0);
        }

        function onClick(ev) {
            input();
            const p = pointer(ev);
            if (p.hit && onHitFn) onHitFn(p.hit, typeof ev.button === 'number' ? ev.button : 0, p.cx, p.cy);
        }

        // ---- size and state ---------------------------------------------------------------

        function applySize(cw, ch) {
            if (!(cw > 0) || !(ch > 0)) return;
            const dpr = Math.min(2, Number(kit.root.devicePixelRatio) || 1);
            const f = Math.min(1, MAX_W / (cw * dpr), MAX_H / (ch * dpr));
            const w = Math.max(1, Math.round(cw * dpr * f));
            const h = Math.max(1, Math.round(ch * dpr * f));
            if (w === bw && h === bh) return;
            canvas.width = w;
            canvas.height = h;
            bw = w;
            bh = h;
            layoutDirty = true;
            markDirty();
        }

        function resize() {
            applySize(canvas.clientWidth || wrap.clientWidth, canvas.clientHeight || wrap.clientHeight);
        }

        function setActive(b) {
            const on = b !== false;
            if (on === active) return;
            active = on;
            if (!on) {
                if (frameCancel) frameCancel();
                frameCancel = null;
                return;
            }
            lastDraw = null;
            markDirty();
        }

        function setReduced(b) {
            reduced = !!b;
            markDirty();
        }

        function setPack(p) {
            pack = p || null;
            if (cur) {
                const g = resolveGrade(cur.scene.grade);
                grade = { from: g, to: g, start: 0, ms: 0 };
                markDirty();
            }
        }

        function setMeter(id, value) {
            if (typeof id !== 'string' || typeof value !== 'number' || !Number.isFinite(value)) return;
            meters[id] = value;
            markDirty();
        }

        function dispose() {
            if (disposed) return;
            finishFade();
            disposed = true;
            if (frameCancel) frameCancel();
            frameCancel = null;
            if (cardCancel) cardCancel();
            cardCancel = null;
            while (fxs.length) dropFx(fxs.length - 1);
            while (offs.length) offs.pop()();
            if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
            onHitFn = null;
            cur = null;
        }

        offs.push(kit.on(canvas, 'pointermove', onMove, signal));
        offs.push(kit.on(canvas, 'pointerleave', onLeave, signal));
        offs.push(kit.on(canvas, 'click', onClick, signal));
        offs.push(kit.observeSize(canvas, applySize, signal));
        offs.push(kit.onMotion(function () { setReduced(kit.reduced(sess.settings)); }, signal));
        offs.push(kit.watchActive(sess.shell, wrap, setActive, signal));
        resize();

        return {
            el: wrap,
            canvas: canvas,
            show: show,
            update: update,
            card: showCard,
            hover: setLabel,
            onHit: function (fn) { onHitFn = typeof fn === 'function' ? fn : null; },
            setActive: setActive,
            setReduced: setReduced,
            setPack: setPack,
            setMeter: setMeter,
            resize: resize,
            frames: function () { return drawCount; },
            dispose: dispose
        };
    }

    SG.stage = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 9: Run the suite and see it pass**

Run: `node scripts/test-aura-saga-stage.mjs`

Expected: exit code 0 and 8 lines that start with `PASS`.

- [ ] **Step 10: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 268 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 11: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add ui/js/desktop/apps/aura-saga/art.js ui/js/desktop/apps/aura-saga/stage-paint.js ui/js/desktop/apps/aura-saga/stage-grade.js ui/js/desktop/apps/aura-saga/stage-fx.js ui/js/desktop/apps/aura-saga/stage-sprites.js ui/js/desktop/apps/aura-saga/stage.js scripts/test-aura-saga-stage.mjs
git diff --cached --name-only
git commit -m "feat(aura-saga): canvas stage with backdrop, effects and grades" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/js/desktop/apps/aura-saga/art.js ui/js/desktop/apps/aura-saga/stage-paint.js ui/js/desktop/apps/aura-saga/stage-grade.js ui/js/desktop/apps/aura-saga/stage-fx.js ui/js/desktop/apps/aura-saga/stage-sprites.js ui/js/desktop/apps/aura-saga/stage.js scripts/test-aura-saga-stage.mjs
```
