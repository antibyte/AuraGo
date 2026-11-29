// Shots inside a scene (film feel part A): the cut ops wide, medium and close, the minimum shot length, SM.camera.cutTimes,
// the automatic cut plan (v3) and the layout run in a scene with cuts.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPlayer, renderAssets } from '../storymaker-test-support.mjs';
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

check('a cut closer than 0.5 s to the previous cut or the narration start is dropped with an invalid_value warning', () => {
    const out = compile(film({}, { beats: [
        { do: 'camera', op: 'medium', cue: 1 },
        { do: 'camera', op: 'close', cue: 1, delay: 0.3 }
    ] }));
    const cam = sceneOf(out).camera;
    assert.equal(cam.zoom.segs.length, 1, 'only the first cut stays');
    near(SM.camera.at(cam, cueT(out, 1) + 1).zoom, 1.35, 1e-9);
    const w = issuesOf(out, 'invalid_value');
    assert.equal(w.length, 1);
    assert.equal(w[0].severity, 'warning');
    assert.equal(w[0].path, '/scenes/0/beats/1');
    assert.equal(w[0].message, 'This cut comes 0.3 s after the previous one; a shot shorter than 0.5 s flickers, so the player drops it.');
    assert.equal(w[0].fix, 'Cue the cut on a later phrase with cue_phrase, or remove it.');

    const early = compile(film({}, { beats: [{ do: 'camera', op: 'close', delay: 0.2 }] }));
    assert.equal(sceneOf(early).camera.zoom.segs.length, 0, 'a cut right at the narration start is dropped too');
    assert.equal(issuesOf(early, 'invalid_value').length, 1);
    const ok = compile(film({}, { beats: [{ do: 'camera', op: 'medium', cue: 1 }, { do: 'camera', op: 'close', cue: 1, delay: 0.5 }] }));
    assert.equal(sceneOf(ok).camera.zoom.segs.length, 2, 'exactly 0.5 s apart stays');
});

check('cutTimes lists the scene-local zero-length camera segments; the compiled scene keeps cuts and beatTimes', () => {
    const cam = SM.camera.create(1, 960, 540);
    SM.camera.addZoom(cam, 0, 0, 1.2, 'linear');              // a segment at 0 is the start, not a cut
    SM.camera.addZoom(cam, 2, 2, 1.9, 'linear'); SM.camera.addPan(cam, 2, 2, 10, 20, 'linear');
    SM.camera.addZoom(cam, 3, 4, 1.2, 'ease-in-out');         // a tween is no cut
    SM.camera.addPan(cam, 1, 1, 5, 5, 'linear');
    assert.deepEqual(Array.from(SM.camera.cutTimes(cam)), [1, 2]);
    const many = SM.camera.create(1, 0, 0);
    for (let k = 1; k <= 100; k++) SM.camera.addZoom(many, k, k, 1.3, 'linear');
    assert.equal(SM.camera.cutTimes(many).length, 64, 'at most 64');
    assert.equal(SM.camera.cutTimes(many, 30).length, 64);

    const out = compile(film({}, { beats: [{ do: 'camera', op: 'close', cue: 1 }, { do: 'camera', op: 'zoom', amount: 1.2, duration: 0, cue: 2 }, { do: 'wait', seconds: 1 }] }));
    const sc = sceneOf(out);
    assert.equal(sc.cuts.length, 2, 'a cut beat and an old zero-duration camera beat both count');
    near(sc.cuts[0], cueT(out, 1), 1e-9); near(sc.cuts[1], cueT(out, 2), 1e-9);
    assert.equal(sc.beatTimes.map(b => b.j + b.do).join(), '0camera,1camera,2wait');
    near(sc.beatTimes[0].start, cueT(out, 1), 1e-9);
    assert.ok(!JSON.stringify(out.report).includes('beatTimes') && !JSON.stringify(out.schedule).includes('beatTimes'), 'not in the report or the schedule');
});

