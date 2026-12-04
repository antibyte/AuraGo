import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// Round 13 hero art: sheets, clip table, per-hero scale, anchors and the not-loaded fallback.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const appDir = path.join(rootDir, 'ui/js/desktop/apps/runenpfad');

const sandbox = { console, Math, Number, String, Boolean, Array, Object, Map, Set, JSON, Promise, WeakMap };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
for (const m of ['art', 'hero-art']) {
    const abs = path.join(appDir, m + '.js');
    vm.runInContext(fs.readFileSync(abs, 'utf8'), sandbox, { filename: abs });
}
const HA = sandbox.RunenpfadHeroArt;
assert.ok(HA && HA.clipFor && HA.create && HA.HERO_H === 62, 'RunenpfadHeroArt exports');

const atlasJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'ui/img/runenpfad/atlas.json'), 'utf8'));
const artSrc = fs.readFileSync(path.join(appDir, 'art.js'), 'utf8');
const lazyRe = /\/\^\(([^)]*)\)-\/;/.exec(artSrc.slice(artSrc.indexOf('const LAZY')));
assert.ok(lazyRe, 'art.js LAZY pattern keeps its literal form');
const lazy = new RegExp('^(' + lazyRe[1] + ')-');
assert.ok(lazy.test('hero-knight-move'), 'LAZY matches hero sheets');
assert.ok(!lazy.test('fx-runebolt') && !lazy.test('fx-charge'), 'fx-runebolt and fx-charge load eagerly');

const NEED = {
    move: ['idle', 'run', 'walk', 'takeoff', 'rise', 'apex', 'fall', 'land', 'skid'],
    action: ['attack', 'charge', 'release', 'hurt', 'death', 'special', 'special_a', 'special_b'],
    trav: ['ladder', 'rope', 'hang', 'hang_swing', 'wall', 'walljump', 'ledge', 'ledge_up', 'victory']
};
const HEROES = ['knight', 'ranger', 'runeweaver'];
for (const hero of HEROES) {
    const ids = HA.sheetsFor(hero);
    assert.equal(ids.length, 3, hero + ' has three sheets');
    ['move', 'action', 'trav'].forEach((kind, i) => {
        assert.equal(ids[i], 'hero-' + hero + '-' + kind);
        const sh = atlasJson.sheets[ids[i]];
        assert.ok(sh, ids[i] + ' is in the atlas');
        assert.ok(lazy.test(ids[i]), ids[i] + ' is lazy');
        NEED[kind].forEach((c) => assert.ok(sh.clips[c], ids[i] + ' has clip ' + c));
    });
}
const ph = atlasJson.sheets['portrait-heroes'];
assert.ok(ph && HEROES.every((c) => ph.clips[c]), 'portrait-heroes has knight/ranger/runeweaver');
assert.ok(atlasJson.sheets['fx-runebolt'].clips.fly && atlasJson.sheets['fx-runebolt'].clips.impact, 'fx-runebolt clips');
assert.ok(atlasJson.sheets['fx-charge'].clips.aura && atlasJson.sheets['fx-charge'].clips.wave, 'fx-charge clips');

// A decoded-atlas stand-in built from atlas.json (no images): sheets, clips and the clip table the way art.js registers them.
function buildAtlas(skip) {
    const atlas = { sheets: {}, clips: {}, ids: [], lazy: {} };
    for (const id of Object.keys(atlasJson.sheets)) {
        if (skip && skip.test(id)) continue;
        const sh = atlasJson.sheets[id];
        const sheet = { id, img: {}, frames: sh.frames, refH: sh.refH, def: sh };
        atlas.sheets[id] = sheet;
        for (const name of Object.keys(sh.clips)) {
            const c = sh.clips[name];
            atlas.clips[id + '.' + name] = { sheet, name, frames: c.frames, ms: c.ms, loop: !!c.loop };
        }
    }
    return atlas;
}
const atlas = buildAtlas();

// Scale: one constant per hero, idle about 62 px tall, landing frame shorter.
for (const hero of HEROES) {
    const sc = HA.scaleFor(atlas, hero);
    const idle = atlas.clips['hero-' + hero + '-move.idle'];
    const land = atlas.clips['hero-' + hero + '-move.land'];
    const idleH = idle.frames.map((i) => idle.sheet.frames[i][3] * sc).sort((a, b) => a - b);
    const landH = land.sheet.frames[land.frames[0]][3] * sc;
    assert.ok(Math.abs(idleH[idleH.length >> 1] - 62) < 3, hero + ' idle is about 62 px, got ' + idleH[idleH.length >> 1].toFixed(1));
    assert.ok(landH < idleH[0] - 3, hero + ' landing frame is shorter than idle (' + landH.toFixed(1) + ')');
}

