package ui

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// runStorymakerCoreScript runs a Node script against the real core module. The script gets the modules folder as its first
// argument and prints okLine when every check passed.
func runStorymakerCoreScript(t *testing.T, script, okLine string) {
	t.Helper()
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node not available")
	}
	file := filepath.Join(t.TempDir(), "storymaker-core-check.js")
	if err := os.WriteFile(file, []byte(script), 0o600); err != nil {
		t.Fatal(err)
	}
	dir, _ := filepath.Abs(filepath.Join("js", "desktop", "apps"))
	out, err := exec.Command(node, file, dir).CombinedOutput()
	if err != nil {
		t.Fatalf("node check failed: %v\n%s", err, out)
	}
	if !strings.Contains(string(out), okLine) {
		t.Fatalf("unexpected output:\n%s", out)
	}
}

// The undo history of the core module: single steps, a burst of typing as one step, the redo stack and the limit.
func TestStorymakerHistoryInNode(t *testing.T) {
	t.Parallel()
	runStorymakerCoreScript(t, storymakerHistoryScript, "storymaker history ok")
}

const storymakerHistoryScript = `
'use strict';
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const dir = process.argv[2];
const context = { console, setTimeout, clearTimeout, __now: 1000 };
context.globalThis = context; context.window = context;
context.document = { documentElement: { lang: 'en' } };
vm.createContext(context);
vm.runInContext('Date.now = () => __now;', context);
vm.runInContext(fs.readFileSync(path.join(dir, 'storymaker-core.js'), 'utf8'), context, { filename: 'storymaker-core.js' });
const S = context.StorymakerParts;
const eq = (a, b, what) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(what + ': got ' + x + ', want ' + y); };
const tick = ms => { context.__now += ms; };

// Nothing to undo or redo in an empty history.
const h = S.createHistory();
eq([h.canUndo(), h.canRedo(), h.undo('x'), h.redo('x')], [false, false, '', ''], 'an empty history answers nothing');

// An edit without a key is a step of its own, and undo walks back through them.
h.record('a'); tick(1); h.record('b');
eq([h.canUndo(), h.canRedo()], [true, false], 'two edits are two steps');
eq(h.undo('c'), 'b', 'the first undo goes back one step');
eq(h.undo('b'), 'a', 'the second undo goes back to the start');
eq([h.undo('a'), h.canUndo()], ['', false], 'the third undo has nothing left');
eq([h.canRedo(), h.redo('a'), h.redo('b'), h.redo('c')], [true, 'b', 'c', ''], 'redo walks forward again');

// A burst of typing in one field is one step while the keys follow each other inside the window.
const t = S.createHistory();
t.record('v0', 'typing:s1'); tick(500); t.record('v1', 'typing:s1'); tick(500); t.record('v2', 'typing:s1');
eq(t.undo('v3'), 'v0', 'three keystrokes in 1000 ms are one step');
eq([t.canRedo(), t.canUndo()], [true, false], 'the burst left one step and one redo');
// An undo ends the burst: the next keystroke is a new step, and a new edit drops the redo steps.
t.record('v0', 'typing:s1');
eq([t.canRedo(), t.undo('v1')], [false, 'v0'], 'a new edit after an undo is a step and drops the redo');

// The window ends exactly at mergeMs: 900 ms later the same key is a step of its own.
const w = S.createHistory();
w.record('a', 'k'); tick(899); w.record('b', 'k');
eq(w.undo('c'), 'a', '899 ms after the last keystroke is still the same step');
tick(900); w.record('c', 'k');
eq(w.undo('d'), 'c', '900 ms after the last keystroke starts a new step');

// Two fields, and a key-less edit, never merge.
const m = S.createHistory();
m.record('a', 'k1'); tick(10); m.record('b', 'k2'); tick(10); m.record('c'); tick(10); m.record('d');
eq([m.undo('e'), m.undo('d'), m.undo('c'), m.undo('b')], ['d', 'c', 'b', 'a'], 'other keys and key-less edits are steps of their own');

// The limit keeps the newest steps.
const l = S.createHistory(2, 900);
l.record('a'); l.record('b'); l.record('c');
eq([l.undo('d'), l.undo('e'), l.undo('f')], ['c', 'b', ''], 'a history of two keeps the last two steps');

// A cleared history forgets both stacks.
const c = S.createHistory();
c.record('a', 'k'); c.undo('b'); c.clear();
eq([c.canUndo(), c.canRedo(), c.undo('a'), c.redo('a')], [false, false, '', ''], 'clear forgets both stacks');

// Without arguments: 100 steps and the 900 ms window.
const d = S.createHistory(0, 0);
d.record('a', 'k'); tick(100); d.record('b', 'k');
eq(d.undo('c'), 'a', 'the default window merges a burst');
for (let i = 0; i < 101; i++) d.record('s' + i);
let steps = 0;
while (d.undo('now') !== '') steps++;
eq(steps, 100, 'the default limit is 100 steps');

console.log('storymaker history ok');
`

