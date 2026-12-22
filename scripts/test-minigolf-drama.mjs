// Cup drama (minigolf-drama.js): when it triggers, how long it lasts, and that slowing the time handed to
// the physics leaves the shot exactly as it was.
//   node scripts/test-minigolf-drama.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DRAMA_MAX, SLOW_SCALE, createDrama, cupBound, speedAfter } from '../ui/js/desktop/apps/minigolf-drama.js';
import { createPhysics, rollDistance } from '../ui/js/desktop/apps/minigolf-physics.js';
import { loadCourses } from './lib/minigolf-routes.mjs';

const cup = [0, 0, 0], at = (x, z = 0) => [x, .16, z];
const rolling = (x, vx, z = 0) => ({ position: at(x, z), velocity: [vx, 0, 0], moving: true });

assert.equal(speedAfter(3, 0), speedAfter(3, 0));
assert.ok(speedAfter(3, 1) < 3 && speedAfter(3, 1) > 1.5, 'the ball slows down on the way');
assert.equal(speedAfter(1, rollDistance(1) + .1), 0, 'a ball that stops short has no speed left');

assert.ok(cupBound(at(-1.2), [2.2, 0, 0], cup), 'a catchable putt at the cup');
assert.ok(cupBound(at(-1.2, .4), [2.2, 0, 0], cup), 'a putt at the rim');
assert.ok(!cupBound(at(-1.2), [9, 0, 0], cup), 'a fast ball flies over');
assert.ok(!cupBound(at(-1.2, .8), [2.2, 0, 0], cup), 'wide of the cup');
assert.ok(!cupBound(at(-1.2), [-2, 0, 0], cup), 'rolling away');
assert.ok(!cupBound(at(-1.2), [.5, 0, 0], cup), 'stops far short');
assert.ok(!cupBound(at(-4), [3.5, 0, 0], cup), 'too far away yet');

const FRAME = 1 / 60;
// A ball that never reaches the cup: the effect still ends within DRAMA_MAX real seconds, once per shot.
{
    const drama = createDrama();
    drama.begin({ from: at(-5), cup });
    let seconds = 0, starts = 0, slowest = 1;
    for (let i = 0; i < 600; i++) {
        const state = drama.update(FRAME, rolling(-1.2, 2), cup);
        if (state.started) starts++;
        if (state.active) seconds += FRAME;
        slowest = Math.min(slowest, state.scale);
    }
    assert.equal(starts, 1, 'once per shot');
    assert.ok(seconds <= DRAMA_MAX, `at most ${DRAMA_MAX} s including the ease-out, was ${seconds}`);
    assert.ok(Math.abs(slowest - SLOW_SCALE) < .01, 'time eases down to the slow scale');
    assert.equal(drama.update(FRAME, rolling(-1.2, 2), cup).scale, 1, 'and back to real time');
}
// A miss ends it as soon as the ball has passed.
{
    const drama = createDrama();
    drama.begin({ from: at(-5), cup });
    drama.update(FRAME, rolling(-1.2, 2.2), cup);
    assert.equal(drama.update(FRAME, rolling(.9, 1.5), cup).active, false);
}
// The close-up outlasts the slow motion until a ball on its way has dropped, and lets go of one that stops.
{
    const drama = createDrama();
    drama.begin({ from: at(-5), cup });
    let state;
    for (let i = 0; i < 200; i++) state = drama.update(FRAME, rolling(-.6, 1), cup);
    assert.equal(state.active, false);
    assert.equal(state.blend, 1, 'still close');
    drama.finish(true);
    assert.equal(drama.update(FRAME, { ...rolling(0, 0), moving: false }, cup).blend, 1, 'stays for the drop');
    for (let i = 0; i < 60; i++) state = drama.update(FRAME, { ...rolling(0, 0), moving: false }, cup);
    assert.equal(state.blend, 0);
    drama.begin({ from: at(-5), cup });
    for (let i = 0; i < 200; i++) drama.update(FRAME, rolling(-.6, 1), cup);
    drama.finish(false);
    assert.equal(drama.update(FRAME, { ...rolling(-.5, 0), moving: false }, cup).blend, 0, 'a ball that stopped short');
}
// Tap-ins, reduced motion and a shot that was never begun stay in real time.
for (const setup of [{ from: at(-.8), cup }, { from: at(-5), cup, reduced: true }, null]) {
    const drama = createDrama();
    if (setup) drama.begin(setup);
    assert.equal(drama.update(FRAME, rolling(-.7, 1.6), cup).scale, 1);
}
// The flag stick is reported once per shot, also without slow motion.
{
    const drama = createDrama();
    drama.begin({ from: at(-.8), cup });
    assert.equal(drama.update(FRAME, rolling(-.05, 3), cup).flag, true);
    assert.equal(drama.update(FRAME, rolling(.02, 3), cup).flag, false);
}

// The same shot with and without the drama time scaling ends bit for bit the same.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { courses } = await loadCourses(path.join(root, 'ui/3d/minigolf'));

async function play(course, shot, slow) {
    const events = [], drama = createDrama();
    const physics = await createPhysics(course, { onEvent: event => events.push(event) });
    try {
        assert.ok(physics.shoot([Math.sin(shot.angle), Math.cos(shot.angle)], shot.power));
        drama.begin({ from: course.tee, cup: course.cup });
        let snapshot = physics.getSnapshot(), frames = 0, slowed = 0;
        const done = () => events.find(event => ['rest', 'cup', 'water', 'out'].includes(event.type));
        while (!done() && frames < 6000) {
            const scale = slow ? drama.update(FRAME, snapshot, course.cup, course.cupRadius).scale : 1;
            if (scale < .99) slowed++;
            // Slow runs also wait for the putter like the game does.
            snapshot = physics.step(slow && frames < 7 ? 0 : FRAME * scale);
            frames++;
        }
        const end = done();
        assert.ok(end, 'the shot ends');
        return { result: { type: end.type, position: end.position, time: snapshot.time, events: events.length }, frames, slowed };
    } finally { physics.dispose(); }
}

let slowShots = 0;
for (const [id, shot] of [
    ['pirate-01', { angle: 1.570796, power: .55 }],
    ['moon-13', { angle: 1.5707963267948966, power: .45 }],
    ['volcano-19', { angle: 1.5707963267948966, power: 1 }],
    ['temple-07', { angle: 1.5707963267948966, power: .85 }]
]) {
    const course = courses.find(item => item.id === id);
    const plain = await play(course, shot, false), slow = await play(course, shot, true);
    assert.deepEqual(slow.result, plain.result, `${id}: slow motion must not change the shot`);
    if (slow.slowed) slowShots++;
    console.log(`${id}: ${plain.result.type} after ${plain.frames} frames, with drama ${slow.frames} frames (${slow.slowed} slowed), identical`);
}
assert.ok(slowShots > 0, 'at least one recorded shot shows the slow motion');
console.log('minigolf drama: all checks passed');
