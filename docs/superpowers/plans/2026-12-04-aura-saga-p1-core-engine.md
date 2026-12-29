# AuraSaga P1 — Core Engine, Story Pack, Linter and Simulator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A DOM-free, Node-tested text-adventure engine that plays a declarative story pack from start to any ending, plus the tools that make a new story safe to write (text compiler, linter, simulator, scaffold) and a six-place test story that exercises every mechanic of the five launch stories.

**Architecture:** Classic IIFE scripts under `ui/js/desktop/apps/aura-saga/` attach to one namespace `AuraSaga` (`SG`). All 17 modules of this phase are core modules: no DOM, no timers, no `Math.random`, no `Date.now`, no storage, no `fetch`. A story is data only: nine JSON files plus German prose in Markdown that is compiled to a flat locale file. The engine is a pure function `apply(pack, state, command) → { state, events }`; presentation (phase P2) and the server AI (phase P3) only consume events and call the frozen APIs below.

**Tech Stack:** Vanilla JavaScript (ES2020, classic scripts, no modules, no build step), Node 20+ for scripts and tests (`node:vm` sandbox, modelled on `scripts/startrader-test-kit.mjs`), Go test guard in package `ui`.

**Spec:** `docs/superpowers/specs/2026-12-04-aura-saga-design.md` (sections 3–7, 12, 13) and `docs/superpowers/specs/2026-12-04-aura-saga-story-bible.md`.

**Out of scope for P1:** any DOM or CSS, app registration, canvas stage, audio, HTTP endpoints, real art, the five launch stories, locales other than the lexicon sources `de`, `en`, `ja`.

---

## 0. Rules for every task

- Repo root: `C:\Users\Andi\Documents\repo\AuraGo`. Run commands from the repo root.
- Every JS module starts with the header line `/* AuraSaga <module>: <one-line summary>. DOM-free. */`, opens with `(function (root) {`, `'use strict';`, `const SG = root.AuraSaga = root.AuraSaga || {};` and closes with `})(typeof window !== 'undefined' ? window : globalThis);`.
- Core modules must not contain: `Math.random(`, `Date.now(`, `setTimeout`, `setInterval`, `requestAnimationFrame`, `document.`, `window.` (except the closing loader line), `localStorage.`, `.innerHTML`, `eval(`, `new Function`, `import(`, `fetch(`, `http://` or `https://`.
- A module file stays below 700 lines. The repo guard fails at 1100 (`ui/desktop_js_line_budget_test.go`).
- No function mutates the `state` or `pack` it receives, except functions documented as working on a **draft** (a private deep copy made by the engine).
- Tests are Node scripts that print `PASS <name>` per check and end with `ok <n> checks in <ms> ms` (kit helpers `check`, `summary`). Keep to the tests written in this plan; no extra property, mutation or stress suites.
- Other sessions commit in the same checkout. Never `git add -A`. Stage only the files of the task, read `git diff --cached --name-only` before `git commit`, and commit with `git commit -m "<msg>" -- <paths>`.
- New files named `AGENTS.md` and everything under `docs/` are git-ignored here: add them with `git add -f <path>` and confirm with `git ls-files <path>`.
- Before editing an existing function run the GitNexus impact check required by the root `CLAUDE.md`. P1 creates new files only, apart from `package.json` (one script line) and two index lines in existing `AGENTS.md` files.
- Before every commit step run the GitNexus change check required by the root `CLAUDE.md`:
  `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` and re-run it while
  it reports `partial: true` or `truncated: true`. Only the commit steps of Part E spell this out; it applies to all.
- Commit messages end with the line `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- Existing repo guards were checked against the new folders on 2026-12-04; none fails as long as these hold:
  - `ui/lang/aura-saga/probe/` holds only `de.json`, a flat map of strings. A lang folder with `en.json` must hold
    all 16 locales (`ui/i18n_lint_test.go`), so no `en.json` there in P1.
  - Every top-level test in `ui/desktop_aura_saga_test.go` is named `TestAuraSaga…`; each test name in package `ui`
    must match exactly one CI shard (`internal/audit/ui_browser_ci_test.go`).
  - Module files contain no `t('…')` / `desktopText('…')` literal calls, no class names starting with `cc-`, and no
    external host names.
  - The app is not registered anywhere in P1 (no manifest, bundle, CSS or icon entry); nothing requires it.

## 1. File structure

| Path | Responsibility |
|---|---|
| `assets/aura-saga/modules.json` | Single source of the module load order (`file`, `kind`) |
| `assets/aura-saga/lexicon/de.json`, `en.json`, `ja.json` | Parser word lists (source; shipped locale files are generated in P2) |
| `assets/aura-saga/parser-golden/de.json`, `en.json`, `ja.json` | Golden phrases for the parser tests |
| `assets/aura-saga/stories/probe/text/de/*.md` | German source text of the test story |
| `assets/aura-saga/AGENTS.md` | How to write a story pack (authoring guide) |
| `ui/js/desktop/apps/aura-saga/core.js` | Namespace, constants, small helpers |
| `…/rng.js` | Seeded, stateless random streams |
| `…/pack-schema.js` | Shape and reference check of a pack → error list |
| `…/pack.js` | Build a frozen, indexed pack; text key helper |
| `…/rules.js` | Evaluate conditions, apply effects, costs |
| `…/text.js` | Text lookup and segment parsing (`{meter:…}`, `{record:…}`, `[[word:…]]`) |
| `…/world.js` | Place variants, visible things, people and exits, distances |
| `…/state.js` | Initial state, normalisation, AI digest |
| `…/dialogue.js` | Hand-written topics per person |
| `…/commands.js` | The list of commands that are valid right now; names for the parser |
| `…/engine.js` | `start`, `apply`, `applyOption` |
| `…/triggers.js` | Rules to quiescence, beat queue, due windows, ending |
| `…/lexicon.js` | Per-locale normalisation and word tables |
| `…/parser.js` | Deterministic free-text → command |
| `…/director.js` | AI window planning: near windows, staleness hash, cache, fallback pick, breaker, chronicle |
| `…/ai-validate.js` | Check AI payloads against a window's or person's whitelists |
| `…/save-core.js` | Versioned save envelope, migrations, encode and decode |
| `ui/js/desktop/apps/aura-saga/AGENTS.md` | Module rules for this folder |
| `ui/3d/aura-saga/v1/probe/*.json` | The test story pack (nine files) |
| `ui/lang/aura-saga/probe/de.json` | Compiled text of the test story (only `de.json`; a folder with `en.json` must hold all 16 locales) |
| `scripts/aura-saga-test-kit.mjs` | vm sandbox loader, `check`, `summary`, static scan, pack and text loaders |
| `scripts/aura-saga-text.mjs` | Markdown → locale JSON (`--check`) |
| `scripts/aura-saga-lint.mjs` | Story linter |
| `scripts/aura-saga-sim.mjs` | Story simulator |
| `scripts/aura-saga-new.mjs` | Scaffold for a new story |
| `scripts/test-aura-saga-*.mjs` | Node suites: `kit`, `schema`, `rules`, `text`, `save`, `commands`, `engine`, `parser`, `director`, `validate`, `compile`, `probe`, `lint`, `sim`, `new` |
| `ui/desktop_aura_saga_test.go` | Go guard: module list ⇔ files, core purity, probe locale folder |
| `package.json` | Script `test:aura-saga` |

Module order in `assets/aura-saga/modules.json` (all `kind: "core"` in P1): `core`, `rng`, `pack-schema`, `pack`, `rules`, `text`, `world`, `state`, `dialogue`, `commands`, `engine`, `triggers`, `lexicon`, `parser`, `director`, `ai-validate`, `save-core`.

```json
{ "version": 1, "base": "/js/desktop/apps/aura-saga/", "modules": [ { "file": "core.js", "kind": "core" } ] }
```

## 2. Contract (frozen for P1–P3)

Every task implements exactly these shapes and signatures. A change to this section is a change to the plan.

### 2.1 Ids, constants

- An id matches `^[a-z][a-z0-9_]{0,39}$`. Story ids are ids.
- `SG.VERSION = 1` (save format), `SG.PACK_FORMAT = 1`, `SG.APP_ID = 'aura-saga'`, `SG.STORAGE_PREFIX = 'aurago.desktop.aura-saga.'`.
- `SG.DIRS = ['n','ne','e','se','s','sw','w','nw','up','down','in','out']`. A place may also define custom exit ids (for example `boat`).
- `SG.BASE_VERBS = ['look','take','use','talk','give']`. A story may add verbs in `story.json` → `verbs`.

### 2.2 Pack files

`story.json`

```json
{
  "v": 1, "id": "probe", "sourceLocale": "de",
  "start": { "place": "steg", "beat": "prolog" },
  "meters": { "watches": { "min": 0, "max": 6, "start": 6, "hud": "counter" } },
  "sets": { "words": ["wasser", "licht"] },
  "slots": { "tasche": { "cap": 2, "pool": ["brief", "lampe", "muschel"] } },
  "items": ["schluessel"],
  "records": { "fahrt": ["wahr", "schonend", "gefaerbt"] },
  "chapters": [ { "id": "abend", "phases": ["daemmerung", "nacht"] } ],
  "verbs": { "pfeifen": { "target": "none" } },
  "endings": ["ueberfahrt", "bleiben", "nacht"],
  "grades": { "nacht": { "tint": "#1a2a4a", "mode": "multiply", "amount": 0.55, "vignette": 0.35 } },
  "music": { "thema": "audio/thema.ogg" },
  "synth": "calm"
}
```

- `hud` is one of `counter`, `pips`, `gauge`, `hidden`. `verbs.<id>.target` is one of `none`, `thing`, `person`.
- `grades`, `music`, `synth` are presentation data; P1 checks only that they are objects or strings.

`places.json` — map of place id to

```json
{
  "image": "steg",
  "open": { "phase": "daemmerung" },
  "exits": { "n": { "to": "haus" }, "down": { "to": "ufer", "when": { "flag": "leiter" }, "cost": { "watches": 1 } } },
  "things": ["glocke", { "id": "kiste", "when": { "not": { "flag": "kiste_weg" } } }],
  "people": [{ "id": "faehrmann", "when": { "phase": "daemmerung" } }],
  "sprites": [{ "sheet": "reiher", "clip": "idle", "x": 0.72, "y": 0.61, "layer": 2 }],
  "fx": ["mist"], "ambience": "wasser",
  "variants": [
    { "id": "flut", "when": { "meter": "tide", "gte": 2 }, "image": "steg_flut", "text": true,
      "exits": { "down": null, "boat": { "to": "kahn" } }, "things": ["glocke"], "people": [] }
  ]
}
```

- `open` missing means always open. A closed place cannot be entered.
- The first variant whose `when` holds is active. A variant overrides `image` when given, replaces the description when `text` is true, merges `exits` (`null` removes an exit) and replaces `things` and `people` when given.
- `sprites`, `fx`, `ambience` are presentation data; P1 checks shapes only.

`things.json` — map of thing id to `{ "verbs": { "<verb>": [case, …] } }`. A case is
`{ "when"?: cond, "with"?: itemId, "cost"?: cost, "do"?: [effect], "say"?: "suffix" }`.
The first case whose `when` holds and whose `with` matches the command wins. Its text key is
`thing.<id>.<verb>.<say>`; `say` defaults to `default`. `look` without a matching case uses `thing.<id>.look.default`
(for a person `person.<id>.look.default`).

**Story verbs without a target.** The cases of a story verb with `target: 'none'` live in `things.json` under an
entry whose id equals the verb id (`things.<verb>.verbs.<verb>`). Such a *verb entry* must not be listed in a place
(schema error) and is never a visible thing; its case text key is `thing.<verb>.<verb>.<say>`; it needs no
`name`, `alias` or `look.default` text (the verb is named by `verb.<verb>.name|alias`). Story verbs with
`target: 'thing'` or `'person'` keep their cases only in that kind of entry. A targetless verb needs at least
one case without `with` under its own verb entry. A conditional case is valid.

Visible things, people and inventory items share the `look:<id>` namespace. Their ids must be disjoint.
Inventory includes `story.items` and any pool member granted by `give`. A slot-only find may share its thing id.

**Pool members** of a slot need not be listed in `story.items`. `give`, `take` and `has` resolve against `story.items`
plus all pool members; slot effects and conditions resolve against the slot's pool.

`people.json` — map of person id to `{ "sheet"?: id, "dialogue": treeId, "ai"?: personaId, "verbs"?: { "<verb>": [case] } }`.
`give` cases use `with` for the item. `talk` needs no case.

`dialogue.json` — map of tree id to

```json
{ "greet": [ { "when": { "flag": "kennt" }, "say": "wieder" }, { "say": "erst" } ],
  "topics": [ { "id": "fahrt", "when": cond, "once": true, "cost": { "watches": 1 }, "lines": 2,
                "do": [effect] } ] }
```

- Greeting key: `greet.<tree>.<say>`. Topic label key: `topic.<tree>.<id>.label`; its lines: `topic.<tree>.<id>.1` … `.<lines>`.
- Check a topic's `when` and `once` on the state before the turn increment and payment. Apply effects after payment.

`beats.json` — map of beat id to
`{ "lines": n, "scene"?: { "image"?: id, "music"?: id }, "do"?: [effect], "choices"?: [ { "id": id, "when"?: cond, "cost"?: cost, "do": [effect] } ] }`.
Line keys `beat.<id>.1` … `.<lines>`; choice label key `beat.<id>.choice.<choice>`. `do` is applied when the beat starts.

`rules.json` — array of `{ "id": id, "when": cond, "do": [effect], "once"?: bool }` (`once` defaults to true).
A rule with `once: false` is a repeating rule: it fires at most once per turn and only in the turn of a player
command (see 2.10).

`windows.json` — map of window id to

```json
{ "trigger": "enter", "at": ["steg"], "when": cond, "instances": 1, "cooldown": 0,
  "reads": ["meter:watches", "flag:leiter", "slot:tasche", "place", "phase"],
  "cast": ["faehrmann"], "images": ["steg"], "sprites": ["reiher"],
  "bundles": { "mut": [ { "add": { "helfer": 1 } } ] },
  "maxWords": 140,
  "fallbacks": [ { "id": "a", "when"?: cond, "lines": 2, "options"?: [ { "id": "ja", "bundle": "mut" }, { "id": "nein" } ] } ] }
```

- `trigger` defaults to `enter`, which requires a nonempty `at` list of places. A `phase` window may omit `at` or leave it empty.
- Fallback line keys `window.<id>.<fallback>.1` … ; option label keys `window.<id>.<fallback>.opt.<option>`.
- A window needs at least `max(2, instances)` fallbacks.

`ai.json`

```json
{ "tone": "…", "world": ["fact"],
  "persons": { "faehrmann": { "persona": "…", "knows": [ { "fact": "…", "unlockedBy": "beat:prolog" } ],
                              "talkBundles": { "vertrauen": [ { "add": { "helfer": 1 } } ] }, "topics": ["fahrt"],
                              "fragments": { "brief": { "has": "…", "lacks": "…" } } } },
  "windows": { "begegnung": { "purpose": "…", "brief": "…" } },
  "secrets": [ { "fact": "…", "unlockedBy": "flag:gehoert" } ] }
```

`unlockedBy` is `beat:<id>`, `flag:<id>` or `topic:<tree>.<id>`.

### 2.3 Conditions (closed set)

| Node | Meaning |
|---|---|
| `{ "all": [c, …] }`, `{ "any": [c, …] }`, `{ "not": c }` | Boolean logic |
| `{ "flag": id }` | Flag is set |
| `{ "meter": id, "eq": n }`, `"gte": n`, `"lte": n`, `"between": [lo, hi]` | Meter comparison (bounds inclusive) |
| `{ "has": itemId }` | Item in the inventory |
| `{ "at": placeId }` | Current place |
| `{ "visited": placeId }` | Place was entered before |
| `{ "seen": "beat:<id>" }`, `"topic:<tree>.<id>"`, `"window:<id>"`, `"rule:<id>"` | Was played |
| `{ "chapter": id }`, `{ "phase": id }` | Current chapter or phase |
| `{ "slot": id, "contains": itemId }`, `{ "slot": id, "gte": n }`, `{ "slot": id, "lte": n }` | Slot content or count |
| `{ "inSet": setId, "id": memberId }` | Set member was learned |
| `{ "record": entryId }`, `{ "record": entryId, "is": variantId }` | Record entry was written (as that variant) |
| `{ "ending": id }` | Ending was found before (meta; false without `ctx.endings`) |
| `{ "chance": p, "salt": id }` | Seeded: `rng.fromSeed(state.seed, salt, state.turns).next() < p` |

A missing condition is true.

### 2.4 Effects (closed set)

| Node | Meaning | Event |
|---|---|---|
| `{ "set": flagId }`, `{ "clear": flagId }` | Set or clear a flag | — |
| `{ "add": { meterId: n } }` | Add, clamped to min and max | `meter` |
| `{ "setMeter": { meterId: n } }` | Set, clamped | `meter` |
| `{ "give": itemId }`, `{ "take": itemId }` | Inventory | `item` |
| `{ "move": placeId }` | Move the player (ignores `open` and exits) | `place` |
| `{ "learn": { "set": setId, "id": memberId } }` | Add a set member | `learn` |
| `{ "slotPut": { "slot": id, "id": itemId } }` | Put into a slot; ignored when full or not in the pool | `slot` or `refuse` (`full`) |
| `{ "slotRemove": { "slot": id, "id": itemId } }` | Remove from a slot | `slot` |
| `{ "record": { "entry": id, "variant": id } }` | Write a record entry | `record` |
| `{ "beat": beatId }` | Queue a beat | — |
| `{ "advance": "phase" }`, `{ "advance": "chapter" }` | Next phase (wrapping into the next chapter) or first phase of the next chapter; no-op at the end | `phase` |
| `{ "journal": suffix }` | Append key `journal.<suffix>` | `journal` |
| `{ "cue": { "kind": "music"\|"sfx"\|"sprite"\|"fx"\|"grade", "id": id } }` | Presentation hint | `cue` |
| `{ "ending": id }` | End the story | `ending` |

A cost is `{ meterId: n }` with n > 0. An action whose cost cannot be paid (meter would drop below its min) is listed with `enabled: false` and refused with `why: 'cost'`.

Effect details that every part relies on:

- An effect emits its event only when the state really changes (no `meter` event when the clamped value stays the
  same, no `item` event for an item already carried, no `phase` event at the very end). `cue` always emits.
- The `phase` event carries ids (`chapter: '<chapter id>'`, `phase: '<phase id>'`); the state keeps indices.
- The first `ending` effect of a story wins; later ones are ignored. `state.ending` is the ending id (a string).
  Rules keep running after an ending is set, and no condition can test "an ending was just set" (`{ "ending": id }`
  means "found in an earlier run"). A story whose endings can collide in one turn guards them with a flag, as the
  probe does with `ende`.
- `{record:<entry>}` renders an empty string while the entry is not written.

### 2.5 State

```js
{ v: 1, story: 'probe', seed: 'any string', turns: 0,
  place: 'steg', chapter: 0, phase: 0,
  flags: {}, meters: { watches: 6 }, items: [], sets: { words: [] }, slots: { tasche: [] }, records: {},
  visited: { steg: true }, seen: {}, journal: [], chronicle: [],
  windows: {},            // { <id>: { played: n, last: turn } }
  talk: null,             // { person: id } while in talk mode
  beat: null,             // { id } while a beat waits for a choice
  queue: [],              // queued beat ids
  pending: [],            // 'enter' and/or 'phase': window triggers that wait for a beat or a talk to finish
  ending: null }
```

The example shows the state after `engine.start`. `state.initial` leaves `visited` empty; `world.enter` marks the
start place.

`seen` keys: `beat:<id>`, `topic:<tree>.<id>`, `window:<id>`, `rule:<id>`, `fallback:<window>.<id>`, value `true`.
`chronicle` holds at most 12 strings of at most 140 characters (oldest dropped first). Each entry is one plain
line: it is written through `SG.util.plainLine`. `journal` holds text keys. `state.normalise` cleans a loaded
state: chronicle entries go through `plainLine`, the journal keeps only well-formed keys of at most 120
characters (each once, at most the last 400), and `pending` keeps only `enter` and `phase`.

### 2.6 Commands

A command is `{ id, verb, enabled, … }`. `id` is the canonical string:

| id | Fields | When listed |
|---|---|---|
| `go:<exit>` | `verb:'go'`, `dir`, `to`, `cost?` | exit valid; `enabled` false when the target is closed or the cost cannot be paid |
| `look` | `verb:'look'` | always outside talk and beat (describes the place again) |
| `<verb>:<target>` | `verb`, `target`, `kind:'thing'\|'person'\|'item'`, `cost?` | the target is visible (or carried) and has a matching case; `look:<target>` always |
| `<verb>:<target>><item>` | as above plus `with` | a case with `with` for a carried item (`use`, `give`) |
| `<storyVerb>` | `verb`, `cost?` | story verb with `target: 'none'` while one of its cases matches; `enabled` false when the cost cannot be paid |
| `talk:<person>` | `verb:'talk'`, `target`, `kind:'person'` | person visible |
| `topic:<topicId>` | `verb:'topic'`, `topic`, `cost?` | in talk mode |
| `leave` | `verb:'leave'` | in talk mode |
| `choose:<choiceId>` | `verb:'choose'`, `choice`, `cost?` | a beat waits for a choice |
| `slot:<slot>+<item>`, `slot:<slot>-<item>` | `verb:'slot'`, `slot`, `item`, `op:'put'\|'remove'` | `+`: pool item known (flag `found_<item>` set) and not in the slot; `enabled` false while the slot is full (refused with `full`). `-`: item in the slot |

In talk mode the list holds only `topic:*` and `leave`. While a beat waits, only `choose:*`. After an ending the list is empty.
`look:<id>` is listed for every visible thing and person and for every carried item; a plain look is always enabled
and free (a cost on a `look` case is ignored, its `do` still applies). Every command object carries `cost` (`null`
when there is none). Slot commands are button-only in P1 (the parser does not have to reach them). An id that is not
in the list, including a story verb whose cases do not match, is refused with `unknown`.

### 2.7 Events

`{ t:'text', key, speaker? }`, `{ t:'place', id, variant, first }`, `{ t:'meter', id, from, to }`,
`{ t:'item', op, id }`, `{ t:'learn', set, id }`, `{ t:'slot', slot, op, id }`, `{ t:'record', entry, variant }`,
`{ t:'journal', key }`, `{ t:'cue', kind, id }`, `{ t:'phase', chapter, phase }`,
`{ t:'choices', beat, options:[{ id, key, cost, enabled }] }`, `{ t:'talk', person, on }`,
`{ t:'topics', person, options:[{ id, key, cost, enabled }] }`, `{ t:'window', id, instance }`,
`{ t:'refuse', why, key }` with `why` in `exit`, `closed`, `cost`, `unknown`, `target`, `full`, `{ t:'ending', id }`.

`key` values are full text keys (`saga.<story>.…`), built with `SG.pack.textKey`. Generic refusals use
`saga.ui.refuse.<why>`.

### 2.8 Text keys

`saga.<story>.` followed by: `title`, `place.<id>.name`, `place.<id>.desc`, `place.<id>.variant.<variant>`,
`place.<id>.closed`, `exit.<id>.name`, `exit.<id>.alias`, `thing.<id>.name`, `thing.<id>.alias`,
`thing.<id>.<verb>.<say>`, `person.<id>.name`, `person.<id>.alias`, `person.<id>.<verb>.<say>`, `item.<id>.name`,
`item.<id>.alias`, `verb.<id>.name`, `verb.<id>.alias`, `greet.<tree>.<say>`, `topic.<tree>.<id>.label`,
`topic.<tree>.<id>.<n>`, `beat.<id>.<n>`, `beat.<id>.choice.<choice>`, `window.<id>.<fallback>.<n>`,
`window.<id>.<fallback>.opt.<option>`, `record.<entry>.label`, `record.<entry>.<variant>`, `meter.<id>.name`,
`set.<set>.<member>.gloss`, `slot.<slot>.name`, `slot.<slot>.<item>.name`, `journal.<suffix>`,
`ending.<id>.title`, `ending.<id>.<n>` (count in `story.json` is not needed: lines run until a key is missing),
`item.<id>.look` (the text of `look:<item>`).

Required texts: `name`, `alias` and `look.default` for every thing (except verb entries) and every person; `name`,
`alias` and `look` for every id in `story.items`; `slot.<slot>.<item>.name` and `item.<id>.look` for every pool
member (a pool member that is not in `story.items` needs no `item.<id>.name|alias`).

Aliases are one string with `|` between alternatives. Inline markers inside a text: `{meter:<id>}`, `{record:<entry>}`
(the recorded wording), `{name:<kind>.<id>}`, `[[word:<set>.<member>]]`.

Markdown source: a file holds blocks that start with a heading line `### <key without the saga.<story>. prefix>`;
the block's text runs to the next heading. Blank lines inside a block become one `\n`.
A comment is one whole line (`<!-- ... -->`); any other line that contains `<!--` or `-->`, and a line that
starts with `#` without being a heading, is a compile error.

### 2.9 Module APIs

```js
// core.js
SG.util = { clamp(v, lo, hi), clone(v), isId(s), isObj(v), asArray(v), deepFreeze(v), stableStringify(v),
            plainLine(text, max) }
// plainLine → one line of plain text: control and format characters and line breaks become spaces, the marker
//             characters ({ } U+2039 U+203A [[ ]]) are removed, white space is collapsed, cut to max code points

// rng.js
SG.rng = { hash32(str), seedOf(seed, ...labels), fromSeed(seed, ...labels) }   // stream: { next(), int(n), pick(arr) }

// pack-schema.js
SG.packSchema = { FILES, CONDITIONS, EFFECTS, check(files) }                    // check → string[] (empty = valid)

// pack.js
SG.pack = { build(files), textKey(pack, ...parts) }                             // build throws Error on schema errors

// rules.js
SG.rules = { test(pack, state, cond, ctx), apply(pack, draft, effects, events), canPay(pack, state, cost),
             pay(pack, draft, cost, events) }

// text.js
SG.text = { lookup(tables, key), segments(source, ctx), plain(segments), wordCount(text) }
// ctx = { pack, state, tables }; segment = { t:'text', v } | { t:'word', set, id, known, v } | { t:'meter', id, v }
//       | { t:'record', entry, v } | { t:'name', kind, id, v }
// tables = one flat map or an array of flat maps (first hit wins); lookup → the string or null

// world.js
SG.world = { variant(pack, state, placeId), view(pack, state), exits(pack, state, placeId), isOpen(pack, state, placeId),
             distance(pack, state, from, targets, max), enter(pack, draft, placeId, events) }
// view → { place, variant, image, descKey, exits:[{ dir, to, cost, open }], things:[id], people:[id] }
//        (`place` and `variant` are ids, `variant` null without an active variant; `descKey` is a full text key)
// variant → the active variant object or null; exits → [{ dir, to, cost, open }] of that place (conditions applied)
// distance → number of exits from `from` to the nearest of `targets` (array of place ids), Infinity above `max`
// enter → the only way the player changes place: sets draft.place, marks visited, pushes
//         { t:'place', id, variant: <variant id or null>, first } and { t:'text', key: <description key> };
//         used by the `go` command and by the `move` effect

// state.js
SG.state = { initial(pack, seed), normalise(pack, raw), digest(pack, state), chapterId(pack, state), phaseId(pack, state) }

// dialogue.js
SG.dialogue = { greet(pack, state, personId), topics(pack, state, personId), say(pack, draft, personId, topicId, events, before = draft) }

// commands.js
SG.commands = { list(pack, state), find(list, id), names(pack, state, tables) }
// names → [{ kind:'thing'|'person'|'item'|'exit'|'verb'|'topic'|'choice', id, names:[string] }]

// engine.js
SG.engine = { start(pack, seed), apply(pack, state, command), applyOption(pack, state, windowId, choice) }
// all return { state, events }; command is a command object or its id string;
// choice = { bundle: <bundle id or null>, fallback: <fallback id or null>, fact: <string or null> }

// triggers.js
SG.triggers = { run(pack, draft, events, trigger), windowsDue(pack, state, trigger) }
// trigger = { kind:'start'|'enter'|'phase'|'command'|'option' }; windowsDue → [{ id, instance }]

// lexicon.js
SG.lexicon = { build(locale, table), normalise(text, lex) }

// parser.js
SG.parser = { parse(input, lex, commands, names) }
// → { kind:'one', id } | { kind:'many', ids:[2..4] } | { kind:'none' }
// input longer than 400 characters → { kind:'none' }

// director.js
SG.director = { near(pack, state), inputsHash(pack, state, windowId), cacheKey(pack, windowId, instance, locale, hash),
                createCache(max), pickFallback(pack, state, windowId), createBreaker(limit), chronicle(draft, fact),
                plan(pack, state, cache, locale, outstanding) }

// ai-validate.js
SG.aiValidate = { window(pack, windowId, payload, locale), talk(pack, personId, payload, locale), scriptOk(text, locale) }
// → { ok, errors:[string], value }

// save-core.js
SG.saveCore = { FORMAT: 'aura-saga-save', MAX_BYTES: 400000, LOG_MAX: 200, MIGRATIONS, wrap(pack, state, meta),
                unwrap(pack, envelope), encode(envelope), decode(text) }
// encode → the JSON text, or null when the envelope cannot be written or is longer than MAX_BYTES (UTF-16
//          units); wrap and unwrap keep only strings and plain objects of the log, the last LOG_MAX
```

### 2.10 Turn order inside `engine.apply`

1. Resolve the command against `commands.list`. Unknown → `refuse unknown`; disabled → `refuse` with the reason. In
   both cases the returned state equals the input state and `turns` does not change.
2. Clone the state into a draft, `turns += 1`, pay the cost.
3. Run the command (move, case, topic, choice, slot change, story verb).
4. `triggers.run(pack, draft, events, trigger)`:
   a. rules in file order, repeated until a pass fires nothing. A rule fires at most once per run: a `once` rule
      is marked `rule:<id>` and never fires again; a repeating rule (`once: false`) fires only in a run of kind
      `command`, so it ticks once per player turn (not at the start, not after a window option);
   b. queued beats in order: emit lines, apply `do`; a beat of which at least one choice is enabled sets
      `draft.beat`, emits `choices` and stops. A beat whose choices are all disabled or hidden does not wait. The
      rules run again after each beat, with the same once-per-run record. At most 32 beats play per run;
   c. window triggers: `enter` is wanted when this run's events contain a `place` event, `phase` when they contain
      a `phase` event; `engine.start` wants both; a kind stored in `draft.pending` is wanted too. While a beat
      waits or the player is in talk mode, the wanted kinds are stored in `draft.pending` and no window opens.
      Otherwise `pending` is cleared and the due windows are checked: at most one `window` event per run (the
      first due window in file order; it is marked played by `applyOption`, not here);
   d. an ending → `ending` event; `talk`, `beat` and `pending` cleared.
5. Return the draft as the new state.

`engine.start(pack, seed)` builds the initial state, calls `world.enter` for the start place, queues the start beat
(if any) and runs the triggers with `{ kind: 'start' }`.

A window is due when its trigger matches, its `when` holds, `played < instances`, `turns - last >= cooldown` (always
true for a window that never played) and, for `enter` windows, the current place is in `at`. The `instance` in the
event is `played + 1`.

`applyOption(pack, state, windowId, choice)` increases `windows[id].played`, sets `windows[id].last = turns`, sets
`seen['window:<id>']` and, when `choice.fallback` is given, `seen['fallback:<id>.<fallback>']`; applies the bundle
(nothing when `choice.bundle` is null; an unknown bundle id is ignored), adds `choice.fact` to the chronicle through
`director.chronicle`, and runs `triggers.run` with `{ kind: 'option' }`: repeating rules do not tick, and a window
opens only through a `place` or `phase` event of the bundle or a pending trigger. It does not change `turns`. It
is refused with `unknown` (state unchanged) after an ending and when the window has no instance left
(`played >= instances`), so a late AI answer cannot be applied on top of a fallback.

`director.pickFallback(pack, state, windowId)` returns one fallback of the window (normalised form) or `null`: only
fallbacks whose `when` holds; unseen ones first; among equals a seeded pick with
`rng.fromSeed(state.seed, 'fallback', windowId, played)`.

### 2.11 Built pack

`SG.pack.build(files)` returns a deeply frozen object `{ id, v, story, places, things, people, dialogue, beats, rules,
windows, ai }` with the file shapes of 2.2 and these defaults filled in, so no other module has to handle short forms:

- `story.meters`, `sets`, `slots`, `items`, `records`, `chapters`, `verbs`, `endings`: present (empty object or array when missing).
- A place has `exits` (object), `things` and `people` as arrays of `{ id, when }` (`when` is `null` when missing),
  `variants` (array), `open` (`null` when missing). An exit is `{ to, when, cost }` with `null` for missing parts.
  Variant `things` and `people`, when given, have the same normalised form; variant `exits` keep `null` for removal.
- A case is `{ when, with, cost, do, say }` with `null`, `null`, `null`, `[]`, `'default'` as defaults.
- A person has `verbs` (object), `ai` (`null` when missing). A dialogue tree has `greet` and `topics` arrays; a topic
  has `when`, `once` (false), `cost`, `lines` (1), `do` (`[]`).
- A beat has `lines` (0), `scene` (`null`), `do` (`[]`), `choices` (`[]`); a choice has `when`, `cost`, `do`.
- A rule has `once` (true). A window has `trigger` (`'enter'`), `at` (`[]`), `when`, `instances` (1), `cooldown` (0),
  `reads`, `cast`, `images`, `sprites` (`[]`), `bundles` (`{}`), `maxWords` (140), `fallbacks`; a fallback has `when`,
  `lines` (1), `options` (`[]`); an option has `bundle` (`null`).

### 2.12 Test kit (`scripts/aura-saga-test-kit.mjs`)

```js
export const ROOT_DIR, APP_DIR;            // repo root; 'ui/js/desktop/apps/aura-saga'
export const MODULES;                      // module names in modules.json order, without '.js'
export function loadCore(need = []);       // fresh vm sandbox with every existing module loaded → the AuraSaga namespace;
                                           // throws when a name in `need` is missing; Math.random and Date.now throw inside
export async function check(name, fn);     // prints PASS/FAIL, exits 1 on failure
export function summary();                 // prints 'ok <n> checks in <ms> ms'
export function scanCore(moduleName);      // static scan → string[] of violations (header, forbidden constructs, >= 700 lines)
export function readJson(relPath);         // parse a JSON file relative to the repo root
export function readPackFiles(relDir);     // { story, places, things, people, dialogue, beats, rules, windows, ai }
export function readTable(relPath);        // flat locale map, {} when the file is missing
```

Values that cross the sandbox boundary are plain data; compare them with `assert.deepEqual` after
`JSON.parse(JSON.stringify(value))` when prototypes differ.

### 2.13 Lexicon table

A lexicon source file is a flat map. Alternatives are separated by `|`.

| Key | Meaning |
|---|---|
| `saga.lex.mode` | `space` (words are separated by spaces) or `nospace` (ja, zh) |
| `saga.lex.verb.<verb>` | words for a base verb (`look`, `take`, `use`, `talk`, `give`) |
| `saga.lex.go` | movement words ("geh", "gehe", "lauf") |
| `saga.lex.dir.<dir>` | words for each entry of `SG.DIRS` |
| `saga.lex.look_around` | phrases that mean the bare `look` command |
| `saga.lex.leave` | words that end talk mode |
| `saga.lex.stop` | stopwords and particles that are dropped |
| `saga.lex.suffix` | inflection endings that may follow a name or word in `space` mode |

Story verbs and names come from the story table (`verb.<id>.name|alias`, `thing.<id>.name|alias`, …) through
`SG.commands.names`.

## 3. The test story "probe" (Die letzte Fähre)

Six places, no art. It exists to exercise the five story mechanics of the launch stories in miniature and to serve as
the example for authors. It is never shown on the shelf. It does not use every condition and effect node; each single
node is covered by `scripts/test-aura-saga-rules.mjs`.

- **Situation:** dusk at a river landing. The last ferry leaves when the ferryman has enough reason to cross.
- **Places:** `steg` (landing, start), `haus` (ferry house; open only in phase `daemmerung`), `kammer` (back room;
  exit from `haus` needs item `schluessel`), `ufer` (bank below the landing; variant `flut` at `tide >= 2` removes the
  way back up and adds exit `boat`), `kahn` (rowing boat; reached by `boat`), `drueben` (the far shore; only by effect).
- **Meters:** `watches` 0–6 start 6 (`counter`), `tide` 0–3 start 0 (`gauge`), `helfer` 0–2 start 0 (`pips`),
  `count` 0–3 start 0 (`hidden`).
- **Watches (Bremsfenster):** searching the house, waiting and rowing cost watches. Rule: `watches <= 0` and no
  ending → ending `nacht`.
- **Phases (Brief und Siegel, Die Zwölften):** chapter `abend` with phases `daemmerung`, `nacht`. Rule: `watches <= 3`
  → `advance phase` and `add tide 1`. `haus` closes at night.
- **Record (Brief und Siegel):** beat `eintrag` in `haus` offers three wordings for the ferry log (`fahrt`); the
  ending text quotes the chosen one with `{record:fahrt}`.
- **Tide and words (Das siebte Jahr):** `tide` rises by rules; the child `kind` on `ufer` teaches the words `wasser`
  and `licht`; the description of `kahn` contains `[[word:words.wasser]]`.
- **Rule breaking (Die Zwölften):** story verb `pfeifen`. Whistling at night sets flag `gehoert`, adds `count 1` and
  queues beat `antwort`. A dream window `traum` (`trigger: phase`, `when: phase nacht`, 2 instances, 2 fallbacks;
  the probe has one phase change, so only the first instance ever plays, and neither linter nor simulator requires
  every instance to be reachable).
- **Vault (Restschuld):** slot `tasche` (cap 2) with pool `brief`, `lampe`, `muschel`, found in `kammer`, `haus` and
  `ufer` (each find sets `found_<item>`). Ending `ueberfahrt` gets the extra journal line `journal.brief` when the
  slot contains `brief` (ending texts themselves have no conditions).
- **AI window:** `begegnung` at `steg` (`trigger: enter`, when `visited haus`), bundle `mut` (`helfer +1`), two fallbacks.
- **AI persona:** `faehrmann` (dialogue tree `faehrmann`, `ai: "faehrmann"`), with a complete topic tree as fallback.
- **Endings:** `ueberfahrt` (the ferryman crosses: `helfer >= 1` and topic `fahrt` asked, or rowing from `kahn` for 2
  watches), `bleiben` (a choice in beat `antwort` or at the landing), `nacht` (watches run out).
- The simulator must find all three endings, and none of its random walks may get stuck or run out of turns. A
  complete state search is not possible even for this story (see section 5), so the absence of dead ends is shown
  by the story's clock (`warten` always costs a watch, `wache_aus` ends the story at zero) and by the walks, and the
  dead-end proof itself is tested on a two-place story.

## 4. Task overview

| Task | Files | Part |
|---|---|---|
| 1 | Test kit, `modules.json`, `core.js`, `rng.js`, `test-aura-saga-kit.mjs` | A |
| 2 | `pack-schema.js`, `test-aura-saga-schema.mjs` | A |
| 3 | `pack.js`, `rules.js`, `test-aura-saga-rules.mjs` | A |
| 4 | `text.js`, `world.js`, `state.js`, `test-aura-saga-text.mjs` | A |
| 5 | `save-core.js`, `test-aura-saga-save.mjs` | A |
| 6 | `dialogue.js`, `commands.js`, `test-aura-saga-commands.mjs` | B |
| 7 | `triggers.js`, `engine.js`, `test-aura-saga-engine.mjs` | B |
| 8 | Lexicon sources, `lexicon.js`, `parser.js`, golden phrases, `test-aura-saga-parser.mjs` | C |
| 9 | `director.js`, `test-aura-saga-director.mjs` | C |
| 10 | `ai-validate.js`, `test-aura-saga-validate.mjs` | C |
| 11 | `aura-saga-text.mjs` (Markdown compiler), `test-aura-saga-compile.mjs` | D |
| 12 | The probe pack, its German text, `test-aura-saga-probe.mjs` | D |
| 13 | Go guard `ui/desktop_aura_saga_test.go`, the two `AGENTS.md` guides | D |
| 14 | `aura-saga-lint.mjs`, `test-aura-saga-lint.mjs` | E |
| 15 | `aura-saga-sim.mjs`, `test-aura-saga-sim.mjs` | E |
| 16 | `aura-saga-new.mjs` (scaffold), `test-aura-saga-new.mjs`, `package.json` script `test:aura-saga`, the final full run | E |

Tasks run in numeric order. Each part below was written against the contract above; where a part's code and this
contract disagree, the contract wins and the code is the bug.

Tests of tasks 1–10 build their own small fixture pack inline, so they do not depend on the probe story.

## 5. Decisions taken while writing the parts

These fill gaps the contract left open. They are implemented in the code below and are part of the contract from
here on.

**Pack and schema (Part A)**

- `SG.packSchema.FILES` holds the nine keys `story` … `ai`; error lines name the file as `<key>.json`. When a file is
  missing or has the wrong top-level type, only those errors are returned.
- The schema is lenient where the engine has a default: `hud`, `sourceLocale` and a choice's `do` are optional, and
  unknown object keys are ignored, except inside condition nodes (closed set) and effect nodes (exactly one known
  key). A story verb id must not be a base verb or one of `go`, `topic`, `leave`, `choose`, `slot`.
- Beyond 2.11 the built pack fills `place.image`, `person.sheet` and `story.start.beat` with `null`, gives `ai` its
  empty defaults, and leaves a variant's `image`, `exits`, `things` and `people` absent when the source omits them.
- `world.distance` follows exits whose `when` holds and ignores `open` and `cost`. `state.digest` sorts id arrays
  but keeps the chronicle in order.
- `saveCore.wrap` takes the log from `meta.log`; `MIGRATIONS[n]` upgrades a version-`n` envelope to `n + 1`.

**Engine (Part B)**

- Exactly one `ending` event per turn: the effect emits it, `triggers.run` adds one only when none is there yet.
- Once an ending is set no further queued beat plays, and a beat whose `do` sets the ending offers no choices. At
  most 32 beats play per run.
- Cases, story-verb cases and choices are resolved on the state before the cost is paid; a topic is resolved by
  `dialogue.say` after paying. A topic whose `when` reads the meter it costs can therefore be skipped after payment.
  The linter does not warn about this yet (open item for the first full story).
- Text of a person's cases carries `speaker`, the text of a look at a person does not. The greeting carries it.
- `applyOption` with an unknown window id is refused with `unknown`. A beat's music `cue` follows its lines.
- `triggers.windowsDue` with `{ kind: 'command' }` returns `[]`; `run` decides from the turn's `place` and `phase`
  events and from `state.pending`.
- The engine functions expect a state that came from `engine.start`, `engine.apply`, `engine.applyOption` or
  `saveCore.unwrap` (which normalises). They do not defend against a hand-made state with missing fields.

**Parser, director, validation (Part C)**

- `commands.names` entries: an `exit` entry has the exit id and the destination place's name (plus `exit.<id>.name`
  and alias for custom exits); `topic` and `choice` entries have the bare topic or choice id.
- A bare number in talk mode or at a beat picks the n-th `topic:*` or `choose:*` command; `leave` is not counted.
- In `space` mode ä, ö, ü fold to ae, oe, ue on both sides; ß does not fold. A suffix may follow only a word of at
  least three characters. In `nospace` mode stopwords are matched longest-first together with names instead of being
  stripped first (stripping would cut names that contain a particle).
- A verb with two names and no matching `<verb>:<a>><b>` command falls back to the single-target commands; a `go`
  word without an exit name gives `none`.
- `director.near` reads "last but one" as the phase index `phases.length - 2` of the current chapter, and "due right
  now" through `triggers.windowsDue(..., { kind: 'enter' })`. `director.chronicle` returns the draft.
- `aiValidate` also rejects an empty paragraph and an option without a label, and keeps `end` as a boolean.
- The director's circuit breaker stays open once it has opened: for the rest of the session the game runs on the
  hand-written fallbacks. Recovery is a question for the server phase (P3).
- `director.inputsHash` hashes the content of the chronicle, not its length. `director.chronicle` and the
  engine's own fallback for it store a fact only after `SG.util.plainLine`.
- `aiValidate` rejects control and format characters and the engine's marker characters in every text field,
  limits characters next to words (16 per allowed word), allows at most 4 sprites (`clip` an id, `slot` an id
  or 0–9), and counts every letter of a foreign script: Latin-script locales allow at most 20 % non-Latin
  letters; `ja`, `zh`, `el` and `hi` need at least half of the letters in their own script.
- The parser refuses input longer than 400 characters. In talk mode and at a beat a keyword is enough: after
  the exact, the all-label-words, the number and the leave pass, an input whose every word occurs in a label
  picks that topic or choice (several matches give `many`).

**Story tools (Parts D and E)**

- The compiler also exports `formatTable`, `writeOutput` and `checkOutput`; the scaffold calls `compileStory`.
- The linter finds effects by shape anywhere outside `when` and `open` subtrees. A flag counts as existing when any
  `set` or `clear` effect or any `flag` condition names it (flags have no declaration).
- The linter's art check looks in `ui/3d/aura-saga/v1/<story>/art/*.webp`; without that folder it prints one warning
  and skips the check. The probe has no art, so its lint result is `0 errors, 1 warnings`.
- Further linter checks: a place must be reachable by a path of exits from the start place or from a `move`
  target; a beat with choices needs one choice without `when` and `cost`; for the word caps a marker counts as
  one word and `{record:<entry>}` as its longest variant; an unreadable locale table is one `table:` error.
- The schema rejects the things entry of a story verb with `target: 'none'` in a place's `things` list.
- The scaffold refuses Windows device names as ids, a title that would break the source file and an existing
  text table, and it removes what it wrote when a later step fails.
- **Simulator.** A complete state search is not possible for a real story, and not even for the probe: many side
  activities are independent of each other (found items, the slot, learned words, topics), so six places already
  give millions of states, and the sandboxed engine explores roughly 1,500 states per second. The simulator
  therefore works in two honest modes. Its search merges states that play alike (the key keeps only what a
  condition, a cost, a case's `with` or the command list reads) and stops at a budget (`--max-states`, default
  20,000). If it finishes, it proves which endings are reachable and finds every dead end. If it is truncated,
  nothing is proven: an ending counts as found when the search or a random walk reached it, and the walks are the
  evidence against dead ends (none may get stuck or run out of turns). In its search the simulator branches a window
  over the bundles of every fallback whose `when` holds, because which fallback a player sees depends on the seed.
  `chance` conditions and window cooldowns read `turns`, which is not in the key, so the search explores them for
  the first state found only.
  The report field `complete` is true only when the search stayed inside its budget and recorded no error; only
  then the simulator prints `search complete`, `UNREACHABLE` and a dead-end count. `state.pending` is part of
  the state key.
- Consequence for the full stories (P5, P6): each story's own test scripts one walkthrough per ending, as
  `scripts/test-aura-saga-probe.mjs` does, and every story has a clock that some always-available command advances.

## 6. Dry run of this plan (2026-12-04)

Every file the tasks below show was written from this document into a scratch folder outside the repository and
executed there, in task order: all 15 Node suites pass (171 checks: kit 12, schema 11, rules 42, text 16, save 7,
commands 11, engine 16, parser 6, director 8, validate 5, compile 8, probe 9, lint 9, sim 6, new 5),
`aura-saga-text.mjs probe --check` is clean, the linter reports `0 errors, 1 warnings` for the probe, and the Go
guard passes its three tests in a throwaway module. The run corrected one wrong test expectation and replaced the
simulator's first design (section 5).

Not covered by the dry run: the red state before each implementation step, the commit steps, the GitNexus checks,
the `package.json` line and the two index lines in the existing `AGENTS.md` files (their anchor lines were checked
to exist), and the Go guard inside the real `ui` package.

## 7. Changes after the review (2026-12-05)

Parts A–E were implemented exactly as written below and then reviewed: one code review per part and one security
review. The fixes were made in the repository, not in the code blocks of the parts. From here on:

- Sections 2, 3 and 5 of this plan describe the behaviour after the fixes.
- The code blocks of parts A–E show the first version. Where they differ from the repository, the repository is
  right. Do not copy a block from this plan over a file that exists.

| Area | Change |
|---|---|
| Turn order | A beat waits only when a choice is enabled. Window triggers that fall into a waiting beat or a talk are kept in `state.pending`. A rule fires at most once per run; a repeating rule ticks once per player turn. `applyOption` runs the triggers as kind `option` and refuses after an ending and for a used-up window. The budget of 32 rule firings is gone (the limit of 32 beats stays). |
| State and save | `SG.util.plainLine`. Chronicle and journal are cleaned on load. The save log keeps strings and plain objects, the last 200. `saveCore.encode` returns `null` for an envelope that is too large. |
| AI validation, director | Control, format and marker characters are rejected; character limits; sprite limits; the script check counts every foreign letter; the chronicle is cleaned where it is written; the staleness hash covers the chronicle's content. |
| Parser | Input cap of 400 characters; keyword picks for topics and choices; "show" forms belong to `give` in German and Japanese, as in English. |
| Schema and tools | Verb entries may not stand in a place. Linter: path reachability, a free choice per beat, markers in the word caps, table errors. Simulator: `complete`, honest wording, `pending` in the state key, id check. Scaffold: all or nothing. Compiler: one-line comments, strict headings. |

Suites after the fixes: 15 Node suites with 201 checks (kit 13, schema 12, rules 42, text 18, save 8, commands 11,
engine 20, parser 8, director 10, validate 9, compile 10, probe 9, lint 14, sim 9, new 8). `aura-saga-text.mjs probe
--check` is clean, the linter reports `0 errors, 1 warnings` for the probe, and the Go guard passes.

Open after the review (none blocks P2):

- Flags have no declaration, so `state.normalise` cannot drop unknown flags of a loaded save; it keeps them.
- Pack files are trusted input: the schema does not reject a key such as `__proto__`.
- The engine expects a normalised state (section 5).
- The circuit breaker has no recovery (section 5); decide in P3.
- A topic whose `when` reads the meter it costs can be skipped after payment (section 5).

---

## Part A — Kit, schema, pack, rules, text, world, state, save (Tasks 1–5)

All five tasks create new files only, so no existing function is edited and no GitNexus impact check is needed. Every command runs from the repo root `C:\Users\Andi\Documents\repo\AuraGo`. Other sessions commit in the same checkout. If `git diff --cached --name-only` shows paths that are not in a task's list, leave them alone: the `git commit ... -- <paths>` form commits only the listed paths.

Built into these tasks (plan section 2.2, story verbs and pool members):
- A things entry that no place lists is accepted.
- A things entry whose id equals a story verb id is accepted.
- `give`, `take`, `has`, case `with` and the state's `items` resolve against `story.items` plus every slot pool member.
- `slotPut`, `slotRemove` and `slot … contains` resolve against that slot's pool.

### Task 1: Test kit, module list, `core.js`, `rng.js`

**Files:**
- Create: `assets/aura-saga/modules.json`
- Create: `scripts/aura-saga-test-kit.mjs`
- Create: `ui/js/desktop/apps/aura-saga/core.js`
- Create: `ui/js/desktop/apps/aura-saga/rng.js`
- Test: `scripts/test-aura-saga-kit.mjs`

- [ ] **Step 1: Create the module list `assets/aura-saga/modules.json`**

```json
{
  "version": 1,
  "base": "/js/desktop/apps/aura-saga/",
  "modules": [
    { "file": "core.js", "kind": "core" },
    { "file": "rng.js", "kind": "core" },
    { "file": "pack-schema.js", "kind": "core" },
    { "file": "pack.js", "kind": "core" },
    { "file": "rules.js", "kind": "core" },
    { "file": "text.js", "kind": "core" },
    { "file": "world.js", "kind": "core" },
    { "file": "state.js", "kind": "core" },
    { "file": "dialogue.js", "kind": "core" },
    { "file": "commands.js", "kind": "core" },
    { "file": "engine.js", "kind": "core" },
    { "file": "triggers.js", "kind": "core" },
    { "file": "lexicon.js", "kind": "core" },
    { "file": "parser.js", "kind": "core" },
    { "file": "director.js", "kind": "core" },
    { "file": "ai-validate.js", "kind": "core" },
    { "file": "save-core.js", "kind": "core" }
  ]
}
```

- [ ] **Step 2: Create the test kit `scripts/aura-saga-test-kit.mjs`**

```js
// AuraSaga test kit: loads the core modules into a guarded vm sandbox and offers the shared test helpers.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const APP_DIR = 'ui/js/desktop/apps/aura-saga';

const PACK_FILES = ['story', 'places', 'things', 'people', 'dialogue', 'beats', 'rules', 'windows', 'ai'];

function readText(absPath) {
    const text = fs.readFileSync(absPath, 'utf8');
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function readJson(relPath) {
    const file = path.join(ROOT_DIR, relPath);
    try {
        return JSON.parse(readText(file));
    } catch (err) {
        throw new Error('aura-saga-test-kit: cannot read ' + relPath + ': ' + err.message);
    }
}

export const MODULES = readJson('assets/aura-saga/modules.json').modules.map((m) => m.file.replace(/[.]js$/, ''));

const BOOTSTRAP = `(function (g) {
    const SafeMath = Object.create(Math);
    Object.defineProperty(SafeMath, 'random', { value() { throw new Error('Math.random in core'); } });
    g.Math = SafeMath;
    const Native = Date;
    class SafeDate extends Native {
        constructor(...args) {
            if (args.length === 0) throw new Error('Date.now in core');
            super(...args);
        }
        static now() { throw new Error('Date.now in core'); }
    }
    g.Date = SafeDate;
})(globalThis);`;

export function loadCore(need = []) {
    const sandbox = { console };
    vm.createContext(sandbox);
    vm.runInContext(BOOTSTRAP, sandbox, { filename: 'aura-saga-sandbox-bootstrap.js' });
    const loaded = [];
    for (const name of MODULES) {
        const file = path.join(ROOT_DIR, APP_DIR, name + '.js');
        if (!fs.existsSync(file)) continue;
        vm.runInContext(readText(file), sandbox, { filename: file });
        loaded.push(name);
    }
    const missing = need.filter((name) => !loaded.includes(name));
    if (missing.length) throw new Error('aura-saga-test-kit: missing module ' + missing.join(', '));
    return sandbox.AuraSaga;
}

// ---- check runner -----------------------------------------------------------------------------

const startedAt = Date.now();
let checkCount = 0;

export async function check(name, fn) {
    try {
        await fn();
    } catch (err) {
        console.log('FAIL ' + name);
        console.log(err && err.stack ? err.stack : String(err));
        process.exit(1);
    }
    checkCount += 1;
    console.log('PASS ' + name);
}

export function summary() {
    console.log('ok ' + checkCount + ' checks in ' + (Date.now() - startedAt) + ' ms');
}

// ---- static scan ------------------------------------------------------------------------------

const SCAN_RULES = [
    [/Math\.random\s*\(/, 'Math.random('],
    [/Date\.now\s*\(/, 'Date.now('],
    [/\bsetTimeout\b/, 'setTimeout'],
    [/\bsetInterval\b/, 'setInterval'],
    [/\brequestAnimationFrame\b/, 'requestAnimationFrame'],
    [/\bdocument\s*\./, 'document.'],
    [/\bwindow\s*\./, 'window.'],
    [/\blocalStorage\s*\./, 'localStorage.'],
    [/\.innerHTML\b/, '.innerHTML'],
    [/\beval\s*\(/, 'eval('],
    [/\bnew\s+Function\b/, 'new Function'],
    [/\bimport\s*\(/, 'import('],
    [/\bfetch\s*\(/, 'fetch('],
    [/https?:\/\//, 'http(s)://']
];
const LOADER_LINE = "})(typeof window !== 'undefined' ? window : globalThis);";
const HEADER = /^\/\* AuraSaga ([a-z0-9-]+): .+ DOM-free\. \*\/\s*$/;
const MAX_LINES = 700;

export function scanCore(moduleName) {
    const rel = APP_DIR + '/' + moduleName + '.js';
    const lines = readText(path.join(ROOT_DIR, rel)).split('\n');
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    const out = [];
    const head = HEADER.exec(lines[0] || '');
    if (!head || head[1] !== moduleName) {
        out.push(moduleName + ':1 header must be "/* AuraSaga ' + moduleName + ': <summary>. DOM-free. */"');
    }
    lines.forEach((line, i) => {
        if (line.trim() === LOADER_LINE) return;
        for (const [re, label] of SCAN_RULES) {
            if (re.test(line)) out.push(moduleName + ':' + (i + 1) + ' forbidden ' + label);
        }
    });
    if (lines.length >= MAX_LINES) out.push(moduleName + ' has ' + lines.length + ' lines (limit ' + MAX_LINES + ')');
    return out;
}

// ---- data loaders -----------------------------------------------------------------------------

export function readPackFiles(relDir) {
    const out = {};
    for (const name of PACK_FILES) {
        const rel = relDir.replace(/[\\/]+$/, '') + '/' + name + '.json';
        if (fs.existsSync(path.join(ROOT_DIR, rel))) out[name] = readJson(rel);
    }
    return out;
}

export function readTable(relPath) {
    if (!fs.existsSync(path.join(ROOT_DIR, relPath))) return {};
    return readJson(relPath);
}
```

- [ ] **Step 3: Write the failing test `scripts/test-aura-saga-kit.mjs`**

```js
// AuraSaga kit suite: namespace, util helpers, rng streams, module list, static core scan and sandbox guard.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR, APP_DIR, MODULES, loadCore, check, summary, scanCore, readJson } from './aura-saga-test-kit.mjs';

const SG = loadCore(['core', 'rng']);
const j = (v) => JSON.parse(JSON.stringify(v));

const EXPECTED_MODULES = ['core', 'rng', 'pack-schema', 'pack', 'rules', 'text', 'world', 'state', 'dialogue',
    'commands', 'engine', 'triggers', 'lexicon', 'parser', 'director', 'ai-validate', 'save-core'];

await check('namespace constants', () => {
    assert.equal(SG.VERSION, 1);
    assert.equal(SG.PACK_FORMAT, 1);
    assert.equal(SG.APP_ID, 'aura-saga');
    assert.equal(SG.STORAGE_PREFIX, 'aurago.desktop.aura-saga.');
    assert.deepEqual(j(SG.DIRS), ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'up', 'down', 'in', 'out']);
    assert.deepEqual(j(SG.BASE_VERBS), ['look', 'take', 'use', 'talk', 'give']);
});

await check('util.clamp', () => {
    const { clamp } = SG.util;
    assert.equal(clamp(5, 0, 3), 3);
    assert.equal(clamp(-2, 0, 3), 0);
    assert.equal(clamp(2, 0, 3), 2);
});

await check('util.clone is deep', () => {
    const src = { a: [1, { b: 2 }] };
    const copy = SG.util.clone(src);
    copy.a[1].b = 9;
    assert.equal(src.a[1].b, 2);
    assert.deepEqual(j(copy), { a: [1, { b: 9 }] });
});

await check('util.isId and isObj', () => {
    const { isId, isObj } = SG.util;
    assert.equal(isId('steg'), true);
    assert.equal(isId('a_1'), true);
    assert.equal(isId('1a'), false);
    assert.equal(isId('Steg'), false);
    assert.equal(isId('a-b'), false);
    assert.equal(isId('a'.repeat(40)), true);
    assert.equal(isId('a'.repeat(41)), false);
    assert.equal(isId(7), false);
    assert.equal(isObj({}), true);
    assert.equal(isObj([]), false);
    assert.equal(isObj(null), false);
});

await check('util.asArray', () => {
    const { asArray } = SG.util;
    assert.deepEqual(j(asArray(undefined)), []);
    assert.deepEqual(j(asArray(null)), []);
    assert.deepEqual(j(asArray('x')), ['x']);
    const list = [1, 2];
    assert.equal(asArray(list), list);
});

await check('util.deepFreeze', () => {
    const v = SG.util.deepFreeze({ a: { b: [1, { c: 2 }] } });
    assert.equal(Object.isFrozen(v), true);
    assert.equal(Object.isFrozen(v.a.b), true);
    assert.equal(Object.isFrozen(v.a.b[1]), true);
});

await check('util.stableStringify ignores key order', () => {
    const { stableStringify } = SG.util;
    assert.equal(stableStringify({ b: 1, a: { d: [2, 1], c: null } }), stableStringify({ a: { c: null, d: [2, 1] }, b: 1 }));
    assert.equal(stableStringify({ b: 1, a: 2 }), '{"a":2,"b":1}');
    assert.notEqual(stableStringify([1, 2]), stableStringify([2, 1]));
});

await check('rng streams repeat per seed and labels', () => {
    const take = (s) => [s.next(), s.next(), s.next(), s.next(), s.next()];
    const a = take(SG.rng.fromSeed('seed-1', 'fallback', 'traum', 0));
    const b = take(SG.rng.fromSeed('seed-1', 'fallback', 'traum', 0));
    const c = take(SG.rng.fromSeed('seed-1', 'fallback', 'traum', 1));
    assert.deepEqual(a, b);
    assert.notDeepEqual(a, c);
    assert.ok(a.every((x) => x >= 0 && x < 1));
    assert.equal(SG.rng.hash32('abc'), SG.rng.hash32('abc'));
    assert.equal(SG.rng.seedOf('s', 'x'), SG.rng.seedOf('s', 'x'));
});

await check('rng int range and pick', () => {
    const s = SG.rng.fromSeed('seed-2', 'int');
    const hits = new Set();
    for (let i = 0; i < 300; i++) {
        const n = s.int(6);
        assert.ok(Number.isInteger(n) && n >= 0 && n < 6);
        hits.add(n);
    }
    assert.equal(hits.size, 6);
    assert.equal(s.int(0), 0);
    const list = ['a', 'b', 'c'];
    for (let i = 0; i < 20; i++) assert.ok(list.includes(s.pick(list)));
    assert.equal(s.pick([]), undefined);
});

await check('modules.json lists the 17 core modules in order', () => {
    const manifest = readJson('assets/aura-saga/modules.json');
    assert.equal(manifest.version, 1);
    assert.equal(manifest.base, '/js/desktop/apps/aura-saga/');
    assert.deepEqual(manifest.modules.map((m) => m.file), EXPECTED_MODULES.map((n) => n + '.js'));
    assert.ok(manifest.modules.every((m) => m.kind === 'core'));
    assert.deepEqual(MODULES, EXPECTED_MODULES);
});

await check('scanCore finds no violation in existing modules', () => {
    const present = MODULES.filter((n) => fs.existsSync(path.join(ROOT_DIR, APP_DIR, n + '.js')));
    assert.ok(present.includes('core') && present.includes('rng'));
    for (const name of present) assert.deepEqual(scanCore(name), [], name);
});

await check('sandbox blocks Math.random and Date.now', () => {
    const SandboxFunction = SG.util.clamp.constructor;
    assert.throws(() => SandboxFunction('return Math.random()')(), /Math\.random in core/);
    assert.throws(() => SandboxFunction('return Date.now()')(), /Date\.now in core/);
    assert.throws(() => SandboxFunction('return new Date()')(), /Date\.now in core/);
    assert.equal(SandboxFunction('return new Date(0).getTime()')(), 0);
});

summary();
```

- [ ] **Step 4: Run the test and see it fail**

Run: `node scripts/test-aura-saga-kit.mjs`
Expected: the run fails with exit code 1 and `Error: aura-saga-test-kit: missing module core, rng`. `loadCore` throws at the top of the suite because neither module file exists yet, so no `PASS` line is printed.

- [ ] **Step 5: Create `ui/js/desktop/apps/aura-saga/core.js`**

```js
/* AuraSaga core: namespace, constants and small shared helpers. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const ID_RE = /^[a-z][a-z0-9_]{0,39}$/;

    function clamp(v, lo, hi) {
        if (lo > hi) return lo;
        return v < lo ? lo : (v > hi ? hi : v);
    }

    function clone(v) {
        return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
    }

    function isId(s) {
        return typeof s === 'string' && ID_RE.test(s);
    }

    function isObj(v) {
        return v !== null && typeof v === 'object' && !Array.isArray(v);
    }

    function asArray(v) {
        if (v === undefined || v === null) return [];
        return Array.isArray(v) ? v : [v];
    }

    function deepFreeze(v) {
        if (v === null || typeof v !== 'object' || Object.isFrozen(v)) return v;
        Object.freeze(v);
        const keys = Object.keys(v);
        for (let i = 0; i < keys.length; i++) deepFreeze(v[keys[i]]);
        return v;
    }

    function stableStringify(v) {
        if (v === undefined || typeof v === 'function') return undefined;
        if (v === null || typeof v !== 'object') return JSON.stringify(v);
        if (Array.isArray(v)) {
            return '[' + v.map(function (x) {
                const s = stableStringify(x);
                return s === undefined ? 'null' : s;
            }).join(',') + ']';
        }
        const keys = Object.keys(v).sort();
        const parts = [];
        for (let i = 0; i < keys.length; i++) {
            const s = stableStringify(v[keys[i]]);
            if (s !== undefined) parts.push(JSON.stringify(keys[i]) + ':' + s);
        }
        return '{' + parts.join(',') + '}';
    }

    SG.VERSION = 1;
    SG.PACK_FORMAT = 1;
    SG.APP_ID = 'aura-saga';
    SG.STORAGE_PREFIX = 'aurago.desktop.aura-saga.';
    SG.DIRS = Object.freeze(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'up', 'down', 'in', 'out']);
    SG.BASE_VERBS = Object.freeze(['look', 'take', 'use', 'talk', 'give']);
    SG.util = {
        clamp: clamp, clone: clone, isId: isId, isObj: isObj, asArray: asArray,
        deepFreeze: deepFreeze, stableStringify: stableStringify
    };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 6: Create `ui/js/desktop/apps/aura-saga/rng.js`**

```js
/* AuraSaga rng: string hashing and stateless seeded random streams (mulberry32). DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    function hash32(value) {
        const str = typeof value === 'string' ? value : String(value);
        let h = 1779033703 ^ str.length;
        for (let i = 0; i < str.length; i++) {
            h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
            h = (h << 13) | (h >>> 19);
        }
        h = Math.imul(h ^ (h >>> 16), 2246822507);
        h = Math.imul(h ^ (h >>> 13), 3266489909);
        return (h ^ (h >>> 16)) >>> 0;
    }

    function mix(a, b) {
        let h = Math.imul((a ^ 0x9e3779b9) >>> 0, 0x85ebca6b) ^ (b >>> 0);
        h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
        h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
        return (h ^ (h >>> 16)) >>> 0;
    }

    function labelOf(l) {
        return typeof l === 'number' && Number.isFinite(l) ? (Math.floor(l) >>> 0) : hash32(String(l));
    }

    function seedOf(seed, ...labels) {
        let s = typeof seed === 'number' && Number.isFinite(seed) ? seed >>> 0 : hash32(String(seed));
        for (let i = 0; i < labels.length; i++) s = mix(s, labelOf(labels[i]));
        return s;
    }

    function streamOf(start) {
        let st = start >>> 0;

        function next() {
            st = (st + 0x6D2B79F5) >>> 0;
            let t = st;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        }

        function int(n) {
            const r = next();
            return n < 1 ? 0 : Math.floor(r * n);
        }

        function pick(arr) {
            if (!arr || arr.length === 0) return undefined;
            return arr[int(arr.length)];
        }

        return { next: next, int: int, pick: pick };
    }

    function fromSeed(seed, ...labels) {
        return streamOf(seedOf(seed, ...labels));
    }

    SG.rng = { hash32: hash32, seedOf: seedOf, fromSeed: fromSeed };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 7: Run the test and see it pass**

Run: `node scripts/test-aura-saga-kit.mjs`
Expected:
```
PASS namespace constants
PASS util.clamp
PASS util.clone is deep
PASS util.isId and isObj
PASS util.asArray
PASS util.deepFreeze
PASS util.stableStringify ignores key order
PASS rng streams repeat per seed and labels
PASS rng int range and pick
PASS modules.json lists the 17 core modules in order
PASS scanCore finds no violation in existing modules
PASS sandbox blocks Math.random and Date.now
ok 12 checks in <ms> ms
```

- [ ] **Step 8: Commit**

```
git add assets/aura-saga/modules.json scripts/aura-saga-test-kit.mjs scripts/test-aura-saga-kit.mjs ui/js/desktop/apps/aura-saga/core.js ui/js/desktop/apps/aura-saga/rng.js
git diff --cached --name-only
```
Expected list:
```
assets/aura-saga/modules.json
scripts/aura-saga-test-kit.mjs
scripts/test-aura-saga-kit.mjs
ui/js/desktop/apps/aura-saga/core.js
ui/js/desktop/apps/aura-saga/rng.js
```
```
git commit -m "feat(aura-saga): test kit, module list, core and rng" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- assets/aura-saga/modules.json scripts/aura-saga-test-kit.mjs scripts/test-aura-saga-kit.mjs ui/js/desktop/apps/aura-saga/core.js ui/js/desktop/apps/aura-saga/rng.js
```

### Task 2: `pack-schema.js`

**Files:**
- Create: `ui/js/desktop/apps/aura-saga/pack-schema.js`
- Test: `scripts/test-aura-saga-schema.mjs`

- [ ] **Step 1: Write the failing test `scripts/test-aura-saga-schema.mjs`**

```js
// AuraSaga schema suite: a valid inline pack passes, each error class is reported with file, path and message.
import assert from 'node:assert/strict';
import { loadCore, check, summary } from './aura-saga-test-kit.mjs';

const SG = loadCore(['core', 'pack-schema']);
const j = (v) => JSON.parse(JSON.stringify(v));

function validPack() {
    return {
        story: {
            v: 1, id: 'fix', sourceLocale: 'de',
            start: { place: 'steg', beat: 'prolog' },
            meters: { watches: { min: 0, max: 6, start: 6, hud: 'counter' } },
            sets: { words: ['wasser', 'licht'] },
            slots: { tasche: { cap: 2, pool: ['brief', 'lampe'] } },
            items: ['schluessel'],
            records: { fahrt: ['wahr', 'schonend'] },
            chapters: [{ id: 'abend', phases: ['daemmerung', 'nacht'] }],
            verbs: { pfeifen: { target: 'none' } },
            endings: ['ueberfahrt', 'nacht'],
            grades: {}, music: {}, synth: 'calm'
        },
        places: {
            steg: {
                image: 'steg',
                exits: { n: { to: 'haus' }, down: { to: 'ufer', when: { flag: 'leiter' }, cost: { watches: 1 } } },
                things: ['glocke'],
                people: [{ id: 'faehrmann', when: { phase: 'daemmerung' } }],
                variants: [{ id: 'flut', when: { meter: 'watches', lte: 2 }, text: true, exits: { down: null } }]
            },
            haus: { open: { phase: 'daemmerung' }, exits: { s: { to: 'steg' } } },
            ufer: { exits: { up: { to: 'steg' } } }
        },
        things: {
            glocke: {
                verbs: {
                    use: [{ with: 'schluessel', cost: { watches: 1 }, do: [{ set: 'gelaeutet' }], say: 'laut' }, {}],
                    take: [{ with: 'brief', do: [{ give: 'lampe' }] }]
                }
            },
            pfeifen: { verbs: { pfeifen: [{ when: { phase: 'nacht' }, do: [{ add: { watches: -1 } }, { beat: 'prolog' }] }] } }
        },
        people: { faehrmann: { dialogue: 'faehrmann', ai: 'faehrmann' } },
        dialogue: {
            faehrmann: {
                greet: [{ when: { seen: 'beat:prolog' }, say: 'wieder' }, { say: 'erst' }],
                topics: [{ id: 'fahrt', once: true, cost: { watches: 1 }, lines: 2,
                    do: [{ record: { entry: 'fahrt', variant: 'wahr' } }] }]
            }
        },
        beats: {
            prolog: { lines: 2, choices: [{ id: 'bleiben', when: { slot: 'tasche', contains: 'brief' }, do: [{ ending: 'nacht' }] }] }
        },
        rules: [{ id: 'dunkel', when: { meter: 'watches', lte: 3 }, do: [{ advance: 'phase' }] }],
        windows: {
            begegnung: {
                trigger: 'enter', at: ['steg'], when: { visited: 'haus' }, instances: 1,
                cast: ['faehrmann'], bundles: { mut: [{ add: { watches: 1 } }] },
                fallbacks: [{ id: 'a', lines: 2, options: [{ id: 'ja', bundle: 'mut' }, { id: 'nein' }] }, { id: 'b' }]
            }
        },
        ai: {
            tone: 'ruhig', world: ['Fluss'],
            persons: { faehrmann: { persona: 'alt', knows: [{ fact: 'Er war Lotse.', unlockedBy: 'topic:faehrmann.fahrt' }] } },
            windows: { begegnung: { purpose: 'treffen', brief: 'kurz' } },
            secrets: [{ fact: 'Die Fähre ist alt.', unlockedBy: 'beat:prolog' }]
        }
    };
}

function expectError(mutate, file, fragment) {
    const files = validPack();
    mutate(files);
    const errors = j(SG.packSchema.check(files));
    assert.ok(errors.some((e) => e.startsWith(file + ': ') && e.includes(fragment)),
        'expected "' + fragment + '" in ' + file + ', got:\n' + errors.join('\n'));
}

await check('valid pack has no errors', () => {
    assert.deepEqual(j(SG.packSchema.check(validPack())), []);
});

await check('exports file and node lists', () => {
    assert.deepEqual(j(SG.packSchema.FILES), ['story', 'places', 'things', 'people', 'dialogue', 'beats', 'rules', 'windows', 'ai']);
    assert.equal(SG.packSchema.CONDITIONS.length, 16);
    assert.ok(SG.packSchema.CONDITIONS.includes('chance'));
    assert.equal(SG.packSchema.EFFECTS.length, 16);
    assert.ok(SG.packSchema.EFFECTS.includes('slotPut'));
});

await check('check never throws on garbage', () => {
    const errors = j(SG.packSchema.check(null));
    assert.equal(errors.length, 9);
    assert.ok(errors.every((e) => e.endsWith(': (root): missing file')));
    const wrong = j(SG.packSchema.check(Object.assign(validPack(), { rules: {} })));
    assert.ok(wrong.includes('rules.json: (root): must be an array'));
});

await check('error: missing file', () => expectError((f) => { delete f.ai; }, 'ai.json', 'missing file'));

await check('error: bad id', () => expectError((f) => { f.places['Bad-Id'] = {}; }, 'places.json', 'invalid id "Bad-Id"'));

await check('error: unknown condition node', () => expectError((f) => {
    f.places.steg.exits.n.when = { flg: 'x' };
}, 'places.json', 'steg.exits.n.when: unknown condition node (flg)'));

await check('error: unknown effect node', () => expectError((f) => {
    f.rules[0].do = [{ explode: true }];
}, 'rules.json', '[0].do[0]: unknown effect node (explode)'));

await check('error: dangling exit', () => expectError((f) => {
    f.places.haus.exits.s.to = 'nirgends';
}, 'places.json', 'haus.exits.s.to: unknown place "nirgends"'));

await check('error: unknown meter in a cost', () => expectError((f) => {
    f.things.glocke.verbs.use[0].cost = { gold: 1 };
}, 'things.json', 'unknown meter "gold"'));

await check('error: too few fallbacks', () => expectError((f) => {
    f.windows.begegnung.fallbacks = [{ id: 'a' }];
}, 'windows.json', 'needs at least 2 fallbacks, has 1'));

await check('error: bad unlockedBy', () => expectError((f) => {
    f.ai.persons.faehrmann.knows[0].unlockedBy = 'quest:x';
}, 'ai.json', 'invalid unlockedBy "quest:x"'));

summary();
```

The valid fixture also covers the two special cases of plan section 2.2. `things.pfeifen` is not listed in any place and shares its id with the story verb. `take … with: 'brief'` and `give: 'lampe'` use pool members that are not in `story.items`.

- [ ] **Step 2: Run the test and see it fail**

Run: `node scripts/test-aura-saga-schema.mjs`
Expected: the run fails with exit code 1 and `Error: aura-saga-test-kit: missing module pack-schema`. `pack-schema.js` does not exist yet, so `loadCore` throws before the first check.

- [ ] **Step 3: Create `ui/js/desktop/apps/aura-saga/pack-schema.js`**

```js
/* AuraSaga pack-schema: shape and reference check of a story pack, returns a list of errors. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const FILES = ['story', 'places', 'things', 'people', 'dialogue', 'beats', 'rules', 'windows', 'ai'];
    const CONDITIONS = ['all', 'any', 'not', 'flag', 'meter', 'has', 'at', 'visited', 'seen', 'chapter', 'phase',
        'slot', 'inSet', 'record', 'ending', 'chance'];
    const EFFECTS = ['set', 'clear', 'add', 'setMeter', 'give', 'take', 'move', 'learn', 'slotPut', 'slotRemove',
        'record', 'beat', 'advance', 'journal', 'cue', 'ending'];
    const COND_EXTRA = {
        all: [], any: [], not: [], flag: [], meter: ['eq', 'gte', 'lte', 'between'], has: [], at: [], visited: [],
        seen: [], chapter: [], phase: [], slot: ['contains', 'gte', 'lte'], inSet: ['id'], record: ['is'],
        ending: [], chance: ['salt']
    };
    const HUD = ['counter', 'pips', 'gauge', 'hidden'];
    const TARGETS = ['none', 'thing', 'person'];
    const CUE_KINDS = ['music', 'sfx', 'sprite', 'fx', 'grade'];
    const TRIGGERS = ['enter', 'phase'];
    const RESERVED_VERBS = ['go', 'topic', 'leave', 'choose', 'slot'];
    const ID_RE = /^[a-z][a-z0-9_]{0,39}$/;

    function isId(s) { return typeof s === 'string' && ID_RE.test(s); }
    function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
    function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
    function isInt(v, min) { return Number.isInteger(v) && v >= min; }
    function hasOwn(o, k) { return isObj(o) && Object.prototype.hasOwnProperty.call(o, k); }
    function listOf(v) { return Array.isArray(v) ? v : []; }
    function keySet(v) { return new Set(isObj(v) ? Object.keys(v) : []); }

    function q(v) {
        const s = JSON.stringify(v);
        return s === undefined ? String(v) : s;
    }

    function at(path, key) {
        if (typeof key === 'number') return path + '[' + key + ']';
        return path ? path + '.' + key : String(key);
    }

    function err(cx, file, path, msg) {
        cx.errs.push(file + '.json: ' + (path || '(root)') + ': ' + msg);
    }

    function ref(cx, file, path, known, kind, id) {
        if (typeof id !== 'string' || !known.has(id)) err(cx, file, path, 'unknown ' + kind + ' ' + q(id));
    }

    function member(cx, file, path, map, owner, id, kind) {
        const known = typeof owner === 'string' ? map.get(owner) : undefined;
        if (known && (typeof id !== 'string' || !known.has(id))) {
            err(cx, file, path, 'unknown ' + kind + ' ' + q(id) + ' in ' + q(owner));
        }
    }

    // ---- generic shapes --------------------------------------------------------------------

    function optString(cx, file, path, v) {
        if (v !== undefined && typeof v !== 'string') err(cx, file, path, 'must be a string');
    }

    function optBool(cx, file, path, v) {
        if (v !== undefined && typeof v !== 'boolean') err(cx, file, path, 'must be true or false');
    }

    function optInt(cx, file, path, v, min) {
        if (v !== undefined && !isInt(v, min)) err(cx, file, path, 'must be a whole number >= ' + min);
    }

    function strings(cx, file, path, v) {
        if (v === undefined) return;
        if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) err(cx, file, path, 'must be an array of strings');
    }

    function idList(cx, file, path, v, nonEmpty) {
        if (!Array.isArray(v)) { err(cx, file, path, 'must be an array of ids'); return; }
        if (nonEmpty && v.length === 0) err(cx, file, path, 'must not be empty');
        const seen = new Set();
        v.forEach((id, i) => {
            if (!isId(id)) err(cx, file, at(path, i), 'invalid id ' + q(id));
            else if (seen.has(id)) err(cx, file, at(path, i), 'duplicate id ' + q(id));
            seen.add(id);
        });
    }

    function refList(cx, file, path, v, known, kind) {
        if (v === undefined) return;
        if (!Array.isArray(v)) { err(cx, file, path, 'must be an array of ids'); return; }
        v.forEach((id, i) => ref(cx, file, at(path, i), known, kind, id));
    }

    function eachKey(cx, file, path, v, fn) {
        if (v === undefined) return;
        if (!isObj(v)) { err(cx, file, path, 'must be an object'); return; }
        Object.keys(v).forEach((k) => {
            const p = at(path, k);
            if (!isId(k)) err(cx, file, p, 'invalid id ' + q(k));
            fn(p, v[k], k);
        });
    }

    function eachItem(cx, file, path, v, fn) {
        if (v === undefined) return;
        if (!Array.isArray(v)) { err(cx, file, path, 'must be an array'); return; }
        const seen = new Set();
        v.forEach((x, i) => {
            const p = at(path, i);
            if (!isObj(x)) { err(cx, file, p, 'must be an object'); return; }
            if (!isId(x.id)) err(cx, file, at(p, 'id'), 'invalid id ' + q(x.id));
            else if (seen.has(x.id)) err(cx, file, at(p, 'id'), 'duplicate id ' + q(x.id));
            seen.add(x.id);
            fn(p, x);
        });
    }

    // ---- conditions ------------------------------------------------------------------------

    function topicKnown(cx, tail) {
        const parts = String(tail).split('.');
        return parts.length === 2 && cx.topics.has(parts[0]) && cx.topics.get(parts[0]).has(parts[1]);
    }

    function seenRef(cx, file, path, v) {
        const m = typeof v === 'string' ? /^(beat|topic|window|rule):(.+)$/.exec(v) : null;
        if (!m) { err(cx, file, path, 'invalid seen target ' + q(v) + ' (beat:, topic:, window: or rule:)'); return; }
        if (m[1] === 'topic') {
            if (!topicKnown(cx, m[2])) err(cx, file, path, 'unknown topic ' + q(m[2]));
            return;
        }
        const known = m[1] === 'beat' ? cx.beats : (m[1] === 'window' ? cx.windows : cx.rules);
        ref(cx, file, path, known, m[1], m[2]);
    }

    function meterCond(cx, file, path, c) {
        ref(cx, file, at(path, 'meter'), cx.meters, 'meter', c.meter);
        const ops = ['eq', 'gte', 'lte', 'between'].filter((k) => hasOwn(c, k));
        if (ops.length !== 1) { err(cx, file, path, 'meter condition needs exactly one of eq, gte, lte, between'); return; }
        const v = c[ops[0]];
        if (ops[0] === 'between') {
            if (!Array.isArray(v) || v.length !== 2 || !isNum(v[0]) || !isNum(v[1]) || v[0] > v[1]) {
                err(cx, file, at(path, 'between'), 'must be [lo, hi] with lo <= hi');
            }
        } else if (!isNum(v)) {
            err(cx, file, at(path, ops[0]), 'must be a number');
        }
    }

    function slotCond(cx, file, path, c) {
        ref(cx, file, at(path, 'slot'), cx.slots, 'slot', c.slot);
        const ops = ['contains', 'gte', 'lte'].filter((k) => hasOwn(c, k));
        if (ops.length !== 1) { err(cx, file, path, 'slot condition needs exactly one of contains, gte, lte'); return; }
        if (ops[0] === 'contains') member(cx, file, at(path, 'contains'), cx.slots, c.slot, c.contains, 'pool item');
        else if (!isInt(c[ops[0]], 0)) err(cx, file, at(path, ops[0]), 'must be a whole number >= 0');
    }

    function cond(cx, file, path, c) {
        if (!isObj(c)) { err(cx, file, path, 'condition must be an object'); return; }
        const keys = Object.keys(c);
        const heads = keys.filter((k) => CONDITIONS.indexOf(k) >= 0);
        if (heads.length === 0) { err(cx, file, path, 'unknown condition node (' + keys.join(', ') + ')'); return; }
        if (heads.length > 1) { err(cx, file, path, 'ambiguous condition node (' + heads.join(', ') + ')'); return; }
        const head = heads[0];
        const extra = keys.filter((k) => k !== head && COND_EXTRA[head].indexOf(k) < 0);
        if (extra.length) { err(cx, file, path, 'unexpected key ' + extra.join(', ') + ' in ' + head + ' condition'); return; }
        const v = c[head];
        const p = at(path, head);
        switch (head) {
            case 'all':
            case 'any':
                if (!Array.isArray(v) || v.length === 0) err(cx, file, p, 'must be a non-empty array of conditions');
                else v.forEach((x, i) => cond(cx, file, at(p, i), x));
                break;
            case 'not': cond(cx, file, p, v); break;
            case 'flag': if (!isId(v)) err(cx, file, p, 'invalid id ' + q(v)); break;
            case 'meter': meterCond(cx, file, path, c); break;
            case 'has': ref(cx, file, p, cx.items, 'item', v); break;
            case 'at':
            case 'visited': ref(cx, file, p, cx.places, 'place', v); break;
            case 'seen': seenRef(cx, file, p, v); break;
            case 'chapter': ref(cx, file, p, cx.chapters, 'chapter', v); break;
            case 'phase': ref(cx, file, p, cx.phases, 'phase', v); break;
            case 'slot': slotCond(cx, file, path, c); break;
            case 'inSet':
                ref(cx, file, p, cx.sets, 'set', v);
                member(cx, file, at(path, 'id'), cx.sets, v, c.id, 'member');
                break;
            case 'record':
                ref(cx, file, p, cx.records, 'record entry', v);
                if (hasOwn(c, 'is')) member(cx, file, at(path, 'is'), cx.records, v, c.is, 'record variant');
                break;
            case 'ending': ref(cx, file, p, cx.endings, 'ending', v); break;
            case 'chance':
                if (!isNum(v) || v < 0 || v > 1) err(cx, file, p, 'must be a number from 0 to 1');
                if (!isId(c.salt)) err(cx, file, at(path, 'salt'), 'invalid id ' + q(c.salt));
                break;
            default: break;
        }
    }

    function optCond(cx, file, path, v) {
        if (v !== undefined) cond(cx, file, path, v);
    }

    // ---- effects and costs -----------------------------------------------------------------

    function amounts(cx, file, path, v, positive) {
        if (!isObj(v) || Object.keys(v).length === 0) {
            err(cx, file, path, (positive ? 'cost' : 'amounts') + ' must be an object of meter amounts');
            return;
        }
        Object.keys(v).forEach((k) => {
            ref(cx, file, at(path, k), cx.meters, 'meter', k);
            if (!isNum(v[k]) || (positive && v[k] <= 0)) {
                err(cx, file, at(path, k), positive ? 'cost must be a number > 0' : 'must be a number');
            }
        });
    }

    function optCost(cx, file, path, v) {
        if (v !== undefined) amounts(cx, file, path, v, true);
    }

    function effect(cx, file, path, e) {
        if (!isObj(e)) { err(cx, file, path, 'effect must be an object'); return; }
        const keys = Object.keys(e);
        const unknown = keys.filter((k) => EFFECTS.indexOf(k) < 0);
        if (unknown.length) { err(cx, file, path, 'unknown effect node (' + unknown.join(', ') + ')'); return; }
        if (keys.length !== 1) { err(cx, file, path, 'an effect needs exactly one node (' + keys.join(', ') + ')'); return; }
        const head = keys[0];
        const v = e[head];
        const p = at(path, head);
        switch (head) {
            case 'set':
            case 'clear': if (!isId(v)) err(cx, file, p, 'invalid id ' + q(v)); break;
            case 'add':
            case 'setMeter': amounts(cx, file, p, v, false); break;
            case 'give':
            case 'take': ref(cx, file, p, cx.items, 'item', v); break;
            case 'move': ref(cx, file, p, cx.places, 'place', v); break;
            case 'learn':
                if (!isObj(v)) { err(cx, file, p, 'must be { set, id }'); break; }
                ref(cx, file, at(p, 'set'), cx.sets, 'set', v.set);
                member(cx, file, at(p, 'id'), cx.sets, v.set, v.id, 'member');
                break;
            case 'slotPut':
            case 'slotRemove':
                if (!isObj(v)) { err(cx, file, p, 'must be { slot, id }'); break; }
                ref(cx, file, at(p, 'slot'), cx.slots, 'slot', v.slot);
                member(cx, file, at(p, 'id'), cx.slots, v.slot, v.id, 'pool item');
                break;
            case 'record':
                if (!isObj(v)) { err(cx, file, p, 'must be { entry, variant }'); break; }
                ref(cx, file, at(p, 'entry'), cx.records, 'record entry', v.entry);
                member(cx, file, at(p, 'variant'), cx.records, v.entry, v.variant, 'record variant');
                break;
            case 'beat': ref(cx, file, p, cx.beats, 'beat', v); break;
            case 'advance': if (v !== 'phase' && v !== 'chapter') err(cx, file, p, 'must be "phase" or "chapter"'); break;
            case 'journal': if (!isId(v)) err(cx, file, p, 'invalid journal suffix ' + q(v)); break;
            case 'cue':
                if (!isObj(v) || CUE_KINDS.indexOf(v.kind) < 0) err(cx, file, at(p, 'kind'), 'must be one of ' + CUE_KINDS.join(', '));
                if (!isObj(v) || !isId(v.id)) err(cx, file, at(p, 'id'), 'invalid id ' + q(isObj(v) ? v.id : v));
                break;
            case 'ending': ref(cx, file, p, cx.endings, 'ending', v); break;
            default: break;
        }
    }

    function effects(cx, file, path, list) {
        if (!Array.isArray(list)) { err(cx, file, path, 'must be an array of effects'); return; }
        list.forEach((e, i) => effect(cx, file, at(path, i), e));
    }

    function optEffects(cx, file, path, v) {
        if (v !== undefined) effects(cx, file, path, v);
    }

    // ---- index -----------------------------------------------------------------------------

    function index(src, errs) {
        const s = src.story;
        const cx = {
            src: src, errs: errs,
            places: keySet(src.places), things: keySet(src.things), people: keySet(src.people),
            trees: keySet(src.dialogue), beats: keySet(src.beats), windows: keySet(src.windows),
            persons: keySet(src.ai.persons), meters: keySet(s.meters), endings: new Set(listOf(s.endings)),
            items: new Set(listOf(s.items)), sets: new Map(), slots: new Map(), records: new Map(),
            chapters: new Set(), phases: new Set(), verbs: new Set(SG.BASE_VERBS),
            rules: new Set(), topics: new Map()
        };
        if (isObj(s.sets)) Object.keys(s.sets).forEach((k) => cx.sets.set(k, new Set(listOf(s.sets[k]))));
        if (isObj(s.slots)) {
            Object.keys(s.slots).forEach((k) => {
                const pool = listOf(isObj(s.slots[k]) ? s.slots[k].pool : null);
                cx.slots.set(k, new Set(pool));
                pool.forEach((id) => cx.items.add(id));
            });
        }
        if (isObj(s.records)) Object.keys(s.records).forEach((k) => cx.records.set(k, new Set(listOf(s.records[k]))));
        listOf(s.chapters).forEach((ch) => {
            if (!isObj(ch)) return;
            cx.chapters.add(ch.id);
            listOf(ch.phases).forEach((p) => cx.phases.add(p));
        });
        if (isObj(s.verbs)) Object.keys(s.verbs).forEach((k) => cx.verbs.add(k));
        src.rules.forEach((r) => { if (isObj(r)) cx.rules.add(r.id); });
        Object.keys(src.dialogue).forEach((k) => {
            const tree = src.dialogue[k];
            cx.topics.set(k, new Set(listOf(isObj(tree) ? tree.topics : null).map((t) => (isObj(t) ? t.id : null))));
        });
        return cx;
    }

    // ---- files -----------------------------------------------------------------------------

    function checkStory(cx) {
        const s = cx.src.story;
        const F = 'story';
        const format = SG.PACK_FORMAT || 1;
        if (s.v !== format) err(cx, F, 'v', 'must be ' + format);
        if (!isId(s.id)) err(cx, F, 'id', 'invalid id ' + q(s.id));
        if (s.sourceLocale !== undefined && (typeof s.sourceLocale !== 'string' || !s.sourceLocale)) {
            err(cx, F, 'sourceLocale', 'must be a locale string');
        }
        if (!isObj(s.start)) {
            err(cx, F, 'start', 'must be an object with place');
        } else {
            ref(cx, F, 'start.place', cx.places, 'place', s.start.place);
            if (s.start.beat !== undefined && s.start.beat !== null) ref(cx, F, 'start.beat', cx.beats, 'beat', s.start.beat);
        }
        eachKey(cx, F, 'meters', s.meters, (p, m) => {
            if (!isObj(m)) { err(cx, F, p, 'must be an object with min, max, start'); return; }
            ['min', 'max', 'start'].forEach((k) => { if (!isNum(m[k])) err(cx, F, at(p, k), 'must be a number'); });
            if (isNum(m.min) && isNum(m.max) && isNum(m.start) && !(m.min <= m.start && m.start <= m.max)) {
                err(cx, F, p, 'needs min <= start <= max');
            }
            if (m.hud !== undefined && HUD.indexOf(m.hud) < 0) err(cx, F, at(p, 'hud'), 'must be one of ' + HUD.join(', '));
        });
        eachKey(cx, F, 'sets', s.sets, (p, list) => idList(cx, F, p, list, true));
        eachKey(cx, F, 'slots', s.slots, (p, sl) => {
            if (!isObj(sl)) { err(cx, F, p, 'must be an object with cap and pool'); return; }
            if (!isInt(sl.cap, 1)) err(cx, F, at(p, 'cap'), 'must be a whole number >= 1');
            idList(cx, F, at(p, 'pool'), sl.pool, true);
        });
        if (s.items !== undefined) idList(cx, F, 'items', s.items, false);
        eachKey(cx, F, 'records', s.records, (p, list) => idList(cx, F, p, list, true));
        eachItem(cx, F, 'chapters', s.chapters, (p, ch) => idList(cx, F, at(p, 'phases'), ch.phases, true));
        eachKey(cx, F, 'verbs', s.verbs, (p, vb, id) => {
            if (SG.BASE_VERBS.indexOf(id) >= 0 || RESERVED_VERBS.indexOf(id) >= 0) err(cx, F, p, 'verb id ' + q(id) + ' is reserved');
            if (!isObj(vb) || TARGETS.indexOf(vb.target) < 0) err(cx, F, at(p, 'target'), 'must be one of ' + TARGETS.join(', '));
        });
        if (s.endings !== undefined) idList(cx, F, 'endings', s.endings, false);
        ['grades', 'music'].forEach((k) => { if (s[k] !== undefined && !isObj(s[k])) err(cx, F, k, 'must be an object'); });
        if (s.synth !== undefined && typeof s.synth !== 'string' && !isObj(s.synth)) err(cx, F, 'synth', 'must be a string or an object');
    }

    function exitMap(cx, path, v, allowNull) {
        eachKey(cx, 'places', path, v, (p, ex) => {
            if (allowNull && ex === null) return;
            if (!isObj(ex)) { err(cx, 'places', p, 'exit must be an object with to'); return; }
            ref(cx, 'places', at(p, 'to'), cx.places, 'place', ex.to);
            optCond(cx, 'places', at(p, 'when'), ex.when);
            optCost(cx, 'places', at(p, 'cost'), ex.cost);
        });
    }

    function presence(cx, path, v, known, kind) {
        if (v === undefined) return;
        if (!Array.isArray(v)) { err(cx, 'places', path, 'must be an array'); return; }
        v.forEach((x, i) => {
            const p = at(path, i);
            if (typeof x === 'string') {
                ref(cx, 'places', p, known, kind, x);
            } else if (isObj(x)) {
                ref(cx, 'places', at(p, 'id'), known, kind, x.id);
                optCond(cx, 'places', at(p, 'when'), x.when);
            } else {
                err(cx, 'places', p, 'must be an id or { id, when }');
            }
        });
    }

    function checkPlaces(cx) {
        const F = 'places';
        eachKey(cx, F, '', cx.src.places, (p, pl) => {
            if (!isObj(pl)) { err(cx, F, p, 'must be an object'); return; }
            optString(cx, F, at(p, 'image'), pl.image);
            optCond(cx, F, at(p, 'open'), pl.open);
            exitMap(cx, at(p, 'exits'), pl.exits, false);
            presence(cx, at(p, 'things'), pl.things, cx.things, 'thing');
            presence(cx, at(p, 'people'), pl.people, cx.people, 'person');
            if (pl.sprites !== undefined && (!Array.isArray(pl.sprites) || pl.sprites.some((s) => !isObj(s)))) {
                err(cx, F, at(p, 'sprites'), 'must be an array of objects');
            }
            strings(cx, F, at(p, 'fx'), pl.fx);
            optString(cx, F, at(p, 'ambience'), pl.ambience);
            eachItem(cx, F, at(p, 'variants'), pl.variants, (vp, v) => {
                optCond(cx, F, at(vp, 'when'), v.when);
                optString(cx, F, at(vp, 'image'), v.image);
                optBool(cx, F, at(vp, 'text'), v.text);
                exitMap(cx, at(vp, 'exits'), v.exits, true);
                presence(cx, at(vp, 'things'), v.things, cx.things, 'thing');
                presence(cx, at(vp, 'people'), v.people, cx.people, 'person');
            });
        });
    }

    function caseOf(cx, file, path, c) {
        if (!isObj(c)) { err(cx, file, path, 'case must be an object'); return; }
        optCond(cx, file, at(path, 'when'), c.when);
        if (c.with !== undefined) ref(cx, file, at(path, 'with'), cx.items, 'item', c.with);
        optCost(cx, file, at(path, 'cost'), c.cost);
        optEffects(cx, file, at(path, 'do'), c.do);
        if (c.say !== undefined && !isId(c.say)) err(cx, file, at(path, 'say'), 'invalid id ' + q(c.say));
    }

    function verbCases(cx, file, path, verbs) {
        eachKey(cx, file, path, verbs, (p, list, verb) => {
            if (!cx.verbs.has(verb)) err(cx, file, p, 'unknown verb ' + q(verb));
            if (!Array.isArray(list)) { err(cx, file, p, 'must be an array of cases'); return; }
            list.forEach((c, i) => caseOf(cx, file, at(p, i), c));
        });
    }

    function checkThings(cx) {
        eachKey(cx, 'things', '', cx.src.things, (p, t) => {
            if (!isObj(t)) { err(cx, 'things', p, 'must be an object'); return; }
            verbCases(cx, 'things', at(p, 'verbs'), t.verbs);
        });
    }

    function checkPeople(cx) {
        const F = 'people';
        eachKey(cx, F, '', cx.src.people, (p, pr) => {
            if (!isObj(pr)) { err(cx, F, p, 'must be an object'); return; }
            optString(cx, F, at(p, 'sheet'), pr.sheet);
            ref(cx, F, at(p, 'dialogue'), cx.trees, 'dialogue tree', pr.dialogue);
            if (pr.ai !== undefined) ref(cx, F, at(p, 'ai'), cx.persons, 'ai person', pr.ai);
            verbCases(cx, F, at(p, 'verbs'), pr.verbs);
        });
    }

    function checkDialogue(cx) {
        const F = 'dialogue';
        eachKey(cx, F, '', cx.src.dialogue, (p, tree) => {
            if (!isObj(tree)) { err(cx, F, p, 'must be an object'); return; }
            if (tree.greet !== undefined) {
                if (!Array.isArray(tree.greet)) {
                    err(cx, F, at(p, 'greet'), 'must be an array');
                } else {
                    tree.greet.forEach((g, i) => {
                        const gp = at(at(p, 'greet'), i);
                        if (!isObj(g)) { err(cx, F, gp, 'must be an object'); return; }
                        optCond(cx, F, at(gp, 'when'), g.when);
                        if (!isId(g.say)) err(cx, F, at(gp, 'say'), 'invalid id ' + q(g.say));
                    });
                }
            }
            eachItem(cx, F, at(p, 'topics'), tree.topics, (tp, t) => {
                optCond(cx, F, at(tp, 'when'), t.when);
                optBool(cx, F, at(tp, 'once'), t.once);
                optCost(cx, F, at(tp, 'cost'), t.cost);
                optInt(cx, F, at(tp, 'lines'), t.lines, 1);
                optEffects(cx, F, at(tp, 'do'), t.do);
            });
        });
    }

    function checkBeats(cx) {
        const F = 'beats';
        eachKey(cx, F, '', cx.src.beats, (p, b) => {
            if (!isObj(b)) { err(cx, F, p, 'must be an object'); return; }
            optInt(cx, F, at(p, 'lines'), b.lines, 0);
            if (b.scene !== undefined) {
                if (!isObj(b.scene)) {
                    err(cx, F, at(p, 'scene'), 'must be an object');
                } else {
                    optString(cx, F, at(p, 'scene.image'), b.scene.image);
                    optString(cx, F, at(p, 'scene.music'), b.scene.music);
                }
            }
            optEffects(cx, F, at(p, 'do'), b.do);
            eachItem(cx, F, at(p, 'choices'), b.choices, (cp, c) => {
                optCond(cx, F, at(cp, 'when'), c.when);
                optCost(cx, F, at(cp, 'cost'), c.cost);
                optEffects(cx, F, at(cp, 'do'), c.do);
            });
        });
    }

    function checkRules(cx) {
        const F = 'rules';
        eachItem(cx, F, '', cx.src.rules, (p, r) => {
            if (r.when === undefined) err(cx, F, at(p, 'when'), 'missing condition');
            else cond(cx, F, at(p, 'when'), r.when);
            if (r.do === undefined) err(cx, F, at(p, 'do'), 'missing effects');
            else effects(cx, F, at(p, 'do'), r.do);
            optBool(cx, F, at(p, 'once'), r.once);
        });
    }

    function checkWindows(cx) {
        const F = 'windows';
        eachKey(cx, F, '', cx.src.windows, (p, w) => {
            if (!isObj(w)) { err(cx, F, p, 'must be an object'); return; }
            if (w.trigger !== undefined && TRIGGERS.indexOf(w.trigger) < 0) err(cx, F, at(p, 'trigger'), 'must be one of ' + TRIGGERS.join(', '));
            refList(cx, F, at(p, 'at'), w.at, cx.places, 'place');
            optCond(cx, F, at(p, 'when'), w.when);
            optInt(cx, F, at(p, 'instances'), w.instances, 1);
            optInt(cx, F, at(p, 'cooldown'), w.cooldown, 0);
            strings(cx, F, at(p, 'reads'), w.reads);
            refList(cx, F, at(p, 'cast'), w.cast, cx.people, 'person');
            strings(cx, F, at(p, 'images'), w.images);
            strings(cx, F, at(p, 'sprites'), w.sprites);
            eachKey(cx, F, at(p, 'bundles'), w.bundles, (bp, list) => effects(cx, F, bp, list));
            optInt(cx, F, at(p, 'maxWords'), w.maxWords, 1);
            const bundles = isObj(w.bundles) ? w.bundles : {};
            if (!Array.isArray(w.fallbacks)) { err(cx, F, at(p, 'fallbacks'), 'must be an array'); return; }
            const need = Math.max(2, isInt(w.instances, 1) ? w.instances : 1);
            if (w.fallbacks.length < need) {
                err(cx, F, at(p, 'fallbacks'), 'needs at least ' + need + ' fallbacks, has ' + w.fallbacks.length);
            }
            eachItem(cx, F, at(p, 'fallbacks'), w.fallbacks, (fp, f) => {
                optCond(cx, F, at(fp, 'when'), f.when);
                optInt(cx, F, at(fp, 'lines'), f.lines, 1);
                eachItem(cx, F, at(fp, 'options'), f.options, (op, o) => {
                    if (o.bundle !== undefined && o.bundle !== null && !hasOwn(bundles, o.bundle)) {
                        err(cx, F, at(op, 'bundle'), 'unknown bundle ' + q(o.bundle));
                    }
                });
            });
        });
    }

    function unlock(cx, path, u) {
        const m = typeof u === 'string' ? /^(beat|flag|topic):(.+)$/.exec(u) : null;
        let ok = !!m;
        if (m && m[1] === 'beat') ok = cx.beats.has(m[2]);
        if (m && m[1] === 'flag') ok = isId(m[2]);
        if (m && m[1] === 'topic') ok = topicKnown(cx, m[2]);
        if (!ok) err(cx, 'ai', path, 'invalid unlockedBy ' + q(u) + ' (beat:<id>, flag:<id> or topic:<tree>.<id> that exists)');
    }

    function facts(cx, path, v) {
        if (v === undefined) return;
        if (!Array.isArray(v)) { err(cx, 'ai', path, 'must be an array'); return; }
        v.forEach((f, i) => {
            const p = at(path, i);
            if (!isObj(f)) { err(cx, 'ai', p, 'must be an object with fact'); return; }
            if (typeof f.fact !== 'string' || !f.fact) err(cx, 'ai', at(p, 'fact'), 'must be a non-empty string');
            if (f.unlockedBy !== undefined) unlock(cx, at(p, 'unlockedBy'), f.unlockedBy);
        });
    }

    function checkAi(cx) {
        const a = cx.src.ai;
        const F = 'ai';
        optString(cx, F, 'tone', a.tone);
        strings(cx, F, 'world', a.world);
        eachKey(cx, F, 'persons', a.persons, (p, pr) => {
            if (!isObj(pr)) { err(cx, F, p, 'must be an object'); return; }
            optString(cx, F, at(p, 'persona'), pr.persona);
            facts(cx, at(p, 'knows'), pr.knows);
            eachKey(cx, F, at(p, 'talkBundles'), pr.talkBundles, (bp, list) => effects(cx, F, bp, list));
            if (pr.topics !== undefined) idList(cx, F, at(p, 'topics'), pr.topics, false);
            eachKey(cx, F, at(p, 'fragments'), pr.fragments, (fp, fr) => {
                if (!isObj(fr)) { err(cx, F, fp, 'must be an object'); return; }
                optString(cx, F, at(fp, 'has'), fr.has);
                optString(cx, F, at(fp, 'lacks'), fr.lacks);
            });
        });
        eachKey(cx, F, 'windows', a.windows, (p, w, id) => {
            ref(cx, F, p, cx.windows, 'window', id);
            if (!isObj(w)) { err(cx, F, p, 'must be an object'); return; }
            optString(cx, F, at(p, 'purpose'), w.purpose);
            optString(cx, F, at(p, 'brief'), w.brief);
        });
        facts(cx, 'secrets', a.secrets);
    }

    function run(files, errs) {
        const src = isObj(files) ? files : {};
        FILES.forEach((name) => {
            const v = src[name];
            const wantArray = name === 'rules';
            if (v === undefined) errs.push(name + '.json: (root): missing file');
            else if (wantArray ? !Array.isArray(v) : !isObj(v)) errs.push(name + '.json: (root): must be ' + (wantArray ? 'an array' : 'an object'));
        });
        if (errs.length) return;
        const cx = index(src, errs);
        checkStory(cx);
        checkPlaces(cx);
        checkThings(cx);
        checkPeople(cx);
        checkDialogue(cx);
        checkBeats(cx);
        checkRules(cx);
        checkWindows(cx);
        checkAi(cx);
    }

    function check(files) {
        const errs = [];
        try {
            run(files, errs);
        } catch (e) {
            errs.push('pack: (root): check failed: ' + (e && e.message ? e.message : String(e)));
        }
        return errs;
    }

    SG.packSchema = { FILES: FILES, CONDITIONS: CONDITIONS, EFFECTS: EFFECTS, check: check };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Run the test and see it pass**

Run: `node scripts/test-aura-saga-schema.mjs`
Expected:
```
PASS valid pack has no errors
PASS exports file and node lists
PASS check never throws on garbage
PASS error: missing file
PASS error: bad id
PASS error: unknown condition node
PASS error: unknown effect node
PASS error: dangling exit
PASS error: unknown meter in a cost
PASS error: too few fallbacks
PASS error: bad unlockedBy
ok 11 checks in <ms> ms
```

- [ ] **Step 5: Run the kit suite so the static scan covers `pack-schema.js`**

Run: `node scripts/test-aura-saga-kit.mjs`
Expected:
```
PASS namespace constants
PASS util.clamp
PASS util.clone is deep
PASS util.isId and isObj
PASS util.asArray
PASS util.deepFreeze
PASS util.stableStringify ignores key order
PASS rng streams repeat per seed and labels
PASS rng int range and pick
PASS modules.json lists the 17 core modules in order
PASS scanCore finds no violation in existing modules
PASS sandbox blocks Math.random and Date.now
ok 12 checks in <ms> ms
```

- [ ] **Step 6: Commit**

```
git add scripts/test-aura-saga-schema.mjs ui/js/desktop/apps/aura-saga/pack-schema.js
git diff --cached --name-only
```
Expected list:
```
scripts/test-aura-saga-schema.mjs
ui/js/desktop/apps/aura-saga/pack-schema.js
```
```
git commit -m "feat(aura-saga): pack schema check with closed condition and effect vocabularies" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/test-aura-saga-schema.mjs ui/js/desktop/apps/aura-saga/pack-schema.js
```

### Task 3: `pack.js`, `rules.js`

**Files:**
- Create: `ui/js/desktop/apps/aura-saga/pack.js`
- Create: `ui/js/desktop/apps/aura-saga/rules.js`
- Test: `scripts/test-aura-saga-rules.mjs`

- [ ] **Step 1: Write the failing test `scripts/test-aura-saga-rules.mjs`**

```js
// AuraSaga rules suite: pack build defaults, every condition node, every effect node and costs.
import assert from 'node:assert/strict';
import { loadCore, check, summary } from './aura-saga-test-kit.mjs';

const NEED = ['core', 'rng', 'pack-schema', 'pack', 'rules'];
const SG = loadCore(NEED);
const j = (v) => JSON.parse(JSON.stringify(v));

function files() {
    return {
        story: {
            v: 1, id: 'fix', start: { place: 'a' },
            meters: { m: { min: 0, max: 6, start: 3 } },
            sets: { words: ['wasser', 'licht'] },
            slots: { bag: { cap: 1, pool: ['brief', 'lampe'] } },
            items: ['key'],
            records: { log: ['wahr', 'falsch'] },
            chapters: [{ id: 'c1', phases: ['p1', 'p2'] }, { id: 'c2', phases: ['p3'] }],
            endings: ['fin', 'other']
        },
        places: {
            a: { exits: { n: { to: 'b' } }, things: ['box'] },
            b: { exits: { s: { to: 'a', cost: { m: 1 } } } }
        },
        things: { box: { verbs: { use: [{ with: 'key', do: [{ set: 'open' }], say: 'opened' }, {}] } } },
        people: { kid: { dialogue: 'kid' } },
        dialogue: { kid: { greet: [{ say: 'hi' }], topics: [{ id: 'ask' }] } },
        beats: { intro: { lines: 1, choices: [{ id: 'yes' }] } },
        rules: [{ id: 'r1', when: { flag: 'never' }, do: [{ set: 'x' }] }],
        windows: { w: { at: ['a'], fallbacks: [{ id: 'f1' }, { id: 'f2', options: [{ id: 'o' }] }] } },
        ai: {}
    };
}

const pack = SG.pack.build(files());

function draft(over = {}) {
    return Object.assign({
        v: 1, story: 'fix', seed: 'seed-1', turns: 0, place: 'a', chapter: 0, phase: 0,
        flags: {}, meters: { m: 3 }, items: [], sets: { words: [] }, slots: { bag: [] }, records: {},
        visited: { a: true }, seen: {}, journal: [], chronicle: [], windows: {}, talk: null, beat: null, queue: [], ending: null
    }, over);
}

function run(effects, d = draft()) {
    const events = [];
    SG.rules.apply(pack, d, effects, events);
    return { d, ev: j(events) };
}

await check('build fills the defaults of 2.11', () => {
    assert.equal(pack.id, 'fix');
    assert.equal(pack.v, 1);
    assert.deepEqual(j(pack.story.verbs), {});
    assert.equal(pack.story.start.beat, null);
    const a = pack.places.a;
    assert.equal(a.open, null);
    assert.deepEqual(j(a.variants), []);
    assert.deepEqual(j(a.people), []);
    assert.deepEqual(j(a.things), [{ id: 'box', when: null }]);
    assert.deepEqual(j(a.exits.n), { to: 'b', when: null, cost: null });
    assert.deepEqual(j(pack.places.b.exits.s), { to: 'a', when: null, cost: { m: 1 } });
    assert.deepEqual(j(pack.things.box.verbs.use[1]), { when: null, with: null, cost: null, do: [], say: 'default' });
    assert.equal(pack.things.box.verbs.use[0].say, 'opened');
    assert.deepEqual(j(pack.people.kid.verbs), {});
    assert.equal(pack.people.kid.ai, null);
    assert.deepEqual(j(pack.dialogue.kid.greet), [{ when: null, say: 'hi' }]);
    assert.deepEqual(j(pack.dialogue.kid.topics[0]), { id: 'ask', when: null, once: false, cost: null, lines: 1, do: [] });
    assert.deepEqual(j(pack.beats.intro), { lines: 1, scene: null, do: [], choices: [{ id: 'yes', when: null, cost: null, do: [] }] });
    assert.equal(pack.rules[0].once, true);
    assert.deepEqual(j(pack.windows.w), {
        at: ['a'], trigger: 'enter', when: null, instances: 1, cooldown: 0, reads: [], cast: [], images: [], sprites: [],
        bundles: {}, maxWords: 140,
        fallbacks: [{ id: 'f1', when: null, lines: 1, options: [] }, { id: 'f2', when: null, lines: 1, options: [{ id: 'o', bundle: null }] }]
    });
});

await check('build freezes and leaves the input alone', () => {
    const input = files();
    const p = SG.pack.build(input);
    assert.ok(Object.isFrozen(p));
    assert.ok(Object.isFrozen(p.story.meters.m));
    assert.ok(Object.isFrozen(p.places.a.things[0]));
    assert.ok(Object.isFrozen(p.windows.w.fallbacks[1].options));
    assert.equal(input.places.a.things[0], 'box');
    assert.equal(Object.isFrozen(input), false);
});

await check('build throws on a schema error', () => {
    const bad = files();
    bad.places.a.exits.n.to = 'zzz';
    assert.throws(() => SG.pack.build(bad), (e) => e.message.includes('places.json: a.exits.n.to: unknown place "zzz"'));
});

await check('textKey', () => {
    assert.equal(SG.pack.textKey(pack, 'place', 'a', 'desc'), 'saga.fix.place.a.desc');
    assert.equal(SG.pack.textKey(pack, 'title'), 'saga.fix.title');
});

const CONDITIONS = [
    ['all', { all: [{ flag: 'f' }, { at: 'a' }] }, draft({ flags: { f: true } }), draft()],
    ['any', { any: [{ flag: 'f' }, { flag: 'g' }] }, draft({ flags: { g: true } }), draft()],
    ['not', { not: { flag: 'f' } }, draft(), draft({ flags: { f: true } })],
    ['flag', { flag: 'f' }, draft({ flags: { f: true } }), draft()],
    ['meter eq', { meter: 'm', eq: 3 }, draft(), draft({ meters: { m: 4 } })],
    ['meter gte', { meter: 'm', gte: 3 }, draft(), draft({ meters: { m: 2 } })],
    ['meter lte', { meter: 'm', lte: 3 }, draft(), draft({ meters: { m: 4 } })],
    ['meter between', { meter: 'm', between: [2, 3] }, draft(), draft({ meters: { m: 1 } })],
    ['has', { has: 'key' }, draft({ items: ['key'] }), draft()],
    ['at', { at: 'b' }, draft({ place: 'b' }), draft()],
    ['visited', { visited: 'b' }, draft({ visited: { a: true, b: true } }), draft()],
    ['seen', { seen: 'beat:intro' }, draft({ seen: { 'beat:intro': true } }), draft()],
    ['chapter', { chapter: 'c2' }, draft({ chapter: 1 }), draft()],
    ['phase', { phase: 'p2' }, draft({ phase: 1 }), draft()],
    ['slot contains', { slot: 'bag', contains: 'brief' }, draft({ slots: { bag: ['brief'] } }), draft()],
    ['slot gte', { slot: 'bag', gte: 1 }, draft({ slots: { bag: ['lampe'] } }), draft()],
    ['slot lte', { slot: 'bag', lte: 0 }, draft(), draft({ slots: { bag: ['lampe'] } })],
    ['inSet', { inSet: 'words', id: 'licht' }, draft({ sets: { words: ['licht'] } }), draft()],
    ['record', { record: 'log' }, draft({ records: { log: 'falsch' } }), draft()],
    ['record is', { record: 'log', is: 'wahr' }, draft({ records: { log: 'wahr' } }), draft({ records: { log: 'falsch' } })],
    ['ending', { ending: 'fin' }, draft(), draft(), { endings: ['fin'] }]
];

for (const [name, cond, yes, no, yesCtx] of CONDITIONS) {
    await check('condition ' + name, () => {
        assert.equal(SG.rules.test(pack, yes, cond, yesCtx), true);
        assert.equal(SG.rules.test(pack, no, cond), false);
    });
}

await check('condition null is true', () => {
    assert.equal(SG.rules.test(pack, draft(), null), true);
    assert.equal(SG.rules.test(pack, draft(), undefined), true);
});

await check('condition chance is seeded', () => {
    const st = draft({ seed: 'seed-1', turns: 4 });
    const expected = SG.rng.fromSeed('seed-1', 'coin', 4).next() < 0.5;
    assert.equal(SG.rules.test(pack, st, { chance: 0.5, salt: 'coin' }), expected);
    assert.equal(SG.rules.test(pack, st, { chance: 0.5, salt: 'coin' }), expected);
    assert.equal(SG.rules.test(pack, st, { chance: 0, salt: 'coin' }), false);
    assert.equal(SG.rules.test(pack, st, { chance: 1, salt: 'coin' }), true);
});

await check('effect set and clear', () => {
    const { d, ev } = run([{ set: 'f' }]);
    assert.equal(d.flags.f, true);
    assert.deepEqual(ev, []);
    run([{ clear: 'f' }], d);
    assert.equal('f' in d.flags, false);
});

await check('effect add clamps and emits meter', () => {
    assert.deepEqual(run([{ add: { m: 2 } }]).ev, [{ t: 'meter', id: 'm', from: 3, to: 5 }]);
    const up = run([{ add: { m: 9 } }]);
    assert.equal(up.d.meters.m, 6);
    assert.deepEqual(up.ev, [{ t: 'meter', id: 'm', from: 3, to: 6 }]);
    assert.equal(run([{ add: { m: -9 } }]).d.meters.m, 0);
});

await check('effect setMeter clamps and skips no-ops', () => {
    const r = run([{ setMeter: { m: 10 } }]);
    assert.equal(r.d.meters.m, 6);
    assert.deepEqual(r.ev, [{ t: 'meter', id: 'm', from: 3, to: 6 }]);
    assert.deepEqual(run([{ setMeter: { m: 3 } }]).ev, []);
});

await check('effect give and take', () => {
    const g = run([{ give: 'key' }]);
    assert.deepEqual(j(g.d.items), ['key']);
    assert.deepEqual(g.ev, [{ t: 'item', op: 'give', id: 'key' }]);
    const t = run([{ take: 'key' }], g.d);
    assert.deepEqual(j(t.d.items), []);
    assert.deepEqual(t.ev, [{ t: 'item', op: 'take', id: 'key' }]);
});

await check('effect move goes through world.enter', () => {
    const SG2 = loadCore(NEED);
    const pack2 = SG2.pack.build(files());
    const calls = [];
    SG2.world = {
        enter(p, d, id, events) {
            calls.push(id);
            d.place = id;
            events.push({ t: 'place', id, variant: null, first: true });
        }
    };
    const d = draft();
    const events = [];
    SG2.rules.apply(pack2, d, [{ move: 'b' }], events);
    assert.deepEqual(calls, ['b']);
    assert.equal(d.place, 'b');
    assert.deepEqual(j(events), [{ t: 'place', id: 'b', variant: null, first: true }]);
});

await check('effect learn', () => {
    const { d, ev } = run([{ learn: { set: 'words', id: 'licht' } }]);
    assert.deepEqual(j(d.sets.words), ['licht']);
    assert.deepEqual(ev, [{ t: 'learn', set: 'words', id: 'licht' }]);
});

await check('effect slotPut and full slot refuse', () => {
    const put = run([{ slotPut: { slot: 'bag', id: 'brief' } }]);
    assert.deepEqual(j(put.d.slots.bag), ['brief']);
    assert.deepEqual(put.ev, [{ t: 'slot', slot: 'bag', op: 'put', id: 'brief' }]);
    const full = run([{ slotPut: { slot: 'bag', id: 'lampe' } }], put.d);
    assert.deepEqual(j(full.d.slots.bag), ['brief']);
    assert.deepEqual(full.ev, [{ t: 'refuse', why: 'full', key: 'saga.ui.refuse.full' }]);
});

await check('effect slotRemove', () => {
    const { d, ev } = run([{ slotRemove: { slot: 'bag', id: 'brief' } }], draft({ slots: { bag: ['brief'] } }));
    assert.deepEqual(j(d.slots.bag), []);
    assert.deepEqual(ev, [{ t: 'slot', slot: 'bag', op: 'remove', id: 'brief' }]);
});

await check('effect record', () => {
    const { d, ev } = run([{ record: { entry: 'log', variant: 'wahr' } }]);
    assert.equal(d.records.log, 'wahr');
    assert.deepEqual(ev, [{ t: 'record', entry: 'log', variant: 'wahr' }]);
});

await check('effect beat queues', () => {
    const { d, ev } = run([{ beat: 'intro' }]);
    assert.deepEqual(j(d.queue), ['intro']);
    assert.deepEqual(ev, []);
});

await check('effect advance wraps phases and stops at the end', () => {
    const d = draft();
    assert.deepEqual(run([{ advance: 'phase' }], d).ev, [{ t: 'phase', chapter: 'c1', phase: 'p2' }]);
    assert.deepEqual([d.chapter, d.phase], [0, 1]);
    assert.deepEqual(run([{ advance: 'phase' }], d).ev, [{ t: 'phase', chapter: 'c2', phase: 'p3' }]);
    assert.deepEqual([d.chapter, d.phase], [1, 0]);
    assert.deepEqual(run([{ advance: 'phase' }], d).ev, []);
    assert.deepEqual([d.chapter, d.phase], [1, 0]);
    const c = run([{ advance: 'chapter' }], draft({ phase: 1 }));
    assert.deepEqual([c.d.chapter, c.d.phase], [1, 0]);
    assert.deepEqual(c.ev, [{ t: 'phase', chapter: 'c2', phase: 'p3' }]);
});

await check('effect journal', () => {
    const { d, ev } = run([{ journal: 'fund' }]);
    assert.deepEqual(j(d.journal), ['saga.fix.journal.fund']);
    assert.deepEqual(ev, [{ t: 'journal', key: 'saga.fix.journal.fund' }]);
});

await check('effect cue', () => {
    assert.deepEqual(run([{ cue: { kind: 'sfx', id: 'glocke' } }]).ev, [{ t: 'cue', kind: 'sfx', id: 'glocke' }]);
});

await check('effect ending only once', () => {
    const { d, ev } = run([{ ending: 'fin' }, { ending: 'other' }]);
    assert.equal(d.ending, 'fin');
    assert.deepEqual(ev, [{ t: 'ending', id: 'fin' }]);
});

await check('cost cannot be paid at the meter minimum', () => {
    assert.equal(SG.rules.canPay(pack, draft({ meters: { m: 0 } }), { m: 1 }), false);
    assert.equal(SG.rules.canPay(pack, draft({ meters: { m: 1 } }), { m: 1 }), true);
    assert.equal(SG.rules.canPay(pack, draft(), null), true);
    const d = draft();
    const events = [];
    SG.rules.pay(pack, d, { m: 2 }, events);
    assert.equal(d.meters.m, 1);
    assert.deepEqual(j(events), [{ t: 'meter', id: 'm', from: 3, to: 1 }]);
});

summary();
```

The `move` check replaces `SG.world` with a spy in its own fresh sandbox. It therefore passes both before and after Task 4 and proves the contract: `move` delegates to `SG.world.enter`.

- [ ] **Step 2: Run the test and see it fail**

Run: `node scripts/test-aura-saga-rules.mjs`
Expected: the run fails with exit code 1 and `Error: aura-saga-test-kit: missing module pack, rules`. Neither file exists yet.

- [ ] **Step 3: Create `ui/js/desktop/apps/aura-saga/pack.js`**

```js
/* AuraSaga pack: build a frozen, normalised story pack and its text keys. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    function orNull(v) { return v === undefined ? null : v; }
    function obj(v) { return SG.util.isObj(v) ? v : {}; }
    function arr(v) { return Array.isArray(v) ? v : []; }
    function int(v, fallback) { return Number.isInteger(v) ? v : fallback; }
    function str(v) { return typeof v === 'string' ? v : ''; }

    function mapObj(o, fn) {
        const src = obj(o);
        const out = {};
        Object.keys(src).forEach((k) => { out[k] = fn(src[k], k); });
        return out;
    }

    function normCase(c) {
        return {
            when: orNull(c.when), with: orNull(c.with), cost: orNull(c.cost), do: arr(c.do),
            say: typeof c.say === 'string' ? c.say : 'default'
        };
    }

    function normVerbs(verbs) {
        return mapObj(verbs, (cases) => arr(cases).map(normCase));
    }

    function normExit(e) {
        return { to: e.to, when: orNull(e.when), cost: orNull(e.cost) };
    }

    function normPresence(list) {
        return arr(list).map((x) => (typeof x === 'string' ? { id: x, when: null } : { id: x.id, when: orNull(x.when) }));
    }

    function normVariant(v) {
        const out = Object.assign({}, v, { when: orNull(v.when), text: v.text === true });
        if (v.exits !== undefined) out.exits = mapObj(v.exits, (e) => (e === null ? null : normExit(e)));
        if (v.things !== undefined) out.things = normPresence(v.things);
        if (v.people !== undefined) out.people = normPresence(v.people);
        return out;
    }

    function normPlace(p) {
        return Object.assign({}, p, {
            image: orNull(p.image), open: orNull(p.open), exits: mapObj(p.exits, normExit),
            things: normPresence(p.things), people: normPresence(p.people), variants: arr(p.variants).map(normVariant)
        });
    }

    function normStory(s) {
        return Object.assign({}, s, {
            start: Object.assign({}, s.start, { beat: orNull(s.start.beat) }),
            meters: obj(s.meters), sets: obj(s.sets), slots: obj(s.slots), items: arr(s.items),
            records: obj(s.records), chapters: arr(s.chapters), verbs: obj(s.verbs), endings: arr(s.endings)
        });
    }

    function normTree(t) {
        return Object.assign({}, t, {
            greet: arr(t.greet).map((g) => ({ when: orNull(g.when), say: g.say })),
            topics: arr(t.topics).map((tp) => ({
                id: tp.id, when: orNull(tp.when), once: tp.once === true, cost: orNull(tp.cost),
                lines: int(tp.lines, 1), do: arr(tp.do)
            }))
        });
    }

    function normBeat(b) {
        return Object.assign({}, b, {
            lines: int(b.lines, 0), scene: orNull(b.scene), do: arr(b.do),
            choices: arr(b.choices).map((c) => ({ id: c.id, when: orNull(c.when), cost: orNull(c.cost), do: arr(c.do) }))
        });
    }

    function normRule(r) {
        return { id: r.id, when: orNull(r.when), do: arr(r.do), once: r.once !== false };
    }

    function normWindow(w) {
        return Object.assign({}, w, {
            trigger: w.trigger || 'enter', at: arr(w.at), when: orNull(w.when), instances: int(w.instances, 1),
            cooldown: int(w.cooldown, 0), reads: arr(w.reads), cast: arr(w.cast), images: arr(w.images),
            sprites: arr(w.sprites), bundles: obj(w.bundles), maxWords: int(w.maxWords, 140),
            fallbacks: arr(w.fallbacks).map((f) => ({
                id: f.id, when: orNull(f.when), lines: int(f.lines, 1),
                options: arr(f.options).map((o) => ({ id: o.id, bundle: orNull(o.bundle) }))
            }))
        });
    }

    function normFact(f) {
        return { fact: f.fact, unlockedBy: orNull(f.unlockedBy) };
    }

    function normAi(a) {
        return Object.assign({}, a, {
            tone: str(a.tone), world: arr(a.world),
            persons: mapObj(a.persons, (p) => Object.assign({}, p, {
                persona: str(p.persona), knows: arr(p.knows).map(normFact), talkBundles: obj(p.talkBundles),
                topics: arr(p.topics), fragments: obj(p.fragments)
            })),
            windows: obj(a.windows), secrets: arr(a.secrets).map(normFact)
        });
    }

    function build(files) {
        const errors = SG.packSchema.check(files);
        if (errors.length) throw new Error(errors.join('\n'));
        const f = SG.util.clone(files);
        const story = normStory(f.story);
        return SG.util.deepFreeze({
            id: story.id,
            v: story.v,
            story: story,
            places: mapObj(f.places, normPlace),
            things: mapObj(f.things, (t) => Object.assign({}, t, { verbs: normVerbs(t.verbs) })),
            people: mapObj(f.people, (p) => Object.assign({}, p, { sheet: orNull(p.sheet), ai: orNull(p.ai), verbs: normVerbs(p.verbs) })),
            dialogue: mapObj(f.dialogue, normTree),
            beats: mapObj(f.beats, normBeat),
            rules: f.rules.map(normRule),
            windows: mapObj(f.windows, normWindow),
            ai: normAi(f.ai)
        });
    }

    function textKey(pack, ...parts) {
        return 'saga.' + pack.id + '.' + parts.join('.');
    }

    SG.pack = { build: build, textKey: textKey };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Create `ui/js/desktop/apps/aura-saga/rules.js`**

```js
/* AuraSaga rules: evaluate conditions, apply effects to a draft and pay costs. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    function has(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function list(v) {
        return Array.isArray(v) ? v : [];
    }

    function chapterOf(pack, state) {
        return pack.story.chapters[state.chapter] || null;
    }

    function meterTest(state, c) {
        const v = has(state.meters, c.meter) ? state.meters[c.meter] : undefined;
        if (typeof v !== 'number') return false;
        if (has(c, 'eq')) return v === c.eq;
        if (has(c, 'gte')) return v >= c.gte;
        if (has(c, 'lte')) return v <= c.lte;
        if (has(c, 'between')) return v >= c.between[0] && v <= c.between[1];
        return false;
    }

    function slotTest(state, c) {
        const s = has(state.slots, c.slot) ? list(state.slots[c.slot]) : [];
        if (has(c, 'contains')) return s.indexOf(c.contains) >= 0;
        if (has(c, 'gte')) return s.length >= c.gte;
        if (has(c, 'lte')) return s.length <= c.lte;
        return false;
    }

    function test(pack, state, cond, ctx) {
        if (cond === undefined || cond === null) return true;
        const c = cond;
        if (has(c, 'all')) return list(c.all).every((x) => test(pack, state, x, ctx));
        if (has(c, 'any')) return list(c.any).some((x) => test(pack, state, x, ctx));
        if (has(c, 'not')) return !test(pack, state, c.not, ctx);
        if (has(c, 'flag')) return has(state.flags, c.flag) && !!state.flags[c.flag];
        if (has(c, 'meter')) return meterTest(state, c);
        if (has(c, 'has')) return list(state.items).indexOf(c.has) >= 0;
        if (has(c, 'at')) return state.place === c.at;
        if (has(c, 'visited')) return has(state.visited, c.visited) && !!state.visited[c.visited];
        if (has(c, 'seen')) return has(state.seen, c.seen) && !!state.seen[c.seen];
        if (has(c, 'chapter')) {
            const ch = chapterOf(pack, state);
            return !!ch && ch.id === c.chapter;
        }
        if (has(c, 'phase')) {
            const ch = chapterOf(pack, state);
            return !!ch && ch.phases[state.phase] === c.phase;
        }
        if (has(c, 'slot')) return slotTest(state, c);
        if (has(c, 'inSet')) return has(state.sets, c.inSet) && list(state.sets[c.inSet]).indexOf(c.id) >= 0;
        if (has(c, 'record')) {
            const r = has(state.records, c.record) ? state.records[c.record] : null;
            if (typeof r !== 'string') return false;
            return has(c, 'is') ? r === c.is : true;
        }
        if (has(c, 'ending')) return !!ctx && Array.isArray(ctx.endings) && ctx.endings.indexOf(c.ending) >= 0;
        if (has(c, 'chance')) return SG.rng.fromSeed(state.seed, c.salt, state.turns).next() < c.chance;
        return false;
    }

    function current(pack, draft, id) {
        const v = draft.meters[id];
        return typeof v === 'number' ? v : pack.story.meters[id].start;
    }

    function setMeter(pack, draft, id, value, events) {
        const def = pack.story.meters[id];
        if (!def) return;
        const from = current(pack, draft, id);
        const to = SG.util.clamp(value, def.min, def.max);
        if (to === from) return;
        draft.meters[id] = to;
        events.push({ t: 'meter', id: id, from: from, to: to });
    }

    function addMeter(pack, draft, id, delta, events) {
        if (!pack.story.meters[id]) return;
        setMeter(pack, draft, id, current(pack, draft, id) + delta, events);
    }

    function slotPut(pack, draft, v, events) {
        const def = pack.story.slots[v.slot];
        if (!def || def.pool.indexOf(v.id) < 0) return;
        if (!Array.isArray(draft.slots[v.slot])) draft.slots[v.slot] = [];
        const slot = draft.slots[v.slot];
        if (slot.indexOf(v.id) >= 0) return;
        if (slot.length >= def.cap) {
            events.push({ t: 'refuse', why: 'full', key: 'saga.ui.refuse.full' });
            return;
        }
        slot.push(v.id);
        events.push({ t: 'slot', slot: v.slot, op: 'put', id: v.id });
    }

    function slotRemove(draft, v, events) {
        const slot = list(draft.slots[v.slot]);
        const i = slot.indexOf(v.id);
        if (i < 0) return;
        slot.splice(i, 1);
        events.push({ t: 'slot', slot: v.slot, op: 'remove', id: v.id });
    }

    function advance(pack, draft, what, events) {
        const chapters = pack.story.chapters;
        let c = draft.chapter;
        let p = draft.phase;
        if (what === 'phase') {
            const ch = chapters[c];
            if (ch && p + 1 < ch.phases.length) p += 1;
            else if (c + 1 < chapters.length) { c += 1; p = 0; }
            else return;
        } else if (what === 'chapter') {
            if (c + 1 < chapters.length) { c += 1; p = 0; }
            else return;
        } else {
            return;
        }
        draft.chapter = c;
        draft.phase = p;
        events.push({ t: 'phase', chapter: chapters[c].id, phase: chapters[c].phases[p] });
    }

    function applyOne(pack, draft, e, events) {
        if (!e || typeof e !== 'object') return;
        const key = Object.keys(e)[0];
        const v = e[key];
        switch (key) {
            case 'set': draft.flags[v] = true; break;
            case 'clear': delete draft.flags[v]; break;
            case 'add': Object.keys(v).forEach((id) => addMeter(pack, draft, id, v[id], events)); break;
            case 'setMeter': Object.keys(v).forEach((id) => setMeter(pack, draft, id, v[id], events)); break;
            case 'give':
                if (draft.items.indexOf(v) < 0) {
                    draft.items.push(v);
                    events.push({ t: 'item', op: 'give', id: v });
                }
                break;
            case 'take': {
                const i = draft.items.indexOf(v);
                if (i >= 0) {
                    draft.items.splice(i, 1);
                    events.push({ t: 'item', op: 'take', id: v });
                }
                break;
            }
            case 'move': SG.world.enter(pack, draft, v, events); break;
            case 'learn': {
                if (!Array.isArray(draft.sets[v.set])) draft.sets[v.set] = [];
                if (draft.sets[v.set].indexOf(v.id) < 0) {
                    draft.sets[v.set].push(v.id);
                    events.push({ t: 'learn', set: v.set, id: v.id });
                }
                break;
            }
            case 'slotPut': slotPut(pack, draft, v, events); break;
            case 'slotRemove': slotRemove(draft, v, events); break;
            case 'record':
                if (draft.records[v.entry] !== v.variant) {
                    draft.records[v.entry] = v.variant;
                    events.push({ t: 'record', entry: v.entry, variant: v.variant });
                }
                break;
            case 'beat': draft.queue.push(v); break;
            case 'advance': advance(pack, draft, v, events); break;
            case 'journal': {
                const jkey = SG.pack.textKey(pack, 'journal', v);
                if (draft.journal.indexOf(jkey) < 0) {
                    draft.journal.push(jkey);
                    events.push({ t: 'journal', key: jkey });
                }
                break;
            }
            case 'cue': events.push({ t: 'cue', kind: v.kind, id: v.id }); break;
            case 'ending':
                if (draft.ending === null || draft.ending === undefined) {
                    draft.ending = v;
                    events.push({ t: 'ending', id: v });
                }
                break;
            default: break;
        }
    }

    function apply(pack, draft, effects, events) {
        const items = list(effects);
        for (let i = 0; i < items.length; i++) applyOne(pack, draft, items[i], events);
        return draft;
    }

    function canPay(pack, state, cost) {
        if (!cost) return true;
        return Object.keys(cost).every((id) => {
            const def = pack.story.meters[id];
            if (!def) return false;
            const cur = has(state.meters, id) && typeof state.meters[id] === 'number' ? state.meters[id] : def.start;
            return cur - cost[id] >= def.min;
        });
    }

    function pay(pack, draft, cost, events) {
        if (!cost) return draft;
        Object.keys(cost).forEach((id) => addMeter(pack, draft, id, -cost[id], events));
        return draft;
    }

    SG.rules = { test: test, apply: apply, canPay: canPay, pay: pay };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 5: Run the test and see it pass**

Run: `node scripts/test-aura-saga-rules.mjs`
Expected:
```
PASS build fills the defaults of 2.11
PASS build freezes and leaves the input alone
PASS build throws on a schema error
PASS textKey
PASS condition all
PASS condition any
PASS condition not
PASS condition flag
PASS condition meter eq
PASS condition meter gte
PASS condition meter lte
PASS condition meter between
PASS condition has
PASS condition at
PASS condition visited
PASS condition seen
PASS condition chapter
PASS condition phase
PASS condition slot contains
PASS condition slot gte
PASS condition slot lte
PASS condition inSet
PASS condition record
PASS condition record is
PASS condition ending
PASS condition null is true
PASS condition chance is seeded
PASS effect set and clear
PASS effect add clamps and emits meter
PASS effect setMeter clamps and skips no-ops
PASS effect give and take
PASS effect move goes through world.enter
PASS effect learn
PASS effect slotPut and full slot refuse
PASS effect slotRemove
PASS effect record
PASS effect beat queues
PASS effect advance wraps phases and stops at the end
PASS effect journal
PASS effect cue
PASS effect ending only once
PASS cost cannot be paid at the meter minimum
ok 42 checks in <ms> ms
```

- [ ] **Step 6: Run the kit suite so the static scan covers `pack.js` and `rules.js`**

Run: `node scripts/test-aura-saga-kit.mjs`
Expected:
```
PASS namespace constants
PASS util.clamp
PASS util.clone is deep
PASS util.isId and isObj
PASS util.asArray
PASS util.deepFreeze
PASS util.stableStringify ignores key order
PASS rng streams repeat per seed and labels
PASS rng int range and pick
PASS modules.json lists the 17 core modules in order
PASS scanCore finds no violation in existing modules
PASS sandbox blocks Math.random and Date.now
ok 12 checks in <ms> ms
```

- [ ] **Step 7: Commit**

```
git add scripts/test-aura-saga-rules.mjs ui/js/desktop/apps/aura-saga/pack.js ui/js/desktop/apps/aura-saga/rules.js
git diff --cached --name-only
```
Expected list:
```
scripts/test-aura-saga-rules.mjs
ui/js/desktop/apps/aura-saga/pack.js
ui/js/desktop/apps/aura-saga/rules.js
```
```
git commit -m "feat(aura-saga): frozen pack build, conditions, effects and costs" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/test-aura-saga-rules.mjs ui/js/desktop/apps/aura-saga/pack.js ui/js/desktop/apps/aura-saga/rules.js
```

### Task 4: `text.js`, `world.js`, `state.js`

**Files:**
- Create: `ui/js/desktop/apps/aura-saga/text.js`
- Create: `ui/js/desktop/apps/aura-saga/world.js`
- Create: `ui/js/desktop/apps/aura-saga/state.js`
- Test: `scripts/test-aura-saga-text.mjs`

- [ ] **Step 1: Write the failing test `scripts/test-aura-saga-text.mjs`**

```js
// AuraSaga text suite: text lookup and markers, word counts, place variants, exits, distances, state helpers.
import assert from 'node:assert/strict';
import { loadCore, check, summary } from './aura-saga-test-kit.mjs';

const SG = loadCore(['core', 'rng', 'pack-schema', 'pack', 'rules', 'text', 'world', 'state']);
const j = (v) => JSON.parse(JSON.stringify(v));

function files() {
    return {
        story: {
            v: 1, id: 'fix', start: { place: 'steg' },
            meters: { tide: { min: 0, max: 3, start: 0 }, watches: { min: 0, max: 6, start: 6 } },
            sets: { words: ['wasser', 'licht'] },
            slots: { tasche: { cap: 2, pool: ['brief', 'lampe'] } },
            items: ['schluessel'],
            records: { fahrt: ['wahr', 'schonend'] },
            chapters: [{ id: 'abend', phases: ['daemmerung', 'nacht'] }],
            endings: ['ende']
        },
        places: {
            steg: {
                image: 'steg',
                exits: { n: { to: 'haus' }, down: { to: 'ufer' } },
                things: ['glocke', { id: 'kiste', when: { not: { flag: 'kiste_weg' } } }],
                people: [{ id: 'kind', when: { phase: 'daemmerung' } }],
                variants: [
                    { id: 'flut', when: { meter: 'tide', gte: 2 }, image: 'steg_flut', text: true,
                        exits: { down: null, boat: { to: 'kahn' } }, things: ['glocke'], people: [] },
                    { id: 'nebel', when: { flag: 'nebel' } }
                ]
            },
            haus: { open: { phase: 'daemmerung' }, exits: { s: { to: 'steg' }, in: { to: 'kammer', when: { has: 'schluessel' } } } },
            kammer: { exits: { out: { to: 'haus' } } },
            ufer: { exits: { up: { to: 'steg' } } },
            kahn: { exits: { out: { to: 'steg' } } },
            insel: {}
        },
        things: { glocke: {}, kiste: {} },
        people: { kind: { dialogue: 'kind' } },
        dialogue: { kind: {} },
        beats: {}, rules: [], windows: {}, ai: {}
    };
}

const pack = SG.pack.build(files());
const de = {
    'saga.fix.title': 'Titel DE',
    'saga.fix.record.fahrt.wahr': 'Wir fuhren bei Nacht.',
    'saga.fix.set.words.licht.gloss': 'Licht',
    'saga.fix.place.haus.name': 'Fährhaus'
};
const en = { 'saga.fix.title': 'Title EN', 'saga.fix.place.steg.name': 'Landing' };
const tables = [en, de];
const fresh = () => SG.state.initial(pack, 'seed-1');
const ctxOf = (st) => ({ pack, state: st, tables });

await check('lookup order across two tables', () => {
    assert.equal(SG.text.lookup(tables, 'saga.fix.title'), 'Title EN');
    assert.equal(SG.text.lookup(tables, 'saga.fix.place.haus.name'), 'Fährhaus');
    assert.equal(SG.text.lookup(tables, 'saga.fix.nope'), null);
    assert.equal(SG.text.lookup(de, 'saga.fix.title'), 'Titel DE');
});

await check('segments meter marker', () => {
    const st = fresh();
    st.meters.tide = 2;
    assert.deepEqual(j(SG.text.segments('Pegel {meter:tide} Fuß', ctxOf(st))), [
        { t: 'text', v: 'Pegel ' }, { t: 'meter', id: 'tide', v: '2' }, { t: 'text', v: ' Fuß' }
    ]);
});

await check('segments record marker', () => {
    const st = fresh();
    assert.deepEqual(j(SG.text.segments('{record:fahrt}', ctxOf(st))), [{ t: 'record', entry: 'fahrt', v: '' }]);
    st.records.fahrt = 'wahr';
    assert.deepEqual(j(SG.text.segments('{record:fahrt}', ctxOf(st))), [{ t: 'record', entry: 'fahrt', v: 'Wir fuhren bei Nacht.' }]);
});

await check('segments name marker', () => {
    assert.deepEqual(j(SG.text.segments('Zum {name:place.haus}.', ctxOf(fresh()))), [
        { t: 'text', v: 'Zum ' }, { t: 'name', kind: 'place', id: 'haus', v: 'Fährhaus' }, { t: 'text', v: '.' }
    ]);
});

await check('segments word known and unknown', () => {
    const st = fresh();
    assert.deepEqual(j(SG.text.segments('Das [[word:words.licht]] brennt', ctxOf(st))), [
        { t: 'text', v: 'Das ' }, { t: 'word', set: 'words', id: 'licht', known: false, v: 'licht' }, { t: 'text', v: ' brennt' }
    ]);
    st.sets.words.push('licht');
    assert.deepEqual(j(SG.text.segments('Das [[word:words.licht]] brennt', ctxOf(st)))[1],
        { t: 'word', set: 'words', id: 'licht', known: true, v: 'Licht' });
});

await check('segments keep unknown markers as text', () => {
    const src = '{foo:bar} und {meter:nix} [[word:words.feuer]]';
    assert.deepEqual(j(SG.text.segments(src, ctxOf(fresh()))), [{ t: 'text', v: src }]);
});

await check('plain joins segments', () => {
    const st = fresh();
    st.meters.tide = 2;
    const src = 'Das [[word:words.licht]] brennt {meter:tide}';
    const open = String.fromCharCode(0x2039);
    const close = String.fromCharCode(0x203a);
    assert.equal(SG.text.plain(SG.text.segments(src, ctxOf(st))), 'Das ' + open + 'licht' + close + ' brennt 2');
    st.sets.words.push('licht');
    assert.equal(SG.text.plain(SG.text.segments(src, ctxOf(st))), 'Das Licht brennt 2');
});

await check('wordCount German and Japanese', () => {
    assert.equal(SG.text.wordCount('Der Fährmann wartet am Steg.'), 5);
    assert.equal(SG.text.wordCount('渡し守は桟橋で待っている'), 6);
    assert.equal(SG.text.wordCount(''), 0);
    assert.equal(SG.text.wordCount('   '), 0);
});

await check('variant selection and exit merge with null removal', () => {
    const st = fresh();
    assert.equal(SG.world.variant(pack, st, 'steg'), null);
    assert.deepEqual(j(SG.world.exits(pack, st, 'steg')), [
        { dir: 'n', to: 'haus', cost: null, open: true }, { dir: 'down', to: 'ufer', cost: null, open: true }
    ]);
    st.meters.tide = 2;
    assert.equal(SG.world.variant(pack, st, 'steg').id, 'flut');
    assert.deepEqual(j(SG.world.exits(pack, st, 'steg')), [
        { dir: 'n', to: 'haus', cost: null, open: true }, { dir: 'boat', to: 'kahn', cost: null, open: true }
    ]);
});

await check('view applies the active variant', () => {
    const st = fresh();
    assert.deepEqual(j(SG.world.view(pack, st)), {
        place: 'steg', variant: null, image: 'steg', descKey: 'saga.fix.place.steg.desc',
        exits: [{ dir: 'n', to: 'haus', cost: null, open: true }, { dir: 'down', to: 'ufer', cost: null, open: true }],
        things: ['glocke', 'kiste'], people: ['kind']
    });
    st.flags.kiste_weg = true;
    assert.deepEqual(j(SG.world.view(pack, st).things), ['glocke']);
    delete st.flags.kiste_weg;
    st.flags.nebel = true;
    const fog = j(SG.world.view(pack, st));
    assert.deepEqual([fog.variant, fog.image, fog.descKey], ['nebel', 'steg', 'saga.fix.place.steg.desc']);
    assert.deepEqual(fog.things, ['glocke', 'kiste']);
    st.meters.tide = 2;
    const flood = j(SG.world.view(pack, st));
    assert.deepEqual([flood.variant, flood.image, flood.descKey], ['flut', 'steg_flut', 'saga.fix.place.steg.variant.flut']);
    assert.deepEqual(flood.things, ['glocke']);
    assert.deepEqual(flood.people, []);
});

await check('isOpen and exit conditions', () => {
    const st = fresh();
    assert.equal(SG.world.isOpen(pack, st, 'haus'), true);
    assert.equal(SG.world.isOpen(pack, st, 'ufer'), true);
    assert.equal(SG.world.isOpen(pack, st, 'nirgends'), false);
    assert.deepEqual(j(SG.world.exits(pack, st, 'haus')).map((e) => e.dir), ['s']);
    st.items.push('schluessel');
    assert.deepEqual(j(SG.world.exits(pack, st, 'haus')), [
        { dir: 's', to: 'steg', cost: null, open: true }, { dir: 'in', to: 'kammer', cost: null, open: true }
    ]);
    st.phase = 1;
    assert.equal(SG.world.isOpen(pack, st, 'haus'), false);
});

await check('distance direct, two steps and unreachable', () => {
    const st = fresh();
    assert.equal(SG.world.distance(pack, st, 'steg', ['steg'], 5), 0);
    assert.equal(SG.world.distance(pack, st, 'steg', ['haus'], 5), 1);
    assert.equal(SG.world.distance(pack, st, 'steg', ['kammer'], 5), Infinity);
    st.items.push('schluessel');
    assert.equal(SG.world.distance(pack, st, 'steg', ['kammer', 'insel'], 5), 2);
    assert.equal(SG.world.distance(pack, st, 'steg', ['kammer'], 1), Infinity);
    assert.equal(SG.world.distance(pack, st, 'steg', ['insel'], 9), Infinity);
});

await check('enter emits place and text, first only once', () => {
    const d = fresh();
    const ev = [];
    SG.world.enter(pack, d, 'steg', ev);
    assert.equal(d.place, 'steg');
    assert.equal(d.visited.steg, true);
    assert.deepEqual(j(ev), [{ t: 'place', id: 'steg', variant: null, first: true }, { t: 'text', key: 'saga.fix.place.steg.desc' }]);
    const ev2 = [];
    d.meters.tide = 2;
    SG.world.enter(pack, d, 'steg', ev2);
    assert.deepEqual(j(ev2), [
        { t: 'place', id: 'steg', variant: 'flut', first: false }, { t: 'text', key: 'saga.fix.place.steg.variant.flut' }
    ]);
});

await check('initial state shape', () => {
    assert.deepEqual(j(SG.state.initial(pack, 'seed-1')), {
        v: 1, story: 'fix', seed: 'seed-1', turns: 0, place: 'steg', chapter: 0, phase: 0,
        flags: {}, meters: { tide: 0, watches: 6 }, items: [], sets: { words: [] }, slots: { tasche: [] }, records: {},
        visited: {}, seen: {}, journal: [], chronicle: [], windows: {}, talk: null, beat: null, queue: [], ending: null
    });
});

await check('normalise repairs a damaged object', () => {
    const raw = {
        v: 1, story: 'other', seed: 'seed-9', turns: -3, place: 'mond', chapter: 4, phase: 'x',
        flags: { ok: true, 'Bad Id': true, off: false }, meters: { tide: 99, watches: 'viel', ghost: 1 },
        items: ['schluessel', 'schluessel', 'stein'], sets: { words: ['licht', 'feuer'], fremd: ['x'] },
        slots: { tasche: ['brief', 'lampe', 'brief', 'gold'] }, records: { fahrt: 'wahr', nix: 'a' },
        visited: { steg: true, mond: true }, seen: { 'beat:nope': true, 'window:x': true },
        journal: ['saga.fix.journal.a', 7], chronicle: Array.from({ length: 15 }, (_, i) => 'f' + i + 'x'.repeat(200)),
        windows: { nope: { played: 1, last: 0 } }, talk: { person: 'kind' }, beat: { id: 'nope' }, queue: ['nope'], ending: 'ende'
    };
    const n = j(SG.state.normalise(pack, raw));
    assert.deepEqual([n.v, n.story, n.seed, n.turns, n.place, n.chapter, n.phase], [1, 'fix', 'seed-9', 0, 'steg', 0, 0]);
    assert.deepEqual(n.flags, { ok: true });
    assert.deepEqual(n.meters, { tide: 3, watches: 6 });
    assert.deepEqual(n.items, ['schluessel']);
    assert.deepEqual(n.sets, { words: ['licht'] });
    assert.deepEqual(n.slots, { tasche: ['brief', 'lampe'] });
    assert.deepEqual(n.records, { fahrt: 'wahr' });
    assert.deepEqual(n.visited, { steg: true });
    assert.deepEqual(n.seen, {});
    assert.deepEqual(n.journal, ['saga.fix.journal.a']);
    assert.equal(n.chronicle.length, 12);
    assert.ok(n.chronicle[0].startsWith('f3'));
    assert.ok(n.chronicle.every((x) => x.length === 140));
    assert.deepEqual(n.windows, {});
    assert.deepEqual(n.talk, { person: 'kind' });
    assert.deepEqual([n.beat, n.queue, n.ending], [null, [], 'ende']);
    assert.deepEqual(j(SG.state.normalise(pack, null)), j(SG.state.initial(pack, '')));
});

await check('digest is sorted and holds ids only', () => {
    const st = fresh();
    st.flags = { zeta: true, alpha: true };
    st.items = ['schluessel'];
    st.sets.words = ['wasser', 'licht'];
    st.slots.tasche = ['lampe', 'brief'];
    st.records = { fahrt: 'wahr' };
    st.seen = { 'window:b': true, 'beat:a': true };
    st.phase = 1;
    st.chronicle = ['zwei', 'eins'];
    assert.deepEqual(j(SG.state.digest(pack, st)), {
        place: 'steg', chapter: 'abend', phase: 'nacht', meters: { tide: 0, watches: 6 },
        flags: ['alpha', 'zeta'], items: ['schluessel'], sets: { words: ['licht', 'wasser'] },
        slots: { tasche: ['brief', 'lampe'] }, records: { fahrt: 'wahr' }, seen: ['beat:a', 'window:b'],
        chronicle: ['zwei', 'eins']
    });
    assert.equal(SG.state.chapterId(pack, st), 'abend');
    assert.equal(SG.state.phaseId(pack, st), 'nacht');
});

summary();
```

- [ ] **Step 2: Run the test and see it fail**

Run: `node scripts/test-aura-saga-text.mjs`
Expected: the run fails with exit code 1 and `Error: aura-saga-test-kit: missing module text, world, state`. None of the three files exists yet.

- [ ] **Step 3: Create `ui/js/desktop/apps/aura-saga/text.js`**

```js
/* AuraSaga text: text lookup across locale tables, inline marker segments and word counts. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MARKER = /\{(meter|record|name):([a-z0-9_.]+)\}|\[\[word:([a-z0-9_]+)\.([a-z0-9_]+)\]\]/;
    const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
    const OPEN = String.fromCharCode(0x2039);
    const CLOSE = String.fromCharCode(0x203a);

    function hasOwn(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function lookup(tables, key) {
        const list = Array.isArray(tables) ? tables : [tables];
        for (let i = 0; i < list.length; i++) {
            const t = list[i];
            if (hasOwn(t, key) && typeof t[key] === 'string') return t[key];
        }
        return null;
    }

    function pushText(out, v) {
        if (!v) return;
        const last = out[out.length - 1];
        if (last && last.t === 'text') last.v += v;
        else out.push({ t: 'text', v: v });
    }

    function wordSeg(pack, state, tables, set, id) {
        const members = hasOwn(pack.story.sets, set) ? pack.story.sets[set] : null;
        if (!members || members.indexOf(id) < 0) return null;
        const learned = hasOwn(state.sets, set) && Array.isArray(state.sets[set]) ? state.sets[set] : [];
        const known = learned.indexOf(id) >= 0;
        const gloss = known ? lookup(tables, SG.pack.textKey(pack, 'set', set, id, 'gloss')) : null;
        return { t: 'word', set: set, id: id, known: known, v: gloss !== null ? gloss : id };
    }

    function markerSeg(m, ctx) {
        const pack = ctx.pack;
        const state = ctx.state || {};
        const tables = ctx.tables || [];
        if (m[3] !== undefined) return wordSeg(pack, state, tables, m[3], m[4]);
        const kind = m[1];
        const arg = m[2];
        if (kind === 'meter') {
            if (!hasOwn(pack.story.meters, arg) || !hasOwn(state.meters, arg) || typeof state.meters[arg] !== 'number') return null;
            return { t: 'meter', id: arg, v: String(state.meters[arg]) };
        }
        if (kind === 'record') {
            if (!hasOwn(pack.story.records, arg)) return null;
            const variant = hasOwn(state.records, arg) ? state.records[arg] : null;
            const wording = typeof variant === 'string' ? lookup(tables, SG.pack.textKey(pack, 'record', arg, variant)) : null;
            return { t: 'record', entry: arg, v: wording === null ? '' : wording };
        }
        const dot = arg.indexOf('.');
        if (dot <= 0 || dot === arg.length - 1) return null;
        const nameKind = arg.slice(0, dot);
        const nameId = arg.slice(dot + 1);
        const name = lookup(tables, SG.pack.textKey(pack, nameKind, nameId, 'name'));
        return { t: 'name', kind: nameKind, id: nameId, v: name !== null ? name : nameId };
    }

    function segments(source, ctx) {
        const text = typeof source === 'string' ? source : '';
        const c = ctx || {};
        const out = [];
        const re = new RegExp(MARKER.source, 'g');
        let last = 0;
        let m = re.exec(text);
        while (m !== null) {
            const seg = c.pack ? markerSeg(m, c) : null;
            if (seg) {
                pushText(out, text.slice(last, m.index));
                out.push(seg);
                last = re.lastIndex;
            }
            m = re.exec(text);
        }
        pushText(out, text.slice(last));
        return out;
    }

    function plain(segs) {
        return (Array.isArray(segs) ? segs : []).map((s) => {
            if (!s) return '';
            if (s.t === 'word' && !s.known) return OPEN + s.v + CLOSE;
            return s.v === undefined || s.v === null ? '' : String(s.v);
        }).join('');
    }

    function wordCount(text) {
        const s = typeof text === 'string' ? text.trim() : '';
        if (!s) return 0;
        let n = 0;
        s.split(/\s+/).forEach((tok) => {
            if (!tok) return;
            n += CJK.test(tok) ? Math.ceil(Array.from(tok).length / 2) : 1;
        });
        return n;
    }

    SG.text = { lookup: lookup, segments: segments, plain: plain, wordCount: wordCount };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Create `ui/js/desktop/apps/aura-saga/world.js`**

```js
/* AuraSaga world: place variants, visible things and people, exits, distances and entering a place. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    function placeOf(pack, id) {
        return typeof id === 'string' && Object.prototype.hasOwnProperty.call(pack.places, id) ? pack.places[id] : null;
    }

    function variant(pack, state, placeId) {
        const place = placeOf(pack, placeId);
        if (!place) return null;
        for (let i = 0; i < place.variants.length; i++) {
            if (SG.rules.test(pack, state, place.variants[i].when)) return place.variants[i];
        }
        return null;
    }

    function isOpen(pack, state, placeId) {
        const place = placeOf(pack, placeId);
        return !!place && SG.rules.test(pack, state, place.open);
    }

    function mergedExits(place, v) {
        const merged = {};
        Object.keys(place.exits).forEach((dir) => { merged[dir] = place.exits[dir]; });
        if (v && v.exits) {
            Object.keys(v.exits).forEach((dir) => {
                if (v.exits[dir] === null) delete merged[dir];
                else merged[dir] = v.exits[dir];
            });
        }
        return merged;
    }

    function exits(pack, state, placeId) {
        const place = placeOf(pack, placeId);
        if (!place) return [];
        const merged = mergedExits(place, variant(pack, state, placeId));
        const out = [];
        Object.keys(merged).forEach((dir) => {
            const ex = merged[dir];
            if (!SG.rules.test(pack, state, ex.when)) return;
            out.push({ dir: dir, to: ex.to, cost: ex.cost, open: isOpen(pack, state, ex.to) });
        });
        return out;
    }

    function visible(pack, state, list) {
        return list.filter((e) => SG.rules.test(pack, state, e.when)).map((e) => e.id);
    }

    function descKey(pack, placeId, v) {
        return v && v.text
            ? SG.pack.textKey(pack, 'place', placeId, 'variant', v.id)
            : SG.pack.textKey(pack, 'place', placeId, 'desc');
    }

    function view(pack, state) {
        const id = state.place;
        const place = placeOf(pack, id);
        if (!place) {
            return { place: id, variant: null, image: null, descKey: descKey(pack, id, null), exits: [], things: [], people: [] };
        }
        const v = variant(pack, state, id);
        return {
            place: id,
            variant: v ? v.id : null,
            image: v && typeof v.image === 'string' ? v.image : place.image,
            descKey: descKey(pack, id, v),
            exits: exits(pack, state, id),
            things: visible(pack, state, v && v.things ? v.things : place.things),
            people: visible(pack, state, v && v.people ? v.people : place.people)
        };
    }

    function distance(pack, state, from, targets, max) {
        const goal = new Set(SG.util.asArray(targets));
        if (goal.has(from)) return 0;
        const limit = typeof max === 'number' ? max : Infinity;
        const seen = new Set([from]);
        let frontier = [from];
        let d = 0;
        while (frontier.length && d < limit) {
            d += 1;
            const next = [];
            for (let i = 0; i < frontier.length; i++) {
                const list = exits(pack, state, frontier[i]);
                for (let k = 0; k < list.length; k++) {
                    const to = list[k].to;
                    if (seen.has(to)) continue;
                    if (goal.has(to)) return d;
                    seen.add(to);
                    next.push(to);
                }
            }
            frontier = next;
        }
        return Infinity;
    }

    function enter(pack, draft, placeId, events) {
        if (!placeOf(pack, placeId)) return;
        const first = !draft.visited[placeId];
        draft.place = placeId;
        draft.visited[placeId] = true;
        const v = variant(pack, draft, placeId);
        events.push({ t: 'place', id: placeId, variant: v ? v.id : null, first: first });
        events.push({ t: 'text', key: descKey(pack, placeId, v) });
    }

    SG.world = { variant: variant, view: view, exits: exits, isOpen: isOpen, distance: distance, enter: enter };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 5: Create `ui/js/desktop/apps/aura-saga/state.js`**

```js
/* AuraSaga state: initial state, normalisation of loaded state and the AI digest. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const CHRONICLE_MAX = 12;
    const CHRONICLE_CHARS = 140;

    function hasOwn(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function list(v) {
        return Array.isArray(v) ? v : [];
    }

    function isCount(v) {
        return Number.isInteger(v) && v >= 0;
    }

    function uniq(arr) {
        const out = [];
        arr.forEach((x) => { if (out.indexOf(x) < 0) out.push(x); });
        return out;
    }

    function initial(pack, seed) {
        const s = pack.story;
        const meters = {};
        Object.keys(s.meters).forEach((id) => { meters[id] = s.meters[id].start; });
        const sets = {};
        Object.keys(s.sets).forEach((id) => { sets[id] = []; });
        const slots = {};
        Object.keys(s.slots).forEach((id) => { slots[id] = []; });
        return {
            v: SG.VERSION, story: pack.id,
            seed: typeof seed === 'string' ? seed : String(seed === undefined || seed === null ? '' : seed),
            turns: 0, place: s.start.place, chapter: 0, phase: 0,
            flags: {}, meters: meters, items: [], sets: sets, slots: slots, records: {},
            visited: {}, seen: {}, journal: [], chronicle: [], windows: {},
            talk: null, beat: null, queue: [], ending: null
        };
    }

    function split2(id) {
        const i = id.indexOf('.');
        return i > 0 ? [id.slice(0, i), id.slice(i + 1)] : [null, null];
    }

    function seenOk(pack, key) {
        const m = /^(beat|topic|window|rule|fallback):([a-z0-9_.]+)$/.exec(key);
        if (!m) return false;
        const id = m[2];
        if (m[1] === 'beat') return hasOwn(pack.beats, id);
        if (m[1] === 'window') return hasOwn(pack.windows, id);
        if (m[1] === 'rule') return pack.rules.some((r) => r.id === id);
        const parts = split2(id);
        if (m[1] === 'topic') {
            return hasOwn(pack.dialogue, parts[0]) && pack.dialogue[parts[0]].topics.some((t) => t.id === parts[1]);
        }
        return hasOwn(pack.windows, parts[0]) && pack.windows[parts[0]].fallbacks.some((f) => f.id === parts[1]);
    }

    function itemIds(story) {
        const ids = story.items.slice();
        Object.keys(story.slots).forEach((k) => {
            story.slots[k].pool.forEach((id) => { if (ids.indexOf(id) < 0) ids.push(id); });
        });
        return ids;
    }

    function normalise(pack, raw) {
        const isObj = SG.util.isObj;
        const r = isObj(raw) ? raw : {};
        const s = pack.story;
        const out = initial(pack, typeof r.seed === 'string' ? r.seed : '');
        if (isCount(r.turns)) out.turns = r.turns;
        if (typeof r.place === 'string' && hasOwn(pack.places, r.place)) out.place = r.place;
        if (Number.isInteger(r.chapter) && r.chapter >= 0 && r.chapter < s.chapters.length) {
            out.chapter = r.chapter;
            if (Number.isInteger(r.phase) && r.phase >= 0 && r.phase < s.chapters[r.chapter].phases.length) out.phase = r.phase;
        }
        if (isObj(r.flags)) {
            Object.keys(r.flags).forEach((k) => { if (SG.util.isId(k) && r.flags[k] === true) out.flags[k] = true; });
        }
        if (isObj(r.meters)) {
            Object.keys(s.meters).forEach((id) => {
                const v = r.meters[id];
                const def = s.meters[id];
                if (typeof v === 'number' && Number.isFinite(v)) out.meters[id] = SG.util.clamp(v, def.min, def.max);
            });
        }
        const items = itemIds(s);
        out.items = uniq(list(r.items).filter((id) => items.indexOf(id) >= 0));
        if (isObj(r.sets)) {
            Object.keys(s.sets).forEach((id) => {
                out.sets[id] = uniq(list(r.sets[id]).filter((m) => s.sets[id].indexOf(m) >= 0));
            });
        }
        if (isObj(r.slots)) {
            Object.keys(s.slots).forEach((id) => {
                const def = s.slots[id];
                out.slots[id] = uniq(list(r.slots[id]).filter((x) => def.pool.indexOf(x) >= 0)).slice(0, def.cap);
            });
        }
        if (isObj(r.records)) {
            Object.keys(r.records).forEach((e) => {
                if (hasOwn(s.records, e) && s.records[e].indexOf(r.records[e]) >= 0) out.records[e] = r.records[e];
            });
        }
        if (isObj(r.visited)) {
            Object.keys(r.visited).forEach((p) => { if (hasOwn(pack.places, p) && r.visited[p]) out.visited[p] = true; });
        }
        if (isObj(r.seen)) {
            Object.keys(r.seen).forEach((k) => { if (r.seen[k] && seenOk(pack, k)) out.seen[k] = true; });
        }
        out.journal = list(r.journal).filter((x) => typeof x === 'string');
        out.chronicle = list(r.chronicle).filter((x) => typeof x === 'string')
            .map((x) => x.slice(0, CHRONICLE_CHARS)).slice(-CHRONICLE_MAX);
        if (isObj(r.windows)) {
            Object.keys(r.windows).forEach((id) => {
                const w = r.windows[id];
                if (hasOwn(pack.windows, id) && isObj(w) && isCount(w.played)) {
                    out.windows[id] = { played: w.played, last: Number.isInteger(w.last) ? w.last : 0 };
                }
            });
        }
        if (isObj(r.talk) && typeof r.talk.person === 'string' && hasOwn(pack.people, r.talk.person)) {
            out.talk = { person: r.talk.person };
        }
        if (isObj(r.beat) && typeof r.beat.id === 'string' && hasOwn(pack.beats, r.beat.id)) out.beat = { id: r.beat.id };
        out.queue = list(r.queue).filter((id) => typeof id === 'string' && hasOwn(pack.beats, id));
        if (typeof r.ending === 'string' && s.endings.indexOf(r.ending) >= 0) out.ending = r.ending;
        return out;
    }

    function chapterId(pack, state) {
        const ch = pack.story.chapters[state.chapter];
        return ch ? ch.id : null;
    }

    function phaseId(pack, state) {
        const ch = pack.story.chapters[state.chapter];
        return ch && typeof ch.phases[state.phase] === 'string' ? ch.phases[state.phase] : null;
    }

    function digest(pack, state) {
        const keys = (o) => Object.keys(o && typeof o === 'object' ? o : {}).sort();
        const meters = {};
        keys(state.meters).forEach((k) => { meters[k] = state.meters[k]; });
        const sets = {};
        keys(state.sets).forEach((k) => { sets[k] = list(state.sets[k]).slice().sort(); });
        const slots = {};
        keys(state.slots).forEach((k) => { slots[k] = list(state.slots[k]).slice().sort(); });
        const records = {};
        keys(state.records).forEach((k) => { records[k] = state.records[k]; });
        return {
            place: state.place,
            chapter: chapterId(pack, state),
            phase: phaseId(pack, state),
            meters: meters,
            flags: keys(state.flags).filter((k) => state.flags[k]),
            items: list(state.items).slice().sort(),
            sets: sets,
            slots: slots,
            records: records,
            seen: keys(state.seen).filter((k) => state.seen[k]),
            chronicle: list(state.chronicle).slice()
        };
    }

    SG.state = { initial: initial, normalise: normalise, digest: digest, chapterId: chapterId, phaseId: phaseId };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 6: Run the test and see it pass**

Run: `node scripts/test-aura-saga-text.mjs`
Expected:
```
PASS lookup order across two tables
PASS segments meter marker
PASS segments record marker
PASS segments name marker
PASS segments word known and unknown
PASS segments keep unknown markers as text
PASS plain joins segments
PASS wordCount German and Japanese
PASS variant selection and exit merge with null removal
PASS view applies the active variant
PASS isOpen and exit conditions
PASS distance direct, two steps and unreachable
PASS enter emits place and text, first only once
PASS initial state shape
PASS normalise repairs a damaged object
PASS digest is sorted and holds ids only
ok 16 checks in <ms> ms
```

- [ ] **Step 7: Run the rules and kit suites (`move` now meets the real `world.js`; the scan covers the new modules)**

Run: `node scripts/test-aura-saga-rules.mjs`
Expected: the same 42 `PASS` lines as in Task 3 Step 5, in the same order, then `ok 42 checks in <ms> ms`.

Run: `node scripts/test-aura-saga-kit.mjs`
Expected:
```
PASS namespace constants
PASS util.clamp
PASS util.clone is deep
PASS util.isId and isObj
PASS util.asArray
PASS util.deepFreeze
PASS util.stableStringify ignores key order
PASS rng streams repeat per seed and labels
PASS rng int range and pick
PASS modules.json lists the 17 core modules in order
PASS scanCore finds no violation in existing modules
PASS sandbox blocks Math.random and Date.now
ok 12 checks in <ms> ms
```

- [ ] **Step 8: Commit**

```
git add scripts/test-aura-saga-text.mjs ui/js/desktop/apps/aura-saga/text.js ui/js/desktop/apps/aura-saga/world.js ui/js/desktop/apps/aura-saga/state.js
git diff --cached --name-only
```
Expected list:
```
scripts/test-aura-saga-text.mjs
ui/js/desktop/apps/aura-saga/state.js
ui/js/desktop/apps/aura-saga/text.js
ui/js/desktop/apps/aura-saga/world.js
```
```
git commit -m "feat(aura-saga): text markers, world view and exits, state helpers" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/test-aura-saga-text.mjs ui/js/desktop/apps/aura-saga/text.js ui/js/desktop/apps/aura-saga/world.js ui/js/desktop/apps/aura-saga/state.js
```

### Task 5: `save-core.js`

**Files:**
- Create: `ui/js/desktop/apps/aura-saga/save-core.js`
- Test: `scripts/test-aura-saga-save.mjs`

- [ ] **Step 1: Write the failing test `scripts/test-aura-saga-save.mjs`**

```js
// AuraSaga save suite: envelope round trip, rejections, migrations, normalisation and decode limits.
import assert from 'node:assert/strict';
import { loadCore, check, summary } from './aura-saga-test-kit.mjs';

const SG = loadCore(['core', 'rng', 'pack-schema', 'pack', 'rules', 'text', 'world', 'state', 'save-core']);
const j = (v) => JSON.parse(JSON.stringify(v));

function files() {
    return {
        story: { v: 1, id: 'fix', start: { place: 'a' }, meters: { m: { min: 0, max: 6, start: 3 } }, items: ['key'] },
        places: { a: { exits: { n: { to: 'b' } } }, b: {} },
        things: {}, people: {}, dialogue: {}, beats: {}, rules: [], windows: {}, ai: {}
    };
}

const pack = SG.pack.build(files());

function sample() {
    const st = SG.state.initial(pack, 'seed-1');
    st.turns = 4;
    st.flags.door = true;
    st.meters.m = 5;
    st.items.push('key');
    st.visited.a = true;
    st.chronicle.push('Der Fährmann nickte.');
    return st;
}

const META = { at: '2026-12-04T10:00:00Z', title: 'Am Steg', log: ['saga.fix.place.a.desc'] };

await check('round trip keeps state and log', () => {
    const st = sample();
    const env = SG.saveCore.wrap(pack, st, META);
    assert.deepEqual(j({ format: env.format, v: env.v, story: env.story, packV: env.packV, at: env.at, title: env.title }),
        { format: 'aura-saga-save', v: 1, story: 'fix', packV: 1, at: '2026-12-04T10:00:00Z', title: 'Am Steg' });
    const text = SG.saveCore.encode(env);
    assert.equal(typeof text, 'string');
    const back = SG.saveCore.unwrap(pack, SG.saveCore.decode(text));
    assert.equal(back.ok, true);
    assert.equal(back.error, null);
    assert.deepEqual(j(back.state), j(st));
    assert.deepEqual(j(back.log), ['saga.fix.place.a.desc']);
});

await check('unwrap rejects a wrong format', () => {
    const env = j(SG.saveCore.wrap(pack, sample(), META));
    const res = SG.saveCore.unwrap(pack, Object.assign(env, { format: 'other-save' }));
    assert.deepEqual([res.ok, res.error, res.state], [false, 'format', null]);
    assert.equal(SG.saveCore.unwrap(pack, null).error, 'format');
});

await check('unwrap rejects a wrong story', () => {
    const env = j(SG.saveCore.wrap(pack, sample(), META));
    const res = SG.saveCore.unwrap(pack, Object.assign(env, { story: 'other' }));
    assert.deepEqual([res.ok, res.error], [false, 'story']);
});

await check('unwrap rejects a newer version', () => {
    const env = j(SG.saveCore.wrap(pack, sample(), META));
    const res = SG.saveCore.unwrap(pack, Object.assign(env, { v: SG.VERSION + 1 }));
    assert.deepEqual([res.ok, res.error], [false, 'version']);
});

await check('a registered migration upgrades an older envelope', () => {
    const old = j(SG.saveCore.wrap(pack, sample(), META));
    old.v = 0;
    old.state.meters = {};
    old.state.energy = 2;
    SG.saveCore.MIGRATIONS[0] = (env) => {
        env.state.meters = { m: env.state.energy };
        delete env.state.energy;
        return env;
    };
    const res = SG.saveCore.unwrap(pack, old);
    delete SG.saveCore.MIGRATIONS[0];
    assert.equal(res.ok, true);
    assert.equal(res.state.meters.m, 2);
    assert.equal('energy' in res.state, false);
    const missing = SG.saveCore.unwrap(pack, old);
    assert.deepEqual([missing.ok, missing.error], [false, 'version']);
});

await check('normalise clamps a tampered meter', () => {
    const env = j(SG.saveCore.wrap(pack, sample(), META));
    env.state.meters.m = 99;
    const res = SG.saveCore.unwrap(pack, env);
    assert.equal(res.ok, true);
    assert.equal(res.state.meters.m, 6);
});

await check('decode limits', () => {
    assert.equal(SG.saveCore.FORMAT, 'aura-saga-save');
    assert.equal(SG.saveCore.MAX_BYTES, 400000);
    assert.equal(SG.saveCore.decode(42), null);
    assert.equal(SG.saveCore.decode('{"a":'), null);
    assert.equal(SG.saveCore.decode('x'.repeat(400001)), null);
    assert.deepEqual(j(SG.saveCore.decode('{"a":1}')), { a: 1 });
});

summary();
```

- [ ] **Step 2: Run the test and see it fail**

Run: `node scripts/test-aura-saga-save.mjs`
Expected: the run fails with exit code 1 and `Error: aura-saga-test-kit: missing module save-core`. `save-core.js` does not exist yet.

- [ ] **Step 3: Create `ui/js/desktop/apps/aura-saga/save-core.js`**

```js
/* AuraSaga save-core: versioned save envelope, migrations, encode and decode. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const FORMAT = 'aura-saga-save';
    const MAX_BYTES = 400000;
    // MIGRATIONS[n] takes an envelope of save version n and returns it upgraded to version n + 1.
    const MIGRATIONS = {};

    function fail(error) {
        return { ok: false, state: null, log: [], error: error };
    }

    function wrap(pack, state, meta) {
        const m = meta && typeof meta === 'object' ? meta : {};
        const at = typeof m.at === 'string' || (typeof m.at === 'number' && Number.isFinite(m.at)) ? m.at : null;
        return {
            format: FORMAT,
            v: SG.VERSION,
            story: pack.id,
            packV: pack.v,
            at: at,
            title: typeof m.title === 'string' ? m.title : '',
            state: SG.util.clone(state),
            log: Array.isArray(m.log) ? SG.util.clone(m.log) : []
        };
    }

    function unwrap(pack, envelope) {
        let env;
        try {
            env = SG.util.clone(envelope);
        } catch (e) {
            return fail('format');
        }
        if (!SG.util.isObj(env) || env.format !== FORMAT) return fail('format');
        if (env.story !== pack.id) return fail('story');
        if (!Number.isInteger(env.v) || env.v < 0 || env.v > SG.VERSION) return fail('version');
        while (env.v < SG.VERSION) {
            const from = env.v;
            const step = Object.prototype.hasOwnProperty.call(MIGRATIONS, from) ? MIGRATIONS[from] : null;
            if (typeof step !== 'function') return fail('version');
            let next;
            try {
                next = step(env);
            } catch (e) {
                return fail('version');
            }
            if (!SG.util.isObj(next)) return fail('version');
            env = next;
            env.v = from + 1;
        }
        if (!SG.util.isObj(env.state)) return fail('state');
        return {
            ok: true,
            state: SG.state.normalise(pack, env.state),
            log: Array.isArray(env.log) ? env.log : [],
            error: null
        };
    }

    function encode(envelope) {
        return JSON.stringify(envelope);
    }

    function decode(text) {
        if (typeof text !== 'string' || text.length > MAX_BYTES) return null;
        try {
            return JSON.parse(text);
        } catch (e) {
            return null;
        }
    }

    SG.saveCore = {
        FORMAT: FORMAT, MAX_BYTES: MAX_BYTES, MIGRATIONS: MIGRATIONS,
        wrap: wrap, unwrap: unwrap, encode: encode, decode: decode
    };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Run the test and see it pass**

Run: `node scripts/test-aura-saga-save.mjs`
Expected:
```
PASS round trip keeps state and log
PASS unwrap rejects a wrong format
PASS unwrap rejects a wrong story
PASS unwrap rejects a newer version
PASS a registered migration upgrades an older envelope
PASS normalise clamps a tampered meter
PASS decode limits
ok 7 checks in <ms> ms
```

- [ ] **Step 5: Run the kit suite so the static scan covers `save-core.js`**

Run: `node scripts/test-aura-saga-kit.mjs`
Expected:
```
PASS namespace constants
PASS util.clamp
PASS util.clone is deep
PASS util.isId and isObj
PASS util.asArray
PASS util.deepFreeze
PASS util.stableStringify ignores key order
PASS rng streams repeat per seed and labels
PASS rng int range and pick
PASS modules.json lists the 17 core modules in order
PASS scanCore finds no violation in existing modules
PASS sandbox blocks Math.random and Date.now
ok 12 checks in <ms> ms
```

- [ ] **Step 6: Commit**

```
git add scripts/test-aura-saga-save.mjs ui/js/desktop/apps/aura-saga/save-core.js
git diff --cached --name-only
```
Expected list:
```
scripts/test-aura-saga-save.mjs
ui/js/desktop/apps/aura-saga/save-core.js
```
```
git commit -m "feat(aura-saga): versioned save envelope with migrations" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/test-aura-saga-save.mjs ui/js/desktop/apps/aura-saga/save-core.js
```


---

## Part B — Dialogue, commands, triggers, engine (Tasks 6–7)

### Task 6: Dialogue topics and the command list

**Files:**
- Create: `ui/js/desktop/apps/aura-saga/dialogue.js`
- Create: `ui/js/desktop/apps/aura-saga/commands.js`
- Test: `scripts/test-aura-saga-commands.mjs`

- [ ] **Step 1: Write the failing test `scripts/test-aura-saga-commands.mjs`**

```js
// AuraSaga commands suite: dialogue greetings and topics, the command list in contract order and the parser names.
import assert from 'node:assert/strict';
import { loadCore, check, summary, scanCore } from './aura-saga-test-kit.mjs';

const SG = loadCore(['core', 'rng', 'pack-schema', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands']);

const plain = (v) => JSON.parse(JSON.stringify(v));
const ids = (list) => plain(list).map((c) => c.id);

const FILES = {
    story: {
        v: 1, id: 'cmdfx', sourceLocale: 'de',
        start: { place: 'hof' },
        meters: { kraft: { min: 0, max: 3, start: 1, hud: 'counter' } },
        sets: {},
        slots: { beutel: { cap: 1, pool: ['stein', 'feder'] } },
        items: ['schluessel'],
        records: {},
        chapters: [{ id: 'tag', phases: ['morgen'] }],
        verbs: { pfeifen: { target: 'none' } },
        endings: ['fertig']
    },
    places: {
        hof: {
            image: 'hof',
            exits: { tor: { to: 'scheune', cost: { kraft: 2 } }, n: { to: 'scheune' } },
            things: ['kiste'],
            people: ['magd']
        },
        scheune: { image: 'scheune', open: { not: { flag: 'zu' } }, exits: { s: { to: 'hof' } }, things: [], people: [] }
    },
    things: {
        kiste: {
            verbs: {
                look: [{ say: 'default' }],
                take: [{ when: { not: { has: 'schluessel' } }, do: [{ give: 'schluessel' }] }],
                use: [{ with: 'schluessel', do: [{ set: 'offen' }], say: 'auf' }]
            }
        },
        pfeifen: { verbs: { pfeifen: [{ when: { not: { flag: 'still' } }, cost: { kraft: 1 } }] } }
    },
    people: { magd: { dialogue: 'magd' } },
    dialogue: {
        magd: {
            greet: [{ when: { seen: 'topic:magd.weg' }, say: 'wieder' }, { say: 'erst' }],
            topics: [
                { id: 'weg', lines: 2 },
                { id: 'geheimnis', once: true, do: [{ set: 'weiss' }] },
                { id: 'lohn', when: { flag: 'weiss' }, cost: { kraft: 2 } }
            ]
        }
    },
    beats: {
        frage: {
            lines: 1,
            choices: [
                { id: 'ja', do: [{ set: 'ja' }] },
                { id: 'nein', when: { flag: 'zu' }, do: [] },
                { id: 'teuer', cost: { kraft: 2 }, do: [] }
            ]
        }
    },
    rules: [],
    windows: {},
    ai: { tone: 'ruhig', world: ['Ein Hof am Morgen.'], persons: {}, windows: {}, secrets: [] }
};

const pack = SG.pack.build(FILES);
const start = plain(SG.state.initial(pack, 'seed-1'));
const list = (state) => SG.commands.list(pack, state);
const cmd = (state, id) => plain(SG.commands.find(list(state), id));

await check('the start list holds every command in contract order', () => {
    const l = list(start);
    assert.deepEqual(ids(l), ['go:n', 'go:tor', 'look', 'look:kiste', 'take:kiste', 'talk:magd', 'look:magd', 'pfeifen']);
    assert.deepEqual(cmd(start, 'go:n'), { id: 'go:n', verb: 'go', dir: 'n', to: 'scheune', cost: null, enabled: true });
    assert.deepEqual(cmd(start, 'look:kiste'), { id: 'look:kiste', verb: 'look', target: 'kiste', kind: 'thing', cost: null, enabled: true });
    assert.deepEqual(cmd(start, 'take:kiste'), { id: 'take:kiste', verb: 'take', target: 'kiste', kind: 'thing', cost: null, enabled: true });
    assert.deepEqual(cmd(start, 'pfeifen'), { id: 'pfeifen', verb: 'pfeifen', cost: { kraft: 1 }, enabled: true });
    assert.equal(SG.commands.find(l, 'use:kiste'), null);
    assert.equal(SG.commands.find(l, 'look:pfeifen'), null);
    const quiet = plain(start);
    quiet.flags.still = true;
    assert.equal(cmd(quiet, 'pfeifen'), null);
});

await check('a closed target and an unpayable cost disable the command', () => {
    assert.deepEqual(cmd(start, 'go:tor'), { id: 'go:tor', verb: 'go', dir: 'tor', to: 'scheune', cost: { kraft: 2 }, enabled: false });
    const rich = plain(start);
    rich.meters.kraft = 2;
    assert.equal(cmd(rich, 'go:tor').enabled, true);
    const closed = plain(start);
    closed.flags.zu = true;
    assert.equal(cmd(closed, 'go:n').enabled, false);
    assert.equal(cmd(closed, 'go:tor').enabled, false);
    const tired = plain(start);
    tired.meters.kraft = 0;
    assert.equal(cmd(tired, 'pfeifen').enabled, false);
});

await check('a with command appears only while the item is carried', () => {
    const carried = plain(start);
    carried.items = ['schluessel'];
    carried.flags.found_stein = true;
    assert.deepEqual(ids(list(carried)), ['go:n', 'go:tor', 'look', 'look:kiste', 'talk:magd', 'look:magd',
        'look:schluessel', 'use:kiste>schluessel', 'pfeifen', 'slot:beutel+stein']);
    assert.deepEqual(cmd(carried, 'use:kiste>schluessel'),
        { id: 'use:kiste>schluessel', verb: 'use', target: 'kiste', kind: 'thing', with: 'schluessel', cost: null, enabled: true });
    assert.deepEqual(cmd(carried, 'look:schluessel'),
        { id: 'look:schluessel', verb: 'look', target: 'schluessel', kind: 'item', cost: null, enabled: true });
    assert.deepEqual(cmd(carried, 'slot:beutel+stein'),
        { id: 'slot:beutel+stein', verb: 'slot', slot: 'beutel', item: 'stein', op: 'put', cost: null, enabled: true });
});

await check('talk mode lists only topics and leave', () => {
    const talking = plain(start);
    talking.talk = { person: 'magd' };
    assert.deepEqual(ids(list(talking)), ['topic:weg', 'topic:geheimnis', 'leave']);
    assert.deepEqual(cmd(talking, 'topic:weg'), { id: 'topic:weg', verb: 'topic', topic: 'weg', cost: null, enabled: true });
});

await check('a pending beat lists only its offered choices', () => {
    const waiting = plain(start);
    waiting.beat = { id: 'frage' };
    assert.deepEqual(plain(list(waiting)), [
        { id: 'choose:ja', verb: 'choose', choice: 'ja', cost: null, enabled: true },
        { id: 'choose:teuer', verb: 'choose', choice: 'teuer', cost: { kraft: 2 }, enabled: false }
    ]);
});

await check('an ending empties the list', () => {
    const ended = plain(start);
    ended.ending = 'fertig';
    assert.deepEqual(ids(list(ended)), []);
});

await check('names cover things, standard and custom exits and story verbs', () => {
    const table = {
        'saga.cmdfx.place.scheune.name': 'Scheune',
        'saga.cmdfx.exit.tor.name': 'Tor',
        'saga.cmdfx.exit.tor.alias': 'Pforte',
        'saga.cmdfx.thing.kiste.name': 'Kiste',
        'saga.cmdfx.thing.kiste.alias': 'Truhe| Kasten |',
        'saga.cmdfx.person.magd.name': 'Magd',
        'saga.cmdfx.verb.pfeifen.name': 'pfeifen',
        'saga.cmdfx.verb.pfeifen.alias': 'pfeif|floeten'
    };
    assert.deepEqual(plain(SG.commands.names(pack, start, [{}, table])), [
        { kind: 'exit', id: 'n', names: ['Scheune'] },
        { kind: 'exit', id: 'tor', names: ['Tor', 'Pforte'] },
        { kind: 'thing', id: 'kiste', names: ['Kiste', 'Truhe', 'Kasten'] },
        { kind: 'person', id: 'magd', names: ['Magd'] },
        { kind: 'verb', id: 'pfeifen', names: ['pfeifen', 'pfeif', 'floeten'] }
    ]);
});

await check('greet picks the first greeting whose condition holds', () => {
    assert.equal(SG.dialogue.greet(pack, start, 'magd'), 'saga.cmdfx.greet.magd.erst');
    const met = plain(start);
    met.seen['topic:magd.weg'] = true;
    assert.equal(SG.dialogue.greet(pack, met, 'magd'), 'saga.cmdfx.greet.magd.wieder');
    assert.equal(SG.dialogue.greet(pack, start, 'niemand'), null);
});

await check('topics hides unmet and asked once topics and marks unpayable ones', () => {
    const weg = { id: 'weg', key: 'saga.cmdfx.topic.magd.weg.label', cost: null, enabled: true };
    assert.deepEqual(plain(SG.dialogue.topics(pack, start, 'magd')), [
        weg,
        { id: 'geheimnis', key: 'saga.cmdfx.topic.magd.geheimnis.label', cost: null, enabled: true }
    ]);
    const told = plain(start);
    told.seen['topic:magd.geheimnis'] = true;
    told.flags.weiss = true;
    assert.deepEqual(plain(SG.dialogue.topics(pack, told, 'magd')), [
        weg,
        { id: 'lohn', key: 'saga.cmdfx.topic.magd.lohn.label', cost: { kraft: 2 }, enabled: false }
    ]);
});

await check('say emits the lines, marks the topic seen and applies its effects', () => {
    const draft = SG.util.clone(start);
    const events = [];
    assert.equal(SG.dialogue.say(pack, draft, 'magd', 'lohn', events), false);
    assert.equal(events.length, 0);
    assert.equal(SG.dialogue.say(pack, draft, 'magd', 'weg', events), true);
    assert.deepEqual(plain(events), [
        { t: 'text', key: 'saga.cmdfx.topic.magd.weg.1', speaker: 'magd' },
        { t: 'text', key: 'saga.cmdfx.topic.magd.weg.2', speaker: 'magd' }
    ]);
    assert.equal(draft.seen['topic:magd.weg'], true);
    const more = [];
    assert.equal(SG.dialogue.say(pack, draft, 'magd', 'geheimnis', more), true);
    assert.equal(draft.flags.weiss, true);
    assert.equal(draft.seen['topic:magd.geheimnis'], true);
    assert.deepEqual(plain(SG.dialogue.topics(pack, draft, 'magd')).map((t) => t.id), ['weg', 'lohn']);
    assert.equal(SG.dialogue.say(pack, draft, 'magd', 'geheimnis', more), false);
    assert.equal(more.length, 1);
});

await check('dialogue and commands pass the core scan', () => {
    assert.deepEqual(scanCore('dialogue').concat(scanCore('commands')), []);
});

summary();
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `node scripts/test-aura-saga-commands.mjs`
Expected: the script exits non-zero before any `PASS` line, because `loadCore` throws when the required module `dialogue` (or `commands`) does not exist yet.

- [ ] **Step 3: Write `ui/js/desktop/apps/aura-saga/dialogue.js`**

```js
/* AuraSaga dialogue: greetings and topics per person from the hand-written dialogue trees. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const NO_CTX = Object.freeze({});

    function hasOwn(obj, key) {
        return !!obj && typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    // The dialogue tree of a person as { id, tree }, or null when the person or the tree is unknown.
    function treeOf(pack, personId) {
        if (!hasOwn(pack.people, personId)) return null;
        const treeId = pack.people[personId].dialogue;
        if (!hasOwn(pack.dialogue, treeId)) return null;
        return { id: treeId, tree: pack.dialogue[treeId] };
    }

    function seenKey(treeId, topicId) {
        return 'topic:' + treeId + '.' + topicId;
    }

    // A topic is offered when its condition holds and it is not a once topic that was already asked.
    function offered(pack, state, treeId, topic) {
        if (topic.once && state.seen && state.seen[seenKey(treeId, topic.id)]) return false;
        return !!SG.rules.test(pack, state, topic.when, NO_CTX);
    }

    function findTopic(tree, topicId) {
        const list = Array.isArray(tree.topics) ? tree.topics : [];
        for (let i = 0; i < list.length; i += 1) {
            if (list[i].id === topicId) return list[i];
        }
        return null;
    }

    function greet(pack, state, personId) {
        const found = treeOf(pack, personId);
        if (!found) return null;
        const list = Array.isArray(found.tree.greet) ? found.tree.greet : [];
        for (let i = 0; i < list.length; i += 1) {
            const entry = list[i];
            if (SG.rules.test(pack, state, entry.when, NO_CTX)) {
                return SG.pack.textKey(pack, 'greet', found.id, entry.say || 'default');
            }
        }
        return null;
    }

    function topics(pack, state, personId) {
        const found = treeOf(pack, personId);
        if (!found) return [];
        const out = [];
        const list = Array.isArray(found.tree.topics) ? found.tree.topics : [];
        list.forEach((topic) => {
            if (!offered(pack, state, found.id, topic)) return;
            const cost = topic.cost ? SG.util.clone(topic.cost) : null;
            out.push({
                id: topic.id,
                key: SG.pack.textKey(pack, 'topic', found.id, topic.id, 'label'),
                cost: cost,
                enabled: !cost || !!SG.rules.canPay(pack, state, cost)
            });
        });
        return out;
    }

    // Works on a draft. Paying the topic cost is the engine's job.
    function say(pack, draft, personId, topicId, events) {
        const found = treeOf(pack, personId);
        if (!found) return false;
        const topic = findTopic(found.tree, topicId);
        if (!topic || !offered(pack, draft, found.id, topic)) return false;
        const lines = typeof topic.lines === 'number' ? topic.lines : 1;
        for (let n = 1; n <= lines; n += 1) {
            events.push({ t: 'text', key: SG.pack.textKey(pack, 'topic', found.id, topic.id, n), speaker: personId });
        }
        if (!draft.seen || typeof draft.seen !== 'object') draft.seen = {};
        draft.seen[seenKey(found.id, topic.id)] = true;
        SG.rules.apply(pack, draft, Array.isArray(topic.do) ? topic.do : [], events);
        return true;
    }

    SG.dialogue = { greet: greet, topics: topics, say: say };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Write `ui/js/desktop/apps/aura-saga/commands.js`**

```js
/* AuraSaga commands: the commands that are valid right now and the names the parser matches. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const NO_CTX = Object.freeze({});

    function hasOwn(obj, key) {
        return !!obj && typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function costOf(cost) {
        return cost ? SG.util.clone(cost) : null;
    }

    function payable(pack, state, cost) {
        return !cost || !!SG.rules.canPay(pack, state, cost);
    }

    // The first case whose condition holds and whose `with` equals withItem (null: a case without an item).
    function firstCase(pack, state, cases, withItem) {
        if (!Array.isArray(cases)) return null;
        const want = withItem || null;
        for (let i = 0; i < cases.length; i += 1) {
            const c = cases[i];
            if ((c.with || null) !== want) continue;
            if (SG.rules.test(pack, state, c.when, NO_CTX)) return c;
        }
        return null;
    }

    function verbsOf(pack, kind, id) {
        const table = kind === 'thing' ? pack.things : pack.people;
        return hasOwn(table, id) && table[id].verbs ? table[id].verbs : {};
    }

    function casesOf(verbs, verb) {
        return hasOwn(verbs, verb) && Array.isArray(verbs[verb]) ? verbs[verb] : [];
    }

    // Verbs after `look` for a target: base verbs in SG.BASE_VERBS order, then story verbs that take a target.
    function verbOrder(pack, kind) {
        const out = SG.BASE_VERBS.filter((v) => v !== 'look' && !(kind === 'person' && v === 'talk'));
        Object.keys(pack.story.verbs).forEach((v) => {
            if (pack.story.verbs[v].target !== 'none' && out.indexOf(v) < 0) out.push(v);
        });
        return out;
    }

    // A plain `look:<target>` is always enabled and costs nothing; every other case command carries its case cost.
    function caseCommand(pack, state, kind, id, verb, c, withItem) {
        const plainLook = verb === 'look' && !withItem;
        const cost = c && !plainLook ? costOf(c.cost) : null;
        const cmd = { id: verb + ':' + id, verb: verb, target: id, kind: kind, cost: cost, enabled: payable(pack, state, cost) };
        if (withItem) {
            cmd.id += '>' + withItem;
            cmd.with = withItem;
        }
        return cmd;
    }

    function exitCommands(pack, state, add) {
        const exits = SG.world.exits(pack, state, state.place) || [];
        const ordered = [];
        SG.DIRS.forEach((dir) => {
            exits.forEach((e) => { if (e.dir === dir) ordered.push(e); });
        });
        exits.forEach((e) => { if (SG.DIRS.indexOf(e.dir) < 0) ordered.push(e); });
        ordered.forEach((e) => {
            const cost = costOf(e.cost);
            const open = !!SG.world.isOpen(pack, state, e.to);
            add({ id: 'go:' + e.dir, verb: 'go', dir: e.dir, to: e.to, cost: cost, enabled: open && payable(pack, state, cost) });
        });
    }

    // `look:<id>` always, then every other verb with a matching case that needs no item.
    function targetCommands(pack, state, kind, id, add) {
        const verbs = verbsOf(pack, kind, id);
        add(caseCommand(pack, state, kind, id, 'look', firstCase(pack, state, casesOf(verbs, 'look'), null), null));
        verbOrder(pack, kind).forEach((verb) => {
            const c = firstCase(pack, state, casesOf(verbs, verb), null);
            if (c) add(caseCommand(pack, state, kind, id, verb, c, null));
        });
    }

    // `<verb>:<target>><item>` for every carried item that has a matching case of that verb.
    function withCommands(pack, state, kind, id, add) {
        const verbs = verbsOf(pack, kind, id);
        const carried = Array.isArray(state.items) ? state.items : [];
        ['look'].concat(verbOrder(pack, kind)).forEach((verb) => {
            const cases = casesOf(verbs, verb);
            cases.forEach((c) => {
                if (!c.with || carried.indexOf(c.with) < 0) return;
                const hit = firstCase(pack, state, cases, c.with);
                if (hit) add(caseCommand(pack, state, kind, id, verb, hit, c.with));
            });
        });
    }

    // Cases of a story verb without a target live under the pseudo thing of the same id (never placed).
    function storyCases(pack, verb) {
        return hasOwn(pack.things, verb) ? casesOf(pack.things[verb].verbs || {}, verb) : [];
    }

    // `<verb>` is listed exactly while one of its cases matches.
    function storyCommands(pack, state, add) {
        Object.keys(pack.story.verbs).forEach((verb) => {
            if (pack.story.verbs[verb].target !== 'none') return;
            const c = firstCase(pack, state, storyCases(pack, verb), null);
            if (!c) return;
            const cost = costOf(c.cost);
            add({ id: verb, verb: verb, cost: cost, enabled: payable(pack, state, cost) });
        });
    }

    function slotCommands(pack, state, add) {
        Object.keys(pack.story.slots).forEach((slotId) => {
            const slot = pack.story.slots[slotId];
            const content = state.slots && Array.isArray(state.slots[slotId]) ? state.slots[slotId] : [];
            const pool = Array.isArray(slot.pool) ? slot.pool : [];
            pool.forEach((item) => {
                if (content.indexOf(item) >= 0) {
                    add({ id: 'slot:' + slotId + '-' + item, verb: 'slot', slot: slotId, item: item, op: 'remove', cost: null, enabled: true });
                } else if (state.flags && state.flags['found_' + item]) {
                    add({ id: 'slot:' + slotId + '+' + item, verb: 'slot', slot: slotId, item: item, op: 'put', cost: null,
                        enabled: content.length < slot.cap });
                }
            });
        });
    }

    function chooseCommands(pack, state, add) {
        const beatId = state.beat ? state.beat.id : null;
        if (!hasOwn(pack.beats, beatId)) return;
        const choices = Array.isArray(pack.beats[beatId].choices) ? pack.beats[beatId].choices : [];
        choices.forEach((choice) => {
            if (!SG.rules.test(pack, state, choice.when, NO_CTX)) return;
            const cost = costOf(choice.cost);
            add({ id: 'choose:' + choice.id, verb: 'choose', choice: choice.id, cost: cost, enabled: payable(pack, state, cost) });
        });
    }

    function talkCommands(pack, state, add) {
        SG.dialogue.topics(pack, state, state.talk.person).forEach((t) => {
            add({ id: 'topic:' + t.id, verb: 'topic', topic: t.id, cost: t.cost, enabled: t.enabled });
        });
        add({ id: 'leave', verb: 'leave', cost: null, enabled: true });
    }

    function find(list, id) {
        if (!Array.isArray(list) || typeof id !== 'string') return null;
        for (let i = 0; i < list.length; i += 1) {
            if (list[i] && list[i].id === id) return list[i];
        }
        return null;
    }

    function list(pack, state) {
        const out = [];
        if (!state || state.ending) return out;
        const add = (cmd) => {
            if (!find(out, cmd.id)) out.push(cmd);
        };
        if (state.beat) {
            chooseCommands(pack, state, add);
            return out;
        }
        if (state.talk) {
            talkCommands(pack, state, add);
            return out;
        }
        exitCommands(pack, state, add);
        add({ id: 'look', verb: 'look', cost: null, enabled: true });
        const view = SG.world.view(pack, state);
        const things = Array.isArray(view.things) ? view.things : [];
        const people = Array.isArray(view.people) ? view.people : [];
        things.forEach((id) => targetCommands(pack, state, 'thing', id, add));
        people.forEach((id) => {
            add({ id: 'talk:' + id, verb: 'talk', target: id, kind: 'person', cost: null, enabled: true });
            targetCommands(pack, state, 'person', id, add);
        });
        (Array.isArray(state.items) ? state.items : []).forEach((item) => {
            add({ id: 'look:' + item, verb: 'look', target: item, kind: 'item', cost: null, enabled: true });
        });
        things.forEach((id) => withCommands(pack, state, 'thing', id, add));
        people.forEach((id) => withCommands(pack, state, 'person', id, add));
        storyCommands(pack, state, add);
        slotCommands(pack, state, add);
        return out;
    }

    // The first table that holds a string for the key wins; a missing key gives '' (never the key itself).
    function textOf(tables, key) {
        for (let i = 0; i < tables.length; i += 1) {
            const table = tables[i];
            if (table && typeof table[key] === 'string') return table[key];
        }
        return '';
    }

    function split(text) {
        return String(text || '').split('|').map((s) => s.trim()).filter((s) => s.length > 0);
    }

    // Slot commands are button-only in P1 and add no entity.
    function names(pack, state, tables) {
        const tb = Array.isArray(tables) ? tables : [];
        const out = [];
        const done = Object.create(null);
        const key = (...parts) => SG.pack.textKey(pack, ...parts);
        function entity(kind, id, nameKey, aliasKey) {
            if (done[kind + ':' + id]) return;
            done[kind + ':' + id] = true;
            const found = split(textOf(tb, nameKey));
            out.push({ kind: kind, id: id, names: aliasKey ? found.concat(split(textOf(tb, aliasKey))) : found });
        }
        const talkTree = state && state.talk && hasOwn(pack.people, state.talk.person) ? pack.people[state.talk.person].dialogue : null;
        const beatId = state && state.beat ? state.beat.id : null;
        list(pack, state).forEach((cmd) => {
            if (cmd.verb === 'go') {
                if (SG.DIRS.indexOf(cmd.dir) >= 0) entity('exit', cmd.dir, key('place', cmd.to, 'name'), null);
                else entity('exit', cmd.dir, key('exit', cmd.dir, 'name'), key('exit', cmd.dir, 'alias'));
                return;
            }
            if (cmd.verb === 'topic') {
                if (talkTree) entity('topic', cmd.topic, key('topic', talkTree, cmd.topic, 'label'), null);
                return;
            }
            if (cmd.verb === 'choose') {
                if (beatId) entity('choice', cmd.choice, key('beat', beatId, 'choice', cmd.choice), null);
                return;
            }
            if (cmd.verb === 'slot') return;
            if (cmd.target && cmd.kind) entity(cmd.kind, cmd.target, key(cmd.kind, cmd.target, 'name'), key(cmd.kind, cmd.target, 'alias'));
            if (cmd.with) entity('item', cmd.with, key('item', cmd.with, 'name'), key('item', cmd.with, 'alias'));
            if (hasOwn(pack.story.verbs, cmd.verb)) entity('verb', cmd.verb, key('verb', cmd.verb, 'name'), key('verb', cmd.verb, 'alias'));
        });
        return out;
    }

    SG.commands = { list: list, find: find, names: names };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 5: Run the test and watch it pass**

Run: `node scripts/test-aura-saga-commands.mjs`
Expected output:

```
PASS the start list holds every command in contract order
PASS a closed target and an unpayable cost disable the command
PASS a with command appears only while the item is carried
PASS talk mode lists only topics and leave
PASS a pending beat lists only its offered choices
PASS an ending empties the list
PASS names cover things, standard and custom exits and story verbs
PASS greet picks the first greeting whose condition holds
PASS topics hides unmet and asked once topics and marks unpayable ones
PASS say emits the lines, marks the topic seen and applies its effects
PASS dialogue and commands pass the core scan
ok 11 checks in <ms> ms
```

- [ ] **Step 6: Commit**

```
git add ui/js/desktop/apps/aura-saga/dialogue.js ui/js/desktop/apps/aura-saga/commands.js scripts/test-aura-saga-commands.mjs
git diff --cached --name-only
```

Expected list (if other paths show up, another session staged them: leave them alone and commit with the explicit paths below):

```
scripts/test-aura-saga-commands.mjs
ui/js/desktop/apps/aura-saga/commands.js
ui/js/desktop/apps/aura-saga/dialogue.js
```

```
git commit -m "feat(aura-saga): dialogue topics and the command list" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/js/desktop/apps/aura-saga/dialogue.js ui/js/desktop/apps/aura-saga/commands.js scripts/test-aura-saga-commands.mjs
```

### Task 7: Triggers and the turn engine

**Files:**
- Create: `ui/js/desktop/apps/aura-saga/triggers.js`
- Create: `ui/js/desktop/apps/aura-saga/engine.js`
- Test: `scripts/test-aura-saga-engine.mjs`

- [ ] **Step 1: Write the failing test `scripts/test-aura-saga-engine.mjs`**

```js
// AuraSaga engine suite: start, every command kind, refusals, rules, beats, windows, endings and applyOption.
import assert from 'node:assert/strict';
import { loadCore, check, summary, scanCore } from './aura-saga-test-kit.mjs';

const SG = loadCore(['core', 'rng', 'pack-schema', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands',
    'engine', 'triggers']);

const plain = (v) => JSON.parse(JSON.stringify(v));
const ids = (list) => plain(list).map((c) => c.id);

const FILES = {
    story: {
        v: 1, id: 'engfx', sourceLocale: 'de',
        start: { place: 'steg', beat: 'prolog' },
        meters: {
            kraft: { min: 0, max: 5, start: 1, hud: 'counter' },
            mut: { min: 0, max: 3, start: 0, hud: 'pips' }
        },
        sets: {},
        slots: { tasche: { cap: 1, pool: ['brief', 'lampe'] } },
        items: ['schluessel'],
        records: { log: ['wahr', 'falsch'] },
        chapters: [{ id: 'abend', phases: ['daemmerung', 'nacht'] }],
        verbs: { pfeifen: { target: 'none' } },
        endings: ['nacht'],
        music: { thema: 'audio/thema.ogg' }
    },
    places: {
        steg: {
            image: 'steg',
            exits: { n: { to: 'haus' }, e: { to: 'ufer', cost: { kraft: 1 } } },
            things: [{ id: 'kiste', when: { not: { has: 'schluessel' } } }, 'tuer'],
            people: ['faehrmann']
        },
        haus: { image: 'haus', open: { phase: 'daemmerung' }, exits: { s: { to: 'steg' } }, things: [], people: [] },
        ufer: { image: 'ufer', exits: { w: { to: 'steg' } }, things: [], people: [] }
    },
    things: {
        kiste: { verbs: { take: [{ do: [{ give: 'schluessel' }] }] } },
        tuer: {
            verbs: {
                look: [{ when: { flag: 'tuer_offen' }, say: 'offen' }],
                use: [{ with: 'schluessel', do: [{ set: 'tuer_offen' }], say: 'auf' }]
            }
        },
        pfeifen: {
            verbs: { pfeifen: [{ when: { not: { flag: 'gepfiffen' } }, do: [{ set: 'gepfiffen' }, { advance: 'phase' }] }] }
        }
    },
    people: { faehrmann: { dialogue: 'faehrmann' } },
    dialogue: {
        faehrmann: {
            greet: [{ say: 'erst' }],
            topics: [{ id: 'fahrt' }, { id: 'name', once: true, lines: 2, do: [{ add: { mut: 1 } }] }]
        }
    },
    beats: {
        prolog: { lines: 2, scene: { music: 'thema' } },
        eintrag: {
            lines: 1,
            choices: [
                { id: 'wahr', do: [{ record: { entry: 'log', variant: 'wahr' } }] },
                { id: 'falsch', do: [{ record: { entry: 'log', variant: 'falsch' } }] }
            ]
        }
    },
    rules: [
        { id: 'haus_beat', when: { at: 'haus' }, do: [{ beat: 'eintrag' }] },
        { id: 'warn', when: { meter: 'kraft', lte: 0 }, do: [{ journal: 'warn' }] },
        { id: 'ende', when: { all: [{ flag: 'gepfiffen' }, { meter: 'kraft', lte: 0 }] }, do: [{ ending: 'nacht' }] }
    ],
    windows: {
        begegnung: {
            trigger: 'enter', at: ['steg'], when: { visited: 'haus' }, instances: 1, cooldown: 0,
            reads: ['place'], cast: ['faehrmann'], images: [], sprites: [],
            bundles: { mut: [{ add: { mut: 1 } }] }, maxWords: 140,
            fallbacks: [{ id: 'a', lines: 1 }, { id: 'b', lines: 1 }]
        },
        traum: {
            trigger: 'phase', at: [], when: { phase: 'nacht' }, instances: 2, cooldown: 0,
            reads: ['phase'], cast: [], images: [], sprites: [], bundles: {}, maxWords: 140,
            fallbacks: [{ id: 'a', lines: 1 }, { id: 'b', lines: 1 }]
        }
    },
    ai: {
        tone: 'ruhig', world: ['Ein Steg am Fluss.'], persons: {},
        windows: { begegnung: { purpose: 'Begegnung am Steg', brief: 'Kurz.' }, traum: { purpose: 'Ein Traum', brief: 'Kurz.' } },
        secrets: []
    }
};

const pack = SG.pack.build(FILES);
const list = (state) => SG.commands.list(pack, state);
const find = (state, id) => plain(SG.commands.find(list(state), id));
const START_IDS = ['go:n', 'go:e', 'look', 'look:kiste', 'take:kiste', 'look:tuer', 'talk:faehrmann', 'look:faehrmann', 'pfeifen'];

let steps = 0;

// Every apply goes through here: the input state must be deep-equal before and after.
function step(state, command) {
    const before = JSON.stringify(state);
    const out = SG.engine.apply(pack, state, command);
    assert.equal(JSON.stringify(state), before, 'apply mutated its input state for ' + command);
    steps += 1;
    return out;
}

function option(state, windowId, choice) {
    const before = JSON.stringify(state);
    const out = SG.engine.applyOption(pack, state, windowId, choice);
    assert.equal(JSON.stringify(state), before, 'applyOption mutated its input state');
    steps += 1;
    return out;
}

function brief(events) {
    return plain(events).map((e) => {
        switch (e.t) {
            case 'text': return 'text ' + e.key + (e.speaker ? '@' + e.speaker : '');
            case 'place': return 'place ' + e.id;
            case 'meter': return 'meter ' + e.id + ' ' + e.from + '->' + e.to;
            case 'item': return 'item ' + e.id;
            case 'slot': return 'slot ' + e.slot + ' ' + e.id;
            case 'record': return 'record ' + e.entry + ' ' + e.variant;
            case 'journal': return 'journal ' + e.key;
            case 'cue': return 'cue ' + e.kind + ' ' + e.id;
            case 'phase': return 'phase';
            case 'choices': return 'choices ' + e.beat + ' ' + e.options.map((o) => o.id).join(',');
            case 'talk': return 'talk ' + e.person + ' ' + e.on;
            case 'topics': return 'topics ' + e.person + ' ' + e.options.map((o) => o.id).join(',');
            case 'window': return 'window ' + e.id + ' ' + e.instance;
            case 'refuse': return 'refuse ' + e.why + ' ' + e.key;
            case 'ending': return 'ending ' + e.id;
            default: return e.t;
        }
    });
}

const journals = (events) => brief(events).filter((line) => line.startsWith('journal '));

let s0;
let s0json;
let s1;
let s2;
let c1;
let c2;
let t1;
let p1;

await check('start emits the place, its description and the start beat', () => {
    s0 = SG.engine.start(pack, 'seed-1');
    s0json = JSON.stringify(s0.state);
    assert.deepEqual(brief(s0.events), ['place steg', 'text saga.engfx.place.steg.desc',
        'text saga.engfx.beat.prolog.1', 'text saga.engfx.beat.prolog.2', 'cue music thema']);
    assert.equal(s0.state.turns, 0);
    assert.equal(s0.state.place, 'steg');
    assert.equal(s0.state.seen['beat:prolog'], true);
    assert.deepEqual(plain(s0.state.queue), []);
    assert.equal(s0.state.beat, null);
    assert.deepEqual(ids(list(s0.state)), START_IDS);
});

await check('a valid move enters the place and plays its beat', () => {
    s1 = step(s0.state, 'go:n');
    assert.deepEqual(brief(s1.events), ['place haus', 'text saga.engfx.place.haus.desc',
        'text saga.engfx.beat.eintrag.1', 'choices eintrag wahr,falsch']);
    assert.equal(s1.state.place, 'haus');
    assert.equal(s1.state.turns, 1);
    assert.deepEqual(plain(s1.state.beat), { id: 'eintrag' });
});

await check('an unknown exit is refused and the state stays unchanged', () => {
    const r = step(s0.state, 'go:w');
    assert.deepEqual(brief(r.events), ['refuse unknown saga.ui.refuse.unknown']);
    assert.equal(JSON.stringify(r.state), JSON.stringify(s0.state));
    assert.equal(r.state.turns, 0);
});

await check('look describes the place again', () => {
    const r = step(s0.state, 'look');
    assert.deepEqual(brief(r.events), ['text saga.engfx.place.steg.desc']);
    assert.equal(r.state.turns, 1);
});

await check('a cost is paid and refused at the minimum', () => {
    c1 = step(s0.state, 'go:e');
    assert.deepEqual(brief(c1.events), ['meter kraft 1->0', 'place ufer', 'text saga.engfx.place.ufer.desc',
        'journal saga.engfx.journal.warn']);
    assert.equal(c1.state.meters.kraft, 0);
    c2 = step(c1.state, 'go:w');
    assert.deepEqual(brief(c2.events), ['place steg', 'text saga.engfx.place.steg.desc']);
    assert.equal(find(c2.state, 'go:e').enabled, false);
    const r = step(c2.state, 'go:e');
    assert.deepEqual(brief(r.events), ['refuse cost saga.ui.refuse.cost']);
    assert.equal(JSON.stringify(r.state), JSON.stringify(c2.state));
    assert.equal(r.state.turns, 2);
});

await check('take gives the item and the thing disappears through its when', () => {
    t1 = step(s0.state, 'take:kiste');
    assert.deepEqual(brief(t1.events), ['item schluessel', 'text saga.engfx.thing.kiste.take.default']);
    assert.deepEqual(plain(t1.state.items), ['schluessel']);
    assert.deepEqual(ids(list(t1.state)), ['go:n', 'go:e', 'look', 'look:tuer', 'talk:faehrmann', 'look:faehrmann',
        'look:schluessel', 'use:tuer>schluessel', 'pfeifen']);
});

await check('a use case with an item and look cases', () => {
    const before = step(t1.state, 'look:tuer');
    assert.deepEqual(brief(before.events), ['text saga.engfx.thing.tuer.look.default']);
    const used = step(t1.state, 'use:tuer>schluessel');
    assert.deepEqual(brief(used.events), ['text saga.engfx.thing.tuer.use.auf']);
    assert.equal(used.state.flags.tuer_offen, true);
    const after = step(used.state, 'look:tuer');
    assert.deepEqual(brief(after.events), ['text saga.engfx.thing.tuer.look.offen']);
    const item = step(t1.state, 'look:schluessel');
    assert.deepEqual(brief(item.events), ['text saga.engfx.item.schluessel.look']);
});

await check('a story verb advances the phase and a phase window becomes due', () => {
    p1 = step(s0.state, 'pfeifen');
    assert.deepEqual(brief(p1.events), ['phase', 'text saga.engfx.thing.pfeifen.pfeifen.default', 'window traum 1']);
    assert.equal(SG.state.phaseId(pack, p1.state), 'nacht');
    assert.equal(p1.state.flags.gepfiffen, true);
    assert.deepEqual(plain(SG.triggers.windowsDue(pack, p1.state, { kind: 'phase' })), [{ id: 'traum', instance: 1 }]);
    assert.equal(find(p1.state, 'pfeifen'), null);
    const again = step(p1.state, 'pfeifen');
    assert.deepEqual(brief(again.events), ['refuse unknown saga.ui.refuse.unknown']);
    assert.equal(again.state.turns, 1);
});

await check('a closed place is refused with its closed key', () => {
    assert.equal(find(p1.state, 'go:n').enabled, false);
    const r = step(p1.state, 'go:n');
    assert.deepEqual(brief(r.events), ['refuse closed saga.engfx.place.haus.closed']);
    assert.equal(JSON.stringify(r.state), JSON.stringify(p1.state));
    assert.equal(r.state.turns, 1);
});

await check('talk mode offers topics, drops a once topic and leaves', () => {
    const a = step(s0.state, 'talk:faehrmann');
    assert.deepEqual(brief(a.events), ['talk faehrmann true', 'text saga.engfx.greet.faehrmann.erst@faehrmann',
        'topics faehrmann fahrt,name']);
    assert.deepEqual(ids(list(a.state)), ['topic:fahrt', 'topic:name', 'leave']);
    const b = step(a.state, 'topic:name');
    assert.deepEqual(brief(b.events), ['text saga.engfx.topic.faehrmann.name.1@faehrmann',
        'text saga.engfx.topic.faehrmann.name.2@faehrmann', 'meter mut 0->1', 'topics faehrmann fahrt']);
    assert.equal(b.state.seen['topic:faehrmann.name'], true);
    assert.deepEqual(ids(list(b.state)), ['topic:fahrt', 'leave']);
    const c = step(b.state, 'leave');
    assert.deepEqual(brief(c.events), ['talk faehrmann false']);
    assert.equal(c.state.talk, null);
    assert.deepEqual(ids(list(c.state)), START_IDS);
});

await check('a beat with choices limits the list and a choice writes a record', () => {
    assert.deepEqual(ids(list(s1.state)), ['choose:wahr', 'choose:falsch']);
    const blocked = step(s1.state, 'go:s');
    assert.deepEqual(brief(blocked.events), ['refuse unknown saga.ui.refuse.unknown']);
    s2 = step(s1.state, 'choose:falsch');
    assert.deepEqual(brief(s2.events), ['record log falsch']);
    assert.equal(s2.state.beat, null);
    assert.equal(s2.state.turns, 2);
    assert.equal(SG.rules.test(pack, s2.state, { record: 'log', is: 'falsch' }, {}), true);
    assert.deepEqual(ids(list(s2.state)), ['go:s', 'look', 'pfeifen']);
});

await check('slot put, remove and full', () => {
    const st = plain(s0.state);
    st.flags.found_brief = true;
    st.flags.found_lampe = true;
    assert.deepEqual(ids(list(st)).slice(-2), ['slot:tasche+brief', 'slot:tasche+lampe']);
    const put = step(st, 'slot:tasche+brief');
    assert.deepEqual(brief(put.events), ['slot tasche brief']);
    assert.deepEqual(plain(put.state.slots.tasche), ['brief']);
    assert.deepEqual(ids(list(put.state)).slice(-2), ['slot:tasche-brief', 'slot:tasche+lampe']);
    assert.equal(find(put.state, 'slot:tasche+lampe').enabled, false);
    const full = step(put.state, 'slot:tasche+lampe');
    assert.deepEqual(brief(full.events), ['refuse full saga.ui.refuse.full']);
    assert.equal(JSON.stringify(full.state), JSON.stringify(put.state));
    const out = step(put.state, 'slot:tasche-brief');
    assert.deepEqual(brief(out.events), ['slot tasche brief']);
    assert.deepEqual(plain(out.state.slots.tasche), []);
});

await check('a rule fires once and a second rule ends the story', () => {
    assert.deepEqual(journals(c1.events), ['journal saga.engfx.journal.warn']);
    assert.deepEqual(journals(c2.events), []);
    assert.equal(c2.state.seen['rule:warn'], true);
    const e = step(c2.state, 'pfeifen');
    assert.deepEqual(brief(e.events), ['phase', 'text saga.engfx.thing.pfeifen.pfeifen.default', 'ending nacht']);
    assert.equal(e.state.ending, 'nacht');
    assert.equal(e.state.seen['rule:ende'], true);
    assert.deepEqual(ids(list(e.state)), []);
});

await check('an enter window is due once and applyOption plays it', () => {
    const s3 = step(s2.state, 'go:s');
    assert.deepEqual(brief(s3.events), ['place steg', 'text saga.engfx.place.steg.desc', 'window begegnung 1']);
    assert.deepEqual(plain(SG.triggers.windowsDue(pack, s3.state, { kind: 'enter' })), [{ id: 'begegnung', instance: 1 }]);
    const s4 = option(s3.state, 'begegnung', { bundle: 'mut', fallback: 'a', fact: 'Der Faehrmann nickte.' });
    assert.deepEqual(brief(s4.events), ['meter mut 0->1']);
    assert.deepEqual(plain(s4.state.windows.begegnung), { played: 1, last: 3 });
    assert.equal(s4.state.turns, 3);
    assert.equal(s4.state.meters.mut, 1);
    assert.equal(s4.state.seen['window:begegnung'], true);
    assert.equal(s4.state.seen['fallback:begegnung.a'], true);
    const chronicle = plain(s4.state.chronicle);
    assert.ok(chronicle[chronicle.length - 1].includes('Der Faehrmann nickte.'));
    assert.deepEqual(plain(SG.triggers.windowsDue(pack, s4.state, { kind: 'enter' })), []);
    const back = step(step(s4.state, 'go:n').state, 'go:s');
    assert.deepEqual(brief(back.events), ['place steg', 'text saga.engfx.place.steg.desc']);
});

await check('apply never mutates its input state', () => {
    assert.equal(JSON.stringify(s0.state), s0json);
    assert.ok(steps >= 20, 'only ' + steps + ' steps ran');
});

await check('triggers and engine pass the core scan', () => {
    assert.deepEqual(scanCore('triggers').concat(scanCore('engine')), []);
});

summary();
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `node scripts/test-aura-saga-engine.mjs`
Expected: the script exits non-zero before any `PASS` line, because `loadCore` throws when the required modules `engine` and `triggers` do not exist yet.

- [ ] **Step 3: Write `ui/js/desktop/apps/aura-saga/triggers.js`**

```js
/* AuraSaga triggers: rules to quiescence, the beat queue, due windows and the ending. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const NO_CTX = Object.freeze({});
    const MAX_FIRINGS = 32;
    const MAX_BEATS = 32;

    function hasOwn(obj, key) {
        return !!obj && typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function hasEvent(events, type) {
        for (let i = 0; i < events.length; i += 1) {
            if (events[i] && events[i].t === type) return true;
        }
        return false;
    }

    // Rules in file order, repeated until none fires; the budget caps the firings of one run.
    function runRules(pack, draft, events, budget) {
        let fired = true;
        while (fired && budget.left > 0) {
            fired = false;
            for (let i = 0; i < pack.rules.length && budget.left > 0; i += 1) {
                const rule = pack.rules[i];
                const key = 'rule:' + rule.id;
                const once = rule.once !== false;
                if (once && draft.seen[key]) continue;
                if (!SG.rules.test(pack, draft, rule.when, NO_CTX)) continue;
                budget.left -= 1;
                if (once) draft.seen[key] = true;
                SG.rules.apply(pack, draft, Array.isArray(rule.do) ? rule.do : [], events);
                fired = true;
            }
        }
    }

    function choiceOptions(pack, state, beatId, beat) {
        const out = [];
        const choices = Array.isArray(beat.choices) ? beat.choices : [];
        choices.forEach((choice) => {
            if (!SG.rules.test(pack, state, choice.when, NO_CTX)) return;
            const cost = choice.cost ? SG.util.clone(choice.cost) : null;
            out.push({
                id: choice.id,
                key: SG.pack.textKey(pack, 'beat', beatId, 'choice', choice.id),
                cost: cost,
                enabled: !cost || !!SG.rules.canPay(pack, state, cost)
            });
        });
        return out;
    }

    // Marks the beat seen, emits its lines and music cue, applies `do`; offered choices make it wait.
    function playBeat(pack, draft, events, beatId) {
        if (!hasOwn(pack.beats, beatId)) return;
        const beat = pack.beats[beatId];
        draft.seen['beat:' + beatId] = true;
        const lines = typeof beat.lines === 'number' ? beat.lines : 0;
        for (let n = 1; n <= lines; n += 1) {
            events.push({ t: 'text', key: SG.pack.textKey(pack, 'beat', beatId, n) });
        }
        if (beat.scene && beat.scene.music) events.push({ t: 'cue', kind: 'music', id: beat.scene.music });
        SG.rules.apply(pack, draft, Array.isArray(beat.do) ? beat.do : [], events);
        if (draft.ending) return;
        const options = choiceOptions(pack, draft, beatId, beat);
        if (options.length > 0) {
            draft.beat = { id: beatId };
            events.push({ t: 'choices', beat: beatId, options: options });
        }
    }

    // Due windows in file order; enter windows also need the current place in `at`.
    function due(pack, state, wantEnter, wantPhase) {
        const out = [];
        if (!wantEnter && !wantPhase) return out;
        const records = state.windows && typeof state.windows === 'object' ? state.windows : {};
        Object.keys(pack.windows).forEach((id) => {
            const spec = pack.windows[id];
            const trig = spec.trigger || 'enter';
            if (trig === 'enter' ? !wantEnter : (trig !== 'phase' || !wantPhase)) return;
            if (trig === 'enter' && (Array.isArray(spec.at) ? spec.at : []).indexOf(state.place) < 0) return;
            const rec = hasOwn(records, id) ? records[id] : null;
            const played = rec && typeof rec.played === 'number' ? rec.played : 0;
            if (played >= (typeof spec.instances === 'number' ? spec.instances : 1)) return;
            if (played > 0 && rec && typeof rec.last === 'number' && state.turns - rec.last < (spec.cooldown || 0)) return;
            if (!SG.rules.test(pack, state, spec.when, NO_CTX)) return;
            out.push({ id: id, instance: played + 1 });
        });
        return out;
    }

    // 'start' checks both trigger kinds, 'enter' and 'phase' their own; 'command' alone opens nothing.
    function windowsDue(pack, state, trigger) {
        const kind = trigger && trigger.kind;
        return due(pack, state, kind === 'start' || kind === 'enter', kind === 'start' || kind === 'phase');
    }

    // Works on a draft: steps 4a-4d of the turn order.
    function run(pack, draft, events, trigger) {
        const kind = trigger && typeof trigger.kind === 'string' ? trigger.kind : 'command';
        if (!draft.seen || typeof draft.seen !== 'object') draft.seen = {};
        if (!Array.isArray(draft.queue)) draft.queue = [];
        const budget = { left: MAX_FIRINGS };
        runRules(pack, draft, events, budget);
        let beats = 0;
        while (draft.queue.length > 0 && !draft.beat && !draft.ending && beats < MAX_BEATS) {
            beats += 1;
            playBeat(pack, draft, events, draft.queue.shift());
            runRules(pack, draft, events, budget);
        }
        if (!draft.beat && !draft.ending && !draft.talk && !hasEvent(events, 'window')) {
            const wantEnter = kind === 'start' || kind === 'enter' || hasEvent(events, 'place');
            const wantPhase = kind === 'start' || kind === 'phase' || hasEvent(events, 'phase');
            const list = due(pack, draft, wantEnter, wantPhase);
            if (list.length > 0) events.push({ t: 'window', id: list[0].id, instance: list[0].instance });
        }
        if (draft.ending) {
            draft.talk = null;
            draft.beat = null;
            if (!hasEvent(events, 'ending')) events.push({ t: 'ending', id: draft.ending });
        }
    }

    SG.triggers = { run: run, windowsDue: windowsDue };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Write `ui/js/desktop/apps/aura-saga/engine.js`**

```js
/* AuraSaga engine: start, apply and applyOption, the pure turn function over a private draft. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const NO_CTX = Object.freeze({});
    const CHRONICLE_MAX = 12;
    const CHRONICLE_CHARS = 140;

    function hasOwn(obj, key) {
        return !!obj && typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    // A refusal returns the input state itself: same content, `turns` unchanged.
    function refusal(state, why, key) {
        return { state: state, events: [{ t: 'refuse', why: why, key: key || 'saga.ui.refuse.' + why }] };
    }

    // The first case whose condition holds and whose `with` equals withItem (null: a case without an item).
    function firstCase(pack, state, cases, withItem) {
        const want = withItem || null;
        for (let i = 0; i < cases.length; i += 1) {
            const c = cases[i];
            if ((c.with || null) !== want) continue;
            if (SG.rules.test(pack, state, c.when, NO_CTX)) return c;
        }
        return null;
    }

    function casesOf(pack, kind, id, verb) {
        const table = kind === 'thing' ? pack.things : pack.people;
        if (!hasOwn(table, id)) return [];
        const verbs = table[id].verbs || {};
        return hasOwn(verbs, verb) && Array.isArray(verbs[verb]) ? verbs[verb] : [];
    }

    function isStoryVerb(pack, cmd) {
        return !cmd.target && hasOwn(pack.story.verbs, cmd.verb) && pack.story.verbs[cmd.verb].target === 'none';
    }

    function disabled(pack, state, cmd) {
        if (cmd.verb === 'go' && !SG.world.isOpen(pack, state, cmd.to)) {
            return refusal(state, 'closed', SG.pack.textKey(pack, 'place', cmd.to, 'closed'));
        }
        if (cmd.verb === 'slot' && cmd.op === 'put') return refusal(state, 'full');
        return refusal(state, 'cost');
    }

    // Decides on the state before the turn (before the cost) what a listed command does.
    function planOf(pack, state, cmd) {
        if (cmd.verb === 'go' || cmd.verb === 'topic' || cmd.verb === 'leave' || cmd.verb === 'slot') return { kind: cmd.verb };
        if (cmd.verb === 'choose') {
            const beatId = state.beat ? state.beat.id : null;
            const choices = hasOwn(pack.beats, beatId) && Array.isArray(pack.beats[beatId].choices) ? pack.beats[beatId].choices : [];
            for (let i = 0; i < choices.length; i += 1) {
                if (choices[i].id === cmd.choice) return { kind: 'choose', choice: choices[i] };
            }
            return { refuse: 'unknown' };
        }
        if (cmd.id === 'look') return { kind: 'look' };
        if (cmd.kind === 'item') return { kind: 'item' };
        if (cmd.kind === 'person' && cmd.verb === 'talk') return { kind: 'talk' };
        if (cmd.kind === 'thing' || cmd.kind === 'person') {
            const found = firstCase(pack, state, casesOf(pack, cmd.kind, cmd.target, cmd.verb), cmd.with || null);
            if (!found && cmd.verb !== 'look') return { refuse: 'target' };
            return { kind: 'case', owner: cmd.kind, target: cmd.target, found: found };
        }
        if (isStoryVerb(pack, cmd)) {
            const found = firstCase(pack, state, casesOf(pack, 'thing', cmd.verb, cmd.verb), null);
            return found ? { kind: 'case', owner: 'thing', target: cmd.verb, found: found } : { refuse: 'unknown' };
        }
        return { refuse: 'unknown' };
    }

    // A person speaks the text of its own cases, but not the text of a look at it.
    function runCase(pack, draft, cmd, plan, events) {
        const found = plan.found;
        if (found) SG.rules.apply(pack, draft, Array.isArray(found.do) ? found.do : [], events);
        const say = found && found.say ? found.say : 'default';
        const event = { t: 'text', key: SG.pack.textKey(pack, plan.owner, plan.target, cmd.verb, say) };
        if (plan.owner === 'person' && cmd.verb !== 'look') event.speaker = plan.target;
        events.push(event);
    }

    function topicsEvent(pack, draft, person) {
        return { t: 'topics', person: person, options: SG.dialogue.topics(pack, draft, person) };
    }

    function execute(pack, draft, cmd, plan, events) {
        const person = draft.talk ? draft.talk.person : null;
        switch (plan.kind) {
            case 'go':
                SG.world.enter(pack, draft, cmd.to, events);
                break;
            case 'look':
                events.push({ t: 'text', key: SG.world.view(pack, draft).descKey });
                break;
            case 'item':
                events.push({ t: 'text', key: SG.pack.textKey(pack, 'item', cmd.target, 'look') });
                break;
            case 'case':
                runCase(pack, draft, cmd, plan, events);
                break;
            case 'talk': {
                draft.talk = { person: cmd.target };
                events.push({ t: 'talk', person: cmd.target, on: true });
                const greeting = SG.dialogue.greet(pack, draft, cmd.target);
                if (greeting) events.push({ t: 'text', key: greeting, speaker: cmd.target });
                events.push(topicsEvent(pack, draft, cmd.target));
                break;
            }
            case 'topic':
                SG.dialogue.say(pack, draft, person, cmd.topic, events);
                if (draft.talk && !draft.ending) events.push(topicsEvent(pack, draft, draft.talk.person));
                break;
            case 'leave':
                draft.talk = null;
                events.push({ t: 'talk', person: person, on: false });
                break;
            case 'choose':
                draft.beat = null;
                SG.rules.apply(pack, draft, Array.isArray(plan.choice.do) ? plan.choice.do : [], events);
                break;
            case 'slot': {
                const ref = { slot: cmd.slot, id: cmd.item };
                SG.rules.apply(pack, draft, [cmd.op === 'put' ? { slotPut: ref } : { slotRemove: ref }], events);
                break;
            }
            default:
                break;
        }
    }

    // Uses director.chronicle when it is loaded; otherwise the same rule: at most 12 entries of 140 characters.
    function chronicle(draft, fact) {
        const director = SG.director;
        if (director && typeof director.chronicle === 'function') {
            director.chronicle(draft, fact);
            return;
        }
        const text = fact.trim().slice(0, CHRONICLE_CHARS);
        if (!text) return;
        if (!Array.isArray(draft.chronicle)) draft.chronicle = [];
        draft.chronicle.push(text);
        while (draft.chronicle.length > CHRONICLE_MAX) draft.chronicle.shift();
    }

    function start(pack, seed) {
        const draft = SG.util.clone(SG.state.initial(pack, seed));
        const events = [];
        const begin = pack.story.start || {};
        if (!Array.isArray(draft.queue)) draft.queue = [];
        SG.world.enter(pack, draft, begin.place || draft.place, events);
        if (begin.beat && draft.queue.indexOf(begin.beat) < 0) draft.queue.push(begin.beat);
        SG.triggers.run(pack, draft, events, { kind: 'start' });
        return { state: draft, events: events };
    }

    function apply(pack, state, command) {
        const id = typeof command === 'string' ? command : (command && typeof command.id === 'string' ? command.id : '');
        const cmd = SG.commands.find(SG.commands.list(pack, state), id);
        if (!cmd) return refusal(state, 'unknown');
        if (!cmd.enabled) return disabled(pack, state, cmd);
        const plan = planOf(pack, state, cmd);
        if (plan.refuse) return refusal(state, plan.refuse);
        const draft = SG.util.clone(state);
        const events = [];
        draft.turns = (typeof draft.turns === 'number' ? draft.turns : 0) + 1;
        if (cmd.cost) SG.rules.pay(pack, draft, cmd.cost, events);
        execute(pack, draft, cmd, plan, events);
        SG.triggers.run(pack, draft, events, { kind: 'command' });
        return { state: draft, events: events };
    }

    function applyOption(pack, state, windowId, choice) {
        if (!hasOwn(pack.windows, windowId)) return refusal(state, 'unknown');
        const spec = pack.windows[windowId];
        const pick = choice && typeof choice === 'object' ? choice : {};
        const draft = SG.util.clone(state);
        const events = [];
        if (!draft.windows || typeof draft.windows !== 'object') draft.windows = {};
        if (!draft.seen || typeof draft.seen !== 'object') draft.seen = {};
        const rec = hasOwn(draft.windows, windowId) ? draft.windows[windowId] : null;
        const played = rec && typeof rec.played === 'number' ? rec.played : 0;
        draft.windows[windowId] = { played: played + 1, last: draft.turns };
        draft.seen['window:' + windowId] = true;
        if (typeof pick.fallback === 'string' && SG.util.isId(pick.fallback)) {
            draft.seen['fallback:' + windowId + '.' + pick.fallback] = true;
        }
        if (typeof pick.bundle === 'string' && hasOwn(spec.bundles, pick.bundle)) {
            SG.rules.apply(pack, draft, spec.bundles[pick.bundle], events);
        }
        if (typeof pick.fact === 'string' && pick.fact.trim()) chronicle(draft, pick.fact);
        SG.triggers.run(pack, draft, events, { kind: 'command' });
        return { state: draft, events: events };
    }

    SG.engine = { start: start, apply: apply, applyOption: applyOption };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 5: Run the engine test and watch it pass**

Run: `node scripts/test-aura-saga-engine.mjs`
Expected output:

```
PASS start emits the place, its description and the start beat
PASS a valid move enters the place and plays its beat
PASS an unknown exit is refused and the state stays unchanged
PASS look describes the place again
PASS a cost is paid and refused at the minimum
PASS take gives the item and the thing disappears through its when
PASS a use case with an item and look cases
PASS a story verb advances the phase and a phase window becomes due
PASS a closed place is refused with its closed key
PASS talk mode offers topics, drops a once topic and leaves
PASS a beat with choices limits the list and a choice writes a record
PASS slot put, remove and full
PASS a rule fires once and a second rule ends the story
PASS an enter window is due once and applyOption plays it
PASS apply never mutates its input state
PASS triggers and engine pass the core scan
ok 16 checks in <ms> ms
```

- [ ] **Step 6: Re-run the commands suite, which now also loads `engine.js` and `triggers.js`**

Run: `node scripts/test-aura-saga-commands.mjs`
Expected: the same 11 `PASS` lines as in Task 6 Step 5, then `ok 11 checks in <ms> ms`.

- [ ] **Step 7: Commit**

```
git add ui/js/desktop/apps/aura-saga/triggers.js ui/js/desktop/apps/aura-saga/engine.js scripts/test-aura-saga-engine.mjs
git diff --cached --name-only
```

Expected list (if other paths show up, another session staged them: leave them alone and commit with the explicit paths below):

```
scripts/test-aura-saga-engine.mjs
ui/js/desktop/apps/aura-saga/engine.js
ui/js/desktop/apps/aura-saga/triggers.js
```

```
git commit -m "feat(aura-saga): triggers and the pure turn engine" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/js/desktop/apps/aura-saga/triggers.js ui/js/desktop/apps/aura-saga/engine.js scripts/test-aura-saga-engine.mjs
```


---

## Part C — Lexicon, parser, director, AI validation (Tasks 8–10)

### Task 8: Lexicon sources, `lexicon.js`, `parser.js`, golden phrases

**Files:**
- Create: `assets/aura-saga/lexicon/de.json`
- Create: `assets/aura-saga/lexicon/en.json`
- Create: `assets/aura-saga/lexicon/ja.json`
- Create: `assets/aura-saga/parser-golden/de.json`
- Create: `assets/aura-saga/parser-golden/en.json`
- Create: `assets/aura-saga/parser-golden/ja.json`
- Create: `ui/js/desktop/apps/aura-saga/lexicon.js`
- Create: `ui/js/desktop/apps/aura-saga/parser.js`
- Test: `scripts/test-aura-saga-parser.mjs`

- [ ] **Step 1: Write the lexicon sources**

`assets/aura-saga/lexicon/de.json`

```json
{
  "saga.lex.mode": "space",
  "saga.lex.verb.look": "schau|schaue|schauen|sieh|siehe|sehen|betrachte|betrachten|untersuche|untersuchen|prüfe|prüfen|lies|lese|lesen|guck|gucke|begutachte|mustere|inspiziere|anschauen|ansehen",
  "saga.lex.verb.take": "nimm|nehme|nehmen|hol|hole|holen|greif|greife|pack|packe|heb|hebe|aufheben|sammle|sammel|einstecken|schnapp|schnappe",
  "saga.lex.verb.use": "benutze|benutzen|benütze|verwende|verwenden|nutze|nutzen|gebrauche|öffne|öffnen|schließ|schließe|schliesse|zieh|ziehe|drück|drücke|läut|läute|läuten|bediene|probiere",
  "saga.lex.verb.talk": "rede|reden|sprich|spreche|sprechen|frag|frage|fragen|grüß|grüße|gruesse|unterhalte|plaudere|plauder|ruf|rufe|sag|sage",
  "saga.lex.verb.give": "gib|gebe|geben|überreiche|überreichen|reich|reiche|biete|anbieten|schenke|schenken|übergib|übergebe",
  "saga.lex.go": "geh|gehe|gehen|lauf|laufe|laufen|renn|renne|wander|wandere|spazier|spaziere|kletter|klettere|steig|steige|betritt|betrete|tritt|fahr|fahre|eile|schleich|schleiche|begib dich|bewege dich|richtung",
  "saga.lex.dir.n": "norden|nord|n|nördlich|nordwärts",
  "saga.lex.dir.ne": "nordosten|nordost|no|nordöstlich",
  "saga.lex.dir.e": "osten|ost|o|östlich|ostwärts",
  "saga.lex.dir.se": "südosten|südost|südöstlich",
  "saga.lex.dir.s": "süden|süd|s|südlich|südwärts",
  "saga.lex.dir.sw": "südwesten|südwest|sw|südwestlich",
  "saga.lex.dir.w": "westen|west|w|westlich|westwärts",
  "saga.lex.dir.nw": "nordwesten|nordwest|nw|nordwestlich",
  "saga.lex.dir.up": "hoch|hinauf|rauf|herauf|oben|aufwärts|empor",
  "saga.lex.dir.down": "runter|hinunter|herunter|hinab|herab|unten|abwärts",
  "saga.lex.dir.in": "hinein|rein|herein|drinnen|innen",
  "saga.lex.dir.out": "hinaus|raus|heraus|draußen|draussen|außen|aussen",
  "saga.lex.look_around": "schau dich um|sieh dich um|guck dich um|schau umher|sieh umher|umschauen|umsehen|wo bin ich|beschreibe|umgebung",
  "saga.lex.leave": "tschüss|tschüs|tschau|ciao|auf wiedersehen|wiedersehen|lebewohl|leb wohl|bye|ende|beenden|genug|verabschieden",
  "saga.lex.stop": "der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines|zu|zum|zur|nach|in|im|ins|an|am|ans|auf|aufs|mit|und|bei|beim|von|vom|aus|über|unter|hin|her|dann|bitte|mal|doch|ja|nur|da|dort|hier|mir|mich|dir|mein|meine|meinen|meinem|sein|seine|seinen|ihm|ihn|ihr|es|etwas|kurz|genau|noch|nochmal|ich|man|wieder|gegen|durch|vor|hinter|neben",
  "saga.lex.suffix": "e|en|n|s|es|er|em|ern|st|t|et"
}
```

`assets/aura-saga/lexicon/en.json`

```json
{
  "saga.lex.mode": "space",
  "saga.lex.verb.look": "look|l|examine|x|inspect|check|read|view|see|study|observe|search|watch|peek|regard",
  "saga.lex.verb.take": "take|get|grab|pick up|pick|collect|snatch|pocket|lift|fetch|acquire",
  "saga.lex.verb.use": "use|apply|open|unlock|ring|push|pull|turn|operate|try|employ|activate|strike",
  "saga.lex.verb.talk": "talk|speak|ask|chat|greet|address|say|tell|hail|converse|question",
  "saga.lex.verb.give": "give|offer|hand|hand over|present|pass|show|donate",
  "saga.lex.go": "go|walk|run|move|head|climb|travel|step|enter|proceed|wander|stroll|hurry|sneak|sail|cross",
  "saga.lex.dir.n": "north|n|northward|northwards|northern",
  "saga.lex.dir.ne": "northeast|north east|ne",
  "saga.lex.dir.e": "east|e|eastward|eastwards|eastern",
  "saga.lex.dir.se": "southeast|south east|se",
  "saga.lex.dir.s": "south|s|southward|southwards|southern",
  "saga.lex.dir.sw": "southwest|south west|sw",
  "saga.lex.dir.w": "west|w|westward|westwards|western",
  "saga.lex.dir.nw": "northwest|north west|nw",
  "saga.lex.dir.up": "up|u|upward|upwards|upstairs|above",
  "saga.lex.dir.down": "down|d|downward|downwards|downstairs|below",
  "saga.lex.dir.in": "in|inside|inward|indoors",
  "saga.lex.dir.out": "out|outside|outward|outdoors",
  "saga.lex.look_around": "look around|where am i|survey|describe|surroundings|take a look",
  "saga.lex.leave": "bye|goodbye|good bye|farewell|leave|end|stop|done|quit|exit|later|see you|enough|nothing else",
  "saga.lex.stop": "the|a|an|to|at|on|onto|into|with|from|of|for|by|please|then|and|my|your|his|her|its|this|that|these|those|some|toward|towards|again|now|just|me|him|it|about|over|there|here",
  "saga.lex.suffix": "s|es|ed|ing"
}
```

`assets/aura-saga/lexicon/ja.json`

```json
{
  "saga.lex.mode": "nospace",
  "saga.lex.verb.look": "見る|みる|見て|みて|見|調べる|しらべる|調べて|しらべて|眺める|ながめる|観察する|観察|確かめる|読む|よむ",
  "saga.lex.verb.take": "取る|とる|取って|とって|拾う|ひろう|拾って|ひろって|手に取る|持つ|もつ|持って|もって|掴む|つかむ|もらう",
  "saga.lex.verb.use": "使う|つかう|使って|つかって|開ける|あける|開けて|あけて|鳴らす|ならす|鳴らして|押す|おす|引く|ひく|回す|まわす|試す|ためす",
  "saga.lex.verb.talk": "話す|はなす|話して|はなして|話しかける|はなしかける|聞く|きく|尋ねる|たずねる|喋る|しゃべる|挨拶|あいさつ|呼ぶ|よぶ",
  "saga.lex.verb.give": "渡す|わたす|渡して|わたして|あげる|あげて|与える|あたえる|差し出す|さしだす|見せる|みせる|やる",
  "saga.lex.go": "行く|いく|行って|いって|進む|すすむ|進んで|すすんで|歩く|あるく|向かう|むかう|向かって|むかって|移動|いどう|乗る|のる|乗って|のって|戻る|もどる|走る|はしる",
  "saga.lex.dir.n": "北|北側|北方|ノース",
  "saga.lex.dir.ne": "北東|ほくとう",
  "saga.lex.dir.e": "東|ひがし|東側",
  "saga.lex.dir.se": "南東|なんとう",
  "saga.lex.dir.s": "南|みなみ|南側",
  "saga.lex.dir.sw": "南西|なんせい",
  "saga.lex.dir.w": "西|西側",
  "saga.lex.dir.nw": "北西|ほくせい",
  "saga.lex.dir.up": "上|うえ|登る|のぼる|上る|上がる|あがる",
  "saga.lex.dir.down": "下|降りる|おりる|下りる|下る|くだる",
  "saga.lex.dir.in": "中|内|入る|はいる",
  "saga.lex.dir.out": "外|そと|出る|でる",
  "saga.lex.look_around": "見回す|みまわす|見渡す|みわたす|見まわす|辺りを見る|あたりを見る|周りを見る|まわりを見る|ここはどこ|周囲を見る|周囲",
  "saga.lex.leave": "さようなら|さよなら|じゃあね|じゃあまた|またね|失礼します|失礼|しつれい|もういい|終わり|おわり|バイバイ|ばいばい|別れる",
  "saga.lex.stop": "を|に|へ|で|と|の|は|が|も|から|まで|より|ね|よ|な|だ|です|ます|ください|下さい|して|する|しよう|この|その|あの|それ|これ|あれ|ちょっと|さん",
  "saga.lex.suffix": ""
}
```

- [ ] **Step 2: Write the golden phrase files**

`assets/aura-saga/parser-golden/de.json`

```json
{
  "scene": {
    "commands": [
      { "id": "go:n", "verb": "go", "dir": "n", "to": "haus", "enabled": true },
      { "id": "go:down", "verb": "go", "dir": "down", "to": "ufer", "enabled": true },
      { "id": "go:boat", "verb": "go", "dir": "boat", "to": "kahn", "cost": { "watches": 1 }, "enabled": false },
      { "id": "look", "verb": "look", "enabled": true },
      { "id": "look:glocke", "verb": "look", "target": "glocke", "kind": "thing", "enabled": true },
      { "id": "look:glocke_klein", "verb": "look", "target": "glocke_klein", "kind": "thing", "enabled": true },
      { "id": "look:kiste", "verb": "look", "target": "kiste", "kind": "thing", "enabled": true },
      { "id": "look:faehrmann", "verb": "look", "target": "faehrmann", "kind": "person", "enabled": true },
      { "id": "look:schluessel", "verb": "look", "target": "schluessel", "kind": "item", "enabled": true },
      { "id": "take:glocke_klein", "verb": "take", "target": "glocke_klein", "kind": "thing", "enabled": true },
      { "id": "use:glocke", "verb": "use", "target": "glocke", "kind": "thing", "enabled": true },
      { "id": "use:kiste>schluessel", "verb": "use", "target": "kiste", "kind": "thing", "with": "schluessel", "enabled": true },
      { "id": "talk:faehrmann", "verb": "talk", "target": "faehrmann", "kind": "person", "enabled": true },
      { "id": "give:faehrmann>schluessel", "verb": "give", "target": "faehrmann", "kind": "person", "with": "schluessel", "enabled": true },
      { "id": "pfeifen", "verb": "pfeifen", "enabled": true }
    ],
    "names": [
      { "kind": "exit", "id": "n", "names": ["Haus", "Fährhaus"] },
      { "kind": "exit", "id": "down", "names": ["Ufer", "Leiter"] },
      { "kind": "exit", "id": "boat", "names": ["Boot", "Kahn"] },
      { "kind": "thing", "id": "glocke", "names": ["Glocke", "große Glocke"] },
      { "kind": "thing", "id": "glocke_klein", "names": ["kleine Glocke", "Glöckchen", "Glocke"] },
      { "kind": "thing", "id": "kiste", "names": ["Kiste", "Truhe"] },
      { "kind": "person", "id": "faehrmann", "names": ["Fährmann", "Fährmeister|Schiffer"] },
      { "kind": "item", "id": "schluessel", "names": ["Schlüssel", "Eisenschlüssel"] },
      { "kind": "verb", "id": "pfeifen", "names": ["pfeifen", "pfeife|pfeif"] },
      { "kind": "thing", "id": "mond", "names": ["Mond"] }
    ]
  },
  "talk": {
    "commands": [
      { "id": "topic:wetter", "verb": "topic", "topic": "wetter", "enabled": true },
      { "id": "topic:fahrt", "verb": "topic", "topic": "fahrt", "cost": { "watches": 1 }, "enabled": true },
      { "id": "topic:preis", "verb": "topic", "topic": "preis", "enabled": true },
      { "id": "leave", "verb": "leave", "enabled": true }
    ],
    "names": [
      { "kind": "topic", "id": "wetter", "names": ["das Wetter"] },
      { "kind": "topic", "id": "fahrt", "names": ["die Überfahrt"] },
      { "kind": "topic", "id": "preis", "names": ["der Preis der Fahrt"] }
    ]
  },
  "phrases": [
    { "in": "n", "one": "go:n" },
    { "in": "norden", "one": "go:n" },
    { "in": "Geh nach NORDEN!", "one": "go:n" },
    { "in": "gehe nach norden", "one": "go:n" },
    { "in": "lauf noerdlich", "one": "go:n" },
    { "in": "hinunter", "one": "go:down" },
    { "in": "klettere runter", "one": "go:down" },
    { "in": "geh die leiter hinunter", "one": "go:down" },
    { "in": "geh ins haus", "one": "go:n" },
    { "in": "geh zum fährhaus", "one": "go:n" },
    { "in": "zum ufer", "one": "go:down" },
    { "in": "steig ins boot", "one": "go:boat" },
    { "in": "kahn", "one": "go:boat" },
    { "in": "schau dich um", "one": "look" },
    { "in": "wo bin ich", "one": "look" },
    { "in": "schau", "one": "look" },
    { "in": "untersuche die kiste", "one": "look:kiste" },
    { "in": "betrachte die Truhe", "one": "look:kiste" },
    { "in": "sieh dir den fährmann an", "one": "look:faehrmann" },
    { "in": "untersuche den schlüssel", "one": "look:schluessel" },
    { "in": "nimm das glöckchen", "one": "take:glocke_klein" },
    { "in": "hole die kleine Glocke", "one": "take:glocke_klein" },
    { "in": "läute die glocke", "one": "use:glocke" },
    { "in": "laeute die große glocke", "one": "use:glocke" },
    { "in": "benutze den schlüssel mit der kiste", "one": "use:kiste>schluessel" },
    { "in": "öffne die kiste mit dem schlüssel", "one": "use:kiste>schluessel" },
    { "in": "oeffne die truhe mit dem schluessel", "one": "use:kiste>schluessel" },
    { "in": "rede mit dem fährmann", "one": "talk:faehrmann" },
    { "in": "sprich mit dem faehrmann", "one": "talk:faehrmann" },
    { "in": "frage den schiffer", "one": "talk:faehrmann" },
    { "in": "gib dem fährmann den schlüssel", "one": "give:faehrmann>schluessel" },
    { "in": "gib den schlüssel dem fährmann", "one": "give:faehrmann>schluessel" },
    { "in": "ueberreiche dem faehrmann den schluessel", "one": "give:faehrmann>schluessel" },
    { "in": "fährmann", "one": "talk:faehrmann" },
    { "in": "des fährmanns", "one": "talk:faehrmann" },
    { "in": "truhe", "one": "look:kiste" },
    { "in": "schlüssel", "one": "look:schluessel" },
    { "in": "pfeifen", "one": "pfeifen" },
    { "in": "pfeif ein lied", "one": "pfeifen" },
    { "in": "glocke", "many": ["look:glocke", "look:glocke_klein"] },
    { "in": "schau die glocken an", "many": ["look:glocke", "look:glocke_klein"] },
    { "in": "tanze", "none": true },
    { "in": "nimm den mond", "none": true },
    { "in": "geh nach osten", "none": true },
    { "scene": "talk", "in": "das wetter", "one": "topic:wetter" },
    { "scene": "talk", "in": "überfahrt", "one": "topic:fahrt" },
    { "scene": "talk", "in": "erzähl mir vom wetter", "one": "topic:wetter" },
    { "scene": "talk", "in": "2", "one": "topic:fahrt" },
    { "scene": "talk", "in": "tschüss", "one": "leave" },
    { "scene": "talk", "in": "auf wiedersehen", "one": "leave" },
    { "scene": "talk", "in": "wetter und preis der fahrt", "many": ["topic:wetter", "topic:preis"] },
    { "scene": "talk", "in": "tanze", "none": true }
  ]
}
```

`assets/aura-saga/parser-golden/en.json`

```json
{
  "scene": {
    "commands": [
      { "id": "go:n", "verb": "go", "dir": "n", "to": "haus", "enabled": true },
      { "id": "go:down", "verb": "go", "dir": "down", "to": "ufer", "enabled": true },
      { "id": "go:boat", "verb": "go", "dir": "boat", "to": "kahn", "cost": { "watches": 1 }, "enabled": false },
      { "id": "look", "verb": "look", "enabled": true },
      { "id": "look:glocke", "verb": "look", "target": "glocke", "kind": "thing", "enabled": true },
      { "id": "look:glocke_klein", "verb": "look", "target": "glocke_klein", "kind": "thing", "enabled": true },
      { "id": "look:kiste", "verb": "look", "target": "kiste", "kind": "thing", "enabled": true },
      { "id": "look:faehrmann", "verb": "look", "target": "faehrmann", "kind": "person", "enabled": true },
      { "id": "look:schluessel", "verb": "look", "target": "schluessel", "kind": "item", "enabled": true },
      { "id": "take:glocke_klein", "verb": "take", "target": "glocke_klein", "kind": "thing", "enabled": true },
      { "id": "use:glocke", "verb": "use", "target": "glocke", "kind": "thing", "enabled": true },
      { "id": "use:kiste>schluessel", "verb": "use", "target": "kiste", "kind": "thing", "with": "schluessel", "enabled": true },
      { "id": "talk:faehrmann", "verb": "talk", "target": "faehrmann", "kind": "person", "enabled": true },
      { "id": "give:faehrmann>schluessel", "verb": "give", "target": "faehrmann", "kind": "person", "with": "schluessel", "enabled": true },
      { "id": "pfeifen", "verb": "pfeifen", "enabled": true }
    ],
    "names": [
      { "kind": "exit", "id": "n", "names": ["house", "ferry house"] },
      { "kind": "exit", "id": "down", "names": ["bank", "ladder|shore"] },
      { "kind": "exit", "id": "boat", "names": ["boat", "skiff"] },
      { "kind": "thing", "id": "glocke", "names": ["bell", "big bell"] },
      { "kind": "thing", "id": "glocke_klein", "names": ["small bell", "little bell|handbell", "bell"] },
      { "kind": "thing", "id": "kiste", "names": ["chest", "box|crate"] },
      { "kind": "person", "id": "faehrmann", "names": ["ferryman", "boatman"] },
      { "kind": "item", "id": "schluessel", "names": ["key", "iron key"] },
      { "kind": "verb", "id": "pfeifen", "names": ["whistle"] },
      { "kind": "thing", "id": "mond", "names": ["moon"] }
    ]
  },
  "talk": {
    "commands": [
      { "id": "topic:wetter", "verb": "topic", "topic": "wetter", "enabled": true },
      { "id": "topic:fahrt", "verb": "topic", "topic": "fahrt", "cost": { "watches": 1 }, "enabled": true },
      { "id": "topic:preis", "verb": "topic", "topic": "preis", "enabled": true },
      { "id": "leave", "verb": "leave", "enabled": true }
    ],
    "names": [
      { "kind": "topic", "id": "wetter", "names": ["The weather"] },
      { "kind": "topic", "id": "fahrt", "names": ["The crossing"] },
      { "kind": "topic", "id": "preis", "names": ["The fare"] }
    ]
  },
  "phrases": [
    { "in": "n", "one": "go:n" },
    { "in": "north", "one": "go:n" },
    { "in": "go north", "one": "go:n" },
    { "in": "Walk NORTH.", "one": "go:n" },
    { "in": "d", "one": "go:down" },
    { "in": "climb down the ladder", "one": "go:down" },
    { "in": "go to the house", "one": "go:n" },
    { "in": "enter the ferry house", "one": "go:n" },
    { "in": "go to the boat", "one": "go:boat" },
    { "in": "skiff", "one": "go:boat" },
    { "in": "look around", "one": "look" },
    { "in": "where am i", "one": "look" },
    { "in": "look", "one": "look" },
    { "in": "examine the chest", "one": "look:kiste" },
    { "in": "x box", "one": "look:kiste" },
    { "in": "look at the ferryman", "one": "look:faehrmann" },
    { "in": "take a look at the crate", "one": "look:kiste" },
    { "in": "take the small bell", "one": "take:glocke_klein" },
    { "in": "pick up the handbell", "one": "take:glocke_klein" },
    { "in": "ring the big bell", "one": "use:glocke" },
    { "in": "use the key on the chest", "one": "use:kiste>schluessel" },
    { "in": "open the crate with the iron key", "one": "use:kiste>schluessel" },
    { "in": "talk to the boatman", "one": "talk:faehrmann" },
    { "in": "give the key to the ferryman", "one": "give:faehrmann>schluessel" },
    { "in": "hand the ferryman the key", "one": "give:faehrmann>schluessel" },
    { "in": "ferryman", "one": "talk:faehrmann" },
    { "in": "keys", "one": "look:schluessel" },
    { "in": "whistle", "one": "pfeifen" },
    { "in": "bell", "many": ["look:glocke", "look:glocke_klein"] },
    { "in": "examine bells", "many": ["look:glocke", "look:glocke_klein"] },
    { "in": "dance", "none": true },
    { "in": "take the moon", "none": true },
    { "in": "go east", "none": true },
    { "scene": "talk", "in": "weather", "one": "topic:wetter" },
    { "scene": "talk", "in": "tell me about the crossing", "one": "topic:fahrt" },
    { "scene": "talk", "in": "2", "one": "topic:fahrt" },
    { "scene": "talk", "in": "bye", "one": "leave" },
    { "scene": "talk", "in": "good bye", "one": "leave" },
    { "scene": "talk", "in": "weather and fare", "many": ["topic:wetter", "topic:preis"] },
    { "scene": "talk", "in": "sing", "none": true }
  ]
}
```

`assets/aura-saga/parser-golden/ja.json`

```json
{
  "scene": {
    "commands": [
      { "id": "go:n", "verb": "go", "dir": "n", "to": "haus", "enabled": true },
      { "id": "go:down", "verb": "go", "dir": "down", "to": "ufer", "enabled": true },
      { "id": "go:boat", "verb": "go", "dir": "boat", "to": "kahn", "cost": { "watches": 1 }, "enabled": false },
      { "id": "look", "verb": "look", "enabled": true },
      { "id": "look:glocke", "verb": "look", "target": "glocke", "kind": "thing", "enabled": true },
      { "id": "look:glocke_klein", "verb": "look", "target": "glocke_klein", "kind": "thing", "enabled": true },
      { "id": "look:kiste", "verb": "look", "target": "kiste", "kind": "thing", "enabled": true },
      { "id": "look:faehrmann", "verb": "look", "target": "faehrmann", "kind": "person", "enabled": true },
      { "id": "look:schluessel", "verb": "look", "target": "schluessel", "kind": "item", "enabled": true },
      { "id": "take:glocke_klein", "verb": "take", "target": "glocke_klein", "kind": "thing", "enabled": true },
      { "id": "use:glocke", "verb": "use", "target": "glocke", "kind": "thing", "enabled": true },
      { "id": "use:kiste>schluessel", "verb": "use", "target": "kiste", "kind": "thing", "with": "schluessel", "enabled": true },
      { "id": "talk:faehrmann", "verb": "talk", "target": "faehrmann", "kind": "person", "enabled": true },
      { "id": "give:faehrmann>schluessel", "verb": "give", "target": "faehrmann", "kind": "person", "with": "schluessel", "enabled": true },
      { "id": "pfeifen", "verb": "pfeifen", "enabled": true }
    ],
    "names": [
      { "kind": "exit", "id": "n", "names": ["家", "渡し小屋", "小屋"] },
      { "kind": "exit", "id": "down", "names": ["岸", "はしご|梯子"] },
      { "kind": "exit", "id": "boat", "names": ["舟", "小舟", "ボート"] },
      { "kind": "thing", "id": "glocke", "names": ["鐘", "大きい鐘|大きな鐘"] },
      { "kind": "thing", "id": "glocke_klein", "names": ["小さい鐘|小さな鐘", "鈴", "鐘"] },
      { "kind": "thing", "id": "kiste", "names": ["箱", "木箱", "はこ"] },
      { "kind": "person", "id": "faehrmann", "names": ["渡し守", "わたしもり", "船頭"] },
      { "kind": "item", "id": "schluessel", "names": ["鍵", "かぎ"] },
      { "kind": "verb", "id": "pfeifen", "names": ["口笛", "くちぶえ", "口笛を吹く"] },
      { "kind": "thing", "id": "mond", "names": ["月"] }
    ]
  },
  "talk": {
    "commands": [
      { "id": "topic:wetter", "verb": "topic", "topic": "wetter", "enabled": true },
      { "id": "topic:fahrt", "verb": "topic", "topic": "fahrt", "cost": { "watches": 1 }, "enabled": true },
      { "id": "topic:preis", "verb": "topic", "topic": "preis", "enabled": true },
      { "id": "leave", "verb": "leave", "enabled": true }
    ],
    "names": [
      { "kind": "topic", "id": "wetter", "names": ["天気"] },
      { "kind": "topic", "id": "fahrt", "names": ["渡河"] },
      { "kind": "topic", "id": "preis", "names": ["運賃"] }
    ]
  },
  "phrases": [
    { "in": "北", "one": "go:n" },
    { "in": "北へ行く", "one": "go:n" },
    { "in": "北に進む", "one": "go:n" },
    { "in": "下へ降りる", "one": "go:down" },
    { "in": "おりる", "one": "go:down" },
    { "in": "家に入る", "one": "go:n" },
    { "in": "渡し小屋へ行く", "one": "go:n" },
    { "in": "岸へ行く", "one": "go:down" },
    { "in": "舟に乗る", "one": "go:boat" },
    { "in": "ﾎﾞｰﾄ", "one": "go:boat" },
    { "in": "見回す", "one": "look" },
    { "in": "辺りを見る", "one": "look" },
    { "in": "ここはどこ", "one": "look" },
    { "in": "箱を調べる", "one": "look:kiste" },
    { "in": "木箱を見る", "one": "look:kiste" },
    { "in": "渡し守を見る", "one": "look:faehrmann" },
    { "in": "鍵を調べる", "one": "look:schluessel" },
    { "in": "小さい鐘を取る", "one": "take:glocke_klein" },
    { "in": "鈴を拾う", "one": "take:glocke_klein" },
    { "in": "大きな鐘を鳴らす", "one": "use:glocke" },
    { "in": "鍵で箱を開ける", "one": "use:kiste>schluessel" },
    { "in": "箱を鍵で開ける", "one": "use:kiste>schluessel" },
    { "in": "渡し守と話す", "one": "talk:faehrmann" },
    { "in": "わたしもりにかぎをわたす", "one": "give:faehrmann>schluessel" },
    { "in": "船頭に鍵を渡す", "one": "give:faehrmann>schluessel" },
    { "in": "渡し守", "one": "talk:faehrmann" },
    { "in": "ねえ、渡し守さん、ちょっといいですか", "one": "talk:faehrmann" },
    { "in": "口笛を吹く", "one": "pfeifen" },
    { "in": "くちぶえ", "one": "pfeifen" },
    { "in": "鐘", "many": ["look:glocke", "look:glocke_klein"] },
    { "in": "踊る", "none": true },
    { "in": "月を取る", "none": true },
    { "in": "東へ行く", "none": true },
    { "scene": "talk", "in": "天気", "one": "topic:wetter" },
    { "scene": "talk", "in": "渡河について教えて", "one": "topic:fahrt" },
    { "scene": "talk", "in": "２", "one": "topic:fahrt" },
    { "scene": "talk", "in": "さようなら", "one": "leave" },
    { "scene": "talk", "in": "天気と運賃", "many": ["topic:wetter", "topic:preis"] },
    { "scene": "talk", "in": "歌う", "none": true }
  ]
}
```

- [ ] **Step 3: Write the failing test `scripts/test-aura-saga-parser.mjs`**

```js
// AuraSaga parser suite: lexicon build, normalisation and the golden phrases of de, en and ja.
import assert from 'node:assert/strict';
import { loadCore, check, summary, readJson } from './aura-saga-test-kit.mjs';

const SG = loadCore(['lexicon', 'parser']);
const plain = (v) => JSON.parse(JSON.stringify(v));
const LOCALES = ['de', 'en', 'ja'];
const MIN = { de: 40, en: 25, ja: 25 };
const lexOf = (locale) => SG.lexicon.build(locale, readJson(`assets/aura-saga/lexicon/${locale}.json`));
const goldenOf = (locale) => readJson(`assets/aura-saga/parser-golden/${locale}.json`);

function expected(p) {
    if (p.one) return { kind: 'one', id: p.one };
    if (p.many) return { kind: 'many', ids: p.many };
    return { kind: 'none' };
}

for (const locale of LOCALES) {
    await check(`golden phrases ${locale}`, () => {
        const lex = lexOf(locale);
        const golden = goldenOf(locale);
        assert.ok(golden.phrases.length >= MIN[locale], `${locale}: only ${golden.phrases.length} phrases`);
        for (const p of golden.phrases) {
            const sceneName = p.scene || 'scene';
            const scene = golden[sceneName];
            const got = plain(SG.parser.parse(p.in, lex, scene.commands, scene.names));
            assert.deepEqual(got, expected(p), `${locale} [${sceneName}] "${p.in}"`);
        }
    });
}

await check('normalise folds case, width, punctuation and spaces', () => {
    const de = lexOf('de');
    const ja = lexOf('ja');
    assert.equal(SG.lexicon.normalise('  Geh  nach NORDEN!!  Große Äpfel, Ｆｕｌｌ… ', de), 'geh nach norden große äpfel full');
    assert.equal(SG.lexicon.normalise('「北へ　行く」', ja), '北へ 行く');
    assert.equal(de.mode, 'space');
    assert.equal(ja.mode, 'nospace');
    assert.ok(de.dirs.n.includes('norden'));
    assert.ok(de.go.includes('begib dich'));
});

await check('nospace matching finds a name inside a Japanese sentence', () => {
    const golden = goldenOf('ja');
    const got = plain(SG.parser.parse('ねえ、渡し守さん、ちょっといいですか', lexOf('ja'), golden.scene.commands, golden.scene.names));
    assert.deepEqual(got, { kind: 'one', id: 'talk:faehrmann' });
});

await check('parser returns only ids from the command list', () => {
    const extra = ['', '   ', '!!!', 'n s e w', 'geh geh geh', 'glocke kiste schlüssel fährmann', '鐘箱鍵渡し守', 'give key bell chest', '0', '1', '99'];
    for (const locale of LOCALES) {
        const lex = lexOf(locale);
        const golden = goldenOf(locale);
        const inputs = golden.phrases.map((p) => p.in).concat(extra);
        for (const sceneName of ['scene', 'talk']) {
            const scene = golden[sceneName];
            for (const commands of [scene.commands, scene.commands.filter((c, i) => i % 2 === 0)]) {
                const ids = new Set(commands.map((c) => c.id));
                for (const input of inputs) {
                    const r = plain(SG.parser.parse(input, lex, commands, scene.names));
                    const got = r.kind === 'one' ? [r.id] : (r.kind === 'many' ? r.ids : []);
                    assert.ok(['one', 'many', 'none'].includes(r.kind), `${locale}: "${input}" kind ${r.kind}`);
                    if (r.kind === 'many') assert.ok(got.length >= 2 && got.length <= 4, `${locale}: "${input}" many ${got.length}`);
                    for (const id of got) assert.ok(ids.has(id), `${locale} ${sceneName}: "${input}" gave ${id}`);
                }
            }
        }
    }
});

summary();
```

- [ ] **Step 4: Run the test and see it fail**

Run: `node scripts/test-aura-saga-parser.mjs`
Expected: exit code 1 and no `PASS` line. `loadCore(['lexicon', 'parser'])` throws because `ui/js/desktop/apps/aura-saga/lexicon.js` does not exist yet (the kit's missing-module error names `lexicon`).

- [ ] **Step 5: Write `ui/js/desktop/apps/aura-saga/lexicon.js`**

```js
/* AuraSaga lexicon: per-locale input normalisation and the parser word tables. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const PREFIX = 'saga.lex.';
    const BASE_VERBS = ['look', 'take', 'use', 'talk', 'give'];
    const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'up', 'down', 'in', 'out'];
    const PUNCT = /[\p{P}\p{S}]+/gu;
    const SPACES = /\s+/gu;

    // NFKC (folds full-width and half-width forms), lower case, punctuation and symbols to spaces,
    // whitespace collapsed and trimmed. Umlauts and the sharp s stay; the parser compares ae/oe/ue itself.
    function normalise(text, lex) {
        if (typeof text !== 'string') return '';
        return text.normalize('NFKC').toLowerCase().replace(PUNCT, ' ').replace(SPACES, ' ').trim();
    }

    function words(table, key) {
        const raw = table && typeof table[PREFIX + key] === 'string' ? table[PREFIX + key] : '';
        const out = [];
        raw.split('|').forEach(function (part) {
            const w = normalise(part);
            if (w && out.indexOf(w) < 0) out.push(w);
        });
        return out;
    }

    function build(locale, table) {
        const verbs = {};
        const dirs = {};
        (Array.isArray(SG.BASE_VERBS) ? SG.BASE_VERBS : BASE_VERBS).forEach(function (v) {
            verbs[v] = words(table, 'verb.' + v);
        });
        (Array.isArray(SG.DIRS) ? SG.DIRS : DIRS).forEach(function (d) {
            dirs[d] = words(table, 'dir.' + d);
        });
        return {
            locale: String(locale || ''),
            mode: table && table[PREFIX + 'mode'] === 'nospace' ? 'nospace' : 'space',
            verbs: verbs,
            go: words(table, 'go'),
            dirs: dirs,
            lookAround: words(table, 'look_around'),
            leave: words(table, 'leave'),
            stop: words(table, 'stop'),
            suffix: words(table, 'suffix')
        };
    }

    SG.lexicon = { build: build, normalise: normalise };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 6: Write `ui/js/desktop/apps/aura-saga/parser.js`**

```js
/* AuraSaga parser: deterministic free text to one command, up to four candidates or none. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MAX_MANY = 4;
    const MIN_STEM = 3;
    const FOLD = { 'ä': 'ae', 'ö': 'oe', 'ü': 'ue' };

    function none() {
        return { kind: 'none' };
    }

    function fold(s) {
        return s.replace(/[äöü]/g, function (c) { return FOLD[c]; });
    }

    function context(lex) {
        const space = lex.mode !== 'nospace';
        const stop = Object.create(null);
        (lex.stop || []).forEach(function (w) { stop[space ? fold(w) : w] = true; });
        const suffix = (lex.suffix || []).map(fold).filter(Boolean);
        return { space: space, stop: stop, suffix: suffix };
    }

    // Space mode: folded words without stopwords (all words when nothing else is left).
    // Nospace mode: single characters; particles are dropped by the matching pass below.
    function units(ctx, text) {
        if (!ctx.space) return Array.from(text.replace(/ /g, ''));
        const all = fold(text).split(' ').filter(Boolean);
        const kept = all.filter(function (w) { return !ctx.stop[w]; });
        return kept.length ? kept : all;
    }

    // A unit matches a word exactly or, in space mode, as the word plus one listed ending.
    function same(ctx, unit, word) {
        if (unit === word) return true;
        if (!ctx.space || word.length < MIN_STEM || unit.length <= word.length || unit.indexOf(word) !== 0) return false;
        return ctx.suffix.indexOf(unit.slice(word.length)) >= 0;
    }

    function alts(list) {
        const out = [];
        (Array.isArray(list) ? list : []).forEach(function (s) {
            String(s).split('|').forEach(function (part) {
                const w = SG.lexicon.normalise(part);
                if (w) out.push(w);
            });
        });
        return out;
    }

    // Longest match first over unused units. Phrases with the same text share one span; a tag of
    // null (a nospace particle) consumes its units without producing a hit.
    function scan(ctx, input, phrases) {
        const groups = Object.create(null);
        const order = [];
        phrases.forEach(function (p) {
            const u = units(ctx, p.text);
            if (!u.length) return;
            const key = u.join(' ');
            let g = groups[key];
            if (!g) {
                g = groups[key] = { units: u, size: key.length, tags: [], real: false };
                order.push(g);
            }
            g.tags.push(p.tag);
            if (p.tag) g.real = true;
        });
        order.sort(function (a, b) {
            return (b.units.length - a.units.length) || (b.size - a.size) || ((b.real ? 1 : 0) - (a.real ? 1 : 0));
        });
        const used = input.map(function () { return false; });
        const hits = [];
        order.forEach(function (g) {
            const n = g.units.length;
            for (let i = 0; i + n <= input.length; i += 1) {
                let ok = true;
                for (let j = 0; ok && j < n; j += 1) ok = !used[i + j] && same(ctx, input[i + j], g.units[j]);
                if (!ok) continue;
                for (let j = 0; j < n; j += 1) used[i + j] = true;
                g.tags.forEach(function (tag) { if (tag) hits.push({ tag: tag, at: i }); });
                i += n - 1;
            }
        });
        return hits.sort(function (a, b) { return a.at - b.at; });
    }

    function refs(commands) {
        const r = { thing: Object.create(null), person: Object.create(null), item: Object.create(null),
            exit: Object.create(null), verb: Object.create(null) };
        commands.forEach(function (c) {
            if (c.verb === 'go' && typeof c.dir === 'string') r.exit[c.dir] = true;
            if (typeof c.target === 'string' && r[c.kind] && c.kind !== 'exit' && c.kind !== 'verb') r[c.kind][c.target] = true;
            if (typeof c.with === 'string') r.item[c.with] = true;
            if (typeof c.verb === 'string') r.verb[c.verb] = true;
        });
        return r;
    }

    function phrases(lex, commands, names) {
        const out = [];
        function add(list, tag) {
            (list || []).forEach(function (w) { out.push({ text: w, tag: tag }); });
        }
        add(lex.lookAround, { type: 'around' });
        Object.keys(lex.verbs || {}).forEach(function (v) { add(lex.verbs[v], { type: 'verb', id: v }); });
        add(lex.go, { type: 'go' });
        Object.keys(lex.dirs || {}).forEach(function (d) { add(lex.dirs[d], { type: 'exit', id: d }); });
        const r = refs(commands);
        names.forEach(function (n) {
            if (!n || typeof n.id !== 'string') return;
            if (n.kind === 'verb' && r.verb[n.id]) add(alts(n.names), { type: 'verb', id: n.id });
            else if (n.kind === 'exit' && r.exit[n.id]) add(alts(n.names), { type: 'exit', id: n.id });
            else if ((n.kind === 'thing' || n.kind === 'person' || n.kind === 'item') && r[n.kind][n.id]) {
                add(alts(n.names), { type: 'ent', kind: n.kind, id: n.id });
            }
        });
        if (lex.mode === 'nospace') add(lex.stop, null);
        return out;
    }

    function resultOf(ids, commands) {
        const want = Object.create(null);
        ids.forEach(function (id) { want[id] = true; });
        const found = [];
        commands.forEach(function (c) {
            if (want[c.id] && found.indexOf(c.id) < 0) found.push(c.id);
        });
        if (found.length === 1) return { kind: 'one', id: found[0] };
        if (found.length >= 2 && found.length <= MAX_MANY) return { kind: 'many', ids: found };
        return none();
    }

    function resolve(hits, commands) {
        const known = Object.create(null);
        commands.forEach(function (c) { known[c.id] = true; });
        let around = false;
        let go = false;
        const verbs = [];
        const exits = [];
        const ents = [];
        hits.forEach(function (h) {
            const t = h.tag;
            if (t.type === 'around') around = true;
            else if (t.type === 'go') go = true;
            else if (t.type === 'verb') { if (verbs.indexOf(t.id) < 0) verbs.push(t.id); }
            else if (t.type === 'exit') { if (exits.indexOf(t.id) < 0) exits.push(t.id); }
            else if (!ents.some(function (e) { return e.kind === t.kind && e.id === t.id; })) ents.push(t);
        });
        const want = [];
        if (around && !ents.length) {
            want.push('look');
        } else if (verbs.length) {
            verbs.forEach(function (v) {
                if (!ents.length) { want.push(v); return; }
                const pairs = [];
                ents.forEach(function (a) {
                    ents.forEach(function (b) {
                        const id = v + ':' + a.id + '>' + b.id;
                        if (a !== b && known[id]) pairs.push(id);
                    });
                });
                if (pairs.length) pairs.forEach(function (id) { want.push(id); });
                else ents.forEach(function (e) { want.push(v + ':' + e.id); });
            });
        } else if (exits.length) {
            exits.forEach(function (d) { want.push('go:' + d); });
        } else if (!go) {
            ents.forEach(function (e) { want.push((e.kind === 'person' ? 'talk:' : 'look:') + e.id); });
        }
        return resultOf(want, commands);
    }

    function isChoiceList(commands) {
        return commands.every(function (c) {
            return c.id === 'leave' || c.id.indexOf('topic:') === 0 || c.id.indexOf('choose:') === 0;
        });
    }

    function labelsOf(commands, names) {
        const out = [];
        commands.forEach(function (c) {
            if (c.id === 'leave') return;
            const kind = c.id.indexOf('topic:') === 0 ? 'topic' : 'choice';
            const key = c.id.slice(c.id.indexOf(':') + 1);
            names.forEach(function (n) {
                if (n && n.kind === kind && (n.id === key || n.id === c.id)) {
                    alts(n.names).forEach(function (text) { out.push({ id: c.id, text: text }); });
                }
            });
        });
        return out;
    }

    function containsAll(ctx, input, flat, text) {
        if (!ctx.space) {
            return text.split(' ').filter(Boolean).every(function (part) { return flat.indexOf(part) >= 0; });
        }
        return units(ctx, text).every(function (w) {
            return input.some(function (u) { return same(ctx, u, w); });
        });
    }

    // Talk mode or a waiting beat: exact label, label words contained, bare number, leave words.
    function parseChoice(ctx, text, lex, commands, names) {
        const picks = commands.filter(function (c) { return c.id !== 'leave'; });
        const labels = labelsOf(commands, names);
        const input = units(ctx, text);
        const glue = ctx.space ? ' ' : '';
        const flat = input.join(glue);
        let ids = labels.filter(function (l) { return units(ctx, l.text).join(glue) === flat; })
            .map(function (l) { return l.id; });
        if (ids.length) return resultOf(ids, commands);
        ids = labels.filter(function (l) { return containsAll(ctx, input, flat, l.text); })
            .map(function (l) { return l.id; });
        if (ids.length) return resultOf(ids, commands);
        if (/^[0-9]+$/.test(text)) {
            const n = parseInt(text, 10);
            return n >= 1 && n <= picks.length ? { kind: 'one', id: picks[n - 1].id } : none();
        }
        const canLeave = commands.some(function (c) { return c.id === 'leave'; });
        const bye = (lex.leave || []).map(function (w) { return { text: w, tag: { type: 'leave' } }; });
        if (canLeave && scan(ctx, input, bye).length) return { kind: 'one', id: 'leave' };
        return none();
    }

    function parse(input, lex, commands, names) {
        const list = (Array.isArray(commands) ? commands : []).filter(function (c) {
            return c && typeof c.id === 'string' && c.id;
        });
        if (!lex || !list.length || typeof input !== 'string') return none();
        const text = SG.lexicon.normalise(input, lex);
        if (!text) return none();
        const ctx = context(lex);
        const nameList = Array.isArray(names) ? names : [];
        if (isChoiceList(list)) return parseChoice(ctx, text, lex, list, nameList);
        return resolve(scan(ctx, units(ctx, text), phrases(lex, list, nameList)), list);
    }

    SG.parser = { parse: parse };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 7: Run the test and see it pass**

Run: `node scripts/test-aura-saga-parser.mjs`
Expected:
```
PASS golden phrases de
PASS golden phrases en
PASS golden phrases ja
PASS normalise folds case, width, punctuation and spaces
PASS nospace matching finds a name inside a Japanese sentence
PASS parser returns only ids from the command list
ok 6 checks in <ms> ms
```

- [ ] **Step 8: Commit**

```
git add assets/aura-saga/lexicon/de.json assets/aura-saga/lexicon/en.json assets/aura-saga/lexicon/ja.json assets/aura-saga/parser-golden/de.json assets/aura-saga/parser-golden/en.json assets/aura-saga/parser-golden/ja.json scripts/test-aura-saga-parser.mjs ui/js/desktop/apps/aura-saga/lexicon.js ui/js/desktop/apps/aura-saga/parser.js
git diff --cached --name-only
```
Expected list:
```
assets/aura-saga/lexicon/de.json
assets/aura-saga/lexicon/en.json
assets/aura-saga/lexicon/ja.json
assets/aura-saga/parser-golden/de.json
assets/aura-saga/parser-golden/en.json
assets/aura-saga/parser-golden/ja.json
scripts/test-aura-saga-parser.mjs
ui/js/desktop/apps/aura-saga/lexicon.js
ui/js/desktop/apps/aura-saga/parser.js
```
```
git commit -m "feat(aura-saga): lexicon sources, deterministic parser and golden phrases" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- assets/aura-saga/lexicon/de.json assets/aura-saga/lexicon/en.json assets/aura-saga/lexicon/ja.json assets/aura-saga/parser-golden/de.json assets/aura-saga/parser-golden/en.json assets/aura-saga/parser-golden/ja.json scripts/test-aura-saga-parser.mjs ui/js/desktop/apps/aura-saga/lexicon.js ui/js/desktop/apps/aura-saga/parser.js
```

### Task 9: `director.js`

**Files:**
- Create: `ui/js/desktop/apps/aura-saga/director.js`
- Test: `scripts/test-aura-saga-director.mjs`

- [ ] **Step 1: Write the failing test `scripts/test-aura-saga-director.mjs`**

```js
// AuraSaga director suite: near windows, staleness hash, cache, request plan, fallback pick, breaker, chronicle.
import assert from 'node:assert/strict';
import { loadCore, check, summary } from './aura-saga-test-kit.mjs';

const SG = loadCore(['pack', 'rules', 'world', 'state', 'triggers', 'director']);
const plain = (v) => JSON.parse(JSON.stringify(v));

// Four places in a line: d - a - b - c. The enter window waits at c, two exits from the start a.
const FILES = {
    story: {
        v: 1, id: 'dirfix', sourceLocale: 'de', start: { place: 'a' },
        meters: { mut: { min: 0, max: 5, start: 0, hud: 'counter' } },
        chapters: [{ id: 'abend', phases: ['tag', 'nacht'] }],
        endings: ['ende']
    },
    places: {
        d: { exits: { e: { to: 'a' } } },
        a: { exits: { w: { to: 'd' }, e: { to: 'b' } } },
        b: { exits: { w: { to: 'a' }, e: { to: 'c' } } },
        c: { exits: { w: { to: 'b' } } }
    },
    things: {}, people: {}, dialogue: {}, beats: {}, rules: [],
    windows: {
        ankunft: {
            trigger: 'enter', at: ['c'], reads: ['meter:mut', 'flag:offen'],
            fallbacks: [{ id: 'a', lines: 1 }, { id: 'b', lines: 1 }]
        },
        traum: {
            trigger: 'phase', when: { phase: 'nacht' }, instances: 2, reads: ['phase'],
            fallbacks: [{ id: 'eins', lines: 1 }, { id: 'zwei', lines: 1 }, { id: 'drei', lines: 1, when: { flag: 'mond' } }]
        }
    },
    ai: {
        tone: 'still', world: [], persons: {}, secrets: [],
        windows: { ankunft: { purpose: 'Ankunft am Ende des Wegs', brief: 'kurz' }, traum: { purpose: 'Ein Traum', brief: 'kurz' } }
    }
};
const pack = SG.pack.build(FILES);
const base = plain(SG.state.initial(pack, 'director-seed'));
function edit(fn) {
    const s = JSON.parse(JSON.stringify(base));
    fn(s);
    return s;
}

await check('near lists windows up to two exits away', () => {
    assert.deepEqual(plain(SG.director.near(pack, base)), [{ id: 'ankunft', instance: 1 }, { id: 'traum', instance: 1 }]);
    assert.deepEqual(plain(SG.director.near(pack, edit((s) => { s.place = 'd'; }))), [{ id: 'traum', instance: 1 }]);
    const later = edit((s) => { s.windows.ankunft = { played: 1, last: 0 }; s.phase = 1; });
    assert.deepEqual(plain(SG.director.near(pack, later)), [{ id: 'traum', instance: 1 }]);
});

await check('inputsHash follows only the declared reads', () => {
    const h = SG.director.inputsHash(pack, base, 'ankunft');
    assert.match(h, /^[0-9a-f]{8}$/);
    assert.notEqual(SG.director.inputsHash(pack, edit((s) => { s.meters.mut = 2; }), 'ankunft'), h);
    assert.notEqual(SG.director.inputsHash(pack, edit((s) => { s.flags.offen = true; }), 'ankunft'), h);
    assert.notEqual(SG.director.inputsHash(pack, edit((s) => { s.chronicle.push('Ein Fakt'); }), 'ankunft'), h);
    assert.equal(SG.director.inputsHash(pack, edit((s) => { s.flags.anders = true; s.place = 'b'; }), 'ankunft'), h);
});

await check('cache put, take, eviction and drop', () => {
    const c = SG.director.createCache(2);
    c.put('k|1', 'eins');
    c.put('k|2', 'zwei');
    c.put('k|3', 'drei');
    assert.equal(c.size(), 2);
    assert.equal(c.has('k|1'), false);
    assert.equal(c.take('k|2'), 'zwei');
    assert.equal(c.has('k|2'), false);
    assert.equal(c.take('k|2'), null);
    c.put('x|1', 'x');
    assert.equal(c.drop('k|'), 1);
    assert.equal(c.size(), 1);
    const d = SG.director.createCache();
    for (let i = 0; i < 9; i += 1) d.put('w|' + i, i);
    assert.equal(d.size(), 8);
    assert.equal(d.has('w|0'), false);
});

await check('plan keeps two requests at most and skips cached and outstanding keys', () => {
    const cache = SG.director.createCache();
    const first = plain(SG.director.plan(pack, base, cache, 'de', []));
    assert.deepEqual(first.map((r) => r.window), ['ankunft', 'traum']);
    assert.equal(first[0].instance, 1);
    assert.equal(first[0].key, 'dirfix|ankunft|1|de|' + SG.director.inputsHash(pack, base, 'ankunft'));
    assert.equal(first[0].key, SG.director.cacheKey(pack, 'ankunft', 1, 'de', first[0].hash));
    assert.deepEqual(plain(SG.director.plan(pack, base, cache, 'de', ['x', 'y'])), []);
    assert.deepEqual(plain(SG.director.plan(pack, base, cache, 'de', [first[0].key])).map((r) => r.window), ['traum']);
    cache.put(first[1].key, { paragraphs: ['Traum'] });
    assert.deepEqual(plain(SG.director.plan(pack, base, cache, 'de', [])).map((r) => r.window), ['ankunft']);
    assert.equal(cache.has(first[1].key), true);
});

await check('plan drops a stale cached result and asks again', () => {
    const cache = SG.director.createCache();
    const old = plain(SG.director.plan(pack, base, cache, 'de', []))[0];
    const other = 'dirfix|ankunft|1|en|' + old.hash;
    cache.put(old.key, { paragraphs: ['alt'] });
    cache.put(other, { paragraphs: ['old'] });
    const next = plain(SG.director.plan(pack, edit((s) => { s.meters.mut = 3; }), cache, 'de', []));
    assert.equal(cache.has(old.key), false);
    assert.equal(cache.has(other), true);
    assert.equal(next[0].window, 'ankunft');
    assert.notEqual(next[0].hash, old.hash);
});

await check('pickFallback prefers unseen fallbacks, honours when and is seeded', () => {
    const pick = (s) => SG.director.pickFallback(pack, s, 'traum').id;
    const first = pick(base);
    assert.ok(['eins', 'zwei'].includes(first));
    assert.equal(pick(base), first);
    assert.equal(pick(edit((s) => { s.seen['fallback:traum.eins'] = true; })), 'zwei');
    const bothSeen = (s) => { s.seen['fallback:traum.eins'] = true; s.seen['fallback:traum.zwei'] = true; };
    assert.ok(['eins', 'zwei'].includes(pick(edit(bothSeen))));
    assert.equal(pick(edit((s) => { bothSeen(s); s.flags.mond = true; })), 'drei');
    assert.equal(SG.director.pickFallback(pack, base, 'gibtsnicht'), null);
});

await check('breaker opens after three failures in a row', () => {
    const b = SG.director.createBreaker();
    b.fail();
    b.fail();
    assert.equal(b.isOpen(), false);
    b.fail();
    assert.equal(b.isOpen(), true);
    b.ok();
    assert.equal(b.isOpen(), true);
    const c = SG.director.createBreaker(3);
    c.fail();
    c.fail();
    c.ok();
    c.fail();
    c.fail();
    assert.equal(c.isOpen(), false);
});

await check('chronicle trims, cuts and keeps the last 12', () => {
    const draft = { chronicle: [] };
    for (let i = 1; i <= 14; i += 1) SG.director.chronicle(draft, ' Tatsache ' + i + ' ');
    assert.equal(draft.chronicle.length, 12);
    assert.equal(draft.chronicle[0], 'Tatsache 3');
    assert.equal(draft.chronicle[11], 'Tatsache 14');
    SG.director.chronicle(draft, 'x'.repeat(200));
    SG.director.chronicle(draft, '   ');
    SG.director.chronicle(draft, 42);
    SG.director.chronicle(draft, null);
    assert.equal(draft.chronicle.length, 12);
    assert.equal(draft.chronicle[11], 'x'.repeat(140));
    const empty = {};
    SG.director.chronicle(empty, 'eins');
    assert.deepEqual(plain(empty.chronicle), ['eins']);
});

summary();
```

- [ ] **Step 2: Run the test and see it fail**

Run: `node scripts/test-aura-saga-director.mjs`
Expected: exit code 1 and no `PASS` line. `loadCore([... 'director'])` throws because `ui/js/desktop/apps/aura-saga/director.js` does not exist yet (the kit's missing-module error names `director`).

- [ ] **Step 3: Write `ui/js/desktop/apps/aura-saga/director.js`**

```js
/* AuraSaga director: AI window planning, staleness hash, result cache, fallback pick, breaker and chronicle. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const NEAR_EXITS = 2;
    const MAX_OUTSTANDING = 2;
    const CACHE_DEFAULT = 8;
    const BREAKER_DEFAULT = 3;
    const CHRONICLE_MAX = 12;
    const FACT_MAX = 140;

    function own(obj, key) {
        return !!obj && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function windowOf(pack, id) {
        return pack && own(pack.windows, id) ? pack.windows[id] : null;
    }

    function progress(state, id) {
        const rec = own(state.windows, id) ? state.windows[id] : null;
        return {
            played: rec && rec.played > 0 ? rec.played : 0,
            last: rec && typeof rec.last === 'number' ? rec.last : 0
        };
    }

    // True when the next phase change enters the last phase of the current chapter.
    function lastButOne(pack, state) {
        const chapter = pack.story.chapters[state.chapter];
        const phases = chapter && Array.isArray(chapter.phases) ? chapter.phases : [];
        return phases.length >= 2 && state.phase === phases.length - 2;
    }

    function dueNow(pack, state, id) {
        if (!SG.triggers || typeof SG.triggers.windowsDue !== 'function') return false;
        return SG.triggers.windowsDue(pack, state, { kind: 'enter' }).some(function (d) { return d.id === id; });
    }

    function near(pack, state) {
        const out = [];
        Object.keys(pack.windows).forEach(function (id) {
            const w = pack.windows[id];
            const rec = progress(state, id);
            if (rec.played >= w.instances) return;
            if (rec.played > 0 && state.turns - rec.last < w.cooldown) return;
            const holds = SG.rules.test(pack, state, w.when);
            if (w.trigger === 'phase') {
                if (holds || lastButOne(pack, state)) out.push({ id: id, instance: rec.played + 1 });
                return;
            }
            if (w.trigger !== 'enter' || !holds) return;
            if (SG.world.distance(pack, state, state.place, w.at, NEAR_EXITS) > NEAR_EXITS) return;
            if (w.at.indexOf(state.place) >= 0 && !dueNow(pack, state, id)) return;
            out.push({ id: id, instance: rec.played + 1 });
        });
        return out;
    }

    function readValue(state, ref) {
        const cut = ref.indexOf(':');
        const kind = cut < 0 ? ref : ref.slice(0, cut);
        const id = cut < 0 ? '' : ref.slice(cut + 1);
        function pick(obj) { return own(obj, id) ? obj[id] : null; }
        switch (kind) {
        case 'meter': return pick(state.meters);
        case 'flag': return !!pick(state.flags);
        case 'slot': return pick(state.slots) || [];
        case 'set': return pick(state.sets) || [];
        case 'record': return pick(state.records);
        case 'item': return (state.items || []).indexOf(id) >= 0;
        case 'place': return state.place;
        case 'chapter': return state.chapter;
        case 'phase': return state.phase;
        default: return null;
        }
    }

    function inputsHash(pack, state, windowId) {
        const w = windowOf(pack, windowId);
        const reads = w ? w.reads : [];
        const values = reads.map(function (ref) { return [String(ref), readValue(state, String(ref))]; });
        const text = SG.util.stableStringify({ chronicle: (state.chronicle || []).length, reads: values });
        return ('00000000' + (SG.rng.hash32(text) >>> 0).toString(16)).slice(-8);
    }

    function cacheKey(pack, windowId, instance, locale, hash) {
        return [pack.id, windowId, instance, locale, hash].join('|');
    }

    function createCache(max) {
        const cap = Number.isInteger(max) && max > 0 ? max : CACHE_DEFAULT;
        const map = new Map();
        return {
            put: function (key, value) {
                const k = String(key);
                if (map.has(k)) map.delete(k);
                map.set(k, value);
                while (map.size > cap) map.delete(map.keys().next().value);
            },
            take: function (key) {
                const k = String(key);
                if (!map.has(k)) return null;
                const value = map.get(k);
                map.delete(k);
                return value;
            },
            has: function (key) {
                return map.has(String(key));
            },
            drop: function (prefix) {
                const p = String(prefix);
                let n = 0;
                Array.from(map.keys()).forEach(function (k) {
                    if (k.indexOf(p) === 0) {
                        map.delete(k);
                        n += 1;
                    }
                });
                return n;
            },
            size: function () {
                return map.size;
            }
        };
    }

    function pickFallback(pack, state, windowId) {
        const w = windowOf(pack, windowId);
        if (!w) return null;
        const usable = w.fallbacks.filter(function (f) { return SG.rules.test(pack, state, f.when); });
        if (!usable.length) return null;
        const seen = state.seen || {};
        const fresh = usable.filter(function (f) { return !seen['fallback:' + windowId + '.' + f.id]; });
        const pool = fresh.length ? fresh : usable;
        return SG.rng.fromSeed(state.seed, 'fallback', windowId, progress(state, windowId).played).pick(pool);
    }

    function createBreaker(limit) {
        const cap = Number.isInteger(limit) && limit > 0 ? limit : BREAKER_DEFAULT;
        let fails = 0;
        let open = false;
        return {
            ok: function () { fails = 0; },
            fail: function () {
                fails += 1;
                if (fails >= cap) open = true;
            },
            isOpen: function () { return open; }
        };
    }

    // Works on a draft: appends one trimmed fact of at most 140 characters and keeps the last 12.
    function chronicle(draft, fact) {
        if (!draft || typeof fact !== 'string') return draft;
        const text = Array.from(fact.trim()).slice(0, FACT_MAX).join('').trim();
        if (!text) return draft;
        const list = Array.isArray(draft.chronicle) ? draft.chronicle : [];
        list.push(text);
        while (list.length > CHRONICLE_MAX) list.shift();
        draft.chronicle = list;
        return draft;
    }

    // Requests to start now. For every near entry, cached results of the same story, id, instance and
    // locale with another hash are dropped first, so a changed input never plays a stale text.
    function plan(pack, state, cache, locale, outstanding) {
        const busy = Array.isArray(outstanding) ? outstanding : [];
        const out = [];
        near(pack, state).forEach(function (n) {
            const hash = inputsHash(pack, state, n.id);
            const key = cacheKey(pack, n.id, n.instance, locale, hash);
            const had = cache.has(key);
            const keep = had ? cache.take(key) : null;
            cache.drop(cacheKey(pack, n.id, n.instance, locale, ''));
            if (had) {
                cache.put(key, keep);
                return;
            }
            if (busy.indexOf(key) >= 0) return;
            if (busy.length + out.length >= MAX_OUTSTANDING) return;
            out.push({ window: n.id, instance: n.instance, hash: hash, key: key });
        });
        return out;
    }

    SG.director = {
        near: near, inputsHash: inputsHash, cacheKey: cacheKey, createCache: createCache,
        pickFallback: pickFallback, createBreaker: createBreaker, chronicle: chronicle, plan: plan
    };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Run the test and see it pass**

Run: `node scripts/test-aura-saga-director.mjs`
Expected:
```
PASS near lists windows up to two exits away
PASS inputsHash follows only the declared reads
PASS cache put, take, eviction and drop
PASS plan keeps two requests at most and skips cached and outstanding keys
PASS plan drops a stale cached result and asks again
PASS pickFallback prefers unseen fallbacks, honours when and is seeded
PASS breaker opens after three failures in a row
PASS chronicle trims, cuts and keeps the last 12
ok 8 checks in <ms> ms
```

- [ ] **Step 5: Commit**

```
git add scripts/test-aura-saga-director.mjs ui/js/desktop/apps/aura-saga/director.js
git diff --cached --name-only
```
Expected list:
```
scripts/test-aura-saga-director.mjs
ui/js/desktop/apps/aura-saga/director.js
```
```
git commit -m "feat(aura-saga): AI director planning, cache, fallback pick, breaker and chronicle" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/test-aura-saga-director.mjs ui/js/desktop/apps/aura-saga/director.js
```

### Task 10: `ai-validate.js`

**Files:**
- Create: `ui/js/desktop/apps/aura-saga/ai-validate.js`
- Test: `scripts/test-aura-saga-validate.mjs`

- [ ] **Step 1: Write the failing test `scripts/test-aura-saga-validate.mjs`**

```js
// AuraSaga AI validation suite: window and talk payloads against the pack whitelists, script check per locale.
import assert from 'node:assert/strict';
import { loadCore, check, summary } from './aura-saga-test-kit.mjs';

const SG = loadCore(['pack', 'text', 'ai-validate']);
const plain = (v) => JSON.parse(JSON.stringify(v));

const FILES = {
    story: {
        v: 1, id: 'valfix', sourceLocale: 'de', start: { place: 'steg' },
        meters: { mut: { min: 0, max: 5, start: 0, hud: 'pips' } },
        chapters: [{ id: 'abend', phases: ['tag'] }],
        endings: ['ende'],
        grades: { nacht: { tint: '#1a2a4a', mode: 'multiply', amount: 0.55, vignette: 0.35 } }
    },
    places: { steg: { image: 'steg', people: ['faehrmann', 'kind'] } },
    things: {},
    people: { faehrmann: { dialogue: 'faehrmann', ai: 'faehrmann' }, kind: { dialogue: 'kind' } },
    dialogue: {
        faehrmann: { greet: [{ say: 'erst' }], topics: [{ id: 'fahrt', lines: 1 }] },
        kind: { greet: [{ say: 'erst' }], topics: [] }
    },
    beats: {}, rules: [],
    windows: {
        begegnung: {
            trigger: 'enter', at: ['steg'], images: ['steg'], sprites: ['reiher'],
            bundles: { mut: [{ add: { mut: 1 } }] },
            fallbacks: [{ id: 'a', lines: 1 }, { id: 'b', lines: 1 }]
        }
    },
    ai: {
        tone: 'ruhig', world: [], secrets: [],
        persons: {
            faehrmann: {
                persona: 'Ein wortkarger Fährmann.', knows: [], topics: ['fahrt'],
                talkBundles: { vertrauen: [{ add: { mut: 1 } }] }, fragments: {}
            }
        },
        windows: { begegnung: { purpose: 'Erste Begegnung', brief: 'kurz' } }
    }
};
const pack = SG.pack.build(FILES);

const GOOD = {
    paragraphs: ['  Der Nebel hebt sich über dem Steg.  ', 'Der Fährmann nickt dir zu.'],
    image: ' steg ',
    sprites: [{ sheet: 'reiher', clip: 'idle', slot: 'links', z: 9 }],
    grade: 'nacht',
    options: [{ label: ' Mitgehen ', bundle: 'mut' }, { label: 'Bleiben' }],
    fact: ' Der Fährmann hat genickt. ',
    extra: 'weg'
};

const GOOD_TALK = { reply: '  Die Fahrt kostet eine Münze.  ', mood: 'warm', topic: 'fahrt', bundle: 'vertrauen', end: false, extra: 1 };

function expectOneError(r, sub, label) {
    assert.equal(r.ok, false, label);
    assert.equal(r.errors.length, 1, `${label}: ${r.errors.join('; ')}`);
    assert.ok(r.errors[0].includes(sub), `${label}: "${r.errors[0]}" lacks "${sub}"`);
}

await check('window payload passes and is cleaned', () => {
    const r = plain(SG.aiValidate.window(pack, 'begegnung', GOOD, 'de'));
    assert.deepEqual(r, {
        ok: true,
        errors: [],
        value: {
            paragraphs: ['Der Nebel hebt sich über dem Steg.', 'Der Fährmann nickt dir zu.'],
            image: 'steg',
            sprites: [{ sheet: 'reiher', clip: 'idle', slot: 'links' }],
            grade: 'nacht',
            options: [{ label: 'Mitgehen', bundle: 'mut' }, { label: 'Bleiben' }],
            fact: 'Der Fährmann hat genickt.'
        }
    });
});

await check('window payload errors, one class at a time', () => {
    const cases = [
        ['gibtsnicht', {}, 'unknown window'],
        ['begegnung', { paragraphs: undefined }, 'paragraphs: missing or empty'],
        ['begegnung', { paragraphs: [] }, 'paragraphs: missing or empty'],
        ['begegnung', { paragraphs: ['Eins.', 'Zwei.', 'Drei.', 'Vier.', 'Fünf.'] }, 'paragraphs: more than 4'],
        ['begegnung', { paragraphs: ['Gut.', 42] }, 'not a string'],
        ['begegnung', { paragraphs: ['Erste Zeile\nzweite Zeile'] }, 'line break'],
        ['begegnung', { paragraphs: [Array(141).fill('Wort').join(' ')] }, 'words, limit 140'],
        ['begegnung', { image: 'mond' }, 'image: not allowed'],
        ['begegnung', { sprites: [{ sheet: 'krake', clip: 'idle' }] }, 'sheet not allowed'],
        ['begegnung', { grade: 'tag' }, 'grade: unknown'],
        ['begegnung', { options: [{ label: 'A' }, { label: 'B' }, { label: 'C' }] }, 'options: more than 2'],
        ['begegnung', { options: [{ label: '   ' }] }, 'empty label'],
        ['begegnung', { options: [{ label: 'L'.repeat(61) }] }, 'label longer than 60'],
        ['begegnung', { options: [{ label: 'Gehen', bundle: 'gold' }] }, 'bundle not allowed'],
        ['begegnung', { fact: 'F'.repeat(141) }, 'fact: longer than 140'],
        ['begegnung', { paragraphs: ['渡し守は待っている。'] }, 'script']
    ];
    for (const [id, change, sub] of cases) {
        expectOneError(plain(SG.aiValidate.window(pack, id, { ...GOOD, ...change }, 'de')), sub, `${id} ${sub}`);
    }
});

await check('talk payload passes and is cleaned', () => {
    const r = plain(SG.aiValidate.talk(pack, 'faehrmann', GOOD_TALK, 'de'));
    assert.deepEqual(r, {
        ok: true,
        errors: [],
        value: { reply: 'Die Fahrt kostet eine Münze.', mood: 'warm', topic: 'fahrt', bundle: 'vertrauen', end: false }
    });
});

await check('talk payload errors, one class at a time', () => {
    const cases = [
        ['niemand', {}, 'unknown person'],
        ['kind', {}, 'has no ai'],
        ['faehrmann', { reply: undefined }, 'reply: missing or empty'],
        ['faehrmann', { reply: '   ' }, 'reply: missing or empty'],
        ['faehrmann', { reply: 'Erste Zeile\nzweite' }, 'reply: line break'],
        ['faehrmann', { reply: Array(81).fill('Wort').join(' ') }, 'reply: 81 words'],
        ['faehrmann', { mood: 'happy' }, 'mood: unknown'],
        ['faehrmann', { topic: 'wetter' }, 'topic: not allowed'],
        ['faehrmann', { bundle: 'gold' }, 'bundle: not allowed'],
        ['faehrmann', { reply: 'ただの日本語です。' }, 'script']
    ];
    for (const [id, change, sub] of cases) {
        expectOneError(plain(SG.aiValidate.talk(pack, id, { ...GOOD_TALK, ...change }, 'de')), sub, `${id} ${sub}`);
    }
});

await check('scriptOk per writing system', () => {
    const samples = {
        de: ['Der Fährmann wartet am Steg.', 'Der Fährmann 渡し守は待っている'],
        ja: ['渡し守は待っている。', 'The ferryman waits.'],
        zh: ['摆渡人在等待。', 'わたしもりはまっている'],
        el: ['Ο βαρκάρης περιμένει.', 'The ferryman waits.'],
        hi: ['नाविक प्रतीक्षा कर रहा है।', 'The ferryman waits.']
    };
    for (const [locale, [good, bad]] of Object.entries(samples)) {
        assert.equal(SG.aiValidate.scriptOk(good, locale), true, `${locale} good`);
        assert.equal(SG.aiValidate.scriptOk(bad, locale), false, `${locale} bad`);
    }
});

summary();
```

- [ ] **Step 2: Run the test and see it fail**

Run: `node scripts/test-aura-saga-validate.mjs`
Expected: exit code 1 and no `PASS` line. `loadCore([... 'ai-validate'])` throws because `ui/js/desktop/apps/aura-saga/ai-validate.js` does not exist yet (the kit's missing-module error names `ai-validate`).

- [ ] **Step 3: Write `ui/js/desktop/apps/aura-saga/ai-validate.js`**

```js
/* AuraSaga ai-validate: checks AI interlude and talk payloads against the pack whitelists. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MOODS = ['neutral', 'warm', 'cold', 'afraid', 'angry', 'sad'];
    const MAX_PARAGRAPHS = 4;
    const MAX_OPTIONS = 2;
    const MAX_LABEL = 60;
    const MAX_FACT = 140;
    const MAX_REPLY_WORDS = 80;
    const FOREIGN_SHARE = 0.2;
    const LINE_BREAK = /[\r\n\p{Zl}\p{Zp}]/u;
    const LETTERS = /\p{L}/gu;
    const LATIN = /\p{Script=Latin}/u;
    const HAN = /\p{Script=Han}/u;
    const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
    const GREEK = /\p{Script=Greek}/u;
    const DEVANAGARI = /\p{Script=Devanagari}/u;
    const FOREIGN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Devanagari}\p{Script=Greek}]/u;

    function own(obj, key) {
        return !!obj && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function isObj(v) {
        return !!v && typeof v === 'object' && !Array.isArray(v);
    }

    function given(v) {
        return v !== undefined && v !== null;
    }

    function trimmed(v) {
        return typeof v === 'string' ? v.trim() : null;
    }

    function charLength(s) {
        return Array.from(s).length;
    }

    function done(errors, value) {
        return { ok: errors.length === 0, errors: errors, value: value };
    }

    function scriptOk(text, locale) {
        if (typeof text !== 'string') return false;
        const lang = String(locale || '').toLowerCase().split(/[-_]/)[0];
        if (lang === 'ja') return JAPANESE.test(text);
        if (lang === 'zh') return HAN.test(text);
        if (lang === 'el') return GREEK.test(text);
        if (lang === 'hi') return DEVANAGARI.test(text);
        const letters = text.match(LETTERS) || [];
        if (!letters.some(function (c) { return LATIN.test(c); })) return false;
        const foreign = letters.filter(function (c) { return FOREIGN.test(c); }).length;
        return foreign <= letters.length * FOREIGN_SHARE;
    }

    function checkParagraphs(w, list, errors, value, texts) {
        if (!Array.isArray(list) || !list.length) {
            errors.push('paragraphs: missing or empty');
            return;
        }
        if (list.length > MAX_PARAGRAPHS) errors.push('paragraphs: more than ' + MAX_PARAGRAPHS);
        const clean = [];
        let count = 0;
        list.forEach(function (para, i) {
            const at = 'paragraphs[' + i + ']';
            const text = trimmed(para);
            if (text === null) { errors.push(at + ': not a string'); return; }
            if (!text) { errors.push(at + ': empty'); return; }
            if (LINE_BREAK.test(text)) errors.push(at + ': line break');
            count += SG.text.wordCount(text);
            clean.push(text);
            texts.push([at, text]);
        });
        if (count > w.maxWords) errors.push('paragraphs: ' + count + ' words, limit ' + w.maxWords);
        value.paragraphs = clean;
    }

    function checkSprites(w, list, errors, value) {
        if (!Array.isArray(list)) {
            errors.push('sprites: not a list');
            return;
        }
        const clean = [];
        list.forEach(function (s, i) {
            const sheet = isObj(s) ? trimmed(s.sheet) : null;
            if (sheet === null || w.sprites.indexOf(sheet) < 0) {
                errors.push('sprites[' + i + ']: sheet not allowed: ' + String(isObj(s) ? s.sheet : s));
                return;
            }
            const out = { sheet: sheet };
            const clip = trimmed(s.clip);
            if (clip) out.clip = clip;
            if (typeof s.slot === 'number' && Number.isFinite(s.slot)) out.slot = s.slot;
            else if (trimmed(s.slot)) out.slot = trimmed(s.slot);
            clean.push(out);
        });
        value.sprites = clean;
    }

    function checkOptions(w, list, errors, value, texts) {
        if (!Array.isArray(list)) {
            errors.push('options: not a list');
            return;
        }
        if (list.length > MAX_OPTIONS) errors.push('options: more than ' + MAX_OPTIONS);
        const clean = [];
        list.forEach(function (o, i) {
            const at = 'options[' + i + ']';
            const label = isObj(o) ? trimmed(o.label) : null;
            if (!label) { errors.push(at + ': empty label'); return; }
            if (charLength(label) > MAX_LABEL) { errors.push(at + ': label longer than ' + MAX_LABEL); return; }
            const out = { label: label };
            if (given(o.bundle)) {
                const id = trimmed(o.bundle);
                if (id === null || !own(w.bundles, id)) {
                    errors.push(at + ': bundle not allowed: ' + String(o.bundle));
                    return;
                }
                out.bundle = id;
            }
            clean.push(out);
            texts.push([at, label]);
        });
        value.options = clean;
    }

    function checkWindow(pack, windowId, payload, locale) {
        const w = pack && own(pack.windows, windowId) ? pack.windows[windowId] : null;
        if (!w) return done(['unknown window: ' + String(windowId)], {});
        const p = isObj(payload) ? payload : {};
        const errors = [];
        const value = {};
        const texts = [];
        checkParagraphs(w, p.paragraphs, errors, value, texts);
        if (given(p.image)) {
            const id = trimmed(p.image);
            if (id === null || w.images.indexOf(id) < 0) errors.push('image: not allowed: ' + String(p.image));
            else value.image = id;
        }
        if (given(p.sprites)) checkSprites(w, p.sprites, errors, value);
        if (given(p.grade)) {
            const id = trimmed(p.grade);
            const grades = pack.story ? pack.story.grades : null;
            if (id === null || !own(grades, id)) errors.push('grade: unknown: ' + String(p.grade));
            else value.grade = id;
        }
        if (given(p.options)) checkOptions(w, p.options, errors, value, texts);
        if (given(p.fact)) {
            const fact = trimmed(p.fact);
            if (fact === null) errors.push('fact: not a string');
            else if (charLength(fact) > MAX_FACT) errors.push('fact: longer than ' + MAX_FACT);
            else if (fact) {
                value.fact = fact;
                texts.push(['fact', fact]);
            }
        }
        texts.forEach(function (t) {
            if (!scriptOk(t[1], locale)) errors.push('script: ' + t[0] + ' does not fit locale ' + String(locale));
        });
        return done(errors, value);
    }

    function checkTalk(pack, personId, payload, locale) {
        const person = pack && own(pack.people, personId) ? pack.people[personId] : null;
        if (!person) return done(['unknown person: ' + String(personId)], {});
        if (!person.ai) return done(['person has no ai: ' + String(personId)], {});
        const persons = pack.ai ? pack.ai.persons : null;
        const persona = own(persons, person.ai) ? persons[person.ai] : null;
        if (!persona) return done(['persona missing: ' + String(person.ai)], {});
        const p = isObj(payload) ? payload : {};
        const errors = [];
        const value = {};
        const reply = trimmed(p.reply);
        if (!reply) {
            errors.push('reply: missing or empty');
        } else {
            if (LINE_BREAK.test(reply)) errors.push('reply: line break');
            const count = SG.text.wordCount(reply);
            if (count > MAX_REPLY_WORDS) errors.push('reply: ' + count + ' words, limit ' + MAX_REPLY_WORDS);
            if (!scriptOk(reply, locale)) errors.push('script: reply does not fit locale ' + String(locale));
            value.reply = reply;
        }
        if (given(p.mood)) {
            const mood = trimmed(p.mood);
            if (MOODS.indexOf(mood) < 0) errors.push('mood: unknown: ' + String(p.mood));
            else value.mood = mood;
        }
        if (given(p.topic)) {
            const topic = trimmed(p.topic);
            const topics = Array.isArray(persona.topics) ? persona.topics : [];
            if (topic === null || topics.indexOf(topic) < 0) errors.push('topic: not allowed: ' + String(p.topic));
            else value.topic = topic;
        }
        if (given(p.bundle)) {
            const bundle = trimmed(p.bundle);
            if (bundle === null || !own(persona.talkBundles, bundle)) errors.push('bundle: not allowed: ' + String(p.bundle));
            else value.bundle = bundle;
        }
        if (given(p.end)) value.end = p.end === true;
        return done(errors, value);
    }

    SG.aiValidate = { window: checkWindow, talk: checkTalk, scriptOk: scriptOk };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Run the test and see it pass**

Run: `node scripts/test-aura-saga-validate.mjs`
Expected:
```
PASS window payload passes and is cleaned
PASS window payload errors, one class at a time
PASS talk payload passes and is cleaned
PASS talk payload errors, one class at a time
PASS scriptOk per writing system
ok 5 checks in <ms> ms
```

- [ ] **Step 5: Commit**

```
git add scripts/test-aura-saga-validate.mjs ui/js/desktop/apps/aura-saga/ai-validate.js
git diff --cached --name-only
```
Expected list:
```
scripts/test-aura-saga-validate.mjs
ui/js/desktop/apps/aura-saga/ai-validate.js
```
```
git commit -m "feat(aura-saga): AI payload validation for interludes and talk" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/test-aura-saga-validate.mjs ui/js/desktop/apps/aura-saga/ai-validate.js
```


---

## Part D — Text compiler, the probe story, Go guard and guides (Tasks 11–13)

### Task 11: Markdown text compiler

**Files:**
- Create: `scripts/aura-saga-text.mjs`
- Test: `scripts/test-aura-saga-compile.mjs`

- [ ] **Step 1: Write the failing test `scripts/test-aura-saga-compile.mjs`**

```js
// AuraSaga text compiler suite: Markdown block rules, the four error classes, key prefixing and sorting, and the
// --check logic on a temporary story under os.tmpdir().
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, summary } from './aura-saga-test-kit.mjs';
import { parseMarkdown, compileStory, formatTable, writeOutput, checkOutput } from './aura-saga-text.mjs';

// A tiny story in a fresh temporary root: story.json (sourceLocale de) and the given Markdown files.
function tempStory(files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-saga-compile-'));
    const storyDir = path.join(root, 'ui', '3d', 'aura-saga', 'v1', 'tiny');
    fs.mkdirSync(storyDir, { recursive: true });
    fs.writeFileSync(path.join(storyDir, 'story.json'), JSON.stringify({ v: 1, id: 'tiny', sourceLocale: 'de' }));
    const textDir = path.join(root, 'assets', 'aura-saga', 'stories', 'tiny', 'text', 'de');
    fs.mkdirSync(textDir, { recursive: true });
    for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(textDir, name), body);
    return { root, textDir };
}

function removeRoot(root) {
    fs.rmSync(root, { recursive: true, force: true });
}

await check('parse: two paragraphs and a soft line break', () => {
    const src = '### place.steg.desc\n\nErste Zeile\nzweite Zeile.\n\n\nNeuer Absatz.\n\n';
    const { entries, errors } = parseMarkdown(src, 'a.md');
    assert.deepEqual(errors, []);
    assert.deepEqual(entries, [{ key: 'place.steg.desc', text: 'Erste Zeile zweite Zeile.\nNeuer Absatz.', line: 1 }]);
});

await check('parse: comments and structure headings are ignored', () => {
    const src = [
        '# Orte',
        '<!-- Kommentar vor dem ersten Schlüssel -->',
        '## Steg',
        '### a.b',
        'Text',
        '<!-- mitten im Absatz -->',
        'weiter',
        '## Nächster Abschnitt',
        '### c',
        'Zwei',
    ].join('\n');
    const { entries, errors } = parseMarkdown(src, 'a.md');
    assert.deepEqual(errors, []);
    assert.deepEqual(entries, [
        { key: 'a.b', text: 'Text weiter', line: 4 },
        { key: 'c', text: 'Zwei', line: 9 },
    ]);
});

await check('parse: text before the first key is an error', () => {
    const { entries, errors } = parseMarkdown('Streuner\n### a\nText', 'x.md');
    assert.equal(errors.length, 1);
    assert.match(errors[0], /^x\.md:1: text before the first key/);
    assert.deepEqual(entries.map((e) => e.key), ['a']);
});

await check('parse: an invalid key is an error', () => {
    const { entries, errors } = parseMarkdown('### Place.Steg\nText\n### ok\nJa', 'x.md');
    assert.equal(errors.length, 1);
    assert.match(errors[0], /^x\.md:1: invalid key/);
    assert.deepEqual(entries.map((e) => e.key), ['ok']);
});

await check('parse: an empty block is an error', () => {
    const { entries, errors } = parseMarkdown('### a\n\n<!-- nur ein Kommentar -->\n\n### b\nText', 'x.md');
    assert.equal(errors.length, 1);
    assert.match(errors[0], /^x\.md:1: empty block a/);
    assert.deepEqual(entries.map((e) => e.key), ['b']);
});

await check('compile: a duplicate key across files is an error', () => {
    const { root } = tempStory({ '01-a.md': '### a\nEins\n', '02-b.md': '### a\nZwei\n' });
    try {
        const result = compileStory('tiny', 'de', root);
        assert.equal(result.errors.length, 1);
        assert.match(result.errors[0], /02-b\.md:1: duplicate key a /);
        assert.match(result.errors[0], /01-a\.md:1/);
    } finally {
        removeRoot(root);
    }
});

await check('compile: keys are prefixed and sorted', () => {
    const { root } = tempStory({ '01-a.md': '### z.last\nZ\n\n### b\nB\n', '02-b.md': '### a.first\nA\n' });
    try {
        const result = compileStory('tiny', 'de', root);
        assert.deepEqual(result.errors, []);
        assert.deepEqual(Object.keys(result.table), ['saga.tiny.a.first', 'saga.tiny.b', 'saga.tiny.z.last']);
        const text = formatTable(result.table);
        assert.equal(text, '{\n  "saga.tiny.a.first": "A",\n  "saga.tiny.b": "B",\n  "saga.tiny.z.last": "Z"\n}\n');
        assert.equal(text.includes('\r'), false);
    } finally {
        removeRoot(root);
    }
});

await check('compile: the check sees a missing, a current and a stale file', () => {
    const { root, textDir } = tempStory({ '01-a.md': '### title\nDie Probe\n' });
    try {
        const first = compileStory('tiny', null, root);
        assert.deepEqual(first.errors, []);
        assert.equal(first.locale, 'de');
        assert.equal(path.relative(root, first.outPath).split(path.sep).join('/'), 'ui/lang/aura-saga/tiny/de.json');
        assert.match(checkOutput(first), /is missing/);
        writeOutput(first);
        assert.equal(checkOutput(first), null);
        assert.equal(checkOutput(compileStory('tiny', null, root)), null);
        fs.writeFileSync(path.join(textDir, '01-a.md'), '### title\nDie andere Probe\n');
        const second = compileStory('tiny', null, root);
        assert.deepEqual(second.errors, []);
        assert.match(checkOutput(second), /is out of date/);
    } finally {
        removeRoot(root);
    }
});

summary();
```

- [ ] **Step 2: Run the test and see it fail**

Run: `node scripts/test-aura-saga-compile.mjs`
Expected: no `PASS` line; Node stops with `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…\scripts\aura-saga-text.mjs' imported from …\scripts\test-aura-saga-compile.mjs`, because the compiler does not exist yet. Exit code 1.

- [ ] **Step 3: Write `scripts/aura-saga-text.mjs`**

```js
// AuraSaga text compiler: Markdown story sources -> flat locale JSON.
// Usage: node scripts/aura-saga-text.mjs <story> [--locale <code>] [--check] [--root <dir>]
// Reads every *.md under <root>/assets/aura-saga/stories/<story>/text/<locale>/ in file-name order and writes
// <root>/ui/lang/aura-saga/<story>/<locale>.json: keys saga.<story>.<key>, sorted, 2-space JSON, LF, final newline.
// The default locale is the story's sourceLocale from <root>/ui/3d/aura-saga/v1/<story>/story.json.
// --check writes nothing and exits 1 when the file on disk is missing or differs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KEY_RE = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;

const STORY_RE = /^[a-z][a-z0-9_]{0,39}$/;
const LOCALE_RE = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/;
// A Markdown ATX heading: one to six '#', then whitespace and the title, or nothing.
const HEADING_RE = /^(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
const USAGE = 'usage: node scripts/aura-saga-text.mjs <story> [--locale <code>] [--check] [--root <dir>]';

function slash(p) {
    return p.split(path.sep).join('/');
}

// parseMarkdown(text, fileName) -> { entries: [{ key, text, line }], errors: [string] }
// A block starts at '### <key>' and runs to the next heading. '#' and '##' headings only structure the file.
// Lines starting with '<!--' are comments. Inside a block a single line break becomes a space and one or more
// blank lines between paragraphs become one '\n'; leading and trailing blank lines are dropped.
export function parseMarkdown(text, fileName) {
    const entries = [];
    const errors = [];
    let source = String(text);
    if (source.charCodeAt(0) === 0xfeff) source = source.slice(1);
    const lines = source.split(/\r?\n/);
    let block = null; // { key, line, lines, invalid }
    let sawKey = false;
    let strayReported = false;

    const finish = () => {
        if (!block || block.invalid) {
            block = null;
            return;
        }
        const paragraphs = [];
        let current = [];
        for (const l of block.lines) {
            if (l === '') {
                if (current.length) {
                    paragraphs.push(current.join(' '));
                    current = [];
                }
            } else {
                current.push(l);
            }
        }
        if (current.length) paragraphs.push(current.join(' '));
        if (!paragraphs.length) errors.push(`${fileName}:${block.line}: empty block ${block.key}`);
        else entries.push({ key: block.key, text: paragraphs.join('\n'), line: block.line });
        block = null;
    };

    lines.forEach((raw, index) => {
        const lineNo = index + 1;
        const line = raw.trim();
        if (line.startsWith('<!--')) return;
        const heading = HEADING_RE.exec(line);
        if (heading) {
            finish();
            strayReported = false;
            if (heading[1].length !== 3) return;
            const key = heading[2] || '';
            sawKey = true;
            if (!KEY_RE.test(key)) {
                errors.push(`${fileName}:${lineNo}: invalid key "${key}"`);
                block = { key, line: lineNo, lines: [], invalid: true };
                return;
            }
            block = { key, line: lineNo, lines: [], invalid: false };
            return;
        }
        if (block) {
            block.lines.push(line);
            return;
        }
        if (line !== '' && !strayReported) {
            strayReported = true;
            errors.push(`${fileName}:${lineNo}: ${sawKey ? 'text outside a key block' : 'text before the first key'}`);
        }
    });
    finish();
    return { entries, errors };
}

// The exact bytes the compiler writes for a table.
export function formatTable(table) {
    const sorted = {};
    for (const key of Object.keys(table).sort()) sorted[key] = table[key];
    return JSON.stringify(sorted, null, 2) + '\n';
}

// compileStory(storyId, locale, rootDir) -> { story, locale, table, errors, outPath, root }
// locale null or empty means the story's sourceLocale. The table is sorted and prefixed with saga.<story>.
export function compileStory(storyId, locale, rootDir = ROOT_DIR) {
    const root = path.resolve(rootDir);
    const result = { story: storyId, locale: locale || null, table: {}, errors: [], outPath: null, root };
    if (!STORY_RE.test(String(storyId))) {
        result.errors.push(`invalid story id "${storyId}"`);
        return result;
    }
    if (!result.locale) {
        const storyFile = path.join(root, 'ui', '3d', 'aura-saga', 'v1', storyId, 'story.json');
        try {
            result.locale = JSON.parse(fs.readFileSync(storyFile, 'utf8')).sourceLocale || null;
        } catch (err) {
            result.errors.push(`${slash(path.relative(root, storyFile))}: cannot read sourceLocale (${err.message})`);
            return result;
        }
    }
    if (!LOCALE_RE.test(String(result.locale))) {
        result.errors.push(`invalid locale "${result.locale}"`);
        return result;
    }
    result.outPath = path.join(root, 'ui', 'lang', 'aura-saga', storyId, result.locale + '.json');
    const srcDir = path.join(root, 'assets', 'aura-saga', 'stories', storyId, 'text', result.locale);
    let names;
    try {
        names = fs.readdirSync(srcDir).filter((n) => n.endsWith('.md')).sort();
    } catch {
        result.errors.push(`${slash(path.relative(root, srcDir))}: source folder is missing`);
        return result;
    }
    if (!names.length) {
        result.errors.push(`${slash(path.relative(root, srcDir))}: no .md files`);
        return result;
    }
    const first = new Map();
    const flat = {};
    for (const name of names) {
        const file = path.join(srcDir, name);
        const label = slash(path.relative(root, file));
        const parsed = parseMarkdown(fs.readFileSync(file, 'utf8'), label);
        result.errors.push(...parsed.errors);
        for (const entry of parsed.entries) {
            const where = `${label}:${entry.line}`;
            if (first.has(entry.key)) {
                result.errors.push(`${where}: duplicate key ${entry.key} (first at ${first.get(entry.key)})`);
                continue;
            }
            first.set(entry.key, where);
            flat[`saga.${storyId}.${entry.key}`] = entry.text;
        }
    }
    for (const key of Object.keys(flat).sort()) result.table[key] = flat[key];
    return result;
}

// null when the file on disk matches the compiled table, otherwise a message.
export function checkOutput(result) {
    const rel = slash(path.relative(result.root, result.outPath));
    const hint = `run node scripts/aura-saga-text.mjs ${result.story} --locale ${result.locale}`;
    let have;
    try {
        have = fs.readFileSync(result.outPath, 'utf8');
    } catch {
        return `${rel} is missing: ${hint}`;
    }
    // A checkout with core.autocrlf may turn LF into CRLF; that is not a content change.
    if (have.replace(/\r\n/g, '\n') !== formatTable(result.table)) return `${rel} is out of date: ${hint}`;
    return null;
}

export function writeOutput(result) {
    fs.mkdirSync(path.dirname(result.outPath), { recursive: true });
    fs.writeFileSync(result.outPath, formatTable(result.table));
}

function parseArgs(argv) {
    const opts = { story: null, locale: null, check: false, root: ROOT_DIR };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--check') {
            opts.check = true;
        } else if (arg === '--locale' || arg === '--root') {
            const value = argv[i + 1];
            if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value`);
            i += 1;
            if (arg === '--locale') opts.locale = value;
            else opts.root = path.resolve(value);
        } else if (arg.startsWith('--')) {
            throw new Error(`unknown option ${arg}`);
        } else if (!opts.story) {
            opts.story = arg;
        } else {
            throw new Error(`unexpected argument ${arg}`);
        }
    }
    if (!opts.story) throw new Error('missing story id');
    return opts;
}

export function main(argv) {
    let opts;
    try {
        opts = parseArgs(argv);
    } catch (err) {
        console.error('aura-saga-text: ' + err.message);
        console.error(USAGE);
        return 1;
    }
    const result = compileStory(opts.story, opts.locale, opts.root);
    if (result.errors.length) {
        for (const message of result.errors) console.error(message);
        console.error(`aura-saga-text: ${result.errors.length} error(s), nothing written`);
        return 1;
    }
    const rel = slash(path.relative(result.root, result.outPath));
    const count = Object.keys(result.table).length;
    if (opts.check) {
        const problem = checkOutput(result);
        if (problem) {
            console.error(problem);
            return 1;
        }
        console.log(`ok ${rel} is current (${count} keys)`);
        return 0;
    }
    writeOutput(result);
    console.log(`wrote ${rel} (${count} keys)`);
    return 0;
}

function isEntry() {
    if (!process.argv[1]) return false;
    const a = path.resolve(process.argv[1]);
    const b = fileURLToPath(import.meta.url);
    return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

if (isEntry()) process.exitCode = main(process.argv.slice(2));
```

- [ ] **Step 4: Run the test and see it pass**

Run: `node scripts/test-aura-saga-compile.mjs`
Expected:
```
PASS parse: two paragraphs and a soft line break
PASS parse: comments and structure headings are ignored
PASS parse: text before the first key is an error
PASS parse: an invalid key is an error
PASS parse: an empty block is an error
PASS compile: a duplicate key across files is an error
PASS compile: keys are prefixed and sorted
PASS compile: the check sees a missing, a current and a stale file
ok 8 checks in <ms> ms
```

- [ ] **Step 5: Commit**

```
git add scripts/aura-saga-text.mjs scripts/test-aura-saga-compile.mjs
git diff --cached --name-only
```
Expected list (exactly):
```
scripts/aura-saga-text.mjs
scripts/test-aura-saga-compile.mjs
```
```
git commit -m "feat(aura-saga): Markdown text compiler for story sources" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/aura-saga-text.mjs scripts/test-aura-saga-compile.mjs
```

### Task 12: The probe pack and its German text

**Files:**
- Create: `ui/3d/aura-saga/v1/probe/story.json`, `places.json`, `things.json`, `people.json`, `dialogue.json`, `beats.json`, `rules.json`, `windows.json`, `ai.json`
- Create: `assets/aura-saga/stories/probe/text/de/01-orte.md`, `02-figuren.md`, `03-szenen.md`, `04-system.md`
- Create (generated by Step 5): `ui/lang/aura-saga/probe/de.json`
- Test: `scripts/test-aura-saga-probe.mjs`

Design summary, so the files can be checked against each other:
- Places: `steg` (start: `n` to `haus`, `down` to `ufer`; things `fluss`, `bank`; person `faehrmann`), `haus` (open only in phase `daemmerung`; `s` to `steg`, `in` to `kammer` when the player has `schluessel`; things `buch`, `schrank`, `lampe`), `kammer` (`out` to `haus`, `down` to `ufer` by the back stairs, so a player inside is never trapped when `haus` closes; thing `brief`), `ufer` (`up` to `steg`; things `fluss`, `muschel`; person `kind`; variant `flut` at `tide >= 2` removes `up` and adds `boat` to `kahn`), `kahn` (`out` to `ufer`; thing `ruder`), `drueben` (no exits; reached only by the `move` effect of an ending).
- Every ending effect list starts with `{ "set": "ende" }`. Conditions cannot test the current ending (the `ending` node is the meta "found before" test), so the fallback rule `wache_aus` (`watches <= 0` → ending `nacht`) is guarded by `not flag ende`.
- Story verb `warten` (`target: 'none'`) has a last case without `when` that costs 1 watch, so it is listed in every normal state; with `wache_aus` this guarantees every state reaches an ending. Beat choices cost nothing; talk mode always offers `leave`.
- `ueberfahrt` needs the record `fahrt` on both routes (topic `fahrt` is offered only with the record; rowing needs it too), so `{record:fahrt}` in the ending text always has a wording. Ferry route: rule `faehre` (`at steg`, `helfer >= 1`, topic `fahrt` seen). Rowing route: `use:ruder` in `kahn`, cost 2 watches (`kahn` is reachable only in the flood, that is at `watches <= 2`).
- The "variant line" of `ueberfahrt` when the vault holds `brief` is the journal line `journal.brief`, written by rule `brief_abgeben` (`at drueben` and `slot tasche contains brief`). Both routes move the player in step 3 or in step 4a (a rule), never in a beat, so the rule sees `drueben` in the same `triggers.run`.
- Helper sources: window `begegnung` option `ja` (bundle `mut`) and topic `faehrmann.brief` (only with `brief` in the vault).

- [ ] **Step 1: Write the failing test `scripts/test-aura-saga-probe.mjs`**

```js
// AuraSaga probe suite: the test story "Die letzte Fähre" builds, its compiled text is current, and three scripted
// walkthroughs reach the endings ueberfahrt, bleiben and nacht under the frozen P1 contract.
import assert from 'node:assert/strict';
import { loadCore, check, summary, readJson, readPackFiles, readTable, ROOT_DIR } from './aura-saga-test-kit.mjs';
import { compileStory, checkOutput } from './aura-saga-text.mjs';

const SG = loadCore(['core', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands', 'engine', 'triggers',
    'lexicon', 'parser', 'director']);
const SEED = 'probe-walkthrough';
const table = readTable('ui/lang/aura-saga/probe/de.json');
// SG.text and SG.commands.names take a list of flat tables (plan section 2.9).
const tables = [table];
const plain = (value) => JSON.parse(JSON.stringify(value === undefined ? null : value));
let pack = null;

// Every story text key that an event names must exist in the compiled table.
function assertKeys(events, where) {
    for (const e of events) {
        const keys = [];
        if (typeof e.key === 'string') keys.push(e.key);
        if (Array.isArray(e.options)) for (const o of e.options) if (typeof o.key === 'string') keys.push(o.key);
        for (const k of keys) {
            if (k.startsWith('saga.probe.')) {
                assert.ok(typeof table[k] === 'string' && table[k] !== '', `${where}: missing text ${k}`);
            }
        }
    }
}

// Apply one command id; it must not be refused. Window events are answered with the fallback that
// SG.director.pickFallback chooses and the option named in answers[windowId] (required when the fallback has options).
function step(state, id, answers) {
    const res = SG.engine.apply(pack, state, id);
    let events = plain(res.events);
    const refused = events.find((e) => e.t === 'refuse');
    assert.equal(refused, undefined, `${id} was refused: ${JSON.stringify(refused)}`);
    assertKeys(events, id);
    let next = res.state;
    let windows = events.filter((e) => e.t === 'window');
    for (let guard = 0; windows.length; guard += 1) {
        assert.ok(guard < 4, `${id}: window events do not settle`);
        const w = windows[0];
        const fb = plain(SG.director.pickFallback(pack, next, w.id));
        assert.ok(fb && fb.id, `${id}: no fallback for window ${w.id}`);
        const wanted = answers[w.id];
        assert.ok(fb.options.length === 0 || wanted !== undefined, `${id}: window ${w.id} needs an answer`);
        const option = fb.options.find((o) => o.id === wanted) || null;
        if (fb.options.length) assert.ok(option, `${id}: window ${w.id} fallback ${fb.id} has no option ${wanted}`);
        const out = SG.engine.applyOption(pack, next, w.id, { bundle: option ? option.bundle : null, fallback: fb.id, fact: null });
        const more = plain(out.events);
        assert.equal(more.find((e) => e.t === 'refuse'), undefined, `${id} > ${w.id}: refused`);
        assertKeys(more, `${id} > ${w.id}`);
        events = events.concat(more);
        next = out.state;
        windows = more.filter((e) => e.t === 'window');
    }
    return { state: next, events };
}

// Steps are command ids or { mark: name } entries that snapshot the state at that point.
function run(steps, answers = {}) {
    const started = SG.engine.start(pack, SEED);
    assertKeys(plain(started.events), 'start');
    let state = started.state;
    const marks = {};
    for (const entry of steps) {
        if (typeof entry === 'string') state = step(state, entry, answers).state;
        else marks[entry.mark] = state;
    }
    return { state, marks };
}

// Walkthrough "ueberfahrt" (ferry route). Start: watches 6, tide 0, helfer 0, phase daemmerung. No step costs a watch.
// go:n -> haus (open at dusk) | use:buch -> beat eintrag waits | choose:schonend -> records.fahrt = schonend
// take:lampe -> found_lampe | slot:tasche+lampe -> tasche [lampe]
// go:s -> steg; window begegnung (visited haus) answered 'ja' -> bundle mut -> helfer 1          [mark back: helfer 1]
// talk:faehrmann -> topic fahrt offered (record written) | topic:fahrt -> rule faehre: ende, move drueben, ending
// ueberfahrt. End: watches 6, tide 0, helfer 1, place drueben.
const walkUeberfahrt = ['go:n', 'use:buch', 'choose:schonend', 'take:lampe', 'slot:tasche+lampe', 'go:s', { mark: 'back' },
    'talk:faehrmann', 'topic:fahrt'];

// Walkthrough "bleiben". warten x3 at steg: watches 6 -> 5 -> 4 -> 3; at 3 rule nacht_faellt: phase nacht, tide 1,
// window traum (no options)                                                     [mark nacht: watches 3, tide 1, phase 1]
// pfeifen -> night case: gehoert, count 1, beat antwort waits                   [mark antwort: count 1, beat antwort]
// choose:bleiben -> ende, ending bleiben. End: watches 3, tide 1, count 1.
const walkBleiben = ['warten', 'warten', 'warten', { mark: 'nacht' }, 'pfeifen', { mark: 'antwort' }, 'choose:bleiben'];

// Walkthrough "nacht". go:n (6) | use:schrank -> schluessel, watches 5 | go:in -> kammer | take:brief | slot:tasche+brief
// go:down -> ufer (back stairs) | talk:kind                                     [mark vor_wort: words []]
// topic:wasser -> learn wasser                                                  [mark nach_wort: words [wasser]]
// topic:licht -> learn licht | leave | warten -> 4 | warten -> 3: nacht_faellt (phase nacht, tide 1), window traum
// warten -> 2: rule flut, tide 2                                                [mark flut: watches 2, tide 2]
// warten -> 1 | warten -> 0: rule wache_aus -> ending nacht. End: watches 0, tide 2, phase 1, place ufer.
const walkNacht = ['go:n', 'use:schrank', 'go:in', 'take:brief', 'slot:tasche+brief', 'go:down', 'talk:kind',
    { mark: 'vor_wort' }, 'topic:wasser', { mark: 'nach_wort' }, 'topic:licht', 'leave', 'warten', 'warten', 'warten',
    { mark: 'flut' }, 'warten', 'warten'];

let nachtRun = null;

await check('probe: the pack builds', () => {
    pack = SG.pack.build(readPackFiles('ui/3d/aura-saga/v1/probe'));
    assert.equal(pack.id, 'probe');
    assert.deepEqual(plain(Object.keys(pack.places)).sort(), ['drueben', 'haus', 'kahn', 'kammer', 'steg', 'ufer']);
    assert.deepEqual(plain(pack.story.endings), ['ueberfahrt', 'bleiben', 'nacht']);
});

await check('probe: the compiled text is current', () => {
    const result = compileStory('probe', null, ROOT_DIR);
    assert.deepEqual(result.errors, []);
    assert.equal(result.locale, 'de');
    assert.equal(checkOutput(result), null);
});

await check('probe: start puts the player on the landing with the prologue', () => {
    const { state, events } = SG.engine.start(pack, SEED);
    const ev = plain(events);
    assert.equal(state.place, 'steg');
    assert.equal(state.beat, null);
    assert.equal(state.meters.watches, 6);
    assert.ok(ev.some((e) => e.t === 'place' && e.id === 'steg'));
    assert.ok(ev.some((e) => e.t === 'text' && e.key === 'saga.probe.beat.prolog.1'));
    assert.ok(ev.some((e) => e.t === 'text' && e.key === 'saga.probe.beat.prolog.3'));
    assertKeys(ev, 'start');
});

await check('probe: walkthrough reaches ueberfahrt and quotes the record', () => {
    const { state, marks } = run(walkUeberfahrt, { begegnung: 'ja' });
    assert.equal(marks.back.meters.helfer, 1);
    assert.equal(marks.back.windows.begegnung.played, 1);
    assert.equal(state.ending, 'ueberfahrt');
    assert.equal(state.place, 'drueben');
    assert.equal(state.meters.watches, 6);
    assert.equal(state.records.fahrt, 'schonend');
    assert.deepEqual(plain(state.slots.tasche), ['lampe']);
    const segments = SG.text.segments(table['saga.probe.ending.ueberfahrt.1'], { pack, state, tables });
    const text = SG.text.plain(segments);
    assert.ok(text.includes(table['saga.probe.record.fahrt.schonend']), `ending text lacks the record: ${text}`);
});

await check('probe: walkthrough reaches bleiben through the night whistle', () => {
    const { state, marks } = run(walkBleiben);
    assert.equal(marks.nacht.meters.watches, 3);
    assert.equal(marks.nacht.meters.tide, 1);
    assert.equal(marks.nacht.phase, 1);
    assert.equal(marks.nacht.windows.traum.played, 1);
    assert.equal(marks.antwort.beat.id, 'antwort');
    assert.equal(marks.antwort.meters.count, 1);
    assert.equal(marks.antwort.flags.gehoert, true);
    assert.equal(state.ending, 'bleiben');
    assert.equal(state.meters.watches, 3);
});

await check('probe: walkthrough reaches nacht when the watches run out', () => {
    nachtRun = run(walkNacht);
    const { state } = nachtRun;
    assert.equal(state.ending, 'nacht');
    assert.equal(state.place, 'ufer');
    assert.equal(state.meters.watches, 0);
    assert.equal(state.meters.tide, 2);
    assert.equal(state.phase, 1);
    assert.deepEqual(plain(state.items), ['schluessel']);
    assert.deepEqual(plain(state.slots.tasche), ['brief']);
    assert.deepEqual(plain(state.sets.words), ['wasser', 'licht']);
});

await check('probe: the flooded bank has the boat and no way up', () => {
    const st = nachtRun.marks.flut;
    assert.equal(st.meters.tide, 2);
    assert.equal(st.meters.watches, 2);
    const view = plain(SG.world.view(pack, st));
    const variantId = view.variant && typeof view.variant === 'object' ? view.variant.id : view.variant;
    assert.equal(view.place, 'ufer');
    assert.equal(variantId, 'flut');
    assert.ok(String(view.descKey).endsWith('place.ufer.variant.flut'));
    const dirs = view.exits.map((e) => e.dir);
    assert.ok(dirs.includes('boat'));
    assert.equal(dirs.includes('up'), false);
    const list = SG.commands.list(pack, st);
    assert.equal(plain(SG.commands.find(list, 'go:boat')).enabled, true);
    assert.equal(plain(SG.commands.find(list, 'go:up')), null);
});

await check("probe: the word wasser is unknown before the child's topic and glossed after", () => {
    const src = table['saga.probe.place.kahn.desc'];
    const word = (st) => plain(SG.text.segments(src, { pack, state: st, tables }))
        .find((s) => s.t === 'word' && s.set === 'words' && s.id === 'wasser');
    const before = word(nachtRun.marks.vor_wort);
    assert.ok(before, 'kahn description has no wasser word segment');
    assert.equal(before.known, false);
    const after = word(nachtRun.marks.nach_wort);
    assert.equal(after.known, true);
    assert.equal(after.v, table['saga.probe.set.words.wasser.gloss']);
});

// The one place where the parts meet: the command list and its names (commands.js), the German word list
// (lexicon.js) and the parser, on real story text.
await check('probe: free text reaches the commands through names, lexicon and parser', () => {
    const lex = SG.lexicon.build('de', readJson('assets/aura-saga/lexicon/de.json'));
    const start = SG.engine.start(pack, SEED).state;
    const parse = (state, input) => plain(SG.parser.parse(input, lex, SG.commands.list(pack, state),
        SG.commands.names(pack, state, tables)));
    const one = (state, input, id) => assert.deepEqual(parse(state, input), { kind: 'one', id }, input);
    one(start, 'geh nach norden', 'go:n');
    one(start, 'ins fährhaus', 'go:n');
    one(start, 'schau dich um', 'look');
    one(start, 'sieh dir den fluss an', 'look:fluss');
    one(start, 'benutze die bank', 'use:bank');
    one(start, 'sprich mit dem fährmann', 'talk:faehrmann');
    one(start, 'pfeife', 'pfeifen');
    one(start, 'warte', 'warten');
    assert.deepEqual(parse(start, 'tanze'), { kind: 'none' });
    const talking = SG.engine.apply(pack, start, 'talk:faehrmann').state;
    one(talking, '1', 'topic:wer');
    one(talking, 'wer bist du', 'topic:wer');
    one(talking, 'tschüss', 'leave');
});

summary();
```

Note: `SG.commands.find` returns the command or a "not found" value; `plain(undefined)` and `plain(null)` both give `null`, so the `go:up` assertion holds for either.

- [ ] **Step 2: Run the test and see it fail**

Run: `node scripts/test-aura-saga-probe.mjs`
Expected: `FAIL probe: the pack builds` followed by a stack trace (an `ENOENT` for `ui/3d/aura-saga/v1/probe/story.json` from `readPackFiles`, or a schema error from `SG.pack.build` if the kit returns empty files), exit code 1, because the pack does not exist yet.

- [ ] **Step 3: Write the nine pack files**

`ui/3d/aura-saga/v1/probe/story.json`
```json
{
  "v": 1,
  "id": "probe",
  "sourceLocale": "de",
  "start": { "place": "steg", "beat": "prolog" },
  "meters": {
    "watches": { "min": 0, "max": 6, "start": 6, "hud": "counter" },
    "tide": { "min": 0, "max": 3, "start": 0, "hud": "gauge" },
    "helfer": { "min": 0, "max": 2, "start": 0, "hud": "pips" },
    "count": { "min": 0, "max": 3, "start": 0, "hud": "hidden" }
  },
  "sets": { "words": ["wasser", "licht"] },
  "slots": { "tasche": { "cap": 2, "pool": ["brief", "lampe", "muschel"] } },
  "items": ["schluessel"],
  "records": { "fahrt": ["wahr", "schonend", "gefaerbt"] },
  "chapters": [ { "id": "abend", "phases": ["daemmerung", "nacht"] } ],
  "verbs": { "pfeifen": { "target": "none" }, "warten": { "target": "none" } },
  "endings": ["ueberfahrt", "bleiben", "nacht"],
  "grades": { "nacht": { "tint": "#1a2a4a", "mode": "multiply", "amount": 0.55, "vignette": 0.35 } },
  "synth": "calm"
}
```

`ui/3d/aura-saga/v1/probe/places.json`
```json
{
  "steg": {
    "exits": { "n": { "to": "haus" }, "down": { "to": "ufer" } },
    "things": ["fluss", "bank"],
    "people": [ { "id": "faehrmann" } ]
  },
  "haus": {
    "open": { "phase": "daemmerung" },
    "exits": { "s": { "to": "steg" }, "in": { "to": "kammer", "when": { "has": "schluessel" } } },
    "things": ["buch", "schrank", { "id": "lampe", "when": { "not": { "flag": "found_lampe" } } }]
  },
  "kammer": {
    "exits": { "out": { "to": "haus" }, "down": { "to": "ufer" } },
    "things": [ { "id": "brief", "when": { "not": { "flag": "found_brief" } } } ]
  },
  "ufer": {
    "exits": { "up": { "to": "steg" } },
    "things": ["fluss", { "id": "muschel", "when": { "not": { "flag": "found_muschel" } } }],
    "people": [ { "id": "kind" } ],
    "variants": [
      { "id": "flut", "when": { "meter": "tide", "gte": 2 }, "text": true,
        "exits": { "up": null, "boat": { "to": "kahn" } } }
    ]
  },
  "kahn": {
    "exits": { "out": { "to": "ufer" } },
    "things": ["ruder"]
  },
  "drueben": {
    "exits": {}
  }
}
```

`ui/3d/aura-saga/v1/probe/things.json`
```json
{
  "fluss": { "verbs": {} },
  "bank": {
    "verbs": {
      "use": [ { "do": [ { "beat": "rast" } ] } ]
    }
  },
  "buch": {
    "verbs": {
      "use": [
        { "when": { "not": { "seen": "beat:eintrag" } }, "do": [ { "beat": "eintrag" } ] },
        { "say": "voll" }
      ]
    }
  },
  "schrank": {
    "verbs": {
      "use": [
        { "when": { "not": { "has": "schluessel" } }, "cost": { "watches": 1 }, "do": [ { "give": "schluessel" } ] },
        { "say": "leer" }
      ]
    }
  },
  "lampe": {
    "verbs": {
      "take": [ { "do": [ { "set": "found_lampe" } ] } ]
    }
  },
  "brief": {
    "verbs": {
      "take": [ { "do": [ { "set": "found_brief" } ] } ]
    }
  },
  "muschel": {
    "verbs": {
      "take": [ { "do": [ { "set": "found_muschel" } ] } ]
    }
  },
  "ruder": {
    "verbs": {
      "use": [
        { "when": { "record": "fahrt" }, "cost": { "watches": 2 },
          "do": [ { "set": "ende" }, { "move": "drueben" }, { "ending": "ueberfahrt" } ] },
        { "say": "kette" }
      ]
    }
  },
  "pfeifen": {
    "verbs": {
      "pfeifen": [
        { "when": { "all": [ { "phase": "nacht" }, { "not": { "flag": "gehoert" } } ] },
          "do": [ { "set": "gehoert" }, { "add": { "count": 1 } }, { "beat": "antwort" } ], "say": "nacht" },
        { "when": { "phase": "nacht" }, "do": [ { "add": { "count": 1 } } ], "say": "wieder" },
        { "say": "default" }
      ]
    }
  },
  "warten": {
    "verbs": {
      "warten": [
        { "when": { "phase": "nacht" }, "cost": { "watches": 1 }, "say": "nacht" },
        { "cost": { "watches": 1 }, "say": "default" }
      ]
    }
  }
}
```

`ui/3d/aura-saga/v1/probe/people.json`
```json
{
  "faehrmann": { "dialogue": "faehrmann", "ai": "faehrmann" },
  "kind": { "dialogue": "kind" }
}
```

`ui/3d/aura-saga/v1/probe/dialogue.json`
```json
{
  "faehrmann": {
    "greet": [
      { "when": { "seen": "topic:faehrmann.wer" }, "say": "wieder" },
      { "say": "erst" }
    ],
    "topics": [
      { "id": "wer", "once": true, "lines": 2 },
      { "id": "buch", "when": { "not": { "record": "fahrt" } }, "lines": 1 },
      { "id": "fahrt", "when": { "record": "fahrt" }, "once": true, "lines": 2 },
      { "id": "brief", "when": { "slot": "tasche", "contains": "brief" }, "once": true, "lines": 2,
        "do": [ { "add": { "helfer": 1 } } ] }
    ]
  },
  "kind": {
    "greet": [
      { "when": { "inSet": "words", "id": "licht" }, "say": "wieder" },
      { "say": "erst" }
    ],
    "topics": [
      { "id": "wasser", "once": true, "lines": 2, "do": [ { "learn": { "set": "words", "id": "wasser" } } ] },
      { "id": "licht", "when": { "inSet": "words", "id": "wasser" }, "once": true, "lines": 2,
        "do": [ { "learn": { "set": "words", "id": "licht" } } ] }
    ]
  }
}
```

`ui/3d/aura-saga/v1/probe/beats.json`
```json
{
  "prolog": { "lines": 3 },
  "eintrag": {
    "lines": 2,
    "choices": [
      { "id": "wahr", "do": [ { "record": { "entry": "fahrt", "variant": "wahr" } }, { "journal": "eintrag" } ] },
      { "id": "schonend", "do": [ { "record": { "entry": "fahrt", "variant": "schonend" } }, { "journal": "eintrag" } ] },
      { "id": "gefaerbt", "do": [ { "record": { "entry": "fahrt", "variant": "gefaerbt" } }, { "journal": "eintrag" } ] }
    ]
  },
  "antwort": {
    "lines": 2,
    "choices": [
      { "id": "bleiben", "do": [ { "set": "ende" }, { "ending": "bleiben" } ] },
      { "id": "weiter", "do": [] }
    ]
  },
  "rast": {
    "lines": 1,
    "choices": [
      { "id": "bleiben", "do": [ { "set": "ende" }, { "ending": "bleiben" } ] },
      { "id": "weiter", "do": [] }
    ]
  }
}
```

`ui/3d/aura-saga/v1/probe/rules.json`
```json
[
  { "id": "nacht_faellt", "when": { "meter": "watches", "lte": 3 },
    "do": [ { "advance": "phase" }, { "add": { "tide": 1 } }, { "cue": { "kind": "grade", "id": "nacht" } }, { "journal": "nacht" } ] },
  { "id": "flut", "when": { "meter": "watches", "lte": 2 },
    "do": [ { "add": { "tide": 1 } }, { "journal": "flut" } ] },
  { "id": "faehre",
    "when": { "all": [ { "at": "steg" }, { "meter": "helfer", "gte": 1 }, { "seen": "topic:faehrmann.fahrt" }, { "not": { "flag": "ende" } } ] },
    "do": [ { "set": "ende" }, { "move": "drueben" }, { "ending": "ueberfahrt" } ] },
  { "id": "brief_abgeben",
    "when": { "all": [ { "at": "drueben" }, { "slot": "tasche", "contains": "brief" } ] },
    "do": [ { "journal": "brief" } ] },
  { "id": "stille", "when": { "meter": "count", "gte": 2 },
    "do": [ { "journal": "stille" } ] },
  { "id": "wache_aus",
    "when": { "all": [ { "meter": "watches", "lte": 0 }, { "not": { "flag": "ende" } } ] },
    "do": [ { "set": "ende" }, { "ending": "nacht" } ] }
]
```

`ui/3d/aura-saga/v1/probe/windows.json`
```json
{
  "begegnung": {
    "trigger": "enter",
    "at": ["steg"],
    "when": { "visited": "haus" },
    "instances": 1,
    "cooldown": 0,
    "reads": ["meter:helfer", "meter:watches", "slot:tasche", "place", "phase"],
    "cast": ["faehrmann"],
    "images": [],
    "sprites": [],
    "bundles": { "mut": [ { "add": { "helfer": 1 } } ] },
    "maxWords": 140,
    "fallbacks": [
      { "id": "a", "lines": 2, "options": [ { "id": "ja", "bundle": "mut" }, { "id": "nein" } ] },
      { "id": "b", "lines": 2, "options": [ { "id": "ja", "bundle": "mut" }, { "id": "nein" } ] }
    ]
  },
  "traum": {
    "trigger": "phase",
    "at": [],
    "when": { "phase": "nacht" },
    "instances": 2,
    "cooldown": 0,
    "reads": ["meter:tide", "meter:count", "phase"],
    "cast": [],
    "images": [],
    "sprites": [],
    "bundles": {},
    "maxWords": 120,
    "fallbacks": [
      { "id": "a", "lines": 2 },
      { "id": "b", "lines": 2 }
    ]
  }
}
```

`ui/3d/aura-saga/v1/probe/ai.json`
```json
{
  "tone": "Knapp, konkret, zweite Person Singular, Präsens. Dinge und Handlungen tragen die Gefühle, nichts wird erklärt. Abend an einem Fluss: Wasser, Holz, Teer, schwindendes Licht.",
  "world": [
    "Ein Fährsteg an einem breiten Fluss, am Abend. Am anderen Ufer steht am Hang das Haus des Vaters der Spielfigur.",
    "Der Vater liegt im Sterben. Die Spielfigur war elf Jahre nicht bei ihm.",
    "Wer übersetzen will, trägt sich im Fährhaus ins Fährbuch ein: Name, Datum, Grund.",
    "Mit jeder Wache steigt das Wasser. Nachts ist das Fährhaus verriegelt.",
    "Nachts pfeift man nicht am Fluss."
  ],
  "persons": {
    "faehrmann": {
      "persona": "Alter Fährmann, wortkarg und genau, seit vierzig Jahren auf dem Fluss. Fährt nicht für jeden, aber für einen Grund. Spricht in kurzen Sätzen und sieht beim Reden auf seine Hände.",
      "knows": [
        { "fact": "Die Spielfigur will zum Haus ihres Vaters am anderen Ufer.", "unlockedBy": "beat:prolog" },
        { "fact": "Der Vater hat ihm vor elf Jahren einen Brief für die Spielfigur mitgegeben. Er hat ihn nie abgegeben.", "unlockedBy": "topic:faehrmann.brief" }
      ],
      "talkBundles": { "vertrauen": [ { "add": { "helfer": 1 } } ] },
      "topics": ["wer", "buch", "fahrt", "brief"],
      "fragments": {
        "brief": { "has": "Die Spielfigur trägt den alten Brief des Vaters bei sich.", "lacks": "Er spricht den Brief nicht von sich aus an." },
        "lampe": { "has": "Die Spielfigur hat die Sturmlampe aus dem Fährhaus genommen.", "lacks": "Die Lampe hängt noch am Haken im Fährhaus." },
        "muschel": { "has": "Die Spielfigur trägt eine Flussmuschel vom Ufer bei sich.", "lacks": "Er spricht nicht über das Ufer." }
      }
    }
  },
  "windows": {
    "begegnung": {
      "purpose": "Der Fährmann prüft, ob die Spielfigur mit anpackt, bevor er ihr traut.",
      "brief": "Die Spielfigur kommt aus dem Fährhaus zurück auf den Steg. Der Fährmann hat an der Fähre eine kleine Arbeit, bei der eine zweite Hand hilft. Biete die Wahl an, mitzuhelfen oder nicht."
    },
    "traum": {
      "purpose": "Ein kurzes Wachbild bei Einbruch der Nacht, das den Vater oder die Zeichen des Flusses berührt.",
      "brief": "Die Nacht bricht herein. Zeige ein Bild von höchstens drei Sätzen zwischen Erinnerung und Fluss. Keine neuen Tatsachen."
    }
  },
  "secrets": [
    { "fact": "Der Pfiff von drüben kam vom Vater, der wach am offenen Fenster liegt.", "unlockedBy": "flag:gehoert" }
  ]
}
```

- [ ] **Step 4: Write the four German source files**

`assets/aura-saga/stories/probe/text/de/01-orte.md`
```markdown
# Die letzte Fähre: Orte, Ausgänge, Dinge, Gegenstände

<!-- Quelltext der Testgeschichte probe. Jeder Block beginnt mit ### und dem Schlüssel ohne saga.probe. -->

## Orte

### place.steg.name
Der Steg

### place.steg.desc
Graue Bretter laufen in den Fluss hinaus. Am Ende liegt die Fähre an zwei Tauen,
ein flaches Boot mit Geländer. Im Norden steht das Fährhaus, im Fenster brennt eine
Lampe. Eine Leiter führt hinunter ans Ufer. Am Geländer steht eine Bank, der Lack
ist abgeblättert. Drüben verschwimmen die Bäume im Dunst.

### place.haus.name
Das Fährhaus

### place.haus.desc
Ein Raum mit niedriger Decke. Auf dem Tisch liegt das Fährbuch aufgeschlagen,
daneben ein Tintenfass. An der Wand steht ein Schrank mit verzogener Tür. Es riecht
nach Teer und kaltem Ofen. Hinten führt eine schmale Tür in eine Kammer, das Schloss
ist neu. Im Süden steht die Haustür offen, dahinter der Steg.

### place.haus.closed
Die Tür des Fährhauses ist verriegelt. Hinter dem Fenster ist es dunkel.

### place.kammer.name
Die Kammer

### place.kammer.desc
Ein Bett ohne Decke, ein Stuhl, ein Fenster zum Fluss, kaum größer als ein Buch.
Auf dem Fensterbrett liegt Staub, nur an einer Stelle nicht. Eine Hintertür öffnet
sich auf eine Treppe, die zum Ufer hinunterführt. Vorne geht es zurück ins Fährhaus.

### place.ufer.name
Das Ufer

### place.ufer.desc
Kies und schwarze Steine, dazwischen Schilf. Das Wasser leckt an den Pfählen des
Stegs. Ein Kind hockt auf einem Stein und malt mit nassem Finger Zeichen auf einen
anderen. Die Leiter führt hinauf zum Steg. Draußen auf dem Wasser schaukelt ein Kahn
an einer langen Leine, zu weit zum Waten.

### place.ufer.variant.flut
Das Wasser ist gestiegen. Der Kies ist verschwunden, das Schilf steht bis zur Hälfte
im Fluss. Die Leiter endet jetzt über deinem Kopf, die unterste Sprosse ist
abgebrochen. Der Kahn ist an seiner Leine herangetrieben, du erreichst ihn mit zwei
Schritten durchs Wasser. Das Kind steht auf dem höchsten Stein und malt nicht mehr.

### place.kahn.name
Der Kahn

### place.kahn.desc
Ein schmales Boot, innen nass. Zwei Ruder liegen quer über den Bänken. In die
mittlere Bank hat jemand ein Zeichen geritzt: [[word:words.wasser]]. Die Strömung
zieht an der Leine. Das andere Ufer ist ein dunkler Strich.

### place.drueben.name
Drüben

### place.drueben.desc
Der Bug schiebt sich auf Sand. Oben am Hang steht das Haus deines Vaters, in einem
Fenster brennt Licht. Hinter dir rauscht der Fluss weiter, als wäre nichts gewesen.

## Ausgänge

### exit.boat.name
Zum Kahn

### exit.boat.alias
kahn|boot|zum kahn|ins boot

## Dinge

### thing.fluss.name
Fluss

### thing.fluss.alias
strom|wasser

### thing.fluss.look.default
Breit und braun. An den Pfählen dreht die Strömung kleine Wirbel. Treibholz zieht
vorbei, schneller, als du gehen könntest.

### thing.bank.name
Bank

### thing.bank.alias
sitzbank|holzbank

### thing.bank.look.default
Eine Bank aus Eichenbohlen. In die Lehne ist ein Name geschnitzt und wieder
ausgekratzt.

### thing.bank.use.default
Du setzt dich. Das Holz hält noch die Wärme des Tages.

### thing.buch.name
Fährbuch

### thing.buch.alias
buch|fahrbuch|faehrbuch

### thing.buch.look.default
Ein dickes Buch mit Leinenrücken. Jede Zeile ein Name, ein Datum, ein Grund. Die
letzte Zeile ist drei Wochen alt.

### thing.buch.use.default
Du nimmst die Feder. Die Tinte im Fass ist dick geworden.

### thing.buch.use.voll
Deine Zeile ist getrocknet. Die Feder liegt quer über der Seite.

### thing.schrank.name
Schrank

### thing.schrank.alias
wandschrank|kasten

### thing.schrank.look.default
Kiefernholz, die Tür hängt schief in den Angeln. Wenn du auftrittst, klappert
dahinter etwas.

### thing.schrank.use.default
Du ziehst die Tür auf und räumst aus: Taue, eine Dose Teer, Fischhaken, ein Hemd.
Ganz hinten, in einem Stiefel, liegt ein Schlüssel. Als du dich aufrichtest, ist das
Licht im Fenster ein Stück weitergerückt.

### thing.schrank.use.leer
Taue, Teer, Haken. Mehr ist nicht im Schrank.

### thing.lampe.name
Sturmlampe

### thing.lampe.alias
lampe|laterne

### thing.lampe.look.default
Eine Sturmlampe aus Messing am Haken über dem Tisch. Das Glas ist verrußt, im Tank
schwappt Petroleum.

### thing.lampe.take.default
Du hebst die Lampe vom Haken. Sie ist schwerer, als sie aussieht.

### thing.brief.name
Brief

### thing.brief.alias
umschlag|kuvert

### thing.brief.look.default
Ein Umschlag auf dem Fensterbrett, ungeöffnet. Die Anschrift ist dein Name, in der
Schrift deines Vaters.

### thing.brief.take.default
Du nimmst den Brief. Auf der Rückseite steht ein Datum, elf Jahre alt. Das Siegel
ist ganz.

### thing.muschel.name
Muschel

### thing.muschel.alias
flussmuschel|schale

### thing.muschel.look.default
Zwischen den Steinen liegt eine Flussmuschel, groß wie eine Hand, innen hell wie
Perlmutt.

### thing.muschel.take.default
Du hebst die Muschel auf. Wasser rinnt aus ihr über dein Handgelenk.

### thing.ruder.name
Ruder

### thing.ruder.alias
riemen|ruderblatt

### thing.ruder.look.default
Zwei Ruder, die Griffe dunkel von Händen. In einen Griff ist ein zweites Zeichen
geschnitten: [[word:words.licht]].

### thing.ruder.use.default
Du löst die Leine und legst dich in die Riemen. Die Strömung nimmt den Kahn sofort,
du hältst schräg dagegen. Zweimal schlägt Wasser über den Bord. Deine Hände brennen,
dann spürst du sie nicht mehr. Als der Bug auf Grund läuft, ist es dunkel.

### thing.ruder.use.kette
Auf dem Ruderblatt steht in weißer Farbe: Wer fährt, steht im Buch. Dein Name steht
nicht darin.

## Verben ohne Ziel

<!-- Die Fälle von pfeifen und warten stehen in things.json unter dem Eintrag mit der Verb-Id. -->

### thing.pfeifen.pfeifen.nacht
Du pfeifst. Der Ton läuft über das Wasser und kommt nicht zurück. Dann antwortet von
drüben ein Pfiff, derselbe Ton, nur tiefer.

### thing.pfeifen.pfeifen.wieder
Du pfeifst noch einmal. Diesmal antwortet nichts. Das Schilf steht still.

### thing.pfeifen.pfeifen.default
Du pfeifst zwei Töne. Sie gehen im Rauschen des Flusses unter.

### thing.warten.warten.nacht
Du wartest im Dunkeln. Irgendwo unter dir gluckst das Wasser, lauter als vorhin.

### thing.warten.warten.default
Du wartest. Irgendwo schlägt eine Uhr, die du nicht siehst. Das Licht wird dünner.

## Gegenstände

### item.schluessel.name
Schlüssel

### item.schluessel.alias
schlüssel|schluessel|kammerschlüssel

### item.schluessel.look
Ein Bartschlüssel, frisch gefeilt, an einer Schnur.

### item.brief.look
Der Brief deines Vaters, ungeöffnet. Das Siegel drückt sich durch den Stoff der
Tasche.

### item.lampe.look
Die Sturmlampe. Bei jedem Schritt schwappt das Petroleum.

### item.muschel.look
Die Muschel, innen glatt und kühl. Sie riecht nach Fluss.
```

`assets/aura-saga/stories/probe/text/de/02-figuren.md`
```markdown
# Die letzte Fähre: Figuren

## Der Fährmann

### person.faehrmann.name
Der Fährmann

### person.faehrmann.alias
fährmann|faehrmann|alter|mann

### person.faehrmann.look.default
Ein alter Mann auf der Fähre, die Ärmel aufgekrempelt. Er spleißt ein Tau und sieht
dabei nicht hin. Seine Stiefel stehen im Wasser, das über die Planken schwappt.

### greet.faehrmann.erst
Der Fährmann legt das Tau weg. „Die letzte Fahrt ist schon gegangen“, sagt er.
„Oder auch nicht. Kommt drauf an.“

### greet.faehrmann.wieder
„Du schon wieder“, sagt der Fährmann und spleißt weiter.

### topic.faehrmann.wer.label
Wer bist du?

### topic.faehrmann.wer.1
„Der, der übersetzt“, sagt er. „Seit vierzig Jahren. Vor mir mein Vater, vor ihm
dessen Vater.“

### topic.faehrmann.wer.2
Er zeigt mit dem Kinn auf das Fährhaus. „Wer fahren will, trägt sich ins Buch ein.
So war das immer.“

### topic.faehrmann.buch.label
Wann fährst du?

### topic.faehrmann.buch.1
„Erst steht dein Name im Buch“, sagt er. „Drinnen auf dem Tisch. Dann reden wir.“

### topic.faehrmann.fahrt.label
Bringst du mich hinüber?

### topic.faehrmann.fahrt.1
Er sieht zum Fährhaus, wo dein Eintrag im Buch steht. „Ich hab gelesen, was du
geschrieben hast.“

### topic.faehrmann.fahrt.2
„Bei Flut fahre ich nicht für jeden“, sagt er. „Aber für manche.“

### topic.faehrmann.brief.label
Ich habe einen Brief gefunden.

### topic.faehrmann.brief.1
Du hältst ihm den Umschlag hin. Er nimmt ihn nicht, aber er liest die Schrift,
lange.

### topic.faehrmann.brief.2
„Den hat dein Vater mir mitgegeben, vor elf Jahren“, sagt er. „Für dich. Ich hab ihn
nie abgegeben.“ Er steht auf und prüft die Taue.

## Das Kind

### person.kind.name
Das Kind

### person.kind.alias
kind|kleine|kleiner

### person.kind.look.default
Ein Kind in einer zu großen Jacke, barfuß auf den Steinen. Es malt mit nassem
Finger, und die Zeichen trocknen, bevor es fertig ist.

### greet.kind.erst
Das Kind schaut nicht auf. „Du stehst auf meinem Zeichen“, sagt es.

### greet.kind.wieder
Das Kind rückt zur Seite, damit du dich neben es auf den Stein setzen kannst.

### topic.kind.wasser.label
Was malst du da?

### topic.kind.wasser.1
„Das ist Wasser“, sagt das Kind und zieht eine Welle mit einem Haken am Ende.
„Nicht das Wasser hier. Das, was wiederkommt.“

### topic.kind.wasser.2
Es malt das Zeichen noch einmal, langsamer, damit du zusehen kannst.

### topic.kind.licht.label
Und das andere Zeichen?

### topic.kind.licht.1
Das Kind malt einen Punkt und darüber einen Strich. „Licht drüben“, sagt es. „Wenn
es brennt, wartet jemand.“

### topic.kind.licht.2
Es zeigt über den Fluss, wo hoch am Hang ein Fenster gelb ist.
```

`assets/aura-saga/stories/probe/text/de/03-szenen.md`
```markdown
# Die letzte Fähre: Szenen, Eintrag, Fenster, Tagebuch, Enden

## Szenen

### beat.prolog.1
Der Weg endet am Wasser. Du stellst die Tasche auf die Bretter und siehst hinüber.
Am Hang jenseits des Flusses steht das Haus deines Vaters. Elf Jahre warst du nicht
dort.

### beat.prolog.2
Am Morgen kam die Nachricht, zwei Zeilen von einer Nachbarin: Er stirbt. Es kann
heute Nacht sein.

### beat.prolog.3
Die Fähre liegt noch am Steg. Auf ihr sitzt ein alter Mann und spleißt ein Tau. Die
Sonne ist schon hinter den Bäumen.

### beat.eintrag.1
Unter der letzten Zeile ist Platz. Name, Datum, Grund steht oben auf jeder Seite, in
einer Handschrift, die älter ist als du.

### beat.eintrag.2
Du schreibst deinen Namen und das Datum. Beim Grund hält die Feder über dem Papier,
und ein Tropfen fällt neben die Linie.

### beat.eintrag.choice.wahr
Schreiben, wie es ist

### beat.eintrag.choice.schonend
Es weicher schreiben

### beat.eintrag.choice.gefaerbt
Einen anderen Grund schreiben

### beat.antwort.1
Der Pfiff von drüben hört nicht auf. Er wird länger und bricht dann ab, als ginge
jemandem die Luft aus. Am Hang erlischt das Licht im Fenster und geht wieder an.

### beat.antwort.2
Nachts pfeift man nicht am Fluss, das sagen hier alle. Jetzt hat jemand geantwortet,
und du weißt nicht, wer.

### beat.antwort.choice.bleiben
Hier bleiben, bis es hell wird

### beat.antwort.choice.weiter
Weitergehen

### beat.rast.1
Von der Bank aus siehst du beides: das Fährhaus mit seinem Buch und das Fenster
drüben am Hang. Die Tasche steht zwischen deinen Füßen.

### beat.rast.choice.bleiben
Sitzen bleiben. Morgen fährt wieder eine Fähre.

### beat.rast.choice.weiter
Aufstehen

## Der Eintrag im Fährbuch

### record.fahrt.label
Dein Eintrag im Fährbuch

### record.fahrt.wahr
Mein Vater stirbt. Ich war elf Jahre nicht bei ihm.

### record.fahrt.schonend
Besuch bei meinem Vater, er ist krank.

### record.fahrt.gefaerbt
Eine Erbsache, die nicht warten kann.

## Fenster: Begegnung am Steg

### window.begegnung.a.1
Als du auf den Steg zurückkommst, zieht der Fährmann die Fähre am Tau heran. Das
Wasser drückt dagegen, das Tau knarrt.

### window.begegnung.a.2
„Fass mit an“, sagt er, ohne dich anzusehen. „Oder lass es.“

### window.begegnung.a.opt.ja
Mit anfassen

### window.begegnung.a.opt.nein
Stehen bleiben

### window.begegnung.b.1
Ein Ruder ist von der Fähre gerutscht und treibt zwischen den Pfählen. Der Fährmann
kniet auf den Planken, sein Arm reicht nicht hin.

### window.begegnung.b.2
Er sieht kurz zu dir auf. Sein Ärmel ist bis zur Schulter nass.

### window.begegnung.b.opt.ja
Nach dem Ruder greifen

### window.begegnung.b.opt.nein
Zusehen

## Fenster: Traum bei Einbruch der Nacht

### window.traum.a.1
Einen Atemzug lang siehst du den Steg bei Tag. Dein Vater steht auf der Fähre,
jünger als du jetzt, und winkt jemandem hinter dir.

### window.traum.a.2
Du drehst dich um. Hinter dir ist nur das Fährhaus, und im Fenster geht das Licht
aus.

### window.traum.b.1
Das Wasser unter den Brettern spricht. Nicht in Wörtern, in Zeichen, wie sie das
Kind auf die Steine malt.

### window.traum.b.2
Eins davon kennst du, oder du glaubst es zu kennen. Dann ist es wieder nur Fluss.

## Tagebuch

### journal.eintrag
Du hast dich ins Fährbuch eingetragen.

### journal.nacht
Die Nacht ist da. Das Fährhaus ist verriegelt.

### journal.flut
Das Wasser steht am Ufer. Die Leiter ist nicht mehr zu erreichen.

### journal.brief
Du legst den Brief ungeöffnet auf den Tisch deines Vaters. Er erkennt die Schrift
auf dem Umschlag. Es ist seine eigene.

### journal.stille
Du hast zweimal gepfiffen. Der Fluss ist still geworden.

## Enden

### ending.ueberfahrt.title
Die Überfahrt

### ending.ueberfahrt.1
Im Fährbuch steht unter dem heutigen Tag deine Zeile: „{record:fahrt}“ Morgen liest
sie jemand, der auch hinüberwill.

### ending.ueberfahrt.2
Oben am Hang brennt das Licht noch. Du gehst den Weg hinauf, die Tasche in der Hand.
Die Tür steht offen, du musst nicht klopfen.

### ending.bleiben.title
Diesseits

### ending.bleiben.1
Du bleibst am Fluss, bis der Himmel grau wird. Bei Tagesanbruch legt die Fähre ab,
ohne Eile.

### ending.bleiben.2
Drüben am Hang brennt kein Licht mehr, du weißt nicht, seit wann. Am anderen Steg
steht die Nachbarin und wartet auf dich.

### ending.nacht.title
Die Nacht

### ending.nacht.1
Die letzte Wache vergeht. Das Wasser steht über den Brettern des Stegs, die Fähre
zerrt an den Tauen, und niemand macht sie los.

### ending.nacht.2
Drüben brennt das Licht die ganze Nacht. Am Morgen fährst du mit der ersten Fähre
hinüber, wie alle anderen.
```

`assets/aura-saga/stories/probe/text/de/04-system.md`
```markdown
# Die letzte Fähre: Titel, Anzeigen, Wörter, Tasche, Verben

### title
Die letzte Fähre

## Anzeigen

### meter.watches.name
Wachen

### meter.tide.name
Flut

### meter.helfer.name
Beistand

### meter.count.name
Pfiffe

## Wörter des Flusses

### set.words.wasser.gloss
Wasser, das wiederkommt

### set.words.licht.gloss
Licht, bei dem jemand wartet

## Tasche

### slot.tasche.name
Tasche

### slot.tasche.brief.name
Brief

### slot.tasche.lampe.name
Sturmlampe

### slot.tasche.muschel.name
Muschel

## Verben

### verb.pfeifen.name
Pfeifen

### verb.pfeifen.alias
pfeifen|pfeife|pfeif|flöten

### verb.warten.name
Warten

### verb.warten.alias
warten|warte|abwarten|ausharren
```

Key count by file: `01-orte.md` 61, `02-figuren.md` 27, `03-szenen.md` 45, `04-system.md` 15, so 148 in total. Every text key that plan section 2.8 requires for the ids above is present: names and aliases for the 8 listed things, 2 people, the item `schluessel`, the custom exit `boat` and the 2 story verbs; `thing.<id>.look.default` for every listed thing; `person.<id>.look.default`; `item.<id>.look` for `schluessel`, `brief`, `lampe`, `muschel`; all case texts (`bank.use.default`, `buch.use.default|voll`, `schrank.use.default|leer`, `lampe|brief|muschel.take.default`, `ruder.use.default|kette`, `pfeifen.pfeifen.nacht|wieder|default`, `warten.warten.nacht|default`); and the place, variant, closed, greeting, topic, beat, choice, record, window, journal, meter, gloss, slot and ending keys. Word caps: the longest place text (`place.ufer.variant.flut`) has about 50 words and the longest beat line about 30.

- [ ] **Step 5: Compile the German text**

Run: `node scripts/aura-saga-text.mjs probe`
Expected: `wrote ui/lang/aura-saga/probe/de.json (148 keys)`

- [ ] **Step 6: Confirm the check mode is clean**

Run: `node scripts/aura-saga-text.mjs probe --check`
Expected: `ok ui/lang/aura-saga/probe/de.json is current (148 keys)` (exit code 0)

- [ ] **Step 7: Run the probe test and see it pass**

Run: `node scripts/test-aura-saga-probe.mjs`
Expected:
```
PASS probe: the pack builds
PASS probe: the compiled text is current
PASS probe: start puts the player on the landing with the prologue
PASS probe: walkthrough reaches ueberfahrt and quotes the record
PASS probe: walkthrough reaches bleiben through the night whistle
PASS probe: walkthrough reaches nacht when the watches run out
PASS probe: the flooded bank has the boat and no way up
PASS probe: the word wasser is unknown before the child's topic and glossed after
PASS probe: free text reaches the commands through names, lexicon and parser
ok 9 checks in <ms> ms
```

Desk-check notes (contract-only reasoning behind these PASS lines):
- `ueberfahrt`: `go:n` is enabled because `haus` is open in `daemmerung`. `use:buch` matches case 1 (`beat:eintrag` not seen), the beat waits, and `choose:schonend` writes the record. `take:lampe` sets `found_lampe`, which lists `slot:tasche+lampe`. `go:s` emits a `place` event at `steg`, and `begegnung` is due (`enter`, `at` steg, `visited haus`, played 0 < 1, no beat, no talk, no ending). `applyOption` with bundle `mut` sets `helfer` to 1; `faehre` stays quiet because `fahrt` is not yet seen. `talk:faehrmann` offers `topic:fahrt` (record written). After the topic, step 4a fires `faehre`: `ende`, `move drueben`, ending `ueberfahrt`. `brief_abgeben` does not fire (the vault holds `lampe`), and `wache_aus` is blocked by `ende`.
- `bleiben`: three `warten` match the `default` case (still dusk), cost 1 each, so watches go 6 → 3. On the third, `nacht_faellt` emits a `phase` event, and `traum` is due (`phase` trigger, `phase nacht`). `pfeifen` matches the night case and queues `antwort`, which waits. `choose:bleiben` sets `ende` and ending `bleiben`.
- `nacht`: `use:schrank` matches case 1 (no `schluessel`), costs 1 and gives the key, so `go:in` is listed. In `kammer`, `go:down` leads to `ufer`, which is always open. The topics and `leave` cost nothing. Five `warten` take watches 5 → 0. At 3, `nacht_faellt` fires and `traum` opens. At 2, `flut` raises tide to 2, so variant `flut` replaces `up` with `boat`. At 0, `wache_aus` fires (no `ende`).
- No dead end: `warten` is listed in every normal state (its last case has no `when`). Talk mode always offers `leave`. No beat choice has a cost. Once watches reach 0, `wache_aus` ends the game in the same `triggers.run`. The only place that closes is `haus`, and both places inside it keep an exit to an open place (`haus` `s` → `steg`, `kammer` `down` → `ufer`).

- [ ] **Step 8: Commit**

```
git add assets/aura-saga/stories/probe/text/de/01-orte.md assets/aura-saga/stories/probe/text/de/02-figuren.md assets/aura-saga/stories/probe/text/de/03-szenen.md assets/aura-saga/stories/probe/text/de/04-system.md scripts/test-aura-saga-probe.mjs ui/3d/aura-saga/v1/probe/ai.json ui/3d/aura-saga/v1/probe/beats.json ui/3d/aura-saga/v1/probe/dialogue.json ui/3d/aura-saga/v1/probe/people.json ui/3d/aura-saga/v1/probe/places.json ui/3d/aura-saga/v1/probe/rules.json ui/3d/aura-saga/v1/probe/story.json ui/3d/aura-saga/v1/probe/things.json ui/3d/aura-saga/v1/probe/windows.json ui/lang/aura-saga/probe/de.json
git diff --cached --name-only
```
Expected list (exactly):
```
assets/aura-saga/stories/probe/text/de/01-orte.md
assets/aura-saga/stories/probe/text/de/02-figuren.md
assets/aura-saga/stories/probe/text/de/03-szenen.md
assets/aura-saga/stories/probe/text/de/04-system.md
scripts/test-aura-saga-probe.mjs
ui/3d/aura-saga/v1/probe/ai.json
ui/3d/aura-saga/v1/probe/beats.json
ui/3d/aura-saga/v1/probe/dialogue.json
ui/3d/aura-saga/v1/probe/people.json
ui/3d/aura-saga/v1/probe/places.json
ui/3d/aura-saga/v1/probe/rules.json
ui/3d/aura-saga/v1/probe/story.json
ui/3d/aura-saga/v1/probe/things.json
ui/3d/aura-saga/v1/probe/windows.json
ui/lang/aura-saga/probe/de.json
```
```
git commit -m "feat(aura-saga): probe test story Die letzte Fähre with German text" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- assets/aura-saga/stories/probe/text/de/01-orte.md assets/aura-saga/stories/probe/text/de/02-figuren.md assets/aura-saga/stories/probe/text/de/03-szenen.md assets/aura-saga/stories/probe/text/de/04-system.md scripts/test-aura-saga-probe.mjs ui/3d/aura-saga/v1/probe/ai.json ui/3d/aura-saga/v1/probe/beats.json ui/3d/aura-saga/v1/probe/dialogue.json ui/3d/aura-saga/v1/probe/people.json ui/3d/aura-saga/v1/probe/places.json ui/3d/aura-saga/v1/probe/rules.json ui/3d/aura-saga/v1/probe/story.json ui/3d/aura-saga/v1/probe/things.json ui/3d/aura-saga/v1/probe/windows.json ui/lang/aura-saga/probe/de.json
```

### Task 13: Go guard and the two guides

**Files:**
- Create: `ui/desktop_aura_saga_test.go`
- Create: `ui/js/desktop/apps/aura-saga/AGENTS.md`
- Create: `assets/aura-saga/AGENTS.md`
- Modify: `AGENTS.md` (one row in the Child DOX Index table), `ui/js/desktop/apps/AGENTS.md` (one line in its Child DOX Index)
- Test: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

No test makes sub-guides linked. The root `AGENTS.md` DOX rules (lines 9–10: guide creation updates the indexes; section order Purpose → Ownership → Local Contracts → Work Guidance → Verification → Child DOX Index) do require it. So both guides use that section order and Steps 6–7 add the index entries.

- [ ] **Step 1: Write `ui/desktop_aura_saga_test.go`**

```go
package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"
)

// AuraSaga guards. The engine is a folder of classic scripts that assets/aura-saga/modules.json lists in load order;
// these tests check the module list against the folder, the DOM-free rules of the core modules (plan section 0 of
// docs/superpowers/plans/2026-12-04-aura-saga-p1-core-engine.md) and the locale folder of the test story "probe".

const (
	auraSagaModuleDir     = "js/desktop/apps/aura-saga"
	auraSagaProbeLangDir  = "lang/aura-saga/probe"
	auraSagaCoreLineLimit = 700
	auraSagaLoaderLine    = "})(typeof window !== 'undefined' ? window : globalThis);"
)

type auraSagaModule struct {
	File string `json:"file"`
	Kind string `json:"kind"`
}

type auraSagaManifest struct {
	Version int              `json:"version"`
	Base    string           `json:"base"`
	Modules []auraSagaModule `json:"modules"`
}

type auraSagaForbiddenRule struct {
	name string
	re   *regexp.Regexp
}

// The forbidden constructs of plan section 0. Member access such as state.window.x is not the browser global, so
// window., document., eval(, import( and fetch( only count when no '.' or identifier character precedes them.
var auraSagaForbidden = []auraSagaForbiddenRule{
	{"Math.random(", regexp.MustCompile(`Math\.random\(`)},
	{"Date.now(", regexp.MustCompile(`Date\.now\(`)},
	{"setTimeout", regexp.MustCompile(`setTimeout`)},
	{"setInterval", regexp.MustCompile(`setInterval`)},
	{"requestAnimationFrame", regexp.MustCompile(`requestAnimationFrame`)},
	{"document.", regexp.MustCompile(`(?m)(^|[^.\w$])document\.`)},
	{"window.", regexp.MustCompile(`(?m)(^|[^.\w$])window\.`)},
	{"localStorage.", regexp.MustCompile(`localStorage\.`)},
	{".innerHTML", regexp.MustCompile(`\.innerHTML`)},
	{"eval(", regexp.MustCompile(`(?m)(^|[^.\w$])eval\(`)},
	{"new Function", regexp.MustCompile(`new Function`)},
	{"import(", regexp.MustCompile(`(?m)(^|[^.\w$])import\(`)},
	{"fetch(", regexp.MustCompile(`(?m)(^|[^.\w$])fetch\(`)},
	{"http://", regexp.MustCompile(`http://`)},
	{"https://", regexp.MustCompile(`https://`)},
}

var auraSagaHeaderRE = regexp.MustCompile(`^/\* AuraSaga ([a-z0-9-]+): \S.*\. DOM-free\. \*/$`)

func loadAuraSagaManifest(t *testing.T) auraSagaManifest {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("..", "assets", "aura-saga", "modules.json"))
	if err != nil {
		t.Fatalf("read assets/aura-saga/modules.json: %v", err)
	}
	var manifest auraSagaManifest
	if err := json.Unmarshal(raw, &manifest); err != nil {
		t.Fatalf("parse assets/aura-saga/modules.json: %v", err)
	}
	if len(manifest.Modules) == 0 {
		t.Fatal("assets/aura-saga/modules.json lists no modules")
	}
	return manifest
}

func TestAuraSagaModulesExist(t *testing.T) {
	manifest := loadAuraSagaManifest(t)
	if manifest.Version != 1 {
		t.Errorf("modules.json version = %d, want 1", manifest.Version)
	}
	if manifest.Base != "/"+auraSagaModuleDir+"/" {
		t.Errorf("modules.json base = %q, want %q", manifest.Base, "/"+auraSagaModuleDir+"/")
	}
	nameRE := regexp.MustCompile(`^[a-z0-9-]+\.js$`)
	listed := map[string]bool{}
	for _, m := range manifest.Modules {
		if !nameRE.MatchString(m.File) {
			t.Errorf("modules.json: bad file name %q", m.File)
		}
		if listed[m.File] {
			t.Errorf("modules.json: %s appears twice", m.File)
		}
		listed[m.File] = true
		if m.Kind != "core" && m.Kind != "dom" {
			t.Errorf("modules.json: %s has kind %q, want core or dom", m.File, m.Kind)
		}
		if _, err := os.Stat(filepath.Join(auraSagaModuleDir, m.File)); err != nil {
			t.Errorf("%s is listed in modules.json but not readable in %s: %v", m.File, auraSagaModuleDir, err)
		}
	}
	entries, err := os.ReadDir(auraSagaModuleDir)
	if err != nil {
		t.Fatalf("read %s: %v", auraSagaModuleDir, err)
	}
	var files []string
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".js") {
			files = append(files, e.Name())
		}
	}
	sort.Strings(files)
	for _, name := range files {
		if !listed[name] {
			t.Errorf("%s is in %s but not listed in assets/aura-saga/modules.json", name, auraSagaModuleDir)
		}
	}
}

func TestAuraSagaCoreModulesAreDOMFree(t *testing.T) {
	core := 0
	for _, m := range loadAuraSagaManifest(t).Modules {
		if m.Kind != "core" {
			continue
		}
		core++
		raw, err := os.ReadFile(filepath.Join(auraSagaModuleDir, m.File))
		if err != nil {
			t.Errorf("core module %s: %v", m.File, err)
			continue
		}
		src := strings.ReplaceAll(string(raw), "\r\n", "\n")
		lines := strings.Split(strings.TrimRight(src, "\n"), "\n")
		if len(lines) >= auraSagaCoreLineLimit {
			t.Errorf("core module %s has %d lines, the limit is below %d", m.File, len(lines), auraSagaCoreLineLimit)
		}
		name := strings.TrimSuffix(m.File, ".js")
		if hm := auraSagaHeaderRE.FindStringSubmatch(lines[0]); hm == nil || hm[1] != name {
			t.Errorf("core module %s must start with /* AuraSaga %s: <summary>. DOM-free. */, found %q", m.File, name, lines[0])
		}
		last := len(lines) - 1
		if strings.TrimSpace(lines[last]) != auraSagaLoaderLine {
			t.Errorf("core module %s must end with %s", m.File, auraSagaLoaderLine)
		} else {
			lines = lines[:last]
		}
		body := strings.Join(lines, "\n")
		for _, f := range auraSagaForbidden {
			if loc := f.re.FindStringIndex(body); loc != nil {
				t.Errorf("core module %s:%d contains forbidden %s", m.File, 1+strings.Count(body[:loc[1]], "\n"), f.name)
			}
		}
	}
	if core == 0 {
		t.Error("assets/aura-saga/modules.json has no core module")
	}
}

func TestAuraSagaProbeLocaleFolder(t *testing.T) {
	entries, err := os.ReadDir(auraSagaProbeLangDir)
	if err != nil {
		t.Fatalf("read %s: %v", auraSagaProbeLangDir, err)
	}
	var names []string
	for _, e := range entries {
		names = append(names, e.Name())
	}
	if len(names) != 1 || names[0] != "de.json" {
		t.Fatalf("%s must hold exactly de.json (a folder with en.json needs all 16 locales), found %v", auraSagaProbeLangDir, names)
	}
	raw, err := os.ReadFile(filepath.Join(auraSagaProbeLangDir, "de.json"))
	if err != nil {
		t.Fatalf("read %s/de.json: %v", auraSagaProbeLangDir, err)
	}
	var values map[string]any
	if err := json.Unmarshal(raw, &values); err != nil {
		t.Fatalf("%s/de.json is not a flat JSON object: %v", auraSagaProbeLangDir, err)
	}
	if len(values) == 0 {
		t.Fatalf("%s/de.json is empty", auraSagaProbeLangDir)
	}
	for key, v := range values {
		s, ok := v.(string)
		if !ok {
			t.Errorf("%s/de.json: %s is not a string", auraSagaProbeLangDir, key)
			continue
		}
		if !strings.HasPrefix(key, "saga.probe.") {
			t.Errorf("%s/de.json: key %s does not start with saga.probe.", auraSagaProbeLangDir, key)
		}
		if strings.TrimSpace(s) == "" {
			t.Errorf("%s/de.json: %s is empty", auraSagaProbeLangDir, key)
		}
	}
}
```

- [ ] **Step 2: Run the guard**

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`
Expected: `ok  	aurago/ui	<seconds>s`. It passes on the first run because it guards files that Tasks 1–12 already created: the 17 modules listed in `modules.json` and `ui/lang/aura-saga/probe/de.json`. With `-v` the three lines are `--- PASS: TestAuraSagaModulesExist`, `--- PASS: TestAuraSagaCoreModulesAreDOMFree` and `--- PASS: TestAuraSagaProbeLocaleFolder`. If it fails, fix the module the message names. Do not weaken the guard.

- [ ] **Step 3: Write `ui/js/desktop/apps/aura-saga/AGENTS.md`**

````markdown
# AuraSaga: engine modules

## Purpose

This folder holds the AuraSaga text-adventure engine. Each module is a classic script in one IIFE that attaches to
the namespace `AuraSaga` (short `SG`); together they play a declarative story pack. The engine is a pure function:
`SG.engine.apply(pack, state, command) → { state, events }`. In phase P1 all 17 modules are DOM-free core modules
that run in Node. Presentation (P2) and the server AI (P3) consume the events and call only the frozen APIs.

## Ownership

- This guide owns the module rules of `ui/js/desktop/apps/aura-saga/`.
- Story packs, their text keys and the Markdown sources belong to `assets/aura-saga/AGENTS.md`.
- The frozen contract lives in section 2 of `docs/superpowers/plans/2026-12-04-aura-saga-p1-core-engine.md`: pack
  shapes, conditions, effects, state, command ids, events, text keys, module APIs, turn order, built pack and test
  kit. The design is `docs/superpowers/specs/2026-12-04-aura-saga-design.md`; the five stories are in
  `docs/superpowers/specs/2026-12-04-aura-saga-story-bible.md`. Both are git-ignored and live in the main checkout.
- Guards: `ui/desktop_aura_saga_test.go` (Go) and `scripts/aura-saga-test-kit.mjs` (Node vm sandbox, `check`,
  `summary`, `scanCore`, pack and table loaders).

## Local Contracts

### Load order

- `assets/aura-saga/modules.json` is the single source of the load order:
  `{ "version": 1, "base": "/js/desktop/apps/aura-saga/", "modules": [ { "file": "core.js", "kind": "core" } ] }`.
  `kind` is `core` or `dom`; every P1 module is `core`.
- P1 order: `core`, `rng`, `pack-schema`, `pack`, `rules`, `text`, `world`, `state`, `dialogue`, `commands`,
  `engine`, `triggers`, `lexicon`, `parser`, `director`, `ai-validate`, `save-core`.
- Every `.js` file in this folder is listed exactly once and every listed file exists (`TestAuraSagaModulesExist`).
  Add the row in the same commit as the file.
- Modules look each other up at call time (`SG.rules.test(...)` inside a function body), never at load time.

### File shape

- Line 1 is `/* AuraSaga <module>: <one-line summary>. DOM-free. */`, where `<module>` is the file name without `.js`.
- Then `(function (root) {`, `'use strict';`, `const SG = root.AuraSaga = root.AuraSaga || {};`. The last line is
  `})(typeof window !== 'undefined' ? window : globalThis);`.
- Classic scripts in ES2020: no ES modules, no build step, no dependencies.
- A module stays below 700 lines (`TestAuraSagaCoreModulesAreDOMFree`). The repo-wide guard
  `ui/desktop_js_line_budget_test.go` fails at 1100. Split before 700 and give the new file its own row in
  `modules.json`, before the modules that call it.

### Forbidden in core modules

Once the closing loader line is removed, a core module must not contain any of `Math.random(`, `Date.now(`,
`setTimeout`, `setInterval`, `requestAnimationFrame`, `document.`, `window.`, `localStorage.`, `.innerHTML`, `eval(`,
`new Function`, `import(`, `fetch(`, `http://`, `https://`. Comments count too, because the guard scans the raw source.
Inside the test kit sandbox, `Math.random` and `Date.now` throw.

### Purity and data

- No function mutates the `state` or `pack` it receives. Only the functions documented as working on a draft change
  data: `rules.apply`, `rules.pay`, `world.enter`, `dialogue.say`, `triggers.run` and `director.chronicle`. They
  change only the private deep copy that `engine.apply` or `engine.applyOption` made.
- `SG.pack.build` returns a deeply frozen pack with every default filled in (plan 2.11). No other module handles
  short forms.
- State and events are plain JSON data (plan 2.5, 2.7): no class instances, functions, `Map`s or cycles.
- All randomness comes from `SG.rng.fromSeed(seed, ...labels)`. Each new use gets a new label.
- Core modules emit text keys, never display strings: `saga.<story>.…` built with `SG.pack.textKey`, and
  `saga.ui.refuse.<why>` for generic refusals.
- Command ids, event shapes and the names of condition and effect nodes are exactly those of plan 2.3, 2.4, 2.6 and
  2.7. A new node, field or id form is a contract change.

### Clarifications to the contract

- A story verb with `target: 'none'` takes its cases from the `things.json` entry whose id equals the verb id. That
  entry is never listed in a place. The command id is the bare verb id; it is listed while one of the cases matches
  and disabled while that case's cost cannot be paid. Case text key: `thing.<verb>.<verb>.<say>`.
- `look:<id>` falls back to `thing.<id>.look.default` or `person.<id>.look.default`. A carried item or a slot pool
  member uses `item.<id>.look`.
- Slot pool members need not be in `story.items`. `slot:<slot>+<item>` is listed once the flag `found_<item>` is set.

## Work Guidance

- Read plan section 2 before changing a module and implement its shapes exactly. To change the contract, update the
  plan first, then the modules, the tests and both AuraSaga guides, all in one change.
- Keep the Node suites lean: they print `PASS <name>` per check and end with `ok <n> checks in <ms> ms`. Values from
  the vm sandbox have foreign prototypes, so compare them after `JSON.parse(JSON.stringify(value))`.
- Before editing an existing function, run the GitNexus impact check that the root `CLAUDE.md` requires.
- New `AGENTS.md` files and everything under `docs/` are git-ignored: `git add -f <path>`, then `git ls-files <path>`.

## Verification

- `node scripts/test-aura-saga-kit.mjs`, `node scripts/test-aura-saga-rules.mjs`, `node scripts/test-aura-saga-text.mjs`,
  `node scripts/test-aura-saga-save.mjs`, `node scripts/test-aura-saga-engine.mjs`, `node scripts/test-aura-saga-parser.mjs`,
  `node scripts/test-aura-saga-director.mjs`, `node scripts/test-aura-saga-validate.mjs`,
  `node scripts/test-aura-saga-compile.mjs`, `node scripts/test-aura-saga-probe.mjs`, `node scripts/test-aura-saga-lint.mjs`,
  `node scripts/test-aura-saga-sim.mjs`
- `go test ./ui -run "(?i)(AuraSaga)" -count=1`

## Child DOX Index

None.
````

- [ ] **Step 4: Write `assets/aura-saga/AGENTS.md`**

````markdown
# AuraSaga: writing a story pack

## Purpose

How to write an AuraSaga story: the nine pack files, the German Markdown sources, the text keys, and the tools that
compile, lint and simulate a story. The test story `probe` ("Die letzte Fähre", `ui/3d/aura-saga/v1/probe/`) is the
worked example. Read its files alongside this guide.

## Ownership

- This guide owns `assets/aura-saga/`: the module list, lexicon sources, parser golden phrases and story sources. It
  also owns the authoring rules for the shipped packs in `ui/3d/aura-saga/v1/<story>/` and the generated story
  locale files in `ui/lang/aura-saga/<story>/`.
- Engine module rules belong to `ui/js/desktop/apps/aura-saga/AGENTS.md`. The binding contract for every shape below
  is section 2 of `docs/superpowers/plans/2026-12-04-aura-saga-p1-core-engine.md`; this guide summarises it for
  authors and wins nothing over it. Story outlines live in
  `docs/superpowers/specs/2026-12-04-aura-saga-story-bible.md`.

## Local Contracts

### Where a story lives

| Path | Content |
| --- | --- |
| `ui/3d/aura-saga/v1/<story>/*.json` | The nine pack files (shipped) |
| `assets/aura-saga/stories/<story>/text/de/*.md` | German source text (not shipped) |
| `ui/lang/aura-saga/<story>/<locale>.json` | Compiled text, generated; never edit by hand |
| `assets/aura-saga/modules.json` | Engine load order (not story data) |
| `assets/aura-saga/lexicon/<locale>.json`, `parser-golden/<locale>.json` | Parser word lists and golden phrases |

All ids match `^[a-z][a-z0-9_]{0,39}$`. Until every translation exists, a story locale folder holds only `de.json`;
a folder that holds `en.json` must hold all 16 locales.

### The nine pack files

`story.json`: meta, meters, sets, slots, items, records, chapters with phases, story verbs, endings. `hud` is
`counter`, `pips`, `gauge` or `hidden`; a verb `target` is `none`, `thing` or `person`. `grades`, `music` and `synth`
are presentation data.

```json
{ "v": 1, "id": "probe", "sourceLocale": "de", "start": { "place": "steg", "beat": "prolog" },
  "meters": { "watches": { "min": 0, "max": 6, "start": 6, "hud": "counter" } },
  "sets": { "words": ["wasser", "licht"] }, "slots": { "tasche": { "cap": 2, "pool": ["brief", "lampe", "muschel"] } },
  "items": ["schluessel"], "records": { "fahrt": ["wahr", "schonend", "gefaerbt"] },
  "chapters": [ { "id": "abend", "phases": ["daemmerung", "nacht"] } ],
  "verbs": { "warten": { "target": "none" } }, "endings": ["ueberfahrt", "bleiben", "nacht"] }
```

`places.json`: a map of place ids. `open` missing means always open, and a closed place cannot be entered. The first
variant whose `when` holds is active. It can override `image`, replaces the description when `text` is true
(`place.<id>.variant.<variant>`), merges `exits` (`null` removes one) and replaces `things` and `people` when given.

```json
{ "ufer": { "exits": { "up": { "to": "steg" } },
    "things": ["fluss", { "id": "muschel", "when": { "not": { "flag": "found_muschel" } } }],
    "people": [ { "id": "kind" } ],
    "variants": [ { "id": "flut", "when": { "meter": "tide", "gte": 2 }, "text": true,
                    "exits": { "up": null, "boat": { "to": "kahn" } } } ] } }
```

`things.json`: `{ "verbs": { "<verb>": [case, …] } }`. A case is
`{ "when"?, "with"?, "cost"?, "do"?, "say"? }`. The first case whose `when` holds and whose `with` matches the
command wins. Its text key is `thing.<id>.<verb>.<say>`, and `say` defaults to `default`.

```json
{ "schrank": { "verbs": { "use": [
    { "when": { "not": { "has": "schluessel" } }, "cost": { "watches": 1 }, "do": [ { "give": "schluessel" } ] },
    { "say": "leer" } ] } } }
```

`people.json`: `{ "sheet"?, "dialogue": treeId, "ai"?: personaId, "verbs"?: { "<verb>": [case] } }`. `give` cases use
`with` for the item; `talk` needs no case.

```json
{ "faehrmann": { "dialogue": "faehrmann", "ai": "faehrmann" }, "kind": { "dialogue": "kind" } }
```

`dialogue.json`: greetings (first matching `say` wins) and topics. A topic is offered while its `when` holds, unless
it is a `once` topic that has been seen. Defaults: `once` false, `lines` 1.

```json
{ "kind": { "greet": [ { "when": { "inSet": "words", "id": "licht" }, "say": "wieder" }, { "say": "erst" } ],
    "topics": [ { "id": "wasser", "once": true, "lines": 2, "do": [ { "learn": { "set": "words", "id": "wasser" } } ] } ] } }
```

`beats.json`: key scenes. `do` applies when the beat starts. A beat with `choices` waits until one is chosen.

```json
{ "rast": { "lines": 1, "choices": [
    { "id": "bleiben", "do": [ { "set": "ende" }, { "ending": "bleiben" } ] }, { "id": "weiter", "do": [] } ] } }
```

`rules.json`: an array checked after every command, in file order, until none fires. `once` defaults to true.

```json
[ { "id": "nacht_faellt", "when": { "meter": "watches", "lte": 3 },
    "do": [ { "advance": "phase" }, { "add": { "tide": 1 } }, { "journal": "nacht" } ] } ]
```

`windows.json`: AI windows. `trigger` is `enter` (the player enters a place in `at`) or `phase` (a phase begins).
Every window needs at least `max(2, instances)` hand-written fallbacks. An option may apply one bundle.

```json
{ "begegnung": { "trigger": "enter", "at": ["steg"], "when": { "visited": "haus" }, "instances": 1,
    "reads": ["meter:helfer", "place"], "cast": ["faehrmann"],
    "bundles": { "mut": [ { "add": { "helfer": 1 } } ] }, "maxWords": 140,
    "fallbacks": [ { "id": "a", "lines": 2, "options": [ { "id": "ja", "bundle": "mut" }, { "id": "nein" } ] },
                   { "id": "b", "lines": 2, "options": [ { "id": "ja", "bundle": "mut" }, { "id": "nein" } ] } ] } }
```

`ai.json`: read by the server only. It holds the tone, world facts, personas (`knows` facts gated by `unlockedBy`,
`talkBundles`, `topics`, `fragments` per slot item), window briefs and gated secrets. `unlockedBy` is `beat:<id>`,
`flag:<id>` or `topic:<tree>.<id>`.

```json
{ "tone": "Knapp, konkret.", "world": ["Ein Fährsteg am Abend."],
  "persons": { "faehrmann": { "persona": "Alter Fährmann, wortkarg.", "knows": [ { "fact": "…", "unlockedBy": "beat:prolog" } ],
    "talkBundles": { "vertrauen": [ { "add": { "helfer": 1 } } ] }, "topics": ["fahrt"],
    "fragments": { "brief": { "has": "…", "lacks": "…" } } } },
  "windows": { "begegnung": { "purpose": "…", "brief": "…" } },
  "secrets": [ { "fact": "…", "unlockedBy": "flag:gehoert" } ] }
```

### Conditions (closed set; a missing condition is true)

| Node | Meaning |
| --- | --- |
| `{ "all": [c, …] }`, `{ "any": [c, …] }`, `{ "not": c }` | Boolean logic |
| `{ "flag": id }` | Flag is set |
| `{ "meter": id, "eq" \| "gte" \| "lte": n }`, `{ "meter": id, "between": [lo, hi] }` | Meter comparison, bounds inclusive |
| `{ "has": itemId }` | Item in the inventory |
| `{ "at": placeId }`, `{ "visited": placeId }` | Current place; place entered before |
| `{ "seen": "beat:<id>" \| "topic:<tree>.<id>" \| "window:<id>" \| "rule:<id>" }` | Was played |
| `{ "chapter": id }`, `{ "phase": id }` | Current chapter or phase |
| `{ "slot": id, "contains": itemId }`, `{ "slot": id, "gte" \| "lte": n }` | Slot content or count |
| `{ "inSet": setId, "id": memberId }` | Set member learned |
| `{ "record": entryId }`, `{ "record": entryId, "is": variantId }` | Record entry written (as that variant) |
| `{ "ending": id }` | Ending found in an earlier run (meta), not the current ending |
| `{ "chance": p, "salt": id }` | Seeded chance |

### Effects (closed set)

| Node | Meaning |
| --- | --- |
| `{ "set": flagId }`, `{ "clear": flagId }` | Set or clear a flag |
| `{ "add": { meterId: n } }`, `{ "setMeter": { meterId: n } }` | Change a meter, clamped to min and max |
| `{ "give": itemId }`, `{ "take": itemId }` | Inventory |
| `{ "move": placeId }` | Move the player, ignoring `open` and exits |
| `{ "learn": { "set": setId, "id": memberId } }` | Learn a set member |
| `{ "slotPut": { "slot": id, "id": itemId } }`, `{ "slotRemove": { "slot": id, "id": itemId } }` | Slot change; a put into a full slot is refused |
| `{ "record": { "entry": id, "variant": id } }` | Write a record entry |
| `{ "beat": beatId }` | Queue a beat |
| `{ "advance": "phase" }`, `{ "advance": "chapter" }` | Next phase or chapter; no-op at the end |
| `{ "journal": suffix }` | Journal line `journal.<suffix>` |
| `{ "cue": { "kind": "music" \| "sfx" \| "sprite" \| "fx" \| "grade", "id": id } }` | Presentation hint |
| `{ "ending": id }` | End the story |

A cost is `{ meterId: n }` with n > 0. An action whose cost would drop a meter below its min is listed as disabled.

### Story verbs, look texts and pool members

1. A story verb with `target: 'none'` takes its cases from the `things.json` entry whose id equals the verb id, for
   example `"warten": { "verbs": { "warten": [case, …] } }`. That entry is never listed in a place and needs no
   `thing.<verb>.name`, `.alias` or `.look.default`; the verb is named by `verb.<verb>.name` and `verb.<verb>.alias`.
   Case texts are `thing.<verb>.<verb>.<say>` (for example `thing.warten.warten.default`). The command id is the bare
   verb id. It is listed while one of its cases matches and disabled while that case's cost cannot be paid. A verb
   that should always be available ends with a case that has no `when`.
2. `look:<id>` is listed for every visible thing and person. Without a matching `look` case the engine uses
   `thing.<id>.look.default` or `person.<id>.look.default`, so every thing listed in a place and every person needs
   that key. Carried items use `item.<id>.look`, which is needed for every id in `story.items` and for every slot pool
   member.
3. Slot pool members need not be in `story.items`. They are named by `slot.<slot>.<item>.name` and need no
   `item.<id>.name|alias` unless they are also in `story.items`. The commands `slot:<slot>+<item>` and
   `slot:<slot>-<item>` are listed once the flag `found_<item>` is set; the effects of a find set that flag.

### Text keys

All keys start with `saga.<story>.`; in the Markdown sources you write them without that prefix:
`title`, `place.<id>.name|desc|closed`, `place.<id>.variant.<variant>`, `exit.<id>.name|alias` (custom exits),
`thing.<id>.name|alias`, `thing.<id>.<verb>.<say>`, `person.<id>.name|alias`, `person.<id>.<verb>.<say>`,
`item.<id>.name|alias|look`, `verb.<id>.name|alias`, `greet.<tree>.<say>`, `topic.<tree>.<id>.label`,
`topic.<tree>.<id>.<n>`, `beat.<id>.<n>`, `beat.<id>.choice.<choice>`, `window.<id>.<fallback>.<n>`,
`window.<id>.<fallback>.opt.<option>`, `record.<entry>.label`, `record.<entry>.<variant>`, `meter.<id>.name`,
`set.<set>.<member>.gloss`, `slot.<slot>.name`, `slot.<slot>.<item>.name`, `journal.<suffix>`,
`ending.<id>.title`, `ending.<id>.<n>` (lines run until a key is missing).

Aliases are one string with `|` between alternatives. Inline markers: `{meter:<id>}`, `{record:<entry>}` (the
recorded wording), `{name:<kind>.<id>}`, `[[word:<set>.<member>]]` (shown as an unknown glyph until learned, then
as the gloss).

### Markdown source format

```markdown
# Orte                       <- # and ## headings only structure the file
<!-- a comment line -->
### place.steg.desc
Graue Bretter laufen in den Fluss hinaus. Am Ende
liegt die Fähre an zwei Tauen.

Ein zweiter Absatz.
```

- A block starts at `### <key>`; the key matches `^[a-z0-9_]+(\.[a-z0-9_]+)*$`. The text runs to the next heading.
- A single line break inside a paragraph becomes a space. One or more blank lines between paragraphs become one
  `\n`. Leading and trailing blank lines are dropped. Lines starting with `<!--` are comments.
- Errors (exit 1, with file and line): text before the first key or outside a block, an invalid key, an empty block,
  and a key that appears twice across all files of the story and locale.
- Files are read in file-name order. Use `01-orte.md`, `02-figuren.md`, `03-szenen.md`, `04-system.md` as the probe
  does.

### Tools

- Compile: `node scripts/aura-saga-text.mjs <story>` writes `ui/lang/aura-saga/<story>/<sourceLocale>.json`.
  `--locale <code>` picks another source folder, `--check` writes nothing and exits 1 if the file is missing or
  stale, and `--root <dir>` uses another root.
- Lint: `node scripts/aura-saga-lint.mjs <story>`. It checks the schema, references, text keys, fallbacks, bundles
  and word caps.
- Simulate: `node scripts/aura-saga-sim.mjs <story>`. It runs a bounded state search and seeded random walks. A
  search that finishes inside its budget (`--max-states`) proves which endings are reachable and that no state is a
  dead end. A full-size story is too large for that (even the six-place test story is): then the report says
  "search incomplete", an ending counts as found when the search or a walk reached it, and the walks are the
  evidence against dead ends. It exits 1 for an ending nobody found, a dead end, a walk that got stuck or ran out of
  turns, or an error.
- New story skeleton: `node scripts/aura-saga-new.mjs <story>`.

## Work Guidance

Story quality rules (story bible, section 0):

- The collection's leitmotif is "What do we owe those who are not at the table?" Every story makes the player decide
  about someone absent. The motif is never stated.
1. No villains. Every opponent has a reason one could agree with; the conflict is between two justified claims.
2. No ending is "the right one". Every ending gains something and costs something, and the epilogue shows both. The
   failure ending follows from not deciding; it is never a game over in the middle of play.
3. One fixed truth per story. Choices change how much the player learns and what they make of it, never the facts.
4. Each story has one mechanic of its own that makes its theme felt (time pressure, written record, rising water,
   commandments, limited memory). It is built from the shared blocks (meters, conditions, place variants) without
   special code.
5. Language: terse, sensory, concrete. Second person singular, present tense. No explaining of feelings; things and
   actions carry them. At most 90 words per place description and 160 per key scene.
6. Puzzles are puzzles of understanding (who knows what, what a find means), not switch or combination puzzles. No
   dead ends: every state leads to at least one ending.
7. Scope of a launch story: 19–21 places, 7–9 characters, 3 major branches, 5 endings, 45–60 minutes per run,
   12,000–15,000 words of original text. One run shows about 55 % of the text.
- AI windows: each has a dramatic purpose, an allowed cast, allowed images and sprites, and narrow effects. It needs
  at least two hand-written fallbacks, and as many as it has appearances. Secrets stay out of the AI brief until they
  are unlocked. Fallbacks count towards the word budget.

Authoring patterns that the contract makes necessary:

- Conditions cannot see the current ending. Set a flag (the probe uses `ende`) as the first effect of every ending,
  and guard fallback ending rules such as "watches ran out" with `{ "not": { "flag": "ende" } }`.
- Keep one action that costs the budget meter available in every state (the probe's `warten`), plus a rule that ends
  the story when the meter reaches its min. Together they guarantee that every state reaches an ending.
- Never trap the player in a closed place. Being inside when a place closes is fine, but every place inside it needs
  an exit to a place that stays open.
- Ending lines have no conditions. To vary an ending, write a journal line from a rule that tests the ending place
  and the condition. Do the `move` in the command or in a rule, not in a beat: beats run after the rules and the
  rules do not run again.
- An ending that quotes `{record:<entry>}` should be reachable only once that entry is written.
- Give every story a clock: a meter or phase that some always-available command advances (in the test story
  `warten` costs a watch) and a rule that ends the story when it runs out. That is what keeps a state from becoming
  a dead end, and it is why the simulator's random walks always finish.
- Write one scripted walkthrough per ending into the story's own test, as `scripts/test-aura-saga-probe.mjs` does.
  For a full-size story that is the proof that each ending can be reached; the simulator only adds evidence.

## Verification

- `node scripts/aura-saga-text.mjs <story> --check`, `node scripts/aura-saga-lint.mjs <story>`,
  `node scripts/aura-saga-sim.mjs <story>`
- `node scripts/test-aura-saga-compile.mjs`, `node scripts/test-aura-saga-probe.mjs`
- `go test ./ui -run "(?i)(AuraSaga)" -count=1`

## Child DOX Index

None.
````

- [ ] **Step 5: Commit the guard and the guides**

```
git add ui/desktop_aura_saga_test.go
git add -f ui/js/desktop/apps/aura-saga/AGENTS.md assets/aura-saga/AGENTS.md
git diff --cached --name-only
```
Expected list (exactly):
```
assets/aura-saga/AGENTS.md
ui/desktop_aura_saga_test.go
ui/js/desktop/apps/aura-saga/AGENTS.md
```
```
git commit -m "test(aura-saga): Go guard for modules and probe locale, module and authoring guides" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- ui/desktop_aura_saga_test.go ui/js/desktop/apps/aura-saga/AGENTS.md assets/aura-saga/AGENTS.md
git ls-files ui/js/desktop/apps/aura-saga/AGENTS.md assets/aura-saga/AGENTS.md
```
Expected `git ls-files` output:
```
assets/aura-saga/AGENTS.md
ui/js/desktop/apps/aura-saga/AGENTS.md
```

- [ ] **Step 6: Add the index entries (check preconditions first)**

Run: `git ls-files -v AGENTS.md ui/js/desktop/apps/AGENTS.md` and `git diff --name-only -- AGENTS.md ui/js/desktop/apps/AGENTS.md`
Expected: `H AGENTS.md` and `H ui/js/desktop/apps/AGENTS.md`, and an empty diff. A line that starts with lower-case `h` means the file is flagged assume-unchanged, a known trap in this checkout where `git add` silently skips it. A non-empty diff means another session has pending edits in the file. In either case leave that file untouched, skip it in Step 7 and report it to the user. Do not change index flags.

Root `AGENTS.md`: in the table under `## Child DOX Index / cross-component routing`, insert this row directly after the existing row
`| StarTrader assets | \`assets/startrader/AGENTS.md\` | Ship/station/prop model pipeline (painted sheets, VARCO outputs, Blender, pack and manifest), generated image sheets and atlas, locale fragment sources; the repeatable and non-repeatable steps. |`
```
| AuraSaga | `assets/aura-saga/AGENTS.md`, `ui/js/desktop/apps/aura-saga/AGENTS.md` | Text-adventure engine (DOM-free core modules in `assets/aura-saga/modules.json` order) and story packs (nine JSON files in `ui/3d/aura-saga/v1/<story>/`, German Markdown sources compiled to `ui/lang/aura-saga/<story>/<locale>.json`); test story `probe`. Verify `node scripts/test-aura-saga-*.mjs` and `go test ./ui -run "(?i)(AuraSaga)"`. |
```

`ui/js/desktop/apps/AGENTS.md`: in `## Child DOX Index`, after the existing line
`- \`startrader/AGENTS.md\` — Space trading game modules: load order contract, DOM-free core rules, text keys, state classes, file map and traps.`
insert one blank line and then:
```
- `aura-saga/AGENTS.md` — Text-adventure engine modules: `AuraSaga` namespace, DOM-free core rules, 700-line limit, `modules.json` load order and the frozen P1 contract; story authoring is in `assets/aura-saga/AGENTS.md`.
```

No test enforces these entries. To prove the edit, run: `git diff -U0 -- AGENTS.md ui/js/desktop/apps/AGENTS.md`
Expected: exactly the two `+` lines above (plus the blank `+` line in `ui/js/desktop/apps/AGENTS.md`) and no `-` line.

- [ ] **Step 7: Commit the index entries**

```
git add AGENTS.md ui/js/desktop/apps/AGENTS.md
git diff --cached --name-only
```
Expected list (exactly; drop a file that Step 6 skipped):
```
AGENTS.md
ui/js/desktop/apps/AGENTS.md
```
```
git commit -m "docs(aura-saga): route the AuraSaga guides in the DOX indexes" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- AGENTS.md ui/js/desktop/apps/AGENTS.md
```


---

## Part E — Linter, simulator, scaffold, final run (Tasks 14–16)

### Task 14: Story linter

**Files:**
- Create: `scripts/aura-saga-lint.mjs`
- Test: `scripts/test-aura-saga-lint.mjs`

- [ ] **Step 1: Write the failing test `scripts/test-aura-saga-lint.mjs`**

```js
// AuraSaga linter suite: the probe story lints clean, and each mutated copy trips the check it targets.
import assert from 'node:assert/strict';
import { check, summary, readPackFiles, readTable, ROOT_DIR } from './aura-saga-test-kit.mjs';
import { lintFiles, lintStory } from './aura-saga-lint.mjs';

const BASE_FILES = readPackFiles('ui/3d/aura-saga/v1/probe');
const BASE_TABLE = readTable('ui/lang/aura-saga/probe/de.json');
const START = BASE_FILES.story.start.place;
const PREFIX = `saga.${BASE_FILES.story.id}.`;
const DESC = `${PREFIX}place.${START}.desc`;

function mutate(change, options = { locale: 'de', artFiles: null }) {
    const files = JSON.parse(JSON.stringify(BASE_FILES));
    const table = JSON.parse(JSON.stringify(BASE_TABLE));
    change(files, table);
    return lintFiles(files, table, options);
}

function expectError(result, test, label) {
    assert.ok(result.errors.some(test), `${label}; errors were:\n${result.errors.join('\n')}`);
}

await check('probe lints without errors', () => {
    const result = lintStory('probe', { locale: 'de', root: ROOT_DIR });
    console.log(`NOTE probe lint warnings: ${result.warnings.length}`);
    assert.deepEqual(result.errors, []);
});

await check('a removed text key is an error', () => {
    const key = `${PREFIX}place.${START}.name`;
    assert.ok(key in BASE_TABLE, `probe table has ${key}`);
    const result = mutate((files, table) => {
        delete table[key];
    });
    expectError(result, (e) => e.includes(`missing key ${key}`), 'missing key reported');
});

await check('an unknown marker is an error', () => {
    const result = mutate((files, table) => {
        table[DESC] = `${table[DESC]} {foo:bar}`;
    });
    expectError(result, (e) => e.includes('unknown marker {foo:bar}'), 'unknown marker reported');
});

await check('a 100-word place description is an error', () => {
    const result = mutate((files, table) => {
        table[DESC] = Array(100).fill('Wort').join(' ');
    });
    expectError(result, (e) => e.includes(`${DESC} has 100 words (max 90)`), 'word cap reported');
});

await check('a bundle with an ending effect is an error', () => {
    const windowId = Object.keys(BASE_FILES.windows)
        .find((id) => Object.keys(BASE_FILES.windows[id].bundles || {}).length > 0);
    assert.ok(windowId, 'probe has a window with a bundle');
    const bundleId = Object.keys(BASE_FILES.windows[windowId].bundles)[0];
    const result = mutate((files) => {
        files.windows[windowId].bundles[bundleId].push({ ending: files.story.endings[0] });
    });
    expectError(result, (e) => e.includes('forbidden effect ending')
        || (e.startsWith('schema:') && e.includes(bundleId)), 'forbidden bundle effect reported');
});

await check('a window without an AI brief is an error', () => {
    const windowId = Object.keys(BASE_FILES.windows)[0];
    const result = mutate((files) => {
        delete files.ai.windows[windowId];
    });
    expectError(result, (e) => e.includes(`window ${windowId} missing in ai.windows`), 'missing brief reported');
});

await check('an unreachable place is an error', () => {
    const result = mutate((files) => {
        files.places.zz_insel = JSON.parse(JSON.stringify(files.places[START]));
    });
    expectError(result, (e) => e.includes('place zz_insel is unreachable'), 'unreachable place reported');
});

await check('a missing art file is an error', () => {
    const result = mutate((files) => {
        files.places[START].image = 'zz_bild';
    }, { locale: 'de', artFiles: [] });
    expectError(result, (e) => e.includes('zz_bild.webp missing'), 'missing art reported');
});

await check('a stock phrase is a warning', () => {
    const result = mutate((files, table) => {
        table[DESC] = 'Plötzlich knarrt der Steg unter deinen Füßen.';
    });
    assert.ok(result.warnings.some((w) => w.includes(`${DESC} contains stock phrase "plötzlich"`)),
        result.warnings.join('\n'));
});

summary();
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `node scripts/test-aura-saga-lint.mjs`
Expected: exit code 1 with `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…\scripts\aura-saga-lint.mjs' imported from …\scripts\test-aura-saga-lint.mjs`, and no `PASS` line. It fails because the linter does not exist yet.

- [ ] **Step 3: Write the linter `scripts/aura-saga-lint.mjs`**

```js
// AuraSaga story linter: schema, text keys, markers, word caps, windows, AI brief, reachability, art and prose.
// Usage: node scripts/aura-saga-lint.mjs <story> [--locale <code>] [--root <dir>]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCore, ROOT_DIR } from './aura-saga-test-kit.mjs';

export const PACK_FILES = ['story', 'places', 'things', 'people', 'dialogue', 'beats', 'rules', 'windows', 'ai'];
export const ID_RE = /^[a-z][a-z0-9_]{0,39}$/;

// Stock phrases of German genre prose, lower case. Reported as warnings for locale de only.
export const STOCK_PHRASES_DE = [
    'ein schauer läuft',
    'ein kalter schauer',
    'das herz schlägt dir bis zum hals',
    'plötzlich',
    'auf einmal',
    'irgendwie',
    'du spürst, wie',
    'du fühlst',
    'eine seltsame',
    'wie aus dem nichts',
    'die zeit scheint stillzustehen',
    'ohne zu zögern',
    'tief in deinem inneren',
    'wie gebannt',
];

const NEED = ['core', 'pack-schema', 'pack', 'text'];
const PLACE_WORDS = 90;
const BEAT_WORDS = 160;
const BUNDLE_EFFECTS = ['add', 'set', 'clear', 'learn', 'give'];
const READ_WORDS = ['place', 'chapter', 'phase'];
const MARKER_RE = /\{([^{}]*)\}|\[\[([^\[\]]*)\]\]/g;

let sg = null;
function core() {
    if (!sg) sg = loadCore(NEED);
    return sg;
}

const plain = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const list = (v) => (Array.isArray(v) ? v : []);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const keys = (v) => Object.keys(obj(v));
const has = (o, k) => Boolean(o) && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const filled = (v) => typeof v === 'string' && v.trim() !== '';

export function isEntry(metaUrl) {
    return Boolean(process.argv[1])
        && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(metaUrl).toLowerCase();
}

export function packDir(storyId, root = ROOT_DIR) {
    return path.join(root, 'ui', '3d', 'aura-saga', 'v1', storyId);
}

export function readStoryFiles(storyId, root = ROOT_DIR) {
    const dir = packDir(storyId, root);
    const files = {};
    for (const name of PACK_FILES) {
        const file = path.join(dir, `${name}.json`);
        if (!fs.existsSync(file)) throw new Error(`missing pack file ${path.relative(root, file)}`);
        files[name] = JSON.parse(fs.readFileSync(file, 'utf8'));
    }
    return files;
}

export function readStoryTable(storyId, locale = 'de', root = ROOT_DIR) {
    const file = path.join(root, 'ui', 'lang', 'aura-saga', storyId, `${locale}.json`);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

export function stripMarkers(text) {
    return String(text).replace(MARKER_RE, ' ');
}

function itemIds(story) {
    const out = new Set(list(story.items));
    for (const slot of keys(story.slots)) for (const item of list(obj(story.slots[slot]).pool)) out.add(item);
    return out;
}

// Effects are found by shape anywhere outside condition positions (`when`, `open`), so effect lists in every part
// of the pack count: cases (verb entries included), topics, beats, choices, rules and bundles. `{ "ending": id }`
// inside a condition is the meta condition and is skipped by position. Flags count when any set or clear effect
// or any flag condition names them.
function scanPack(pack) {
    const found = { move: new Set(), beat: new Set(), ending: new Set(), journal: new Set(), flags: new Set() };
    const walk = (node, inCondition) => {
        if (Array.isArray(node)) {
            for (const item of node) walk(item, inCondition);
            return;
        }
        if (!node || typeof node !== 'object') return;
        if (typeof node.flag === 'string') found.flags.add(node.flag);
        if (!inCondition) {
            if (typeof node.move === 'string') found.move.add(node.move);
            if (typeof node.beat === 'string') found.beat.add(node.beat);
            if (typeof node.ending === 'string') found.ending.add(node.ending);
            if (typeof node.journal === 'string') found.journal.add(node.journal);
            if (typeof node.clear === 'string') found.flags.add(node.clear);
            if (typeof node.set === 'string' && !('id' in node)) found.flags.add(node.set);
        }
        for (const key of Object.keys(node)) walk(node[key], inCondition || key === 'when' || key === 'open');
    };
    walk({
        places: pack.places, things: pack.things, people: pack.people, dialogue: pack.dialogue,
        beats: pack.beats, rules: pack.rules, windows: pack.windows, ai: pack.ai,
    }, false);
    return found;
}

function requiredKeys(SG, pack, found) {
    const req = new Map();
    const allowed = new Set();
    const need = (suffix, where) => {
        if (!req.has(suffix)) req.set(suffix, where);
    };
    const needLines = (base, count, where) => {
        for (let n = 1; n <= Number(count || 0); n += 1) need(`${base}.${n}`, where);
    };
    const story = pack.story;
    need('title', 'story.json');
    for (const id of keys(story.meters)) need(`meter.${id}.name`, 'story.json');
    for (const set of keys(story.sets)) {
        for (const member of list(story.sets[set])) need(`set.${set}.${member}.gloss`, 'story.json');
    }
    for (const slot of keys(story.slots)) {
        need(`slot.${slot}.name`, 'story.json');
        for (const item of list(obj(story.slots[slot]).pool)) {
            need(`slot.${slot}.${item}.name`, 'story.json');
            need(`item.${item}.look`, 'story.json');
            allowed.add(`item.${item}.name`);
            allowed.add(`item.${item}.alias`);
        }
    }
    for (const item of list(story.items)) {
        for (const part of ['name', 'alias', 'look']) need(`item.${item}.${part}`, 'story.json');
    }
    for (const entry of keys(story.records)) {
        need(`record.${entry}.label`, 'story.json');
        for (const variant of list(story.records[entry])) need(`record.${entry}.${variant}`, 'story.json');
    }
    const verbEntries = new Set();
    for (const verb of keys(story.verbs)) {
        need(`verb.${verb}.name`, 'story.json');
        need(`verb.${verb}.alias`, 'story.json');
        if (obj(story.verbs[verb]).target === 'none') verbEntries.add(verb);
    }
    for (const id of list(story.endings)) {
        need(`ending.${id}.title`, 'story.json');
        need(`ending.${id}.1`, 'story.json');
    }
    const exitIds = new Set();
    for (const id of keys(pack.places)) {
        const place = obj(pack.places[id]);
        need(`place.${id}.name`, 'places.json');
        need(`place.${id}.desc`, 'places.json');
        if (place.open) need(`place.${id}.closed`, 'places.json');
        for (const dir of keys(place.exits)) exitIds.add(dir);
        for (const variant of list(place.variants)) {
            if (variant.text === true) need(`place.${id}.variant.${variant.id}`, 'places.json');
            const exits = obj(variant.exits);
            for (const dir of Object.keys(exits)) if (exits[dir]) exitIds.add(dir);
        }
    }
    for (const dir of exitIds) {
        if (SG.DIRS.includes(dir)) continue;
        need(`exit.${dir}.name`, 'places.json');
        need(`exit.${dir}.alias`, 'places.json');
    }
    const cases = (kind, id, verbs, where) => {
        for (const verb of keys(verbs)) {
            for (const entry of list(verbs[verb])) need(`${kind}.${id}.${verb}.${obj(entry).say || 'default'}`, where);
        }
    };
    for (const id of keys(pack.things)) {
        if (!verbEntries.has(id)) {
            for (const part of ['name', 'alias', 'look.default']) need(`thing.${id}.${part}`, 'things.json');
        }
        cases('thing', id, obj(pack.things[id]).verbs, 'things.json');
    }
    for (const id of keys(pack.people)) {
        for (const part of ['name', 'alias', 'look.default']) need(`person.${id}.${part}`, 'people.json');
        cases('person', id, obj(pack.people[id]).verbs, 'people.json');
    }
    for (const tree of keys(pack.dialogue)) {
        const dialogue = obj(pack.dialogue[tree]);
        for (const greet of list(dialogue.greet)) need(`greet.${tree}.${obj(greet).say || 'default'}`, 'dialogue.json');
        for (const topic of list(dialogue.topics)) {
            need(`topic.${tree}.${topic.id}.label`, 'dialogue.json');
            needLines(`topic.${tree}.${topic.id}`, topic.lines, 'dialogue.json');
        }
    }
    for (const id of keys(pack.beats)) {
        const beat = obj(pack.beats[id]);
        needLines(`beat.${id}`, beat.lines, 'beats.json');
        for (const choice of list(beat.choices)) need(`beat.${id}.choice.${choice.id}`, 'beats.json');
    }
    for (const id of keys(pack.windows)) {
        for (const fallback of list(obj(pack.windows[id]).fallbacks)) {
            needLines(`window.${id}.${fallback.id}`, fallback.lines, 'windows.json');
            for (const option of list(fallback.options)) {
                need(`window.${id}.${fallback.id}.opt.${option.id}`, 'windows.json');
            }
        }
    }
    for (const suffix of found.journal) need(`journal.${suffix}`, 'journal effect');
    return { req, allowed };
}

function isExtraEndingLine(suffix, prefix, table, endings) {
    const match = /^ending\.([a-z][a-z0-9_]*)\.(\d+)$/.exec(suffix);
    if (!match || !endings.includes(match[1])) return false;
    const n = Number(match[2]);
    if (n < 2) return false;
    for (let k = 1; k < n; k += 1) if (!has(table, `${prefix}ending.${match[1]}.${k}`)) return false;
    return true;
}

function checkText(SG, pack, table, prefix, found, errors, warnings) {
    const { req, allowed } = requiredKeys(SG, pack, found);
    for (const [suffix, where] of req) {
        const key = prefix + suffix;
        if (!has(table, key)) errors.push(`text: missing key ${key} (${where})`);
        else if (!filled(table[key])) errors.push(`text: empty key ${key} (${where})`);
    }
    const endings = Array.from(list(pack.story.endings), String);
    for (const key of Object.keys(table)) {
        if (!key.startsWith(prefix)) {
            warnings.push(`text: key ${key} does not belong to story ${pack.story.id}`);
            continue;
        }
        const suffix = key.slice(prefix.length);
        if (req.has(suffix) || allowed.has(suffix) || isExtraEndingLine(suffix, prefix, table, endings)) continue;
        warnings.push(`text: unused key ${key}`);
    }
}

function checkMarkers(pack, table, errors) {
    const story = pack.story;
    const items = itemIds(story);
    const exists = {
        place: (id) => has(pack.places, id),
        thing: (id) => has(pack.things, id),
        person: (id) => has(pack.people, id),
        item: (id) => items.has(id),
    };
    const problem = (raw, curly, square) => {
        let m;
        if (curly !== undefined) {
            if ((m = /^meter:([a-z][a-z0-9_]*)$/.exec(curly))) {
                return has(story.meters, m[1]) ? null : `${raw} names an unknown meter`;
            }
            if ((m = /^record:([a-z][a-z0-9_]*)$/.exec(curly))) {
                return has(story.records, m[1]) ? null : `${raw} names an unknown record entry`;
            }
            if ((m = /^name:(place|thing|person|item)\.([a-z][a-z0-9_]*)$/.exec(curly))) {
                return exists[m[1]](m[2]) ? null : `${raw} names an unknown ${m[1]}`;
            }
            return `unknown marker ${raw}`;
        }
        if ((m = /^word:([a-z][a-z0-9_]*)\.([a-z][a-z0-9_]*)$/.exec(square))) {
            return list(obj(story.sets)[m[1]]).includes(m[2]) ? null : `${raw} names an unknown set member`;
        }
        return `unknown marker ${raw}`;
    };
    for (const [key, text] of Object.entries(table)) {
        if (typeof text !== 'string') continue;
        for (const match of text.matchAll(MARKER_RE)) {
            const found = problem(match[0], match[1], match[2]);
            if (found) errors.push(`marker: ${found} in ${key}`);
        }
    }
}

function checkWords(SG, pack, table, prefix, errors) {
    const count = (text) => Number(SG.text.wordCount(stripMarkers(text)));
    const cap = (suffix, max) => {
        const key = prefix + suffix;
        if (typeof table[key] !== 'string') return;
        const n = count(table[key]);
        if (n > max) errors.push(`words: ${key} has ${n} words (max ${max})`);
    };
    for (const id of keys(pack.places)) {
        cap(`place.${id}.desc`, PLACE_WORDS);
        for (const variant of list(obj(pack.places[id]).variants)) {
            if (variant.text === true) cap(`place.${id}.variant.${variant.id}`, PLACE_WORDS);
        }
    }
    for (const id of keys(pack.beats)) {
        for (let n = 1; n <= Number(obj(pack.beats[id]).lines || 0); n += 1) cap(`beat.${id}.${n}`, BEAT_WORDS);
    }
    for (const id of keys(pack.windows)) {
        const win = obj(pack.windows[id]);
        const max = Number(win.maxWords || 140);
        for (const fallback of list(win.fallbacks)) {
            let total = 0;
            for (let n = 1; n <= Number(fallback.lines || 0); n += 1) {
                const text = table[`${prefix}window.${id}.${fallback.id}.${n}`];
                if (typeof text === 'string') total += count(text);
            }
            if (total > max) errors.push(`words: window ${id} fallback ${fallback.id} has ${total} words (max ${max})`);
        }
    }
}

function bundleProblems(effects, where) {
    if (!Array.isArray(effects)) return [`${where} is not a list of effects`];
    const out = [];
    for (const effect of effects) {
        const kind = Object.keys(obj(effect))[0] || 'none';
        if (!BUNDLE_EFFECTS.includes(kind)) {
            out.push(`${where} has forbidden effect ${kind}`);
            continue;
        }
        if (kind !== 'add') continue;
        const amounts = obj(effect.add);
        for (const meter of Object.keys(amounts)) {
            const n = amounts[meter];
            if (typeof n !== 'number' || n < -2 || n > 2) out.push(`${where} adds ${n} to ${meter} (allowed -2 to 2)`);
        }
    }
    return out;
}

function checkWindows(pack, found, errors) {
    const story = pack.story;
    const items = itemIds(story);
    const known = {
        meter: (id) => has(story.meters, id),
        flag: (id) => found.flags.has(id),
        slot: (id) => has(story.slots, id),
        set: (id) => has(story.sets, id),
        record: (id) => has(story.records, id),
        item: (id) => items.has(id),
    };
    for (const id of keys(pack.windows)) {
        const win = obj(pack.windows[id]);
        const bundles = obj(win.bundles);
        for (const bundle of Object.keys(bundles)) {
            errors.push(...bundleProblems(bundles[bundle], `windows.json: window ${id} bundle ${bundle}`));
        }
        for (const fallback of list(win.fallbacks)) {
            for (const option of list(fallback.options)) {
                if (option.bundle != null && !has(bundles, option.bundle)) {
                    errors.push(`windows.json: window ${id} fallback ${fallback.id} option ${option.id} names missing bundle ${option.bundle}`);
                }
            }
        }
        for (const read of list(win.reads)) {
            if (READ_WORDS.includes(read)) continue;
            const match = /^(meter|flag|slot|set|record|item):(.+)$/.exec(String(read));
            if (!match) errors.push(`windows.json: window ${id} reads ${read}: unknown prefix`);
            else if (!known[match[1]](match[2])) errors.push(`windows.json: window ${id} reads ${read}: no such ${match[1]}`);
        }
    }
}

function checkAi(pack, errors) {
    const ai = obj(pack.ai);
    const personas = obj(ai.persons);
    const briefs = obj(ai.windows);
    for (const id of keys(pack.people)) {
        const persona = obj(pack.people[id]).ai;
        if (persona == null) continue;
        if (!has(personas, persona) || !filled(obj(personas[persona]).persona)) {
            errors.push(`ai.json: person ${id} uses persona ${persona}, which has no persona text in ai.persons`);
        }
    }
    for (const id of keys(pack.windows)) {
        if (!has(briefs, id)) {
            errors.push(`ai.json: window ${id} missing in ai.windows`);
            continue;
        }
        const brief = obj(briefs[id]);
        if (!filled(brief.purpose) || !filled(brief.brief)) {
            errors.push(`ai.json: window ${id} needs a non-empty purpose and brief`);
        }
    }
    for (const id of Object.keys(personas)) {
        const talkBundles = obj(obj(personas[id]).talkBundles);
        for (const bundle of Object.keys(talkBundles)) {
            errors.push(...bundleProblems(talkBundles[bundle], `ai.json: persona ${id} talk bundle ${bundle}`));
        }
    }
}

function checkReach(pack, found, errors) {
    const start = obj(pack.story.start);
    const targets = new Set([start.place]);
    const addExits = (exits) => {
        const map = obj(exits);
        for (const dir of Object.keys(map)) if (map[dir] && map[dir].to) targets.add(map[dir].to);
    };
    for (const id of keys(pack.places)) {
        const place = obj(pack.places[id]);
        addExits(place.exits);
        for (const variant of list(place.variants)) addExits(variant.exits);
    }
    for (const id of found.move) targets.add(id);
    for (const id of keys(pack.places)) {
        if (!targets.has(id)) errors.push(`places.json: place ${id} is unreachable (no exit, move effect or start leads there)`);
    }
    const queued = new Set(found.beat);
    if (start.beat) queued.add(start.beat);
    for (const id of keys(pack.beats)) {
        if (!queued.has(id)) errors.push(`beats.json: beat ${id} is never queued (no beat effect and not the start beat)`);
    }
    for (const id of list(pack.story.endings)) {
        if (!found.ending.has(id)) errors.push(`story.json: ending ${id} is never set by an ending effect`);
    }
}

function checkArt(pack, artFiles, errors, warnings) {
    if (!Array.isArray(artFiles)) {
        warnings.push('art folder missing, image checks skipped');
        return;
    }
    const have = new Set(artFiles);
    const need = (image, where) => {
        if (filled(image) && !have.has(`${image}.webp`)) errors.push(`art: image ${image}.webp missing (${where})`);
    };
    for (const id of keys(pack.places)) {
        const place = obj(pack.places[id]);
        need(place.image, `places.json place ${id}`);
        for (const variant of list(place.variants)) need(variant.image, `places.json place ${id} variant ${variant.id}`);
    }
    for (const id of keys(pack.beats)) need(obj(obj(pack.beats[id]).scene).image, `beats.json beat ${id}`);
    for (const id of keys(pack.windows)) {
        for (const image of list(obj(pack.windows[id]).images)) need(image, `windows.json window ${id}`);
    }
}

function checkProse(table, warnings) {
    for (const [key, text] of Object.entries(table)) {
        if (typeof text !== 'string') continue;
        const lower = text.toLowerCase();
        for (const phrase of STOCK_PHRASES_DE) {
            if (lower.includes(phrase)) warnings.push(`prose: ${key} contains stock phrase "${phrase}"`);
        }
    }
}

export function lintFiles(files, table, options = {}) {
    const SG = core();
    const locale = options.locale || 'de';
    const errors = [];
    const warnings = [];
    const schema = Array.from(SG.packSchema.check(plain(files)) || [], String);
    if (schema.length) return { errors: schema.map((msg) => `schema: ${msg}`), warnings };
    let pack;
    try {
        pack = SG.pack.build(plain(files));
    } catch (err) {
        return { errors: [`pack: ${err && err.message ? err.message : String(err)}`], warnings };
    }
    const flat = obj(table);
    const prefix = `saga.${pack.story.id}.`;
    const found = scanPack(pack);
    checkText(SG, pack, flat, prefix, found, errors, warnings);
    checkMarkers(pack, flat, errors);
    checkWords(SG, pack, flat, prefix, errors);
    checkWindows(pack, found, errors);
    checkAi(pack, errors);
    checkReach(pack, found, errors);
    checkArt(pack, Array.isArray(options.artFiles) ? options.artFiles : null, errors, warnings);
    if (locale === 'de') checkProse(flat, warnings);
    return { errors, warnings };
}

export function lintStory(storyId, { locale = 'de', root = ROOT_DIR } = {}) {
    if (!ID_RE.test(String(storyId))) return { errors: [`story: invalid story id ${storyId}`], warnings: [] };
    let files;
    try {
        files = readStoryFiles(storyId, root);
    } catch (err) {
        return { errors: [`story: ${err.message}`], warnings: [] };
    }
    const table = readStoryTable(storyId, locale, root);
    const artDir = path.join(packDir(storyId, root), 'art');
    const artFiles = fs.existsSync(artDir) ? fs.readdirSync(artDir) : null;
    return lintFiles(files, table, { locale, artFiles });
}

function parseArgs(argv) {
    const args = { story: null, locale: 'de', root: ROOT_DIR };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--locale') args.locale = String(argv[++i] || '');
        else if (arg === '--root') args.root = path.resolve(String(argv[++i] || '.'));
        else if (!arg.startsWith('--') && args.story === null) args.story = arg;
        else throw new Error(`unknown argument ${arg}`);
    }
    if (!args.story || !args.locale) {
        throw new Error('usage: node scripts/aura-saga-lint.mjs <story> [--locale <code>] [--root <dir>]');
    }
    return args;
}

function main() {
    let args;
    try {
        args = parseArgs(process.argv.slice(2));
    } catch (err) {
        console.error(err.message);
        process.exitCode = 1;
        return;
    }
    const result = lintStory(args.story, { locale: args.locale, root: args.root });
    for (const msg of result.errors) console.log(`ERROR ${msg}`);
    for (const msg of result.warnings) console.log(`WARN ${msg}`);
    console.log(`lint ${args.story}: ${result.errors.length} errors, ${result.warnings.length} warnings`);
    process.exitCode = result.errors.length ? 1 : 0;
}

if (isEntry(import.meta.url)) main();
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `node scripts/test-aura-saga-lint.mjs`
Expected (the warnings count is printed, not asserted):
```
NOTE probe lint warnings: <w>
PASS probe lints without errors
PASS a removed text key is an error
PASS an unknown marker is an error
PASS a 100-word place description is an error
PASS a bundle with an ending effect is an error
PASS a window without an AI brief is an error
PASS an unreachable place is an error
PASS a missing art file is an error
PASS a stock phrase is a warning
ok 9 checks in <ms> ms
```
If `probe lints without errors` fails, the assertion diff lists the error lines. Fix the probe pack or its Markdown (Task 12 files), not the linter, unless the error contradicts plan section 2.

Then run: `node scripts/aura-saga-lint.mjs probe`
Expected: `WARN …` lines (at least `WARN art folder missing, image checks skipped`), then `lint probe: 0 errors, <w> warnings`, exit code 0.

- [ ] **Step 5: Commit**

Run the GitNexus change check first: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .`. A result with `partial: true` or `truncated: true` is not clean, so re-run it until it is complete. Then:
```
git add scripts/aura-saga-lint.mjs scripts/test-aura-saga-lint.mjs
git diff --cached --name-only
```
Expected list:
```
scripts/aura-saga-lint.mjs
scripts/test-aura-saga-lint.mjs
```
```
git commit -m "feat(aura-saga): story linter for keys, markers, word caps, windows, AI brief, reachability, art, prose" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/aura-saga-lint.mjs scripts/test-aura-saga-lint.mjs
```

### Task 15: Story simulator

**Files:**
- Create: `scripts/aura-saga-sim.mjs`
- Test: `scripts/test-aura-saga-sim.mjs`

- [ ] **Step 1: Write the failing test `scripts/test-aura-saga-sim.mjs`**

```js
// AuraSaga simulator suite: a tiny story is searched completely (proof), the probe story by budget and walks
// (evidence), and broken copies are caught.
import assert from 'node:assert/strict';
import { check, summary, readPackFiles, readTable, ROOT_DIR } from './aura-saga-test-kit.mjs';
import { simulateFiles, simulateStory } from './aura-saga-sim.mjs';

const FILES = readPackFiles('ui/3d/aura-saga/v1/probe');
const TABLE = readTable('ui/lang/aura-saga/probe/de.json');
const clone = (v) => JSON.parse(JSON.stringify(v));
let probe = null;

// Two places and one rule: walking east ends the story. Small enough for a complete search.
function tiny() {
    return {
        story: {
            v: 1, id: 'winzig', sourceLocale: 'de', start: { place: 'a' },
            meters: {}, sets: {}, slots: {}, items: [], records: {},
            chapters: [{ id: 'tag', phases: ['morgen'] }], verbs: {}, endings: ['ziel'],
        },
        places: { a: { image: 'a', exits: { e: { to: 'b' } } }, b: { image: 'b', exits: { w: { to: 'a' } } } },
        things: {}, people: {}, dialogue: {}, beats: {},
        rules: [{ id: 'ankunft', when: { at: 'b' }, do: [{ ending: 'ziel' }] }],
        windows: {},
        ai: { tone: '', world: [], persons: {}, windows: {}, secrets: [] },
    };
}

await check('a complete search proves the ending and finds no dead end', () => {
    const report = simulateFiles(tiny(), {}, { walks: 20 });
    assert.deepEqual(report.errors, []);
    assert.equal(report.truncated, false);
    assert.equal(report.states, 2);
    assert.deepEqual(report.endings.ziel, { reachable: true, by: 'search', shortest: ['go:e'] });
    assert.deepEqual(report.unreachableEndings, []);
    assert.deepEqual(report.deadEnds, []);
    assert.equal(report.walks.stuck + report.walks.unfinished, 0);
    assert.equal(report.walks.endings.ziel, 20);
});

await check('a complete search finds a dead end, and a walk into it never ends', () => {
    const files = tiny();
    files.places.a.exits.down = { to: 'grube' };
    files.places.grube = { image: 'grube', exits: {} };
    const report = simulateFiles(files, {}, { walks: 20, maxTurns: 40 });
    assert.deepEqual(report.errors, []);
    assert.equal(report.truncated, false);
    assert.deepEqual(report.deadEnds, [{ path: ['go:down'] }]);
    assert.ok(report.walks.unfinished > 0, JSON.stringify(report.walks.endings));
    assert.equal(report.walks.stuck, 0);
    assert.equal(report.walks.problems[0].kind, 'unfinished');
    assert.equal(report.walks.problems[0].tail.length, 12);
});

await check('probe: every ending is found within a small budget', () => {
    probe = simulateFiles(clone(FILES), TABLE, { seed: 'sim', maxStates: 3000, walks: 200 });
    console.log(`NOTE probe: ${probe.states} states${probe.truncated ? ' (search incomplete)' : ''}; per walk `
        + `${probe.walks.avgTurns.toFixed(1)} turns, ${Math.round(probe.walks.avgWords)} words, `
        + `${probe.walks.avgMinutes.toFixed(1)} minutes`);
    assert.deepEqual(probe.errors, []);
    for (const id of ['ueberfahrt', 'bleiben', 'nacht']) {
        assert.ok(probe.endings[id], `ending ${id} is reported`);
        assert.equal(probe.endings[id].reachable, true, `ending ${id} is reachable`);
        assert.ok(probe.endings[id].shortest.length > 0, `ending ${id} has a path`);
    }
    assert.deepEqual(probe.unreachableEndings, []);
    assert.deepEqual(probe.deadEnds, []);
});

await check('probe: no walk gets stuck or runs out of turns', () => {
    assert.equal(probe.walks.count, 200);
    assert.equal(probe.walks.stuck, 0, JSON.stringify(probe.walks.problems));
    assert.equal(probe.walks.unfinished, 0, JSON.stringify(probe.walks.problems));
    const ended = Object.values(probe.walks.endings).reduce((sum, n) => sum + n, 0);
    assert.equal(ended, 200, JSON.stringify(probe.walks.endings));
});

await check('probe: an ending that nothing sets any more is reported', () => {
    const files = clone(FILES);
    const before = files.rules.length;
    files.rules = files.rules.filter((rule) => !(Array.isArray(rule.do) && rule.do.some((e) => e && e.ending === 'nacht')));
    assert.ok(files.rules.length < before, 'probe has a rule that ends the story with nacht');
    const report = simulateFiles(files, TABLE, { maxStates: 1500, walks: 20, maxTurns: 80 });
    const bySchema = report.errors.some((e) => e.startsWith('schema:'));
    assert.ok(bySchema || report.unreachableEndings.includes('nacht'),
        JSON.stringify({ errors: report.errors, unreachable: report.unreachableEndings }));
});

await check('a budget of 5 states truncates the search', () => {
    const report = simulateStory('probe', { root: ROOT_DIR, maxStates: 5, walks: 0 });
    assert.equal(report.truncated, true);
    assert.equal(report.states, 5);
    assert.deepEqual(report.deadEnds, []);
});

summary();
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `node scripts/test-aura-saga-sim.mjs`
Expected: exit code 1 with `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…\scripts\aura-saga-sim.mjs' imported from …\scripts\test-aura-saga-sim.mjs`, and no `PASS` line. It fails because the simulator does not exist yet.

- [ ] **Step 3: Write the simulator `scripts/aura-saga-sim.mjs`**

```js
// AuraSaga story simulator: a bounded breadth-first search over states that play alike, plus seeded random walks.
//
// What it can show depends on whether the search finishes inside its budget (`--max-states`):
// - finished: every ending is proven reachable or unreachable, and every dead end (a state from which no ending
//   can be reached) is found;
// - truncated (the normal case for a full-size story, and already for the six-place test story): nothing is
//   proven. An ending then counts as found when the search or a walk reached it, and the walks are the evidence
//   against dead ends: none may get stuck (no command left) or run out of turns (`--max-turns`).
// Each ending of a full-size story therefore also needs a scripted walkthrough in that story's own test.
//
// Usage: node scripts/aura-saga-sim.mjs <story> [--seed <text>] [--max-states <n>] [--walks <n>] [--max-turns <n>]
//        [--root <dir>]
import path from 'node:path';
import { loadCore, ROOT_DIR } from './aura-saga-test-kit.mjs';
import { isEntry, readStoryFiles, readStoryTable } from './aura-saga-lint.mjs';

export const SIM_DEFAULTS = { seed: 'sim', maxStates: 20000, walks: 2000, maxTurns: 500 };

const NEED = ['core', 'rng', 'pack-schema', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands',
    'engine', 'triggers', 'director'];
const WINDOW_CHAIN = 8;
const DEAD_END_LIMIT = 10;
const ERROR_LIMIT = 20;
const PROBLEM_LIMIT = 5;
const TAIL = 12;
const MARKER_RE = /\{[^{}]*\}|\[\[[^\[\]]*\]\]/g;

let sg = null;
function core() {
    if (!sg) sg = loadCore(NEED);
    return sg;
}

const plain = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const message = (err) => (err && err.message ? err.message : String(err));
const findWindow = (events) => events.find((e) => Boolean(e) && e.t === 'window');

function settings(options) {
    const out = Object.assign({}, SIM_DEFAULTS);
    for (const key of Object.keys(SIM_DEFAULTS)) {
        if (options && options[key] !== undefined) out[key] = options[key];
    }
    out.seed = String(out.seed);
    out.maxStates = Math.max(1, Math.floor(Number(out.maxStates)));
    out.walks = Math.max(0, Math.floor(Number(out.walks)));
    out.maxTurns = Math.max(1, Math.floor(Number(out.maxTurns)));
    return out;
}

function emptyWalks() {
    return { count: 0, avgTurns: 0, avgWords: 0, avgMinutes: 0, endings: {}, stuck: 0, unfinished: 0, problems: [] };
}

// `truncated` true means the search hit its budget: `unreachableEndings` then lists endings that were not found
// (not proven unreachable) and `deadEnds` stays empty because it is unknown.
function emptyReport() {
    return {
        states: 0, truncated: false, endings: {}, unreachableEndings: [], deadEnds: [], errors: [],
        walks: emptyWalks(),
    };
}

function errorList() {
    const seen = new Set();
    return {
        add(msg) {
            if (seen.size < ERROR_LIMIT) seen.add(msg);
        },
        list() {
            return Array.from(seen);
        },
    };
}

function endingOf(state) {
    if (!state || state.ending == null) return null;
    return typeof state.ending === 'string' ? state.ending : (state.ending.id || null);
}

// What the pack can read from the state: every id that a condition, a cost, a case's `with` or the command list
// tests. A part of the state that nothing reads (a flag no condition names, a meter without condition or cost, a
// record that only a text quotes) cannot change what happens next, so it stays out of the state key. Without this
// cut even the six-place test story has millions of states that play exactly alike.
function collectReads(pack) {
    const reads = {
        flags: new Set(), meters: new Set(), items: new Set(), members: new Set(), slots: new Set(),
        records: new Set(), visited: new Set(), seen: new Set(),
    };
    const walk = (node) => {
        if (Array.isArray(node)) {
            for (const item of node) walk(item);
            return;
        }
        if (!node || typeof node !== 'object') return;
        if (typeof node.flag === 'string') reads.flags.add(node.flag);
        if (typeof node.meter === 'string') reads.meters.add(node.meter);
        if (typeof node.has === 'string') reads.items.add(node.has);
        if (typeof node.with === 'string') reads.items.add(node.with);
        if (typeof node.inSet === 'string') reads.members.add(`${node.inSet}.${node.id}`);
        if (typeof node.slot === 'string' && ('contains' in node || 'gte' in node || 'lte' in node)) {
            reads.slots.add(node.slot);
        }
        if (typeof node.record === 'string') reads.records.add(node.record);
        if (typeof node.visited === 'string') reads.visited.add(node.visited);
        if (typeof node.seen === 'string') reads.seen.add(node.seen);
        if (node.cost && typeof node.cost === 'object') {
            for (const id of Object.keys(node.cost)) reads.meters.add(id);
        }
        for (const key of Object.keys(node)) walk(node[key]);
    };
    walk({
        story: pack.story, places: pack.places, things: pack.things, people: pack.people, dialogue: pack.dialogue,
        beats: pack.beats, rules: pack.rules, windows: pack.windows,
    });
    // The engine itself reads these: a seen `once` topic leaves the topic list, a fired `once` rule never fires
    // again, and a slot command is listed only for a found pool item.
    for (const tree of Object.keys(pack.dialogue)) {
        for (const topic of pack.dialogue[tree].topics) if (topic.once) reads.seen.add(`topic:${tree}.${topic.id}`);
    }
    for (const rule of pack.rules) if (rule.once) reads.seen.add(`rule:${rule.id}`);
    for (const slot of Object.keys(pack.story.slots)) {
        if (!reads.slots.has(slot)) continue;
        for (const item of pack.story.slots[slot].pool) reads.flags.add(`found_${item}`);
    }
    return reads;
}

// Two states with the same key play alike. `turns`, the journal, the chronicle, a window's `last` turn and the
// seen fallbacks never enter it; `chance` conditions and window cooldowns (both read `turns`) are therefore explored
// for the first state found only.
function stateKey(SG, state, reads) {
    const pick = (list, keep) => Array.from(list || []).filter(keep).sort();
    const on = (map, wanted) => pick(Object.keys(map || {}), (id) => Boolean(map[id]) && wanted.has(id));
    const key = {
        place: state.place, chapter: state.chapter, phase: state.phase,
        talk: state.talk ? state.talk.person : null,
        beat: state.beat ? state.beat.id : null,
        queue: Array.from(state.queue || []),
        ending: endingOf(state),
        flags: on(state.flags, reads.flags),
        items: pick(state.items, (id) => reads.items.has(id)),
        visited: on(state.visited, reads.visited),
        seen: on(state.seen, reads.seen),
        meters: {}, sets: [], slots: {}, records: {}, windows: {},
    };
    for (const id of reads.meters) key.meters[id] = state.meters[id];
    for (const set of Object.keys(state.sets || {})) {
        for (const member of Array.from(state.sets[set])) {
            if (reads.members.has(`${set}.${member}`)) key.sets.push(`${set}.${member}`);
        }
    }
    key.sets.sort();
    for (const id of reads.slots) key.slots[id] = Array.from(state.slots[id] || []).sort();
    for (const id of reads.records) key.records[id] = state.records[id] === undefined ? null : state.records[id];
    for (const id of Object.keys(state.windows || {})) key.windows[id] = state.windows[id].played;
    return SG.util.stableStringify(key);
}

// Resolves window events at once. Play without a model shows one fallback of the window; which one depends on the
// seed and on what was seen. The search therefore branches over the bundles of every fallback that may be shown
// (its `when` holds): one branch per distinct bundle, plus a branch without a bundle when a fallback has no
// options or an option carries none.
function resolveBranches(SG, pack, state, events, errors) {
    const out = [];
    const step = (current, evs, depth) => {
        const win = findWindow(evs);
        if (!win) {
            out.push(current);
            return;
        }
        if (depth >= WINDOW_CHAIN) {
            errors.add(`window loop at window ${win.id}`);
            return;
        }
        const def = pack.windows[win.id];
        const bundles = new Set();
        for (const fallback of def ? def.fallbacks : []) {
            if (!SG.rules.test(pack, current, fallback.when, {})) continue;
            if (fallback.options.length === 0) bundles.add(null);
            for (const option of fallback.options) bundles.add(option.bundle == null ? null : option.bundle);
        }
        if (bundles.size === 0) bundles.add(null);
        for (const bundle of bundles) {
            const result = SG.engine.applyOption(pack, current, win.id, { bundle, fallback: null, fact: null });
            step(result.state, Array.from(result.events), depth + 1);
        }
    };
    step(state, Array.from(events), 0);
    return out;
}

function search(SG, pack, opts, errors) {
    const reads = collectReads(pack);
    const index = new Map();
    const parent = [];
    const via = [];
    const ending = [];
    const rev = [];
    const states = [];
    let truncated = false;
    const add = (state, from, commandId) => {
        const key = stateKey(SG, state, reads);
        let idx = index.get(key);
        if (idx === undefined) {
            if (parent.length >= opts.maxStates) {
                truncated = true;
                return;
            }
            idx = parent.length;
            index.set(key, idx);
            parent.push(from);
            via.push(commandId);
            ending.push(endingOf(state));
            rev.push([]);
            states.push(state);
        }
        if (from >= 0 && idx !== from) rev[idx].push(from);
    };
    const start = SG.engine.start(pack, opts.seed);
    for (const state of resolveBranches(SG, pack, start.state, start.events, errors)) {
        add(state, -1, null);
        if (truncated) break;
    }
    for (let head = 0; head < states.length && !truncated; head += 1) {
        const state = states[head];
        states[head] = null;
        if (ending[head]) continue;
        const commands = Array.from(SG.commands.list(pack, state)).filter((c) => c.enabled);
        for (const command of commands) {
            let result;
            try {
                result = SG.engine.apply(pack, state, command.id);
            } catch (err) {
                errors.add(`engine threw on ${command.id}: ${message(err)}`);
                continue;
            }
            const events = Array.from(result.events);
            if (events.some((e) => Boolean(e) && e.t === 'refuse')) continue;
            for (const next of resolveBranches(SG, pack, result.state, events, errors)) {
                add(next, head, command.id);
                if (truncated) break;
            }
            if (truncated) break;
        }
    }
    return { parent, via, ending, rev, truncated, count: parent.length };
}

function pathTo(graph, idx) {
    const out = [];
    let i = idx;
    while (i >= 0 && graph.via[i] !== null) {
        out.push(graph.via[i]);
        i = graph.parent[i];
    }
    return out.reverse();
}

// A dead end is a non-ending state from which no ending state is reachable (reverse search over recorded edges).
function findDeadEnds(graph) {
    const good = new Uint8Array(graph.count);
    const stack = [];
    for (let i = 0; i < graph.count; i += 1) {
        if (graph.ending[i]) {
            good[i] = 1;
            stack.push(i);
        }
    }
    while (stack.length) {
        const i = stack.pop();
        for (const from of graph.rev[i]) {
            if (!good[from]) {
                good[from] = 1;
                stack.push(from);
            }
        }
    }
    const out = [];
    for (let i = 0; i < graph.count && out.length < DEAD_END_LIMIT; i += 1) {
        if (!good[i]) out.push({ path: pathTo(graph, i) });
    }
    return out;
}

function textWords(SG, pack, state, table, source) {
    try {
        return Number(SG.text.wordCount(SG.text.plain(SG.text.segments(source, { pack, state, tables: [table] }))));
    } catch (err) {
        return Number(SG.text.wordCount(source.replace(MARKER_RE, ' ')));
    }
}

// One seeded random walk. `problem` is 'stuck' (a state without an ending and without an enabled command, or a
// window loop) or 'unfinished' (no ending within `maxTurns`); `path` holds the command ids in order.
function walkOnce(SG, pack, table, runSeed, maxTurns, errors) {
    let words = 0;
    const count = (events, state) => {
        for (const e of events) {
            if (e && e.t === 'text' && typeof table[e.key] === 'string') words += textWords(SG, pack, state, table, table[e.key]);
        }
    };
    const settle = (state, events, step) => {
        let current = state;
        let evs = Array.from(events);
        count(evs, current);
        for (let n = 0; ; n += 1) {
            const win = findWindow(evs);
            if (!win) return current;
            if (n >= WINDOW_CHAIN) {
                errors.add(`window loop at window ${win.id}`);
                return null;
            }
            const fallback = SG.director.pickFallback(pack, current, win.id);
            const options = fallback && fallback.options ? Array.from(fallback.options) : [];
            const option = options.length ? SG.rng.fromSeed(runSeed, 'option', step, n).pick(options) : null;
            const result = SG.engine.applyOption(pack, current, win.id, {
                bundle: option && option.bundle != null ? option.bundle : null,
                fallback: fallback ? fallback.id : null,
                fact: null,
            });
            current = result.state;
            evs = Array.from(result.events);
            count(evs, current);
        }
    };
    const start = SG.engine.start(pack, runSeed);
    let state = settle(start.state, start.events, 0);
    let turns = 0;
    let problem = null;
    const walked = [];
    while (state && !endingOf(state)) {
        if (turns >= maxTurns) {
            problem = 'unfinished';
            break;
        }
        const enabled = Array.from(SG.commands.list(pack, state)).filter((c) => c.enabled);
        if (!enabled.length) {
            problem = 'stuck';
            break;
        }
        const command = SG.rng.fromSeed(runSeed, 'walk', turns).pick(enabled);
        turns += 1;
        walked.push(String(command.id));
        const result = SG.engine.apply(pack, state, command.id);
        state = settle(result.state, result.events, turns);
    }
    if (!state) problem = 'stuck';
    return { turns, words, ending: state ? endingOf(state) : null, problem, path: walked };
}

// Runs the walks. `paths` holds, per ending, the command path of the first walk that reached it.
function runWalks(SG, pack, table, opts, endingIds, errors) {
    const walks = emptyWalks();
    const paths = {};
    for (const id of endingIds) walks.endings[id] = 0;
    let turns = 0;
    let words = 0;
    for (let i = 0; i < opts.walks; i += 1) {
        const runSeed = `${opts.seed}#${i}`;
        let run = { turns: 0, words: 0, ending: null, problem: null, path: [] };
        try {
            run = walkOnce(SG, pack, table, runSeed, opts.maxTurns, errors);
        } catch (err) {
            errors.add(`walk ${runSeed} threw: ${message(err)}`);
        }
        walks.count += 1;
        turns += run.turns;
        words += run.words;
        if (run.ending) {
            walks.endings[run.ending] = (walks.endings[run.ending] || 0) + 1;
            if (!paths[run.ending]) paths[run.ending] = run.path;
        }
        if (run.problem) {
            walks[run.problem] += 1;
            if (walks.problems.length < PROBLEM_LIMIT) {
                walks.problems.push({ kind: run.problem, seed: runSeed, tail: run.path.slice(-TAIL) });
            }
        }
    }
    if (walks.count) {
        walks.avgTurns = turns / walks.count;
        walks.avgWords = words / walks.count;
        walks.avgMinutes = walks.avgWords / 150 + walks.avgTurns * 0.1;
    }
    return { walks, paths };
}

export function simulateFiles(files, table, options = {}) {
    const opts = settings(options);
    const SG = core();
    const report = emptyReport();
    const errors = errorList();
    const schema = Array.from(SG.packSchema.check(plain(files)) || [], String);
    if (schema.length) {
        report.errors = schema.map((msg) => `schema: ${msg}`);
        return report;
    }
    let pack;
    try {
        pack = SG.pack.build(plain(files));
    } catch (err) {
        report.errors = [`pack: ${message(err)}`];
        return report;
    }
    const endingIds = Array.from(pack.story.endings || [], String);
    let graph;
    try {
        graph = search(SG, pack, opts, errors);
    } catch (err) {
        report.errors = errors.list().concat(`engine threw during the search: ${message(err)}`);
        return report;
    }
    report.states = graph.count;
    report.truncated = graph.truncated;
    if (!graph.truncated) report.deadEnds = findDeadEnds(graph);
    const walked = runWalks(SG, pack, table && typeof table === 'object' ? table : {}, opts, endingIds, errors);
    report.walks = walked.walks;
    // `shortest` is the shortest path when the search found the ending, and the path of one walk otherwise.
    for (const id of endingIds) {
        const idx = graph.ending.indexOf(id);
        if (idx >= 0) {
            report.endings[id] = { reachable: true, by: 'search', shortest: pathTo(graph, idx) };
        } else if (walked.paths[id]) {
            report.endings[id] = { reachable: true, by: 'walk', shortest: walked.paths[id] };
        } else {
            report.endings[id] = { reachable: false, by: null, shortest: [] };
            report.unreachableEndings.push(id);
        }
    }
    report.errors = errors.list();
    return report;
}

export function simulateStory(storyId, options = {}) {
    const root = options.root || ROOT_DIR;
    const files = readStoryFiles(storyId, root);
    const locale = files.story && typeof files.story.sourceLocale === 'string' ? files.story.sourceLocale : 'de';
    return simulateFiles(files, readStoryTable(storyId, locale, root), options);
}

function parseArgs(argv) {
    const args = { story: null, root: ROOT_DIR, options: {} };
    const count = (flag, value, min) => {
        const n = Number(value);
        if (!Number.isInteger(n) || n < min) throw new Error(`${flag} needs a whole number >= ${min}`);
        return n;
    };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--seed') args.options.seed = String(argv[++i] || '');
        else if (arg === '--max-states') args.options.maxStates = count(arg, argv[++i], 1);
        else if (arg === '--walks') args.options.walks = count(arg, argv[++i], 0);
        else if (arg === '--max-turns') args.options.maxTurns = count(arg, argv[++i], 1);
        else if (arg === '--root') args.root = path.resolve(String(argv[++i] || '.'));
        else if (!arg.startsWith('--') && args.story === null) args.story = arg;
        else throw new Error(`unknown argument ${arg}`);
    }
    if (!args.story) {
        throw new Error('usage: node scripts/aura-saga-sim.mjs <story> [--seed <text>] [--max-states <n>] [--walks <n>] '
            + '[--max-turns <n>] [--root <dir>]');
    }
    return args;
}

function printReport(storyId, report) {
    console.log(report.truncated
        ? `sim ${storyId}: ${report.states} states, search incomplete: endings and dead ends are not proven`
        : `sim ${storyId}: ${report.states} states, search complete`);
    for (const [id, info] of Object.entries(report.endings)) {
        if (info.reachable) {
            const how = info.by === 'search' ? 'shortest path' : 'found by a walk';
            console.log(`ending ${id}: reachable in ${info.shortest.length} commands (${how}): ${info.shortest.join(' ')}`);
        } else {
            console.log(`ending ${id}: ${report.truncated ? 'NOT FOUND' : 'UNREACHABLE'}`);
        }
    }
    if (report.truncated) {
        console.log('dead ends: not proven (search incomplete)');
    } else {
        const more = report.deadEnds.length >= DEAD_END_LIMIT ? ` (first ${DEAD_END_LIMIT})` : '';
        console.log(`dead ends: ${report.deadEnds.length}${more}`);
    }
    for (const dead of report.deadEnds) console.log(`dead end after: ${dead.path.join(' ') || '(start)'}`);
    for (const err of report.errors) console.log(`error: ${err}`);
    const w = report.walks;
    console.log(`walks: ${w.count} runs, ${w.avgTurns.toFixed(1)} turns, ${Math.round(w.avgWords)} words, `
        + `${w.avgMinutes.toFixed(1)} minutes on average`);
    const parts = Object.entries(w.endings).map(([id, n]) => `${id} ${n}`);
    if (w.stuck > 0) parts.push(`STUCK ${w.stuck}`);
    if (w.unfinished > 0) parts.push(`UNFINISHED ${w.unfinished}`);
    console.log(`walk endings: ${parts.join(', ') || 'none'}`);
    for (const p of w.problems) console.log(`walk ${p.seed} ${p.kind}; last commands: ${p.tail.join(' ') || '(none)'}`);
}

function main() {
    let args;
    let report;
    try {
        args = parseArgs(process.argv.slice(2));
        report = simulateStory(args.story, Object.assign({ root: args.root }, args.options));
    } catch (err) {
        console.error(message(err));
        process.exitCode = 1;
        return;
    }
    printReport(args.story, report);
    // A truncated search alone is not a failure; an ending nobody found, a dead end, a walk in trouble or an
    // error is.
    const bad = report.unreachableEndings.length > 0 || report.deadEnds.length > 0 || report.errors.length > 0
        || report.walks.stuck > 0 || report.walks.unfinished > 0;
    process.exitCode = bad ? 1 : 0;
}

if (isEntry(import.meta.url)) main();
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `node scripts/test-aura-saga-sim.mjs`
Expected:
```
PASS a complete search proves the ending and finds no dead end
PASS a complete search finds a dead end, and a walk into it never ends
NOTE probe: 3000 states (search incomplete); per walk <t> turns, <w> words, <m> minutes
PASS probe: every ending is found within a small budget
PASS probe: no walk gets stuck or runs out of turns
PASS probe: an ending that nothing sets any more is reported
PASS a budget of 5 states truncates the search
ok 6 checks in <ms> ms
```
The probe story is too large for a complete search: many side activities (found items, the slot, learned words, topics) are independent of each other, so even six places give millions of states. That is expected. The suite therefore proves the dead-end logic on a two-place story and checks the probe by evidence. A walk that gets stuck or runs out of turns on the unmodified probe is a defect in the probe pack (Task 12); the failure message prints the walk seed and its last commands, so you can replay them with `SG.engine.apply`. The suite takes about two seconds.

Then run: `node scripts/aura-saga-sim.mjs probe --max-states 3000 --walks 200`
Expected: `sim probe: 3000 states, search incomplete: endings and dead ends are not proven`, three `ending <id>: reachable in <k> commands (shortest path): …` lines, `dead ends: not proven (search incomplete)`, the `walks:` line and a `walk endings:` line without `STUCK` or `UNFINISHED`, exit code 0. A truncated search alone is not a failure; an ending that neither the search nor a walk found, a dead end, a walk in trouble or an error is.

- [ ] **Step 5: Commit**

Run the GitNexus change check first: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .`. Re-run it while it reports `partial: true` or `truncated: true`. Then:
```
git add scripts/aura-saga-sim.mjs scripts/test-aura-saga-sim.mjs
git diff --cached --name-only
```
Expected list:
```
scripts/aura-saga-sim.mjs
scripts/test-aura-saga-sim.mjs
```
```
git commit -m "feat(aura-saga): story simulator with bounded state search, dead-end proof and seeded walks" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/aura-saga-sim.mjs scripts/test-aura-saga-sim.mjs
```

### Task 16: Scaffold, npm script, final run

**Files:**
- Create: `scripts/aura-saga-new.mjs`
- Modify: `package.json` (one line in `scripts`)
- Test: `scripts/test-aura-saga-new.mjs`

- [ ] **Step 1: Write the failing test `scripts/test-aura-saga-new.mjs`**

```js
// AuraSaga scaffold suite: a new story lints clean, simulates to both endings, and bad or taken ids are refused.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { check, summary } from './aura-saga-test-kit.mjs';
import { scaffoldStory } from './aura-saga-new.mjs';
import { lintFiles, readStoryFiles, readStoryTable, PACK_FILES } from './aura-saga-lint.mjs';
import { simulateFiles } from './aura-saga-sim.mjs';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'aura-saga-new-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));

await check('scaffold writes pack, source text and table', () => {
    scaffoldStory('beispiel', { root: TMP, title: 'Beispiel' });
    for (const name of PACK_FILES) {
        assert.ok(fs.existsSync(path.join(TMP, 'ui/3d/aura-saga/v1/beispiel', `${name}.json`)), `${name}.json`);
    }
    assert.ok(fs.existsSync(path.join(TMP, 'assets/aura-saga/stories/beispiel/text/de/story.md')), 'story.md');
    const table = readStoryTable('beispiel', 'de', TMP);
    assert.equal(String(table['saga.beispiel.title']).trim(), 'Beispiel');
});

await check('scaffold lints without errors', () => {
    const result = lintFiles(readStoryFiles('beispiel', TMP), readStoryTable('beispiel', 'de', TMP),
        { locale: 'de', artFiles: null });
    assert.deepEqual(result.errors, []);
});

await check('scaffold reaches both endings without dead ends', () => {
    const report = simulateFiles(readStoryFiles('beispiel', TMP), readStoryTable('beispiel', 'de', TMP),
        { seed: 'sim', maxStates: 1000, walks: 20 });
    assert.equal(report.truncated, false);
    assert.deepEqual(report.errors, []);
    assert.equal(report.endings.angekommen && report.endings.angekommen.reachable, true, 'angekommen');
    assert.equal(report.endings.zu_spaet && report.endings.zu_spaet.reachable, true, 'zu_spaet');
    assert.deepEqual(report.deadEnds, []);
});

await check('invalid id is refused', () => {
    assert.throws(() => scaffoldStory('Beispiel', { root: TMP }), /invalid story id/);
});

await check('existing story is refused', () => {
    assert.throws(() => scaffoldStory('beispiel', { root: TMP }), /already exists/);
});

fs.rmSync(TMP, { recursive: true, force: true });
summary();
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `node scripts/test-aura-saga-new.mjs`
Expected: exit code 1 with `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…\scripts\aura-saga-new.mjs' imported from …\scripts\test-aura-saga-new.mjs`, and no `PASS` line. It fails because the scaffold does not exist yet.

- [ ] **Step 3: Write the scaffold `scripts/aura-saga-new.mjs`**

```js
// AuraSaga story scaffold: writes a minimal valid pack, its German source text and the compiled de table.
// Usage: node scripts/aura-saga-new.mjs <id> [--root <dir>] [--title <text>]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './aura-saga-test-kit.mjs';
import { compileStory } from './aura-saga-text.mjs';
import { ID_RE, PACK_FILES, isEntry } from './aura-saga-lint.mjs';

const DEFAULT_TITLE = 'Neue Geschichte';
const rel = (root, file) => path.relative(root, file).split(path.sep).join('/');

function packFiles(id) {
    return {
        story: {
            v: 1, id, sourceLocale: 'de',
            start: { place: 'start', beat: 'anfang' },
            meters: { zeit: { min: 0, max: 3, start: 3, hud: 'counter' } },
            sets: {}, slots: {}, items: [], records: {},
            chapters: [{ id: 'tag', phases: ['morgen'] }],
            verbs: { warten: { target: 'none' } },
            endings: ['angekommen', 'zu_spaet'],
            grades: {}, music: {}, synth: 'calm',
        },
        places: {
            start: { image: 'start', exits: { n: { to: 'ziel' } }, things: ['bank'] },
            ziel: { image: 'ziel', exits: { s: { to: 'start' } } },
        },
        things: {
            bank: { verbs: { look: [{ say: 'default' }] } },
            // Verb entry: the cases of the story verb `warten` (target none); never listed in a place.
            warten: { verbs: { warten: [{ cost: { zeit: 1 }, say: 'default' }] } },
        },
        people: {},
        dialogue: {},
        beats: { anfang: { lines: 2 } },
        rules: [
            { id: 'ankunft', when: { at: 'ziel' }, do: [{ ending: 'angekommen' }] },
            { id: 'zeit_um', when: { meter: 'zeit', lte: 0 }, do: [{ ending: 'zu_spaet' }] },
        ],
        windows: {},
        ai: { tone: 'Quiet and concrete; second person, present tense.', world: [], persons: {}, windows: {}, secrets: [] },
    };
}

function storyText(id, title) {
    const blocks = [
        ['title', title],
        ['place.start.name', 'Wegkreuz'],
        ['place.start.desc', 'Ein Wegstein steht schief im Gras, die Schrift darauf ist vom Regen glattgewaschen. '
            + 'Nach Norden steigt ein Pfad zwischen zwei Erlen den Hang hinauf. Neben dem Stein wartet eine Bank aus grauem Holz.'],
        ['place.ziel.name', 'Hütte am Hang'],
        ['place.ziel.desc', 'Oben am Pfad steht eine Hütte mit offener Tür. Auf dem Tisch dampft ein Becher, '
            + 'als hätte jemand gewusst, dass du kommst.'],
        ['thing.bank.name', 'Bank'],
        ['thing.bank.alias', 'Holzbank|Sitzbank'],
        ['thing.bank.look.default', 'Das Holz ist grau und rissig. In die Lehne hat jemand Kerben geschnitten, '
            + 'eine für jeden Tag, den er hier gesessen hat.'],
        ['thing.warten.warten.default', 'Du setzt dich und siehst den Wolken nach. Die Schatten der Erlen wandern ein Stück weiter.'],
        ['verb.warten.name', 'warten'],
        ['verb.warten.alias', 'warte|abwarten|ausruhen'],
        ['meter.zeit.name', 'Zeit'],
        ['beat.anfang.1', 'Der Brief in deiner Jackentasche nennt nur einen Ort: die Hütte am Hang, noch vor Abend.'],
        ['beat.anfang.2', 'Die Sonne steht schon tief über den Erlen.'],
        ['ending.angekommen.title', 'Angekommen'],
        ['ending.angekommen.1', 'Du stellst den Brief neben den Becher. Draußen färbt sich der Himmel, und du bist rechtzeitig da.'],
        ['ending.zu_spaet.title', 'Zu spät'],
        ['ending.zu_spaet.1', 'Als du dich endlich aufmachst, ist es dunkel. Die Hütte am Hang bleibt ein Licht in der Ferne, '
            + 'das ausgeht, bevor du es erreichst.'],
    ];
    const head = `<!-- AuraSaga source text of story ${id} (de). One block per key; the heading is the key without "saga.${id}.". -->`;
    return [head, ''].concat(blocks.map(([key, text]) => `### ${key}\n${text}\n`)).join('\n');
}

export function scaffoldStory(id, { root = ROOT_DIR, title = DEFAULT_TITLE } = {}) {
    const storyId = String(id == null ? '' : id);
    if (!ID_RE.test(storyId)) {
        throw new Error(`invalid story id "${storyId}": a-z, 0-9 and _, starting with a letter, at most 40 characters`);
    }
    const rootDir = path.resolve(root);
    const packDir = path.join(rootDir, 'ui', '3d', 'aura-saga', 'v1', storyId);
    const sourceDir = path.join(rootDir, 'assets', 'aura-saga', 'stories', storyId);
    for (const dir of [packDir, sourceDir]) {
        if (fs.existsSync(dir)) throw new Error(`story ${storyId} already exists: ${rel(rootDir, dir)}`);
    }
    const cleanTitle = String(title == null ? '' : title).replace(/\s+/g, ' ').trim() || DEFAULT_TITLE;
    const files = packFiles(storyId);
    fs.mkdirSync(packDir, { recursive: true });
    for (const name of PACK_FILES) {
        fs.writeFileSync(path.join(packDir, `${name}.json`), `${JSON.stringify(files[name], null, 2)}\n`);
    }
    const textDir = path.join(sourceDir, 'text', 'de');
    fs.mkdirSync(textDir, { recursive: true });
    const textFile = path.join(textDir, 'story.md');
    fs.writeFileSync(textFile, storyText(storyId, cleanTitle));
    const compiled = compileStory(storyId, 'de', rootDir);
    const compileErrors = Array.from((compiled && compiled.errors) || []);
    if (compileErrors.length) throw new Error(`text compile failed: ${compileErrors.join('; ')}`);
    const tableFile = path.join(rootDir, 'ui', 'lang', 'aura-saga', storyId, 'de.json');
    if (!fs.existsSync(tableFile)) {
        fs.mkdirSync(path.dirname(tableFile), { recursive: true });
        fs.writeFileSync(tableFile, `${JSON.stringify(compiled.table, null, 2)}\n`);
    }
    return { id: storyId, packDir, textFile, tableFile };
}

function parseArgs(argv) {
    const args = { id: null, root: ROOT_DIR, title: DEFAULT_TITLE };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--root') args.root = path.resolve(String(argv[++i] || '.'));
        else if (arg === '--title') args.title = String(argv[++i] || '');
        else if (!arg.startsWith('--') && args.id === null) args.id = arg;
        else throw new Error(`unknown argument ${arg}`);
    }
    if (!args.id) throw new Error('usage: node scripts/aura-saga-new.mjs <id> [--root <dir>] [--title <text>]');
    return args;
}

function main() {
    let args;
    let created;
    try {
        args = parseArgs(process.argv.slice(2));
        created = scaffoldStory(args.id, { root: args.root, title: args.title });
    } catch (err) {
        console.error(`error: ${err.message}`);
        process.exitCode = 1;
        return;
    }
    const rootFlag = path.resolve(args.root) === path.resolve(ROOT_DIR) ? '' : ` --root "${args.root}"`;
    console.log(`created story ${created.id}`);
    console.log(`  pack:  ${rel(args.root, created.packDir)}`);
    console.log(`  text:  ${rel(args.root, created.textFile)}`);
    console.log(`  table: ${rel(args.root, created.tableFile)}`);
    console.log('next:');
    console.log(`  node scripts/aura-saga-text.mjs ${created.id}${rootFlag}   (after editing the text)`);
    console.log(`  node scripts/aura-saga-lint.mjs ${created.id}${rootFlag}`);
    console.log(`  node scripts/aura-saga-sim.mjs ${created.id}${rootFlag}`);
}

if (isEntry(import.meta.url)) main();
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `node scripts/test-aura-saga-new.mjs`
Expected:
```
PASS scaffold writes pack, source text and table
PASS scaffold lints without errors
PASS scaffold reaches both endings without dead ends
PASS invalid id is refused
PASS existing story is refused
ok 5 checks in <ms> ms
```
Afterwards no `aura-saga-new-*` folder is left under `os.tmpdir()`.

- [ ] **Step 5: Add the `test:aura-saga` script to `package.json`**

If Task 13 already added a `"test:aura-saga"` line, replace that whole line with the line below. Otherwise insert the line directly after this existing line (line 13 today, unchanged):
```
    "test:aura-drift": "node scripts/test-aura-drift-globals.mjs && node scripts/test-aura-drift-physics.mjs && node scripts/test-aura-drift-tracks.mjs && node scripts/test-aura-drift-balance.mjs && node scripts/test-aura-drift-tricks.mjs && node scripts/test-aura-drift-features.mjs && node scripts/test-aura-drift-weapons.mjs && node scripts/test-aura-drift-modes.mjs && node scripts/test-aura-drift-camera.mjs && node scripts/test-aura-drift-world.mjs && node scripts/test-aura-drift-props.mjs && node scripts/test-aura-drift-banter.mjs && node scripts/test-aura-drift-assets.mjs && node scripts/test-aura-drift-audio.mjs && node scripts/test-aura-drift-woof.mjs && node scripts/test-aura-drift-woof-model.mjs",
```
The line to insert:
```
    "test:aura-saga": "node scripts/test-aura-saga-kit.mjs && node scripts/test-aura-saga-schema.mjs && node scripts/test-aura-saga-rules.mjs && node scripts/test-aura-saga-text.mjs && node scripts/test-aura-saga-save.mjs && node scripts/test-aura-saga-commands.mjs && node scripts/test-aura-saga-engine.mjs && node scripts/test-aura-saga-parser.mjs && node scripts/test-aura-saga-director.mjs && node scripts/test-aura-saga-validate.mjs && node scripts/test-aura-saga-compile.mjs && node scripts/test-aura-saga-probe.mjs && node scripts/test-aura-saga-lint.mjs && node scripts/test-aura-saga-sim.mjs && node scripts/test-aura-saga-new.mjs && node scripts/aura-saga-text.mjs probe --check && node scripts/aura-saga-lint.mjs probe",
```
Then run `git diff -- package.json`. Expected: a single hunk that adds (or replaces) exactly this one line. If the diff shows lines from another session, stop and ask before committing, because `git commit -- package.json` would take their changes along.

- [ ] **Step 6: Run the full Node chain**

Run: `npm run test:aura-saga`
Expected: each of the fifteen suites ends with its own `ok <n> checks in <ms> ms` line, in chain order (kit, schema, rules, text, save, commands, engine, parser, director, validate, compile, probe, lint, sim, new). The Part E suites print exactly:
- lint: the nine `PASS` lines of Task 14 Step 4, then `ok 9 checks in <ms> ms`
- sim: the six `PASS` lines of Task 15 Step 4, then `ok 6 checks in <ms> ms`
- new: the five `PASS` lines of Task 16 Step 4, then `ok 5 checks in <ms> ms`
After the suites, `node scripts/aura-saga-text.mjs probe --check` exits 0 with its check line. The linter prints its `WARN` lines and ends with `lint probe: 0 errors, <w> warnings`. The npm process exits with code 0.

- [ ] **Step 7: Run the Go guards**

Run: `go test ./ui -run "(?i)(AuraSaga|FirstPartyJSFilesStayBelowLineBudget)" -count=1 -v`
Expected: a `--- PASS: TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget` line, one `--- PASS: …AuraSaga…` line for each guard test from Task 13 (`ui/desktop_aura_saga_test.go`), no `--- FAIL` line, and a final `ok  	aurago/ui	<s>s`. Count the `--- PASS` lines as evidence; a bare `ok` with zero matched tests means the pattern missed.

- [ ] **Step 8: GitNexus change check**

Run: `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .`
Expected: the changed symbols are the new script files of Tasks 14–16 and `package.json`, and nothing outside them is affected. If the result says `partial: true` or `truncated: true`, the check is not clean: re-run it until it returns a complete result. A zero count in a partial result means "not seen", not "not affected".

- [ ] **Step 9: Commit**

```
git add scripts/aura-saga-new.mjs scripts/test-aura-saga-new.mjs package.json
git diff --cached --name-only
```
Expected list:
```
package.json
scripts/aura-saga-new.mjs
scripts/test-aura-saga-new.mjs
```
```
git commit -m "feat(aura-saga): story scaffold and test:aura-saga script" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/aura-saga-new.mjs scripts/test-aura-saga-new.mjs package.json
```


---
