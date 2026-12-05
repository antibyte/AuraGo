### Task 1: Scaffold: five modules, two suites, the `reads` rule, the interface text

Phase 2 left 51 modules. This task registers the five new ones (`ai-client`, `audio-voice`, `narrator`, `flow-input`, `flow-ai`) in the load order and creates each as an empty stub, so that every later task replaces a stub and never touches the load order. It adds two stub suites to the test chain, and it delivers all interface text of this phase at once: 25 keys in 16 languages. No later task adds text.

It also teaches the story linter one rule (contract, decision D12). The client asks for a generated interlude ahead of time and keys the answer by the values the window `reads`. A value that the window's own trigger changes makes every such request miss: `place` for a window that opens on entering a place, `phase` for a window that opens with a phase. The linter refuses both, and the test story stops reading them. Contract: sections 0 (D12), 6, 8 and 10.

**Files:**
- Test: `scripts/test-aura-saga-kit.mjs`
- Modify: `assets/aura-saga/modules.json`
- Create: `ui/js/desktop/apps/aura-saga/ai-client.js`
- Create: `ui/js/desktop/apps/aura-saga/audio-voice.js`
- Create: `ui/js/desktop/apps/aura-saga/narrator.js`
- Create: `ui/js/desktop/apps/aura-saga/flow-input.js`
- Create: `ui/js/desktop/apps/aura-saga/flow-ai.js`
- Create: `scripts/test-aura-saga-ai.mjs`
- Create: `scripts/test-aura-saga-voice.mjs`
- Modify: `package.json` (the `test:aura-saga` line)
- Modify: `ui/js/desktop/core/module-loader.js` (the script list of the app)
- Test: `scripts/test-aura-saga-lint.mjs`
- Modify: `scripts/aura-saga-lint.mjs` (`checkWindows`)
- Modify: `ui/3d/aura-saga/v1/probe/windows.json`
- Modify: `assets/aura-saga/i18n/<locale>.json` (16 files, 25 keys each)
- Generated: `ui/lang/aura-saga/<locale>.json` (16 files)

- [ ] **Step 1: Make the kit test expect 56 modules**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/scripts/test-aura-saga-kit.mjs b/scripts/test-aura-saga-kit.mjs
--- a/scripts/test-aura-saga-kit.mjs
+++ b/scripts/test-aura-saga-kit.mjs
@@ -10,9 +10,9 @@ const j = (v) => JSON.parse(JSON.stringify(v));
 const EXPECTED_MODULES = ['core', 'rng', 'pack-schema', 'pack', 'rules', 'text', 'world', 'state', 'dialogue',
     'commands', 'engine', 'triggers', 'lexicon', 'parser', 'director', 'ai-validate', 'save-core'];
 const NEW_CORE = ['words', 'sentence', 'offers', 'scene', 'pacing', 'interlude', 'log-core', 'prefs'];
