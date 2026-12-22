/* Aura Drift - the detailed flora pack at runtime: the roster, the placements beside the road and a
 * stubbed three.js pass over the loading, the budget and the streaming of aura-drift-flora-pack.js.
 * Run: node scripts/test-aura-drift-flora-pack-runtime.mjs
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSim } from './aura-drift-sim-loader.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AD = loadSim(['look', 'terrain', 'scenery', 'bridges', 'props', 'pet-decor', 'landmarks', 'flora', 'flora-pack']);
const failures = [];
function check(name, condition, detail) {
    if (condition) console.log('  ok  ' + name);
    else { failures.push(name + (detail ? ' - ' + detail : '')); console.log(' FAIL ' + name + (detail ? ' - ' + detail : '')); }
}

console.log('Aura Drift flora pack runtime');

const roster = JSON.parse(readFileSync(path.join(root, 'assets/aura-drift/flora/flora.json'), 'utf8')).flora || [];
const tracks = AD.TRACKS.map(m => AD.buildTrack(m));
const daily = [20261106, 777, 424242].map(seed => AD.buildTrack(AD.dailyTrack(seed)));

/* ---- the roster --------------------------------------------------------------------------- */
check('the runtime knows the thirteen plants of the pack', Object.keys(AD.FLORA_PACK.plants).length === 13, String(Object.keys(AD.FLORA_PACK.plants).length));
{
    const wrong = roster.filter(r => {
        const p = AD.FLORA_PACK.plants[r.id];
        if (!p) return true;
        return p.kind !== r.kind || Math.abs(p.height - r.size[1]) > 0.001 || p.triangles !== r.triangles;
    });
    check('every roster entry has a runtime plant of the same kind, height and budget', wrong.length === 0, wrong.map(r => r.id).join(','));
    const byBiome = {};
    for (const r of roster) for (const b of r.biomes) (byBiome[b] = byBiome[b] || []).push(r.id);
    const mismatch = Object.keys(byBiome).filter(b =>
        (AD.FLORA_PACK.biomes[b] || []).slice().sort().join(',') !== byBiome[b].slice().sort().join(','));
    check('the biome lists are the ones the roster asks for', mismatch.length === 0, mismatch.join(','));
    check('all eight biomes have plants', ['alpine', 'desert', 'forest', 'glacier', 'harbour', 'industry', 'metro', 'salt']
        .every(b => (AD.FLORA_PACK.biomes[b] || []).length > 0));
    check('the deserts have cacti, the city a shrub and the green biomes trees',
        AD.FLORA_PACK.biomes.desert.some(id => AD.FLORA_PACK.plants[id].kind === 'cactus') &&
        AD.FLORA_PACK.biomes.metro.every(id => AD.FLORA_PACK.plants[id].kind === 'shrub') &&
        ['alpine', 'glacier', 'forest', 'harbour', 'industry'].every(b =>
            AD.FLORA_PACK.biomes[b].some(id => AD.FLORA_PACK.plants[id].kind === 'tree')));
}

