# WasBas P4b — Part 0: overview and contract (QB dialect)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Part 0 has no tasks of its own. It is the binding contract for Parts A–E (phase P4b) and Parts F–L (phase P4c). Do not rename, retype or reinterpret anything defined here. A part may add names that stay internal to it, as long as they do not clash. Where this file says "Part X's plan defines", that plan is the contract for the Go shape, and later parts follow it.

**Goal:** WasBas runs classic QBasic programs. QB mode is turned on by `'$DIALECT: QB` on line 1 or by `"dialect": "qb"` in the manifest. It provides:
- QB names, suffixes and types; `DEFtype`; implicit variables and arrays; `SHARED`;
- line numbers, `GOSUB`, `ON … GOTO/GOSUB`, and `DATA` with unquoted items;
- `On Error`, `Resume`, `Erl` and `ERR`;
- `PRINT USING`, the QB console forms, and the QBasic random generator.

That is phase P4b. Phase P4c adds the QB graphics screens, `SOUND`/`PLAY`, per-program storage and text-file `OPEN`.

Both dialects also gain:
- the small integer types `Byte`, `SByte`, `Short` and `UShort`;
- `RuntimeError.Line` and `RuntimeError.File`.

The exit criteria are in section 2.

**Architecture:**
- **One carrier.** The dialect is a field of `source.File`, set from line 1 or from the manifest. The lexer, parser, sema and lowering read it per file. Modern files compile exactly as before.
- **No new keywords.** In QB files, the parser recognizes QB statements only at the start of a statement. Modern-only keywords become plain identifiers there.
- **Small integers live in i32,** always normalized (sign- or zero-extended). Checked narrowing reuses `OpCheckNarrow`/`OpTestNarrow` with a new range code. There is no new IR op and no new wasm feature.
- **On Error is procedure-local software unwinding** on top of P4a's catchable mode. A procedure that contains `On Error` is lowered in per-statement form. Its raise sites jump to a dispatcher block. `Resume` switches on the index of the failing statement.
- **Shared code instead of two hosts:**
  - QB console helpers, `PRINT USING`, the QB screen (P4c) and `PLAY` (P4c) are WasBas prelude source.
  - The QB RND and the CP437 maps are rtlib IR.
  - The Go interpreter runs the same IR, so it stays the oracle for text and pixels.
  - The hosts only present frames, play tones and keep files.

**Tech Stack:** as in P4a: Go 1.27.4 standard library only; vanilla classic-script JS; Node ≥ 22; Git Bash. The wasm features stay the P4a set. Nothing is loaded at run time: no fonts, no libraries, no network.

**Spec:** `docs/superpowers/specs/2026-12-04-wasbas-design.md` §3.2, §3.3, §3.6, §3.8, §3.11, §6.3, §6.4, §19 P4.

**Earlier contracts:**
- `…-wasbas-p1-0-overview.md`, `…-p3-0-overview.md`, `2026-12-08-wasbas-p4a-0-overview.md`, `…-wasbas-modules-demos.md`;
- for the handbook build: `2026-12-09-wasbas-manual-0-overview.md`.

Everything frozen there still holds unless section 1 here changes it.

**Plan files** (under `docs/superpowers/plans/`, git-ignored, committed by the coordinator through `commit-paths.sh`):
- `2026-12-09-wasbas-p4b-0-overview.md` (this file)
- P4b: `…-p4b-a-frontend.md`, `…-p4b-b-sema.md`, `…-p4b-c-backend.md`, `…-p4b-d-onerror.md`, `…-p4b-e-text-corpus-docs.md`
- P4c, written after P4b has landed and dated on the day they are written: `…-p4c-f-screen.md`, `…-p4c-g-runner.md`, `…-p4c-h-sound.md`, `…-p4c-j-files.md`, `…-p4c-k-save.md`, `…-p4c-l-corpus-docs.md`

**Research notes** in `C:/disposable/wasbas/p4b/`, with file:line facts at HEAD 5cbd56c6e: `recon-front.md`, `recon-back.md`, `recon-runtime.md`, `recon-tests.md`, `research-qb-rnd.md`. Line numbers may have moved; always confirm against the real file.

---

## 1. Decisions and spec amendments (P4b-1 … P4b-30)

This list wins over the spec for P4b and P4c. Each entry gives the decision, the reason (*Why*), the spec change (*Spec*) and what was rejected.

### Process

**P4b-1 Lean tests (user rule).**
- Every task gets minimal tests: exactly the checks §12 lists for it, plus what a reviewer needs to trust a tricky change.
- No stress, fuzz, property or exhaustive table suites.
- Conformance programs are the main proof of behaviour.
- There is one combined review per batch, and only for the batches §14 marks as risky.
- Every part plan writes "minimal tests" in each task.

*Spec:* §16 unchanged. *Rejected:* per-task reviews; tester/fix loops.

**P4b-2 Two phases under one contract.**
- **P4b** covers the language and the text console: Parts A–E.
- **P4c** covers the QB screen, sound, storage and `OPEN`: Parts F–L.
- The P4c part plans are written after P4b lands, against the real code. This file fixes every name that crosses parts or phases: AST nodes, prelude procedure names, registry rows, message names and diagnostic codes.
- Spec §19 P4 (the QB bullet and the four exit criteria) is met at the end of P4c. P4b has its own exit list (§2).

*Why:* one phase would be too large for one review cycle, and P4c needs host, IDE and server work that P4b does not touch.
*Decided by:* the coordinator on 2026-12-09, following the architect's recommendation. The user is told before execution and can still reverse it.
*Rejected:*
- one phase;
- a separate Part 0 for P4c (the cross-phase names would be decided twice).

### Dialect

**P4b-3 Dialect carrier.**
- `source.File` gains `Dialect source.Dialect`.
- `FileSet.Add` detects line 1 (§4.1).
- `FileSet.AddWithDialect(path, text, def)` uses `def` when line 1 has no `$DIALECT`. Sema passes the manifest default.
- Prelude files are always modern.
- The lexer and the parser read `f.Dialect`. The parser copies it into `ast.File.Dialect`.
- Sema keeps it in `Module.Dialect` and `Program.QBFiles`.
- Lowering finds the dialect of any node through `node.Span().Start.File`.
- `format.Source` returns a QB file unchanged.

*Spec:* §3.11 amended. The dialect belongs to each file. The manifest gives the default, and line 1 overrides it.
*Rejected:*
- an options parameter on `Tokenize`/`ParseFile` (every caller and test changes);
- one dialect per program (it would forbid a modern program that imports a QB module).

**P4b-4 QB files are QB.**
- In QB files, these 26 modern-only keywords lex as `IDENT`: `AndAlso Catch Class Continue CType DirectCast Enum False Finally Implements Import Inherits Interface IsNot Me MyBase New Nothing Operator OrElse Property Throw True Try TryCast TypeOf`.
- QB files therefore have no classes, interfaces, enums, `Try`/`Throw`, `Import` or lambdas with `New`.
- A modern file may `Import` a QB module.
- In a QB module that is not the entry, every `SUB`, `FUNCTION` and `TYPE` is Public. Everything else is Private.

*Why:* classic programs write `CONST TRUE = -1, FALSE = 0` and use `new`, `class` and `item` as names.
*Decided by:* the coordinator on 2026-12-09, following the architect's recommendation. The user is told before execution.
*Spec:* §3.11 gains this rule.
*Rejected:* QB as a superset of modern, which breaks those programs.

**P4b-5 No new keywords; QB statement words.**
- QB syntax that is not already a keyword is recognized by the parser only:
  - at the start of a statement,
  - in a QB file,
  - case-insensitively.

  The list is in §4.1.
- `lexer.Keywords()` and the keyword count do not change, and modern files parse exactly as before.
- A new package, `internal/wasbas/qbwords`, holds the table of unsupported QB words with their codes (§4.10). The parser uses it at statement start, and sema uses it for names in expressions.

*Rejected:* new keywords. They would break modern programs, the keyword pin and the handbook keyword list.

### Names and types

**P4b-6 Names, suffixes, implicit declarations and SHARED (QB files).**
- **Suffix types:** `%` Short (QB INTEGER), `&` Integer (QB LONG), `!` Single, `#` Double, `$` String.
- **Variable keys.** A variable's key is its folded base name plus a type character, so `a`, `a%` and `a$` are three variables. A name without a suffix takes its character from the DEF table in effect (default `!`).
- **Declared types win.** A name declared with `DIM a AS T` is found by its bare name, and also with the suffix that names T. Any other suffix gives WB2017.
- **One namespace.** Arrays and scalars share it: `a` and `a()` together give WB4106.
- **Implicit declarations.** An undeclared variable is created with the DEF type. An undeclared `a(i, j)` that is not a procedure or builtin creates an array of rank 2 with bounds Base..10 in each dimension. At module level both are globals; inside a procedure both are locals.
- **Visibility.** A procedure sees module-level variables only when they were declared `DIM SHARED` / `COMMON` or are named in its `SHARED` statement. Constants, TYPEs and procedures are always visible. A single-line `DEF FN` sees all module-level variables.
- **Defaults.** `Option Explicit` defaults to off in QB files; a QB file may still say `Option Explicit`. Parameters default to `ByRef` (§3.6).

*Spec:* §3.11 refined.
*Rejected:*
- separate array and scalar namespaces (QB allows them, but they need a second key space in every lookup);
- the spec's "arrays up to subscript 10" as a run-time grow.

**P4b-7 Small integers in both dialects.**
- New types `Byte` (u8), `SByte` (i8), `Short` (i16) and `UShort` (u16). They are basic type names, not keywords.
- They live in I32 values, struct fields and array elements, always normalized.
- New conversions: `CByte`, `CSByte`, `CShort`, `CUShort`.
- Implicit narrowing follows the existing rules: constants that fit convert, and other narrowing in modern files needs the C-function (WB2105).
- Overload resolution gains a tie-break (§6.6).
- `UInteger` and `ULong` stay out: they would need unsigned division and unsigned float conversion ops.

*Spec:*
- §3.2 is amended: arrays of small types store i32 elements in P4/P4c, and packed i8/i16 storage moves to P5.
- §3.2 is amended: `UInteger`/`ULong` are deferred.

*Rejected:*
- QB INTEGER as a QB-only special case (modern users also want `Byte`);
- packed arrays now (they touch IR types, codegen, the validator and the interp heap).

**P4b-8 QB numeric typing.**
- **Type names.** In QB files, `INTEGER` is `Short` and `LONG` is `Integer` (32-bit). There is no name for the 64-bit type.
- **Integer literals.** Without a suffix: Short if the value fits, else Integer if it fits 32 bits, else Double. `%` checks the Short range and `&` the 32-bit range.
- **Based literals.** `&H`/`&O`/`&B` without a suffix: up to &HFFFF the value is a Short with 16-bit two's complement (&HFFFF = -1). Up to &HFFFFFFFF it is an Integer with 32-bit two's complement.
- **Float literals.** Without a suffix: Single when the literal has at most 7 significant digits and no `D` exponent; otherwise Double.
- **Division and power.** `/` and `^` give Single unless an operand is Double.
- **Math builtins.** `Sqr Sin Cos Tan Atn Exp Log` get Single overloads, used when the argument is not Double.
- **Comparisons** give Short `-1`/`0`, not Boolean.
- **Booleans.** An explicit Boolean converts implicitly to numbers as `-1`/`0`.
- **Conversions.** `CInt` gives Short and `CLng` gives Integer.

*Why:* `PRINT 1/3` and `PRINT SQR(2)` must print QB's single-precision text, and `x% = (a > b)` must work.
*Spec:* §3.2, §3.3 and §3.11 are amended for QB files only.
*Rejected:* Double everywhere, which gives modern 16-digit output and breaks the look of classic programs.

**P4b-9 QB programs run checked.**
- A program that contains a QB file runs with `Option Checked On` in every module, unless the entry file says `Option Checked Off`.
- So INTEGER overflow raises error 6, as in QBasic.
- Modern-only programs keep their current rule. Short arithmetic in modern files wraps at 16 bits.

