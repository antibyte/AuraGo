# WasBas P3 — Part 0: Overview and Frozen Contract

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Part 0 has no tasks of its own. It is the binding contract for Parts A–E and G. Do not rename, retype or reinterpret anything defined here. A part may add names that stay internal to it, as long as they do not clash.

**Goal:** WasBas programs get a 2D graphics screen, a frame loop, keyboard, mouse, gamepad and touch input, sound effects and a tone synth:
- in the browser runner (Canvas2D, Web Audio, DOM input events);
- headless in the Go interpreter and the Node harness (state, validation and a command log, no pixels);
- with images and sounds loaded from the project's `assets/` folder through the IDE;
- shown by four new gallery demos (three original games and a 5,000-sprite stress demo);
- reachable from the agent tool (`frames`, `key_events`, `commands`, `assets_missing`).

The exit criteria are spec §19 P3, amended in section 2.

**Architecture:**
- **Imports.** 51 new host imports in three new import modules, `wb_gfx`, `wb_in` and `wb_snd`, appended to the registry (section 4.1). Builtins bind to them (section 4.2).
- **State and checks, twice.** The Go side keeps the state and the checks in `internal/wasbas/host` (`media.go` and friends). The interpreter dispatches the new imports to it. The JS side keeps the same state and checks in three new runtime files, `gfx2d.js`, `input.js` and `audio.js`. Both follow section 7 exactly.
- **Devices.** The JS files draw, play and read input through optional device objects. The runner passes a canvas device, an audio device and a gamepad source. Node passes none, so it runs headless.
- **Suspends.** `Flip`, `LoadImage` and `LoadSound` suspend, through the P1 suspend protocol with a `res_i32` fetch. The runner performs them with real waiting (rAF, asset round trip). The Node host and the interpreter perform them at once.
- **Assets.** The runner asks the IDE for an asset by `postMessage`. The IDE reads it through a new route, `GET /api/wasbas/asset`, and posts the bytes back.

**Tech Stack:** as P2 (Go 1.27.4 standard library only, plus `image/png`, `image/jpeg` and `image/gif` from it; vanilla classic-script JS; Node ≥ 22; go-rod; Git Bash).

**Spec:** `docs/superpowers/specs/2026-12-04-wasbas-design.md` (§6, §7, §11, §13, §16, §19 P3). **Earlier contracts:** `…-wasbas-p1-0-overview.md` and `…-wasbas-p2-0-overview.md`. Everything frozen there still holds unless section 1 here changes it.

**Plan files** (all under `docs/superpowers/plans/`, git-ignored, committed by the coordinator through the temp-index helper):
- `2026-12-05-wasbas-p3-0-overview.md` (this file)
- `…-p3-a-go-core.md`, `…-p3-b-server.md`, `…-p3-c-runtime.md`, `…-p3-d-ide.md`, `…-p3-e-examples.md`, `…-p3-g-agent-tool.md`

**Research notes the part writers read** (facts with file:line at HEAD e42e046d0):
- `C:/disposable/wasbas/p3/recon-compiler.md` (registry, builtins, host call path, suspend, interpreter, diagnostics, reference, conformance)
- `C:/disposable/wasbas/p3/recon-runtime.md` (core.js, runner.js, screen view, runner page and CSP, wasbas-run.js, Node harness, build handler)
- `C:/disposable/wasbas/p3/recon-ide.md` (IDE layout, examples package, browser smoke test, agent tool, i18n and registration guards)

---

## 1. Decisions and spec amendments (P3-1 … P3-24)

This list wins over the spec for P3.

- **P3-1 Lean tests** (user decision, 2026-12-05). Every task gets the focused tests that prove its behaviour, and nothing more:
  - no stress, fuzz or exhaustive table suites;
  - no second copy of a check in another engine unless the engines really differ;
  - the exit criteria (section 2) are a short list of end-to-end proofs.
  Section 11 lists the test of every task.
- **P3-2 Canvas2D only.** P3 draws with Canvas2D. The WebGL2 sprite batcher of spec §6.3 moves to P5 (optimizer and performance). The 5,000-sprite criterion is measured on Canvas2D. If it misses 60 fps, the note says so and the batcher stays a P5 item.
- **P3-3 Vec2 and Color TYPEs move to P4.** They arrive there with `Import` (a prelude module) and operators. In P3:
  - colours are Integer `&HRRGGBB`, built with `RGB(r, g, b)`;
  - coordinates are Double.
  A program may still declare its own `Type Vec2`. A builtin TYPE named `Color` would also clash with the `Color` statement.
- **P3-4 Graphics screen.**
  - The screen size is 640×360 until `Screen w, h` changes it.
  - The canvas becomes visible at the first `Screen` or drawing call (section 7.1). From then on the runner hides the text grid.
  - `Print` output still reaches the stdout stream, so the IDE console shows it, but it is not drawn on the canvas. `DrawText` draws text on the canvas.
  - There is no way back to text mode in P3.
- **P3-5 Back buffer and presenting.**
  - Drawing goes to an off-screen back buffer.
  - `Flip` waits for the next animation frame, then copies the back buffer to the visible canvas.
  - Until the program calls `Flip` for the first time, the runner presents the back buffer on every render tick, so a program that draws once and then sleeps is still seen.
- **P3-6 Text.** `DrawText` uses Canvas2D `fillText` with the generic `monospace` family at `TextSize` pixels, with baseline `top`. There is no text-width function in P3 (bitmap and TTF fonts come in P7).
- **P3-7 Pixel buffers are binary-alpha.** `CreateImage`, `SetPixel` and `GetPixel` see each pixel as either an opaque RGB colour or transparent (−1):
  - a loaded image's pixel counts as opaque when its alpha is ≥ 128;
  - semi-transparency exists only in drawing, through `SetAlpha`.
- **P3-8 No render-to-image, no `Point`, no `Paint`, no `Polygon`, no TileMap in P3.** Headless runs do not rasterize, so a read-back of drawn pixels could not match. `Paint` comes with the QB indexed framebuffer in P4. TileMap comes with Tiled maps in P7. `Triangle` covers simple polygons.
- **P3-9 Assets.**
  - An asset path is relative to the project root and must start with `assets/` (section 7.4).
  - `LoadImage` and `LoadSound` suspend until the asset is there.
  - Asset loads happen on demand only. `Preload`, `LoadImageAsync` and `AssetsReady` come in P7.
- **P3-10 Asset formats.**
  - The browser accepts every format its decoders know: `createImageBitmap` for images, `decodeAudioData` for sounds.
  - The Go interpreter decodes PNG, JPEG and GIF images fully, for sizes and pixels. It counts any other image as undecodable. It only checks that a sound exists.
  - The Node harness loads no assets: every load fails with error 53 and is listed as missing.
- **P3-11 Runtime errors.** No new numbers:
  - an invalid argument or handle → 5;
  - too many live images → 7;
  - an invalid asset path → 52;
  - a missing or undecodable asset → 53.
- **P3-12 Statement id for value imports.** An import that returns a value and can fail takes the statement id as its last parameter (`Stmt: true` in the registry, section 4.1). The host raises the error itself: JS throws `WasBasRuntimeError(number, stmt)`, Go calls `it.raise(number, stmt)`. Lowering appends the id for every `BindHost` overload with `Stmt && !ErrCode` (section 4.3). Imports without a result keep the P1 `ErrCode` path.
- **P3-13 No lazy loading in P3.** The runner page loads all runtime files statically: `core.js`, `console.js`, `gfx2d.js`, `input.js`, `audio.js`, `screen-view.js`, `runner.js`.
  - The build response's `modules` list still names only what the program uses (section 4.4), so a later export can bundle only those.
- **P3-14 Keyboard codes** are the DirectInput scancodes Blitz BASIC uses, as constants `KEY_*` (section 4.5). One table exists in Go (`host.Keys`) and in `input.js`. A Go test keeps the two equal (section 11).
- **P3-15 `KeyHit` and `MouseHit` consume.** They return True when the key or button was pressed since the last call for that key or button, and reset its counter. They work with or without `Flip`.
- **P3-16 Headless input.**
  - Key scripts drive `KeyDown`/`KeyHit` only (section 7.6).
  - The P2 `keys` string still drives `InKey` only.
  - Mouse, gamepad and touch read as zero/False.
  - In the browser, a real key press feeds both the key state and the `InKey` queue.
- **P3-17 Sound.**
  - `Sound freq, ms[, wave]` queues a tone behind earlier tones and never blocks. Frequency 0 is a rest.
  - `Beep` queues 800 Hz for 250 ms.
  - Up to 32 sound effect voices play at once; a new one stops the oldest.
  - Volume, pan and pitch outside their ranges are clamped, not errors.
- **P3-18 Autoplay.** The audio context starts on the first sound call. If it is still suspended:
  - the runner resumes it on the next pointer or key event inside the runner;
  - it posts `wb:audio-blocked` once per run, and the IDE shows a localized hint.
  The runner page itself shows no text, because it has no translations.
- **P3-19 Pointer lock and `MouseXSpeed` move to P6** (3D needs them). The iframe already allows pointer lock.
- **P3-20 Command log.** Spec §11's log is defined in section 7.8 and is the same in Go and JS:
  - counts per import of `wb_gfx`, `wb_in` and `wb_snd`;
  - the last 64 calls of `wb_gfx` and `wb_snd` with their BASIC-visible arguments.
  The browser records nothing (`recordCommands` off). Node and the interpreter record.
- **P3-21 Agent tool keys.** The P2 parameter `keys` stays the InKey string (P2-4). The spec's frame-keyed input is a new parameter `key_events` = `[{frame, key, hold}]`. `frames` is added: default 300, cap 6000.
- **P3-22 The rod smoke test uses its own test program, not a gallery demo** (section 9.5). It checks:
  - an asset sprite and a primitive by colour in a screenshot of the runner iframe;
  - that the arrow key moves the sprite.
  The command-log criterion is met by the gallery demos' goldens (section 9.3).
- **P3-23 Demo rules stay P2 §9.2**, with three changes:
  - games run headless for a fixed number of frames and stop with `frame_limit`;
  - the gallery has 14 demos;
  - `Rnd` stays forbidden, so demos use their own LCG and may seed it from `Millisecs()`, which is deterministic headless.
- **P3-24 One String parameter per import at most.** The P1 codegen passes a String as `(ptr, len)` in linear memory. Every P3 import has at most one String parameter.

