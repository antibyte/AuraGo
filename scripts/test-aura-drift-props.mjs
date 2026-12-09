/* Aura Drift - prop placement checks (pure part of aura-drift-props.js and a source hygiene check of sky and props).
 * Run: node scripts/test-aura-drift-props.mjs
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSim } from './aura-drift-sim-loader.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AD = loadSim(['look', 'terrain', 'scenery', 'bridges', 'props', 'pet-decor']);
const manifest = JSON.parse(readFileSync(path.join(root, 'ui/3d/aura-drift/v1/manifest.json'), 'utf8'));
const failures = [];
function check(name, condition, detail) {
    if (condition) console.log('  ok  ' + name);
    else { failures.push(name + (detail ? ' - ' + detail : '')); console.log(' FAIL ' + name + (detail ? ' - ' + detail : '')); }
}

console.log('Aura Drift props');

const tracks = AD.TRACKS.map(m => AD.buildTrack(m));
const daily = [AD.buildTrack(AD.dailyTrack(20261106)), AD.buildTrack(AD.dailyTrack(777))];
const all = tracks.concat(daily);
const metaFor = id => (manifest.props && manifest.props[id]) || {};

for (const track of all) {
    const plants = AD.vergePlants(track);
    if (['glacier', 'salt'].includes(track.biomeId)) check(track.id + ' keeps its bare terrain', plants.length === 0);
    else {
        const blooms = plants.filter(p => p.bloom);
        check(track.id + ' has flowering patches with finite coloured geometry', blooms.length > 0 && blooms.every(p => {
            const shades = new Set();
            const expected = { alpine: 'daisy', forest: 'spike' }[track.biomeId] || 'seed';
            let valid = !p.shrub && p.bloom === expected;
            AD.vergeTriangles(p, (a, b, c, shade) => {
                shades.add(shade);
                valid = valid && !!p.palette[shade] && [...a, ...b, ...c].every(Number.isFinite);
            });
            return valid && shades.has(3) && shades.has(4);
        }));
        check(track.id + ' has grass and scrub clear of the road and spectators', plants.some(p => p.shrub) &&
            plants.some(p => !p.shrub) && plants.every(p => {
                const near = AD.sampleTrack(track, p.x, p.y);
                return Math.hypot(p.x - near.x, p.y - near.y) >= near.halfWidth + 4 &&
                    AD.roadsideSites(track).every(s => Math.hypot(s.x - p.x, s.y - p.y) >= s.r + 2);
            }));
    }
    const normal = AD.roadsideScenes(track, 0), repeat = AD.roadsideScenes(track, 1);
    const show = normal[0], fan = show.parts.find(p => p.model === 'gnome_mine');
    const time = 8 + (fan.x + 6) * .043 + .38;
    const resting = AD.roadsidePose(fan, show.site, time, {});
    check(track.id + ' spectators salute a horn then return to their routine',
        AD.roadsidePose(fan, show.site, time, {}, 8).z > resting.z + .8 &&
        AD.roadsidePose(fan, show.site, time, {}, 4).z === resting.z);
    const props = AD.scatterProps(track, track.biomeId, metaFor(track.biomeId));
    check(track.id + ' has three clear roadside stages', normal.length === 3 && normal.every(({ site }) => {
        const road = AD.sampleTrack(track, site.x, site.y);
        return Math.abs(road.offset) >= road.halfWidth + site.r && site.z >= -1 &&
            props.every(p => Math.hypot(p.x - site.x, p.y - site.y) >= p.r + site.r);
    }));
    check(track.id + ' has encores after two and four finishes', normal[1].story === repeat[1].story &&
        AD.roadsideScenes(track, 2)[1].story === 'taxi' && AD.roadsideScenes(track, 4)[1].story === 'disco');
    const acts = [normal[2], repeat[2], AD.roadsideScenes(track, 2)[2]];
    check(track.id + ' changes the third scene on both return visits', acts.every(Boolean) &&
        new Set(acts.map(a => a.story)).size === 3 && AD.roadsideScenes(track, 3)[2].story === acts[0].story);
    check(track.id + ' keeps the moving cast clear of the racing surface', acts.every(a => a && a.parts.every(part => {
        for (let t = 0; t < 9; t += .25) {
            const p = AD.roadsidePose(part, a.site, t, {}), { x, y, tx, ty } = a.site;
            const road = AD.sampleTrack(track, x + tx * p.x - ty * p.y, y + ty * p.x + tx * p.y);
            if (!Object.values(p).every(Number.isFinite) || Math.abs(road.offset) < road.halfWidth + 4) return false;
        }
        return true;
    })));
}

const stage = { site: {x: 20, y: 14} }, stand = {x: 20, y: 14}, distant = {x: 500, y: 14};
const player = { v: {x: 0, y: 0, psi: 0, vx: 10}, style: {drifting: false} };
const race = {state: 'running', time: 2, events: [], cars: [player]};
function watch() { AD.watchRoadside(race, [stage], [stand, distant]); }
watch();
player.v.vx = 35; player.v.y = -12; watch();
check('a slow or wide pass draws no flinch', !stage.reaction && !stand.reaction);
player.v.y = 0; watch();
check('a quick close approach reaches only its roadside cast and stand',
    stage.reaction?.kind === 'pass' && stand.reaction?.kind === 'pass' && !distant.reaction);
player.style.drifting = true; watch();
const applause = stage.reaction;
race.time += 2; watch();
check('a held drift takes over once', applause.kind === 'drift' && stage.reaction === applause);
race.events = [{type:'car_hit', a:1, b:2, x:20, y:14}, {type:'wall_hit', car:0, x:500, y:14}]; watch();
check('rival and distant contacts do not interrupt the applause', stage.reaction === applause);
race.events = [{type:'car_hit', a:2, b:0, x:20, y:14}]; watch();
const flinch = stage.reaction;
race.events = []; race.time += .1; watch();
check('a player bump interrupts applause and holds its pose', flinch.kind === 'bump' && stage.reaction === flinch);
player.v.x = 150; watch(); player.v.x = 0; player.v.vx = 10; player.style.drifting = false;
race.events = [{type:'near_miss', car:0, x:20, y:14}]; watch();
check('a new visit recognises a scored near miss', stage.reaction?.kind === 'pass');
const poseAt = (model, t, cue) => AD.roadsidePose({model, x:0, y:0, z:0, phase:0}, {side:-1}, t, {}, undefined, cue);
const bump = {kind:'bump', at:3};
check('crabs sidestep, penguins flop and the cast settles back',
    poseAt('crab', 3.6, bump).y < -2 && poseAt('penguin', 3.6, bump).lean > 1 &&
    poseAt('cone', 3.6, bump).lean === 0 && poseAt('penguin', 5, bump).lean === 0);

/* Same seed, same placements; another seed, other placements. */
let unequal = [];
for (const track of all) {
    const a = JSON.stringify(AD.scatterProps(track, track.biomeId, metaFor(track.biomeId)));
    const b = JSON.stringify(AD.scatterProps(track, track.biomeId, metaFor(track.biomeId)));
    if (a !== b) unequal.push(track.id);
    const f1 = JSON.stringify(AD.furnitureProps(track)), f2 = JSON.stringify(AD.furnitureProps(track));
    if (f1 !== f2) unequal.push(track.id + ' furniture');
}
check('same track and seed give identical placements', unequal.length === 0, unequal.join(', '));
const reseeded = AD.buildTrack(AD.TRACKS[0], 4242);
const base = AD.scatterProps(tracks[0], tracks[0].biomeId, metaFor('alpine'));
const other = AD.scatterProps(reseeded, reseeded.biomeId, metaFor('alpine'));
check('another seed gives other placements', JSON.stringify(base.slice(0, 20)) !== JSON.stringify(other.slice(0, 20)));

