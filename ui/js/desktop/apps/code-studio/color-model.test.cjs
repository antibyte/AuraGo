// Tests for color-model.js. Run: node --test ui/js/desktop/apps/code-studio/color-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const mod = { exports: {} };
vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, 'color-model.js'), 'utf8')}\n})`)(mod);
const { isColor, isColorName, isColorKey, parseColor, toHex, writeColor, lineColors, names } = mod.exports;

const hexOf = text => { const color = parseColor(text); return color && toHex(color) + (color.alpha < 1 ? ' ' + Number(color.alpha.toFixed(2)) : ''); };

test('every notation gives the same colour', () => {
    const same = ['#4080bf', '#4080BF', 'rgb(64, 128, 191)', 'rgb(64 128 191)', 'rgba(64,128,191,1)', 'hsl(209.8, 49.8%, 50%)', 'hsl(209.8deg 49.8% 50%)', 'hsl(.5828turn 49.8 50)', 'hwb(209.8 25.1% 25.1%)'];
    for (const text of same) assert.equal(hexOf(text), '#4080bf', text);
    assert.equal(hexOf('#fa0'), '#ffaa00');
    assert.equal(hexOf('#fa08'), '#ffaa00 0.53');
    assert.equal(hexOf('rgb(26 27 38 / 80%)'), '#1a1b26 0.8');
    assert.equal(hexOf('rgb(100% 0% 50%)'), '#ff0080');
    assert.equal(hexOf('rgb(300 -5 0)'), '#ff0000', 'what is out of range is cut');
    assert.equal(hexOf('Tomato'), '#ff6347');
});

test('what is no colour', () => {
    for (const text of ['#ab', '#abcde', '#abcdefg', 'add', 'rgb()', 'rgb(1 2)', 'rgb(1 2 3 4 5)', 'rgb(var(--x))', 'rgb(a b c)', 'hsl(1px 2% 3%)', 'hsl(210 50%)', 'color()', ' #fff', 'rgb(1 2 3) x']) {
        assert.equal(isColor(text), false, text);
    }
    assert.ok(isColor('oklch(0.7 0.15 200)') && isColor('color(display-p3 1 0 0)'));
    assert.equal(parseColor('oklch(0.7 0.15 200)'), null, 'the page paints it');
    assert.ok(isColorName('RebeccaPurple') && !isColorName('constructor') && !isColorName('transparent'));
    assert.equal(names.length, 148);
});

test('a new colour keeps the notation of the old one', () => {
    const cases = [
        ['#7aa2f7', '#ff8800', '#ff8800'], ['#7AA2F7', '#ff8800', '#FF8800'], ['#fa0', '#ff8800', '#f80'], ['#fa0', '#ff8801', '#ff8801'], ['#FA08', '#ff8800', '#F808'],
        ['#fa08', '#ff8801', '#ff880188'], ['#1a1b26cc', '#ff8800', '#ff8800cc'], ['#123', '#aabbcc', '#abc'],
        ['rgb(1, 2, 3)', '#ff8800', 'rgb(255, 136, 0)'], ['rgb(1,2,3)', '#ff8800', 'rgb(255,136,0)'], ['rgb(1 2 3 / 50%)', '#ff8800', 'rgb(255 136 0 / 50%)'],
        ['rgba(1, 2, 3, 0.5)', '#ff8800', 'rgba(255, 136, 0, 0.5)'], ['RGB(1% 2% 3%)', '#ff8000', 'RGB(100% 50.2% 0%)'],
        ['hsl(210, 60%, 50%)', '#ff8800', 'hsl(32, 100%, 50%)'], ['hsl(210deg 60% 50% / .5)', '#ff8800', 'hsl(32deg 100% 50% / .5)'], ['hwb(210 10% 20%)', '#ff8800', 'hwb(32 0% 0%)'],
        ['tomato', '#ff8800', '#ff8800'], ['oklch(0.7 0.15 200)', '#ff8800', '#ff8800'], ['oklch(0.7 0.15 200 / 50%)', '#ff8800', '#ff880080']
    ];
    for (const [old, hex, expected] of cases) assert.equal(writeColor(old, hex), expected, old);
});

test('writing and reading again gives the colour that was picked', () => {
    for (const old of ['#000', '#000000', 'rgb(0 0 0)', 'hsl(0 0% 0%)', 'hwb(0 0% 0%)', 'rgb(0% 0% 0%)']) {
        for (const hex of ['#7aa2f7', '#010203', '#ffffff', '#808080', '#00ff7f', '#c71585']) {
            const back = parseColor(writeColor(old, hex));
            const want = parseColor(hex);
            const off = Math.max(...['r', 'g', 'b'].map(part => Math.abs(back[part] - want[part])));
            assert.ok(off <= 2, `${old} ${hex} is off by ${off}`);
        }
    }
});

test('names of properties that hold a colour', () => {
    for (const key of ['color', 'backgroundColor', 'stop-color', '--accent-color', 'fill', 'borderColour', 'BACKGROUND', 'shadow']) assert.ok(isColorKey(key), key);
    for (const key of ['name', 'colorful', 'title', 'id', 'href']) assert.ok(!isColorKey(key), key);
});

test('a line of SCSS: values, no selectors, comments and addresses', () => {
    const read = text => lineColors(text).map(({ from, to }) => text.slice(from, to));
    assert.deepEqual(read('$accent: #7aa2f7;'), ['#7aa2f7']);
    assert.deepEqual(read('$warm: tomato !default;'), ['tomato']);
    assert.deepEqual(read('    background: darken($accent, 10%) rgba(1, 2, 3, .5) url(#fff);'), ['rgba(1, 2, 3, .5)']);
    assert.deepEqual(read('#add {'), []);
    assert.deepEqual(read('#add:hover, .red:focus {'), []);
    assert.deepEqual(read('a { color: red; border: 1px solid #ABC }'), ['red', '#ABC']);
    assert.deepEqual(read('// $old: #123456;'), []);
    assert.deepEqual(read('color: blue; // not red: #fff'), ['blue']);
    assert.deepEqual(read(' * color: #fff;'), []);
    assert.deepEqual(read('/* a: #fff; */ b: #000;'), ['#000']);
    assert.deepEqual(read('background: url(http://a.b/#fff) white;'), ['white']);
    assert.deepEqual(read('color: $red-dark; margin: -gold;'), []);
    assert.deepEqual(read('  "accent": #7aa2f7,'), ['#7aa2f7'], 'a map');
    assert.deepEqual(read('color: #7aa2f7'), ['#7aa2f7'], 'Sass has no semicolon');
});
