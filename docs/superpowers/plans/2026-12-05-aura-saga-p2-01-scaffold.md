### Task 1: Scaffold: 51 modules, stubs, test kit

Phase 1 left 17 core modules. This task registers the 34 new modules (8 core, 26 DOM) in the load order, creates each as an empty stub, and teaches the test kit the two kinds of module. After it, every later task replaces stubs with real files and never touches a file that another task of the same wave owns.

A stub is the module header, the IIFE and an empty export. The test kit loads all 51 files into one sandbox that has no `window`, which is why a DOM module may have no top-level side effect besides its export.

**Files:**
- Modify: `scripts/aura-saga-test-kit.mjs`
- Test: `scripts/test-aura-saga-kit.mjs`
- Modify: `assets/aura-saga/modules.json`
- Modify: `package.json` (the `test:aura-saga` line)
- Create: `ui/js/desktop/apps/aura-saga/words.js`
- Create: `ui/js/desktop/apps/aura-saga/sentence.js`
- Create: `ui/js/desktop/apps/aura-saga/offers.js`
- Create: `ui/js/desktop/apps/aura-saga/scene.js`
- Create: `ui/js/desktop/apps/aura-saga/pacing.js`
- Create: `ui/js/desktop/apps/aura-saga/interlude.js`
- Create: `ui/js/desktop/apps/aura-saga/log-core.js`
- Create: `ui/js/desktop/apps/aura-saga/prefs.js`
- Create: `ui/js/desktop/apps/aura-saga/kit.js`
- Create: `ui/js/desktop/apps/aura-saga/net.js`
- Create: `ui/js/desktop/apps/aura-saga/i18n.js`
- Create: `ui/js/desktop/apps/aura-saga/save.js`
- Create: `ui/js/desktop/apps/aura-saga/art.js`
- Create: `ui/js/desktop/apps/aura-saga/stage-paint.js`
- Create: `ui/js/desktop/apps/aura-saga/stage-grade.js`
- Create: `ui/js/desktop/apps/aura-saga/stage-fx.js`
- Create: `ui/js/desktop/apps/aura-saga/stage-sprites.js`
- Create: `ui/js/desktop/apps/aura-saga/stage.js`
- Create: `ui/js/desktop/apps/aura-saga/audio-synth.js`
- Create: `ui/js/desktop/apps/aura-saga/audio-music.js`
- Create: `ui/js/desktop/apps/aura-saga/audio-ambience.js`
- Create: `ui/js/desktop/apps/aura-saga/audio.js`
- Create: `ui/js/desktop/apps/aura-saga/ui-log.js`
- Create: `ui/js/desktop/apps/aura-saga/ui-input.js`
- Create: `ui/js/desktop/apps/aura-saga/ui-actions.js`
- Create: `ui/js/desktop/apps/aura-saga/ui-hud.js`
- Create: `ui/js/desktop/apps/aura-saga/ui-panels.js`
- Create: `ui/js/desktop/apps/aura-saga/ui-page.js`
- Create: `ui/js/desktop/apps/aura-saga/ui-shelf.js`
- Create: `ui/js/desktop/apps/aura-saga/ui-menu.js`
- Create: `ui/js/desktop/apps/aura-saga/flow-queue.js`
- Create: `ui/js/desktop/apps/aura-saga/flow-play.js`
- Create: `ui/js/desktop/apps/aura-saga/flow.js`
- Create: `ui/js/desktop/apps/aura-saga/app.js`
- Create: `scripts/test-aura-saga-sentence.mjs`
- Create: `scripts/test-aura-saga-i18n.mjs`
- Create: `scripts/test-aura-saga-scene.mjs`
- Create: `scripts/test-aura-saga-dom.mjs`
- Create: `scripts/test-aura-saga-store.mjs`
- Create: `scripts/test-aura-saga-stage.mjs`
- Create: `scripts/test-aura-saga-audio.mjs`
- Create: `scripts/test-aura-saga-ui.mjs`
- Create: `scripts/test-aura-saga-flow.mjs`
- Create: `scripts/aura-saga-i18n.mjs`

- [ ] **Step 1: Extend the test kit and its test**

The kit learns `CORE_MODULES`, `DOM_MODULES`, `scanDom` (the rules for DOM modules) and `probeLang`; its test expects 51 module rows. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/scripts/aura-saga-test-kit.mjs b/scripts/aura-saga-test-kit.mjs
index 9e6362c5a..7cc9856b8 100644
--- a/scripts/aura-saga-test-kit.mjs
+++ b/scripts/aura-saga-test-kit.mjs
@@ -1,4 +1,4 @@
-// AuraSaga test kit: loads the core modules into a guarded vm sandbox and offers the shared test helpers.
+// AuraSaga test kit: loads all modules into a guarded vm sandbox and offers the shared test helpers and scans.
 import fs from 'node:fs';
 import path from 'node:path';
 import vm from 'node:vm';
