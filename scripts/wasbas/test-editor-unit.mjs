// Unit tests for the WasBas IDE editor helpers (Part 0 §8.1): the tokenizer and the indentation/fold scanner of
// wasbas-lang.js, the editor load path of wasbas-editor.js and the pure helpers of wasbas-check.js. The classic scripts
// run in a fresh vm context each, without CodeMirror and without a DOM.
// Run: node scripts/wasbas/test-editor-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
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

check('tokenizer: QB statement words are keywords only in a QB file', () => {
  assert.deepEqual(tokens(PARSER, ["'$DIALECT: QB", 'SWAP a, b', 'MID$(s, 1) = x$', 'RESUME NEXT']), [
    "meta:'$DIALECT: QB",
    'keyword:SWAP', 'variableName:a', 'punctuation:,', 'variableName:b',
    'keyword:MID$', 'paren:(', 'variableName:s', 'punctuation:,', 'number:1', 'paren:)', 'operator:=', 'variableName:x$',
    'keyword:RESUME', 'keyword:NEXT',
  ]);
  assert.deepEqual(tokens(PARSER, ['SWAP a, b']), ['variableName:SWAP', 'variableName:a', 'punctuation:,', 'variableName:b']);
});

check('tokenizer: the P4c QB words WAIT, PLAY and KILL are keywords in a QB file', () => {
  assert.deepEqual(tokens(PARSER, ["'$DIALECT: QB", 'WAIT &H3DA, 8', 'PLAY "C"', 'KILL f$']), [
    "meta:'$DIALECT: QB",
    'keyword:WAIT', 'number:&H3DA', 'punctuation:,', 'number:8',
    'keyword:PLAY', 'string:"C"',
    'keyword:KILL', 'variableName:f$',
  ]);
  assert.deepEqual(tokens(PARSER, ["'$DIALECT: QB", 'PRINT #1, x']), ["meta:'$DIALECT: QB", 'keyword:PRINT', 'punctuation:#', 'number:1', 'punctuation:,', 'variableName:x']);
  assert.deepEqual(tokens(PARSER, ['PRINT #1']), ['keyword:PRINT', 'invalid:#', 'number:1']);
  assert.deepEqual(tokens(PARSER, ['WAIT 1, 2', 'KILL f']), ['variableName:WAIT', 'number:1', 'punctuation:,', 'number:2', 'variableName:KILL', 'variableName:f']);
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

// The P4a blocks in the formatter's layout (internal/wasbas/format/p4a_test.go): header-only members open nothing, the
// first Get or Set opens the Property block, Catch and Finally sit at the Try level, a For Each inside a For keeps its
// own Next, and a multi-line lambda indents its body. The fold check uses 0-based line indexes.
const P4A_PROGRAM = [
  'Interface IShape',
  'Function Area() As Double',
  'ReadOnly Property Name As String',
  'End Interface',
  'Enum Colour',
  'Red',
  'Green = 5',
  'End Enum',
  'MustInherit Class Shape',
  'Implements IShape',
  'MustOverride Function Area() As Double',
  'Public Property Name As String',
  'End Class',
  'Class Box',
  'Inherits Shape',
  'Public Property Count As Integer',
  'Get',
  'Return 0',
  'End Get',
  'Set(value As Integer)',
  'Print value',
  'End Set',
  'End Property',
  'Overrides Function Area() As Double',
  'Return 1',
  'End Function',
  'Public Shared Operator +(a As Box, b As Box) As Box',
  'Return a',
  'End Operator',
  'End Class',
  'Public Sub Run(xs() As Integer)',
  'For i = 1 To 2',
  'For Each x As Integer In xs',
  'Try',
  'If x > 2 Then Throw New Oops(x)',
  'Catch e As Oops When e.Code > 0',
  'Print e.Code',
  'Finally',
  'Print "done"',
  'End Try',
  'Next',
  'Print i',
  'Next',
  'End Sub',
  'Dim twice As Function(Integer) As Integer = Function(v As Integer) As Integer',
  'Return v * 2',
  'End Function',
  'Dim shout As Sub(String) = Sub(s) Print s',
  'Dim later As Sub() = Sub()',
  'Print "later"',
  'End Sub',
];
const P4A_LEVELS = [
  0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 1, 0,
  0, 1, 1, 2, 3, 2, 2, 3, 2, 1, 1, 2, 1, 1, 2, 1, 0,
  0, 1, 2, 3, 4, 3, 4, 3, 4, 3, 2, 2, 1, 0,
  0, 1, 0, 0, 0, 1, 0,
];

check('indentation follows the P4a block rules', () => {
  const source = L.arraySource(P4A_PROGRAM);
  const cache = { states: [] };
  assert.deepEqual(P4A_PROGRAM.map((_, i) => L.lineIndent(source, i, cache)), P4A_LEVELS);
  const reindent = PARSER.languageData.indentOnInput;
  for (const text of ['  End Try', 'Catch', 'Finally', '    Get', 'Set', 'End Property']) assert.ok(reindent.test(text), text);
});

check('folding covers the P4a blocks', () => {
  const source = L.arraySource(P4A_PROGRAM);
  const cache = { states: [] };
  const ends = {};
  for (const i of [0, 1, 4, 10, 11, 13, 15, 16, 19, 26, 31, 32, 33, 35, 37, 44, 47, 48]) ends[i] = L.foldEnd(source, i, cache);
  // Interface members, MustOverride and auto-property headers do not fold; a Property folds at its Get and Set. The
  // For Each (32) ends at its own Next (40), the enclosing For (31) at the second Next (42).
  assert.deepEqual(ends, { 0: 3, 1: -1, 4: 7, 10: -1, 11: -1, 13: 29, 15: -1, 16: 18, 19: 21, 26: 28, 31: 42, 32: 40, 33: 35, 35: 37, 37: 39, 44: 46, 47: -1, 48: 50 });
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

// ---- wasbas-check.js helpers ----------------------------------------------------------------------------------------

const CHECK = loadIDE(['wasbas-lang.js', 'wasbas-check.js']);
const C = CHECK.checkInternal;
const rng = (l1, c1, l2, c2) => ({ start: { line: l1, col: c1 }, end: { line: l2, col: c2 } });
const GLOBAL = rng(1, 1, 1, 1);
const SHAPE_BODY = rng(10, 1, 18, 8);

function decl(id, name, kind, type, range, container, extra) {
  return Object.assign({ id, name, kind, type, file: 'main.bas', range, scope: GLOBAL, container, doc: '' }, extra || {});
}

// The program the synthetic index below describes (1-based line numbers in the comments of INDEX).
const PROC_LINES = [
  'Type Vec',
  '    x As Double',
  '    y As Double',
  'End Type',
  'Type Body',
  '    pos As Vec',
  '    mass As Double',
  'End Type',
  'Dim total As Integer',
  'Sub Shape(n As Integer)',
  '    Dim b As Body',
  '    total = n',
  '    If n > 0 Then',
  '        Dim tmp As Integer',
  '    End If',
  'Again:',
  '    b.pos.x = 1',
  'End Sub',
  'Function Area(r As Double) As Body',
  '    Print r',
  'End Function',
];

const INDEX = {
  decls: [
    decl(0, 'Vec', 'type', 'Vec', rng(1, 6, 1, 9), -1),
    decl(1, 'x', 'field', 'Double', rng(2, 5, 2, 6), 0),
    decl(2, 'y', 'field', 'Double', rng(3, 5, 3, 6), 0),
    decl(3, 'Body', 'type', 'Body', rng(5, 6, 5, 10), -1, { doc: 'A moving thing.' }),
    decl(4, 'pos', 'field', 'Vec', rng(6, 5, 6, 8), 3),
    decl(5, 'mass', 'field', 'Double', rng(7, 5, 7, 9), 3),
    decl(6, 'total', 'variable', 'Integer', rng(9, 5, 9, 10), -1),
    decl(7, 'Shape', 'sub', 'Sub(Integer)', rng(10, 5, 10, 10), -1, { doc: 'Draws a shape.' }),
    decl(8, 'n', 'parameter', 'Integer', rng(10, 11, 10, 12), 7, { scope: SHAPE_BODY }),
    decl(9, 'b', 'variable', 'Body', rng(11, 9, 11, 10), 7, { scope: SHAPE_BODY }),
    decl(10, 'tmp', 'variable', 'Integer', rng(14, 13, 14, 16), 7, { scope: rng(13, 5, 15, 11) }),
    decl(11, 'Again', 'label', '', rng(16, 1, 16, 6), 7),
    decl(12, 'Area', 'function', 'Function(Double) As Body', rng(19, 10, 19, 14), -1),
    decl(13, 'r', 'parameter', 'Double', rng(19, 15, 19, 16), 12, { scope: rng(19, 1, 21, 13) }),
  ],
  refs: [
    { decl: 6, file: 'main.bas', range: rng(12, 5, 12, 10) },
    { decl: 8, file: 'main.bas', range: rng(12, 13, 12, 14) },
    { decl: 9, file: 'main.bas', range: rng(17, 5, 17, 6) },
  ],
};

// fakeDoc mirrors the CodeMirror Text members the helpers use.
function fakeDoc(text) {
  const lines = text.split('\n');
  const starts = [];
  let at = 0;
  for (const line of lines) {
    starts.push(at);
    at += line.length + 1;
  }
  const line = (n) => ({ number: n, from: starts[n - 1], to: starts[n - 1] + lines[n - 1].length, text: lines[n - 1] });
  return {
    lines: lines.length,
    length: text.length,
    line,
    lineAt(pos) {
      let n = 1;
      while (n < lines.length && starts[n] <= pos) n++;
      return line(n);
    },
    toString: () => text,
  };
}

function names(list) {
  return Array.from(list, (d) => d.name);
}

check('check: line and UTF-16 column map to offsets and back', () => {
  const E = String.fromCodePoint(0x1F600);
  const first = 'Print "' + E + '" + x';
  const doc = fakeDoc(first + '\ny = 2');
  const x = first.indexOf(' x') + 1;
  assert.equal(C.toOffset(doc, 1, x + 1), x);
  assert.deepEqual(plain(C.toLineCol(doc, x)), { line: 1, col: x + 1 });
  assert.equal(C.toOffset(doc, 1, 999), first.length);
  assert.equal(C.toOffset(doc, 0, 0), 0);
  assert.equal(C.toOffset(doc, 2, 1), first.length + 1);
  assert.equal(C.toOffset(doc, 99, 3), first.length + 3);
  assert.deepEqual(plain(C.toLineCol(doc, first.length + 3)), { line: 2, col: 3 });
});

check('check: lint items keep the current file, localize messages and widen empty ranges', () => {
  const doc = fakeDoc('Print x\nGoTo Nowhere\n');
  const diags = [
    { code: 'WB2001', severity: 'error', file: 'main.bas', range: rng(2, 6, 2, 13), message: 'unknown label', args: { name: 'Nowhere' } },
    { code: 'WB3001', severity: 'warning', file: 'main.bas', range: rng(1, 7, 1, 7), message: 'unused', args: {} },
    { code: 'WB9', severity: 'weird', file: 'main.bas', range: rng(3, 1, 3, 1), message: 'at end', args: {} },
    { code: 'WB2001', severity: 'error', file: 'lib.bas', range: rng(1, 1, 1, 2), message: 'other file', args: {} },
  ];
  const t = (key, vars) => (key === 'wasbas.diag.WB2001' ? `Label ${vars.name} is missing` : key);
  assert.deepEqual(plain(C.lintItems(doc, diags, 'main.bas', (d) => C.diagMessage(t, d))), [
    { from: 6, to: 7, severity: 'warning', message: 'unused', source: 'WB3001' },
    { from: 13, to: 20, severity: 'error', message: 'Label Nowhere is missing', source: 'WB2001' },
    { from: 21, to: 21, severity: 'info', message: 'at end', source: 'WB9' },
  ]);
});

check('check: declarations visible at the cursor follow container and block scope', () => {
  assert.deepEqual(names(C.visibleDecls(INDEX, { container: 7, path: 'main.bas', line: 12, col: 5, fresh: true })), ['n', 'b', 'Vec', 'Body', 'total', 'Shape', 'Area']);
  assert.deepEqual(names(C.visibleDecls(INDEX, { container: 7, path: 'main.bas', line: 14, col: 9, fresh: true })), ['n', 'b', 'tmp', 'Vec', 'Body', 'total', 'Shape', 'Area']);
  assert.deepEqual(names(C.visibleDecls(INDEX, { container: 7, path: 'main.bas', line: 12, col: 5, fresh: false })), ['n', 'b', 'tmp', 'Vec', 'Body', 'total', 'Shape', 'Area']);
  assert.deepEqual(names(C.visibleDecls(INDEX, { container: -1, path: 'main.bas', line: 9, col: 1, fresh: true })), ['Vec', 'Body', 'total', 'Shape', 'Area']);
});

check('check: the enclosing procedure comes from the text, its container from the index', () => {
  const get = (n) => PROC_LINES[n - 1];
  assert.equal(C.enclosingProc(get, 12), 'Shape');
  assert.equal(C.enclosingProc(get, 10), 'Shape');
  assert.equal(C.enclosingProc(get, 9), '');
  assert.equal(C.enclosingProc(get, 18), '');
  assert.equal(C.enclosingProc(get, 20), 'Area');
  const commented = ['Sub A', "    ' End Sub", '    x = 1'];
  assert.equal(C.enclosingProc((n) => commented[n - 1], 3), 'A');
  assert.equal(C.containerOf(INDEX, 'shape', 'main.bas'), 7);
  assert.equal(C.containerOf(INDEX, 'Area', 'main.bas'), 12);
  assert.equal(C.containerOf(INDEX, 'Nope', 'main.bas'), -1);
  assert.equal(C.containerOf(INDEX, '', 'main.bas'), -1);
});

check('check: member chains resolve through declared types', () => {
  assert.deepEqual(plain(C.memberChain('    b.pos.x')), { names: ['b', 'pos'], partial: 'x', from: 10 });
  assert.deepEqual(plain(C.memberChain('x = b.')), { names: ['b'], partial: '', from: 6 });
  assert.deepEqual(plain(C.memberChain('arr(i + 1).po')), { names: ['arr'], partial: 'po', from: 11 });
  assert.equal(C.memberChain('x = 1.5'), null);
  assert.equal(C.memberChain('total'), null);
  assert.equal(C.typeNameOf('Body'), 'Body');
  assert.equal(C.typeNameOf('Vec()'), 'Vec');
  assert.equal(C.typeNameOf('Function(Double) As Body'), 'Body');
  assert.equal(C.typeNameOf('Sub(Integer)'), '');
  assert.equal(C.typeNameOf(''), '');
  const visible = C.visibleDecls(INDEX, { container: 7, path: 'main.bas', line: 17, col: 5, fresh: true });
  assert.deepEqual(names(C.chainFields(INDEX, ['b'], visible)), ['pos', 'mass']);
  assert.deepEqual(names(C.chainFields(INDEX, ['B', 'Pos'], visible)), ['x', 'y']);
  assert.deepEqual(names(C.chainFields(INDEX, ['Area'], visible)), ['pos', 'mass']);
  assert.deepEqual(names(C.chainFields(INDEX, ['total'], visible)), []);
  assert.deepEqual(names(C.fieldsOf(INDEX, 'vec')), ['x', 'y']);
});

check('check: physics shortcuts complete from the topic without shadowing builtins', () => {
  const cm = { snippetCompletion: (snippet, base) => ({ ...base, snippet }) };
  const keywords = ['Physics2D', 'Physics3D', 'PhysicsScene3D', 'PhysicsFrame3D', 'PhysicsFrame2D', 'Ball3D', 'Floor3D', 'Box3D', 'Cylinder3D'];
  const topics = [{ id: 'physics', keywords }];
  const options = C.physicsOptions(cm, C.derive({ topics }), s => s);
  assert.equal(options.length, keywords.length);
  assert.equal(options.find(o => o.label === 'Physics2D').snippet, 'Physics2D(${sprite})');
  assert.equal(options.find(o => o.label === 'Physics3D').snippet, 'Physics3D(${model})');
  assert.equal(options.find(o => o.label === 'Ball3D').snippet, 'Ball3D(${x}, ${y}, ${z}, ${radius})');
  assert.equal(options.find(o => o.label === 'PhysicsFrame2D').snippet, undefined);
  assert.equal(C.physicsOptions(cm, C.derive({}), s => s).length, 0);
  assert.equal(C.physicsOptions(cm, C.derive({ topics, builtins: [{ name: 'floor3d' }] }), s => s).length, keywords.length - 1);
});

check('check: snippets for builtins and declared procedures', () => {
  const [mid, locate, cls, timer, print, crlf] = REF.builtins;
  assert.equal(C.snippetFor(mid), 'Mid(${s}, ${start})');
  assert.equal(C.snippetFor(locate), 'Locate ${row}, ${col}');
  for (const b of [cls, timer, print, crlf]) assert.equal(C.snippetFor(b), '');
  assert.equal(C.procSnippet(INDEX, INDEX.decls[7]), 'Shape ${n}');
  assert.equal(C.procSnippet(INDEX, INDEX.decls[12]), 'Area(${r})');
});

check('check: the declaration under the cursor comes from refs, decls and names', () => {
  const at = (line, col, inclusive) => {
    const d = C.declAt(INDEX, 'main.bas', line, col, inclusive);
    return d ? d.id : null;
  };
  assert.equal(at(12, 7, false), 6);
  assert.equal(at(12, 10, false), null);
  assert.equal(at(12, 10, true), 6);
  assert.equal(at(12, 13, false), 8);
  assert.equal(at(10, 6, false), 7);
  assert.equal(C.declAt(INDEX, 'lib.bas', 12, 7, false), null);
  const text = '    total = n + Mid$(s, 1)';
  assert.deepEqual(plain(C.wordAt(text, 6)), { from: 4, to: 9, text: 'total' });
  assert.deepEqual(plain(C.wordAt(text, 9)), { from: 4, to: 9, text: 'total' });
  assert.equal(C.wordAt(text, text.indexOf('Mid$') + 2).text, 'Mid$');
  assert.equal(C.wordAt('x = 12', 5), null);
  const scope = { container: 7, path: 'main.bas', line: 12, col: 1, fresh: true };
  assert.equal(C.declByName(INDEX, 'TOTAL', scope).id, 6);
  assert.equal(C.declByName(INDEX, 'again', scope).id, 11);
  assert.equal(C.declByName(INDEX, 'r', scope), null);
});

check('check: kind labels, declaration texts and parameter texts', () => {
  const t = (key) => `<${key}>`;
  assert.equal(C.kindLabel(t, 'sub'), '<wasbas.editor.kind_sub>');
  assert.equal(C.kindLabel(t, 'label'), '<wasbas.editor.kind_label>');
  assert.equal(C.kindLabel(t, 'bogus'), '<wasbas.editor.kind_variable>');
  assert.equal(C.declText(INDEX.decls[7]), 'Sub Shape(Integer)');
  assert.equal(C.declText(INDEX.decls[12]), 'Function Area(Double) As Body');
  assert.equal(C.declText(INDEX.decls[6]), 'total As Integer');
  assert.equal(C.declText(INDEX.decls[11]), 'Again:');
  assert.equal(C.declText(INDEX.decls[0]), 'Type Vec');
  const params = REF.builtins[0].signatures[0].params;
  assert.equal(C.paramText(params[0]), 's As String');
  assert.equal(C.paramText(params[2]), '[length As Long = -1]');
});

check('check: the reference is fetched once per language and retried after a failure', async () => {
  const IDE = loadIDE(['wasbas-check.js']);
  const calls = [];
  const api = async (url) => {
    calls.push(url);
    if (calls.length === 1) throw new Error('offline');
    return { version: 1, lang: url.slice(-2) };
  };
  await assert.rejects(IDE.reference(api, 'de'));
  const first = await IDE.reference(api, 'de-DE');
  const again = await IDE.reference(api, 'DE');
  const english = await IDE.reference(api, 'fr');
  assert.equal(first, again);
  assert.equal(first.lang, 'de');
  assert.equal(english.lang, 'en');
  assert.deepEqual(calls, ['/api/wasbas/reference?lang=de', '/api/wasbas/reference?lang=de', '/api/wasbas/reference?lang=en']);
});

check('designer: round trip, handler reuse, rename and manual changes', () => {
  const window = { WasBasIDE: {} };
  const ctx = vm.createContext(window);
  ctx.window = ctx;
  for (const filename of [path.join(ROOT, 'ui/js/wasbas/runtime/gui.js'), path.join(APP_DIR, 'wasbas-form-source.js')]) {
    vm.runInContext(readFileSync(filename, 'utf8'), ctx, { filename });
  }
  const S = window.WasBasIDE.formSource;
  for (const id of ['c64', 'zxspectrum', 'pico8']) {
    const src = readFileSync(path.join(ROOT, 'internal/wasbas/examples', id, 'main.bas'), 'utf8').replace(/\r\n/g, '\n');
    const form = S.parse(src);
    assert.ok(form?.controls.some(c => c.kind === 'Canvas2D'), id);
    assert.ok(form.controls.some(c => c.kind === 'FileTransfer' && c.props.Format === 'Binary'), id);
    assert.equal(S.generate(form), src, id);
  }
  const waves = readFileSync(path.join(ROOT, 'internal/wasbas/examples/wavescope/main.bas'), 'utf8').replace(/\r\n/g, '\n');
  const scope = S.parse(waves);
  assert.equal(S.generate(scope), waves);
  const choices = scope.controls.find(c => c.name === 'Combo1').props.Items.split('|');
  assert.deepEqual(choices.map(label => label.replace(/[ ·]/g, '')), Array.from(window.WasBasForms.themes));
  const demo = S.template(true);
  assert.equal(S.generate(S.parse(demo)), demo);
  assert.equal(S.parse(demo.replace('"Reset"', '"New caption"')), null);
  const model = S.parse("Dim clicks As Integer\n");
  const button = S.make('CommandButton', 1, 16, 24);
  button.caption = 'Say "Hello"';
  model.controls.push(button);
  S.bind(model, button, 'Click');
  S.bind(model, button, 'Click');
  model.after = model.after.replace('End Sub', '    clicks = clicks + 1\nEnd Sub');
  S.rename(model, button, 'Hello');
  const source = S.generate(model);
  assert.equal(source.match(/Sub Hello_Click\(\)/g).length, 1);
  assert.ok(source.includes('Case "Hello_Click"'));
  assert.ok(!source.includes('Command1_Click'));
  const roundtrip = S.parse(source);
  assert.equal(roundtrip.controls[1].caption, button.caption);
  assert.equal(roundtrip.before, model.before);
  assert.equal(roundtrip.after, model.after);
  const win = S.make('Form', 2, 88, 104);
  model.controls.push(win, S.make('TextBox', 1, 16, 32));
  for (const ev of ['Load', 'Close', 'Move']) S.bind(model, win, ev);
  S.rename(model, win, 'Details');
  const multi = S.generate(model);
  assert.equal(S.generate(S.parse(multi)), multi);
  assert.ok(multi.includes('GuiAdd "Form", "Details", "Form2", 88, 104'));
  assert.ok(multi.includes('Details_Load\n'));
  assert.ok(multi.includes('AddHandler wbEvent'));
  assert.ok(multi.includes('RemoveHandler wbEvent'));
  assert.ok(multi.includes('RaiseEvent wbEvent'));
  assert.ok(multi.includes('Case "Details_Close"'));
  assert.ok(multi.includes('Case "Details_Move"'));
  assert.equal(multi.match(/Exit Do/g).length, 1);
  for (let i = 3; i <= 160; i++) model.controls.push(S.make('Form', i, 0, 0));
  assert.equal(S.parse(S.generate(model)).controls.length, model.controls.length);
});

check('designer: components preserve configuration and emit explicit operations', () => {
  const ctx = vm.createContext({ WasBasIDE: {} });
  ctx.window = ctx;
  for (const filename of [path.join(ROOT, 'ui/js/wasbas/runtime/gui.js'), path.join(APP_DIR, 'wasbas-form-source.js')]) {
    vm.runInContext(readFileSync(filename, 'utf8'), ctx, { filename });
  }
  const S = ctx.WasBasIDE.formSource;
  const model = S.parse('');
  model.controls.push(S.make('Chart', 1, 8, 8));
  for (const kind of Object.keys(ctx.WasBasForms.components)) {
    const component = S.make(kind, 1, 0, 0);
    if (kind === 'DataSource') component.props.Target = 'Chart1';
    model.controls.push(component);
    for (const event of S.events(component)) S.bind(model, component, event);
  }
  const source = S.generate(model);
  const parsed = S.parse(source);
  assert.ok(parsed);
  assert.equal(S.generate(parsed), source);
  assert.ok(source.includes('GuiSet "Chart1", "Series", wbRows'));
  assert.ok(source.includes('HostCan("pdf")'));
  assert.ok(source.includes('StartTranscribe('));
  assert.ok(source.includes('StartDescribe('));
  assert.ok(source.includes('CamOff'));
  assert.ok(source.includes('MicOff'));
  assert.ok(source.includes('LlmUnload'));
  const main = source.slice(0, source.indexOf('Do\n'));
  assert.ok(!main.includes('CamRequest('));
  assert.ok(!main.includes('MicRequest('));
  assert.ok(!main.includes('LlmStartLoad('));
});

check('designer: gallery and application forms keep valid theme icons through source edits', () => {
  const { WasBasForms: F, WasBasIDE: { formSource: S } } = loadDesigner();
  for (const [dir, expected] of [['internal/wasbas/examples', 9], ['internal/server/wasbas_apps', 10]]) {
    let forms = 0;
    for (const entry of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const file = path.join(ROOT, dir, entry.name, 'main.bas');
      const source = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
      if (!source.includes('<WasBas-Form')) continue;
      const model = S.parse(source);
      assert.ok(model, file);
      forms++;
      const form = model.controls[0];
      assert.ok(form.props.Icon, entry.name);
      assert.ok(model.controls.slice(1).some(c => c.props.Icon || c.props.Icons), entry.name);
      for (const { props, name, kind } of model.controls) {
        if (props.Icons) {
          assert.ok(F.entryKinds.includes(kind));
          assert.equal(props.Icons.split('|').length, props.Items.split('|').length, name);
        }
        if (props.Icon) assert.ok(F.iconKinds.includes(kind));
        for (const id of (props.Icons || props.Icon || '').split('|').filter(Boolean)) {
          assert.ok(F.iconURL(id, form.props.Theme), entry.name + '/' + name + '/' + id);
        }
      }
      const reopened = S.parse(S.generate(model));
      assert.deepEqual(reopened.controls, model.controls, entry.name);
      assert.equal(reopened.after, model.after, entry.name);
    }
    assert.equal(forms, expected, dir);
  }
});

check('designer: both editable projects preserve generated bindings and user procedures on reopen', () => {
  const ctx = vm.createContext({ WasBasIDE: {} });
  ctx.window = ctx;
  for (const filename of [path.join(ROOT, 'ui/js/wasbas/runtime/gui.js'), path.join(APP_DIR, 'wasbas-form-source.js')]) {
    vm.runInContext(readFileSync(filename, 'utf8'), ctx, { filename });
  }
  const S = ctx.WasBasIDE.formSource;
  for (const name of ['measurements', 'medianote']) {
    const file = path.join(ROOT, 'internal/wasbas/testdata/projects', name, 'src/main.bas');
    const source = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    const model = S.parse(source);
    assert.ok(model, name);
    assert.ok(model.controls[0].props.Icon && model.controls.some(c => c.kind === 'CommandButton' && c.props.Icon), name);
    assert.equal(S.generate(model), source, name);
    const handler = 'Sub Command1_Click()';
    assert.equal(model.after.split(handler).length, 2, name);
    model.after = model.after.replace(handler, handler + "\n    ' Keep this user edit");
    const saved = S.generate(model);
    const reopened = S.parse(saved);
    assert.equal(reopened.before, model.before, name);
    assert.equal(reopened.after, model.after, name);
    assert.equal(S.generate(reopened), saved, name);
    assert.equal(saved, source.replace(handler, handler + "\n    ' Keep this user edit"), name);
  }
});

// loadDesigner runs the form runtime and the designer's DOM-free parts in one context.
function loadDesigner() {
  const ctx = vm.createContext({ WasBasIDE: {} });
  ctx.window = ctx;
  const files = ['wasbas-form-source.js', 'wasbas-designer-catalog.js', 'wasbas-designer-geometry.js',
    'wasbas-designer-templates.js'].map(name => path.join(APP_DIR, name));
  for (const filename of [path.join(ROOT, 'ui/js/wasbas/runtime/gui.js'), ...files]) {
    vm.runInContext(readFileSync(filename, 'utf8'), ctx, { filename });
  }
  return ctx;
}
const rect = (x, y, w, h) => ({ x, y, w, h });

check('designer geometry: moving snaps to edges, centers, margins, equal gaps and the grid', () => {
  const G = loadDesigner().WasBasIDE.designerGeometry;
  const area = { w: 400, h: 300 };
  const others = [rect(40, 40, 100, 32)];
  const move = (box, o, list = others) => plain(G.snapMove(box, list, area, o));
  let at = move(rect(43, 118, 60, 24));
  assert.deepEqual([at.x, at.y], [40, 120]);
  assert.deepEqual(at.guides, [{ axis: 'x', at: 40, from: 40, to: 144 }]);
  at = move(rect(62, 200, 60, 24));
  assert.equal(at.x, 60, 'center on center');
  assert.ok(at.guides.some(g => g.axis === 'x' && g.at === 90));
  assert.equal(move(rect(19, 200, 60, 24)).x, 16, 'margin');
  assert.equal(move(rect(168, 200, 66, 24)).x, 167, 'area center');
  assert.equal(move(rect(251, 205, 30, 24)).x, 248, 'grid');
  assert.equal(move(rect(251, 205, 30, 24), { grid: 0 }).x, 251);
  assert.deepEqual(move(rect(43.4, 118, 60, 24), { off: true }), { x: 43, y: 118, guides: [], gaps: [] });
  assert.equal(move(rect(43, 118, 60, 24), { axis: 'x' }).y, 118, 'locked axis');
  assert.deepEqual(move(rect(-50, 500, 60, 24), { grid: 0 }), { x: 0, y: 276, guides: [], gaps: [] });
  const row = [rect(16, 100, 40, 24), rect(80, 100, 40, 24)];
  at = move(rect(147, 100, 40, 24), {}, row);
  assert.equal(at.x, 144, 'repeats the gap of the row');
  assert.deepEqual(at.gaps.map(g => [g.axis, g.from, g.to, g.size, g.at]), [['x', 56, 80, 24, 112], ['x', 120, 144, 24, 112]]);
  at = move(rect(99, 100, 40, 24), {}, [rect(16, 100, 40, 24), rect(184, 100, 40, 24)]);
  assert.equal(at.x, 100, 'centers between two neighbors');
  assert.deepEqual(at.gaps.map(g => g.size), [44, 44]);
});

check('designer geometry: resize, align, spread, hit, free spot, action bar and view', () => {
  const G = loadDesigner().WasBasIDE.designerGeometry;
  const area = { w: 400, h: 300 };
  const size = (box, edges, o, list = []) => plain(G.snapResize(box, edges, list, area, o));
  let r = size(rect(40, 40, 98, 30), 'e', {}, [rect(40, 100, 101, 24)]);
  assert.deepEqual([r.x, r.y, r.w, r.h], [40, 40, 101, 30]);
  assert.deepEqual(r.guides.map(g => [g.axis, g.at]), [['x', 141]]);
  r = size(rect(137, 40, 3, 30), 'w', {});
  assert.deepEqual([r.x, r.w], [132, 8], 'minimum keeps the fixed edge');
  r = size(rect(40, 40, 900, 900), 'se', { grid: 0 });
  assert.deepEqual([r.w, r.h], [360, 260]);
  r = size(rect(40, 40, 160, 50), 'se', { grid: 0, ratio: 2 });
  assert.deepEqual([r.w, r.h], [160, 80]);
  r = size(rect(40, 40, 900, 100), 'se', { grid: 0, ratio: 2 });
  assert.deepEqual([r.w, r.h], [360, 180]);

  const three = [rect(10, 10, 20, 20), rect(100, 50, 40, 10), rect(50, 90, 10, 30)];
  assert.deepEqual(plain(G.bbox(three)), rect(10, 10, 130, 110));
  assert.deepEqual(G.align(three, 'right').map(b => b.x), [120, 100, 130]);
  assert.deepEqual(G.align(three, 'middle').map(b => b.y), [55, 60, 50]);
  assert.deepEqual(G.spread(three, 'x').map(b => b.x), [10, 100, 60]);
  assert.deepEqual(G.same(three, 'w').map(b => b.w), [20, 20, 20]);
  assert.deepEqual(plain(G.scale([rect(10, 10, 20, 20)], rect(10, 10, 100, 100), rect(10, 10, 50, 10))), [rect(10, 10, 10, 8)]);

  const frame = { ...rect(0, 0, 200, 200), kind: 'Frame' };
  const stack = [rect(10, 10, 50, 50), frame, rect(20, 20, 50, 50)];
  const isFrame = c => c.kind === 'Frame';
  assert.equal(G.hit(stack, 30, 30, isFrame), 2);
  assert.equal(G.hit(stack, 150, 150, isFrame), 1);
  assert.equal(G.hit(stack, 300, 300, isFrame), -1);
  assert.deepEqual(plain(G.pick(stack, rect(30, 30, -5, -5), isFrame)), [0, 2]);

  const near = rect(16, 16, 100, 32);
  assert.deepEqual(plain(G.freeSpot([near], { w: 100, h: 32 }, area, near)), { x: 16, y: 56 });
  assert.deepEqual(plain(G.freeSpot([near, rect(16, 56, 100, 240)], { w: 100, h: 32 }, area, near)), { x: 128, y: 16 });
  const full = plain(G.freeSpot([rect(0, 0, 400, 300)], { w: 100, h: 32 }, area, null));
  assert.deepEqual(full, { x: 32, y: 32 }, 'cascade');

  const bar = { w: 200, h: 36 }, view = { w: 800, h: 600 }, win = rect(200, 100, 400, 300);
  const sel = rect(300, 150, 100, 30);
  assert.deepEqual(plain(G.placeBar({ sel, bar, view, win, others: [] })), { left: 250, top: 190 });
  assert.equal(G.placeBar({ sel, bar, view, win, others: [rect(200, 185, 400, 60)] }).top, 104);
  const edge = G.placeBar({ sel: rect(780, 580, 40, 40), bar, view, win, others: [] });
  assert.ok(edge.left >= 8 && edge.left <= 592 && edge.top >= 8 && edge.top <= 556);

  assert.deepEqual(plain(G.fitView(rect(40, 32, 400, 300), view)), { x: 160, y: 98, zoom: 1 });
  assert.equal(G.fitView(rect(0, 0, 1408, 300), view).zoom, 0.5);
  const zoomed = G.zoomAt({ x: 10, y: 20, zoom: 1 }, { x: 110, y: 70 }, 2);
  assert.deepEqual(plain(zoomed), { x: -90, y: -30, zoom: 2 });
  assert.equal(G.zoomAt(zoomed, { x: 0, y: 0 }, 99).zoom, 4);
  assert.equal(G.zoomAt(zoomed, { x: 0, y: 0 }, 0).zoom, 0.2);
});

check('designer icons: complete local artwork and editable BASIC properties', () => {
  const { WasBasForms: F, WasBasIDE: { formSource: S, designerCatalog: C } } = loadDesigner();
  const names = Object.values(F.iconGroups).flat();
  assert.equal(names.length, 100);
  assert.equal(new Set(names).size, 100);
  const images = new Set();
  for (const skin of F.themes) for (const name of names) {
    const src = F.iconURL(name, skin);
    assert.ok(src.startsWith('data:image/svg+xml,'));
    assert.ok(decodeURIComponent(src).includes('<path '));
    images.add(src);
  }
  assert.equal(images.size, 900);
  for (const skin of F.themes) for (const name of names) {
    assert.equal(F.iconURL(name, skin, 'Color'), F.iconURL(name, skin));
    for (const [mode, ink] of [['black', '#000'], ['White', '#fff']]) {
      const svg = decodeURIComponent(F.iconURL(name, skin, mode));
      assert.deepEqual(svg.match(/#[0-9a-f]{3,6}/gi), [ink]);
      assert.ok(svg.includes('fill="none"'));
    }
  }
  assert.equal(F.iconURL('save', 'Ubuntu', '__proto__'), F.iconURL('save', 'Ubuntu'));
  assert.equal(F.iconURL(' SAVE ', 'amiga'), F.iconURL('save', 'Amiga'));
  for (const invalid of ['', '__proto__', 'constructor', 'https://example.org/', '<svg/>']) {
    assert.equal(F.iconURL(invalid, 'Ubuntu'), '');
  }
  const model = S.parse('');
  for (const kind of [...F.iconKinds, ...F.entryKinds]) {
    const c = kind === 'Form' ? model.controls[0] : S.make(kind, 1, 8, 8);
    if (kind !== 'Form') model.controls.push(c);
    const key = F.entryKinds.includes(kind) ? 'Icons' : 'Icon';
    const property = C.sections(c).find(s => s.id === 'content').fields.find(f => f.key === key);
    assert.equal(property?.type, 'icon', kind);
    const color = C.sections(c).find(s => s.id === 'content').fields.find(f => f.key === 'IconColor');
    assert.deepEqual(plain(color.options.map(o => o[0])), ['Color', 'Black', 'White']);
    assert.equal(C.defaults(c).IconColor, 'Color');
    c.props.IconColor = 'White';
    c.props[key] = key === 'Icons' ? 'open||save' : 'home';
  }
  const source = S.generate(model);
  assert.ok(source.includes('GuiSet "Tools1", "Icons", "open||save"'));
  assert.ok(source.includes('GuiSet "Icon1", "Clickable", "0"'));
  assert.equal(S.generate(S.parse(source)), source);
});

check('designer icons: passive on insertion, interactive in older forms and after opt-in', () => {
  const { WasBasIDE: { formSource: S, designerCatalog: C } } = loadDesigner();
  const model = S.parse('');
  const icon = S.make('Icon', 1, 8, 8);
  model.controls.push(icon);
  const behavior = c => C.sections(c).find(s => s.id === 'behavior').fields;
  assert.ok(behavior(icon).some(f => f.key === 'Clickable' && f.type === 'switch'));
  const button = S.make('CommandButton', 1, 8, 64);
  button.props.Icon = 'save';
  assert.ok(!behavior(button).some(f => f.key === 'Clickable'));
  assert.ok(C.focusable(button));
  assert.equal(C.focusable(icon), false);
  S.bind(model, icon, 'Click');
  for (const value of ['0', '1', undefined]) {
    if (value === undefined) delete icon.props.Clickable;
    else icon.props.Clickable = value;
    const source = S.generate(model);
    const parsed = S.parse(source);
    assert.equal(parsed.controls[1].props.Clickable, value);
    assert.equal(C.focusable(parsed.controls[1]), value !== '0');
    assert.ok(source.includes('Sub Icon1_Click'));
    assert.equal(S.generate(parsed), source);
  }
});

check('designer catalog: every element, event, property and label is covered', () => {
  const ctx = loadDesigner();
  const C = ctx.WasBasIDE.designerCatalog;
  const S = ctx.WasBasIDE.formSource;
  const F = ctx.WasBasForms;
  const dictionaries = ['en', 'de'].map(id =>
    [id, JSON.parse(readFileSync(path.join(ROOT, 'ui/lang/wasbas', id + '.json'), 'utf8'))]);
  const keys = new Set(C.groups.map(group => 'group.' + group.id));
  for (const [group, names] of Object.entries(F.iconGroups)) {
    keys.add('iconGroup.' + group);
    for (const name of names) keys.add('icon.' + name);
  }
  const grouped = plain(C.groups).flatMap(group => group.kinds);
  const all = [...F.types, ...Object.keys(F.components)];
  assert.deepEqual([...grouped].sort(), all.filter(kind => kind !== 'Form').sort());
  for (const kind of all) {
    assert.ok(C.art(kind).includes('<path') || C.art(kind).includes('<rect') || C.art(kind).includes('<text') ||
      C.art(kind).includes('<circle'), kind + ' has no picture');
    keys.add('kind.' + kind);
    const control = S.make(kind, 1, 0, 0);
    for (const event of S.events(control)) keys.add('event.' + event);
    const fields = plain(C.sections(control)).flatMap(section => section.fields);
    const names = new Set(fields.map(field => field.key));
    for (const key of Object.keys(C.defaults(control))) assert.ok(names.has(key), kind + '.' + key);
    assert.equal(names.size, fields.length, kind + ' repeats a field');
    for (const field of fields) {
      keys.add(field.label);
      if (field.letterKey) keys.add(field.letterKey);
      if (field.hint) keys.add(field.hint);
      for (const option of field.options || []) if (option[1]) keys.add(option[1]);
    }
    control.props.Custom = 'kept';
    assert.ok(plain(C.sections(control)).some(section => section.id === 'other' && section.fields.some(f => f.key === 'Custom')));
  }
  for (const key of keys) {
    for (const [id, strings] of dictionaries) assert.ok(strings['wasbas.form.' + key], id + ' lacks ' + key);
  }
  for (const name of 'left right plus minus undo redo grid order fit search bolt text copy trash more keys al ac ar at am ab dh dv tl tc tr sameW sameH close reset chevron check'.split(' ')) {
    assert.ok(/<(path|rect|circle)/.test(C.icon(name)), 'icon ' + name);
  }
});

check('designer templates: each one is a complete program that survives reopening', () => {
  const ctx = loadDesigner();
  const S = ctx.WasBasIDE.formSource;
  const word = () => 'a "quoted" | text\nnext';
  for (const id of ['login', 'calc', 'settings', 'orbit']) {
    const model = ctx.WasBasIDE.designerTemplate(id, word, 'Glass');
    const source = S.generate(model);
    const reopened = S.parse(source);
    assert.ok(reopened, id);
    assert.equal(S.generate(reopened), source, id);
    assert.equal(reopened.controls[0].props.Theme, 'Glass', id);
    assert.ok(ctx.WasBasForms.iconURL(reopened.controls[0].props.Icon, 'Glass'), id);
    assert.equal(reopened.controls.length, model.controls.length, id);
    assert.equal(ctx.WasBasIDE.designerTemplate(id, word, 'VB6').controls[0].props.Theme, undefined, id);
  }
  assert.equal(ctx.WasBasIDE.designerTemplate('constructor', word), null);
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
