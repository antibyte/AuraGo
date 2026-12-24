'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const loaded = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'tab-drop-model.js'), 'utf8'), { module: loaded });
const M = loaded.exports;
const json = value => JSON.parse(JSON.stringify(value));

// Tabs are plain names here; the ones in capitals have no text of their own (settings, a comparison), "HOME" needs the
// whole editor.
const rules = { alone: tab => tab === 'HOME', twice: tab => tab === tab.toLowerCase() };
const one = (active, before = null) => ({ mode: null, focus: 'primary', primary: null, secondary: null, active, before });
const two = (primary, secondary, focus = 'primary', mode = 'right') => ({ mode, focus, primary, secondary, active: focus === 'primary' ? primary : secondary, before: null });
const after = (now, tab, zone) => { const next = M.panesAfter(now, tab, zone, rules); return next && json(next); };

test('in the strip a tab lands between the others, pinned ones stay in front', () => {
    const rects = [[0, 100], [102, 200], [202, 300], [302, 400]].map(([left, right]) => ({ left, right }));
    const place = (x, from, pinned = false, pinnedCount = 0) => json(M.placeInStrip(rects, x, { from, pinned, pinnedCount }));
    assert.deepEqual(place(10, 2), { to: 0, moves: true });
    assert.deepEqual(place(60, 2), { to: 1, moves: true });
    assert.deepEqual(place(210, 2), { to: 2, moves: false }, 'where it is');
    assert.deepEqual(place(290, 2), { to: 3, moves: false }, 'behind itself is the same place');
    assert.deepEqual(place(900, 0), { to: 4, moves: true }, 'the empty strip means the end');
    assert.deepEqual(place(10, 3, false, 2), { to: 2, moves: true }, 'behind the pinned ones');
    assert.deepEqual(place(390, 0, true, 2), { to: 2, moves: true }, 'a pinned one stays with them');
    assert.deepEqual(place(5, 0, true, 1), { to: 0, moves: false });
});

test('one editor: the centre shows the tab, right and below put it beside the active one', () => {
    assert.deepEqual(after(one('a'), 'b', 'whole'), { mode: null });
    assert.equal(after(one('a'), 'a', 'whole'), null, 'it is shown already');
    assert.deepEqual(after(one('a'), 'b', 'right'), { mode: 'right', primary: 'a', secondary: 'b', focus: 'secondary' });
    assert.deepEqual(after(one('a'), 'SETTINGS', 'down'), { mode: 'down', primary: 'a', secondary: 'SETTINGS', focus: 'secondary' });
});

test('the active tab goes to the side and leaves the place to the one used before', () => {
    assert.deepEqual(after(one('a', 'b'), 'a', 'right'), { mode: 'right', primary: 'b', secondary: 'a', focus: 'secondary' });
    assert.deepEqual(after(one('a'), 'a', 'down'), { mode: 'down', primary: 'a', secondary: 'a', focus: 'secondary' }, 'the only file stands in both halves');
    assert.equal(after(one('SETTINGS'), 'SETTINGS', 'right'), null, 'nothing without a text is there twice');
});

test('two halves: a tab takes the place of one, or both change places', () => {
    assert.deepEqual(after(two('a', 'b'), 'c', 'secondary'), { mode: 'right', secondary: 'c', primary: 'a', focus: 'secondary', swaps: false });
    assert.deepEqual(after(two('a', 'b'), 'a', 'secondary'), { mode: 'right', secondary: 'a', primary: 'b', focus: 'secondary', swaps: true });
    assert.deepEqual(after(two('a', 'b', 'secondary'), 'b', 'primary'), { mode: 'right', primary: 'b', secondary: 'a', focus: 'primary', swaps: true });
    assert.equal(after(two('a', 'b'), 'a', 'primary'), null);
    assert.deepEqual(after(two('a', 'a'), 'b', 'primary'), { mode: 'right', primary: 'b', secondary: 'a', focus: 'primary', swaps: false });
    assert.equal(after(two('a', 'a'), 'a', 'secondary'), null);
    assert.equal(after(two('a', 'b'), 'c', 'whole'), null, 'there is no whole editor');
});

test('two halves turn when the tab is dropped on the other edge', () => {
    assert.deepEqual(after(two('a', 'b'), 'c', 'down'), { mode: 'down', primary: 'a', secondary: 'c', focus: 'secondary' });
    assert.deepEqual(after(two('a', 'b'), 'a', 'down'), { mode: 'down', primary: 'b', secondary: 'a', focus: 'secondary' });
    assert.equal(after(two('a', 'b'), 'c', 'right'), null, 'the right half is the zone');
});

