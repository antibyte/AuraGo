package ui

import "testing"

// videoStudioGradePrelude loads the colour workspace with the modules below it, in the order of the app, and a project with
// an ungraded shot, a graded shot, a picture above them, a title and sound. No DOM: everything checked here is a rule.
const videoStudioGradePrelude = `
global.document = {createElement: () => ({}), activeElement: null};
global.matchMedia = window.matchMedia = () => ({matches: false});
window.VideoStudioParts = {};
for (const name of ['timeline', 'edit', 'keyframe-edit', 'media', 'colorwheel', 'inspector', 'inspector-effects', 'grade', 'colour']) require('./js/desktop/apps/video-studio-' + name + '.js');
const P = window.VideoStudioParts, C = window.VideoStudioColour, G = window.VideoStudioGrade, T = window.VideoStudioTimeline;
const near = (got, want, eps, what) => assert(Math.abs(got - want) <= eps, what + ': ' + got + ', want ' + want);
const color = params => ({id: 'color', on: true, params: Object.assign({}, E.defaults('color'), params)});
const look = (lut, intensity) => ({id: 'lut', on: true, params: {lut, intensity}});
const clip = (id, asset_id, start, duration, more) => Object.assign({id, asset_id, start, duration, in: 0, speed: 1, volume: 1, x: 0, y: 0, width: 1, height: 1, opacity: 1, rotation: 0, fit: 'contain', effects: []}, more);
const project = () => ({
  id: 'p', name: 'p', width: 1920, height: 1080, fps: 30,
  assets: [{id: 'film', kind: 'video', name: 'film.mp4', duration_frames: 900}, {id: 'photo', kind: 'image', name: 'photo.png'}, {id: 'sound', kind: 'audio', name: 'sound.wav', duration_frames: 900}, {id: 'own', kind: 'lut', name: 'own.cube'}],
  tracks: [
    {id: 'v1', kind: 'video', name: 'V1', clips: [clip('plain', 'film', 0, 100), clip('graded', 'film', 100, 100, {effects: [color({exposure: 0.5}), look('builtin:warm', 0.4), {id: 'vignette', on: true, params: E.defaults('vignette')}]})]},
    {id: 'v2', kind: 'video', name: 'V2', clips: [clip('above', 'photo', 50, 30)]},
    {id: 't1', kind: 'overlay', name: 'T', clips: [clip('title', '', 0, 200, {text: 'Title'}), clip('logo', 'photo', 120, 30)]},
    {id: 'a1', kind: 'audio', name: 'A1', clips: [clip('tone', 'sound', 0, 200)]}
  ]
});
const effectsOf = (p, id) => T.clipFor(p, id).clip.effects;
`

// Which clip the colour workspace grades: the selected picture under the playhead, else the topmost one of the film. Titles
// and sound never, a logo on an overlay track only when nothing else is there or when it is selected.
func TestVideoStudioGradeTarget(t *testing.T) {
	runVideoStudioEffectsScript(t, videoStudioGradePrelude+`
const p = project(), at = (selected, frame) => { const found = C.targetOf(p, selected, frame); return found && found.clip.id; };
assert.equal(at('', 10), 'plain');
assert.equal(at('', 60), 'above', 'the topmost film track wins');
assert.equal(at('plain', 60), 'plain', 'the selection wins');
assert.equal(at('graded', 60), 'above', 'a selected clip somewhere else does not count');
assert.equal(at('title', 10), 'plain', 'a title is not graded');
assert.equal(at('', 130), 'graded', 'a picture on an overlay track lies above the film but is not the shot');
assert.equal(at('logo', 130), 'logo');
assert.equal(at('', 500), null);
p.tracks[1].hidden = true;
assert.equal(at('above', 60), 'plain', 'a hidden track shows nothing');
p.tracks[1].hidden = false;
p.tracks[1].clips[0].disabled = true;
assert.equal(at('', 60), 'plain', 'neither does a disabled clip');
delete p.tracks[1].clips[0].disabled;

// The strip: the film in its order. The logo joins it while it is the target or when it has a grade of its own.
const films = target => C.filmsOf(p, target).map(item => item.clip.id);
assert.deepEqual(films(''), ['plain', 'above', 'graded']);
assert.deepEqual(films('logo'), ['plain', 'above', 'graded', 'logo']);
p.tracks[2].clips[1].effects.push(look('builtin:cool', 1));
assert.deepEqual(films(''), ['plain', 'above', 'graded', 'logo']);

// Graded means: another colour than the file.
assert.equal(C.isGraded({effects: [color({})]}), false, 'a neutral colour effect');
assert.equal(C.isGraded({effects: [Object.assign(color({}), {keyframes: {exposure: [{f: 0, v: 0, e: 'linear'}]}})]}), true, 'an animated one');
assert.equal(C.isGraded({effects: [Object.assign(color({exposure: 1}), {on: false})]}), false, 'one that is switched off');
assert.equal(C.isGraded({effects: [{id: 'vignette', on: true, params: {}}]}), false, 'a vignette is no colour');
`)
}

