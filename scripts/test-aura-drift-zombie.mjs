/* Aura Drift - the zombie hazard (simulation): placement, schedule, collision, sequence, ambience.
 * Run: node scripts/test-aura-drift-zombie.mjs
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSim } from './aura-drift-sim-loader.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AD = loadSim(['look', 'terrain', 'scenery', 'bridges', 'props', 'pet-decor', 'landmarks']);
const failures = [];
function check(name, condition, detail) {
    if (condition) console.log('  ok  ' + name);
    else { failures.push(name + (detail ? ' - ' + detail : '')); console.log(' FAIL ' + name + (detail ? ' - ' + detail : '')); }
}
console.log('Aura Drift zombie');

const Z = AD.ZOMBIE;
const authored = AD.TRACKS.map(m => AD.buildTrack(m));
const wrap = (a, b, L) => { const d = Math.abs(a - b) % L; return Math.min(d, L - d); };

/* the clip pack and the constants agree */
const pack = JSON.parse(readFileSync(path.join(root, 'ui/3d/aura-drift/zombie/zombert.json'), 'utf8'));
const byId = Object.fromEntries(pack.clips.map(c => [c.id, c]));
check('the pack holds the seven clips', ['zombie-idle', 'zombie-walk', 'zombie-slow-walk', 'zombie-twitch-walk', 'zombie-drag-run', 'zombie-fall', 'zombie-get-up'].every(id => byId[id]) && pack.clips.length === 7);
check('gait ground speeds match the pack', Object.entries(Z.gaits).every(([id, v]) => byId[id] && Math.abs(byId[id].groundSpeed - v) < 0.001));
check('get-up duration matches the pack', Math.abs(byId['zombie-get-up'].duration - Z.getUpClip) < 0.01);
check('the zombie is about 3.25 m tall (scale ' + Z.scale.toFixed(3) + ')', Math.abs(Z.scale * Z.modelHeight - 3.25) < 1e-9 && pack.model_height === Z.modelHeight);

/* placement */
const placed = [];
for (const track of authored) {
    const fs = AD.createFeatures(track, 1, {}), z = fs.zombies[0], sp = fs.spiders[0];
    check(track.id + ' has a zombie', !!z && fs.zombies.length === 1);
    if (!z) continue;
    placed.push(track.id + ' s=' + z.s.toFixed(0) + ' side=' + z.side);
    const reach = Z.stretch, road = AD.pointAt(track, z.s).halfWidth;
    const w = AD.straightWindows(track, 240).find(win => z.s > win.from && z.s < win.to);
    check(track.id + ' zombie stretch lies inside its straight window', !!w && z.s - reach >= w.from && z.s + reach <= w.to);
    const spiderReach = sp ? sp.Lh + sp.o : 0;
    check(track.id + ' zombie is clear of the spider loop (120 m beyond its ends), crossings, ramps, pads and the line',
        (!sp || wrap(z.s, sp.s, track.length) - spiderReach - reach >= 120) && fs.crossings.every(c => wrap(c.s, z.s, track.length) >= 150) &&
        fs.ramps.every(r => wrap(r.s, z.s, track.length) >= 150) && fs.pads.every(p => wrap(p.s, z.s, track.length) >= 80) && wrap(z.s, 0, track.length) >= 150);
    check(track.id + ' zombie keeps off furniture and destructibles', (AD.furnitureProps(track) || []).every(f => wrap(f.s, z.s, track.length) >= reach + 12) &&
        fs.destructibles.every(d => wrap(d.s, z.s, track.length) >= 45));
    check(track.id + ' validateFeatures ok with the zombie', AD.validateFeatures(track, fs).ok);
    check(track.id + ' zombie position is seed independent', AD.createFeatures(track, 5, {}).zombies[0].s === z.s && AD.zombieSpot(track) === z.s);
    void road;
}
console.log('  info zombie placements: ' + placed.join('; '));

