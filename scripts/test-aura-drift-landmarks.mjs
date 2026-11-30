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
const AD = loadSim(['look', 'terrain', 'scenery', 'props', 'pet-decor', 'landmarks']);
const authored = AD.TRACKS.map(m => AD.buildTrack(m));
const daily = [20261106, 777, 5, 424242].map(seed => AD.buildTrack(AD.dailyTrack(seed)));
const all = authored.concat(daily);
const wrap = (a, b, L) => { const d = Math.abs(a - b) % L; return Math.min(d, L - d); };
const manifestProps = JSON.parse(readFileSync(path.join(root, 'ui/3d/aura-drift/v1/manifest.json'), 'utf8')).props || {};

/* spider spot */
for (const track of authored) {
    const spot = AD.spiderSpot(track), fs = AD.createFeatures(track, 9, {});
    if (track.biomeId === 'harbour') {
        /* The sea touches the road edge on one side along the whole harbour track: no dry waiting spot exists. */
        check(track.id + ' has no spider (the spider never stands in the sea)', spot === null && fs.spiders.length === 0);
        continue;
    }
    check(track.id + ' has a spider spot', spot !== null && fs.spiders.length === 1);
    if (spot === null) continue;
    check(track.id + ' spot is clear of the line, crossings, ramps and pads',
        wrap(spot, 0, track.length) >= 150 && fs.crossings.every(c => wrap(c.s, spot, track.length) >= 200) &&
        fs.ramps.every(r => wrap(r.s, spot, track.length) >= 150) && fs.pads.every(p => wrap(p.s, spot, track.length) >= 80));
    check(track.id + ' spot lies on a straight of 240 m or more', AD.straightWindows(track, 240).some(w => spot > w.from && spot < w.to));
    check(track.id + ' validateFeatures stays ok with the spider', AD.validateFeatures(track, fs).ok);
    check(track.id + ' spider does not depend on the seed', AD.createFeatures(track, 1, {}).spiders[0].s === AD.createFeatures(track, 2, {}).spiders[0].s);
}

/* ---- the spider state machine ----------------------------------------------------------- */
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
/* The spider stands in the road at `lateral` (walking pose, not moving), as the collision checks need it. */
function putSpider(r, lateral) {
    const sp = r.features.spiders[0];
    sp.state = 'walk'; sp.speed = 0; sp.met = true; sp.armed = false; sp.side = -1; sp.dir = 1; sp.lateral = lateral;
    sp.psi = Math.atan2(sp.ny, sp.nx); sp.x = sp.ax + sp.nx * lateral; sp.y = sp.ay + sp.ny * lateral;
    return sp;
}
/* Drives straight down the middle at a constant speed from `from` metres before the spot. observe(s, spider) runs
   after each step; the car is not slowed by the spider (position and speed are set every step). */
