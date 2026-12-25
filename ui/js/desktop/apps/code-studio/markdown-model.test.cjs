// Run: node --test ui/js/desktop/apps/code-studio/markdown-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const mod = { exports: {} };
new Function('module', fs.readFileSync(path.join(__dirname, 'markdown-model.js'), 'utf8'))(mod);
const M = mod.exports;

// The library the page has.
const page = { URL, document: { currentScript: { src: 'http://localhost/js/vendor/markdown-it.min.js' } } };
page.window = page.self = page;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../../vendor/markdown-it.min.js'), 'utf8'), page);
const markdown = M.createMarkdown(page.markdownit);

const MARK = 'secret-mark';
function html(text) {
    const document = markdown.parse(text);
    const slots = [];
    return { text: markdown.render(document.blocks, slots, MARK, document.references), slots, document };
}
const shape = document => document.blocks.map(block => [block.start, block.end, block.tokens[0].type, block.source, block.raw, block.open]);

test('a text becomes blocks with their lines', () => {
    const { blocks } = markdown.parse('# Title\n\nOne\ntwo\n\n- a\n- b\n\n\n```go\nx\n```\n');
    assert.deepEqual(blocks.map(block => [block.start, block.end, block.tokens[0].type]), [[0, 1, 'heading_open'], [2, 4, 'paragraph_open'], [5, 7, 'bullet_list_open'], [9, 12, 'fence']]);
    assert.deepEqual(markdown.parse('').blocks, []);
    assert.deepEqual(markdown.parse('a\r\nb\r\n\r\nc').lines, ['a', 'b', '', 'c']);
});

test('front matter is a block of its own and no heading', () => {
    const { document, slots } = html('---\ntitle: Orbit\ndraft: true\n---\n\n# Text\n');
    assert.deepEqual(document.blocks.map(block => [block.start, block.end]), [[0, 4], [5, 6]]);
    assert.deepEqual([slots[0].kind, slots[0].info, slots[0].content], ['code', 'yaml', 'title: Orbit\ndraft: true\n']);
    assert.equal(markdown.parse('---\n\ntext\n').blocks[0].tokens[0].type, 'hr', 'without an end it is a line');
    assert.equal(markdown.parse('a\n\n---\nb: c\n---\n').blocks.length, 3, 'and only at the start');
});

test('after a change only the blocks around it are new', () => {
    const lines = Array.from({ length: 300 }, (_, index) => `Paragraph ${index} with \`code\`.\n`);
    const before = markdown.parse(lines.join('\n'));
    const objects = [...before.blocks];
    lines[150] = 'Paragraph 150 changed.\n\nAnd one more.\n';
    const after = markdown.update(before, lines.join('\n'));
    assert.ok(after.part);
    assert.equal(after.blocks.length, 301);
    assert.equal(after.blocks.filter(block => objects.includes(block)).length, 299);
    assert.deepEqual(shape(after), shape(markdown.parse(lines.join('\n'))));
    assert.equal(markdown.update(after, lines.join('\n')), after, 'the same text is the same document');
});

test('whatever is typed, the blocks are those of the whole text', () => {
    const parts = ['# Title', 'Some words', '', '', '- item', '  - inner', '1. one', '```', '```js', '~~~', '    code', '> quote', '---', '===', '| a | b |', '|---|---|', '| 1 | 2 |', '<details>', '</details>', '<div>', '</div>', '<!--', '-->',
        '[link]: http://example.org', '[link]', '- [ ] task', '\tx', '...', '<b>inline</b>', '***'];
    let seed = 12345;
    const random = most => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * most); };
    let partly = 0;
    for (let round = 0; round < 60; round += 1) {
        const lines = Array.from({ length: 5 + random(60) }, () => parts[random(parts.length)]);
        let document = markdown.parse(lines.join('\n'));
        for (let step = 0; step < 25; step += 1) {
            const at = random(lines.length + 1), out = random(4), into = Array.from({ length: random(4) }, () => parts[random(parts.length)]);
            lines.splice(at, out, ...into);
            document = markdown.update(document, lines.join('\n'));
            if (document.part) partly += 1;
            const whole = markdown.parse(lines.join('\n'));
            assert.deepEqual(shape(document), shape(whole), `round ${round}, step ${step}`);
            assert.equal(document.names, whole.names);
        }
    }
    assert.ok(partly > 300, 'most changes stay small: ' + partly);
});

test('another address for a name reaches every block that uses it', () => {
    const before = markdown.parse('See [docs].\n\nPlain.\n\n[docs]: http://a.example\n');
    markdown.render(before.blocks, [], MARK, before.references);
    const plain = before.blocks[1];
    const after = markdown.update(before, 'See [docs].\n\nPlain.\n\n[docs]: http://b.example\n');
    assert.match(markdown.render(after.blocks, [], MARK, after.references), /b\.example/);
    assert.equal(after.blocks[1], plain);
});

test('code, pictures and tasks are built and not written', () => {
    const { text, slots } = html('![A <b>](http://x.example/a.png "T")\n\n```js title\nalert("<script>")\n```\n\n- [ ] open\n- [x] done\n- no task\n');
    assert.doesNotMatch(text, /<img|alert|x\.example/);
    assert.deepEqual(slots.filter(slot => slot.kind === 'picture').map(({ src, alt, title }) => [src, alt, title]), [['http://x.example/a.png', 'A <b>', 'T']]);
    assert.deepEqual(slots.filter(slot => slot.kind === 'code').map(({ info, content }) => [info, content]), [['js title', 'alert("<script>")\n']]);
    assert.deepEqual(slots.filter(slot => slot.kind === 'task').map(slot => [slot.line, slot.done]), [[6, false], [7, true]]);
    assert.doesNotMatch(text, /\[x\]/);
    slots.forEach((_, index) => assert.ok(text.includes(`title="${MARK} ${index}"`)));
});

