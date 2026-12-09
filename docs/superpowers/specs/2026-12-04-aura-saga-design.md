# AuraSaga — illustrated text adventures for the desktop (design)

Date: 2026-12-04. Status: approved by the user in chat ("Freigeben", 2026-12-04); the six open points in section 14
were not answered one by one and take the defaults stated there. "AuraSaga" is a working title.
Companion: `2026-12-04-aura-saga-story-bible.md` (German; the five stories).

User request (German, summarised): a desktop game built on the classic text adventure, with high-quality scene
pictures and animated sprites; all art generated with the Codex CLI; control by free text and by ready-made buttons;
five stories at launch (sci-fi, medieval, fantasy, mysticism, cyberpunk) on an engine that makes new games very easy;
a mix of hand-written plot and AI-driven situations, with AI content generated one step ahead so the game never
waits; several branches and endings per story; music for important scenes made locally with YuE2 Studio, otherwise
atmospheric sound and quiet synthetic music; an optional narrator through AuraGo's default TTS; stories with depth.

User choices (2026-12-04):
- Scope per story: about 20 places, 45–60 minutes per run, 3 big branch points, 5 endings.
- Languages: all 16 UI locales at launch. German is the original language of the stories.
- AI role: fixed hand-written spine; the AI understands free text, plays characters in conversation and creates
  interludes between plot points. Without an LLM the game stays fully playable.
- Art: every story has its own visual style.

## 1. Product

- **Shelf.** The app opens on a shelf with five covers. Each cover shows the endings already found (for example 2/5).
- **Play screen.** Scene picture on top (16:9, slow camera drift, animated sprites, weather and light effects), story
  text below, then chips for what is visible, a compass with destination names, a verb bar, the inventory and one
  command line. A HUD strip shows the story's own meter (watches left, water level, and so on).
- **One control path.** Every button writes a readable command into the command line and runs it at once. Typing the
  same sentence does the same thing. Clicking a person or thing in the picture runs its default action.
- **Lesson from the removed Goldfish Adventure** (the user disliked that it "played like a web app"): no forms, no
  confirm dialogs, no modal after every text. Text advances by itself with a typewriter effect and can be skipped;
  choices appear as part of the scene (the town book is a page with quill-written lines to pick from); the menu is an
  in-game overlay. An action that costs something shows the cost on the button before the click.
- **Talk mode.** Talking to a character shows hand-written topics as chips. With AI available the command line also
  accepts free speech; Esc leaves.
- **Narrator.** Off by default. When switched on, story text is read aloud with AuraGo's default TTS voice.
- **AI switch.** On by default when an LLM is configured, with a visible toggle in the game menu.
- **Saves.** localStorage, per story one autosave and three slots, versioned envelope with migrations (the StarTrader
  pattern).

## 2. Approach

Three ways to hold story content were considered:

1. **Declarative story packs (chosen).** A story is a folder of JSON files, German prose in Markdown, pictures and
   audio. One generic engine interprets it. A new game needs no engine code.
