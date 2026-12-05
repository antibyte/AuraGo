# WasBas modules (spec §3.9) and three performance demos — design and task plan

> **For agentic workers:** this is a lean design plan, not a full-code plan. Each part names the rules, the files
> and the tests. Implement with TDD where a test is listed; add no other tests.

**Goal:** projects can split code across files with `Import` (spec §3.9), and the gallery gets three demos that show
what WasmGC can do and plain JavaScript would struggle with: a realtime raytracer, a ZX Spectrum 48K emulator and a
voxel landscape flight. Each demo is split into modules of at most 300 lines.

**User decisions (2026-12-05):** implement §3.9 now (it was planned for P4); emulator = ZX Spectrum 48K (the user
states the ROM is released for non-commercial use); third demo = voxel landscape flight. Tests stay lean: only what
is needed to show the feature works.

**Recon facts this plan relies on:**
- The pipeline already takes a whole project (`compiler.Check/IR/Build(ctx, *project.Project …)`); the server, IDE and
  agent tool already send every project file. Only sema and lower compile `Files[0]`
  (`sema/sema.go` `parseEntry`/`check`/`checkFile`, `lower/lower.go` `run`).
- `IMPORT` is already a token (`lexer/token.go`); the parser reports WB4001 for it (`parser/stmt.go` parseUnsupported).
  `Public`/`Private` are not tokens.
- `source.Pos` has a file index; diagnostics, the symbol index, `ir.StmtInfo.File` and the debug map are file-aware;
  the IDE already filters diagnostics per tab.
- Select Case lowers to a compare chain (no `br_table`), there is no Byte type, no array literal, no Hex function,
  no shift operator. `Mid`, `Asc`, `Val("&H..")`, `DATA/READ` exist. Integer is i32 with wrapping overflow.
- Command log: SetPixel only adds to a count; `last` keeps the last 64 non-input calls. L1 step budget is 30 M per
  demo (L2 4×). A Z80 instruction costs roughly 130–200 interpreter steps.

---

## Part M — modules and Import (compiler, examples, tools)

### M rules (the contract)

1. **Module root** is the directory of the entry file: `src/` for `src/main.bas`, the project root for a root
   `main.bas`. `Import A` resolves `<root>/a.bas`, `Import A.B` resolves `<root>/a/b.bas`; paths match the project's
   `.bas` paths case-insensitively. (For the usual `src/main.bas` entry this is exactly spec §3.9.)
2. **Module name** (used for qualified access) is the last segment of the import path (`Engine.Physics` → `Physics`),
   case-insensitive. The entry module cannot be imported: an `Import` that resolves to the entry file is WB4002.
3. **`Import` statements** stand at the top level before every other statement except `Option` (comments and blank
   lines are fine). Elsewhere: new **WB1030** "Import statements must come before all other statements except
   Option". A repeated import of the same module in one file is ignored.
4. **Missing module:** new **WB6005** "Module '{name}' was not found (expected {path})" at the import.
5. **Cycles:** new **WB4002** "Import cycle: {cycle}" (cycle written `main → a → b → a`) at the import that closes
   the cycle.
6. **Visibility:** `Public` and `Private` are contextual words (not reserved; existing programs that use them as names
   keep working). At the top level they may prefix `Dim`, `Const`, `Sub`, `Function` and `Type`; the short form
   `Public x As T [= init]` / `Private x As T` means `Dim`. Module-level declarations are Private by default. Inside a
   procedure: WB1019 with kind `Public`/`Private`. In the entry module the modifier is allowed and has no effect.
7. **Non-entry modules** may hold at the top level only `Import`, `Dim` (with initializers), `Const`, `Type`, `Sub` and
   `Function` (plus comments). Any other statement, including `Option`, `Data` and labels, is new **WB4003** "Only
   declarations may appear at the top level of module '{module}'".
8. **Unqualified lookup** in module M: local scopes → M's own module scope (public and private) → the Public
   declarations of the modules M imports directly (not transitively) → builtins. A name found as Public in two or more
   directly imported modules (and not declared in M) is new **WB2119** "'{name}' is ambiguous: it is Public in
   modules {modules}; qualify it". TYPE names follow the same rule in the type namespace.
