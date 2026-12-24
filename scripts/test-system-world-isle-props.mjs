// The pure parts of what happens on the four small islands: lamp, fires, column lamps, chest, chimes, bottle, the
// texts of the day, the model levels and the seats (sysworld-isle-state.js, sysworld-isle-view.js).
import assert from 'node:assert/strict';
import {
  MESSAGES, STORIES, LID_SECONDS, LID_ANGLE, CHIME_GAP, BOTTLE_HOLD, dayNumber, messageOfDay, storyFor,
  createLamp, createFire, createColumns, createChest, createChimes, createBottle, nearestFire, lodFor,
} from '../ui/js/desktop/apps/sysworld-isle-state.js';
import { createIsleView, yawPitchQuaternion, SIT_SECONDS } from '../ui/js/desktop/apps/sysworld-isle-view.js';

const run = (seconds, step, dt = .05) => { for (let i = 0, n = Math.round(seconds / dt); i < n; i++) step(dt, i * dt); };

// Lamp: by itself at dusk and dawn, E overrides until the next one, no flapping at the threshold.
const lamp = createLamp();
assert.equal(lamp.step(0), false);
assert.equal(lamp.toggle(), true, 'on by day');
assert.equal(lamp.step(0), true);
assert.equal(lamp.step(.9), true, 'dusk takes over');
assert.equal(lamp.state.override, null);
assert.equal(lamp.toggle(), false, 'off at night');
assert.equal(lamp.step(.35), false, 'hysteresis keeps the night');
assert.equal(lamp.step(.1), false, 'day');
assert.equal(lamp.step(.9), true, 'the next night lights it again');

// Fire: grows, keeps burning on the island, goes out after five minutes away, a return resets the clock.
const fire = createFire();
assert.equal(fire.toggle(), true);
run(2, dt => fire.step(dt, false));
assert.equal(fire.state.level, 1);
run(299, dt => fire.step(dt, true), 1);
assert.equal(fire.state.lit, true);
fire.step(1, false);
run(299, dt => fire.step(dt, true), 1);
assert.equal(fire.state.lit, true, 'coming back starts the five minutes anew');
fire.step(1.5, true);
assert.equal(fire.state.lit, false);
assert.equal(fire.state.level, 0);
fire.light();
run(2, dt => fire.step(dt, false));
assert.equal(fire.toggle(), false);
run(1.3, dt => fire.step(dt, false));
assert.equal(fire.state.level, 0);

// Columns: one after another once the fire burns, all dark again after it is out.
const columns = createColumns(6);
run(1.5, dt => columns.step(dt, true));
assert.equal(Math.max(...columns.levels), 0, 'the fire burns first');
run(1.2, dt => columns.step(dt, true));
assert.ok(columns.levels[0] > 0 && columns.levels[5] === 0);
for (let i = 1; i < 6; i++) assert.ok(columns.levels[i] <= columns.levels[i - 1], 'in order');
run(5, dt => columns.step(dt, true));
assert.ok(columns.levels.every(v => v === 1));
assert.equal(columns.step(.05, true), false, 'nothing changes any more');
run(4, dt => columns.step(dt, false));
assert.ok(columns.levels.every(v => v === 0));

// Chest: the lid takes 1.4 s, stays open on the island, closes after the visitor has left.
const chest = createChest();
assert.equal(chest.toggle(), true);
run(LID_SECONDS / 2, dt => chest.step(dt, false));
assert.ok(Math.abs(chest.state.angle - LID_ANGLE / 2) < .12);
run(LID_SECONDS / 2 + .1, dt => chest.step(dt, false));
assert.equal(chest.state.angle, LID_ANGLE);
run(60, dt => chest.step(dt, false), 1);
assert.equal(chest.state.open, true);
run(12, dt => chest.step(dt, true), .5);
assert.equal(chest.state.open, false);
assert.equal(chest.state.angle, 0);
assert.equal(chest.state.openings, 1);
chest.toggle(); chest.step(.2, false, true);
assert.equal(chest.state.angle, LID_ANGLE, 'reduced motion is at once');

