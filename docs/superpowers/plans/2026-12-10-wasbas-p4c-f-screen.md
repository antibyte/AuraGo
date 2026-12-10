# WasBas P4c — Part F: QB screen

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** This part adds the following:
- the two P4c diagnostic codes WB4102 and WB4105, and the partial handbook state;
- the host row `wb_gfx.qb_present` in Go and JS, with the pixel hash;
- the QB graphics statements `SCREEN`, `PSET`, `PRESET`, `LINE`, `CIRCLE`, `PAINT`, `DRAW` and `PALETTE`, and the function `POINT`. The parser turns them into calls of the prelude module `qbscreen`. This also brings the inclusion bit, the framebuffer intrinsics and the `wb_qb_flush` export;
- `@prelude/qbscreen.bas`: modes 1, 2, 7, 9, 12 and 13, every drawing algorithm, an original 8×8 font, and text in graphics modes;
- the `.pix` conformance sidecar, `-update-pix` and `wasbas-dev qbshot`.

**Architecture:**
- **One implementation.** WasBas source in `qbscreen.bas` computes every pixel. L0, L1, L2 and wasm run the same IR, so the Go interpreter is the pixel oracle. Hosts only check, copy and hash a frame (`qb_present`).
- **Statements become calls.** The parser turns each graphics statement into an `ast.QBCallStmt`. The node names a private `qbscreen` procedure and carries every argument; an omitted argument becomes a constant. The parser also sets `ast.QBNeedScreen` in `File.QBNeeds`. Sema includes the module by that bit and checks the node like a call of the procedure. Lowering emits it as a user call. Part H (SOUND, PLAY) uses the same path.
- **Text follows the screen.** When `qbscreen` is included, the P4b redirect table (`lower/qb_redirect.go`) sends CLS, COLOR, LOCATE and PRINT to it. In SCREEN 0 those procedures forward to the console, so text programs keep their P4b behaviour, output and IR goldens.
- **Flush.** `__QbFlush` presents the framebuffer when it has changed. Hosts call the export `wb_qb_flush` when a run ends; the runner also calls it at yields. Programs never present explicitly.

**Tech Stack:** Go 1.27.4 standard library only (module `aurago`; `hash/fnv`, `image/png`). The runtime is classic browser scripts. Node ≥ 22 runs the harness and the handbook HTML build. Git Bash.

**Files:**

Created:
- `internal/wasbas/host/qbpresent.go`, `qbpresent_test.go` (F1): `QBFrame`, `Media.QBPresent`, `PixelHash`, `QBFrame()`
- `ui/js/wasbas/runtime/qb-screen.js` (F1): the `wb_gfx.qb_present` import, the hash and the device hand-off
- `internal/wasbas/parser/qb_gfx.go` (F2): the graphics statement parsers, `qbCall`, `qbConst`, `qbFinish`
- `internal/wasbas/sema/qb_gfx.go` (F2): `QBCallStmt` checks, `POINT(n)`, WB4105
- `internal/wasbas/lower/qb_intrinsics.go` (F2): the `__Pix*` intrinsics and `qbFlushFunc`
- `internal/wasbas/prelude/qbscreen.bas` (F2 stub; F3 writes the full module)
- `internal/wasbas/interp/qbflush_test.go` (F2)
- `internal/wasbas/testdata/parse/qb_gfx.bas` and `.ast` (F2), `internal/wasbas/testdata/sema/qb_gfx.bas` (F2)
- `internal/wasbas/testdata/conformance/qb_gfx_*.bas` and `.out` (F3, F4), and their `.pix` files (F4)
- `cmd/wasbas-dev/qbshot.go` (F4)

Modified:
- F0: `diag/catalog.go`, `catalog_test.go`; `ui/lang/wasbas/*.json`; `sema/coverage_test.go`; `documentation/wasbas-manual/manual.json`; `ui/wasbas-manual/` (`--html-only` outputs)
- F1: `host/registry.go`, `host/media.go`, `host/host_test.go`, `host/js_sync_test.go`; `interp/interp.go`, `interp/hostcall.go`, `interp/media.go`; `codegen/debugmap.go`; `scripts/wasbas/node-host.mjs`, `scripts/wasbas/test-runtime-unit.mjs`; `internal/server/wasbas_runner.go`, `wasbas_runner_test.go`
- F2:
  - parser and words: `parser/parser.go`, `parser/qb_stmt.go`, `qbwords/qbwords.go`;
  - prelude and builtins: `prelude/prelude.go`, `prelude/prelude_test.go`, `builtins/qb.go`, `builtins/builtins_test.go`;
  - sema: `sema/prelude.go`, `sema/coverage_test.go`;
  - IR and lowering: `ir/module.go`, `lower/lower.go`, `lower/qb_stmts.go`, `lower/intrinsics.go`;
  - back end: `resume/callgraph.go`, `resume/resume.go`, `codegen/codegen.go`, `interp/hostcall.go`;
  - generated: `ui/wasbas-manual/`
- F3: `prelude/qbscreen.bas` (rewritten), `lower/qb_redirect.go`
- F4: `conformance/conformance.go`, `conformance/run_test.go`, `conformance/conformance_test.go`; `cmd/wasbas-dev/suite.go`, `cmd/wasbas-dev/main.go`; `scripts/test-wasbas.mjs`

The task blocks of F2–F4 are authoritative for their file lists.

---

## Contract for later parts

### F.1 Order and the anchor rule

F0 and F1 run in batch 8, F2 in batch 9, F3 (F3a and F3b) in batch 10, and F4 in batch 11. J1 (batch 9), J2 (10), H1 (11), G1 (12), K and L build on what follows.

**Anchor rule.** A later part anchors only on lines this contract names as anchors. Several later parts may insert at the same anchor. In that case each Old block is exactly the anchor, and each New block is the anchor followed by that part's own lines. Either order then applies cleanly, because nobody changes the anchor itself.

### F.2 What the QB screen does (F3, `@prelude/qbscreen.bas`)

**Modes.**

| Mode | Size | Colours | Text grid | Cell | Default palette | Start foreground |
|---|---|---|---|---|---|---|
| 0 | console | 16 | console | — | console | console |
| 1 | 320×200 | 4 | 25×40 | 8×8 | 0 black, 1 `55FFFF`, 2 `FF55FF`, 3 `FFFFFF` | 3 |
| 2 | 640×200 | 2 | 25×80 | 8×8 | 0 black, 1 `FFFFFF` | 1 |
| 7 | 320×200 | 16 | 25×40 | 8×8 | the 16 CGA colours of `screen-view.js` | 15 |
| 9 | 640×350 | 16 | 25×80 | 8×14 | the 16 CGA colours | 15 |
| 12 | 640×480 | 16 | 30×80 | 8×16 | the 16 CGA colours | 15 |
| 13 | 320×200 | 256 | 25×40 | 8×8 | entries 0–15 are the CGA colours; 16–255 come from a formula in `qbscreen.bas` (pinned by the pixel hashes) | 15 |

The CGA colours are `000000 0000AA 00AA00 00AAAA AA0000 AA00AA AA5500 AAAAAA 555555 5555FF 55FF55 55FFFF FF5555 FF55FF FFFF55 FFFFFF`. A present always sends 256 palette entries; entries beyond the mode's colour count are 0.

**`SCREEN m`.**
- m must be 0, 1, 2, 7, 9, 12 or 13; anything else raises error 5.
- A graphics mode starts fresh, even when it is the current mode:
  - every pixel is set to index 0 and the palette to the mode default;
  - the foreground is the start colour above and the background is 0;
  - the text cursor goes to row 1, column 1, and the graphics cursor ("last point") to (w \ 2, h \ 2);
  - the frame is marked dirty.
- `SCREEN 0` after a graphics mode calls `qb_present("", 0, 0, "")`, so the console shows again and `PixelHash` becomes "". `SCREEN 0` while already in SCREEN 0 does nothing.

**Drawing rules.**
- **Coordinates** are Single and round half to even, as `CINT` does. Pixels outside the screen are clipped without an error.
- **Colours.** A colour outside 0..colours-1 raises error 5. An omitted colour is the foreground; for PRESET it is the background.
- **Mode 0.** Every graphics statement, and `POINT`, raises error 5 in SCREEN 0, as in QBasic.
- **Last point.** It becomes:
  - for PSET and PRESET, the point;
  - for LINE, the second point;
  - for CIRCLE and PAINT, the given point;
  - for DRAW, the pen position.
- **STEP** makes a point relative to the last point. For LINE, the second point is relative to the first.
- **LINE** draws an integer Bresenham line from the first point to the second, both ends included. An omitted first point is the last point.
  - `B` draws a rectangle outline and `BF` a filled rectangle.
  - The style is a 16-bit mask: pixel k of a line (counting from 0) is drawn when bit 15 − (k mod 16) is set. `BF` ignores the style.
- **CIRCLE.**
  - The default aspect is (4/3)·(h/w): 0.8333 in modes 1, 7 and 13, 0.4167 in mode 2, 0.7292 in mode 9 and 1 in mode 12 (CR-F16).
  - For aspect < 1, the x radius is r and the y radius is r·aspect. For aspect ≥ 1, the y radius is r and the x radius is r/aspect.
  - Angles are in radians and run counter-clockwise with y pointing up. A negative angle also draws a radius line, and its absolute value is used.
- **PAINT** fills the 4-connected region around the point. The border colour bounds it, and the default border is the paint colour. It uses an explicit stack, not recursion. If the start pixel already has the border colour, PAINT does nothing.
- **DRAW** follows the command list of §4.8. `X` and `=` (VARPTR$ substitution) raise error 5, and so does any unknown command letter.
- **PALETTE attr, rgb.**
  - rgb is `&H00BBGGRR` with 6-bit components; v8 = (v6 << 2) | (v6 >> 4).
  - An attr outside 0..colours-1, or a component above 63, raises error 5.
  - `PALETTE` with no arguments restores the mode default.
  - A palette change marks the frame dirty: the pixels already drawn change colour, as on VGA.
- **`POINT(x, y)`** returns the palette index at the rounded point, or -1 outside the screen.

**Text in graphics modes.**
- PRINT, CLS, COLOR and LOCATE work on the framebuffer, not on stdout.
- **PRINT** draws glyphs in the foreground colour on the background colour. It follows the console's zone (14 columns) and newline rules. Past the last row, the text area scrolls up by one cell row.
- **CLS** (with any argument) fills the screen with the background colour and puts the cursor at 1,1.
- **COLOR** f[, b] sets the foreground and, when given, the background. Each must be in 0..colours-1, otherwise error 5.
- **LOCATE** r, c must stay inside the text grid, otherwise error 5.
- `INPUT`, `LINE INPUT` and `INKEY$` stay on the console.
- **Glyph rows.** Row r of a cell shows glyph row ⌊r·8 / cell height⌋.
- **The font** covers the units 32–126 and the 20 Unicode units that `qb.bas` maps from CP437 176–178, 179, 180, 191–197, 217–223 and 254. Every other unit draws as a hollow box.

### F.3 Statement words → `QBCallStmt` (F2; H and J use the same path)

**The parser.** F2 creates `parser/qb_gfx.go` with these helpers:

```go
// qbCall returns the QBCallStmt of the QB word t: a call of the private
// prelude procedure module.proc with args complete and in parameter order.
// Word is t's text in upper case. It ORs need into the file's QBNeeds and
// spans t to the last consumed token.
func (p *parser) qbCall(t lexer.Token, module, proc string, need uint32, args []ast.Expr) ast.Stmt

// qbConst is the constant v with the span of t, used for an omitted argument:
// an *ast.IntLit, wrapped in an *ast.UnaryExpr{Op: ast.UnaryNeg} when v < 0.
func qbConst(t lexer.Token, v int64) ast.Expr
```

A statement parser has the type `stmtFunc` (`func(p *parser) ast.Stmt`).
- The current token is the word, which has not been consumed yet: the parser starts with `t := p.next()`.
- It parses its arguments with `p.parseExpr()`, `p.got(...)` and `p.expect(...)`.
- On a syntax error it returns `p.skipBad(t)`; then no node is built and no bit is set.
- Every part registers its words in an `init()` in its own file. F2 uses `parser/qb_gfx.go`; H1 uses e.g. `parser/qb_sound.go`.
  - A registration is `qbStmtWords["sound"] = parseQBSound`, where the key is the word in lower case plus its suffix.
  - A `qbStmtWords` entry takes precedence over `qbwords`, so a parser that must still reject a two-word form checks it first and returns `p.rejectWord()`; `parseKey` in `qb_stmt.go` is the model. Example: `PLAY ON|OFF|STOP` → WB4104.

**Inclusion bits.** `ast.QBNeedScreen = 1` and `ast.QBNeedSound = 2` already exist in `ast/qb.go`.
- F2 adds the field `qbNeeds uint32` to the parser struct and sets `file.QBNeeds = p.qbFinish()` in `ParseFile`.
- `qbFinish` returns `p.qbNeeds`, plus `QBNeedScreen` when a QB file has the IDENT `point` (no suffix) followed by `(`.
- A part that needs a new bit appends it to the const block in `ast/qb.go`, after `QBNeedSound`.

**Sema** (F2, `sema/qb_gfx.go`). A handler checks every `*ast.QBCallStmt`:
- It finds the procedure with `c.preludeProc(s.Module, s.Proc)`. A missing procedure is an internal error.
- It checks the argument count against the parameters.
- It coerces each argument to its parameter type in `ctxConvert`.
- It records `c.info.Calls[s] = &Call{Kind: CallUser, Proc: proc, Args: s.Args, Defaults: make(n), ByRefOut: make(n), Result: types.TVoid}`.

The prelude procedures must be `Sub`s whose parameters are all ByVal (the default).

**Lowering** (F2). `lower/qb_stmts.go` gains `case *ast.QBCallStmt:`, which lowers the recorded call through the existing user-call path.
- H and J need no sema or lowering code for a word that uses this path. They only need the prelude procedure and the module's `Need` bit (F.4).
- F2 confirms the exact lowering call against the code.

**The F2 words:**

| QB form | Procedure (`qbscreen.`) | Arguments, in parameter order |
|---|---|---|
| `SCREEN m` | `__QbScreen` | m. A second or later argument gives WB4105 "SCREEN pages" |
| `PSET [STEP](x, y)[, c]` | `__QbPSet` | x, y, c or -1, flags (1 = STEP) |
| `PRESET [STEP](x, y)[, c]` | `__QbPSet` | x, y, c or -1, flags (2 \| STEP 1) |
| `LINE [[STEP](x1, y1)]-[STEP](x2, y2)[, [c][, [B\|BF][, style]]]` | `__QbLine` | x1 or 0, y1 or 0, x2, y2, c or -1, box 0/1/2, style or -1, flags (1 first point omitted, 2 STEP first, 4 STEP second) |
| `CIRCLE [STEP](x, y), r[, [c][, [start][, [end][, aspect]]]]` | `__QbCircle` | x, y, r, c or -1, start or 0, end or 0, aspect or 0, flags (1 STEP, 2 start given, 4 end given, 8 aspect given) |
| `PAINT [STEP](x, y)[, [c][, border]]` | `__QbPaint` | x, y, c or -1, border or -1, flags (1 STEP). A third argument gives WB4105 "PAINT tiles" (parser); a String c gives WB4105 "PAINT tiles" (sema) |
| `DRAW s` | `__QbDraw` | s |
| `PALETTE [attr, rgb]` | `__QbPalette` | attr or 0, rgb or 0, flags (1 = no arguments). `PALETTE USING` gives WB4105 "PALETTE USING" |
| `POINT(x, y)` (function) | the builtin `Point` → BindPrelude `qbscreen.__QbPoint` | `POINT(n)` with one argument gives WB4105 "POINT(n)" (sema) |

The other graphics words give WB4105 from `qbwords`: `VIEW`, `WINDOW`, `PCOPY`, graphics `GET (`/`PUT (`, and the name `PMAP`. `VIEW PRINT` stays WB4103.

### F.4 Hooks and their anchor lines

**`internal/wasbas/parser/qb_stmt.go`.** F2 changes only the body of `lineGraphics`, which then parses the LINE form above. Its doc comment becomes `// lineGraphics parses QB LINE graphics (§4.8, P4c F2). t is LINE.` J2 owns `fileStmt`. H1 and J2 do not need the `init()` block of this file.

**`internal/wasbas/parser/parser.go`.** F2 adds this struct field after the `optionBase` line:

```go
	qbNeeds    uint32 // the QBNeed bits the QB statements of this file set (P4c)
```

It also adds `	file.QBNeeds = p.qbFinish()` after `	file.Body = p.parseBlock()`.

**`internal/wasbas/qbwords/qbwords.go` after F2.**
- The const block gains `	screen   = "WB4105"` after the `events` line. Anchor for J2's `files = "WB4102"`: `	hardware = "WB4101"`.
- The `later` list is split into lines that each belong to one part. Anchors:

```go
	add(statements, later, "OPEN", "CLOSE", "KILL", "GET", "PUT", "FIELD", "LSET", "RSET", "SEEK", "LOCK", "UNLOCK")
	add(statements, later, "SOUND", "PLAY")
```
- J2 replaces or deletes the first line, the `#` loop below it and the names line `	add(names, later, "EOF", "LOF", "FREEFILE", "LOC", "MKI$", "MKL$", "MKS$", "MKD$",` (plus its continuation `		"CVI", "CVL", "CVS", "CVD")`).
- H1 deletes the second line.
- `Statements()` becomes:

```go
	out := []string{"resume", "error", "defint", "deflng", "defsng", "defdbl", "defstr", "def", "declare",
		"common", "swap", "mid$", "write", "system", "key"}
	out = append(out, "screen", "pset", "preset", "circle", "paint", "draw", "palette") // P4c F2
	return out
```
  The anchor is the `// P4c F2` line: H1 and J2 each insert their own `out = append(...) // P4c H1|J2` line after it.

**`internal/wasbas/prelude/prelude.go` after F2.**
- It imports `aurago/internal/wasbas/ast`.
- `Module` gains `AnyQB bool` (include the module whenever a user file is QB) and `Need uint32` (include it when some user file has one of these bits).
- Anchors:

```go
//go:embed qbscreen.bas
var qbscreenText string
```
```go
		{Name: "qb", Path: "@prelude/qb.bas", Text: qbText, AnyQB: true},
		{Name: "qbscreen", Path: "@prelude/qbscreen.bas", Text: qbscreenText, Need: ast.QBNeedScreen},
```
- H1 inserts `//go:embed qbsound.bas` and `var qbsoundText string` after the first anchor, and `		{Name: "qbsound", Path: "@prelude/qbsound.bas", Text: qbsoundText, Need: ast.QBNeedSound},` after the qbscreen line.
- `prelude_test.go`'s `uses` map gains a `"qbscreen"` program in F2. H1 adds a `"qbsound"` one, anchored after the qbscreen entry F2 writes.

**`internal/wasbas/sema/prelude.go`.** F2 changes the inclusion to these two lines; no later part needs to touch them:

```go
	qb, needs := hasQBFile(files), qbNeeds(files)
```
```go
			need := mentions(pm, idents, exc) || (qb && pm.AnyQB) || needs&pm.Need != 0
```

**The sema intrinsics table after F2.** A later intrinsic replaces the whole literal and realigns it with gofmt.

```go
	"__equals":     {2, types.TBoolean},
	"__errfile":    {1, types.TString},
	"__errline":    {1, types.TInteger},
	"__hash":       {1, types.TInteger},
	"__pixfill":    {4, types.TVoid},
	"__pixget":     {2, types.TInteger},
	"__pixnew":     {1, types.TString},
	"__pixpresent": {4, types.TVoid},
	"__pixset":     {3, types.TVoid},
	"__raise":      {1, types.TVoid},
```

**The intrinsics.** Only prelude files may call them; they apply no checks.

| Intrinsic | Effect |
|---|---|
| `__PixNew(n As Integer) As String` | n zero units |
| `__PixGet(buf As String, i As Integer) As Integer` | the unit at i |
| `__PixSet(buf As String, i As Integer, v As Integer)` | writes v at i, in place |
| `__PixFill(buf As String, i As Integer, n As Integer, v As Integer)` | writes v at i..i+n-1 |
| `__PixPresent(pix As String, w As Integer, h As Integer, pal As String)` | calls `wb_gfx.qb_present` (CR-F6) |

In `lower/intrinsics.go`, F2 inserts `	case "__pixnew", "__pixget", "__pixset", "__pixfill", "__pixpresent":` before the anchor `	default:` / `		panic(internalf("unknown prelude intrinsic %q", name))`.

**`internal/wasbas/builtins/qb.go` after F2.**
- `Point` is a FuncKind builtin with category `graphics`, Phase 4 and `QBOnly`. Its one overload is `ov(BindPrelude, "qbscreen.__QbPoint", tI, arg("x", tS), arg("y", tS))`.
- The anchor is the return-list tail:

```go
		point,
		erl,
	}
```
- Later P4c builtins go between `point,` and `erl,`, because `reference_test.go` pins `Erl` as the last builtin.
- In `builtins_test.go`, `p4bOrder` becomes `"CByte CSByte CShort CUShort Point Erl"`. J2 replaces that line.
- The BindPrelude check accepts any target `qb*.__Qb*`.

**`internal/wasbas/lower/qb_redirect.go` after F3.**
- `qbRedirect` first asks `l.hasPrelude("qbscreen")`, a new helper that reports whether the program includes that prelude module.
- If it is included, the pieces go to `qbscreen.__QbScrCls`, `__QbScrColor`, `__QbScrLocate`, `__QbPrint` and `__QbPrintZone`; otherwise to the P4b targets.
- Later parts do not touch this file.

**`internal/wasbas/sema/coverage_test.go`.**
- After F0 the pending set is `var pending = map[diag.Code]bool{"WB4102": true, "WB4105": true}`.
- After F2 it is `var pending = map[diag.Code]bool{"WB4102": true}`.
- J2 deletes the set, its comment and the condition `&& !pending[e.Code]`.

### F.5 Host row, Go API, flush export and Result

- **Registry row 79** (F1): `{Module: "wb_gfx", Name: "qb_present", Params: []ValType{VStr, VI32, VI32, VStr}, JSFile: "qb-screen.js", Phase: 4, Doc: …}`, with no flags. `const IdxQbPresent = 79` follows the P4a const block.
  - J1 appends rows 80–92 after the `qb_present` row line, which is the anchor.
  - J1 adds its index block after the anchor `const IdxQbPresent = 79`.
  - `host_test.go`'s `TestRegistryTable` pins 80. J1 changes that line to 93.
  - `TestP4Rows` no longer pins the total.
  - J1 adds its own row test after `TestQbPresentRow`, anchoring on `// nameSet turns a space-separated list into a set.`.
- **Go API** (`host/qbpresent.go`):

```go
type QBFrame struct {
	W, H int
	Pix  []byte // W*H palette indexes, row by row
	Pal  []byte // 768 bytes R, G, B
}
func (md *Media) QBPresent(pix []uint16, w, h int32, pal []uint16) error // w == 0: hide and forget
func (md *Media) PixelHash() string  // "" before the first present and after a hide
func (md *Media) QBFrame() QBFrame   // W == 0 when no QB screen is shown
```

  A refused frame returns an error and keeps the old frame. A refused frame has a side outside 1..2048, `len(pix) != w*h` or `len(pal) != 768`.
- **The hash** (§8.4) is FNV-1a 64 over w (2 bytes, little-endian), h (2 bytes, little-endian), the low byte of each pixel unit row by row, and the low bytes of the 768 palette units. It is written as 16 lowercase hex digits.
- **`interp/media.go`.** The range check becomes:

```go
	if (h.Registry < host.IdxGfxScreen || h.Registry > host.IdxSndBeep) && h.Registry != host.IdxQbPresent {
```

  J1 replaces this line. A refused frame halts the run with `StopInternal`.
- **`interp.Result`** gains `PixelHash string` and `QBFrame host.QBFrame`. `result()` fills both from `mc.Media`.
- **`ir.Module.QBFlush *ir.Func`** (F2) is the IR function of `qbscreen.__QbFlush` when the program includes `qbscreen`, else nil.
  - `__QbFlush` has no loop and calls only `__PixPresent`, so it uses no fuel and never suspends.
  - `resume` marks it as a root and returns an error if it may suspend.
  - Codegen exports it as `wb_qb_flush` (no parameters, no results) when it is non-nil.
- **`interp.Run`** (F2) runs the flush once after the run ends, at every level, unless the stop is `StopInternal`.
  - The flush starts at depth 0 with a fresh step budget and calls host imports directly.
  - A stop inside the flush turns the result into `StopInternal` with the message `wb_qb_flush: …`.
  - Then `result()` reads `PixelHash`, `QBFrame`, `Log` and `Commands`, so the flush's `qb_present` is counted the same way in Go and JS.

### F.6 JS runtime and `node-host.mjs`

- **`qb-screen.js`** registers `R.modules['qb-screen']`. It declares `def('qb_present', 'siis', …)` on one line.
  - It keeps `host.qbScreen = { w, h, hash, presents }`.
  - A refused frame throws an `Error` whose message contains `qb_present`, so the run traps.
- **`RUNTIME_FILES`** after F1 is `['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js', 'qb-screen.js']`. J1 replaces this line to append `'storage.js'`. The same list is pinned in `test-runtime-unit.mjs`; anchor: `  assert.deepEqual(RUNTIME_FILES, ['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js', 'qb-screen.js']);`.
- **`runModule` after F1.** F4 does not change it.
  - **`out`** is `{ stop, exitCode, stdout, screen, error, yields, slices, frames, commands, assetsMissing, pix: '' }`.
  - **Flush.** After `host.bind(ex)`, `flush = ex.wb_qb_flush` when it is a function.
  - **`finish()`** first calls `flush()` when it is set and `out.stop !== 'trap'`. If the flush throws, the run becomes `trap` with the detail `wb_qb_flush: …`. Then finish reads the console, slices, frames, commands and assets as before. It ends with `out.pix = host.qbScreen ? host.qbScreen.hash : '';`, which is the anchor line for J1's `out.store`.
- **`js_sync_test.go`.**
  - `jsImportFiles` lists (module, file) pairs, and `TestJSSyncImports` compares each pair's rows. It also fails for a non-`wb` row whose pair is not listed.
  - J1 adds `{"wb_io", "storage.js"},` after the anchor `	{"wb_gfx", "qb-screen.js"},`.
  - `TestJSSyncCoreP4` checks only module `wb` and keeps its count of 2.
- **`codegen/debugmap.go`.** `modules()` lists `"console", "gfx2d", "input", "audio", "qb-screen"`. J1 appends `"storage"` to the same line.

### F.7 Runner hooks for G1

- **Script order.** The runner page (F1) loads core, console, gfx2d, input, audio, `qb-screen.js`, then screen-view and runner. J1 inserts `storage.js` after `qb-screen.js`.
  - Anchor in `wasbas_runner.go`: `` `<script src="` + o + `/js/wasbas/runtime/qb-screen.js"></script>` + ``.
  - Anchor in the frozen test: `qb-screen.js"></script><script src="ORIGIN/js/wasbas/runtime/screen-view.js"></script>`.
- **`createHost(options)`** passes `options.qbDevice` to qb-screen's installer. The device is `{ present(w, h, rgba) }`:
  - `rgba` is a fresh `Uint8ClampedArray` of w·h·4 bytes, ready for `new ImageData(rgba, w, h)`;
  - `present(0, 0, null)` means "show the console again".

  G1 builds the device (for example `R.createQbDevice(canvas)` next to `R.createCanvasDevice`). The runner passes it in its `R.createHost({...})` call, next to `gfxDevice`.
- **Flush calls.** Call `ex.wb_qb_flush` only when `typeof ex.wb_qb_flush === 'function'`.
  - It is safe between any two wasm calls, including while an L2 program is suspended.
  - It presents only when the frame changed.
  - Call it at yields at most once per animation frame, and once at exit for every status except `trap`.
- **Display.** Show w×h at a 4:3 display aspect with pixelated scaling, whatever w and h are. Keep the console line editor usable for `INPUT` while the QB canvas is shown.
- **`host.qbScreen`** (`w`, `h`, `hash`, `presents`) is available for runner tests.

### F.8 `.pix`, `-update-pix`, qbshot and corpus rules (F4)

- **Sidecar.** `<name>.pix` sits next to `<name>.bas` in `internal/wasbas/testdata/conformance/`.
  - It holds one line: 16 lowercase hex digits and `\n`. The lint rejects CR, other text and an empty hash.
  - A `.pix` requires the run to end with a QB screen shown.
- **Go types.** `Case.Pix *string` is nil without a file. `Outcome.Pix string` is the result's `PixelHash`. `Check` reports a `pix` mismatch, and every level (L0, L1, L2) is compared.
- **Suite and Node.** The build-suite manifest gains `expect.pix` (a string or null) and `interp.pix` (a string). `compareRun` in `scripts/test-wasbas.mjs` compares `r.pix` with both.
- **Generate.** `go test ./internal/wasbas/conformance -run 'TestConformance/cases/<prefix>' -update-pix -count=1` writes each missing `.pix` from the L0 run when the hash is non-empty. It never overwrites an existing file: to regenerate, delete the file first.
- **Review.** `go run ./cmd/wasbas-dev qbshot <file.bas> <out.png>` compiles the file and runs it at L0 without stdin or keys. It writes `Result.QBFrame` as an RGB PNG, scaled by `-scale n` (default 2, no aspect correction). It exits 1 when the run ends without a QB screen shown.
- **Corpus rule for graphics programs** (CR-F13). In graphics modes PRINT goes to the framebuffer, and every finite case needs a non-empty `.out`. So stdout lines must be printed in SCREEN 0.
  - Print before the first `SCREEN n`.
  - Or read values back, switch to `SCREEN 0`, print them, then switch to `SCREEN n` again and redraw (a `SUB` called twice).
  - A `.pix` program must end with the graphics screen shown.
- **Programs and counts.** F's programs are named `qb_gfx_*` and count toward the `qb_` group: 6 in F3 and 8 in F4, 14 in total, 12 of them with `.pix`. L1's `qbc_` graphics programs follow the same rules and generate their `.pix` files the same way.

### F.9 Diagnostics

| Code | Template | Who emits it |
|---|---|---|
| WB4102 | `'{feature}' is not supported in QB mode; open text files FOR INPUT, OUTPUT or APPEND` | J2 |
| WB4105 | `'{feature}' is not supported in QB mode; draw on the visible screen with plain coordinates` | F2 |

The catalog has 145 entries after F0. F2 adds `testdata/sema/qb_gfx.bas` with the WB4105 sites.

### F.10 Items for L3 (handbook and docs)

- **Names to document:**
  - the builtin `point` (reference JSON, `dialect: qb`);
  - the statement words `screen`, `pset`, `preset`, `circle`, `paint`, `draw` and `palette` (`qbwords.Statements`);
  - the codes WB4102 and WB4105.
- **Topic and docs.** The topic `qb-graphics`, and the `documentation/wasbas.md` section on the QB screen.
- **`scripts/wasbas-manual/shot.html`** must load `qb-screen.js` (and `storage.js` after J1) before any handbook example uses QB graphics. That file is a hashed input, so this belongs to L3.
- **Differences appendix:**
  - COLOR in graphics modes (fore and back in every mode);
  - DRAW `X` and `=`;
  - PAINT tiles;
  - VIEW, WINDOW, PCOPY, graphics GET/PUT and PMAP (WB4105);
  - the mode 13 palette formula;
  - the hollow-box glyph for units outside the font.

## Part 0 change requests

- **CR-F1 (§10.1).** A5 deleted the sema pending set, so F0 re-creates it with WB4102 and WB4105. F2 removes WB4105, and J2 removes WB4102 and deletes the set.
- **CR-F2 (§12 F1).** F1 does not pin a hex value for the 2×2 frame, because no executor can derive it by hand.
  - Go checks `QBPresent` (which uses `hash/fnv`) against a hand-written FNV-1a loop.
  - JS checks the 16-bit-limb code against a BigInt loop.
  - Both reference loops are pinned to the public FNV-1a 64 test vector `"a"` → `af63dc4c8601ec8c`.
  - That Go and JS agree on real frames is pinned by F4's `.pix` files, which both engines must match.
- **CR-F3 (§8.5).** `js_sync_test.go` assumed one runtime file per module and that every Phase 4 row is in `core.js`.
  - `jsImportFiles` becomes a list of (module, file) pairs, with a check that every non-`wb` row is listed.
  - `TestJSSyncCoreP4` filters on module `wb`.
- **CR-F4 (§8.5).** The runner page must load `qb-screen.js`, otherwise a QB graphics module fails to link. F1 edits `internal/server/wasbas_runner.go` and its frozen test ("nine assets"). J1 does the same for `storage.js`. `shot.html` goes to L3 (F.10).
- **CR-F5 (§7.6).** The field is `QBFlush *ir.Func`. The IR type is `Func`, not `Function`.
- **CR-F6 (§7.6).** There is a fifth intrinsic, `__PixPresent(pix, w, h, pal)`, which lowers to the host call `wb_gfx.qb_present`. Prelude source has no other way to call a host import.
- **CR-F7 (§20.2).** `prelude/prelude.go`, `prelude_test.go` and a stub `qbscreen.bas` land in F2 (batch 9), not F3. F2's sema and interp tests need the module. F3 rewrites `qbscreen.bas` completely. H1 (batch 11) still comes after.
- **CR-F8 (§14).** F2 also edits these files, which the outline does not name:
  - `parser/parser.go`, `qbwords/qbwords.go` and `builtins/builtins_test.go`;
  - `lower/qb_stmts.go`, `lower/intrinsics.go` and `lower/lower.go`;
  - `resume/callgraph.go`, `resume/resume.go` and `codegen/codegen.go`.
- **CR-F9 (§9, B3).** `Point` goes before `Erl` in `qbBuiltins`, because `reference_test.go` pins `Erl` as the last builtin. The same holds for every later P4c builtin. `p4bOrder` and the BindPrelude target rule in `builtins_test.go` change in F2.
- **CR-F10 (§8.3).** These additions are not in the overview:
  - `host/media.go` gains the field `qb qbState` (F1);
  - `Media.QBFrame()` and `interp.Result.QBFrame` exist for qbshot;
  - `Result` fields are filled in `result()`.
- **CR-F11 (§7.6).** A stop inside the Go flush becomes `StopInternal`, the counterpart of the Node `trap`, instead of being ignored.
- **CR-F12 (§8.5).** Every `node-host.mjs` change of Part F is in F1. F4 changes only `scripts/test-wasbas.mjs`.
- **CR-F13 (§11, §12 F3/F4).** Graphics conformance programs print stdout only in SCREEN 0 (F.8). F3's readback programs return to their graphics screen and redraw, so F4 can give them `.pix` files too. The `.pix` count is 12 of 14.
- **CR-F14 (§4.10, §20.2).**
  - F2 splits `qbwords`' `later` list into one line per owner: the J2 file words and the H1 sound words.
  - `Statements()` is extended through appended lines.
  - Each part registers its parser words in its own file.

  J2 and H1 are written in parallel, so their edits must not touch the same lines.
- **CR-F15 (P3 §4.4).** `codegen/debugmap.go` `modules()` lists `"qb-screen"` (F1). J1 adds `"storage"`.
- **CR-F16 (§4.8).** The default CIRCLE aspect is (4/3)·(h/w), the value that looks round on a 4:3 display (SCREEN 13: 0.8333, so r = 30 gives a y radius of 25). The overview's "4/3 · h/w · 3/4" reduces to h/w and is wrong. Graphics statements and `POINT` in SCREEN 0 raise error 5, as in QBasic.

---

### Task F0: P4c catalog codes, i18n, pending set, coverage partial

**Files:**
- Modify: `internal/wasbas/diag/catalog.go`, `internal/wasbas/diag/catalog_test.go`
- Modify: `ui/lang/wasbas/en.json`, `ui/lang/wasbas/de.json`, and the byte copies `ui/lang/wasbas/{cs,da,el,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`
- Modify: `internal/wasbas/sema/coverage_test.go`
- Modify: `documentation/wasbas-manual/manual.json`
- Modify (generated): `ui/wasbas-manual/` (outputs of `--html-only`)
- Test: `go test ./internal/wasbas/diag/`, `TestWasBasTranslations`, sema `TestCoverage`, manual `TestFresh` and `TestCoverage`

Minimal tests (P4b-1, §12 F0): the catalog count of 145 with the two verbatim templates, and the i18n test.

Tests this task breaks, and how it fixes them:
- **`TestCatalogShape`:** the count goes from 143 to 145.
- **`TestWasBasTranslations`:** en.json must equal the catalog, so the keys are added to en, de and the 14 copies.
- **sema `TestCoverage`:** the two codes have no expectation yet, so they go into the pending set.
- **manual `TestFresh`:** the catalog and `manual.json` are hashed inputs, so the task reruns `--html-only`.

