# AuraSaga P2 — Interface Contract and Build Notes

Part of the plan `2026-12-05-aura-saga-p2-00-overview.md`.

Sections 1 to 19 are the contract the code of this plan was built against (version 3, after two reviews). They explain why the modules are cut as they are and what each one promises the others. Section 20 holds the build notes: what the build settled or changed. **Where section 20 or the code in the task files differs from sections 1 to 19, section 20 and the code win.**

Section 13 names the parts the code was built in. The task files follow them: Task 1 = part 0, Task 2 = A, Task 3 = B, Task 4 = C, Task 5 = A2, Task 6 = C2, Task 7 = D, Task 8 = E, Task 9 = F, Task 10 = G, Task 11 = H and the registration of I, Task 12 = the browser smoke test and the guides of I (the build notes call these "Part H and Part I").

Words used below: "story locale" is the language the play screen runs in (section 10.1). "UI locale" is the desktop language and is used for chrome (shelf, menu, errors). `lang` is the plain-data text bundle for the story locale (1.1).

---

## 1. Module split

**Decision.** Keep the design's presentation list, without `narrator` and `ai-client` (both P3). Add 8 DOM-free core modules (`words`, `sentence`, `offers`, `scene`, `pacing`, `interlude`, `log-core`, `prefs`) and 4 DOM modules (`stage-paint`, `ui-page`, `flow-queue`, `flow-play`). Total: 25 core and 26 DOM modules, 51 files. *Reason:* everything that decides something (sentences, disabled reasons, scene contents, pacing, interludes, log cleaning, settings cleaning) stays pure and can be tested in Node with the existing kit, and P3 can reuse it. DOM modules only render and schedule. *Rejected:* keeping this logic inside the DOM modules. It would need the fake DOM for every logic test, and the server could not reuse it.

### 1.1 Shared shapes (all plain JSON unless noted)

```
lang      = { locale, ui: {flat saga.ui.* + saga.lex.* table of the story locale}, tables: [storyTable, sourceTable?], lex }
            // built by SG.words.lang(locale, ui, tables); lex = SG.lexicon.build(locale, ui) from the saga.lex.* keys of ui; tables always an array (commands.names needs an array)
ctx       = { pack, state, lang }                                  // argument of sentence/offers
offer     = { id, verb, label, sentence, cost: {meter:n}|null, costText, enabled, why: null|'closed'|'cost'|'full', whyText }
entity    = { kind: 'thing'|'person'|'item', id, name, primary: offer|null, verbs: [offer] }
offerSet  = { mode: 'explore'|'talk'|'beat'|'ended', look: offer|null, exits: [offer+{dir,to,toName,custom:boolean}],
              things: [entity], people: [entity], items: [entity], verbs: [verbOffer], storyVerbs: [offer],
              topics: [offer], choices: [offer], leave: offer|null,
              slots: [{ slot, name, cap, used, items: [{ id, name, inSlot, offer }] }] }
verbOffer = { verb, label, any: boolean, needs: 'target'|'item'|'none' }
sticky    = { grade: id|null, music: id|null, fx: [id], sprites: [id] }          // cue-driven presentation state
sceneDesc = see 6.1;  step = see 5.1;  logEntry = see 2.3;  view (interlude) = see interlude below
session   = { windowId, shell, root, signal, store, settings, progress, uiLocale, T, audio, stage, flow, disposed }  // DOM, not JSON
T         = DOM text facade from SG.i18n.make (below)
```

### 1.2 Core additions (DOM-free, P1 header and scan rules, Node-tested)

Header of every core module: `/* AuraSaga <module>: <summary>. DOM-free. */`. No core module calls a DOM module.

| Module | Responsibility | Exports | Depends on (call time) |
|---|---|---|---|
| `words` | Text helpers shared by core and DOM: template fill, in-world line lookup with story override and variants, display names, leading-article stripping, the story-locale `lang` bundle | `SG.words = { fill(template, params) → string; ui(lang, pack, key, params?) → string; variant(lang, pack, key, n) → string; name(lang, pack, kind, id) → string; bare(lang, name) → string; has(lang, pack, key) → boolean; lang(locale, ui, tables) → lang }` | `SG.text`, `SG.pack`, `SG.lexicon` |
| `sentence` | Readable command sentences, exact-sentence matching, meta words, input resolution | `SG.sentence = { build(ctx, command) → string; pending(ctx, verb, picks[]) → string; labelOf(ctx, command) → string; match(ctx, input, commands) → id\|null; meta(lang, input) → metaId\|null; resolve(ctx, input, commands, names) → resolution; split(id) → { verb, target, with, dir, slot, item, op, topic, choice } }` | `words`, `parser`, `lexicon`, `commands` |
| `offers` | Command list → grouped offers with labels, sentences, cost text, disabled reasons and default actions; the verb-first pending state machine. A slot put is listed when `state.flags['found_<item>']` is set and the item is not in the slot; `why` returns `full` when the slot holds `cap` items. | `SG.offers = { build(ctx) → offerSet; why(pack, state, command) → null\|'closed'\|'cost'\|'full'; costText(ctx, cost) → string; primary(entity) → offer\|null; pend(offerSet, verb, picks[]) → { done: offer\|null, next: [{kind,id}], sentence } }` | `commands`, `world`, `rules`, `sentence`, `words` |
| `scene` | What the stage shows: picture, sprites, hotspots, fx, grade, ambience, music, look; cue handling; presentation check (called by the linter only) | `SG.scene = { FX_TYPES; GRADE_PRESETS; AMBIENCE_IDS; emptySticky() → sticky; cue(pack, sticky, cueEvent) → sticky; describe(pack, state, sticky, opts?) → sceneDesc; musicOf(pack, sticky) → { kind: 'none' } \| { kind: 'synth', preset, mood }; look(pack) → look; check(pack) → string[] }` | `world`, `rules`, `util` |
| `pacing` | Engine events → ordered presentation steps with waits; ending view keys | `SG.pacing = { CROSSFADE_MS: 450; CROSSFADE_REDUCED_MS: 120; CARD_MS: 1600; CPS: { slow: 28, normal: 45, fast: 90, instant: 0 }; plan(pack, lang, events, opts) → step[]; pauseMs(step, prev) → ms; ending(pack, lang, endingId) → { titleKey, lineKeys: [key] } }`; `opts = { command: command\|null, reduced: boolean, prevChapter: id\|null }`; key existence through `SG.words.has(lang, pack, key)`, word counts through `SG.text.wordCount` on the text that `SG.text.lookup(lang.tables, key)` returns | `pack`, `text`, `words` |
| `interlude` | AI-window play through the hand-written fallbacks (the P3 seam takes an AI value; P2 always passes `null`) | `SG.interlude = { open(pack, state, windowId, instance, ai) → view\|null; commands(view) → [command]; names(view, lang, pack) → [nameEntry], where `nameEntry = { kind: 'choice', id: <optionId>, names: [label] }` (the kind must be `choice`, because the parser matches `choose:` ids only against names of that kind); choice(view, optionId\|null) → { bundle, fallback, fact }; empty() → { bundle: null, fallback: null, fact: null } }` | `director`, `pack`, `words` |
| `log-core` | Log entry builders, cleaning a loaded log, the sticky snapshot in the save log | `SG.logCore = { LIVE_MAX: 400; text(key, sp?, cls?); heading(place, variant); command(s); ui(key, params?); mark(t, a, b?, c?); ai(paragraphs); clean(pack, list) → { entries, sticky, win }; forSave(entries, sticky, win) → list }` | `util`, `pack`, `scene` |
| `prefs` | Settings defaults and cleaning, progress model | `SG.prefs = { SETTINGS: {defaults}; cleanSettings(raw) → settings; cleanProgress(raw) → progress; noteStart(progress, storyId, at) → progress; noteEnding(progress, storyId, endingId, at) → { progress, isNew }; found(progress, storyId) → [endingId] }` | `util` |

Details that the other parts rely on:

- `view` (interlude) = `{ window, instance, source: 'fallback'|'ai', fallback: id|null, lines: [{ key }], options: [{ id, label: { key }, bundle }], fact: null, continueOnly: boolean }`. In P2 interlude lines are text keys only. Lines of the form `{ text }` and the `fact` value belong to P3, so `fact` is always `null` in P2. With `ai === null` (always in P2) it uses `SG.director.pickFallback`. Line keys are `textKey(pack,'window',id,fb,n)` for n = 1..lines, and option keys are `…opt.<option>`. AI options get synthetic ids `o1`, `o2`. When no fallback holds, `open` returns `null` and the caller applies `empty()`.
- `interlude.commands(view)` returns synthetic `{ id: 'choose:<opt>', verb: 'choose', choice, cost: null, enabled: true }` objects, so `SG.parser.parse` can resolve typed labels and numbers through its existing choice mode.
- `resolution` = `{ kind: 'meta', id } | { kind: 'one', id, via: 'match'|'parser' } | { kind: 'many', ids } | { kind: 'none', why: 'empty'|'long'|'parse' }`. Order inside `resolve`: meta words (whole input), exact sentence match over the current commands, then `SG.parser.parse`.
- `metaId` ∈ `inventory`, `journal`, `save`, `load`, `menu`, `help`, `again`. `inventory` prints `saga.ui.meta.carried` (or `chips.hands_empty`) as a UI line and pulses the inventory row; `journal` shows the journal tab; `save`, `load`, `menu` and `help` open that menu page; `again` reruns the last accepted command id if it is still listed, else prints `parse.again_none`.
- `offers.pend`: `look`, `take` and `talk` finish on the first pick. `use`: a thing finishes as `use:<thing>`; an item waits for a target with `use:<t>><item>`. `give`: an item waits for a person, and a person waits for an item. A story verb with `target: 'none'` finishes at once.
- Default action (`primary`), used by chip clicks and stage clicks: a person runs `talk:<id>` (if listed, else `look:<id>`), a thing or item runs `look:<id>`, an exit hotspot runs `go:<dir>`.
- `log-core` entry shapes are in 2.3. `clean` drops every entry whose key does not match `^saga\.(ui|<pack.id>)\.[a-z0-9_.]+$`, whose ids are unknown to the pack, or whose strings fail `plainLine`. Sentences are capped at 200 code points, AI paragraphs at 900, params at 200 (section 18).
- `prefs.SETTINGS` = `{ music: 0.6, ambience: 0.7, sfx: 0.8, muted: false, textSpeed: 'normal', motion: 'system' }`. Volumes are clamped to [0, 1] in steps of 0.05; `motion` ∈ `system|full|reduced`. `progress` = `{ v: 1, stories: { <id>: { endings: [id], last: number|null, runs: int } } }`.

### 1.3 DOM modules

Rules for every DOM module:
- Header `/* AuraSaga <module>: <summary>. DOM. */`, then the same IIFE as the core modules.
- No top-level side effects besides assigning `SG.<name>`. The test kit loads all 51 files into the core sandbox, which has no `window`.
- Browser globals are reached only through `SG.kit`, which is the only file with `document.`, `setTimeout`, `setInterval`, `requestAnimationFrame`, `performance.now`, `Date.now(`, `Math.random(`, `matchMedia`, `ResizeObserver`, `Intl.`.
- `localStorage` only in `save.js`. `fetch(` and `new Image` only in `net.js`. `AudioContext` only in `audio.js`.

