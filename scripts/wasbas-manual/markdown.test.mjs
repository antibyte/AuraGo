// Unit tests of the WasBas Handbook Markdown renderer (Part 0 section 13): every
// source extension once, an unknown cross reference, an unknown attribute and
// the entry-scoped anchors of repeated #### headings.
import assert from 'node:assert/strict';
import test from 'node:test';

import { hashInput } from './hash.mjs';
import { createHighlighter } from './highlight.mjs';
import { createLookups, createMarkdown, namesForAnchor, namesForName, parseFrontMatter } from './markdown.mjs';
import { buildManual } from './render-html.mjs';

const F = '`'.repeat(3);
const MIDDOT = String.fromCodePoint(0xb7);
const FILE = 'en/99-test.md';

const reference = {
  version: 1,
  lang: 'en',
  keywords: ['As', 'Dim', 'Do', 'End', 'Exit', 'For', 'If', 'Import', 'Loop', 'Next', 'Print', 'Public', 'Step', 'Sub', 'Then', 'To'],
  types: ['Integer', 'String'],
  builtins: [
    { name: 'Input', aliases: [], kind: 'statement', category: 'console', doc: '', example: '', suspends: true, signatures: [] },
    {
      name: 'Len',
      aliases: [],
      kind: 'function',
      category: 'string',
      doc: '',
      example: '',
      suspends: false,
      signatures: [{ label: 'Len(s As String) As Integer', params: [{ name: 's', type: 'String', optional: false, default: '' }], returns: 'Integer' }],
    },
    { name: 'LineInput', aliases: ['Line Input'], kind: 'statement', category: 'console', doc: '', example: '', suspends: true, signatures: [] },
    { name: 'KEY_RIGHT', aliases: [], kind: 'const', category: 'input', doc: '', example: '', suspends: false, signatures: [] },
    { name: 'KEY_SPACE', aliases: [], kind: 'const', category: 'input', doc: '', example: '', suspends: false, signatures: [] },
  ],
  topics: [],
};

const diagnostics = {
  version: 1,
  diagnostics: [{ code: 'WB1020', severity: 'error', template: "'Exit {kind}' is not inside a {kind} block" }],
  runtime: [{ number: 9, message: 'Subscript out of range' }],
};

function chapter(id, bodyLines) {
  return ['---', `id: ${id}`, `title: ${id} title`, `summary: ${id} summary.`, '---', ...bodyLines].join('\n');
}

// render parses one chapter, builds its anchor and name tables the way
// render-html.mjs does for the whole manual, and renders it.
function render(text) {
  const lookups = createLookups(reference, diagnostics);
  const md = createMarkdown({ lookups, highlight: createHighlighter(reference) });
  const front = parseFrontMatter(text, FILE);
  assert.deepEqual(front.errors, []);
  const parsed = md.parseChapter({ file: FILE, chapterId: front.id, captionKey: '99', body: front.body });
  const anchors = new Set([front.id, ...parsed.anchors.map((a) => a.id)]);
  const names = new Map();
  for (const a of parsed.anchors) for (const n of namesForAnchor(a.id, lookups)) names.set(n, a.id);
  for (const n of parsed.names) for (const v of namesForName(n.name, lookups)) names.set(v, n.anchor);
  const resolve = (target) => (anchors.has(target) ? target : names.get(target.toLowerCase()) ?? null);
  const rendered = md.renderChapter(parsed, { resolve, hasAnchor: (id) => anchors.has(id), shotSize: () => ({ width: 320, height: 180 }) });
  return { front, parsed, names, html: rendered.html, errors: [...parsed.errors, ...rendered.errors] };
}

