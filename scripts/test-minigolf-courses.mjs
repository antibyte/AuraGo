// Plays every AuraGolf course (manifest v2) against the real Rapier physics, with the collision meshes read from the
// course GLBs.
//
//   node scripts/test-minigolf-courses.mjs
//
// Environment:
//   AURAGO_MINIGOLF_DIR=<dir>      asset folder with manifest.json and the course GLBs (default ui/3d/minigolf)
//   AURAGO_MINIGOLF_PARTIAL=1      accept a subset of the courses (staging builds); a course without a recorded
//                                  route is then skipped with a note instead of failing
//   AURAGO_MINIGOLF_COURSE=<id>    only this course (id, number or <world>-<NN>)
//   AURAGO_MINIGOLF_SEARCH=1       search every route anew (slow) and print it as a ROUTES line
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { colliderDigest } from '../ui/js/desktop/apps/minigolf-collision.js';
import { createPhysics, strengthToPower } from '../ui/js/desktop/apps/minigolf-physics.js';
import { findRoute, loadCourses, replayRoute, runShot, timedRoute } from './lib/minigolf-routes.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.resolve(root, process.env.AURAGO_MINIGOLF_DIR || 'ui/3d/minigolf');
const partial = process.env.AURAGO_MINIGOLF_PARTIAL === '1';
const search = process.env.AURAGO_MINIGOLF_SEARCH === '1';
const only = process.env.AURAGO_MINIGOLF_COURSE || '';

const WORLDS = [['pirate', 1], ['temple', 7], ['moon', 13], ['volcano', 19], ['frost', 25], ['mars', 31]];
const COURSE_COUNT = 36;
const idOf = number => `${WORLDS.filter(([, first]) => number >= first).pop()[0]}-${String(number).padStart(2, '0')}`;
const EXPECTED_IDS = Array.from({ length: COURSE_COUNT }, (_, i) => idOf(i + 1));
const FRAME = 1 / 60;

const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) <= 1e-5, `${message}: ${actual} vs ${expected}`);

// Recorded playable routes (one shot list per course; `wait` seconds of obstacle time before a shot). The shots of a
// route end resting (`rest`) except the last, which ends in the cup. A route needs at most par + 1 shots.
// `AURAGO_MINIGOLF_SEARCH=1` searches new ones against the exported geometry.
const ROUTES = {
    'pirate-01': [{"angle":1.570796,"power":0.55}],
    'pirate-02': [{"angle":1.10929,"power":1},{"angle":-1.180712,"power":0.15}],
    'pirate-03': [{"angle":0.523599,"power":1},{"angle":2.48157,"power":0.45}],
    'pirate-04': [{"angle":2.515388,"power":0.35},{"angle":0.992245,"power":0.15}],
    'pirate-05': [{"angle":2.20372,"power":1},{"angle":0.602041,"power":0.925,"wait":1.158333}],
    'pirate-06': [{"angle":2.617994,"power":1},{"angle":0.957123,"power":1}],
    'temple-07': [{"angle":1.5707963267948966,"power":0.85},{"angle":-1.6137465162646119,"power":0.15}],
    'temple-08': [{"angle":2.1650068427144227,"power":0.75},{"angle":-1.2897519591388917,"power":0.15}],
    'temple-09': [{"angle":-1.7540405989103272,"power":1},{"angle":-1.2026723566539541,"power":0.15}],
    'temple-10': [{"angle":1.832595714594046,"power":1},{"angle":-2.596476703040247,"power":0.15}],
    'temple-11': [{"angle":1.2109371888779847,"power":0.85},{"angle":1.1050123847470181,"power":0.15}],
    'temple-12': [{"angle":1.6929693744344996,"power":1},{"angle":2.4251973732384804,"power":0.15}],
    'moon-13': [{"angle":1.5707963267948966,"power":0.45}],
    'moon-14': [{"angle":1.3089969389957472,"power":1},{"angle":0.0774711556497309,"power":0.25}],
    'moon-15': [{"angle":1.7957476935963579,"power":0.65},{"angle":3.46623861525252,"power":0.25}],
    'moon-16': [{"angle":1.8910303584447268,"power":0.45},{"angle":2.6849503186969588,"power":1}],
    'moon-17': [{"angle":1.3608005039387798,"power":1},{"angle":2.0760866852859885,"power":0.85},{"angle":-1.5593871692981225,"power":0.15}],
    'moon-18': [{"angle":1.312723602389293,"power":1},{"angle":2.071097003039387,"power":0.45}],
    // The volcano routes of the loop courses (21, 24) ride the loop: the boost pad carries the ball over the top.
    'volcano-19': [{"angle":1.5707963267948966,"power":1},{"angle":-0.8019011363851207,"power":0.15}],
    'volcano-20': [{"angle":1.6951921129712477,"power":0.85},{"angle":-2.4755961448824975,"power":0.15}],
    'volcano-21': [{"angle":1.684242728174528,"power":0.75},{"angle":0.9830925769596247,"power":0.45}],
    'volcano-22': [{"angle":1.8889746789145438,"power":0.925},{"angle":-1.3049000475089412,"power":0.15}],
    'volcano-23': [{"angle":1.5707963267948966,"power":0.55},{"angle":-2.7916274046487,"power":0.15}],
    'volcano-24': [{"angle":1.5533430342749535,"power":0.55},{"angle":-0.01521176169655003,"power":1}],
    // The frost routes: course 29 rides the loop (the boost pad carries the ball over the apex), courses 25, 28 and 30
    // jump their ice channels; none of them needs the teleporter of course 30.
    'frost-25': [{"angle":1.5707963267948966,"power":0.65},{"angle":-0.15683909736145207,"power":0.85}],
    'frost-26': [{"angle":1.6929693744344996,"power":1},{"angle":-0.3193593926800889,"power":1}],
    'frost-27': [{"angle":1.6929693744344996,"power":0.85},{"angle":2.9447963473421614,"power":0.45}],
    'frost-28': [{"angle":1.2868591863395238,"power":0.85},{"angle":-0.2844757185088193,"power":0.925}],
    'frost-29': [{"angle":1.1726304058771289,"power":0.75},{"angle":0.3389285558269692,"power":0.45}],
    'frost-30': [{"angle":1.6929693744344996,"power":1},{"angle":-1.59793685386688,"power":0.45}],
    // The Mars routes: course 33 rides the twin loops (the boost pads carry the ball over the apex), course 36 uses
    // the teleporter for the last stretch, course 35 waits for the radar arm. No Mars course can be aced in one shot.
    'mars-31': [{"angle":1.059539083693408,"power":0.925},{"angle":-0.16500419030273053,"power":0.15}],
    'mars-32': [{"angle":1.832595714594046,"power":1},{"angle":-3.0696545025621655,"power":0.15}],
    'mars-33': [{"angle":1.3089969389957472,"power":0.925},{"angle":1.4442553905705768,"power":0.65}],
    'mars-34': [{"angle":1.6929693744344996,"power":0.65},{"angle":-0.0656270823150096,"power":0.45}],
    'mars-35': [{"angle":0.9459902652671893,"power":1},{"angle":1.3557421657358528,"power":1,"wait":3.15}],
    'mars-36': [{"angle":1.4873022203852855,"power":0.75},{"angle":0.6662273370229155,"power":1}],
};