@@ -23,7 +23,10 @@ export function readJson(relPath) {
     }
 }
 
-export const MODULES = readJson('assets/aura-saga/modules.json').modules.map((m) => m.file.replace(/[.]js$/, ''));
+const MANIFEST_ROWS = readJson('assets/aura-saga/modules.json').modules.map((m) => ({ name: m.file.replace(/[.]js$/, ''), kind: m.kind }));
+export const MODULES = MANIFEST_ROWS.map((m) => m.name);
+export const CORE_MODULES = MANIFEST_ROWS.filter((m) => m.kind === 'core').map((m) => m.name);
+export const DOM_MODULES = MANIFEST_ROWS.filter((m) => m.kind === 'dom').map((m) => m.name);
 
 const BOOTSTRAP = `(function (g) {
     const SafeMath = Object.create(Math);
@@ -99,9 +102,10 @@ const LOADER_LINE = "})(typeof window !== 'undefined' ? window : globalThis);";
 const HEADER = /^\/\* AuraSaga ([a-z0-9-]+): .+ DOM-free\. \*\/\s*$/;
 const MAX_LINES = 700;
 
-export function scanCore(moduleName) {
+// `source` replaces the file text; the kit suite uses it to test the rules on inline strings.
+export function scanCore(moduleName, source) {
     const rel = APP_DIR + '/' + moduleName + '.js';
-    const lines = readText(path.join(ROOT_DIR, rel)).split('\n');
+    const lines = (source === undefined ? readText(path.join(ROOT_DIR, rel)) : source).split('\n');
     if (lines.length && lines[lines.length - 1] === '') lines.pop();
     const out = [];
     const head = HEADER.exec(lines[0] || '');
@@ -118,6 +122,66 @@ export function scanCore(moduleName) {
     return out;
 }
 
+// ---- static scan of DOM modules (contract 1.3) ------------------------------------------------
+
+const DOM_HEADER = /^\/\* AuraSaga ([a-z0-9-]+): \S.*\. DOM\. \*\/\s*$/;
+const DOM_FORBIDDEN = [
+    [/\.innerHTML\b/, '.innerHTML'],
+    [/outerHTML/, 'outerHTML'],
+    [/insertAdjacentHTML/, 'insertAdjacentHTML'],
+    [/\bdocument\s*\.\s*write\b/, 'document.write'],
+    [/\beval\s*\(/, 'eval('],
+    [/\bnew\s+Function\b/, 'new Function'],
+    [/\bimport\s*\(/, 'import('],
+    [/XMLHttpRequest/, 'XMLHttpRequest'],
+    [/https?:\/\//, 'http(s)://']
+];
+// Seams: a construct may appear only in the listed module(s).
+const DOM_SEAMS = [
+    [/\bfetch\s*\(/, 'fetch(', ['net']],
+    [/\bnew\s+Image\b/, 'new Image', ['net']],
+    [/\blocalStorage\b/, 'localStorage', ['save']],
+    [/AudioContext/, 'AudioContext', ['audio']],
+    [/\bdocument\s*\./, 'document.', ['kit']],
+    [/\bsetTimeout\b/, 'setTimeout', ['kit']],
+    [/\bsetInterval\b/, 'setInterval', ['kit']],
+    [/\brequestAnimationFrame\b/, 'requestAnimationFrame', ['kit']],
+    [/\bperformance\s*\.\s*now\b/, 'performance.now', ['kit']],
+    [/\bDate\.now\s*\(/, 'Date.now(', ['kit']],
+    [/\bMath\.random\s*\(/, 'Math.random(', ['kit']],
+    [/\bmatchMedia\b/, 'matchMedia', ['kit']],
+    [/\bResizeObserver\b/, 'ResizeObserver', ['kit']],
+    [/\bIntl\s*\./, 'Intl.', ['kit']]
+];
+
+// `source` replaces the file text; the kit suite uses it to test the rules on inline strings.
+export function scanDom(moduleName, source) {
+    const rel = APP_DIR + '/' + moduleName + '.js';
+    const lines = (source === undefined ? readText(path.join(ROOT_DIR, rel)) : source).split('\n');
+    if (lines.length && lines[lines.length - 1] === '') lines.pop();
+    const out = [];
+    const head = DOM_HEADER.exec(lines[0] || '');
+    if (!head || head[1] !== moduleName) {
+        out.push(moduleName + ':1 header must be "/* AuraSaga ' + moduleName + ': <summary>. DOM. */"');
+    }
+    let last = lines.length - 1;
+    while (last > 0 && lines[last].trim() === '') last -= 1;
+    if ((lines[last] || '').trim() !== LOADER_LINE) out.push(moduleName + ':' + (last + 1) + ' last line must be the loader line');
+    lines.forEach((line, i) => {
+        if (line.trim() === LOADER_LINE) return;
+        for (const [re, label] of DOM_FORBIDDEN) {
+            if (re.test(line)) out.push(moduleName + ':' + (i + 1) + ' forbidden ' + label);
+        }
+        for (const [re, label, owners] of DOM_SEAMS) {
+            if (re.test(line) && !owners.includes(moduleName)) {
+                out.push(moduleName + ':' + (i + 1) + ' ' + label + ' only allowed in ' + owners.join(', '));
+            }
+        }
+    });
+    if (lines.length >= MAX_LINES) out.push(moduleName + ' has ' + lines.length + ' lines (limit ' + MAX_LINES + ')');
+    return out;
+}
+
 // ---- data loaders -----------------------------------------------------------------------------
 
 export function readPackFiles(relDir) {
@@ -133,3 +197,16 @@ export function readTable(relPath) {
     if (!fs.existsSync(path.join(ROOT_DIR, relPath))) return {};
     return readJson(relPath);
 }
+
+// German `lang` of the probe: the UI source table and the lexicon source merged into one flat table
+// (saga.ui.* + saga.lex.*, the merge the i18n generator does), plus the probe's own table.
+// Needs SG.words.lang (Part A); call it only from inside a check, never at load time.
+export function probeLang(SG) {
+    if (!SG || !SG.words || typeof SG.words.lang !== 'function') {
+        throw new Error("probeLang: SG.words.lang is missing (words.js is written by Part A); use loadCore(['words']) and call probeLang inside a check");
+    }
+    const uiRel = 'assets/aura-saga/i18n/de.json';
+    if (!fs.existsSync(path.join(ROOT_DIR, uiRel))) throw new Error('probeLang: ' + uiRel + ' is missing (written by Part A)');
+    const ui = Object.assign({}, readJson(uiRel), readJson('assets/aura-saga/lexicon/de.json'));
+    return SG.words.lang('de', ui, [readJson('ui/lang/aura-saga/probe/de.json')]);
+}
```

