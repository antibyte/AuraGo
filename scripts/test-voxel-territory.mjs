import { checkFeedback } from './test-voxel-territory-feedback.mjs';
import { completeRevive, checkFieldwork } from './test-voxel-territory-fieldwork.mjs';
import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import {
    createMatch,
    step,
    snapshot,
    giveOrder,
    ability,
    move,
    fire,
} from '../ui/js/desktop/apps/voxel-territory/match.js';
import { field, nearest, rebuild, clear, floorAt, trace } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { routesFor } from '../ui/js/desktop/apps/voxel-territory/depot.js';
import { sites, rank, wrap, teamSizes } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { readFileSync } from 'node:fs';
import { checkFrostpass } from './test-voxel-territory-frostpass.mjs';
import { checkTeamplay, protectedSpot } from './test-voxel-territory-teamplay.mjs';
import { newsreelCamera } from '../ui/js/desktop/apps/voxel-territory/newsreel.js';
import { filmShot, programme, runningTime } from '../ui/js/desktop/apps/voxel-territory/briefing.js';

function checkNewsreel(world) {
    const move = newsreelCamera();
    let eye, angles;
    const camera = {
        fov: 55, aspect: 1.6,
        position: { set(...xyz) { eye = xyz; } },
        rotation: { set(x, y, z) { angles = [x, y, z]; } },
    };
    const draw = (reduced = false) => move(camera, world.index, 0.1, reduced, 1440);
    draw();
    const first = eye, opening = angles;
    let travel = 0;
    for (let frame = 0; frame < 580; frame++) {
        const previous = eye;
        draw();
        const [x, y, z] = eye;
        assert.ok(angles.every(Number.isFinite));
        assert.ok(clear(world, x, z, y - 0.5, 0.5, 1), 'blocked aerial view on ' + sites[world.index].name);
        const distance = Math.hypot(...eye.map((value, i) => value - previous[i]));
        assert.ok(distance < 0.35, 'camera jump');
        travel += distance;
    }
    assert.ok(travel > 45 && eye.every((v, i) => Math.abs(v - first[i]) < 1e-6));
    draw();
    draw(true);
    draw(true);
    assert.deepEqual(eye, first);
    assert.deepEqual(angles, opening);

    const index = world.index, reel = programme(index, 'objective', 'de');
    for (let shot = 0; shot < 5; shot++) {
        const [start, end] = reel.edits.slice(shot);
        const still = filmShot({ index }, reel, start, true).camera;
        assert.deepEqual(filmShot({ index }, reel, end - 0.01, true).camera, still);
        for (let k = 0; k < 32; k++) {
            const frame = filmShot({ index }, reel, start + (end - start) * k / 32, false);
            assert.equal(frame.shot, shot);
            const { x, y, z, tx, ty, tz } = frame.camera;
            const d = Math.hypot(tx - x, ty - y, tz - z);
            const hit = trace(world, x, y, z, (tx - x) / d, (ty - y) / d, (tz - z) / d, d);
            assert.ok(clear(world, x, z, y - 0.14, 0.13, 0.28) && hit >= 0.3 * d,
                'blocked briefing shot ' + index + '/' + shot + '/' + k);
        }
    }
}

