# Synth Studio Retro Speech — Plan 4: Model v5, Host and Arrange Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Speech tracks work in Arrange. Synth Studio loads and saves project version 5 with `track.speech` and `clip.speech`. A speech clip renders in the background through the speech Worker into a cached AudioBuffer. That buffer plays, exports to WAV and stems, and exports to MIDI. The lane and a clip bar let the user edit the clip's text and language.

**Architecture:**
- Task 0 first moves the demo songs out of `synth-studio-model.js` into `synth-studio-demo-songs.js`. That brings the model under the 1100-line budget and leaves room for Task 2.
- `synth-studio-model.js` gains v5 validation.
- `synth-studio-audio.js` treats a speech clip that has notes as one `audio` event. The buffer comes from a new `speechBuffer` resolver.
- The new `synth-studio-speech-host.js` (`SynthStudioSpeechHost`) owns the assets, the two render Workers, parsing and a keyed clip cache. The cache follows the SID host shape.
- `synth-studio.js` and `synth-studio-editor.js` wire the cache, the clip bar, the library items and the guards.

**Tech Stack:** Plain browser JavaScript (UMD and IIFE modules), Web Audio (AudioBuffer, OfflineAudioContext), classic Web Workers, WebAssembly, CSS, Node 20 test scripts (`node:assert`, `node:vm`), Go 1.x browser test (rod), PowerShell, GitNexus CLI.