function drive(r, car, speed, from, seconds, observe, fsOf) {
    const track = r.track, spot = r.features.spiders[0].s, fs = fsOf || r.features;
    let s = spot - from;
    for (let i = 0; i < Math.round(seconds / AD.STEP); i++) {
        s += speed * AD.STEP;
        const p = AD.pointAt(track, s);
        car.v.x = p.x; car.v.y = p.y; car.v.psi = Math.atan2(p.ty, p.tx); car.v.vx = speed; car.v.vy = 0;
        r.time += AD.STEP;
        AD.updateActorFeatures(r, car, fs, AD.STEP);
        AD.updateFeatures(r, fs, AD.STEP);
        if (observe) observe(s, fs.spiders[0]);
    }
}
{
    const track = authored[1], sp = AD.createFeatures(track, 1, {}).spiders[0];
    check('the spider starts idle at a verge, facing the road', sp.state === 'idle' && Math.abs(Math.abs(sp.lateral) - sp.half) < 1e-9 && sp.half === AD.pointAt(track, sp.s).halfWidth + 13 && sp.dir === -sp.side);
    const quiet = race(track), car = actor(0, 0); quiet.cars = [car];
    drive(quiet, car, 0, 600, 10);
    check('a car far away (more than 450 m) does not wake the spider', quiet.features.spiders[0].state === 'idle' && !quiet.events.some(e => e.type === 'spider_cross'));
}
const meetErrors = {};
for (const speed of [20, 45, 75]) {
    let worst = 0, onRoad = true, count = 0, waits = 0;
    for (const track of authored.filter(t => t.biomeId !== 'harbour')) {
        const r = race(track), car = actor(0, 0), sp = r.features.spiders[0]; r.cars = [car];
        const road = AD.pointAt(track, sp.s).halfWidth;
        let met = null, prevS = -Infinity;
        drive(r, car, speed, 400, 400 / speed + 2, (s, spider) => {
            if (met === null && s >= sp.s && prevS < sp.s) met = { lateral: spider.lateral, meet: spider.meet, state: spider.state };
            prevS = s;
        });
        count++;
        if (met === null) { onRoad = false; continue; }
        worst = Math.max(worst, Math.abs(met.lateral - met.meet));
        if (Math.abs(met.lateral) > road) onRoad = false;
        if (met.state !== 'walk') waits++;
    }
    meetErrors[speed] = worst;
    check('a car at ' + speed + ' m/s from 400 m meets the spider on the road, within 3 m of the meet offset on all ' + count + ' tracks',
        onRoad && worst <= 3 && waits === 0, 'worst error ' + worst.toFixed(2) + ' m, ' + waits + ' arrivals at a waiting spider');
}
console.log('  info meet error (worst over tracks): ' + Object.entries(meetErrors).map(([k, v]) => k + ' m/s ' + v.toFixed(2) + ' m').join(', '));
{
    const timeline = () => {
        const r = race(authored[1]), car = actor(0, 0); r.cars = [car];
        const tl = [];
        drive(r, car, 45, 400, 24, (s, sp) => tl.push([sp.state, sp.lateral, sp.psi, sp.speed].join(',')));
        return { tl, events: r.events.filter(e => e.type === 'spider_cross').length };
    };
    const a = timeline(), b = timeline();
    check('two identical simulations give identical spider timelines', a.tl.join('|') === b.tl.join('|') && a.events === 1);
    const hasAll = ['idle', 'walk', 'turn'].every(st => a.tl.some(row => row.startsWith(st + ',')));
    check('the crossing goes idle, walk, turn and back to idle on the other side', hasAll && a.tl[a.tl.length - 1].startsWith('idle,'));
    /* The ghost replays the same path through its own fs and must reproduce the player's crossing. */
    const g = race(authored[1]), gv = actor(0, 0, { ghost: true, tally: null, style: null, isPlayer: false });
    g.ghost = { fs: AD.createFeatures(authored[1], 1, { crates: false }), v: gv.v };
    g.cars = [];
    const gl = [];
    drive(g, gv, 45, 400, 24, (s, sp) => gl.push([sp.state, sp.lateral, sp.psi, sp.speed].join(',')), g.ghost.fs);
    check('the ghost fs, triggered by the ghost, reproduces the recorded crossing', gl.join('|') === a.tl.join('|'));
    check('the main fs is not triggered by the ghost', g.features.spiders[0].state === 'idle');
}
{
    const track = authored[1], r = race(track), car = actor(0, 0); r.cars = [car];
    const starts = [];
    let lastState = r.features.spiders[0].state;
    drive(r, car, 40, 400, track.length / 40 * 1.3, (s, spider) => {
        if (lastState === 'idle' && spider.state === 'walk') starts.push(spider.side);
        lastState = spider.state;
    });
    check('the spider crosses once per approach and back from the other side on the next lap', starts.length === 2 && starts[0] === -starts[1], JSON.stringify(starts));
    check('spider_cross is emitted once per crossing', r.events.filter(e => e.type === 'spider_cross').length === 2);
    check('rules.spider === false removes the spider', AD.createFeatures(authored[1], 1, { spider: false }).spiders.length === 0 &&
        AD.createFeatures(authored[1], 1, { animals: false }).spiders.length === 0 && AD.createFeatures(authored[1], 1, { animals: false, spider: true }).spiders.length === 1);
}

