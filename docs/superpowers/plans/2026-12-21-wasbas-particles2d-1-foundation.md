# WasBas 2D particles — Part 1: Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build everything the BASIC engine of Part 2 stands on. Part 1 itself adds no engine code:
- **CallerLines:** a generalized prelude flag. With it, every runtime error raised inside `threads` (and, from P2-1 on, `particles`) reports the user statement that called into the module. Covers Part 0 contract A, D4, D5 and D17.
- **The host row:** `wb_gfx.draw_particle` at index 362, ErrCode, Phase 7, with its Go model, the interpreter branch and the JS def. Covers contracts C, D and E §7.1.
- **The intrinsic:** `__PartDraw(image, x, y, angle, size, frame, rgb, alpha, blend)`, which lowers to that row. Covers contract B.
- **The device method `particle`** on both runtime devices (contract E §7.2–§7.5):
  - WebGL2 gets built-in dot and streak textures and a per-draw blend through `begin`.
  - Canvas2D gets lazily created masks, a tint cache that has an LRU and is invalidated on image changes, and a style restore.

**Architecture:**
- **Lowering.** `lower/callerlines.go` owns one global, `$pre_ustmt`.
  - `callFunc` stores the calling statement before every user call into a CallerLines module.
  - From P1-2 on, `stmtVal()` returns that global inside such a module. Every error path follows automatically: raises, checks, `raiseTo`, and the Stmt arguments of builtins and host rows.
  - The threads-only `$par_ustmt` and `noteThreadCall` are removed. `__ParWait` and `__ParRaise` read `$pre_ustmt`.
- **The row** lives in `host/registry_particles.go`, appended as the last part of `Registry`.
  - The Go interpreter claims the row first in `mediaCall` and validates it in `Media.DrawParticle`.
  - In JS, `gfx2d.js` validates and computes the final alpha and the world width and height, then calls `dev.particle(...)`. Headless (no device), it only validates.
- **Devices.**
  - `R.particleMask(kind)` is a pure mask builder that both devices share.
  - WebGL2 tints with the vertex colour, and the blend override keeps a particle run in one batch.
  - Canvas2D draws a cached tinted copy with one `setTransform` plus one `drawImage`. A `styleDirty` flag makes the next ordinary draw put the program's alpha, blend and smoothing back.

**Tech Stack:**
- Go standard library: `internal/wasbas` prelude, sema, lower, host and interp.
- Classic-script runtime JS: `ui/js/wasbas/runtime/gfx2d.js` and `gfx-webgl.js`.
- Node ESM checks: `scripts/wasbas/test-media-unit.mjs` and `test-runtime-unit.mjs`.
- The GitNexus CLI, `C:/disposable/wasbas/commit-paths.sh` and `commit-hunks.mjs`.

**Files:**
- Create `internal/wasbas/lower/callerlines.go`: `callerLines`, `declareCallerLines`, `inCallerLines`, `noteCallerLine` (P1-1).
- Modify `internal/wasbas/prelude/prelude.go`: `Module.CallerLines`; the threads entry is flagged (P1-1).
- Modify `internal/wasbas/sema/modules.go`: `Module.CallerLines` (P1-1).
- Modify `internal/wasbas/sema/prelude.go`: copy the flag (P1-1); the `__partdraw` table entry and its argument case (P1-4).
- Modify `internal/wasbas/lower/lower.go`: the `lowerer.cl` field and the `declareCallerLines()` call (P1-1).
- Modify `internal/wasbas/lower/threads.go`: drop `thrState.ustmt`, `thrState.mod` and `noteThreadCall`; `__ParWait` and `parRaise` read `$pre_ustmt` (P1-1).
- Modify `internal/wasbas/lower/members.go`: `callFunc` calls `noteCallerLine` (P1-1).
- Modify `internal/wasbas/lower/ssa.go`: `stmtVal` inside CallerLines modules (P1-2).
- Create `internal/wasbas/host/registry_particles.go`: `IdxDrawParticle`, `particleImports` (P1-3).
- Modify `internal/wasbas/host/registry.go`: append `particleImports` (P1-3).
- Modify `internal/wasbas/host/host_test.go`: the row-count pin 363 and the `IdxDrawParticle` pin (P1-3).
- Modify `ui/js/wasbas/runtime/gfx2d.js`:
  - `R.particleMask` (P1-6);
  - the headless `def('draw_particle', …)` (P1-3);
  - the Canvas2D internals (P1-7);
  - the device call in the def and the Canvas2D `particle` method (P1-8).
- Modify `scripts/wasbas/test-media-unit.mjs`: the headless `draw_particle` check (P1-3).
- Create `internal/wasbas/lower/particle_intrinsics.go`: `partIntrinsic` (P1-4).
- Modify `internal/wasbas/lower/intrinsics.go`: the `__partdraw` dispatch (P1-4).
- Modify `internal/wasbas/host/media.go`: `Media.DrawParticle` (P1-5).
- Modify `internal/wasbas/interp/media.go`: the `IdxDrawParticle` branch at the top of `mediaCall` (P1-5).
- Modify `ui/js/wasbas/runtime/gfx-webgl.js`: dot and streak textures and the `begin` blend override (P1-6); the WebGL2 `particle` method (P1-8).
- Modify `scripts/wasbas/test-runtime-unit.mjs`: the device method pin goes from 23 to 24, edited in place with no new lines (P1-8).

---

## Part 0 change requests

1. **The Canvas2D style restore lives in `applyStyle` itself (§7.5, P1-7).**
   - **Change.** `applyStyle()` sets the program's alpha, blend and line width, sets `ctx.imageSmoothingEnabled = false` and clears `styleDirty`. `restyle()` is only `if (styleDirty) applyStyle();`.
   - **Evidence.** `style()` (`gfx2d.js:508-513`, reached from SetAlpha, SetBlend and LineWidth) and `resize()` (`:489-507`) call `applyStyle()` directly. If the flag stayed set after them, the next particle would trust its cached alpha, blend and smoothing while the context holds the program's style. It would then draw with the wrong alpha, and smoothing could stay on for a later sprite.
   - **Reason.** There is then one place that restores the program's style, and the particle's "set only on change" cache is always honest.
2. **The restyle audit result (§7.5, P1-7).**
   - **Change.** `restyle()` is called at the top of `world()` and in `sprite()` only.
   - **Evidence.** `sprite` (`gfx2d.js:671-680`) is the only drawing method that does not call `world()`. The others already do: `spriteQuad` (`:646`), `drawImage` (`:599`), `drawImageRect` (`:604`), `text` (`:568`), `polygon` (`:609`) and `pset`, `line`, `rect`, `ellipse`, `triangle`. `clear` (`:519-527`) sets its own alpha and composite inside `save`/`restore`, and `present` draws on the view context.
   - **Reason.** Part 0 listed `spriteQuad`, `drawImage`, `drawImageRect`, `text` and `polygon` as methods without `world()`; the code shows otherwise.
3. **A texel cap for the tint cache, and no separate scratch canvas (§7.5, P1-7).**
   - **Change.**
     - The cache holds at most 256 entries and at most `TINT_TEXELS` = 8 M texels, the bound of the WebGL glyph cache (`gfx-webgl.js:37-38`).
     - An evicted canvas is reused for the new entry, so no extra scratch canvas is created.
   - **Evidence.** An image frame can be 2048 × 2048 (`gfx2d.js:18`). 256 tinted copies of such a frame would hold 4 GiB.
   - **Reason.** Bounded memory at no cost for the common small masks.
4. **One existing-test run in the P1-2 risk check (§3 risk check).**
   - **Change.** P1-2 also runs `TestDemos/all/raycores` once.
   - **Evidence.** raycores is the only gallery demo that includes the threads prelude (`examples/raycores/main.bas` and `shade.bas` use `Parallel For`). After P1-2 the check ops of the threads prelude read `$pre_ustmt`, one IR value more per check, and the demo's `max_steps` is 100,000,000 (`raycores/expect.json`).
   - **Reason.** A step-budget or golden change shows at the task that causes it, not only at B25. No test is added.

## Conventions for every task (Part 0 §12)

- **Shell.** Every bash block runs in Git Bash and starts with `cd /c/Users/Andi/Documents/repo/AuraGo &&`. Use package-scoped Go commands only, never `go build ./...` or `go test ./...`. Do not override `GOCACHE` or `GOTMPDIR`.
- **Agents.** maker-agent makes the edits, test-agent runs the tests and debug-agent handles failures. Run one combined review per batch.
- **Shared checkout.** Each task's first step checks `git status --short` on its files. A foreign change in `registry.go` or `host_test.go` stops P1-3 (D12).
- **Failures.** A test failing in a file the task did not touch: wait 60 s, re-run once, then report.
- **Impact.** Copy the `risk` line of each impact run verbatim into the task report.
  - HIGH or CRITICAL: stop the task and report to the coordinator.
  - UNKNOWN: confirm with the scoped `git grep` named in the step.
- **Commits.**
  - `commit-paths.sh` exit 1 means a race: retry after 10 s, up to six times.
  - On `index.lock`, wait and retry; never delete the lock.
  - Never push.

**Batches (Part 0 §13):** B1 P1-1 ∥ P1-6 · B2 P1-2 · B3 P1-3 · B4 P1-4 ∥ P1-7 · B5 P1-5 ∥ P1-8, then the P1 exit check at the end of this plan.

---

### Task P1-1: CallerLines refactor: flag, sema copy, `$pre_ustmt`, `noteCallerLine`, threads migration (no behaviour change)

**Files:**
- Create: `internal/wasbas/lower/callerlines.go`
- Modify: `internal/wasbas/prelude/prelude.go`
- Modify: `internal/wasbas/sema/modules.go`
- Modify: `internal/wasbas/sema/prelude.go`
- Modify: `internal/wasbas/lower/lower.go`
- Modify: `internal/wasbas/lower/threads.go`
- Modify: `internal/wasbas/lower/members.go`
- Test: the existing `lower`, `opt`, `sema` and `prelude` package tests, and the conformance cases `thread_*`, `parallel_*` and `exc_line_prelude`