// A tile puts exactly one look on a clip, keeps its strength and takes only the look away again.
func TestVideoStudioGradeLooks(t *testing.T) {
	runVideoStudioEffectsScript(t, videoStudioGradePrelude+`
const ids = (p, id) => effectsOf(p, id).map(entry => entry.id), nothing = window.VideoStudioEdit.REASON.nothing;
let p = project();
assert.equal(C.setLook(p, 'plain', 'builtin:cool', 10), true);
assert.deepEqual(ids(p, 'plain'), ['lut']);
assert.equal(C.setLook(p, 'plain', 'builtin:mono', 10), true);
assert.deepEqual(ids(p, 'plain'), ['lut'], 'another look replaces the first one');
assert.equal(C.lookOf(T.clipFor(p, 'plain').clip), 'builtin:mono');
assert.equal(C.setLook(p, 'graded', 'own', 110), true, 'a LUT of the project');
assert.equal(effectsOf(p, 'graded')[1].params.intensity, 0.4, 'the strength stays');
effectsOf(p, 'graded')[1].on = false;
assert.equal(C.lookOf(T.clipFor(p, 'graded').clip), '', 'a look that is switched off is not the active one');
assert.equal(C.setLook(p, 'graded', 'own', 110), true, 'choosing it again switches it on');
assert.equal(effectsOf(p, 'graded')[1].on, true);
assert.equal(C.setLook(p, 'graded', '', 110), true);
assert.deepEqual(ids(p, 'graded'), ['color', 'vignette'], 'no look: only the look goes');
assert.equal(C.setLook(p, 'graded', '', 110), nothing, 'and a second time there is nothing to do');

// Showing a look writes nothing.
p = project();
const saved = JSON.stringify(p), source = T.clipFor(p, 'graded').clip;
assert.deepEqual(C.withLook(source, 'builtin:cool').effects.map(entry => entry.id), ['color', 'lut', 'vignette']);
assert.equal(C.withLook(source, 'builtin:cool').effects[1].params.lut, 'builtin:cool');
assert.equal(C.withLook(T.clipFor(p, 'plain').clip, 'builtin:cool').effects.length, 1);
assert.deepEqual(C.withLook(source, '').effects.map(entry => entry.id), ['color', 'vignette']);
assert.equal(JSON.stringify(p), saved);
`)
}

// What the painter gets: the project itself while nothing is compared, and a copy without colour for "Before".
func TestVideoStudioGradePreviewProject(t *testing.T) {
	runVideoStudioEffectsScript(t, videoStudioGradePrelude+`
const p = project(), saved = JSON.stringify(p), s = {project: p, workspace: 'colour', frame: 110, selectedClipId: 'graded', compare: ''};
assert.equal(P.previewProject(s), p, 'before the workspace has a state');
P.colour.state(s);
assert.equal(P.previewProject(s), p, 'the same object, so that no cache of the painter is lost');
s.compare = 'before';
const plain = P.previewProject(s);
assert.deepEqual(effectsOf(plain, 'graded').map(entry => entry.id), ['vignette'], 'colour and look are gone, the vignette stays');
assert.equal(T.clipFor(plain, 'graded').track.clips.length, 2);
s.workspace = 'edit';
assert.equal(P.previewProject(s), p, 'the comparison belongs to the colour workspace');
s.workspace = 'colour'; s.compare = '';
P.colour.state(s).hover = {id: 'graded', ref: 'builtin:mono'};
assert.equal(effectsOf(P.previewProject(s), 'graded')[1].params.lut, 'builtin:mono', 'a look under the pointer');
P.colour.state(s).hover = null;
assert.equal(P.previewProject(s), p);
assert.equal(JSON.stringify(p), saved, 'nothing of this is written');
`)
}