*Spec:* §3.11 "wraps at 32767" is replaced by "raises error 6 (Overflow)". The coordinator chose this so that QB programs behave as in QBasic.
*Rejected:*
- per-module checked flags (Main's body mixes modules);
- wrapping in QB mode.

**P4b-10 IR representation of small integers.**
- `OpCheckNarrow` and `OpTestNarrow` gain an AuxInt range code `ir.NarrowKind`:
  - 0 = I64 → I32 range (as today);
  - 1 = S8, 2 = U8, 3 = S16, 4 = U16, each on an I32 operand.
- The op returns the value unchanged or raises error 6.
- Wrapping in unchecked mode uses existing ops: `Shl`/`ShrS` by 24 or 16, or `And` 0xFF / 0xFFFF.

*Rejected:*
- a new op (it would touch the printer, verifier, constfold, codegen and interp twice);
- sign-extension wasm ops (a new feature and a new probe).

**P4b-11 Fixed-length strings.**
- `STRING * n` (n a constant from 1 to 32767) is `types.FixedStringOf(n)`. It is allowed in `Dim`, `Static`, `Shared`, `Common`, TYPE fields and array elements; anywhere else it gives WB2133.
- Reading such a variable gives a plain `String`.
- Every store pads with spaces or truncates to n (`rt_str_fix`). The default value is n spaces.
- `Len` gives n.
- For `ByRef`, a fixed string is compatible with `String`; the copy-out pads.

*Rejected:* a separate string representation.

**P4b-12 OPTION BASE.**
- `OPTION BASE 0|1` may appear once anywhere at the module level of a QB file and applies to the whole file:
  - arrays declared in the file without a lower bound;
  - implicit arrays;
  - `ReDim` without `To`;
  - TYPE field arrays.
- The value is kept in `Symbol.Base` and `types.Field.Base`.
- Any other value gives WB1033. A second `OPTION BASE` with a different value gives WB1033 as well.

*Spec:* §3.4 refined (per file).
*Rejected:* QB's "applies from here on" rule, which needs source-order tracking.

### Control flow and errors

**P4b-13 Line numbers and labels (QB files).**
- Numbered labels already work (`LabelStmt{Number:true}`).
- In QB files, `Name:` at the start of a line is a label even when a statement follows it on the same line.
- `THEN <number>` and `ELSE <number>` mean `GOTO <number>`.
- `NEXT a, b` closes two loops.
- `?` at the start of a statement means `PRINT`.

**P4b-14 GOSUB and ON.**
- **Return stack.** Each invocation of a procedure (Main included) that contains `GOSUB` or `ON … GOSUB` keeps its own return stack in locals: an i32 data array that is created on first use, plus a top index. Unwinding discards it, and suspension saves it in the frame.
- **`RETURN`:** pops and switches over the continuation blocks of that procedure. With an empty stack it raises error 3.
- **`RETURN label`:** pops, then jumps to the label.
- **Stack size:** the stack starts at 16 entries and doubles. A push beyond 65536 entries raises error 28.
- **`ON n GOTO|GOSUB`:**
  - n is rounded to Integer;
  - n < 0 or n > 255 raises error 5;
  - 1..count jumps;
  - any other n falls through.
- **Scope.** Targets must be labels in the same procedure.
- **Modern files.** `GOSUB` and `ON` give WB4004.

*Rejected:*
- one global GOSUB stack (stale entries after an unwind);
- RETURN through `call_indirect` (no tables).

**P4b-15 DATA.**
- In QB files, `DATA` items may be unquoted text that runs to the next comma, colon or end of line, with spaces trimmed (`DataItem.Raw`).
- `READ` into a string gives the raw text.
- `READ` into a number accepts the whole text if it is a valid number by `Val` rules; otherwise it raises error 13.
- DATA stays one table for the entry file. DATA in an imported module stays WB4003.

*Spec:* §3.11 "a table per module" is amended to "the entry file's table". No classic program needs per-module tables.

**P4b-16 On Error model.**
- **Scope.** A handler belongs to the procedure that runs `ON ERROR`, as in VB and QBX `ON LOCAL ERROR`. The handler label must be in the same procedure.
- **Propagation.** If the failing procedure has no active handler, the error unwinds to the caller. The caller's handler then treats the `CALL` statement as the failing statement, so `Resume Next` continues after the call and `Resume` runs the call again.
- **Matches QB 4.5.** The QB 4.5 help documents the same behavior:
  - "a backward search is made through the modules that invoked the module with the error";
  - `RESUME NEXT` continues "at the statement immediately following the last statement executed in the module containing the error handler that was used". That statement is the CALL.

  Sources: dos-help.soulsphere.org `qb45advr.hlp/x_at_L812a.html` and `x_dot_resumer.html`.
- **QB 4.5 handlers in procedures.** In QB 4.5 the handler line must be module-level code, even when `ON ERROR` runs inside a SUB. WasBas instead requires the label in the same procedure (WB2007 otherwise). Only programs that jump from a SUB to a module-level handler label are affected.
- **Statement forms:**
  - `ON [LOCAL] ERROR GOTO label | 0`;
  - `ON ERROR RESUME NEXT` (the VB-DOS form);
  - `RESUME`, `RESUME 0`, `RESUME NEXT`, `RESUME label`;
  - `ERROR n`;
  - `ERR` as an expression (it is `Err.Number`);
  - `ERL`: the last numbered line at or before the failing statement in source order, or 0.
- **Rules:**
  - `RESUME` without a pending error raises error 20.
  - `ON ERROR GOTO 0` inside a handler re-raises the pending error.
  - Leaving the procedure while inside a handler is silent; error 19 ("No RESUME") is not used.
  - `RESUME` and `ON ERROR GOTO` clear `Err`.
  - `RESUME` outside a procedure with `On Error` gives WB2405.
- **Try.** `Try` does not exist in QB files (P4b-4), so the two forms never meet in one procedure.

*Spec:* §3.8 amended. The model is procedure-local, and `ON ERROR RESUME NEXT` is added.
*Rejected:*
- a handler that runs on top of the failing frame and resumes inside the callee. QB 4.5 does not do this, and it would need a second stack discipline next to software unwinding;
- error 19.

**P4b-17 RuntimeError.Line and .File.**
- `RuntimeError` gains `ReadOnly Property Line As Integer` and `ReadOnly Property File As String`. They report the source line and the project path of the statement that raised (`__stmt`), prelude statements included.
- They read two statement tables. Lowering emits the tables only when a source mentions `.Line` or `.File` on a `RuntimeError` (`Program.StmtLines`); otherwise the getters return 0 and "".
- `Throw` already stores `__stmt` (lower/trystmt.go:237), so `Exception.New` does not change.
- The Go `interp.RuntimeError` gains `File string`.
- `memberName` and member declarations accept the keyword `Line` as a name.

*Rejected:* `Line` and `File` on `Exception` (they would change every exception golden).

### Text and builtins

**P4b-18 Text console in QB files.**
- These forms map to the `qb` prelude module: `CLS [n]`, `COLOR [f][, b]` (f 16–31 = f−16, no blink), `LOCATE [row][, col][, …]` (an omitted value keeps the current one; arguments 3–5 are ignored), `SLEEP [n]` (seconds), `INPUT$(n)` and `STRING$(n, c|s$)`.
- `SLEEP` with no argument or 0 waits for a key and consumes it.
- `CHR$` and `ASC` use CP437 for 128–255, so `CHR$(219)` is `█`.
- `PRINT USING` is formatted by prelude code (§4.6).
- `WRITE` writes comma-separated values, quotes strings and leaves no padding spaces around numbers.
- `INKEY$`, `TIMER`, `INPUT`, `LINE INPUT` and `BEEP` keep their modern bindings.
- `wb.locate` treats 0 as "keep the current value" in both hosts.

*Spec:* §3.11; the SLEEP difference is documented.
*Rejected:* host-side PRINT USING in Go and JS, which would be two engines.

**P4b-19 RND in QB files.**
- RND uses the QBasic 24-bit LCG from `research-qb-rnd.md`: multiplier &HFD43FD, increment &HC39EC3, value = state / 2^24. `RANDOMIZE n` and `RND(x)` follow the same note.
- The start state is &H50000. This is unverified against real QBasic and is pinned by conformance.
- `RANDOMIZE` without an argument behaves as `RANDOMIZE TIMER` instead of prompting.
- Modern files keep xoshiro128**.

*Rejected:* prompting for a seed.

**P4b-20 Builtin dialect fields and the `qb` prelude module.**
- `builtins.Builtin` gains two fields:
  - `QB []Overload`: when it is not nil, QB files use these overloads.
  - `QBOnly bool`: the builtin exists only in QB files.
- A new BindKind, `BindPrelude`, uses Target `"<module>.<proc>"`.
- Sema looks builtins up through `builtins.LookupIn(name, qb)`.
- The prelude module `qb` (`@prelude/qb.bas`) is included whenever the program has a QB file.

*Rejected:* a separate QB builtin table, which would duplicate names in the reference and the handbook.

**P4b-21 Diagnostics for QB-only and unsupported features.**
- **Modern files** that use a QB-only form get WB4004 ("only available in QB mode"). The forms are: `GOSUB`, `ON …`, a type suffix on a declared name, and `Option Base`.
- **QB files** that use an unsupported QBasic feature get a WB41xx code by area (§10).
- **P4c features in P4b.** Until P4c builds them, graphics, sound and file statements in QB files give the existing WB4001 ("not supported in this version").

*Spec:* §3.11's single WB4101 becomes the WB41xx family.

**P4b-22 Small QB statements.**
- `DECLARE SUB|FUNCTION` is accepted and checked against the definition: same kind and parameter count, else WB2018.
- Single-line `DEF FNname(params) = expr` becomes a module-level FUNCTION. A multi-line `DEF FN` gives WB4107.
- `SUB name (…) STATIC` makes every local static.
- `COMMON [SHARED] [/block/] vars` is `DIM SHARED`.
- `SWAP a, b` needs two lvalues of identical type (WB2135).
- `MID$(v$, start[, len]) = s$` replaces characters in place without changing the length; start outside 1..Len raises error 5.
- `SYSTEM` is `END`.
- `KEY ON` and `KEY OFF` are accepted and do nothing. Other `KEY` forms give WB4103.
- `ERROR n` with n outside 1..255 raises error 5.

### Handbook and corpus

**P4b-23 Handbook freshness (cheap rule).** TestFresh fails on a source-hash mismatch, but a stale PDF is only a warning while `manual.json` says `"coverage": "partial"` (fresh_test.go:56-71). So:
1. The first task of each phase (B0, F0) sets `"coverage": "partial"`.
2. Every task that changes a hashed input runs `node scripts/wasbas-manual/build.mjs --html-only` and commits the changed `ui/wasbas-manual/` files in the same commit. Hashed inputs are:
   - `builtins.All`;
   - keywords;
   - basic types and topics;
   - `diag.Catalog` and `RuntimeMessage`;
   - anything under `documentation/wasbas-manual/` or `scripts/wasbas-manual/`.
3. The last task of each phase (E3, L3):
   - writes the handbook entries for every new expected name;
   - sets `"complete"`;
   - runs the full `npm run build:wasbas-manual` once.

No other task runs the PDF build.
*Rejected:* a full build per task (slow, PDF included); skipping TestFresh.

**P4b-24 Corpus layout.**
- QB conformance programs use the prefix `qb_`. The QB corpus (spec §19: 30 original classic-style programs) uses the prefix `qbc_`.
- Both live in `internal/wasbas/testdata/conformance/`, run in every engine, and use the same files.
- `qbc_` programs may have up to 200 lines (others stay at 80).
- Line 1 of a QB program is `'$DIALECT: QB`, which is a comment, so the lint is satisfied. The description comment goes on line 2.
- `qbc_` programs do not count toward the ≥ 400 target.
- P4c adds the sidecar `.pix`: one line holding the expected pixel hash.

*Rejected:* a separate corpus folder and runner (duplicate machinery).

### P4c decisions (fixed now because names cross phases)

**P4b-25 QB screen as a prelude framebuffer.**
- **Framebuffer.** The prelude module `qbscreen` keeps one framebuffer per screen as a `String` of w·h code units, one palette index per pixel. Four lowering intrinsics read and write it (`__PixNew/__PixGet/__PixSet/__PixFill`).
- **Algorithms.** Every algorithm is written in WasBas source: lines, circles and arcs with aspect, PAINT with a border colour, the DRAW macro language and the text glyphs.
- **Host import.** The only host import is `wb_gfx.qb_present(pix, w, h, pal)`. `qbscreen.__QbFlush` calls it when the framebuffer is dirty.
- **Flush export.** The module exports `wb_qb_flush` (`ir.Module.QBFlush`):
  - test hosts call it once when the run ends, for any reason;
  - the browser runner also calls it at yields, at most once per animation frame.
- **Pixel hash.** The hash covers the last present (§8.4).
- **Oracle.** The Go interpreter runs the same IR, so it is the pixel oracle.

*Spec:* §6.3 is amended. The indexed buffer is a GC string handled in prelude code, not linear memory.
*Rejected:*
- a framebuffer in host Go and JS (two implementations to keep equal);
- a linear-memory buffer (needs new memory ops in the IR).

**P4b-26 Display, palettes and text in graphics modes.**
- **Modes:** `SCREEN` 0, 1, 2, 7, 9, 12 and 13 (§4.8).
- **Aspect.** The runner shows every graphics mode at a 4:3 display aspect with pixelated scaling, so QB circles look round.
- **Default palettes:**
  - modes 7, 9 and 12 use the 16 colours of `screen-view.js` `PALETTE`;
  - mode 13 uses a VGA-like 256-entry palette generated by a formula in `qbscreen.bas`.

  Exact VGA values are not a goal; the pixel hashes pin the formula.
- **PALETTE** values use QB's 6-bit components; v8 = (v6 << 2) | (v6 >> 4).
- **Text.** In graphics modes, `PRINT`, `CLS`, `COLOR` and `LOCATE` draw into the framebuffer and do not reach stdout. `INPUT` stays in the console line editor.

*Rejected:* square pixels (QB circles turn into ellipses).

**P4b-27 Font.**
- WasBas ships an original 8×8 bitmap font, designed by hand in task F3 and stored as a hex constant in `qbscreen.bas`.
- It covers ASCII 32–126 and the CP437 glyphs 176–178, 179, 180, 191–197, 217–223 and 254. Other glyphs draw as a hollow box.
- Cells are 8×8 in modes 1, 2, 7 and 13, 8×14 in mode 9 and 8×16 in mode 12. Row r of a cell shows glyph row ⌊r·8/height⌋.
- The font is not derived from the IBM PC/VGA ROM fonts, any CP437 font file or any other font. It is covered by the repository licence. No font file is read at build time or run time.

*Rejected:* the IBM VGA ROM font, whose copyright status is unclear.

**P4b-28 Sound.**
- `qbsound.bas` parses MML (`T O L < > N P MB MF ML MN MS`, `+ # -` and dots). It emits `Sound freq, ms, wave` (`wb_snd.tone`), using the square wave. Rests and articulation gaps are tones with freq 0.
- Octave 3 starts at middle C. `N1` is C in octave 0. `N46` is A at 440 Hz. Frequencies are rounded to integers.
- The defaults are T120 L4 O4 MN MF.
- In MF mode, `PLAY` and `SOUND` then call `Sleep` for the total length. In MB mode they return at once.
- `SOUND f, ticks`: ms = round(ticks·1000/18.2). Tones longer than 10000 ms are split. A frequency above 20000 Hz plays silence. A frequency below 37 raises error 5.

*Spec:* §6.3. The MML code is shared by every engine, for the same reason as P4b-25.
*Rejected:* MML parsers in both hosts.

**P4b-29 Storage.**
- **Store shape.** Each program has one store: `{"version":1,"data":{key: value},"files":{name: content}}`.
- **Quota.** At most 1 048 576 UTF-16 units, counted over all keys, values, names and contents. A write that would pass the quota raises error 61 and leaves the store unchanged.
- **IDE runs.** The IDE fetches the store from `GET /api/wasbas/save?root=…` and passes it to the runner in `wb:run`. The runner mirrors it in memory and serves reads synchronously. Changes go back in `wb:store` messages (throttled to 500 ms, plus one at exit). The IDE writes them with `PUT /api/wasbas/save?root=…` to `<project>/.wasbas/save/store.json`.
- **Other runs.** Headless Go runs, agent-tool runs and Node tests use an empty in-memory store that is not persisted. Exports (P9) are out of scope.

*Spec:* §6.4 refined.
*Rejected:*
- one host round trip per read (suspension on every `INPUT #`);
- localStorage in the runner (opaque origin).

**P4b-30 QB text files.**
- `OPEN name FOR INPUT|OUTPUT|APPEND AS [#]n` works on the store's `files` map.
- **Names:** after trimming, 1–64 characters from `A–Z a–z 0–9 _ - .`, not starting with `.`; stored in lower case.
- **Lifetime.** OUTPUT and APPEND content is committed on `CLOSE`, at the end of the run or when the run stops.
- **Error numbers:**
  - 52: file number outside 1..255;
  - 53: missing file for INPUT or KILL;
  - 54: wrong direction;
  - 55: number in use, file open elsewhere for writing, or KILL of an open file;
  - 61: over quota;
  - 62: reading past the end;
  - 64: bad name;
  - 67: FREEFILE when all numbers are in use.
- `INPUT #` scanning (commas, quotes, numeric fields) is done host-side by `wb_io.read_item`.
- RANDOM, BINARY and devices give WB4102.

*Rejected:* item scanning in prelude code. It would need per-file buffers in BASIC and a second EOF rule.

---

## 2. Scope and exit criteria

**P4b scope:** §4.1–§4.7 and §4.10, sema §6, back end §7, prelude `qb` and the P4b rtlib functions (§9), diagnostics §10, plus the docs and IDE items in §11.

**P4b exit:**
1. **Engines.** Every P4b construct runs identically at L0, L1, L2 (chaos seeds 1–3) and in Node (debug, ide, release).
2. **Conformance.** At least 350 programs outside `qbc_` (303 at planning), including at least 40 `qb_` and at least 4 `num_small_`.
3. **Corpus.** At least 15 `qbc_` programs: text mode, original, written in classic style (line numbers or labels, DEFINT, GOSUB, DATA, PRINT USING).
4. **On Error under chaos:**
   - `internal/wasbas/testdata/l2/chaos_onerror.bas` passes `TestChaosAgainstL0`;
   - `TestOnErrorUnderTry` passes at L0 and at L2 with seeds 1–3. Its project has two files: a modern `Try` that calls a QB `On Error` procedure, which suspends inside its handler and uses `Resume Next`.

   This meets the spec's "Resume-inside-Try under chaos" criterion.
5. **Nothing old changes.** All existing programs, the 19 demos and all goldens are byte-identical, except the regenerations a task names in §12.
6. **Bookkeeping.** The catalog has 143 entries, i18n is green and the sema pending set is empty. The handbook says `"complete"` and has a fresh full build.

**P4c scope:** §4.8 and §4.9, §8.3–§8.6, the prelude modules `qbscreen` and `qbsound`, storage, the runner, and the docs.

**P4c exit:**
1. **Conformance.** At least 400 programs outside `qbc_`, at every level and in Node.
2. **Corpus.** At least 30 `qbc_` programs. At least 10 check a pixel hash, at least 3 use `OPEN` and at least 2 use `PLAY` or `SOUND`.
3. **Pixels.** For every `.pix` case, Go and Node produce the same hash.
4. **Demos** (amended by CR-L1, §21). Eight original SCREEN 13 QB demos (gallery demos 20–27) pass TestDemos and the Node demo stage and reach ≥ 50 fps in the browser, shown by their HUD.
5. **Storage.** The runner unit test covers the store round trip. One manual IDE check is listed for acceptance.
6. **Security.** The security review of J1, K1 and K2 finds nothing Critical or High.
7. **Bookkeeping.** The catalog has 145 entries, and the handbook says `"complete"` and has a fresh full build.

**Out of scope (both phases).**
- **Types and storage:**
  - packed i8/i16 arrays (P5);
  - `UInteger`/`ULong`;
  - separate array and scalar namespaces;
  - DATA in imported modules;
  - `$INCLUDE`.
- **Error handling:**
  - an `ON ERROR` inside a SUB or FUNCTION that names a module-level handler label (QB 4.5 allows this);
  - error 19.
- **Statements:** `CLEAR`, `KEY` definitions, multi-line `DEF FN`, `REDIM SHARED`, `CHAIN`/`COMMON` across programs, and event trapping (`ON KEY/TIMER/PLAY/…`).
- **Console and system functions:** `DATE$`, `TIME$`, `CSRLIN`, `POS`, `FRE`, `ENVIRON$`, `COMMAND$`, `RANDOMIZE` prompting, QB type names inside diagnostic texts, and formatting QB files.
- **Graphics:**
  - pages (`SCREEN` page arguments, `PCOPY`), `VIEW`, `WINDOW`, `PMAP`;
  - graphics `GET`/`PUT`, PAINT tiles, `DRAW "X"`, `PALETTE USING`, `POINT(n)`;
  - modes other than 0/1/2/7/9/12/13;
  - `WIDTH` and `INPUT` drawn in graphics modes.
- **Sound:** `PLAY(n)` and `NOISE`.
- **Files and storage:** RANDOM/BINARY files, `FIELD`/`GET #`/`PUT #`/`SEEK`/`LOC`, devices, and storage for exported HTML/ZIP and installed apps (P9).
- **Exactness:**
  - the exact QBasic start seed;
  - the exact VGA default palette.

---

## 3. Parts, file ownership and dependencies

**Rules:**
- No two parts edit the same file in the same batch (§14 is checked against this table).
- New QB code goes into new files. Existing files get hooks only.
- Go files stay under about 800 lines. JS files stay under 800 lines by design; 1100 is enforced by `LINE_BUDGET`.
- Paths are under `internal/wasbas/` unless they start at the repo root.

| Part | Owns (create · modify) |
|---|---|
| **A** front end (P4b) | **Create:** `source/dialect.go`, `lexer/qb.go`, `ast/qb.go`, `parser/qb_stmt.go`, `parser/qb_decl.go`, `qbwords/qbwords.go`, `testdata/parse/qb_*.bas` and goldens, `testdata/sema/qb_parse.bas`, `testdata/sema/qb_modern.bas`. **Modify:** `source/source.go`, `lexer/lexer.go`, `lexer/number.go`, `lexer/token.go` (token `HASH`), `ast/stmt.go` (fields), the `ast` Clone and Inspect files, `parser/parser.go`, `parser/stmt.go`, `parser/control.go`, `parser/decl.go`, `parser/expr.go`, `parser/class.go` (hook only), `parser/unsupported.go`, `format/` (QB files unchanged), `parser/parser_test.go`. **A5 also:** `sema/symbols.go` (`declSuffix` only), `sema/sema_test.go` pins, handbook sources, `ui/wasbas-manual/`. |
| **B** types, builtins, sema, catalog (P4b) | **Create:** `types/small.go`, `types/fixed.go`, `builtins/qb.go`, `sema/qb_names.go`, `sema/qb_decls.go`, `sema/qb_stmts.go`, `sema/qb_calls.go`, `testdata/sema/{small_types,qb_names,qb_stmts}.bas`. **Modify:** `types/types.go`, `types/const.go`, `builtins/builtins.go`, `builtins/math.go`, `builtins/console.go`, `reference/reference.go`, `sema/{sema,info,symbols,decls,stmts,expr,calls,modules}.go` (hooks), `sema/coverage_test.go`, `diag/catalog.go`, `diag/catalog_test.go`, `ui/lang/wasbas/*.json` (16), `conformance/conformance.go`, `conformance/coverage_test.go`, `conformance/conformance_test.go`, `documentation/wasbas-manual/manual.json`, handbook sources (Byte), `ui/wasbas-manual/`. |
| **C** back end (P4b) | **Create:** `codegen/narrow.go`, `lower/small.go`, `lower/fixedstr.go`, `lower/qb_stmts.go`, `lower/qb_redirect.go`, `rtlib/qbrnd.go`, `rtlib/qbstr.go`, `prelude/qb.bas`, `interp/narrow_test.go`, the `testdata/conformance/{num_small_,qb_}*` files of C, `testdata/ir/qb_small.*`, `testdata/ir/qb_gosub.*`. **Modify:** `ir/ops.go`, `ir/print.go`, `ir/verify.go`, `opt/constfold.go`, `codegen/select.go`, `interp/compile.go`, `lower/lower.go`, `lower/expr.go`, `lower/stmt.go`, `lower/arrays.go`, `lower/io.go`, `rtlib/data.go`, `prelude/prelude.go`, the sema prelude-inclusion file, `host/machine.go` (Locate 0), `ui/js/wasbas/runtime/console.js`. |
| **D** On Error and RuntimeError (P4b) | **Create:** `lower/onerror.go`, `lower/stmtlines.go`, `sema/qb_flags.go`, `resume/onerror_test.go`, `testdata/l2/chaos_onerror.bas` (+ golden if required), `testdata/conformance/{qb_onerror_,exc_line_}*`, `testdata/ir/qb_onerror.*`. **Modify:** `lower/exceptions.go`, `lower/stmt.go`, `lower/control.go` (loop hooks), `prelude/exceptions.bas`, `diag/runtime.go`, `interp/interp.go`, `manual/manualdata/manualdata.go`, `ui/js/wasbas/runtime/core.js`, `ui/lang/wasbas/*.json`, `sema/sema.go` (one hook), the sema intrinsics table, `testdata/ir/try.*` (regenerate), `ui/wasbas-manual/`. |
| **E** text, corpus, docs (P4b) | **Create:** `lower/qb_using.go`, `reference/topics_qb.go`, `testdata/conformance/{qb_using_,qbc_}*`. **Modify:** `prelude/qb.bas`, `lower/stmt.go` (print hook), `conformance/coverage_test.go` (counts), `reference/reference_test.go`, `manual/run.go` (`ExpectedNames` adds `qbwords.Statements()`), `documentation/wasbas.md`, `prompts/tools_manuals/wasbas.md`, `ui/js/desktop/apps/wasbas/wasbas-lang.js`, handbook sources, `manual.json`, `ui/wasbas-manual/`. |
| **F** QB screen (P4c) | **F0:** catalog, i18n, pending, coverage partial. **F1:** `host/registry.go` (row 79), new `host/qbpresent.go`, `host/host_test.go`, `interp/media.go`, `interp/interp.go` (`Result.PixelHash`), new `ui/js/wasbas/runtime/qb-screen.js`, `scripts/wasbas/node-host.mjs`, `host/js_sync_test.go`, `scripts/wasbas/test-runtime-unit.mjs`. **F2:** `parser/qb_gfx.go` (new) and a hook in `parser/qb_stmt.go`, `sema/qb_calls.go`, the sema intrinsics table, new `lower/qb_intrinsics.go`, `ir/module.go` (`QBFlush`), codegen exports, resume roots, `interp/hostcall.go` (end-of-run flush), `builtins/qb.go` (`Point`). **F3:** `prelude/qbscreen.bas`, `prelude/prelude.go`, `lower/qb_redirect.go`. **F4:** `conformance/conformance.go`, `conformance/run_test.go`, `cmd/wasbas-dev/` (`build-suite` `pix`, new `qbshot`), `scripts/test-wasbas.mjs`, `node-host.mjs`, the `qb_gfx_*` programs. |
| **G** runner display (P4c) | `ui/js/wasbas/runtime/runner.js`, `screen-view.js` or runner CSS, `scripts/wasbas/test-runner-unit.mjs`. |
| **H** sound (P4c) | `prelude/qbsound.bas`, `prelude/prelude.go`, the sound hook in `parser/qb_stmt.go`, one Go test, the `qb_sound_*` programs. |
| **J** files (P4c) | **J1:** `host/registry.go` (rows 80–92), new `host/storage.go`, `host/machine.go`, `host/host_test.go`, `interp/media.go` dispatch, new `ui/js/wasbas/runtime/storage.js`, `node-host.mjs`, `js_sync_test.go`, `test-runtime-unit.mjs`. **J2:** new `parser/qb_files.go` and a hook, new `sema/qb_files.go`, `builtins/qb.go`, new `builtins/storage.go`, new `lower/qb_files.go`, `lower/stmt.go` (print/input hooks), the `qb_file_*` and `io_save_*` programs. |
| **K** save route and mirror (P4c) | **K1:** new `internal/server/wasbas_save.go` + test, `internal/server/wasbas_handlers.go` (one route line). **K2:** `ui/js/desktop/apps/wasbas/wasbas-run.js`, `ui/js/wasbas/runtime/runner.js`, `test-runner-unit.mjs`. |
| **L** corpus, demo, docs (P4c) | **L1:** `qbc_*`, `coverage_test.go` counts. **L2:** `examples/qb-starlight/`, `examples/examples_test.go`. **L3:** topics, `documentation/wasbas.md`, agent manual, handbook, `manual/run.go`, `ui/wasbas-manual/`. |

**Dependencies:**
- A1 comes before all parsing work.
- B0 adds every code before any task emits one.
- C1 is independent.
- D needs C (GOSUB stack, per-statement hooks) and B3 (`Proc.OnError`).
- E needs C4 (`qb.bas`).
- P4c needs all of P4b.
- F2 needs F1.
- F3 needs F2.
- F4 needs F1 and F3.
- J2 needs J1.
- K2 needs K1.
- L needs everything else.

---

## 4. Language surface

### 4.1 Dialect, lexer and statement words (Part A)

**Detection:** `source.DetectDialect(text string) (Dialect, bool)`.
1. Take line 1: up to the first LF, with a trailing CR removed.
2. Remove a UTF-8 BOM and leading spaces and tabs.
3. Match `'`, optional spaces, `$DIALECT` (ASCII, any case), optional spaces, `:`, optional spaces, a word W, then optional spaces to the end of the line.
4. W `QB` → `(DialectQB, true)`. W `MODERN` → `(DialectModern, true)`. Any other W → `(DialectModern, false)`, and the parser reports WB1010 "Expected QB or Modern, found W".

A `'$DIALECT` metacommand on any line other than 1 gives WB1034.

**Manifest:** `dialect` may be `"qb"`, `"modern"` or `""`. Any other value gives WB6002. Prelude files are always modern.

**Lexer rules in QB files only:**
- An `&` directly after an identifier character (no space between) is the type suffix. Elsewhere `&` stays concatenation or a based-literal prefix.
- The 26 words of P4b-4 lex as `IDENT`.
- `INPUT` directly followed by `$` lexes as `IDENT "Input"` with suffix `$`.
- `?` lexes as the `PRINT` token.
- `#` that is not a name or number suffix lexes as the new token kind `HASH`. The parser of P4b rejects `PRINT #`, `INPUT #` and `WRITE #` with WB4001 until P4c.
- **`DATA` raw scan.** After the `DATA` keyword, the lexer scans raw items up to the end of the line or a `:` outside quotes. It emits `STRING` for quoted items, `DATATEXT` (a new token kind) for unquoted trimmed text (which may be empty), and `,`.
- **Literal limits:** `%` literals up to 32767 (32768 directly after a unary minus); `&` literals up to 2147483647 (2^31 after a minus). Beyond that: WB1004.

**QB statement words.** These are recognized at statement start in QB files (case-insensitive; `MID$` is `IDENT Mid` with suffix `$`):

`RESUME ERROR DEFINT DEFLNG DEFSNG DEFDBL DEFSTR DEF DECLARE COMMON SWAP MID$ WRITE SYSTEM KEY`

The keywords `GOSUB RETURN ON SHARED OPTION PRINT IF NEXT DATA STATIC SUB FUNCTION` get QB meanings in QB files (below). In P4c the words `SCREEN PSET PRESET LINE CIRCLE PAINT DRAW PALETTE SOUND PLAY OPEN CLOSE KILL` are added; in P4b they give WB4001. The `qbwords` table (§4.10) covers the unsupported rest.

### 4.2 Control flow (QB files)

```
gosub      = "GOSUB" label .
return     = "RETURN" [ label ] .                       → GoSubReturnStmt (never a procedure return in QB files)
onjump     = "ON" expr ( "GOTO" | "GOSUB" ) label { "," label } .
onerror    = "ON" [ "LOCAL" ] "ERROR" ( "GOTO" ( label | "0" ) | "RESUME" "NEXT" ) .
resume     = "RESUME" [ "0" | "NEXT" | label ] .
error      = "ERROR" expr .
label      = IDENT | INT .
thenline   = "IF" expr "THEN" INT [ "ELSE" ( INT | stmts ) ]       → Then = [GoTo INT]
           | "IF" expr "THEN" stmts "ELSE" INT                      → Else = [GoTo INT]
nextmulti  = "NEXT" IDENT { "," IDENT } .                           → closes one ForStmt per name, innermost first
labelline  = IDENT ":" [ stmt ] .                                   (line start; a label even when a statement follows)
system     = "SYSTEM" .                                             → EndStmt{Code: nil}
qmark      = "?" printargs .                                        → PrintStmt
```

Semantics are as in P4b-13, P4b-14 and P4b-16.
- `ON` followed by `KEY(`, `TIMER(`, `PLAY(`, `STRIG(`, `COM(`, `PEN` or `UEVENT` gives WB4104.
- `ERR` used as an expression without a following `.` becomes `Err.Number`.
- `ERL` is a QB-only builtin.

### 4.3 Declarations (QB files)

```
deftype    = ( "DEFINT" | "DEFLNG" | "DEFSNG" | "DEFDBL" | "DEFSTR" ) letters { "," letters } .
letters    = LETTER [ "-" LETTER ] .                       (module level only; else WB1019)
deffn      = "DEF" FNNAME [ "(" [ param { "," param } ] ")" ] "=" expr .     FNNAME: IDENT starting with "FN", optional suffix
deffnmulti = "DEF" FNNAME [ params ] NEWLINE …             → WB4107 ("DEF SEG" → WB4101)
declare    = "DECLARE" ( "SUB" | "FUNCTION" ) IDENT [ "CDECL" ] [ "ALIAS" STRING ]
             [ "(" [ dparam { "," dparam } ] ")" ] .
dparam     = [ "BYVAL" ] [ "SEG" ] IDENT [ "(" ")" ] [ "AS" ( type | "ANY" ) ] .
common     = "COMMON" [ "SHARED" ] [ "/" IDENT "/" ] dimvar { "," dimvar } .  → DimStmt{Shared: true}
shared     = "SHARED" dimvar { "," dimvar } .              (inside SUB/FUNCTION; at module level WB2134)
staticproc = ( "SUB" | "FUNCTION" ) name [ params ] "STATIC" .
optbase    = "OPTION" "BASE" INT .                         → OptionStmt{Name: "Base", On: INT == 1}; other INT → WB1033
fixedtype  = "STRING" "*" ( INT | IDENT ) .                (IDENT: a constant; sema checks 1..32767)
param      = [ "BYVAL" | "BYREF" ] IDENT [ "(" ")" ] [ "AS" type ] .   (no As: type from suffix or DEF table)
```

- Names in `DIM`, parameters and `FUNCTION` headers may carry `% & ! # $`.
- `CONST` names may carry a suffix that sets the type.
- In QB files, `As` type names map as P4b-8 says.

### 4.4 Data (QB files)

```
data       = "DATA" item { "," item } .   item = STRING | DATATEXT      → DataItem{String, Raw, Text}
```

### 4.5 Small QB statements

```
swap       = "SWAP" lvalue "," lvalue .
midassign  = "MID$" "(" lvalue "," expr [ "," expr ] ")" "=" expr .
write      = "WRITE" [ expr { "," expr } ] .
keyonoff   = "KEY" ( "ON" | "OFF" ) .                       (no node; other KEY forms → WB4103)
```

### 4.6 PRINT USING (QB files)

```
printusing = "PRINT" "USING" expr ";" expr { ( ";" | "," ) expr } [ ";" | "," ] .
```

- The format string is used cyclically.
- `;` and `,` only separate the values; there are no print zones.
- A trailing separator suppresses the newline.

**Numeric fields:**
- `#` digit;
- `.` decimal point;
- `,` before the point (thousands separators);
- `+` at the start or end (sign);
- `-` at the end (trailing minus);
- `**` (asterisk fill);
- `$$` (floating dollar);
- `**$`;
- `^^^^` or `^^^^^` (exponent).

**String fields:**
- `!` first character;
- `\ \` (2 + spaces characters);
- `&` whole string.

**Other characters:**
- `_` makes the next character literal.
- Every other character is literal.

**Rounding and overflow:**
- Numbers round half away from zero on the Double value scaled by 10^decimals.
- A value wider than its field prints `%` followed by the full number.
- A string given to a numeric field, or a number given to a string field, raises error 13.

### 4.7 QB console forms and builtins (QB files)

| Form | Binding (§9) |
|---|---|
| `CLS [n]` | `qb.__QbCls(n)`, n = -1 when omitted |
| `COLOR [f][, b]` | `qb.__QbColor(f, b)`, -1 when omitted |
| `LOCATE [r][, c][, x, y, z]` | `qb.__QbLocate(r, c)`, 0 when omitted; arguments 3–5 are evaluated and ignored |
| `SLEEP [n]` | `qb.__QbSleep(n)`, n = 0 when omitted |
| `INPUT$(n)` | `qb.__QbInputChars(n)` |
| `STRING$(n, code)` / `STRING$(n, s$)` | `qb.__QbString(n, code)` / `qb.__QbStringS(n, s)` |
| `CHR$(n)`, `ASC(s$)` | rtlib `rt_qb_chr`, `rt_qb_asc` |
| `RND`, `RND(x)`, `RANDOMIZE n`, `RANDOMIZE` | rtlib `rt_qbrnd`, `rt_qbrnd_arg`, `rt_qbrnd_seed`, `rt_qbrnd_timer` |
| `SQR SIN COS TAN ATN EXP LOG` | extra Single overloads |
| `CINT(x)` → Short, `CLNG(x)` → Integer | QB overloads |
| `ERL` | QB-only, reads `$wb_erl` |

### 4.8 QB graphics (P4c, QB files)

```
screen  = "SCREEN" expr [ "," … ] .           (a second or later argument → WB4105)
pset    = ( "PSET" | "PRESET" ) [ "STEP" ] "(" expr "," expr ")" [ "," expr ] .
line    = "LINE" [ [ "STEP" ] "(" expr "," expr ")" ] "-" [ "STEP" ] "(" expr "," expr ")"
          [ "," [ expr ] [ "," [ "B" | "BF" ] [ "," expr ] ] ] .
circle  = "CIRCLE" [ "STEP" ] "(" expr "," expr ")" "," expr
          [ "," [ expr ] [ "," [ expr ] [ "," [ expr ] [ "," expr ] ] ] ] .
paint   = "PAINT" [ "STEP" ] "(" expr "," expr ")" [ "," [ expr ] [ "," expr ] ] .  (a String paint argument → WB4105)
draw    = "DRAW" expr .
palette = "PALETTE" [ expr "," expr ] .        ("PALETTE USING" → WB4105)
point   = "POINT" "(" expr "," expr ")" .      (function; POINT(n) → WB4105)
```

**Modes:**

| Mode | Size | Colours | Cell | Default palette |
|---|---|---|---|---|
| 0 | text 80×25 | 16 | console | console |
| 1 | 320×200 | 4 | 8×8 | 0 black, 1 bright cyan, 2 bright magenta, 3 bright white |
| 2 | 640×200 | 2 | 8×8 | black, white |
| 7 | 320×200 | 16 | 8×8 | the 16 colours |
| 9 | 640×350 | 16 | 8×14 | the 16 colours |
| 12 | 640×480 | 16 | 8×16 | the 16 colours |
| 13 | 320×200 | 256 | 8×8 | the generated VGA-like palette |

**Rules:**
- **Coordinates** are Single and round half to even, as `CINT` does. Drawing outside the screen is clipped.
- **Last point.** The graphics cursor starts at the screen centre after `SCREEN`. Every primitive updates it.
- **DRAW** commands: `U D L R E F G H` with an optional count; `M x,y` (absolute or `+`/`-` relative); `B` (move without drawing); `N` (return after drawing); `C` colour; `S` scale (1 unit = S/4 pixels, default 4); `A` 0–3; `TA` -360..360; `P paint,border`.
- **PAINT** fills the 4-connected region around the point, bounded by the border colour (default: the paint colour).
- **CIRCLE:**
  - the default aspect is 4/3 · h/w · 3/4 (so circles look round on the 4:3 display);
  - start and end angles are in radians;
  - negative angles draw a radius line.
- **SCREEN 0** after a graphics mode calls `qb_present("", 0, 0, "")`, which shows the text console again.

### 4.9 Sound and files (P4c, QB files)

```
sound   = "SOUND" expr "," expr .
play    = "PLAY" expr .                         ("PLAY ON|OFF|STOP" → WB4104)
open    = "OPEN" expr "FOR" ( "INPUT" | "OUTPUT" | "APPEND" ) "AS" [ HASH ] expr .
          (FOR RANDOM|BINARY, ACCESS, LOCK, LEN=, and the legacy OPEN "O", #1, "f" → WB4102)
close   = "CLOSE" [ [ HASH ] expr { "," [ HASH ] expr } ] .
kill    = "KILL" expr .
printf  = "PRINT" HASH expr "," [ "USING" expr ";" ] printargs .
writef  = "WRITE" HASH expr "," expr { "," expr } .
inputf  = "INPUT" HASH expr "," lvalue { "," lvalue } .
lineinf = "LINE" "INPUT" HASH expr "," lvalue .
```

- `EOF(n)`, `LOF(n)` and `FREEFILE` are QB-only builtins.
- `SaveData key$, value$`, `LoadData(key$)` and `DeleteData key$` exist in both dialects. `LoadData` returns "" for a missing key.
- `GET #`, `PUT #`, `FIELD`, `LSET`, `RSET`, `SEEK`, `LOC`, `LOCK`, `UNLOCK`, `MKI$`… and `CVI`… give WB4102.
- A literal file name containing `:` gives WB4102; a computed one raises error 64.

### 4.10 Unsupported QB words (`qbwords`)

| Code | Words |
|---|---|
| WB4101 | `PEEK POKE DEF SEG OUT INP WAIT VARPTR VARPTR$ VARSEG SADD BLOAD BSAVE SETMEM INTERRUPT INTERRUPTX`, `CALL ABSOLUTE`, `CALL INTERRUPT`, `CALL INTERRUPTX` |
| WB4103 | `CHAIN RUN SHELL ENVIRON ENVIRON$ COMMAND$ CLEAR FILES CHDIR MKDIR RMDIR NAME DATE$ TIME$ TRON TROFF FRE ERDEV ERDEV$ IOCTL IOCTL$ CSRLIN POS PEN STICK STRIG`, `VIEW PRINT`, `KEY` (other than ON/OFF), `'$INCLUDE` |
| WB4104 | `ON KEY`, `ON TIMER`, `ON PLAY`, `ON STRIG`, `ON COM`, `ON PEN`, `ON UEVENT`, `KEY(n) ON/OFF/STOP`, `TIMER ON/OFF/STOP`, `PLAY ON/OFF/STOP`, `STRIG ON/OFF/STOP`, `COM(n) ON/OFF/STOP` |
| WB4107 | multi-line `DEF FN`, `EXIT DEF`, `END DEF` |
| WB4108 | `LPRINT`, `LPRINT USING`, `LPOS`, `WIDTH LPRINT` |
| WB4102 (P4c) | the file forms of §4.9 |
| WB4105 (P4c) | `VIEW WINDOW PMAP PCOPY`, graphics `GET`/`PUT`, `SCREEN` page arguments, `PALETTE USING`, PAINT tiles, `DRAW "X"`, `POINT(n)` |
| WB4001 (P4b only) | the P4c statement words, `EOF LOF FREEFILE POINT`, `PRINT #`, `INPUT #`, `WRITE #`, `LINE INPUT #` |

**API.** The parser checks statement words; sema checks names in expressions (`CSRLIN`, `PEEK(…)`, `DATE$` …) before it creates an implicit variable. `qbwords.Word{Code, Feature string}`; `qbwords.Statement(word string) (Word, bool)`; `qbwords.Name(name string) (Word, bool)`; `qbwords.Statements() []string`. The last one returns the supported QB statement words, lower case, for `manual.ExpectedNames`: P4b adds the words of §4.1; P4c adds its own.

---

## 5. AST contract (Part A; Part A's plan restates the final declarations)

`ast/qb.go` (new):

```go
// DefTypeStmt is DEFINT/DEFLNG/DEFSNG/DEFDBL/DEFSTR (QB).
type DefTypeStmt struct {
	Base
	Type   byte // '%' DEFINT, '&' DEFLNG, '!' DEFSNG, '#' DEFDBL, '$' DEFSTR
	Ranges []LetterRange
}

// LetterRange is one letter range of a DEF statement; From <= To, lower case.
type LetterRange struct{ From, To byte }

// GoSubStmt is GOSUB label (QB). A line number label has Name "100".
type GoSubStmt struct {
	Base
	Label *Ident
}

// GoSubReturnStmt is RETURN [label] in a QB file.
type GoSubReturnStmt struct {
	Base
	Label *Ident // nil for a plain RETURN
}

// OnGoToStmt is ON expr GOTO|GOSUB l1, l2, ... (QB).
type OnGoToStmt struct {
	Base
	Index  Expr
	GoSub  bool
	Labels []*Ident
}

// OnErrorStmt is ON [LOCAL] ERROR GOTO label|0 or ON ERROR RESUME NEXT (QB).
type OnErrorStmt struct {
	Base
	Label      *Ident // nil for GOTO 0 and RESUME NEXT
	ResumeNext bool
}

// ResumeStmt is RESUME, RESUME 0, RESUME NEXT or RESUME label (QB).
type ResumeStmt struct {
	Base
	Next  bool
	Label *Ident // nil unless RESUME label
}

// ErrorStmt is ERROR n (QB).
type ErrorStmt struct {
	Base
	Number Expr
}

// DeclareStmt is DECLARE SUB|FUNCTION (QB); sema checks it against the definition.
type DeclareStmt struct {
	Base
	Function  bool
	Name      *Ident
	Params    []*Param
	HasParams bool // a parameter list was written
}

// SharedStmt is SHARED inside a SUB or FUNCTION (QB).
type SharedStmt struct {
	Base
	Vars []*DimVar
}

// SwapStmt is SWAP a, b (QB).
type SwapStmt struct {
	Base
	A, B Expr
}

// MidAssignStmt is MID$(target, start[, length]) = value (QB).
type MidAssignStmt struct {
	Base
	Target Expr
	Start  Expr
	Length Expr // nil: to the end
	Value  Expr
}

// WriteStmt is WRITE [#file,] items (QB). File is nil for the console (P4c sets it).
type WriteStmt struct {
	Base
	File  Expr
	Items []Expr
}

// QBCallStmt is a QB statement that the parser turned into a call of a private
// prelude procedure (P4c graphics and sound). Args are complete, in parameter
// order; omitted QB arguments are IntLit/FloatLit constants with the span of the word.
type QBCallStmt struct {
	Base
	Word   string // upper case: "LINE", "PSET", "SOUND"
	Module string // "qbscreen" or "qbsound"
	Proc   string // e.g. "__QbLine"
	Args   []Expr
}

// QBNeed bits of File.QBNeeds (P4c).
const (
	QBNeedScreen uint32 = 1 << iota // SCREEN PSET PRESET LINE(graphics) CIRCLE PAINT DRAW PALETTE POINT
	QBNeedSound                      // SOUND PLAY
)
```

**P4c nodes** (Part J2 adds them to `ast/qb.go` with the same Base, Clone and Inspect rules):

```go
type OpenStmt struct {
	Base
	Name Expr
	Mode int // 1 INPUT, 2 OUTPUT, 3 APPEND
	Num  Expr
}
type CloseStmt struct {
	Base
	Nums []Expr // empty: close all
}
type KillStmt struct {
	Base
	Name Expr
}
```

**Changes to existing nodes:**
- `File`: gains `Dialect source.Dialect` and `QBNeeds uint32`.
- `Ident.Suffix`: may be `% & ! # $` in QB files.
- `PrintStmt`: gains `Using Expr` (nil = plain PRINT) and `File Expr` (P4c; nil = console).
- `InputStmt`, `LineInputStmt`: gain `File Expr` (P4c).
- `DataItem`: gains `Raw bool` (unquoted QB item; `Text` is the trimmed text).
- `ProcDecl`: gains `Static bool` (`SUB … STATIC`) and `DefFn bool`.
  - A single-line `DEF FN` is `ProcDecl{Function: true, DefFn: true, Body: []Stmt{&ReturnStmt{Value: expr}}}` with `HeaderSpan` and `EndSpan` set to the statement span.
- `TypeRef`: gains `Fixed Expr` (`STRING * n`; `Name` is `String`).
- `OptionStmt`: `Name "Base"` with `On` = (value == 1).
- `SYSTEM` is `EndStmt{}`. `?` is `PrintStmt`. `COMMON` is `DimStmt{Shared: true}`.
- `THEN n` / `ELSE n` give a `GoToStmt` body. `NEXT a, b` sets `NextVar` on each closed `ForStmt`.
- Bare `ERR` is `&SelectorExpr{X: &Ident{Name: "Err"}, Sel: &Ident{Name: "Number"}}`, with both spans set to the word's span.
- `memberName` and member declarations (property, function, sub) accept the keyword token `LINE` as the name `"Line"`.
- `Clone` and `Inspect` cover every new node and field.

---

## 6. Sema contract (Part B; Part D adds §6.5)

### 6.1 Types (`internal/wasbas/types`)

**Kinds.** New kinds are appended after `Nothing`, so existing values keep their numbers: `Byte, SByte, Short, UShort, FixedString`.

**Exported API:**

```go
var TByte, TSByte, TShort, TUShort Type        // String(): "Byte", "SByte", "Short", "UShort"
type FixedStringType struct{ N int }           // Kind() FixedString; String() "String * N"
func FixedStringOf(n int) *FixedStringType     // interned per n
func IsSmallInt(t Type) bool
func IntRange(t Type) (lo, hi int64)           // every integer kind
func NarrowKind(t Type) int64                  // 1 SByte, 2 Byte, 3 Short, 4 UShort, else 0 (= ir.NarrowKind)
```

**Predicates.** `IsInteger` and `IsNumeric` are true for the four small kinds. `Primitive()` maps them to I32.

**Widening:**
- `Byte` → UShort, Short, Integer, Long, Single, Double;
- `SByte` → Short, Integer, Long, Single, Double;
- `Short` and `UShort` → Integer, Long, Single, Double.

**`Promote`:**
- If both operands have the same kind, the result has that kind.
- If one operand widens to the other, the result is the wider type.
- `Byte+SByte` gives Short. `SByte+UShort` and `Short+UShort` give Integer.
- Mixed with a float, a small kind acts like `Integer`.

**Constants.** `Convert` and the folding code check `IntRange` and report WB2113.

**FixedString in expressions.** An expression that reads a fixed-length string has type `String`. Only declared types (symbol, field, element) carry `FixedString`.

**Field base.** `types.Field` gains `Base int` (P4b-12).

### 6.2 Builtins

```go
// Builtin gains:
QB     []Overload // non-nil: QB files use these overloads instead of Overloads
QBOnly bool       // visible only in QB files
// BindKind gains:
BindPrelude       // Target "<module>.<proc>": a private prelude procedure
func LookupIn(name string, qb bool) *Builtin // QBOnly entries are invisible when !qb
```

**New builtins.** All have Phase 4.
- **Both dialects:** `CByte CSByte CShort CUShort`.
- **QB-only:** `Erl` (BindSpecial), `String` (`STRING$`), `Input` (`INPUT$`).
- **P4c:** `Point Eof Lof FreeFile` (QB-only); `SaveData LoadData DeleteData` (both dialects).

**QB overloads** are those of §4.7.

**QB math overloads.** For the math functions, the QB `Single` overload has `Single` parameters and result and the same Target as the `Double` overload. Lowering converts the argument to the host parameter type and the host result back to the overload result.

**Reference.** `reference.basicTypes` gains the four small types. Reference entries of QB-only builtins gain `"dialect": "qb"`.

### 6.3 Info, Program, Module, Symbol, Proc additions

```go
// sema.Program gains
QBFiles   map[int]bool // source file IDs in the QB dialect
Erl       bool         // some QB file reads Erl (lowering maintains $wb_erl)
StmtLines bool         // some source reads RuntimeError.Line or .File (Part D)

// sema.Module gains
Dialect    source.Dialect
Explicit   bool // QB: false unless the file says Option Explicit; modern: the program rule as today
OptionBase int  // 0 or 1

// sema.Symbol gains
Base       int  // arrays: default lower bound from the declaring file
Implicit   bool // created by implicit declaration
SharedDecl bool // module-level variable declared DIM SHARED or COMMON (QB visibility)

// sema.Proc gains
QB        bool             // declared in a QB file
StaticAll bool             // SUB … STATIC: every local has StorageStatic
GoSubs    bool             // contains GOSUB or ON … GOSUB
OnError   bool             // contains ON ERROR or RESUME (Part D lowers it per statement)
ErrLabels []*ast.LabelStmt // distinct ON ERROR GOTO targets; handler index = position + 1
```

**Where each statement is recorded:**
- **Labels.** Label references of `GOSUB`, `ON`, `RESUME` and `ON ERROR` go into `Info.Labels` (existing map).
- **QB builtin calls** go into `Info.Calls` like every builtin call. A `BindPrelude` call records the prelude `*Proc` in `Call` the same way a user call does (Part B's plan names the field).
- **`QBCallStmt`** (P4c F2) is checked like a call of the named private procedure in the named prelude module and is recorded in `Info.Calls[stmt]`.
- **Fixed-length strings.** Reads of fixed strings record `Convert` to `String`.

### 6.4 Rules (QB files)

**Lookup.** The scope rules are P4b-6. For a bare name, sema looks in this order:
1. constants, procedures, TYPEs and builtins (`LookupIn(name, true)`), by base name;
2. a variable declared with `As` under its base name;
3. a variable under its suffix or DEF key;
4. the `qbwords.Name` table (which gives its code);
5. an implicit variable or array.

**Types and conversions:**
- **Implicit type:** from the suffix, else the DEF table in effect at that point in the source (for procedures: at their header), else Single.
- **Literals, `/`, `^`, comparisons and math:** P4b-8.
- **Narrowing.** Assignment and argument narrowing between numeric types is implicit in QB files, with a run-time check. In modern files the existing rules apply, extended to the small kinds.

**Options and modes:**
- **Explicit:** each file's `Module.Explicit`.
- **Checked:** the P4b-9 rule, applied in `applyOptions`.
- **Parameters** default to `ByRef`.

**Inclusion and visibility:**
- The `qb` prelude module is included when `Program.QBFiles` is not empty (Part C4 adds this to the inclusion code).
- QB module visibility is P4b-4.

**Statement checks:**
- `DECLARE`: WB2018.
- `STRING * n`: WB2133.
- `SHARED` at module level: WB2134.
- `SWAP`: WB2135.
- `RESUME` without `On Error` in the procedure: WB2405.
- A suffix that conflicts with a declared type: WB2017.
- An array and a scalar with the same name: WB4106.
- `MID$` assignment target: WB2014 unless the target is a String variable, element or field.

**Modern files.** A suffix on a declared name gives WB4004 (Part A5 changes `declSuffix`).

### 6.5 Part D hooks

- The sema intrinsics table gains `__ErrLine(e As Exception) As Integer` and `__ErrFile(e As Exception) As String`.
- After checking, `sema/qb_flags.go` sets `Program.StmtLines` when `Info.Props` or `Info.Members` reference the members `Line` or `File` of `RuntimeError`. It is called from one line at the end of `check`.

### 6.6 Overload tie-break (both dialects, B1)

When several overloads accept the arguments only by widening, sema picks the one whose parameter types are pointwise narrowest. The rank is: Byte/SByte 0, Short/UShort 1, Integer 2, Long 3, Single 4, Double 5. If neither candidate is narrower everywhere, the result is WB2124 as today.

---

## 7. Back end contract (Parts C, D)

### 7.1 IR (C1)

`type NarrowKind int64` with these constants: `NarrowI32 = 0`, `NarrowS8 = 1`, `NarrowU8 = 2`, `NarrowS16 = 3`, `NarrowU16 = 4`. It is the AuxInt of `OpCheckNarrow` and `OpTestNarrow`.

| Kind | Operand | Result |
|---|---|---|
| 0 | I64 | I32, as today |
| 1–4 | I32 | I32, the same value when it is inside the range |

- **Out of range.** `OpCheckNarrow` raises error 6. `OpTestNarrow` gives the catchable test form, as for the other Test ops.
- **Printer.** Kind 0 prints exactly as today (goldens unchanged). The other kinds print `.s8 .u8 .s16 .u16`.
- **Other passes:**
  - the verifier checks the operand type;
  - constfold folds an in-range constant operand;
  - codegen (`codegen/narrow.go`) emits a range compare and `$wb_rterr`/`wb.rt_error`, exactly as kind 0 does;
  - the interpreter does the same.

### 7.2 Lowering rules (C2–C4)

- **Types in IR.** `irType` maps the small kinds to I32 and `FixedString` to `Ref(l.str)`.
- **Small arithmetic.** Add, Sub, Mul, Neg, IntDiv and Abs on a small result kind are computed in i32. Then:
  - checked mode: `OpCheckNarrow` with `types.NarrowKind`;
  - unchecked mode: wrap with `Shl`/`ShrS` (signed) or `And` (unsigned).
  - `Not` is always wrapped. `And`, `Or`, `Xor` and `Mod` need no fix-up.
- **Conversions:**
  - small → wider integer: no-op, or `OpExtendS` for I64;
  - small → float: `OpI2F`;
  - wider → small: always `OpCheckNarrow`;
  - float → small: `f2i` to i32, then `OpCheckNarrow`.
- **Comparisons in QB files** return `types.TShort`, with the same -1/0 value.
- **Fixed strings.** Every store into a `FixedString` location calls `rt_str_fix(s, n)`. Defaults are an n-space constant.
- **Lower bounds.** Arrays use `Symbol.Base` or `Field.Base` when `Bound.Lower` is nil.
- **GOSUB** (P4b-14): locals `gs` (ref to an I32 data array) and `gsTop` (i32).
  - Continuation ids count from 1 in source order. One id per `GOSUB` statement, and one per `ON … GOSUB` statement.
  - The `RETURN` switch has a default edge to a block that raises error 3.
- **ON n GOTO|GOSUB:** a `TermSwitch` on n plus one fall-through edge, after the range check for error 5.
- **Other statements:**
  - `SWAP` evaluates each lvalue address once.
  - `MID$` uses `rt_str_mid_set`.
  - `ERROR n` uses the normal raise path (`raiseTo` in catchable mode, `OpRaise` otherwise).
  - `WRITE` formats numbers like `PRINT` but without the sign space and without the trailing space.
- **QB redirect table** (`lower/qb_redirect.go`): lowering of `CLS`, `COLOR`, `LOCATE` and the pieces of `PRINT` in QB files goes through this table.
  - P4b targets: the console host imports and the `qb` module.
  - P4c F3: when `QBNeedScreen` is set in any file, the targets become `qbscreen.__QbScrCls`, `__QbScrColor`, `__QbScrLocate`, `__QbPrint(s)` and `__QbPrintZone()`. F3 edits only this table.
- **Dialect of a node:** `prog.QBFiles[n.Span().Start.File]`.

### 7.3 On Error lowering (D2)

**Statement indexes.** In a procedure with `Proc.OnError`, `statement()` gives every statement an index k (from 1, in lowering order). For each k:
- block `stmt_k` starts the statement;
- block `after_k` is where normal flow continues after it (for compound statements: after the whole construct);
- the statement first sets local `onCur = k`, plus `onErl = E(k)` when `Program.Erl`.

**Loops.** Loops also set `onCur = k(loop)` before their condition and increment code.

**Locals:**

| Local | Type | Meaning |
|---|---|---|
| `onH` | i32 | 0 none, -1 resume next, j ≥ 1 handler j |
| `onIn` | i32 | 1 while inside a handler |
| `onLoc` | i32 | k of the failing statement |
| `onErl` | i32 | when `Program.Erl` |
| `onExc` | ref Exception | the pending error |

**Global:** `$wb_erl` (i32).

**Dispatcher.** `raiseTarget()` and `afterCall` in such a procedure point to the dispatcher block:
1. If `onIn ≠ 0` or `onH = 0`: jump to the unwind exit, with `$wb_exc` still set.
2. Otherwise:
   - take `$wb_exc` into `onExc` and clear it;
   - set `Err` with `setErr` (P4a);
   - `$wb_erl = onErl`;
   - `onLoc = onCur`.
3. If `onH = -1`: clear `Err` and switch on `onLoc` to `after_*`.
4. Otherwise: `onIn = 1` and switch on `onH` to the handler labels.

**Resume forms:**
- **`RESUME`:** if `onIn = 0`, raise 20. Then `onIn = 0`, clear `Err`, and switch on `onLoc` to `stmt_*`.
- **`RESUME NEXT`:** the same, but switch to `after_*`.
- **`RESUME label`:** the same checks, then jump to the label.

**On Error statements:**
- **`ON ERROR GOTO label`:** `onH = j` and clear `Err`.
- **`ON ERROR RESUME NEXT`:** `onH = -1`.
- **`ON ERROR GOTO 0`:** if `onIn ≠ 0`, set `$wb_exc = onExc` and jump to the unwind exit. Otherwise `onH = 0`.

**Catchable mode.** `Program.Catchable` is set when any procedure has `OnError`. The exceptions prelude is then included, as for `Try`.

### 7.4 Statement tables (D1)

When `Program.StmtLines` is set, lowering:
- emits rtlib-style functions `rt_stmt_line(id) i32` and `rt_stmt_file(id) str`;
- fills their bodies after all statements are known, from `m.Stmts`. The tables are string constants: two code units per statement for the line, and one for the file index.

`__ErrLine` and `__ErrFile` read `Exception.__stmt` and call them.

When the flag is not set, the two intrinsics lower to 0 and "".

### 7.5 rtlib (C4)

Names and Go-level signatures; Part C uses rtlib's registration conventions.

| Function | Signature | Meaning |
|---|---|---|
| `rt_qbrnd` | `() f64` | |
| `rt_qbrnd_arg` | `(x f64) f64` | |
| `rt_qbrnd_seed` | `(n f64)` | |
| `rt_qbrnd_timer` | `()` | |
| `rt_qb_chr` | `(n i32, stmt i32) str` | n outside 0..255 raises 5 |
| `rt_qb_asc` | `(s str, stmt i32) i32` | "" raises 5 |
| `rt_str_fix` | `(s str, n i32) str` | |
| `rt_str_mid_set` | `(s str, start i32, len i32, v str, stmt i32) str` | len -1 means rest |

**QB RND state.** A global `$rt_qbrnd` (i32) stores state XOR &H50000, so zero-initialized memory means &H50000.

### 7.6 P4c back end (F2)

- `ir.Module` gains `QBFlush *ir.Function`. It is `qbscreen.__QbFlush` when that module is included.
- `resume` keeps it as a root.
- Codegen exports it as `wb_qb_flush`, with no parameters and no results.
- `interp.Run` calls it once after the run ends for any stop reason except `StopInternal`, then fills `Result.PixelHash`.
- **Intrinsics:**
  - `__PixNew(n As Integer) As String` (n zero units);
  - `__PixGet(buf As String, i As Integer) As Integer`;
  - `__PixSet(buf As String, i As Integer, v As Integer)`;
  - `__PixFill(buf As String, i As Integer, n As Integer, v As Integer)`.

  They lower to the HString data ops without checks; the prelude clips every index.

---

## 8. Runtime and host contract

### 8.1 P4b

There are no new registry rows; the registry keeps 79 rows (0..78). Changes:
- **`wb.locate`:** 0 for a row or column keeps the current value. This is in Go `Machine.Locate` and JS `console.js` (C4).
- **Runtime messages** (D1): every table gets the new numbers of §10.2. The tables are `diag.RuntimeMessage`, `interp.runtimeMessages`, `__RuntimeText` in `exceptions.bas`, `core.js`, and `manualdata.RuntimeErrors`. The en and de `wasbas.rt.<n>` keys are added, plus the 14 byte copies.
- **Go interpreter:** `interp.RuntimeError` gains `File string` (= `m.Files[m.Stmts[stmt].File]`).

### 8.2 P4c registry rows

Rows are appended after row 78. All rows have Phase 4.

| Row | Name | JS sig | Params → Results | Flags | JS file |
|---|---|---|---|---|---|
| 79 | `wb_gfx.qb_present` | `siis` | pix VStr, w VI32, h VI32, pal VStr → — | | `qb-screen.js` |
| 80 | `wb_io.open` | `siit` | name VStr, mode VI32, num VI32, stmt → — | Stmt | `storage.js` |
| 81 | `wb_io.close` | `i` | num VI32 (0 = all) → — | | `storage.js` |
| 82 | `wb_io.write` | `ist` | num, text VStr, stmt → — | Stmt | `storage.js` |
| 83 | `wb_io.zone` | `it` | num, stmt → — | Stmt | `storage.js` |
| 84 | `wb_io.read_line` | `it` | num, stmt → VStr | Stmt | `storage.js` |
| 85 | `wb_io.read_item` | `iit` | num, numeric VI32, stmt → VStr | Stmt | `storage.js` |
| 86 | `wb_io.eof` | `it` | num, stmt → VI32 (-1/0) | Stmt | `storage.js` |
| 87 | `wb_io.lof` | `it` | num, stmt → VI32 | Stmt | `storage.js` |
| 88 | `wb_io.freefile` | `t` | stmt → VI32 | Stmt | `storage.js` |
| 89 | `wb_io.kill` | `st` | name, stmt → — | Stmt | `storage.js` |
| 90 | `wb_io.save_data` | `sst` | key, value, stmt → — | Stmt | `storage.js` |
| 91 | `wb_io.load_data` | `s` | key → VStr | | `storage.js` |
| 92 | `wb_io.delete_data` | `s` | key → — | | `storage.js` |

**Index constants:** `IdxQbPresent = 79`, and `IdxIoOpen = 80` … `IdxIoDeleteData = 92`, in table order.

**String results** follow the pattern of the `wb.inkey` row (the `Fetch` flag).

**Updates.** The pinned row counts in `host_test.go` go from 79 to 80 (F1) and then to 93 (J1). `interp/media.go`'s dispatch range check grows to cover the new rows.

**Rows with Stmt** raise their error numbers catchably, the way `LoadImage` does. Two keys are limited to 1–64 units, otherwise error 5: the `save_data` key and the `delete_data` key.

### 8.3 Go host API (P4c)

```go
func (md *Media) QBPresent(pix []uint16, w, h int32, pal []uint16) error // w == 0: hide; else len(pix) == w*h, len(pal) == 768
func (md *Media) PixelHash() string                                      // "" before the first present with w > 0; reset by w == 0
// interp.Result gains PixelHash string.
type Store struct{ Data, Files map[string]string } // host/storage.go
// host.MachineOptions gains Store *Store (nil: empty); host.Machine gains Store *Store and the open-file table.
```

### 8.4 Pixel hash

The hash is FNV-1a 64: offset basis 0xcbf29ce484222325, prime 0x100000001b3.

It runs over this byte stream:
1. w as 2 bytes little-endian;
2. h as 2 bytes little-endian;
3. the low byte of each pixel code unit, row-major;
4. the 768 palette bytes (R, G, B for each entry; 8-bit).

The output is 16 lowercase hex digits. Go (`host/qbpresent.go`) and JS (`qb-screen.js`) compute it at every present, and the host keeps the last one.

### 8.5 JS runtime and runner (P4c)

- **New runtime files.** `qb-screen.js` and `storage.js` join `RUNTIME_FILES` in `node-host.mjs` and `jsImportFiles` in `js_sync_test.go`.
- **`node-host.mjs`:**
  - `runModule` calls `ex.wb_qb_flush()` (if exported) in `finish()`;
  - it returns `pix` (string, "" when there was no present) and `store`;
  - it takes the option `store`.
- **Runner messages:**
  - `wb:run` gains `store` (object);
  - the new runner → IDE message is `{type: 'wb:store', store}`, sent when the store changed, at most every 500 ms, and once at exit.
- **Runner display:**
  - the runner calls `wb_qb_flush` at yields, at most once per animation frame, and at exit;
  - it shows the QB canvas at 4:3 (Part G).

### 8.6 Server route (P4c K1)

`wasbasSavePath = "/api/wasbas/save"`, registered in `registerWasBasRoutes`.

**`GET ?root=<project root>`** returns 200 with the store JSON. When the file is missing it returns the empty store.

**`PUT ?root=…`** takes the store JSON as its body and returns 204.

**Request checks:**
- `root` is checked by the same helper `/api/wasbas/asset` uses.
- The body is limited to 8 MiB.
- Unknown fields are rejected.
- `version` must be 1.
- Values must be strings.
- Keys must have 1–64 units, and file names must follow the P4b-30 rule.
- The store must stay within the quota.

**Errors** are answered with `writeWasBasError(w, 400, "invalid_store", …)`.

**Writing.** The file is written atomically (temp file plus rename) to `<root>/.wasbas/save/store.json`, with directory mode 0o700 and file mode 0o600.

---

## 9. Prelude and rtlib modules

**`prelude.Module`** gains `AnyQB bool` (included when the program has a QB file) and `Need uint32` (included when some file has that `QBNeeds` bit). `Modules()` returns them in this order: exceptions, collections, vec, qb, qbscreen (P4c), qbsound (P4c).

**`@prelude/qb.bas`** (modern dialect; C4, with E1 adding PRINT USING). Every procedure is Private:

```basic
Sub __QbSleep(seconds As Integer)                     ' <= 0: wait for a key and consume it
Function __QbInputChars(count As Integer) As String   ' INPUT$(n): n keys, blocking (Sleep 10 between polls)
Sub __QbCls(mode As Integer)
Sub __QbColor(fore As Integer, back As Integer)
Sub __QbLocate(row As Integer, col As Integer)
Function __QbString(count As Integer, code As Integer) As String
Function __QbStringS(count As Integer, s As String) As String
Class __QbUsing                                       ' E1: format cursor; fields are E1's choice
Function __QbUsingStart(fmt As String) As __QbUsing
Function __QbUsingNum(u As __QbUsing, v As Double) As String  ' literal text before the field + the field
Function __QbUsingStr(u As __QbUsing, v As String) As String
Function __QbUsingEnd(u As __QbUsing) As String       ' literal text up to the next field or the end
```

**`PRINT USING` lowering:** `u = __QbUsingStart(f)`; then for each value, print `__QbUsingNum` or `__QbUsingStr`; then print `__QbUsingEnd(u)` and the newline rule.

**`@prelude/qbscreen.bas`** (P4c F3). Every procedure is Private. The parser and lowering use these exact names:

```basic
Sub __QbScreen(mode As Integer)
Sub __QbPSet(x As Single, y As Single, c As Integer, flags As Integer)        ' 1 STEP, 2 PRESET; c -1 = omitted
Sub __QbLine(x1 As Single, y1 As Single, x2 As Single, y2 As Single, c As Integer, box As Integer, style As Integer, flags As Integer)
    ' box 0 line, 1 B, 2 BF; style -1 = none; flags 1 first point omitted, 2 STEP first, 4 STEP second
Sub __QbCircle(x As Single, y As Single, r As Single, c As Integer, startA As Single, endA As Single, aspect As Single, flags As Integer)
    ' flags 1 STEP, 2 start given, 4 end given, 8 aspect given
Sub __QbPaint(x As Single, y As Single, c As Integer, border As Integer, flags As Integer)  ' flags 1 STEP
Sub __QbDraw(cmd As String)
Sub __QbPalette(attr As Integer, rgb As Integer, flags As Integer)            ' flags 1: no arguments (reset)
Function __QbPoint(x As Single, y As Single) As Integer                       ' -1 outside the screen
Sub __QbScrCls(mode As Integer)
Sub __QbScrColor(fore As Integer, back As Integer)
Sub __QbScrLocate(row As Integer, col As Integer)
Sub __QbPrint(s As String)
Sub __QbPrintZone()
Sub __QbFlush()                                                               ' presents when dirty
```

- In mode 0, the `Scr` procedures and `__QbPrint` forward to the console.
- `Point` (the builtin) binds to `qbscreen.__QbPoint` through BindPrelude. It also sets the `QBNeedScreen` inclusion: the parser sets the bit when a QB file mentions `POINT(`.

**`@prelude/qbsound.bas`** (P4c H1): `Sub __QbSound(freq As Double, ticks As Double)` and `Sub __QbPlay(mml As String)`, both Private.

**`@prelude/exceptions.bas`** (D1):
- `RuntimeError` gains `ReadOnly Property Line As Integer` (Get returns `__ErrLine(Me)`).
- It also gains `ReadOnly Property File As String` (Get returns `__ErrFile(Me)`).
- `__RuntimeText` gains the new numbers.

**Inclusion and order:** P4a's name-scan inclusion is unchanged for modern modules. The QB modules are compiled after `vec`, in `Modules()` order.

---

## 10. Diagnostics and runtime numbers

### 10.1 Catalog

The catalog grows from 128 to 143 in P4b (all added in B0), and from 143 to 145 in P4c (F0). Templates are exact; en.json equals them. B0 and F0 write de.json and copy en.json byte for byte to the 14 other locales.

| Code | Sev | Template | Emitted by |
|---|---|---|---|
| WB1033 | Error | `Option Base must be 0 or 1` | A4 |
| WB1034 | Error | `'$DIALECT' must be on line 1` | A3 |
| WB2017 | Error | `'{name}' is declared As {type}; the suffix '{suffix}' names a different type` | B2 |
| WB2018 | Error | `DECLARE {kind} '{name}' does not match a {kind} with that name and parameter count in this file` | B2 |
| WB2133 | Error | `A fixed-length string needs a constant length from 1 to 32767 and is allowed only in Dim, Static, Shared, Common and TYPE fields` | B2 |
| WB2134 | Error | `'Shared' is only allowed inside a Sub or Function` | B2 |
| WB2135 | Error | `'Swap' needs two variables of the same type, found {left} and {right}` | B3 |
| WB2405 | Error | `'{stmt}' needs 'On Error GoTo' in the same procedure` | B3 |
| WB4004 | Error | `'{feature}' is only available in QB mode; put '$DIALECT: QB on line 1` | A5 |
| WB4101 | Error | `'{feature}' reads or writes DOS memory or hardware ports, which WasBas does not have` | A3 (statements), B2 (names) |
| WB4103 | Error | `'{feature}' is not supported in QB mode` | A3, B2 |
| WB4104 | Error | `Event trapping ('{feature}') is not supported in QB mode; poll InKey$ or Timer in a loop` | A3 |
| WB4106 | Error | `'{name}' is used as an array and as a variable; QB mode needs different names` | B2 |
| WB4107 | Error | `A multi-line 'DEF FN' is not supported in QB mode; use a FUNCTION` | A3 |
| WB4108 | Error | `'{feature}' needs a printer, which WasBas does not have; use PRINT` | A3 |
| WB4102 | Error | `'{feature}' is not supported in QB mode; open text files FOR INPUT, OUTPUT or APPEND` | P4c J2 |
| WB4105 | Error | `'{feature}' is not supported in QB mode; draw on the visible screen with plain coordinates` | P4c F2 |

**Codes that change** (A5 changes them, together with the handbook):
- GOSUB and ON in modern files: WB4001 → WB4004;
- a type suffix on a declared name in a modern file: WB4001 → WB4004;
- `Option Base` in a modern file: WB1025 → WB4004;
- manifest `"dialect":"qb"`: accepted instead of WB4001.

**The QB dialect error.** `'$DIALECT: QB` no longer gives WB4001.

**Pending set.** `sema/coverage_test.go` gains `var pending = map[diag.Code]bool{…}`; `TestCoverage` skips codes in it.
- B0 puts in the 15 P4b codes.
- Each emitting task removes its codes when it adds the sema expectation.
- The set is empty after A5.
- F0 adds the 2 P4c codes, and J2 and F2 remove them.

### 10.2 Runtime error numbers

All are added in D1, so the `try` goldens change only once.

| No. | English text | Raised by |
|---|---|---|
| 20 | `Resume without error` | RESUME (P4b) |
| 54 | `Bad file mode` | wb_io (P4c) |
| 55 | `File already open` | wb_io (P4c) |
| 61 | `Disk full` | storage quota (P4c) |
| 64 | `Bad file name` | wb_io (P4c) |
| 67 | `Too many files` | FREEFILE (P4c) |

These numbers already exist and are reused: 3 (RETURN), 5 (ON range, ERROR n, MID$, CHR$, SOUND below 37), 6 (overflow), 13 (READ of raw text, PRINT USING type), 28 (GOSUB depth), 52, 53, 62.

---

## 11. Corpus, QB corpus, demo, docs, handbook and IDE

**Conformance (B0 setup):**
- `conformance.go`'s prefix list gains `qb_` and `qbc_`.
- The lint allows up to 200 lines for `qbc_`.
- `TestCorpusCounts` gains the groups `qb_` (P4b ≥ 40, P4c ≥ 60) and `qbc_` (P4b ≥ 15, P4c ≥ 30). The total minimum counts cases outside `qbc_` (P4b 350, P4c 400).
- P4c F4 adds `.pix` to the allowed extensions, `Case.Pix *string` and `Outcome.Pix string`. It also adds the comparison in `run_test.go`, `expect.pix` and `interp.pix` in the build-suite manifest, and `compareRun` in `test-wasbas.mjs`.
- `go test ./internal/wasbas/conformance -run TestConformance -update-pix` writes the missing `.pix` files from the L0 run.
- `wasbas-dev qbshot <file.bas> <out.png>` writes the final frame so a reviewer can look at it (Go `image/png`).

**QB corpus:**
- The 30 `qbc_` programs are original: written for WasBas, not copied from books or archives.
- They are in classic style and cover games, reports, simulations and drawings.
- Each has `.out` or `.pix`, and an optional `.in` or `keys=`.
- P4b writes the text-mode half (E2). P4c writes the graphics, sound and file half (L1).

**Demos** (P4c L2a and L2b, amended by CR-L1, §21): eight original SCREEN 13 QB demos in `internal/wasbas/examples/`: `qb-starlight`, `qb-plasma`, `qb-inferno`, `qb-tunnel` (L2a) and `qb-metaballs`, `qb-ripples`, `qb-julia`, `qb-vector` (L2b). Each recomputes the whole screen every frame, syncs with one `WAIT &H3DA, 8` and shows a HUD with fps and Mpx/s (or Miter/s). `galleryIDs` gains them last, and `wantDemos` goes from 19 to 27.

**Reference topics:**
- E3 adds `qb` (dialect, names, GOSUB, DATA) and `on-error`.
- L3 adds `qb-graphics`, `qb-sound` and `qb-files`.
- Each body is at most 1200 characters, and `reference_test.go`'s exact topic list is updated.

**Developer and agent docs:**
- `documentation/wasbas.md` gains `### QB dialect (P4b)` and `### QB screen, sound and files (P4c)`.
- `prompts/tools_manuals/wasbas.md` gains a short QB section with one example. There are still at least 5 valid JSON examples, and the schema stays at or under 800 tokens.

**Handbook:**
- `manual.ExpectedNames` adds `qbwords.Statements()` (E3).
- E3 and L3 write entries for every new expected name: keywords unchanged, the new builtins, the basic types, the codes, `rt20` etc., `runtimeerror.line` and `runtimeerror.file`, and the QB words. They follow the handbook Part 0 entry rules (`{{names}}` etc.).
- Breaking examples:
  - B1 fixes the examples that show `As Byte` → WB2006: it changes them to `As Decimal`.
  - A5 fixes the GOSUB/ON/suffix examples (now WB4004), the "On Error is not supported" passages, the rt-3 text and the unsupported-features appendix.
  - Those tasks grep `documentation/wasbas-manual/` for `As Byte`, `WB4001`, `GoSub`, `On Error`, `Resume` and `suffix`.

**IDE:**
- E3: `wasbas-lang.js` highlights the QB statement words when line 1 is `'$DIALECT: QB`.
- K2: the storage mirror.
- G1: the 4:3 QB canvas and flush at yields.
- Diagnostics and runtime texts come from the i18n keys automatically.

---

## 12. Test policy and commands (P4b-1: minimal tests)

**One focused check per behaviour.**

| Task | Minimal tests it adds (and no more) |
|---|---|
| A1 | `source` test: `DetectDialect` on 4 inputs (QB; Modern; BOM plus spaces; metacommand on line 2 ignored). One lexer test: token kinds of a 6-line QB snippet (`a&`, `TRUE` as IDENT, `INPUT$`, `?`, `HASH`, raw DATA items) |
| A2 | `clone_test.go`: deep copy of one QB file containing every new node; Inspect reaches a node inside each new container |
| A3 | parse golden `testdata/parse/qb_stmt.bas` (every form of §4.2, §4.5, §4.6); `testdata/sema/qb_parse.bas` (WB1034, WB4101, WB4103, WB4104, WB4107, WB4108) |
| A4 | parse golden `qb_decl.bas` (§4.3, §4.4, `e.Line`); `qb_parse.bas` gains WB1033; one format test (a QB file comes back unchanged) |
| A5 | `testdata/sema/qb_modern.bas` (WB4004 at its four sites); updated pins in `parser_test.go` and `sema_test.go`; `go test ./internal/wasbas/manual -run '(?i)(TestExamples\|TestFresh)'` |
| B0 | catalog count 143; i18n test; `Load` accepts `qb_` and `qbc_`; the `qbc_` lint limit |
| B1 | one `types` test (Widens/Promote/IntRange, 10 rows at most); builtins pins; `testdata/sema/small_types.bas` (WB2105 without CByte; the tie-break picks the Short overload) |
| B2 | `testdata/sema/qb_names.bas` (WB2017, WB2018, WB2133, WB2134, WB4106, a name from `qbwords`); one `sema_test.go` check of `QBFiles` and `Module.Dialect` for a 2-file project |
| B3 | `testdata/sema/qb_stmts.bas` (WB2135, WB2405, WB2007 for a GOSUB label, an ON label list) |
| C1 | `interp/narrow_test.go`: a hand-built module with `check.narrow.s16` on 40000 raises 6 at L0, folds in constfold, and emits wasm that validates |
| C2 | at least 4 `num_small_*` (modern) and at least 6 `qb_int_*` (suffixes, DEF, overflow 6, Single `/` and literals, comparison -1, fixed strings, Option Base); IR golden `qb_small` |
| C3 | at least 14 `qb_*` covering GOSUB (and error 3), ON (and error 5), DATA raw, SWAP, MID$, WRITE, SHARED visibility, STATIC SUB, DEF FN, ERROR n, implicit arrays; IR golden `qb_gosub` |
| C4 | at least 6 `qb_*`: RND (pinned first 5 values with and without RANDOMIZE 1), CP437 CHR$/ASC, CLS/COLOR/LOCATE with omitted values, SLEEP and INPUT$ with `keys=`; `prelude_test.go`: `qb.bas` compiles alone |
| D1 | 2 `exc_line_*` programs (Line/File of a caught error in the entry and in an imported file); `TestRuntimeMessages`; i18n. `testdata/ir/try.*` regenerated with `-update`. Review: the diff may only add the two getters and the new message cases |
| D2 | at least 8 `qb_onerror_*` (GoTo handler; RESUME; RESUME NEXT; RESUME label; ON ERROR GOTO 0 re-raise; ON ERROR RESUME NEXT; ERL with line numbers; an error in a called SUB resumes after the CALL; error 20); IR golden `qb_onerror`; `testdata/l2/chaos_onerror.bas`; `resume/onerror_test.go` `TestOnErrorUnderTry` |
| E1 | at least 4 `qb_using_*` covering every mask of §4.6 |
| E2 | at least 15 `qbc_*`; `TestCorpusCounts` with the P4b minimums |
| E3 | `TestTopics`, `TestTopicExamplesRun`, the agent manual tests, i18n; manual `TestCoverage` (complete) and `TestFresh` after the full build |
| F0 | catalog count 145; i18n |
| F1 | Go host test: the hash of a fixed 2×2 frame (pinned hex); the same frame in `test-runtime-unit.mjs`; `js_sync_test`; row count 80 |
| F2 | parse golden `qb_gfx.bas`; sema expectation WB4105; one interp test: `QBFlush` runs after the end and `PixelHash` is set |
| F3 | at least 6 `qb_gfx_*` that print `POINT` readbacks to `.out` (no `.pix` yet) |
| F4 | `.pix` on at least 10 `qb_gfx_*`; the Node stage compares pix |
| G1 | one runner unit test: flush is called at most once per frame and once at exit |
| H1 | one Go test: the command log of `PLAY "T120 L4 O4 CDE"` holds 3 tones with exact freq/ms; 2 `qb_sound_*` that print TIMER deltas |
| J1 | one Go host test (open, write, close, read, eof, kill, error 61); the same in `test-runtime-unit.mjs`; row count 93 |
| J2 | at least 6 `qb_file_*`, 2 `io_save_*`; parse golden `qb_files.bas`; sema expectation WB4102 |
| K1 | one handler test (round trip; bad root rejected; over-quota rejected) |
| K2 | one runner unit test (`wb:run` store in → `wb:store` out) |
| L1 | at least 15 more `qbc_*`; `TestCorpusCounts` with the P4c minimums |
| L2 | `TestDemos` and the Node demo stage |
| L3 | as E3 |

**Commands** (run from the repo root; always scoped):
- per Go package: `go test ./internal/wasbas/<pkg>/ -count=1`;
- conformance subset: `go test ./internal/wasbas/conformance -run 'TestConformance/cases/(qb_|num_small_)' -count=1`;
- handbook: `go test ./internal/wasbas/manual -run '(?i)(TestFresh|TestCoverage)' -count=1`, plus `TestExamples` for tasks that edit examples;
- handbook build: `node scripts/wasbas-manual/build.mjs --html-only` (rule P4b-23), and `npm run build:wasbas-manual` only in E3 and L3;
- ui guards: `go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1`;
- server: `go test ./internal/server -run '(?i)wasbas' -count=1`;
- agent: `go test ./internal/agent -run '(?i)(wasbas|ToolSchemaManualSync)' -count=1`;
- Node: `npm run test:wasbas` (from batch 4 on in P4b, and in every P4c batch).

**Never run** `go build ./...` or a repo-wide `go test ./...`; they take over 30 minutes here. `-run` patterns are grouped as `(?i)(a|b)`.

**Known foreign failures:** report them; do not fix them. `TestBuildStopsAtDeadline` is wall-clock sensitive, so rerun it alone before treating it as a failure.

---

## 13. Commit procedure

**Who does what:**
- maker-agent writes code;
- test-agent runs the tests;
- reader-agent reviews, together with security-agent for J1, K1 and K2;
- docs-agent writes E3 and L3.

**GitNexus:**
- Before editing an existing symbol, the maker runs `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "<symbol>" --direction upstream --repo .`. There is one impact call per symbol, each in its own call.
  - On HIGH or CRITICAL: stop and report.
  - On UNKNOWN (expected for most WasBas symbols): confirm the callers with a scoped `git grep -n` and continue.
- The P4b hot spots are `parseStmt`, `parsePrint`, `parseReturn`, `parseData`, `memberName`, `resolve`, `implicitVar`, `declSuffix`, `intLit`, `applyOptions`, `resolveOverload`, `irType`, `convert`, `statement`, `raiseTarget`, `afterCall`, `checkOverflow`, `Promote` and `Widens`.

**Each commit:**
- Before every commit, run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .`. A partial or UNKNOWN result is expected for WasBas and is noted in the report.
- Commit with `bash C:/disposable/wasbas/commit-paths.sh -m "<type>(wasbas): <summary>" -- <every path the task wrote>`, in the main checkout. Other sessions commit there too.
- Nobody runs `git add`, `git commit`, `git stash`, `git reset` or `git checkout`. Nobody pushes.
- A task that ran `--html-only` lists its changed `ui/wasbas-manual/` files with `git status --porcelain -- ui/wasbas-manual` (read-only) and adds them to the paths.
- There is one commit per task. Types are `feat`, `fix`, `test` and `docs`.

---

## 14. Task index and batches

Tasks are numbered per part. Within a part they run in order. Within a batch, different parts may run in parallel. ★ marks a risky batch: it gets one combined review (P4b-1).

| Part | Tasks (outline; the part file is authoritative) |
|---|---|
| A | **A1** dialect carrier and QB lexer rules · **A2** AST nodes, fields, Clone, Inspect · **A3** parser QB statements (§4.2, §4.5, §4.6, `qbwords`, WB1034/41xx) · **A4** parser QB declarations (§4.3, §4.4, `Line` member name, formatter) · **A5** modern-file WB4004 flips, pins, handbook fixes |
| B | **B0** catalog, i18n, pending set, conformance prefixes and lint, coverage partial · **B1** small types, fixed strings, builtin dialect fields and new builtins, tie-break, reference, Byte handbook fix · **B2** QB names, keys, DEF tables, implicit variables, SHARED, declarations, Option Base, literals and Single rules, checked/explicit/ByRef rules · **B3** QB statements, labels, On Error sema, BindPrelude and QB-only builtins, `Erl` |
| C | **C1** IR NarrowKind (ops, print, verify, constfold, codegen, interp) · **C2** small-int and fixed-string lowering, Option Base, QB comparisons · **C3** GOSUB, ON, DATA raw, SWAP, MID$, WRITE, ERROR n, implicit arrays, STATIC SUB, QB overload conversions, redirect table · **C4** rtlib QB RND and CP437, `qb.bas` (without USING), inclusion, Locate 0 |
| D | **D1** runtime messages, `RuntimeError.Line/.File`, statement tables, interp `File`, try goldens · **D2** On Error lowering, Resume, Erl, chaos and Try tests |
| E | **E1** PRINT USING and QB number text · **E2** QB `STR$`, `qbc_` text corpus and counts · **E3a** topics, IDE highlighting, developer and agent docs · **E3b** handbook reference entries · **E3c** appendix entries, coverage complete, full build |
| F | **F0** P4c catalog · **F1** `qb_present` row (Go, JS, hash) · **F2** graphics words → `QBCallStmt`, inclusion bits, intrinsics, `QBFlush` export · **F3a** `qbscreen.bas` modes, LINE, CIRCLE, PAINT, PALETTE, WAIT frame sync · **F3b** DRAW, font, text, redirect · **F4** `.pix` conformance, `qbshot` |
| G | **G1** runner 4:3 display, flush at yields |
| H | **H1** SOUND/PLAY words, `qbsound.bas` |
| J | **J0** program store type (`host/storage.go`) · **J1** `wb_io` rows (Go store, JS `storage.js`) · **J2** file statements, EOF/LOF/FREEFILE, SaveData API, lowering |
| K | **K1** save route · **K2** IDE and runner mirror |
| L | **L1** corpus completion · **L2a** demos Starlight, Plasma, Inferno, Tunnel · **L2b** demos Metaballs, Rain Pond, Julia, Vector · **L3** docs, handbook, full build |

| Batch | Tasks | Needs |
|---|---|---|
| 1 | A1, B0, C1 | P4a + handbook rounds on main |
| 2 | A2, A3, A4, B1 | batch 1 |
| 3 | B2, B3 | batch 2 |
| 4 ★ | A5, C2, C3, C4 | batch 3 |
| 5 ★ | D1, D2 | batch 4 |
| 6 | E1, E2 | batch 5 |
| 7 | E3a, E3b, E3c (in this order) | batch 6 (closes P4b) |
| 8 | J0, F0, F1, K1 ★ (security) (in this order) | P4b landed |
| 9 ★ | F2, J1 | batch 8 |
| 10 ★ | J2, F3a, F3b (in this order) | batch 9 |
| 11 | H1, K2 ★ (security), F4 (in this order) | batch 10 |
| 12 | G1, L1, L2a (in this order) | batch 11 |
| 13 | L2b, L3 (in this order) | batch 12 (closes P4c) |

**After each batch:**
- run `go test ./internal/wasbas/... -count=1` and the commands of the batch's tasks;
- run `npm run test:wasbas` from batch 4 on;
- the existing 303 programs, the 19 demos and every golden not named in §12 must stay green and unchanged.

**Batch rules.** C-tasks in batch 4 do not edit sema files. A sema fix they need goes through a Part B change request into batch 5.

---

## 15. Risks and mitigations

| Risk | Mitigation |
|---|---|
| The dialect switch changes modern behaviour | Every QB rule is guarded by the file's dialect. There are no new keywords. Exit 5 requires byte-identical goldens. |
| Suffix keys and SHARED scoping break sema invariants | The new logic lives in `sema/qb_*.go` behind one hook in `resolve` and one in `implicitVar`. `qb_names.bas` pins the rules. |
| 16-bit checks slow QB programs | One compare pair per arithmetic op, the same cost class as P1's checked mode. Constfold removes constant cases. |
| Per-statement On Error form blows up `br_table` sizes | It applies only to procedures with `On Error`. One switch has at most 2 targets per statement. |
| A Resume target is merged away by opt | The switch edges keep every target referenced. Threading an empty `after_k` block is semantics-preserving. `qb_onerror_*` runs at L0 and L1 (optimized). |
| Suspension inside a handler loses `onLoc`/`onIn` | They are ordinary locals and liveness saves them. `chaos_onerror.bas` and `TestOnErrorUnderTry` run seeds 1–3. |
| Single-precision QB rules print surprising digits | FormatSingle already exists (P1). The corpus pins the output. The handbook explains INTEGER = Short and LONG = Integer in messages. |
| The prelude framebuffer is slow at 640×480 | One string copy per present, throttled to the frame rate. Drawing is compiled wasm. `__PixFill` handles spans. |
| Pixel hashes differ between engines | One implementation in prelude IR. `qb_present` only copies. The hash is pinned in Go and JS by F1. |
| Storage route abuse (path escape, huge bodies) | Same root validation as the asset route, an 8 MiB body cap, a unit quota, name rules, atomic writes, and a security review in batches 8 and 11. |
| Handbook freshness churn | P4b-23: `--html-only` per task, one full build per phase. |
| Handbook examples break silently | A5 and B1 run `TestExamples` and fix the passages in the same commit. |
| RND start seed differs from real QBasic | Documented as unverified. It is a single constant if evidence appears later. |

---

## 16. Brief for the part writers (read all of it)

You write one part of the WasBas P4b or P4c implementation plan. You can only read files, so the plan comes back as your reply text (handback). The coordinator extracts it byte for byte from your transcript and applies it with a script. The format rules are therefore strict.

### Inputs (read before writing)

1. **The contract:** this file. Read all of it. It is binding: never rename, retype or reinterpret anything it defines. Cross-part agreements exist only here and in the contract sections of the wave 1 plans.
2. **Research notes** in `C:/disposable/wasbas/p4b/`: `recon-front.md`, `recon-back.md`, `recon-runtime.md`, `recon-tests.md` and `research-qb-rnd.md`. Read the ones your part touches. Line numbers may have moved, so always confirm against the real file.
3. **The spec** (§3.2–§3.11, §6.3, §6.4), the P4a Part 0, and for E3/L3 the handbook Part 0 (`2026-12-09-wasbas-manual-0-overview.md`).
4. **The real code.** Read every file you modify and every API you call, in `C:/Users/Andi/Documents/repo/AuraGo`. A format example of a finished part plan: `docs/superpowers/plans/2026-12-08-wasbas-p4a-a-frontend.md` (read its head and two tasks).
5. **Waves:**
   - **Wave 1** is Parts A and B. Each starts with `## Contract for later parts`:
     - A: the final AST declarations, which construct produces which node, the spans, the token kinds, and the QB lexer state.
     - B: every `types`, `builtins` and `sema` addition with its meaning, how each QB statement and builtin is recorded, and the hook points C and D use.
   - **Wave 2** is Parts C, D and E. They read the Part A and B plans. The code those plans describe does not exist yet, so base your Old texts on the files as they will be after the earlier batches (§14).
   - **Wave 3** is P4c (F, G, H, J, K, L). It is written after P4b has landed, so read the real code. Parts F and J start with `## Contract for later parts`:
     - F: the screen API, flush, pix and runner hooks;
     - J: the storage host API and message shapes.

### Output format (machine-applied — follow exactly)

**Header.** Start your first reply with exactly this header, with nothing before it:

```
# WasBas P4b — Part X: <name>          (P4c parts: "# WasBas P4c — Part X: <name>")

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** …
**Architecture:** …
**Tech Stack:** …
**Files:** (every file this part creates or modifies, with one line of purpose)
---
```

**Change requests.** Next comes `## Part 0 change requests` (after the contract section for A, B, F and J). It holds the exact proposed change, the evidence (file:line) and the reason. Write the plan as if the request were accepted. If there are none, write "None".

**Tasks.** Each task starts with a line `### Task X1: <title>`, then `**Files:**` (Create/Modify/Test lines), then steps, each a line `- [ ] **Step N: <title>**`.

**New file or full rewrite:** a line `File: \`relative/path\`` directly followed by ONE fenced code block with the complete file content. No placeholders, no "…", no "same as above".

**Edit of an existing file:**
- A line `Edit: \`relative/path\``, then a line `Old:` followed by a fenced block with the exact current text. It must occur exactly once in the file as it will be at that step.
- Then a line `New:` followed by a fenced block with the replacement.
- Copy Old text byte-exact (spaces, tabs, quotes). Write LF; the tool keeps the target's line endings. Keep Old blocks small but unique.

**Fences:** use ``` normally. If the content itself contains ```, use a longer fence (````).

**Commands:** put them in a fenced `bash` block, each followed by `Expected:` and the expected result. Run from the repo root.

**Order inside a task:** test first → run it and expect the stated failure → implementation → run it and expect PASS → commit. A step that generates goldens (`-update`, `-update-pix`) must say so and give a review checklist.

**Impact step:** before a step that edits an existing Go or JS function, add a step that runs the impact command of §13 for that symbol, one call per symbol. It says what to do: on HIGH or CRITICAL stop and report; on UNKNOWN confirm with a scoped `git grep -n` and go on.

**Commit step** (every task ends with one):

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): <summary>" -- <every path the task wrote>
```

### Content rules

- **Complete code.** Every step has complete, working code. You cannot run anything; the coordinator dry-runs the plan in a scratch copy. Use real import paths and real names (read them). Go must be gofmt-clean (tabs).
- **Go files under about 800 lines.** Put new QB code into new files; existing files get hooks. JS files stay under 800 lines.
- **Standard library only.** Module `aurago`. Never write backslash-u in Go source (use `\x5c` or rune values), and never in JS (use `String.fromCodePoint`).
- **Minimal tests** (P4b-1, §12): exactly the tests §12 lists for your tasks, plus what a reviewer needs to trust a tricky change. No stress, fuzz, property or exhaustive table suites. Conformance programs are the preferred behaviour proof. They have at most 80 lines (`qbc_`: 200); line 1 is a comment (QB: `'$DIALECT: QB`, then the description on line 2); `.out` ends with a newline; directives follow `conformance.go`. Write "minimal tests" in each task.
- **Fix what you break.** Every existing test your change breaks is fixed inside the task that breaks it. This includes the catalog count, the registry count, a WB4001 pin, a topic list, a handbook example and the pending set. Say which test breaks and why.
- **Handbook rule P4b-23.** A task that changes a hashed input runs `node scripts/wasbas-manual/build.mjs --html-only` and commits the changed `ui/wasbas-manual/` files. Only E3 and L3 run the full build.
- **Shared checkout.** Tasks touch only their listed files. Never run `git add`, `git commit`, `git stash`, `git reset` or `git checkout`. Never run `go build ./...` or a repo-wide `go test ./...`. Scope every command, and group `-run` patterns as `(?i)(a|b)`.
- **No external assets.** Nothing comes from the network or a font file. The F3 font is hand-made (P4b-27); its plan says so in the step that adds it.
- **English** identifiers, comments and messages.

### Size and chunks

- Deliver the part in chunks of at most about 70 KB per reply. End every reply except the last with a line `<!-- CONTINUES AFTER TASK X<n> -->` and stop. The coordinator answers "continue", and you write the next tasks without repeating the header.
- Never cut a task in half. A very large task may be split as X3a/X3b only if you renumber contiguously and state the batch of each task in the first chunk.
- Your last reply ends with `## Self-review`: Part 0 coverage for your part, a placeholder scan and type consistency. Keep it short.

## 17. Change requests accepted during planning

The part writers raised these change requests against sections 1–16. The coordinator decided each one. The full text, with evidence, is in the part file named in the Source column. Where a CR and an earlier section disagree, the CR wins.

### 17.1 Part A (front end)

| CR | Change | Decision |
|---|---|---|
| CR-A1 | `'$DIALECT: DEFAULT` is an alias of Modern (`DetectDialect` gives `(DialectModern, true)`). | accepted |
| CR-A2 | A1, not A5, removes the parser's WB4001 for `'$DIALECT: QB`. | accepted |
| CR-A3 | B2 owns the manifest side of P4b-3. | accepted (same as CR-B3) |
| CR-A4 | QB `DIM a, b AS T` does not copy `T` to `a`. `DimVar.Type` is nil and `a` takes its suffix or DEF type. | accepted |
| CR-A5 | Part A also modifies `parser/typeref.go`, `ast/ast.go`, `ast/expr.go` and `ast/print.go`. | accepted |
| CR-A6 | `IF cond GOTO label` without `THEN` parses as `IF cond THEN GOTO label` in QB files. | accepted |
| CR-A7 | WB4107 has two emitters: A3 (`EXIT DEF`, `END DEF`) and A4 (multi-line `DEF FN`). | accepted |
| CR-A8 | Part A edits the pending set. | rejected in favour of CR-B2 |
| CR-A9 | B2 keeps the three-line WB4001 branch of `declSuffix` (`sema/symbols.go:87-92`) byte for byte. A5 flips it to WB4004. | accepted |
| CR-A10 | The `'$DIALECT` syntax is strict: a missing `:` or an unknown value gives WB1010. A5 fixes the handbook spellings that break the rule. | accepted |
| CR-A11 | `'$INCLUDE` lexes as a metacommand in QB files, and the parser reports WB4103. Modern files keep WB1006. | accepted |
| CR-A12 | In QB files an unsuffixed decimal integer beyond 64 bits lexes as `FLOAT` instead of giving WB1004. | accepted |
| CR-A13 | `Name:` followed by a statement is a label only when `Name` is neither a builtin nor a QB statement word. The parser imports `builtins` and `qbwords`. | accepted |
| CR-A14 | In P4b, WB4001 also covers the words that become WB4102/WB4105 in P4c. | accepted |

Source: `docs/superpowers/plans/2026-12-09-wasbas-p4b-a-frontend.md`, section "Part 0 change requests", and the errata at the start of Task A3.

### 17.2 Part B (types, builtins, sema, catalog)

| CR | Change | Decision |
|---|---|---|
| CR-B1 | `String` and `Input` keep their entries and gain `QB` overload lists. `INPUT$(n)` and `STRING$(n, c)` parse as plain calls. | accepted |
| CR-B2 | B0 creates the pending set with all 15 P4b codes. B2 removes the A3/A4 codes and its own codes, B3 removes WB2135 and WB2405, and A5 removes WB4004 and deletes the set. Part A does not edit the set before A5. | accepted |
| CR-B3 | B2 owns `sema/sema.go`: `manifestOptions` accepts "qb", "modern" and "default", and `AddWithDialect` gets the manifest default. | accepted |
| CR-B4 | Part B also modifies `sema/args.go`, `sema/convert.go`, `sema/prelude.go`, `sema/sema_test.go`, `builtins/builtins_test.go` and `reference/reference_test.go`. | accepted |
| CR-B5 | QB lookup order: scopes (the bare-name key before the suffix/DEF key), imports and preludes, builtins, `qbwords.Name`, then an implicit variable. | accepted |
| CR-B6 | New fields `Call.Extra`, `Info.ArrayArgs` and `DataItem.Raw`. A BindPrelude call is recorded as `CallUser`, and an `Erl` read as `CallBuiltin` under its `*ast.Ident`. | accepted |
| CR-B7 | Fixed-string stores are padded by lowering, using the destination's declared type. Sema records no conversion to `FixedString`. | accepted |
| CR-B8 | `moduleBody` skips `DefTypeStmt` and `DeclareStmt` in every file, and `OptionStmt` in QB files. | accepted |
| CR-B9 | WB1033 comes only from the parser (A4): a value other than 0 or 1, or a second, different `OPTION BASE`. | accepted |
| CR-B10 | `qbwords.Name` gets the name plus `"$"` for `$` names. | accepted |
| CR-B11 | B0 changes only the corpus total, which now counts cases outside `qbc_`. E2 adds the `qb_`, `qbc_` and 350 minimums. | accepted |
| CR-B12 | The intrinsic target `"cint"` converts to the overload's `Result` (Integer or a small kind). QB `CLng` uses `"cint"` with Result Integer. | accepted |
| CR-B13 | SHARED, DIM and DEF FN scope rules (see the source). | accepted |
| CR-B14 | `\` and `Mod` on two integer kinds use `Promote(l, r)` in both dialects. | accepted |
| CR-B15 | RETURN in a procedure without GOSUB raises error 3 without building a stack. | accepted |
| CR-B16 | `Erl` is a SpecialKind entry: Phase 4, `QBOnly`, `BindSpecial "Erl"`, Result Integer. | accepted |
| CR-B17 | B1 also rewrites the Byte note in `en/12-types.md:29-31`. | accepted |

Source: `docs/superpowers/plans/2026-12-09-wasbas-p4b-b-sema.md`, section "Part 0 change requests".

### 17.3 Part C (back end)

| CR | Change | Decision |
|---|---|---|
| CR-C1 | C1 also edits `ir/verify_refs.go`, `codegen/refs.go`, `interp/exec.go` and `interp/refs.go`. `OpCheckNarrow` stays `Void` for every kind; for kinds 1–4 the checked operand is the narrowed value. | accepted |
| CR-C2 | Part C's file list: it also modifies `lower/ssa.go`, `lower/control.go`, `lower/calls.go` and `lower/closures.go`, and it creates `lower/qb_gosub.go`, `lower/qb_data.go`, `lower/qb_calls.go`, `lower/qb_arrays.go` and `rtlib/cp437.go`. It no longer modifies `rtlib/data.go`, `host/machine.go`, `console.js` or any sema file, so Part C changes no JS file. | accepted |
| CR-C3 | The GOSUB stack is null until the first push. The generated helper `$qb_gosub_push` allocates 16 slots, doubles the stack when it is full, and raises error 28 beyond 65536 entries. | accepted |
| CR-C4 | Raw DATA items are classified at compile time. A complete number in `Val` syntax is a numeric item; anything else is a string item. `rtlib/data.go` is unchanged. | accepted |
| CR-C5 | `LOCATE 0` is handled in `qb.bas`: `__QbLocate` maps 0 to -1, and the host keeps its rule. | accepted |
| CR-C6 | `prelude.Module` gains no new fields in P4b; B3 includes `qb` by name. | accepted |
| CR-C7 | Every change to `qb.bas` regenerates every `testdata/ir/qb_*` golden, because every QB program lowers all `qb.bas` procedures. C4 regenerates `qb_small` and `qb_gosub`. | accepted |
| CR-C8 | Number text in QB files. | decided: QB files get QBasic number text in P4b. That is no leading zero below 1 (`.5`), Single with up to 7 significant digits, Double with up to 16, and the `E+nn`/`D+nn` forms. C3 keeps the number-to-text step of a QB PRINT/WRITE item in one function, `qbNumText`. E1 ("PRINT USING and QB number text") replaces its body and regenerates the affected QB `.out` files. |

Source: `docs/superpowers/plans/2026-12-09-wasbas-p4b-c-backend.md`, section "Part 0 change requests".

### 17.4 Coordinator decisions on open points

- **The `qb` prelude inclusion is B3's** (`hasQBFile` in `sema/prelude.go`). C4 edits no sema file.
- **The formatter** (`format/layout.go` `spelling`) uses `builtins.LookupIn(src, false)` (B3).
- **B2 Step 13** does not edit `qb_parse.bas`. The dry run showed that it passes unchanged.

### 17.5 Part D (On Error and RuntimeError)

| CR | Change | Decision |
|---|---|---|
| CR-D1 | The normal path has no per-statement `onCur` store and no loop hooks. Each site has one lazy raise block, which writes the dense raise index and ERL and then jumps to the dispatcher. The innermost statement being lowered owns the raise site, so loop tests and loop increments belong to the loop statement. | accepted |
| CR-D2 | `if fs.onStmt(s) { return }` comes after the `BaseStmt` skip and before the `fs.mark` block, so RESUME re-marks the statement. | accepted |
| CR-D3 | D edits `control.go` twice: `fs.onFinish()` becomes the first line of `finishLabels`, and `forStmt` keeps the FOR limit, step and direction in SSA variables. The second edit is dry-run fix F-D2-1: a RESUME NEXT edge into a FOR body broke SSA dominance. | accepted |
| CR-D4 | D also modifies `lower/intrinsics.go`, `lower/lower.go` (`fillStmtTables` in `run`) and `resume/chaos_test.go`, where the program count goes from 4 to 5. | accepted |
| CR-D5 | `$rt_stmt_line` and `$rt_stmt_file` are generated functions, not rtlib registry functions. | accepted |
| CR-D6 | `ON ERROR RESUME NEXT` keeps Err until RESUME, `ON ERROR GOTO label` or the next error. `qb_onerror_skip` pins this. | accepted |
| CR-D7 | `exc_line_prelude` uses the prelude collections module as the imported file. `TestOnErrorUnderTry` pins a real user module. | accepted |

Source: `docs/superpowers/plans/2026-12-09-wasbas-p4b-d-onerror.md`, section "Part 0 change requests".

### 17.6 Part C task amendments

- **C2.** `qbAt` lives in `lower/small.go`, and `qbNumText` in `lower/qb_numtext.go`. C2 and C4 each run `npm run test:wasbas` once, which withdraws CR-C2's "no npm" sentence.
- **C3:**
  - Error 28 (GOSUB depth) is fatal and not catchable, as every constant raise of 7 or 28 is since P4a-12.
  - `rt_str_mid_set` takes MaxLen for an omitted length; a negative length raises 5.
  - SWAP of two TYPE values copies their contents.
  - `staticArray` applies only in QB files.
  - `qbPrologue` acts on `Implicit` array symbols only.
- **C4:**
  - `rt_qb_asc` returns the UTF-16 unit of a character that is not in code page 437.
  - `SLEEP n` with n > 0 always waits n seconds; a key does not end it early. E3 documents this in the "Differences from QBasic" appendix.
  - `INPUT$(n)` raises 5 for n outside 1..32767, and `CLS n` raises 5 for n outside -1..2.
  - `TestModulesCompile`'s `uses["qb"]` is the "`qb.bas` compiles alone" test.
- **Coordinator decision on prelude error locations.** An uncaught error raised inside `qb.bas` (`CLS 3`, `STRING$(n, 300)`, `INPUT$(0)`, `COLOR 99`) reports the `qb.bas` statement. That is the P4a rule for every prelude error, and P4b keeps it. Under ON ERROR, the error unwinds to the user's CALL statement as D2 specifies, so ERL and RESUME work on the user's line. E3 documents the uncaught case. Reporting it at the first user frame is a P4c candidate (noted for F/J planning).

### 17.7 Part E (PRINT USING, QB number text, corpus, docs)

| CR | Change | Decision |
|---|---|---|
| CR-E1 | `qb.bas` gains `__QbNum`, `__QbUsingErr` and the internal PRINT USING helpers. `__QbUsingErr` returns 0, 5 or 13, and lowering raises that code at the user's statement, so ERL, RESUME and `expect-error` see the PRINT USING line. | accepted |
| CR-E2 | The PRINT USING rules that §4.6 leaves open are fixed. Comma grouping: a comma only before the point, followed by `#`, `,` or `.`. A single `$` is literal. The field starts, `_` escape and leading zero are defined. The sign rules cover `$$` and a trailing `-`. Overflow prints `%`. Exponent fields: one position holds the sign unless the field has a leading `+` or a trailing sign; the exponent is always `E` with Carets − 2 digits. Inf/NaN print `%` + `Str`. More than 24 positions raises error 5. | accepted |
| CR-E3 | `__QbNum` takes the digits of `Str(Abs(x))` (shortest round-trip), rounds them half away from zero to 7 (Single) or 16 (Double) significant digits, and prints in plain form without a leading 0, or as `d.dddE±nn`/`D±nn` by the GW-BASIC rule (1E-7 → `.0000001`, 1E-8 → `1E-08`). Known deviation: a tie at the 8th digit of a Single's shortest Double text can differ from QBasic's binary rounding. E3 documents it. | accepted |
| CR-E4 | Proposed: QB `STR$` keeps the modern text in P4b. | decided otherwise: QB `STR$` gets QBasic text in P4b, through a QB builtin list entry bound to `__QbStr` in `qb.bas` (leading space for values that are not negative, `__QbNum` digits). It is E2's first step. E2 is retitled "QB STR$ and the qbc_ text corpus" and runs `--html-only`, because `builtins.All` changes. |

**E3 split.** The E writer split E3 into three docs-agent tasks, all in batch 7 and in this order:
- **E3a:** the topics `qb` and `on-error`, `ExpectedNames` + `qbwords.Statements()`, the IDE highlighting, `documentation/wasbas.md` and the agent manual.
- **E3b:** the handbook reference entries.
- **E3c:** the appendix entries, `"coverage": "complete"` and the one full handbook build of P4b.

The missing handbook names go from 46 to 21 to 0.

## 18. Dry run

Before execution, every part plan was applied to a scratch copy of main at 24f6ebc54. The copy was a detached worktree checked out with LF line endings. Each batch went through the plan's own steps:
- File and Edit blocks were applied by a script, exactly as the plans write them.
- The shell steps were run by hand: locale copies, `-update` goldens and `--html-only`.
- After each batch: `gofmt -l`, `go vet` and `go test ./internal/wasbas/... -count=1`, the ui guards `go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)'`, and from batch 4 on, `npm run test:wasbas`.

### 18.1 Results

| Batch | Tasks | Result |
|---|---|---|
| 1–3 | A1–A4, B0–B3 | green after Part B errata 1 (21 fixes, spliced into the B plan) |
| 4 ★ | A5, C1–C4 | green after F-A5-1 and F-C4-1; npm 335 cases |
| 5 ★ | D1, D2 | green after F-D2-1; npm 346 cases |
| 6 | E1, E2 | green on the first try; npm 370 cases, 2269 runs, 19 demos |
| 7 | E3a, E3b, E3c | green after F-E3c-1. E3a: topics run, editor unit 24 checks, agent manual tests. E3b: 32 new examples, 21 names missing. E3c: coverage complete, 1354 examples, PDF 1008 pages, `--check` up to date, all manual tests. Close: every wasbas package, the ui guards and npm (370 cases, 2269 runs, 19 demos) |

### 18.2 Fixes the dry run made in the plans

- **Part B errata 1** (21 fixes):
  - B3 owns the `qb` prelude inclusion;
  - `format/layout.go` uses `LookupIn(src, false)`;
  - the B1 Step 17 `-run` pattern becomes `(?i)(TestExpect)/(small_types)`;
  - comment fixes.
- **B2 Step 13.** `qb_parse.bas` passes unchanged, so B2 does not edit it and its commit no longer lists it.
- **F-A5-1.** A5 Step 8's `declSuffix` Old/New text now includes the `qbAt` guard that B2 adds before A5 runs.
- **F-C4-1.** `qb_rnd_randomize.out` line 4 is `-1 |`: a negative number has no sign space.
- **F-D2-1.**
  - Problem: a RESUME NEXT edge into a FOR body bypassed the loop preheader, and the IR verifier reported that a value did not dominate its use (`qb_onerror_resume_next`, `chaos_onerror`, `TestOnErrorUnderTry`).
  - Fix: `forStmt` keeps the limit, step and direction in `tempVar` SSA variables (CR-D3). No golden changes.
- **F-D1-1, F-E3a-1, F-E3b-1.** Three commit lines named their `ui/wasbas-manual` files with a placeholder. They now use `$(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)`, as B0 does.
- **F-B2-2.**
  - Problem: removing `qb_parse.bas` from the B2 commit had left a `$(git status --porcelain -- | cut -c4-)` with no path. In the shared checkout, that would have committed every dirty file, other sessions' work included.
  - Fix: the expression is removed.
- **F-E3a-2.** E3a's edit headers were normalized to ``Edit: `path` ``, the form the applier reads.
- **F-E3b-2.** The expected example count of E3b Step 11 is 32 higher, as measured, not 38.
- **F-E3c-1.**
  - Problem: the full build made a 1008-page PDF. `scripts/wasbas-manual/pdf.mjs` refuses a PDF above 1000 pages (`MAX_PAGES`), so the build failed and `TestFresh` stayed red.
  - Fix: E3c Step 7 raises `MAX_PAGES` to 1500 before the full build. It is a sanity bound, not a layout rule, and P4c adds more pages.
- **Part E contract.** The header, the Files list and the contract now match the tasks as written:
  - the E3 split;
  - `topics_lang.go` appends `qbTopics`;
  - the ref files i, m, o, p and `22-errors.md`;
  - CR-E4 marked as decided otherwise.

### 18.3 Commit checks

- For each checkpoint range, the files the dry run changed equal the union of the tasks' commit lists. The one exception is `sema/coverage_test.go`, which B0 extends and A5 restores.
- Within each task, every File and Edit target is in that task's own commit.
- Tasks of different parts in one batch share no commit path, and at most one part per batch uses the porcelain expansion.
- **Replay.** Every task of every part was applied again from the final plan files onto the checkpoint before its batch. The files the plans write are byte-identical to the tested state: 189 files for batches 1–4, 43 for batch 5, 60 for batch 6 and 27 for batch 7.

### 18.4 Traps for the executor

- `git reset --hard` in a worktree with `core.autocrlf=false` alone checks files out with CRLF, which breaks the ui CSS guard. Use `git -c core.autocrlf=false -c core.eol=lf`. The main checkout is not affected, because nobody resets it.
- A task that changes `qb.bas` regenerates every `testdata/ir/qb_*` golden (CR-C7).
- The handbook PDF of E3c is about 34 MB with 1008 pages, and the commit takes it through the porcelain expansion.

## 19. Execution (2026-12-10)

- The 20 tasks ran on local main as commits 7d5bde30f..e4b182299, applied from the final plans by the dry-run applier, with each task's generator steps and its own commit line. Every impact check ran before the first edit. 13 checks came back HIGH or CRITICAL, all inside WasBas: ParseFile, inspectStmt, inspectP4a, parseStmt, IsNumeric, resolveType, coerce, irType, lowerProc, fnState, declareExc, and createParser in wasbas-lang.js.
- Compared with the dry checkpoints, batches 1-4 matched in 225 of 225 files and batch 5 in 62 of 62. E matched in 116 of 118. The two exceptions are the PDF bytes and `pdf.sha256` in `build.json`, while the inputHash and the 1008 pages are the same.
- The final checks on main were green: gofmt, `--check`, the four manual tests, every wasbas package, the ui guards, the agent manual, and npm at 370 cases, 2269 runs and 19 demos.
- One review covered batch 4 and one covered batch 5. Neither found anything Critical. 15310f835 fixed the Important findings:
  - F1: a modern FOR with a small-int counter did not end at the type maximum.
  - F2: an implicit array of rank 7 or more caused an internal compiler error. It now raises error 7.
  - F3: a RESUME on a LOOP UNTIL/WHILE test or on a FOR increment retries only that test. RESUME NEXT there leaves the loop.
  - F4: a constant ERROR 7 or 28 is fatal under ON ERROR.
  - A PRINT USING crash at C3 was already gone after E1.
  After the fixes npm ran 373 cases, 2287 runs and 19 demos.
- Still open, candidates for P4c:
  - `1 / 0` in a QB file gives Inf, where QBasic raises error 11.
  - READ of a non-number gives 13, where QBasic may give 2.
  - An error raised by a tail test reports the line of the DO or FOR statement in RuntimeError.Line, though ERL is correct.
  - The rank-7 error 7 reports line 0, because it is raised in the prologue.
  - The minor review notes, kept in C:/disposable/wasbas/p4b/review/.

## 20. P4c planning (wave 3)

### 20.1 Base

P4b landed on main and is pushed (origin 86394f1e1, §19). The P4c part writers read the real code. Where §1–§16 describe P4b code, the code on main wins: name the difference in a change request.

State at the start of P4c:
- **Conformance.** 373 programs: 357 outside `qbc_`, 16 `qbc_`, 47 `qb_`. The P4c exit (§2) therefore needs at least 43 new programs outside `qbc_` and at least 14 new `qbc_` programs. `conformance/coverage_test.go` pins the P4b minimums (350 / 15); L1 raises them to 400 / 30.
- **Host registry.** 79 rows (0..78); `host_test.go` pins 79.
- **Handbook.** `manual.json` says `"coverage": "complete"`. F0 switches it to `"partial"`, and L3 sets it back to complete with the full build (P4b-23). `scripts/wasbas-manual/pdf.mjs` allows up to 1500 pages.
- **Review fixes.** 15310f835 changed `lower/control.go` (`forStmt` and `doStmt` use `onTail`), `lower/onerror.go` (`onTail`, `erlAt`), `lower/exceptions.go` (`raiseTo`: constant 7 and 28 are fatal), `lower/qb_arrays.go` and `lower/qb_stmts.go` (`errorStmt` folds a constant). Anchor on the code as it is now.

### 20.2 Plan files and waves

| Part | Plan file (`docs/superpowers/plans/`) | Wave | Reads first |
|---|---|---|---|
| F | `2026-12-10-wasbas-p4c-f-screen.md` | 3a | the real code |
| J | `2026-12-10-wasbas-p4c-j-files.md` | 3b | F |
| H | `2026-12-10-wasbas-p4c-h-sound.md` | 3b | F |
| G | `2026-12-10-wasbas-p4c-g-runner.md` | 3b | F |
| K | `2026-12-10-wasbas-p4c-k-save.md` | 3c | F, J |
| L | `2026-12-10-wasbas-p4c-l-corpus-docs.md` | 3c | F, G, H, J, K (as far as written) |

**Shared files.** Several files are edited by more than one part in different batches:
- `host/registry.go`, `host/host_test.go`, `host/js_sync_test.go`, `interp/media.go`, `scripts/wasbas/node-host.mjs` and `scripts/wasbas/test-runtime-unit.mjs`: F1 (batch 8), then J1 (batch 9);
- `parser/qb_stmt.go`: F2 (batch 9), then J2 (batch 10) and H1 (batch 11);
- `prelude/prelude.go`: F3 (batch 10), then H1 (batch 11);
- `builtins/qb.go`: F2, then J2;
- `ui/js/wasbas/runtime/runner.js`: K2 (batch 11), then G1 (batch 12).

A later writer bases its Old texts on the earlier part's New text and anchors only on lines that part leaves unchanged.

### 20.3 Format lessons from the P4b dry run (binding)

- Edit headers are exactly `Edit: \`path\`` and new files exactly `File: \`path\``, each on its own line. `Edit \`path\`:` is not parsed.
- **Commit lines.**
  - A commit line names every path explicitly. A generated set may be added only with a path-scoped expansion that includes new files: `$(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)`.
  - A commit line never contains a path-less expansion and never a placeholder such as `<each path …>`.
- **Generator steps** (`-update`, `-update-pix`, `--html-only`, `npm run build:wasbas-manual`, and copy loops over `ui/lang/wasbas/*.json`) each stand in their own `bash` block. The step title starts with "Generate".
- **One impact command per symbol.** A loop over symbols is allowed.
- A change to `qb.bas` regenerates every `testdata/ir/qb_*` golden (CR-C7). The same applies to any prelude module that QB programs include unconditionally.

### 20.4 Open items from P4b review (decided)

The following are not P4c work. L3 lists them in the handbook's differences appendix (`appendix/e-differences.md`):
- `1 / 0` in a QB file gives an infinity, where QBasic raises error 11;
- READ of a non-number gives error 13, where QBasic may give 2;
- for an error in a loop's tail test, `RuntimeError.Line` names the DO or FOR line (ERL is exact);
- the rank-7 implicit array raises error 7 at line 0.

### 20.5 Execution model

P4c will be executed like P4b. A script applies each task's File/Edit blocks in order, runs the task's Generate steps, then runs the task's own commit line. Afterwards a combined review runs for each ★ batch, plus the security review of J1, K1 and K2. So every code change must be in a File/Edit block, every generated file must come from a Generate step, and each commit line must list exactly the task's files.

## 21. P4c planning results (2026-12-10)

### 21.1 Plans

| Part | Plan file (`docs/superpowers/plans/`) | Tasks | Batches |
|---|---|---|---|
| F | `2026-12-10-wasbas-p4c-f-screen.md` | F0, F1, F2, F3a, F3b, F4 | 8, 9, 10, 11 |
| G | `2026-12-10-wasbas-p4c-g-runner.md` | G1 | 12 |
| H | `2026-12-10-wasbas-p4c-h-sound.md` | H1 | 11 |
| J | `2026-12-10-wasbas-p4c-j-files.md` | J0, J1, J2 | 8, 9, 10 |
| K | `2026-12-10-wasbas-p4c-k-save.md` | K1, K2 | 8, 11 |
| L | `2026-12-10-wasbas-p4c-l-corpus-docs.md` | L1, L2a, L2b, L3 | 12, 13 |

Execution order, as in the §14 batch table: J0, F0, F1, K1 | F2, J1 | J2, F3a, F3b | H1, K2, F4 | G1, L1, L2a | L2b, L3. The ★ reviews cover batches 9, 10 and 13. The security review covers J1, K1 and K2.

### 21.2 Change requests accepted

Each part file holds its change requests in full. All were accepted. The ones that change this overview:

- **CR-F18 (user requirement): frame sync.**
  - `WAIT &H3DA, 8` lowers to `__QbWait`, which flushes the QB screen and calls `wb_gfx.flip`. It counts toward the frame limit like `Flip`.
  - The runner presents the 2D canvas at a flip only when it is open. It flushes at yields only until the first flip (CR-G4).
- **CR-F7, CR-F17.** The `qbscreen` prelude stub and `prelude.go` land in F2. The Go flush lives in `interp/qbflush.go`.
- **CR-F21.** Adds `.pix` sidecars, `-update-pix` and `wasbas-dev qbshot [--scale N] [--frames N] [--steps N]`.
- **CR-H1.** H1 writes its own `parser/qb_sound.go` and does not edit `parser/qb_stmt.go`.
- **CR-J1.** Adds task J0 (`host/storage.go`, the program store type), first in batch 8, because K1 needs it.
- **CR-J2.** `wb_io.delete_data` is a statement row.
- **CR-J12.** The six storage builtins get the category `storage`.
- **CR-K2.** A save-route PUT is a desktop write, with the read-only gate.
- **CR-L1 (user request: "ausreichend demos, möglichst beeindruckend durch die Leistung von Wasm").**
  - Eight demos replace the single `qb-starlight` (§2 P4c exit 4 and §11 amended).
  - Each recomputes all 64,000 pixels every frame and shows its speed in a HUD.
- **CR-L3.** `TestDemos` gets `maxDemoSteps = 120_000_000`. Each QB demo runs one frame with `max_steps` = ceil(1.5 × logged L1 steps / 1e6) × 1e6.
- **CR-L6.** Sets batches 12 and 13 as in the §14 table.
- **CR-L7.** L3 documents the rules that Parts F, G, H and J left to the docs.

### 21.3 Dry run

Every task was applied to a detached worktree of main at 4656c739e with LF line endings. The File and Edit blocks went through the dry-run applier, and the generator steps were run as the plans write them. Each task's own tests ran after it, and each batch ended with:
- every wasbas package;
- the server and ui guards;
- `npm run test:wasbas`.

| Batch | Tasks | Result |
|---|---|---|
| 8 | J0, F0, F1, K1 | green on the first try; npm 373 cases, 2287 runs, 19 demos |
| 9 ★ | F2, J1 | green on the first try |
| 10 ★ | J2, F3a, F3b | green on the first try; npm 391 cases |
| 11 | H1, K2, F4 | green on the first try; 12 `.pix` files; Go-vs-wasm pixel parity; npm 405 cases |
| 12 | G1, L1, L2a | green after F-L1-1, F-L2a-1, F-L2a-2 and F-F4-1 |
| 13 ★ | L2b, L3 | green after F-L2b-1 and F-L2b-2. L3: coverage complete, 1385 examples, PDF 1034 pages, `--check` up to date, the four manual tests |

Final state: npm 431 cases, 2659 runs, 27 demos; Go `TestDemos` 27 demos in about 3 s.

The save-route test `TestWasBasSaveRefusesLinkedFolders` skips on Windows. It ran with `TestWasBasSaveRoute` on Linux (WSL, cross-compiled test binary), and both passed.

### 21.4 Fixes the dry run made in the plans

- **F-L1-1.**
  - Problem: `qbc_bar_chart` failed with WB1010. `LOCATE (440 - v) \ 16 + 1, 1` starts its first argument with `(`, and the parser takes `LOCATE (` as an assignment target (§21.7).
  - Fix: the program assigns `row` first.
- **F-F4-1.** `qbshot` gets `--steps N`. The interpreter's default of 50M steps stopped demo shots early.
- **F-L2a-1, F-L2b-1.** The planned `max_steps` were 2–3× too low, and every demo stopped at `step_limit`. The plans now carry the measured values (§21.6).
- **F-L2a-2 (Inferno look).**
  - The wind term sheared the flames sideways. It is now `s((y * 37 + tick * 3) AND 255) \ 86`.
  - The fuel row was re-randomized every frame, which gave horizontal streaks. Fuel blocks now flip in about one frame of 16.
- **F-L2b-2 (Rain Pond contrast).** The water was too faint. The plan now uses:
  - slope shade `\ 8`;
  - rain dent −1000;
  - swimmer wake 600.

  These were picked from four rendered variants.

### 21.5 Commit checks

- **Replay.** After the fixes, all 17 tasks were applied again from the final plan files, from 4656c739e and in execution order. Each ran its generator steps and its own commit line.
  - Every commit held exactly the files its task changed. Nothing was left uncommitted and no ignored file was left out.
  - The replayed tree equals the tested dry tree.
- **Commit lists.** Every File and Edit target of a task is in that task's own commit line (288 targets).
- **Batches.** Tasks in one batch share no commit path.

### 21.6 Demo speed

Node, Release build, mean of 120 frames (L2a Step 11 tool):

| Demo | Title | Logged L1 steps (1 frame) | `max_steps` | ms per frame |
|---|---|---|---|---|
| `qb-starlight` | Starlight | 2,720,390 | 5M | 1.50 |
| `qb-plasma` | Neon Plasma | 21,556,367 | 33M | 2.30 |
| `qb-inferno` | Inferno | 32,301,580 | 49M | 2.51 |
| `qb-tunnel` | Tunnel Run | 20,313,437 | 31M | 1.82 |
| `qb-metaballs` | Metaballs | 24,840,802 | 38M | 2.47 |
| `qb-ripples` | Rain Pond | 40,461,216 | 61M | 2.62 |
| `qb-julia` | Julia Morph | 48,900,473 | 74M | 3.31 |
| `qb-vector` | Vector Cubes | 1,303,290 | 2M | 1.05 |

All are far below the 20 ms of 50 fps. The same plasma loop takes about 94 ms per frame in the Go interpreter (L0), so the Wasm build is about 38× faster.
The browser check (≥ 50 fps in the HUD) could not run during planning, because the browser pane was hidden and throttled its frames. It is part of the user's acceptance (§21.8).

### 21.7 Traps for the executor

- **Ignored logs.** `*.log` is in `.gitignore`. The eight new `examples/qb-*/expect.log` goldens do not show in `git status`. The commit line names them, and `commit-paths.sh` adds them through `hash-object`. Do not use `git add`.
- **Out-of-repo file.** L2a's last File block, `C:/disposable/wasbas/p4c/frame-time.mjs`, is outside the repo. The applier writes every repo file first and then stops at that block. Write the helper by hand, or reuse the copy from the dry run.
- **qbshot.** A demo shot needs `--steps 10000000000`. The interpreter's 10 s time limit allows about 90 full-screen frames.
- **Line endings.** The CRLF trap of §18.4 still applies to resets in a worktree.
- **PDF.** The handbook PDF has 1034 pages (`MAX_PAGES` 1500). The commit takes it through the porcelain expansion.

### 21.8 Follow-ups (not P4c)

- **Parser.**
  - Problem: a bare statement whose first argument starts with `(` fails with WB1010 "Expected '='". Examples are `LOCATE (y) + 1, x` and `COLOR (c) + 1`. `parseSimple` (`parser/stmt.go`) treats `name(` as an assignment or call target.
  - Status: the differences appendix lists it.
- **Acceptance by the user after deployment:**
  - the eight demos in the browser at ≥ 50 fps;
  - the IDE and handbook checks of L3;
  - the save checks of Part K (counter, reopen, QB append).

## 22. P4c execution (2026-12-10)

- **Execution.** The 17 tasks ran on local main as commits ff6cba76a..b4b5c8771.
  - A script applied each task from the final plans with the dry-run applier, ran its generator steps and its own commit block, and ran detect-changes first.
  - Impact ran for every task before the first edit: 106 calls.
  - 13 came back HIGH or CRITICAL. All are WasBas symbols or ambiguous name matches across the repo: runModule, ParseFile, ProgramContext, LowerContext, NewMachine, checkRunnerMessage, and print, Load, runCase, requestFrame, renderNow and shoot.
  - detect-changes was PARTIAL throughout. The causes are foreign dirty files of other sessions (`.cursor` hooks, the theme-fx bundle) and an index 199 commits old.
- **Comparison with the dry replay** (file blobs):

  | Batch | Files that match |
  |---|---|
  | 8 | 41 of 41 |
  | 9 | 46 of 46 |
  | 10 | 62 of 62 |
  | 11 | 77 of 77 |
  | 12 | 88 of 88 |
  | 13 | 75 of 77 |

  The two exceptions in batch 13 are the PDF bytes and `pdf.sha256` in `build.json`. Both trees have 1034 pages and the same inputHash.
- **Final checks on main.** All green:
  - gofmt;
  - `--check`, and the four manual tests;
  - every wasbas package and `cmd/wasbas-dev`;
  - the server, ui guards and agent manual;
  - npm: runtime unit 48, runner unit 30, editor unit 25, and 431 cases, 2659 runs and 27 demos.
- **Reviews.** Batches 9, 10 and 13 each had a combined review (test-agent). J0, J1, K1 and K2 had a security review (security-agent).
  - Nothing was Critical.
  - The security review found nothing Critical or High, which meets §2 P4c exit 6.
  - Go and Node agreed on every probe. All eight demos ran 60–90 frames and long virtual runs without an error.
- **Fixes:**
  - **d61c231e3 (batch 9, Important).** An explicit or computed colour -1 in PSET, PRESET, LINE, CIRCLE or PAINT counted as "omitted" and drew in the default colour, instead of raising error 5 (§F.2).
    - Omitted colours are now flag bits: PSET 4, LINE 8, CIRCLE 16, PAINT 2 and 4.
    - A new `__QbInkArg` checks the colour.
    - The PSET hot path is unchanged.
    - New case `qb_gfx_colour_errors`. It prints 0 everywhere on the old build and 5 where expected on the new build.
  - **f58e7ddf5 (security, Medium).** `run()` in `wasbas-run.js` read the project root after the build. If the user opened another project during a build, the run used that project's store and assets. The root is now captured before the build. A runner unit check fails without the fix.
  - **efcfdbedd (batch 13, Minor).** The `#` of file numbers was marked invalid in QB files. It is now punctuation in QB files only. The editor unit test checks it, and checks that `WAIT` and `KILL` are not keywords in a default file.

  After the fixes: npm 432 cases, 2665 runs and 27 demos; runner unit 31; every other check above is unchanged and green.
- **Not fixed (follow-up candidates):**
  - **Sentinels.**
    - `LOCATE 0, n` and `CLS -1` in graphics modes are accepted (the console-consistent sentinels of CR-C5).
    - Graphics statements bound their loops by the arguments and not by the screen. A `CIRCLE` with radius 2,000,000 uses up the step budget.
  - **Storage keys and names.**
    - A data key with a lone surrogate collides with U+FFFD on save.
    - A reserved name with an extension, such as `nul.txt`, passes the save-root check. There is no escape and no device write.
  - **Store mirroring.**
    - An unsaved kept copy is dropped when another project runs.
    - The store is mirrored only at yields and at exit.
  - **File statements.**
    - LINE INPUT # also drops a CR at the end of the file with no LF after it. QBasic treats a lone CR as a line end.
    - `PRINT #n` and `WRITE #n` without a comma give WB1010.
    - INPUT # of text into a numeric variable gives 0.
  - **Other.**
    - `Close#1` is highlighted as a name.
    - Rain Pond may show a one-frame glitch after a +/- toggle.
    - The parser gap of §21.8.
- **Not pushed** (§19 rule: push only on the user's yes). Not deployed.
