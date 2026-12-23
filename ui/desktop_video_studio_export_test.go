package ui

import (
	"os/exec"
	"testing"
)

// The export workspace sends the request the export dialog sent before it, byte for byte, for every format, quality, sound
// quality, range and loudness. before() is a frozen copy of the way the dialog built it. The same script checks the order of the
// steps, what a refused start does, the file name and the estimate.
func TestVideoStudioExportSendsTheSameRequests(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("Node.js required for Video Studio export checks")
	}
	script := `
const assert = require('node:assert/strict');
const stored = {};
const localStorage = {setItem: (key, value) => { stored[key] = value; }, getItem: key => stored[key] || null, removeItem: key => { delete stored[key]; }};
global.window = {setTimeout, clearTimeout, setInterval, clearInterval, localStorage};
['time', 'effects', 'timeline', 'core', 'transport', 'jobs', 'export'].forEach(name => require('./js/desktop/apps/video-studio-' + name + '.js'));
const P = window.VideoStudioParts;
let steps = [], notices = [], refusals = [], saved = true;
P.flushArtwork = async () => { steps.push('artwork'); };
P.saveUntilClean = async () => { steps.push('save'); return saved; };
P.mutate = (s, name, change) => { steps.push('change'); change(s.project); s.history.push(name); };
P.showNotice = (s, key) => { notices.push(key); };
P.renderJobs = () => {};
P.createJob = async (s, payload, projectId, epoch, onSucceeded, onFailed, onCreated) => {
  steps.push('send ' + JSON.stringify(payload));
  if (refusals.length) throw Object.assign(new Error('refused'), {status: refusals.shift()});
  const job = {id: 'job' + steps.length, kind: 'render', status: 'queued'};
  onCreated(job);
  return job;
};
const clip = (id, start, duration) => ({id, asset_id: 'a', start, offset: 0, duration, x: 0, y: 0, width: 1, height: 1, rotation: 0, opacity: 1, volume: 1, fit: 'contain'});
function session(points) {
  steps = []; notices = []; refusals = []; saved = true;
  const project = Object.assign({version: 2, name: 'Film', width: 1920, height: 1080, fps: 30, assets: [], tracks: [{id: 't', kind: 'video', clips: [clip('k', 0, 300)]}]}, points);
  return {id: 'w', projectId: 'p', projectEpoch: 1, project, history: [], exportFaces: new Map(), jobs: [], disposed: false, readonly: false, dirty: false, conflict: false, ctx: {}, q: () => null};
}
function before(s, chosen) {
  const range = P.inOut(s), length = P.enabledEnd(s.project);
  const inFrame = range.in == null ? null : Math.max(0, Math.min(range.in, length));
  const outFrame = range.out == null ? null : Math.max(0, Math.min(range.out, length));
  const hasRange = inFrame != null && outFrame != null && outFrame > inFrame;
  const payload = chosen.scope === 'range' && hasRange ? { kind: 'render', range: { start: inFrame, end: outFrame } } : { kind: 'render' };
  payload.audio_bitrate = chosen.bitrate || '192k';
  if (chosen.normalize) payload.normalize_audio = true;
  if (chosen.audioOnly) payload.audio_only = true;
  else payload.quality = chosen.quality || 'standard';
  return JSON.stringify(payload);
}
const points = [{}, {in_point: 30, out_point: 150}, {in_point: 30}, {out_point: 90}, {in_point: 0, out_point: 9000}, {in_point: 400, out_point: 9000}, {in_point: 40, out_point: 41}];
(async () => {
  let cases = 0;
  for (const range of points) for (const scope of ['whole', 'range']) for (const audioOnly of [false, true]) for (const normalize of [false, true])
    for (const size of ['', '1920x1080', '3840x2160', '1080x1920', '1080x1080']) for (const quality of ['draft', 'standard', 'high', 'master']) for (const bitrate of ['128k', '192k', '256k', '320k']) {
      const s = session(range), chosen = {scope, audioOnly, normalize, size, quality, bitrate}, body = before(s, chosen), other = !audioOnly && !!size && size !== '1920x1080';
      await P.startExport(s, chosen);
      // The size is changed only for a picture in another size, as one step that can be undone, before the project is saved.
      assert.deepEqual(steps, (other ? ['change'] : []).concat('artwork', 'save', 'send ' + body), JSON.stringify(chosen));
      assert.deepEqual(s.history, other ? ['export canvas'] : []);
      assert.equal(s.project.width + 'x' + s.project.height, other ? size : '1920x1080');
      assert.deepEqual(notices, ['exportStarted']);
      cases++;
    }
  assert.equal(cases, 4480);

  // Nothing is sent when the project could not be saved, in read-only mode or without a project.
  let s = session({}); saved = false;
  assert.equal(await P.startExport(s, {}), null);
  assert.deepEqual([steps, notices], [['artwork', 'save'], []]);
  s = Object.assign(session({}), {readonly: true}); await P.startExport(s, {size: '1080x1080'});
  s.readonly = false; s.projectId = ''; await P.startExport(s, {size: '1080x1080'});
  assert.deepEqual([steps, s.project.width], [[], 1920]);
  // A project that changed elsewhere: once more after the conflict is settled, never while it is open, never a third time.
  s = session({}); refusals = [412]; await P.startExport(s, {});
  assert.deepEqual([steps.filter(step => step.startsWith('send')).length, notices], [2, ['exportStarted']]);
  s = Object.assign(session({}), {conflict: true}); refusals = [412]; await P.startExport(s, {});
  assert.deepEqual([steps.filter(step => step.startsWith('send')).length, notices], [1, ['exportFailed']]);
  s = session({}); refusals = [428, 412, 412]; await P.startExport(s, {});
  assert.deepEqual([steps.filter(step => step.startsWith('send')).length, notices], [2, ['exportFailed']]);
  s = session({}); refusals = [500]; await P.startExport(s, {});
  assert.deepEqual([steps.filter(step => step.startsWith('send')).length, notices], [1, ['exportFailed']]);

  // The browser remembers what an export was started with: its file name, and the settings to start it again.
  s = session({in_point: 30, out_point: 150});
  let job = await P.startExport(s, {scope: 'range', size: '1080x1080', quality: 'high', bitrate: '256k', name: 'Teaser'});
  assert.equal(P.exportName(s, job), 'Teaser.mp4');
  assert.equal(P.exportName(s, {id: 'elsewhere', result: {range: {start: 0, end: 9}}}), 'Film (in-out).mp4');
  const first = steps.at(-1), info = P.exportInfo(session({}), job.id);
  assert.deepEqual([info.width, info.height, info.quality], [1080, 1080, 'high']);
  s = session({in_point: 5, out_point: 9}); await P.startExport(s, info.options);
  assert.equal(steps.at(-1), first, 'again: the frames of the first export, not the points of now');

  // The estimate grows with length, pixels and quality; finished exports of the project correct it.
  const plain = {width: 1920, height: 1080, seconds: 60, bitrate: '192k', quality: 'standard'}, size = change => P.estimateExport(Object.assign({}, plain, change));
  assert(Math.abs(size({}) - (10 + .192) * 60 * 125000) < 1);
  assert(size({quality: 'draft'}) < size({}) && size({}) < size({quality: 'high'}) && size({quality: 'high'}) < size({quality: 'master'}));
  assert(size({width: 3840, height: 2160}) > 3.8 * size({}) && Math.abs(size({seconds: 120}) - 2 * size({})) < 1);
  assert.equal(size({audioOnly: true}), .192 * 60 * 125000);
  const done = bytes => ({kind: 'render', status: 'succeeded', artifact: {size: bytes}, result: {width: 1920, height: 1080, quality: 'standard', audio_bitrate: '192k', duration_frames: 1800}});
  assert.equal(P.pictureNeed([], s.project), 1);
  const half = P.pictureNeed([done(size({need: .5})), {kind: 'render', status: 'failed'}, {kind: 'probe', status: 'succeeded'}], s.project);
  assert(Math.abs(half - .5) < 1e-9, 'half as much data as usual: ' + half);
  assert(Math.abs(P.pictureNeed([done(size({need: .2})), done(size({need: .4})), done(size({need: 3}))], s.project) - .4) < 1e-9, 'the middle one counts');

  // Every way to the export leads to the workspace.
  let opened = ''; P.setWorkspace = (_, name) => { opened = name; };
  P.openExport(s);
  assert.equal(opened, 'export');
})().catch(error => { console.error(error); process.exit(1); });
`
	if output, err := exec.Command(node, "-e", script).CombinedOutput(); err != nil {
		t.Fatalf("export requests: %v\n%s", err, output)
	}
}