Minimal tests: no new test.
- P1-1 changes no behaviour (Part 0 §3). The global changes its name and is created at the same slot. The threads module gets the flag, but `stmtVal` stays constant until P1-2.
- The existing tests prove the refactor: the IR goldens, `TestThreadLowering` (`lower/threads_test.go:14-41`) and the 16 thread, parallel and prelude-line conformance cases.

- [ ] **Step 1: Check the shared checkout**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/prelude/prelude.go internal/wasbas/sema/modules.go internal/wasbas/sema/prelude.go internal/wasbas/lower/lower.go internal/wasbas/lower/threads.go internal/wasbas/lower/members.go && test ! -e internal/wasbas/lower/callerlines.go && echo free
```
Expected: `free` and no status line.
- If `internal/wasbas/prelude/prelude.go` shows ` M` (the speech session may hold entries on other lines, Part 0 §2.3), go on and use the `commit-hunks.mjs` variant in Step 11.
- If any other listed file shows a change, stop and report.

- [ ] **Step 2: Impact checks**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && for s in noteThreadCall callFunc declareThreads parRaise parIntrinsic thrState lowerer run preludeModules Modules Module; do echo "== $s"; node .gitnexus/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: one result per symbol. Copy each `risk` line verbatim into the report.
- **Ambiguous names.** For `run`, `Modules` and `Module`, judge only the candidates in `lower/lower.go`, `prelude/prelude.go`, and `prelude/prelude.go` plus `sema/modules.go`.
- **Likely HIGH or CRITICAL.** `callFunc`, `lowerer` and `run` are hubs of the lowerer, so HIGH or CRITICAL is likely. Then stop and report with the risk lines. The `callFunc` edit swaps one helper call for an equivalent one (same condition, same store). Part 0 §14 already lists the lowering risk with its mitigations. The coordinator decides.
- **UNKNOWN.** Confirm with `git grep -n "<symbol>" -- internal/wasbas/lower internal/wasbas/sema internal/wasbas/prelude`. The expected callers are:
  - `noteThreadCall`: `members.go:22`;
  - `declareThreads`: `lower.go:151`;
  - `parRaise`: `threads.go:429`;
  - `parIntrinsic`: `intrinsics.go:113`;
  - `preludeModules`: sema;
  - `Modules`: `sema/prelude.go:51` and the prelude tests.

- [ ] **Step 3: Add the flag to `prelude.Module` and flag `threads`**

Edit: `internal/wasbas/prelude/prelude.go`
Old:
```go
type Module struct {
	Name  string
	Path  string
	Text  string
	Names []string
	AnyQB bool   // include the module whenever a user file is QB (P4b-20)
	Need  uint32 // include the module when some user file's QBNeeds has one of these ast.QBNeed bits (P4c)
}
```
New:
```go
type Module struct {
	Name        string
	Path        string
	Text        string
	Names       []string
	AnyQB       bool   // include the module whenever a user file is QB (P4b-20)
	Need        uint32 // include the module when some user file's QBNeeds has one of these ast.QBNeed bits (P4c)
	CallerLines bool   // errors raised in the module report the user statement that called into it (particles design 3.4)
}
```

Edit: `internal/wasbas/prelude/prelude.go`
Old:
```go
		{Name: "threads", Path: "@prelude/threads.bas", Text: threadsText, Names: []string{"ThreadBase", "Thread", "ThreadError", "Channel", "WaitAll", "WaitAny", "CpuCount", "UseCores"}},
```
New:
```go
		{Name: "threads", Path: "@prelude/threads.bas", Text: threadsText, Names: []string{"ThreadBase", "Thread", "ThreadError", "Channel", "WaitAll", "WaitAny", "CpuCount", "UseCores"}, CallerLines: true},
```

- [ ] **Step 4: Add the flag to `sema.Module` and copy it for prelude modules**

Edit: `internal/wasbas/sema/modules.go`
Old:
```go
	// Dialect is the file's dialect; Explicit is a QB file's own Option
	// Explicit (modern files: the program's); OptionBase is 0 or 1 (P4b).
	Dialect    source.Dialect
	Explicit   bool
	OptionBase int
```
New:
```go
	// Dialect is the file's dialect; Explicit is a QB file's own Option
	// Explicit (modern files: the program's); OptionBase is 0 or 1 (P4b).
	Dialect     source.Dialect
	Explicit    bool
	OptionBase  int
	CallerLines bool // a prelude module whose errors report the calling user statement (prelude.Module.CallerLines)
```

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
		m := &Module{Name: pm.Name, Key: preludeKey + pm.Name, Prefix: "@" + pm.Name, Path: pm.Path, File: f}
```
New:
```go
		m := &Module{Name: pm.Name, Key: preludeKey + pm.Name, Prefix: "@" + pm.Name, Path: pm.Path, File: f, CallerLines: pm.CallerLines}
```

- [ ] **Step 5: Create the CallerLines part of the lowerer**

File: `internal/wasbas/lower/callerlines.go`
```go
package lower

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
)

// CallerLines (particles Part 0 contract A, particles design section 3.4). A prelude module whose
// prelude.Module.CallerLines is set (threads, particles) reports the runtime errors raised in its code
// at the statement of the last user call into a CallerLines module. Every such call stores its
// statement id in $pre_ustmt, and the error paths inside the module report that global. Statement
// marks and debugger lines stay those of the module.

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

- [ ] **Step 6: Add the lowerer field and call `declareCallerLines` before `declareThreads`**

The global is created where `$par_ustmt` was created (`threads.go:65`). Nothing between `declareLambdas` and that line adds a global (`threads.go:48-64`), so threads programs keep their global order.

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	cdc      *codecState // thread copy codec globals, nil until first use
	thr      *thrState   // thread state, nil unless the threads prelude is part of the program
```
New:
```go
	cdc      *codecState  // thread copy codec globals, nil until first use
	thr      *thrState    // thread state, nil unless the threads prelude is part of the program
	cl       *callerLines // CallerLines state, nil unless a CallerLines prelude module is included
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	l.declareLambdas()
	l.declareThreads()
```
New:
```go
	l.declareLambdas()
	l.declareCallerLines()
	l.declareThreads()
```

- [ ] **Step 7: Migrate the threads state to `$pre_ustmt`**

Edit: `internal/wasbas/lower/threads.go`
Old:
```go
// thrState is the thread part of the lowerer; it exists when the program includes the threads
// prelude module.
type thrState struct {
	// ustmt is $par_ustmt: the statement of the last user call into the threads prelude, so a
	// ThreadError raised there points at the user's statement (plan C9, "at the reading
	// statement").
	ustmt *ir.Global
	// mod holds the IR functions of the threads prelude procedures.
	mod map[*ir.Func]bool
	// pump is __ParPump when the program starts threads, else nil.
```
New:
```go
// thrState is the thread part of the lowerer; it exists when the program includes the threads
// prelude module. The statement of the last user call into the module is $pre_ustmt of
// callerLines (callerlines.go).
type thrState struct {
	// pump is __ParPump when the program starts threads, else nil.
```

Edit: `internal/wasbas/lower/threads.go`
Old:
```go
// declareThreads makes the thread state after every procedure has its IR function.
func (l *lowerer) declareThreads() {
	if !l.hasPrelude("threads") {
		return
	}
	t := &thrState{mod: map[*ir.Func]bool{}, types: map[int]*types.ClassType{}, filled: map[string]bool{}}
	for _, p := range l.prog.Procs {
		if p.Role != sema.RoleLambda && inThreadsModule(p.Module) {
			if f := l.funcs[p]; f != nil {
				t.mod[f] = true
			}
		}
	}
	for _, ct := range l.prog.Classes {
		if ct.IRName() == "@threads.ThreadError" {
			t.errClass = ct
		}
	}
	t.ustmt = l.m.AddGlobal("$par_ustmt", ir.I32)
	if l.prog.Threads {
```
New:
```go
// declareThreads makes the thread state after every procedure has its IR function. It runs right
// after declareCallerLines, which owns the user statement global of the module ($pre_ustmt).
func (l *lowerer) declareThreads() {
	if !l.hasPrelude("threads") {
		return
	}
	t := &thrState{types: map[int]*types.ClassType{}, filled: map[string]bool{}}
	for _, ct := range l.prog.Classes {
		if ct.IRName() == "@threads.ThreadError" {
			t.errClass = ct
		}
	}
	if l.prog.Threads {
```

Edit: `internal/wasbas/lower/threads.go`
Old:
```go
// noteThreadCall records the statement of a user call into the threads prelude.
func (fs *fnState) noteThreadCall(f *ir.Func) {
	if t := fs.l.thr; t != nil && fs.proc != nil && t.mod[f] && !fs.inThreads() {
		fs.gset(t.ustmt, fs.stmtVal())
	}
}

// pumpAfter emits the pump hook after the host call name (threads design section 4.7): Sleep,
```
New:
```go
// pumpAfter emits the pump hook after the host call name (threads design section 4.7): Sleep,
```

Edit: `internal/wasbas/lower/threads.go`
Old:
```go
		fs.host("wb_par.wait", arg(0, types.TInteger), fs.gget(fs.l.thr.ustmt))
```
New:
```go
		fs.host("wb_par.wait", arg(0, types.TInteger), fs.gget(fs.l.cl.ustmt))
```

Edit: `internal/wasbas/lower/threads.go`
Old:
```go
// parRaise is __ParRaise(num, stmt, msg) (plan C9): a stmt of -1 stands for the statement of
// the last user call into the threads prelude. A catchable program raises a ThreadError; any
// other program stops with the error, with the message for a user exception (1000).
func (fs *fnState) parRaise(num, stmt, msg *ir.Value) {
	t := fs.l.thr
	st := fs.v(ir.OpSelect, ir.I32, fs.v(ir.OpEq, ir.I32, stmt, fs.i32(-1)), fs.gget(t.ustmt), stmt)
```
New:
```go
// parRaise is __ParRaise(num, stmt, msg) (plan C9): a stmt of -1 stands for the statement of
// the last user call into the threads prelude ($pre_ustmt, callerlines.go). A catchable program
// raises a ThreadError; any other program stops with the error, with the message for a user
// exception (1000).
func (fs *fnState) parRaise(num, stmt, msg *ir.Value) {
	t := fs.l.thr
	st := fs.v(ir.OpSelect, ir.I32, fs.v(ir.OpEq, ir.I32, stmt, fs.i32(-1)), fs.gget(fs.l.cl.ustmt), stmt)
```