- [ ] **Step 1: Impact checks for the edited test functions**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestCatalogShape" --direction upstream --repo .
```
Expected: no upstream callers (a test function); risk LOW or UNKNOWN. On UNKNOWN, confirm with `git grep -n "TestCatalogShape" -- internal/wasbas/diag`, which should show only the definition, and go on. On HIGH or CRITICAL, stop and report.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestCatalogTemplatesVerbatim" --direction upstream --repo .
```
Expected: as above; confirm UNKNOWN with `git grep -n "TestCatalogTemplatesVerbatim" -- internal/wasbas/diag`.

- [ ] **Step 2: Write the failing catalog tests**

Edit: `internal/wasbas/diag/catalog_test.go`
Old:
```go
	if len(Catalog) != 143 {
		t.Fatalf("catalog has %d entries, want 143", len(Catalog))
	}
```
New:
```go
	if len(Catalog) != 145 {
		t.Fatalf("catalog has %d entries, want 145", len(Catalog))
	}
```

Edit: `internal/wasbas/diag/catalog_test.go`
Old:
```go
		{"WB4004", "'{feature}' is only available in QB mode; put '$DIALECT: QB on line 1"},
```
New:
```go
		{"WB4004", "'{feature}' is only available in QB mode; put '$DIALECT: QB on line 1"},
		{"WB4102", "'{feature}' is not supported in QB mode; open text files FOR INPUT, OUTPUT or APPEND"},
		{"WB4105", "'{feature}' is not supported in QB mode; draw on the visible screen with plain coordinates"},
```

- [ ] **Step 3: Run the catalog tests and see them fail**

```bash
go test ./internal/wasbas/diag/ -count=1
```
Expected: FAIL with `catalog has 143 entries, want 145`. (`TestCatalogTemplatesVerbatim` also reports `WB4102 template = ""` and `WB4105 template = ""`.)

- [ ] **Step 4: Add the two P4c codes to the catalog**

Edit: `internal/wasbas/diag/catalog.go`
Old:
```go
	entry("WB4101", Error, "'{feature}' reads or writes DOS memory or hardware ports, which WasBas does not have"),
	entry("WB4103", Error, "'{feature}' is not supported in QB mode"),
	entry("WB4104", Error, "Event trapping ('{feature}') is not supported in QB mode; poll InKey$ or Timer in a loop"),
	entry("WB4106", Error, "'{name}' is used as an array and as a variable; QB mode needs different names"),
```
New:
```go
	entry("WB4101", Error, "'{feature}' reads or writes DOS memory or hardware ports, which WasBas does not have"),
	entry("WB4102", Error, "'{feature}' is not supported in QB mode; open text files FOR INPUT, OUTPUT or APPEND"),
	entry("WB4103", Error, "'{feature}' is not supported in QB mode"),
	entry("WB4104", Error, "Event trapping ('{feature}') is not supported in QB mode; poll InKey$ or Timer in a loop"),
	entry("WB4105", Error, "'{feature}' is not supported in QB mode; draw on the visible screen with plain coordinates"),
	entry("WB4106", Error, "'{name}' is used as an array and as a variable; QB mode needs different names"),
```

- [ ] **Step 5: Run the catalog tests and see them pass**

```bash
go test ./internal/wasbas/diag/ -count=1
```
Expected: `ok  aurago/internal/wasbas/diag`.

- [ ] **Step 6: Run the i18n test and see it fail**

```bash
go test ./ui -run '(?i)(TestWasBasTranslations)' -count=1
```
Expected: FAIL with `en.json wasbas.diag.WB4102 = "", want the catalog template …` and the same for WB4105.

- [ ] **Step 7: Add the keys to en.json**

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.diag.WB4101": "'{feature}' reads or writes DOS memory or hardware ports, which WasBas does not have",
  "wasbas.diag.WB4103": "'{feature}' is not supported in QB mode",
  "wasbas.diag.WB4104": "Event trapping ('{feature}') is not supported in QB mode; poll InKey$ or Timer in a loop",
  "wasbas.diag.WB4106": "'{name}' is used as an array and as a variable; QB mode needs different names",
```
New:
```json
  "wasbas.diag.WB4101": "'{feature}' reads or writes DOS memory or hardware ports, which WasBas does not have",
  "wasbas.diag.WB4102": "'{feature}' is not supported in QB mode; open text files FOR INPUT, OUTPUT or APPEND",
  "wasbas.diag.WB4103": "'{feature}' is not supported in QB mode",
  "wasbas.diag.WB4104": "Event trapping ('{feature}') is not supported in QB mode; poll InKey$ or Timer in a loop",
  "wasbas.diag.WB4105": "'{feature}' is not supported in QB mode; draw on the visible screen with plain coordinates",
  "wasbas.diag.WB4106": "'{name}' is used as an array and as a variable; QB mode needs different names",
```

- [ ] **Step 8: Add the German texts to de.json**

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.diag.WB4101": "'{feature}' liest oder schreibt DOS-Speicher oder Hardware-Ports, die es in WasBas nicht gibt",
  "wasbas.diag.WB4103": "'{feature}' wird im QB-Modus nicht unterstützt",
  "wasbas.diag.WB4104": "Ereignisbehandlung ('{feature}') wird im QB-Modus nicht unterstützt; frage InKey$ oder Timer in einer Schleife ab",
  "wasbas.diag.WB4106": "'{name}' wird als Array und als Variable verwendet; der QB-Modus braucht verschiedene Namen",
```
New:
```json
  "wasbas.diag.WB4101": "'{feature}' liest oder schreibt DOS-Speicher oder Hardware-Ports, die es in WasBas nicht gibt",
  "wasbas.diag.WB4102": "'{feature}' wird im QB-Modus nicht unterstützt; öffne Textdateien FOR INPUT, OUTPUT oder APPEND",
  "wasbas.diag.WB4103": "'{feature}' wird im QB-Modus nicht unterstützt",
  "wasbas.diag.WB4104": "Ereignisbehandlung ('{feature}') wird im QB-Modus nicht unterstützt; frage InKey$ oder Timer in einer Schleife ab",
  "wasbas.diag.WB4105": "'{feature}' wird im QB-Modus nicht unterstützt; zeichne auf dem sichtbaren Bildschirm mit einfachen Koordinaten",
  "wasbas.diag.WB4106": "'{name}' wird als Array und als Variable verwendet; der QB-Modus braucht verschiedene Namen",
```

- [ ] **Step 9: Generate the 14 locale copies of en.json**

```bash
for l in cs da el es fr hi it ja nl no pl pt sv zh; do cp ui/lang/wasbas/en.json "ui/lang/wasbas/$l.json"; done
```
Expected: no output.

- [ ] **Step 10: Run the i18n test and see it pass**

```bash
go test ./ui -run '(?i)(TestWasBasTranslations)' -count=1
```
Expected: `ok  aurago/ui`.

- [ ] **Step 11: Run the sema coverage test and see it fail**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestCoverage)' -count=1
```
Expected: FAIL with `catalog codes without a sema expectation: WB4102 WB4105`.

- [ ] **Step 12: Impact check for TestCoverage**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestCoverage" --direction upstream --repo .
```
Expected: no upstream callers; risk LOW or UNKNOWN. Two functions are called `TestCoverage` (sema and manual); this task edits the sema one. On UNKNOWN, confirm with `git grep -n "func TestCoverage" -- internal/wasbas` and go on. On HIGH or CRITICAL, stop and report.

- [ ] **Step 13: Add the pending set**

Edit: `internal/wasbas/sema/coverage_test.go`
Old:
```go
// TestCoverage requires every WB1-WB4 catalog code to appear in an expectation
// of some testdata/sema program (Part 0 section 8.2).
func TestCoverage(t *testing.T) {
```
New:
```go
// pending lists the P4c codes whose sema expectations arrive with later tasks
// (P4b Part 0 section 10.1): F2 removes WB4105, and J2 removes WB4102 and
// deletes the set.
var pending = map[diag.Code]bool{"WB4102": true, "WB4105": true}

// TestCoverage requires every WB1-WB4 catalog code to appear in an expectation
// of some testdata/sema program (Part 0 section 8.2), except the pending ones.
func TestCoverage(t *testing.T) {
```

Edit: `internal/wasbas/sema/coverage_test.go`
Old:
```go
		if needsExpect(e.Code) && !seen[e.Code] {
```
New:
```go
		if needsExpect(e.Code) && !seen[e.Code] && !pending[e.Code] {
```

- [ ] **Step 14: Run the sema coverage test and see it pass**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestCoverage|TestExpect)' -count=1
```
Expected: `ok  aurago/internal/wasbas/sema`.

- [ ] **Step 15: Switch the handbook to partial coverage**

Rule P4b-23 and §20.1: the handbook stays partial until L3.

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
  "coverage": "complete",
```
New:
```json
  "coverage": "partial",
```

- [ ] **Step 16: Generate the handbook HTML (P4b-23)**

```bash
node scripts/wasbas-manual/build.mjs --html-only
```
Expected: the build exits 0.

- [ ] **Step 17: Run the handbook tests and list the generated files**

```bash
go test ./internal/wasbas/manual -run '(?i)(TestFresh|TestCoverage)' -count=1
git status --porcelain --untracked-files=all -- ui/wasbas-manual
```
Expected:
- `ok  aurago/internal/wasbas/manual`. `TestCoverage` only logs the missing names `wb4102` and `wb4105`, because the coverage is partial. A stale PDF is only a warning.
- `git status` (read-only) lists the regenerated files under `ui/wasbas-manual/` (at least `build.json` and the diagnostics pages). The commit adds them through the path-scoped expansion.

- [ ] **Step 18: Check the graph changes and commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected: the changed symbols include `TestCatalogShape`, `TestCatalogTemplatesVerbatim` and `TestCoverage`. A partial or UNKNOWN result is expected for WasBas; note it in the report. If the result is `truncated`, re-run it.

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): P4c catalog codes WB4102 and WB4105, handbook coverage partial" -- internal/wasbas/diag/catalog.go internal/wasbas/diag/catalog_test.go internal/wasbas/sema/coverage_test.go documentation/wasbas-manual/manual.json ui/lang/wasbas/en.json ui/lang/wasbas/de.json ui/lang/wasbas/cs.json ui/lang/wasbas/da.json ui/lang/wasbas/el.json ui/lang/wasbas/es.json ui/lang/wasbas/fr.json ui/lang/wasbas/hi.json ui/lang/wasbas/it.json ui/lang/wasbas/ja.json ui/lang/wasbas/nl.json ui/lang/wasbas/no.json ui/lang/wasbas/pl.json ui/lang/wasbas/pt.json ui/lang/wasbas/sv.json ui/lang/wasbas/zh.json $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected: one commit on main with exactly these paths.

---

### Task F1: The `qb_present` row in Go and JS, the pixel hash, and the runner page

**Files:**
- Create: `internal/wasbas/host/qbpresent.go`, `internal/wasbas/host/qbpresent_test.go`, `ui/js/wasbas/runtime/qb-screen.js`
- Modify: `internal/wasbas/host/registry.go`, `internal/wasbas/host/media.go`, `internal/wasbas/host/host_test.go`, `internal/wasbas/host/js_sync_test.go`
- Modify: `internal/wasbas/interp/interp.go`, `internal/wasbas/interp/hostcall.go`, `internal/wasbas/interp/media.go`
- Modify: `internal/wasbas/codegen/debugmap.go`
- Modify: `scripts/wasbas/node-host.mjs`, `scripts/wasbas/test-runtime-unit.mjs`
- Modify: `internal/server/wasbas_runner.go`, `internal/server/wasbas_runner_test.go`
- Test: `go test ./internal/wasbas/host/`, `./internal/wasbas/interp/`, `./internal/wasbas/codegen/`, the server runner tests, `node scripts/wasbas/test-runtime-unit.mjs`, `npm run test:wasbas`, the ui guards

Minimal tests (P4b-1, §12 F1, CR-F2):
- one Go host test: a fixed 2×2 frame against a hand-written FNV-1a, plus the hide and the frame checks;
- the same frame in `test-runtime-unit.mjs` against a BigInt FNV-1a, plus the device hand-off;
- `js_sync_test` and the row count 80.

Interp gets no test here; F2's flush test covers `Result.PixelHash`.

Tests this task breaks, and how it fixes them:
- **`TestRegistryTable`:** the count goes from 79 to 80.
- **`TestP4Rows`:** it no longer pins the total and pins `IdxQbPresent` instead.
- **`TestJSSyncImports`:** a `wb_gfx` row now lives in a second file; the test is keyed by (module, file) pairs (CR-F3).
- **`TestJSSyncCoreP4`:** it counted every Phase 4 row; it now filters module `wb`.
- **`test-runtime-unit.mjs`:** the `RUNTIME_FILES` pin gains `qb-screen.js`.
- **The server runner page test:** the frozen markup gains the `qb-screen.js` script.
- **`test-runner-unit.mjs`:** it compares `Object.keys(R.modules)` with `RUNTIME_FILES`; both gain `qb-screen`, so it passes unchanged.

- [ ] **Step 1: Impact checks for every function this task edits**

```bash
for s in TestRegistryTable TestP4Rows TestJSSyncImports TestJSSyncCoreP4 mediaCall media result modules WasBasRunnerPage runModule; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: one report per symbol.
- **Tests.** The four test functions have no callers.
- **`mediaCall`** is called by `hostCall`. **`media`** is called by `mediaCall`.
- **`result`** (interp) is called by `Run` in `internal/wasbas/interp`. **`modules`** (codegen) is called by `EmitContext` and `TestModulesFollowJSFiles`.
- **`WasBasRunnerPage`** is called by the server's runner handler. **`runModule`** is called by `scripts/test-wasbas.mjs` and the unit tests.
- **Risk.** LOW, MEDIUM or UNKNOWN is fine.
- **Ambiguous names.** `media`, `result` and `modules` are common names. Judge only the entry in the file this task edits. If GitNexus resolves to another symbol, confirm the WasBas callers with `git grep -n "mediaCall\|\.media(\|it\.result(\|g\.modules()" -- internal/wasbas` and go on. Do the same on UNKNOWN.
- On HIGH or CRITICAL for the WasBas symbol itself, stop and report.

Adding struct fields (`Media.qb`, `Result.PixelHash`, `Result.QBFrame`) is additive; P4b ran no impact checks for that either.

- [ ] **Step 2: Write the failing Go host tests**

Edit: `internal/wasbas/host/host_test.go`
Old:
```go
	if len(Registry) != 79 {
		t.Fatalf("Registry has %d rows, want 79", len(Registry))
	}
```
New:
```go
	if len(Registry) != 80 {
		t.Fatalf("Registry has %d rows, want 80", len(Registry))
	}
```

Edit: `internal/wasbas/host/host_test.go`
Old:
```go
	if IdxErrTake != 77 || IdxRtExc != 78 || len(Registry) != 79 {
		t.Fatalf("IdxErrTake %d, IdxRtExc %d, %d rows; want 77, 78 and 79", IdxErrTake, IdxRtExc, len(Registry))
	}
```
New:
```go
	if IdxErrTake != 77 || IdxRtExc != 78 || IdxQbPresent != 79 {
		t.Fatalf("IdxErrTake %d, IdxRtExc %d, IdxQbPresent %d; want 77, 78 and 79", IdxErrTake, IdxRtExc, IdxQbPresent)
	}
```

Edit: `internal/wasbas/host/host_test.go`
Old:
```go
// nameSet turns a space-separated list into a set.
```
New:
```go
// TestQbPresentRow checks the QB screen row of P4c Part 0 section 8.2 (index
// 79): two Strings around w and h, no result and no flags.
func TestQbPresentRow(t *testing.T) {
	imp := Registry[IdxQbPresent]
	if imp.Module != "wb_gfx" || imp.Name != "qb_present" || len(imp.Params) != 4 || imp.Params[0] != VStr || imp.Params[1] != VI32 ||
		imp.Params[2] != VI32 || imp.Params[3] != VStr || len(imp.Results) != 0 || imp.Stmt || imp.ErrCode || imp.Suspends ||
		imp.NoReturn || imp.Fetch != "" || imp.JSFile != "qb-screen.js" || imp.Phase != 4 || imp.Doc == "" {
		t.Errorf("row 80 = %+v", imp)
	}
}

// nameSet turns a space-separated list into a set.
```

File: `internal/wasbas/host/qbpresent_test.go`
```go
package host

import (
	"fmt"
	"testing"
)

// fnvRef is FNV-1a 64 written out by hand (P4c Part 0 section 8.4), the
// oracle for QBPresent, which uses hash/fnv.
func fnvRef(b []byte) string {
	h := uint64(0xcbf29ce484222325)
	for _, c := range b {
		h ^= uint64(c)
		h *= 0x100000001b3
	}
	return fmt.Sprintf("%016x", h)
}

// TestQBPresent presents a fixed 2x2 frame and checks the hash, the kept
// bytes, the refused frames and the hide of SCREEN 0 (P4c Part 0 sections 8.3
// and 8.4).
func TestQBPresent(t *testing.T) {
	if got := fnvRef([]byte("a")); got != "af63dc4c8601ec8c" {
		t.Fatalf("fnvRef(a) = %s, want the FNV-1a 64 test vector af63dc4c8601ec8c", got)
	}
	md := NewMedia(0, nil, nil)
	if md.PixelHash() != "" {
		t.Fatal("PixelHash before the first present")
	}
	pix := []uint16{1, 15, 0x1ff, 4}
	pal := make([]uint16, qbPalUnits)
	stream := []byte{2, 0, 2, 0, 1, 15, 0xff, 4}
	for i := range pal {
		pal[i] = uint16(i % 251)
		stream = append(stream, byte(i%251))
	}
	if err := md.QBPresent(pix, 2, 2, pal); err != nil {
		t.Fatal(err)
	}
	want := fnvRef(stream)
	if got := md.PixelHash(); got != want {
		t.Errorf("PixelHash = %s, want %s", got, want)
	}
	if f := md.QBFrame(); f.W != 2 || f.H != 2 || string(f.Pix) != "\x01\x0f\xff\x04" || len(f.Pal) != qbPalUnits || f.Pal[767] != byte(767%251) {
		t.Errorf("QBFrame = %dx%d, pix %v, %d palette bytes", f.W, f.H, f.Pix, len(f.Pal))
	}
	for _, bad := range []struct {
		pix, pal int
		w, h     int32
	}{{3, qbPalUnits, 2, 2}, {4, qbPalUnits - 1, 2, 2}, {0, qbPalUnits, 2, 0}, {2049, qbPalUnits, 2049, 1}} {
		if err := md.QBPresent(make([]uint16, bad.pix), bad.w, bad.h, make([]uint16, bad.pal)); err == nil {
			t.Errorf("QBPresent(%d units, %dx%d, %d palette units) = nil, want an error", bad.pix, bad.w, bad.h, bad.pal)
		}
	}
	if md.PixelHash() != want {
		t.Error("a refused frame changed the hash")
	}
	if err := md.QBPresent(nil, 0, 0, nil); err != nil || md.PixelHash() != "" || md.QBFrame().W != 0 {
		t.Errorf("hide: err %v, hash %q, W %d", err, md.PixelHash(), md.QBFrame().W)
	}
}
```

Edit: `internal/wasbas/host/js_sync_test.go`
Old:
```go
// jsImportFiles names the runtime file of each P3 import module.
var jsImportFiles = []struct{ module, file string }{
	{"wb_gfx", "gfx2d.js"},
	{"wb_in", "input.js"},
	{"wb_snd", "audio.js"},
}
```
New:
```go
// jsImportFiles names the runtime files of the import modules as (module,
// file) pairs (P3 Part 0 section 4.5, P4c Part 0 section 8.5): a module may
// span several files, and every registry row outside module wb belongs to
// exactly one listed pair.
var jsImportFiles = []struct{ module, file string }{
	{"wb_gfx", "gfx2d.js"},
	{"wb_in", "input.js"},
	{"wb_snd", "audio.js"},
	{"wb_gfx", "qb-screen.js"},
}
```

Edit: `internal/wasbas/host/js_sync_test.go`
Old:
```go
func TestJSSyncImports(t *testing.T) {
	total := 0
	for _, m := range jsImportFiles {
		js := map[string]string{}
```
New:
```go
func TestJSSyncImports(t *testing.T) {
	total := 0
	listed := map[[2]string]bool{}
	for _, m := range jsImportFiles {
		listed[[2]string{m.module, m.file}] = true
		js := map[string]string{}
```

Edit: `internal/wasbas/host/js_sync_test.go`
Old:
```go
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
```
New:
```go
		rows := map[string]string{}
		for _, imp := range Registry {
			if imp.Module == m.module && imp.JSFile == m.file {
				rows[imp.Name] = jsSig(imp)
			}
		}
		if len(rows) == 0 {
			t.Errorf("the registry has no %s rows in %s", m.module, m.file)
		}
```

Edit: `internal/wasbas/host/js_sync_test.go`
Old:
```go
	t.Logf("%d P3 imports compared", total)
}
```
New:
```go
	for _, imp := range Registry {
		if imp.Module != "wb" && !listed[[2]string{imp.Module, imp.JSFile}] {
			t.Errorf("registry row %s.%s: module and JSFile %q are not a jsImportFiles pair", imp.Module, imp.Name, imp.JSFile)
		}
	}
	t.Logf("%d imports compared", total)
}
```

Edit: `internal/wasbas/host/js_sync_test.go`
Old:
```go
// TestJSSyncCoreP4 checks that core.js defines both Phase 4 rows (P4a Part 0
// section 9.2) with one JS parameter per wasm parameter (a String is ptr, len).
```
New:
```go
// TestJSSyncCoreP4 checks that core.js defines both Phase 4 rows of module wb
// (P4a Part 0 section 9.2) with one JS parameter per wasm parameter (a String
// is ptr, len). TestJSSyncImports checks the P4c rows of the other modules.
```

Edit: `internal/wasbas/host/js_sync_test.go`
Old:
```go
		if imp.Phase != 4 {
			continue
		}
```
New:
```go
		if imp.Phase != 4 || imp.Module != "wb" {
			continue
		}
```

Edit: `internal/wasbas/host/js_sync_test.go`
Old:
```go
		case imp.Module != "wb" || imp.JSFile != "core.js":
			t.Errorf("row %s.%s: JSFile %q, want module wb in core.js", imp.Module, imp.Name, imp.JSFile)
```
New:
```go
		case imp.JSFile != "core.js":
			t.Errorf("row %s.%s: JSFile %q, want core.js", imp.Module, imp.Name, imp.JSFile)
```

- [ ] **Step 3: Run the host tests and see them fail**

```bash
go test ./internal/wasbas/host/ -count=1
```
Expected: FAIL. The build fails with `undefined: IdxQbPresent`; `md.QBPresent`, `md.PixelHash`, `md.QBFrame` and `qbPalUnits` are undefined too.

- [ ] **Step 4: Add the registry row and its index**

Edit: `internal/wasbas/host/registry.go`
Old:
```go
	{Module: "wb", Name: "rt_exc", Params: []ValType{VI32, VI32, VStr}, NoReturn: true, JSFile: "core.js", Phase: 4, Doc: "Runtime error number at stmt with the message of an uncaught exception (error 1000); NoReturn"},
}
```
New:
```go
	{Module: "wb", Name: "rt_exc", Params: []ValType{VI32, VI32, VStr}, NoReturn: true, JSFile: "core.js", Phase: 4, Doc: "Runtime error number at stmt with the message of an uncaught exception (error 1000); NoReturn"},
	// P4c QB screen row (P4c Part 0 section 8.2), index 79.
	{Module: "wb_gfx", Name: "qb_present", Params: []ValType{VStr, VI32, VI32, VStr}, JSFile: "qb-screen.js", Phase: 4, Doc: "Shows the QB framebuffer: w*h palette indexes row by row and 768 palette units R, G, B; w = 0 hides the QB screen"},
}
```

Edit: `internal/wasbas/host/registry.go`
Old:
```go
const (
	IdxErrTake = 77
	IdxRtExc   = 78
)
```
New:
```go
const (
	IdxErrTake = 77
	IdxRtExc   = 78
)

// IdxQbPresent is the registry index of wb_gfx.qb_present (P4c Part 0 section 8.2).
const IdxQbPresent = 79
```

- [ ] **Step 5: Add the QB state to Media**

Edit: `internal/wasbas/host/media.go`
Old:
```go
	log cmdLog
}
```
New:
```go
	log cmdLog
	qb  qbState
}
```

- [ ] **Step 6: Write QBPresent and the hash**

File: `internal/wasbas/host/qbpresent.go`
```go
package host

import (
	"fmt"
	"hash/fnv"
)

// qbPalUnits is the palette length of a QB present: R, G, B for 256 entries
// (P4c Part 0 section 8.4).
const qbPalUnits = 768

// QBFrame is a QB screen frame as qb_present showed it (P4c Part 0 section
// 8.3): W x H palette indexes row by row in Pix and the 768 palette bytes R, G,
// B in Pal. W is 0 when no QB screen is shown.
type QBFrame struct {
	W, H int
	Pix  []byte
	Pal  []byte
}

// qbState is the QB screen part of Media: the last frame and its hash.
type qbState struct {
	frame QBFrame
	hash  string
}

// QBPresent is wb_gfx.qb_present (P4c Part 0 section 8.3). w == 0 hides the QB
// screen and forgets the frame and its hash. Otherwise 1 <= w, h <= 2048,
// len(pix) == w*h and len(pal) == 768 must hold, else it returns an error (a
// bug in qbscreen.bas) and keeps the old frame. It keeps the low byte of every
// unit and the FNV-1a 64 hash of section 8.4: w and h as 2 bytes
// little-endian each, then the pixel bytes, then the palette bytes.
func (md *Media) QBPresent(pix []uint16, w, h int32, pal []uint16) error {
	if w == 0 {
		md.qb = qbState{}
		return nil
	}
	if w < 1 || h < 1 || w > maxScreenSide || h > maxScreenSide || len(pix) != int(w)*int(h) || len(pal) != qbPalUnits {
		return fmt.Errorf("qb_present: bad frame %dx%d with %d pixels and %d palette units", w, h, len(pix), len(pal))
	}
	n := len(pix)
	stream := make([]byte, 4+n+qbPalUnits)
	stream[0], stream[1], stream[2], stream[3] = byte(w), byte(w>>8), byte(h), byte(h>>8)
	for i, u := range pix {
		stream[4+i] = byte(u)
	}
	for i, u := range pal {
		stream[4+n+i] = byte(u)
	}
	sum := fnv.New64a()
	sum.Write(stream)
	md.qb = qbState{
		frame: QBFrame{W: int(w), H: int(h), Pix: stream[4 : 4+n : 4+n], Pal: stream[4+n:]},
		hash:  fmt.Sprintf("%016x", sum.Sum64()),
	}
	return nil
}

// PixelHash returns the hash of the last present as 16 lowercase hex digits,
// or "" before the first present and after a hide.
func (md *Media) PixelHash() string { return md.qb.hash }

// QBFrame returns the last presented frame; W is 0 when no QB screen is shown.
// Its slices are never written again.
func (md *Media) QBFrame() QBFrame { return md.qb.frame }
```

- [ ] **Step 7: Run the host tests; only the JS sync test still fails**

```bash
go test ./internal/wasbas/host/ -count=1
```
Expected: FAIL only in `TestJSSyncImports`, with `read ui/js/wasbas/runtime/qb-screen.js: …` (the file does not exist yet). `TestQBPresent`, `TestQbPresentRow`, `TestRegistryTable`, `TestP4Rows` and `TestJSSyncCoreP4` pass.

- [ ] **Step 8: Write the failing JS unit check**

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
check('loadRuntime loads the runtime files once; each registers its module in load order', () => {
  assert.deepEqual(RUNTIME_FILES, ['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js']);
```
New:
```js
check('qb_present hashes the QB frame with FNV-1a 64, hands the device RGBA and hides again (P4c Part 0 §8.3, §8.4)', () => {
  const fnvRef = (bytes) => {
    let h = 0xcbf29ce484222325n;
    for (const b of bytes) h = ((h ^ BigInt(b)) * 0x100000001b3n) & 0xffffffffffffffffn;
    return h.toString(16).padStart(16, '0');
  };
  assert.equal(fnvRef([97]), 'af63dc4c8601ec8c');
  const shown = [];
  const host = newHost({ qbDevice: { present: (w, h, rgba) => shown.push([w, h, rgba ? Array.from(rgba.subarray(0, 8)) : null]) } });
  const pal = Array.from({ length: 768 }, (_, i) => i % 251);
  new Uint16Array(host.memory.buffer, 16, 4).set([1, 15, 0x1ff, 4]);
  new Uint16Array(host.memory.buffer, 64, 768).set(pal);
  assert.equal(host.qbScreen.hash, '');
  host.imports.wb_gfx.qb_present(16, 4, 2, 2, 64, 768);
  assert.equal(host.qbScreen.hash, fnvRef([2, 0, 2, 0, 1, 15, 0xff, 4, ...pal]));
  assert.deepEqual([host.qbScreen.w, host.qbScreen.h, host.qbScreen.presents], [2, 2, 1]);
  assert.deepEqual(shown, [[2, 2, [3, 4, 5, 255, 45, 46, 47, 255]]]);
  assert.throws(() => host.imports.wb_gfx.qb_present(16, 3, 2, 2, 64, 768), /qb_present/);
  host.imports.wb_gfx.qb_present(16, 0, 0, 0, 64, 0);
  assert.deepEqual([host.qbScreen.w, host.qbScreen.hash], [0, '']);
  assert.deepEqual(shown[shown.length - 1], [0, 0, null]);
});

check('loadRuntime loads the runtime files once; each registers its module in load order', () => {
  assert.deepEqual(RUNTIME_FILES, ['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js', 'qb-screen.js']);
```

- [ ] **Step 9: Run the JS unit tests and see them fail**

```bash
node scripts/wasbas/test-runtime-unit.mjs
```
Expected: exit 1 with `FAIL qb_path …` lines: the qb_present check fails (`host.qbScreen` is undefined), and so does the `loadRuntime` check (the `RUNTIME_FILES` pin).

- [ ] **Step 10: Write qb-screen.js**

File: `ui/js/wasbas/runtime/qb-screen.js`
```js
// WasBas QB screen (P4c Part 0 sections 8.2-8.5, P4b-25). Classic script loaded after audio.js: the import
// wb_gfx.qb_present of the QB framebuffer and its pixel hash. The prelude module qbscreen.bas keeps the
// framebuffer as palette indexes and calls qb_present(pix, w, h, pal) from __QbFlush; this file only checks the
// frame, hashes it and shows it. DOM-free at load time, so Node loads it through vm. host.qbScreen holds
// {w, h, hash, presents}. With options.qbDevice (the runner, Part G) every present also hands the device an RGBA
// copy: device.present(w, h, rgba) with rgba a Uint8ClampedArray of w*h*4 bytes, and device.present(0, 0, null)
// when the program returns to SCREEN 0.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const SIDE_MAX = 2048;
  const PAL_UNITS = 768;

  function hex4(v) {
    return (v + 0x10000).toString(16).slice(1);
  }

  // frameBytes is the hashed byte stream of section 8.4: w and h as 2 bytes little-endian each, the low byte of
  // every pixel unit row by row, then the low byte of the 768 palette units.
  function frameBytes(pix, w, h, pal) {
    const n = w * h;
    const out = new Uint8Array(4 + n + PAL_UNITS);
    out[0] = w & 0xff;
    out[1] = w >>> 8;
    out[2] = h & 0xff;
    out[3] = h >>> 8;
    for (let i = 0; i < n; i++) out[4 + i] = pix.charCodeAt(i) & 0xff;
    for (let i = 0; i < PAL_UNITS; i++) out[4 + n + i] = pal.charCodeAt(i) & 0xff;
    return out;
  }

  // fnv1a64Hex is FNV-1a 64 (offset basis 0xcbf29ce484222325, prime 0x100000001b3) as 16 lowercase hex digits.
  // The state is four 16-bit limbs h0 (low) to h3, so every product stays exact in a double: times the prime is
  // h * 435 plus h shifted left by 40 bits, which adds h0 * 256 to limb 2 and h1 * 256 to limb 3.
  function fnv1a64Hex(bytes) {
    let h0 = 0x2325;
    let h1 = 0x8422;
    let h2 = 0x9ce4;
    let h3 = 0xcbf2;
    for (let i = 0; i < bytes.length; i++) {
      h0 ^= bytes[i];
      const t0 = h0 * 435;
      const t1 = h1 * 435 + (t0 >>> 16);
      const t2 = h2 * 435 + h0 * 256 + (t1 >>> 16);
      const t3 = h3 * 435 + h1 * 256 + (t2 >>> 16);
      h0 = t0 & 0xffff;
      h1 = t1 & 0xffff;
      h2 = t2 & 0xffff;
      h3 = t3 & 0xffff;
    }
    return hex4(h3) + hex4(h2) + hex4(h1) + hex4(h0);
  }

  // frameRGBA turns the stream of frameBytes into opaque RGBA pixels for a device.
  function frameRGBA(bytes, w, h) {
    const n = w * h;
    const rgba = new Uint8ClampedArray(n * 4);
    const palAt = 4 + n;
    for (let i = 0; i < n; i++) {
      const p = palAt + bytes[4 + i] * 3;
      rgba[i * 4] = bytes[p];
      rgba[i * 4 + 1] = bytes[p + 1];
      rgba[i * 4 + 2] = bytes[p + 2];
      rgba[i * 4 + 3] = 255;
    }
    return rgba;
  }

  function installQbScreen(host, options) {
    const opts = options || {};
    const dev = opts.qbDevice || null;
    const state = { w: 0, h: 0, hash: '', presents: 0 };
    host.qbScreen = state;
    const def = function (name, sig, fn) {
      R.defineImport(host, 'wb_gfx', name, sig, fn);
    };
    // qb_present(pix, w, h, pal): w = 0 hides the QB screen and forgets the hash. Otherwise 1 <= w, h <= 2048,
    // pix holds w*h units and pal 768 units, else the run traps (a qbscreen.bas bug).
    def('qb_present', 'siis', function (pix, w, h, pal) {
      state.presents++;
      if (w === 0) {
        state.w = 0;
        state.h = 0;
        state.hash = '';
        if (dev) dev.present(0, 0, null);
        return;
      }
      if (w < 1 || h < 1 || w > SIDE_MAX || h > SIDE_MAX || pix.length !== w * h || pal.length !== PAL_UNITS) {
        throw new Error('wasbas: qb_present: bad frame ' + w + 'x' + h + ' with ' + pix.length + ' pixels and ' + pal.length + ' palette units');
      }
      const bytes = frameBytes(pix, w, h, pal);
      state.w = w;
      state.h = h;
      state.hash = fnv1a64Hex(bytes);
      if (dev) dev.present(w, h, frameRGBA(bytes, w, h));
    });
  }

  R.modules['qb-screen'] = installQbScreen;
})();
```