/* collision and friends */
{
    const r = race(authored[1]), sp = putSpider(r, 0);
    r.time = 3; AD.updateFeatures(r, r.features, AD.STEP);
    const a = actor(sp.x, sp.y); r.cars = [a]; a.v.vx = 40;
    AD.updateActorFeatures(r, a, r.features, AD.STEP);
    const hit = r.events.find(e => e.type === 'spider_hit');
    check('driving into the spider emits spider_hit and slows the car by more than half', !!hit && a.v.vx <= 20 && a.v.disabled > 0, 'vx ' + a.v.vx);
    check('hit counts in the tally and is quiet (no hit event)', a.tally.spiderHits === 1 && !r.events.some(e => e.type === 'hit') && hit.heavy === false);
    const near = Math.hypot(a.v.x - sp.x, a.v.y - sp.y);
    check('the car is moved out of the body', near > 3, near.toFixed(2));
    r.events.length = 0;
    a.v.x = sp.x; a.v.y = sp.y; a.v.vx = 40; r.time += 0.5; AD.updateFeatures(r, r.features, AD.STEP);
    AD.updateActorFeatures(r, a, r.features, AD.STEP);
    check('no second hit within 1.6 s', !r.events.some(e => e.type === 'spider_hit') && a.v.vx === 40);
}
{
    const r = race(authored[1]), sp = putSpider(r, 0);
    const a = actor(sp.x, sp.y); r.cars = [a]; a.v.vx = 40; a.v.z = 4;
    AD.updateActorFeatures(r, a, r.features, AD.STEP);
    check('jumping over the spider is not a hit', a.v.vx === 40 && !r.events.some(e => e.type === 'spider_hit'));
}
{
    const r = race(authored[1]), sp = putSpider(r, 0);
    const a = actor(sp.x, sp.y); r.cars = [a]; a.v.vx = 40; a.v.shield = 3;
    AD.updateActorFeatures(r, a, r.features, AD.STEP);
    check('a shield absorbs the spider', a.v.vx === 40 && a.tally.spiderHits === 0 && !r.events.some(e => e.type === 'spider_hit'));
}
{
    const r = race(authored[1]), sp = putSpider(r, 0);
    const a = actor(sp.x, sp.y, { ghost: true, tally: null, style: null, isPlayer: false }); r.cars = [a]; r.muteEvents = true; a.v.vx = 40;
    AD.updateActorFeatures(r, a, r.features, AD.STEP);
    check('a ghost makes no events and no tally', r.events.length === 0);
    const away = race(authored[1]), edge = putSpider(away, 0);
    const b = actor(edge.x + 30 * Math.cos(edge.psi + Math.PI / 2), edge.y + 30 * Math.sin(edge.psi + Math.PI / 2)); away.cars = [b]; b.v.vx = 40;
    AD.updateActorFeatures(away, b, away.features, AD.STEP);
    check('passing the legs at a distance is no hit', b.v.vx === 40);
}
{
    const track = authored[0], r = race(track), sp = putSpider(r, 0);
    const sample = AD.pointAt(track, sp.s - 50);
    const car = { v: AD.createVehicle(sample.x, sample.y, 0, AD.carIndex('vektor')), ai: { targetSpeed: 40 } }; car.v.vx = 40;
    const bias = AD.featureLaneBias(r, car, { s: sp.s - 50, offset: 0, halfWidth: sample.halfWidth });
    check('AI lane bias steers away from a spider in the road ahead', Number.isFinite(bias) && bias !== 0);
    putSpider(r, sp.half);
    check('AI lane bias ignores a spider waiting at the verge', AD.featureLaneBias(r, car, { s: sp.s - 50, offset: 0, halfWidth: sample.halfWidth }) === 0);
}

/* ghost parity and the corridor clamp */
{
    const make = ghost => {
        const r = race(authored[1]), sp = putSpider(r, 0);
        const a = actor(sp.x, sp.y, ghost ? { ghost: true, tally: null, style: null, isPlayer: false } : {});
        r.cars = [a]; a.v.vx = 40; r.muteEvents = ghost;
        AD.updateActorFeatures(r, a, r.features, AD.STEP);
        return a;
    };
    const player = make(false), ghost = make(true);
    check('ghost and player end the spider hit with identical physics', player.v.vx <= 20 && JSON.stringify(player.v) === JSON.stringify(ghost.v));
}
{
    const track = authored[1], r = race(track), sp0 = r.features.spiders[0];
    const n = AD.pointAt(track, sp0.s), half = n.halfWidth;
    const sp = putSpider(r, half - 3);
    const a = actor(sp.x + n.nx * 6.6, sp.y + n.ny * 6.6); r.cars = [a]; a.v.vx = 30;
    AD.updateActorFeatures(r, a, r.features, AD.STEP);
    const at = AD.sampleTrack(track, a.v.x, a.v.y);
    check('a hit at the capsule end near the road edge leaves the car inside the corridor',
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
