// ECalc desktop app: geometry test of the pinout drawings. ui/js/desktop/apps/ecalc/ecalc-pinout-draw.js runs in a Node vm
// without a document; the items are the fixture pinouts of scripts/ecalc-pinout-fixtures.js (every outline of rows, every
// shape type, dense connectors) and every pinout of internal/ecalc/testdata/catalog.en.json (none until the content is
// assembled). For every item, variant and view the layout must draw every pin exactly once, on a unique position, inside
// the viewBox (the shell too); the other view of rows and circular is the mirror image about the vertical axis (x ->
// width - x, the same y, the names change their side); the markup has one g.ec-pin per contact with the hex of its type as the
// fill attribute and the ink of its type on the number inside, escapes what the data holds, and never puts a transform with
// a scale on a text. fitNumber is the rule that keeps a number inside its contact.
// The key data of the page (value composition, decimal comma, condition column) and the packages of the shape `to` (every package
// id and key value is drawn by a fixture) are checked at the end.
// Run: node scripts/test-ecalc-pinouts.mjs   (npm run test:ecalc)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
// Data made inside the vm has the prototypes of another realm: assert.deepEqual needs plain copies.
const plain = value => JSON.parse(JSON.stringify(value));

const window = {};
const sandbox = vm.createContext({ window });
vm.runInContext(read('ui/js/desktop/apps/ecalc/ecalc-materials.js'), sandbox);
vm.runInContext(read('ui/js/desktop/apps/ecalc/ecalc-pinout-draw.js'), sandbox);
const Draw = window.ECalcPinoutDraw;
assert.ok(Draw && typeof Draw.layout === 'function' && typeof Draw.svg === 'function' && Array.isArray(Draw.OUTLINES), 'the file publishes window.ECalcPinoutDraw');
assert.equal(Draw.OUTLINES.length, 20, 'twenty outlines');

const snapshot = JSON.parse(read('internal/ecalc/testdata/catalog.en.json'));
const fixtures = plain(vm.runInContext('(' + read('scripts/ecalc-pinout-fixtures.js') + ')', sandbox)());
assert.ok(fixtures.length >= 30, 'the fixture has its items');
const types = Object.fromEntries(snapshot.pin_types.map(type => [type.id, { hex: type.hex, ink: type.ink }]));
const wires = Object.fromEntries(snapshot.wires.map(wire => [wire.id, { hex: wire.hex, stripe: wire.stripe }]));
assert.deepEqual(Object.keys(types), ['power', 'ground', 'signal', 'data', 'io', 'nc'], 'the pin types of the snapshot');

const real = snapshot.items.filter(item => item.kind === 'pinout');
const items = fixtures.concat(real);

// Every outline of rows is drawn by some fixture, and so is every shape type.
const outlines = new Set(fixtures.filter(item => item.shape.type === 'rows').map(item => item.shape.outline));
assert.deepEqual([...outlines].sort(), [...Draw.OUTLINES].sort(), 'the fixtures draw every outline');
assert.deepEqual([...new Set(fixtures.map(item => item.shape.type))].sort(), ['board', 'circular', 'dip', 'jack', 'qfn', 'qfp', 'rows', 'soic', 'to']);

const EPS = 0.51; // the layout rounds contacts to 0.01 and the width up to a whole unit
const shapeNumbers = shape => {
    const list = [];
    if (shape.type === 'rows') shape.rows.forEach(row => row.pins.forEach(n => { if (n !== null) list.push(n); }));
    else if (['dip', 'soic', 'qfp', 'qfn'].includes(shape.type)) for (let i = 1; i <= shape.pins; i++) list.push(String(i));
    else if (shape.type === 'to') list.push(...shape.pins);
    else if (shape.type === 'circular') shape.positions.forEach(p => list.push(p.pin));
    else if (shape.type === 'jack') list.push(...shape.segments);
    else if (shape.type === 'board') {
        for (const side of ['left', 'right', 'top', 'bottom']) shape[side].forEach(n => { if (n !== null) list.push(n); });
        shape.inner.forEach(group => group.rows.forEach(row => row.pins.forEach(n => { if (n !== null) list.push(n); })));
    }
    return list;
};