const SAMPLE = chapter('sample', [
  '',
  'See [[Len]], [[List.Add|the Add method]] and [[sample--loops]].',
  '',
  '## Loops',
  '',
  `${F}syntax`,
  'For *counter* = *start* To *end* [Step *step*]',
  F,
  '',
  `${F}basic title="Count \\"three\\""`,
  'For i = 1 To 3',
  "    Print i ' count",
  'Next',
  F,
  `${F}output`,
  ' 1',
  ' 2',
  ' 3',
  F,
  '',
  `${F}basic stdin="Bob\\nAda" keys="x"`,
  'Dim n As String',
  'Input n',
  F,
  '',
  `${F}basic graphics frames=2`,
  'Screen 320, 180',
  F,
  '',
  `${F}basic error=WB1020`,
  'Exit For',
  F,
  '',
  `${F}basic runtime-error=9`,
  'Dim a(2) As Integer',
  'a(5) = 1',
  F,
  '',
  `${F}basic no-run`,
  'Do',
  'Loop',
  F,
  '',
  `${F}basic fragment`,
  'If x Then',
  'End If',
  F,
  '',
  `${F}basic project="two" file="main.bas"`,
  'Import Helper',
  'Hello',
  F,
  `${F}basic project="two" file="helper.bas"`,
  'Public Sub Hello()',
  '    Print "Hello"',
  'End Sub',
  F,
  `${F}output`,
  'Hello',
  F,
  '',
  `${F}text`,
  'a/',
  '  b.txt',
  F,
  '',
  '> [!TIP]',
  '> Tip body.',
  '',
  '> [!NOTE]',
  '> Note body.',
  '',
  '> [!WARNING]',
  '> Warning body.',
  '',
  '> [!QBASIC]',
  '> QBasic body.',
  '',
  '> A plain quote.',
  '',
  '| Mode | Runs |',
  '|---|---|',
  '| run | yes |',
  '',
  '![A diagram](assets/diagram.svg)',
  '',
  '## Len {#ref-len}',
  '',
  '{{signatures Len}}',
  '',
  'Returns the length.',
  '',
  '## Input {#ref-input}',
  '',
  '{{names LineInput}}',
  '',
  '{{signatures Input}}',
  '',
  '## WB1020 {#wb-1020}',
  '',
  '{{diagnostic WB1020}}',
  '',
  '## Error 9 {#rt-9}',
  '',
  '{{runtime 9}}',
  '',
  'See [[rt-9]] and [[WB1020]].',
  '',
  '## List {#cls-list}',
  '',
  '### List.Add {#cls-list-add}',
  '',
  'Adds an item.',
  '',
]);

