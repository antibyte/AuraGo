/* Aura Drift - ground cover checks: the deterministic cell fill, the root height rule, the clearances and a
 * stubbed three.js pass over the instancing code of aura-drift-flora.js.
 * Run: node scripts/test-aura-drift-flora.mjs
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSim } from './aura-drift-sim-loader.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AD = loadSim(['look', 'terrain', 'scenery', 'bridges', 'props', 'pet-decor', 'landmarks', 'flora']);
const manifest = JSON.parse(readFileSync(path.join(root, 'ui/3d/aura-drift/v1/manifest.json'), 'utf8'));
const failures = [];
function check(name, condition, detail) {
    if (condition) console.log('  ok  ' + name);
    else { failures.push(name + (detail ? ' - ' + detail : '')); console.log(' FAIL ' + name + (detail ? ' - ' + detail : '')); }
}

console.log('Aura Drift flora');

const tracks = AD.TRACKS.map(m => AD.buildTrack(m));
const all = tracks.concat([AD.buildTrack(AD.dailyTrack(20261106))]);
const CELL = 16, STRIDE = 7, RADIUS = 60, WATER_Y = AD.HARBOUR_WATER_Y;
/* Tuft records are stored as float32, so positions and heights come back rounded: compare lengths with a
   millimetre of slack. */
const EPS = 2e-3;
const KINDS = AD.FLORA_KINDS;
const hex = c => /^#[0-9a-f]{6}$/i.test(String(c));


/* A view 14 m beyond the road edge, a third of the way round. */
function viewOn(track, s) {
    const p = AD.pointAt(track, s === undefined ? track.length * 0.37 : s), off = p.halfWidth + 14;
    return { x: p.x + p.nx * off, y: p.y + p.ny * off, fx: p.tx, fy: p.ty };
}
const poseAt = v => ({ eye: [v.x, 0, v.y], target: [v.x + v.fx * 20, 0, v.y + v.fy * 20] });

/* ---- the spec table ------------------------------------------------------------------------- */
check('all eight biomes have a ground cover spec', tracks.every(t => !!AD.FLORA[t.biomeId]), tracks.filter(t => !AD.FLORA[t.biomeId]).map(t => t.biomeId).join(','));
for (const track of tracks) {
    const b = track.biomeId, spec = AD.FLORA[b], names = Object.keys(spec.mix), sum = names.reduce((s, n) => s + spec.mix[n], 0);
    check(b + ' spec is well formed', names.length > 0 && names.every(n => KINDS.indexOf(n) >= 0 && spec.mix[n] > 0) && Math.abs(sum - 1) < 1e-9
        && spec.from >= 2.5 && spec.to > spec.from && spec.near >= spec.far && spec.far > 0 && spec.patch > 0 && spec.patch < 1
        && spec.tint.length === 2 && spec.tint.every(hex) && spec.bloom.length > 0 && spec.bloom.every(hex), JSON.stringify(spec));
}