/* Nothing inside the corridor, nothing on a road elsewhere on the loop. */
let corridor = [];
let nonFinite = 0;
for (const track of all) {
    const list = AD.scatterProps(track, track.biomeId, metaFor(track.biomeId));
    for (const p of list) {
        if (!isFinite(p.x) || !isFinite(p.y) || !isFinite(p.yaw)) nonFinite++;
        let best = Infinity, hw = 0;
        for (const s of track.samples) {
            const d = Math.hypot(p.x - s.x, p.y - s.y);
            if (d < best) { best = d; hw = s.halfWidth; }
        }
        if (best < hw + 5.4) corridor.push(track.id + ':' + p.name + '@' + best.toFixed(1) + '<' + (hw + 6).toFixed(1));
    }
}
check('no scatter prop within the corridor plus margin (brute force)', corridor.length === 0, corridor.slice(0, 3).join(' | '));
check('every placement is finite', nonFinite === 0);

/* The cheap plants of the biome kits are far scenery and nothing else: beside the road the
   detailed flora pack draws the trees. Their distance counts from the whole loop, not only from
   the stretch they were placed on, so a track that passes twice cannot push a crude tree into the
   near field of the other stretch. */
const FAR_KIT = { pine_a: 150, pine_b: 150, oak: 150, birch: 150, cactus_a: 150, cactus_b: 150, snow_pine: 150, palm_oasis: 150 };
const FAR_STANDIN = { alpine_dwarf_pine: 90, desert_sagebrush: 90, forest_sapling: 90, forest_berry_bush: 90, industry_shrub: 90, salt_samphire: 90, metro_hedge: 90, glacier_arctic_willow: 90, harbour_planter_palm: 90 };
{
    const tooClose = [], seen = new Set();
    for (const track of all) {
        for (const p of AD.scatterProps(track, track.biomeId, metaFor(track.biomeId))) {
            const limit = FAR_KIT[p.name] || FAR_STANDIN[p.name];
            if (!limit) continue;
            seen.add(p.name);
            let best = Infinity, hw = 0;
            for (const s of track.samples) {
                const d = Math.hypot(p.x - s.x, p.y - s.y);
                if (d < best) { best = d; hw = s.halfWidth; }
            }
            const edge = best - hw;
            if (edge < limit) tooClose.push(track.id + ':' + p.name + '@' + edge.toFixed(1) + '<' + limit);
        }
    }
    check('the cheap plants stand far away from the road, from every stretch of the loop',
        tooClose.length === 0, tooClose.slice(0, 3).join(' | '));
    const uncovered = Object.keys(FAR_KIT).concat(Object.keys(FAR_STANDIN)).filter(n => !seen.has(n));
    check('every cheap plant model is placed and covered by the far rule', uncovered.length === 0, uncovered.join(', '));
}