/* schedule: pure, continuous, on one half, inside the stretch, all gaits */
{
    const track = authored[1], z = AD.createFeatures(track, 1, {}).zombies[0];
    const road = AD.pointAt(track, z.s).halfWidth;
    const out = {};
    let prev = null, maxJump = 0, maxU = 0, offOk = true;
    const gaits = new Set(), kinds = new Set(), speeds = {};
    for (let t = 0; t <= 900; t += 0.05) {
        const p = AD.zombieSchedulePose(track, z, t, out);
        gaits.add(p.gait); kinds.add(p.state);
        if (p.state === 'walk') speeds[p.gait] = p.speed;
        maxU = Math.max(maxU, Math.abs(p.u));
        const smp = AD.sampleTrack(track, p.x, p.y);
        if (Math.sign(smp.offset) !== z.side || Math.abs(Math.abs(smp.offset) - 0.5 * road) > 1) offOk = false;
        if (prev) maxJump = Math.max(maxJump, Math.hypot(p.x - prev.x, p.y - prev.y));
        prev = { x: p.x, y: p.y };
    }
    check('the schedule uses all four gaits, idle pauses and turns', Object.keys(Z.gaits).every(g => gaits.has(g)) && gaits.has('zombie-idle') && kinds.has('turn') && kinds.has('idle'), [...gaits].join(','));
    check('position is continuous (no jump above the drag-run step)', maxJump <= Z.gaits['zombie-drag-run'] * Z.scale * 0.05 * 2, maxJump.toFixed(3));
    check('the zombie never leaves its 40 m stretch', maxU <= Z.stretch + 1e-6, maxU.toFixed(2));
    check('the zombie stays on one road half (0.5 half-width) all the time', offOk);
    const a = AD.createFeatures(track, 1, {}).zombies[0], b = AD.createFeatures(track, 1, {}).zombies[0], oa = {}, ob = {};
    AD.zombieSchedulePose(track, a, 700, oa); AD.zombieSchedulePose(track, a, 12, oa);
    AD.zombieSchedulePose(track, b, 12, ob);
    check('the schedule is pure (query order does not matter) and deterministic', JSON.stringify(oa) === JSON.stringify(ob));
    check('gait speeds are the clip ground speed times the game scale', Object.entries(Z.gaits).every(([g, v]) => Math.abs(speeds[g] - v * Z.scale) < 1e-9));
    console.log('  info measured speeds (m/s): ' + Object.entries(speeds).map(([g, v]) => g.replace('zombie-', '') + ' ' + v.toFixed(3)).join(', '));
}

