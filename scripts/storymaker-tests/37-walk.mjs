// Walks with planted feet (film feel part B): the ramp ease, enter/exit length, the walk clock and the settle (v3 only).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import vm from 'node:vm';
import path from 'node:path';
import * as THREE from 'three';
import { loadSkeleton } from '../pet-skeleton.mjs';
import { loadPlayer, plain, readJSON, root } from '../storymaker-test-support.mjs';
import { t } from '../storymaker-test-context.mjs';

const { check, near, catalog, firewall, bundleScene } = t;
const SM = t.core();

const NARRATION = 'Eine Firewall prueft jedes Paket am Eingang und leitet es dann {1}weiter, wenn die Regeln es erlauben.';

// film(compose, beats, style): two actors on plain-stage; anna starts off stage by her own enter beat.
function film(compose, beats, style) {
    return {
        schema: 'storymaker/1', title: 'Walks', format: { aspect: '16:9', fps: 30 },
        style: Object.assign({ palette: 'sunny', font: 'default', captions: true, compose }, style),
        cast: [{ id: 'anna', name: 'Anna', character: 'char.office-woman-1' }, { id: 'bo', name: 'Bo', character: 'char.office-woman-1' }],
        scenes: [{ id: 's1', environment: 'env.plain-stage', narration: NARRATION, actors: [{ cast: 'bo', at: 'right', pose: 'stand' }], beats }]
    };
}
const compile = story => SM.compile(story, {}, t.catalog);
const sceneOf = out => out.timeline.scenes[0];
const actor = (out, id) => sceneOf(out).entities.find(e => e.id === id);
const round = (k, v) => typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v;

const GOLDEN = { none: "70e25fe5ba48d205be28ee2d14d1e716f7a144bd00780726a271be69b6af3758", v2: "606836f0149dc2f384684dc7b1f9f161bcfa25334c6f99e9580530a80e64b078" };
const MIX = [
    { do: 'enter', who: 'anna', to: 'left', from: 'left' },
    { do: 'walk', who: 'anna', to: 'center' },
    { do: 'walk', who: 'bo', to: 'left', ease: 'ease-in-out' },
    { do: 'walk', who: 'anna', to: 'right', ease: 'back-out' },
    { do: 'exit', who: 'bo' },
    { do: 'exit', who: 'anna', to: 'left', duration: 0.9 }
];

check('v2 and older stories keep their compile report and sampled actor states (golden from before part B)', () => {
    for (const [compose, want] of [['', GOLDEN.none], ['v2', GOLDEN.v2]]) {
        const out = compile(film(compose, MIX, { rhythm: 'calm' })), sc = sceneOf(out), rows = [];
        for (let s = 0; s <= (sc.end_frame - sc.start_frame) / 30 + 0.5; s += 0.1) for (const e of sc.entities) rows.push(SM.scene.evalEntity(e, s));
        const digest = crypto.createHash('sha256').update(JSON.stringify([out.report, rows], round)).digest('hex');
        assert.equal(digest, want, "compose \"" + compose + "\"");
    }
});

check('ramp: speed 0 at both ends, cruise in between, monotone, not nameable; lead fraction 0.844', () => {
    near(SM.ease('ramp', 0), 0, 1e-12); near(SM.ease('ramp', 1), 1, 1e-12);
    const h = 1e-4;
    assert.ok((SM.ease('ramp', h) - SM.ease('ramp', 0)) / h < 0.01, 'speed 0 at the start');
    assert.ok((SM.ease('ramp', 1) - SM.ease('ramp', 1 - h)) / h < 0.01, 'speed 0 at the end');
    const mid = (SM.ease('ramp', 0.6) - SM.ease('ramp', 0.5)) / 0.1;
    near(mid, 1 / (1 - 0.14), 1e-9, 'cruise speed');
    let last = 0;
    for (let u = 0; u <= 1; u += 0.01) { const v = SM.ease('ramp', u); assert.ok(v >= last - 1e-12); last = v; }
    assert.equal(SM.isEase('ramp'), false);
    near(SM.motion.leadFraction('ramp'), 0.844, 1e-9);
    near(SM.ease('ramp', 0.844), 0.9, 2e-3, 'the lead fraction is where the value first reaches 0.9');
});