/* Furniture never stands on the road either, except the gantry, the arches and the bridges that span it. */
let furnBad = [];
for (const track of all) {
    for (const p of AD.furnitureProps(track)) {
        if (p.name === 'gantry' || p.name === 'inflatable_arch' || p.bridge) continue;
        let best = Infinity, hw = 0;
        for (const s of track.samples) { const d = Math.hypot(p.x - s.x, p.y - s.y); if (d < best) { best = d; hw = s.halfWidth; } }
        if (best < hw + 2.5) furnBad.push(track.id + ':' + p.name + '@' + best.toFixed(1));
    }
}
check('furniture stays beside the road', furnBad.length === 0, furnBad.slice(0, 3).join(' | '));

/* The bridges: one model per biome over a straight, level piece of road. Cars drive under the deck
   (the underside keeps 12 m above the road surface), the piers stand outside the asphalt on the
   rendered terrain and nothing else shares their ground. */
{
    const B = AD.BRIDGE, wrap = (a, b, L) => { const d = Math.abs(a - b) % L; return Math.min(d, L - d); };
    const countBad = [], nameBad = [], spanBad = [], deckBad = [], footBad = [], clearBad = [];
    for (const track of all) {
        const f = AD.furnitureProps(track), bridges = f.filter(p => p.bridge);
        const fs = AD.createFeatures(track, track.seed, { crates: false, spider: false, zombie: false });
        if (bridges.length < 1 || bridges.length > 2) countBad.push(track.id + ':' + bridges.length);
        for (const p of bridges) {
            const smp = AD.pointAt(track, p.s), feet = B.feet[p.name] || [B.HALF + B.PIER / 2];
            if (p.name !== B.names[track.biomeId] || p.kind !== 'furniture' || !p.furniture) nameBad.push(track.id + ':' + p.name);
            if (Math.abs(p.sz * B.HALF - (smp.halfWidth + B.MARGIN)) > 1e-6 || p.sx !== 1 || p.sy !== 1) spanBad.push(track.id + ':' + p.sz.toFixed(3));
            const gy = AD.propHeight(track, track.biomeId, p), off = AD.propGroundOffset(track, track.biomeId, p, 8, 16);
            const deck = gy + off + B.CLEAR - AD.roadProfileAt(track, p.s).z;
            if (!(deck >= B.DECK_MIN)) deckBad.push(track.id + ':' + deck.toFixed(2));
            for (const z of feet) for (const side of [-1, 1]) {
                const d = side * z * p.sz, fx = p.x + smp.nx * d, fy = p.y + smp.ny * d;
                const h = AD.terrainMeshHeight(track, track.biomeId, fx, fy, 8);
                if (h - (gy + off) < -0.05) footBad.push(track.id + ':' + p.name + ' floats ' + (h - gy - off).toFixed(2));
                if (f.some(o => o !== p && Math.hypot(o.x - fx, o.y - fy) < o.r)) footBad.push(track.id + ':' + p.name + ' shares a foot with furniture');
                if (track.biomeId === 'harbour' && h < AD.HARBOUR_WATER_Y + 0.8) footBad.push(track.id + ':' + p.name + ' foot in the water');
            }
            if (wrap(p.s, 0, track.length) < 150) clearBad.push(track.id + ' start line');
            if (fs.ramps.some(r => wrap(r.s, p.s, track.length) < 60)) clearBad.push(track.id + ' ramp');
            if (fs.crossings.some(c => wrap(c.s, p.s, track.length) < 40)) clearBad.push(track.id + ' crossing');
            if (fs.pads.some(b => wrap(b.s, p.s, track.length) < 30)) clearBad.push(track.id + ' pad');
            if (fs.destructibles.some(x => wrap(x.s, p.s, track.length) < 20)) clearBad.push(track.id + ' destructible');
            for (let d = -40; d <= 40; d += 10) {
                const q = AD.pointAt(track, p.s + d);
                if (track.curvature[AD.sampleTrack(track, q.x, q.y).index] > 0.006) clearBad.push(track.id + ' curve');
            }
        }
    }
    check('every track carries one or two bridges of its biome', countBad.length === 0 && nameBad.length === 0, countBad.concat(nameBad).slice(0, 4).join(' | '));
    check('the bridge piers stand outside the asphalt', spanBad.length === 0, spanBad.slice(0, 3).join(' | '));
    check('every bridge deck keeps at least 12 m above the road surface', deckBad.length === 0, deckBad.slice(0, 3).join(' | '));
    check('every bridge foot is grounded, dry and clear of furniture', footBad.length === 0, footBad.slice(0, 4).join(' | '));
    check('bridges stay clear of the line, curves, ramps, crossings and pads', clearBad.length === 0, clearBad.slice(0, 4).join(' | '));
}

