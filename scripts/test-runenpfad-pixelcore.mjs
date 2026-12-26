// Run the actual desktop modules. A tiny recording canvas captures the generated RGBA
// and draw calls while the simulation and its profile remain read-only to the renderer.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

const read = f => fs.readFileSync(new URL('../ui/' + f, import.meta.url), 'utf8');
const loader = read('js/desktop/core/module-loader.js').split('runenpfad: {')[1].split(']')[0];
const root = vm.createContext({ console });
for (const [, file] of loader.matchAll(/\/(js\/desktop\/apps\/runenpfad\/[^']+\.js)/g)) {
    vm.runInContext(read(file), root, { filename: file });
}
const S = root.RunenpfadSim;
const F = root.RunenpfadPixelForms;
const digest = data => createHash('sha256').update(data).digest('hex');
const saved = s => JSON.stringify(S.exportProfile(s.profile));
const view = { sx: 48, sy: 192, zoom: 1.25, viewW: 960, viewH: 576, reducedMotion: false };

function recordingCanvas() {
    const sheets = [], ops = [];
    let depth = 0;
    const ownerDocument = {
        createElement(tag) {
            assert.equal(tag, 'canvas');
            const sheet = {
                getContext(type) {
                    assert.equal(type, '2d');
                    return {
                        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
                        putImageData({ data }) {
                            assert.ok(data.some((v, i) => i % 4 === 3 && v === 255));
                            sheet.hash = digest(data);
                            sheets.push(sheet);
                        }
                    };
                }
            };
            return sheet;
        }
    };
    const ctx = {
        canvas: { ownerDocument },
        save() { depth++; },
        restore() { assert.ok(--depth >= 0); },
        drawImage(sheet, ...args) {
            assert.ok(sheet.width > 1 && sheet.height > 1, 'disposed image used');
            ops.push(['image', sheet.hash, ...args]);
        },
        createLinearGradient: () => ({ addColorStop() {} }),
        createRadialGradient: () => ({ addColorStop() {} })
    };
    for (const op of ['scale', 'translate', 'rotate', 'transform', 'fillRect', 'beginPath', 'lineTo', 'moveTo', 'fill']) {
        ctx[op] = (...args) => {
            assert.ok(args.every(Number.isFinite), op);
            ops.push([op, ...args]);
        };
    }
    const h = { ctx, drawGlow: (...args) => ops.push(['glow', ...args]) };
    return {
        ctx, sheets, ops,
        canopy: root.RunenpfadCanopy.create(h),
        road: root.RunenpfadRuneLight.create(h),
        flush() {
            assert.equal(depth, 0, 'unbalanced canvas state');
            return digest(JSON.stringify(ops.splice(0)));
        }
    };
}

function sky(rec, s, v) {
    rec.canopy.drawSky(s, v, 1200, 720);
    const lights = [];
    rec.canopy.screenLights(lights);
    assert.ok(lights.length > 0 && lights.length <= 4);
    for (const l of lights) {
        assert.ok(Number.isFinite(l.x) && l.y > 0 && l.radius > 0 && l.intensity > 0 && l.intensity < 1);
    }
    rec.canopy.drawFront(s, v, 1200, 720);
}
function surface(rec, s, v) {
    rec.road.drawSurface(s, v);
    for (const p of s.stage.platforms) rec.road.drawDeck(p, s, v);
    for (const item of s.stage.collectibles) rec.road.glint(item, s, v, 0);
}
function frame(rec, s, v) {
    sky(rec, s, v);
    surface(rec, s, v);
    return rec.flush();
}
const rec = recordingCanvas();
const fingerprints = new Set();
const quiet = { ...view, reducedMotion: true };
let previous = [];
for (const levelId of [1, 6, 11, 16, 21, 26]) {
    const s = S.createSimulation({ levelId });
    const data = saved(s);
    const stage = s.stage;
    const player = Object.freeze({ ...s.player });
    const steady = Object.freeze({ stage, player, elapsed: 0, levelId });
    const later = { ...steady, elapsed: 1.6 };
    const count = rec.sheets.length;
    const image = frame(rec, steady, view);
    for (const cv of previous) assert.equal(cv.width * cv.height, 1, 'old world retained');
    const allocated = rec.sheets.length;
    assert.equal(frame(rec, steady, view), image, 'same inputs give identical art');
    assert.notEqual(frame(rec, later, view), image, 'ambient movement');
    assert.equal(frame(rec, steady, quiet), frame(rec, later, quiet), 'reduced motion is stationary');
    assert.equal(allocated, rec.sheets.length, 'steady view does not rebake');
    previous = rec.sheets.slice(count);
    fingerprints.add(previous.map(a => a.hash).join('/'));
    const a = root.RunenpfadVistaLife.draw(rec.ctx, stage.biome.id, 0, 0, 640, 0, 1);
    const original = rec.flush();
    const b = root.RunenpfadVistaLife.draw(rec.ctx, stage.biome.id, -80, 14, 1280, 2, 1);
    assert.equal(b.x, a.x * 2 - 80);
    assert.equal(b.y, a.y * 2 + 14);
    rec.flush();
    root.RunenpfadVistaLife.draw(rec.ctx, stage.biome.id, 0, 0, 640, 2, 1);
    assert.notEqual(rec.flush(), original, stage.biome.id + ' panorama is alive');
    for (const zone of stage.windZones) {
        root.RunenpfadRuneLight.updraft(rec.ctx, zone, steady, quiet);
        const still = rec.flush();
        root.RunenpfadRuneLight.updraft(rec.ctx, zone, later, quiet);
        assert.equal(rec.flush(), still, 'stationary lift indicator');
        root.RunenpfadRuneLight.updraft(rec.ctx, zone, later, view);
        assert.notEqual(rec.flush(), still, 'moving lift indicator');
    }
    assert.equal(saved(s), data, 'profile remains unchanged');
}
assert.equal(fingerprints.size, 6);
rec.canopy.dispose();
rec.road.dispose();
assert.ok(rec.sheets.every(s => s.width === 1 && s.height === 1));
assert.equal(F.clock({ elapsed: 17 }, quiet), 0);
assert.ok(Math.abs(F.wind(16, 2) - F.wind(16, 8)) < 1e-8);

const s = S.createSimulation({ levelId: 1 });
const check = recordingCanvas();
const entry = s.stage.platforms[0];
const original = { ...entry };
const initial = frame(check, s, view);
assert.equal(initial, frame(recordingCanvas(), s, view), 'new window reproduces the art');
assert.equal(check.road.drawDeck(entry, s, view), true);
for (const override of [{ solid: false }, { crumbleTimer: 1 }, { puzzle: true }, { kind: 'conveyor' },
    { kind: 'spring' }, { kind: 'moon_step' }, { kind: 'trapdoor' }, { kind: 'moving' }]) {
    Object.assign(entry, override);
    assert.equal(check.road.drawDeck(entry, s, view), false, JSON.stringify(override));
    for (const key of Object.keys(override)) delete entry[key];
    Object.assign(entry, original);
}
check.flush();
const drop = { ...view, sy: -18 };
check.canopy.drawFront(s, drop, 1200, 720);
assert.equal(check.ops.length, 0, 'no silhouette above an offscreen floor');
const noCanvas = root.RunenpfadRuneLight.create({ ctx: { ...check.ctx, canvas: null }, drawGlow() {} });
noCanvas.drawSurface(s, view);
assert.equal(noCanvas.drawDeck(entry, s, view), false, 'pack fallback when a relief cannot be built');
check.flush();
const t = { ...s, elapsed: 0.39 };
const base = frame(check, t, view);
check.road.onEvent({ type: 'slam_land' }, s);
assert.notEqual(frame(check, t, view), base);
assert.equal(frame(check, { ...s, elapsed: 2 }, view), frame(recordingCanvas(), { ...s, elapsed: 2 }, view),
    'landing light expires');

// Hold right and use real combat and jumps to prove the rendered route through the first gate.
let gemFrames = 0;
const control = S.createSimulation({ levelId: 1 });
let hold = 0;
for (let i = 0; i < 1100 && s.state === 'playing'; i++) {
    const p = s.player, x = p.x;
    const jump = p.onGround && [[333, 460], [612, 1008], [1630, 1799], [1935, 1980],
        [2130, 2180], [2331, 2410], [2680, 2730]].some(([lo, hi]) => x > lo && x < hi);
    if (jump) hold = 23;
    const input = { right: true, jump: hold > 0, jumpCut: true, jumpPressed: jump, moves: true, attackPressed: i % 13 === 0 };
    if (hold) hold--;
    const events = S.stepSimulation(s, S.STEP, { ...input });
    S.stepSimulation(control, S.STEP, { ...input });
    for (const e of events) check.road.onEvent(e, s);
    for (const ft of s.floatingTexts) {
        if (ft.key !== 'runenpfad.hud_gems' || Math.abs(ft.x - p.x) > 60) continue;
        const before = { ...ft };
        const { y } = check.road.pickupPosition(ft, p, { ...view, sy: p.y - 300 }, 56);
        assert.ok(y <= p.y - 80, 'gem count crossed the hero');
        assert.deepEqual({ ...ft }, before);
        gemFrames++;
    }
    if (i % 6 === 0) frame(check, s, { ...view, sx: Math.max(48, s.player.x - 350) });
    assert.equal(s.player.x, control.player.x);
    assert.equal(s.player.y, control.player.y);
    assert.equal(s.player.hp, control.player.hp);
}
assert.equal(s.state, 'won');
assert.ok(gemFrames > 12);
for (const camera of [view, { ...view, viewH: 320, zoom: 1 }]) {
    const placed = [], hero = { x: 300, y: 370 };
    for (const key of ['runenpfad.hud_gems', 'runenpfad.hud_key_on']) {
        check.road.pickupPosition({ key, x: 310, y: 321 }, hero, camera, 64, placed);
    }
    assert.ok(Math.abs(placed[0].y - placed[1].y) >= 22, 'simultaneous pickups must not overlap');
}
const loot = { x: 220, y: 430, icon: 'heart' };
const high = check.road.pickupPosition(loot, { x: 205, y: 446 }, view, 25).y;
loot.y -= 2;
assert.equal(check.road.pickupPosition(loot, { x: 340, y: 560 }, view, 25).y, high - 2);
assert.equal(check.road.pickupPosition({ ...loot, icon: null }, { x: 220, y: 465 }, view, 25).y, loot.y);
const short = { ...view, viewW: 568, viewH: 320, zoom: 1 };
for (const [x, vx, side] of [[265, 300, -1], [265, -300, 1], [95, 300, 1], [560, -300, -1]]) {
    const note = { x, y: 300, key: 'runenpfad.hud_gems' };
    const placed = check.road.pickupPosition(note, { x, y: 325, vx }, short, 56);
    assert.ok(placed.y >= 275 && (placed.x - x) * side >= 90);
    assert.ok(placed.x - 56 >= short.sx && placed.x + 56 <= short.sx + short.viewW);
    assert.equal(note.x, x);
}
assert.equal(s.hasKey, true);
assert.equal(saved(s), saved(control));
console.log('Runenpfad relief, motion, six biomes, fallback, resource release and first gate passed.');
