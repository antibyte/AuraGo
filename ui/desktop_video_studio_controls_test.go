package ui

import (
	"os/exec"
	"testing"
)

// The shared controls run in Node without a page: numbers, key caps, ranking and slider fill are plain functions, the menu
// gets a small stand-in for the document.
const videoStudioControlsPrelude = `
const assert = require('node:assert/strict');
global.window = {};
const words = {keyCtrl: 'Strg', keyShift: 'Umschalt'};
window.VideoStudioParts = {tr: (s, key, english) => words[key] || english, esc: (s, value) => String(value), icon: name => '<svg data-i="' + name + '"></svg>', uiLocale: () => 'de'};
const P = window.VideoStudioParts, s = {};
`

func runVideoStudioControlsScript(t *testing.T, script string) {
	t.Helper()
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("Node.js required for Video Studio control checks")
	}
	if output, err := exec.Command(node, "-e", videoStudioControlsPrelude+script).CombinedOutput(); err != nil {
		t.Fatalf("control checks: %v\n%s", err, output)
	}
}

func TestVideoStudioControlValues(t *testing.T) {
	runVideoStudioControlsScript(t, `
require('./js/desktop/apps/video-studio-time.js');
require('./js/desktop/apps/video-studio-rows.js');
const R = P.rows, spec = {min: 0, max: 100, step: 0.5}, spin = {min: -180, max: 180, step: 1};
// A dragged value moves one step per pixel, five with Shift, a fifth with Alt.
const drag = (start, pixels, limits, keys) => { let way = 0; for (let i = 0; i < Math.abs(pixels); i++) way = R.travel(way, Math.sign(pixels), start, limits, keys); return R.snap(start + way, limits); };
assert.equal(drag(50, -10, spec), 45);
assert.equal(drag(0, 10, spin, {shiftKey: true}), 50);
assert.equal(drag(50, 20, spin, {altKey: true}), 54, 'slow single pixels add up');
// The way stops at the limit, so the way back answers at once.
assert.equal(R.travel(R.travel(0, 500, 90, spec), -4, 90, spec), 8);
assert.equal(R.snap(120, spec), 100);
assert.equal(R.snap(33.3, {min: 5, max: 100, step: 1}), 33);
assert.equal(R.snap(0.123456, {min: 0, max: 1, step: 0.001}), 0.123);
assert.equal(R.snap(99, {min: 0, max: 10, step: 3}), 9, 'the last step that fits');
// Typed numbers: comma or point, any minus, a unit behind them.
for (const [text, want] of [['1,5', 1.5], ['1.5', 1.5], ['−12,6', -12.6], [' 65,0 %', 65], ['45°', 45], ['.5', 0.5], ['1.234,5', 1234.5]]) assert.equal(R.parseNumber(text, 'de', 5000), want, text);
assert.equal(R.parseNumber('5.600 K', 'de', 12000), 5600, 'grouped thousands where the control reaches that high');
assert.equal(R.parseNumber('5.600', 'de', 100), 5.6, 'and a decimal point where it does not');
assert.equal(R.parseNumber('5,600', 'en', 12000), 5600);
for (const text of ['', 'abc', '1,2,3', '--4', '5 5x5']) assert.ok(Number.isNaN(R.parseNumber(text, 'de', 100)), text);
assert.equal(R.formatNumber(1234.5, 'de', 2), '1234,5');
// The bright piece of a slider: from the default to the value on both sides, from the left end without a default inside.
assert.deepEqual(R.stretch(90, -180, 180, 0), [50, 75]);
assert.deepEqual(R.stretch(-90, -180, 180, 0), [25, 50]);
assert.deepEqual(R.stretch(31, 0, 100, 100), [0, 31]);
assert.deepEqual(R.stretch(150, 0, 200, 100, true), [0, 75], 'an amount always starts left');
const styles = {}, range = {min: '-180', max: '180', value: '90', dataset: {default: '0', field: 'rotation'}, style: {setProperty: (name, value) => { styles[name] = value; }}};
R.fill(range);
assert.match(styles['--a'], /^calc\(50\.00% \+ 0\.00px\)$/, 'the zero line is the middle of the knob at zero');
assert.match(styles['--b'], /^calc\(75\.00% \+ -2\.00px\)$/);
// Sections: a fold keeps its body in the page; without stored folds everything is open.
const view = {esc: value => value, icon: P.icon, tr: (key, english) => english};
assert.match(R.section(view, {id: 'pos', title: 'Position', reset: true}, 'BODY'), /data-sec="pos"[\s\S]*data-fold="pos" aria-expanded="true"[\s\S]*data-reset="pos"[\s\S]*<div class="vs-section-body">BODY/);
assert.match(R.section({...view, folds: {pos: false}}, {id: 'pos', title: 'Position'}, 'BODY'), /aria-expanded="false"[\s\S]*<div class="vs-section-body" hidden>BODY/);
assert.match(R.section({...view, folds: {}}, {id: 'crop', title: 'Crop', closed: true}, 'BODY'), /hidden>BODY/);
`)
}

