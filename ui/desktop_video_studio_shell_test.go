package ui

import (
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// The contract the regions of Video Studio build on: the handler lists, renders that wait for a pressed pointer, one undo step per
// gesture and the choices a viewer keeps. The three files run in Node against small stubs.
func TestVideoStudioShellContractInNode(t *testing.T) {
	t.Parallel()
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node not available")
	}
	script := filepath.Join(t.TempDir(), "video-studio-shell.js")
	if err := os.WriteFile(script, []byte(videoStudioShellScript), 0o600); err != nil {
		t.Fatal(err)
	}
	apps, _ := filepath.Abs(filepath.Join("js", "desktop", "apps"))
	out, err := exec.Command(node, script, apps).CombinedOutput()
	if err != nil {
		t.Fatalf("node check failed: %v\n%s", err, out)
	}
	if !strings.Contains(string(out), "video studio shell ok") {
		t.Fatalf("unexpected output:\n%s", out)
	}
}

const videoStudioShellScript = `
'use strict';
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const dir = process.argv[2];
const eq = (a, b, what) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(what + ': got ' + x + ', want ' + y); };

const stored = {};
const early = () => {};
const P = { onClick: [early], regions: { rail: { markup: (s, label) => '<nav title="' + label('media', 'Media') + '"></nav>' } } };
const context = {
  console, setTimeout, clearTimeout, structuredClone,
  localStorage: { getItem: key => (key in stored ? stored[key] : null), setItem: (key, value) => { stored[key] = String(value); }, removeItem: key => { delete stored[key]; } },
  document: { documentElement: { lang: 'en' }, activeElement: null }, navigator: { language: 'en' },
  VideoStudioParts: P, VideoStudioTimeline: { LABEL_COLORS: ['red'] }
};
context.window = context; context.globalThis = context;
vm.createContext(context);
['core', 'fields', 'workspace'].forEach(name => { const file = 'video-studio-' + name + '.js'; vm.runInContext(fs.readFileSync(path.join(dir, file), 'utf8'), context, { filename: file }); });

// ---- Lists and slots ----
eq(P.onClick[0] === early, true, 'a list that a region made before the core stays');
const lists = ['onClick', 'onInput', 'onChange', 'onKeyFirst', 'onKey', 'onFrame', 'onPlay', 'onPaint', 'onWorkspace', 'onSelection', 'onLayout', 'onJobs', 'onScopeFrame', 'onProject', 'onDispose'];
eq(lists.filter(name => !Array.isArray(P[name])), [], 'every list exists');
const log = [];
const chain = [() => { log.push('a'); }, () => { log.push('b'); return 'yes'; }, () => { log.push('c'); return true; }, () => { log.push('d'); return true; }];
eq([P.dispatch(chain, {}, {}), log.splice(0)], [true, ['a', 'b', 'c']], 'dispatch goes in order and stops only at true');
eq([P.dispatch(chain.slice(0, 2), {}, {}), P.dispatch([], {}, {}), P.dispatch(undefined, {}, {}), log.splice(0)], [false, false, false, ['a', 'b']], 'nobody took it');
P.notify([(s, ...rest) => { log.push([s.id, ...rest]); return true; }, (s, ...rest) => { log.push(rest.length); }], { id: 'w' }, 7, false);
eq(log.splice(0), [['w', 7, false], 2], 'notify reaches everybody, whatever they return');
const quiet = { ctx: { esc: String } };
eq([P.slot(quiet, 'rail'), P.slot(quiet, 'nobody')], ['<nav title="Media"></nav>', ''], 'slot');

// ---- whenFree ----
const s = { held: '' };
const draw = name => () => { log.push(name); };
eq([P.whenFree(s, 'inspector', draw('now')), log.splice(0)], [true, ['now']], 'free: at once');
s.held = 'inspector';
eq([P.whenFree(s, 'inspector', draw('old')), P.whenFree(s, 'inspector', draw('new')), P.whenFree(s, 'timeline', draw('other'))], [false, false, true], 'held: only its own region waits');
eq([log.splice(0), Array.from(s.heldQueue.keys())], [['other'], ['inspector']], 'the last render of a region replaces the one before');
s.held = 'header';
s.heldQueue.clear();
P.whenFree(s, 'header:jobs', draw('jobs')); P.whenFree(s, 'header:projects', draw('projects')); P.whenFree(s, 'header:jobs', draw('jobs 2'));
eq(log.splice(0), [], 'parts of a held region wait');
Array.from(s.heldQueue.values()).forEach(fn => fn());
eq(log.splice(0), ['projects', 'jobs 2'], 'each part keeps its own render');

// ---- One undo step per gesture ----
Object.assign(P, {
  flushTextBefore() {}, snapshot: state => structuredClone(state.project), hydrateProject: (state, project) => structuredClone(project), canonicalProject: project => project,
  persistDraft() { log.push('draft'); }, scheduleSave() { log.push('save'); }, clearDraft() { log.push('clean'); }, showReason: (state, reason) => { log.push('reason ' + reason); }, refuse: () => { log.push('read-only'); return true; },
  renderToolbar() {}, renderInspector() {}, renderUI() {}, updateTransform() {}, retryArtwork() {}, T: () => ({ render() {}, validTimeline: project => project.volume <= 9 })
});
const studio = extra => Object.assign({ project: { volume: 1 }, savedProject: { volume: 1 }, projectEpoch: 1, history: [], redo: ['later'], revision: 0, frame: 0, dirty: false, q: () => null }, extra);
let w = studio();
let g = P.gesture(w);
[2, 3, 4].forEach(volume => { if (!g.live(project => { project.volume = volume; return true; })) throw new Error('live refused ' + volume); });
eq([w.project.volume, w.history.length, w.dirty], [4, 0, true], 'live shows the value and keeps no step yet');
eq([g.commit(), w.history, w.redo, w.dirty, log.splice(0)], [true, [{ volume: 1 }], [], true, ['draft', 'save']], 'commit: one step, one save');
eq([g.live(() => true), g.commit(), w.history.length], [false, false, 1], 'a finished gesture stays finished');
w = studio(); g = P.gesture(w);
g.live(project => { project.volume = 5; return true; }); g.cancel();
eq([w.project, w.history.length, w.redo, w.dirty], [{ volume: 1 }, 0, ['later'], false], 'cancel puts everything back');
log.length = 0;
w = studio(); g = P.gesture(w);
g.live(project => { project.volume = 6; return true; }); g.live(project => { project.volume = 1; return true; });
eq([g.commit(), w.history.length, w.redo, w.dirty], [false, 0, ['later'], false], 'back at the start: no step');
log.length = 0;
w = studio(); g = P.gesture(w);
eq([g.live(project => { project.volume = 7; return 'too loud'; }), g.live(project => { project.volume = 8; return 'too loud'; }), w.project, log.splice(0)], [false, false, { volume: 1 }, ['reason too loud']], 'a refused value is taken back and explained once');
w = studio({ readonly: true }); g = P.gesture(w);
eq([g.live(project => { project.volume = 2; return true; }), g.commit(), w.project, w.history.length, w.dirty, log.splice(0)], [false, false, { volume: 1 }, 0, false, ['read-only']], 'read-only');
w = studio(); g = P.gesture(w);
g.live(project => { project.volume = 2; return true; }); w.projectEpoch++; w.project = { volume: 3 };
eq([g.commit(), w.project, w.history.length], [false, { volume: 3 }, 0], 'another project was opened meanwhile');

// ---- The choices a viewer keeps ----
const KEY = 'aurago.videoStudio.view';
const base = JSON.stringify(P.readView());
const plain = JSON.parse(base);
eq([plain.v, plain.lib, plain.insp, plain.libOpen, plain.inspOpen, plain.ltab, plain.linked, plain.itab, plain.colourScopes], [1, null, null, true, true, 'media', true, { video: 'picture', title: 'text', image: 'picture', audio: 'sound' }, ['waveform', 'parade', 'vector']], 'nothing kept yet');
['{', 'null', '7', '[]', '"x"', '{}', '{"lib":"wide","insp":-4,"folds":[1],"itab":{"video":7},"libOpen":"no","ltab":"nowhere","guides":3,"colourScopes":{},"sort":"<b>"}'].forEach(value => { stored[KEY] = value; eq(JSON.stringify(P.readView()), base, 'damaged: ' + value); });
stored[KEY] = JSON.stringify({ lib: 300, insp: 5000, folds: { grade: true, broken: 'x' }, itab: { video: 'colour' }, libOpen: false, ltab: 'effects', linked: false, guides: { safe: true, title: 1 }, colourScopes: ['vector', 'vector', 5] });
const kept = P.readView();
eq([kept.lib, kept.insp, kept.folds, kept.itab.video, kept.itab.audio, kept.libOpen, kept.ltab, kept.linked, kept.guides, kept.colourScopes], [300, null, { grade: true }, 'colour', 'sound', false, 'effects', false, { safe: true, title: false, centre: false }, ['vector']], 'good fields stay, damaged ones fall back one by one');
eq([P.unlinked({ view: kept }, false), P.unlinked({ view: plain }, false), P.unlinked({ view: plain }, true), P.unlinked({}, false)], [true, false, true, false], 'unlinked');
const v = { view: P.readView() };
v.view.lib = 222;
P.saveView(v);
eq(JSON.parse(stored[KEY]).lib, 300, 'the choices are written a moment later');
setTimeout(() => { eq([JSON.parse(stored[KEY]).lib, JSON.stringify(P.readView()) === JSON.stringify(v.view)], [222, true], 'and read back as they were'); console.log('video studio shell ok'); }, 700);
`

