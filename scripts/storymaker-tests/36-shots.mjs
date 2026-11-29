// Shots inside a scene (film feel part A): the cut ops wide, medium and close, the minimum shot length, SM.camera.cutTimes,
// the automatic cut plan (v3) and the layout run in a scene with cuts.
import assert from 'node:assert/strict';
import { t } from '../storymaker-test-context.mjs';

const { check, near } = t;
const SM = t.core();

const NARRATION = 'Eine Firewall prueft jedes Paket am Eingang und leitet es dann {1}weiter, wenn die Regeln es erlauben, {2}und sonst sperrt sie es sofort und meldet den Vorfall an die zustaendige Stelle im Netz.';

// film(style, sceneExtra): two actors on plain-stage, anna speaks.
function film(style, sceneExtra) {
    const scene = {
        id: 's1', environment: 'env.plain-stage', narration: NARRATION, speaker: 'anna',
        actors: [{ cast: 'anna', at: 'left', pose: 'stand' }, { cast: 'bo', at: 'right', pose: 'stand' }], beats: []
    };
    return {
        schema: 'storymaker/1', title: 'Shots', format: { aspect: '16:9', fps: 30 },
        style: Object.assign({ palette: 'sunny', font: 'default', captions: true }, style),
        cast: [{ id: 'anna', name: 'Anna', character: 'char.office-woman-1' }, { id: 'bo', name: 'Bo', character: 'char.office-woman-1' }],
        scenes: [Object.assign(scene, sceneExtra)]
    };
}
const compile = story => SM.compile(story, {}, t.catalog);
const sceneOf = out => out.timeline.scenes[0];
const cueT = (out, n) => sceneOf(out).narration.cues[n];
const issuesOf = (out, code) => out.report.issues.filter(i => i.code === code);

check('a cut at a cue is a zero-length segment on zoom, cx and cy, and the player shows it from that time', () => {
    const base = compile(film({ compose: 'v2' }, { beats: [{ do: 'wait', seconds: 0.1 }] }));
    const t1 = cueT(base, 1);
    const out = compile(film({ compose: 'v2' }, { beats: [{ do: 'camera', op: 'close', cue: 1 }] }));
    const cam = sceneOf(out).camera;
    for (const track of [cam.zoom, cam.cx, cam.cy]) {
        assert.equal(track.segs.length, 1, 'one segment');
        assert.equal(track.segs[0].t0, track.segs[0].t1, 'zero length');
        near(track.segs[0].t0, t1, 1e-9, 'at the cue');
    }
    near(SM.camera.at(cam, t1 - 0.01).zoom, 1, 1e-9, 'wide before');
    near(SM.camera.at(cam, t1).zoom, 1.9, 1e-9, 'close at the cut');
    // no target: the speaker (anna, left) is the subject
    const anna = sceneOf(out).entities.find(e => e.id === 'anna');
    near(SM.camera.at(cam, t1).cx, anna.x.at(t1), 1e-6, 'the camera is on the speaker');
    assert.equal(issuesOf(out, 'invalid_value').length, 0);
    assert.equal(SM.compose.hasOwnCamera(film({}, { beats: [{ do: 'camera', op: 'wide' }] }).scenes[0]), true, 'a cut is an own camera');
    near(SM.camera.at(cam, 60).zoom, 1.9, 1e-9, 'and the v2 push-in stays off');
});

check('a cut with a target frames it; wide ignores the target; the next beat starts at the cut', () => {
    const out = compile(film({}, { beats: [
        { do: 'camera', op: 'medium', target: 'bo', cue: 1 },
        { do: 'pose', who: 'anna', pose: 'stand' },
        { do: 'camera', op: 'wide', target: 'bo', cue: 2 }
    ] }));
    const sc = sceneOf(out), bo = sc.entities.find(e => e.id === 'bo');
    near(SM.camera.at(sc.camera, cueT(out, 1)).zoom, 1.35, 1e-9, 'medium');
    near(SM.camera.at(sc.camera, cueT(out, 1)).cx, bo.x.at(0), 1e-6, 'on bo');
    const w = SM.camera.at(sc.camera, cueT(out, 2) + 0.01);
    near(w.zoom, 1, 1e-9, 'wide');
    near(w.cx, 960, 1e-6, 'wide shows the whole stage');
    const pose = sc.entities.find(e => e.id === 'anna').pose.steps.find(s => s.t > 0);
    near(pose.t, cueT(out, 1), 1e-9, 'the next beat starts at the cut (no duration, no lead)');
});