- [ ] **Step 11: Load qb-screen.js in the Node host, flush at the end and return pix**

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
export const RUNTIME_FILES = ['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js'];
```
New:
```js
export const RUNTIME_FILES = ['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js', 'qb-screen.js'];
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
// A Flip past maxFrames stops the run with frame_limit.
export async function runModule(input, opts = {}) {
```
New:
```js
// A Flip past maxFrames stops the run with frame_limit.
// P4c (P4c Part 0 section 8.5): finish() first calls the module's wb_qb_flush export when there is one and the
// run did not trap (a throw there makes it a trap); the result has pix, the hash of the last QB present, or ''
// when no QB screen is shown.
export async function runModule(input, opts = {}) {
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
  const out = { stop: 'done', exitCode: 0, stdout: '', screen: '', error: null, yields: 0, slices: 0, frames: 0, commands: { counts: {}, last: [] }, assetsMissing: [] };
  const finish = () => {
    if (host.console) {
```
New:
```js
  const out = { stop: 'done', exitCode: 0, stdout: '', screen: '', error: null, yields: 0, slices: 0, frames: 0, commands: { counts: {}, last: [] }, assetsMissing: [], pix: '' };
  let flush = null;
  const finish = () => {
    if (flush && out.stop !== 'trap') {
      try {
        flush();
      } catch (err) {
        out.stop = 'trap';
        out.detail = 'wb_qb_flush: ' + (err && err.message ? err.message : String(err));
      }
    }
    if (host.console) {
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
    out.assetsMissing = host.assetsMissing.slice();
    return out;
  };
```
New:
```js
    out.assetsMissing = host.assetsMissing.slice();
    out.pix = host.qbScreen ? host.qbScreen.hash : '';
    return out;
  };
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
  const ex = instance.exports;
  host.bind(ex);
```
New:
```js
  const ex = instance.exports;
  host.bind(ex);
  if (typeof ex.wb_qb_flush === 'function') flush = ex.wb_qb_flush;
```

- [ ] **Step 12: Run the JS unit tests and the host tests and see them pass**

```bash
node scripts/wasbas/test-runtime-unit.mjs
```
Expected: `wasbas runtime unit: <n> checks OK`, exit 0.

```bash
go test ./internal/wasbas/host/ -count=1
```
Expected: `ok  aurago/internal/wasbas/host` (`TestJSSyncImports` now finds `def('qb_present', 'siis', …` in `qb-screen.js`).

- [ ] **Step 13: Dispatch qb_present in the interpreter and fill the Result**

Edit: `internal/wasbas/interp/interp.go`
Old:
```go
// Result describes a finished run.
type Result struct {
```
New:
```go
// Result describes a finished run. PixelHash is the hash of the last QB
// present ("" when no QB screen is shown) and QBFrame that frame (P4c Part 0
// section 8.3).
type Result struct {
```

Edit: `internal/wasbas/interp/interp.go`
Old:
```go
	Log           host.CommandLog
	AssetsMissing []string
}
```
New:
```go
	Log           host.CommandLog
	AssetsMissing []string
	PixelHash     string
	QBFrame       host.QBFrame
}
```

Edit: `internal/wasbas/interp/hostcall.go`
Old:
```go
AssetsMissing: mc.Media.AssetsMissing()}
	if sig != nil {
```
New:
```go
AssetsMissing: mc.Media.AssetsMissing()}
	res.PixelHash, res.QBFrame = mc.Media.PixelHash(), mc.Media.QBFrame()
	if sig != nil {
```

Edit: `internal/wasbas/interp/media.go`
Old:
```go
	if h.Registry < host.IdxGfxScreen || h.Registry > host.IdxSndBeep {
		return nil, false
	}
```
New:
```go
	if (h.Registry < host.IdxGfxScreen || h.Registry > host.IdxSndBeep) && h.Registry != host.IdxQbPresent {
		return nil, false
	}
```

Edit: `internal/wasbas/interp/media.go`
Old:
```go
	case host.IdxSndBeep:
		md.Beep()
	}
	return nil
}
```
New:
```go
	case host.IdxSndBeep:
		md.Beep()
	case host.IdxQbPresent:
		// A refused frame is a bug in qbscreen.bas (P4c Part 0 section 8.3).
		if err := md.QBPresent(args[0].(*strObj).u, argI32(args, 1), argI32(args, 2), args[3].(*strObj).u); err != nil {
			it.halt(StopInternal, err.Error())
		}
	}
	return nil
}
```

- [ ] **Step 14: List qb-screen among the debug map modules**

Edit: `internal/wasbas/codegen/debugmap.go`
Old:
```go
// modules lists the JS host modules in a fixed order (P3 Part 0 section 4.4):
// "core" always, then "console", "gfx2d", "input" and "audio" for the JSFiles
// of the emitted imports.
```
New:
```go
// modules lists the JS host modules in a fixed order (P3 Part 0 section 4.4):
// "core" always, then "console", "gfx2d", "input", "audio" and "qb-screen"
// (P4c) for the JSFiles of the emitted imports.
```

Edit: `internal/wasbas/codegen/debugmap.go`
Old:
```go
	for _, m := range []string{"console", "gfx2d", "input", "audio"} {
```
New:
```go
	for _, m := range []string{"console", "gfx2d", "input", "audio", "qb-screen"} {
```

- [ ] **Step 15: Run the interp and codegen packages**

```bash
go test ./internal/wasbas/interp/ ./internal/wasbas/codegen/ -count=1
```
Expected: `ok  aurago/internal/wasbas/interp` and `ok  aurago/internal/wasbas/codegen`. Nothing presents yet, so every `PixelHash` is "".

- [ ] **Step 16: Write the failing runner page test**

Edit: `internal/server/wasbas_runner_test.go`
Old:
```go
audio.js"></script><script src="ORIGIN/js/wasbas/runtime/screen-view.js"></script>
```
New:
```go
audio.js"></script><script src="ORIGIN/js/wasbas/runtime/qb-screen.js"></script><script src="ORIGIN/js/wasbas/runtime/screen-view.js"></script>
```

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```
Expected: FAIL in the runner page test: the served page lacks the `qb-screen.js` script.

- [ ] **Step 17: Load qb-screen.js on the runner page**

Edit: `internal/server/wasbas_runner.go`
Old:
```go
// inline script or style; its eight assets are named in the CSP, which allows 'wasm-unsafe-eval'
```
New:
```go
// inline script or style; its nine assets are named in the CSP, which allows 'wasm-unsafe-eval'
```

Edit: `internal/server/wasbas_runner.go`
Old:
```go
		`<script src="` + o + `/js/wasbas/runtime/audio.js"></script>` +
```
New:
```go
		`<script src="` + o + `/js/wasbas/runtime/audio.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/qb-screen.js"></script>` +
```

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```
Expected: `ok  aurago/internal/server`.

- [ ] **Step 18: Formatting, the Node suite and the ui guards**

```bash
gofmt -l internal/wasbas/host internal/wasbas/interp internal/wasbas/codegen/debugmap.go internal/server/wasbas_runner.go internal/server/wasbas_runner_test.go
```
Expected: no output.

```bash
npm run test:wasbas
```
Expected: exit 0. The runtime, runner and editor unit tests pass, and every conformance case runs in every profile with the same case and run counts as before this task. No program presents yet, so every `pix` is "".

```bash
go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1
```
Expected: `ok  aurago/ui` (`qb-screen.js` loads nothing external).

- [ ] **Step 19: Check the graph changes and commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected:
- the changed symbols include `mediaCall`, `media`, `result`, `modules`, `WasBasRunnerPage`, `runModule` and the four host test functions;
- the new symbols include `QBPresent`, `PixelHash`, `QBFrame`, `installQbScreen` and `fnv1a64Hex`.

A partial or UNKNOWN result is expected for WasBas; note it in the report. If the result is `truncated`, re-run it.

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): qb_present host row with the FNV-1a pixel hash in Go and JS, flush hook in the Node host, runner page loads qb-screen.js" -- internal/wasbas/host/registry.go internal/wasbas/host/media.go internal/wasbas/host/qbpresent.go internal/wasbas/host/qbpresent_test.go internal/wasbas/host/host_test.go internal/wasbas/host/js_sync_test.go internal/wasbas/interp/interp.go internal/wasbas/interp/hostcall.go internal/wasbas/interp/media.go internal/wasbas/codegen/debugmap.go ui/js/wasbas/runtime/qb-screen.js scripts/wasbas/node-host.mjs scripts/wasbas/test-runtime-unit.mjs internal/server/wasbas_runner.go internal/server/wasbas_runner_test.go
```
Expected: one commit on main with exactly these 15 paths.

---

### Erratum to chunk 1

In Task F1 Step 9, the Expected line should read: exit 1 with `FAIL qb_present hashes …` lines (not `FAIL qb_path …`). It fails because `host.qbScreen` is undefined, and the `loadRuntime` check fails on the `RUNTIME_FILES` pin. Nothing else in F1 changes.

### CR-F17 (adds to the contract; no line of §F.1–F.10 changes)

Parts J, H and G can keep every anchor they took from chunk 1. This CR only lists what F2 does beyond what the contract names.

1. **Extra files.**
   - F2 also creates `internal/wasbas/interp/qbflush.go` and `internal/wasbas/testdata/l2/qb_flush.bas`.
   - F2 also modifies `internal/wasbas/codegen/debugmap_test.go`. `checkOutput` expects 9 exports when `m.QBFlush != nil`, with `wb_qb_flush` last.
2. **Flush hook.** `interp.Run` is not edited. The flush hooks in through `result()` in `interp/hostcall.go`:
   - `result()` gets a doc comment and the new first line `	sig = it.qbFlush(sig, mc)`.
   - The signature line `func (it *interp) result(sig *stopSignal, mc *host.Machine) Result {` and F1's `res.PixelHash, res.QBFrame = …` line stay as they are.
   - The behaviour is exactly §F.5.
3. **`lowerer.hasPrelude(name string) bool`** is defined by F2 in `lower/qb_intrinsics.go`. F3 uses it in `qb_redirect.go`.
4. **Insert anchors.**
   - Sema `intrinsic()`: the `__pix*` case goes before the unchanged two lines `	default:` / `		ok = c.coerce(args[0], t, types.TInteger, ctxConvert)`.
   - `lower/qb_stmts.go`: the `case *ast.QBCallStmt:` goes before the unchanged `	case *ast.GoSubStmt:` / `		fs.gosubStmt(s)`.
5. **Doc comments F2 leaves unchanged**, so parallel Old blocks still match:
   - `lower/qb_stmts.go` `qbStmt`;
   - the qbwords const block comment and the `Statements()` doc;
   - builtins `qbBuiltins`;
   - sema `intrinsic`;
   - lower `preludeIntrinsic` and `intrinsicName`;
   - `prelude.Module` (the new fields carry their own line comments);
   - `prelude.Modules()`, which still lists four modules (a later part may refresh it);
   - the coverage_test `pending` comment. Only the `var pending` line changes.
6. **The exact qbwords `init()` tail after F2**, from the `add(statements, printer, …)` lines on:

```go
	add(statements, printer, "LPRINT", "LPRINT USING", "WIDTH LPRINT")
	add(names, printer, "LPOS")

	// The graphics forms of P4c that WasBas does not support (WB4105).
	add(statements, screen, "VIEW", "WINDOW", "PCOPY", "PALETTE USING")
	statements["get("] = Word{screen, "GET (graphics)"}
	statements["put("] = Word{screen, "PUT (graphics)"}
	add(names, screen, "PMAP")

	add(statements, later, "OPEN", "CLOSE", "KILL", "GET", "PUT", "FIELD", "LSET", "RSET", "SEEK", "LOCK", "UNLOCK")
	add(statements, later, "SOUND", "PLAY")
	// "WRITE#1" lexes as the name WRITE with the suffix '#'; so do the other file words.
	for _, w := range []string{"CLOSE", "GET", "PUT", "FIELD", "SEEK", "LOCK", "UNLOCK", "WRITE"} {
		statements[strings.ToLower(w)+"#"] = Word{later, w + " #"}
	}
	add(names, later, "EOF", "LOF", "FREEFILE", "LOC", "MKI$", "MKL$", "MKS$", "MKD$",
		"CVI", "CVL", "CVS", "CVD")
}
```

7. **Confirmed lowering call (§F.3 "F2 confirms").** `fs.qbCallStmt` reads `fs.l.info.Calls[s]` and calls `fs.userCall(c)`. That goes through `preludeTarget`, then `fs.target(c)`, with `c.Builtin == nil`.

---

### Task F2: QB graphics statements, POINT, the qbscreen stub, `__Pix` intrinsics and the `wb_qb_flush` export

Batch 9. This task depends on F0 (codes WB4105 and WB4102, the pending set, partial coverage) and on F1 (host row 79 `wb_gfx.qb_present`, `Result.PixelHash` and `Result.QBFrame`).

**Files:**
- Create:
  - `internal/wasbas/parser/qb_gfx.go`
  - `internal/wasbas/sema/qb_gfx.go`
  - `internal/wasbas/lower/qb_intrinsics.go`
  - `internal/wasbas/prelude/qbscreen.bas`
  - `internal/wasbas/interp/qbflush.go`
  - `internal/wasbas/testdata/parse/qb_gfx.bas`
  - `internal/wasbas/testdata/parse/qb_gfx.ast` (generated)
  - `internal/wasbas/testdata/sema/qb_gfx.bas`
  - `internal/wasbas/testdata/l2/qb_flush.bas`
- Modify:
  - `internal/wasbas/parser/parser.go`, `internal/wasbas/parser/qb_stmt.go`
  - `internal/wasbas/qbwords/qbwords.go`
  - `internal/wasbas/prelude/prelude.go`
  - `internal/wasbas/builtins/qb.go`
  - `internal/wasbas/sema/prelude.go`
  - `internal/wasbas/ir/module.go`
  - `internal/wasbas/lower/lower.go`, `internal/wasbas/lower/qb_stmts.go`, `internal/wasbas/lower/intrinsics.go`
  - `internal/wasbas/resume/callgraph.go`, `internal/wasbas/resume/resume.go`
  - `internal/wasbas/codegen/codegen.go`
  - `internal/wasbas/interp/hostcall.go`
  - `ui/wasbas-manual/*` (generated)
- Test:
  - `internal/wasbas/interp/qbflush_test.go` (create)
  - `internal/wasbas/builtins/builtins_test.go`, `internal/wasbas/prelude/prelude_test.go`, `internal/wasbas/sema/coverage_test.go`, `internal/wasbas/codegen/debugmap_test.go` (modify)

**Minimal tests (P4b-1 §12).**
- One parse golden checks the node shapes and flags.
- One sema expect file covers every WB4105 form.
- One l2 program checks the export at three profiles.
- One interp test function covers the flush at L1 and L2-chaos (two programs, each through `mediaRuns`).
- No JS test: F1 wired the JS flush, and F4 compares Go with JS.
- The real drawing algorithms arrive in F3, so this task tests only PSET and POINT.

**Tests this task breaks, and how it fixes them:**
- builtins `TestTableOrder`: `Point` joins the table. Step 4 changes `p4bOrder`.
- builtins `TestRegistryInvariants`: the target `qbscreen.__QbPoint` is not `qb.__Qb…`. Step 4 widens the rule to `qb*.__Qb*`.
- prelude `TestModulesCompile`: the new module needs a `uses` program. Step 4 adds it.
- sema `TestCoverage`: WB4105 now has an expectation, so Step 4 removes it from `pending`.
- sema `TestExpect`: the new `qb_gfx.bas` (Step 2).
- parser `TestParseGoldens`: the new golden (Step 2, generated in Step 14).
- codegen `TestEndToEndPrograms`: `qb_flush.bas` has 9 exports. Step 4 changes `checkOutput`.
- manual `TestFresh`: `Point` changes the reference data that the handbook hashes. Step 15 regenerates it.

- [ ] **Step 1: Run impact analysis on the symbols this task edits**

```bash
for s in ParseFile lineGraphics Statements init Modules qbBuiltins TestTableOrder TestRegistryInvariants preludeModules intrinsic TestCoverage TestModulesCompile ProgramContext preludeIntrinsic qbStmt pruneUnreachable LowerContext build exports checkOutput result; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: one report per symbol.
- `ParseFile` is expected to come back HIGH: P4b §19 recorded the same, because every front end calls it. `preludeModules`, `ProgramContext`, `LowerContext` and `build` may come back HIGH for the same reason.
- On any HIGH or CRITICAL, including these known ones, stop and report the risk and the caller count. Wait for the coordinator's go.
- `init`, `result`, `build`, `exports`, `qbStmt`, `Modules`, `intrinsic` and `Statements` are ambiguous names. Judge only the entry in the file this task edits. If GitNexus resolves to another symbol, or on UNKNOWN, confirm the WasBas definitions with `git grep -n "func (it \*interp) result\|func (g \*gen) build\|func (g \*gen) exports\|func (fs \*fnState) qbStmt\|func Modules\|func (c \*checker) intrinsic(\|func Statements\|^func init" -- internal/wasbas/interp internal/wasbas/codegen internal/wasbas/lower internal/wasbas/prelude internal/wasbas/sema internal/wasbas/qbwords` and go on.
- The new struct fields (`parser.qbNeeds`, `prelude.Module.AnyQB` and `.Need`, `ir.Module.QBFlush`) are additive and need no impact check.

- [ ] **Step 2: Write the three test programs**

File: `internal/wasbas/testdata/parse/qb_gfx.bas`
```basic
'$DIALECT: QB
' qb_gfx: the QB graphics statements of P4c F2 become QBCallStmt nodes; the forms WasBas lacks are WB4105.
SCREEN 13
PSET (10, 20), 4
PSET STEP(1, -1)
PRESET (3, 4)
LINE (0, 0)-(319, 199), 15
LINE -(5, 6)
LINE STEP(1, 1)-STEP(2, 2), , BF
LINE (0, 0)-(9, 9), 2, B, &HF0F0
CIRCLE (160, 100), 50
CIRCLE STEP(0, 0), 20, 3, , 3.14, 0.5
PAINT (5, 5), 2, 15
PAINT STEP(1, 1)
DRAW "U10 R10"
PALETTE 1, 63
PALETTE
c = POINT(1, 2)
SCREEN 13, 0
PAINT (5, 5), 1, 2, "x"
PALETTE USING pal
VIEW (10, 10)-(100, 100)
VIEW PRINT 1 TO 20
GET (0, 0)-(9, 9), buf
LINE (0, 0)-(9, 9), 2, X
```

File: `internal/wasbas/testdata/sema/qb_gfx.bas`
```basic
'$DIALECT: QB
' qb_gfx: the QB graphics forms that WasBas does not support give WB4105 (P4c F2).
SCREEN 13, 0, 1 ' expect: WB4105 @3:1
VIEW (10, 10)-(100, 100) ' expect: WB4105 @4:1
WINDOW (0, 0)-(1, 1) ' expect: WB4105 @5:1
PCOPY 1, 0 ' expect: WB4105 @6:1
GET (0, 0)-(9, 9), buf ' expect: WB4105 @7:1
PUT (0, 0), buf ' expect: WB4105 @8:1
PAINT (5, 5), 1, 2, "x" ' expect: WB4105 @9:1
PALETTE USING pal ' expect: WB4105 @10:1
PAINT (5, 5), "tile" ' expect: WB4105 @11:15
n = POINT(0) ' expect: WB4105 @12:5
n = PMAP(1, 0) ' expect: WB4105 @13:5
SCREEN 13
PSET (1, 2), 3
n = POINT(1, 2)
```

File: `internal/wasbas/testdata/l2/qb_flush.bas`
```basic
'$DIALECT: QB
' qb_flush: a QB graphics program keeps qbscreen.__QbFlush and exports it as wb_qb_flush at every profile (P4c F2).
SCREEN 13
FOR i = 0 TO 9
    PSET (i, i), 4
NEXT
```

- [ ] **Step 3: Write the interp flush test**

File: `internal/wasbas/interp/qbflush_test.go`
```go
package interp

import "testing"

// TestQBFlush checks the QB flush (P4c Part 0 section 8.3, F.5) at L1 and at
// L2 with chaos. The last frame reaches the host once after the run, SCREEN 0
// hides the screen in between, and a run that stops with a runtime error
// still shows what it drew. The program prints in SCREEN 0 only, so F3's text
// in graphics modes does not change it.
func TestQBFlush(t *testing.T) {
	src := joinLines("'$DIALECT: QB", "PRINT 6", "SCREEN 13", "PSET (2, 1), 4", "SCREEN 0", "SCREEN 13", "PSET (3, 1), 9")
	for i, r := range mediaRuns(t, src, Options{}) {
		if r.Stop != StopDone || r.Stdout != " 6 \n" || r.Commands["wb_gfx.qb_present"] != 2 || len(r.PixelHash) != 16 {
			t.Errorf("run %d: stop %s stdout %q presents %d hash %q internal %q", i, r.Stop, r.Stdout, r.Commands["wb_gfx.qb_present"], r.PixelHash, r.Internal)
			continue
		}
		f := r.QBFrame
		if f.W != 320 || f.H != 200 || len(f.Pix) != 64000 || len(f.Pal) != 768 {
			t.Errorf("run %d: frame %dx%d with %d pixels and %d palette bytes", i, f.W, f.H, len(f.Pix), len(f.Pal))
			continue
		}
		if f.Pix[323] != 9 || f.Pix[322] != 0 || string(f.Pal[27:30]) != "\x55\x55\xff" {
			t.Errorf("run %d: pixels %d %d, colour 9 = % x", i, f.Pix[322], f.Pix[323], f.Pal[27:30])
		}
	}
	stopped := joinLines("'$DIALECT: QB", "SCREEN 13", "PSET (0, 0), 1", "ERROR 5")
	for i, r := range mediaRuns(t, stopped, Options{}) {
		if r.Stop != StopError || r.Error == nil || r.Error.Number != 5 || r.PixelHash == "" || len(r.QBFrame.Pix) == 0 || r.QBFrame.Pix[0] != 1 {
			t.Errorf("run %d: stop %s error %+v hash %q internal %q", i, r.Stop, r.Error, r.PixelHash, r.Internal)
		}
	}
}
```

- [ ] **Step 4: Update the four pinned tests**

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
const p4bOrder = "CByte CSByte CShort CUShort Erl"
```
New:
```go
const p4bOrder = "CByte CSByte CShort CUShort Point Erl"
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
			case BindPrelude:
				if !strings.HasPrefix(o.Target, "qb.__Qb") {
					t.Errorf("%s: prelude target %q is not a qb.__Qb procedure", b.Name, o.Target)
				}
```
New:
```go
			case BindPrelude:
				module, proc, _ := strings.Cut(o.Target, ".")
				if !strings.HasPrefix(module, "qb") || !strings.HasPrefix(proc, "__Qb") {
					t.Errorf("%s: prelude target %q is not a qb*.__Qb procedure", b.Name, o.Target)
				}
```

Edit: `internal/wasbas/prelude/prelude_test.go`
Old:
```go
		"PRINT STRING$(2, 219); STRING$(2, \"ab\"); INPUT$(1); CHR$(200); ASC(\"x\"); RND; RND(0)\n",
```
New:
```go
		"PRINT STRING$(2, 219); STRING$(2, \"ab\"); INPUT$(1); CHR$(200); ASC(\"x\"); RND; RND(0)\n",
	"qbscreen": "'$DIALECT: QB\n" +
		"SCREEN 13\n" +
		"PSET (1, 2), 3\n" +
		"PRINT POINT(1, 2)\n",
```

Edit: `internal/wasbas/sema/coverage_test.go`
Old:
```go
var pending = map[diag.Code]bool{"WB4102": true, "WB4105": true}
```
New:
```go
var pending = map[diag.Code]bool{"WB4102": true}
```

Edit: `internal/wasbas/codegen/debugmap_test.go`
Old:
```go
	if !hasErr || len(out.Modules) == 0 || out.Modules[0] != "core" || len(out.Exports) != 8 {
		t.Errorf("%s %s: imports %v modules %v exports %v", name, p, out.Imports, out.Modules, out.Exports)
	}
```
New:
```go
	exports := 8
	if m.QBFlush != nil {
		exports = 9 // wb_qb_flush (P4c F.5)
	}
	if !hasErr || len(out.Modules) == 0 || out.Modules[0] != "core" || len(out.Exports) != exports || (m.QBFlush != nil && out.Exports[8] != "wb_qb_flush") {
		t.Errorf("%s %s: imports %v modules %v exports %v", name, p, out.Imports, out.Modules, out.Exports)
	}
	if name == "qb_flush" && m.QBFlush == nil {
		t.Errorf("%s %s: the module has no QB flush", name, p)
	}
```

- [ ] **Step 5: Run the tests and see them fail**

```bash
go test ./internal/wasbas/parser/ ./internal/wasbas/builtins/ ./internal/wasbas/sema/ ./internal/wasbas/codegen/ ./internal/wasbas/interp/ -run '(?i)(TestParseGoldens|TestTableOrder|TestExpect|TestEndToEndPrograms|TestQBFlush)' -count=1
```
Expected: FAIL in all five packages.
- parser: `TestParseGoldens/qb_gfx` cannot read `qb_gfx.ast`.
- builtins: `TestTableOrder` prints `All =` without `Point`. The `ir.Module.QBFlush` field does not exist yet, so the codegen package fails to build first with `m.QBFlush undefined`.
- sema: `TestExpect` reports WB4001 where qb_gfx.bas expects WB4105.
- interp: `TestQBFlush` stops with `sema errors`.

- [ ] **Step 6: Parse the graphics statements**

Edit: `internal/wasbas/parser/parser.go`
Old:
```go
	optionBase int    // the first OPTION BASE value plus one; 0 before it (A4)
}
```
New:
```go
	optionBase int    // the first OPTION BASE value plus one; 0 before it (A4)
	qbNeeds    uint32 // the QBNeed bits the QB statements of this file set (P4c)
}
```

Edit: `internal/wasbas/parser/parser.go`
Old:
```go
	file.Body = p.parseBlock()
```
New:
```go
	file.Body = p.parseBlock()
	file.QBNeeds = p.qbFinish()
```

Edit: `internal/wasbas/parser/qb_stmt.go`
Old:
```go
// lineGraphics rejects QB LINE graphics until P4c (§4.8). t is LINE.
func (p *parser) lineGraphics(t lexer.Token) ast.Stmt {
	p.errorAt(t.Span, "WB4001", "feature", "LINE")
	return p.skipBad(t)
}
```
New:
```go
// lineGraphics parses QB LINE graphics (§4.8, P4c F2). t is LINE.
func (p *parser) lineGraphics(t lexer.Token) ast.Stmt {
	return p.qbLine(t)
}
```

File: `internal/wasbas/parser/qb_gfx.go`
```go
package parser

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// The QB graphics statements of P4c Part F (F.3). Each one becomes an
// *ast.QBCallStmt that calls a private procedure of the qbscreen prelude
// module with every argument in parameter order; an omitted argument is a
// constant with the span of the word. LINE arrives through lineGraphics.
func init() {
	qbStmtWords["screen"] = parseQBScreen
	qbStmtWords["pset"] = parseQBPSet
	qbStmtWords["preset"] = parseQBPSet
	qbStmtWords["circle"] = parseQBCircle
	qbStmtWords["paint"] = parseQBPaint
	qbStmtWords["draw"] = parseQBDraw
	qbStmtWords["palette"] = parseQBPalette
}

// qbCall returns the QBCallStmt of the QB word t: a call of the private
// prelude procedure module.proc with args complete and in parameter order.
// Word is t's text in upper case. It ORs need into the file's QBNeeds and
// spans t to the last consumed token.
func (p *parser) qbCall(t lexer.Token, module, proc string, need uint32, args []ast.Expr) ast.Stmt {
	p.qbNeeds |= need
	return &ast.QBCallStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Word: strings.ToUpper(t.Text), Module: module, Proc: proc, Args: args}
}

// qbConst is the constant v with the span of t, used for an omitted argument:
// an *ast.IntLit, wrapped in an *ast.UnaryExpr{Op: ast.UnaryNeg} when v < 0.
func qbConst(t lexer.Token, v int64) ast.Expr {
	mag := v
	if v < 0 {
		mag = -v
	}
	lit := &ast.IntLit{Base: ast.Base{S: t.Span}, Value: uint64(mag), Text: strconv.FormatInt(mag, 10)}
	if v < 0 {
		return &ast.UnaryExpr{Base: ast.Base{S: t.Span}, Op: ast.UnaryNeg, X: lit}
	}
	return lit
}

// qbOr is e, or the constant v at t when the argument e was omitted.
func qbOr(e ast.Expr, t lexer.Token, v int64) ast.Expr {
	if e == nil {
		return qbConst(t, v)
	}
	return e
}

// qbOpt parses an optional argument: nil before a ',' or at the end of the
// statement.
func (p *parser) qbOpt() ast.Expr {
	if p.kind() == lexer.COMMA || p.isEOS() {
		return nil
	}
	return p.parseExpr()
}

// qbPoint parses [STEP](x, y). ok is false after a syntax error, which expect
// has reported.
func (p *parser) qbPoint() (x, y ast.Expr, step, ok bool) {
	step = p.got(lexer.STEP)
	if _, ok = p.expect(lexer.LPAREN, "'('"); !ok {
		return nil, nil, step, false
	}
	x = p.parseExpr()
	if _, ok = p.expect(lexer.COMMA, "','"); !ok {
		return nil, nil, step, false
	}
	y = p.parseExpr()
	if _, ok = p.expect(lexer.RPAREN, "')'"); !ok {
		return nil, nil, step, false
	}
	return x, y, step, true
}

// qbUnsupported reports the graphics form feature that WasBas lacks (WB4105)
// at the word t and skips the statement.
func (p *parser) qbUnsupported(t lexer.Token, feature string) ast.Stmt {
	p.errorAt(t.Span, "WB4105", "feature", feature)
	return p.skipBad(t)
}

// qbFinish returns the QBNeed bits of the file: those of its QB statements,
// plus QBNeedScreen when a QB file calls POINT (the name point without a
// suffix, followed by "(").
func (p *parser) qbFinish() uint32 {
	n := p.qbNeeds
	if !p.qb || n&ast.QBNeedScreen != 0 {
		return n
	}
	for i := 0; i+1 < len(p.toks); i++ {
		if isWord(p.toks[i], "point") && p.toks[i+1].Kind == lexer.LPAREN {
			return n | ast.QBNeedScreen
		}
	}
	return n
}

// parseQBScreen parses SCREEN m. A second argument (the colour switch or the
// pages) is WB4105.
func parseQBScreen(p *parser) ast.Stmt {
	t := p.next()
	if p.kind() == lexer.COMMA {
		return p.qbUnsupported(t, "SCREEN pages")
	}
	m := p.parseExpr()
	if p.kind() == lexer.COMMA {
		return p.qbUnsupported(t, "SCREEN pages")
	}
	return p.qbCall(t, "qbscreen", "__QbScreen", ast.QBNeedScreen, []ast.Expr{m})
}

// parseQBPSet parses PSET and PRESET [STEP](x, y)[, c]. Flags: 1 STEP,
// 2 PRESET (the omitted colour is the background).
func parseQBPSet(p *parser) ast.Stmt {
	t := p.next()
	x, y, step, ok := p.qbPoint()
	if !ok {
		return p.skipBad(t)
	}
	var c ast.Expr
	if p.got(lexer.COMMA) {
		c = p.parseExpr()
	}
	flags := int64(0)
	if step {
		flags |= 1
	}
	if strings.EqualFold(t.Text, "preset") {
		flags |= 2
	}
	return p.qbCall(t, "qbscreen", "__QbPSet", ast.QBNeedScreen, []ast.Expr{x, y, qbOr(c, t, -1), qbConst(t, flags)})
}

// qbLine parses [[STEP](x1, y1)]-[STEP](x2, y2)[, [c][, [B|BF][, style]]]
// after the word t (LINE, already consumed). Flags: 1 the first point is
// omitted, 2 STEP on the first point, 4 STEP on the second. box is 0, 1 (B)
// or 2 (BF).
func (p *parser) qbLine(t lexer.Token) ast.Stmt {
	var x1, y1 ast.Expr
	flags := int64(0)
	if p.kind() == lexer.MINUS {
		flags |= 1
	} else {
		x, y, step, ok := p.qbPoint()
		if !ok {
			return p.skipBad(t)
		}
		x1, y1 = x, y
		if step {
			flags |= 2
		}
	}
	if _, ok := p.expect(lexer.MINUS, "'-'"); !ok {
		return p.skipBad(t)
	}
	x2, y2, step, ok := p.qbPoint()
	if !ok {
		return p.skipBad(t)
	}
	if step {
		flags |= 4
	}
	var c, style ast.Expr
	box := int64(0)
	if p.got(lexer.COMMA) {
		c = p.qbOpt()
		if p.got(lexer.COMMA) {
			switch w := p.cur(); {
			case isWord(w, "b"):
				p.next()
				box = 1
			case isWord(w, "bf"):
				p.next()
				box = 2
			case w.Kind != lexer.COMMA && !p.isEOS():
				p.errorAt(w.Span, "WB1010", "expected", "'B' or 'BF'", "found", describe(w))
				return p.skipBad(t)
			}
			if p.got(lexer.COMMA) {
				style = p.parseExpr()
			}
		}
	}
	return p.qbCall(t, "qbscreen", "__QbLine", ast.QBNeedScreen, []ast.Expr{qbOr(x1, t, 0), qbOr(y1, t, 0), x2, y2,
		qbOr(c, t, -1), qbConst(t, box), qbOr(style, t, -1), qbConst(t, flags)})
}

// parseQBCircle parses CIRCLE [STEP](x, y), r[, [c][, [start][, [end][, aspect]]]].
// Flags: 1 STEP, 2 start given, 4 end given, 8 aspect given.
func parseQBCircle(p *parser) ast.Stmt {
	t := p.next()
	x, y, step, ok := p.qbPoint()
	if !ok {
		return p.skipBad(t)
	}
	if _, ok := p.expect(lexer.COMMA, "','"); !ok {
		return p.skipBad(t)
	}
	r := p.parseExpr()
	var opt [4]ast.Expr // colour, start, end, aspect
	for i := 0; i < len(opt) && p.got(lexer.COMMA); i++ {
		opt[i] = p.qbOpt()
	}
	flags := int64(0)
	if step {
		flags |= 1
	}
	if opt[1] != nil {
		flags |= 2
	}
	if opt[2] != nil {
		flags |= 4
	}
	if opt[3] != nil {
		flags |= 8
	}
	return p.qbCall(t, "qbscreen", "__QbCircle", ast.QBNeedScreen, []ast.Expr{x, y, r,
		qbOr(opt[0], t, -1), qbOr(opt[1], t, 0), qbOr(opt[2], t, 0), qbOr(opt[3], t, 0), qbConst(t, flags)})
}

// parseQBPaint parses PAINT [STEP](x, y)[, [c][, border]]. A third argument
// (a background for tile patterns) is WB4105; sema rejects a String c.
func parseQBPaint(p *parser) ast.Stmt {
	t := p.next()
	x, y, step, ok := p.qbPoint()
	if !ok {
		return p.skipBad(t)
	}
	var c, border ast.Expr
	if p.got(lexer.COMMA) {
		c = p.qbOpt()
		if p.got(lexer.COMMA) {
			border = p.qbOpt()
			if p.kind() == lexer.COMMA {
				return p.qbUnsupported(t, "PAINT tiles")
			}
		}
	}
	flags := int64(0)
	if step {
		flags |= 1
	}
	return p.qbCall(t, "qbscreen", "__QbPaint", ast.QBNeedScreen, []ast.Expr{x, y, qbOr(c, t, -1), qbOr(border, t, -1), qbConst(t, flags)})
}

// parseQBDraw parses DRAW s.
func parseQBDraw(p *parser) ast.Stmt {
	t := p.next()
	s := p.parseExpr()
	return p.qbCall(t, "qbscreen", "__QbDraw", ast.QBNeedScreen, []ast.Expr{s})
}

// parseQBPalette parses PALETTE [attr, rgb]; flags 1 means no arguments.
// PALETTE USING stays a qbwords entry (WB4105).
func parseQBPalette(p *parser) ast.Stmt {
	if isWord(p.peekTok(1), "using") {
		s, _ := p.rejectWord()
		return s
	}
	t := p.next()
	if p.isEOS() {
		return p.qbCall(t, "qbscreen", "__QbPalette", ast.QBNeedScreen, []ast.Expr{qbConst(t, 0), qbConst(t, 0), qbConst(t, 1)})
	}
	attr := p.parseExpr()
	if _, ok := p.expect(lexer.COMMA, "','"); !ok {
		return p.skipBad(t)
	}
	rgb := p.parseExpr()
	return p.qbCall(t, "qbscreen", "__QbPalette", ast.QBNeedScreen, []ast.Expr{attr, rgb, qbConst(t, 0)})
}
```

- [ ] **Step 7: Move the graphics words out of the `later` list**

Edit: `internal/wasbas/qbwords/qbwords.go`
Old:
```go
	events   = "WB4104"
```
New:
```go
	events   = "WB4104"
	screen   = "WB4105"
```

Edit: `internal/wasbas/qbwords/qbwords.go`
Old:
```go
	add(statements, later, "SCREEN", "PSET", "PRESET", "CIRCLE", "PAINT", "DRAW", "PALETTE", "SOUND", "PLAY",
		"OPEN", "CLOSE", "KILL", "VIEW", "WINDOW", "PCOPY", "GET", "PUT", "FIELD", "LSET", "RSET", "SEEK",
		"LOCK", "UNLOCK")
	// "WRITE#1" lexes as the name WRITE with the suffix '#'; so do the other file words.
	for _, w := range []string{"CLOSE", "GET", "PUT", "FIELD", "SEEK", "LOCK", "UNLOCK", "WRITE"} {
		statements[strings.ToLower(w)+"#"] = Word{later, w + " #"}
	}
	add(names, later, "EOF", "LOF", "FREEFILE", "POINT", "PMAP", "LOC", "MKI$", "MKL$", "MKS$", "MKD$",
		"CVI", "CVL", "CVS", "CVD")
```
New:
```go
	// The graphics forms of P4c that WasBas does not support (WB4105).
	add(statements, screen, "VIEW", "WINDOW", "PCOPY", "PALETTE USING")
	statements["get("] = Word{screen, "GET (graphics)"}
	statements["put("] = Word{screen, "PUT (graphics)"}
	add(names, screen, "PMAP")

	add(statements, later, "OPEN", "CLOSE", "KILL", "GET", "PUT", "FIELD", "LSET", "RSET", "SEEK", "LOCK", "UNLOCK")
	add(statements, later, "SOUND", "PLAY")
	// "WRITE#1" lexes as the name WRITE with the suffix '#'; so do the other file words.
	for _, w := range []string{"CLOSE", "GET", "PUT", "FIELD", "SEEK", "LOCK", "UNLOCK", "WRITE"} {
		statements[strings.ToLower(w)+"#"] = Word{later, w + " #"}
	}
	add(names, later, "EOF", "LOF", "FREEFILE", "LOC", "MKI$", "MKL$", "MKS$", "MKD$",
		"CVI", "CVL", "CVS", "CVD")
```

Edit: `internal/wasbas/qbwords/qbwords.go`
Old:
```go
	return []string{"resume", "error", "defint", "deflng", "defsng", "defdbl", "defstr", "def", "declare",
		"common", "swap", "mid$", "write", "system", "key"}
```
New:
```go
	out := []string{"resume", "error", "defint", "deflng", "defsng", "defdbl", "defstr", "def", "declare",
		"common", "swap", "mid$", "write", "system", "key"}
	out = append(out, "screen", "pset", "preset", "circle", "paint", "draw", "palette") // P4c F2
	return out
```

- [ ] **Step 8: Add the qbscreen prelude module (F2 stub)**

File: `internal/wasbas/prelude/qbscreen.bas`
```basic
' qbscreen.bas: the QB graphics screen of the prelude (P4c Part F). This is the
' F2 stub: SCREEN 0 and 13, PSET, PRESET, POINT and the flush. F3 rewrites the
' file with every mode, LINE, CIRCLE, PAINT, DRAW, PALETTE and text. The parser
' turns the QB graphics statements into calls of these procedures
' (ast.QBCallStmt), the QB builtin Point calls __QbPoint, and the export
' wb_qb_flush calls __QbFlush once after the run. The framebuffer and the
' palette are Strings: one unit per pixel (a palette index) and three units
' (R, G, B, 0-255) per palette entry. The file is modern BASIC: every
' procedure is Private and uses only __Raise, the __Pix intrinsics and modern
' builtins.

Private __qbMode As Integer
Private __qbW As Integer
Private __qbH As Integer
Private __qbPix As String
Private __qbPal As String
Private __qbDirty As Boolean
Private __qbFore As Integer
Private __qbBack As Integer
Private __qbLastX As Integer
Private __qbLastY As Integer

' SCREEN m: 0 is the text console, 13 is 320 x 200 with 256 colours (the 16
' EGA colours first). Other modes raise error 5 until F3.
Private Sub __QbScreen(m As Integer)
    If m = 0 Then
        If __qbMode <> 0 Then
            __qbMode = 0
            __qbDirty = False
            __PixPresent("", 0, 0, "")
        End If
        Exit Sub
    End If
    If m <> 13 Then __Raise(5)
    __qbMode = 13
    __qbW = 320
    __qbH = 200
    If Len(__qbPix) = 64000 Then
        __PixFill(__qbPix, 0, 64000, 0)
    Else
        __qbPix = __PixNew(64000)
    End If
    __qbPal = __PixNew(768)
    Dim i As Integer, hi As Integer, g As Integer
    For i = 0 To 15
        hi = (i \ 8) * 85
        g = ((i \ 2) Mod 2) * 170 + hi
        If i = 6 Then g = 85
        __PixSet(__qbPal, 3 * i, ((i \ 4) Mod 2) * 170 + hi)
        __PixSet(__qbPal, 3 * i + 1, g)
        __PixSet(__qbPal, 3 * i + 2, (i Mod 2) * 170 + hi)
    Next
    __qbFore = 15
    __qbBack = 0
    __qbLastX = 160
    __qbLastY = 100
    __qbDirty = True
End Sub

' PSET and PRESET [STEP](x, y)[, c]: c = -1 is the foreground colour, or the
' background colour for PRESET (flags 2); flags 1 is STEP.
Private Sub __QbPSet(x As Single, y As Single, c As Integer, flags As Integer)
    If __qbMode = 0 Then __Raise(5)
    Dim px As Integer = CInt(x)
    Dim py As Integer = CInt(y)
    If (flags And 1) <> 0 Then
        px = px + __qbLastX
        py = py + __qbLastY
    End If
    Dim col As Integer = c
    If col = -1 Then
        If (flags And 2) <> 0 Then
            col = __qbBack
        Else
            col = __qbFore
        End If
    End If
    If col < 0 OrElse col > 255 Then __Raise(5)
    __qbLastX = px
    __qbLastY = py
    If px >= 0 AndAlso px < __qbW AndAlso py >= 0 AndAlso py < __qbH Then
        __PixSet(__qbPix, py * __qbW + px, col)
        __qbDirty = True
    End If
End Sub

' The statements below arrive with F3; the stub raises error 5.
Private Sub __QbLine(x1 As Single, y1 As Single, x2 As Single, y2 As Single, c As Integer, box As Integer, style As Integer, flags As Integer)
    __Raise(5)
End Sub

Private Sub __QbCircle(x As Single, y As Single, r As Single, c As Integer, startAngle As Single, endAngle As Single, aspect As Single, flags As Integer)
    __Raise(5)
End Sub

Private Sub __QbPaint(x As Single, y As Single, c As Integer, border As Integer, flags As Integer)
    __Raise(5)
End Sub

Private Sub __QbDraw(s As String)
    __Raise(5)
End Sub

Private Sub __QbPalette(attr As Integer, colour As Integer, flags As Integer)
    __Raise(5)
End Sub

' POINT(x, y): the palette index of the pixel, or -1 outside the screen.
Private Function __QbPoint(x As Single, y As Single) As Integer
    If __qbMode = 0 Then __Raise(5)
    Dim px As Integer = CInt(x)
    Dim py As Integer = CInt(y)
    If px < 0 OrElse px >= __qbW OrElse py < 0 OrElse py >= __qbH Then
        Return -1
    End If
    Return __PixGet(__qbPix, py * __qbW + px)
End Function

' The export wb_qb_flush calls this once after the run: it shows the frame
' when something changed since the last present. It has no loop and calls
' only __PixPresent, so it uses no fuel and never suspends.
Private Sub __QbFlush()
    If __qbDirty AndAlso __qbMode <> 0 Then
        __qbDirty = False
        __PixPresent(__qbPix, __qbW, __qbH, __qbPal)
    End If
End Sub
```

Edit: `internal/wasbas/prelude/prelude.go`
Old:
```go
import _ "embed"
```
New:
```go
import (
	_ "embed"

	"aurago/internal/wasbas/ast"
)
```

Edit: `internal/wasbas/prelude/prelude.go`
Old:
```go
	Names []string
}
```
New:
```go
	Names []string
	AnyQB bool   // include the module whenever a user file is QB (P4b-20)
	Need  uint32 // include the module when some user file's QBNeeds has one of these ast.QBNeed bits (P4c)
}
```

Edit: `internal/wasbas/prelude/prelude.go`
Old:
```go
//go:embed qb.bas
var qbText string
```
New:
```go
//go:embed qb.bas
var qbText string

//go:embed qbscreen.bas
var qbscreenText string
```

Edit: `internal/wasbas/prelude/prelude.go`
Old:
```go
		{Name: "qb", Path: "@prelude/qb.bas", Text: qbText},
```
New:
```go
		{Name: "qb", Path: "@prelude/qb.bas", Text: qbText, AnyQB: true},
		{Name: "qbscreen", Path: "@prelude/qbscreen.bas", Text: qbscreenText, Need: ast.QBNeedScreen},
```

- [ ] **Step 9: Add the QB-only builtin Point**

Edit: `internal/wasbas/builtins/qb.go`
Old:
```go
	erl := special("Erl", "control", "Returns the number of the last numbered line at or before the statement that raised the error, or 0.", nil)
```
New:
```go
	// Point goes before Erl, which reference_test pins as the last builtin (CR-F9).
	point := fn("Point", "graphics", "Returns the palette index of the pixel at x, y on the QB screen, or -1 outside it.", nil,
		ov(BindPrelude, "qbscreen.__QbPoint", tI, arg("x", tS), arg("y", tS)))
	point.Phase = 4
	point.QBOnly = true
	erl := special("Erl", "control", "Returns the number of the last numbered line at or before the statement that raised the error, or 0.", nil)
```

Edit: `internal/wasbas/builtins/qb.go`
Old:
```go
		erl,
	}
```
New:
```go
		point,
		erl,
	}
```

- [ ] **Step 10: Sema: module inclusion, the `__Pix` intrinsics, QBCallStmt and POINT(n)**

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
// preludeModules scans the user files and returns the prelude modules they
// need, parsed, in prelude.Modules order. A needed prelude module that
// mentions another one pulls it in too, and a QB user file needs the qb
// module (P4b-20). Names that start with "__" are reserved for the prelude:
// WB2001 in user code.
func (c *checker) preludeModules(files []*ast.File) []*Module {
	idents, exc := c.scanIdents(files, true)
	qb := hasQBFile(files)
```
New:
```go
// preludeModules scans the user files and returns the prelude modules they
// need, parsed, in prelude.Modules order. A needed prelude module that
// mentions another one pulls it in too. A QB user file needs every module
// with AnyQB (qb, P4b-20), and a module with Need bits is needed when some
// user file's QBNeeds has one of them (qbscreen, P4c). Names that start with
// "__" are reserved for the prelude: WB2001 in user code.
func (c *checker) preludeModules(files []*ast.File) []*Module {
	idents, exc := c.scanIdents(files, true)
	qb, needs := hasQBFile(files), qbNeeds(files)
```

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
			need := mentions(pm, idents, exc) || (qb && pm.Name == "qb")
```
New:
```go
			need := mentions(pm, idents, exc) || (qb && pm.AnyQB) || needs&pm.Need != 0
```

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
	"__equals":  {2, types.TBoolean},
	"__errfile": {1, types.TString},
	"__errline": {1, types.TInteger},
	"__hash":    {1, types.TInteger},
	"__raise":   {1, types.TVoid},
```
New:
```go
	"__equals":     {2, types.TBoolean},
	"__errfile":    {1, types.TString},
	"__errline":    {1, types.TInteger},
	"__hash":       {1, types.TInteger},
	"__pixfill":    {4, types.TVoid},
	"__pixget":     {2, types.TInteger},
	"__pixnew":     {1, types.TString},
	"__pixpresent": {4, types.TVoid},
	"__pixset":     {3, types.TVoid},
	"__raise":      {1, types.TVoid},
```

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
	default:
		ok = c.coerce(args[0], t, types.TInteger, ctxConvert)
```
New:
```go
	case "__pixnew", "__pixget", "__pixset", "__pixfill", "__pixpresent":
		ok = c.pixArgs(fold(id.Name), args, t) && ok
	default:
		ok = c.coerce(args[0], t, types.TInteger, ctxConvert)
```

File: `internal/wasbas/sema/qb_gfx.go`
```go
package sema

import (
	"fmt"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// The QB graphics of P4c Part F (F.3). The parser turns each graphics
// statement into an *ast.QBCallStmt that names a private prelude procedure;
// qbCallStmt checks it like a call of that procedure. POINT(x, y) is the
// QB-only builtin Point (BindPrelude). qbPointExpr runs before callHandler, so
// the one-argument POINT(n) is WB4105 instead of an argument-count error.
func init() {
	stmtHandlers = append(stmtHandlers, (*checker).qbCallStmt)
	exprHandlers = append([]func(*checker, ast.Expr) (types.Type, bool){(*checker).qbPointExpr}, exprHandlers...)
}

// qbNeeds ORs the QBNeeds bits of the user files (P4c F.3).
func qbNeeds(files []*ast.File) uint32 {
	var n uint32
	for _, f := range files {
		if f != nil {
			n |= f.QBNeeds
		}
	}
	return n
}

// pixParams holds the parameter types of the __Pix intrinsics (P4c F.4), by
// case-folded name.
var pixParams = map[string][]types.Type{
	"__pixnew":     {types.TInteger},
	"__pixget":     {types.TString, types.TInteger},
	"__pixset":     {types.TString, types.TInteger, types.TInteger},
	"__pixfill":    {types.TString, types.TInteger, types.TInteger, types.TInteger},
	"__pixpresent": {types.TString, types.TInteger, types.TInteger, types.TString},
}

// pixArgs converts the arguments of the __Pix intrinsic name to their
// parameter types; t is the checked type of the first one.
func (c *checker) pixArgs(name string, args []ast.Expr, t types.Type) bool {
	ps := pixParams[name]
	ok := !bad(t) && c.coerce(args[0], t, ps[0], ctxConvert)
	for i := 1; i < len(ps); i++ {
		at := c.expr(args[i])
		ok = !bad(at) && c.coerce(args[i], at, ps[i], ctxConvert) && ok
	}
	return ok
}

// qbProcFits reports whether p can take a QBCallStmt with n arguments: a Sub
// with exactly n parameters, all ByVal (F.3).
func qbProcFits(p *Proc, n int) bool {
	if p == nil || p.Sig == nil || len(p.Sig.Params) != n {
		return false
	}
	if r := p.Sig.Result; r != nil && r.Kind() != types.Void {
		return false
	}
	for _, prm := range p.Sig.Params {
		if prm.ByRef {
			return false
		}
	}
	return true
}

// qbCallStmt checks a QB statement that the parser turned into a call of the
// prelude procedure Module.Proc (F.3). Each argument converts to its
// parameter type; a String colour in PAINT is WB4105 "PAINT tiles". The call
// is recorded as CallUser, so lowering uses the user-call path. A missing or
// unfit procedure is an internal error.
func (c *checker) qbCallStmt(s ast.Stmt) bool {
	q, ok := s.(*ast.QBCallStmt)
	if !ok {
		return false
	}
	p := c.preludeProc(q.Module, q.Proc)
	if !qbProcFits(p, len(q.Args)) {
		c.internal(q.S, fmt.Sprintf("%s needs the prelude Sub %s.%s with %d ByVal parameters", q.Word, q.Module, q.Proc, len(q.Args)))
		c.exprs(q.Args)
		return true
	}
	ok = true
	for i, a := range q.Args {
		t := c.expr(a)
		switch {
		case bad(t):
			ok = false
		case q.Proc == "__QbPaint" && i == 2 && t.Kind() == types.String:
			c.report("WB4105", a.Span(), "feature", "PAINT tiles")
			ok = false
		default:
			ok = c.coerce(a, t, p.Sig.Params[i].Type, ctxConvert) && ok
		}
	}
	if ok {
		n := len(q.Args)
		c.info.Calls[q] = &Call{Kind: CallUser, Proc: p, Args: q.Args, Defaults: make([]*types.ConstValue, n), ByRefOut: make([]bool, n), Result: types.TVoid}
	}
	return true
}

// qbPointExpr reports POINT(n), the one-argument form of the QB builtin
// Point, as WB4105 (F.3). It claims only a call of the builtin itself in a QB
// file; a user array or procedure named point passes through.
func (c *checker) qbPointExpr(e ast.Expr) (types.Type, bool) {
	call, ok := e.(*ast.CallExpr)
	if !ok || len(call.Args) != 1 {
		return nil, false
	}
	id, ok := call.Fun.(*ast.Ident)
	if !ok || id.Suffix != 0 || fold(id.Name) != "point" || !c.qbAt(id.S) {
		return nil, false
	}
	if sym := c.lookupIdent(id); sym == nil || sym.Kind != SymBuiltin {
		return nil, false
	}
	c.report("WB4105", id.S, "feature", "POINT(n)")
	c.exprs(call.Args)
	return nil, true
}
```

- [ ] **Step 11: IR field and lowering**

Edit: `internal/wasbas/ir/module.go`
Old:
```go
	Files   []string
	Entry   *Func
```
New:
```go
	Files   []string
	Entry   *Func
	QBFlush *Func // qbscreen.__QbFlush when the program includes qbscreen, else nil; exported as wb_qb_flush (P4c)
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	if err := ir.Verify(l.m); err != nil {
```
New:
```go
	l.m.QBFlush = l.qbFlushFunc()
	if err := ir.Verify(l.m); err != nil {
```

Edit: `internal/wasbas/lower/intrinsics.go`
Old:
```go
	default:
		panic(internalf("unknown prelude intrinsic %q", name))
```
New:
```go
	case "__pixnew", "__pixget", "__pixset", "__pixfill", "__pixpresent":
		return fs.pixIntrinsic(c, name)
	default:
		panic(internalf("unknown prelude intrinsic %q", name))
```

Edit: `internal/wasbas/lower/qb_stmts.go`
Old:
```go
	case *ast.GoSubStmt:
		fs.gosubStmt(s)
```
New:
```go
	case *ast.QBCallStmt: // the P4c graphics and sound statements (F.3)
		fs.qbCallStmt(s)
	case *ast.GoSubStmt:
		fs.gosubStmt(s)
```

File: `internal/wasbas/lower/qb_intrinsics.go`
```go
package lower

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// pixIntrinsic lowers the __Pix intrinsics of the qbscreen prelude (P4c F.4).
// A pixel buffer is a String whose UTF-16 units are palette indexes or colour
// bytes. __PixSet and __PixFill change it in place, which only the prelude
// may do; __PixPresent is the import wb_gfx.qb_present.
func (fs *fnState) pixIntrinsic(c *sema.Call, name string) (*ir.Value, types.Type) {
	str := fs.l.str
	arg := func(i int, t types.Type) *ir.Value {
		v, vt := fs.exprT(c.Args[i])
		return fs.convert(v, vt, t)
	}
	switch name {
	case "__pixnew":
		intrinsicArgs(c, name, 1)
		return fs.dop(ir.OpDataNew, ir.Ref(str), str, arg(0, types.TInteger), fs.i32(0)), types.TString
	case "__pixget":
		intrinsicArgs(c, name, 2)
		buf, i := arg(0, types.TString), arg(1, types.TInteger)
		return fs.dop(ir.OpDataGet, ir.I32, str, buf, i), types.TInteger
	case "__pixset":
		intrinsicArgs(c, name, 3)
		buf, i, v := arg(0, types.TString), arg(1, types.TInteger), arg(2, types.TInteger)
		fs.dop(ir.OpDataSet, ir.Void, str, buf, i, v)
	case "__pixfill":
		intrinsicArgs(c, name, 4)
		buf, i, n, v := arg(0, types.TString), arg(1, types.TInteger), arg(2, types.TInteger), arg(3, types.TInteger)
		fs.dop(ir.OpDataFill, ir.Void, str, buf, i, v, n)
	case "__pixpresent":
		intrinsicArgs(c, name, 4)
		pix, w, h, pal := arg(0, types.TString), arg(1, types.TInteger), arg(2, types.TInteger), arg(3, types.TString)
		fs.host("wb_gfx.qb_present", pix, w, h, pal)
	default:
		panic(internalf("unknown pixel intrinsic %q", name))
	}
	return nil, types.TVoid
}

// qbCallStmt lowers a QB statement that the parser turned into a prelude call
// (F.3). Sema recorded it as a CallUser call of the procedure, so it goes
// through the user-call path like any other call.
func (fs *fnState) qbCallStmt(s *ast.QBCallStmt) {
	c := fs.l.info.Calls[s]
	if c == nil || c.Kind != sema.CallUser || c.Proc == nil {
		panic(internalf("%s statement without a prelude call", s.Word))
	}
	fs.userCall(c)
}

// qbFlushFunc is the IR function of qbscreen.__QbFlush when the program
// includes the qbscreen prelude module, else nil (P4c F.5). The export
// wb_qb_flush calls it with no arguments and expects no results.
func (l *lowerer) qbFlushFunc() *ir.Func {
	if !l.hasPrelude("qbscreen") {
		return nil
	}
	f := l.preludeFunc("qbscreen", "__QbFlush")
	if len(f.Params) != 0 || len(f.Results) != 0 {
		panic(internalf("qbscreen.__QbFlush has %d parameters and %d results", len(f.Params), len(f.Results)))
	}
	return f
}

// hasPrelude reports whether the program includes the prelude module name
// (P4c F.4). F3's qbRedirect asks it for "qbscreen".
func (l *lowerer) hasPrelude(name string) bool {
	for _, m := range l.prog.Modules {
		if m != nil && m.Name == name && strings.HasPrefix(m.Key, "@prelude/") {
			return true
		}
	}
	return false
}
```

- [ ] **Step 12: Keep the flush through resume and export it from codegen**

Edit: `internal/wasbas/resume/callgraph.go`
Old:
```go
// pruneUnreachable removes every function that m.Entry cannot reach through
// direct calls and renumbers the rest.
```
New:
```go
// pruneUnreachable removes every function that m.Entry and m.QBFlush cannot
// reach through direct calls and renumbers the rest.
```

Edit: `internal/wasbas/resume/callgraph.go`
Old:
```go
	mark(m.Entry)
```
New:
```go
	mark(m.Entry)
	mark(m.QBFlush) // the wb_qb_flush export is a root too (P4c)
```

Edit: `internal/wasbas/resume/resume.go`
Old:
```go
	ms := maySuspend(m, g)
```
New:
```go
	ms := maySuspend(m, g)
	if m.QBFlush != nil && ms[m.QBFlush.Index] {
		return fmt.Errorf("resume: %s may suspend; the QB flush must not", m.QBFlush.Name)
	}
```

Edit: `internal/wasbas/codegen/codegen.go`
Old:
```go
	if g.m.Entry == nil {
		return nil, fmt.Errorf("module has no entry function")
	}
```
New:
```go
	if g.m.Entry == nil {
		return nil, fmt.Errorf("module has no entry function")
	}
	if f := g.m.QBFlush; f != nil && (f.Index < 0 || f.Index >= len(g.m.Funcs) || g.m.Funcs[f.Index] != f || len(f.Params) != 0 || len(f.Results) != 0) {
		return nil, fmt.Errorf("wb_qb_flush: %s is not a function of the module without parameters and results", f.Name)
	}
```

Edit: `internal/wasbas/codegen/codegen.go`
Old:
```go
func (g *gen) exports() []wasm.Export {
	out := []wasm.Export{{Name: "memory", Kind: wasm.ExternMemory, Index: 0}}
	for k := rtAbiVersion; k <= rtStrIn; k++ {
		out = append(out, wasm.Export{Name: rtNames[k], Kind: wasm.ExternFunc, Index: g.rtIndex(k)})
	}
	return out
}
```
New:
```go
// exports lists the module's exports: the memory, the runtime functions and,
// when the program includes the qbscreen prelude module, wb_qb_flush (P4c
// F.5), which takes no arguments and returns nothing.
func (g *gen) exports() []wasm.Export {
	out := []wasm.Export{{Name: "memory", Kind: wasm.ExternMemory, Index: 0}}
	for k := rtAbiVersion; k <= rtStrIn; k++ {
		out = append(out, wasm.Export{Name: rtNames[k], Kind: wasm.ExternFunc, Index: g.rtIndex(k)})
	}
	if f := g.m.QBFlush; f != nil {
		out = append(out, wasm.Export{Name: "wb_qb_flush", Kind: wasm.ExternFunc, Index: g.funcBase + uint32(f.Index)})
	}
	return out
}
```

- [ ] **Step 13: Run the flush in the interpreter**

File: `internal/wasbas/interp/qbflush.go`
```go
package interp

import (
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// qbFlush runs the module's QB flush (ir.Module.QBFlush, the export
// wb_qb_flush) once after a run that ended with sig (P4c Part 0 section 8.3,
// F.5). It runs at every level unless the run stopped with StopInternal. The
// flush starts at depth 0 with a fresh step budget and calls the host imports
// directly, also at L2; the run's step count is kept. A stop inside the flush
// turns the result into StopInternal with the message "wb_qb_flush: ...".
func (it *interp) qbFlush(sig *stopSignal, mc *host.Machine) *stopSignal {
	f := it.m.QBFlush
	if f == nil || (sig != nil && sig.reason == StopInternal) {
		return sig
	}
	steps := it.steps
	it.steps, it.depth = 0, 0
	it.host = func(x *interp, h *ir.HostImport, args []any) []any { return x.hostCall(mc, h, args) }
	stop := it.protect(func() { it.callFunc(f, nil) })
	it.steps = steps
	if stop == nil {
		return sig
	}
	msg := stop.msg
	if stop.err != nil {
		msg = stop.err.Message
	}
	if msg == "" {
		msg = string(stop.reason)
	}
	return &stopSignal{reason: StopInternal, msg: "wb_qb_flush: " + msg}
}
```

Edit: `internal/wasbas/interp/hostcall.go`
Old:
```go
func (it *interp) result(sig *stopSignal, mc *host.Machine) Result {
```
New:
```go
// result runs the QB flush (qbFlush, P4c Part 0 section 8.3) and then fills
// the Result of a run that ended with sig.
func (it *interp) result(sig *stopSignal, mc *host.Machine) Result {
	sig = it.qbFlush(sig, mc)
```

- [ ] **Step 14: Generate the parse golden and review it**

```bash
go test ./internal/wasbas/parser -run 'TestParseGoldens/qb_gfx$' -update -count=1
```
Expected: `ok  aurago/internal/wasbas/parser`, and `internal/wasbas/testdata/parse/qb_gfx.ast` is written.

Open `qb_gfx.ast` and check it against this list. On any mismatch, fix the parser, not the golden.
- **File line:** shows `qBNeeds=1`.
- **Lines 3–17 are 15 QBCallStmt nodes**, all with module `qbscreen`:
  - SCREEN `__QbScreen` (1 argument);
  - PSET, PSET, PRESET `__QbPSet` (4 arguments each);
  - LINE ×4 `__QbLine` (8);
  - CIRCLE ×2 `__QbCircle` (8);
  - PAINT ×2 `__QbPaint` (5);
  - DRAW `__QbDraw` (1);
  - PALETTE ×2 `__QbPalette` (3).
- **The last argument (flags):**
  - line 4: 0; line 5: 1; line 6: 2;
  - line 7: 0; line 8: 1, with x1 and y1 the constants 0;
  - line 9: 6, with box 2 and colour -1;
  - line 10: 0, with box 1 and style the literal `&HF0F0`;
  - line 11: 0; line 12: 13, with colour 3, start 0, end 3.14 and aspect 0.5;
  - line 13: 0; line 14: 1, with colour and border -1;
  - line 16: 0; line 17: 1, with attr and rgb the constant 0.
- **Every omitted -1** is a unary minus on the integer literal 1.
- **Line 18** is an assignment whose value is a call of `POINT`.
- **Lines 19–25** are BadStmt nodes.
- **The diagnostics are exactly these, in this order:** WB4105 at 19:1 (SCREEN pages), 20:1 (PAINT tiles), 21:1 (PALETTE USING), 22:1 (VIEW); WB4103 at 23:1 (VIEW PRINT); WB4105 at 24:1 (GET (graphics)); WB1010 at 25:24 (expected 'B' or 'BF', found 'X').

- [ ] **Step 15: Generate the handbook HTML**

```bash
node scripts/wasbas-manual/build.mjs --html-only
```
Expected: exit 0. Files under `ui/wasbas-manual/` change, because the reference data now lists `Point`.

- [ ] **Step 16: Run the package tests and see them pass**

```bash
go test ./internal/wasbas/parser/ ./internal/wasbas/prelude/ ./internal/wasbas/builtins/ ./internal/wasbas/sema/ ./internal/wasbas/lower/ ./internal/wasbas/resume/ ./internal/wasbas/codegen/ ./internal/wasbas/interp/ ./internal/wasbas/reference/ -count=1
```
Expected: nine `ok` lines, one per package.

- [ ] **Step 17: Run the handbook tests**

```bash
go test ./internal/wasbas/manual -run '(?i)(TestFresh|TestCoverage)' -count=1
```
Expected: `ok  aurago/internal/wasbas/manual`. Coverage is partial (F0), so with `-v` TestCoverage would only log missing names, now also `point` and the seven new QB statement words.

- [ ] **Step 18: Check the formatting**

```bash
gofmt -l internal/wasbas/parser internal/wasbas/qbwords internal/wasbas/prelude internal/wasbas/builtins internal/wasbas/sema internal/wasbas/ir internal/wasbas/lower internal/wasbas/resume internal/wasbas/codegen internal/wasbas/interp
```
Expected: no output.

- [ ] **Step 19: Analyze the graph changes**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected: the report must not say `partial: true` or `truncated: true`; if it does, run it again.
- **Changed symbols:** `ParseFile`, `lineGraphics`, the qbwords `init` and `Statements`, `Modules`, `qbBuiltins`, `preludeModules`, `intrinsic`, `preludeIntrinsic`, the lower `qbStmt`, `ProgramContext`, `pruneUnreachable`, `LowerContext`, `build`, `exports`, `result`, `checkOutput`, plus the test constants and functions edited in Step 4.
- **New symbols:**
  - parser: `qbCall`, `qbConst`, `qbOr`, `qbOpt`, `qbPoint`, `qbUnsupported`, `qbFinish`, `qbLine`, `parseQBScreen`, `parseQBPSet`, `parseQBCircle`, `parseQBPaint`, `parseQBDraw`, `parseQBPalette`;
  - sema: `qbNeeds`, `pixParams`, `pixArgs`, `qbProcFits`, `qbCallStmt`, `qbPointExpr`;
  - lower: `qbCallStmt`, `pixIntrinsic`, `qbFlushFunc`, `hasPrelude`;
  - interp: `qbFlush`, `TestQBFlush`.
- Changes outside this task's paths belong to other sessions. Leave them alone.

- [ ] **Step 20: Commit**

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): QB graphics statements and POINT as qbscreen prelude calls, __Pix intrinsics, wb_qb_flush export" -- internal/wasbas/parser/qb_gfx.go internal/wasbas/sema/qb_gfx.go internal/wasbas/lower/qb_intrinsics.go internal/wasbas/prelude/qbscreen.bas internal/wasbas/interp/qbflush.go internal/wasbas/interp/qbflush_test.go internal/wasbas/testdata/parse/qb_gfx.bas internal/wasbas/testdata/parse/qb_gfx.ast internal/wasbas/testdata/sema/qb_gfx.bas internal/wasbas/testdata/l2/qb_flush.bas internal/wasbas/parser/parser.go internal/wasbas/parser/qb_stmt.go internal/wasbas/qbwords/qbwords.go internal/wasbas/prelude/prelude.go internal/wasbas/prelude/prelude_test.go internal/wasbas/builtins/qb.go internal/wasbas/builtins/builtins_test.go internal/wasbas/sema/prelude.go internal/wasbas/sema/coverage_test.go internal/wasbas/ir/module.go internal/wasbas/lower/lower.go internal/wasbas/lower/qb_stmts.go internal/wasbas/lower/intrinsics.go internal/wasbas/resume/callgraph.go internal/wasbas/resume/resume.go internal/wasbas/codegen/codegen.go internal/wasbas/codegen/debugmap_test.go internal/wasbas/interp/hostcall.go $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected: one commit on main with exactly these 28 paths plus the regenerated `ui/wasbas-manual` files.

---

### CR-F18: frame sync and per-pixel speed (user requirement, placed in Task F3a)

This CR adds a QB statement and changes two runner rules in §F.7, which G1 owns. No anchor in §F.1–F.10 changes.

**1. `WAIT &H3DA, 8[, x]` is a frame sync.**
- **Parser** (`parser/qb_gfx.go`, F3a):
  - The registration is `qbStmtWords["wait"] = parseQBWait`.
  - The form is accepted only when all of these hold:
    - the port is the integer literal 986, in any spelling (`&H3DA`, `986`);
    - the mask is the literal 8;
    - the mask is followed by `,` or by the end of the statement.
  - An accepted WAIT becomes a `QBCallStmt` that calls `qbscreen.__QbWait(x)`, with x = 0 when it is omitted, and sets `QBNeedScreen`.
  - Every other WAIT form is rejected at the word with the unchanged qbwords entry (WB4101).
- **`qbwords.go` stays unchanged.** Its `WAIT` entry is now the fallback for the other forms, and its message is still correct for them.
  - No existing parse or sema expectation mentions WAIT. F3a adds two WB4101 WAIT lines to `testdata/sema/qb_gfx.bas`.
  - Not touching `qbwords.go` also avoids a whole-file commit clash with J2, which edits that file in the same batch (10).
  - The handbook word: Part K documents `WAIT &H3DA, 8`. If K wants "wait" in `qbwords.Statements()`, it adds its own line after the `// P4c F2` anchor.
- **Prelude.** `__QbWait(x)` works like this:
  - If bit 3 of x is set, it returns at once. That is the first line of the classic pair `WAIT &H3DA, 8, 8` / `WAIT &H3DA, 8`, so the pair costs one frame, not two.
  - Otherwise it calls `__QbFlush()`, which presents now if the frame changed, and then the modern `Flip`.
  - It works in every mode. In SCREEN 0 it only waits.
- **Frame limit.** `Flip` is the existing import `wb_gfx.flip`, so a WAIT counts exactly like Flip:
  - Go: `Media.Flip`, which stops with `StopFrameLimit` at MaxFrames.
  - Node: the headless flip performer, `WasBasFrameLimit` / frame_limit.
  - Browser: `waitFlip` → `flipNow`.
  - Headless runs also advance the clock by 1/60 s and the key script.
- **Why reusing Flip is safe.**
  - The flip performer in `gfx2d.js` and `Media.Flip` change only frame state.
  - `showGraphics` shows the gfx2d canvas only when `host.gfx.open`, and a QB program never sets it.
  - The one gap is that `flipNow` calls `env.gfxDevice.present()` unconditionally. Change (a) below closes it.
- **Changes to §F.7 for G1 (`runner.js`):**
  - (a) `flipNow` calls `env.gfxDevice.present()` only when `r.host.gfx && r.host.gfx.open`. A QB frame sync then never paints the gfx2d back buffer.
  - (b) Flush calls at yields:
    - The runner calls `ex.wb_qb_flush` at yields (at most once per animation frame) only until the run's first completed Flip (`r.flipped`).
    - After that the program presents its own frames with WAIT, and the runner flushes only once at exit (every status except `trap`).
    - This is what makes the output tear-free: a frame drawn halfway is never presented at an L2 fuel yield.
  - Unchanged: the export, `qb_present`, Node's flush in `finish()`, and Go's flush at the end of the run.
- **Display timing.** `__QbWait` presents synchronously (`qb_present` → `qbDevice.present`) before Flip suspends. The runner then waits for the animation frame, so the browser composites a complete frame.
- **Tests (F3a):**
  - interp `TestQBWait`: with MaxFrames 3, the 4th WAIT stops the run with `StopFrameLimit`. 4 `wb_gfx.flip` and 4 `wb_gfx.qb_present` calls are recorded, and `WAIT &H3DA, 8, 8` records nothing.
  - Three sema lines cover WAIT.
  - `qb_gfx_line` ends with a WAIT, so the corpus builds and runs the import. F4's Node comparison runs it too.

**2. PSET and POINT speed.**
- **`__QbPSet` has no loop, no nested call and no allocation.**
  - The common case is no STEP, no PRESET and a colour inside the range. It costs two `CInt` roundings, three tests in one combined `If`, two stores of the last point, four bound compares, one multiply-add, one `__PixSet` (an in-place `OpDataSet`) and one store of the dirty flag.
  - Everything else takes one slow branch: STEP, PRESET, an omitted or invalid colour, and SCREEN 0.
  - SCREEN 0 sets `__qbW`, `__qbH` and `__qbColours` to 0. That folds the mode test into the range tests that run anyway.
- **`__QbPoint`** has the same shape: two roundings, four compares, one `__PixGet`. The mode test runs only on the off-screen branch.
- **Expected cost.** These are estimates from the IR shape, not measurements.
  - Release wasm: about 30–40 instructions per PSET, including the call, two f32 roundings with range checks and one bounds-checked 16-bit store. That is about 5–15 ns in V8, so 64000 PSETs take about 0.3–1 ms per frame, under 10% of a 16.7 ms frame.
  - IDE-Run: adds fuel and statement bookkeeping to the caller's loop. `__QbPSet` itself has no loop, so it adds nothing there.
  - Present: each present copies 64000 units to the host once per WAIT.
  - Go interpreter: much slower, on the order of 1 µs per PSET. Go tests therefore keep pixel loops small, and demo speed is checked in Node (Part L), not with `go test`.
- **No lowering fast path.** Inlining the QBCallStmt call in `lower` would need new IR work for little gain over a call to a function that has no loop and calls nothing. F3a does not do it.

### CR-F19: refinements of §F.2 made by F3a (no anchor changes; parts J, H and G are unaffected)

1. **Files and the split of F3.**
   - Besides `prelude/qbscreen.bas`, F3a also modifies `parser/qb_gfx.go` (CR-F18), `interp/qbflush_test.go` (`TestQBPalette` and `TestQBWait`) and `testdata/sema/qb_gfx.bas`.
   - F3a adds 4 `qb_gfx_*` programs and F3b adds 2, so F3 still adds 6. `lower/qb_redirect.go` stays in F3b.
2. **PAINT.** A pixel that already has the paint colour counts as filled, so it bounds the fill like the border colour (QBasic's own fill does this).
   - PAINT does nothing when the start pixel is off the screen or has the border colour or the paint colour. The last point still moves.
   - The explicit stack is a local Integer array that starts at 256 entries and doubles.
3. **CIRCLE.**
   - The semi-axes are a = CInt(rx) and b = CInt(ry).
   - The outline consists of (i, CInt(b·√(a²−i²)/a)) for i = 0..a and (CInt(a·√(b²−j²)/b), j) for j = 0..b, mirrored into the four quadrants.
     - The outline is 8-connected and always reaches (x ± a, y) and (x, y ± b).
     - a = 0 or b = 0 gives a line. When both are 0, it is one pixel.
     - `Sqr` is the rtlib square root, so Go and wasm agree to the bit.
   - r < 0 raises error 5. A given aspect < 0 raises error 5. Aspect 0 gives a flat line.
   - Angles:
     - An omitted start is 0 and an omitted end is 2π.
     - The arc test runs only when start or end is given.
     - An absolute angle above 2π counts as 2π.
     - Angle 0 also counts as 2π.
   - A radius line runs to (x + CInt(a·cos θ), y − CInt(b·sin θ)).
   - Risk: arcs and radius lines use the host `Atn`, `Cos` and `Sin`. Go and JS can differ in the last bit. That matters only for a pixel exactly on an arc boundary or a radius end exactly at .5, and F4's pixel programs avoid both.
4. **LINE B** draws four edges in this order: top, bottom, left, right. Each edge runs from the first to the second coordinate and has its own style counter starting at 0. Pixel k counts in the order Bresenham visits them from the first point.
5. **Mode 13 entries 16–255** (`__QbDefaultPal`):
   - 16–31 are a grey ramp, 17·(i−16).
   - 32–247 are 9 blocks of 24 hues: blue → magenta → red → yellow → green → cyan, 4 steps each.
     - The brightest channel is 255, 113 or 65 for blocks 0–2, 3–5 and 6–8.
     - The darkest channel is 0, ½ or ¾ of it, by block mod 3.
   - 248–255 are black.
   - `TestQBPalette` pins a few entries.
6. **PALETTE.** A negative rgb, or one above `&H3F3F3F`, raises error 5. Then each component above 63 raises error 5.
7. **The colour value -1.** An explicit colour of -1 counts as omitted: it is the parser's sentinel (§F.3).
8. **Text grid.** SCREEN also sets the text grid that F3b uses:
   - `__qbCellH`;
   - `__qbRows` = h \ cellH;
   - `__qbCols` = w \ 8;
   - the cursor `__qbRow` = `__qbCol` = 1.

   In SCREEN 0, `__qbW`, `__qbH` and `__qbColours` are 0 (CR-F18), so F3b's text code must test `__qbMode`, not the size.

---

### Task F3a: QB screen modes, LINE, CIRCLE, PAINT, PALETTE and the WAIT frame sync

Batch 10. F3b follows in the same batch and edits the same prelude file, so it runs after this task. This task depends on:
- F2: the stub, the `__Pix` intrinsics, `QBCallStmt`, `qbStmtWords` in `parser/qb_gfx.go`, and the flush export;
- F1: `Result.QBFrame` and `Result.PixelHash`.

**Files:**
- Modify:
  - `internal/wasbas/prelude/qbscreen.bas` (rewritten as a whole)
  - `internal/wasbas/parser/qb_gfx.go`
- Create:
  - `internal/wasbas/testdata/conformance/qb_gfx_screen.bas` and `.out`
  - `internal/wasbas/testdata/conformance/qb_gfx_line.bas` and `.out`
  - `internal/wasbas/testdata/conformance/qb_gfx_circle.bas` and `.out`
  - `internal/wasbas/testdata/conformance/qb_gfx_paint.bas` and `.out`
- Test (modify):
  - `internal/wasbas/interp/qbflush_test.go`
  - `internal/wasbas/testdata/sema/qb_gfx.bas`

**Minimal tests (P4b-1 §12).**
- **Four conformance programs** read pixels back with POINT. They print only in SCREEN 0 (CR-F13) and run at L0, L1, L2 and three builds. Between them they cover the modes, their sizes and colour ranges, PSET, PRESET, STEP, rounding, LINE, B, BF, the style mask, CIRCLE, arcs, pie lines and aspect, PAINT, the error 5 rules, and a WAIT.
- **Two Go test functions** cover what stdout cannot show: palette bytes (`TestQBPalette`) and the frame sync (`TestQBWait`).
- **Three sema lines** cover the WAIT forms.
- Nothing is generated. `.pix` files arrive in F4.
- `qb_gfx_screen` ends in SCREEN 0 on purpose. It is one of the two F programs without a `.pix`.

**Tests this task breaks, and how it fixes them:**
- None.
  - `TestQBFlush` (F2) uses SCREEN 13, PSET, SCREEN 0 and ERROR, whose behaviour stays the same.
  - prelude `TestModulesCompile` compiles the new module through F2's `uses` program.
  - `TestCorpusCounts` only grows.
  - No test pins WAIT.

- [ ] **Step 1: Run impact analysis on the symbols this task edits**

```bash
for s in init __QbScreen __QbPSet __QbLine __QbCircle __QbPaint __QbDraw __QbPalette __QbPoint __QbFlush; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
git grep -n "__QbScreen\|__QbPSet\|__QbLine\|__QbCircle\|__QbPaint\|__QbDraw\|__QbPalette\|__QbPoint\|__QbFlush\|^func init" -- internal/wasbas/parser/qb_gfx.go internal/wasbas/builtins internal/wasbas/lower internal/wasbas/sema internal/wasbas/interp internal/wasbas/prelude
```
Expected: one impact report per name.
- **`init`** is ambiguous. Judge only the entry in `parser/qb_gfx.go`.
- **The `__Qb…` names** are BASIC procedures that GitNexus does not index, so they come back not found or `UNKNOWN`. The `git grep` confirms where they are used:
  - `prelude/qbscreen.bas`;
  - the procedure names in `parser/qb_gfx.go`;
  - `qbscreen.__QbPoint` in `builtins/qb.go`;
  - `__QbFlush` in `lower/qb_intrinsics.go`;
  - possibly test files.

  Every signature stays exactly as F2 wrote it, so these callers are unaffected. Go on.
- **HIGH or CRITICAL:** on any such result, stop and report the risk and the caller count. Wait for the coordinator's go.
- **New symbols** (`parseQBWait`, `qbIntIs`, `TestQBPalette`, `TestQBWait`) need no impact check.

- [ ] **Step 2: Write the four conformance programs and their expected output**

The **Derivation** after each `.out` shows how its numbers were worked out by hand. If a case fails later, fix `qbscreen.bas`, not the `.out`. If the derivation itself is wrong, stop and report.

File: `internal/wasbas/testdata/conformance/qb_gfx_screen.bas`
```basic
'$DIALECT: QB
' qb_gfx_screen: SCREEN modes with their sizes and colour ranges, PSET, PRESET, STEP, rounding, POINT and error 5 (P4c F3a)
ON ERROR GOTO Trap
PSET (0, 0), 1
n = POINT(0, 0)
SCREEN 3
SCREEN 1
PSET (319, 199), 3
PSET (320, 0), 3
PSET (1, 1), 4
a$ = STR$(POINT(319, 199)) + STR$(POINT(320, 0)) + STR$(POINT(0, 200)) + STR$(POINT(-1, 0))
SCREEN 2
PSET (639, 199)
PSET (2, 2), 2
b$ = STR$(POINT(639, 199))
PRESET (639, 199)
b$ = b$ + STR$(POINT(639, 199)) + STR$(POINT(640, 199))
SCREEN 7
PSET (0, 0), 16
PSET STEP(0, 0)
c$ = STR$(POINT(160, 100)) + STR$(POINT(319, 199))
SCREEN 9
PSET (639, 349), 14
c$ = c$ + STR$(POINT(639, 349)) + STR$(POINT(0, 350))
SCREEN 12
PSET (639, 479), 15
PSET STEP(-2, -3), 9
PSET STEP(1, 1)
PRESET (639, 479)
c$ = c$ + STR$(POINT(639, 479)) + STR$(POINT(637, 476)) + STR$(POINT(638, 477)) + STR$(POINT(0, 480))
SCREEN 13
PSET (2.5, 3.5), 255
PSET (5, 5), 7
d$ = STR$(POINT(2, 4)) + STR$(POINT(2.5, 3.5)) + STR$(POINT(3, 4)) + STR$(POINT(5, 5))
SCREEN 13
d$ = d$ + STR$(POINT(5, 5)) + STR$(POINT(2, 4))
PSET (0, 0), 256
PSET (0, 0), -2
SCREEN 0
SCREEN 0
PRINT "errors:"; e$
PRINT "mode 1:"; a$
PRINT "mode 2:"; b$
PRINT "modes 7, 9, 12:"; c$
PRINT "mode 13:"; d$
END
Trap:
e$ = e$ + STR$(ERR)
RESUME NEXT
```

File: `internal/wasbas/testdata/conformance/qb_gfx_screen.out`
```text
errors: 5 5 5 5 5 5 5 5
mode 1: 3-1-1-1
mode 2: 1 0-1
modes 7, 9, 12: 15 0 14-1 0 9 15-1
mode 13: 255 255 0 7 0 0
```
Derivation:
- **The eight errors**, in order: PSET in SCREEN 0, POINT in SCREEN 0, `SCREEN 3`, colour 4 in mode 1, colour 2 in mode 2, colour 16 in mode 7, colour 256, colour -2.
- **Mode 7:** the failed PSET does not move the last point, so `PSET STEP(0, 0)` draws the start foreground 15 at the centre (160, 100).
- **Mode 12:** STEP(-2, -3) from (639, 479) gives (637, 476) = 9. STEP(1, 1) gives (638, 477) = 15. PRESET clears (639, 479) to 0.
- **Rounding:** 2.5 rounds to 2 and 3.5 to 4, so both writes and reads use (2, 4). The second `SCREEN 13` starts fresh.

File: `internal/wasbas/testdata/conformance/qb_gfx_line.bas`
```basic
'$DIALECT: QB
' qb_gfx_line: LINE draws Bresenham lines with both ends, B and BF boxes, the style mask, STEP and the last point; WAIT syncs the frame (P4c F3a)
SCREEN 13
Scene
FOR x = 0 TO 6
    FOR y = 0 TO 2
        IF POINT(x, y) = 4 THEN a$ = a$ + STR$(y)
    NEXT
NEXT
b$ = STR$(POINT(9, 10)) + STR$(POINT(10, 10)) + STR$(POINT(11, 10)) + STR$(POINT(20, 10)) + STR$(POINT(21, 10)) + STR$(POINT(10, 14)) + STR$(POINT(10, 15))
FOR x = 30 TO 37
    c$ = c$ + STR$(POINT(x, 0))
NEXT
d$ = STR$(POINT(40, 0)) + STR$(POINT(42, 0)) + STR$(POINT(44, 3)) + STR$(POINT(40, 2)) + STR$(POINT(44, 1)) + STR$(POINT(42, 1)) + STR$(POINT(42, 2))
d$ = d$ + " |" + STR$(POINT(50, 0)) + STR$(POINT(52, 2)) + STR$(POINT(54, 3)) + STR$(POINT(55, 3))
e$ = STR$(POINT(55, 5)) + STR$(POINT(56, 5)) + STR$(POINT(59, 5)) + STR$(POINT(60, 5))
f$ = STR$(POINT(319, 190)) + STR$(POINT(319, 193)) + STR$(POINT(310, 195)) + STR$(POINT(311, 195))
SCREEN 0
PRINT "bresenham:"; a$
PRINT "omitted first point:"; b$
PRINT "style:"; c$
PRINT "boxes:"; d$
PRINT "step:"; e$
PRINT "clipped:"; f$
SCREEN 13
Scene
WAIT &H3DA, 8
END

SUB Scene
    LINE (0, 0)-(6, 2), 4
    LINE (20, 10)-(10, 10), 5
    LINE -(10, 14)
    LINE (30, 0)-(37, 0), 6, , &HCCCC
    LINE (40, 0)-(44, 3), 7, B
    LINE (50, 0)-(54, 3), 8, BF
    LINE STEP(2, 2)-STEP(3, 0), 9
    LINE (300, 190)-(330, 190), 10
    LINE -STEP(-20, 5), 12
    PSET STEP(1, 0), 13
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_gfx_line.out`
```text
bresenham: 0 0 1 1 1 2 2
omitted first point: 0 15 5 5 0 15 0
style: 6 6 0 0 6 6 0 0
boxes: 7 7 7 7 7 0 0 | 8 8 8 0
step: 0 9 9 0
clipped: 10 12 12 13
```
Derivation:
- **Bresenham (0, 0)-(6, 2)** (dx 6, dy -2, start error 4) visits (0,0) (1,0) (2,1) (3,1) (4,1) (5,2) (6,2).
- **Omitted first point:** `LINE -(10, 14)` starts at the last point (10, 10) and paints it 15, the foreground.
- **Style:** `&HCCCC` is 1100110011001100, so pixels k = 0, 1, 4 and 5 are drawn.
- **B** outlines (40..44, 0..3). **BF** fills (50..54, 0..3) and leaves the last point at (54, 3).
- **STEP:** the first point is (54, 3) + (2, 2) = (56, 5). The second is relative to the first: (59, 5).
- **Clipped line:** the line from (330, 190) to (310, 195) (dx 20, dy -5, error 15) visits (320,193), (319,193), …, (311,195), (310,195), so (319, 190) keeps 10. `PSET STEP(1, 0)` paints (311, 195) 13.

File: `internal/wasbas/testdata/conformance/qb_gfx_circle.bas`
```basic
'$DIALECT: QB
' qb_gfx_circle: CIRCLE with the default aspect of modes 13, 2 and 9, arcs, negative angles with radius lines, a given aspect, STEP and radius 0 (P4c F3a)
ON ERROR GOTO Trap
SCREEN 13
CIRCLE (160, 100), 50, 1
a$ = STR$(POINT(210, 100)) + STR$(POINT(110, 100)) + STR$(POINT(160, 58)) + STR$(POINT(160, 142)) + STR$(POINT(160, 59)) + STR$(POINT(211, 100))
CIRCLE (10, 10), -1
CIRCLE (10, 10), 5, 1, , , -1
SCREEN 2
CIRCLE (320, 100), 60, 1
a$ = a$ + " |" + STR$(POINT(380, 100)) + STR$(POINT(320, 75)) + STR$(POINT(320, 76))
SCREEN 9
CIRCLE (320, 175), 48, 14
a$ = a$ + " |" + STR$(POINT(368, 175)) + STR$(POINT(320, 140)) + STR$(POINT(320, 141))
SCREEN 12
Scene
b$ = STR$(POINT(110, 100)) + STR$(POINT(90, 100)) + STR$(POINT(100, 90)) + STR$(POINT(100, 110)) + STR$(POINT(106, 92)) + STR$(POINT(109, 100)) + STR$(POINT(100, 100))
c$ = STR$(POINT(220, 100)) + STR$(POINT(200, 80)) + STR$(POINT(212, 84)) + STR$(POINT(188, 84)) + STR$(POINT(212, 116)) + STR$(POINT(180, 100))
d$ = STR$(POINT(300, 90)) + STR$(POINT(290, 100)) + STR$(POINT(288, 84)) + STR$(POINT(312, 84)) + STR$(POINT(310, 100)) + STR$(POINT(300, 110))
f$ = STR$(POINT(420, 100)) + STR$(POINT(400, 90)) + STR$(POINT(400, 89)) + STR$(POINT(412, 92)) + STR$(POINT(400, 80)) + STR$(POINT(500, 100)) + STR$(POINT(501, 100))
SCREEN 0
PRINT "default aspect:"; a$
PRINT "errors:"; e$
PRINT "circle:"; b$
PRINT "arc:"; c$
PRINT "pie:"; d$
PRINT "aspect, step, radius 0:"; f$
SCREEN 12
Scene
END

Trap:
e$ = e$ + STR$(ERR)
RESUME NEXT

SUB Scene
    CIRCLE (100, 100), 10, 2
    CIRCLE (200, 100), 20, 3, 0, 1.5708
    CIRCLE (300, 100), 20, 4, -1.5708, -3.1416
    CIRCLE (400, 100), 20, 5, , , .5
    CIRCLE STEP(100, 0), 0, 6
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_gfx_circle.out`
```text
default aspect: 1 1 1 1 0 0 | 1 1 0 | 14 14 0
errors: 5 5
circle: 2 2 2 2 2 0 0
arc: 3 3 3 0 0 0
pie: 4 4 4 0 0 0
aspect, step, radius 0: 5 5 0 5 0 6 0
```
Derivation:
- **Mode 13:** the aspect is 800/960, so a = 50 and b = CInt(41.67) = 42. Column 0 gets row 42. Row 41 gets column CInt(50·√83/42) = 11, so (0, 41), which is (160, 59), stays 0.
- **Mode 2:** a = 60 and b = 25. Row 24 gets column CInt(60·7/25) = 17, so (320, 76) is 0.
- **Mode 9:** a = 48 and b = 35. Row 34 gets column CInt(48·√69/35) = 11, so (320, 141) is 0.
- **Mode 12:** the aspect is 1.
  - Circle r 10: column 6 gives row 8, so (106, 92) is drawn. Rows 0–3 give column 10 and column 9 gives row 4, so (109, 100) is 0.
  - Arc from 0 to 1.5708: (12, 16) lies at angle 0.93, inside the arc. (−12, 16) at 2.21, (12, −16) at 5.36 and (−20, 0) at π lie outside.
  - Pie: the radius ends are (300, 80) and (280, 100), and (−12, 16) lies on the arc from 1.5708 to 3.1416.
  - Aspect .5: a = 20, b = 10, and column 12 gives row 8.
  - STEP: (400, 100) + (100, 0), with radius 0, draws one pixel.

File: `internal/wasbas/testdata/conformance/qb_gfx_paint.bas`
```basic
'$DIALECT: QB
' qb_gfx_paint: PAINT fills 4-connected regions up to the border colour (default: the paint colour) and stops at its own colour; PALETTE keeps the indexes POINT reads (P4c F3a)
ON ERROR GOTO Trap
PALETTE 1, 0
SCREEN 13
Scene
a$ = STR$(POINT(20, 20)) + STR$(POINT(11, 11)) + STR$(POINT(29, 29)) + STR$(POINT(10, 20)) + STR$(POINT(9, 20)) + STR$(POINT(31, 20))
b$ = STR$(POINT(41, 11)) + STR$(POINT(49, 29)) + STR$(POINT(50, 20)) + STR$(POINT(51, 11)) + STR$(POINT(59, 29)) + STR$(POINT(61, 20))
c$ = STR$(POINT(70, 20)) + STR$(POINT(71, 11)) + STR$(POINT(79, 29)) + STR$(POINT(80, 20)) + STR$(POINT(81, 20)) + STR$(POINT(89, 29))
d$ = STR$(POINT(120, 20)) + STR$(POINT(120, 13)) + STR$(POINT(120, 12)) + STR$(POINT(120, 11)) + STR$(POINT(129, 16)) + STR$(POINT(129, 20)) + STR$(POINT(131, 20))
PALETTE 256, 0
PALETTE 1, &H400000
PALETTE 1, -1
PAINT (5, 5), 256
PALETTE
SCREEN 0
PRINT "box:"; a$
PRINT "two halves:"; b$
PRINT "border start, own-colour wall:"; c$
PRINT "ellipse:"; d$
PRINT "errors:"; e$
SCREEN 13
Scene
END

Trap:
e$ = e$ + STR$(ERR)
RESUME NEXT

SUB Scene
    LINE (10, 10)-(30, 30), 4, B
    PAINT (20, 20), 2, 4
    LINE (40, 10)-(60, 30), 5, B
    LINE (50, 10)-(50, 30), 5
    PAINT (45, 20), 5
    PAINT STEP(10, 0), 6, 5
    LINE (70, 10)-(90, 30), 7, B
    PAINT (70, 20), 9, 7
    LINE (80, 11)-(80, 29), 3
    PAINT (75, 20), 3, 7
    CIRCLE (120, 20), 10, 8
    PAINT (120, 20), 10, 8
    PALETTE 2, &H3F0010
    PALETTE 6, &H0F2A3F
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_gfx_paint.out`
```text
box: 2 2 2 4 0 0
two halves: 5 5 5 6 6 0
border start, own-colour wall: 7 3 3 3 0 0
ellipse: 10 10 8 0 8 10 0
errors: 5 5 5 5 5
```
Derivation:
- **Box:** the inside of the box is 11..29 on both axes.
- **Two halves:** the left PAINT uses the default border, which is the paint colour 5. STEP(10, 0) from the last point (45, 20) reaches (55, 20) in the right half.
- **Border start:** `PAINT (70, 20)` starts on the border, so nothing happens.
- **Own-colour wall:** the wall of colour 3 at x = 80 stops the fill in colour 3, so the right part stays 0 (CR-F19).
- **Ellipse:** a = 10 and b = 8. The first quadrant of the outline is (0,8) (1,8) (2,8) (3,8) (4,7) (5,7) (6,6) (7,6) (8,5) (9,4) (9,3) (10,2) (10,1) (10,0). It is 8-connected and closed, so the 4-connected fill cannot leak.
- **The five errors:** PALETTE in SCREEN 0, attr 256, `&H400000` above `&H3F3F3F`, -1, and PAINT colour 256.

- [ ] **Step 3: Write the Go tests and the sema lines**

Edit: `internal/wasbas/interp/qbflush_test.go`
Old:
```go
			t.Errorf("run %d: stop %s error %+v hash %q internal %q", i, r.Stop, r.Error, r.PixelHash, r.Internal)
		}
	}
}
```
New:
```go
			t.Errorf("run %d: stop %s error %+v hash %q internal %q", i, r.Stop, r.Error, r.PixelHash, r.Internal)
		}
	}
}

// TestQBPalette checks what POINT cannot read back (P4c F.2, CR-F19): the
// default palettes of modes 1 and 13, the 6-bit PALETTE conversion, PALETTE
// without arguments, and black entries beyond the mode's colour count.
func TestQBPalette(t *testing.T) {
	progs := []struct {
		src  string
		want map[int]string // palette entry: R, G, B
	}{
		{joinLines("'$DIALECT: QB", "SCREEN 1", "PALETTE 2, &H3F0010", "PSET (0, 0), 2"),
			map[int]string{1: "\x55\xff\xff", 2: "\x41\x00\xff", 3: "\xff\xff\xff", 4: "\x00\x00\x00"}},
		{joinLines("'$DIALECT: QB", "SCREEN 13", "PALETTE 3, 0", "PALETTE", "PSET (0, 0), 40"),
			map[int]string{3: "\x00\xaa\xaa", 15: "\xff\xff\xff", 20: "\x44\x44\x44", 33: "\x3f\x00\xff", 40: "\xff\x00\x00", 128: "\x38\x38\x71", 248: "\x00\x00\x00"}},
	}
	for _, p := range progs {
		for i, r := range mediaRuns(t, p.src, Options{}) {
			if r.Stop != StopDone || len(r.QBFrame.Pal) != 768 {
				t.Errorf("run %d: stop %s, %d palette bytes, internal %q", i, r.Stop, len(r.QBFrame.Pal), r.Internal)
				continue
			}
			for e, rgb := range p.want {
				if got := string(r.QBFrame.Pal[3*e : 3*e+3]); got != rgb {
					t.Errorf("run %d: palette entry %d = % x, want % x", i, e, got, rgb)
				}
			}
		}
	}
}

// TestQBWait checks the frame sync WAIT &H3DA, 8 (CR-F18): it presents the
// frame and counts toward the frame limit like Flip, and WAIT &H3DA, 8, 8
// returns at once, so the classic pair costs one frame.
func TestQBWait(t *testing.T) {
	src := joinLines("'$DIALECT: QB", "SCREEN 13", "FOR i = 1 TO 9", "PSET (i, 0), 4", "WAIT &H3DA, 8, 8", "WAIT &H3DA, 8", "NEXT")
	for i, r := range mediaRuns(t, src, Options{MaxFrames: 3}) {
		if r.Stop != StopFrameLimit || r.Commands["wb_gfx.flip"] != 4 || r.Commands["wb_gfx.qb_present"] != 4 {
			t.Errorf("run %d: stop %s flips %d presents %d internal %q", i, r.Stop, r.Commands["wb_gfx.flip"], r.Commands["wb_gfx.qb_present"], r.Internal)
			continue
		}
		if p := r.QBFrame.Pix; len(p) != 64000 || p[4] != 4 || p[5] != 0 {
			t.Errorf("run %d: the last frame does not end at x = 4", i)
		}
	}
}
```

Edit: `internal/wasbas/testdata/sema/qb_gfx.bas`
Old:
```basic
n = POINT(1, 2)
```
New:
```basic
n = POINT(1, 2)
WAIT &H3DA, 8, 8
WAIT &H3DA, 1 ' expect: WB4101 @18:1
WAIT 986 + 0, 8 ' expect: WB4101 @19:1
```

- [ ] **Step 4: Run the tests and see them fail**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_gfx' -count=1
go test ./internal/wasbas/interp -run '(?i)(TestQBFlush|TestQBPalette|TestQBWait)' -count=1
go test ./internal/wasbas/sema -run TestExpect -count=1
```
Expected: FAIL in all three packages.
- **conformance:** all four `qb_gfx_*` cases fail.
  - The F2 stub knows only SCREEN 13 and raises error 5 for LINE, CIRCLE, PAINT and PALETTE.
  - `qb_gfx_line` stops with an unexpected runtime error 5. The others print different lines.
- **interp:**
  - `TestQBPalette` fails with `stop error` because `SCREEN 1` raises 5.
  - `TestQBWait` fails with `sema errors` because WAIT is still WB4101.
  - `TestQBFlush` passes.
- **sema:** `TestExpect` reports an unexpected WB4101 at `qb_gfx.bas` line 17.

- [ ] **Step 5: Rewrite the qbscreen prelude module**

File: `internal/wasbas/prelude/qbscreen.bas`
```basic
' qbscreen.bas: the QB graphics screen of the prelude (P4c Part F, F.2,
' CR-F18, CR-F19). The parser turns the QB graphics statements into calls of
' these procedures (ast.QBCallStmt), the QB builtin Point calls __QbPoint, and
' the export wb_qb_flush calls __QbFlush once after the run. The framebuffer
' and the palette are Strings: one unit per pixel (a palette index) and three
' units (R, G, B, 0-255) for each of the 256 palette entries. F3a: SCREEN,
' PSET, PRESET, LINE, CIRCLE, PAINT, PALETTE, POINT and the frame sync WAIT;
' F3b adds DRAW and the text of the graphics modes. The file is modern BASIC:
' every procedure is Private and uses only __Raise, the __Pix intrinsics and
' modern builtins.

' The screen state. In SCREEN 0, __qbMode, __qbW, __qbH and __qbColours are 0,
' so the fast paths of PSET and POINT need no mode test of their own.
' __qbCellH, __qbRows, __qbCols, __qbRow and __qbCol are the text grid and
' the text cursor of the graphics modes (F3b).
Private __qbMode As Integer
Private __qbW As Integer
Private __qbH As Integer
Private __qbColours As Integer
Private __qbPix As String
Private __qbPal As String
Private __qbDirty As Boolean
Private __qbFore As Integer
Private __qbBack As Integer
Private __qbLastX As Integer
Private __qbLastY As Integer
Private __qbCellH As Integer
Private __qbRows As Integer
Private __qbCols As Integer
Private __qbRow As Integer
Private __qbCol As Integer

' SCREEN m: 0 is the text console; 1, 2, 7, 9, 12 and 13 are the graphics
' modes of F.2. Any other mode raises error 5. SCREEN 0 after a graphics mode
' hides the QB screen; SCREEN 0 in SCREEN 0 does nothing.
Private Sub __QbScreen(m As Integer)
    Select Case m
        Case 0
            If __qbMode <> 0 Then
                __qbMode = 0
                __qbW = 0
                __qbH = 0
                __qbColours = 0
                __qbDirty = False
                __PixPresent("", 0, 0, "")
            End If
        Case 1
            __QbSetMode(1, 320, 200, 4, 3, 8)
        Case 2
            __QbSetMode(2, 640, 200, 2, 1, 8)
        Case 7
            __QbSetMode(7, 320, 200, 16, 15, 8)
        Case 9
            __QbSetMode(9, 640, 350, 16, 15, 14)
        Case 12
            __QbSetMode(12, 640, 480, 16, 15, 16)
        Case 13
            __QbSetMode(13, 320, 200, 256, 15, 8)
        Case Else
            __Raise(5)
    End Select
End Sub

' __QbSetMode starts a graphics mode fresh, even when it is the current one:
' every pixel 0, the default palette, the start foreground, background 0,
' the text cursor at row 1, column 1 and the last point in the middle. The
' pixel and palette Strings are reused when their size fits.
Private Sub __QbSetMode(m As Integer, w As Integer, h As Integer, colours As Integer, fore As Integer, cellH As Integer)
    __qbMode = m
    __qbW = w
    __qbH = h
    __qbColours = colours
    __qbCellH = cellH
    __qbRows = h \ cellH
    __qbCols = w \ 8
    If Len(__qbPix) = w * h Then
        __PixFill(__qbPix, 0, w * h, 0)
    Else
        __qbPix = __PixNew(w * h)
    End If
    If Len(__qbPal) <> 768 Then __qbPal = __PixNew(768)
    __QbDefaultPal()
    __qbFore = fore
    __qbBack = 0
    __qbRow = 1
    __qbCol = 1
    __qbLastX = w \ 2
    __qbLastY = h \ 2
    __qbDirty = True
End Sub

' __QbDefaultPal sets the default palette of the current mode (CR-F19). Mode
' 1 is black, 55FFFF, FF55FF, FFFFFF; mode 2 is black, FFFFFF; modes 7, 9, 12
' and 13 start with the 16 CGA colours. Mode 13 adds a grey ramp (16-31) and
' a hue table (32-247): 9 blocks of 24 hues (blue, magenta, red, yellow,
' green, cyan, 4 steps each). The block sets the highest channel (255, 113,
' 65 for blocks 0-2, 3-5, 6-8) and the lowest (0, 1/2 or 3/4 of it, by block
' mod 3). All other entries are black.
Private Sub __QbDefaultPal()
    __PixFill(__qbPal, 0, 768, 0)
    If __qbMode = 1 Then
        __QbRgb(1, 85, 255, 255)
        __QbRgb(2, 255, 85, 255)
        __QbRgb(3, 255, 255, 255)
        Exit Sub
    End If
    If __qbMode = 2 Then
        __QbRgb(1, 255, 255, 255)
        Exit Sub
    End If
    Dim i As Integer, hi As Integer, g As Integer
    For i = 0 To 15
        hi = (i \ 8) * 85
        g = ((i \ 2) Mod 2) * 170 + hi
        If i = 6 Then g = 85
        __QbRgb(i, ((i \ 4) Mod 2) * 170 + hi, g, (i Mod 2) * 170 + hi)
    Next
    If __qbMode <> 13 Then Exit Sub
    For i = 16 To 31
        __QbRgb(i, (i - 16) * 17, (i - 16) * 17, (i - 16) * 17)
    Next
    Dim blk As Integer, h As Integer, f As Integer, lo As Integer, up As Integer, dn As Integer
    For i = 32 To 247
        blk = (i - 32) \ 24
        h = (i - 32) Mod 24
        f = h Mod 4
        hi = 255
        If blk >= 3 Then hi = 113
        If blk >= 6 Then hi = 65
        lo = 0
        If blk Mod 3 = 1 Then lo = hi \ 2
        If blk Mod 3 = 2 Then lo = (hi * 3) \ 4
        up = lo + ((hi - lo) * f) \ 4
        dn = hi - ((hi - lo) * f) \ 4
        Select Case h \ 4
            Case 0
                __QbRgb(i, up, lo, hi)
            Case 1
                __QbRgb(i, hi, lo, dn)
            Case 2
                __QbRgb(i, hi, up, lo)
            Case 3
                __QbRgb(i, dn, hi, lo)
            Case 4
                __QbRgb(i, lo, hi, up)
            Case Else
                __QbRgb(i, lo, dn, hi)
        End Select
    Next
End Sub

' __QbRgb sets palette entry i to r, g, b (0-255).
Private Sub __QbRgb(i As Integer, r As Integer, g As Integer, b As Integer)
    __PixSet(__qbPal, 3 * i, r)
    __PixSet(__qbPal, 3 * i + 1, g)
    __PixSet(__qbPal, 3 * i + 2, b)
End Sub

' __QbInk is the colour c, or dflt when c is -1 (omitted). In SCREEN 0 and
' for a colour outside 0 to the colour count - 1 it raises error 5.
Private Function __QbInk(c As Integer, dflt As Integer) As Integer
    If __qbMode = 0 Then __Raise(5)
    If c = -1 Then Return dflt
    If c < 0 OrElse c >= __qbColours Then __Raise(5)
    Return c
End Function

' PSET and PRESET [STEP](x, y)[, c], the hot path of pixel demos (CR-F18).
' Flags: 1 STEP, 2 PRESET (an omitted colour is the background). Without
' flags and with a colour in range it costs two roundings, three tests, two
' stores of the last point, four bound tests and one store; STEP, PRESET, an
' omitted or bad colour and SCREEN 0 (where __qbColours is 0) take the slow
' branch. No call, no loop, no allocation.
Private Sub __QbPSet(x As Single, y As Single, c As Integer, flags As Integer)
    Dim px As Integer = CInt(x)
    Dim py As Integer = CInt(y)
    Dim col As Integer = c
    If flags <> 0 OrElse col < 0 OrElse col >= __qbColours Then
        If __qbMode = 0 Then __Raise(5)
        If (flags And 1) <> 0 Then
            px = px + __qbLastX
            py = py + __qbLastY
        End If
        If (flags And 2) <> 0 Then
            col = __QbInk(c, __qbBack)
        Else
            col = __QbInk(c, __qbFore)
        End If
    End If
    __qbLastX = px
    __qbLastY = py
    If px >= 0 AndAlso px < __qbW AndAlso py >= 0 AndAlso py < __qbH Then
        __PixSet(__qbPix, py * __qbW + px, col)
        __qbDirty = True
    End If
End Sub

' __QbPlot sets one pixel; pixels outside the screen are clipped.
Private Sub __QbPlot(x As Integer, y As Integer, col As Integer)
    If x >= 0 AndAlso x < __qbW AndAlso y >= 0 AndAlso y < __qbH Then
        __PixSet(__qbPix, y * __qbW + x, col)
        __qbDirty = True
    End If
End Sub

' LINE [[STEP](x1, y1)]-[STEP](x2, y2)[, [c][, [B|BF][, style]]]. Flags: 1 the
' first point is omitted (the last point is used), 2 STEP on the first point
' (relative to the last point), 4 STEP on the second point (relative to the
' first). box: 0 a line, 1 B (four edges, each with its own style counter,
' CR-F19), 2 BF (filled, no style). style -1 (omitted) is solid. The second
' point becomes the last point.
Private Sub __QbLine(x1 As Single, y1 As Single, x2 As Single, y2 As Single, c As Integer, box As Integer, style As Integer, flags As Integer)
    If __qbMode = 0 Then __Raise(5)
    Dim fx As Integer = __qbLastX
    Dim fy As Integer = __qbLastY
    If (flags And 1) = 0 Then
        fx = CInt(x1)
        fy = CInt(y1)
        If (flags And 2) <> 0 Then
            fx = fx + __qbLastX
            fy = fy + __qbLastY
        End If
    End If
    Dim tx As Integer = CInt(x2)
    Dim ty As Integer = CInt(y2)
    If (flags And 4) <> 0 Then
        tx = tx + fx
        ty = ty + fy
    End If
    Dim col As Integer = __QbInk(c, __qbFore)
    Dim st As Integer = style And 65535
    __qbLastX = tx
    __qbLastY = ty
    Select Case box
        Case 1
            __QbSeg(fx, fy, tx, fy, col, st)
            __QbSeg(fx, ty, tx, ty, col, st)
            __QbSeg(fx, fy, fx, ty, col, st)
            __QbSeg(tx, fy, tx, ty, col, st)
        Case 2
            __QbBox(fx, fy, tx, ty, col)
        Case Else
            __QbSeg(fx, fy, tx, ty, col, st)
    End Select
End Sub

' __QbSeg draws the integer Bresenham line from (x1, y1) to (x2, y2), both
' ends included. Pixel k, counted from the first point, is drawn when bit
' 15 - (k Mod 16) of st is set; 65535 is solid.
Private Sub __QbSeg(x1 As Integer, y1 As Integer, x2 As Integer, y2 As Integer, col As Integer, st As Integer)
    Dim dx As Integer = Abs(x2 - x1)
    Dim dy As Integer = -Abs(y2 - y1)
    Dim sx As Integer = 1
    Dim sy As Integer = 1
    If x2 < x1 Then sx = -1
    If y2 < y1 Then sy = -1
    Dim e As Integer = dx + dy
    Dim e2 As Integer
    Dim bit As Integer = 32768
    Dim x As Integer = x1
    Dim y As Integer = y1
    Do
        If (st And bit) <> 0 Then __QbPlot(x, y, col)
        If x = x2 AndAlso y = y2 Then Exit Do
        e2 = 2 * e
        If e2 >= dy Then
            e = e + dy
            x = x + sx
        End If
        If e2 <= dx Then
            e = e + dx
            y = y + sy
        End If
        bit = bit \ 2
        If bit = 0 Then bit = 32768
    Loop
End Sub

' __QbBox fills the rectangle between two corners, clipped to the screen.
Private Sub __QbBox(x1 As Integer, y1 As Integer, x2 As Integer, y2 As Integer, col As Integer)
    Dim lx As Integer = Max(Min(x1, x2), 0)
    Dim hx As Integer = Min(Max(x1, x2), __qbW - 1)
    Dim ly As Integer = Max(Min(y1, y2), 0)
    Dim hy As Integer = Min(Max(y1, y2), __qbH - 1)
    If lx > hx OrElse ly > hy Then Exit Sub
    Dim y As Integer
    For y = ly To hy
        __PixFill(__qbPix, y * __qbW + lx, hx - lx + 1, col)
    Next
    __qbDirty = True
End Sub

' CIRCLE [STEP](x, y), r[, [c][, [start][, [end][, aspect]]]]. Flags: 1 STEP,
' 2 start given, 4 end given, 8 aspect given. The default aspect is
' (4/3)(h/w) (CR-F16). The outline (CR-F19) has the semi-axes a = CInt(rx)
' and b = CInt(ry): for each column i in 0..a the row CInt(b * Sqr(a^2 - i^2)
' / a), and for each row j in 0..b the column CInt(a * Sqr(b^2 - j^2) / b),
' mirrored into the four quadrants. Angles are radians, counter-clockwise
' with y up; a negative angle also draws a radius line. The centre becomes
' the last point.
Private Sub __QbCircle(x As Single, y As Single, r As Single, c As Integer, startAngle As Single, endAngle As Single, aspect As Single, flags As Integer)
    If __qbMode = 0 Then __Raise(5)
    Dim cx As Integer = CInt(x)
    Dim cy As Integer = CInt(y)
    If (flags And 1) <> 0 Then
        cx = cx + __qbLastX
        cy = cy + __qbLastY
    End If
    Dim col As Integer = __QbInk(c, __qbFore)
    If r < 0 Then __Raise(5)
    Dim asp As Double = (4 * __qbH) / (3 * __qbW)
    If (flags And 8) <> 0 Then
        If aspect < 0 Then __Raise(5)
        asp = aspect
    End If
    Dim rx As Double = r
    Dim ry As Double = r
    If asp < 1 Then
        ry = r * asp
    Else
        rx = r / asp
    End If
    Dim a As Integer = CInt(rx)
    Dim b As Integer = CInt(ry)
    __qbLastX = cx
    __qbLastY = cy
    Dim twoPi As Double = 6.283185307179586
    Dim s As Double = 0
    Dim e As Double = twoPi
    If (flags And 2) <> 0 Then s = startAngle
    If (flags And 4) <> 0 Then e = endAngle
    Dim arc As Boolean = (flags And 6) <> 0
    Dim sLine As Boolean = s < 0
    Dim eLine As Boolean = e < 0
    s = Abs(s)
    e = Abs(e)
    If s > twoPi Then s = twoPi
    If e > twoPi Then e = twoPi
    Dim i As Integer, j As Integer
    For i = 0 To a
        j = b
        If a > 0 Then j = CInt(b * Sqr(CDbl(a) * a - CDbl(i) * i) / a)
        __QbArc4(cx, cy, i, j, col, arc, s, e)
    Next
    For j = 0 To b
        i = a
        If b > 0 Then i = CInt(a * Sqr(CDbl(b) * b - CDbl(j) * j) / b)
        __QbArc4(cx, cy, i, j, col, arc, s, e)
    Next
    If sLine Then __QbSeg(cx, cy, cx + CInt(a * Cos(s)), cy - CInt(b * Sin(s)), col, 65535)
    If eLine Then __QbSeg(cx, cy, cx + CInt(a * Cos(e)), cy - CInt(b * Sin(e)), col, 65535)
End Sub

' __QbArc4 plots the four mirror points (+-i, +-j) of the outline around
' (cx, cy), j pointing up; with arc only those on the arc from s to e.
Private Sub __QbArc4(cx As Integer, cy As Integer, i As Integer, j As Integer, col As Integer, arc As Boolean, s As Double, e As Double)
    If Not arc Then
        __QbPlot(cx + i, cy - j, col)
        __QbPlot(cx - i, cy - j, col)
        __QbPlot(cx + i, cy + j, col)
        __QbPlot(cx - i, cy + j, col)
        Exit Sub
    End If
    If __QbInArc(__QbAngle(i, j), s, e) Then __QbPlot(cx + i, cy - j, col)
    If __QbInArc(__QbAngle(-i, j), s, e) Then __QbPlot(cx - i, cy - j, col)
    If __QbInArc(__QbAngle(i, -j), s, e) Then __QbPlot(cx + i, cy + j, col)
    If __QbInArc(__QbAngle(-i, -j), s, e) Then __QbPlot(cx - i, cy + j, col)
End Sub

' __QbAngle is the angle of (dx, dy) in [0, 2 pi), counter-clockwise from the
' positive x axis with dy pointing up; (0, 0) is 0.
Private Function __QbAngle(dx As Integer, dy As Integer) As Double
    If dx = 0 Then
        If dy > 0 Then Return 1.5707963267948966
        If dy < 0 Then Return 4.71238898038469
        Return 0
    End If
    Dim t As Double = Atn(CDbl(dy) / dx)
    If dx < 0 Then Return t + 3.141592653589793
    If dy < 0 Then Return t + 6.283185307179586
    Return t
End Function

' __QbInArc reports whether the angle t (0 <= t < 2 pi) lies on the arc that
' runs counter-clockwise from s to e (both 0..2 pi). Angle 0 also counts as
' 2 pi, so an arc that ends at 2 pi includes it.
Private Function __QbInArc(t As Double, s As Double, e As Double) As Boolean
    If s > e Then Return t >= s OrElse t <= e
    Return (t >= s AndAlso t <= e) OrElse (t = 0 AndAlso e >= 6.283185307179586)
End Function

' PAINT [STEP](x, y)[, [c][, border]]. Flags: 1 STEP. It fills the 4-connected
' region around the point whose pixels have neither the border colour
' (default: the paint colour) nor the paint colour (CR-F19), with an explicit
' stack of pixel indexes. Nothing happens when the start pixel is off the
' screen or has one of these colours. The point becomes the last point.
Private Sub __QbPaint(x As Single, y As Single, c As Integer, border As Integer, flags As Integer)
    If __qbMode = 0 Then __Raise(5)
    Dim px As Integer = CInt(x)
    Dim py As Integer = CInt(y)
    If (flags And 1) <> 0 Then
        px = px + __qbLastX
        py = py + __qbLastY
    End If
    Dim col As Integer = __QbInk(c, __qbFore)
    Dim bd As Integer = __QbInk(border, col)
    __qbLastX = px
    __qbLastY = py
    If px < 0 OrElse px >= __qbW OrElse py < 0 OrElse py >= __qbH Then Exit Sub
    Dim w As Integer = __qbW
    Dim total As Integer = w * __qbH
    Dim p As Integer = py * w + px
    Dim v As Integer = __PixGet(__qbPix, p)
    If v = bd OrElse v = col Then Exit Sub
    Dim stk() As Integer
    Dim cap As Integer = 256
    ReDim stk(cap - 1)
    stk(0) = p
    Dim n As Integer = 1
    __PixSet(__qbPix, p, col)
    Dim q As Integer, k As Integer
    Do While n > 0
        n = n - 1
        p = stk(n)
        For k = 0 To 3
            q = -1
            Select Case k
                Case 0
                    If p Mod w > 0 Then q = p - 1
                Case 1
                    If p Mod w < w - 1 Then q = p + 1
                Case 2
                    If p >= w Then q = p - w
                Case Else
                    If p + w < total Then q = p + w
            End Select
            If q >= 0 Then
                v = __PixGet(__qbPix, q)
                If v <> bd AndAlso v <> col Then
                    __PixSet(__qbPix, q, col)
                    If n = cap Then
                        cap = cap * 2
                        ReDim Preserve stk(cap - 1)
                    End If
                    stk(n) = q
                    n = n + 1
                End If
            End If
        Next
    Loop
    __qbDirty = True
End Sub

' DRAW s: F3b replaces this stub with the command list of section 4.8.
Private Sub __QbDraw(s As String)
    __Raise(5)
End Sub

' PALETTE attr, rgb sets one entry from &H00BBGGRR with 6-bit components;
' each becomes v * 4 + v \ 16 (0-63 to 0-255). PALETTE without arguments
' (flags 1) restores the mode's default palette. attr must lie in 0 to the
' colour count - 1 and rgb in 0 to &H3F3F3F with no component above 63,
' otherwise error 5. The pixels keep their indexes and change colour.
Private Sub __QbPalette(attr As Integer, colour As Integer, flags As Integer)
    If __qbMode = 0 Then __Raise(5)
    If (flags And 1) <> 0 Then
        __QbDefaultPal()
        __qbDirty = True
        Exit Sub
    End If
    If attr < 0 OrElse attr >= __qbColours Then __Raise(5)
    If colour < 0 OrElse colour > &H3F3F3F Then __Raise(5)
    Dim r As Integer = colour Mod 256
    Dim g As Integer = (colour \ 256) Mod 256
    Dim b As Integer = colour \ 65536
    If r > 63 OrElse g > 63 Then __Raise(5)
    __QbRgb(attr, r * 4 + r \ 16, g * 4 + g \ 16, b * 4 + b \ 16)
    __qbDirty = True
End Sub

' POINT(x, y): the palette index of the pixel, or -1 outside the screen. In
' SCREEN 0 __qbW is 0, so every point takes the branch that raises error 5.
Private Function __QbPoint(x As Single, y As Single) As Integer
    Dim px As Integer = CInt(x)
    Dim py As Integer = CInt(y)
    If px < 0 OrElse px >= __qbW OrElse py < 0 OrElse py >= __qbH Then
        If __qbMode = 0 Then __Raise(5)
        Return -1
    End If
    Return __PixGet(__qbPix, py * __qbW + px)
End Function

' WAIT &H3DA, 8[, x] is the frame sync of QB demos (CR-F18): it shows the
' frame now and waits for the next display frame with Flip, which counts
' toward the frame limit. With bit 3 of x set (the first line of the classic
' pair WAIT &H3DA, 8, 8 / WAIT &H3DA, 8) it returns at once, so the pair
' costs one frame.
Private Sub __QbWait(x As Integer)
    If (x And 8) <> 0 Then Exit Sub
    __QbFlush()
    Flip
End Sub

' The export wb_qb_flush calls this once after the run, and WAIT calls it
' before each frame: it shows the frame when something changed since the
' last present. It has no loop and calls only __PixPresent, so it uses no
' fuel and never suspends.
Private Sub __QbFlush()
    If __qbDirty AndAlso __qbMode <> 0 Then
        __qbDirty = False
        __PixPresent(__qbPix, __qbW, __qbH, __qbPal)
    End If
End Sub
```

- [ ] **Step 6: Parse the WAIT frame sync**

Edit: `internal/wasbas/parser/qb_gfx.go`
Old:
```go
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)
```
New:
```go
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/qbwords"
)
```

Edit: `internal/wasbas/parser/qb_gfx.go`
Old:
```go
	qbStmtWords["palette"] = parseQBPalette
}
```
New:
```go
	qbStmtWords["palette"] = parseQBPalette
	qbStmtWords["wait"] = parseQBWait // only the frame sync WAIT &H3DA, 8 (CR-F18)
}
```

Edit: `internal/wasbas/parser/qb_gfx.go`
Old:
```go
	rgb := p.parseExpr()
	return p.qbCall(t, "qbscreen", "__QbPalette", ast.QBNeedScreen, []ast.Expr{attr, rgb, qbConst(t, 0)})
}
```
New:
```go
	rgb := p.parseExpr()
	return p.qbCall(t, "qbscreen", "__QbPalette", ast.QBNeedScreen, []ast.Expr{attr, rgb, qbConst(t, 0)})
}

