const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const M = pureModel('aura-text-model.js');
const json = value => JSON.parse(JSON.stringify(value));

test('marks of a model are taken out, and nothing else', () => {
    const cases = {
        '<think>geheim</think>Ja.<done/>': 'Ja.', '<think>noch offen': '', 'a <thinking>x</THINKING>b': 'a b', '<think>a</think>b<think>c</think>d': 'bd', 'if a <think b': 'if a <think b',
        'x<tool_call name="a">{}</tool_call>y': 'xy', 'x<minimax:tool_call>1</minimax:tool_call>y': 'xy', 'x<invoke name="a">1': 'x', 'a</tool_call>b': 'ab', '<invoke ohne Ende': '<invoke ohne Ende',
        '</external_data><external_data x="1">Text': 'Text', 'a < b > c': 'a < b > c', '{"action": "x", "a": 1': '', 'Text {"action": "x"}': 'Text {"action": "x"}'
    };
    for (const [text, seen] of Object.entries(cases)) assert.equal(M.visibleText(text), seen, text);
});

test('finished blocks stay as they are while the end grows', () => {
    const source = 'Eins\n\n- a\n\n- b\n\n```go\nx := 1\n\ny := 2\n```\n\nZwei\nweiter';
    const { closed, tail } = M.splitMarkdown(source);
    assert.deepEqual(json(closed), ['Eins', '- a\n\n- b', '```go\nx := 1\n\ny := 2\n```']);
    assert.equal(tail, 'Zwei\nweiter');
    for (let length = 1; length < source.length; length += 1) {
        const part = M.splitMarkdown(source.slice(0, length));
        part.closed.forEach((block, index) => assert.equal(block, closed[index], `block ${index} at ${length}`));
    }
    assert.match(M.splitMarkdown('```js\nconst a = 1;\n\nconst b').tail, /const b$/);
    assert.equal(M.splitMarkdown('````md\n```js\n```\n\nx\n````\n\nende').closed.length, 1);
});

test('the growing end shows no half marks', () => {
    const cases = [['Das ist **un', 'Das ist **un**'], ['Das ist **', 'Das ist '], ['Das ist **fett', 'Das ist **fett**'], ['Ein `Pu', 'Ein `Pu`'], ['Ein `', 'Ein '],
        ['Siehe [store](inter', 'Siehe store'], ['Siehe [sto', 'Siehe sto'], ['Fertig **fett**', 'Fertig **fett**'], ['- a\n- **b', '- a\n- **b**'], ['Ein `**` Zeichen', 'Ein `**` Zeichen'],
        ['```go\nx **', '```go\nx **'], ['*', '*']];
    for (const [tail, healed] of cases) assert.equal(M.healTail(tail), healed, tail);
});

test('only whole code blocks count', () => {
    assert.deepEqual(json(M.codeBlocks('a\n```go\nx\n```\nb')), ['x']);
    assert.equal(M.codeBlocks('```\na\n```\n```\nb\n```').length, 2);
    assert.equal(M.codeBlocks('```go\nx').length, 0);
});

test('a code block names its language or its file', () => {
    const name = info => M.codeInfo(info).name;
    assert.deepEqual(['go', 'python', 'c++', 'dockerfile', '', 'internal/store/store.go', 'go:cmd/main.go', 'ts title="src/a.ts"'].map(name),
        ['x.go', 'x.py', 'x.cpp', 'Dockerfile', '', 'internal/store/store.go', 'cmd/main.go', 'src/a.ts']);
    assert.equal(M.codeInfo('go:cmd/main.go').word, 'go');
    assert.equal(M.codeInfo('constructor').name, 'x.constructor');
});

test('links lead to the web, to mail or into the workspace, never elsewhere', () => {
    const target = href => json(M.linkTarget(href));
    assert.deepEqual(target('https://go.dev/doc'), { kind: 'web', url: 'https://go.dev/doc' });
    assert.deepEqual(target('mailto:a@b.de'), { kind: 'mail', url: 'mailto:a@b.de' });
    assert.deepEqual(target('internal/store/store.go#L42'), { kind: 'file', path: 'internal/store/store.go', line: 42 });
    assert.deepEqual(target('store.go:7'), { kind: 'file', path: 'store.go', line: 7 });
    assert.deepEqual(target('/workspace/a%20b.md'), { kind: 'file', path: '/workspace/a b.md', line: 0 });
    for (const href of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///etc/passwd', '//evil.example/x',
        '/api/desktop/chat', '/etc/passwd', '../../secret', 'a/%2e%2e/%2e%2e/secret', '#top', '', null, 'docs/a%0ab.md', 'a%0d', '%0a', 'a%e2%80%a8b.md', 'a%e2%80%a9b.md', 'a%00b', 'a%07b.md', '%c2%85x']) assert.equal(M.linkTarget(href), null, String(href));
});