**Binding inputs:** plan 0 (`plans/2026-12-10-synth-studio-retro-speech-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## Prerequisites (check before Task 0)

- Plans 1, 2 and 3 are landed. These files exist and are committed:
  - `ui/js/desktop/apps/synth-studio-speech-{abi,lexicon,text,chips,ti99,pitch,score}.js` and `synth-studio-speech-worker.js`;
  - `ui/js/vendor/speech/speech.wasm`, `ui/js/vendor/speech/roms/sp0256a-al2.bin`, `ui/js/vendor/speech/cmudict.bin`, `ui/js/vendor/speech/de-rules.json`, `ui/js/vendor/speech/ti99-phones.json`;
  - `scripts/test-synth-studio-speech.mjs`, with sections `p1Engine`, `p2Text` and `p3Score`, and a `main()` that ends with `console.log('synth-studio-speech: all checks passed')`;
  - `package.json` `test:synth-studio`, which ends with `&& node scripts/test-synth-studio-speech.mjs`.
- Check them with one command:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; 'abi','lexicon','text','chips','ti99','pitch','score','worker' | ForEach-Object { Test-Path "ui\js\desktop\apps\synth-studio-speech-$_.js" }; Test-Path ui\js\vendor\speech\speech.wasm, ui\js\vendor\speech\roms\sp0256a-al2.bin, ui\js\vendor\speech\cmudict.bin, scripts\test-synth-studio-speech.mjs; Select-String -Path package.json -SimpleMatch -Pattern 'test-synth-studio-speech.mjs' | Measure-Object | Select-Object -ExpandProperty Count
```

Expected: twelve `True` lines, then `1`. If anything is `False` or `0`, stop and report.

## Conventions used by every task

- **Roster.** maker-agent edits files and commits. test-agent runs the test commands; it cannot edit. reader-agent does the one combined review after Task 9.
- **Scratch.** Scripts go in `C:\disposable\speech\` (plan 4 scripts in `C:\disposable\speech\p4\`), written with a file-write tool and never with heredocs. Patch files are written by Node, never by a PowerShell `>` redirect.
- **No backslash-u escapes.** Never write a backslash followed by `u` in JS or Go. Use `String.fromCharCode` / `String.fromCodePoint` in JS and `\x5c` in Go. This plan contains none. Two existing backslash-u escapes stay untouched: `synth-studio-model.js:225` and `synth-studio-export.js:36`. The audio label at `synth-studio-editor.js:9` also stays untouched.
- **Shared-file check.** Before editing an existing file, run `git diff --quiet -- <file>; $LASTEXITCODE`.
  - `0`: the file is clean. Edit it, then stage it with `git add -- <file>`.
  - `1`: the file carries edits from other sessions. Edit it, then stage only your own hunks:
    - `node C:\disposable\speech\keep-hunk.mjs <file> "<marker>" C:\disposable\speech\own.patch`
    - `git apply --cached C:\disposable\speech\own.patch`
    - then read `git diff --cached -- <file>`. If any staged `+` or `-` line is not from this task, run `git restore --staged -- <file>`, then stop and report. The script's "mixed" count also counts your own replaced `-` lines and your own unmarked lines in a marked hunk. That is fine.
- **Markers:**

  | Files | Marker |
  |---|---|
  | `ui/js/desktop/core/module-loader.js` | `synth-studio-speech` |
  | `ui/lang/desktop/*.json` | `synthStudio\.(rs_\|mode_speech\|shortcuts_)` |
  | `ui/js/desktop/apps/synth-studio.js` (new in plan 4) | `speech\|Speech\|instLabel\|noSynth\|rs-cliptext\|spRelease` |
  | every other file | `speech\|Speech` |

  Task 0 is the exception: it stages every shared file with the marker `demo-songs|DemoSongs|demoSongs|DEMO_SONGS`.

- **`scripts/test-synth-studio-speech.mjs`.** Run `git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE` before each edit. If it prints `1`, stop and report.
- **GitNexus impact.** Before editing an existing function, run `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "<symbol>" --direction upstream --repo .`.
  - The index is stale. Generic names can resolve to another file.
  - If the result is UNKNOWN, empty or in the wrong file, confirm with the given `Select-String` command.
  - If the risk is HIGH or CRITICAL, write the risk, the caller count and the processes into your task report, then go on. Every change here is additive, and Step 4 runs the callers' tests.
- **Commits.**
  - One commit per task.
  - Never use `git add -A`, `git add .` or `git commit -a`.
  - Run `git diff --cached --name-only` right before `git commit`. It must list exactly the task's files, because other sessions commit in the same checkout.
- **Go.** Every Go command sets `$env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build';`.
- **Browser test.** Only the controller runs it. Subagents never do.

## File map

| File | Action | Task | What |
|---|---|---|---|
| `C:\disposable\speech\p4\demo-golden.mjs`, `split-demo.mjs`, `apply-demo-edits.mjs`, `demo-free-ids.cjs` | Create (scratch) | 0 | Golden check, block mover, loader and test edits, free-identifier walk |
| `ui/js/desktop/apps/synth-studio-demo-songs.js` | Create | 0 | `SynthStudioDemoSongs`: the demo songs and templates moved out of the model (350 lines) |
| `ui/js/desktop/apps/synth-studio-model.js` | Modify | 0 | L751–L1078 become `demoSongs()`, `demo()`, `template()`; 1106 to 793 lines; export line :1105 to :792 |
| `ui/js/desktop/core/module-loader.js` | Modify | 0 | :437 the demo songs script after the model |
| `scripts/test-synth-studio-registration.mjs` | Modify | 0 | :38 the same script in the expected list |
| `scripts/test-synth-studio-model.js` | Modify | 0 | After :33: load the demo songs into the same realm, check `E_DEMO_SONGS` |
| `ui/desktop_synth_studio_browser_test.go` | Modify | 0 | :23 the same script in the page list |
| `ui/desktop_synth_studio_audio_browser_test.go` | Modify | 0 | :44 a script tag after the model |
| `C:\disposable\speech\keep-hunk.mjs` | Create if missing (scratch) | 0, 1 | Plan 0 §5 hunk filter |
| `C:\disposable\speech\p4\merge-i18n.mjs` | Create (scratch) | 1 | Inserts and stages the 18 `synthStudio.rs_*` keys |
| `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` | Modify | 1 | 18 keys after the last `synthStudio.*` line (en :14667) |
| `scripts/test-synth-studio-speech.mjs` | Modify | 1–8 | Section `p4Arrange` above `async function main()` |
| `ui/js/desktop/apps/synth-studio-model.js` | Modify | 2 | v5: `SPEECH_*`, `isSpeechTrack`, `track.speech`, `clip.speech` (about 870 lines afterwards) |
| `ui/js/desktop/apps/synth-studio-audio.js` | Modify | 3 | Copy the `speech` fields, add the speech audio events and the `speechBuffer` option |
| `ui/js/desktop/apps/synth-studio-export.js` | Modify | 3 | Stems pass `speechBuffer` |
| `ui/js/desktop/apps/synth-studio-midi.js` | Modify | 4 | `approximateGM('speech')` is 54 |
| `ui/js/desktop/apps/synth-studio-speech-host.js` | Create | 5 | `SynthStudioSpeechHost` (plan 0 4h, plan 4 part) |
| `ui/js/desktop/apps/synth-studio-editor.js` | Modify | 6 | `ss-clip-speech` lane clips, clip bar host, move guard |
| `ui/css/desktop-app-synth-studio-speech.css` | Create | 7 | Section `/* ---- plan 4: Arrange ---- */` |
| `ui/js/desktop/core/module-loader.js` | Modify | 7 | :436 stylesheet, :437 the eight speech scripts (at the end of the line; Task 0 edited its middle) |
| `scripts/test-synth-studio-registration.mjs` | Modify | 7 | Expect the stylesheet and the eight scripts |
| `scripts/test-synth-studio-sid.mjs` | Modify | 7 | :1401–1404 loader assertion tolerates the speech scripts |
| `ui/js/desktop/apps/synth-studio.js` | Modify | 8 | Arrange wiring (clips, clip bar, library, inspector, guards) |
| `ui/desktop_synth_studio_browser_test.go` | Modify | 9 | :22 CSS, :23 scripts (end of the list; Task 0 edited its middle), :80 count 252, `// ---- SPEECH ----` block after :879 |

---

### Task 0: Split the demo songs out of the model

**Why.** `synth-studio-model.js` has 1106 lines. That is over the 1100-line budget, so `TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget` is red, and Task 2 would add about 75 more lines. The demo songs are 328 lines of data (model L751–L1078: `demoPhrases`, `span`, `arrangement`, `demo`, `TEMPLATES`, `template`) and nothing else in the model uses them. This task moves them out without changing behaviour. A golden check proves it: the JSON of `demo()` and of every template, with all `id` keys removed, must be identical before and after.

**Free identifiers.** The moved block uses ten bindings of the model without declaring them: `BAR`, `create`, `addTrack`, `validate`, `cloneClip`, `insertSpec`, `patternById`, `randomId`, `instrumentFor` and `makePattern`. It uses nothing else except the globals `Array` and `Math`. This was found by walking the whole block (Step 3c repeats the walk on the new file). `instrumentFor` and `makePattern` are not exported by the model, so the model passes a bindings object instead of its public API. `randomId` travels under the name `newID`, as in the public API. `presetFor`, `number`, `clone`, `root` and the validators are not used by the block.

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-demo-songs.js` (350 lines).
- Create (scratch, `C:\disposable\speech\p4\`): `demo-golden.mjs`, `split-demo.mjs`, `apply-demo-edits.mjs`, `demo-free-ids.cjs`. Also `C:\disposable\speech\keep-hunk.mjs`, only if it is missing.
- Modify: `ui/js/desktop/apps/synth-studio-model.js`. L751–L1078 (328 lines) become 15 lines, so the file goes from 1106 to 793 lines and the export line moves from :1105 to :792. Every anchor above :751 keeps its number.
- Modify: `ui/js/desktop/core/module-loader.js` :437 (middle of the line).
- Modify: `ui/desktop_synth_studio_browser_test.go` :23 and `ui/desktop_synth_studio_audio_browser_test.go` :44.
- Modify: `scripts/test-synth-studio-registration.mjs` :38 and `scripts/test-synth-studio-model.js` after :33.
- Test: the golden check, `scripts/test-synth-studio-model.js`, `scripts/test-synth-studio-registration.mjs`, `scripts/test-synth-studio-recording.mjs`, `npm run test:synth-studio` and the line budget test.

**Marker for the shared-file protocol in this task (every shared file):** `demo-songs|DemoSongs|demoSongs|DEMO_SONGS`.

- [ ] **Step 1: Write the failing tests**

1a. Shared-file check. Note which files print `1` for Step 5:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($f in 'ui/js/desktop/apps/synth-studio-model.js','ui/js/desktop/core/module-loader.js','scripts/test-synth-studio-model.js','scripts/test-synth-studio-registration.mjs','ui/desktop_synth_studio_browser_test.go','ui/desktop_synth_studio_audio_browser_test.go') { git diff --quiet -- $f; "$f $LASTEXITCODE" }
```

Expected: six lines. `0` means clean.

1b. Write the four scratch scripts and, if it is missing, the hunk filter. Create the folder first:

```powershell
New-Item -ItemType Directory -Force C:\disposable\speech\p4 | Out-Null
```

Write `C:\disposable\speech\p4\demo-golden.mjs` with exactly this content:

```js
// SPDX-License-Identifier: MIT
// Golden check for plan 4 Task 0: the demo song and the templates must not change when they move out of the model.
//   node demo-golden.mjs <out.json> [<expected.json>]
// Writes the JSON of demo() and of every template with each `id` key removed (ids are random), prints its SHA-256,
// and, with <expected.json>, fails when the two files differ.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';

const ROOT = process.env.AURAGO_ROOT || 'C:/Users/Andi/Documents/repo/AuraGo';
const [out, expected] = process.argv.slice(2);
if (!out) { console.error('usage: node demo-golden.mjs <out.json> [<expected.json>]'); process.exit(2); }

// The same preset stub as scripts/test-synth-studio-model.js, so named instruments resolve the same way.
const categories = ['drums', 'bass', 'leads', 'pads', 'keys'];
const named = { drums: [], bass: ['bass-sub'], leads: ['lead-supersaw'], pads: ['pad-warm'], keys: ['key-electric-piano'] };
const presets = categories.flatMap((category, index) => [
  { id: ['drum', 'bass', 'lead', 'pad', 'key'][index] + '-one', category },
  { id: ['drum', 'bass', 'lead', 'pad', 'key'][index] + '-two', category },
  ...named[category].map((id) => ({ id, category }))
]);
const gm = Array.from({ length: 128 }, (_, program) => ({ id: 'gm-' + program, category: 'gm', program }));
const byId = new Map([...presets, ...gm, { id: 'drums-kit', category: 'drums' }, { id: 'gm-drums', category: 'gm' }].map((item) => [item.id, item]));
const runtime = { console, crypto: globalThis.crypto, performance: globalThis.performance };
runtime.globalThis = runtime;
runtime.window = runtime;
runtime.SynthStudioPresets = { presets, gm, get: (id) => byId.get(id) };

function load(rel) {
  const module = { exports: {} };
  const file = path.join(ROOT, rel);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { module, exports: module.exports, globalThis: runtime, window: runtime, console }, { filename: file });
  return module.exports;
}

const Model = load('ui/js/desktop/apps/synth-studio-model.js');
const songsFile = 'ui/js/desktop/apps/synth-studio-demo-songs.js';
const split = fs.existsSync(path.join(ROOT, songsFile));
if (split) runtime.SynthStudioDemoSongs = load(songsFile);

const stripIds = (v) => Array.isArray(v) ? v.map(stripIds)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'id').map(([k, x]) => [k, stripIds(x)]))
  : v;
const golden = { demo: stripIds(Model.demo()) };
for (const style of ['electronic', 'chill', 'retro', 'no-such-style']) golden['template:' + style] = stripIds(Model.template(style));
golden['template:named'] = stripIds(Model.template('chill', 'My Song'));

const text = JSON.stringify(golden, null, 1);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, text);
const sha = crypto.createHash('sha256').update(text).digest('hex');
const tracks = golden.demo.tracks.map((t) => t.clips.length).join('/');
console.log((split ? 'split model' : 'single-file model') + ': ' + text.length + ' bytes, sha256 ' + sha + ', demo clips per track ' + tracks);
if (expected) {
  const want = fs.readFileSync(expected, 'utf8');
  if (want !== text) { console.error('GOLDEN MISMATCH against ' + expected); process.exit(1); }
  console.log('golden match against ' + expected);
}
```

Write `C:\disposable\speech\p4\split-demo.mjs` with exactly this content:

```js
// SPDX-License-Identifier: MIT
// Plan 4 Task 0: replaces the demo-song block of synth-studio-model.js with the thin demo()/template() calls.
//   node split-demo.mjs
// Safety: the block is removed only when it equals, line for line, the code inside createDemoSongs() of
// synth-studio-demo-songs.js (that file indented by four more spaces). The model's line endings are kept.
import fs from 'node:fs';

const ROOT = process.env.AURAGO_ROOT || 'C:/Users/Andi/Documents/repo/AuraGo';
const modelPath = ROOT + '/ui/js/desktop/apps/synth-studio-model.js';
const songsPath = ROOT + '/ui/js/desktop/apps/synth-studio-demo-songs.js';
const fail = (message) => { console.error('split-demo: ' + message); process.exit(1); };

const START = '    // Composed showcase phrases: four-bar progressions in A minor at 112 BPM';
const END = '    function history(initial, limit = 100) {';
const raw = fs.readFileSync(modelPath, 'utf8');
const eol = raw.includes('\r\n') ? '\r\n' : '\n';
const lines = raw.split(eol);
const a = lines.indexOf(START), b = lines.indexOf(END);
if (a < 0) fail('start marker not found (already split?)');
if (b < 0 || b <= a) fail('end marker not found');
if (lines.indexOf(START, a + 1) >= 0 || lines.indexOf(END, b + 1) >= 0) fail('a marker is not unique');
if (lines[b - 1] !== '') fail('expected a blank line before history()');
const block = lines.slice(a, b - 1);
if (block[block.length - 1] !== '    }') fail('the block does not end with the template() function');
if (block.some((l) => l.includes(String.fromCharCode(92)))) fail('the block contains a backslash');

const songs = fs.readFileSync(songsPath, 'utf8').split(/\r?\n/);
const s0 = songs.indexOf('    ' + START);
const s1 = songs.indexOf('        return { demo, template };');
if (s0 < 0 || s1 < 0 || s1 <= s0 + 2) fail('the demo songs file has an unexpected shape');
const moved = songs.slice(s0, s1 - 1).map((l) => (l === '' ? l : l.startsWith('    ') ? l.slice(4) : '<<' + l));
if (moved.length !== block.length) fail('line count differs: model ' + block.length + ', songs file ' + moved.length);
for (let i = 0; i < block.length; i++) if (block[i] !== moved[i]) fail('line ' + (a + 1 + i) + ' of the model differs from the songs file');

const replacement = [
  '    // The showcase song and the three templates live in synth-studio-demo-songs.js, which the loaders list',
  '    // right after this file. The lookup happens at call time.',
  '    function demoSongs() {',
  '        const api = root.SynthStudioDemoSongs;',
  "        if (!api || typeof api.createDemoSongs !== 'function') throw error('E_DEMO_SONGS', 'The demo songs module (synth-studio-demo-songs.js) is not loaded.');",
  '        return api.createDemoSongs({ BAR, create, addTrack, validate, cloneClip, insertSpec, patternById, instrumentFor, makePattern, newID: randomId });',
  '    }',
  '',
  '    function demo() {',
  '        return demoSongs().demo();',
  '    }',
  '',
  '    function template(style, name) {',
  '        return demoSongs().template(style, name);',
  '    }'
];
const next = lines.slice(0, a).concat(replacement, lines.slice(b - 1));
fs.writeFileSync(modelPath, next.join(eol));
console.log('split-demo: moved ' + block.length + ' lines; the model now has ' + next.length + ' lines');
```

Write `C:\disposable\speech\p4\apply-demo-edits.mjs` with exactly this content. It holds the five loader and test edits; Step 3e lists them again as old and new text:

```js
// SPDX-License-Identifier: MIT
// Plan 4 Task 0: the loader and test edits for the demo songs file.
//   node apply-demo-edits.mjs tests     the two Node tests (Step 1)
//   node apply-demo-edits.mjs loaders   module-loader.js and the two Go browser tests (Step 3)
// Every `old` text must occur exactly once. `\n` in a text is the file's own line ending (the Node files use CRLF).
import fs from 'node:fs';

const ROOT = process.env.AURAGO_ROOT || 'C:/Users/Andi/Documents/repo/AuraGo';
const group = process.argv[2];
const MODEL_JS = "'/js/desktop/apps/synth-studio-model.js'";
const FX_JS = "'/js/desktop/apps/synth-studio-fx.js'";
const SONGS_JS = "'/js/desktop/apps/synth-studio-demo-songs.js'";

const EDITS = [
  { group: 'tests', file: 'scripts/test-synth-studio-model.js',
    old: "const Model = loadClassicModule('ui/js/desktop/apps/synth-studio-model.js');",
    next: [
      "const Model = loadClassicModule('ui/js/desktop/apps/synth-studio-model.js');",
      '// The demo songs live in their own file (plan 4 Task 0). The model looks them up on the same global at call time.',
      '{',
      "    const songs = loadClassicModule('ui/js/desktop/apps/synth-studio-demo-songs.js');",
      "    assert.equal(typeof songs.createDemoSongs, 'function', 'the demo songs module exports createDemoSongs');",
      "    assert.throws(() => Model.demo(), error => error && error.code === 'E_DEMO_SONGS', 'demo() reports a missing demo songs module');",
      "    assert.throws(() => Model.template('chill'), error => error && error.code === 'E_DEMO_SONGS', 'template() reports a missing demo songs module');",
      '    runtime.SynthStudioDemoSongs = songs;',
      '}'
    ].join('\n') },
  { group: 'tests', file: 'scripts/test-synth-studio-registration.mjs',
    old: MODEL_JS + ', ' + FX_JS,
    next: MODEL_JS + ', ' + SONGS_JS + ', ' + FX_JS },
  { group: 'loaders', file: 'ui/js/desktop/core/module-loader.js',
    old: MODEL_JS + ', ' + FX_JS,
    next: MODEL_JS + ', ' + SONGS_JS + ', ' + FX_JS },
  { group: 'loaders', file: 'ui/desktop_synth_studio_browser_test.go',
    old: '"/js/desktop/apps/synth-studio-model.js", "/js/desktop/apps/synth-studio-fx.js"',
    next: '"/js/desktop/apps/synth-studio-model.js", "/js/desktop/apps/synth-studio-demo-songs.js", "/js/desktop/apps/synth-studio-fx.js"' },
  { group: 'loaders', file: 'ui/desktop_synth_studio_audio_browser_test.go',
    old: '<script src="/js/desktop/apps/synth-studio-model.js"></script>',
    next: '<script src="/js/desktop/apps/synth-studio-model.js"></script>\n<script src="/js/desktop/apps/synth-studio-demo-songs.js"></script>' }
];

const todo = EDITS.filter((e) => e.group === group);
if (!todo.length) { console.error('usage: node apply-demo-edits.mjs tests|loaders'); process.exit(2); }
// Check everything first, write afterwards, so a failure leaves all files untouched.
const planned = todo.map((e) => {
  const raw = fs.readFileSync(ROOT + '/' + e.file, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const old = e.old.split('\n').join(eol), next = e.next.split('\n').join(eol);
  const count = raw.split(old).length - 1;
  if (count !== 1) { console.error(e.file + ': the old text occurs ' + count + ' times, expected 1'); process.exit(1); }
  return { file: e.file, text: raw.replace(old, () => next) };
});
for (const p of planned) { fs.writeFileSync(ROOT + '/' + p.file, p.text); console.log('edited ' + p.file); }
```

Write `C:\disposable\speech\p4\demo-free-ids.cjs` with exactly this content:

```js
// SPDX-License-Identifier: MIT
// Plan 4 Task 0: lists the identifiers createDemoSongs() uses without declaring them (it needs acorn from node_modules).
//   node demo-free-ids.cjs
// Expected: the globals Array, Math and undefined only. Every model binding must come from the destructuring line.
const fs = require('fs');
const acorn = require('C:/Users/Andi/Documents/repo/AuraGo/node_modules/acorn');
const ROOT = process.env.AURAGO_ROOT || 'C:/Users/Andi/Documents/repo/AuraGo';
const ast = acorn.parse(fs.readFileSync(ROOT + '/ui/js/desktop/apps/synth-studio-demo-songs.js', 'utf8'), { ecmaVersion: 2022 });
const used = new Set(), declared = new Set();
const declare = (p) => {
  if (!p) return;
  if (p.type === 'Identifier') declared.add(p.name);
  else if (p.type === 'ArrayPattern') p.elements.forEach(declare);
  else if (p.type === 'ObjectPattern') p.properties.forEach((x) => declare(x.value || x.argument));
  else if (p.type === 'AssignmentPattern') declare(p.left);
  else if (p.type === 'RestElement') declare(p.argument);
};
const walk = (n, parent, key) => {
  if (!n || typeof n.type !== 'string') return;
  if (n.type === 'Identifier') {
    const property = parent && ((parent.type === 'MemberExpression' && key === 'property' && !parent.computed)
      || (parent.type === 'Property' && key === 'key' && !parent.computed && !parent.shorthand));
    if (!property) used.add(n.name);
  }
  if (n.type === 'FunctionDeclaration' && n.id) declared.add(n.id.name);
  if (n.type === 'VariableDeclarator') declare(n.id);
  if (/Function/.test(n.type)) n.params.forEach(declare);
  for (const k of Object.keys(n)) {
    const v = n[k];
    if (Array.isArray(v)) v.forEach((c) => walk(c, n, k)); else if (v && typeof v.type === 'string') walk(v, n, k);
  }
};
walk(ast);
// The UMD header and the exports are not part of the check.
for (const name of ['root', 'factory', 'api', 'module', 'globalThis', 'window', 'SynthStudioDemoSongs']) used.delete(name);
console.log('free: ' + [...used].filter((x) => !declared.has(x)).sort().join(' '));
```

Step 5 needs `C:\disposable\speech\keep-hunk.mjs` for every file that printed `1` in Step 1a. Check it now:

```powershell
Test-Path C:\disposable\speech\keep-hunk.mjs
```

If it prints `False`, write the file with exactly this content (plan 0 section 5; Task 1 Step 3a uses the same file):

```js
// keep-hunk.mjs <file> <marker-regex> <out.patch>: writes the hunks of `git diff -- <file>` whose changed lines match the marker.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const [file, marker, out] = process.argv.slice(2);
if (!file || !marker || !out) { console.error('usage: node keep-hunk.mjs <file> <marker-regex> <out.patch>'); process.exit(2); }
const re = new RegExp(marker);
const diff = execFileSync('git', ['-c', 'core.quotepath=off', 'diff', '--no-color', '-U3', '--', file], { encoding: 'utf8' });
const head = [], hunks = [];
let cur = null;
for (const line of diff.split('\n')) {
  if (line.startsWith('@@')) { cur = [line]; hunks.push(cur); }
  else if (cur) cur.push(line);
  else head.push(line);
}
const changed = (h) => h.slice(1).filter((l) => (l.startsWith('+') || l.startsWith('-')));
const keep = hunks.filter((h) => changed(h).some((l) => re.test(l)));
if (!keep.length) { console.error('no hunk matches ' + marker); process.exit(1); }
const mixed = keep.filter((h) => changed(h).some((l) => !re.test(l))).length;
writeFileSync(out, head.join('\n') + '\n' + keep.map((h) => h.join('\n').replace(/\n+$/, '')).join('\n') + '\n');
console.log('kept ' + keep.length + ' of ' + hunks.length + ' hunks; ' + mixed + ' kept hunks also change unmarked lines - read git diff --cached');
```

1c. Golden baseline. Run it before any product file changes:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p4\demo-golden.mjs C:\disposable\speech\p4\golden-before.json; $LASTEXITCODE
```

Expected: `single-file model: <bytes> bytes, sha256 <hex>, demo clips per track 8/8/6/8/8`, then `0`. On commit 206a8e90e the line reads `464777 bytes, sha256 b0ad53b33b173bacbffe10b644c0a1055e6826944c4724f3bc3ae6df163f89da`. Step 4 compares against the saved file, not against these numbers.

1d. Baseline of the model test:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-model.js; $LASTEXITCODE
```

Expected: `Synth Studio model/MIDI checks passed.`, then `0`. If it fails here, stop and report: the baseline is already red.

1e. Apply the two test edits (the registration test expects the new script, and the model test loads the demo songs file and checks the `E_DEMO_SONGS` error):

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p4\apply-demo-edits.mjs tests
```

Expected: `edited scripts/test-synth-studio-model.js` and `edited scripts/test-synth-studio-registration.mjs`. If a line says `the old text occurs 0 times`, stop and report: another session changed that line.

- [ ] **Step 2: Run them and see them fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-model.js; $LASTEXITCODE; node scripts/test-synth-studio-registration.mjs; $LASTEXITCODE
```

Expected: the first run prints `ENOENT: no such file or directory, open 'ui/js/desktop/apps/synth-studio-demo-songs.js'` and `1`. The second prints an `AssertionError` about the script list (the loader does not list the demo songs file yet) and `1`.

- [ ] **Step 3: Implement**

3a. Impact (before any edit). `demo` and `template` are generic names:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($s in 'demo','template') { node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact $s --direction upstream --repo . }
```

If a result is UNKNOWN, empty or resolves outside `synth-studio-model.js`, confirm the callers with a text search:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; (Select-String -Path ui\js\desktop\apps\synth-studio*.js -Pattern 'M\.(demo|template)\(' | Measure-Object).Count; (Select-String -Path scripts\test-synth-studio-model.js -Pattern 'Model\.(demo|template)\(' | Measure-Object).Count
```

Expected: `2` (`synth-studio.js` :1124 the header Demo button and :1292 the template buttons) and `5` (the model test, lines 236, 367, 377, 390, 395). The public API `SynthStudioModel.demo` and `SynthStudioModel.template` keeps its names, arguments and results, so the callers are unaffected. Write the reported risk into the task report and go on.

3b. Create `ui/js/desktop/apps/synth-studio-demo-songs.js` with exactly this content. The code from the comment `// Composed showcase phrases` to the end of `template()` is the model's block, indented by four more spaces. Step 3d checks that claim line by line before it deletes anything:

```js
// SPDX-License-Identifier: MIT
// Synth Studio demo songs: the showcase arrangement "Neon Sketch" and the three templates.
// Moved out of synth-studio-model.js (Retro Speech plan 4, Task 0) so the model stays below the line budget.
// createDemoSongs(M) receives the model bindings the songs are built from and returns { demo, template }.
// The model calls it at call time, so this file only has to be loaded before the first demo() or template() call;
// the loaders list it right after the model.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.SynthStudioDemoSongs = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    'use strict';

    function createDemoSongs(M) {
        const { BAR, create, addTrack, validate, cloneClip, insertSpec, patternById, instrumentFor, makePattern, newID: randomId } = M;

        // Composed showcase phrases: four-bar progressions in A minor at 112 BPM
        // (Am | F | C | G cycles, Dm-Em-F-E build on the dominant, an F-G-Em-Am
        // break and an F | G | Am | Am ending). Unlike the factory patterns, every
        // phrase follows the harmony bar by bar, so the demo is a song rather than
        // a one-bar loop. The phrases stay demo-local: the pattern library keeps
        // its concise factory vocabulary.
        function demoPhrases() {
            const phrase = (id, instrument, notes, barsCount = 4) => makePattern(id, `${id.charAt(0).toUpperCase()}${id.slice(1)}`.split('-').join(' '), 'demo', instrument, notes, BAR * barsCount);
            const d = 'drums-kit', chord = (base, pitches, velocity) => pitches.map((pitch, i) => [pitch, base, 1800, velocity[i]]);
            return [
                phrase('demo-drums-intro', d, [[42, 1440, 60, .2],
                    [42, 1920, 60, .2], [42, 2160, 60, .26], [42, 2400, 60, .2], [42, 2640, 60, .26], [42, 2880, 60, .2], [42, 3120, 60, .26], [42, 3360, 60, .22], [42, 3600, 60, .3],
                    [42, 3840, 60, .2], [42, 4080, 60, .26], [42, 4320, 60, .2], [42, 4560, 60, .26], [42, 4800, 60, .22], [42, 5040, 60, .26], [42, 5280, 60, .22], [42, 5520, 60, .3],
                    [36, 3840, 120, .55], [36, 4800, 120, .5],
                    [36, 5760, 120, .58], [38, 6240, 120, .4], [36, 6480, 120, .52],
                    [42, 5760, 60, .2], [42, 6000, 60, .24], [42, 6240, 60, .2], [42, 6480, 60, .24], [42, 6720, 60, .2], [42, 6960, 60, .24], [42, 7200, 60, .2], [46, 7440, 60, .32]]),
                phrase('demo-drums-verse', d, [
                    [36, 0, 120, .7], [36, 960, 120, .62], [38, 480, 120, .64], [38, 1440, 120, .66],
                    [42, 0, 60, .24], [42, 240, 60, .32], [42, 480, 60, .24], [42, 720, 60, .32], [42, 960, 60, .26], [42, 1200, 60, .32], [42, 1440, 60, .24], [42, 1680, 60, .32],
                    [36, 1920, 120, .7], [36, 2880, 120, .62], [38, 2400, 120, .64], [38, 3360, 120, .66], [38, 2160, 60, .14],
                    [42, 1920, 60, .24], [42, 2160, 60, .32], [42, 2400, 60, .24], [42, 2640, 60, .32], [42, 2880, 60, .26], [42, 3120, 60, .32], [42, 3360, 60, .24], [42, 3600, 60, .32],
                    [36, 3840, 120, .7], [36, 4560, 120, .5], [36, 4800, 120, .62], [38, 4320, 120, .64], [38, 5280, 120, .66],
                    [42, 3840, 60, .24], [42, 4080, 60, .32], [42, 4320, 60, .24], [42, 4560, 60, .32], [42, 4800, 60, .26], [42, 5040, 60, .32], [42, 5280, 60, .24], [42, 5520, 60, .32],
                    [36, 5760, 120, .72], [36, 6720, 120, .64], [38, 6000, 60, .14], [38, 6240, 120, .64], [38, 7200, 120, .56], [38, 7320, 60, .48], [38, 7440, 60, .54], [38, 7560, 60, .6],
                    [42, 5760, 60, .24], [42, 6000, 60, .32], [42, 6240, 60, .24], [42, 6480, 60, .32], [42, 6720, 60, .26], [42, 6960, 60, .32]]),
                phrase('demo-drums-build', d, [
                    [36, 0, 120, .72], [36, 960, 120, .64], [38, 480, 120, .68], [38, 1440, 120, .7],
                    [42, 0, 60, .26], [42, 240, 60, .34], [42, 480, 60, .26], [42, 720, 60, .34], [42, 960, 60, .28], [42, 1200, 60, .34], [42, 1440, 60, .26], [42, 1680, 60, .34],
                    [36, 1920, 120, .66], [36, 2400, 120, .58], [36, 2880, 120, .66], [36, 3360, 120, .6], [38, 2400, 120, .7], [38, 3360, 120, .72],
                    [42, 1920, 60, .26], [42, 2160, 60, .34], [42, 2400, 60, .26], [42, 2640, 60, .34], [42, 2880, 60, .28], [42, 3120, 60, .34], [42, 3360, 60, .26], [42, 3600, 60, .34],
                    [36, 3840, 120, .7], [36, 4320, 120, .62], [36, 4800, 120, .7], [36, 5280, 120, .64], [38, 4320, 120, .72], [38, 5280, 120, .74],
                    [42, 3840, 60, .24], [42, 4320, 60, .24], [42, 4800, 60, .24], [42, 5280, 60, .24],
                    [46, 4080, 60, .42], [46, 4560, 60, .42], [46, 5040, 60, .42], [46, 5520, 60, .42],
                    [36, 5760, 120, .72], [36, 6240, 120, .66], [36, 6720, 120, .72], [36, 7200, 120, .68], [38, 6240, 120, .74], [46, 5760, 60, .44],
                    [38, 6720, 100, .45], [38, 6840, 100, .5], [38, 6960, 100, .55], [38, 7080, 100, .6], [38, 7200, 100, .66], [38, 7320, 100, .72], [40, 7440, 100, .8], [40, 7560, 100, .88]]),
                phrase('demo-drums-chorus', d, [
                    [49, 0, 480, .6], [36, 0, 120, .8], [36, 480, 120, .72], [36, 960, 120, .76], [36, 1440, 120, .74], [38, 480, 120, .76], [38, 1440, 120, .78], [39, 480, 60, .32], [39, 1440, 60, .34],
                    [46, 240, 60, .46], [46, 720, 60, .46], [46, 1200, 60, .46], [46, 1680, 60, .46],
                    [36, 1920, 120, .76], [36, 2400, 120, .72], [36, 2880, 120, .76], [36, 3360, 120, .72], [38, 2400, 120, .76], [38, 3360, 120, .78], [38, 2160, 60, .16], [39, 2400, 60, .3],
                    [46, 2160, 60, .44], [46, 2640, 60, .44], [46, 3120, 60, .44], [46, 3600, 60, .44],
                    [42, 1920, 60, .2], [42, 2400, 60, .2], [42, 2880, 60, .2], [42, 3360, 60, .2],
                    [36, 3840, 120, .78], [36, 4320, 120, .72], [36, 4800, 120, .78], [36, 5280, 120, .74], [38, 4320, 120, .78], [38, 5280, 120, .8], [39, 5280, 60, .34],
                    [46, 4080, 60, .48], [46, 4560, 60, .48], [46, 5040, 60, .48],
                    [36, 5760, 120, .76], [36, 6240, 120, .72], [36, 6720, 120, .76], [36, 7200, 120, .74], [38, 6240, 120, .76], [38, 7200, 120, .7],
                    [43, 7320, 60, .5], [43, 7440, 60, .56], [38, 7560, 60, .64],
                    [46, 6000, 60, .46], [46, 6480, 60, .46], [46, 6960, 60, .46]]),
                phrase('demo-drums-break', d, [
                    [35, 0, 480, .5], ...Array.from({ length: 16 }, (_, i) => [42, i * 120, 50, i % 2 ? .16 : .12]),
                    [35, 1920, 480, .5], [38, 2880, 60, .12], ...Array.from({ length: 8 }, (_, i) => [42, 1920 + i * 240, 60, i % 2 ? .16 : .12]),
                    [36, 3840, 120, .48], [36, 4320, 120, .44], [36, 4800, 120, .48], [36, 5280, 120, .44], [39, 4320, 60, .36], [39, 5280, 60, .38],
                    ...Array.from({ length: 8 }, (_, i) => [42, 3840 + i * 240, 60, i % 2 ? .18 : .14]),
                    [36, 5760, 120, .55], [36, 6720, 120, .5],
                    [38, 6720, 100, .28], [38, 6840, 100, .34], [38, 6960, 100, .4], [38, 7080, 100, .46], [38, 7200, 100, .54], [38, 7320, 100, .62], [40, 7440, 100, .74], [40, 7560, 100, .88]]),
                phrase('demo-drums-final', d, [
                    [36, 0, 120, .8], [36, 480, 120, .72], [36, 960, 120, .78], [36, 1440, 120, .76], [38, 480, 120, .78], [38, 1440, 120, .8], [39, 1440, 60, .34],
                    [46, 240, 60, .48], [46, 720, 60, .48], [46, 1200, 60, .48], [42, 0, 60, .2], [42, 480, 60, .2], [42, 960, 60, .2],
                    [36, 1920, 120, .8], [36, 2400, 120, .72], [36, 2880, 120, .8], [36, 3360, 120, .76], [38, 2400, 120, .78], [38, 3360, 120, .8], [38, 2160, 60, .18], [39, 3360, 60, .34],
                    [46, 2160, 60, .48], [46, 2640, 60, .48], [46, 3120, 60, .48], [46, 3600, 60, .48],
                    [49, 3840, 480, .52], [36, 3840, 120, .8], [36, 4320, 120, .74], [36, 4800, 120, .8], [36, 5280, 120, .76], [38, 4320, 120, .8], [38, 5280, 120, .82], [39, 5280, 60, .36],
                    [46, 4080, 60, .5], [46, 4560, 60, .5], [46, 5040, 60, .5],
                    [36, 5760, 120, .8], [49, 5760, 480, .7], [35, 6720, 480, .5], [42, 6720, 60, .14]]),
                phrase('demo-bass-intro', 'bass-sub', [[45, 0, 1800, .45], [45, 1920, 1800, .48], [45, 3840, 1800, .5], [43, 5760, 1440, .52], [45, 7200, 480, .5]]),
                phrase('demo-bass-verse', 'bass-sub', [
                    [45, 0, 360, .68], [45, 720, 240, .52], [57, 1200, 240, .56], [45, 1440, 240, .5], [40, 1680, 240, .46],
                    [41, 1920, 360, .66], [41, 2640, 240, .52], [53, 3120, 240, .55], [41, 3360, 240, .5], [43, 3600, 240, .48],
                    [36, 3840, 360, .68], [36, 4560, 240, .52], [48, 5040, 240, .56], [36, 5280, 240, .5], [38, 5520, 240, .46],
                    [43, 5760, 360, .7], [43, 6480, 240, .52], [55, 6960, 240, .58], [43, 7200, 240, .52], [44, 7440, 240, .48]]),
                phrase('demo-bass-build', 'bass-sub', [
                    [38, 0, 220, .56], [38, 240, 220, .44], [38, 480, 220, .56], [50, 720, 220, .6], [38, 960, 220, .58], [38, 1200, 220, .44], [38, 1440, 220, .6], [50, 1680, 220, .62],
                    [40, 1920, 220, .6], [40, 2160, 220, .48], [40, 2400, 220, .6], [52, 2640, 220, .64], [40, 2880, 220, .62], [40, 3120, 220, .48], [40, 3360, 220, .64], [52, 3600, 220, .66],
                    [41, 3840, 220, .64], [41, 4080, 220, .52], [41, 4320, 220, .64], [53, 4560, 220, .68], [41, 4800, 220, .66], [41, 5040, 220, .52], [41, 5280, 220, .68], [53, 5520, 220, .7],
                    [40, 5760, 220, .66], [40, 6000, 220, .52], [52, 6240, 220, .64], [40, 6480, 220, .7], [40, 6720, 220, .54], [40, 6960, 220, .72], [40, 7200, 220, .76], [40, 7440, 120, .74], [44, 7560, 120, .8]]),
                phrase('demo-bass-chorus', 'bass-sub', [
                    [45, 0, 220, .72], [45, 240, 220, .5], [57, 480, 220, .64], [45, 720, 220, .5], [45, 960, 220, .68], [45, 1200, 220, .5], [57, 1440, 220, .62], [57, 1680, 220, .55],
                    [41, 1920, 220, .7], [41, 2160, 220, .5], [53, 2400, 220, .62], [41, 2640, 220, .5], [41, 2880, 220, .68], [41, 3120, 220, .5], [53, 3360, 220, .6], [53, 3600, 220, .54],
                    [36, 3840, 220, .7], [36, 4080, 220, .5], [48, 4320, 220, .62], [36, 4560, 220, .5], [36, 4800, 220, .66], [36, 5040, 220, .5], [48, 5280, 220, .6], [48, 5520, 220, .55],
                    [43, 5760, 220, .72], [43, 6000, 220, .5], [55, 6240, 220, .64], [43, 6480, 220, .5], [43, 6720, 220, .68], [43, 6960, 220, .52],
                    [55, 7200, 120, .58], [44, 7320, 120, .6], [45, 7440, 120, .68]]),
                phrase('demo-bass-break', 'bass-sub', [
                    [41, 0, 1800, .42], [43, 1920, 1800, .44],
                    [40, 3840, 220, .52], [40, 4080, 220, .44], [40, 4320, 220, .56], [40, 4560, 220, .44], [40, 4800, 220, .52], [40, 5040, 220, .44], [52, 5280, 220, .56], [40, 5520, 220, .48],
                    [45, 5760, 220, .58], [45, 6000, 220, .48], [45, 6240, 220, .6], [45, 6480, 220, .48], [45, 6720, 220, .6], [45, 6960, 220, .52], [45, 7200, 220, .62], [45, 7440, 220, .56]]),
                phrase('demo-bass-final', 'bass-sub', [
                    [41, 0, 220, .74], [41, 240, 220, .52], [53, 480, 220, .66], [41, 720, 220, .52], [41, 960, 220, .7], [41, 1200, 220, .52], [53, 1440, 220, .64], [53, 1680, 220, .58],
                    [43, 1920, 220, .74], [43, 2160, 220, .52], [55, 2400, 220, .66], [43, 2640, 220, .52], [43, 2880, 220, .7], [43, 3120, 220, .52],
                    [43, 3240, 120, .56], [55, 3360, 120, .58], [55, 3480, 120, .6], [44, 3600, 120, .62], [45, 3720, 120, .68],
                    [45, 3840, 220, .76], [45, 4080, 220, .54], [57, 4320, 220, .68], [45, 4560, 220, .54], [45, 4800, 220, .72], [45, 5040, 220, .54], [57, 5280, 220, .66], [57, 5520, 220, .6],
                    [45, 5760, 1900, .74]]),
                phrase('demo-lead-verse', 'lead-supersaw', [
                    [76, 0, 240, .55], [74, 240, 240, .46], [72, 480, 480, .56], [69, 1440, 360, .47],
                    [72, 1920, 240, .5], [74, 2160, 240, .48], [76, 2400, 720, .6],
                    [79, 3840, 240, .52], [76, 4080, 240, .46], [74, 4320, 480, .56], [72, 4800, 480, .5], [71, 5280, 480, .52],
                    [71, 5760, 720, .55], [74, 6480, 240, .46], [76, 6720, 720, .58]]),
                phrase('demo-lead-build', 'lead-supersaw', [
                    [74, 0, 240, .5], [77, 240, 240, .52], [81, 480, 480, .6], [77, 1200, 240, .5], [74, 1440, 360, .48],
                    [76, 1920, 240, .52], [79, 2160, 240, .54], [83, 2400, 480, .62], [79, 3120, 240, .52], [76, 3360, 360, .5],
                    [77, 3840, 240, .55], [81, 4080, 240, .56], [84, 4320, 960, .66],
                    [80, 5760, 360, .6], [83, 6120, 240, .58], [86, 6480, 720, .68], [76, 7200, 120, .56], [80, 7560, 120, .72]]),
                phrase('demo-lead-hook', 'lead-supersaw', [
                    [81, 240, 720, .72], [79, 1200, 240, .55], [76, 1440, 300, .6], [74, 1800, 120, .52],
                    [77, 2160, 720, .68], [72, 3120, 240, .52], [74, 3360, 300, .56], [76, 3720, 120, .54],
                    [76, 3840, 240, .62], [79, 4080, 240, .58], [81, 4320, 480, .7], [84, 4800, 240, .66], [81, 5040, 240, .6], [79, 5280, 240, .58], [76, 5520, 240, .6],
                    [74, 5760, 240, .56], [76, 6000, 240, .54], [79, 6240, 240, .58], [71, 6480, 720, .6], [76, 7200, 120, .56], [80, 7560, 120, .7]]),
                phrase('demo-lead-breath', 'lead-supersaw', [[76, 960, 720, .44], [74, 1680, 240, .4]], 1),
                phrase('demo-lead-final', 'lead-supersaw', [
                    [77, 240, 720, .7], [76, 1200, 240, .54], [74, 1440, 300, .58], [76, 1800, 120, .56],
                    [79, 2160, 720, .7], [76, 3120, 240, .55], [74, 3360, 300, .58], [76, 3600, 120, .56], [80, 3720, 120, .68],
                    [81, 4080, 720, .74], [84, 4800, 240, .68], [81, 5040, 240, .62], [79, 5280, 240, .6], [76, 5520, 240, .62],
                    [84, 5760, 720, .7], [81, 6480, 1200, .78]]),
                phrase('demo-pads-cycle', 'pad-warm', [
                    ...chord(0, [57, 60, 64, 71], [.4, .34, .36, .3]), ...chord(1920, [53, 60, 64, 69], [.38, .33, .35, .3]),
                    ...chord(3840, [55, 60, 64, 69], [.38, .33, .35, .31]), ...chord(5760, [55, 59, 62, 69], [.4, .34, .35, .31])]),
                phrase('demo-pads-chorus', 'pad-warm', [
                    ...chord(0, [57, 60, 64, 71], [.46, .4, .42, .36]), ...chord(1920, [53, 60, 64, 69], [.44, .39, .41, .36]),
                    ...chord(3840, [55, 60, 64, 69], [.44, .39, .41, .37]), ...chord(5760, [55, 59, 62, 69], [.46, .4, .41, .37])]),
                phrase('demo-pads-build', 'pad-warm', [
                    ...chord(0, [57, 60, 62, 65], [.4, .35, .36, .34]), ...chord(1920, [55, 59, 62, 64], [.42, .36, .37, .35]),
                    ...chord(3840, [53, 60, 64, 69], [.44, .38, .4, .38]), ...chord(5760, [56, 59, 64, 68], [.46, .4, .42, .4])]),
                phrase('demo-pads-break', 'pad-warm', [
                    ...chord(0, [53, 60, 64, 69], [.38, .34, .36, .34]), ...chord(1920, [55, 59, 62, 69], [.38, .34, .35, .33]),
                    ...chord(3840, [52, 55, 59, 64], [.38, .34, .36, .34]), ...chord(5760, [57, 60, 64, 71], [.4, .36, .38, .36])]),
                phrase('demo-pads-final', 'pad-warm', [
                    ...chord(0, [53, 60, 64, 69], [.46, .4, .42, .4]), ...chord(1920, [55, 59, 62, 69], [.46, .4, .42, .4]),
                    ...chord(3840, [57, 60, 64, 71], [.48, .42, .44, .42]), ...chord(5760, [60, 64, 69, 71], [.5, .44, .46, .44])]),
                phrase('demo-keys-intro', 'key-electric-piano', [
                    [64, 0, 480, .44], [69, 480, 480, .38], [71, 960, 480, .46], [72, 1440, 480, .4],
                    [65, 1920, 480, .42], [69, 2400, 480, .38], [72, 2880, 480, .44], [76, 3360, 480, .46],
                    [64, 3840, 480, .42], [67, 4320, 480, .38], [72, 4800, 480, .44], [74, 5280, 480, .42],
                    [62, 5760, 480, .42], [67, 6240, 480, .38], [71, 6720, 480, .44], [69, 7200, 480, .38]]),
                phrase('demo-keys-verse', 'key-electric-piano', [
                    [60, 240, 240, .4], [64, 240, 240, .36], [69, 240, 240, .38], [60, 1200, 240, .42], [64, 1200, 240, .38], [69, 1200, 240, .4],
                    [60, 2160, 240, .4], [65, 2160, 240, .36], [69, 2160, 240, .38], [60, 3120, 240, .42], [65, 3120, 240, .38], [69, 3120, 240, .4],
                    [60, 4080, 240, .4], [64, 4080, 240, .36], [67, 4080, 240, .38], [60, 5040, 240, .42], [64, 5040, 240, .38], [67, 5040, 240, .4],
                    [59, 6000, 240, .4], [62, 6000, 240, .36], [67, 6000, 240, .38], [59, 6960, 240, .42], [62, 6960, 240, .38], [67, 6960, 240, .4]]),
                phrase('demo-keys-build', 'key-electric-piano', [
                    [57, 0, 200, .36], [62, 0, 200, .3], [65, 0, 200, .32], [57, 480, 200, .36], [62, 480, 200, .3], [65, 480, 200, .32], [57, 960, 200, .36], [62, 960, 200, .3], [65, 960, 200, .32], [57, 1440, 200, .36], [62, 1440, 200, .3], [65, 1440, 200, .32],
                    [55, 1920, 200, .4], [59, 1920, 200, .34], [64, 1920, 200, .36], [55, 2400, 200, .4], [59, 2400, 200, .34], [64, 2400, 200, .36], [55, 2880, 200, .4], [59, 2880, 200, .34], [64, 2880, 200, .36], [55, 3360, 200, .4], [59, 3360, 200, .34], [64, 3360, 200, .36],
                    [57, 3840, 200, .46], [60, 3840, 200, .4], [65, 3840, 200, .42], [57, 4320, 200, .46], [60, 4320, 200, .4], [65, 4320, 200, .42], [57, 4800, 200, .46], [60, 4800, 200, .4], [65, 4800, 200, .42], [57, 5280, 200, .46], [60, 5280, 200, .4], [65, 5280, 200, .42],
                    [56, 5760, 200, .5], [59, 5760, 200, .44], [64, 5760, 200, .48], [56, 6240, 200, .5], [59, 6240, 200, .44], [64, 6240, 200, .48], [56, 6720, 200, .54], [59, 6720, 200, .46], [64, 6720, 200, .52], [56, 7200, 200, .56], [59, 7200, 200, .48], [64, 7200, 200, .54], [56, 7440, 100, .58], [59, 7440, 100, .5], [64, 7440, 100, .56]]),
                phrase('demo-keys-chorus', 'key-electric-piano', [
                    ...[57, 60, 64, 69, 71, 69, 64, 60].map((pitch, i) => [pitch, i * 240, 200, [.4, .3, .32, .36, .44, .36, .32, .3][i]]),
                    ...[53, 57, 60, 64, 69, 64, 60, 57].map((pitch, i) => [pitch, 1920 + i * 240, 200, [.4, .3, .32, .36, .44, .36, .32, .3][i]]),
                    ...[55, 60, 64, 67, 71, 67, 64, 60].map((pitch, i) => [pitch, 3840 + i * 240, 200, [.4, .3, .32, .36, .44, .36, .32, .3][i]]),
                    ...[55, 59, 62, 67, 71, 67, 62, 59].map((pitch, i) => [pitch, 5760 + i * 240, 200, [.4, .3, .32, .36, .44, .36, .32, .3][i]])]),
                phrase('demo-keys-break', 'key-electric-piano', [
                    [53, 0, 480, .3], [57, 480, 480, .28], [60, 960, 480, .3], [64, 1440, 480, .3],
                    [55, 1920, 480, .3], [59, 2400, 480, .28], [62, 2880, 480, .3], [67, 3360, 480, .3],
                    [52, 3840, 480, .3], [55, 4320, 480, .28], [59, 4800, 480, .3], [64, 5280, 480, .3],
                    [57, 5760, 480, .32], [60, 6240, 480, .3], [64, 6720, 480, .32], [69, 7200, 480, .32]]),
                phrase('demo-keys-final', 'key-electric-piano', [
                    ...[53, 57, 60, 65, 69, 65, 60, 57].map((pitch, i) => [pitch, i * 240, 200, [.42, .32, .34, .38, .46, .38, .34, .32][i]]),
                    ...[55, 59, 62, 67, 71, 67, 62, 59].map((pitch, i) => [pitch, 1920 + i * 240, 200, [.42, .32, .34, .38, .46, .38, .34, .32][i]]),
                    ...[57, 60, 64, 69, 72, 69, 64, 60].map((pitch, i) => [pitch, 3840 + i * 240, 200, [.42, .32, .34, .38, .46, .38, .34, .32][i]]),
                    [57, 5760, 1680, .36], [60, 5820, 1620, .34], [64, 5880, 1560, .32], [71, 5940, 1500, .3]])
            ];
        }

        // A bar range, 0-based and exclusive on the right.
        function span(from, to) {
            const bars = [];
            for (let bar = from; bar < to; bar++) bars.push(bar);
            return bars;
        }

        // Every arrangement — the showcase demo and the three templates — is built
        // from the same declarative plan, so the arrangement stays reviewable data
        // instead of hand-built state.
        function arrangement(name, tempo, plan) {
            const project = create(name);
            project.tempo = tempo;
            const tracks = plan.tracks.map(entry => {
                const track = addTrack(project, entry.instrument);
                track.name = entry.name;
                track.pan = entry.pan || 0;
                track.volume = entry.volume === undefined ? 0.8 : entry.volume;
                track.params = { ...track.params, ...(entry.params || {}) };
                if (entry.inserts) track.fx = { inserts: entry.inserts.map(spec => insertSpec(spec.type, spec)) };
                return track;
            });
            const lookup = plan.lookup || patternById;
            plan.sections.forEach(section => {
                const track = tracks[section.track];
                const source = lookup(section.pattern);
                if (!source) return;
                section.bars.forEach(bar => {
                    const clip = cloneClip(source.clip, bar * BAR);
                    if (section.velocity) clip.notes.forEach(note => { note.velocity = Math.min(1, note.velocity * section.velocity); });
                    track.clips.push(clip);
                });
            });
            project.loop = { enabled: true, start: 0, end: BAR * plan.bars };
            (plan.scenes || []).forEach(scene => {
                project.scenes.push({ id: randomId('scene'), name: scene.name, start: scene.start * BAR, end: scene.end * BAR });
            });
            (plan.automation || []).forEach(entry => {
                const track = tracks[entry.track];
                track.automation = entry.points.map(point => ({ tick: point[0] * BAR, parameter: entry.parameter, value: point[1] }));
            });
            if (plan.master) project.master = { ...project.master, ...plan.master };
            return validate(project);
        }

        // The showcase arranges composed four-bar phrases into a synthwave song.
        function demo() {
            const phrases = demoPhrases();
            return arrangement('Neon Sketch', 112, {
                bars: 32,
                tracks: [
                    { name: 'Drums', instrument: 'drums-kit', volume: 0.78, pan: 0, params: { tone: 0.78, resonance: 0.1, drive: 0.22, attack: 0.002, release: 0.12, reverb: 0.04, delay: 0 }, inserts: [{ type: 'softclip', mix: 0.35, drive: 0.3 }] },
                    { name: 'Bass', instrument: instrumentFor('bass-sub','bass',0), volume: 0.5, pan: -0.06, params: { tone: 0.44, resonance: 0.36, drive: 0.28, attack: 0.004, release: 0.14, reverb: 0.03, delay: 0.04 }, inserts: [{ type: 'eq3', mix: 1, low: 2.5, mid: -1.5, high: 0, freq: 900 }] },
                    { name: 'Lead', instrument: instrumentFor('lead-supersaw','leads',10), volume: 0.55, pan: 0.24, params: { tone: 0.7, resonance: 0.26, drive: 0.22, attack: 0.008, release: 0.2, reverb: 0.2, delay: 0.2 }, inserts: [{ type: 'delay', mix: 0.2, time: 0.402, feedback: 0.3 }] },
                    { name: 'Pads', instrument: instrumentFor('pad-warm','pads',0), volume: 0.45, pan: 0.2, params: { tone: 0.56, resonance: 0.18, drive: 0.05, attack: 0.3, release: 0.7, reverb: 0.38, delay: 0.12 }, inserts: [{ type: 'chorus', mix: 0.42, rate: 0.6, depth: 0.4 }] },
                    { name: 'Keys', instrument: instrumentFor('key-electric-piano','keys',0), volume: 0.5, pan: -0.26, params: { tone: 0.72, resonance: 0.12, drive: 0.08, attack: 0.004, release: 0.24, reverb: 0.22, delay: 0.14 }, inserts: [{ type: 'tremolo', mix: 0.18, rate: 5.5, depth: 0.3 }] }
                ],
                sections: [
                    { track: 0, pattern: 'demo-drums-intro', bars: [0] },
                    { track: 0, pattern: 'demo-drums-verse', bars: [4, 8] },
                    { track: 0, pattern: 'demo-drums-build', bars: [12] },
                    { track: 0, pattern: 'demo-drums-chorus', bars: [16, 20] },
                    { track: 0, pattern: 'demo-drums-break', bars: [24], velocity: 0.55 },
                    { track: 0, pattern: 'demo-drums-final', bars: [28] },
                    { track: 1, pattern: 'demo-bass-intro', bars: [0], velocity: 0.9 },
                    { track: 1, pattern: 'demo-bass-verse', bars: [4, 8], velocity: 0.95 },
                    { track: 1, pattern: 'demo-bass-build', bars: [12] },
                    { track: 1, pattern: 'demo-bass-chorus', bars: [16, 20] },
                    { track: 1, pattern: 'demo-bass-break', bars: [24], velocity: 0.75 },
                    { track: 1, pattern: 'demo-bass-final', bars: [28] },
                    { track: 2, pattern: 'demo-lead-verse', bars: [8], velocity: 0.85 },
                    { track: 2, pattern: 'demo-lead-build', bars: [12] },
                    { track: 2, pattern: 'demo-lead-hook', bars: [16, 20] },
                    { track: 2, pattern: 'demo-lead-breath', bars: [27], velocity: 0.55 },
                    { track: 2, pattern: 'demo-lead-final', bars: [28] },
                    { track: 3, pattern: 'demo-pads-cycle', bars: [0] },
                    { track: 3, pattern: 'demo-pads-cycle', bars: [4, 8], velocity: 0.85 },
                    { track: 3, pattern: 'demo-pads-build', bars: [12] },
                    { track: 3, pattern: 'demo-pads-chorus', bars: [16, 20] },
                    { track: 3, pattern: 'demo-pads-break', bars: [24] },
                    { track: 3, pattern: 'demo-pads-final', bars: [28] },
                    { track: 4, pattern: 'demo-keys-intro', bars: [0], velocity: 0.9 },
                    { track: 4, pattern: 'demo-keys-verse', bars: [4, 8], velocity: 0.9 },
                    { track: 4, pattern: 'demo-keys-build', bars: [12] },
                    { track: 4, pattern: 'demo-keys-chorus', bars: [16, 20] },
                    { track: 4, pattern: 'demo-keys-break', bars: [24], velocity: 0.85 },
                    { track: 4, pattern: 'demo-keys-final', bars: [28] }
                ],
                scenes: [
                    { name: 'Main', start: 0, end: 24 },
                    { name: 'Break', start: 24, end: 28 }
                ],
                automation: [
                    { track: 2, parameter: 'tone', points: [[0, 0.48], [8, 0.5], [12, 0.52], [14, 0.72], [15.75, 0.9], [16, 0.84], [24, 0.6], [27.9, 0.55], [28, 0.88], [31.5, 0.7]] },
                    { track: 3, parameter: 'reverb', points: [[0, 0.38], [23.75, 0.38], [24.25, 0.68], [27.75, 0.64], [28.25, 0.44]] }
                ],
                master: { volume: 0.5, low: 1, mid: -1, high: 0.5, threshold: -18, ratio: 6, width: 1.06, plateSize: 0.58, plateDecay: 0.7, echoFeedback: 0.26, echoSync: '1/8' },
                lookup: id => phrases.find(pattern => pattern.id === id) || patternById(id)
            });
        }

        const TEMPLATES = {
            electronic: {
                tempo: 124,
                bars: 16,
                tracks: [
                    { name: 'Drums', instrument: 'drums-kit', params: { tone: 0.82, resonance: 0.14, drive: 0.3, attack: 0.002, release: 0.1, reverb: 0.03, delay: 0 }, inserts: [{ type: 'softclip', mix: 0.45, drive: 0.4 }] },
                    { name: 'Bass', instrument: instrumentFor('bass-acid','bass',2), pan: -0.04, params: { tone: 0.34, resonance: 0.62, drive: 0.4, attack: 0.003, release: 0.1, reverb: 0.02, delay: 0.06 }, inserts: [{ type: 'cabinet', mix: 0.5, model: 2 }] },
                    { name: 'Lead', instrument: instrumentFor('lead-supersaw','leads',10), pan: 0.2, params: { tone: 0.74, resonance: 0.3, drive: 0.26, attack: 0.01, release: 0.22, reverb: 0.22, delay: 0.22 }, inserts: [{ type: 'eq3', mix: 1, low: -1, mid: 1.5, high: 2, freq: 1400 }] },
                    { name: 'Pads', instrument: instrumentFor('pad-nebula','pads',11), pan: 0.22, params: { tone: 0.6, resonance: 0.22, drive: 0.08, attack: 0.4, release: 0.8, reverb: 0.4, delay: 0.16 }, inserts: [{ type: 'phaser', mix: 0.4, rate: 0.5, depth: 0.6 }] },
                    { name: 'Keys', instrument: instrumentFor('key-dx7-tines','keys',11), pan: -0.24, params: { tone: 0.8, resonance: 0.1, drive: 0.1, attack: 0.003, release: 0.26, reverb: 0.24, delay: 0.18 }, inserts: [{ type: 'chorus', mix: 0.36, rate: 0.9 }] }
                ],
                sections: [
                    { track: 0, pattern: 'drums-rock', bars: span(0, 8) },
                    { track: 0, pattern: 'drums-offbeat', bars: span(8, 12) },
                    { track: 0, pattern: 'drums-rock', bars: span(12, 16) },
                    { track: 1, pattern: 'bass-pulse', bars: span(0, 16) },
                    { track: 2, pattern: 'leads-steps', bars: span(8, 12) },
                    { track: 2, pattern: 'lead-rise', bars: span(12, 16) },
                    { track: 3, pattern: 'pads-rise', bars: span(0, 8) },
                    { track: 3, pattern: 'pads-open', bars: span(8, 16) },
                    { track: 4, pattern: 'keys-arp16', bars: span(0, 16) }
                ],
                master: { volume: 0.78, low: 1, mid: -1.5, high: 1.5, threshold: -10, ratio: 10, width: 1.15, echoSync: '1/16' }
            },
            chill: {
                tempo: 84,
                bars: 16,
                tracks: [
                    { name: 'Drums', instrument: 'drums-kit', volume: 0.6, params: { tone: 0.62, resonance: 0.08, drive: 0.12, attack: 0.004, release: 0.2, reverb: 0.12, delay: 0 }, inserts: [{ type: 'softclip', mix: 0.2, drive: 0.18 }] },
                    { name: 'Bass', instrument: instrumentFor('bass-sub','bass',0), pan: -0.02, params: { tone: 0.4, resonance: 0.2, drive: 0.16, attack: 0.02, release: 0.3, reverb: 0.06, delay: 0 }, inserts: [] },
                    { name: 'Lead', instrument: instrumentFor('lead-triangle','leads',3), pan: 0.26, params: { tone: 0.7, resonance: 0.14, drive: 0.06, attack: 0.03, release: 0.4, reverb: 0.34, delay: 0.2 }, inserts: [{ type: 'rotary', mix: 0.34, rate: 1.1, depth: 0.5 }] },
                    { name: 'Pads', instrument: instrumentFor('pad-dream','pads',6), pan: 0.18, params: { tone: 0.54, resonance: 0.14, drive: 0.04, attack: 0.6, release: 1, reverb: 0.5, delay: 0.16 }, inserts: [{ type: 'chorus', mix: 0.45, rate: 0.35, depth: 0.5 }] },
                    { name: 'Keys', instrument: instrumentFor('key-marimba','keys',5), pan: -0.22, params: { tone: 0.78, resonance: 0.1, drive: 0.04, attack: 0.004, release: 0.32, reverb: 0.26, delay: 0.1 }, inserts: [] }
                ],
                sections: [
                    { track: 0, pattern: 'drums-offbeat', bars: span(0, 16) },
                    { track: 1, pattern: 'bass-octaves', bars: span(0, 16) },
                    { track: 2, pattern: 'leads-echo', bars: span(8, 16) },
                    { track: 3, pattern: 'pads-open', bars: span(0, 16) },
                    { track: 4, pattern: 'keys-arpeggio', bars: span(0, 8) },
                    { track: 4, pattern: 'keys-chords', bars: span(8, 16) }
                ],
                master: { volume: 0.82, low: 2, mid: -1, high: 0.5, threshold: -14, ratio: 6, width: 1.08, plateSize: 0.66, plateDecay: 0.76, echoFeedback: 0.2, echoSync: '1/8' }
            },
            retro: {
                tempo: 108,
                bars: 16,
                tracks: [
                    { name: 'Drums', instrument: 'drums-kit', params: { tone: 0.74, resonance: 0.2, drive: 0.26, attack: 0.002, release: 0.12, reverb: 0.06, delay: 0 }, inserts: [{ type: 'bitcrush', mix: 0.12, bits: 9 }] },
                    { name: 'Bass', instrument: instrumentFor('bass-round','bass',1), pan: -0.05, params: { tone: 0.5, resonance: 0.3, drive: 0.24, attack: 0.01, release: 0.16, reverb: 0.05, delay: 0.04 }, inserts: [{ type: 'cabinet', mix: 0.42, model: 3 }] },
                    { name: 'Lead', instrument: instrumentFor('lead-pwm','leads',11), pan: 0.22, params: { tone: 0.62, resonance: 0.34, drive: 0.24, attack: 0.008, release: 0.18, reverb: 0.2, delay: 0.2 }, inserts: [{ type: 'phaser', mix: 0.3, rate: 0.7, depth: 0.55 }] },
                    { name: 'Pads', instrument: instrumentFor('pad-analog','pads',7), pan: 0.24, params: { tone: 0.5, resonance: 0.16, drive: 0.1, attack: 0.24, release: 0.6, reverb: 0.32, delay: 0.14 }, inserts: [{ type: 'chorus', mix: 0.52, rate: 0.85, depth: 0.45 }] },
                    { name: 'Keys', instrument: instrumentFor('key-wurli','keys',10), pan: -0.2, params: { tone: 0.7, resonance: 0.18, drive: 0.2, attack: 0.004, release: 0.28, reverb: 0.2, delay: 0.12 }, inserts: [{ type: 'tremolo', mix: 0.22, rate: 4.2, depth: 0.35 }] }
                ],
                sections: [
                    { track: 0, pattern: 'drums-rock', bars: span(0, 16) },
                    { track: 1, pattern: 'bass-octaves', bars: span(0, 16) },
                    { track: 2, pattern: 'leads-steps', bars: span(8, 16) },
                    { track: 3, pattern: 'pads-rise', bars: span(4, 16) },
                    { track: 4, pattern: 'keys-chords', bars: span(0, 8) },
                    { track: 4, pattern: 'keys-arpeggio', bars: span(8, 16) }
                ],
                master: { volume: 0.8, low: 1.5, mid: 0.5, high: -1, threshold: -8, ratio: 12, width: 1.04, plateSize: 0.5, plateDecay: 0.68, echoFeedback: 0.24, echoSync: '1/8' }
            }
        };

        function template(style, name) {
            const plan = TEMPLATES[style] || TEMPLATES.electronic;
            return arrangement(name || style, plan.tempo, plan);
        }

        return { demo, template };
    }

    return { createDemoSongs };
});
```

3c. Free-identifier check on the new file (it needs `acorn` from `node_modules`; if the output is `Cannot find module`, skip this step, because the golden check in Step 4 fails with a ReferenceError for any missing binding):

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p4\demo-free-ids.cjs
```

Expected: `free: Array Math undefined`. Any other name is a binding that must be added to the destructuring line.

3d. Replace the block in the model. `split-demo.mjs` finds the block by its first and last line, compares it with the code inside `createDemoSongs()` (the new file with four spaces removed) and stops on any difference. It keeps the model's CRLF line endings:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p4\split-demo.mjs; (Get-Content ui\js\desktop\apps\synth-studio-model.js).Count; (Select-String -Path ui\js\desktop\apps\synth-studio-model.js -Pattern '^    return \{ PPQ, BAR' | Select-Object -ExpandProperty LineNumber)
```

Expected: `split-demo: moved 328 lines; the model now has 794 lines`, then `793` (the script counts the empty piece after the last line break) and `792`.

The block (L751–L1078) is replaced by exactly these 15 lines:

```js
    // The showcase song and the three templates live in synth-studio-demo-songs.js, which the loaders list
    // right after this file. The lookup happens at call time.
    function demoSongs() {
        const api = root.SynthStudioDemoSongs;
        if (!api || typeof api.createDemoSongs !== 'function') throw error('E_DEMO_SONGS', 'The demo songs module (synth-studio-demo-songs.js) is not loaded.');
        return api.createDemoSongs({ BAR, create, addTrack, validate, cloneClip, insertSpec, patternById, instrumentFor, makePattern, newID: randomId });
    }

    function demo() {
        return demoSongs().demo();
    }

    function template(style, name) {
        return demoSongs().template(style, name);
    }
```

The model's export line is not edited: `demo` and `template` stay in it. `demoSongs` is private.

3e. Loader edits (`apply-demo-edits.mjs loaders`). The two test edits were applied in Step 1e. Every `old` text occurs exactly once in its file; the script stops otherwise.

`ui/js/desktop/core/module-loader.js` :437 and `scripts/test-synth-studio-registration.mjs` :38. Replace:

```js
'/js/desktop/apps/synth-studio-model.js', '/js/desktop/apps/synth-studio-fx.js'
```

with:

```js
'/js/desktop/apps/synth-studio-model.js', '/js/desktop/apps/synth-studio-demo-songs.js', '/js/desktop/apps/synth-studio-fx.js'
```

`ui/desktop_synth_studio_browser_test.go` :23. Replace:

```go
"/js/desktop/apps/synth-studio-model.js", "/js/desktop/apps/synth-studio-fx.js"
```

with:

```go
"/js/desktop/apps/synth-studio-model.js", "/js/desktop/apps/synth-studio-demo-songs.js", "/js/desktop/apps/synth-studio-fx.js"
```

`ui/desktop_synth_studio_audio_browser_test.go` :44. Replace:

```html
<script src="/js/desktop/apps/synth-studio-model.js"></script>
```

with:

```html
<script src="/js/desktop/apps/synth-studio-model.js"></script>
<script src="/js/desktop/apps/synth-studio-demo-songs.js"></script>
```

Run it:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p4\apply-demo-edits.mjs loaders
```

Expected: three `edited ...` lines for `module-loader.js` and the two Go files.

The Step 1e edit to `scripts/test-synth-studio-model.js` (already applied) is:

```js
const Model = loadClassicModule('ui/js/desktop/apps/synth-studio-model.js');
// The demo songs live in their own file (plan 4 Task 0). The model looks them up on the same global at call time.
{
    const songs = loadClassicModule('ui/js/desktop/apps/synth-studio-demo-songs.js');
    assert.equal(typeof songs.createDemoSongs, 'function', 'the demo songs module exports createDemoSongs');
    assert.throws(() => Model.demo(), error => error && error.code === 'E_DEMO_SONGS', 'demo() reports a missing demo songs module');
    assert.throws(() => Model.template('chill'), error => error && error.code === 'E_DEMO_SONGS', 'template() reports a missing demo songs module');
    runtime.SynthStudioDemoSongs = songs;
}
```

It follows the one-line `const Model = ...` it extends, so the model and the demo songs share one realm (`runtime`), which `Model.demo()` (:236, :367, :377) and `Model.template` (:390, :395) use afterwards. The other scripts that load the model (`test-synth-studio-audio-clips.mjs`, `-designer.mjs`, `-export.mjs`, `-recording.mjs`, `-storage.mjs`) never call `demo()` or `template()` (checked with a text search), so they need no change.

- [ ] **Step 4: Run them and see them pass**

Golden check. The after-run loads the new file, writes the second JSON and fails on any difference:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p4\demo-golden.mjs C:\disposable\speech\p4\golden-after.json C:\disposable\speech\p4\golden-before.json; $LASTEXITCODE
```

Expected: `split model: ...` with the same byte count and sha256 as Step 1c, then `golden match against C:\disposable\speech\p4\golden-before.json` and `0`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-model.js; $LASTEXITCODE; node scripts/test-synth-studio-registration.mjs; $LASTEXITCODE; node scripts/test-synth-studio-recording.mjs; $LASTEXITCODE; npm run test:synth-studio; $LASTEXITCODE
```

Expected: `Synth Studio model/MIDI checks passed.` and `0`; the registration script's normal output and `0`; `Synth Studio recording-boundary checks passed.` and `0`; the chain passes and ends with `0`.

Go: the two edited test files compile and the line budget is green:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; gofmt -l ui\desktop_synth_studio_browser_test.go ui\desktop_synth_studio_audio_browser_test.go; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go vet ./ui; $LASTEXITCODE; go test ./ui -run '^TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget$' -count=1 -v | Select-String -Pattern 'synth-studio|^(--- |ok|FAIL)'
```

Expected: no gofmt output, `0` from `go vet`, then `--- PASS` and `ok`, with no `synth-studio` line. If the budget test fails, it names other files that grew in other sessions. The model and the new file must not be among them. Note those files in the task report and go on.

The browser tests are run by the controller only. This task changes their script lists, so the controller's final browser run (Task 9) is also the check that the page loads the demo songs file.

- [ ] **Step 5: GitNexus + commit**

Stage the files with the shared-file protocol and this task's marker. Use `git add -- <file>` for the files that were clean in Step 1a. The model hunk is "mixed": its 328 removed lines do not match the marker. They are this task's own lines. Then add the new file.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-demo-songs.js; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: exactly seven paths:
- `ui/js/desktop/apps/synth-studio-demo-songs.js`;
- `ui/js/desktop/apps/synth-studio-model.js`;
- `ui/js/desktop/core/module-loader.js`;
- `scripts/test-synth-studio-model.js`;
- `scripts/test-synth-studio-registration.mjs`;
- `ui/desktop_synth_studio_browser_test.go`;
- `ui/desktop_synth_studio_audio_browser_test.go`.

Then the change report. It should name `demo` and `template` of the model and the Synth Studio flows that call them; a partial result is expected. Read `git diff --cached -- ui/js/desktop/apps/synth-studio-model.js`: the only `+` lines are the 15 replacement lines. Any other staged `+` or `-` line: run `git restore --staged -- <file>`, stop and report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "refactor(synth-studio): move the demo songs out of the model" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the same seven paths, the commit summary, then `0`.

---

### Task 1: Strings and the p4 test section

**Files:**
- Create: `C:\disposable\speech\keep-hunk.mjs` (only if missing) and `C:\disposable\speech\p4\merge-i18n.mjs`.
- Modify: the 16 files `ui/lang/desktop/<lang>.json`. The last `synthStudio.*` line in en.json is :14667 `"synthStudio.sd_handoff_text"`. The script finds the anchor in each file.
- Modify: `scripts/test-synth-studio-speech.mjs`. A new section goes directly above `async function main()`, and one call is added inside `main()`.
- Test: `scripts/test-synth-studio-speech.mjs` (`p4I18n`).

- [ ] **Step 1: Write the failing test**

Check that the test file is clean:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `0`. If it prints `1`, stop and report.

Insert this block directly above the line `async function main() {` in `scripts/test-synth-studio-speech.mjs`:

```js
// ---- p4Arrange: plan 4 (model v5, host, Arrange) ----
import p4assert from 'node:assert/strict';
import p4fs from 'node:fs';
import p4path from 'node:path';
import p4vm from 'node:vm';
import { fileURLToPath as p4FileURLToPath } from 'node:url';

const P4_ROOT = p4path.resolve(p4path.dirname(p4FileURLToPath(import.meta.url)), '..');
const P4_LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const P4_KEYS = ['rs_instrument', 'rs_track_label', 'rs_chip_ti99', 'rs_chip_sc01', 'rs_chip_al2', 'rs_clip_text', 'rs_clip_placeholder',
  'rs_lang', 'rs_lang_en', 'rs_lang_de', 'rs_clip_rendering', 'rs_clip_failed', 'rs_clip_too_long', 'rs_clip_empty',
  'rs_engine_failed', 'rs_dict_failed', 'rs_de_failed', 'rs_chip_unavailable'];

function p4Text(rel) { return p4fs.readFileSync(p4path.join(P4_ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); }
// UMD loader: the file sees `module`, so it exports instead of touching globals.
function p4Load(rel) {
  const module = { exports: {} };
  new Function('module', 'exports', p4Text(rel))(module, module.exports);
  return module.exports;
}
// Temporarily replaces globals (Worker, fetch, AudioBuffer, SynthStudioModel, ...); returns the restore function.
function p4Swap(values) {
  const saved = Object.keys(values).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, v] of Object.entries(values)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  return () => { for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
}

// The 18 plan 4 strings exist in all 16 languages, keep {chip}, and are translated (only the chip names stay English).
function p4I18n() {
  const SAME_OK = new Set(['rs_chip_ti99', 'rs_chip_sc01', 'rs_chip_al2']);
  const en = JSON.parse(p4Text('ui/lang/desktop/en.json'));
  for (const lang of P4_LANGS) {
    const t = JSON.parse(p4Text('ui/lang/desktop/' + lang + '.json'));
    for (const k of P4_KEYS) {
      const v = t['synthStudio.' + k];
      p4assert.ok(typeof v === 'string' && v.trim() !== '', lang + ' has synthStudio.' + k);
      const e = en['synthStudio.' + k];
      for (const ph of e.match(/\{[a-z]+\}/g) || []) p4assert.ok(v.includes(ph), lang + ' synthStudio.' + k + ' keeps ' + ph);
      if (SAME_OK.has(k)) p4assert.equal(v, e, lang + ' keeps the chip name ' + k);
      else if (lang !== 'en') p4assert.notEqual(v, e, lang + ' translates synthStudio.' + k);
    }
  }
  p4assert.equal(en['synthStudio.rs_track_label'], 'Retro Speech ' + String.fromCodePoint(0xb7) + ' {chip}');
  p4assert.equal(en['synthStudio.rs_chip_al2'], 'SPO256-AL2');
  p4assert.equal(en['synthStudio.rs_chip_unavailable'], '{chip} is unavailable because its ROM could not be loaded.');
}

async function p4Arrange() {
  p4I18n();
  // p4Arrange: later plan 4 tasks add their checks above this line.
}

```

Inside `main()`, insert this line directly above `console.log('synth-studio-speech: all checks passed')`, with the same indentation as the lines around it:

```js
  await p4Arrange();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: the output contains `AssertionError [ERR_ASSERTION]: cs has synthStudio.rs_instrument`, the last line is `1`, and `synth-studio-speech: all checks passed` is not printed.

- [ ] **Step 3: Implement**

3a. Check for keep-hunk:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Test-Path C:\disposable\speech\keep-hunk.mjs
```

If it prints `False`, write `C:\disposable\speech\keep-hunk.mjs` with exactly this content (plan 0 §5):

```js
// keep-hunk.mjs <file> <marker-regex> <out.patch>: writes the hunks of `git diff -- <file>` whose changed lines match the marker.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const [file, marker, out] = process.argv.slice(2);
if (!file || !marker || !out) { console.error('usage: node keep-hunk.mjs <file> <marker-regex> <out.patch>'); process.exit(2); }
const re = new RegExp(marker);
const diff = execFileSync('git', ['-c', 'core.quotepath=off', 'diff', '--no-color', '-U3', '--', file], { encoding: 'utf8' });
const head = [], hunks = [];
let cur = null;
for (const line of diff.split('\n')) {
  if (line.startsWith('@@')) { cur = [line]; hunks.push(cur); }
  else if (cur) cur.push(line);
  else head.push(line);
}
const changed = (h) => h.slice(1).filter((l) => (l.startsWith('+') || l.startsWith('-')));
const keep = hunks.filter((h) => changed(h).some((l) => re.test(l)));
if (!keep.length) { console.error('no hunk matches ' + marker); process.exit(1); }
const mixed = keep.filter((h) => changed(h).some((l) => !re.test(l))).length;
writeFileSync(out, head.join('\n') + '\n' + keep.map((h) => h.join('\n').replace(/\n+$/, '')).join('\n') + '\n');
console.log('kept ' + keep.length + ' of ' + hunks.length + ' hunks; ' + mixed + ' kept hunks also change unmarked lines - read git diff --cached');
```

3b. Write `C:\disposable\speech\p4\merge-i18n.mjs` with exactly this content:

```js
// SPDX-License-Identifier: MIT
// Plan 4 i18n merge for Synth Studio Retro Speech.
//   node merge-i18n.mjs          checks all 16 files, records which were dirty before, then inserts the 18 keys
//   node merge-i18n.mjs --stage  stages: clean files with git add, files that were dirty through keep-hunk.mjs
// Keys go after the last "synthStudio.*" line of each ui/lang/desktop/<lang>.json. EOL and BOM are kept.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';

const REPO = 'C:/Users/Andi/Documents/repo/AuraGo';
const STATE = 'C:/disposable/speech/p4/i18n-dirty.json';
const PATCH = 'C:/disposable/speech/own.patch';
const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const KEYS = ['rs_instrument', 'rs_track_label', 'rs_chip_ti99', 'rs_chip_sc01', 'rs_chip_al2', 'rs_clip_text', 'rs_clip_placeholder',
  'rs_lang', 'rs_lang_en', 'rs_lang_de', 'rs_clip_rendering', 'rs_clip_failed', 'rs_clip_too_long', 'rs_clip_empty',
  'rs_engine_failed', 'rs_dict_failed', 'rs_de_failed', 'rs_chip_unavailable'];
const SAME_OK = new Set(['rs_chip_ti99', 'rs_chip_sc01', 'rs_chip_al2']);
const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';
const BOM = String.fromCodePoint(0xfeff);
const CHIPS = { rs_chip_ti99: 'TI-99/4A (CD2501E)', rs_chip_sc01: 'Votrax SC-01A', rs_chip_al2: 'SPO256-AL2' };

// Per language: instrument, clip_text, placeholder, lang, lang_en, lang_de, rendering, failed, too_long, empty,
// engine_failed, dict_failed, de_failed, chip_unavailable. rs_track_label is "<instrument> · {chip}".
const T = {
  en: ['Retro Speech', 'Speech text', 'Words to sing, for example hel-lo world', 'Language', 'English', 'German', 'Rendering speech…',
    'The speech clip could not be rendered.', 'The speech clip is longer than 180 seconds and cannot be rendered.',
    'Add notes to this clip. Each note sings one syllable.', 'The speech engine could not be loaded. Speech stays silent.',
    'The English dictionary could not be loaded. English words use the spelling rules instead.',
    'The German rules could not be loaded. German text uses the English rules instead.',
    '{chip} is unavailable because its ROM could not be loaded.'],
  cs: ['Retro řeč', 'Text řeči', 'Slova ke zpěvu, například hel-lo world', 'Jazyk', 'Angličtina', 'Němčina', 'Vykresluji řeč…',
    'Řečový klip se nepodařilo vykreslit.', 'Řečový klip je delší než 180 sekund a nelze jej vykreslit.',
    'Přidejte do klipu noty. Každá nota zazpívá jednu slabiku.', 'Řečový engine se nepodařilo načíst. Řeč zůstane tichá.',
    'Anglický slovník se nepodařilo načíst. Anglická slova se místo toho vyslovují podle pravidel pravopisu.',
    'Německá pravidla se nepodařilo načíst. Německý text místo toho používá anglická pravidla.',
    '{chip} není k dispozici, protože se nepodařilo načíst jeho ROM.'],
  da: ['Retro-tale', 'Taletekst', 'Ord der skal synges, for eksempel hel-lo world', 'Sprog', 'Engelsk', 'Tysk', 'Gengiver tale…',
    'Taleklippet kunne ikke gengives.', 'Taleklippet er længere end 180 sekunder og kan ikke gengives.',
    'Tilføj noder til klippet. Hver node synger én stavelse.', 'Talemotoren kunne ikke indlæses. Talen forbliver tavs.',
    'Den engelske ordbog kunne ikke indlæses. Engelske ord bruger i stedet stavereglerne.',
    'De tyske regler kunne ikke indlæses. Tysk tekst bruger i stedet de engelske regler.',
    '{chip} er ikke tilgængelig, fordi dens ROM ikke kunne indlæses.'],
  de: ['Retro-Sprache', 'Sprechtext', 'Wörter zum Singen, zum Beispiel hal-lo Welt', 'Sprache', 'Englisch', 'Deutsch', 'Sprache wird gerendert…',
    'Der Sprach-Clip konnte nicht gerendert werden.', 'Der Sprach-Clip ist länger als 180 Sekunden und kann nicht gerendert werden.',
    'Füge diesem Clip Noten hinzu. Jede Note singt eine Silbe.', 'Die Sprach-Engine konnte nicht geladen werden. Die Sprache bleibt stumm.',
    'Das englische Wörterbuch konnte nicht geladen werden. Englische Wörter nutzen stattdessen die Ausspracheregeln.',
    'Die deutschen Regeln konnten nicht geladen werden. Deutscher Text nutzt stattdessen die englischen Regeln.',
    '{chip} ist nicht verfügbar, weil sein ROM nicht geladen werden konnte.'],
  el: ['Ρετρό ομιλία', 'Κείμενο ομιλίας', 'Λέξεις για τραγούδι, για παράδειγμα hel-lo world', 'Γλώσσα', 'Αγγλικά', 'Γερμανικά', 'Απόδοση ομιλίας…',
    'Δεν ήταν δυνατή η απόδοση του κλιπ ομιλίας.', 'Το κλιπ ομιλίας είναι μεγαλύτερο από 180 δευτερόλεπτα και δεν μπορεί να αποδοθεί.',
    'Προσθέστε νότες σε αυτό το κλιπ. Κάθε νότα τραγουδά μία συλλαβή.', 'Δεν ήταν δυνατή η φόρτωση της μηχανής ομιλίας. Η ομιλία παραμένει σιωπηλή.',
    "Δεν ήταν δυνατή η φόρτωση του αγγλικού λεξικού. Οι αγγλικές λέξεις χρησιμοποιούν αντί γι' αυτό τους κανόνες ορθογραφίας.",
    "Δεν ήταν δυνατή η φόρτωση των γερμανικών κανόνων. Το γερμανικό κείμενο χρησιμοποιεί αντί γι' αυτό τους αγγλικούς κανόνες.",
    'Το {chip} δεν είναι διαθέσιμο, επειδή δεν ήταν δυνατή η φόρτωση της ROM του.'],
  es: ['Voz retro', 'Texto hablado', 'Palabras para cantar, por ejemplo hel-lo world', 'Idioma', 'Inglés', 'Alemán', 'Renderizando voz…',
    'No se pudo renderizar el clip de voz.', 'El clip de voz dura más de 180 segundos y no se puede renderizar.',
    'Añade notas a este clip. Cada nota canta una sílaba.', 'No se pudo cargar el motor de voz. La voz queda en silencio.',
    'No se pudo cargar el diccionario inglés. Las palabras en inglés usan en su lugar las reglas de ortografía.',
    'No se pudieron cargar las reglas del alemán. El texto en alemán usa en su lugar las reglas del inglés.',
    '{chip} no está disponible porque no se pudo cargar su ROM.'],
  fr: ['Voix rétro', 'Texte parlé', 'Mots à chanter, par exemple hel-lo world', 'Langue', 'Anglais', 'Allemand', 'Rendu de la voix…',
    "Le clip vocal n'a pas pu être rendu.", 'Le clip vocal dépasse 180 secondes et ne peut pas être rendu.',
    'Ajoutez des notes à ce clip. Chaque note chante une syllabe.', "Le moteur vocal n'a pas pu être chargé. La voix reste muette.",
    "Le dictionnaire anglais n'a pas pu être chargé. Les mots anglais utilisent à la place les règles d'orthographe.",
    "Les règles allemandes n'ont pas pu être chargées. Le texte allemand utilise à la place les règles anglaises.",
    "{chip} n'est pas disponible, car sa ROM n'a pas pu être chargée."],
  hi: ['रेट्रो स्पीच', 'बोलने का पाठ', 'गाने के लिए शब्द, उदाहरण के लिए hel-lo world', 'भाषा', 'अंग्रेज़ी', 'जर्मन', 'स्पीच रेंडर हो रही है…',
    'स्पीच क्लिप रेंडर नहीं हो सकी।', 'स्पीच क्लिप 180 सेकंड से लंबी है और रेंडर नहीं की जा सकती।',
    'इस क्लिप में नोट्स जोड़ें। हर नोट एक अक्षर गाता है।', 'स्पीच इंजन लोड नहीं हो सका। स्पीच मौन रहेगी।',
    'अंग्रेज़ी शब्दकोश लोड नहीं हो सका। अंग्रेज़ी शब्द इसके बजाय वर्तनी के नियमों का उपयोग करते हैं।',
    'जर्मन नियम लोड नहीं हो सके। जर्मन पाठ इसके बजाय अंग्रेज़ी नियमों का उपयोग करता है।',
    '{chip} उपलब्ध नहीं है, क्योंकि इसका ROM लोड नहीं हो सका।'],
  it: ['Voce retrò', 'Testo parlato', 'Parole da cantare, per esempio hel-lo world', 'Lingua', 'Inglese', 'Tedesco', 'Rendering della voce…',
    'Impossibile eseguire il rendering della clip vocale.', 'La clip vocale supera i 180 secondi e non può essere renderizzata.',
    'Aggiungi note a questa clip. Ogni nota canta una sillaba.', 'Impossibile caricare il motore vocale. La voce resta muta.',
    'Impossibile caricare il dizionario inglese. Le parole inglesi usano invece le regole di ortografia.',
    'Impossibile caricare le regole tedesche. Il testo tedesco usa invece le regole inglesi.',
    '{chip} non è disponibile perché non è stato possibile caricarne la ROM.'],
  ja: ['レトロスピーチ', '読み上げテキスト', '歌う言葉。例: hel-lo world', '言語', '英語', 'ドイツ語', '音声をレンダリング中…',
    '音声クリップをレンダリングできませんでした。', '音声クリップが180秒を超えているため、レンダリングできません。',
    'このクリップにノートを追加してください。各ノートが1音節を歌います。', '音声エンジンを読み込めませんでした。音声は無音のままです。',
    '英語辞書を読み込めませんでした。英単語は代わりに綴りの規則で発音されます。',
    'ドイツ語の規則を読み込めませんでした。ドイツ語のテキストは代わりに英語の規則を使います。',
    'ROM を読み込めなかったため、{chip} は使用できません。'],
  nl: ['Retro-spraak', 'Spraaktekst', 'Woorden om te zingen, bijvoorbeeld hel-lo world', 'Taal', 'Engels', 'Duits', 'Spraak wordt gerenderd…',
    'De spraakclip kon niet worden gerenderd.', 'De spraakclip is langer dan 180 seconden en kan niet worden gerenderd.',
    'Voeg noten toe aan deze clip. Elke noot zingt één lettergreep.', 'De spraakengine kon niet worden geladen. Spraak blijft stil.',
    'Het Engelse woordenboek kon niet worden geladen. Engelse woorden gebruiken in plaats daarvan de spellingsregels.',
    'De Duitse regels konden niet worden geladen. Duitse tekst gebruikt in plaats daarvan de Engelse regels.',
    '{chip} is niet beschikbaar omdat de ROM niet kon worden geladen.'],
  no: ['Retro-tale', 'Taletekst', 'Ord som skal synges, for eksempel hel-lo world', 'Språk', 'Engelsk', 'Tysk', 'Gjengir tale…',
    'Taleklippet kunne ikke gjengis.', 'Taleklippet er lengre enn 180 sekunder og kan ikke gjengis.',
    'Legg til noter i dette klippet. Hver note synger én stavelse.', 'Talemotoren kunne ikke lastes. Talen forblir stille.',
    'Den engelske ordboken kunne ikke lastes. Engelske ord bruker i stedet stavereglene.',
    'De tyske reglene kunne ikke lastes. Tysk tekst bruker i stedet de engelske reglene.',
    '{chip} er ikke tilgjengelig fordi ROM-en ikke kunne lastes.'],
  pl: ['Retro mowa', 'Tekst mowy', 'Słowa do zaśpiewania, na przykład hel-lo world', 'Język', 'Angielski', 'Niemiecki', 'Renderowanie mowy…',
    'Nie udało się wyrenderować klipu mowy.', 'Klip mowy jest dłuższy niż 180 sekund i nie można go wyrenderować.',
    'Dodaj nuty do tego klipu. Każda nuta śpiewa jedną sylabę.', 'Nie udało się wczytać silnika mowy. Mowa pozostaje cicha.',
    'Nie udało się wczytać słownika angielskiego. Angielskie słowa korzystają zamiast tego z reguł pisowni.',
    'Nie udało się wczytać reguł niemieckich. Tekst niemiecki korzysta zamiast tego z reguł angielskich.',
    '{chip} jest niedostępny, ponieważ nie udało się wczytać jego pamięci ROM.'],
  pt: ['Voz retrô', 'Texto falado', 'Palavras para cantar, por exemplo hel-lo world', 'Idioma', 'Inglês', 'Alemão', 'Renderizando voz…',
    'Não foi possível renderizar o clipe de voz.', 'O clipe de voz tem mais de 180 segundos e não pode ser renderizado.',
    'Adicione notas a este clipe. Cada nota canta uma sílaba.', 'Não foi possível carregar o motor de voz. A voz permanece em silêncio.',
    'Não foi possível carregar o dicionário inglês. As palavras em inglês usam as regras de ortografia.',
    'Não foi possível carregar as regras do alemão. O texto em alemão usa as regras do inglês.',
    '{chip} não está disponível porque não foi possível carregar a sua ROM.'],
  sv: ['Retrotal', 'Taltext', 'Ord att sjunga, till exempel hel-lo world', 'Språk', 'Engelska', 'Tyska', 'Renderar tal…',
    'Talklippet kunde inte renderas.', 'Talklippet är längre än 180 sekunder och kan inte renderas.',
    'Lägg till noter i klippet. Varje not sjunger en stavelse.', 'Talmotorn kunde inte läsas in. Talet förblir tyst.',
    'Den engelska ordboken kunde inte läsas in. Engelska ord använder stavningsreglerna i stället.',
    'De tyska reglerna kunde inte läsas in. Tysk text använder de engelska reglerna i stället.',
    '{chip} är inte tillgänglig eftersom dess ROM inte kunde läsas in.'],
  zh: ['复古语音', '语音文本', '要唱的词，例如 hel-lo world', '语言', '英语', '德语', '正在渲染语音…',
    '无法渲染语音片段。', '语音片段超过 180 秒，无法渲染。',
    '请为此片段添加音符。每个音符唱一个音节。', '无法加载语音引擎。语音将保持静音。',
    '无法加载英语词典。英语单词将改用拼写规则发音。',
    '无法加载德语规则。德语文本将改用英语规则。',
    '{chip} 不可用，因为无法加载其 ROM。']
};

function values(lang) {
  const [instrument, clipText, placeholder, langLabel, en, de, rendering, failed, tooLong, empty, engine, dict, deFailed, unavailable] = T[lang];
  return {
    rs_instrument: instrument, rs_track_label: instrument + DOT + '{chip}', ...CHIPS,
    rs_clip_text: clipText, rs_clip_placeholder: placeholder, rs_lang: langLabel, rs_lang_en: en, rs_lang_de: de,
    rs_clip_rendering: rendering, rs_clip_failed: failed, rs_clip_too_long: tooLong, rs_clip_empty: empty,
    rs_engine_failed: engine, rs_dict_failed: dict, rs_de_failed: deFailed, rs_chip_unavailable: unavailable
  };
}
const rel = (lang) => 'ui/lang/desktop/' + lang + '.json';
const abs = (lang) => path.join(REPO, rel(lang));
const isDirty = (lang) => spawnSync('git', ['diff', '--quiet', '--', rel(lang)], { cwd: REPO }).status !== 0;

if (process.argv.includes('--stage')) {
  const { dirty } = JSON.parse(readFileSync(STATE, 'utf8'));
  for (const lang of LANGS) {
    if (!dirty.includes(lang)) { execFileSync('git', ['add', '--', rel(lang)], { cwd: REPO, stdio: 'inherit' }); continue; }
    execFileSync('node', ['C:/disposable/speech/keep-hunk.mjs', rel(lang), 'synthStudio\\.(rs_|mode_speech|shortcuts_)', PATCH], { cwd: REPO, stdio: 'inherit' });
    execFileSync('git', ['apply', '--cached', PATCH], { cwd: REPO, stdio: 'inherit' });
  }
  console.log('staged 16 files; through keep-hunk: ' + (dirty.join(', ') || 'none'));
  process.exit(0);
}

// 1. Translation sanity: every language complete, {chip} kept, nothing but chip names copied from English.
const enValues = values('en');
for (const lang of LANGS) {
  if (!T[lang] || T[lang].length !== 14) throw new Error(lang + ': needs 14 strings');
  const v = values(lang);
  for (const k of KEYS) {
    if (typeof v[k] !== 'string' || !v[k].trim()) throw new Error(lang + ': empty ' + k);
    for (const ph of enValues[k].match(/\{[a-z]+\}/g) || []) if (!v[k].includes(ph)) throw new Error(lang + ': ' + k + ' lost ' + ph);
    if (lang !== 'en' && !SAME_OK.has(k) && v[k] === enValues[k]) throw new Error(lang + ' copies the English text of ' + k);
  }
}

// 2. Plan every file before writing any.
const anchor = /^\s*"synthStudio\.[^"]+":\s*".*",?\s*$/;
const plans = LANGS.map((lang) => {
  const raw = readFileSync(abs(lang), 'utf8');
  const bom = raw.startsWith(BOM) ? BOM : '';
  const body = bom ? raw.slice(1) : raw;
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  const parsed = JSON.parse(body);
  const want = values(lang);
  const present = KEYS.filter((k) => Object.prototype.hasOwnProperty.call(parsed, 'synthStudio.' + k));
  for (const k of present) if (parsed['synthStudio.' + k] !== want[k]) throw new Error(lang + ': synthStudio.' + k + ' exists with a different value');
  if (present.length === KEYS.length) return { lang, skip: true };
  if (present.length) throw new Error(lang + ': only some plan 4 keys exist: ' + present.join(', '));
  const lines = body.split(eol);
  let at = -1;
  for (let i = 0; i < lines.length; i++) if (anchor.test(lines[i])) at = i;
  if (at < 0) throw new Error(lang + ': no synthStudio.* line');
  const indent = lines[at].match(/^\s*/)[0];
  const anchorComma = /,\s*$/.test(lines[at]);
  const added = KEYS.map((k, i) => indent + JSON.stringify('synthStudio.' + k) + ': ' + JSON.stringify(want[k]) + (i < KEYS.length - 1 || anchorComma ? ',' : ''));
  const out = lines.slice();
  if (!anchorComma) out[at] = out[at].replace(/\s*$/, ',');
  out.splice(at + 1, 0, ...added);
  const text = out.join(eol);
  const check = JSON.parse(text);
  for (const k of KEYS) if (check['synthStudio.' + k] !== want[k]) throw new Error(lang + ': ' + k + ' did not round-trip');
  return { lang, text: bom + text, dirty: isDirty(lang) };
});

// 3. Record which files carried other edits before this merge (kept from an earlier run), then write.
const todo = plans.filter((p) => !p.skip);
if (!todo.length) { console.log('all 16 files already have the 18 keys; nothing to do'); process.exit(0); }
mkdirSync(path.dirname(STATE), { recursive: true });
if (!existsSync(STATE)) writeFileSync(STATE, JSON.stringify({ dirty: todo.filter((p) => p.dirty).map((p) => p.lang) }, null, 2));
for (const p of todo) writeFileSync(abs(p.lang), p.text, 'utf8');
console.log('merged ' + todo.length + ' files; dirty before: ' + JSON.parse(readFileSync(STATE, 'utf8')).dirty.join(', '));
```

3c. Run the merge:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p4\merge-i18n.mjs
```

Expected: `merged 16 files; dirty before: ` followed by the files that already had edits from other sessions. The list may be empty.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: the last two lines are `synth-studio-speech: all checks passed` and `0`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)^(TestDesktopAuditedI18nKeysAndPlaceholders|TestDesktopUsedI18nKeysExistInAllLanguages)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'
```

Expected: two `--- PASS` lines, then `ok`.

- [ ] **Step 5: GitNexus + commit**

No existing function is edited (JSON data and a new test section), so no impact run is needed.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\p4\merge-i18n.mjs --stage; git add -- scripts/test-synth-studio-speech.mjs; git diff --cached --name-only
```

Expected: `staged 16 files; through keep-hunk: ...`, then exactly 17 paths: the 16 `ui/lang/desktop/*.json` files and `scripts/test-synth-studio-speech.mjs`.

For each file that went through keep-hunk, read `git diff --cached -- ui/lang/desktop/<lang>.json`. Its `+` lines may only be:
- the 18 `synthStudio.rs_*` lines;
- the anchor line, when the script added a comma to it.

If any other line is staged, run `git restore --staged -- <file>`, then stop and report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: a change report. A partial result is expected for JSON-only changes.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): plan 4 strings in all 16 languages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the same 17 paths, the commit summary, then `0`.

---

### Task 2: Model v5

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-model.js`:
  - `assertInstrument` :285–292;
  - insert a block before `isDrumInstrument` :294;
  - `normalizedClip` :342–352;
  - `validate` :499, :535–537, :561–563 and :573;
  - `createClip` :630–633;
  - `addTrack` :635–661;
  - the export at :792 (after Task 0; Task 0 removed 313 lines from :751 on, so the old :1105 is now :792; every other anchor below :751 is unchanged).
- Test: `scripts/test-synth-studio-speech.mjs` (`p4Model`).

- [ ] **Step 1: Write the failing test**

Check that the test file is clean (`git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE` prints `0`). Insert this function directly above `async function p4Arrange() {`:

```js
// Model v5: speech tracks and clips, ranges, errors, version handling (plan 0 model contract).
function p4Model() {
  const M = p4Load('ui/js/desktop/apps/synth-studio-model.js');
  const code = (fn) => { try { fn(); } catch (err) { return err.code || ('no code: ' + err.message); } return 'no error'; };
  const json = (x) => JSON.parse(JSON.stringify(x));
  p4assert.ok(Array.isArray(M.SPEECH_CHIPS), 'the model exports SPEECH_CHIPS');
  p4assert.deepEqual(Array.from(M.SPEECH_CHIPS), ['ti99', 'sc01', 'al2']);
  p4assert.deepEqual({ ...M.SPEECH_DEFAULTS }, { chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 });
  p4assert.equal(M.SPEECH_TEXT_MAX, 2000);
  p4assert.equal(M.isSpeechTrack({ instrument: 'speech' }), true);
  p4assert.equal(M.isSpeechTrack({ instrument: 'audio' }), false);
  p4assert.equal(M.isSpeechTrack(null), false);
  p4assert.equal(M.create('New').version, 3, 'create() stays v3');

  const base = () => {
    const p = M.create('Speech');
    const t = M.addTrack(p, 'speech');
    const c = M.createClip('speech', 0);
    c.speech = { text: 'hel-lo world', lang: 'en' };
    c.notes = [{ id: M.newID('note'), pitch: 57, start: 0, duration: 480, velocity: 0.9 }];
    t.clips.push(c);
    return { p, t, c };
  };
  const { p, t, c } = base();
  p4assert.equal(p.version, 5, 'addTrack(speech) lifts the project to v5');
  p4assert.deepEqual(t.speech, { chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 }, 'a new speech track gets the default voice');
  t.speech.speed = 1.5;
  p4assert.equal(M.SPEECH_DEFAULTS.speed, 1, 'the track voice is a copy of the defaults');
  t.speech.speed = 1;
  const valid = M.validate(p);
  p4assert.deepEqual(valid.tracks[0].clips[0].speech, { text: 'hel-lo world', lang: 'en' });
  p4assert.deepEqual(M.validate(json(valid)), valid, 'a v5 project round-trips');
  p4assert.equal(M.upgrade(valid).version, 5, 'upgrade keeps v5');
  p4assert.deepEqual(M.cloneClip(c, 960).speech, c.speech, 'cloneClip keeps the speech text');
  p4assert.equal(M.createClip('speech', 0).speech, undefined, 'a new speech clip has no text yet');

  const v2 = { version: 2, name: 'Old', tempo: 120, ppq: 480, beatsPerBar: 4, loop: { enabled: false, start: 0, end: 0 }, tracks: [], harmony: { root: 0, scale: 'major', snap: false }, scenes: [] };
  p4assert.equal(code(() => M.addTrack(v2, 'speech')), 'E_PROJECT_VERSION', 'speech needs at least a v3 project');
  const onV5 = base().p;
  M.addTrack(onV5, 'audio');
  p4assert.equal(onV5.version, 5, 'addTrack(audio) keeps a v5 project at v5');
  const onV3 = M.create('Audio');
  M.addTrack(onV3, 'audio');
  p4assert.equal(onV3.version, 4, 'addTrack(audio) still lifts v3 to v4');
  const v4 = M.validate(onV3);
  p4assert.deepEqual(M.validate(json(v4)), v4, 'a v4 project round-trips');
  p4assert.ok(!JSON.stringify(v4).includes('speech'), 'a v4 project carries no speech fields');

  const v6 = json(valid); v6.version = 6;
  p4assert.throws(() => M.validate(v6), /versions 1, 2, 3, 4 and 5/, 'version 6 is rejected');
  const v4speech = json(valid); v4speech.version = 4;
  p4assert.equal(code(() => M.validate(v4speech)), 'E_PROJECT_VERSION', 'a speech track needs v5');

  const voiceCases = [['speed', 0.49, 0.5], ['speed', 2.01, 2], ['glide', -0.01, 0], ['glide', 0.51, 0.5], ['vibratoDepth', 1.01, 1],
    ['vibratoDepth', -0.01, 0], ['vibratoRate', 0.99, 1], ['vibratoRate', 10.01, 10], ['clock', 13, 12], ['clock', -13, -12], ['clock', 1.5, 0]];
  for (const [key, bad, ok] of voiceCases) {
    const x = json(valid);
    x.tracks[0].speech[key] = bad;
    p4assert.equal(code(() => M.validate(x)), 'E_PROJECT_SPEECH', key + ' = ' + bad + ' is rejected');
    x.tracks[0].speech[key] = ok;
    p4assert.equal(M.validate(x).tracks[0].speech[key], ok, key + ' = ' + ok + ' is accepted');
  }
  const voiceBad = [['an unknown chip', (s) => { s.chip = 'c64'; }], ['a string speed', (s) => { s.speed = 'fast'; }],
    ['a missing glide', (s) => { delete s.glide; }], ['an extra key', (s) => { s.pitch = 1; }]];
  for (const [label, change] of voiceBad) {
    const x = json(valid);
    change(x.tracks[0].speech);
    p4assert.equal(code(() => M.validate(x)), 'E_PROJECT_SPEECH', 'track.speech with ' + label + ' is rejected');
  }
  const noVoice = json(valid); delete noVoice.tracks[0].speech;
  p4assert.equal(code(() => M.validate(noVoice)), 'E_PROJECT_SPEECH', 'a speech track needs track.speech');
  const nullVoice = json(valid); nullVoice.tracks[0].speech = null;
  p4assert.equal(code(() => M.validate(nullVoice)), 'E_PROJECT_SPEECH', 'track.speech must be an object');
  const misplaced = base().p;
  M.addTrack(misplaced, 'user-test').speech = { ...M.SPEECH_DEFAULTS };
  p4assert.equal(code(() => M.validate(misplaced)), 'E_PROJECT_SPEECH', 'only speech tracks carry track.speech');

  const clipCase = (speech) => { const x = json(valid); x.tracks[0].clips[0].speech = speech; return x; };
  const lf = String.fromCharCode(10);
  p4assert.deepEqual(M.validate(clipCase({ text: 'hallo' })).tracks[0].clips[0].speech, { text: 'hallo', lang: 'en' }, 'lang defaults to en');
  p4assert.equal(M.validate(clipCase({ text: 'a'.repeat(2000), lang: 'de' })).tracks[0].clips[0].speech.text.length, 2000, '2000 characters are allowed');
  p4assert.ok(M.validate(clipCase({ text: 'one' + lf + 'two' })).tracks[0].clips[0].speech.text.includes(lf), 'a line break is allowed');
  p4assert.equal(M.validate(clipCase({ text: '' })).tracks[0].clips[0].speech.text, '', 'empty text is allowed');
  const clipBad = [['2001 characters', { text: 'a'.repeat(2001) }], ['a tab', { text: 'a' + String.fromCharCode(9) + 'b' }],
    ['0x1F', { text: 'a' + String.fromCharCode(0x1f) }], ['0x7F', { text: 'a' + String.fromCharCode(0x7f) }], ['lang fr', { text: 'bonjour', lang: 'fr' }],
    ['no text', { lang: 'en' }], ['a number text', { text: 5 }], ['an extra key', { text: 'x', lang: 'en', voice: 'x' }], ['a string', 'hello']];
  for (const [label, speech] of clipBad) p4assert.equal(code(() => M.validate(clipCase(speech))), 'E_PROJECT_SPEECH', 'clip.speech with ' + label + ' is rejected');

  const onMelodic = base().p;
  const u = M.addTrack(onMelodic, 'user-test');
  const uc = M.createClip('user-test', 0); uc.speech = { text: 'x', lang: 'en' }; u.clips.push(uc);
  p4assert.equal(code(() => M.validate(onMelodic)), 'E_PROJECT_SPEECH', 'speech text lives only on speech tracks');
  const v4clip = M.create('V4'); M.addTrack(v4clip, 'audio');
  const v4u = M.addTrack(v4clip, 'user-test');
  const v4c = M.createClip('user-test', 0); v4c.speech = { text: 'x', lang: 'en' }; v4u.clips.push(v4c);
  p4assert.equal(code(() => M.validate(v4clip)), 'E_PROJECT_FIELD_UNKNOWN', 'clip.speech is unknown before v5');
  const both = base().p;
  M.addTrack(both, 'audio').clips.push({ id: M.newID('clip'), name: 'A', start: 0, length: 1920, notes: [], controllers: [],
    audio: { kind: 'rb338', song: Buffer.from('rb338-song').toString('base64'), mode: 'song', start: 0, end: 1920, frames: 88200 }, speech: { text: 'x', lang: 'en' } });
  p4assert.equal(code(() => M.validate(both)), 'E_PROJECT_SPEECH', 'an audio clip cannot carry speech text');

  const many = M.create('Many');
  for (let i = 0; i < 14; i++) M.addTrack(many, 'user-test');
  M.addTrack(many, 'speech');
  p4assert.equal(code(() => M.addTrack(many, 'speech')), 'E_PROJECT_LIMIT', 'speech tracks count toward the 15 melodic tracks');
}

```

Inside `p4Arrange`, insert this line directly above `  // p4Arrange: later plan 4 tasks add their checks above this line.`:

```js
  p4Model();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: the output contains `AssertionError [ERR_ASSERTION]: the model exports SPEECH_CHIPS`, then `1`.

- [ ] **Step 3: Implement**

3a. Impact (before any edit):

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($s in 'assertInstrument','normalizedClip','validate','createClip','addTrack') { node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact $s --direction upstream --repo . }
```

`validate`, `createClip` and `addTrack` are generic names. If a result is UNKNOWN, empty or resolves outside `synth-studio-model.js`, confirm with:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($p in 'M\.validate\(','M\.addTrack\(','M\.createClip\(','Model\.addTrack\(') { "$p " + (Select-String -Path ui\js\desktop\apps\*.js,scripts\*.mjs -Pattern $p | Measure-Object).Count }
```

Expected: non-zero counts for each pattern. Expect HIGH risk for `validate` and `addTrack`. Report the risk and continue.

3b. Shared-file check: `git diff --quiet -- ui/js/desktop/apps/synth-studio-model.js; $LASTEXITCODE`. Note the result for Step 5. Task 0 has already committed the split, so the model is the 793-line file and the line numbers below (:285 to :663 and the export at :792) are the ones to use.

3c. In `synth-studio-model.js`, `assertInstrument` (:285–286). Replace:

```js
    function assertInstrument(value, version = 3) {
        if (value === 'audio' && version >= 4) return value;
```

with:

```js
    function assertInstrument(value, version = 3) {
        if (value === 'audio' && version >= 4) return value;
        if (value === 'speech') {
            if (version >= 5) return value;
            throw error('E_PROJECT_VERSION', 'Speech tracks require project version 5.');
        }
```

3d. Insert this block directly above `    function isDrumInstrument(value) {` (:294):

```js
    // Retro Speech (plan 4): project version 5 adds speech tracks (track.speech, the voice) and the
    // text their clips sing (clip.speech). Every speech failure is E_PROJECT_SPEECH.
    const SPEECH_CHIPS = Object.freeze(['ti99', 'sc01', 'al2']);
    const SPEECH_DEFAULTS = Object.freeze({ chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 });
    const SPEECH_TEXT_MAX = 2000;
    const speechKeys = ['chip', 'speed', 'glide', 'vibratoDepth', 'vibratoRate', 'clock'];
    const isSpeechTrack = track => !!track && track.instrument === 'speech';

    function speechError(message) { return error('E_PROJECT_SPEECH', message); }
    function speechObject(value, label, keys) {
        try { return plainObject(value, label, keys); }
        catch (cause) { throw speechError(cause.message); }
    }
    function speechNumber(value, label, min, max, integer = false) {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
            throw speechError(`${label} must be ${integer ? 'an integer' : 'a number'} from ${min} to ${max}.`);
        }
        return value;
    }
    function normalizedSpeech(source) {
        const speech = speechObject(source, 'track.speech', speechKeys);
        for (const key of speechKeys) {
            if (!Object.prototype.hasOwnProperty.call(speech, key)) throw speechError(`track.speech.${key} is required.`);
        }
        if (!SPEECH_CHIPS.includes(speech.chip)) throw speechError('track.speech.chip must be ti99, sc01 or al2.');
        return {
            chip: speech.chip,
            speed: speechNumber(speech.speed, 'track.speech.speed', 0.5, 2),
            glide: speechNumber(speech.glide, 'track.speech.glide', 0, 0.5),
            vibratoDepth: speechNumber(speech.vibratoDepth, 'track.speech.vibratoDepth', 0, 1),
            vibratoRate: speechNumber(speech.vibratoRate, 'track.speech.vibratoRate', 1, 10),
            clock: speechNumber(speech.clock, 'track.speech.clock', -12, 12, true)
        };
    }
    function normalizedSpeechClip(source) {
        const speech = speechObject(source, 'clip.speech', ['text', 'lang']);
        if (!Object.prototype.hasOwnProperty.call(speech, 'text')) throw speechError('clip.speech.text is required.');
        if (typeof speech.text !== 'string' || speech.text.length > SPEECH_TEXT_MAX) {
            throw speechError(`clip.speech.text must be a string of at most ${SPEECH_TEXT_MAX} characters.`);
        }
        for (let i = 0; i < speech.text.length; i++) {
            const c = speech.text.charCodeAt(i);
            if ((c < 0x20 && c !== 0x0a) || c === 0x7f) throw speechError('clip.speech.text must not contain control characters other than line breaks.');
        }
        const lang = speech.lang === undefined ? 'en' : speech.lang;
        if (lang !== 'en' && lang !== 'de') throw speechError('clip.speech.lang must be en or de.');
        return { text: speech.text, lang };
    }

```

3e. `normalizedClip` (:342–343). Replace:

```js
    function normalizedClip(source, ids, totals, allowAudio = true) {
        const clip = plainObject(source, 'clip', allowAudio ? [...clipKeys, 'audio'] : clipKeys);
```

with:

```js
    function normalizedClip(source, ids, totals, allowAudio = true, allowSpeech = true) {
        const clip = plainObject(source, 'clip', [...clipKeys, ...(allowAudio ? ['audio'] : []), ...(allowSpeech ? ['speech'] : [])]);
```

Then replace (:352):

```js
        if (clip.audio !== undefined) result.audio = normalizedAudio(clip.audio);
```

with:

```js
        if (clip.audio !== undefined) result.audio = normalizedAudio(clip.audio);
        if (clip.speech !== undefined) result.speech = normalizedSpeechClip(clip.speech);
        if (result.audio && result.speech) throw error('E_PROJECT_SPEECH', 'An audio clip cannot carry speech text.');
```

3f. `validate` :499. Replace:

```js
        if (![1, 2, 3, 4].includes(version)) throw error('E_PROJECT_VERSION', 'Only Synth Studio project versions 1, 2, 3 and 4 are supported.');
```

with:

```js
        if (![1, 2, 3, 4, 5].includes(version)) throw error('E_PROJECT_VERSION', 'Only Synth Studio project versions 1, 2, 3, 4 and 5 are supported.'); // v5: Retro Speech
```

3g. `validate` :535–536. Replace:

```js
        result.tracks = tracks.map(sourceTrack => {
            const trackKeysV = version >= 3 ? [...trackKeys,'automation','fx'] : version === 2 ? [...trackKeys,'automation'] : trackKeys;
```

with:

```js
        result.tracks = tracks.map(sourceTrack => {
            if (version < 5 && sourceTrack && sourceTrack.instrument === 'speech') throw error('E_PROJECT_VERSION', 'Speech tracks require project version 5.');
            const trackKeysV = version >= 5 ? [...trackKeys,'automation','fx','speech'] : version >= 3 ? [...trackKeys,'automation','fx'] : version === 2 ? [...trackKeys,'automation'] : trackKeys;
```

3h. `validate` :561–564. Replace:

```js
                clips: clips.map(sourceClip => normalizedClip(sourceClip, ids, totals, version >= 4)),
                ...(version >= 2 ? {automation: normalizedAutomation(required(track,'automation','track'),totals,version)} : {}),
                ...(version >= 3 ? {fx: normalizedFx(required(track,'fx','track'))} : {})
            };
```

with:

```js
                clips: clips.map(sourceClip => normalizedClip(sourceClip, ids, totals, version >= 4, version >= 5)),
                ...(version >= 2 ? {automation: normalizedAutomation(required(track,'automation','track'),totals,version)} : {}),
                ...(version >= 3 ? {fx: normalizedFx(required(track,'fx','track'))} : {}),
                ...(track.speech !== undefined ? {speech: normalizedSpeech(track.speech)} : {})
            };
```

3i. `validate` :573. Replace:

```js
        const drumTracks = result.tracks.filter(track => isDrumInstrument(track.instrument)).length;
```

with:

```js
        for (const track of result.tracks) {
            if (isSpeechTrack(track) !== !!track.speech) throw error('E_PROJECT_SPEECH', 'Speech tracks need their speech settings, and only speech tracks carry them.');
            for (const clip of track.clips) if (clip.speech && !isSpeechTrack(track)) throw error('E_PROJECT_SPEECH', 'Speech text lives only on clips of speech tracks.');
        }
        const drumTracks = result.tracks.filter(track => isDrumInstrument(track.instrument)).length;
```

3j. `createClip` :631. Replace:

```js
    function createClip(instrument, start = 0) {
        assertInstrument(instrument);
```

with:

```js
    function createClip(instrument, start = 0) {
        assertInstrument(instrument, instrument === 'speech' ? 5 : 3);
```

3k. `addTrack` :637–638. Replace:

```js
        assertInstrument(instrument, instrument === 'audio' ? 4 : project.version);
        if (instrument === 'audio' && project.version < 3) throw error('E_PROJECT_VERSION', 'Audio tracks require project version 3 or later.');
```

with:

```js
        assertInstrument(instrument, instrument === 'audio' ? 4 : instrument === 'speech' ? 5 : project.version);
        if (instrument === 'audio' && project.version < 3) throw error('E_PROJECT_VERSION', 'Audio tracks require project version 3 or later.');
        if (instrument === 'speech' && project.version < 3) throw error('E_PROJECT_VERSION', 'Speech tracks require project version 3 or later.');
```

Then replace (:656–658):

```js
            clips: []
        };
        if (instrument === 'audio') project.version = 4;
```

with:

```js
            clips: [],
            ...(instrument === 'speech' ? {speech: {...SPEECH_DEFAULTS}} : {})
        };
        if (instrument === 'audio') project.version = Math.max(project.version, 4);
        if (instrument === 'speech') project.version = 5;
```

3l. Export (:792). Replace:

```js
    return { PPQ, BAR, SCALES, newID: randomId, create, validate, upgrade, addTrack, defaultParamsFor, defaultInsertsFor, createClip, patterns, patternById, demo, template, events, endTick, clone, cloneClip, history, FX_TYPES, MASTER_DEFAULTS, MAX_INSERTS, insertSpec };
```

with:

```js
    return { PPQ, BAR, SCALES, newID: randomId, create, validate, upgrade, addTrack, defaultParamsFor, defaultInsertsFor, createClip, patterns, patternById, demo, template, events, endTick, clone, cloneClip, history, FX_TYPES, MASTER_DEFAULTS, MAX_INSERTS, insertSpec, SPEECH_CHIPS, SPEECH_DEFAULTS, SPEECH_TEXT_MAX, isSpeechTrack };
```

3m. Check that the existing backslash-u escape at :225 survived. The output must be `1`:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $bs=[char]92; (Select-String -Path ui\js\desktop\apps\synth-studio-model.js -SimpleMatch -Pattern ($bs+'u0000-'+$bs+'u001f'+$bs+'u007f')).Count
```

Expected: `1`.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; $LASTEXITCODE
```

Expected: every script in the chain passes (including `synth studio audio clips ok` and `synth-studio-sid: all checks passed`). The last two lines are `synth-studio-speech: all checks passed` and `0`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget$' -count=1 -v | Select-String -Pattern 'synth-studio-model|^(--- |ok|FAIL)'
```

Expected: no `synth-studio-model` line, then `--- PASS` and `ok` (the model has about 870 lines; Task 0 already brought it under 1100). If the test lists other files, Task 0 Step 4 reported them: note them and go on.

- [ ] **Step 5: GitNexus + commit**

Stage `ui/js/desktop/apps/synth-studio-model.js` with the shared-file protocol (marker `speech|Speech`). If it was clean in 3b, use `git add -- <file>`. Then `git add -- scripts/test-synth-studio-speech.mjs`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: exactly the two paths, then the change report (partial is expected).

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): project model v5 with speech tracks and clips" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the two paths, the commit summary, then `0`.

---

### Task 3: Audio engine and stems

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-audio.js`:
  - the track literal :117–129 and the clip copy :171 in `normalizeProject`;
  - `allEvents` :206–207;
  - a new helper above `seedState` :257;
  - `create` :391;
  - `play` :703–704;
  - `renderWav` :1052 and :1089–1091.
- Modify: `ui/js/desktop/apps/synth-studio-export.js` :146 (`renderStems`).
- Test: `scripts/test-synth-studio-speech.mjs` (`p4Audio`).

- [ ] **Step 1: Write the failing test**

Check that the test file is clean, then insert above `async function p4Arrange() {`:

```js
// Audio engine: a speech clip with notes is one audio event fed by speechBuffer(track, clip, timing); stems pass the resolver.
async function p4Audio() {
  const M = p4Load('ui/js/desktop/apps/synth-studio-model.js');
  const created = [], timers = [], buses = new Map();
  class FakeParam { constructor(v = 0) { this.value = v; } cancelScheduledValues() {} setValueAtTime(v) { this.value = v; } setTargetAtTime(v) { this.value = v; } }
  class FakeNode {
    constructor() { this.gain = new FakeParam(); this.calls = []; }
    connect(target) { this.target = target; return this; }
    disconnect() {}
    start(...args) { this.calls.push(['start', ...args]); }
    stop(...args) { this.calls.push(['stop', ...args]); }
  }
  let sandbox = null;
  class FakeAudioContext {
    constructor() { this.currentTime = 0; this.state = 'suspended'; this.destination = new FakeNode(); sandbox.__ctx = this; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    close() { return Promise.resolve(); }
    createBufferSource() { const node = new FakeNode(); created.push(node); return node; }
  }
  class FakeOfflineContext {
    constructor(_channels, _frames, rate) { this.currentTime = 0; this.rate = rate; this.destination = new FakeNode(); }
    createBufferSource() { const node = new FakeNode(); created.push(node); return node; }
    async startRendering() { return { length: 4, sampleRate: this.rate, getChannelData: () => new Float32Array(4) }; }
  }
  const voices = {
    DEFAULT_PARAMS: { tone: 0.5, reverb: 0, release: 0 },
    clamp(value, min, max, fallback) { const n = Number(value); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback; },
    operatorsFor() { return []; },
    voiceReleaseSeconds() { return 0.008; },
    makeMix() { return { master: { gain: new FakeParam(0.78) } }; },
    createTrackBus(_c, _m, track) { const bus = { input: new FakeNode() }; buses.set(track.id, bus); return bus; },
    updateTrackBus() {},
    updateTrackParameter() {},
    scheduleMetronome() {},
    createVoice() { throw new Error('speech clips must not create voices'); },
    disposeVoice() {},
    releaseVoice() {},
    makeTrackState() { return { voices: new Set(), pending: [], sustain: false, bend: 0, mod: 0 }; },
    applyController() {},
    releaseTrackState() {}
  };
  sandbox = {
    console, Blob, AudioContext: FakeAudioContext, OfflineAudioContext: FakeOfflineContext,
    setInterval(callback, delay) { const timer = { callback, delay, cleared: false }; timers.push(timer); return timer; },
    clearInterval(timer) { if (timer) timer.cleared = true; }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = p4vm.createContext(sandbox);
  ctx.SynthStudioVoices = voices;
  p4vm.runInContext(p4Text('ui/js/desktop/apps/synth-studio-audio.js'), ctx);
  const Audio = ctx.SynthStudioAudio;

  const p = M.create('Speech audio');
  p.tempo = 120;
  const t = M.addTrack(p, 'speech');
  const sung = M.createClip('speech', 1920);
  sung.speech = { text: 'hel-lo', lang: 'en' };
  sung.notes = [{ id: M.newID('note'), pitch: 60, start: 0, duration: 480, velocity: 0.8 }, { id: M.newID('note'), pitch: 62, start: 480, duration: 480, velocity: 0.8 }];
  const empty = M.createClip('speech', 3840);
  empty.speech = { text: 'nothing', lang: 'en' };
  t.clips.push(sung, empty);
  M.validate(p);

  const prep = Audio.prepareRender(p);
  const own = prep.events.filter((e) => e.track && e.track.id === t.id);
  p4assert.deepEqual(own.map((e) => e.type), ['audio'], 'a speech clip with notes is one audio event, without note events; an empty one is skipped');
  p4assert.equal(own[0].clip.id, sung.id);
  p4assert.equal(own[0].tick, 1920, 'the speech event sits at clip.start');
  p4assert.deepEqual(own[0].track.speech, t.speech, 'normalizeProject keeps track.speech');
  p4assert.deepEqual(own[0].clip.speech, sung.speech, 'normalizeProject keeps clip.speech');

  const calls = [];
  const buffer = { duration: 10 };
  const speechBuffer = (track, clip, timing) => { calls.push([track.id, clip.id, timing.tempo, timing.ppq]); return buffer; };
  const player = Audio.create({ audioBuffer: () => { throw new Error('speech clips must not use audioBuffer'); }, speechBuffer });
  player.setVolume(0);
  const before = timers.length;
  created.length = 0;
  const pending = player.play(p, 0);
  for (let i = 0; i < 12 && timers.length === before; i++) await Promise.resolve();
  const timer = timers.at(-1);
  p4assert.ok(timer, 'play installs its timer');
  sandbox.__ctx.currentTime = 4.5;
  timer.callback();
  p4assert.deepEqual(calls, [[t.id, sung.id, 120, 480]], 'play asks speechBuffer with the project timing');
  p4assert.equal(created.length, 1, 'one buffer source for the speech clip');
  p4assert.equal(created[0].target, buses.get(t.id).input, 'the speech clip feeds its track bus');
  player.stop();
  await pending;

  calls.length = 0;
  created.length = 0;
  await Audio.renderWav(p, { speechBuffer });
  p4assert.deepEqual(calls, [[t.id, sung.id, 120, 480]], 'renderWav asks speechBuffer with the project timing');
  p4assert.equal(created.length, 1, 'renderWav starts the speech buffer');

  const exportCtx = p4vm.createContext({ console, TextEncoder, Blob, Uint8Array, Date });
  exportCtx.window = exportCtx;
  exportCtx.globalThis = exportCtx;
  const opts = [];
  exportCtx.SynthStudioModel = M;
  exportCtx.SynthStudioAudio = { renderWav: async (_p, o) => { opts.push(o); return new Blob(['x']); } };
  p4vm.runInContext(p4Text('ui/js/desktop/apps/synth-studio-export.js'), exportCtx);
  const files = await exportCtx.SynthStudioExport.renderStems(p, { audioBuffer: () => null, speechBuffer });
  p4assert.equal(files.length, 1, 'the speech track is a stem');
  p4assert.equal(opts[0].speechBuffer, speechBuffer, 'the speech resolver reaches renderWav');
}

```

Inside `p4Arrange`, insert above the anchor comment:

```js
  await p4Audio();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `AssertionError [ERR_ASSERTION]: a speech clip with notes is one audio event, without note events; an empty one is skipped` (the actual list is `noteOn`/`noteOff` events), then `1`.

- [ ] **Step 3: Implement**

3a. Impact:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($s in 'normalizeProject','allEvents','renderWav','renderStems') { node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact $s --direction upstream --repo . }; (Select-String -Path ui\js\desktop\apps\*.js -Pattern 'SynthStudioAudio\.(create|renderWav)\(' | Measure-Object).Count
```

Expected: the impact reports, then a count of at least 3. `create` is too generic for impact; that count stands in for it.

3b. Shared-file check for `synth-studio-audio.js` and `synth-studio-export.js`.

3c. `synth-studio-audio.js`, track literal (:127–129). Replace:

```js
        clips: [],
        automation: []
      };
```

with:

```js
        clips: [],
        automation: []
      };
      if (source.speech && typeof source.speech === "object") track.speech = source.speech;
```

3d. Clip copy (:171). Replace:

```js
        if (input.audio && typeof input.audio === "object") clip.audio = input.audio;
```

with:

```js
        if (input.audio && typeof input.audio === "object") clip.audio = input.audio;
        if (input.speech && typeof input.speech === "object") clip.speech = input.speech;
```

3e. `allEvents` (:206–207). Replace:

```js
      for (const clip of track.clips) {
        for (const note of clip.notes) {
```

with:

```js
      for (const clip of track.clips) {
        // Retro Speech: a speech clip plays as one rendered buffer; its notes are sung, not voiced. Empty clips stay silent (P11).
        if (track.instrument === "speech") { if (clip.notes.length) events.push({ type: "audio", tick: clip.start, track, clip }); continue; }
        for (const note of clip.notes) {
```

3f. Insert directly above `  function seedState(events, info, startTick) {` (:257):

```js
  // The buffer of an audio event: speech clips come from the speech resolver (keyed by voice, text, notes and
  // timing), every other clip from the audio clip resolver.
  function clipAudioBuffer(event, info, audioBuffer, speechBuffer) {
    if (event.track.instrument === "speech") return speechBuffer ? speechBuffer(event.track, event.clip, { tempo: info.tempo, ppq: info.ppq }) : null;
    return audioBuffer ? audioBuffer(event.clip) : null;
  }

```

3g. `create` (:391). Replace:

```js
    const audioBuffer = typeof options?.audioBuffer === "function" ? options.audioBuffer : null;
```

with:

```js
    const audioBuffer = typeof options?.audioBuffer === "function" ? options.audioBuffer : null;
    const speechBuffer = typeof options?.speechBuffer === "function" ? options.speechBuffer : null;
```

3h. `play` (:703–704). Replace:

```js
            if (!audioBuffer || !isAudible(event.track, anySolo)) return;
            const buffer = audioBuffer(event.clip);
```

with:

```js
            if (!(event.track.instrument === "speech" ? speechBuffer : audioBuffer) || !isAudible(event.track, anySolo)) return;
            const buffer = clipAudioBuffer(event, info, audioBuffer, speechBuffer);
```

3i. `renderWav` (:1052). Replace:

```js
    const audioBuffer = typeof renderOptions?.audioBuffer === "function" ? renderOptions.audioBuffer : null;
```

with:

```js
    const audioBuffer = typeof renderOptions?.audioBuffer === "function" ? renderOptions.audioBuffer : null;
    const speechBuffer = typeof renderOptions?.speechBuffer === "function" ? renderOptions.speechBuffer : null;
```

Then replace (:1089–1091):

```js
        if (!audioBuffer || !isAudible(event.track, anySolo)) continue;
        const position = event.clip.start + (event.offsetTicks || 0);
        startAudioSource(context, buses.get(event.track.id), audioBuffer(event.clip), event, at, secPerTick, looping ? (endTick - position) * secPerTick : Infinity);
```

with:

```js
        if (!(event.track.instrument === "speech" ? speechBuffer : audioBuffer) || !isAudible(event.track, anySolo)) continue;
        const position = event.clip.start + (event.offsetTicks || 0);
        startAudioSource(context, buses.get(event.track.id), clipAudioBuffer(event, info, audioBuffer, speechBuffer), event, at, secPerTick, looping ? (endTick - position) * secPerTick : Infinity);
```

3j. `synth-studio-export.js` (:146). Replace:

```js
            const blob = await audio.renderWav(stemProject(project, track.id), { audioBuffer: options.audioBuffer });
```

with:

```js
            const blob = await audio.renderWav(stemProject(project, track.id), { audioBuffer: options.audioBuffer, speechBuffer: options.speechBuffer });
```

3k. Check that the backslash-u escape in the export file survived (`$bs=[char]92; (Select-String -Path ui\js\desktop\apps\synth-studio-export.js -SimpleMatch -Pattern ($bs+'u0000-'+$bs+'u001f')).Count` prints `1`).

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; $LASTEXITCODE
```

Expected: the whole chain passes (including `synth studio audio clips ok`), and the last lines are `synth-studio-speech: all checks passed` and `0`.

- [ ] **Step 5: GitNexus + commit**

Stage `ui/js/desktop/apps/synth-studio-audio.js` and `ui/js/desktop/apps/synth-studio-export.js` with the shared-file protocol (marker `speech|Speech`). Then `git add -- scripts/test-synth-studio-speech.mjs`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: exactly the three paths, then the change report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): play and render speech clips in the audio engine" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the three paths, the commit summary, `0`.

---

### Task 4: MIDI export

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-midi.js` :152–156 (`approximateGM`).
- Test: `scripts/test-synth-studio-speech.mjs` (`p4Midi`).

- [ ] **Step 1: Write the failing test**

Check that the test file is clean, then insert above `async function p4Arrange() {`:

```js
// MIDI export: a speech track exports its notes on GM program 54 (Synth Voice).
function p4Midi() {
  const M = p4Load('ui/js/desktop/apps/synth-studio-model.js');
  class FakeTrack {
    constructor() { this.instrument = { number: -1 }; this.notes = []; }
    addNote(n) { this.notes.push(n); }
    addPitchBend() {}
    addCC() {}
  }
  class FakeMidi {
    constructor() { this.header = { setTempo() {}, update() {} }; this.tracks = []; }
    addTrack() { const t = new FakeTrack(); this.tracks.push(t); return t; }
    toArray() { return this; }
  }
  const restore = p4Swap({ SynthStudioModel: M, SynthStudioMidiLib: { Midi: FakeMidi } });
  try {
    const MIDI = p4Load('ui/js/desktop/apps/synth-studio-midi.js');
    const p = M.create('Midi');
    M.addTrack(p, 'user-test');
    const s = M.addTrack(p, 'speech');
    const c = M.createClip('speech', 0);
    c.notes = [{ id: M.newID('note'), pitch: 64, start: 0, duration: 240, velocity: 0.7 }];
    s.clips.push(c);
    const out = MIDI.exportFile(p);
    p4assert.deepEqual(out.tracks.map((t) => t.instrument.number), [4, 54], 'speech exports as GM 54 (Synth Voice)');
    p4assert.equal(out.tracks[1].notes.length, 1, 'the speech notes are exported');
  } finally {
    restore();
  }
}

```

Inside `p4Arrange`, insert above the anchor comment:

```js
  p4Midi();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `AssertionError [ERR_ASSERTION]: speech exports as GM 54 (Synth Voice)` (the actual list is `[4, 4]`), then `1`.

- [ ] **Step 3: Implement**

3a. Impact:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "approximateGM" --direction upstream --repo .; (Select-String -Path ui\js\desktop\apps\synth-studio-midi.js -Pattern 'approximateGM\(' | Measure-Object).Count
```

Expected: the impact report, then `2` (the definition and one call in `exportFile`).

3b. Shared-file check for `synth-studio-midi.js`.

3c. Replace (:152–153):

```js
    function approximateGM(instrument) {
        const match = /^gm-(\d{1,3})$/.exec(instrument);
```

with:

```js
    function approximateGM(instrument) {
        if (instrument === 'speech') return 54; // Retro Speech: GM 54, Synth Voice
        const match = /^gm-(\d{1,3})$/.exec(instrument);
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `synth-studio-speech: all checks passed`, then `0`.

- [ ] **Step 5: GitNexus + commit**

Stage `ui/js/desktop/apps/synth-studio-midi.js` with the shared-file protocol (marker `speech|Speech`). Then `git add -- scripts/test-synth-studio-speech.mjs`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: the two paths, then the change report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): export speech tracks to MIDI as GM 54" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the two paths, the commit summary, `0`.

---

### Task 5: Speech host

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-speech-host.js` (about 360 lines).
- Test: `scripts/test-synth-studio-speech.mjs` (`p4Host`).

- [ ] **Step 1: Write the failing test**

Check that the test file is clean, then insert above `async function p4Arrange() {`:

```js
// Speech host: contract constants, P25 keys, the clip cache (ready, empty, too_long, retry, prune, retain) and
// the default render path through a FlakyWorker (first render traps with code 21, the retry renders).
async function p4Host() {
  for (const [name, file] of [['Abi', 'abi'], ['Lexicon', 'lexicon'], ['Text', 'text'], ['Chips', 'chips'], ['Ti99', 'ti99'], ['Pitch', 'pitch'], ['Score', 'score']]) {
    if (!globalThis['SynthStudioSpeech' + name]) globalThis['SynthStudioSpeech' + name] = p4Load('ui/js/desktop/apps/synth-studio-speech-' + file + '.js');
  }
  const Abi = globalThis.SynthStudioSpeechAbi;
  const Host = p4Load('ui/js/desktop/apps/synth-studio-speech-host.js');
  const M = p4Load('ui/js/desktop/apps/synth-studio-model.js');
  p4assert.equal(Host.RATE, 44100);
  p4assert.deepEqual({ ...Host.LIMITS }, { clipSeconds: 180, liveHeadSeconds: 4, voices: 4, debounceMs: 150, idleMs: 30000, cursorResetMs: 2000, crossfadeMs: 10, chordMs: 30 });
  p4assert.ok(Object.isFrozen(Host.ASSETS), 'ASSETS is frozen');
  p4assert.equal(Host.ASSETS.wasm, '/js/vendor/speech/speech.wasm');
  p4assert.equal(Host.ASSETS.roms.al2, '/js/vendor/speech/roms/sp0256a-al2.bin');
  p4assert.equal(Host.ASSETS.worker, '/js/desktop/apps/synth-studio-speech-worker.js');
  p4assert.deepEqual({ ...Host.VOICE_DEFAULTS }, { ...M.SPEECH_DEFAULTS }, 'the host and model voice defaults agree');
  p4assert.ok(Host.versioned('/x.js').startsWith('/x.js?v='), 'versioned adds the build version');
  p4assert.equal(Host.VERSION().dict, 'pending', 'the dictionary is pending before it loads');
  p4assert.deepEqual(Object.keys(Host.VERSION()), ['engine', 'lexicon', 'text', 'chips', 'ti99', 'score', 'dict'], 'the clip key carries every module version, Lexicon.VERSION included');

  // P25 keys.
  const timing = { tempo: 120, ppq: 480 };
  const mk = () => {
    const p = M.create('Keys');
    const t = M.addTrack(p, 'speech');
    const c = M.createClip('speech', 0);
    c.speech = { text: 'hel-lo world', lang: 'en' };
    c.notes = [{ id: 'n1', pitch: 60, start: 0, duration: 480, velocity: 0.8 }, { id: 'n2', pitch: 64, start: 480, duration: 480, velocity: 0.8 }];
    t.clips.push(c);
    return { p, t, c };
  };
  const a = mk();
  const key = Host.clipKey(a.t, a.c, timing);
  p4assert.ok(key.startsWith('["speech",'), 'the P25 key starts with "speech"');
  const same = (change, label) => { const x = mk(); change(x); p4assert.equal(Host.clipKey(x.t, x.c, x.timing || timing), key, label + ' keeps the key'); };
  const differs = (change, label) => { const x = mk(); change(x); p4assert.notEqual(Host.clipKey(x.t, x.c, x.timing || timing), key, label + ' changes the key'); };
  same((x) => { x.c.start = 1920; x.c.name = 'Other'; x.c.id = 'c-other'; x.c.notes.forEach((n) => { n.id = 'z' + n.id; }); }, 'clip start, name and ids');
  same((x) => { x.c.notes.reverse(); }, 'the note order');
  same((x) => { x.t.name = 'Renamed'; x.t.volume = 0.2; x.t.mute = true; }, 'track name, volume and mute');
  differs((x) => { x.c.speech.text = 'good-bye'; }, 'the text');
  differs((x) => { x.c.speech.lang = 'de'; }, 'the language');
  differs((x) => { x.c.notes[0].pitch = 61; }, 'a pitch');
  differs((x) => { x.c.notes[0].duration = 240; }, 'a duration');
  differs((x) => { x.c.notes[0].velocity = 0.5; }, 'a velocity');
  differs((x) => { x.c.notes[1].start = 960; }, 'a note start');
  differs((x) => { x.c.controllers.push({ tick: 0, type: 'bend', value: 0.5 }); }, 'a controller');
  differs((x) => { x.c.length = 3840; }, 'the clip length');
  differs((x) => { x.timing = { tempo: 100, ppq: 480 }; }, 'the tempo');
  for (const k of ['chip', 'speed', 'glide', 'vibratoDepth', 'vibratoRate', 'clock']) {
    differs((x) => { x.t.speech[k] = k === 'chip' ? 'sc01' : x.t.speech[k] + (k === 'clock' ? 1 : 0.1); }, 'voice.' + k);
  }
  p4assert.equal(Host.clipKey({ instrument: 'user-test' }, a.c, timing), '', 'only speech tracks have keys');
  const r = Host.renderInputs(a.t, a.c, timing);
  p4assert.deepEqual(Object.keys(r.voice), ['chip', 'speed', 'glide', 'vibratoDepth', 'vibratoRate', 'clock'], 'the voice keeps the canonical key order');
  p4assert.deepEqual([r.text, r.lang, r.length, r.tempo, r.ppq], ['hel-lo world', 'en', 1920, 120, 480]);
  p4assert.deepEqual(r.notes.map((n) => [n.start, n.pitch]), [[0, 60], [480, 64]]);

  // The clip cache with injected deps.
  let renders = 0, failNext = 0;
  const deps = {
    settle: () => Promise.resolve(),
    prepareInputs: async (x) => ({ chip: x.voice.chip, clock: x.voice.clock, voices: [[{ time: 0, kind: Abi.EV.STOP }]], frames: Math.round(x.length * 60 / (x.tempo * x.ppq) * 44100), trim: 0 }),
    render: async (req) => {
      renders++;
      if (failNext > 0) { failNext--; throw Object.assign(new Error('render failed'), { code: 31 }); }
      return { pcm: new Float32Array(4), frames: req.frames, peak: 0.5 };
    },
    makeBuffer: (out) => ({ length: out.frames, numberOfChannels: 1, sampleRate: 44100 })
  };
  const clips = Host.createClips(deps);
  p4assert.equal(clips.KEEP_UNUSED, 4);
  const x1 = mk();
  p4assert.equal(clips.state(x1.t, x1.c, timing), 'none');
  const ready = [];
  await clips.prepare(x1.p, (c) => ready.push(c.id), 'w1');
  p4assert.equal(clips.state(x1.t, x1.c, timing), 'ready');
  p4assert.equal(clips.buffer(x1.t, x1.c, timing).length, 88200, 'a one-bar clip at 120 BPM is 2 s');
  p4assert.deepEqual(ready, [x1.c.id], 'onReady names the rendered clip');
  await clips.prepare(x1.p, null, 'w1');
  p4assert.equal(renders, 1, 'a cached clip is not rendered again');
  const e = mk();
  e.c.notes = [];
  await clips.prepare(e.p, null, 'w2');
  p4assert.equal(clips.state(e.t, e.c, timing), 'empty');
  p4assert.equal(renders, 1, 'an empty clip is never rendered (P11)');
  const L = mk();
  L.p.tempo = 40;
  L.c.length = 57920;
  await clips.prepare(L.p, null, 'w3');
  p4assert.equal(clips.state(L.t, L.c, { tempo: 40, ppq: 480 }), 'too_long', '57920 ticks at 40 BPM are 181 s');
  p4assert.equal(renders, 1, 'a clip over 180 s is not rendered');
  L.c.length = 57600;
  await clips.prepare(L.p, null, 'w3');
  p4assert.equal(clips.state(L.t, L.c, { tempo: 40, ppq: 480 }), 'ready', '180 s exactly still renders');
  failNext = 1;
  const f = mk();
  f.c.speech.text = 'retry me';
  await clips.prepare(f.p, null, 'w4');
  p4assert.equal(clips.state(f.t, f.c, timing), 'failed');
  p4assert.equal(clips.failed(f.t, f.c, timing), true);
  await clips.prepare(f.p, null, 'w4');
  p4assert.equal(clips.state(f.t, f.c, timing), 'ready', 'a failed clip is rendered again by the next prepare');
  clips.close();

  // F3.I4: no note starts inside the clip, so Score.sing returns no voices. The clip is 'empty', not 'failed', and nothing is rendered.
  const late = Host.createClips({ ...deps, prepareInputs: async (x) => ({ ...(await deps.prepareInputs(x)), voices: [] }) });
  const lateReady = [], rendersBefore = renders, em = mk();
  em.c.speech.text = 'late notes';
  await late.prepare(em.p, (c) => lateReady.push(c.id), 'w7');
  p4assert.equal(late.state(em.t, em.c, timing), 'empty', 'a clip without voices is empty, not failed');
  p4assert.equal(late.failed(em.t, em.c, timing), false);
  p4assert.equal(late.buffer(em.t, em.c, timing), null);
  p4assert.equal(renders, rendersBefore, 'no render is started for a clip without voices');
  p4assert.deepEqual(lateReady, [em.c.id], 'onReady still fires, so the clip bar shows the empty message');
  await late.prepare(em.p, null, 'w7');
  p4assert.equal(renders, rendersBefore, 'an empty clip is not prepared again');
  late.close();

  // Prune and retain: six versions of one clip; the oldest unused render goes, four stay (KEEP_UNUSED).
  const pr = Host.createClips(deps);
  const releaseA = pr.retain('a');
  const v = mk(), versions = [];
  for (let i = 1; i <= 6; i++) {
    v.c.speech.text = 'version ' + i;
    versions.push({ ...v.c, speech: { ...v.c.speech } });
    await pr.prepare(v.p, null, 'a');
  }
  const st = (c) => pr.state(v.t, c, timing);
  p4assert.equal(st(versions[0]), 'none', 'the oldest unused render is pruned');
  p4assert.deepEqual(versions.slice(1).map(st), ['ready', 'ready', 'ready', 'ready', 'ready'], 'four unused renders and the current one stay');
  const releaseB = pr.retain('b');
  releaseA();
  p4assert.equal(st(versions[5]), 'ready', 'another holder keeps the cache');
  releaseB();
  p4assert.equal(st(versions[5]), 'none', 'the last release clears the cache');

  // Default render path through the Worker protocol (FlakyWorker).
  const files = {
    '/js/vendor/speech/speech.wasm': new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]),
    '/js/vendor/speech/roms/sp0256a-al2.bin': new Uint8Array(2048)
  };
  const fakeFetch = async (url) => {
    const bytes = files[String(url).split('?')[0]];
    return bytes ? { ok: true, status: 200, arrayBuffer: async () => bytes.slice().buffer, json: async () => ({}) }
      : { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0), json: async () => null };
  };
  class FakeAudioBuffer {
    constructor(o) { this.length = o.length; this.numberOfChannels = o.numberOfChannels; this.sampleRate = o.sampleRate; this.data = new Float32Array(o.length); }
    copyToChannel(src) { this.data.set(src); }
    getChannelData() { return this.data; }
  }
  // F3.I1 and F4.B1: the default prepare path hands the parsed units to Score.sing, so a `_` unit stays one slot.
  {
    let sung = null;
    const parsed = { syllables: [{ unit: 0 }, { unit: 0 }], units: [{ text: 'good_night' }] };
    const restoreUnits = p4Swap({ fetch: fakeFetch,
      SynthStudioSpeechText: { VERSION: 1, parse: () => parsed },
      SynthStudioSpeechScore: { VERSION: 1, sing: (a) => { sung = a; return { chip: a.chip, clock: 0, voices: [[{ time: 0, kind: Abi.EV.STOP }]], frames: 4410, trim: 0 }; } } });
    const HostUnits = p4Load('ui/js/desktop/apps/synth-studio-speech-host.js');
    const du = HostUnits.createClips({ settle: () => Promise.resolve(),
      render: async (req) => ({ pcm: new Float32Array(4), frames: req.frames, peak: 0.5 }),
      makeBuffer: (out) => ({ length: out.frames, numberOfChannels: 1, sampleRate: 44100 }) });
    try {
      const un = mk();
      un.c.speech.text = 'good_night';
      await du.prepare(un.p, null, 'w6');
      p4assert.equal(du.state(un.t, un.c, timing), 'ready');
      p4assert.equal(sung.units, parsed.units, 'Score.sing receives the units of the parse');
      p4assert.deepEqual([sung.units.length, sung.syllables.length], [1, 2], 'two syllables of one `_` unit stay one slot');
    } finally {
      du.close();
      HostUnits.renderer().close();
      restoreUnits();
    }
  }

  let workerRenders = 0;
  const engineMessages = [], renderMessages = [];
  class FlakyWorker {
    postMessage(m) {
      const reply = (d) => setImmediate(() => this.onmessage && this.onmessage({ data: d }));
      if (m.type === 'init') reply({ type: 'ready' });
      else if (m.type === 'engine') { engineMessages.push(m); reply({ type: 'engineReady', chips: { ti99: true, sc01: false, al2: true } }); }
      else if (m.type === 'render') {
        workerRenders++;
        renderMessages.push(m);
        if (workerRenders === 1) reply({ type: 'failed', id: m.id, code: 21, engineCode: -102 });
        else reply({ type: 'rendered', id: m.id, pcm: new Float32Array([0, 0.25, -0.5, 0]).buffer, frames: 4, peak: 0.5 });
      }
    }
    terminate() {}
  }
  const restore = p4Swap({ Worker: FlakyWorker, fetch: fakeFetch, AudioBuffer: FakeAudioBuffer });
  const dc = Host.createClips({ settle: () => Promise.resolve(), prepareInputs: deps.prepareInputs });
  try {
    const w = mk();
    w.c.speech.text = 'worker path';
    await dc.prepare(w.p, null, 'w5');
    p4assert.equal(dc.state(w.t, w.c, timing), 'failed', 'a trapped render fails the clip');
    await dc.prepare(w.p, null, 'w5');
    p4assert.equal(dc.state(w.t, w.c, timing), 'ready', 'the next prepare renders it again');
    p4assert.equal(workerRenders, 2, 'exactly one retry');
    const b = dc.buffer(w.t, w.c, timing);
    p4assert.deepEqual([b.sampleRate, b.numberOfChannels, Array.from(b.data)], [44100, 1, [0, 0.25, -0.5, 0]], 'the PCM becomes a mono 44.1 kHz AudioBuffer');
    p4assert.equal(engineMessages.length, 1, 'the engine is loaded once');
    p4assert.ok(engineMessages[0].module, 'the compiled module is posted');
    p4assert.equal(engineMessages[0].roms.sc01, null, 'a missing ROM is null');
    p4assert.equal(engineMessages[0].roms.al2.byteLength, 2048, 'the al2 ROM is posted');
    p4assert.ok(renderMessages.every((m) => m.limit === true && m.voices.length === 1 && m.voices[0] instanceof ArrayBuffer && m.voices[0].byteLength === 40), 'each voice is packed into its own 40-byte-per-event buffer');
    p4assert.deepEqual(Host.status().chips, { ti99: true, sc01: false, al2: true });
    p4assert.equal(Host.status().state, 'ready');
  } finally {
    dc.close();
    Host.renderer().close();
    restore();
  }

  // A wasm that does not compile fails the engine.
  const Host2 = p4Load('ui/js/desktop/apps/synth-studio-speech-host.js');
  files['/js/vendor/speech/speech.wasm'] = new Uint8Array(0);
  const restore2 = p4Swap({ Worker: FlakyWorker, fetch: fakeFetch, AudioBuffer: FakeAudioBuffer });
  try {
    const s2 = await Host2.ready();
    p4assert.equal(s2.state, 'failed', 'an engine that does not compile reports failed');
  } finally {
    Host2.renderer().close();
    restore2();
  }
}

```

Inside `p4Arrange`, insert above the anchor comment:

```js
  await p4Host();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `ENOENT: no such file or directory, open '...synth-studio-speech-host.js'`, then `1`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-speech-host.js` with exactly this content:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech host (plan 4): assets, the two render Workers, text parsing and the Arrange clip
// cache. Plan 5 adds live(), speak() and encodeWavMono(). Contract: plan 0 section 4h.
(function (root, factory) { const api = factory(root); if (typeof module === 'object' && module && module.exports) module.exports = api; else root.SynthStudioSpeechHost = api; })(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const RATE = 44100;
  const LIMITS = Object.freeze({ clipSeconds: 180, liveHeadSeconds: 4, voices: 4, debounceMs: 150, idleMs: 30000, cursorResetMs: 2000, crossfadeMs: 10, chordMs: 30 });
  const ASSETS = Object.freeze({
      abi: '/js/desktop/apps/synth-studio-speech-abi.js',
      worker: '/js/desktop/apps/synth-studio-speech-worker.js',
      wasm: '/js/vendor/speech/speech.wasm',
      roms: Object.freeze({ sc01: '/js/vendor/speech/roms/sc01a.bin', al2: '/js/vendor/speech/roms/sp0256a-al2.bin' }),
      cmudict: '/js/vendor/speech/cmudict.bin',
      deRules: '/js/vendor/speech/de-rules.json',
      ti99Phones: '/js/vendor/speech/ti99-phones.json'
  });
  // Equal to SynthStudioModel.SPEECH_DEFAULTS. A missing or partial voice falls back to these.
  const VOICE_DEFAULTS = Object.freeze({ chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 });
  const VOICE_KEYS = Object.freeze(['chip', 'speed', 'glide', 'vibratoDepth', 'vibratoRate', 'clock']);

  // Plans 1-3 modules are read at call time, so the load order of the page scripts does not matter.
  const mod = (name) => root['SynthStudioSpeech' + name] || null;

  function rsError(code, engineCode, op, message) {
      const err = new Error(message || ('speech ' + op + ' failed: ' + code + (engineCode ? ' (' + engineCode + ')' : '')));
      err.code = code;
      err.engineCode = engineCode || 0;
      err.op = op;
      return err;
  }

  function versioned(url) {
      const lazy = root.AuraLazyAssets;
      if (lazy && typeof lazy.versionedURL === 'function') return lazy.versionedURL(url);
      return url + '?v=' + encodeURIComponent(root.BUILD_VERSION || 'dev');
  }

  // ---- assets -------------------------------------------------------------------------------

  async function fetchBytes(url) {
      const res = await root.fetch(versioned(url));
      if (!res || !res.ok) throw rsError(10, 0, 'asset', 'speech asset ' + url + ' failed: ' + (res ? res.status : 0));
      return new Uint8Array(await res.arrayBuffer());
  }
  async function fetchJson(url) {
      const res = await root.fetch(versioned(url));
      if (!res || !res.ok) throw rsError(10, 0, 'asset', 'speech asset ' + url + ' failed: ' + (res ? res.status : 0));
      return res.json();
  }
  // A failed fetch or a ROM of the wrong size is null; the Worker then reports that chip as unavailable.
  async function loadRom(name) {
      try {
          const Abi = mod('Abi'), want = Abi && Abi.ROM_BYTES ? Abi.ROM_BYTES[name] : 0;
          const bytes = await fetchBytes(ASSETS.roms[name]);
          return want && bytes.length === want ? bytes.slice().buffer : null;
      } catch (_err) {
          return null;
      }
  }

  let assetPromise = null;
  function assets() {
      if (assetPromise) return assetPromise;
      const p = (async () => {
          const [bytes, sc01, al2] = await Promise.all([fetchBytes(ASSETS.wasm), loadRom('sc01'), loadRom('al2')]);
          const module = await root.WebAssembly.compile(bytes);
          return { module, bytes, roms: { sc01, al2 } };
      })();
      assetPromise = p;
      p.catch(() => { if (assetPromise === p) assetPromise = null; });
      return p;
  }

  // Posts the compiled module; browsers that cannot clone it get the bytes (DataCloneError).
  function postWithModule(target, msg, a) {
      try {
          target.postMessage(Object.assign({}, msg, { module: a.module }));
      } catch (err) {
          if (!err || err.name !== 'DataCloneError') throw err;
          target.postMessage(Object.assign({}, msg, { bytes: a.bytes }));
      }
  }

  // ---- state shared by both renderers ---------------------------------------------------------

  let engineState = 'idle';
  const chips = { ti99: false, sc01: false, al2: false };
  let dictState = 'idle', deState = 'idle';

  function status() {
      return { state: engineState, chips: { ti99: chips.ti99, sc01: chips.sc01, al2: chips.al2 }, dict: dictState, german: deState };
  }

  // Part of every clip key (P25). `dict` is 'pending' until the dictionary has loaded or failed.
  function VERSION() {
      const v = (name) => { const m = mod(name); return m && m.VERSION !== undefined ? m.VERSION : 0; };
      const Abi = mod('Abi'), Lexicon = mod('Lexicon');
      return {
          engine: Abi && Abi.ENGINE_VERSION !== undefined ? Abi.ENGINE_VERSION : 0,
          lexicon: v('Lexicon'), text: v('Text'), chips: v('Chips'), ti99: v('Ti99'), score: v('Score'),
          dict: dictState === 'ready' ? ((Lexicon && Lexicon.DICT_ID) || 'none') : dictState === 'failed' ? 'none' : 'pending'
      };
  }

  // ---- renderers ------------------------------------------------------------------------------

  // One lazy classic Worker with the speech engine; terminated after LIMITS.idleMs without requests and
  // restarted on demand. close() terminates it now; the renderer stays usable.
  function createRenderer() {
      let worker = null, up = null, upWait = null, engine = null, engineWait = null, idle = null, busy = 0, nextId = 1;
      const waiting = new Map();

      const teardown = (err) => {
          const w = worker;
          worker = null;
          up = null;
          engine = null;
          if (idle) { root.clearTimeout(idle); idle = null; }
          if (w) {
              w.onmessage = null;
              w.onerror = null;
              w.onmessageerror = null;
              try { w.terminate(); } catch (_err) { /* already gone */ }
          }
          if (upWait) { upWait.reject(err); upWait = null; }
          if (engineWait) { engineWait.reject(err); engineWait = null; }
          const list = Array.from(waiting.values());
          waiting.clear();
          for (const q of list) q.reject(err);
      };

      const onMessage = (w) => (e) => {
          if (worker !== w) return;
          const d = e && e.data;
          if (!d) return;
          if (d.type === 'ready') { if (upWait) { upWait.resolve(); upWait = null; } return; }
          if (d.type === 'engineReady') {
              const c = d.chips || {};
              chips.ti99 = c.ti99 !== false;
              chips.sc01 = !!c.sc01;
              chips.al2 = !!c.al2;
              engineState = 'ready';
              if (engineWait) { const q = engineWait; engineWait = null; q.resolve(); }
              return;
          }
          if (d.type === 'failed' && d.id == null) {
              const err = rsError(d.code, d.engineCode, 'engine', d.message);
              if (engineWait) { const q = engineWait; engineWait = null; q.reject(err); } else teardown(err);
              return;
          }
          const q = waiting.get(d.id);
          if (!q) return;
          waiting.delete(d.id);
          if (d.type === 'failed') q.reject(rsError(d.code, d.engineCode, q.op, d.message));
          else if (d.type === 'rendered') q.resolve({ pcm: new Float32Array(d.pcm), frames: d.frames, peak: d.peak });
          else if (d.type === 'tables') q.resolve(d.tables);
          else q.resolve(d);
      };

      const start = () => {
          if (up) return up;
          const w = new root.Worker(versioned(ASSETS.worker));
          worker = w;
          up = new Promise((resolve, reject) => { upWait = { resolve, reject }; });
          up.catch(() => { /* surfaced through the awaiting caller */ });
          w.onmessage = onMessage(w);
          const dead = (ev) => { if (worker === w) teardown(rsError(21, 0, 'worker', (ev && ev.message) || 'speech worker error')); };
          w.onerror = dead;
          w.onmessageerror = dead;
          w.postMessage({ type: 'init', abiUrl: versioned(ASSETS.abi) });
          return up;
      };

      const ensureEngine = () => {
          if (engine) return engine;
          if (engineState !== 'ready') engineState = 'loading';
          const p = (async () => {
              const a = await assets();
              await start();
              const w = worker;
              if (!w) throw rsError(20, 0, 'engine', 'speech renderer closed');
              const done = new Promise((resolve, reject) => { engineWait = { resolve, reject }; });
              postWithModule(w, { type: 'engine', roms: { sc01: a.roms.sc01, al2: a.roms.al2 } }, a);
              await done;
          })();
          engine = p;
          p.catch((err) => {
              if (engine === p) engine = null;
              if (!err || err.code !== 20) engineState = 'failed';
          });
          return p;
      };

      const armIdle = () => {
          if (busy !== 0 || !worker) return;
          idle = root.setTimeout(() => { idle = null; if (busy === 0) teardown(rsError(20, 0, 'idle', 'speech renderer idle')); }, LIMITS.idleMs);
          if (idle && typeof idle.unref === 'function') idle.unref();
      };
      const enter = () => { busy++; if (idle) { root.clearTimeout(idle); idle = null; } };
      const leave = () => { busy--; armIdle(); };

      const call = async (op, msg, transfer) => {
          enter();
          try {
              await ensureEngine();
              const w = worker;
              if (!w) throw rsError(20, 0, op, 'speech renderer closed');
              return await new Promise((resolve, reject) => {
                  const id = nextId++;
                  waiting.set(id, { resolve, reject, op });
                  try { w.postMessage(Object.assign({ id }, msg), transfer || []); } catch (err) { waiting.delete(id); reject(err); }
              });
          } finally {
              leave();
          }
      };

      return {
          // req = Score.sing() output: { chip, clock, voices: [events[]], frames, trim }.
          render(req) {
              const r = req || {}, Abi = mod('Abi');
              const voices = Array.isArray(r.voices) ? r.voices : [];
              if (!Abi || typeof Abi.packEvents !== 'function') return Promise.reject(rsError(10, 0, 'render', 'speech ABI not loaded'));
              if (voices.length < 1 || voices.length > LIMITS.voices) return Promise.reject(rsError(31, 0, 'render', 'a speech render needs 1 to 4 voices'));
              const frames = Math.round(Number(r.frames) || 0);
              if (frames < 1 || frames > LIMITS.clipSeconds * RATE) return Promise.reject(rsError(31, 0, 'render', 'speech render length out of range'));
              let packed;
              try { packed = voices.map((v) => Abi.packEvents(v).slice().buffer); } catch (err) { return Promise.reject(err); }
              const trim = Math.max(0, Math.round(Number(r.trim) || 0));
              return call('render', { type: 'render', chip: String(r.chip), clock: r.clock | 0, voices: packed, frames, trim, limit: true }, packed);
          },
          tables() { return call('tables', { type: 'tables' }); },
          // Loads the engine without rendering (ready()).
          warm() {
              enter();
              return ensureEngine().finally(leave);
          },
          close() { teardown(rsError(20, 0, 'close', 'speech renderer closed')); }
      };
  }

  let clipRenderer = null, liveOne = null;
  // The clip and Speak Worker.
  function renderer() {
      if (!clipRenderer) clipRenderer = createRenderer();
      return clipRenderer;
  }
  // The live Worker (P2); plan 5 uses it.
  function liveRenderer() {
      if (!liveOne) liveOne = createRenderer();
      return liveOne;
  }
  function ready() {
      return renderer().warm().then(status, status);
  }

  // ---- text ------------------------------------------------------------------------------------

  let dictPromise = null;
  function dictionary() {
      if (dictPromise) return dictPromise;
      dictState = 'loading';
      dictPromise = (async () => {
          try {
              const Lexicon = mod('Lexicon');
              if (!Lexicon) throw rsError(10, 0, 'dictionary', 'speech lexicon not loaded');
              const dict = await Lexicon.openDictionary(await fetchBytes(ASSETS.cmudict), {});
              dictState = 'ready';
              return dict;
          } catch (_err) {
              dictState = 'failed';
              return null;
          }
      })();
      return dictPromise;
  }

  let dePromise = null;
  function german() {
      if (dePromise) return dePromise;
      deState = 'loading';
      dePromise = (async () => {
          try {
              const Lexicon = mod('Lexicon');
              if (!Lexicon) throw rsError(10, 0, 'german', 'speech lexicon not loaded');
              const g2p = await Lexicon.createGerman(await fetchJson(ASSETS.deRules));
              deState = 'ready';
              return g2p;
          } catch (_err) {
              deState = 'failed';
              return null;
          }
      })();
      return dePromise;
  }

  let ti99Promise = null;
  function ti99() {
      if (ti99Promise) return ti99Promise;
      const p = (async () => {
          const Ti99 = mod('Ti99');
          if (!Ti99) throw rsError(10, 0, 'ti99', 'speech TI-99 module not loaded');
          const table = Ti99.validate(await fetchJson(ASSETS.ti99Phones));
          return Ti99.prepare(table, await renderer().tables());
      })();
      ti99Promise = p;
      p.catch(() => { if (ti99Promise === p) ti99Promise = null; });
      return p;
  }

  // German uses the German rules; without them (or for English) the dictionary path runs.
  async function parse(text, lang) {
      const Text = mod('Text');
      if (!Text) throw rsError(10, 0, 'parse', 'speech text module not loaded');
      const l = lang === 'de' ? 'de' : 'en';
      const g2p = l === 'de' ? await german() : null;
      const dict = l === 'en' || !g2p ? await dictionary() : null;
      return Text.parse(String(text || ''), l, { dict, german: g2p });
  }

  // ---- Arrange clips ----------------------------------------------------------------------------

  // Everything a clip render depends on, in canonical order (P25): the voice in VOICE_KEYS order, notes sorted
  // by start, pitch, duration and velocity, controllers in clip order, the clip length and the timing.
  function renderInputs(track, clip, timing) {
      const s = (track && track.speech) || {}, c = clip || {}, sp = c.speech || {}, t = timing || {};
      const voice = {};
      for (const k of VOICE_KEYS) voice[k] = s[k] !== undefined ? s[k] : VOICE_DEFAULTS[k];
      const notes = (Array.isArray(c.notes) ? c.notes : []).map((n) => ({ start: n.start, pitch: n.pitch, duration: n.duration, velocity: n.velocity }))
          .sort((a, b) => a.start - b.start || a.pitch - b.pitch || a.duration - b.duration || a.velocity - b.velocity);
      const controllers = (Array.isArray(c.controllers) ? c.controllers : []).map((x) => ({ tick: x.tick, type: x.type, value: x.value }));
      return { voice, text: typeof sp.text === 'string' ? sp.text : '', lang: sp.lang === 'de' ? 'de' : 'en', notes, controllers,
          length: c.length, tempo: Number(t.tempo) || 120, ppq: Number(t.ppq) || 480 };
  }

  // P25: start, name and ids are not part of the key.
  function clipKey(track, clip, timing) {
      if (!track || track.instrument !== 'speech' || !clip) return '';
      const r = renderInputs(track, clip, timing);
      return JSON.stringify(['speech', VERSION(), r.voice, r.text, r.lang, r.notes.map((n) => [n.start, n.pitch, n.duration, n.velocity]),
          r.controllers.map((x) => [x.tick, x.type, x.value]), r.length, r.tempo, r.ppq]);
  }

  async function defaultPrepareInputs(r) {
      const Score = mod('Score');
      if (!Score) throw rsError(10, 0, 'score', 'speech score module not loaded');
      const parsed = await parse(r.text, r.lang);
      const t99 = r.voice.chip === 'ti99' ? await ti99() : null;
      return Score.sing({ chip: r.voice.chip, syllables: parsed.syllables, units: parsed.units, notes: r.notes, controllers: r.controllers, voice: r.voice,
          timing: { tempo: r.tempo, ppq: r.ppq }, length: r.length, ti99: t99 });
  }

  // Same shape as the SID createClips(), keyed by clipKey(track, clip, timing). deps (all optional, for Node
  // tests): prepareInputs(renderInputs) -> render request, render(request) -> { pcm, frames, peak },
  // makeBuffer(out) -> AudioBuffer, settle() -> Promise awaited before keys are computed (the dictionary).
  function createClips(deps) {
      const d = deps || {};
      const prepareInputs = typeof d.prepareInputs === 'function' ? d.prepareInputs : defaultPrepareInputs;
      const render = typeof d.render === 'function' ? d.render : (req) => renderer().render(req);
      const makeBuffer = typeof d.makeBuffer === 'function' ? d.makeBuffer : (out) => audioBufferOf(out.pcm);
      const settle = typeof d.settle === 'function' ? d.settle : () => dictionary();
      const KEEP_UNUSED = 4; // settled renders no owner references, kept for undo; older ones are dropped
      const cache = new Map(); // key -> AudioBuffer | 'pending' | 'failed' | 'too_long' | 'empty'; Map order = least recently used first
      const owners = new Map(); // owner (window id) -> Set of keys its last prepare() referenced
      let queue = Promise.resolve();
      let epoch = 0;
      let holders = 0;

      const isSpeech = (t) => !!t && t.instrument === 'speech';
      const hasNotes = (c) => !!c && Array.isArray(c.notes) && c.notes.length > 0;
      const framesOf = (r) => Math.round(Number(r.length) * 60 / (r.tempo * r.ppq) * RATE);
      const touch = (k) => { const v = cache.get(k); cache.delete(k); cache.set(k, v); };
      const prune = () => {
          const used = new Set();
          for (const keys of owners.values()) for (const k of keys) used.add(k);
          const unused = [];
          for (const [k, v] of cache) if (v !== 'pending' && !used.has(k)) unused.push(k);
          for (let i = 0; i < unused.length - KEEP_UNUSED; i++) cache.delete(unused[i]);
      };

      const api = {
          buffer(track, clip, timing) {
              const v = cache.get(clipKey(track, clip, timing));
              return v && typeof v === 'object' ? v : null;
          },
          state(track, clip, timing) {
              if (!isSpeech(track) || !clip) return 'none';
              if (!hasNotes(clip)) return 'empty';
              const v = cache.get(clipKey(track, clip, timing));
              return v === undefined ? 'none' : typeof v === 'string' ? v : 'ready';
          },
          failed(track, clip, timing) {
              return cache.get(clipKey(track, clip, timing)) === 'failed';
          },
          // Renders the project's speech clips that are not cached. Empty clips are skipped (P11), clips over
          // 180 s become 'too_long', clips whose notes all start after the clip end (no voices) become 'empty',
          // failed ones are retried. The clips become everything `owner` references.
          async prepare(project, onReady, owner) {
              try { await settle(); } catch (_err) { /* a failed dictionary is part of the key */ }
              const timing = { tempo: project && project.tempo, ppq: project && project.ppq };
              const todo = [], seen = new Set();
              let inFlight = false;
              for (const track of (project && project.tracks) || []) {
                  if (!isSpeech(track)) continue;
                  for (const clip of track.clips || []) {
                      if (!hasNotes(clip)) continue;
                      const k = clipKey(track, clip, timing);
                      if (!k || seen.has(k)) continue;
                      seen.add(k);
                      if (cache.has(k) && cache.get(k) !== 'failed') {
                          touch(k);
                          if (cache.get(k) === 'pending') inFlight = true;
                          continue;
                      }
                      const r = renderInputs(track, clip, timing);
                      if (framesOf(r) > LIMITS.clipSeconds * RATE) { cache.set(k, 'too_long'); continue; }
                      todo.push([k, r, clip]);
                  }
              }
              owners.set(owner || '', seen);
              for (const [k] of todo) cache.set(k, 'pending');
              prune();
              if (!todo.length) return inFlight ? queue : undefined;
              const mine = epoch;
              const run = queue.then(async () => {
                  for (const [k, r, clip] of todo) {
                      if (epoch !== mine) return;
                      try {
                          const req = await prepareInputs(r);
                          if (!req || !Array.isArray(req.voices) || req.voices.length === 0) {
                              // Nothing to sing inside the clip: not a failure, and not worth a render call (the render would answer code 31).
                              if (epoch !== mine) return;
                              cache.set(k, 'empty');
                              if (onReady) onReady(clip);
                              continue;
                          }
                          const out = await render(req);
                          const buf = makeBuffer(out);
                          if (epoch !== mine) return;
                          cache.set(k, buf);
                          if (onReady) onReady(clip);
                      } catch (_err) {
                          if (epoch !== mine) return;
                          cache.set(k, 'failed');
                      }
                  }
              });
              queue = run.catch(() => {});
              return run;
          },
          // Counts users of the cache; the last release clears it. Releasing an owner forgets its clips.
          retain(owner) {
              holders++;
              let released = false;
              return () => {
                  if (released) return;
                  released = true;
                  holders--;
                  if (owner) owners.delete(owner);
                  if (holders <= 0) { holders = 0; api.close(); } else prune();
              };
          },
          close() {
              epoch++;
              queue = Promise.resolve();
              cache.clear();
              owners.clear();
          },
          KEEP_UNUSED
      };
      return api;
  }

  function audioBufferOf(samples) {
      const pcm = samples instanceof Float32Array ? samples : Float32Array.from(samples || []);
      const buf = new root.AudioBuffer({ length: Math.max(1, pcm.length), numberOfChannels: 1, sampleRate: RATE });
      if (pcm.length) buf.copyToChannel(pcm, 0);
      return buf;
  }

  return { RATE, LIMITS, ASSETS, VOICE_DEFAULTS, versioned, VERSION, status, ready, dictionary, german, ti99, parse, renderer, liveRenderer,
      clipKey, renderInputs, createClips, clips: createClips(), audioBufferOf };
});
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE; (Get-Content ui\js\desktop\apps\synth-studio-speech-host.js).Count
```

Expected: `synth-studio-speech: all checks passed`, then `0`, then a line count below 800.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-speech-host.js scripts/test-synth-studio-speech.mjs; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: the two paths, then the change report (new file; partial is expected).

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): speech host with workers, parsing and the clip cache" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the two paths, the commit summary, `0`.

---

### Task 6: Editor

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-editor.js`:
  - insert above `function create` :11 (after the blank line 10), so lines 1–9 keep their numbers;
  - :57 (lane clip markup);
  - :92 (piano roll markup);
  - :123 (after `editor.append(velocities);`);
  - :390 (clip move guard).
