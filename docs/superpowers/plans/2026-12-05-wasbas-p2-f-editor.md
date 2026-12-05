# WasBas P2 — Part F: Editor (CodeMirror exports, WasBas language mode, editor, live check)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the WasBas IDE its editor (Part 0 §8.1, P2-26):
- the 14 additional CodeMirror exports, with the bundle rebuilt and the export test extended;
- a WasBas language mode: StreamLanguage tokenizer, indentation and folding that follow the formatter rules, and `'` comment toggling;
- `WasBasIDE.createEditor`, with a desktop-following theme, per-file editor states and the F5, F12, Shift+Alt+F and Ctrl+Space keys;
- live checking with lint marks and `onDiagnostics`, plus completion, hover, go-to-definition and format;
- the shared reference cache `WasBasIDE.reference(api, lang)`.

**Architecture:**
- Three classic IIFE scripts attach to `window.WasBasIDE`:
  - `wasbas-lang.js` provides `WasBasIDE.lang.support(cm, reference)`. It holds a pure tokenizer and a pure line scanner, both on `WasBasIDE.lang.internal`.
  - `wasbas-check.js` provides `WasBasIDE.reference` and the Part-F-internal `WasBasIDE.createChecker(cm, …)`. The checker does live check, lint, completion, hover, F12 and format. Its pure helpers sit on `WasBasIDE.checkInternal`.
  - `wasbas-editor.js` provides `WasBasIDE.createEditor`. It loads `/js/vendor/codemirror-bundle.esm.js` with a dynamic `import()`, waits for the reference, and builds one `EditorView` from the language and checker extensions.
