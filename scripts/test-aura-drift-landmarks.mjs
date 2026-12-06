/* Aura Drift - landmarks and the giant spider.
 * Run: node scripts/test-aura-drift-landmarks.mjs [--sim-only]
 * --sim-only skips the asset pack contract (ui/3d/aura-drift/landmarks-v1/) while the pack is being built;
 * without it a missing pack fails clearly.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSim } from './aura-drift-sim-loader.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const simOnly = process.argv.includes('--sim-only');
const failures = [];
function check(name, condition, detail) {
    if (condition) console.log('  ok  ' + name);
    else { failures.push(name + (detail ? ' - ' + detail : '')); console.log(' FAIL ' + name + (detail ? ' - ' + detail : '')); }
}

console.log('Aura Drift landmarks and spider');

/* ---- pack contract ---------------------------------------------------------------------- */
const MIB = 1024 * 1024;
const PACK = path.join(root, 'ui/3d/aura-drift/landmarks-v1');
const AUTHORING = path.join(root, 'assets/aura-drift/landmarks');
function glbJson(file) {
    const buf = readFileSync(file);
    if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
    const length = buf.readUInt32LE(12);
    return JSON.parse(buf.subarray(20, 20 + length).toString('utf8'));
}
function glbTriangles(json) {
    let n = 0;
    for (const mesh of json.meshes || []) for (const prim of mesh.primitives) {
        n += (prim.indices !== undefined ? json.accessors[prim.indices].count : json.accessors[prim.attributes.POSITION].count) / 3;
    }
    return n;
}
function packContract() {
    const manifestPath = path.join(PACK, 'manifest.json');
    if (!existsSync(manifestPath)) {
        check('landmark pack exists (' + path.relative(root, manifestPath) + ')', false, 'the pack has not been built yet; run with --sim-only to skip this part');
        return;
    }
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    check('manifest version 1 and generator', manifest.version === 1 && typeof manifest.generator === 'string');
    check('NOTICE.txt present', existsSync(path.join(PACK, 'NOTICE.txt')));
    const entries = [];
    for (const [id, e] of Object.entries(manifest.landmarks || {})) entries.push({ kind: 'landmark', id, e, triangles: 16000, bytes: 1.3 * MIB });
    if (manifest.spider) entries.push({ kind: 'spider', id: 'spider', e: manifest.spider, triangles: 26000, bytes: 2.2 * MIB });
    const roster = Object.values(AD.LANDMARKS.biomes).map(l => l.id);
    check('manifest lists exactly the six landmarks, no decor, and the spider',
        Object.keys(manifest.landmarks || {}).sort().join(',') === roster.slice().sort().join(',') && roster.length === 6 &&
        Object.keys(manifest.decor || {}).length === 0 && !!manifest.spider);
    let total = 0;
    for (const { kind, id, e, triangles, bytes } of entries) {
        const file = path.join(PACK, e.file);
        if (!existsSync(file)) { check(id + ' file exists', false, e.file); continue; }
        const data = readFileSync(file);
        total += data.length;
        check(id + ' bytes and sha256 match the manifest', data.length === e.bytes && createHash('sha256').update(data).digest('hex') === e.sha256);
        check(id + ' within budget (' + e.triangles + ' triangles, ' + (data.length / MIB).toFixed(2) + ' MiB)', e.triangles <= triangles && data.length <= bytes);
        const json = glbJson(file), names = (json.nodes || []).map(n => n.name);
        check(id + ' triangle count matches the GLB', Math.round(glbTriangles(json)) === e.triangles, glbTriangles(json) + ' vs ' + e.triangles);
        if (kind === 'landmark') check(id + ' has node landmark-' + id, names.includes('landmark-' + id));
        if (kind === 'landmark') {
            check(id + ' is static, one mesh, one material', !json.skins && !json.animations && json.meshes.length === 1 && (json.materials || []).length === 1);
            const gen = path.join(AUTHORING, id, 'generation.json');
            check(id + ' has generation.json', existsSync(gen));
        } else {
            const clips = (json.animations || []).map(a => a.name).sort().join(',');
            check('spider has exactly the clips walk, idle, rear', clips === 'idle,rear,walk' && Object.keys(e.clips).sort().join(',') === 'idle,rear,walk', clips);
            check('spider is skinned with a root node "spider"', !!json.skins && names.includes('spider'));
            check('spider has at most 4 influences per vertex', json.meshes.every(m => m.primitives.every(p => p.attributes.JOINTS_0 !== undefined && p.attributes.JOINTS_1 === undefined)));
            check('spider clip speeds are declared', e.clips.walk.speed > 0 && e.clips.walk.duration > 0 && e.clips.rear.duration > 0);
            check('spider has its generation.json', existsSync(path.join(AUTHORING, 'spider', 'generation.json')));
        }
    }
    check('pack totals at most 12 MiB', total <= 12 * MIB && manifest.totalBytes === total, (total / MIB).toFixed(2) + ' MiB, manifest ' + manifest.totalBytes);
}