check('v3 walks default to ramp (enter, exit, walk), an explicit ease wins, v2 stays linear', () => {
    const beats = [{ do: 'enter', who: 'anna', to: 'left' }, { do: 'walk', who: 'anna', to: 'center' }, { do: 'walk', who: 'bo', to: 'left', ease: 'ease-in' }, { do: 'exit', who: 'anna' }];
    const eases = out => ['anna', 'bo'].map(id => actor(out, id).x.segs.map(s => s.ease).join());
    assert.equal(eases(compile(film('v3', beats))).join('|'), 'ramp,ramp,ramp|ease-in');
    assert.equal(eases(compile(film('v2', beats))).join('|'), 'linear,linear,linear|ease-in');
    assert.equal(SM.motion.defaultEase({ do: 'move' }, true), 'quart-out');
    near(SM.motion.leadOf({ do: 'walk' }, 2, true), 0.844 * 2, 1e-9);
    near(SM.motion.leadOf({ do: 'walk' }, 2), 0.9 * 2, 1e-9);
});

// codeWalk(v3, walkOpts): the x track of the actor of a code scene that walks once.
function codeWalk(v3, walkOpts) {
    const ctx = loadPlayer();
    vm.runInContext(bundleScene(`export default function scene(api) { const a = api.add('char.office-woman-1', { at: 'left' }); a.walkTo('right', ${JSON.stringify(walkOpts)}); api.duration(4); }`, 'w'), ctx);
    const C = ctx.StorymakerCore, plan = C.planTiming(firewall, {}, catalog), id = 's3';
    const opts = { sceneId: id, index: plan.scenes[id].index, catalog, aspect: '16:9', width: 1920, height: 1080, fps: 30, cues: plan.scenes[id].cues, palette: plan.palette, families: plan.fontFamilies, styleFont: 'default', safe: catalog.stage.safe, environment: plan.scenes[id].environment, variant: plan.scenes[id].variant, v3 };
    return C.codescene.build(ctx.self.__smScene, opts).entities[0].x.segs[0].ease;
}

check('code-scene walkTo defaults to ramp in v3 only; an explicit ease wins; the plan carries v3', () => {
    assert.equal(codeWalk(true, {}), 'ramp');
    assert.equal(codeWalk(false, {}), 'linear');
    assert.equal(codeWalk(true, { ease: 'ease-out' }), 'ease-out');
    const story = film('v3', []);
    assert.equal(SM.planTiming(story, {}, t.catalog).v3, true);
    assert.equal(SM.planTiming(film('v2', []), {}, t.catalog).v3, false);
});

check('v3 enter and exit last as long as their walk, clamped to 0.6..2 s; v2 keeps 0.6 s; an explicit duration and walk stay', () => {
    const beats = [
        { do: 'enter', who: 'anna', to: 'left' },
        { do: 'exit', who: 'anna', to: 'far-left' },
        { do: 'enter', who: 'anna', from: 'right', to: 'center' },
        { do: 'exit', who: 'anna', duration: 0.9 },
        { do: 'walk', who: 'bo', to: 'left' }
    ];
    const len = out => actor(out, 'anna').walks.list.map(w => w.t1 - w.t0);
    const v2 = compile(film('v2', beats)), v3 = compile(film('v3', beats)), lens = len(v3);
    len(v2).forEach((d, k) => { if (k !== 3) near(d, 0.6, 1e-9, 'v2 enter/exit ' + k); });
    near(len(v2)[3], 0.9, 1e-9);
    near(lens[3], 0.9, 1e-9, 'explicit duration');
    lens.forEach((d, k) => assert.ok(d >= 0.6 - 1e-9 && d <= 2 + 1e-9, 'clamped ' + k + ': ' + d));
    assert.ok(lens[0] > 0.6 && lens[2] > 0.6, 'a long way takes longer than 0.6 s: ' + lens.join());
    // the length is the walk time of the distance: 220 px beyond the visible slice up to the spot, at 12 %/s of the width
    const x = actor(v3, 'anna').x.segs[0];
    near(x.t1 - x.t0, Math.min(2, Math.max(0.6, Math.abs(x.to - x.from) / (0.12 * 1920 * 0.97))), 0.06, 'enter length follows the distance');
    const bo = actor(v3, 'bo').walks.list[0], boV2 = actor(v2, 'bo').walks.list[0];
    near(bo.t1 - bo.t0, boV2.t1 - boV2.t0, 1e-9, 'walk keeps walkSeconds in v3');
});

