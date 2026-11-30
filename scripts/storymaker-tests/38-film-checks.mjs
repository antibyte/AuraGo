// Film feel part C: the pop rule of checks.js on synthetic d series, and the shot lints of lint.js on small v3 fixtures.
import assert from 'node:assert/strict';
import { plain } from '../storymaker-test-support.mjs';
import { t } from '../storymaker-test-context.mjs';

const { check, near } = t;
const SM = t.core();
const FPS = 30;

// timeline: storyboard scene a over frames 0..89, storyboard scene b over 90..179 entering with a 6 frame fade (settled at 96),
// code scene c over 180..269 (cut entry).
function timeline(extra = {}) {
    const scenes = [
        { id: 'a', kind: 'storyboard', start_frame: 0, end_frame: 90, tf: 0, transition: 'cut' },
        { id: 'b', kind: 'storyboard', start_frame: 90, end_frame: 180, tf: 6, transition: 'fade' },
        { id: 'c', kind: 'code', start_frame: 180, end_frame: 270, tf: 0, transition: 'cut' }
    ];
    return {
        fps: FPS, schedule: { fps: FPS, frame_count: 270, scenes },
        scenes: scenes.map(s => ({ ...s, cuts: [], beatTimes: [] })), captions: [], ...extra
    };
}
// series(spikes): d of 270 frames at a calm 0.01, with the given {frame: value}
function probe(spikes) {
    const d = new Array(270).fill(0.01);
    for (const [f, v] of Object.entries(spikes)) d[+f] = v;
    return { fps: FPS, frame_count: 270, y: d.map(() => 0.5), d, uniform: {} };
}
const pops = (p, tl) => plain(SM.checks.run(p, tl)).filter(i => i.code === 'pop');

check('pop: a one-frame spike is a warning at the scene-local time, with the message of the spec', () => {
    const list = pops(probe({ 72: 0.2 }), timeline());
    assert.equal(list.length, 1, JSON.stringify(list));
    assert.equal(list[0].severity, 'warning');
    assert.equal(list[0].scene_id, 'a');
    assert.equal(list[0].path, '/scenes/0');
    near(list[0].at_seconds, 72 / FPS, 1e-9);
    assert.equal(list[0].message, 'The picture jumps at once at 2.4 s without a cut.');
    assert.match(list[0].fix, /^Something in this scene changes the picture at once/);
    assert.match(list[0].fix, /patch_scene/);
});

check('pop: the spike is exempt at a scene start, in an entry transition, at a cut +-1, at a caption change and at frame 0', () => {
    assert.deepEqual(pops(probe({ 90: 0.3 }), timeline()), [], 'scene start');
    assert.deepEqual(pops(probe({ 93: 0.3 }), timeline()), [], 'inside the fade');
    assert.deepEqual(pops(probe({ 97: 0.3 }), timeline()), [], 'settled frame + 1');
    assert.equal(pops(probe({ 98: 0.3 }), timeline()).length, 1, 'two frames after it counts');
    assert.deepEqual(pops(probe({ 1: 0.3, 0: 0.3 }), timeline()), [], 'frame 0 and its neighbour');
    const cut = timeline();
    cut.scenes[0].cuts = [2.0];
    for (const f of [59, 60, 61]) assert.deepEqual(pops(probe({ [f]: 0.3 }), cut), [], 'cut at 60 +-1: ' + f);
    assert.equal(pops(probe({ 62: 0.3 }), cut).length, 1, 'cut +2 counts');
    const caption = timeline({ captions: [{ start_ms: 1000, end_ms: 2500, lines: ['x'], scene_id: 'a' }] });
    for (const f of [29, 30, 31, 74, 75, 76]) assert.deepEqual(pops(probe({ [f]: 0.3 }), caption), [], 'caption change: ' + f);
    assert.equal(pops(probe({ 50: 0.3 }), caption).length, 1);
});

check('pop: a flash window is exempt', () => {
    // a strobe in scene a (frames 10..39) is a flash window; the spike inside it is not a second finding
    const p = probe({});
    for (let i = 10; i < 40; i++) p.y[i] = Math.floor((i - 10) / 2) % 2 ? 0.9 : 0.1;
    p.d[20] = 0.3;
    const list = plain(SM.checks.run(p, timeline()));
    assert.ok(list.some(i => i.code === 'flash'), 'the strobe is a flash');
    assert.equal(list.filter(i => i.code === 'pop').length, 0);
});

check('pop: a ramp, a plateau and a spike below 0.025 or below 3 times its neighbour are no pop', () => {
    const ramp = probe({});
    for (let i = 20; i < 60; i++) ramp.d[i] = 0.01 + (i - 20) * 0.004;
    assert.deepEqual(pops(ramp, timeline()), []);
    assert.deepEqual(pops(probe({ 40: 0.024 }), timeline()), [], 'below 0.025');
    assert.deepEqual(pops(probe({ 39: 0.1, 40: 0.2 }), timeline()), [], 'less than 3 times the neighbour');
    assert.equal(pops(probe({ 39: 0.1, 40: 0.31 }), timeline()).length, 1, 'just over 3 times');
});

check('pop: one finding per scene, the largest spike, and a beat that changes within one frame names the path and the kind', () => {
    const tl = timeline();
    tl.scenes[1].beatTimes = [{ j: 0, do: 'wait', start: 1, end: 1.5 }, { j: 2, do: 'show', start: 2.0, end: 2.4 }];
    // scene b starts at 90: 2.0 s = frame 150
    const list = pops(probe({ 120: 0.1, 150: 0.4, 160: 0.2, 40: 0.2, 50: 0.3 }), tl);
    assert.deepEqual(list.map(i => i.scene_id), ['a', 'b']);
    assert.equal(list[0].at_seconds, 50 / FPS, 'the larger of two in scene a');
    assert.equal(list[1].path, '/scenes/1/beats/2');
    near(list[1].at_seconds, 2.0, 1e-9);
    assert.match(list[1].fix, /^Beat 2 \(show\) changes the picture at once\./);
    assert.match(list[1].fix, /"op":"medium","with":"prev"/);
    // a spike that no beat explains stays at the scene
    assert.equal(pops(probe({ 120: 0.4 }), tl)[0].path, '/scenes/1');
});

check('pop: a code scene gets the put_code fix and its path is the scene', () => {
    const list = pops(probe({ 230: 0.4 }), timeline());
    assert.equal(list.length, 1);
    assert.equal(list[0].scene_id, 'c');
    assert.equal(list[0].path, '/scenes/2');
    assert.match(list[0].fix, /put_code/);
    assert.match(list[0].fix, /api\.camera\.zoom\(1\.35/);
});

check('pop: a timeline without cuts, beat times or captions is judged too', () => {
    const tl = timeline();
    delete tl.scenes; delete tl.captions;
    assert.equal(pops(probe({ 40: 0.3 }), tl).length, 1);
});
