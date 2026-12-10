# WasBas P4c — Part G: Runner display

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The runner page shows the QB screen. The frames that `qb-screen.js` hands over appear on their own canvas at a 4:3 display aspect with pixelated scaling. `SCREEN 0` brings the text console back, and so does a pending `INPUT`, so the line editor stays usable. The runner calls the `wb_qb_flush` export at yields, at most once per animation frame, until the run's first completed Flip (a QB `WAIT &H3DA, 8` frame sync, CR-G4), and once at exit for every status except trap (P4b-25, P4b-26, Part 0 §8.5, Part F contract F.7).

**Architecture:**
- **Device.** `R.createQbDevice(canvas)` (in `screen-view.js`) draws each RGBA frame on a canvas whose bitmap has the size of the mode. The `.wb-qb` rule (in `wasbas-runner.css`) stretches that canvas to the largest centred 4:3 box in the viewport with `image-rendering: pixelated`. So 320×200, 640×200, 640×350 and 640×480 all show at 4:3.
- **Hand-off.** The session passes `env.qbDevice` to `R.createHost` as `qbDevice`, next to `gfxDevice` (F.7). `qb-screen.js` keeps `host.qbScreen` and calls `device.present(w, h, rgba)` on every present.
- **Flush.** `qbFlush(r)` calls `ex.wb_qb_flush` when it is a function. There are two call sites:
  - The `requestFrame` callback flushes before it renders, but only until the run's first completed Flip (`r.flipped`, CR-G4). After that the program presents its own frames with `WAIT &H3DA, 8`, so a half-drawn frame never shows. The session requests that callback at every yield, and it fires at most once per animation frame. While it runs, no wasm is on the stack.
  - `finish` flushes once, unless the status is `trap`.

  A flush that throws ends the run as `trap` with the detail `wb_qb_flush: …`. node-host (F1) and Go (CR-F11) do the same.
- **Flip.** `flipNow` presents the gfx2d device only when `r.host.gfx && r.host.gfx.open` (CR-G4), so a QB frame sync paints no empty gfx2d frame.
- **Visibility.** `renderNow` calls `showQb(r)`. The QB canvas is visible while `host.qbScreen.w > 0` and no Input is pending; `env.showQb(visible)` is called only when that changes. `start` hides it for a new run. `boot` makes the text grid, the P3 canvas and the QB canvas mutually exclusive; the QB canvas wins.
- **Unchanged:**
  - no Go file;
  - no runner page markup: F1 already loads `qb-screen.js`, and the CSP already names the stylesheet;
  - no IDE file and no new runtime file.

  `scripts/wasbas-manual/shot.html` and the existing runner checks pass neither `qbDevice` nor `showQb`, so they behave as before.

**Tech Stack:** vanilla classic-script browser JS and CSS. Node ≥ 22 runs `scripts/wasbas/test-runner-unit.mjs` with a fake env (fake clock, fake animation frames). Nothing is loaded from the network or from a font file. Git Bash.

**Files:**
- Modify `ui/js/wasbas/runtime/runner.js`: `qbFlush` and `showQb`, the flush in the frame callback and in `finish`, the guarded gfx2d present in `flipNow`, the `qbDevice` option, and the QB canvas and layout in `boot`.
- Modify `ui/js/wasbas/runtime/screen-view.js`: `R.createQbDevice(canvas)`.
- Modify `ui/css/wasbas-runner.css`: `.wb-qb` (the 4:3 pixelated box) and its `[hidden]` rule.
- Modify `scripts/wasbas/test-runner-unit.mjs`: one runner check.

G1 is the only task of this part. It runs in batch 12 (wave 3b), after F1–F4 (batches 8–11) and K2 (batch 11).

---

## Anchors K2 must keep

G1 runs after K2. Its Old blocks come from `runner.js` and `test-runner-unit.mjs` as they are on main before P4c. F, H and J do not edit these two files; K2 is the only other P4c writer of both.

**Rules for K2:**
- Keep each block below byte for byte and contiguous.
- K2 may add lines before or after a block, but not inside one.
- K2 must not change a line of a block and must not create a second copy of one.

### `ui/js/wasbas/runtime/runner.js`

