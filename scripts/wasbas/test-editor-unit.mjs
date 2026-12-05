// Unit tests for the WasBas IDE editor helpers (Part 0 §8.1): the tokenizer and the indentation/fold scanner of
// wasbas-lang.js, the editor load path of wasbas-editor.js and the pure helpers of wasbas-check.js. The classic scripts
// run in a fresh vm context each, without CodeMirror and without a DOM.
// Run: node scripts/wasbas/test-editor-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const APP_DIR = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'wasbas');
const BUILTIN = 'variableName.special variableName.standard';

// loadIDE runs the given app scripts in one fresh context and returns its window.WasBasIDE.
function loadIDE(files, globals) {
  const window = {};
  const context = vm.createContext(Object.assign({ window, console }, globals || {}));
  for (const name of files) {
    const filename = path.join(APP_DIR, name);
    vm.runInContext(readFileSync(filename, 'utf8'), context, { filename });
  }
  return window.WasBasIDE;
}

// plain copies values out of the vm realm so deepEqual compares data, not prototypes.
function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

// Stream mirrors the CodeMirror StringStream methods the tokenizer uses.
class Stream {
  constructor(string) {
    this.string = string;
    this.pos = 0;
    this.start = 0;
  }
  eol() { return this.pos >= this.string.length; }
  sol() { return this.pos === 0; }
  peek() { return this.string.charAt(this.pos) || undefined; }
  next() { return this.pos < this.string.length ? this.string.charAt(this.pos++) : undefined; }
  eat(match) {
    const ch = this.string.charAt(this.pos);
    const ok = typeof match === 'string' ? ch === match : ch && (typeof match.test === 'function' ? match.test(ch) : match(ch));
    if (!ok) return undefined;
    this.pos++;
    return ch;
  }
  eatWhile(match) {
    const start = this.pos;
    while (this.eat(match) !== undefined) { /* advance */ }
    return this.pos > start;
  }
  eatSpace() {
    const start = this.pos;
    while (/\s/.test(this.string.charAt(this.pos))) this.pos++;
    return this.pos > start;
  }
  skipToEnd() { this.pos = this.string.length; }
  match(pattern, consume, caseInsensitive) {
    if (typeof pattern === 'string') {
      const cased = (s) => (caseInsensitive ? s.toLowerCase() : s);
      if (cased(this.string.substr(this.pos, pattern.length)) !== cased(pattern)) return null;
      if (consume !== false) this.pos += pattern.length;
      return true;
    }
    const m = this.string.slice(this.pos).match(pattern);
    if (m && m.index > 0) return null;
    if (m && consume !== false) this.pos += m[0].length;
    return m;
  }
  current() { return this.string.slice(this.start, this.pos); }
}

// tokens runs the stream parser over lines and returns "style:text" for every styled token.
function tokens(parser, lines) {
  const state = parser.startState(4);
  const out = [];
  for (const line of lines) {
    const stream = new Stream(line);
    while (!stream.eol()) {
      stream.start = stream.pos;
      const style = parser.token(stream, state);
      if (stream.pos === stream.start) throw new Error(`no progress at ${stream.pos} in ${JSON.stringify(line)}`);
      if (style) out.push(`${style}:${stream.current()}`);
    }
  }
  return out;
}

const REF = {
  version: 1,
  lang: 'en',
  keywords: ['And', 'As', 'Case', 'Const', 'Dim', 'Do', 'Else', 'ElseIf', 'End', 'False', 'For', 'Function', 'GoTo', 'If', 'Loop', 'Mod', 'Next', 'Print', 'Select', 'Step', 'Sub', 'Then', 'To', 'True', 'Type', 'Until', 'Wend', 'While'],
  types: ['Boolean', 'Double', 'Integer', 'Long', 'Single', 'String'],
  builtins: [
    {
      name: 'Mid', aliases: ['Mid$'], kind: 'function', category: 'strings', doc: 'Returns part of a string.', example: 'Print Mid("abc", 2)', suspends: false,
      signatures: [{ label: 'Mid(s As String, start As Long, length As Long = -1) As String', returns: 'String', params: [
        { name: 's', type: 'String', optional: false, default: '' },
        { name: 'start', type: 'Long', optional: false, default: '' },
        { name: 'length', type: 'Long', optional: true, default: '-1' },
      ] }],
    },
    {
      name: 'Locate', aliases: [], kind: 'sub', category: 'console', doc: 'Moves the cursor.', example: 'Locate 2, 5', suspends: false,
      signatures: [{ label: 'Locate(row As Integer = -1, col As Integer = -1)', returns: '', params: [
        { name: 'row', type: 'Integer', optional: true, default: '-1' },
        { name: 'col', type: 'Integer', optional: true, default: '-1' },
      ] }],
    },
    { name: 'Cls', aliases: [], kind: 'sub', category: 'console', doc: 'Clears the screen.', example: 'Cls', suspends: false, signatures: [{ label: 'Cls()', returns: '', params: [] }] },
    { name: 'Timer', aliases: [], kind: 'function', category: 'console', doc: 'Seconds since midnight.', example: 'Print Timer', suspends: false, signatures: [{ label: 'Timer() As Double', returns: 'Double', params: [] }] },
    { name: 'Print', aliases: ['?'], kind: 'statement', category: 'console', doc: 'Writes values.', example: 'Print 1', suspends: false, signatures: [{ label: 'Print', returns: '', params: [] }] },
    { name: 'CRLF', aliases: [], kind: 'const', category: 'constant', doc: 'Carriage return and line feed.', example: 'Print "a" & CRLF', suspends: false, signatures: [{ label: 'CRLF As String', returns: 'String', params: [] }] },
  ],
  topics: [{ id: 'if', title: 'If ... Then ... Else', keywords: ['If', 'Then', 'Else', 'ElseIf'], body: 'Runs statements when a condition holds.', example: 'If 1 Then Print 1' }],
};

