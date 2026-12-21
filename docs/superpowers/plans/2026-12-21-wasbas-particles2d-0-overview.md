# WasBas 2D particle system: Part 0, overview and cross-part contracts

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to carry out the part plans task by task. Steps use checkbox (`- [ ]`) syntax for tracking. This file does not run anything itself. It is the binding contract for the five part plans.

**Goal:** Add a deterministic 2D particle engine to WasBas. It has emitters, zones, collision, sub-emitters and presets, and it is written in BASIC as the prelude module `particles`. A single host import, `wb_gfx.draw_particle`, draws it on WebGL2 and on Canvas2D. Errors report the user's line. The work also delivers a handbook chapter and one showcase gallery demo, "Volcano Night".

**Architecture:**
- The simulation is ordinary IR compiled from `internal/wasbas/prelude/particles.bas`, so L1, L2 and exports execute the same instructions.
- The engine uses exact maths only: its own minstd RNG, polynomial sine, cosine and atan2, and `Sqr`. `ParticleCount` and the command-log goldens are therefore bit-identical in Go and in V8.
- The engine reaches the host through one new prelude intrinsic, `__PartDraw`, which lowers to the ErrCode row `wb_gfx.draw_particle`. That row tints an image or a built-in dot or streak and sets the blend for that one draw.
- A generalized `CallerLines` prelude flag makes every error raised inside the module report the statement of the user's call. The flag replaces the threads-only `$par_ustmt`.

**Tech Stack:**
- Go: sema, lower, host, interp and conformance in `internal/wasbas`.
- BASIC: the prelude.
- Classic-script JS: `ui/js/wasbas/runtime/gfx2d.js` and `gfx-webgl.js`.
- Node checks: `scripts/wasbas/*.mjs` and `npm run test:wasbas`.
- rod browser tests in `internal/server`.
- The handbook builder `npm run build:wasbas-manual`.

**Spec (authoritative):** `docs/superpowers/specs/2026-12-21-wasbas-particles2d-design.md` (commit 123de26a6). Section 1 below lists where this file amends it. Each amendment rests on code evidence.

---

## 1. Decisions and spec amendments

- **D1. One engine file.** The whole engine is `internal/wasbas/prelude/particles.bas`, with fixed sections (§8.1). It is not split, for three reasons:
  - Prelude modules see only each other's `Public` names. Inclusion is a name scan with a fixpoint (`sema/prelude.go:44-91`, `mentions` at `:140-153`). A split would turn the private classes and helpers into `Public __` names, and the two files would have to name each other to be included together.
  - Inclusion is all or nothing anyway.
  - Prelude files of this size already exist: `threads.bas` has 974 lines, `qbscreen.bas` 942, `ai.bas` 818 and `sprites.bas` 707.
  - Target: at most 1,300 lines. The 300-line limit (`examples_test.go:105`) applies to demos only.
- **D2. P2-1 declares everything.** P2-1 creates the file with every class, every field, every helper signature, all 28 public procedures and all hook procedures. P3-owned procedures start as the exact stubs of §8.7. P3 replaces stub bodies and appends its own private helpers in its sections. It never changes the classes. Reason: `TestModulesCompile` (`prelude_test.go:135-161`) requires a `Public` declaration for every name in `Names` from the moment the module is registered.
- **D3. The error helper takes a parameter.** A constant `__Raise(7)` would be fatal and uncatchable in a catchable program: `raiseTo` turns a constant 7 or 28 into a bare `OpRaise` (`lower/exceptions.go:217-226`), and `raiseSite` keeps it fatal (`lower/unwind.go:101-109`). Spec §6 wants error 7 caught by `Try`. The engine therefore raises only through `Private Sub __PtFail(n As Integer)`, whose body is `__Raise(n)`. The number is a parameter, so lowering emits the catchable `$wb_rterr` path.
- **D4. `__parwait` migrates too.** The threads intrinsic `__parwait` also reads the ustmt global (`lower/threads.go:394-396`). Spec §3.4 names only `__ParRaise`. P1-1 moves both reads to `$pre_ustmt`.
- **D5. Threads behaviour change (accepted).** With `CallerLines` on `threads`, every error raised inside threads prelude code now reports the user's calling statement. Before, only `__ParRaise -1` did. Examples are `__Raise(5)`, subscript and overflow errors, and the `Stmt` arguments of builtins and hosts. No conformance `.out` or IR golden pins a threads-prelude line. The checked cases are `thread_basic.out`, which shows line 29 from an explicit stmt and line 59 from `-1`, `parallel_for.bas:39` and `thread_deadlock.bas` (`expect-error: 81 @ 8`). P4 documents the change.
- **D6. P1 is cut differently from the spec §9 bullets.** Two tests force atomic commits:
  - `TestJSSyncImports` (`host/js_sync_test.go:81-130`) needs the `def` line in the same commit as the registry row.
  - `test-runtime-unit.mjs:944,950` needs both devices to gain `particle` in the same commit as the 23 → 24 pin.
  - Section 13 lists the eight P1 tasks.
- **D7. The device method takes an explicit world width and height.** `gfx2d.js` computes them once for both devices: image frames keep their aspect, the dot is square and the streak is `max(1, size/8)` high. See §7.2.
- **D8. Alpha reaches the device final.** `gfx2d.js` clamps alpha to 0–1 (NaN counts as 0) and multiplies it by the program's `SetAlpha`. Devices never multiply again.
- **D9. The demo ships from P5-1.** P5-1 adds the folder, `meta.json`, the goldens, the `galleryIDs` entry, `wantDemos`, the AGENTS.md count and a regenerated `gallery.zip`. Later P5 tasks regenerate goldens and the zip, so HEAD stays green. The reason is that `TestEmbeddedGalleryMatchesSources` (`examples_test.go:39-66`) fails whenever any `*/*.bas` on disk differs from the zip, and `TestDemoMeta` fails for a folder that is not in `galleryIDs`. Spec P5-4 becomes the task for the final headless script and the budget.
- **D10. The F1 topic changes a pin.** `TestTopics` (`reference/reference_test.go:186-188`) lists every topic id in order. P4-3 inserts `"particles"` after `"devices"`. Spec §6 missed this pin.
- **D11. The browser check reuses the shared screenshot counter.** P2-7 adds `Cyan, Yellow int` to `wbgfxShot` and two cases to `wbgfxShoot` (`internal/server/wasbas_graphics_browser_test.go:95-136`). It does not write a second screenshot helper.
- **D12. Some lines are shared with the speech session and cannot be split.** These edits sit on lines the speech session also edits:
  - `host/registry.go:314`, the `append` chain;
  - `host/host_test.go:12-14`;
  - `examples/examples_test.go:70`, `galleryIDs` (the live tree already holds an uncommitted `"puppets"` there);
  - `examples/examples_test.go:75`, `wantDemos` (the live tree holds 58);
  - `conformance/conformance.go:20`.

  `commit-hunks.mjs` cannot separate edits on one line. The tasks that touch them (P1-3, P2-7, P5-1) start only when `git status --short` shows no foreign change in those files (§12).
- **D13. The demo and the engine use no host maths and no global RNG.** Every wb_gfx call is counted, and the last 64 are logged with unrounded f64 arguments (`host/cmdlog.go:58-60`, `core.js:303-305`). So `particles.bas` and the demo's `.bas` files never call `Sin`, `Cos`, `Tan`, `Atn`, `Exp`, `Log`, `Rnd`, `Randomize` or `Timer`. They never use `^` with a non-integer exponent, because `rtlib/numbers.go:25-46` calls host `math_pow` then. Section 12 gives the check commands.
- **D14. The collision hook skips particles born in the current update.** Those particles have only moved by their sub-frame pre-advance. They collide from the next update on (§8.7).
- **D15. Live-state values.** Plans write today's values and a check step. If the check shows another live value, the executor replaces exactly the listed literals (§12.4). Today's values:
  - registry: 362 rows, so `IdxDrawParticle = 362` and the new row count is 363;
  - `wantDemos`: expected to be 58 when P5 starts, after the speech commit, so the volcano order is 59;
  - AGENTS.md gallery count: 58, becoming 59;
  - handbook chapter number: 54.
- **D16. P4-5 runs last.** P4-5 does the handbook build including the PDF and commits `ui/wasbas-manual/**`. It runs after P5-6, because P5 may still fix the engine and that changes handbook screenshots.
- **D17. `stmtVal` reads the global at each use.** It emits a `global.get` at the place of use and caches nothing. `codegen/select.go:124-132` (`fc.get(stmt)`) and `interp/compile.go:384-421` already treat the stmt operand as an ordinary value. `opt/gvn.go:75,206` ignores it when deduplicating checks, and `opt/inline.go:269` copies it.

## 2. Parts, plan files and file map

### 2.1 Part plans

| Part | Plan file | Content (spec §9) | Runs after |
|---|---|---|---|
| P1 | `docs/superpowers/plans/2026-12-21-wasbas-particles2d-1-foundation.md` | CallerLines, row, intrinsic, Go model, both devices | — |
| P2 | `…-2-engine.md` | module skeleton, handles, RNG and maths, spawn, update, draw, `particle_basics`, browser check, measurement | P1 |
| P3 | `…-3-package.md` | zones, collision, sub-emitter queue, presets, `particle_world`, `particle_presets` | P2 |
| P4 | `…-4-handbook.md` | chapter, reference entries, F1 topic, `wasbas.md`, AGENTS.md, builds | P3 (P4-5 after P5) |
| P5 | `…-5-demo.md` | Volcano Night, goldens, gallery, screenshot review | P3 |

### 2.2 File map

Paths are repository-relative unless they start with `C:/`.