test('renders every source extension once', () => {
  const r = render(SAMPLE);
  assert.deepEqual(r.errors, []);
  assert.equal(r.front.id, 'sample');
  const has = (fragment) => assert.ok(r.html.includes(fragment), `missing ${fragment}`);
  has('<h2 id="sample--loops">Loops</h2>');
  has('<a class="wbm-xref" href="#ref-len" data-anchor="ref-len">Len</a>');
  has('<a class="wbm-xref" href="#cls-list-add" data-anchor="cls-list-add">the Add method</a>');
  has('<a class="wbm-xref" href="#sample--loops" data-anchor="sample--loops">sample--loops</a>');
  has('<pre class="wbm-syntax">For <var>counter</var> = <var>start</var> To <var>end</var> <span class="wbm-opt">[Step <var>step</var>]</span></pre>');
  has('<figure class="wbm-example" data-example="sample-1" data-mode="run">');
  has('<span class="wbm-example-title">Count &quot;three&quot;</span>');
  has('<span class="wbm-example-actions"><button type="button" class="wbm-btn" data-wbm-action="copy" data-i18n="wasbas.manual.copy">Copy</button><button type="button" class="wbm-btn" data-wbm-action="open" data-i18n="wasbas.manual.open_in_editor">Open in editor</button></span>');
  has('<pre class="wbm-code"><code><span class="hl-kw">For</span> i <span class="hl-op">=</span> <span class="hl-num">1</span> <span class="hl-kw">To</span> <span class="hl-num">3</span>');
  has("<span class=\"hl-com\">' count</span>");
  has('<pre class="wbm-output"> 1\n 2\n 3</pre>');
  has('<span class="wbm-example-title">Example 99.2</span>');
  has('<img class="wbm-shot" src="/wasbas-manual/img/ex-');
  has('width="320" height="180">');
  has('<figcaption class="wbm-example-head"><span class="wbm-mistake" data-i18n-title="wasbas.manual.example_mistake_title" title="This example shows a mistake on purpose. The line below it names the message you get."><svg class="wbm-mistake-icon"');
  has('<span data-i18n="wasbas.manual.example_mistake">Wrong on purpose</span></span><span class="wbm-example-title">');
  assert.equal((r.html.match(/class="wbm-mistake"/g) || []).length, 2);
  has('<p class="wbm-error-note"><strong>Does not compile, on purpose.</strong> The checker reports <a class="wbm-xref" href="#wb-1020" data-anchor="wb-1020">WB1020</a>.</p>');
  has('<p class="wbm-error-note"><strong>Stops with a runtime error, on purpose.</strong> <a class="wbm-xref" href="#rt-9" data-anchor="rt-9">Error 9</a>: Subscript out of range.</p>');
  has('<p class="wbm-file-name">helper.bas</p>\n<pre class="wbm-code" data-file="helper.bas"><code>');
  has('<pre class="wbm-text">a/\n  b.txt</pre>');
  has('<aside class="wbm-callout wbm-callout-tip">\n<p class="wbm-callout-title">Tip</p>\n<p>Tip body.</p>\n</aside>');
  has('<aside class="wbm-callout wbm-callout-note">');
  has('<aside class="wbm-callout wbm-callout-warning">');
  has('<p class="wbm-callout-title">QBasic and VB</p>');
  has('<blockquote>\n<p>A plain quote.</p>\n</blockquote>');
  has('<div class="wbm-table-wrap"><table class="wbm-table">');
  has('<img class="wbm-figure" src="/wasbas-manual/img/diagram.svg" alt="A diagram">');
  has('<section class="wbm-entry" data-anchor="ref-len">\n<h2 id="ref-len">Len</h2>');
  has(`<p class="wbm-kind">Function ${MIDDOT} String</p>`);
  has('<td><code>Len(s As String) As Integer</code></td><td><code>Integer</code></td>');
  has(`<p class="wbm-kind">Statement ${MIDDOT} Console</p>`);
  has("<div class=\"wbm-diag\">\n<p><code class=\"wbm-code-badge\">WB1020</code> <span class=\"wbm-severity\">Error</span></p>\n<p class=\"wbm-template\">'Exit <var>kind</var>' is not inside a <var>kind</var> block</p>\n</div>");
  has('<div class="wbm-rt">\n<p><code class="wbm-code-badge">9</code> <span class="wbm-severity">Runtime error</span></p>\n<p class="wbm-template">Subscript out of range</p>\n</div>');
  has('<section class="wbm-entry" data-anchor="cls-list">\n<h2 id="cls-list">List</h2>\n<section class="wbm-entry" data-anchor="cls-list-add">\n<h3 id="cls-list-add">List.Add</h3>');
  assert.ok(r.html.endsWith('</section>\n</section>\n'));

  const ex = r.parsed.examples;
  assert.deepEqual(ex.map((e) => e.mode), ['run', 'run', 'graphics', 'error', 'runtime-error', 'no-run', 'fragment', 'run']);
  assert.equal(ex[0].title, 'Count "three"');
  assert.equal(ex[0].line, 15);
  assert.equal(ex[0].output, ' 1\n 2\n 3\n');
  assert.equal(ex[1].title, 'Example 99.2');
  assert.equal(ex[1].stdin, 'Bob\nAda');
  assert.equal(ex[1].keys, 'x');
  assert.equal(ex[1].output, null);
  assert.equal(ex[2].frames, 2);
  assert.match(ex[2].image, /^img\/ex-[0-9a-f]{16}\.png$/);
  assert.equal(ex[3].error, 'WB1020');
  assert.equal(ex[4].runtimeError, 9);
  assert.deepEqual(ex[7].files.map((f) => f.name), ['main.bas', 'helper.bas']);
  assert.equal(ex[7].output, 'Hello\n');
  assert.deepEqual(r.parsed.images, [{ name: 'diagram.svg', line: 90 }]);

  assert.equal(r.names.get('len'), 'ref-len');
  assert.equal(r.names.get('lineinput'), 'ref-input');
  assert.equal(r.names.get('line input'), 'ref-input');
  assert.equal(r.names.get('wb1020'), 'wb-1020');
  assert.equal(r.names.get('rt9'), 'rt-9');
  assert.equal(r.names.get('list'), 'cls-list');
  assert.equal(r.names.get('list.add'), 'cls-list-add');
  assert.deepEqual(r.parsed.sections.map((s) => s.id), ['sample--loops', 'ref-len', 'ref-input', 'wb-1020', 'rt-9', 'cls-list', 'cls-list-add']);
  assert.deepEqual(r.parsed.docs.find((d) => d.id === 'ref-len'), { id: 'ref-len', chapter: 'sample', kind: 'ref', title: 'Len', text: 'Returns the length.', words: '' });
});

