### Task 1: Story text next to the pack

A story's compiled text no longer goes into `ui/lang/`. The server merges every JSON under `ui/lang/` into one global table per locale and sends it to the login page, so five stories in 16 locales would add about 2 MB per locale there. Compiled tables now live in `ui/3d/aura-saga/v1/<story>/text/<locale>.json`, which the versioned asset handler already serves (contract, decisions D2 and D3, section 1 part A). The probe's table moves there too; the UI tables `ui/lang/aura-saga/<locale>.json` stay where they are.

The task adds a cap of 512 KiB for one story table (compiler, server, client) and the Go guard `TestAuraSagaStoryText`, which takes over the 16-locale rule that the translations test no longer sees for story folders.

**Files:**
- Test: `scripts/test-aura-saga-ai.mjs`
- Test: `scripts/test-aura-saga-assets.mjs`
- Test: `scripts/test-aura-saga-compile.mjs`
- Test: `scripts/test-aura-saga-dom.mjs`
- Test: `scripts/test-aura-saga-flow.mjs`
- Test: `scripts/test-aura-saga-i18n.mjs`
- Test: `scripts/test-aura-saga-lint.mjs`
- Test: `scripts/test-aura-saga-new.mjs`
- Test: `scripts/test-aura-saga-probe.mjs`
- Test: `scripts/test-aura-saga-scene.mjs`
- Test: `scripts/test-aura-saga-sim.mjs`
- Test: `scripts/test-aura-saga-store.mjs`
- Test: `ui/desktop_aura_saga_browser_test.go`
- Test: `ui/desktop_aura_saga_data_test.go`
- Test: `ui/desktop_aura_saga_test.go`
- Test: `internal/aurasaga/story_test.go`
- Test: `internal/aurasaga/text_test.go`
- Modify: `scripts/aura-saga-test-kit.mjs`
- Modify: `scripts/aura-saga-text.mjs`
- Modify: `scripts/aura-saga-lint.mjs`
- Modify: `scripts/aura-saga-new.mjs`
- Modify: `internal/aurasaga/story.go`
- Modify: `ui/js/desktop/apps/aura-saga/i18n.js`
- Modify: `ui/js/desktop/apps/aura-saga/net.js`
- Modify: `AGENTS.md`
- Modify: `assets/aura-saga/AGENTS.md`

- [ ] **Step 1: Write the failing checks**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

Twelve Node suites, the three Go test files of the app and two Go tests of `internal/aurasaga` now look for a story's compiled text at `ui/3d/aura-saga/v1/<story>/text/<locale>.json`. The data test gains `TestAuraSagaStoryText` (every story folder holds `de.json` alone or all 16 locales, every key starts with `saga.<story>.`, each file is at most 512 KiB, the key sets of 16 locales are equal) and the compile suite gains the 512 KiB cap.

```diff
diff --git a/scripts/test-aura-saga-ai.mjs b/scripts/test-aura-saga-ai.mjs
--- a/scripts/test-aura-saga-ai.mjs
+++ b/scripts/test-aura-saga-ai.mjs
@@ -432,7 +432,7 @@ const PROBE = 'ui/3d/aura-saga/v1/probe';
 const PACKFILES = readPackFiles(PROBE);
 const EN = readJson('ui/lang/aura-saga/en.json');
 const DE = readJson('ui/lang/aura-saga/de.json');
-const TABLE = readJson('ui/lang/aura-saga/probe/de.json');
+const TABLE = readJson('ui/3d/aura-saga/v1/probe/text/de.json');
 const SHELF = readJson('ui/3d/aura-saga/v1/shelf.json');
 const AIVAL = { id: 'w1', paragraphs: ['Der Nebel hebt sich ueber dem Steg.'], grade: 'nacht', options: [{ label: 'Mitgehen', bundle: 'mut' }, { label: 'Zusehen' }], fact: 'Der Fremde half mit.' };
 const TRAUM = { id: 'w2', paragraphs: ['Im Traum rauscht der Fluss.'] };
@@ -592,7 +592,7 @@ function appSetup(o) {
     Object.keys(PACKFILES).forEach((name) => { if (name !== 'ai' || opts.aiJson) env.json('/3d/aura-saga/v1/probe/' + name + '.json', PACKFILES[name]); });
     env.json('/lang/aura-saga/en.json', EN);
     env.json('/lang/aura-saga/de.json', DE);
-    env.json('/lang/aura-saga/probe/de.json', TABLE);
+    env.json('/3d/aura-saga/v1/probe/text/de.json', TABLE);
     if (opts.settings) env.storage.set(PREFIX + 'settings.v1', JSON.stringify(opts.settings));
     const c = { env, SG: env.SG, host: env.mount(), app: env.sandbox.AuraSagaApp, windows: { begegnung: { json: AIVAL }, traum: { json: TRAUM } }, talks: [], intent: { json: { choice: 0 } } };
     env.shell.setWindowBeforeClose = () => {};
```

```diff
diff --git a/scripts/test-aura-saga-assets.mjs b/scripts/test-aura-saga-assets.mjs
--- a/scripts/test-aura-saga-assets.mjs
+++ b/scripts/test-aura-saga-assets.mjs
@@ -55,7 +55,9 @@ await check('the whole pack folder stays within budget', () => {
 
 await check('locale text of each story stays within budget', () => {
     for (const id of stories) {
-        const bytes = dirBytes(path.join(ROOT_DIR, 'ui', 'lang', 'aura-saga', id));
+        const dir = path.join(V1, id, 'text');
+        assert.ok(fs.existsSync(dir) && fs.statSync(dir).isDirectory(), `${id}: ui/3d/aura-saga/v1/${id}/text/ is missing`);
+        const bytes = dirBytes(dir);
         assert.ok(bytes <= BUDGET.lang, `${id}: ${bytes} bytes of locale text (max ${BUDGET.lang})`);
     }
 });
```