| File | New or changed | Owner tasks | Responsibility |
|---|---|---|---|
| `internal/wasbas/prelude/prelude.go` | changed | P1-1, P2-1 | P1-1 adds `Module.CallerLines` and flags threads. P2-1 embeds and lists `particles` |
| `internal/wasbas/sema/modules.go` | changed | P1-1 | `Module.CallerLines` |
| `internal/wasbas/sema/prelude.go` | changed | P1-1, P1-4 | P1-1 copies the flag at `:84`. P1-4 adds the `__partdraw` table entry and argument case |
| `internal/wasbas/lower/callerlines.go` | new | P1-1 | `callerLines`, `declareCallerLines`, `inCallerLines`, `noteCallerLine` |
| `internal/wasbas/lower/lower.go` | changed | P1-1 | `lowerer.cl` field; `declareCallerLines()` call before `declareThreads()` |
| `internal/wasbas/lower/threads.go` | changed | P1-1 | removes `thrState.ustmt` and `.mod` and `noteThreadCall`; `__parwait` and `parRaise` read `$pre_ustmt` |
| `internal/wasbas/lower/members.go` | changed | P1-1 | `callFunc` calls `noteCallerLine` |
| `internal/wasbas/lower/ssa.go` | changed | P1-2 | `stmtVal` returns `$pre_ustmt` inside CallerLines modules |
| `internal/wasbas/host/registry_particles.go` | new | P1-3 | `IdxDrawParticle`, `particleImports` |
| `internal/wasbas/host/registry.go` | changed | P1-3 | appends `particleImports` to `Registry` |
| `internal/wasbas/host/host_test.go` | changed | P1-3 | row-count pin plus `IdxDrawParticle` pin |
| `ui/js/wasbas/runtime/gfx2d.js` | changed | P1-6, P1-3, P1-7, P1-8 | P1-6 adds `R.particleMask`. P1-3 adds the headless `def`. P1-7 adds Canvas2D internals. P1-8 adds the `particle` method and the device call in the `def` |
| `scripts/wasbas/test-media-unit.mjs` | changed | P1-3 | the headless Node check |
| `internal/wasbas/lower/particle_intrinsics.go` | new | P1-4 | `partIntrinsic` |
| `internal/wasbas/lower/intrinsics.go` | changed | P1-4 | `case "__partdraw"` in `preludeIntrinsic` |
| `internal/wasbas/host/media.go` | changed | P1-5 | `Media.DrawParticle` |
| `internal/wasbas/interp/media.go` | changed | P1-5 | the `IdxDrawParticle` branch at the top of `mediaCall` |
| `ui/js/wasbas/runtime/gfx-webgl.js` | changed | P1-6, P1-8 | P1-6 adds the dot and streak textures and the `begin` blend override. P1-8 adds the `particle` method |
| `scripts/wasbas/test-runtime-unit.mjs` | changed | P1-8 | the 23 → 24 pin at `:944` and `:950`, edited in place with no new lines |
| `internal/wasbas/prelude/particles.bas` | new | P2-1…P2-6, P3-1…P3-4 | the engine |
| `internal/wasbas/prelude/prelude_test.go` | changed | P2-1 | `uses["particles"]` |
| `internal/wasbas/conformance/conformance.go` | changed | P2-7 | prefix `"particle_"` |
| `internal/wasbas/testdata/conformance/particle_basics.bas` and `.out` | new | P2-7 | the core case |
| `internal/server/wasbas_gfx_devices_browser_test.go` | changed | P2-7 | particles plus a Rect in the program, and the cyan and yellow thresholds |
| `internal/server/wasbas_graphics_browser_test.go` | changed | P2-7 | `wbgfxShot.Cyan` and `.Yellow` counters |
| `C:/disposable/wasbas/particles2d/MEASURE.md` | new, outside the repo | P2-8 | the one measurement (Chrome fps and L1 steps) |
| `internal/wasbas/testdata/conformance/particle_world.bas` and `.out` | new | P3-5 | zones, collision, sub-emitters |
| `internal/wasbas/testdata/conformance/particle_presets.bas` and `.out` | new | P3-5 | the eight presets |
| `documentation/wasbas-manual/en/54-particles.md` | new | P4-1 | the chapter |
| `documentation/wasbas-manual/manual.json` | changed | P4-1 | `"54-particles"` after `"27-camera"` in part III (`:10`) |
| `documentation/wasbas-manual/en/ref/c.md`, `d.md`, `f.md`, `m.md`, `p.md`, `u.md` | changed | P4-2 | 28 reference entries |
| `internal/wasbas/reference/topics_lang.go` | changed | P4-3 | F1 topic `particles` after `devices` (`:330-366`) |
| `internal/wasbas/reference/reference_test.go` | changed | P4-3 | `TestTopics` list (`:186-188`) |
| `documentation/wasbas.md` | changed | P4-4 | prelude list (`:381-387`), CallerLines (`:386`, `:465`), command log (`:309-313`), row section near `:667` |
| `internal/wasbas/AGENTS.md` | changed | P4-4, P5-1 | P4-4 changes the prelude line (`:49`) and adds a particles line. P5-1 changes the gallery count (`:11`) |
| `ui/wasbas-manual/**` | generated | P4-5 | handbook HTML, screenshots, PDF, `build.json` |
| `internal/wasbas/examples/volcano/main.bas`, `scene.bas`, `effects.bas` | new | P5-1…P5-6 | the demo, at most 300 lines per file |
| `internal/wasbas/examples/volcano/meta.json`, `expect.json`, `expect.out`, `expect.log` | new | P5-1…P5-6 | metadata and goldens (the goldens are generated) |
| `internal/wasbas/examples/examples_test.go` | changed | P5-1 | `galleryIDs` and `wantDemos` |
| `internal/wasbas/examples/gallery.zip` | generated | every P5 task | `go generate ./internal/wasbas/examples` |
| `internal/server/wasbas_volcano_browser_test.go` | new | P5-5 | gated shot harness (both devices, four scenes) |
| `C:/disposable/wasbas/particles2d/shots/` | outside the repo | P5-5, P5-6 | review screenshots |

No other file changes. In particular:
- `ui/js/desktop/apps/wasbas/wasbas-examples.js` stays as it is. Volcano falls into the `graphics` category through the fallback at `:29`, so no desktop bundle is touched.
- `builtins/*` stays unchanged. No builtin is added, and the row is Phase 7, so `builtins_test.go:365-369` (which requires a builtin only for Phase 3 rows) still passes.
- `BUDGET_FILES` stays unchanged, because no runtime file is added.

### 2.3 Shared files and the order of edits

| File | Edits in order | Also edited by the speech session? |
|---|---|---|
| `prelude/prelude.go` | P1-1, then P2-1 | possibly; the entries are separate lines |
| `sema/prelude.go` | P1-1, then P1-4 | no known edits |
| `gfx2d.js` | P1-6, then P1-3, P1-7, P1-8, then possibly fixes in P5 | no (speech has its own runtime files) |
| `gfx-webgl.js` | P1-6, then P1-8 | no |
| `particles.bas` | P2-1…P2-6, then P3-1…P3-4, then fixes in P5 | no |
| `internal/wasbas/AGENTS.md` | P5-1, then P4-4 | yes: use `commit-hunks.mjs` |
| `documentation/wasbas.md` | P4-4 | yes: use `commit-hunks.mjs` |
| `registry.go`, `host_test.go`, `examples_test.go`, `conformance.go:20` | P1-3, P1-3, P5-1, P2-7 | yes, on the same lines: wait for a clean file (D12) |
| `gallery.zip`, `ui/wasbas-manual/**` | P5, P4-5 | yes, binary or generated: wait for a clean state |

## 3. Contract A: CallerLines (P1-1, P1-2)

**Meaning.** A prelude module with `CallerLines` reports every runtime error raised in its code at the statement of the last user call into a CallerLines module. Statement marks (`fs.mark`, `ssa.go:314-317`), debugger lines and the `fs.sid` save and restore in `control.go`, `foreach.go`, `selectswitch.go` and `trystmt.go` stay unchanged. Only error values change.

**prelude** (`prelude/prelude.go:15-22`). Add this field to `Module`:

```go
	CallerLines bool // errors raised in the module report the user statement that called into it (particles design 3.4)
```

The threads entry (`:73`) gains `CallerLines: true`. P2-1 sets it on the particles entry.

**sema** (`sema/modules.go:18-35`). Add after `OptionBase int`:

```go
	CallerLines bool // a prelude module whose errors report the calling user statement (prelude.Module.CallerLines)
```

At `sema/prelude.go:84`, the literal gains `CallerLines: pm.CallerLines`.

**lower: new file `lower/callerlines.go` (P1-1), with exactly these names:**

```go
// callerLines is the CallerLines part of the lowerer (particles Part 0 contract A). It exists when the program
// includes a prelude module with CallerLines (threads, particles).
type callerLines struct {
	// ustmt is $pre_ustmt: the statement of the last user call into a CallerLines module.
	ustmt *ir.Global
	// mod holds the IR functions of the non-lambda procedures of the CallerLines modules.
	mod map[*ir.Func]bool
}

// declareCallerLines runs after every procedure has its IR function, right before declareThreads.
func (l *lowerer) declareCallerLines() {
	mod := map[*ir.Func]bool{}
	for _, p := range l.prog.Procs {
		if p.Role != sema.RoleLambda && p.Module != nil && p.Module.CallerLines {
			if f := l.funcs[p]; f != nil {
				mod[f] = true
			}
		}
	}
	if len(mod) == 0 {
		return
	}
	l.cl = &callerLines{ustmt: l.m.AddGlobal("$pre_ustmt", ir.I32), mod: mod}
}

// inCallerLines reports whether the function being lowered belongs to a CallerLines module.
func (fs *fnState) inCallerLines() bool {
	return fs.l.cl != nil && fs.proc != nil && fs.proc.Module != nil && fs.proc.Module.CallerLines
}

// noteCallerLine records the statement of a user call into a CallerLines module. Calls between
// CallerLines modules and calls inside one record nothing.
func (fs *fnState) noteCallerLine(f *ir.Func) {
	if c := fs.l.cl; c != nil && fs.proc != nil && c.mod[f] && !fs.inCallerLines() {
		fs.gset(c.ustmt, fs.stmtVal())
	}
}
```

**lower: edits (P1-1):**
- `lower.go:81-108`: add the field `cl *callerLines // CallerLines state, nil unless a CallerLines prelude module is included` after `thr`.
- `lower.go:150-151`: insert `l.declareCallerLines()` between `l.declareLambdas()` and `l.declareThreads()`. The global is created at the slot where `$par_ustmt` was created (`threads.go:65`), so the global order of threads programs stays the same.
- `threads.go:22-40`: remove `ustmt` (with its comment, `:23-26`) and `mod` (`:27-28`) from `thrState`.
- `threads.go:52-59`: remove the `mod` loop and initialization. `threads.go:65`: remove the `AddGlobal`.
- `threads.go:85-90`: delete `noteThreadCall`. `inThreads` (`:81-83`) stays, because `pumpAfter` uses it.
- `threads.go:396`: `fs.gget(fs.l.thr.ustmt)` becomes `fs.gget(fs.l.cl.ustmt)`.
- `threads.go:440-441`: `parRaise` drops `t := fs.l.thr` for the select and reads `fs.gget(fs.l.cl.ustmt)`. It still needs `fs.l.thr.errClass` at `:444`, so it keeps `t := fs.l.thr` for that.
- `members.go:22`: `fs.noteThreadCall(f)` becomes `fs.noteCallerLine(f)`.

P1-1 changes no behaviour. The global is renamed, and the threads module is flagged but `stmtVal` is still constant.

**lower: `stmtVal` (P1-2)** at `ssa.go:312`:

```go
// stmtVal is the statement id that errors report. Inside a CallerLines module it is $pre_ustmt, the
// statement of the user's call (particles Part 0 contract A); elsewhere the current statement.
func (fs *fnState) stmtVal() *ir.Value {
	if fs.inCallerLines() {
		return fs.gget(fs.l.cl.ustmt)
	}
	return fs.i32(int64(fs.sid))
}
```

**P1-2 audit list.** Each `stmtVal()` use was verified with grep. P1-2 writes this table into its task with the stated effect:

| Use | Effect inside a CallerLines module |
|---|---|
| `ssa.go:366` (`raise`), `exceptions.go:220,227` (`raiseTo`), `exceptions.go:180` (`checkOp`) | error and check stmt operand: the user's line (wanted) |
| `expr.go:447,453` (builtin `Stmt` arguments and host `Stmt` rows) | `Sqr`, `FrameCount` and similar raise at the user's line (wanted) |
| `arrays.go:104,109`, `codec.go:264` (array sizes), `qb_stmts.go:75` | user's line (wanted) |
| `trystmt.go:257` (Throw `stmtField`) | user's line; neither module uses `Throw` |
| `io.go:54,57`, `qb_files.go:18,34,46,68,123,127,135`, `qb_gosub.go:76`, `media_intrinsics.go:24,32,36`, `ai.go:56,59,67` | unchanged: their modules are not CallerLines |
| `callerlines.go` (`noteCallerLine`) | is called only outside CallerLines modules, so the value stays constant |

No use reads `.AuxInt` of the returned value. `grep -n "fs.sid)" internal/wasbas/lower/*.go` finds only `ssa.go:312`.

**Risk check in P1-2:**
- run the lower, opt, interp and codegen package tests;
- run the `thread_`, `parallel_` and `exc_line_prelude` conformance cases, at all six runs of `run_test.go:40-47`;
- confirm that the IR goldens are unchanged.

Section 10.1 lists the commands.

## 4. Contract B: the intrinsic `__PartDraw` (P1-4)

- **BASIC form**, statement only: `__PartDraw(image, x, y, angle, size, frame, rgb, alpha, blend)`.
- **sema table** (`sema/prelude.go:277-332`). After the media block (`:308-313`), add:

  ```go
  	// The particle intrinsic (particles Part 0 contract B).
  	"__partdraw": {9, types.TVoid},
  ```

- **sema argument case** in the `switch fold(id.Name)` (`:386-457`), after the `__mediasetimagepixels` case. It needs its own case, because `default` (`:454-456`) converts only `args[0]`:

  ```go
  	case "__partdraw":
  		ok = c.parArgs(args, t, types.TInteger, types.TDouble, types.TDouble, types.TDouble, types.TDouble, types.TInteger, types.TInteger, types.TDouble, types.TInteger) && ok
  ```