2. **Vendored ink (inkjs).** Strong for branching dialogue, but it has no place and object model, keeps its text
   inside compiled files (no fit for the repo's locale tests), needs a compiler, and would run a second state system
   beside ours.
3. **Stories as JS data modules** (as in Runenpfad). Flexible, but every story is code, the 1100-line guard
   (`ui/desktop_js_line_budget_test.go`) would bite at 15k words per story, and prose in JS misses every i18n check.

Three rules keep option 1 honest:
- The condition and effect vocabulary is **closed and versioned**: tree nodes only, no expression strings. A new node
  is an engine change with tests.
- German prose is **written in Markdown** (`### key` per block) and compiled to locale JSON, so it can be read and
  reviewed as prose.
- Text keys follow from ids by convention, and a scaffold script creates a new pack. "Very easy" means: no code, a
  template, a strict linter and a simulator. A new story still needs its text, about 30 pictures and its songs.

## 3. Where things live

| What | Path |
|---|---|
| JS modules | `ui/js/desktop/apps/aura-saga/*.js`, classic IIFE scripts, namespace `window.AuraSaga` (`SG`), entry `AuraSagaApp` |
| Load order | `assets/aura-saga/modules.json` (`file`, `kind: core\|dom`), mirrored in `module-loader.js` and a Go guard |
| CSS | `ui/css/desktop-app-aura-saga.css` (split into `-stage`, `-panels` if it grows); prefix `sg-`, scoped under `.sg-app`, chrome from `--vd-mat-*` |
| Story packs (shipped) | `ui/3d/aura-saga/v1/shelf.json`, `ui/3d/aura-saga/v1/<story>/` with the pack files, `art/*.webp`, `art/atlas.json`, `audio/*.ogg`, `LICENSE.txt` (no `audio/manifest.json`: the shipped manifest had no reader; P4) |
| UI text and base parser words | `ui/lang/aura-saga/<16 locales>.json` (`saga.ui.*`, `saga.lex.*`) |
| Story text, names and aliases | `ui/lang/aura-saga/<story>/<locale>.json` (`saga.<story>.*`) |
| Sources (not shipped) | `assets/aura-saga/stories/<story>/text/de/*.md`, `art-spec.json` (every Codex prompt and reference), `songs.json` (amended in P4 from `yue2-songs.json`: each song has an `origin`, `yue2` or `synthetic`), `glossary.json`, `tone.md`; `assets/aura-saga/parser-golden/<locale>.json` |
| Scripts | `scripts/aura-saga-new.mjs`, `aura-saga-text.mjs`, `aura-saga-lint.mjs`, `aura-saga-sim.mjs`, `aura-saga-i18n.mjs`, `build-aura-saga-art.py`, `build-aura-saga-audio.mjs`, `test-aura-saga-*.mjs` |
| Go package | `internal/aurasaga/` (pack reader, prompt assembly, validation, narration cache) |
| Handlers | `internal/server/aura_saga_handlers.go`, `aura_saga_ai.go`, `aura_saga_model.go`, `aura_saga_narrate.go` |
| Config | `internal/config/aura_saga.go`; the seven keys have a block "AuraSaga" on the config page "Virtual Desktop" (`ui/cfg/virtual_desktop.js`), next to the Storymaker block, not a section of their own (amended in P3) |

Story ids are genre ids (`scifi`, `medieval`, `fantasy`, `mystic`, `cyberpunk`), so titles can still change.

Shipping: the `ui/` tree is not embedded in the binary. Release builds pack it into the web-asset archive
(`assets/web-assets.json`, `cmd/assetpack`, cap 1.5 GiB); `ui/3d/<app>/` is the existing place for app media
(Pinball, AuraGolf, Aura Drift) and already ships `.webp`, `.json` and `.ogg`. No new shipping path is needed.

Registration touches `internal/desktop/types.go` (`BuiltinApps()`, category `games`), `module-loader.js`
(`DESKTOP_APP_ASSETS`), `desktop-foundation.js` (icon, logo, initials, global name), `menus-and-routing.js` (render
branch), `window-shell-runtime.js` (window preset), the rebuilt `main.bundle.js`, and the Go registration and
materials tests.

## 4. Story pack

Files of a pack: `story.json` (meta, meters, sets, slots, chapters and phases, endings, grading presets, music,
synth preset), `places.json`, `things.json`, `people.json`, `dialogue.json` (hand-written topic trees), `beats.json`
(key scenes with choices), `rules.json` (triggers checked after every command), `windows.json` (AI windows with
whitelists and fallbacks) and `ai.json` (tone, world facts, personas, window briefs, gated secrets; read by the server).

A place, shortened:

```json
"street": { "image": "street", "exits": { "n": { "to": "market" }, "down": { "to": "ford", "when": { "flag": "gate_open" } } },
  "things": ["well"], "people": [{ "id": "brannoch", "when": { "seen": "boat_offer" } }],
  "sprites": [{ "sheet": "heron", "clip": "idle", "x": 0.72, "y": 0.61 }], "fx": ["mist"], "ambience": "water",
  "variants": [{ "when": { "meter": "tide", "gte": 5 }, "image": "street-drowned", "text": "drowned",
                 "exits": { "down": null, "boat": { "to": "sunken" } } }] }
```

**Conditions (closed set):** `all`, `any`, `not`, `flag`, `meter` with `eq|gte|lte|between`, `has`, `at`, `visited`,
`seen`, `chapter`, `phase`, `slot` with `contains|count`, `inSet`, `record`, `ending`, `chance` (seeded).

**Effects (closed set):** `set`/`clear`, `add`/`set` meter (clamped), `give`/`take`, `move`, `learn`,
`slotPut`/`slotRemove`, `record`, `beat`, `phase`/`chapter` advance, `journal`, `cue` (music, sfx, sprite, fx, grade),
`ending`, `chronicle`. Any verb, topic or choice may carry `cost: { meter: n }`.

How the five story mechanics map onto this, with no story-specific code:

| Story | Mechanic | Expressed as |
|---|---|---|
| Bremsfenster | 12 watches | meter `watches` with a counter HUD; `cost` on investigations; a rule forces the Automatik ending at 0 without quorum |
| Brief und Siegel | town book, oath-helpers, three days | choices that `record` an entry and its variant; the epilogue quotes them with `{record:…}` (a key, so the quote is exact in every locale); meter 0–7; chapters with phases and `open` times on places |
| Das siebte Jahr | water level, tide words | meter `tide`; place `variants` swap picture, text and exits; words are a set, written as `[[word:id]]` and drawn from a small glyph atlas until learned |
| Die Zwölften | twelve rules, the count | 12 chapters with day and night phases; story-defined verbs (whistle, count, look back) with per-locale aliases; breaking a rule is a reaction that sets a flag, adds to meter `count` and unlocks knowledge; a dream window with 12 instances |
| Restschuld | vault, rent | `slots.vault` (5 of 8 fragments); endings test `slot contains`; rent as chapter steps and rules; the AI persona of Ilse-R is assembled from persona fragments per vault fragment |

Two content duties follow and are counted in the word budget: the dream window needs at least 12 hand-written
fallback dreams, and Ilse-R needs a complete hand-written topic tree that depends on the vault, because that story
must work without an LLM too.

## 5. Runtime modules

About 41 files, each planned below 700 lines (the guard fails at 1100).

- **Core (17, DOM-free, Node-tested, seeded randomness, no window/document/timers/localStorage):** `core`, `rng`,
  `pack-schema`, `pack`, `rules`, `text`, `world`, `state`, `dialogue`, `commands` (what is valid right now), `engine`
  (`apply(pack, state, command) → { state, events }`), `triggers`, `lexicon`, `parser`, `director` (AI windows,
  prefetch plan, fallbacks, chronicle), `ai-validate`, `save-core`.
- **Presentation (24):** `kit`, `net` (the only file with `fetch(`), `i18n`, `art`, `stage`, `stage-sprites`,
  `stage-fx`, `stage-grade`, `ui-log`, `ui-input`, `ui-actions`, `ui-hud`, `ui-panels`, `ui-shelf`, `ui-menu`,
  `audio`, `audio-music`, `audio-synth`, `audio-ambience`, `narrator`, `ai-client`, `save`, `flow`, `app`.

Repo rules apply as for StarTrader: no innerHTML/eval/`import()`/XHR/external URLs, DOM through createElement and
textContent, story and AI text only as textContent, no external fonts or libraries.

## 6. Text, locales and parser

- Locale files are flat string maps and are checked by the existing i18n tests. Only the active story and locale are
  fetched. Caps: 450 KB per story locale file, 64 KB for the UI file.
- Until the translations exist, a story folder holds only `de.json` (a folder with `en.json` must be complete in all
  16 locales). The engine falls back to the story's source locale.
- **Parser, deterministic:** normalise the input; collect the longest matches from verbs, directions, story verbs and
  the names and aliases of what is visible or known; word boundaries with a suffix list for inflecting languages;
  substring matching with particle stopwords for Japanese and Chinese; then resolve against the list of currently
  valid commands. Result: one command, up to four candidates shown as chips, or nothing.
- **LLM intent** is called only when the parser finds nothing, and may answer only with one of the currently valid
  commands or "none". Without AI the game answers in-world and pulses the matching chips.
- Golden tests: at least 40 phrases per locale.

## 7. AI director

Endpoints under `/api/desktop/aura-saga/` (session-authenticated desktop routes, same-origin check, strict JSON decode):

| Endpoint | Purpose | Limits |
|---|---|---|
| `POST ai/window` | one interlude for a named window from a state digest | body 64 KiB, 45 s, 1200 tokens, text ≤ 140 words (amended in P3) |
| `POST ai/talk` | one reply of a character | body 96 KiB, 12 s, 600 tokens, reply ≤ 80 words, history ≤ 8 turns (amended in P3) |
| `POST ai/intent` | map free text to one valid command or none | body 32 KiB, 8 s, 200 tokens (amended in P3) |
| `POST narrate` | one speech part of a story text key or a generated text id | body 8 KiB, 45 s (amended in P3) |
| `GET meta` | AI and narrator availability, model, budget state | |
| `GET/PUT ai/model` | per-app provider and model (the Storymaker and Chibi Sensei pattern) | |

- **Prompts are built on the server** from the pack's `ai.json`: tone, world facts, window purpose, cast personas,
  allowed picture, sprite and effect-bundle ids, the digest as prose, the chronicle. The endpoint is not an open LLM
  relay. Secrets are gated by ids (`unlockedBy: beat:x`) and are not in the prompt before that.
- **The AI never writes free effects.** A window or person declares small effect bundles (for example trust +1); the
  answer may only name one. Validation on the server and again in the client: strict schema, ids from the
  whitelists, word caps, script check per language, no names outside the cast.
- **LLM call:** the `chibiLLM.Complete` chain (budget check, `security.GateScanComposedPrompt` on system and user
  text, strict json_schema with json_object retry, `llm.NormalizeJSONContent`). Budget category `aura_saga`. Config:
  `aura_saga.ai.{enabled, provider, model, max_calls_per_day}` (default 400), set in the block "AuraSaga" on the
  config page "Virtual Desktop" and, for provider and model, in the game menu (amended in P3). Two semaphores: one
  for prefetch, one for talk and intent, so a prefetch never blocks a reply.
- **One step ahead:** a window is *near* when its condition holds now or after the next beat and one of its places is
  at most two exits away. The client then requests it in the background (at most two outstanding). The result is
  cached under story, window, instance, locale and a hash of the state values the window declares it reads; if one of
  them changes before the window plays, the result is dropped. On arrival a fresh result plays at once; otherwise the
  game waits no longer than the scene crossfade (300–600 ms) and plays a hand-written fallback. Dreams are requested
  when the night begins. Three failures in a row switch to fallbacks; the circuit breaker re-arms 3 minutes after it
  opened and at every story start (amended in P3).
- **`reads` rule (amended in P3):** the interlude is asked for before its window plays, so the hash of `reads` must be
  the same at planning time and at the turn that plays the window. A window's `reads` therefore must not name what
  its own trigger changes: not `place` for an `enter` window, not `phase` for a `phase` window (the linter refuses
  both), and not a meter a rule raises in that very turn. Otherwise every prefetched answer would miss. The prompt
  names the place or the phase of the trigger instead.
- **Consistency:** every played AI situation leaves one short fact in a chronicle that is saved and sent with later
  requests. Hand-written key scenes can react to the bundles an interlude applied.
- **Latency that remains:** free conversation (1–6 s) and the intent fallback (1–2 s) cannot be pre-generated. The
  character switches to a listening pose, a quill animates on the command line (the waiting mark; amended in P3, it
  is not in the log), sound continues, chips stay clickable, and a talk call that exceeds 12 s ends with an
  in-character pause line. Everything else never waits.

## 8. Narrator

- `POST /api/desktop/aura-saga/narrate` takes text **keys** (and the id of a just-generated AI text), never free
  text; the server resolves them from the shipped locale file. Synthesis through `tools.BuildTTSConfig` and
  `tools.TTSSynthesizeInMemoryContext` (AuraGo's default TTS).
- **Language (amended in P3):** the narrator reads in the language of the story text. For the built-in voices (Phonon,
  sanoTTS) the server sets the speech language to the request's locale whatever `tts.language` says; a voice that does
  not speak that language is not offered (the toggle is disabled with the reason `language`).
- Disk cache under the data directory, keyed by provider, voice, language, speed and text, with an LRU cap
  (`aura_saga.narrator.cache_mb`, default 200). A replay costs nothing.
- No look-ahead across lines (amended in P3): a line is requested when it is typed, for a local and for a cloud
  voice alike; within a long line the next part is requested while the current one plays. A cloud voice runs under a
  daily character cap (`max_daily_cloud_chars`). A line whose clip has not arrived 2.5 s after its typing ended stays
  silent and the story goes on.
- Music ducks by 9 dB and ambience by 6 dB while the narrator speaks. If TTS is not configured the toggle is disabled
  with a short reason.

## 9. Stage and art

- One canvas 2D for the scene (background, sprites, effects, grading, crossfades in one pipeline); text and controls
  stay in the DOM (input methods, screen readers, font fallback).
- Sprite atlas in the Runenpfad `atlas.json` shape; placement in coordinates normalised to 1600×900.
- Effects are procedural and cost no assets: rain, snow, dust, embers, fog, smoke, leaves, a water line per place and
  level, glitch, candle flicker. Day and night of one place come from grading presets, not second pictures.
- 30 fps cap for ambient animation, no frames when nothing moves, stopped when the window is inactive or hidden.
  Reduced motion (system setting or in-game toggle): sprites hold a still frame, no particles, short fades.

**Art production with Codex CLI** (recipe from Runenpfad): `codex exec` with low reasoning effort, one image per
call, four in parallel; sprite sheets as regular grids with real alpha; alpha fog below 24 zeroed; character
consistency through a written description plus a reference strip; people are kept out of background paintings; raw
PNGs stay outside the repo; `art-spec.json` records every prompt.

*P4 (as built).* One builder, `scripts/build-aura-saga-art.py` (`gen`, `build`, `contact`), turns `art-spec.json` into
the story's `art/` folder, `atlas.json`, `provenance.json` and the shelf entry's `art` list. Codex makes every picture
and sheet; the builder only crops, scales, cleans alpha and encodes WebP (quality 80). Raw PNGs, logs and contact sheets
stay in `C:/disposable/aura-saga-art/<story>/`, and a dry run's raws are reused so the judged art is the shipped art.
Sheets are regular grids stored as one row of equal cells, cropped to the union of the alpha boxes, pivot at the feet;
a sheet that boils on the stage ships as one still frame. Place pictures, the prologue and the cover show no people and
nothing the player can take. The cover replaces the painted cover once loaded. At an ending the stage shows the picture
`ending_<id>` when the shelf lists it, and the ending page then sits in the lower part of the stage so the panel stays
visible; without the picture the page covers the stage as before.

| Per story | Count |
|---|---|
| Place pictures (1600×900 WebP) | 20 (fantasy: +8 drowned variants) |
| Cover and ending panels | 1 + 5 |
| Sprite sheets | about 14 |
| YuE2 songs | 3 |

In total about 138 pictures, 70 sprite sheets and 15 songs; with a 30 % re-roll budget about 270 Codex generations.

**Size.** Expected 65–75 MB for the whole game (pictures about 28 MB, sprites 10 MB, music 16 MB, text in 16
locales 12 MB). Budgets enforced by a test: 14 MiB per story (fantasy 18), 75 MiB in total, 3 MiB of text per story.
For comparison, StarTrader's budget is 58 MiB plus 4 MiB of text.

## 10. Audio

- **Songs for key scenes:** YuE2 Studio, instrumental, three per story (theme, turning point, endings). Same pipeline
  as Aura Drift: `songs.json` with style prompt, bpm, `origin` and the hash of the FLAC master (masters stay outside the
  repo), encoding with silence trim, baked loop crossfade, loudness normalisation and Ogg Vorbis 96 kbps. A song loops
  from its baked loop at a fixed level (`SONG_LEVEL` 0.4 of the music bus) when the story's `music` map names the cue;
  a song that cannot be loaded or decoded falls back to the procedural mood of the same cue.
- **Otherwise:** quiet procedural music per story preset (scale, tempo, voices; modelled on `runenpfad/music.js`) and
  procedural ambience beds with timed events (modelled on `minigolf-audio-synth.js`).
- Own volume, mute and unlock, stored in localStorage, as every other game does.
- **Open item:** the licence of YuE2 output is marked "unverified" in the repo (Aura Drift). The new songs get the
  same mark; the procedural music can replace any of them.

## 11. Writing and translation

- The German text is written from the story bible in Markdown, by the main session model rather than by the smaller
  roster models, because depth was the user's explicit demand. A prose lint flags stock phrases and stated feelings.
- Translation into 15 locales per story: glossary and tone guide first, then translation from German, then checks
  for placeholders, script, aliases and length. Volume about 1.1 million words. The medieval story's Jewish community
  storyline and the locales el, hi, ja and zh get an extra review pass.

## 12. Tests

- Node suites (`npm run test:aura-saga`): rules, engine, parser (golden phrases for 16 locales), director (fake
  clock: staleness, fallback inside the wait budget, circuit breaker), save, text, audio, i18n, assets.
- **Story linter:** schema, every reference resolves, every text key exists, every asset is present and used, every
  window has enough fallbacks, bundles stay in range, word caps.
- **Simulator:** a state search with a budget plus seeded random walks per story (2,000 by default). A search that
  finishes proves that every ending is reachable and that no state is a dead end. That holds for small stories only:
  in a full story the independent side activities multiply the states into millions, so the search stops at its
  budget and the result is evidence, not proof (every ending found by search or by a walk, no walk stuck or out of
  turns). The guarantee comes from the story instead: each story has a clock rule that always leads to an ending,
  and one scripted walkthrough per ending and per branch point runs as a test. The simulator also reports words
  shown per run and estimated minutes. (Corrected 2026-12-04 after measuring the six-place test story.)
- Go: registration, module order, forbidden constructs, `sg-` prefix, locale parity and caps
  (`ui/desktop_aura_saga_test.go`); prompt golden files, gating and validator tests (`internal/aurasaga`); auth,
  read-only mode, caps, budget, withheld prompt, closed text set of the narrator (`internal/server`).
- Browser smoke behind `AURAGO_RUN_BROWSER_SMOKE=1`, once per phase.

## 13. Phases

| # | Phase | Depends on | Parallel with | Tasks |
|---|---|---|---|---|
| P1 | Core engine, pack schema, linter, simulator, and a six-place test story that exercises all five mechanics, one AI window and one AI persona | approval | — | about 14 |
| P2 | Stage, UI, procedural audio, saves, registration, UI and parser words in 16 locales | P1 | P3, P4 | about 18 |
| P3 | Server AI, narrator, config, model picker | P1 | P2, P4 | about 12 |
| P4 | Asset pipeline (Codex art, atlas, WebP, YuE2 encoding) proven on test-story art. Done: the probe's art (12 pictures, 4 sheets) and one synthetic song ship | — | P2, P3 | about 7 |
| P5 | Vertical slice: one complete story in German with real art, music, AI and narrator | P2–P4 | — | about 12 |
| Gate | The user plays the slice: feel, prose, AI interludes, a run without AI, timing | P5 | — | — |
| P6 | Stories 2–5, one work stream per story | gate | each other | 4 × 11 |
| P7 | Translations: 5 stories × 15 locales, parser aliases, review | P6 per story | P6 | 75 jobs |
| P8 | Docs (feature guide, manuals, config reference), smoke, budget pass | P7 | — | about 6 |

Slice story: "Das siebte Jahr", because it exercises the most engine features (variants, exits by level, glyph words,
water effects). Each phase gets its own implementation plan; P1 is written first.

## 14. Open points for the user

1. App name and the five titles.
2. Slice story (default "Das siebte Jahr").
3. Size of about 70 MB. Levers if it should be smaller: two songs per story (−5 MB), pictures at 1440 px (−8 MB).
4. YuE2 licence: ship marked "unverified" as Aura Drift does, or check the terms first.
5. AI on by default when an LLM is configured, with a daily cap of 400 calls.
6. Tone: all five stories are serious and written for adults.