check('compose v3: a two-actor scene goes wide, medium, wide at the talking stretch; v2 has no cuts and keeps the push-in', () => {
    const v3 = compile(film({ compose: 'v3' }));
    const sc = sceneOf(v3), n = sc.narration, zoom = s => SM.camera.at(sc.camera, s).zoom;
    const from = n.start + 2.5, to = n.start + n.seconds - 1;
    assert.equal(sc.cuts.length, 2);
    near(sc.cuts[0], from, 1e-9); near(sc.cuts[1], to, 1e-9);
    near(zoom(from - 0.01), 1, 1e-9, 'wide establishing shot'); near(zoom(from + 0.01), 1.35, 1e-9, 'medium on the speaker'); near(zoom(to + 0.01), 1, 1e-9, 'back to wide');
    const anna = sc.entities.find(e => e.id === 'anna');
    near(SM.camera.at(sc.camera, from + 0.01).cx, anna.x.at(0), 1e-6, 'on the speaker');

    const v2 = compile(film({ compose: 'v2' })), sc2 = sceneOf(v2);
    assert.equal(sc2.cuts.length, 0, 'no cuts at v2');
    near(SM.camera.at(sc2.camera, 60).zoom, 1.08, 1e-6, 'the push-in stays');

    // a walk inside the stretch splits it; the longer half wins. A block, one actor or an own camera keep the push-in.
    const walk = compile(film({ compose: 'v3' }, { beats: [{ do: 'walk', who: 'bo', to: 'center', cue: 1 }] }));
    const w = sceneOf(walk);
    assert.equal(w.cuts.length, 2);
    assert.ok(w.cuts[0] > cueT(walk, 1) || w.cuts[1] < cueT(walk, 1), 'the stretch does not overlap the walk');
    const block = compile(film({ compose: 'v3' }, { beats: [{ do: 'show', icon: 'icon.lock', at: 'center', cue: 1 }] }));
    assert.equal(sceneOf(block).cuts.length, 0, 'a block keeps the push-in');
    const one = film({ compose: 'v3' }); one.scenes[0].actors.pop();
    assert.equal(sceneOf(compile(one)).cuts.length, 0, 'one actor');
    assert.equal(sceneOf(compile(film({ compose: 'v3' }, { camera: { framing: 'wide', target: 'left' } }))).cuts.length, 0, 'an own camera');
});

// runScene(source): builds the code scene s3 of the shared firewall fixture from this source.
function runScene(source) {
    const ctx = loadPlayer();
    vm.runInContext(t.bundleScene(source, 's3'), ctx);
    const C = ctx.StorymakerCore, plan = C.planTiming(t.firewall, {}, t.catalog), sc = plan.scenes.s3;
    const opts = { sceneId: 's3', index: sc.index, catalog: t.catalog, aspect: '16:9', width: 1920, height: 1080, fps: 30, cues: sc.cues, palette: plan.palette, families: plan.fontFamilies, styleFont: 'default', safe: t.catalog.stage.safe, environment: sc.environment, variant: sc.variant };
    return { build: () => C.codescene.build(ctx.self.__smScene, opts) };
}

check('a code scene camera tween with dur 0 is a cut: the code-scene info carries it and the compiled scene keeps it', () => {
    const src = 'export default function scene(api) { api.duration(6); api.camera.zoom(1.9, { start: 2, dur: 0 }); api.camera.pan("right", { start: 4, dur: 0 }); api.camera.zoom(1.2, { start: 1, dur: 0.8 }); }';
    const info = runScene(src).build();
    assert.deepEqual(Array.from(info.cuts), [2, 4], 'a tween is no cut');
    const story = { schema: 'storymaker/1', title: 'C', format: { aspect: '16:9', fps: 30 }, style: {}, cast: [], scenes: [{ id: 'c', kind: 'code', narration: 'Eins.' }] };
    const out = SM.compile(story, {}, t.catalog, { codeScenes: { c: { duration: info.duration, explicit: true, cuts: info.cuts } } });
    assert.equal(sceneOf(out).cuts.join(), '2,4');
    assert.equal(sceneOf(SM.compile(story, {}, t.catalog, { codeScenes: { c: { duration: 6 } } })).cuts.length, 0);
});

check('layout: in a scene with a cut the actor boxes are measured under the wide window; without a cut they follow the camera', () => {
    const close = [{ do: 'camera', op: 'close', target: 'anna', cue: 1 }];
    const plainMeasure = story => SM.layout.measure(SM.compile(story, {}, t.catalog).timeline, renderAssets())[0];
    const cut = plainMeasure(film({}, { beats: close }));
    assert.equal(cut.cut, true);
    assert.equal(cut.actors.length, 2, 'the actor the close shot leaves out is still measured');
    for (const a of cut.actors) assert.ok(a.box[0] >= 0 && a.box[0] + a.box[2] <= 1, a.id + ' lies on the stage: ' + a.box);
    const zoom = plainMeasure(film({}, { beats: [{ do: 'camera', op: 'zoom', amount: 1.9, target: 'anna', duration: 0.5, cue: 1 }] }));
    assert.equal(zoom.cut, undefined, 'a tween is no cut');
    const bo = zoom.actors.find(a => a.id === 'bo');
    assert.ok(bo.box[0] + bo.box[2] > 1, 'under the zoomed camera bo is outside the frame');
});
