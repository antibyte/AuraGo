const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

// package.json has "type": "module": run the UMD source in a vm with a fake module, like workspace-model.test.cjs.
const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'layout-model.js'), 'utf8'), { module: mod, window: {} });
const M = mod.exports;
const json = value => JSON.parse(JSON.stringify(value));
const deepEq = (a, b, m) => assert.deepEqual(json(a), json(b), m);

function storage(entries) {
    const data = new Map(Object.entries(entries));
    const writes = [];
    return { writes, getItem: k => (data.has(k) ? data.get(k) : null), setItem: k => writes.push(k), removeItem: k => writes.push(k) };
}

// What the released version 1 writes: saveState() mirrors every default into the stored state.
const V1_UNTOUCHED = {
    openTabs: [{ path: '/workspace/main.go' }], activeTabIndex: 0, sidebarVisible: true, sidebarWidth: 280, terminalVisible: true,
    panelVisible: true, activePanel: 'terminal', sidebarView: 'explorer', terminalHeight: 220, recentFiles: ['/workspace/main.go'], split: null
};

test('a first start opens the right dock only in a roomy window', () => {
    assert.equal(M.defaults(1280).layouts.code.right.open, true);
    assert.equal(M.defaults(1180).layouts.code.right.open, true);
    assert.equal(M.defaults(1179).layouts.code.right.open, false);
    assert.equal(M.defaults().layouts.code.right.open, false, 'a window that is not measured yet counts as small');
    deepEq(M.defaults(1600).layouts.code, {
        left: { open: true, view: 'files', size: 264 }, right: { open: true, view: 'aura', size: 348 }, bottom: { open: true, view: 'terminal', size: 214 }
    });
    deepEq(M.defaults(1600).layouts.review, {
        left: { open: true, view: 'git', size: 304 }, right: { open: false, view: 'aura', size: 348 }, bottom: { open: true, view: 'git-history', size: 232 }
    });
});

test('an untouched version 1 state migrates to the new defaults and keeps its tabs', () => {
    const stored = M.migrate(V1_UNTOUCHED, null, 1600);
    deepEq(M.sanitize(stored, 1600), M.defaults(1600), 'mirrored defaults are no choice of the user');
    deepEq(stored.openTabs, V1_UNTOUCHED.openTabs);
    assert.equal(stored.activeTabIndex, 0);
    deepEq(stored.recentFiles, V1_UNTOUCHED.recentFiles);
    assert.equal('editorFontSize' in stored, false);
});

test('choices made in version 1 survive', () => {
    const stored = M.migrate({
        ...V1_UNTOUCHED, sidebarVisible: false, sidebarWidth: 410, sidebarView: 'outline', panelVisible: false, activePanel: 'problems',
        terminalHeight: 333, editorFontSize: 16, editorZoomExplicit: true, split: { mode: 'right', ratio: 0.4 }
    }, { viewport: 'full', width: 900 }, 1600);
    const { code } = stored.layouts;
    deepEq(code.left, { open: false, view: 'files', size: 410 });
    deepEq(code.bottom, { open: false, view: 'problems', size: 333 });
    assert.equal(code.right.size, 640, 'the preview width is cut to the limit of the dock');
    assert.equal(stored.sections.outline, true);
    assert.equal(stored.editorFontSize, 16);
    assert.equal(stored.editorZoomExplicit, true);
    deepEq(stored.split, { mode: 'right', ratio: 0.4 });
});

test('older version 1 states: terminal visibility, narrow sidebar and mirrored font sizes', () => {
    const { panelVisible, activePanel, ...beforePanels } = V1_UNTOUCHED;
    assert.equal(M.migrate({ ...beforePanels, terminalVisible: false }, null, 1600).layouts.code.bottom.open, false);
    assert.equal(M.migrate({ ...V1_UNTOUCHED, terminalVisible: false }, null, 1600).layouts.code.bottom.open, true, 'panelVisible wins');
    assert.equal(M.migrate({ sidebarWidth: 180 }, null, 1600).layouts.code.left.size, 200);
    for (const size of [11, 12]) assert.equal('editorFontSize' in M.migrate({ editorFontSize: size }, null, 1600), false, 'default ' + size);
    assert.equal(M.migrate({ editorFontSize: 12, editorZoomExplicit: true }, null, 1600).editorFontSize, 12);
    assert.equal(M.migrate({ editorFontSize: 14 }, null, 1600).editorFontSize, 14);
    assert.equal(M.migrate({ editorFontSize: 90 }, null, 1600).editorFontSize, 24);
});

