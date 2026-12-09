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

await check('glyph: atlas sheet glyphs_<set> draws the member frame, tinted; otherwise the rune', () => {
    const { SG, env } = setup();
    const look = SG.scene.look({ id: 'x', story: { id: 'x', meters: {} } });
    const pack = { story: { sets: { ruf: ['a', 'b', 'c'] } } };
    const drawn = [];
    const art = (frames) => ({
        info: (id) => (id === 'glyphs_ruf' ? { frames, pivot: 'center', cw: 8, ch: 8 } : null),
        drawFrame: (ctx, id, frame, x, y, h) => { drawn.push([id, frame, x, y, h]); ctx.drawImage({}, 0, 0, 8, 8, 0, 0, 8, 8); return true; }
    });
    const paint = (member) => {
        const c = SG.kit.canvas(28, 28);
        SG.stagePaint.glyph(c, 'ruf', member, look);
        return c.getContext('2d');
    };
    SG.stagePaint.setGlyphSource({ art: art([[0], [1], [2]]), pack });
    const ctx = paint('b');
    assert.deepEqual(drawn, [['glyphs_ruf', 1, 14, 14, 28]], 'member index 1 -> frame 1, centred');
    assert.equal(ctx.count('stroke'), 0, 'no rune strokes on the art path');
    assert.ok(ctx.ofOp('fillRect').length === 1 && ctx.globalCompositeOperation !== undefined, 'tint fill after the frame');
    // too few frames, an unknown member, another set: the procedural rune
    drawn.length = 0;
    SG.stagePaint.setGlyphSource({ art: art([[0], [1]]), pack });
    assert.ok(paint('b').count('stroke') >= 2 && drawn.length === 0, 'short sheet falls back');
    SG.stagePaint.setGlyphSource({ art: art([[0], [1], [2]]), pack });
    assert.ok(paint('zz').count('stroke') >= 2 && drawn.length === 0, 'unknown member falls back');
    SG.stagePaint.setGlyphSource(null);
    assert.ok(paint('b').count('stroke') >= 2 && drawn.length === 0, 'no source: rune');
    // repaint reaches the glyph canvases below a node
    SG.stagePaint.setGlyphSource({ art: art([[0], [1], [2]]), pack });
    const holder = SG.kit.el('div');
    const c = SG.kit.canvas(20, 20);
    c.className = 'sg-glyph';
    SG.kit.attr(c, 'data-sg-set', 'ruf');
    SG.kit.attr(c, 'data-sg-id', 'c');
    holder.appendChild(c);
    env.document.body.appendChild(holder);
    SG.stagePaint.repaintGlyphs(holder, look);
    assert.deepEqual(drawn, [['glyphs_ruf', 2, 10, 10, 20]]);
    SG.stagePaint.setGlyphSource(null);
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

await check('showEnding swaps to the panel picture; artState and sprite ids; coverPicture', async () => {
    // without a listed panel nothing changes
    const none = setup({ assets: { art: ['steg'], atlas: false } });
    none.stage.show(none.scene({ image: 'steg' }), { fadeMs: 0 });
    assert.equal(none.stage.showEnding('gut'), false);
    assert.equal(none.stage.artState().picture, 'steg');
    // the stand-in art of a stage made without an art object
    const bare = SG_bare();
    assert.equal(bare.showEnding('gut'), false);
    function SG_bare() {
        const t = setup();
        const s = t.SG.stage.create(t.host, t.session);
        s.show(t.scene(), { fadeMs: 0 });
        return s;
    }

    const t = setup({ assets: { art: ['steg', 'guide', 'ending_gut', 'ending_boese'], atlas: true } });
    const { env, SG, scene, stage } = t;
    env.json(ART + 'atlas.json', ATLAS);
    for (const f of ['steg', 'ending_gut']) env.images.set(ART + f + '.webp', { w: 1600, h: 900 });
    env.images.set(ART + 'guide.webp', { w: 128, h: 64 });
    env.images.set(ART + 'ending_boese.webp', { error: true });
    const sprite = { key: 'p0', sheet: 'guide', clip: null, x: 0.5, y: 0.9, layer: 1, scale: 1, flip: false, h: null, hit: null };
    stage.show(scene({ image: 'steg', sprites: [sprite], hotspots: [{ kind: 'thing', id: 'fluss', rect: [0.1, 0.5, 0.2, 0.2] }] }), { fadeMs: 0 });
    await env.settle();
    env.frames(3);
    let st = plain(stage.artState());
    assert.deepEqual(st, { picture: 'steg', pictureDrawn: true, sheets: ['guide'], drawn: ['guide'] });

    // a failed picture keeps the scene (true is still returned at once)
    assert.equal(stage.showEnding('boese'), true);
    await env.settle();
    env.advance(2000);
    assert.equal(stage.artState().picture, 'steg');

    assert.equal(stage.showEnding('gut'), true, 'listed: true at once');
    assert.equal(stage.artState().picture, 'steg', 'the scene changes only after the load');
    await env.settle();
    env.advance(2000);
    st = plain(stage.artState());
    assert.equal(st.picture, 'ending_gut');
    assert.equal(st.pictureDrawn, true, 'the picture is there at the first frame, not the plate');
    assert.deepEqual(st.drawn, [], 'no sprites on the panel picture');
    // no hotspots: a click on the old hotspot reports nothing
    const seen = [];
    stage.onHit((h) => seen.push(h));
    env.fire(stage.canvas, 'click', { clientX: 128, clientY: 216, button: 0 });
    assert.equal(seen.length, 0);

    // a stage disposed during the load keeps nothing
    const late = setup({ assets: { art: ['steg', 'ending_gut'], atlas: false } });
    late.env.images.set(ART + 'ending_gut.webp', { w: 1600, h: 900, delay: 50 });
    late.stage.show(late.scene({ image: 'steg' }), { fadeMs: 0 });
    assert.equal(late.stage.showEnding('gut'), true);
    late.stage.dispose();
    await late.env.settle();
    late.env.advance(2000);

    // the cover picture: cover-fit over the whole canvas, then the frame line
    const cv = SG.kit.canvas(320, 180);
    const g = cv.getContext('2d');
    SG.stagePaint.coverPicture(cv, { naturalWidth: 1600, naturalHeight: 900 }, scene().look);
    assert.equal(g.images.length, 1);
    assert.deepEqual(plain(g.images[0].slice(1)), [0, 0, 320, 180], 'a 16:9 picture fits exactly');
    assert.ok(g.ofOp('strokeRect').length >= 1, 'the frame line');
    const sq = SG.kit.canvas(320, 180).getContext('2d');
    SG.stagePaint.coverPicture(sq.canvas, { naturalWidth: 900, naturalHeight: 900 }, scene().look);
    assert.deepEqual(plain(sq.images[0].slice(1)), [0, -70, 320, 320], 'a square picture is cropped to fill');
});

summary();