## 2. P3 scope and exit criteria

**In scope:** sections 4–10; the spec §19 P3 scope list with the amendments above.

**Exit criteria** (all must hold):
1. **Graphics browser smoke test passes** (`TestWasBasGraphicsBrowser`, section 9.5). The test program loads a PNG asset and a WAV asset from the project's `assets/` folder through the IDE, then:
   - draws the sprite and a green rectangle; a screenshot of the runner shows both colours;
   - while the test holds Right, the sprite's colour box moves right by ≥ 8 screenshot pixels;
   - `PlaySound` runs without a runtime error;
   - Stop ends the program.
2. **The four new demos pass in Go:**
   - interpreter L1 and L2 IDE-Run with chaos, with stop `frame_limit` and a command log equal to `expect.log`;
   - clean builds for all three profiles.
3. **The same four demos pass in Node** for all three profiles: stop `frame_limit` and the command log equal to `expect.log`.
4. **The sync test is green.** `internal/wasbas/host/js_sync_test.go` checks that the Go registry and the JS import signatures agree, and that the two key tables agree.
5. **The agent tool's `run` returns** `frames`, `commands` and `assets_missing`. `key_events` changes the program's behaviour, seen in its command log (Part G test).
6. **Guards are green:**
   - the line budgets (Go files ≤ 800 lines, JS files < 1100);
   - `ui/desktop_wasbas_i18n_test.go`, `ui/desktop_wasbas_registration_test.go`, `ui/external_assets_test.go`;
   - `TestToolSchemaManualSync` and the Part G agent tests.
7. **Test commands are green:** `go test ./internal/wasbas/... -count=1`, `go test ./internal/server -run '(?i)wasbas' -count=1`, `npm run test:wasbas`, plus `go vet` and `gofmt -l` on the touched packages.
8. **Manual note.** `documentation/wasbas.md` records the frame rate of the `swarm` demo with 5,000 sprites in desktop Chrome. If nobody has measured it yet, it says "not yet measured".

**Out of scope:**
- the WebGL2 batcher (P5); Vec2/Color TYPEs and operators (P4);
- pointer lock (P6);
- `Preload`/async assets, fonts, TileMap, MOD/MIDI (P7);
- QB `SCREEN` modes and `Paint` (P4);
- an IDE asset manager (P7); export (P9).

## 3. Parts, file ownership and dependencies

One owner per file. "Modify" marks an existing file. A part edits no other existing file.

| Part | Writes |
|---|---|
| **A Go core** | Modify `internal/wasbas/resume/rewrite.go` and `internal/wasbas/ir/print.go` (fetch name only, section 4.1); modify `internal/wasbas/host/registry.go` (+ `host_test.go`); create `internal/wasbas/host/keys.go`, `media.go`, `assets.go`, `cmdlog.go`, `media_test.go`; modify `internal/wasbas/host/machine.go` (options and a `Media` field only); modify `internal/wasbas/codegen/debugmap.go` (`modules`) and `debugmap_test.go`; modify `internal/wasbas/builtins/builtins.go`, `console.go`, `builtins_test.go`; create `internal/wasbas/builtins/gfx.go`, `input.go`, `sound.go`; modify `internal/wasbas/lower/expr.go`, `bindings_test.go` (the `rgb` intrinsic and the `Stmt` parameter rule); modify `internal/wasbas/parser/stmt.go`, `parser_test.go` (one case); modify `internal/wasbas/interp/hostcall.go`, `interp.go`; create `internal/wasbas/interp/media.go`, `media_test.go`; modify `internal/wasbas/service/run.go`, `run_test.go`; modify `internal/wasbas/reference/topics.go`, `reference_test.go` |
| **B Server** | Modify `internal/server/wasbas_runner.go`, `wasbas_runner_test.go`; create `internal/server/wasbas_asset.go`, `wasbas_asset_test.go`; modify `internal/server/wasbas_handlers.go` (one route line in `registerWasBasRoutes`) |
| **C Runtime** | Modify `ui/js/wasbas/runtime/core.js`, `runner.js`; create `ui/js/wasbas/runtime/gfx2d.js`, `input.js`, `audio.js`; modify `ui/css/wasbas-runner.css`; modify `scripts/wasbas/node-host.mjs`, `test-runtime-unit.mjs`, `test-runner-unit.mjs`; modify `scripts/test-wasbas.mjs` (`BUDGET_FILES` only: `screen-view.js`, `runner.js` and `test-runner-unit.mjs`; the new runtime files join through `RUNTIME_FILES`, which `BUDGET_FILES` already spreads); create `internal/wasbas/host/js_sync_test.go`; modify `documentation/wasbas.md` |
| **D IDE** | Modify `ui/js/desktop/apps/wasbas/wasbas-run.js`, `wasbas.js`; modify `ui/desktop_wasbas_registration_test.go` (the one `createRunner` marker line); modify `ui/lang/wasbas/<16>.json` (two keys); create `internal/server/wasbas_graphics_browser_test.go` |
| **E Examples** | Create `internal/wasbas/examples/{catcher,breaker,cave,swarm}/` (each `main.bas`, `meta.json`, `expect.out`, `expect.json`, `expect.log`); modify `internal/wasbas/examples/examples_test.go`; modify `scripts/test-wasbas.mjs` (the demos stage only); modify `internal/server/wasbas_handlers_test.go` (`TestWasBasExamplesListIsLocalized`: the count pin of 10 follows `examples.IDs()`); modify `internal/wasbas/examples/examples.go` (one package-doc line) |
| **G Agent tool** | Modify `internal/tools/wasbas.go`, `wasbas_workspace.go`, `wasbas_test.go`; modify `internal/agent/native_tools_wasbas.go` (and `tool_args_wasbas.go` if the args are decoded there), `wasbas_tool_test.go` (the pinned schema property set); modify `prompts/tools_manuals/wasbas.md` |

- `scripts/test-wasbas.mjs` gets edits from C (`BUDGET_FILES`) and E (the demos stage). They are separate Edit blocks with distinct anchors; E runs after C (section 13).
- `internal/wasbas/host/js_sync_test.go` is a new file in Part A's package, created by Part C after A1, A2 and C2–C4 exist.

**Import rules** (unchanged from P2, plus):
- `host` may import `image`, `image/png`, `image/jpeg`, `image/gif`, `unicode/utf16`;
- `builtins` may import `host` (for `host.Keys`);
- `interp` already imports `host`;
- `internal/tools` may import `host` (for `host.KeyEvent`, `host.AssetLoader`, `host.CommandLog` and `host.KeyCode`). `internal/agent` still does not: it passes the tool package's own `WasBasKeyEvent`.

## 4. Go API (Part A unless noted)

### 4.1 Registry rows (`host/registry.go`)

`Import` gains one field:

```go
	Stmt     bool   // the last parameter is the statement id (P3-12); it is not a BASIC argument
```

The 51 rows below are appended after `res_str`, in this order, so their registry indexes are 26…76 and the registry holds 77 rows. Every row has `Phase: 3`. `JSFile` is `gfx2d.js` for `wb_gfx`, `input.js` for `wb_in` and `audio.js` for `wb_snd`. Notation:
- `i` = `VI32`, `d` = `VF64`, `s` = `VStr`;
- `→ i` = `Results: []ValType{VI32}`;
- `err` = `Results: {VI32}, ErrCode: true`;
- `susp` = `Suspends: true, Fetch: "res_i32"`;
- `stmt` = `Stmt: true` (the last `i` is the statement id).

| # | Module.name | Params | Flags / result | `Idx…` constant |
|---|---|---|---|---|
| 27 | `wb_gfx.screen` | i i | err | `IdxGfxScreen` |
| 28 | `wb_gfx.screen_width` | — | → i | `IdxGfxScreenWidth` |
| 29 | `wb_gfx.screen_height` | — | → i | `IdxGfxScreenHeight` |
| 30 | `wb_gfx.clear` | i | — | `IdxGfxClear` |
| 31 | `wb_gfx.pset` | d d i | — | `IdxGfxPset` |
| 32 | `wb_gfx.line` | d d d d i | — | `IdxGfxLine` |
| 33 | `wb_gfx.rect` | d d d d i i | — | `IdxGfxRect` |
| 34 | `wb_gfx.circle` | d d d i i | — | `IdxGfxCircle` |
| 35 | `wb_gfx.ellipse` | d d d d i i | — | `IdxGfxEllipse` |
| 36 | `wb_gfx.triangle` | d d d d d d i i | — | `IdxGfxTriangle` |
| 37 | `wb_gfx.line_width` | d | — | `IdxGfxLineWidth` |
| 38 | `wb_gfx.set_alpha` | d | — | `IdxGfxSetAlpha` |
| 39 | `wb_gfx.set_blend` | i | err | `IdxGfxSetBlend` |
| 40 | `wb_gfx.text_size` | i | err | `IdxGfxTextSize` |
| 41 | `wb_gfx.draw_text` | d d s i | — | `IdxGfxDrawText` |
| 42 | `wb_gfx.camera` | d d d d | err | `IdxGfxCamera` |
| 43 | `wb_gfx.camera_off` | — | — | `IdxGfxCameraOff` |
| 44 | `wb_gfx.load_image` | s i | → i, susp, stmt | `IdxGfxLoadImage` |
| 45 | `wb_gfx.create_image` | i i i | → i, stmt | `IdxGfxCreateImage` |
| 46 | `wb_gfx.free_image` | i | err | `IdxGfxFreeImage` |
| 47 | `wb_gfx.image_width` | i i | → i, stmt | `IdxGfxImageWidth` |
| 48 | `wb_gfx.image_height` | i i | → i, stmt | `IdxGfxImageHeight` |
| 49 | `wb_gfx.set_frames` | i i i | err | `IdxGfxSetFrames` |
| 50 | `wb_gfx.draw_image` | i d d | err | `IdxGfxDrawImage` |
| 51 | `wb_gfx.draw_sprite` | i d d d d i | err | `IdxGfxDrawSprite` |
| 52 | `wb_gfx.set_pixel` | i i i i | err | `IdxGfxSetPixel` |
| 53 | `wb_gfx.get_pixel` | i i i i | → i, stmt | `IdxGfxGetPixel` |
| 54 | `wb_gfx.flip` | — | `Suspends: true` (no fetch) | `IdxGfxFlip` |
| 55 | `wb_gfx.set_fps` | i | err | `IdxGfxSetFPS` |
| 56 | `wb_gfx.delta_time` | — | `Results: {VF64}` | `IdxGfxDeltaTime` |
| 57 | `wb_gfx.fixed_step` | d i | → i, stmt | `IdxGfxFixedStep` |
| 58 | `wb_gfx.millisecs` | — | → i | `IdxGfxMillisecs` |
| 59 | `wb_in.key_down` | i | → i | `IdxInKeyDown` |
| 60 | `wb_in.key_hit` | i | → i | `IdxInKeyHit` |
| 61 | `wb_in.mouse_x` | — | → i | `IdxInMouseX` |
| 62 | `wb_in.mouse_y` | — | → i | `IdxInMouseY` |
| 63 | `wb_in.mouse_z` | — | → i | `IdxInMouseZ` |
| 64 | `wb_in.mouse_down` | i | → i | `IdxInMouseDown` |
| 65 | `wb_in.mouse_hit` | i | → i | `IdxInMouseHit` |
| 66 | `wb_in.joy_count` | — | → i | `IdxInJoyCount` |
| 67 | `wb_in.joy_down` | i i | → i | `IdxInJoyDown` |
| 68 | `wb_in.joy_axis` | i i | `Results: {VF64}` | `IdxInJoyAxis` |
| 69 | `wb_in.touch_count` | — | → i | `IdxInTouchCount` |
| 70 | `wb_in.touch_x` | i | → i | `IdxInTouchX` |
| 71 | `wb_in.touch_y` | i | → i | `IdxInTouchY` |
| 72 | `wb_snd.load_sound` | s i | → i, susp, stmt | `IdxSndLoadSound` |
| 73 | `wb_snd.play_sound` | i d d d | err | `IdxSndPlaySound` |
| 74 | `wb_snd.stop_sound` | i | err | `IdxSndStopSound` |
| 75 | `wb_snd.free_sound` | i | err | `IdxSndFreeSound` |
| 76 | `wb_snd.tone` | d i i | err | `IdxSndTone` |
| 77 | `wb_snd.beep` | — | — | `IdxSndBeep` |