- Test: `scripts/test-synth-studio-speech.mjs` (`p4Editor`).

- [ ] **Step 1: Write the failing test**

Check that the test file is clean, then insert above `async function p4Arrange() {`:

```js
// Editor: speech lane clips, the clip bar host and the move guard; line 9 (backslash-u audio label) untouched.
function p4Editor() {
  const src = p4Text('ui/js/desktop/apps/synth-studio-editor.js');
  const lines = src.split('\n');
  const bs = String.fromCharCode(92);
  p4assert.equal(lines[8], "    const audioLabel = c => 'RB-338 " + bs + "u00b7 ' + Math.max(1, Math.round(c.length / BAR));", 'line 9 (the audio label) is untouched');
  p4assert.equal(src.split(bs + 'u').length - 1, 1, 'the editor still has exactly one backslash-u escape');
  p4assert.ok(src.includes("const isSpeechTrack = t => !!t && t.instrument === 'speech';"), 'the editor has isSpeechTrack');
  p4assert.ok(src.includes("(c.audio ? 'ss-clip-audio ' : isSpeechTrack(t) ? 'ss-clip-speech ' : '')"), 'speech lane clips get ss-clip-speech');
  p4assert.ok(src.includes('esc(c.audio ? audioLabel(c) : isSpeechTrack(t) ? speechLabel(c) : c.name)'), 'speech lane clips show their text');
  p4assert.ok(src.includes(`(isSpeechTrack(track) ? '<div class="ss-rs-clipbar" data-rs-clipbar data-track-id="' + esc(track.id) + '" data-clip-id="' + esc(clip.id) + '"></div>' : '')`), 'the piano roll starts with the clip bar host');
  p4assert.ok(src.includes("if (isSpeechTrack(track)) options.onSpeechClip?.({ host: editor.querySelector('[data-rs-clipbar]'), trackId: track.id, clipId: clip.id, track, clip });"), 'the editor calls onSpeechClip');
  p4assert.ok(src.includes('isSpeechTrack(src) !== isSpeechTrack(dst)'), 'clips do not move between speech and other lanes');
  const labelLine = lines.find((l) => l.includes('const speechLabel = '));
  p4assert.ok(labelLine, 'the editor has speechLabel');
  const speechLabel = new Function(labelLine.trim() + ' return speechLabel;')();
  const lf = String.fromCharCode(10);
  p4assert.equal(speechLabel({ name: 'Clip', speech: { text: '  hel-lo ' + lf + '  world  ' } }), 'hel-lo world', 'whitespace collapses');
  p4assert.equal(speechLabel({ name: 'Clip', speech: { text: 'x'.repeat(45) } }), 'x'.repeat(40), 'the label keeps 40 characters');
  p4assert.equal(speechLabel({ name: 'Clip' }), 'Clip', 'an empty text shows the clip name');
}

```