/* ---- the cell fill ---------------------------------------------------------------------------- */
const counts = {};
for (const track of all) {
    const b = track.biomeId, spec = AD.FLORA[b], opts = { cell: 8, density: 1 }, view = viewOn(track);
    const cells = AD.floraCells(view, RADIUS);
    const near = list => list.filter(o => o && !o.bridge && o.name !== 'gantry' && isFinite(o.x) && isFinite(o.y) && Math.hypot(o.x - view.x, o.y - view.y) < RADIUS + CELL + (o.r || 0));
    const blockers = near([].concat(AD.roadsideSites(track) || [], AD.furnitureProps(track) || [], AD.petDecorPlacements(track) || [], AD.landmarkPlacements(track) || []));
    const scatter = near(AD.scatterProps(track, b, (manifest.props && manifest.props[b]) || {}).filter(p => p.kind === 'scatter'));
    const grid = AD.floraGrid(scatter.map(p => ({ x: p.x, y: p.y, r: Math.max(0, p.r || 0) * 0.6 })));
    const open = AD.floraGrid([]);
    let total = 0, under = 0, clear = 0, through = 0, between = 0;
    const bad = [];
    for (const c of cells) {
        const data = AD.floraCell(track, b, c.cx, c.cy, opts);
        const free = AD.floraCell(track, b, c.cx, c.cy, { cell: 8, density: 1, occupied: open });
        const thinned = AD.floraCell(track, b, c.cx, c.cy, { cell: 8, density: 1, occupied: grid });
        if (data.length % STRIDE || thinned.length % STRIDE) bad.push('stride');
        /* The scatter grid only removes tufts: what is left is the unblocked fill minus the prop circles. */
        let matched = 0;
        for (let i = 0; i < free.length && matched < thinned.length; i += STRIDE) {
            if (thinned[matched] === free[i] && thinned[matched + 1] === free[i + 1] && thinned[matched + 2] === free[i + 2] && thinned[matched + 6] === free[i + 6]) matched += STRIDE;
        }
        if (matched !== thinned.length) bad.push('grid fill is not a subset');
        for (let i = 0; i < data.length; i += STRIDE) {
            const x = data[i], y = data[i + 1], h = data[i + 2];
            total++;
            if (!(x >= c.cx * CELL - EPS && x < (c.cx + 1) * CELL + EPS && y >= c.cy * CELL - EPS && y < (c.cy + 1) * CELL + EPS)) { bad.push('outside its cell'); continue; }
            const smp = AD.sampleTrack(track, x, y), e = Math.hypot(x - smp.x, y - smp.y) - smp.halfWidth;
            if (e < spec.from - EPS || e > spec.to + EPS) bad.push('band ' + e.toFixed(2));
            if (h < AD.terrainMeshHeight(track, b, x, y, 8) - EPS) under++;
            if (Math.abs(h - AD.floraGround(track, b, x, y, 8)) > EPS) bad.push('root height');
            if (!(data[i + 3] >= 0 && data[i + 3] < Math.PI * 2 && data[i + 4] >= 0.75 && data[i + 4] <= 1.35 && data[i + 5] >= 0 && data[i + 5] <= 1)) bad.push('record');
            if (spec.mix[KINDS[data[i + 6]]] === undefined) bad.push('kind ' + data[i + 6]);
            if (AD.terrainSlopeAt(track, b, x, y, 1.5).slope > 0.8) bad.push('steep');
            if (b === 'harbour' && (AD.propSide(track, b, x, y) !== 'quay' || h < WATER_Y + 0.8)) bad.push('water');
            if (blockers.some(o => Math.hypot(x - o.x, y - o.y) < (o.r || 0))) clear++;
        }
        for (let i = 0; i < thinned.length; i += STRIDE) {
            between++;
            if (scatter.some(p => Math.hypot(thinned[i] - p.x, thinned[i + 1] - p.y) < (p.r || 0) * 0.6 - EPS)) through++;
        }
    }
    check(track.id + ' fills the verge with well formed, grounded tufts', total > 0 && bad.length === 0 && under === 0,
        total + ' tufts; ' + bad.slice(0, 4).join(', ') + (under ? '; ' + under + ' below the terrain' : ''));
    check(track.id + ' keeps stages, furniture, pet decor and landmarks clear', clear === 0, String(clear));
    check(track.id + ' grows between the scatter props, not through them', through === 0 && between > 0, through + ' of ' + between);
    counts[track.id] = total;

    AD.floraForget(track);
    const first = AD.floraCount(track, b, view, RADIUS, opts);
    AD.floraForget(track);
    const second = AD.floraCount(track, b, view, RADIUS, opts);
    check(track.id + ' is deterministic across a cache flush', first === second && first === total, first + ' / ' + second + ' / ' + total);

    const c0 = cells[0], full = AD.floraCell(track, b, c0.cx, c0.cy, opts), thin = AD.floraCell(track, b, c0.cx, c0.cy, { cell: 8, density: 0.8 });
    check(track.id + ' thins out with the density option', thin.length <= full.length && thin.every((v, i) => v === full[i]), thin.length + ' of ' + full.length);

    let minX = Infinity, minY = Infinity;
    for (const s of track.samples) { minX = Math.min(minX, s.x); minY = Math.min(minY, s.y); }
    check(track.id + ' leaves cells far from the road empty', AD.floraCell(track, b, Math.floor((minX - 400) / CELL), Math.floor((minY - 400) / CELL), opts).length === 0);

    check(track.id + ' streams cells nearest first', cells.every((c, i) => i === 0 || c.d >= cells[i - 1].d) && cells.every(c => c.d <= RADIUS + CELL * 0.71 + 1e-9) && cells.length > 0, String(cells.length));

    let below = 0, probes = 0;
    for (let k = 0; k < 24; k++) {
        const p = AD.pointAt(track, track.length * (k + 0.5) / 24);
        for (const side of [-1, 1]) for (const d of [3, 5, 7, 9]) {
            const x = p.x + p.nx * side * (p.halfWidth + d), y = p.y + p.ny * side * (p.halfWidth + d);
            probes++;
            if (AD.floraGround(track, b, x, y, 8) < AD.terrainMeshHeight(track, b, x, y, 8) - 1e-9) below++;
        }
    }
    check(track.id + ' roots 3 to 9 m out never sink below the rendered terrain', below === 0, below + ' of ' + probes);
}

