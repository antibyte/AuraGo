const test = require('node:test');
const assert = require('node:assert/strict');
const { pureModel } = require('./commands.fixture.cjs');

const { mark, parts, about, has, without, named, pieces, pattern } = pureModel('hidden-signs.js');
const marks = text => Array.from(text.matchAll(new RegExp(pattern.source, 'gu')), found => found[0]).join('');
const own = value => JSON.parse(JSON.stringify(value));
const SIGNS = { mark: text => own(mark(text)), parts: text => own(parts(text)), has, without };
const sign = (...codes) => String.fromCodePoint(...codes);

test('every sign that nobody sees is one', () => {
    const codes = [0x00, 0x07, 0x1b, 0x7f, 0x85, 0xad, 0x34f, 0x61c, 0x115f, 0x180e, 0x200b, 0x200d, 0x200e, 0x2028, 0x2029, 0x202a, 0x202e, 0x2060, 0x2066, 0x2069, 0x2800, 0x3164, 0xfe0f, 0xfeff, 0xffa0, 0xfffc,
        0xe0001, 0xe0041, 0xe0100];
    for (const code of codes) {
        const text = 'a' + sign(code) + 'b';
        const name = 'U+' + code.toString(16).toUpperCase().padStart(4, '0');
        assert.equal(SIGNS.has(text), true, name);
        assert.equal(SIGNS.without(text), 'ab', name);
        assert.deepEqual(SIGNS.parts(text), [{ text: 'a' }, { sign: name }, { text: 'b' }], name);
        const marked = SIGNS.mark(text);
        assert.equal(marked.text.length, text.length, name);
        assert.deepEqual(marked.hidden, [[1, text.length - 1]], name);
        assert.equal(marks(text), sign(code), name + ' in an editor');
    }
});

test('ordinary texts have none', () => {
    const emoji = [sign(0x2764, 0xfe0f), sign(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467), sign(0x1f3f3, 0xfe0f, 0x200d, 0x1f308), sign(0x1f469, 0x1f3fd, 0x200d, 0x1f4bb), '1' + sign(0xfe0f, 0x20e3)];
    for (const text of ['', 'if (a) {\n\treturn "ä€";\r\n}\r', 'x' + sign(0xa0) + 'y', sign(0x5d0, 0x5d1), ...emoji]) {
        assert.equal(SIGNS.has(text), false, JSON.stringify(text));
        assert.equal(SIGNS.without(text), text);
        assert.equal(marks(text), '', 'in an editor');
    }
    assert.deepEqual(SIGNS.mark(undefined), { text: '', hidden: [] });
    assert.deepEqual(SIGNS.parts(null), []);
});

test('a text of several lines keeps its line ends, and each sign has a name and a meaning', () => {
    const text = 'a\n\tb\r\nc\rd' + sign(0x202e) + 'e' + sign(0x200b) + sign(0x202e) + sign(0xe0041) + sign(0x07, 0x3164);
    const marked = own(mark(text, { lines: true }));
    assert.equal(marked.text.length, text.length);
    assert.ok(marked.text.startsWith('a\n\tb\r\nc' + sign(0x2022) + 'd'));
    assert.deepEqual(marked.hidden.map(([from, to]) => text.slice(from, to).codePointAt(0)), [0x0d, 0x202e, 0x200b, 0x202e, 0xe0041, 0x07, 0x3164]);
    assert.deepEqual(own(about(text)), [{ sign: 'U+000D', kind: 'control', count: 1 }, { sign: 'U+202E', kind: 'turns', count: 2 }, { sign: 'U+200B', kind: 'narrow', count: 1 }, { sign: 'U+E0041', kind: 'letter', count: 1 },
        { sign: 'U+0007', kind: 'control', count: 1 }, { sign: 'U+3164', kind: 'empty', count: 1 }]);
    assert.deepEqual(own(about('ohne')), []);
});

test('a chain of them behind an emoji is not part of it', () => {
    const chain = sign(0x2764, 0xfe0f, 0xfe0f, 0xfe0f);
    assert.equal(SIGNS.without(chain), sign(0x2764, 0xfe0f));
    assert.equal(marks(chain), sign(0xfe0f, 0xfe0f));
    assert.equal(SIGNS.has(sign(0x1f600, 0x200d) + 'x'), true);
});

test('parts keep line breaks and tabs, a line shows a stray return', () => {
    assert.deepEqual(SIGNS.parts('a\n\tb' + sign(0x202e) + sign(0x202e)), [{ text: 'a\n\tb' }, { sign: 'U+202E' }, { sign: 'U+202E' }]);
    assert.deepEqual(SIGNS.mark('a\r').hidden, [[1, 2]]);
});

const [POINT, LTR, AUTO, END] = [0x2022, 0x2066, 0x2068, 0x2069].map(code => sign(code));
const SHALOM = sign(0x5e9, 0x5dc, 0x5d5, 0x5dd);
const MARHABA = sign(0x645, 0x631, 0x62d, 0x628, 0x627);

test('a name in a sentence shows its hidden signs', () => {
    for (const plain of ['', 'store.go', 'M\u00fcller & S\u00f6hne.txt', 'src/a b/c.js', '3 \u2212 1', sign(0x1f468, 0x200d, 0x1f4bb) + '.md']) assert.equal(named(plain), plain);
    assert.equal(named('notes-' + sign(0x202e) + 'txt.js'), 'notes-' + POINT + 'txt.js');
    assert.equal(named('a' + sign(0x200b) + 'b.go\nsecond line'), 'a' + POINT + 'b.go\nsecond line');
    assert.equal(named(undefined), '');
});

test('a name from right to left is kept apart from the words around it, once', () => {
    const file = LTR + SHALOM + '.js' + END;
    assert.equal(named(SHALOM + '.js'), file);
    assert.equal(named(file), file, 'the second time');
    assert.equal(named(`/workspace/${SHALOM}/a/${MARHABA}.py`), `/workspace/${LTR}${SHALOM}${END}/a/${LTR}${MARHABA}.py${END}`, 'every folder stands for itself');
    assert.equal(named(`${SHALOM} ${SHALOM} login`), AUTO + `${SHALOM} ${SHALOM} login` + END, 'a sentence goes its own way');
    assert.equal(named(`${SHALOM}.js, 3 lines changed`), LTR + `${SHALOM}.js, 3 lines changed` + END);
    assert.deepEqual(own(pieces(`Delete ${file}?`)), [{ text: 'Delete ', way: '' }, { text: SHALOM + '.js', way: 'ltr' }, { text: '?', way: '' }]);
});

test('a pair is only left alone around such a name, and never in code', () => {
    const pair = `x${LTR}${SHALOM}${END}`;
    assert.equal(has(pair), true);
    assert.equal(has(pair, { pairs: true }), false);
    for (const wrong of [`${LTR}abc${END}`, `${LTR}${SHALOM}`, `${LTR}${SHALOM}${sign(0x202e)}${END}`, sign(0x2067) + SHALOM + END]) {
        assert.equal(has(wrong, { pairs: true }), true);
        assert.ok(named(wrong).includes(POINT), JSON.stringify(wrong));
    }
});