```diff
diff --git a/scripts/test-aura-saga-kit.mjs b/scripts/test-aura-saga-kit.mjs
index 9f3240de0..4e03afc91 100644
--- a/scripts/test-aura-saga-kit.mjs
+++ b/scripts/test-aura-saga-kit.mjs
@@ -2,13 +2,17 @@
 import assert from 'node:assert/strict';
 import fs from 'node:fs';
 import path from 'node:path';
-import { ROOT_DIR, APP_DIR, MODULES, loadCore, check, summary, scanCore, readJson } from './aura-saga-test-kit.mjs';
+import { ROOT_DIR, APP_DIR, MODULES, CORE_MODULES, DOM_MODULES, loadCore, check, summary, scanCore, scanDom, probeLang, readJson } from './aura-saga-test-kit.mjs';
 
 const SG = loadCore(['core', 'rng']);
 const j = (v) => JSON.parse(JSON.stringify(v));
 
 const EXPECTED_MODULES = ['core', 'rng', 'pack-schema', 'pack', 'rules', 'text', 'world', 'state', 'dialogue',
     'commands', 'engine', 'triggers', 'lexicon', 'parser', 'director', 'ai-validate', 'save-core'];
+const NEW_CORE = ['words', 'sentence', 'offers', 'scene', 'pacing', 'interlude', 'log-core', 'prefs'];
+const NEW_DOM = ['kit', 'net', 'i18n', 'save', 'art', 'stage-paint', 'stage-grade', 'stage-fx', 'stage-sprites', 'stage',
+    'audio-synth', 'audio-music', 'audio-ambience', 'audio', 'ui-log', 'ui-input', 'ui-actions', 'ui-hud', 'ui-panels',
+    'ui-page', 'ui-shelf', 'ui-menu', 'flow-queue', 'flow-play', 'flow', 'app'];
 
 await check('namespace constants', () => {
     assert.equal(SG.VERSION, 1);
@@ -109,19 +113,65 @@ await check('rng int range and pick', () => {
     assert.equal(s.pick([]), undefined);
 });
 
-await check('modules.json lists the 17 core modules in order', () => {
+await check('modules.json lists 51 rows: 25 core, then 26 dom with app last', () => {
     const manifest = readJson('assets/aura-saga/modules.json');
     assert.equal(manifest.version, 1);
     assert.equal(manifest.base, '/js/desktop/apps/aura-saga/');
-    assert.deepEqual(manifest.modules.map((m) => m.file), EXPECTED_MODULES.map((n) => n + '.js'));
-    assert.ok(manifest.modules.every((m) => m.kind === 'core'));
-    assert.deepEqual(MODULES, EXPECTED_MODULES);
+    assert.equal(manifest.modules.length, 51);
+    const names = EXPECTED_MODULES.concat(NEW_CORE, NEW_DOM);
+    assert.deepEqual(manifest.modules.map((m) => m.file), names.map((n) => n + '.js'));
+    assert.deepEqual(manifest.modules.map((m) => m.kind), names.map((n) => (NEW_DOM.includes(n) ? 'dom' : 'core')));
+    assert.deepEqual(MODULES, names);
+    assert.equal(CORE_MODULES.length, 25);
+    assert.equal(DOM_MODULES.length, 26);
+    assert.equal(DOM_MODULES[DOM_MODULES.length - 1], 'app');
 });
 
-await check('scanCore finds no violation in existing modules', () => {
-    const present = MODULES.filter((n) => fs.existsSync(path.join(ROOT_DIR, APP_DIR, n + '.js')));
-    assert.ok(present.includes('core') && present.includes('rng'));
-    for (const name of present) assert.deepEqual(scanCore(name), [], name);
+await check('scanCore finds no violation in the core modules', () => {
+    for (const name of CORE_MODULES) {
+        assert.ok(fs.existsSync(path.join(ROOT_DIR, APP_DIR, name + '.js')), name + ' is missing');
+        assert.deepEqual(scanCore(name), [], name);
+    }
+});
+
+await check('scanDom finds no violation in the dom modules', () => {
+    for (const name of DOM_MODULES) {
+        assert.ok(fs.existsSync(path.join(ROOT_DIR, APP_DIR, name + '.js')), name + ' is missing');
+        assert.deepEqual(scanDom(name), [], name);
+    }
+});
+
+await check('scanDom rules: header, loader line, seams, forbidden constructs', () => {
+    const LOADER = "})(typeof window !== 'undefined' ? window : globalThis);";
+    const mod = (name, body, tag = 'DOM.') => '/* AuraSaga ' + name + ': does a thing. ' + tag + ' */\n(function (root) {\n' + body + '\n' + LOADER + '\n';
+    assert.deepEqual(scanDom('net', mod('net', "    fetch('x');")), []);
+    assert.deepEqual(scanDom('net', mod('net', '    const i = new Image();')), []);
+    assert.equal(scanDom('stage', mod('stage', "    fetch('x');")).length, 1);
+    assert.equal(scanDom('stage', mod('stage', '    new Image();')).length, 1);
+    assert.deepEqual(scanDom('save', mod('save', '    localStorage.getItem(1);')), []);
+    assert.equal(scanDom('net', mod('net', '    localStorage.getItem(1);')).length, 1);
+    assert.deepEqual(scanDom('audio', mod('audio', '    new AudioContext();')), []);
+    assert.equal(scanDom('audio-music', mod('audio-music', '    new AudioContext();')).length, 1);
+    for (const code of ['document.createElement(1);', 'setTimeout(f, 1);', 'setInterval(f, 1);', 'requestAnimationFrame(f);',
+        'performance.now();', 'Date.now();', 'Math.random();', 'matchMedia(q);', 'new ResizeObserver(f);', 'Intl.DateTimeFormat();']) {
+        assert.deepEqual(scanDom('kit', mod('kit', '    ' + code)), [], 'kit ' + code);
+        assert.equal(scanDom('ui-log', mod('ui-log', '    ' + code)).length, 1, 'ui-log ' + code);
+    }
+    for (const code of ['x.innerHTML = 1;', 'x.outerHTML = 1;', 'x.insertAdjacentHTML(1);', 'document.write(1);', 'eval(1);',
+        'new Function(1);', 'import(1);', 'new XMLHttpRequest();', "const u = 'http://a';", "const u = 'https://a';"]) {
+        assert.ok(scanDom('kit', mod('kit', '    ' + code)).length >= 1, code);
+    }
+    assert.equal(scanDom('ui-log', mod('ui-log', '', 'DOM-free.')).length, 1);
+    assert.equal(scanDom('ui-log', mod('kit', '')).length, 1);
+    assert.equal(scanDom('ui-log', '/* AuraSaga ui-log: x. DOM. */\n(function (root) {\n})();\n').length, 1);
+    assert.equal(scanDom('ui-log', mod('ui-log', '    // x\n'.repeat(700))).length, 1);
+    assert.equal(scanCore('words', mod('words', '', 'DOM-free.')).length, 0);
+});
+
+await check('probeLang fails clearly while SG.words.lang does not exist', () => {
+    const lang = SG.words && SG.words.lang;
+    if (typeof lang === 'function') return;
+    assert.throws(() => probeLang(SG), /SG\.words\.lang is missing/);
 });
 
 await check('sandbox blocks Math.random and Date.now', () => {
```