/* ---- simulation ------------------------------------------------------------------------- */
const AD = loadSim(['look', 'terrain', 'scenery', 'bridges', 'props', 'pet-decor', 'landmarks']);
const authored = AD.TRACKS.map(m => AD.buildTrack(m));
const daily = [20261106, 777, 5, 424242].map(seed => AD.buildTrack(AD.dailyTrack(seed)));
const all = authored.concat(daily);
const wrap = (a, b, L) => { const d = Math.abs(a - b) % L; return Math.min(d, L - d); };
const manifestProps = JSON.parse(readFileSync(path.join(root, 'ui/3d/aura-drift/v1/manifest.json'), 'utf8')).props || {};

/* spider spot */
for (const track of authored) {
    const spot = AD.spiderSpot(track), fs = AD.createFeatures(track, 9, {});
    check(track.id + ' has a spider spot', spot !== null && fs.spiders.length === 1);
    if (spot === null) continue;
    check(track.id + ' spot is clear of the line, crossings, ramps and pads',
        wrap(spot, 0, track.length) >= 150 && fs.crossings.every(c => wrap(c.s, spot, track.length) >= 200) &&
        fs.ramps.every(r => wrap(r.s, spot, track.length) >= 150) && fs.pads.every(p => wrap(p.s, spot, track.length) >= 80));
    check(track.id + ' spot lies on a straight of 240 m or more', AD.straightWindows(track, 240).some(w => spot > w.from && spot < w.to));
    check(track.id + ' validateFeatures stays ok with the spider', AD.validateFeatures(track, fs).ok);
    check(track.id + ' spider does not depend on the seed', AD.createFeatures(track, 1, {}).spiders[0].s === AD.createFeatures(track, 2, {}).spiders[0].s);
}