/* ---- density: a meadow in the green biomes, bare identity in salt and glacier --------------------- */
{
    const perBiome = {};
    for (const track of tracks) perBiome[track.biomeId] = counts[track.id];
    const floor = { alpine: 900, desert: 200, harbour: 250, salt: 60, forest: 800, industry: 300, glacier: 25, metro: 250 };
    for (const b of Object.keys(floor)) {
        console.log('      ' + b + ': ' + perBiome[b] + ' tufts within ' + RADIUS + ' m');
        check(b + ' has enough ground cover within ' + RADIUS + ' m', perBiome[b] >= floor[b], perBiome[b] + ' < ' + floor[b]);
    }
    check('salt and glacier stay visibly sparser than alpine and forest',
        perBiome.salt < perBiome.alpine * 0.5 && perBiome.glacier < perBiome.alpine * 0.5 && perBiome.salt < perBiome.forest * 0.5 && perBiome.glacier < perBiome.forest * 0.5);
}

/* ---- clearance grid --------------------------------------------------------------------------- */
{
    const g = AD.floraGrid([{ x: 10, y: 10, r: 3 }, { x: 1000, y: 1000, r: 0 }, { x: NaN, y: 0, r: 5 }]);
    check('the clearance grid answers per cell', g.hit(10.5, 10.5) && !g.hit(14, 10) && !g.hit(40, 40) && !g.hit(1000, 1000) && !g.hit(NaN, 1));
}

