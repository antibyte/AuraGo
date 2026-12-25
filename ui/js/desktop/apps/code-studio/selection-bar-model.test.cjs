const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { Text } = require('@codemirror/state');

const load = name => {
    const module = { exports: {} };
    vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, name), 'utf8')}\n})`)(module);
    return module.exports;
};
const { wantsBar, placeBar, linesOf } = load('selection-bar-model.js');

const good = { on: true, writable: true, editor: true, secret: false, focus: true, composing: false, card: false, carets: 1, whole: false, text: 'a + b' };

test('a bar for more than one word, and only while nothing else is going on', () => {
    assert.equal(wantsBar(good), true);
    for (const text of ['', '  ', 'satellite', ' satellite\n', '_größe2', '$el', '名前']) assert.equal(wantsBar({ ...good, text }), false, text);
    for (const text of ['s.sats', 'a b', 'f()', '{', 'one\ntwo']) assert.equal(wantsBar({ ...good, text }), true, text);
    for (const change of [{ on: false }, { writable: false }, { editor: false }, { secret: true }, { focus: false }, { composing: true }, { card: true }, { carets: 2 }, { whole: true }]) {
        assert.equal(wantsBar({ ...good, ...change }), false, JSON.stringify(change));
    }
});

test('a line of which nothing is selected does not count', () => {
    const doc = Text.of(['one', 'two', 'three']);
    assert.deepEqual(linesOf(doc, 0, 4), { from: 0, to: 3 });
    assert.deepEqual(linesOf(doc, 0, 5), { from: 0, to: 5 });
    assert.deepEqual(linesOf(doc, 4, 4), { from: 4, to: 4 });
});

const pane = { left: 100, top: 50, right: 700, bottom: 450 };
const bar = { width: 200, height: 30 };
const line = (top, left = 140, right = 400) => ({ left, right, top, bottom: top + 20 });

test('above the first line, else below the last one, else nowhere', () => {
    assert.deepEqual(placeBar({ first: line(200), last: line(240), pane, bar }), { side: 'above', left: 140, top: 164 });
    assert.deepEqual(placeBar({ first: line(50), last: line(90), pane, bar }), { side: 'below', left: 140, top: 116 }, 'the first line that can be seen');
    assert.deepEqual(placeBar({ first: line(-300), last: line(90, 160), pane, bar }), { side: 'below', left: 160, top: 116 }, 'the beginning is out of sight');
    assert.deepEqual(placeBar({ first: line(200), last: line(900), pane, bar }), { side: 'above', left: 140, top: 164 }, 'the end is out of sight');
    assert.equal(placeBar({ first: line(-300), last: line(900), pane, bar }), null, 'higher than the pane');
    assert.equal(placeBar({ first: line(60), last: line(425), pane, bar }), null, 'as high as the pane');
    assert.equal(placeBar({ first: line(-300), last: line(-200), pane, bar }), null, 'scrolled away');
    assert.equal(placeBar({ first: line(500), last: line(520), pane, bar }), null);
});

test('it stays inside the pane', () => {
    assert.equal(placeBar({ first: line(200, 650), last: line(200, 650), pane, bar }).left, 500);
    assert.equal(placeBar({ first: line(200, -400), last: line(200, -400), pane, bar }).left, 100, 'scrolled to the right');
    assert.equal(placeBar({ first: line(200), last: line(200), pane: { ...pane, right: 280 }, bar }), null, 'too narrow');
});

test('beside what lies over the code already, else on the other side', () => {
    const widget = { left: 420, right: 690, top: 56, bottom: 100 };
    assert.deepEqual(placeBar({ first: line(110, 400), last: line(110, 400), pane, bar, blocked: [widget] }), { side: 'above', left: 214, top: 74 });
    const wide = { ...widget, left: 110 };
    assert.deepEqual(placeBar({ first: line(110), last: line(130), pane, bar, blocked: [wide] }), { side: 'below', left: 140, top: 156 });
});

test('for a finger at the lower edge, unless the selection is there', () => {
    assert.deepEqual(placeBar({ first: line(200), last: line(240), pane, bar, dock: true }), { side: 'bottom', left: 100, top: 414 });
    assert.deepEqual(placeBar({ first: line(300), last: line(420), pane, bar, dock: true }), { side: 'top', left: 100, top: 56 });
    assert.equal(placeBar({ first: line(60), last: line(420), pane, bar, dock: true }), null);
    assert.equal(placeBar({ first: line(-60), last: line(-20), pane, bar, dock: true }), null);
});

test('nowhere does it cover a selected line', () => {
    let seen = 0;
    for (const dock of [false, true]) {
        for (let from = -100; from < 500; from += 7) {
            for (let to = from; to < 520; to += 20) {
                const [first, last] = [line(from), line(to)];
                const place = placeBar({ first, last, pane, bar, dock });
                if (!place) continue;
                seen += 1;
                assert.ok(place.top + bar.height <= first.top || place.top >= last.bottom, JSON.stringify({ dock, from, to, place }));
                assert.ok(place.top >= pane.top && place.top + bar.height <= pane.bottom);
            }
        }
    }
    assert.ok(seen > 1000);
});