let checked = 0;
for (const item of items) {
    const variantPins = item.variants.length ? item.variants.map(variant => variant.pins) : [item.pins];
    for (const pins of variantPins) {
        const wanted = shapeNumbers(item.shape);
        assert.deepEqual([...pins.map(pin => pin.number)].sort(), [...wanted].sort(), `${item.id}: the pins and the shape name the same numbers`);
        const two = item.shape.type === 'rows' || item.shape.type === 'circular';
        const views = two ? ['plug', 'socket'] : [item.shape.drawn];
        const layouts = views.map(view => plain(Draw.layout(item.shape, pins, { view })));
        layouts.forEach((view, index) => {
            const label = `${item.id} (${views[index]})`;
            assert.ok(view.width > 0 && view.height > 0 && Number.isInteger(view.width) && Number.isInteger(view.height), `${label}: a whole-unit size`);
            assert.deepEqual(view.contacts.map(c => c.number).sort(), [...wanted].sort(), `${label}: every pin drawn exactly once`);
            const seen = new Set();
            for (const c of view.contacts) {
                const key = c.x + ',' + c.y;
                assert.ok(!seen.has(key), `${label}: pin ${c.number} shares the position ${key}`);
                seen.add(key);
                assert.ok(c.x - c.w / 2 >= -EPS && c.x + c.w / 2 <= view.width + EPS && c.y - c.h / 2 >= -EPS && c.y + c.h / 2 <= view.height + EPS, `${label}: pin ${c.number} lies inside the viewBox`);
                assert.ok(c.num.x >= 0 && c.num.x <= view.width && c.num.y >= 0 && c.num.y <= view.height, `${label}: the number of pin ${c.number} lies inside the viewBox`);
                if (c.num.mode === 'in' && c.shape !== 'path') {
                    const fs = Draw.fitNumber(c.number, c.kind, c.w, c.h);
                    assert.ok(fs === c.num.fs || c.num.fs === 8 || c.num.fs === 9 || c.num.fs === 10, `${label}: the font size of the number of pin ${c.number}`);
                }
                if (c.label) assert.ok(c.label.x >= 0 && c.label.x <= view.width, `${label}: the name of pin ${c.number} starts inside the viewBox`);
            }
            const [x0, y0, x1, y1] = view.shellBox;
            assert.ok(x0 >= -EPS && y0 >= -EPS && x1 <= view.width + EPS && y1 <= view.height + EPS && x1 > x0 && y1 > y0, `${label}: the shell lies inside the viewBox`);
            assert.equal(view.mirrored, two && views[index] !== item.shape.drawn, `${label}: mirrored flag`);
            // The markup.
            const markup = Draw.svg({ layout: view, types, wires, label: item.name });
            assert.equal((markup.match(/<g class="ec-pin"/g) || []).length, view.contacts.length, `${label}: one g.ec-pin per contact`);
            assert.ok(markup.includes(`viewBox="0 0 ${view.width} ${view.height}"`), `${label}: viewBox`);
            assert.ok(!/<text[^>]*scale\(/.test(markup) && !/<g[^>]*scale\(-1[^>]*>\s*<text/.test(markup), `${label}: no text is scaled`);
            const shellGroup = markup.match(/<g class="ec-pin-shell"([^>]*)>/)[1];
            assert.equal(shellGroup.includes('scale(-1 1)'), view.mirrored, `${label}: only a mirrored view flips the shell group`);
            const chunks = new Map(markup.split('<g class="ec-pin" ').slice(1).map(chunk => [chunk.match(/data-pin="([^"]*)"/)[1], chunk]));
            for (const c of view.contacts) {
                const style = types[c.type] || types.nc, chunk = chunks.get(c.number.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'));
                assert.ok(chunk, `${label}: data-pin of ${c.number}`);
                assert.ok(new RegExp(`class="ec-pin-body[^"]*"[^>]*fill="${style.hex}"`).test(chunk), `${label}: the fill of pin ${c.number} is the hex of ${c.type}`);
                // The rim: the ink of the material under the whole contact, else the text token (class ec-rim-stage), never both.
                const body = chunk.match(/<[a-z]+ class="ec-pin-body[^>]*>/)[0], rim = window.ECalcMaterials.ink(c.under);
                if (rim) assert.ok(body.includes(`stroke="${rim}"`) && !body.includes('ec-rim-stage'), `${label}: the rim of pin ${c.number} is the ink of ${c.under}`);
                else assert.ok(!body.includes('stroke=') && body.includes('ec-rim-stage'), `${label}: the rim of pin ${c.number} is the text token`);
                if (c.num.mode === 'in') assert.ok(chunk.includes(`fill="${style.ink}">`), `${label}: the number of pin ${c.number} is written in the ink of ${c.type}`);
                else {
                    // A number outside its contact lies on a material (the ink of that material) or on the bare stage (the token class).
                    const text = chunk.match(/<text class="ec-pin-num[^>]*>/)[0], ink = window.ECalcMaterials.ink(c.on);
                    if (ink) assert.ok(text.includes(`fill="${ink}"`) && !text.includes('ec-on-stage'), `${label}: the number of pin ${c.number} outside its contact is printed in the ink of ${c.on}`);
                    else assert.ok(!text.includes('fill=') && text.includes('ec-on-stage'), `${label}: the number of pin ${c.number} outside its contact is in the text token`);
                }
            }
            // The materials: every gradient that is used is defined in this drawing, the markup is whole, and the ids belong to the uid.
            const ids = new Set([...markup.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
            const used = [...markup.matchAll(/url\(#([^)]+)\)/g)].map(match => match[1]);
            assert.ok(used.length > 0 && used.every(id => ids.has(id)), `${label}: every url(#id) has its id`);
            assert.ok(!/undefined|NaN/.test(markup), `${label}: no undefined or NaN in the markup`);
            assert.ok(markup.indexOf('<defs>') === markup.indexOf('>', markup.indexOf('<svg')) + 1, `${label}: the defs come first`);
            const other = Draw.svg({ layout: view, types, wires, label: item.name, uid: 'other-window' });
            const otherIds = new Set([...other.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
            assert.ok([...ids].every(id => !otherIds.has(id)) && ids.size === otherIds.size, `${label}: two uids give disjoint ids`);
            assert.equal(Draw.svg({ layout: view, types, wires, label: item.name, uid: 'a1' }), Draw.svg({ layout: view, types, wires, label: item.name, uid: 'a1' }), `${label}: the same spec gives the same markup`);
            // A plain polygon outline (and its opening) holds every contact and every outside number (the text box: the width of the
            // digits, the height of the font) that lies in its bounding box; the shell group is flipped in a mirrored view, so are the points.
            {
                const polygon = d => (/^M[-\d. ]+(?:L[-\d. ]+)*Z$/.test(d) ? d.slice(1, -1).split('L').map(point => point.trim().split(/\s+/).map(Number)) : null);
                const inside = (poly, [x, y]) => poly.reduce((hit, p, i) => { const q = poly[(i + 1) % poly.length]; return (p[1] > y) !== (q[1] > y) && x < (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]) + p[0] ? !hit : hit; }, false);
                const boxes = view.contacts.map(c => [c.x - c.w / 2, c.y - c.h / 2, c.x + c.w / 2, c.y + c.h / 2]);
                for (const c of view.contacts) if (c.num.mode === 'out') { const half = Draw.textWidth(c.number, c.num.fs) / 2; boxes.push([c.num.x - half, c.num.y - c.num.fs, c.num.x + half, c.num.y]); }
                const outer = view.shell.find(part => part.cls === 'ec-shell' && polygon(part.d));
                if (outer) {
                    const poly = polygon(outer.d), xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
                    const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
                    const holes = view.shell.filter(part => /^ec-shell-(cavity|insulator)$/.test(part.cls) && polygon(part.d));
                    for (const [x0, y0, x1, y1] of boxes) for (const [px, py] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
                        const x = view.mirrored ? view.width - px : px;
                        if (x < bbox[0] || x > bbox[2] || py < bbox[1] || py > bbox[3]) continue;
                        assert.ok(inside(poly, [x, py]), `${label}: the corner ${px},${py} of a contact or a number lies outside the outline`);
                        for (const hole of holes) assert.ok(inside(polygon(hole.d), [x, py]), `${label}: the corner ${px},${py} of a contact or a number lies outside the opening`);
                    }
                }
            }
            // Nothing a gradient paints may have no extent (a straight stroke): every part with a material is a closed outline.
            for (const part of view.shell.filter(entry => entry.mat)) assert.ok(/Z\s*$/.test(part.d), `${label}: the part ${part.cls} with a material is a closed outline`);
            const first = view.contacts.filter(c => c.mark);
            assert.equal(first.length, 1, `${label}: exactly one marked pin`);
            assert.equal(first[0].number, view.contacts.some(c => c.number === '1') ? '1' : view.contacts[0].number, `${label}: the mark is on pin 1, or on the first pin`);
            checked++;
        });
        if (two) {
            const [a, b] = layouts;
            assert.equal(a.width, b.width);
            assert.equal(a.height, b.height);
            const byNumber = new Map(b.contacts.map(c => [c.number, c]));
            for (const c of a.contacts) {
                const m = byNumber.get(c.number);
                assert.ok(Math.abs(c.x + m.x - a.width) < 0.011, `${item.id}: pin ${c.number} is mirrored about the axis (${c.x} / ${m.x} in ${a.width})`);
                assert.equal(c.y, m.y, `${item.id}: pin ${c.number} keeps its height`);
                assert.ok(Math.abs(c.num.x + m.num.x - a.width) < 0.011, `${item.id}: the number of pin ${c.number} is mirrored`);
                assert.equal(c.num.mode, m.num.mode, `${item.id}: the number stays inside or outside`);
                if (c.label) {
                    assert.ok(m.label && m.label.anchor === (c.label.anchor === 'start' ? 'end' : c.label.anchor === 'end' ? 'start' : 'middle'), `${item.id}: the name of pin ${c.number} changes its side`);
                    assert.ok(Math.abs(c.label.x + m.label.x - a.width) < 0.011, `${item.id}: the name of pin ${c.number} is mirrored`);
                }
            }
        }
    }
}
assert.ok(checked >= 100, `checked ${checked} layouts`);

// Escaping: nothing of the data reaches the markup unescaped, and a colour that is no hex falls back.
{
    const item = { shape: { type: 'jack', drawn: 'side', segments: ['"<&', 'R', 'S'], rows: [], pins: null, positions: [], left: [], right: [], top: [], bottom: [], inner: [] }, pins: [
        { number: '"<&', name: '<b>x</b>', type: 'power', wire: '' }, { number: 'R', name: 'R', type: 'bogus', wire: '' }, { number: 'S', name: 'S', type: 'ground', wire: '' }] };
    const markup = Draw.svg({ layout: Draw.layout(item.shape, item.pins, {}), types: { power: { hex: 'red;" onload="x', ink: '#ffffff' }, ground: types.ground, nc: types.nc }, wires: {}, label: '"><script>' });
    assert.ok(!markup.includes('<script>') && !markup.includes('<b>') && !markup.includes('onload'), 'the markup is escaped and the colours are checked');
    assert.ok(markup.includes('data-pin="&quot;&lt;&amp;"'), 'data-pin is escaped');
    assert.ok(markup.includes(`fill="${types.nc.hex}"`), 'an unknown type and a bad colour fall back to the nc colour');
}
// Symbols as pin numbers (a servo header: S + -) are safe data-pin values and fit their contact.
{
    const shape = { type: 'rows', outline: 'jst', contact: 'blade', drawn: 'plug', key: 'none', rows: [{ pins: ['S'], offset: 0 }, { pins: ['+'], offset: 0 }, { pins: ['-'], offset: 0 }], pins: null, positions: [], segments: [], left: [], right: [], top: [], bottom: [], inner: [] };
    const pins = ['S', '+', '-'].map(number => ({ number, name: 'N' + number, type: 'signal', wire: '' }));
    const layout = plain(Draw.layout(shape, pins, { view: 'plug' }));
    assert.deepEqual(layout.contacts.map(c => c.number), ['S', '+', '-']);
    assert.ok(layout.contacts.every(c => c.label && c.name), 'a single column carries its names');
}
// One rule per drawing: when a number moves out of its contact, the numbers of all outer rows do.
for (const item of items.filter(entry => entry.shape.type === 'rows')) {
    const pins = item.variants.length ? item.variants[0].pins : item.pins;
    const view = plain(Draw.layout(item.shape, pins, { view: item.shape.drawn }));
    const heights = view.contacts.map(contact => contact.y), top = Math.min(...heights), bottom = Math.max(...heights);
    const outer = view.contacts.filter(contact => contact.y === top || contact.y === bottom);
    assert.equal(new Set(outer.map(contact => contact.num.mode)).size, 1, `${item.id}: the numbers of the outer rows are all inside or all outside`);
}
// The tongue of USB-A: the receptacle's fills the upper half, the plug's the lower half.
{
    const item = items.find(entry => entry.shape.outline === 'usb_a');
    const pins = item.variants.length ? item.variants[0].pins : item.pins;
    const tongueTop = view => {
        const part = plain(Draw.layout(item.shape, pins, { view })).shell.find(entry => entry.cls === 'ec-shell-tongue');
        return Number(part.d.match(/-?[\d.]+/g)[1]);
    };
    assert.ok(tongueTop('plug') > tongueTop('socket') + 8, `the tongue of the plug starts below that of the receptacle (${tongueTop('plug')} / ${tongueTop('socket')})`);
}
// The rule for the numbers: they fit inside or move out.
assert.ok(Draw.fitNumber('12', 'round', 20, 20) > 0, 'two digits fit a round contact of 20');
assert.equal(Draw.fitNumber('A12', 'blade', 13, 16), 0, 'a three-character number does not fit a blade');
assert.equal(Draw.fitNumber('10', 'blade', 12, 16), 0, 'two digits do not fit a thin blade');

// Every package id of the shape `to` (pinoutToPackages in internal/ecalc/pinouts.go) is drawn by a fixture, and so is every key value of
// the packages that carry a mark.
{
    const PACKAGES = {
        to92: [], to220: [], sot23: [], sot223: [], to126: [], to247: [], to3: [], to252: [], to263: [], sot23_5: [], sot23_6: [],
        do35: ['right', 'none'], do41: ['right', 'none'], do15: ['right', 'none'], do201: ['right', 'none'],
        sod123: ['right', 'none'], sma: ['right', 'none'], smb: ['right', 'none'], smc: ['right', 'none'],
        led5: ['left', 'right', 'none'], sip: ['left', 'right', 'none']
    };
    const drawn = new Map();
    for (const item of fixtures.filter(entry => entry.shape.type === 'to')) {
        if (!drawn.has(item.shape.package)) drawn.set(item.shape.package, new Set());
        drawn.get(item.shape.package).add(item.shape.key);
    }
    assert.deepEqual([...drawn.keys()].sort(), Object.keys(PACKAGES).sort(), 'every package id is drawn by a fixture');
    for (const [id, keys] of Object.entries(PACKAGES)) {
        for (const key of keys) assert.ok(drawn.get(id).has(key), id + ': a fixture draws the key ' + key);
        if (!keys.length) assert.ok([...drawn.get(id)].every(key => key === null), id + ': a package without a mark has no key');
    }
    // the key changes the drawing (the band, the flat side, the chamfer), a part without one draws the same for 'none' and null
    const probe = (pkg, key, pins) => JSON.stringify(plain(Draw.layout({ type: 'to', drawn: 'front', package: pkg, pins, key }, pins.map(number => ({ number, name: number, type: 'signal', wire: '' })), {})).shell.map(part => part.d));
    for (const [pkg, pins] of [['do41', ['A', 'K']], ['sma', ['A', 'K']], ['led5', ['A', 'K']], ['sip', ['1', '2', '3', '4']]]) {
        assert.notEqual(probe(pkg, 'right', pins), probe(pkg, 'none', pins), pkg + ': the key right draws a mark');
        assert.equal(probe(pkg, 'none', pins), probe(pkg, null, pins), pkg + ': none and null draw no mark');
    }
    assert.notEqual(probe('led5', 'left', ['A', 'K']), probe('led5', 'right', ['A', 'K']), 'led5: the flat side moves with the key');
    assert.notEqual(probe('sip', 'left', ['1', '2', '3', '4']), probe('sip', 'right', ['1', '2', '3', '4']), 'sip: the chamfer moves with the key');
    // a SOIC is drawn like a DIP with gull-wing pads: narrower, the contacts outside the body, the same pin order
    const dipLayout = plain(Draw.layout({ type: 'dip', drawn: 'top', pins: 8 }, range8(), {})), soicLayout = plain(Draw.layout({ type: 'soic', drawn: 'top', pins: 8 }, range8(), {}));
    const bodyWidth = layout => { const d = layout.shell.find(part => part.cls === 'ec-shell').d, h = [...d.matchAll(/H(-?[\d.]+)/g)].map(match => Number(match[1])); return Math.max(...h) - Number(d.match(/^M(-?[\d.]+)/)[1]); };
    assert.ok(bodyWidth(soicLayout) < bodyWidth(dipLayout), 'the SOIC body is narrower than the DIP');
    assert.ok(soicLayout.shell.some(part => part.cls === 'ec-shell-lead'), 'the SOIC has gull-wing leads');
    const at = (layout, number) => layout.contacts.find(c => c.number === number);
    assert.ok(at(soicLayout, '1').x < at(soicLayout, '5').x && at(soicLayout, '1').y < at(soicLayout, '4').y && at(soicLayout, '5').y > at(soicLayout, '8').y, 'pin 1 at the upper left, counter-clockwise');
    for (const item of fixtures.filter(entry => ['qfp', 'qfn'].includes(entry.shape.type))) {
        const view = plain(Draw.layout(item.shape, item.pins, {}));
        const count = item.shape.pins, n = count / 4;
        const pin = i => at(view, String(i));
        assert.ok(pin(1).mark && pin(1).y < pin(n).y && pin(1).x < pin(count).x, item.id + ' pin 1 on left near top');
        assert.ok(pin(n + 1).y > pin(n).y && pin(n + 1).x < pin(2 * n).x, item.id + ' across bottom');
        assert.ok(pin(2 * n + 1).x > pin(2 * n).x && pin(2 * n + 1).y > pin(3 * n).y, item.id + ' up right');
        assert.ok(pin(3 * n + 1).y < pin(3 * n).y && pin(3 * n + 1).x > pin(count).x, item.id + ' across top');
        assert.equal(view.shell.filter(part => part.cls === 'ec-shell-lead').length, item.shape.type === 'qfp' ? count : 0);
    }
    function range8() { return Array.from({ length: 8 }, (_, i) => ({ number: String(i + 1), name: 'P' + (i + 1), type: 'signal', wire: '' })); }
}

// The key data of a part (ecalc-pinout-page.js): the composition of a value, the decimal comma, the condition column.
{
    const context = vm.createContext({ window: { ECalcCore: {} } });
    for (const file of ['ecalc-expr.js', 'ecalc-units.js', 'ecalc-typeset.js', 'ecalc-pinout-page.js']) vm.runInContext(read('ui/js/desktop/apps/ecalc/' + file), context);
    const Page = context.window.ECalcPinoutPage, units = context.window.ECalcCore.units.create(snapshot.units);
    assert.ok(Page && typeof Page.specValue === 'function' && typeof Page.specGroups === 'function' && Page.SPEC_SIG === 9, 'the page publishes the spec helpers');
    const words = { 'desktop.ecalc_spec_min': 'min.', 'desktop.ecalc_spec_typ': 'typ.', 'desktop.ecalc_spec_max': 'max.' };
    const t = key => words[key] || key;
    const spec = extra => Object.assign({ param: 'x', section: 'char', symbol: '', name: 'X', dim: 'voltage', unit: '', min: null, typ: null, max: null, text: '', cond: '' }, extra);
    const formatter = comma => (value, s) => {
        const text = units.format(value, s.dim, s.unit || '', Page.SPEC_SIG) || units.format(value, s.dim, '', Page.SPEC_SIG) || String(value);
        return comma ? text.replace(/(\d)\.(\d)/g, '$1,$2') : text;
    };
    const value = (extra, comma) => Page.specValue(spec(extra), formatter(comma), t);
    // a limit is plain, whichever bound it has
    assert.equal(value({ section: 'limit', max: 45 }), '45 V');
    assert.equal(value({ section: 'limit', min: -5 }), '-5 V');
    assert.equal(value({ section: 'limit', dim: 'temperature', unit: 'degC', min: 208.15, max: 423.15 }), '-65 … 150 °C');
    // a characteristic: one bound carries its prefix, min and max a range, typ is added in brackets
    assert.equal(value({ dim: 'number', max: 800 }), 'max. 800');
    assert.equal(value({ dim: 'number', min: 110 }), 'min. 110');
    assert.equal(value({ dim: 'number', typ: 290 }), 'typ. 290');
    assert.equal(value({ dim: 'number', min: 110, max: 800 }), '110 … 800');
    assert.equal(value({ dim: 'number', min: 110, typ: 290, max: 800 }), '110 … 800 (typ. 290)');
    assert.equal(value({ dim: 'number', min: 110, typ: 290 }), 'min. 110, typ. 290');
    assert.equal(value({ dim: 'number', typ: 290, max: 800 }), 'typ. 290, max. 800');
    assert.equal(value({ min: 0.5, max: 2 }), '500 mV … 2 V', 'different prefixes keep both units');
    assert.equal(value({ min: 1, max: 2 }), '1 … 2 V', 'the unit is written once');
    assert.equal(value({ dim: 'resistance', typ: 0.044, max: 0.056 }), 'typ. 44 mΩ, max. 56 mΩ');
    assert.equal(value({ dim: 'ratio', unit: 'pct', min: 0.5, max: 6 }), '50 … 600 %');
    // a transcribed number keeps its digits: 9 significant digits, the shortest decimal prints
    assert.equal(value({ section: 'limit', dim: 'frequency', max: 434790000 }), '434.79 MHz');
    // the decimal comma of the table pages
    assert.equal(value({ typ: 0.5 }, true), 'typ. 500 mV');
    assert.equal(value({ typ: 1.5 }, true), 'typ. 1,5 V');
    assert.equal(value({ min: 1.5, max: 2.5 }, true), '1,5 … 2,5 V');
    assert.equal(value({ dim: 'text', text: 'NPN, 1.5 A' }, true), 'NPN, 1.5 A', 'a text is shown as it is');
    // the sections and the condition column
    const list = [
        spec({ param: 'type', section: 'info', dim: 'text', text: 'NPN' }),
        spec({ param: 'vceo', section: 'limit', max: 45 }),
        spec({ param: 'tj', section: 'limit', max: 150, dim: 'number' }),
        spec({ param: 'hfe', section: 'char', dim: 'number', min: 110, max: 800, cond: 'IC = 2 mA' }),
        spec({ param: 'vf', section: 'char', typ: 0.7 })
    ];
    const groups = plain(Page.specGroups(list, formatter(false), t));
    assert.deepEqual(groups.map(group => [group.section, group.conditions, group.rows.length]), [['info', false, 1], ['limit', false, 2], ['char', true, 2]], 'sections in order, the condition column only where a spec has a condition');
    assert.deepEqual(plain(Page.specGroups([list[1]], formatter(false), t)).map(group => group.section), ['limit'], 'an empty section has no table');
    assert.deepEqual(plain(Page.specGroups([], formatter(false), t)), [], 'no spec, no table');
    assert.deepEqual(plain(Page.specGroups([spec({ section: 'bogus', max: 1 })], formatter(false), t)), [], 'a section that is none of the three has no table');
    // the fixture with the key data: the list of every variant is shown as it comes
    const fixture = fixtures.find(item => item.id === 'fx_pin_specs');
    assert.ok(fixture && fixture.variants.length >= 3, 'fx_pin_specs has variants');
    const first = plain(Page.specGroups(fixture.variants[0].specs, formatter(false), t)), second = plain(Page.specGroups(fixture.variants[1].specs, formatter(false), t));
    assert.deepEqual(first.map(group => group.section), ['info', 'limit', 'char'], 'the first variant has all three sections');
    assert.ok(first.find(group => group.section === 'char').conditions, 'the first variant has conditions');
    assert.ok(!second.find(group => group.section === 'char').conditions, 'the second variant has none in its characteristics');
    assert.equal(Object.keys(fixture.variants[0].specs[2]).sort().join(), 'cond,dim,max,min,name,param,section,symbol,text,typ,unit', 'a spec has exactly the eleven keys');
}
console.log(`ecalc pinouts: ${items.length} items (${fixtures.length} fixtures, ${real.length} of the catalog), ${checked} layouts checked`);