function checkContent() {
    const soundtrack = JSON.parse(readFileSync('assets/voxel-territory/soundtrack.json', 'utf8'));
    const seen = new Set();
    for (const index of sites.keys()) {
        for (const [mode, id] of [['objective', index], ['survival', 7], ['panzerfaust', 8]]) {
            const first = programme(index, mode, 'de-DE').bit;
            assert.ok(!seen.has(first) && first > 0 && (first & (first - 1)) === 0);
            seen.add(first);
            if (id === index) assert.equal(programme(index, 'stopwatch', 'en').bit, first);
            for (const lang of ['de', 'en']) {
                const reel = programme(index, mode, lang);
                assert.equal(reel.voice, 'briefing/' + lang + '-' + id);
                assert.equal(reel.bit, first);
                assert.ok(reel.edits.every((t, i, cuts) => !i || t > cuts[i - 1]));
                const end = reel.lead + soundtrack[reel.voice].duration_seconds / reel.rate;
                assert.ok(end > reel.edits.at(-2) && end < runningTime - 0.65);
            }
        }
    }
    const locales = 'cs da de el en es fr hi it ja nl no pl pt sv zh'.split(' ');
    const data = locales.map((lang) => {
        const source = readFileSync('ui/lang/desktop/' + lang + '.json', 'utf8');
        const names = [...source.matchAll(/^\s*"(voxel_territory\.[^"]+)"\s*:/gm)].map((m) => m[1]);
        assert.equal(new Set(names).size, names.length, 'duplicate game translation in ' + lang);
        return JSON.parse(source);
    });
    const keys = (o) =>
        Object.keys(o)
            .filter((k) => k.startsWith('voxel_territory.'))
            .sort();
    const base = keys(data[4]);
    assert.ok(base.length >= 100);
    for (const dict of data) {
        assert.deepEqual(keys(dict), base);
        assert.equal(dict['desktop.app_voxel_territory'], 'Voxel Territory');
        assert.match(dict['voxel_territory.panzerfaustInfo'], /\{players\}/);
        for (const k of base) assert.ok(dict[k].trim(), k);
    }
    const kit = JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json'));
    for (const part of Object.values(kit.parts)) {
        assert.equal(part.length % 8, 0);
        for (let i = 0; i < part.length; i += 8) {
            assert.ok(part[i + 5] > 0 && part[i + 6] > 0 && part[i + 7] < 16);
        }
    }
    assert.deepEqual([0, 19, 20, 49, 50, 89, 90, 139, 140].map(rank), [0, 0, 1, 1, 2, 2, 3, 3, 4]);
}
function checkControls() {
    const g = createMatch({ index: 0, team: 0, role: 1, seed: 3 });
    const p = g.actors[0];
    step(g, { prone: true });
    assert.equal(p.height, 0.68);
    step(g, { prone: true, duck: true });
    assert.equal(p.height, 1.18);
    step(g, { jump: true });
    assert.ok(p.y > 0);
    const mate = g.actors[1];
    p.y = 0;
    p.x = -56;
    p.z = 0;
    p.yaw = 0;
    Object.assign(mate, { x: -55, y: 0, z: 0, shield: 0 });
    const full = mate.hp;
    g.friendly = false;
    fire(g, p);
    assert.equal(mate.hp, full);
    p.next = 0;
    g.friendly = true;
    fire(g, p);
    assert.ok(mate.hp < full);
    Object.assign(p, { hp: 0, down: 0, respawn: g.time });
    g.role = 4;
    step(g, {});
    assert.equal(p.role, 4);
    assert.ok(p.hp > 0);
    g.tick = g.duration * 120 - 1;
    step(g, {});
    assert.equal(g.winner, 1);
    const tick = g.tick;
    step(g, {});
    assert.equal(g.tick, tick);
}
function checkRoads(g) {
    const w = g.world,
        p = g.actors[g.player];
    for (const l of w.ladders) {
        assert.ok(clear(w, l.x, l.z));
        Object.assign(p, { x: l.x, z: l.z, y: 0 });
        for (let i = 0; i < 120; i++) move(g, p, 0, 0, 1 / 120, 1);
        assert.ok(Math.abs(p.y - 1.55) < 0.001, 'one second of climbing');
        // Include the step over the lip before releasing the ladder.
        for (let i = 0; i < 150 && p.climbing; i++) move(g, p, 0, 0, 1 / 120, 1);
        assert.equal(p.y, 3.2);
        assert.ok(!p.climbing);
        assert.ok(clear(w, p.x, p.z, p.y));
    }
    for (const [,,,path] of w.site.route) for (let i = 1; i < path?.length; i++) {
        const [x, z] = path[i - 1],
            [u, v] = path[i];
        const yaw = Math.atan2(v - z, u - x);
        for (let j = 0; j <= 120; j++) {
            const px = x + ((u - x) * j) / 120, pz = z + ((v - z) * j) / 120;
            if (!w.pass) assert.ok(clear(w, px, pz, 0, 0.98), 'blocked transport route at ' + w.site.name);
            else for (let k = -8; k <= 8; k++) {
                const tx = px - Math.sin(yaw) * k * 0.22, tz = pz + Math.cos(yaw) * k * 0.22;
                assert.ok(clear(w, tx, tz, floorAt(w, tx, tz, 0, true), 0.12, 2.5), 'tank blocked at ' + [tx, tz]);
            }
        }
    }
}
function replay(index, fps) {
    const m = createMatch({ index, seed: 3 });
    for (let frame = 1; frame <= 5 * fps; frame++) {
        const target = Math.floor((frame * 120) / fps);
        while (m.tick < target)
            step(m, { up: true, lookX: 0.01, jump: m.tick === 90, shoot: m.tick > 350 && m.tick < 380 });
    }
    return snapshot(m);
}
// Measure simulation poses, independently of display interpolation. Count
// only repeated reversals on consecutive 30 Hz updates of the same bot.
function motionProbe(game) {
    const tracks = game.actors.map(() => ({}));
    const stats = {
        samples: 0, repeated: 0, longestClimb: 0, shots: 0, covered: 0, proneShots: 0, paired: 0, inTrio: 0,
        diversions: 0, flanked: 0, supported: 0, viaTunnel: 0, tunnelTrips: 0,
    };
    function sample() {
        for (let id = game.tick % 4; id < game.actors.length; id += 4) {
            const a = game.actors[id],
                t = tracks[id];
            const op = game.flanks?.[a.team];
            if (a.hp && op?.runner === id) {
                if (op !== t.flank) {
                    t.flank = op;
                    t.arrived = t.screen = t.below = false;
                    stats.diversions++;
                }
                const support = game.actors[op.support];
                if (support?.hp && support.lastShot > game.time - 1 / 30 && support.plan?.hide && a.speed > 1)
                    t.screen = true;
                if (op.tunnel && a.y < -4) t.below = true;
                if (!t.arrived && a.plan?.kind === 'flank' && a.plan.settled) {
                    assert.ok((a.x - op.focus.x) * op.dx + (a.z - op.focus.z) * op.dz > 1.8);
                    t.arrived = true;
                    stats.flanked++;
                    if (t.screen) stats.supported++;
                    if (t.below) stats.viaTunnel++;
                }
                if (op.tunnel && a.passageTrip?.length === 4) t.sent = a.life;
            }
            if (a.lastShot === game.time) {
                stats.shots++;
                if (protectedSpot(game.world, a)) stats.covered++;
                if (a.prone) stats.proneShots++;
            }
            if (a.hp && a.prone) {
                assert.equal(a.speed, 0, 'sliding sentry');
                for (let peer = a.team * game.teamSize; peer < (a.team + 1) * game.teamSize; peer++)
                    if (peer !== id && game.actors[peer].hp) assert.ok(!game.actors[peer].prone, 'two prone sentries');
            }
            if (a.hp && a.pair?.lead === id && a.speed > 1 && a.plan?.kind === 'advance') {
                let active = 0, waiting = false;
                for (const member of a.pair.ids) {
                    const b = game.actors[member];
                    if (!b.hp || b.pair !== a.pair) continue;
                    active++;
                    if (b.plan?.kind === 'hold' && b.speed < 0.1) waiting = true;
                }
                if (waiting) {
                    stats.paired++;
                    if (active === 3) stats.inTrio++;
                }
            }
            if (a.hp && t.life === a.life) {
                const dx = a.x - t.x,
                    dz = a.z - t.z,
                    speed = Math.hypot(dx, dz);
                const yaw = wrap(a.yaw - t.yaw);
                const reverse = speed > 0.012 && t.speed > 0.012 && dx * t.dx + dz * t.dz < -0.6 * speed * t.speed;
                t.moves = reverse ? t.moves + 1 : 0;
                t.turns = yaw * t.turn < -0.0015 ? t.turns + 1 : 0;
                stats.samples++;
                if (t.moves >= 3 || t.turns >= 3) stats.repeated++;
                t.dx = dx;
                t.dz = dz;
                t.speed = speed;
                t.turn = yaw;
            } else {
                t.speed = t.turn = t.moves = t.turns = t.climbing = 0;
            }
            if (a.hp && a.y < -4 && Math.abs(a.x) > 23) {
                if (t.entered && t.entered !== Math.sign(a.x)) {
                    stats.crossed = true;
                    if (t.sent === a.life) stats.tunnelTrips++;
                    t.sent = null;
                }
                t.entered = Math.sign(a.x);
            } else if (!a.hp || a.y >= 0) {
                t.entered = 0;
                if (!a.hp || !a.passageTrip) t.sent = null;
            }
            t.climbing = a.climbing && a.hp ? t.climbing + 1 : 0;
            stats.longestClimb = Math.max(stats.longestClimb, t.climbing);
            t.life = a.hp ? a.life : null;
            t.x = a.x;
            t.z = a.z;
            t.yaw = a.yaw;
        }
    }
    return { stats, sample };
}
function run(index, seed, teamSize) {
    const game = createMatch({ index, seed, teamSize, botsOnly: true, team: seed % 2 });
    const used = new Set();
    const motion = motionProbe(game);
    let disabled = false, stops = 0, repairs = 0;
    while (game.winner === -1) {
        step(game);
        if (game.objective.tank && !!game.objective.broken !== disabled) {
            disabled = !disabled;
            if (disabled) stops++;
            else repairs++;
        }
        motion.sample();
        if (game.tick % 120 === 0 || game.winner !== -1) {
            for (const e of game.events) {
                if (e.type === 'shot') used.add(e.slot === 2 ? 'pistol' : 'primary');
                if (e.type === 'swing' && e.hit) used.add('knife');
                if (e.type === 'uniform') used.add(e.code);
                if (e.type === 'skill' && e.code === 'mine') used.add('placed');
                if (e.type === 'skill' && e.code === 'spot') used.add('marked');
                if (e.type === 'blast' || e.type === 'skill' && e.code === 'smoke') used.add(e.code);
            }
            game.events.length = 0;
        }
    }
    return {
        motion: motion.stats,
        stops, repairs,
        used: [...used],
        winner: game.winner,
        time: Math.round(game.time),
        stage: game.stage,
        progress: +game.progress.toFixed(2),
        revives: game.revived,
        score: game.score,
        attack: game.winner === game.attack,
    };
}
if (!isMainThread) {
    for (const [index, seed, teamSize] of workerData) parentPort.postMessage([index, run(index, seed, teamSize)]);
} else {
    const { checkPhysics } = await import('./test-voxel-territory-physics.mjs');
    checkPhysics();
    const { checkIntegrity } = await import('./test-voxel-territory-integrity.mjs');
    checkIntegrity();
    const { checkRendering } = await import('./test-voxel-territory-rendering.mjs');
    await checkRendering();
    const { checkFixtures } = await import('./test-voxel-territory-fixtures.mjs');
    await checkFixtures();
    const { checkPresentation } = await import('./test-voxel-territory-presentation.mjs');
    await checkPresentation();
    const { checkTeamRules } = await import('./test-voxel-territory-rules.mjs');
    checkTeamRules();
    const { checkStationsAndSpeech } = await import('./test-voxel-territory-stations.mjs');
    checkStationsAndSpeech();
    checkFieldwork();
    const { checkEngagements } = await import('./test-voxel-territory-engagements.mjs');
    checkEngagements();
    const { checkSpecialists } = await import('./test-voxel-territory-specialists.mjs');
    checkSpecialists();
    checkTeamplay();
    checkFrostpass();
    checkContent();
    checkControls();
    checkFeedback();
    const { checkAudit } = await import('./test-voxel-territory-audit.mjs');
    await checkAudit();
    const { checkRays } = await import('./test-voxel-territory-rays.mjs');
    checkRays();
    for (let index = 0; index < sites.length; index++) {
        const g = createMatch({ index });
        const w = g.world;
        checkNewsreel(w);
        assert.equal(g.actors.length, 16);
        assert.equal(g.actors.filter((a) => a.human).length, 1);
        assert.ok(!clear(w, ...sites[index].gate));
        for (let stage = 0; stage < 3; stage++) {
            if (stage === 2) {
                w.open = true;
                rebuild(w);
            }
            const [x, z, , ,] = sites[index].route[stage];
            for (const a of g.actors) {
                const costs = field(routesFor(g, a), { x, z });
                assert.ok(costs[nearest(w, a.x, a.z)], 'unreachable spawn ' + index + '/' + stage);
            }
            assert.ok(clear(w, x, z, w.pass ? floorAt(w, x, z, 0, true) : 0), 'blocked goal ' + index + '/' + stage);
        }
        giveOrder(g, 'medic');
        assert.equal(g.order.ids.length, 1);
        const medic = g.actors[g.order.ids[0]],
            p = g.actors[g.player];
        medic.x = p.x;
        medic.z = p.z;
        p.hp = 0;
        p.down = 8;
        assert.ok(ability(g, medic) && !p.hp);
        assert.ok(completeRevive(g, medic) && p.hp > 0);
        assert.ok(clear(w, ...sites[index].gate));
        checkRoads(g);
        const baseline = replay(index, 60);
        for (const hz of [30, 144]) assert.deepEqual(replay(index, hz), baseline);
    }
    const rounds = Number(process.argv[2] || 1);
    assert.ok(Number.isInteger(rounds) && rounds > 0);
    const teamSize = Number(process.argv[3] || 8);
    assert.ok(teamSizes.includes(teamSize), 'team size must be 8 or 16');
    console.log('Self-play', teamSize, 'vs', teamSize);
    const jobs = Array.from({ length: sites.length * rounds }, (_, i) =>
        [i % sites.length, 1000 + Math.floor(i / sites.length), teamSize]);
    const threads = Math.min(jobs.length, Math.max(1, Math.min(10, availableParallelism() - 2)));
    const results = sites.map(() => []);
    let completed = 0;
    await Promise.all(
        Array.from(
            { length: threads },
            (_, j) =>
                new Promise((resolve, reject) => {
                    const worker = new Worker(new URL(import.meta.url), {
                        workerData: jobs.filter((_, k) => k % threads === j),
                    });
                    worker.on('message', ([i, s]) => {
                        results[i].push(s);
                        if (rounds >= 100 && ++completed % 60 === 0) {
                            const wins = results.map(r => r.filter(x => x.attack).length + '/' + r.length);
                            console.log('Matches', completed, 'attack wins by site', wins.join(' '));
                        }
                        if (rounds === 1) console.log(i, s);
                    });
                    worker.on('error', reject);
                    worker.on('exit', (code) => (code ? reject(Error('worker ' + code)) : resolve()));
                }),
        ),
    );
    if (rounds >= 100) {
        const games = results.flat();
        const total = (key) => games.reduce((sum, r) => sum + r.motion[key], 0);
        console.log('Bot teamwork', {
            shots: total('shots'),
            covered: total('covered'),
            proneShots: total('proneShots'),
            secondsMovingWithStationaryPartner: Math.round(total('paired') / 30),
            secondsMovingInTrioWithStationaryPartner: Math.round(total('inTrio') / 30),
            assignedFlanks: total('diversions'),
            reachedFarSide: total('flanked'),
            withCoveringFire: total('supported'),
            viaTunnel: total('viaTunnel'),
        });
        assert.ok(total('covered') > total('shots') / 2, 'most attacks should be within a step of solid cover');
        console.log('Bot movement at 30 Hz', {
            samples: games.reduce((n, r) => n + r.motion.samples, 0),
            repeated: games.reduce((n, r) => n + r.motion.repeated, 0),
            longestClimb: Math.max(...games.map(r => r.motion.longestClimb)) / 30,
        });
        const equipment = ['primary', 'pistol', 'grenade', 'launcher', 'mine', 'bomb', 'support', 'smoke', 'satchel', 'mortar', 'knife', 'disguise', 'exposed', 'placed', 'marked'];
        const counts = Object.fromEntries(equipment.map(key => [key, games.filter(g => g.used.includes(key)).length]));
        console.log('Bot matches with each item', counts);
        for (const key of equipment) assert.ok(counts[key], 'unused in self-play: ' + key);
    }
    for (let i = 0; i < sites.length; i++) {
        const r = results[i],
            wins = r.filter((x) => x.attack).length;
        console.log(
            sites[i].name,
            'attack wins',
            wins + '/' + rounds,
            'mean seconds',
            Math.round(r.reduce((a, x) => a + x.time, 0) / r.length),
            'stages',
            [0, 1, 2].map((n) => r.filter((x) => x.stage === n).length),
        );
        if (rounds >= 100 && sites[i].depot) {
            const stops = r.reduce((n, game) => n + game.stops, 0);
            const repairs = r.reduce((n, game) => n + game.repairs, 0);
            console.log(sites[i].name, { stops, repairs, breaches: r.filter(game => game.stage === 2).length });
            assert.ok(stops && repairs && stops >= repairs, 'bots did not disable and repair the tank');
        }
        if (rounds >= 100 && (i === 0 || i === 4)) {
            const crossings = r.filter((x) => x.motion.crossed).length;
            console.log(sites[i].name, 'matches with bot tunnel crossings', crossings);
            const trips = r.reduce((n, x) => n + x.motion.tunnelTrips, 0);
            console.log(sites[i].name, 'tunnel crossings assigned on contact', trips);
            assert.ok(trips, 'no dynamic tunnel route at ' + sites[i].name);
            assert.ok(crossings, 'no bot traversed the tunnel in self-play');
        }
        if (rounds >= 100) {
            assert.ok(r.some(game => game.motion.supported), 'no supported flank at ' + sites[i].name);
            assert.ok(r.every(game => game.motion.paired), 'missing coordinated movement at ' + sites[i].name);
            assert.ok(r.some(game => game.motion.inTrio), 'no observed three-bot movement at ' + sites[i].name);
            assert.ok(r.some(game => game.motion.proneShots), 'no sentry engagement at ' + sites[i].name);
        }
        assert.equal(r.length, rounds);
        if (rounds >= 100 && (wins / rounds < 0.35 || wins / rounds > 0.65)) {
            console.error('Attack win rate outside target: ' + sites[i].name);
            process.exitCode = 1;
        }
    }
}