| Module | Responsibility | Exports (signatures) | Depends on |
|---|---|---|---|
| `kit` | Element creation, events, clock, randomness, motion and activity watchers | `SG.kit = { el(tag, cls?, text?) → Element; clear(node); attr(node, name, value); on(target, type, fn, signal) → off; canvas(w, h) → HTMLCanvasElement; clock: { now() → ms, after(ms, fn) → cancel, frame(fn) → cancel }; random() → [0,1); reduced(settings) → boolean; onMotion(fn, signal); visible(rootEl) → boolean; watchActive(shell, rootEl, fn(active), signal) → stop; observeSize(el, fn(w,h), signal) → stop; date(at, locale) → string; root } | — |
| `net` | Every network read: versioned same-origin paths with validated parts, size caps, timeouts; never throws | `SG.net = { url(path) → string; paths: { shelf(), pack(story, file), uiTable(locale), storyTable(story, locale), art(story, file) }; json(url, { signal, maxChars = 1048576, timeoutMs = 8000 }) → Promise<{ ok, value, status, error }>; image(url, { signal, timeoutMs = 15000 }) → Promise<{ ok, value, error }> }`; `error` ∈ `path|http|size|json|timeout|abort|network` | `kit` |
| `i18n` | Locale choice, loading the UI and story tables (UI tables kept in a map by locale, so each is requested once), the `T` facade | `SG.i18n = { LOCALES: [16 codes]; pickLocale(shell) → code; storyLocale(entry, uiLocale) → code; loadUi(uiLocale, signal) → Promise<{ ok, table }>; loadStory(storyId, storyLocale, sourceLocale, signal) → Promise<{ ok, ui, tables }>, where `ui` is the UI table of the story locale; lang(locale, ui, tables) → lang (= `SG.words.lang`); make({ chrome, lang, pack }) → T }` | `net`, `words`, `lexicon` |
| `save` | localStorage store with memory fallback; slots, settings, progress, `.bak` of damaged raw data | `SG.save = { SLOTS: ['auto','1','2','3']; key(name) → string; slotKey(story, slot) → string; open() → store; readSettings(store) → settings; writeSettings(store, settings) → boolean; readProgress(store) → progress; writeProgress(store, progress) → result; list(store, storyId) → [slotInfo]; write(store, pack, slot, state, meta) → result; read(store, pack, slot) → loaded; remove(store, storyId, slot); dev(store) → boolean }` | `kit`, `saveCore`, `prefs` |
| `art` | Picture and atlas loading (Runenpfad atlas shape), frame timing, negative cache | `SG.art = { create(storyId, assets, signal) → art }`; `art = { picture(id) → Promise<img\|null>, atlas() → Promise<atlas\|null>, sheet(id) → Promise<boolean>, frameAt(clipKey, t) → index, drawFrame(ctx2d, sheetId, frame, x, y, h, opts), cover() → Promise<img\|null>, ending(id) → Promise<img\|null> }` | `net`, `kit` |
| `stage-paint` | The designed look without pictures: backdrop plate, covers, ornaments, word glyphs | `SG.stagePaint = { backdrop(ctx2d, w, h, { look, seed, title }); cover(canvas, { look, title, seed }); ornament(canvas, kind, look); glyph(canvas, setId, memberId, look) }` | `rng`, `kit` |
| `stage-grade` | Grading presets, blending and vignette | `SG.stageGrade = { resolve(pack, id) → grade\|null; mix(a, b, k) → grade; apply(ctx2d, w, h, grade, t) }` | `scene` |
| `stage-fx` | Procedural effects | `SG.stageFx = { create(def, seed) → fx }`; `fx = { type, pass: 'back'\|'front'\|'post', moving: boolean, update(dt), draw(ctx2d, w, h, frameCtx) }` | `scene`, `rng` |
| `stage-sprites` | Sprite layout, animation, hit tests | `SG.stageSprites = { layout(scene, art, w, h) → layout; animated(layout) → boolean; draw(ctx2d, layout, layer, t, opts); hit(layout, hotspots, x, y, w, h) → { kind, id }\|null }` | `art` |
| `stage` | The single canvas pipeline: crossfade, drift, layers, grade, card, hover label, frame loop | `SG.stage = { create(parent, session, art) → stage }`; `stage = { el, canvas, show(scene, { fadeMs }) → Promise, update(scene), card(text, ms), hover(label\|null), onHit(fn(hit, button, clientX, clientY)), setActive(b), setReduced(b), resize(), frames() → int, dispose() }` | `stage-*`, `kit`, `scene` |
| `audio-synth` | Noise buffers, voices, SFX definitions | `SG.audioSynth = { SFX: {id: spec}; noise(ctx, seconds, color, seed) → AudioBuffer; voice(ctx, out, spec) → { stop(t) }; play(ctx, out, id, opts?) }` | — |
| `audio` | Context, unlock, bus graph, volumes, activity | `SG.audio = { create(session) → audio }`; `audio = { unlock(), ctx() → AudioContext\|null, bus(name) → GainNode\|null, setVolumes(settings), setActive(b), sfx(id, opts?), music, ambience, state() → 'locked'\|'running'\|'suspended'\|'off', dispose() }` | `audio-synth`, `audio-music`, `audio-ambience`, `kit` |
| `audio-music` | Procedural music presets and their moods (no music files in P2) | `SG.audioMusic = { PRESETS; create(audio) → music }`; `music = { setStory(pack), play(musicDesc), stop(fadeMs), setActive(b), dispose() }` | `audio-synth`, `kit` |
| `audio-ambience` | Ambience beds with timed events, crossfades | `SG.audioAmbience = { BEDS; create(audio) → amb }`; `amb = { set(id\|null, pack), setActive(b), dispose() }` | `audio-synth`, `kit` |
| `ui-log` | Story log: typewriter, segments, glyph words, speaker lines, marks, candidate chips | `SG.uiLog = { create(parent, session) → log }`; `log = { el, type(entry, { cps, reduced }) → handle, add(entry), restore(entries, state), refreshWords(state), candidates(offers, onPick), clear(), entries() → [logEntry], scrollToEnd() }`; `handle = { finish(), done() → boolean, onDone(fn) }` | `kit`, `words`, `stage-paint`, `log-core` |
| `ui-input` | The command line: history, Tab completion, pending ghost, writing a sentence | `SG.uiInput = { create(parent, session, { submit(text), key(ev) }) → input }`; `input = { el, value(), write(sentence), clear(), focus(), hint(text), pending(text\|null), complete(names[]), pulse(kind), lock(b) }` | `kit` |
| `ui-actions` | Chips, compass, verb bar, inventory, talk topics; verbs and targets light each other | `SG.uiActions = { create(parent, session, { run(offer), pend(verb), pick(entity) }) → actions }`; `actions = { el, render(offerSet, pendState), pulse(kind, ids), hint(entity\|null), focusFirst() }` | `kit` |
| `ui-hud` | Meter strip, place and phase label, save marks | `SG.uiHud = { create(parent, session) → hud }`; `hud = { el, render(pack, state, lang), meter(id, from, to, pay), place(name, phaseName), mark(kind, on) }` | `kit`, `words` |
| `ui-panels` | Tabs for slots, word sets, journal and records | `SG.uiPanels = { create(parent, session, { run(offer) }) → panels }`; `panels = { el, render(pack, state, offerSet, lang), show(tab), toggle(tab), flash(tab), tabs() → [tabId] }` | `kit`, `words`, `stage-paint` |
| `ui-page` | In-world pages over the stage: beat choices, interlude options, continue, ending | `SG.uiPage = { create(stageWrap, session, { pick(index) }) → page }`; `page = { el, choices(items, { kind: 'beat'\|'window' }), cont(), ending(endView), hide(), move(d), pickFocused(), isOpen() }` | `kit` |
| `ui-shelf` | Covers, begin and resume, notes | `SG.uiShelf = { create(parent, session, { open(storyId, mode), settings() }) → shelf }`; `shelf = { el, render(entries, progress, saves, notes), move(dx), activate(), focus() }` | `kit`, `stage-paint` |
| `ui-menu` | Overlay menu: main, save, load, settings, help; press-again arming | `SG.uiMenu = { create(parent, session, handlers) → menu }`; `menu = { el, open(page, data), close(), isOpen(), page(), move(d), adjust(d), activate(), back() }` | `kit` |
| `flow-queue` | Plays steps with timers: typewriter, pauses, fades, marks, skip, flush | `SG.flowQueue = { create(session, parts) → queue }`; `queue = { push(steps), skip(), flush(), busy() → boolean, waiting() → 'none'\|'type'\|'pause'\|'fade'\|'input', onIdle(fn), clear(), pause(), resume(), paused() → boolean, dispose() }` | `pacing`, `kit` |
| `flow-play` | The turn runner: input → engine → events → sticky → steps; interludes; endings; autosave | `SG.flowPlay = { create(session) → play }`; `play = { start(pack, lang, { seed, resume }), submit(text), run(offer), pick(index), mode() → 'explore'\|'talk'\|'beat'\|'window'\|'ending', offers() → offerSet, save(slot) → result, autosave(reason), snapshot() → object, dispose() }` | all core, `flow-queue`, `ui-*`, `stage`, `audio`, `save` |
| `flow` | Screen state machine, boot, shelf, loading, menu, errors, key routing | `SG.flow = { create(session) → flow }`; `SG.ports = { ai: null, voice: null }` is set in `flow.js` (P3 seams, never called in P2); `flow = { boot(), screen() → screenId, overlay() → null\|'menu', key(ev) → boolean, openStory(storyId, mode), openMenu(page), closeMenu(), toShelf(), dispose() }` | `flow-play`, `ui-shelf`, `ui-menu`, `i18n`, `net`, `save` |
| `app` | Desktop entry, sessions per window, debug snapshot | `root.AuraSagaApp = { render(host, windowId, shell), dispose(windowId), debug: { snapshot(windowId?) → object } }` | `flow`, `kit`, `audio`, `save`, `i18n` |

`T` (from `SG.i18n.make`):
- `t(key, params?) → string`: chrome text in the UI locale. A missing key gives `''` and one console warning.
- `p(key, params?) → string`: play text through `SG.words.ui`, i.e. the story override first, then the story-locale UI table.
- `line(key, params?) → string`: `p` with variant rotation (`key`, `key_2`, `key_3`, …, with a per-key counter so the same variant does not repeat back to back).
- `text(key) → string|null`, `segments(key, state) → segment[]`, `name(kind, id) → string`, plus the `lang` fields.

Estimated sizes, all under 700 lines: `flow-play` ~560, `stage` ~480, `ui-actions` ~520, `audio-music` ~520, `stage-fx` ~460, `sentence` ~380, `offers` ~360, `scene` ~420, the others 120–400.

---

## 2. Engine gaps: how P2 closes them

### 2.1 (a) Every button writes a readable command, and that sentence parses back

1. `SG.sentence.build(ctx, command)` fills a template from `saga.ui.cmd.*` in the story locale:

| Command | Template key | Placeholders |
|---|---|---|
| `look` | `cmd.look` | — |
| `look:<t>` (thing, person, item) | `cmd.look_at` | `{target}` |
| `take:<t>` / `use:<t>` / `talk:<p>` | `cmd.take` / `cmd.use` / `cmd.talk` | `{target}` |
| `use:<t>><i>` / `give:<p>><i>` | `cmd.use_with` / `cmd.give` | `{target}`, `{item}` |
| `look:<t>><i>` | `cmd.look_with` | `{target}`, `{item}` |
| `take:<t>><i>` | `cmd.take_with` | `{target}`, `{item}` |
| `talk:<p>><i>` | `cmd.talk_with` | `{target}`, `{item}` |
| `go:<dir>`, destination name unique among the listed exits and free of direction and go words | `cmd.go_to` | `{place}` |
| `go:<dir>` otherwise | `cmd.go_dir` | `{dir}` = `saga.ui.dir.<dir>` |
| `go:<custom>` | `cmd.go_exit` | `{exit}` = `exit.<id>.name` |
| `<storyVerb>` / `<storyVerb>:<t>` / `…><i>` | `cmd.verb` / `cmd.verb_target` / `cmd.verb_with` | `{verb}` = `verb.<id>.name` |
| `topic:<id>` / `choose:<id>` | — (the label itself) | — |
| `leave` | `cmd.leave` | — |
| `slot:<s>+<i>` / `slot:<s>-<i>` | `cmd.slot_put` / `cmd.slot_remove` | `{item}` = `slot.<s>.<i>.name`, `{slot}` |

   Names are the first alternative of the `name` key with a leading article removed (`SG.words.bare`, list in `saga.ui.cmd.articles`). The register is telegraphic imperative ("untersuche Fährbuch"), the classic adventure style. `go_to` is used only when the destination name belongs to exactly one current exit, equals no visible entity name, and contains no word of `lex.dirs` or `lex.go`. Otherwise the direction form is used. Each `_with` template holds a word of `lex.verbs.<verb>` of its locale (the built lexicon has the fields `mode`, `verbs`, `go`, `dirs`, `lookAround`, `leave`, `stop`, `suffix`; its table keys are `saga.lex.verb.<v>` and `saga.lex.dir.<d>`).

2. **Runtime:** a click runs the command **id** directly through `flowPlay.run(offer)`. The input shows `offer.sentence` (`input.write`, under 180 ms, instant with reduced motion), the log gets a `{ k:'c' }` echo, and the turn runs. The click never depends on the parser.
3. **Typed equivalence:** `SG.sentence.resolve` first tries `match`, an exact comparison after `lexicon.normalise` and the umlaut fold of `sentence.js` (`ä` to `ae`, `ö` to `oe`, `ü` to `ue`, applied only when `lex.mode !== 'nospace'`, the rule of `parser.js`) against the sentences of all current commands. Typing a sentence that was shown, slot sentences included, therefore always runs the same id. Only after that does it fall through to `SG.parser.parse`, so variations ("untersuche das Fährbuch") also work.
4. **Round-trip tests** (`test-aura-saga-sentence.mjs`):
   - **(i)** For each of the 16 locales, on the golden scene and talk scene in `assets/aura-saga/parser-golden/<locale>.json`, every command's sentence passes `SG.parser.parse(sentence, lang.lex, commands, names)` → `{ kind: 'one', id }` with the same id. Slot commands are excluded because the parser does not reach them; they are covered by `match`. Each golden scene includes an "examine <person>" line.
   - **(ii)** On the probe in `de`, three seeded walks of 60 turns check the same for every listed command at every state. A separate check requires that `resolve` reports `via: 'match'` for a shown sentence.
   - Both (i) and (ii) use `commands.names(pack, state, lang.tables)` and `lang.lex`.
   - **(iii)** Constraints, checked on the synthetic round-trip scene in every locale (section 12.1, i18n suite):
     - The synthetic scene contains all 12 directions (`n ne e se s sw w nw up down in out`), look around, each base verb with a thing, look at a person, talk, each `_with` form, give, a story verb with and without target, go by destination name, and a talk list with topics and leave. A locale whose template or direction word is a stop word of its lexicon fails this test.
     - `build` uses the destination-name form (`cmd.go_to`) only when the name is unique among the listed exits and contains no word of `lex.dirs` or `lex.go`. Otherwise it uses the direction form.
     - Known limits, listed in section 16: a custom exit whose name contains a direction word, and a topic label whose words all occur in a typed leave sentence, resolve to `many` or to the topic when the player types a variation. The shown sentence itself always resolves through `match`.
   - `meta(lang, input)` returns null when the normalised input is empty. Alternatives are compared after `normalise`, and empty alternatives are dropped.
5. Interlude options use the same rule through `interlude.commands/names` and the parser's choice mode. The number keys, the label, or the click all give the same pick.

### 2.2 (b) Sticky presentation and the visible log across save and load

- The envelope carries only `state`, `title`, `at` and `log`, so presentation travels **inside the log**. `log-core.forSave(entries, sticky, win)` returns the last 199 entries plus one final `{ k:'pres', grade, music, fx: [...], sprites: [...], win: { id, instance }|null }`. Because it is the last element, `saveCore`'s `slice(-200)` keeps it.
- `log-core.clean` on load returns `{ entries, sticky, win }`. Ids that are unknown to the pack or to the presets (`scene.GRADE_PRESETS`, `scene.AMBIENCE_IDS`, `scene.FX_TYPES` and the story's own ids) are dropped. A missing `pres` gives `emptySticky()` and `win: null`.
- `win` re-opens an interlude that was on screen when the save was written. `applyOption` is still valid then, because `played < instances`.
- The log stores **keys, not rendered text**, so a restored log re-renders in the current locale, with markers resolved against the **current** state. Consequence: learned words become readable in old lines, and `{meter:x}` shows today's value (decision 15).

### 2.3 Log entry shapes (saved; validated by `log-core.clean`)

`{k:'t', key, sp?, cls?}` story text · `{k:'h', place, variant}` place heading · `{k:'c', s}` command echo · `{k:'u', key, p?}` UI line · `{k:'m', t:'item'|'learn'|'slot'|'record'|'journal', a, b?, c?}` receipt · `{k:'ai', p:[string]}` (P3) · `{k:'pres', …}` (last only).

### 2.4 The other gaps

Every remaining gap is in the table of section 14. Two notes:
- No P1 function changes. The candidate `world.view` returning sprites, fx and ambience was rejected in favour of `SG.scene.describe`, because view is a frozen API used by the director.
- Optional P1 contract change for later, not done in P2: `engine.apply(pack, state, command, ctx)` passing `ctx.endings`, so that `{ ending }` works. Additive alternative used now: stories do not use `{ ending }`; the shelf tracks endings in `progress`.

---

## 3. Screen flow (state machine)

```
boot ──ok──▶ shelf ──open──▶ loading ──ok──▶ play.{explore|talk|beat|window|ending}
  │            ▲   ▲            │                    │  ▲
  └─fail─▶ error.boot           └─fail─▶ error.pack ─┘  │ (Back to shelf)
                │retry▶boot          └──back──▶ shelf    │
 play.* ──Esc / menu word──▶ overlay menu {main|save|load|settings|help} ──Esc/Resume──▶ play.*
 shelf ──Settings──▶ overlay menu {settings} ──Esc──▶ shelf
 play.ending ──Enter "Back to the shelf"──▶ shelf     play.ending ──"Begin again"──▶ loading (fresh seed)
```

- **boot:** `i18n.loadUi(uiLocale)` (falls back to `en`), `net.json(shelf)`, `save.open()`, `readSettings`, `readProgress`.
  - A failed UI table shows `error.boot` with `shell.t('desktop.aura_saga_load_failed')`. That is the only desktop key besides the app name.
  - A failed shelf file shows `saga.ui.app.failed` with a retry.
- **loading:** fetch 8 pack files in parallel (never `ai.json`; build with the stub `ai = { persons: { <ref>: {} } }` made from every `people[id].ai`), then fetch the UI table of the story locale unless it is already loaded, then the story table(s) of the story locale, then `pack.build`. Resume reads `save.read(…, 'auto')`. Schema errors or a failed fetch lead to `error.pack` (`saga.ui.load.pack_failed`, or `text_failed`) with "Back to the shelf".
- **Storage unavailable:** not a state. The shelf note `saga.ui.app.storage_off` and the HUD mark `sg-mark--nosave` appear, and the game runs on the memory store.
- **Damaged save:** not a state either. The shelf shows `saga.ui.error.auto_damaged` and offers only "Begin"; a damaged slot row shows `saga.ui.save.damaged` and is inert.
- Play modes follow the engine state:
  - `ending` when `state.ending`;
  - `window` while an interlude view is open;
  - `beat` when `state.beat`;
  - `talk` when `state.talk`;
  - else `explore`.

Keys (with an empty command line unless stated):

| State | Esc | Enter | Arrows | 1–9 | Tab | Space |
|---|---|---|---|---|---|---|
| boot / loading | — | — | — | — | — | — |
| shelf | — | open the focused cover's primary action | move between covers; ↓ into actions | — | focus order | as Enter |
| play.explore | open menu | queue busy: skip; line has text: submit | ↑/↓ history; PgUp/PgDn scroll log | typed into the line | line non-empty: complete name; empty: focus chips | queue busy: skip; else types |
| play.talk | run `leave` (sentence shown) | as explore | ↑/↓ history | typed | complete topic label | as explore |
| play.beat | open menu | busy: skip; page open: pick focused line; text: submit | ↑/↓ move page focus | pick line n | — | busy: skip |
| play.window | open menu | busy: skip; continue-only: continue; else pick focused | ↑/↓ move | pick option n | — | busy: skip / continue |
| play.ending | back to shelf | activate focused (default "Back to the shelf") | ←/→ between the two buttons | — | focus order | as Enter |
| menu | back one page; on main: close | activate | ↑/↓ items; ←/→ adjust settings | — | focus order inside menu | activate |
| error.* | back to shelf (error.pack) | activate button | — | — | — | activate |

- Ctrl held while the queue is busy fast-forwards to the next input step.
- Meta words (`inventory`, `journal`, …) typed in any play mode open the matching panel or menu page without a turn.
- Panel tabs are buttons in the Tab order after the inventory. The app binds no Alt or Ctrl+letter shortcut.
- The input keeps focus in play. Clicks elsewhere return focus to it after the action.
- No `<form>`, no `confirm()`. Destructive actions (overwrite a page, begin again over an autosave, begin again from the menu) arm on the first press: the button shows the `…again` text for 2.5 s, and a second press within that time acts.

---

## 4. Play screen layout and DOM skeleton

```
div.sg-app[data-sg-screen=play][data-sg-layout=wide|narrow][data-sg-mode=explore|talk|beat|window|ending]
          [data-sg-story=<id>][data-sg-motion=full|reduced][data-sg-type=<type>][data-sg-ornament=<kind>]
          style="--sg-ink;--sg-paper;--sg-accent;--sg-shade;--sg-glow"
  div.sg-screen.sg-play
    div.sg-main
      div.sg-stage-wrap
        canvas.sg-stage[role=img][aria-label=saga.ui.a11y.stage]
        span.sg-hot-label                                   (hover name over a hotspot)
        div.sg-card > canvas.sg-orn, span.sg-card-text      (chapter or phase card)
        div.sg-page[data-sg-page=beat|window|ending]
          h2.sg-page-title · ol.sg-page-lines > li > button.sg-page-line > span.sg-page-num, span.sg-page-text, span.sg-page-cost
          button.sg-page-cont · div.sg-page-tally > span.sg-tally-dot(.sg-tally-dot--found)
      section.sg-log[aria-label=saga.ui.a11y.log]
        div.sg-log-scroll > h3.sg-log-place · p.sg-line(.sg-line--desc|--speech|--beat|--window|--journal|--refuse|--sys|--echo|--mark|--ending)
                               > span.sg-speaker, span.sg-text > span.sg-word(.sg-word--unknown > canvas.sg-glyph | .sg-word--known)
        div.sg-cands > button.sg-chip.sg-chip--cand*
        div.sg-sr[aria-live=polite]                          (finished paragraph for screen readers)
      div.sg-chips > div.sg-chip-group[data-sg-group=things|people|topics] > button.sg-chip[data-sg-kind][data-sg-id]
                                                              > span.sg-chip-name
                   (talk mode: group topics holds the numbered topic chips, 1 to 9, cost on the chip; button.sg-chip.sg-chip--leave comes last)
      div.sg-cmd > span.sg-cmd-prompt, input.sg-cmd-input[type=text][aria-label=saga.ui.input.label], span.sg-cmd-ghost
    aside.sg-rail
      header.sg-hud > span.sg-hud-place, span.sg-hud-phase, div.sg-meters
                      > div.sg-meter.sg-meter--counter|--pips|--gauge[data-sg-meter]
                        > span.sg-meter-name, span.sg-meter-value | span.sg-pip(.sg-pip--on)* | span.sg-gauge > span.sg-gauge-fill
                      span.sg-hud-marks > span.sg-mark.sg-mark--save|--nosave ; button.sg-hud-menu
      nav.sg-compass[aria-label=saga.ui.a11y.compass] > button.sg-exit[data-sg-dir] > span.sg-exit-dir, span.sg-exit-to, span.sg-exit-cost
                      button.sg-compass-look (rose centre = look around) ; div.sg-exit-extra > button.sg-exit.sg-exit--custom
      div.sg-verbs > button.sg-verb[data-sg-verb](.sg-verb--pending|--dim) ; div.sg-verbs-story > button.sg-verb.sg-verb--story > span.sg-verb-cost
      div.sg-inv > button.sg-chip.sg-chip--item*
      div.sg-panels > div.sg-tabs > button.sg-tab[data-sg-tab]* ; div.sg-panel[data-sg-tab=slots:<id>|words:<id>|journal|records]
            slots: div.sg-slot-cell(.sg-slot-cell--full) ; words: div.sg-word-row > canvas.sg-glyph, span.sg-gloss ; journal: p.sg-jline ; records: dl.sg-rec > dt, dd