Inside `p4Arrange`, insert above the anchor comment:

```js
  p4Editor();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `AssertionError [ERR_ASSERTION]: the editor has isSpeechTrack`, then `1`.

- [ ] **Step 3: Implement**

3a. Impact. The editor's functions are closures inside `create`, so the graph will likely answer UNKNOWN:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "render" --direction upstream --repo .; (Select-String -Path ui\js\desktop\apps\*.js -Pattern 'SynthStudioEditor\.create\(' | Measure-Object).Count
```

Expected: an UNKNOWN or unrelated result, then `1` (only `synth-studio.js` creates the editor).

3b. Shared-file check for `synth-studio-editor.js`.

3c. Replace (:11–12):

```js
    function create(host, options) {
        const life = new AbortController(), signal = life.signal, tr = options.tr;
```

with:

```js
    const isSpeechTrack = t => !!t && t.instrument === 'speech';
    const speechLabel = c => String(c.speech?.text || '').replace(/\s+/g, ' ').trim().slice(0, 40) || c.name;

    function create(host, options) {
        const life = new AbortController(), signal = life.signal, tr = options.tr;
```

3d. Line 57 has two replacements. Replace:

```js
'<div role="button" tabindex="0" class="ss-clip ' + (c.audio ? 'ss-clip-audio ' : '') + (c.id === clipId
```