- The editor uses wasbas-check.js only at call time, and only if it is present. So F3 works before F4 lands, and the script load order does not matter.
- A small status pill inside the editor (`.wb-cm-status`, styled by the editor's own CodeMirror theme) shows `wasbas.editor.checking`, `wasbas.editor.problems` and short notices (`no_definition`, `format_failed`, `formatted`). No Part D CSS is needed.
- The pure helpers are unit-tested in Node with `vm`. No CodeMirror and no DOM are involved.

**Tech Stack:** Vanilla classic-script JS. CodeMirror 6 through the repo bundle: view 6.43, state 6.7, language 6.13, autocomplete, lint 6.9. Rollup via `npm run build:codemirror`. Node ≥ 22 (`node:vm`, `node:assert/strict`). Go 1.27.4 for the `ui` guard tests.

**Files:**
- Modify `scripts/codemirror-entry.js`: add the P2-26 exports (`hoverTooltip`, `Decoration`, `ViewPlugin`, `WidgetType`, `StateField`, `StateEffect`, `RangeSet`, `indentService`, `LanguageSupport`, `syntaxTree`, `foldService`, `StringStream`, `snippetCompletion`, `startCompletion`).
- Modify `ui/js/vendor/codemirror-bundle.esm.js`: rebuilt. Only the final `export {…}` line changes.
- Modify `ui/code_studio_assets_test.go`: `TestCodeMirrorBundleExportsYAMLAndLint` asserts the 14 new names.
- Create `ui/js/desktop/apps/wasbas/wasbas-lang.js`: tokenizer, indent service, fold service, language data.
- Create `ui/js/desktop/apps/wasbas/wasbas-editor.js`: `WasBasIDE.createEditor`.
- Create `ui/js/desktop/apps/wasbas/wasbas-check.js`: `WasBasIDE.reference`, `WasBasIDE.createChecker` (live check, lint, completion, hover, F12, format).
- Create `scripts/wasbas/test-editor-unit.mjs`: Node unit tests of the pure helpers (grows in F3 and F4).

**Tasks and batches** (Part 0 §13 outline kept, numbering unchanged):
- F1, CodeMirror exports + bundle + export test: batch 1.
- F2, `wasbas-lang.js` + unit test: batch 2.
- F3, `wasbas-editor.js`: batch 2, after F2.
- F4, `wasbas-check.js`: batch 3, after D2 (lang files) for the i18n lint run.

**Commit step (every task):** run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .`. Re-run it while it reports `partial: true` or `truncated: true`. Report the changed symbols; only symbols in this task's files may appear. Then commit with `bash C:/disposable/wasbas/commit-paths.sh`.

## Part 0 change requests

1. **§3 row F also creates `scripts/wasbas/test-editor-unit.mjs`.** The coordinator allowed it. It is the Node unit test of the pure editor helpers.
2. **The test is not wired into `npm run test:wasbas`.** Part F may not edit `scripts/test-wasbas.mjs`. Proposal for the owner of the next edit there (C or E): add one call and one budget entry, as for `test-runner-unit.mjs`:
   - `spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-editor-unit.mjs')], { cwd: ROOT, stdio: 'inherit' })`, failing the run on a non-zero status;
   - `path.join(ROOT, 'scripts', 'wasbas', 'test-editor-unit.mjs')` in `BUDGET_FILES`.
   
   Until then, each F task runs it directly.
3. **Part-F-internal names on `window.WasBasIDE`:** `lang.internal`, `createChecker` and `checkInternal`. No other part may define them.
4. **For Part D (D7 module-loader entry):**
   - The WasBas `scripts` list must contain `/js/desktop/apps/wasbas/wasbas-lang.js`, `/js/desktop/apps/wasbas/wasbas-check.js` and `/js/desktop/apps/wasbas/wasbas-editor.js`. Any order works, as long as they come before the app root `wasbas.js`.
   - The editor `host` element must have a definite height. The editor fills it with `height: 100%`.

---

### Task F1: CodeMirror exports, rebuilt bundle, export test

**Files:**
- Modify: `ui/code_studio_assets_test.go`
- Modify: `scripts/codemirror-entry.js`
- Modify: `ui/js/vendor/codemirror-bundle.esm.js` (generated by `npm run build:codemirror`)

- [ ] **Step 1: Impact check of the test function**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestCodeMirrorBundleExportsYAMLAndLint" --direction upstream --repo .
```

Expected: no callers (it is a Go test), risk LOW or UNKNOWN. UNKNOWN is fine here, because `go test` calls test functions by reflection. On HIGH or CRITICAL, stop and report.

- [ ] **Step 2: Extend the export test (failing first)**

Edit: `ui/code_studio_assets_test.go`
Old:
```go
		"serverDiagnostics", "jumpToDefinition", "jumpToDefinitionKeymap", "Text", "ChangeSet",
	} {
```
New:
```go
		"serverDiagnostics", "jumpToDefinition", "jumpToDefinitionKeymap", "Text", "ChangeSet",
		// WasBas IDE (P2-26): hover docs, decorations, state fields, the language services and completion snippets.
		"hoverTooltip", "Decoration", "ViewPlugin", "WidgetType", "StateField", "StateEffect", "RangeSet",
		"indentService", "LanguageSupport", "syntaxTree", "foldService", "StringStream", "snippetCompletion", "startCompletion",
	} {
```

- [ ] **Step 3: Run the test and confirm it fails**

```bash
go test ./ui -run 'TestCodeMirrorBundleExportsYAMLAndLint' -count=1
```

Expected: `--- FAIL: TestCodeMirrorBundleExportsYAMLAndLint`, with 14 lines of the form `CodeMirror bundle does not export "hoverTooltip"` (one per new name), then `FAIL`.

- [ ] **Step 4: Guard the bundle inputs and output (BLOCKED rule, Part 0 §11)**

```bash
git diff --quiet -- scripts/codemirror-entry.js scripts/build-codemirror.js ui/js/vendor/codemirror-bundle.esm.js && echo CLEAN || echo BLOCKED
```

Expected: `CLEAN`. If it prints `BLOCKED`, another session has uncommitted changes in these files. Stop the task and report BLOCKED to the coordinator. Do not build.

- [ ] **Step 5: Confirm the committed bundle is reproducible from the installed packages**

```bash
npm run build:codemirror
git diff --quiet -- ui/js/vendor/codemirror-bundle.esm.js && echo REPRODUCIBLE || echo DRIFT
```

Expected: the build log ends with `CodeMirror bundle written to ui/js/vendor/codemirror-bundle.esm.js`, then `REPRODUCIBLE`.

If it prints `DRIFT`, `node_modules` differs from the versions that built the committed bundle. In that case:
1. Restore the committed bundle (it was clean in Step 4, so only this build's output is discarded): `git checkout -- ui/js/vendor/codemirror-bundle.esm.js`
2. Report BLOCKED with the `git diff --stat` line you saw.

- [ ] **Step 6: Verify the installed packages export every new name**

```bash
node --input-type=module -e "const want={'@codemirror/view':['hoverTooltip','Decoration','ViewPlugin','WidgetType'],'@codemirror/state':['StateField','StateEffect','RangeSet'],'@codemirror/language':['indentService','LanguageSupport','syntaxTree','foldService','StringStream'],'@codemirror/autocomplete':['snippetCompletion','startCompletion']};let n=0;for(const [p,names] of Object.entries(want)){const m=await import(p);const miss=names.filter(x=>!(x in m));if(miss.length){console.error(p+' lacks '+miss.join(', '));process.exit(1);}n+=names.length;}console.log('all '+n+' exports present');"
```

Expected: `all 14 exports present`. Background:
- `StringStream` reaches `@codemirror/language` through its re-export from `@codemirror/streamparser`.
- Every name is already in the bundle body; until now none was exported.

- [ ] **Step 7: Add the exports to the entry**

Edit: `scripts/codemirror-entry.js`
Old:
```js
  GutterMarker,
} from '@codemirror/view';
```
New:
```js
  GutterMarker,
  hoverTooltip,
  Decoration,
  ViewPlugin,
  WidgetType,
} from '@codemirror/view';
```

Edit: `scripts/codemirror-entry.js`
Old:
```js
export { EditorState, Prec, Compartment, Text, ChangeSet } from '@codemirror/state';
```
New:
```js
export { EditorState, Prec, Compartment, Text, ChangeSet, StateField, StateEffect, RangeSet } from '@codemirror/state';
```

Edit: `scripts/codemirror-entry.js`
Old:
```js
  StreamLanguage,
} from '@codemirror/language';
```
New:
```js
  StreamLanguage,
  indentService,
  LanguageSupport,
  syntaxTree,
  foldService,
  StringStream,
} from '@codemirror/language';
```

Edit: `scripts/codemirror-entry.js`
Old:
```js
export { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
```
New:
```js
export { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, snippetCompletion, startCompletion } from '@codemirror/autocomplete';
```

- [ ] **Step 8: Rebuild and check that the change is additive**

```bash
npm run build:codemirror
git diff --numstat -- ui/js/vendor/codemirror-bundle.esm.js scripts/codemirror-entry.js scripts/build-codemirror.js
```

Expected:
- The build ends with `CodeMirror bundle written to ui/js/vendor/codemirror-bundle.esm.js`.
- numstat prints exactly two lines: `1	1	ui/js/vendor/codemirror-bundle.esm.js` (only the final `export {…}` line changed) and `11	2	scripts/codemirror-entry.js` (git may count the same change as `10	3`).
- `scripts/build-codemirror.js` is absent.

If the bundle shows more than one changed line, stop and report it. Do not commit unrelated bundle bytes.

- [ ] **Step 9: Run the tests and confirm they pass**

```bash
go test ./ui -run '(?i)(CodeMirrorBundle|CodeStudioEditorBundleIsEmbedded|JavaScriptLibraryAuditWiring)' -count=1
```

Expected: `ok  	aurago/ui`.

- [ ] **Step 10: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "build(wasbas): export hover, decoration, state, language-service and snippet APIs from the CodeMirror bundle" -- scripts/codemirror-entry.js ui/js/vendor/codemirror-bundle.esm.js ui/code_studio_assets_test.go
```

---

### Task F2: WasBas language mode (`wasbas-lang.js`)

**Files:**
- Create: `scripts/wasbas/test-editor-unit.mjs`
- Create: `ui/js/desktop/apps/wasbas/wasbas-lang.js`

- [ ] **Step 1: Write the failing unit test**

File: `scripts/wasbas/test-editor-unit.mjs`
```js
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
```

- [ ] **Step 2: Run it and confirm it fails**

```bash
node scripts/wasbas/test-editor-unit.mjs
```

Expected: a non-zero exit with `Error: ENOENT: no such file or directory, open '…wasbas-lang.js'`.

- [ ] **Step 3: Implement the language mode**

File: `ui/js/desktop/apps/wasbas/wasbas-lang.js`
```js
// WasBas IDE language mode (Part 0 §8.1). WasBasIDE.lang.support(cm, reference) returns the CodeMirror extensions of
// the WasBas mode:
// - a StreamLanguage tokenizer that follows the P1 lexer (internal/wasbas/lexer): "'" and Rem comments, "'''" doc
//   comments, '$ metacommands at the start of a line, /' ... '/ block comments, strings with "" escapes, &H/&O/&B and
//   decimal numbers with their suffixes, labels; keyword, type and builtin names come from the reference document
//   (§4.4) and match without regard to case;
// - an indentation service and a fold service that follow the formatter's block rules (§4.3);
// - the language data for toggleComment ("'"), closeBrackets and indentOnInput.
// The tokenizer and the line scanner are plain functions over strings (WasBasIDE.lang.internal), so
// scripts/wasbas/test-editor-unit.mjs runs them without CodeMirror. Classic script.
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};

    // ---- tokenizer ---------------------------------------------------------------------------------------------------

    const IDENT_RE = /^(?:\p{L}|_(?=[\p{L}\p{Nd}_]))[\p{L}\p{Nd}_]*/u;
    const BASED_RE = /^&[hHoObB][0-9A-Za-z_]+/;
    const DECIMAL_RE = /^(?:\d[\d_]*(?:\.(?![\p{L}_])[\d_]*)?|\.\d[\d_]*)(?:[eEdD][+-]?\d[\d_]*)?/u;
    const OPERATOR_RE = /^(?:<>|<=|>=|[-+*\/\\^&]=|[-+*\/\\^&=<>])/;
    const AMP_OPERAND_RE = /[\p{L}\p{Nd}_"(&.]/u;
    const LABEL_TAIL_RE = /^\s*:\s*(?:'.*)?$/;
    const BLANK_TAIL_RE = /^[ \t]*$/;
    const BUILTIN_NAME_RE = /^[\p{L}_][\p{L}\p{Nd}_]*[$%!#]?$/u;
    const BUILTIN_STYLE = 'variableName.special variableName.standard';
    const DEFINING = new Set(['sub', 'function', 'type']);
    const NOT_DEFINING_AFTER = new Set(['end', 'exit', 'continue']);
    const INDENT_ON_INPUT = /^\s*(?:end\s+(?:if|select|sub|function|type)|next|loop|wend|else|elseif|case)$/i;

    function list(value) {
        return Array.isArray(value) ? value : [];
    }

    // wordSets(reference) -> {keywords, types, builtins}: lower-case Sets. Builtin names and aliases that are not
    // identifiers ("?", "Line Input") are left out; the tokenizer handles "?" itself.
    function wordSets(reference) {
        const ref = reference && typeof reference === 'object' ? reference : {};
        const keywords = new Set();
        const types = new Set();
        const builtins = new Set();
        list(ref.keywords).forEach(word => keywords.add(String(word).toLowerCase()));
        list(ref.types).forEach(word => types.add(String(word).toLowerCase()));
        list(ref.builtins).forEach(b => {
            if (!b) return;
            [b.name].concat(list(b.aliases)).forEach(name => {
                const key = String(name == null ? '' : name).toLowerCase();
                if (BUILTIN_NAME_RE.test(key)) builtins.add(key);
            });
        });
        return { keywords, types, builtins };
    }

    // settle ends a token that is not a word: the line has started, a member access or a definition name is over.
    function settle(state) {
        state.lineStart = false;
        state.afterDot = false;
        state.defNext = false;
        state.prev = '';
    }

    function blockComment(stream, state) {
        const end = stream.string.indexOf("'/", stream.pos);
        if (end < 0) {
            stream.skipToEnd();
        } else {
            stream.pos = end + 2;
            state.inBlock = false;
        }
        state.lineStart = false;
        return 'blockComment';
    }

    function readString(stream) {
        stream.next();
        while (!stream.eol()) {
            const ch = stream.next();
            if (ch === '"') {
                if (stream.peek() !== '"') return;
                stream.next();
            }
        }
    }

    // numberSuffix consumes %, !, # or the Long suffix &; & is the concatenation operator when an operand follows.
    function numberSuffix(stream) {
        const ch = stream.peek();
        if (ch === '%' || ch === '!' || ch === '#') {
            stream.next();
            return;
        }
        if (ch === '&') {
            const after = stream.string.charAt(stream.pos + 1);
            if (!after || !AMP_OPERAND_RE.test(after)) stream.next();
        }
    }

    function identifier(stream, state, words, text, atStart) {
        const lower = text.toLowerCase();
        if (lower === 'rem') {
            stream.skipToEnd();
            settle(state);
            return 'lineComment';
        }
        if (words.keywords.has(lower)) {
            const defines = DEFINING.has(lower) && !NOT_DEFINING_AFTER.has(state.prev);
            settle(state);
            state.prev = lower;
            state.defNext = defines;
            return lower === 'true' || lower === 'false' ? 'bool' : 'keyword';
        }
        let suffixed = '';
        const next = stream.peek();
        if (next === '$' || next === '%' || next === '!' || next === '#') suffixed = lower + stream.next();
        let style = 'variableName';
        if (state.afterDot) style = 'propertyName';
        else if (state.defNext) style = 'variableName.definition';
        else if (atStart && !suffixed && stream.match(LABEL_TAIL_RE, false)) style = 'labelName';
        else if (!suffixed && words.types.has(lower)) style = 'typeName';
        else if (words.builtins.has(suffixed || lower)) style = BUILTIN_STYLE;
        settle(state);
        state.prev = lower;
        return style;
    }

    function readToken(stream, state, words) {
        if (stream.sol()) {
            state.lineStart = !state.cont && state.paren === 0;
            state.cont = false;
            state.afterDot = false;
            state.defNext = false;
            state.prev = '';
        }
        if (state.inBlock) return blockComment(stream, state);
        if (stream.eatSpace()) return null;
        const atStart = state.lineStart;
        const ch = stream.peek();
        if (ch === "'") {
            const meta = atStart && stream.string.charAt(stream.pos + 1) === '$';
            const doc = stream.string.startsWith("'''", stream.pos);
            stream.skipToEnd();
            settle(state);
            return meta ? 'meta' : doc ? 'docComment' : 'lineComment';
        }
        if (ch === '/' && stream.string.charAt(stream.pos + 1) === "'") {
            stream.pos += 2;
            state.inBlock = true;
            return blockComment(stream, state);
        }
        if (ch === '"') {
            readString(stream);
            settle(state);
            return 'string';
        }
        if (stream.match(BASED_RE) || stream.match(DECIMAL_RE)) {
            numberSuffix(stream);
            settle(state);
            return atStart ? 'labelName' : 'number';
        }
        const word = stream.match(IDENT_RE);
        if (word) return identifier(stream, state, words, word[0], atStart);
        if (stream.match(OPERATOR_RE)) {
            settle(state);
            return 'operator';
        }
        stream.next();
        settle(state);
        switch (ch) {
            case '(':
                state.paren++;
                return 'paren';
            case ')':
                if (state.paren > 0) state.paren--;
                return 'paren';
            case '.':
                state.afterDot = true;
                return 'punctuation';
            case ',':
            case ';':
            case ':':
                return 'punctuation';
            case '?':
                return 'keyword';
            case '_':
                if (stream.match(BLANK_TAIL_RE, false)) {
                    state.cont = true;
                    return 'meta';
                }
                return 'invalid';
            default:
                return 'invalid';
        }
    }

    // createParser(reference) -> a CodeMirror StreamParser for StreamLanguage.define.
    function createParser(reference) {
        const words = wordSets(reference);
        return {
            name: 'wasbas',
            startState: () => ({ inBlock: false, lineStart: true, cont: false, paren: 0, afterDot: false, defNext: false, prev: '' }),
            token: (stream, state) => readToken(stream, state, words),
            languageData: {
                commentTokens: { line: "'" },
                closeBrackets: { brackets: ['(', '"'] },
                indentOnInput: INDENT_ON_INPUT
            }
        };
    }

    // ---- line scanner (indentation and folding, Part 0 §4.3) ---------------------------------------------------------

    const LEAD_RE = /^\s*([\p{L}_][\p{L}\p{Nd}_]*)[$%!#]?(?:\s+([\p{L}_][\p{L}\p{Nd}_]*))?/u;
    const NAME_LABEL_RE = /^\s*([\p{L}_][\p{L}\p{Nd}_]*)\s*:\s*$/u;
    const NUMBER_LABEL_RE = /^\s*\d[\d_]*(?=[\s:]|$)/;
    const THEN_END_RE = /(?:^|[^\p{L}\p{Nd}_])then\s*$/iu;
    const CONT_RE = /(?:^|[^\p{L}\p{Nd}_])_\s*$/u;
    const CONT_TAIL_RE = /_\s*$/;
    const IDENT_CHAR_RE = /[\p{L}\p{Nd}_]/u;
    const REM_RE = /^rem(?![\p{L}\p{Nd}_])/iu;
    const CLOSERS = new Set(['if', 'select', 'sub', 'function', 'type']);
    const NOT_LABELS = new Set(['else', 'end', 'loop', 'next', 'wend', 'do', 'case', 'return', 'stop', 'print', 'input', 'exit', 'continue', 'restore', 'read', 'data']);
    const FOLD_SCAN_LIMIT = 20000;
    const INITIAL_SCAN = Object.freeze({ stack: Object.freeze([]), inBlock: false, paren: 0, pending: null });

    // stripLine(text, inBlock) -> {code, inBlock}: the line without comments; strings become "" so that their
    // content cannot look like code.
    function stripLine(text, inBlock) {
        const source = String(text == null ? '' : text);
        let out = '';
        let block = !!inBlock;
        let i = 0;
        while (i < source.length) {
            if (block) {
                const end = source.indexOf("'/", i);
                if (end < 0) break;
                i = end + 2;
                block = false;
                out += ' ';
                continue;
            }
            const ch = source[i];
            if (ch === '"') {
                let j = i + 1;
                while (j < source.length) {
                    if (source[j] === '"') {
                        if (source[j + 1] === '"') {
                            j += 2;
                            continue;
                        }
                        j++;
                        break;
                    }
                    j++;
                }
                out += '""';
                i = j;
                continue;
            }
            if (ch === '/' && source[i + 1] === "'") {
                block = true;
                i += 2;
                out += ' ';
                continue;
            }
            if (ch === "'") break;
            if ((ch === 'r' || ch === 'R') && !(i > 0 && IDENT_CHAR_RE.test(source[i - 1])) && REM_RE.test(source.slice(i, i + 4))) break;
            out += ch;
            i++;
        }
        return { code: out, inBlock: block };
    }

    function parenDelta(code) {
        let delta = 0;
        for (let i = 0; i < code.length; i++) {
            if (code[i] === '(') delta++;
            else if (code[i] === ')') delta--;
        }
        return delta;
    }

    function close(stack, kind) {
        const at = stack.lastIndexOf(kind);
        if (at >= 0) stack.length = at;
    }

    // analyze(code, stack) -> {indent, stack, min}: the indentation level of a logical line (from its first
    // statement), the block stack after it and the smallest stack depth reached while it closed blocks.
    function analyze(code, stackIn) {
        const stack = stackIn.slice();
        let min = stack.length;
        let indent = -1;
        const parts = code.split(':');
        for (let k = 0; k < parts.length; k++) {
            const part = parts[k];
            if (!part.trim()) continue;
            const m = LEAD_RE.exec(part);
            let lead = stack.length;
            if (m) {
                const w1 = m[1].toLowerCase();
                const w2 = (m[2] || '').toLowerCase();
                if (w1 === 'if') {
                    // A block If ends its line with Then; a single-line If owns the rest of the line.
                    if (THEN_END_RE.test(parts.slice(k).join(':'))) stack.push('if');
                    if (indent < 0) indent = lead;
                    break;
                }
                switch (w1) {
                    case 'elseif':
                    case 'else':
                        if (stack[stack.length - 1] === 'if') lead = stack.length - 1;
                        break;
                    case 'select':
                        if (w2 === 'case') stack.push('select');
                        break;
                    case 'case':
                        if (stack[stack.length - 1] === 'case') stack.pop();
                        min = Math.min(min, stack.length);
                        if (stack[stack.length - 1] === 'select') {
                            lead = stack.length;
                            stack.push('case');
                        }
                        break;
                    case 'end':
                        if (CLOSERS.has(w2)) {
                            close(stack, w2);
                            lead = stack.length;
                        }
                        break;
                    case 'for':
                        if (w2 !== 'each') stack.push('for');
                        break;
                    case 'next':
                        close(stack, 'for');
                        lead = stack.length;
                        break;
                    case 'do':
                        stack.push('do');
                        break;
                    case 'loop':
                        close(stack, 'do');
                        lead = stack.length;
                        break;
                    case 'while':
                        stack.push('while');
                        break;
                    case 'wend':
                        close(stack, 'while');
                        lead = stack.length;
                        break;
                    case 'sub':
                    case 'function':
                    case 'type':
                        stack.push(w1);
                        break;
                    default:
                        break;
                }
                min = Math.min(min, lead, stack.length);
            }
            if (indent < 0) indent = lead;
        }
        return { indent: indent < 0 ? stackIn.length : indent, stack, min };
    }

    // stepLine(state, text) -> {indent, label, blank, min, opens, next}. state is the scanner state before the line
    // ({stack, inBlock, paren, pending}); next is the state after it. A statement continued with " _" or open
    // parentheses is analyzed once its last line is read; its continuation lines are indented one level deeper.
    function stepLine(state, text) {
        const stripped = stripLine(text, state.inBlock);
        let code = stripped.code;
        const parenAfter = Math.max(0, state.paren + parenDelta(code));
        const continues = CONT_RE.test(code) || parenAfter > 0;
        if (CONT_RE.test(code)) code = code.replace(CONT_TAIL_RE, ' ');
        const next = { stack: state.stack, inBlock: stripped.inBlock, paren: continues ? parenAfter : 0, pending: null };
        if (state.pending !== null) {
            const joined = state.pending + ' ' + code;
            const result = { indent: state.stack.length + 1, label: false, blank: false, min: state.stack.length, opens: false, next };
            if (continues) {
                next.pending = joined;
            } else {
                const a = analyze(joined, state.stack);
                next.stack = a.stack;
                result.min = a.min;
                result.opens = a.stack.length > a.min;
            }
            return result;
        }
        if (!code.trim()) {
            return { indent: state.stack.length, label: false, blank: true, min: state.stack.length, opens: false, next };
        }
        let label = false;
        let body = code;
        const named = NAME_LABEL_RE.exec(code);
        if (named && !NOT_LABELS.has(named[1].toLowerCase())) {
            label = true;
            body = '';
        } else {
            const numbered = NUMBER_LABEL_RE.exec(code);
            if (numbered) {
                label = true;
                body = code.slice(numbered[0].length);
            }
        }
        const a = analyze(body, state.stack);
        if (continues) {
            next.pending = body;
            return { indent: a.indent, label, blank: false, min: state.stack.length, opens: false, next };
        }
        next.stack = a.stack;
        return { indent: a.indent, label, blank: false, min: a.min, opens: a.stack.length > a.min, next };
    }

    // A line source is {count, text(i)} with 0-based line indexes; a cache is {states: []} (states[i] = the scanner
    // state before line i) plus the fold results of foldEnd.
    function arraySource(lines) {
        return { count: lines.length, text: i => lines[i] };
    }

    function scanBefore(source, cache, index) {
        const states = cache.states;
        if (!states.length) states.push(INITIAL_SCAN);
        while (states.length <= index && states.length <= source.count) {
            const i = states.length - 1;
            states.push(stepLine(states[i], source.text(i)).next);
        }
        return states[Math.min(index, states.length - 1)];
    }

    // lineIndent(source, index, cache) -> indentation level of line index; 0 for labels; null inside a block comment.
    function lineIndent(source, index, cache) {
        const before = scanBefore(source, cache || { states: [] }, index);
        if (before.inBlock) return null;
        const result = stepLine(before, source.text(index));
        return result.label ? 0 : result.indent;
    }

    // foldEnd(source, index, cache) -> index of the line that closes the block opened on line index, or -1. One
    // forward pass resolves every block opened on the way, so later requests for nested lines come from the cache.
    function foldEnd(source, index, cache) {
        const c = cache || { states: [] };
        const folds = c.folds || (c.folds = new Map());
        if (folds.has(index)) return folds.get(index);
        const first = stepLine(scanBefore(source, c, index), source.text(index));
        if (!first.opens) {
            folds.set(index, -1);
            return -1;
        }
        const open = [{ line: index, depth: first.next.stack.length }];
        let state = first.next;
        const last = Math.min(source.count, index + 1 + FOLD_SCAN_LIMIT);
        for (let i = index + 1; i < last && open.length; i++) {
            if (c.states.length === i) c.states.push(state);
            const r = stepLine(state, source.text(i));
            while (open.length && r.min < open[open.length - 1].depth) folds.set(open.pop().line, i);
            if (r.opens && !folds.has(i)) open.push({ line: i, depth: r.next.stack.length });
            else if (!folds.has(i)) folds.set(i, -1);
            state = r.next;
        }
        open.forEach(o => folds.set(o.line, -1));
        return folds.get(index);
    }

    // ---- CodeMirror adapters -----------------------------------------------------------------------------------------

    const docCaches = new WeakMap();

    function docSource(doc) {
        return { count: doc.lines, text: i => doc.line(i + 1).text };
    }

    function docCache(doc) {
        let cache = docCaches.get(doc);
        if (!cache) {
            cache = { states: [] };
            docCaches.set(doc, cache);
        }
        return cache;
    }

    // indentAt is the indentService: columns for the line at pos. With a simulated line break (Enter) the part of
    // the line before the break counts as the previous line.
    function indentAt(cx, pos) {
        const doc = cx.state.doc;
        const line = doc.lineAt(pos);
        let before = scanBefore(docSource(doc), docCache(doc), line.number - 1);
        let text = line.text;
        const here = cx.lineAt(pos, 1);
        if (here.from > line.from) {
            before = stepLine(before, line.text.slice(0, here.from - line.from)).next;
            text = here.text;
        }
        if (before.inBlock) return null;
        const result = stepLine(before, text);
        return result.label ? 0 : result.indent * cx.unit;
    }

    // foldAt is the foldService: from the end of an opener line to the end of the line before its closer.
    function foldAt(state, lineStart, lineEnd) {
        const doc = state.doc;
        const line = doc.lineAt(lineStart);
        const end = foldEnd(docSource(doc), line.number - 1, docCache(doc));
        if (end < 0) return null;
        const to = doc.line(end + 1).from - 1;
        return to > lineEnd ? { from: lineEnd, to } : null;
    }

    function support(cm, reference) {
        const language = cm.StreamLanguage.define(createParser(reference));
        return [new cm.LanguageSupport(language, [cm.indentService.of(indentAt), cm.foldService.of(foldAt)])];
    }

    IDE.lang = {
        support,
        internal: { createParser, wordSets, stripLine, stepLine, lineIndent, foldEnd, arraySource, initialScan: () => INITIAL_SCAN }
    };
})();
```

- [ ] **Step 4: Run the unit test and confirm it passes**

```bash
node scripts/wasbas/test-editor-unit.mjs
```

Expected: `wasbas editor unit: 11 checks OK`.

- [ ] **Step 5: Run the UI guards that do not need the lang files**

```bash
go test ./ui -run '(?i)(LineBudget|SemanticChunkNames|ShippedWebAssetsLoadNothingExternal|HardcodedUIToasts|NoLiteralTranslationFallbacks)' -count=1
```

Expected: `ok  	aurago/ui`.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): WasBas CodeMirror language mode with tokenizer, indentation and folding" -- ui/js/desktop/apps/wasbas/wasbas-lang.js scripts/wasbas/test-editor-unit.mjs
```

### Task F3: WasBas editor (`wasbas-editor.js`)

**Files:**
- Create: `ui/js/desktop/apps/wasbas/wasbas-editor.js`
- Modify: `scripts/wasbas/test-editor-unit.mjs`

- [ ] **Step 1: Add the failing load-path check**

Edit: `scripts/wasbas/test-editor-unit.mjs`
Old:
```js
let failed = 0;
```
New:
```js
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
```

- [ ] **Step 2: Run it and confirm it fails**

```bash
node scripts/wasbas/test-editor-unit.mjs
```

Expected: a non-zero exit with `Error: ENOENT: no such file or directory, open '…wasbas-editor.js'`. The script loads it at the top level of the new check, so the run stops before the summary.

- [ ] **Step 3: Implement the editor**

File: `ui/js/desktop/apps/wasbas/wasbas-editor.js`
```js
// WasBas IDE editor (Part 0 §8.1). WasBasIDE.createEditor(host, options) loads the shared CodeMirror bundle (a dynamic
// import, no global), waits for the reference document (WasBasIDE.reference from wasbas-check.js) and builds one
// EditorView in host:
// - the WasBas language mode (WasBasIDE.lang.support, wasbas-lang.js), lint gutter, folding, bracket matching, search;
// - live check, completion, hover, go-to-definition and format from WasBasIDE.createChecker (wasbas-check.js) when
//   that script is loaded; without it the editor still edits, with no marks;
// - a theme that follows the desktop scheme (like storymaker-code.js and Code Studio), swapped when the body's
//   data-theme, data-fruity-mode or data-scheme changes;
// - one editor state per file path, so switching files keeps undo history, selection and folds;
// - F5 (onRequestRun), F12 (go to definition), Shift+Alt+F (format), Ctrl+Space (completion);
// - a status pill in the editor corner (checking, problem count, short notices), styled by the editor theme.
// When the bundle cannot load, host shows wasbas.editor.load_failed and the promise rejects. Classic script.
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};
    const CODEMIRROR_URL = '/js/vendor/codemirror-bundle.esm.js';
    const FLASH_MS = 2500;
    const CHECKING_DELAY_MS = 200;
    const MONO = 'var(--vd-mat-mono-font, var(--ds-font-mono, ui-monospace, SFMono-Regular, Consolas, monospace))';
    let codeMirrorPromise = null;

    // loadCodeMirror imports the bundle once; a failed import is retried on the next call. The import runs inside a
    // promise callback, so an environment without dynamic import rejects instead of throwing.
    function loadCodeMirror() {
        if (!codeMirrorPromise) {
            codeMirrorPromise = Promise.resolve().then(() => import(CODEMIRROR_URL)).catch(error => {
                codeMirrorPromise = null;
                throw error;
            });
        }
        return codeMirrorPromise;
    }

    function fill(text, vars) {
        let out = String(text);
        for (const [name, value] of Object.entries(vars || {})) out = out.split('{{' + name + '}}').join(String(value)).split('{' + name + '}').join(String(value));
        return out;
    }

    function clear(node) {
        while (node.firstChild) node.removeChild(node.firstChild);
    }

    // The shell theme decides between the light and the dark syntax palette, like Storymaker and Code Studio.
    function lightScheme() {
        const body = document.body;
        if (!body) return false;
        if (body.dataset.scheme) return body.dataset.scheme === 'light';
        if (body.dataset.theme === 'fruity') return body.dataset.fruityMode !== 'dark';
        return body.dataset.theme === 'light';
    }

    // loadReference -> the reference document, or null when wasbas-check.js is missing or the request fails. The editor
    // then works without keyword, type and builtin names.
    function loadReference(o) {
        if (typeof IDE.reference !== 'function' || typeof o.api !== 'function') return Promise.resolve(null);
        return Promise.resolve().then(() => IDE.reference(o.api, o.lang)).catch(() => null);
    }

    // theme styles the editor from the desktop tokens, plus the status pill and the hover/completion info blocks that
    // wasbas-check.js builds (.wb-cm-info*). It sits in the scheme compartment, so dark follows the desktop.
    function theme(cm, light) {
        return cm.EditorView.theme({
            '&': { height: '100%', fontSize: '13px', backgroundColor: 'var(--vd-mat-well-color, var(--vd-theme-app-bg))', color: 'var(--vd-text)' },
            '.cm-scroller': { fontFamily: MONO, lineHeight: '1.5' },
            '.cm-content': { caretColor: 'var(--vd-accent)' },
            '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--vd-accent)', borderLeftWidth: '2px' },
            '.cm-gutters': { backgroundColor: 'var(--vd-mat-side-color, var(--vd-theme-panel-bg))', color: 'var(--vd-theme-muted)', borderRight: '1px solid var(--vd-theme-border)' },
            '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--vd-accent) 8%, transparent)' },
            '.cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--vd-accent) 12%, transparent)' },
            '&.cm-focused': { outline: 'var(--ds-focus-ring-width, 2px) solid var(--ds-color-border-focus)', outlineOffset: '-2px' },
            '.cm-tooltip': { backgroundColor: 'var(--vd-theme-panel-bg-strong)', color: 'var(--vd-text)', border: '1px solid var(--vd-theme-border)' },
            '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'color-mix(in srgb, var(--vd-accent) 24%, transparent)', color: 'var(--vd-text)' },
            '.cm-tooltip.cm-completionInfo': { padding: '0' },
            '.wb-cm-status': {
                position: 'absolute', right: '12px', bottom: '8px', zIndex: '5', padding: '2px 8px', borderRadius: '999px',
                fontSize: '11px', lineHeight: '1.5', pointerEvents: 'none', backgroundColor: 'var(--vd-theme-panel-bg-strong)',
                color: 'var(--vd-theme-muted)', border: '1px solid var(--vd-theme-border)'
            },
            '.wb-cm-status:empty': { display: 'none' },
            '.wb-cm-status[data-tone="notice"]': { color: 'var(--vd-text)', borderColor: 'var(--vd-accent)' },
            '.wb-cm-info': { maxWidth: '440px', padding: '6px 10px', fontSize: '12px', lineHeight: '1.45' },
            '.wb-cm-info-head': { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'baseline' },
            '.wb-cm-info-kind': { color: 'var(--vd-theme-muted)', fontSize: '11px' },
            '.wb-cm-info-sig': { fontFamily: MONO, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
            '.wb-cm-info-doc': { marginTop: '4px', whiteSpace: 'pre-wrap' },
            '.wb-cm-info-label': { marginTop: '6px', fontSize: '11px', color: 'var(--vd-theme-muted)' },
            '.wb-cm-info-params': { margin: '2px 0 0', paddingLeft: '16px', fontFamily: MONO },
            '.wb-cm-info-returns': { marginTop: '4px', color: 'var(--vd-theme-muted)' },
            '.wb-cm-info-example': {
                margin: '2px 0 0', padding: '4px 6px', fontFamily: MONO, whiteSpace: 'pre', overflowX: 'auto', borderRadius: '4px',
                backgroundColor: 'var(--vd-mat-well-color, var(--vd-theme-app-bg))'
            }
        }, { dark: !light });
    }

    // The editor theme comes first, so it wins over the syntax palette's own colours.
    function schemeExtensions(cm, light) {
        return [theme(cm, light), light ? cm.syntaxHighlighting(cm.defaultHighlightStyle) : cm.oneDark];
    }

    function buildEditor(cm, reference, host, o, t) {
        let view = null;
        let path = '';
        let readonly = !!o.readonly;
        let light = lightScheme();
        let applying = false;
        let destroyed = false;
        let observer = null;
        let pendingChange = false;
        let flushQueued = false;
        let lastCursor = '';
        let checkingTimer = 0;
        let flashTimer = 0;
        const parked = new Map();
        const schemeSlot = new cm.Compartment();
        const readSlot = new cm.Compartment();
        const status = { checking: false, showChecking: false, count: 0, flash: '' };
        const statusEl = document.createElement('div');
        statusEl.className = 'wb-cm-status';
        statusEl.setAttribute('role', 'status');
        statusEl.setAttribute('aria-live', 'polite');

        // The pill shows a notice first, then "checking" (only when a check takes longer than 200 ms), then the count.
        function renderStatus() {
            let text = '';
            if (status.flash) text = status.flash;
            else if (status.showChecking) text = t('wasbas.editor.checking');
            else if (status.count > 0) text = t('wasbas.editor.problems', { count: status.count });
            if (statusEl.textContent !== text) statusEl.textContent = text;
            if (status.flash) statusEl.dataset.tone = 'notice';
            else delete statusEl.dataset.tone;
        }

        // setStatus({checking?, count?}) is the checker's way to update the pill.
        function setStatus(next) {
            if (destroyed || !next) return;
            if (typeof next.count === 'number') status.count = next.count;
            if (typeof next.checking === 'boolean' && next.checking !== status.checking) {
                status.checking = next.checking;
                status.showChecking = false;
                clearTimeout(checkingTimer);
                checkingTimer = 0;
                if (next.checking) {
                    checkingTimer = setTimeout(() => {
                        checkingTimer = 0;
                        status.showChecking = status.checking;
                        renderStatus();
                    }, CHECKING_DELAY_MS);
                }
            }
            renderStatus();
        }

        // flash(text) shows a short notice (no definition, format refused, formatted) for 2.5 s.
        function flash(text) {
            if (destroyed) return;
            status.flash = String(text || '');
            clearTimeout(flashTimer);
            flashTimer = setTimeout(() => {
                flashTimer = 0;
                status.flash = '';
                renderStatus();
            }, FLASH_MS);
            renderStatus();
        }

        const checker = typeof IDE.createChecker === 'function' && typeof o.api === 'function'
            ? IDE.createChecker(cm, {
                t,
                api: o.api,
                reference,
                getFiles: () => (typeof o.getFiles === 'function' ? o.getFiles() : null),
                onDiagnostics: list => {
                    if (!destroyed && typeof o.onDiagnostics === 'function') o.onDiagnostics(list);
                },
                getView: () => (destroyed ? null : view),
                getPath: () => path,
                isReadonly: () => readonly,
                setStatus,
                flash
            })
            : null;

        function format() {
            if (destroyed || !checker || readonly) return Promise.resolve(false);
            return Promise.resolve(checker.format()).then(done => done === true, () => false);
        }

        function goToDefinition() {
            if (destroyed) return;
            if (!checker) {
                flash(t('wasbas.editor.no_definition'));
                return;
            }
            Promise.resolve(checker.goToDefinition()).catch(() => flash(t('wasbas.editor.no_definition')));
        }

        const ideKeys = [
            {
                key: 'F5',
                preventDefault: true,
                run: () => {
                    if (typeof o.onRequestRun === 'function') o.onRequestRun();
                    return true;
                }
            },
            {
                key: 'F12',
                preventDefault: true,
                run: () => {
                    goToDefinition();
                    return true;
                }
            },
            {
                key: 'Shift-Alt-f',
                preventDefault: true,
                run: () => {
                    if (readonly) return false;
                    format();
                    return true;
                }
            },
            { key: 'Ctrl-Space', preventDefault: true, run: target => cm.startCompletion(target) }
        ];

        const head = [
            cm.lineNumbers(), cm.highlightActiveLineGutter(), cm.highlightSpecialChars(), cm.history(), cm.foldGutter(),
            cm.drawSelection(), cm.dropCursor(), cm.indentOnInput(), cm.bracketMatching(), cm.closeBrackets(),
            cm.rectangularSelection(), cm.crosshairCursor(), cm.highlightActiveLine(), cm.highlightSelectionMatches(),
            cm.indentUnit.of('    '), cm.EditorState.tabSize.of(4), cm.lintGutter(), cm.linter(null),
            IDE.lang && typeof IDE.lang.support === 'function' ? IDE.lang.support(cm, reference) : [],
            checker ? checker.extensions() : []
        ];
        const tail = [
            cm.Prec.highest(cm.keymap.of(ideKeys)),
            cm.keymap.of([].concat(cm.closeBracketsKeymap, cm.defaultKeymap, cm.searchKeymap, cm.historyKeymap, cm.foldKeymap, cm.lintKeymap, [cm.indentWithTab])),
            cm.EditorView.updateListener.of(onUpdate)
        ];

        function readExtension() {
            return cm.EditorState.readOnly.of(readonly);
        }

        function createState(text) {
            return cm.EditorState.create({ doc: text, extensions: [head, schemeSlot.of(schemeExtensions(cm, light)), readSlot.of(readExtension()), tail] });
        }

        // onUpdate never dispatches: the checker only schedules, and onChange/onCursor run in a microtask.
        function onUpdate(update) {
            if (destroyed) return;
            if (update.docChanged) {
                if (!applying) pendingChange = true;
                if (checker) checker.docChanged();
            }
            if (update.docChanged || update.selectionSet) queueFlush();
        }

        function queueFlush() {
            if (flushQueued) return;
            flushQueued = true;
            queueMicrotask(flush);
        }

        function flush() {
            flushQueued = false;
            if (destroyed || !view) return;
            if (pendingChange) {
                pendingChange = false;
                if (typeof o.onChange === 'function') o.onChange(view.state.doc.toString());
            }
            const at = view.state.selection.main.head;
            const line = view.state.doc.lineAt(at);
            const cursor = { line: line.number, col: at - line.from + 1 };
            const key = path + '\n' + cursor.line + ':' + cursor.col;
            if (key === lastCursor) return;
            lastCursor = key;
            if (typeof o.onCursor === 'function') o.onCursor(cursor);
        }

        // setText(text, path): the same path replaces the text (no onChange); another path parks the current state and
        // restores the parked state of the new path when its text is unchanged, else starts a fresh state.
        function setText(text, nextPath) {
            if (destroyed) return;
            const value = String(text == null ? '' : text);
            const target = typeof nextPath === 'string' ? nextPath : path;
            if (target === path) {
                if (view.state.doc.toString() === value) return;
                applying = true;
                try {
                    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
                } finally {
                    applying = false;
                }
                return;
            }
            if (path) parked.set(path, view.state);
            const saved = parked.get(target);
            parked.delete(target);
            const state = saved && saved.doc.toString() === value ? saved : createState(value);
            path = target;
            pendingChange = false;
            view.setState(state);
            view.dispatch({
                effects: [
                    schemeSlot.reconfigure(schemeExtensions(cm, light)),
                    readSlot.reconfigure(readExtension()),
                    cm.EditorView.scrollIntoView(state.selection.main.head, { y: 'center' })
                ]
            });
            if (checker) checker.pathChanged();
            lastCursor = '';
            queueFlush();
        }

        // revealLine(line, col): 1-based line and UTF-16 column, clamped to the document.
        function revealLine(line, col) {
            if (destroyed) return;
            const doc = view.state.doc;
            const number = Math.min(Math.max(1, Math.floor(Number(line)) || 1), doc.lines);
            const target = doc.line(number);
            const offset = Math.max(1, Math.floor(Number(col)) || 1) - 1;
            const pos = Math.min(target.from + offset, target.to);
            view.dispatch({ selection: { anchor: pos }, effects: cm.EditorView.scrollIntoView(pos, { y: 'center' }) });
            view.focus();
        }

        function setReadonly(value) {
            if (destroyed) return;
            const next = !!value;
            if (next === readonly) return;
            readonly = next;
            view.dispatch({ effects: readSlot.reconfigure(readExtension()) });
        }

        function destroy() {
            if (destroyed) return;
            destroyed = true;
            clearTimeout(checkingTimer);
            clearTimeout(flashTimer);
            if (checker) checker.dispose();
            if (observer) observer.disconnect();
            observer = null;
            parked.clear();
            view.destroy();
            clear(host);
            delete host.dataset.editor;
        }

        clear(host);
        view = new cm.EditorView({ state: createState(''), parent: host });
        view.dom.appendChild(statusEl);
        host.dataset.editor = 'codemirror';
        if (typeof MutationObserver === 'function' && document.body) {
            observer = new MutationObserver(() => {
                const next = lightScheme();
                if (next === light || destroyed) return;
                light = next;
                view.dispatch({ effects: schemeSlot.reconfigure(schemeExtensions(cm, light)) });
            });
            observer.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-fruity-mode', 'data-scheme'] });
        }

        return {
            getText: () => view.state.doc.toString(),
            setText,
            getPath: () => path,
            focus: () => {
                if (!destroyed) view.focus();
            },
            revealLine,
            format,
            check: () => (checker && !destroyed ? Promise.resolve(checker.checkNow()).then(() => undefined, () => undefined) : Promise.resolve()),
            setReadonly,
            destroy
        };
    }

    // createEditor(host, options) -> Promise<handle> (Part 0 §8.1). options: {t, api, readonly, lang, getFiles,
    // onChange, onDiagnostics, onCursor, onRequestRun}. host needs a definite height; the editor fills it.
    function createEditor(host, options) {
        const o = options || {};
        const translate = typeof o.t === 'function' ? o.t : key => key;
        const t = (key, vars) => fill(translate(key, vars), vars);
        host.dataset.editor = 'loading';
        return Promise.all([loadCodeMirror(), loadReference(o)])
            .then(([cm, reference]) => buildEditor(cm, reference, host, o, t))
            .catch(error => {
                clear(host);
                const message = document.createElement('p');
                message.className = 'wb-editor-error';
                message.setAttribute('role', 'alert');
                message.textContent = t('wasbas.editor.load_failed');
                host.appendChild(message);
                host.dataset.editor = 'failed';
                throw error;
            });
    }

    IDE.createEditor = createEditor;
})();
```

- [ ] **Step 4: Run the unit test and confirm it passes**

```bash
node scripts/wasbas/test-editor-unit.mjs
```

Expected: `wasbas editor unit: 12 checks OK`.

- [ ] **Step 5: Run the UI guards that do not need the lang files**

```bash
go test ./ui -run '(?i)(LineBudget|SemanticChunkNames|ShippedWebAssetsLoadNothingExternal|HardcodedUIToasts|NoLiteralTranslationFallbacks)' -count=1
```

Expected: `ok  	aurago/ui`. The literal-key check `StaticI18nKeysExistInEnglishBundle` runs in F4. That is batch 3, after D2 has written `ui/lang/wasbas/en.json`.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): WasBas editor with desktop theme, per-file states and IDE keys" -- ui/js/desktop/apps/wasbas/wasbas-editor.js scripts/wasbas/test-editor-unit.mjs
```