test('damaged input falls back field by field', () => {
    for (const raw of [null, undefined, 7, 'x', [], { layouts: null }, { layouts: [] }, { layouts: { code: 'x' } }]) {
        deepEq(M.sanitize(raw, 1600), M.defaults(1600), JSON.stringify(raw));
    }
    const model = M.sanitize({
        v: 2, layout: 'nope', scene: 'start', overlay: { left: true }, sections: { outline: 'yes', timeline: true, 'bad id': true },
        layouts: { code: { left: { open: 'yes', view: 'todo', size: 'wide' }, right: { open: true, view: '<b>', size: 9999 }, bottom: { size: -5, view: 'ports' } }, debug: 3 }
    }, 1000);
    assert.equal(model.layout, 'code');
    deepEq(model.layouts.code.left, { open: true, view: 'todo', size: 264 });
    deepEq(model.layouts.code.right, { open: true, view: 'aura', size: 640 });
    deepEq(model.layouts.code.bottom, { open: true, view: 'ports', size: 120 });
    deepEq(model.sections, { ...M.defaults(1600).sections, outline: true, timeline: true });
    assert.equal(model.scene, '');
    deepEq(model.overlay, { left: false, right: false });
    for (const v1 of [null, 'x', [], { openTabs: 'x', recentFiles: 3, activeTabIndex: 'a', split: 'x', sidebarWidth: null, terminalHeight: {} }]) {
        const stored = M.migrate(v1, 'broken', 1600);
        deepEq([stored.openTabs, stored.recentFiles, stored.activeTabIndex, stored.split], [[], [], -1, null]);
        deepEq(stored.layouts, M.defaults(1600).layouts);
    }
});

test('readState prefers version 2, migrates version 1 and never writes', () => {
    const v1 = JSON.stringify({ ...V1_UNTOUCHED, sidebarWidth: 333 });
    const v2 = JSON.stringify(M.serialize(M.setLayout(M.defaults(1600), 'review')));
    const both = storage({ [M.LEGACY_STATE_KEY]: v1, [M.STATE_KEY]: v2 });
    assert.equal(M.readState(both, 1600).layout, 'review');
    const old = storage({ [M.LEGACY_STATE_KEY]: v1, [M.PREVIEW_PREFS_KEY]: '{"viewport":"full","width":500}' });
    assert.equal(M.readState(old, 1600).layouts.code.left.size, 333);
    assert.equal(M.readState(old, 1600).layouts.code.right.size, 500);
    assert.equal(M.readState(storage({ [M.STATE_KEY]: '{"v":2,', [M.LEGACY_STATE_KEY]: v1 }), 1600).layouts.code.left.size, 333, 'cut off version 2');
    assert.equal(M.readState(storage({}), 1600), null);
    assert.equal(M.readState({ getItem() { throw new Error('storage is off'); } }, 1600), null);
    deepEq([both.writes, old.writes], [[], []]);
});

test('a wished view that is missing resolves to the first available one and stays stored', () => {
    const model = M.show(M.defaults(1600), 'bottom', 'tests');
    assert.equal(M.resolveView(model, 'bottom', ['terminal', 'problems']), 'terminal');
    assert.equal(model.layouts.code.bottom.view, 'tests');
    assert.equal(M.resolveView(model, 'bottom', ['terminal', 'tests']), 'tests');
    assert.equal(M.resolveView(model, 'bottom', []), null);
    const reloaded = M.sanitize(json(M.serialize(model)), 1600);
    assert.equal(reloaded.layouts.code.bottom.view, 'tests');
});

