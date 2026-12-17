import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadSim } from './aura-drift-sim-loader.mjs';

const apps = path.resolve(import.meta.dirname, '../ui/js/desktop/apps');
const resources = readFileSync(path.join(apps, 'aura-drift-fx-resources.js'), 'utf8');
const effects = readFileSync(path.join(apps, 'aura-drift-fx.js'), 'utf8');
for (const available of [false, true]) {
    const core = {};
    const context = vm.createContext({ window: { AuraDriftCore: core } });
    if (available) vm.runInContext(resources, context);
    vm.runInContext(effects, context);
    assert.equal(typeof core.createFx, available ? 'function' : 'undefined',
        'A stale loader must safely omit optional FX when their resources are missing');
    if (available) assert.equal(typeof core.createFxResources, 'function');
}
console.log('Aura Drift FX resource loading and optional fallback passed.');

const AD = loadSim(['fx-resources']), track = AD.buildTrack(AD.TRACKS[0]);
const pool = track.puddles.find(p => p.permanent);
const v = {car: AD.CARS[0], x: pool.x, y: pool.y, psi: Math.atan2(pool.ty,pool.tx), vx: 34, planing: .72};
const race = {track, cars: [{v}], time: 4, state: 'running'}, prints = AD.createSurfacePrints();
const advance = dt => { race.time += dt; prints.update(race, false); };
prints.update(race, false);
const crest = prints.marks.find(m => m.kind === 'wake' && m.alpha > 0);
assert.ok(crest);
const {x, y, width, alpha} = crest;
v.x += 80; v.y += 80; advance(.14);
assert.ok(crest.x === x && crest.y === y && crest.width > width && crest.alpha < alpha, 'A crest spreads at the tyre contact point');
assert.equal(prints.marks.filter(m => m.alpha > 0).length, 1, 'Residual aquaplaning on dry asphalt makes no fresh waves');
advance(.5); assert.ok(prints.marks.every(m => !m.alpha));
v.boost = true; advance(.1);
const lamp = prints.marks[0];
assert.ok(lamp.alpha > .4 && lamp.kind === 'cyan');
v.overdrive = 1; advance(.05); assert.equal(lamp.kind,'amber');
const held = lamp.alpha; advance(0); assert.equal(lamp.alpha,held);
v.boost = false; v.overdrive = 0; advance(.05); assert.ok(lamp.alpha > 0 && lamp.alpha < held);
v.airborne = true; v.boost = true; advance(.1); assert.equal(lamp.alpha,0);
v.airborne = false; advance(.1); prints.update(race,true); assert.ok(prints.marks.every(m => !m.alpha));
console.log('Grounded boost light, water contact, fading and reduced motion passed.');

/* Procedural effects: the noise texture must be tileable, the shaders must stay free of GLSL reserved words,
   and every surface must name a procedural sprite. */
{
    const core = {};
    const ctx = vm.createContext({ window: { AuraDriftCore: core } });
    vm.runInContext(resources, ctx);
    class DataTexture { constructor(data, w, h) { this.image = { data, width: w, height: h }; } }
    const T = { DataTexture, RGBAFormat: 1023, UnsignedByteType: 1009, RepeatWrapping: 1000, LinearMipmapLinearFilter: 1008, LinearFilter: 1006 };
    const tex = core.createFxNoise(T), { data, width: N } = tex.image;
    assert.equal(N, 256);
    assert.equal(data.length, N * N * 4);
    const at = (x, y, c) => data[(((y % N) + N) % N * N + ((x % N) + N) % N) * 4 + c];
    let seam = 0, inner = 0, lo = 255, hi = 0;
    for (let i = 0; i < N; i++) {
        seam += Math.abs(at(N - 1, i, 0) - at(0, i, 0)) + Math.abs(at(i, N - 1, 0) - at(i, 0, 0));
        inner += Math.abs(at(100, i, 0) - at(101, i, 0)) + Math.abs(at(i, 100, 0) - at(i, 101, 0));
    }
    for (let k = 0; k < data.length; k += 4) { lo = Math.min(lo, data[k]); hi = Math.max(hi, data[k]); }
    assert.ok(seam <= inner * 1.5 + 64, 'The noise texture tiles without a seam (' + seam + ' vs ' + inner + ')');
    assert.ok(lo <= 8 && hi >= 247, 'The billow height uses the whole range');
    /* Reading the shaders needs only the module text. */
    const shaders = [...effectsShaderSources(resources)];
    assert.ok(shaders.length >= 6);
    for (const src of shaders) {
        assert.ok(!/\b(float|int|vec[234])\s+(patch|sample|filter|input|output|common|active|partition|resource|smooth|flat|coherent|volatile)\b/.test(src), 'No GLSL reserved word as an identifier');
        assert.ok(!/\bfor\s*\(/.test(src), 'The effect shaders have no loops (no divergent gradient reads)');
    }
    for (const name of ['SMOKE', 'DUST', 'POWDER', 'MIST', 'FIRE', 'STRK']) assert.ok(new RegExp(name + ':\\s*\\d+').test(resources), 'Procedural frame ' + name);
    for (const surface of ['asphalt', 'salt', 'oil', 'wet', 'sand', 'gravel', 'snow', 'mud', 'ice']) assert.ok(new RegExp('SURFACE_FRAME = \\{[^}]*\\b' + surface + ':').test(resources), 'Surface ' + surface + ' names a procedural sprite');
    console.log('FX noise tiling, shader hygiene and procedural frames passed.');
}
function* effectsShaderSources(text) {
    for (const m of text.matchAll(/const (PARTICLE_VS|PARTICLE_FS|JET_VS|JET_FS|SKID_VS|SKID_FS) = \[([\s\S]*?)\]\.join/g)) yield m[2];
}