// The tablist helper of the core module on a small stand-in for the DOM: ids, aria wiring, the roving tabindex, the keyboard
// and the difference between mark, select and a quiet select.
func TestStorymakerTabsInNode(t *testing.T) {
	t.Parallel()
	runStorymakerCoreScript(t, storymakerTabsScript, "storymaker tabs ok")
}

const storymakerTabsScript = `
'use strict';
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const dir = process.argv[2];

class FakeNode {
  constructor(tag) { this.tag = tag; this.kids = []; this.parent = null; this.attrs = {}; this.dataset = {}; this.handlers = {}; this.style = { setProperty() {} }; this.ownText = ''; this.className = ''; this.tabIndex = -1; }
  get id() { return this.attrs.id || ''; }
  set id(value) { this.attrs.id = String(value); }
  get firstChild() { return this.kids[0] || null; }
  appendChild(kid) { if (kid.parent) kid.parent.removeChild(kid); kid.parent = this; this.kids.push(kid); return kid; }
  removeChild(kid) { this.kids.splice(this.kids.indexOf(kid), 1); kid.parent = null; return kid; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  getAttribute(name) { return name in this.attrs ? this.attrs[name] : null; }
  removeAttribute(name) { delete this.attrs[name]; }
  get textContent() { return this.kids.length ? this.kids.map(kid => kid.textContent).join('') : this.ownText; }
  set textContent(next) { this.kids = []; this.ownText = String(next); }
  addEventListener(type, fn) { (this.handlers[type] = this.handlers[type] || []).push(fn); }
  focus() { document.activeElement = this; }
  fire(type, event) {
    const e = Object.assign({ type, target: this, prevented: false, preventDefault() { this.prevented = true; } }, event || {});
    (this.handlers[type] || []).slice().forEach(fn => fn(e));
    return e;
  }
}
const document = {
  activeElement: null,
  createElement: tag => new FakeNode(tag),
  createElementNS: (ns, tag) => new FakeNode(tag),
  createTextNode: text => { const node = new FakeNode('#text'); node.ownText = String(text); return node; },
  documentElement: { lang: 'en' }
};
const context = { console, setTimeout, clearTimeout, document };
context.globalThis = context; context.window = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(dir, 'storymaker-core.js'), 'utf8'), context, { filename: 'storymaker-core.js' });
const S = context.StorymakerParts;
const eq = (a, b, what) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(what + ': got ' + x + ', want ' + y); };

const domId = suffix => 'stm-x-' + suffix;
const panels = { a: new FakeNode('section'), b: new FakeNode('section'), c: new FakeNode('section') };
const picked = [];
const tabs = S.createTabs(domId, {
  hook: 'side-tab', label: 'Panels', className: 'stm-tabs-small', current: 'b',
  tabs: [
    { name: 'a', label: 'Scene', glyph: 'sliders', panel: panels.a },
    { name: 'b', label: 'Library', glyph: 'box', panel: panels.b },
    { name: 'c', label: 'Voice', glyph: 'user', panel: panels.c }
  ]
}, name => picked.push(name));
const [a, b, c] = tabs.buttons;

// The list and the tabs: roles, names, the hook and the extra class.
eq(tabs.el.tag, 'div', 'the list is a div');
eq([tabs.el.getAttribute('role'), tabs.el.getAttribute('aria-label'), tabs.el.className], ['tablist', 'Panels', 'stm-tabs stm-tabs-small'], 'the tablist carries its role, name and class');
eq(tabs.buttons.map(button => button.tag), ['button', 'button', 'button'], 'every tab is a button');
eq(tabs.buttons.map(button => button.getAttribute('role')), ['tab', 'tab', 'tab'], 'every tab has the tab role');
eq(tabs.buttons.map(button => button.getAttribute('title')), ['Scene', 'Library', 'Voice'], 'the label is the title');
eq(tabs.buttons.map(button => button.dataset.stm), ['side-tab', 'side-tab', 'side-tab'], 'the hook is the data-stm of every tab');
eq(tabs.buttons.map(button => button.dataset.tab), ['a', 'b', 'c'], 'the name is the data-tab');
eq(tabs.buttons.map(button => button.id), ['stm-x-side-tab-tab-a', 'stm-x-side-tab-tab-b', 'stm-x-side-tab-tab-c'], 'ids come from domId');
eq(tabs.buttons.map(button => button.getAttribute('aria-controls')), ['stm-x-side-tab-panel-a', 'stm-x-side-tab-panel-b', 'stm-x-side-tab-panel-c'], 'every tab controls its panel');
eq(tabs.buttons.map(button => button.textContent), ['Scene', 'Library', 'Voice'], 'the label is the text');
eq(tabs.buttons.map(button => button.kids[0].tag), ['svg', 'svg', 'svg'], 'the glyph is an icon');
eq([panels.a.id, panels.a.getAttribute('role'), panels.a.getAttribute('aria-labelledby')], ['stm-x-side-tab-panel-a', 'tabpanel', a.id], 'the panel is wired to its tab');

// The start: only the current tab is selected and in the tab order.
eq(tabs.buttons.map(button => button.getAttribute('aria-selected')), ['false', 'true', 'false'], 'the current tab is selected');
eq(tabs.buttons.map(button => button.tabIndex), [-1, 0, -1], 'only the current tab is in the tab order');
eq(picked, [], 'building the list selects nothing');

// mark moves the selection without telling the caller.
tabs.mark('c');
eq([a.getAttribute('aria-selected'), c.getAttribute('aria-selected')], ['false', 'true'], 'mark selects');
eq([a.tabIndex, b.tabIndex, c.tabIndex], [-1, -1, 0], 'mark moves the tab order');
eq(picked, [], 'mark tells nobody');

// A click selects and tells the caller.
b.fire('click');
eq([picked, b.getAttribute('aria-selected'), b.tabIndex], [['b'], 'true', 0], 'a click selects and tells');

// A quiet select moves the selection without telling the caller.
tabs.select('a', true);
eq([picked, a.getAttribute('aria-selected'), a.tabIndex], [['b'], 'true', 0], 'a quiet select tells nobody');
tabs.select('a');
eq(picked, ['b', 'a'], 'select tells the caller');

// The keyboard: arrows, Home and End move the focus and the selection; other keys and modifiers do nothing.
const press = (key, extra) => tabs.el.fire('keydown', Object.assign({ key }, extra || {}));
const on = button => document.activeElement === button;
a.focus();
eq(press('ArrowRight').prevented, true, 'an arrow key is handled');
eq([on(b), picked], [true, ['b', 'a', 'b']], 'ArrowRight moves to the next tab');
press('ArrowDown');
eq(on(c), true, 'ArrowDown moves to the next tab');
press('ArrowRight');
eq(on(a), true, 'ArrowRight wraps around');
press('ArrowLeft');
eq(on(c), true, 'ArrowLeft wraps around');
press('ArrowUp');
eq(on(b), true, 'ArrowUp moves to the previous tab');
press('Home');
eq([on(a), a.getAttribute('aria-selected')], [true, 'true'], 'Home goes to the first tab');
press('End');
eq([on(c), c.getAttribute('aria-selected')], [true, 'true'], 'End goes to the last tab');
eq(picked.length, 9, 'every handled key told the caller once');

const before = picked.length;
eq(press('ArrowLeft', { altKey: true }).prevented, false, 'a key with Alt is not handled');
press('ArrowLeft', { ctrlKey: true });
press('x');
eq([on(c), picked.length], [true, before], 'modifiers and other keys change nothing');

// A key that reaches the list while no tab has the focus does nothing.
document.activeElement = null;
eq([press('ArrowRight').prevented, picked.length], [false, before], 'a key without a focused tab is not handled');

// A tab without a panel has no aria-controls, and a list without an extra class has only stm-tabs.
const single = S.createTabs(domId, { hook: 'tab', label: 'Storymaker', current: 'stage', tabs: [{ name: 'stage', label: 'Stage', panel: new FakeNode('div') }, { name: 'code', label: 'Code' }] }, () => {});
eq([single.buttons[0].getAttribute('aria-controls'), single.buttons[1].getAttribute('aria-controls')], ['stm-x-tab-panel-stage', null], 'only a tab with a panel controls one');
eq([single.el.className, single.buttons[1].getAttribute('aria-selected'), single.buttons[1].tabIndex], ['stm-tabs', 'false', -1], 'the plain list and its second tab');

console.log('storymaker tabs ok');
`