```diff
diff --git a/scripts/test-aura-saga-compile.mjs b/scripts/test-aura-saga-compile.mjs
--- a/scripts/test-aura-saga-compile.mjs
+++ b/scripts/test-aura-saga-compile.mjs
@@ -5,7 +5,7 @@ import fs from 'node:fs';
 import os from 'node:os';
 import path from 'node:path';
 import { check, summary } from './aura-saga-test-kit.mjs';
-import { parseMarkdown, compileStory, formatTable, writeOutput, checkOutput } from './aura-saga-text.mjs';
+import { parseMarkdown, compileStory, formatTable, writeOutput, checkOutput, main } from './aura-saga-text.mjs';
 
 // A tiny story in a fresh temporary root: story.json (sourceLocale de) and the given Markdown files.
 function tempStory(files) {
@@ -116,7 +116,7 @@ await check('compile: the check sees a missing, a current and a stale file', ()
         const first = compileStory('tiny', null, root);
         assert.deepEqual(first.errors, []);
         assert.equal(first.locale, 'de');
-        assert.equal(path.relative(root, first.outPath).split(path.sep).join('/'), 'ui/lang/aura-saga/tiny/de.json');
+        assert.equal(path.relative(root, first.outPath).split(path.sep).join('/'), 'ui/3d/aura-saga/v1/tiny/text/de.json');
         assert.match(checkOutput(first), /is missing/);
         writeOutput(first);
         assert.equal(checkOutput(first), null);
@@ -130,4 +130,18 @@ await check('compile: the check sees a missing, a current and a stale file', ()
     }
 });
 
+await check('compile: a table over 512 KiB is refused and names story, locale and size', () => {
+    const big = '### a\n' + 'x'.repeat(300000) + '\n\n### b\n' + 'y'.repeat(300000) + '\n';
+    const { root } = tempStory({ '01-big.md': big });
+    try {
+        const result = compileStory('tiny', null, root);
+        assert.equal(result.errors.length, 1, result.errors.join(' | '));
+        assert.match(result.errors[0], /story tiny, locale de: the table is \d+ bytes, over the cap of 524288/);
+        assert.equal(main(['tiny', '--root', root]), 1);
+        assert.equal(fs.existsSync(result.outPath), false);
+    } finally {
+        removeRoot(root);
+    }
+});
+
 summary();
```

```diff
diff --git a/scripts/test-aura-saga-dom.mjs b/scripts/test-aura-saga-dom.mjs
--- a/scripts/test-aura-saga-dom.mjs
+++ b/scripts/test-aura-saga-dom.mjs
@@ -298,7 +298,7 @@ await check('net builds versioned same-origin paths only; bad ids give path erro
     assert.equal(paths.pack('probe', 'story'), '/3d/aura-saga/v1/probe/story.json?v=dev');
     assert.equal(paths.pack('probe', 'story.json'), paths.pack('probe', 'story'));
     assert.equal(paths.uiTable('de'), '/lang/aura-saga/de.json?v=dev');
-    assert.equal(paths.storyTable('probe', 'de'), '/lang/aura-saga/probe/de.json?v=dev');
+    assert.equal(paths.storyTable('probe', 'de'), '/3d/aura-saga/v1/probe/text/de.json?v=dev');
     assert.equal(paths.art('probe', 'cover'), '/3d/aura-saga/v1/probe/art/cover.webp?v=dev');
     assert.equal(paths.art('probe', 'sheet_1.webp'), '/3d/aura-saga/v1/probe/art/sheet_1.webp?v=dev');
     assert.equal(paths.art('probe', 'atlas'), '/3d/aura-saga/v1/probe/art/atlas.json?v=dev');
```

```diff
diff --git a/scripts/test-aura-saga-flow.mjs b/scripts/test-aura-saga-flow.mjs
--- a/scripts/test-aura-saga-flow.mjs
+++ b/scripts/test-aura-saga-flow.mjs
@@ -9,7 +9,7 @@ const PREFIX = 'aurago.desktop.aura-saga.';
 const plain = (v) => JSON.parse(JSON.stringify(v));
 const EN = readJson('ui/lang/aura-saga/en.json');
 const DE = readJson('ui/lang/aura-saga/de.json');
-const TABLE = readJson('ui/lang/aura-saga/probe/de.json');
+const TABLE = readJson('ui/3d/aura-saga/v1/probe/text/de.json');
 const SHELF = readJson('ui/3d/aura-saga/v1/shelf.json');
 const FILES = readPackFiles(DIR);
 
@@ -19,7 +19,7 @@ function setup(opts) {
     Object.keys(FILES).forEach((name) => { if (name !== 'ai') env.json('/3d/aura-saga/v1/probe/' + name + '.json', FILES[name]); });
     env.json('/lang/aura-saga/en.json', EN);
     env.json('/lang/aura-saga/de.json', DE);
-    env.json('/lang/aura-saga/probe/de.json', TABLE);
+    env.json('/3d/aura-saga/v1/probe/text/de.json', TABLE);
     const host = env.mount();
     env.shell.setWindowBeforeClose = () => {};
     return { env, host, app: env.sandbox.AuraSagaApp, SG: env.SG };
```

```diff
diff --git a/scripts/test-aura-saga-i18n.mjs b/scripts/test-aura-saga-i18n.mjs
--- a/scripts/test-aura-saga-i18n.mjs
+++ b/scripts/test-aura-saga-i18n.mjs
@@ -67,7 +67,7 @@ await check('lex keys complete, mode valid', () => {
 
 function tmpRoot(locales) {
     const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-saga-i18n-'));
-    for (const sub of ['assets/aura-saga/i18n', 'assets/aura-saga/lexicon', 'ui/lang/aura-saga/probe']) fs.mkdirSync(path.join(root, sub), { recursive: true });
+    for (const sub of ['assets/aura-saga/i18n', 'assets/aura-saga/lexicon', 'ui/lang/aura-saga']) fs.mkdirSync(path.join(root, sub), { recursive: true });
     for (const l of locales) {
         fs.copyFileSync(path.join(ROOT_DIR, 'assets/aura-saga/i18n/en.json'), path.join(root, 'assets/aura-saga/i18n', l + '.json'));
         fs.copyFileSync(path.join(ROOT_DIR, 'assets/aura-saga/lexicon/en.json'), path.join(root, 'assets/aura-saga/lexicon', l + '.json'));
@@ -103,7 +103,7 @@ await check('generated files equal --check output, each under 64 KB', () => {
         let r = runGenerator(['--root', few]);
         assert.equal(r.status, 0, r.stdout + r.stderr);
         assert.match(r.stdout, /2 of 16 locales present/);
-        assert.deepEqual(fs.readdirSync(path.join(few, 'ui/lang/aura-saga')), ['probe']);
+        assert.deepEqual(fs.readdirSync(path.join(few, 'ui/lang/aura-saga')), []);
         assert.equal(runGenerator(['--root', few, '--check']).status, 0);
         fs.writeFileSync(path.join(few, 'ui/lang/aura-saga/de.json'), '{}\n');
         assert.equal(runGenerator(['--root', few, '--check']).status, 1);
```