// Overshoots across the cup (UI strength 0..1, aimed at the cup) must roll on and rest, never fly off the course: the rim
// corner of the collision cup threw them out (`out`/`water`) before LIP_HOP capped the hop.
const OVERSHOOTS = {
    'moon-13': { from: [13.5, 0.16, 0], strengths: [0.3, 0.34, 0.45, 0.6] },
    'moon-16': { from: [8.65, 0.16, -13.29], strengths: [0.45, 0.6] },
    'pirate-01': { from: [7.7, 0.16, -4.07], strengths: [0.6, 0.8] },
};

const { manifest, courses: all } = await loadCourses(dir);
assert.equal(manifest.version, 2, 'manifest version');

// Course set: every course of every world (six per world) or, with AURAGO_MINIGOLF_PARTIAL=1, any ascending subset.
const ids = all.map(course => course.id);
if (partial) {
    assert.ok(all.length >= 1 && all.length <= COURSE_COUNT, `partial manifest has ${all.length} courses`);
    all.forEach((course, index) => assert.equal(course.id, idOf(course.number), `course ${index + 1}: id`));
    assert.deepEqual(all.map(course => course.number), [...new Set(all.map(course => course.number))].sort((a, b) => a - b), 'course numbers ascend');
} else {
    assert.equal(all.length, COURSE_COUNT, `manifest has ${COURSE_COUNT} courses`);
    assert.deepEqual(ids, EXPECTED_IDS, 'course ids');
    assert.deepEqual(WORLDS.map(([world]) => all.filter(course => course.world === world).length), WORLDS.map(() => 6), 'six courses per world');
}
all.forEach(course => assert.equal(course.world, course.id.split('-')[0], `${course.id}: world`));
const selected = only ? all.filter(course => course.id === only || String(course.number) === only) : all;
assert.ok(selected.length > 0, `no course matches AURAGO_MINIGOLF_COURSE=${only} (${ids.join(', ')})`);