with:

```js
'<div role="button" tabindex="0" class="ss-clip ' + (c.audio ? 'ss-clip-audio ' : isSpeechTrack(t) ? 'ss-clip-speech ' : '') + (c.id === clipId
```

and replace:

```js
'<span>' + esc(c.audio ? audioLabel(c) : c.name) + '</span>'
```

with:

```js
'<span>' + esc(c.audio ? audioLabel(c) : isSpeechTrack(t) ? speechLabel(c) : c.name) + '</span>'
```

3e. Line 92. Replace:

```js
            editor.innerHTML = '<header class="ss-editor-header">' +
```

with:

```js
            editor.innerHTML = (isSpeechTrack(track) ? '<div class="ss-rs-clipbar" data-rs-clipbar data-track-id="' + esc(track.id) + '" data-clip-id="' + esc(clip.id) + '"></div>' : '') + '<header class="ss-editor-header">' +
```

3f. Line 123. Replace:

```js
            editor.append(velocities);
```

with:

```js
            editor.append(velocities);
            if (isSpeechTrack(track)) options.onSpeechClip?.({ host: editor.querySelector('[data-rs-clipbar]'), trackId: track.id, clipId: clip.id, track, clip });
```

3g. Line 390. Replace:

```js
                        if (isDrum(src) !== isDrum(dst) || isAudioTrack(src) !== isAudioTrack(dst)) return;
```