/* ---- the three.js part, against a stub --------------------------------------------------------- */
function stubThree() {
    class Attr {
        constructor(array, itemSize) { this.array = array instanceof Float32Array ? array : new Float32Array(array); this.itemSize = itemSize; this.count = this.array.length / itemSize; }
        setUsage() { return this; }
    }
    class Geo {
        constructor() { this.attributes = {}; }
        setAttribute(name, attr) { this.attributes[name] = attr; return this; }
        getAttribute(name) { return this.attributes[name]; }
        setIndex(list) { this.index = { count: list.length, array: list }; return this; }
        computeBoundingSphere() { this.boundingSphere = { center: [0, 0, 0], radius: 1 }; }
        dispose() { this.disposed = true; }
    }
    class Mat {
        constructor(opts) { Object.assign(this, opts || {}); }
        dispose() { this.disposed = true; }
    }
    class Node {
        constructor() { this.children = []; this.parent = null; }
        add(child) { child.parent = this; this.children.push(child); return this; }
        remove(child) { const i = this.children.indexOf(child); if (i >= 0) this.children.splice(i, 1); child.parent = null; return this; }
        removeFromParent() { if (this.parent) this.parent.remove(this); }
        dispose() { this.disposed = true; }
    }
    class Inst extends Node {
        constructor(geometry, material, cap) {
            super();
            this.geometry = geometry; this.material = material; this.cap = cap;
            this.instanceMatrix = new Attr(new Float32Array(cap * 16), 16);
            this.instanceColor = null; this.count = 0; this.visible = true;
        }
    }
    return { Group: Node, BufferGeometry: Geo, Float32BufferAttribute: Attr, InstancedBufferAttribute: Attr, MeshLambertMaterial: Mat, InstancedMesh: Inst, DynamicDrawUsage: 35048, DoubleSide: 2 };
}
function stubScene() {
    return { children: [], add(c) { c.parent = this; this.children.push(c); return this; }, remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parent = null; return this; } };
}
{
    const T = stubThree(), scene = stubScene(), track = tracks[0], b = track.biomeId, glq = AD.QUALITY.high.gl, view = viewOn(track);
    const pose = poseAt(view), ahead = { x: view.x + view.fx * 40, y: view.y + view.fy * 40, fx: view.fx, fy: view.fy }, pose2 = poseAt(ahead);
    const flora = AD.createFlora(T, scene, track, b, glq, k => k, []);
    flora.update(pose, null);
    const s = flora.stats(), cap = Math.floor(glq.triangles * 0.15 / 12), meshes = scene.children[0].children;
    check('the cover draws instanced tufts inside its cap', s.tufts > 0 && s.tufts <= cap && s.triangles > 0 && s.kinds === Object.keys(AD.FLORA[b].mix).length && s.radius >= 60, JSON.stringify(s));

    const shader = { uniforms: {}, vertexShader: 'uniform float uTime;\nvoid main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}', fragmentShader: 'void main() {\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <opaque_fragment>\n}' };
    meshes[0].material.onBeforeCompile(shader);
    check('every tuft kind sways in the wind', /uWind/.test(shader.vertexShader) && /#include <begin_vertex>/.test(shader.vertexShader) && /transformed\.x \+= sin\(uWind/.test(shader.vertexShader)
        && /instanceMatrix\[3\]/.test(shader.vertexShader) && /alphaTest|dFdx/.test(shader.fragmentShader) && meshes[0].material.alphaTest > 0 && typeof meshes[0].material.customProgramCacheKey === 'function');

    let finite = true, placed = 0, outside = 0, rim = 0, shrunk = 0;
    for (const m of meshes) {
        const a = m.instanceMatrix.array;
        if (m.visible !== (m.count > 0)) finite = false;
        for (let i = 0; i < m.count; i++) {
            const o = i * 16, d = Math.hypot(a[o + 12] - view.x, a[o + 14] - view.y);
            for (let k = 0; k < 16; k++) if (!Number.isFinite(a[o + k])) finite = false;
            if (a[o + 5] > 0 && a[o + 15] === 1) placed++;
            if (d > s.radius + 1e-6) outside++;
            if (d > s.radius - 16) { rim++; if (a[o + 5] < 1.35) shrunk++; }
        }
    }
    check('instance matrices are finite, upright and counted', finite && placed === s.tufts, placed + ' of ' + s.tufts);
    check('nothing pops in at the rim: tufts fade out over the last 16 m', outside === 0 && (rim === 0 || shrunk === rim), outside + ' outside, ' + shrunk + ' of ' + rim + ' shrunk');

    flora.setReduced(true);
    flora.update(pose2, null);
    const s2 = flora.stats();
    check('reduced motion stops the wind', shader.uniforms.uWindAmp.value === 0 && s2.tufts > 0 && s2.tufts <= cap, JSON.stringify(s2));

    flora.setQuality(AD.QUALITY.low.gl);
    flora.update(pose2, null);
    const s3 = flora.stats(), capLow = Math.floor(AD.QUALITY.low.gl.triangles * 0.15 / 12);
    check('a lower tier rebuilds with a smaller cap', s3.tufts > 0 && s3.tufts <= capLow && s3.radius <= s.radius, JSON.stringify(s3));

    flora.rebuild([{ x: ahead.x, y: ahead.y, r: 30, kind: 'scatter' }]);
    flora.update(pose2, null);
    const s4 = flora.stats();
    let inside = 0;
    for (const m of scene.children[0].children) for (let i = 0; i < m.count; i++) {
        const o = i * 16, a = m.instanceMatrix.array;
        if (Math.hypot(a[o + 12] - ahead.x, a[o + 14] - ahead.y) < 18 - 1e-6) inside++;
    }
    check('a rebuild keeps the occupied circles clear', inside === 0 && s4.tufts > 0, inside + ' of ' + s4.tufts);

    /* A cap this small binds hard: the cover has to thin evenly instead of stopping where a nearest-first
       fill runs out, so the fade zone at the rim still holds (shrunk) tufts. */
    const tight = AD.createFlora(T, scene, track, b, { triangles: 12000, propRadius: 220, terrainCell: 8, props: 700 }, k => k, []);
    tight.update(pose, null);
    const st = tight.stats();
    let atRim = 0, rimShrunk = 0;
    for (const m of scene.children[0].children) for (let i = 0; i < m.count; i++) {
        const o = i * 16, a = m.instanceMatrix.array;
        if (Math.hypot(a[o + 12] - view.x, a[o + 14] - view.y) > st.radius - 16) { atRim++; if (a[o + 5] < 1.35) rimShrunk++; }
    }
    check('a binding cap thins the cover evenly out to the rim', st.tufts > 0 && st.tufts <= 150 && atRim > 0 && rimShrunk === atRim, JSON.stringify(st) + ', ' + atRim + ' at the rim');
    tight.dispose();

    flora.dispose();
    check('dispose removes the cover from the scene', scene.children.length === 0);

    const none = AD.createFlora(T, scene, track, 'nowhere', glq, k => k, []);
    none.update(pose, null);
    check('an unknown biome draws nothing', none.stats().kinds === 0 && none.stats().tufts === 0);
    none.dispose();
}