- **lower**, new file `lower/particle_intrinsics.go`:

  ```go
  package lower

  import (
  	"aurago/internal/wasbas/ir"
  	"aurago/internal/wasbas/sema"
  	"aurago/internal/wasbas/types"
  )

  // partIntrinsic lowers __PartDraw(image, x, y, angle, size, frame, rgb, alpha, blend) of the particles prelude
  // (particles Part 0 contract B): one wb_gfx.draw_particle call. Its error code is raised at stmtVal(), which
  // in the CallerLines module particles is the user's statement.
  func (fs *fnState) partIntrinsic(c *sema.Call) (*ir.Value, types.Type) {
  	intrinsicArgs(c, "__partdraw", 9)
  	want := [9]types.Type{types.TInteger, types.TDouble, types.TDouble, types.TDouble, types.TDouble, types.TInteger, types.TInteger, types.TDouble, types.TInteger}
  	args := make([]*ir.Value, 9)
  	for i, t := range want {
  		v, vt := fs.exprT(c.Args[i])
  		args[i] = fs.convert(v, vt, t)
  	}
  	fs.raiseIfNonZero(fs.host("wb_gfx.draw_particle", args...))
  	return nil, types.TVoid
  }
  ```

- **Dispatch** in `lower/intrinsics.go` `preludeIntrinsic` (`:90-122`), after the media case (`:114-115`):

  ```go
  	case "__partdraw":
  		return fs.partIntrinsic(c)
  ```

- **Raise behaviour:** the host returns 0 or 5. `raiseIfNonZero` (`ssa.go:374-382`) raises 5 through `fs.raise`, which is catchable and reports the user's line through contract A.

## 5. Contract C: the host row `wb_gfx.draw_particle` (P1-3)

New file `internal/wasbas/host/registry_particles.go`:

```go
package host

// IdxDrawParticle is the registry index of wb_gfx.draw_particle, the one row of the 2D particle engine (particles
// Part 0 contract C). It follows the last row that was in HEAD when the row was added.
const IdxDrawParticle = 362

// particleImports is the particle row, appended as the last part of Registry. Only the prelude intrinsic
// __PartDraw reaches it; no builtin binds it.
var particleImports = []Import{
	{Module: "wb_gfx", Name: "draw_particle", Params: []ValType{VI32, VF64, VF64, VF64, VF64, VI32, VI32, VF64, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "gfx2d.js", Phase: 7, Doc: "Draws one particle centred on x, y: image 0 (soft dot), -1 (streak) or a frame of a live image, size px wide, tinted rgb at alpha (0-1, times SetAlpha) with blend 0-2 for this draw only; bad image, frame or blend 5; opens the screen."},
}
```

- The parameters are `image i32, x f64, y f64, angle f64, size f64, frame i32, rgb i32, alpha f64, blend i32`, and the result is `i32` (0 or 5). The row is ErrCode, not Stmt, Phase 7, with JSFile `gfx2d.js`.
- `registry.go:34`: add one more `append(` at the front. `registry.go:314`: add `, particleImports...)` after `ttsImports...)`, so the line ends `…, aiImports...), ttsImports...), particleImports...)`. If HEAD has gained another part by then, append after the last one.
- **Live value:** 362 is `len(Registry)` in HEAD today (`host_test.go:12`). P1-3 first checks that the pin in `host_test.go` is still 362 and that the file is clean (§12.4).
- `host_test.go:12-14`: the row count goes from 362 to 363, the message names `wb_gfx.draw_particle`, and the condition gains `|| IdxDrawParticle != 362 || index["wb_gfx.draw_particle"] != IdxDrawParticle`. The TTS pins stay.

## 6. Contract D: Go model and interpreter branch (P1-5)