// clipFor over synthetic sim objects.
function simOf(state, patch, hero) {
    const p = Object.assign({ animState: state, facing: 1, vx: 0, vy: 0, onGround: true, animTime: 0.1, skidTimer: 0, slamActive: false, dashTimer: 0, wall: 0, ledge: null, swing: null, climbKind: null, charge: 0, chargeFull: false, w: 28, h: 44 }, patch || {});
    return { heroId: hero || 'knight', player: p, stats: { speed: 235 } };
}
const P = 'hero-knight-';
function is(sim, st, clip, msg) {
    const r = HA.clipFor(sim, st || {});
    assert.equal(r.clip, P + clip, msg || (sim.player.animState + ' -> ' + clip + ', got ' + r.clip));
    return r;
}
is(simOf('idle'), null, 'move.idle');
is(simOf('run', { vx: 220 }), null, 'move.run');
is(simOf('walk', { vx: 60 }), null, 'move.walk');
is(simOf('jump', { onGround: false, vy: -300 }), null, 'move.rise');
is(simOf('jump', { onGround: false, vy: 40 }), null, 'move.apex');
is(simOf('jump', { onGround: false, vy: 300 }), null, 'move.fall');
is(simOf('jump', { onGround: false, vy: -300 }), { now: 10.04, jumpAt: 10 }, 'move.takeoff');
is(simOf('idle'), { now: 5.05, landAt: 5 }, 'move.land');
is(simOf('idle', { skidTimer: 0.2 }), null, 'move.skid');
is(simOf('attack'), null, 'action.attack');
is(simOf('attack', { slamActive: true }), null, 'action.special_a');
is(simOf('idle'), { now: 3.1, slamAt: 3 }, 'action.special_b');
assert.equal(HA.clipFor(simOf('idle', { dashTimer: 0.1 }, 'ranger'), {}).clip, 'hero-ranger-action.special', 'ranger dash uses action.special');
is(simOf('hurt'), null, 'action.hurt');
is(simOf('charge'), null, 'action.charge');
is(simOf('release'), null, 'action.release');
is(simOf('blink'), null, 'action.special_b');
is(simOf('wall', { wall: -1, facing: 1 }), null, 'trav.wall');
is(simOf('walljump'), null, 'trav.walljump');
is(simOf('ledge', { ledge: { side: 1, tx: 3, ty: 5, phase: 'hang', t: 0 } }), null, 'trav.ledge');
is(simOf('ledge_up', { ledge: { side: -1, tx: 3, ty: 5, phase: 'up', t: 0 } }), null, 'trav.ledge_up');
is(simOf('victory'), null, 'trav.victory');

// Wall frames are drawn with the wall on the left: facing = -wall, flip when facing left.
assert.equal(HA.clipFor(simOf('wall', { wall: -1, facing: 1 }), {}).flip, false, 'wall on the left: no flip');
assert.equal(HA.clipFor(simOf('wall', { wall: 1, facing: -1 }), {}).flip, true, 'wall on the right: flipped');
assert.equal(HA.clipFor(simOf('ledge', { facing: -1, ledge: { side: -1, ty: 4 } }), {}).flip, true, 'ledge follows ledge.side');

// Death holds the last frame on a clock that starts when the state starts, after a 0.12 s beat.
{
    const st = { now: 1, clock: 0.5, key: 'other' };
    const r0 = HA.clipFor(simOf('death'), st);
    assert.equal(r0.clip, P + 'action.death');
    assert.equal(r0.hold, true, 'death holds');
    assert.equal(r0.time, 0, 'a fresh death clock starts at zero (frozen beat)');
    st.clock = 0.12 + 0.3;
    assert.ok(Math.abs(HA.clipFor(simOf('death'), st).time - 0.3) < 1e-6, 'death frames start after the beat');
    const clip = atlas.clips[P + 'action.death'];
    assert.equal(sandbox.RunenpfadArt.frameAt(atlas, P + 'action.death', 99), clip.frames[clip.frames.length - 1], 'death clip ends on its last frame');
}