func TestVideoStudioTooltipKeys(t *testing.T) {
	runVideoStudioControlsScript(t, `
require('./js/desktop/apps/video-studio-tips.js');
const tips = P.tips, parse = title => { const part = tips.parseTitle(s, title); return [part.text, part.keys]; };
assert.deepEqual(parse('Play (Space)')[0], 'Play');
assert.equal(parse('Play (Space)')[1].length, 1);
assert.equal(parse('Redo (Ctrl+Shift+Z)')[1].length, 3);
assert.equal(parse('Rückgängig (Strg+Z)')[1].length, 2, 'keys in the language of the page');
assert.deepEqual(parse('Split (S)'), ['Split', ['S']]);
assert.deepEqual(parse('Clip (disabled)'), ['Clip (disabled)', []], 'other brackets stay text');
assert.deepEqual(parse('Fine tune (percent of the frame)')[1], []);
// Never outside the app, never over the element or the pointer.
const app = {left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600}, size = {width: 200, height: 28};
for (const rect of [{left: 2, top: 2}, {left: 770, top: 2}, {left: 770, top: 570}, {left: 2, top: 570}, {left: 400, top: 300}]) {
	const el = {...rect, width: 28, height: 28, right: rect.left + 28, bottom: rect.top + 28}, at = tips.position(app, el, size, null);
	assert.ok(at.left >= 0 && at.left + size.width <= 800 && at.top >= 0 && at.top + size.height <= 600, JSON.stringify([rect, at]));
	assert.ok(at.top >= el.bottom || at.top + size.height <= el.top, 'beside the element: ' + JSON.stringify([rect, at]));
}
`)
}

func TestVideoStudioMenuIndexes(t *testing.T) {
	runVideoStudioControlsScript(t, `
const listeners = {}, made = [];
global.document = {activeElement: null, createElement: () => { const el = {dataset: {}, style: {}, classList: {add() {}, remove() {}, contains: () => false}, attrs: {}, setAttribute(name, value) { this.attrs[name] = value; }, addEventListener: (name, fn) => { listeners[name] = fn; },
	querySelectorAll: () => [], querySelector: () => null, contains: () => false, remove() { el.gone = true; }, getBoundingClientRect: () => ({left: 0, top: 0, width: 0, height: 0}), focus() {}, offsetWidth: 200, offsetHeight: 300}; made.push(el); return el; }};
global.ResizeObserver = class { observe() {} disconnect() {} };
window.ResizeObserver = global.ResizeObserver;
window.addEventListener = () => {};
require('./js/desktop/apps/video-studio-menus.js');
s.app = {append() {}, focus() {}, contains: () => true, getBoundingClientRect: () => ({left: 0, top: 0, width: 860, height: 640, right: 860, bottom: 640}), querySelectorAll: () => []};
const ran = [];
let on = true;
const items = [{title: 'View'}, {label: 'Grid', checked: () => on, stay: true, run: () => { on = !on; ran.push('grid'); }}, {separator: true}, {label: 'Copy', shortcut: 'Ctrl+C', run: () => ran.push('copy')}, {label: 'Paste', disabled: true, reason: 'Nothing copied', attrs: 'data-extra="1"', run: () => ran.push('paste')},
	{label: 'Label', choices: [{label: 'None', color: '', checked: true, run: () => ran.push('none')}, {label: 'Red', color: 'red', run: () => ran.push('red')}]}];
const open = () => P.openMenu(s, 850, 630, items, 'Menu', null);
open();
const menu = made[0], html = menu.innerHTML;
// Headings and separators count, so an index names the entry of the list.
assert.deepEqual([...html.matchAll(/data-menu-index="(\d+)"/g)].map(hit => Number(hit[1])), [1, 3, 4, 5, 5]);
assert.match(html, /<h3 role="presentation">View<\/h3><button type="button" role="menuitemcheckbox" data-menu-index="1" aria-checked="true"/);
assert.match(html, /Ctrl C/);
assert.match(html, /data-menu-index="4"[^>]*data-tip="Nothing copied"[^>]*data-extra="1"[^>]*disabled/);
// Kept inside the app at the lower right corner: 8 px air on every side.
assert.ok(parseInt(menu.style.left, 10) + 200 <= 852 && parseInt(menu.style.top, 10) + 300 <= 632, menu.style.left + ' ' + menu.style.top);
const press = (index, choice) => listeners.click({target: {closest: selector => (selector === '[data-menu-index]' ? {disabled: false, dataset: {menuIndex: String(index), menuChoice: choice == null ? undefined : String(choice)}} : null)}, preventDefault() {}, stopPropagation() {}});
press(1);
assert.deepEqual([ran.join(), !!menu.gone, on], ['grid', false, false], 'a check item with stay leaves the menu open');
press(3);
assert.deepEqual([ran.join(), !!menu.gone], ['grid,copy', true], 'any other item closes it first');
open();
press(5, 1);
assert.equal(ran.join(), 'grid,copy,red');
`)
}