// A program that exercises every block rule of Part 0 §4.3, with the expected indentation level of each line.
const PROGRAM = [
  'Type Point',
  'x As Integer',
  'End Type',
  'Sub Show(n As Integer)',
  'If n > 0 Then',
  'Print n',
  'ElseIf n < 0 Then',
  'Print -n',
  'Else',
  "' zero",
  'Print 0',
  'End If',
  'Select Case n',
  'Case 1',
  'Print "one"',
  'Case Else',
  'Print "other: " ; n',
  'End Select',
  'For i = 1 To 3: Print i: Next',
  'Do While n > 0',
  'n = n - 1',
  'Loop',
  'While n < 3',
  'If n = 1 Then Print "single"',
  'n = n + 1',
  'Wend',
  'Again:',
  'Print 1 + _',
  '2',
  'End Sub',
];
const LEVELS = [0, 1, 0, 0, 1, 2, 1, 2, 1, 2, 2, 1, 1, 2, 3, 2, 3, 1, 1, 1, 2, 1, 1, 2, 2, 1, 0, 1, 2, 0];

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

const LANG = loadIDE(['wasbas-lang.js']);
const L = LANG.lang.internal;
const PARSER = L.createParser(REF);

check('tokenizer: keywords, types and names ignore case', () => {
  assert.deepEqual(tokens(PARSER, ['dim Total As integer']), ['keyword:dim', 'variableName:Total', 'keyword:As', 'typeName:integer']);
  assert.deepEqual(tokens(PARSER, ['DIM total AS INTEGER']), ['keyword:DIM', 'variableName:total', 'keyword:AS', 'typeName:INTEGER']);
});

check('tokenizer: strings with "" escapes and comments', () => {
  assert.deepEqual(tokens(PARSER, ['Print "say ""hi""" \' done']), ['keyword:Print', 'string:"say ""hi"""', "lineComment:' done"]);
  assert.deepEqual(tokens(PARSER, ['Print "open']), ['keyword:Print', 'string:"open']);
  assert.deepEqual(tokens(PARSER, ["''' Adds two numbers"]), ["docComment:''' Adds two numbers"]);
});

check('tokenizer: numbers, suffixes, operators and builtins', () => {
  assert.deepEqual(tokens(PARSER, ['x = Mid$(s, 2) + &HFF + 1.5D3 + 10% + 2&']), [
    'variableName:x', 'operator:=', `${BUILTIN}:Mid$`, 'paren:(', 'variableName:s', 'punctuation:,', 'number:2', 'paren:)',
    'operator:+', 'number:&HFF', 'operator:+', 'number:1.5D3', 'operator:+', 'number:10%', 'operator:+', 'number:2&',
  ]);
  assert.deepEqual(tokens(PARSER, ['a$ = "x" & b <> .5']), ['variableName:a$', 'operator:=', 'string:"x"', 'operator:&', 'variableName:b', 'operator:<>', 'number:.5']);
  assert.deepEqual(tokens(PARSER, ['y = mid("a", 1) Mod 2']), ['variableName:y', 'operator:=', `${BUILTIN}:mid`, 'paren:(', 'string:"a"', 'punctuation:,', 'number:1', 'paren:)', 'keyword:Mod', 'number:2']);
});

check('tokenizer: labels, metacommands and Rem', () => {
  assert.deepEqual(tokens(PARSER, ['Start:']), ['labelName:Start', 'punctuation::']);
  assert.deepEqual(tokens(PARSER, ['10 Print 1']), ['labelName:10', 'keyword:Print', 'number:1']);
  assert.deepEqual(tokens(PARSER, ["'$DYNAMIC"]), ["meta:'$DYNAMIC"]);
  assert.deepEqual(tokens(PARSER, ["x = 1 '$DYNAMIC"]), ['variableName:x', 'operator:=', 'number:1', "lineComment:'$DYNAMIC"]);
  assert.deepEqual(tokens(PARSER, ['Rem anything goes']), ['lineComment:Rem anything goes']);
  assert.deepEqual(tokens(PARSER, ['x = 1: rem tail']), ['variableName:x', 'operator:=', 'number:1', 'punctuation::', 'lineComment:rem tail']);
  assert.deepEqual(tokens(PARSER, ['Remark = 2']), ['variableName:Remark', 'operator:=', 'number:2']);
});

