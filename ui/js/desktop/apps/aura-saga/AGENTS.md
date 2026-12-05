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
  kit. Section 7 of the plan lists what changed after the review; the code blocks of the plan's parts A–E show the
  first version, and where they differ from this folder, this folder is right. The design is
  `docs/superpowers/specs/2026-12-04-aura-saga-design.md`; the five stories are in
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
  entry must not be listed in a place (schema error). The command id is the bare verb id; it is listed while one of
  the cases matches and disabled while that case's cost cannot be paid. Case text key: `thing.<verb>.<verb>.<say>`.
- `look:<id>` falls back to `thing.<id>.look.default` or `person.<id>.look.default`. A carried item or a slot pool
  member uses `item.<id>.look`.
- Slot pool members need not be in `story.items`. `slot:<slot>+<item>` is listed once the flag `found_<item>` is set.
- The engine functions expect a state from `engine.start`, `engine.apply`, `engine.applyOption` or
  `saveCore.unwrap`. `state.normalise` is the only place that repairs a foreign state.
- Text that does not come from the pack (an AI fact, a loaded chronicle) is stored only after `SG.util.plainLine`.
- `triggers.run` knows five kinds: `start`, `enter`, `phase`, `command` and `option`. Repeating rules tick only in
  a `command` run.

## Work Guidance

- Read plan section 2 before changing a module and implement its shapes exactly. To change the contract, update the
  plan first, then the modules, the tests and both AuraSaga guides, all in one change.
- Keep the Node suites lean: they print `PASS <name>` per check and end with `ok <n> checks in <ms> ms`. Values from
  the vm sandbox have foreign prototypes, so compare them after `JSON.parse(JSON.stringify(value))`.
- Before editing an existing function, run the GitNexus impact check that the root `CLAUDE.md` requires.
- New `AGENTS.md` files and everything under `docs/` are git-ignored: `git add -f <path>`, then `git ls-files <path>`.

## Verification

- All suites: `npm run test:aura-saga`
- `node scripts/test-aura-saga-kit.mjs`, `node scripts/test-aura-saga-rules.mjs`, `node scripts/test-aura-saga-text.mjs`,
  `node scripts/test-aura-saga-save.mjs`, `node scripts/test-aura-saga-engine.mjs`, `node scripts/test-aura-saga-parser.mjs`,
  `node scripts/test-aura-saga-director.mjs`, `node scripts/test-aura-saga-validate.mjs`,
  `node scripts/test-aura-saga-compile.mjs`, `node scripts/test-aura-saga-probe.mjs`, `node scripts/test-aura-saga-lint.mjs`,
  `node scripts/test-aura-saga-sim.mjs`
- `go test ./ui -run "(?i)(AuraSaga)" -count=1`

## Child DOX Index

None.