```

Shelf, menu and error screens:
- `div.sg-screen.sg-shelf > header.sg-shelf-head > h1, p.sg-shelf-sub ; div.sg-shelf-row > article.sg-cover[data-sg-story][tabindex=0] > canvas.sg-cover-art, span.sg-cover-ribbon, h2.sg-cover-title, p.sg-cover-tag, p.sg-cover-meta, div.sg-cover-actions > button.sg-btn.sg-btn--primary, button.sg-btn ; p.sg-shelf-note ; button.sg-btn.sg-btn--quiet`
- `div.sg-menu > div.sg-menu-card > h2.sg-menu-title, ul.sg-menu-list > li > button.sg-menu-item(.sg-menu-item--armed), div.sg-slots > button.sg-slot > span.sg-slot-name, span.sg-slot-title, span.sg-slot-when, div.sg-set > div.sg-set-row > span.sg-set-label, button.sg-set-dec, span.sg-set-value, button.sg-set-inc`
- `div.sg-screen.sg-error|sg-loading > canvas.sg-orn, p.sg-msg, button.sg-btn`

Proportions. The content box is measured by `kit.observeSize`, and the layout is set on `data-sg-layout`.

| Layout | Content width | Arrangement |
|---|---|---|
| `wide` | ≥ 1100 px | Rail 380 px (420 px at ≥ 1500). Main column = the rest. Stage height = min(mainWidth × 9/16, 0.64 × H), centred, 16:9. Below it: log (flex, min 150 px), chips 36 px, command line 44 px, gaps 4 × 4 px. **1280×800 window (content ≈ 1280×768):** rail 380; main 900; stage 873×491; log ≈ 185 px (7 lines at 24 px); chips 36; command 44. Rail: HUD 96, compass 200, verbs 96, inventory 72, panels rest (≈ 300). |
| `narrow` | below 1100 px, down to the minimum window | One column: stage height = min(W × 9/16, 0.46 × H), log, chips, command line, then a 2-row bar (compact compass row with destination names + verbs). HUD is a strip above the stage. Panels become a right-hand drawer toggled by tab buttons in the HUD strip (overlay, not modal). |

- **Minimum window:** 720×520. **Maximised (1920×1050):** wide; stage 1158×651; log ≈ 270 px; log text measure max 72ch, centred under the stage.
- **Story look without per-story CSS:**
  - `SG.scene.look(pack)` reads `story.look = { palette: { ink, paper, accent, shade, glow }, type, ornament }`.
  - `flow` writes the palette as `--sg-*` custom properties and `type` and `ornament` as data attributes on `.sg-app`.
  - `type` ∈ `serif|humanist|grotesk|mono|slab` maps in the one stylesheet to local system font stacks (no font files).
  - `ornament` ∈ `rule|knot|wave|circuit|star|leaf|frost` is drawn by `stagePaint.ornament` into `canvas.sg-orn` dividers (heading rules, page heads, cards, covers).
  - Chrome surfaces (rail, menu card, shelf ground, buttons, fields) read `--vd-mat-*`. Story colours tint only the page, log ink, accents and the stage frame.
  - A missing `look` falls back to the vd-mat palette with `type: serif`, `ornament: rule`.
  - All motion in the CSS lives under `@media (prefers-reduced-motion: no-preference)` **and** `.sg-app[data-sg-motion=full]`.

**Art direction for Part H (binding for the stylesheet).**
- The app fills its window edge to edge on a deep ground (`--sg-shade`); nothing is a card inside a card. The stage carries a 1 px frame in `--sg-accent` at 40 % and a soft outer shadow.
- The log is the page: `--sg-paper` ground, `--sg-ink` text in the story type stack at 17 px with line height 1.55 (18 px when maximised), measure at most 72ch. A place heading is the place name in small caps between two ornament canvases. Speaker names are small caps in `--sg-accent`. Echo lines start with the prompt glyph and are dimmed. Refusals and system lines are italic and dimmed. Receipts are one size smaller with a leading mark.
- The rail is an instrument panel on the desktop material (`--vd-mat-*` surface, border and text tokens). The compass is a 3 by 3 rose with the look button in the centre; each exit is a key with the direction letter small and the destination name large. Verbs are a row of five keys of equal width; a pending verb stays pressed.
- Chips are name tags (text only, no icon, 28 px high, 2 px radius, hairline border); a chip that the pending verb can take is lit, the others are dimmed to 45 %.
- The command line is one field without a box: prompt glyph, text in the story type, the pending ghost in 50 % ink behind the caret. Its focus ring is a 2 px underline in `--sg-accent`.
- A page (choices, interlude options, ending) is a sheet in `--sg-paper` that rises over the lower third of the stage, with numbered lines and the cost at the right edge of a line.
- Every interactive element has a visible `:focus-visible` state (2 px `--sg-accent` outline with 2 px offset) and a pressed state. Hover never moves layout.
- Motion lives only under `@media (prefers-reduced-motion: no-preference)` and `.sg-app[data-sg-motion=full]`: page rise 220 ms, chip pulse 600 ms, HUD value change 400 ms, menu fade 160 ms.

---

## 5. Events, pacing, locks

### 5.1 Steps (`SG.pacing.plan` output)

`step = { s, wait, …fields }` with `wait` ∈ `none|type|pause|fade|input`:

- `say{key, speaker, cls, words}` `wait: type`
- `heading{place, variant, first, fadeMs}` `wait: fade`
- `pause{ms}`
- `hud{meter, from, to, pay}` `none`
- `mark{t, …event fields}` `none`
- `cue{kind, id}` `none`
- `card{key|null, chapter, phase, ms}` `none`
- `stageImage{image|null}` `none`
- `choices{beat, options}` `input`
- `talk{person, on}` `none`
- `topics{person, options}` `input`
- `window{id, instance}` `input`
- `refuse{why, key}` `type`
- `ending{id}` `input`

`choices` step items are `{ id: 'choose:<id>', label: { key }, cost, enabled, why }`. `key` is the engine key `saga.<story>.beat.<beat>.choice.<id>`, and the label is `T.p(key)`.

Ordering rules inside `plan`:
1. Payment = the leading events of the turn: for each key `k` of `opts.command.cost`, the first `meter` event with `id === k`, taken while no non-meter event has occurred. At most one per key. Each becomes `hud{pay: true}` and is removed before rule 2 runs. Rule 2 applies only to events that come after payment and before the command's text.
2. **Receipts after prose:** `item|learn|slot|record|journal|meter` events, after payment, that come before a command's `text` event are moved after that text. A case's effects precede its text in the engine.
3. Before the first `text` event whose key is `saga.<story>.beat.<id>.<n>` for a beat with `scene.image`, insert `stageImage{image}`. For a beat with `lines: 0`, insert it before the `choices` event whose `beat` equals `<id>`. `flow-play.submit` and `run` push `stageImage{null}` before any other step of the next turn.
4. A `phase` event inserts `card` with key `saga.<story>.phase.<phaseId>.name` if `SG.words.has(lang, pack, key)` is true, else `chapter.<chapterId>.name` when the chapter differs from `opts.prevChapter`, else `saga.ui.phase.passes`.
5. Pauses: 500 ms after a description, 350 + 15 ms × words (max 1200) between lines of a beat or topic, +200 ms on a speaker change, 300 ms before `choices`, `window` or `ending`. With reduced motion the text pauses stay the same and `fadeMs` = 120. Words are counted by `SG.text.wordCount` on the text that `SG.text.lookup(lang.tables, key)` returns.
6. The `ending` step is always last. Events after it (for example the probe's `brief_abgeben` journal) are moved before it.

`flow-play` reads the chapter id from the state before the turn and passes it as `prevChapter`.

### 5.2 Event → presentation

| Event | Step | Visual | Sound (`audioSynth.SFX`) | Lock |
|---|---|---|---|---|
| `text` | `say` (cls from key: `place.*.desc\|variant` desc, `beat.*` beat, `journal.*` journal, `speaker` → speech, else line) | Typewriter into `sg-log`; speaker name in small caps | none | none (type-ahead allowed) |
| `place` | `heading` | `stage.show(scene, {fadeMs: 450})`, ornament heading in the log, HUD place name, chips and compass rebuilt after the fade | `step` + ambience crossfade 1.5 s | `fade`: input buffered ≤ 600 ms |
| `meter` | `hud` | counter flips, pip pops, gauge slides 400 ms; hidden meters nothing | `meter_down` / `meter_up` (pitch by direction); hidden silent | none |
| `item` | `mark` | inventory chip slides in or out; receipt `saga.ui.mark.item_give\|item_take` | `take` / `drop` | none |
| `learn` | `mark` | words tab flashes; receipt `mark.learn`; `log.refreshWords` morphs glyphs into glosses | `learn` | none |
| `slot` | `mark` | slot cell fills or empties; receipt `mark.slot_put\|slot_remove` | `slot_put` / `slot_remove` | none |
| `record` | `mark` | records tab flashes; receipt `mark.record` | `quill` | none |
| `journal` | `mark` (text shown by the `say` that `plan` adds for the journal key, cls journal) | journal tab flash | `pen` | none |
| `cue` | `cue` | `scene.cue` updates sticky; `stage.update` (grade 1.2 s, fx in or out, sprites) | music crossfade 2.5 s; `sfx` cue plays now | none |
| `phase` | `card` | card on the stage for 1.6 s; HUD phase label | `phase` (low bell) | none |
| `choices` | `choices` | `uiPage.choices` slides up over the lower stage, lines appear one by one (40 ms stagger), numbers 1–n, cost on line, disabled lines with `whyText` | `page` | `input`: only `choose:*` |
| `talk` | `talk` | on: rail verbs dim (`.sg-verb--dim`), the chip row shows the topics as numbered chips, person sprite glow, `saga.ui.talk.with`; off: back | `talk_on` / `talk_off` | none |
| `topics` | `topics` | topic chips rebuilt in `div.sg-chips[data-sg-group=topics]` (labels, cost) | — | soft `input` |
| `window` | `window` | `flowPlay` opens `interlude`: lines as `say{cls: window}` (italic, accent rule), then options page or `cont` | `window` shimmer | `input` |
| `refuse` | `refuse` | `T.line(key)` variant in `--refuse` style; chips pulse for `target`/`unknown`, compass for `closed` | `refuse` | none |
| `ending` | `ending` | after the queue empties: page with title, lines, tally of found endings; `prefs.noteEnding`; autosave removed | `ending`; music mood `end` | `input` |

- Parser `none` (not an engine event): `T.line('saga.ui.parse.none')`, then `parse.hint` and a pulse of chips and compass. Sound `unknown`.
- `many`: `parse.many` plus `log.candidates` (candidate sentences as chips; click or digit picks).
- **Queue behaviour:**
  - A button click or Enter while busy first calls `queue.flush()` (renders the rest instantly, applies marks), then runs.
  - `skip()` completes the current paragraph; a second skip ends the current pause.
  - `Esc` pauses the queue under the menu. While paused, `push` buffers, timers are cancelled, and `resume()` restarts the current step.
  - Idle hint: after 45 s without input in explore, chips and compass pulse once (no text).
  - Owners: `flow` owns `data-sg-screen`, `data-sg-layout`, `data-sg-type`, `data-sg-motion`, the `audio.unlock` listeners on `.sg-app` and the calls of `audio.setActive`. `flow-play` owns `data-sg-mode`, the 45 s idle hint and the return of focus to the input.
- **Reduced motion** (system, `body.dataset.animations === 'false'`, or setting): no camera drift, sprites hold frame 0, no particles (fog and waterline drawn still), fades 120 ms, page appears without slide, no chip pulse animation (an outline is shown instead). Text speed is a separate setting (`instant` reveals paragraphs at once).
- **P3 voice seam:** P3 adds the voice calls around `say`. P2 has none.

---

## 6. Stage contract

### 6.1 Scene description (`SG.scene.describe(pack, state, sticky, { beatImage })`)

```
sceneDesc = { place, variant, image: id|null,                     // beatImage > variant.image > place.image
  title: placeNameKey, seed: 'place:<id>:<variant>',
  sprites: [{ key, sheet, clip, x, y, layer: 0|1|2, scale, flip, h: number|null, hit: {kind:'person'|'thing', id}|null }],
  hotspots: [{ kind: 'thing'|'person'|'exit', id, rect: [x, y, w, h] }],      // normalised 0..1 of the 1600×900 frame
  fx: [{ id, type, pass, params }], grade: id|null, ambience: id|null,
  music: musicDesc, drift: boolean, look }
musicDesc = { kind: 'none' } | { kind: 'synth', preset, mood: 'calm'|'tense'|'end' }
// kind 'file' is reserved for the phase that brings the first file; P2 never produces it
```

Sources:
- **Places:** `sprites`, `fx`, `ambience` (P1 shapes), plus presentation keys `hotspots`, `stand` (`{ personId: { x, y, layer? } }`), `grade`, `drift` (default true).
- **Variants** may carry `sprites`, `fx`, `ambience`, `grade`, `hotspots`, which replace the place's values. `pack.build` keeps unknown keys.
- **Visible people with `people[id].sheet`** and no sprite of that sheet get one: `stand[id]`, else auto slots x = 0.30 / 0.50 / 0.70, y = 0.88, layer 1, with `hit: { kind: 'person', id }`.
- **Sticky sprites** come from `story.sprites[id] = { sheet, clip, x, y, layer, place? }`. One with `place` shows only there.
- **Story-level keys:** `look`, `effects` (fx defs), `sprites`, `ambiences` (alias map), `synth` (preset id or `{ preset, root, scale, bpm }`), `grades` (P1).
- **Grade resolution:** `variant.grade` > `place.grade` > `sticky.grade`. Interiors keep their own light.

**Cue semantics (`scene.cue`).**
- `grade`: set; `none` clears.
- `music`: `none` stops the music; any other id selects a mood of the preset (section 7).
- `fx`: add a story-wide effect (`story.effects` id or built-in type); `none` clears all.
- `sprite`: add a `story.sprites` id; `none` clears.
- `sfx`: transient, not sticky.

**Validation (`scene.check(pack)`).** The check covers the presentation keys: a palette colour is `#rrggbb` (six hex digits); `type` is one of the five stacks; `ornament` is one of the seven values; `fx` ids resolve (story `effects`, built-in, else error); `drift` is boolean; `hotspots.rect` is four numbers in [0, 1]; `stand` ids are visible people; `ambiences` values are built-in ids or bed objects; cue `fx`, `sprite` and `grade` ids resolve. `sfx` and `music` cue ids are not checked: an unknown `sfx` is silent, and any `music` id selects a mood.

### 6.2 Effects (`SG.scene.FX_TYPES`)

A place `fx` id resolves to `story.effects[id] = { type, …params }`, else to a built-in type of the same name, else it is dropped (`scene.check` reports it). Coordinates are normalised.

| Type | Pass | Parameters (default) | Reduced motion |
|---|---|---|---|
| `rain` | front | density 0.5, angle 12°, speed 1.0, length 0.5, color `#9fb4c8`, alpha 0.35 | none |
| `snow` | front | density 0.4, size 0.5, drift 0.3, speed 0.3, color `#ffffff`, alpha 0.8 | none |
| `dust` | back | density 0.25, size 0.3, speed 0.1, color `#e8d8b0`, alpha 0.35, beam `[x, y, w, h]\|null` (motes in a light cone) | none |
| `embers` | front | density 0.3, rise 0.4, originY 0.92, color `#ff9a3c`, glow 0.6 | none |
| `fog` | back | density 0.4, height 0.45 (band from bottom), speed 0.05, layers 3, color `#c8d0d8` | one still frame |
| `smoke` | back | x 0.5, y 0.7, rate 0.5, rise 0.3, width 0.08, color `#6c6c6c`, alpha 0.3 | none |
| `leaves` | front | density 0.2, wind 0.4, colors `['#a86a2c','#c9a03a']` | none |
| `waterline` | back | meter id\|null, levels `[y or null per meter value]` or y 0.8, color `#2a5a6a`, alpha 0.55, reflect 0.35, wave 0.006 | still line, no ripple |
| `glitch` | post | rate 0.15 bursts/s, strength 0.4, bands 6 | none |
| `candle` | post | x 0.5, y 0.6, radius 0.35, warmth `#ffb060`, flicker 0.5 | steady light |

Draw order: picture or backdrop (with drift) → layer-0 sprites → back fx → layer-1 sprites → front fx → layer-2 sprites → post fx → grade → vignette → crossfade overlay → card.

### 6.3 Grading (`SG.scene.GRADE_PRESETS`; `story.grades` overrides by id)

`grade = { tint, mode: 'multiply'|'screen'|'overlay'|'soft-light'|'color', amount 0..1, vignette 0..1, desat 0..1, lift 0..1, flicker 0..1 }`. Built-ins:
- `dusk` (`#ff9a5a` multiply 0.25, vig 0.25)
- `night` (`#1a2a4a` multiply 0.55, vig 0.35, desat 0.3)
- `candle` (`#ffb060` multiply 0.35, vig 0.5, flicker 0.15)

Transitions mix over 1.2 s (`stageGrade.mix`).

### 6.4 Hit zones and default actions

- `stageSprites.hit` tests hotspots first, then sprite bounding boxes with a `hit`, in reverse draw order.
- Hover shows `sg-hot-label` and a 1 px glow outline.
- Left click runs `offers.primary(entity)`.
- Hover or keyboard focus on a hotspot or chip calls `actions.hint(entity)`: the verb bar lights the verbs that apply to it (`entity.verbs`), and a pending verb lights the chips it can take. There is no context menu and no long-press path.
- Exit hotspots (`kind: 'exit'`, id = dir) run `go:<dir>`.
- Without hotspots or sprites (the probe), the stage is not clickable and chips are the path.

### 6.5 Missing picture

The probe has no art, and P4 brings it, so the stage must look intended without it. `stagePaint.backdrop` paints a "title plate":
- a vertical gradient paper → shade from the story palette;
- three seeded horizon bands (sums of sines keyed by `scene.seed`, so each place has its own silhouette) in ink at 8–18 % alpha;
- a soft glow ellipse in `glow`;
- the place name centred in the lower third in the story type stack, framed by the story ornament.

fx, grade, sprites and cards still apply on top. No broken-image icon, no grey box.

### 6.6 Frame loop

- `kit.clock.frame` drives the loop. A draw happens only when ≥ 33.3 ms have passed since the last one (30 fps cap).
- `needsFrames` is true while a fade, grade mix, card or hover glow runs. With full motion it is also true while drift is on (only when a picture is present), any fx is `moving`, or any sprite clip has more than one frame.
- When false, the stage draws once per change (dirty flag) and requests no frames.
- After 180 s without input the cap drops to 10 fps.
- `kit.watchActive` (shell `isActive()`, `document.hidden`, window hidden or minimised; poll every 400 ms plus `visibilitychange`) calls `stage.setActive(false)`. That cancels frames; resume does one redraw.
- Canvas backing size = CSS size × min(devicePixelRatio, 2), capped at 1920×1080.
- Camera drift: scale 1.04 → 1.08 and a pan of ≤ 3 % over 40 s ping-pong, seeded per place.

### 6.7 Art and atlas files (used from P4; P2 code is ready, the probe requests nothing)

| File | Path |
|---|---|
| Pictures | `/3d/aura-saga/v1/<story>/art/<imageId>.webp`, 1600×900, drawn cover-fit |
| Cover | image id `cover` |
| Ending panels | `ending_<endingId>` |
| Atlas | `/3d/aura-saga/v1/<story>/art/atlas.json`, Runenpfad shape `{ version: 1, sheets: { <id>: { file, w, h, cols, rows, cw, ch, pivot: 'feet'\|'center', refH, default, lazy?, clips: { <clip>: { frames, ms, loop } }, frames: [[sx, sy, sw, sh, ox, oy]] } } }` |

- Sheet `file` must match `^[a-z0-9_-]{1,64}\.webp$`.
- Drawn height = (`sprite.h` ?? `sheet.refH`) × stageHeight / 900 × `scale`.
- `art` requests **only files listed in the story's shelf entry** (`art`, `atlas`; section 9). Nothing that may not exist is ever requested, so there are no 404 console errors in the smoke tests.
- Results, including failures, are cached per session. `picture(null)` resolves `null` without a request.

---

## 7. Audio contract