test('an unknown cross reference fails', () => {
  const r = render(chapter('bad', ['', 'First line.', 'See [[Nowhere]] here.', '']));
  assert.deepEqual(r.errors, [{ file: FILE, line: 8, message: 'unknown cross reference [[Nowhere]]' }]);
});

// M4b B2: while manual.json says "coverage": "partial", an unresolved [[target]] renders as its text and the build
// logs one pending line per distinct target; with "complete" every unresolved reference is an error.
test('an unresolved cross reference is pending while coverage is partial', () => {
  const text = chapter('pend', ['', 'See [[Nowhere]] and [[Nowhere|the missing entry]].', '']);
  const build = (coverage) => {
    const manual = {
      title: 'T',
      subtitle: 'S',
      edition: 'E',
      language: 'L',
      coverage,
      parts: [{ id: 'start', numeral: 'I', title: 'Start', color: '#1D9E75', chapters: ['01-pend'] }],
    };
    return buildManual({
      manual,
      manualText: JSON.stringify(manual, null, 2),
      sources: new Map([['01-pend', { file: 'en/01-pend.md', text }]]),
      reference,
      diagnostics,
      readAsset: () => null,
      shotSize: () => ({ width: 320, height: 180 }),
    });
  };
  const partial = build('partial');
  assert.deepEqual(partial.problems, []);
  assert.deepEqual(partial.pending, ['pending link Nowhere (documentation/wasbas-manual/en/01-pend.md:7)']);
  const html = partial.outputs.get('chapters/pend.html');
  assert.ok(html.includes('<p>See Nowhere and the missing entry.</p>'), html);
  assert.ok(!html.includes('wbm-xref'));
  const complete = build('complete');
  const unknown = { file: 'documentation/wasbas-manual/en/01-pend.md', line: 7, message: 'unknown cross reference [[Nowhere]]' };
  assert.deepEqual(complete.problems, [unknown, unknown]);
});

test('an unknown fence attribute fails', () => {
  const r = render(chapter('bad', ['', `${F}basic colour=red`, 'Print 1', F, '']));
  assert.deepEqual(r.errors, [{ file: FILE, line: 7, message: "unknown attribute 'colour' on a basic block" }]);
});

test('a cross reference with a bar inside a table cell fails', () => {
  const r = render(chapter('bad', ['', '| A | B |', '|---|---|', '| [[Len|the length]] | x |', '']));
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0].message, /inside a table write \\\| for the bar of a cross reference/);
});

test('a callout marker with text on its line and a directive in running text fail', () => {
  const r = render(chapter('bad', ['', '> [!TIP] text on the same line', '', 'Use {{names Len}} in the middle of a sentence.', '']));
  assert.equal(r.errors.length, 2);
  assert.match(r.errors[0].message, /callout marker is a line of its own/);
  assert.match(r.errors[1].message, /directive must be a paragraph of its own/);
});