// Climb: ladder vs rope, never flipped, driven by the climb clock.
{
    const l = HA.clipFor(simOf('climb', { climbKind: 'ladder', facing: -1 }), { climbClock: 7 });
    const r = HA.clipFor(simOf('climb', { climbKind: 'rope', facing: -1 }), { climbClock: 7 });
    assert.equal(l.clip, P + 'trav.ladder');
    assert.equal(r.clip, P + 'trav.rope');
    assert.equal(l.flip, false, 'ladder frames never flip');
    assert.equal(r.flip, false, 'rope frames never flip');
    assert.equal(l.time, 7, 'climb time is the climb clock');
}

// Swing: hang vs hang_swing at 0.25 rad, hands anchored.
{
    const a = HA.clipFor(simOf('swing', { swing: { angle: 0.1 } }), {});
    const b = HA.clipFor(simOf('swing', { swing: { angle: -0.4 } }), {});
    assert.equal(a.clip, P + 'trav.hang');
    assert.equal(b.clip, P + 'trav.hang_swing');
    assert.equal(a.anchor, 'hands', 'swing is anchored by the hands');
    assert.equal(HA.clipFor(simOf('ledge', { ledge: { side: 1, ty: 4 } }), {}).anchor, 'ledge', 'ledge is anchored by the hands');
}

// Drawing: a recording canvas context and a stub Art.draw path.
function fakeCtx(log) {
    const noop = () => {};
    return { save: noop, restore: noop, translate: (x, y) => log.push(['translate', x, y]), rotate: noop, scale: noop, drawImage: (...a) => log.push(['drawImage', ...a]), set globalAlpha(v) {}, set globalCompositeOperation(v) {}, set imageSmoothingEnabled(v) {}, set imageSmoothingQuality(v) {} };
}
{
    // Not ready: the sheet is missing from the atlas, so draw() hands back false (actors falls back to the pack sprite).
    const bare = buildAtlas(/^hero-/);
    bare.lazy = {};
    const ha = HA.create({ getArt: () => bare });
    const log = [];
    assert.equal(ha.ready('knight'), false, 'not ready without the sheets');
    assert.equal(ha.draw(fakeCtx(log), simOf('idle'), { nowSec: 1, dt: 0.016 }, {}), false, 'draw returns false when the sheet is missing');
    assert.equal(log.length, 0, 'nothing was drawn');
    const none = HA.create({ getArt: () => null });
    assert.equal(none.draw(fakeCtx(log), simOf('idle'), { nowSec: 1, dt: 0.016 }, {}), false, 'draw returns false without an atlas');

    // Ready: the feet land on (x, y), the hanging frame puts its top at the grip and a squash does not touch the clip choice.
    const full = HA.create({ getArt: () => atlas });
    assert.equal(full.ready('knight'), true, 'ready with the sheets');
    const sim = simOf('idle', { x: 200, y: 400 });
    const log2 = [];
    assert.equal(full.draw(fakeCtx(log2), sim, { nowSec: 1, dt: 0.016 }, { sx: 1.1, sy: 0.9 }), true, 'draw succeeds');
    const di = log2.filter((e) => e[0] === 'drawImage')[0];
    assert.ok(di, 'a frame was blitted');
    const sc = HA.scaleFor(atlas, 'knight');
    const idleFrame = atlas.clips[P + 'move.idle'].sheet.frames[atlas.clips[P + 'move.idle'].frames[0]];
    assert.ok(Math.abs(di[8] - idleFrame[2] * sc) < 0.01 && Math.abs(di[9] - idleFrame[3] * sc) < 0.01, 'frame drawn at its own trimmed size times the hero scale');
    assert.deepEqual(log2.filter((e) => e[0] === 'translate')[0].slice(1), [200, 400], 'feet pivot at (x, y)');
    const hang = simOf('swing', { x: 300, y: 500, swing: { angle: 0, bodyAngle: 0 } });
    const log3 = [];
    assert.equal(full.draw(fakeCtx(log3), hang, { nowSec: 2, dt: 0.016 }, {}), true, 'swing draws');
    const hd = log3.filter((e) => e[0] === 'drawImage')[0];
    const hangFrame = atlas.clips[P + 'trav.hang'].sheet.frames[atlas.clips[P + 'trav.hang'].frames[0]];
    const grip = 500 - 40;
    const pivotY = log3.filter((e) => e[0] === 'translate').map((e) => e[2]).reduce((a, b) => a + b, 0);
    const top = pivotY + hd[7];
    assert.ok(Math.abs(top - (grip - 8 * sc)) < 0.5 && hangFrame[5] < 0, 'hang frame top sits just above the grip, got ' + (top - grip).toFixed(2));
}

console.log('PASS runenpfad heroes');