/* Nothing hovers. Every prop stands on the ground the player sees: the road
   surface is 0.4 m above the verge, so a prop lifted to road level floats over
   the verge. The harbour adds its own rule: the boats float on the water and
   the quay carries the cranes and the container stacks. */
{
    const floaters = [];
    const harbourBad = [];
    for (const track of all) {
        const list = AD.scatterProps(track, track.biomeId, metaFor(track.biomeId)).concat(AD.furnitureProps(track));
        for (const p of list) {
            const h = AD.propHeight(track, track.biomeId, p);
            if (h === null) continue;
            const ground = AD.groundHeight(track, track.biomeId, p.x, p.y);
            if (track.biomeId === 'harbour') {
                /* Only the boats and the lighthouse leave the ground: they float on
                   the water and stand on their rock. */
                const afloat = Math.abs(h - AD.HARBOUR_WATER_Y) < 0.001 || Math.abs(h - (AD.HARBOUR_WATER_Y - 1)) < 0.001;
                if (afloat) {
                    if (ground > AD.HARBOUR_WATER_Y - 0.2) harbourBad.push(track.id + ':' + p.name + ' floats over dry ground');
                } else if (Math.abs(h - ground) > 0.001) {
                    floaters.push(track.id + ':' + p.name + ' ' + h.toFixed(2) + ' vs ' + ground.toFixed(2));
                }
            } else if (Math.abs(h - ground) > 0.001) {
                floaters.push(track.id + ':' + p.name + ' ' + h.toFixed(2) + ' vs ' + ground.toFixed(2));
            }
        }
    }
    check('every prop stands on the ground it is placed on', floaters.length === 0, floaters.slice(0, 3).join(' | '));
    check('the harbour boats float on water, not over the quay', harbourBad.length === 0, harbourBad.slice(0, 3).join(' | '));
}