test('the start page is never one of two halves', () => {
    assert.equal(after(one('a'), 'HOME', 'right'), null);
    assert.equal(after(one('HOME', 'b'), 'a', 'right'), null);
    assert.deepEqual(after(two('a', 'HOME', 'secondary'), 'b', 'secondary'), { mode: 'right', secondary: 'b', primary: 'a', focus: 'secondary', swaps: false }, 'but it makes room');
    assert.deepEqual(after(one('HOME'), 'a', 'whole'), { mode: null });
    assert.deepEqual(after(one('a', 'HOME'), 'a', 'right'), { mode: 'right', primary: 'a', secondary: 'a', focus: 'secondary' });
});

test('only zones that change something are offered', () => {
    const offered = (now, tab, more) => json(M.offeredZones(now, tab, { ...rules, ...more }));
    assert.deepEqual(offered(one('a'), 'b'), ['whole', 'right', 'down']);
    assert.deepEqual(offered(one('a', 'b'), 'a'), ['right', 'down']);
    assert.deepEqual(offered(one('SETTINGS'), 'SETTINGS'), []);
    assert.deepEqual(offered(two('a', 'b'), 'c'), ['down', 'primary', 'secondary']);
    assert.deepEqual(offered(two('a', 'b'), 'a'), ['down', 'secondary']);
    assert.deepEqual(offered(two('a', 'b', 'primary', 'down'), 'c'), ['right', 'primary', 'secondary']);
    // In a narrow window two halves always stand one above the other.
    assert.deepEqual(offered(one('a'), 'b', { narrow: true }), ['whole', 'down']);
    assert.deepEqual(offered(two('a', 'b'), 'c', { narrow: true }), ['primary', 'secondary']);
});

test('the zone under the pointer', () => {
    const area = { width: 900, height: 600 };
    const zone = (x, y, offered = ['whole', 'right', 'down']) => M.zoneAt(area, x, y, offered);
    assert.equal(zone(300, 200), 'whole');
    assert.equal(zone(850, 300), 'right');
    assert.equal(zone(300, 560), 'down');
    assert.equal(zone(880, 450), 'right', 'in the corner the nearer edge counts');
    assert.equal(zone(700, 590), 'down');
    assert.equal(zone(-1, 200), '');
    assert.equal(zone(300, 601), '');
    assert.equal(zone(300, 200, ['right', 'down']), '', 'the centre of the active tab does nothing');
    assert.equal(zone(850, 300, ['whole']), 'whole');
    const split = { width: 900, height: 600, panes: { primary: { left: 0, top: 0, width: 448, height: 600 }, secondary: { left: 452, top: 0, width: 448, height: 600 } } };
    const half = (x, y, offered = ['down', 'primary', 'secondary']) => M.zoneAt(split, x, y, offered);
    assert.equal(half(100, 300), 'primary');
    assert.equal(half(890, 300), 'secondary');
    assert.equal(half(451, 300), 'secondary', 'the line between belongs to the nearer half');
    assert.equal(half(449, 300), 'primary');
    assert.equal(half(100, 590), 'down');
    assert.equal(half(100, 300, ['secondary']), '');
});

test('the box shows what the tab will cover, the sign stands in the zone itself', () => {
    const area = { width: 900, height: 600 };
    assert.deepEqual(json(M.zoneBox(area, 'right').box), { left: 450, top: 0, width: 450, height: 600 });
    assert.deepEqual(json(M.zoneBox(area, 'down').box), { left: 0, top: 300, width: 900, height: 300 });
    for (const zone of ['whole', 'right', 'down']) {
        const { sign } = M.zoneBox(area, zone);
        assert.equal(M.zoneAt(area, sign.x, sign.y, ['whole', 'right', 'down']), zone);
    }
    // Every sign stands in its own zone and never on the edge of what another zone covers.
    const side = { width: 900, height: 600, panes: { primary: { left: 0, top: 0, width: 448, height: 600 }, secondary: { left: 452, top: 0, width: 448, height: 600 } } };
    const stack = { width: 900, height: 600, panes: { primary: { left: 0, top: 0, width: 900, height: 298 }, secondary: { left: 0, top: 302, width: 900, height: 298 } } };
    for (const [place, offered] of [[area, ['whole', 'right', 'down']], [area, ['whole', 'down']], [side, ['down', 'primary', 'secondary']], [stack, ['right', 'primary', 'secondary']]]) {
        const drawn = offered.map(zone => ({ zone, ...json(M.zoneBox(place, zone, offered)) }));
        drawn.forEach(({ zone, sign }) => {
            assert.equal(M.zoneAt(place, sign.x, sign.y, offered), zone);
            drawn.forEach(({ box }) => [[sign.x, box.left, 900], [sign.x, box.left + box.width, 900], [sign.y, box.top, 600], [sign.y, box.top + box.height, 600]]
                .forEach(([at, edge, end]) => assert.ok(edge <= 4 || edge >= end - 4 || Math.abs(at - edge) > 40, `${zone}: ${at} at ${edge}`)));
        });
    }
});