`t` is still needed for `t.errClass` (`threads.go:444`). `fs.l.cl` is never nil here, because the threads prelude always has procedures. `inThreads` (`:81-83`) stays, because `pumpAfter` uses it.

- [ ] **Step 8: `callFunc` calls `noteCallerLine`**

Edit: `internal/wasbas/lower/members.go`
Old:
```go
	fs.noteThreadCall(f)
```
New:
```go
	fs.noteCallerLine(f)
```

- [ ] **Step 9: Format, build and look for leftovers**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -l internal/wasbas/prelude/prelude.go internal/wasbas/sema/modules.go internal/wasbas/sema/prelude.go internal/wasbas/lower/callerlines.go internal/wasbas/lower/lower.go internal/wasbas/lower/threads.go internal/wasbas/lower/members.go && go build ./internal/wasbas/prelude/ ./internal/wasbas/sema/ ./internal/wasbas/lower/ && git grep -n "noteThreadCall\|par_ustmt\|thr\.ustmt\|t\.mod\[" -- internal/wasbas
```
Expected: no output at all, and exit status 1 from the final `git grep` (no match).

- [ ] **Step 10: Run the lowering tests and the thread and prelude-line cases**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/lower/... ./internal/wasbas/opt/... ./internal/wasbas/sema/... ./internal/wasbas/prelude/... -count=1
```
Expected: every package line starts with `ok` (a `?` for a package without tests), no `FAIL`. The IR goldens in `internal/wasbas/testdata/ir` contain no threads program, so they stay unchanged.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/conformance/... -run '(?i)TestConformance/cases/(thread_|parallel_|exc_line_prelude)' -count=1 -v > /c/disposable/wasbas/particles2d/p1-conformance.log 2>&1; echo "exit $?"; grep -c -- '--- PASS: TestConformance/cases/' /c/disposable/wasbas/particles2d/p1-conformance.log; grep -c -- '--- FAIL' /c/disposable/wasbas/particles2d/p1-conformance.log
```
Expected: `exit 0`, then `16`, then `0`.
- The 16 cases are the 12 `thread_` cases, the 3 `parallel_` cases and `exc_line_prelude`.
- Each finite case runs at L0, L1, L2-IDE chaos 1–3 and L2-Release, and is built for Debug, IDE-Run and Release (`run_test.go:40-47`, `:76-81`).
- Among them: `thread_basic.out` (line 29 from an explicit stmt and line 59 from `-1`), `parallel_for.out` (`failed 11 line 6`), `thread_deadlock.bas` (`expect-error: 81 @ 8`) and `exc_line_prelude.out` (`@prelude/collections.bas`).

- [ ] **Step 11: Detect changes and commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```
Expected: the files of this work it lists are exactly the seven files of this task (other sessions' files may appear). On `partial: true` or `truncated: true`, re-run.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): generalize the threads user line into CallerLines prelude modules" -m "Adds prelude.Module.CallerLines and lower/callerlines.go with the global \$pre_ustmt; threads is flagged and __ParWait and __ParRaise read the new global. No behaviour change (particles Part 0 contract A, D4)." -- internal/wasbas/prelude/prelude.go internal/wasbas/sema/modules.go internal/wasbas/sema/prelude.go internal/wasbas/lower/callerlines.go internal/wasbas/lower/lower.go internal/wasbas/lower/threads.go internal/wasbas/lower/members.go
```
Expected: the `git log --oneline --stat -1` line of the new commit with exactly these 7 files.

Variant, only when Step 1 showed a foreign change in `prelude.go`:
```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node C:/disposable/wasbas/commit-hunks.mjs -m "feat(wasbas): generalize the threads user line into CallerLines prelude modules" --match "CallerLines" --partial internal/wasbas/prelude/prelude.go --whole internal/wasbas/sema/modules.go internal/wasbas/sema/prelude.go internal/wasbas/lower/callerlines.go internal/wasbas/lower/lower.go internal/wasbas/lower/threads.go internal/wasbas/lower/members.go
```
Expected: exit 0 and the new commit. On exit 3, the regex matched no hunk: check the diff of `prelude.go`.

---

### Task P1-2: `stmtVal` returns `$pre_ustmt` in CallerLines modules, plus the audit table

**Files:**
- Modify: `internal/wasbas/lower/ssa.go`
- Test: the existing `lower`, `opt`, `interp` and `codegen` package tests; the conformance cases `thread_*`, `parallel_*` and `exc_line_prelude`; `TestDemos/all/raycores` (change request 4)

Minimal tests: no new test. The new behaviour (errors at the user's line) is pinned first by `particle_basics` in P2-7.
- This task proves that nothing pinned changes: the thread lines that the goldens hold, the prelude-file lines of `exc_line_prelude`, and the IR goldens.
- Behaviour change (D5, accepted): every error raised inside threads prelude code now reports the user's calling statement. P4-4 documents it.

**Audit of every `stmtVal()` use (Part 0 §3, verified with grep against the tree after P1-1):**

| Use (file:line) | What it feeds | Effect inside a CallerLines module |
|---|---|---|
| `ssa.go:366` (`raise`) | stmt operand of `OpRaise`, non-catchable | the user's line (wanted) |
| `exceptions.go:220`, `:227` (`raiseTo`) | stmt of the fatal `OpRaise` (constant 7 or 28) and of `$wb_rterr` | the user's line (wanted) |
| `exceptions.go:180` (`checkOp`) | the trailing stmt operand of the check ops, non-catchable | the user's line (wanted) |
| `expr.go:447`, `:453` | the Stmt argument of rtlib builtins and host Stmt rows (`FrameCount`, `Sqr`) | the user's line (wanted) |
| `arrays.go:104`, `:109`, `codec.go:264` | array size checks (`rt_arr_dim`, `rt_arr_mul`) | the user's line (wanted) |
| `qb_stmts.go:75` | QB `MID$` statement | the user's line; never inside a CallerLines module |
| `trystmt.go:257` | the stmt field of `Throw` | the user's line; neither module uses `Throw` |
| `io.go:54,57`, `qb_files.go:18,34,46,68,123,127,135`, `qb_gosub.go:76`, `media_intrinsics.go:24,32,36`, `ai.go:56,59,67` | READ, QB files, GOSUB, the media and AI intrinsics | unchanged: their modules are not CallerLines |
| `callerlines.go` (`noteCallerLine`) | the stored value | is called only outside CallerLines modules, so the value stays constant |

These stay unchanged: statement marks (`fs.mark`, `ssa.go:314-317`), debugger lines, and the `fs.sid` save and restore in `control.go`, `foreach.go`, `selectswitch.go` and `trystmt.go`.

No use reads `.AuxInt` of the returned value. The backends and passes already treat the operand as a value (D17):
- `codegen/select.go:124-132`, `:254-256`;
- `interp/compile.go:384-421`;
- `lower/unwind.go:145-156` moves it into the raise block, which its block dominates;
- `opt/gvn.go:75,206` ignores it.

- [ ] **Step 1: Check the shared checkout and the audit count**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/lower/ssa.go && git grep -n "stmtVal()" -- internal/wasbas/lower | wc -l && git grep -n "fs.sid)" -- internal/wasbas/lower
```
Expected:
- no status line;
- `29` (28 uses of the table plus the definition);
- one line, `internal/wasbas/lower/ssa.go:312:func (fs *fnState) stmtVal() *ir.Value { return fs.i32(int64(fs.sid)) }`.

Another count means the tree changed since this plan: list the new uses, add them to the report with their effect, and go on only if none reads `.AuxInt`.

- [ ] **Step 2: Impact check**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "stmtVal" --direction upstream --repo .
```
Expected: copy the `risk` line verbatim.
- `stmtVal` feeds every error path of the lowerer, so HIGH or CRITICAL is likely. Then stop and report with the audit table above; the coordinator decides (Part 0 §14, first row).
- On UNKNOWN, confirm with the Step 1 grep, which already lists the callers.

- [ ] **Step 3: Return `$pre_ustmt` inside CallerLines modules**

Edit: `internal/wasbas/lower/ssa.go`
Old:
```go
func (fs *fnState) stmtVal() *ir.Value { return fs.i32(int64(fs.sid)) }
```
New:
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

- [ ] **Step 4: Format and run the package tests (Part 0 §3 risk check)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -l internal/wasbas/lower/ssa.go && go test ./internal/wasbas/lower/... ./internal/wasbas/opt/... ./internal/wasbas/interp/... ./internal/wasbas/codegen/... -count=1
```
Expected: no `gofmt` output; every package line starts with `ok` (or `?`), no `FAIL`.

- [ ] **Step 5: Run the thread and prelude-line cases at all six runs, and confirm the IR goldens**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/conformance/... -run '(?i)TestConformance/cases/(thread_|parallel_|exc_line_prelude)' -count=1 -v > /c/disposable/wasbas/particles2d/p1-conformance.log 2>&1; echo "exit $?"; grep -c -- '--- PASS: TestConformance/cases/' /c/disposable/wasbas/particles2d/p1-conformance.log; grep -c -- '--- FAIL' /c/disposable/wasbas/particles2d/p1-conformance.log; git status --short -- internal/wasbas/testdata/ir
```
Expected: `exit 0`, `16`, `0`, and no status line for `testdata/ir`.
- `exc_line_prelude` still prints `@prelude/collections.bas`, because collections is not CallerLines.
- `thread_basic` still prints lines 29 and 59, and `thread_deadlock` stops with 81 at line 8.

- [ ] **Step 6: Run the one gallery demo that includes the threads prelude (change request 4)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/examples/... -run '(?i)TestDemos/all/raycores' -count=1 -v 2>&1 | grep -E -- '--- (PASS|FAIL): TestDemos/all/raycores|L1: |^(ok|FAIL)'
```
Expected:
- `--- PASS: TestDemos/all/raycores`;
- the log line `L1: <n> steps (limit 100000000), 1 frames`;
- `ok  	aurago/internal/wasbas/examples`.

Write `<n>` into the report. If the package fails to compile because of foreign uncommitted edits in `examples_test.go` (the speech session), wait 60 s, re-run once, then report.

- [ ] **Step 7 (only on doubt): The per-pass differential**

Run this once only if Steps 4–6 left a doubt, for example a failure that a re-run could not reproduce:
```bash
cd /c/Users/Andi/Documents/repo/AuraGo && WASBAS_PASS_DIFF=1 go test ./internal/wasbas/conformance/... -run '(?i)TestPassDifferential/cases/(thread_|parallel_)' -count=1
```
Expected: `ok  	aurago/internal/wasbas/conformance`.

- [ ] **Step 8: Detect changes and commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```
Expected: of this work, only `internal/wasbas/lower/ssa.go` (`stmtVal`).

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): report errors inside CallerLines modules at the calling user line" -m "stmtVal returns \$pre_ustmt inside a CallerLines module, so every error raised in threads prelude code now reports the user statement that called into it (particles Part 0 contract A, D5, D17)." -- internal/wasbas/lower/ssa.go
```
Expected: the new commit with exactly `internal/wasbas/lower/ssa.go`.

---

### Task P1-3: Row `wb_gfx.draw_particle`, the `host_test` pin, the headless `def`, the Node check

**Files:**
- Create: `internal/wasbas/host/registry_particles.go`
- Modify: `internal/wasbas/host/registry.go`
- Modify: `internal/wasbas/host/host_test.go`
- Modify: `ui/js/wasbas/runtime/gfx2d.js`
- Modify: `scripts/wasbas/test-media-unit.mjs`
- Test: `internal/wasbas/host/host_test.go` (`TestRegistryTable`), `internal/wasbas/host/js_sync_test.go` (`TestJSSyncImports`), `scripts/wasbas/test-media-unit.mjs`

Minimal tests: the row-count pin and the one Node check of Part 0 §10.3. `TestJSSyncImports` compares the def by itself, and it forces the row and the def into this one commit (D6).

- [ ] **Step 1: Live-state and shared-file check (D12, §12.4)**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/host/registry.go internal/wasbas/host/host_test.go ui/js/wasbas/runtime/gfx2d.js scripts/wasbas/test-media-unit.mjs && grep -n "len(Registry) != " internal/wasbas/host/host_test.go && grep -n "ttsImports...)" internal/wasbas/host/registry.go && test ! -e internal/wasbas/host/registry_particles.go && echo free
```
Expected:
- no status line;
- `12:	if len(Registry) != 362 || IdxAiLlm != 350 || index["wb_ai.llm"] != IdxAiLlm || FirstTTS != 351 ||`;
- `314:}, serviceImports()...), parImports...), mediaImports...), aiImports...), ttsImports...)`;
- `free`.

Rules:
- **A status line for `registry.go` or `host_test.go`:** stop and report (D12: the speech session edits the same lines).
- **The pin reads N ≠ 362** (another part's rows are in HEAD): use `IdxDrawParticle = N` in Step 5, `!= N+1`, `IdxDrawParticle != N` and `want N+1` in Step 3, and the live line 12–14 as the Old text.
- **Line 314 ends in another part after `ttsImports...)`:** append `, particleImports...)` after the last part, and add one more `append(` at `:34`.

- [ ] **Step 2: Impact checks**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && for s in installGfx TestRegistryTable; do echo "== $s"; node .gitnexus/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: copy both `risk` lines verbatim. On HIGH or CRITICAL, stop and report.

On UNKNOWN, confirm with the command below. Expected callers: `installGfx` is reached only as `R.modules.gfx2d` (the runner, `node-host.mjs`, the Node tests); `TestRegistryTable` is a test.
```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git grep -n "modules.gfx2d\|installGfx" -- ui/js scripts
```

- [ ] **Step 3: Pin the new row count and index**

Edit: `internal/wasbas/host/host_test.go`
Old:
```go
	if len(Registry) != 362 || IdxAiLlm != 350 || index["wb_ai.llm"] != IdxAiLlm || FirstTTS != 351 ||
		IdxTtsVoiceLanguage != 361 || index["wb_tts.voice_language"] != IdxTtsVoiceLanguage {
		t.Fatalf("Registry has %d rows, want 362 ending in wb_tts.voice_language", len(Registry))
	}
```
New:
```go
	if len(Registry) != 363 || IdxAiLlm != 350 || index["wb_ai.llm"] != IdxAiLlm || FirstTTS != 351 ||
		IdxTtsVoiceLanguage != 361 || index["wb_tts.voice_language"] != IdxTtsVoiceLanguage ||
		IdxDrawParticle != 362 || index["wb_gfx.draw_particle"] != IdxDrawParticle {
		t.Fatalf("Registry has %d rows, want 363 ending in wb_gfx.draw_particle", len(Registry))
	}
```

- [ ] **Step 4: Write the Node check and watch both tests fail**

First note the current check count:
```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node scripts/wasbas/test-media-unit.mjs | tail -1
```
Expected: `wasbas: media unit tests ok (N checks)`. Write N down.

Edit: `scripts/wasbas/test-media-unit.mjs`
Old:
```js
  assert.equal(gfx.free_image(live), 5);
});