with:

```js
                        if (isDrum(src) !== isDrum(dst) || isAudioTrack(src) !== isAudioTrack(dst) || isSpeechTrack(src) !== isSpeechTrack(dst)) return;
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; $LASTEXITCODE
```

Expected: the chain passes, and the last lines are `synth-studio-speech: all checks passed` and `0`.

- [ ] **Step 5: GitNexus + commit**

Stage `ui/js/desktop/apps/synth-studio-editor.js` with the shared-file protocol (marker `speech|Speech`). Then `git add -- scripts/test-synth-studio-speech.mjs`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: the two paths, then the change report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): speech lane clips and the clip bar host in the editor" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the two paths, the commit summary, `0`.

---

### Task 7: Stylesheet and registration

**Files:**
- Create: `ui/css/desktop-app-synth-studio-speech.css`.
- Modify: `ui/js/desktop/core/module-loader.js` :436 (styles) and :437 (scripts).
- Modify: `scripts/test-synth-studio-registration.mjs` :31 and :49.
- Modify: `scripts/test-synth-studio-sid.mjs` :1401–1404 (`p2bBundle`).
- Test: `scripts/test-synth-studio-speech.mjs` (`p4Registration`) and `scripts/test-synth-studio-registration.mjs`.

- [ ] **Step 1: Write the failing test**