- [ ] **Step 2: Run the kit test and see it fail**

The module list still has the 17 rows of phase 1.

Run: `node scripts/test-aura-saga-kit.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL modules.json lists 51 rows: 25 core, then 26 dom with app last`

- [ ] **Step 3: Register the 34 new modules in the load order**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/assets/aura-saga/modules.json b/assets/aura-saga/modules.json
index 92984a492..f0b074e6b 100644
--- a/assets/aura-saga/modules.json
+++ b/assets/aura-saga/modules.json
@@ -18,6 +18,40 @@
     { "file": "parser.js", "kind": "core" },
     { "file": "director.js", "kind": "core" },
     { "file": "ai-validate.js", "kind": "core" },
-    { "file": "save-core.js", "kind": "core" }
+    { "file": "save-core.js", "kind": "core" },
+    { "file": "words.js", "kind": "core" },
+    { "file": "sentence.js", "kind": "core" },
+    { "file": "offers.js", "kind": "core" },
+    { "file": "scene.js", "kind": "core" },
+    { "file": "pacing.js", "kind": "core" },
+    { "file": "interlude.js", "kind": "core" },
+    { "file": "log-core.js", "kind": "core" },
+    { "file": "prefs.js", "kind": "core" },
+    { "file": "kit.js", "kind": "dom" },
+    { "file": "net.js", "kind": "dom" },
+    { "file": "i18n.js", "kind": "dom" },
+    { "file": "save.js", "kind": "dom" },
+    { "file": "art.js", "kind": "dom" },
+    { "file": "stage-paint.js", "kind": "dom" },
+    { "file": "stage-grade.js", "kind": "dom" },
+    { "file": "stage-fx.js", "kind": "dom" },
+    { "file": "stage-sprites.js", "kind": "dom" },
+    { "file": "stage.js", "kind": "dom" },
+    { "file": "audio-synth.js", "kind": "dom" },
+    { "file": "audio-music.js", "kind": "dom" },
+    { "file": "audio-ambience.js", "kind": "dom" },
+    { "file": "audio.js", "kind": "dom" },
+    { "file": "ui-log.js", "kind": "dom" },
+    { "file": "ui-input.js", "kind": "dom" },
+    { "file": "ui-actions.js", "kind": "dom" },
+    { "file": "ui-hud.js", "kind": "dom" },
+    { "file": "ui-panels.js", "kind": "dom" },
+    { "file": "ui-page.js", "kind": "dom" },
+    { "file": "ui-shelf.js", "kind": "dom" },
+    { "file": "ui-menu.js", "kind": "dom" },
+    { "file": "flow-queue.js", "kind": "dom" },
+    { "file": "flow-play.js", "kind": "dom" },
+    { "file": "flow.js", "kind": "dom" },
+    { "file": "app.js", "kind": "dom" }
   ]
 }