/* The harbour has two sides: the quay inside the loop and the sea outside it. */
{
    const wrong = [];
    for (const track of all.filter(t => t.biomeId === 'harbour')) {
        for (const p of AD.furnitureProps(track)) {
            if (p.name === 'gantry') continue;
            const h = AD.propHeight(track, 'harbour', p);
            if (h !== null && h < AD.HARBOUR_WATER_Y + 0.8) wrong.push(track.id + ':' + p.name + ' at ' + h.toFixed(2));
        }
        for (const p of AD.scatterProps(track, 'harbour', metaFor('harbour'))) {
            const h = AD.propHeight(track, 'harbour', p);
            if (h === null) continue;
            const side = AD.propSide(track, 'harbour', p.x, p.y);
            const ground = AD.groundHeight(track, 'harbour', p.x, p.y);
            if (side === 'water' && h > AD.HARBOUR_WATER_Y + 0.01 && ground < AD.HARBOUR_WATER_Y) {
                wrong.push(track.id + ':' + p.name + ' hovers over the sea at ' + h.toFixed(2));
            }
        }
    }
    check('the harbour keeps its quay props on land and its boats on the water', wrong.length === 0, wrong.slice(0, 3).join(' | '));
}

/* Tall props keep the inside of curves clear. */
let sight = [];
for (const track of tracks) {
    const meta = metaFor(track.biomeId);
    for (const p of AD.scatterProps(track, track.biomeId, meta)) {
        if (p.back || !(meta[p.name] && meta[p.name].height > 3)) continue;
        const smp = AD.sampleTrack(track, p.x, p.y);
        const d = Math.hypot(p.x - smp.x, p.y - smp.y);
        if (d < smp.halfWidth + 18 && track.curvature[smp.index] > 0.02) {
            const n = track.samples.length, a = track.samples[smp.index], b = track.samples[(smp.index + 4) % n];
            const cross = a.tx * b.ty - a.ty * b.tx;
            if ((cross > 0 ? 1 : -1) === Math.sign(smp.offset)) sight.push(track.id + ':' + p.name);
        }
    }
}
check('no tall prop on the inner side of a tight curve near the road', sight.length === 0, sight.slice(0, 3).join(' | '));

/* Every biome is dense and shows its own signature props. */
const signature = {
    alpine: ['pine_a', 'rock_a', 'flower_meadow', 'hay_barn'],
    desert: ['cactus_a', 'mesa_rock', 'rock_arch', 'palm_oasis'],
    harbour: ['container_stack', 'neon_sign', 'fishing_boat', 'tugboat', 'buoy_cluster'],
    salt: ['salt_crystal', 'geyser_pool', 'radar_dome'],
    forest: ['oak', 'birch', 'fern_glade', 'watermill'],
    industry: ['pipes', 'silo', 'cooling_tower', 'chem_tank'],
    glacier: ['ice_block', 'snow_pine', 'ice_spire', 'snow_cat'],
    metro: ['skyscraper_a', 'skyscraper_b', 'skyscraper_c', 'street_lamp', 'metro_entrance', 'arcade_kiosk']
};
for (const track of tracks) {
    const list = AD.scatterProps(track, track.biomeId, metaFor(track.biomeId));
    const names = new Set(list.map(p => p.name));
    const missing = signature[track.biomeId].filter(n => !names.has(n));
    const perKm = list.length / (track.length / 1000);
    console.log('      ' + track.biomeId + ': ' + list.length + ' placements, ' + perKm.toFixed(0) + ' per km, ' + names.size + ' kinds');
    check(track.biomeId + ' has its signature props', missing.length === 0, missing.join(','));
    check(track.biomeId + ' is dense enough (>= 90 per km)', perKm >= 90, perKm.toFixed(1));
}