`internal/wasbas/host/media.go`, after `DrawSprite` (`:315-324`; the spec's `316-323` is off by one):

```go
// DrawParticle draws one particle (particles Part 0 contract D): image 0 is the soft dot, -1 the streak and any
// other value a live image. It opens the screen, even when the blend (0-2), the image or the frame (0 for the
// built-in images, else 0..count-1) is invalid (5).
func (md *Media) DrawParticle(image int32, x, y, angle, size float64, frame, rgb int32, alpha float64, blend int32) int32 {
	md.open = true
	if blend < 0 || blend > 2 {
		return 5
	}
	if image == 0 || image == -1 {
		if frame != 0 {
			return 5
		}
		return 0
	}
	img := md.liveImage(image)
	if img == nil || frame < 0 || int(frame) >= (img.w/img.fw)*(img.h/img.fh) {
		return 5
	}
	return 0
}
```

`internal/wasbas/interp/media.go` `mediaCall` (`:16-47`). This block is the first statement of the function, before `:17`. Without it, the new index fails the range test at `:32-35`, and `hostCall` halts at `hostcall.go:156`.

```go
	if h.Registry == host.IdxDrawParticle {
		mc.Media.Record(h.FullName(), logArgs(h.Registry, args))
		return resI32(mc.Media.DrawParticle(argI32(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3), argF64(args, 4), argI32(args, 5), argI32(args, 6), argF64(args, 7), argI32(args, 8))), true
	}
```

- The call is recorded unrounded on both engines: `roundsF64` is false for wb_gfx (`host/cmdlog.go:58-60`, `core.js:303-305`), and JS records every wb_gfx `def` automatically (`core.js:548-574`).
- The other handlers in the default chain (`hostcall.go:137-156`) claim fixed ranges or Phase 6, so none of them takes the new index before `mediaCall`.

## 7. Contract E: JS runtime (P1-3, P1-6, P1-7, P1-8)

### 7.1 The import (`gfx2d.js`, inside `installGfx`, next to `draw_sprite` at `:363-372`)

This is the final form. P1-3 writes it with the line `if (!dev) return 0;` replaced by `return 0;` and everything after that line omitted (validation only). P1-8 adds the device part.

```js
    // draw_particle draws one particle (particles Part 0 contract E): image 0 is the soft dot, -1 the streak (frame
    // 0 only), else a frame of a live image. alpha is clamped to 0-1 and multiplied by SetAlpha; blend 0-2 applies
    // to this draw only. A bad blend, image or frame gives 5; the call opens the screen either way.
    def('draw_particle', 'iddddiidi', function (img, x, y, angle, size, frame, rgb, alpha, blend) {
      g.open = true;
      if (blend !== 0 && blend !== 1 && blend !== 2) return 5;
      let im = null;
      if (img === 0 || img === -1) {
        if (frame !== 0) return 5;
      } else {
        im = images.get(img);
        if (!im || frame < 0 || frame >= im.count) return 5;
      }
      if (!dev) return 0;
      const a = (alpha > 0 ? Math.min(alpha, 1) : 0) * g.alpha;
      if (!(a > 0) || !finite2(x, y) || !Number.isFinite(angle) || !(size > 0 && size < Infinity)) return 0;
      if (im) {
        sync(im);
        dev.particle(im.token, (frame % im.cols) * im.fw, Math.floor(frame / im.cols) * im.fh, im.fw, im.fh, x, y, angle, size, size * im.fh / im.fw, rgb & RGB_MASK, a, blend);
      } else {
        dev.particle(img, 0, 0, 0, 0, x, y, angle, size, img === 0 ? size : Math.max(1, size / 8), rgb & RGB_MASK, a, blend);
      }
      return 0;
    });
```

The signature string `'iddddiidi'` equals the row's `jsSig` (`js_sync_test.go:59-79`).

### 7.2 The device method (both devices)

```
particle(token, sx, sy, sw, sh, x, y, angle, w, h, rgb, alpha, blend)
```

- `token` is an image token, or the number `0` (built-in soft dot) or `-1` (built-in streak). For built-ins `sx = sy = sw = sh = 0`, and the device uses its whole built-in texture.
- `(sx, sy, sw, sh)` is the frame rectangle in image pixels, as for `sprite`.
- `(x, y)` is the world centre. `angle` is in degrees, clockwise on screen, as for `sprite`.
- `w` and `h` are the world width and height. They are finite and greater than 0, and `gfx2d.js` has already checked them.
- `rgb` is 24-bit. `alpha` is final, in the range (0, 1]. `blend` is 0, 1 or 2 and applies to this draw only.
- The camera applies as for `sprite`. Neither device changes the program's style state (alpha, blend, line width), the camera or `worldSet` semantics, as seen by later ordinary draws.

### 7.3 Built-in masks (P1-6, in `gfx2d.js`, exported for both devices)

`R.particleMask(kind)` returns `{ w, h, alpha }`, where `alpha` is a `Uint8ClampedArray` of `w*h` bytes, row by row. The function is pure and builds no canvas.
- **kind 0 (dot):** 64 × 64. Set `dx = (x + 0.5 - 32) / 32`, `dy = (y + 0.5 - 32) / 32` and `d = Math.sqrt(dx*dx + dy*dy)`. The byte is `Math.round(255 * (d < 1 ? (1 - d) * (1 - d) : 0))`.
- **kind -1 (streak):** 64 × 8. Set `u = Math.abs(x + 0.5 - 32) / 32`, `v = Math.abs(y + 0.5 - 4) / 4`. The byte is `Math.round(255 * Math.max(0, 1 - u*u) * Math.max(0, 1 - v*v))`.

### 7.4 WebGL2 (`gfx-webgl.js`)

- **P1-6, `build()` (`:243-297`):** next to `white`, create `gpu.dot` and `gpu.streak` as token-like objects, `{ held: { tex, ref: null }, w, h, pixels: null }`. Use `texture(gl.LINEAR)` (`:223-231`) and premultiplied RGBA bytes `(b, b, b, b)` from `R.particleMask`. They are rebuilt with everything else after a context restore.
- **P1-6, `begin` (`:341-347`):** it becomes `function begin(token, need, mode)`, with `const bm = mode === undefined ? blend : mode;`. The flush test compares `bm !== batchBlend`, and `batchBlend = bm`. Existing callers pass two arguments and keep their behaviour.
- **P1-8, `particle` method:**
  - Return at once when `skip` or `lost` is set.
  - The texture is `token === 0 ? gpu.dot : token === -1 ? gpu.streak : token`.
  - Call `begin(tex, 6, blend)`.
  - Build the quad like `sprite` (`:750-766`), with `cs = Math.cos(r)`, `sn = Math.sin(r)` and half sizes `w/2` and `h/2`.
  - UVs are `0..1` for built-ins and `sx/tex.w … (sx+sw)/tex.w` for images.
  - The colour word is `premul(rgb, alpha)` (`:79-84`), not `tint`.

### 7.5 Canvas2D (device in `gfx2d.js`, `createCanvasDevice` `:422-716`)

- **P1-7 internals:**
  - **Lazy creation.** The dot and streak canvases, the scratch canvas and the tint cache are created on the first `particle` call, never at device creation. The Node tests create Canvas devices on a fake `{}` context with no document (`test-runtime-unit.mjs:883-887`). Use the same canvas factory as `newImage`.
  - **Tint cache.** Keys combine the token identity, the token version, the frame rectangle and the colour quantized to 5 bits per channel. It is an LRU of at most 256 entries, using `Map` insertion order. The dot and streak are tinted with `source-in`. Image frames use `multiply`, then `destination-in` with the frame, which keeps the binary alpha. White (`0xFFFFFF`) skips the cache.
  - **Invalidation.** A tinted copy never outlives a change of its image: `upload`, `uploadBitmap` and `freeImage` bump the token's version, held in a `WeakMap`.
  - **Style restore.** Add a flag `styleDirty` and a helper `restyle()`. When the flag is set, `restyle()` runs `applyStyle()` (`:456-460`), sets `ctx.imageSmoothingEnabled = false` and clears the flag. `restyle()` is called at the top of `world()` (`:464-472`) and of every drawing method that does not call `world()`, such as `sprite`, `spriteQuad`, `drawImage`, `drawImageRect`, text and polygon. P1-7 audits the method list.
- **P1-8, `particle` method:**
  - Return when `skip` is set.
  - Set `globalAlpha`, `globalCompositeOperation = BLENDS[blend]` (`:27`) and `imageSmoothingEnabled` (true for built-ins, false for images) only when they change.
  - Set `styleDirty = true`.
  - Draw like `sprite` (`:671-680`): one `setTransform` that combines the camera and the rotation (no scale), `worldSet = false`, and `drawImage(tinted, 0, 0, tw, th, -w/2, -h/2, w, h)`.
- **P1-8 pin:** `test-runtime-unit.mjs:944` changes "the same 23 methods" to "the same 24 methods", and `:950` changes `23` to `24`. These are in-place edits; the file has 1093 of 1100 lines.

## 8. Contract F: the engine file `particles.bas` (P2, P3)

### 8.1 Layout (P2-1 writes all section banners in this order)

1. Header comment. It says the file uses exact maths only and names the forbidden operations without writing the builtin names (see §12.5).
2. Constants (§8.2).
3. Classes `__PtEmitter` and `__PtWorld` (§8.3).
4. Module state and handle and error helpers (P2-2).
5. RNG and maths (P2-3).
6. Public emitter procedures, in the order of §9 rows 1–21.
7. Spawning (P2-4).
8. Update step (P2-5).
9. Look table and drawing (P2-6).
10. Hooks filled by P3 (§8.7).
11. Public zone procedures, §9 rows 22–28 (P3-1).
12. Collision helpers (P3-2).
13. Sub-emitter queue (P3-3).
14. Presets (P3-4).

Module-level code consists of `Const` lines and one `Dim __pt As __PtWorld` only. That global is `Nothing` until the first use, following the threads pattern (`threads.bas:27`, `:426-429`). A program that only names a particle procedure gets no start-up code.

### 8.2 Constants

```basic
Const __PT_MAXE As Integer = 256
Const __PT_MAXZ As Integer = 64
Const __PT_MAXCAP As Integer = 100000
Const __PT_MAXN As Integer = 20000
Const __PT_MAXQ As Integer = 4096
Const __PT_MAXSUB As Integer = 1000
Const __PT_GEN As Integer = 512
Const __PT_ZONE As Integer = 256
Const __PT_FRAME As Integer = 65535
Const __PT_STUCK As Integer = 65536
Const __PT_KILL As Integer = 131072
Const __PT_RAD As Double = 0.017453292519943295
Const __PT_DEG As Double = 57.29577951308232
```

- `pf(i)` holds the frame in its low 16 bits (`And __PT_FRAME`). It also holds the flags `__PT_STUCK` (stopped by a "stick" collision) and `__PT_KILL` (killed by a collision: no OnDeath).
- Shape codes: 0 point, 1 line, 2 circle, 3 ring, 4 rect.
- Collide codes: 0 none, 1 bounce, 2 stick, 3 die.
- Zone kinds: 0 free, 1 wind, 2 attractor, 3 ground, 4 wall.

### 8.3 Classes (P2-1 writes them exactly; one field per line; P3 never edits them)

```basic
Private Class __PtEmitter
    Public id As Integer
    Public cap As Integer
    Public n As Integer
    Public px() As Double
    Public py() As Double
    Public vx() As Double
    Public vy() As Double
    Public age() As Double
    Public inv() As Double
    Public ang() As Double
    Public spin() As Double
    Public szk() As Double
    Public pf() As Integer
    Public seed As Long
    Public x As Double
    Public y As Double
    Public lx As Double
    Public ly As Double
    Public acc As Double
    Public rate As Double
    Public life As Double
    Public lifeSpread As Double
    Public speed As Double
    Public heading As Double
    Public spread As Double
    Public speedSpread As Double
    Public gx As Double
    Public gy As Double
    Public shape As Integer
    Public shapeW As Double
    Public shapeH As Double
    Public spinMin As Double
    Public spinMax As Double
    Public spinOn As Boolean
    Public align As Boolean
    Public drag As Double
    Public zf As Double
    Public image As Integer
    Public frames As Integer
    Public f0 As Integer
    Public f1 As Integer
    Public loops As Integer
    Public c0 As Integer
    Public c1 As Integer
    Public cMid As Integer
    Public s0 As Double
    Public s1 As Double
    Public sizeSpread As Double
    Public a0 As Double
    Public a1 As Double
    Public fadeIn As Double
    Public fadeOut As Double
    Public blend As Integer
    Public lc() As Integer
    Public la() As Double
    Public collide As Integer
    Public bounce As Double
    Public friction As Double
    Public deathT As Integer
    Public deathN As Integer
    Public deathInh As Double
    Public hitT As Integer
    Public hitN As Integer
    Public hitInh As Double

    Sub New(handle As Integer, capacity As Integer, img As Integer, frameCount As Integer)
        ' P2-2 fills this constructor: arrays of capacity, the defaults of section 8.8, the seed, __PtLut(Me).
    End Sub
End Class

Private Class __PtWorld
    Public em() As __PtEmitter
    Public egen() As Integer
    Public eord() As Integer
    Public ecount As Integer
    Public capUsed As Integer
    Public zkind() As Integer
    Public zgen() As Integer
    Public zx() As Double
    Public zy() As Double
    Public zw() As Double
    Public zh() As Double
    Public zfx() As Double
    Public zfy() As Double
    Public zcount As Integer
    Public nforce As Integer
    Public nsolid As Integer
    Public qt() As Integer
    Public qn() As Integer
    Public qx() As Double
    Public qy() As Double
    Public qvx() As Double
    Public qvy() As Double
    Public qlen As Integer
    Public ox() As Double
    Public oy() As Double

    Sub New()
        ReDim em(__PT_MAXE - 1)
        ReDim egen(__PT_MAXE - 1)
        ReDim eord(__PT_MAXE - 1)
        ReDim zkind(__PT_MAXZ - 1)
        ReDim zgen(__PT_MAXZ - 1)
        ReDim zx(__PT_MAXZ - 1)
        ReDim zy(__PT_MAXZ - 1)
        ReDim zw(__PT_MAXZ - 1)
        ReDim zh(__PT_MAXZ - 1)
        ReDim zfx(__PT_MAXZ - 1)
        ReDim zfy(__PT_MAXZ - 1)
        ReDim qt(__PT_MAXQ - 1)
        ReDim qn(__PT_MAXQ - 1)
        ReDim qx(__PT_MAXQ - 1)
        ReDim qy(__PT_MAXQ - 1)
        ReDim qvx(__PT_MAXQ - 1)
        ReDim qvy(__PT_MAXQ - 1)
        ReDim ox(__PT_MAXN - 1)
        ReDim oy(__PT_MAXN - 1)
    End Sub
End Class
```

Field meanings that cross the P2/P3 boundary:
- `eord(0 .. ecount-1)` holds the live emitter slots in creation order. `capUsed` is the sum of `cap` over live emitters.
- **Zone geometry (P3):**
  - wind: `zx, zy, zw, zh` is the rectangle with its top left at `(zx, zy)`; width or height 0 means everywhere. `zfx, zfy` is the acceleration.
  - attractor: `(zx, zy)` is the centre, `zw` the radius and `zfx` the strength.
  - ground: `zy`.
  - wall: `zx, zy, zw, zh`, top left plus size.
- `nforce` counts the live wind and attractor zones, and `nsolid` the live grounds and walls. P3 keeps both counts up to date. P2 only reads them.
- `qt, qn, qx, qy, qvx, qvy` and `qlen` form the sub-emitter queue: target handle, count, position and inherited velocity.
- `ox(i), oy(i)` hold the position at the start of the update, for collision (§8.7).

### 8.4 State, handles and errors (P2-2)

```basic
Dim __pt As __PtWorld
Private Function __PtW() As __PtWorld                    ' creates the world on first use
Private Function __PtHandle(gen As Integer, band As Integer, slot As Integer) As Integer
Private Function __PtFind(h As Integer) As __PtEmitter   ' Nothing for anything that is not a live emitter handle; never raises
Private Function __PtEm(h As Integer) As __PtEmitter     ' __PtFind, else __PtFail(5)
Private Function __PtZone(h As Integer) As Integer       ' slot 0..63 of a live zone handle, else __PtFail(5)
Private Sub __PtFail(n As Integer)                       ' body: __Raise(n)  (D3)
Private Sub __PtCheck(v As Double, lo As Double, hi As Double)   ' __PtFail(5) unless lo <= v <= hi (NaN fails)
```

- **Handle encoding:** `h = gen * __PT_GEN + band + slot + 1`. The band is 0 for emitter slots 0–255 and `__PT_ZONE` (256) for zone slots 0–63.
- **Decoding:** `r = (h - 1) Mod __PT_GEN` and `gen = (h - 1) \ __PT_GEN`.
  - `r < 256` is an emitter in slot `r`.
  - `256 <= r < 320` is a zone in slot `r - 256`.
  - Anything else, and any `h <= 0`, is invalid.
  - The handle is valid only if the slot is live and its `egen` or `zgen` equals `gen`.
- Generations start at 0 and grow by one when a slot is freed. Handles are never reused. The first emitter handle is 1 and the first zone handle is 257.
- A new emitter or zone takes the lowest free slot. A slot whose generation has reached 4,194,303 is never reused.
- **Seed:** `seed = (CLng(h) * 16807) Mod 2147483647`, which is never 0.
- **Error 5:** a bad, freed or wrong-kind handle, any value outside the ranges of §9, an unknown string, a bad image or frame, or a `dt` below 0 other than -1. An invalid image handle raises 5 through the builtin `FrameCount(image)`. That builtin is a `Stmt` row, so the user's line follows.
- **Error 7:** a 257th emitter, a total capacity (`capUsed + max`) above 100,000, or a 65th zone.
- All errors go through `__PtFail`, so they are catchable and report the user's line through contract A.

### 8.5 RNG and maths (P2-3)

```basic
Private Function __PtRnd(m As __PtEmitter) As Double     ' m.seed = (m.seed * 48271) Mod 2147483647; Return m.seed / 2147483647.0   -> (0, 1)
Private Function __PtRndS(m As __PtEmitter) As Double    ' 2 * __PtRnd(m) - 1   -> (-1, 1)
Private Sub __PtSinCos(deg As Double, ByRef s As Double, ByRef c As Double)   ' degrees; quadrant reduction plus Taylor up to x^11/x^12 on +-45 deg
Private Function __PtAtan2(y As Double, x As Double) As Double                ' degrees in (-180, 180], 0 for (0, 0); octant reduction plus a polynomial
```

- Each emitter has its own stream, so the program's `Rnd` sequence is untouched.
- Sub-emitter bursts draw from the target emitter's stream.
- Zones use no RNG.

### 8.6 Spawning, update and drawing (P2-4 … P2-6; P2 owns the order)

```basic
Private Sub __PtSpawn(m As __PtEmitter, x As Double, y As Double, ivx As Double, ivy As Double, pre As Double)
Private Sub __PtBurst(m As __PtEmitter, x As Double, y As Double, count As Integer, ivx As Double, ivy As Double)
Private Sub __PtEmitRate(m As __PtEmitter, dt As Double)
Private Sub __PtStep(w As __PtWorld, m As __PtEmitter, dt As Double)
Private Sub __PtLut(m As __PtEmitter)
Private Sub __PtDraw(m As __PtEmitter)
```

- **`__PtSpawn`** appends one particle if there is room and does nothing otherwise. It places the particle by the shape around `(x, y)` and sets its velocity from speed, heading and spread, plus `(ivx, ivy)`. It sets life and `inv`, `szk`, the angle and spin, the frame (`loops = 0` picks a random frame in `f0..f1`), and `age = pre`. It then advances the position by `pre` seconds.
- **`__PtBurst`** calls `__PtSpawn(…, 0)` `count` times. Particles beyond the free room are dropped silently.
- **`__PtEmitRate`** spawns `rate·dt` particles (fractions accumulate in `acc`) along the path from `(lx, ly)` to `(x, y)`. Each particle gets its sub-frame pre-advance. At the end `lx = x` and `ly = y`.
- **`UpdateParticles dt`:**
  - `dt = -1` means `DeltaTime()`. Any other `dt` that is not `>= 0` raises 5. Values above 0.1 are capped at 0.1.
  - If `__pt Is Nothing`, it returns.
  - Otherwise it calls `__PtStep(w, m, dt)` for every live emitter in creation order (`eord`).
  - Finally, if `w.qlen > 0`, it calls `__PtRunEvents(w)`.
- **`__PtStep(w, m, dt)` order** (spec §2):
  1. `nOld = m.n`, then `__PtEmitRate(m, dt)`.
  2. If `m.zf > 0 And w.nforce > 0`, call `__PtZones(w, m, dt, nOld)`.
  3. Integrate `i` in `[0, nOld)`. A particle with `__PT_STUCK` only ages. For every other particle:
     - when `m.collide <> 0 And w.nsolid > 0`, first `w.ox(i) = px(i)` and `w.oy(i) = py(i)`;
     - `vx += gx·dt` and `vy += gy·dt`;
     - multiply the velocity by `1 / (1 + drag·dt)`, computed once per step;
     - `px += vx·dt` and `py += vy·dt`;
     - `ang += spin·dt` and `age += dt`.
  4. If `m.collide <> 0 And w.nsolid > 0`, call `__PtCollide(w, m, dt, nOld)`.
  5. Kill pass over `[0, m.n)`:
     - `__PT_KILL` removes the particle without an event. KILL wins over age.
     - Otherwise, `age·inv >= 1` first calls `__PtDied(w, m, i)` when `m.deathN > 0`, then removes the particle.
     - Removal is a swap-remove for blend 1 and a stable compaction for blends 0 and 2, so the oldest particle is drawn first.
- **`DrawParticles e`:** `e = 0` draws all emitters in creation order; a world that is `Nothing` draws nothing. Any other `e` draws `__PtDraw(__PtEm(e))`.
- **`__PtDraw`:**
  - `t = age·inv`.
  - Colour and alpha come from `lc` and `la` at index `t·64`, clamped to 63, converted with `CInt(Int(…))`.
  - The width is `(s0 + (s1 - s0)·t)·szk(i)`.
  - The angle is `ang(i)`, or `__PtAtan2(vy(i), vx(i))` when `align` is set.
  - The frame comes from `f0`, `f1` and `loops`, or from `pf(i) And __PT_FRAME` when `loops = 0`.
  - The draw is `__PartDraw(m.image, px(i), py(i), angle, width, frame, colour, alpha, m.blend)`. Particles with alpha 0 or width 0 may be skipped.
- **`__PtLut(m)`** fills the 64-entry table from `c0`, `cMid`, `c1`, `a0`, `a1`, `fadeIn` and `fadeOut`. Channels are interpolated and rounded with `CInt(Int(v + 0.5))`. `ParticleLook` and `ParticleFade` rebuild the table, which also recolours live particles (spec §10 a).

### 8.7 Hooks (P2-1 writes these stubs byte-exact; P3 replaces each stub, using the stub text as the Old block)

```basic
' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtZones(w As __PtWorld, m As __PtEmitter, dt As Double, count As Integer)
End Sub

' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtCollide(w As __PtWorld, m As __PtEmitter, dt As Double, count As Integer)
End Sub

' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtDied(w As __PtWorld, m As __PtEmitter, i As Integer)
End Sub

' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtQueue(w As __PtWorld, target As Integer, count As Integer, x As Double, y As Double, ivx As Double, ivy As Double)
End Sub

' P3 fills this hook (Part 0 contract F, section 8.7).
Private Sub __PtRunEvents(w As __PtWorld)
    w.qlen = 0
End Sub
```

| Hook | Called by and when | P3 duty |
|---|---|---|
| `__PtZones` | `__PtStep` step 2, once per emitter per update, after spawning and before integration, only when `m.zf > 0 And w.nforce > 0` | For particles `[0, count)` without `__PT_STUCK`, add every wind (inside its rectangle) and attractor acceleration (`strength·(1 − d/r)` towards the centre, normalized with `Sqr`, 0 at and beyond `r`, negative values repel), times `m.zf·dt`, to `vx` and `vy`. Positions are those at the start of the update |
| `__PtCollide` | `__PtStep` step 4, once per emitter per update, after integration and before the kill pass, only when `m.collide <> 0 And w.nsolid > 0` | For particles `[0, count)` without `__PT_STUCK`, with start positions in `w.ox` and `w.oy`: ground crossing `old y < g <= new y`; wall point-in-rectangle with the entry side taken from the old position; bounce (normal velocity times −bounce, tangential times 1 − friction, rests below 30 px/s), stick (sets `__PT_STUCK`, zero velocity) or die (sets `__PT_KILL`). When `m.hitN > 0`, a die collision or a contact above 30 px/s normal speed calls `__PtQueue(w, m.hitT, m.hitN, px, py, vx·m.hitInh, vy·m.hitInh)`. Particles born in this update (index `>= count`) are skipped (D14) |
| `__PtDied` | the kill pass of `__PtStep`, for each particle that dies of age (not KILL), only when `m.deathN > 0`, before its slot is reused | `__PtQueue(w, m.deathT, m.deathN, px(i), py(i), vx(i)·m.deathInh, vy(i)·m.deathInh)` |
| `__PtQueue` | `__PtDied` and `__PtCollide` (P3 code only) | append the event; drop it silently when `qlen = __PT_MAXQ` |
| `__PtRunEvents` | `UpdateParticles`, once, after every emitter has stepped, when `w.qlen > 0` | for each event in queue order: `t = __PtFind(qt(k))`; skip it when `t Is Nothing` (a freed target makes the link inert), else `__PtBurst(t, qx, qy, qn, qvx, qvy)`; then set `w.qlen = 0`. New particles first move in the next update, so chains never cascade within one call |

**P3 public stubs.** P2-1 writes `ParticlePreset`, `ParticleCollide`, `ParticleOnDeath`, `ParticleOnHit` and the seven zone procedures with the exact §9 signature line, then one line `    __PtFail(5)`, and for Functions a further line `    Return 0`, then `End Sub` or `End Function`.

**P3 private helpers** live in sections 11–14. Their names start with `__Pt`, and they must not reuse any name of this section. Example: `Private Function __PtNewZone(kind As Integer) As Integer`.

### 8.8 Defaults of a fresh emitter (P2-2 constructor)

| Fields | Defaults |
|---|---|
| Emission | `rate` 0, `life` 1, `lifeSpread` 0, `speed` 60, `speedSpread` 0.2, `heading` 270, `spread` 0, `gx` = `gy` = 0, `shape` 0 (point), `shapeW` = `shapeH` = 0 |
| Look | `c0` = `c1` = &HFFFFFF, `cMid` −1, `s0` = `s1` = 8, `sizeSpread` 0, `a0` = `a1` = 1, `fadeIn` 0.1, `fadeOut` 0.2, `blend` 1 |
| Motion | `spinMin` = `spinMax` = 0, `spinOn` False, `align` False, `drag` 0, `zf` 1 |
| Frames | `f0` = `f1` = 0, `loops` 1, `frames` = `FrameCount(image)` for images and 1 for 0 and −1 |
| Collision and links | `collide` 0, `bounce` 0.4, `friction` 0.2, `deathT` = `deathN` = `hitT` = `hitN` = 0, `deathInh` = `hitInh` = 0 |
| Position | `x`, `y`, `lx`, `ly` and `acc` all 0 |

### 8.9 BASIC rules for the engine

`TestModulesCompile` fails on any diagnostic (`prelude_test.go:146-148`), and demos must compile without warnings (`examples_test.go:177-178`). The engine must therefore avoid these warnings:
- **WB3001:** an unused local `Dim` (`sema/flow.go:18-20`).
- **WB3003:** a Function without `Return` on all paths. Stubs end with `Return 0`.
- **WB3101:** an implicit Double → Integer rounding. Always write `CInt(Int(x))` or `CInt(x)` explicitly, and `CLng` for Long.
- **WB3204:** the same variable passed twice ByRef.

Further rules:
- Use `LCase` for string arguments (shape, mode, preset), so they are case-insensitive.
- Use no `Try` and no `Throw`.
- Use no lambdas.
- Call no other prelude module.
- Use integer `Mod` only on Integer or Long operands.

## 9. Contract G: the 28 public procedures

Every procedure is `Public` and module-level. The `Names` list in `prelude.go` holds these 28 names in this order. P2-1 declares all of them.

| # | Exact signature line | Ranges, errors and meaning (spec §1) | Owner |
|---|---|---|---|
| 1 | `Public Function CreateParticles(max As Integer, Optional image As Integer = 0) As Integer` | max 1–20,000; image 0, −1 or a live image (5); 257th emitter or total capacity above 100,000 is 7 | P2-2 |
| 2 | `Public Sub FreeParticles(e As Integer)` | drops the emitter; the handle becomes invalid | P2-2 |
| 3 | `Public Function ParticlePreset(name As String, x As Double, y As Double, Optional scale As Double = 1) As Integer` | the 8 names of spec §4.1; scale > 0; unknown name 5 | P3-4 |
| 4 | `Public Sub ParticleRate(e As Integer, perSecond As Double, Optional life As Double = 1, Optional lifeSpread As Double = 0)` | perSecond ≥ 0, life > 0, lifeSpread 0–1 | P2-4 |
| 5 | `Public Sub ParticleMotion(e As Integer, speed As Double, direction As Double, spread As Double, gravityX As Double, gravityY As Double, Optional speedSpread As Double = 0.2)` | speed ≥ 0, spread 0–180, speedSpread 0–1 | P2-4 |
| 6 | `Public Sub ParticleShape(e As Integer, shape As String, Optional width As Double = 0, Optional height As Double = 0)` | "point", "line", "circle", "ring", "rect"; sizes ≥ 0 | P2-4 |
| 7 | `Public Sub ParticleLook(e As Integer, startColor As Integer, endColor As Integer, startSize As Double, endSize As Double, Optional midColor As Integer = -1, Optional sizeSpread As Double = 0)` | sizes ≥ 0, sizeSpread 0–1, colours masked to 24 bits, midColor −1 or a colour | P2-6 |
| 8 | `Public Sub ParticleFade(e As Integer, startAlpha As Double, endAlpha As Double, Optional fadeIn As Double = 0.1, Optional fadeOut As Double = 0.2)` | alphas 0–1, fades ≥ 0 with a sum ≤ 1 | P2-6 |
| 9 | `Public Sub ParticleBlend(e As Integer, mode As Integer)` | 0, 1 or 2 | P2-6 |
| 10 | `Public Sub ParticleSpin(e As Integer, minSpin As Double, maxSpin As Double, Optional align As Boolean = False)` | minSpin ≤ maxSpin | P2-4 |
| 11 | `Public Sub ParticleDrag(e As Integer, drag As Double, Optional zoneFactor As Double = 1)` | drag ≥ 0, zoneFactor ≥ 0 | P2-5 |
| 12 | `Public Sub ParticleFrames(e As Integer, first As Integer, last As Integer, Optional loops As Integer = 1)` | 0 ≤ first ≤ last < `FrameCount(image)` and ≤ 65,535; built-ins need first = last = 0; loops ≥ 0 | P2-6 |
| 13 | `Public Sub ParticleCollide(e As Integer, mode As String, Optional bounce As Double = 0.4, Optional friction As Double = 0.2)` | "none", "bounce", "stick", "die"; bounce and friction 0–1 | P3-2 |
| 14 | `Public Sub ParticleOnDeath(e As Integer, target As Integer, count As Integer, Optional inherit As Double = 0)` | target is a live emitter (5) and may be e itself; count 0–1000, where 0 removes the link; inherit 0–1 | P3-3 |
| 15 | `Public Sub ParticleOnHit(e As Integer, target As Integer, count As Integer, Optional inherit As Double = 0)` | as row 14, for collisions | P3-3 |
| 16 | `Public Sub ParticlePosition(e As Integer, x As Double, y As Double, Optional jump As Boolean = False)` | jump also sets `lx` and `ly`, so no trail is left | P2-4 |
| 17 | `Public Sub ParticleBurst(e As Integer, count As Integer)` | count 0–20,000; `__PtBurst(m, m.x, m.y, count, 0, 0)` | P2-4 |
| 18 | `Public Sub ParticleBurstAt(e As Integer, x As Double, y As Double, count As Integer)` | as row 17, at x, y; does not move the emitter | P2-4 |
| 19 | `Public Sub UpdateParticles(Optional dt As Double = -1)` | see §8.6 | P2-5 |
| 20 | `Public Sub DrawParticles(Optional e As Integer = 0)` | see §8.6 | P2-6 |
| 21 | `Public Function ParticleCount(Optional e As Integer = 0) As Integer` | live particles of one emitter, or of all (0 when there is no world) | P2-2 |
| 22 | `Public Function ParticleWind(forceX As Double, forceY As Double, Optional x As Double = 0, Optional y As Double = 0, Optional width As Double = 0, Optional height As Double = 0) As Integer` | width and height ≥ 0; a 65th zone is 7 | P3-1 |
| 23 | `Public Function ParticleAttractor(x As Double, y As Double, radius As Double, strength As Double) As Integer` | radius > 0 | P3-1 |
| 24 | `Public Function ParticleGround(y As Double) As Integer` | horizontal line | P3-1 |
| 25 | `Public Function ParticleWall(x As Double, y As Double, width As Double, height As Double) As Integer` | width and height > 0, top left | P3-1 |
| 26 | `Public Sub MoveParticleZone(z As Integer, x As Double, y As Double)` | moves the top left (wind, wall), the centre (attractor) or y (ground) | P3-1 |
| 27 | `Public Sub ParticleZoneForce(z As Integer, forceX As Double, Optional forceY As Double = 0)` | wind sets (x, y), an attractor sets its strength from forceX, ground and wall give 5 | P3-1 |
| 28 | `Public Sub FreeParticleZone(z As Integer)` | removes the zone and updates `nforce` and `nsolid` | P3-1 |

Every numeric argument is also checked for NaN through `__PtCheck`, where a range applies.

- **Parameter name `max` (row 1).** No prelude file uses it today; `Min` and `Max` are builtins. P2-1 confirms with `TestModulesCompile` that `max` compiles cleanly. If it does not, P2-1 uses `maxCount` and says so in its commit message, and P4 reads the final name from `particles.bas`.
- **`Names` slice** (P2-1), appended after the llm entry (`prelude.go:76`) with `//go:embed particles.bas` and `var particlesText string` after `llmText` (`:57-58`):

```go
		{Name: "particles", Path: "@prelude/particles.bas", Text: particlesText, Names: []string{"CreateParticles", "FreeParticles", "ParticlePreset", "ParticleRate", "ParticleMotion", "ParticleShape", "ParticleLook", "ParticleFade", "ParticleBlend", "ParticleSpin", "ParticleDrag", "ParticleFrames", "ParticleCollide", "ParticleOnDeath", "ParticleOnHit", "ParticlePosition", "ParticleBurst", "ParticleBurstAt", "UpdateParticles", "DrawParticles", "ParticleCount", "ParticleWind", "ParticleAttractor", "ParticleGround", "ParticleWall", "MoveParticleZone", "ParticleZoneForce", "FreeParticleZone"}, CallerLines: true},
```

## 10. Contract H: tests (lean, spec §6 only)

### 10.1 Pins and checks per task

| Task | Check | Command |
|---|---|---|
| P1-1, P1-2 | lowering unchanged except the error values; thread lines | `go test ./internal/wasbas/lower/... ./internal/wasbas/opt/... ./internal/wasbas/sema/... ./internal/wasbas/prelude/... -count=1` and `go test ./internal/wasbas/conformance/... -run '(?i)TestConformance/cases/(thread_|parallel_|exc_line_prelude)' -count=1` |
| P1-3 | row pin, JS sync, Node check | `go test ./internal/wasbas/host/... -count=1` and `node scripts/wasbas/test-media-unit.mjs` |
| P1-4 | compiles; existing intrinsic tests pass | `go test ./internal/wasbas/sema/... ./internal/wasbas/lower/... -count=1` |
| P1-5 | compiles; host and interp tests pass | `go test ./internal/wasbas/host/... ./internal/wasbas/interp/... -count=1` |
| P1-6, P1-7 | syntax; existing device tests pass | `node --check ui/js/wasbas/runtime/gfx2d.js`, `node --check ui/js/wasbas/runtime/gfx-webgl.js`, `node scripts/wasbas/test-runtime-unit.mjs` |
| P1-8 | 24 methods on both devices | `node scripts/wasbas/test-runtime-unit.mjs` and `node scripts/wasbas/test-media-unit.mjs` |
| P2-1 … P2-6, P3-1 … P3-4 | module compiles with zero diagnostics; maths grep (§12.5) | `go test ./internal/wasbas/prelude/... -count=1`. A throwaway program outside the repo may be run with `go run ./cmd/wasbas-dev run --level 1 <file>`; nothing extra is committed |
| P2-7 | `particle_basics`, both devices | `go test ./internal/wasbas/conformance/... -run '(?i)TestConformance/cases/particle_' -count=1`; `go test ./internal/wasbas/conformance/... -run '(?i)(TestCorpusLint|TestLoad)' -count=1`; `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '(?i)TestWasBasGfxDevicesBrowser' -count=1 -timeout 15m` |
| P3-5 | `particle_world`, `particle_presets` | the `particle_` conformance command above |
| P4-1 … P4-4 | handbook examples and F1 topics run | `go test ./internal/wasbas/reference/... -count=1` and `go test ./internal/wasbas/manual/... -run '(?i)TestExamples' -count=1` |
| P4-5 | fresh handbook | `npm run build:wasbas-manual -- --no-pdf`, then `npm run build:wasbas-manual`, then `go test ./internal/wasbas/manual/... -count=1` |
| P5-1 … P5-6 | demo goldens, meta, zip | `go test ./internal/wasbas/examples/... -run '(?i)TestDemos/all/volcano' -update -count=1` (Generate), `go generate ./internal/wasbas/examples` (Generate), `go test ./internal/wasbas/examples/... -count=1` |
| end of P2, P3 and P5 | Wasm side: conformance in Node plus the demo replay | `npm run test:wasbas` |

### 10.2 Conformance cases

- All three cases live in `internal/wasbas/testdata/conformance/`. Each has at most 80 lines (`conformance_test.go:235-240`), starts with a `'` comment line (`:253`) and has a `.out` ending in a newline.
- P2-7 appends `"particle_"` as the last element at `conformance.go:20`.
- **`particle_basics` (P2-7):** create, rate, burst (including a burst above the capacity), counts over several `UpdateParticles 0.05` steps, `ParticleCount()` over all emitters, one `DrawParticles`, and error cases inside `Try`/`Catch e As RuntimeError`. Each catch prints `e.Number`, `e.Line` and `e.File`. The error cases are:
  - error 5 for a freed handle, an out-of-range value and `UpdateParticles -2`;
  - error 7 from total capacity: five emitters of 20,000, then one more.

  The printed line must be the line of the user's call.
- **`particle_world` (P3-5):** wind, an attractor, a ground and a wall with bounce, stick and die. Count OnDeath and OnHit results. Check error 5 for a zone handle where an emitter is expected and the other way round, and error 7 for the 65th zone.
- **`particle_presets` (P3-5):** each of the 8 presets for 60 updates of 1/60 s, printing counts. The burst-only presets get a `ParticleBurst` first.
- **Golden generation:** `go run ./cmd/wasbas-dev run --level 1 <case>.bas > <case>.out`. The writer confirms in `cmd/wasbas-dev` that `run` prints only the program's stdout. The executor then checks by hand that the printed counts agree with the program's arithmetic, for example "burst 30 → 30" and "capacity 100 → 100".
- **Step budget:** keep each case under about 5M L1 steps. The default limit is 50M (`interp/interp.go:112-113`), and the corpus runs six times in Go and again in Node.

### 10.3 Node check (P1-3, `scripts/wasbas/test-media-unit.mjs`)

Add a new `check('headless draw_particle validates image, frame and blend and opens the screen', …)` in the style of `:161-205`:
- `R.createHost({})`, `host.bind(…)`, `R.modules.gfx2d(host, {})` and `host.imports.wb_gfx`;
- `img = gfx.create_image(4, 2, 0)` and `gfx.set_frames(img, 2, 2)`;
- these calls return 0: `(0, …, frame 0, blend 1)`, `(-1, …, frame 0, blend 0)` and `(img, …, frame 1, blend 2)`;
- these calls return 5: `(-1, frame 1)`, `(0, blend 3)`, `(img, frame 2)` and `(999, …)`;
- after the first call, `host.gfx.open === true`.

### 10.4 Browser check (P2-7)

- **Program.** `wbgfxSpriteProgram` (`wasbas_gfx_devices_browser_test.go:15-41`) gains:
  - before the loop: `fx = CreateParticles(400)`, `ParticleMotion fx, 0, 0, 0, 0, 0`, `ParticleRate fx, 0, 100`, `ParticleShape fx, "rect", 60, 40`, `ParticleLook fx, RGB(0, 255, 255), RGB(0, 255, 255), 12, 12`, `ParticleFade fx, 1, 1, 0, 0`, `ParticleBlend fx, 1`, `ParticlePosition fx, 270, 40, True` and `ParticleBurst fx, 300`;
  - inside the loop, after `DrawSprite dot, 200, 125, 0, 6`: `UpdateParticles`, `DrawParticles fx` and `Rect 250, 140, 40, 20, RGB(255, 255, 0), True`.
- **Counters.** `wbgfxShot` gains `Cyan` (R near 0, G and B near 255) and `Yellow` (R and G near 255, B near 0). Both use `wbgfxNear` (±40) in `wbgfxShoot`.
- **Wait condition.** Both devices need Magenta ≥ 100, Green ≥ 100, Cyan ≥ 100 and Yellow ≥ 100. If the style restore failed, the Rect would be drawn additively over the background (16, 32, 64). That gives B = 64, which is outside ±40 of 0, so Yellow stays near 0 and the check fails.

### 10.5 Things that must not change

- `js_sync_test` and `builtins_test` counts.
- The other conformance cases.
- The IR goldens (`go test ./internal/wasbas/lower/...`).
- The other demos' goldens: they mention no particle name, so the module is never included in them.

## 11. Contract I: docs and demo identifiers

- **Chapter:** `documentation/wasbas-manual/en/54-particles.md`, link id `particles`. It is listed in `manual.json:10` right after `"27-camera"`. If a file `54-*.md` exists at execution time, use the next free number. The speech work adds a section to the sound chapter, not a new number.
- **Chapter content** (spec §7): concepts, the frame loop, layering, presets, zones, collision, sub-emitters, performance tips (with the P2-8 numbers), determinism, recolouring of live particles, the streak as `image = -1`, wall tunnelling below 10 px, and the error 5 and 7 limits.
- **Reference entries:** 28 entries in `ref/c.md` (CreateParticles), `ref/d.md` (DrawParticles), `ref/f.md` (FreeParticles, FreeParticleZone), `ref/m.md` (MoveParticleZone), `ref/p.md` (22 `Particle…` names) and `ref/u.md` (UpdateParticles). They follow the style of `ref/p.md:501`: `*Sub*` or `*Function*`, a `syntax` block, Parameters, Errors, Remarks and Example. Anchors are `{#ref-<lowercase name>}`. Every example terminates: a fixed number of updates, then draw and `Flip`, with no endless loop.
- **F1 topic:** id `particles`, Title "2D particles". Keywords are the 28 names. The body has at most 1,200 characters (`reference_test.go:199`). The example prints to stdout, runs to the end headless and is formatter-clean (`:210-230`). It goes after the `devices` topic in `langTopics` (`topics_lang.go:366`). `TestTopics` gets `"particles"` after `"devices"`.
- **wasbas.md:**
  - the prelude list (`:381`) adds `particles`;
  - `:386` gets the CallerLines rule: errors in `threads` and `particles` report the calling user statement, and errors in other prelude modules report the prelude statement;
  - the command-log note (`:309-313`) says draw_particle calls are counted like every wb_gfx call;
  - a short section names the row and its index, near the media rows section (`:667`).
- **AGENTS.md** (`internal/wasbas/AGENTS.md`):
  - P4-4 adds `particles` (CallerLines) to the prelude list (`:49`) and one line naming `particles.bas`, row `wb_gfx.draw_particle`, the `particle_*` cases and the spec;
  - P5-1 raises "Keep the N gallery IDs" (`:11`) by one.
- **Demo:**
  - id `volcano`; English title "Volcano Night", German title "Vulkannacht".
  - order = live `wantDemos` + 1, appended at the end of `galleryIDs`.
  - files `main.bas`, `scene.bas` and `effects.bas`, at most 300 lines each, each starting with a `' ` header comment (`examples_test.go:566-572`).
  - `meta.json` with en and de title and description and 1–4 lowercase tags, including `graphics`. `expect.json` has `frames`, `key_events` (F and Space) and `max_steps` = 1.5 × the logged L1 steps, rounded up to a million, at most 120,000,000 (the repo cap `maxDemoSteps`).
  - The L1 steps are at most 80M. If the demo is over budget, the P5-4 knobs lower its density (additive rain, a shorter prewarm, a lower rain rate), never the caps.
  - Category `graphics` through the fallback at `wasbas-examples.js:29`.

## 12. Rules for every task

### 12.1 Shell, agents and processes

- Run every command from the repository root. In Git Bash, start each call with `cd /c/Users/Andi/Documents/repo/AuraGo &&`.
- Use the CLAUDE.md roster only:
  - maker-agent for edits and Generate steps;
  - test-agent for test runs;
  - docs-agent for the P4 texts;
  - debug-agent for failures;
  - reader-agent for reading.

  Never use a general-purpose agent. Run one combined review per batch.
- Stop only the processes you started, by PID. Never kill by image name.
- Never run `go build ./...` or a repository-wide `go test ./...`.
- The user's environment sets `GOCACHE` and `GOTMPDIR` on D:; do not override them. Report disk-full errors to the coordinator.
- Long scripts go into files, never heredocs.
- Never write a backslash-u escape: use `\x5c` in Go and `String.fromCodePoint` in JS.
- No external assets: no network fonts, libraries or data. All demo art is procedural.

### 12.2 Shared checkout

- Before the first edit of a tracked file, run `git status --short -- <file>`.
  - If it prints nothing, go on.
  - If it prints something and the task's lines differ from the foreign hunks, go on, and commit with `commit-hunks.mjs` (§12.3). This applies, for example, to `documentation/wasbas.md` and AGENTS.md.
  - Stop and report to the coordinator when the file is one of D12's single-line files (`registry.go`, `host_test.go`, `examples_test.go`, `conformance.go`), a binary (`gallery.zip`) or a generated set (`ui/wasbas-manual/**`).
- Before creating a file, run `test ! -e <file> && echo free`.
- `internal/wasbas/AGENTS.md` may be flagged assume-unchanged. Check with `git ls-files -v internal/wasbas/AGENTS.md` (a lowercase `h` means flagged) and commit it explicitly anyway.
- If a test fails in a file the task did not touch, wait 60 s and re-run once, because another session may be mid-edit. Then report.

### 12.3 GitNexus and commits

- **Impact.** Before editing an existing Go or JS function, method, type or variable, run `node .gitnexus/run.cjs impact "<symbol>" --direction upstream --repo .`, one call per symbol. Copy the `risk` line verbatim into the task report.
  - HIGH or CRITICAL stops the task and goes to the coordinator.
  - UNKNOWN is unresolved: confirm with a scoped `git grep -n "<symbol>" -- <dir>` before going on.
  - Data edits (table literals, constants, Markdown, JSON, `.bas`) need no impact run. BASIC prelude procedures are not in the index; for them, list callers with `git grep -n "<name>" -- internal/wasbas/prelude/particles.bas`.
  - Expected symbols:
    - P1-1: `noteThreadCall`, `callFunc`, `declareThreads`, `parRaise`, `parIntrinsic`, `thrState`, `lowerer`, `run`, `preludeModules`, `Modules`;
    - P1-2: `stmtVal`;
    - P1-3: `installGfx`;
    - P1-4: `intrinsic` (the sema checker method holding the switch) and `preludeIntrinsic`;
    - P1-5: `mediaCall`;
    - P1-6: `build`, `begin`, `createWebGLDevice`;
    - P1-7: `createCanvasDevice`, `world`, `applyStyle`, and each device method it touches;
    - P1-8: `installGfx`, `createWebGLDevice`, `createCanvasDevice`;
    - P2-7: `TestWasBasGfxDevicesBrowser`, `wbgfxShoot`;
    - P4-3: `TestTopics`;
    - P5-1: none (data).
- **Before every commit,** run `node .gitnexus/run.cjs detect-changes --scope all --repo .`. The files of this work that it lists must be exactly the task's files; other sessions' files are expected. `partial: true` or `truncated: true` means re-run.
- **Commits** go only through `bash /c/disposable/wasbas/commit-paths.sh -m "feat(wasbas): <summary>" -- <file> …`. List repo-relative files only, never directories, and put no double quotes in the subject.
  - Exit 1 means a race: retry after 10 s, up to six times. On `index.lock`, wait and retry; never delete the lock.
  - For files with foreign hunks, use `node C:/disposable/wasbas/commit-hunks.mjs -m "feat(wasbas): <summary>" --match "<regex of own lines>" --partial <shared files> --whole <own files>`. Exit 1 means retry. Exit 3 means no matching hunk: fix the regex.
  - Never push. Never stage in the shared index.
- Message style: `feat(wasbas): …` for features and `test(wasbas): …` or `docs(wasbas): …` where that fits better. Commit after every task.

### 12.4 Live state (spec §11)

Plans write today's values (D15) together with a check step that reads the live value from a clean file. If it differs, the executor replaces exactly these literals:

| Value | Read from | Literals to replace |
|---|---|---|
| registry rows | `host_test.go:12` pin (tests green) | `IdxDrawParticle` (= rows), the `host_test.go` pins (rows + 1, `IdxDrawParticle`) |
| `wantDemos` | `examples_test.go:75` | `wantDemos` (+1), volcano `meta.json` `"order"` (= new wantDemos) |
| gallery count | `internal/wasbas/AGENTS.md:11` | the same number (+1) |
| chapter number | `ls documentation/wasbas-manual/en/` | the file name and the `manual.json` entry |

### 12.5 Maths rule (D13)

- `particles.bas` and every `.bas` file of the volcano demo pass both commands below. Each must print nothing:

  ```bash
  grep -nEi "^[^']*\b(sin|cos|tan|atn|exp|log|rnd|randomize|timer)\b" internal/wasbas/prelude/particles.bas
  grep -nE "^[^']*\^" internal/wasbas/prelude/particles.bas
  ```

- The same commands run over `internal/wasbas/examples/volcano/*.bas`. The demo may use `^` only with integer literal exponents; in that case the reviewer checks each hit of the second command.
- The header comment of `particles.bas` must not trip the first command. Write, for example, "no host trigonometry, logarithms or exponentials, and no global random generator".
- Code may use `+ - * /`, `Sqr`, `Int`, `Fix`, `CInt`, `CLng`, `Abs`, `Min`, `Max`, comparisons, and Integer or Long `Mod` and `\`.

### 12.6 Lean testing

- Run only the checks of §10. Add no stress, fuzz, property or benchmark suites.
- Measure once, in P2-8. A temporary harness lives outside the repo, or is a gated `_test.go` file deleted before the commit, and the numbers go to `C:/disposable/wasbas/particles2d/MEASURE.md`.
- Fix inside the same task every existing test that the task breaks, and name the test and the reason.

## 13. Task list and batches

| ID | Title | Main files | Depends on |
|---|---|---|---|
| P1-1 | CallerLines refactor: flag, sema copy, `$pre_ustmt`, `noteCallerLine`, threads migration (no behaviour change) | prelude.go, sema/modules.go, sema/prelude.go, lower/callerlines.go, lower.go, threads.go, members.go | — |
| P1-2 | `stmtVal` returns `$pre_ustmt` in CallerLines modules, plus the audit table | lower/ssa.go | P1-1 |
| P1-3 | Row `wb_gfx.draw_particle`, the `host_test` pin, the headless `def`, the Node check | host/registry_particles.go, registry.go, host_test.go, gfx2d.js, test-media-unit.mjs | — (clean shared files) |
| P1-4 | Intrinsic `__PartDraw` (sema plus lower) | sema/prelude.go, lower/particle_intrinsics.go, lower/intrinsics.go | P1-1, P1-3 |
| P1-5 | `Media.DrawParticle` and the `mediaCall` branch | host/media.go, interp/media.go | P1-3 |
| P1-6 | `R.particleMask`; WebGL2 dot and streak textures; `begin` blend override | gfx2d.js, gfx-webgl.js | — |
| P1-7 | Canvas2D internals: lazy masks, tint cache with LRU and invalidation, `styleDirty` and `restyle` | gfx2d.js | P1-3, P1-6 |
| P1-8 | `particle` on both devices, the device call in the `def`, the 23 → 24 pin | gfx2d.js, gfx-webgl.js, test-runtime-unit.mjs | P1-3, P1-6, P1-7 |
| P2-1 | Skeleton: all sections, constants, classes, the world constructor, every stub; register the module; `uses["particles"]` | particles.bas, prelude.go, prelude_test.go | P1 complete |
| P2-2 | Handles, limits and errors; emitter constructor and defaults; `CreateParticles`, `FreeParticles`, `ParticleCount` | particles.bas | P2-1 |
| P2-3 | RNG and polynomials (`__PtRnd`, `__PtRndS`, `__PtSinCos`, `__PtAtan2`) | particles.bas | P2-2 |
| P2-4 | Spawning: `__PtSpawn`, `__PtBurst`, `__PtEmitRate`, Rate, Motion, Shape, Spin, Position, Burst, BurstAt | particles.bas | P2-3 |
| P2-5 | Update step: `__PtStep` with hook calls, kill pass and compaction; `UpdateParticles`; `ParticleDrag` | particles.bas | P2-4 |
| P2-6 | Look table, blend, frames and draw: `__PtLut`, Look, Fade, Blend, Frames, `DrawParticles`, `__PtDraw` | particles.bas | P2-5 |
| P2-7 | `particle_` prefix, `particle_basics`, the both-device browser check | conformance.go, testdata, two internal/server test files | P2-6 (clean conformance.go) |
| P2-8 | The one measurement: 20k particles in Chrome on WebGL2, and the L1 steps | outside the repo | P2-7 |
| P3-1 | Zones: the 7 zone procedures, `__PtZones` | particles.bas | P2-8 |
| P3-2 | Collision: `ParticleCollide`, `__PtCollide` | particles.bas | P3-1 |
| P3-3 | Sub-emitters: `ParticleOnDeath`, `ParticleOnHit`, `__PtDied`, `__PtQueue`, `__PtRunEvents` | particles.bas | P3-2 |
| P3-4 | Presets: `ParticlePreset` and its table (spec §4.1) | particles.bas | P3-3 |
| P3-5 | `particle_world` and `particle_presets` | testdata | P3-4 |
| P4-1 | Chapter `54-particles.md` and `manual.json` | documentation | P3-5 |
| P4-2 | 28 reference entries | documentation/…/ref/*.md | P4-1 |
| P4-3 | F1 topic `particles` and the `TestTopics` pin | reference/topics_lang.go, reference_test.go | P4-2 |
| P4-4 | `wasbas.md` and the AGENTS.md prelude line | documentation/wasbas.md, AGENTS.md | P4-3, P5-1 |
| P4-5 | Handbook build (`--no-pdf`, then the full PDF build once); commit `ui/wasbas-manual/**` | generated | P4-4, P5-6 (D16) |
| P5-1 | Scene art (sky, moon, stars, island, sea and glow, camera pan); ship the demo (meta, `expect.json` frames, goldens, galleryIDs, wantDemos, AGENTS.md count, zip) | examples/volcano/*, examples_test.go, AGENTS.md, gallery.zip | P3-5 (clean shared files) |
| P5-2 | Effect wiring: smoke plus a gusting wind; lava fountain (fire, embers, 4-frame blob sheet bouncing and sticking on slope walls); rain plus OnHit splash; firework chain with inherit; fireflies around a lantern attractor plus a mouse repeller | effects.bas, goldens, zip | P5-1 |
| P5-3 | Interaction and HUD: click or F firework, Space eruption plus camera shake, D storm ×4 (about 20k), HUD after `CameraOff` with `ParticleCount` and fps, prewarm 48 steps of 0.1 s | main.bas, goldens, zip | P5-2 |
| P5-4 | Final headless script (F and Space key events), budget ≤ 80M steps, `max_steps`, `npm run test:wasbas` | expect.json, goldens, zip | P5-3 |
| P5-5 | Shot harness (gated by `AURAGO_RUN_BROWSER_SMOKE=1` and `WASBAS_SHOTS_DIR`; webgl2 and 2d; calm, eruption, firework, storm) plus review round 1 and fixes | internal/server/wasbas_volcano_browser_test.go, demo files | P5-4 |
| P5-6 | Review round 2 and fixes (only when round 1 left findings), re-golden plus zip | demo files | P5-5 |

**Batches.** "∥" means the tasks run in parallel. They touch disjoint files, and only one task per batch changes Go code.

| Batch | Tasks |
|---|---|
| B1 | P1-1 ∥ P1-6 |
| B2 | P1-2 |
| B3 | P1-3 |
| B4 | P1-4 ∥ P1-7 |
| B5 | P1-5 ∥ P1-8, then the P1 exit check (§10.1 rows P1-1 to P1-8 together) |
| B6–B11 | P2-1, P2-2, P2-3, P2-4, P2-5, P2-6 (serial: one file) |
| B12 | P2-7, then `npm run test:wasbas` |
| B13 | P2-8 (before P3, because the measurement must compile a stable `particles.bas`) |
| B14–B18 | P3-1, P3-2, P3-3, P3-4, P3-5 (serial), then `npm run test:wasbas` |
| B19 | P4-1 ∥ P5-1 |
| B20 | P4-2 ∥ P5-2 |
| B21 | P4-3 ∥ P5-3 |
| B22 | P4-4 ∥ P5-4 |
| B23 | P5-5 |
| B24 | P5-6 (skipped when round 1 has no findings) |
| B25 | P4-5, then the final exit check: `go test ./internal/wasbas/prelude/... ./internal/wasbas/host/... ./internal/wasbas/interp/... ./internal/wasbas/lower/... ./internal/wasbas/sema/... ./internal/wasbas/conformance/... ./internal/wasbas/examples/... ./internal/wasbas/reference/... ./internal/wasbas/manual/... -count=1`, `npm run test:wasbas`, and the browser test of §10.4 |

- P4 and P5 run only after P3 is complete.
- If P5 has to fix the engine, it does so in its current task. It re-runs the `particle_` conformance cases, regenerates any `.out` file that changes, and says so in the commit message.
- P4 re-runs a failed handbook test once when the failure points into `particles.bas`.

## 14. Risks and how the plans handle them

| Risk (spec §10 and found in planning) | Handling |
|---|---|
| CallerLines touches the lowering of every prelude error path | P1-1 changes no behaviour; P1-2 alone changes `stmtVal`. The audit table is in §3. Thread, parallel and `exc_line_prelude` cases run at all levels; IR goldens unchanged; `particle_basics` checks `e.Line` |
| Non-constant stmt operands on checks are new to the optimizer | Backends already read the operand as a value (D17). The threads prelude has many checks, so the `thread_` and `parallel_` cases cover GVN and inlining at L1 and L2. On doubt, run `WASBAS_PASS_DIFF=1 go test ./internal/wasbas/conformance/... -run '(?i)TestPassDifferential' -count=1` once |
| Cross-engine drift | Exact maths only, enforced by the §12.5 greps. Conformance runs in Go (L0, L1, L2) and in Node (`npm run test:wasbas`). The demo golden is replayed in Node |
| Error 7 uncatchable from prelude constants | `__PtFail(n)` (D3); `particle_basics` catches error 7 |
| Prelude warnings fail compilation | §8.9 rules; every P2 and P3 task runs the prelude tests |
| L1 step budget of the demo | P2-8 measured about 180 steps per live particle and frame (the spec assumed about 70). A 125-frame golden, a coarse prewarm and the P5-4 knobs keep N ≤ 80M and `max_steps` ≤ 120M |
| Canvas2D speed | Accepted. The tint cache bounds the cost; the demo is tuned for WebGL2; the chapter says so |
| Wall tunnelling | dt cap 0.1. The chapter recommends walls of at least 10 px |
| Concurrent speech session | D12 waits on single lines; `commit-hunks.mjs` for separable files; live-state literals (§12.4); foreign-clean preconditions for `gallery.zip` and `ui/wasbas-manual/**` |
| Threads error lines change | Accepted (D5); documented by P4-4 |
| `max` parameter name | Checked in P2-1, with fallback `maxCount` (§9) |
| Handbook PDF build is slow and generated outputs are shared | One full build in P4-5, last (D16) |

## 15. Brief for the part writers

You write one part plan. You can only read files. The coordinator saves your text and applies it step by step, so these format rules are strict.

- **Inputs.** Read this file in full; it is binding, so never rename, retype or reinterpret anything it defines. Then read the spec, and every real file you modify or call. Confirm every line number against the file. Base Old texts for earlier tasks on the state after the earlier batches of §13. For P3, the Old texts of the hooks and public stubs are exactly the stub texts of §8.7.
- **Header.** Start with exactly this, with nothing before it:

  ```
  # WasBas 2D particles — Part N: <name>

  > **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

  **Goal:** …
  **Architecture:** …
  **Tech Stack:** …
  **Files:** (every file this part creates or modifies, with one line of purpose)
  ---
  ```

- **Part 0 change requests.** Next comes `## Part 0 change requests`, giving the exact change, the evidence (file:line) and the reason, or "None". Write the plan as if each request were accepted.
- **Tasks.** Each task is `### Task P<n>-<k>: <title>`, then `**Files:**` (Create, Modify and Test lines), then steps written as `- [ ] **Step N: <title>**`.
- **New file:** a line `` File: `relative/path` ``, directly followed by one fenced block with the complete content. No placeholders and no "…".
- **Edit:** a line `` Edit: `relative/path` ``, then `Old:` with a fenced block holding exact current text that occurs exactly once, then `New:` with the replacement. Copy Old texts byte-exact.
- **Commands** go in fenced `bash` blocks, each followed by `Expected:` and the expected result.
- **Generate steps:** goldens, `.out` files, `gallery.zip` and the handbook build. Each stands in its own block, and the step title starts with "Generate". Each lists a review checklist: deterministic output (run twice, same SHA-256 where possible) and no foreign paths changed.
- **Impact steps** go before any step that edits an existing Go or JS symbol (§12.3).
- **Live-state check steps** go before every literal of §12.4.
- **Commit step:** every task ends with the `detect-changes` command and a `commit-paths.sh` or `commit-hunks.mjs` line that names every path explicitly. Generated sets may use a path-scoped expansion, such as `$(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)`. Out-of-repo files never appear in a commit line.
- **Order inside a task:** test first and see it fail where that is possible, then the implementation, then the test passing, then the commit.
- **Content:**
  - Complete, gofmt-clean Go.
  - Classic-script runtime JS in the `(function () { 'use strict'; … })();` style.
  - ES modules under `scripts/`.
  - Standard library only.
  - English identifiers and comments; the de text of `meta.json` is German.
  - Runtime JS files stay under 1,100 lines (gfx2d.js is at 792, gfx-webgl.js at 872). Go files stay under about 800 lines.
  - Write "minimal tests" in each task and keep to §10.

---

## 16. Coordinator decisions after the part review (2026-12-21)

Applied errata:

- E1, Part 3: section banners 11-14 use P2-1's dash form `' ---- N. ... ----` (CR1 rejected). Old blocks, greps and expectations are fixed (backup `3-package.before-e1.md`).
- E2, Part 2 l.587: `max` is verified as a parameter name by a probe (`go run ./cmd/wasbas-dev run`). The function body must not call `Max()`, and there is no maxCount fallback.

Accepted (engine review, reader-agent):

- Part 0 D5: threads prelude errors report the user's line. Plus the PART1-NOTES detail: inside a thread worker, errors before any user call report statement 0; errors in `ThreadBase.__Start` report the previous user call (no fix now; P4 documents it).
- P1 change requests: `applyStyle` clears `styleDirty` and smoothing; `restyle()` is called only in `world()` and `sprite()`; the tint cache is a 256-entry LRU plus an 8M-texel cap with canvas reuse; device method names are `pw`, `ph` (order unchanged); extra raycores run in P1-2 (the only demo with the threads prelude).
- P2 notes: `Dim fx = ...` in the §10.4 example; `UpdateParticles(-2)`; an extra `FrameCount(77)` error case in `particle_basics`; `ParticleShape` height defaults to width for circle and ring; life is clamped to at least 0.001 s; the atan2 approximation is a Taylor series, not minimax; `spinOn = Not align`; `particles.bas` is about 1,380 lines (the 1,300 target is soft).
- P3 change requests: CR2 zone liveness; CR3 inherit uses the post-bounce velocity (P4 documents it); CR4 count 0 removes a link without a target check; `lifeSpread` is a fraction; rain and snow width is 1.3 x ScreenWidth x scale (Go and Node headless width are both 640).

Part 4 review (reader-agent): no blocker; every printed example output was verified against the P2 and P3 logic.

- E3, Part 4 errata 1-13 handed to maker-agent: rate overflow is dropped (no backlog); OnHit inherit uses the velocity after the contact; `ParticleFrames` loops 0 keeps frames; no fix-and-repeat picture loops (report instead); rt5 for a dead target only when count > 0; burst particles collide in their first update; a fourth generation; "fixed 1/60 s"; TestTopics message 40 becomes 41; rune count before the commit; `wasbas.md` count 4; restore assume-unchanged; whole-line Olds.
- P4 waits for the speech session: `reference_test.go`, `topics_lang.go` and `28-sound.md` are dirty (foreign) now.
- TestFresh is red from P4-1 to P4-5 (stale PDF until the full build). This is accepted; consider deferring the P4-1 and P4-2 commits.

Part 5 review (reader-agent): no blocker by static reading (BASIC is not compiled; P5-1 Step 10 is the first compile gate).

- E4, Part 5 errata:
  - Drop the rain OnDeath splash (dead code: the beach ground kills every drop by collision, and a kill suppresses OnDeath), the "sea" wording for the splashes and knob 3.
  - Measure the L1 budget after P5-2 and pre-apply knob 1 above 50M.
  - Counts are 28 effects and 32 emitters.
  - The lever text says "2 places".
  - Note maxDemoSteps 120M against the plan's stricter 90M.
  - Add a python check in P5-1 Step 1.
  - Storm ceiling is about 18k (read the HUD; SwiftShader timing).
  - Test runs go to test-agent.
  - Compile-error fixes are bounded to one debug-agent attempt, then report.
- E5, Part 5 step budget, after the P2-8 measurement (replaces the L1 and 90M points of E4):
  - The planned demo would log about 92M L1 steps; the old knobs 1 and 2 reach only about 71M.
  - Budget: N ≤ 80M, `max_steps` ≤ 120M (`maxDemoSteps`).
  - Golden: 125 frames, F at frame 1, Space at frame 95. Prewarm: 48 steps of 0.1 s.
  - Knobs, only in P5-4: additive rain, prewarm 24, `RAIN_BASE` 360. P5-2 and P5-3 tune nothing.
- Accepted residual risk: the storm, slow-motion, lightning and mouse paths run only in the gated P5-5 shots, not in the goldens.

Open for the user at the execution go:

- GitNexus impact will likely report HIGH or CRITICAL for `callFunc`, `lowerer`, `run`, `stmtVal` (P1-1, P1-2) and `Modules` (P2-1). Part 0 §12.3 stops the executor. Precedent P6: the user rule "WasBas-intern weiter" (log and pass when all real callers are WasBas-internal). Ask for the same rule.
- Sequencing with the speech session (same-line edits in `registry.go`, `host_test.go`, `examples_test.go`, `conformance.go`, `gallery.zip`).