```

- [ ] **Step 4: Create the 8 core stubs**

File: `ui/js/desktop/apps/aura-saga/words.js`

```js
/* AuraSaga words: text helpers shared by core and DOM: template fill, in-world line lookup with story override and variants, display names, article stripping and the story-locale lang bundle. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.words = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/sentence.js`

```js
/* AuraSaga sentence: readable command sentences, exact-sentence matching, meta words and input resolution. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.sentence = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/offers.js`

```js
/* AuraSaga offers: command list to grouped offers with labels, sentences, cost text, disabled reasons and default actions. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.offers = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/scene.js`

```js
/* AuraSaga scene: what the stage shows: picture, sprites, hotspots, fx, grade, ambience, music and look, cue handling and the presentation check. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.scene = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/pacing.js`

```js
/* AuraSaga pacing: engine events to ordered presentation steps with waits, and ending view keys. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.pacing = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/interlude.js`

```js
/* AuraSaga interlude: AI-window play through the hand-written fallbacks. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.interlude = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/log-core.js`

```js
/* AuraSaga log-core: log entry builders, cleaning a loaded log and the sticky snapshot in the save log. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.logCore = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/prefs.js`

```js
/* AuraSaga prefs: settings defaults and cleaning, progress model. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.prefs = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 5: Create the 26 DOM stubs**

File: `ui/js/desktop/apps/aura-saga/kit.js`

```js
/* AuraSaga kit: element creation, events, clock, randomness, motion and activity watchers; the only file that touches browser globals. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.kit = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/net.js`

```js
/* AuraSaga net: every network read: versioned same-origin paths with validated parts, size caps and timeouts. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.net = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/i18n.js`

```js
/* AuraSaga i18n: locale choice, loading the UI and story tables and the T text facade. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.i18n = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/save.js`

```js
/* AuraSaga save: localStorage store with memory fallback: slots, settings, progress and backups of damaged data. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.save = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/art.js`

```js
/* AuraSaga art: picture and atlas loading, frame timing and negative cache. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.art = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/stage-paint.js`

```js
/* AuraSaga stage-paint: the designed look without pictures: backdrop plate, covers, ornaments and word glyphs. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.stagePaint = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/stage-grade.js`

```js
/* AuraSaga stage-grade: grading presets, blending and vignette. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.stageGrade = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/stage-fx.js`

```js
/* AuraSaga stage-fx: procedural stage effects. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.stageFx = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/stage-sprites.js`

```js
/* AuraSaga stage-sprites: sprite layout, animation and hit tests. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.stageSprites = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/stage.js`

```js
/* AuraSaga stage: the single canvas pipeline: crossfade, drift, layers, grade, card, hover label and frame loop. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.stage = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/audio-synth.js`

```js
/* AuraSaga audio-synth: noise buffers, voices and sound effect definitions. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.audioSynth = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/audio-music.js`

```js
/* AuraSaga audio-music: procedural music presets and their moods. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.audioMusic = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/audio-ambience.js`

```js
/* AuraSaga audio-ambience: ambience beds with timed events and crossfades. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.audioAmbience = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/audio.js`

```js
/* AuraSaga audio: audio context, unlock, bus graph, volumes and activity. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.audio = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/ui-log.js`

```js
/* AuraSaga ui-log: story log: typewriter, segments, glyph words, speaker lines, marks and candidate chips. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.uiLog = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/ui-input.js`

```js
/* AuraSaga ui-input: the command line: history, Tab completion, pending ghost and writing a sentence. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.uiInput = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/ui-actions.js`

```js
/* AuraSaga ui-actions: chips, compass, verb bar, inventory and talk topics. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.uiActions = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/ui-hud.js`

```js
/* AuraSaga ui-hud: meter strip, place and phase label and save marks. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.uiHud = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/ui-panels.js`

```js
/* AuraSaga ui-panels: tabs for slots, word sets, journal and records. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.uiPanels = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/ui-page.js`

```js
/* AuraSaga ui-page: in-world pages over the stage: beat choices, interlude options, continue and ending. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.uiPage = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/ui-shelf.js`

```js
/* AuraSaga ui-shelf: covers, begin and resume, notes. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.uiShelf = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/ui-menu.js`

```js
/* AuraSaga ui-menu: overlay menu: main, save, load, settings and help. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.uiMenu = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/flow-queue.js`

```js
/* AuraSaga flow-queue: plays steps with timers: typewriter, pauses, fades, marks, skip and flush. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.flowQueue = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/flow-play.js`

```js
/* AuraSaga flow-play: the turn runner: input to engine to events to sticky to steps, interludes, endings and autosave. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.flowPlay = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/flow.js`

```js
/* AuraSaga flow: screen state machine: boot, shelf, loading, menu, errors and key routing. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.flow = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/app.js`

```js
/* AuraSaga app: desktop entry, sessions per window and debug snapshot. DOM. */
(function (root) {
    'use strict';
    root.AuraSagaApp = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 6: Create the stub suites and the stub generator**

Each stub suite prints `ok 0 checks`, so the npm script can already name all of them.

File: `scripts/test-aura-saga-sentence.mjs`

```js
// AuraSaga sentence suite: stub from Part 0, replaced by its owner.
console.log('ok 0 checks');
```

File: `scripts/test-aura-saga-i18n.mjs`

```js
// AuraSaga i18n suite: stub from Part 0, replaced by its owner.
console.log('ok 0 checks');
```

File: `scripts/test-aura-saga-scene.mjs`

```js
// AuraSaga scene suite: stub from Part 0, replaced by its owner.
console.log('ok 0 checks');
```

File: `scripts/test-aura-saga-dom.mjs`

```js
// AuraSaga dom suite: stub from Part 0, replaced by its owner.
console.log('ok 0 checks');
```

File: `scripts/test-aura-saga-store.mjs`

```js
// AuraSaga store suite: stub from Part 0, replaced by its owner.
console.log('ok 0 checks');
```

File: `scripts/test-aura-saga-stage.mjs`

```js
// AuraSaga stage suite: stub from Part 0, replaced by its owner.
console.log('ok 0 checks');
```

File: `scripts/test-aura-saga-audio.mjs`

```js
// AuraSaga audio suite: stub from Part 0, replaced by its owner.
console.log('ok 0 checks');
```

File: `scripts/test-aura-saga-ui.mjs`

```js
// AuraSaga ui suite: stub from Part 0, replaced by its owner.
console.log('ok 0 checks');
```

File: `scripts/test-aura-saga-flow.mjs`

```js
// AuraSaga flow suite: stub from Part 0, replaced by its owner.
console.log('ok 0 checks');
```

File: `scripts/aura-saga-i18n.mjs`

```js
// AuraSaga i18n generator: stub from Part 0, replaced by Part A.
console.log('aura-saga-i18n: stub, nothing to generate or check yet');
```

- [ ] **Step 7: Add the new suites to the npm script**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/package.json b/package.json
index c61138c2f..5f580de92 100644
--- a/package.json
+++ b/package.json
@@ -11,7 +11,7 @@
     "build:aura-drift": "node scripts/build-aura-drift-audio.mjs --check && node scripts/build-aura-drift-vendor.mjs && node scripts/build-aura-drift-woof-lines.mjs",
     "test:startrader": "node scripts/startrader-i18n.mjs --check && node scripts/test-startrader-music.mjs && node scripts/test-startrader-assets.mjs --allow-missing",
     "test:aura-drift": "node scripts/test-aura-drift-globals.mjs && node scripts/test-aura-drift-physics.mjs && node scripts/test-aura-drift-tracks.mjs && node scripts/test-aura-drift-balance.mjs && node scripts/test-aura-drift-tricks.mjs && node scripts/test-aura-drift-features.mjs && node scripts/test-aura-drift-weapons.mjs && node scripts/test-aura-drift-modes.mjs && node scripts/test-aura-drift-camera.mjs && node scripts/test-aura-drift-world.mjs && node scripts/test-aura-drift-props.mjs && node scripts/test-aura-drift-banter.mjs && node scripts/test-aura-drift-assets.mjs && node scripts/test-aura-drift-audio.mjs && node scripts/test-aura-drift-woof.mjs && node scripts/test-aura-drift-woof-model.mjs",
-    "test:aura-saga": "node scripts/test-aura-saga-kit.mjs && node scripts/test-aura-saga-schema.mjs && node scripts/test-aura-saga-rules.mjs && node scripts/test-aura-saga-text.mjs && node scripts/test-aura-saga-save.mjs && node scripts/test-aura-saga-commands.mjs && node scripts/test-aura-saga-engine.mjs && node scripts/test-aura-saga-parser.mjs && node scripts/test-aura-saga-director.mjs && node scripts/test-aura-saga-validate.mjs && node scripts/test-aura-saga-compile.mjs && node scripts/test-aura-saga-probe.mjs && node scripts/test-aura-saga-lint.mjs && node scripts/test-aura-saga-sim.mjs && node scripts/test-aura-saga-new.mjs && node scripts/aura-saga-text.mjs probe --check && node scripts/aura-saga-lint.mjs probe",
+    "test:aura-saga": "node scripts/test-aura-saga-kit.mjs && node scripts/test-aura-saga-schema.mjs && node scripts/test-aura-saga-rules.mjs && node scripts/test-aura-saga-text.mjs && node scripts/test-aura-saga-save.mjs && node scripts/test-aura-saga-commands.mjs && node scripts/test-aura-saga-engine.mjs && node scripts/test-aura-saga-parser.mjs && node scripts/test-aura-saga-director.mjs && node scripts/test-aura-saga-validate.mjs && node scripts/test-aura-saga-compile.mjs && node scripts/test-aura-saga-probe.mjs && node scripts/test-aura-saga-lint.mjs && node scripts/test-aura-saga-sim.mjs && node scripts/test-aura-saga-new.mjs && node scripts/aura-saga-text.mjs probe --check && node scripts/aura-saga-lint.mjs probe && node scripts/test-aura-saga-sentence.mjs && node scripts/test-aura-saga-i18n.mjs && node scripts/test-aura-saga-scene.mjs && node scripts/test-aura-saga-dom.mjs && node scripts/test-aura-saga-store.mjs && node scripts/test-aura-saga-stage.mjs && node scripts/test-aura-saga-audio.mjs && node scripts/test-aura-saga-ui.mjs && node scripts/test-aura-saga-flow.mjs && node scripts/aura-saga-i18n.mjs --check",
     "build:minigolf": "node scripts/build-minigolf-audio.mjs --check && node scripts/build-minigolf.mjs",
     "test:minigolf": "node scripts/build-minigolf.mjs --check && node scripts/test-minigolf-model.mjs && node scripts/test-minigolf-look.mjs && node scripts/test-minigolf-sealife.mjs && node scripts/test-minigolf-ui.mjs && node scripts/test-minigolf-physics.mjs && node scripts/test-minigolf-collision.mjs && node scripts/test-minigolf-assets.mjs && node scripts/test-minigolf-courses.mjs && node scripts/test-minigolf-audio.mjs",
     "test:synth-studio": "node scripts/test-synth-studio-audio.mjs && node scripts/test-synth-studio-designer.mjs && node scripts/test-synth-studio-controls.mjs && node scripts/test-synth-studio-curves.mjs && node scripts/test-synth-studio-audio-clips.mjs && node scripts/test-synth-studio-rb338.mjs",
```

- [ ] **Step 8: Run the kit test, the chain and the Go guards**

Run: `node scripts/test-aura-saga-kit.mjs`

Expected: exit code 0 and 16 lines that start with `PASS`.

Run: `npm run test:aura-saga`

Expected: exit code 0 and 204 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 9: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add assets/aura-saga/modules.json package.json scripts/aura-saga-test-kit.mjs scripts/test-aura-saga-kit.mjs scripts/aura-saga-i18n.mjs scripts/test-aura-saga-sentence.mjs scripts/test-aura-saga-i18n.mjs scripts/test-aura-saga-scene.mjs scripts/test-aura-saga-dom.mjs scripts/test-aura-saga-store.mjs scripts/test-aura-saga-stage.mjs scripts/test-aura-saga-audio.mjs scripts/test-aura-saga-ui.mjs scripts/test-aura-saga-flow.mjs ui/js/desktop/apps/aura-saga/words.js ui/js/desktop/apps/aura-saga/sentence.js ui/js/desktop/apps/aura-saga/offers.js ui/js/desktop/apps/aura-saga/scene.js ui/js/desktop/apps/aura-saga/pacing.js ui/js/desktop/apps/aura-saga/interlude.js ui/js/desktop/apps/aura-saga/log-core.js ui/js/desktop/apps/aura-saga/prefs.js ui/js/desktop/apps/aura-saga/kit.js ui/js/desktop/apps/aura-saga/net.js ui/js/desktop/apps/aura-saga/i18n.js ui/js/desktop/apps/aura-saga/save.js ui/js/desktop/apps/aura-saga/art.js ui/js/desktop/apps/aura-saga/stage-paint.js ui/js/desktop/apps/aura-saga/stage-grade.js ui/js/desktop/apps/aura-saga/stage-fx.js ui/js/desktop/apps/aura-saga/stage-sprites.js ui/js/desktop/apps/aura-saga/stage.js ui/js/desktop/apps/aura-saga/audio-synth.js ui/js/desktop/apps/aura-saga/audio-music.js ui/js/desktop/apps/aura-saga/audio-ambience.js ui/js/desktop/apps/aura-saga/audio.js ui/js/desktop/apps/aura-saga/ui-log.js ui/js/desktop/apps/aura-saga/ui-input.js ui/js/desktop/apps/aura-saga/ui-actions.js ui/js/desktop/apps/aura-saga/ui-hud.js ui/js/desktop/apps/aura-saga/ui-panels.js ui/js/desktop/apps/aura-saga/ui-page.js ui/js/desktop/apps/aura-saga/ui-shelf.js ui/js/desktop/apps/aura-saga/ui-menu.js ui/js/desktop/apps/aura-saga/flow-queue.js ui/js/desktop/apps/aura-saga/flow-play.js ui/js/desktop/apps/aura-saga/flow.js ui/js/desktop/apps/aura-saga/app.js
git diff --cached --name-only
git commit -m "feat(aura-saga): scaffold the 34 modules of phase 2" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- assets/aura-saga/modules.json package.json scripts/aura-saga-test-kit.mjs scripts/test-aura-saga-kit.mjs scripts/aura-saga-i18n.mjs scripts/test-aura-saga-sentence.mjs scripts/test-aura-saga-i18n.mjs scripts/test-aura-saga-scene.mjs scripts/test-aura-saga-dom.mjs scripts/test-aura-saga-store.mjs scripts/test-aura-saga-stage.mjs scripts/test-aura-saga-audio.mjs scripts/test-aura-saga-ui.mjs scripts/test-aura-saga-flow.mjs ui/js/desktop/apps/aura-saga/words.js ui/js/desktop/apps/aura-saga/sentence.js ui/js/desktop/apps/aura-saga/offers.js ui/js/desktop/apps/aura-saga/scene.js ui/js/desktop/apps/aura-saga/pacing.js ui/js/desktop/apps/aura-saga/interlude.js ui/js/desktop/apps/aura-saga/log-core.js ui/js/desktop/apps/aura-saga/prefs.js ui/js/desktop/apps/aura-saga/kit.js ui/js/desktop/apps/aura-saga/net.js ui/js/desktop/apps/aura-saga/i18n.js ui/js/desktop/apps/aura-saga/save.js ui/js/desktop/apps/aura-saga/art.js ui/js/desktop/apps/aura-saga/stage-paint.js ui/js/desktop/apps/aura-saga/stage-grade.js ui/js/desktop/apps/aura-saga/stage-fx.js ui/js/desktop/apps/aura-saga/stage-sprites.js ui/js/desktop/apps/aura-saga/stage.js ui/js/desktop/apps/aura-saga/audio-synth.js ui/js/desktop/apps/aura-saga/audio-music.js ui/js/desktop/apps/aura-saga/audio-ambience.js ui/js/desktop/apps/aura-saga/audio.js ui/js/desktop/apps/aura-saga/ui-log.js ui/js/desktop/apps/aura-saga/ui-input.js ui/js/desktop/apps/aura-saga/ui-actions.js ui/js/desktop/apps/aura-saga/ui-hud.js ui/js/desktop/apps/aura-saga/ui-panels.js ui/js/desktop/apps/aura-saga/ui-page.js ui/js/desktop/apps/aura-saga/ui-shelf.js ui/js/desktop/apps/aura-saga/ui-menu.js ui/js/desktop/apps/aura-saga/flow-queue.js ui/js/desktop/apps/aura-saga/flow-play.js ui/js/desktop/apps/aura-saga/flow.js ui/js/desktop/apps/aura-saga/app.js
```