/* ---- the placements ---------------------------------------------------------------------- */
const counts = {};
for (const track of tracks.concat(daily)) {
    const b = track.biomeId, placements = AD.floraPackPlacements(track);
    counts[track.id] = placements.length;
    const ids = AD.FLORA_PACK.biomes[b] || [];
    check(track.id + ' (' + b + ') places plants of its own biome', placements.length > 0 &&
        placements.every(p => ids.includes(p.id)), placements.length + ' plants');

    /* Outside the asphalt, inside the band of its kind. The edge is measured against the whole
       loop (brute force), so a plant that stands on the asphalt of another stretch is caught. */
    let onRoad = 0, offBand = 0, floating = 0, inWater = 0, steep = 0, inStage = 0, tooClose = 0;
    const reserved = []
        .concat(AD.furnitureProps(track), AD.petDecorPlacements(track), AD.landmarkPlacements(track), AD.roadsideSites(track))
        .filter(o => o && isFinite(o.x) && isFinite(o.y) && !o.bridge && o.name !== 'gantry');
    const edgeOf = (x, y) => {
        let best = Infinity, hw = 0;
        for (const s of track.samples) {
            const d = Math.hypot(x - s.x, y - s.y);
            if (d < best) { best = d; hw = s.halfWidth; }
        }
        return best - hw;
    };
    for (const p of placements) {
        const spec = AD.FLORA_PACK.plants[p.id];
        const edge = edgeOf(p.x, p.y);
        if (edge <= 0) onRoad++;
        const band = { tree: [8, 34], shrub: [5, 15], cactus: [6, 22] }[p.kind];
        if (edge < band[0] - 0.25 || edge > band[1] + 0.25) offBand++;
        if (Math.abs(p.z - AD.floraGround(track, b, p.x, p.y, 8)) > 1e-6) floating++;
        if (b === 'harbour' && AD.propSide(track, b, p.x, p.y) !== 'quay') inWater++;
        if (AD.terrainSlopeAt(track, b, p.x, p.y, 1.5).slope > 0.61) steep++;
        if (reserved.some(o => Math.hypot(o.x - p.x, o.y - p.y) < (o.r || 0) + spec.radius * 0.7 - 0.01)) inStage++;
        for (const q of placements) {
            if (q === p) continue;
            if (Math.hypot(q.x - p.x, q.y - p.y) < (AD.FLORA_PACK.plants[q.id].radius + spec.radius) * 0.8 + 1.99) { tooClose++; break; }
        }
    }
    check(track.id + ' keeps every plant off the asphalt', onRoad === 0, String(onRoad));
    check(track.id + ' keeps every plant in its band beside the road', offBand === 0, String(offBand));
    check(track.id + ' grounds every plant on the surface the player sees', floating === 0, String(floating));
    check(track.id + ' keeps every plant on the quay', inWater === 0, String(inWater));
    check(track.id + ' keeps every plant off the steep ground', steep === 0, String(steep));
    check(track.id + ' keeps stages, furniture, mascots and landmarks clear', inStage === 0, String(inStage));
    check(track.id + ' lets no two plants grow into each other', tooClose === 0, String(tooClose));

    /* The slots cover the whole lap, not only its first half. */
    const ss = placements.map(p => p.s).sort((a, c) => a - c);
    check(track.id + ' spreads the plants over the whole lap', ss.length === 0 || (ss[0] < track.length * 0.25 && ss[ss.length - 1] > track.length * 0.75),
        ss.length ? (ss[0] + ' .. ' + ss[ss.length - 1] + ' of ' + track.length) : 'none');

    /* Determinism: the same track gives the same plants after the cache is flushed. */
    const first = JSON.stringify(placements);
    AD.floraPackForget(track);
    const again = JSON.stringify(AD.floraPackPlacements(track));
    check(track.id + ' is deterministic across a cache flush', first === again);
    console.log('      ' + b + ': ' + placements.length + ' plants (' + [...new Set(placements.map(p => p.id))].join(', ') + ')');
}
{
    const perBiome = {}, perKm = {};
    for (const track of tracks) {
        perBiome[track.biomeId] = counts[track.id];
        perKm[track.biomeId] = counts[track.id] / (track.length / 1000);
    }
    console.log('      ' + JSON.stringify(perBiome));
    console.log('      plants per km: ' + JSON.stringify(Object.fromEntries(Object.entries(perKm).map(([k, v]) => [k, Math.round(v * 10) / 10]))));
    check('every biome of the game gets plants', Object.values(perBiome).every(n => n > 0));
    check('the forest is fuller than the salt flats', perKm.forest > perKm.salt, perKm.forest.toFixed(1) + ' vs ' + perKm.salt.toFixed(1) + ' per km');
    check('the city is planted with shrubs, not with a forest of trees',
        AD.FLORA_PACK.biomes.metro.every(id => AD.FLORA_PACK.plants[id].kind === 'shrub'));
}