// parseQBWait parses WAIT &H3DA, 8[, x], the VGA vertical-retrace idiom, as a
// frame sync (CR-F18): a call of qbscreen.__QbWait(x), x 0 when omitted. The
// port and the mask must be these integer literals in any spelling (986 is
// &H3DA). Every other WAIT form keeps its qbwords entry (WB4101).
func parseQBWait(p *parser) ast.Stmt {
	t := p.cur()
	if qbIntIs(p.peekTok(1), 0x3DA) && p.peekTok(2).Kind == lexer.COMMA && qbIntIs(p.peekTok(3), 8) {
		for i := 0; i < 4; i++ {
			p.next()
		}
		if p.kind() == lexer.COMMA || p.isEOS() {
			var x ast.Expr
			if p.got(lexer.COMMA) {
				x = p.parseExpr()
			}
			return p.qbCall(t, "qbscreen", "__QbWait", ast.QBNeedScreen, []ast.Expr{qbOr(x, t, 0)})
		}
	}
	w, _ := qbwords.Statement("wait")
	return p.reject(t, t, w)
}

// qbIntIs reports whether t is the integer literal v in any spelling.
func qbIntIs(t lexer.Token, v uint64) bool {
	n, ok := lexer.IntValue(t.Text)
	return t.Kind == lexer.INT && ok && n == v
}
```

- [ ] **Step 7: Run the tests and see them pass**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_gfx' -count=1
go test ./internal/wasbas/conformance -run '(?i)(TestCorpusLint|TestCorpusCounts)' -count=1
go test ./internal/wasbas/interp -run '(?i)(TestQBFlush|TestQBPalette|TestQBWait)' -count=1
go test ./internal/wasbas/sema -run TestExpect -count=1
go test ./internal/wasbas/parser -run TestParseGoldens -count=1
go test ./internal/wasbas/prelude -run TestModulesCompile -count=1
```
Expected:
- Six `ok` lines: two for conformance, then interp, sema, parser and prelude.
- The parser goldens are unchanged, because WAIT is in none of them.
- If a `qb_gfx` case fails, recheck it against the Step 2 derivation, and fix `qbscreen.bas` (Step 5).