/* ---- the three.js part, every biome: a tuft has to land in the instanced mesh of its own kind ---------- */
{
    /* A tier this generous never binds: the caps stay out of the way and every filled tuft has to be drawn. */
    const T = stubThree(), glq = { triangles: 4000000, propRadius: 480, terrainCell: 8, props: 1400 };
    const radius = Math.max(60, glq.propRadius * 0.25), cap = Math.floor(glq.triangles * 0.15 / 12);
    /* Triangles per clump: three crossed cards of four triangles each, whatever the kind. */
    const TRIS = new Proxy({}, { get: () => 12 });
    for (const track of tracks) {
        const b = track.biomeId, spec = AD.FLORA[b], rule = AD.TERRAIN[b] || {}, names = Object.keys(spec.mix);
        const scene = stubScene(), view = viewOn(track);
        /* Same cell rule as the terrain mesh and the cover itself: flat, dry ground is meshed coarser. */
        const nearCell = glq.terrainCell * (rule.kind === 'flat' && !rule.water ? 2 : 1);
        const flora = AD.createFlora(T, scene, track, b, glq, k => k, []);
        flora.update(poseAt(view), null);
        const s = flora.stats(), meshes = scene.children[0].children;
        /* What the deterministic fill holds around the view, by kind, minus what fades out at the rim. */
        const want = {}, where = new Map();
        let total = 0;
        for (const c of AD.floraCells(view, radius)) {
            const data = AD.floraCell(track, b, c.cx, c.cy, { cell: nearCell, density: 1 });
            for (let i = 0; i < data.length; i += STRIDE) {
                if ((radius - Math.hypot(data[i] - view.x, data[i + 1] - view.y)) / 16 <= 0) continue;
                const kind = KINDS[data[i + 6]];
                want[kind] = (want[kind] || 0) + 1;
                where.set(data[i + 6] + ':' + data[i] + ':' + data[i + 1], data[i + 2]);
                total++;
            }
        }
        let drawn = 0, tris = 0, stray = 0, lifted = 0;
        names.forEach((name, j) => {
            const m = meshes[j], a = m.instanceMatrix.array, index = KINDS.indexOf(name);
            if (!m) { stray++; return; }
            drawn += m.count; tris += m.count * TRIS[name];
            if (m.count !== (want[name] || 0)) stray++;
            if (m.geometry.index.count / 3 !== TRIS[name]) stray++;
            for (let i = 0; i < m.count; i++) {
                const o = i * 16, h = where.get(index + ':' + a[o + 12] + ':' + a[o + 14]);
                if (h === undefined) stray++;
                else if (Math.abs(a[o + 13] - AD.floraGround(track, b, a[o + 12], a[o + 14], nearCell)) > EPS) lifted++;
            }
        });
        console.log('      ' + b + ' (cell ' + nearCell + '): ' + names.map(n => n + ' ' + (want[n] || 0)).join(', ') + ' = ' + total + ' tufts, ' + tris + ' triangles');
        check(b + ' draws every tuft in the mesh of its own kind, grounded', meshes.length === names.length && stray === 0 && lifted === 0
            && total > 0 && total <= cap && drawn === total && s.tufts === total && s.triangles === tris,
            'meshes ' + meshes.length + ' of ' + names.length + ', drawn ' + drawn + ' of ' + total + ', stray ' + stray + ', lifted ' + lifted + ', ' + JSON.stringify(s));
        flora.dispose();
        check(b + ' leaves nothing behind on dispose', scene.children.length === 0);
    }
}

if (failures.length) {
    console.log('\n' + failures.length + ' check(s) failed');
    process.exit(1);
}
console.log('\nAll flora checks passed');