9. **Qualified access** `Mod.Name`, where `Mod` is the name of a directly imported module and no symbol visible
   unqualified has that name (a visible variable named like a module keeps the TYPE field meaning). It works for
   values and constants (`Palette.Soil`), array elements and function calls (`Physics.Grid(3, 4)`,
   `Physics.Speed(v)`), call statements (`Physics.Reset`, `Physics.Move x, y`, `Call Physics.Move(x, y)`), assignment
   targets (`Physics.Gravity = 9.8`) and type references (`Dim c As Palette.Color`). Unknown member: new **WB2120**
   "Module '{module}' has no Public member '{name}'"; private member: new **WB2121** "'{name}' is Private in module
   '{module}'". Two imported modules with the same module name make `Mod.` ambiguous: WB2119.
10. **Initialization order:** the top-level statements of the non-entry modules run in topological import order
    (dependencies first, ties broken by the order of a depth-first walk from the entry), each module once, all before
    the entry's statements. Implementation: `Program.Main.Body` is the concatenation in that order; each statement is
    checked in its own module's scope.
11. **IR names:** symbols of non-entry modules get the module name as prefix so names never clash: globals
    `g_<module>.<name>`, statics `s_<module>.<owner>_<name>`, procedures `<module>.<name>` (module name lowercased).
    Entry-module names do not change (existing goldens and tests stay valid).
12. **Files:** every imported module is added to the FileSet and the IR module's `Files`; statement debug info and
    function `Src` use the file of their own span. A `.bas` file that no module imports is not compiled.
13. Project limits stay as they are (200 `.bas` files, 2 MiB).

### M tasks

- **M1 AST + parser** (`ast/stmt.go`, `parser/stmt.go`, `parser/decl.go`, `parser/*_test.go`):
  `ImportStmt{Path []*ast.Ident}`; a `Public bool` (+ span of the modifier) on `DimStmt`, `ConstStmt`, `TypeDecl`,
  `ProcDecl`; `CallStmt.Qual *ast.Ident` for `Mod.Sub args`, `Mod.Sub(args)` and `Call Mod.Sub(args)`. Remove IMPORT
  from the unsupported list. WB1030 and the WB1019 cases.
  Test (one table test): `Import A`, `Import Engine.Physics`, `Public Const`, `Private Sub`, `Public x As Integer = 3`,
  `Physics.Move 1, 2`, `Call Physics.Move(1, 2)`, Import after a statement (WB1030), `Public` inside a Sub (WB1019).
- **M2 diagnostics** (`diag/catalog.go`): WB1030, WB2119, WB2120, WB2121, WB4002, WB4003, WB6005 with the texts
  above (keep the catalog order and its tests green).
- **M3 sema** (`sema/sema.go`, `sema/symbols.go`, `sema/info.go`, `sema/expr.go`, `sema/stmts.go`, `sema/decls.go`, new
  `sema/modules.go`): parse every reachable module (depth-first from the entry, rules 1–5), per-module scopes and
  type namespaces, visibility, rules 7–10. `Symbol` gets the module it belongs to (nil/entry for the entry module).
  Test (one table test in `sema/modules_test.go`, projects built with `project.FromFiles`): missing module, cycle,
  WB4003, private access, ambiguity, qualified value/call/call statement/assignment/type, unqualified access through
  an import, a private name in M shadowing an imported public one, diagnostics carrying the module's file path.
- **M4 lower** (`lower/lower.go`): number statements of all files, per-statement file in the debug info, rule 11
  names, `ir.NewModule(entry path)`.
  Test (`interp` or `compiler` package, one test): a three-module project (entry imports `A` and `B`, `B` imports
  `A`) whose module initializers print, run at L1 and L2: output shows the init order `A, B, main` and qualified
  calls work; `compiler.Build` succeeds for Debug, IDE-Run and Release; a runtime error inside module `A` reports
  `src/a.bas` and the right line through `service.Run`.
