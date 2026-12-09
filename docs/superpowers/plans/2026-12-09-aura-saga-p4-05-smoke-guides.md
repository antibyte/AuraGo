### Task 5: Browser smoke, guide, design amendments

The phase ends with one walk in a real browser, the guide for the next story author, and the design document brought in line with what was built (contract, sections 8.5 and 12).

- **The smoke test** `TestDesktopAuraSagaBrowser` serves the real files through the versioned handler (which now also sets `nosniff` on a 200). New stations: the shelf cover gets `data-sg-cover="art"`; after "Beginnen" the prologue picture is drawn with no sprite, then the song reaches `playing`; after the first command the place `steg` is drawn with the sheet `faehrmann`; a fresh run walks to the ending `bleiben` (`warte` three times, `pfeife`, the choice), where the stage shows `ending_bleiben` and the ending page carries `data-sg-art`; no 409, no unexpected fixture call, no page error. It waits for the 1.5 s crossfade before it asserts a picture.
- It is the one test of the plan that is written after the code it covers, so it has no red step. It needs a real Chrome and `AURAGO_RUN_BROWSER_SMOKE=1`; without the variable it skips, which proves nothing. Where a sandbox keeps Chrome from starting, run the command outside the sandbox. When `AURAGO_AURA_SAGA_SCREENSHOTS` names a folder the walk saves four pictures there; look at them once, a test cannot judge a screen.
- **The guide** `assets/aura-saga/AGENTS.md` gets the section "Art and songs (P4)": the builder, the spec, the raws folder, the song tool, the asset check and the `pegel` rule.
- **The design document** gets the amendments of contract section 12 in its sections 3, 9, 10 and 13. The file is git-ignored here, so its commit needs `git add -f`.

Impact (LOW): `auraSagaVersioned` in the smoke test has one caller. Run the check again before you edit (`impact` with `target` set to the symbol and `direction: "upstream"`). If a result is now higher than the table says, stop and report it before you change anything. An UNKNOWN result is not an all-clear: repeat the text search.

**Files:**
- Test: `ui/desktop_aura_saga_browser_test.go`
- Modify: `assets/aura-saga/AGENTS.md`
- Modify: `docs/superpowers/specs/2026-12-04-aura-saga-design.md` (amendments only)

- [ ] **Step 1: Extend the browser smoke test**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/desktop_aura_saga_browser_test.go b/ui/desktop_aura_saga_browser_test.go
index b18f5a93e..e0edbd68f 100644
--- a/ui/desktop_aura_saga_browser_test.go
+++ b/ui/desktop_aura_saga_browser_test.go
@@ -95,10 +95,12 @@ func auraSagaVersioned(fx *auraSagaFixtures) http.Handler {
 		if v := r.URL.Query().Get("v"); v != "" && v != auraSagaBuildVersion {
 			fx.note("stale-version", nil)
 			w.Header().Set("Cache-Control", "no-store")
+			w.Header().Set("X-Content-Type-Options", "nosniff")
 			http.Error(w, "Asset version changed. Reload this page.", http.StatusConflict)
 			return
 		}
 		fx.note("versioned", nil)
+		w.Header().Set("X-Content-Type-Options", "nosniff")
 		static.ServeHTTP(w, r)
 	})
 }
@@ -213,7 +215,7 @@ func (b *auraSagaBrowser) shot(nn int, station string) {
 		b.t.Fatal(err)
 	}
 	b.sleep(250 * time.Millisecond)
-	if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("aura-saga-p3-%02d-%s.png", nn, station)), b.page.MustScreenshot(), 0o644); err != nil {
+	if err := os.WriteFile(filepath.Join(dir, fmt.Sprintf("aura-saga-%02d-%s.png", nn, station)), b.page.MustScreenshot(), 0o644); err != nil {
 		b.t.Fatal(err)
 	}
 }
