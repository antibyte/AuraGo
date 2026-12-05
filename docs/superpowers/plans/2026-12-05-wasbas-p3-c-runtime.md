# WasBas P3 — Part C: JS runtime

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Part 0 (`2026-12-05-wasbas-p3-0-overview.md`) is the binding contract. This part implements its section 3 row "C Runtime", tasks C1–C6 of section 13, sections 6.1 (runner side), 7 (JS side), 7.9 and 7.10, and the tests of section 11 for C1–C6 (P3-1: lean tests).

**Goal:** The JS runtime runs WasBas P3 programs. It provides 2D graphics, a frame loop, keyboard, mouse, gamepad and touch input, sound effects and a tone synth:
- headless in Node (`scripts/wasbas/node-host.mjs`), with state, validation and the command log, and no pixels;
- in the sandboxed runner iframe, with a Canvas2D back buffer, Web Audio, DOM input and assets that the IDE sends by `postMessage`.

The JS rules are the ones Go `internal/wasbas/host` implements (Part 0 section 7). A Go test keeps the import signatures and the key table of both sides equal.

**Architecture:**
- **`core.js` (C1)** gains:
  - the import object `host.imports = {wb, wb_gfx, wb_in, wb_snd}`;
  - `R.defineImport`. Without recording and without a String parameter it installs `fn` itself, so a call allocates nothing; otherwise a wrapper decodes Strings and records the call;
  - the command log `host.commands` (section 7.8);
  - `host.performers`, with `host.perform()` dispatching every kind except sleep, input and slice to it;
  - `host.performers.asset`, which dispatches on `request.type` to `host.assetPerformers.image|sound` (internal names);
  - `R.validAssetPath`, `R.WasBasFrameLimit`, `R.assetMissing` (the headless load: error 53 plus `assetsMissing`);
  - the `res_i32` error branch.
  Every `R.modules` installer is now called as `installer(host, options)`.
- **`node-host.mjs` (C1)** instantiates with `host.imports`. It takes `maxFrames`, `keyEvents` and `recordCommands`, returns `frames`, `commands` and `assetsMissing`, and maps `WasBasFrameLimit` to stop `frame_limit`. `RUNTIME_FILES` grows by one file in each of C2, C3 and C4, so it is never ahead of the files on disk. The final list is `['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js']`.
- **`input.js` (C2), `gfx2d.js` (C3), `audio.js` (C4)** are classic scripts. Each one:
  - is an IIFE with `'use strict'` that attaches to `globalThis.WasBasRuntime`;
  - touches no DOM at load time;
  - declares every import with one line `def('<name>', '<sig>', function (…) {`.
  The state lives in `host.input`, `host.gfx` and `host.snd`. Devices are optional:
  - `options.gfxDevice` is `R.createCanvasDevice(canvas)`, defined in `gfx2d.js`;
  - `options.audioDevice` is `R.createAudioDevice()`, defined in `audio.js`;
  - `options.gamepads` is a function that returns the gamepad list.
  Without devices (Node) nothing is drawn or played.