- **M5 examples** (`examples/examples.go`, `examples/examples_test.go`): a demo folder holds `main.bas` plus optional
  module files `<name>.bas` (`^[a-z][a-z0-9]*\.bas$`), embedded with `//go:embed */*.bas */meta.json`; `Detail.Files`
  = `wasbas.json`, `src/main.bas`, then `src/<module>.bas` sorted. Every `.bas` of a demo is ≤ 300 lines and starts
  with its header comment. The Node stage (`scripts/test-wasbas.mjs`) already builds the demo folder, whose entry is
  the root `main.bas` (rule 1), so it needs no change; verify it.
- **M6 tools + docs:** `internal/tools/wasbas_workspace.go` single-file load keeps the relative path (not
  `path.Base`) so a module opened on its own keeps its folder; the agent tool description and the WasBas docs
  (`documentation/wasbas.md` and the WasBas manual chapters, if any) get a short "Modules and Import" section with the
  rules above (no new test).
- **M7 IDE check:** the IDE needs no code change (it sends all files and shows diagnostics per tab). Verify by opening
  a multi-file demo in the browser smoke at the end.

---

## Part D — the three demos (common rules)

- Folder `internal/wasbas/examples/<id>/`: `main.bas` + module files, `meta.json` (`order`, 1–4 lowercase tags,
  `title`/`description` in `en` and `de`), `expect.json`, `expect.out` (empty), `expect.log` (generated with
  `go test ./internal/wasbas/examples -run 'TestDemos/all/<id>$' -update`).
- Gallery: `galleryIDs` gains `raytracer` (15), `zxspectrum` (16), `voxelflight` (17); `wantDemos = 17`.
- Every `.bas` ≤ 300 lines, header comment `' <file>.bas - <purpose>` on line 1.
- No `Rnd`/`Randomize` (own LCG). No host math in these frame demos (`Sin/Cos/Tan/Atn/Exp/Log` may differ by one ulp
  between Go and JS and the goldens compare draw arguments): a `trig.bas` module computes sine/cosine with a
  polynomial using only `+ - * /`. `Sqr` is allowed.
- The expect.json `frames` must fit the 30 M L1 step budget; pick the largest frame count that stays below ~25 M.
- All content is original (no recreation of an existing game, character or level).
- Performance target: smooth (≥ 50 fps) in the IDE-Run profile in a desktop browser at the default setting.

### D-R `raytracer` — realtime raytracer

- Modules: `main.bas` (loop, keys, HUD), `trig.bas`, `scene.bas` (spheres, light, animation), `tracer.bas`
  (intersection, shading, reflection).
- Screen 640×360. Quality keys `1`/`2`/`3`: 160×90 (scale 4), 320×180 (scale 2, default), 640×360 (scale 1); one
  image per level, drawn with `DrawSprite`.
- Scene: checkerboard floor (slightly reflective), four or five spheres (one mirror sphere, coloured spheres with
  Phong highlights), spheres move on simple orbits, one moving point light with hard shadows, sky gradient with
  horizon haze, reflection depth 2.
- Keys: LEFT/RIGHT orbit the camera, UP/DOWN zoom, SPACE pauses the animation. HUD: title, resolution, fps from
  `Millisecs` deltas, key help.
- Test: `expect.json` presses `1` at frame 0 (so the headless frames render at 160×90) and runs a few frames.

### D-Z `zxspectrum` — ZX Spectrum 48K emulator

- Z80: every documented opcode, CB/ED/DD/FD and DDCB/FDCB prefixes, the undocumented IXH/IXL/IYH/IYL forms and SLL;
  flags S Z H P/V N C as documented (DAA, block instructions, 16-bit ADC/SBC); X/Y flags may be copied from results;
  R increments per M1; IM 0/1/2, HALT, EI delay of one instruction. Decoding by the x/y/z/p/q fields of the opcode
  with small nested `Select Case`s (never a 256-way chain). Standard T-state counts, no memory contention.