test('an anchor longer than 128 characters fails', () => {
  const r = render(chapter('bad', ['', `## ${'a'.repeat(130)}`, '']));
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0].message, /has \d+ characters; the limit is 128/);
});

test('a {{names}} entry with a bad name fails', () => {
  const r = render(chapter('bad', ['', '## Len {#ref-len}', '', '{{names Len, Bad Name}}', '']));
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0].message, /a name in \{\{names\}\} must match .*, got 'Bad Name'/);
});

test('the screenshot name follows the keys text', () => {
  const image = (keys) => render(chapter('shot', ['', `${F}basic graphics keys="${keys}"`, 'Screen 320, 180', F, ''])).parsed.examples[0].image;
  assert.match(image('a'), /^img\/ex-[0-9a-f]{16}\.png$/);
  assert.notEqual(image('a'), image('b'));
});

// M4b B5: hold="KEY@frame+frames ..." scripts held keys for run and graphics examples; the screenshot name changes
// only when there are presses.
test('a hold attribute lists key presses and is checked', () => {
  const shot = (attrs) => render(chapter('hold', ['', `${F}basic graphics frames=10${attrs}`, 'Screen 320, 180', F, '']));
  const held = shot(' hold="right@0+3 SPACE@5"');
  assert.deepEqual(held.errors, []);
  assert.deepEqual(held.parsed.examples[0].hold, [{ frame: 0, key: 'RIGHT', hold: 3 }, { frame: 5, key: 'SPACE', hold: 1 }]);
  assert.notEqual(held.parsed.examples[0].image, shot('').parsed.examples[0].image);
  const bad = render(chapter('bad', ['', `${F}basic hold="RITE@0"`, 'Print 1', F, '', `${F}basic no-run hold="RIGHT@0"`, 'Do', 'Loop', F, '']));
  assert.deepEqual(bad.errors.map((e) => e.line), [7, 11]);
  assert.match(bad.errors[0].message, /unknown key 'RITE' in hold/);
  assert.match(bad.errors[1].message, /'hold' needs a run or graphics example/);
});

test('repeated headings get entry-scoped and numbered anchors', () => {
  const r = render(chapter('dup', [
    '',
    '## Notes',
    '',
    '### Details',
    '',
    'One.',
    '',
    '### Details',
    '',
    'Two.',
    '',
    '## Len {#ref-len}',
    '',
    '#### Example',
    '',
    'Len example.',
    '',
    '## Input {#ref-input}',
    '',
    '#### Example',
    '',
    'Input example.',
    '',
  ]));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.parsed.anchors.map((a) => a.id), ['dup--notes', 'dup--details', 'dup--details-2', 'ref-len', 'ref-len--example', 'ref-input', 'ref-input--example']);
  assert.ok(r.html.includes('<h4 id="ref-len--example">Example</h4>'));
});

// The same input and bytes are pinned in internal/wasbas/manual/fresh_test.go
// (TestHashPin), so Node and Go hash identical streams (CR-M1-1).
test('the source hash input matches the Go side byte for byte', () => {
  const files = [
    { path: 'documentation/wasbas-manual/b.png', data: Buffer.from([0x89, 0x0d, 0x0a]) },
    { path: 'documentation/wasbas-manual/a.md', data: Buffer.from('x\r\ny\n', 'latin1') },
  ];
  const got = hashInput(files, Buffer.from('R'), Buffer.from('D'));
  const want = Buffer.from('documentation/wasbas-manual/a.md\x00x\ny\n\x00documentation/wasbas-manual/b.png\x00\x89\r\n\x00reference\x00R\x00diagnostics\x00D\x00', 'latin1');
  assert.ok(got.equals(want), `got ${JSON.stringify(got.toString('latin1'))}`);
});