```diff
diff --git a/scripts/test-aura-saga-lint.mjs b/scripts/test-aura-saga-lint.mjs
--- a/scripts/test-aura-saga-lint.mjs
+++ b/scripts/test-aura-saga-lint.mjs
@@ -7,7 +7,7 @@ import { check, summary, readPackFiles, readTable, ROOT_DIR } from './aura-saga-
 import { lintFiles, lintStory, optionValue } from './aura-saga-lint.mjs';
 
 const BASE_FILES = readPackFiles('ui/3d/aura-saga/v1/probe');
-const BASE_TABLE = readTable('ui/lang/aura-saga/probe/de.json');
+const BASE_TABLE = readTable('ui/3d/aura-saga/v1/probe/text/de.json');
 const START = BASE_FILES.story.start.place;
 const PREFIX = `saga.${BASE_FILES.story.id}.`;
 const DESC = `${PREFIX}place.${START}.desc`;
@@ -148,7 +148,7 @@ await check('a broken table file is a clean lint error', () => {
     try {
         fs.cpSync(path.join(ROOT_DIR, 'ui', '3d', 'aura-saga', 'v1', 'probe'),
             path.join(root, 'ui', '3d', 'aura-saga', 'v1', 'probe'), { recursive: true });
-        const tableDir = path.join(root, 'ui', 'lang', 'aura-saga', 'probe');
+        const tableDir = path.join(root, 'ui', '3d', 'aura-saga', 'v1', 'probe', 'text');
         fs.mkdirSync(tableDir, { recursive: true });
         fs.writeFileSync(path.join(tableDir, 'de.json'), '{ broken');
         const result = lintStory('probe', { root });
```

```diff
diff --git a/scripts/test-aura-saga-new.mjs b/scripts/test-aura-saga-new.mjs
--- a/scripts/test-aura-saga-new.mjs
+++ b/scripts/test-aura-saga-new.mjs
@@ -55,12 +55,13 @@ await check('a reserved Windows file name is refused as an id', () => {
     assert.throws(() => scaffoldStory('con', { root: TMP }), /reserved file name on Windows/);
 });
 
-await check('an existing table file stops the scaffold and leaves no pack behind', () => {
-    const table = path.join(TMP, 'ui/lang/aura-saga/fremd/de.json');
+await check('an existing table file (inside the pack folder) stops the scaffold and creates no sources', () => {
+    const table = path.join(TMP, 'ui/3d/aura-saga/v1/fremd/text/de.json');
     fs.mkdirSync(path.dirname(table), { recursive: true });
     fs.writeFileSync(table, '{}\n');
     assert.throws(() => scaffoldStory('fremd', { root: TMP }), /already exists/);
-    assert.equal(fs.existsSync(path.join(TMP, 'ui/3d/aura-saga/v1/fremd')), false);
+    assert.deepEqual(fs.readdirSync(path.join(TMP, 'ui/3d/aura-saga/v1/fremd')), ['text']);
+    assert.equal(fs.existsSync(path.join(TMP, 'assets/aura-saga/stories/fremd')), false);
 });
 
 fs.rmSync(TMP, { recursive: true, force: true });
```

```diff
diff --git a/scripts/test-aura-saga-probe.mjs b/scripts/test-aura-saga-probe.mjs
--- a/scripts/test-aura-saga-probe.mjs
+++ b/scripts/test-aura-saga-probe.mjs
@@ -7,7 +7,7 @@ import { compileStory, checkOutput } from './aura-saga-text.mjs';
 const SG = loadCore(['core', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands', 'engine', 'triggers',
     'lexicon', 'parser', 'director']);
 const SEED = 'probe-walkthrough';
-const table = readTable('ui/lang/aura-saga/probe/de.json');
+const table = readTable('ui/3d/aura-saga/v1/probe/text/de.json');
 // SG.text and SG.commands.names take a list of flat tables (plan section 2.9).
 const tables = [table];
 const plain = (value) => JSON.parse(JSON.stringify(value === undefined ? null : value));
```

```diff
diff --git a/scripts/test-aura-saga-scene.mjs b/scripts/test-aura-saga-scene.mjs
--- a/scripts/test-aura-saga-scene.mjs
+++ b/scripts/test-aura-saga-scene.mjs
@@ -16,7 +16,7 @@ function build(edit) {
 }
 
 const pack = build();
-const table = readTable('ui/lang/aura-saga/probe/de.json');
+const table = readTable('ui/3d/aura-saga/v1/probe/text/de.json');
 const lang = { locale: 'de', ui: {}, tables: [table], lex: SG.lexicon.build('de', readJson('assets/aura-saga/lexicon/de.json')) };
 const start = SG.engine.start(pack, 'seed');
 const at = (place, patch) => Object.assign({}, plain(start.state), { place }, patch || {});
```

```diff
diff --git a/scripts/test-aura-saga-sim.mjs b/scripts/test-aura-saga-sim.mjs
--- a/scripts/test-aura-saga-sim.mjs
+++ b/scripts/test-aura-saga-sim.mjs
@@ -5,7 +5,7 @@ import { check, summary, readPackFiles, readTable, ROOT_DIR } from './aura-saga-
 import { reportLines, simulateFiles, simulateStory } from './aura-saga-sim.mjs';
 
 const FILES = readPackFiles('ui/3d/aura-saga/v1/probe');
-const TABLE = readTable('ui/lang/aura-saga/probe/de.json');
+const TABLE = readTable('ui/3d/aura-saga/v1/probe/text/de.json');
 const clone = (v) => JSON.parse(JSON.stringify(v));
 let probe = null;
 
```