**R1 — display.** G1 inserts `qbFlush` and `showQb` before this block and the line `      showQb(r);` after its last line.
```js
    function renderNow(r) {
      cancelFrame();
      showGraphics(r);
```

**R2 — the flush at yields** (the `requestFrame` callback). G1 inserts five lines between these two lines.
```js
        if (!r || r.ended) return;
        renderNow(r);
```

**R3 — the exit path.** This is G1's only edit of the exit path. G1 inserts two lines after `r.ended = true;`: they flush the QB screen and may turn `info` into a trap. K2's exit `wb:store` post goes anywhere after this block.
```js
    function finish(r, info) {
      if (r.ended) return;
      r.ended = true;
```

**R4 — `start` hides the QB canvas.** G1 inserts one line after this one.
```js
      if (env.showCanvas) env.showCanvas(false);
```

**R5 — the `createHost` options.** G1 inserts `        qbDevice: env.qbDevice || null,` after this line. K2 puts its `store` option on a line of its own.
```js
        gfxDevice: env.gfxDevice || null,
```

**R6 — `boot`.** G1 replaces this block.
```js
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

**R7 — `boot`.** G1 inserts one line after this one.
```js
    element.addEventListener('pointerdown', focusScreen);
```

**R8 — `flipNow` (CR-G4).** G1 replaces the first line with a comment line and the guarded present. K2's plan as written leaves these lines alone.
```js
      if (env.gfxDevice) env.gfxDevice.present();
      resume(r);
```

**Names K2 keeps.** G1's new code also relies on these names, with their current meaning:
- `run`, `r.host`, `r.input`, `r.ended`, `r.flipped` and `r.host.gfx`;
- `cancelFrame` and `showGraphics`;
- `finish(r, info)`, reading `info.status`, `info.exitCode`, `info.error` and `info.detail`;
- `errorText`, `DETAIL_MAX` and `env.frame`.

G1 sets `r.qbShown` on the run object and reads `r.flipped`, so K2 neither uses the first name nor changes the meaning of the second.

### `scripts/wasbas/test-runner-unit.mjs`

**T1.** G1 inserts its check after these lines.
```js
  assert.deepEqual(types(env), ['wb:started', 'wb:audio-blocked', 'wb:exit']);
});
```

**Helpers K2 keeps.** G1's check uses:
- the helpers `fakeEnv`, `fakeInstantiate`, `fakeDevice`, `runMsg(runId)`, `fireFrames`, `key` and `types`;
- the imports `readFileSync`, `path` and `REPO_ROOT`.

K2 keeps their names, signatures and behaviour; it may add optional parameters. The check finds `wb:exit` by its type, so it does not care whether K2 posts `wb:store` at exit.

## Part 0 change requests

- **CR-G1 (§3 row G).** G1 modifies both `ui/js/wasbas/runtime/screen-view.js` and `ui/css/wasbas-runner.css`, where the row says "`screen-view.js` or runner CSS".
  - Evidence: the device needs a canvas context. `screen-view.js` is the runner's view file, which the runner page loads before `runner.js` (`internal/server/wasbas_runner.go` `WasBasRunnerPage`). The 4:3 box is a stylesheet rule, next to the P3 canvas rule (`ui/css/wasbas-runner.css:50-70`).
  - No other P4c part edits either file.
- **CR-G2 (§8.5, P4b-26, F.7).** While an `INPUT` or `LINE INPUT` waits and the QB canvas is shown, the runner shows the text console with the line editor. The QB canvas comes back with the first render after Enter.
  - Evidence: the line editor draws only in the text grid (`screen-view.js:132-140` `inputOverlay`, `runner.js:327-329` `r.input`). The grid is hidden while a canvas shows (`runner.js:630-635`).
  - Reason: F.7 asks for a usable line editor while the QB canvas is shown, and P4b-26 keeps INPUT in the console line editor. Drawing the editor over the canvas would need a second text renderer.
  - L3 adds this to the differences appendix, because QBasic draws INPUT on the graphics screen.
  - Note for L3 (F.10): `scripts/wasbas-manual/shot.html` can pass `qbDevice: R.createQbDevice(canvas)` in its env to capture QB frames.
- **CR-G3 (§8.5).** A `wb_qb_flush` that throws at a yield ends the run the same way as one that throws at exit: status `trap`, detail `wb_qb_flush: …`. §8.5 and F.7 name only the exit case (node-host F1, Go CR-F11).

---
- **CR-G4 (CR-F18, §8.5, F.7).** Two runner rules change, as decided in Part F's CR-F18 item 1:
  - (a) `flipNow` calls `env.gfxDevice.present()` only when `r.host.gfx && r.host.gfx.open`, so a QB frame sync (`WAIT &H3DA, 8`, which runs `__QbFlush` and then `wb_gfx.flip`) never paints the empty gfx2d back buffer.
  - (b) The `requestFrame` callback calls `wb_qb_flush` (at most once per animation frame) only until the run's first completed Flip (`r.flipped`). After that only the exit flush in `finish` remains (every status except `trap`), so a half-drawn frame never shows at an L2 fuel yield.
  - Evidence: `runner.js:378-382` (`flipNow` sets `r.flipped` and presents unconditionally); `gfx2d.js:284-287` (`flip` only queues the request).
  - This amends this part's Goal, the Architecture "Flush" item and the Self-review row P4b-25. Task G1 below adds a new edit block, R8, in `flipNow`; the `## Anchors K2 must keep` section after the task adds it.