- [ ] **Step 8: Check the formatting**

```bash
gofmt -l internal/wasbas/parser internal/wasbas/interp
```
Expected: no output.

- [ ] **Step 9: Analyze the graph changes**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected: the report must not say `partial: true` or `truncated: true`. If it does, run it again.
- **Changed symbol:** `init` in `parser/qb_gfx.go`.
- **New symbols:** `parseQBWait`, `qbIntIs`, `TestQBPalette`, `TestQBWait`.
- **`qbscreen.bas`** and the `.bas`/`.out` files appear at most as file-level changes.
- **Changes outside this task's paths** belong to other sessions. Leave them alone.

- [ ] **Step 10: Commit**

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): QB screen modes, LINE, CIRCLE, PAINT, PALETTE and the WAIT frame sync in the qbscreen prelude" -- internal/wasbas/prelude/qbscreen.bas internal/wasbas/parser/qb_gfx.go internal/wasbas/interp/qbflush_test.go internal/wasbas/testdata/sema/qb_gfx.bas internal/wasbas/testdata/conformance/qb_gfx_screen.bas internal/wasbas/testdata/conformance/qb_gfx_screen.out internal/wasbas/testdata/conformance/qb_gfx_line.bas internal/wasbas/testdata/conformance/qb_gfx_line.out internal/wasbas/testdata/conformance/qb_gfx_circle.bas internal/wasbas/testdata/conformance/qb_gfx_circle.out internal/wasbas/testdata/conformance/qb_gfx_paint.bas internal/wasbas/testdata/conformance/qb_gfx_paint.out
```
Expected: one commit on main with exactly these 12 paths.

---

### Erratum to CR-F18 (chunk 3)

In CR-F18, item 1, the bullet "The handbook word" names the wrong part. Read it as:

- The handbook word: **Part L (L3)** documents `WAIT &H3DA, 8`. If L3 wants "wait" in `qbwords.Statements()`, it adds its own line after the `// P4c F2` anchor.