- Row numbers are 1-based like the P1 table; the constant equals row − 1 (`IdxGfxScreen = 26` … `IdxSndBeep = 76`).
- **Fetch name fix (Part A).** `resume/rewrite.go:196` and `ir/print.go:132` build the fetch import as `h.Module + "." + h.Fetch`, which would name `wb_gfx.res_i32`. Fetch imports always live in module `wb`, so both use `"wb." + h.Fetch`. Part A owns these two edits, and its A3 compile test builds a `LoadImage` program at L2.
- Each `Doc` is one short English line taken from section 7.
- A Boolean result is `VI32` holding −1 (True) or 0 (False).

### 4.2 Builtins (`builtins/gfx.go`, `input.go`, `sound.go`; `console.go` for `Cls`)

Every new builtin has `Phase: 3` and a one-line `DocEN`. Categories are `graphics`, `input` and `sound`. `T` marks the type of a parameter or result:
- I = Integer, D = Double, B = Boolean, S = String;
- `= v` marks an optional parameter with its default;
- `[S]` marks a builtin with `Suspends: true`.

| Builtin | Kind | Parameters | Result | Binds to |
|---|---|---|---|---|
| `Screen` | sub | w I, h I | — | `wb_gfx.screen` (hostErr) |
| `ScreenWidth` | fn | — | I | `wb_gfx.screen_width` |
| `ScreenHeight` | fn | — | I | `wb_gfx.screen_height` |
| `Cls` | sub | *new 2nd overload:* color I | — | `wb_gfx.clear` |
| `PSet` | sub | x D, y D, color I | — | `wb_gfx.pset` |
| `Line` | sub | x1 D, y1 D, x2 D, y2 D, color I | — | `wb_gfx.line` |
| `Rect` | sub | x D, y D, w D, h D, color I, filled B = True | — | `wb_gfx.rect` |
| `Circle` | sub | x D, y D, r D, color I, filled B = True | — | `wb_gfx.circle` |
| `Ellipse` | sub | x D, y D, rx D, ry D, color I, filled B = True | — | `wb_gfx.ellipse` |
| `Triangle` | sub | x1 D, y1 D, x2 D, y2 D, x3 D, y3 D, color I, filled B = True | — | `wb_gfx.triangle` |
| `LineWidth` | sub | w D | — | `wb_gfx.line_width` |
| `SetAlpha` | sub | a D | — | `wb_gfx.set_alpha` |
| `SetBlend` | sub | mode I | — | `wb_gfx.set_blend` (hostErr) |
| `TextSize` | sub | px I | — | `wb_gfx.text_size` (hostErr) |
| `DrawText` | sub | x D, y D, text S, color I = &HFFFFFF | — | `wb_gfx.draw_text` |
| `Camera` | sub | x D, y D, zoom D = 1, angle D = 0 | — | `wb_gfx.camera` (hostErr) |
| `CameraOff` | sub | — | — | `wb_gfx.camera_off` |
| `LoadImage` [S] | fn | path S | I | `wb_gfx.load_image` (stmt) |
| `CreateImage` | fn | w I, h I | I | `wb_gfx.create_image` (stmt) |
| `FreeImage` | sub | img I | — | `wb_gfx.free_image` (hostErr) |
| `ImageWidth` | fn | img I | I | `wb_gfx.image_width` (stmt) |
| `ImageHeight` | fn | img I | I | `wb_gfx.image_height` (stmt) |
| `SetFrames` | sub | img I, frameW I, frameH I | — | `wb_gfx.set_frames` (hostErr) |
| `DrawImage` | sub | img I, x D, y D | — | `wb_gfx.draw_image` (hostErr) |
| `DrawSprite` | sub | img I, x D, y D, angle D = 0, scale D = 1, frame I = 0 | — | `wb_gfx.draw_sprite` (hostErr) |
| `SetPixel` | sub | img I, x I, y I, color I | — | `wb_gfx.set_pixel` (hostErr) |
| `GetPixel` | fn | img I, x I, y I | I | `wb_gfx.get_pixel` (stmt) |
| `Flip` [S] | sub | — | — | `wb_gfx.flip` |
| `SetFPS` | sub | n I | — | `wb_gfx.set_fps` (hostErr) |
| `DeltaTime` | fn | — | D | `wb_gfx.delta_time` |
| `FixedStep` | fn | step D | B | `wb_gfx.fixed_step` (stmt) |
| `Millisecs` | fn | — | I | `wb_gfx.millisecs` |
| `RGB` | fn | r I, g I, b I | I | intrinsic `rgb` (section 4.3) |
| `KeyDown` | fn | key I | B | `wb_in.key_down` |
| `KeyHit` | fn | key I | B | `wb_in.key_hit` |
| `MouseX` / `MouseY` / `MouseZ` | fn | — | I | `wb_in.mouse_x` / `_y` / `_z` |
| `MouseDown` | fn | button I | B | `wb_in.mouse_down` |
| `MouseHit` | fn | button I | B | `wb_in.mouse_hit` |
| `JoyCount` | fn | — | I | `wb_in.joy_count` |
| `JoyDown` | fn | button I, pad I = 1 | B | `wb_in.joy_down` |
| `JoyAxis` | fn | axis I, pad I = 1 | D | `wb_in.joy_axis` |
| `TouchCount` | fn | — | I | `wb_in.touch_count` |
| `TouchX` / `TouchY` | fn | i I | I | `wb_in.touch_x` / `_y` |
| `KEY_<name>` | const | — | I | one Integer constant per `host.Keys` row (section 4.5), category `input` |
| `LoadSound` [S] | fn | path S | I | `wb_snd.load_sound` (stmt) |
| `PlaySound` | sub | snd I, volume D = 1, pan D = 0, pitch D = 1 | — | `wb_snd.play_sound` (hostErr) |
| `StopSound` | sub | snd I | — | `wb_snd.stop_sound` (hostErr) |
| `FreeSound` | sub | snd I | — | `wb_snd.free_sound` (hostErr) |
| `Sound` | sub | freq D, ms I, wave I = 0 | — | `wb_snd.tone` (hostErr) |
| `Beep` | sub | — | — | `wb_snd.beep` |

**Helpers** (`builtins.go`):
- `optArgF(name string, t types.Type, def float64) Param` for Double defaults;
- `intConstant(name string, value int64, category, doc string) *Builtin`.
The Boolean default True uses the `types.ConstValue` form that `True` folds to (the writer checks `types`).

**Overload binding** (P3-12):
- *hostErr* overloads set `Stmt` and `ErrCode` (P1 path).
- *stmt* overloads set `Stmt` and not `ErrCode`, so lowering appends the statement id.
- The new `Cls` overload is a plain `BindHost` overload with one parameter. `DocEN` of `Cls` becomes `"Clears the text screen; with a colour it clears the graphics screen."`.

**Name clashes.** A new builtin name could clash with a name a P1/P2 program declares. The batch-end runs of `go test ./internal/wasbas/...` and `npm run test:wasbas` (corpus and demos) catch that. If one appears, the coordinator decides; do not rename builtins on your own.

### 4.3 Lowering and parsing

- **`lower/expr.go` `builtinCall`, `BindHost`:** when `ov.Stmt && !ov.ErrCode`, append `fs.stmtVal()` to `args` before `fs.host`. Nothing else changes.
- **Intrinsic `rgb`:** `((r And 255) << 16) Or ((g And 255) << 8) Or (b And 255)` on i32, result Integer. It is added to `fs.intrinsic`, with no host call and no log entry.
- **`parser/stmt.go` `parseLine`:** when `Line` is not followed by `Input`, parse the rest of the statement as the argument list of a call statement to the builtin `Line`. Use the same AST that `Foo a, b` gets for an identifier `Foo`. `Line Input` is unchanged. The `WB4001 "Line graphics"` diagnostic goes away; WB4001 stays for its other features.
- **Test:** a compile test (`codegen/debugmap_test.go` `TestP3StatementsCompile`) checks that `Dim s As String` / `Line Input s` / `Line 1, 2, 3, 4, 5` compiles with no diagnostics and emits the import `wb_gfx.line`. The parser case `{"Line (1, 2)", "WB4001@1:1"}` in `parser_test.go` becomes `{"Line 1, 2, 3, 4, 5", ""}`; `Line Input s$` stays covered by `TestSimpleStatements`.

### 4.4 Codegen `modules()`