### Task G1: The runner shows the QB screen at 4:3 and flushes it at yields and at exit

**Files:**
- Modify: `ui/js/wasbas/runtime/runner.js`
- Modify: `ui/js/wasbas/runtime/screen-view.js`
- Modify: `ui/css/wasbas-runner.css`
- Test: `scripts/wasbas/test-runner-unit.mjs`

**Minimal tests** (P4b-1, §12 G1): one runner unit check, with a fake clock and fake animation frames. It covers:
- `wb_qb_flush` runs at most once per animation frame while the program yields, and only until the first completed Flip (CR-G4 b);
- after that Flip, yields no longer flush, but the exit still flushes once (here a Stop);
- a Flip without an open gfx2d screen presents no gfx2d frame (CR-G4 a);
- the QB canvas is hidden when a run starts, shown after the first present, and hidden again after SCREEN 0 (a `qb_present` with w = 0);
- the console is shown while Input waits (CR-G2);
- the `.wb-qb` CSS rule sizes a 4:3 box with pixelated scaling.

The last two are display rules that a reviewer cannot otherwise see in Node. There is no browser test.

**Tests this task breaks:** none.
- The existing runner checks export no `wb_qb_flush` and set neither `qbDevice` nor `showQb`, so `qbFlush` returns '' and `showQb` changes nothing for them.
- The `'a session runs the test module'` check still sees every frame cancelled at exit.
- The P3 check `'a Flip waits for an animation frame…'` still sees one gfx2d present: its `rect` call opens the gfx2d screen, so the guarded present in `flipNow` still runs.
- The line-budget check stays green: `runner.js` grows by about 57 lines, to about 799 with K2's lines, and the test file by about 74, to about 1005. Both stay below 1100.

- [ ] **Step 1: Impact checks for every function this task edits**

```bash
for s in createRunnerSession requestFrame renderNow finish start flipNow boot; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: one report per symbol.
- **Callers.** `createRunnerSession` is called by `boot` in `runner.js`, by `scripts/wasbas/test-runner-unit.mjs` and by `scripts/wasbas-manual/shot.html`. The other six are nested in `createRunnerSession` or run at load (`boot`), so they have no outside callers.
- **Risk.** LOW, MEDIUM or UNKNOWN is fine.
- **Ambiguous names.** `requestFrame`, `finish`, `start` and `boot` are common names. Judge only the entry in `ui/js/wasbas/runtime/runner.js`. If GitNexus resolves to another symbol, or reports UNKNOWN, confirm with the command below and go on.
- On HIGH or CRITICAL for the `runner.js` symbol itself, stop and report.

```bash
git grep -n "createRunnerSession\|function requestFrame\|function renderNow\|function finish\|async function start\|function flipNow\|function boot" -- ui/js/wasbas/runtime/runner.js scripts/wasbas/test-runner-unit.mjs scripts/wasbas-manual/shot.html
```
Expected:
- the seven definitions in `runner.js`;
- `createRunnerSession(` used in `runner.js` `boot`, in `test-runner-unit.mjs` and in `shot.html`.

- [ ] **Step 2: Write the failing runner unit check**

Edit: `scripts/wasbas/test-runner-unit.mjs`
Old:
```js
  assert.deepEqual(types(env), ['wb:started', 'wb:audio-blocked', 'wb:exit']);
});
```
New:
```js
  assert.deepEqual(types(env), ['wb:started', 'wb:audio-blocked', 'wb:exit']);
});

