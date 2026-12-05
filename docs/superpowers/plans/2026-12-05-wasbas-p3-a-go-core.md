# WasBas P3 — Part A: Go core

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the Go side of WasBas the P3 media surface:
- the 51 `wb_gfx`/`wb_in`/`wb_snd` host imports;
- their builtins, the `Line` graphics statement and the `RGB` intrinsic;
- the headless media state (screen, images, frame clock, key script, sounds, command log) in `host`;
- the interpreter dispatch, options and results;
- `service.Run` frames, key events and command log;
- three reference topics.

All of it follows P3 Part 0 (`docs/superpowers/plans/2026-12-05-wasbas-p3-0-overview.md`) sections 4 and 7.

**Architecture:**
- **Registry.** `host.Import` gains `Stmt`. 51 rows are appended (indexes 26…76), with `Idx…` constants in a second `iota` block. Fetch imports always live in module `wb`, so `resume` and the IR printer build `"wb." + h.Fetch`.
- **Modules.** `codegen.modules()` lists `core`, then `console`, `gfx2d`, `input` and `audio` in a fixed order, from the JSFiles of the emitted imports.
- **Media state.** `host.Media` (`media.go`) keeps only the state section 7 needs. `keys.go` holds the single Go key table. `assets.go` holds the asset path rule and the PNG/JPEG/GIF decoder. `cmdlog.go` holds the command log.
  - `NewMachine` builds a `Media` that advances `Machine.ClockMs` through a pointer.
- **Builtins.** They bind to the rows: hostErr rows use the P1 ErrCode path. Value rows with `Stmt` get the statement id appended by `lower` and raise their own errors in the host.
- **Interpreter.** `interp/media.go` is one switch that logs every call first, then calls `mc.Media`. Image pixel memory is charged to the interpreter heap limit.
- **Service.** `service.Run` copies `MaxFrames`, `KeyEvents` and `Assets` into `interp.Options` and the results back. `ValidateKeyEvents` rejects bad key scripts with a `bad_key` `RequestError`.

**Tech Stack:** Go 1.27.4, module `aurago`, standard library only (`image`, `image/color`, `image/png`, `image/jpeg`, `image/gif`, `unicode/utf16` inside `host`). Git Bash runs the commit helper.

**Tasks and batches** (Part 0 §13):
- A1 and A2 are batch 1;
- A3 and A4 are batch 2;
- A5 is batch 3.

Within the part, tasks run in order.

**Files:**
- Modify `internal/wasbas/host/registry.go`, `internal/wasbas/host/host_test.go` (A1)
- Modify `internal/wasbas/codegen/debugmap.go` (A1), `internal/wasbas/codegen/debugmap_test.go` (A1, A3)
- Modify `internal/wasbas/resume/rewrite.go`, `internal/wasbas/ir/print.go`: fetch name only (A1)
- Create `internal/wasbas/host/keys.go`, `assets.go`, `cmdlog.go`, `media.go`, `media_test.go`; modify `internal/wasbas/host/machine.go` (A2)
- Modify `internal/wasbas/builtins/builtins.go`, `console.go`, `builtins_test.go`; create `internal/wasbas/builtins/gfx.go`, `input.go`, `sound.go` (A3)
- Modify `internal/wasbas/lower/expr.go`, `internal/wasbas/lower/bindings_test.go` (A3; see change request 1)
- Modify `internal/wasbas/parser/stmt.go`, `internal/wasbas/parser/parser_test.go` (A3)
- Create `internal/wasbas/interp/media_test.go` (A3), then replace it (A4)
- Modify `internal/wasbas/reference/reference_test.go` (A3, A5)
- Modify `internal/wasbas/interp/interp.go`, `hostcall.go`; create `internal/wasbas/interp/media.go` (A4)
- Modify `internal/wasbas/service/run.go`, `run_test.go`, `internal/wasbas/reference/topics.go` (A5)

No extra Go files beyond Part 0 §3. Every Go file stays far below 800 lines; `host/media.go` is about 420.

---

### Task A1: `Import.Stmt`, the 51 media rows, `Idx` constants, the `wb` fetch name and `modules()`

**Files:**
- Modify: `internal/wasbas/host/registry.go`, `internal/wasbas/codegen/debugmap.go`, `internal/wasbas/resume/rewrite.go`, `internal/wasbas/ir/print.go`
- Test: `internal/wasbas/host/host_test.go`, `internal/wasbas/codegen/debugmap_test.go`

- [ ] **Step 1: Write the failing tests**

Edit: `internal/wasbas/host/host_test.go`
Old:
```go
	if len(Registry) != len(want) {
		t.Fatalf("Registry has %d rows, want %d", len(Registry), len(want))
	}
	for i, imp := range Registry {
```
New:
```go
	if len(Registry) != 77 {
		t.Fatalf("Registry has %d rows, want 77", len(Registry))
	}
	for i, imp := range Registry[:len(want)] {
```

Edit: `internal/wasbas/host/host_test.go`
Old:
```go
	if len(Registry[19].Params) != 2 || Registry[22].Params[0] != VStr || Registry[21].Params[0] != VF32 {
		t.Error("math_pow/parse_f64/fmt_f32 signatures")
	}
}
```
New:
```go
	if len(Registry[19].Params) != 2 || Registry[22].Params[0] != VStr || Registry[21].Params[0] != VF32 {
		t.Error("math_pow/parse_f64/fmt_f32 signatures")
	}
}

// TestP3Rows checks the 51 media rows of P3 Part 0 section 4.1 (indexes 26..76).
func TestP3Rows(t *testing.T) {
	names := strings.Fields("wb_gfx.screen wb_gfx.screen_width wb_gfx.screen_height wb_gfx.clear wb_gfx.pset wb_gfx.line wb_gfx.rect " +
		"wb_gfx.circle wb_gfx.ellipse wb_gfx.triangle wb_gfx.line_width wb_gfx.set_alpha wb_gfx.set_blend wb_gfx.text_size " +
		"wb_gfx.draw_text wb_gfx.camera wb_gfx.camera_off wb_gfx.load_image wb_gfx.create_image wb_gfx.free_image " +
		"wb_gfx.image_width wb_gfx.image_height wb_gfx.set_frames wb_gfx.draw_image wb_gfx.draw_sprite wb_gfx.set_pixel " +
		"wb_gfx.get_pixel wb_gfx.flip wb_gfx.set_fps wb_gfx.delta_time wb_gfx.fixed_step wb_gfx.millisecs " +
		"wb_in.key_down wb_in.key_hit wb_in.mouse_x wb_in.mouse_y wb_in.mouse_z wb_in.mouse_down wb_in.mouse_hit " +
		"wb_in.joy_count wb_in.joy_down wb_in.joy_axis wb_in.touch_count wb_in.touch_x wb_in.touch_y " +
		"wb_snd.load_sound wb_snd.play_sound wb_snd.stop_sound wb_snd.free_sound wb_snd.tone wb_snd.beep")
	stmt := nameSet("wb_gfx.load_image wb_gfx.create_image wb_gfx.image_width wb_gfx.image_height wb_gfx.get_pixel wb_gfx.fixed_step wb_snd.load_sound")
	fetch := nameSet("wb_gfx.load_image wb_snd.load_sound")
	susp := nameSet("wb_gfx.load_image wb_gfx.flip wb_snd.load_sound")
	errc := nameSet("wb_gfx.screen wb_gfx.set_blend wb_gfx.text_size wb_gfx.camera wb_gfx.free_image wb_gfx.set_frames " +
		"wb_gfx.draw_image wb_gfx.draw_sprite wb_gfx.set_pixel wb_gfx.set_fps wb_snd.play_sound wb_snd.stop_sound wb_snd.free_sound wb_snd.tone")
	jsFile := map[string]string{"wb_gfx": "gfx2d.js", "wb_in": "input.js", "wb_snd": "audio.js"}
	if len(names) != 51 {
		t.Fatalf("%d names, want 51", len(names))
	}
	for i, name := range names {
		imp := Registry[26+i]
		if imp.Module+"."+imp.Name != name || imp.Phase != 3 || imp.Doc == "" || imp.JSFile != jsFile[imp.Module] || imp.NoReturn {
			t.Errorf("row %d = %+v, want %s", 27+i, imp, name)
		}
		wantFetch := ""
		if fetch[name] {
			wantFetch = "res_i32"
		}
		if imp.Stmt != stmt[name] || imp.Suspends != susp[name] || imp.ErrCode != errc[name] || imp.Fetch != wantFetch {
			t.Errorf("%s: Stmt=%v Suspends=%v ErrCode=%v Fetch=%q", name, imp.Stmt, imp.Suspends, imp.ErrCode, imp.Fetch)
		}
		if imp.ErrCode && (len(imp.Results) != 1 || imp.Results[0] != VI32) {
			t.Errorf("%s: an ErrCode row returns one VI32", name)
		}
		if imp.Stmt && imp.Params[len(imp.Params)-1] != VI32 {
			t.Errorf("%s: a Stmt row ends with the VI32 statement id", name)
		}
		strs := 0
		for _, p := range imp.Params {
			if p == VStr {
				strs++
			}
		}
		if strs > 1 {
			t.Errorf("%s: %d String parameters, P3-24 allows one", name, strs)
		}
	}
	if IdxGfxScreen != 26 || IdxGfxFlip != 53 || IdxInKeyDown != 58 || IdxSndLoadSound != 71 || IdxSndBeep != 76 {
		t.Error("the Idx constants do not match the rows")
	}
	if Registry[IdxGfxDeltaTime].Results[0] != VF64 || Registry[IdxInJoyAxis].Results[0] != VF64 || len(Registry[IdxGfxTriangle].Params) != 8 {
		t.Error("delta_time/joy_axis/triangle signatures")
	}
}

// nameSet turns a space-separated list into a set.
func nameSet(s string) map[string]bool {
	m := map[string]bool{}
	for _, f := range strings.Fields(s) {
		m[f] = true
	}
	return m
}
```

Edit: `internal/wasbas/codegen/debugmap_test.go`
Old:
```go
		if !bytes.Equal(first.Wasm, again.Wasm) {
			t.Errorf("%s: two IDE-Run compilations differ", name)
		}
	}
}
```
New:
```go
		if !bytes.Equal(first.Wasm, again.Wasm) {
			t.Errorf("%s: two IDE-Run compilations differ", name)
		}
	}
}

// TestModulesFollowJSFiles checks the fixed module order of P3 Part 0 section 4.4:
// Flip and KeyDown imports give core, gfx2d, input.
func TestModulesFollowJSFiles(t *testing.T) {
	g := &gen{imports: []*importInfo{{name: "wb_gfx.flip"}, {name: "wb_in.key_down"}, {name: "wb.rt_error"}}}
	if got := g.modules(); !reflect.DeepEqual(got, []string{"core", "gfx2d", "input"}) {
		t.Errorf("Flip + KeyDown modules = %v", got)
	}
	g.imports = append(g.imports, &importInfo{name: "wb_snd.beep"}, &importInfo{name: "wb.print_str"})
	if got := g.modules(); !reflect.DeepEqual(got, []string{"core", "console", "gfx2d", "input", "audio"}) {
		t.Errorf("all modules = %v", got)
	}
}
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
go test ./internal/wasbas/host/ ./internal/wasbas/codegen/ -count=1
```
Expected:
- `FAIL aurago/internal/wasbas/host [build failed]` with `undefined: IdxGfxScreen` (and the other new `Idx…` names), plus `imp.Stmt undefined`;
- `--- FAIL: TestModulesFollowJSFiles` with `Flip + KeyDown modules = [core]`.

- [ ] **Step 3: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Use" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Lookup" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "modules" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "split" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "importLine" --direction upstream --repo .
```
`Use`/`Lookup` are not edited, but their table grows. Pick the entries in `internal/wasbas/host/registry.go`, `internal/wasbas/codegen/debugmap.go`, `internal/wasbas/resume/rewrite.go` and `internal/wasbas/ir/print.go` when the tool lists several symbols of one name.

Expected: callers inside `internal/wasbas` (`lower`, `rtlib`, `resume`, `codegen`, `ir` and their tests), risk LOW or MEDIUM, or `UNKNOWN` because the index lacks most WasBas symbols.
- Report the risk level.
- On HIGH or CRITICAL, stop and report.
- Treat `UNKNOWN` as unresolved and confirm it with `grep -rn "host.Use(\|host.Lookup(\|\.modules()\|\.split(\|importLine(" --include=*.go internal/wasbas`.

- [ ] **Step 4: Implement**

Edit: `internal/wasbas/host/registry.go`
Old:
```go
	ErrCode  bool
	NoReturn bool
```
New:
```go
	ErrCode  bool
	Stmt     bool // the last parameter is the statement id (P3-12); it is not a BASIC argument
	NoReturn bool