Nothing else in CR-F18 changes. §F.10 already sends every handbook item to L3.

### CR-F20: DRAW and text rules made by F3b (refines §F.2; no anchor changes)

No anchor in §F.1–F.10 changes, and no file of parts J, H or G is touched. F3b edits only `prelude/qbscreen.bas` and `lower/qb_redirect.go`, and §F.4 already gives both to F3.

1. **DRAW.** §F.2 says only "follows the command list of §4.8". These are the exact rules:
   - **Syntax.** Letters may be upper or lower case. Spaces and `;` between commands are skipped, and spaces may also stand before a number.
   - **Numbers.** A number is decimal digits, at most 32767.
     - Only M's two coordinates and TA take a sign.
     - The count after `U D L R E F G H` is optional and defaults to 1. Every other number is required.
     - A missing number, a sign without digits, or a value out of range raises error 5.
   - **Relative moves.** These are the eight letters, plus `M` with a sign on x.
     - The move is turned counter-clockwise by A·90 + TA degrees.
     - It is then scaled by S/4 pixels per unit.
     - Each coordinate is rounded half to even with `CInt`, and the pen moves by that pixel delta.
     - A turn that is a multiple of 90° is computed exactly. Any other TA uses `Cos` and `Sin`.
     - So a `.pix` program uses TA only in multiples of 90, for the same reason as the arc risk in CR-F19. Any S is deterministic.
   - **Absolute M.** `M x,y` with no sign on x is neither turned nor scaled.
   - **Prefixes.** `B` (move without drawing) and `N` (draw, then return to the start) apply to the next move only.
   - **Ranges.** S is 1–255, A is 0–3 and TA is −360..360. The colours of C and P follow `__QbInk`.
   - **P.** `P c,b` needs both numbers. It paints from the pen with the PAINT rules of CR-F19.
   - **State.** S, A, TA and C persist across DRAW statements. Every SCREEN resets them to 4, 0, 0 and "foreground". Without C, each move uses the foreground that is current at that moment.
   - **Pen.** The pen is the last point.
2. **Text in graphics modes.**
   - **CLS.** In every mode, an argument outside −1..2 raises error 5 (the console rule). In a graphics mode, CLS does not move the last point.
   - **COLOR.** In a graphics mode there is no 16–31 mapping. Both colours are checked before either one changes. The foreground is also the default colour of PSET, LINE, CIRCLE, PAINT and DRAW.
   - **LOCATE.** 0 (omitted) keeps a coordinate, including a pending-wrap column. A row or column that is given is checked against the grid.
   - **PRINT.**
     - Line feed, carriage return and tab work as on the console (Part 0 §6.5).
     - Any other unit below 32 draws the hollow box, as the contract's "every other unit" says. The console prints a space there.
     - A cursor past the last column wraps before the next glyph.
   - **Scrolling.** It copies pixels in place with `__PixGet`/`__PixSet`.
     - It creates no new String, so the Go interpreter's heap counter, which only grows, is not charged per scrolled line.
     - The cost is one pass over the screen per scrolled line: 64000 pixels in mode 13.
3. **Font layout.**
   - There are 116 glyphs: the 95 units 32–126, the 20 CP437 units in CP437 order (176–178, 179, 180, 191–197, 217–223, 254), and the hollow box.
   - Letters use columns 1–5 (bits `&H40`–`&H04`). Capitals use rows 0–6. Lower case uses rows 2–6, with descenders in row 7.
   - Box and block glyphs reach the cell edges, so neighbours join: horizontal lines are in row 3 and vertical lines in column 3.
4. **Redirect targets.**
   - `__QbScrCls(mode)`, `__QbScrColor(fore, back)` and `__QbScrLocate(row, col)` have exactly the parameter lists of `qb.__QbCls`, `__QbColor` and `__QbLocate`. This is required because `preludeTarget` only swaps the callee of the call that sema bound to the qb procedure.
   - The other two are `__QbPrint(s As String)` and `__QbPrintZone()`.
   - **In SCREEN 0** these use the modern `Cls`, `Color`, `Locate`, `Print s;` and `Print ,`.
     - The prelude file is not a QB file (`qbAt` is false), so these lower to `wb.cls` … `wb.print_str` / `wb.print_zone` and never recurse.
     - A QB program that includes `qbscreen` therefore prints in SCREEN 0 with the same imports as before.
5. **For Part L (L3).** The differences appendix of §F.10 gains these items:
   - DRAW's A + TA turn;
   - rounding per move;
   - DRAW state that persists until SCREEN;
   - control units drawn as the hollow box;
   - COLOR in graphics modes with no 16–31 mapping.

   L2's DRAW-made ship in qb-starlight follows rule 1.

---

### Task F3b: DRAW, the original 8×8 font and text on the QB screen

Batch 10. This task runs after F3a, because both edit `prelude/qbscreen.bas`.

It depends on:
- F3a: the anchors in `qbscreen.bas` and the variables of the text grid;
- F2: `lowerer.hasPrelude`, the `__Pix` intrinsics and `parseQBDraw`.

**Files:**
- Modify:
  - `internal/wasbas/prelude/qbscreen.bas`
  - `internal/wasbas/lower/qb_redirect.go`
- Create:
  - `internal/wasbas/testdata/conformance/qb_gfx_draw.bas` and `.out`
  - `internal/wasbas/testdata/conformance/qb_gfx_text.bas` and `.out`
- Test: the two conformance programs above.

**Minimal tests (P4b-1 §12).**
- **Two conformance programs** read pixels back with POINT. They print only in SCREEN 0 (CR-F13) and run at L0, L1, L2 and three builds.
  - **`qb_gfx_draw`** covers every DRAW command and the error 5 rules.
  - **`qb_gfx_text`** covers:
    - glyph pixels, colours and the 14-column zone;
    - the pending wrap and scrolling;
    - the cell rows of mode 12;
    - box glyphs and the hollow box;
    - the errors of COLOR, LOCATE and CLS;
    - forwarding in SCREEN 0 (every line of its `.out` passes through `__QbPrint`).
- **No Go test.**
  - The redirect is covered at every level and build by these programs and by F3a's four.
  - The font table is covered by glyphs from the start of ASCII, the end of ASCII and the box group. Those glyphs would move if any hex line had the wrong length.
- Nothing is generated. `.pix` files arrive in F4.

**Tests this task breaks, and how it fixes them:**
- None.
  - F3a's four programs print only in SCREEN 0. Their PRINTs now go through `__QbPrint`, which forwards with the same imports, so their `.out` files stay the same.
  - The P4b `qb_` programs do not include `qbscreen` and keep the P4b targets.
  - No test pins the `qbRedirect` targets.
  - `TestCorpusCounts` only grows.

- [ ] **Step 1: Run impact analysis on the symbols this task edits**

```bash
for s in qbRedirect __QbSetMode __QbDraw; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
git grep -n "qbRedirect\|__QbSetMode\|__QbDraw" -- internal/wasbas
```
Expected: one impact report per name.
- **`qbRedirect`.** Its callers are `preludeTarget` (`lower/qb_calls.go`), `printStr` and `printZone` (`lower/qb_redirect.go`). Its signature stays the same. Only the targets returned for programs that include `qbscreen` change.
- **`__QbSetMode` and `__QbDraw`** are BASIC procedures that GitNexus does not index, so they come back not found or `UNKNOWN`. The `git grep` confirms where they are used:
  - `prelude/qbscreen.bas`;
  - `__QbDraw` in `parser/qb_gfx.go` (`parseQBDraw`).

  `__QbDraw(s As String)` keeps its signature, so go on.
- **HIGH or CRITICAL:** on any such result, stop and report the risk and the caller count. Wait for the coordinator's go.
- **New procedures** need no impact check.

- [ ] **Step 2: Write the two conformance programs and their expected output**

The **Derivation** after each `.out` shows how its numbers were worked out by hand. If a case fails later, fix `qbscreen.bas`, not the `.out`. If the derivation itself is wrong, stop and report.

File: `internal/wasbas/testdata/conformance/qb_gfx_draw.bas`
```basic
'$DIALECT: QB
' qb_gfx_draw: DRAW moves with counts, M absolute and relative, the B and N prefixes, S, A, TA 90, C, P, lower case and the pen as last point; X, = and bad values raise error 5 (P4c F3b)
ON ERROR GOTO Trap
DRAW "R1"
SCREEN 13
Scene
a$ = STR$(POINT(7, 5)) + STR$(POINT(10, 10)) + STR$(POINT(15, 10)) + STR$(POINT(15, 15)) + STR$(POINT(10, 15)) + STR$(POINT(12, 12))
b$ = STR$(POINT(30, 10)) + STR$(POINT(32, 8)) + STR$(POINT(34, 6)) + STR$(POINT(36, 8)) + STR$(POINT(38, 10)) + STR$(POINT(34, 10)) + STR$(POINT(20, 10))
c$ = STR$(POINT(54, 10)) + STR$(POINT(55, 10)) + STR$(POINT(65, 10)) + STR$(POINT(60, 15)) + STR$(POINT(65, 15))
d$ = STR$(POINT(67, 10)) + STR$(POINT(70, 7)) + STR$(POINT(80, 7)) + STR$(POINT(83, 10))
f$ = STR$(POINT(105, 25)) + STR$(POINT(101, 21)) + STR$(POINT(109, 29)) + STR$(POINT(110, 25)) + STR$(POINT(111, 25))
g$ = STR$(POINT(123, 12)) + STR$(POINT(125, 20)) + STR$(POINT(132, 10)) + STR$(POINT(131, 11)) + STR$(POINT(130, 12)) + STR$(POINT(131, 12))
DRAW "X"
DRAW "="
DRAW "Q"
DRAW "S0"
DRAW "A4"
DRAW "TA361"
DRAW "C256"
DRAW "M5"
SCREEN 0
PRINT "square:"; a$
PRINT "diagonals:"; b$
PRINT "scale, N:"; c$
PRINT "turns:"; d$
PRINT "paint:"; f$
PRINT "M, case, pen:"; g$
PRINT "errors:"; e$
SCREEN 13
Scene
END

Trap:
e$ = e$ + STR$(ERR)
RESUME NEXT

SUB Scene
    DRAW "BM5,5 R2"
    PSET (10, 10), 1
    DRAW "C2 R5 D5 L5 U5"
    DRAW "BM30,10 C3 E4 F4"
    DRAW "BM50,10 S8 C4 R2"
    DRAW "S4 BM60,10 NR5 D5"
    DRAW "BM70,10 A1 C5 U3 A0"
    DRAW "BM80,10 TA90 C6 R3 TA0"
    DRAW "BM100,20 C7 R10 D10 L10 U10 BM+5,+5 P8,7"
    DRAW "BM120,10 C9 M+3,+2 M125,20"
    DRAW "bm130,10 c10 r2;g2"
    PSET STEP(1, 0), 11
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_gfx_draw.out`
```text
square: 15 2 2 2 2 0
diagonals: 3 3 3 3 3 0 0
scale, N: 4 0 4 4 0
turns: 5 0 6 0
paint: 8 8 8 7 0
M, case, pen: 9 9 10 10 10 11
errors: 5 5 5 5 5 5 5 5 5
```
Derivation:
- **Start.** SCREEN 13 sets S 4, A 0, TA 0, and the foreground 15 as the DRAW colour. `BM5,5` moves from the centre without drawing. `R2` then draws (5,5)–(7,5) in 15.
- **Square.** `C2 R5 D5 L5 U5` from the PSET point (10, 10) draws the outline 10..15 in colour 2, over the PSET pixel. The inside, (12, 12), stays 0.
- **Diagonals.** `E4` from (30, 10) visits (31,9) (32,8) (33,7) (34,6). `F4` goes on to (35,7) … (38,10). The `B` move from (10,10) to (30,10) left (20,10) at 0.
- **Scale and N.** S8 makes 2 units 4 pixels, so the line is (50..54, 10). The blank move leaves (55, 10) at 0. `NR5` draws (60..65, 10) and returns to (60, 10), so `D5` draws (60, 10..15). (65, 15) stays 0.
- **Turns.** A1 turns `U3` a quarter counter-clockwise into 3 pixels left, (67..70, 10), so (70, 7) is 0. `TA90` turns `R3` into 3 pixels up, (80, 7..10), so (83, 10) is 0.
- **Paint.** The box 100..110 × 20..30 is drawn in 7, and the pen returns to (100, 20). `BM+5,+5` is relative, giving (105, 25). `P8,7` fills 101..109 × 21..29.
- **M, case, pen.**
  - `M+3,+2` from (120, 10) ends at (123, 12). `M125,20` is absolute.
  - `bm130,10 c10 r2;g2` draws (130..132, 10), then (131,11) and (130,12).
  - `PSET STEP(1, 0)` from the pen (130, 12) paints (131, 12) 11.
- **The nine errors:** DRAW in SCREEN 0, `X`, `=`, `Q`, `S0`, `A4`, `TA361`, `C256` and `M5` (no y).

File: `internal/wasbas/testdata/conformance/qb_gfx_text.bas`
```basic
'$DIALECT: QB
' qb_gfx_text: PRINT, CLS, COLOR and LOCATE on the graphics screen with the original 8x8 font: glyph pixels, colours, zones, the pending wrap, scrolling, glyph rows in mode 12, box glyphs, the hollow box and error 5 (P4c F3b)
ON ERROR GOTO Trap
SCREEN 12
COLOR 10
PRINT "H"
m$ = STR$(POINT(1, 0)) + STR$(POINT(1, 15)) + STR$(POINT(3, 6)) + STR$(POINT(3, 7)) + STR$(POINT(3, 5))
COLOR 16
LOCATE 31, 1
LOCATE 1, 81
CLS 3
SCREEN 13
Scene
a$ = STR$(POINT(3, 0)) + STR$(POINT(2, 0)) + STR$(POINT(1, 4)) + STR$(POINT(5, 4)) + STR$(POINT(6, 4)) + STR$(POINT(3, 7)) + STR$(POINT(12, 3)) + STR$(POINT(113, 0)) + STR$(POINT(117, 0)) + STR$(POINT(117, 1))
b$ = STR$(POINT(0, 8)) + STR$(POINT(7, 15)) + STR$(POINT(9, 8)) + STR$(POINT(9, 9)) + STR$(POINT(13, 9)) + STR$(POINT(11, 10)) + STR$(POINT(16, 11)) + STR$(POINT(23, 11)) + STR$(POINT(16, 10))
c$ = STR$(POINT(305, 186)) + STR$(POINT(307, 186)) + STR$(POINT(307, 188)) + STR$(POINT(314, 191)) + STR$(POINT(313, 191)) + STR$(POINT(1, 194)) + STR$(POINT(4, 195)) + STR$(POINT(3, 195)) + STR$(POINT(100, 196)) + STR$(POINT(305, 194))
SCREEN 0
PRINT "glyph rows of mode 12:"; m$
PRINT "errors:"; e$
PRINT "row 1:"; a$
PRINT "row 2:"; b$
PRINT "wrap and scroll:"; c$
SCREEN 13
Scene
END

Trap:
e$ = e$ + STR$(ERR)
RESUME NEXT

SUB Scene
    COLOR 14, 1
    CLS
    PRINT "Q"
    PRINT "A", "B"
    PRINT CHR$(219); CHR$(1); CHR$(196)
    LOCATE 25, 39
    PRINT "xy";
    COLOR 14, 2
    PRINT "z";
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_gfx_text.out`
```text
glyph rows of mode 12: 10 0 10 10 0
errors: 5 5 5 5
row 1: 14 1 14 14 1 1 1 14 1 14
row 2: 14 14 1 14 14 1 14 14 1
wrap and scroll: 14 1 14 14 1 14 14 2 2 2
```
Derivation:
- **Bits and glyphs.** Bit `&H80` is column 0 of a cell. The glyph rows used here, from the Step 4 table:
  - H: `44 44 44 7C 44 44 44 00`
  - A: `10 28 44 44 7C 44 44 00`
  - B: `78 44 44 78 44 44 78 00`
  - Q: row 0 is `38`
  - x: `00 00 44 28 10 28 44 00`
  - y: `00 00 44 44 44 3C 04 38`
  - z: `00 00 7C 08 10 20 7C 00`
  - █ (CHR$(219) = U+2588): all `FF`
  - the hollow box (CHR$(1)): `00 7C 44 44 44 44 7C 00`
  - ─ (CHR$(196) = U+2500): row 3 is `FF`, the rest `00`
- **Mode 12.** The cell is 16 rows, so cell row r shows glyph row r\2.
  - Row 0 is H row 0 (`44`, column 1 set): 10.
  - Row 15 is H row 7: 0.
  - Rows 6 and 7 are H row 3 (`7C`, column 3 set): 10.
  - Row 5 is H row 2 (column 3 clear): 0.
  - The background is 0.
- **The four errors:** `COLOR 16` (mode 12 has 16 colours), `LOCATE 31, 1` (30 rows), `LOCATE 1, 81` (80 columns) and `CLS 3`.
- **Scene before the scroll.** After `COLOR 14, 1` and CLS (every pixel 1):
  - row 1 holds Q;
  - row 2 holds A, then the zone spaces of columns 2–14, then B in column 15 (x 112);
  - row 3 holds █, the hollow box and ─;
  - "xy" goes in columns 39–40 of row 25 and leaves the cursor at column 41 (pending wrap).
- **The scroll.** After `COLOR 14, 2`, the z first wraps. Row 26 does not exist, so the screen scrolls up one cell row (8 pixels), and the new row 25 is filled with the background 2. Then z is drawn at row 25, column 1, on 2.
- **Row 1** (y 0..7) now holds the old row 2:
  - A row 0 gives (3,0) = 14 and (2,0) = 1. Q's row 0, `38`, would set (2,0), so the scroll happened.
  - A row 4 gives (1,4) = (5,4) = 14 and (6,4) = 1. A row 7 gives (3,7) = 1.
  - (12, 3) lies in the space cell of column 2, so it is 1.
  - B in x 112..119: row 0 (`78`) gives (113,0) = 14 and (117,0) = 1. Row 1 (`44`) gives (117,1) = 14.
- **Row 2** (y 8..15):
  - █ in x 0..7: (0,8) and (7,15) are 14.
  - The hollow box in x 8..15: (9,8) = 1 (row 0), (9,9) = (13,9) = 14 (row 1, `7C`), (11,10) = 1 (row 2, `44`).
  - ─ in x 16..23: (16,11) = (23,11) = 14 and (16,10) = 1.
- **Wrap and scroll.**
  - x in x 304..311, y 184..191: row 2 (`44`) gives (305,186) = 14 and (307,186) = 1. Row 4 (`10`) gives (307,188) = 14.
  - y in x 312..319: row 7 (`38`) gives (314,191) = 14 and (313,191) = 1.
  - z in x 0..7, y 192..199: row 2 (`7C`) gives (1,194) = 14. Row 3 (`08`) gives (4,195) = 14, and (3,195) is the background 2.
  - (100,196) and (305,194) were filled with 2 by the scroll. Without the scroll, (305,194) would hold x's row 2.

- [ ] **Step 3: Run the tests and see them fail**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_gfx' -count=1
```
Expected: FAIL.
- **`qb_gfx_draw` and `qb_gfx_text` fail.** The four F3a cases pass.
- **`qb_gfx_draw`:** the F3a stub raises error 5 at every DRAW, so its readbacks and its error list differ.
- **`qb_gfx_text`:** PRINT still goes to the console in graphics modes (the P4b targets), so stdout has extra lines.

- [ ] **Step 4: Add DRAW, the font and the text procedures to the qbscreen prelude module**

**The font is original.**
- The 8×8 font in `__QbFontInit` was drawn for WasBas cell by cell for this plan. It is not copied from or derived from:
  - the IBM PC, CGA, EGA or VGA ROM fonts;
  - any code page 437 font file;
  - any other font.
- Use the hex text exactly as written. Do not replace it with glyph data from a font file, a ROM dump or a library.

**Layout** (CR-F20):
- Each glyph is 16 hex digits: 8 rows from top to bottom, with bit `&H80` the leftmost pixel.
- Each hex line holds four glyphs, in this order:
  - the units 32–126;
  - then U+2591, U+2592, U+2593, U+2502, U+2524, U+2510, U+2514, U+2534, U+252C, U+251C, U+2500, U+253C, U+2518, U+250C, U+2588, U+2584, U+258C, U+2590, U+2580 and U+25A0;
  - then the hollow box.
- That gives 29 lines, 1856 hex digits and 116 glyphs.

Edit: `internal/wasbas/prelude/qbscreen.bas`
Old:
```basic
Private __qbRow As Integer
Private __qbCol As Integer
```
New:
```basic
Private __qbRow As Integer
Private __qbCol As Integer