// --- runner.js P4c: the QB screen (P4c Part G) ---

// The fake program yields after every 9 ms of fake clock, asks for an Input line when ask is set and Flips once when
// flip is set (WAIT &H3DA, 8 runs __QbFlush, then Flip). Its wb_qb_flush stands in for qbscreen.__QbFlush: it
// presents a side × side frame of index 0, or hides the QB screen when side is 0.
check('QB screen: wb_qb_flush runs at most once per animation frame until the first Flip and once at exit; a QB Flip paints no gfx2d frame; the 4:3 canvas shows, gives way to Input and hides after SCREEN 0', async () => {
  const seen = [];
  let flushes = 0;
  let side = 2;
  let ask = false;
  let flip = false;
  const env = fakeEnv();
  env.gfxDevice = fakeDevice({ now: () => env.clock });
  env.qbDevice = { present: (w, h, rgba) => seen.push('present ' + w + 'x' + h + ' ' + (rgba ? rgba.length : 'null')) };
  env.showQb = (visible) => seen.push('qb ' + visible);
  const program = fakeInstantiate((wb, io, imports) => {
    const loop = () => {
      if (ask) {
        ask = false;
        return wb.input_line();
      }
      if (flip) {
        flip = false;
        return imports.wb_gfx.flip();
      }
      for (;;) {
        if (wb.slice() === 1) return 1;
        env.clock += 3;
      }
    };
    return { main: loop, resume: loop };
  });
  env.instantiate = async (bytes, imports) => {
    const instance = await program(bytes, imports);
    instance.exports.wb_qb_flush = () => {
      flushes++;
      imports.wb_gfx.qb_present(16, side * side, side, side, 1024, side > 0 ? 768 : 0);
    };
    return instance;
  };
  const session = R.createRunnerSession(env);
  await session.handle(runMsg('q1'));
  for (let i = 0; i < 3; i++) env.ticks.at(-1).fn();
  assert.equal(flushes, 0, 'yields alone do not flush');
  assert.equal(fireFrames(env), 1);
  assert.equal(flushes, 1, 'one flush for the one animation frame after four yields');
  env.ticks.at(-1).fn();
  env.ticks.at(-1).fn();
  assert.equal(fireFrames(env), 1);
  ask = true;
  env.ticks.at(-1).fn();
  assert.equal(fireFrames(env), 1);
  assert.equal(session.keydown(key('Enter')), true);
  assert.equal(fireFrames(env), 1);
  side = 0;
  env.ticks.at(-1).fn();
  assert.equal(fireFrames(env), 1);
  side = 2;
  flip = true;
  env.ticks.at(-1).fn();
  assert.equal(fireFrames(env), 2, 'the render frame, which still flushes, and the Flip wait');
  assert.equal(flushes, 6);
  env.ticks.at(-1).fn();
  env.ticks.at(-1).fn();
  assert.equal(fireFrames(env), 1);
  assert.equal(flushes, 6, 'no flush at yields after the first completed Flip');
  assert.equal(env.gfxDevice.calls.present, undefined, 'a Flip without an open gfx2d screen presents no gfx2d frame');
  session.handle({ type: 'wb:stop', runId: 'q1' });
  assert.deepEqual(env.posted.filter((m) => m.type === 'wb:exit'), [{ type: 'wb:exit', runId: 'q1', status: 'stopped', exitCode: 0, error: null, detail: '' }]);
  assert.equal(fireFrames(env), 0);
  assert.equal(flushes, 7, 'six animation frames and the exit');
  assert.deepEqual(seen, [
    'qb false',
    'present 2x2 16', 'qb true',
    'present 2x2 16',
    'present 2x2 16', 'qb false',
    'present 2x2 16', 'qb true',
    'present 0x0 null', 'qb false',
    'present 2x2 16', 'qb true',
    'present 2x2 16',
  ]);
  assert.equal(typeof R.createQbDevice, 'function');
  const css = readFileSync(path.join(REPO_ROOT, 'ui', 'css', 'wasbas-runner.css'), 'utf8');
  assert.match(css, /\.wb-qb \{[^}]*width: min\(100vw, calc\(100vh \* 4 \/ 3\)\);\s*height: min\(100vh, calc\(100vw \* 3 \/ 4\)\);\s*image-rendering: pixelated;/);
  assert.match(css, /\.wb-qb\[hidden\] \{\s*display: none;/);
});
```

- [ ] **Step 3: Run the runner unit tests and see the new check fail**

```bash
node scripts/wasbas/test-runner-unit.mjs
```
Expected: exit 1. The output contains `FAIL QB screen: wb_qb_flush runs at most once per animation frame …` with the message `one flush for the one animation frame after four yields`: nothing calls the export yet. The last line is `wasbas runner unit: 1 of <n> checks failed`. Every other check passes.

- [ ] **Step 4: Add the 4:3 QB canvas rule to the runner stylesheet**

Edit: `ui/css/wasbas-runner.css`
Old:
```css
.wb-screen[hidden],
.wb-canvas[hidden] {
    display: none;
}
```
New:
```css
/* P4c QB screen (P4b-26, P4c Part G): the canvas has the QB mode's size in pixels and is stretched to the largest
   4:3 box that fits the viewport, centred and pixelated, so QB circles look round in every mode. While it shows,
   the text grid and the P3 canvas are hidden; the [hidden] rule below covers it too. */
.wb-qb {
    position: fixed;
    inset: 0;
    display: block;
    margin: auto;
    width: min(100vw, calc(100vh * 4 / 3));
    height: min(100vh, calc(100vw * 3 / 4));
    image-rendering: pixelated;
    background: var(--wb-c0);
    outline: none;
    cursor: default;
}

.wb-screen[hidden],
.wb-canvas[hidden],
.wb-qb[hidden] {
    display: none;
}
```

- [ ] **Step 5: Add the QB screen device to screen-view.js**

Edit: `ui/js/wasbas/runtime/screen-view.js`
Old:
```js
// no DOM, so scripts/wasbas/test-runner-unit.mjs tests them in Node; runner.js uses the two key helpers.
```
New:
```js
// no DOM, so scripts/wasbas/test-runner-unit.mjs tests them in Node; runner.js uses the two key helpers.
// P4c Part G: createQbDevice(canvas) shows the RGBA frames of qb-screen.js on the runner's QB canvas.
```

Edit: `ui/js/wasbas/runtime/screen-view.js`
Old:
```js
  R.keyCodeUnits = keyCodeUnits;
```
New:
```js
  // createQbDevice(canvas) is the runner's QB screen device (P4c Part 0 section 8.5, Part F contract F.7).
  // qb-screen.js calls present(w, h, rgba) with a fresh RGBA frame of w × h pixels: the canvas bitmap takes that
  // size, and .wb-qb in wasbas-runner.css stretches it to a 4:3 box, pixelated, whatever w and h are.
  // present(0, 0, null) (SCREEN 0) keeps the last picture; runner.js hides the canvas. Browser only.
  function createQbDevice(canvas) {
    const ctx = canvas.getContext('2d');
    return {
      present: function (w, h, rgba) {
        if (!(w > 0 && h > 0) || !rgba) return;
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        ctx.putImageData(new ImageData(rgba, w, h), 0, 0);
      },
    };
  }

  R.keyCodeUnits = keyCodeUnits;
```

Edit: `ui/js/wasbas/runtime/screen-view.js`
Old:
```js
  R.screenPalette = PALETTE;
  R.createScreenView = createScreenView;
})();
```
New:
```js
  R.screenPalette = PALETTE;
  R.createScreenView = createScreenView;
  R.createQbDevice = createQbDevice;
})();
```

- [ ] **Step 6: Flush and show the QB screen in the runner session; guard the gfx2d present in flipNow**

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    function renderNow(r) {
      cancelFrame();
      showGraphics(r);
```
New:
```js
    // qbFlush calls the wb_qb_flush export (P4c Part 0 section 8.5), which presents the QB framebuffer when it
    // changed: from requestFrame at most once per animation frame while the program yields, until the first Flip
    // (CR-G4), and from finish unless the run trapped. It returns '' or, when the flush threw, the trap detail.
    function qbFlush(r) {
      const ex = r.host.exports;
      if (!ex || typeof ex.wb_qb_flush !== 'function') return '';
      try {
        ex.wb_qb_flush();
      } catch (err) {
        return ('wb_qb_flush: ' + errorText(err)).slice(0, DETAIL_MAX);
      }
      return '';
    }

    // showQb shows the QB canvas through the optional env.showQb(visible) while host.qbScreen is in a graphics
    // mode (P4c Part G), and the console after SCREEN 0. A pending Input shows the console too, so its line
    // editor stays usable; the canvas returns with the next render after Enter. start hands the optional
    // env.qbDevice (R.createQbDevice) to qb-screen.js.
    function showQb(r) {
      const qb = r.host.qbScreen;
      const visible = !!qb && qb.w > 0 && !r.input;
      if (visible === (r.qbShown === true)) return;
      r.qbShown = visible;
      if (env.showQb) env.showQb(visible);
    }

    function renderNow(r) {
      cancelFrame();
      showGraphics(r);
      showQb(r);
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
        if (!r || r.ended) return;
        renderNow(r);
```
New:
```js
        if (!r || r.ended) return;
        const qbError = r.flipped ? '' : qbFlush(r);
        if (qbError) {
          finish(r, { status: 'trap', detail: qbError });
          return;
        }
        renderNow(r);
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    function finish(r, info) {
      if (r.ended) return;
      r.ended = true;
```
New:
```js
    function finish(r, info) {
      if (r.ended) return;
      r.ended = true;
      const qbError = info.status === 'trap' ? '' : qbFlush(r);
      if (qbError) info = { status: 'trap', detail: qbError };
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      if (env.showCanvas) env.showCanvas(false);
```
New:
```js
      if (env.showCanvas) env.showCanvas(false);
      if (env.showQb) env.showQb(false);
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
        gfxDevice: env.gfxDevice || null,
```
New:
```js
        gfxDevice: env.gfxDevice || null,
        qbDevice: env.qbDevice || null,
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      if (env.gfxDevice) env.gfxDevice.present();
      resume(r);
```
New:
```js
      // A QB frame sync (WAIT &H3DA, 8; CR-G4) also Flips; only an open gfx2d screen has a back buffer to show.
      if (env.gfxDevice && r.host.gfx && r.host.gfx.open) env.gfxDevice.present();
      resume(r);
```

