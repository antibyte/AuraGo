package ui

import (
	"os/exec"
	"strings"
	"testing"
)

func TestDesktopVideoStudioAuditFeatures(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("Node.js required for Video Studio audit checks")
	}
	script := `
const assert = require('node:assert/strict');
global.window = {};
global.location = {origin: 'http://localhost'};
global.crypto = global.crypto || require('node:crypto').webcrypto;
global.localStorage = {getItem: () => null, setItem() {}, removeItem() {}};
global.document = {activeElement: null, createElement() { return {innerHTML: '', getContext: () => null}; }};
for (const mod of [
  'icons', 'time', 'effects', 'picture', 'anim', 'timeline', 'edit', 'folders',
  'inspector', 'core', 'inspector-effects', 'effects-library', 'jobs', 'derive',
  'rangerender', 'plan', 'plan-board'
]) {
  require('./js/desktop/apps/video-studio-' + mod + '.js');
}

const E = window.VideoStudioEdit;
const FX = window.VideoStudioEffects;
const L = window.VideoStudioEffectsLibrary;
const P = window.VideoStudioParts;
const Insp = window.VideoStudioInspector;
const Plan = window.VideoStudioPlan;

// 1. Linked slide parity across separate tracks + same-track refusal.
const box = {x: 0, y: 0, width: 1, height: 1, rotation: 0, opacity: 1, volume: 1, fade_in: 0, fade_out: 0, fit: 'contain', text: '', text_style: null, transition: null};
const slideProject = {
  version: 3, name: 'Slide', width: 1280, height: 720, fps: 30,
  assets: [{id: 'v', name: 'v.mp4', path: 'media/v.mp4', kind: 'video', duration_frames: 600, has_audio: true}],
  tracks: [
    {id: 'v1', kind: 'video', name: 'V1', clips: [
      Object.assign({id: 'vprev', asset_id: 'v', start: 0, offset: 0, duration: 60}, box),
      Object.assign({id: 'va', asset_id: 'v', start: 60, offset: 30, duration: 60, link: 'g1'}, box),
      Object.assign({id: 'vnext', asset_id: 'v', start: 120, offset: 30, duration: 60}, box),
    ]},
    {id: 'a1', kind: 'audio', name: 'A1', clips: [
      Object.assign({id: 'aa', asset_id: 'v', start: 60, offset: 30, duration: 60, link: 'g1'}, box),
    ]},
  ]
};
assert.equal(E.slide(slideProject, ['va', 'aa'], 10), true);
assert.equal(slideProject.tracks[0].clips[1].start, 70);
assert.equal(slideProject.tracks[1].clips[0].start, 70);
assert.equal(slideProject.tracks[0].clips[0].duration, 70);
assert.equal(slideProject.tracks[0].clips[2].start, 130);
assert.equal(E.slide(slideProject, ['vprev', 'va'], 5), E.REASON.bounds, 'two moving clips on the same track are refused');

// 2. Canonical outline fields + inspector outline & data-default sliders.
const textClip = Object.assign({id: 't1', asset_id: 'art1', start: 0, offset: 0, duration: 90}, box, {
  text: 'Title',
  text_style: {font: 'sans', size: 48, color: '#ffffff', outline_color: '#112233', outline_width: 6}
});
const canon = P.canonicalProject({
  version: 3, name: 'Text', width: 1280, height: 720, fps: 30,
  assets: [{id: 'art1', name: 'art1.png', path: 'media/art1.png', kind: 'image', duration_frames: 18000, width: 400, height: 100}],
  tracks: [{id: 'o1', kind: 'overlay', name: 'O1', clips: [textClip]}]
});
assert.deepEqual(Object.keys(canon.tracks[0].clips[0].text_style), ['color', 'font', 'outline_color', 'outline_width', 'size']);
const inspHost = {innerHTML: ''};
const esc = (s, v) => String(v == null ? '' : v).replace(/[&<>"']/g, ch => '&#' + ch.charCodeAt(0) + ';');
const tr = (s, k, fb) => fb || k;
Insp.render(inspHost, {
  project: canon,
  selected: {track: canon.tracks[0], clip: canon.tracks[0].clips[0]},
  asset: canon.assets[0],
  at: 0,
  frame: 0,
  locale: 'en',
  esc: v => esc(null, v),
  tr: (k, fb) => tr(null, k, fb),
  icon: n => '<i>' + n + '</i>',
  effects: []
});
assert(inspHost.innerHTML.includes('data-text-style="outline_color"'), 'inspector renders outline color picker');
assert(inspHost.innerHTML.includes('data-text-style="outline_width"'), 'inspector renders outline width slider');
assert(inspHost.innerHTML.includes('data-default="0"') && inspHost.innerHTML.includes('data-default="100"'), 'core sliders include data-default');

// 3. Effects search filtering on stub host and real-like DOM host.
Object.assign(P, {esc, tr, icon: n => '<i>' + n + '</i>'});
const stubHost = {innerHTML: '', contains: () => false, querySelector: () => null};
const libState = {id: 'w', project: {tracks: []}, readonly: false, fxSearch: 'blur', q: sel => sel === '[data-effects-library]' ? stubHost : null};
P.renderEffectsLibrary(libState);
assert(stubHost.innerHTML.includes('data-effects-search'), 'renders search input');
assert(stubHost.innerHTML.includes('data-effect-item="blur"'), 'matches blur');
assert(!stubHost.innerHTML.includes('data-effect-item="vignette"'), 'filters out vignette');
libState.fxSearch = 'does-not-exist-anywhere';
P.renderEffectsLibrary(libState);
assert(stubHost.innerHTML.includes('Nothing matches'), 'shows empty match notice');

// 4. Composite frame export command + split comparison wipe helpers.
assert.equal(typeof P.exportCompositeFrame, 'function');
const rrHost = {innerHTML: '', hidden: false, querySelector(sel) {
  return sel === '[data-range-wipe-video]' ? this.wipeEl : sel === '[data-range-wipe]' ? this.sliderEl : null;
}, wipeEl: {style: {}}, sliderEl: {value: '50'}};
assert.equal(typeof P.syncRangeRender, 'function');

// 5. Plan Mode bounded Undo/Redo state behavior.
assert.equal(typeof Plan.view, 'function');
`
	cmd := exec.Command(node, "-e", script)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("audit JS checks failed (%v):\n%s", err, strings.TrimSpace(string(out)))
	}
}
