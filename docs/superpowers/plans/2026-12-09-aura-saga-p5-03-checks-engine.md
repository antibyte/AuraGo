### Task 3: Checks, `move` ends a talk, silent topics, guide

The engine and the tools learn what the slice story needs (contract, section 1 parts C to F, and section 2 for the authoring rules).

- **Checks (D15).** The linter caps an ending line at 160 words; a window's sprites count as used sheets; the shelf's `endings` must equal the story's.
- **`move` ends a talk (D13).** A beat that moves the player during a talk (`ebbe` from Odalys's topic, `fund_tuer`, `wohin_*`) no longer leaves the player talking to someone in another place.
- **Silent topics (D11).** Lir speaks no Arrun: her topics have `lines: 0` and play a beat, so they render as narration and never carry her name label. The schema allows it only when the topic's `do` contains a `beat`.
- **Guards.** The Go data tests fail when the text or the shelf cannot be read, instead of passing on empty data.
- **Docs (D16).** The guide and the design document are corrected where the code differs.

**Files:**
- Test: `scripts/test-aura-saga-assets.mjs`
- Test: `scripts/test-aura-saga-lint.mjs`
- Test: `scripts/test-aura-saga-engine.mjs`
- Test: `scripts/test-aura-saga-schema.mjs`
- Test: `ui/desktop_aura_saga_data_test.go`
- Modify: `scripts/aura-saga-assets.mjs`
- Modify: `scripts/aura-saga-lint.mjs`
- Modify: `ui/js/desktop/apps/aura-saga/rules.js`
- Modify: `ui/js/desktop/apps/aura-saga/pack-schema.js`
- Modify: `ui/js/desktop/apps/aura-saga/flow-play.js`
- Modify: `assets/aura-saga/AGENTS.md`
- Modify: `docs/superpowers/specs/2026-12-04-aura-saga-design.md`

- [ ] **Step 1: Write the failing checks**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

The asset suite gets two negatives (a window sprite missing from the atlas, a shelf `endings` that differs from `story.json`). The lint suite gets the 160-word cap per ending line. The engine suite gets two cases for `move` (a beat that moves the player during a talk ends the talk, a beat without `move` leaves it open) and one for a silent topic. The schema suite checks `lines` 0 with a beat (passes), 0 without a beat (fails) and -1 (fails). The data test also gains the review fixes: the story-text and shelf guards fail on unreadable data (`TestAuraSagaStoryTextCatchesBrokenData`) and the shelf guard checks `endings` against `story.json`.

```diff
diff --git a/scripts/test-aura-saga-assets.mjs b/scripts/test-aura-saga-assets.mjs
--- a/scripts/test-aura-saga-assets.mjs
+++ b/scripts/test-aura-saga-assets.mjs
@@ -132,6 +132,18 @@ await check('a sheet the pack uses but the atlas lacks is an error', () => {
     expectError(root, (t) => t.includes('sheet ghost') && t.includes('not in the atlas'), 'missing sheet reported');
 });
 
+await check('a window sprite sheet that the atlas lacks is an error', () => {
+    const root = copyProbe();
+    editJson(packFile(root, 'probe', 'windows.json'), (w) => { w[Object.keys(w)[0]].sprites = ['ghost']; });
+    expectError(root, (t) => t.includes('sheet ghost') && t.includes('windows.json') && t.includes('not in the atlas'), 'window sprite reported');
+});
+
+await check('a shelf endings count that differs from story.json is an error', () => {
+    const root = copyProbe();
+    editJson(packFile(root, 'shelf.json'), (s) => { s.stories.find((e) => e.id === 'probe').endings += 1; });
+    expectError(root, (t) => t.includes('shelf.json') && t.includes('endings'), 'endings count reported');
+});
+
 await check('a music file that songs.json does not describe is an error', () => {
     const root = copyProbe();
     editJson(path.join(root, 'assets', 'aura-saga', 'stories', 'probe', 'songs.json'), (s) => { s.songs = {}; });
```

```diff
diff --git a/scripts/test-aura-saga-lint.mjs b/scripts/test-aura-saga-lint.mjs
--- a/scripts/test-aura-saga-lint.mjs
+++ b/scripts/test-aura-saga-lint.mjs
@@ -143,6 +143,16 @@ await check('a record marker counts as its longest variant text', () => {
     expectError(result, (e) => e.includes(`${DESC} has 95 words (max 90)`), 'marker words counted');
 });
 
+await check('an ending line over 160 words is an error, 160 passes', () => {
+    const id = BASE_FILES.story.endings[0];
+    const key = `${PREFIX}ending.${id}.1`;
+    assert.ok(key in BASE_TABLE, `probe table has ${key}`);
+    const ok = mutate((files, table) => { table[key] = Array(160).fill('Wort').join(' '); });
+    assert.ok(!ok.errors.some((e) => e.includes(key)), `160 words pass; errors: ${ok.errors.join(' | ')}`);
+    const bad = mutate((files, table) => { table[key] = Array(161).fill('Wort').join(' '); });
+    expectError(bad, (e) => e.includes(`${key} has 161 words (max 160)`), 'ending cap reported');
+});
+
 await check('a broken table file is a clean lint error', () => {
     const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-saga-lint-'));
     try {
```

```diff
diff --git a/scripts/test-aura-saga-engine.mjs b/scripts/test-aura-saga-engine.mjs
--- a/scripts/test-aura-saga-engine.mjs
+++ b/scripts/test-aura-saga-engine.mjs
@@ -371,6 +371,48 @@ await check('apply never mutates its input state', () => {
     assert.ok(steps >= 20, 'only ' + steps + ' steps ran');
 });
 
+// ---- move ends a talk --------------------------------------------------------------------------
+
+function moveTalkPack() {
+    const files = plain(FILES);
+    files.dialogue.faehrmann.topics.push({ id: 'reise', do: [{ beat: 'weg' }] }, { id: 'rat', do: [{ beat: 'still' }] });
+    files.beats.weg = { lines: 1, choices: [{ id: 'los', do: [{ move: 'ufer' }] }] };
+    files.beats.still = { lines: 1, choices: [{ id: 'ok', do: [] }] };
+    return SG.pack.build(files);
+}
+
+await check('a move in a beat choice played from a topic ends the talk', () => {
+    const mp = moveTalkPack();
+    const talking = SG.engine.apply(mp, SG.engine.start(mp, 's').state, 'talk:faehrmann').state;
+    const a = SG.engine.apply(mp, talking, 'topic:reise');
+    assert.deepEqual(plain(a.state.talk), { person: 'faehrmann' }, 'the talk is still open while the beat waits');
+    const b = SG.engine.apply(mp, a.state, 'choose:los');
+    assert.equal(b.state.talk, null);
+    assert.equal(b.state.place, 'ufer');
+    assert.ok(plain(b.events).some((e) => e.t === 'talk' && e.person === 'faehrmann' && e.on === false), 'talk-off event emitted');
+});
+
+await check('a silent topic (lines 0) plays its beat and logs no speaker line', () => {
+    const files = plain(FILES);
+    files.dialogue.faehrmann.topics.push({ id: 'stumm', lines: 0, do: [{ beat: 'still' }] });
+    files.beats.still = { lines: 1, choices: [{ id: 'ok', do: [] }] };
+    const mp = SG.pack.build(files);
+    const talking = SG.engine.apply(mp, SG.engine.start(mp, 's').state, 'talk:faehrmann').state;
+    const a = SG.engine.apply(mp, talking, 'topic:stumm');
+    const texts = plain(a.events).filter((e) => e.t === 'text');
+    assert.ok(texts.length >= 1 && texts.every((e) => !e.key.includes('topic.faehrmann.stumm') && e.speaker !== 'faehrmann'),
+        JSON.stringify(texts));
+});
+
+await check('a beat without a move played from a topic leaves the talk open', () => {
+    const mp = moveTalkPack();
+    const talking = SG.engine.apply(mp, SG.engine.start(mp, 's').state, 'talk:faehrmann').state;
+    const a = SG.engine.apply(mp, talking, 'topic:rat');
+    const b = SG.engine.apply(mp, a.state, 'choose:ok');
+    assert.deepEqual(plain(b.state.talk), { person: 'faehrmann' });
+    assert.equal(b.state.place, 'steg');
+});
+
 // ---- applyTalk --------------------------------------------------------------------------------
 
 function talkPack() {
```

```diff
diff --git a/scripts/test-aura-saga-schema.mjs b/scripts/test-aura-saga-schema.mjs
--- a/scripts/test-aura-saga-schema.mjs
+++ b/scripts/test-aura-saga-schema.mjs
@@ -135,6 +135,18 @@ await check('error: unknown meter in a cost', () => expectError((f) => {
     f.things.glocke.verbs.use[0].cost = { gold: 1 };
 }, 'things.json', 'unknown meter "gold"'));
 
+await check('topic lines: 0 needs a beat effect, negative is refused', () => {
+    const errorsOf = (topic) => {
+        const files = validPack();
+        files.dialogue.faehrmann.topics.push(topic);
+        return j(SG.packSchema.check(files));
+    };
+    assert.deepEqual(errorsOf({ id: 'stumm', lines: 0, do: [{ beat: 'prolog' }] }), []);
+    assert.ok(errorsOf({ id: 'stumm', lines: 0 }).some((e) => e.includes('a topic with no lines must play a beat')));
+    assert.ok(errorsOf({ id: 'stumm', lines: 0, do: [{ set: 'x' }] }).some((e) => e.includes('a topic with no lines must play a beat')));
+    assert.ok(errorsOf({ id: 'stumm', lines: -1, do: [{ beat: 'prolog' }] }).some((e) => e.includes('must be a whole number >= 0')));
+});
+
 await check('error: too few fallbacks', () => expectError((f) => {
     f.windows.begegnung.fallbacks = [{ id: 'a' }];
 }, 'windows.json', 'needs at least 2 fallbacks, has 1'));
```

```diff
diff --git a/ui/desktop_aura_saga_data_test.go b/ui/desktop_aura_saga_data_test.go
--- a/ui/desktop_aura_saga_data_test.go
+++ b/ui/desktop_aura_saga_data_test.go
@@ -2,6 +2,7 @@ package ui
 
 import (
 	"encoding/json"
+	"fmt"
 	"os"
 	"path/filepath"
 	"regexp"
@@ -26,10 +27,11 @@ type auraSagaDataShelf struct {
 }
 
 type auraSagaDataStories struct {
-	ID    string   `json:"id"`
-	Shelf any      `json:"shelf"`
-	Art   []string `json:"art"`
-	Atlas bool     `json:"atlas"`
+	ID      string   `json:"id"`
+	Shelf   any      `json:"shelf"`
+	Art     []string `json:"art"`
+	Atlas   bool     `json:"atlas"`
+	Endings *int     `json:"endings"`
 }
 
 func TestAuraSagaShelf(t *testing.T) {
@@ -79,6 +81,16 @@ func TestAuraSagaShelf(t *testing.T) {
 				t.Errorf("story %s: pack file %s.json is missing", story.ID, name)
 			}
 		}
+		var storyFile struct {
+			Endings []string `json:"endings"`
+		}
+		if raw, err := os.ReadFile(filepath.Join(dir, "story.json")); err != nil {
+			t.Errorf("story %s: read story.json: %v", story.ID, err)
+		} else if err := json.Unmarshal(raw, &storyFile); err != nil {
+			t.Errorf("story %s: story.json is not valid: %v", story.ID, err)
+		} else if story.Endings == nil || *story.Endings != len(storyFile.Endings) {
+			t.Errorf("story %s: shelf endings is %v, story.json lists %d", story.ID, story.Endings, len(storyFile.Endings))
+		}
 		for _, art := range story.Art {
 			if !auraSagaDataNameRE.MatchString(art) {
 				t.Errorf("story %s: art name %q is not a bare name", story.ID, art)
@@ -175,9 +187,27 @@ const auraSagaDataStoryTextCap = 512 << 10
 // The tables must not live under lang/, because the server merges every JSON there into the global i18n table.
 func TestAuraSagaStoryText(t *testing.T) {
 	const packRoot = "3d/aura-saga/v1"
+	if auraSagaDataCheckStoryText(packRoot, t.Errorf, t.Fatalf) == 0 {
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
+
+// auraSagaDataCheckStoryText checks every folder under packRoot that has a story.json or a text/ child.
+// It returns how many folders had a readable text/ folder.
+func auraSagaDataCheckStoryText(packRoot string, errorf, fatalf func(string, ...any)) int {
 	stories, err := os.ReadDir(packRoot)
 	if err != nil {
-		t.Fatalf("read %s: %v", packRoot, err)
+		fatalf("read %s: %v", packRoot, err)
+		return 0
 	}
 	checked := 0
 	for _, st := range stories {
@@ -185,13 +215,20 @@ func TestAuraSagaStoryText(t *testing.T) {
 			continue
 		}
 		story := st.Name()
-		if _, err := os.Stat(filepath.Join(packRoot, story, "story.json")); err != nil {
-			continue // a folder without a pack (only art or audio so far) has no text yet
+		_, storyErr := os.Stat(filepath.Join(packRoot, story, "story.json"))
+		textInfo, textErr := os.Stat(filepath.Join(packRoot, story, "text"))
+		hasText := textErr == nil && textInfo.IsDir()
+		if storyErr != nil && !hasText {
+			continue // only art or audio so far
+		}
+		if storyErr != nil {
+			errorf("%s/%s has a text/ folder but no story.json", packRoot, story)
+			continue
 		}
 		dir := filepath.Join(packRoot, story, "text")
 		entries, err := os.ReadDir(dir)
 		if err != nil {
-			t.Errorf("read %s: %v", dir, err)
+			errorf("read %s: %v", dir, err)
 			continue
 		}
 		checked++
@@ -205,7 +242,7 @@ func TestAuraSagaStoryText(t *testing.T) {
 		}
 		sort.Strings(names)
 		if !(len(names) == 1 && names[0] == "de.json") && strings.Join(names, ",") != strings.Join(want, ",") {
-			t.Errorf("%s must hold de.json alone or all 16 locales, found %v", dir, names)
+			errorf("%s must hold de.json alone or all 16 locales, found %v", dir, names)
 			continue
 		}
 		prefix := "saga." + story + "."
@@ -214,20 +251,24 @@ func TestAuraSagaStoryText(t *testing.T) {
 			file := filepath.Join(dir, name)
 			raw, err := os.ReadFile(file)
 			if err != nil {
-				t.Errorf("read %s: %v", file, err)
+				errorf("read %s: %v", file, err)
 				continue
 			}
 			if len(raw) > auraSagaDataStoryTextCap {
-				t.Errorf("%s is %d bytes, over the cap of %d", file, len(raw), auraSagaDataStoryTextCap)
+				errorf("%s is %d bytes, over the cap of %d", file, len(raw), auraSagaDataStoryTextCap)
 			}
 			var table map[string]string
 			if err := json.Unmarshal(raw, &table); err != nil {
-				t.Errorf("%s is not a flat JSON object of strings: %v", file, err)
+				errorf("%s is not a flat JSON object of strings: %v", file, err)
+				continue
+			}
+			if table == nil {
+				errorf("%s is null, not a JSON object", file)
 				continue
 			}
 			for key := range table {
 				if !strings.HasPrefix(key, prefix) {
-					t.Errorf("%s: key %s does not start with %s", file, key, prefix)
+					errorf("%s: key %s does not start with %s", file, key, prefix)
 				}
 			}
 			if first == nil {
@@ -236,26 +277,47 @@ func TestAuraSagaStoryText(t *testing.T) {
 			}
 			for key := range first {
 				if _, ok := table[key]; !ok {
-					t.Errorf("%s lacks key %s that %s has", file, key, names[0])
+					errorf("%s lacks key %s that %s has", file, key, names[0])
 				}
 			}
 			for key := range table {
 				if _, ok := first[key]; !ok {
-					t.Errorf("%s has key %s that %s lacks", file, key, names[0])
+					errorf("%s has key %s that %s lacks", file, key, names[0])
 				}
 			}
 		}
 	}
-	if checked == 0 {
-		t.Error("no story folder with a text/ folder found")
-	}
-	langs, err := os.ReadDir(auraSagaDataLocaleDir)
-	if err != nil {
-		t.Fatalf("read %s: %v", auraSagaDataLocaleDir, err)
+	return checked
+}
+
+// TestAuraSagaStoryTextCatchesBrokenData proves the story text guard fails on data it used to skip.
+func TestAuraSagaStoryTextCatchesBrokenData(t *testing.T) {
+	root := t.TempDir()
+	write := func(rel, content string) {
+		path := filepath.Join(root, filepath.FromSlash(rel))
+		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
+			t.Fatal(err)
+		}
+		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
+			t.Fatal(err)
+		}
 	}
-	for _, e := range langs {
-		if e.IsDir() {
-			t.Errorf("%s/%s: story text belongs in %s/<story>/text/, not under lang/", auraSagaDataLocaleDir, e.Name(), packRoot)
+	write("orphan/text/de.json", `{"saga.orphan.a":"x"}`) // text/ without story.json
+	write("nulltable/story.json", `{}`)
+	write("nulltable/text/de.json", `null`)
+	write("notext/story.json", `{}`)
+	write("good/story.json", `{}`)
+	write("good/text/de.json", `{"saga.good.a":"x"}`)
+	var got []string
+	collect := func(format string, args ...any) { got = append(got, fmt.Sprintf(format, args...)) }
+	auraSagaDataCheckStoryText(root, collect, collect)
+	joined := strings.Join(got, "\n")
+	for _, want := range []string{"orphan has a text/ folder but no story.json", "de.json is null", "read " + filepath.Join(root, "notext", "text")} {
+		if !strings.Contains(joined, want) {
+			t.Errorf("missing error %q in:\n%s", want, joined)
 		}
 	}
+	if strings.Contains(joined, "good") {
+		t.Errorf("good folder was flagged:\n%s", joined)
+	}
 }
```

- [ ] **Step 2: Run the four suites and see them fail**

Each suite fails on its first new check.

Run: `node scripts/test-aura-saga-assets.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL a window sprite sheet that the atlas lacks is an error`

Run: `node scripts/test-aura-saga-lint.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL an ending line over 160 words is an error, 160 passes`

Run: `node scripts/test-aura-saga-engine.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL a move in a beat choice played from a topic ends the talk`

Run: `node scripts/test-aura-saga-schema.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL topic lines: 0 needs a beat effect, negative is refused`

- [ ] **Step 3: Check the blast radius before you edit**

Measured for this plan (index at `931b0315a`):

| Symbol | Risk | Real callers | What this task does to it |
|---|---|---|---|
| `rules.js` `applyOne` | **CRITICAL** (via `apply`, depth 2) | `apply`, then the engine and the triggers; the suites engine, probe, rules, stage and ui. The depth-2 files of other apps are collisions on `apply`. | Only the `move` case changes. The engine, probe and rules suites run in full. |
| `pack-schema.js` `checkDialogue` | LOW | `run`, then `check` | `lines` may be 0 when the topic's `do` plays a beat. |
| `aura-saga-lint.mjs` `checkWords` | LOW | `lintFiles` | A cap per ending line. |
| `aura-saga-assets.mjs` `checkAssets`, `usage` | LOW | `lintStory`, the asset suite | Window sprites count as used; the shelf's `endings` must equal the story's. |

**Warning.** `applyOne` is CRITICAL because every effect of the engine goes through it. The change is inside one `case` and leaves every other case alone. Run the check again before you edit (`impact` with `target` set to the symbol and `direction: "upstream"`). If a result is now higher than the table says, stop and report it before you change anything. An UNKNOWN result is not an all-clear: repeat the text search.

- [ ] **Step 4: The checks, `move` and silent topics: the code**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

`checkWords` counts each `ending.<id>.<n>` (at most 12 lines, as `pacing.js` does) and allows 160 words. `usage()` counts a window's `sprites` as used sheets, so rule 3 of the asset check then requires them in the atlas. `checkAssets` compares the shelf's `endings` with `story.json`. `rules.js` `move` sets `draft.talk = null` and emits the talk-off event that `leave` emits. `pack-schema.js` allows `lines: 0` for a topic when its `do` plays a beat (a person who does not speak the players' language is narrated). `flow-play.js` drops the now redundant `unknown` argument of `plainOf`.

```diff
diff --git a/scripts/aura-saga-assets.mjs b/scripts/aura-saga-assets.mjs
--- a/scripts/aura-saga-assets.mjs
+++ b/scripts/aura-saga-assets.mjs
@@ -81,7 +81,10 @@ function usage(pack) {
     }
     for (const [id, person] of Object.entries(obj(pack.people))) sheet(obj(person).sheet, `people.json person ${id}`);
     for (const [id, beat] of Object.entries(obj(pack.beats))) pic(obj(obj(beat).scene).image, `beats.json beat ${id}`);
-    for (const [id, win] of Object.entries(obj(pack.windows))) list(obj(win).images).forEach((n) => pic(n, `windows.json window ${id}`));
+    for (const [id, win] of Object.entries(obj(pack.windows))) {
+        list(obj(win).images).forEach((n) => pic(n, `windows.json window ${id}`));
+        list(obj(win).sprites).forEach((n) => sheet(n, `windows.json window ${id}`));
+    }
     for (const [id, s] of Object.entries(obj(obj(pack.story).sprites))) sheet(obj(s).sheet, `story.json sprites.${id}`);
     return { pictures, sheets };
 }
@@ -159,6 +162,9 @@ export function checkAssets(root, storyId) {
     const entry = list(obj(shelf).stories).find((s) => obj(s).id === storyId) || null;
     const spec = readJson(specFile, 'art-spec.json', out, false);
     const artList = list(obj(entry).art);
+    if (entry && obj(entry).endings !== list(obj(pack.story).endings).length) {
+        err('shelf.json', `endings is ${obj(entry).endings} but story.json lists ${list(obj(pack.story).endings).length}`);
+    }
     const listed = new Set(artList.filter((n) => typeof n === 'string'));
     const artFiles = listDir(artDir);
     const audioFiles = listDir(audioDir);
```

```diff
diff --git a/scripts/aura-saga-lint.mjs b/scripts/aura-saga-lint.mjs
--- a/scripts/aura-saga-lint.mjs
+++ b/scripts/aura-saga-lint.mjs
@@ -315,6 +315,10 @@ function countWords(SG, story, table, prefix, text) {
     return total;
 }
 
+// Ending lines are counted like pacing.js does: 1.. while the key exists, at most MAX_ENDING_LINES.
+const ENDING_LINES_MAX = 12;
+const ENDING_WORDS = 160;
+
 function checkWords(SG, pack, table, prefix, errors) {
     const count = (text) => countWords(SG, pack.story, table, prefix, text);
     const cap = (suffix, max) => {
@@ -332,6 +336,14 @@ function checkWords(SG, pack, table, prefix, errors) {
     for (const id of keys(pack.beats)) {
         for (let n = 1; n <= Number(obj(pack.beats[id]).lines || 0); n += 1) cap(`beat.${id}.${n}`, BEAT_WORDS);
     }
+    for (const id of list(pack.story.endings)) {
+        for (let n = 1; n <= ENDING_LINES_MAX; n += 1) {
+            const key = `${prefix}ending.${id}.${n}`;
+            if (typeof table[key] !== 'string') break;
+            const words = count(table[key]);
+            if (words > ENDING_WORDS) errors.push(`words: ${key} has ${words} words (max ${ENDING_WORDS})`);
+        }
+    }
     for (const id of keys(pack.windows)) {
         const win = obj(pack.windows[id]);
         const max = Number(win.maxWords || 140);
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/rules.js b/ui/js/desktop/apps/aura-saga/rules.js
--- a/ui/js/desktop/apps/aura-saga/rules.js
+++ b/ui/js/desktop/apps/aura-saga/rules.js
@@ -150,7 +150,15 @@
                 }
                 break;
             }
-            case 'move': SG.world.enter(pack, draft, v, events); break;
+            case 'move':
+                SG.world.enter(pack, draft, v, events);
+                // A move ends an open talk, as the leave command does (also when the target is the same place).
+                if (draft.talk) {
+                    const talker = draft.talk.person;
+                    draft.talk = null;
+                    events.push({ t: 'talk', person: talker, on: false });
+                }
+                break;
             case 'learn': {
                 if (!Array.isArray(draft.sets[v.set])) draft.sets[v.set] = [];
                 if (draft.sets[v.set].indexOf(v.id) < 0) {
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/pack-schema.js b/ui/js/desktop/apps/aura-saga/pack-schema.js
--- a/ui/js/desktop/apps/aura-saga/pack-schema.js
+++ b/ui/js/desktop/apps/aura-saga/pack-schema.js
@@ -488,8 +488,12 @@
                 optCond(cx, F, at(tp, 'when'), t.when);
                 optBool(cx, F, at(tp, 'once'), t.once);
                 optCost(cx, F, at(tp, 'cost'), t.cost);
-                optInt(cx, F, at(tp, 'lines'), t.lines, 1);
+                optInt(cx, F, at(tp, 'lines'), t.lines, 0);
                 optEffects(cx, F, at(tp, 'do'), t.do);
+                // lines 0 is a silent topic (a person who does not speak the players' language): it must play a beat.
+                if (t.lines === 0 && !(Array.isArray(t.do) && t.do.some((e) => isObj(e) && e.beat !== undefined))) {
+                    err(cx, F, at(tp, 'lines'), 'a topic with no lines must play a beat');
+                }
             });
         });
     }
```

```diff
diff --git a/ui/js/desktop/apps/aura-saga/flow-play.js b/ui/js/desktop/apps/aura-saga/flow-play.js
--- a/ui/js/desktop/apps/aura-saga/flow-play.js
+++ b/ui/js/desktop/apps/aura-saga/flow-play.js
@@ -68,7 +68,7 @@
 
         function plainOf(key) {
             const segs = T.segments(key, state);
-            return segs.length ? SG.text.plain(segs, { unknown: T.p('word.unknown') }) : T.p(key);
+            return segs.length ? SG.text.plain(segs) : T.p(key);
         }
 
         // Segments of a text key for the DOM views (glyph for an unknown word); a plain string when the key has none.
```

- [ ] **Step 5: Correct the guide and the design document**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

The guide gets the D4 marker rule, the authoring rules of contract section 2, the clock pattern with a second clock, silent topics, and the corrections of decision D16 (`[[word:<set>.<member>]]`, variant `text` is boolean, `pegel` is a story effect id). The design document gets the same corrections. The design document is git-ignored here, so its commit needs `git add -f`.

````diff
diff --git a/assets/aura-saga/AGENTS.md b/assets/aura-saga/AGENTS.md
--- a/assets/aura-saga/AGENTS.md
+++ b/assets/aura-saga/AGENTS.md
@@ -80,6 +80,8 @@ command wins. Its text key is `thing.<id>.<verb>.<say>`, and `say` defaults to `
 
 `dialogue.json`: greetings (first matching `say` wins) and topics. A topic is offered while its `when` holds, unless
 it is a `once` topic that has been seen. Defaults: `once` false, `lines` 1.
+`lines: 0` makes a silent topic (a person who does not speak the players' language): it needs no `topic.<tree>.<id>.<n>`
+key, must play a `{ "beat": id }` effect in its `do`, and renders as narration without a speaker label.
 
 ```json
 { "kind": { "greet": [ { "when": { "inSet": "words", "id": "licht" }, "say": "wieder" }, { "say": "erst" } ],
@@ -302,7 +304,7 @@ costs the effect, not the game: run the linter.
   reuses raws that exist), `... build <story>` (crop, scale, clean alpha, encode WebP, check everything before writing),
   `... contact <story>` (contact sheets in `contact/`).
 - Water level: draw it into the picture and use a variant picture per level (the probe's `ufer` and `ufer_flut`); the
-  `pegel` effect is for places without a picture (lint warns about `pegel` on a place or variant that has one).
+  waterline fx (`type: "waterline"` in story.json `fx`, conventionally named `pegel`, bound to a meter) is for places without a picture (lint warns about it on a place or variant that has one). It is a stage fx, not an effect.
 - Judge the contact sheets before building: no people on place pictures, nothing the player can take, no text or logos,
   sheets without boiling frames (a restless sheet ships as a still frame, `frames: [0]`), fog and transparency inside the
   limits the builder prints. Then judge the composites on the stage, not the sheets alone.
@@ -388,6 +390,32 @@ Authoring patterns that the contract makes necessary:
 - Write one scripted walkthrough per ending into the story's own test, as `scripts/test-aura-saga-probe.mjs` does.
   For a full-size story that is the proof that each ending can be reached; the simulator only adds evidence.
 
+## Authoring rules from P5
+
+1. Word markers stand where the sentence survives without them: after a carrier noun and a colon, or as an apposition
+   (`ein Zeichen: [[word:flutworte.licht]]`). DOM views show an unknown word as a glyph; plain text (the stage card)
+   shows `…`; the narrator drops it.
+2. No absolute `setMeter` in beats or choices for a rising meter. A raise is a guarded rule
+   `all[<trigger>, {meter: m, lte: k-1}] -> setMeter k`: `setMeter` is absolute and would lower a higher value.
+3. Every `advance` belongs to exactly one owner; guard rules that advance with `{chapter: ...}`.
+4. File order in rules.json: clocks; floors ascending; the chain in order; outcome rules before the rule that starts
+   the next act; warnings; epilogue journal rules; endings.
+5. A `move` ends an open talk (also when it comes from a beat's choice played during the talk), with the same
+   `talk` off event as the leave command.
+6. Variants: the first match wins, so list the deeper stage first. A variant that declares `things` or `people`
+   replaces the base list (repeat persistent people there). There is no "person present" condition: windows and verbs
+   that need a person repeat the person's presence condition.
+7. A story verb lists only while one of its cases matches; its cases come from a `things` entry with the verb's id.
+   Give an always-available clock verb a case without `when`.
+8. Seen keys use tree ids (`topic:<tree>.<topic>`, `beat:<id>`). AI secret gates accept only `flag:`, `beat:`,
+   `topic:`.
+9. Clock pattern with a second clock: a `once: false` rule counting commands in the final chapter gives the last act
+   its own time, so the climax can neither be skipped by early play nor starve late play.
+10. Endings: every ending is reached via `set ende` + `set wahl_<ending>` and a shared post-choice beat, then the
+    epilogue journal rules, then the ending rule, including the failure ending.
+11. Limits the linter enforces: an ending line (`ending.<id>.<n>`) has at most 160 words; a window's `sprites` must be
+    sheets of the atlas; the shelf entry's `endings` equals the length of story.json `endings`.
+
 ## Verification
 
 - `node scripts/aura-saga-text.mjs <story> --check`, `node scripts/aura-saga-lint.mjs <story>`,
````

````diff
diff --git a/docs/superpowers/specs/2026-12-04-aura-saga-design.md b/docs/superpowers/specs/2026-12-04-aura-saga-design.md
--- a/docs/superpowers/specs/2026-12-04-aura-saga-design.md
+++ b/docs/superpowers/specs/2026-12-04-aura-saga-design.md
@@ -97,16 +97,16 @@ A place, shortened:
 "street": { "image": "street", "exits": { "n": { "to": "market" }, "down": { "to": "ford", "when": { "flag": "gate_open" } } },
   "things": ["well"], "people": [{ "id": "brannoch", "when": { "seen": "boat_offer" } }],
   "sprites": [{ "sheet": "heron", "clip": "idle", "x": 0.72, "y": 0.61 }], "fx": ["mist"], "ambience": "water",
-  "variants": [{ "when": { "meter": "tide", "gte": 5 }, "image": "street-drowned", "text": "drowned",
+  "variants": [{ "when": { "meter": "tide", "gte": 5 }, "image": "street-drowned", "text": true,
                  "exits": { "down": null, "boat": { "to": "sunken" } } }] }
 ```
 
 **Conditions (closed set):** `all`, `any`, `not`, `flag`, `meter` with `eq|gte|lte|between`, `has`, `at`, `visited`,
-`seen`, `chapter`, `phase`, `slot` with `contains|count`, `inSet`, `record`, `ending`, `chance` (seeded).
+`seen`, `chapter`, `phase`, `slot` with `contains|gte|lte`, `inSet`, `record`, `ending`, `chance` (seeded).
 
 **Effects (closed set):** `set`/`clear`, `add`/`set` meter (clamped), `give`/`take`, `move`, `learn`,
 `slotPut`/`slotRemove`, `record`, `beat`, `phase`/`chapter` advance, `journal`, `cue` (music, sfx, sprite, fx, grade),
-`ending`, `chronicle`. Any verb, topic or choice may carry `cost: { meter: n }`.
+`ending`. Any verb, topic or choice may carry `cost: { meter: n }`.
 
 How the five story mechanics map onto this, with no story-specific code:
 
@@ -114,7 +114,7 @@ How the five story mechanics map onto this, with no story-specific code:
 |---|---|---|
 | Bremsfenster | 12 watches | meter `watches` with a counter HUD; `cost` on investigations; a rule forces the Automatik ending at 0 without quorum |
 | Brief und Siegel | town book, oath-helpers, three days | choices that `record` an entry and its variant; the epilogue quotes them with `{record:…}` (a key, so the quote is exact in every locale); meter 0–7; chapters with phases and `open` times on places |
-| Das siebte Jahr | water level, tide words | meter `tide`; place `variants` swap picture, text and exits; words are a set, written as `[[word:id]]` and drawn from a small glyph atlas until learned |
+| Das siebte Jahr | water level, tide words | meter `tide`; place `variants` swap picture, text and exits; words are a set, written as `[[word:<set>.<member>]]` and drawn from a small glyph atlas until learned |
 | Die Zwölften | twelve rules, the count | 12 chapters with day and night phases; story-defined verbs (whistle, count, look back) with per-locale aliases; breaking a rule is a reaction that sets a flag, adds to meter `count` and unlocks knowledge; a dream window with 12 instances |
 | Restschuld | vault, rent | `slots.vault` (5 of 8 fragments); endings test `slot contains`; rent as chapter steps and rules; the AI persona of Ilse-R is assembled from persona fragments per vault fragment |
 
````

- [ ] **Step 6: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 382 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 7: Commit**

Run the graph checks of section 0 first (`impact` before an existing function is edited, `detect_changes` with `scope: "all"` before this commit). `git diff --cached --name-only` must list only files of this task.

```bash
git add -f scripts/test-aura-saga-assets.mjs scripts/test-aura-saga-lint.mjs scripts/test-aura-saga-engine.mjs scripts/test-aura-saga-schema.mjs ui/desktop_aura_saga_data_test.go scripts/aura-saga-assets.mjs scripts/aura-saga-lint.mjs ui/js/desktop/apps/aura-saga/rules.js ui/js/desktop/apps/aura-saga/pack-schema.js ui/js/desktop/apps/aura-saga/flow-play.js assets/aura-saga/AGENTS.md docs/superpowers/specs/2026-12-04-aura-saga-design.md
git diff --cached --name-only
git commit -m "feat(aura-saga): ending-line cap, window sprites and shelf endings in the checks, move ends a talk, silent topics, guard fixes, guide corrections (P5 parts C-F)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-aura-saga-assets.mjs scripts/test-aura-saga-lint.mjs scripts/test-aura-saga-engine.mjs scripts/test-aura-saga-schema.mjs ui/desktop_aura_saga_data_test.go scripts/aura-saga-assets.mjs scripts/aura-saga-lint.mjs ui/js/desktop/apps/aura-saga/rules.js ui/js/desktop/apps/aura-saga/pack-schema.js ui/js/desktop/apps/aura-saga/flow-play.js assets/aura-saga/AGENTS.md docs/superpowers/specs/2026-12-04-aura-saga-design.md
```