### Task F4: Live check, lint, completion, hover, go-to-definition and format (`wasbas-check.js`)

**Files:**
- Create: `ui/js/desktop/apps/wasbas/wasbas-check.js`
- Modify: `scripts/wasbas/test-editor-unit.mjs`

- [ ] **Step 1: Add the failing checker checks**

Edit: `scripts/wasbas/test-editor-unit.mjs`
Old:
```js
let failed = 0;
```
New:
```js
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

let failed = 0;
```

- [ ] **Step 2: Run it and confirm it fails**

```bash
node scripts/wasbas/test-editor-unit.mjs
```

Expected: a non-zero exit with `Error: ENOENT: no such file or directory, open '…wasbas-check.js'`. It is thrown by the top-level `loadIDE(['wasbas-lang.js', 'wasbas-check.js'])`.

- [ ] **Step 3: Implement the checker**

File: `ui/js/desktop/apps/wasbas/wasbas-check.js`
```js
// WasBas IDE checker (Part 0 §8.1). It holds two things:
// - WasBasIDE.reference(api, lang): the reference document (§4.4), fetched once per language and shared by the whole
//   page;
// - WasBasIDE.createChecker(cm, options), the Part-F-internal engine behind WasBasIDE.createEditor (wasbas-editor.js).
//   It provides:
//   - live check: POST /api/wasbas/check 300 ms after the last change, with request sequence numbers and an abort of
//     the previous request; a stale answer is dropped;
//   - lint marks for the current file; all diagnostics go to onDiagnostics;
//   - completion: keywords, types and builtins from the reference, with snippets, plus the declarations in scope
//     from the last index; fields after "."; labels after GoTo/Restore; types after As;
//   - hover: builtin signature, doc and example; user symbols with kind, name, type and doc;
//   - F12 through index refs and decls;
//   - format: POST /api/wasbas/format, which replaces the document only when ok && changed.
// Index and diagnostic ranges are 1-based line + UTF-16 column with an exclusive end. A position maps to an offset
// through doc.line(n).from + col - 1, clamped. The pure helpers sit on WasBasIDE.checkInternal for
// scripts/wasbas/test-editor-unit.mjs. Classic script.
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};
    const CHECK_DELAY_MS = 300;
    const PROC_SCAN_LIMIT = 5000;
    const JSON_HEADERS = { 'Content-Type': 'application/json' };
    const QUIET_NODES = new Set(['string', 'lineComment', 'docComment', 'blockComment', 'meta']);
    const SEVERITIES = new Set(['error', 'warning', 'info', 'hint']);
    const WORD_BEFORE_RE = /[\p{L}_][\p{L}\p{Nd}_]*[$%!#]?$/u;
    const WORD_VALID_RE = /^[\p{L}_][\p{L}\p{Nd}_]*[$%!#]?$/u;
    const WORD_RE = /[\p{L}_][\p{L}\p{Nd}_]*[$%!#]?/gu;
    const MEMBER_RE = /((?:[\p{L}_][\p{L}\p{Nd}_]*(?:\([^()]*\))?\.)+)([\p{L}_][\p{L}\p{Nd}_]*)?$/u;
    const SEGMENT_RE = /([\p{L}_][\p{L}\p{Nd}_]*)(?:\([^()]*\))?\./gu;
    const IDENT_CHAR_RE = /[\p{L}\p{Nd}_]/u;
    const NUMBER_TAIL_RE = /[\p{Nd}&.]$/u;
    const GOTO_RE = /(?:^|[^\p{L}\p{Nd}_])(?:goto|restore)\s+$/iu;
    const AS_RE = /(?:^|[^\p{L}\p{Nd}_])as\s+$/iu;
    const PROC_START_RE = /^\s*(?:(?:static|shared)\s+)*(?:sub|function)\s+([\p{L}_][\p{L}\p{Nd}_]*)/iu;
    const PROC_END_RE = /^\s*end\s+(?:sub|function)(?![\p{L}\p{Nd}_])/iu;
    const END_BLOCK_RE = /^\s+(?:if|select|sub|function|type)(?![\p{L}\p{Nd}_])/iu;
    const RESULT_TYPE_RE = /\)\s*As\s+([\p{L}_][\p{L}\p{Nd}_]*)\s*$/iu;
    const PROC_TYPE_RE = /^(?:sub|function)\s*\(/i;
    const DECL_ICONS = { variable: 'variable', constant: 'constant', parameter: 'variable', sub: 'function', function: 'function', type: 'class', field: 'property', label: 'text' };

    function list(value) {
        return Array.isArray(value) ? value : [];
    }

    function lower(value) {
        return String(value == null ? '' : value).toLowerCase();
    }

    // ---- reference -----------------------------------------------------------------------------------------------------

    const referenceCache = new Map();

    // reference(api, lang) -> Promise<reference document>. "de…" asks for German, everything else for English. A
    // failed request is forgotten, so the next call tries again.
    function reference(api, lang) {
        const key = lower(lang).slice(0, 2) === 'de' ? 'de' : 'en';
        let promise = referenceCache.get(key);
        if (!promise) {
            promise = Promise.resolve()
                .then(() => api('/api/wasbas/reference?lang=' + key))
                .then(body => {
                    if (!body || typeof body !== 'object') throw new Error('wasbas: invalid reference document');
                    return body;
                });
            referenceCache.set(key, promise);
            promise.catch(() => {
                if (referenceCache.get(key) === promise) referenceCache.delete(key);
            });
        }
        return promise;
    }

    const derivedCache = new WeakMap();
    const EMPTY = Object.freeze({ builtins: new Map(), keywords: new Map(), types: new Map(), topics: new Map() });

    // derive(reference) -> lower-case lookups: builtins (names and aliases), keywords and types (to their spelling),
    // topics (by keyword).
    function derive(ref) {
        if (!ref || typeof ref !== 'object') return EMPTY;
        let d = derivedCache.get(ref);
        if (d) return d;
        d = { builtins: new Map(), keywords: new Map(), types: new Map(), topics: new Map() };
        list(ref.builtins).forEach(b => {
            if (!b || typeof b.name !== 'string') return;
            [b.name].concat(list(b.aliases)).forEach(name => {
                const key = lower(name);
                if (key && !d.builtins.has(key)) d.builtins.set(key, b);
            });
        });
        list(ref.keywords).forEach(word => d.keywords.set(lower(word), String(word)));
        list(ref.types).forEach(word => d.types.set(lower(word), String(word)));
        list(ref.topics).forEach(topic => list(topic && topic.keywords).forEach(word => {
            const key = lower(word);
            if (!d.topics.has(key)) d.topics.set(key, topic);
        }));
        derivedCache.set(ref, d);
        return d;
    }

    // ---- positions and lint ------------------------------------------------------------------------------------------

    // toOffset(doc, line, col): 1-based line and UTF-16 column to a document offset, clamped to the document.
    function toOffset(doc, line, col) {
        const number = Math.min(Math.max(1, Math.floor(Number(line)) || 1), doc.lines);
        const target = doc.line(number);
        const offset = Math.max(1, Math.floor(Number(col)) || 1) - 1;
        return Math.min(target.from + offset, target.to);
    }

    function toLineCol(doc, pos) {
        const line = doc.lineAt(pos);
        return { line: line.number, col: pos - line.from + 1 };
    }

    function kindLabel(t, kind) {
        switch (kind) {
            case 'constant': return t('wasbas.editor.kind_constant');
            case 'parameter': return t('wasbas.editor.kind_parameter');
            case 'sub': return t('wasbas.editor.kind_sub');
            case 'function': return t('wasbas.editor.kind_function');
            case 'type': return t('wasbas.editor.kind_type');
            case 'field': return t('wasbas.editor.kind_field');
            case 'label': return t('wasbas.editor.kind_label');
            default: return t('wasbas.editor.kind_variable');
        }
    }

    // diagMessage: the localized catalog text (wasbas.diag.<code>, Part D) when that key exists, else the server
    // message, like the console panel (§8.2).
    function diagMessage(t, d) {
        const fallback = d && typeof d.message === 'string' ? d.message : '';
        const code = d && typeof d.code === 'string' ? d.code : '';
        if (!code) return fallback;
        const key = 'wasbas.diag.' + code;
        const text = t(key, d.args && typeof d.args === 'object' ? d.args : {});
        return text && text !== key ? text : fallback;
    }

    // lintItems(doc, diagnostics, path, messageOf) -> CodeMirror diagnostics for one file, sorted. An empty range is
    // widened to one character when the line has one.
    function lintItems(doc, diags, path, messageOf) {
        const items = [];
        for (const d of list(diags)) {
            if (!d || d.file !== path || !d.range || !d.range.start) continue;
            const start = d.range.start;
            const end = d.range.end || start;
            const from = toOffset(doc, start.line, start.col);
            let to = Math.max(from, toOffset(doc, end.line, end.col));
            if (to === from && from < doc.lineAt(from).to) to = from + 1;
            items.push({
                from,
                to,
                severity: SEVERITIES.has(d.severity) ? d.severity : 'info',
                message: messageOf(d),
                source: typeof d.code === 'string' && d.code ? d.code : 'wasbas'
            });
        }
        return items.sort((a, b) => a.from - b.from || a.to - b.to);
    }

    // ---- index scope rules -------------------------------------------------------------------------------------------

    function rangeHas(range, line, col, inclusiveEnd) {
        if (!range || !range.start || !range.end) return false;
        const s = range.start;
        const e = range.end;
        if (line < s.line || (line === s.line && col < s.col)) return false;
        if (line > e.line) return false;
        if (line === e.line) return inclusiveEnd ? col <= e.col : col < e.col;
        return true;
    }

    // An empty scope span (the global scope is 1:1-1:1) means "the whole file".
    function wholeFile(scope) {
        return !scope || !scope.start || !scope.end || (scope.start.line === scope.end.line && scope.start.col === scope.end.col);
    }

    const declMaps = new WeakMap();

    function declMap(index) {
        let map = declMaps.get(index);
        if (!map) {
            map = new Map();
            list(index.decls).forEach(d => {
                if (d) map.set(d.id, d);
            });
            declMaps.set(index, map);
        }
        return map;
    }

    // declAt(index, path, line, col, inclusiveEnd) -> the declaration of the reference or declaration name there.
    function declAt(index, path, line, col, inclusiveEnd) {
        if (!index) return null;
        const byId = declMap(index);
        for (const r of list(index.refs)) {
            if (r && r.file === path && rangeHas(r.range, line, col, inclusiveEnd)) {
                const d = byId.get(r.decl);
                if (d) return d;
            }
        }
        for (const d of list(index.decls)) {
            if (d && d.file === path && rangeHas(d.range, line, col, inclusiveEnd)) return d;
        }
        return null;
    }

    // enclosingProc(getLine, lineNumber) -> name of the Sub/Function around the line, or "" at the top level. It walks
    // up to the nearest procedure start or end, ignoring comments and strings.
    function enclosingProc(getLine, lineNumber) {
        const internal = IDE.lang && IDE.lang.internal;
        const strip = internal && typeof internal.stripLine === 'function' ? internal.stripLine : null;
        for (let n = lineNumber, seen = 0; n >= 1 && seen < PROC_SCAN_LIMIT; n--, seen++) {
            const raw = String(getLine(n) == null ? '' : getLine(n));
            const code = strip ? strip(raw, false).code : raw;
            if (PROC_END_RE.test(code)) return '';
            const m = PROC_START_RE.exec(code);
            if (m) return m[1];
        }
        return '';
    }

    // containerOf(index, procName, path) -> decl id of the top-level Sub/Function procName (the same file first), or -1.
    function containerOf(index, procName, path) {
        if (!index || !procName) return -1;
        const name = lower(procName);
        let found = -1;
        for (const d of list(index.decls)) {
            if (!d || (d.kind !== 'sub' && d.kind !== 'function') || d.container !== -1 || lower(d.name) !== name) continue;
            if (d.file === path) return d.id;
            if (found < 0) found = d.id;
        }
        return found;
    }

    // visibleDecls(index, {container, path, line, col, fresh}) -> declarations usable at the cursor: the top level
    // and the enclosing procedure (no fields, no labels). With a fresh index, block scopes of the current file must
    // contain the cursor. Locals come first and shadow globals of the same name.
    function visibleDecls(index, scope) {
        if (!index) return [];
        const s = scope || {};
        const container = typeof s.container === 'number' ? s.container : -1;
        const picked = list(index.decls).filter(d => {
            if (!d || d.kind === 'field' || d.kind === 'label') return false;
            if (d.container !== -1 && d.container !== container) return false;
            if (s.fresh && d.file === s.path && !wholeFile(d.scope)) return rangeHas(d.scope, s.line, s.col, true);
            return true;
        });
        const ordered = picked.filter(d => d.container === container).concat(picked.filter(d => d.container !== container));
        const seen = new Set();
        return ordered.filter(d => {
            const key = lower(d.name);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }

    // typeNameOf(type) -> the TYPE name a value of that index type string has: "Point" and "Point()" give "Point";
    // "Function(Double) As Body" gives "Body"; a Sub gives "".
    function typeNameOf(type) {
        const text = String(type == null ? '' : type).trim();
        if (!text) return '';
        if (PROC_TYPE_RE.test(text)) {
            const m = RESULT_TYPE_RE.exec(text);
            return m ? m[1] : '';
        }
        return text.replace(/\(.*\)$/, '');
    }

    function fieldsOf(index, typeName) {
        if (!index || !typeName) return [];
        const name = lower(typeName);
        const type = list(index.decls).find(d => d && d.kind === 'type' && lower(d.name) === name);
        if (!type) return [];
        return list(index.decls).filter(d => d && d.kind === 'field' && d.container === type.id);
    }

    // memberChain(textBefore) -> {names, partial, from} for "a(i).pos.x" before the cursor, or null. from is the
    // offset of the partial member name in textBefore.
    function memberChain(textBefore) {
        const text = String(textBefore == null ? '' : textBefore);
        const m = MEMBER_RE.exec(text);
        if (!m) return null;
        if (m.index > 0 && (IDENT_CHAR_RE.test(text[m.index - 1]) || text[m.index - 1] === '.')) return null;
        const names = Array.from(m[1].matchAll(SEGMENT_RE), s => s[1]);
        return { names, partial: m[2] || '', from: m.index + m[1].length };
    }

    // chainFields(index, names, visible) -> the fields after names[0].names[1]…; names[0] is a visible declaration.
    function chainFields(index, names, visible) {
        if (!index || !names.length) return [];
        const first = lower(names[0]);
        const head = list(visible).find(d => lower(d.name) === first);
        if (!head) return [];
        let type = typeNameOf(head.type);
        for (let i = 1; i < names.length && type; i++) {
            const name = lower(names[i]);
            const field = fieldsOf(index, type).find(f => lower(f.name) === name);
            type = field ? typeNameOf(field.type) : '';
        }
        return type ? fieldsOf(index, type) : [];
    }

    function procParams(index, id) {
        return list(index && index.decls)
            .filter(d => d && d.kind === 'parameter' && d.container === id && d.range && d.range.start)
            .sort((a, b) => (a.range.start.line - b.range.start.line) || (a.range.start.col - b.range.start.col));
    }

    function snippetField(name) {
        return '${' + String(name == null ? '' : name).replace(/[{}$\\]/g, '') + '}';
    }

    // snippetFor(builtin): functions with required parameters "Mid(${s}, ${start})"; subs with their required
    // parameters (all when none is required) "Locate ${row}, ${col}"; otherwise "".
    function snippetFor(b) {
        if (!b) return '';
        const sig = list(b.signatures)[0];
        const params = sig ? list(sig.params).filter(Boolean) : [];
        const required = params.filter(p => !p.optional);
        if (b.kind === 'function') return required.length ? b.name + '(' + required.map(p => snippetField(p.name)).join(', ') + ')' : '';
        if (b.kind === 'sub') {
            const used = required.length ? required : params;
            return used.length ? b.name + ' ' + used.map(p => snippetField(p.name)).join(', ') : '';
        }
        return '';
    }

    function procSnippet(index, decl) {
        const params = procParams(index, decl.id);
        if (!params.length) return '';
        const fields = params.map(p => snippetField(p.name)).join(', ');
        return decl.kind === 'function' ? decl.name + '(' + fields + ')' : decl.name + ' ' + fields;
    }

    // wordAt(text, at) -> {from, to, text} of the identifier around offset at (both ends count), or null.
    function wordAt(text, at) {
        WORD_RE.lastIndex = 0;
        let m;
        while ((m = WORD_RE.exec(text)) !== null) {
            const from = m.index;
            const to = from + m[0].length;
            if (at >= from && at <= to) return { from, to, text: m[0] };
            if (from > at) break;
        }
        return null;
    }

    // declByName(index, name, scope) -> a visible declaration, else a label of the enclosing procedure, or null.
    function declByName(index, name, scope) {
        if (!index || !name) return null;
        const key = lower(name);
        const visible = visibleDecls(index, scope).find(d => lower(d.name) === key);
        if (visible) return visible;
        const container = scope && typeof scope.container === 'number' ? scope.container : -1;
        return list(index.decls).find(d => d && d.kind === 'label' && d.container === container && lower(d.name) === key) || null;
    }

    function declText(decl) {
        const name = String((decl && decl.name) || '');
        const type = String((decl && decl.type) || '');
        switch (decl && decl.kind) {
            case 'sub': return 'Sub ' + name + (PROC_TYPE_RE.test(type) ? type.slice(3).trim() : '');
            case 'function': return 'Function ' + name + (PROC_TYPE_RE.test(type) ? type.slice(8).trim() : (type ? ' As ' + type : ''));
            case 'type': return 'Type ' + name;
            case 'label': return name + ':';
            case 'constant': return 'Const ' + name + (type ? ' As ' + type : '');
            default: return type ? name + ' As ' + type : name;
        }
    }

    function paramText(p) {
        if (!p) return '';
        const text = String(p.name == null ? '' : p.name) + (p.type ? ' As ' + p.type : '');
        if (!p.optional) return text;
        return '[' + text + (p.default !== undefined && p.default !== null && p.default !== '' ? ' = ' + p.default : '') + ']';
    }

    // ---- info blocks (hover and completion info; styled by the editor theme) ---------------------------------------------

    function node(tag, className, text) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (text !== undefined && text !== null && text !== '') el.textContent = String(text);
        return el;
    }

    function infoBox(signature, kind) {
        const box = node('div', 'wb-cm-info');
        const head = node('div', 'wb-cm-info-head');
        head.appendChild(node('span', 'wb-cm-info-sig', signature));
        head.appendChild(node('span', 'wb-cm-info-kind', kind));
        box.appendChild(head);
        return box;
    }

    function appendList(box, t, items) {
        if (!items.length) return;
        box.appendChild(node('div', 'wb-cm-info-label', t('wasbas.editor.parameters')));
        const ul = node('ul', 'wb-cm-info-params');
        items.forEach(text => ul.appendChild(node('li', '', text)));
        box.appendChild(ul);
    }

    function appendExample(box, t, example) {
        if (!example) return;
        box.appendChild(node('div', 'wb-cm-info-label', t('wasbas.editor.example')));
        box.appendChild(node('pre', 'wb-cm-info-example', example));
    }

    function builtinInfo(t, b) {
        const sigs = list(b.signatures).filter(Boolean);
        const first = sigs[0] || null;
        const box = infoBox(first && first.label ? first.label : b.name, t('wasbas.editor.kind_builtin'));
        sigs.slice(1).forEach(s => {
            if (s.label) box.appendChild(node('div', 'wb-cm-info-sig', s.label));
        });
        if (b.doc) box.appendChild(node('div', 'wb-cm-info-doc', b.doc));
        appendList(box, t, (first ? list(first.params) : []).filter(Boolean).map(paramText));
        if (first && first.returns) box.appendChild(node('div', 'wb-cm-info-returns', t('wasbas.editor.returns', { type: first.returns })));
        appendExample(box, t, b.example);
        return box;
    }

    function declInfo(t, decl, index) {
        const box = infoBox(declText(decl), kindLabel(t, decl.kind));
        if (decl.doc) box.appendChild(node('div', 'wb-cm-info-doc', decl.doc));
        if (decl.kind === 'sub' || decl.kind === 'function') {
            appendList(box, t, procParams(index, decl.id).map(p => p.name + (p.type ? ' As ' + p.type : '')));
            const result = decl.kind === 'function' ? RESULT_TYPE_RE.exec(String(decl.type || '')) : null;
            if (result) box.appendChild(node('div', 'wb-cm-info-returns', t('wasbas.editor.returns', { type: result[1] })));
        }
        return box;
    }

    function topicInfo(t, topic) {
        const box = infoBox(topic.title || topic.id || '', t('wasbas.editor.kind_keyword'));
        if (topic.body) box.appendChild(node('div', 'wb-cm-info-doc', topic.body));
        appendExample(box, t, topic.example);
        return box;
    }

    // ---- checker -----------------------------------------------------------------------------------------------------

    // createChecker(cm, o) -> {extensions, docChanged, pathChanged, checkNow, goToDefinition, format, dispose}.
    // o: {t, api, reference, getFiles, onDiagnostics, getView, getPath, isReadonly, setStatus, flash}.
    function createChecker(cm, o) {
        const ref = derive(o.reference);
        let timer = 0;
        let seq = 0;
        let docGen = 0;
        let inflight = null;
        let controller = null;
        let disposed = false;
        let lastIndex = null;
        let indexGen = -1;
        let indexPath = null;
        let lastDiagnostics = [];
        let staticOptions = null;

        function isFresh() {
            return !!lastIndex && indexGen === docGen && indexPath === o.getPath();
        }

        function scopeAt(state, pos) {
            const line = state.doc.lineAt(pos);
            const path = o.getPath();
            const proc = enclosingProc(n => state.doc.line(n).text, line.number);
            return { container: containerOf(lastIndex, proc, path), path, line: line.number, col: pos - line.from + 1, fresh: isFresh() };
        }

        function mergeOptions(first, second) {
            const seen = new Set();
            return first.concat(second).filter(option => {
                const key = lower(option.label);
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            });
        }

        function staticList() {
            if (staticOptions) return staticOptions;
            const builtins = [];
            list(o.reference && o.reference.builtins).forEach(b => {
                if (!b || typeof b.name !== 'string') return;
                const base = {
                    label: b.name,
                    type: b.kind === 'const' ? 'constant' : b.kind === 'statement' ? 'keyword' : 'function',
                    detail: o.t('wasbas.editor.kind_builtin'),
                    info: () => builtinInfo(o.t, b)
                };
                const snippet = snippetFor(b);
                builtins.push(snippet ? cm.snippetCompletion(snippet, base) : base);
                list(b.aliases).forEach(alias => {
                    if (WORD_VALID_RE.test(String(alias))) builtins.push(Object.assign({}, base, { label: String(alias), boost: -1 }));
                });
            });
            const types = [];
            ref.types.forEach(name => types.push({ label: name, type: 'type', detail: o.t('wasbas.editor.kind_type') }));
            const keywords = [];
            ref.keywords.forEach((name, key) => {
                const topic = ref.topics.get(key);
                const option = { label: name, type: 'keyword', detail: o.t('wasbas.editor.kind_keyword') };
                if (topic) option.info = () => topicInfo(o.t, topic);
                keywords.push(option);
            });
            staticOptions = mergeOptions(mergeOptions(builtins, types), keywords);
            return staticOptions;
        }

        function declOption(decl, index) {
            const option = { label: decl.name, type: DECL_ICONS[decl.kind] || 'variable', detail: kindLabel(o.t, decl.kind), info: () => declInfo(o.t, decl, index), boost: 1 };
            const snippet = decl.kind === 'sub' || decl.kind === 'function' ? procSnippet(index, decl) : '';
            return snippet ? cm.snippetCompletion(snippet, option) : option;
        }

        function typeOptions(index) {
            const user = index ? list(index.decls).filter(d => d && d.kind === 'type' && d.container === -1).map(d => declOption(d, index)) : [];
            const builtin = [];
            ref.types.forEach(name => builtin.push({ label: name, type: 'type', detail: o.t('wasbas.editor.kind_type') }));
            return mergeOptions(user, builtin);
        }

        function complete(context) {
            const state = context.state;
            const pos = context.pos;
            if (QUIET_NODES.has(cm.syntaxTree(state).resolveInner(pos, -1).name)) return null;
            const line = state.doc.lineAt(pos);
            const before = line.text.slice(0, pos - line.from);
            const index = lastIndex;
            const member = memberChain(before);
            if (member) {
                if (!index) return null;
                const fields = chainFields(index, member.names, visibleDecls(index, scopeAt(state, pos)));
                if (!fields.length) return null;
                return { from: line.from + member.from, options: fields.map(f => declOption(f, index)), validFor: WORD_VALID_RE };
            }
            const word = context.matchBefore(WORD_BEFORE_RE);
            if (!word && !context.explicit) return null;
            const from = word ? word.from : pos;
            const prefix = before.slice(0, from - line.from);
            if (NUMBER_TAIL_RE.test(prefix)) return null;
            const scope = scopeAt(state, pos);
            let options;
            if (GOTO_RE.test(prefix)) {
                options = index ? list(index.decls).filter(d => d && d.kind === 'label' && d.container === scope.container).map(d => declOption(d, index)) : [];
            } else if (AS_RE.test(prefix)) {
                options = typeOptions(index);
            } else {
                options = mergeOptions(index ? visibleDecls(index, scope).map(d => declOption(d, index)) : [], staticList());
            }
            return options.length ? { from, options, validFor: WORD_VALID_RE } : null;
        }

        // findDecl: a fresh index answers by position; otherwise (or when that finds nothing) the word under the
        // cursor is looked up as a member or by name.
        function findDecl(state, pos) {
            const index = lastIndex;
            if (!index) return null;
            const scope = scopeAt(state, pos);
            if (scope.fresh) {
                const hit = declAt(index, scope.path, scope.line, scope.col, true);
                if (hit) return hit;
            }
            const line = state.doc.lineAt(pos);
            const word = wordAt(line.text, pos - line.from);
            if (!word) return null;
            const member = memberChain(line.text.slice(0, word.from));
            if (member && member.partial === '') {
                const key = lower(word.text);
                return chainFields(index, member.names, visibleDecls(index, scope)).find(f => lower(f.name) === key) || null;
            }
            return declByName(index, word.text, scope);
        }

        function describe(state, pos, word, line) {
            const decl = findDecl(state, pos);
            if (decl) return declInfo(o.t, decl, lastIndex);
            const key = lower(word.text);
            const builtin = ref.builtins.get(key);
            const blockEnd = key === 'end' && END_BLOCK_RE.test(line.text.slice(word.to));
            if (builtin && !blockEnd) return builtinInfo(o.t, builtin);
            const topic = ref.topics.get(key);
            if (topic) return topicInfo(o.t, topic);
            if (ref.keywords.has(key)) return infoBox(ref.keywords.get(key), o.t('wasbas.editor.kind_keyword'));
            if (ref.types.has(key)) return infoBox(ref.types.get(key), o.t('wasbas.editor.kind_type'));
            return null;
        }

        function hover(view, pos, side) {
            const state = view.state;
            if (QUIET_NODES.has(cm.syntaxTree(state).resolveInner(pos, side).name)) return null;
            const line = state.doc.lineAt(pos);
            const word = wordAt(line.text, pos - line.from);
            if (!word) return null;
            const dom = describe(state, pos, word, line);
            if (!dom) return null;
            return { pos: line.from + word.from, end: line.from + word.to, above: true, create: () => ({ dom }) };
        }

        // buildRequest: the project files with the editor text for the current path; only path and text are sent
        // (the server rejects unknown fields).
        function buildRequest(view) {
            const given = o.getFiles() || {};
            const path = o.getPath();
            const text = view.state.doc.toString();
            const files = [];
            let seen = false;
            for (const f of list(given.files)) {
                if (!f || typeof f.path !== 'string') continue;
                if (f.path === path) {
                    files.push({ path, text });
                    seen = true;
                } else {
                    files.push({ path: f.path, text: String(f.text == null ? '' : f.text) });
                }
            }
            if (!seen && /\.bas$/i.test(path)) files.push({ path, text });
            if (!files.length) return null;
            const request = { files };
            if (typeof given.entry === 'string' && given.entry) request.entry = given.entry;
            return request;
        }

        function applyLint() {
            const view = o.getView();
            if (disposed || !view) return;
            const items = lintItems(view.state.doc, lastDiagnostics, o.getPath(), d => diagMessage(o.t, d));
            view.dispatch(cm.setDiagnostics(view.state, items));
        }

        function apply(body, gen, path) {
            const diagnostics = body && Array.isArray(body.diagnostics) ? body.diagnostics : [];
            lastDiagnostics = diagnostics;
            const index = body && body.index;
            if (index && Array.isArray(index.decls) && Array.isArray(index.refs)) {
                lastIndex = index;
                indexGen = gen;
                indexPath = path;
            }
            applyLint();
            o.setStatus({ count: diagnostics.length });
            o.onDiagnostics(diagnostics);
        }

        function run() {
            clearTimeout(timer);
            timer = 0;
            const view = o.getView();
            if (disposed || !view) return Promise.resolve();
            const request = buildRequest(view);
            if (!request) return Promise.resolve();
            const id = ++seq;
            const gen = docGen;
            const path = o.getPath();
            if (controller) controller.abort();
            const ctl = typeof AbortController === 'function' ? new AbortController() : null;
            controller = ctl;
            o.setStatus({ checking: true });
            const options = { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(request) };
            if (ctl) options.signal = ctl.signal;
            const job = { gen, path, promise: null };
            job.promise = Promise.resolve()
                .then(() => o.api('/api/wasbas/check', options))
                .then(body => {
                    if (!disposed && id === seq && gen === docGen && path === o.getPath()) apply(body, gen, path);
                }, () => {
                    // Network errors, aborts and 4xx answers keep the previous marks.
                })
                .then(() => {
                    if (inflight === job) inflight = null;
                    if (id !== seq || disposed) return;
                    controller = null;
                    o.setStatus({ checking: false });
                });
            inflight = job;
            return job.promise;
        }

        function schedule(delay) {
            if (disposed) return;
            clearTimeout(timer);
            timer = setTimeout(run, delay);
        }

        function docChanged() {
            docGen++;
            schedule(CHECK_DELAY_MS);
        }

        function pathChanged() {
            docGen++;
            applyLint();
            schedule(0);
        }

        // checkNow -> Promise that settles when a check of the current text has finished (reusing one in flight).
        function checkNow() {
            if (disposed) return Promise.resolve();
            if (inflight && inflight.gen === docGen && inflight.path === o.getPath() && !timer) return inflight.promise;
            return run();
        }

        function goToDefinition() {
            if (disposed || !o.getView()) return Promise.resolve(false);
            const gen = docGen;
            const ready = isFresh() ? Promise.resolve() : checkNow();
            return ready.then(() => {
                const view = o.getView();
                if (disposed || !view || docGen !== gen) return false;
                const decl = findDecl(view.state, view.state.selection.main.head);
                if (!decl || decl.file !== o.getPath() || !decl.range || !decl.range.start) {
                    o.flash(o.t('wasbas.editor.no_definition'));
                    return false;
                }
                const doc = view.state.doc;
                const from = toOffset(doc, decl.range.start.line, decl.range.start.col);
                const end = decl.range.end || decl.range.start;
                const to = Math.max(from, toOffset(doc, end.line, end.col));
                view.dispatch({ selection: { anchor: from, head: to }, effects: cm.EditorView.scrollIntoView(from, { y: 'center' }) });
                view.focus();
                return true;
            });
        }

        // format -> Promise<boolean>: true when the server formatted the text (the document changes only if
        // ok && changed). The caret keeps its line and its distance from the first non-blank character.
        function format() {
            const view = o.getView();
            if (disposed || !view || o.isReadonly()) return Promise.resolve(false);
            const path = o.getPath();
            const text = view.state.doc.toString();
            const gen = docGen;
            const request = { text };
            if (path) request.path = path;
            return Promise.resolve()
                .then(() => o.api('/api/wasbas/format', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(request) }))
                .then(body => {
                    const current = o.getView();
                    if (disposed || !current || docGen !== gen || o.getPath() !== path || current.state.doc.toString() !== text) return false;
                    if (!body || body.ok !== true) {
                        o.flash(o.t('wasbas.editor.format_failed'));
                        return false;
                    }
                    if (body.changed === true && typeof body.text === 'string' && body.text !== text) {
                        const head = current.state.selection.main.head;
                        const oldLine = current.state.doc.lineAt(head);
                        const oldIndent = /^[ \t]*/.exec(oldLine.text)[0].length;
                        const inCode = Math.max(0, head - oldLine.from - oldIndent);
                        const lines = body.text.split(/\r\n?|\n/);
                        const number = Math.min(oldLine.number, lines.length);
                        let lineFrom = 0;
                        for (let i = 0; i < number - 1; i++) lineFrom += lines[i].length + 1;
                        const lineText = lines[number - 1];
                        const caret = Math.min(lineFrom + /^[ \t]*/.exec(lineText)[0].length + inCode, lineFrom + lineText.length);
                        current.dispatch({
                            changes: { from: 0, to: current.state.doc.length, insert: body.text },
                            selection: { anchor: caret },
                            scrollIntoView: true,
                            userEvent: 'input.format'
                        });
                    }
                    o.flash(o.t('wasbas.editor.formatted'));
                    return true;
                }, () => false);
        }

        function extensions() {
            return [
                cm.autocompletion({ override: [complete], activateOnTypingDelay: 120, maxRenderedOptions: 80 }),
                cm.hoverTooltip(hover, { hoverTime: 350 })
            ];
        }

        function dispose() {
            disposed = true;
            seq++;
            clearTimeout(timer);
            timer = 0;
            if (controller) controller.abort();
            controller = null;
            inflight = null;
        }

        return { extensions, docChanged, pathChanged, checkNow, goToDefinition, format, dispose };
    }

    IDE.reference = reference;
    IDE.createChecker = createChecker;
    IDE.checkInternal = {
        derive, toOffset, toLineCol, kindLabel, diagMessage, lintItems, rangeHas, declAt, enclosingProc, containerOf,
        visibleDecls, typeNameOf, fieldsOf, memberChain, chainFields, snippetFor, procSnippet, wordAt, declByName,
        declText, paramText
    };
})();
```

- [ ] **Step 4: Run the unit test and confirm it passes**

```bash
node scripts/wasbas/test-editor-unit.mjs
```

Expected: `wasbas editor unit: 21 checks OK`.

- [ ] **Step 5: Run the UI guards, including the literal i18n keys (D2 has landed by batch 3)**

```bash
go test ./ui -run '(?i)(wasbas|CodeMirrorBundle|LineBudget|HardcodedUIToasts|NoLiteralTranslationFallbacks|StaticI18nKeysExistInEnglishBundle|ShippedWebAssetsLoadNothingExternal)' -count=1
```

Expected: every test passes except the known foreign failure in Part 0 §11, `TestFrontend_StaticI18nKeysExistInEnglishBundle`. Its output may only name `svg-magic.js` keys. No line may name `wasbas-lang.js`, `wasbas-editor.js` or `wasbas-check.js`, or a `wasbas.editor.*` key. If a WasBas file or key appears, stop and report it; the D2 lang files must contain every key in §10.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): live check, lint, completion, hover, go-to-definition and format for the WasBas editor" -- ui/js/desktop/apps/wasbas/wasbas-check.js scripts/wasbas/test-editor-unit.mjs
```