- [ ] **Step 7: Create the QB canvas and its device in boot**

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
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
New:
```js
    // The QB screen (P4c Part G) has a canvas of its own, which .wb-qb shows at 4:3. At most one of the text grid,
    // the P3 canvas and the QB canvas is visible; the QB canvas comes first.
    const qbCanvas = document.createElement('canvas');
    qbCanvas.className = 'wb-qb';
    qbCanvas.hidden = true;
    qbCanvas.tabIndex = 0;
    canvas.after(qbCanvas);
    const shown = { gfx: false, qb: false };
    const focusScreen = function () {
      (shown.qb ? qbCanvas : shown.gfx ? canvas : element).focus({ preventScroll: true });
    };
    const layout = function () {
      const active = document.activeElement;
      const focused = active === canvas || active === qbCanvas || active === element;
      qbCanvas.hidden = !shown.qb;
      canvas.hidden = shown.qb || !shown.gfx;
      element.hidden = shown.qb || shown.gfx;
      if (focused) focusScreen();
    };
    const session = createRunnerSession({
      gfxDevice: R.createCanvasDevice(canvas),
      qbDevice: R.createQbDevice(qbCanvas),
      audioDevice: R.createAudioDevice(),
      gamepads: () => (navigator.getGamepads ? navigator.getGamepads() : []),
      showCanvas: function (visible) {
        shown.gfx = visible;
        layout();
      },
      showQb: function (visible) {
        shown.qb = visible;
        layout();
      },
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    element.addEventListener('pointerdown', focusScreen);
```
New:
```js
    element.addEventListener('pointerdown', focusScreen);
    qbCanvas.addEventListener('pointerdown', focusScreen);
```