/* ---- the spider loop ----------------------------------------------------------------------- */
function race(track, rules) {
    const r = { track, time: 0, cars: [], standings: [], rng: AD.rng(3), weapons: true, rules: {}, events: [], muteEvents: false };
    r.features = AD.createFeatures(track, 1, rules || {});
    return r;
}
function actor(x, y, extra) {
    const a = { index: 0, v: AD.createVehicle(x, y, 0, AD.carIndex('vektor')), tally: { animalHits: 0, smashed: 0, spiderHits: 0, hitsTaken: 0 },
        style: AD.createStyleState(), tricks: AD.createTrickState(), weapon: null, weaponLock: 0, isPlayer: true };
    return Object.assign(a, extra || {});
}
/* Sets the race clock so the spider is `dist` metres along its path (0 = start of leg A) and poses it. */
function atDist(r, dist) {
    const sp = r.features.spiders[0];
    r.time = ((dist / 6 - sp.phase) % sp.period + sp.period) % sp.period;
    AD.updateFeatures(r, r.features, AD.STEP);
    return sp;
}
/* Drives straight at a constant speed on a fixed lateral offset from `from` metres before the spot. */
function drive(r, car, speed, from, seconds, lateral, observe, fsOf) {
    const track = r.track, spot = r.features.spiders[0].s, fs = fsOf || r.features;
    let s = spot - from;
    for (let i = 0; i < Math.round(seconds / AD.STEP); i++) {
        s += speed * AD.STEP;
        const p = AD.pointAt(track, s), l = typeof lateral === 'function' ? lateral(s) : lateral;
        car.v.x = p.x + p.nx * l; car.v.y = p.y + p.ny * l; car.v.psi = Math.atan2(p.ty, p.tx); car.v.vx = speed; car.v.vy = 0;
        r.time += AD.STEP;
        AD.updateActorFeatures(r, car, fs, AD.STEP);
        AD.updateFeatures(r, fs, AD.STEP);
        if (observe) observe(s, fs.spiders[0]);
    }
}
const loops = [];
for (const track of authored) {
    const fs = AD.createFeatures(track, 1, {}), sp = fs.spiders[0];
    const road = AD.pointAt(track, sp.s).halfWidth, w = AD.straightWindows(track, 240).find(win => sp.s > win.from && sp.s < win.to);
    loops.push(track.id + ' Lh ' + sp.Lh.toFixed(1) + ' o ' + sp.o.toFixed(2));
    check(track.id + ' spider loop: o = clamp(0.55 road, 4, road - 2), Lh <= 55, whole loop inside its straight window',
        Math.abs(sp.o - Math.min(Math.max(0.55 * road, 4), road - 2)) < 1e-9 && sp.Lh >= 20 && sp.Lh <= 55 &&
        sp.s - sp.Lh - sp.o >= w.from && sp.s + sp.Lh + sp.o <= w.to);
    check(track.id + ' the body overlaps its road half and the other half stays free',
        sp.o - 2.93 < road && sp.o + 2.93 > 0 && road + (sp.o - 2.93) >= road - 1 && sp.o <= road - 2);
    /* A full period: positions and headings are continuous, the pose is pure, speed is the walk speed. */
    let maxJump = 0, maxTurn = 0, prev = null, states = new Set();
    for (let t = 0; t <= sp.period + 0.05; t += 0.05) {
        const p = AD.poseSpider(track, sp, t, {});
        states.add(sp.state);
        if (prev) {
            maxJump = Math.max(maxJump, Math.hypot(p.x - prev.x, p.y - prev.y));
            maxTurn = Math.max(maxTurn, Math.abs(AD.wrapAngle(p.psi - prev.psi)));
        }
        prev = p;
    }
    const again = [AD.poseSpider(track, sp, 12.3, {}), AD.poseSpider(track, sp, 12.3, {})];
    check(track.id + ' loop pose is continuous and pure over a full period', maxJump <= 6 * 0.05 * 2 && maxTurn <= 6 * 0.05 / sp.o * 1.3 + 0.04 &&
        JSON.stringify(again[0]) === JSON.stringify(again[1]) && Math.abs(sp.period - (4 * sp.Lh + 2 * Math.PI * sp.o) / 6) < 1e-9 && states.size === 1 && sp.speed === 6,
        'jump ' + maxJump.toFixed(3) + ' turn ' + maxTurn.toFixed(3));
    const a = AD.poseSpider(track, sp, 0, {}), b = AD.poseSpider(track, sp, sp.period, {});
    check(track.id + ' the loop closes at the end of a period', Math.hypot(a.x - b.x, a.y - b.y) < 1e-6);
}
console.log('  info loops: ' + loops.join('; '));
{
    const track = authored[1], sp = AD.createFeatures(track, 1, {}).spiders[0];
    const halves = new Set(), lat = [];
    for (let t = 0; t < sp.period; t += 0.1) { const p = AD.poseSpider(track, sp, t, {}); halves.add(p.onHalf); lat.push(p.lateral); }
    check('the spider uses both road halves and sweeps across the centre in the U-turns', halves.size === 2 && Math.abs(Math.min(...lat) + sp.o) < 1e-6 && Math.abs(Math.max(...lat) - sp.o) < 1e-6);
    /* Along the legs the heading follows the road (leg A) or runs against it (leg B). */
    const tangent = AD.pointAt(track, sp.s);
    const legA = atDist(race(track), sp.Lh), r = race(track), legB = atDist(r, 2 * sp.Lh + Math.PI * sp.o + sp.Lh);
    check('heading runs with the road on leg A and against it on leg B', Math.abs(AD.wrapAngle(legA.psi - Math.atan2(tangent.ty, tangent.tx))) < 0.05 &&
        Math.abs(Math.abs(AD.wrapAngle(legB.psi - Math.atan2(tangent.ty, tangent.tx))) - Math.PI) < 0.05);
}
{
    /* Determinism and the ghost: the same clock gives the same loop, whichever fs asks. */
    const timeline = fsMode => {
        const r = race(authored[1]), car = actor(0, 0, fsMode ? { ghost: true, tally: null, style: null, isPlayer: false } : {});
        r.cars = fsMode ? [] : [car];
        let fs = r.features;
        if (fsMode) { r.ghost = { fs: AD.createFeatures(authored[1], 1, { crates: false }), v: car.v }; fs = r.ghost.fs; }
        const tl = [];
        drive(r, car, 45, 400, 14, 0, (s, sp) => tl.push([sp.x, sp.y, sp.psi].join(',')), fs);
        return { tl: tl.join('|'), events: r.events.filter(e => e.type === 'spider_cross').length };
    };
    const a = timeline(false), b = timeline(false), g = timeline(true);
    check('two identical simulations give identical spider timelines', a.tl === b.tl);
    check('the ghost fs reproduces the recorded loop exactly', a.tl === g.tl);
}
{
    const track = authored[1], r = race(track), car = actor(0, 0); r.cars = [car];
    drive(r, car, 40, 400, track.length / 40 * 1.3, 0);
    const spots = r.events.filter(e => e.type === 'spider_cross');
    check('spider_cross is emitted once per approach (two laps, two warnings)', spots.length === 2, String(spots.length));
    const far = race(track), still = actor(0, 0); far.cars = [still];
    drive(far, still, 0, 600, 10, 0);
    check('a car that is far away or standing still gets no warning', !far.events.some(e => e.type === 'spider_cross'));
    check('rules.spider === false removes the spider', AD.createFeatures(authored[1], 1, { spider: false }).spiders.length === 0 &&
        AD.createFeatures(authored[1], 1, { animals: false }).spiders.length === 0 && AD.createFeatures(authored[1], 1, { animals: false, spider: true }).spiders.length === 1);
}
{
    /* A car on the half the spider is not on passes mostly clean; a car on the spider's half is hit. */
    const track = authored[1], base = AD.createFeatures(track, 1, {}).spiders[0];
    const run = (t0, free) => {
        const r = race(track), car = actor(0, 0); r.cars = [car]; r.time = t0;
        const sp = r.features.spiders[0], reach = sp.Lh + sp.o;
        const onHalf = AD.poseSpider(track, sp, t0 + (150 - reach) / 40, {}).onHalf;
        drive(r, car, 40, 150, 6, (free ? -1 : 1) * onHalf * sp.o);
        return car.tally.spiderHits;
    };
    let freeHits = 0, sameHits = 0;
    for (let k = 0; k < 12; k++) { const t0 = k * base.period / 12; freeHits += run(t0, true) > 0 ? 1 : 0; sameHits += run(t0, false) > 0 ? 1 : 0; }
    console.log('  info 12 phases at 40 m/s: free half hit ' + freeHits + ', spider half hit ' + sameHits);
    check('a car at 40 m/s on the free half is rarely hit, on the spider half it usually is', freeHits <= 2 && sameHits >= 5 && sameHits > freeHits, freeHits + ' / ' + sameHits);
}

