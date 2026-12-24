// The hints between the letters, with the recorded answers of the real servers (ui/testdata/code-studio-lsp).
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');
const { recorded } = require('./lsp-answers.fixture.cjs');

const MODEL = pureModel('lsp-hints-model.js');
const plain = value => JSON.parse(JSON.stringify(value));
const ALL = { parameterHints: 'all', typeHints: true };

function shown(language, settings = ALL) {
    const { inlayHint, text } = recorded(language);
    const rows = text.split('\n');
    const lineText = line => rows[line - 1];
    return plain(MODEL.wantedHints(MODEL.hintsFromAnswer(inlayHint, { lines: rows.length, lineText }), settings, lineText)).map(hint => `${hint.line}:${hint.character} ${hint.text}`);
}

test('gopls: parts become one text without the gaps', () => {
    assert.deepEqual(shown('go'), ['19:4 store.Satellite', '19:9 error', '33:5 store.Satellite', '34:6 bool', '35:6 int', '35:11 store.Satellite', '46:5 store.Satellite', '46:8 bool', '46:19 from:', '46:30 limit:']);
});

test('TypeScript: a type has no colon, and a constant that is a function no type', () => {
    const hints = shown('typescript');
    assert.ok(hints.includes('19:13 Ring[]') && hints.includes('9:21 number') && hints.includes('20:42 scale:'), hints.join(', '));
    assert.deepEqual(hints.filter(hint => hint.startsWith('16:')), ['16:38 Kind']);
});

test('clangd 14 answers its own request with words for the kinds', () => {
    assert.equal(recorded('cpp').hintMethod, 'clangd/inlayHints');
    assert.deepEqual(shown('cpp'), ['14:15 double', '20:14 radius:', '21:16 double', '21:26 body:', '21:31 steps:', '22:21 scale:']);
});

test('names only in front of plain values, and each kind by itself', () => {
    assert.deepEqual(shown('go', { parameterHints: 'values', typeHints: false }), ['46:30 limit:']);
    assert.deepEqual(shown('typescript', { parameterHints: 'values', typeHints: false }), ['20:42 scale:', '23:78 width:']);
    assert.deepEqual(shown('typescript', { parameterHints: 'off', typeHints: false }), []);
    assert.ok(shown('go', { parameterHints: 'off', typeHints: true }).every(hint => !hint.endsWith(':')));
    const values = ['1', '-1', '.5', '"a"', "'a'", '`a`', 'f"a"', 'true)', 'nil', 'None, x', 'undefined'];
    const others = ['a', 'nilly', 'trueish', 'f(1)', '[1]', '&x', 'x => 1', '-x', ''];
    const wants = text => MODEL.wantedHints([{ line: 1, character: 0, kind: 'parameter', text: 'a:' }], { parameterHints: 'values' }, () => text).length === 1;
    assert.deepEqual(values.filter(text => !wants(text)), []);
    assert.deepEqual(others.filter(wants), []);
});

test('long texts are cut and keep the whole one as a title; nonsense is left out', () => {
    const read = (list, text = 'x'.repeat(50)) => plain(MODEL.hintsFromAnswer(list, { lines: 1, lineText: () => text }));
    const at = { line: 0, character: 3 };
    const [long] = read([{ position: at, kind: 1, label: ': Map<string, Array<{ name: string }>>' }]);
    assert.equal(long.title, 'Map<string, Array<{ name: string }>>');
    assert.ok(long.text.length <= 32 && long.text.endsWith('…'));
    assert.deepEqual(read([null, {}, { position: at }, { position: at, label: ' ' }, { position: at, kind: 1, label: ':' }, { position: { line: 7, character: 0 }, label: 'x' }, { position: { line: 0, character: 99 }, label: 'x' }]), []);
    assert.deepEqual(read([{ position: at, label: 'x:' }], 'x'.repeat(2001)), []);
    for (const answer of [null, undefined, {}, 'x']) assert.deepEqual(read(answer), []);
});

test('what stays when somebody types right beside a hint', () => {
    const keeps = (kind, removed, inserted, end) => MODEL.keepsHint(kind, { removed, inserted, end });
    assert.ok(keeps('type', '', 'a', true) && keeps('type', 'at', '', true) && keeps('type', '', 'ü', true));
    assert.ok(!keeps('type', '', ',', true) && !keeps('type', '', ' ', true) && !keeps('type', '', '\n', true) && !keeps('type', '', 'a', false));
    assert.ok(keeps('parameter', '', '"', false) && keeps('parameter', '', '1', false) && keeps('parameter', '', '&x', false));
    assert.ok(!keeps('parameter', '"', '', false) && !keeps('parameter', '', ')', false) && !keeps('parameter', '', ', ', false) && !keeps('parameter', '', '\n', false));
});

test('only the lines around the screen are asked about, and none twice', () => {
    const ask = (...args) => plain(MODEL.rangeToAsk(...args));
    assert.deepEqual(ask(1, 30, 1000, []), [1, 80]);
    assert.equal(ask(10, 40, 1000, [[1, 80]]), null);
    assert.deepEqual(ask(60, 90, 1000, [[1, 80]]), [81, 140]);
    assert.deepEqual(ask(300, 330, 1000, [[1, 140], [350, 400]]), [250, 349]);
    assert.equal(ask(1, 12, 12, [[1, 12]]), null);
    assert.deepEqual(plain(MODEL.addRange([[1, 80], [200, 220]], [81, 140])), [[1, 140], [200, 220]]);
    assert.deepEqual(plain(MODEL.addRange([[1, 140], [200, 220]], [120, 210])), [[1, 220]]);
});