test('show, hide and toggle are pure and report "no change" by reference', () => {
    const model = M.defaults(1600);
    const before = JSON.stringify(model);
    const hidden = M.hide(model, 'left');
    assert.equal(M.isVisible(hidden, 'left'), false);
    assert.equal(M.hide(hidden, 'left'), hidden);
    assert.equal(M.show(model, 'left', 'files'), model);
    assert.equal(M.show(model, 'top', 'files'), model);
    const search = M.show(hidden, 'left', 'search');
    deepEq([M.isVisible(search, 'left'), M.dockState(search, 'left').view], [true, 'search']);
    assert.equal(M.dockState(M.show(M.hide(search, 'left'), 'left'), 'left').view, 'search', 'without a view the last one returns');
    assert.equal(M.isVisible(M.toggle(model, 'bottom'), 'bottom'), false);
    assert.equal(JSON.stringify(model), before);
});

test('every layout keeps its own arrangement', () => {
    let model = M.setSize(M.show(M.defaults(1600), 'left', 'search'), 'left', 400);
    model = M.setLayout(model, 'review');
    deepEq([M.dockState(model, 'left').view, M.dockState(model, 'left').size], ['git', 304]);
    model = M.setLayout(M.hide(model, 'bottom'), 'code');
    deepEq(M.dockState(model, 'left'), { open: true, view: 'search', size: 400 });
    assert.equal(M.isVisible(model, 'bottom'), true);
    assert.equal(M.setLayout(model, 'zen'), model);
    assert.equal(M.defaultSize('review', 'left'), 304);
});

test('window modes: the right dock overlays below 900 px, both side docks below 640 px', () => {
    deepEq([1600, 900, 899, 640, 639, 0, undefined].map(M.mode),
        ['wide', 'wide', 'overlay-right', 'overlay-right', 'overlay-sides', 'wide', 'wide']);
    let model = M.defaults(1600);
    assert.equal(M.isVisible(model, 'right', M.mode(800)), false, 'the wide arrangement never covers the code of a narrow window');
    model = M.toggle(model, 'right', M.mode(800));
    assert.equal(M.isVisible(model, 'right', M.mode(800)), true);
    model = M.show(model, 'left', 'search', M.mode(500));
    deepEq(model.overlay, { left: true, right: false }, 'one overlay at a time');
    deepEq([M.dockState(model, 'left').view, M.dockState(model, 'right').open], ['search', true]);
    const closed = M.closeOverlays(model);
    deepEq(closed.overlay, { left: false, right: false });
    assert.equal(M.closeOverlays(closed), closed);
    assert.equal('overlay' in M.serialize(model), false);
});

test('a small window shrinks right, then left, and the sizes come back', () => {
    const model = M.setSize(M.setSize(M.defaults(1600), 'right', 600), 'left', 500);
    const sizes = (width, height = 900) => { const f = M.fit(model, width, height); return [f.left.size, f.right.size]; };
    deepEq(sizes(1600), [500, 600]);
    deepEq(sizes(1300), [500, 412]);
    deepEq(sizes(1100), [432, 280]);
    deepEq(sizes(900), [232, 280]);
    for (let width = 640; width <= 2000; width += 7) {
        const f = M.fit(model, width, 900);
        const beside = ['left', 'right'].filter(dock => f[dock].visible && !f[dock].overlay).reduce((sum, dock) => sum + f[dock].size + 6, 44 + 12);
        assert.ok(width - beside >= 320, 'the editor keeps 320 px at ' + width + ', has ' + (width - beside));
    }
    deepEq([M.dockState(model, 'left').size, M.dockState(model, 'right').size], [500, 600]);
    assert.equal(M.fit(M.hide(model, 'left'), 1600, 900).left.size, 0);
});

test('bottom dock and overlays stay inside the window', () => {
    const model = M.setSize(M.defaults(1600), 'bottom', 900);
    assert.equal(M.fit(model, 1600, 1000).bottom.size, 700);
    assert.equal(M.fit(model, 1600, 500).bottom.size, 350);
    assert.equal(M.fit(model, 1600, 150).bottom.size, 105, 'a very low window: the share wins over the minimum');
    const phone = M.fit(M.show(M.defaults(390), 'right', 'aura', M.mode(390)), 390, 800);
    deepEq([phone.right.visible, phone.right.overlay, phone.left.visible], [true, true, false]);
    assert.ok(44 + 6 + phone.right.size + 6 + 24 <= 390, 'overlay is ' + phone.right.size);
    // An overlay dock is wide enough to read, whatever the dock measures beside the editor, and the size stays the user's.
    const files = M.show(M.defaults(390), 'left', 'files', 'overlay-sides');
    deepEq([M.fit(files, 639, 700).left.size, M.fit(files, 390, 700).left.size, M.fit(files, 358, 700).left.size], [320, 310, 278]);
    assert.equal(M.dockState(files, 'left').size, 264);
});