- [ ] **Step 8: Run the runner unit tests and see them pass**

```bash
node scripts/wasbas/test-runner-unit.mjs
```
Expected:
- `wasbas runner unit: <n> checks OK`, exit 0.
- The QB check passes, and so does the line-budget check: with K2's lines, `runner.js` is about 799 lines and `test-runner-unit.mjs` about 1005. Both stay below 1100.

- [ ] **Step 9: The Node suite and the ui guards**

```bash
npm run test:wasbas
```
Expected:
- Exit 0. The runtime, runner and editor unit tests pass.
- The conformance case, run and demo counts are those of the checkout. G1 changes no compiler file and no Node runtime file; L1 runs in the same batch and may add `qbc_` cases.

```bash
go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1
```
Expected: `ok  aurago/ui`. The new rule and the device load nothing external.

- [ ] **Step 10: Check the graph changes and commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected:
- the changed symbols include `createRunnerSession` (or its nested `requestFrame`, `renderNow`, `finish`, `start` and `flipNow`) and `boot`;
- the new symbols include `qbFlush`, `showQb` and `createQbDevice`.

A partial or UNKNOWN result is expected for WasBas; note it in the report. If the result is `truncated`, re-run it.

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): runner shows the QB screen at 4:3 and flushes it once per animation frame until the first Flip and at exit" -- ui/js/wasbas/runtime/runner.js ui/js/wasbas/runtime/screen-view.js ui/css/wasbas-runner.css scripts/wasbas/test-runner-unit.mjs
```
Expected: one commit on main with exactly these 4 paths.

## Self-review

**Part 0 coverage.** Each item and the step that covers it:

| Item | Covered by |
|---|---|
| P4b-25: the runner calls `wb_qb_flush` at yields, at most once per animation frame until the first Flip (CR-G4), and at exit | Step 6 (frame callback, `finish` and `flipNow`) |
| P4b-26: 4:3 display, pixelated, round circles | Step 4 (`.wb-qb`) and Step 5 (bitmap at the mode size) |
| §4.8 / F.2: SCREEN 0 shows the console again | `showQb` reads `host.qbScreen.w` |
| §8.5 runner display | all of the above |
| F.7: device `{present(w, h, rgba)}` and `present(0, 0, null)` | Step 5 |
| F.7: `qbDevice` passed next to `gfxDevice` | Step 6 |
| F.7: call only when `typeof … === 'function'`; skip on trap; safe while suspended (no wasm on the stack in a frame callback) | Step 6 |
| F.7: Input stays usable | CR-G2, `showQb` |
| §12 G1: one runner unit test | Step 2 |
| §13: impact, detect-changes, commit | Steps 1 and 10 |
| §20.3 format rules | `Edit:` headers; the commit line names every path |
| No new handbook hashed input | no `--html-only` step |

**Placeholder scan.** None. Every Old block was copied from the current files, and every New block is complete.

**Name consistency.**
- From F1: `qbDevice` (the `createHost` option), `host.qbScreen.w`, and `wb_gfx.qb_present` with sig `siis` (called with 6 wasm arguments).
- From F2: the export `wb_qb_flush`.
- New in G1: `env.qbDevice`, `env.showQb`, `R.createQbDevice`, `qbFlush`, `showQb` and `r.qbShown`.
- The `.wb-qb` class is the same in the CSS, in `boot` and in the test regex.

**Compatibility.** `shot.html` and the existing runner checks run unchanged, because both new env fields are optional and `host.qbScreen` may be absent.

**Manual acceptance (after deploy, not run by the executor).** In the IDE:
1. Run a SCREEN 13 program that draws a circle. It should show round, at 4:3.
2. An `INPUT` should show the console while typing.
3. `SCREEN 0` should return to the text screen.