- **Flip.** `host.performers.flip(arg)` is the frame advance of section 7.5. A number argument is the runner's present time in ms (browser mode). Anything else means headless: `host.perform()` passes the request object, the clock advances and the key script runs.
- **Drawing cost.** Drawing 5,000 sprites per frame stays cheap. In the browser `draw_sprite` is the plain function: one `Map.get`, a few integer checks, a lazy pixel upload only when `SetPixel` changed the image, then one `setTransform` and one `drawImage`. It allocates nothing.
- **`runner.js` (C5)** instantiates with `host.imports`. It creates the host with `recordCommands: false` and the devices. It shows the canvas when `host.gfx.open` becomes true and presents the back buffer on render ticks until the first `Flip`. `Flip` waits for `env.frame` (and `SetFPS`), calls `host.performers.flip(now)`, presents once and resumes. Assets go through `wb:asset-request` / `wb:asset`, with `loading` after 200 ms, a 30 s timeout and Stop cancelling the wait. Key, pointer and wheel events feed `host.input`, and `wb:audio-blocked` is posted once per run. `wasbas-runner.css` gets the canvas rules.
- **C6:** `internal/wasbas/host/js_sync_test.go` checks the JS `def` lines and KEYS rows against `Registry` and `Keys`; `documentation/wasbas.md` gets a short internals subsection.
- **Import count.** The section 4.1 table has **51** rows (#27–#77): 32 `wb_gfx`, 13 `wb_in` and 6 `wb_snd`. Part 0 says 52 in its text. This plan declares exactly the 51 rows of the table, and the sync test compares the sets in both directions with no fixed count. See change request 1.

**Tech Stack:**
- vanilla classic-script JS (Canvas2D, Web Audio, Pointer Events, Gamepad API in the browser only);
- CSS;
- Node ≥ 22 (`node:vm`, `node:assert/strict`);
- Go 1.27.4 standard library for the sync test.

**Files:**
- `ui/js/wasbas/runtime/core.js` (modify, C1)
- `scripts/wasbas/node-host.mjs` (modify, C1; `RUNTIME_FILES` in C2, C3, C4)
- `scripts/wasbas/test-runtime-unit.mjs` (modify, C1–C4)
- `ui/js/wasbas/runtime/input.js` (create, C2)
- `scripts/wasbas/test-runner-unit.mjs` (modify, C2 module list; C5 runner checks)
- `ui/js/wasbas/runtime/gfx2d.js` (create, C3)
- `ui/js/wasbas/runtime/audio.js` (create, C4)
- `ui/js/wasbas/runtime/runner.js` (modify, C5)
- `ui/css/wasbas-runner.css` (modify, C5)
- `scripts/test-wasbas.mjs` (modify, C5: `BUDGET_FILES` only)
- `internal/wasbas/host/js_sync_test.go` (create, C6)
- `documentation/wasbas.md` (modify, C6)

**Check counts:**
- `test-runtime-unit.mjs`: 35 today, then 38 after C1, 39 after C2, 42 after C3 and 43 after C4.
- `test-runner-unit.mjs`: 22 today, 26 after C5.
- Each task inserts its runtime checks directly above the anchor line `check('runModule: print, one sleep yield, then a runtime error mapped to its line', async () => {`.
- C5 inserts its runner checks directly above `check('browser runtime files and this script stay below the line budget', () => {`.

**Batches** (Part 0 section 13): C1 in batch 1; C2, C3 and C4 in batch 2, in this order; C5 and C6 in batch 3. C6 needs A1 and A2 (`Import.Stmt`, the 51 rows, `host.Keys`).

**Foreign failures.** In batches 1–3 Part A edits Go code that `npm run test:wasbas` builds. A failure that names no Part C file is foreign: report it and do not fix it.

---

### Task C1: Core import object, command log, performers, asset paths; Node harness

**Files:**
- Modify: `ui/js/wasbas/runtime/core.js`
- Modify: `scripts/wasbas/node-host.mjs`
- Test: `scripts/wasbas/test-runtime-unit.mjs`

- [ ] **Step 1: Impact analysis for `createHost`, `perform`, `installCore`, `runModule` and `classify`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "createHost" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "perform" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "installCore" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "runModule" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "classify" --direction upstream --repo .
```

Expected for each symbol (read only the entry in `ui/js/wasbas/runtime/core.js` or `scripts/wasbas/node-host.mjs`; the names `perform` and `classify` also exist elsewhere):

| Symbol | Callers |
|---|---|
| `createHost` | `runModule` (`node-host.mjs`), `start` (`runner.js`), the test helpers in `test-runtime-unit.mjs` |
| `perform` | `runModule`, `resume` (`runner.js`), tests |
| `installCore` | none in the graph: `createHost` calls it dynamically through `R.modules` |
| `runModule` | `runSuite` and `runDemos` (`scripts/test-wasbas.mjs`), `test-runtime-unit.mjs` |
| `classify` | `runModule` |

- Risk is LOW or UNKNOWN. On HIGH or CRITICAL: stop and report.
- On UNKNOWN or an empty caller set, confirm with scoped greps and report:
  - `git grep -n "createHost" -- ui/js/wasbas scripts/wasbas`: only `core.js` (comment, definition, `R.createHost`), `runner.js` (`R.createHost({`), `node-host.mjs` and `test-runtime-unit.mjs`.
  - `git grep -n "\.perform()" -- ui/js/wasbas scripts/wasbas`: `runner.js`, `node-host.mjs`, `test-runtime-unit.mjs`.
  - `git grep -n "installCore\|classify(" -- ui/js/wasbas scripts/wasbas`: only `core.js` (`installCore`, `R.modules.core = installCore`) and `node-host.mjs` (`classify`).

- [ ] **Step 2: Write the failing checks**

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
check('runModule: print, one sleep yield, then a runtime error mapped to its line', async () => {
```
New:
```js
check('validAssetPath accepts assets/ paths only (P3 Part 0 §7.4)', () => {
  assert.equal(R.validAssetPath('assets/sprites/Hero 2.png'), true);
  assert.equal(R.validAssetPath('assets/../secret.png'), false);
  assert.equal(R.validAssetPath('img/hero.png'), false);
});

check('defineImport decodes Strings, logs counts and the last 64 calls, and installs fn itself without recording', () => {
  const host = newHost({ recordCommands: true });
  const calls = [];
  R.defineImport(host, 'wb_gfx', 'probe', 'idst', (i, d, s, t) => {
    calls.push([i, d, s, t]);
    return 5;
  });
  R.defineImport(host, 'wb_in', 'probe', 'i', (i) => i + 1);
  const long = host.writeStr('x'.repeat(70));
  assert.equal(host.imports.wb_gfx.probe(7, NaN, SCRATCH, long, 9), 5);
  assert.deepEqual(calls, [[7, NaN, 'x'.repeat(70), 9]]);
  assert.equal(host.imports.wb_in.probe(1), 2);
  assert.deepEqual(host.commands, { counts: { 'wb_gfx.probe': 1, 'wb_in.probe': 1 }, last: [{ name: 'wb_gfx.probe', args: [7, 'NaN', 'x'.repeat(64)] }] });
  const short = host.writeStr('a');
  for (let i = 1; i <= 65; i++) host.imports.wb_gfx.probe(i, -Infinity, SCRATCH, short, 0);
  assert.equal(host.commands.counts['wb_gfx.probe'], 66);
  assert.equal(host.commands.last.length, 64);
  assert.deepEqual(host.commands.last[0], { name: 'wb_gfx.probe', args: [2, '-Infinity', 'a'] });
  const quiet = newHost();
  const fn = (x) => x;
  R.defineImport(quiet, 'wb_snd', 'probe', 'it', fn);
  assert.equal(quiet.imports.wb_snd.probe, fn, 'no wrapper, so a call allocates nothing');
  assert.deepEqual(quiet.commands, { counts: {}, last: [] });
});

check('res_i32 throws a stored load error once, then returns the result again', () => {
  const host = newHost();
  host.result.i32 = 4;
  host.result.error = { number: 53, stmt: 2 };
  assert.throws(() => host.wb.res_i32(), (e) => e instanceof R.WasBasRuntimeError && e.number === 53 && e.stmt === 2);
  assert.equal(host.result.error, null);
  assert.equal(host.wb.res_i32(), 4);
});

check('runModule: print, one sleep yield, then a runtime error mapped to its line', async () => {
```

- [ ] **Step 3: Run the unit checks, expect the three new ones to fail**

```bash
node scripts/wasbas/test-runtime-unit.mjs
```

Expected:
- Exit 1.
- Three `FAIL` lines:
  - `validAssetPath …`: `R.validAssetPath is not a function`;
  - `defineImport …`: `R.defineImport is not a function`;
  - `res_i32 …`: `Missing expected exception`.
- Final line: `wasbas runtime unit: 3 of 38 checks failed`.

- [ ] **Step 4: Extend `core.js`**

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
// WasBas runtime core (Part 0 §5, §6.6). Classic script that attaches to
// globalThis.WasBasRuntime: the error classes, number formatting and parsing (identical
// to Go internal/wasbas/numfmt), the host factory and the 18 core imports of module "wb".
// DOM-free: no timers, no network, no randomness. console.js adds the screen.
```
New:
```js
// WasBas runtime core (Part 0 §5, §6.6). Classic script that attaches to
// globalThis.WasBasRuntime: the error classes, number formatting and parsing (identical
// to Go internal/wasbas/numfmt), the host factory and the 18 core imports of module "wb".
// DOM-free: no timers, no network, no randomness. console.js adds the screen.
// P3 (P3 Part 0 §7.7–§7.9): the import object host.imports with the modules wb_gfx, wb_in and wb_snd that
// gfx2d.js, input.js and audio.js fill through defineImport; the command log; the performers of the suspend
// requests that core does not know; the asset path check; the frame limit.
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
  const REPLACEMENT = String.fromCharCode(0xfffd);
```
New:
```js
  const REPLACEMENT = String.fromCharCode(0xfffd);
  const LOG_LAST = 64;
  const LOG_STR = 64;
  const ASSET_PATH_MAX = 240;
  const ASSET_SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9 _.-]*$/;
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
  class WasBasInputExhausted extends Error {
    constructor() {
      super('input exhausted');
      this.name = 'WasBasInputExhausted';
    }
  }
```
New:
```js
  class WasBasInputExhausted extends Error {
    constructor() {
      super('input exhausted');
      this.name = 'WasBasInputExhausted';
    }
  }

  // WasBasFrameLimit ends a run whose Flip would pass maxFrames (P3 Part 0 §7.5); node-host reports frame_limit.
  class WasBasFrameLimit extends Error {
    constructor() {
      super('frame limit');
      this.name = 'WasBasFrameLimit';
    }
  }
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
  // goPow is Math.pow with the special cases of Go math.Pow where the two differ.
  function goPow(x, y) {
    if (x === 1) return 1;
    if (x === -1 && (y === Infinity || y === -Infinity)) return 1;
    return Math.pow(x, y);
  }
```
New:
```js
  // goPow is Math.pow with the special cases of Go math.Pow where the two differ.
  function goPow(x, y) {
    if (x === 1) return 1;
    if (x === -1 && (y === Infinity || y === -Infinity)) return 1;
    return Math.pow(x, y);
  }

  // validAssetPath is P3 Part 0 §7.4: "assets/" plus at least one more segment, at most 240 code units, every
  // segment made of letters, digits, space, "_", "." and "-", starting with a letter, digit or "_" and not
  // ending with "." or a space. This excludes ".", "..", empty segments, hidden files, backslashes, colons and
  // absolute paths.
  function validAssetPath(p) {
    if (typeof p !== 'string' || p.length > ASSET_PATH_MAX || p.indexOf('assets/') !== 0) return false;
    const segments = p.split('/');
    for (const segment of segments) {
      if (!ASSET_SEGMENT.test(segment)) return false;
      const last = segment.charCodeAt(segment.length - 1);
      if (last === 46 || last === 32) return false;
    }
    return segments.length >= 2;
  }

  // logValue is one logged argument (P3 Part 0 §7.8): a non-finite f64 as text, a String cut to its first 64
  // code units (a lone surrogate becomes U+FFFD, as Go's UTF-16 decoding does), anything else as it is.
  function logValue(letter, value) {
    if (letter === 100) {
      if (value !== value) return 'NaN';
      if (value === Infinity) return 'Infinity';
      if (value === -Infinity) return '-Infinity';
      return value;
    }
    if (letter === 115) return wellFormed(value.length > LOG_STR ? value.slice(0, LOG_STR) : value);
    return value;
  }

  // record logs one call: a count for every import of wb_gfx, wb_in and wb_snd, and the last 64 calls of wb_gfx
  // and wb_snd with their BASIC-visible arguments. The statement id (letter t) is left out.
  function record(host, full, keepLast, sig, args) {
    const counts = host.commands.counts;
    counts[full] = (counts[full] || 0) + 1;
    if (!keepLast) return;
    const logged = [];
    for (let i = 0; i < sig.length; i++) {
      const letter = sig.charCodeAt(i);
      if (letter !== 116) logged.push(logValue(letter, args[i]));
    }
    const last = host.commands.last;
    last.push({ name: full, args: logged });
    if (last.length > LOG_LAST) last.shift();
  }

  // defineImport installs host.imports[module][name] (P3 Part 0 §7.9). sig has one letter per BASIC-level
  // parameter: i (i32), d (f64), s (a String, two wasm parameters ptr and len), t (the trailing statement id).
  // Without recording and without a String the import is fn itself: nothing needs decoding and a call
  // allocates nothing. Otherwise a wrapper decodes the Strings, records the call when host.recordCommands is on
  // and returns fn(...decoded). host.recordCommands is read when createHost installs the modules.
  function defineImport(host, module, name, sig, fn) {
    const table = host.imports[module];
    if (!table) throw new Error('wasbas: unknown import module ' + module);
    if (!host.recordCommands && sig.indexOf('s') < 0) {
      table[name] = fn;
      return;
    }
    const full = module + '.' + name;
    const keepLast = module !== 'wb_in';
    const n = sig.length;
    table[name] = function () {
      const args = new Array(n);
      let k = 0;
      for (let i = 0; i < n; i++) {
        if (sig.charCodeAt(i) === 115) {
          args[i] = host.readStr(arguments[k], arguments[k + 1]);
          k += 2;
        } else {
          args[i] = arguments[k++];
        }
      }
      if (host.recordCommands) record(host, full, keepLast, sig, args);
      return fn.apply(null, args);
    };
  }

  // assetMissing is the headless load (P3 Part 0 §7.7): the fetch raises error 53 and the path joins
  // host.assetsMissing once.
  function assetMissing(host, request) {
    if (host.assetsMissing.indexOf(request.path) < 0) host.assetsMissing.push(request.path);
    host.result.error = { number: 53, stmt: request.stmt };
  }
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
  // createHost returns the host state with its import object host.wb. Options: stdin
  // (array of lines), keys (InKey queue), fuel (refill amount), sliceSuspends (function
  // returning true when wb.slice must suspend instead of refilling fuel at once).
  function createHost(options) {
```
New:
```js
  // createHost returns the host state with its import object host.imports (module "wb" is host.wb). Options:
  // stdin (array of lines), keys (InKey queue), fuel (refill amount), sliceSuspends (function returning true
  // when wb.slice must suspend instead of refilling fuel at once); P3: maxFrames (0 = no limit), keyEvents
  // (headless key script), recordCommands (command log on), gfxDevice, audioDevice and gamepads (browser only).
  // Every R.modules installer is called as installer(host, options).
  function createHost(options) {
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
      result: { i32: 0, f64: 0, str: '' },
```
New:
```js
      result: { i32: 0, f64: 0, str: '', error: null },
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
      console: null,
    };

    host.bind = function (exports) {
```
New:
```js
      console: null,
      commands: { counts: {}, last: [] },
      recordCommands: !!opts.recordCommands,
      maxFrames: opts.maxFrames > 0 ? opts.maxFrames | 0 : 0,
      assetsMissing: [],
      performers: {},
      assetPerformers: {},
    };
    host.imports = { wb: host.wb, wb_gfx: {}, wb_in: {}, wb_snd: {} };

    // A load request {kind: 'asset', type, path, stmt} goes to the performer that gfx2d.js ('image') or
    // audio.js ('sound') registered for its type.
    host.performers.asset = function (request) {
      const perform = host.assetPerformers[request.type];
      if (typeof perform !== 'function') throw new Error('wasbas: no performer for asset type ' + request.type);
      perform(request);
    };

    host.bind = function (exports) {
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
    // perform carries out the pending request before the scheduler calls wb_resume.
    host.perform = function () {
      const request = host.pending;
      host.pending = null;
      if (!request) return;
      if (request.kind === 'sleep') {
        host.clockMs += Math.max(request.ms, 0);
        return;
      }
      if (request.kind === 'input') {
        if (host.stdinPos >= host.stdin.length) throw new WasBasInputExhausted();
        const line = String(host.stdin[host.stdinPos++]);
        if (host.console) host.console.print(line + '\n');
        host.result.str = line;
      }
      // 'slice' needs nothing here: the scheduler sets fuel before wb_resume.
    };

    for (const name of Object.keys(R.modules)) R.modules[name](host);
    return host;
```
New:
```js
    // perform carries out the pending request before the scheduler calls wb_resume. sleep, input and slice are
    // core's; any other kind goes to host.performers[kind](request) (P3: flip, asset); an unknown kind throws.
    host.perform = function () {
      const request = host.pending;
      host.pending = null;
      if (!request) return;
      if (request.kind === 'sleep') {
        host.clockMs += Math.max(request.ms, 0);
        return;
      }
      if (request.kind === 'input') {
        if (host.stdinPos >= host.stdin.length) throw new WasBasInputExhausted();
        const line = String(host.stdin[host.stdinPos++]);
        if (host.console) host.console.print(line + '\n');
        host.result.str = line;
        return;
      }
      // 'slice' needs nothing here: the scheduler sets fuel before wb_resume.
      if (request.kind === 'slice') return;
      const perform = host.performers[request.kind];
      if (typeof perform !== 'function') throw new Error('wasbas: unknown suspend request ' + request.kind);
      perform(request);
    };

    for (const name of Object.keys(R.modules)) R.modules[name](host, opts);
    return host;
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
    wb.res_i32 = function () {
      return host.result.i32 | 0;
    };
```
New:
```js
    // res_i32 is also the fetch of LoadImage and LoadSound: a failed load stored its error here (P3 Part 0 §7.7).
    wb.res_i32 = function () {
      const error = host.result.error;
      if (error) {
        host.result.error = null;
        throw new WasBasRuntimeError(error.number, error.stmt);
      }
      return host.result.i32 | 0;
    };
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
  R.WasBasInputExhausted = WasBasInputExhausted;
```
New:
```js
  R.WasBasInputExhausted = WasBasInputExhausted;
  R.WasBasFrameLimit = WasBasFrameLimit;
  R.validAssetPath = validAssetPath;
  R.defineImport = defineImport;
  R.assetMissing = assetMissing;
```

- [ ] **Step 5: Extend `node-host.mjs` (options, result fields, import object, `frame_limit`)**

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
// Node host for the WasBas runtime (Part 0 §10). Loads ui/js/wasbas/runtime/core.js and
// console.js into this context and runs a module under the fake scheduler:
// input_line and sleep always suspend; slice suspends on every 4th call, or with
// probability 1/2 (mulberry32 seeded with chaosSeed) when chaosSeed is set.
```
New:
```js
// Node host for the WasBas runtime (Part 0 §10). Loads the RUNTIME_FILES of ui/js/wasbas/runtime
// into this context and runs a module under the fake scheduler:
// input_line and sleep always suspend; slice suspends on every 4th call, or with
// probability 1/2 (mulberry32 seeded with chaosSeed) when chaosSeed is set. P3 (P3 Part 0 §7.9):
// headless graphics, input and sound without devices; Flip and asset loads are performed at once
// (every asset is missing); options maxFrames, keyEvents, recordCommands; results frames,
// commands and assetsMissing.
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
// loadRuntime runs core.js, then console.js, once per process and returns globalThis.WasBasRuntime.
```
New:
```js
// loadRuntime runs the RUNTIME_FILES in order, once per process, and returns globalThis.WasBasRuntime.
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
  } else if (err instanceof R.WasBasStop) {
    out.stop = 'stopped';
```
New:
```js
  } else if (err instanceof R.WasBasStop) {
    out.stop = 'stopped';
  } else if (err instanceof R.WasBasFrameLimit) {
    out.stop = 'frame_limit';
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
// runModule runs a module (bytes or WebAssembly.Module). Options: stdin, keys,
// fuel = 10000, chaosSeed = null, stopAfterYields = null, maxYields = 100000, debugMap.
// Result: {stop, exitCode, stdout, screen, error: {number, stmt, line} | null, yields,
// slices}, plus detail for a trap.
export async function runModule(input, opts = {}) {
```
New:
```js
// runModule runs a module (bytes or WebAssembly.Module). Options: stdin, keys,
// fuel = 10000, chaosSeed = null, stopAfterYields = null, maxYields = 100000, debugMap;
// P3: maxFrames = 0 (no limit), keyEvents = [] (an unknown key name throws before the run),
// recordCommands = false. Result: {stop, exitCode, stdout, screen, error: {number, stmt, line} |
// null, yields, slices, frames, commands: {counts, last}, assetsMissing}, plus detail for a trap.
// A Flip past maxFrames stops the run with frame_limit.
export async function runModule(input, opts = {}) {
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
  const host = R.createHost({ stdin: opts.stdin || [], keys: opts.keys || '', fuel, sliceSuspends });
  const out = { stop: 'done', exitCode: 0, stdout: '', screen: '', error: null, yields: 0, slices: 0 };
  const finish = () => {
    if (host.console) {
      out.stdout = host.console.stdout();
      out.screen = host.console.render();
    }
    out.slices = host.slices;
    return out;
  };
```
New:
```js
  const host = R.createHost({
    stdin: opts.stdin || [],
    keys: opts.keys || '',
    fuel,
    sliceSuspends,
    maxFrames: opts.maxFrames,
    keyEvents: opts.keyEvents || [],
    recordCommands: !!opts.recordCommands,
  });
  const out = { stop: 'done', exitCode: 0, stdout: '', screen: '', error: null, yields: 0, slices: 0, frames: 0, commands: { counts: {}, last: [] }, assetsMissing: [] };
  const finish = () => {
    if (host.console) {
      out.stdout = host.console.stdout();
      out.screen = host.console.render();
    }
    out.slices = host.slices;
    out.frames = host.gfx ? host.gfx.frames : 0;
    out.commands = { counts: { ...host.commands.counts }, last: host.commands.last.slice() };
    out.assetsMissing = host.assetsMissing.slice();
    return out;
  };
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
    instance = await WebAssembly.instantiate(module, { wb: host.wb });
```
New:
```js
    instance = await WebAssembly.instantiate(module, host.imports);
```

- [ ] **Step 6: Run both unit scripts**

```bash
node scripts/wasbas/test-runtime-unit.mjs
node scripts/wasbas/test-runner-unit.mjs
```

Expected:
- `wasbas runtime unit: 38 checks OK`
- `wasbas runner unit: 22 checks OK` (unchanged: `runner.js` still passes `{ wb: host.wb }`, and the fake instantiate reads `imports.wb`)

- [ ] **Step 7: Run the Node harness**

```bash
npm run test:wasbas
```

Expected:
- Exit 0.
- The output contains:
  - `wasbas runtime unit: 38 checks OK`;
  - `wasbas runner unit: 22 checks OK`;
  - `wasbas: number cross-check <n> values OK`;
  - `wasbas: <cases> cases, <runs> runs, <demos> demos OK`, with the same counts as before this task.
- A failure that names no Part C file is foreign: report it.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): runtime import object, command log, performers and asset path check for P3" -- ui/js/wasbas/runtime/core.js scripts/wasbas/node-host.mjs scripts/wasbas/test-runtime-unit.mjs
```

Expected:
- `detect-changes` lists only symbols in the three files. Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 3 files changed.

### Task C2: Input runtime (`input.js`)

**Files:**
- Create: `ui/js/wasbas/runtime/input.js`
- Modify: `scripts/wasbas/node-host.mjs` (`RUNTIME_FILES`)
- Test: `scripts/wasbas/test-runtime-unit.mjs`
- Modify: `scripts/wasbas/test-runner-unit.mjs` (the module-list assertion follows `RUNTIME_FILES`)

- [ ] **Step 1: Impact analysis for `loadRuntime` (it now loads one more file)**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "loadRuntime" --direction upstream --repo .
```

Expected:
- Callers: `runModule` (`node-host.mjs`), `runAll` (`scripts/test-wasbas.mjs`), and the top level of `test-runtime-unit.mjs` and `test-runner-unit.mjs`. Risk LOW or UNKNOWN.
- On HIGH or CRITICAL: stop and report.
- On UNKNOWN: confirm with `git grep -n "loadRuntime\|RUNTIME_FILES" -- scripts`. The hits must be in `node-host.mjs`, `scripts/test-wasbas.mjs`, `test-runtime-unit.mjs` and `test-runner-unit.mjs` only. Report this and continue.

- [ ] **Step 2: Write the failing check and make the module-list checks follow `RUNTIME_FILES`**

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
check('runModule: print, one sleep yield, then a runtime error mapped to its line', async () => {
```
New:
```js
check('the key script drives KeyDown and KeyHit by frame (P3 Part 0 §7.6); an unknown key name throws', () => {
  const host = newHost({ keyEvents: [{ frame: 1, key: 'right', hold: 2 }, { frame: 0, key: 'SPACE', hold: 0 }] });
  const input = host.imports.wb_in;
  const seen = [];
  for (let frame = 0; frame <= 3; frame++) {
    if (frame > 0) host.input.script(frame);
    seen.push([input.key_down(205), input.key_hit(205), input.key_down(57)]);
  }
  assert.deepEqual(seen, [[0, 0, -1], [-1, -1, 0], [-1, 0, 0], [0, 0, 0]]);
  assert.equal(input.key_down(999), 0);
  assert.throws(() => R.createHost({ keyEvents: [{ frame: 0, key: 'nope', hold: 1 }] }), /unknown key/);
});

check('runModule: print, one sleep yield, then a runtime error mapped to its line', async () => {
```

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
check('loadRuntime loads core.js and console.js once', () => {
  assert.deepEqual(RUNTIME_FILES, ['core.js', 'console.js']);
  assert.equal(loadRuntime(), R);
  assert.equal(R, globalThis.WasBasRuntime);
  assert.equal(typeof R.modules.console, 'function');
});
```
New:
```js
check('loadRuntime loads the runtime files once; each registers its module in load order', () => {
  assert.deepEqual(RUNTIME_FILES.slice(0, 2), ['core.js', 'console.js']);
  assert.equal(loadRuntime(), R);
  assert.equal(R, globalThis.WasBasRuntime);
  assert.deepEqual(Object.keys(R.modules), RUNTIME_FILES.map((name) => name.slice(0, -3)));
});
```

Edit: `scripts/wasbas/test-runner-unit.mjs`
Old:
```js
import { loadRuntime, REPO_ROOT, RUNTIME_DIR } from './node-host.mjs';
```
New:
```js
import { loadRuntime, REPO_ROOT, RUNTIME_DIR, RUNTIME_FILES } from './node-host.mjs';
```

Edit: `scripts/wasbas/test-runner-unit.mjs`
Old:
```js
  assert.deepEqual(Object.keys(R.modules).sort(), ['console', 'core'], 'browser files register no host module');
```
New:
```js
  assert.deepEqual(Object.keys(R.modules), RUNTIME_FILES.map((name) => name.slice(0, -3)), 'browser files register no host module');
```

- [ ] **Step 3: Run the unit checks, expect the new one to fail**

```bash
node scripts/wasbas/test-runtime-unit.mjs
```

Expected:
- Exit 1.
- One `FAIL` line, for `the key script drives KeyDown …`, with `input.key_down is not a function`.
- Final line: `wasbas runtime unit: 1 of 39 checks failed`.

- [ ] **Step 4: Create `input.js`**

File: `ui/js/wasbas/runtime/input.js`
```js
// WasBas input (P3 Part 0 §4.5, §7.6, §7.9). Classic script loaded after core.js, console.js and gfx2d.js: the
// key table, the key, mouse, gamepad and touch state and the 13 imports of module "wb_in". DOM-free at load
// time, so Node loads it through vm. Headless runs drive the keys only through the key script
// (options.keyEvents, applied at start and after every frame advance); mouse, gamepad and touch then read 0.
// In the browser runner.js feeds host.input.keyDown, keyUp, allUp, pointer and wheel from DOM events, and the
// gamepads come from options.gamepads, a function returning the navigator.getGamepads() list.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  // KEYS is Go host.Keys (P3 Part 0 §4.5): [BASIC name of KEY_<name>, DirectInput scancode, KeyboardEvent.code]
  // in scancode order, one row per line. internal/wasbas/host/js_sync_test.go parses exactly this row form and
  // compares it with host.Keys.
  const KEYS = [
  ['ESCAPE', 1, 'Escape'],
  ['1', 2, 'Digit1'],
  ['2', 3, 'Digit2'],
  ['3', 4, 'Digit3'],
  ['4', 5, 'Digit4'],
  ['5', 6, 'Digit5'],
  ['6', 7, 'Digit6'],
  ['7', 8, 'Digit7'],
  ['8', 9, 'Digit8'],
  ['9', 10, 'Digit9'],
  ['0', 11, 'Digit0'],
  ['MINUS', 12, 'Minus'],
  ['EQUALS', 13, 'Equal'],
  ['BACKSPACE', 14, 'Backspace'],
  ['TAB', 15, 'Tab'],
  ['Q', 16, 'KeyQ'],
  ['W', 17, 'KeyW'],
  ['E', 18, 'KeyE'],
  ['R', 19, 'KeyR'],
  ['T', 20, 'KeyT'],
  ['Y', 21, 'KeyY'],
  ['U', 22, 'KeyU'],
  ['I', 23, 'KeyI'],
  ['O', 24, 'KeyO'],
  ['P', 25, 'KeyP'],
  ['LBRACKET', 26, 'BracketLeft'],
  ['RBRACKET', 27, 'BracketRight'],
  ['ENTER', 28, 'Enter'],
  ['CTRL', 29, 'ControlLeft'],
  ['A', 30, 'KeyA'],
  ['S', 31, 'KeyS'],
  ['D', 32, 'KeyD'],
  ['F', 33, 'KeyF'],
  ['G', 34, 'KeyG'],
  ['H', 35, 'KeyH'],
  ['J', 36, 'KeyJ'],
  ['K', 37, 'KeyK'],
  ['L', 38, 'KeyL'],
  ['SEMICOLON', 39, 'Semicolon'],
  ['APOSTROPHE', 40, 'Quote'],
  ['GRAVE', 41, 'Backquote'],
  ['SHIFT', 42, 'ShiftLeft'],
  ['BACKSLASH', 43, 'Backslash'],
  ['Z', 44, 'KeyZ'],
  ['X', 45, 'KeyX'],
  ['C', 46, 'KeyC'],
  ['V', 47, 'KeyV'],
  ['B', 48, 'KeyB'],
  ['N', 49, 'KeyN'],
  ['M', 50, 'KeyM'],
  ['COMMA', 51, 'Comma'],
  ['PERIOD', 52, 'Period'],
  ['SLASH', 53, 'Slash'],
  ['RSHIFT', 54, 'ShiftRight'],
  ['ALT', 56, 'AltLeft'],
  ['SPACE', 57, 'Space'],
  ['F1', 59, 'F1'],
  ['F2', 60, 'F2'],
  ['F3', 61, 'F3'],
  ['F4', 62, 'F4'],
  ['F5', 63, 'F5'],
  ['F6', 64, 'F6'],
  ['F7', 65, 'F7'],
  ['F8', 66, 'F8'],
  ['F9', 67, 'F9'],
  ['F10', 68, 'F10'],
  ['F11', 87, 'F11'],
  ['F12', 88, 'F12'],
  ['RCTRL', 157, 'ControlRight'],
  ['RALT', 184, 'AltRight'],
  ['HOME', 199, 'Home'],
  ['UP', 200, 'ArrowUp'],
  ['PGUP', 201, 'PageUp'],
  ['LEFT', 203, 'ArrowLeft'],
  ['RIGHT', 205, 'ArrowRight'],
  ['END', 207, 'End'],
  ['DOWN', 208, 'ArrowDown'],
  ['PGDN', 209, 'PageDown'],
  ['INSERT', 210, 'Insert'],
  ['DELETE', 211, 'Delete'],
  ];

  const CODES = 256;
  const MOUSE_BUTTONS = 3;
  const PAD_BUTTONS = 17;
  const PAD_AXES = 4;
  const PADS_MAX = 4;
  const DEAD_ZONE = 0.15;
  // DOM MouseEvent.button to the BASIC button: 0 (left) is 1, 1 (middle) is 3, 2 (right) is 2.
  const DOM_BUTTONS = [1, 3, 2];

  const KNOWN = new Uint8Array(CODES);
  const BY_NAME = new Map();
  const BY_JS_CODE = new Map();
  for (const row of KEYS) {
    KNOWN[row[1]] = 1;
    BY_NAME.set(row[0], row[1]);
    BY_JS_CODE.set(row[2], row[1]);
  }

  function known(code) {
    return code >= 0 && code < CODES && KNOWN[code] === 1;
  }

  // scriptEvents checks the key script: a known key name (case-insensitive), an integer frame >= 0 and an
  // integer hold >= 0, where 0 counts as 1. Anything else throws before the run (P3 Part 0 §7.6).
  function scriptEvents(list) {
    if (list === undefined || list === null) return [];
    if (!Array.isArray(list)) throw new Error('wasbas: keyEvents must be an array');
    return list.map(function (ev, i) {
      const code = ev && typeof ev.key === 'string' ? BY_NAME.get(ev.key.toUpperCase()) : undefined;
      if (code === undefined) throw new Error('wasbas: unknown key in keyEvents[' + i + ']: ' + String(ev && ev.key));
      const hold = ev.hold === undefined ? 0 : ev.hold;
      if (!Number.isInteger(ev.frame) || ev.frame < 0 || !Number.isInteger(hold) || hold < 0) {
        throw new Error('wasbas: keyEvents[' + i + '] needs an integer frame >= 0 and hold >= 0');
      }
      return { frame: ev.frame, code: code, hold: hold === 0 ? 1 : hold };
    });
  }

  function installInput(host, options) {
    const opts = options || {};
    const events = scriptEvents(opts.keyEvents);
    const gamepads = typeof opts.gamepads === 'function' ? opts.gamepads : null;
    const down = new Int32Array(CODES);
    const hit = new Int32Array(CODES);
    const mouse = { x: 0, y: 0, z: 0, down: new Int32Array(MOUSE_BUTTONS + 1), hit: new Int32Array(MOUSE_BUTTONS + 1) };
    const touches = [];
    const def = function (name, sig, fn) {
      R.defineImport(host, 'wb_in', name, sig, fn);
    };

    function screenW() {
      return host.gfx ? host.gfx.width : 0;
    }

    function screenH() {
      return host.gfx ? host.gfx.height : 0;
    }

    // screenCoord is a pointer coordinate in whole screen pixels, clamped to the screen; 0 while the graphics
    // screen is not open (the canvas is hidden).
    function screenCoord(v, size) {
      const g = host.gfx;
      if (!g || !g.open || !(size > 0)) return 0;
      const n = Math.floor(v);
      return n < 0 ? 0 : n >= size ? size - 1 : n;
    }

    function press(button) {
      if (mouse.down[button] !== 0) return;
      mouse.down[button] = 1;
      mouse.hit[button]++;
    }

    function padList() {
      if (!gamepads) return null;
      try {
        return gamepads() || null;
      } catch (err) {
        return null;
      }
    }

    // pad returns the n-th connected gamepad (1-based, at most PADS_MAX) or null.
    function pad(n) {
      const list = padList();
      if (!list || n < 1 || n > PADS_MAX) return null;
      let seen = 0;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (p && p.connected !== false && ++seen === n) return p;
      }
      return null;
    }

    host.input = {
      // script applies the key script for the frame count frames: at start (0) and after every frame advance.
      // For each event in list order: F == frames raises the down and hit counters, F + H == frames lowers down.
      script: function (frames) {
        for (let i = 0; i < events.length; i++) {
          const ev = events[i];
          if (ev.frame === frames) {
            down[ev.code]++;
            hit[ev.code]++;
          }
          if (ev.frame + ev.hold === frames) down[ev.code]--;
        }
      },
      // keyDown and keyUp take a KeyboardEvent.code; an auto-repeated keydown counts once.
      keyDown: function (jsCode) {
        const code = BY_JS_CODE.get(jsCode);
        if (code === undefined || down[code] > 0) return;
        down[code] = 1;
        hit[code]++;
      },
      keyUp: function (jsCode) {
        const code = BY_JS_CODE.get(jsCode);
        if (code !== undefined) down[code] = 0;
      },
      // allUp releases every key, mouse button and touch (the runner window lost focus).
      allUp: function () {
        down.fill(0);
        mouse.down.fill(0);
        touches.length = 0;
      },
      // pointer takes kind 'down', 'move', 'up' or 'cancel', x and y already in screen pixels, and the DOM button.
      // Touches are kept in start order; the primary touch also moves the mouse and holds button 1.
      pointer: function (kind, id, isPrimary, pointerType, x, y, button) {
        const px = Number.isFinite(x) ? x : 0;
        const py = Number.isFinite(y) ? y : 0;
        if (pointerType === 'touch') {
          let i = 0;
          while (i < touches.length && touches[i].id !== id) i++;
          if (kind === 'down' && i === touches.length) touches.push({ id: id, x: px, y: py });
          else if (kind === 'move' && i < touches.length) {
            touches[i].x = px;
            touches[i].y = py;
          } else if ((kind === 'up' || kind === 'cancel') && i < touches.length) touches.splice(i, 1);
          if (!isPrimary) return;
          mouse.x = px;
          mouse.y = py;
          if (kind === 'down') press(1);
          else if (kind === 'up' || kind === 'cancel') mouse.down[1] = 0;
          return;
        }
        mouse.x = px;
        mouse.y = py;
        const b = DOM_BUTTONS[button];
        if (kind === 'down' && b) press(b);
        else if (kind === 'up' && b) mouse.down[b] = 0;
        else if (kind === 'cancel') mouse.down.fill(0);
      },
      // wheel adds one step per event with deltaY != 0: +1 down, -1 up.
      wheel: function (deltaY) {
        if (deltaY > 0) mouse.z++;
        else if (deltaY < 0) mouse.z--;
      },
    };
    host.input.script(0);

    def('key_down', 'i', function (key) {
      return known(key) && down[key] > 0 ? -1 : 0;
    });
    def('key_hit', 'i', function (key) {
      if (!known(key) || hit[key] === 0) return 0;
      hit[key] = 0;
      return -1;
    });
    def('mouse_x', '', function () {
      return screenCoord(mouse.x, screenW());
    });
    def('mouse_y', '', function () {
      return screenCoord(mouse.y, screenH());
    });
    def('mouse_z', '', function () {
      return mouse.z | 0;
    });
    def('mouse_down', 'i', function (button) {
      return button >= 1 && button <= MOUSE_BUTTONS && mouse.down[button] > 0 ? -1 : 0;
    });
    def('mouse_hit', 'i', function (button) {
      if (button < 1 || button > MOUSE_BUTTONS || mouse.hit[button] === 0) return 0;
      mouse.hit[button] = 0;
      return -1;
    });
    def('joy_count', '', function () {
      const list = padList();
      let n = 0;
      if (list) {
        for (let i = 0; i < list.length; i++) if (list[i] && list[i].connected !== false) n++;
      }
      return n;
    });
    def('joy_down', 'ii', function (button, n) {
      if (button < 0 || button >= PAD_BUTTONS) return 0;
      const p = pad(n);
      const b = p && p.buttons ? p.buttons[button] : null;
      return b && b.pressed ? -1 : 0;
    });
    def('joy_axis', 'ii', function (axis, n) {
      if (axis < 0 || axis >= PAD_AXES) return 0;
      const p = pad(n);
      const v = p && p.axes ? Number(p.axes[axis]) : 0;
      return Number.isFinite(v) && Math.abs(v) >= DEAD_ZONE ? v : 0;
    });
    def('touch_count', '', function () {
      return touches.length;
    });
    def('touch_x', 'i', function (i) {
      return i >= 1 && i <= touches.length ? screenCoord(touches[i - 1].x, screenW()) : 0;
    });
    def('touch_y', 'i', function (i) {
      return i >= 1 && i <= touches.length ? screenCoord(touches[i - 1].y, screenH()) : 0;
    });
  }

  R.modules.input = installInput;
})();
```

- [ ] **Step 5: Load `input.js` in Node**

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
export const RUNTIME_FILES = ['core.js', 'console.js'];
```
New:
```js
export const RUNTIME_FILES = ['core.js', 'console.js', 'input.js'];
```

- [ ] **Step 6: Run both unit scripts**

```bash
node scripts/wasbas/test-runtime-unit.mjs
node scripts/wasbas/test-runner-unit.mjs
```

Expected:
- `wasbas runtime unit: 39 checks OK`
- `wasbas runner unit: 22 checks OK`

- [ ] **Step 7: Run the Node harness**

```bash
npm run test:wasbas
```

Expected:
- Exit 0.
- The output contains `wasbas runtime unit: 39 checks OK`, `wasbas runner unit: 22 checks OK` and the number, case and demo lines with unchanged counts.
- The line budget includes `input.js` through `RUNTIME_FILES`.
- A failure that names no Part C file is foreign: report it.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): input runtime with key table, key script, mouse, gamepad and touch" -- ui/js/wasbas/runtime/input.js scripts/wasbas/node-host.mjs scripts/wasbas/test-runtime-unit.mjs scripts/wasbas/test-runner-unit.mjs
```

Expected:
- `detect-changes` lists only symbols in the four files. Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 4 files changed.

### Task C3: 2D graphics runtime (`gfx2d.js`)

**Files:**
- Create: `ui/js/wasbas/runtime/gfx2d.js`
- Modify: `scripts/wasbas/node-host.mjs` (`RUNTIME_FILES`)
- Test: `scripts/wasbas/test-runtime-unit.mjs`

- [ ] **Step 1: Impact analysis for `loadRuntime` (it now loads `gfx2d.js` before `input.js`)**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "loadRuntime" --direction upstream --repo .
```

Expected:
- Callers: `runModule`, `runAll` and the top level of the two unit scripts. Risk LOW or UNKNOWN.
- On HIGH or CRITICAL: stop and report.
- On UNKNOWN: confirm with `git grep -n "loadRuntime\|RUNTIME_FILES" -- scripts`. The hits must be in `node-host.mjs`, `scripts/test-wasbas.mjs`, `test-runtime-unit.mjs` and `test-runner-unit.mjs` only. Report this and continue.

- [ ] **Step 2: Write the failing checks**

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
const TEST_MAP = { version: 1, profile: 'ide', files: ['t.bas'], stmts: [[0, 1, 1, 1, 5], [0, 2, 1, 2, 5], [0, 3, 1, 3, 5], [0, 4, 1, 4, 5]], funcs: [], offsets: [] };
```
New:
```js
const TEST_MAP = { version: 1, profile: 'ide', files: ['t.bas'], stmts: [[0, 1, 1, 1, 5], [0, 2, 1, 2, 5], [0, 3, 1, 3, 5], [0, 4, 1, 4, 5]], funcs: [], offsets: [] };
// Hand-assembled P3 module. Imports wb_gfx.flip; exports memory, wb_main and wb_resume (each returns
// wb_gfx.flip(), so every resume flips again) and wb_set_fuel (ignores its argument).
const FLIP_MODULE = [
  '0061736d01000000',
  '0109026000017f60017f00',
  '020f010677625f67667804666c69700000',
  '030403000001',
  '0503010001',
  '072e04066d656d6f727902000777625f6d61696e00010977625f726573756d6500020b77625f7365745f6675656c0003',
  '0a0e03040010000b040010000b02000b',
].join('');
```

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
check('runModule: print, one sleep yield, then a runtime error mapped to its line', async () => {
```
New:
```js
check('Flip advances frames, clock and key script; the frame limit stops runModule with frame_limit', async () => {
  const host = newHost({ maxFrames: 2, keyEvents: [{ frame: 1, key: 'space', hold: 1 }] });
  const gfx = host.imports.wb_gfx;
  assert.equal(gfx.delta_time(), 1 / 60);
  assert.equal(gfx.flip(), 1);
  assert.deepEqual(host.pending, { kind: 'flip' });
  host.perform();
  assert.deepEqual([host.gfx.frames, host.clockMs, gfx.millisecs(), host.imports.wb_in.key_down(57)], [1, 16, 16, -1]);
  gfx.flip();
  host.perform();
  assert.deepEqual([host.gfx.frames, host.clockMs], [2, 33]);
  gfx.flip();
  assert.throws(() => host.perform(), R.WasBasFrameLimit);
  assert.deepEqual([host.gfx.frames, host.clockMs], [2, 33]);
  const r = await runModule(hexBytes(FLIP_MODULE), { maxFrames: 2, recordCommands: true });
  assert.equal(r.stop, 'frame_limit');
  assert.equal(r.frames, 2);
  const flip = { name: 'wb_gfx.flip', args: [] };
  assert.deepEqual(r.commands, { counts: { 'wb_gfx.flip': 3 }, last: [flip, flip, flip] });
  assert.deepEqual(r.assetsMissing, []);
});

check('FixedStep is False before the first Flip, then True once per frame', () => {
  const host = newHost();
  const gfx = host.imports.wb_gfx;
  const step = 1 / 60;
  assert.equal(gfx.fixed_step(step, 1), 0);
  const got = [];
  for (let i = 0; i < 3; i++) {
    gfx.flip();
    host.perform();
    got.push(gfx.fixed_step(step, 1), gfx.fixed_step(step, 1));
  }
  assert.deepEqual(got, [-1, 0, -1, 0, -1, 0]);
});

check('CreateImage pixels start transparent; SetPixel/GetPixel are binary-alpha; a freed image is error 5', () => {
  const host = newHost();
  const gfx = host.imports.wb_gfx;
  const img = gfx.create_image(3, 2, 1);
  assert.equal(img, 1);
  assert.equal(gfx.get_pixel(img, 0, 0, 1), -1);
  assert.equal(gfx.set_pixel(img, 1, 1, 0x12345678), 0);
  assert.equal(gfx.get_pixel(img, 1, 1, 1), 0x345678);
  assert.equal(gfx.set_pixel(img, 1, 1, -5), 0);
  assert.equal(gfx.get_pixel(img, 1, 1, 1), -1);
  assert.equal(gfx.set_pixel(img, 3, 0, 0xff), 0);
  assert.equal(gfx.get_pixel(img, 3, 0, 1), -1);
  assert.equal(gfx.create_image(1, 1, 1), 2);
  assert.equal(gfx.free_image(img), 0);
  assert.throws(() => gfx.get_pixel(img, 0, 0, 7), (e) => e instanceof R.WasBasRuntimeError && e.number === 5 && e.stmt === 7);
  assert.equal(gfx.create_image(1, 1, 1), 3, 'handles are never reused');
});

check('runModule: print, one sleep yield, then a runtime error mapped to its line', async () => {
```

- [ ] **Step 3: Run the unit checks, expect the three new ones to fail**

```bash
node scripts/wasbas/test-runtime-unit.mjs
```

Expected:
- Exit 1.
- Three `FAIL` lines, one per new check, each a TypeError such as `gfx.delta_time is not a function` or `gfx.fixed_step is not a function` (`host.imports.wb_gfx` is still empty).
- Final line: `wasbas runtime unit: 3 of 42 checks failed`.

- [ ] **Step 4: Create `gfx2d.js`**

File: `ui/js/wasbas/runtime/gfx2d.js`
```js
// WasBas 2D graphics (P3 Part 0 §7.1, §7.2, §7.5, §7.9). Classic script loaded after core.js and console.js: the
// screen, image and frame state, its checks and the 32 imports of module "wb_gfx", plus the runner's Canvas2D
// device. DOM-free at load time, so Node loads it through vm. Without options.gfxDevice (Node) the imports keep
// only the state of §7.1, §7.2 and §7.5 and draw nothing; with the device (R.createCanvasDevice in the runner)
// they also draw into its back buffer. Flip suspends; host.performers.flip completes it (§7.5): headless at once
// through host.perform(), in the runner with the present time after the animation frame.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const START_W = 640;
  const START_H = 360;
  const SCREEN_MIN = 16;
  const SIDE_MAX = 2048;
  const IMAGES_MAX = 1024;
  const FRAME_DT = 1 / 60;
  const ACC_MAX = 0.25;
  const STEP_EPS = 1e-9;
  const RGB_MASK = 0xffffff;
  const DEG = Math.PI / 180;
  const FLIP_REQUEST = Object.freeze({ kind: 'flip' });
  const BLENDS = ['source-over', 'lighter', 'multiply'];
  const IDENTITY = [1, 0, 0, 1, 0, 0];

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function finite2(a, b) {
    return Number.isFinite(a) && Number.isFinite(b);
  }

  // cameraMatrix is the camera of §7.1 as a canvas matrix [a, b, c, d, e, f]: world (x, y) at the screen centre,
  // scaled by zoom and rotated by angle degrees clockwise.
  function cameraMatrix(cam, w, h) {
    const r = cam.angle * DEG;
    const a = cam.zoom * Math.cos(r);
    const b = cam.zoom * Math.sin(r);
    return [a, b, -b, a, w / 2 - (a * cam.x - b * cam.y), h / 2 - (b * cam.x + a * cam.y)];
  }

  function installGfx(host, options) {
    const opts = options || {};
    const dev = opts.gfxDevice || null;
    const images = new Map();
    const g = {
      width: START_W,
      height: START_H,
      open: false,
      lineWidth: 1,
      alpha: 1,
      blend: 0,
      textSize: 16,
      camera: null,
      frames: 0,
      dt: FRAME_DT,
      acc: 0,
      fps: 0,
      startMs: host.clockMs,
      runStart: dev ? dev.now() : 0,
      lastFlip: null,
      images: images,
      nextImage: 1,
    };
    host.gfx = g;
    const def = function (name, sig, fn) {
      R.defineImport(host, 'wb_gfx', name, sig, fn);
    };

    function style() {
      if (dev) dev.style(g.alpha, g.blend, g.lineWidth);
    }

    function updateCamera() {
      if (dev) dev.camera(g.camera ? cameraMatrix(g.camera, g.width, g.height) : null);
    }

    function addPixels(w, h, pixels) {
      const id = g.nextImage++;
      images.set(id, { w: w, h: h, pixels: pixels, fw: w, fh: h, cols: 1, count: 1, token: dev ? dev.newImage(w, h) : null, dirty: true });
      return id;
    }

    // sync uploads changed pixels to the device before an image is drawn.
    function sync(im) {
      if (!im.dirty) return;
      dev.upload(im.token, im.pixels, im.w, im.h);
      im.dirty = false;
    }

    // addImage registers a decoded image for the runner's LoadImage (§7.2, §7.7). rgba is laid out as
    // getImageData returns it; alpha >= 128 is opaque (P3-7). A side outside 1…2048 or missing pixels is
    // error 53, a 1025th live image error 7. It returns the new handle.
    g.addImage = function (w, h, rgba, stmt) {
      if (!(w >= 1 && w <= SIDE_MAX && h >= 1 && h <= SIDE_MAX) || !rgba || rgba.length < w * h * 4) throw new R.WasBasRuntimeError(53, stmt);
      if (images.size >= IMAGES_MAX) throw new R.WasBasRuntimeError(7, stmt);
      const pixels = new Int32Array(w * h);
      for (let i = 0, j = 0; i < pixels.length; i++, j += 4) {
        pixels[i] = rgba[j + 3] >= 128 ? (rgba[j] << 16) | (rgba[j + 1] << 8) | rgba[j + 2] : -1;
      }
      return addPixels(w, h, pixels);
    };

    // The flip performer completes a Flip in the order of §7.5. now is the present time in ms in the runner;
    // host.perform() passes the request object instead, which means headless: the clock advances and the key
    // script runs.
    host.performers.flip = function (now) {
      const headless = typeof now !== 'number';
      if (host.maxFrames > 0 && g.frames === host.maxFrames) throw new R.WasBasFrameLimit();
      g.frames++;
      let dt = FRAME_DT;
      if (headless) {
        host.clockMs += Math.floor((g.frames * 1000) / 60) - Math.floor(((g.frames - 1) * 1000) / 60);
      } else {
        if (g.lastFlip !== null) dt = clamp((now - g.lastFlip) / 1000, 0, ACC_MAX);
        g.lastFlip = now;
      }
      g.dt = dt;
      g.acc = Math.min(g.acc + dt, ACC_MAX);
      if (headless && host.input) host.input.script(g.frames);
    };
    host.assetPerformers.image = function (request) {
      R.assetMissing(host, request);
    };

    if (dev) {
      dev.resize(g.width, g.height);
      style();
      updateCamera();
    }

    def('screen', 'ii', function (w, h) {
      g.open = true;
      if (!(w >= SCREEN_MIN && w <= SIDE_MAX && h >= SCREEN_MIN && h <= SIDE_MAX)) return 5;
      g.width = w;
      g.height = h;
      if (dev) {
        dev.resize(w, h);
        style();
        updateCamera();
      }
      return 0;
    });
    def('screen_width', '', function () {
      return g.width;
    });
    def('screen_height', '', function () {
      return g.height;
    });
    def('clear', 'i', function (color) {
      g.open = true;
      if (dev) dev.clear(color & RGB_MASK);
    });
    def('pset', 'ddi', function (x, y, color) {
      g.open = true;
      if (dev && finite2(x, y)) dev.pset(Math.floor(x), Math.floor(y), color & RGB_MASK);
    });
    def('line', 'ddddi', function (x1, y1, x2, y2, color) {
      g.open = true;
      if (dev && finite2(x1, y1) && finite2(x2, y2)) dev.line(x1, y1, x2, y2, color & RGB_MASK);
    });
    def('rect', 'ddddii', function (x, y, w, h, color, filled) {
      g.open = true;
      if (dev && finite2(x, y) && finite2(w, h) && w > 0 && h > 0) dev.rect(x, y, w, h, color & RGB_MASK, filled !== 0);
    });
    def('circle', 'dddii', function (x, y, r, color, filled) {
      g.open = true;
      if (dev && finite2(x, y) && Number.isFinite(r) && r > 0) dev.ellipse(x, y, r, r, color & RGB_MASK, filled !== 0);
    });
    def('ellipse', 'ddddii', function (x, y, rx, ry, color, filled) {
      g.open = true;
      if (dev && finite2(x, y) && finite2(rx, ry) && rx > 0 && ry > 0) dev.ellipse(x, y, rx, ry, color & RGB_MASK, filled !== 0);
    });
    def('triangle', 'ddddddii', function (x1, y1, x2, y2, x3, y3, color, filled) {
      g.open = true;
      if (dev && finite2(x1, y1) && finite2(x2, y2) && finite2(x3, y3)) dev.triangle(x1, y1, x2, y2, x3, y3, color & RGB_MASK, filled !== 0);
    });
    def('line_width', 'd', function (w) {
      g.lineWidth = w !== w ? 1 : clamp(w, 0.1, 64);
      style();
    });
    def('set_alpha', 'd', function (a) {
      g.alpha = a !== a ? 1 : clamp(a, 0, 1);
      style();
    });
    def('set_blend', 'i', function (mode) {
      if (mode < 0 || mode > 2) return 5;
      g.blend = mode;
      style();
      return 0;
    });
    def('text_size', 'i', function (px) {
      if (px < 6 || px > 128) return 5;
      g.textSize = px;
      return 0;
    });
    def('draw_text', 'ddsi', function (x, y, text, color) {
      g.open = true;
      if (dev && finite2(x, y)) dev.text(x, y, text, color & RGB_MASK, g.textSize);
    });
    def('camera', 'dddd', function (x, y, zoom, angle) {
      if (!(Number.isFinite(zoom) && zoom > 0)) return 5;
      g.camera = { x: x, y: y, zoom: zoom, angle: angle };
      updateCamera();
      return 0;
    });
    def('camera_off', '', function () {
      g.camera = null;
      updateCamera();
    });
    def('load_image', 'st', function (path, stmt) {
      if (!R.validAssetPath(path)) throw new R.WasBasRuntimeError(52, stmt);
      host.pending = { kind: 'asset', type: 'image', path: path, stmt: stmt };
      return 1;
    });
    def('create_image', 'iit', function (w, h, stmt) {
      if (!(w >= 1 && w <= SIDE_MAX && h >= 1 && h <= SIDE_MAX)) throw new R.WasBasRuntimeError(5, stmt);
      if (images.size >= IMAGES_MAX) throw new R.WasBasRuntimeError(7, stmt);
      return addPixels(w, h, new Int32Array(w * h).fill(-1));
    });
    def('free_image', 'i', function (img) {
      const im = images.get(img);
      if (!im) return 5;
      images.delete(img);
      if (dev) dev.freeImage(im.token);
      return 0;
    });
    def('image_width', 'it', function (img, stmt) {
      const im = images.get(img);
      if (!im) throw new R.WasBasRuntimeError(5, stmt);
      return im.w;
    });
    def('image_height', 'it', function (img, stmt) {
      const im = images.get(img);
      if (!im) throw new R.WasBasRuntimeError(5, stmt);
      return im.h;
    });
    def('set_frames', 'iii', function (img, fw, fh) {
      const im = images.get(img);
      if (!im || fw < 1 || fw > im.w || fh < 1 || fh > im.h) return 5;
      im.fw = fw;
      im.fh = fh;
      im.cols = Math.floor(im.w / fw);
      im.count = im.cols * Math.floor(im.h / fh);
      return 0;
    });
    def('draw_image', 'idd', function (img, x, y) {
      g.open = true;
      const im = images.get(img);
      if (!im) return 5;
      if (dev && finite2(x, y)) {
        sync(im);
        dev.drawImage(im.token, x, y);
      }
      return 0;
    });
    def('draw_sprite', 'iddddi', function (img, x, y, angle, scale, frame) {
      g.open = true;
      const im = images.get(img);
      if (!im || frame < 0 || frame >= im.count) return 5;
      if (dev) {
        sync(im);
        dev.sprite(im.token, (frame % im.cols) * im.fw, Math.floor(frame / im.cols) * im.fh, im.fw, im.fh, x, y, angle, scale);
      }
      return 0;
    });
    def('set_pixel', 'iiii', function (img, x, y, color) {
      const im = images.get(img);
      if (!im) return 5;
      if (x >= 0 && x < im.w && y >= 0 && y < im.h) {
        im.pixels[y * im.w + x] = color < 0 ? -1 : color & RGB_MASK;
        im.dirty = true;
      }
      return 0;
    });
    def('get_pixel', 'iiit', function (img, x, y, stmt) {
      const im = images.get(img);
      if (!im) throw new R.WasBasRuntimeError(5, stmt);
      if (x < 0 || x >= im.w || y < 0 || y >= im.h) return -1;
      return im.pixels[y * im.w + x];
    });
    def('flip', '', function () {
      host.pending = FLIP_REQUEST;
      return 1;
    });
    def('set_fps', 'i', function (n) {
      if (n < 0 || n > 1000) return 5;
      g.fps = n;
      return 0;
    });
    def('delta_time', '', function () {
      return g.dt;
    });
    def('fixed_step', 'dt', function (step, stmt) {
      if (!(Number.isFinite(step) && step > 0)) throw new R.WasBasRuntimeError(5, stmt);
      if (g.acc + STEP_EPS >= step) {
        g.acc -= step;
        return -1;
      }
      return 0;
    });
    def('millisecs', '', function () {
      return (dev ? Math.floor(dev.now() - g.runStart) : host.clockMs - g.startMs) | 0;
    });
  }

  // createCanvasDevice(canvas) is the runner's Canvas2D device (P3-2, P3-5). Drawing goes to an off-screen back
  // buffer of the screen size; present() copies it to canvas, which CSS scales to the viewport. Images are
  // canvases filled from the binary-alpha pixels (P3-7). A sprite sets its own transform; the next drawing call
  // restores the camera. Browser only: Node never calls it.
  function createCanvasDevice(canvas) {
    const doc = canvas.ownerDocument;
    const back = doc.createElement('canvas');
    const ctx = back.getContext('2d');
    const view = canvas.getContext('2d');
    let w = START_W;
    let h = START_H;
    let alpha = 1;
    let blend = 0;
    let lineWidth = 1;
    let matrix = null;
    let skip = false;
    let worldSet = false;
    let fillRgb = -1;
    let strokeRgb = -1;
    let font = '';

    function css(rgb) {
      return '#' + (0x1000000 | rgb).toString(16).slice(1);
    }

    function fill(rgb) {
      if (rgb === fillRgb) return;
      fillRgb = rgb;
      ctx.fillStyle = css(rgb);
    }

    function stroke(rgb) {
      if (rgb === strokeRgb) return;
      strokeRgb = rgb;
      ctx.strokeStyle = css(rgb);
    }

    function applyStyle() {
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = BLENDS[blend];
      ctx.lineWidth = lineWidth;
    }

    // world restores the camera transform after a sprite; false means a camera with a non-finite entry, which
    // draws nothing.
    function world() {
      if (skip) return false;
      if (!worldSet) {
        const m = matrix || IDENTITY;
        ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
        worldSet = true;
      }
      return true;
    }

    function shape(rgb, filled) {
      if (filled) {
        fill(rgb);
        ctx.fill();
      } else {
        stroke(rgb);
        ctx.stroke();
      }
    }

    return {
      now: function () {
        return performance.now();
      },
      // resize sets the back buffer and the canvas to nw × nh, which resets both contexts, and clears to black.
      resize: function (nw, nh) {
        w = nw;
        h = nh;
        back.width = w;
        back.height = h;
        canvas.width = w;
        canvas.height = h;
        fillRgb = -1;
        strokeRgb = -1;
        font = '';
        worldSet = false;
        ctx.imageSmoothingEnabled = false;
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);
        applyStyle();
        view.imageSmoothingEnabled = false;
        view.globalCompositeOperation = 'copy';
      },
      style: function (a, b, lw) {
        alpha = a;
        blend = b;
        lineWidth = lw;
        applyStyle();
      },
      camera: function (m) {
        matrix = m;
        skip = m !== null && !m.every(Number.isFinite);
        worldSet = false;
      },
      clear: function (rgb) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = css(rgb);
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      },
      pset: function (x, y, rgb) {
        if (!world()) return;
        fill(rgb);
        ctx.fillRect(x, y, 1, 1);
      },
      line: function (x1, y1, x2, y2, rgb) {
        if (!world()) return;
        stroke(rgb);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      },
      rect: function (x, y, rw, rh, rgb, filled) {
        if (!world()) return;
        if (filled) {
          fill(rgb);
          ctx.fillRect(x, y, rw, rh);
        } else {
          stroke(rgb);
          ctx.strokeRect(x, y, rw, rh);
        }
      },
      ellipse: function (x, y, rx, ry, rgb, filled) {
        if (!world()) return;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
        shape(rgb, filled);
      },
      triangle: function (x1, y1, x2, y2, x3, y3, rgb, filled) {
        if (!world()) return;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x3, y3);
        ctx.closePath();
        shape(rgb, filled);
      },
      // text draws with the generic monospace family at size pixels, baseline top (P3-6).
      text: function (x, y, text, rgb, size) {
        if (!world()) return;
        const f = size + 'px monospace';
        if (f !== font) {
          font = f;
          ctx.font = f;
        }
        fill(rgb);
        ctx.fillText(text, x, y);
      },
      newImage: function (iw, ih) {
        const c = doc.createElement('canvas');
        c.width = iw;
        c.height = ih;
        return c;
      },
      // upload writes the pixels (RGB or -1) into the image canvas: opaque or fully transparent.
      upload: function (c, pixels, iw, ih) {
        const x = c.getContext('2d');
        const data = x.createImageData(iw, ih);
        const d = data.data;
        for (let i = 0, j = 0; i < pixels.length; i++, j += 4) {
          const p = pixels[i];
          if (p < 0) continue;
          d[j] = (p >> 16) & 255;
          d[j + 1] = (p >> 8) & 255;
          d[j + 2] = p & 255;
          d[j + 3] = 255;
        }
        x.putImageData(data, 0, 0);
      },
      drawImage: function (c, x, y) {
        if (!world()) return;
        ctx.drawImage(c, x, y);
      },
      // sprite draws the frame (sx, sy, sw, sh) of c centred on (x, y), rotated by angle degrees clockwise and
      // scaled by scale, under the camera: one setTransform and one drawImage, no allocation.
      sprite: function (c, sx, sy, sw, sh, x, y, angle, scale) {
        if (skip || !(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(angle) && Number.isFinite(scale) && scale > 0)) return;
        const r = angle * DEG;
        const cs = Math.cos(r) * scale;
        const sn = Math.sin(r) * scale;
        const m = matrix || IDENTITY;
        ctx.setTransform(m[0] * cs + m[2] * sn, m[1] * cs + m[3] * sn, m[2] * cs - m[0] * sn, m[3] * cs - m[1] * sn, m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
        worldSet = false;
        ctx.drawImage(c, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
      },
      freeImage: function (c) {
        c.width = 0;
        c.height = 0;
      },
      present: function () {
        view.drawImage(back, 0, 0);
      },
      // decodeImage turns asset bytes into {width, height, data} with data as getImageData returns it, or data
      // null for a side over 2048 (P3-10). A failed decode rejects.
      decodeImage: function (bytes) {
        return createImageBitmap(new Blob([bytes]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).then(function (bitmap) {
          const iw = bitmap.width;
          const ih = bitmap.height;
          if (iw < 1 || ih < 1 || iw > SIDE_MAX || ih > SIDE_MAX) {
            bitmap.close();
            return { width: iw, height: ih, data: null };
          }
          const c = doc.createElement('canvas');
          c.width = iw;
          c.height = ih;
          const x = c.getContext('2d', { willReadFrequently: true });
          x.drawImage(bitmap, 0, 0);
          bitmap.close();
          const data = x.getImageData(0, 0, iw, ih).data;
          c.width = 0;
          c.height = 0;
          return { width: iw, height: ih, data: data };
        });
      },
    };
  }

  R.createCanvasDevice = createCanvasDevice;
  R.modules.gfx2d = installGfx;
})();
```

- [ ] **Step 5: Load `gfx2d.js` in Node, before `input.js`**

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
export const RUNTIME_FILES = ['core.js', 'console.js', 'input.js'];
```
New:
```js
export const RUNTIME_FILES = ['core.js', 'console.js', 'gfx2d.js', 'input.js'];
```

- [ ] **Step 6: Run both unit scripts**

```bash
node scripts/wasbas/test-runtime-unit.mjs
node scripts/wasbas/test-runner-unit.mjs
```

Expected:
- `wasbas runtime unit: 42 checks OK`
- `wasbas runner unit: 22 checks OK`

- [ ] **Step 7: Run the Node harness**

```bash
npm run test:wasbas
```

Expected:
- Exit 0.
- The output contains `wasbas runtime unit: 42 checks OK`, `wasbas runner unit: 22 checks OK` and the number, case and demo lines with unchanged counts.
- A failure that names no Part C file is foreign: report it.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): 2D graphics runtime with frame clock, images and Canvas2D device" -- ui/js/wasbas/runtime/gfx2d.js scripts/wasbas/node-host.mjs scripts/wasbas/test-runtime-unit.mjs
```

Expected:
- `detect-changes` lists only symbols in the three files. Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 3 files changed.

### Task C4: Sound runtime (`audio.js`)

**Files:**
- Create: `ui/js/wasbas/runtime/audio.js`
- Modify: `scripts/wasbas/node-host.mjs` (`RUNTIME_FILES`)
- Test: `scripts/wasbas/test-runtime-unit.mjs`

- [ ] **Step 1: Impact analysis for `loadRuntime` (it now loads `audio.js` last)**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "loadRuntime" --direction upstream --repo .
```

Expected:
- Callers: `runModule`, `runAll` and the top level of the two unit scripts. Risk LOW or UNKNOWN.
- On HIGH or CRITICAL: stop and report.
- On UNKNOWN: confirm with `git grep -n "loadRuntime\|RUNTIME_FILES" -- scripts`. The hits must be in `node-host.mjs`, `scripts/test-wasbas.mjs`, `test-runtime-unit.mjs` and `test-runner-unit.mjs` only. Report this and continue.

- [ ] **Step 2: Write the failing checks**

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
check('runModule: print, one sleep yield, then a runtime error mapped to its line', async () => {
```
New:
```js
check('Sound validates freq, ms and wave; an invalid sound handle is error 5; LoadSound fails headless with 53', () => {
  const host = newHost();
  const snd = host.imports.wb_snd;
  assert.deepEqual([snd.tone(440, 100, 0), snd.tone(0, 1, 3), snd.tone(20000, 10000, 2), snd.beep()], [0, 0, 0, undefined]);
  assert.deepEqual([snd.tone(19.5, 100, 0), snd.tone(NaN, 100, 0), snd.tone(440, 0, 0), snd.tone(440, 10001, 0), snd.tone(440, 100, 4)], [5, 5, 5, 5, 5]);
  assert.deepEqual([snd.play_sound(1, 1, 0, 1), snd.stop_sound(0), snd.free_sound(1)], [5, 5, 5]);
  assert.equal(snd.load_sound(SCRATCH, host.writeStr('assets/none.wav'), 3), 1);
  assert.deepEqual(host.pending, { kind: 'asset', type: 'sound', path: 'assets/none.wav', stmt: 3 });
  host.perform();
  assert.deepEqual(host.assetsMissing, ['assets/none.wav']);
  assert.throws(() => host.wb.res_i32(), (e) => e instanceof R.WasBasRuntimeError && e.number === 53 && e.stmt === 3);
  assert.throws(() => snd.load_sound(SCRATCH, host.writeStr('none.wav'), 4), (e) => e instanceof R.WasBasRuntimeError && e.number === 52 && e.stmt === 4);
});

check('runModule: print, one sleep yield, then a runtime error mapped to its line', async () => {
```

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
  assert.deepEqual(RUNTIME_FILES.slice(0, 2), ['core.js', 'console.js']);
```
New:
```js
  assert.deepEqual(RUNTIME_FILES, ['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js']);
```

- [ ] **Step 3: Run the unit checks, expect two failures**

```bash
node scripts/wasbas/test-runtime-unit.mjs
```

Expected:
- Exit 1.
- Two `FAIL` lines:
  - `Sound validates …`: `snd.tone is not a function`;
  - `loadRuntime loads the runtime files once …`: a deepEqual difference where `audio.js` is missing.
- Final line: `wasbas runtime unit: 2 of 43 checks failed`.

- [ ] **Step 4: Create `audio.js`**

File: `ui/js/wasbas/runtime/audio.js`
```js
// WasBas sound (P3 Part 0 §7.3, §7.9). Classic script loaded after core.js, console.js, gfx2d.js and input.js:
// the sound handles, the checks and the 6 imports of module "wb_snd", plus the runner's Web Audio device.
// DOM-free at load time, so Node loads it through vm. Without options.audioDevice (Node) the imports keep
// handles and validation only. With the device, effects play on up to 32 voices (a new one stops the oldest)
// and tones queue behind each other without blocking (P3-17).
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const VOICES_MAX = 32;
  const TONE_GAIN = 0.15;
  const RAMP_S = 0.005;
  const BLOCKED_AFTER_MS = 250;
  const WAVES = ['square', 'triangle', 'sine', 'sawtooth'];

  function clampOr(v, lo, hi, fallback) {
    return v !== v ? fallback : v < lo ? lo : v > hi ? hi : v;
  }

  function installAudio(host, options) {
    const opts = options || {};
    const dev = opts.audioDevice || null;
    const sounds = new Map();
    const s = { sounds: sounds, nextSound: 1, used: false };
    host.snd = s;
    const def = function (name, sig, fn) {
      R.defineImport(host, 'wb_snd', name, sig, fn);
    };

    // wake marks the run as using sound and starts the audio context on the first sound call (P3-18).
    function wake() {
      s.used = true;
      if (dev) dev.start();
    }

    // addSound registers a decoded sound for the runner's LoadSound and returns the new handle (null buffer:
    // the runner has no audio device, so the sound is silent).
    s.addSound = function (buffer) {
      const id = s.nextSound++;
      sounds.set(id, { buffer: buffer || null });
      return id;
    };
    host.assetPerformers.sound = function (request) {
      R.assetMissing(host, request);
    };

    def('load_sound', 'st', function (path, stmt) {
      if (!R.validAssetPath(path)) throw new R.WasBasRuntimeError(52, stmt);
      host.pending = { kind: 'asset', type: 'sound', path: path, stmt: stmt };
      return 1;
    });
    def('play_sound', 'iddd', function (snd, volume, pan, pitch) {
      const sound = sounds.get(snd);
      if (!sound) return 5;
      wake();
      if (dev) dev.play(sound.buffer, clampOr(volume, 0, 4, 1), clampOr(pan, -1, 1, 0), clampOr(pitch, 0.25, 4, 1), snd);
      return 0;
    });
    def('stop_sound', 'i', function (snd) {
      if (!sounds.has(snd)) return 5;
      if (dev) dev.stopOwner(snd);
      return 0;
    });
    def('free_sound', 'i', function (snd) {
      if (!sounds.has(snd)) return 5;
      if (dev) dev.stopOwner(snd);
      sounds.delete(snd);
      return 0;
    });
    def('tone', 'dii', function (freq, ms, wave) {
      if (!(freq === 0 || (freq >= 20 && freq <= 20000)) || ms < 1 || ms > 10000 || wave < 0 || wave > 3) return 5;
      wake();
      if (dev) dev.tone(freq, ms, wave);
      return 0;
    });
    def('beep', '', function () {
      wake();
      if (dev) dev.tone(800, 250, 0);
    });
  }

  // createAudioDevice() is the runner's Web Audio device, or null without Web Audio. The context is created on
  // first use. A fresh context reports "suspended" until it starts, so blocked() is true only while it is still
  // suspended BLOCKED_AFTER_MS after its creation; resume() (a key or pointer press in the runner) resumes it.
  // reset() stops every voice and tone. Browser only: Node never calls it.
  function createAudioDevice() {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (typeof Ctx !== 'function') return null;
    let ctx = null;
    let master = null;
    let createdAt = 0;
    let toneEnd = 0;
    const voices = [];
    const tones = [];

    function ensure() {
      if (ctx) return;
      ctx = new Ctx();
      master = ctx.createGain();
      master.connect(ctx.destination);
      createdAt = performance.now();
    }

    function resumeContext() {
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(function () {});
    }

    function remove(list, item) {
      const i = list.indexOf(item);
      if (i >= 0) list.splice(i, 1);
    }

    function stopNode(node) {
      try {
        node.stop();
      } catch (err) {
        // Not started or already stopped.
      }
    }

    function stopVoice(voice) {
      remove(voices, voice);
      stopNode(voice.src);
    }

    return {
      start: function () {
        ensure();
        resumeContext();
      },
      blocked: function () {
        return ctx !== null && ctx.state === 'suspended' && performance.now() - createdAt >= BLOCKED_AFTER_MS;
      },
      resume: resumeContext,
      decodeSound: function (bytes) {
        ensure();
        return ctx.decodeAudioData(bytes);
      },
      play: function (buffer, volume, pan, pitch, owner) {
        if (!buffer) return;
        ensure();
        if (voices.length >= VOICES_MAX) stopVoice(voices[0]);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = pitch;
        const gain = ctx.createGain();
        gain.gain.value = volume;
        src.connect(gain);
        if (typeof ctx.createStereoPanner === 'function') {
          const panner = ctx.createStereoPanner();
          panner.pan.value = pan;
          gain.connect(panner);
          panner.connect(master);
        } else {
          gain.connect(master);
        }
        const voice = { src: src, owner: owner };
        voices.push(voice);
        src.onended = function () {
          remove(voices, voice);
        };
        src.start();
      },
      stopOwner: function (owner) {
        for (const voice of voices.slice()) if (voice.owner === owner) stopVoice(voice);
      },
      // tone queues freq Hz for ms milliseconds behind the previous tone (or now); freq 0 is a rest.
      tone: function (freq, ms, wave) {
        ensure();
        const t0 = Math.max(ctx.currentTime, toneEnd);
        const t1 = t0 + ms / 1000;
        toneEnd = t1;
        if (freq <= 0) return;
        const ramp = Math.min(RAMP_S, (t1 - t0) / 4);
        const osc = ctx.createOscillator();
        osc.type = WAVES[wave];
        osc.frequency.value = freq;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(TONE_GAIN, t0 + ramp);
        gain.gain.setValueAtTime(TONE_GAIN, t1 - ramp);
        gain.gain.linearRampToValueAtTime(0, t1);
        osc.connect(gain);
        gain.connect(master);
        tones.push(osc);
        osc.onended = function () {
          remove(tones, osc);
        };
        osc.start(t0);
        osc.stop(t1);
      },
      reset: function () {
        for (const voice of voices.slice()) stopVoice(voice);
        for (const osc of tones.slice()) {
          remove(tones, osc);
          stopNode(osc);
        }
        toneEnd = 0;
      },
    };
  }

  R.createAudioDevice = createAudioDevice;
  R.modules.audio = installAudio;
})();
```

- [ ] **Step 5: Load `audio.js` in Node**

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
export const RUNTIME_FILES = ['core.js', 'console.js', 'gfx2d.js', 'input.js'];
```
New:
```js
export const RUNTIME_FILES = ['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js'];
```

- [ ] **Step 6: Run both unit scripts**

```bash
node scripts/wasbas/test-runtime-unit.mjs
node scripts/wasbas/test-runner-unit.mjs
```

Expected:
- `wasbas runtime unit: 43 checks OK`
- `wasbas runner unit: 22 checks OK`

- [ ] **Step 7: Run the Node harness**

```bash
npm run test:wasbas
```

Expected:
- Exit 0.
- The output contains `wasbas runtime unit: 43 checks OK`, `wasbas runner unit: 22 checks OK` and the number, case and demo lines with unchanged counts.
- A failure that names no Part C file is foreign: report it.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): sound runtime with handles, tone validation and Web Audio device" -- ui/js/wasbas/runtime/audio.js scripts/wasbas/node-host.mjs scripts/wasbas/test-runtime-unit.mjs
```

Expected:
- `detect-changes` lists only symbols in the three files. Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 3 files changed.

### Task C5: Runner graphics, Flip, assets, input events and audio hint

**Files:**
- Modify: `ui/js/wasbas/runtime/runner.js`
- Modify: `ui/css/wasbas-runner.css`
- Modify: `scripts/test-wasbas.mjs` (`BUDGET_FILES` only)
- Test: `scripts/wasbas/test-runner-unit.mjs`

- [ ] **Step 1: Impact analysis for `checkRunnerMessage`, `createRunnerSession`, `start`, `suspend`, `boot` and `fakeInstantiate`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkRunnerMessage" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "createRunnerSession" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "start" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "suspend" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "boot" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "fakeInstantiate" --direction upstream --repo .
```

Expected (read only the entries in `ui/js/wasbas/runtime/runner.js` and `scripts/wasbas/test-runner-unit.mjs`; `start`, `suspend` and `boot` are common names):

| Symbol | Callers |
|---|---|
| `checkRunnerMessage` | `handle` and `test-runner-unit.mjs` |
| `createRunnerSession` | `boot` and the session checks |
| `start` | `handle` |
| `suspend` | `step` |
| `boot` | the runner page's `DOMContentLoaded` listener |
| `fakeInstantiate` | the session checks |

- Risk is LOW or UNKNOWN. On HIGH or CRITICAL: stop and report.
- On UNKNOWN: confirm with `git grep -n "checkRunnerMessage\|createRunnerSession\|fakeInstantiate" -- ui/js/wasbas scripts/wasbas`. The hits must be in `runner.js` and `test-runner-unit.mjs` only (`wasbas-run.js` has its own `checkIncoming`). Report this and continue.

- [ ] **Step 2: Write the failing runner checks**

Edit: `scripts/wasbas/test-runner-unit.mjs`
Old:
```js
// fakeInstantiate turns a JS program into env.instantiate: body(wb, io) returns {main, resume}. io.print
// writes text into the fake memory at 4096 and calls wb.print_str; io.str(len) reads a string result that the
// host wrote at the scratch base 16.
function fakeInstantiate(body) {
  return async (bytes, imports) => {
    const wb = imports.wb;
    const memory = new WebAssembly.Memory({ initial: 1 });
    const io = {
      print(text) {
        const units = new Uint16Array(memory.buffer, 4096, text.length);
        for (let i = 0; i < text.length; i++) units[i] = text.charCodeAt(i);
        wb.print_str(4096, text.length);
      },
      str(len) {
        return String.fromCharCode(...new Uint16Array(memory.buffer, 16, len));
      },
    };
    const program = body(wb, io);
    return { exports: { memory, wb_set_fuel() {}, wb_main: program.main, wb_resume: program.resume } };
  };
}
```
New:
```js
// fakeInstantiate turns a JS program into env.instantiate: body(wb, io, imports) returns {main, resume}. io.put
// writes text into the fake memory at 4096 and returns its length; io.print does that and calls wb.print_str;
// io.str(len) reads a string result that the host wrote at the scratch base 16. imports is the whole import
// object (P3: wb, wb_gfx, wb_in, wb_snd).
function fakeInstantiate(body) {
  return async (bytes, imports) => {
    const wb = imports.wb;
    const memory = new WebAssembly.Memory({ initial: 1 });
    const io = {
      put(text) {
        const units = new Uint16Array(memory.buffer, 4096, text.length);
        for (let i = 0; i < text.length; i++) units[i] = text.charCodeAt(i);
        return text.length;
      },
      print(text) {
        wb.print_str(4096, io.put(text));
      },
      str(len) {
        return String.fromCharCode(...new Uint16Array(memory.buffer, 16, len));
      },
    };
    const program = body(wb, io, imports);
    return { exports: { memory, wb_set_fuel() {}, wb_main: program.main, wb_resume: program.resume } };
  };
}
```

Edit: `scripts/wasbas/test-runner-unit.mjs`
Old:
```js
check('browser runtime files and this script stay below the line budget', () => {
```
New:
```js
// --- runner.js P3: graphics, Flip, assets, audio hint (P3 Task C5) ---

// fakeDevice returns a device with the given methods; every other method is a no-op that counts its calls in
// device.calls[name].
function fakeDevice(methods) {
  const calls = {};
  const target = Object.assign({ calls }, methods);
  return new Proxy(target, {
    get(t, name) {
      if (name in t || typeof name !== 'string' || name === 'then') return t[name];
      return () => {
        calls[name] = (calls[name] || 0) + 1;
      };
    },
  });
}

// fireFrames runs every animation frame callback that is still pending, in order, like one browser frame.
function fireFrames(env) {
  const due = env.frames.filter((f) => !f.cancelled && !f.fired);
  for (const f of due) {
    f.fired = true;
    f.fn();
  }
  return due.length;
}

check('a Flip waits for an animation frame, then advances the frame, presents once and resumes', async () => {
  const seen = [];
  const env = fakeEnv();
  env.gfxDevice = fakeDevice({ now: () => env.clock, newImage: () => ({}) });
  env.showCanvas = (visible) => seen.push('canvas ' + visible);
  env.instantiate = fakeInstantiate((wb, io, imports) => ({
    main() {
      imports.wb_gfx.rect(10, 10, 40, 40, 0x00ff00, -1);
      seen.push('step ' + imports.wb_gfx.fixed_step(1 / 60, 0));
      return imports.wb_gfx.flip();
    },
    resume() {
      seen.push('step ' + imports.wb_gfx.fixed_step(1 / 60, 0));
      return 0;
    },
  }));
  const session = R.createRunnerSession(env);
  await session.handle(runMsg('g1'));
  assert.deepEqual(seen, ['canvas false', 'step 0']);
  assert.equal(env.gfxDevice.calls.rect, 1);
  assert.equal(env.gfxDevice.calls.present, undefined, 'nothing is presented before the frame');
  assert.equal(fireFrames(env), 2, 'the render tick and the Flip wait');
  assert.deepEqual(seen, ['canvas false', 'step 0', 'canvas true', 'step -1']);
  assert.equal(env.gfxDevice.calls.present, 1);
  assert.deepEqual(env.posted.at(-1), { type: 'wb:exit', runId: 'g1', status: 'done', exitCode: 0, error: null, detail: '' });
});

check('LoadImage asks the IDE for the asset, shows loading after 200 ms and resumes with the decoded image', async () => {
  const seen = [];
  const env = fakeEnv();
  env.gfxDevice = fakeDevice({
    now: () => env.clock,
    newImage: () => ({}),
    decodeImage: async (bytes) => {
      seen.push('decode ' + bytes.byteLength);
      return { width: 2, height: 1, data: Uint8ClampedArray.of(255, 0, 0, 255, 0, 0, 0, 0) };
    },
  });
  env.instantiate = fakeInstantiate((wb, io, imports) => ({
    main() {
      return imports.wb_gfx.load_image(4096, io.put('assets/dot.png'), 2);
    },
    resume() {
      const id = wb.res_i32();
      seen.push(id, imports.wb_gfx.get_pixel(id, 0, 0, 2), imports.wb_gfx.get_pixel(id, 1, 0, 2));
      return 0;
    },
  }));
  const session = R.createRunnerSession(env);
  await session.handle(runMsg('a1'));
  assert.deepEqual(env.posted.at(-1), { type: 'wb:asset-request', runId: 'a1', reqId: 1, path: 'assets/dot.png' });
  assert.deepEqual(env.waits.map((w) => w.ms), [200, 30000]);
  env.waits[0].fn();
  assert.deepEqual(env.posted.at(-1), { type: 'wb:status', runId: 'a1', state: 'loading' });
  session.handle({ type: 'wb:asset', runId: 'a1', reqId: 2, ok: true, bytes: new ArrayBuffer(3), error: null });
  assert.deepEqual(seen, [], 'a reply for another request is dropped');
  session.handle({ type: 'wb:asset', runId: 'a1', reqId: 1, ok: true, bytes: new ArrayBuffer(3), error: null });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(seen, ['decode 3', 1, 0xff0000, -1]);
  assert.equal(env.waits[1].cancelled, true);
  assert.deepEqual(types(env), ['wb:started', 'wb:asset-request', 'wb:status', 'wb:status', 'wb:exit']);
  assert.equal(env.posted.at(-1).status, 'done');
});

check('a failed asset reply ends the load with error 53 at its line', async () => {
  const env = fakeEnv({
    instantiate: fakeInstantiate((wb, io, imports) => ({
      main() {
        return imports.wb_snd.load_sound(4096, io.put('assets/none.wav'), 3);
      },
      resume() {
        wb.res_i32();
        return 0;
      },
    })),
  });
  const session = R.createRunnerSession(env);
  await session.handle(runMsg('a2'));
  assert.equal(env.posted.at(-1).type, 'wb:asset-request');
  session.handle({ type: 'wb:asset', runId: 'a2', reqId: 1, ok: false, bytes: null, error: 'not_found' });
  assert.deepEqual(env.posted.at(-1), { type: 'wb:exit', runId: 'a2', status: 'error', exitCode: 0, error: { number: 53, message: 'File not found', line: 4, col: 1, file: 't.bas' }, detail: '' });
});

check('a sound call with a suspended audio context posts wb:audio-blocked once per run', async () => {
  const env = fakeEnv();
  env.audioDevice = fakeDevice({ blocked: () => true });
  env.instantiate = fakeInstantiate((wb, io, imports) => ({
    main() {
      imports.wb_snd.beep();
      return wb.sleep(10);
    },
    resume() {
      assert.equal(imports.wb_snd.tone(440, 100, 0), 0);
      return 0;
    },
  }));
  const session = R.createRunnerSession(env);
  await session.handle(runMsg('s1'));
  assert.deepEqual(types(env), ['wb:started', 'wb:audio-blocked']);
  assert.equal(env.posted[1].runId, 's1');
  env.waits[0].fn();
  assert.deepEqual(types(env), ['wb:started', 'wb:audio-blocked', 'wb:exit']);
});

check('browser runtime files and this script stay below the line budget', () => {
```

- [ ] **Step 3: Run the runner unit checks, expect the four new ones to fail**

```bash
node scripts/wasbas/test-runner-unit.mjs
```

Expected:
- Exit 1.
- Four `FAIL` lines, one per new check. The runner still instantiates with `{ wb: host.wb }`, so `imports.wb_gfx` / `imports.wb_snd` are undefined, the run ends as a trap, and the first `deepEqual` of each check reports the difference.
- Final line: `wasbas runner unit: 4 of 26 checks failed`.

- [ ] **Step 4: Extend `runner.js`**

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
// WasBas runner (P2 Part 0 §6.2, §6.3, §7.3). Browser-only classic script of the runner iframe
// (/api/desktop/wasbas/runner, opaque origin), loaded after core.js, console.js and screen-view.js.
```
New:
```js
// WasBas runner (P2 Part 0 §6.2, §6.3, §7.3; P3 Part 0 §6.1, §7.10). Browser-only classic script of the runner
// iframe (/api/desktop/wasbas/runner, opaque origin), loaded after core.js, console.js, gfx2d.js, input.js,
// audio.js and screen-view.js.
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
// scripts/wasbas/test-runner-unit.mjs drives a session in Node; boot() wires env to the page.
(function () {
```
New:
```js
// scripts/wasbas/test-runner-unit.mjs drives a session in Node; boot() wires env to the page.
// P3: Flip waits for an animation frame (and SetFPS), advances the frame and presents the back buffer; LoadImage
// and LoadSound ask the IDE for the asset (wb:asset-request / wb:asset, 30 s timeout) and decode it; key, pointer
// and wheel events feed host.input; a suspended audio context is reported once per run with wb:audio-blocked.
(function () {
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
  const FUEL_MAX = 1000000000;
  const PROFILES = ['debug', 'ide', 'release'];
```
New:
```js
  const FUEL_MAX = 1000000000;
  const PROFILES = ['debug', 'ide', 'release'];
  const ASSET_TIMEOUT_MS = 30000;
  const ASSET_REQ_MAX = 2147483647;
  const ASSET_MAX_BYTES = 16 * 1024 * 1024;
  const ASSET_ERRORS = ['not_found', 'too_large', 'bad_path', 'no_project', 'network'];
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
  // checkRunnerMessage returns a cleaned copy of an IDE message (wb:run, wb:stop, wb:focus; Part 0 §6.2) or
  // null. wb:run needs a non-empty ArrayBuffer; profile, fuel and debugMap fall back to safe defaults.
  function checkRunnerMessage(msg) {
    if (!isPlainObject(msg) || typeof msg.type !== 'string') return null;
    if (typeof msg.runId !== 'string' || msg.runId.length === 0 || msg.runId.length > RUN_ID_MAX) return null;
    if (msg.type === 'wb:stop' || msg.type === 'wb:focus') return { type: msg.type, runId: msg.runId };
    if (msg.type !== 'wb:run') return null;
```
New:
```js
  // checkAssetMessage rebuilds a wb:asset reply (P3 Part 0 §6.1) with exactly its fields, or returns null:
  // reqId 1…2147483647, ok a boolean, bytes an ArrayBuffer of at most 16 MiB or null, error null or a known code.
  function checkAssetMessage(msg) {
    if (!Number.isInteger(msg.reqId) || msg.reqId < 1 || msg.reqId > ASSET_REQ_MAX || typeof msg.ok !== 'boolean') return null;
    if (msg.bytes !== null && !(isArrayBuffer(msg.bytes) && msg.bytes.byteLength <= ASSET_MAX_BYTES)) return null;
    if (msg.error !== null && ASSET_ERRORS.indexOf(msg.error) < 0) return null;
    return { type: 'wb:asset', runId: msg.runId, reqId: msg.reqId, ok: msg.ok, bytes: msg.bytes, error: msg.error };
  }

  // checkRunnerMessage returns a cleaned copy of an IDE message (wb:run, wb:stop, wb:focus; Part 0 §6.2;
  // wb:asset, P3 Part 0 §6.1) or null. wb:run needs a non-empty ArrayBuffer; profile, fuel and debugMap fall
  // back to safe defaults.
  function checkRunnerMessage(msg) {
    if (!isPlainObject(msg) || typeof msg.type !== 'string') return null;
    if (typeof msg.runId !== 'string' || msg.runId.length === 0 || msg.runId.length > RUN_ID_MAX) return null;
    if (msg.type === 'wb:stop' || msg.type === 'wb:focus') return { type: msg.type, runId: msg.runId };
    if (msg.type === 'wb:asset') return checkAssetMessage(msg);
    if (msg.type !== 'wb:run') return null;
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
  function defaultInstantiate(bytes, imports) {
```
New:
```js
  // canvasPoint maps client coordinates to screen pixels. The canvas fills its box with object-fit: contain, so
  // the picture is the largest w × h rectangle centred in rect.
  function canvasPoint(rect, w, h, clientX, clientY) {
    if (!rect || !(rect.width > 0) || !(rect.height > 0) || !(w > 0) || !(h > 0)) return { x: 0, y: 0 };
    const scale = Math.min(rect.width / w, rect.height / h);
    const left = rect.left + (rect.width - w * scale) / 2;
    const top = rect.top + (rect.height - h * scale) / 2;
    return { x: (clientX - left) / scale, y: (clientY - top) / scale };
  }

  function defaultInstantiate(bytes, imports) {
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
  // createRunnerSession(env) → {ready(), handle(msg) → Promise|undefined, keydown(event) → boolean}.
  // env: post(msg); view {render(screen, inputState)}; now() in ms; localSeconds(); tick(fn), frame(fn) and
  // wait(ms, fn), each returning a cancel function; focus(); instantiate(bytes, imports) → Promise of an
  // object with exports (optional; WebAssembly by default). keydown returns true when the key was used and
  // its default action must be prevented.
```
New:
```js
  // createRunnerSession(env) → {ready(), handle(msg) → Promise|undefined, keydown(event) → boolean, keyup(event),
  // blur(), pointer(kind, event, rect), wheel(event)}.
  // env: post(msg); view {render(screen, inputState)}; now() in ms; localSeconds(); tick(fn), frame(fn) and
  // wait(ms, fn), each returning a cancel function; focus(); instantiate(bytes, imports) → Promise of an
  // object with exports (optional; WebAssembly by default). keydown returns true when the key was used and
  // its default action must be prevented. P3 adds optional env fields: gfxDevice (R.createCanvasDevice),
  // audioDevice (R.createAudioDevice), gamepads() and showCanvas(visible). pointer's kind is 'down', 'move',
  // 'up' or 'cancel'; rect is the canvas's client rect.
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    function renderNow(r) {
      cancelFrame();
      if (!env.view || !r.host.console) return;
```
New:
```js
    // showGraphics shows the canvas once the program has opened the graphics screen (P3-4) and, until the first
    // Flip, presents the back buffer (P3-5). While a Flip waits it does not present: that Flip presents itself.
    function showGraphics(r) {
      const g = r.host.gfx;
      if (!g || !g.open) return;
      if (!r.canvasShown) {
        r.canvasShown = true;
        if (env.showCanvas) env.showCanvas(true);
      }
      if (!r.flipped && !r.flipping && env.gfxDevice) env.gfxDevice.present();
    }

    function renderNow(r) {
      cancelFrame();
      showGraphics(r);
      if (!env.view || !r.host.console) return;
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    function finish(r, info) {
      if (r.ended) return;
      r.ended = true;
      cancelPending(r);
      r.input = null;
      renderNow(r);
      flushStdout(r);
      post({ type: 'wb:exit', runId: r.id, status: info.status, exitCode: info.exitCode | 0, error: info.error || null, detail: info.detail || '' });
    }
```
New:
```js
    // checkAudio posts wb:audio-blocked once per run when the program used sound and the audio context is still
    // suspended (P3-18).
    function checkAudio(r) {
      if (r.audioPosted || !r.host.snd || !r.host.snd.used || !env.audioDevice || !env.audioDevice.blocked()) return;
      r.audioPosted = true;
      post({ type: 'wb:audio-blocked', runId: r.id });
    }

    // finish ends a run with wb:exit. Any end except done also silences the run's sounds and queued tones.
    function finish(r, info) {
      if (r.ended) return;
      r.ended = true;
      cancelPending(r);
      r.input = null;
      renderNow(r);
      flushStdout(r);
      checkAudio(r);
      if (info.status !== 'done' && env.audioDevice) env.audioDevice.reset();
      post({ type: 'wb:exit', runId: r.id, status: info.status, exitCode: info.exitCode | 0, error: info.error || null, detail: info.detail || '' });
    }
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    function suspend(r) {
      const request = r.host.pending || { kind: 'slice' };
      requestFrame();
      if (env.now() - r.lastFlush >= STDOUT_FLUSH_MS) flushStdout(r);
      if (request.kind === 'sleep' && request.ms >= 0) {
```
New:
```js
    function suspend(r) {
      const request = r.host.pending || { kind: 'slice' };
      requestFrame();
      if (env.now() - r.lastFlush >= STDOUT_FLUSH_MS) flushStdout(r);
      checkAudio(r);
      if (request.kind === 'flip' || request.kind === 'asset') {
        // The runner performs these itself (P3 Part 0 §7.10), so host.perform() in resume finds nothing to do.
        r.host.pending = null;
        if (request.kind === 'flip') waitFlip(r);
        else requestAsset(r, request);
      } else if (request.kind === 'sleep' && request.ms >= 0) {
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    async function start(msg) {
      drop(run);
      cancelFrame();
      keys = '';
      const now = env.now();
      const r = { id: msg.runId, host: null, debugMap: msg.debugMap, state: 'running', ended: false, cancel: null, waitingKey: false, input: null, lastYield: now, lastFlush: now };
      const host = R.createHost({
        fuel: msg.fuel,
        sliceSuspends: function () {
          return env.now() - r.lastYield >= SLICE_MS;
        },
      });
```
New:
```js
    // waitFlip waits for the next animation frame and, with SetFPS n > 0, until 1000/n − 1 ms have passed since
    // the last present (P3 Part 0 §7.10).
    function waitFlip(r) {
      r.flipping = true;
      r.cancel = env.frame(function () {
        r.cancel = null;
        const now = env.now();
        const fps = r.host.gfx ? r.host.gfx.fps : 0;
        if (fps > 0 && r.lastPresent !== null && now - r.lastPresent < 1000 / fps - 1) {
          waitFlip(r);
          return;
        }
        flipNow(r, now);
      });
    }

    // flipNow completes a Flip: the frame advance of P3 §7.5, one present, then the program continues.
    function flipNow(r, now) {
      r.flipping = false;
      try {
        r.host.performers.flip(now);
      } catch (err) {
        finish(r, runnerExitInfo(err, r.debugMap));
        return;
      }
      r.flipped = true;
      r.lastPresent = now;
      showGraphics(r);
      if (env.gfxDevice) env.gfxDevice.present();
      resume(r);
    }

    // requestAsset asks the IDE for an asset (wb:asset-request). The matching wb:asset reply, the 30 s timeout or
    // Stop ends the wait; a wait of SLEEP_STATUS_MS or more shows the state loading.
    function requestAsset(r, request) {
      const reqId = r.assetSeq >= ASSET_REQ_MAX ? 1 : r.assetSeq + 1;
      r.assetSeq = reqId;
      r.asset = { reqId: reqId, request: request };
      const status = env.wait(SLEEP_STATUS_MS, function () {
        if (r.asset && r.asset.reqId === reqId) setState(r, 'loading');
      });
      const timeout = env.wait(ASSET_TIMEOUT_MS, function () {
        assetReply(r, reqId, null);
      });
      r.cancel = function () {
        status();
        timeout();
      };
      post({ type: 'wb:asset-request', runId: r.id, reqId: reqId, path: request.path });
    }

    function decodeAsset(type, bytes) {
      return new Promise(function (resolve) {
        if (type === 'image') {
          if (!env.gfxDevice) throw new Error('no canvas device');
          resolve(env.gfxDevice.decodeImage(bytes));
        } else {
          resolve(env.audioDevice ? env.audioDevice.decodeSound(bytes) : null);
        }
      });
    }

    // assetReply ends the wait for reqId with a wb:asset reply, or with null after the timeout. It decodes the
    // bytes and resumes with the new handle in host.result.i32, or with error 53 (7 for too many images) in
    // host.result.error, which the res_i32 fetch raises (P3 §7.7).
    function assetReply(r, reqId, msg) {
      if (run !== r || r.ended || !r.asset || r.asset.reqId !== reqId) return;
      const request = r.asset.request;
      r.asset = null;
      cancelPending(r);
      const host = r.host;
      const fail = function (number) {
        host.result.error = { number: number, stmt: request.stmt };
        resume(r);
      };
      if (!msg || !msg.ok || !msg.bytes) {
        fail(53);
        return;
      }
      decodeAsset(request.type, msg.bytes).then(function (decoded) {
        if (run !== r || r.ended) return;
        try {
          host.result.i32 = request.type === 'image' ? host.gfx.addImage(decoded.width, decoded.height, decoded.data, request.stmt) : host.snd.addSound(decoded);
        } catch (err) {
          fail(err instanceof R.WasBasRuntimeError ? err.number : 53);
          return;
        }
        resume(r);
      }, function () {
        if (run === r && !r.ended) fail(53);
      });
    }

    async function start(msg) {
      drop(run);
      cancelFrame();
      keys = '';
      const now = env.now();
      const r = {
        id: msg.runId, host: null, debugMap: msg.debugMap, state: 'running', ended: false, cancel: null, waitingKey: false, input: null, lastYield: now, lastFlush: now,
        flipping: false, flipped: false, lastPresent: null, canvasShown: false, asset: null, assetSeq: 0, audioPosted: false,
      };
      if (env.showCanvas) env.showCanvas(false);
      if (env.audioDevice) env.audioDevice.reset();
      const host = R.createHost({
        fuel: msg.fuel,
        sliceSuspends: function () {
          return env.now() - r.lastYield >= SLICE_MS;
        },
        recordCommands: false,
        gfxDevice: env.gfxDevice || null,
        audioDevice: env.audioDevice || null,
        gamepads: env.gamepads || null,
      });
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
        instance = await instantiate(msg.wasm, { wb: host.wb });
```
New:
```js
        instance = await instantiate(msg.wasm, host.imports);
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      if (msg.type === 'wb:run') return start(msg);
```
New:
```js
      if (msg.type === 'wb:run') return start(msg);
      if (msg.type === 'wb:asset') {
        const r = run;
        if (r && r.id === msg.runId) assetReply(r, msg.reqId, msg);
        return undefined;
      }
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      const r = run;
      if (!r || r.ended) return false;
      if (r.input) {
        const result = R.lineEditKey(r.input, event, INPUT_MAX);
```
New:
```js
      const r = run;
      if (!r || r.ended) return false;
      gesture();
      if (r.host.input && typeof event.code === 'string') r.host.input.keyDown(event.code);
      if (r.input) {
        const result = R.lineEditKey(r.input, event, INPUT_MAX);
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    function ready() {
      post({ type: 'wb:ready' });
    }

    return { ready: ready, handle: handle, keydown: keydown };
```
New:
```js
    // gesture resumes a suspended audio context on a key or pointer press inside the runner (P3-18).
    function gesture() {
      if (env.audioDevice) env.audioDevice.resume();
    }

    function liveInput() {
      const r = run;
      return r && !r.ended && r.host.input ? r : null;
    }

    function keyup(event) {
      const r = liveInput();
      if (r && event && typeof event.code === 'string') r.host.input.keyUp(event.code);
    }

    function blur() {
      const r = liveInput();
      if (r) r.host.input.allUp();
    }

    // pointer feeds a pointer event on the canvas to host.input in screen pixels.
    function pointer(kind, event, rect) {
      const r = liveInput();
      if (!r || !event) return;
      if (kind === 'down') gesture();
      const g = r.host.gfx;
      const p = canvasPoint(rect, g ? g.width : 0, g ? g.height : 0, Number(event.clientX) || 0, Number(event.clientY) || 0);
      r.host.input.pointer(kind, event.pointerId | 0, event.isPrimary === true, String(event.pointerType || 'mouse'), p.x, p.y, event.button | 0);
    }

    function wheel(event) {
      const r = liveInput();
      if (r && event) r.host.input.wheel(Number(event.deltaY) || 0);
    }

    function ready() {
      post({ type: 'wb:ready' });
    }

    return { ready: ready, handle: handle, keydown: keydown, keyup: keyup, blur: blur, pointer: pointer, wheel: wheel };
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    const focusScreen = function () {
      element.focus({ preventScroll: true });
    };
    const session = createRunnerSession({
```
New:
```js
    const canvas = document.createElement('canvas');
    canvas.className = 'wb-canvas';
    canvas.hidden = true;
    canvas.tabIndex = 0;
    element.after(canvas);
    const focusScreen = function () {
      (canvas.hidden ? element : canvas).focus({ preventScroll: true });
    };
    const session = createRunnerSession({
      gfxDevice: R.createCanvasDevice(canvas),
      audioDevice: R.createAudioDevice(),
      gamepads: () => (navigator.getGamepads ? navigator.getGamepads() : []),
      showCanvas: function (visible) {
        const focused = document.activeElement === canvas || document.activeElement === element;
        canvas.hidden = !visible;
        element.hidden = visible;
        if (focused) focusScreen();
      },
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    document.addEventListener('keydown', function (event) {
      if (session.keydown(event)) event.preventDefault();
    });
    element.addEventListener('pointerdown', focusScreen);
    session.ready();
```
New:
```js
    document.addEventListener('keydown', function (event) {
      if (session.keydown(event)) event.preventDefault();
    });
    document.addEventListener('keyup', function (event) {
      session.keyup(event);
    });
    window.addEventListener('blur', function () {
      session.blur();
    });
    element.addEventListener('pointerdown', focusScreen);
    const onPointer = function (kind) {
      return function (event) {
        if (kind === 'down') {
          focusScreen();
          try {
            canvas.setPointerCapture(event.pointerId);
          } catch (err) {
            // The pointer is already gone.
          }
        }
        session.pointer(kind, event, canvas.getBoundingClientRect());
        event.preventDefault();
      };
    };
    canvas.addEventListener('pointerdown', onPointer('down'));
    canvas.addEventListener('pointermove', onPointer('move'));
    canvas.addEventListener('pointerup', onPointer('up'));
    canvas.addEventListener('pointercancel', onPointer('cancel'));
    canvas.addEventListener('wheel', function (event) {
      session.wheel(event);
      event.preventDefault();
    }, { passive: false });
    canvas.addEventListener('contextmenu', function (event) {
      event.preventDefault();
    });
    session.ready();
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
  R.checkRunnerMessage = checkRunnerMessage;
```
New:
```js
  R.checkRunnerMessage = checkRunnerMessage;
  R.canvasPoint = canvasPoint;
```

- [ ] **Step 5: Add the canvas rules to the runner stylesheet**

Edit: `ui/css/wasbas-runner.css`
Old:
```css
    outline: none;
    cursor: default;
}

.wb-grid,
.wb-probe {
```
New:
```css
    outline: none;
    cursor: default;
}

/* P3 graphics screen (P3 Part 0 §7.10): the canvas has the screen size in pixels and is scaled to fit the
   viewport with its aspect ratio kept (object-fit: contain), pixelated. While it shows, the text grid is hidden;
   the [hidden] rules beat the display values of both classes. */
.wb-canvas {
    position: fixed;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    image-rendering: pixelated;
    background: var(--wb-c0);
    outline: none;
    cursor: default;
    touch-action: none;
}

.wb-screen[hidden],
.wb-canvas[hidden] {
    display: none;
}

.wb-grid,
.wb-probe {
```

- [ ] **Step 6: List the browser-only runtime files in the harness line budget**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  path.join(ROOT, 'scripts', 'wasbas', 'feature-probe.mjs'),
];
```
New:
```js
  path.join(ROOT, 'scripts', 'wasbas', 'feature-probe.mjs'),
  path.join(RUNTIME_DIR, 'screen-view.js'),
  path.join(RUNTIME_DIR, 'runner.js'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-runner-unit.mjs'),
];
```

- [ ] **Step 7: Run both unit scripts**

```bash
node scripts/wasbas/test-runner-unit.mjs
node scripts/wasbas/test-runtime-unit.mjs
```

Expected:
- `wasbas runner unit: 26 checks OK` (this includes the line budget of `screen-view.js`, `runner.js` and the script itself)
- `wasbas runtime unit: 43 checks OK`

- [ ] **Step 8: Run the Node harness**

```bash
npm run test:wasbas
```

Expected:
- Exit 0.
- The output contains:
  - `wasbas runtime unit: 43 checks OK`;
  - `wasbas runner unit: 26 checks OK`;
  - the number line;
  - `wasbas: <cases> cases, <runs> runs, <demos> demos OK` with unchanged counts.
- No line-budget failure.
- A failure that names no Part C file is foreign: report it.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): runner canvas, Flip, asset requests, input events and audio hint" -- ui/js/wasbas/runtime/runner.js ui/css/wasbas-runner.css scripts/wasbas/test-runner-unit.mjs scripts/test-wasbas.mjs
```

Expected:
- `detect-changes` lists only symbols in the four files. CSS has no symbols. Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 4 files changed.

### Task C6: Go/JS sync test and documentation

**Files:**
- Create: `internal/wasbas/host/js_sync_test.go`
- Modify: `documentation/wasbas.md`

This task edits no existing function: it adds one test file and one documentation subsection, so there is no impact step. It needs A1 (`Import.Stmt` and the P3 rows) and A2 (`host.Keys`) on the branch. Before Step 2, check that `git grep -n "Stmt     bool" -- internal/wasbas/host/registry.go` and `git grep -n "var Keys" -- internal/wasbas/host/keys.go` each print one line. If not, stop and report that A1 or A2 is missing.

- [ ] **Step 1: Write the sync test**

File: `internal/wasbas/host/js_sync_test.go`
```go
package host

import (
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// The JS runtime declares every P3 import with one line def('<name>', '<sig>', … and holds the key table as one
// row per line ['<NAME>', <code>, '<JSCode>'], (Part 0 sections 4.5 and 7.9). These tests keep both equal to
// Registry and Keys, so the Go and JS engines cannot drift apart.
var (
	jsDefLine = regexp.MustCompile(`(?m)^[ \t]*def\('([a-z0-9_]+)', '([a-z]*)'`)
	jsKeyRow  = regexp.MustCompile(`^  \['([A-Z0-9]+)', ([0-9]+), '([A-Za-z0-9]+)'\],$`)
)

// jsImportFiles names the runtime file of each P3 import module.
var jsImportFiles = []struct{ module, file string }{
	{"wb_gfx", "gfx2d.js"},
	{"wb_in", "input.js"},
	{"wb_snd", "audio.js"},
}

func readRuntimeJS(t *testing.T, name string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "..", "..", "ui", "js", "wasbas", "runtime", name))
	if err != nil {
		t.Fatalf("read ui/js/wasbas/runtime/%s: %v", name, err)
	}
	return strings.ReplaceAll(string(data), "\r\n", "\n")
}

// jsSig is the JS signature of a registry row (Part 0 section 7.9): i, d or s per parameter, and t for the last
// one when the row has Stmt.
func jsSig(imp Import) string {
	sig := make([]byte, 0, len(imp.Params))
	for _, p := range imp.Params {
		switch p {
		case VI32:
			sig = append(sig, 'i')
		case VF64:
			sig = append(sig, 'd')
		case VStr:
			sig = append(sig, 's')
		default:
			sig = append(sig, '?')
		}
	}
	if imp.Stmt && len(sig) > 0 {
		sig[len(sig)-1] = 't'
	}
	return string(sig)
}

func TestJSSyncImports(t *testing.T) {
	total := 0
	for _, m := range jsImportFiles {
		js := map[string]string{}
		for _, match := range jsDefLine.FindAllStringSubmatch(readRuntimeJS(t, m.file), -1) {
			if _, dup := js[match[1]]; dup {
				t.Errorf("%s: %s.%s is declared twice", m.file, m.module, match[1])
			}
			js[match[1]] = match[2]
		}
		rows := map[string]string{}
		for _, imp := range Registry {
			if imp.Module != m.module {
				continue
			}
			rows[imp.Name] = jsSig(imp)
			if imp.JSFile != m.file {
				t.Errorf("registry row %s.%s: JSFile %q, want %q", imp.Module, imp.Name, imp.JSFile, m.file)
			}
		}
		if len(rows) == 0 {
			t.Errorf("the registry has no %s rows", m.module)
		}
		total += len(rows)
		for _, name := range slices.Sorted(maps.Keys(rows)) {
			got, ok := js[name]
			switch {
			case !ok:
				t.Errorf("%s: missing def('%s', '%s', …) for registry row %s.%s", m.file, name, rows[name], m.module, name)
			case got != rows[name]:
				t.Errorf("%s: def('%s', '%s', …) but registry row %s.%s has signature '%s'", m.file, name, got, m.module, name, rows[name])
			}
		}
		for _, name := range slices.Sorted(maps.Keys(js)) {
			if _, ok := rows[name]; !ok {
				t.Errorf("%s: def('%s', '%s', …) has no registry row %s.%s", m.file, name, js[name], m.module, name)
			}
		}
	}
	t.Logf("%d P3 imports compared", total)
}

func TestJSSyncKeys(t *testing.T) {
	src := readRuntimeJS(t, "input.js")
	const head = "const KEYS = [\n"
	start := strings.Index(src, head)
	if start < 0 {
		t.Fatalf("input.js: no line %q", strings.TrimSpace(head))
	}
	body := src[start+len(head):]
	end := strings.Index(body, "\n  ];")
	if end < 0 {
		t.Fatal(`input.js: the KEYS table has no closing line "  ];"`)
	}
	lines := strings.Split(body[:end], "\n")
	if len(lines) != len(Keys) {
		t.Errorf("input.js KEYS has %d rows, host.Keys has %d", len(lines), len(Keys))
	}
	for i, line := range lines {
		m := jsKeyRow.FindStringSubmatch(line)
		switch {
		case m == nil:
			t.Errorf("input.js KEYS row %d is not of the form \"  ['NAME', code, 'JSCode'],\": %q", i+1, line)
		case i >= len(Keys):
			t.Errorf("input.js KEYS row %d %s is extra: host.Keys has %d rows", i+1, strings.TrimSpace(line), len(Keys))
		default:
			code, _ := strconv.Atoi(m[2])
			if want := Keys[i]; m[1] != want.Name || code != want.Code || m[3] != want.JSCode {
				t.Errorf("input.js KEYS row %d is [%s %d %s], host.Keys row %d is [%s %d %s]", i+1, m[1], code, m[3], i+1, want.Name, want.Code, want.JSCode)
			}
		}
	}
	for i := len(lines); i < len(Keys); i++ {
		t.Errorf("input.js KEYS lacks row %d: [%s %d %s]", i+1, Keys[i].Name, Keys[i].Code, Keys[i].JSCode)
	}
}
```

- [ ] **Step 2: Run the sync test**

```bash
go test ./internal/wasbas/host/ -run JSSync -count=1 -v
```

Expected:
- `--- PASS: TestJSSyncImports` with the log line `51 P3 imports compared` (or the row count Part A actually registered; see change request 1), then `--- PASS: TestJSSyncKeys`, then `ok  	aurago/internal/wasbas/host`.
- The test passes at once because C2–C4 were written from the same Part 0 tables. It can only fail on a real mismatch, and then it names it. Examples:
  - `gfx2d.js: def('draw_sprite', 'iddddd', …) but registry row wb_gfx.draw_sprite has signature 'iddddi'`
  - `input.js KEYS row 56 is [SPACE 58 Space], host.Keys row 56 is [SPACE 57 Space]`
- On a FAIL, compare both sides with Part 0 sections 4.1 and 4.5:
  - if the JS side is wrong, fix it in the Part C file and re-run C2–C4's unit checks;
  - if the registry or `host.Keys` differs from Part 0, stop and report it to the coordinator. That is Part A's file.
- A compile error that names a helper already declared in package `host` (`readRuntimeJS`, `jsSig`, `jsDefLine`, `jsKeyRow`, `jsImportFiles`) means Part A used the same name. Rename the helper in this file by adding the prefix `sync` (for example `syncJSSig`), then re-run.

- [ ] **Step 3: Format and vet the package**

```bash
gofmt -l internal/wasbas/host/
go vet ./internal/wasbas/host/
```

Expected: both print nothing and exit 0.

- [ ] **Step 4: Document the P3 runtime**

Edit: `documentation/wasbas.md`
Old:
```markdown
- CI runs the harness in the `go-security` job of `.github/workflows/security-gates.yml` on Node 22.

### Number formatting
```
New:
```markdown
- CI runs the harness in the `go-security` job of `.github/workflows/security-gates.yml` on Node 22.

### Graphics, input and sound (P3)

- **Runtime modules.** `gfx2d.js` (import module `wb_gfx`), `input.js` (`wb_in`) and `audio.js` (`wb_snd`) are classic scripts like `core.js`, loaded after `console.js`.
  - Each keeps the state and the checks of the P3 contract, the same rules as Go `internal/wasbas/host`: screen, images and the frame clock; keys, mouse, gamepads and touch; sound handles.
  - They touch no DOM at load time, so `node-host.mjs` loads them with `vm`.
  - `createHost` returns the import object `host.imports` = `{wb, wb_gfx, wb_in, wb_snd}`. `R.defineImport` installs each import. Without the command log and without a String parameter, the import is the plain function, so a call allocates nothing.
- **Devices.** Drawing, sound and gamepads go through optional devices passed to `createHost`. Node passes none, so its runs are headless: state, validation and the command log, no pixels.
  - `R.createCanvasDevice(canvas)` draws with Canvas2D into an off-screen back buffer. `Flip` waits for the next animation frame (and for `SetFPS`), advances the frame and presents the back buffer. Before the first `Flip`, every render tick presents it. Images are canvases filled from binary-alpha pixels (alpha ≥ 128 is opaque).
  - `R.createAudioDevice()` plays up to 32 sound effect voices and the queued tones of `Sound` and `Beep` with Web Audio. A context that is still suspended 250 ms after it was created is reported once per run (`wb:audio-blocked`). The next key or pointer press in the runner resumes it.
  - The runner passes `navigator.getGamepads` as the gamepad source and feeds key, pointer and wheel events to `host.input`.
- **Suspends.** `Flip`, `LoadImage` and `LoadSound` suspend through the P1 protocol. The loads fetch their handle with `res_i32`, which throws a stored load error. Node performs them at once: every asset load fails with error 53, and its path joins `assetsMissing`.
- **Asset protocol.** An asset path starts with `assets/` (`R.validAssetPath`; anything else is error 52).
  1. The runner posts `wb:asset-request {runId, reqId, path}` to the IDE and shows the state `loading` after 200 ms.
  2. The IDE reads the file below the project folder through `GET /api/wasbas/asset`. It answers `wb:asset {runId, reqId, ok, bytes, error}` with the bytes in the transfer list.
  3. The runner decodes images with `createImageBitmap` and sounds with `decodeAudioData`. A failed reply, a failed decode or 30 s without a reply is error 53. Stop cancels the wait.
- **Command log.** With `recordCommands` on (Node and the interpreter; the browser records nothing):
  - every `wb_gfx`, `wb_in` and `wb_snd` call is counted by its full name;
  - the last 64 `wb_gfx`/`wb_snd` calls are kept with their BASIC-visible arguments: non-finite numbers as `"NaN"`, `"Infinity"` or `"-Infinity"`, Strings cut to 64 code units, no statement id.
  - `runModule` returns the log as `commands`, together with `frames` and `assetsMissing`. `maxFrames` stops a run with `frame_limit`; `keyEvents` is the headless key script.
- **Sync test.** `internal/wasbas/host/js_sync_test.go` checks that every P3 import signature in the three files, and the 80-row key table of `input.js`, equal the Go registry and `host.Keys`.

Sprite Swarm with 5,000 sprites in desktop Chrome: not yet measured.

### Number formatting
```

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): keep the JS import signatures and key table in sync with the registry; document the P3 runtime" -- internal/wasbas/host/js_sync_test.go documentation/wasbas.md
```

Expected:
- `detect-changes` lists only the new test symbols and the documentation file. Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 2 files changed.

---

## Change requests to Part 0

1. **The import table has 51 rows, not 52.**
   - **Evidence.** Section 4.1 lists rows #27 to #77 (overview lines 182–232): 32 `wb_gfx` rows (#27–#58), 13 `wb_in` rows (#59–#71) and 6 `wb_snd` rows (#72–#77). That is 77 − 27 + 1 = 51 rows. Every builtin in section 4.2 binds to one of them.
   - **What contradicts it:**
     - "52 new host imports" (line 15);
     - "The 52 rows … registry indexes are 26…77" (line 173);
     - "`IdxSndBeep = 77`" (line 234);
     - A1 "row count 78" (line 817);
     - "signatures of all 52 rows" (line 829).
     With 51 rows the true values are indexes 26…76, `IdxSndBeep = 76` and a registry count of 77.
   - **Proposed fix:** correct those numbers to 51 / 76 / 77. A 52nd import, if one was intended, would need to be named.
   - **This plan:** it declares exactly the 51 table rows. `js_sync_test.go` compares the sets in both directions and hard-codes no count, so it stays valid whichever way the coordinator decides.

2. **A fetch for a non-`wb` module points at an import that does not exist.**
   - **Evidence.** `internal/wasbas/resume/rewrite.go:196` builds the fetch name as `h.Module+"."+h.Fetch`. For `wb_gfx.load_image` and `wb_snd.load_sound` (`Fetch: "res_i32"`) that gives `wb_gfx.res_i32` and `wb_snd.res_i32`. Neither exists, so `hostCall` (`rewrite.go:104-107`) returns "unknown host import". Every L2 build of a program that uses `LoadImage` or `LoadSound` would fail. `internal/wasbas/ir/print.go:132` prints the same wrong name.
   - **Ownership gap.** Neither file is owned by any part (section 3, line 148), and section 7.7 puts the JS fetch in `core.js` module `wb`.
   - **Proposed fix:** give `resume/rewrite.go` and `ir/print.go` to Part A and use `"wb."+h.Fetch`, because fetch imports always live in module `wb`. Part A's A1/A3 test (`LoadImage` compiles at L2) would then cover it. The alternative is a full name in `Fetch` (`"wb.res_i32"`), but that would also change the P1 row `res_str` and `host_test.go:32,61`.

3. **The argument of `performers.flip` is contradictory.**
   - **Evidence.** Section 7.9 (line 650) defines performers as `function(pending)`, but section 7.10 (line 690) calls `host.performers.flip(now)`.
   - **This plan:** the flip performer takes one argument. A number is the runner's present time (browser frame advance: real `dt`, no clock step, no key script). Anything else, namely the request object that `host.perform()` passes, means headless.
   - **Proposed fix:** make section 7.9 say this.

4. **"The asset performer for their type" does not fit `host.performers`, which is keyed by kind.**
   - **Evidence.** Section 7.9 (line 670) says this, but both loads use kind `'asset'`.
   - **This plan:** `core.js` registers `host.performers.asset`, which dispatches on `request.type` to `host.assetPerformers.image` (`gfx2d.js`) and `host.assetPerformers.sound` (`audio.js`). Both call `R.assetMissing` (error 53 plus `assetsMissing`). These are internal names. Clarification only.

5. **Error order and handle numbering for images need pinning for engine parity.**
   - **Evidence.** Section 7.2 (lines 538–545) does not order the checks when several fail.
   - **What JS does:**
     - `CreateImage`: the size check (5) runs before the live-image limit (7).
     - `LoadImage`: the path check (52) runs at the call. Missing, undecodable or oversized (53) is decided when the load completes. The live-image limit (7) is checked last, at completion.
     - A handle number is used only by a successful create or load.
   - **Why it matters.** Section 7.7 makes JS headless always answer 53. If Go checked 7 before the asset, a program at the 1024-image limit that loads a missing file would stop with 7 in Go and 53 in Node, and the logs would match while the stop differs.
   - **Proposed fix:** add this order to section 7.2 so Part A implements the same.

6. **A String argument cut inside a surrogate pair.**
   - **Evidence.** Section 7.8 (line 634) keeps "the first 64 UTF-16 units". Section 4.7 (line 428) converts Go strings "from their UTF-16 units".
   - **This plan:** JS applies `R.wellFormed` after cutting, so a lone surrogate (cut or original) is logged as U+FFFD. That is what Go's `unicode/utf16.Decode` produces.
   - **Proposed fix:** state in section 7.8 that a lone surrogate is logged as U+FFFD and that Go converts with `utf16.Decode`. Otherwise a long `DrawText` string with an emoji at unit 64 could make the two logs differ.

7. **Detecting `wb:audio-blocked` cannot rely on a fresh context's state.**
   - **Evidence.** Section 7.10 (line 699) and P3-18 (lines 92–95) say "when a sound or tone call finds the context suspended". A newly created `AudioContext` reports `state === 'suspended'` until it actually starts: the Web Audio spec switches the state to "running" in a queued task. Taken literally, the first sound call would post the hint even when autoplay is allowed.
   - **This plan:** a sound call (`PlaySound`, `Sound`, `Beep`) creates or resumes the context and marks the run as using sound (`host.snd.used`). The device's `blocked()` is true only while the context is still suspended 250 ms after it was created. The runner checks at every yield and before `wb:exit`, and posts once per run.
   - **Proposed fix:** amend section 7.10 to match.

8. **`BUDGET_FILES` already covers the new runtime files.**
   - **Evidence.** `scripts/test-wasbas.mjs:20` spreads `RUNTIME_FILES` into `BUDGET_FILES`, so `gfx2d.js`, `input.js` and `audio.js` are checked as soon as they join `RUNTIME_FILES`. Part 0 lines 150 and 871 still give C5 a `BUDGET_FILES` edit.
   - **This plan:** C5's edit adds the files the harness list lacked: `screen-view.js`, `runner.js` and `test-runner-unit.mjs`. Clarification only.

9. **Details Part 0 leaves open, decided here** (no Go impact unless noted):
   - **Mouse clamp** (line 602): the mouse and touch coordinates are `floor`ed and clamped to 0…width−1 and 0…height−1.
   - **Key script validation** (line 613): besides an unknown key name, Node also throws on a non-integer or negative `frame` or `hold`. Part G validates the same bounds at the tool.
   - **KEYS indentation** (line 366): rows keep exactly two leading spaces inside the IIFE, as are the closing `  ];`, so the sync regex is the literal row form.
   - **Empty `ok` reply:** a `wb:asset` reply with `ok: true` but `bytes: null` counts as a failed load (53).
   - **Sound after a run:** the audio device is reset (all voices and queued tones stop) at the start of every run and when a run ends with any status except `done`. After `done`, queued tones play out.
   - **Opening calls:** `screen`, `draw_image` and `draw_sprite` open the graphics screen even when they then return error 5, because section 7.1 says "after the first call".

10. **Test scope beyond section 11, stated openly** (P3-1):
    - C3's frame-limit check also runs one hand-assembled module through `runModule`. It is the only test of `node-host.mjs`'s `frame_limit` mapping, `host.imports` instantiation and the `frames`/`commands` result before Part E. It also checks that the key script runs after a `Flip`.
    - C4's check also covers the headless `LoadSound` path (pending request, 53, `assetsMissing`, 52). No other test reaches the JS headless asset performer: the demos load no assets, and Part G runs the Go engine.
    - C5's asset check also asserts the `loading` status.
    - **Coordinator decision (2026-12-05):** the three additions above stay. The malformed-`wb:asset` assertion and the "key press resumes the audio context" assertion were dropped from C5 (P3-1).