// Chimes: one after another, fade to the breeze, still under reduced motion.
const chimes = createChimes();
chimes.strike();
chimes.step(CHIME_GAP * 1.5, 0);
const struckFirst = Math.abs(chimes.swing[0]), restLast = Math.abs(chimes.swing[5]);
assert.ok(struckFirst > restLast && restLast < .04, 'the sixth has not been struck yet');
let peak = 0;
run(3, (dt, t) => { chimes.step(dt, t); peak = Math.max(peak, Math.abs(chimes.swing[5])); });
assert.ok(peak > .06 && peak < .3);
run(40, (dt, t) => chimes.step(dt, t), .1);
assert.equal(chimes.ringing, false);
assert.ok(chimes.swing.every(v => Math.abs(v) < .025), 'only the breeze is left');
chimes.step(.05, 1, true);
assert.ok(chimes.swing.every(v => v === 0) && chimes.cross.every(v => v === 0));

// Bottle: up, held for a while, back by itself or on E.
const bottle = createBottle();
assert.equal(bottle.toggle(), true);
run(1, dt => bottle.step(dt));
assert.equal(bottle.state.lift, 1);
run(BOTTLE_HOLD + 1, dt => bottle.step(dt));
assert.equal(bottle.state.held, false);
assert.equal(bottle.state.lift, 0);
bottle.toggle(); assert.equal(bottle.toggle(), false);

// Texts of the day: six messages in turn, the same all day, another the next day.
const noon = new Date(2026, 11, 24, 12);
assert.equal(MESSAGES.length, 6);
assert.equal(messageOfDay(new Date(2026, 11, 24, 0, 1)), messageOfDay(new Date(2026, 11, 24, 23, 59)));
assert.equal(new Set(Array.from({ length: 6 }, (_, i) => messageOfDay(new Date(2026, 11, 24 + i, 12)).key)).size, 6);
assert.equal(dayNumber(new Date(2026, 11, 25, 0, 1)) - dayNumber(new Date(2026, 11, 24, 23, 59)), 1);
assert.equal(new Set([0, 1, 2].map(n => storyFor(noon, n).key)).size, STORIES.length);

// The nearer burning fire.
const places = [[199, 0, 93], [-200, 0, 90]];
assert.equal(nearestFire(places, [0, 0], 0, 0), -1);
assert.equal(nearestFire(places, [1, 1], 150, 90), 0);
assert.equal(nearestFire(places, [0, 1], 150, 90), 1);

// Levels: finer near, silhouette far, no flapping at a border.
assert.equal(lodFor('high', 20), 0);
assert.equal(lodFor('high', 200), 1);
assert.equal(lodFor('high', 600), 2);
assert.equal(lodFor('low', 20), 1);
assert.equal(lodFor('high', 115, 0), 0);
assert.equal(lodFor('high', 115, 1), 1);
assert.equal(lodFor('high', 280, 1), 1);
assert.equal(lodFor('high', 280, 2), 2);

// The seats: nothing before attach, glide there, look within limits, moving stands up.
const view = createIsleView();
let listened = 0;
view.listen(() => listened++);
assert.equal(listened, 0);
view.attach(); view.attach();
assert.equal(listened, 1);
const standing = { position: { x: 0, y: 3, z: 0 }, quaternion: yawPitchQuaternion(1, 0) };
let ended = 0;
const spec = { id: 'telescope', eye: [1, 2, 1], yaw: .5, pitch: 0, yawRange: 1, pitchMin: -.3, pitchMax: .3, fov: 14, fovMin: 5, fovMax: 26, ended: () => ended++ };
assert.equal(view.sit(spec), true);
assert.equal(view.sit(spec), false, 'already seated');
const keys = new Set(['KeyW']);
let pose;
run(SIT_SECONDS + .2, dt => { pose = view.step(dt, keys, standing); });
assert.ok(view.seated(), 'a key still down from walking does not stand him up');
assert.ok(Math.abs(pose.position.x - 1) < 1e-9 && Math.abs(pose.position.y - 2) < 1e-9);
assert.equal(pose.fov, 14);
view.look(1e6, 1e6);
assert.deepEqual(view.angles(), { yaw: -.5, pitch: -.3 });
assert.equal(view.zoom(-1e6), true);
assert.equal(view.fov(), 5);
keys.clear(); view.step(.05, keys, standing);
keys.add('KeyS'); view.step(.05, keys, standing);
assert.equal(view.seated(), false, 'moving stands him up');
assert.equal(view.fov(), 0);
run(SIT_SECONDS + .2, dt => view.step(dt, keys, standing));
assert.equal(view.active(), false);
assert.equal(ended, 1);
view.sit(spec);
assert.ok(view.step(.016, null, standing, true).position.x === 1, 'reduced motion sits at once');
assert.equal(view.stand(), true);
assert.equal(view.step(.016, null, standing, true), null);
view.sit(spec); view.drop();
assert.equal(ended, 3);

console.log('system world isle props: ok');