' The font of the text (F3b): __qbFont holds one unit per glyph row, 8 per
' glyph, and __qbFontMap the 20 units of glyphs 95-114; both stay "" until
' the first glyph is drawn. __qbDrawS, __qbDrawA, __qbDrawT and __qbDrawC
' are the DRAW scale, angle, turn angle and colour (-1: the foreground);
' every SCREEN resets them (CR-F20).
Private __qbFont As String
Private __qbFontMap As String
Private __qbDrawS As Integer
Private __qbDrawA As Integer
Private __qbDrawT As Integer
Private __qbDrawC As Integer
```

Edit: `internal/wasbas/prelude/qbscreen.bas`
Old:
```basic
    __qbRow = 1
    __qbCol = 1
    __qbLastX = w \ 2
```
New:
```basic
    __qbRow = 1
    __qbCol = 1
    __qbDrawS = 4
    __qbDrawA = 0
    __qbDrawT = 0
    __qbDrawC = -1
    __qbLastX = w \ 2
```

Edit: `internal/wasbas/prelude/qbscreen.bas`
Old:
```basic
' DRAW s: F3b replaces this stub with the command list of section 4.8.
Private Sub __QbDraw(s As String)
    __Raise(5)
End Sub
```
New:
```basic
' DRAW s (F.2, CR-F20): the command list of section 4.8. Letters may be in
' either case; spaces and semicolons between commands are skipped.
'   U D L R E F G H [n]   move n units (default 1): up, down, left, right,
'                         up-right, down-right, down-left, up-left
'   M x,y                 move to (x, y), or by (x, y) when x has a sign
'   B, N                  prefixes of the next move: move without drawing;
'                         draw, then return to the start
'   C n                   the DRAW colour
'   S n                   the scale, 1-255: a unit is n / 4 pixels
'   A n, TA n             the angle in quarter turns (0-3) and the turn
'                         angle in degrees (-360 to 360), added and applied
'                         counter-clockwise to every move but an absolute M
'   P c,b                 PAINT from the pen with colour c up to border b
' The pen is the last point. S, A, TA and C stay set until the next SCREEN.
' X (a substring, which needs VARPTR$), = and every other letter raise
' error 5, and so does a missing or out-of-range number.
Private Sub __QbDraw(s As String)
    If __qbMode = 0 Then __Raise(5)
    Dim i As Integer = 0
    Dim u As Integer, dx As Integer, dy As Integer, k As Integer, mx As Integer, my As Integer
    Dim blank As Boolean = False
    Dim ret As Boolean = False
    Dim rel As Boolean
    Do While i < Len(s)
        u = __PixGet(s, i)
        i = i + 1
        If u >= 97 AndAlso u <= 122 Then u = u - 32
        dx = 0
        dy = 0
        Select Case u
            Case 32, 59
                ' a separator
            Case 66
                blank = True
            Case 78
                ret = True
            Case 85
                dy = -1
            Case 68
                dy = 1
            Case 76
                dx = -1
            Case 82
                dx = 1
            Case 69
                dx = 1
                dy = -1
            Case 70
                dx = 1
                dy = 1
            Case 71
                dx = -1
                dy = 1
            Case 72
                dx = -1
                dy = -1
            Case 77
                k = __QbDrawPeek(s, i)
                rel = (k = 43 OrElse k = 45)
                mx = __QbDrawNum(s, i, True, -1)
                If __QbDrawPeek(s, i) <> 44 Then __Raise(5)
                i = i + 1
                my = __QbDrawNum(s, i, True, -1)
                If rel Then
                    __QbDrawRel(mx, my, blank, ret)
                Else
                    __QbDrawTo(mx, my, blank, ret)
                End If
                blank = False
                ret = False
            Case 67
                __qbDrawC = __QbInk(__QbDrawNum(s, i, False, -1), 0)
            Case 83
                k = __QbDrawNum(s, i, False, -1)
                If k < 1 OrElse k > 255 Then __Raise(5)
                __qbDrawS = k
            Case 65
                k = __QbDrawNum(s, i, False, -1)
                If k > 3 Then __Raise(5)
                __qbDrawA = k
            Case 84
                If i >= Len(s) OrElse (__PixGet(s, i) Or 32) <> 97 Then __Raise(5)
                i = i + 1
                k = __QbDrawNum(s, i, True, -1)
                If k < -360 OrElse k > 360 Then __Raise(5)
                __qbDrawT = k
            Case 80
                k = __QbDrawNum(s, i, False, -1)
                If __QbDrawPeek(s, i) <> 44 Then __Raise(5)
                i = i + 1
                __QbPaint(__qbLastX, __qbLastY, k, __QbDrawNum(s, i, False, -1), 0)
            Case Else
                __Raise(5)
        End Select
        If dx <> 0 OrElse dy <> 0 Then
            k = __QbDrawNum(s, i, False, 1)
            __QbDrawRel(dx * k, dy * k, blank, ret)
            blank = False
            ret = False
        End If
    Loop
End Sub

' __QbDrawPeek skips the spaces of s from the 0-based index i and returns
' the unit there, or -1 at the end of s.
Private Function __QbDrawPeek(s As String, ByRef i As Integer) As Integer
    Do While i < Len(s)
        If __PixGet(s, i) <> 32 Then Return __PixGet(s, i)
        i = i + 1
    Loop
    Return -1
End Function

' __QbDrawNum reads a DRAW number at the 0-based index i of s after spaces:
' an optional sign when signed, then decimal digits (at most 32767), and
' moves i past it. Without digits it returns dflt; it raises error 5 when a
' sign has no digits or dflt is -1 (the number is required).
Private Function __QbDrawNum(s As String, ByRef i As Integer, signed As Boolean, dflt As Integer) As Integer
    Dim u As Integer = __QbDrawPeek(s, i)
    Dim sg As Boolean = False
    Dim neg As Boolean = False
    If signed AndAlso (u = 43 OrElse u = 45) Then
        sg = True
        neg = (u = 45)
        i = i + 1
    End If
    Dim v As Integer = 0
    Dim d As Integer = 0
    Do While i < Len(s)
        u = __PixGet(s, i)
        If u < 48 OrElse u > 57 Then Exit Do
        v = v * 10 + u - 48
        If v > 32767 Then __Raise(5)
        d = d + 1
        i = i + 1
    Loop
    If d = 0 Then
        If sg OrElse dflt = -1 Then __Raise(5)
        Return dflt
    End If
    If neg Then Return -v
    Return v
End Function

' __QbDrawRel moves the pen by (ux, uy) units: turned counter-clockwise by
' A * 90 + TA degrees (quarter turns exactly, other angles with Cos and
' Sin), scaled by S / 4 and rounded half to even (CR-F20).
Private Sub __QbDrawRel(ux As Integer, uy As Integer, blank As Boolean, ret As Boolean)
    Dim deg As Integer = (__qbDrawA * 90 + __qbDrawT) Mod 360
    If deg < 0 Then deg = deg + 360
    Dim rx As Double = ux
    Dim ry As Double = uy
    Dim t As Double
    Select Case deg
        Case 0
            ' no turn
        Case 90
            rx = uy
            ry = -ux
        Case 180
            rx = -ux
            ry = -uy
        Case 270
            rx = -uy
            ry = ux
        Case Else
            t = deg * 3.141592653589793 / 180
            rx = ux * Cos(t) + uy * Sin(t)
            ry = uy * Cos(t) - ux * Sin(t)
    End Select
    __QbDrawTo(__qbLastX + CInt(rx * __qbDrawS / 4), __qbLastY + CInt(ry * __qbDrawS / 4), blank, ret)
End Sub

' __QbDrawTo moves the pen to (x, y): with a solid line in the DRAW colour
' (the foreground when C was not given) unless blank, and back to the
' start when ret.
Private Sub __QbDrawTo(x As Integer, y As Integer, blank As Boolean, ret As Boolean)
    If Not blank Then __QbSeg(__qbLastX, __qbLastY, x, y, __QbInk(__qbDrawC, __qbFore), 65535)
    If ret Then Exit Sub
    __qbLastX = x
    __qbLastY = y
End Sub
```

Edit: `internal/wasbas/prelude/qbscreen.bas`
Old:
```basic
' The export wb_qb_flush calls this once after the run, and WAIT calls it
```
New:
```basic
' The text of the graphics modes (F.2, CR-F20). When the program includes
' this module, lowering sends CLS, COLOR, LOCATE and the PRINT pieces here
' (lower/qb_redirect.go). In SCREEN 0 each procedure forwards to the
' console with the rules of qb.bas; this file is not a QB file, so its
' Print, Cls, Color and Locate go straight to the console imports.
' __QbScrCls, __QbScrColor and __QbScrLocate take the parameters of
' qb.__QbCls, __QbColor and __QbLocate.

' CLS [n]: -1 means omitted; 0, 1 and 2 all clear, any other value raises
' error 5. A graphics mode fills the screen with the background and puts
' the text cursor at row 1, column 1.
Private Sub __QbScrCls(mode As Integer)
    If mode < -1 OrElse mode > 2 Then __Raise(5)
    If __qbMode = 0 Then
        Cls
        Exit Sub
    End If
    __PixFill(__qbPix, 0, __qbW * __qbH, __qbBack)
    __qbRow = 1
    __qbCol = 1
    __qbDirty = True
End Sub

' COLOR [f][, b]: -1 keeps a colour. On the console f 16-31 is f - 16. In
' a graphics mode both must lie in 0 to the colour count - 1 (error 5,
' checked before either changes); the foreground is also the default
' colour of the drawing statements.
Private Sub __QbScrColor(fore As Integer, back As Integer)
    Dim f As Integer = fore
    If __qbMode = 0 Then
        If f >= 16 AndAlso f <= 31 Then f = f - 16
        Color f, back
        Exit Sub
    End If
    f = __QbInk(fore, __qbFore)
    Dim b As Integer = __QbInk(back, __qbBack)
    __qbFore = f
    __qbBack = b
End Sub

' LOCATE [row][, col]: 0 (omitted) keeps the coordinate (CR-C5). In a
' graphics mode a given row or column outside the text grid raises error 5.
Private Sub __QbScrLocate(row As Integer, col As Integer)
    Dim r As Integer = row
    Dim c As Integer = col
    If __qbMode = 0 Then
        If r = 0 Then r = -1
        If c = 0 Then c = -1
        Locate r, c
        Exit Sub
    End If
    If r <> 0 AndAlso (r < 1 OrElse r > __qbRows) Then __Raise(5)
    If c <> 0 AndAlso (c < 1 OrElse c > __qbCols) Then __Raise(5)
    If r <> 0 Then __qbRow = r
    If c <> 0 Then __qbCol = c
End Sub

' PRINT text. On the console it is printed as it is. In a graphics mode
' each unit of s is a glyph at the text cursor; a line feed (10) starts the
' next line, a carriage return (13) goes to column 1 and a tab (9) moves on
' to the next multiple of 8 columns (Part 0 section 6.5).
Private Sub __QbPrint(s As String)
    If __qbMode = 0 Then
        Print s;
        Exit Sub
    End If
    Dim i As Integer, u As Integer
    For i = 0 To Len(s) - 1
        u = __PixGet(s, i)
        Select Case u
            Case 10
                __QbNewline()
            Case 13
                __qbCol = 1
            Case 9
                __QbPutChar(32)
                Do While (__qbCol - 1) Mod 8 <> 0
                    __QbPutChar(32)
                Loop
            Case Else
                __QbPutChar(u)
        End Select
    Next
End Sub

' PRINT's comma: spaces up to the next 14-column zone, or a new line when
' that zone starts beyond the last column (Part 0 section 6.5).
Private Sub __QbPrintZone()
    If __qbMode = 0 Then
        Print ,
        Exit Sub
    End If
    Dim nx As Integer = ((__qbCol - 1) \ 14 + 1) * 14 + 1
    If nx > __qbCols Then
        __QbNewline()
        Exit Sub
    End If
    Do While __qbCol < nx
        __QbPutChar(32)
    Loop
End Sub

' __QbNewline moves the text cursor to column 1 of the next row. Past the
' last row the screen scrolls up one cell row, in place (no new String),
' and the new last row is filled with the background.
Private Sub __QbNewline()
    __qbCol = 1
    __qbRow = __qbRow + 1
    If __qbRow <= __qbRows Then Exit Sub
    __qbRow = __qbRows
    Dim cell As Integer = __qbCellH * __qbW
    Dim keep As Integer = (__qbRows - 1) * cell
    Dim i As Integer
    For i = 0 To keep - 1
        __PixSet(__qbPix, i, __PixGet(__qbPix, i + cell))
    Next
    __PixFill(__qbPix, keep, cell, __qbBack)
    __qbDirty = True
End Sub

' __QbPutChar draws the unit u in the cell at the text cursor, in the
' foreground on the background, and moves the cursor one column on. A
' cursor past the last column (pending wrap) first moves to the next line.
' Row r of the cell shows glyph row r * 8 \ cell height (F.2).
Private Sub __QbPutChar(u As Integer)
    If __qbCol > __qbCols Then __QbNewline()
    If Len(__qbFont) = 0 Then __QbFontInit()
    Dim g As Integer = __QbGlyph(u) * 8
    Dim p As Integer = (__qbRow - 1) * __qbCellH * __qbW + (__qbCol - 1) * 8
    Dim r As Integer, k As Integer, bits As Integer, m As Integer
    For r = 0 To __qbCellH - 1
        bits = __PixGet(__qbFont, g + (r * 8) \ __qbCellH)
        m = 128
        For k = 0 To 7
            If (bits And m) <> 0 Then
                __PixSet(__qbPix, p + k, __qbFore)
            Else
                __PixSet(__qbPix, p + k, __qbBack)
            End If
            m = m \ 2
        Next
        p = p + __qbW
    Next
    __qbCol = __qbCol + 1
    __qbDirty = True
End Sub

' __QbGlyph is the glyph index of the unit u: 0-94 for 32-126, 95-114 for
' the units of __qbFontMap, 115 (the hollow box) for every other unit.
Private Function __QbGlyph(u As Integer) As Integer
    If u >= 32 AndAlso u <= 126 Then Return u - 32
    If u < 9472 OrElse u > 9632 Then Return 115
    Dim k As Integer
    For k = 0 To 19
        If __PixGet(__qbFontMap, k) = u Then Return 95 + k
    Next
    Return 115
End Function

' __QbFontInit decodes the font into __qbFont and __qbFontMap. The font is
' an original 8x8 bitmap font drawn for WasBas by hand; it is not copied
' from or derived from the IBM PC or VGA ROM fonts, a code page 437 font
' file or any other font. Each glyph is 16 hex digits: 8 rows from top to
' bottom, the bit &H80 the leftmost pixel. Letters use columns 1-5; box and
' block glyphs reach the cell edges so they join. Each line holds 4
' glyphs: the units 32-126, then the 20 units of m (code page 437 176-178,
' 179, 180, 191-197, 217-223 and 254), then the hollow box.
Private Sub __QbFontInit()
    Dim t As String = "00000000000000001010101010001000282800000000000028287C287C282800"
    t = t & "103C50381478100060640810204C0C0030485020544834001010200000000000"
    t = t & "0810202020100800201008080810200000105438541000000010107C10100000"
    t = t & "00000000001010200000007C0000000000000000000010000408081020204000"
    t = t & "38444C54644438001030501010107C003844041820407C007804043804047800"
    t = t & "081828487C0808007C4078040444380018204078444438007C04081010202000"
    t = t & "38444438444438003844443C0408300000001000001000000000100000101020"
    t = t & "000810201008000000007C007C00000000201008102000003844040810001000"
    t = t & "38445C545C403C00102844447C44440078444478444478003C40404040403C00"
    t = t & "70484444444870007C40407840407C007C404078404040003C40405C44443800"
    t = t & "4444447C4444440038101010101038001C080808084830004448506050484400"
    t = t & "4040404040407C00446C545444444400446464544C4C44003844444444443800"
    t = t & "7844447840404000384444445448340078444478504844003C40403804047800"
    t = t & "7C101010101010004444444444443800444444442828100044444454546C4400"
    t = t & "444428102844440044442810101010007C04081020407C003820202020203800"
    t = t & "402020100808040038080808080838001028440000000000000000000000007C"
    t = t & "2010000000000000000038043C443C00404078444444780000003C4040403C00"
    t = t & "04043C4444443C00000038447C403C00182078202020200000003C44443C0438"
    t = t & "4040784444444400100030101010380008001808080848304040485060504800"
    t = t & "3010101010103800000068545454540000007844444444000000384444443800"
    t = t & "000078444478404000003C44443C0404000058644040400000003C4038047800"
    t = t & "20207820202018000000444444443C0000004444282810000000445454542800"
    t = t & "000044281028440000004444443C043800007C0810207C000C10102010100C00"
    t = t & "1010101010101000601010081010600000000034480000008822882288228822"
    t = t & "AA55AA55AA55AA5577DD77DD77DD77DD1010101010101010101010F010101010"
    t = t & "000000F0101010101010101F00000000101010FF00000000000000FF10101010"
    t = t & "1010101F10101010000000FF00000000101010FF10101010101010F000000000"
    t = t & "0000001F10101010FFFFFFFFFFFFFFFF00000000FFFFFFFFF0F0F0F0F0F0F0F0"
    t = t & "0F0F0F0F0F0F0F0FFFFFFFFF0000000000003C3C3C3C0000007C444444447C00"
    Dim m As String = "25912592259325022524251025142534252C251C2500253C2518250C25882584258C2590258025A0"
    Dim n As Integer = Len(t) \ 2
    Dim i As Integer
    __qbFont = __PixNew(n)
    For i = 0 To n - 1
        __PixSet(__qbFont, i, __QbHex(t, 2 * i, 2))
    Next
    __qbFontMap = __PixNew(20)
    For i = 0 To 19
        __PixSet(__qbFontMap, i, __QbHex(m, 4 * i, 4))
    Next
End Sub

' __QbHex reads n upper-case hex digits of t from the 0-based index i.
Private Function __QbHex(t As String, i As Integer, n As Integer) As Integer
    Dim v As Integer = 0
    Dim k As Integer, u As Integer
    For k = 0 To n - 1
        u = __PixGet(t, i + k)
        If u > 57 Then u = u - 7
        v = v * 16 + u - 48
    Next
    Return v
End Function