```diff
diff --git a/scripts/test-aura-saga-store.mjs b/scripts/test-aura-saga-store.mjs
--- a/scripts/test-aura-saga-store.mjs
+++ b/scripts/test-aura-saga-store.mjs
@@ -21,7 +21,7 @@ function serveTables(env, locales) {
         out[l] = mergedTable(ROOT_DIR, l);
         env.json('/lang/aura-saga/' + l + '.json', out[l]);
     }
-    env.json('/lang/aura-saga/probe/de.json', readTable('ui/lang/aura-saga/probe/de.json'));
+    env.json('/3d/aura-saga/v1/probe/text/de.json', readTable('ui/3d/aura-saga/v1/probe/text/de.json'));
     return out;
 }
 
@@ -61,7 +61,7 @@ await check('story locale loads its own ui table; falls back to source locale',
     assert.equal(story.ok, true);
     assert.deepEqual(plain(story.ui), tables.de);
     assert.equal(story.tables.length, 1);
-    assert.equal(story.tables[0]['saga.probe.title'], readTable('ui/lang/aura-saga/probe/de.json')['saga.probe.title']);
+    assert.equal(story.tables[0]['saga.probe.title'], readTable('ui/3d/aura-saga/v1/probe/text/de.json')['saga.probe.title']);
     const key = Object.keys(tables.de).find((k) => k.indexOf('saga.ui.') === 0 && !tables.de[k].includes('{') && tables.de[k] !== tables.en[k]);
     const lang = i.lang(story.locale, story.ui, story.tables);
     assert.equal(lang.locale, 'de');
```

```diff
diff --git a/ui/desktop_aura_saga_browser_test.go b/ui/desktop_aura_saga_browser_test.go
--- a/ui/desktop_aura_saga_browser_test.go
+++ b/ui/desktop_aura_saga_browser_test.go
@@ -619,12 +619,12 @@ type auraSagaProbeText struct {
 func loadAuraSagaProbeText(t *testing.T) auraSagaProbeText {
 	t.Helper()
 	var table map[string]string
-	if err := json.Unmarshal([]byte(auraSagaRegRead(t, "lang/aura-saga/probe/de.json")), &table); err != nil {
-		t.Fatalf("parse lang/aura-saga/probe/de.json: %v", err)
+	if err := json.Unmarshal([]byte(auraSagaRegRead(t, "3d/aura-saga/v1/probe/text/de.json")), &table); err != nil {
+		t.Fatalf("parse 3d/aura-saga/v1/probe/text/de.json: %v", err)
 	}
 	text := table["saga.probe.thing.fluss.look.default"]
 	if text == "" {
-		t.Fatal("lang/aura-saga/probe/de.json has no saga.probe.thing.fluss.look.default")
+		t.Fatal("3d/aura-saga/v1/probe/text/de.json has no saga.probe.thing.fluss.look.default")
 	}
 	return auraSagaProbeText{riverStart: strings.Join(strings.Fields(text)[:3], " ")}
 }
```

```diff
diff --git a/ui/desktop_aura_saga_data_test.go b/ui/desktop_aura_saga_data_test.go
--- a/ui/desktop_aura_saga_data_test.go
+++ b/ui/desktop_aura_saga_data_test.go
@@ -168,3 +168,94 @@ func TestAuraSagaUiLocales(t *testing.T) {
 		}
 	}
 }
+
+const auraSagaDataStoryTextCap = 512 << 10
+
+// TestAuraSagaStoryText guards the compiled story text next to each pack: 3d/aura-saga/v1/<story>/text/<locale>.json.
+// The tables must not live under lang/, because the server merges every JSON there into the global i18n table.
+func TestAuraSagaStoryText(t *testing.T) {
+	const packRoot = "3d/aura-saga/v1"
+	stories, err := os.ReadDir(packRoot)
+	if err != nil {
+		t.Fatalf("read %s: %v", packRoot, err)
+	}
+	checked := 0
+	for _, st := range stories {
+		if !st.IsDir() {
+			continue
+		}
+		story := st.Name()
+		if _, err := os.Stat(filepath.Join(packRoot, story, "story.json")); err != nil {
+			continue // a folder without a pack (only art or audio so far) has no text yet
+		}
+		dir := filepath.Join(packRoot, story, "text")
+		entries, err := os.ReadDir(dir)
+		if err != nil {
+			t.Errorf("read %s: %v", dir, err)
+			continue
+		}
+		checked++
+		var names []string
+		for _, e := range entries {
+			names = append(names, e.Name())
+		}
+		var want []string
+		for _, l := range auraSagaDataLocales {
+			want = append(want, l+".json")
+		}
+		sort.Strings(names)
+		if !(len(names) == 1 && names[0] == "de.json") && strings.Join(names, ",") != strings.Join(want, ",") {
+			t.Errorf("%s must hold de.json alone or all 16 locales, found %v", dir, names)
+			continue
+		}
+		prefix := "saga." + story + "."
+		var first map[string]string
+		for _, name := range names {
+			file := filepath.Join(dir, name)
+			raw, err := os.ReadFile(file)
+			if err != nil {
+				t.Errorf("read %s: %v", file, err)
+				continue
+			}
+			if len(raw) > auraSagaDataStoryTextCap {
+				t.Errorf("%s is %d bytes, over the cap of %d", file, len(raw), auraSagaDataStoryTextCap)
+			}
+			var table map[string]string
+			if err := json.Unmarshal(raw, &table); err != nil {
+				t.Errorf("%s is not a flat JSON object of strings: %v", file, err)
+				continue
+			}
+			for key := range table {
+				if !strings.HasPrefix(key, prefix) {
+					t.Errorf("%s: key %s does not start with %s", file, key, prefix)
+				}
+			}
+			if first == nil {
+				first = table
+				continue
+			}
+			for key := range first {
+				if _, ok := table[key]; !ok {
+					t.Errorf("%s lacks key %s that %s has", file, key, names[0])
+				}
+			}
+			for key := range table {
+				if _, ok := first[key]; !ok {
+					t.Errorf("%s has key %s that %s lacks", file, key, names[0])
+				}
+			}
+		}
+	}
+	if checked == 0 {
+		t.Error("no story folder with a text/ folder found")
+	}
+	langs, err := os.ReadDir(auraSagaDataLocaleDir)
+	if err != nil {
+		t.Fatalf("read %s: %v", auraSagaDataLocaleDir, err)
+	}
+	for _, e := range langs {
+		if e.IsDir() {
+			t.Errorf("%s/%s: story text belongs in %s/<story>/text/, not under lang/", auraSagaDataLocaleDir, e.Name(), packRoot)
+		}
+	}
+}
```