for (const track of authored) {
    /* Nothing stands in the loop corridor: the legs reach about 10 m beside the body. */
    const sp = AD.createFeatures(track, 1, {}).spiders[0], reach = sp.Lh + sp.o;
    const inside = o => {
        const smp = AD.sampleTrack(track, o.x, o.y);
        return wrap(smp.s, sp.s, track.length) <= reach && Math.abs(smp.offset) <= sp.o + 10 + (o.r || 0) * 0;
    };
    const fs = AD.createFeatures(track, 1, {});
    const things = [].concat(AD.scatterProps(track, track.biomeId, manifestProps[track.biomeId] || {}), AD.furnitureProps(track).filter(f => f.name !== 'gantry'),
        AD.petDecorPlacements(track), fs.destructibles, AD.roadsideSites(track), AD.landmarkPlacements(track));
    const bad = things.filter(inside);
    check(track.id + ' keeps the spider loop corridor free of props, pets, stages and destructibles', bad.length === 0, bad.slice(0, 3).map(b => (b.name || b.kind || b.id) + '@' + b.s).join(','));
}

/* collision and friends */
{
    const r = race(authored[1]), sp = atDist(r, race(authored[1]).features.spiders[0].Lh);
    const a = actor(sp.x, sp.y); r.cars = [a]; a.v.vx = 40;
    AD.updateActorFeatures(r, a, r.features, AD.STEP);
    const hit = r.events.find(e => e.type === 'spider_hit');
    check('driving into the spider emits spider_hit and slows the car by more than half', !!hit && a.v.vx <= 20 && a.v.disabled > 0, 'vx ' + a.v.vx);
    check('hit counts in the tally and is quiet (no hit event)', a.tally.spiderHits === 1 && !r.events.some(e => e.type === 'hit') && hit.heavy === false);
    const near = Math.hypot(a.v.x - sp.x, a.v.y - sp.y);
    check('the car is moved out of the body', near > 2.5, near.toFixed(2));
    r.events.length = 0;
    a.v.x = sp.x; a.v.y = sp.y; a.v.vx = 40; r.time += 0.5; AD.updateFeatures(r, r.features, AD.STEP);
    a.v.x = sp.x; a.v.y = sp.y;
    AD.updateActorFeatures(r, a, r.features, AD.STEP);
    check('no second hit within 1.6 s', !r.events.some(e => e.type === 'spider_hit') && a.v.vx === 40);
}
{
    const r = race(authored[1]), sp = atDist(r, race(authored[1]).features.spiders[0].Lh);
    const a = actor(sp.x, sp.y); r.cars = [a]; a.v.vx = 40; a.v.z = 4;
    AD.updateActorFeatures(r, a, r.features, AD.STEP);
    check('jumping over the spider is not a hit', a.v.vx === 40 && !r.events.some(e => e.type === 'spider_hit'));
}
{
    const r = race(authored[1]), sp = atDist(r, race(authored[1]).features.spiders[0].Lh);
    const a = actor(sp.x, sp.y); r.cars = [a]; a.v.vx = 40; a.v.shield = 3;
    AD.updateActorFeatures(r, a, r.features, AD.STEP);
    check('a shield absorbs the spider', a.v.vx === 40 && a.tally.spiderHits === 0 && !r.events.some(e => e.type === 'spider_hit'));
}
{
    const r = race(authored[1]), sp = atDist(r, race(authored[1]).features.spiders[0].Lh);
    const a = actor(sp.x, sp.y, { ghost: true, tally: null, style: null, isPlayer: false }); r.cars = [a]; r.muteEvents = true; a.v.vx = 40;
    AD.updateActorFeatures(r, a, r.features, AD.STEP);
    check('a ghost makes no events and no tally', r.events.length === 0);
    const away = race(authored[1]), edge = atDist(away, away.features.spiders[0].Lh);
    const b = actor(edge.x + 30 * Math.cos(edge.psi + Math.PI / 2), edge.y + 30 * Math.sin(edge.psi + Math.PI / 2)); away.cars = [b]; b.v.vx = 40;
    AD.updateActorFeatures(away, b, away.features, AD.STEP);
    check('passing the legs at a distance is no hit', b.v.vx === 40);
}
{
    const track = authored[0], r = race(track), sp = r.features.spiders[0];
    const approach = AD.pointAt(track, sp.s - 50);
    const car = { v: AD.createVehicle(approach.x, approach.y, 0, AD.carIndex('vektor')), ai: { targetSpeed: 40 } }; car.v.vx = 40;
    let steered = 0, wrong = 0;
    for (let k = 0; k < 24; k++) {
        r.time = k * sp.period / 24;
        const bias = AD.featureLaneBias(r, car, { s: sp.s - 50, offset: 0, halfWidth: approach.halfWidth });
        const there = AD.poseSpider(track, sp, r.time + 50 / 40, {}).lateral;
        if (bias !== 0) { steered++; if (Math.sign(bias) === Math.sign(there)) wrong++; }
    }
    check('AI lane bias steers away from where the spider will be, never towards it', steered > 0 && wrong === 0, steered + ' steered, ' + wrong + ' wrong');
}