/* Furniture contents. */
for (const track of tracks) {
    const f = AD.furnitureProps(track);
    const count = n => f.filter(p => p.name === n).length;
    const brands = new Set(f.filter(p => p.name === 'hoarding').map(p => p.brand));
    const signs = f.filter(p => p.name === 'road_sign');
    const bad = [];
    if (count('gantry') !== 1) bad.push('gantry ' + count('gantry'));
    if (count('grandstand') !== 4) bad.push('grandstands ' + count('grandstand'));
    if (count('fan_camp') !== 3) bad.push('fan_camps ' + count('fan_camp'));
    if (count('inflatable_arch') !== 2) bad.push('arches ' + count('inflatable_arch'));
    if (count('hoarding') < 3) bad.push('hoardings ' + count('hoarding'));
    if (brands.size < 2) bad.push('brands ' + brands.size);
    if (count('hotdog_stand') !== 2 || count('camper_van') !== 4) bad.push('stands/vans');
    if (count('marshal_post') < 4) bad.push('marshals ' + count('marshal_post'));
    if (count('gnome_statue') < 1) bad.push('gnomes');
    if (signs.some(s => !(s.sign >= 0 && s.sign < AD.SIGN_COUNT))) bad.push('sign ids');
    if (f.some(p => p.name === 'hoarding' && !(p.brand >= 0 && p.brand < AD.BRAND_COUNT))) bad.push('brand ids');
    check(track.id + ' furniture complete', bad.length === 0, bad.join('; '));
}

/* The streaming filter honours the cap, the radius and the order. */
const tiers = { low: { radius: 220, cap: 300 }, medium: { radius: 320, cap: 700 }, high: { radius: 480, cap: 1400 }, ultra: { radius: 700, cap: 2200 } };
let capBad = [], orderBad = [], radiusBad = [];
for (const track of tracks) {
    const list = AD.scatterProps(track, track.biomeId, metaFor(track.biomeId)).concat(AD.furnitureProps(track));
    const cells = AD.propIndex(list);
    for (const [tier, lim] of Object.entries(tiers)) {
        for (const frac of [0, 0.21, 0.5, 0.83]) {
            const p = AD.pointAt(track, track.length * frac);
            const view = { x: p.x, y: p.y, fx: p.tx, fy: p.ty };
            for (const cap of [lim.cap, 25, 0]) {
                const sel = AD.filterProps(list, cells, view, { radius: lim.radius, cap: cap, cone: 0.42, near: 70 });
                if (sel.length > cap) capBad.push(track.id + ' ' + tier + ' cap ' + cap + ' got ' + sel.length);
                let prev = -1;
                for (const i of sel) {
                    const d = Math.hypot(list[i].x - view.x, list[i].y - view.y);
                    if (d < prev - 1e-9) orderBad.push(track.id + ' ' + tier);
                    prev = d;
                    if (d > lim.radius * list[i].reach + 1e-6) radiusBad.push(track.id + ' ' + tier);
                }
            }
        }
    }
}
check('filter never exceeds the instance cap', capBad.length === 0, capBad.slice(0, 2).join(' | '));
check('filter returns nearest first', orderBad.length === 0);
check('filter stays inside the tier radius (scaled by reach)', radiusBad.length === 0);
{
    const track = tracks[0], list = AD.scatterProps(track, track.biomeId, metaFor(track.biomeId));
    const p = AD.pointAt(track, 400);
    const sel = AD.filterProps(list, AD.propIndex(list), { x: p.x, y: p.y, fx: p.tx, fy: p.ty }, { radius: 320, cap: 700, cone: 0.42, near: 70 });
    check('a medium window selects a few hundred props, not thousands', sel.length > 40 && sel.length <= 700, String(sel.length));
}