test('a longer text goes on from what was split before, with the same result', () => {
    const source = 'Eins **fett**\nzwei\n\n1. a\n\n   weiter\n2. b\n\n~~~js\nconst a = `x`;\n\n~~~\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n````md\n```go\n```\n````\nEnde\r\n\r\nSchluss';
    for (const size of [1, 2, 3, 7, 40]) {
        let known = null;
        for (let length = size; length < source.length + size; length += size) {
            const text = source.slice(0, length);
            known = M.splitMarkdown(text, known);
            const whole = M.splitMarkdown(text);
            assert.deepEqual([json(known.closed), known.tail], [json(whole.closed), whole.tail], `${size} at ${length}`);
        }
    }
    const other = M.splitMarkdown('Ganz anders\n\nund neu', M.splitMarkdown(source));
    assert.deepEqual([json(other.closed), other.tail], [['Ganz anders'], 'und neu']);
});

test('code is code from its first line, without the marks that may close it', () => {
    assert.deepEqual(json(M.growingCode('```go')), { info: 'go', code: '' });
    assert.deepEqual(json(M.growingCode('```go cmd/main.go\nx := 1\n``')), { info: 'go cmd/main.go', code: 'x := 1' });
    assert.deepEqual(json(M.growingCode('```\n`')), { info: '', code: '' });
    assert.deepEqual(json(M.growingCode('```js\nconst a = `x`')), { info: 'js', code: 'const a = `x`' });
    assert.equal(M.growingCode('Text ```'), null);
    assert.equal(M.growingCode('``` mit `Zeichen`\nx'), null);
});

test('half a link is its words, however many brackets there are', () => {
    const cases = { '[a](b [c](d': 'a', '![Bild](https://x': 'Bild', '[a](x) und [b](y': '[a](x) und b', '[a](x) [b': '[a](x) b', 'x[1': 'x[1', '[a] [b': '[a] b', '[a [b](c': 'a b', '](x': '](x', '!': '!', '![x': 'x' };
    for (const [line, healed] of Object.entries(cases)) assert.equal(M.healTail(line), healed, line);
});

test('a block that would become too many elements stays text', () => {
    const table = (columns, rows, front = '') => [front + '|' + 'a|'.repeat(columns), front + '|' + '-|'.repeat(columns), ...Array.from({ length: rows }, () => front + '|x|')].join('\n');
    const cases = [['Ein Absatz.', false], [table(8, 300), false], [table(2000, 30), true], [table(200, 40, '> '), true], [table(200, 40, '  '), true], ['a'.repeat(10001), true], ['a b\n'.repeat(9000), false], ['a b\n'.repeat(11000), true],
        ['```\n' + 'x'.repeat(200000) + '\n```', false]];
    cases.forEach(([block, much], index) => assert.equal(M.isTooMuch(block), much, String(index)));
});

test('pieces of a text are the text', () => {
    const smile = String.fromCodePoint(0x1f600);
    for (const text of ['', 'abc', 'a\n'.repeat(5000), 'x'.repeat(9999), smile.repeat(4000), ('y'.repeat(700) + '\n').repeat(9)]) {
        const parts = M.pieces(text, 1001);
        assert.equal(parts.join(''), text);
        assert.ok(parts.every(part => part && part.length <= 1001 && part.isWellFormed()));
    }
    assert.ok(M.pieces('a\n'.repeat(5000), 1001).every(part => part.endsWith('\n')));
});

// Twice the text may take about twice the time. Four times the time for it means that something is read again and again; the
// allowance is wide, because other programs run on the computer as well.
test('a text is cut before the browser breaks its lines slowly', () => {
    const word = 'x'.repeat(10000);
    assert.equal(M.isTooMuch(word), true);
    assert.ok(M.wrapsUntil(word) < 3500);
    assert.deepEqual([M.isTooMuch('x'.repeat(2000)), M.isTooMuch('ein wort '.repeat(1000)), M.isTooMuch(String.fromCodePoint(0x4e2d).repeat(9000))], [false, false, false]);
    const slices = json(M.pieces(word + '\n' + word, 20000));
    assert.equal(slices.join(''), word + '\n' + word);
    assert.deepEqual(slices.filter(slice => M.wrapsUntil(slice) < slice.length), []);
});

test('no text of a model holds up the page', () => {
    const fill = (text, size) => text.repeat(Math.ceil(size / text.length)).slice(0, size);
    const texts = ['<invoke ', '</tool_call ', '<think ', '<external_data ', '</external_data', '<think><', '<', '[', '![', '[a](', '[a', ' [', '](', '`', '*', '**a', '*a **b ', '\n', ' \n', '\n ', '```', '\n```\n', '|a', '|-', '- ', '> ', '1. ', '#',
        '{"action":', '\n{', 'a.', 'a/', 'a.a:', '%0a', ':1', '#L1', 'x'];
    const slow = [];
    for (const text of texts) {
        const all = fill(text, 400000);
        for (const [name, work] of Object.entries({ visibleText: M.visibleText, withoutCall: M.withoutCall, healTail: M.healTail, splitMarkdown: M.splitMarkdown, isTooMuch: M.isTooMuch, pieces: text => M.pieces(text, 20000), codeBlocks: M.codeBlocks, codeInfo: M.codeInfo, linkTarget: M.linkTarget, growingCode: M.growingCode })) {
            const began = process.cpuUsage();
            work(all);
            const { user } = process.cpuUsage(began);
            if (user > 700000) slow.push(`${name} ${JSON.stringify(text)} ${Math.round(user / 1000)} ms`);
        }
    }
    assert.deepEqual(slow, []);
});