/* ghost parity and the corridor clamp */
{
    const make = ghost => {
        const r = race(authored[1]), sp = atDist(r, race(authored[1]).features.spiders[0].Lh);
        const a = actor(sp.x, sp.y, ghost ? { ghost: true, tally: null, style: null, isPlayer: false } : {});
        r.cars = [a]; a.v.vx = 40; r.muteEvents = ghost;
        AD.updateActorFeatures(r, a, r.features, AD.STEP);
        return a;
    };
    const player = make(false), ghost = make(true);
    check('ghost and player end the spider hit with identical physics', player.v.vx <= 20 && JSON.stringify(player.v) === JSON.stringify(ghost.v));
}
{
    const track = authored[1], r = race(track), n = AD.pointAt(track, r.features.spiders[0].s);
    const sp = atDist(r, r.features.spiders[0].Lh);
    const a = actor(sp.x + n.nx * 3.2, sp.y + n.ny * 3.2); r.cars = [a]; a.v.vx = 30;
    AD.updateActorFeatures(r, a, r.features, AD.STEP);
    const at = AD.sampleTrack(track, a.v.x, a.v.y);
    check('a hit near the road edge leaves the car inside the corridor',
        a.tally.spiderHits === 1 && Math.abs(at.offset) <= at.halfWidth - a.v.car.radius + 0.01, 'hits ' + a.tally.spiderHits + ' offset ' + at.offset.toFixed(2));
}