Check that the test file is clean, then insert above `async function p4Arrange() {`:

```js
// Registration: module-loader loads the eight speech scripts between SID and synth-studio.js, and the stylesheet.
function p4Registration() {
  const loader = p4Text('ui/js/desktop/core/module-loader.js');
  const speech = ['abi', 'lexicon', 'text', 'chips', 'ti99', 'pitch', 'score', 'host'].map((n) => "'/js/desktop/apps/synth-studio-speech-" + n + ".js'");
  const at = loader.indexOf(speech.join(', '));
  p4assert.ok(at > 0, 'module-loader lists the eight speech scripts in order');
  p4assert.ok(loader.indexOf("'/js/desktop/bundles/synth-studio-sid.bundle.js'") < at && at < loader.indexOf("'/js/desktop/apps/synth-studio.js'"), 'the speech scripts load after SID and before synth-studio.js');
  p4assert.ok(loader.includes("'/css/desktop-app-synth-studio-sid.css', '/css/desktop-app-synth-studio-speech.css'"), 'module-loader loads the speech stylesheet');
  const css = p4Text('ui/css/desktop-app-synth-studio-speech.css');
  p4assert.ok(css.startsWith('/* SPDX-License-Identifier: MIT */'), 'the stylesheet has the SPDX header');
  const section = css.slice(css.indexOf('/* ---- plan 4: Arrange ---- */'));
  p4assert.ok(section.startsWith('/* ---- plan 4: Arrange ---- */'), 'the plan 4 section marker');
  for (const sel of ['.ss-clip.ss-clip-speech', '.ss-rs-clipbar', '.ss-rs-cliptext', '.ss-rs-lang', '[data-rs-clipstate="ready"]', '.ss-rs-tag', '.ss-rs-lib-icon']) {
    p4assert.ok(section.includes(sel), 'plan 4 CSS has ' + sel);
  }
  p4assert.ok(!/url\(/.test(css), 'the stylesheet loads nothing');
}

```

Inside `p4Arrange`, insert above the anchor comment:

```js
  p4Registration();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `AssertionError [ERR_ASSERTION]: module-loader lists the eight speech scripts in order`, then `1`.

- [ ] **Step 3: Implement**

3a. Impact:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p2bBundle" --direction upstream --repo .; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "DESKTOP_APP_ASSETS" --direction upstream --repo .; (Select-String -Path scripts\*.mjs,ui\*.go -SimpleMatch -Pattern "synth-studio-sid.bundle.js', '/js/desktop/apps/synth-studio.js'" | Measure-Object).Count
```

Expected: the reports (UNKNOWN is likely for the data object), then `1`: only the SID test pins the old adjacency, and Step 3e fixes it.

3b. Shared-file check for `module-loader.js`, `test-synth-studio-registration.mjs` and `test-synth-studio-sid.mjs`.

3c. Create `ui/css/desktop-app-synth-studio-speech.css`:

```css
/* SPDX-License-Identifier: MIT */
/* Synth Studio Retro Speech. One section per plan; each plan edits only its own section. Classes are ss-rs-* only, plus ss-clip-speech on lane clips. */

/* ---- plan 4: Arrange ---- */
.ss-app .ss-clip.ss-clip-speech {
  background: color-mix(in srgb, var(--ss-track-color, var(--ss-accent, #7aa2ff)) 22%, transparent);
  border-style: dashed;
}
.ss-app .ss-clip.ss-clip-speech > span { font-style: italic; }
.ss-app .ss-rs-clipbar {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--ss-line, rgba(127, 127, 127, .25));
}
.ss-app .ss-rs-cliptext { display: flex; flex: 1 1 260px; align-items: center; gap: 6px; min-width: 0; }
.ss-app .ss-rs-cliptext > span { color: var(--ss-muted, inherit); font-size: 12px; white-space: nowrap; }
.ss-app .ss-rs-cliptext > input {
  flex: 1;
  min-width: 0;
  padding: 4px 8px;
  font: inherit;
  color: inherit;
  background: color-mix(in srgb, var(--ss-accent, #7aa2ff) 6%, transparent);
  border: 1px solid var(--ss-line, rgba(127, 127, 127, .35));
  border-radius: 6px;
}
.ss-app .ss-rs-cliptext > input:focus-visible { outline: 2px solid var(--ss-accent, #7aa2ff); outline-offset: 1px; }
.ss-app .ss-rs-lang { display: inline-flex; gap: 2px; }
.ss-app .ss-rs-lang > button { padding: 3px 8px; font-size: 12px; border-radius: 6px; }
.ss-app .ss-rs-lang > button[aria-pressed="true"] { background: color-mix(in srgb, var(--ss-accent, #7aa2ff) 24%, transparent); }
.ss-app .ss-rs-lang > button:disabled { opacity: .5; }
.ss-app .ss-rs-clipbar > .ss-audio-state { position: static; font-size: 12px; font-style: normal; color: var(--ss-muted, inherit); }
.ss-app .ss-rs-clipbar > .ss-audio-state[data-rs-clipstate="ready"] { display: none; }
.ss-app .ss-rs-clipbar > .ss-audio-state:is([data-rs-clipstate="failed"], [data-rs-clipstate="too_long"]) { color: var(--ss-danger, #ff6b6b); }
.ss-app .ss-insp-audio-tag.ss-rs-tag { white-space: nowrap; }
.ss-app .ss-rs-lib-icon { display: inline-grid; place-items: center; flex: 0 0 27px; width: 27px; color: var(--ss-accent, inherit); font: 15px monospace; }
```

3d. `module-loader.js`. Task 0 already inserted the demo songs script in the middle of :437. The :437 replacement below only touches the end of the line, so it still applies. At :436, replace:

```js
'/css/desktop-app-synth-studio-tracker.css', '/css/desktop-app-synth-studio-sid.css'),
```

with:

```js
'/css/desktop-app-synth-studio-tracker.css', '/css/desktop-app-synth-studio-sid.css', '/css/desktop-app-synth-studio-speech.css'),
```

At :437, replace:

```js
'/js/desktop/bundles/synth-studio-sid.bundle.js', '/js/desktop/apps/synth-studio.js']
```

with:

```js
'/js/desktop/bundles/synth-studio-sid.bundle.js', '/js/desktop/apps/synth-studio-speech-abi.js', '/js/desktop/apps/synth-studio-speech-lexicon.js', '/js/desktop/apps/synth-studio-speech-text.js', '/js/desktop/apps/synth-studio-speech-chips.js', '/js/desktop/apps/synth-studio-speech-ti99.js', '/js/desktop/apps/synth-studio-speech-pitch.js', '/js/desktop/apps/synth-studio-speech-score.js', '/js/desktop/apps/synth-studio-speech-host.js', '/js/desktop/apps/synth-studio.js']
```

3e. `scripts/test-synth-studio-sid.mjs` :1401–1404 (in `p2bBundle`). Replace:

```js
  const loader = rd('ui/js/desktop/core/module-loader.js');
  assert.ok(loader.includes("'/js/desktop/bundles/synth-studio-tracker.bundle.js', '/js/desktop/apps/synth-studio-sid-abi.js', '/js/desktop/apps/synth-studio-sid-model.js', '/js/desktop/apps/synth-studio-sid-host.js', '/js/desktop/bundles/synth-studio-sid.bundle.js', '/js/desktop/apps/synth-studio.js'"),
    'module-loader loads SID after the Tracker and before synth-studio.js');
  assert.ok(loader.includes("'/css/desktop-app-synth-studio-tracker.css', '/css/desktop-app-synth-studio-sid.css')"), 'module-loader loads the SID stylesheet');
```

with:

```js
  const loader = rd('ui/js/desktop/core/module-loader.js');
  // Retro Speech (plan 4) loads its scripts between the SID bundle and synth-studio.js, and its stylesheet after SID's.
  assert.ok(loader.includes("'/js/desktop/bundles/synth-studio-tracker.bundle.js', '/js/desktop/apps/synth-studio-sid-abi.js', '/js/desktop/apps/synth-studio-sid-model.js', '/js/desktop/apps/synth-studio-sid-host.js', '/js/desktop/bundles/synth-studio-sid.bundle.js'")
    && loader.indexOf("'/js/desktop/bundles/synth-studio-sid.bundle.js'") < loader.indexOf("'/js/desktop/apps/synth-studio.js'"),
    'module-loader loads SID after the Tracker and before synth-studio.js');
  assert.ok(loader.includes("'/css/desktop-app-synth-studio-tracker.css', '/css/desktop-app-synth-studio-sid.css'"), 'module-loader loads the SID stylesheet');
```

3f. `scripts/test-synth-studio-registration.mjs`. Replace :31:

```js
assert.ok(assets.styles.includes('/css/desktop-app-synth-studio-sid.css'));
```

with:

```js
assert.ok(assets.styles.includes('/css/desktop-app-synth-studio-sid.css'));
assert.ok(assets.styles.includes('/css/desktop-app-synth-studio-speech.css'));
```

Replace :49–50:

```js
    '/js/desktop/apps/synth-studio-sid-abi.js', '/js/desktop/apps/synth-studio-sid-model.js', '/js/desktop/apps/synth-studio-sid-host.js', '/js/desktop/bundles/synth-studio-sid.bundle.js',
    '/js/desktop/apps/synth-studio.js'
```

with:

```js
    '/js/desktop/apps/synth-studio-sid-abi.js', '/js/desktop/apps/synth-studio-sid-model.js', '/js/desktop/apps/synth-studio-sid-host.js', '/js/desktop/bundles/synth-studio-sid.bundle.js',
    '/js/desktop/apps/synth-studio-speech-abi.js', '/js/desktop/apps/synth-studio-speech-lexicon.js', '/js/desktop/apps/synth-studio-speech-text.js', '/js/desktop/apps/synth-studio-speech-chips.js',
    '/js/desktop/apps/synth-studio-speech-ti99.js', '/js/desktop/apps/synth-studio-speech-pitch.js', '/js/desktop/apps/synth-studio-speech-score.js', '/js/desktop/apps/synth-studio-speech-host.js',
    '/js/desktop/apps/synth-studio.js'
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; $LASTEXITCODE; node scripts/test-synth-studio-registration.mjs; $LASTEXITCODE
```

Expected:
- the chain passes, including `synth-studio-sid: all checks passed` and then `synth-studio-speech: all checks passed`, followed by `0`;
- the registration script prints its normal output and `0`.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/css/desktop-app-synth-studio-speech.css scripts/test-synth-studio-speech.mjs
```

Stage the shared files with the shared-file protocol:
- `ui/js/desktop/core/module-loader.js`, with marker `synth-studio-speech`;
- `scripts/test-synth-studio-registration.mjs` and `scripts/test-synth-studio-sid.mjs`, with marker `speech|Speech`.

The :1402/:1404 SID hunk is "mixed". The comment line carries the marker; the two changed assertions are this task's own lines.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: exactly the five paths, then the change report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): load the speech scripts and the Arrange stylesheet" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the five paths, the commit summary, `0`.

---

### Task 8: Arrange wiring in synth-studio.js

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio.js`. All lines were verified on 2026-12-10; re-find each "Replace" text before editing.

  | Lines | What |
  |---|---|
  | :23 | audio create |
  | :63 | helpers |
  | :159 | editor options |
  | :342 | global select |
  | :372 | focus attrs |
  | :409 | speech block after `clipBuffer` |
  | :412–424 | `prepareClips` |
  | :493 | after `renderAudioClip` |
  | :504–524 | `mutate` |
  | :529–549 | `insert` |
  | :568–581 | `duplicateTrackById` |
  | :586–610 | `renderLibrary` |
  | :619 | sound rail |
  | :640–684 | inspector |
  | :686–705 | quick strip |
  | :719 | mixer |
  | :937–938 | `audition` |
  | :978 | `noteOn` |
  | :1099, :1103 | export |
  | :1317 | apply instrument |
  | :1377, :1381 | change listener |
  | :1469 | dispose |

- Test: `scripts/test-synth-studio-speech.mjs` (`p4App`). Also run `scripts/test-synth-studio-recording.mjs`.

- [ ] **Step 1: Write the failing test**

Check that the test file is clean, then insert above `async function p4Arrange() {`:

```js
// synth-studio.js wiring (static; the browser test runs the flow). The RB-338, Tracker and SID strings stay.
function p4App() {
  const app = p4Text('ui/js/desktop/apps/synth-studio.js');
  for (const s of [
    "const isSpeechTrack = t => !!t && t.instrument === 'speech';",
    "const speechChipLabel = t => tr('rs_track_label', { chip: tr('rs_chip_' + (t.speech?.chip || 'al2')) });",
    "const instLabel = t => isAudioTrack(t) ? 'RB-338' : isSpeechTrack(t) ? speechChipLabel(t) : (P.get(t.instrument)?.name || t.instrument);",
    'window.SynthStudioAudio.create({ audioBuffer: clipBuffer, speechBuffer: speechClipBuffer })',
    'onSpeechClip: renderSpeechClip,',
    "'data-rs-cliptext'",
    'const spHost = () => window.SynthStudioSpeechHost?.clips ? window.SynthStudioSpeechHost : null;',
    'function speechClipBuffer(track, clip, timing) { return spHost()?.clips.buffer(track, clip, timing) || null; }',
    'if (spRelease || p.tracks.some(isSpeechTrack)) runs.push(prepareSpeech(p));',
    'if (!kinds.size && !runs.length) return Promise.resolve();',
    'if (currentProject.tracks.some(isSpeechTrack)) scheduleSpeechPrepare();',
    "if (data.type !== 'pattern' && String(data.id).startsWith('speech-')) {",
    "{ id: 'speech', name: tr('rs_instrument') }, { id: 'gm', name: 'General MIDI' }",
    "if (src.speech) copy.speech = { ...src.speech };",
    "note.release = t.instrument === 'speech' ? null : audio.noteOn(t, pitch, velocity);",
    '{ audioBuffer: clipBuffer, speechBuffer: speechClipBuffer, onProgress:',
    'renderWav(snapshot, { audioBuffer: clipBuffer, speechBuffer: speechClipBuffer })',
    "'<span class=\"ss-insp-audio-tag ss-rs-tag\">' + esc(speechChipLabel(t)) + '</span>'",
    'spRelease?.(); spRelease = null;'
  ]) p4assert.ok(app.includes(s), 'synth-studio.js has: ' + s);
  p4assert.equal((app.match(/\blet\b[^;\n]*\bspRelease\b/g) || []).length, 1, 'spRelease is declared once');
  for (const s of ['const kinds = new Set(clipRetained);', 'let rbRelease = null, tkRelease = null, sdRelease = null;', 'sdRelease?.(); sdRelease = null;',
    'H.clips.prepare(p, () => { if (!disposed) refresh(); }, id)']) p4assert.ok(app.includes(s), 'still intact: ' + s);
  const en = JSON.parse(p4Text('ui/lang/desktop/en.json'));
  const used = new Set([...app.matchAll(/'(rs_[a-z0-9_]*[a-z0-9])'/g)].map((m) => m[1]));
  for (const k of used) p4assert.equal(typeof en['synthStudio.' + k], 'string', 'en has synthStudio.' + k);
  for (const k of ['rs_instrument', 'rs_track_label', 'rs_clip_text', 'rs_clip_placeholder', 'rs_lang', 'rs_clip_rendering', 'rs_clip_failed',
    'rs_clip_too_long', 'rs_clip_empty', 'rs_engine_failed', 'rs_dict_failed', 'rs_de_failed', 'rs_chip_unavailable']) p4assert.ok(used.has(k), 'the app uses ' + k);
  const cleanLine = app.split('\n').find((l) => l.trim().startsWith('function cleanSpeechText(value)'));
  p4assert.ok(cleanLine, 'cleanSpeechText is a one-line function');
  const clean = new Function('M', cleanLine.trim() + ' return cleanSpeechText;')({ SPEECH_TEXT_MAX: 2000 });
  p4assert.equal(clean('a' + String.fromCharCode(9) + 'b' + String.fromCharCode(0x7f)), 'a b ', 'control characters become spaces');
  p4assert.equal(clean('x'.repeat(2100)).length, 2000, 'the text is cut at SPEECH_TEXT_MAX');
}

```

Inside `p4Arrange`, insert above the anchor comment:

```js
  p4App();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
```

Expected: `AssertionError [ERR_ASSERTION]: synth-studio.js has: const isSpeechTrack = t => !!t && t.instrument === 'speech';`, then `1`.

- [ ] **Step 3: Implement**

3a. Impact:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($s in 'prepareClips','mutate','insert','duplicateTrackById','renderLibrary','renderInspector','renderQuickStrip','renderMixer','renderSoundRail','audition','noteOn','refresh','exportFile') { node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact $s --direction upstream --repo . }
```

Generic names (`insert`, `mutate`, `refresh`, `noteOn`, `audition`) may resolve to other files. Confirm the in-file callers:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($p in 'prepareClips\(','mutate\(','insert\(','renderInspector\(','noteOn\(','audition\(') { "$p " + (Select-String -Path ui\js\desktop\apps\synth-studio.js -Pattern $p | Measure-Object).Count }; (Select-String -Path scripts\test-synth-studio-recording.mjs -Pattern 'noteOn' | Measure-Object).Count
```

Expected: non-zero counts. The last count is non-zero because the recording test extracts `noteOn`, which is why the 3s edit is an inline check. Report any HIGH or CRITICAL risk.

3b. Shared-file check for `synth-studio.js`.

3c. :23. Replace:

```js
audio = window.SynthStudioAudio.create({ audioBuffer: clipBuffer })
```

with:

```js
audio = window.SynthStudioAudio.create({ audioBuffer: clipBuffer, speechBuffer: speechClipBuffer })
```

3d. :63. Replace:

```js
        const isAudioTrack = t => !!t && t.instrument === 'audio';
```

with:

```js
        const isAudioTrack = t => !!t && t.instrument === 'audio';
        const isSpeechTrack = t => !!t && t.instrument === 'speech';
        const speechChipLabel = t => tr('rs_track_label', { chip: tr('rs_chip_' + (t.speech?.chip || 'al2')) });
        const instLabel = t => isAudioTrack(t) ? 'RB-338' : isSpeechTrack(t) ? speechChipLabel(t) : (P.get(t.instrument)?.name || t.instrument);
```

3e. :159. Replace:

```js
            onAudioClip: renderAudioClip,
```

with:

```js
            onAudioClip: renderAudioClip,
            onSpeechClip: renderSpeechClip,
```

3f. :342. Replace:

```js
                        const instName = P.get(trItem.instrument)?.name || trItem.instrument;
```

with:

```js
                        const instName = instLabel(trItem);
```

3g. :372. Replace:

```js
'data-designer-param', 'data-designer-name'];
```

with:

```js
'data-designer-param', 'data-designer-name', 'data-rs-cliptext'];
```

3h. After :409. Replace:

```js
        function clipBuffer(clip) { return clipKind(clip?.audio?.kind)?.host()?.clips.buffer(clip) || null; }
```

with:

```js
        function clipBuffer(clip) { return clipKind(clip?.audio?.kind)?.host()?.clips.buffer(clip) || null; }
        // Retro Speech clips (plan 4): rendered by SynthStudioSpeechHost.clips, keyed by voice, text, notes and timing.
        const spHost = () => window.SynthStudioSpeechHost?.clips ? window.SynthStudioSpeechHost : null;
        let spRelease = null;
        let spPrepareSeq = 0;
        const spShown = new Set();
        function speechClipBuffer(track, clip, timing) { return spHost()?.clips.buffer(track, clip, timing) || null; }
        function speechNotice(key) { if (spShown.has(key)) return; spShown.add(key); notice(tr(key)); }
        function speechNotices(H) {
            const s = H.status?.() || {};
            if (s.state === 'failed') speechNotice('rs_engine_failed');
            if (s.dict === 'failed') speechNotice('rs_dict_failed');
            if (s.german === 'failed') speechNotice('rs_de_failed');
        }
        function prepareSpeech(p) {
            const H = spHost();
            if (!H) { speechNotice('rs_engine_failed'); return Promise.resolve(); }
            if (!spRelease) spRelease = H.clips.retain?.(id) || null;
            return H.clips.prepare(p, () => { if (!disposed) refresh(); }, id).then(() => speechNotices(H), () => {});
        }
        // Debounced: every edit of a project with speech tracks asks for the renders it now needs.
        function scheduleSpeechPrepare() {
            const seq = ++spPrepareSeq;
            later(() => { if (!disposed && seq === spPrepareSeq) prepareClips(currentProject); }, window.SynthStudioSpeechHost?.LIMITS?.debounceMs || 150);
        }
```

3i. `prepareClips` (:415–416). Replace:

```js
            if (!kinds.size) return Promise.resolve();
            const runs = [];
```

with:

```js
            const runs = [];
            if (spRelease || p.tracks.some(isSpeechTrack)) runs.push(prepareSpeech(p));
            if (!kinds.size && !runs.length) return Promise.resolve();
```

3j. After `renderAudioClip` (:492–493). Replace:

```js
                ensureRb338()?.openSong(bytes, info.clip.name);
            }, { signal });
        }
```

with:

```js
                ensureRb338()?.openSong(bytes, info.clip.name);
            }, { signal });
        }

        // Retro Speech clip bar (plan 4): the text and language of the selected speech clip and its render state.
        // Typing stays a draft (spDraft) until change commits it (P12); a re-render restores the draft.
        let spDraft = null;
        function cleanSpeechText(value) { let out = ''; const s = String(value || ''); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); out += (c < 0x20 && c !== 0x0a) || c === 0x7f ? ' ' : s[i]; } return out.slice(0, M.SPEECH_TEXT_MAX || 2000); }
        function commitSpeechClip(trackId, clipId, text, lang) {
            spDraft = null;
            mutate(p => {
                const c = p.tracks.find(x => x.id === trackId && isSpeechTrack(x))?.clips.find(x => x.id === clipId);
                if (c) c.speech = { text: cleanSpeechText(text), lang: lang === 'de' ? 'de' : 'en' };
            });
        }
        function renderSpeechClip(info) {
            const h = info.host, t = info.track, c = info.clip; if (!h || !t || !c) return;
            const H = spHost(), p = project(), timing = { tempo: p.tempo, ppq: p.ppq };
            const committed = c.speech?.text || '', lang = c.speech?.lang === 'de' ? 'de' : 'en', chip = t.speech?.chip || 'al2';
            const raw = !c.notes.length ? 'empty' : !H ? 'failed' : H.clips.state(t, c, timing);
            const state = raw === 'none' ? 'pending' : raw;
            const st = H?.status?.() || {};
            const unavailable = state === 'failed' && st.state === 'ready' && st.chips?.[chip] === false;
            const message = state === 'empty' ? tr('rs_clip_empty') : state === 'too_long' ? tr('rs_clip_too_long') : state === 'pending' ? tr('rs_clip_rendering')
                : state === 'failed' ? (unavailable ? tr('rs_chip_unavailable', { chip: tr('rs_chip_' + chip) }) : tr('rs_clip_failed')) : '';
            const draft = spDraft && spDraft.trackId === t.id && spDraft.clipId === c.id && spDraft.base === committed ? spDraft : null;
            if (spDraft && !draft) spDraft = null;
            const off = blocked() ? ' disabled' : '';
            h.innerHTML = '<label class="ss-rs-cliptext"><span>' + esc(tr('rs_clip_text')) + '</span><input type="text" maxlength="' + (M.SPEECH_TEXT_MAX || 2000) + '" data-rs-cliptext value="' + esc(draft ? draft.text : committed) + '" placeholder="' + esc(tr('rs_clip_placeholder')) + '" spellcheck="false" autocomplete="off"' + off + '></label>' +
                '<div class="ss-rs-lang" role="group" aria-label="' + esc(tr('rs_lang')) + '">' + ['en', 'de'].map(l => '<button type="button" data-rs-cliplang="' + l + '" aria-pressed="' + (l === lang) + '"' + off + '>' + esc(tr('rs_lang_' + l)) + '</button>').join('') + '</div>' +
                '<em class="ss-audio-state" data-rs-clipstate="' + state + '" role="status">' + esc(message) + '</em>';
            const input = h.querySelector('[data-rs-cliptext]');
            const keep = () => { spDraft = { trackId: t.id, clipId: c.id, base: committed, text: input.value, start: input.selectionStart, end: input.selectionEnd, focused: document.activeElement === input }; };
            for (const type of ['input', 'keyup', 'select', 'focus']) input.addEventListener(type, keep, { signal });
            input.addEventListener('change', () => commitSpeechClip(t.id, c.id, input.value, lang), { signal });
            input.addEventListener('blur', () => {
                if (input.isConnected && input.value !== committed) commitSpeechClip(t.id, c.id, input.value, lang);
                else if (spDraft && spDraft.clipId === c.id) spDraft.focused = false;
            }, { signal });
            h.querySelectorAll('[data-rs-cliplang]').forEach(b => b.addEventListener('click', () => {
                if (b.dataset.rsCliplang === lang && input.value === committed) return;
                commitSpeechClip(t.id, c.id, input.value, b.dataset.rsCliplang);
            }, { signal }));
            if (draft?.focused && (!document.activeElement || document.activeElement === document.body)) {
                input.focus({ preventScroll: true });
                try { input.setSelectionRange(draft.start ?? input.value.length, draft.end ?? input.value.length); } catch (_) { /* no text selection */ }
            }
        }
```

3k. `mutate` (:519–522). Replace:

```js
                currentProject = history.current();
                storage.changed();
                refresh();
                return true;
```

with:

```js
                currentProject = history.current();
                storage.changed();
                refresh();
                if (currentProject.tracks.some(isSpeechTrack)) scheduleSpeechPrepare();
                return true;
```

3l. `insert` (:532–536). Replace:

```js
            mutate(p => {
                const pattern = data.type === 'pattern' ? M.patterns.find(x => x.id === data.id) : null, inst = pattern?.instrument || data.id;
                if (!pattern && !P.get(inst) && !['drums-kit', 'gm-drums'].includes(inst)) throw Error('invalid_project');
                const drum = isDrumInstrumentId(inst);
                let t = p.tracks.find(t => t.id === tid);
```

with:

```js
            mutate(p => {
                if (data.type !== 'pattern' && String(data.id).startsWith('speech-')) {
                    const chip = data.id.slice(7);
                    if (!M.SPEECH_CHIPS.includes(chip)) throw Error('invalid_project');
                    let t = p.tracks.find(x => x.id === tid && isSpeechTrack(x));
                    if (!t) { t = M.addTrack(p, 'speech'); t.name = tr('rs_instrument'); t.speech.chip = chip; }
                    const c = M.createClip('speech', tick); c.name = tr('clip'); t.clips.push(c); chosen = t.id; cid = c.id; return;
                }
                const pattern = data.type === 'pattern' ? M.patterns.find(x => x.id === data.id) : null, inst = pattern?.instrument || data.id;
                if (!pattern && !P.get(inst) && !['drums-kit', 'gm-drums'].includes(inst)) throw Error('invalid_project');
                const drum = isDrumInstrumentId(inst);
                // P14: a speech lane takes a melodic pattern (the speech sings its melody); anything else makes a new track.
                const laneId = isSpeechTrack(p.tracks.find(x => x.id === tid)) && (!pattern || drum) ? '' : tid;
                let t = p.tracks.find(t => t.id === laneId);
```

3m. `duplicateTrackById` (:576). Replace:

```js
                if (src.automation) copy.automation = JSON.parse(JSON.stringify(src.automation));
```

with:

```js
                if (src.automation) copy.automation = JSON.parse(JSON.stringify(src.automation));
                if (src.speech) copy.speech = { ...src.speech };
```

3n. `renderLibrary`:

At :587, replace:

```js
{ id: 'gm', name: 'General MIDI' }];
```

with:

```js
{ id: 'speech', name: tr('rs_instrument') }, { id: 'gm', name: 'General MIDI' }];
```

At :590, replace:

```js
{ id: 'gm-drums', name: tr('gm_drums'), category: 'gm' }];
```

with:

```js
{ id: 'gm-drums', name: tr('gm_drums'), category: 'gm' }, ...(M.SPEECH_CHIPS || []).map(chip => ({ id: 'speech-' + chip, name: tr('rs_track_label', { chip: tr('rs_chip_' + chip) }), category: 'speech', tags: [] }))];
```

At :599, replace:

```js
            const canAssignToTrack = instId => !!activeTrack && !isAudioTrack(activeTrack) && (isDrumTrack(activeTrack) === isDrumInstrumentId(instId));
```

with:

```js
            const canAssignToTrack = instId => !!activeTrack && !isAudioTrack(activeTrack) && !isSpeechTrack(activeTrack) && !String(instId).startsWith('speech-') && (isDrumTrack(activeTrack) === isDrumInstrumentId(instId));
```

At :606, inside the long line, replace:

```js
'"><button type="button" data-preview="' + esc(x.id) + '" aria-label="' + esc(tr('preview') + ' ' + x.name) + '">' + (libraryMode === 'patterns' ? '▥' : '♪') + '</button><button type="button" class="ss-library-name"
```