func TestVideoStudioCommandSearch(t *testing.T) {
	runVideoStudioControlsScript(t, `
require('./js/desktop/apps/video-studio-palette.js');
const S = P.palette, entry = (label, english, words, group, quiet) => ({quiet, names: {label, english, words: words || '', group: group || 'Schnitt'}});
const list = [entry('Titelspur hinzufügen', 'Add a title track', '', 'Spur'), entry('An der Abspielposition teilen', 'Split at the playhead', 'schneiden trennen'), entry('Teil', 'Part'), entry('Größe ändern', 'Resize', '', 'Ansicht'), entry('Überblenden', 'Crossfade', 'blende', 'Übergang', true), entry('Blende', 'Fade', '', 'Übergang')];
const find = text => S.rank(list, text).flatMap(group => group.list.map(item => item.names.label));
assert.deepEqual(find('teil'), ['Teil', 'An der Abspielposition teilen'], 'the start of a name before the start of a word');
assert.deepEqual(find('split'), ['An der Abspielposition teilen'], 'the English name works on a German page');
assert.deepEqual(find('trennen'), ['An der Abspielposition teilen'], 'so do the other words');
assert.deepEqual(find('hinzufügen titel'), ['Titelspur hinzufügen'], 'words in any order');
assert.deepEqual(find('grosse'), ['Größe ändern'], 'accents and sharp s do not matter');
assert.deepEqual(find('blende'), ['Blende', 'Überblenden'], 'long families come after the plain commands');
assert.deepEqual(find('ueberblenden'), ['Überblenden'], 'umlauts typed as two letters');
assert.deepEqual(find('qqq'), []);
assert.equal(S.marked('Größe <1>', 'össe', text => text.replace(/</g, '&lt;')), 'Gr<mark>öße</mark> &lt;1>');
// Every command has a name, an action and its own id; a wrong workspace or a missing clip gives the reason as text.
const ids = P.commands.map(command => command.id);
assert.equal(new Set(ids).size, ids.length, 'ids are unique');
P.commands.forEach(command => { assert.equal(typeof command.run, 'function', command.id); assert.ok(command.label, command.id); });
const by = id => P.commands.find(command => command.id === id);
P.selectedIds = () => [];
Object.assign(s, {project: {tracks: [], markers: []}, workspace: 'plan', q: () => null});
assert.equal(S.blocked(s, by('split')), 'Only in Edit');
s.workspace = 'edit';
assert.equal(S.blocked(s, by('split')), 'No clip selected');
s.readonly = true;
assert.equal(S.blocked(s, by('split')), 'Read-only');
assert.equal(S.blocked(s, by('play')), '', 'looking stays possible');
s.project = null;
assert.equal(S.blocked(s, by('play')), 'No project');
P.commands.push({id: 'play', label: 'Another play', run() {}});
assert.equal(S.list(s).filter(command => command.id === 'play').length, 1, 'the later entry of an id wins');
`)
}