`modules()` returns, in this fixed order:
- `"core"` always;
- `"console"` if an import with `JSFile == "console.js"` is emitted;
- `"gfx2d"` for `gfx2d.js`;
- `"input"` for `input.js`;
- `"audio"` for `audio.js`.

`debugmap_test.go` keeps its console case and adds one case: a program using `Flip` and `KeyDown` gives `["core","gfx2d","input"]`.

### 4.5 Key table (`host/keys.go`)

```go
package host

// Key is one keyboard key: its BASIC name (constant KEY_<Name>), its DirectInput scancode and the
// browser KeyboardEvent.code that produces it.
type Key struct {
	Name   string
	Code   int
	JSCode string
}

// Keys is the P3 key table in scancode order (Part 0 section 4.5).
var Keys = []Key{ /* the 80 rows below, in this order */ }

// KeyCode returns the scancode of a key name (case-insensitive), or false.
func KeyCode(name string) (int, bool)
```

The rows, as `Name Code JSCode`:

```
ESCAPE 1 Escape | 1 2 Digit1 | 2 3 Digit2 | 3 4 Digit3 | 4 5 Digit4 | 5 6 Digit5 | 6 7 Digit6 | 7 8 Digit7 | 8 9 Digit8 | 9 10 Digit9 | 0 11 Digit0
MINUS 12 Minus | EQUALS 13 Equal | BACKSPACE 14 Backspace | TAB 15 Tab
Q 16 KeyQ | W 17 KeyW | E 18 KeyE | R 19 KeyR | T 20 KeyT | Y 21 KeyY | U 22 KeyU | I 23 KeyI | O 24 KeyO | P 25 KeyP
LBRACKET 26 BracketLeft | RBRACKET 27 BracketRight | ENTER 28 Enter | CTRL 29 ControlLeft
A 30 KeyA | S 31 KeyS | D 32 KeyD | F 33 KeyF | G 34 KeyG | H 35 KeyH | J 36 KeyJ | K 37 KeyK | L 38 KeyL
SEMICOLON 39 Semicolon | APOSTROPHE 40 Quote | GRAVE 41 Backquote | SHIFT 42 ShiftLeft | BACKSLASH 43 Backslash
Z 44 KeyZ | X 45 KeyX | C 46 KeyC | V 47 KeyV | B 48 KeyB | N 49 KeyN | M 50 KeyM
COMMA 51 Comma | PERIOD 52 Period | SLASH 53 Slash | RSHIFT 54 ShiftRight | ALT 56 AltLeft | SPACE 57 Space
F1 59 F1 | F2 60 F2 | F3 61 F3 | F4 62 F4 | F5 63 F5 | F6 64 F6 | F7 65 F7 | F8 66 F8 | F9 67 F9 | F10 68 F10
F11 87 F11 | F12 88 F12 | RCTRL 157 ControlRight | RALT 184 AltRight
HOME 199 Home | UP 200 ArrowUp | PGUP 201 PageUp | LEFT 203 ArrowLeft | RIGHT 205 ArrowRight
END 207 End | DOWN 208 ArrowDown | PGDN 209 PageDown | INSERT 210 Insert | DELETE 211 Delete
```

- The builtins get one constant per row: `KEY_ESCAPE = 1`, `KEY_1 = 2`, …, `KEY_DELETE = 211`.
- `input.js` holds the same table as `const KEYS = [` followed by one row per line of the exact form `  ['ESCAPE', 1, 'Escape'],` (section 7.9).

### 4.6 Host media model (`host/media.go`, `assets.go`, `cmdlog.go`)

```go
package host

// AssetLoader returns the bytes of a project asset ("assets/…"), or ok=false if it does not exist.
type AssetLoader func(path string) (data []byte, ok bool)

// ValidAssetPath reports whether p is a valid asset path (section 7.4).
func ValidAssetPath(p string) bool

// KeyEvent scripts one key press for headless runs (section 7.6).
type KeyEvent struct {
	Frame int    `json:"frame"`
	Key   string `json:"key"`
	Hold  int    `json:"hold"` // 0 means 1
}

// Command is one logged host call (section 7.8).
type Command struct {
	Name string `json:"name"`
	Args []any  `json:"args"` // never nil ([] without arguments); int64, float64 or string; non-finite floats as "NaN", "Infinity", "-Infinity"
}

// CommandLog is the headless command log (section 7.8).
type CommandLog struct {
	Counts map[string]int `json:"counts"` // never nil
	Last   []Command      `json:"last"`   // never nil; oldest first; at most 64
}

// Media is the headless graphics, input and sound state of one run (section 7).
type Media struct { /* unexported fields */ }

func NewMedia(maxFrames int, events []KeyEvent, assets AssetLoader) *Media
```

- **Errors.** `Media` methods return a runtime error number (0 = OK); the interpreter raises it. A method with a result returns `(value, errNumber)`.
- **Invalid key events.** `NewMedia` skips events that `service.ValidateKeyEvents` would reject (it has no error result; `service` and the agent tool reject them before a run).
- **Image memory.** `Media.AllocatedBytes()` grows by 4 bytes per pixel when an image is loaded, or when a created image gets its first `SetPixel` (pixels are allocated lazily). It never shrinks.
- **Method set.** Part A chooses the method names. It needs one method per import row of section 4.1, plus:
  - `Frames() int`;
  - `Log() CommandLog` (a copy);
  - `AssetsMissing() []string` (never nil, first-seen order, no duplicates);
  - `Record(name string, args []any)`.
- **Ownership.** `MachineOptions` gains `MaxFrames int`, `KeyEvents []KeyEvent` and `Assets AssetLoader`. `Machine` gains `Media *Media`, built by `NewMachine`. The frame advance changes `Machine.ClockMs` (section 7.5), so `Media` gets a pointer to it, or the machine passes the clock in. Part A decides which.

### 4.7 Interpreter (`interp`)

```go
// Options gains:
	KeyEvents []host.KeyEvent // headless key script (section 7.6)
	Assets    host.AssetLoader // nil: every asset is missing
// MaxFrames (already there) now applies: 0 = no limit.

// Result gains:
	Frames        int             // completed Flips
	Log           host.CommandLog // section 7.8
	AssetsMissing []string        // never nil
```

- **Dispatch.** `hostCall` handles every new row in `interp/media.go`, one `switch` that calls `mc.Media`. `hostcall.go` keeps its P1 cases and adds one default branch that tries `it.mediaCall`. An unknown index still halts with `StopInternal`.
- **Logging.** `it.mediaCall` records each call with `mc.Media.Record`, before it runs the method:
  - String arguments are converted to Go strings from their UTF-16 units; at most 64 units are kept.
  - The trailing statement id of a `Stmt` row is left out.
- **Frame limit.** `Flip` past `MaxFrames` halts with `StopFrameLimit` (section 7.5).
- **Image memory.** Image pixel memory (`Media.AllocatedBytes()` growth) is charged through `it.alloc` and counts toward `MaxHeap`; exceeding it stops with `memory_limit`.
- **Suspending loads.** `LoadImage` and `LoadSound` return `[]any{int64(id)}`. At L2 the driver stores that value for the `res_i32` fetch, as it does for `input_line`.
- **Test** (`interp/media_test.go`, one table-free test per behaviour):
  1. `Flip` ×3 with `MaxFrames: 2` stops with `frame_limit`, `Frames == 2`, `VirtualMs == 33`.
  2. A key script `{frame: 1, key: "right", hold: 2}`: `KeyDown(KEY_RIGHT)` is False at frame 0, True at frames 1 and 2, False at 3. `KeyHit` is True once.
  3. `FixedStep(1/60)` is False before the first `Flip`, then True once per frame.
  4. `LoadImage` of an existing 3×2 PNG gives `ImageWidth 3`, `ImageHeight 2` and `GetPixel` colours; a missing path gives error 53 at its line and `AssetsMissing == ["assets/none.png"]`; `"x.png"` gives error 52.
  5. `CreateImage`/`SetPixel`/`GetPixel`: −1 for an untouched pixel, the colour after `SetPixel`, −1 out of range; `GetPixel` on a freed image gives error 5.
  6. The log: counts for a small program, and `Last` holds the last 64 entries in order, with String and Double arguments formatted as in section 7.8.
  The same tests run at L1, and once at L2 with chaos seed 1.

### 4.8 `service` and `reference`

```go
// service.RunOptions gains:
	MaxFrames int              // 0 = no limit
	KeyEvents []host.KeyEvent
	Assets    host.AssetLoader
// service.RunResponse gains:
	Frames        int              `json:"frames"`
	Commands      host.CommandLog  `json:"commands"`
	AssetsMissing []string         `json:"assets_missing"`
```

- `service.Run` copies the new options into `interp.Options` and the results back.
- **Bad key events.** `service.Run` returns only a `RunResponse`, so the check is a separate exported function: `service.ValidateKeyEvents(events []host.KeyEvent) error` returns a `*RequestError{Code: "bad_key"}` for an unknown key, a negative frame or a negative hold. `Run` calls it first and returns `RunResponse{Status: "bad_key"}` without taking a slot; the never-null fields stay non-null. Part G does its own early check (section 10), so it does not depend on this.
- **Reference topics:** three topics are appended after `data`, so the order test expects 21 topics: `graphics` (Screen, primitives, colours, images, sprites, camera), `game-loop` (Flip, DeltaTime, FixedStep, KeyDown/KeyHit, mouse) and `sound` (LoadSound, PlaySound, Sound, Beep). Each body stays ≤ 1,200 characters. Each example compiles, and the existing `TestTopicExamplesRun` builds it; the examples end by themselves (a loop that runs a few frames).

## 5. HTTP (Part B)

### 5.1 Runner page

The page of P2 §6.1 changes in one place: the script list becomes `core.js`, `console.js`, `gfx2d.js`, `input.js`, `audio.js`, `screen-view.js`, `runner.js`, in this order and with the same `ORIGIN/js/wasbas/runtime/` prefix. The CSP and the headers are unchanged. `wasbas_runner_test.go` asserts the exact page.

### 5.2 `GET /api/wasbas/asset`

Registered in `registerWasBasRoutes` with the P2 common rules (P2 §5): desktop read scope, `requireDesktopOperation`, a wrong method → 405 with `Allow: GET`.