with:

```js
'">' + (String(x.id).startsWith('speech-') ? '<span class="ss-rs-lib-icon" aria-hidden="true">♪</span>' : '<button type="button" data-preview="' + esc(x.id) + '" aria-label="' + esc(tr('preview') + ' ' + x.name) + '">' + (libraryMode === 'patterns' ? '▥' : '♪') + '</button>') + '<button type="button" class="ss-library-name"
```

3o. :619 (sound rail). Replace:

```js
                    const instName = t.instrument === 'audio' ? 'RB-338' : (P.get(t.instrument)?.name || t.instrument);
```

with:

```js
                    const instName = instLabel(t);
```

3p. Inspector and quick strip.

Replace **both** occurrences (:648 and :694; use replace-all):

```js
const drum = isDrumTrack(t), audioTrack = isAudioTrack(t), items = instrumentOptionsFor(t);
```

with:

```js
const drum = isDrumTrack(t), audioTrack = isAudioTrack(t), speechTrack = isSpeechTrack(t), noSynth = audioTrack || speechTrack, items = instrumentOptionsFor(t);
```

At :650, replace:

```js
            const sound = [['pan', -1, 1, 0.01, t.pan], ...(audioTrack ? [] :
```

with:

```js
            const sound = [['pan', -1, 1, 0.01, t.pan], ...(noSynth ? [] :
```

At :666, replace:

```js
                (audioTrack ? '<span class="ss-insp-audio-tag">RB-338 Audio</span>' : '<select data-instrument
```

with:

```js
                (audioTrack ? '<span class="ss-insp-audio-tag">RB-338 Audio</span>' : speechTrack ? '<span class="ss-insp-audio-tag ss-rs-tag">' + esc(speechChipLabel(t)) + '</span>' : '<select data-instrument
```

At :667, replace:

```js
                (!drum && !audioTrack ? '<button type="button" data-action="design" class="ss-design-open">
```

with:

```js
                (!drum && !noSynth ? '<button type="button" data-action="design" class="ss-design-open">
```

At :679, replace:

```js
                (audioTrack ? '' : auditionDockMarkup(drum)) +
```

with:

```js
                (noSynth ? '' : auditionDockMarkup(drum)) +
```

At :696, replace:

```js
            const knobs = [['pan', -1, 1, 0.01, t.pan], ...(audioTrack ? [] :
```

with:

```js
            const knobs = [['pan', -1, 1, 0.01, t.pan], ...(noSynth ? [] :
```

At :699, replace:

```js
                (audioTrack ? '' : '<label class="ss-quick-inst">
```

with:

```js
                (audioTrack ? '' : speechTrack ? '<span class="ss-insp-audio-tag ss-rs-tag">' + esc(speechChipLabel(t)) + '</span>' : '<label class="ss-quick-inst">
```

At :702, replace:

```js
                (!drum && !audioTrack ? '<button type="button" data-action="design">
```

with:

```js
                (!drum && !noSynth ? '<button type="button" data-action="design">
```

3q. :719 (mixer). Replace:

```js
                    const instName = isAudioTrack(t) ? 'RB-338' : (P.get(t.instrument)?.name || t.instrument);
```

with:

```js
                    const instName = instLabel(t);
```

3r. `audition` (:937–938). Replace:

```js
        async function audition(pitch = 60, instrument) {
            if (stage?.active()) return;
```

with:

```js
        async function audition(pitch = 60, instrument) {
            if (stage?.active()) return;
            // Retro Speech has no synth voice to audition until plan 5 routes it through the live renderer.
            if (String(instrument || '').startsWith('speech-') || (!instrument && (isSpeechTrack(track()) || (!track() && String(selectedInstrument).startsWith('speech-'))))) return;
```

3s. `noteOn` (:978). This must stay inline, because the recording test extracts `noteOn` without the helpers (`scripts/test-synth-studio-recording.mjs` :48-54 builds it into a `with (state)` function, and `state` at :86-107 is the only scope). The edit uses only `t` (a local of `noteOn`) and `audio` (already in that `state`), so it adds no free identifier and the recording test needs no new stub. Plan 4 edits no other function in that test's `names` list. Replace:

```js
                note.release = audio.noteOn(t, pitch, velocity);
```

with:

```js
                note.release = t.instrument === 'speech' ? null : audio.noteOn(t, pitch, velocity);
```

3t. Export (:1099 and :1103). Replace:

```js
window.SynthStudioExport.exportStems(snapshot, { audioBuffer: clipBuffer, onProgress:
```

with:

```js
window.SynthStudioExport.exportStems(snapshot, { audioBuffer: clipBuffer, speechBuffer: speechClipBuffer, onProgress:
```

and replace:

```js
                    blob = await window.SynthStudioAudio.renderWav(snapshot, { audioBuffer: clipBuffer });
```

with:

```js
                    blob = await window.SynthStudioAudio.renderWav(snapshot, { audioBuffer: clipBuffer, speechBuffer: speechClipBuffer });
```

3u. Apply instrument (:1317). Replace:

```js
                if (t && !isAudioTrack(t) && isDrumTrack(t) === isDrumInstrumentId(instId)) {
```

with:

```js
                if (t && !isAudioTrack(t) && !isSpeechTrack(t) && !instId.startsWith('speech-') && isDrumTrack(t) === isDrumInstrumentId(instId)) {
```

3v. Change listener (:1377 and :1381). Replace:

```js
if (designer && (isDrumTrack(t) || isAudioTrack(t))) {
```

with:

```js
if (designer && (isDrumTrack(t) || isAudioTrack(t) || isSpeechTrack(t))) {
```

and replace:

```js
            if (el.hasAttribute('data-instrument') || el.hasAttribute('data-quick-instrument')) mutate(p => {
```

with:

```js
            if ((el.hasAttribute('data-instrument') || el.hasAttribute('data-quick-instrument')) && !isSpeechTrack(track()) && !String(el.value).startsWith('speech-')) mutate(p => {
```

3w. Dispose (:1469). Replace:

```js
sid?.dispose?.(); sdRelease?.(); sdRelease = null;
```

with:

```js
sid?.dispose?.(); sdRelease?.(); sdRelease = null; spRelease?.(); spRelease = null;
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; $LASTEXITCODE; node scripts/test-synth-studio-recording.mjs; $LASTEXITCODE; node scripts/test-synth-studio-registration.mjs; $LASTEXITCODE
```

Expected: the chain ends with `synth-studio-speech: all checks passed` and `0`. Then the recording test prints its normal output and `0`, and the registration test prints its normal output and `0`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)^(TestDesktopAuditedI18nUsageHasNoEnglishInlineFallbacks|TestDesktopUsedI18nKeysExistInAllLanguages|TestShippedWebAssetsLoadNothingExternal)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'
```

Expected: three `--- PASS` lines and `ok`.

- [ ] **Step 5: GitNexus + commit**

Stage `ui/js/desktop/apps/synth-studio.js` with the shared-file protocol, using marker `speech|Speech|instLabel|noSynth|rs-cliptext|spRelease`. Then `git add -- scripts/test-synth-studio-speech.mjs`.

The `prepareClips`, `insert` and `spPrepareSeq`/`spShown` hunks are "mixed": their unmarked lines are this task's own. If a kept hunk contains a line not listed in Step 3, restore the staged file, then stop and report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: the two paths, then the change report. Expect the Synth Studio flows (play, export, insert) as affected.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "feat(speech): wire Retro Speech tracks into Arrange" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the two paths, the commit summary, `0`.

---

### Task 9: Browser acceptance and final verification

**Files:**
- Modify: `ui/desktop_synth_studio_browser_test.go`:
  - :22 (CSS links);
  - :23 (scripts);
  - :80 (library count);
  - insert the SPEECH block after :879 `// ---- SID end ----` and before :880.
- Test: `TestDesktopSynthStudioBrowser` (the controller runs it) and the final guards.

- [ ] **Step 1: Write the failing test**

1a. Impact:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "TestDesktopSynthStudioBrowser" --direction upstream --repo .
```

Expected: no callers (a test entry point). Then run the shared-file check for the file.

1b. :22. Replace:

```go
<link rel="stylesheet" href="/css/desktop-app-synth-studio-sid.css">
```

with:

```go
<link rel="stylesheet" href="/css/desktop-app-synth-studio-sid.css"><link rel="stylesheet" href="/css/desktop-app-synth-studio-speech.css">
```

1c. :23. Task 0 already inserted the demo songs script after the model entry; this replacement touches only the end of the list. Replace:

```go
"/js/desktop/bundles/synth-studio-sid.bundle.js", "/js/desktop/apps/synth-studio.js"
```

with:

```go
"/js/desktop/bundles/synth-studio-sid.bundle.js", "/js/desktop/apps/synth-studio-speech-abi.js", "/js/desktop/apps/synth-studio-speech-lexicon.js", "/js/desktop/apps/synth-studio-speech-text.js", "/js/desktop/apps/synth-studio-speech-chips.js", "/js/desktop/apps/synth-studio-speech-ti99.js", "/js/desktop/apps/synth-studio-speech-pitch.js", "/js/desktop/apps/synth-studio-speech-score.js", "/js/desktop/apps/synth-studio-speech-host.js", "/js/desktop/apps/synth-studio.js"
```

1d. :80. Replace:

```go
	check("app starts without errors", `()=>fixtureErrors.length===0 && document.querySelectorAll('.ss-library-item').length===249`)
```

with:

```go
	check("app starts without errors", `()=>fixtureErrors.length===0 && document.querySelectorAll('.ss-library-item').length===252`) // 249 instruments plus the three Retro Speech chips
```

1e. After `	// ---- SID end ----` (:879), insert:

```go
	// ---- SPEECH ----
	// Retro Speech in Arrange (plan 4, acceptance 6): an al2 speech track added to the project (v5) renders its
	// clip through the speech Worker, shows the text on the lane and in the clip bar, plays audibly, and renders
	// again after a clip-bar text change. The speech track is appended, so tracks[1] stays what later checks use.
	for _, asset := range []string{"/js/vendor/speech/speech.wasm", "/js/vendor/speech/roms/sp0256a-al2.bin", "/js/vendor/speech/cmudict.bin", "/js/desktop/apps/synth-studio-speech-worker.js", "/js/desktop/apps/synth-studio-speech-host.js"} {
		resp, err := http.Get(srv.URL + asset)
		if err != nil {
			t.Fatal(err)
		}
		size := resp.ContentLength
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK || size == 0 {
			t.Fatalf("speech: %s is not served: status %d, length %d", asset, resp.StatusCode, size)
		}
	}
	rsWait := func(name, cond string, seconds int) {
		t.Helper()
		check(name, `async()=>{const ok=()=>{try{return !!(`+cond+`)}catch(e){return false}};const end=Date.now()+`+fmt.Sprint(seconds*1000)+`;while(Date.now()<end){if(ok())return true;await new Promise(r=>setTimeout(r,100))}return ok()}`)
	}
	rsState := `(()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.id===window.__rs.trackId),c=t&&t.clips.find(x=>x.id===window.__rs.clipId);return t&&c?SynthStudioSpeechHost.clips.state(t,c,{tempo:p.tempo,ppq:p.ppq}):'none'})()`
	page.MustElement("[data-work-tab=notes]").MustClick()
	check("speech: the host and model v5 are loaded", `()=>!!window.SynthStudioSpeechHost&&!!SynthStudioSpeechHost.clips&&Array.isArray(SynthStudioModel.SPEECH_CHIPS)`)
	page.MustEval(`async()=>{
		const M=SynthStudioModel,p=synthInstance().project();
		const t=M.addTrack(p,'speech');t.name='Speech';t.speech.chip='al2';
		const c=M.createClip('speech',0);c.name='Speech clip';c.speech={text:'hel-lo world',lang:'en'};
		c.notes=[[57,0,480],[60,480,480],[64,960,900]].map(([pitch,start,duration])=>({id:M.newID('note'),pitch,start,duration,velocity:0.9}));
		t.clips.push(c);
		window.__rs={trackId:t.id,clipId:c.id};
		await synthInstance().storage.newDocument(p,{dirty:true});
		synthInstance().editor.select(t.id,c.id);
	}`)
	rsWait("speech: the v5 project is loaded with the speech clip selected", `synthInstance().project().version===5&&synthInstance().editor.selection().clipId===window.__rs.clipId`, 10)
	rsWait("speech: the clip render settles", `['ready','failed','too_long'].includes(`+rsState+`)`, 90)
	check("speech: the clip is rendered with sound", `()=>{const p=synthInstance().project(),t=p.tracks.find(x=>x.id===window.__rs.trackId),c=t.clips.find(x=>x.id===window.__rs.clipId),b=SynthStudioSpeechHost.clips.buffer(t,c,{tempo:p.tempo,ppq:p.ppq});if(!b||b.sampleRate!==44100)return false;const d=b.getChannelData(0);let m=0;for(let i=0;i<d.length;i++)m=Math.max(m,Math.abs(d[i]));window.__rs.peak=m;return m>0.01}`)
	check("speech: the lane, the clip bar and the inspector show the speech clip", `()=>{const id=window.__rs.clipId,lane=document.querySelector('.ss-clip.ss-clip-speech[data-clip="'+id+'"] > span'),input=document.querySelector('[data-rs-clipbar] [data-rs-cliptext]');return !!lane&&lane.textContent==='hel-lo world'&&!!input&&input.value==='hel-lo world'&&!!document.querySelector('[data-rs-clipstate="ready"]')&&!!document.querySelector('[data-inspector] .ss-rs-tag')&&!document.querySelector('[data-inspector] select[data-instrument]')&&fixtureErrors.length===0}`)
	rsPeak := page.MustEval(`async()=>{const a=synthInstance().audio,p=synthInstance().project();p.tracks.forEach(t=>{t.solo=t.id===window.__rs.trackId});await a.unlock();a.play(p,0,()=>{},()=>{}).catch(e=>{window.__rs.playError=String(e)});let m=0;const end=Date.now()+5000;while(Date.now()<end&&m<=0.01){m=Math.max(m,a.meter());await new Promise(r=>setTimeout(r,20))}a.stop();return m}`).Num()
	if rsPeak <= 0.01 {
		t.Fatalf("speech: the speech clip is not audible in Arrange (meter peak %.4f); play error: %s; errors: %s", rsPeak, page.MustEval(`()=>String(window.__rs.playError||'')`).Str(), page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
	}
	page.MustEval(`()=>{const i=document.querySelector('[data-rs-clipbar] [data-rs-cliptext]');i.value='good-bye';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))}`)
	rsWait("speech: the clip-bar text is committed", `(()=>{const t=synthInstance().project().tracks.find(x=>x.id===window.__rs.trackId),c=t&&t.clips.find(x=>x.id===window.__rs.clipId);return !!c&&!!c.speech&&c.speech.text==='good-bye'})()`, 10)
	rsWait("speech: the changed clip render settles", `['ready','failed','too_long'].includes(`+rsState+`)`, 90)
	check("speech: the changed clip is rendered and shown on the lane", `()=>`+rsState+`==='ready'&&document.querySelector('.ss-clip.ss-clip-speech[data-clip="'+window.__rs.clipId+'"] > span').textContent==='good-bye'&&fixtureErrors.length===0`)
	// ---- SPEECH end ----
```

- [ ] **Step 2: Run it and see it fail**

The browser test is run by the controller only. The subagent compiles and vets it:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; gofmt -l ui\desktop_synth_studio_browser_test.go; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go vet ./ui; $LASTEXITCODE
```

Expected: no gofmt output, then `0`. If `go vet` fails, fix the Go syntax in the inserted block only.

Before Task 8, the browser run would fail at "app starts without errors" (249 items). After Tasks 1–8 it is expected to pass. The controller confirms in Step 4.

- [ ] **Step 3: Implement**

No product code changes in this task. Tasks 1–8 implement everything the block checks.

- [ ] **Step 4: Run it and see it pass**

The test-agent runs the final guards:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)^(TestShippedWebAssetsLoadNothingExternal|TestDesktopAuditedI18nKeysAndPlaceholders|TestDesktopAuditedI18nUsageHasNoEnglishInlineFallbacks|TestDesktopUsedI18nKeysExistInAllLanguages|TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'; go vet ./ui; go test ./cmd/assetpack/ -run '^TestDeterministicProductionPack$' -count=1
```

Expected:
- five `--- PASS` lines and `ok`. The line budget test must not name `synth-studio-model.js` or `synth-studio-demo-songs.js`. If it fails only on other files that Task 0 Step 4 already reported, note it and go on;
- `go vet` prints nothing;
- the assetpack test prints `ok`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; $LASTEXITCODE; node scripts/test-synth-studio-registration.mjs; $LASTEXITCODE; node scripts/test-synth-studio-recording.mjs; $LASTEXITCODE
```

Expected: the chain ends with `synth-studio-speech: all checks passed` and `0`, and the other two print `0`.

Controller runs:

```
AURAGO_RUN_BROWSER_SMOKE=1 GOCACHE='D:\dev-cache\go-build' GOTMPDIR='D:\tmp\go-build' go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m -v
```

Expected: `--- PASS: TestDesktopSynthStudioBrowser` and `ok`. On a failure, the `speech:` check name says which part of acceptance 6 failed.

- [ ] **Step 5: GitNexus + commit**

Stage `ui/desktop_synth_studio_browser_test.go` with the shared-file protocol (marker `speech|Speech`). The :22 and :23 hunks carry `speech` in their changed lines, and :80 carries it in its comment.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

Expected: the one path, then the change report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only; git commit -m "test(speech): browser acceptance for speech clips in Arrange" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; $sha = git log -1 --format=%H; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```

Expected: the one path, the commit summary, `0`.

After this commit, the reader-agent does one combined review of the ten commits (Tasks 0 to 9) against plan 0 (model contract, 4h, 4j, Arrange acceptance 6) and this plan. Fix only what the review marks as wrong, in one follow-up commit (`fix(speech): plan 4 review`). Do not run a second review loop.

---

## Self-review

**Spec and plan 0 coverage:**
- Demo songs split (Task 0): `synth-studio-demo-songs.js` exports `createDemoSongs(M)`; the model keeps `demo()`, `template()` and the private `demoSongs()` (call-time lookup, `E_DEMO_SONGS`); golden JSON before and after (ids removed) is identical; all five loader and test lists load the new file; the line budget gate is green without an allow-list entry.
- Model v5 contract (Task 2):
  - exports `SPEECH_CHIPS`, `SPEECH_DEFAULTS`, `SPEECH_TEXT_MAX` and `isSpeechTrack`;
  - validate accepts versions 1–5; `create()` stays v3;
  - `addTrack('speech')` sets v5 and copies the defaults; P21 keeps an audio track on a v5 project at v5;
  - the ranges, exact keys and control-character rule (checked with charCodeAt);
  - the validation order: the version check before plainObject, `trackKeysV`, `normalizedClip(..., allowSpeech)`, the cross-checks after the audio loop, `assertInstrument` and `createClip`;
  - speech tracks count toward the 15 melodic tracks.
- Audio engine 4j (Task 3): `speechBuffer` in `create` and `renderWav`; `normalizeProject` copies the speech fields; one audio event per clip with notes; buffer choice by instrument; `export.js:146`.
- MIDI: `approximateGM('speech')` is 54 (Task 4).
- Host 4h (Task 5): `Score.sing` gets `units: parsed.units` (F3.I1), a clip without voices is `empty` (F3.I4), `RATE`, `LIMITS`, `ASSETS`, `versioned`, `VERSION`, `status`, `ready`, `dictionary`, `german`, `ti99`, `parse`, `renderer`, `liveRenderer`, `clipKey` (P25), `createClips` (SID shape, `KEEP_UNUSED` 4, `pending`/`failed`/`too_long`, `empty`, `none`, retry, `retain` and `close`), `clips` and `audioBufferOf`.
- Worker protocol: the `init`/`engine`/`render`/`tables` messages and the failure codes match plan 0. Code 21 is retried by the next `prepare`.
- Arrange (Tasks 6 and 8):
  - D13 label;
  - P11 empty clips are not rendered;
  - P12 commit on change, with draft restore;
  - P14 drops on a speech lane;
  - D14 the `data-instrument` and `insert()` branches;
  - the clip bar DOM per plan 0 (`data-rs-clipbar`, `data-rs-cliptext`, `data-rs-cliplang`, `data-rs-clipstate`); `data-rs-clip-open` is left to plan 5;
  - library items, inspector and quick strip, guards, duplicate, silent `noteOn`, and dispose.
- i18n: all 18 keys in 16 languages (Task 1), with SAME_OK limited to the chip names.
- Tests:
  - `p4Arrange` covers every row of plan 0's `p4Arrange` line: v5 fields, ranges and errors; the v4 round trip; `addTrack('audio')` on v5; key changes; prune, retain, retry, `too_long` and `empty`.
  - It also checks the default Worker path with a FlakyWorker.
  - The browser block covers acceptance 6.

**Placeholder scan:** no TBD, TODO or "similar to". Every new file is given in full, and every edit is a concrete replace pair.

**Name consistency:**
- `spHost`, `spRelease`, `spPrepareSeq`, `spShown`, `spDraft`, `speechClipBuffer`, `prepareSpeech`, `scheduleSpeechPrepare`, `renderSpeechClip`, `commitSpeechClip`, `cleanSpeechText`, `speechNotice` and `speechNotices` match between Task 8 Step 3 and `p4App`.
- `clipAudioBuffer` matches in all three audio call sites.
- `renderInputs`, `VOICE_DEFAULTS` and `createClips(deps)`, with `settle`, `prepareInputs`, `render` and `makeBuffer`, match between the host and `p4Host`.
- `createDemoSongs`, `SynthStudioDemoSongs`, `demoSongs` and `E_DEMO_SONGS` match between the new file, the model and the model test.
- The CSS selectors in `p4Registration` exist in Task 7's stylesheet. The classes used in Task 8 (`ss-rs-cliptext`, `ss-rs-lang`, `ss-rs-tag`, `ss-rs-lib-icon`) exist there too.

**Shared-test safety:**
- RB-338 strings: `clips?.retain?.(id)`, the `H.clips.prepare(...)` string, `const kinds = new Set(clipRetained);` and the `updatedHistory` regex.
- SID strings: the release declaration, `sdRelease?.(); sdRelease = null;`, one `let` with `sdRelease`, and the `renderAudioClip`→`loadProject` slice, which only gains code.
- The recording extraction (an inline `noteOn` check that adds no free identifier; Task 8 Step 3s).
- The other scripts that load the model never call `demo()` or `template()`, so only the model test and the loader lists needed the new file (Task 0).
- All stay true. The one assertion that pinned adjacency (SID :1402/:1404) is updated in Task 7.

**No backslash-u:** the document contains none. The p4Editor check builds the escape with `String.fromCharCode(92)`, and the PowerShell checks build it with `[char]92`.

## Notes for the controller

**New in plan 4 (not named in plan 0):**
- Host:
  - `deps.settle` in `createClips` (default `dictionary()`). Every `cache.set` happens inside `prepare`, and every key it stores is computed after `await settle()`, so `VERSION().dict` does not flip between prepare and play. `buffer`, `state` and `failed` only read: a lookup before the dictionary settles uses `'pending'` and finds nothing, which is correct. A failed dictionary keeps the distinct `'none'`, because the NRL fallback renders differently (F2.I2).
  - The clip key carries `VERSION().lexicon` (`Lexicon.VERSION`) but no hash of the German rules, so a change to the output of `de-rules.json` must bump `Lexicon.VERSION` (a plan 2 rule; `p4Host` pins the key list).
  - The clip key reads the voice from the normalized `renderInputs().voice` (canonical key order, defaults filled in). For every validated project that equals plan 0 P25's `track.speech` (F4.M3).
  - A clip whose `prepareInputs` result has no voices (all notes start after the clip end, plan 3) becomes `'empty'` and is not rendered, instead of failing with code 31 (F3.I4). `onReady` still fires for it.
  - `defaultPrepareInputs` passes `units: parsed.units` to `Score.sing` (F3.I1), so a `_` unit stays one slot. Plan 6 passes it too; plan 5 uses `liveHead`, `liveTail` and `speak` only.
  - The `status()` fields `dict` and `german`.
  - `VERSION().dict` is `'pending'` before the dictionary loads.
  - `renderer().warm()`.
  - The `renderInputs` export (canonical voice order `VOICE_KEYS`; notes sorted by start, pitch, duration and velocity) and the `VOICE_DEFAULTS` export.
  - `liveRenderer()` is built now but unused until plan 5.
  - Error code 31 for a request with 0 or more than 4 voices, or a bad length.
- Model:
  - the error texts of E_PROJECT_SPEECH;
  - 'Speech tracks require project version 5.' (`assertInstrument` and `validate`);
  - 'Speech tracks require project version 3 or later.' (`addTrack`);
  - 'An audio clip cannot carry speech text.';
  - the version message 'Only Synth Studio project versions 1, 2, 3, 4 and 5 are supported.'
- `synth-studio.js`:
  - `spDraft`, `spShown`, `spPrepareSeq`, `speechNotice`, `speechNotices`, `cleanSpeechText` and `commitSpeechClip`;
  - the blur commit (a restored draft that the user leaves unchanged is still committed);
  - the `designer` reset for speech tracks (:1377).
- Editor: the clip move guard (clips do not move between speech and non-speech lanes).
- CSS: the classes `ss-rs-cliptext`, `ss-rs-tag` and `ss-rs-lib-icon`. Speech library items show a `ss-rs-lib-icon` span instead of a preview button, which keeps the first-child button styling of the name intact.
- The `synth-studio.js` keep-hunk marker `speech|Speech|instLabel|noSynth|rs-cliptext|spRelease`.
- The `rsState` Go helper in the browser test. `rsKey` is not added; plan 5 adds it.

**Behaviour changes in existing tests and UI:**
- The browser library count goes from 249 to 252.
- Every loader list of the Synth Studio scripts (module-loader, the registration test, both browser tests) gains `synth-studio-demo-songs.js` right after the model, and the model test loads it into the model's realm (Task 0).
- The SID loader assertion (:1402/:1404) is rewritten to tolerate the speech scripts.
- The registration test expects the eight scripts and the stylesheet. Plan 5 must add its bundle there.
- The global track select (:342) now shows 'RB-338' for audio tracks instead of the raw 'audio', the same as the rail and the mixer.

**Model split (decided by the controller):**
- Task 0 moves the demo songs out, so the model drops from 1106 to 793 lines and to about 870 after Task 2. No allow-list entry is added to `ui/desktop_js_line_budget_test.go`.
- `synth-studio.js` (about 1560 lines, already listed) stays far above the 800-line target. The new `synth-studio-demo-songs.js` has 350 lines.
- Task 0 changes no behaviour. If the golden check differs, the move is wrong: do not change the golden check.
- Plan 6 loads `synth-studio-demo-songs.js` in its realm and page lists (it is already written that way).

**Unverified (check when executing):**
- The plan 1–3 module APIs as used by the host: `Abi.packEvents`, `Abi.EV.STOP`, `Abi.ROM_BYTES`, `Lexicon.openDictionary(bytes, {})`, `Lexicon.createGerman` (awaited, so sync or async both work), `Text.parse`, `Ti99.validate`/`prepare` and `Score.sing`.
- That those modules load through `new Function('module','exports', src)`.
- That `main()` in the test file has the plan 0 shape.
- That the Worker answers `engine` with `engineReady {chips}`.
- Browser timing: the dictionary download, wasm compile and two renders must fit the 90 s waits and the page's 300 s overall timeout (:52, unchanged).
- Translations may not load in the fixture, so the browser checks avoid translated text.
- `play`'s `info` variable at :702 is the one from :606/:749, as in the current code.

**For plan 5:**
- `composer.hold` on speech tracks (:962) still voices nothing useful.
- Route `noteOn` and `audition` on speech tracks through `live()`.
- Add the "Open in Speech tab" button (`data-rs-clip-open`) into the clip bar markup of `renderSpeechClip`.
- Add `rsKey` to the browser block.
- Add the speech bundle to the module-loader, the registration test and `p4Registration` (which checks order, not adjacency, after the eight scripts).

**Risks:**
- GitNexus impact will likely report HIGH for `validate`, `addTrack`, `normalizeProject` and `prepareClips`. The changes are additive and covered by `npm run test:synth-studio` and the browser run.
- Other sessions edit `synth-studio.js`, the lang files and `module-loader.js`. The keep-hunk protocol stops on foreign lines rather than committing them.

## Execution notes (2026-12-16)

- **Commits.** 4216ae5de (Task 0), 140df4e32 (Task 1), bd3c86453 (Task 2), 9bc2d14ad (the recording test repaired; it now runs in `npm run test:synth-studio`), d3743bfe0 (Task 3), 3f87ef325 (Task 4), e8d043622 (Task 5), e616bb33f (Task 6), 6616f780f (Task 7), df4fe6efa (Task 8), 73e81794b (Task 9), then the fixes 22f64eaa8, 5fddbc1d9 and 0754d06ef. Where the task texts differ, the code wins.
- **Task 3.** `renderWav` never defined `looping`. Every WAV or stem export of a project with an audio clip failed from 257979bb2 (2026-11-20) until d3743bfe0.
- **Task 5 test.** The `settle` stub was removed from the default-render block.
- **Task 7.** The stylesheet uses `--ss-*` variables only.
- **Task 8.** Step 3v occurs twice in the file. Both places were changed.
- **Fix: equal loudness.** The three chips were not equally loud. `LEVEL_DB` (`ti99` 1, `sc01` 0, `al2` 11 dB) is added to the gain in `gainOf`. Measured LUFS before the fix: ti99 -21.7, sc01 -19.7, al2 -32.1.
- **Fix: failed files.** A failed ROM, wasm, dictionary or German-rules load is tried again on the next call. The Worker has time limits (`LIMITS.startMs` 30 s, `LIMITS.renderMs` 120 s). The German state is part of the clip key (`VERSION().de`).
- **Fix: typed text.** Typed text in the Arrange clip bar is kept on a click, Ctrl+S, Play, export and close (`flushSpeechText`). Play waits at most 10 s for the clips, then shows a message.
- **Fix: messages.** Problems are shown after Play and after export.
- **Checks.** `npm run test:synth-studio` passes. The browser test `TestDesktopSynthStudioBrowser` passed twice; the second run had three new mouse and keyboard checks. Manual probes with a blocked server (ROM, wasm, dictionary, German rules): each one recovers on the next Play.
- **Known and accepted.**
  - There is no memory cap for buffers in use.
  - A dictionary that stays unreachable is asked again on every prepare.
  - The first click after typing in other number and text fields (tempo, track name) can still be lost. This was so before plan 4.