- **Graph:** sources → bus gains `music` (base 0.5), `ambience` (0.6), `sfx` (0.8), `voice` (1.0, P3) × user volume² (0 when `muted`) → `master` → `DynamicsCompressor` (−18 dB, ratio 3, knee 12) → destination.
- **Unlock:** the `AudioContext` is created on the first `pointerdown` or `keydown` inside `.sg-app` (`audio.unlock()`). Before that, every call only records the wish (current music, ambience), which starts after unlock.
- **Music:** `story.synth` selects a preset from `SG.audioMusic.PRESETS`. Preset shape: `{ root: midi, scale: 'dorian'|'aeolian'|'lydian'|'phrygian'|'minorPent'|'majorPent'|'harmonicMinor', bpm, prog: [[degree]], voices: { pad, pluck?, bell?, bass?, pulse? : { wave, level, attack, release, octave } }, density, moods: { calm, tense, end: { density, bpmScale, voices: [names] } } }`.

  P2 ships one built-in preset, `calm` (the probe uses it). A story brings its own music as data: `story.synth` is either a built-in id or a preset object of the shape above, merged field by field over `calm`. An unknown id falls back to `calm`. The five story presets are written with their stories (P5 to P7), so no engine change is needed for a new story.
- **Scheduler:** look-ahead 0.25 s, pumped by `kit.clock.after(100)` while the music is active and unmuted (not by rAF, which stops with the stage). Seeded by the story id.
- **Music cue:** `scene.musicOf(pack, sticky)` returns `{ kind: 'none' }` for `none`, else `{ kind: 'synth', preset, mood }`. `none` gives silence and fades out over 2 s. Any other id selects the mood of that name if the preset has one, else the mood `calm` (every preset has the moods `calm`, `tense` and `end`). The change of music is a crossfade of 2.5 s.
  - `kind: 'file'` is reserved for the phase that brings the first file and is never produced in P2. No audio file is played in P2.
- **Ambience** (`SG.audioAmbience.BEDS`): `water`, `wind`, `room` (three built-in beds in P2).
  - Each bed is `{ level, layers: [{ noise: 'white'|'pink'|'brown', filter: { type, hz, q }, lfo: { hz, depth }|null, gain }], events: { gap: [min, max] s, kind } }`, with event kinds `drip|gust|creak`. Stories bring further beds as bed objects built from these three event kinds.
  - Place ids resolve through `story.ambiences`: a built-in id (`{ "wasser": "water" }`), `{ base, level }`, or a full bed object of the shape above, so a story can bring its own bed as data. Unknown ids give silence.
  - Crossfade: the new bed starts at 0 and rises over 1.5 s while the old one fades.
- **UI and action sounds** (`audioSynth.SFX`): `step`, `take`, `drop`, `learn`, `slot_put`, `slot_remove`, `quill`, `pen`, `meter_down`, `meter_up`, `phase`, `page`, `pick`, `talk_on`, `talk_off`, `window`, `refuse`, `unknown`, `ending`, `menu_open`, `menu_close`, `save`, `cue`. An `sfx` cue plays the built-in sound of `audioSynth.SFX` with that id; an unknown id is silent.
- **Inactive window:** `audio.setActive(false)` fades master over 200 ms, then `ctx.suspend()`. On active: `resume()` and fade in. `dispose()` closes the context.
- **Settings:** `music`, `ambience`, `sfx`, `muted` live in the settings key (section 8). They are applied with `setTargetAtTime` (0.05 s).
---

## 8. Saves, settings, progress

| Key (all under `aurago.desktop.aura-saga.`) | Content |
|---|---|
| `settings.v1` | `prefs.cleanSettings` shape; raw read only up to 4096 chars; writes debounced 300 ms |
| `progress.v1` | `prefs.cleanProgress` shape |
| `save.<story>.<slot>.v1` | `saveCore.encode(saveCore.wrap(pack, state, { at, title, log: logCore.forSave(...) }))`, slot ∈ `auto`, `1`, `2`, `3` |
| `save.<story>.<slot>.v1.bak` | Raw text of a damaged slot, written once when first found damaged and only if it has at most 400000 characters; removed after the next successful write of that slot |
| `dev.v1` | `"1"` shows dev stories on the shelf |

- **`store` = `{ available, get(k), set(k, v) → 'ok'|'quota'|'off', remove(k) }`.** `save.open()` probes with a write and remove of `probe.v1`. If access throws, it returns a `Map`-backed store with `available: false`.
- **`slotInfo`** = `{ slot, status: 'empty'|'ok'|'damaged', title, at }`, read with `saveCore.decode` plus a format and story check. **`loaded`** = `{ ok, state, entries, sticky, win, error }` (`unwrap`, then `logCore.clean`).
- **Autosave:**
  - Debounced 1500 ms after the queue goes idle following an accepted turn.
  - Forced (no 1500 ms debounce) on `place`, beat `choose:*`, interlude option and menu open. Section 18 joins these to one write per 1000 ms, so a forced write may come up to 1000 ms late.
  - At once, never joined or delayed: `visibilitychange` to hidden, `beforeClose` and `dispose`. They write in the same call, unless the encoded value equals the last written one.
  - Never while `state` is unchanged.
  - On `ending`: `prefs.noteEnding`, then `writeProgress`, then `remove(auto)`. Manual pages stay.
- **Manual save:** the menu save page. A slot press writes at once if the slot is empty; an occupied slot arms first ("press again"). Result line in the menu: `saga.ui.save.done` or the reason.
- **Shelf needs:** `progress.stories[id].endings` (found / `entry.endings`), `last` (`kit.date`), and `save.list(…)` for the `auto` status (`ok` → Resume primary; `damaged` → note, Begin only).
- **Last read:** `flow-play.start` calls `prefs.noteStart(progress, storyId, kit.clock.now())` and `save.writeProgress` after the pack loads, for every begin and resume.
- **Quota and failures:** `write` returns `{ ok: false, reason: 'quota'|'size'|'off' }`.
  - Autosave failure: one in-world line `saga.ui.save.quota` (or `save.failed`) per session in the log, plus HUD mark `sg-mark--save` until a write succeeds. Retried at the next autosave, no sooner than 30 s after the failure.
  - Manual failure: the line on the slot row. Never a dialog.
- **Title:** in the story locale, `saga.ui.save.title` with `{place}` = place name and `{meter}`/`{value}` = the first meter whose `hud` is not `hidden`. `save.title_place` when there is none. `at` = `kit.clock` wall time in ms.
- **New seed:** 8 base-36 characters from `kit.random()`. Session restore of the window: no (section 11).

---

## 9. Story discovery and shelf

- **File:** `ui/3d/aura-saga/v1/shelf.json`, the name used in the design (section 3).
- **Written by hand** (no generator in P2; P5 adds one when real stories exist). Art lists hold bare names matching `^[a-z0-9_-]{1,64}$`.
- **Shape (cap 64 KB):**

```json
{ "v": 1, "stories": [ { "id": "probe", "shelf": "dev", "order": 99, "sourceLocale": "de", "locales": ["de"],
  "endings": 3, "look": { "palette": { "ink": "#1d2730", "paper": "#d9d2c2", "accent": "#b4643c", "shade": "#3a4a58", "glow": "#f2c879" },
  "type": "serif", "ornament": "wave" }, "title": { "de": "Die letzte Fähre" }, "tagline": { "de": "…" },
  "art": [], "atlas": false } ] }
```