| Request | Response |
|---|---|
| `?path=<workspace path>` | 200: the file bytes, `Content-Type: application/octet-stream`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`, `Content-Length` |

**Errors** (all JSON `{"error":"<code>"}`):
- 400 `bad_path`: the path contains a backslash, fails `project.ValidatePath` (called through `service.Project([]service.File{{Path: p}}, "")`, because `internal/server` does not import `project`), does not start with `WasBas/`, or does not have `assets` as its third segment (`WasBas/<project>/assets/…`);
- 404 `not_found`: no such regular file, or the desktop is off (as `/files/desktop/` answers);
- 413 `too_large`: the file is larger than 16 MiB (16,777,216 bytes).

**Reading.** The file is opened below the desktop workspace root through the same root-bound file system that `readRootBoundFile` uses (`internal/server/fileserver.go:191-192`), with the directory that `/files/desktop/` serves:
- `Stat` first: not a regular file → 404, size > 16 MiB → 413;
- then read through `io.LimitReader` (16 MiB + 1), so a file that grows meanwhile still gives 413.
`readRootBoundFile` itself is not called, because it reads the whole file with no limit. Symlinks that leave the root are refused, as the root-bound file system already does.

**Test** (`wasbas_asset_test.go`): 200 with the exact bytes of a file in a temp workspace; one 400 (`WasBas/p/src/main.bas`); 404; 413 (a sparse 16 MiB + 1 file); 405 for POST.

## 6. Runner protocol additions (Parts C and D)

### 6.1 New messages

| Direction | type | fields |
|---|---|---|
| runner → IDE | `wb:asset-request` | `runId`, `reqId` (integer 1…2³¹−1, counting up per run), `path` (string, already valid per section 7.4) |
| IDE → runner | `wb:asset` | `runId`, `reqId`, `ok` (boolean), `bytes` (ArrayBuffer ≤ 16 MiB in the transfer list, or `null`), `error` (`null` or one of `"not_found"`, `"too_large"`, `"bad_path"`, `"no_project"`, `"network"`) |
| runner → IDE | `wb:audio-blocked` | `runId` (at most once per run) |

- `wb:status` gains the state `loading`. It is posted when an asset wait lasts ≥ 200 ms, like `sleeping`.
- **Runner checks.** `checkRunnerMessage` accepts `wb:asset` with exactly these fields and rebuilds the object, as for `wb:run`. A reply whose `reqId` is not the pending request is dropped.
- **IDE checks.** `checkIncoming` accepts the two new runner messages under the P2 source and runId rules.

### 6.2 IDE side (`wasbas-run.js`, Part D)

- **Option.** `createRunner(options)` gains `assetRoot: () => string | null`: the project's workspace folder, which is the first two segments of the open path (`WasBas/<name>`; so `WasBas/x/src/a.bas` uses `WasBas/x/assets/`). It is `null` for an unsaved example, for a file outside `WasBas/` and for a file directly in `WasBas/`.
- **On `wb:asset-request`:**
  - without a root, reply `ok: false, error: "no_project"`;
  - otherwise `fetch('/api/wasbas/asset?path=' + encodeURIComponent(root + '/' + path), {credentials: 'same-origin'})` and map the answer:
    - 200 → `ok: true` with the bytes in the transfer list; a body over 16 MiB → `too_large`;
    - 400 → `bad_path`, 404 → `not_found`, 413 → `too_large`;
    - anything else or a network failure → `network`.
  - A reply for a run that is no longer current is not sent.
- **On `wb:audio-blocked`:** call the optional `onAudioBlocked()`. `wasbas.js` then prints `wasbas.run.audio_blocked` once per run as a line of its own through the console's `appendStdout` (the console panel has no system-line API, and `wasbas-console.js` stays unchanged).
- **Status.** `onStatus('loading')` shows `wasbas.run.loading`.
- **New i18n keys** (Part D; EN and DE text exactly, the 14 other locales are byte copies of `en.json`):

| key | en | de |
|---|---|---|
| `wasbas.run.loading` | Loading assets… | Lade Dateien… |
| `wasbas.run.audio_blocked` | Click the program to turn on sound | Programm anklicken, um den Ton einzuschalten |

## 7. Shared semantics (Go `host.Media` and the JS runtime implement exactly this)

### 7.1 Screen and drawing

- **Size.** The screen is 640×360 at start. `Screen w, h` needs both in 16…2048 (else error 5) and resizes and clears it. `ScreenWidth()`/`ScreenHeight()` return the current size.
- **Opening.** The graphics screen is *open* after the first call of `screen`, `clear`, `pset`, `line`, `rect`, `circle`, `ellipse`, `triangle`, `draw_text`, `draw_image` or `draw_sprite`, even when that call then returns error 5. `flip` does not open it. Only the browser uses the open flag (P3-4).
- **Colours.** A colour argument is masked with `&HFFFFFF`. The only exception is `SetPixel`, where a negative value means transparent.
- **Drawing calls.** `pset`, `line`, `rect`, `circle`, `ellipse`, `triangle` and `draw_text` never raise an error. A radius or size ≤ 0 or a non-finite coordinate draws nothing.
  - `PSet` fills the pixel `floor(x), floor(y)`.
  - `Rect x, y, w, h` is the box from (x, y) with width w and height h.
  - `filled` False strokes the outline with the current line width.
- **State calls:**
  - `LineWidth` clamps to 0.1…64; NaN gives 1.
  - `SetAlpha` clamps to 0…1; NaN gives 1. The value applies to all later drawing.
  - `SetBlend` takes 0 (normal, `source-over`), 1 (add, `lighter`) or 2 (multiply); anything else → error 5.
  - `TextSize` takes 6…128, else error 5. The default is 16.
  - `DrawText` draws at the top-left (x, y) with `fillText`, P3-6.
- **Camera.** `Camera x, y, zoom, angle` needs a finite zoom > 0 (else error 5). While it is on, world point (x, y) appears at the screen centre, scaled by `zoom` and rotated by `angle` degrees clockwise, for all later drawing. `CameraOff` restores the identity, where world = screen pixels with the origin at the top left.
- **Headless.** Headless runs keep only the state these rules need: size, open flag, line width, alpha, blend, text size, camera.

### 7.2 Images

- **Handles.** Image handles are 1, 2, 3, … in order of creation, never reused within a run. 0, a handle never issued and a freed handle are invalid (error 5).
- **Creating:**
  - `CreateImage w, h` needs both in 1…2048 (else error 5). All its pixels start transparent.
  - More than 1024 live images → error 7, for `CreateImage` and `LoadImage` alike.
- **Loading.** `LoadImage path`:
  - an invalid path (section 7.4) → error 52;
  - a missing file → error 53, and the path joins `assets_missing`;
  - a file that cannot be decoded, has a side of 0 or a side over 2048 pixels → error 53.
- **Frames.** `SetFrames img, fw, fh` needs 1 ≤ fw ≤ width and 1 ≤ fh ≤ height (else error 5). The frame count is then `(width \ fw) * (height \ fh)`, and frames go row by row. Without `SetFrames`, an image has one frame, the whole image.
- **Drawing images:**
  - `DrawImage img, x, y` draws the whole image with its top left at (x, y).
  - `DrawSprite img, x, y, angle, scale, frame` draws one frame centred on (x, y), rotated by `angle` degrees clockwise and scaled by `scale`. A frame outside 0…count−1 → error 5.
- **Pixels** (P3-7):
  - `SetPixel img, x, y, color`: a negative colour makes the pixel transparent, any other is opaque `color And &HFFFFFF`. Out-of-range x or y is ignored.
  - `GetPixel(img, x, y)` returns −1 for a transparent pixel or an out-of-range x or y, and the RGB colour otherwise.
  - A loaded image's pixel is opaque when alpha ≥ 128. Go decodes through `color.NRGBAModel`.
- **Freeing.** `FreeImage` makes the handle invalid.
- **Check order** (both engines):
  - `CreateImage` checks the size (5) before the live-image limit (7).
  - `LoadImage` checks the path (52) at the call. Missing, undecodable or a side over 2048 (53) is decided when the load completes. The live-image limit (7) is checked last, at completion.
  - A handle number is consumed only by a successful create or load.

### 7.3 Sounds

- **Handles.** Sound handles count 1, 2, … like images, in their own sequence.
- **Loading.** `LoadSound` uses the path rules of section 7.4: 52 for an invalid path, 53 for a missing file. Go checks existence only. The browser also gives 53 when `decodeAudioData` fails.
- **Effects.**
  - `PlaySound snd, volume, pan, pitch`: an invalid handle → error 5. Otherwise it clamps volume to 0…4, pan to −1…1 and pitch to 0.25…4; NaN gives the default.
  - `StopSound` stops every voice of that sound.
  - `FreeSound` stops it and invalidates the handle.
- **Tones.** `Sound freq, ms, wave` needs freq = 0 or 20…20000, ms in 1…10000 and wave 0 (square), 1 (triangle), 2 (sine) or 3 (sawtooth); else error 5.
  - The tone starts when the previous queued tone ends, or now if none is queued.
  - Freq 0 is silence of that length. The tone gain is 0.15.
- **Beep** queues `Sound 800, 250`.
- **Headless.** Headless runs keep handles and the validation only.

### 7.4 Asset paths

`ValidAssetPath(p)` (Go) and `validAssetPath(p)` (JS, in `core.js`) are true when all of these hold:
- `p` starts with `assets/` and is at most 240 UTF-16 units / bytes;
- every `/`-separated segment matches `^[A-Za-z0-9_][A-Za-z0-9 _.-]*$` and does not end with `.` or a space;
- there is at least one segment after `assets`.

This excludes `.`, `..`, empty segments, hidden files, backslashes, colons and absolute paths.

### 7.5 Frame advance (`Flip`)

When a `Flip` completes (headless: at once; browser: after the wait of section 7.10), in this order:
1. **Frame limit.** If `maxFrames > 0` and `frames == maxFrames`, stop with `frame_limit` (Go `StopFrameLimit`; JS throws `R.WasBasFrameLimit`). Nothing else changes.
2. **Count.** `frames++`.
3. **Clock** (headless only). `clockMs += floor(frames*1000/60) − floor((frames−1)*1000/60)`, so 3 frames add 50 ms.
4. **Delta.** `dt` is 1/60 headless. In the browser it is the seconds since the previous present, clamped to 0…0.25, and 1/60 for the first `Flip`.
5. **Accumulator.** `acc = min(acc + dt, 0.25)`.
6. **Key script** (headless only, section 7.6).

**Time functions:**
- `DeltaTime()` returns the `dt` of the last completed `Flip`, and 1/60 before the first.
- `FixedStep(step)` needs a finite step > 0 (else error 5). When `acc + 1e-9 >= step`, it sets `acc -= step` and returns True; otherwise it returns False.
- `SetFPS n` takes 0…1000 (else error 5); 0 means the display rate. Headless it changes nothing.
- `Millisecs()` returns `clockMs − startMs` headless, and `floor(performance.now() − runStart)` in the browser, both wrapped to Int32.

### 7.6 Input

- **Keys.**
  - `KeyDown(key)` is True while the key's down counter is > 0.
  - `KeyHit(key)` returns True when the key's hit counter is > 0 and resets it (P3-15).
  - A code that is not in the key table gives False.
- **Mouse.**
  - `MouseX()`/`MouseY()` are the pointer position in screen pixels, floored and clamped to 0…width−1 and 0…height−1; 0 while the canvas is hidden. Touch coordinates follow the same rule.
  - `MouseZ()` is the sum of wheel steps (one per `wheel` event with `deltaY ≠ 0`, +1 down, −1 up).
  - `MouseDown(b)`/`MouseHit(b)` use buttons 1 (left), 2 (right) and 3 (middle); other values give False.
- **Gamepad.**
  - `JoyCount()` counts connected pads.
  - `JoyDown(button, pad)` reads standard-mapping buttons 0…16 of pad 1…4.
  - `JoyAxis(axis, pad)` reads axes 0…3, with |v| < 0.15 read as 0.
  - Out-of-range arguments give False or 0.
- **Touch.** `TouchCount()`, then `TouchX(i)`/`TouchY(i)` for i = 1…count in screen pixels; others give 0. The primary touch also moves the mouse and holds button 1.
- **Key script** (headless). Events `{frame F ≥ 0, key, hold H ≥ 1}` (H = 0 counts as 1). Key names are matched case-insensitively in Go and JS.
  - The script is applied once at start (frames = 0) and after every frame advance. For each event in list order: if `F == frames`, the key's down counter and hit counter both go up by 1; if `F + H == frames`, its down counter goes down by 1.
  - An unknown key name, a `frame` that is not an integer ≥ 0, or a `hold` that is not an integer ≥ 0 is rejected before the run: Go `service` → `bad_key`, Node → throws, the agent tool → an error result.
- **Headless otherwise:** mouse, gamepad and touch read 0 / False.

### 7.7 Suspending loads (JS)

- The import sets `host.pending = {kind: 'asset', type: 'image' | 'sound', path, stmt}` and returns 1. An invalid path does not suspend: the import throws error 52 at once.
- **Perform (runner).** The runner requests the bytes (section 6) and decodes them. Then it sets one of:
  - `host.result.i32 = id`;
  - `host.result.error = {number: 53, stmt}`.
  After that it resumes.
- **Fetch.** `core.js` `res_i32` throws `new WasBasRuntimeError(error.number, error.stmt)` when `host.result.error` is set, and clears it. Otherwise it returns the value as before.
- **Perform (headless).** It always takes the error branch: 53, plus `assetsMissing.push(path)` if new.
- `flip` sets `host.pending = {kind: 'flip'}` and returns 1. Section 7.10 performs it.

### 7.8 Command log

- **Counts.** `counts[name]` counts the calls of every `wb_gfx`, `wb_in` and `wb_snd` import, by full name (e.g. `"wb_gfx.line"`).
- **Last.** `last` keeps the last 64 calls of `wb_gfx` and `wb_snd` imports (not `wb_in`), oldest first, as `{name, args}`.
- **Arguments.** `args` are the BASIC-visible arguments in parameter order, without a trailing statement id:
  - i32 → integer;
  - f64 → number; NaN, +∞ and −∞ → the strings `"NaN"`, `"Infinity"`, `"-Infinity"`;
  - String → its first 64 UTF-16 units, then made well-formed: a lone surrogate (cut or original) becomes U+FFFD. Go converts the cut units with `unicode/utf16.Decode`; JS applies `R.wellFormed` after cutting.
- **When.** A call is recorded once, when the import is entered (JS) or performed (Go), whether it then fails or not. A suspending call is recorded once.
- **Comparing.** Logs are compared after JSON parsing, number by number with `===` / `==`. Go writes JSON with `SetEscapeHTML(false)`.

`expect.log` and every serialized log have this shape:

```json
{"frames": 600, "counts": {"wb_gfx.clear": 600, "wb_gfx.flip": 600}, "last": [{"name": "wb_gfx.draw_sprite", "args": [1, 120.5, 300, 0, 1, 0]}]}
```

### 7.9 JS runtime contracts (Part C)

**`core.js`** gains:

```js
host.imports = { wb: host.wb, wb_gfx: {}, wb_in: {}, wb_snd: {} };  // the import object
host.performers = {};          // kind → function(pending): perform a non-core suspend request
host.commands = { counts: {}, last: [] };
host.recordCommands = !!options.recordCommands;
host.maxFrames = options.maxFrames > 0 ? options.maxFrames | 0 : 0;
host.assetsMissing = [];
host.result.error = null;
R.WasBasFrameLimit             // class, like WasBasStop
R.validAssetPath(p) → boolean  // section 7.4
R.defineImport(host, module, name, sig, fn)
```

- **`createHost` options.** It also accepts `keyEvents`, `gfxDevice`, `audioDevice` and `gamepads`: a function returning the `navigator.getGamepads()` list. `input.js`, `gfx2d.js` and `audio.js` read them. Node passes only `keyEvents`, `maxFrames` and `recordCommands`.
- **`host.perform()`** keeps sleep, input and slice. Any other kind calls `host.performers[kind](pending)`; an unknown kind throws an `Error`.
- **`R.defineImport`** installs `host.imports[module][name]`. `sig` has one letter per BASIC-level parameter:
  - `i` (i32), `d` (f64);
  - `s` (String, two wasm parameters ptr, len, decoded with `host.readStr`);
  - `t` (the trailing statement id: last, i32, never logged).
  The installed function decodes the arguments, records the call when `host.recordCommands` (section 7.8), then returns `fn(...decoded)`. When `recordCommands` is false and `sig` has no `s`, it must not allocate per call: use a fixed-arity wrapper.
- **Declaration form.** Each of `gfx2d.js`, `input.js` and `audio.js` declares every import with one line of the exact form `def('<name>', '<sig>', function (…) {` (or `def('<name>', '<sig>', fn);`). Here `def` is a local that binds `R.defineImport(host, '<module>', …)`. The sync test parses that form.
- **Signatures.** The `sig` of a row is its registry `Params` with `VI32` → `i`, `VF64` → `d`, `VStr` → `s`, and the last letter → `t` when `Stmt`.
- **Module installers.** `gfx2d.js`, `input.js` and `audio.js` register `R.modules.gfx2d`, `R.modules.input` and `R.modules.audio` like `console.js`. Every installer is called as `installer(host, options)`. Each creates its state (`host.gfx`, `host.input`, `host.snd`) and its imports.
  - `gfx2d.js` registers `host.performers.flip(arg)`. A number is the runner's present time: browser frame advance with a real `dt`, no clock step, no key script. Anything else (the request object `host.perform()` passes) means headless.
  - `core.js` registers `host.performers.asset`, which dispatches on `request.type` to `host.assetPerformers.image` (`gfx2d.js`) and `host.assetPerformers.sound` (`audio.js`). Headless, both call `R.assetMissing` (error 53 plus `assetsMissing`).
- **Top level.** None of the three touches the DOM at load time. Canvas, Web Audio and navigator code runs only when a device or source was passed in. So Node loads them through `vm`.
- **Browser exports:** `R.createCanvasDevice(canvas)` (gfx2d.js) and `R.createAudioDevice()` (audio.js).
- **Input methods.** `host.input` offers `keyDown(jsCode)`, `keyUp(jsCode)`, `allUp()`, `pointer(kind, id, isPrimary, pointerType, x, y, button)` and `wheel(deltaY)`, for `runner.js` to call from DOM events. x and y are already in screen pixels.
- **Node harness.** `node-host.mjs`:
  - `RUNTIME_FILES` becomes `['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js']`;
  - `instantiate` uses `host.imports`;
  - `runModule` accepts `maxFrames`, `keyEvents` and `recordCommands`;
  - the result gains `frames`, `commands` (`{counts, last}`) and `assetsMissing`;
  - a `WasBasFrameLimit` gives stop `frame_limit`.

### 7.10 Runner (`runner.js`, Part C)

- **Instantiating.** Instantiate with `host.imports`. Create the host with `recordCommands: false`, the canvas device, the audio device and `gamepads: () => (navigator.getGamepads ? navigator.getGamepads() : [])`.
- **Canvas.**
  - `boot()` creates `<canvas class="wb-canvas" hidden>` next to `#wb-screen`.
  - When `host.gfx.open` becomes true, the runner shows the canvas and hides `#wb-screen`.
  - The canvas has the screen size in pixels. CSS centres it and scales it to fit the viewport, keeping the aspect ratio, with `image-rendering: pixelated`.
- **Flip.**
  - Wait for `env.frame`. If `SetFPS n > 0`, keep waiting until at least `1000/n − 1` ms have passed since the last present.
  - Then call `host.performers.flip(now)`, present, and resume.
  - Before the first `Flip`, the render tick presents (P3-5).
- **Assets.** Post `wb:asset-request`, wait for `wb:asset` (at most 30 s, else error 53), decode, resume. Stop cancels the wait. Decoding:
  - images: `createImageBitmap(new Blob([bytes]), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'})`;
  - sounds: the audio device's `decodeAudioData`.
- **Events.**
  - `keydown` additionally calls `host.input.keyDown(event.code)`; `keyup` calls `keyUp`; `blur` calls `allUp()`.
  - Pointer and wheel events on the canvas map client coordinates to screen pixels through the canvas rect.
  - The first pointer or key event also resumes a suspended audio context.
- **Audio.** A sound call (`PlaySound`, `Sound`, `Beep`) creates or resumes the context and marks the run as using sound. A fresh context reports `suspended` until it starts, so the device counts as blocked only while the context is still suspended 250 ms after it was created. The runner checks at every yield and before `wb:exit`, and posts `wb:audio-blocked` once per run.
- **Run boundaries.** The audio device is reset (voices and queued tones stop) at the start of every run, and when a run ends with any status except `done`. After `done`, queued tones play out.
- **Assets.** A `wb:asset` reply with `ok: true` but `bytes: null` counts as a failed load (53).

## 8. IDE module contracts (Part D)

- **`wasbas.js`:**
  - passes `assetRoot` (the open project's workspace folder when it lies below `WasBas/`, else `null`) and `onAudioBlocked` to `createRunner`;
  - shows `wasbas.run.loading` for the `loading` state.
- **Budget.** `wasbas.js` must stay < 1100 lines (833 today); the change is a few lines.
- **No new IDE script files,** so the registration test's 8-script list is unchanged.

## 9. Examples (Part E)

### 9.1 New demos (gallery order 11–14)

All four are original games or toys, with their own names, art made in code and their own rules. They use genre mechanics only. They load no assets: sprites are built with `CreateImage`/`SetPixel` or drawn with primitives, and sounds use `Sound`/`Beep`.

| order | id | en title / de title | what it shows | tags |
|---|---|---|---|---|
| 11 | `catcher` | Star Catcher / Sternenfänger | a basket moved with ←/→ or the mouse catches falling stars and dodges comets; score, lives, tones | game, sprites, sound |
| 12 | `breaker` | Prism Breaker / Prismenbrecher | a paddle (mouse, touch or ←/→) bounces a ball into rows of prism blocks; particles, `SetBlend` add, `Sound` | game, mouse, sound |
| 13 | `cave` | Cave Flyer / Höhlenflieger | a ship climbs with Space/↑ (or gamepad button 0) through an endless scrolling cave; `Camera`, `FixedStep`, `JoyDown` | game, camera, physics |
| 14 | `swarm` | Sprite Swarm / Sprite-Schwarm | 5,000 bouncing sprites with a frame-rate readout; +/− or ↑/↓ change the count by 500 (100…20,000) | graphics, performance |

### 9.2 Rules (P2 §9.2 plus P3-23)

- `main.bas` ≤ 300 lines; it opens with a header comment and is commented in English.
- No `Rnd`/`Randomize`; each demo uses its own LCG.
- Demos with `frames` use no `Sin`, `Cos`, `Tan`, `Atn`, `Exp`, `Log` or `^`: host math is not bit-identical between Go and JS, and the Node stage compares logged arguments exactly.
- The game demos seed the LCG from `Millisecs()` at the first key or mouse press. Headless this is deterministic.
- Each demo calls `Screen` first and runs an endless `Do … Flip … Loop`; `KeyHit(KEY_ESCAPE)` ends it with `End`.
- **Headless:**
  - each demo runs to `frame_limit` with its `expect.json` frames and key events, within the P2 step budget (30,000,000 IR steps at L1);
  - the key events steer the game so that the log shows movement, a catch, a score or a bounce.
- **Frames.** The writer picks frames ≤ 600 for the games. For `swarm` it picks ≤ 30 frames at 5,000 sprites, inside the step budget.

### 9.3 Test files

- **`expect.json`** gains `frames` (int, 1…6000) and `key_events` (`[{frame, key, hold}]`), next to the P2 fields. The demo `demoInput` struct gains these fields.
- **`expect.log`:** the command log JSON of section 7.8, including `frames`. It is generated by `go test ./internal/wasbas/examples -run TestDemos -update` and reviewed by hand. The review checks that:
  - the counts match the frames: with `frames: N`, `wb_gfx.flip` and every once-per-frame call count N+1 (the call that hits the limit is logged too, section 7.8);
  - `last` shows plausible coordinates;
  - the script's keys show up as movement.
- **`expect.out`:** the stdout, usually empty for the games. It is still required.
- **`demoFiles`** gains `expect.log`.
- **`TestDemos`:** when `frames` is set, it expects stop `frame_limit` instead of `done` and compares `Result.Log` with `expect.log` at L1 and at L2 (chaos seed 1). Without `frames`, P2 behaviour is unchanged.
- **Gallery.** `galleryIDs` gets the four ids, and `wantDemos` becomes 14.

### 9.4 Node stage (`scripts/test-wasbas.mjs`)

For each demo with `frames`:
- `runModule(bytes, {keyEvents, maxFrames: frames, recordCommands: true, debugMap})` for each of the three profiles;
- the stop must be `frame_limit`;
- `{frames, counts, last}` must equal `expect.log` after JSON parsing, numbers compared with `===`.
Other demos keep the P2 check.

### 9.5 Graphics browser smoke test (Part D, `internal/server/wasbas_graphics_browser_test.go`)

- **Gate and helpers.** Same gate and helpers as `TestWasBasAppBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`, `wbnbPage`, `wbnbState`).
- **Run as:** `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasGraphicsBrowser -count=1 -timeout 15m`.
- **Fixture files.** Before opening the IDE, the test writes into the fixture's desktop workspace:
  - `WasBas/gfxtest/wasbas.json` and `WasBas/gfxtest/src/main.bas`;
  - `WasBas/gfxtest/assets/dot.png`, an 8×8 opaque magenta (`#FF00FF`) PNG made with `image/png`;
  - `WasBas/gfxtest/assets/blip.wav`, 0.1 s of a 440 Hz 16-bit mono PCM tone at 22,050 Hz.
- **Program:**

```basic
' gfxtest - P3 smoke program
Screen 320, 180
Dim dot = LoadImage("assets/dot.png")
Dim blip = LoadSound("assets/blip.wav")
PlaySound blip
Dim x As Double = 60
Do
    If KeyDown(KEY_RIGHT) Then x = x + 3
    If x > 280 Then x = 280
    Cls RGB(16, 32, 64)
    Rect 10, 10, 40, 40, RGB(0, 255, 0)
    DrawSprite dot, x, 120, 0, 6
    Flip
Loop
```

- **Steps:**
  1. Open the project in the IDE, using the open path the P2 smoke test or `WasBasApp.open` provides, and press Run.
  2. Wait until the run state is `running` and 1 s has passed.
  3. Screenshot the runner iframe's box (CDP `Page.captureScreenshot` with a clip; decode with `image/png`).
  4. Find both colours with a tolerance of ±40 per channel: the magenta box (≥ 100 pixels) and the green box (≥ 100 pixels).
  5. Hold Right through the rod keyboard for 600 ms, release, wait 300 ms, screenshot again.
  6. The magenta box's mean x must grow by ≥ 8 pixels, and the run must not have exited with an error.
  7. Press Stop. The run state becomes `stopped` within 2 s.

## 10. Agent tool (Part G)

| Param | Type | Note |
|---|---|---|
| `frames` | integer | `Flip` limit; 0 or missing → 300; > 6000 is clamped to 6000 (as `timeout_ms` is clamped); negative → `invalid_request` |
| `key_events` | array of `{frame: integer ≥ 0, key: string, hold: integer ≥ 0}` (hold 0 counts as 1, section 7.6) | > 1000 events → `invalid_request`; an unknown or empty key, or a negative or non-integer `frame`/`hold` → `bad_key`; a `KEY_` prefix in `key` is accepted and stripped |

- **Early check.** The tool checks `frames` and every key event itself (with `host.KeyCode`) before it reads or compiles anything, so it does not depend on how `service.Run` reports a bad event.

- **`run` output** gains:
  - `frames` (completed Flips; always present, 0 for console programs);
  - `commands` (`{counts, last}`), omitted when both are empty;
  - `assets_missing` (array, omitted when empty).
  The P2 fields stay as they are.
- **Assets.** A `path` run passes an `AssetLoader` that reads `<project folder>/<asset path>` from the desktop workspace:
  - at most 16 MiB per file, 64 MiB and 256 loads per run;
  - a file over a limit counts as missing.
  An inline `code` run passes nil, so every asset is missing.
- **Manual.** `prompts/tools_manuals/wasbas.md` replaces "Graphics and sound come in a later version" with a short section on the graphics/input/sound builtins, `frames`, `key_events`, `commands` and `assets_missing`. `TestToolSchemaManualSync` stays green.
- **Test** (`internal/tools/wasbas_test.go`), one test with one inline program:
  - it moves a rect while `KEY_RIGHT` is down and loads `assets/missing.png` only after frame 5;
  - run with `frames: 10` and `key_events: [{frame: 2, key: "right", hold: 3}]`;
  - expect stop `error` (53) after frame 5, `assets_missing: ["assets/missing.png"]`, and in `commands.last` the rect's x growing during frames 2–4.

## 11. Test policy and commands (P3-1)

**One focused check per behaviour:**

| Task | Test it adds (and no more) |
|---|---|
| A1 registry | `host_test.go`: row count 77; the P3 rows' flags (`Stmt` exactly on the stmt rows; `Fetch` exactly on load_image and load_sound); Phase 3; `modules()` case (section 4.4) |
| A2 media | `host/media_test.go`: `ValidAssetPath` (4 good, 6 bad), `KeyCode` (2 names), frame advance clock and limit, `FixedStep`, `SetPixel`/`GetPixel` binary alpha |
| A3 builtins + lowering + parser | builtin table check (every P3 builtin binds to an existing row, `Stmt`/`ErrCode` agree with the row's `Stmt`/`ErrCode`); the `Line` compile test (section 4.3); `RGB(1,2,3) = 66051` in one conformance-style interp test |
| A4 interpreter | `interp/media_test.go`, the six tests of section 4.7 |
| A5 service + reference | one `service.Run` test with frames, key events and a missing asset; topic order 21 |
| B1 runner page | the exact page assertion |
| B2 asset route | section 5.2 test |
| C1 core + node-host | `test-runtime-unit.mjs`: `validAssetPath` (3 cases), `defineImport` decoding + recording, `res_i32` error branch |
| C2 input.js | `test-runtime-unit.mjs`: key script frames 0–3 and `KeyHit` consumption, mirroring section 4.7 test 2 |
| C3 gfx2d.js | `test-runtime-unit.mjs`: frame limit, `FixedStep`, `SetPixel`/`GetPixel`, one error-5 case |
| C4 audio.js | `test-runtime-unit.mjs`: `Sound` validation and the handle error |
| C5 runner | `test-runner-unit.mjs`: a flip waits for a frame and presents once; an asset request round trip (fake IDE reply) resumes with the id; a failed reply gives error 53 at the right line; `wb:audio-blocked` once |
| C2–C4 sync | `host/js_sync_test.go`: signatures of all 51 rows and the 80-key table |
| C6 docs | none |
| D1 IDE | i18n test passes with the two keys; no new unit test (the smoke test covers the flow) |
| D2 smoke | section 9.5 |
| E1 harness changes | covered by E2/E3 goldens |
| E2/E3 demos | `TestDemos` + Node stage (section 9) |
| G1 agent | section 10 test |

**Commands:**
- per Go package: `go test ./internal/wasbas/<pkg>/ -count=1`;
- server: `go test ./internal/server -run '(?i)wasbas' -count=1`;
- tools: `go test ./internal/tools -run '(?i)wasbas' -count=1`;
- agent: `go test ./internal/agent -run '(?i)(wasbas|ToolSchemaManualSync)' -count=1`;
- ui guards: `go test ./ui -run '(?i)(wasbas|LineBudget|ShippedWebAssetsLoadNothingExternal)' -count=1`;
- Node: `npm run test:wasbas`.

Never run `go build ./...` or a repo-wide `go test ./...`: they take over 30 minutes here. Scope every command to its packages.

**Known foreign failures on main:** report them, do not fix them (P2 §11 list, re-checked at execution time). At 4c40eefd6 the ui line budget is already red for `synth-studio-model.js` (1103 lines) and `sysworld-foliage.js` (1198 lines).

## 12. Commit procedure

- P1 §12 and P2 §12 apply unchanged:
  - commit with `C:/disposable/wasbas/commit-paths.sh` (or `C:/disposable/wasbas/commit-hunks.mjs` for a file other sessions also edit);
  - run detect-changes before every commit;
  - never `git add`, `git commit` or `git stash`.
- **Impact analysis** (GitNexus `impact`, upstream) is required before editing any existing function:
  - `Use`, `Lookup`;
  - `modules`, `builtinCall`, `parseLine`, `hostCall`, `newInterp`, `Run`;
  - `service.Run`, `registerWasBasRoutes`;
  - the runner's `start`/`suspend`/`checkRunnerMessage`, `createHost`, `perform`, `runModule`, and `wasbas-run.js` `checkIncoming`.
  The index lacks most WasBas symbols, so `UNKNOWN` is expected. Confirm UNKNOWN with a scoped Grep, and stop on HIGH or CRITICAL.
- **Commit message types:** `feat`, `fix`, `test`, `docs`, scope `(wasbas)`.

## 13. Task index, dependencies and batches

Tasks are numbered per part. Within a part they run in order. Within a batch, different parts run in parallel.

| Part | Tasks (outline; the part file is authoritative) |
|---|---|
| A | A1 `Import.Stmt` + 51 rows + `Idx` constants + fetch name fix + `modules()` · A2 `keys.go`, `assets.go`, `cmdlog.go`, `media.go` + machine options · A3 builtins (gfx, input, sound, `Cls` overload, helpers) + `BindHost` stmt + `rgb` intrinsic + `parseLine` · A4 interpreter dispatch, options, result, log + `media_test.go` · A5 `service.Run` fields + three reference topics |
| B | B1 runner page script list · B2 `/api/wasbas/asset` |
| C | C1 `core.js` (imports object, `defineImport`, performers, `res_i32` error, `validAssetPath`, `WasBasFrameLimit`) + `node-host.mjs` · C2 `input.js` · C3 `gfx2d.js` (state, checks, headless, canvas device) · C4 `audio.js` · C5 `runner.js` + `wasbas-runner.css` + `test-runner-unit.mjs` + `BUDGET_FILES` · C6 `js_sync_test.go` + `documentation/wasbas.md` |
| D | D1 `wasbas-run.js` asset replies + `audio-blocked` + `loading` + `wasbas.js` wiring + i18n keys · D2 graphics smoke test |
| E | E1 `examples_test.go` (`frames`, `key_events`, `expect.log`, `frame_limit`, 14 ids) + Node stage + count pins · E2 `catcher` + `swarm` · E3 `breaker` + `cave` |
| G | G1 `frames`, `key_events`, output fields, workspace `AssetLoader`, schema, manual, test |

**Batches:**

| Batch | Tasks | Needs |
|---|---|---|
| 1 | A1, A2, B1, C1 | P2 only |
| 2 | A3, A4, C2, C3, C4 | batch 1 (A3/A4 need A1–A2; C2–C4 need C1) |
| 3 | A5, B2, C5, C6 | batch 2 (C6 needs A1, A2, C2–C4) |
| 4 | D1, E1, G1 | batch 3 (D1 needs C5 + B2; E1 needs A4 + C1–C4; G1 needs A5) |
| 5 | E2, E3 | batch 4 |
| 6 | D2 (graphics smoke) | all |

**After each batch:**
- `go test ./internal/wasbas/... -count=1`;
- the commands of the batch's tasks;
- `npm run test:wasbas` from batch 2 on.

## 14. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Go and JS state drift apart | Section 7 is the single description. The sync test pins the ABI; the Node stage compares the four demos' logs with the Go goldens in all three profiles. |
| New builtin names break P1/P2 programs | The corpus and demos run at every batch end (section 4.2). The coordinator decides any rename. |
| Canvas2D misses 60 fps at 5,000 sprites | Manual note (exit 8); the WebGL2 batcher is already planned for P5 (P3-2). |
| An asset wait hangs a run | 30 s timeout → error 53. Stop cancels the wait. Replies carry `reqId`. |
| Autoplay blocks sound in a browser | Resume on the first gesture in the runner, plus the localized hint (P3-18). |
| Headless Chrome screenshots miss canvas content | The smoke test reads big solid colour boxes with a tolerance. If CDP capture of the sandboxed frame fails, the D2 writer falls back to a full-page screenshot clipped to the iframe rect. |
| `res_i32` throwing during resume breaks the protocol | The fetch block runs after the rewind is complete (`resume/rewrite.go:194-208`), so a throw there is an ordinary import throw. C5's unit test covers it. |
| Gamepad API unavailable on plain-HTTP LAN origins | `JoyCount()` returns 0; the `cave` demo works with the keyboard. |

## 15. Change requests accepted from the part writers

- **Part C:** the import count is 51 (77 registry rows, `IdxSndBeep = 76`); the fetch-name fix in `resume/rewrite.go` and `ir/print.go` (Part A); the details of section 7 (opening calls, image check order, U+FFFD, `installer(host, options)`, `assetPerformers`, the 250 ms audio-blocked rule, run-boundary audio reset, `ok: true` + `bytes: null`, mouse clamp, key event validation); the `BUDGET_FILES` note. Test scope: C3's `runModule` frame-limit check, C4's headless `LoadSound` check and C5's `loading` status stay; the malformed-message and audio-resume assertions are dropped.
- **Parts B, D, G:** `internal/tools` may import `host` (section 3); the asset route reads through the root-bound file system with `Stat` + `io.LimitReader` and validates through `service.Project` (section 5.2); Part D owns the `createRunner` marker line in `ui/desktop_wasbas_registration_test.go`, Part G owns the schema property set in `internal/agent/wasbas_tool_test.go` (section 3); the agent tool's early check and range rules (section 10); the audio hint goes through `appendStdout` and `assetRoot` is the first two path segments (section 6.2). B1 stays in batch 1: the three scripts it lists give 404 until batch 2, and nothing loads the runner page in a browser before D2.
- **Part A:** Part A also owns `lower/bindings_test.go` and one case in `parser/parser_test.go` (section 3); the `Line` compile test uses `Dim s As String` / `Line Input s` (section 4.3); `service.ValidateKeyEvents` + `RunResponse{Status: "bad_key"}` (section 4.8); `NewMedia` skips invalid events and image pixel memory counts toward `MaxHeap` (sections 4.6, 4.7); a decoded side of 0 is error 53 (section 7.2). The `modules()` order is unit-tested in A1 and checked on a real program in A3's `TestP3StatementsCompile`.
- **Part E:** the gallery bridge `pendingDemos` in `examples_test.go` keeps the gallery checks green between E2 (11, 14) and E3 (12, 13), and E3 empties it; the server count pin follows `examples.IDs()` and Part E owns that test and the `examples.go` package-doc line (section 3); demos with `frames` avoid host math (section 9.2); key names are case-insensitive in both engines (section 7.6); `Command.Args` is never nil (section 4.6); N+1 counts (section 9.3); `swarm` also takes ↑/↓ (section 9.1).

## 16. Dry run (2026-12-05, base 4c40eefd6)

All six batches were applied with the plan applier to a scratch worktree (`D:/dev-scratch/wasbas-p3-dry`); the two shell steps the applier skips (the D1 locale copy loop and the E2/E3 `-update` goldens) were run as written. Results at each batch end:
- `go test ./internal/wasbas/...`: all packages ok; gofmt clean;
- batch 1–3: runtime unit 38 → 43 checks, runner unit 22 → 26 checks, server WasBas tests ok, `TestJSSyncImports` and `TestJSSyncKeys` ok after C6;
- batch 4: tools (incl. `TestWasBasRunScriptsKeysAndReportsCommandsAndMissingAssets`), agent and server ok; ui guards ok except the foreign line budget of section 11;
- batch 5: goldens reviewed (flip counts N+1; swarm 103,500 sprite draws match its key script); `npm run test:wasbas` 203 cases, 1252 runs, 14 demos OK (Go goldens = Node in all three profiles);
- batch 6: `TestWasBasGraphicsBrowser` and `TestWasBasAppBrowser` PASS (4.5 s and 4.1 s).
No plan text needed a fix from the dry run.

## 17. Execution (2026-12-05)

- **Waves.** Wave 1: Parts A, B, C in parallel (2a701cceb … 3fa5e45ac); wave 2: Parts D, E, G in parallel (135e89753 … 84ad25793). After each wave the repo files were byte-identical to the dry-run tree (93 of 93 at the end, goldens included).
- **Security review** (asset route, agent asset loader, decoders, runner messages): no Critical. Two Important findings, fixed:
  - 4859a6512: the IDE answered asset requests from the project open *now*; it now uses the project folder captured when the run started (section 6.2).
  - 9662d04d7: the browser decoded images and sounds before any size check. Amendment to P3-10: the runner reads image width and height from the header first (PNG, GIF, JPEG, WebP, BMP; any other format or a truncated header → error 53, a side outside 1…2048 → error 53) and reads a sound's duration from its container through an `<audio>` element first (not finite or outside (0, 120] seconds → error 53). Go's headless `LoadSound` only checks that the file exists, as before.
- **Demo input.** 3e139e2ba: `catcher/expect.json` keeps only the SPACE start, so the scripted run catches the first star (final SCORE 10, LIVES 3); the plan's movement keys made the basket miss it.
