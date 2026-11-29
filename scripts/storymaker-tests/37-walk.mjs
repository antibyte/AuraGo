// Walks with planted feet (film feel part B): the ramp ease, enter/exit length, the walk clock and the settle (v3 only).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { loadPlayer } from '../storymaker-test-support.mjs';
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