const dist = (e, a, b) => Math.hypot(e.x.at(b) - e.x.at(a), e.y.at(b) - e.y.at(a));

check('v3 walk clock: walkCycles x stride is the distance covered, for ramp, linear and a calm rhythm; v2 has no walkCycles', () => {
    const beats = [{ do: 'enter', who: 'anna', to: 'left' }, { do: 'walk', who: 'anna', to: 'right' }, { do: 'walk', who: 'bo', to: 'left', ease: 'ease-in-out', duration: 3 }];
    for (const style of [{}, { rhythm: 'calm' }]) {
        const out = compile(film('v3', beats, style));
        for (const id of ['anna', 'bo']) {
            const e = actor(out, id);
            assert.ok(e.walks.list.length >= 1 && e.walks.list.every(w => w.data.stride > 0), 'every walking interval carries a stride');
            for (const w of e.walks.list) for (let k = 0; k <= 8; k++) {
                const at = w.t0 + (w.t1 - w.t0) * k / 8 - (k === 8 ? 1e-9 : 0), s = SM.scene.evalEntity(e, at);
                near((s.walkCycles - SM.scene.evalEntity(e, w.t0).walkCycles) * w.data.stride, dist(e, w.t0, at), 1e-6, id + ' distance since the start of the walk at ' + at);
                assert.ok(s.walkWeight >= 0 && s.walkWeight <= 1);
            }
        }
    }
    // the speed of the legs stays today's: a linear walk at the default speed makes one cycle per second (decision 9)
    const lin = actor(compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear' }])), 'bo'), w = lin.walks.list[0];
    for (const k of [0.25, 0.5, 0.9]) near(SM.scene.evalEntity(lin, w.t0 + (w.t1 - w.t0) * k).walkCycles, (w.t1 - w.t0) * k, 1e-6, 'one cycle per second at k=' + k);
    // the stride is the character's walk.stride_px at the mean depth scale of the walk; without it the cycle's 16 % of 1920 px x 1 s
    const withWalk = JSON.parse(JSON.stringify(catalog)), char = withWalk.entries.find(e => e.id === 'char.office-woman-1');
    assert.equal(char.walk, undefined, 'the mini catalog has no walk field: the fallback applies above');
    char.walk = { stride_px: 200, contacts: [0.1, 0.6] };
    const own = actor(SM.compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear' }]), {}, withWalk), 'bo').walks.list[0].data.stride;
    const cyc = catalog.entries.find(e => e.id === 'cycle.walk'), cycle = cyc.speed / 100 * 1920 * cyc.period;
    near(own / w.data.stride, 200 / cycle, 1e-9, 'the character walk.stride_px replaces the cycle fallback at the same depth');
    assert.ok(w.data.stride / cycle > 0.6 && w.data.stride / cycle <= 1.05, 'fallback: the cycle speed x 1920 x period at the mean depth scale ' + w.data.stride / cycle);
    // ramp: the legs stand at both ends of the walk and run faster in between
    const ramp = actor(compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left' }])), 'bo'), r = ramp.walks.list[0], d = r.t1 - r.t0;
    const c = k => SM.scene.evalEntity(ramp, r.t0 + d * k).walkCycles;
    assert.ok(c(0.02) < c(0.999) * 0.02, 'slow start');
    assert.ok(c(0.5) - c(0.4) > c(0.1) - c(0), 'faster in the middle');
    // v2: no clock
    const v2 = actor(compile(film('v2', beats)), 'anna');
    const s2 = SM.scene.evalEntity(v2, v2.walks.list[1].t0 + 0.2);
    assert.equal(s2.walkCycles, undefined); assert.equal(s2.walkWeight, undefined); assert.ok(s2.walkTime > 0);
    assert.equal(JSON.stringify(v2.walks.list[0].data), '{}');
});

check('the 2D rig samples cycle.walk at frac(walkCycles) in v3 and at walkTime otherwise', () => {
    const core = loadPlayer().StorymakerCore, cyc = core.scene.indexCatalog(catalog).cycles.walk;
    const rc = { cat: core.scene.indexCatalog(catalog) }, base = { pose: { a: 'stand', b: 'stand', u: 1 }, facing: 1, look: null, expression: 'neutral', phase: 0, gesture: null, mouth: null };
    const offsets = st => JSON.stringify(core.render.rigState(st, 0, rc, {}).offsets);
    const round = v => JSON.stringify(v, (k, x) => typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x);
    const v3 = Object.assign({}, base, { walkTime: 7.3, walkCycles: 12.3, walkWeight: 1 }), v2 = Object.assign({}, base, { walkTime: 0.3 * cyc.period });
    assert.equal(round(core.render.rigState(v3, 0, rc, {}).offsets), round(core.render.rigState(v2, 0, rc, {}).offsets), 'the clock replaces the time');
    assert.notEqual(round(core.render.rigState(v3, 0, rc, {}).offsets), round(core.render.rigState(Object.assign({}, v3, { walkCycles: 12.8 }), 0, rc, {}).offsets));
});

check('the 3D rig samples walk-happy at frac(walkCycles) x clip duration in v3 and at walkTime otherwise', async () => {
    const core = loadPlayer({ StorymakerVendor: { THREE }, TextDecoder }).StorymakerCore;
    const { gltf } = await loadSkeleton(path.join(root, 'assets/storymaker/models/hoodie.glb'));
    const pack = readJSON('assets/storymaker/models/hoodie-motions.json'), rig = core.modelRig.create(gltf.scene, pack), dur = rig.clips['walk-happy'].duration;
    const snap = () => JSON.stringify([...rig.objects.values()].map(o => [o.name, o.position.toArray(), o.quaternion.toArray()]));
    const state = extra => Object.assign({ pose: { a: 'stand', b: 'stand', u: 1 }, walkTime: null, phase: 0, expression: 'neutral', facing: 1 }, extra);
    const pres = { view: 'profile', mouth: 'rest' };
    core.modelRig.apply(rig, state({ walkTime: 0.3 * dur + 5 * dur }), 3, pres); // the clock of the old path, a whole blend (no entity)
    const old = snap();
    core.modelRig.apply(rig, state({ walkTime: 99, walkCycles: 7.3, walkWeight: 1 }), 3, pres);
    assert.equal(snap(), old, 'walkCycles 7.3 shows the clip at 0.3 of its duration');
    core.modelRig.apply(rig, state({ walkTime: 99, walkCycles: 7.6, walkWeight: 1 }), 3, pres);
    assert.notEqual(snap(), old);
});

check('walkWeight: rises over 0.18 s, stays 1 while the legs run, settles 1 to 0 over 0.35 s after the end; a new walk wins', () => {
    const out = compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear' }, { do: 'wait', seconds: 3 }, { do: 'walk', who: 'bo', to: 'right', ease: 'linear' }]));
    const bo = actor(out, 'bo'), [a, c] = bo.walks.list, ev = s => SM.scene.evalEntity(bo, s);
    near(ev(a.t0).walkWeight, 0, 1e-12, 'zero at the start');
    near(ev(a.t0 + 0.09).walkWeight, 0.5, 1e-9, 'half way through the start blend');
    near(ev(a.t0 + 0.18).walkWeight, 1, 1e-12); near(ev(a.t1 - 0.01).walkWeight, 1, 1e-12, 'no end blend inside the walk');
    near(ev(a.t1).walkWeight, 1, 1e-12, 'the settle starts at full weight');
    near(ev(a.t1 + 0.175).walkWeight, 0.5, 1e-9, 'half way through the settle');
    near(ev(a.t1 + 0.35).walkWeight, 0, 1e-12); assert.equal(ev(a.t1 + 0.35).walkCycles, null, 'then the clock is gone');
    let last = 1;
    for (let k = 0; k <= 35; k++) { const w = ev(a.t1 + k * 0.01).walkWeight; assert.ok(w <= last + 1e-12); last = w; }
    // the cycle holds its phase at t1 while the actor stands
    const held = ev(a.t1).walkCycles;
    for (const dt of [0.05, 0.2, 0.34]) near(ev(a.t1 + dt).walkCycles, held, 1e-12, 'held phase');
    assert.ok(held > 0.5);
    assert.equal(ev(c.t0 - 0.5).walkWeight, 0, 'long after, the legs are idle');
    // a new walk inside the settle wins: its own clock, its own start blend
    const chain = actor(compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear' }, { do: 'walk', who: 'bo', to: 'right', ease: 'linear', delay: 0.15 }])), 'bo');
    const [w1, w2] = chain.walks.list;
    assert.ok(w2.t0 > w1.t1 && w2.t0 < w1.t1 + 0.35, 'the second walk starts inside the settle: ' + (w2.t0 - w1.t1));
    const e1 = SM.scene.evalEntity(chain, (w1.t1 + w2.t0) / 2), e2 = SM.scene.evalEntity(chain, w2.t0 + 0.05);
    near(e1.walkCycles, SM.scene.evalEntity(chain, w1.t1).walkCycles, 1e-12, 'still the first walk');
    near(e2.walkCycles, SM.scene.evalEntity(chain, w1.t1).walkCycles + Math.hypot(chain.x.at(w2.t0 + 0.05) - chain.x.at(w2.t0), chain.y.at(w2.t0 + 0.05) - chain.y.at(w2.t0)) / w2.data.stride, 1e-6, 'the new walk continues the phase of the first');
    assert.ok(e2.walkWeight > 0.5, 'and keeps the carried weight');
    // the settle adds no scene time
    const plain = compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left' }]));
    assert.equal(SM.scene.entityEnd(actor(plain, 'bo')), actor(plain, 'bo').walks.list[0].t1);
});

check('v3 turning follows the weight: the 2D view switches at 0.5, the 3D yaw is interpolated, the cycle blends with the idle', () => {
    const core = loadPlayer().StorymakerCore, cat = core.scene.indexCatalog(catalog), rc = { cat };
    const base = { pose: { a: 'stand', b: 'stand', u: 1 }, facing: 1, look: null, expression: 'neutral', phase: 0, gesture: null, mouth: null, walkTime: 0, walkCycles: 0.3 };
    const rs = w => core.render.rigState(Object.assign({}, base, { walkWeight: w }), 0, rc, {});
    assert.equal(rs(0.49).view, 'three_quarter'); assert.equal(rs(0.5).view, 'profile'); assert.equal(rs(0).walkWeight, 0);
    assert.equal(JSON.stringify(rs(0).offsets), JSON.stringify(core.render.rigState(Object.assign({}, base, { walkTime: null, walkCycles: null, walkWeight: 0 }), 0, rc, {}).offsets), 'weight 0 is the idle');
    assert.equal(rs(0.5).idleView, 'three_quarter');
    assert.ok(Math.abs(rs(0.5).offsets.upper_leg_l) < Math.abs(rs(1).offsets.upper_leg_l), 'half the amplitude');
});

const real = readJSON('ui/img/storymaker/catalog.json');
check('the three 3D characters carry a measured walk (stride_px, two contacts) in the catalog', () => {
    for (const id of ['hoodie', 'professor', 'punk']) {
        const w = real.entries.find(e => e.id === 'char.' + id).walk;
        assert.ok(w.stride_px >= 200 && w.stride_px <= 400, id + ' stride ' + w.stride_px);
        assert.ok(w.contacts.length === 2 && w.contacts[0] >= 0 && w.contacts[0] < w.contacts[1] && w.contacts[1] < 1, id + ' contacts');
    }
    assert.equal(SM.walk.strideOf(real.entries.find(e => e.id === 'char.hoodie'), { speed: 16, period: 1 }, 0.5, 2), 313);
    near(SM.walk.strideOf({}, { speed: 16, period: 1 }, 1, 1), 307.2, 1e-9);
});

// ---- footsteps: SM.walk.footfalls and the step sounds of a v3 story with auto_sfx on a floor with a surface
function stepCatalog(surface, stride) {
    const c = JSON.parse(JSON.stringify(catalog));
    const env = c.entries.find(e => e.id === 'env.plain-stage');
    if (surface) env.surface = surface; else delete env.surface;
    const pop = c.entries.find(e => e.id === 'sfx.pop');
    for (const s of ['wood', 'concrete', 'carpet', 'grass']) {
        const e = JSON.parse(JSON.stringify(pop));
        Object.assign(e, { id: 'sfx.step-' + s, name: 'sfx.step-' + s, file: 'sfx/step-' + s + '_1.wav', impact_ms: 2.5, takes: [1, 2, 3, 4].map(n => ({ file: 'sfx/step-' + s + '_' + n + '.wav', dur_ms: 120, onset_ms: 0, peak_ms: n, impact_ms: n, l50_lufs: -18, true_peak_dbtp: -3 })) });
        c.entries.push(e);
    }
    c.entries.find(e => e.id === 'char.office-woman-1').walk = { stride_px: stride || 200, contacts: [0.1, 0.6] };
    return c;
}
const stepsOf = (out, id) => plain(out.report.audio_events).filter(e => e.kind === 'sfx' && e.ref.startsWith('sfx.step-') && (!id || e.ref === id));
const BO_WALK = [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear' }];

check('footfalls: strictly increasing, one per crossing of n + contact, at the right distance; none before t0 + 0.05 s', () => {
    const raw = stepCatalog('wood'), cat = SM.scene.indexCatalog(raw), out = SM.compile(film('v3', BO_WALK, { auto_sfx: true }), {}, raw);
    const bo = actor(out, 'bo'), iv = bo.walks.list[0], stride = iv.data.stride;
    const ff = SM.walk.footfalls(sceneOf(out), bo, iv, cat);
    const total = Math.hypot(bo.x.at(iv.t1) - bo.x.at(iv.t0), bo.y.at(iv.t1) - bo.y.at(iv.t0)) / stride;
    // a linear walk covers `total` cycles evenly: the contact at cycle n + c falls at t0 + (n + c) / total x (t1 - t0)
    const expect = []; for (let n = 0; n <= total; n++) for (const c of [0.1, 0.6]) if (n + c <= total && iv.t0 + (n + c) / total * (iv.t1 - iv.t0) > iv.t0 + 0.05) expect.push(n + c);
    assert.ok(expect.length >= 4, 'the walk has several steps: ' + expect.length);
    assert.equal(ff.length, expect.length);
    ff.forEach((f, i) => {
        assert.equal(f.k, i);
        if (i) assert.ok(f.t > ff[i - 1].t);
        assert.ok(f.t > iv.t0 + 0.05 && f.t <= iv.t1 + 1e-9);
        near(Math.hypot(bo.x.at(f.t) - bo.x.at(iv.t0), bo.y.at(f.t) - bo.y.at(iv.t0)) / stride, expect[i], 1e-6, 'cycles at footfall ' + i);
    });
    // without a measured walk the contacts are 0 and 0.5; the cycle 0 contact falls at t0 and is dropped (not after t0 + 0.05)
    const plainRaw = JSON.parse(JSON.stringify(raw)); delete plainRaw.entries.find(e => e.id === 'char.office-woman-1').walk;
    const out2 = SM.compile(film('v3', BO_WALK, { auto_sfx: true }), {}, plainRaw), bo2 = actor(out2, 'bo'), iv2 = bo2.walks.list[0];
    const ff2 = SM.walk.footfalls(null, bo2, iv2, SM.scene.indexCatalog(plainRaw));
    near(Math.hypot(bo2.x.at(ff2[0].t) - bo2.x.at(iv2.t0), bo2.y.at(ff2[0].t) - bo2.y.at(iv2.t0)) / iv2.data.stride % 1, 0.5, 1e-6, 'the first footfall is the 0.5 contact');
    // an actor that is not visible does not step
    bo.alpha.add(iv.t0, iv.t0, 0, 'linear');
    assert.equal(SM.walk.footfalls(null, bo, iv, cat).length, 0, 'invisible');
});

check('footsteps: sfx.step-<surface> events at footfall - 0.03 s - impact, takes rotate, one per footfall', () => {
    for (const [surface, ref] of [['wood', 'sfx.step-wood'], ['grass', 'sfx.step-grass']]) {
        const raw = stepCatalog(surface), out = SM.compile(film('v3', BO_WALK, { auto_sfx: true }), {}, raw);
        const bo = actor(out, 'bo'), iv = bo.walks.list[0], ff = SM.walk.footfalls(null, bo, iv, SM.scene.indexCatalog(raw));
        const ev = stepsOf(out);
        assert.equal(ev.length, ff.length);
        assert.ok(ev.every(e => e.ref === ref && e.scene_id === 's1'));
        ev.forEach((e, i) => {
            near(e.start_ms, Math.max(0, ff[i].t - 0.03 - (e.take + 1) / 1000) * 1000, 1, 'event ' + i);
            if (i) assert.notEqual(e.take, ev[i - 1].take, 'takes rotate');
        });
    }
});

check('footsteps: at most 40 per walking beat', () => {
    const raw = stepCatalog('wood', 25), cat = SM.scene.indexCatalog(raw), beats = [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear', duration: 6 }];
    const out = SM.compile(film('v3', beats, { auto_sfx: true }), {}, raw), bo = actor(out, 'bo'), iv = bo.walks.list[0];
    assert.equal(SM.walk.MAX_FOOTFALLS, 40);
    const total = Math.hypot(bo.x.at(iv.t1) - bo.x.at(iv.t0), bo.y.at(iv.t1) - bo.y.at(iv.t0)) / iv.data.stride;
    assert.ok(total * 2 > 41, 'the walk has more than 40 steps: ' + total * 2);
    assert.equal(SM.walk.footfalls(null, bo, iv, cat).length, 40);
    assert.equal(stepsOf(out).length, 40);
});

check('footsteps: none without v3, auto_sfx or a surface, none on a back-out walk', () => {
    const run = (compose, style, surface, beats) => stepsOf(SM.compile(film(compose, beats || BO_WALK, style), {}, stepCatalog(surface))).length;
    assert.ok(run('v3', { auto_sfx: true }, 'wood') > 0);
    assert.equal(run('v2', { auto_sfx: true }, 'wood'), 0, 'v2');
    assert.equal(run(undefined, { auto_sfx: true }, 'wood'), 0, 'no compose');
    assert.equal(run('v3', {}, 'wood'), 0, 'auto_sfx off');
    assert.equal(run('v3', { auto_sfx: false }, 'wood'), 0, 'auto_sfx false');
    assert.equal(run('v3', { auto_sfx: true }, null), 0, 'no surface');
    assert.equal(run('v3', { auto_sfx: true }, 'wood', [{ do: 'walk', who: 'bo', to: 'left', ease: 'back-out' }]), 0, 'back-out');
    assert.equal(run('v3', { auto_sfx: true }, 'wood', [{ do: 'walk', who: 'bo', to: 'left', ease: 'bounce-out' }]), 0, 'bounce-out');
    // enter and exit step too; a plain move does not walk
    assert.ok(run('v3', { auto_sfx: true }, 'wood', [{ do: 'enter', who: 'anna', to: 'left' }]) > 0, 'enter');
    assert.ok(run('v3', { auto_sfx: true }, 'wood', [{ do: 'exit', who: 'bo' }]) > 0, 'exit');
    assert.equal(run('v3', { auto_sfx: true }, 'wood', [{ do: 'move', target: 'bo', to: 'left' }]), 0, 'move');
});

check('footsteps: the real catalog gives a v3 walk in the office carpet steps with the measured contacts of the character', () => {
    const story = film('v3', BO_WALK, { auto_sfx: true });
    story.cast[1].character = 'char.hoodie'; story.scenes[0].environment = 'env.office';
    const out = SM.compile(story, {}, real), ev = stepsOf(out);
    assert.ok(ev.length >= 4 && ev.every(e => e.ref === 'sfx.step-carpet'), 'steps on the office carpet: ' + ev.length);
    story.scenes[0].environment = 'env.abstract-tech';
    assert.equal(stepsOf(SM.compile(story, {}, real)).length, 0, 'abstract-tech is silent');
});

check('chained walks keep the legs: the weight starts at the carried settle weight, the phase is continuous over the join, a gap of SETTLE or more starts clean', () => {
    const join = delay => {
        const e = actor(compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear' }, { do: 'walk', who: 'bo', to: 'right', ease: 'linear', delay }])), 'bo');
        return { e, w1: e.walks.list[0], w2: e.walks.list[1], ev: s => SM.scene.evalEntity(e, s) };
    };
    for (const delay of [0, 0.15, 0.3]) {
        const { w1, w2, ev } = join(delay), before = ev(w2.t0 - 1e-7), at = ev(w2.t0);
        assert.ok(w2.t0 >= w1.t1 - 1e-9 && w2.t0 < w1.t1 + 0.35, 'inside the settle: ' + (w2.t0 - w1.t1));
        assert.ok(before.walkWeight > 0.05, 'the first walk is still settling: ' + before.walkWeight);
        assert.ok(at.walkWeight >= before.walkWeight - 1e-6, 'weight at the join ' + at.walkWeight + ' keeps ' + before.walkWeight + ' (delay ' + delay + ')');
        near(at.walkCycles, before.walkCycles, 1e-6, 'the phase does not jump at the join (delay ' + delay + ')');
        let last = at.walkWeight;
        for (let s = w2.t0; s <= w2.t0 + 0.4; s += 1 / 30) { const e = ev(s); assert.ok(e.walkWeight >= last - 1e-9 || e.walkWeight >= 0.999, 'no dip after the join'); last = e.walkWeight; }
        const adv = ev(w2.t0 + 1 / 30).walkCycles - at.walkCycles;
        assert.ok(adv >= 0 && adv < 0.2, 'the next frame advances by a frame: ' + adv);
    }
    const { w1, w2, ev } = join(0.5);
    assert.ok(w2.t0 >= w1.t1 + 0.35, 'a gap of SETTLE or more');
    near(ev(w2.t0).walkWeight, 0, 1e-12, 'starts at weight 0');
    near(ev(w2.t0 + 0.05).walkCycles * w2.data.stride, Math.hypot(ev(w2.t0 + 0.05).x - ev(w2.t0).x, ev(w2.t0 + 0.05).y - ev(w2.t0).y), 1e-6, 'counts from its own start');
});

check('footsteps: two walking beats of one actor that start together each keep their own footfalls', () => {
    for (const beats of [
        [{ do: 'enter', who: 'anna', to: 'left' }, { do: 'walk', who: 'anna', to: 'right', with: 'prev' }],
        [{ do: 'walk', who: 'bo', to: 'left' }, { do: 'exit', who: 'bo', with: 'prev' }]
    ]) {
        const out = SM.compile(film('v3', beats.concat([{ do: 'wait', seconds: 4 }]), { auto_sfx: true }), {}, stepCatalog('wood')); // a wait keeps every step inside the film
        const e = actor(out, beats[0].who), [a, b] = e.walks.list;
        assert.equal(e.walks.list.length, 2);
        assert.ok(Math.abs(a.t0 - b.t0) < 1e-9, 'the walks start together');
        const want = [a, b].map(iv => SM.walk.footfalls(sceneOf(out), e, iv, SM.scene.indexCatalog(stepCatalog('wood'))).length);
        assert.ok(want[0] > 0 && want[1] > 0 && want[0] !== want[1], 'the two walks differ: ' + want);
        assert.equal(stepsOf(out).length, want[0] + want[1], 'each walk gives its own steps: ' + want);
    }
});