let routed = 0;
const skipped = [];
for (const course of selected) {
    // The collision comes from the GLB and equals the manifest fingerprint.
    assert.ok(course.colliders.some(collider => collider.type === 'mesh' && collider.surface === 'grass'), `${course.id}: grass collision mesh`);
    assert.equal(await colliderDigest(course.colliders), course.collision.digest, `${course.id}: collision digest of the GLB equals the manifest`);

    const events = [];
    const physics = await createPhysics(course, { onEvent: event => events.push(event) });
    try {
        physics.getBall().forEach((value, axis) => close(value, course.tee[axis], `${course.id}: tee position`));
        const initialObstacles = physics.getObstacles();

        // A gentle tee shot along the first metre of the route moves the ball across the grass and stays in play.
        const lead = course.path.find(point => Math.hypot(point[0] - course.tee[0], point[2] - course.tee[2]) >= 1) ?? course.cup;
        const direction = [lead[0] - course.tee[0], lead[2] - course.tee[2]];
        const length = Math.hypot(...direction);
        assert.ok(length > 0, `${course.id}: tee and route differ`);
        assert.equal(physics.shoot([direction[0] / length, direction[1] / length], 0.12), true, `${course.id}: accepts putt`);
        for (let i = 0; i < 6; i++) physics.step(FRAME);
        const position = physics.getBall();
        assert.ok(position.every(Number.isFinite), `${course.id}: finite ball pose`);
        assert.ok(position.every((value, axis) => value >= course.bounds.min[axis] && value <= course.bounds.max[axis]), `${course.id}: ball remains in bounds during tee shot`);
        assert.ok(Math.hypot(position[0] - course.tee[0], position[2] - course.tee[2]) > 0.025, `${course.id}: putt moves across the course mesh`);
        assert.ok(events.some(event => event.type === 'impact' && event.surface === 'grass'), `${course.id}: Rapier ball contacts the exported grass mesh`);
        assert.equal(events.some(event => ['cup', 'water', 'out', 'rest'].includes(event.type)), false, `${course.id}: gentle tee shot remains in play`);

        // Obstacles follow the physics time: a fraction of the cycle that no obstacle period divides evenly.
        const target = Math.max(0.1, (course.cycle || 1) * 0.137);
        while (physics.getSnapshot().time < target) physics.step(FRAME);
        const obstacles = physics.getObstacles();
        assert.equal(obstacles.length, course.obstacles.length, `${course.id}: obstacle list`);
        obstacles.forEach((obstacle, index) => {
            const initial = initialObstacles[index];
            const moved = obstacle.position.some((value, axis) => Math.abs(value - initial.position[axis]) > 1e-4)
                || obstacle.rotation.some((value, axis) => Math.abs(value - initial.rotation[axis]) > 1e-4);
            assert.ok(moved, `${course.id}: obstacle ${obstacle.id} advances with physics time`);
        });

        // The route: every shot ends resting except the last, which ends in the cup; at most par + 1 shots.
        let route = ROUTES[course.id];
        if (search) route = timedRoute(physics, course, findRoute(physics, course, events), events);
        else if (!route && partial) { skipped.push(course.id); continue; }
        assert.ok(route, `${course.id}: ${search ? 'the search finds a playable route to the cup' : 'no recorded route in ROUTES'}`);
        assert.ok(route.length >= 1 && route.length <= 12, `${course.id}: route respects the game's stroke cap`);
        assert.ok(route.length <= course.par + 1, `${course.id}: route needs ${route.length} shots, par ${course.par} allows at most ${course.par + 1}`);
        const replay = replayRoute(physics, course, route, events);
        assert.ok(replay.ok, `${course.id}: shot ${replay.failed ? replay.failed.index + 1 : '?'} should end '${replay.failed?.expected}' but ends '${replay.failed?.got}'`);
        assert.equal(replay.shots, route.length, `${course.id}: every shot of the route is played`);
        routed++;
        const overshoot = OVERSHOOTS[course.id];
        for (const strength of overshoot?.strengths ?? []) {
            const angle = Math.atan2(course.cup[0] - overshoot.from[0], course.cup[2] - overshoot.from[2]);
            const end = runShot(physics, overshoot.from, { angle, power: strengthToPower(strength) }, events);
            assert.ok(end && ['rest', 'cup'].includes(end.type), `${course.id}: overshoot at strength ${strength} should rest or drop but ends '${end?.type ?? null}'`);
        }
        const waits = route.filter(shot => shot.wait).length;
        if (search) console.log(`    '${course.id}': ${JSON.stringify(route)},`);
        console.log(`${course.id}: ${search ? 'found' : 'recorded'} route reaches the cup in ${route.length} shot${route.length === 1 ? '' : 's'} (par ${course.par})${waits ? `, ${waits} wait${waits === 1 ? '' : 's'} for moving parts` : ''}`);
    } finally {
        physics.dispose();
    }
}
if (skipped.length) console.log(`note: no recorded route yet for ${skipped.join(', ')} (partial run, not played)`);
console.log(`minigolf courses: ${selected.length} of ${all.length} manifest courses loaded from the GLB collision, accepted tee shots and ${routed} routes played to the cup${partial ? ' (partial)' : ''}`);
