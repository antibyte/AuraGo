const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

// icons.js is a part of the shared closure of the bundle, so the test gives it a closure of its own.
function part(file, names) {
    const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
    return vm.runInNewContext(`(() => {\n${source}\nreturn { ${names.join(', ')} };\n})()`, {});
}

const icons = part('icons.js', ['CS_ICONS', 'CS_ICON_ALIASES', 'csIcon', 'fileBadge', 'fileBadgeType']);

test('every icon draws at every size and no two functions share a picture', () => {
    const pictures = new Map();
    for (const [name, picture] of Object.entries(icons.CS_ICONS)) {
        assert.ok(!pictures.has(picture), `${name} looks like ${pictures.get(picture)}`);
        pictures.set(picture, name);
        for (const size of [12, 14, 16, 19, 20, 48]) {
            const markup = icons.csIcon(name, size);
            assert.match(markup, new RegExp(`^<svg class="cs-icon" width="${size}" height="${size}"`));
            assert.doesNotMatch(markup, /NaN|undefined|Infinity/, `${name} ${size}`);
        }
    }
    for (const [alias, target] of Object.entries(icons.CS_ICON_ALIASES)) {
        assert.ok(icons.CS_ICONS[target] && !icons.CS_ICONS[alias], `${alias} -> ${target}`);
        assert.equal(icons.csIcon(alias, 16), icons.csIcon(target, 16));
    }
});

test('straight lines lie on the middle of a pixel at 14, 16 and 20 px', () => {
    for (const size of [14, 16, 20]) {
        const [, x, y, width, height] = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(icons.csIcon('panel-left', size));
        for (const edge of [Number(x), Number(y), Number(x) + Number(width), Number(y) + Number(height)]) assert.equal(edge % 1, 0.5, `${size}: ${edge}`);
    }
});

test('an unknown icon name gives the neutral picture', () => {
    const fallback = icons.csIcon('no-such-icon', 16);
    for (const name of ['', null, undefined, 'constructor', '__proto__', 'toString', {}]) assert.equal(icons.csIcon(name, 16), fallback);
    assert.match(icons.csIcon('files', 'wrong'), /width="16"/);
});

test('badges follow the file name first and the extension second', () => {
    const cases = {
        'internal/store/store.go': 'GO', 'go.mod': 'GO', 'go.sum': 'lock', 'web/App.TSX': 'TSX', 'types.d.ts': 'TS', 'package.json': 'braces',
        'package-lock.json': 'lock', 'yarn.lock': 'lock', 'C:\\work\\Dockerfile': 'ship', 'Dockerfile.dev': 'ship', 'Makefile': 'MK', '.gitignore': 'git',
        '.env': 'key', '.env.local': 'key', LICENSE: 'law', 'LICENSE-MIT.txt': 'law', 'license.go': 'GO', 'CMakeLists.txt': 'CMK', 'README.md': 'markdown',
        'demo.bas': 'BAS', 'lib.hpp': 'H++', 'photo.JPEG': 'picture', 'logo.svg': 'SVG', '/workspace/src/': 'paper', 'a.constructor': 'paper', noext: 'paper'
    };
    for (const [file, mark] of Object.entries(cases)) assert.equal(icons.fileBadgeType(file).mark, mark, file);
    for (const file of [...Object.keys(cases), '', null, undefined]) {
        const badge = icons.fileBadge(file);
        assert.match(badge, /^<svg class="cs-badge" data-tone="[a-z]+" width="16"/);
        assert.doesNotMatch(badge, /NaN|undefined/, String(file));
    }
});

const model = part('overlay-model.js', ['placeOverlay', 'menuEntries', 'menuTarget', 'menuTypeahead', 'headsForSubmenu']);
const view = { left: 0, top: 0, width: 1000, height: 600 };
const anchorAt = (left, top, width = 80, height = 24) => ({ left, top, right: left + width, bottom: top + height });
const plain = value => JSON.parse(JSON.stringify(value));