-const NEW_DOM = ['kit', 'net', 'i18n', 'save', 'art', 'stage-paint', 'stage-grade', 'stage-fx', 'stage-sprites', 'stage',
-    'audio-synth', 'audio-music', 'audio-ambience', 'audio', 'ui-log', 'ui-input', 'ui-actions', 'ui-hud', 'ui-panels',
-    'ui-page', 'ui-shelf', 'ui-menu', 'flow-queue', 'flow-play', 'flow', 'app'];
+const NEW_DOM = ['kit', 'net', 'i18n', 'save', 'ai-client', 'art', 'stage-paint', 'stage-grade', 'stage-fx', 'stage-sprites', 'stage',
+    'audio-synth', 'audio-music', 'audio-ambience', 'audio-voice', 'audio', 'narrator', 'ui-log', 'ui-input', 'ui-actions', 'ui-hud', 'ui-panels',
+    'ui-page', 'ui-shelf', 'ui-menu', 'flow-queue', 'flow-input', 'flow-ai', 'flow-play', 'flow', 'app'];
 
 await check('namespace constants', () => {
     assert.equal(SG.VERSION, 1);
@@ -113,17 +113,17 @@ await check('rng int range and pick', () => {
     assert.equal(s.pick([]), undefined);
 });
 
-await check('modules.json lists 51 rows: 25 core, then 26 dom with app last', () => {
+await check('modules.json lists 56 rows: 25 core, then 31 dom with app last', () => {
     const manifest = readJson('assets/aura-saga/modules.json');
     assert.equal(manifest.version, 1);
     assert.equal(manifest.base, '/js/desktop/apps/aura-saga/');
-    assert.equal(manifest.modules.length, 51);
+    assert.equal(manifest.modules.length, 56);
     const names = EXPECTED_MODULES.concat(NEW_CORE, NEW_DOM);
     assert.deepEqual(manifest.modules.map((m) => m.file), names.map((n) => n + '.js'));
     assert.deepEqual(manifest.modules.map((m) => m.kind), names.map((n) => (NEW_DOM.includes(n) ? 'dom' : 'core')));
     assert.deepEqual(MODULES, names);
     assert.equal(CORE_MODULES.length, 25);
-    assert.equal(DOM_MODULES.length, 26);
+    assert.equal(DOM_MODULES.length, 31);
     assert.equal(DOM_MODULES[DOM_MODULES.length - 1], 'app');
 });
 
```

- [ ] **Step 2: Run the kit test and see it fail**

The module list still has the 51 rows of phase 2.

Run: `node scripts/test-aura-saga-kit.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL modules.json lists 56 rows: 25 core, then 31 dom with app last`

- [ ] **Step 3: Register the five modules in the load order**

The order matters: `ai-client` after `save`, `audio-voice` before `audio`, `narrator` after `audio`, `flow-input` and `flow-ai` before `flow-play`. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/assets/aura-saga/modules.json b/assets/aura-saga/modules.json
--- a/assets/aura-saga/modules.json
+++ b/assets/aura-saga/modules.json
@@ -31,6 +31,7 @@
     { "file": "net.js", "kind": "dom" },
     { "file": "i18n.js", "kind": "dom" },
     { "file": "save.js", "kind": "dom" },
+    { "file": "ai-client.js", "kind": "dom" },
     { "file": "art.js", "kind": "dom" },
     { "file": "stage-paint.js", "kind": "dom" },
     { "file": "stage-grade.js", "kind": "dom" },
@@ -40,7 +41,9 @@
     { "file": "audio-synth.js", "kind": "dom" },
     { "file": "audio-music.js", "kind": "dom" },
     { "file": "audio-ambience.js", "kind": "dom" },
+    { "file": "audio-voice.js", "kind": "dom" },
     { "file": "audio.js", "kind": "dom" },
+    { "file": "narrator.js", "kind": "dom" },
     { "file": "ui-log.js", "kind": "dom" },
     { "file": "ui-input.js", "kind": "dom" },
     { "file": "ui-actions.js", "kind": "dom" },
@@ -50,6 +53,8 @@
     { "file": "ui-shelf.js", "kind": "dom" },
     { "file": "ui-menu.js", "kind": "dom" },
     { "file": "flow-queue.js", "kind": "dom" },
+    { "file": "flow-input.js", "kind": "dom" },
+    { "file": "flow-ai.js", "kind": "dom" },
     { "file": "flow-play.js", "kind": "dom" },
     { "file": "flow.js", "kind": "dom" },
     { "file": "app.js", "kind": "dom" }
```

- [ ] **Step 4: Create the five stubs**

A stub is the module header, the IIFE and an empty export. Later tasks replace each file as a whole.

File: `ui/js/desktop/apps/aura-saga/ai-client.js`

```js
/* AuraSaga ai-client: the calls to /api/desktop/aura-saga/, client validation, availability, the breaker. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.aiClient = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/audio-voice.js`

```js
/* AuraSaga audio-voice: decodes and plays one speech clip at a time on the voice bus, asks for ducking. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.audioVoice = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/narrator.js`

```js
/* AuraSaga narrator: turns log lines into speech requests, order, look-ahead, clip cache. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.narrator = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/flow-input.js`

```js
/* AuraSaga flow-input: what a typed sentence does: resolve, meta words, candidates, no match, free talk, intent. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.flowInput = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

File: `ui/js/desktop/apps/aura-saga/flow-ai.js`

```js
/* AuraSaga flow-ai: prefetch plan after each turn, the window wait, cache and outstanding requests. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.flowAi = {};
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 5: Create the two stub suites**

File: `scripts/test-aura-saga-ai.mjs`

```js
// AuraSaga AI suite: ai-client, flow-input and flow-ai. Later parts fill it; for now it checks that the stubs load.
import assert from 'node:assert/strict';
import { check, summary } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const NEED = ['ai-client', 'flow-input', 'flow-ai'];

await check('the AI modules load and own their namespaces', () => {
    const env = loadApp(NEED, { language: 'en' });
    const SG = env.SG;
    assert.equal(typeof SG.aiClient, 'object');
    assert.equal(typeof SG.flowInput, 'object');
    assert.equal(typeof SG.flowAi, 'object');
});

summary();
```

File: `scripts/test-aura-saga-voice.mjs`

```js
// AuraSaga voice suite: audio-voice and narrator. Later parts fill it; for now it checks that the stubs load.
import assert from 'node:assert/strict';
import { check, summary } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const NEED = ['audio-voice', 'narrator'];

await check('the voice modules load and own their namespaces', () => {
    const env = loadApp(NEED, { language: 'en' });
    const SG = env.SG;
    assert.equal(typeof SG.audioVoice, 'object');
    assert.equal(typeof SG.narrator, 'object');
});

summary();
```

- [ ] **Step 6: Add the two suites to the npm script**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -11,7 +11,7 @@
     "build:aura-drift": "node scripts/build-aura-drift-audio.mjs --check && node scripts/build-aura-drift-vendor.mjs && node scripts/build-aura-drift-woof-lines.mjs",
     "test:startrader": "node scripts/startrader-i18n.mjs --check && node scripts/test-startrader-music.mjs && node scripts/test-startrader-assets.mjs --allow-missing",
     "test:aura-drift": "node scripts/test-aura-drift-globals.mjs && node scripts/test-aura-drift-physics.mjs && node scripts/test-aura-drift-tracks.mjs && node scripts/test-aura-drift-balance.mjs && node scripts/test-aura-drift-tricks.mjs && node scripts/test-aura-drift-features.mjs && node scripts/test-aura-drift-weapons.mjs && node scripts/test-aura-drift-modes.mjs && node scripts/test-aura-drift-camera.mjs && node scripts/test-aura-drift-world.mjs && node scripts/test-aura-drift-props.mjs && node scripts/test-aura-drift-banter.mjs && node scripts/test-aura-drift-assets.mjs && node scripts/test-aura-drift-audio.mjs && node scripts/test-aura-drift-woof.mjs && node scripts/test-aura-drift-woof-model.mjs",
-    "test:aura-saga": "node scripts/test-aura-saga-kit.mjs && node scripts/test-aura-saga-schema.mjs && node scripts/test-aura-saga-rules.mjs && node scripts/test-aura-saga-text.mjs && node scripts/test-aura-saga-save.mjs && node scripts/test-aura-saga-commands.mjs && node scripts/test-aura-saga-engine.mjs && node scripts/test-aura-saga-parser.mjs && node scripts/test-aura-saga-director.mjs && node scripts/test-aura-saga-validate.mjs && node scripts/test-aura-saga-compile.mjs && node scripts/test-aura-saga-probe.mjs && node scripts/test-aura-saga-lint.mjs && node scripts/test-aura-saga-sim.mjs && node scripts/test-aura-saga-new.mjs && node scripts/aura-saga-text.mjs probe --check && node scripts/aura-saga-lint.mjs probe && node scripts/test-aura-saga-sentence.mjs && node scripts/test-aura-saga-i18n.mjs && node scripts/test-aura-saga-scene.mjs && node scripts/test-aura-saga-dom.mjs && node scripts/test-aura-saga-store.mjs && node scripts/test-aura-saga-stage.mjs && node scripts/test-aura-saga-audio.mjs && node scripts/test-aura-saga-ui.mjs && node scripts/test-aura-saga-flow.mjs && node scripts/aura-saga-i18n.mjs --check",
+    "test:aura-saga": "node scripts/test-aura-saga-kit.mjs && node scripts/test-aura-saga-schema.mjs && node scripts/test-aura-saga-rules.mjs && node scripts/test-aura-saga-text.mjs && node scripts/test-aura-saga-save.mjs && node scripts/test-aura-saga-commands.mjs && node scripts/test-aura-saga-engine.mjs && node scripts/test-aura-saga-parser.mjs && node scripts/test-aura-saga-director.mjs && node scripts/test-aura-saga-validate.mjs && node scripts/test-aura-saga-compile.mjs && node scripts/test-aura-saga-probe.mjs && node scripts/test-aura-saga-lint.mjs && node scripts/test-aura-saga-sim.mjs && node scripts/test-aura-saga-new.mjs && node scripts/aura-saga-text.mjs probe --check && node scripts/aura-saga-lint.mjs probe && node scripts/test-aura-saga-sentence.mjs && node scripts/test-aura-saga-i18n.mjs && node scripts/test-aura-saga-scene.mjs && node scripts/test-aura-saga-dom.mjs && node scripts/test-aura-saga-store.mjs && node scripts/test-aura-saga-stage.mjs && node scripts/test-aura-saga-audio.mjs && node scripts/test-aura-saga-ui.mjs && node scripts/test-aura-saga-flow.mjs && node scripts/aura-saga-i18n.mjs --check && node scripts/test-aura-saga-ai.mjs && node scripts/test-aura-saga-voice.mjs",
     "build:minigolf": "node scripts/build-minigolf-audio.mjs --check && node scripts/build-minigolf.mjs",
     "test:minigolf": "node scripts/build-minigolf.mjs --check && node scripts/test-minigolf-model.mjs && node scripts/test-minigolf-look.mjs && node scripts/test-minigolf-sealife.mjs && node scripts/test-minigolf-ui.mjs && node scripts/test-minigolf-physics.mjs && node scripts/test-minigolf-collision.mjs && node scripts/test-minigolf-assets.mjs && node scripts/test-minigolf-courses.mjs && node scripts/test-minigolf-audio.mjs",
     "test:synth-studio": "node scripts/test-synth-studio-audio.mjs && node scripts/test-synth-studio-designer.mjs && node scripts/test-synth-studio-controls.mjs && node scripts/test-synth-studio-curves.mjs && node scripts/test-synth-studio-audio-clips.mjs && node scripts/test-synth-studio-rb338.mjs && node scripts/test-synth-studio-tracker.mjs",
```

- [ ] **Step 7: Add the five scripts to the asset table of the module loader**

The table `DESKTOP_APP_ASSETS` is not in the graph index (UNKNOWN). The text search gives: it is read inside `module-loader.js` only, and Go tests of package `ui` parse it as text (`TestAuraSagaRegistration…` compares the script list with `assets/aura-saga/modules.json`, and a line budget of 1100 lines holds for the file). The diff rewrites the list of this app with four paths per line so the file stays inside that budget; it changes no other app. The file uses CRLF line endings; `git apply` keeps them. Other work may have added rows to this table since the plan was written: if the diff does not apply, write the 56 paths in the order of `modules.json` by hand. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/core/module-loader.js b/ui/js/desktop/core/module-loader.js
--- a/ui/js/desktop/core/module-loader.js
+++ b/ui/js/desktop/core/module-loader.js
@@ -248,57 +248,20 @@
         'aura-saga': {
             styles: appStyles('/css/desktop-app-aura-saga.css'),
             scripts: [
-                '/js/desktop/apps/aura-saga/core.js',
-                '/js/desktop/apps/aura-saga/rng.js',
-                '/js/desktop/apps/aura-saga/pack-schema.js',
-                '/js/desktop/apps/aura-saga/pack.js',
-                '/js/desktop/apps/aura-saga/rules.js',
-                '/js/desktop/apps/aura-saga/text.js',
-                '/js/desktop/apps/aura-saga/world.js',
-                '/js/desktop/apps/aura-saga/state.js',
-                '/js/desktop/apps/aura-saga/dialogue.js',
-                '/js/desktop/apps/aura-saga/commands.js',
-                '/js/desktop/apps/aura-saga/engine.js',
-                '/js/desktop/apps/aura-saga/triggers.js',
-                '/js/desktop/apps/aura-saga/lexicon.js',
-                '/js/desktop/apps/aura-saga/parser.js',
-                '/js/desktop/apps/aura-saga/director.js',
-                '/js/desktop/apps/aura-saga/ai-validate.js',
-                '/js/desktop/apps/aura-saga/save-core.js',
-                '/js/desktop/apps/aura-saga/words.js',
-                '/js/desktop/apps/aura-saga/sentence.js',
-                '/js/desktop/apps/aura-saga/offers.js',
-                '/js/desktop/apps/aura-saga/scene.js',
-                '/js/desktop/apps/aura-saga/pacing.js',
-                '/js/desktop/apps/aura-saga/interlude.js',
-                '/js/desktop/apps/aura-saga/log-core.js',
-                '/js/desktop/apps/aura-saga/prefs.js',
-                '/js/desktop/apps/aura-saga/kit.js',
-                '/js/desktop/apps/aura-saga/net.js',
-                '/js/desktop/apps/aura-saga/i18n.js',
-                '/js/desktop/apps/aura-saga/save.js',
-                '/js/desktop/apps/aura-saga/art.js',
-                '/js/desktop/apps/aura-saga/stage-paint.js',
-                '/js/desktop/apps/aura-saga/stage-grade.js',
-                '/js/desktop/apps/aura-saga/stage-fx.js',
-                '/js/desktop/apps/aura-saga/stage-sprites.js',
-                '/js/desktop/apps/aura-saga/stage.js',
-                '/js/desktop/apps/aura-saga/audio-synth.js',
-                '/js/desktop/apps/aura-saga/audio-music.js',
-                '/js/desktop/apps/aura-saga/audio-ambience.js',
-                '/js/desktop/apps/aura-saga/audio.js',
-                '/js/desktop/apps/aura-saga/ui-log.js',
-                '/js/desktop/apps/aura-saga/ui-input.js',
-                '/js/desktop/apps/aura-saga/ui-actions.js',
-                '/js/desktop/apps/aura-saga/ui-hud.js',
-                '/js/desktop/apps/aura-saga/ui-panels.js',
-                '/js/desktop/apps/aura-saga/ui-page.js',
-                '/js/desktop/apps/aura-saga/ui-shelf.js',
-                '/js/desktop/apps/aura-saga/ui-menu.js',
-                '/js/desktop/apps/aura-saga/flow-queue.js',
-                '/js/desktop/apps/aura-saga/flow-play.js',
-                '/js/desktop/apps/aura-saga/flow.js',
-                '/js/desktop/apps/aura-saga/app.js'
+                '/js/desktop/apps/aura-saga/core.js', '/js/desktop/apps/aura-saga/rng.js', '/js/desktop/apps/aura-saga/pack-schema.js', '/js/desktop/apps/aura-saga/pack.js',
+                '/js/desktop/apps/aura-saga/rules.js', '/js/desktop/apps/aura-saga/text.js', '/js/desktop/apps/aura-saga/world.js', '/js/desktop/apps/aura-saga/state.js',
+                '/js/desktop/apps/aura-saga/dialogue.js', '/js/desktop/apps/aura-saga/commands.js', '/js/desktop/apps/aura-saga/engine.js', '/js/desktop/apps/aura-saga/triggers.js',
+                '/js/desktop/apps/aura-saga/lexicon.js', '/js/desktop/apps/aura-saga/parser.js', '/js/desktop/apps/aura-saga/director.js', '/js/desktop/apps/aura-saga/ai-validate.js',
+                '/js/desktop/apps/aura-saga/save-core.js', '/js/desktop/apps/aura-saga/words.js', '/js/desktop/apps/aura-saga/sentence.js', '/js/desktop/apps/aura-saga/offers.js',
+                '/js/desktop/apps/aura-saga/scene.js', '/js/desktop/apps/aura-saga/pacing.js', '/js/desktop/apps/aura-saga/interlude.js', '/js/desktop/apps/aura-saga/log-core.js',
+                '/js/desktop/apps/aura-saga/prefs.js', '/js/desktop/apps/aura-saga/kit.js', '/js/desktop/apps/aura-saga/net.js', '/js/desktop/apps/aura-saga/i18n.js',
+                '/js/desktop/apps/aura-saga/save.js', '/js/desktop/apps/aura-saga/ai-client.js', '/js/desktop/apps/aura-saga/art.js', '/js/desktop/apps/aura-saga/stage-paint.js',
+                '/js/desktop/apps/aura-saga/stage-grade.js', '/js/desktop/apps/aura-saga/stage-fx.js', '/js/desktop/apps/aura-saga/stage-sprites.js', '/js/desktop/apps/aura-saga/stage.js',
+                '/js/desktop/apps/aura-saga/audio-synth.js', '/js/desktop/apps/aura-saga/audio-music.js', '/js/desktop/apps/aura-saga/audio-ambience.js', '/js/desktop/apps/aura-saga/audio-voice.js',
+                '/js/desktop/apps/aura-saga/audio.js', '/js/desktop/apps/aura-saga/narrator.js', '/js/desktop/apps/aura-saga/ui-log.js', '/js/desktop/apps/aura-saga/ui-input.js',
+                '/js/desktop/apps/aura-saga/ui-actions.js', '/js/desktop/apps/aura-saga/ui-hud.js', '/js/desktop/apps/aura-saga/ui-panels.js', '/js/desktop/apps/aura-saga/ui-page.js',
+                '/js/desktop/apps/aura-saga/ui-shelf.js', '/js/desktop/apps/aura-saga/ui-menu.js', '/js/desktop/apps/aura-saga/flow-queue.js', '/js/desktop/apps/aura-saga/flow-input.js',
+                '/js/desktop/apps/aura-saga/flow-ai.js', '/js/desktop/apps/aura-saga/flow-play.js', '/js/desktop/apps/aura-saga/flow.js', '/js/desktop/apps/aura-saga/app.js'
             ]
         },
         infra: { styles: appStyles('/css/desktop-app-infra.css', '/css/desktop-app-infra-canvas.css'), scripts: ['/js/desktop/apps/infra-model.js', '/js/desktop/apps/infra-lanes.js', '/js/desktop/apps/infra-store.js', '/js/desktop/apps/infra-picker.js', '/js/desktop/apps/infra-canvas.js', '/js/desktop/apps/infra-gestures.js', '/js/desktop/apps/infra-arrange.js', '/js/desktop/apps/infra-library.js', '/js/desktop/apps/infra-cleanup.js', '/js/desktop/apps/infra-inspector-forms.js', '/js/desktop/apps/infra-inspector.js', '/js/desktop/apps/infra-table.js', '/js/desktop/apps/infra-dialogs.js', '/js/desktop/apps/infra-import.js', '/js/desktop/apps/infra-menus.js', '/js/desktop/apps/infra.js'] },
```

- [ ] **Step 8: Run the kit test and the Go guards**

Run: `node scripts/test-aura-saga-kit.mjs`

Expected: exit code 0 and 16 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 9: Write the failing linter checks**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/scripts/test-aura-saga-lint.mjs b/scripts/test-aura-saga-lint.mjs
--- a/scripts/test-aura-saga-lint.mjs
+++ b/scripts/test-aura-saga-lint.mjs
@@ -72,6 +72,23 @@ await check('a window without an AI brief is an error', () => {
     expectError(result, (e) => e.includes(`window ${windowId} missing in ai.windows`), 'missing brief reported');
 });
 
+await check('a window may read what its trigger does not change', () => {
+    const result = mutate((files) => {
+        files.windows.begegnung.reads.push('chapter');
+        files.windows.traum.reads.push('place');
+    });
+    assert.ok(!result.errors.some((e) => e.includes(' reads ')), `errors were:\n${result.errors.join('\n')}`);
+});
+
+await check('an enter window reading place and a phase window reading phase are errors', () => {
+    const result = mutate((files) => {
+        files.windows.begegnung.reads.push('place');
+        files.windows.traum.reads.push('phase');
+    });
+    expectError(result, (e) => e === 'windows.json: window begegnung reads place: an enter window must not read what its trigger changes', 'enter window reading place reported');
+    expectError(result, (e) => e === 'windows.json: window traum reads phase: a phase window must not read what its trigger changes', 'phase window reading phase reported');
+});
+
 await check('an unreachable place is an error', () => {
     const result = mutate((files) => {
         files.places.zz_insel = JSON.parse(JSON.stringify(files.places[START]));
```

- [ ] **Step 10: Run the linter suite and see it fail**

The linter does not know the rule yet.

Run: `node scripts/test-aura-saga-lint.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL an enter window reading place and a phase window reading phase are errors`

- [ ] **Step 11: Add the rule to the linter and fix the test story**

Impact check for `checkWindows`: LOW (called by the linter's own `lint` only). The window `begegnung` opens on entering a place and no longer reads `place`; the window `traum` opens with the phase `nacht` and no longer reads `phase` or the meter `tide`, which the same rule raises. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/scripts/aura-saga-lint.mjs b/scripts/aura-saga-lint.mjs
--- a/scripts/aura-saga-lint.mjs
+++ b/scripts/aura-saga-lint.mjs
@@ -389,6 +389,13 @@ function checkWindows(pack, found, errors) {
             }
         }
         for (const read of list(win.reads)) {
+            // The cache key hashes the values read, so a value the trigger itself changes makes every prefetch miss.
+            if (win.trigger === 'enter' && read === 'place') {
+                errors.push(`windows.json: window ${id} reads place: an enter window must not read what its trigger changes`);
+            }
+            if (win.trigger === 'phase' && read === 'phase') {
+                errors.push(`windows.json: window ${id} reads phase: a phase window must not read what its trigger changes`);
+            }
             if (READ_WORDS.includes(read)) continue;
             const match = /^(meter|flag|slot|set|record|item):(.+)$/.exec(String(read));
             if (!match) errors.push(`windows.json: window ${id} reads ${read}: unknown prefix`);
```

```diff
diff --git a/ui/3d/aura-saga/v1/probe/windows.json b/ui/3d/aura-saga/v1/probe/windows.json
--- a/ui/3d/aura-saga/v1/probe/windows.json
+++ b/ui/3d/aura-saga/v1/probe/windows.json
@@ -5,7 +5,7 @@
     "when": { "visited": "haus" },
     "instances": 1,
     "cooldown": 0,
-    "reads": ["meter:helfer", "meter:watches", "slot:tasche", "place", "phase"],
+    "reads": ["meter:helfer", "meter:watches", "slot:tasche", "phase"],
     "cast": ["faehrmann"],
     "images": [],
     "sprites": [],
@@ -22,7 +22,7 @@
     "when": { "phase": "nacht" },
     "instances": 2,
     "cooldown": 0,
-    "reads": ["meter:tide", "meter:count", "phase"],
+    "reads": ["meter:count"],
     "cast": [],
     "images": [],
     "sprites": [],
```

- [ ] **Step 12: Run the linter suite and the linter on the test story**

Run: `node scripts/test-aura-saga-lint.mjs`

Expected: exit code 0 and 16 lines that start with `PASS`.

Run: `node scripts/aura-saga-lint.mjs probe`

Expected: exit code 0.

- [ ] **Step 13: Add the 25 interface texts to the 16 locale sources**

These are the sources. Every language has its own wording; none is an English filler. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/assets/aura-saga/i18n/cs.json b/assets/aura-saga/i18n/cs.json
--- a/assets/aura-saga/i18n/cs.json
+++ b/assets/aura-saga/i18n/cs.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "Vyber řádek, nebo ho napiš.",
   "saga.ui.input.hint_wait": "Enter čte dál.",
   "saga.ui.input.hint_ending": "Enter vrací na polici.",
+  "saga.ui.input.hint_talk_free": "Řekni cokoli, nebo se rozluč.",
+  "saga.ui.input.pending": "Okamžik.",
   "saga.ui.area.here": "Zde",
   "saga.ui.area.people": "Osoby",
   "saga.ui.area.ways": "Cesty",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "Piš několika slovy, co děláš: rozhlédni se, jdi na sever, nebo vezmi něco, co vidíš, a napiš jeho název.",
   "saga.ui.help.2": "Každé tlačítko píše svůj příkaz do řádku, takže se slova učíš pouhým pozorováním.",
   "saga.ui.help.3": "Enter čte dál, Esc otevírá nabídku, čísla vybírají řádek na stránce.",
+  "saga.ui.help.4": "Je-li AI vypravěč zapnutý, někteří lidé odpovídají na volnou řeč a hra rozumí více větám.",
   "saga.ui.parse.none": "Na to tu nic neodpovídá.",
   "saga.ui.parse.none_2": "Obracíš tu myšlenku v hlavě, ale tady nikam nevede.",
   "saga.ui.parse.none_3": "To se tady dělat nedá.",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "Vyber jeden z řádků na stránce.",
   "saga.ui.parse.too_long": "Příliš mnoho slov najednou. Zkus jednu činnost.",
   "saga.ui.parse.again_none": "Zatím není co opakovat.",
+  "saga.ui.parse.meant": "Myslíš: {command}",
   "saga.ui.refuse.exit": "Tím směrem žádná cesta nevede.",
   "saga.ui.refuse.exit_2": "Ta cesta nikam nevede.",
   "saga.ui.refuse.closed": "Ta cesta je zatím zavřená.",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "Rozhovor: {name}",
   "saga.ui.talk.leave": "Rozloučit se",
   "saga.ui.talk.none": "{name} už zatím nemá co dodat.",
+  "saga.ui.talk.pause": "{name} chvíli nic neříká.",
+  "saga.ui.talk.pause_2": "{name} se na tebe dívá a mlčí.",
   "saga.ui.page.continue": "Číst dál",
   "saga.ui.page.cost": "Stojí: {cost}",
   "saga.ui.page.disabled": "Nelze: {why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "Zpět na polici",
   "saga.ui.menu.back": "Zpět",
   "saga.ui.menu.hint": "Esc vrací do příběhu.",
+  "saga.ui.menu.model": "Model AI",
+  "saga.ui.model.saved": "Model je nastaven.",
+  "saga.ui.model.failed": "Model se nepodařilo nastavit.",
+  "saga.ui.model.admin": "Model může změnit jen správce.",
+  "saga.ui.model.readonly": "Plocha je jen pro čtení. Model nelze změnit.",
+  "saga.ui.model.fallback": "Zvolený model není dostupný. Odpovídá hlavní model.",
   "saga.ui.save.page": "Stránka {n}",
   "saga.ui.save.auto": "Automatické uložení",
   "saga.ui.save.empty": "Prázdná stránka",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "Podle systému",
   "saga.ui.set.motion_full": "Plný",
   "saga.ui.set.motion_reduced": "Omezený",
+  "saga.ui.set.voice": "Hlasitost vypravěče",
+  "saga.ui.set.ai": "AI vypravěč",
+  "saga.ui.set.narrator": "Hlas vypravěče",
+  "saga.ui.set.model": "Model AI",
+  "saga.ui.set.model_main": "Hlavní model AuraGo",
+  "saga.ui.set.why.disabled": "Vypnuto v nastavení AuraGo.",
+  "saga.ui.set.why.no_model": "Není nastaven žádný jazykový model.",
+  "saga.ui.set.why.budget": "Rozpočet na AI je vyčerpán.",
+  "saga.ui.set.why.daily_limit": "Pro dnešek vyčerpáno.",
+  "saga.ui.set.why.offline": "Server neodpověděl.",
+  "saga.ui.set.why.paused": "AI neodpověděla. Několik minut odpočívá.",
+  "saga.ui.set.why.not_configured": "V AuraGo není nastaven žádný hlas.",
+  "saga.ui.set.why.language": "Hlas tímto jazykem nemluví.",
   "saga.ui.ending.label": "Konec",
   "saga.ui.ending.found": "Nalezeno konců: {found} z {total}",
   "saga.ui.ending.new": "Nový konec",
```

```diff
diff --git a/assets/aura-saga/i18n/da.json b/assets/aura-saga/i18n/da.json
--- a/assets/aura-saga/i18n/da.json
+++ b/assets/aura-saga/i18n/da.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "Vælg en linje, eller skriv den.",
   "saga.ui.input.hint_wait": "Enter læser videre.",
   "saga.ui.input.hint_ending": "Enter fører tilbage til hylden.",
+  "saga.ui.input.hint_talk_free": "Sig hvad som helst, eller sig farvel.",
+  "saga.ui.input.pending": "Et øjeblik.",
   "saga.ui.area.here": "Her",
   "saga.ui.area.people": "Personer",
   "saga.ui.area.ways": "Veje",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "Skriv med få ord, hvad du gør: se dig omkring, gå mod nord, eller tag noget, du kan se, ved at skrive dets navn.",
   "saga.ui.help.2": "Hver knap skriver sin kommando i linjen, så du lærer ordene ved at se på.",
   "saga.ui.help.3": "Enter læser videre, Esc åbner menuen, tal vælger en linje på en side.",
+  "saga.ui.help.4": "Når AI-fortælleren er slået til, svarer nogle personer på fri tale, og flere sætninger bliver forstået.",
   "saga.ui.parse.none": "Her svarer intet på det.",
   "saga.ui.parse.none_2": "Du vender tanken, men den fører ingen steder hen her.",
   "saga.ui.parse.none_3": "Det kan ikke lade sig gøre her.",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "Vælg en af linjerne på siden.",
   "saga.ui.parse.too_long": "For mange ord på én gang. Prøv én handling.",
   "saga.ui.parse.again_none": "Der er endnu intet at gentage.",
+  "saga.ui.parse.meant": "Du mener: {command}",
   "saga.ui.refuse.exit": "Der er ingen vej i den retning.",
   "saga.ui.refuse.exit_2": "Den vej fører ingen steder hen.",
   "saga.ui.refuse.closed": "Den vej er lukket for nu.",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "I samtale med {name}",
   "saga.ui.talk.leave": "Tag afsked",
   "saga.ui.talk.none": "{name} har ikke mere at sige for nu.",
+  "saga.ui.talk.pause": "{name} siger ikke noget et stykke tid.",
+  "saga.ui.talk.pause_2": "{name} ser på dig og tier.",
   "saga.ui.page.continue": "Læs videre",
   "saga.ui.page.cost": "Koster {cost}",
   "saga.ui.page.disabled": "Ikke muligt: {why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "Tilbage til hylden",
   "saga.ui.menu.back": "Tilbage",
   "saga.ui.menu.hint": "Esc fører tilbage til historien.",
+  "saga.ui.menu.model": "AI-model",
+  "saga.ui.model.saved": "Modellen er valgt.",
+  "saga.ui.model.failed": "Modellen kunne ikke vælges.",
+  "saga.ui.model.admin": "Kun en administrator kan ændre modellen.",
+  "saga.ui.model.readonly": "Skrivebordet er skrivebeskyttet. Modellen kan ikke ændres.",
+  "saga.ui.model.fallback": "Den valgte model er ikke tilgængelig. Hovedmodellen svarer.",
   "saga.ui.save.page": "Side {n}",
   "saga.ui.save.auto": "Automatisk gem",
   "saga.ui.save.empty": "Tom side",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "Som systemet",
   "saga.ui.set.motion_full": "Fuld",
   "saga.ui.set.motion_reduced": "Reduceret",
+  "saga.ui.set.voice": "Fortællerens lydstyrke",
+  "saga.ui.set.ai": "AI-fortæller",
+  "saga.ui.set.narrator": "Fortællerstemme",
+  "saga.ui.set.model": "AI-model",
+  "saga.ui.set.model_main": "AuraGos hovedmodel",
+  "saga.ui.set.why.disabled": "Slået fra i AuraGos indstillinger.",
+  "saga.ui.set.why.no_model": "Der er ikke sat nogen sprogmodel op.",
+  "saga.ui.set.why.budget": "AI-budgettet er brugt op.",
+  "saga.ui.set.why.daily_limit": "Brugt op for i dag.",
+  "saga.ui.set.why.offline": "Serveren svarede ikke.",
+  "saga.ui.set.why.paused": "AI'en svarede ikke. Den hviler i nogle minutter.",
+  "saga.ui.set.why.not_configured": "Der er ikke sat nogen stemme op i AuraGo.",
+  "saga.ui.set.why.language": "Stemmen taler ikke dette sprog.",
   "saga.ui.ending.label": "Slutning",
   "saga.ui.ending.found": "{found} af {total} slutninger fundet",
   "saga.ui.ending.new": "En ny slutning",
```

```diff
diff --git a/assets/aura-saga/i18n/de.json b/assets/aura-saga/i18n/de.json
--- a/assets/aura-saga/i18n/de.json
+++ b/assets/aura-saga/i18n/de.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "Wähle eine Zeile oder tippe sie.",
   "saga.ui.input.hint_wait": "Enter liest weiter.",
   "saga.ui.input.hint_ending": "Enter führt zurück zum Regal.",
+  "saga.ui.input.hint_talk_free": "Sag etwas oder verabschiede dich.",
+  "saga.ui.input.pending": "Einen Moment.",
   "saga.ui.area.here": "Hier",
   "saga.ui.area.people": "Personen",
   "saga.ui.area.ways": "Wege",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "Tippe in wenigen Worten, was du tust: sieh dich um, gehe nordwärts, oder nimm etwas, das du siehst, mit seinem Namen.",
   "saga.ui.help.2": "Jede Schaltfläche schreibt ihren Befehl in die Zeile, so lernst du die Worte beim Zusehen.",
   "saga.ui.help.3": "Enter liest weiter, Esc öffnet das Menü, Zahlen wählen eine Zeile auf einer Seite.",
+  "saga.ui.help.4": "Ist der KI-Erzähler an, antworten manche Personen auf freie Rede, und mehr Sätze werden verstanden.",
   "saga.ui.parse.none": "Darauf antwortet hier nichts.",
   "saga.ui.parse.none_2": "Du wendest den Gedanken hin und her, doch er führt hier zu nichts.",
   "saga.ui.parse.none_3": "Das lässt sich hier nicht tun.",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "Wähle eine der Zeilen auf der Seite.",
   "saga.ui.parse.too_long": "Zu viele Worte auf einmal. Versuche eine einzige Handlung.",
   "saga.ui.parse.again_none": "Es gibt noch nichts zu wiederholen.",
+  "saga.ui.parse.meant": "Du meinst: {command}",
   "saga.ui.refuse.exit": "In dieser Richtung führt kein Weg weiter.",
   "saga.ui.refuse.exit_2": "Dieser Weg führt nirgendwohin.",
   "saga.ui.refuse.closed": "Dieser Weg ist vorerst versperrt.",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "Im Gespräch: {name}",
   "saga.ui.talk.leave": "Verabschieden",
   "saga.ui.talk.none": "{name} hat vorerst nichts mehr zu sagen.",
+  "saga.ui.talk.pause": "{name} sagt eine Weile nichts.",
+  "saga.ui.talk.pause_2": "{name} sieht dich an und schweigt.",
   "saga.ui.page.continue": "Weiterlesen",
   "saga.ui.page.cost": "Kostet {cost}",
   "saga.ui.page.disabled": "Nicht möglich: {why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "Zurück zum Regal",
   "saga.ui.menu.back": "Zurück",
   "saga.ui.menu.hint": "Esc führt zurück zur Geschichte.",
+  "saga.ui.menu.model": "KI-Modell",
+  "saga.ui.model.saved": "Das Modell ist gesetzt.",
+  "saga.ui.model.failed": "Das Modell konnte nicht gesetzt werden.",
+  "saga.ui.model.admin": "Nur ein Administrator kann das Modell ändern.",
+  "saga.ui.model.readonly": "Der Desktop ist schreibgeschützt. Das Modell lässt sich nicht ändern.",
+  "saga.ui.model.fallback": "Das gewählte Modell ist nicht verfügbar. Das Hauptmodell antwortet.",
   "saga.ui.save.page": "Seite {n}",
   "saga.ui.save.auto": "Autospeicherstand",
   "saga.ui.save.empty": "Leere Seite",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "Wie das System",
   "saga.ui.set.motion_full": "Voll",
   "saga.ui.set.motion_reduced": "Reduziert",
+  "saga.ui.set.voice": "Lautstärke der Erzählstimme",
+  "saga.ui.set.ai": "KI-Erzähler",
+  "saga.ui.set.narrator": "Erzählstimme",
+  "saga.ui.set.model": "KI-Modell",
+  "saga.ui.set.model_main": "Hauptmodell von AuraGo",
+  "saga.ui.set.why.disabled": "In den Einstellungen von AuraGo abgeschaltet.",
+  "saga.ui.set.why.no_model": "Es ist kein Sprachmodell eingerichtet.",
+  "saga.ui.set.why.budget": "Das KI-Budget ist aufgebraucht.",
+  "saga.ui.set.why.daily_limit": "Für heute aufgebraucht.",
+  "saga.ui.set.why.offline": "Der Server hat nicht geantwortet.",
+  "saga.ui.set.why.paused": "Die KI hat nicht geantwortet. Sie ruht einige Minuten.",
+  "saga.ui.set.why.not_configured": "In AuraGo ist keine Stimme eingerichtet.",
+  "saga.ui.set.why.language": "Die Stimme spricht diese Sprache nicht.",
   "saga.ui.ending.label": "Ende",
   "saga.ui.ending.found": "{found} von {total} Enden gefunden",
   "saga.ui.ending.new": "Ein neues Ende",
```

```diff
diff --git a/assets/aura-saga/i18n/el.json b/assets/aura-saga/i18n/el.json
--- a/assets/aura-saga/i18n/el.json
+++ b/assets/aura-saga/i18n/el.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "Διάλεξε μια γραμμή ή πληκτρολόγησέ την.",
   "saga.ui.input.hint_wait": "Το Enter συνεχίζει την ανάγνωση.",
   "saga.ui.input.hint_ending": "Το Enter επιστρέφει στο ράφι.",
+  "saga.ui.input.hint_talk_free": "Πες ό,τι θέλεις ή αποχαιρέτησε.",
+  "saga.ui.input.pending": "Μια στιγμή.",
   "saga.ui.area.here": "Εδώ",
   "saga.ui.area.people": "Πρόσωπα",
   "saga.ui.area.ways": "Δρόμοι",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "Γράψε με λίγες λέξεις τι κάνεις: κοίτα γύρω, πήγαινε βόρεια, ή πάρε κάτι που βλέπεις γράφοντας το όνομά του.",
   "saga.ui.help.2": "Κάθε κουμπί γράφει την εντολή του στη γραμμή, έτσι μαθαίνεις τις λέξεις παρατηρώντας.",
   "saga.ui.help.3": "Το Enter συνεχίζει την ανάγνωση, το Esc ανοίγει το μενού, οι αριθμοί επιλέγουν μια γραμμή της σελίδας.",
+  "saga.ui.help.4": "Με τον αφηγητή ΤΝ ενεργό, κάποια πρόσωπα απαντούν σε ελεύθερο λόγο και γίνονται κατανοητές περισσότερες προτάσεις.",
   "saga.ui.parse.none": "Εδώ τίποτα δεν ανταποκρίνεται σε αυτό.",
   "saga.ui.parse.none_2": "Γυρίζεις τη σκέψη στο μυαλό σου, μα εδώ δεν οδηγεί πουθενά.",
   "saga.ui.parse.none_3": "Αυτό δεν γίνεται εδώ.",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "Διάλεξε μία από τις γραμμές της σελίδας.",
   "saga.ui.parse.too_long": "Πολλές λέξεις μαζί. Δοκίμασε μία ενέργεια.",
   "saga.ui.parse.again_none": "Δεν υπάρχει ακόμη κάτι να επαναληφθεί.",
+  "saga.ui.parse.meant": "Εννοείς: {command}",
   "saga.ui.refuse.exit": "Προς εκείνη την κατεύθυνση δεν υπάρχει δρόμος.",
   "saga.ui.refuse.exit_2": "Ο δρόμος αυτός δεν πηγαίνει πουθενά.",
   "saga.ui.refuse.closed": "Ο δρόμος αυτός είναι προς το παρόν κλειστός.",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "Συζήτηση: {name}",
   "saga.ui.talk.leave": "Αποχαιρετισμός",
   "saga.ui.talk.none": "{name} δεν έχει τίποτε άλλο να πει προς το παρόν.",
+  "saga.ui.talk.pause": "{name} δεν λέει τίποτα για λίγο.",
+  "saga.ui.talk.pause_2": "{name} σε κοιτάζει και σωπαίνει.",
   "saga.ui.page.continue": "Συνέχεια",
   "saga.ui.page.cost": "Κοστίζει {cost}",
   "saga.ui.page.disabled": "Δεν γίνεται: {why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "Πίσω στο ράφι",
   "saga.ui.menu.back": "Πίσω",
   "saga.ui.menu.hint": "Το Esc επιστρέφει στην ιστορία.",
+  "saga.ui.menu.model": "Μοντέλο ΤΝ",
+  "saga.ui.model.saved": "Το μοντέλο ορίστηκε.",
+  "saga.ui.model.failed": "Το μοντέλο δεν μπόρεσε να οριστεί.",
+  "saga.ui.model.admin": "Μόνο ένας διαχειριστής μπορεί να αλλάξει το μοντέλο.",
+  "saga.ui.model.readonly": "Η επιφάνεια εργασίας είναι μόνο για ανάγνωση. Το μοντέλο δεν μπορεί να αλλάξει.",
+  "saga.ui.model.fallback": "Το επιλεγμένο μοντέλο δεν είναι διαθέσιμο. Απαντά το κύριο μοντέλο.",
   "saga.ui.save.page": "Σελίδα {n}",
   "saga.ui.save.auto": "Αυτόματη αποθήκευση",
   "saga.ui.save.empty": "Κενή σελίδα",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "Όπως το σύστημα",
   "saga.ui.set.motion_full": "Πλήρης",
   "saga.ui.set.motion_reduced": "Περιορισμένη",
+  "saga.ui.set.voice": "Ένταση αφηγητή",
+  "saga.ui.set.ai": "Αφηγητής ΤΝ",
+  "saga.ui.set.narrator": "Φωνή αφηγητή",
+  "saga.ui.set.model": "Μοντέλο ΤΝ",
+  "saga.ui.set.model_main": "Το κύριο μοντέλο του AuraGo",
+  "saga.ui.set.why.disabled": "Απενεργοποιημένο στις ρυθμίσεις του AuraGo.",
+  "saga.ui.set.why.no_model": "Δεν έχει οριστεί γλωσσικό μοντέλο.",
+  "saga.ui.set.why.budget": "Ο προϋπολογισμός ΤΝ έχει εξαντληθεί.",
+  "saga.ui.set.why.daily_limit": "Εξαντλήθηκε για σήμερα.",
+  "saga.ui.set.why.offline": "Ο διακομιστής δεν απάντησε.",
+  "saga.ui.set.why.paused": "Η ΤΝ δεν απάντησε. Ξεκουράζεται για λίγα λεπτά.",
+  "saga.ui.set.why.not_configured": "Δεν έχει οριστεί φωνή στο AuraGo.",
+  "saga.ui.set.why.language": "Η φωνή δεν μιλά αυτή τη γλώσσα.",
   "saga.ui.ending.label": "Τέλος",
   "saga.ui.ending.found": "Βρέθηκαν {found} από {total} τέλη",
   "saga.ui.ending.new": "Ένα νέο τέλος",
```

```diff
diff --git a/assets/aura-saga/i18n/en.json b/assets/aura-saga/i18n/en.json
--- a/assets/aura-saga/i18n/en.json
+++ b/assets/aura-saga/i18n/en.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "Choose a line, or type it.",
   "saga.ui.input.hint_wait": "Enter reads on.",
   "saga.ui.input.hint_ending": "Enter returns to the shelf.",
+  "saga.ui.input.hint_talk_free": "Say anything, or say goodbye.",
+  "saga.ui.input.pending": "A moment.",
   "saga.ui.area.here": "Here",
   "saga.ui.area.people": "People",
   "saga.ui.area.ways": "Ways",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "Type what you do in a few words: look around, go north, or take with the name of something you see.",
   "saga.ui.help.2": "Every button writes its command into the line, so you learn the words by watching.",
   "saga.ui.help.3": "Enter reads on, Esc opens the menu, numbers pick a line on a page.",
+  "saga.ui.help.4": "With the AI storyteller on, some people answer free speech, and more sentences are understood.",
   "saga.ui.parse.none": "Nothing here answers to that.",
   "saga.ui.parse.none_2": "You turn the thought over, but it leads nowhere here.",
   "saga.ui.parse.none_3": "That is not something you can do here.",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "Choose one of the lines on the page.",
   "saga.ui.parse.too_long": "Too many words at once. Try one action.",
   "saga.ui.parse.again_none": "There is nothing to repeat yet.",
+  "saga.ui.parse.meant": "You mean: {command}",
   "saga.ui.refuse.exit": "There is no way in that direction.",
   "saga.ui.refuse.exit_2": "That way does not go anywhere.",
   "saga.ui.refuse.closed": "That way is shut for now.",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "Talking with {name}",
   "saga.ui.talk.leave": "Leave",
   "saga.ui.talk.none": "{name} has nothing more to say for now.",
+  "saga.ui.talk.pause": "{name} says nothing for a while.",
+  "saga.ui.talk.pause_2": "{name} looks at you and stays silent.",
   "saga.ui.page.continue": "Read on",
   "saga.ui.page.cost": "Costs {cost}",
   "saga.ui.page.disabled": "Not possible: {why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "Back to the shelf",
   "saga.ui.menu.back": "Back",
   "saga.ui.menu.hint": "Esc returns to the story.",
+  "saga.ui.menu.model": "AI model",
+  "saga.ui.model.saved": "The model is set.",
+  "saga.ui.model.failed": "The model could not be set.",
+  "saga.ui.model.admin": "Only an administrator can change the model.",
+  "saga.ui.model.readonly": "The desktop is read-only. The model cannot be changed.",
+  "saga.ui.model.fallback": "The chosen model is not available. The main model answers.",
   "saga.ui.save.page": "Page {n}",
   "saga.ui.save.auto": "Autosave",
   "saga.ui.save.empty": "Empty page",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "As the system",
   "saga.ui.set.motion_full": "Full",
   "saga.ui.set.motion_reduced": "Reduced",
+  "saga.ui.set.voice": "Narrator volume",
+  "saga.ui.set.ai": "AI storyteller",
+  "saga.ui.set.narrator": "Narrator voice",
+  "saga.ui.set.model": "AI model",
+  "saga.ui.set.model_main": "AuraGo's main model",
+  "saga.ui.set.why.disabled": "Switched off in AuraGo's settings.",
+  "saga.ui.set.why.no_model": "No language model is set up.",
+  "saga.ui.set.why.budget": "The AI budget is used up.",
+  "saga.ui.set.why.daily_limit": "Used up for today.",
+  "saga.ui.set.why.offline": "The server did not answer.",
+  "saga.ui.set.why.paused": "The AI did not answer. It rests for a few minutes.",
+  "saga.ui.set.why.not_configured": "No voice is set up in AuraGo.",
+  "saga.ui.set.why.language": "The voice does not speak this language.",
   "saga.ui.ending.label": "Ending",
   "saga.ui.ending.found": "{found} of {total} endings found",
   "saga.ui.ending.new": "A new ending",
```

```diff
diff --git a/assets/aura-saga/i18n/es.json b/assets/aura-saga/i18n/es.json
--- a/assets/aura-saga/i18n/es.json
+++ b/assets/aura-saga/i18n/es.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "Elige una línea o escríbela.",
   "saga.ui.input.hint_wait": "Intro sigue leyendo.",
   "saga.ui.input.hint_ending": "Intro vuelve a la estantería.",
+  "saga.ui.input.hint_talk_free": "Di lo que quieras o despídete.",
+  "saga.ui.input.pending": "Un momento.",
   "saga.ui.area.here": "Aquí",
   "saga.ui.area.people": "Personas",
   "saga.ui.area.ways": "Caminos",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "Escribe en pocas palabras lo que haces: mira alrededor, ve al norte, o toma algo que veas con su nombre.",
   "saga.ui.help.2": "Cada botón escribe su orden en la línea, así aprendes las palabras viendo cómo se forman.",
   "saga.ui.help.3": "Intro sigue leyendo, Esc abre el menú, los números eligen una línea de la página.",
+  "saga.ui.help.4": "Con el narrador con IA activado, algunas personas responden a lo que digas libremente y se entienden más frases.",
   "saga.ui.parse.none": "Aquí nada responde a eso.",
   "saga.ui.parse.none_2": "Le das vueltas al pensamiento, pero aquí no lleva a ninguna parte.",
   "saga.ui.parse.none_3": "Eso no se puede hacer aquí.",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "Elige una de las líneas de la página.",
   "saga.ui.parse.too_long": "Demasiadas palabras a la vez. Prueba con una sola acción.",
   "saga.ui.parse.again_none": "Todavía no hay nada que repetir.",
+  "saga.ui.parse.meant": "Quieres decir: {command}",
   "saga.ui.refuse.exit": "No hay camino en esa dirección.",
   "saga.ui.refuse.exit_2": "Ese camino no lleva a ninguna parte.",
   "saga.ui.refuse.closed": "Ese camino está cerrado por ahora.",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "Hablando con {name}",
   "saga.ui.talk.leave": "Despedirse",
   "saga.ui.talk.none": "{name} no tiene nada más que decir por ahora.",
+  "saga.ui.talk.pause": "{name} no dice nada durante un rato.",
+  "saga.ui.talk.pause_2": "{name} te mira y guarda silencio.",
   "saga.ui.page.continue": "Seguir leyendo",
   "saga.ui.page.cost": "Cuesta {cost}",
   "saga.ui.page.disabled": "No es posible: {why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "Volver a la estantería",
   "saga.ui.menu.back": "Atrás",
   "saga.ui.menu.hint": "Esc vuelve a la historia.",
+  "saga.ui.menu.model": "Modelo de IA",
+  "saga.ui.model.saved": "El modelo está elegido.",
+  "saga.ui.model.failed": "No se pudo elegir el modelo.",
+  "saga.ui.model.admin": "Solo un administrador puede cambiar el modelo.",
+  "saga.ui.model.readonly": "El escritorio es de solo lectura. El modelo no se puede cambiar.",
+  "saga.ui.model.fallback": "El modelo elegido no está disponible. Responde el modelo principal.",
   "saga.ui.save.page": "Página {n}",
   "saga.ui.save.auto": "Guardado automático",
   "saga.ui.save.empty": "Página vacía",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "Según el sistema",
   "saga.ui.set.motion_full": "Completo",
   "saga.ui.set.motion_reduced": "Reducido",
+  "saga.ui.set.voice": "Volumen del narrador",
+  "saga.ui.set.ai": "Narrador con IA",
+  "saga.ui.set.narrator": "Voz del narrador",
+  "saga.ui.set.model": "Modelo de IA",
+  "saga.ui.set.model_main": "Modelo principal de AuraGo",
+  "saga.ui.set.why.disabled": "Desactivado en los ajustes de AuraGo.",
+  "saga.ui.set.why.no_model": "No hay ningún modelo de lenguaje configurado.",
+  "saga.ui.set.why.budget": "El presupuesto de IA se ha agotado.",
+  "saga.ui.set.why.daily_limit": "Agotado por hoy.",
+  "saga.ui.set.why.offline": "El servidor no respondió.",
+  "saga.ui.set.why.paused": "La IA no respondió. Descansa unos minutos.",
+  "saga.ui.set.why.not_configured": "No hay ninguna voz configurada en AuraGo.",
+  "saga.ui.set.why.language": "La voz no habla este idioma.",
   "saga.ui.ending.label": "Final",
   "saga.ui.ending.found": "{found} de {total} finales encontrados",
   "saga.ui.ending.new": "Un final nuevo",
```

```diff
diff --git a/assets/aura-saga/i18n/fr.json b/assets/aura-saga/i18n/fr.json
--- a/assets/aura-saga/i18n/fr.json
+++ b/assets/aura-saga/i18n/fr.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "Choisis une ligne ou tape-la.",
   "saga.ui.input.hint_wait": "Entrée lit la suite.",
   "saga.ui.input.hint_ending": "Entrée ramène à l’étagère.",
+  "saga.ui.input.hint_talk_free": "Dis ce que tu veux, ou dis au revoir.",
+  "saga.ui.input.pending": "Un instant.",
   "saga.ui.area.here": "Ici",
   "saga.ui.area.people": "Personnes",
   "saga.ui.area.ways": "Chemins",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "Tape en quelques mots ce que tu fais : regarde autour de toi, va au nord, ou prends quelque chose que tu vois en écrivant son nom.",
   "saga.ui.help.2": "Chaque bouton écrit sa commande dans la ligne, et tu apprends ainsi les mots en observant.",
   "saga.ui.help.3": "Entrée lit la suite, Échap ouvre le menu, les chiffres choisissent une ligne de la page.",
+  "saga.ui.help.4": "Quand le conteur IA est activé, certaines personnes répondent à la parole libre et davantage de phrases sont comprises.",
   "saga.ui.parse.none": "Rien ici ne répond à cela.",
   "saga.ui.parse.none_2": "Tu retournes la pensée dans ta tête, mais elle ne mène nulle part ici.",
   "saga.ui.parse.none_3": "Cela ne se peut pas ici.",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "Choisis l’une des lignes de la page.",
   "saga.ui.parse.too_long": "Trop de mots à la fois. Essaie une seule action.",
   "saga.ui.parse.again_none": "Il n’y a encore rien à répéter.",
+  "saga.ui.parse.meant": "Tu veux dire : {command}",
   "saga.ui.refuse.exit": "Aucun chemin ne va dans cette direction.",
   "saga.ui.refuse.exit_2": "Ce chemin ne mène nulle part.",
   "saga.ui.refuse.closed": "Ce chemin est fermé pour l’instant.",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "Conversation avec {name}",
   "saga.ui.talk.leave": "Prendre congé",
   "saga.ui.talk.none": "{name} n’a plus rien à dire pour l’instant.",
+  "saga.ui.talk.pause": "{name} ne dit rien pendant un moment.",
+  "saga.ui.talk.pause_2": "{name} te regarde et garde le silence.",
   "saga.ui.page.continue": "Lire la suite",
   "saga.ui.page.cost": "Coûte {cost}",
   "saga.ui.page.disabled": "Impossible : {why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "Retour à l’étagère",
   "saga.ui.menu.back": "Retour",
   "saga.ui.menu.hint": "Échap revient à l’histoire.",
+  "saga.ui.menu.model": "Modèle d'IA",
+  "saga.ui.model.saved": "Le modèle est choisi.",
+  "saga.ui.model.failed": "Le modèle n'a pas pu être choisi.",
+  "saga.ui.model.admin": "Seul un administrateur peut changer le modèle.",
+  "saga.ui.model.readonly": "Le bureau est en lecture seule. Le modèle ne peut pas être changé.",
+  "saga.ui.model.fallback": "Le modèle choisi n'est pas disponible. Le modèle principal répond.",
   "saga.ui.save.page": "Page {n}",
   "saga.ui.save.auto": "Sauvegarde automatique",
   "saga.ui.save.empty": "Page vide",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "Selon le système",
   "saga.ui.set.motion_full": "Complètes",
   "saga.ui.set.motion_reduced": "Réduites",
+  "saga.ui.set.voice": "Volume du narrateur",
+  "saga.ui.set.ai": "Conteur IA",
+  "saga.ui.set.narrator": "Voix du narrateur",
+  "saga.ui.set.model": "Modèle d'IA",
+  "saga.ui.set.model_main": "Modèle principal d'AuraGo",
+  "saga.ui.set.why.disabled": "Désactivé dans les réglages d'AuraGo.",
+  "saga.ui.set.why.no_model": "Aucun modèle de langage n'est configuré.",
+  "saga.ui.set.why.budget": "Le budget d'IA est épuisé.",
+  "saga.ui.set.why.daily_limit": "Épuisé pour aujourd'hui.",
+  "saga.ui.set.why.offline": "Le serveur n'a pas répondu.",
+  "saga.ui.set.why.paused": "L'IA n'a pas répondu. Elle se repose quelques minutes.",
+  "saga.ui.set.why.not_configured": "Aucune voix n'est configurée dans AuraGo.",
+  "saga.ui.set.why.language": "La voix ne parle pas cette langue.",
   "saga.ui.ending.label": "Fin",
   "saga.ui.ending.found": "{found} fins trouvées sur {total}",
   "saga.ui.ending.new": "Une nouvelle fin",
```

```diff
diff --git a/assets/aura-saga/i18n/hi.json b/assets/aura-saga/i18n/hi.json
--- a/assets/aura-saga/i18n/hi.json
+++ b/assets/aura-saga/i18n/hi.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "कोई पंक्ति चुनो, या उसे लिखो।",
   "saga.ui.input.hint_wait": "Enter आगे पढ़ता है।",
   "saga.ui.input.hint_ending": "Enter अलमारी पर लौटाता है।",
+  "saga.ui.input.hint_talk_free": "कुछ भी कहो, या विदा लो।",
+  "saga.ui.input.pending": "एक क्षण।",
   "saga.ui.area.here": "यहाँ",
   "saga.ui.area.people": "लोग",
   "saga.ui.area.ways": "रास्ते",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "कुछ शब्दों में लिखो कि तुम क्या करते हो: चारों ओर देखो, उत्तर की ओर जाओ, या जो चीज़ दिखे उसका नाम लिखकर उसे उठाओ।",
   "saga.ui.help.2": "हर बटन अपना आदेश पंक्ति में लिख देता है, इसलिए शब्द देखते-देखते सीख जाते हैं।",
   "saga.ui.help.3": "Enter आगे पढ़ता है, Esc मेन्यू खोलता है, अंक पन्ने की किसी पंक्ति को चुनते हैं।",
+  "saga.ui.help.4": "AI कथाकार चालू हो तो कुछ लोग खुली बात का उत्तर देते हैं, और अधिक वाक्य समझे जाते हैं।",
   "saga.ui.parse.none": "यहाँ इसका कोई उत्तर नहीं मिलता।",
   "saga.ui.parse.none_2": "तुम विचार को उलटते-पलटते हो, पर वह यहाँ कहीं नहीं पहुँचता।",
   "saga.ui.parse.none_3": "यह यहाँ नहीं किया जा सकता।",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "पन्ने की पंक्तियों में से कोई एक चुनो।",
   "saga.ui.parse.too_long": "एक साथ बहुत सारे शब्द हैं। एक ही काम आज़माओ।",
   "saga.ui.parse.again_none": "अभी दोहराने को कुछ नहीं है।",
+  "saga.ui.parse.meant": "तुम्हारा मतलब: {command}",
   "saga.ui.refuse.exit": "इस दिशा में कोई रास्ता नहीं जाता।",
   "saga.ui.refuse.exit_2": "यह रास्ता कहीं नहीं पहुँचता।",
   "saga.ui.refuse.closed": "यह रास्ता फ़िलहाल बंद है।",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "बातचीत: {name}",
   "saga.ui.talk.leave": "विदा लो",
   "saga.ui.talk.none": "{name} के पास फ़िलहाल कहने को और कुछ नहीं है।",
+  "saga.ui.talk.pause": "{name} की ओर से कुछ देर कोई उत्तर नहीं आता।",
+  "saga.ui.talk.pause_2": "{name} की नज़र तुम पर टिकी है, पर कोई शब्द नहीं।",
   "saga.ui.page.continue": "आगे पढ़ो",
   "saga.ui.page.cost": "क़ीमत: {cost}",
   "saga.ui.page.disabled": "संभव नहीं: {why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "अलमारी पर वापस",
   "saga.ui.menu.back": "वापस",
   "saga.ui.menu.hint": "Esc कहानी पर लौटाता है।",
+  "saga.ui.menu.model": "AI मॉडल",
+  "saga.ui.model.saved": "मॉडल चुन लिया गया है।",
+  "saga.ui.model.failed": "मॉडल चुना नहीं जा सका।",
+  "saga.ui.model.admin": "केवल व्यवस्थापक ही मॉडल बदल सकता है।",
+  "saga.ui.model.readonly": "डेस्कटॉप केवल पढ़ने के लिए है। मॉडल बदला नहीं जा सकता।",
+  "saga.ui.model.fallback": "चुना हुआ मॉडल उपलब्ध नहीं है। मुख्य मॉडल उत्तर देता है।",
   "saga.ui.save.page": "पन्ना {n}",
   "saga.ui.save.auto": "ऑटो-सेव",
   "saga.ui.save.empty": "ख़ाली पन्ना",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "सिस्टम जैसा",
   "saga.ui.set.motion_full": "पूरी",
   "saga.ui.set.motion_reduced": "कम",
+  "saga.ui.set.voice": "कथावाचक का वॉल्यूम",
+  "saga.ui.set.ai": "AI कथाकार",
+  "saga.ui.set.narrator": "कथावाचक की आवाज़",
+  "saga.ui.set.model": "AI मॉडल",
+  "saga.ui.set.model_main": "AuraGo का मुख्य मॉडल",
+  "saga.ui.set.why.disabled": "AuraGo की सेटिंग्स में बंद है।",
+  "saga.ui.set.why.no_model": "कोई भाषा मॉडल सेट नहीं है।",
+  "saga.ui.set.why.budget": "AI का बजट समाप्त हो गया है।",
+  "saga.ui.set.why.daily_limit": "आज के लिए समाप्त।",
+  "saga.ui.set.why.offline": "सर्वर ने उत्तर नहीं दिया।",
+  "saga.ui.set.why.paused": "AI से उत्तर नहीं आया। कुछ मिनट का विराम है।",
+  "saga.ui.set.why.not_configured": "AuraGo में कोई आवाज़ सेट नहीं है।",
+  "saga.ui.set.why.language": "यह आवाज़ इस भाषा में नहीं बोलती।",
   "saga.ui.ending.label": "अंत",
   "saga.ui.ending.found": "{total} में से {found} अंत मिले",
   "saga.ui.ending.new": "एक नया अंत",
```

```diff
diff --git a/assets/aura-saga/i18n/it.json b/assets/aura-saga/i18n/it.json
--- a/assets/aura-saga/i18n/it.json
+++ b/assets/aura-saga/i18n/it.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "Scegli una riga, oppure scrivila.",
   "saga.ui.input.hint_wait": "Invio prosegue la lettura.",
   "saga.ui.input.hint_ending": "Invio riporta allo scaffale.",
+  "saga.ui.input.hint_talk_free": "Di' quello che vuoi, oppure congedati.",
+  "saga.ui.input.pending": "Un momento.",
   "saga.ui.area.here": "Qui",
   "saga.ui.area.people": "Persone",
   "saga.ui.area.ways": "Vie",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "Scrivi in poche parole che cosa fai: guardati intorno, vai nord, oppure prendi qualcosa che vedi usandone il nome.",
   "saga.ui.help.2": "Ogni pulsante scrive il suo comando nella riga, così impari le parole osservando.",
   "saga.ui.help.3": "Invio prosegue la lettura, Esc apre il menu, i numeri scelgono una riga della pagina.",
+  "saga.ui.help.4": "Con il narratore IA attivo, alcune persone rispondono al discorso libero e vengono capite più frasi.",
   "saga.ui.parse.none": "Qui nulla risponde a questo.",
   "saga.ui.parse.none_2": "Rigiri il pensiero, ma qui non porta da nessuna parte.",
   "saga.ui.parse.none_3": "Qui non si può fare.",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "Scegli una delle righe della pagina.",
   "saga.ui.parse.too_long": "Troppe parole in una volta. Prova con una sola azione.",
   "saga.ui.parse.again_none": "Non c'è ancora nulla da ripetere.",
+  "saga.ui.parse.meant": "Intendi: {command}",
   "saga.ui.refuse.exit": "In quella direzione non passa nessuna via.",
   "saga.ui.refuse.exit_2": "Quella via non conduce da nessuna parte.",
   "saga.ui.refuse.closed": "Quella via per ora è sbarrata.",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "Conversazione con {name}",
   "saga.ui.talk.leave": "Congedati",
   "saga.ui.talk.none": "Per ora {name} non ha altro da dire.",
+  "saga.ui.talk.pause": "{name} non dice nulla per un po'.",
+  "saga.ui.talk.pause_2": "{name} ti guarda e resta in silenzio.",
   "saga.ui.page.continue": "Continua a leggere",
   "saga.ui.page.cost": "Costo: {cost}",
   "saga.ui.page.disabled": "Non possibile: {why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "Torna allo scaffale",
   "saga.ui.menu.back": "Indietro",
   "saga.ui.menu.hint": "Esc riporta alla storia.",
+  "saga.ui.menu.model": "Modello IA",
+  "saga.ui.model.saved": "Il modello è scelto.",
+  "saga.ui.model.failed": "Non è stato possibile scegliere il modello.",
+  "saga.ui.model.admin": "Solo un amministratore può cambiare il modello.",
+  "saga.ui.model.readonly": "Il desktop è in sola lettura. Il modello non può essere cambiato.",
+  "saga.ui.model.fallback": "Il modello scelto non è disponibile. Risponde il modello principale.",
   "saga.ui.save.page": "Pagina {n}",
   "saga.ui.save.auto": "Salvataggio automatico",
   "saga.ui.save.empty": "Pagina vuota",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "Come il sistema",
   "saga.ui.set.motion_full": "Completo",
   "saga.ui.set.motion_reduced": "Ridotto",
+  "saga.ui.set.voice": "Volume del narratore",
+  "saga.ui.set.ai": "Narratore IA",
+  "saga.ui.set.narrator": "Voce del narratore",
+  "saga.ui.set.model": "Modello IA",
+  "saga.ui.set.model_main": "Modello principale di AuraGo",
+  "saga.ui.set.why.disabled": "Disattivato nelle impostazioni di AuraGo.",
+  "saga.ui.set.why.no_model": "Nessun modello linguistico è configurato.",
+  "saga.ui.set.why.budget": "Il budget dell'IA è esaurito.",
+  "saga.ui.set.why.daily_limit": "Esaurito per oggi.",
+  "saga.ui.set.why.offline": "Il server non ha risposto.",
+  "saga.ui.set.why.paused": "L'IA non ha risposto. Riposa per qualche minuto.",
+  "saga.ui.set.why.not_configured": "Nessuna voce è configurata in AuraGo.",
+  "saga.ui.set.why.language": "La voce non parla questa lingua.",
   "saga.ui.ending.label": "Finale",
   "saga.ui.ending.found": "{found} finali su {total} trovati",
   "saga.ui.ending.new": "Un nuovo finale",
```

```diff
diff --git a/assets/aura-saga/i18n/ja.json b/assets/aura-saga/i18n/ja.json
--- a/assets/aura-saga/i18n/ja.json
+++ b/assets/aura-saga/i18n/ja.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "一行を選ぶか、入力する。",
   "saga.ui.input.hint_wait": "Enterで先を読む。",
   "saga.ui.input.hint_ending": "Enterで本棚へ戻る。",
+  "saga.ui.input.hint_talk_free": "何でも話すか、別れを告げる。",
+  "saga.ui.input.pending": "少しの間。",
   "saga.ui.area.here": "ここ",
   "saga.ui.area.people": "人々",
   "saga.ui.area.ways": "道",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "することを短い言葉で入力します。見回す、北へ行く、目に入ったものの名前を添えて取る、など。",
   "saga.ui.help.2": "ボタンはそれぞれのコマンドを入力欄に書き込むので、見ているうちに言葉を覚えられます。",
   "saga.ui.help.3": "Enterで先を読み、Escでメニューを開き、数字でページの行を選びます。",
+  "saga.ui.help.4": "AIの語り手をオンにすると、自由な言葉に答える人物がいて、より多くの文が通じます。",
   "saga.ui.parse.none": "それには何の答えもない。",
   "saga.ui.parse.none_2": "考えを巡らせても、ここでは何にもつながらない。",
   "saga.ui.parse.none_3": "ここでは、それはできない。",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "ページの行のどれかを選ぼう。",
   "saga.ui.parse.too_long": "一度に言葉が多すぎる。行動を一つにしぼろう。",
   "saga.ui.parse.again_none": "まだ繰り返せることはない。",
+  "saga.ui.parse.meant": "つまり：{command}",
   "saga.ui.refuse.exit": "その方角に道はない。",
   "saga.ui.refuse.exit_2": "その道はどこへも通じていない。",
   "saga.ui.refuse.closed": "その道はしばらく閉ざされている。",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "{name}と話す",
   "saga.ui.talk.leave": "別れる",
   "saga.ui.talk.none": "{name}には今、これ以上話すことがない。",
+  "saga.ui.talk.pause": "{name}はしばらく何も言わない。",
+  "saga.ui.talk.pause_2": "{name}はこちらを見つめ、黙っている。",
   "saga.ui.page.continue": "先を読む",
   "saga.ui.page.cost": "{cost}かかる",
   "saga.ui.page.disabled": "できません：{why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "本棚へ戻る",
   "saga.ui.menu.back": "戻る",
   "saga.ui.menu.hint": "Escで物語へ戻ります。",
+  "saga.ui.menu.model": "AIモデル",
+  "saga.ui.model.saved": "モデルを設定しました。",
+  "saga.ui.model.failed": "モデルを設定できませんでした。",
+  "saga.ui.model.admin": "モデルを変更できるのは管理者だけです。",
+  "saga.ui.model.readonly": "デスクトップは読み取り専用です。モデルは変更できません。",
+  "saga.ui.model.fallback": "選んだモデルは利用できません。メインモデルが応答します。",
   "saga.ui.save.page": "ページ{n}",
   "saga.ui.save.auto": "自動セーブ",
   "saga.ui.save.empty": "空のページ",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "システムに合わせる",
   "saga.ui.set.motion_full": "フル",
   "saga.ui.set.motion_reduced": "控えめ",
+  "saga.ui.set.voice": "朗読の音量",
+  "saga.ui.set.ai": "AIの語り手",
+  "saga.ui.set.narrator": "朗読",
+  "saga.ui.set.model": "AIモデル",
+  "saga.ui.set.model_main": "AuraGoのメインモデル",
+  "saga.ui.set.why.disabled": "AuraGoの設定でオフになっています。",
+  "saga.ui.set.why.no_model": "言語モデルが設定されていません。",
+  "saga.ui.set.why.budget": "AIの予算を使い切りました。",
+  "saga.ui.set.why.daily_limit": "今日の分は使い切りました。",
+  "saga.ui.set.why.offline": "サーバーから応答がありませんでした。",
+  "saga.ui.set.why.paused": "AIが応答しませんでした。数分のあいだ休みます。",
+  "saga.ui.set.why.not_configured": "AuraGoに音声が設定されていません。",
+  "saga.ui.set.why.language": "この音声はこの言語を話せません。",
   "saga.ui.ending.label": "エンディング",
   "saga.ui.ending.found": "{total}件中{found}件のエンディングを発見",
   "saga.ui.ending.new": "新しいエンディング",
```

```diff
diff --git a/assets/aura-saga/i18n/nl.json b/assets/aura-saga/i18n/nl.json
--- a/assets/aura-saga/i18n/nl.json
+++ b/assets/aura-saga/i18n/nl.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "Kies een regel, of typ hem.",
   "saga.ui.input.hint_wait": "Enter leest verder.",
   "saga.ui.input.hint_ending": "Enter brengt je terug naar de plank.",
+  "saga.ui.input.hint_talk_free": "Zeg wat je wilt, of neem afscheid.",
+  "saga.ui.input.pending": "Een ogenblik.",
   "saga.ui.area.here": "Hier",
   "saga.ui.area.people": "Personen",
   "saga.ui.area.ways": "Wegen",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "Typ in een paar woorden wat je doet: kijk rond, ga noord, of pak iets wat je ziet met zijn naam.",
   "saga.ui.help.2": "Elke knop schrijft zijn opdracht in de regel, zodat je de woorden al kijkend leert.",
   "saga.ui.help.3": "Enter leest verder, Esc opent het menu, cijfers kiezen een regel op een pagina.",
+  "saga.ui.help.4": "Met de AI-verteller aan antwoorden sommige personen op vrije woorden, en worden meer zinnen begrepen.",
   "saga.ui.parse.none": "Hier antwoordt niets op.",
   "saga.ui.parse.none_2": "Je draait de gedachte om en om, maar ze leidt hier nergens heen.",
   "saga.ui.parse.none_3": "Dat is hier niet te doen.",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "Kies een van de regels op de pagina.",
   "saga.ui.parse.too_long": "Te veel woorden tegelijk. Probeer één handeling.",
   "saga.ui.parse.again_none": "Er valt nog niets te herhalen.",
+  "saga.ui.parse.meant": "Je bedoelt: {command}",
   "saga.ui.refuse.exit": "In die richting loopt geen weg.",
   "saga.ui.refuse.exit_2": "Die weg leidt nergens heen.",
   "saga.ui.refuse.closed": "Die weg is voorlopig versperd.",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "Gesprek met {name}",
   "saga.ui.talk.leave": "Neem afscheid",
   "saga.ui.talk.none": "{name} heeft voorlopig niets meer te zeggen.",
+  "saga.ui.talk.pause": "{name} zegt een tijdje niets.",
+  "saga.ui.talk.pause_2": "{name} kijkt je aan en zwijgt.",
   "saga.ui.page.continue": "Lees verder",
   "saga.ui.page.cost": "Kost {cost}",
   "saga.ui.page.disabled": "Niet mogelijk: {why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "Terug naar de plank",
   "saga.ui.menu.back": "Terug",
   "saga.ui.menu.hint": "Esc brengt je terug naar het verhaal.",
+  "saga.ui.menu.model": "AI-model",
+  "saga.ui.model.saved": "Het model is ingesteld.",
+  "saga.ui.model.failed": "Het model kon niet worden ingesteld.",
+  "saga.ui.model.admin": "Alleen een beheerder kan het model wijzigen.",
+  "saga.ui.model.readonly": "Het bureaublad is alleen-lezen. Het model kan niet worden gewijzigd.",
+  "saga.ui.model.fallback": "Het gekozen model is niet beschikbaar. Het hoofdmodel antwoordt.",
   "saga.ui.save.page": "Pagina {n}",
   "saga.ui.save.auto": "Automatische opslag",
   "saga.ui.save.empty": "Lege pagina",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "Zoals het systeem",
   "saga.ui.set.motion_full": "Volledig",
   "saga.ui.set.motion_reduced": "Beperkt",
+  "saga.ui.set.voice": "Volume van de verteller",
+  "saga.ui.set.ai": "AI-verteller",
+  "saga.ui.set.narrator": "Vertelstem",
+  "saga.ui.set.model": "AI-model",
+  "saga.ui.set.model_main": "Hoofdmodel van AuraGo",
+  "saga.ui.set.why.disabled": "Uitgeschakeld in de instellingen van AuraGo.",
+  "saga.ui.set.why.no_model": "Er is geen taalmodel ingesteld.",
+  "saga.ui.set.why.budget": "Het AI-budget is op.",
+  "saga.ui.set.why.daily_limit": "Op voor vandaag.",
+  "saga.ui.set.why.offline": "De server gaf geen antwoord.",
+  "saga.ui.set.why.paused": "De AI gaf geen antwoord. Ze rust een paar minuten.",
+  "saga.ui.set.why.not_configured": "Er is geen stem ingesteld in AuraGo.",
+  "saga.ui.set.why.language": "De stem spreekt deze taal niet.",
   "saga.ui.ending.label": "Einde",
   "saga.ui.ending.found": "{found} van {total} einden gevonden",
   "saga.ui.ending.new": "Een nieuw einde",
```

```diff
diff --git a/assets/aura-saga/i18n/no.json b/assets/aura-saga/i18n/no.json
--- a/assets/aura-saga/i18n/no.json
+++ b/assets/aura-saga/i18n/no.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "Velg en linje, eller skriv den.",
   "saga.ui.input.hint_wait": "Enter leser videre.",
   "saga.ui.input.hint_ending": "Enter fører tilbake til hyllen.",
+  "saga.ui.input.hint_talk_free": "Si hva som helst, eller si farvel.",
+  "saga.ui.input.pending": "Et øyeblikk.",
   "saga.ui.area.here": "Her",
   "saga.ui.area.people": "Personer",
   "saga.ui.area.ways": "Veier",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "Skriv med noen få ord hva du gjør: se deg rundt, gå nord, eller ta noe du ser med navnet.",
   "saga.ui.help.2": "Hver knapp skriver kommandoen sin på linjen, så du lærer ordene mens du ser på.",
   "saga.ui.help.3": "Enter leser videre, Esc åpner menyen, tall velger en linje på en side.",
+  "saga.ui.help.4": "Når KI-fortelleren er på, svarer noen personer på fri tale, og flere setninger blir forstått.",
   "saga.ui.parse.none": "Her svarer ingenting på det.",
   "saga.ui.parse.none_2": "Du snur tanken, men den fører ingen vei her.",
   "saga.ui.parse.none_3": "Det lar seg ikke gjøre her.",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "Velg en av linjene på siden.",
   "saga.ui.parse.too_long": "For mange ord på én gang. Prøv én handling.",
   "saga.ui.parse.again_none": "Det er ennå ingenting å gjenta.",
+  "saga.ui.parse.meant": "Du mener: {command}",
   "saga.ui.refuse.exit": "Ingen vei fører i den retningen.",
   "saga.ui.refuse.exit_2": "Den veien fører ingen steder.",
   "saga.ui.refuse.closed": "Den veien er stengt for øyeblikket.",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "Samtale med {name}",
   "saga.ui.talk.leave": "Si farvel",
   "saga.ui.talk.none": "{name} har ikke mer å si for øyeblikket.",
+  "saga.ui.talk.pause": "{name} sier ingenting på en stund.",
+  "saga.ui.talk.pause_2": "{name} ser på deg og tier.",
   "saga.ui.page.continue": "Les videre",
   "saga.ui.page.cost": "Koster {cost}",
   "saga.ui.page.disabled": "Ikke mulig: {why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "Tilbake til hyllen",
   "saga.ui.menu.back": "Tilbake",
   "saga.ui.menu.hint": "Esc fører tilbake til fortellingen.",
+  "saga.ui.menu.model": "KI-modell",
+  "saga.ui.model.saved": "Modellen er valgt.",
+  "saga.ui.model.failed": "Modellen kunne ikke velges.",
+  "saga.ui.model.admin": "Bare en administrator kan endre modellen.",
+  "saga.ui.model.readonly": "Skrivebordet er skrivebeskyttet. Modellen kan ikke endres.",
+  "saga.ui.model.fallback": "Den valgte modellen er ikke tilgjengelig. Hovedmodellen svarer.",
   "saga.ui.save.page": "Side {n}",
   "saga.ui.save.auto": "Automatisk lagring",
   "saga.ui.save.empty": "Tom side",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "Som systemet",
   "saga.ui.set.motion_full": "Full",
   "saga.ui.set.motion_reduced": "Redusert",
+  "saga.ui.set.voice": "Fortellerens lydstyrke",
+  "saga.ui.set.ai": "KI-forteller",
+  "saga.ui.set.narrator": "Fortellerstemme",
+  "saga.ui.set.model": "KI-modell",
+  "saga.ui.set.model_main": "AuraGos hovedmodell",
+  "saga.ui.set.why.disabled": "Slått av i AuraGos innstillinger.",
+  "saga.ui.set.why.no_model": "Ingen språkmodell er satt opp.",
+  "saga.ui.set.why.budget": "KI-budsjettet er brukt opp.",
+  "saga.ui.set.why.daily_limit": "Brukt opp for i dag.",
+  "saga.ui.set.why.offline": "Serveren svarte ikke.",
+  "saga.ui.set.why.paused": "KI-en svarte ikke. Den hviler i noen minutter.",
+  "saga.ui.set.why.not_configured": "Ingen stemme er satt opp i AuraGo.",
+  "saga.ui.set.why.language": "Stemmen snakker ikke dette språket.",
   "saga.ui.ending.label": "Slutt",
   "saga.ui.ending.found": "{found} av {total} slutter funnet",
   "saga.ui.ending.new": "En ny slutt",
```

```diff
diff --git a/assets/aura-saga/i18n/pl.json b/assets/aura-saga/i18n/pl.json
--- a/assets/aura-saga/i18n/pl.json
+++ b/assets/aura-saga/i18n/pl.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "Wybierz wiersz albo go wpisz.",
   "saga.ui.input.hint_wait": "Enter czyta dalej.",
   "saga.ui.input.hint_ending": "Enter wraca do półki.",
+  "saga.ui.input.hint_talk_free": "Powiedz cokolwiek albo się pożegnaj.",
+  "saga.ui.input.pending": "Chwila.",
   "saga.ui.area.here": "Tutaj",
   "saga.ui.area.people": "Osoby",
   "saga.ui.area.ways": "Drogi",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "Wpisz kilkoma słowami, co robisz: rozejrzyj się, idź na północ albo weź coś, co widzisz, podając nazwę.",
   "saga.ui.help.2": "Każdy przycisk wpisuje swoje polecenie do wiersza, więc słów uczysz się, patrząc.",
   "saga.ui.help.3": "Enter czyta dalej, Esc otwiera menu, cyfry wybierają wiersz na stronie.",
+  "saga.ui.help.4": "Gdy narracja AI jest włączona, niektóre osoby odpowiadają na swobodną mowę, a gra rozumie więcej zdań.",
   "saga.ui.parse.none": "Nic tu na to nie odpowiada.",
   "saga.ui.parse.none_2": "Obracasz myśl w głowie, lecz tutaj nie prowadzi ona donikąd.",
   "saga.ui.parse.none_3": "Tego tu nie da się zrobić.",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "Wybierz jeden z wierszy na stronie.",
   "saga.ui.parse.too_long": "Za dużo słów naraz. Spróbuj jednej czynności.",
   "saga.ui.parse.again_none": "Nie ma jeszcze nic do powtórzenia.",
+  "saga.ui.parse.meant": "Masz na myśli: {command}",
   "saga.ui.refuse.exit": "W tym kierunku nie prowadzi żadna droga.",
   "saga.ui.refuse.exit_2": "Ta droga donikąd nie prowadzi.",
   "saga.ui.refuse.closed": "Ta droga jest na razie zamknięta.",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "Rozmowa: {name}",
   "saga.ui.talk.leave": "Pożegnaj się",
   "saga.ui.talk.none": "Na razie {name} nie ma nic więcej do powiedzenia.",
+  "saga.ui.talk.pause": "{name} przez chwilę nic nie mówi.",
+  "saga.ui.talk.pause_2": "{name} patrzy na ciebie i milczy.",
   "saga.ui.page.continue": "Czytaj dalej",
   "saga.ui.page.cost": "Koszt: {cost}",
   "saga.ui.page.disabled": "Niemożliwe: {why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "Wróć do półki",
   "saga.ui.menu.back": "Wstecz",
   "saga.ui.menu.hint": "Esc wraca do opowieści.",
+  "saga.ui.menu.model": "Model AI",
+  "saga.ui.model.saved": "Model został ustawiony.",
+  "saga.ui.model.failed": "Nie udało się ustawić modelu.",
+  "saga.ui.model.admin": "Model może zmienić tylko administrator.",
+  "saga.ui.model.readonly": "Pulpit jest tylko do odczytu. Modelu nie można zmienić.",
+  "saga.ui.model.fallback": "Wybrany model nie jest dostępny. Odpowiada model główny.",
   "saga.ui.save.page": "Strona {n}",
   "saga.ui.save.auto": "Autozapis",
   "saga.ui.save.empty": "Pusta strona",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "Jak w systemie",
   "saga.ui.set.motion_full": "Pełny",
   "saga.ui.set.motion_reduced": "Ograniczony",
+  "saga.ui.set.voice": "Głośność narratora",
+  "saga.ui.set.ai": "Narracja AI",
+  "saga.ui.set.narrator": "Głos narratora",
+  "saga.ui.set.model": "Model AI",
+  "saga.ui.set.model_main": "Główny model AuraGo",
+  "saga.ui.set.why.disabled": "Wyłączone w ustawieniach AuraGo.",
+  "saga.ui.set.why.no_model": "Nie skonfigurowano żadnego modelu językowego.",
+  "saga.ui.set.why.budget": "Budżet AI został wyczerpany.",
+  "saga.ui.set.why.daily_limit": "Wyczerpano na dziś.",
+  "saga.ui.set.why.offline": "Serwer nie odpowiedział.",
+  "saga.ui.set.why.paused": "AI nie odpowiedziała. Odpoczywa kilka minut.",
+  "saga.ui.set.why.not_configured": "W AuraGo nie skonfigurowano żadnego głosu.",
+  "saga.ui.set.why.language": "Ten głos nie mówi w tym języku.",
   "saga.ui.ending.label": "Zakończenie",
   "saga.ui.ending.found": "Znalezione zakończenia: {found} z {total}",
   "saga.ui.ending.new": "Nowe zakończenie",
```

```diff
diff --git a/assets/aura-saga/i18n/pt.json b/assets/aura-saga/i18n/pt.json
--- a/assets/aura-saga/i18n/pt.json
+++ b/assets/aura-saga/i18n/pt.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "Escolhe uma linha ou escreve-a.",
   "saga.ui.input.hint_wait": "Enter continua a leitura.",
   "saga.ui.input.hint_ending": "Enter volta à estante.",
+  "saga.ui.input.hint_talk_free": "Diz o que quiseres ou despede-te.",
+  "saga.ui.input.pending": "Um momento.",
   "saga.ui.area.here": "Aqui",
   "saga.ui.area.people": "Pessoas",
   "saga.ui.area.ways": "Caminhos",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "Escreve em poucas palavras o que fazes: olha à volta, vai para norte, ou apanha algo com o nome do que vês.",
   "saga.ui.help.2": "Cada botão escreve o seu comando na linha, para aprenderes as palavras ao observar.",
   "saga.ui.help.3": "Enter continua a leitura, Esc abre o menu, os números escolhem uma linha numa página.",
+  "saga.ui.help.4": "Com o narrador com IA ligado, algumas pessoas respondem à fala livre e mais frases são compreendidas.",
   "saga.ui.parse.none": "Aqui nada responde a isso.",
   "saga.ui.parse.none_2": "Voltas o pensamento de um lado para o outro, mas aqui ele não leva a lado nenhum.",
   "saga.ui.parse.none_3": "Isso não se pode fazer aqui.",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "Escolhe uma das linhas da página.",
   "saga.ui.parse.too_long": "Demasiadas palavras de uma vez. Tenta uma só ação.",
   "saga.ui.parse.again_none": "Ainda não há nada para repetir.",
+  "saga.ui.parse.meant": "Queres dizer: {command}",
   "saga.ui.refuse.exit": "Nesta direção não segue nenhum caminho.",
   "saga.ui.refuse.exit_2": "Esse caminho não leva a lado nenhum.",
   "saga.ui.refuse.closed": "Esse caminho está fechado por agora.",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "Conversa com {name}",
   "saga.ui.talk.leave": "Despedir-se",
   "saga.ui.talk.none": "{name} não tem, por agora, mais nada a dizer.",
+  "saga.ui.talk.pause": "{name} não diz nada durante um bocado.",
+  "saga.ui.talk.pause_2": "{name} olha para ti e fica em silêncio.",
   "saga.ui.page.continue": "Continuar a ler",
   "saga.ui.page.cost": "Custa {cost}",
   "saga.ui.page.disabled": "Não é possível: {why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "Voltar à estante",
   "saga.ui.menu.back": "Voltar",
   "saga.ui.menu.hint": "Esc volta à história.",
+  "saga.ui.menu.model": "Modelo de IA",
+  "saga.ui.model.saved": "O modelo está escolhido.",
+  "saga.ui.model.failed": "Não foi possível escolher o modelo.",
+  "saga.ui.model.admin": "Só um administrador pode mudar o modelo.",
+  "saga.ui.model.readonly": "O ambiente de trabalho é só de leitura. O modelo não pode ser mudado.",
+  "saga.ui.model.fallback": "O modelo escolhido não está disponível. Responde o modelo principal.",
   "saga.ui.save.page": "Página {n}",
   "saga.ui.save.auto": "Gravação automática",
   "saga.ui.save.empty": "Página vazia",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "Como o sistema",
   "saga.ui.set.motion_full": "Completo",
   "saga.ui.set.motion_reduced": "Reduzido",
+  "saga.ui.set.voice": "Volume do narrador",
+  "saga.ui.set.ai": "Narrador com IA",
+  "saga.ui.set.narrator": "Voz do narrador",
+  "saga.ui.set.model": "Modelo de IA",
+  "saga.ui.set.model_main": "Modelo principal do AuraGo",
+  "saga.ui.set.why.disabled": "Desligado nas definições do AuraGo.",
+  "saga.ui.set.why.no_model": "Não há nenhum modelo de linguagem configurado.",
+  "saga.ui.set.why.budget": "O orçamento de IA está esgotado.",
+  "saga.ui.set.why.daily_limit": "Esgotado por hoje.",
+  "saga.ui.set.why.offline": "O servidor não respondeu.",
+  "saga.ui.set.why.paused": "A IA não respondeu. Descansa alguns minutos.",
+  "saga.ui.set.why.not_configured": "Não há nenhuma voz configurada no AuraGo.",
+  "saga.ui.set.why.language": "A voz não fala esta língua.",
   "saga.ui.ending.label": "Final",
   "saga.ui.ending.found": "{found} de {total} finais encontrados",
   "saga.ui.ending.new": "Um final novo",
```

```diff
diff --git a/assets/aura-saga/i18n/sv.json b/assets/aura-saga/i18n/sv.json
--- a/assets/aura-saga/i18n/sv.json
+++ b/assets/aura-saga/i18n/sv.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "Välj en rad, eller skriv den.",
   "saga.ui.input.hint_wait": "Enter läser vidare.",
   "saga.ui.input.hint_ending": "Enter leder tillbaka till hyllan.",
+  "saga.ui.input.hint_talk_free": "Säg vad som helst, eller säg adjö.",
+  "saga.ui.input.pending": "Ett ögonblick.",
   "saga.ui.area.here": "Här",
   "saga.ui.area.people": "Personer",
   "saga.ui.area.ways": "Vägar",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "Skriv med några få ord vad du gör: titta runt, gå norrut, eller ta med namnet på något du ser.",
   "saga.ui.help.2": "Varje knapp skriver sitt kommando på raden, så du lär dig orden genom att titta på.",
   "saga.ui.help.3": "Enter läser vidare, Esc öppnar menyn, siffror väljer en rad på en sida.",
+  "saga.ui.help.4": "När AI-berättaren är på svarar vissa personer på fritt tal, och fler meningar förstås.",
   "saga.ui.parse.none": "Här svarar ingenting på det.",
   "saga.ui.parse.none_2": "Du vänder på tanken, men den leder ingenvart här.",
   "saga.ui.parse.none_3": "Det går inte att göra här.",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "Välj en av raderna på sidan.",
   "saga.ui.parse.too_long": "För många ord på en gång. Försök med en enda handling.",
   "saga.ui.parse.again_none": "Det finns ännu inget att upprepa.",
+  "saga.ui.parse.meant": "Du menar: {command}",
   "saga.ui.refuse.exit": "Ingen väg leder åt det hållet.",
   "saga.ui.refuse.exit_2": "Den vägen leder ingenstans.",
   "saga.ui.refuse.closed": "Den vägen är stängd för tillfället.",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "Samtal med {name}",
   "saga.ui.talk.leave": "Säg adjö",
   "saga.ui.talk.none": "{name} har inget mer att säga för tillfället.",
+  "saga.ui.talk.pause": "{name} säger ingenting på en stund.",
+  "saga.ui.talk.pause_2": "{name} ser på dig och tiger.",
   "saga.ui.page.continue": "Läs vidare",
   "saga.ui.page.cost": "Kostar {cost}",
   "saga.ui.page.disabled": "Inte möjligt: {why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "Tillbaka till hyllan",
   "saga.ui.menu.back": "Tillbaka",
   "saga.ui.menu.hint": "Esc leder tillbaka till berättelsen.",
+  "saga.ui.menu.model": "AI-modell",
+  "saga.ui.model.saved": "Modellen är vald.",
+  "saga.ui.model.failed": "Modellen kunde inte väljas.",
+  "saga.ui.model.admin": "Bara en administratör kan ändra modellen.",
+  "saga.ui.model.readonly": "Skrivbordet är skrivskyddat. Modellen kan inte ändras.",
+  "saga.ui.model.fallback": "Den valda modellen är inte tillgänglig. Huvudmodellen svarar.",
   "saga.ui.save.page": "Sida {n}",
   "saga.ui.save.auto": "Automatisk sparning",
   "saga.ui.save.empty": "Tom sida",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "Som systemet",
   "saga.ui.set.motion_full": "Full",
   "saga.ui.set.motion_reduced": "Minskad",
+  "saga.ui.set.voice": "Berättarens volym",
+  "saga.ui.set.ai": "AI-berättare",
+  "saga.ui.set.narrator": "Berättarröst",
+  "saga.ui.set.model": "AI-modell",
+  "saga.ui.set.model_main": "AuraGos huvudmodell",
+  "saga.ui.set.why.disabled": "Avstängt i AuraGos inställningar.",
+  "saga.ui.set.why.no_model": "Ingen språkmodell är inställd.",
+  "saga.ui.set.why.budget": "AI-budgeten är slut.",
+  "saga.ui.set.why.daily_limit": "Slut för i dag.",
+  "saga.ui.set.why.offline": "Servern svarade inte.",
+  "saga.ui.set.why.paused": "AI:n svarade inte. Den vilar i några minuter.",
+  "saga.ui.set.why.not_configured": "Ingen röst är inställd i AuraGo.",
+  "saga.ui.set.why.language": "Rösten talar inte det här språket.",
   "saga.ui.ending.label": "Slut",
   "saga.ui.ending.found": "{found} av {total} slut funna",
   "saga.ui.ending.new": "Ett nytt slut",
```

```diff
diff --git a/assets/aura-saga/i18n/zh.json b/assets/aura-saga/i18n/zh.json
--- a/assets/aura-saga/i18n/zh.json
+++ b/assets/aura-saga/i18n/zh.json
@@ -29,6 +29,8 @@
   "saga.ui.input.hint_choice": "选择一行，或者把它输入出来。",
   "saga.ui.input.hint_wait": "按回车键继续阅读。",
   "saga.ui.input.hint_ending": "按回车键返回书架。",
+  "saga.ui.input.hint_talk_free": "想说什么就说，或者告别。",
+  "saga.ui.input.pending": "稍等。",
   "saga.ui.area.here": "此处",
   "saga.ui.area.people": "人物",
   "saga.ui.area.ways": "去路",
@@ -100,6 +102,7 @@
   "saga.ui.help.1": "用寥寥数语输入你要做的事：环顾四周、向北走，或是在“拿起”之后写上所见之物的名称。",
   "saga.ui.help.2": "每个按钮都会把它的指令写进输入行，你看着看着就学会了这些词。",
   "saga.ui.help.3": "回车键继续阅读，Esc 键打开菜单，数字键选择页面上的一行。",
+  "saga.ui.help.4": "开启 AI 讲述者后，有些人物会回应自由的话语，也能听懂更多句子。",
   "saga.ui.parse.none": "这里没有什么回应。",
   "saga.ui.parse.none_2": "你把这个念头反复思量，在此处却毫无结果。",
   "saga.ui.parse.none_3": "这里做不了这件事。",
@@ -111,6 +114,7 @@
   "saga.ui.parse.choice": "请选择页面上的一行。",
   "saga.ui.parse.too_long": "一次说得太多了。试着只做一件事。",
   "saga.ui.parse.again_none": "还没有可以重复的内容。",
+  "saga.ui.parse.meant": "你的意思是：{command}",
   "saga.ui.refuse.exit": "这个方向没有路。",
   "saga.ui.refuse.exit_2": "这条路哪里也通不到。",
   "saga.ui.refuse.closed": "这条路暂时不通。",
@@ -134,6 +138,8 @@
   "saga.ui.talk.with": "与{name}交谈",
   "saga.ui.talk.leave": "告别",
   "saga.ui.talk.none": "{name}暂时没有更多要说的了。",
+  "saga.ui.talk.pause": "{name}好一会儿没有说话。",
+  "saga.ui.talk.pause_2": "{name}看着你，沉默不语。",
   "saga.ui.page.continue": "继续阅读",
   "saga.ui.page.cost": "花费{cost}",
   "saga.ui.page.disabled": "无法进行：{why}",
@@ -166,6 +172,12 @@
   "saga.ui.menu.shelf": "返回书架",
   "saga.ui.menu.back": "返回",
   "saga.ui.menu.hint": "按 Esc 键返回故事。",
+  "saga.ui.menu.model": "AI 模型",
+  "saga.ui.model.saved": "模型已设定。",
+  "saga.ui.model.failed": "模型未能设定。",
+  "saga.ui.model.admin": "只有管理员可以更改模型。",
+  "saga.ui.model.readonly": "桌面处于只读状态，无法更改模型。",
+  "saga.ui.model.fallback": "所选模型不可用，由主模型应答。",
   "saga.ui.save.page": "第 {n} 页",
   "saga.ui.save.auto": "自动存档",
   "saga.ui.save.empty": "空白页",
@@ -196,6 +208,19 @@
   "saga.ui.set.motion_system": "跟随系统",
   "saga.ui.set.motion_full": "完整",
   "saga.ui.set.motion_reduced": "减弱",
+  "saga.ui.set.voice": "旁白音量",
+  "saga.ui.set.ai": "AI 讲述者",
+  "saga.ui.set.narrator": "旁白朗读",
+  "saga.ui.set.model": "AI 模型",
+  "saga.ui.set.model_main": "AuraGo 的主模型",
+  "saga.ui.set.why.disabled": "已在 AuraGo 的设置中关闭。",
+  "saga.ui.set.why.no_model": "尚未设置语言模型。",
+  "saga.ui.set.why.budget": "AI 预算已用完。",
+  "saga.ui.set.why.daily_limit": "今天的额度已用完。",
+  "saga.ui.set.why.offline": "服务器没有应答。",
+  "saga.ui.set.why.paused": "AI 没有应答，它要歇几分钟。",
+  "saga.ui.set.why.not_configured": "AuraGo 中尚未设置语音。",
+  "saga.ui.set.why.language": "这个语音不会说这种语言。",
   "saga.ui.ending.label": "结局",
   "saga.ui.ending.found": "已找到 {found} / {total} 个结局",
   "saga.ui.ending.new": "一个新的结局",
```

- [ ] **Step 14: Generate the shipped locale files**

Run: `node scripts/aura-saga-i18n.mjs`

Expected: exit code 0. It rewrites the 16 files under `ui/lang/aura-saga/`.

Run: `node scripts/aura-saga-i18n.mjs --check`

Expected: exit code 0.

- [ ] **Step 15: Run the whole chain, the Go guards and the bundle check**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 299 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

Run: `npm run check:ui`

Expected: exit code 0. The module loader is not part of a bundle, so no bundle changes.

- [ ] **Step 16: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add scripts/test-aura-saga-kit.mjs assets/aura-saga/modules.json ui/js/desktop/apps/aura-saga/ai-client.js ui/js/desktop/apps/aura-saga/audio-voice.js ui/js/desktop/apps/aura-saga/narrator.js ui/js/desktop/apps/aura-saga/flow-input.js ui/js/desktop/apps/aura-saga/flow-ai.js scripts/test-aura-saga-ai.mjs scripts/test-aura-saga-voice.mjs package.json ui/js/desktop/core/module-loader.js scripts/test-aura-saga-lint.mjs scripts/aura-saga-lint.mjs ui/3d/aura-saga/v1/probe/windows.json assets/aura-saga/i18n/cs.json assets/aura-saga/i18n/da.json assets/aura-saga/i18n/de.json assets/aura-saga/i18n/el.json assets/aura-saga/i18n/en.json assets/aura-saga/i18n/es.json assets/aura-saga/i18n/fr.json assets/aura-saga/i18n/hi.json assets/aura-saga/i18n/it.json assets/aura-saga/i18n/ja.json assets/aura-saga/i18n/nl.json assets/aura-saga/i18n/no.json assets/aura-saga/i18n/pl.json assets/aura-saga/i18n/pt.json assets/aura-saga/i18n/sv.json assets/aura-saga/i18n/zh.json ui/lang/aura-saga/cs.json ui/lang/aura-saga/da.json ui/lang/aura-saga/de.json ui/lang/aura-saga/el.json ui/lang/aura-saga/en.json ui/lang/aura-saga/es.json ui/lang/aura-saga/fr.json ui/lang/aura-saga/hi.json ui/lang/aura-saga/it.json ui/lang/aura-saga/ja.json ui/lang/aura-saga/nl.json ui/lang/aura-saga/no.json ui/lang/aura-saga/pl.json ui/lang/aura-saga/pt.json ui/lang/aura-saga/sv.json ui/lang/aura-saga/zh.json
git diff --cached --name-only
git commit -m "feat(aura-saga): scaffold the five modules of phase 3, the reads rule, the interface text" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/test-aura-saga-kit.mjs assets/aura-saga/modules.json ui/js/desktop/apps/aura-saga/ai-client.js ui/js/desktop/apps/aura-saga/audio-voice.js ui/js/desktop/apps/aura-saga/narrator.js ui/js/desktop/apps/aura-saga/flow-input.js ui/js/desktop/apps/aura-saga/flow-ai.js scripts/test-aura-saga-ai.mjs scripts/test-aura-saga-voice.mjs package.json ui/js/desktop/core/module-loader.js scripts/test-aura-saga-lint.mjs scripts/aura-saga-lint.mjs ui/3d/aura-saga/v1/probe/windows.json assets/aura-saga/i18n/cs.json assets/aura-saga/i18n/da.json assets/aura-saga/i18n/de.json assets/aura-saga/i18n/el.json assets/aura-saga/i18n/en.json assets/aura-saga/i18n/es.json assets/aura-saga/i18n/fr.json assets/aura-saga/i18n/hi.json assets/aura-saga/i18n/it.json assets/aura-saga/i18n/ja.json assets/aura-saga/i18n/nl.json assets/aura-saga/i18n/no.json assets/aura-saga/i18n/pl.json assets/aura-saga/i18n/pt.json assets/aura-saga/i18n/sv.json assets/aura-saga/i18n/zh.json ui/lang/aura-saga/cs.json ui/lang/aura-saga/da.json ui/lang/aura-saga/de.json ui/lang/aura-saga/el.json ui/lang/aura-saga/en.json ui/lang/aura-saga/es.json ui/lang/aura-saga/fr.json ui/lang/aura-saga/hi.json ui/lang/aura-saga/it.json ui/lang/aura-saga/ja.json ui/lang/aura-saga/nl.json ui/lang/aura-saga/no.json ui/lang/aura-saga/pl.json ui/lang/aura-saga/pt.json ui/lang/aura-saga/sv.json ui/lang/aura-saga/zh.json
```
