# AuraSaga: writing a story pack

## Purpose

How to write an AuraSaga story: the nine pack files, the German Markdown sources, the text keys, and the tools that
compile, lint and simulate a story. The test story `probe` ("Die letzte Fähre", `ui/3d/aura-saga/v1/probe/`) is the
worked example. Read its files alongside this guide.

## Ownership

- This guide owns `assets/aura-saga/`: the module list, lexicon sources, parser golden phrases and story sources. It
  also owns the authoring rules for the shipped packs in `ui/3d/aura-saga/v1/<story>/` and the generated story
  locale files in `ui/3d/aura-saga/v1/<story>/text/` (not under `ui/lang/`: the server merges every JSON there into the global i18n table).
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
| `ui/3d/aura-saga/v1/<story>/text/<locale>.json` | Compiled text, generated; never edit by hand |
| `ui/3d/aura-saga/v1/shelf.json` | The shelf: one entry per story (shipped, written by hand) |
| `assets/aura-saga/modules.json` | Engine load order (not story data) |
| `assets/aura-saga/lexicon/<locale>.json`, `parser-golden/<locale>.json` | Parser word lists and golden phrases |
| `assets/aura-saga/i18n/<locale>.json` | Interface texts of the app (`saga.ui.*`), the master is `en` |
| `ui/lang/aura-saga/<locale>.json` | Interface texts plus lexicon, generated, 16 files, never edit by hand |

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
it is a `once` topic that has been seen. The check uses the turn and meters before payment. Effects see the paid cost.
Defaults: `once` false, `lines` 1.
`lines: 0` makes a silent topic (a person who does not speak the players' language): it needs no `topic.<tree>.<id>.<n>`
key, must play a `{ "beat": id }` effect in its `do`, and renders as narration without a speaker label.

```json
{ "kind": { "greet": [ { "when": { "inSet": "words", "id": "licht" }, "say": "wieder" }, { "say": "erst" } ],
    "topics": [ { "id": "wasser", "once": true, "lines": 2, "do": [ { "learn": { "set": "words", "id": "wasser" } } ] } ] } }
```

`beats.json`: key scenes. `do` applies when the beat starts. A beat with `choices` waits until one is chosen. It
waits only while at least one choice can be taken, so give every beat with choices one choice without `when` and
`cost` (the linter demands it); otherwise the decision could be skipped.

```json
{ "rast": { "lines": 1, "choices": [
    { "id": "bleiben", "do": [ { "set": "ende" }, { "ending": "bleiben" } ] }, { "id": "weiter", "do": [] } ] } }
```

`rules.json`: an array checked after every command, in file order, until a pass fires nothing. `once` defaults to
true. A rule with `once: false` fires at most once per turn and only in the turn of a player command (not at the
start, not after a window option): use it for a clock that ticks while a condition holds.

```json
[ { "id": "nacht_faellt", "when": { "meter": "watches", "lte": 3 },
    "do": [ { "advance": "phase" }, { "add": { "tide": 1 } }, { "journal": "nacht" } ] } ]
```

`windows.json`: AI windows. The default trigger `enter` requires at least one place id in `at`.
A `phase` window may omit `at` or leave the list empty.
Every window needs at least `max(2, instances)` hand-written fallbacks. An option may apply one bundle. A trigger
that falls into a waiting beat or a talk is not lost: the window opens when the beat or the talk is over.

```json
{ "begegnung": { "trigger": "enter", "at": ["steg"], "when": { "visited": "haus" }, "instances": 1,
    "reads": ["meter:helfer", "slot:tasche"], "cast": ["faehrmann"],
    "bundles": { "mut": [ { "add": { "helfer": 1 } } ] }, "maxWords": 140,
    "fallbacks": [ { "id": "a", "lines": 2, "options": [ { "id": "ja", "bundle": "mut" }, { "id": "nein" } ] },
                   { "id": "b", "lines": 2, "options": [ { "id": "ja", "bundle": "mut" }, { "id": "nein" } ] } ] } }
```

`ai.json`: the server reads all of it. It holds the tone, world facts, personas (`knows` facts gated by `unlockedBy`,
`talkBundles`, `topics`, `fragments` per slot item), window briefs and gated secrets. `unlockedBy` is `beat:<id>`,
`flag:<id>` or `topic:<tree>.<id>`. The client fetches the file next to the eight pack files (it may be missing or
damaged: the story then plays without AI) and keeps only `persons[*].topics`, `persons[*].talkBundles` and the window
ids, to validate a talk answer and apply a talk bundle. `unlockedBy` gates what reaches a prompt, not what the shipped
file shows: a player who opens `ai.json` can read the secrets (D2; the endings are readable in the locale file too).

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
   example `"warten": { "verbs": { "warten": [case, …] } }`. That entry must not be listed in a place (schema error)
   and needs no `thing.<verb>.name`, `.alias` or `.look.default`; the verb is named by `verb.<verb>.name` and
   `verb.<verb>.alias`. Case texts are `thing.<verb>.<verb>.<say>` (for example `thing.warten.warten.default`). The
   command id is the bare verb id. It is listed while one of its cases matches and disabled while that case's cost
   cannot be paid. Include at least one case without `with`. A verb that should always be available ends with a
   case without `when` or `with`. Put `thing` and `person` verb cases only on the matching kind of entry.
2. `look:<id>` is listed for every visible thing and person. Without a matching `look` case the engine uses
   `thing.<id>.look.default` or `person.<id>.look.default`, so every thing listed in a place and every person needs
   that key. Carried items use `item.<id>.look`, which is needed for every id in `story.items` and for every slot pool
   member. Use distinct ids for things, people and inventory (`story.items` and any item granted by `give`).
   Slot-only finds such as the probe's `lampe` may share the corresponding thing id.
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
  `\n`. Leading and trailing blank lines are dropped. A comment is one whole line: `<!-- ... -->`.
- Errors (exit 1, with file and line): text before the first key or outside a block, an invalid key, an empty block,
  a key that appears twice across all files of the story and locale, a comment that does not open and close on one
  line, and a line that starts with `#` without being a heading (for example `###key` without the space).
- Files are read in file-name order. Use `01-orte.md`, `02-figuren.md`, `03-szenen.md`, `04-system.md` as the probe
  does.

### Tools

- Compile: `node scripts/aura-saga-text.mjs <story>` writes `ui/3d/aura-saga/v1/<story>/text/<sourceLocale>.json` (at most 512 KiB).
  `--locale <code>` picks another source folder, `--check` writes nothing and exits 1 if the file is missing or
  stale, and `--root <dir>` uses another root.
- Lint: `node scripts/aura-saga-lint.mjs <story>`. It checks the schema, references, text keys, markers, fallbacks,
  bundles and word caps (a marker counts as one word, `{record:<entry>}` as its longest variant), that every place
  can be reached by a path of exits from the start or from a `move` target, and that every beat with choices has
  a choice without `when` and `cost`.
- Simulate: `node scripts/aura-saga-sim.mjs <story>`. It runs a bounded state search and seeded random walks. A
  search that finishes inside its budget (`--max-states`) proves which endings are reachable and that no state is a
  dead end. A full-size story is too large for that (even the six-place test story is): then the report says
  "search incomplete", an ending counts as found when the search or a walk reached it, and the walks are the
  evidence against dead ends. The same holds when the search recorded an error: the report then says "search
  finished with errors" and proves nothing. It exits 1 for an ending nobody found, a dead end, a walk that got
  stuck or ran out of turns, or an error.
- Routes: `assets/aura-saga/stories/<story>/routes.json` (or `--routes <file>`) holds scripted walkthroughs,
  `{ "version": 1, "story": "<id>", "routes": { "<name>": { "ending": "<id>", "commands": ["go:n", ...], "windows": [...] } } }`.
  The simulator replays each route on a fresh start before the walks. An ending that a route reached counts as found
  ("found by route <name>"), which is the proof for a story too big for the search. A route that uses a command that is
  not enabled, is refused, or ends elsewhere than `ending` is an error (exit 1) naming the route and the step. Window
  policy: a window is answered with the fallback that `SG.director.pickFallback` picks and the first option of it.
  A `windows` list makes the route strict: entries `{ "window": "<id>", "option": "<id>" }` answer the shown windows
  in order (option omitted: the first one), and a window nobody listed, an unused entry or a missing option is an error.
  A story's own suite (`scripts/test-aura-saga-<story>.mjs`) replays the same file and asserts what makes each route
  that route; `replayRoute` in `aura-saga-sim.mjs` returns every step's events and state for that.
- New story skeleton: `node scripts/aura-saga-new.mjs <story>`. It writes all files or none, and it refuses an id
  that already has a pack folder, a source folder or a text table, Windows device names such as `con`, and a
  `--title` that would break the source file.

### Presentation: how a story looks and sounds

Everything the player sees and hears beyond the text is data in the pack. Presentation keys are optional; a story
without them still plays, on a painted backdrop with the default look. `node scripts/aura-saga-lint.mjs <story>` runs
`scene.check` and reports a bad value as an error. Colours are `#rrggbb` only; coordinates are fractions (0 to 1) of
the 1600 by 900 frame. Unknown ids are dropped (an unknown `sfx` is silent, any `music` id picks a mood), so a typo
costs the effect, not the game: run the linter.

- `story.json` `look`: `{ "palette": { "ink", "paper", "accent", "shade", "glow" }, "type", "ornament" }`. `type` is
  `serif`, `humanist`, `grotesk`, `mono` or `slab` (local font stacks, no font files). `ornament` is `rule`, `knot`, `wave`,
  `circuit`, `star`, `leaf` or `frost`. Pick ink on paper with real contrast: the log is ink on paper. The same `look`
  goes into the shelf entry, which draws the cover.
- `story.json` `effects`: a map of effect definitions, `{ "dunst": { "type": "fog", "density": 0.35 } }`. The types are
  `rain`, `snow`, `dust`, `embers`, `fog`, `smoke`, `leaves`, `waterline`, `glitch` and `candle`; each has its own numbers
  (see `SG.scene.FX_TYPES` in `ui/js/desktop/apps/aura-saga/scene.js`). A place lists effect ids in `fx` (at most 6 per
  scene); an id with no definition falls back to the built-in type of the same name. `waterline` can follow a meter
  with `"meter": "tide", "levels": [...]`, one height per meter value. Under reduced motion particles are not drawn;
  fog and the waterline stay as a still picture.
- `story.json` `ambiences` maps a place's `ambience` id to a bed: a built-in (`water`, `wind`, `room`), `{ "base", "level" }`
  or a full bed object (noise layers with filter and LFO, plus timed events `drip`, `gust` or `creak`). An unknown id
  is silence. The bed crossfades when the player changes place.
- `story.json` `music` maps cue ids to packaged Ogg songs. For synthesis and song fallback, `synth` accepts a preset
  (`calm`) or an object that overrides its fields (`root`, `scale`, `bpm`, voices, moods). Each preset provides
  the moods `calm`, `tense` and `end`. Music cues select a mood by name.
- `story.json` `grades`: colour grades by id, which replace or add to the built-ins `dusk`, `night` and `candle`:
  `{ "tint", "mode", "amount", "vignette", "desat", "lift", "flicker" }`. A place sets `grade`; a variant can replace it,
  and an interior keeps its own light.
- Places: `fx`, `ambience`, `grade`, `drift` (slow camera drift, default true; it needs a picture), `sprites`,
  `hotspots` (`{ "kind": "thing" | "person" | "exit", "id", "rect": [x, y, w, h] }`, so the stage can be clicked) and
  `stand` (`{ "<person>": { "x", "y", "layer", "scale", "flip" } }`; `scale` 0.2 to 3 and `flip` are optional and default to 1 and false, so a close interior can draw its people larger). A variant may replace `sprites`, `fx`, `ambience`, `grade` and
  `hotspots`. Without art the stage is not clickable and the chips are the way in.
- Cues: the effect `{ "cue": { "kind": "music" | "sfx" | "sprite" | "fx" | "grade", "id": … } }` in any `do` list changes
  the presentation from then on; `"id": "none"` clears it (for `sfx` nothing is kept, it plays once). Cues stay in
  effect across a save and load.
- Sprites and pictures arrive with the art phase. The shelf entry lists the picture names (`art`, bare names such
  as `cover` or `ending_bleiben`) and whether an atlas exists (`atlas`); the app requests only what the shelf lists, so a
  story never causes a 404.
- Chapter and phase names: `chapter.<id>.name` and `phase.<id>.name` give the card that appears on the stage when
  they change. `tagline` is the line under the title on the shelf. A story can also give its own wording of any
  interface line marked in-world, as `saga.<story>.ui.<rest>` (with `_2` and `_3` variants); that is how a genre gets
  its own voice.

### The shelf file

`ui/3d/aura-saga/v1/shelf.json` lists the stories, at most 64 KB, written by hand. An entry has `id`, `shelf`, `order`,
`sourceLocale`, `locales` (the locales that exist on disk), `endings` (the number the shelf counts against), `look`
(as in `story.json`), `title` and `tagline` per locale, `art` and `atlas`. `shelf` is `true` (shown), `"dev"` (shown when no
`true` entry exists, or when the player has set `dev.v1`; it carries the "Test story" ribbon) or `false`. The first
`true` entry hides the probe. `TestAuraSagaShelf` checks that each id has a pack folder and each listed picture exists.

### Art and songs (P4)

- Work folder: `C:/disposable/aura-saga-art/<story>/` holds `raw/`, `logs/`, `contact/` and the song masters. Raw PNGs,
  FLAC masters and logs never enter the repository.
- `assets/aura-saga/stories/<story>/art-spec.json` is the single source of art: every prompt and every processing
  parameter (pictures 1600x900, sheets as a grid with `cellH`, `refH` and clips). The builder writes `art/`, `atlas.json`,
  `provenance.json` and the shelf entry's `art` list and `atlas` flag; never edit those by hand.
  The optional top-level `pictureQuality` (integer 40..95, default 80) sets the WebP quality of pictures only.
  Lower it to stay within the story budget for art and songs below.
- Builder (Python 3.13 with Pillow), with `CODEX` set to the Codex binary (else `codex` on `PATH`):
  `py -3.13 scripts/build-aura-saga-art.py gen <story> [ids] [--force [ids]]` (one image per Codex call, four at a time,
  reuses raws that exist), `... build <story>` (crop, scale, clean alpha, encode WebP, check everything before writing),
  `... contact <story>` (contact sheets in `contact/`).
- Codex often places the figure at a different x in the cells of a sheet, which makes idle figures hop. `"align": "feet"` on a sheet lines the frames up by the centre of the figure's lowest band (the feet) before cropping; use it for standing people, not for things that move on purpose (boats rocking, wheels, flames).
- Water level: draw it into the picture and use a variant picture per level (the probe's `ufer` and `ufer_flut`); the
  waterline fx (`type: "waterline"` in story.json `fx`, conventionally named `pegel`, bound to a meter) is for places without a picture (lint warns about it on a place or variant that has one). It is a stage fx, not an effect.
- Judge the contact sheets before building: no people on place pictures, nothing the player can take, no text or logos,
  sheets without boiling frames (a restless sheet ships as a still frame, `frames: [0]`), fog and transparency inside the
  limits the builder prints. Then judge the composites on the stage, not the sheets alone.
- Placing sprites: the pivot is at the feet. A sprite's `x`, `y` are fractions of the 1600x900 frame; `refH` is the
  figure's height in 900-px picture units, so `scale` 1 draws it `refH` high. A regenerated picture needs its `stand` and
  sprite positions checked again on a composite.
- A variant shows a person in another pose through a sprite with `hit: { "kind": "person", "id": "<person>" }` (the probe's
  `kind_flut` in `ufer.flut`); the person then gets no automatic sprite, and the hit still opens the talk.
- Songs: `node scripts/build-aura-saga-audio.mjs <story>` encodes the masters named in
  `assets/aura-saga/stories/<story>/songs.json` (one entry per song with `file`, `origin` `yue2` or `synthetic`, master
  hash, loop and level data) into `audio/<name>.ogg`; `story.json` `music` maps a cue id to that file. A changed master
  needs `--accept-new-master <id>`; `--make-test-master <id>` renders the synthetic probe master.
- Checks: `node scripts/aura-saga-lint.mjs <story>` reports asset findings as `assets: ...`;
  `node scripts/test-aura-saga-assets.mjs` keeps spec, shelf, files, atlas, provenance and songs in step. Budgets: 14 MiB of
  art and audio per story (`fantasy` 18), 75 MiB for all stories, 3 MiB of locale text per story.

### Interface texts and how locale files become shipped files

- The texts of the app itself (shelf, menu, refusals, the words of the command line) are not in a pack. They are
  `assets/aura-saga/i18n/<locale>.json` (flat, keys `saga.ui.*`, `en` is the master) and
  `assets/aura-saga/lexicon/<locale>.json` (keys `saga.lex.*`: verbs, directions, word endings, `mode` `space` or `nospace`).
- `node scripts/aura-saga-i18n.mjs` merges both into the 16 files of `ui/lang/aura-saga/<locale>.json`, sorted. It fails,
  and never fills a gap with English, when a key set or a `{placeholder}` set differs from `en`, a value is empty or
  broken, or a file is over 64 KB. `--check` writes nothing and fails when a shipped file is stale. Edit the sources,
  run the generator, commit both.
- A new interface key therefore needs 16 translations, and a new language word list needs a golden-phrase file
  (`parser-golden/<locale>.json`, written with names in that language) so the parser tests cover it.
- The story's own text follows the same rule in its folder: sources in German Markdown, compiled by
  `aura-saga-text.mjs` into `ui/3d/aura-saga/v1/<story>/text/<locale>.json`. A `text/` folder holds only `de.json` until every
  translation exists; the app then plays the story in its source locale and keeps the chrome in the interface language.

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
- `reads` (amended in P3, rule D12): an interlude is asked for before its window plays, and the answer is cached under
  a hash of the values in `reads`; every change of a read value asks for a new interlude. A window's `reads` must
  therefore not name what its own trigger changes: not `place` for an `enter` window, not `phase` for a `phase`
  window (the linter refuses both). Also leave out a meter that a rule raises in the very turn that opens the window
  (the probe's `traum` reads `meter:count`, not `meter:tide`, because `nacht_faellt` raises `tide` in the turn that
  changes the phase): such a read makes every prefetched answer miss. Keep the list short; a meter that moves every
  turn costs a model call per turn while the window is near. The prompt then says where and when the scene plays
  from `at` and `when.phase`, so the text still fits the moment.
- Free talk (P3): a person with an `ai` persona answers free speech in `talk` mode. A talk bundle applies once per
  person and run (`seen['talk:<person>.<bundle>']`), so free talk cannot farm a meter; give a bundle a small effect.
  When the model names an enabled `topic`, only its authored lines and effects run. The AI reply, bundle and
  `end` are ignored for that exchange. Otherwise a valid reply may apply a bundle and end the conversation.
  A persona with no topic and no talk bundle switches free talk off for that person.

Authoring patterns that the contract makes necessary:

- Conditions cannot see the current ending. Set a flag (the probe uses `ende`) as the first effect of every ending,
  and guard fallback ending rules such as "watches ran out" with `{ "not": { "flag": "ende" } }`.
- Keep one action that costs the budget meter available in every state (the probe's `warten`), plus a rule that ends
  the story when the meter reaches its min. Together they guarantee that every state reaches an ending.
- Never trap the player in a closed place. Being inside when a place closes is fine, but every place inside it needs
  an exit to a place that stays open.
- Ending lines have no conditions. To vary an ending, write a journal line from a rule that tests the ending place
  and the condition. The `move` may happen in the command, in a rule or in a beat's `do`: the rules run again after
  every beat.
- An ending that quotes `{record:<entry>}` should be reachable only once that entry is written.
- Give every story a clock: a meter or phase that some always-available command advances (in the test story
  `warten` costs a watch) and a rule that ends the story when it runs out. That is what keeps a state from becoming
  a dead end, and it is why the simulator's random walks always finish.
- Write one scripted walkthrough per ending into the story's own test, as `scripts/test-aura-saga-probe.mjs` does.
  For a full-size story that is the proof that each ending can be reached; the simulator only adds evidence.

## Authoring rules from P5

1. Word markers stand where the sentence survives without them: after a carrier noun and a colon, or as an apposition
   (`ein Zeichen: [[word:flutworte.licht]]`). DOM views show an unknown word as a glyph; plain text (the stage card)
   shows `…`; the narrator drops it.
2. No absolute `setMeter` in beats or choices for a rising meter. A raise is a guarded rule
   `all[<trigger>, {meter: m, lte: k-1}] -> setMeter k`: `setMeter` is absolute and would lower a higher value.
3. Every `advance` belongs to exactly one owner; guard rules that advance with `{chapter: ...}`.
4. File order in rules.json: clocks; floors ascending; the chain in order; outcome rules before the rule that starts
   the next act; warnings; epilogue journal rules; endings.
5. A `move` ends an open talk (also when it comes from a beat's choice played during the talk), with the same
   `talk` off event as the leave command.
6. Variants: the first match wins, so list the deeper stage first. A variant that declares `things` or `people`
   replaces the base list (repeat persistent people there). There is no "person present" condition: windows and verbs
   that need a person repeat the person's presence condition.
7. A story verb lists only while one of its cases matches; its cases come from a `things` entry with the verb's id.
   Give an always-available clock verb a case without `when`.
8. Seen keys use tree ids (`topic:<tree>.<topic>`, `beat:<id>`). AI secret gates accept only `flag:`, `beat:`,
   `topic:`.
9. Clock pattern with a second clock: a `once: false` rule counting commands in the final chapter gives the last act
   its own time, so the climax can neither be skipped by early play nor starve late play.
10. Endings: every ending is reached via `set ende` + `set wahl_<ending>` and a shared post-choice beat, then the
    epilogue journal rules, then the ending rule, including the failure ending.
11. Limits the linter enforces: an ending line (`ending.<id>.<n>`) has at most 160 words; a window's `sprites` must be
    sheets of the atlas; the shelf entry's `endings` equals the length of story.json `endings`.

## Verification

- `node scripts/aura-saga-text.mjs <story> --check`, `node scripts/aura-saga-lint.mjs <story>`,
  `node scripts/aura-saga-sim.mjs <story>`
- `node scripts/aura-saga-i18n.mjs --check`
- `npm run test:aura-saga` includes the scripted routes, text checks, lint and seeded walks for both public stories.
- In `schwarzstart` every route to Jule must pass `steg`, where `schwelle` sets `found_schacht`. The story test
  checks this across exits and variants. The distributor powers two of three districts. Rotation needs three agreements. See
  `stories/schwarzstart/production.md` for the local YuE2 Studio exports and artwork. After changing the story run
  `node scripts/test-aura-saga-schwarzstart.mjs` and `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopAuraSagaBrowser' -count=1 -timeout 30m`.
- `go test ./ui -run "(?i)(AuraSaga)" -count=1`

## Child DOX Index

None.