// No container of the frame may scroll by itself: with overflow: hidden, focus() and scrollIntoView() still move it and cut off the
// library tabs and the monitor bar. Only the lists inside the regions scroll.
func TestVideoStudioFrameNeverScrolls(t *testing.T) {
	t.Parallel()
	source, err := os.ReadFile(filepath.Join("css", "desktop-app-video-studio.css"))
	if err != nil {
		t.Fatal(err)
	}
	css := regexp.MustCompile(`(?s)/\*.*?\*/`).ReplaceAllString(string(source), "")
	clipped := map[string]bool{}
	for _, rule := range regexp.MustCompile(`([^{}]+)\{([^{}]*)\}`).FindAllStringSubmatch(css, -1) {
		overflow := regexp.MustCompile(`(?:^|[;\s])overflow(?:-[xy])?\s*:\s*([a-z ]+)`).FindStringSubmatch(rule[2])
		if overflow == nil {
			continue
		}
		for _, selector := range strings.Split(rule[1], ",") {
			selector = strings.TrimSpace(selector)
			switch strings.TrimSpace(overflow[1]) {
			case "clip":
				clipped[selector] = true
			default:
				if videoStudioFrame[selector] {
					t.Errorf("%s has overflow: %s; a frame container needs overflow: clip", selector, overflow[1])
				}
			}
		}
	}
	for selector := range videoStudioFrame {
		if !clipped[selector] {
			t.Errorf("%s is not clipped (overflow: clip)", selector)
		}
	}
}

var videoStudioFrame = map[string]bool{
	".vs-app": true, ".vs-workspace": true, ".vs-library": true, ".vs-panel": true, ".vs-center": true, ".vs-inspector": true, ".vs-timeline-panel": true,
	".vs-looks": true, ".vs-scope-panel": true, ".vs-deck": true, ".vs-export-form": true, ".vs-queue": true, ".vs-plan": true,
}
