# AuraSaga P5 — Interface Contract and Build Notes

Part of the plan `2026-12-09-aura-saga-p5-00-overview.md`. Phase 5 of `docs/superpowers/specs/2026-12-04-aura-saga-design.md` (section 13): one complete story in German with real art, music, AI and narrator. Earlier contracts: the plans of phases 2, 3 and 4 (`docs/superpowers/plans/2026-12-05-aura-saga-p2-contract.md`, `…-p3-00-overview.md`, `2026-12-09-aura-saga-p4-contract.md`).

The story itself is specified in `2026-12-09-aura-saga-p5-treatment.md` (German, binding for pack and text; its style rules are in `2026-12-09-aura-saga-p5-style-guide.md`). This contract holds the decisions, the engine and tool changes, and the authoring rules that the engine makes necessary.

Sections 0 to 8 are the contract the code of this plan was built against. Section 9 holds the build notes: what the build settled or changed, and the known gaps. **Where section 9 or the code in the task files differs from sections 0 to 8, section 9 and the code win.** Section 10 is the record of the dry run.

## 0. Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | The slice story is "Das siebte Jahr", id `fantasy`, German only (`de`), on the shelf as a player story. The probe stays as `shelf: "dev"`, hidden from players (existing rule in `flow.js`). | Design 13 and 14.2. |
| D2 | Story text moves out of `ui/lang/`: compiled tables go to `ui/3d/aura-saga/v1/<story>/text/<locale>.json` (the probe's too). The UI tables `ui/lang/aura-saga/<locale>.json` stay. | The server's i18n loader (`internal/i18n/i18n.go:93-128`) merges every JSON under `ui/lang/` by basename into one global table per locale. The login page gets that whole table (`server_routes_ui.go:139-151`, `uiTemplateData` → `setTemplateDataJSON(data, nil)`), and so does `GET /api/i18n` without sections. Five stories in 16 locales would add about 2 MB per locale there. P3 contract 12.1 asked for this decision before P5. `/3d/` is served by the same versioned handler (`assets_handlers.go:131-158`: 409 on a wrong `v`, immutable with `v`) and shipped by `assets/web-assets.json:5`. |
| D3 | A story table is capped at 512 KiB of bytes on disk. The compiler checks it (new). The server: `storyMaxTableBytes` 1 MiB → 512 KiB. The client: a separate `MAX_STORY_TABLE_CHARS = 524288` next to the UI cap, which stays 262144. The 3 MiB text budget per story (all locales) stays. | Today: three numbers (client 262144 characters for both tables, server 1 MiB, P2 contract 450 KB) and no compiler cap. N UTF-8 bytes decode to at most N UTF-16 units, so the client cap never fires on a table the compiler accepted. Amends P2 contract :954 and :1168, P3 contract 2.1 (:137-141), P4 contract 8.2 (:404-405). |
| D4 | An unlearned word never shows its member id. **DOM views render word segments:** the ending page, the journal and the Schwellenbuch records show an unlearned word as a glyph canvas (as the log does) and a learned word as its gloss. **Plain text:** only the canvas stage card stays plain. `text.js` `plain(segs, opts)` takes `opts.unknown`; the default is `…`. The narrator is unchanged: the server drops an unknown word on purpose (`internal/aurasaga/text.go:80-84`). **Authoring rule:** a marker stands where the sentence survives without it, after a carrier noun and a colon or as an apposition (`ein Zeichen: [[word:flutworte.licht]]`). | `text.js:85-91` prints `‹<id>›` into epilogue and journal. Records are not resolved at all today (`ui-panels.js:185-189`). A UI string inside an authored sentence breaks its grammar. The key `saga.ui.word.unknown` already exists in all 16 tables and serves the panel and aria labels; no new key. |
| D5 | **Glyph art without a schema change.** If the story's atlas has a sheet `glyphs_<set>` with at least as many frames as the set has members, an unlearned word of that set is drawn as frame *i* for member *i*, in the order of `story.sets.<set>`. Otherwise the procedural rune of P2 stays. **Mechanics:** `stage-paint.js` `glyph()` gets an art handle through a session setter. The play start preloads the sheet. Log and panel glyphs repaint once it has loaded. Existence is tested with `art.info`. The ink tint uses `source-in`. | The bible asks for a glyph atlas (P4 contract :39 deferred it to P5). `art.sheet()` is asynchronous (`art.js:145-162`). The art instance lives in `flow-play.js:518`. |
| D6 | **Songs.** Three songs from YuE2 Studio on this machine, driven through its MCP endpoint `http://127.0.0.1:8791/mcp`: `schwellenlied`, `stillflut`, `gezeitengrund`. **Request:** local YuE2, instrumental (`lyrics: ""`), `cot: "full"`, `duration_seconds: 360` (the model's own budget), FLAC. A lower cap cuts the piece off; YuE2 Studio reports such a piece as truncated. **Masters:** FLAC 24-bit in `C:/disposable/aura-saga-art/fantasy/songs/` (take2: 242, 251 and 266 s). **Record:** `songs.json` records `origin: "yue2"`, `licence: "unverified"`, the style and the hashes. Its key set is fixed by `build-aura-saga-audio.mjs` (`ENTRY_KEYS`), so the seeds and the library song ids are recorded in section 3 of this contract. **Encoding:** 80 kbps, done in the scratch worktree: 6.5 MiB for all three songs, each at -16.1 LUFS (D7 budget). | The first takes, made at a 120 s cap, were truncated; the author asked for the cap to be raised, and YuE2 Studio can be driven through its local MCP endpoint. |
| D7 | **Art as in P4:** Codex through `scripts/build-aura-saga-art.py`, raws in `C:/disposable/aura-saga-art/fantasy/`. **Contents:** 38 pictures (treatment 11) and 17 sheets. Variants are drawn with `ref` to the dry picture. **Budget:** the `fantasy` budget is 18 MiB for art and audio (`test-aura-saga-assets.mjs:11`). The songs take 6.5 MiB (measured, D6), which leaves about 11.5 MiB for 38 pictures and 17 sheets. At the probe's average of 106 KB the art takes about 6 MiB. The art task measures the total and fails at 18 MiB. **Built:** art 11 133 235 B at WebP quality 60 plus audio 6 862 805 B (section 9, items 1 and 16). | Design 9; P4 builder and recipe. The tech review estimated the budget; the build measured it. |
| D8 | **The water is painted, never overlaid.** The eight flooded places have their own pictures; `schwellenhaus` and `markt` also have a knee-deep picture. The other knee-deep stages change text, `ambience`, `grade` and sprites (`fische`, `naar_umrisse`). There is no `pegel` waterline band over a painting. | P4 finding: the procedural band looks crude over paintings. The story review I8: the knee-deep stage must be seen. |
| D9 | **Two hidden clocks**, each a `once: false` rule (one firing per player command): `stunde` (+1 per command, not after `ende`) and `sturmzeit` (+1 per command in chapter `sturm`). **Tide:** floors at `stunde` 14/28/42; Pegel 4 and 5 come from the beats `ebbe` and `sturm`; Pegel 6 and 7 at `sturmzeit` 15 and 28. **Ending:** `wilde_flut` at `sturmzeit` 40 or `stunde` 135. All values are in treatment 3.4. | AGENTS "Give every story a clock". Story review C3/I4: the storm keeps its own time, so the climax is never empty or locked out. |
| D10 | **No counters for words or evidence.** Gates test facts: seven `inSet` for `tor`, flags for the three proofs, and `any` of `all` pairs for "two proofs". **The only hidden meters besides the clocks:** `naehe` (each source once, guarded by a flag) and `nachbarn` (window bundles). | Story review I1/I2 and tech review Critical 2: `add` is not idempotent, and topics repeat by default (`pack.js:65`). |
| D11 | **Lir speaks no Arrun.** Her topics have `lines: 0` and play a beat, so they render as narration and never carry her name label (`dialogue.js:77`, `ui-log.js:192`). The schema refused `lines: 0` for topics; Part F allows it when the topic's `do` plays a beat. **No free talk:** Lir has no persona in `ai.json`. The window `lir_zeichen` describes her in its brief and never invents Naar words. | Story review I10. |
| D12 | **AI stays out of the plot.** No AI bundle touches a key flag; bundles move only `naehe` and `nachbarn` by 1. AI secret gates use only `flag:`, `beat:` and `topic:` (`internal/aurasaga/gate.go:8-27`). | Design 7. |
| D13 | **New engine rule: `move` ends a talk.** `rules.js` `move` sets `draft.talk = null` and emits the talk-off event. Without it, a beat that moves the player during a talk (`ebbe` from Odalys's topic, `fund_tuer`, `wohin_*`) leaves the player talking to someone in another place (`triggers.js:57-73`, `world.js:102-110`, `commands.js:168-171`). | Tech review Important 8. A small core change, tested in the engine suite. |
| D14 | **Scripted walkthroughs.** Every ending, every branch option and the special cases of treatment 13 get a walkthrough in `scripts/test-aura-saga-fantasy.mjs` (chain). The simulator runs as evidence; `search incomplete` is expected. | AGENTS "one scripted walkthrough per ending"; a 21-place story is too big for the search. |
| D15 | **Linter and asset checks:** a cap of 160 words per ending line, in `checkWords`; window sprites in `usage()` of `aura-saga-assets.mjs` (rule 3 then requires them in the atlas); shelf `endings === story.endings.length` in `checkAssets`. **Dropped after the reviews:** `fallbacks >= instances` (already a schema error, `pack-schema.js:546-550`) and window `images` (already `checkAssets` rule 1). | Tech review Q4. |
| D16 | **Docs are corrected where the code differs:** `[[word:<set>.<member>]]` (bible, design), variant `text` is boolean (design 4), `pegel` is a story effect id (AGENTS), no `chronicle` effect and no `slot … count` condition (design 4). The text path changes (D2) in root `AGENTS.md:223`, `assets/aura-saga/AGENTS.md:13,27,225,333-335` and the app `AGENTS.md:131,134`. The D4 authoring rule and the rules of section 2 go into `assets/aura-saga/AGENTS.md`. | Gap analysis section 4; tech review Q1, Q7. |
| D17 | **Browser smoke** walks the fantasy story: the shelf with its cover and no probe, the prologue with its song, a place with Lir's sprite, a drowned variant (state injected through the save), and an ending panel with a glyph in the epilogue. The probe walk stays behind the dev flag. | Design 12; P4 smoke as template. |
| D18 | **Deploy and gate.** The first deploy to aurago-test is part of the acceptance. **Live checks with a real model:** the windows, including the AI choosing a window picture (`windows.json` `images` on `fund_wasser` and `packen`; P4 contract :40 deferred it to P5) and whether bundle ids carry enough meaning (P3 12.2). **Then the gate:** the user plays the slice (design 13 "Gate"). | P2–P4 lesson. |
| D19 | **Out of scope:** translations (P7); stories 2–5 (P6); a quiet-turn planner for windows (P3 12.5); hiding `ai.json` from players (P2 16.4, a known limit); the `{ending}` condition (stays false, documented); sprite motion paths (frames carry the motion); `lazy` sheets (P4 :40; 17 sheets fit one atlas under `MAX_SHEETS` 32); multi-pose people beyond Lir's two sheets. | Keep P5 to the slice. |

## 1. Engine and tool changes

### A. Story text next to the pack (D2, D3)

**Code:**
- `scripts/aura-saga-text.mjs:4,131`: the output path becomes `ui/3d/aura-saga/v1/<story>/text/<sourceLocale>.json`.
  A new 512 KiB check runs on the bytes of the written JSON.
- `ui/js/desktop/apps/aura-saga/net.js:88-95`: `storyTable` → `/3d/aura-saga/v1/<story>/text/<code>.json`.
  `LANG_BASE` (:7) stays for `uiTable`.
- `ui/js/desktop/apps/aura-saga/i18n.js:9`: `MAX_TABLE_CHARS` stays for UI tables. The story tables (:98) use the
  new `MAX_STORY_TABLE_CHARS = 524288`.
- `internal/aurasaga/story.go:16` (`storyMaxTableBytes = 512 << 10`) and :215 (the path).
- `scripts/aura-saga-lint.mjs:86-89,548`.
- `scripts/aura-saga-new.mjs:95,118-119`: the scaffold writes the table inside the new pack folder.
- `scripts/aura-saga-test-kit.mjs:196-198,211`: `readTable` throws on a missing file instead of returning `{}`.
- `git mv ui/lang/aura-saga/probe/de.json ui/3d/aura-saga/v1/probe/text/de.json`, content unchanged.

**JS tests:** `test-aura-saga-ai.mjs:435,595`, `-compile.mjs:119`, `-dom.mjs:301`, `-flow.mjs:12,22`,
`-i18n.mjs:70,106`, `-lint.mjs:10,151-153`, `-new.mjs:58-64`, `-probe.mjs:10`, `-scene.mjs:19`, `-sim.mjs:8`,
`-store.mjs:24,64`, `-assets.mjs:56-61`.
- The asset suite fails when a shelf story has no `text/` folder; today `dirBytes` returns 0 for a missing folder,
  so the check passes forever.

**Go:**
- `ui/desktop_aura_saga_test.go:20,161-197`: `TestAuraSagaProbeLocaleFolder` checks the new folder.
- `ui/desktop_aura_saga_browser_test.go:619-630`: `loadAuraSagaProbeText` reads the new path.
- `internal/aurasaga/story_test.go:104-105` and `text_test.go:12`: the MapFS fixtures.
- **New guard `TestAuraSagaStoryText`:** each `ui/3d/aura-saga/v1/<story>/text/` holds `de.json` alone or all 16
  locales. Every key starts with `saga.<story>.`. Each file is at most 512 KiB. With 16 locales, the key sets are
  equal. It takes over the 16-locale rule of `TestTranslations_AllLanguageFilesExist`, which no longer sees story
  folders.

### B. Words: segments, plain text and glyph art (D4, D5)

**Plain text (`text.js`):** `plain(segs, opts)` with `opts.unknown` (default `…`). `text.js` stays under the
700-line limit (`ui/desktop_aura_saga_test.go:21,136`).

**DOM views render segments:**
- `ui-page.js:132-142`: ending title and lines;
- `ui-panels.js:40-44,178`: the journal;
- `ui-panels.js:185-189`: records, which are resolved through segments for the first time.

An unlearned word becomes `stage-paint.glyph()`, as in the log; a learned word becomes its gloss. `flow-play.js:69-72`
hands segments to the page. The stage card (:283) keeps `plain`.

**Glyph art:**
- `stage-paint.js:559-608` `glyph(canvas, setId, memberId, look)` uses the session art handle
  (`stagePaint.setArt(art)`, set in `flow-play.js` next to :518) when `art.info('glyphs_' + set)` exists with
  `frames.length >= members.length`. Otherwise it draws the P2 rune.
- At play start, `art.sheet('glyphs_' + set)` is preloaded for each set. When it resolves, log and panel glyphs
  repaint.

**Tests:**
- update `test-aura-saga-text.mjs:106`, `test-aura-saga-probe.mjs:136`, `test-aura-saga-flow.mjs:78`,
  `test-aura-saga-ui.mjs:39`;
- new cases in `test-aura-saga-text.mjs` (`opts.unknown`) and `test-aura-saga-dom.mjs`: a pack with and without the
  glyph sheet; a journal and an ending page with an unknown word show a canvas and no id.

### C. Linter and asset checks (D15)

- `aura-saga-lint.mjs` `checkWords` (:318-347): each `ending.<id>.<n>` at most 160 words. Count the lines as
  `pacing.js:230-238` does.
- `aura-saga-assets.mjs` `usage()` (:69-87): window sprites count as used sheets.
- `aura-saga-assets.mjs` `checkAssets`: the shelf `endings` equals `story.endings.length`.
- Tests:
  - the asset negatives go in `test-aura-saga-assets.mjs`;
  - the word-cap negative goes in `test-aura-saga-lint.mjs`.

### D. Docs (D16)

The corrections of D16 go into the files named there. `assets/aura-saga/AGENTS.md` also gains:
- the D4 marker rule;
- the authoring rules of section 2;
- the clock pattern with a second clock for a final act.

### E. `move` ends a talk (D13)

- `rules.js:153`: after `world.enter`, `draft.talk = null`, plus the same talk-off event that `leave` emits.
- Test in the engine suite:
  - a topic whose `do` plays a beat with a `move` choice ends in the target place with no talk open;
  - a beat without `move` leaves the talk open.
- GitNexus impact on the `rules.js` effect function before the edit.

### F. Silent topics (D11)

- `pack-schema.js` `checkDialogue` (:491): a topic's `lines` may be 0, but then its `do` must contain a `beat`
  effect ("a topic with no lines must play a beat"). The runtime already handles 0 (`dialogue.js:75`, `pack.js:66`).
- The linter requires no line keys for a silent topic, only its label.
- Tests in the schema suite (0 with a beat passes, 0 without a beat fails, -1 fails) and an engine case (the beat
  plays, no speaker line is logged).
- Impact: `checkDialogue` LOW (one caller, `run` → `check`).

## 2. Authoring rules the engine makes necessary (both reviews)

- **No absolute `setMeter` in beats or choices.** A raise is a guarded rule: `all[seen beat:x, {meter: tide, lte:
  k-1}] → setMeter k`. `setMeter` is absolute and would lower a higher tide (`rules.js:73-81`).
- **Every `advance` belongs to exactly one beat** of the chain. The Pegel-7 rule's advance is guarded with
  `{chapter: sturm}`.
- **File order in `rules.json`:**
  1. the clocks;
  2. tide floors in ascending order;
  3. the chain rules in chain order;
  4. the council outcomes (`rat_*`), before the `sturm` rule;
  5. warning rules;
  6. the climax and the ending rules;
  7. the epilogue journal rules, before the ending rules they precede.
- **Lir's presence conditions:**
  - `schwellenhaus`: `all[seen beat:fund, not record lir]`;
  - `tam`, `rathalle`, `lager`: `all[flag lir_<wahl>, not chapter sturm]`;
  - `siel`: `all[chapter sturm, not flag lir_mit]`;
  - `schrein` and `grund`: `flag lir_mit`.

  A variant that declares `people` repeats Lir's entry. Windows and verbs that need Lir present repeat her
  condition, because there is no "person present" condition.
- **Variants:** `flut` is listed before `nass` (first match wins, `world.js:10-17`). A variant that declares `things`
  or `people` replaces the base list.
- **Custom exit `boat`** needs the text keys `exit.boat.name` and `exit.boat.alias`.
- **`warten` and `singen`** need a things entry with the same id (`engine.js:68-70`). `warten` has a case without
  `when`. `singen` has a default case gated by `inSet licht`, or the verb disappears (`commands.js:106-114`).
- **There is no `lesen` verb.** Reading is a `look` case.
- **Seen keys** use the tree ids: `topic:lir.zeichnung`, `topic:tam.eintrag`, `topic:odalys.rat`, `beat:fund`.
- **Window `reads`** use `meter:`, `flag:`, `slot:`, `set:`, `record:`, `item:` and bare
  `place`/`chapter`/`phase`. There is no `phase:` prefix. An enter window does not read `place`. `fund_wasser` puts
  each place's own threshold into one `when` (`any[all[at X, tide ≥ k]…]`).
- **The idle path:** forced beats put the engine into choose-only mode. Every choice beat has one choice without
  `when` or `cost`.
- **Endings:** every ending is reached through `set ende` + `set wahl_<ende>`, a `trek_*` beat and the epilogue
  journal rules. That includes `wilde_flut`, whose rule sets `ende` and `wahl_wilde_flut` and then follows the same
  path. Ending lines have no conditions.

## 3. Art and songs

- **Art:** `assets/aura-saga/stories/fantasy/art-spec.json`, 38 pictures and 17 sheets. Prompts are written in
  English from the finished German text, so every thing the text names is in the picture.
- **The glyph sheet** `glyphs_flutworte` has `grid [4,2]`, `frames: 7`, `pivot: center` and a clip `idle`
  (`build-aura-saga-art.py:195-213`).
- **Judging the art:**
  - contact sheets;
  - composites with sprites on the stage;
  - real stage screenshots for the prologue, one knee-deep place, one flooded place and one ending.
- **Songs:** `assets/aura-saga/stories/fantasy/songs.json` with the three take2 masters (D6), encoded by
  `scripts/build-aura-saga-audio.mjs` at `kbps: 80`.
- **Story music map:** `story.music` maps `schwellenlied`, `stillflut` and `gezeitengrund` to `audio/<id>.ogg`.
- **How to make the songs again** (YuE2 Studio, `song_create` with local YuE2, `cot: "full"`, `lyrics: ""`,
  `duration_seconds: 360`, FLAC; the style strings are those in `songs.json`):

| Song | seed | lm_seed | library song id | master | Ogg |
|---|---|---|---|---|---|
| `schwellenlied` | 633412592 | 2961306276 | 01a25aff-bcc7-72aa-8788-db79b1ddeb06 | 242.0 s | 2 163 592 B |
| `stillflut` | 2929171789 | 3021049314 | 01a25b02-260f-735a-a459-602bf1ace122 | 251.2 s | 2 196 526 B |
| `gezeitengrund` | 3031413430 | 2919051529 | 01a25b04-c3c7-759b-b4d5-4f2074881cf4 | 265.8 s | 2 502 687 B |

  The masters are kept in `C:/disposable/aura-saga-art/fantasy/songs/masters/<id>.flac` (never committed).

## 4. Tests and checks

- **`scripts/test-aura-saga-fantasy.mjs`** (new, in the chain) runs all walkthroughs of treatment 13 through the
  engine API that `test-aura-saga-probe.mjs` uses:
  - `loadCore`, `SG.pack.build`, `SG.engine.start/apply`;
  - commands `go:`, `use:x>item`, `talk:`, `topic:`, `leave`, `choose:`, story verbs;
  - windows through `SG.director.pickFallback` and `SG.engine.applyOption`.
- **The idle walk** takes the first choice and answers windows. It asserts `wilde_flut`, `sturmzeit ≥ 40` or
  `stunde ≥ 135`, and the beat order.
- **The trap check** is its own breadth-first search over `SG.world.exits` with the `open` and cost filters. It
  clones a started state with `tide = 7` and chapter `sturm`, once with `boot` false and once with `boot` true. The
  goal is a place whose current variant is not a flood variant. `schrein` and `grund` count only with `boot`.
- **Chain additions:**
  - `node scripts/aura-saga-text.mjs fantasy --check`;
  - `node scripts/aura-saga-lint.mjs fantasy` (0 errors);
  - `node scripts/aura-saga-sim.mjs fantasy --walks 300 --max-states 3000` (replays `routes.json` as proof of the endings, then walks; `search incomplete` is expected, exit 0).
- **Asset suite:** fantasy art, atlas, provenance, songs and the budget (D7).
- **Go:** `TestAuraSagaStoryText` (new), `TestAuraSagaShelf` with the fantasy entry, and the moved probe tests.
- **Browser smoke:** D17.

## 5. Security and hygiene

As P4 section 10:
- Codex runs only in the work folder, with stdin closed.
- Prompts carry no user name, project name or repository path.
- No raw PNG, FLAC master or log goes into the repository.
- YuE2 Studio is driven only through its local MCP endpoint, and its library songs are not deleted.
- Everything shipped is made here and recorded in provenance and `songs.json`.

## 6. Task layout (as built)

Seven tasks, each a task file of the plan, in the order that builds and tests at every step:

| Task | Part | Content |
|---|---|---|
| 1 | A | Story text next to the pack: `ui/3d/aura-saga/v1/<story>/text/`, a 512 KiB cap, the new Go guard `TestAuraSagaStoryText` |
| 2 | B | Unknown words as glyphs in the ending page, the journal and the records; `plain(segs, opts)`; glyph art from a sheet `glyphs_<set>` |
| 3 | C, D, E, F | The checks (ending-line cap, window sprites, shelf endings), `move` ends a talk, silent topics, the guard fixes and the guide corrections |
| 4 | story | The story "Das siebte Jahr": the pack, about 14,400 words of German, the compiled table and three songs |
| 5 | story tests | The simulator's routes, `routes.json` and the walkthrough suite of the story |
| 6 | art | The art spec and the 55 pictures and sheets, `pictureQuality`, the shelf entry, the placement and `stand` scale, the lint in the chain |
| 7 | D17 | The browser smoke of the story, and the two UI fixes the German text needed |

The contract planned ten tasks (pack in two halves, AI texts, art, songs, shelf and chain, smoke). The build cut them differently: the story is one task (pack, text and songs depend on each other and are checked together), and the art task also holds the shelf entry and the figure placement, because the placement was set on the finished pictures.

## 7. Impact analysis (GitNexus, index at 931b0315a, 3 commits before the base of this plan; none of the 3 touches AuraSaga)

| Symbol | Risk | Real callers (name collisions in other apps removed) | Consequence |
|---|---|---|---|
| `text.js` `plain` | HIGH (15 direct) | `flow-play.js` `plainOf`, `ui-panels.js` `plainOf`, `aura-saga-sim.mjs` `textWords`, `test-aura-saga-flow.mjs` `plainText`, tests text/probe/ui. The `beyond` hits are another app's own `plain`. | The second argument is optional. The default changes from `‹id›` to `…`, so the four asserting tests and the sim word count change in the same task. |
| `stage-paint.js` `glyph` | CRITICAL (39 direct) | `ui-log.js` `wordNode`, `ui-panels.js` `wordsBody`, `test-aura-saga-stage.mjs`. The other 36 are `glyph` helpers of infra and docker-manager. | The signature stays the same; the art comes in through a setter. Without art, the P2 rune is drawn byte for byte as before (the stage test proves it). |
| `rules.js` `applyOne` | CRITICAL (via `apply`, depth 2) | `apply` → engine, triggers; the suites engine, probe, rules, stage, ui. The depth-2 files of other apps are collisions on `apply`. | Only the `move` case changes. The engine, probe and rules suites run in full. |
| `story.go` `Loader.Text` | LOW (6) | narrate and ai handlers | Only the path and cap change. |
| `net.js` `storyTable` | UNKNOWN; text search: `i18n.js:98`, `test-aura-saga-dom.mjs:301,312,319` | — | The path changes; the dom test is updated. |
| `aura-saga-test-kit.mjs` `readTable` | MEDIUM (6) | the suites lint, probe, scene, sim, store (`serveTables`) | It throws on a missing file. Every caller passes the new path. |
| `aura-saga-lint.mjs` `checkWords` | LOW | `lintFiles` | — |
| `aura-saga-assets.mjs` `checkAssets` / `usage` | LOW | `lintStory`, the asset suite | — |

## 8. Amendments to earlier documents

| Document | Change |
|---|---|
| P2 contract :954, :1168 | Superseded by D2 and D3. |
| P3 contract 2.1 (:137-141) | Superseded by D2 and D3. |
| P3 contract 12.1 | Settled by D2. |
| P3 contract 12.2 | Checked live (D18). |
| P4 contract :39-41 | Glyph atlas: done in D5. Window pictures: D18. `lazy` sheets: D19. |
| P4 contract 8.2 (:404-405) | The text budget path changes with D2. |
| design document and story bible | The corrections of D16, and the ending matrix of treatment 8.1 as the reference for "every ending gains and costs". |

---

## 9. Build notes (these win over sections 0 to 8)

A finished part sometimes had to settle a detail the contract left open or got wrong. Items 1 to 9 are the deviations known when the code was handed over; items 10 to 16 were found by reading the code against the contract. Read the code in the task files for anything not listed.

### 9.1 Deviations the build made

1. **`pictureQuality` in the art spec (D7).** `art-spec.json` gains an optional top-level `pictureQuality`, an integer
   40..95, default 80. `build-aura-saga-art.py` validates it and passes it to the WebP encoder of the pictures (sheets keep
   their own settings). `fantasy` uses 60: at 80 the art did not fit the 18 MiB story budget together with the songs. Built:
   art 11 133 235 bytes (55 WebP files plus `atlas.json` and `provenance.json`) and audio 6 862 805 bytes, 17 996 040 bytes
   together, 878 328 bytes below the budget of 18 874 368. The contract guessed about 6 MiB of art at the probe's average
   of 106 KB per file; the real average is 202 KB.
2. **Tam's sheet is `tam_liegt`.** A sheet id must not equal a place picture id, and `tam` is the picture of Tam's hut.
   `people.json` names `tam_liegt`; `lir`, `lir_singt` and the other sheets keep the id of the person.
3. **`stand` entries may carry `scale` and `flip`.** `scene.js` `spritesOf` reads `scale` (0.2 to 3, default 1) and `flip`
   (only `true` counts, default `false`) from a place's `stand` entry for the person's automatic sprite. Without them
   nothing changes. A variant's `stand` is still not read (as before). The places of `fantasy` use it to size every figure to
   its picture (Lir 1.2 to 1.9, Wenna 0.65, Tam 1.6).
4. **Story routes.** `assets/aura-saga/stories/<story>/routes.json` (or `--routes <file>`) is replayed by
   `aura-saga-sim.mjs` as proof of endings. A route names its commands and may list the windows it meets (`windows`: window id and
   option id, in the order shown). A route with a `windows` list is strict: the n-th window shown must be the n-th entry, its option must exist
   in the fallback shown, and an entry with an unknown key is refused. A route without the list takes the first option of each fallback. The chain runs
   `aura-saga-sim.mjs fantasy --walks 300 --max-states 3000`; `search incomplete` is expected for a story of this size and
   is not an error.
5. **Pack gating from the prose review.** Sela's topic `lir` needs the record `lir` (she cannot ask about a child the
   player has not met). The warming use of `herd_tam` and `herd_rathalle` needs `lir_verstecken` and `lir_rat`.
6. **The probe is hidden from players.** The public `fantasy` shelf entry is first (`shelf: true`, `order: 1`); the probe
   stays `shelf: "dev"`. Three Node tests (`ai`, `assets`, `flow`) pick the probe by id instead of taking the first entry.
   The probe's browser smoke selects the probe cover with ArrowRight. The dev flag is the localStorage key
   `aurago.desktop.aura-saga.dev.v1` = `1`.
7. **Tagline.** "Sechs Jahre Land, ein Jahr Wasser, und keiner sieht den anderen." (the flood comes every seventh year).
8. **UI.** A long German exit name gets `sg-exit-to--long` (longest word of 10 or more letters) or `sg-exit-to--longer`
   (13 or more) and a smaller font. On the shelf a focused cover becomes the selected one (`focusin`), so Enter opens the
   cover that has the focus.
9. **Two browser smokes.** The fantasy smoke is its own file, `ui/desktop_aura_saga_fantasy_browser_test.go`
   (`TestDesktopAuraSagaBrowserFantasy`); the probe smoke stays in `ui/desktop_aura_saga_browser_test.go`.

### 9.2 Further deviations found in the code

10. **The glyph art setter.** The contract names `stagePaint.setArt(art)`. The code has `stagePaint.setGlyphSource({ art, pack })`
    (the pack gives the member order of each set) and `stagePaint.repaintGlyphs(root, look)`, which `flow-play.js`
    `loadGlyphArt` calls when `art.sheet('glyphs_<set>')` has loaded. A set without a sheet that has a frame per member keeps
    the procedural rune.
11. **`plain` default.** `plain(segs, opts)` prints `…` for an unknown word when `opts.unknown` is missing; `flow-play.js`
    `plainOf` passes no option after the review of part C (the first version passed the UI string `saga.ui.word.unknown`).
12. **Ending-line cap.** `ENDING_LINES_MAX = 12` and `ENDING_WORDS = 160` in `aura-saga-lint.mjs`; a missing line key ends the
    count, as in `pacing.js`.
13. **More guards than the contract lists.** `TestAuraSagaStoryText` fails on unreadable data and `TestAuraSagaStoryTextCatchesBrokenData`
    breaks a temporary copy once per rule; the shelf guard compares `endings` with `story.json`. These came from the review
    commit that is folded into Task 3.
14. **Task layout.** The contract's draft layout (ten tasks) became seven (section 6). In the scratch worktree the walkthrough suite
    was committed before the pack it reads; the plan puts the pack first (Task 4) and the suite after it (Task 5).
15. **The chain.** `npm run test:aura-saga` gained `node scripts/test-aura-saga-fantasy.mjs`, `node scripts/aura-saga-text.mjs fantasy --check`,
    `node scripts/aura-saga-lint.mjs fantasy` and `node scripts/aura-saga-sim.mjs fantasy --walks 300 --max-states 3000`
    (the contract named the simulator without options).
16. **Story size.** 21 places, 8 people, 26 beats, 47 rules, 4 windows, 5 endings, 514 text keys (108 724 bytes, a fifth of the
    512 KiB cap), about 14 400 words; 38 pictures and 17 sheets; three songs of 242, 251 and 266 seconds at 80 kbps.

### 9.3 Known gaps (open, not done)

- **No `lang` on the app root.** `hyphens: auto` in the exit key style needs a language on the element, so the browser does not
  hyphenate; the size classes of item 8 carry the fit.
- **The rule "a public story hides dev stories" is proven only by the browser smoke.** No Node suite asserts it.
- **Most routes do not pin their window answers.** Only the routes that need a particular answer carry a `windows` list; the
  others take the first option of each fallback (item 4).
- **Shelf listeners accumulate across re-renders until dispose.** This is the pattern the shelf had before this phase; the new
  `focusin` listener follows it.
- **The probe's browser walk has a timing-dependent check** (step 6c: `busy mark while the intent is asked`). The fixture answers `/ai/intent` at once, so the busy mark can be gone before the poll sees it; the walk failed there in 2 of about 7 dry-run runs. The check is older than this phase and was not changed; Task 7 runs the probe walk up to three times. A delay in the fixture's intent answer, as `ai/talk` has, would fix it.
- **The songs are `licence: "unverified"`** (YuE2 output); the decision about shipping them belongs to the author.
- **Acceptance (D18) is open:** the first deploy to the test server, the live checks of the AI windows with a real model, and
  the play-through by the author.

---

## 10. Dry run of the plan (2026-12-09)

The seven task files were replayed by a script that reads only their Markdown: it wrote every `File:` block, applied every `diff` block with `git apply`, ran every `Run:` command in order and compared the result with its `Expected:` line. The replay ran in a fresh worktree at `391336ae9` (the code was built on `be2246bfa`; the one commit in between is a docs-only commit of another project), with a real copy of `node_modules`. Commit steps were not executed; the script checked that every changed file is named by one (the harness itself committed once per task, only to be able to resume from a checkpoint). The replay ran in three passes: the first time on the Markdown as first assembled, the second time on the final Markdown with the measured `PASS` counts written into it (Tasks 1 to 4 in one pass; Tasks 5 to 7 again after the last change to a diff, see below).

Result:

- **53 of 53 commands gave what the plan expects.** The 18 commands that must fail failed (the red steps and the refusals), each for the reason its step names: the story-text checks cannot find the moved table (`compile`, `probe`, `lint`, and `go test ./internal/aurasaga`: `TestTextFallsBackKeyByKey`); the three glyph suites fail on their first new check (`plain joins segments`, the glyph sheet, unknown words in the ending page, the journal and the records); the four check suites each fail on their new negative (`a window sprite sheet that the atlas lacks`, `an ending line over 160 words`, `a move in a beat choice played from a topic ends the talk`, `topic lines: 0 needs a beat effect`); the story does not exist (`aura-saga-text.mjs fantasy --check` and the lint refuse it); the simulator suite cannot import `checkRoutes`; the scene suite lacks `scale` and `flip`; the builder refuses an unknown story; the UI suite lacks the exit size classes.
- **All 67 `diff` blocks applied** without change, and 21 `File:` blocks were written.
- **The compiled table, the songs and the art came out as recorded.** `aura-saga-text.mjs fantasy` wrote `de.json` of 108 724 bytes with 514 keys (sha256 `b735e0ce`). The song tool encoded the three Ogg files from the masters (2 502 687, 2 163 592 and 2 196 526 bytes) and left `songs.json` unchanged. `build` printed `built 38 pictures, 17 sheets, 11133235 bytes`; all 55 WebP files, `atlas.json` and `provenance.json` equal their recorded sizes and hashes, each raw equals the hash recorded in provenance, and the shelf list equals the 55 names. With the songs the story takes 17 996 040 bytes of the 18 874 368 of the budget.
- **The replay equals the built code:** 132 changed or new files in the scratch worktree, the same 132 in the replay, no difference in content (line endings set aside), the 58 binaries (55 WebP and 3 Ogg) equal by SHA-256, and no changed file that a commit step does not name.
- **`npm run test:aura-saga`** printed 373, 375, 382, 382, 419, 420 and 422 lines that start with `PASS` after Tasks 1 to 7 (Task 4 adds no suite to the chain; Task 5 adds the fantasy suite with 33 and the simulator suite with 4; Task 6 adds one scene case (the lint prints no `PASS` line); Task 7 adds two UI cases). The fantasy suite alone prints 33.
- **The Go guards** (`go test ./ui -run "(?i)(AuraSaga)"`) passed after every task, and `go test ./internal/aurasaga` after Task 1. A last run on the finished replay passed as well.
- **Both browser smokes passed** in headless Chrome on the replayed files, run outside the shell sandbox: `TestDesktopAuraSagaBrowser` (the probe, behind the dev flag, 80 to 90 seconds) and `TestDesktopAuraSagaBrowserFantasy` (12 to 23 seconds), also together with the command `go test ./ui/ -run '(?i)(TestDesktopAuraSagaBrowser)'`.
- **`main` moved during the dry run.** It stood at `391336ae9` when the replay base was made and was at `416e2c4df` at the end (21 commits of other work, none of them in AuraSaga, among them a change to the `package.json` line next to the chain and to `AGENTS.md`). Each of the 67 diffs was checked against that version of its file (`git apply --check`, in a temporary folder, the diffs of one file applied in task order): all 67 apply. The `package.json` diffs carry one line of context instead of three, because the line below the chain script changed on `main`; with three lines they did not apply.

What the dry run found and the plan now says:

- The suite `test-aura-saga-new.mjs` passes before the move of the probe's table, so it is not a red step of Task 1.
- Git leaves an empty `ui/lang/aura-saga/probe/` after the move, and the new guard `TestAuraSagaStoryText` fails on it: the move step removes the folder.
- The lint of the story is not clean after Task 4: it reports the sixteen `assets:` errors for the sheets that the art of Task 6 provides. The step says so and checks that they are the only errors.
- The probe's browser walk is timing-dependent at one check older than this phase (the busy mark of an AI intent call). It failed in 2 of about 7 runs; Task 7 runs it up to three times. The fantasy walk never failed.

What the dry run does not show:

- The commit steps and the graph checks before them were not run. The impact results in section 3 of the overview were measured at the index of `931b0315a`; the index was stale during the dry run.
- The replay read the raws and the masters of the work folder; it did not run `gen` or YuE2 Studio. A redraw or a new song is not reproducible and would change every placement and every hash. The Ogg and WebP bytes match on the machine of the dry run (ffmpeg 8.1.1, Pillow 12.2.0); other builds of those tools may give other bytes, and the checks then fail by hash although the files are fine.
- The full `go test ./ui`, the other browser suites and the Go packages outside `ui` and `internal/aurasaga` were not part of the replay.
- No real server has served these files, and nobody has listened to the songs through speakers or played the story with a real model: that is the acceptance of section 5.
- The replay proves that the plan produces the tested code. It does not judge the code or the story again: that was done by the story review, the prose review, the code review and by looking at contact sheets, composites and the real stage.