- Machine: 64K memory in an Integer array, 0000–3FFF ROM (writes ignored). 69 888 T-states per frame, maskable
  interrupt at frame start. Port FE: OUT bits 0–2 border colour (bit 4 beeper may be ignored); IN returns the keyboard
  half-rows selected by the high address byte (active low) with bits 5–7 set; other ports return FF.
- Video: image 320×240 (border 32 left/right, 24 top/bottom) drawn at scale 2 on Screen 640×512, status line at the
  bottom (keys help). Only changed 8-pixel cells are redrawn (shadow copies of bitmap and attributes); FLASH swaps
  every 16 frames; the border is repainted when its colour changes. Spectrum palette (normal D7, bright FF).
- Keyboard: letters, digits, ENTER, SPACE; SHIFT/RSHIFT = CAPS SHIFT; CTRL/RCTRL/ALT = SYMBOL SHIFT; BACKSPACE =
  CAPS+0; arrows = CAPS+5/6/7/8; a few punctuation keys mapped through SYMBOL SHIFT.
- F1 types a short original BASIC program into the emulated machine through queued key presses (keyword entry) and
  runs it (for example a PLOT/DRAW fan and a CIRCLE). F2 resets the machine.
- ROM: module `rom48.bas` with `Public Sub LoadRom(...)` that decodes hex string lines into memory, generated by a
  script from the 16 384-byte `48.rom`; its header states Amstrad's copyright and that the ROM is distributed with
  Amstrad's permission for use with emulators, not for sale. The ROM file comes from the Fuse emulator repository
  (downloaded only with the user's yes).
- Modules (each ≤ 300 lines, no import cycles): for example `main.bas`, `memory.bas` (memory + ports state),
  `z80.bas` (registers, flags tables, fetch, step), `z80alu.bas`, `z80cb.bas`, `z80ed.bas`, `z80xy.bas`, `ula.bas`
  (video), `keys.bas` (matrix + autotype), `rom48.bas`.
- Test: `expect.json` runs the first frames of the boot (border turns white); the full boot to the copyright screen is
  checked once by hand (Node harness and browser).

### D-V `voxelflight` — voxel landscape flight

- Modules: `main.bas` (loop, keys, flight model, HUD), `trig.bas`, `terrain.bas` (map generation), `render.bas`
  (column renderer).
- Terrain: 256×256 wrapping heightmap from diamond-square midpoint displacement with an own LCG and a fixed seed,
  smoothed; height bands (water, sand, grass, forest, rock, snow) with per-cell variation; slope lighting from a fixed
  sun direction baked into the colour map.
- Renderer: Screen 640×400, image 320×200 at scale 2. Front-to-back column rendering with a y-buffer: for each depth
  step (growing with distance) sample the map along the view line, project, draw the visible span; distance fog to the
  sky colour; sky gradient above; water with a slight shimmer that changes per frame.
- Flight: cruises forward on its own; LEFT/RIGHT turn, UP/DOWN climb/descend, W/S speed; the camera keeps a minimum
  height above the terrain. HUD: title, speed, altitude, fps, key help.
- Test: `expect.json` runs a few frames with one LEFT key event.

---

## Execution and verification

- **Wave 1 (parallel):** Part M in the repo (one maker-agent, tasks M1–M6 in order, one commit per task). The three
  demos as prototypes in `C:/disposable/wasbas/scratch/demos/<id>/` (one maker-agent each, no repo edits), compiled
  before Part M lands by flattening the modules with `C:/disposable/wasbas/scratch/demos/concat-demo.mjs`.
- **Wave 2:** move the demos into `internal/wasbas/examples/`, add meta/expect files, gallery entries and goldens;
  `go test ./internal/wasbas/...`, `npm run test:wasbas`, the two WasBas browser smokes, plus a manual browser run of
  each demo (fps, the Spectrum boot screen, F1 program).
- **Wave 3:** one combined review (correctness + security) of the whole diff; fix Critical/Important only; final
  suites; commit. Push only on the user's yes.