@@ -272,6 +274,9 @@ func TestDesktopAuraSagaBrowser(t *testing.T) {
 	if got := b.str(`()=>document.querySelector('.sg-cover[data-sg-story="probe"] .sg-cover-title')?.textContent||''`); got != "Die letzte Fähre" {
 		t.Fatalf("shelf: the probe cover title is %q", got)
 	}
+	// P4 station 1: the real cover picture replaces the painted cover (the real files go through the versioned handler).
+	b.wait(20*time.Second, "cover picture on the shelf", `()=>document.querySelector('.sg-cover[data-sg-story="probe"]')?.dataset.sgCover==='art'`)
+	b.shot(10, "shelf-cover")
 	b.check("shelf")
 
 	// 2. Enter opens the story; the prolog plays; the stage canvas has a size and is painted.
@@ -287,12 +292,20 @@ func TestDesktopAuraSagaBrowser(t *testing.T) {
 	if got := b.str(`()=>document.querySelector('.sg-app').dataset.sgMode`); got != "explore" {
 		t.Fatalf("prolog: mode is %q after the prolog, want explore", got)
 	}
+	// P4 station 2: the prolog picture is drawn without sprites, and the song of the cue starts after the beat's lines (the
+	// Enter presses of the prolog were the user gesture that unlocks audio).
+	b.wait(20*time.Second, "prolog picture drawn", `()=>{const a=window.AuraSagaApp.debug.snapshot().art;return !!a&&a.picture==='prolog'&&a.pictureDrawn===true&&a.drawn.length===0}`)
+	b.wait(20*time.Second, "the song plays", `()=>{const m=window.AuraSagaApp.debug.snapshot().music;return !!m&&m.kind==='song'&&m.id==='thema'&&m.status==='playing'}`)
+	b.shot(11, "prolog")
 	b.check("prolog")
 
 	// 3. A typed command: the log shows the text of the river.
 	page.MustElement("input.sg-cmd-input").MustInput("untersuche Fluss")
 	b.key(input.Enter)
 	b.idle()
+	// P4 station 3: the command left the prolog picture; the jetty is drawn with the ferryman's sprite.
+	b.wait(20*time.Second, "jetty picture with the ferryman", `()=>{const a=window.AuraSagaApp.debug.snapshot().art;return !!a&&a.picture==='steg'&&a.pictureDrawn===true&&a.drawn.indexOf('faehrmann')>=0}`)
+	b.shot(12, "jetty-sprite")
 	b.wait(20*time.Second, "log shows the river text", fmt.Sprintf(`()=>{const t=Array.from(document.querySelectorAll('.sg-log .sg-sr p, .sg-log .sg-line .sg-text')).map(n=>n.textContent).join(' ');return t.includes(%s)}`, auraSagaJSString(probe.riverStart)))
 	b.check("typed command")
 
@@ -549,6 +562,50 @@ func TestDesktopAuraSagaBrowser(t *testing.T) {
 	if second := frames(); second != first {
 		t.Fatalf("reduced motion: the idle stage drew frames (%d to %d in 2 s)", first, second)
 	}
+	b.check("reduced motion")
+
+	// 10. P4 station 4: a fresh run to the ending bleiben (the walk of the probe suite: warten x3, pfeifen, choice bleiben).
+	// The ending picture swaps in only after it loaded and faded, so the check waits for it.
+	page.MustEval(`async()=>{await auditTest.closeWindow(auditTest.state.activeWindowId)}`)
+	b.wait(10*time.Second, "window closed", `()=>!document.querySelector('.sg-app')`)
+	if err := (proto.EmulationSetDeviceMetricsOverride{Width: 1280, Height: 800, DeviceScaleFactor: 1}).Call(page); err != nil {
+		t.Fatalf("resize for the ending walk: %v", err)
+	}
+	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(page); err != nil {
+		t.Fatalf("emulate the motion preference: %v", err)
+	}
+	b.open()
+	b.startProbe()
+	for i := 0; i < 3; i++ {
+		b.say("warte")
+		b.idle()
+		// The third wait opens the dream window; press Enter until the story waits in explore mode again.
+		b.finishText(fmt.Sprintf("wait %d", i+1))
+	}
+	b.say("pfeife")
+	b.mode("beat")
+	b.wait(20*time.Second, "answer beat page", `()=>!!document.querySelector('.sg-page[data-sg-page="beat"] .sg-page-line')`)
+	b.key(input.Digit1)
+	b.wait(30*time.Second, "ending page", `()=>!!document.querySelector('.sg-page[data-sg-page="ending"]')`)
+	b.wait(20*time.Second, "ending picture", `()=>{const a=window.AuraSagaApp.debug.snapshot().art;return !!a&&a.picture==='ending_bleiben'&&a.pictureDrawn===true&&a.drawn.length===0}`)
+	if !b.page.MustHas(`.sg-page[data-sg-page="ending"][data-sg-art]`) {
+		t.Fatalf("ending: the page lacks data-sg-art; game: %s", b.snapshot())
+	}
+	// art.picture switches when the 1.5 s fade starts; the screenshot waits for the fade to end.
+	if os.Getenv("AURAGO_AURA_SAGA_SCREENSHOTS") != "" {
+		b.sleep(1800 * time.Millisecond)
+	}
+	b.shot(13, "ending")
+	b.check("ending")
+
+	// 11. Station 5: no request under /3d/aura-saga/ failed or met the version rule (check reports page errors; the counters
+	// say the files passed the rule).
+	if stale := fx.count("stale-version"); stale != 0 {
+		t.Fatalf("version rule: %d request(s) carried another build version", stale)
+	}
+	if bad := fx.unexpected(); len(bad) > 0 {
+		t.Fatalf("fixtures: requests no route answers: %v", bad)
+	}
 	b.check("end of the run")
 	t.Logf("fixture calls: %s", fx.summary())
 }
```

- [ ] **Step 2: Format check and vet**

Run: `test -z "$(gofmt -l ui/desktop_aura_saga_browser_test.go)"`

Expected: exit code 0. It prints nothing.

Run: `go vet ./ui`

Expected: exit code 0.

- [ ] **Step 3: Run the walk in a real browser**

A line that says the test was skipped means the gate variable did not reach the test.

Run: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run "^TestDesktopAuraSagaBrowser" -count=1 -timeout 10m`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`. The run takes about two minutes.

- [ ] **Step 4: Update the guide**

The file exists and is tracked. If the diff does not apply because the guide changed in the meantime, add the new section by hand at the place the diff names and change nothing else. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/assets/aura-saga/AGENTS.md b/assets/aura-saga/AGENTS.md
index 2aba587b9..8af7f4636 100644
--- a/assets/aura-saga/AGENTS.md
+++ b/assets/aura-saga/AGENTS.md
@@ -290,6 +290,35 @@ costs the effect, not the game: run the linter.
 `true` entry exists, or when the player has set `dev.v1`; it carries the "Test story" ribbon) or `false`. The first
 `true` entry hides the probe. `TestAuraSagaShelf` checks that each id has a pack folder and each listed picture exists.
 
+### Art and songs (P4)
+
+- Work folder: `C:/disposable/aura-saga-art/<story>/` holds `raw/`, `logs/`, `contact/` and the song masters. Raw PNGs,
+  FLAC masters and logs never enter the repository.
+- `assets/aura-saga/stories/<story>/art-spec.json` is the single source of art: every prompt and every processing
+  parameter (pictures 1600x900, sheets as a grid with `cellH`, `refH` and clips). The builder writes `art/`, `atlas.json`,
+  `provenance.json` and the shelf entry's `art` list and `atlas` flag; never edit those by hand.
+- Builder (Python 3.13 with Pillow), with `CODEX` set to the Codex binary (else `codex` on `PATH`):
+  `py -3.13 scripts/build-aura-saga-art.py gen <story> [ids] [--force [ids]]` (one image per Codex call, four at a time,
+  reuses raws that exist), `... build <story>` (crop, scale, clean alpha, encode WebP, check everything before writing),
+  `... contact <story>` (contact sheets in `contact/`).
+- Water level: draw it into the picture and use a variant picture per level (the probe's `ufer` and `ufer_flut`); the
+  `pegel` effect is for places without a picture (lint warns about `pegel` on a place or variant that has one).
+- Judge the contact sheets before building: no people on place pictures, nothing the player can take, no text or logos,
+  sheets without boiling frames (a restless sheet ships as a still frame, `frames: [0]`), fog and transparency inside the
+  limits the builder prints. Then judge the composites on the stage, not the sheets alone.
+- Placing sprites: the pivot is at the feet. A sprite's `x`, `y` are fractions of the 1600x900 frame; `refH` is the
+  figure's height in 900-px picture units, so `scale` 1 draws it `refH` high. A regenerated picture needs its `stand` and
+  sprite positions checked again on a composite.
+- A variant shows a person in another pose through a sprite with `hit: { "kind": "person", "id": "<person>" }` (the probe's
+  `kind_flut` in `ufer.flut`); the person then gets no automatic sprite, and the hit still opens the talk.
+- Songs: `node scripts/build-aura-saga-audio.mjs <story>` encodes the masters named in
+  `assets/aura-saga/stories/<story>/songs.json` (one entry per song with `file`, `origin` `yue2` or `synthetic`, master
+  hash, loop and level data) into `audio/<name>.ogg`; `story.json` `music` maps a cue id to that file. A changed master
+  needs `--accept-new-master <id>`; `--make-test-master <id>` renders the synthetic probe master.
+- Checks: `node scripts/aura-saga-lint.mjs <story>` reports asset findings as `assets: ...`;
+  `node scripts/test-aura-saga-assets.mjs` keeps spec, shelf, files, atlas, provenance and songs in step. Budgets: 14 MiB of
+  art and audio per story (`fantasy` 18), 75 MiB for all stories, 3 MiB of locale text per story.
+
 ### Interface texts and how locale files become shipped files
 
 - The texts of the app itself (shelf, menu, refusals, the words of the command line) are not in a pack. They are
```

- [ ] **Step 5: Write the amendments into the design document**

Nothing else in the document changes. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/docs/superpowers/specs/2026-12-04-aura-saga-design.md b/docs/superpowers/specs/2026-12-04-aura-saga-design.md
index de30d869a..1d831f5cb 100644
--- a/docs/superpowers/specs/2026-12-04-aura-saga-design.md
+++ b/docs/superpowers/specs/2026-12-04-aura-saga-design.md
@@ -64,10 +64,10 @@ Three rules keep option 1 honest:
 | JS modules | `ui/js/desktop/apps/aura-saga/*.js`, classic IIFE scripts, namespace `window.AuraSaga` (`SG`), entry `AuraSagaApp` |
 | Load order | `assets/aura-saga/modules.json` (`file`, `kind: core\|dom`), mirrored in `module-loader.js` and a Go guard |
 | CSS | `ui/css/desktop-app-aura-saga.css` (split into `-stage`, `-panels` if it grows); prefix `sg-`, scoped under `.sg-app`, chrome from `--vd-mat-*` |
-| Story packs (shipped) | `ui/3d/aura-saga/v1/shelf.json`, `ui/3d/aura-saga/v1/<story>/` with the pack files, `art/*.webp`, `art/atlas.json`, `audio/*.ogg`, `audio/manifest.json`, `LICENSE.txt` |
+| Story packs (shipped) | `ui/3d/aura-saga/v1/shelf.json`, `ui/3d/aura-saga/v1/<story>/` with the pack files, `art/*.webp`, `art/atlas.json`, `audio/*.ogg`, `LICENSE.txt` (no `audio/manifest.json`: the shipped manifest had no reader; P4) |
 | UI text and base parser words | `ui/lang/aura-saga/<16 locales>.json` (`saga.ui.*`, `saga.lex.*`) |
 | Story text, names and aliases | `ui/lang/aura-saga/<story>/<locale>.json` (`saga.<story>.*`) |
-| Sources (not shipped) | `assets/aura-saga/stories/<story>/text/de/*.md`, `art-spec.json` (every Codex prompt and reference), `yue2-songs.json`, `glossary.json`, `tone.md`; `assets/aura-saga/parser-golden/<locale>.json` |
+| Sources (not shipped) | `assets/aura-saga/stories/<story>/text/de/*.md`, `art-spec.json` (every Codex prompt and reference), `songs.json` (amended in P4 from `yue2-songs.json`: each song has an `origin`, `yue2` or `synthetic`), `glossary.json`, `tone.md`; `assets/aura-saga/parser-golden/<locale>.json` |
 | Scripts | `scripts/aura-saga-new.mjs`, `aura-saga-text.mjs`, `aura-saga-lint.mjs`, `aura-saga-sim.mjs`, `aura-saga-i18n.mjs`, `build-aura-saga-art.py`, `build-aura-saga-audio.mjs`, `test-aura-saga-*.mjs` |
 | Go package | `internal/aurasaga/` (pack reader, prompt assembly, validation, narration cache) |
 | Handlers | `internal/server/aura_saga_handlers.go`, `aura_saga_ai.go`, `aura_saga_model.go`, `aura_saga_narrate.go` |
@@ -226,6 +226,16 @@ call, four in parallel; sprite sheets as regular grids with real alpha; alpha fo
 consistency through a written description plus a reference strip; people are kept out of background paintings; raw
 PNGs stay outside the repo; `art-spec.json` records every prompt.
 
+*P4 (as built).* One builder, `scripts/build-aura-saga-art.py` (`gen`, `build`, `contact`), turns `art-spec.json` into
+the story's `art/` folder, `atlas.json`, `provenance.json` and the shelf entry's `art` list. Codex makes every picture
+and sheet; the builder only crops, scales, cleans alpha and encodes WebP (quality 80). Raw PNGs, logs and contact sheets
+stay in `C:/disposable/aura-saga-art/<story>/`, and a dry run's raws are reused so the judged art is the shipped art.
+Sheets are regular grids stored as one row of equal cells, cropped to the union of the alpha boxes, pivot at the feet;
+a sheet that boils on the stage ships as one still frame. Place pictures, the prologue and the cover show no people and
+nothing the player can take. The cover replaces the painted cover once loaded. At an ending the stage shows the picture
+`ending_<id>` when the shelf lists it, and the ending page then sits in the lower part of the stage so the panel stays
+visible; without the picture the page covers the stage as before.
+
 | Per story | Count |
 |---|---|
 | Place pictures (1600×900 WebP) | 20 (fantasy: +8 drowned variants) |
@@ -242,8 +252,10 @@ For comparison, StarTrader's budget is 58 MiB plus 4 MiB of text.
 ## 10. Audio
 
 - **Songs for key scenes:** YuE2 Studio, instrumental, three per story (theme, turning point, endings). Same pipeline
-  as Aura Drift: `yue2-songs.json` with style prompt, bpm and the hash of the FLAC master (masters stay outside the
-  repo), encoding with silence trim, baked loop crossfade, loudness normalisation and Ogg Vorbis 96 kbps.
+  as Aura Drift: `songs.json` with style prompt, bpm, `origin` and the hash of the FLAC master (masters stay outside the
+  repo), encoding with silence trim, baked loop crossfade, loudness normalisation and Ogg Vorbis 96 kbps. A song loops
+  from its baked loop at a fixed level (`SONG_LEVEL` 0.4 of the music bus) when the story's `music` map names the cue;
+  a song that cannot be loaded or decoded falls back to the procedural mood of the same cue.
 - **Otherwise:** quiet procedural music per story preset (scale, tempo, voices; modelled on `runenpfad/music.js`) and
   procedural ambience beds with timed events (modelled on `minigolf-audio-synth.js`).
 - Own volume, mute and unlock, stored in localStorage, as every other game does.
@@ -283,7 +295,7 @@ For comparison, StarTrader's budget is 58 MiB plus 4 MiB of text.
 | P1 | Core engine, pack schema, linter, simulator, and a six-place test story that exercises all five mechanics, one AI window and one AI persona | approval | — | about 14 |
 | P2 | Stage, UI, procedural audio, saves, registration, UI and parser words in 16 locales | P1 | P3, P4 | about 18 |
 | P3 | Server AI, narrator, config, model picker | P1 | P2, P4 | about 12 |
-| P4 | Asset pipeline (Codex art, atlas, WebP, YuE2 encoding) proven on test-story art | — | P2, P3 | about 7 |
+| P4 | Asset pipeline (Codex art, atlas, WebP, YuE2 encoding) proven on test-story art. Done: the probe's art (12 pictures, 4 sheets) and one synthetic song ship | — | P2, P3 | about 7 |
 | P5 | Vertical slice: one complete story in German with real art, music, AI and narrator | P2–P4 | — | about 12 |
 | Gate | The user plays the slice: feel, prose, AI interludes, a run without AI, timing | P5 | — | — |
 | P6 | Stories 2–5, one work stream per story | gate | each other | 4 × 11 |
```

- [ ] **Step 6: Run everything once more**

This is the state the phase is handed over in.

Run: `npm run test:aura-saga`

Expected: exit code 0 and 372 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

Run: `node scripts/aura-saga-lint.mjs probe`

Expected: exit code 0.

- [ ] **Step 7: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add -f ui/desktop_aura_saga_browser_test.go assets/aura-saga/AGENTS.md docs/superpowers/specs/2026-12-04-aura-saga-design.md
git diff --cached --name-only
git commit -m "test(aura-saga): browser walk through cover, pictures, sprites, song and ending panel; guide and design amendments" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/desktop_aura_saga_browser_test.go assets/aura-saga/AGENTS.md docs/superpowers/specs/2026-12-04-aura-saga-design.md
```