// The controls: slider values both ways, the first movement on an ungraded clip as one undo step that adds the effect, and a
// movement that ends where it began as none.
func TestVideoStudioGradeOneStep(t *testing.T) {
	runVideoStudioEffectsScript(t, videoStudioGradePrelude+`
const panel = window.VideoStudioInspectorEffects;
for (const [shown, stored] of [[-100, 0], [-50, 0.5], [0, 1], [50, 2], [100, 3]]) {
  near(panel.fromBipolar(shown), stored, 1e-9, 'slider ' + shown);
  near(panel.toBipolar(stored), shown, 1e-9, 'value ' + stored);
}
assert.deepEqual(G.valuesOf({value: '50', dataset: {fxParam: 'contrast', scale: 'bipolar'}}), {contrast: 2});
assert.deepEqual(G.valuesOf({value: '0.25', dataset: {fxParam: 'exposure'}}), {exposure: 0.25});
assert.deepEqual(G.valuesOf({value: '40', dataset: {maskParam: 'w'}}), {w: 0.4}, 'the mask is stored as a share of the picture');

let p = project();
const history = [], log = [];
const s = {project: p, workspace: 'colour', frame: 10, selectedClipId: 'plain', q: () => null, preview: {isPlaying: () => false}};
P.gesture = () => {
  const before = JSON.stringify(s.project);
  return {
    live(fn) { const result = fn(s.project); log.push(result); return result === true; },
    commit() { if (JSON.stringify(s.project) !== before) history.push(before); },
    cancel() { s.project = JSON.parse(before); }
  };
};
P.colour.claim = () => C.targetOf(s.project, s.selectedClipId, s.frame);
P.colour.refresh = () => {};
const wheel = {}, dial = {};
for (const x of [0.05, 0.1, 0.2]) assert.equal(G.move(s, wheel, 'color', {gain_x: x, gain_y: 0}), true);
assert.equal(history.length, 0, 'nothing is recorded while the wheel is held');
G.finish(s, wheel);
assert.equal(history.length, 1, 'one step for the whole way');
assert.deepEqual(effectsOf(s.project, 'plain').map(entry => entry.id), ['color']);
near(effectsOf(s.project, 'plain')[0].params.gain_x, 0.2, 1e-9, 'gain');
s.project = JSON.parse(history.pop());
assert.deepEqual(effectsOf(s.project, 'plain'), [], 'one undo takes the effect away as well');

// Out and back on a clip without a grade leaves no trace.
G.move(s, wheel, 'color', {gain_x: 0.3, gain_y: 0}); G.move(s, wheel, 'color', {gain_x: 0, gain_y: 0}); G.finish(s, wheel);
assert.equal(history.length, 0);
assert.deepEqual(effectsOf(s.project, 'plain'), []);

// Another control ends the movement before it.
G.move(s, wheel, 'color', {gain_x: 0.1, gain_y: 0}); G.move(s, dial, 'color', {gain: 1.2}); G.finish(s, dial);
assert.equal(history.length, 2);
assert.equal(effectsOf(s.project, 'plain').length, 1, 'both work on the same effect');

// An effect that is switched off comes on when one of its controls moves.
effectsOf(s.project, 'graded')[0].on = false;
assert.equal(G.write(s.project, 'graded', 'color', {tint: 0.1}, 110), true);
assert.equal(effectsOf(s.project, 'graded')[0].on, true);
assert.equal(effectsOf(s.project, 'graded')[0].params.exposure, 0.5, 'its other values stay');
assert.equal(G.isNeutral(color({})), true);
assert.equal(G.isNeutral(color({lift_y: 0.02})), false);

// A locked track refuses every movement.
T.clipFor(s.project, 'plain').track.locked = true;
P.refuse = () => false; P.showReason = () => {};
const locked = JSON.stringify(s.project);
assert.equal(G.move(s, wheel, 'color', {gain_x: 0.4, gain_y: 0}), false);
assert.equal(JSON.stringify(s.project), locked);
`)
}