```

Edit: `internal/wasbas/host/registry.go`
Old:
```go
	{Module: "wb", Name: "res_str", Results: []ValType{VStr}, JSFile: "core.js", Phase: 1, Doc: "Pending string result"},
}
```
New:
```go
	{Module: "wb", Name: "res_str", Results: []ValType{VStr}, JSFile: "core.js", Phase: 1, Doc: "Pending string result"},
	// P3 media rows (P3 Part 0 section 4.1), indexes 26..76.
	{Module: "wb_gfx", Name: "screen", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Screen w, h: both 16..2048, else 5; resizes and clears; opens the screen"},
	{Module: "wb_gfx", Name: "screen_width", Results: []ValType{VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Current screen width (640 at start)"},
	{Module: "wb_gfx", Name: "screen_height", Results: []ValType{VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Current screen height (360 at start)"},
	{Module: "wb_gfx", Name: "clear", Params: []ValType{VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Cls colour: clears the graphics screen; opens the screen"},
	{Module: "wb_gfx", Name: "pset", Params: []ValType{VF64, VF64, VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Fills pixel floor(x), floor(y); opens the screen"},
	{Module: "wb_gfx", Name: "line", Params: []ValType{VF64, VF64, VF64, VF64, VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Line x1, y1 to x2, y2 in the line width; opens the screen"},
	{Module: "wb_gfx", Name: "rect", Params: []ValType{VF64, VF64, VF64, VF64, VI32, VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Box x, y, w, h, colour, filled (0 strokes); opens the screen"},
	{Module: "wb_gfx", Name: "circle", Params: []ValType{VF64, VF64, VF64, VI32, VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Circle x, y, r, colour, filled (0 strokes); opens the screen"},
	{Module: "wb_gfx", Name: "ellipse", Params: []ValType{VF64, VF64, VF64, VF64, VI32, VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Ellipse x, y, rx, ry, colour, filled (0 strokes); opens the screen"},
	{Module: "wb_gfx", Name: "triangle", Params: []ValType{VF64, VF64, VF64, VF64, VF64, VF64, VI32, VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Triangle of three points, colour, filled (0 strokes); opens the screen"},
	{Module: "wb_gfx", Name: "line_width", Params: []ValType{VF64}, JSFile: "gfx2d.js", Phase: 3, Doc: "Line width clamped to 0.1..64; NaN gives 1"},
	{Module: "wb_gfx", Name: "set_alpha", Params: []ValType{VF64}, JSFile: "gfx2d.js", Phase: 3, Doc: "Alpha clamped to 0..1; NaN gives 1"},
	{Module: "wb_gfx", Name: "set_blend", Params: []ValType{VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "0 normal, 1 add, 2 multiply; else 5"},
	{Module: "wb_gfx", Name: "text_size", Params: []ValType{VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Text size 6..128 (default 16); else 5"},
	{Module: "wb_gfx", Name: "draw_text", Params: []ValType{VF64, VF64, VStr, VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "fillText with its top left at x, y; opens the screen"},
	{Module: "wb_gfx", Name: "camera", Params: []ValType{VF64, VF64, VF64, VF64}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "World x, y at the screen centre, zoom (finite > 0, else 5), angle in degrees clockwise"},
	{Module: "wb_gfx", Name: "camera_off", JSFile: "gfx2d.js", Phase: 3, Doc: "Identity camera"},
	{Module: "wb_gfx", Name: "load_image", Params: []ValType{VStr, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Image handle; bad path 52, missing or undecodable 53, too many images 7"},
	{Module: "wb_gfx", Name: "create_image", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Transparent w x h image, both 1..2048, else 5; too many images 7"},
	{Module: "wb_gfx", Name: "free_image", Params: []ValType{VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Invalidates the handle; bad handle 5"},
	{Module: "wb_gfx", Name: "image_width", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Image width; bad handle 5"},
	{Module: "wb_gfx", Name: "image_height", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Image height; bad handle 5"},
	{Module: "wb_gfx", Name: "set_frames", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Frame size 1..width x 1..height, else 5; frames go row by row"},
	{Module: "wb_gfx", Name: "draw_image", Params: []ValType{VI32, VF64, VF64}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Whole image with its top left at x, y; bad handle 5; opens the screen"},
	{Module: "wb_gfx", Name: "draw_sprite", Params: []ValType{VI32, VF64, VF64, VF64, VF64, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "One frame centred on x, y, angle, scale; bad handle or frame 5; opens the screen"},
	{Module: "wb_gfx", Name: "set_pixel", Params: []ValType{VI32, VI32, VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Negative colour = transparent, else colour And &HFFFFFF; outside ignored; bad handle 5"},
	{Module: "wb_gfx", Name: "get_pixel", Params: []ValType{VI32, VI32, VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx2d.js", Phase: 3, Doc: "RGB colour, or -1 when transparent or outside; bad handle 5"},
	{Module: "wb_gfx", Name: "flip", Suspends: true, JSFile: "gfx2d.js", Phase: 3, Doc: "Frame advance: frame limit, count, clock, dt, accumulator, key script"},
	{Module: "wb_gfx", Name: "set_fps", Params: []ValType{VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 3, Doc: "0..1000 (0 = display rate); else 5"},
	{Module: "wb_gfx", Name: "delta_time", Results: []ValType{VF64}, JSFile: "gfx2d.js", Phase: 3, Doc: "dt of the last Flip; 1/60 before the first"},
	{Module: "wb_gfx", Name: "fixed_step", Params: []ValType{VF64, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "gfx2d.js", Phase: 3, Doc: "True and acc -= step when acc + 1e-9 >= step; step finite > 0, else 5"},
	{Module: "wb_gfx", Name: "millisecs", Results: []ValType{VI32}, JSFile: "gfx2d.js", Phase: 3, Doc: "Clock ms since the start, wrapped to Int32"},
	{Module: "wb_in", Name: "key_down", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "True while the key's down counter > 0"},
	{Module: "wb_in", Name: "key_hit", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "True when the key's hit counter > 0; resets it"},
	{Module: "wb_in", Name: "mouse_x", Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Pointer x in screen pixels; headless 0"},
	{Module: "wb_in", Name: "mouse_y", Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Pointer y in screen pixels; headless 0"},
	{Module: "wb_in", Name: "mouse_z", Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Sum of wheel steps; headless 0"},
	{Module: "wb_in", Name: "mouse_down", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Button 1..3 held; headless False"},
	{Module: "wb_in", Name: "mouse_hit", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Button 1..3 pressed since the last call; headless False"},
	{Module: "wb_in", Name: "joy_count", Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Connected gamepads; headless 0"},
	{Module: "wb_in", Name: "joy_down", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Button 0..16 of pad 1..4 held; headless False"},
	{Module: "wb_in", Name: "joy_axis", Params: []ValType{VI32, VI32}, Results: []ValType{VF64}, JSFile: "input.js", Phase: 3, Doc: "Axis 0..3 of pad 1..4, |v| < 0.15 reads 0; headless 0"},
	{Module: "wb_in", Name: "touch_count", Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Touches on the screen; headless 0"},
	{Module: "wb_in", Name: "touch_x", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Touch i x in screen pixels; headless 0"},
	{Module: "wb_in", Name: "touch_y", Params: []ValType{VI32}, Results: []ValType{VI32}, JSFile: "input.js", Phase: 3, Doc: "Touch i y in screen pixels; headless 0"},
	{Module: "wb_snd", Name: "load_sound", Params: []ValType{VStr, VI32}, Results: []ValType{VI32}, Suspends: true, Fetch: "res_i32", Stmt: true, JSFile: "audio.js", Phase: 3, Doc: "Sound handle; bad path 52, missing 53"},
	{Module: "wb_snd", Name: "play_sound", Params: []ValType{VI32, VF64, VF64, VF64}, Results: []ValType{VI32}, ErrCode: true, JSFile: "audio.js", Phase: 3, Doc: "Plays with volume 0..4, pan -1..1, pitch 0.25..4 clamped; bad handle 5"},
	{Module: "wb_snd", Name: "stop_sound", Params: []ValType{VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "audio.js", Phase: 3, Doc: "Stops every voice of the sound; bad handle 5"},
	{Module: "wb_snd", Name: "free_sound", Params: []ValType{VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "audio.js", Phase: 3, Doc: "Stops the sound and invalidates the handle; bad handle 5"},
	{Module: "wb_snd", Name: "tone", Params: []ValType{VF64, VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "audio.js", Phase: 3, Doc: "Queues a tone: freq 0 or 20..20000, ms 1..10000, wave 0..3; else 5"},
	{Module: "wb_snd", Name: "beep", JSFile: "audio.js", Phase: 3, Doc: "Queues Sound 800, 250"},
}
```

Edit: `internal/wasbas/host/registry.go`
Old:
```go
	IdxResStr    = 25
)
```
New:
```go
	IdxResStr    = 25
)

// Registry indexes of the P3 media imports (P3 Part 0 section 4.1), in row order.
const (
	IdxGfxScreen = 26 + iota
	IdxGfxScreenWidth
	IdxGfxScreenHeight
	IdxGfxClear
	IdxGfxPset
	IdxGfxLine
	IdxGfxRect
	IdxGfxCircle
	IdxGfxEllipse
	IdxGfxTriangle
	IdxGfxLineWidth
	IdxGfxSetAlpha
	IdxGfxSetBlend
	IdxGfxTextSize
	IdxGfxDrawText
	IdxGfxCamera
	IdxGfxCameraOff
	IdxGfxLoadImage
	IdxGfxCreateImage
	IdxGfxFreeImage
	IdxGfxImageWidth
	IdxGfxImageHeight
	IdxGfxSetFrames
	IdxGfxDrawImage
	IdxGfxDrawSprite
	IdxGfxSetPixel
	IdxGfxGetPixel
	IdxGfxFlip
	IdxGfxSetFPS
	IdxGfxDeltaTime
	IdxGfxFixedStep
	IdxGfxMillisecs
	IdxInKeyDown
	IdxInKeyHit
	IdxInMouseX
	IdxInMouseY
	IdxInMouseZ
	IdxInMouseDown
	IdxInMouseHit
	IdxInJoyCount
	IdxInJoyDown
	IdxInJoyAxis
	IdxInTouchCount
	IdxInTouchX
	IdxInTouchY
	IdxSndLoadSound
	IdxSndPlaySound
	IdxSndStopSound
	IdxSndFreeSound
	IdxSndTone
	IdxSndBeep
)
```

Edit: `internal/wasbas/codegen/debugmap.go`
Old:
```go
// modules lists the JS host modules: "core" always, "console" if a console.js import is emitted.
func (g *gen) modules() []string {
	out := []string{"core"}
	for _, ii := range g.imports {
		if imp, ok := host.Lookup(ii.name); ok && imp.JSFile == "console.js" {
			return append(out, "console")
		}
	}
	return out
}
```
New:
```go
// modules lists the JS host modules in a fixed order (P3 Part 0 section 4.4):
// "core" always, then "console", "gfx2d", "input" and "audio" for the JSFiles
// of the emitted imports.
func (g *gen) modules() []string {
	used := map[string]bool{}
	for _, ii := range g.imports {
		if imp, ok := host.Lookup(ii.name); ok {
			used[imp.JSFile] = true
		}
	}
	out := []string{"core"}
	for _, m := range []string{"console", "gfx2d", "input", "audio"} {
		if used[m+".js"] {
			out = append(out, m)
		}
	}
	return out
}
```

Edit: `internal/wasbas/resume/rewrite.go`
Old:
```go
		res, err := hostCall(r.m, rp.fetch, h.Module+"."+h.Fetch)
```
New:
```go
		res, err := hostCall(r.m, rp.fetch, "wb."+h.Fetch) // fetch imports always live in module wb
```

Edit: `internal/wasbas/ir/print.go`
Old:
```go
		b.WriteString(" fetch=" + h.Module + "." + h.Fetch)
```
New:
```go
		b.WriteString(" fetch=wb." + h.Fetch)
```

The fetch fix has no failing test in A1, because no builtin can call `LoadImage` yet. A3's `TestP3StatementsCompile` builds a `LoadImage` program at L2 and covers it (before the fix, `resume.Lower` fails with `unknown host import wb_gfx.res_i32`). P1's `fetch=wb.res_str` print golden (`ir/print_test.go:125`, `testdata/l2/ask.l2.ir:9`) is unchanged.

- [ ] **Step 5: Run the tests and confirm they pass**

```bash
go test ./internal/wasbas/host/ ./internal/wasbas/codegen/ ./internal/wasbas/resume/ ./internal/wasbas/ir/ -count=1
go vet ./internal/wasbas/host/ ./internal/wasbas/codegen/ ./internal/wasbas/resume/ ./internal/wasbas/ir/
gofmt -l internal/wasbas/host internal/wasbas/codegen internal/wasbas/resume internal/wasbas/ir
```
Expected: `ok` for each of the four packages; vet and gofmt print nothing. If gofmt lists a file, run `gofmt -w` on that file (whitespace only) and re-run the three commands.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): P3 media import rows, Import.Stmt, wb fetch imports and the module list" -- internal/wasbas/host/registry.go internal/wasbas/host/host_test.go internal/wasbas/codegen/debugmap.go internal/wasbas/codegen/debugmap_test.go internal/wasbas/resume/rewrite.go internal/wasbas/ir/print.go
```

---

### Task A2: Headless media state, key table, asset paths and command log

**Files:**
- Create: `internal/wasbas/host/keys.go`, `internal/wasbas/host/assets.go`, `internal/wasbas/host/cmdlog.go`, `internal/wasbas/host/media.go`
- Modify: `internal/wasbas/host/machine.go`
- Test: `internal/wasbas/host/media_test.go`

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/host/media_test.go`
```go
package host

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"strings"
	"testing"
)

func TestValidAssetPath(t *testing.T) {
	good := []string{"assets/dot.png", "assets/sprites/Hero 1.png", "assets/sfx/blip-2.wav", "assets/" + strings.Repeat("a", 233)}
	bad := []string{"x.png", "assets/", "assets/../secret.png", "assets/.hidden", "assets/a\x5cb.png", "assets/" + strings.Repeat("a", 234)}
	for _, p := range good {
		if !ValidAssetPath(p) {
			t.Errorf("ValidAssetPath(%q) = false, want true", p)
		}
	}
	for _, p := range bad {
		if ValidAssetPath(p) {
			t.Errorf("ValidAssetPath(%q) = true, want false", p)
		}
	}
}

func TestKeyCode(t *testing.T) {
	if len(Keys) != 80 {
		t.Fatalf("%d keys, want 80", len(Keys))
	}
	if c, ok := KeyCode("right"); !ok || c != 205 {
		t.Errorf("KeyCode(right) = %d, %v", c, ok)
	}
	if c, ok := KeyCode("ESCAPE"); !ok || c != 1 {
		t.Errorf("KeyCode(ESCAPE) = %d, %v", c, ok)
	}
	if _, ok := KeyCode("nokey"); ok {
		t.Error("KeyCode must reject an unknown name")
	}
}

func TestFrameAdvance(t *testing.T) {
	m := NewMachine(MachineOptions{StartMs: 1000, MaxFrames: 3})
	md := m.Media
	if md.DeltaTime() != 1.0/60 || md.Millisecs() != 0 {
		t.Fatalf("start: dt %v millisecs %d", md.DeltaTime(), md.Millisecs())
	}
	for i := 1; i <= 3; i++ {
		if md.Flip() {
			t.Fatalf("Flip %d stopped at the limit", i)
		}
	}
	if md.Frames() != 3 || m.ClockMs != 1050 || md.Millisecs() != 50 {
		t.Fatalf("after 3 Flips: frames %d clock %d millisecs %d", md.Frames(), m.ClockMs, md.Millisecs())
	}
	if !md.Flip() || md.Frames() != 3 || m.ClockMs != 1050 {
		t.Fatalf("Flip 4 must stop at the limit and change nothing: frames %d clock %d", md.Frames(), m.ClockMs)
	}
}

func TestFixedStep(t *testing.T) {
	md := NewMedia(0, nil, nil)
	if _, rc := md.FixedStep(0); rc != 5 {
		t.Fatalf("FixedStep(0) error %d, want 5", rc)
	}
	if ok, rc := md.FixedStep(1.0 / 60); ok != 0 || rc != 0 {
		t.Fatalf("before the first Flip: %d, %d", ok, rc)
	}
	md.Flip()
	first, _ := md.FixedStep(1.0 / 60)
	second, _ := md.FixedStep(1.0 / 60)
	if first != -1 || second != 0 {
		t.Fatalf("after one Flip: %d then %d, want -1 then 0", first, second)
	}
}

func TestPixelsBinaryAlpha(t *testing.T) {
	src := image.NewNRGBA(image.Rect(0, 0, 2, 1))
	src.SetNRGBA(0, 0, color.NRGBA{R: 200, G: 100, B: 50, A: 127})
	src.SetNRGBA(1, 0, color.NRGBA{R: 10, G: 20, B: 30, A: 128})
	var buf bytes.Buffer
	if err := png.Encode(&buf, src); err != nil {
		t.Fatal(err)
	}
	md := NewMedia(0, nil, func(p string) ([]byte, bool) { return buf.Bytes(), p == "assets/two.png" })
	img, rc := md.LoadImage("assets/two.png")
	if rc != 0 || img != 1 {
		t.Fatalf("LoadImage = %d, %d", img, rc)
	}
	a, _ := md.GetPixel(img, 0, 0)
	b, _ := md.GetPixel(img, 1, 0)
	if a != -1 || b != 0x0A141E {
		t.Fatalf("loaded pixels = %d, %#x; want -1 and 0xa141e", a, b)
	}
	c, rc := md.CreateImage(3, 3)
	if rc != 0 || c != 2 {
		t.Fatalf("CreateImage = %d, %d", c, rc)
	}
	if p, _ := md.GetPixel(c, 1, 1); p != -1 {
		t.Fatalf("untouched pixel = %d, want -1", p)
	}
	md.SetPixel(c, 1, 1, 0x7F123456)
	md.SetPixel(c, 2, 2, 0x00FF00)
	md.SetPixel(c, 2, 2, -5)
	md.SetPixel(c, 3, 0, 0xFFFFFF)
	p1, _ := md.GetPixel(c, 1, 1)
	p2, _ := md.GetPixel(c, 2, 2)
	p3, _ := md.GetPixel(c, 3, 0)
	if p1 != 0x123456 || p2 != -1 || p3 != -1 {
		t.Fatalf("pixels = %#x, %d, %d; want 0x123456, -1, -1", p1, p2, p3)
	}
	if rc := md.SetPixel(9, 0, 0, 1); rc != 5 {
		t.Fatalf("SetPixel on handle 9 = %d, want 5", rc)
	}
}
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
go test ./internal/wasbas/host/ -count=1
```
Expected: `FAIL aurago/internal/wasbas/host [build failed]` with `undefined: ValidAssetPath`, `undefined: Keys`, `undefined: KeyCode`, `unknown field MaxFrames in struct literal of type MachineOptions`, `undefined: NewMedia`.

- [ ] **Step 3: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "NewMachine" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "MachineOptions" --direction upstream --repo .
```
Expected: callers in `internal/wasbas/interp` (`Run` in `hostcall.go`) and `host` tests, risk LOW or MEDIUM, or `UNKNOWN`.
- Report the risk level.
- On HIGH or CRITICAL, stop and report.
- Treat `UNKNOWN` as unresolved and confirm it with `grep -rn "NewMachine(\|MachineOptions{" --include=*.go internal cmd`.

- [ ] **Step 4: Implement**

File: `internal/wasbas/host/keys.go`
```go
package host

import "strings"

// Key is one keyboard key: its BASIC name (constant KEY_<Name>), its DirectInput scancode and the
// browser KeyboardEvent.code that produces it.
type Key struct {
	Name   string
	Code   int
	JSCode string
}

// Keys is the P3 key table in scancode order (Part 0 section 4.5).
var Keys = []Key{
	{"ESCAPE", 1, "Escape"},
	{"1", 2, "Digit1"},
	{"2", 3, "Digit2"},
	{"3", 4, "Digit3"},
	{"4", 5, "Digit4"},
	{"5", 6, "Digit5"},
	{"6", 7, "Digit6"},
	{"7", 8, "Digit7"},
	{"8", 9, "Digit8"},
	{"9", 10, "Digit9"},
	{"0", 11, "Digit0"},
	{"MINUS", 12, "Minus"},
	{"EQUALS", 13, "Equal"},
	{"BACKSPACE", 14, "Backspace"},
	{"TAB", 15, "Tab"},
	{"Q", 16, "KeyQ"},
	{"W", 17, "KeyW"},
	{"E", 18, "KeyE"},
	{"R", 19, "KeyR"},
	{"T", 20, "KeyT"},
	{"Y", 21, "KeyY"},
	{"U", 22, "KeyU"},
	{"I", 23, "KeyI"},
	{"O", 24, "KeyO"},
	{"P", 25, "KeyP"},
	{"LBRACKET", 26, "BracketLeft"},
	{"RBRACKET", 27, "BracketRight"},
	{"ENTER", 28, "Enter"},
	{"CTRL", 29, "ControlLeft"},
	{"A", 30, "KeyA"},
	{"S", 31, "KeyS"},
	{"D", 32, "KeyD"},
	{"F", 33, "KeyF"},
	{"G", 34, "KeyG"},
	{"H", 35, "KeyH"},
	{"J", 36, "KeyJ"},
	{"K", 37, "KeyK"},
	{"L", 38, "KeyL"},
	{"SEMICOLON", 39, "Semicolon"},
	{"APOSTROPHE", 40, "Quote"},
	{"GRAVE", 41, "Backquote"},
	{"SHIFT", 42, "ShiftLeft"},
	{"BACKSLASH", 43, "Backslash"},
	{"Z", 44, "KeyZ"},
	{"X", 45, "KeyX"},
	{"C", 46, "KeyC"},
	{"V", 47, "KeyV"},
	{"B", 48, "KeyB"},
	{"N", 49, "KeyN"},
	{"M", 50, "KeyM"},
	{"COMMA", 51, "Comma"},
	{"PERIOD", 52, "Period"},
	{"SLASH", 53, "Slash"},
	{"RSHIFT", 54, "ShiftRight"},
	{"ALT", 56, "AltLeft"},
	{"SPACE", 57, "Space"},
	{"F1", 59, "F1"},
	{"F2", 60, "F2"},
	{"F3", 61, "F3"},
	{"F4", 62, "F4"},
	{"F5", 63, "F5"},
	{"F6", 64, "F6"},
	{"F7", 65, "F7"},
	{"F8", 66, "F8"},
	{"F9", 67, "F9"},
	{"F10", 68, "F10"},
	{"F11", 87, "F11"},
	{"F12", 88, "F12"},
	{"RCTRL", 157, "ControlRight"},
	{"RALT", 184, "AltRight"},
	{"HOME", 199, "Home"},
	{"UP", 200, "ArrowUp"},
	{"PGUP", 201, "PageUp"},
	{"LEFT", 203, "ArrowLeft"},
	{"RIGHT", 205, "ArrowRight"},
	{"END", 207, "End"},
	{"DOWN", 208, "ArrowDown"},
	{"PGDN", 209, "PageDown"},
	{"INSERT", 210, "Insert"},
	{"DELETE", 211, "Delete"},
}

// keyCodes maps an upper-case key name to its scancode.
var keyCodes = func() map[string]int {
	m := make(map[string]int, len(Keys))
	for _, k := range Keys {
		m[k.Name] = k.Code
	}
	return m
}()

// keyKnown marks the scancodes of the key table.
var keyKnown = func() (known [256]bool) {
	for _, k := range Keys {
		known[k.Code] = true
	}
	return known
}()

// KeyCode returns the scancode of a key name (case-insensitive), or false.
func KeyCode(name string) (int, bool) {
	c, ok := keyCodes[strings.ToUpper(name)]
	return c, ok
}

// keyIndex returns a scancode of the key table as an index into the key counters, or false.
func keyIndex(code int32) (int, bool) {
	if code < 0 || code > 255 || !keyKnown[code] {
		return 0, false
	}
	return int(code), true
}
```

File: `internal/wasbas/host/assets.go`
```go
package host

import (
	"bytes"
	"image"
	"image/color"
	"strings"

	// The image decoders LoadImage accepts (P3-10).
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
)

// AssetLoader returns the bytes of a project asset ("assets/…"), or ok=false if it does not exist.
type AssetLoader func(path string) (data []byte, ok bool)

// maxAssetPath is the longest valid asset path in bytes; only ASCII is valid, so bytes are UTF-16 units.
const maxAssetPath = 240

// ValidAssetPath reports whether p is a valid asset path (section 7.4).
func ValidAssetPath(p string) bool {
	rest, ok := strings.CutPrefix(p, "assets/")
	if !ok || rest == "" || len(p) > maxAssetPath {
		return false
	}
	for _, seg := range strings.Split(rest, "/") {
		if !validSegment(seg) {
			return false
		}
	}
	return true
}

// validSegment matches ^[A-Za-z0-9_][A-Za-z0-9 _.-]*$ and does not end with '.' or ' '.
func validSegment(s string) bool {
	if s == "" || s[len(s)-1] == '.' || s[len(s)-1] == ' ' {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		word := c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '_'
		if !word && (i == 0 || c != ' ' && c != '.' && c != '-') {
			return false
		}
	}
	return true
}

// asset reads an asset through the loader; a missing one joins AssetsMissing.
func (md *Media) asset(path string) ([]byte, bool) {
	var data []byte
	ok := false
	if md.assets != nil {
		data, ok = md.assets(path)
	}
	if !ok {
		md.noteMissing(path)
	}
	return data, ok
}

// decodeImage decodes a PNG, JPEG or GIF image into binary-alpha pixels (P3-7): a
// pixel is opaque when its alpha through color.NRGBAModel is >= 128. Other data, a
// side of 0 or a side over 2048 pixels gives false (error 53). The size is checked
// before the pixels are decoded.
func decodeImage(data []byte) (*mediaImage, bool) {
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || cfg.Width > maxImageSide || cfg.Height > maxImageSide {
		return nil, false
	}
	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, false
	}
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if w < 1 || h < 1 || w > maxImageSide || h > maxImageSide {
		return nil, false
	}
	img := &mediaImage{w: w, h: h, fw: w, fh: h, pix: make([]int32, w*h)}
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			c := color.NRGBAModel.Convert(src.At(b.Min.X+x, b.Min.Y+y)).(color.NRGBA)
			p := int32(-1)
			if c.A >= 128 {
				p = int32(c.R)<<16 | int32(c.G)<<8 | int32(c.B)
			}
			img.pix[y*w+x] = p
		}
	}
	return img, true
}
```

File: `internal/wasbas/host/cmdlog.go`
```go
package host

import (
	"math"
	"strings"
)

// Command is one logged host call (section 7.8).
type Command struct {
	Name string `json:"name"`
	Args []any  `json:"args"` // int64, float64 or string; non-finite floats as "NaN", "Infinity", "-Infinity"
}

// CommandLog is the headless command log (section 7.8).
type CommandLog struct {
	Counts map[string]int `json:"counts"` // never nil
	Last   []Command      `json:"last"`   // never nil; oldest first; at most 64
}

// lastKeep is how many calls CommandLog.Last keeps.
const lastKeep = 64

// argUnits is how many UTF-16 units of a String argument the log keeps.
const argUnits = 64

// cmdLog records the calls of the wb_gfx, wb_in and wb_snd imports.
type cmdLog struct {
	counts map[string]int
	ring   [lastKeep]Command
	n      int
}

// record counts a call by its full name and, unless it is a wb_in call, keeps it
// in the ring of the last 64 calls.
func (l *cmdLog) record(name string, args []any) {
	if l.counts == nil {
		l.counts = map[string]int{}
	}
	l.counts[name]++
	if strings.HasPrefix(name, "wb_in.") {
		return
	}
	out := make([]any, len(args))
	for i, a := range args {
		out[i] = logValue(a)
	}
	l.ring[l.n%lastKeep] = Command{Name: name, Args: out}
	l.n++
}

// snapshot returns a copy of the log with Last oldest first.
func (l *cmdLog) snapshot() CommandLog {
	out := CommandLog{Counts: make(map[string]int, len(l.counts)), Last: []Command{}}
	for k, v := range l.counts {
		out.Counts[k] = v
	}
	first := max(l.n-lastKeep, 0)
	for i := first; i < l.n; i++ {
		c := l.ring[i%lastKeep]
		out.Last = append(out.Last, Command{Name: c.Name, Args: append([]any{}, c.Args...)})
	}
	return out
}

// logValue converts one argument to its logged form: integers as int64, non-finite
// floats as strings, Strings cut to 64 UTF-16 units and made well-formed.
func logValue(a any) any {
	switch v := a.(type) {
	case int:
		return int64(v)
	case int32:
		return int64(v)
	case float64:
		switch {
		case math.IsNaN(v):
			return "NaN"
		case math.IsInf(v, 1):
			return "Infinity"
		case math.IsInf(v, -1):
			return "-Infinity"
		}
		return v
	case string:
		return clipUnits(UTF16(v))
	}
	return a
}

// clipUnits keeps the first argUnits UTF-16 units, then decodes them with
// unicode/utf16.Decode, so a lone surrogate (cut or original) becomes U+FFFD.
func clipUnits(u []uint16) string { return UTF8(u[:min(len(u), argUnits)]) }
```

File: `internal/wasbas/host/media.go`
```go
package host

import "math"

// Media limits and defaults (P3 Part 0 section 7).
const (
	defaultScreenW = 640
	defaultScreenH = 360
	minScreenSide  = 16
	maxScreenSide  = 2048
	maxImageSide   = 2048
	maxLiveImages  = 1024
	frameDt        = 1.0 / 60
	maxAcc         = 0.25
	stepEpsilon    = 1e-9
)

// KeyEvent scripts one key press for headless runs (section 7.6).
type KeyEvent struct {
	Frame int    `json:"frame"`
	Key   string `json:"key"`
	Hold  int    `json:"hold"` // 0 means 1
}

// scriptEvent is a KeyEvent with its key resolved to a scancode and hold >= 1.
type scriptEvent struct {
	code, frame, hold int
}

// mediaImage is one image: its size, its frame size and its pixels row by row
// (-1 = transparent). A created image has no pixel slice until its first SetPixel.
type mediaImage struct {
	w, h   int
	fw, fh int
	pix    []int32
}

// Media is the headless graphics, input and sound state of one run (section 7).
type Media struct {
	clock     *int64
	startMs   int64
	maxFrames int
	frames    int
	dt        float64
	acc       float64

	width, height int32
	open          bool
	lineWidth     float64
	alpha         float64
	blend         int32
	textSize      int32
	camOn         bool
	cam           [4]float64
	fps           int32

	images     map[int32]*mediaImage
	lastImage  int32
	sounds     map[int32]bool
	lastSound  int32
	allocBytes int64

	down   [256]int32
	hit    [256]int32
	script []scriptEvent

	assets  AssetLoader
	missing []string
	seen    map[string]bool

	log cmdLog
}

// NewMedia returns the start state of section 7: a 640x360 screen that is not
// open yet, no images or sounds, DeltaTime 1/60 and the key script applied at
// frame 0. maxFrames 0 means no frame limit. An event with an unknown key, a
// negative frame or a negative hold is ignored (service.Run rejects it before
// the run); hold 0 counts as 1. A nil assets loader makes every asset missing.
// The clock starts at 0; NewMachine points it at Machine.ClockMs.
func NewMedia(maxFrames int, events []KeyEvent, assets AssetLoader) *Media {
	md := &Media{clock: new(int64), maxFrames: max(maxFrames, 0), dt: frameDt, width: defaultScreenW, height: defaultScreenH, lineWidth: 1, alpha: 1, textSize: 16}
	md.images, md.sounds, md.seen = map[int32]*mediaImage{}, map[int32]bool{}, map[string]bool{}
	md.assets, md.missing = assets, []string{}
	for _, e := range events {
		code, ok := KeyCode(e.Key)
		if !ok || e.Frame < 0 || e.Hold < 0 {
			continue
		}
		md.script = append(md.script, scriptEvent{code: code, frame: e.Frame, hold: max(e.Hold, 1)})
	}
	md.applyScript()
	return md
}

// applyScript applies the key script for the current frame count, events in list
// order (section 7.6).
func (md *Media) applyScript() {
	for _, e := range md.script {
		if e.frame == md.frames {
			md.down[e.code]++
			md.hit[e.code]++
		}
		if e.frame+e.hold == md.frames {
			md.down[e.code]--
		}
	}
}

// Flip completes one frame advance (section 7.5): frame limit, count, clock,
// delta, accumulator, key script. It reports true when the frame limit stops the
// run; then nothing changes.
func (md *Media) Flip() bool {
	if md.maxFrames > 0 && md.frames == md.maxFrames {
		return true
	}
	md.frames++
	f := int64(md.frames)
	*md.clock += f*1000/60 - (f-1)*1000/60
	md.dt = frameDt
	md.acc = math.Min(md.acc+md.dt, maxAcc)
	md.applyScript()
	return false
}

// Frames returns the number of completed Flips.
func (md *Media) Frames() int { return md.frames }

// Screen opens the graphics screen, then resizes and clears it. Both sides must
// be 16..2048, else 5; the screen is open even then.
func (md *Media) Screen(w, h int32) int32 {
	md.open = true
	if w < minScreenSide || w > maxScreenSide || h < minScreenSide || h > maxScreenSide {
		return 5
	}
	md.width, md.height = w, h
	return 0
}

// ScreenWidth returns the screen width in pixels.
func (md *Media) ScreenWidth() int32 { return md.width }

// ScreenHeight returns the screen height in pixels.
func (md *Media) ScreenHeight() int32 { return md.height }

// Clear clears the graphics screen with rgb (Cls colour). Headless it only opens the screen.
func (md *Media) Clear(rgb int32) { md.open = true }

// PSet fills the pixel floor(x), floor(y). Headless it only opens the screen.
func (md *Media) PSet(x, y float64, rgb int32) { md.open = true }

// Line draws a line in the current line width. Headless it only opens the screen.
func (md *Media) Line(x1, y1, x2, y2 float64, rgb int32) { md.open = true }

// Rect draws the box x, y, w, h; filled 0 strokes it. Headless it only opens the screen.
func (md *Media) Rect(x, y, w, h float64, rgb, filled int32) { md.open = true }

// Circle draws a circle of radius r around x, y. Headless it only opens the screen.
func (md *Media) Circle(x, y, r float64, rgb, filled int32) { md.open = true }

// Ellipse draws an ellipse with radii rx and ry around x, y. Headless it only opens the screen.
func (md *Media) Ellipse(x, y, rx, ry float64, rgb, filled int32) { md.open = true }

// Triangle draws the triangle of three points. Headless it only opens the screen.
func (md *Media) Triangle(x1, y1, x2, y2, x3, y3 float64, rgb, filled int32) { md.open = true }

// DrawText draws text with its top left at x, y. Headless it only opens the screen.
func (md *Media) DrawText(x, y float64, text string, rgb int32) { md.open = true }

// LineWidth sets the line width, clamped to 0.1..64; NaN gives 1.
func (md *Media) LineWidth(w float64) { md.lineWidth = clampOr(w, 0.1, 64, 1) }

// SetAlpha sets the opacity of later drawing, clamped to 0..1; NaN gives 1.
func (md *Media) SetAlpha(a float64) { md.alpha = clampOr(a, 0, 1, 1) }

// SetBlend takes 0 (normal), 1 (add) or 2 (multiply), else 5.
func (md *Media) SetBlend(mode int32) int32 {
	if mode < 0 || mode > 2 {
		return 5
	}
	md.blend = mode
	return 0
}

// TextSize takes 6..128 pixels, else 5.
func (md *Media) TextSize(px int32) int32 {
	if px < 6 || px > 128 {
		return 5
	}
	md.textSize = px
	return 0
}

// Camera turns the camera on; zoom must be finite and > 0, else 5.
func (md *Media) Camera(x, y, zoom, angle float64) int32 {
	if !finite(zoom) || zoom <= 0 {
		return 5
	}
	md.camOn, md.cam = true, [4]float64{x, y, zoom, angle}
	return 0
}

// CameraOff restores the identity camera.
func (md *Media) CameraOff() { md.camOn = false }

// CreateImage creates a transparent w x h image: both 1..2048, else 5; with 1024
// live images, 7. The size is checked first (section 7.2).
func (md *Media) CreateImage(w, h int32) (int32, int32) {
	if w < 1 || w > maxImageSide || h < 1 || h > maxImageSide {
		return 0, 5
	}
	return md.addImage(&mediaImage{w: int(w), h: int(h), fw: int(w), fh: int(h)})
}

// LoadImage loads an asset image (section 7.2): an invalid path gives 52; a
// missing, undecodable or too large file 53 (a missing one joins AssetsMissing);
// the live-image limit, 7, is checked last.
func (md *Media) LoadImage(path string) (int32, int32) {
	if !ValidAssetPath(path) {
		return 0, 52
	}
	data, ok := md.asset(path)
	if !ok {
		return 0, 53
	}
	img, ok := decodeImage(data)
	if !ok {
		return 0, 53
	}
	id, rc := md.addImage(img)
	if rc == 0 {
		md.allocBytes += 4 * int64(len(img.pix))
	}
	return id, rc
}

// addImage issues the next image handle unless 1024 images are live (7). A
// handle number is consumed only here, on success.
func (md *Media) addImage(img *mediaImage) (int32, int32) {
	if len(md.images) >= maxLiveImages {
		return 0, 7
	}
	md.lastImage++
	md.images[md.lastImage] = img
	return md.lastImage, 0
}

// liveImage returns a live image, or nil for 0, a handle never issued or a freed one.
func (md *Media) liveImage(id int32) *mediaImage { return md.images[id] }

// FreeImage invalidates an image handle; an invalid one gives 5.
func (md *Media) FreeImage(id int32) int32 {
	if md.liveImage(id) == nil {
		return 5
	}
	delete(md.images, id)
	return 0
}

// ImageWidth returns the width of an image; an invalid handle gives 5.
func (md *Media) ImageWidth(id int32) (int32, int32) {
	img := md.liveImage(id)
	if img == nil {
		return 0, 5
	}
	return int32(img.w), 0
}

// ImageHeight returns the height of an image; an invalid handle gives 5.
func (md *Media) ImageHeight(id int32) (int32, int32) {
	img := md.liveImage(id)
	if img == nil {
		return 0, 5
	}
	return int32(img.h), 0
}

// SetFrames splits an image into fw x fh frames: 1 <= fw <= width and
// 1 <= fh <= height, else 5.
func (md *Media) SetFrames(id, fw, fh int32) int32 {
	img := md.liveImage(id)
	if img == nil || fw < 1 || int(fw) > img.w || fh < 1 || int(fh) > img.h {
		return 5
	}
	img.fw, img.fh = int(fw), int(fh)
	return 0
}

// DrawImage draws a whole image with its top left at x, y. It opens the screen,
// even when the handle is invalid (5).
func (md *Media) DrawImage(id int32, x, y float64) int32 {
	md.open = true
	if md.liveImage(id) == nil {
		return 5
	}
	return 0
}

// DrawSprite draws one frame centred on x, y, rotated and scaled. It opens the
// screen, even when the handle or the frame (outside 0..count-1) is invalid (5).
func (md *Media) DrawSprite(id int32, x, y, angle, scale float64, frame int32) int32 {
	md.open = true
	img := md.liveImage(id)
	if img == nil || frame < 0 || int(frame) >= (img.w/img.fw)*(img.h/img.fh) {
		return 5
	}
	return 0
}

// SetPixel sets one pixel of an image: a negative rgb makes it transparent, any
// other is opaque rgb And &HFFFFFF. Out-of-range x or y is ignored; an invalid
// handle gives 5.
func (md *Media) SetPixel(id, x, y, rgb int32) int32 {
	img := md.liveImage(id)
	if img == nil {
		return 5
	}
	if x < 0 || int(x) >= img.w || y < 0 || int(y) >= img.h {
		return 0
	}
	if img.pix == nil {
		img.pix = make([]int32, img.w*img.h)
		for i := range img.pix {
			img.pix[i] = -1
		}
		md.allocBytes += 4 * int64(len(img.pix))
	}
	p := int32(-1)
	if rgb >= 0 {
		p = rgb & 0xFFFFFF
	}
	img.pix[int(y)*img.w+int(x)] = p
	return 0
}

// GetPixel returns -1 for a transparent pixel or an out-of-range x or y, else its
// RGB colour; an invalid handle gives 5.
func (md *Media) GetPixel(id, x, y int32) (int32, int32) {
	img := md.liveImage(id)
	if img == nil {
		return 0, 5
	}
	if x < 0 || int(x) >= img.w || y < 0 || int(y) >= img.h || img.pix == nil {
		return -1, 0
	}
	return img.pix[int(y)*img.w+int(x)], 0
}

// SetFPS takes 0..1000 frames per second (0 = the display rate), else 5.
// Headless it changes nothing else.
func (md *Media) SetFPS(n int32) int32 {
	if n < 0 || n > 1000 {
		return 5
	}
	md.fps = n
	return 0
}

// DeltaTime returns the dt of the last completed Flip, 1/60 before the first.
func (md *Media) DeltaTime() float64 { return md.dt }

// FixedStep returns -1 (True) and uses up step seconds of the accumulator when
// acc + 1e-9 >= step, else 0. step must be finite and > 0, else 5.
func (md *Media) FixedStep(step float64) (int32, int32) {
	if !finite(step) || step <= 0 {
		return 0, 5
	}
	if md.acc+stepEpsilon >= step {
		md.acc -= step
		return -1, 0
	}
	return 0, 0
}

// Millisecs returns the clock minus the start time, wrapped to Int32.
func (md *Media) Millisecs() int32 { return int32(*md.clock - md.startMs) }

// KeyDown returns -1 (True) while the key's down counter is > 0; codes outside
// the key table give 0.
func (md *Media) KeyDown(code int32) int32 {
	if i, ok := keyIndex(code); ok && md.down[i] > 0 {
		return -1
	}
	return 0
}

// KeyHit returns -1 (True) and resets the key's hit counter when it is > 0 (P3-15).
func (md *Media) KeyHit(code int32) int32 {
	if i, ok := keyIndex(code); ok && md.hit[i] > 0 {
		md.hit[i] = 0
		return -1
	}
	return 0
}

// MouseX returns the pointer x; headless runs have no pointer (0).
func (md *Media) MouseX() int32 { return 0 }

// MouseY returns the pointer y; headless runs have no pointer (0).
func (md *Media) MouseY() int32 { return 0 }

// MouseZ returns the sum of wheel steps; headless 0.
func (md *Media) MouseZ() int32 { return 0 }

// MouseDown reports a held mouse button; headless False (0).
func (md *Media) MouseDown(button int32) int32 { return 0 }

// MouseHit reports a mouse button press; headless False (0).
func (md *Media) MouseHit(button int32) int32 { return 0 }

// JoyCount returns the number of connected gamepads; headless 0.
func (md *Media) JoyCount() int32 { return 0 }

// JoyDown reports a held gamepad button; headless False (0).
func (md *Media) JoyDown(button, pad int32) int32 { return 0 }

// JoyAxis returns a gamepad axis; headless 0.
func (md *Media) JoyAxis(axis, pad int32) float64 { return 0 }

// TouchCount returns the number of touches; headless 0.
func (md *Media) TouchCount() int32 { return 0 }

// TouchX returns the x of touch i; headless 0.
func (md *Media) TouchX(i int32) int32 { return 0 }

// TouchY returns the y of touch i; headless 0.
func (md *Media) TouchY(i int32) int32 { return 0 }

// LoadSound checks an asset sound (section 7.3): an invalid path gives 52, a
// missing file 53 (it joins AssetsMissing). Headless runs only check that it exists.
func (md *Media) LoadSound(path string) (int32, int32) {
	if !ValidAssetPath(path) {
		return 0, 52
	}
	if _, ok := md.asset(path); !ok {
		return 0, 53
	}
	md.lastSound++
	md.sounds[md.lastSound] = true
	return md.lastSound, 0
}

// PlaySound plays a sound; an invalid handle gives 5. Volume, pan and pitch are
// clamped, never errors, so headless runs only check the handle.
func (md *Media) PlaySound(id int32, volume, pan, pitch float64) int32 { return md.soundRC(id) }

// StopSound stops every voice of a sound; an invalid handle gives 5.
func (md *Media) StopSound(id int32) int32 { return md.soundRC(id) }

// FreeSound stops a sound and invalidates its handle; an invalid one gives 5.
func (md *Media) FreeSound(id int32) int32 {
	if !md.sounds[id] {
		return 5
	}
	delete(md.sounds, id)
	return 0
}

// Tone queues a tone: freq 0 or 20..20000, ms 1..10000, wave 0..3, else 5.
func (md *Media) Tone(freq float64, ms, wave int32) int32 {
	if !(freq == 0 || (freq >= 20 && freq <= 20000)) || ms < 1 || ms > 10000 || wave < 0 || wave > 3 {
		return 5
	}
	return 0
}

// Beep queues Sound 800, 250; headless runs keep no tone queue.
func (md *Media) Beep() {}

// soundRC returns 0 for a live sound handle, else 5.
func (md *Media) soundRC(id int32) int32 {
	if !md.sounds[id] {
		return 5
	}
	return 0
}

// Log returns a copy of the command log (section 7.8).
func (md *Media) Log() CommandLog { return md.log.snapshot() }

// AssetsMissing returns the missing asset paths in first-seen order, never nil.
func (md *Media) AssetsMissing() []string { return append([]string{}, md.missing...) }

// Record logs one call of a wb_gfx, wb_in or wb_snd import with its BASIC-visible
// arguments (int64, float64 or string; section 7.8).
func (md *Media) Record(name string, args []any) { md.log.record(name, args) }

// AllocatedBytes returns the pixel memory the images have taken so far. Like the
// interpreter's heap count, it never shrinks.
func (md *Media) AllocatedBytes() int64 { return md.allocBytes }

// noteMissing adds path to AssetsMissing once.
func (md *Media) noteMissing(path string) {
	if !md.seen[path] {
		md.seen[path] = true
		md.missing = append(md.missing, path)
	}
}

// clampOr clamps v to lo..hi; NaN gives def.
func clampOr(v, lo, hi, def float64) float64 {
	if math.IsNaN(v) {
		return def
	}
	return math.Max(lo, math.Min(v, hi))
}

// finite reports a value that is neither NaN nor infinite.
func finite(v float64) bool { return !math.IsNaN(v) && !math.IsInf(v, 0) }
```

Edit: `internal/wasbas/host/machine.go`
Old:
```go
// MachineOptions configure a Machine. MaxOutput 0 means unlimited.
type MachineOptions struct {
	Stdin     []string
	Keys      string
	StartMs   int64
	MaxOutput int
}
```
New:
```go
// MachineOptions configure a Machine. MaxOutput 0 means unlimited; MaxFrames 0
// means no frame limit. KeyEvents and Assets feed the media state (section 7).
type MachineOptions struct {
	Stdin     []string
	Keys      string
	StartMs   int64
	MaxOutput int
	MaxFrames int
	KeyEvents []KeyEvent
	Assets    AssetLoader
}
```

Edit: `internal/wasbas/host/machine.go`
Old:
```go
type Machine struct {
	Screen  *Screen
	ClockMs int64
	Touched bool
```
New:
```go
type Machine struct {
	Screen  *Screen
	ClockMs int64
	Touched bool
	Media   *Media
```

Edit: `internal/wasbas/host/machine.go`
Old:
```go
// NewMachine returns a machine with an empty 80x25 screen and the clock at StartMs.
func NewMachine(o MachineOptions) *Machine {
	return &Machine{Screen: NewScreen(), ClockMs: o.StartMs, stdin: o.Stdin, keys: UTF16(o.Keys), maxOutput: o.MaxOutput}
}
```
New:
```go
// NewMachine returns a machine with an empty 80x25 screen, the clock at StartMs
// and fresh media state whose frame advance moves the same clock.
func NewMachine(o MachineOptions) *Machine {
	m := &Machine{Screen: NewScreen(), ClockMs: o.StartMs, stdin: o.Stdin, keys: UTF16(o.Keys), maxOutput: o.MaxOutput}
	m.Media = NewMedia(o.MaxFrames, o.KeyEvents, o.Assets)
	m.Media.clock, m.Media.startMs = &m.ClockMs, o.StartMs
	return m
}
```

- [ ] **Step 5: Run the tests and confirm they pass**

```bash
go test ./internal/wasbas/host/ ./internal/wasbas/interp/ -count=1
go vet ./internal/wasbas/host/
gofmt -l internal/wasbas/host
```
Expected: `ok  	aurago/internal/wasbas/host` and `ok  	aurago/internal/wasbas/interp`; vet and gofmt print nothing. If gofmt lists a file, run `gofmt -w` on it (whitespace only) and re-run.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): headless media state, key table, asset paths and command log" -- internal/wasbas/host/keys.go internal/wasbas/host/assets.go internal/wasbas/host/cmdlog.go internal/wasbas/host/media.go internal/wasbas/host/media_test.go internal/wasbas/host/machine.go
```

---

### Task A3: Graphics, input and sound builtins; `Cls` overload; `BindHost` statement id; `rgb`; `Line` statement

**Files:**
- Modify: `internal/wasbas/builtins/builtins.go`, `internal/wasbas/builtins/console.go`
- Create: `internal/wasbas/builtins/gfx.go`, `internal/wasbas/builtins/input.go`, `internal/wasbas/builtins/sound.go`
- Modify: `internal/wasbas/lower/expr.go`, `internal/wasbas/parser/stmt.go`
- Test: `internal/wasbas/builtins/builtins_test.go`, `internal/wasbas/lower/bindings_test.go`, `internal/wasbas/parser/parser_test.go`, `internal/wasbas/codegen/debugmap_test.go`, `internal/wasbas/interp/media_test.go` (new), `internal/wasbas/reference/reference_test.go`

- [ ] **Step 1: Write the failing tests**

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
	"aurago/internal/wasbas/types"
)
```
New:
```go
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/types"
)
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
var intrinsics = "len abs sgn int fix cint clng csng cdbl min max lbound ubound"
```
New:
```go
var intrinsics = "len abs sgn int fix cint clng csng cdbl min max lbound ubound rgb"

// p3Graphics, p3Input and p3Sound are the P3 builtins in table order (P3 Part 0 section 4.2).
const p3Graphics = "Screen ScreenWidth ScreenHeight PSet Line Rect Circle Ellipse Triangle LineWidth SetAlpha SetBlend TextSize DrawText " +
	"Camera CameraOff LoadImage CreateImage FreeImage ImageWidth ImageHeight SetFrames DrawImage DrawSprite SetPixel GetPixel " +
	"Flip SetFPS DeltaTime FixedStep Millisecs RGB"

const p3Input = "KeyDown KeyHit MouseX MouseY MouseZ MouseDown MouseHit JoyCount JoyDown JoyAxis TouchCount TouchX TouchY"

const p3Sound = "LoadSound PlaySound StopSound FreeSound Sound Beep"

// p3Order is the P3 part of the table order: graphics, input with one KEY_
// constant per host.Keys row, then sound.
func p3Order() string {
	keys := make([]string, len(host.Keys))
	for i, k := range host.Keys {
		keys[i] = "KEY_" + k.Name
	}
	return p3Graphics + " " + p3Input + " " + strings.Join(keys, " ") + " " + p3Sound
}
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
	if got := strings.Join(names, " "); got != tableOrder {
		t.Fatalf("All =\n%s\nwant\n%s", got, tableOrder)
	}
```
New:
```go
	want := tableOrder + " " + p3Order()
	if got := strings.Join(names, " "); got != want {
		t.Fatalf("All =\n%s\nwant\n%s", got, want)
	}
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
	cats := map[string]bool{"string": true, "math": true, "console": true, "array": true, "data": true, "control": true, "constant": true}
	host := map[string]bool{}
	for _, n := range strings.Fields(hostNames) {
		host["wb."+n] = true
	}
```
New:
```go
	cats := map[string]bool{"string": true, "math": true, "console": true, "array": true, "data": true, "control": true, "constant": true, "graphics": true, "input": true, "sound": true}
	known := map[string]bool{}
	for _, n := range strings.Fields(hostNames) {
		known["wb."+n] = true
	}
	for _, imp := range host.Registry {
		if imp.Phase == 3 {
			known[imp.Module+"."+imp.Name] = true
		}
	}
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
		if b.DocEN == "" || b.Phase != 1 || !cats[b.Category] || len(b.Overloads) == 0 {
```
New:
```go
		if b.DocEN == "" || (b.Phase != 1 && b.Phase != 3) || !cats[b.Category] || len(b.Overloads) == 0 {
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
			case BindHost:
				if !host[o.Target] {
```
New:
```go
			case BindHost:
				if !known[o.Target] {
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
	if strings.Join(got, " ") != strings.Join(want, " ") {
		t.Errorf("$ aliases = %v, want %v", got, want)
	}
}
```
New:
```go
	if strings.Join(got, " ") != strings.Join(want, " ") {
		t.Errorf("$ aliases = %v, want %v", got, want)
	}
}

// TestP3Bindings checks every Phase 3 builtin against the host registry: the
// target exists and is Phase 3, and Stmt/ErrCode/params/Suspends agree (P3-12).
func TestP3Bindings(t *testing.T) {
	n := 0
	bound := map[string]bool{}
	for _, b := range All {
		if b.Phase != 3 {
			continue
		}
		n++
		for _, o := range b.Overloads {
			if o.Bind != BindHost {
				continue
			}
			imp, ok := host.Lookup(o.Target)
			if !ok || imp.Phase != 3 {
				t.Errorf("%s: target %q is not a Phase 3 import", b.Name, o.Target)
				continue
			}
			bound[o.Target] = true
			want := len(o.Params)
			if imp.Stmt {
				want++
			}
			if o.ErrCode != imp.ErrCode || (o.Stmt && !o.ErrCode) != imp.Stmt || len(imp.Params) != want || b.Suspends != imp.Suspends {
				t.Errorf("%s: overload %+v does not fit %+v", b.Name, o, imp)
			}
		}
	}
	if n != 131 {
		t.Errorf("%d Phase 3 builtins, want 131 (51 + 80 key constants)", n)
	}
	cls := Lookup("Cls")
	if len(cls.Overloads) != 2 || cls.Overloads[1].Target != "wb_gfx.clear" || len(cls.Overloads[1].Params) != 1 || cls.Overloads[1].Stmt || cls.DocEN != "Clears the text screen; with a colour it clears the graphics screen." {
		t.Errorf("Cls = %+v", cls)
	}
	bound["wb_gfx.clear"] = true
	for _, imp := range host.Registry {
		if imp.Phase == 3 && !bound[imp.Module+"."+imp.Name] {
			t.Errorf("import %s.%s has no builtin", imp.Module, imp.Name)
		}
	}
	if k := Lookup("KEY_RIGHT"); k == nil || k.Kind != ConstKind || k.Const.I != 205 || k.Const.Type != types.TInteger || k.Category != "input" {
		t.Errorf("KEY_RIGHT = %+v", k)
	}
	if r := Lookup("Rect").Overloads[0]; len(r.Params) != 6 || r.Params[5].Type != types.TBoolean || r.Params[5].Default.I != -1 {
		t.Errorf("Rect = %+v", r)
	}
}
```

Edit: `internal/wasbas/lower/bindings_test.go`
Old:
```go
var intrinsics = map[string]bool{"len": true, "abs": true, "sgn": true, "int": true, "fix": true, "cint": true, "clng": true, "csng": true, "cdbl": true, "min": true, "max": true, "lbound": true, "ubound": true}
```
New:
```go
var intrinsics = map[string]bool{"len": true, "abs": true, "sgn": true, "int": true, "fix": true, "cint": true, "clng": true, "csng": true, "cdbl": true, "min": true, "max": true, "lbound": true, "ubound": true, "rgb": true}
```

Edit: `internal/wasbas/lower/bindings_test.go`
Old:
```go
				if len(imp.Params) != len(ov.Params) || imp.ErrCode != ov.ErrCode || imp.Suspends != b.Suspends {
```
New:
```go
				want := len(ov.Params)
				if imp.Stmt {
					want++
				}
				if len(imp.Params) != want || imp.ErrCode != ov.ErrCode || imp.Stmt != (ov.Stmt && !ov.ErrCode) || imp.Suspends != b.Suspends {
```

Edit: `internal/wasbas/parser/parser_test.go`
Old:
```go
		{"Line (1, 2)", "WB4001@1:1"},
```
New:
```go
		{"Line 1, 2, 3, 4, 5", ""},
```

Edit: `internal/wasbas/reference/reference_test.go`
Old:
```go
		{"Cls", []string{"Cls"}},
```
New:
```go
		{"Cls", []string{"Cls", "Cls color As Integer"}},
```

Edit: `internal/wasbas/codegen/debugmap_test.go`
Old:
```go
		if !bytes.Equal(first.Wasm, again.Wasm) {
			t.Errorf("%s: two IDE-Run compilations differ", name)
		}
	}
}
```
New:
```go
		if !bytes.Equal(first.Wasm, again.Wasm) {
			t.Errorf("%s: two IDE-Run compilations differ", name)
		}
	}
}

// TestP3StatementsCompile builds two programs at L2 (IDE-Run), P3 Part 0 sections 4.1 and 4.3:
//   - Line 1, 2, 3, 4, 5 next to Line Input compiles with no diagnostic and emits wb_gfx.line;
//   - LoadImage at L2 fetches its result through wb.res_i32.
func TestP3StatementsCompile(t *testing.T) {
	cases := []struct {
		src     string
		imports []string
		modules []string
	}{
		{"Dim s As String\nLine Input s\nLine 1, 2, 3, 4, 5\nPrint s\n", []string{"wb.input_line", "wb_gfx.line"}, []string{"core", "console", "gfx2d"}},
		{"Dim img As Integer = LoadImage(\"assets/a.png\")\nIf KeyDown(KEY_SPACE) Then Flip\nPrint ImageWidth(img)\n", []string{"wb_gfx.load_image", "wb.res_i32", "wb_in.key_down", "wb_gfx.flip"}, []string{"core", "console", "gfx2d", "input"}},
	}
	for _, c := range cases {
		res := sema.CheckSource("main.bas", c.src, sema.DefaultOptions())
		if len(res.Diags) != 0 {
			t.Fatalf("%q: diagnostics %+v", c.src, res.Diags)
		}
		m, diags := lower.Program(res)
		if len(diags) > 0 || m == nil {
			t.Fatalf("%q: lower: %+v", c.src, diags)
		}
		if err := opt.Run(m, opt.DefaultOptions()); err != nil {
			t.Fatalf("%q: opt: %v", c.src, err)
		}
		if err := resume.Lower(m, resume.Options{Profile: ir.ProfileIDERun}); err != nil {
			t.Fatalf("%q: resume.Lower: %v", c.src, err)
		}
		out, err := Emit(m, Options{Profile: ir.ProfileIDERun})
		if err != nil {
			t.Fatalf("%q: Emit: %v", c.src, err)
		}
		if err := wasm.Validate(out.Wasm); err != nil {
			t.Fatalf("%q: Validate: %v", c.src, err)
		}
		have := map[string]bool{}
		for _, imp := range out.Imports {
			have[imp] = true
		}
		for _, want := range c.imports {
			if !have[want] {
				t.Errorf("%q: imports %v lack %s", c.src, out.Imports, want)
			}
		}
		if !reflect.DeepEqual(out.Modules, c.modules) {
			t.Errorf("%q: modules %v, want %v", c.src, out.Modules, c.modules)
		}
	}
}
```

File: `internal/wasbas/interp/media_test.go`
```go
package interp

import (
	"context"
	"testing"
)

// TestRGBIntrinsic checks RGB at L0 and L1: an inline i32 expression, no host call.
func TestRGBIntrinsic(t *testing.T) {
	for _, optimize := range []bool{false, true} {
		m := buildProgram(t, "Print RGB(1, 2, 3); RGB(255, 255, 255); RGB(256, -1, 0)\n", optimize)
		r := Run(context.Background(), m, Options{})
		if r.Stop != StopDone || r.Stdout != " 66051 16777215 65280\n" {
			t.Fatalf("opt=%v: stop %s stdout %q error %+v internal %q", optimize, r.Stop, r.Stdout, r.Error, r.Internal)
		}
		for _, h := range m.Hosts {
			if h.Module != "wb" {
				t.Errorf("opt=%v: RGB called the host import %s", optimize, h.FullName())
			}
		}
	}
}
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
go test ./internal/wasbas/builtins/ ./internal/wasbas/lower/ ./internal/wasbas/parser/ ./internal/wasbas/codegen/ ./internal/wasbas/interp/ ./internal/wasbas/reference/ -count=1
```
Expected:
- builtins: `--- FAIL: TestTableOrder` and `--- FAIL: TestP3Bindings` (`0 Phase 3 builtins, want 131`);
- parser: `--- FAIL: TestStatementErrors` with `"Line 1, 2, 3, 4, 5": diagnostics "WB4001@1:1", want ""`;
- codegen: `--- FAIL: TestP3StatementsCompile` with a `WB4001` diagnostic;
- interp: `--- FAIL: TestRGBIntrinsic` (`sema errors`);
- reference: `--- FAIL: TestBuiltinSignatures` (`Cls labels = ["Cls"]`);
- lower: still `ok` (its test change matches the registry of A1).

- [ ] **Step 3: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "collect" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "consoleBuiltins" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "builtinCall" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "intrinsic" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseLine" --direction upstream --repo .
```
Use the entries in `internal/wasbas/builtins/builtins.go`, `builtins/console.go`, `lower/expr.go` and `parser/stmt.go`; `sema/calls.go` also has a `builtinCall`, but this task does not edit it.

Expected: callers inside `internal/wasbas` (the `All` index, `lower.fnState.call`, the parser's statement table), risk LOW or MEDIUM, or `UNKNOWN`.
- Report the risk level.
- On HIGH or CRITICAL, stop and report.
- Treat `UNKNOWN` as unresolved and confirm it with `grep -rn "collect()\|consoleBuiltins()\|fs.builtinCall(\|fs.intrinsic(\|parseLine" --include=*.go internal/wasbas`.

- [ ] **Step 4: Implement**

Edit: `internal/wasbas/builtins/builtins.go`
Old:
```go
// Builtin is one registry entry. Phase is 1 in P1; DocEN is required.
```
New:
```go
// Builtin is one registry entry. Phase is 1 for the P1 builtins and 3 for the P3
// media builtins; DocEN is required.
```

Edit: `internal/wasbas/builtins/builtins.go`
Old:
```go
	all = append(all, arrayBuiltins()...)
	return all
```
New:
```go
	all = append(all, arrayBuiltins()...)
	all = append(all, gfxBuiltins()...)
	all = append(all, inputBuiltins()...)
	all = append(all, soundBuiltins()...)
	return all
```

Edit: `internal/wasbas/builtins/builtins.go`
Old:
```go
func optArg(name string, t types.Type, def int64) Param {
	return Param{Name: name, Type: t, Optional: true, Default: &types.ConstValue{Type: t, I: def}}
}
```
New:
```go
func optArg(name string, t types.Type, def int64) Param {
	return Param{Name: name, Type: t, Optional: true, Default: &types.ConstValue{Type: t, I: def}}
}

// optArgF is optArg for a floating-point default.
func optArgF(name string, t types.Type, def float64) Param {
	return Param{Name: name, Type: t, Optional: true, Default: &types.ConstValue{Type: t, F: def}}
}
```

Edit: `internal/wasbas/builtins/builtins.go`
Old:
```go
	b.Const = &types.ConstValue{Type: types.TString, S: value}
	return b
}
```
New:
```go
	b.Const = &types.ConstValue{Type: types.TString, S: value}
	return b
}

// intConstant is an Integer constant builtin of the given category.
func intConstant(name string, value int64, category, doc string) *Builtin {
	b := fn(name, category, doc, nil, ov(BindConst, name, tI))
	b.Kind = ConstKind
	b.Const = &types.ConstValue{Type: types.TInteger, I: value}
	return b
}
```

Edit: `internal/wasbas/builtins/console.go`
Old:
```go
		sub("Cls", "console", "Clears the screen and moves the cursor to row 1, column 1.", nil,
			ov(BindHost, "wb.cls", tV)),
```
New:
```go
		sub("Cls", "console", "Clears the text screen; with a colour it clears the graphics screen.", nil,
			ov(BindHost, "wb.cls", tV), ov(BindHost, "wb_gfx.clear", tV, arg("color", tI))),
```

File: `internal/wasbas/builtins/gfx.go`
```go
package builtins

// p3 marks a P3 media builtin (P3 Part 0 section 4.2).
func p3(b *Builtin) *Builtin {
	b.Phase = 3
	return b
}

// suspending marks a P3 builtin whose import suspends (Flip, LoadImage, LoadSound).
func suspending(b *Builtin) *Builtin {
	b.Suspends = true
	return p3(b)
}

func gfxBuiltins() []*Builtin {
	x, y, color := arg("x", tD), arg("y", tD), arg("color", tI)
	filled := optArg("filled", tB, -1)
	img := arg("img", tI)
	return []*Builtin{
		p3(sub("Screen", "graphics", "Opens the graphics screen at w x h pixels (16-2048 each) and clears it.", nil,
			hostErr("wb_gfx.screen", arg("w", tI), arg("h", tI)))),
		p3(fn("ScreenWidth", "graphics", "Returns the width of the graphics screen in pixels.", nil,
			ov(BindHost, "wb_gfx.screen_width", tI))),
		p3(fn("ScreenHeight", "graphics", "Returns the height of the graphics screen in pixels.", nil,
			ov(BindHost, "wb_gfx.screen_height", tI))),
		p3(sub("PSet", "graphics", "Sets the pixel at x, y to color.", nil,
			ov(BindHost, "wb_gfx.pset", tV, x, y, color))),
		p3(sub("Line", "graphics", "Draws a line from x1, y1 to x2, y2 in the current line width.", nil,
			ov(BindHost, "wb_gfx.line", tV, arg("x1", tD), arg("y1", tD), arg("x2", tD), arg("y2", tD), color))),
		p3(sub("Rect", "graphics", "Draws a w x h box with its top left at x, y; filled False draws the outline.", nil,
			ov(BindHost, "wb_gfx.rect", tV, x, y, arg("w", tD), arg("h", tD), color, filled))),
		p3(sub("Circle", "graphics", "Draws a circle of radius r around x, y; filled False draws the outline.", nil,
			ov(BindHost, "wb_gfx.circle", tV, x, y, arg("r", tD), color, filled))),
		p3(sub("Ellipse", "graphics", "Draws an ellipse with radii rx and ry around x, y; filled False draws the outline.", nil,
			ov(BindHost, "wb_gfx.ellipse", tV, x, y, arg("rx", tD), arg("ry", tD), color, filled))),
		p3(sub("Triangle", "graphics", "Draws the triangle x1, y1 / x2, y2 / x3, y3; filled False draws the outline.", nil,
			ov(BindHost, "wb_gfx.triangle", tV, arg("x1", tD), arg("y1", tD), arg("x2", tD), arg("y2", tD), arg("x3", tD), arg("y3", tD), color, filled))),
		p3(sub("LineWidth", "graphics", "Sets the width of lines and outlines in pixels (0.1-64).", nil,
			ov(BindHost, "wb_gfx.line_width", tV, arg("w", tD)))),
		p3(sub("SetAlpha", "graphics", "Sets the opacity of all later drawing (0-1).", nil,
			ov(BindHost, "wb_gfx.set_alpha", tV, arg("a", tD)))),
		p3(sub("SetBlend", "graphics", "Sets the blend mode of later drawing: 0 normal, 1 add, 2 multiply.", nil,
			hostErr("wb_gfx.set_blend", arg("mode", tI)))),
		p3(sub("TextSize", "graphics", "Sets the DrawText size in pixels (6-128, default 16).", nil,
			hostErr("wb_gfx.text_size", arg("px", tI)))),
		p3(sub("DrawText", "graphics", "Draws text with its top left at x, y.", nil,
			ov(BindHost, "wb_gfx.draw_text", tV, x, y, arg("text", tStr), optArg("color", tI, 0xFFFFFF)))),
		p3(sub("Camera", "graphics", "Shows world point x, y at the screen centre, scaled by zoom and turned by angle degrees.", nil,
			hostErr("wb_gfx.camera", x, y, optArgF("zoom", tD, 1), optArgF("angle", tD, 0)))),
		p3(sub("CameraOff", "graphics", "Turns the camera off, so coordinates are screen pixels again.", nil,
			ov(BindHost, "wb_gfx.camera_off", tV))),
		suspending(fn("LoadImage", "graphics", "Loads an image from the project's assets folder and returns its handle.", nil,
			withStmt(ov(BindHost, "wb_gfx.load_image", tI, arg("path", tStr))))),
		p3(fn("CreateImage", "graphics", "Creates a transparent w x h image (1-2048 each) and returns its handle.", nil,
			withStmt(ov(BindHost, "wb_gfx.create_image", tI, arg("w", tI), arg("h", tI))))),
		p3(sub("FreeImage", "graphics", "Frees an image; its handle becomes invalid.", nil,
			hostErr("wb_gfx.free_image", img))),
		p3(fn("ImageWidth", "graphics", "Returns the width of an image in pixels.", nil,
			withStmt(ov(BindHost, "wb_gfx.image_width", tI, img)))),
		p3(fn("ImageHeight", "graphics", "Returns the height of an image in pixels.", nil,
			withStmt(ov(BindHost, "wb_gfx.image_height", tI, img)))),
		p3(sub("SetFrames", "graphics", "Splits an image into frames of frameW x frameH pixels, row by row.", nil,
			hostErr("wb_gfx.set_frames", img, arg("frameW", tI), arg("frameH", tI)))),
		p3(sub("DrawImage", "graphics", "Draws a whole image with its top left at x, y.", nil,
			hostErr("wb_gfx.draw_image", img, x, y))),
		p3(sub("DrawSprite", "graphics", "Draws one frame of an image centred on x, y, turned by angle degrees and scaled.", nil,
			hostErr("wb_gfx.draw_sprite", img, x, y, optArgF("angle", tD, 0), optArgF("scale", tD, 1), optArg("frame", tI, 0)))),
		p3(sub("SetPixel", "graphics", "Sets a pixel of an image; a negative color makes it transparent.", nil,
			hostErr("wb_gfx.set_pixel", img, arg("x", tI), arg("y", tI), color))),
		p3(fn("GetPixel", "graphics", "Returns the colour of an image pixel, or -1 when it is transparent or outside.", nil,
			withStmt(ov(BindHost, "wb_gfx.get_pixel", tI, img, arg("x", tI), arg("y", tI))))),
		suspending(sub("Flip", "graphics", "Shows the frame drawn so far and waits for the next one.", nil,
			ov(BindHost, "wb_gfx.flip", tV))),
		p3(sub("SetFPS", "graphics", "Limits Flip to n frames per second (0 = the display rate).", nil,
			hostErr("wb_gfx.set_fps", arg("n", tI)))),
		p3(fn("DeltaTime", "graphics", "Returns the seconds the last frame took (1/60 before the first Flip).", nil,
			ov(BindHost, "wb_gfx.delta_time", tD))),
		p3(fn("FixedStep", "graphics", "Returns True and uses up step seconds while enough frame time is saved up.", nil,
			withStmt(ov(BindHost, "wb_gfx.fixed_step", tB, arg("step", tD))))),
		p3(fn("Millisecs", "graphics", "Returns the milliseconds since the program started.", nil,
			ov(BindHost, "wb_gfx.millisecs", tI))),
		p3(fn("RGB", "graphics", "Returns the colour &HRRGGBB made of red, green and blue (0-255 each).", nil,
			ov(BindIntrinsic, "rgb", tI, arg("r", tI), arg("g", tI), arg("b", tI)))),
	}
}
```

File: `internal/wasbas/builtins/input.go`
```go
package builtins

import "aurago/internal/wasbas/host"

func inputBuiltins() []*Builtin {
	key, button, touch := arg("key", tI), arg("button", tI), arg("i", tI)
	pad := optArg("pad", tI, 1)
	out := []*Builtin{
		p3(fn("KeyDown", "input", "Returns True while the key is held down.", nil,
			ov(BindHost, "wb_in.key_down", tB, key))),
		p3(fn("KeyHit", "input", "Returns True once for each press of the key since the last KeyHit for it.", nil,
			ov(BindHost, "wb_in.key_hit", tB, key))),
		p3(fn("MouseX", "input", "Returns the pointer's x position in screen pixels.", nil,
			ov(BindHost, "wb_in.mouse_x", tI))),
		p3(fn("MouseY", "input", "Returns the pointer's y position in screen pixels.", nil,
			ov(BindHost, "wb_in.mouse_y", tI))),
		p3(fn("MouseZ", "input", "Returns the sum of mouse wheel steps (+1 down, -1 up).", nil,
			ov(BindHost, "wb_in.mouse_z", tI))),
		p3(fn("MouseDown", "input", "Returns True while a mouse button (1 left, 2 right, 3 middle) is held down.", nil,
			ov(BindHost, "wb_in.mouse_down", tB, button))),
		p3(fn("MouseHit", "input", "Returns True once for each press of a mouse button since the last MouseHit for it.", nil,
			ov(BindHost, "wb_in.mouse_hit", tB, button))),
		p3(fn("JoyCount", "input", "Returns the number of connected gamepads.", nil,
			ov(BindHost, "wb_in.joy_count", tI))),
		p3(fn("JoyDown", "input", "Returns True while a gamepad button (0-16) of pad 1-4 is held down.", nil,
			ov(BindHost, "wb_in.joy_down", tB, button, pad))),
		p3(fn("JoyAxis", "input", "Returns a gamepad axis (0-3) of pad 1-4 from -1 to 1.", nil,
			ov(BindHost, "wb_in.joy_axis", tD, arg("axis", tI), pad))),
		p3(fn("TouchCount", "input", "Returns the number of touches on the screen.", nil,
			ov(BindHost, "wb_in.touch_count", tI))),
		p3(fn("TouchX", "input", "Returns the x position of touch i (1 to TouchCount) in screen pixels.", nil,
			ov(BindHost, "wb_in.touch_x", tI, touch))),
		p3(fn("TouchY", "input", "Returns the y position of touch i (1 to TouchCount) in screen pixels.", nil,
			ov(BindHost, "wb_in.touch_y", tI, touch))),
	}
	// One Integer constant per row of the single Go key table (P3-14).
	for _, k := range host.Keys {
		out = append(out, p3(intConstant("KEY_"+k.Name, int64(k.Code), "input", "Key code of the "+k.Name+" key for KeyDown and KeyHit.")))
	}
	return out
}
```

File: `internal/wasbas/builtins/sound.go`
```go
package builtins

func soundBuiltins() []*Builtin {
	snd := arg("snd", tI)
	return []*Builtin{
		suspending(fn("LoadSound", "sound", "Loads a sound from the project's assets folder and returns its handle.", nil,
			withStmt(ov(BindHost, "wb_snd.load_sound", tI, arg("path", tStr))))),
		p3(sub("PlaySound", "sound", "Plays a sound with volume (0-4), pan (-1 to 1) and pitch (0.25-4).", nil,
			hostErr("wb_snd.play_sound", snd, optArgF("volume", tD, 1), optArgF("pan", tD, 0), optArgF("pitch", tD, 1)))),
		p3(sub("StopSound", "sound", "Stops every voice of a sound.", nil,
			hostErr("wb_snd.stop_sound", snd))),
		p3(sub("FreeSound", "sound", "Stops a sound and frees it; its handle becomes invalid.", nil,
			hostErr("wb_snd.free_sound", snd))),
		p3(sub("Sound", "sound", "Queues a tone of freq Hz for ms milliseconds; wave 0 square, 1 triangle, 2 sine, 3 sawtooth; freq 0 rests.", nil,
			hostErr("wb_snd.tone", arg("freq", tD), arg("ms", tI), optArg("wave", tI, 0)))),
		p3(sub("Beep", "sound", "Queues a short beep (800 Hz, 250 ms).", nil,
			ov(BindHost, "wb_snd.beep", tV))),
	}
}
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	case builtins.BindHost:
		v := fs.host(ov.Target, args...)
		if ov.ErrCode {
```
New:
```go
	case builtins.BindHost:
		if ov.Stmt && !ov.ErrCode {
			args = append(args, fs.stmtVal()) // P3-12: the host raises the error itself
		}
		v := fs.host(ov.Target, args...)
		if ov.ErrCode {
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	case "min", "max":
		y := args[1]
```
New:
```go
	case "rgb":
		mask := func(v *ir.Value) *ir.Value { return fs.v(ir.OpAnd, ir.I32, v, fs.i32(255)) }
		r := fs.v(ir.OpShl, ir.I32, mask(x), fs.i32(16))
		g := fs.v(ir.OpShl, ir.I32, mask(args[1]), fs.i32(8))
		return fs.v(ir.OpOr, ir.I32, fs.v(ir.OpOr, ir.I32, r, g), mask(args[2])), types.TInteger
	case "min", "max":
		y := args[1]
```

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
	if t.Kind == lexer.LINE {
		if p.kind() != lexer.INPUT {
			p.errorAt(t.Span, "WB4001", "feature", "Line graphics")
			p.skipToEOS()
			return p.bad(t)
		}
		p.next()
	}
```
New:
```go
	if t.Kind == lexer.LINE {
		if p.kind() != lexer.INPUT {
			// Line graphics (P3): a call of the builtin Sub Line, the AST "Foo a, b" gets.
			name := &ast.Ident{Base: ast.Base{S: t.Span}, Name: t.Text}
			args := p.parseBareArgs()
			return &ast.CallStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Name: name, Args: args}
		}
		p.next()
	}
```

- [ ] **Step 5: Run the tests and confirm they pass**

```bash
go test ./internal/wasbas/builtins/ ./internal/wasbas/lower/ ./internal/wasbas/parser/ ./internal/wasbas/codegen/ ./internal/wasbas/interp/ ./internal/wasbas/reference/ -count=1
go vet ./internal/wasbas/builtins/ ./internal/wasbas/lower/ ./internal/wasbas/parser/ ./internal/wasbas/codegen/ ./internal/wasbas/interp/ ./internal/wasbas/reference/
gofmt -l internal/wasbas/builtins internal/wasbas/lower internal/wasbas/parser internal/wasbas/codegen internal/wasbas/interp internal/wasbas/reference
```
Expected: `ok` for all six packages; vet and gofmt print nothing. If gofmt lists a file, run `gofmt -w` on it (whitespace only) and re-run.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): graphics, input and sound builtins, Line statement and RGB" -- internal/wasbas/builtins/builtins.go internal/wasbas/builtins/console.go internal/wasbas/builtins/gfx.go internal/wasbas/builtins/input.go internal/wasbas/builtins/sound.go internal/wasbas/builtins/builtins_test.go internal/wasbas/lower/expr.go internal/wasbas/lower/bindings_test.go internal/wasbas/parser/stmt.go internal/wasbas/parser/parser_test.go internal/wasbas/codegen/debugmap_test.go internal/wasbas/interp/media_test.go internal/wasbas/reference/reference_test.go
```

---

### Task A4: Interpreter dispatch, options, results and command log

**Files:**
- Modify: `internal/wasbas/interp/interp.go`, `internal/wasbas/interp/hostcall.go`
- Create: `internal/wasbas/interp/media.go`
- Test: `internal/wasbas/interp/media_test.go` (replaces the A3 file; `TestRGBIntrinsic` is kept unchanged)

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/interp/media_test.go`
```go
package interp

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"reflect"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/resume"
)

// TestRGBIntrinsic checks RGB at L0 and L1: an inline i32 expression, no host call.
func TestRGBIntrinsic(t *testing.T) {
	for _, optimize := range []bool{false, true} {
		m := buildProgram(t, "Print RGB(1, 2, 3); RGB(255, 255, 255); RGB(256, -1, 0)\n", optimize)
		r := Run(context.Background(), m, Options{})
		if r.Stop != StopDone || r.Stdout != " 66051 16777215 65280\n" {
			t.Fatalf("opt=%v: stop %s stdout %q error %+v internal %q", optimize, r.Stop, r.Stdout, r.Error, r.Internal)
		}
		for _, h := range m.Hosts {
			if h.Module != "wb" {
				t.Errorf("opt=%v: RGB called the host import %s", optimize, h.FullName())
			}
		}
	}
}

// mediaRuns builds src at L1 and at L2 (IDE-Run) and runs both with o; the L2 run
// adds chaos seed 1 (P3 Part 0 section 4.7).
func mediaRuns(t *testing.T, src string, o Options) []Result {
	t.Helper()
	l2 := buildProgram(t, src, true)
	if err := resume.Lower(l2, resume.Options{Profile: ir.ProfileIDERun}); err != nil {
		t.Fatalf("resume.Lower: %v", err)
	}
	chaos := o
	chaos.Chaos, chaos.Seed = true, 1
	return []Result{Run(context.Background(), buildProgram(t, src, true), o), Run(context.Background(), l2, chaos)}
}

func TestMediaFrameLimit(t *testing.T) {
	for i, r := range mediaRuns(t, joinLines("Flip", "Flip", "Flip", "Print \"never\""), Options{MaxFrames: 2}) {
		if r.Stop != StopFrameLimit || r.Frames != 2 || r.VirtualMs != 33 || r.Stdout != "" || r.Log.Counts["wb_gfx.flip"] != 3 {
			t.Errorf("run %d: stop %s frames %d virtual %d stdout %q counts %v internal %q", i, r.Stop, r.Frames, r.VirtualMs, r.Stdout, r.Log.Counts, r.Internal)
		}
	}
}

func TestMediaKeyScript(t *testing.T) {
	src := joinLines("Dim f As Integer", "For f = 0 To 3", "    Print KeyDown(KEY_RIGHT); KeyHit(KEY_RIGHT); KeyHit(KEY_RIGHT)", "    Flip", "Next")
	o := Options{KeyEvents: []host.KeyEvent{{Frame: 1, Key: "right", Hold: 2}}}
	want := "FalseFalseFalse\nTrueTrueFalse\nTrueFalseFalse\nFalseFalseFalse\n"
	for i, r := range mediaRuns(t, src, o) {
		if r.Stop != StopDone || r.Stdout != want || r.Frames != 4 {
			t.Errorf("run %d: stop %s frames %d stdout %q error %+v internal %q", i, r.Stop, r.Frames, r.Stdout, r.Error, r.Internal)
		}
	}
}

func TestMediaFixedStep(t *testing.T) {
	src := joinLines("Dim f As Integer", "Print FixedStep(1 / 60);", "For f = 1 To 3", "    Flip", "    Print FixedStep(1 / 60); FixedStep(1 / 60);", "Next", "Print")
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopDone || r.Stdout != "FalseTrueFalseTrueFalseTrueFalse\n" {
			t.Errorf("run %d: stop %s stdout %q error %+v internal %q", i, r.Stop, r.Stdout, r.Error, r.Internal)
		}
	}
}

func TestMediaLoadImage(t *testing.T) {
	pic := image.NewNRGBA(image.Rect(0, 0, 3, 2))
	pic.SetNRGBA(0, 0, color.NRGBA{R: 255, A: 255})
	pic.SetNRGBA(1, 0, color.NRGBA{R: 9, G: 9, B: 9, A: 127})
	pic.SetNRGBA(2, 1, color.NRGBA{R: 1, G: 2, B: 3, A: 128})
	var buf bytes.Buffer
	if err := png.Encode(&buf, pic); err != nil {
		t.Fatal(err)
	}
	o := Options{Assets: func(p string) ([]byte, bool) {
		if p == "assets/pic.png" {
			return buf.Bytes(), true
		}
		return nil, false
	}}
	src := joinLines("Dim img As Integer = LoadImage(\"assets/pic.png\")", "Print ImageWidth(img); ImageHeight(img); GetPixel(img, 0, 0); GetPixel(img, 1, 0); GetPixel(img, 2, 1); GetPixel(img, 0, 1)")
	for i, r := range mediaRuns(t, src, o) {
		if r.Stop != StopDone || r.Stdout != " 3 2 16711680-1 66051-1\n" || r.AssetsMissing == nil || len(r.AssetsMissing) != 0 {
			t.Errorf("run %d: stop %s stdout %q missing %v error %+v internal %q", i, r.Stop, r.Stdout, r.AssetsMissing, r.Error, r.Internal)
		}
	}
	missing := joinLines("Print \"a\"", "Dim img As Integer = LoadImage(\"assets/none.png\")", "Print \"b\"")
	for i, r := range mediaRuns(t, missing, o) {
		if r.Stop != StopError || r.Error == nil || r.Error.Number != 53 || r.Error.Line != 2 || r.Stdout != "a\n" || len(r.AssetsMissing) != 1 || r.AssetsMissing[0] != "assets/none.png" {
			t.Errorf("missing run %d: stop %s stdout %q missing %v error %+v", i, r.Stop, r.Stdout, r.AssetsMissing, r.Error)
		}
	}
	for i, r := range mediaRuns(t, joinLines("Dim img As Integer = LoadImage(\"x.png\")"), o) {
		if r.Stop != StopError || r.Error == nil || r.Error.Number != 52 || r.Error.Line != 1 || r.AssetsMissing == nil || len(r.AssetsMissing) != 0 {
			t.Errorf("bad path run %d: stop %s missing %v error %+v", i, r.Stop, r.AssetsMissing, r.Error)
		}
	}
}

func TestMediaPixels(t *testing.T) {
	src := joinLines("Dim img As Integer = CreateImage(4, 3)", "Print GetPixel(img, 1, 1);", "SetPixel img, 1, 1, &H123456",
		"Print GetPixel(img, 1, 1); GetPixel(img, 9, 1); GetPixel(img, 1, -1)", "FreeImage img", "Print GetPixel(img, 0, 0)")
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopError || r.Error == nil || r.Error.Number != 5 || r.Error.Line != 6 || r.Stdout != "-1 1193046-1-1\n" {
			t.Errorf("run %d: stop %s stdout %q error %+v internal %q", i, r.Stop, r.Stdout, r.Error, r.Internal)
		}
	}
}

func TestMediaCommandLog(t *testing.T) {
	src := joinLines("Dim i As Integer", "For i = 1 To 70", "    PSet i, 0.5, 255", "Next", "PSet Exp(1000), -Exp(1000), 1",
		"Circle Exp(1000) - Exp(1000), 2, 3, 4", "DrawText 1.5, 2, \"hello\", 7", "Print KeyDown(KEY_SPACE)", "Flip", "Print \"ok\"")
	wantCounts := map[string]int{"wb_gfx.pset": 71, "wb_gfx.circle": 1, "wb_gfx.draw_text": 1, "wb_in.key_down": 1, "wb_gfx.flip": 1}
	wantLast := map[int]string{
		0:  `{"name":"wb_gfx.pset","args":[11,0.5,255]}`,
		59: `{"name":"wb_gfx.pset","args":[70,0.5,255]}`,
		60: `{"name":"wb_gfx.pset","args":["Infinity","-Infinity",1]}`,
		61: `{"name":"wb_gfx.circle","args":["NaN",2,3,4,-1]}`,
		62: `{"name":"wb_gfx.draw_text","args":[1.5,2,"hello",7]}`,
		63: `{"name":"wb_gfx.flip","args":[]}`,
	}
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopDone || r.Stdout != "False\nok\n" || !reflect.DeepEqual(r.Log.Counts, wantCounts) || len(r.Log.Last) != 64 {
			t.Fatalf("run %d: stop %s stdout %q counts %v last %d internal %q", i, r.Stop, r.Stdout, r.Log.Counts, len(r.Log.Last), r.Internal)
		}
		for k, want := range wantLast {
			b, err := json.Marshal(r.Log.Last[k])
			if err != nil || string(b) != want {
				t.Errorf("run %d: last[%d] = %s (%v), want %s", i, k, b, err, want)
			}
		}
	}
}
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
go test ./internal/wasbas/interp/ -count=1
```
Expected: `FAIL aurago/internal/wasbas/interp [build failed]` with `unknown field KeyEvents in struct literal of type Options`, `unknown field Assets in struct literal of type Options`, `r.Frames undefined (type Result has no field or method Frames)`, `r.Log undefined` and `r.AssetsMissing undefined`.

- [ ] **Step 3: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Run" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "result" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "hostCall" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "newInterp" --direction upstream --repo .
```
Use the entries in `internal/wasbas/interp/hostcall.go` and `interp/interp.go`. `opt`, `service` and many other packages also have a `Run`; `resume/rewrite.go` and `codegen/codegen_test.go` also have a `hostCall`.

Expected: callers in `service/run.go`, `conformance`, `examples`, `reference` tests, `cmd/wasbas-dev` and the interp tests, risk LOW or MEDIUM, or `UNKNOWN`.
- Report the risk level.
- On HIGH or CRITICAL, stop and report.
- Treat `UNKNOWN` as unresolved and confirm it with `grep -rn "interp.Run(\|interp.Options{\|it.hostCall(\|newInterp(" --include=*.go internal cmd`.

- [ ] **Step 4: Implement**

Edit: `internal/wasbas/interp/interp.go`
Old:
```go
	"aurago/internal/wasbas/ir"
)
```
New:
```go
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)
```

Edit: `internal/wasbas/interp/interp.go`
Old:
```go
	MaxFrames int
	StartMs   int64
}
```
New:
```go
	MaxFrames int
	StartMs   int64
	KeyEvents []host.KeyEvent  // headless key script (section 7.6)
	Assets    host.AssetLoader // nil: every asset is missing
}
```

Edit: `internal/wasbas/interp/interp.go`
Old:
```go
	Slices        int
	Commands      map[string]int
}
```
New:
```go
	Slices        int
	Commands      map[string]int
	Frames        int
	Log           host.CommandLog
	AssetsMissing []string
}
```

Edit: `internal/wasbas/interp/hostcall.go`
Old:
```go
	res = Result{Stop: StopInternal, Commands: map[string]int{}}
```
New:
```go
	res = Result{Stop: StopInternal, Commands: map[string]int{}, Log: host.CommandLog{Counts: map[string]int{}, Last: []host.Command{}}, AssetsMissing: []string{}}
```

Edit: `internal/wasbas/interp/hostcall.go`
Old:
```go
	mc := host.NewMachine(host.MachineOptions{Stdin: opts.Stdin, Keys: opts.Keys, StartMs: opts.StartMs, MaxOutput: it.opts.MaxOutput})
```
New:
```go
	mc := host.NewMachine(host.MachineOptions{Stdin: opts.Stdin, Keys: opts.Keys, StartMs: opts.StartMs, MaxOutput: it.opts.MaxOutput, MaxFrames: opts.MaxFrames, KeyEvents: opts.KeyEvents, Assets: opts.Assets})
```

Edit: `internal/wasbas/interp/hostcall.go`
Old:
```go
	res := Result{Stop: StopDone, Stdout: mc.Stdout(), Screen: mc.Screen.Render(), ScreenTouched: mc.Touched, Steps: it.steps, VirtualMs: mc.ClockMs, Commands: it.commands}
```
New:
```go
	res := Result{Stop: StopDone, Stdout: mc.Stdout(), Screen: mc.Screen.Render(), ScreenTouched: mc.Touched, Steps: it.steps, VirtualMs: mc.ClockMs, Commands: it.commands, Frames: mc.Media.Frames(), Log: mc.Media.Log(), AssetsMissing: mc.Media.AssetsMissing()}
```

Edit: `internal/wasbas/interp/hostcall.go`
Old:
```go
	default:
		it.halt(StopInternal, "host import "+h.FullName()+" cannot run at "+it.m.Level.String())
	}
	return nil
}
```
New:
```go
	default:
		if res, ok := it.mediaCall(mc, h, args); ok {
			return res
		}
		it.halt(StopInternal, "host import "+h.FullName()+" cannot run at "+it.m.Level.String())
	}
	return nil
}
```

File: `internal/wasbas/interp/media.go`
```go
package interp

import (
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// logUnits is how many UTF-16 units of a String argument the command log keeps
// (P3 Part 0 section 7.8).
const logUnits = 64

// mediaCall performs one wb_gfx, wb_in or wb_snd import on mc.Media and reports
// false for any other import. It records the call before it runs it (section
// 7.8) and charges new image pixel memory to the heap limit.
func (it *interp) mediaCall(mc *host.Machine, h *ir.HostImport, args []any) ([]any, bool) {
	if h.Registry < host.IdxGfxScreen || h.Registry > host.IdxSndBeep {
		return nil, false
	}
	md := mc.Media
	md.Record(h.FullName(), logArgs(h.Registry, args))
	before := md.AllocatedBytes()
	res := it.media(md, h.Registry, args)
	if grown := md.AllocatedBytes() - before; grown > 0 {
		it.alloc(grown)
	}
	return res, true
}

// logArgs returns the BASIC-visible arguments of a call: without the trailing
// statement id of a Stmt row, i32 values as Int32, Strings cut to 64 UTF-16
// units and converted with unicode/utf16.Decode.
func logArgs(idx int, args []any) []any {
	n := len(args)
	if host.Registry[idx].Stmt {
		n--
	}
	out := make([]any, n)
	for i, a := range args[:n] {
		switch v := a.(type) {
		case int64:
			out[i] = int64(int32(v))
		case *strObj:
			out[i] = host.UTF8(v.u[:min(len(v.u), logUnits)])
		default:
			out[i] = a
		}
	}
	return out
}

// media dispatches one media import to md. ErrCode rows return their error
// number; Stmt rows raise their error at the statement id (P3-12); Booleans are
// -1 or 0.
func (it *interp) media(md *host.Media, idx int, args []any) []any {
	switch idx {
	case host.IdxGfxScreen:
		return resI32(md.Screen(argI32(args, 0), argI32(args, 1)))
	case host.IdxGfxScreenWidth:
		return resI32(md.ScreenWidth())
	case host.IdxGfxScreenHeight:
		return resI32(md.ScreenHeight())
	case host.IdxGfxClear:
		md.Clear(argI32(args, 0))
	case host.IdxGfxPset:
		md.PSet(argF64(args, 0), argF64(args, 1), argI32(args, 2))
	case host.IdxGfxLine:
		md.Line(argF64(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3), argI32(args, 4))
	case host.IdxGfxRect:
		md.Rect(argF64(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3), argI32(args, 4), argI32(args, 5))
	case host.IdxGfxCircle:
		md.Circle(argF64(args, 0), argF64(args, 1), argF64(args, 2), argI32(args, 3), argI32(args, 4))
	case host.IdxGfxEllipse:
		md.Ellipse(argF64(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3), argI32(args, 4), argI32(args, 5))
	case host.IdxGfxTriangle:
		md.Triangle(argF64(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3), argF64(args, 4), argF64(args, 5), argI32(args, 6), argI32(args, 7))
	case host.IdxGfxLineWidth:
		md.LineWidth(argF64(args, 0))
	case host.IdxGfxSetAlpha:
		md.SetAlpha(argF64(args, 0))
	case host.IdxGfxSetBlend:
		return resI32(md.SetBlend(argI32(args, 0)))
	case host.IdxGfxTextSize:
		return resI32(md.TextSize(argI32(args, 0)))
	case host.IdxGfxDrawText:
		md.DrawText(argF64(args, 0), argF64(args, 1), argStr(args, 2), argI32(args, 3))
	case host.IdxGfxCamera:
		return resI32(md.Camera(argF64(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3)))
	case host.IdxGfxCameraOff:
		md.CameraOff()
	case host.IdxGfxLoadImage:
		v, rc := md.LoadImage(argStr(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxGfxCreateImage:
		v, rc := md.CreateImage(argI32(args, 0), argI32(args, 1))
		return it.stmtValue(v, rc, args)
	case host.IdxGfxFreeImage:
		return resI32(md.FreeImage(argI32(args, 0)))
	case host.IdxGfxImageWidth:
		v, rc := md.ImageWidth(argI32(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxGfxImageHeight:
		v, rc := md.ImageHeight(argI32(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxGfxSetFrames:
		return resI32(md.SetFrames(argI32(args, 0), argI32(args, 1), argI32(args, 2)))
	case host.IdxGfxDrawImage:
		return resI32(md.DrawImage(argI32(args, 0), argF64(args, 1), argF64(args, 2)))
	case host.IdxGfxDrawSprite:
		return resI32(md.DrawSprite(argI32(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3), argF64(args, 4), argI32(args, 5)))
	case host.IdxGfxSetPixel:
		return resI32(md.SetPixel(argI32(args, 0), argI32(args, 1), argI32(args, 2), argI32(args, 3)))
	case host.IdxGfxGetPixel:
		v, rc := md.GetPixel(argI32(args, 0), argI32(args, 1), argI32(args, 2))
		return it.stmtValue(v, rc, args)
	case host.IdxGfxFlip:
		if md.Flip() {
			it.halt(StopFrameLimit, "frame limit reached")
		}
	case host.IdxGfxSetFPS:
		return resI32(md.SetFPS(argI32(args, 0)))
	case host.IdxGfxDeltaTime:
		return []any{md.DeltaTime()}
	case host.IdxGfxFixedStep:
		v, rc := md.FixedStep(argF64(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxGfxMillisecs:
		return resI32(md.Millisecs())
	case host.IdxInKeyDown:
		return resI32(md.KeyDown(argI32(args, 0)))
	case host.IdxInKeyHit:
		return resI32(md.KeyHit(argI32(args, 0)))
	case host.IdxInMouseX:
		return resI32(md.MouseX())
	case host.IdxInMouseY:
		return resI32(md.MouseY())
	case host.IdxInMouseZ:
		return resI32(md.MouseZ())
	case host.IdxInMouseDown:
		return resI32(md.MouseDown(argI32(args, 0)))
	case host.IdxInMouseHit:
		return resI32(md.MouseHit(argI32(args, 0)))
	case host.IdxInJoyCount:
		return resI32(md.JoyCount())
	case host.IdxInJoyDown:
		return resI32(md.JoyDown(argI32(args, 0), argI32(args, 1)))
	case host.IdxInJoyAxis:
		return []any{md.JoyAxis(argI32(args, 0), argI32(args, 1))}
	case host.IdxInTouchCount:
		return resI32(md.TouchCount())
	case host.IdxInTouchX:
		return resI32(md.TouchX(argI32(args, 0)))
	case host.IdxInTouchY:
		return resI32(md.TouchY(argI32(args, 0)))
	case host.IdxSndLoadSound:
		v, rc := md.LoadSound(argStr(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxSndPlaySound:
		return resI32(md.PlaySound(argI32(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3)))
	case host.IdxSndStopSound:
		return resI32(md.StopSound(argI32(args, 0)))
	case host.IdxSndFreeSound:
		return resI32(md.FreeSound(argI32(args, 0)))
	case host.IdxSndTone:
		return resI32(md.Tone(argF64(args, 0), argI32(args, 1), argI32(args, 2)))
	case host.IdxSndBeep:
		md.Beep()
	}
	return nil
}

// stmtValue is the result of a Stmt row: the value, or the error raised at the
// statement id in the last argument (P3-12).
func (it *interp) stmtValue(v, rc int32, args []any) []any {
	if rc != 0 {
		it.raise(int(rc), int(argI32(args, len(args)-1)))
	}
	return []any{int64(v)}
}

func argF64(args []any, i int) float64 { return args[i].(float64) }

func argStr(args []any, i int) string { return host.UTF8(args[i].(*strObj).u) }

func resI32(v int32) []any { return []any{int64(v)} }
```

At L2 the driver needs no change. `LoadImage`/`LoadSound` return `[]any{int64(id)}` from `hostCall`, and `driver.complete` stores it for the `wb.res_i32` fetch (`l2.go:63-72`). An error raised there ends the run inside `protect`, at call or at perform.

- [ ] **Step 5: Run the tests and confirm they pass**

```bash
go test ./internal/wasbas/interp/ -count=1
go vet ./internal/wasbas/interp/
gofmt -l internal/wasbas/interp
```
Expected: `ok  	aurago/internal/wasbas/interp`; vet and gofmt print nothing. If gofmt lists a file, run `gofmt -w` on it (whitespace only) and re-run.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): interpreter runs the media imports with frames, key script and command log" -- internal/wasbas/interp/interp.go internal/wasbas/interp/hostcall.go internal/wasbas/interp/media.go internal/wasbas/interp/media_test.go
```

---

### Task A5: `service.Run` frames, key events and command log; three reference topics

**Files:**
- Modify: `internal/wasbas/service/run.go`, `internal/wasbas/reference/topics.go`
- Test: `internal/wasbas/service/run_test.go`, `internal/wasbas/reference/reference_test.go`

- [ ] **Step 1: Write the failing tests**

Edit: `internal/wasbas/service/run_test.go`
Old:
```go
	"testing"
	"time"
)
```
New:
```go
	"testing"
	"time"

	"aurago/internal/wasbas/host"
)
```

Edit: `internal/wasbas/service/run_test.go`
Old:
```go
	if r.Status != "busy" || r.Diagnostics == nil || r.Stdout != "" || r.Error != nil {
		t.Errorf("run = %+v", r)
	}
}
```
New:
```go
	if r.Status != "busy" || r.Diagnostics == nil || r.Stdout != "" || r.Error != nil {
		t.Errorf("run = %+v", r)
	}
}

// TestRunMediaOptions runs with frames, a key script and a missing asset, and
// checks key-event validation (P3 Part 0 sections 4.8 and 7.6).
func TestRunMediaOptions(t *testing.T) {
	ctx := context.Background()
	src := "Dim x As Double = 10\nDim f As Integer\nFor f = 1 To 6\n    If KeyDown(KEY_RIGHT) Then x = x + 5\n    Rect x, 0, 4, 4, RGB(0, 255, 0)\n    Flip\nNext\nPrint LoadImage(\"assets/gone.png\")\n"
	keys := []host.KeyEvent{{Frame: 1, Key: "right", Hold: 2}}
	r := Run(ctx, mustProject(t, src), RunOptions{MaxFrames: 10, KeyEvents: keys})
	if r.Status != "error" || r.Error == nil || r.Error.Number != 53 || r.Error.Line != 8 || r.Frames != 6 || len(r.AssetsMissing) != 1 || r.AssetsMissing[0] != "assets/gone.png" {
		t.Fatalf("run = %+v, error %+v", r, r.Error)
	}
	if r.Commands.Counts["wb_gfx.rect"] != 6 || r.Commands.Counts["wb_gfx.load_image"] != 1 || len(r.Commands.Last) != 13 {
		t.Fatalf("commands = %+v", r.Commands)
	}
	for k, want := range []float64{10, 15, 20, 20, 20, 20} {
		if c := r.Commands.Last[2*k]; c.Name != "wb_gfx.rect" || c.Args[0] != want {
			t.Errorf("rect %d = %+v, want x %v", k+1, c, want)
		}
	}
	b, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`"frames":6`, `"commands":{"counts":{`, `"assets_missing":["assets/gone.png"]`} {
		if !strings.Contains(string(b), want) {
			t.Errorf("run JSON lacks %s: %s", want, b)
		}
	}
	r = Run(ctx, mustProject(t, src), RunOptions{MaxFrames: 3, KeyEvents: keys})
	if r.Status != "frame_limit" || r.Frames != 3 || r.AssetsMissing == nil || len(r.AssetsMissing) != 0 {
		t.Errorf("frame limit run = %+v", r)
	}
	for _, bad := range [][]host.KeyEvent{{{Frame: 0, Key: "nokey"}}, {{Frame: -1, Key: "right"}}, {{Frame: 0, Key: "right", Hold: -1}}} {
		if err := ValidateKeyEvents(bad); codeOf(err) != "bad_key" {
			t.Errorf("ValidateKeyEvents(%+v) = %v, want bad_key", bad, err)
		}
	}
	if err := ValidateKeyEvents(keys); err != nil {
		t.Errorf("valid key events: %v", err)
	}
	r = Run(ctx, mustProject(t, src), RunOptions{KeyEvents: []host.KeyEvent{{Key: "nokey"}}})
	if r.Status != "bad_key" || r.Diagnostics == nil || r.Commands.Counts == nil || r.Commands.Last == nil || r.AssetsMissing == nil {
		t.Errorf("bad key run = %+v", r)
	}
}
```

Edit: `internal/wasbas/reference/reference_test.go`
Old:
```go
	want := []string{"program", "comments", "types", "dim", "const", "arrays", "type-blocks", "operators", "strings", "if", "select", "for", "do", "while", "exit-continue", "goto", "procedures", "data"}
```
New:
```go
	want := []string{"program", "comments", "types", "dim", "const", "arrays", "type-blocks", "operators", "strings", "if", "select", "for", "do", "while", "exit-continue", "goto", "procedures", "data", "graphics", "game-loop", "sound"}
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
go test ./internal/wasbas/service/ ./internal/wasbas/reference/ -count=1
```
Expected:
- `FAIL aurago/internal/wasbas/service [build failed]` with `unknown field MaxFrames in struct literal of type RunOptions`, `unknown field KeyEvents in struct literal of type RunOptions`, `r.Frames undefined`, `r.Commands undefined`, `undefined: ValidateKeyEvents`;
- `--- FAIL: TestTopics` with `18 topics, want 21`.

- [ ] **Step 3: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Run" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "interpOptions" --direction upstream --repo .
```
Use the entries in `internal/wasbas/service/run.go`.

Expected: `service.Run` is called by `internal/tools/wasbas.go:286` (Part G owns that file) and the service tests; risk LOW or MEDIUM, or `UNKNOWN`.
- Report the risk level.
- On HIGH or CRITICAL, stop and report.
- Treat `UNKNOWN` as unresolved and confirm it with `grep -rn "service.Run(\|interpOptions()" --include=*.go internal cmd`.

The new fields are additive, and `Run` with nil `KeyEvents` behaves as before, so `internal/tools` is unaffected until G1.

- [ ] **Step 4: Implement**

Edit: `internal/wasbas/service/run.go`
Old:
```go
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/interp"
```
New:
```go
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
```

Edit: `internal/wasbas/service/run.go`
Old:
```go
// RunOptions configure Run. Zero values select the defaults: MaxSteps
// 50,000,000 (capped at 500,000,000), Timeout 5 s (capped at 30 s) and
// MaxOutput 1 MiB.
type RunOptions struct {
	Stdin     []string
	Keys      string
	MaxSteps  int64
	Timeout   time.Duration
	StartMs   int64
	MaxOutput int
}
```
New:
```go
// RunOptions configure Run. Zero values select the defaults: MaxSteps
// 50,000,000 (capped at 500,000,000), Timeout 5 s (capped at 30 s), MaxOutput
// 1 MiB and MaxFrames 0 (no frame limit). KeyEvents drive KeyDown and KeyHit
// (P3 Part 0 section 7.6); a nil Assets makes every asset missing.
type RunOptions struct {
	Stdin     []string
	Keys      string
	MaxSteps  int64
	Timeout   time.Duration
	StartMs   int64
	MaxOutput int
	MaxFrames int
	KeyEvents []host.KeyEvent
	Assets    host.AssetLoader
}
```

Edit: `internal/wasbas/service/run.go`
Old:
```go
	return interp.Options{Stdin: o.Stdin, Keys: o.Keys, MaxSteps: steps, Timeout: timeout, MaxOutput: output, StartMs: o.StartMs}
```
New:
```go
	return interp.Options{Stdin: o.Stdin, Keys: o.Keys, MaxSteps: steps, Timeout: timeout, MaxOutput: output, StartMs: o.StartMs, MaxFrames: max(o.MaxFrames, 0), KeyEvents: o.KeyEvents, Assets: o.Assets}
```

Edit: `internal/wasbas/service/run.go`
Old:
```go
// RunResponse is the result of Run. Status is the interpreter stop reason,
// "compile_error" or "busy". Error is null unless Status is "error".
// Diagnostics (compile errors and warnings) is never null.
type RunResponse struct {
```
New:
```go
// RunResponse is the result of Run. Status is the interpreter stop reason,
// "compile_error", "busy" or "bad_key". Error is null unless Status is "error".
// Diagnostics (compile errors and warnings), Commands.Counts, Commands.Last and
// AssetsMissing are never null.
type RunResponse struct {
```

Edit: `internal/wasbas/service/run.go`
Old:
```go
	VirtualMs     int64                 `json:"virtual_ms"`
	Diagnostics   []diag.JSONDiagnostic `json:"diagnostics"`
}
```
New:
```go
	VirtualMs     int64                 `json:"virtual_ms"`
	Frames        int                   `json:"frames"`
	Commands      host.CommandLog       `json:"commands"`
	AssetsMissing []string              `json:"assets_missing"`
	Diagnostics   []diag.JSONDiagnostic `json:"diagnostics"`
}
```

Edit: `internal/wasbas/service/run.go`
Old:
```go
// Run compiles to IR L1 (compiler.IR) and runs interp.Run without chaos,
// holding one of the 2 run slots. When ctx ends before a slot frees up, Status
// is "busy". A nil project counts as an empty one.
func Run(ctx context.Context, p *project.Project, o RunOptions) RunResponse {
	select {
	case runSlots <- struct{}{}:
	case <-ctx.Done():
		return RunResponse{Status: "busy", Diagnostics: []diag.JSONDiagnostic{}}
	}
```
New:
```go
// Run compiles to IR L1 (compiler.IR) and runs interp.Run without chaos,
// holding one of the 2 run slots. When ctx ends before a slot frees up, Status
// is "busy". Key events that ValidateKeyEvents rejects give Status "bad_key"
// before any slot is taken. A nil project counts as an empty one.
func Run(ctx context.Context, p *project.Project, o RunOptions) RunResponse {
	if ValidateKeyEvents(o.KeyEvents) != nil {
		return RunResponse{Status: "bad_key", Commands: noLog(), AssetsMissing: []string{}, Diagnostics: []diag.JSONDiagnostic{}}
	}
	select {
	case runSlots <- struct{}{}:
	case <-ctx.Done():
		return RunResponse{Status: "busy", Commands: noLog(), AssetsMissing: []string{}, Diagnostics: []diag.JSONDiagnostic{}}
	}
```

Edit: `internal/wasbas/service/run.go`
Old:
```go
		return RunResponse{Status: "compile_error", Diagnostics: ds}
```
New:
```go
		return RunResponse{Status: "compile_error", Commands: noLog(), AssetsMissing: []string{}, Diagnostics: ds}
```

Edit: `internal/wasbas/service/run.go`
Old:
```go
		VirtualMs:     r.VirtualMs,
		Diagnostics:   ds,
	}
```
New:
```go
		VirtualMs:     r.VirtualMs,
		Frames:        r.Frames,
		Commands:      r.Log,
		AssetsMissing: r.AssetsMissing,
		Diagnostics:   ds,
	}
```

Edit: `internal/wasbas/service/run.go`
Old:
```go
	return m.Files[f]
}
```
New:
```go
	return m.Files[f]
}

// ValidateKeyEvents checks a headless key script (P3 Part 0 section 7.6): every
// key must be a name of host.Keys, and frame and hold must be >= 0 (hold 0
// counts as 1). It returns a *RequestError with code "bad_key", or nil.
func ValidateKeyEvents(events []host.KeyEvent) error {
	for i, e := range events {
		if _, ok := host.KeyCode(e.Key); !ok {
			return requestError("bad_key", "key event %d: unknown key %q", i+1, e.Key)
		}
		if e.Frame < 0 || e.Hold < 0 {
			return requestError("bad_key", "key event %d: frame and hold must be 0 or more", i+1)
		}
	}
	return nil
}

// noLog is the empty command log of a run that did not start.
func noLog() host.CommandLog {
	return host.CommandLog{Counts: map[string]int{}, Last: []host.Command{}}
}
```

Edit: `internal/wasbas/reference/topics.go`
Old:
```go
// paragraphs; Example is a runnable P1 program in the formatter's style.
```
New:
```go
// paragraphs; Example is a runnable program in the formatter's style.
```

Edit: `internal/wasbas/reference/topics.go`
Old:
````go
Plums:
Data "plum", 1.25
`,
	},
}
````
New:
````go
Plums:
Data "plum", 1.25
`,
	},
	{
		ID:       "graphics",
		Title:    "Graphics",
		Keywords: []string{"Screen", "Cls", "RGB", "PSet", "Line", "Rect", "Circle", "Ellipse", "Triangle", "DrawText", "LoadImage", "CreateImage", "DrawSprite", "Camera"},
		Body: "Screen w, h opens the graphics screen and clears it; each side is 16 to 2048 pixels, and the size is 640 x 360 until Screen is called. From the first Screen or drawing call the canvas replaces the text console; Print output still reaches the console panel.\n" +
			"Colours are Integers &HRRGGBB, and RGB(r, g, b) builds one. Cls colour clears the graphics screen. PSet, Line, Rect, Circle, Ellipse and Triangle take Double coordinates; False as the last argument draws an outline. LineWidth, SetAlpha and SetBlend change all later drawing, and DrawText x, y, text writes at TextSize pixels.\n" +
			"LoadImage(\"assets/hero.png\") loads an image from the project's assets folder; CreateImage(w, h) makes a transparent one for SetPixel and GetPixel. Both return a handle. DrawImage draws a whole image, and DrawSprite img, x, y, angle, scale, frame draws one frame centred on x, y (SetFrames splits an image into frames).\n" +
			"Camera x, y, zoom, angle shows world point x, y at the screen centre, and CameraOff goes back to plain screen pixels. Everything drawn appears at the next Flip.",
		Example: `' Shapes, a sprite made pixel by pixel, a camera and text.
Screen 320, 180
Cls RGB(16, 24, 48)
Rect 10, 10, 80, 40, RGB(0, 200, 120)
Rect 100, 10, 80, 40, RGB(255, 200, 0), False
Circle 240, 30, 20, RGB(200, 60, 200)
Line 10, 70, 310, 70, RGB(255, 255, 255)
PSet 300, 160, RGB(255, 0, 0)
Dim star As Integer = CreateImage(3, 3)
SetPixel star, 1, 0, RGB(255, 255, 0)
SetPixel star, 0, 1, RGB(255, 255, 0)
SetPixel star, 1, 1, RGB(255, 255, 255)
SetPixel star, 2, 1, RGB(255, 255, 0)
SetPixel star, 1, 2, RGB(255, 255, 0)
Camera 160, 120, 4
DrawSprite star, 160, 120, 45
CameraOff
DrawText 10, 150, "Hello, graphics", RGB(255, 255, 255)
Flip
Print "star:"; ImageWidth(star); " x"; ImageHeight(star); ", centre"; GetPixel(star, 1, 1)
`,
	},
	{
		ID:       "game-loop",
		Title:    "Game loop and input",
		Keywords: []string{"Flip", "DeltaTime", "FixedStep", "SetFPS", "Millisecs", "KeyDown", "KeyHit", "MouseX", "MouseY", "MouseDown", "JoyDown", "TouchCount"},
		Body: "A game runs in a loop: read input, update the world, draw, then Flip. Flip shows the frame and waits for the next display frame; headless runs do not wait. SetFPS n caps the rate (0 = the display rate).\n" +
			"DeltaTime() returns the seconds the last frame took (1/60 before the first Flip). For steady physics, update inside Do While FixedStep(1 / 60) ... Loop: each True uses up one step of saved frame time, so updates keep pace with real time. Millisecs() returns the milliseconds since the start.\n" +
			"KeyDown(KEY_LEFT) is True while a key is held, and KeyHit(KEY_SPACE) is True once per press. The KEY_ constants name the keys: KEY_A, KEY_1, KEY_ENTER, KEY_UP and so on. MouseX(), MouseY(), MouseDown(1) and MouseHit(1) read the pointer in screen pixels, and MouseZ() sums wheel steps. JoyCount, JoyDown and JoyAxis read gamepads; TouchCount, TouchX and TouchY read touches.\n" +
			"A game usually ends with If KeyHit(KEY_ESCAPE) Then End inside its loop.",
		Example: `' A frame loop: input, fixed-step updates, drawing, Flip.
Screen 320, 180
Dim x As Double = 160
Dim updates As Integer
Dim frame As Integer
For frame = 1 To 5
    If KeyDown(KEY_RIGHT) Then x += 2
    If KeyHit(KEY_SPACE) Then Print "jump!"
    If MouseDown(1) Then x = MouseX()
    Do While FixedStep(1 / 60)
        updates += 1
    Loop
    Cls RGB(0, 0, 32)
    Rect x - 8, 150, 16, 16, RGB(0, 255, 0)
    DrawText 4, 4, "Hold Right to move", RGB(255, 255, 255)
    Flip
Next
Print "frames:"; frame - 1; " updates:"; updates; " ms:"; Millisecs()
Print "last frame took"; DeltaTime(); " s"
`,
	},
	{
		ID:       "sound",
		Title:    "Sound",
		Keywords: []string{"Sound", "Beep", "LoadSound", "PlaySound", "StopSound", "FreeSound"},
		Body: "Sound freq, ms, wave queues a tone: freq is 20 to 20000 Hz (0 is a rest), ms is 1 to 10000, and wave is 0 square, 1 triangle, 2 sine or 3 sawtooth. Tones play one after another and never make the program wait. Beep queues 800 Hz for 250 ms.\n" +
			"LoadSound(\"assets/hit.wav\") loads a sound effect from the project's assets folder and returns a handle. PlaySound snd, volume, pan, pitch plays it with volume 0 to 4, pan -1 to 1 and pitch 0.25 to 4; up to 32 effects sound at once. StopSound stops it, and FreeSound releases it.\n" +
			"A browser starts sound only after a click or key press inside the program, so the first sounds of a run may stay silent.",
		Example: `' Queue a little tune; Sound never waits.
Dim notes(3) As Double
notes(0) = 262
notes(1) = 330
notes(2) = 392
notes(3) = 523
Dim i As Integer
For i = 0 To UBound(notes)
    Sound notes(i), 150, 2
Next
Sound 0, 100
Beep
Print "queued"; UBound(notes) + 2; " tones"
`,
	},
}
````

Expected example runs under `interp.Options{}` (checked by the existing `TestTopicExamplesRun`, with no diagnostic and formatter-stable):
- `graphics` prints `star: 3 x 3, centre 16777215`;
- `game-loop` prints `frames: 5 updates: 4 ms: 83` and a DeltaTime line;
- `sound` prints `queued 5 tones`.

Each body is under 1,200 characters (about 1,080, 935 and 655) and has no tab or CR.

- [ ] **Step 5: Run the tests and confirm they pass**

```bash
go test ./internal/wasbas/service/ ./internal/wasbas/reference/ -count=1
go vet ./internal/wasbas/service/ ./internal/wasbas/reference/
gofmt -l internal/wasbas/service internal/wasbas/reference
```
Expected: `ok  	aurago/internal/wasbas/service` and `ok  	aurago/internal/wasbas/reference`; vet and gofmt print nothing. If gofmt lists a file, run `gofmt -w` on it (whitespace only) and re-run.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): service run frames, key events and command log; three reference topics" -- internal/wasbas/service/run.go internal/wasbas/service/run_test.go internal/wasbas/reference/topics.go internal/wasbas/reference/reference_test.go
```

---

## Change requests to Part 0

1. **A3 also modifies `internal/wasbas/lower/bindings_test.go`** (not in the §3 Part A row).
   - Line 14: the `intrinsics` map lacks `rgb`, so the new `RGB` overload fails with "unknown intrinsic".
   - Line 83: `len(imp.Params) != len(ov.Params)` fails for every `Stmt` row, because the import has one more parameter (the statement id).
   - Proposed §3 text: add "modify `internal/wasbas/lower/bindings_test.go` (rgb intrinsic and the `Stmt` parameter rule)" to the Part A row. The plan already contains both edits.
2. **`parser/parser_test.go` is the "one parser test case" of §3.**
   - The existing case `{"Line (1, 2)", "WB4001@1:1"}` (`parser_test.go:51`) would now give a different diagnostic. A3 replaces it with `{"Line 1, 2, 3, 4, 5", ""}`.
   - The compile test of §4.3 lives in `codegen/debugmap_test.go` (`TestP3StatementsCompile`).
   - That test uses `Dim s As String` + `Line Input s`, not `Line Input a$`. A suffixed name cannot compile without a diagnostic under Option Explicit, and a suffix on a declared name is WB4001 (`sema/symbols.go:87-90`). The parser case `Line Input s$` stays covered by `TestSimpleStatements` (`parser_test.go:104`).
   - Proposed §4.3 test text: "`Dim s As String` / `Line Input s` / `Line 1, 2, 3, 4, 5` compiles with no diagnostics and emits `wb_gfx.line`".
3. **`service.Run` cannot return a `RequestError`.**
   - It returns only `RunResponse` (`service/run.go:86`), so §4.8's "RequestError{Code: "bad_key"}, returned before the run" has no channel.
   - The plan adds an exported `service.ValidateKeyEvents(events []host.KeyEvent) error`, which returns a `*RequestError` with code `bad_key` for an unknown key, a negative frame or a negative hold.
   - `Run` checks it first and returns `RunResponse{Status: "bad_key"}` without taking a slot. The never-null fields stay non-null.
   - Proposed §4.8 text: "`service.ValidateKeyEvents` returns `RequestError{Code: "bad_key"}`; `service.Run` returns Status `bad_key` for such events before taking a slot. Part G calls `ValidateKeyEvents` first and turns its error into the tool's error result."
4. **Image pixel memory counts against the interpreter heap limit** (memory safety; not in Part 0).
   - `host.Media.AllocatedBytes()` grows by 4 bytes per pixel when an image is loaded, or when a created image gets its first `SetPixel` (pixels are allocated lazily).
   - `it.mediaCall` charges the growth through `it.alloc`. Without that, 1024 live 2048×2048 images could take 16 GiB under the default 256 MiB `MaxHeap`.
   - The count never shrinks, like `it.alloc`.
   - Proposed §4.7 line: "Image pixel memory (4 bytes per pixel, charged at load or at the first `SetPixel`) counts toward `MaxHeap`; exceeding it stops with `memory_limit`."
5. **`host.NewMedia` ignores invalid key events** (unknown key, negative frame, negative hold) instead of failing. It has no error result in §4.6, and `service`/the agent tool reject such events before a run.
   - Proposed §4.6 line: "`NewMedia` skips events that `service.ValidateKeyEvents` would reject."
6. **A decoded image with a side of 0 counts as undecodable (53).** This guards `SetFrames`/`DrawSprite` against a zero frame size; the Go decoders normally refuse such files anyway.
   - Proposed §7.2 addition: "…a file that cannot be decoded, has a side of 0 or a side over 2048 pixels → error 53".
7. **The §4.4 `modules()` case in A1 is a unit test.**
   - In A1 no builtin exists yet, so `TestModulesFollowJSFiles` checks `gen.modules()` with `wb_gfx.flip` + `wb_in.key_down` imports and gets `["core","gfx2d","input"]`.
   - A real program (`LoadImage`, `KeyDown`, `Flip`, `Print`) is compiled in A3's `TestP3StatementsCompile`, which expects `["core","console","gfx2d","input"]`.
   - The fetch-name fix lands in A1 (§13) and is covered by that A3 test. No §11 change is needed; this only records where the checks sit.