/* collision */
function race(track, rules) {
    const r = { track, time: 0, cars: [], standings: [], rng: AD.rng(3), weapons: true, rules: {}, events: [], muteEvents: false };
    r.features = AD.createFeatures(track, 1, rules || {});
    return r;
}
function actor(x, y, extra) {
    const a = { index: 0, v: AD.createVehicle(x, y, 0, AD.carIndex('vektor')), tally: { animalHits: 0, smashed: 0, spiderHits: 0, zombieHits: 0, hitsTaken: 0 },
        style: AD.createStyleState(), tricks: AD.createTrickState(), weapon: null, weaponLock: 0, isPlayer: true };
    return Object.assign(a, extra || {});
}
function stepTo(r, a, fs, t) {
    while (r.time < t - 1e-9) { r.time += AD.STEP; AD.updateActorFeatures(r, a, fs, AD.STEP); AD.updateFeatures(r, fs, AD.STEP); }
}
function hitSetup(extra, vx) {
    const r = race(authored[1]), z = r.features.zombies[0];
    r.time = 20; AD.updateFeatures(r, r.features, AD.STEP);
    const a = actor(z.x, z.y, extra); r.cars = [a]; a.v.vx = vx === undefined ? 40 : vx;
    const p = AD.pointAt(r.track, z.s); a.v.psi = Math.atan2(p.ty, p.tx);
    return { r, z, a };
}
{
    const { r, z, a } = hitSetup();
    const x0 = z.x, y0 = z.y;
    AD.updateActorFeatures(r, a, r.features, AD.STEP);
    const hit = r.events.find(e => e.type === 'zombie_hit');
    check('driving into the zombie emits zombie_hit', !!hit && typeof hit.car === 'number' && hit.heavy === false && hit.points === 150);
    check('the car is braked to 60 percent without a disable', Math.abs(a.v.vx - 24) < 1e-9 && !(a.v.disabled > 0));
    check('tally and style points count for the player', a.tally.zombieHits === 1 && a.style.banked >= 150);
    check('the zombie is flung (flight state, up speed 7 m/s)', z.phase === 'flying' && z.vz === 7 && Math.hypot(z.vx, z.vy) > 20, JSON.stringify([z.phase, z.vz, z.vx, z.vy]));
    /* the sequence: flight, lying, get-up, shuffle back, and the schedule again */
    const phases = []; let lastPhase = z.phase, land = null;
    for (let i = 0; i < 20 / AD.STEP; i++) {
        r.time += AD.STEP; AD.updateFeatures(r, r.features, AD.STEP);
        if (z.phase !== lastPhase) { phases.push(z.phase + '@' + (r.time - 20).toFixed(1)); lastPhase = z.phase; if (z.phase === 'down') land = { x: z.x, y: z.y }; }
        if (z.phase === 'none') break;
    }
    check('flight, lying, get-up, return, then back on the schedule', phases.map(p => p.split('@')[0]).join(',') === 'down,getup,return,none', phases.join(' '));
    const base = AD.zombieSchedulePose(r.track, z, r.time, {});
    check('the zombie ends exactly on its schedule position', Math.hypot(z.x - base.x, z.y - base.y) < 1e-6 && z.phase === 'none');
    check('it was flung a good distance and lay about a second before getting up', Math.hypot(land.x - x0, land.y - y0) > 8 && /getup@/.test(phases.join(' ')));
    const downAt = Number(phases[0].split('@')[1]), upAt = Number(phases[1].split('@')[1]);
    check('lying lasts about a second, the get-up 5.46 s / 1.5', Math.abs(upAt - downAt - Z.down) < 0.05);
    console.log('  info sequence: ' + phases.join(' '));
}
{
    const heavyCar = hitSetup();
    heavyCar.a.v.car = Object.assign({}, heavyCar.a.v.car, { quirk: 'heavy' });
    AD.updateActorFeatures(heavyCar.r, heavyCar.a, heavyCar.r.features, AD.STEP);
    check('a heavy car is braked less (80 percent) and the event says heavy', Math.abs(heavyCar.a.v.vx - 32) < 1e-9 && heavyCar.r.events.find(e => e.type === 'zombie_hit').heavy === true);
    const jump = hitSetup(); jump.a.v.z = 2;
    AD.updateActorFeatures(jump.r, jump.a, jump.r.features, AD.STEP);
    check('jumping over the zombie is not a hit', jump.a.v.vx === 40 && jump.z.phase === 'none');
    const mk = ghost => { const s = hitSetup(ghost ? { ghost: true, tally: null, style: null, isPlayer: false } : {}); s.r.muteEvents = ghost; AD.updateActorFeatures(s.r, s.a, s.r.features, AD.STEP); return s; };
    const p = mk(false), g = mk(true);
    check('ghost and player get identical physics, the ghost makes no events', JSON.stringify(p.a.v) === JSON.stringify(g.a.v) && p.z.phase === g.z.phase && g.r.events.length === 0);
    const lying = hitSetup(); AD.updateActorFeatures(lying.r, lying.a, lying.r.features, AD.STEP);
    lying.a.v.vx = 40; lying.a.v.x = lying.z.x; lying.a.v.y = lying.z.y; lying.r.events.length = 0;
    AD.updateActorFeatures(lying.r, lying.a, lying.r.features, AD.STEP);
    check('a flung zombie cannot be hit again in flight', !lying.r.events.some(e => e.type === 'zombie_hit') && lying.a.v.vx === 40);
    for (const [name, speed, ghost] of [['parked', 0, false], ['crawling at 4 m/s', 4, false], ['ghost parked', 0, true]]) {
        const slow = hitSetup(ghost ? { ghost: true, tally: null, style: null, isPlayer: false } : {}, speed);
        slow.r.muteEvents = ghost;
        AD.updateActorFeatures(slow.r, slow.a, slow.r.features, AD.STEP);
        check('a ' + name + ' car does not fling the zombie: no hit, no brake, no points', slow.z.phase === 'none' && slow.a.v.vx === speed && !slow.r.events.some(e => e.type === 'zombie_hit') && (ghost || (slow.a.tally.zombieHits === 0 && slow.a.style.banked === 0)));
    }
    const brisk = hitSetup({}, 6); AD.updateActorFeatures(brisk.r, brisk.a, brisk.r.features, AD.STEP);
    check('a car closing in at 6 m/s does fling it', brisk.z.phase === 'flying');
    const far = hitSetup(); far.a.v.x += 20;
    AD.updateActorFeatures(far.r, far.a, far.r.features, AD.STEP);
    check('passing at a distance is no hit', far.a.v.vx === 40);
    const off = race(authored[1], { zombie: false }), off2 = race(authored[1], { animals: false }), on = race(authored[1], { animals: false, zombie: true });
    check('rules.zombie follows rules.animals unless set', off.features.zombies.length === 0 && off2.features.zombies.length === 0 && on.features.zombies.length === 1);
}