/* Source hygiene for the four 3D environment modules. */
for (const name of ['sky', 'props', 'env-fx', 'flora']) {
    const file = 'ui/js/desktop/apps/aura-drift-' + name + '.js';
    const text = readFileSync(path.join(root, file), 'utf8');
    check(name + '.js stays below 1000 lines', text.split('\n').length < 1000, String(text.split('\n').length));
    check(name + '.js has no network or dynamic import', !/https?:\/\/|XMLHttpRequest|\bimport\(|\bfetch\(/.test(text));
    check(name + '.js avoids ad-filter words', !/banner|sponsor|billboard|promo|advert|\/ads\//i.test(text));
    check(name + '.js has no integer hash noise in GLSL', !/floatBitsToUint|uint\s+\w+\s*=|<<\s*\d+u/.test(text));
}

/* Zero-floating & paddock-levelness checks across all 8 tracks. */
{
    const tiltedStands = [];
    const airGapBad = [];
    for (const track of tracks) {
        const meta = metaFor(track.biomeId);
        const list = AD.scatterProps(track, track.biomeId, meta).concat(AD.furnitureProps(track));
        for (const p of list) {
            const gy = AD.propHeight(track, track.biomeId, p);
            if (gy === null) continue;
            p.gy = gy;
            if (p.name === 'grandstand') {
                const span = AD.terrainSlopeAt(track, track.biomeId, p.x, p.y, 7).span;
                if (span > 0.55) tiltedStands.push(track.id + ':' + span.toFixed(2));
            }
            if (track.biomeId === 'harbour' && (p.name === 'tugboat' || p.name === 'fishing_boat' || p.name === 'buoy_cluster' || p.name === 'harbour_cargo_ship')) {
                const off = AD.propGroundOffset(track, track.biomeId, p, 8, 16);
                if (off > 0.001) airGapBad.push(track.id + ':' + p.name + ' off=' + off.toFixed(2));
                continue;
            }
            if (p.name === 'gantry' || p.name === 'inflatable_arch') continue;
            const off = AD.propGroundOffset(track, track.biomeId, p, 8, 16);
            const footY = gy + off;
            const r = Math.min(Math.max((p.r || 2) * 0.65, 0.8), 7.5);
            const triC = AD.terrainMeshHeight(track, track.biomeId, p.x, p.y, 8);
            const triE = Math.min(
                AD.terrainMeshHeight(track, track.biomeId, p.x + r, p.y, 8),
                AD.terrainMeshHeight(track, track.biomeId, p.x - r, p.y, 8),
                AD.terrainMeshHeight(track, track.biomeId, p.x, p.y + r, 8),
                AD.terrainMeshHeight(track, track.biomeId, p.x, p.y - r, 8)
            );
            const gap = footY - Math.min(triC, triE);
            if (gap > 0.05) airGapBad.push(track.id + ':' + p.name + ' gap=' + gap.toFixed(2));
        }
    }
    check('start-straight grandstands sit on level paddock terrain (span <= 0.55 m)', tiltedStands.length === 0, tiltedStands.join(' | '));
    check('land props have zero ungrounded air gaps against rendered triangles', airGapBad.length === 0, airGapBad.slice(0, 5).join(' | '));
}

/* The renderer has to place the props with the shared height rule. A local clamp
   would lift the furniture to road level again and everything would hover over
   the verge once more. */
{
    const text = readFileSync(path.join(root, 'ui/js/desktop/apps/aura-drift-props.js'), 'utf8');
    check('the renderer places the props with the shared height rule',
        /AD\.propHeight\(/.test(text) && !/Math\.max\(\s*p\.gy/.test(text));
}

if (failures.length) {
    console.log('\n' + failures.length + ' check(s) failed');
    process.exit(1);
}
console.log('\nAll prop checks passed');