test('an overlay flips, shifts and shrinks to stay in the viewport', () => {
    const place = (anchor, size, options) => plain(model.placeOverlay(anchor, size, view, options));
    const menu = { width: 200, height: 300 };
    assert.deepEqual(place(anchorAt(100, 40), menu), { side: 'bottom', maxHeight: 522, left: 100, top: 70 });
    assert.deepEqual(place(anchorAt(100, 560), menu), { side: 'top', maxHeight: 546, left: 100, top: 254 });
    assert.equal(place(anchorAt(900, 40), menu).left, 792);
    assert.equal(place(anchorAt(900, 40), menu, { placement: 'bottom-end' }).left, 780);
    assert.equal(place(anchorAt(500, 40), menu, { placement: 'bottom' }).left, 440);
    // A submenu goes to the other side at the edge and lines its first item up with the parent item.
    assert.deepEqual(place(anchorAt(700, 200, 200), menu, { placement: 'right-start', gap: 1, lift: 6 }), { side: 'left', maxHeight: 584, left: 499, top: 194 });
    // Too long for both sides: the larger one, with a scrollbar. A point is covered instead.
    assert.deepEqual(place(anchorAt(100, 200), { width: 200, height: 900 }), { side: 'bottom', maxHeight: 362, left: 100, top: 230 });
    assert.deepEqual(place(anchorAt(100, 200, 0, 0), { width: 200, height: 500 }, { gap: 2 }), { side: 'bottom', maxHeight: 584, left: 100, top: 92 });
    assert.equal(place(anchorAt(100, 40), { width: 200, height: 900 }, { maxHeight: 320 }).maxHeight, 320);
});

test('a menu keeps only what can be shown', () => {
    const run = () => {};
    const entries = model.menuEntries(() => [
        { type: 'separator' }, { label: () => 'Open', run }, null, { label: 'Gone', hidden: true }, { label: 'Not now', when: () => false },
        { separator: true }, { type: 'separator' }, { header: 'Empty' }, { header: 'View' }, { label: 'Wrap', checked: () => true },
        { label: 'Left', type: 'radio', checked: false }, { label: 'Save', disabled: true, reason: 'Nothing to save' }, { label: 'Load', disabled: () => true }, { separator: true }, { header: 'End' }
    ]);
    assert.deepEqual(plain(entries.map(entry => [entry.type, entry.label])), [['item', 'Open'], ['separator', ''], ['header', 'View'], ['checkbox', 'Wrap'], ['radio', 'Left'], ['item', 'Save'], ['item', 'Load']]);
    assert.deepEqual(plain(entries.map(entry => entry.stop)), [true, false, false, true, true, true, false]);
    assert.deepEqual([entries[3].checked, entries[4].checked, entries[5].reason], [true, false, 'Nothing to save']);
    assert.equal(model.menuEntries(undefined).length, 0);
});

test('the keyboard walks over items only and starts again at the ends', () => {
    const entries = ['Open', '', 'Save', 'Seed', 'Äpfel'].map(label => ({ label, stop: !!label }));
    const steps = [[-1, 'ArrowDown', 0], [0, 'ArrowDown', 2], [4, 'ArrowDown', 0], [-1, 'ArrowUp', 4], [2, 'ArrowUp', 0], [3, 'Home', 0], [0, 'End', 4], [0, 'PageDown', 4], [4, 'PageUp', 0]];
    for (const [from, key, to] of steps) assert.equal(model.menuTarget(entries, from, key), to, `${from} ${key}`);
    assert.equal(model.menuTarget([{ label: '', stop: false }], -1, 'ArrowDown'), -1);
    const typed = [[-1, 's', 2], [2, 's', 3], [3, 'ss', 2], [2, 'se', 3], [3, 'se', 3], [0, 'ä', 4], [0, 'x', -1]];
    for (const [from, text, to] of typed) assert.equal(model.menuTypeahead(entries, from, text), to, `${from} ${text}`);
});

test('the pointer may cross other items on its way to the submenu', () => {
    const right = { left: 200, right: 400, top: 100, bottom: 300 };
    const from = { x: 100, y: 110 };
    assert.equal(model.headsForSubmenu(from, { x: 150, y: 190 }, right), true);
    assert.equal(model.headsForSubmenu(from, { x: 105, y: 150 }, right), false);
    assert.equal(model.headsForSubmenu(from, { x: 90, y: 112 }, right), false);
    assert.equal(model.headsForSubmenu({ x: 300, y: 110 }, { x: 250, y: 150 }, { left: 0, right: 200, top: 100, bottom: 300 }), true);
});