test('columns of a table have a side and no style', () => {
    const { text } = html('| a | b |\n|:-:|--:|\n| 1 | 2 |\n');
    assert.match(text, /<th align="center">a<\/th>\s*<th align="right">b<\/th>/);
    assert.doesNotMatch(text, /style=/);
});

test('notes as on GitHub', () => {
    const { slots, text } = html('> [!WARNING]\n> Do not do this.\n');
    assert.equal(slots.find(slot => slot.kind === 'note').note, 'warning');
    assert.doesNotMatch(text, /WARNING/);
    assert.ok(!html('> [!OTHER]\n> x\n').slots.some(slot => slot.kind === 'note'));
    assert.ok(!html('> [!NOTE] in a line\n').slots.some(slot => slot.kind === 'note'));
});

test('HTML that is opened in one block and closed in another belongs together', () => {
    const units = text => M.unitsOf(markdown.parse(text).blocks).map(unit => unit.length);
    assert.deepEqual(units('<details>\n<summary>More</summary>\n\n- a\n\ntext\n\n</details>\n\nafter\n'), [4, 1]);
    assert.deepEqual(units('<div>\n\na\n\nb\n'), [1, 1, 1], 'nobody closes it');
    assert.deepEqual(units('<br>\n\n<!-- <div> -->\n\nx\n'), [1, 1, 1]);
    assert.deepEqual(units('<div align="center">\n<div>\n\na\n\n</div>\n\n</div>\n\nb\n'), [4, 1]);
});

test('a link leads into the project, to a page, or nowhere', () => {
    const to = address => M.linkTarget(address, '/workspace/docs');
    assert.deepEqual(to('api.md'), { kind: 'file', path: '/workspace/docs/api.md', line: 0, anchor: '' });
    assert.deepEqual(to('../cmd/main.go#L12-L20'), { kind: 'file', path: '/workspace/cmd/main.go', line: 12, anchor: '' });
    assert.deepEqual(to('/README.md#set-up'), { kind: 'file', path: '/workspace/README.md', line: 0, anchor: 'set-up' });
    assert.deepEqual(to('./gr%C3%BC%C3%9Fe.md?raw=1').path, '/workspace/docs/gr\u00fc\u00dfe.md');
    assert.deepEqual(to('#set-up'), { kind: 'anchor', anchor: 'set-up' });
    assert.equal(to('https://example.org/a b').url, 'https://example.org/a%20b');
    assert.equal(to('//example.org/x').url, 'https://example.org/x');
    assert.equal(to('mailto:a@example.org').kind, 'mail');
    const nowhere = ['javascript:alert(1)', ' java\nscript:alert(1)', '\u0001javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'vbscript:x', 'data:text/html,<script>', 'file:///etc/passwd', 'blob:http://x/1', 'aurago://x', '../../etc/passwd', '%2e%2e/%2e%2e/etc', 'a\\b', '#', '', null];
    for (const address of nowhere) assert.equal(to(address), null, JSON.stringify(address));
});

test('a picture is in the project, in the text or on the net', () => {
    const from = address => M.pictureTarget(address, '/workspace/docs');
    assert.deepEqual(from('img/a.png'), { kind: 'file', path: '/workspace/docs/img/a.png' });
    assert.deepEqual(from('https://evil.example/p.gif?u=1'), { kind: 'remote', url: 'https://evil.example/p.gif?u=1', host: 'evil.example' });
    assert.equal(from('//evil.example/p.gif').kind, 'remote');
    assert.equal(from('data:image/png;base64,AA==').kind, 'inline');
    for (const address of ['data:text/html,x', 'javascript:1', 'mailto:a@b.c', '#x', '../../x.png', 'a\u0000b.png']) assert.equal(from(address), null, address);
});

test('a heading has the name GitHub gives it', () => {
    const used = new Map();
    assert.deepEqual(['Set up & run', 'Set up & run', '\u00dcbersicht: V1.2', 'a_b-c'].map(text => M.headingSlug(text, used)), ['set-up--run', 'set-up--run-1', '\u00fcbersicht-v12', 'a_b-c']);
});

test('a task changes its sign in the text', () => {
    assert.equal(M.toggledTask('- [ ] write tests', false), '- [x] write tests');
    assert.equal(M.toggledTask('  12. [X] done', true), '  12. [ ] done');
    assert.equal(M.toggledTask('> * [ ] in a quote', false), '> * [x] in a quote');
    assert.equal(M.toggledTask('- [x] done', false), '', 'somebody else was faster');
    assert.equal(M.toggledTask('text [ ] x', false), '');
    const start = Date.now();
    M.toggledTask('- '.repeat(20000) + 'x', false);
    M.openTags('<div "'.repeat(20000));
    assert.ok(Date.now() - start < 2000, 'no input makes it slow');
});

test('lines and places are found from each other', () => {
    const marks = [{ line: 0, top: 0 }, { line: 10, top: 100 }, { line: 12, top: 500 }, { line: 20, top: 600 }];
    assert.equal(M.placeOfLine(marks, 5), 50);
    assert.equal(M.placeOfLine(marks, 11), 300);
    assert.equal(M.placeOfLine(marks, 99), 600);
    assert.equal(M.lineOfPlace(marks, 300), 11);
    assert.equal(M.lineOfPlace(marks, -5), 0);
    assert.equal(M.placeOfLine([], 5), 0);
});