check('earClip triangulates convex, concave and degenerate polygons', () => {
```
New:
```js
  assert.equal(gfx.free_image(live), 5);
});

check('headless draw_particle validates image, frame and blend and opens the screen', () => {
  const host = R.createHost({});
  host.bind({ memory: new WebAssembly.Memory({ initial: 1, maximum: 16 }) });
  R.modules.gfx2d(host, {});
  const gfx = host.imports.wb_gfx;
  const img = gfx.create_image(4, 2, 0);
  assert.equal(gfx.set_frames(img, 2, 2), 0);
  assert.equal(host.gfx.open, false);
  assert.equal(gfx.draw_particle(0, 10, 20, 0, 8, 0, 0xffffff, 1, 1), 0);
  assert.equal(host.gfx.open, true);
  assert.equal(gfx.draw_particle(-1, 10, 20, 45, 16, 0, 0xff8000, 0.5, 0), 0);
  assert.equal(gfx.draw_particle(img, 10, 20, 0, 4, 1, 0x00ff00, 2, 2), 0);
  assert.equal(gfx.draw_particle(-1, 10, 20, 0, 8, 1, 0xffffff, 1, 1), 5);
  assert.equal(gfx.draw_particle(0, 10, 20, 0, 8, 0, 0xffffff, 1, 3), 5);
  assert.equal(gfx.draw_particle(img, 10, 20, 0, 8, 2, 0xffffff, 1, 1), 5);
  assert.equal(gfx.draw_particle(999, 10, 20, 0, 8, 0, 0xffffff, 1, 1), 5);
});