/* placements */
for (const track of all) {
    const L = AD.landmarkPlacements(track);
    const authoredTrack = authored.includes(track);
    const need = track.length >= 2600 ? 2 : 1;
    if (['glacier', 'metro'].includes(track.biomeId)) {
        check(track.id + ' has no landmark', L.length === 0);
        continue;
    }
    check(track.id + ' has ' + (authoredTrack ? need : '1+') + ' landmark(s)', authoredTrack ? L.length === need : L.length >= 1, String(L.length));
    const furn = (AD.furnitureProps(track) || []).concat(AD.petDecorPlacements(track));
    check(track.id + ' landmarks keep clear of the road, props and pets', L.every((l, i) => {
        let near = Infinity;
        for (const smp of track.samples) near = Math.min(near, Math.hypot(smp.x - l.x, smp.y - l.y));
        return near >= l.r + 14 && [furn, L.filter((_, j) => j !== i)].every(list => list.every(o => Math.hypot(o.x - l.x, o.y - l.y) >= l.r + o.r)) && Number.isFinite(l.z) && Number.isFinite(l.yaw);
    }));
    if (track.biomeId === 'harbour') check(track.id + ' serpent stands in the water', L.every(l => l.water && l.z === AD.HARBOUR_WATER_Y - 0.3 && AD.propSide(track, 'harbour', l.x, l.y) === 'water'));
    if (authoredTrack && L.length > 1) check(track.id + ' second landmark is 600 m or more further', wrap(L[0].s, L[1].s, track.length) >= 600);
    check(track.id + ' landmarks keep clear of the spider spot', L.every(l => { const spot = AD.spiderSpot(track); return spot === null || wrap(l.s, spot, track.length) >= l.r + 25; }));
    const props = AD.scatterProps(track, track.biomeId, manifestProps[track.biomeId] || {});
    check(track.id + ' scatter leaves the landmark footprints free', props.every(p => L.every(o => Math.hypot(o.x - p.x, o.y - p.y) >= o.r + p.r * 0.5)));
    const sites = AD.roadsideSites(track), plants = AD.vergePlants(track);
    check(track.id + ' roadside stages and verge plants avoid the landmarks', sites.every(s => L.every(o => Math.hypot(o.x - s.x, o.y - s.y) >= o.r + 1)) &&
        plants.every(p => L.every(o => Math.hypot(o.x - p.x, o.y - p.y) >= o.r)));
}
check('placements are deterministic', JSON.stringify(AD.landmarkPlacements(AD.buildTrack(AD.TRACKS[0]))) === JSON.stringify(AD.landmarkPlacements(authored[0])));

console.log('\nAuthored track placements:');
for (const track of authored) {
    const spot = AD.spiderSpot(track), L = AD.landmarkPlacements(track);
    console.log('  ' + track.id + ': spider ' + (spot === null ? 'none' : 's=' + spot.toFixed(0)) + '; landmarks ' +
        (L.map(l => l.id + ' s=' + l.s.toFixed(0) + ' side=' + l.side + ' (' + l.x.toFixed(0) + ',' + l.y.toFixed(0) + ')').join(', ') || 'none'));
}

if (simOnly) console.log('\n  skip pack contract (--sim-only)');
else packContract();

if (failures.length) { console.log('\n' + failures.length + ' check(s) failed:'); failures.forEach(f => console.log(' - ' + f)); process.exit(1); }
console.log('\nAll landmark checks passed.');