/* groans */
{
    const r = race(authored[1]), z = r.features.zombies[0], a = actor(z.x, z.y + 30); r.cars = [a];
    a.v.x = z.x + 30; a.v.y = z.y;
    stepTo(r, a, r.features, 120);
    const times = r.events.filter(e => e.type === 'zombie_groan').map(e => e.t);
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    check('a groan comes every 6 to 9 s while the player is within 80 m', times.length >= 12 && gaps.every(gap => gap >= 6 - 1e-6 && gap <= 9 + 0.05), times.length + ' groans, gaps ' + gaps.map(g => g.toFixed(1)).join(' '));
    const again = race(authored[1]), a2 = actor(z.x + 30, z.y); again.cars = [a2];
    stepTo(again, a2, again.features, 120);
    check('the groan schedule is deterministic', JSON.stringify(times) === JSON.stringify(again.events.filter(e => e.type === 'zombie_groan').map(e => e.t)));
    const distant = race(authored[1]), a3 = actor(z.x + 200, z.y); distant.cars = [a3];
    stepTo(distant, a3, distant.features, 60);
    check('no groans while the player is farther than 80 m', !distant.events.some(e => e.type === 'zombie_groan'));
}

/* AI lane bias */
{
    const track = authored[1], r = race(track), z = r.features.zombies[0];
    r.time = 5; AD.updateFeatures(r, r.features, AD.STEP);
    const car = { v: AD.createVehicle(0, 0, 0, AD.carIndex('vektor')), ai: { targetSpeed: 40 } }; car.v.vx = 40;
    const at = ds => ({ s: z.s - ds, offset: z.lat - 0.5 * z.side, halfWidth: AD.pointAt(track, z.s).halfWidth });
    const none = race(track, { zombie: false }); none.time = 5; AD.updateFeatures(none, none.features, AD.STEP);
    const bias = (rr, s) => AD.featureLaneBias(rr, car, s);
    const near = bias(r, at(40)) - bias(none, at(40)), far = bias(r, at(200)) - bias(none, at(200)), clear = bias(r, Object.assign(at(40), { offset: -z.lat })) - bias(none, Object.assign(at(40), { offset: -z.lat }));
    check('the AI steers away from a zombie 15-70 m ahead on its half, and ignores it otherwise', Math.abs(near) > 2 && Math.sign(near) === -z.side && far === 0 && clear === 0, [near, far, clear].join(' / '));
}

if (failures.length) { console.log('\n' + failures.length + ' check(s) failed:'); failures.forEach(f => console.log(' - ' + f)); process.exit(1); }
console.log('\nAll zombie checks passed.');