```diff
diff --git a/ui/desktop_aura_saga_test.go b/ui/desktop_aura_saga_test.go
--- a/ui/desktop_aura_saga_test.go
+++ b/ui/desktop_aura_saga_test.go
@@ -17,7 +17,7 @@ import (
 
 const (
 	auraSagaModuleDir     = "js/desktop/apps/aura-saga"
-	auraSagaProbeLangDir  = "lang/aura-saga/probe"
+	auraSagaProbeLangDir  = "3d/aura-saga/v1/probe/text"
 	auraSagaCoreLineLimit = 700
 	auraSagaLoaderLine    = "})(typeof window !== 'undefined' ? window : globalThis);"
 )
```

```diff
diff --git a/internal/aurasaga/story_test.go b/internal/aurasaga/story_test.go
--- a/internal/aurasaga/story_test.go
+++ b/internal/aurasaga/story_test.go
@@ -100,9 +100,9 @@ func TestLoaderCaps(t *testing.T) {
 
 func TestTextFallsBackKeyByKey(t *testing.T) {
 	fsys := fstest.MapFS{
-		"3d/aura-saga/v1/p/story.json": {Data: []byte(`{"id":"p","sourceLocale":"de"}`)},
-		"lang/aura-saga/p/de.json":     {Data: []byte(`{"a":"de-a","b":"de-b"}`)},
-		"lang/aura-saga/p/en.json":     {Data: []byte(`{"a":"en-a","c":7}`)},
+		"3d/aura-saga/v1/p/story.json":   {Data: []byte(`{"id":"p","sourceLocale":"de"}`)},
+		"3d/aura-saga/v1/p/text/de.json": {Data: []byte(`{"a":"de-a","b":"de-b"}`)},
+		"3d/aura-saga/v1/p/text/en.json": {Data: []byte(`{"a":"en-a","c":7}`)},
 	}
 	l := NewLoader(fsys)
 	en, err := l.Text("p", "en")
```