/* ---- the three.js part, against a stub ------------------------------------------------------ */
function stubThree() {
    class Vec3 {
        constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
        set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    }
    /* The material of the stub: the runtime copies it per plant, so every plant can fade on its
       own, and the copy blends with a constant alpha. The copy shares the texture of the model. */
    class Tex {
        constructor(id) { this.id = id; this.isTexture = true; this.disposed = false; }
        dispose() { this.disposed = true; }
    }
    class Mat {
        constructor(map = null) { this.alphaHash = false; this.transparent = false; this.opacity = 1; this.depthWrite = true; this.disposed = false; this.map = map; }
        clone() { const m = new Mat(this.map); m.alphaHash = this.alphaHash; m.opacity = this.opacity; return m; }
        dispose() { this.disposed = true; }
    }
    class BasicMat extends Mat {
        constructor(options = {}) { super(); Object.assign(this, options); }
    }
    class Obj {
        constructor() {
            this.children = []; this.parent = null; this.name = ''; this.visible = true;
            this.position = new Vec3(); this.rotation = { y: 0 };
            this.scale = { x: 1, y: 1, z: 1, setScalar(v) { this.x = this.y = this.z = v; } };
            this.isMesh = false; this.material = null;
        }
        add(c) { c.parent = this; this.children.push(c); return this; }
        remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parent = null; return this; }
        removeFromParent() { if (this.parent) this.parent.remove(this); }
        clear() { this.children.length = 0; }
        traverse(fn) { fn(this); for (const c of this.children) c.traverse(fn); }
        clone() {
            const c = new Obj();
            c.name = this.name;
            c.isMesh = this.isMesh;
            c.material = this.material;
            c.position = new Vec3(this.position.x, this.position.y, this.position.z);
            c.rotation = { y: this.rotation.y };
            for (const ch of this.children) c.add(ch.clone());
            return c;
        }
        getObjectByName(n) {
            if (this.name === n) return this;
            for (const c of this.children) { const r = c.getObjectByName(n); if (r) return r; }
            return null;
        }
    }
    class Raycaster {
        constructor(origin, direction) { this.ray = { origin, direction }; }
        intersectObject() { return []; }
    }
    class GLTFLoader {
        async parseAsync(bytes) {
            const id = String(bytes).replace(/^.*\//, '').replace(/\.glb$/, '');
            const root = new Obj();
            const node = new Obj();
            node.name = 'flora-' + id;
            node.isMesh = true;
            node.material = new Mat(new Tex('tex-' + id));
            root.add(node);
            return { scene: root };
        }
    }
    class Mesh extends Obj {
        constructor(geometry, material) { super(); this.isMesh = true; this.geometry = geometry; this.material = material; }
    }
    return { Group: Obj, Mesh, MeshBasicMaterial: BasicMat, Vector3: Vec3, Raycaster, GLTFLoader,
        CustomBlending: 5, ConstantAlphaFactor: 213, OneMinusConstantAlphaFactor: 214, ZeroFactor: 200, OneFactor: 201 };
}
function stubScene() {
    return { children: [], add(c) { c.parent = this; this.children.push(c); return this; }, remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parent = null; return this; } };
}
{
    const T = stubThree(), scene = stubScene(), track = tracks[0], b = track.biomeId;
    const placements = AD.floraPackPlacements(track);
    const ids = [...new Set(placements.map(p => p.id))];
    const manifest = { version: 1, flora: {} };
    for (const id of Object.keys(AD.FLORA_PACK.plants)) manifest.flora[id] = { file: id + '.glb' };
    const asked = [];
    AD.assets = {
        fetchJson: async path => { asked.push(path); return manifest; },
        fetchBytes: async path => { asked.push(path); return path; }
    };
    const glq = AD.QUALITY.high.gl;
    const pack = AD.createFloraPack(T, scene, track, glq, null);
    await pack.ready;
    const s = pack.stats();
    check('the pack loads the manifest and the models of the track', s.loaded === ids.length && s.failed === 0 && s.total === placements.length,
        JSON.stringify(s).slice(0, 200));
    check('the pack asks for the manifest and the GLBs of its own folder',
        asked.includes('/3d/aura-drift/flora-v1/manifest.json') && asked.filter(p => p.endsWith('.glb')).length === ids.length, asked.join(','));
    check('every plant stands in the scene', scene.children.length === 1 && scene.children[0].children.length === placements.length);

    /* The textures of the pack go to the GPU before the first plant stands there: the upload of a
       1024 square texture would otherwise stall the frame in which the plant materialises. */
    const uploaded = [];
    pack.warmTextures({ initTexture: t => uploaded.push(t) });
    check('the pack puts the texture of every model on the GPU',
        uploaded.length === ids.length && uploaded.every(t => t && t.isTexture),
        uploaded.length + ' of ' + ids.length + ' textures');
    check('the pack survives a renderer that cannot upload textures', (() => {
        try { pack.warmTextures(null); pack.warmTextures({}); return true; } catch (e) { return false; }
    })());

    /* The budget and the draw radius decide what is drawn. */
    const view = placements[0];
    const pose = { eye: [view.x, 0, view.y], target: [view.x, 0, view.y] };
    pack.update(pose, null, 0.016, false);
    const s2 = pack.stats();
    const budget = AD.floraPackBudget(glq);
    check('the visible plants stay inside the triangle budget', s2.visible > 0 && s2.triangles <= budget && s2.visible < s2.total,
        JSON.stringify({ visible: s2.visible, total: s2.total, triangles: s2.triangles, budget }));
    const holders = scene.children[0].children;
    const visible = holders.filter(h => h.visible);
    const at = h => placements.find(q => q.index === h.userData.index);
    /* The rank of every plant inside the draw radius, nearest first. */
    const radius = AD.floraPackRadius(glq);
    const ranked = placements.filter(p => Math.hypot(p.x - view.x, p.y - view.y) <= radius)
        .sort((p, q) => Math.hypot(p.x - view.x, p.y - view.y) - Math.hypot(q.x - view.x, q.y - view.y));
    const rank = new Map();
    ranked.forEach((p, i) => rank.set(p.index, i));
    /* A drawn plant can never be further down the list than the budget allows, even when a nearer plant
       was too big for it. */
    const maxRank = Math.floor(budget / 6000);
    check('the drawn plants are the nearest ones the budget allows',
        visible.length === s2.visible && visible.every(h => rank.has(h.userData.index) && rank.get(h.userData.index) <= maxRank),
        visible.map(h => h.name + '@' + rank.get(h.userData.index)).join(',') + ' / max rank ' + maxRank);
    check('the drawn plants keep their place and their heading', visible.every(h => {
        const p = at(h);
        return p && Math.abs(h.position.x - p.x) < 1e-6 && Math.abs(h.position.z - p.y) < 1e-6 && Math.abs(h.rotation.y - p.yaw) < 1e-6;
    }));
    check('the drawn plants stand on the ground', visible.every(h => {
        const p = at(h);
        return p && Math.abs(h.position.y - p.z) < 1e-6;
    }));

    /* The fade: every plant fades in from the cut, the plant that enters the budget is still
       invisible and the plant next to the driver stands solid. Nothing pops in out of nothing. */
    const opacityOf = h => {
        const body = h.children[0];
        return body && body.renderOrder === 50 ? body.material.blendAlpha : 1;
    };
    const cut = s2.cut;
    const drawn = visible.map(h => {
        const p = at(h);
        return { h, d: Math.hypot(p.x - view.x, p.y - view.y), o: opacityOf(h) };
    }).sort((a, b) => a.d - b.d);
    const profile = drawn.map(it => Math.round(it.d) + 'm:' + it.o.toFixed(2)).join(' ');
    check('the plants fade in from the cut of the budget', cut > 0 && drawn.length > 0 && drawn.every(it => it.d < cut),
        'cut ' + Math.round(cut) + 'm, ' + profile);
    check('the opacity of the plants falls with the distance',
        drawn.every((it, i) => i === 0 || it.o <= drawn[i - 1].o + 1e-9), profile);
    check('the plant at the cut is still invisible', drawn.length > 0 && drawn[drawn.length - 1].o < 0.35, profile);
    check('the plant next to the driver stands solid', drawn.length > 0 && drawn[0].o > 0.99, profile);
    check('the plants behind the cut are not drawn at all',
        holders.filter(h => !h.visible).every(h => {
            const p = at(h);
            if (!p) return false;
            /* Only the fringe right at the cut may stay out: it is still invisible there. */
            return Math.hypot(p.x - view.x, p.y - view.y) >= cut - (s2.ramp || 0) * 0.12;
        }));
    const ghosts = visible.map(h => h.children[0]).filter(m => m.renderOrder === 50);
    check('every fading plant owns its copy of the material', ghosts.length > 0 &&
        new Set(ghosts.map(m => m.material)).size === ghosts.length);
    check('a fading plant lays down depth and blends once, without dithering',
        ghosts.every(m => !m.material.alphaHash && m.material.depthWrite === false && m.material.blending === T.CustomBlending &&
            m.children.some(c => c.visible && c.material.colorWrite === false)));

    /* The fade grows while the driver comes closer: a plant that stands far away is a ghost and
       becomes solid on the way in, without changing its size. */
    const far = drawn.length > 1 ? drawn[drawn.length - 1] : null;
    if (far) {
        const before = far.o, scaleBefore = far.h.scale.x;
        const step = 12;
        const p = at(far.h);
        pack.update({ eye: [p.x + step, 0, p.y], target: [p.x + step, 0, p.y] }, null, 0.016, false);
        const after = holders.filter(h => h.visible).map(h => ({ d: Math.hypot(at(h).x - p.x - step, at(h).y - p.y), o: opacityOf(h) }))
            .sort((a, b) => a.d - b.d);
        const same = after.find(it => Math.abs(it.d - (far.d - step)) < 1.5);
        check('a plant grows more solid while the driver comes closer',
            same ? same.o > before : true,
            'opacity ' + before.toFixed(2) + ' -> ' + (same ? same.o.toFixed(2) : 'gone'));
        check('a plant keeps its size while it fades',
            Math.abs(far.h.scale.x - scaleBefore) < 1e-9 && Math.abs(far.h.scale.x - far.h.scale.y) < 1e-9);
    }

    /* Far away: nothing is drawn. */
    pack.update({ eye: [view.x + 9000, 0, view.y], target: [view.x + 9000, 0, view.y] }, null, 0.016, false);
    check('nothing is drawn far away from the camera', pack.stats().visible === 0);

    /* A lower tier draws less. */
    pack.setQuality(AD.QUALITY.low.gl);
    pack.update(pose, null, 0.016, false);
    const s3 = pack.stats();
    check('a lower tier draws fewer plants', s3.visible > 0 && s3.visible <= s2.visible && s3.triangles <= AD.floraPackBudget(AD.QUALITY.low.gl),
        JSON.stringify({ low: s3.visible, high: s2.visible }));

    pack.dispose();
    check('dispose removes the plants from the scene', scene.children.length === 0);
}
{
    /* A pack that is not there: the track keeps its cheap scatter plants and nothing breaks. */
    const T = stubThree(), scene = stubScene(), track = tracks[0];
    AD.assets = { fetchJson: async () => { throw new Error('no pack'); }, fetchBytes: async () => { throw new Error('no pack'); } };
    const pack = AD.createFloraPack(T, scene, track, AD.QUALITY.high.gl, null);
    await pack.ready;
    pack.update({ eye: [0, 0, 0], target: [0, 0, 0] }, null, 0.016, false);
    const s = pack.stats();
    check('a missing pack is left out without breaking the race', s.failed > 0 && s.loaded === 0 && s.visible === 0, JSON.stringify(s).slice(0, 160));
    pack.dispose();
}
{
    const T = stubThree(), scene = stubScene();
    check('without a three.js runtime the module stays out of the scene', AD.createFloraPack(null, scene, tracks[0], AD.QUALITY.high.gl, null) === null);
}

if (failures.length) {
    console.log('\n' + failures.length + ' check(s) failed');
    process.exit(1);
}
console.log('\nAll flora pack runtime checks passed');