check('tokenizer: block comments span lines', () => {
  assert.deepEqual(tokens(PARSER, ["x = 1 /' a", "b '/ y"]), ['variableName:x', 'operator:=', 'number:1', "blockComment:/' a", "blockComment:b '/", 'variableName:y']);
});

check('tokenizer: definitions and fields', () => {
  assert.deepEqual(tokens(PARSER, ['Sub Greet(name As String)', 'End Sub', 'Greet', 'p.x = True']), [
    'keyword:Sub', 'variableName.definition:Greet', 'paren:(', 'variableName:name', 'keyword:As', 'typeName:String', 'paren:)',
    'keyword:End', 'keyword:Sub',
    'variableName:Greet',
    'variableName:p', 'punctuation:.', 'propertyName:x', 'operator:=', 'bool:True',
  ]);
});

check('tokenizer: a continued line has no label', () => {
  assert.deepEqual(tokens(PARSER, ['Print 1 + _', '10']), ['keyword:Print', 'number:1', 'operator:+', 'meta:_', 'number:10']);
});

check('wordSets keep identifier-like builtin names only', () => {
  const words = L.wordSets(REF);
  assert.ok(words.builtins.has('mid') && words.builtins.has('mid$') && words.builtins.has('print'));
  assert.ok(!words.builtins.has('?'));
  assert.ok(words.keywords.has('elseif') && words.types.has('integer'));
  const empty = L.wordSets(null);
  assert.equal(empty.keywords.size + empty.types.size + empty.builtins.size, 0);
});

check('indentation follows the formatter block rules', () => {
  const source = L.arraySource(PROGRAM);
  const cache = { states: [] };
  const got = PROGRAM.map((_, i) => L.lineIndent(source, i, cache));
  assert.deepEqual(got, LEVELS);
});

check('indentation inside block comments and after an opener', () => {
  const block = L.arraySource(["/' start", 'inside', "'/", 'x = 1']);
  assert.equal(L.lineIndent(block, 1), null);
  assert.equal(L.lineIndent(block, 3), 0);
  assert.equal(L.lineIndent(L.arraySource(['If a Then', '']), 1), 1);
  assert.equal(L.lineIndent(L.arraySource(['Sub S', 'For i = 1 To 2', 'Next']), 2), 1);
  assert.equal(L.lineIndent(L.arraySource(['If a And _', 'b Then', 'Print 1']), 2), 1);
});

check('folding covers block pairs and case clauses', () => {
  const source = L.arraySource(PROGRAM);
  const cache = { states: [] };
  const ends = {};
  for (const i of [3, 4, 6, 8, 0, 12, 13, 15, 18, 19, 22, 5]) ends[i] = L.foldEnd(source, i, cache);
  // Each If branch folds to the next branch, like Case clauses: If -> ElseIf -> Else -> End If.
  assert.deepEqual(ends, { 0: 2, 3: 29, 4: 6, 5: -1, 6: 8, 8: 11, 12: 17, 13: 15, 15: 17, 18: -1, 19: 21, 22: 25 });
});

check('createEditor shows the load error when the CodeMirror bundle cannot load', async () => {
  const element = (tag) => ({
    tagName: String(tag).toUpperCase(),
    className: '',
    textContent: '',
    attrs: {},
    setAttribute(name, value) { this.attrs[name] = String(value); },
  });
  const children = [element('span')];
  const host = {
    dataset: {},
    get firstChild() { return children[0] || null; },
    removeChild(node) { children.splice(children.indexOf(node), 1); return node; },
    appendChild(node) { children.push(node); return node; },
  };
  const IDE = loadIDE(['wasbas-lang.js', 'wasbas-editor.js'], { document: { createElement: element } });
  assert.equal(typeof IDE.createEditor, 'function');
  assert.equal(typeof IDE.lang.support, 'function');
  // The vm context has no dynamic-import loader, so the bundle import rejects like a failed download.
  await assert.rejects(IDE.createEditor(host, { t: (key) => key, api: async () => ({}), lang: 'en' }));
  assert.equal(host.dataset.editor, 'failed');
  assert.equal(children.length, 1);
  assert.equal(children[0].className, 'wb-editor-error');
  assert.equal(children[0].textContent, 'wasbas.editor.load_failed');
  assert.equal(children[0].attrs.role, 'alert');
});

let failed = 0;
for (const c of checks) {
  try {
    await c.fn();
  } catch (err) {
    failed++;
    console.error(`FAIL ${c.name}\n  ${err && err.message ? err.message.split('\n').join('\n  ') : err}`);
  }
}
if (failed > 0) {
  console.error(`wasbas editor unit: ${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
console.log(`wasbas editor unit: ${checks.length} checks OK`);