check('earClip triangulates convex, concave and degenerate polygons', () => {
```

`create_image(4, 2, 0)` followed by `set_frames(img, 2, 2)` gives `cols` 2 and `count` 2 (`gfx2d.js:334-342`), so frame 1 is valid and frame 2 is not.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/host/... -run '(?i)TestRegistryTable' -count=1; node scripts/wasbas/test-media-unit.mjs | tail -2
```
Expected: the Go run fails to build with `undefined: IdxDrawParticle`. The Node run prints `FAIL headless draw_particle validates image, frame and blend and opens the screen: gfx.draw_particle is not a function`, then `wasbas: media unit tests failed (1 of N+1)`.

- [ ] **Step 5: Create the row**

File: `internal/wasbas/host/registry_particles.go`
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

Edit: `internal/wasbas/host/registry.go`
Old:
```go
var Registry = append(append(append(append(append([]Import{
```
New:
```go
var Registry = append(append(append(append(append(append([]Import{
```

Edit: `internal/wasbas/host/registry.go`
Old:
```go
}, serviceImports()...), parImports...), mediaImports...), aiImports...), ttsImports...)
```
New:
```go
}, serviceImports()...), parImports...), mediaImports...), aiImports...), ttsImports...), particleImports...)
```

- [ ] **Step 6: Add the headless def (validation only; P1-8 adds the device part)**

This is contract E §7.1 with the line `if (!dev) return 0;` replaced by `return 0;` and everything after it left out. Its signature `'iddddiidi'` equals `jsSig` of the row (`js_sync_test.go:61-79`).

Edit: `ui/js/wasbas/runtime/gfx2d.js`
Old:
```js
        dev.sprite(im.token, (frame % im.cols) * im.fw, Math.floor(frame / im.cols) * im.fh, im.fw, im.fh, x, y, angle, scale);
      }
      return 0;
    });
    def('set_pixel', 'iiii', function (img, x, y, color) {
```
New:
```js
        dev.sprite(im.token, (frame % im.cols) * im.fw, Math.floor(frame / im.cols) * im.fh, im.fw, im.fh, x, y, angle, scale);
      }
      return 0;
    });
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
      return 0;
    });
    def('set_pixel', 'iiii', function (img, x, y, color) {
```

- [ ] **Step 7: Run the tests and see them pass**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -l internal/wasbas/host/registry_particles.go internal/wasbas/host/registry.go internal/wasbas/host/host_test.go && node --check ui/js/wasbas/runtime/gfx2d.js && go test ./internal/wasbas/host/... -count=1 && node scripts/wasbas/test-media-unit.mjs | tail -1
```
Expected:
- no `gofmt` or `node --check` output;
- `ok  	aurago/internal/wasbas/host`, which includes `TestRegistryTable`, `TestJSSyncImports` and `TestP3Rows`;
- `wasbas: media unit tests ok (N+1 checks)`.

- [ ] **Step 8: Detect changes and commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```
Expected: of this work, exactly the five files of this task.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): add the wb_gfx.draw_particle row and its headless def" -m "Row 363 (index 362), ErrCode, Phase 7, gfx2d.js; the def validates image, frame and blend and opens the screen (particles Part 0 contracts C and E)." -- internal/wasbas/host/registry_particles.go internal/wasbas/host/registry.go internal/wasbas/host/host_test.go ui/js/wasbas/runtime/gfx2d.js scripts/wasbas/test-media-unit.mjs
```
Expected: the new commit with exactly these 5 files.

---

### Task P1-4: Intrinsic `__PartDraw` (sema plus lower)

**Files:**
- Modify: `internal/wasbas/sema/prelude.go`
- Create: `internal/wasbas/lower/particle_intrinsics.go`
- Modify: `internal/wasbas/lower/intrinsics.go`
- Test: the existing `sema` and `lower` package tests

Minimal tests: no new test (Part 0 §10.1).
- `__`-names are WB2001 in user code (`sema/prelude.go:118-120`), so only the particles prelude can call the intrinsic.
- Its first caller is P2-6, and `particle_basics` (P2-7) covers it.
- This task proves that it compiles and that the existing intrinsic tests stay green.

- [ ] **Step 1: Check the shared checkout**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/sema/prelude.go internal/wasbas/lower/intrinsics.go && test ! -e internal/wasbas/lower/particle_intrinsics.go && echo free
```
Expected: `free` and no status line.

- [ ] **Step 2: Impact checks**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && for s in intrinsic preludeIntrinsic; do echo "== $s"; node .gitnexus/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: copy both `risk` lines verbatim.
- `intrinsic` is ambiguous: judge only the method `(*checker).intrinsic` in `sema/prelude.go`. Its callers are `intrinsicExpr` and `intrinsicStmt`.
- On HIGH or CRITICAL, stop and report.
- On UNKNOWN, confirm with the command below. Expected: `sema/prelude.go:345`, `:355` and the dispatch in `lower`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git grep -n "c.intrinsic(\|preludeIntrinsic(" -- internal/wasbas/sema internal/wasbas/lower
```

- [ ] **Step 3: Add the sema table entry and the argument case**

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
	"__mediasoundsamples":   {1, types.TString},
	"__mediamicsamples":     {1, types.TString},

	// The AI intrinsics (AI plan 2, contract K4). __AiResult has the type of
```
New:
```go
	"__mediasoundsamples":   {1, types.TString},
	"__mediamicsamples":     {1, types.TString},

	// The particle intrinsic (particles Part 0 contract B).
	"__partdraw": {9, types.TVoid},

	// The AI intrinsics (AI plan 2, contract K4). __AiResult has the type of
```

`default` (`:454-456`) converts only `args[0]`, so `__partdraw` needs its own case:

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
	case "__mediasetimagepixels":
		ok = c.parArgs(args, t, types.TInteger, types.TString) && ok
```
New:
```go
	case "__mediasetimagepixels":
		ok = c.parArgs(args, t, types.TInteger, types.TString) && ok
	case "__partdraw":
		ok = c.parArgs(args, t, types.TInteger, types.TDouble, types.TDouble, types.TDouble, types.TDouble, types.TInteger, types.TInteger, types.TDouble, types.TInteger) && ok
```

- [ ] **Step 4: Create the lowering**

File: `internal/wasbas/lower/particle_intrinsics.go`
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

The host returns 0 or 5. `raiseIfNonZero` (`ssa.go:374-382`) raises 5 through `fs.raise`, which is catchable and, from P1-2 on, reports the user's line.

- [ ] **Step 5: Dispatch the intrinsic**

Edit: `internal/wasbas/lower/intrinsics.go`
Old:
```go
	case "__mediapolygon", "__mediaimagepixels", "__mediasetimagepixels", "__mediasoundsamples", "__mediamicsamples":
		return fs.mediaIntrinsic(c, name)
```
New:
```go
	case "__mediapolygon", "__mediaimagepixels", "__mediasetimagepixels", "__mediasoundsamples", "__mediamicsamples":
		return fs.mediaIntrinsic(c, name)
	case "__partdraw":
		return fs.partIntrinsic(c)
```

- [ ] **Step 6: Format and run the tests**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -l internal/wasbas/sema/prelude.go internal/wasbas/lower/particle_intrinsics.go internal/wasbas/lower/intrinsics.go && go test ./internal/wasbas/sema/... ./internal/wasbas/lower/... -count=1
```
Expected: no `gofmt` output; `ok` for every package, no `FAIL`.

- [ ] **Step 7: Detect changes and commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```
Expected: of this work, exactly the three files of this task.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): add the __PartDraw prelude intrinsic" -m "Nine arguments, statement only; it lowers to wb_gfx.draw_particle and raises its error code at the user's line (particles Part 0 contract B)." -- internal/wasbas/sema/prelude.go internal/wasbas/lower/particle_intrinsics.go internal/wasbas/lower/intrinsics.go
```
Expected: the new commit with exactly these 3 files.

---

### Task P1-5: `Media.DrawParticle` and the `mediaCall` branch

**Files:**
- Modify: `internal/wasbas/host/media.go`
- Modify: `internal/wasbas/interp/media.go`
- Test: the existing `host` and `interp` package tests

Minimal tests: no new test (Part 0 §10.1 and the Part 0 notes). `particle_basics` (P2-7) and the demo golden exercise the branch.

Without the branch, index 362 lies outside every range of `mediaCall` (`interp/media.go:32-35`). `hostCall` would then halt with `host import wb_gfx.draw_particle cannot run` (`interp/hostcall.go:156`). None of the earlier handlers claims the index:
- `parCall` (module `wb_par`);
- `g3dCall` (Phase 6);
- `deviceCall` (`IdxGfxPolygon..IdxCamHeight`);
- `aiCall` (`..IdxAiLlm`);
- `ttsCall` (`IdxTtsNarrate..IdxTtsVoiceLanguage`).

- [ ] **Step 1: Check the shared checkout**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- internal/wasbas/host/media.go internal/wasbas/interp/media.go
```
Expected: no output.

- [ ] **Step 2: Impact check**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs impact "mediaCall" --direction upstream --repo .
```
Expected: copy the `risk` line verbatim. Its caller is `hostCall` (`interp/hostcall.go:153`).
- On HIGH or CRITICAL, stop and report.
- On UNKNOWN, confirm with `git grep -n "mediaCall(" -- internal/wasbas/interp`.

- [ ] **Step 3: Add the Go model**

Edit: `internal/wasbas/host/media.go`
Old:
```go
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
```
New:
```go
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

- [ ] **Step 4: Claim the row first in `mediaCall`**

The call is recorded before it runs, unrounded, like every `wb_gfx` call (`host/cmdlog.go:58-60`). JS records every `wb_gfx` def the same way (`core.js:553-572`).

Edit: `internal/wasbas/interp/media.go`
Old:
```go
func (it *interp) mediaCall(mc *host.Machine, h *ir.HostImport, args []any) ([]any, bool) {
	if h.Registry >= host.IdxSynthPatch && h.Registry <= host.IdxSpeechVoice {
```
New:
```go
func (it *interp) mediaCall(mc *host.Machine, h *ir.HostImport, args []any) ([]any, bool) {
	if h.Registry == host.IdxDrawParticle {
		mc.Media.Record(h.FullName(), logArgs(h.Registry, args))
		return resI32(mc.Media.DrawParticle(argI32(args, 0), argF64(args, 1), argF64(args, 2), argF64(args, 3), argF64(args, 4), argI32(args, 5), argI32(args, 6), argF64(args, 7), argI32(args, 8))), true
	}
	if h.Registry >= host.IdxSynthPatch && h.Registry <= host.IdxSpeechVoice {
```

- [ ] **Step 5: Format and run the tests**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && gofmt -l internal/wasbas/host/media.go internal/wasbas/interp/media.go && go test ./internal/wasbas/host/... ./internal/wasbas/interp/... -count=1
```
Expected: no `gofmt` output; `ok` for both packages, no `FAIL`.

- [ ] **Step 6: Detect changes and commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```
Expected: of this work, exactly `internal/wasbas/host/media.go` and `internal/wasbas/interp/media.go`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): model wb_gfx.draw_particle in the Go interpreter" -m "Media.DrawParticle validates image, frame and blend and opens the screen; mediaCall records and runs the row first (particles Part 0 contract D)." -- internal/wasbas/host/media.go internal/wasbas/interp/media.go
```
Expected: the new commit with exactly these 2 files.

---

### Task P1-6: `R.particleMask`; WebGL2 dot and streak textures; `begin` blend override

**Files:**
- Modify: `ui/js/wasbas/runtime/gfx2d.js`
- Modify: `ui/js/wasbas/runtime/gfx-webgl.js`
- Test: `scripts/wasbas/test-runtime-unit.mjs` (existing device checks)

Minimal tests: no new test (Part 0 §10.1).
- `build()` runs at every device creation, so every existing WebGL2 check builds both mask textures. A throw inside would make `createWebGLDevice` return null (`gfx-webgl.js:540-544`), and `webglWithImage` would fail.
- Step 5 prints a few mask bytes once, as a spot check of the contract formulas. Nothing is committed for it.
- The device method count stays 23.

- [ ] **Step 1: Check the shared checkout**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- ui/js/wasbas/runtime/gfx2d.js ui/js/wasbas/runtime/gfx-webgl.js
```
Expected: no output.

- [ ] **Step 2: Impact checks**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && for s in build begin createWebGLDevice; do echo "== $s"; node .gitnexus/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: copy the three `risk` lines verbatim.
- `build` and `begin` are ambiguous names: judge only the functions in `ui/js/wasbas/runtime/gfx-webgl.js`.
- On HIGH or CRITICAL, stop and report.
- On UNKNOWN, confirm with the command below. Expected:
  - `build()` at `:541` and `:554`;
  - `begin(` in `shape`, `text`, `drawImage`, `drawImageRect`, `spriteQuad` and `sprite`, all with two arguments;
  - `createWebGLDevice` in `createGfxDevice` and the Node tests.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git grep -n "build()\|begin(" -- ui/js/wasbas/runtime/gfx-webgl.js && git grep -n "createWebGLDevice" -- ui/js scripts
```

- [ ] **Step 3: Add the shared mask builder to `gfx2d.js`**

Edit: `ui/js/wasbas/runtime/gfx2d.js`
Old:
```js
    return [a, b, -b, a, w / 2 - (a * cam.x - b * cam.y), h / 2 - (b * cam.x + a * cam.y)];
  }

  function installGfx(host, options) {
```
New:
```js
    return [a, b, -b, a, w / 2 - (a * cam.x - b * cam.y), h / 2 - (b * cam.x + a * cam.y)];
  }

  // particleMask returns the alpha mask of a built-in particle image (particles Part 0 contract E, section 7.3) as
  // {w, h, alpha}, alpha a Uint8ClampedArray of w*h bytes, row by row. Kind 0 is the 64 x 64 soft dot, (1 - d)^2
  // inside the unit circle; kind -1 the 64 x 8 streak, (1 - u^2)(1 - v^2). It is pure and builds no canvas, so both
  // devices make their textures from it.
  function particleMask(kind) {
    const w = 64;
    const h = kind === 0 ? 64 : 8;
    const alpha = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (kind === 0) {
          const dx = (x + 0.5 - 32) / 32;
          const dy = (y + 0.5 - 32) / 32;
          const d = Math.sqrt(dx * dx + dy * dy);
          alpha[y * w + x] = Math.round(255 * (d < 1 ? (1 - d) * (1 - d) : 0));
        } else {
          const u = Math.abs(x + 0.5 - 32) / 32;
          const v = Math.abs(y + 0.5 - 4) / 4;
          alpha[y * w + x] = Math.round(255 * Math.max(0, 1 - u * u) * Math.max(0, 1 - v * v));
        }
      }
    }
    return { w: w, h: h, alpha: alpha };
  }

  function installGfx(host, options) {
```

Edit: `ui/js/wasbas/runtime/gfx2d.js`
Old:
```js
  R.imageHeaderSize = imageHeaderSize;
  R.createCanvasDevice = createCanvasDevice;
```
New:
```js
  R.imageHeaderSize = imageHeaderSize;
  R.particleMask = particleMask;
  R.createCanvasDevice = createCanvasDevice;
```

- [ ] **Step 4: Build the dot and streak textures and add the blend override in `gfx-webgl.js`**

Edit: `ui/js/wasbas/runtime/gfx-webgl.js`
Old:
```js
    function shader(type, source) {
```
New:
```js
    // maskTexture makes the LINEAR texture of a built-in particle image (R.particleMask kind 0 dot, -1 streak) as a
    // token-like object: white texels with the mask as premultiplied alpha, so the vertex colour tints them.
    function maskTexture(kind) {
      const mk = R.particleMask(kind);
      const rgba = new Uint8Array(mk.w * mk.h * 4);
      for (let i = 0; i < mk.alpha.length; i++) rgba.fill(mk.alpha[i], 4 * i, 4 * i + 4);
      const tex = texture(gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, mk.w, mk.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return { held: { tex: tex, ref: null }, w: mk.w, h: mk.h, pixels: null };
    }

    function shader(type, source) {
```

Edit: `ui/js/wasbas/runtime/gfx-webgl.js`
Old:
```js
    // build creates the GL objects: the program, the vertex stream, the white texture of shapes and the back buffer
    // of the current size, cleared to black. It runs at creation and after a context restore, and throws on failure.
```
New:
```js
    // build creates the GL objects: the program, the vertex stream, the white texture of shapes, the dot and streak
    // textures of particles and the back buffer of the current size, cleared to black. It runs at creation and after
    // a context restore, and throws on failure.
```

Edit: `ui/js/wasbas/runtime/gfx-webgl.js`
Old:
```js
      const white = texture(gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, Uint8Array.of(255, 255, 255, 255));
```
New:
```js
      const white = texture(gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, Uint8Array.of(255, 255, 255, 255));
      const dot = maskTexture(0);
      const streak = maskTexture(-1);
```

Edit: `ui/js/wasbas/runtime/gfx-webgl.js`
Old:
```js
        white: { held: { tex: white, ref: null }, w: 1, h: 1, pixels: null },
```
New:
```js
        white: { held: { tex: white, ref: null }, w: 1, h: 1, pixels: null },
        dot: dot,
        streak: streak,
```

Edit: `ui/js/wasbas/runtime/gfx-webgl.js`
Old:
```js
    // begin makes room for need vertices drawn with token's texture in the current blend mode. Another texture or
    // blend mode, or a full stream, draws the batch first. It returns false while the context is lost.
    function begin(token, need) {
      if (lost || !token.held.tex) return false;
      if (count > 0 && (token !== batchTex || blend !== batchBlend || count + need > BATCH_VERTS)) flush();
      batchTex = token;
      batchBlend = blend;
      return true;
    }
```
New:
```js
    // begin makes room for need vertices drawn with token's texture in blend mode mode, or in the current blend mode
    // when mode is undefined (a particle passes its own, particles Part 0 contract E). Another texture or blend mode,
    // or a full stream, draws the batch first. It returns false while the context is lost.
    function begin(token, need, mode) {
      if (lost || !token.held.tex) return false;
      const bm = mode === undefined ? blend : mode;
      if (count > 0 && (token !== batchTex || bm !== batchBlend || count + need > BATCH_VERTS)) flush();
      batchTex = token;
      batchBlend = bm;
      return true;
    }
```

The existing callers pass two arguments and keep their behaviour. The textures are created after the `pixelStorei` lines of `build()` (`:267-269`), so `UNPACK_PREMULTIPLY_ALPHA_WEBGL` is false and the bytes are stored as given, already premultiplied. A context restore rebuilds them with `build()`.

- [ ] **Step 5: Syntax, existing device checks and a mask spot check**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node --check ui/js/wasbas/runtime/gfx2d.js && node --check ui/js/wasbas/runtime/gfx-webgl.js && node scripts/wasbas/test-runtime-unit.mjs | tail -1
```
Expected: no `node --check` output; `wasbas runtime unit: 58 checks OK`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node --input-type=module -e "import { loadRuntime } from './scripts/wasbas/node-host.mjs'; const R = loadRuntime(); const d = R.particleMask(0); const s = R.particleMask(-1); console.log(d.w, d.h, d.alpha[31 * 64 + 31], d.alpha[0], s.w, s.h, s.alpha[3 * 64 + 31], s.alpha[0]);"
```
Expected: `64 64 244 0 64 8 251 2`. The values follow from the formulas:
- dot centre: d = 0.0221 gives 255 · 0.9563, which rounds to 244;
- dot corner: d > 1 gives 0;
- streak centre: 255 · 0.99976 · 0.98438, which rounds to 251;
- streak corner: 255 · 0.03101 · 0.23438, which rounds to 2.

- [ ] **Step 6: Detect changes and commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```
Expected: of this work, exactly `ui/js/wasbas/runtime/gfx2d.js` and `ui/js/wasbas/runtime/gfx-webgl.js`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): add particle masks, WebGL2 dot and streak textures and a per-draw blend" -m "R.particleMask builds the 64x64 dot and 64x8 streak masks; build() makes them LINEAR premultiplied textures; begin takes an optional blend mode (particles Part 0 contract E)." -- ui/js/wasbas/runtime/gfx2d.js ui/js/wasbas/runtime/gfx-webgl.js
```
Expected: the new commit with exactly these 2 files.

---

### Task P1-7: Canvas2D internals: lazy masks, tint cache with LRU and invalidation, `styleDirty` and `restyle`

**Files:**
- Modify: `ui/js/wasbas/runtime/gfx2d.js`
- Test: `scripts/wasbas/test-runtime-unit.mjs` (existing checks)

Minimal tests: no new test (Part 0 §10.1). The Node tests create the Canvas2D device on a fake `{}` context with no real document (`test-runtime-unit.mjs:867-888`), so they only prove that device creation stays free of side effects:
- everything particle-related is created on the first `particle` call (P1-8);
- the extra assignments in `applyStyle` are harmless on `{}`.

The P2-7 browser check proves the drawing: a later `Rect` must still draw with normal blend.

**Restyle audit (change request 2).** Only `sprite` (`:671-680`) draws without `world()`. These methods call `world()` and get `restyle()` through it:
- `pset` (`:529`), `line` (`:534`), `rect` (`:542`), `ellipse` (`:552`), `triangle` (`:558`);
- `text` (`:568`), `drawImage` (`:599`), `drawImageRect` (`:604`), `polygon` (`:609`), `spriteQuad` (`:646`).

`clear` (`:519-527`) sets alpha 1 and `source-over` inside `save`/`restore`, and `present` (`:685-687`) draws on the view context; neither needs it.

- [ ] **Step 1: Check the shared checkout**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- ui/js/wasbas/runtime/gfx2d.js
```
Expected: no output.

- [ ] **Step 2: Impact checks**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && for s in createCanvasDevice world applyStyle sprite upload uploadBitmap freeImage; do echo "== $s"; node .gitnexus/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: copy the seven `risk` lines verbatim.
- `sprite`, `upload`, `uploadBitmap` and `freeImage` are device methods with the same names on the WebGL2 device: judge only `gfx2d.js`.
- On HIGH or CRITICAL, stop and report.
- On UNKNOWN, confirm with the command below. Expected callers: the `wb_gfx` defs of `installGfx` (`sync`, `free_image`, `draw_sprite`), `createGfxDevice` and the WebGL decoder (`gfx-webgl.js:726`, `:797`).

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git grep -n "world()\|applyStyle()\|dev\.sprite(\|dev\.upload(\|dev\.uploadBitmap(\|dev\.freeImage(\|createCanvasDevice" -- ui/js/wasbas/runtime
```

- [ ] **Step 3: Constants and the header comment**

Edit: `ui/js/wasbas/runtime/gfx2d.js`
Old:
```js
  const IDENTITY = [1, 0, 0, 1, 0, 0];
```
New:
```js
  const IDENTITY = [1, 0, 0, 1, 0, 0];
  // The Canvas2D device's particle tint cache keeps at most TINTS_MAX canvases and TINT_TEXELS texels (P1-7).
  const TINTS_MAX = 256;
  const TINT_TEXELS = 8 * 1024 * 1024;
```

Edit: `ui/js/wasbas/runtime/gfx2d.js`
Old:
```js
  // canvases filled from the binary-alpha pixels (P3-7). A sprite sets its own transform; the next drawing call
  // restores the camera. Browser only: Node never calls it.
```
New:
```js
  // canvases filled from the binary-alpha pixels (P3-7). A sprite sets its own transform; the next drawing call
  // restores the camera. A particle also sets its own alpha, blend and smoothing (styleDirty); the next ordinary
  // draw restores the program's style (restyle). Browser only: Node never calls it.
```

- [ ] **Step 4: Particle state**

Edit: `ui/js/wasbas/runtime/gfx2d.js`
Old:
```js
    let font = '';
    let scratch = null;
```
New:
```js
    let font = '';
    let scratch = null;
    // Particle state (particles Part 0 contract E, P1-7), filled by the first particle call (tint): the white masks,
    // the tint cache (Map insertion order is the LRU order) and its texel sum, the image versions (bump) and the
    // draw source tint picks. styleDirty is set while a particle's alpha, blend and smoothing (pAlpha, pBlend,
    // pSmooth) are on ctx.
    let dotMask = null;
    let streakMask = null;
    let tints = null;
    let tintTexels = 0;
    let marks = null;
    let nextMark = 1;
    let tintSrc = null;
    let tintX = 0;
    let tintY = 0;
    let tintW = 0;
    let tintH = 0;
    let styleDirty = false;
    let pAlpha = -1;
    let pBlend = -1;
    let pSmooth = false;
```

- [ ] **Step 5: `applyStyle`, `restyle`, `bump`, `maskCanvas`, `tint` and `world`**

Edit: `ui/js/wasbas/runtime/gfx2d.js`
Old:
```js
    function applyStyle() {
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = BLENDS[blend];
      ctx.lineWidth = lineWidth;
    }

    // world restores the camera transform after a sprite; false means a camera with a non-finite entry, which
    // draws nothing.
    function world() {
      if (skip) return false;
```
New:
```js
    // applyStyle sets the program's alpha, blend and line width, turns smoothing off and clears styleDirty: after it
    // the context holds the program's style, whatever particles set before (change request 1 of particles Part 1).
    function applyStyle() {
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = BLENDS[blend];
      ctx.lineWidth = lineWidth;
      ctx.imageSmoothingEnabled = false;
      styleDirty = false;
    }

    // restyle puts the program's style back when a particle changed it.
    function restyle() {
      if (styleDirty) applyStyle();
    }

    // bump retires every tinted copy of the image canvas c: its pixels changed or it was freed.
    function bump(c) {
      const mk = marks && marks.get(c);
      if (mk) mk.ver++;
    }

    // maskCanvas draws the built-in particle mask of kind (particleMask) white into a new canvas.
    function maskCanvas(kind) {
      const mk = particleMask(kind);
      const c = doc.createElement('canvas');
      c.width = mk.w;
      c.height = mk.h;
      const mc = c.getContext('2d');
      const data = mc.createImageData(mk.w, mk.h);
      const d = data.data;
      d.fill(255);
      for (let i = 0; i < mk.alpha.length; i++) d[4 * i + 3] = mk.alpha[i];
      mc.putImageData(data, 0, 0);
      return c;
    }

    // tint leaves in tintSrc and (tintX, tintY, tintW, tintH) what a particle draws. White, after quantizing to 5
    // bits per channel, skips the cache: the white mask or the frame itself. Any other colour uses the LRU tint
    // cache, keyed by image identity and version, frame and colour: a mask is coloured with source-in, an image
    // frame with multiply and then destination-in with the frame, which keeps its binary alpha. Evicted canvases
    // are reused. The first call creates the masks and the cache.
    function tint(token, sx, sy, sw, sh, rgb) {
      if (!tints) {
        tints = new Map();
        marks = new WeakMap();
        dotMask = maskCanvas(0);
        streakMask = maskCanvas(-1);
      }
      const own = token === 0 || token === -1;
      const src = token === 0 ? dotMask : token === -1 ? streakMask : token;
      const q = (rgb & 0xf8f8f8) | ((rgb >> 5) & 0x070707);
      if (q === RGB_MASK) {
        tintSrc = src;
        tintX = own ? 0 : sx;
        tintY = own ? 0 : sy;
        tintW = own ? src.width : sw;
        tintH = own ? src.height : sh;
        return;
      }
      let key = (token === 0 ? 0 : 0x1000000) + q;
      if (!own) {
        let mk = marks.get(token);
        if (!mk) {
          mk = { id: nextMark++, ver: 0 };
          marks.set(token, mk);
        }
        key = mk.id + ':' + mk.ver + ':' + sx + ',' + sy + ',' + sw + ',' + sh + ':' + q;
      }
      let c = tints.get(key);
      if (c) {
        tints.delete(key);
      } else {
        const tw = own ? src.width : sw;
        const th = own ? src.height : sh;
        while (tints.size > 0 && (tints.size >= TINTS_MAX || tintTexels + tw * th > TINT_TEXELS)) {
          const oldest = tints.keys().next().value;
          const old = tints.get(oldest);
          tints.delete(oldest);
          tintTexels -= old.width * old.height;
          if (c) c.width = 0;
          c = old;
        }
        if (!c) c = doc.createElement('canvas');
        c.width = tw;
        c.height = th;
        tintTexels += tw * th;
        const tc = c.getContext('2d');
        tc.drawImage(src, own ? 0 : sx, own ? 0 : sy, tw, th, 0, 0, tw, th);
        tc.globalCompositeOperation = own ? 'source-in' : 'multiply';
        tc.fillStyle = css(q);
        tc.fillRect(0, 0, tw, th);
        if (!own) {
          tc.globalCompositeOperation = 'destination-in';
          tc.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
        }
      }
      tints.set(key, c);
      tintSrc = c;
      tintX = 0;
      tintY = 0;
      tintW = c.width;
      tintH = c.height;
    }

    // world restores the program's style after particles and the camera transform after a sprite or particle;
    // false means a camera with a non-finite entry, which draws nothing.
    function world() {
      restyle();
      if (skip) return false;
```

`css` (`:440-442`) and `doc` (`:423`) are in scope. Setting `c.width` clears a reused canvas and resets its context state. The texel cap (change request 3) keeps the cache bounded for large frames.

- [ ] **Step 6: `restyle` in `sprite`, `bump` in `upload`, `uploadBitmap` and `freeImage`**

Edit: `ui/js/wasbas/runtime/gfx2d.js`
Old:
```js
      upload: function (c, pixels, iw, ih) {
        const x = c.getContext('2d');
```
New:
```js
      upload: function (c, pixels, iw, ih) {
        bump(c);
        const x = c.getContext('2d');
```

Edit: `ui/js/wasbas/runtime/gfx2d.js`
Old:
```js
      uploadBitmap: function (c, bitmap, iw, ih) {
        const x = c.getContext('2d');
```
New:
```js
      uploadBitmap: function (c, bitmap, iw, ih) {
        bump(c);
        const x = c.getContext('2d');
```

Edit: `ui/js/wasbas/runtime/gfx2d.js`
Old:
```js
        if (skip || !(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(angle) && Number.isFinite(scale) && scale > 0)) return;
        const r = angle * DEG;
```
New:
```js
        if (skip || !(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(angle) && Number.isFinite(scale) && scale > 0)) return;
        restyle();
        const r = angle * DEG;
```

Edit: `ui/js/wasbas/runtime/gfx2d.js`
Old:
```js
      freeImage: function (c) {
        c.width = 0;
```
New:
```js
      freeImage: function (c) {
        bump(c);
        c.width = 0;
```

- [ ] **Step 7: Syntax and the existing device checks**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node --check ui/js/wasbas/runtime/gfx2d.js && node scripts/wasbas/test-runtime-unit.mjs | tail -1 && node scripts/wasbas/test-media-unit.mjs | tail -1
```
Expected: no `node --check` output; `wasbas runtime unit: 58 checks OK`; `wasbas: media unit tests ok (N+1 checks)`, with N from P1-3.

- [ ] **Step 8: Detect changes and commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```
Expected: of this work, only `ui/js/wasbas/runtime/gfx2d.js`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): add the Canvas2D particle tint cache and style restore" -m "Lazy white masks, an LRU tint cache (256 entries, 8M texels) invalidated by upload, uploadBitmap and freeImage, and styleDirty with restyle in world and sprite (particles Part 0 contract E)." -- ui/js/wasbas/runtime/gfx2d.js
```
Expected: the new commit with exactly `ui/js/wasbas/runtime/gfx2d.js`.

---

### Task P1-8: `particle` on both devices, the device call in the `def`, the 23 → 24 pin

**Files:**
- Modify: `ui/js/wasbas/runtime/gfx2d.js`
- Modify: `ui/js/wasbas/runtime/gfx-webgl.js`
- Modify: `scripts/wasbas/test-runtime-unit.mjs`
- Test: `scripts/wasbas/test-runtime-unit.mjs` (the method count of both devices), `scripts/wasbas/test-media-unit.mjs` (headless validation unchanged)

Minimal tests: the 23 → 24 pin of spec §6, edited in place. The file has 1093 lines and the line budget is below 1100 (`scripts/test-wasbas.mjs:16`, `:23`), so the edit must not add lines.
- The check at `:944` compares the key sets of both devices, so both must gain `particle` in this commit (D6).

Device method contract (§7.2), in this order:
```
particle(token, sx, sy, sw, sh, x, y, angle, pw, ph, rgb, a, mode)
```
- `pw` and `ph` are the world width and height (§7.2 calls them `w`, `h`). Both devices already use `w` and `h` for the screen size (`gfx2d.js:427-428`, `gfx-webgl.js:187-188`).
- `a` is the final alpha in (0, 1], and `mode` is the blend for this draw.

- [ ] **Step 1: Check the shared checkout**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git status --short -- ui/js/wasbas/runtime/gfx2d.js ui/js/wasbas/runtime/gfx-webgl.js scripts/wasbas/test-runtime-unit.mjs && wc -l < scripts/wasbas/test-runtime-unit.mjs
```
Expected: no status line; `1093`.

- [ ] **Step 2: Impact checks**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && for s in installGfx createWebGLDevice createCanvasDevice; do echo "== $s"; node .gitnexus/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: copy the three `risk` lines verbatim.
- On HIGH or CRITICAL, stop and report.
- On UNKNOWN, confirm with `git grep -n "modules.gfx2d\|createWebGLDevice\|createCanvasDevice" -- ui/js scripts`. Expected: the runner, `createGfxDevice`, `node-host.mjs` and the Node tests.

- [ ] **Step 3: Raise the pin and watch it fail**

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
    assert.deepEqual(Object.keys(got.device).sort(), Object.keys(webgl.device).filter((k) => !EXTERNAL_HOOKS.includes(k)).sort(), mode + ': the same 23 methods besides the external hooks');
```
New:
```js
    assert.deepEqual(Object.keys(got.device).sort(), Object.keys(webgl.device).filter((k) => !EXTERNAL_HOOKS.includes(k)).sort(), mode + ': the same 24 methods besides the external hooks');
```

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
  assert.equal(Object.keys(plain.device).length, 23);
```
New:
```js
  assert.equal(Object.keys(plain.device).length, 24);
```

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node scripts/wasbas/test-runtime-unit.mjs 2>&1 | tail -6
```
Expected:
- `FAIL gfx-webgl: createGfxDevice falls back to the 2D device on a fresh canvas when getContext(webgl2) is null; mode 2d never asks for WebGL2`;
- then the assertion text ending in `23 !== 24`;
- then `wasbas runtime unit: 1 of 58 checks failed`.

- [ ] **Step 4: The device call in the def (contract E §7.1, final form)**

Edit: `ui/js/wasbas/runtime/gfx2d.js`
Old:
```js
        im = images.get(img);
        if (!im || frame < 0 || frame >= im.count) return 5;
      }
      return 0;
    });
```
New:
```js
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

The alpha is clamped and multiplied by `SetAlpha` here, and NaN gives 0 (D8). The width and height follow D7: frames keep their aspect, the dot is square and the streak is `max(1, size/8)` high.

- [ ] **Step 5: The Canvas2D `particle` method**

Edit: `ui/js/wasbas/runtime/gfx2d.js`
Old:
```js
      freeImage: function (c) {
        bump(c);
```
New:
```js
      // particle draws one particle (particles Part 0 contract E): the mask or frame that tint picks, as a pw x ph
      // world rectangle centred on (x, y) and turned by angle degrees clockwise under the camera, at the final alpha
      // a in blend mode mode. Alpha, blend and smoothing (on for the built-ins) change only when they differ from the
      // last particle's; styleDirty makes the next ordinary draw restore the program's style.
      particle: function (token, sx, sy, sw, sh, x, y, angle, pw, ph, rgb, a, mode) {
        if (skip) return;
        tint(token, sx, sy, sw, sh, rgb);
        const smooth = token === 0 || token === -1;
        if (!styleDirty || a !== pAlpha) {
          ctx.globalAlpha = a;
          pAlpha = a;
        }
        if (!styleDirty || mode !== pBlend) {
          ctx.globalCompositeOperation = BLENDS[mode];
          pBlend = mode;
        }
        if (!styleDirty || smooth !== pSmooth) {
          ctx.imageSmoothingEnabled = smooth;
          pSmooth = smooth;
        }
        styleDirty = true;
        const r = angle * DEG;
        const cs = Math.cos(r);
        const sn = Math.sin(r);
        const m = matrix || IDENTITY;
        ctx.setTransform(m[0] * cs + m[2] * sn, m[1] * cs + m[3] * sn, m[2] * cs - m[0] * sn, m[3] * cs - m[1] * sn, m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
        worldSet = false;
        ctx.drawImage(tintSrc, tintX, tintY, tintW, tintH, -pw / 2, -ph / 2, pw, ph);
      },
      freeImage: function (c) {
        bump(c);
```

- [ ] **Step 6: The WebGL2 `particle` method**

Edit: `ui/js/wasbas/runtime/gfx-webgl.js`
Old:
```js
      freeImage: function (token) {
        if (token === batchTex) flush();
```
New:
```js
      // particle draws one particle (particles Part 0 contract E): token is an image token with the frame (sx, sy,
      // sw, sh), or 0 (the soft dot) or -1 (the streak), which use their whole texture. The quad is pw x ph world
      // units centred on (x, y), turned by angle degrees clockwise under the camera, in the colour premul(rgb, a).
      // Its blend mode applies to this quad only, so a run of one texture and mode stays one batch.
      particle: function (token, sx, sy, sw, sh, x, y, angle, pw, ph, rgb, a, mode) {
        if (skip || lost) return;
        const own = token === 0 || token === -1;
        const tex = token === 0 ? gpu.dot : token === -1 ? gpu.streak : token;
        if (!begin(tex, 6, mode)) return;
        const r = angle * DEG;
        const cs = Math.cos(r);
        const sn = Math.sin(r);
        const m = matrix || IDENTITY;
        const ta = m[0] * cs + m[2] * sn;
        const tb = m[1] * cs + m[3] * sn;
        const tc = m[2] * cs - m[0] * sn;
        const td = m[3] * cs - m[1] * sn;
        const e = m[0] * x + m[2] * y + m[4];
        const f = m[1] * x + m[3] * y + m[5];
        const hx = pw / 2;
        const hy = ph / 2;
        const u0 = own ? 0 : sx / tex.w;
        const v0 = own ? 0 : sy / tex.h;
        const u1 = own ? 1 : (sx + sw) / tex.w;
        const v1 = own ? 1 : (sy + sh) / tex.h;
        quad(e - ta * hx - tc * hy, f - tb * hx - td * hy, e + ta * hx - tc * hy, f + tb * hx - td * hy, e + ta * hx + tc * hy, f + tb * hx + td * hy, e - ta * hx + tc * hy, f - tb * hx + td * hy, u0, v0, u1, v1, premul(rgb, a));
      },
      freeImage: function (token) {
        if (token === batchTex) flush();
```

The quad matches `sprite` (`gfx-webgl.js:750-766`) without the scale. The colour word is `premul(rgb, a)` (`:79-84`), not `tint`. The program's `alpha`, `blend` and `tint` stay untouched, and the next ordinary `begin` compares the program's blend with `batchBlend`.

- [ ] **Step 7: Run the checks and the line budget**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node --check ui/js/wasbas/runtime/gfx2d.js && node --check ui/js/wasbas/runtime/gfx-webgl.js && node scripts/wasbas/test-runtime-unit.mjs | tail -1 && node scripts/wasbas/test-media-unit.mjs | tail -1 && wc -l ui/js/wasbas/runtime/gfx2d.js ui/js/wasbas/runtime/gfx-webgl.js scripts/wasbas/test-runtime-unit.mjs
```
Expected:
- no `node --check` output;
- `wasbas runtime unit: 58 checks OK`;
- `wasbas: media unit tests ok (N+1 checks)`;
- `wc -l` below 1099 for both runtime files (about 990 and 920) and exactly `1093` for `test-runtime-unit.mjs`.

- [ ] **Step 8: Detect changes and commit**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node .gitnexus/run.cjs detect-changes --scope all --repo .
```
Expected: of this work, exactly the three files of this task.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): draw particles on the WebGL2 and Canvas2D devices" -m "Both devices gain particle(token, sx, sy, sw, sh, x, y, angle, pw, ph, rgb, a, mode); the draw_particle def computes the final alpha and the world size and calls it; the device method pin goes from 23 to 24 (particles Part 0 contract E, D6-D8)." -- ui/js/wasbas/runtime/gfx2d.js ui/js/wasbas/runtime/gfx-webgl.js scripts/wasbas/test-runtime-unit.mjs
```
Expected: the new commit with exactly these 3 files.

---

## P1 exit check (after B5; Part 0 §10.1 rows P1-1 to P1-8 together)

- [ ] **Step 1: Go packages, thread and prelude-line cases**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/lower/... ./internal/wasbas/opt/... ./internal/wasbas/sema/... ./internal/wasbas/prelude/... ./internal/wasbas/host/... ./internal/wasbas/interp/... ./internal/wasbas/codegen/... -count=1
```
Expected: every package line starts with `ok` (or `?`), no `FAIL`.

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && go test ./internal/wasbas/conformance/... -run '(?i)TestConformance/cases/(thread_|parallel_|exc_line_prelude)' -count=1 -v > /c/disposable/wasbas/particles2d/p1-conformance.log 2>&1; echo "exit $?"; grep -c -- '--- PASS: TestConformance/cases/' /c/disposable/wasbas/particles2d/p1-conformance.log; grep -c -- '--- FAIL' /c/disposable/wasbas/particles2d/p1-conformance.log
```
Expected: `exit 0`, `16`, `0`.

- [ ] **Step 2: Runtime JS**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && node --check ui/js/wasbas/runtime/gfx2d.js && node --check ui/js/wasbas/runtime/gfx-webgl.js && node scripts/wasbas/test-runtime-unit.mjs | tail -1 && node scripts/wasbas/test-media-unit.mjs | tail -1
```
Expected: no `node --check` output; `wasbas runtime unit: 58 checks OK`; `wasbas: media unit tests ok (N+1 checks)`.

- [ ] **Step 3: The eight commits are in place**

```bash
cd /c/Users/Andi/Documents/repo/AuraGo && git log --oneline -40 | grep -E "CallerLines|calling user line|draw_particle row|__PartDraw|draw_particle in the Go|particle masks|tint cache|draw particles on"
```
Expected: eight lines, one per P1 task (other sessions' commits may lie between them). Report the SHAs to the coordinator. Nothing is pushed.