' The export wb_qb_flush calls this once after the run, and WAIT calls it
```

Check before you go on: every `t` line holds exactly 64 hex digits, and `m` holds 80. An off-by-one line shifts every later glyph. `qb_gfx_text` would then catch it at x, y, z and the box glyphs.

- [ ] **Step 5: Send the console pieces to qbscreen when the program includes it**

Edit: `internal/wasbas/lower/qb_redirect.go`
Old:
```go
// qbRedirect is the redirect table. In P4b every piece goes to the text console.
func (l *lowerer) qbRedirect(p qbPiece) qbTarget {
	switch p {
```
New:
```go
// qbRedirect is the redirect table. A program that includes the qbscreen
// prelude module (P4c F.4) sends every piece to its qbscreen procedure,
// which draws on the QB screen in a graphics mode and forwards to the text
// console in SCREEN 0. Any other program sends every piece to the text
// console (P4b). The Cls, Color and Locate targets take the parameters of
// their qb counterparts, because preludeTarget only swaps the callee of the
// call that sema bound to qb.__QbCls, qb.__QbColor or qb.__QbLocate.
func (l *lowerer) qbRedirect(p qbPiece) qbTarget {
	if l.hasPrelude("qbscreen") {
		switch p {
		case qbCls:
			return qbTarget{module: "qbscreen", proc: "__QbScrCls"}
		case qbColor:
			return qbTarget{module: "qbscreen", proc: "__QbScrColor"}
		case qbLocate:
			return qbTarget{module: "qbscreen", proc: "__QbScrLocate"}
		case qbPrintZone:
			return qbTarget{module: "qbscreen", proc: "__QbPrintZone"}
		}
		return qbTarget{module: "qbscreen", proc: "__QbPrint"}
	}
	switch p {
```

- [ ] **Step 6: Run the tests and see them pass**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_gfx' -count=1
go test ./internal/wasbas/conformance -run '(?i)(TestCorpusLint|TestCorpusCounts)' -count=1
go test ./internal/wasbas/prelude -run TestModulesCompile -count=1
```
Expected:
- Three `ok` lines.
- The first command runs all six `qb_gfx_*` cases: F3a's four still match their `.out` files, which shows that SCREEN 0 forwarding keeps the output.
- If a case fails, recheck it against the Step 2 derivation, and fix `qbscreen.bas` (Step 4) or `qb_redirect.go` (Step 5).

- [ ] **Step 7: Check the formatting**

```bash
gofmt -l internal/wasbas/lower
```
Expected: no output.

- [ ] **Step 8: Analyze the graph changes**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected: the report must not say `partial: true` or `truncated: true`. If it does, run it again.
- **Changed symbol:** `qbRedirect` in `lower/qb_redirect.go`.
- **`qbscreen.bas`** and the four new `.bas`/`.out` files appear at most as file-level changes.
- **Changes outside this task's paths** belong to other sessions. Leave them alone.

- [ ] **Step 9: Commit**

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): QB DRAW, an original 8x8 font and text in graphics modes" -- internal/wasbas/prelude/qbscreen.bas internal/wasbas/lower/qb_redirect.go internal/wasbas/testdata/conformance/qb_gfx_draw.bas internal/wasbas/testdata/conformance/qb_gfx_draw.out internal/wasbas/testdata/conformance/qb_gfx_text.bas internal/wasbas/testdata/conformance/qb_gfx_text.out
```
Expected: one commit on main with exactly these 6 paths.

---

### CR-F21: details of the `.pix` machinery and qbshot made by F4 (refines §F.8; no anchor changes)

No anchor in §F.1–F.10 changes. No other part edits F4's files: `conformance/*.go`, `cmd/wasbas-dev/{suite,main,main_test}.go` and `scripts/test-wasbas.mjs`. J1 only notes that `test-wasbas.mjs` does not compare `store`, and H1 only runs the suite.

1. **qbshot.**
   - The usage is `wasbas-dev qbshot [--scale N] [--frames N] [--steps N] PATH OUT.png`.
   - `--scale` is 1–8 (default 2). `--frames N` sets `MaxFrames`; the default 0 means no limit. With it, a WAIT loop that never ends (Part L demos) stops at frame N and shows that frame.
   - `--steps N` sets `MaxSteps`; the default 0 keeps the interpreter's 50M. A demo shown at a late frame needs more: a full-screen frame costs 10–40M steps at L0.
   - On success it prints `OUT.png WxH hash H stop S`. The hash equals the `.pix` value, because both come from an L0 run.
   - Exit codes:
     - 0 for success;
     - 1 when the run ends with no QB screen (as in §F.8);
     - 2 for a usage error;
     - otherwise the compile exit codes of `moduleExit`.
2. **Reading `.pix`.**
   - CRLF is normalized, as for every corpus text file (Windows checkouts).
   - After that the file must be exactly 16 lowercase hex digits and `\n`. A lone CR, upper-case hex, other text or an empty hash fails `Load` with "must be one line of 16 lowercase hex digits".
   - An endless case must not have a `.pix`.
   - `-update-pix` is a test flag of `run_test.go`. It writes only for finite cases.
3. **Node comparison.**
   - `compareRun` compares `r.pix` with `expect.pix` when that is a string.
   - The comparison with `interp.pix` is strict (`i.pix ?? ''`). So if a manifest lacks `interp.pix`, every case that ends on a QB screen fails instead of being skipped silently.
4. **The 8 F4 programs:**
   - `qb_gfx_mode1`, `qb_gfx_mode2`, `qb_gfx_mode7`, `qb_gfx_mode9` (the whole font), `qb_gfx_mode12`, `qb_gfx_mode13` (the 256-entry palette), `qb_gfx_frames` (WAIT) and `qb_gfx_console`.
   - The two F programs without a `.pix` are `qb_gfx_screen` (F3a) and `qb_gfx_console`. `qb_gfx_console` also has a `.screen` file.
5. **For Part L.**
   - **L1:** `qbc_` programs get their `.pix` files the same way, with `-run 'TestConformance/cases/qbc_' -update-pix`. Only programs that end on a QB screen get one.
   - **L2:** demo frames can be reviewed with `qbshot --frames N`.
   - **L3:** qbshot may be mentioned in the developer docs. That is optional; it is not in §F.10.

---

### Task F4: `.pix` sidecars, `-update-pix`, qbshot, Node pixel parity and eight more QB screen programs

Batch 11. This task depends on:
- F1: `Result.PixelHash`, `Result.QBFrame`, and `out.pix` in `runModule`;
- F2: the flush;
- F3a and F3b: the full `qbscreen` module and its six programs.

**Files:**
- Create:
  - `cmd/wasbas-dev/qbshot.go`
  - `internal/wasbas/testdata/conformance/qb_gfx_{mode1,mode2,mode7,mode9,mode12,mode13,frames,console}.bas` and `.out`
  - `internal/wasbas/testdata/conformance/qb_gfx_console.screen`
- Create (generated):
  - `internal/wasbas/testdata/conformance/qb_gfx_{line,circle,paint,draw,text,mode1,mode2,mode7,mode9,mode12,mode13,frames}.pix`
- Modify:
  - `internal/wasbas/conformance/conformance.go`
  - `internal/wasbas/conformance/run_test.go`
  - `cmd/wasbas-dev/suite.go`
  - `cmd/wasbas-dev/main.go`
  - `scripts/test-wasbas.mjs`
- Test (modify):
  - `internal/wasbas/conformance/conformance_test.go`
  - `cmd/wasbas-dev/main_test.go`

**Minimal tests (P4b-1 §12).**
- **Three small additions to the conformance unit tests:**
  - a `.pix` is read, with CRLF;
  - bad and endless `.pix` files are rejected;
  - `Check` reports a pix mismatch.
- **One CLI test, `TestQBShot`.** It writes a 320×200 PNG and checks one pixel. It also checks that the exit code is 1 when there is no QB screen.
- **The real check is the corpus.**
  - 12 `.pix` files are compared at all six Go runs of each case.
  - The Node suite compares every wasm build against both the `.pix` file and the Go L1 hash. This is the cross-engine pin that CR-F2 left to F4.
- **The eight new programs** are scenes. Their only stdout is one line printed before the first SCREEN (CR-F13). Their pixels are pinned by the generated `.pix` and reviewed once with qbshot. The exception is `qb_gfx_console`, which checks the console after graphics through `.out` and `.screen`.

**Tests this task breaks, and how it fixes them:**
- None.
  - `Case`, `Outcome` and `suiteOutcome` only gain fields, and every literal of them uses field names.
  - The new "unexpected file" text still contains "unexpected file".
  - `TestBuildSuite` reads only the fields it already knew.
  - In the Node suite, every case before F4 has `pix` "" on both sides, except F3's five programs that end on a QB screen. Those must now agree between Go and JS, which is the point of this task.

- [ ] **Step 1: Run impact analysis on the symbols this task edits**

```bash
for s in Load loadCase Check Case Outcome runCase suiteOutcome buildCase compareRun TestLoadAcceptsQBPrefixes TestLoadRejectsBadCorpus TestCheckComparesOutcome; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
git grep -n "conformance\.\(Load\|Case\)\|\.Check(o)\|compareRun(\|func buildCase" -- internal/wasbas/conformance cmd/wasbas-dev scripts/test-wasbas.mjs
```
Expected: one impact report per name.
- **Ambiguous names.** `Load`, `Check`, `Case` and `buildCase` exist elsewhere in the repo; for example, `Case` also appears in detective, selftest and goldenframe. Judge only the WasBas symbols:
  - conformance `Load`, `loadCase`, `Check`, `Case` and `Outcome`;
  - `runCase` in `conformance/run_test.go`;
  - `buildCase` and `suiteOutcome` in `cmd/wasbas-dev/suite.go`.
- **Expected callers:**
  - `conformance.Load` is called by `cmdBuildSuite` and by the conformance tests.
  - `Check` is called by `runCase`.
  - `buildCase` (suite.go) is called by `cmdBuildSuite`.
  - `compareRun` is called by `runSuite` (JS, which may not be indexed).
- **UNKNOWN or not found:** the `git grep` confirms the same callers. Go on: the changes only add fields and one compare.
- **HIGH or CRITICAL:** on any such result, stop and report the risk and the caller count. Wait for the coordinator's go.
- **New symbols** need no impact check: `pixRE`, `updatePix`, `writePix`, `cmdQBShot`, `TestQBShot`.

- [ ] **Step 2: Write the failing unit tests and the eight programs**

Edit: `internal/wasbas/conformance/conformance_test.go`
Old:
```go
// TestLoadAcceptsQBPrefixes loads one qb_ and one qbc_ case (P4b-24) and pins
// the lint's line limits: 200 for qbc_, 80 for every other prefix.
func TestLoadAcceptsQBPrefixes(t *testing.T) {
	var pairs []string
	for _, p := range []string{"qb_", "qbc_"} {
		pairs = append(pairs, p+"probe.bas", "'$DIALECT: QB\n' "+p+"probe: prefix check\nPRINT 1\n", p+"probe.out", " 1\n")
	}
	cases, err := Load(writeCaseFiles(t, pairs...))
	if err != nil {
		t.Fatal(err)
	}
	if len(cases) != 2 || Prefix(cases[0].Name) != "qb_" || Prefix(cases[1].Name) != "qbc_" {
		t.Fatalf("loaded %d cases with the wrong prefixes", len(cases))
	}
```
New:
```go
// TestLoadAcceptsQBPrefixes loads one qb_ and one qbc_ case (P4b-24), reads
// a .pix written with CRLF (P4c F.8, CR-F21) and pins the lint's line
// limits: 200 for qbc_, 80 for every other prefix.
func TestLoadAcceptsQBPrefixes(t *testing.T) {
	var pairs []string
	for _, p := range []string{"qb_", "qbc_"} {
		pairs = append(pairs, p+"probe.bas", "'$DIALECT: QB\n' "+p+"probe: prefix check\nPRINT 1\n", p+"probe.out", " 1\n")
	}
	pairs = append(pairs, "qb_probe.pix", "0123456789abcdef\r\n")
	cases, err := Load(writeCaseFiles(t, pairs...))
	if err != nil {
		t.Fatal(err)
	}
	if len(cases) != 2 || Prefix(cases[0].Name) != "qb_" || Prefix(cases[1].Name) != "qbc_" {
		t.Fatalf("loaded %d cases with the wrong prefixes", len(cases))
	}
	if p := cases[0].Pix; p == nil || *p != "0123456789abcdef" || cases[1].Pix != nil {
		t.Error("qb_probe.pix was not read as the hash 0123456789abcdef")
	}
```

Edit: `internal/wasbas/conformance/conformance_test.go`
Old:
```go
		{"bad expect-stop", []string{"io_aa.bas", "' c\n' expect-stop: done\nPrint 1\n", "io_aa.out", " 1\n"}, "expect-stop supports"},
	}
```
New:
```go
		{"bad expect-stop", []string{"io_aa.bas", "' c\n' expect-stop: done\nPrint 1\n", "io_aa.out", " 1\n"}, "expect-stop supports"},
		{"upper-case pix", []string{"fmt_aa.bas", "' c\nPrint 1\n", "fmt_aa.out", " 1\n", "fmt_aa.pix", "0123456789ABCDEF\n"}, "16 lowercase hex digits"},
		{"empty pix", []string{"fmt_aa.bas", "' c\nPrint 1\n", "fmt_aa.out", " 1\n", "fmt_aa.pix", "\n"}, "16 lowercase hex digits"},
		{"endless with pix", []string{"yield_aa.bas", "' c\n' wasbas: endless\nDo: Loop\n", "yield_aa.pix", "0123456789abcdef\n"}, "must not have yield_aa.pix"},
	}
```

Edit: `internal/wasbas/conformance/conformance_test.go`
Old:
```go
	noScreen := &Case{Name: "fmt_y", Stdout: "z\n", Stop: "done"}
	if err := noScreen.Check(Outcome{Stop: "done", Stdout: "z\n", Screen: "ignored\n"}); err != nil {
		t.Errorf("screen compared without a .screen file: %v", err)
	}
}
```
New:
```go
	noScreen := &Case{Name: "fmt_y", Stdout: "z\n", Stop: "done"}
	if err := noScreen.Check(Outcome{Stop: "done", Stdout: "z\n", Screen: "ignored\n"}); err != nil {
		t.Errorf("screen compared without a .screen file: %v", err)
	}
	hash := "0123456789abcdef"
	withPix := &Case{Name: "qb_p", Stdout: "z\n", Stop: "done", Pix: &hash}
	if err := withPix.Check(Outcome{Stop: "done", Stdout: "z\n", Pix: hash}); err != nil {
		t.Errorf("matching pixel hash rejected: %v", err)
	}
	if err := withPix.Check(Outcome{Stop: "done", Stdout: "z\n"}); err == nil || !strings.Contains(err.Error(), `pix = "", want "0123456789abcdef"`) {
		t.Errorf("a run without a QB screen matched a .pix: %v", err)
	}
	if err := noScreen.Check(Outcome{Stop: "done", Stdout: "z\n", Pix: hash}); err != nil {
		t.Errorf("pix compared without a .pix file: %v", err)
	}
}
```

Edit: `cmd/wasbas-dev/main_test.go`
Old:
```go
import (
	"bytes"
	"encoding/json"
	"os"
```
New:
```go
import (
	"bytes"
	"encoding/json"
	"image/png"
	"os"
```

Edit: `cmd/wasbas-dev/main_test.go`
Old:
```go
// TestManualDataCommands checks that reference and diagnostics print one JSON
```
New:
```go
// TestQBShot writes the QB screen shown at the end of a run as a PNG (P4c
// F.8): 320x200 at --scale 1, palette entry 4 (AA0000) at (1, 0). A run
// without a QB screen exits 1.
func TestQBShot(t *testing.T) {
	src := program(t, "'$DIALECT: QB\nSCREEN 13\nPSET (1, 0), 4\n")
	out := filepath.Join(t.TempDir(), "shot.png")
	if code, _, stderr := runCLI(t, "qbshot", "--scale", "1", src, out); code != 0 {
		t.Fatalf("exit %d stderr %q", code, stderr)
	}
	f, err := os.Open(out)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	img, err := png.Decode(f)
	if err != nil {
		t.Fatal(err)
	}
	r, g, b, _ := img.At(1, 0).RGBA()
	r0, g0, b0, _ := img.At(0, 0).RGBA()
	if img.Bounds().Dx() != 320 || img.Bounds().Dy() != 200 || r>>8 != 0xAA || g != 0 || b != 0 || r0|g0|b0 != 0 {
		t.Fatalf("bounds %v, (1, 0) = %d %d %d, (0, 0) = %d %d %d", img.Bounds(), r>>8, g>>8, b>>8, r0>>8, g0>>8, b0>>8)
	}
	if code, _, _ := runCLI(t, "qbshot", program(t, "'$DIALECT: QB\nPRINT 1\n"), out); code != 1 {
		t.Fatalf("a run without a QB screen: exit %d, want 1", code)
	}
}

// TestManualDataCommands checks that reference and diagnostics print one JSON
```

Now the eight programs. Each one that gets a `.pix` prints exactly one line before its first SCREEN (CR-F13) and ends with its graphics screen shown.

**Trig rule (CR-F19, CR-F20).** No program puts a pixel exactly on an arc boundary or a radius end at .5. The five radius-line ends of `qb_gfx_mode12` are 150·cos/sin of 0.5, 1.7, 2.9, 4.1 and 5.3. Those values are 131.64/71.91, −19.33/148.75, −145.64/35.89, −86.22/−122.74 and 83.16/−124.84, all far from .5.

File: `internal/wasbas/testdata/conformance/qb_gfx_mode1.bas`
```basic
'$DIALECT: QB
' qb_gfx_mode1: a SCREEN 1 scene in the four colours: a frame, a box in a PALETTE-changed entry, a white circle filled cyan, a dashed box and text (P4c F4)
PRINT "SCREEN 1: four colours"
SCREEN 1
PALETTE 2, &H2A1500
LINE (0, 0)-(319, 199), 1, B
LINE (20, 20)-(140, 100), 2, BF
CIRCLE (230, 70), 50, 3
PAINT (230, 70), 1, 3
LINE (20, 120)-(300, 180), 3, B, &HF0F0
LOCATE 20, 5
PRINT "MODE 1"
```

File: `internal/wasbas/testdata/conformance/qb_gfx_mode1.out`
```text
SCREEN 1: four colours
```

File: `internal/wasbas/testdata/conformance/qb_gfx_mode2.bas`
```basic
'$DIALECT: QB
' qb_gfx_mode2: a SCREEN 2 scene (640 x 200, two colours): four line styles, a frame, a circle with the default 0.4167 aspect and one with aspect 1, a framed box and 80-column text (P4c F4)
PRINT "SCREEN 2: two colours"
SCREEN 2
LINE (10, 10)-(630, 10), , , &HAAAA
LINE (10, 14)-(630, 14), , , &HCCCC
LINE (10, 18)-(630, 18), , , &HF0F0
LINE (10, 22)-(630, 22), , , &HFF00
LINE (10, 30)-(630, 190), , B
CIRCLE (160, 110), 60
CIRCLE (320, 110), 60, , , , 1
LINE (400, 60)-(600, 160), , BF
LINE (420, 80)-(580, 140), 0, BF
LOCATE 23, 3
PRINT "MODE 2: 640 x 200 pixels, 80 columns of the 8x8 font"
```

File: `internal/wasbas/testdata/conformance/qb_gfx_mode2.out`
```text
SCREEN 2: two colours
```

File: `internal/wasbas/testdata/conformance/qb_gfx_mode7.bas`
```basic
'$DIALECT: QB
' qb_gfx_mode7: a SCREEN 7 scene: the 16 colours as bars, text in every colour on a blue background, a DRAW house and a PRESET dot (P4c F4)
PRINT "SCREEN 7: sixteen colours"
SCREEN 7
FOR c = 0 TO 15
    LINE (c * 20, 0)-(c * 20 + 19, 99), c, BF
NEXT
COLOR 15, 1
LOCATE 15, 3
PRINT "COLOURS";
FOR c = 2 TO 15
    COLOR c
    PRINT CHR$(64 + c);
NEXT
DRAW "BM160,180 C14 U20 E10 F10 D20 L20"
PRESET (10, 10)
```

File: `internal/wasbas/testdata/conformance/qb_gfx_mode7.out`
```text
SCREEN 7: sixteen colours
```

File: `internal/wasbas/testdata/conformance/qb_gfx_mode9.bas`
```basic
'$DIALECT: QB
' qb_gfx_mode9: the whole original font in SCREEN 9 (640 x 350, 8x14 cells): units 32-126, the 20 box and block characters, the hollow box, a frame of box glyphs that join, and a filled circle with the 0.7292 aspect (P4c F4)
PRINT "SCREEN 9: the font"
SCREEN 9
COLOR 14, 1
CLS
FOR u = 32 TO 126
    PRINT CHR$(u);
NEXT
PRINT
FOR u = 176 TO 254
    SELECT CASE u
        CASE 176 TO 180, 191 TO 197, 217 TO 223, 254
            PRINT CHR$(u); " ";
    END SELECT
NEXT
PRINT CHR$(1)
COLOR 15
LOCATE 6, 10
PRINT CHR$(218); STRING$(20, 196); CHR$(191)
FOR r = 7 TO 9
    LOCATE r, 10
    PRINT CHR$(179); STRING$(20, 32); CHR$(179)
NEXT
LOCATE 10, 10
PRINT CHR$(192); STRING$(20, 196); CHR$(217)
CIRCLE (480, 250), 80, 12
PAINT (480, 250), 4, 12
```

File: `internal/wasbas/testdata/conformance/qb_gfx_mode9.out`
```text
SCREEN 9: the font
```

File: `internal/wasbas/testdata/conformance/qb_gfx_mode12.bas`
```basic
'$DIALECT: QB
' qb_gfx_mode12: a SCREEN 12 scene (640 x 480, 8x16 cells): a pie of five arcs with radius lines, six concentric circles, a grid of PSET dots and a text row (P4c F4)
PRINT "SCREEN 12: 640 x 480"
SCREEN 12
CIRCLE (320, 240), 150, 9, -.5, -1.7
CIRCLE (320, 240), 150, 10, -1.7, -2.9
CIRCLE (320, 240), 150, 11, -2.9, -4.1
CIRCLE (320, 240), 150, 12, -4.1, -5.3
CIRCLE (320, 240), 150, 13, -5.3, -.5
FOR r = 10 TO 60 STEP 10
    CIRCLE (80, 400), r, r \ 10 + 1
NEXT
FOR y = 20 TO 100 STEP 8
    FOR x = 500 TO 620 STEP 8
        PSET (x, y), 14
    NEXT
NEXT
LOCATE 2, 2
PRINT "MODE 12: 30 rows of 80 columns, 16 colours"
```

File: `internal/wasbas/testdata/conformance/qb_gfx_mode12.out`
```text
SCREEN 12: 640 x 480
```

File: `internal/wasbas/testdata/conformance/qb_gfx_mode13.bas`
```basic
'$DIALECT: QB
' qb_gfx_mode13: the default SCREEN 13 palette as a 16 x 16 grid of all 256 entries, then PALETTE changes entries 0 and 255 (P4c F4)
PRINT "SCREEN 13: 256 colours"
SCREEN 13
FOR c = 0 TO 255
    x = (c MOD 16) * 20
    y = (c \ 16) * 12
    LINE (x, y)-(x + 18, y + 10), c, BF
NEXT
PALETTE 0, &H100808
PALETTE 255, &H3F3F00
```

File: `internal/wasbas/testdata/conformance/qb_gfx_mode13.out`
```text
SCREEN 13: 256 colours
```

File: `internal/wasbas/testdata/conformance/qb_gfx_frames.bas`
```basic
'$DIALECT: QB
' qb_gfx_frames: a per-pixel PSET effect over four frames, each shown by the classic frame sync pair WAIT &H3DA, 8, 8 / WAIT &H3DA, 8 (P4c F4)
DEFINT A-Z
PRINT "four frames"
SCREEN 13
FOR f = 0 TO 3
    FOR y = 0 TO 79
        FOR x = 0 TO 127
            PSET (96 + x, 60 + y), 32 + ((x XOR y) + f * 8) MOD 216
        NEXT
    NEXT
    WAIT &H3DA, 8, 8
    WAIT &H3DA, 8
NEXT
```

File: `internal/wasbas/testdata/conformance/qb_gfx_frames.out`
```text
four frames
```

File: `internal/wasbas/testdata/conformance/qb_gfx_console.bas`
```basic
'$DIALECT: QB
' qb_gfx_console: SCREEN 0 after a graphics screen gives the console back: PRINT, the zone comma, CLS, COLOR and LOCATE forward to it, PRINT in a graphics mode never reaches stdout, and PSET and a bad LOCATE raise error 5 (P4c F4)
ON ERROR GOTO Trap
SCREEN 13
PRINT "drawn"
LINE (0, 0)-(319, 199), 4, BF
SCREEN 0
PRINT "gone"
CLS
COLOR 14, 1
PRINT "a", "b"
LOCATE 4, 3
PRINT "row 4";
PSET (1, 1), 2
COLOR 31
LOCATE 26, 1
LOCATE 6, 1
PRINT "errors:"; e$
END

Trap:
e$ = e$ + STR$(ERR)
RESUME NEXT
```

File: `internal/wasbas/testdata/conformance/qb_gfx_console.out`
```text
gone
a             b
row 4errors: 5 5
```

File: `internal/wasbas/testdata/conformance/qb_gfx_console.screen`
```text
a             b


  row 4

errors: 5 5
```
Derivation (`qb_gfx_console`):
- **stdout.**
  - "drawn" goes to the framebuffer of SCREEN 13, not to stdout.
  - The stream is append-only:
    - "gone" and a newline;
    - "a", the zone spaces from column 2 to the next zone at column 15 (13 spaces), "b" and a newline;
    - "row 4" with no newline;
    - "errors: 5 5" and a newline.
  - LOCATE and CLS move only the console grid, never the stream.
- **Screen.**
  - CLS clears "gone".
  - Row 1 is "a", 13 spaces and "b". "row 4" is at row 4, column 3, and the error line is at row 6.
  - Rows are rendered without trailing spaces, and trailing empty rows are dropped.
- **Errors.**
  - PSET in SCREEN 0 raises error 5.
  - `COLOR 31` is 15 on the console (16–31 map to 0–15), so it raises nothing.
  - `LOCATE 26, 1` is outside the 25 console rows, so the console raises error 5.

- [ ] **Step 3: Run the unit tests and see them fail**

```bash
go test ./internal/wasbas/conformance -run '(?i)(TestLoad|TestCheckComparesOutcome)' -count=1
go test ./cmd/wasbas-dev -run TestQBShot -count=1
```
Expected:
- **conformance:** FAIL with a build failure, `unknown field Pix in struct literal` (of `Case` and of `Outcome`).
- **cmd/wasbas-dev:** FAIL, because `TestQBShot` gets exit 2 (`unknown command "qbshot"`).

- [ ] **Step 4: Read, lint and compare `.pix` in the conformance package**

Edit: `internal/wasbas/conformance/conformance.go`
Old:
```go
	errorSpecRE = regexp.MustCompile(`^([0-9]+)[[:blank:]]*@[[:blank:]]*([0-9]+)$`)
)
```
New:
```go
	errorSpecRE = regexp.MustCompile(`^([0-9]+)[[:blank:]]*@[[:blank:]]*([0-9]+)$`)
	pixRE       = regexp.MustCompile(`^[0-9a-f]{16}\n$`)
)
```

Edit: `internal/wasbas/conformance/conformance.go`
Old:
```go
	Screen   *string // .screen if present
	Error    *ExpectedError
```
New:
```go
	Screen   *string // .screen if present
	Pix      *string // .pix hash if present: 16 lowercase hex digits (P4c F.8)
	Error    *ExpectedError
```

Edit: `internal/wasbas/conformance/conformance.go`
Old:
```go
	ErrorNumber int // 0 if none
	ErrorLine   int
}
```
New:
```go
	ErrorNumber int // 0 if none
	ErrorLine   int
	Pix         string // the run's PixelHash; "" without a QB screen (P4c F.8)
}
```

Edit: `internal/wasbas/conformance/conformance.go`
Old:
```go
		case ".out", ".in", ".screen":
		default:
			problems = append(problems, n+": unexpected file (allowed: .bas .out .in .screen)")
```
New:
```go
		case ".out", ".in", ".screen", ".pix":
		default:
			problems = append(problems, n+": unexpected file (allowed: .bas .out .in .screen .pix)")
```

Edit: `internal/wasbas/conformance/conformance.go`
Old:
```go
		c.Screen = &text
	}
	if c.Error != nil {
```
New:
```go
		c.Screen = &text
	}
	if present[name+".pix"] {
		if c.Endless {
			return nil, fmt.Errorf("%s.bas: an endless case must not have %s.pix", name, name)
		}
		text, err := readText(filepath.Join(dir, name+".pix"))
		if err != nil {
			return nil, err
		}
		if !pixRE.MatchString(text) {
			return nil, fmt.Errorf("%s.pix: must be one line of 16 lowercase hex digits (P4c F.8)", name)
		}
		hash := strings.TrimSuffix(text, "\n")
		c.Pix = &hash
	}
	if c.Error != nil {
```

Edit: `internal/wasbas/conformance/conformance.go`
Old:
```go
// Check compares o with the expectations; the error message includes a line
// diff of stdout. Endless cases check only o.Stop == "step_limit". The exit
// code is compared only for runs that end with stop "done".
```
New:
```go
// Check compares o with the expectations; the error message includes a line
// diff of stdout. Endless cases check only o.Stop == "step_limit". The exit
// code is compared only for runs that end with stop "done". The pixel hash
// is compared when the case has a .pix file (P4c F.8).
```

Edit: `internal/wasbas/conformance/conformance.go`
Old:
```go
	if c.Screen != nil && o.Screen != *c.Screen {
		probs = append(probs, "screen differs:\n"+lineDiff(*c.Screen, o.Screen))
	}
```
New:
```go
	if c.Screen != nil && o.Screen != *c.Screen {
		probs = append(probs, "screen differs:\n"+lineDiff(*c.Screen, o.Screen))
	}
	if c.Pix != nil && o.Pix != *c.Pix {
		probs = append(probs, fmt.Sprintf("pix = %q, want %q", o.Pix, *c.Pix))
	}
```

Edit: `internal/wasbas/conformance/run_test.go`
Old:
```go
import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"
```
New:
```go
import (
	"context"
	"flag"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"
```

Edit: `internal/wasbas/conformance/run_test.go`
Old:
```go
const endlessMaxSteps = 200_000
```
New:
```go
const endlessMaxSteps = 200_000

// updatePix makes TestConformance write each missing .pix file from the L0
// run of a finite case that ends with a QB screen shown (P4c F.8). It never
// overwrites a file: delete the .pix first to regenerate it.
var updatePix = flag.Bool("update-pix", false, "write missing .pix files from the L0 run")
```

Edit: `internal/wasbas/conformance/run_test.go`
Old:
```go
	r := interp.Run(ctx, res.Module, opts)
	o := Outcome{Stop: string(r.Stop), ExitCode: r.ExitCode, Stdout: r.Stdout, Screen: r.Screen}
```
New:
```go
	r := interp.Run(ctx, res.Module, opts)
	o := Outcome{Stop: string(r.Stop), ExitCode: r.ExitCode, Stdout: r.Stdout, Screen: r.Screen, Pix: r.PixelHash}
	if *updatePix && spec.level == ir.L0 && !c.Endless && c.Pix == nil && r.PixelHash != "" {
		writePix(t, c, r.PixelHash)
	}
```

Edit: `internal/wasbas/conformance/run_test.go`
Old:
```go
// buildCase compiles the case to wasm for one profile and validates it again.
```
New:
```go
// writePix writes <name>.pix next to the case: the hash and one newline.
func writePix(t *testing.T, c *Case, hash string) {
	t.Helper()
	path := strings.TrimSuffix(c.Path, ".bas") + ".pix"
	if err := os.WriteFile(path, []byte(hash+"\n"), 0o644); err != nil {
		t.Errorf("write %s: %v", path, err)
		return
	}
	t.Logf("wrote %s.pix (%s)", c.Name, hash)
}

// buildCase compiles the case to wasm for one profile and validates it again.
```

- [ ] **Step 5: Add `pix` to the suite manifest, and add qbshot**

Edit: `cmd/wasbas-dev/suite.go`
Old:
```go
type suiteOutcome struct {
	Stop     string      `json:"stop"`
	ExitCode int         `json:"exit_code"`
	Stdout   string      `json:"stdout"`
	Screen   *string     `json:"screen"`
	Error    *suiteError `json:"error"`
}
```
New:
```go
// suiteOutcome is expect or interp of a case. Pix is the pixel hash (P4c
// F.8): the .pix file in expect (null without one), the L1 run's PixelHash
// in interp ("" without a QB screen).
type suiteOutcome struct {
	Stop     string      `json:"stop"`
	ExitCode int         `json:"exit_code"`
	Stdout   string      `json:"stdout"`
	Screen   *string     `json:"screen"`
	Error    *suiteError `json:"error"`
	Pix      *string     `json:"pix"`
}
```

Edit: `cmd/wasbas-dev/suite.go`
Old:
```go
	sc.Expect = suiteOutcome{Stop: c.Stop, ExitCode: c.ExitCode, Stdout: c.Stdout, Screen: c.Screen}
```
New:
```go
	sc.Expect = suiteOutcome{Stop: c.Stop, ExitCode: c.ExitCode, Stdout: c.Stdout, Screen: c.Screen, Pix: c.Pix}
```

Edit: `cmd/wasbas-dev/suite.go`
Old:
```go
			screen := r.Screen
			sc.Interp = &suiteOutcome{Stop: string(r.Stop), ExitCode: r.ExitCode, Stdout: r.Stdout, Screen: &screen}
```
New:
```go
			screen, pix := r.Screen, r.PixelHash
			sc.Interp = &suiteOutcome{Stop: string(r.Stop), ExitCode: r.ExitCode, Stdout: r.Stdout, Screen: &screen, Pix: &pix}
```

Edit: `cmd/wasbas-dev/main.go`
Old:
```go
//	wasbas-dev numcorpus --out FILE [--seed N]
```
New:
```go
//	wasbas-dev numcorpus --out FILE [--seed N]
//	wasbas-dev qbshot [--scale N] [--frames N] [--steps N] PATH OUT.png
```

File: `cmd/wasbas-dev/qbshot.go`
```go
package main

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"io"
	"os"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

func init() {
	register("qbshot", "[--scale N] [--frames N] [--steps N] PATH OUT.png", cmdQBShot)
}

// cmdQBShot compiles PATH, runs it at L0 without stdin or keys and writes the
// QB screen shown at the end of the run as an RGB PNG for review (P4c F.8,
// CR-F21). Each QB pixel becomes an N x N block (--scale, default 2, no
// aspect correction). --frames is the frame limit of the run (default 0:
// none), so a WAIT loop that never ends shows its frame N. --steps is the
// step limit of the run (default 0: the interpreter's 50M); a demo shown
// at a late frame needs a higher one. It prints the
// size, the pixel hash and the stop, and exits 1 when the run ends without a
// QB screen.
func cmdQBShot(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("qbshot", stderr)
	scale := fl.Int("scale", 2, "output pixels per QB pixel, 1-8")
	frames := fl.Int("frames", 0, "frame limit of the run (0: none)")
	steps := fl.Int64("steps", 0, "step limit of the run (0: the interpreter default)")
	pos, err := parseFlags(fl, args)
	if err != nil {
		return exitUsage
	}
	if len(pos) != 2 || *scale < 1 || *scale > 8 || *frames < 0 || *steps < 0 {
		fmt.Fprintln(stderr, "qbshot: want PATH and OUT.png, --scale in 1..8, --frames >= 0 and --steps >= 0")
		return exitUsage
	}
	p, ok := loadProject(pos[0], stderr)
	if !ok {
		return exitUsage
	}
	ctx := context.Background()
	res := compiler.IR(ctx, p, ir.L0, ir.ProfileNone)
	printDiags(stderr, res.FileSet, res.Diagnostics)
	if res.Module == nil {
		return moduleExit(res.Diagnostics)
	}
	r := interp.Run(ctx, res.Module, interp.Options{MaxFrames: *frames, MaxSteps: *steps})
	f := r.QBFrame
	if f.W == 0 {
		fmt.Fprintf(stderr, "qbshot: the run ended with stop %s and no QB screen\n", r.Stop)
		return exitCompile // exit 1 (F.8)
	}
	s := *scale
	img := image.NewRGBA(image.Rect(0, 0, f.W*s, f.H*s))
	for y := 0; y < f.H*s; y++ {
		for x := 0; x < f.W*s; x++ {
			i := 3 * int(f.Pix[(y/s)*f.W+x/s])
			img.SetRGBA(x, y, color.RGBA{R: f.Pal[i], G: f.Pal[i+1], B: f.Pal[i+2], A: 255})
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		fmt.Fprintf(stderr, "qbshot: %v\n", err)
		return exitInternal
	}
	if err := os.WriteFile(pos[1], buf.Bytes(), 0o644); err != nil {
		fmt.Fprintf(stderr, "qbshot: %v\n", err)
		return exitUsage
	}
	fmt.Fprintf(stdout, "%s %dx%d hash %s stop %s\n", pos[1], f.W, f.H, r.PixelHash, r.Stop)
	return exitOK
}
```
The image is fully opaque, so `png.Encode` writes an RGB PNG (colour type 2).

- [ ] **Step 6: Compare the pixel hash in the Node suite**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  if (e.screen !== null && e.screen !== undefined && r.screen !== e.screen) {
    problems.push('screen differs from .screen:\n' + lineDiff(e.screen, r.screen));
  }
```
New:
```js
  if (e.screen !== null && e.screen !== undefined && r.screen !== e.screen) {
    problems.push('screen differs from .screen:\n' + lineDiff(e.screen, r.screen));
  }
  if (typeof e.pix === 'string' && r.pix !== e.pix) problems.push(`pix: want ${e.pix}, got ${r.pix || '""'}`);
```

Edit: `scripts/test-wasbas.mjs`
Old:
```js
    if (r.exitCode !== i.exit_code) problems.push(`exit code: interp ${i.exit_code}, wasm ${r.exitCode}`);
```
New:
```js
    if (r.exitCode !== i.exit_code) problems.push(`exit code: interp ${i.exit_code}, wasm ${r.exitCode}`);
    if (r.pix !== (i.pix ?? '')) problems.push(`pix: interp ${i.pix || '""'}, wasm ${r.pix || '""'}`);
```

- [ ] **Step 7: Generate the twelve `.pix` files**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_gfx' -update-pix -count=1 -v 2>&1 | grep -c 'wrote qb_gfx_'
git status --porcelain --untracked-files=all -- internal/wasbas/testdata/conformance | grep '\.pix$'
```
Expected:
- The first command prints `12`.
- The second lists exactly these 12 untracked files: `qb_gfx_line.pix`, `qb_gfx_circle.pix`, `qb_gfx_paint.pix`, `qb_gfx_draw.pix`, `qb_gfx_text.pix`, `qb_gfx_mode1.pix`, `qb_gfx_mode2.pix`, `qb_gfx_mode7.pix`, `qb_gfx_mode9.pix`, `qb_gfx_mode12.pix`, `qb_gfx_mode13.pix` and `qb_gfx_frames.pix`.
- `qb_gfx_screen` and `qb_gfx_console` end in SCREEN 0, so they get none.
- If the counts differ, a program does not end as its comment says. Fix the F4 program, or stop and report for an F3 program.

Review every frame once with qbshot. The PNGs go to a scratch folder outside the repo.

```bash
mkdir -p C:/disposable/wasbas/p4c/qbshots
for n in line circle paint draw text mode1 mode2 mode7 mode9 mode12 mode13 frames; do go run ./cmd/wasbas-dev qbshot internal/wasbas/testdata/conformance/qb_gfx_$n.bas C:/disposable/wasbas/p4c/qbshots/qb_gfx_$n.png || echo "FAIL $n"; cat internal/wasbas/testdata/conformance/qb_gfx_$n.pix; done
go run ./cmd/wasbas-dev qbshot internal/wasbas/testdata/conformance/qb_gfx_console.bas C:/disposable/wasbas/p4c/qbshots/none.png; echo "exit $?"
```
Expected:
- 12 pairs of lines: `…qb_gfx_<n>.png WxH hash H stop done`, then the `.pix` content, which equals H. There is no `FAIL` line.
- The last command reports no QB screen and prints `exit 1`.

Then open each PNG with the Read tool and check it against this list. Coordinates are QB pixels; the PNG is 2× larger.
- **line** (320×200):
  - Small marks in the top 20 rows: a red shallow line at the far left, the outlined box at x 40–44 and the filled box at x 50–54.
  - A light green line along y 190 to the right edge, and a light red line falling to (310, 195).
- **circle** (640×480), along y 100:
  - a green circle (x 100);
  - a cyan quarter arc above and right of x 200;
  - a red upper-left quarter pie with two radius lines (x 300);
  - a magenta ellipse twice as wide as tall (x 400);
  - one brown pixel (x 500).
- **paint** (320×200), top left:
  - the box 10–30 is filled violet (entry 2 after `PALETTE 2, &H3F0010`) inside a red border;
  - the box 40–60 is split: magenta left half, orange right half (entry 6);
  - the box 70–90 has a cyan left part, a cyan wall at x 80 and a black right part;
  - the dark grey ellipse at (120, 20) is filled light green.
- **draw** (320×200), top 30 rows:
  - a white dash at (5, 5), a green square (10–15), a cyan zigzag (30–38), a red dash (50–54) and a red corner at (60, 10);
  - a magenta dash (67–70) and a brown tick up from (80, 10);
  - a dark grey box with a light grey border (100–110 × 20–30);
  - light blue segments down to (125, 20), a light green hook at x 130–132, and one light cyan pixel at (131, 12).
- **text** (320×200):
  - everything is blue except the green bottom row;
  - the top row shows yellow "A" and, at x 112, "B";
  - the second row shows a full block, a hollow box and a line through the cell middle;
  - "xy" is at the right end of the second-last row and "z" on green at the bottom left.
- **mode1** (320×200):
  - a cyan frame around the edge, a blue filled box at the top left and a white circle filled cyan at the top right;
  - a white dashed box at the bottom with "MODE 1" inside.
- **mode2** (640×200, white on black):
  - four dashed lines with different patterns at the top, and a large frame;
  - a flat ellipse, a round circle, a solid box with a black inner box, and one text row inside the frame.
- **mode7** (320×200):
  - 16 bars from black to white across the top half, with one blue dot at (10, 10) in the black bar;
  - "COLOURS" in white on blue, followed by B to O in colours 2–15;
  - a yellow house shape.
- **mode9** (640×350):
  - blue background; two rows with all of ASCII in yellow;
  - one row of the 20 box and block characters, followed by a hollow box;
  - a white box-drawing frame whose corners and edges join without gaps;
  - a light red circle filled dark red at the lower right.
- **mode12** (640×480):
  - five pie arcs in light blue, light green, light cyan, light red and light magenta, with radius lines meeting at (320, 240);
  - six concentric circles at the lower left;
  - yellow dots at the upper right and a text row at the top left.
- **mode13** (320×200):
  - a 16×16 grid of cells: the first row holds the 16 CGA colours, the second a grey ramp, then rows of hues that get darker toward the bottom;
  - dark blue-grey gaps (entry 0);
  - the last cell is cyan, and the cells just before it are black.
- **frames** (320×200): a 128×80 patch at (96, 60) of diagonal XOR stripes in hue colours, and black everywhere else.

On a mismatch:
- for an F4 program, delete its `.pix`, fix the program, and run the generate command again;
- for an F3 program or `qbscreen.bas`, stop and report.

- [ ] **Step 8: Run the tests and see them pass**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_gfx' -count=1
go test ./internal/wasbas/conformance -run '(?i)(TestLoad|TestCheckComparesOutcome|TestCorpusLint|TestCorpusCounts)' -count=1
go test ./cmd/wasbas-dev -run '(?i)(TestQBShot|TestBuildSuite)' -count=1
npm run test:wasbas
```
Expected:
- **Three `ok` lines.** The first command compares all 14 `qb_gfx_*` cases at L0, L1, three chaos seeds of L2-IDE and L2-Release, and the twelve `.pix` hashes match at every level.
- **`npm run test:wasbas` exits 0.**
  - It reports 8 more cases than before this task.
  - Every wasm build matches both `expect.pix` and the Go `interp.pix`, in every profile and chaos seed.
- **A `pix: interp …, wasm …` failure** means Go and JS draw or hash a frame differently. Stop and report the case, the profile and both hashes.
  - If only `qb_gfx_circle` or `qb_gfx_mode12` is affected, mention the trig risk of CR-F19 in the report.
  - Do not edit F1's hash code or F3's programs on your own.

- [ ] **Step 9: Check the formatting**

```bash
gofmt -l internal/wasbas/conformance cmd/wasbas-dev
```
Expected: no output.

- [ ] **Step 10: Analyze the graph changes**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected: the report must not say `partial: true` or `truncated: true`. If it does, run it again.
- **Changed symbols:**
  - `Load`, `loadCase`, `Check`, `Case` and `Outcome` (conformance);
  - `runCase`;
  - `suiteOutcome` and `buildCase` (suite.go);
  - `TestLoadAcceptsQBPrefixes`, `TestLoadRejectsBadCorpus` and `TestCheckComparesOutcome`;
  - `compareRun` (if JS is indexed).
- **New symbols:** `pixRE`, `updatePix`, `writePix`, `cmdQBShot` and `TestQBShot`.
- **The testdata files** appear at most as file-level changes.
- **Changes outside this task's paths** belong to other sessions. Leave them alone.

- [ ] **Step 11: Commit**

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): .pix pixel hashes for QB screen programs, -update-pix, wasbas-dev qbshot, Node pixel parity and eight QB screen programs" -- internal/wasbas/conformance/conformance.go internal/wasbas/conformance/run_test.go internal/wasbas/conformance/conformance_test.go cmd/wasbas-dev/qbshot.go cmd/wasbas-dev/suite.go cmd/wasbas-dev/main.go cmd/wasbas-dev/main_test.go scripts/test-wasbas.mjs internal/wasbas/testdata/conformance/qb_gfx_mode1.bas internal/wasbas/testdata/conformance/qb_gfx_mode1.out internal/wasbas/testdata/conformance/qb_gfx_mode2.bas internal/wasbas/testdata/conformance/qb_gfx_mode2.out internal/wasbas/testdata/conformance/qb_gfx_mode7.bas internal/wasbas/testdata/conformance/qb_gfx_mode7.out internal/wasbas/testdata/conformance/qb_gfx_mode9.bas internal/wasbas/testdata/conformance/qb_gfx_mode9.out internal/wasbas/testdata/conformance/qb_gfx_mode12.bas internal/wasbas/testdata/conformance/qb_gfx_mode12.out internal/wasbas/testdata/conformance/qb_gfx_mode13.bas internal/wasbas/testdata/conformance/qb_gfx_mode13.out internal/wasbas/testdata/conformance/qb_gfx_frames.bas internal/wasbas/testdata/conformance/qb_gfx_frames.out internal/wasbas/testdata/conformance/qb_gfx_console.bas internal/wasbas/testdata/conformance/qb_gfx_console.out internal/wasbas/testdata/conformance/qb_gfx_console.screen internal/wasbas/testdata/conformance/qb_gfx_line.pix internal/wasbas/testdata/conformance/qb_gfx_circle.pix internal/wasbas/testdata/conformance/qb_gfx_paint.pix internal/wasbas/testdata/conformance/qb_gfx_draw.pix internal/wasbas/testdata/conformance/qb_gfx_text.pix internal/wasbas/testdata/conformance/qb_gfx_mode1.pix internal/wasbas/testdata/conformance/qb_gfx_mode2.pix internal/wasbas/testdata/conformance/qb_gfx_mode7.pix internal/wasbas/testdata/conformance/qb_gfx_mode9.pix internal/wasbas/testdata/conformance/qb_gfx_mode12.pix internal/wasbas/testdata/conformance/qb_gfx_mode13.pix internal/wasbas/testdata/conformance/qb_gfx_frames.pix
```
Expected: one commit on main with exactly these 37 paths.

---

## Self-review

**1. Spec coverage (Goal → tasks → what pins it).**

| Goal item | Task | Pinned by |
|---|---|---|
| WB4102, WB4105 and the partial handbook state | F0 | catalog count 145 and its templates, the i18n test, the sema pending set (CR-F1), manual `TestFresh` |
| `wb_gfx.qb_present` in Go and JS, with the FNV-1a hash | F1 | the hand-written FNV loop and the vector `"a"` (CR-F2), the JS BigInt loop, the twelve `.pix` files in Node (F4) |
| Statements → `QBCallStmt`, `POINT`, the inclusion bit, the `__Pix` intrinsics, `wb_qb_flush` | F2 (CR-F17) | parse and sema goldens, `TestQBFlush`, the debug-map exports, `l2/qb_flush.bas` |
| Modes, LINE, CIRCLE, PAINT, PALETTE, POINT, the WAIT frame sync, the PSET fast path | F3a (CR-F18, CR-F19) | four readback programs, `TestQBPalette`, `TestQBWait`, three sema lines |
| DRAW, the original 8×8 font, text in graphics modes, the redirect | F3b (CR-F20) | two readback programs; F3a's programs keep their `.out` |
| `.pix`, `-update-pix`, qbshot, Node pixel parity | F4 (CR-F21) | `Load`/`Check` unit tests, `TestQBShot`, 12 `.pix` files × 6 Go runs, every wasm build in Node |

**2. Contract stability.**
- No line of §F.1–F.10 that another part anchors on changed after chunk 1. CR-F17 to CR-F21 only add rules or files inside Part F.
- Two corrections went out:
  - the chunk 1 erratum (F1 Step 9 Expected line);
  - the CR-F18 erratum: the handbook word for `WAIT &H3DA, 8` belongs to Part L (L3).
- The only rules for another part are CR-F18 (a) and (b) for G1's `runner.js`:
  - (a) present the gfx2d device only when `host.gfx.open`;
  - (b) call no `wb_qb_flush` at yields after the first completed Flip; the flush at exit stays.

  The coordinator has relayed them.

**3. Names used across tasks** (checked for one spelling each):
- **IR and runner:**
  - `ast.QBCallStmt`, `ast.QBNeedScreen` and `File.QBNeeds`;
  - `ir.Module.QBFlush` and the export `wb_qb_flush`;
  - `wb_gfx.qb_present` with `IdxQbPresent = 79`.
- **Go results and the suite:**
  - `Media.QBPresent`/`PixelHash`/`QBFrame()`;
  - `interp.Result.PixelHash`/`QBFrame`;
  - `Case.Pix` (pointer) and `Outcome.Pix`;
  - manifest `expect.pix`/`interp.pix`, and Node `out.pix`/`r.pix`.
- **Prelude procedures:**
  - drawing: `__QbScreen`, `__QbSetMode`, `__QbPSet`, `__QbLine`, `__QbCircle`, `__QbPaint`, `__QbDraw`, `__QbPalette`, `__QbPoint`, `__QbWait`, `__QbFlush`;
  - text: `__QbScrCls`, `__QbScrColor`, `__QbScrLocate`, `__QbPrint`, `__QbPrintZone`.
- **Module variables** are lower-camel `__qb…`.
- **No case-insensitive clash.** For example, `__qbDrawT` (variable) and `__QbDrawTo` (procedure) are different names.

**4. Placeholder scan.**
- No TBD or "similar to" remains.
- Every `.out` value is derived by hand, with the derivation next to it.
- The `.pix` values are generated on purpose, because no executor can derive an FNV hash by hand (CR-F2). They are reviewed with qbshot and pinned across engines by Node.
- Each Old block quotes:
  - the current repo, for F0–F2 and F4;
  - or the New text of an earlier F task, for F3b on F3a's `qbscreen.bas`. Those anchors were rechecked against F-3.md.
- No other part edits F4's files (CR-F21). The font text is complete: 29 lines × 64 hex digits, and a map of 80 digits.

**5. Test economy (P4b-1 §12).**
- Each task adds the smallest set that sees its behaviour: readback programs for pixels, Go tests only for what stdout cannot show (palette bytes, frame counting), and one CLI test.
- Each task runs only:
  - the packages it touches;
  - the `qb_gfx` conformance subset;
  - the corpus lint and counts;
  - the Node suite only where JS changes or cross-engine parity is the point (F1, F4).
- No repo-wide `go test ./...` and no `go build ./...`.

**6. Risks and mitigations.**
- **Trig last bit** (CIRCLE arc boundaries and radius ends, DRAW TA other than multiples of 90°):
  - the programs avoid boundary pixels and ends at .5 (values listed in F4 Step 2);
  - a Node `pix` mismatch stops the task with both hashes.
- **Go interpreter speed.** PSET is about 1 µs, a scrolled text line is one pass over the screen, and PAINT is linear in its area.
  - The programs keep loops and fills small, and the largest loop (`qb_gfx_frames`) has about 41k PSETs.
  - Demo frame rates are measured in Node by Part L, not by `go test`.
- **The heap counter only grows.**
  - PSET, POINT, text, scrolling, WAIT and the flush allocate nothing per call.
  - PAINT's stack is one local array that doubles.
  - The font is decoded once per run.
- **HIGH impact.** `qbRedirect` (F3b) may be rated HIGH. The step then stops and waits for the coordinator's go, as the protocol says.
- **Order of first contact.**
  - Node first runs QB frames in F4 (batch 11).
  - The browser shows the QB canvas only after G1 (batch 12). Until then, programs run and hash correctly, but the runner page draws nothing for them.
- **Files on Windows.** `.pix` CRLF is normalized. `-update-pix` never overwrites a file; to regenerate, delete the `.pix` first.
- **Font originality.** It is stated in F3b Step 4 and in the `__QbFontInit` comment: the font was drawn by hand for WasBas, and not copied from or derived from IBM/VGA ROM fonts, CP437 font files or any other font.

**7. Hand-offs to other parts.**
- **G1:**
  - CR-F18 (a) and (b);
  - the qb device and flush rules of §F.7;
  - `host.qbScreen` for runner tests.
- **H1:** the same `QBCallStmt` path and the `Need` bit (§F.3, §F.4). H1 does not touch `qbscreen.bas` or `qb_redirect.go`.
- **J1, J2:** their anchors in §F.4–F.7 are unchanged. F3b and J2 share batch 10 but no file.
- **L1:** `qbc_` graphics programs follow CR-F13 and get `.pix` files with `-update-pix` (CR-F21). TA only in multiples of 90 for `.pix` programs (CR-F20).
- **L2:** demos use `WAIT &H3DA, 8` (CR-F18), the PSET fast path, the DRAW rules (CR-F20), PRINT in graphics modes, and `qbshot --frames N` for review.
- **L3:**
  - §F.10;
  - the `WAIT &H3DA, 8` handbook word (CR-F18 erratum);
  - the differences of CR-F20 item 5;
  - `shot.html` loading `qb-screen.js`.

**8. Execution order and commits.**
- **Batches:** F0 and F1 in batch 8, F2 in batch 9, F3a then F3b in batch 10, F4 in batch 11.
- **Commits.** Each task commits exactly its own paths with `commit-paths.sh`:
  - F1: 15 paths;
  - F0 and F2: as listed in their tasks;
  - F3a: 12; F3b: 6; F4: 37.
- **Before each commit:** gofmt, then `detect-changes` (re-run when partial or truncated).