- Titles come from `saga.<id>.title`, taglines from the new optional story key `saga.<id>.tagline` (text-key addition; the linter's allowed list grows). Both are per locale present on disk, so the shelf needs no story table. A missing locale shows the source-locale title.
- **`shelf` values:** `true` (shown), `"dev"` (shown when no `true` entry exists, or when `dev.v1` is set), `false` (never).
- **Interim after P2:** the shelf shows the probe cover with ribbon `saga.ui.shelf.test`, meta `saga.ui.shelf.told_in` ("Told in German"), and the note `saga.ui.shelf.coming`.
- **Hiding the probe later** needs no code: the first `shelf: true` story (P5) hides it, except for the dev flag that the smoke test sets.
- **Covers:** `stagePaint.cover` from `look` and title. The `cover` picture is used when listed in `art`.

---

## 10. Locale pipeline and UI keys

### 10.1 Pipeline

- **Story locale:** the UI locale if `entry.locales` contains it, else `entry.sourceLocale`.
  - It governs everything on the play screen: log, command line, chips, compass, verbs, HUD, pages, refusals, lexicon and sentence templates.
  - The UI locale governs chrome: shelf, menu, settings, loading and errors.
  - `i18n.loadUi(uiLocale, signal)` loads the UI table for the chrome; `T.t` uses it.
  - `i18n.loadStory(storyId, storyLocale, sourceLocale, signal)` returns `ui`, the UI table of the story locale, and the story tables. `i18n` keeps loaded UI tables in a map by locale, so a table is requested once.
  - `lang = SG.words.lang(storyLocale, storyUi, tables)` sets `lang.ui = storyUi` and `lang.lex` from the `saga.lex.*` keys of `storyUi` (`SG.lexicon.build`).
- **Sources** (hand-written, not shipped):
  - `assets/aura-saga/i18n/<locale>.json` (flat `saga.ui.*`; `en` is the key master);
  - `assets/aura-saga/lexicon/<locale>.json` (flat `saga.lex.*`).
- **Generated:** `ui/lang/aura-saga/<locale>.json` for all 16 locales by `scripts/aura-saga-i18n.mjs` (`--check`, `--root`). It merges the two sources, sorts keys, and writes `JSON.stringify(obj, null, 2) + '\n'`. Errors, never filled with English:
  - key set differs from `en`;
  - `{placeholder}` set differs from `en`;
  - prefix other than `saga.ui.` or `saga.lex.`;
  - empty value, U+FFFD or control characters;
  - missing `saga.lex.*` keys of plan 2.13, or `mode` not `space|nospace`;
  - over 65,536 bytes.
- **Growth to 16 locales:** 13 new `lexicon/<locale>.json` files (zh and ja `nospace`, all others `space` with their own suffix lists) and 13 new `parser-golden/<locale>.json` files.
  - A golden file holds its own invented scene with **names in that locale**, as the de, en and ja files already do, so it does not depend on the German-only probe text.
  - At least 40 phrases per locale, with `one`, `many` and `none` cases and a talk scene.
  - `test-aura-saga-parser.mjs` grows to the 16 locales, and the sentence round-trip (2.1) runs on the same scenes.
- **Automatic Go tests:** `TestTranslations_AllLanguageFilesExist` and `AllKeysPresentInAllLanguages` (the folder `lang/aura-saga/` gets `en.json`, so all 16 are needed), `NoNestedStructures`, `AllJSONFilesParse` and `NoConflictingCrossSectionValues`. `TestFrontend_JS_HardcodedUIToasts` and `NoLiteralTranslationFallbacks` scan the new modules (no `t('k','x')`, no `t('k') || 'x'`, no `alert`/`confirm`).
  - Assumption: those walkers compare only files directly in a folder, so `probe/de.json` is not held against `lang/aura-saga/en.json`. Part C verifies this first.
- **Story overrides:** any key marked (W) below can be overridden per story as `saga.<story>.ui.<rest>` in the story table, including `_2`/`_3` variants. That is how five genres get their own voice. `SG.words.ui` and `variant` look there first. The linter accepts these keys through `ALLOWED_PATTERNS` in `scripts/aura-saga-lint.mjs`, tested as `ALLOWED_PATTERNS.some((r) => r.test(suffix))`: `/^ui\.[a-z0-9_.]+$/`, `/^tagline$/`, `/^chapter\.[a-z0-9_]+\.name$/` and `/^phase\.[a-z0-9_]+\.name$/`.
- **Tone of the defaults:** plain, quiet second person, no jokes and no genre words, so they fit all five stories.

### 10.2 Complete `saga.ui.*` key list (English; (W) = in-world, story-overridable; `_2`/`_3` = variants)

```
saga.ui.app.name = AuraSaga
saga.ui.app.loading = Opening the shelf…
saga.ui.app.failed = The shelf could not be opened.
saga.ui.app.retry = Try again
saga.ui.app.storage_off = This browser keeps no saves right now. Your progress lasts until the window closes.
saga.ui.shelf.heading = Choose a story
saga.ui.shelf.begin = Begin
saga.ui.shelf.begin_again = Press again to begin anew. The autosave will be replaced.
saga.ui.shelf.resume = Resume
saga.ui.shelf.endings = {found} of {total} endings
saga.ui.shelf.endings_none = No ending found yet
saga.ui.shelf.last = Last read {when}
saga.ui.shelf.told_in = Told in {language}
saga.ui.shelf.test = Test story
saga.ui.shelf.coming = More stories are being written.
saga.ui.shelf.empty = The shelf is empty.
saga.ui.shelf.broken = This story cannot be opened right now.
saga.ui.shelf.settings = Settings
saga.ui.shelf.hint = Arrow keys choose, Enter opens.
saga.ui.load.story = Opening {title}…
saga.ui.load.pack_failed = The pages of {title} would not open. Nothing was lost.
saga.ui.load.text_failed = The text of {title} could not be loaded.
saga.ui.load.back = Back to the shelf
saga.ui.error.auto_damaged = The autosave of this story is damaged. Begin again or load a page.
saga.ui.input.label = Command
saga.ui.input.hint = What do you do?
saga.ui.input.hint_talk = Ask something, or say goodbye.
saga.ui.input.hint_choice = Choose a line, or type it.
saga.ui.input.hint_wait = Enter reads on.
saga.ui.input.hint_ending = Enter returns to the shelf.
saga.ui.area.here = Here
saga.ui.area.people = People
saga.ui.area.ways = Ways
saga.ui.area.carried = Carried
saga.ui.area.actions = Actions
saga.ui.chips.none = Nothing here stands out. (W)
saga.ui.chips.hands_empty = Your hands are empty. (W)
saga.ui.chips.no_way = No way leads on from here. (W)
saga.ui.verb.look = Look
saga.ui.verb.take = Take
saga.ui.verb.use = Use
saga.ui.verb.talk = Talk
saga.ui.verb.give = Give
saga.ui.verb.look_around = Look around
saga.ui.verb.leave = Leave
saga.ui.dir.n = north
saga.ui.dir.ne = northeast
saga.ui.dir.e = east
saga.ui.dir.se = southeast
saga.ui.dir.s = south
saga.ui.dir.sw = southwest
saga.ui.dir.w = west
saga.ui.dir.nw = northwest
saga.ui.dir.up = up
saga.ui.dir.down = down
saga.ui.dir.in = in
saga.ui.dir.out = out
saga.ui.dir_short.n = N
saga.ui.dir_short.ne = NE
saga.ui.dir_short.e = E
saga.ui.dir_short.se = SE
saga.ui.dir_short.s = S
saga.ui.dir_short.sw = SW
saga.ui.dir_short.w = W
saga.ui.dir_short.nw = NW
saga.ui.dir_short.up = Up
saga.ui.dir_short.down = Down
saga.ui.dir_short.in = In
saga.ui.dir_short.out = Out
saga.ui.cmd.look = look around
saga.ui.cmd.look_at = examine {target}
saga.ui.cmd.look_with = examine {target} with {item}
saga.ui.cmd.take = take {target}
saga.ui.cmd.take_with = take {target} with {item}
saga.ui.cmd.use = use {target}
saga.ui.cmd.use_with = use {item} on {target}
saga.ui.cmd.talk = talk to {target}
saga.ui.cmd.talk_with = talk to {target} about {item}
saga.ui.cmd.give = give {item} to {target}
saga.ui.cmd.go_dir = go {dir}
saga.ui.cmd.go_to = go to {place}
saga.ui.cmd.go_exit = {exit}
saga.ui.cmd.verb = {verb}
saga.ui.cmd.verb_target = {verb} {target}
saga.ui.cmd.verb_with = {verb} {target} with {item}
saga.ui.cmd.leave = goodbye
saga.ui.cmd.slot_put = put {item} in {slot}
saga.ui.cmd.slot_remove = take {item} out of {slot}
saga.ui.cmd.articles = the|a|an
saga.ui.cmd.gap = …
saga.ui.meta.inventory = inventory|inv|i
saga.ui.meta.journal = journal|notes|j
saga.ui.meta.carried = You carry: {items}. (W)
saga.ui.meta.save = save
saga.ui.meta.load = load|restore
saga.ui.meta.menu = menu|pause
saga.ui.meta.help = help
saga.ui.meta.again = again|g
saga.ui.help.1 = Type what you do in a few words: look around, go north, or take with the name of something you see.
saga.ui.help.2 = Every button writes its command into the line, so you learn the words by watching.
saga.ui.help.3 = Enter reads on, Esc opens the menu, numbers pick a line on a page.
saga.ui.parse.none = Nothing here answers to that. (W)
saga.ui.parse.none_2 = You turn the thought over, but it leads nowhere here. (W)
saga.ui.parse.none_3 = That is not something you can do here. (W)
saga.ui.parse.none_4 = The words find no hold in this place. (W)
saga.ui.parse.hint = Within reach: (W)
saga.ui.parse.many = Which do you mean? (W)
saga.ui.parse.talk = {name} waits for a question they can answer. (W)
saga.ui.parse.talk_2 = {name} does not follow. Ask about something else. (W)
saga.ui.parse.choice = Choose one of the lines on the page. (W)
saga.ui.parse.too_long = Too many words at once. Try one action. (W)
saga.ui.parse.again_none = There is nothing to repeat yet. (W)
saga.ui.refuse.exit = There is no way in that direction. (W)
saga.ui.refuse.exit_2 = That way does not go anywhere. (W)
saga.ui.refuse.closed = That way is shut for now. (W)
saga.ui.refuse.closed_2 = Not now. It is closed. (W)
saga.ui.refuse.cost = You do not have enough left for that. (W)
saga.ui.refuse.cost_2 = That would cost more than you have. (W)
saga.ui.refuse.unknown = That does nothing here. (W)
saga.ui.refuse.unknown_2 = Nothing comes of it. (W)
saga.ui.refuse.unknown_3 = That is not possible right now. (W)
saga.ui.refuse.target = You cannot find that here. (W)
saga.ui.refuse.target_2 = That is not within reach. (W)
saga.ui.refuse.full = There is no room left for that. (W)
saga.ui.refuse.full_2 = It will not fit. Something has to make room. (W)
saga.ui.mark.item_give = Now carried: {name}
saga.ui.mark.item_take = No longer carried: {name}
saga.ui.mark.learn = Understood: {word}
saga.ui.mark.slot_put = Into {slot}: {name}
saga.ui.mark.slot_remove = Out of {slot}: {name}
saga.ui.mark.record = Written: {label}
saga.ui.phase.passes = Time passes. (W)
saga.ui.talk.with = Talking with {name}
saga.ui.talk.leave = Leave
saga.ui.talk.none = {name} has nothing more to say for now. (W)
saga.ui.page.continue = Read on
saga.ui.page.cost = Costs {cost}
saga.ui.page.disabled = Not possible: {why}
saga.ui.hud.cost = {meter} −{n}
saga.ui.hud.cost_hidden = costs something
saga.ui.hud.meter = {meter}: {value} of {max}
saga.ui.hud.save_failed = The last save did not stick.
saga.ui.hud.storage_off = Saves are off
saga.ui.hud.menu = Menu
saga.ui.why.closed = Closed for now
saga.ui.why.cost = Not enough {meter}
saga.ui.why.full = {slot} is full
saga.ui.panel.words = Words
saga.ui.panel.words_count = {known} of {total} understood
saga.ui.panel.journal = Journal
saga.ui.panel.journal_empty = Nothing noted yet.
saga.ui.panel.records = Records
saga.ui.panel.record_unwritten = Not yet written
saga.ui.panel.slot_free = free
saga.ui.panel.slot_count = {used} of {cap}
saga.ui.word.unknown = unknown sign
saga.ui.menu.title = Paused
saga.ui.menu.resume = Back to the story
saga.ui.menu.save = Save
saga.ui.menu.load = Load
saga.ui.menu.settings = Settings
saga.ui.menu.help = How to play
saga.ui.menu.restart = Begin again
saga.ui.menu.restart_again = Press again to begin again. The autosave will be replaced.
saga.ui.menu.shelf = Back to the shelf
saga.ui.menu.back = Back
saga.ui.menu.hint = Esc returns to the story.
saga.ui.save.page = Page {n}
saga.ui.save.auto = Autosave
saga.ui.save.empty = Empty page
saga.ui.save.damaged = This page is damaged and cannot be read.
saga.ui.save.overwrite = Press again to write over this page.
saga.ui.save.done = Written to page {n}.
saga.ui.save.quota = There is no room left to save. Free a page or clear the browser's site storage.
saga.ui.save.failed = The save did not work.
saga.ui.save.off = Saving is not possible in this browser right now.
saga.ui.save.loaded = You pick up where you left off.
saga.ui.save.load_failed = That page could not be read. Nothing has changed.
saga.ui.save.title = {place} · {meter} {value}
saga.ui.save.title_place = {place}
saga.ui.set.title = Settings
saga.ui.set.music = Music
saga.ui.set.ambience = Ambience
saga.ui.set.sfx = Sounds
saga.ui.set.mute = All sound
saga.ui.set.on = On
saga.ui.set.off = Off
saga.ui.set.volume = {value} %
saga.ui.set.text_speed = Text speed
saga.ui.set.speed_slow = Slow
saga.ui.set.speed_normal = Normal
saga.ui.set.speed_fast = Fast
saga.ui.set.speed_instant = Instant
saga.ui.set.motion = Motion
saga.ui.set.motion_system = As the system
saga.ui.set.motion_full = Full
saga.ui.set.motion_reduced = Reduced
saga.ui.ending.label = Ending
saga.ui.ending.found = {found} of {total} endings found
saga.ui.ending.new = A new ending
saga.ui.ending.known = Read before
saga.ui.ending.locked = Not yet found
saga.ui.ending.again = Begin again
saga.ui.ending.shelf = Back to the shelf
saga.ui.a11y.stage = Picture of the scene
saga.ui.a11y.log = Story text
saga.ui.a11y.compass = Ways out
saga.ui.a11y.pending = Choose a target for: {verb}
saga.ui.lang.cs = Czech
saga.ui.lang.da = Danish
saga.ui.lang.de = German
saga.ui.lang.el = Greek
saga.ui.lang.en = English
saga.ui.lang.es = Spanish
saga.ui.lang.fr = French
saga.ui.lang.hi = Hindi
saga.ui.lang.it = Italian
saga.ui.lang.ja = Japanese
saga.ui.lang.nl = Dutch
saga.ui.lang.no = Norwegian
saga.ui.lang.pl = Polish
saga.ui.lang.pt = Portuguese
saga.ui.lang.sv = Swedish
saga.ui.lang.zh = Chinese
```

The 12 direction keys (`dir` and `dir_short`) each use the value shown above; each `saga.ui.dir.<d>` must be an alternative of `saga.lex.dir`. The 16 language keys name the languages in the UI locale; the values shown are English.

Desktop locale additions (16 files `ui/lang/desktop/<locale>.json`): `desktop.app_aura_saga` = "AuraSaga" (not translated, like StarTrader) and `desktop.aura_saga_load_failed` (en: "AuraSaga could not load its text.").

---

## 11. Registration

| # | File | Edit |
|---|---|---|
| 1 | `internal/desktop/types.go` `BuiltinApps()` (after the StarTrader row) | `{ID: "aura-saga", Name: "AuraSaga", Version: "1.0.0", Icon: "aura-saga", Entry: "builtin://aura-saga", Runtime: BuiltinRuntime, Category: "games", Description: "Illustrated text adventures: type or click, five stories with branches and several endings, playable without AI.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/aura-saga.svg"}}` |
| 2 | `ui/img/desktop-icons/aura-saga.svg` | New, `viewBox="0 0 64 64"`, < 8 KB, starts with `<svg`, no `<script`, `href=`, `<image`, `<foreignObject`, no URL other than the SVG namespace. An open book with a quill. |
| 3 | `ui/js/desktop/core/module-loader.js` (CRLF, 8-space indent) | `'aura-saga': { styles: appStyles('/css/desktop-app-aura-saga.css'), scripts: [ <51 paths from modules.json, base + file, in order> ] },`. Part I checks `APP_I18N_SECTIONS` in this file: if apps that load their own tables are listed there with an empty list, it adds `'aura-saga': []`. |
| 4 | `ui/js/desktop/core/desktop-foundation.js` (CRLF) | `iconGlyph` map: `'aura-saga': 'AS',` · `appGlobalName` map: `'aura-saga': 'AuraSagaApp',` |
| 5 | `ui/js/desktop/core/menus-and-routing.js` (CRLF) | Render branch next to StarTrader: `if (appId === 'aura-saga') { if (!window.AuraSagaApp) { window.AuraDesktopModules.loadAppScript('aura-saga').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err)); return; } return window.AuraSagaApp.render(contentEl(id), id, Object.assign({}, context \|\| {}, { esc, t, api, readonly: desktopReadonly(), notify: showDesktopNotification, lang: <as StarTrader>, isActive: () => state.activeWindowId === id, setWindowBeforeClose: <as StarTrader>, focusWindow: <as StarTrader> })); }` |
| 6 | `ui/js/desktop/core/window-shell-runtime.js` (CRLF) | `presets`: `'aura-saga': { width: 1280, height: 800 },` · `mins`: `'aura-saga': { width: 720, height: 520 },` |
| 7 | `ui/js/desktop/core/session-runtime.js` line 1 | Add `'aura-saga'` **after `'aura-drift'`**, so the `'startrader', 'unkernel'` adjacency that `desktop_unkernel_registration_test.go:75` checks stays intact. Session restore: no. |
| 8 | `ui/lang/desktop/*.json` (16) | `desktop.app_aura_saga`, `desktop.aura_saga_load_failed` |
| 9 | `ui/js/desktop/bundles/main.bundle.js` | `npm run build:ui`, then `npm run check:ui` |
| 10 | Materials | The stylesheet reads `--vd-mat-*`, so no exemption and no edit to `desktop_app_materials_test.go`. |
| 11 | `beforeClose` | `app.js` registers `shell.setWindowBeforeClose(windowId, () => { flushAutosave(); return true; })`. No confirm. |
| 12 | `package.json` `test:aura-saga` | Append the new suites and `node scripts/aura-saga-i18n.mjs --check`. |

**`modules.json` order (51 rows):**
- the 17 P1 core rows unchanged;
- core: `words`, `sentence`, `offers`, `scene`, `pacing`, `interlude`, `log-core`, `prefs`;
- dom: `kit`, `net`, `i18n`, `save`, `art`, `stage-paint`, `stage-grade`, `stage-fx`, `stage-sprites`, `stage`, `audio-synth`, `audio-music`, `audio-ambience`, `audio`, `ui-log`, `ui-input`, `ui-actions`, `ui-hud`, `ui-panels`, `ui-page`, `ui-shelf`, `ui-menu`, `flow-queue`, `flow-play`, `flow`, `app` (last).

---

## 12. Tests (lean)

### 12.1 Node suites

One `PASS <name>` line per check. The lists are complete: implementers write these checks and no others. A check asserts its rule in the simplest way that would fail if the rule broke.

**Kits.** `scripts/aura-saga-test-kit.mjs` (Part 0) exports `CORE_MODULES` and `DOM_MODULES` (by `kind`; `MODULES` stays the full list and `loadCore` still loads all of them, which is why DOM modules have no top-level side effects), applies `scanCore` to core modules only, adds `scanDom(name)` for the DOM-module rules of 1.3 and `probeLang(SG)` (the German `lang` of the probe, built with `SG.words.lang` from `assets/aura-saga/i18n/de.json`, the German lexicon and the probe's table). `scripts/test-aura-saga-kit.mjs` expects the 51 rows. `scripts/aura-saga-dom-kit.mjs` (Part C) exports `loadApp(need, env)` (see R16), `pressKey(el, key)` and `click(el)`.


| Suite (owner) | Checks |
|---|---|
| `test-aura-saga-sentence.mjs` (A) | `fill is single pass, caps values, keeps unknown placeholders` · `story override and variant rotation` · `articles stripped from leading word only` · `build covers every command form` · `go uses destination name only when unique and free of direction words` · `match ignores case, punctuation and umlaut spelling; equal sentences give many` · `meta words resolve before parser; empty input gives null` · `resolve order meta, match, parser; shown sentence reports via match` · `parser round trip probe walks de` · `offers group modes explore talk beat ended` · `why closed, cost, full; cost text names the meter, hidden meter generic` · `pend use and give two-step` |
| `test-aura-saga-i18n.mjs` (A for `de` and `en`; A2 raises the constant `EXPECTED` to the 16 locales) | `sources share en's key set and placeholders` · `lex keys complete, mode valid` · `generated files equal --check output, each under 64 KB` · `parser round trip synthetic scene, every locale` · `zh and ja nospace` (from A2 on) |
| `test-aura-saga-parser.mjs` (A2 extends) | `golden phrases <locale>` for the 16 locales. The 13 new sets have at least 24 phrases each and cover every command form of 2.1 at least once. The existing checks and sets stay. |
| `test-aura-saga-scene.mjs` (B) | `describe merges place, variant, sticky` · `fx ids resolve to defs or built-ins, unknown dropped, limits applied` · `cue updates sticky; none clears; sfx transient` · `music cue picks a mood; none gives silence` · `look rejects bad colours, type and ornament` · `scene.check reports bad presentation data, probe clean` · `pacing payment first, receipts after prose` · `pacing stops at choices, window, ending; ending last` · `pacing beat image override, also for a beat without lines` · `pacing phase card: phase name, chapter change, generic` · `interlude fallback lines and option keys; null without fallback` · `interlude commands parse by number and label` · `log-core clean drops foreign keys, bad ids and ai entries` · `forSave keeps pres last within 200; clean reads only the last pres` · `prefs clean clamps; noteStart sets last; noteEnding isNew once` |
| `test-aura-saga-dom.mjs` (C) | `kit.el sets class and text only; attr allow-list` · `fake clock drives after and frame` · `net caps size, maps errors, never throws` · `net builds versioned same-origin paths only; bad ids give path error` |
| `test-aura-saga-store.mjs` (C2) | `i18n picks locale, falls back to en` · `story locale loads its own ui table; falls back to source locale` · `save round trip with log and pres` · `quota returns reason quota` · `damaged slot reported and kept as .bak` · `unavailable storage gives memory store` · `writeProgress merges with stored progress` |
| `test-aura-saga-stage.mjs` (D) | `missing picture paints a backdrop with three or more fills` · `idle stage requests no frames; running stage caps at 30 fps` · `inactive stops frames, active redraws once` · `reduced motion: no particle draws, short fade` · `grade presets and story overrides` · `every fx type creates and draws in its pass` · `hotspot and sprite hit test by normalised coords` · `art requests only listed files` |
| `test-aura-saga-audio.mjs` (E) | `silent before unlock; unlock builds bus graph` · `square-law volumes and mute` · `inactive suspends, active resumes` · `preset from story.synth, unknown calm` · `music cue plays a synth mood without a request` · `ambience crossfade starts new before old stops` · `every SFX id renders; at most 16 voices` |
| `test-aura-saga-ui.mjs` (F) | `log types segments; unknown glyph; known gloss` · `skip finishes paragraph` · `input history, Tab completion, 200 character limit` · `click writes sentence and runs id` · `pending verb then chip completes` · `topics shown as numbered chips in talk mode` · `compass names, cost and closed reason` · `hud counter, pips, gauge, hidden` · `panels only for what the story has` · `page numbers and keys pick` |
| `test-aura-saga-flow.mjs` (G) | `boot shows probe in dev interim` · `begin plays prolog then explore with offers` · `typed walkthrough to ueberfahrt` · `begegnung plays a fallback and applies mut` · `save page 1, reload, resume restores state, log and grade` · `quota line, game continues` · `damaged autosave: note, Begin only` · `Esc: talk leaves, explore opens menu and pauses the queue, menu closes and resumes` · `ending records progress, removes autosave` · `dispose stops loop, audio and timers` |

The synthetic round-trip scene of the i18n suite uses the invented names `Xolo` (thing), `Brim` (person), `Kesh` (item), `Dravo` (destination) in every locale, so no name collides with a lexicon word.

**Fake environment for `loadApp` (see R16).** `loadApp(need, env)` injects into the sandbox: `document` (fake element tree), `setTimeout` and `clearTimeout` (fake clock), `requestAnimationFrame` and `cancelAnimationFrame`, `performance.now`, `matchMedia(q)`, `ResizeObserver`, `Intl`, `navigator.language`, `Image` (fake with `onload` and `onerror`), `fetch(url, opts) → { status, headers, text() }`, `localStorage` (modes ok, quota, throw), `AudioContext` (fake that records nodes: `createGain`, `createDynamicsCompressor`, `createBuffer`, `createBufferSource`, `createOscillator`, `createBiquadFilter`, `setTargetAtTime`). The fake shell provides `lang`, `t`, `esc`, `isActive`. The backdrop test asserts three or more distinct fill styles or gradient stops in the recorded calls. Pixels are checked by the browser smoke only.

### 12.2 Go guards

Each guard is added by the part that owns the files it reads. No two parts of one wave edit the same Go file.

- `ui/desktop_aura_saga_test.go` (Part C):
  - `TestAuraSagaDomModules`: kind `dom` header `^/\* AuraSaga ([a-z0-9-]+): \S.*\. DOM\. \*/$` with the file's own name, the IIFE loader line last, fewer than 700 lines.
  - Forbidden in every module: `.innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval(`, `new Function`, `import(`, `XMLHttpRequest`, `http://`, `https://`.
  - Seams: `fetch(` and `new Image` only in `net.js`; `localStorage` only in `save.js`; `AudioContext` only in `audio.js`; `document.`, `setTimeout`, `setInterval`, `requestAnimationFrame`, `performance.now`, `Date.now(`, `Math.random(`, `matchMedia`, `ResizeObserver`, `Intl.` only in `kit.js`.
  - `TestAuraSagaClassPrefix`: every literal passed to `kit.el(…, '<cls>')`, `classList.*` or `className` starts with `sg-`.
- `ui/desktop_aura_saga_data_test.go` (new; Part B, then A2):
  - `TestAuraSagaShelf` (B): `3d/aura-saga/v1/shelf.json` parses, is at most 64 KB, every story id has a pack folder, every listed art file exists.
  - `TestAuraSagaUiLocales` (A2): 16 files in `lang/aura-saga/`, flat strings, identical key sets, prefixes `saga.ui.` and `saga.lex.`, no empty value, the placeholders of `en`, each at most 65,536 bytes. The probe folder test stays.
- `ui/desktop_aura_saga_registration_test.go` (new; Part I):
  - `TestAuraSagaStylesheetScoped`: every selector of `css/desktop-app-aura-saga.css` starts with `.sg-app`; no `@import`; no remote `url(`; contains `--vd-mat-`.
  - Literal keys: every literal `'saga.ui.…'` in the modules exists in `lang/aura-saga/en.json`.
  - Registration:
    - the `BuiltinApps` row fields and metadata;
    - logo checks;
    - the loader script list equals `modules.json` order (block found by `'aura-saga': {` and ended at `"\n        },"`);
    - needles in `menus-and-routing.js`, `desktop-foundation.js` (`'aura-saga': 'AuraSagaApp'`, `'aura-saga': 'AS'`), `window-shell-runtime.js` (`'aura-saga': { width: 1280, height: 800 }`, `'aura-saga': { width: 720, height: 520 }`), `session-runtime.js` line 1 and `main.bundle.js`;
    - `desktop.app_aura_saga` in all 16 desktop locales.

### 12.3 Browser smoke `TestDesktopAuraSagaBrowser` (`ui/desktop_aura_saga_browser_test.go`)

Gate `requirePrecisionBrowserSmoke`, which runs only with `AURAGO_RUN_BROWSER_SMOKE=1`. It falls into the existing `Desktop A-D` shard, so no workflow edit is needed. Browser: `desktopAuditBrowserWithAPI` with `mute-audio`; the run fails on any console error or exception (autoplay messages ignored).

1. `localStorage` clear of `aurago.desktop.aura-saga.*`, set `dev.v1 = "1"`, `auditTest.openApp('aura-saga')`. Wait for `.sg-app[data-sg-screen=shelf]` and the probe cover.
2. Enter, then wait for `[data-sg-screen=play]`. Press Enter until the prolog is done. The stage canvas is ≥ 300×169 and not single-coloured (sampled pixels differ).
3. Type `untersuche Fluss` + Enter: the log contains the `thing.fluss.look.default` text.
4. Click verb `use`, then chip `Bank`: the input shows the sentence; the beat page opens. Wait for `[data-sg-mode=beat]`, then press `2`: the page closes.
5. Click the compass exit to `haus`: `data-sg-mode=explore`, heading `Das Fährhaus`, chips include `Fährbuch`.
6. Click the exit back to `steg`: the interlude page (window) with two options appears. Wait for `[data-sg-mode=window] .sg-page[data-sg-page=window]`, then press `1`.
7. Esc opens the menu; save to page 1 (`saga.ui.save.done`); Esc closes.
8. Close the window and reopen: the shelf shows Resume. Resume: the place is `steg`, the log is restored, the turn count matches `debug.snapshot()`.
9. Emulate `prefers-reduced-motion: reduce`: `debug.snapshot().frames` does not grow over 2 s while idle.

---

## 13. Implementation parts

| Part | Owns (files) | Depends on | Wave |
|---|---|---|---|
| **0 Scaffold** | `assets/aura-saga/modules.json` (51 rows); stub files for the 34 new modules (header, IIFE, empty `SG.<name> = {}`); stub suites `test-aura-saga-{sentence,i18n,scene,dom,store,stage,audio,ui,flow}.mjs` (print `ok 0 checks`); stub `scripts/aura-saga-i18n.mjs` (exit 0); `scripts/aura-saga-test-kit.mjs` and `scripts/test-aura-saga-kit.mjs` (kinds, 51 rows, `scanDom`, `probeLang`); the `package.json` line | this contract | 0 |
| **A Command language** | `words.js`, `sentence.js`, `offers.js`; `assets/aura-saga/i18n/{en,de}.json`; real `scripts/aura-saga-i18n.mjs`; `test-aura-saga-sentence.mjs`, `test-aura-saga-i18n.mjs`. It writes no `ui/lang/aura-saga/*.json` yet. | 0 | 1 |
| **B Scene and pacing core** | `scene.js`, `pacing.js`, `interlude.js`, `log-core.js`, `prefs.js`; `test-aura-saga-scene.mjs`; `ui/3d/aura-saga/v1/shelf.json` (by hand); `scripts/aura-saga-lint.mjs` (`ALLOWED_PATTERNS`, `scene.check`); probe: `ui/3d/aura-saga/v1/probe/story.json` and `places.json` (presentation keys only: `look`, `ambiences`, `effects`, place `fx`, `ambience`, `grade`), `assets/aura-saga/stories/probe/text/de/04-system.md` (tagline, phase names), regenerated `ui/lang/aura-saga/probe/de.json`; `ui/desktop_aura_saga_data_test.go` (`TestAuraSagaShelf`) | 0 | 1 |
| **C Foundation** | `kit.js`, `net.js`; `scripts/aura-saga-dom-kit.mjs`; `test-aura-saga-dom.mjs`; `ui/desktop_aura_saga_test.go` (additions of 12.2) | 0 | 1 |
| **C2 Storage and locale loading** | `i18n.js`, `save.js`; `test-aura-saga-store.mjs` | A, B, C | 2 |
| **A2 Locales** | the 14 other files of `assets/aura-saga/i18n/`; 13 new lexicons; 13 new golden sets; `ui/lang/aura-saga/<16>.json` (generated, all at once); `scripts/test-aura-saga-parser.mjs`; `EXPECTED` in `test-aura-saga-i18n.mjs`; `TestAuraSagaUiLocales` in `ui/desktop_aura_saga_data_test.go` | A, B | 2 (may run until wave 4; must be done before I) |
| **D Stage** | `art.js`, `stage-paint.js`, `stage-grade.js`, `stage-fx.js`, `stage-sprites.js`, `stage.js`; `test-aura-saga-stage.mjs` | B, C | 2 |
| **E Audio** | `audio-synth.js`, `audio.js`, `audio-music.js`, `audio-ambience.js`; `test-aura-saga-audio.mjs` | B, C | 2 |
| **F Play widgets** | `ui-log.js`, `ui-input.js`, `ui-actions.js`, `ui-hud.js`, `ui-panels.js`, `ui-page.js`; `test-aura-saga-ui.mjs` | A, C, D | 3 |
| **H Look** | `ui/css/desktop-app-aura-saga.css`; `ui/img/desktop-icons/aura-saga.svg` | the DOM skeleton of section 4 | 3 |
| **G Flow and screens** | `flow-queue.js`, `flow-play.js`, `flow.js`, `ui-shelf.js`, `ui-menu.js`, `app.js`; `test-aura-saga-flow.mjs` | A, B, C, C2, D, E, F | 4 |
| **I Registration and smoke** | `internal/desktop/types.go`, `module-loader.js`, `desktop-foundation.js`, `menus-and-routing.js`, `window-shell-runtime.js`, `session-runtime.js`, `main.bundle.js` (rebuilt), `ui/lang/desktop/*.json` (16), `ui/desktop_aura_saga_registration_test.go`, `ui/desktop_aura_saga_browser_test.go`; both AuraSaga `AGENTS.md` guides and plan addendum notes | A2, G, H | 5 |

Waves: 0 → {A, B, C} → {A2, C2, D, E} → {F, H} → G → I. Every part runs `npm run test:aura-saga` and `go test ./ui -run "(?i)(AuraSaga)" -count=1`. Part I also runs the shell-registration Go tests, `npm run check:ui` and the smoke test with `AURAGO_RUN_BROWSER_SMOKE=1`. Part 0's stubs become each owner's files from then on, so no two parts of one wave write the same file.

---

## 14. Engine gaps and their handling

| # | Gap (engine-api.md part K) | P2 handling |
|---|---|---|
| 1 | No readable command sentence | `SG.sentence.build` with `saga.ui.cmd.*`; clicks run ids; `match` + parser for typing; round-trip suite in 16 locales |
| 2 | No reason for disabled commands | `SG.offers.why` (`closed` from `world.isOpen`, `cost` from `rules.canPay`, `full` from slot cap) + `saga.ui.why.*`; cost shown on every button before the click |
| 3 | `world.view` lacks sprites, fx, ambience, person sheets | `SG.scene.describe` reads place, variant and story presentation keys and `people[id].sheet` (additive; view untouched) |
| 4 | `window` event without keys; fallback without keys | `SG.interlude.open` builds line and option keys via `pack.textKey`; synthetic choose commands; `applyOption` with `interlude.choice` |
| 5 | `ending` event without keys | `SG.pacing.ending` builds `ending.<id>.title` and `.n` until a key is missing |
| 6 | Parser `many` returns ids only | `SG.sentence.labelOf` / `build` give chip labels and sentences for candidates |
| 7 | `saga.ui.refuse.*` texts missing | In `ui/lang/aura-saga/<locale>.json` with `_2`/`_3` variants and per-story overrides; unused `exit` kept for safety |
| 8 | Cue events transient, not in state | `sticky` updated by `SG.scene.cue`; saved as the final `pres` log entry; restored by `logCore.clean` |
| 9 | Visible log not reproducible after load | Log stores keys (`log-core` shapes), re-rendered with the current state |
| 10 | `scene.image` of beats never emitted | `pacing` inserts `stageImage` before the first beat text (or before `choices` for beats with `lines: 0`); `flow-play.submit` and `run` clear it before the next turn |
| 11 | `meter`/`slot`/`record` name keys unread | HUD, panels and receipts read them through `SG.words.name` and `T.text` |
| 12 | `commands.names` accepts arrays only | `lang.tables` is always an array |
| 13 | No locale fallback or loading in core | `SG.i18n`: story locale = UI locale if present, else source locale; tables array with the source table as backup |
| 14 | Built pack carries `ai.json` secrets to the browser | Client never fetches `ai.json`. It builds with the stub `ai = { persons: { <ref>: {} } }` made from every `people[id].ai` (verified on the probe: `packSchema.check` passes with the stub and fails with `ai: {}`, because people reference their persona) |
| 15 | No story index | `shelf.json`, written by hand, with titles, taglines, look and asset lists |
| 16 | No inventory snapshot event | UI mirrors `state.items` after each turn; `item` events only animate |
| 17 | Talk mode survives a move | Presentation follows `state.talk` (topics stay); no change |
| 18 | `refuse full` inside a successful turn | Treated as an in-world line after the turn's prose |
| 19 | `{ ending }` condition always false (no ctx) | Not closed in P2; open P1 contract change (section 2.4); shelf uses `progress` |
| 20 | `director.plan` returns no hits; breaker never resets | Untouched in P2 (no prefetch); seam `SG.ports.ai` for P3 |
| 21 | No zh lexicon | Part A2 adds zh (`nospace`) and 12 more |
| 22 | Lexicon `normalise` ignores `lex` | No change needed; `sentence.match` applies `lexicon.normalise`, then its own umlaut fold (a constant in `sentence.js`, applied when `lex.mode !== 'nospace'`) |

---

## 15. Decisions taken on the user's behalf

1. The play screen runs in the story locale (German for the probe even on an English desktop); chrome follows the desktop locale.
2. Command sentences are telegraphic imperatives with leading articles removed ("untersuche Fährbuch").
3. Clicks run the command id directly; typing the shown sentence is guaranteed equal by an exact-match pass before the parser.
4. Clicking a person talks; clicking a thing or item looks; hovering a chip or hotspot lights the verbs that apply to it. No context menu, no verb ring.
5. The compass centre is "look around"; exits show destination names, cost and closed state.
6. AI windows play hand-written fallbacks at once in P2; no AI or narrator toggle is shown until P3.
7. The client never fetches `ai.json` and builds the pack with a persona stub.
8. Default text speed is 45 characters per second; there is no typing sound; text auto-advances and Enter or Space skips.
9. Destructive actions arm on the first press and act on a second press within 2.5 s instead of asking in a dialog.
10. Reaching an ending deletes the autosave and keeps manual pages; the shelf then offers "Begin".
11. A restored log re-renders with the current state: learned words become readable in old lines, and meter markers show current values.
12. The app opens maximised like the other games (restored size 1280×800, minimum 720×520) and is not restored with the desktop session.
13. One game session per window, with no cross-window synchronisation (last autosave wins).
14. The probe gains presentation data (look, ambience, fog, a candle grade in the ferry house, a flood waterline) so that P2 can be judged without art.
15. Shelf interim: the probe is shown as "Test story" while no real story exists; it hides itself when the first real story ships (dev flag excepted).
16. P2 ships one procedural music preset (`calm`) and three ambience beds (`water`, `wind`, `room`); each story brings its own preset and beds as data in its pack. Music cues play the synth preset in the cue's mood. No audio file is played in P2.
17. Grade priority: variant over place over cue, so interiors keep their own light at night.
18. Stories may override any in-world line in their own voice through `saga.<story>.ui.*`.
19. Typed meta words (`inventory`, `journal`, `save`, `load`, `menu`, `help`, `again`) work without costing a turn.
20. Idle stage animation drops to 10 fps after three minutes without input.

---

## 16. Risks and open points

1. **Global i18n bundle:** `internal/i18n` merges every JSON under `ui/lang/**` into one bundle per language. Story tables (up to 450 KB per story and locale) and the 64 KB UI table join it. Whether that bundle is sent to every desktop page is an assumption to check before P5; StarTrader already adds 640 KB per locale the same way.
2. **Templates in inflected languages:** pl, cs, el and hi templates may parse but read awkwardly. The round trip proves parseability, not grammar; the P7 native review must cover `saga.ui.cmd.*`.
3. **Name collisions:** a destination name that equals a thing name, or an alias overlap, can turn `go_to` into `many`. The builder falls back to `go_dir`, and the probe walk test catches what remains, but full stories need the same walk test (P5).
4. **`ai.json` stays reachable:** it is still served statically under `ui/3d/` (spoilers), even though the client does not fetch it. P3 should decide whether to move it to `assets/` and serve a reduced persona view.
5. **`{ ending }` unusable:** the condition stays always false until the engine passes `ctx.endings`. Authors of P5/P6 must not use it, or P3 takes the contract change.
6. **Fake DOM vs. browser:** layout, typewriter timing, `ResizeObserver` and audio are only proven by one opt-in smoke test. A visual harness run (screenshots at 1280×800, 760 px and maximised) before acceptance is advised.
7. **Assumptions to verify early in Part C:**
   - the i18n folder walkers do not compare `probe/de.json` with `lang/aura-saga/en.json`;
   - the linter's other passes accept the presentation keys on places and variants (the pack schema does, which a probe run showed); from Part B on `scene.check` inside the linter is what validates them.
8. **Size of Part A2:** 14 UI translations, 13 lexicons and 13 golden sets in one part. If it slips, split it by locale, with one owner committing the 16 generated files at once.
9. `art.js` and `stage-sprites.js` are tested with fakes only. Their proof in a real browser comes with the first picture and sheet (P4).
10. **Known limits of typed input:** a custom exit whose name contains a direction word, and a topic label whose words all occur in a typed leave sentence, resolve to `many` or to the topic when the player types a variation. The shown sentence itself always resolves through `match`.

---

## 17. Amendments after the first draft (already worked into the text above)

| # | Change | Reason |
|---|---|---|
| 1 | No verb ring, no verb buttons inside chips, no right-click or long-press path. Instead `actions.hint(entity)`: verbs and targets light each other. | One control path (design section 1); fewer widgets to learn and to test. |
| 2 | Two layouts (`wide`, `narrow`) instead of three. | The narrow layout already reaches the minimum window. |
| 3 | The app opens maximised (`open_maximized`), restored size 1280 by 800. | Same as the other games; the scene is the screen. |
| 4 | Meta words reduced to `inventory`, `journal`, `save`, `load`, `menu`, `help`, `again`; new line `saga.ui.meta.carried`. No Alt shortcuts. | `words` and `records` can collide with story nouns; shell shortcuts were an unverified assumption. |
| 5 | No typing sound and no hover sound; the setting `typeSound` is gone. | Neither answers an action of the player. |
| 6 | One built-in music preset (`calm`) and, after the v3 cut, three ambience beds (`water`, `wind`, `room`); stories bring presets and beds as pack data. | A new story must not need an engine change; presets are tuned with the story they belong to. |
| 7 | The pack is built with a persona stub, not with `ai: {}`. | Verified: `ai: {}` fails the schema check because people reference a persona. |
| 8 | The P1 test kit and its suite change in Part 0 (module kinds, 51 rows, `scanDom`). | Verified: the suite pins 17 core rows and scans every listed module as core. |
| 9 | Art direction for the stylesheet added to section 4. | Part H had only the element tree to work from. |

Verified by a probe run against the engine on main (452d4d269): presentation keys on the story, on places and on variants survive `packSchema.check` and `pack.build` unchanged; `director.pickFallback` returns `{ id, when, lines: <count>, options: [{ id, bundle }] }`.

---

## 18. Security rules (binding for every part)

**words**
- `fill` makes a single pass over the template. A value is a string or a finite number. Strings pass `SG.util.plainLine(value, 200)`. Any other value leaves the placeholder as it is. Text that came from a value is never scanned for placeholders again.

**sentence**
- Command ids come only from `SG.commands.list` and `interlude.commands`. No id is built from typed, stored or generated text.
- If two commands have the same normalised sentence, `match` gives no single id and `resolve` returns `many` with both.
- Input longer than 200 characters is refused before it is normalised (`{ kind: 'none', why: 'long' }`).
- No `RegExp` is built from table or pack data. Word lists are split on `|` and compared as strings. The help words contain no `?`.

**scene**
- `look(pack)`: a palette value must match `^#[0-9a-fA-F]{6}$`, `type` must be in the type table, `ornament` in the ornament list. Any other value gives the default of that field.
- Limits in `describe`: at most 6 effects, 400 particles per effect, 24 sprites, 64 hotspots. Numbers are clamped to the ranges of section 6. Colours must be hex as above. Atlas frame numbers are integers inside the sheet.
- Maps keyed by ids from data are `Object.create(null)`, or every read checks an own key.

**kit**
- `kit.attr(el, name, value)` sets only `aria-*`, `data-sg-*`, `role`, `tabindex`, `type`, `maxlength`, `autocomplete`, `autocapitalize`, `spellcheck`, `inputmode`, `placeholder`, `disabled`, `hidden`, `width`, `height`, `lang`, `dir`. Any other name is ignored.
- Colours reach the DOM only through `el.style.setProperty('--sg-<name>', value)` with a value that `scene.look` validated.
- No class name and no selector string is built from a pack id. Ids go into `data-sg-*` attributes and are compared by value.

**ui-log**
- The class of a log entry is one of `line`, `desc`, `speech`, `beat`, `window`, `journal`, `refuse`, `sys`, `echo`, `mark`, `ending`. Any other value becomes `line`.
- The DOM keeps at most 400 entries. A candidate list has at most 9 entries.

**stage-paint**
- Text drawn on the canvas has at most 60 code points and uses a font of the type table only.
- Glyphs are shapes derived from a hash of the word id. Data text is never drawn as a glyph.
- The backdrop of a missing picture is cached per place and size.

**net**
- `net.paths.*` validate their parts: story and image ids with `SG.util.isId`, the locale against the 16 codes, a sheet file against `^[a-z0-9_-]{1,64}\.webp$`. An invalid part gives the error `path` and no request.
- `?v=` is `root.BUILD_VERSION` when it matches `^[A-Za-z0-9._-]{1,128}$`, else `dev`. A 409 answer gives the error `http` and is not retried.
  The server's build version is the id of its asset set, 64 hex characters (`uiBuildVersion` in
  `internal/server/server_routes_ui.go`), and it answers 409 to any other `v`. The first version of this rule allowed
  40 characters, so on a real server every request went out as `v=dev` and the app did not start (fixed 2026-12-05);
  the browser test now serves the app's files under the server's rule.
- An image load times out after 15 s. An image wider or higher than 4096 px is refused (`size`).

**art**
- Art lists hold bare names (`^[a-z0-9_-]{1,64}$`). Only `net.paths` builds a path from them.

**audio**
- Bed values are clamped: gain 0 to 1, frequencies 20 to 12000 Hz, at most 2 events per second.
- At most 16 SFX voices sound at once. The oldest stops first.

**log-core**
- `clean` keeps only the fields of 2.3 for each kind. Text keys must start with `saga.<storyId>.` or `saga.ui.`. Ids must exist in the pack. Strings pass `SG.util.plainLine(value, 200)`. Parameter objects are flat with at most 6 strings or finite numbers. Entries of kind `ai` are dropped in P2. Every other kind is dropped.
- Only the last `pres` entry is read. Its ids are checked against the pack and the tables of `scene`. `win` is accepted only for a window of the pack that still has instances left in the loaded state. The flow reopens it through `interlude.open` with `ai = null`.

**prefs and save**
- Progress holds at most 16 stories and 16 endings per story. Ids pass `SG.util.isId`.
- A `.bak` copy of a damaged slot is written only when the raw value has at most 400000 characters. It is removed after the next successful write of that slot.
- `writeProgress` reads the stored progress again and merges before it writes: endings as a union, `runs` as the larger number, `last` as the later time.
- Autosaves are joined to at most one write per 1000 ms and skipped when the encoded value equals the last written one. The three writes of section 8 that happen at once (hidden page, `beforeClose`, `dispose`) are not delayed by the join. After a quota failure the next attempt comes no sooner than 30 s later.

**ui-input**
- The input has `maxlength=200`. The history lives in memory only and holds 50 entries.

**flow**
- `debug.snapshot()` returns exactly `{ screen, mode, storyId, placeId, turns, frames, queueBusy, saveStatus, meterIds }`.
- Console output contains only key names, reason codes and pack ids. It never contains story text, typed input or save data.
- The queue holds at most 200 steps. On overflow it flushes.

## 19. Changes after the contract reviews

One line per decision taken on the two contract reviews. Section numbers refer to this version.

| Id | Section changed | What changed |
|---|---|---|
| A1 | 1.2 scene, 1.3 net, audio-music, 6.1, 6.7, 7, 9, 14, 15 (16), 16 (item 9) | No audio files: `net.buffer` and audio paths removed; `musicOf` returns none or synth; music cue ids are moods; `sfx` file map, `music` file map and shelf audio lists removed; risk line added. |
| A2 | 6.3 | Built-in grades are `dusk`, `night` and `candle`; stories define others. |
| A3 | 7, 15 (16), 17 (6) | Three ambience beds (`water`, `wind`, `room`); event kinds `drip`, `gust`, `creak`. |
| A4 | 1.2 interlude, 1.3 kit, flow, ui-menu, audio, 5.2, 7 | P3 seams declared, not called: `SG.ports` set in `flow.js`; `uiMenu.addRow` and `audio.duck` removed; voice calls removed; interlude lines are text keys only, `fact` is null. |
| A5 | 9, 11 (item 12), 13, 14 (row 15) | No shelf generator; `shelf.json` written by hand; `shelf-source.json` and the generator removed. |
| R1 | 2.1 step 3, 14 (row 22) | `match` folds umlauts with a constant in `sentence.js`; `parser.js` unchanged. |
| R2 | 1.1 lang, 1.2 words, 1.3 i18n, 3 loading, 10.1 | Story-locale UI table loaded; `loadUi`, `loadStory` and `lang` signatures set; `words.lang` added. |
| R3 | 5.1 rules 1 and 2 | Payment is the leading meter events per cost key, marked `hud{pay}`; receipts move after text only after payment. |
| R4 | 1.2 pacing, 5.1 rules 4 and 5 | `plan(pack, lang, events, opts)` with `prevChapter`; key and word checks through `words` and `text`. |
| R5 | 2.1 table, 2.1 names paragraph, 10.2 | Templates `cmd.look_with`, `cmd.take_with`, `cmd.talk_with` added. |
| R6 | 2.1 (i) and (ii) | Round-trip tests call `SG.parser.parse`; a separate check requires `via: 'match'`. |
| R7 | 2.1 table (go row), 2.1 (iii) | Destination-name form only when unique and free of direction words; constraint (iii) replaced; known limits in 16. |
| R8 | 5.1 rule 3 and reset | Picture inserted before beat text, or before `choices` for `lines: 0`; reset by `flow-play.submit` and `run`. |
| R9 | 1.2 dependency column, 1.2 header, 2.2 | `log-core` depends on `util`, `pack`, `scene`; `interlude` on `words`; `pacing` on `words`; presets named; no core module calls a DOM module. |
| R10 | 13 | Waves and dependencies aligned; `stage-paint` and `save`/`i18n` moved. |
| R11 | 1.3 flow-queue, 5.2 queue | `pause()`, `resume()`, `paused()` added. |
| R12 | 8 | `prefs.noteStart` called by `flow-play.start` on begin and resume. |
| R13 | 1.2 scene, 13 (part B) | The linter runs `scene.check`; the app does not call it. |
| R14 | 10.1 | Linter accepts keys through `ALLOWED_PATTERNS`. |
| R15 | 6.1 | Validation of presentation keys in `scene.check`. |
| R16 | 12.1 (after the table) | Fake environment of `loadApp` listed. |
| R17 | 4, 5.1, 5.2 | Topics are numbered chips in the chip row in talk mode; rail verbs dim. |
| R18 | 12.3 steps 4 and 6 | Waits before pressing `2` and `1`. |
| R19 | 5.1 choices, 5.2 choices | Choice items carry `label: { key }`. |
| R20 | 1.2 interlude, 2.1 (iii) meta | Choice names have kind `choice`; `meta` returns null for empty input. |
| R21 | 5.2 queue behaviour | Owners of data attributes, listeners, idle hint and focus named; voice call dropped with A4. |
| R22 | 10.2 | Every direction and language key written out; no ellipsis. |
| R23 | 1.3 DOM rules | Browser global list identical to 12.2, with `Intl.`. |
| R24 | 1.2 header, 12.1 | `scanDom` only in the test kit; core header ends `DOM-free.`. |
| R25 | 11 (item 3) | `APP_I18N_SECTIONS` check added, conditional as decided. |
| R26 | 1.2 offers | Slot put listed by `found_<item>` flag; `full` from the cap. |
| R27 | 12.1 | Covered by R16 (`navigator.language`, fake shell `lang`). |
| R28 | none | No change needed. |
| R29 | 12.3 gate | Gate runs only with `AURAGO_RUN_BROWSER_SMOKE=1`. |
| E | 18 | New section: security rules for every module. |

---

## 20. Build notes (these win over sections 1 to 19)

Finished parts sometimes had to settle a detail the contract left open or got wrong. This section lists those details in the order the parts were built. Read the module itself for anything not listed.

### Part 0 (scaffold)

- `scripts/aura-saga-test-kit.mjs` exports `MODULES`, `CORE_MODULES`, `DOM_MODULES`, `loadCore`,
  `readPackFiles`, `scanCore(name, source?)`, `scanDom(name, source?)`, `probeLang(SG)`.
- `scanDom` and the Go guard scan comment lines too. Do not write `document.`, `localStorage`,
  `AudioContext`, `fetch(`, `http://` or another guarded word in a comment of a module that may not use it.
- `AudioContext` is matched as a substring: only `audio.js` may name it. `audio-synth.js`,
  `audio-music.js` and `audio-ambience.js` receive the context as an argument.
- Objects returned from the vm sandbox have foreign prototypes. A test that compares them with
  `assert.deepStrictEqual` must compare `JSON.parse(JSON.stringify(value))`.
- A pack of the test story must be built with a persona stub:
  `files.ai = { persons: { <ref>: {} } }`, one entry per person that names an AI persona.

### Part A (words, sentence, offers, locale sources)

- `words.ui`, `words.variant` and `words.has` accept a key with or without the `saga.ui.` prefix
  (`parse.none` and `saga.ui.parse.none`). `has` also takes full story keys
  (`saga.probe.place.steg.name`). A story override of a UI line is `saga.<story>.ui.<rest>` in
  `lang.tables`. `words.name` returns the id when no name exists.
- `words.variant(lang, pack, key, n)` wraps any integer `n` over the existing lines `key`, `key_2`, ….
- `sentence.build(ctx, command)` takes optional `ctx.commands` and `ctx.names`. Labels of interlude
  choices come from `ctx.names` (kind `choice`).
- `sentence.pending` and `offers.pend` take picks as `{ kind, id }` objects or bare ids.
- `offers.pend(offerSet, verb, picks, ctx)`: always pass `ctx` as the fourth argument. Without it `pend`
  relies on a hidden property of the offer set that a JSON copy loses.
- `sentence.labelOf`: go gives the destination name (the exit name for a custom exit); a command with an
  item gives `verb · item`; a base verb with a target gives the verb label; a topic or choice gives its
  label; leave gives `talk.leave`; a slot command gives the item name.
- `offers.build` returns empty groups outside explore mode for the groups that mode does not use.
  `verbs` lists the five base verbs plus the story verbs that take a target. Story verbs without a target
  are in `storyVerbs`.
- `why` for a hidden meter shows the in-world line `refuse.cost`. `costText` joins several meters with
  a comma.
- The `go_to` sentence form is not used when the destination name contains a direction, go or verb word
  of the lexicon, and never for custom exits.
- `scripts/aura-saga-i18n.mjs` exports `LOCALES`, `checkLocale`, `generate`, `mergedTable`, `mergedText`,
  `render`, `outPath`, `placeholders`, `readSources`. With fewer than 16 locale sources it writes nothing.
- `scripts/aura-saga-sentence-scene.mjs` (helper for tests) builds the synthetic round-trip scene and
  exports `localeLang(SG, locale, tables)`.
- German direction words are adverbs (`nordwärts`, `hinauf`), so the sentence reads "gehe nordwärts".

### Part C (kit, net, the fake browser for tests)

**The fake browser:** `scripts/aura-saga-dom-kit.mjs`. Its API reference is the comment block at the top
of that file. Read it before writing a test. In short:
- `loadApp(need, envOrOptions)` returns the env; `env.SG` is the namespace (`const { SG, env } = loadApp(…)`
  also works). `createEnv(opts)` builds an env first.
- Time: `env.advance(ms)`, `env.frame()`, `env.frames(n)`, `await env.settle()` (after fetch or image
  requests), `await env.elapse(ms)`.
- Events: `env.click(el)` (pointerdown, focus, pointerup, click), `env.fire(el, type)`, `env.pressKey(el, key)`,
  `env.typeText`.
- Audio fake: nodes are told apart by `node.kind` (not `type`). Helpers: `ctx.nodesOf('gain')`,
  `ctx.reaches(a, b)`, `ctx.liveSources()`, `param.final()`.
- Canvas fake: `ctx.distinctFillStyles()`, `ctx.distinctColors()`; gradients are recorded with their stops.
- `innerHTML`, `outerHTML` and `insertAdjacentHTML` throw in the fake.
- `loadApp` replaces `Math.random` and `Date` with seeded and fake-clock versions.

**kit**
- `kit.clock.now()` is wall-clock time in ms with fractions. `kit.clock.frame(fn)` calls `fn(now)` on the
  same scale.
- `kit.el` creates only tags of a fixed list (no `script`, `style`, `a`, `img`, `form`) and falls back to
  `div`. Class tokens outside `[A-Za-z0-9_-]` are dropped.
- `kit.attr` returns whether the name was allowed. `kit.watchActive(fn)` calls `fn` once at the start, then
  on changes. `kit.onMotion(fn)` calls `fn(reducedBoolean)`. `kit.root` is the global object.

**net**
- `net.paths.*` return complete versioned URLs, or `''` for an invalid part. `net.json('')` answers the
  error `path` without a request.
- Paths: shelf `/3d/aura-saga/v1/shelf.json`; pack `/3d/aura-saga/v1/<story>/<file>.json`; UI table
  `/lang/aura-saga/<locale>.json`; story table `/lang/aura-saga/<story>/<locale>.json`; art
  `/3d/aura-saga/v1/<story>/art/<file>.webp` and the atlas next to it.

**Go guards** (`ui/desktop_aura_saga_test.go`): seams and forbidden constructs are checked in every
module file, comments included. The class-prefix check reads literals in `kit.el(…, cls)` (also a bare
`el(…)` alias), `classList.add|remove|toggle|contains|replace` and `className =`. Every class token must
start with `sg-`.

### Part C2 (i18n, save)

**i18n**
- `loadUi(uiLocale, signal) → { ok, table, locale, error }`. It falls back to `en` itself; `locale` names
  the table that arrived.
- `loadStory(storyId, storyLocale, sourceLocale, signal) → { ok, locale, ui, tables, error }`. If the story
  locale fails, it retries with the source locale. Build `lang` with the returned `locale`, not the one
  asked for. `tables` is `[story table, source-locale table if different and loadable]`.
- `T` also carries `T.lang` (the whole bundle). `T.t` accepts keys with or without `saga.ui.`. A missing
  key gives one `console.warn` with the key name.

**save**
- `open()` gives the browser store even when the probe write hits the quota (writes then answer `quota`).
  Only a throwing access gives the memory store.
- `write(store, storyId, slot, pack, state, meta)`: `meta` is `{ at, title, log }` with `log` from
  `logCore.forSave`, or `{ at, title, entries, sticky, win }`. Result `{ ok: true, volatile }` or
  `{ ok: false, reason }` with `reason` one of `quota`, `size`, `off`, `slot`.
- `read` fails with `error` one of `empty`, `damaged`, `slot` or a code of `saveCore.unwrap`.
- `writeProgress` returns `{ ok, reason?, progress }` with the merged value. Keep the returned progress.
- Extra exports: `save.settingsWriter(store) → { set(settings), flush(), pending() }` (300 ms debounce) and
  `save.autosaver(store, { onResult }) → { request(job, kind), cancel(), pending() }`.
  `job()` returns `{ pack, state, meta }` at write time. `kind` is `'delayed'` (1500 ms), `'forced'` (joined
  to one write per 1000 ms) or `'now'` (written in the same call). The flow uses `autosaver` for every
  autosave rule of section 8 and does not time autosaves itself.

### Part E (audio)

How the flow drives audio:
- `audio.create(session)` reads `session.settings` if present. The flow owns the unlock listeners and calls
  `audio.unlock()` on the first `pointerdown` or `keydown` inside `.sg-app`.
- `audio.setActive(boolean)`, `audio.setVolumes(settings)`.
- At story start: `audio.music.setStory(pack)`. A `music` cue: `audio.music.play(scene.musicOf(pack, sticky))`.
- A place change: `audio.ambience.set(sceneDesc.ambience, pack)`.
- Action sounds: `audio.sfx(id, opts)` with `opts = { gain, rate, at }` (all optional). It does nothing while
  muted, inactive or before unlock. Music and ambience remember their wish until unlock.
- Extra exports: `audio.bus(name)`, `audio.live()`, `audio.BASE`; `audio.music.ready()`, `.preset()`;
  `audio.ambience.ready()`, `.current()`.
- The music is seeded by the story id through `SG.rng.fromSeed`.

### Part D (stage, art)

- `stage.el` is the `div.sg-stage-wrap` that `stage.create` builds and appends to its parent. It holds
  `canvas.sg-stage`, `span.sg-hot-label` and `div.sg-card`. Create `uiPage` on `stage.el`.
- The phase card and the hover label are DOM elements shown and hidden with the `hidden` attribute. The
  hover label is placed with inline `left` and `top` in pixels relative to the canvas.
- `stage.onHit(fn(hit, button, clientX, clientY))`: `button` 0 on a click that hits something; `button` -1
  when the hovered target changes (`hit` is null on leave). A click on nothing reports nothing. The
  widget layer answers the hover call with `stage.hover(text|null)`.
- `stage.show(scene, { fadeMs })` resolves when the crossfade ends (a safety timer keeps a hidden window
  from blocking). `stage.update(scene)` handles cue changes of the same place.
- Calls the flow must make: `stage.setPack(pack)` at story start (story grades), `stage.setMeter(id, value)`
  on `hud` steps (waterline effect). `stage.frames()` is the count of drawn frames for the debug snapshot.
- The stage installs its own `kit.watchActive` and `kit.onMotion`. `setActive` and `setReduced` may still
  be called and are idempotent.
- `stagePaint.ornament(canvas, kind, look)`, `stagePaint.glyph(canvas, setId, memberId, look)` and
  `stagePaint.cover(canvas, { look, title, seed })` size themselves from `canvas.width` and
  `canvas.height`: set the size first.
- The stage reads `session.T.p('saga.ui.a11y.stage')` and `session.T.name('place', id)`.

### Corrections after the first code review

- `offers.pend(offerSet, verb, picks, ctx) → { done, next, sentence, picks, blocked }`. A pick that fits
  no listed offer of the verb is dropped; `picks` is the accepted list (`[{ kind, id }]`): keep it as the
  pending state. When the picks complete a disabled offer, `done` is null and `blocked` is that offer:
  show `blocked.whyText` and run nothing.
- `kit.reduced` is also true while the page body carries `data-animations="false"` (the desktop's switch).
- `kit.date(at)` returns `''` for an invalid time and never throws.

### Corrections after the second code review

- Settings are written as patches, because two windows of the app can be open:
  `save.writeSettings(store, patch) → { ok, reason?, settings }` merges the patch over what is stored and
  returns the merged value. `save.settingsWriter(store).set(patch)` collects patches for 300 ms. The flow
  passes only the keys the player changed and takes over the merged settings from the result. (Read the
  final signatures at the top of `save.js`.)
- A damaged slot whose backup copy cannot be stored (storage full) is still overwritten by the next
  write. Decision: a slot that can never be written again would be worse for the
  player than losing data that was already unreadable.
- Not fixed, known: the sprite draw loop allocates an options object per sprite and frame; a voice that
  is pushed out by the 16-voice limit still sounds for about 50 ms.

### Part B (scene, pacing, interlude, log-core, prefs)

**scene**
- Extra exports: `scene.cleanSticky(pack, raw) → sticky`, `scene.LOOK_TYPES`, `scene.ORNAMENTS`.
- `scene.FX_TYPES` is a map `{ <type>: { pass, params: { <name>: { kind, def, lo, hi } } } }`.
  `scene.GRADE_PRESETS` is a map by id. `scene.AMBIENCE_IDS` is an array.
- `describe` returns each effect as `{ id, type, pass, params }`. `params` is already cleaned, clamped
  and filled with defaults, and carries `maxParticles: 400`. The stage needs no defaults of its own.
- `describe`: `seed` is `'place:<id>:'` plus the variant id (empty without a variant). A sprite's `clip`
  is `null` when the data names none (the stage uses the sheet's default clip). A hotspot is kept only
  while its thing, person or exit is visible.
- `look(pack)` always returns concrete values: a bad or missing field gives the default palette, `serif`
  and the ornament `rule`.
- `musicOf` returns `{ kind: 'none' }` while `sticky.music` is null. The test story is silent until a
  `music` cue arrives. `preset` in the result is the preset id (a string).

**pacing**
- `plan` inserts explicit `pause` steps (`wait: 'pause'`), computed by `pacing.pauseMs(step, prev)`.
  The queue plays them; it does not compute pauses itself.
- A `journal` event gives a `mark` step followed by a `say` step with `cls: 'journal'`.
- Events that follow a `choices`, `window` or `ending` event are moved before it. With an `ending` in
  the turn, `choices` and `window` events are dropped. `topics` does not end a plan.

**log-core**
- `mark(t, a, b, c)` argument order: `item(op, id)`, `learn(set, id)`, `slot(slot, op, id)`,
  `record(entry, variant)`, `journal(fullTextKey)`.
- `clean(pack, list)` has no state. It accepts `win` when the window exists in the pack and `instance`
  is within `1..instances`. The flow must still check the loaded state before it reopens the window.
- An entry with an unknown `cls` or speaker is dropped, not repaired.

**interlude** reads text keys with `SG.text.lookup(lang.tables, key)` and does not call `words`.

**Test story data:** `story.json` has `look` (serif, ornament `wave`), `ambiences`, and the effects
`dunst` (fog), `pegel` (waterline on the tide meter), `staub` (dust), `lampe` (candle). Places carry
`fx`, `ambience` and `grade` (`candle` indoors, none outdoors, so the `nacht` cue shows at pier and shore).

### Part F (ui-log, ui-input, ui-actions, ui-hud, ui-panels, ui-page)

**Before creating any widget** the flow sets `session.pack = pack` and `session.look = SG.scene.look(pack)`.
The widgets read both lazily. `session.root` is the `.sg-app` element; `session.T` is required.

**Creation order** (it fixes the DOM order inside the main column and the rail):
1. Main column: `log = uiLog.create(main, session)`, then
   `actions = uiActions.create({ chips: main, rail }, session, { run, pend, pick, blocked })`, then
   `input = uiInput.create(main, session, { submit(text), key(ev) })`.
2. Rail: `hud = uiHud.create(rail, session, { menu })` first, the `actions` call above second (it appends
   compass, verbs, story verbs and inventory to the rail), `panels = uiPanels.create(rail, session, { run })`
   last. So the real call order is: log, hud, actions, input, panels.
3. `page = uiPage.create(stage.el, session, { pick(index0), type(ev) })`.

`actions.create` takes one element or `{ chips, rail }` as its parent. `actions.el` is `div.sg-chips`.

**Per turn**
- `log.type(entry, { cps, state })` for `t`, `u` and `ai` entries; `log.add(entry, state?)` for the rest.
  `cps` defaults from `settings.textSpeed`. A handle from `type` has `finish()`, `done()`, `onDone(fn)`.
- `log.refreshWords(state)` after a `learn` and when the queue goes idle.
- `actions.render(offerSet, { ctx: { pack, state, lang } })`, then `input.complete(actions.names())`.
- `hud.render(pack, state, lang)`, `panels.render(pack, state, offerSet, lang)`.
- `meter` step: `hud.meter(id, from, to, pay)`. Place change: `hud.place(name, phaseName)`.
  Save marks: `hud.mark('save' | 'nosave', on)`.
- Receipts for `learn`, `record`, `journal`: `panels.flash('words' | 'records' | 'journal')`.
- Load: `log.restore(entries, state)`. Save: `log.entries()` goes into `logCore.forSave`.
- Queue skip: `log.skip()` (returns whether anything was typing). Also `log.typing()`.
- Ambiguous input: `log.candidates(offers, onPick)` with at most 9 offers; the list clears itself when the
  next echo entry is added.
- Pending verb: `actions.pending()` returns the verb or null; `actions.cancel()` clears it. In the
  `pend(verb, res)` callback the flow calls `input.pending(res && res.sentence)` to show the ghost.
- Chip click: the `run(offer)` callback fires. The flow calls `input.write(offer.sentence)` (returns a
  handle with `onDone`) and runs the turn when it is done. `input.clear()` before then cancels it.
- Stage hover: `actions.hint(entity | null)`. Refusals: `actions.pulse('target' | 'unknown' | 'closed' |
  'cost' | 'hint' | 'all')`, `input.pulse('unknown')`.
- During fades `input.lock(true)` buffers Enter for up to 600 ms. On pause, `input.cancelPending()` discards the
  buffered Enter and cancels an unfinished click animation. Preserve a manually typed draft for the player.
- `input.key(ev)` (the flow's callback) is called first for every keydown; return true to claim the key.
  Enter on an empty line and Esc reach the flow this way.
- `page.choices(items, { kind: 'beat' | 'window' })`; an item is
  `{ id, label: string | { key } | { text }, costText?, whyText?, enabled? }`. Also `page.cont()`,
  `page.ending({ title, lines, found, total, isNew })`, `page.hide()`.
- The page owns digit and arrow keys while it has focus. `pick(index)` is 0-based; on an ending page
  0 is "begin again" and 1 is "back to the shelf".
- `page.type(ev)` is called for a printable key the page does not use; the flow calls `input.focus()`
  there so the character lands in the command line. `hide()` returns focus to the element that had it.

**Extra exports:** `log.skip`, `log.typing`, `log.scrollPage(dir)`, `log.dispose`; `input.field`,
`input.history`, `input.dispose`; `actions.parts`, `actions.cancel`, `actions.pending`, `actions.names`,
`actions.dispose`; `panels.current`, `panels.dispose`; `page.pickNumber`, `page.dispose`; `hud.dispose`.

**DOM and state names the stylesheet must match**
- Disabled keys carry `aria-disabled="true"` and `data-sg-why=<why>`, never the `disabled` attribute.
- `span.sg-chips-why` (`role=status`) is the last child of `div.sg-chips`.
- `span.sg-chip-num`, `span.sg-chip-cost` inside chips and candidate chips.
- `button.sg-slot-cell.sg-slot-cell--put` (item can go into the slot), `sg-slot-cell--full` (occupied).
- `h3.sg-log-place` holds `span.sg-text` and two `canvas.sg-orn`.
- Typed text runs are classless spans inside `.sg-text`. `.sg-sr` holds `p` children.
- Ending page: `ol.sg-page-lines`, `p.sg-page-text`; the two ending lines are buttons 1 and 2.
- `.sg-panel` has `role=tabpanel`, `.sg-tab` has `role=tab` and `aria-selected`. Closed panels carry
  `hidden`. In the narrow layout a click on the open tab closes all panels.
- `sg-cmd-prompt` holds the glyph U+203A as text with `aria-hidden`. Echo lines in the log carry no
  prompt text: the stylesheet draws it.
- Data attributes: `data-sg-num` (topic chips), `data-sg-change=up|down` and `data-sg-pay` (a meter after
  a change), `data-sg-why` (disabled keys), `data-sg-pulse` (command line), `data-sg-locked` (`.sg-cmd`
  while locked), `data-sg-index` (page lines), `data-sg-dir` (12 compass values). `data-sg-state` is unused.
- Outside explore mode the rail stays but is marked `aria-disabled`; verbs get `sg-verb--dim`.
  `offerSet.verbs` is empty then, so the widget reuses the last explore build.

**Not proven:** real browser focus behaviour (restore after a rebuild, `relatedTarget` on `focusin`,
handing focus to the input inside a keydown), everything visual, and a two-step pending verb that starts
from an item (the test story's start state has no item).

### Corrections after the second code review: final shapes (these win over the section before the last)

- `save.writeSettings(store, patch) → { ok: true, settings } | { ok: false, reason, settings }` with
  `reason` ∈ `quota | size | off`. `settings` is always the cleaned, merged value. It reads the stored
  settings again before it writes, so a key another window changed survives.
- `save.settingsWriter(store, { onResult }?) → { set(patch), flush(), pending() }`. `set` joins the patches
  of a 300 ms window (later keys win). `flush()` writes at once and returns the result object, or null
  when nothing is pending. `onResult(result)` is called after every write; the caller keeps
  `result.settings` from there. `readSettings(store)` is unchanged.
- `stageFx.create(def, seed, hooks?)` with `hooks = { wake(), reduced() }`. Every effect carries
  `dispose()`. The glitch effect sets its next burst on a `kit.clock.after` timer and counts as moving
  only while a burst runs. `stage.js` passes the hooks and calls `dispose` when an effect is dropped.
- `stage.showCard` (and `show`, `update`) do nothing after `dispose`.
- Ambience: a retired bed holds its present gain before it falls. Music: no note starts before
  `currentTime + 0.01`; missed beats are skipped by rounding up.
- State after wave 3 (Parts 0, A, A2, B, C, C2, D, E, F, H and both fix rounds):
  `npm run test:aura-saga` prints 285 PASS lines; the Go guards pass. `test-aura-saga-flow.mjs` is still
  the stub (`ok 0 checks`).

### Part G (ui-shelf, ui-menu, flow-queue, flow-play, flow, app)

**Exports as built**
- `flowQueue.create(session, { exec }) → { push, skip, flush, busy, waiting, onIdle, clear, pause, resume,
  paused, dispose }`. `exec(step, { instant })` returns null or a handle `{ finish, done, onDone }`.
  The flow adds two step types of its own to the steps of `pacing.plan`: `render` and `windowPage`.
- `flowPlay.start(pack, lang, { seed, resume, assets })`: `resume` is the result of `save.read`, not a
  slot id. Extra exports: `key`, `pause`, `resume`, `busy`, `snapshot`.
- `flow.openStory(id, mode)` with `mode` ∈ `'new' | 'resume' | '1' | '2' | '3'`. Extra exports:
  `inputKey`, `play`, `snapshot`, `flushAutosave`.
- `uiShelf.render(entries, progress, saves, notes)`: `notes` is `[{ id, text }]`.
- `uiMenu` handlers: `close`, `resume`, `slots`, `save`, `load`, `restart`, `shelf`, `settings`,
  `setSetting`, `help`. A `focusin` listener keeps the arrow-key cursor in step with real focus.
- Extra session fields: `controller`, `chrome`, `pack`, `look`, `saveStatus`.
- `AuraSagaApp.debug.snapshot(windowId?) → { screen, mode, storyId, placeId, turns, frames, queueBusy,
  saveStatus, meterIds }`, or null for an unknown window. `screen` is `'error'` for both error screens.
  `saveStatus` ∈ `off | none | saved | failed`.
- The hint `parse.hint` ("Within reach:") prints as its own log line.

**DOM beyond the skeleton of section 4**
- Shelf: `div.sg-shelf-notes > p.sg-shelf-note[data-sg-note]`, `button[data-sg-act=resume|begin]`,
  `sg-btn--armed`.
- Menu: `p.sg-menu-msg[role=status]`, `p.sg-menu-hint`, `p.sg-menu-line`, `sg-menu-item--armed`,
  `button.sg-slot[data-sg-slot]`, `div.sg-set-row[data-sg-set=<key>]`.
- Screens: `div.sg-screen.sg-loading` and `div.sg-screen.sg-error`, each with `canvas.sg-orn`, `p.sg-msg`
  and `button.sg-btn.sg-btn--primary`.
- Root attributes: `data-sg-screen` ∈ `boot | shelf | loading | play | error.boot | error.pack`;
  `data-sg-mode` ∈ `explore | talk | beat | window | ending`; `data-sg-layout=wide|narrow`;
  `data-sg-story`, `data-sg-type`, `data-sg-ornament`, `data-sg-motion`; the palette as `--sg-*` properties.

**Test note:** after `dispose` the fake audio context still holds up to four timers: the scheduled
"ended" callbacks of sources that `audio-ambience` stopped while retiring a bed. They fire harmlessly.
The dispose check asserts at most four right after dispose and none after 5 s of fake time.

**Not proven by the fake browser:** real focus order and restore; native Space and Enter on a focused
button against the flow's own key handling; the real `ResizeObserver` layout switch at 1100 px; the feel
of typewriter and fades (only their order is proven); real audio output and the autoplay unlock; real
storage quota and two real tabs; page visibility against the real shell; pointer hit tests on the real
canvas. The browser smoke test of Part I covers the first, third and last of these in part.

State after Part G: `npm run test:aura-saga` prints 295 PASS lines; the Go guards pass.

### Review of Parts F and G: decisions

- Two browser tabs that play the same story share the autosave slot, and the tab that played last wins.
  The desktop opens one AuraSaga window per page (`openApp` focuses the existing window), so this needs
  two tabs. Decision: no change in this phase; it is listed under the known limits.
- Not changed, known: a digit typed while the command line has focus is text until Enter (the page picks
  by digit while it has focus); arrow-down on the shelf does not enter a cover's buttons (Tab does); Ctrl
  flushes the whole queue instead of stopping at the next input step (the planner puts input steps last,
  so the result is the same).
- The suites do not prove these rules, which were checked by the review's own scripts instead: a
  destructive action arms on the first press (shelf and menu), a damaged slot row in the menu is inert,
  the forced autosave on menu open, and the limit of one storage warning per session.

### Corrections after the review of Parts F and G: final shapes

- **A save that cannot be read is never offered and never overwritten by a resume.** `save.list(store,
  storyId, pack?)` reports `ok` only when a full read would succeed: `read` and `list` share one internal
  check (decode, then `saveCore.unwrap`). The shelf has no pack, so there the check runs `unwrap` on a stub
  that only knows the story id; every rule of `unwrap` comes before the state is normalised, so a throw
  from the stub means all rules passed. If a read still fails at resume or load time, `flow.js` returns to
  the shelf (or stays in the menu and shows `save.damaged`) and writes nothing. A deliberate "Begin" over a
  damaged slot still overwrites it, as section 8 says. A later engine change should give `save-core` a
  check that takes a story id, so the stub can go.
- **Ending.** `flowPlay.mode()` is `ending` whenever `state.ending` is set and the page is shown or the
  queue is idle. A loaded state with an ending shows the ending page again and records nothing as new. As
  soon as a turn's result carries an ending, the state before that turn is written at once, so closing
  the window during the ending turn loses nothing.
- **A click during a busy turn** flushes the queue and is then dropped unless the mode is `explore` or
  `talk` and the offer is in the current offer set; a page that the flush opened stays open.
- **Commands during pause or an ending** cannot start turns. If flushing the queue opens the ending page,
  drop the triggering input before logging, parsing or running a meta command.
- **`uiInput.write()`** returns a handle that ends as done or cancelled (`cancelled()`, `cancel()`); a
  cancelled handle never calls `onDone`. `uiInput.writing()` is true while a clicked sentence is being
  written; the flow ignores further offer clicks until then (the first click wins).
- `flowQueue.fadeHandle(promise, ms, lock)` moved here from `flow-play.js`.
- Enter on a settings row acts as the focused button does. A beat line picked after a resume echoes its label.

### Part H and Part I (stylesheet, icon, registration, browser test)

**Stylesheet** (`ui/css/desktop-app-aura-saga.css`): one file, every selector under `.sg-app`, no `@import`, no
remote `url(`. The frame reads the desktop material tokens `--vd-mat-*` with a fallback value; text on the dark
rail and on a cover uses `var(--vd-text, #ece7dc)`. The root is a size container named `sg`; `flow.js` sets
`data-sg-layout` to `wide` from 1100 px of root width (`WIDE_MIN`) and to `narrow` below.

**Narrow layout.** The HUD is a strip, the keys sit under the log, the story verbs share a row with the tab
strip, and the panels are a drawer over the right half. The stage takes the full width; its height is 16:9 when
the window is tall enough and shrinks to a floor of 80 px otherwise (87 px in a 760×560 window, where the bars
alone need 195 px of the 463 px the app gets). The log keeps four lines.

**Registration** (each edit adds a row or a branch for the id `aura-saga`):
- `internal/desktop/types.go`, `BuiltinApps()`: the row after StarTrader, category `games`, `open_maximized`,
  `logo_path` `/img/desktop-icons/aura-saga.svg`.
- `module-loader.js`, `DESKTOP_APP_ASSETS`: `styles: appStyles('/css/desktop-app-aura-saga.css')` and the 51
  script paths in the order of `assets/aura-saga/modules.json`. `APP_I18N_SECTIONS` has no entry: the app loads
  its own tables through `net`.
- `desktop-foundation.js`: `iconGlyph` `'AS'`, `appGlobalName` `'AuraSagaApp'`.
- `menus-and-routing.js`, `renderAppContent`: the branch after StarTrader's. The shell object it passes carries
  `esc, t, api, readonly, notify, lang, isActive, setWindowBeforeClose, focusWindow`.
- `window-shell-runtime.js`: preset 1280×800, minimum 720×520.
- `session-runtime.js`: `'aura-saga'` in `SESSION_SKIP_APP_IDS` (a restored session does not reopen the game).
- `ui/lang/desktop/<locale>.json` (16): `desktop.app_aura_saga` and `desktop.aura_saga_load_failed`.
- `ui/js/desktop/bundles/main.bundle.js` is rebuilt with `npm run build:ui`.

**Guards** (`ui/desktop_aura_saga_registration_test.go`): `TestAuraSagaStylesheetScoped` walks the stylesheet
(grouping at-rules are entered) and fails on a selector that does not start with `.sg-app`;
`TestAuraSagaLiteralTextKeysExist` looks up every literal key of `T.t`, `T.p` and `T.line` in
`ui/lang/aura-saga/en.json`; `TestAuraSagaRegistration` checks the rows above and that the loader list equals
`modules.json`.

**Browser test** (`ui/desktop_aura_saga_browser_test.go`, harness type `auraSagaBrowser`): the nine steps of
section 12.3, plus a block "8b" that sets the viewport to 760×560 and checks the narrow layout (drawer closed,
one panel after a tab press, Esc closes only the drawer, stage full width and at least 80 px tall, log at least
100 px, no overlap). It emulates the motion preference itself. A run takes about 40 seconds.

**The repository's static key lint** (`ui/i18n_lint_test.go`, `TestFrontend_StaticI18nKeysExistInEnglishBundle`)
skips the folder `aura-saga`: it would read `T.t('shelf.begin')` as a global key.

### Corrections after the first look in a real browser: final shapes

- **Text function by screen.** `ui-log`, `ui-input`, `ui-actions`, `ui-hud`, `ui-panels`, `ui-page` and `stage`
  read every text and every `aria-label` through `T.p` (story locale). `T.t` (desktop locale) is used only by
  `ui-shelf`, `ui-menu` and `flow`. `T.p` gives `''` for a missing key.
- **Focus.** `flowPlay.start` focuses the command line unless a page is open. `flow.js` (`startPlay`) gives the
  root `tabindex="-1"` and the focus if the focus is still outside `.sg-app`; the idle handler of the queue then
  moves it to the command line. The focus is read through `rootEl.ownerDocument.activeElement`, because browser
  globals belong to `kit.js`.
- **Drawer.** `uiPanels` has a drawer flag for the narrow layout: the panel is shown only after a tab press;
  `show()` and `toggle()` set the flag, pressing the open tab closes it. New export `panels.closeDrawer() →
  boolean` (true only if a narrow drawer was open; focus inside the panel returns to its tab). New attribute
  `data-sg-drawer` (`open`) on `.sg-panels`. `flowPlay` `key()` calls `closeDrawer()` on Esc before anything else.
  `aria-selected` is true only while the panel is shown.
- **Ghost of a pending verb** starts where typed text starts: while the placeholder is shown, the ghost takes the
  grid column of the input.
- **`saga.ui.talk.with`** is label, colon, name in German, Greek and Hindi (as in Czech and Polish), because a
  name that carries its article cannot follow a preposition in a language with cases.
- Not covered by a test: the root-focus fallback of `flow.js` (the command line took the focus in every run), a
  resize between wide and narrow while the drawer is open, and the narrow layout at sizes other than 760×560.

### Corrections after the final review of the executed branch: final shapes

The plan was executed on the branch `feature/aura-saga-p2` on 2026-12-05. One review of the whole branch found three
defects; the commit `fix(aura-saga): focus only in the active window, re-mark tabs on layout change` fixes them. Where
this section and a task file differ, this section and the code win.

- **Focus stays in the active window.** New export `flow.canFocus() → boolean`: false while an overlay is open or
  while the shell says another window is active (`shell.isActive() === false`; no shell, no such function or a throw
  count as active). `uiInput.create` takes an optional handler `canFocus`; `focus()` does nothing while it returns
  false. `flowPlay` passes `session.flow.canFocus`. `startPlay` focuses the root only when `canFocus()` is true.
- **Layout change.** New export `panels.refresh()`: in the wide layout it clears the drawer flag and makes the first
  tab current when none is; in both layouts it then runs `mark()`. New export `flowPlay.relayout()` calls it. The size
  observer of `flow.js` calls `play.relayout()` when the value of `data-sg-layout` changed.
- **Description.** The row in `internal/desktop/types.go` no longer names a number of stories (Task 11 shows the old
  text). Phase 5 may name the launch stories again.
- **`flow-play.js` has 699 lines**, the most the guard allows. The next change to it has to move code out first.
- Remarks of that review that were left open: when the player returns to the window, nothing moves the focus to the
  command line by itself; any key with Ctrl flushes the running text (also Ctrl+C); `started` is set after the widgets
  are built, so a widget that throws while it is built is not disposed; the browser test reads three elements of the
  narrow layout without a nil check; `npm run test:aura-saga` is not part of a CI workflow; the README and the
  manuals do not mention the app yet.