```diff
diff --git a/internal/aurasaga/text_test.go b/internal/aurasaga/text_test.go
--- a/internal/aurasaga/text_test.go
+++ b/internal/aurasaga/text_test.go
@@ -9,7 +9,7 @@ import (
 func TestResolveTextMarkers(t *testing.T) {
 	fsys := fstest.MapFS{
 		"3d/aura-saga/v1/p/story.json": {Data: []byte(`{"id":"p","sourceLocale":"de","meters":{"tide":{}},"sets":{"words":["wasser","licht"]},"records":{"fahrt":["wahr","schonend"]}}`)},
-		"lang/aura-saga/p/de.json": {Data: []byte(`{
+		"3d/aura-saga/v1/p/text/de.json": {Data: []byte(`{
 "saga.p.a": "Pegel {meter:tide}, Eintrag: {record:fahrt}. Ort {name:place.steg}, {name:place.leer}. Zeichen [[word:words.wasser]] und [[word:words.licht]].",
 "saga.p.b": "Zu  viel {meter:ghost}  Platz {meter:tide}",
 "saga.p.record.fahrt.wahr": "Es ist wahr.",
```

- [ ] **Step 2: Run the checks and see them fail**

The probe's table is still at the old place, the tool still writes there, and the server still reads from there.

Run: `node scripts/test-aura-saga-compile.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL compile: the check sees a missing, a current and a stale file`

Run: `node scripts/test-aura-saga-probe.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL probe: start puts the player on the landing with the prologue`

Run: `node scripts/test-aura-saga-lint.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL a removed text key is an error`

Run: `go test ./internal/aurasaga -count=1`

Expected: FAIL (exit code not 0). The output contains a line like: `--- FAIL: TestTextFallsBackKeyByKey (0.00s)`

- [ ] **Step 3: Check the blast radius before you edit**

The root `CLAUDE.md` asks for a GitNexus impact check before an existing function is edited. Measured for this plan (index at `931b0315a`; none of the commits after it touches AuraSaga):

| Symbol | Risk | Real callers | What this task does to it |
|---|---|---|---|
| `internal/aurasaga/story.go` `Loader.Text` | LOW (6) | the narrate and ai handlers | Only the path and the byte cap change. |
| `net.js` `storyTable` | UNKNOWN; text search: `i18n.js` (`loadStory`) and `test-aura-saga-dom.mjs` | the story table of the client | The path changes; `uiTable` and `LANG_BASE` stay. |
| `aura-saga-test-kit.mjs` `readTable` | MEDIUM (6) | the suites lint, probe, scene, sim, store (`serveTables`) | It throws on a missing file instead of returning `{}`. Every caller passes the new path in this task. |

Nothing here is CRITICAL. Run the check again before you edit (`impact` with `target` set to the symbol and `direction: "upstream"`). If a result is now higher than the table says, stop and report it before you change anything. An UNKNOWN result is not an all-clear: repeat the text search.

- [ ] **Step 4: Move the probe's table**

Run: `mkdir -p ui/3d/aura-saga/v1/probe/text && git mv ui/lang/aura-saga/probe/de.json ui/3d/aura-saga/v1/probe/text/de.json && (rmdir ui/lang/aura-saga/probe 2>/dev/null || true)`

Expected: exit code 0. The content stays byte for byte the same; only the place changes.

- [ ] **Step 5: Move the code that reads and writes the table**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

The compiler writes `ui/3d/aura-saga/v1/<story>/text/<sourceLocale>.json` and refuses a table over 512 KiB; the client's `storyTable` and the server's `Loader.Text` read the same path (the server's cap goes from 1 MiB to 512 KiB, the client gets a separate `MAX_STORY_TABLE_CHARS` of 524288 next to the UI cap); the linter and the scaffold use the new path; the test kit's `readTable` throws on a missing file.

```diff
diff --git a/scripts/aura-saga-test-kit.mjs b/scripts/aura-saga-test-kit.mjs
--- a/scripts/aura-saga-test-kit.mjs
+++ b/scripts/aura-saga-test-kit.mjs
@@ -194,7 +194,7 @@ export function readPackFiles(relDir) {
 }
 
 export function readTable(relPath) {
-    if (!fs.existsSync(path.join(ROOT_DIR, relPath))) return {};
+    if (!fs.existsSync(path.join(ROOT_DIR, relPath))) throw new Error('readTable: ' + relPath + ' is missing');
     return readJson(relPath);
 }
 
@@ -208,5 +208,5 @@ export function probeLang(SG) {
     const uiRel = 'assets/aura-saga/i18n/de.json';
     if (!fs.existsSync(path.join(ROOT_DIR, uiRel))) throw new Error('probeLang: ' + uiRel + ' is missing (written by Part A)');
     const ui = Object.assign({}, readJson(uiRel), readJson('assets/aura-saga/lexicon/de.json'));
-    return SG.words.lang('de', ui, [readJson('ui/lang/aura-saga/probe/de.json')]);
+    return SG.words.lang('de', ui, [readJson('ui/3d/aura-saga/v1/probe/text/de.json')]);
 }
```

```diff
diff --git a/scripts/aura-saga-text.mjs b/scripts/aura-saga-text.mjs
--- a/scripts/aura-saga-text.mjs
+++ b/scripts/aura-saga-text.mjs
@@ -1,7 +1,7 @@
 // AuraSaga text compiler: Markdown story sources -> flat locale JSON.
 // Usage: node scripts/aura-saga-text.mjs <story> [--locale <code>] [--check] [--root <dir>]
 // Reads every *.md under <root>/assets/aura-saga/stories/<story>/text/<locale>/ in file-name order and writes
-// <root>/ui/lang/aura-saga/<story>/<locale>.json: keys saga.<story>.<key>, sorted, 2-space JSON, LF, final newline.
+// <root>/ui/3d/aura-saga/v1/<story>/text/<locale>.json (at most 512 KiB): keys saga.<story>.<key>, sorted, 2-space JSON, LF, final newline.
 // The default locale is the story's sourceLocale from <root>/ui/3d/aura-saga/v1/<story>/story.json.
 // --check writes nothing and exits 1 when the file on disk is missing or differs.
 import fs from 'node:fs';
@@ -11,7 +11,8 @@ import { fileURLToPath } from 'node:url';
 export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
 export const KEY_RE = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;
 
-const STORY_RE = /^[a-z][a-z0-9_]{0,39}$/;
+export const MAX_TABLE_BYTES = 524288;
+const STORY_RE =/^[a-z][a-z0-9_]{0,39}$/;
 const LOCALE_RE = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/;
 // A Markdown ATX heading: one to six '#', then whitespace and the title, or nothing.
 const HEADING_RE = /^(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
@@ -128,7 +129,7 @@ export function compileStory(storyId, locale, rootDir = ROOT_DIR) {
         result.errors.push(`invalid locale "${result.locale}"`);
         return result;
     }
-    result.outPath = path.join(root, 'ui', 'lang', 'aura-saga', storyId, result.locale + '.json');
+    result.outPath = path.join(root, 'ui', '3d', 'aura-saga', 'v1', storyId, 'text', result.locale + '.json');
     const srcDir = path.join(root, 'assets', 'aura-saga', 'stories', storyId, 'text', result.locale);
     let names;
     try {
@@ -159,6 +160,10 @@ export function compileStory(storyId, locale, rootDir = ROOT_DIR) {
         }
     }
     for (const key of Object.keys(flat).sort()) result.table[key] = flat[key];
+    const size = Buffer.byteLength(formatTable(result.table), 'utf8');
+    if (size > MAX_TABLE_BYTES) {
+        result.errors.push(`story ${storyId}, locale ${result.locale}: the table is ${size} bytes, over the cap of ${MAX_TABLE_BYTES} bytes (512 KiB)`);
+    }
     return result;
 }
 
```

```diff
diff --git a/scripts/aura-saga-lint.mjs b/scripts/aura-saga-lint.mjs
--- a/scripts/aura-saga-lint.mjs
+++ b/scripts/aura-saga-lint.mjs
@@ -84,7 +84,7 @@ export function readStoryFiles(storyId, root = ROOT_DIR) {
 }
 
 export function readStoryTable(storyId, locale = 'de', root = ROOT_DIR) {
-    const file = path.join(root, 'ui', 'lang', 'aura-saga', storyId, `${locale}.json`);
+    const file = path.join(root, 'ui', '3d', 'aura-saga', 'v1', storyId, 'text', `${locale}.json`);
     return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
 }
 
@@ -545,7 +545,7 @@ export function lintStory(storyId, { locale = 'de', root = ROOT_DIR } = {}) {
     } catch (err) {
         return { errors: [`story: ${err.message}`], warnings: [] };
     }
-    const tableFile = path.join(root, 'ui', 'lang', 'aura-saga', storyId, `${locale}.json`);
+    const tableFile = path.join(root, 'ui', '3d', 'aura-saga', 'v1', storyId, 'text', `${locale}.json`);
     const tablePath = path.relative(root, tableFile).split(path.sep).join('/');
     let table;
     try {
```

```diff
diff --git a/scripts/aura-saga-new.mjs b/scripts/aura-saga-new.mjs
--- a/scripts/aura-saga-new.mjs
+++ b/scripts/aura-saga-new.mjs
@@ -92,7 +92,7 @@ export function scaffoldStory(id, { root = ROOT_DIR, title = DEFAULT_TITLE } = {
     const rootDir = path.resolve(root);
     const packDir = path.join(rootDir, 'ui', '3d', 'aura-saga', 'v1', storyId);
     const sourceDir = path.join(rootDir, 'assets', 'aura-saga', 'stories', storyId);
-    const tableFile = path.join(rootDir, 'ui', 'lang', 'aura-saga', storyId, 'de.json');
+    const tableFile = path.join(rootDir, 'ui', '3d', 'aura-saga', 'v1', storyId, 'text', 'de.json');
     for (const target of [packDir, sourceDir, tableFile]) {
         if (fs.existsSync(target)) throw new Error(`story ${storyId} already exists: ${rel(rootDir, target)}`);
     }
@@ -118,11 +118,9 @@ export function scaffoldStory(id, { root = ROOT_DIR, title = DEFAULT_TITLE } = {
         fs.mkdirSync(path.dirname(tableFile), { recursive: true });
         fs.writeFileSync(tableFile, `${JSON.stringify(compiled.table, null, 2)}\n`);
     } catch (err) {
-        // The checks above guarantee that this call created all three: remove them again.
+        // The checks above guarantee that this call created both folders (the table lives inside the pack): remove them again.
         fs.rmSync(packDir, { recursive: true, force: true });
         fs.rmSync(sourceDir, { recursive: true, force: true });
-        fs.rmSync(tableFile, { force: true });
-        try { fs.rmdirSync(path.dirname(tableFile)); } catch (ignored) { /* not empty or already gone */ }
         throw err;
     }
     return { id: storyId, packDir, textFile, tableFile };
```

```diff
diff --git a/internal/aurasaga/story.go b/internal/aurasaga/story.go
--- a/internal/aurasaga/story.go
+++ b/internal/aurasaga/story.go
@@ -13,7 +13,7 @@ import (
 
 const (
 	storyMaxPackBytes  = 512 << 10
-	storyMaxTableBytes = 1 << 20
+	storyMaxTableBytes = 512 << 10
 	loaderMaxStories   = 16
 	loaderMaxTables    = 8
 )
@@ -212,7 +212,7 @@ func (l *Loader) Text(id, locale string) (*Table, error) {
 		return t, nil
 	}
 	read := func(loc string) (map[string]string, error) {
-		data, err := readCapped(l.ui, "lang/aura-saga/"+id+"/"+loc+".json", storyMaxTableBytes)
+		data, err := readCapped(l.ui, "3d/aura-saga/v1/"+id+"/text/"+loc+".json", storyMaxTableBytes)
 		if err != nil {
 			return nil, err
 		}
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/i18n.js b/ui/js/desktop/apps/aura-saga/i18n.js
--- a/ui/js/desktop/apps/aura-saga/i18n.js
+++ b/ui/js/desktop/apps/aura-saga/i18n.js
@@ -7,6 +7,7 @@
     const FALLBACK = 'en';
     const UI_PREFIX = 'saga.ui.';
     const MAX_TABLE_CHARS = 262144;
+    const MAX_STORY_TABLE_CHARS = 524288;
 
     // Loaded UI tables by locale: a table is requested once per page.
     const tables = Object.create(null);
@@ -95,7 +96,7 @@
     }
 
     function fetchStoryTable(storyId, locale, signal) {
-        return SG.net.json(SG.net.paths.storyTable(storyId, locale), { signal: signal, maxChars: MAX_TABLE_CHARS }).then(function (res) {
+        return SG.net.json(SG.net.paths.storyTable(storyId, locale), { signal: signal, maxChars: MAX_STORY_TABLE_CHARS }).then(function (res) {
             const table = res.ok ? cleanTable(res.value) : null;
             return table ? { ok: true, table: table } : { ok: false, table: null, error: res.ok ? 'json' : res.error };
         });
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/net.js b/ui/js/desktop/apps/aura-saga/net.js
--- a/ui/js/desktop/apps/aura-saga/net.js
+++ b/ui/js/desktop/apps/aura-saga/net.js
@@ -91,7 +91,7 @@
         },
         storyTable: function (story, code) {
             const l = locale(code);
-            return isStoryId(story) && l ? url(LANG_BASE + story + '/' + l + '.json') : '';
+            return isStoryId(story) && l ? url(BASE + story + '/text/' + l + '.json') : '';
         },
         art: function (story, file) {
             const f = artFile(file);
```

- [ ] **Step 6: Correct the guides**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

Only the text path changes in the root `AGENTS.md`; the guide of the app gets the new path in its file structure and its compile rules.

```diff
diff --git a/AGENTS.md b/AGENTS.md
--- a/AGENTS.md
+++ b/AGENTS.md
@@ -220,7 +220,7 @@ $AURAGO_MASTER_KEY = ($bytes | ForEach-Object { $_.ToString("x2") }) -join ""
 | AuraPinball | `assets/pinball/AGENTS.md`, `ui/js/desktop/apps/pinball/AGENTS.md`, `ui/3d/pinball/AGENTS.md` | Four original tables with painted art, printed plastics and GLB toys, built procedurally in three.js, a deterministic 480 Hz 2.5D physics engine, insert lamps, 192×48 DMD, synthesized audio, local hotseat/training, desktop integration and reproducible payloads; operator guide `documentation/pinball.md`. |
 | Aura Drift assets | `assets/aura-drift/AGENTS.md` | Deterministic Blender model kit (20 GLBs in `ui/3d/aura-drift/v1`), own-synthesis audio generator and CC0 override hook. |
 | StarTrader assets | `assets/startrader/AGENTS.md` | Ship/station/prop model pipeline (painted sheets, VARCO outputs, Blender, pack and manifest), generated image sheets and atlas, locale fragment sources; the repeatable and non-repeatable steps. |
-| AuraSaga | `assets/aura-saga/AGENTS.md`, `ui/js/desktop/apps/aura-saga/AGENTS.md` | Text-adventure engine (DOM-free core modules in `assets/aura-saga/modules.json` order) and story packs (nine JSON files in `ui/3d/aura-saga/v1/<story>/`, German Markdown sources compiled to `ui/lang/aura-saga/<story>/<locale>.json`); test story `probe`. Verify `node scripts/test-aura-saga-*.mjs` and `go test ./ui -run "(?i)(AuraSaga)"`. |
+| AuraSaga | `assets/aura-saga/AGENTS.md`, `ui/js/desktop/apps/aura-saga/AGENTS.md` | Text-adventure engine (DOM-free core modules in `assets/aura-saga/modules.json` order) and story packs (nine JSON files in `ui/3d/aura-saga/v1/<story>/`, German Markdown sources compiled to `ui/3d/aura-saga/v1/<story>/text/<locale>.json`); test story `probe`. Verify `node scripts/test-aura-saga-*.mjs` and `go test ./ui -run "(?i)(AuraSaga)"`. |
 | Tiefsee screensaver | `assets/screensaver-abyss/AGENTS.md` | Creature generator, deterministic exports, asset checks. |
 | System World assets | `assets/system-world/AGENTS.md` | Blender city authoring/original sources/reproducible compact exports; hash-pinned BSD-3-Clause companion and its compact meshopt derivative. |
 | Memory repair CLI | `cmd/memory-repair/AGENTS.md` | Offline analysis duplicate merging, previews/evidence/backups, resumable reference/vector cleanup. |
```

```diff
diff --git a/assets/aura-saga/AGENTS.md b/assets/aura-saga/AGENTS.md
--- a/assets/aura-saga/AGENTS.md
+++ b/assets/aura-saga/AGENTS.md
@@ -10,7 +10,7 @@ worked example. Read its files alongside this guide.
 
 - This guide owns `assets/aura-saga/`: the module list, lexicon sources, parser golden phrases and story sources. It
   also owns the authoring rules for the shipped packs in `ui/3d/aura-saga/v1/<story>/` and the generated story
-  locale files in `ui/lang/aura-saga/<story>/`.
+  locale files in `ui/3d/aura-saga/v1/<story>/text/` (not under `ui/lang/`: the server merges every JSON there into the global i18n table).
 - Engine module rules belong to `ui/js/desktop/apps/aura-saga/AGENTS.md`. The binding contract for every shape below
   is section 2 of `docs/superpowers/plans/2026-12-04-aura-saga-p1-core-engine.md`; this guide summarises it for
   authors and wins nothing over it. Story outlines live in
@@ -24,7 +24,7 @@ worked example. Read its files alongside this guide.
 | --- | --- |
 | `ui/3d/aura-saga/v1/<story>/*.json` | The nine pack files (shipped) |
 | `assets/aura-saga/stories/<story>/text/de/*.md` | German source text (not shipped) |
-| `ui/lang/aura-saga/<story>/<locale>.json` | Compiled text, generated; never edit by hand |
+| `ui/3d/aura-saga/v1/<story>/text/<locale>.json` | Compiled text, generated; never edit by hand |
 | `ui/3d/aura-saga/v1/shelf.json` | The shelf: one entry per story (shipped, written by hand) |
 | `assets/aura-saga/modules.json` | Engine load order (not story data) |
 | `assets/aura-saga/lexicon/<locale>.json`, `parser-golden/<locale>.json` | Parser word lists and golden phrases |
@@ -222,7 +222,7 @@ Ein zweiter Absatz.
 
 ### Tools
 
-- Compile: `node scripts/aura-saga-text.mjs <story>` writes `ui/lang/aura-saga/<story>/<sourceLocale>.json`.
+- Compile: `node scripts/aura-saga-text.mjs <story>` writes `ui/3d/aura-saga/v1/<story>/text/<sourceLocale>.json` (at most 512 KiB).
   `--locale <code>` picks another source folder, `--check` writes nothing and exits 1 if the file is missing or
   stale, and `--root <dir>` uses another root.
 - Lint: `node scripts/aura-saga-lint.mjs <story>`. It checks the schema, references, text keys, markers, fallbacks,
@@ -331,7 +331,7 @@ costs the effect, not the game: run the linter.
 - A new interface key therefore needs 16 translations, and a new language word list needs a golden-phrase file
   (`parser-golden/<locale>.json`, written with names in that language) so the parser tests cover it.
 - The story's own text follows the same rule in its folder: sources in German Markdown, compiled by
-  `aura-saga-text.mjs` into `ui/lang/aura-saga/<story>/<locale>.json`. A story folder holds only `de.json` until every
+  `aura-saga-text.mjs` into `ui/3d/aura-saga/v1/<story>/text/<locale>.json`. A `text/` folder holds only `de.json` until every
   translation exists; the app then plays the story in its source locale and keeps the chrome in the interface language.
 
 ## Work Guidance
```

- [ ] **Step 7: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 373 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

Run: `go test ./internal/aurasaga -count=1`

Expected: exit code 0. The output is one line that starts with `ok` and names `aurago/internal/aurasaga`.

Run: `node scripts/aura-saga-text.mjs probe --check`

Expected: exit code 0. The probe's compiled table is current.

- [ ] **Step 8: Commit**

Run the graph checks of section 0 first (`impact` before an existing function is edited, `detect_changes` with `scope: "all"` before this commit). `git diff --cached --name-only` must list only files of this task.

```bash
git add scripts/test-aura-saga-ai.mjs scripts/test-aura-saga-assets.mjs scripts/test-aura-saga-compile.mjs scripts/test-aura-saga-dom.mjs scripts/test-aura-saga-flow.mjs scripts/test-aura-saga-i18n.mjs scripts/test-aura-saga-lint.mjs scripts/test-aura-saga-new.mjs scripts/test-aura-saga-probe.mjs scripts/test-aura-saga-scene.mjs scripts/test-aura-saga-sim.mjs scripts/test-aura-saga-store.mjs ui/desktop_aura_saga_browser_test.go ui/desktop_aura_saga_data_test.go ui/desktop_aura_saga_test.go internal/aurasaga/story_test.go internal/aurasaga/text_test.go scripts/aura-saga-test-kit.mjs scripts/aura-saga-text.mjs scripts/aura-saga-lint.mjs scripts/aura-saga-new.mjs internal/aurasaga/story.go ui/js/desktop/apps/aura-saga/i18n.js ui/js/desktop/apps/aura-saga/net.js AGENTS.md assets/aura-saga/AGENTS.md ui/3d/aura-saga/v1/probe/text/de.json
git diff --cached --name-only
git commit -m "feat(aura-saga): story text next to the pack (P5 part A)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-aura-saga-ai.mjs scripts/test-aura-saga-assets.mjs scripts/test-aura-saga-compile.mjs scripts/test-aura-saga-dom.mjs scripts/test-aura-saga-flow.mjs scripts/test-aura-saga-i18n.mjs scripts/test-aura-saga-lint.mjs scripts/test-aura-saga-new.mjs scripts/test-aura-saga-probe.mjs scripts/test-aura-saga-scene.mjs scripts/test-aura-saga-sim.mjs scripts/test-aura-saga-store.mjs ui/desktop_aura_saga_browser_test.go ui/desktop_aura_saga_data_test.go ui/desktop_aura_saga_test.go internal/aurasaga/story_test.go internal/aurasaga/text_test.go scripts/aura-saga-test-kit.mjs scripts/aura-saga-text.mjs scripts/aura-saga-lint.mjs scripts/aura-saga-new.mjs internal/aurasaga/story.go ui/js/desktop/apps/aura-saga/i18n.js ui/js/desktop/apps/aura-saga/net.js AGENTS.md assets/aura-saga/AGENTS.md ui/3d/aura-saga/v1/probe/text/de.json ui/lang/aura-saga/probe/de.json
```