test('the bottom dock gives way to ten lines of code, and the user keeps the size', () => {
    const model = M.defaults(800);
    const room = height => M.fit(model, 800, height, { gap: 6, editorHeight: 270 }).bottom;
    deepEq([room(900).size, room(420).size, room(359).size, room(300).size], [214, 144, 83, 76]);
    assert.ok(room(359).min <= room(359).size && room(359).max === 83, 'its handle cannot go further');
    assert.equal(M.dockState(model, 'bottom').size, 214);
});

test('who asks for a view sees it: what lies over it closes', () => {
    const narrow = M.mode(390);
    const preview = M.show(M.defaults(390), 'right', 'preview', narrow);
    const problems = M.show(preview, 'bottom', 'problems', narrow);
    deepEq([problems.overlay, M.isVisible(problems, 'bottom', narrow)], [{ left: false, right: false }, true]);
    assert.equal(M.dockState(problems, 'right').view, 'preview');
    const wide = M.show(M.defaults(1600), 'bottom', 'problems', M.mode(1600));
    assert.equal(M.isVisible(wide, 'right', M.mode(1600)), true);
});

test('a drag stops where the other dock and the editor need their space', () => {
    const model = M.defaults(1200);
    const bounds = { width: 1200, height: 800 };
    const range = M.sizeRange(model, 'left', bounds);
    deepEq(range, { min: 200, max: 520 });
    const narrow = { width: 1000, height: 800 };
    const wideRight = M.setSize(M.show(model, 'right'), 'right', 5000, narrow);
    assert.equal(M.dockState(wideRight, 'right').size, 348);
    deepEq([M.fit(wideRight, 1000, 800).left.size, M.fit(wideRight, 1000, 800).right.size], [264, 348], 'what the drag stored is what is drawn');
    const wideLeft = M.setSize(wideRight, 'left', 5000, narrow);
    deepEq([M.fit(wideLeft, 1000, 800).left.size, M.fit(wideLeft, 1000, 800).right.size], [332, 280], 'the right dock gives way');
    assert.equal(M.setSize(model, 'left', 'x', bounds), model);
    assert.equal(M.dockState(M.setSize(model, 'bottom', 5000, bounds), 'bottom').size, 560);
    assert.equal(M.dockState(M.setSize(model, 'left', 1, bounds), 'left').size, 200);
});

test('the start page hides the docks and gives them back', () => {
    const wide = M.MODES.wide;
    const start = M.setScene(M.hide(M.defaults(1600), 'bottom'), 'start');
    deepEq(M.DOCKS.map(dock => M.isVisible(start, dock, wide)), [false, false, false]);
    const opened = M.show(start, 'bottom', 'terminal', wide);
    deepEq(M.DOCKS.map(dock => M.isVisible(opened, dock, wide)), [false, false, true]);
    deepEq(M.DOCKS.map(dock => M.isVisible(M.setScene(opened, ''), dock, wide)), [true, true, true], 'the opened dock stays');
    const closedAgain = M.setScene(M.hide(opened, 'bottom', wide), '');
    deepEq(M.DOCKS.map(dock => M.isVisible(closedAgain, dock, wide)), [true, true, false], 'the old arrangement returns');
    const review = M.setLayout(start, 'review');
    deepEq([review.scene, review.layout, M.isVisible(review, 'left', wide)], ['', 'review', true]);
    assert.equal(M.setLayout(start, 'code').scene, '', 'the current layout also leaves the start page');
    assert.equal('scene' in M.serialize(start), false);
});

test('sections open and close by name', () => {
    const model = M.defaults(1600);
    assert.equal(M.setSection(model, 'timeline', true).sections.timeline, true);
    assert.equal(M.setSection(model, 'outline', true), model);
    assert.equal(M.setSection(model, 'no good', true), model);
});
