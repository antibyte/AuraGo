# WasBas P5b — Part H: resumable loops and wasm peepholes

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement Part 0 §17.6 (H1–H3) and P5b-7 (H4):
- **H1** rematerializes constants, so no constant is live across a block edge or a resume point.
- **H2** adds fuel wrapper headers, so the `wb.slice` call sits outside the natural loop of its header.
- **H3** adds loop-safe resume entries, so no state block jumps into a loop and a reducible function stays reducible.
- **H4** adds the wasm peepholes P1 (no self edge copy) and P3 (`if` on `neg x` branches on `x`).

H1–H3 run only when `resume.Options.Loops` is true, and H4 only when `codegen.Options.Peephole` is true. With a toggle off, the output is byte-identical to today's.

**Architecture:**
- **H1, `resume/remat.go`.** `rematConsts(f, calls)` runs at the start of `rewriteFunc`, before liveness.
  - Each block's values are rebuilt in order. A use of an `OpConst*` (not `OpConstStr`) reads a fresh copy appended right before the use when either holds:
    - the constant lives in another block;
    - a resume point lies between the constant and the use.
  - Terminator uses get their copy at the end of the block.
  - One copy serves the block until the next resume point. Constants that lose all their uses are removed.
- **H2, `resume/wrap.go`.**
  - `loopFuel` and `backEdgeFuel` are the old bodies of `insertLoopFuel` and `insertBackEdgeFuel`, returning the back-edge check blocks. The old names keep their signatures and counts.
  - `LowerContext` calls `loopFuel`. With `Loops` on, it then calls `wrapFuelHeaders`:
    - dominance and RPO are computed once;
    - each header `H` that dominates one of its checks gets one `W(ps): jump H(ps)`;
    - the slow blocks and every edge from a block `H` does not dominate go to `W`.
- **H3, `resume/route.go`.**
  - **Plan.** `planRoutes` runs after all `split`s and before `fill`. On an irreducible function it does nothing. Otherwise it builds the loop chain (outermost first) of each target `T_k`, which is `fetch_k` or `join_k`, and:
    - the level and param flag of every `rp.live` value;
    - the shortcut;
    - the passed headers.
  - **Apply.** `applyRoutes` runs after `newEntry` and before `ComputePreds`/`repair`:
    - it creates the preheaders and the route params (back edges and outside entries pass `const.i32 -1`);
    - it moves the header body and adds the route test;
    - it creates the hops, which carry frame loads (CR H-1).
  - **Repair.** `repair` receives two extra inputs, `routeDefs` and `routeVars`. Its algorithm is unchanged.
- **H4, `codegen/peephole.go`.**
  - `edge` skips args whose local is the target param's own local.
  - `newFctx` marks every same-block, single-use i32 `neg` that feeds a `TermIf`. The neg gets no local, its operand's pooled local is held to the block end, `values` skips the neg, and `term` pushes the operand.

**Tech Stack:** Go 1.27.4, module `aurago`, standard library only. Git Bash runs the commit helper.

**Tasks and batches** (Part 0 §17.10):

| Task | Batch | Needs |
|---|---|---|
| H1 | 10 ★ | batch 9 |
| H2 | 10 ★ | H1 |
| H3 | 10 ★ | H2 |
| H4 | 10 ★ | H3 |

**Files:**
- Create `internal/wasbas/resume/remat.go` and `remat_test.go` (H1).
- Create `internal/wasbas/resume/wrap.go` and `wrap_test.go` (H2).
- Create `internal/wasbas/resume/route.go` and `route_test.go`, plus `internal/wasbas/testdata/conformance/{yield_resume_loops_nested,yield_resume_loops_qb}.bas` + `.out` (H3).
- Create `internal/wasbas/codegen/peephole.go` and `peephole_test.go` (H4).
- Modify `internal/wasbas/resume/rewrite.go`: the `rewriteFunc` signature and remat hook (H1); the `rewriter` fields and route hooks (H3).
- Modify `internal/wasbas/resume/resume.go`: the `rewriteFunc` call (H1), the fuel hook (H2), the `repair` inputs (H3).
- Modify `internal/wasbas/resume/fuel.go`: `backEdgeFuel`, `loopFuel`, and the `fuelSplit` result (H2).
- Modify `internal/wasbas/codegen/locals.go`: the `fctx.negCond` field and the hooks in `newFctx`, `edge` and `values` (H4).
- Modify `internal/wasbas/codegen/structure.go`: the `TermIf` hook in `term` (H4).

**Toggles off = today's bytes.**
- `rematConsts`, `wrapFuelHeaders`, `planRoutes` and `applyRoutes` run only under `loops`/`o.Loops`.
- `loopFuel` makes the same checks in the same order as the old `insertLoopFuel`.
- The new `repair` loops iterate over empty slices.
- `negCond` stays nil, and `edge` keeps its old path.
- Every `resume.Options{…}` and `codegen.Options{…}` literal in the existing tests leaves the toggles at zero. Only `compiler` turns them on (`toggleOn`, nil = on).

---

## Part 0 change requests

**CR H-1 — Route values are frame loads, plus extra repair variables (amends §17.6 H3 item 5).**
- **Proposed:**
  - On route `k`, a live value at level `d` is loaded from its frame slot in hop `d` and registered as an extra repair definition there. Level `d` means the innermost chain loop that holds its definition has depth `d`.
  - A live header param travels as that load on the edge into its preheader.
  - Values outside every chain loop keep `S_k`'s load.
  - Two kinds of value become extra repair variables:
    - the call results of a non-host `S_k`, as item 5 says;
    - the frame ref `r.fr` used by the loads.
- **Reason:** With item 5 as written, the reaching definition of a loop-defined value on the route is `S_k`'s load. That load must flow through every header between `S_k` and the use, so repair puts phis on hot headers, with zero args on every back edge. With the loads in the hops, phis land only in preheaders, joins and exits. The frame, the slots and the values are unchanged, and so is the protocol.
- **Evidence:** `rewrite.go:257-265` (state gets); `resume.go:167-252` (`repairOne`: phis at IDF ∩ live).

**CR H-2 — Conformance names `yield_resume_loops_nested` and `yield_resume_loops_qb` (amends the §17.3/§17.9 names).**
- **Evidence:** `conformance/conformance.go:18` (Prefixes) has no `resume_`, and TestCorpusLint rejects such names. `yield_` is the suspend/resume family.

**CR H-3 — The QB program uses `SLEEP 1`, not `SLEEP 0` (amends §17.9 H3).**
- **Evidence:** In `prelude/qb.bas:9-18`, `SLEEP 0` loops on `InKey() = ""`:
  - with no keys queued, the harness never ends;
  - with keys queued, it returns without suspending.

  `SLEEP 1` is `Sleep 1000` on the virtual clock (`host/registry.go:43`) and always suspends.

**CR H-4 — P3 covers `TermIf` only (amends the P5b-7 wording "if/br_if").**
- **Evidence:** `br_if` occurs only in the `codegen/runtime.go` helpers, never for an IR condition. `structure.go:138-140` is the only `if` on an IR condition. The folded neg is not emitted (`values` skips it), so the branch targets are not swapped.

**CR H-5 — Unsafe shapes.**
- **H3** leaves an irreducible function as it is (today's lowering). H1 and H2 still apply there, because both preserve semantics on any graph.
- **H3** also skips a target that is itself a header. This cannot occur, because `join`/`fetch` have one predecessor.
- **H2** applies on any graph, because `W` only forwards its params; checks whose target does not dominate them are skipped. The entry is never a header (the verifier rejects predecessors of the entry).

**CR H-6 — The L2 goldens do not change (amends "regenerated L2 goldens" in §17.3 H1/H3).**
- `TestL2Goldens` (`resume_test.go:294`) lowers with `Options{Profile: ir.ProfileRelease}`, where `Loops` is false. H1 and H3 run that test and check that `testdata/l2` stays clean.

**CR H-7 — Go shapes.**
- `rewriteFunc(m, f, ms, loops bool)`. H1 therefore also changes the call at `resume.go:73`; §17.3 lists only `rewrite.go` for H1.
- New `backEdgeFuel` and `loopFuel` return the back-edge check blocks. `insertBackEdgeFuel` and `insertLoopFuel` keep their signatures and counts.
- `fuelSplit` returns its check block.

**CR H-8 — `ir.Verify`:** no new call is added. Between `split` and `repair` the function is not in SSA form, so it cannot be verified there. The existing `ir.Verify` at the end of `LowerContext` (`resume.go:82`) and at `compiler.go:276` checks every H result.

**CR H-9 — Route test shape (refines §17.6 H3 item 4).**
- `H` tests `eq route, -1`: -1 goes to the moved body. Otherwise the route goes to the hop of the only route, or to a chain of `eq route, k` blocks in ascending `k`.
- **Reason:** codegen emits one nested block per switch edge (`structure.go:146-161`), so a switch on `k` would cost max-k blocks in a large `$main`. The extra compares run only on resume paths.

**CR H-10 — Test forms (refines §17.9 H2/H3).**
- **H2:** The test asserts "every edge into `b1` from outside its loop comes from `W`" rather than "`b0` jumps to `W`", because the same `Lower` runs H3, which gives `W` a preheader.
- **H3:** The two hand-written functions of the H3 row live in `yield_resume_loops_nested`: `Weigh` (nested `For` loops with `Sleep 0` inside) and the main `For` loop that calls the suspending Sub `Tick`.
  - `route_test.go` builds that program.
  - `Tick` and `Nap` carry a recursive call that never runs, so the inliner keeps them.
  - `route_test.go` is the external package `resume_test`, because it needs `compiler`.

---

### Task H1: constant rematerialization

**Files:**
- Create: `internal/wasbas/resume/remat.go`
- Modify: `internal/wasbas/resume/rewrite.go`, `internal/wasbas/resume/resume.go`
- Test: `internal/wasbas/resume/remat_test.go`

**Minimal test (§17.9 H1):** a constant used after a `Sleep` gets no frame slot.

**Tests this task breaks:** none.
- The L2 goldens and `TestLowerTupleCall` use `Loops` false.
- The compiler-level suites check behaviour only.

If another test fails, the bug is in this task's code: stop and report.

- [ ] **Step 1: Impact checks for the edited symbols**

```bash
for s in rewriteFunc LowerContext; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected:
- One result per symbol. On HIGH or CRITICAL, stop and report.
- On UNKNOWN, confirm with this command and go on:

```bash
git grep -nE "rewriteFunc\(|LowerContext\(" -- internal cmd
```
Expected:
- `rewrite.go:124` (definition) and `resume.go:73` (the only call).
- `LowerContext`: `resume.go:23`, `:29`, `compiler/compiler.go:270`, `compiler/cancel_test.go:40`. Its signature does not change.

- [ ] **Step 2: Write the failing test**

File: `internal/wasbas/resume/remat_test.go`
```go
package resume

import (
	"testing"

	"aurago/internal/wasbas/ir"
)

// TestRematConsts (P5b Part 0 17.9 H1) lowers sleepModule for Release: x = 7 is used after Sleep.
// With Loops off x gets a frame slot (state + s0); with Loops on its uses read fresh copies and
// the frame holds only the state.
func TestRematConsts(t *testing.T) {
	for _, c := range []struct {
		loops  bool
		fields int
	}{{false, 2}, {true, 1}} {
		m := sleepModule()
		if err := Lower(m, Options{Profile: ir.ProfileRelease, Loops: c.loops}); err != nil {
			t.Fatalf("Loops %v: Lower: %v", c.loops, err)
		}
		if got := len(m.Entry.Frame.Fields); got != c.fields {
			t.Errorf("Loops %v: frame has %d fields, want %d\n%s", c.loops, got, c.fields, ir.Print(m))
		}
	}
}
```

- [ ] **Step 3: Run the test and see it fail**

```bash
go test ./internal/wasbas/resume -run '(?i)(TestRematConsts)' -count=1 -v
```
Expected: FAIL with `Loops true: frame has 2 fields, want 1`.

- [ ] **Step 4: Write `remat.go`**

File: `internal/wasbas/resume/remat.go`
```go
package resume

import "aurago/internal/wasbas/ir"

// rematerializable reports whether v is a constant that H1 copies instead of keeping it live:
// every OpConst* except OpConstStr, which allocates.
func rematerializable(v *ir.Value) bool {
	switch v.Op {
	case ir.OpConstI32, ir.OpConstI64, ir.OpConstF32, ir.OpConstF64, ir.OpConstNull:
		return true
	}
	return false
}

// cloneConst appends a copy of the constant c to b.
func cloneConst(b *ir.Block, c *ir.Value) *ir.Value {
	v := b.NewValue(c.Op, c.Type)
	v.AuxInt = c.AuxInt
	v.AuxF = c.AuxF
	v.Heap = c.Heap
	return v
}

// rematConsts is H1 of P5b Part 0 17.6, run by rewriteFunc with Loops on before liveness. A use
// of a constant in another block, or after a resume point (a value in calls) of the constant's
// own block, reads a fresh copy made right before it; a terminator use reads one made at the end
// of its block. One copy serves the later uses of its block until the next resume point.
// Constants that lose all their uses are removed. Afterwards no constant is live across a block
// edge or a resume point, so none gets a frame slot or a repair phi.
func rematConsts(f *ir.Func, calls map[*ir.Value]bool) {
	moved := map[*ir.Value]bool{}
	for _, b := range f.Blocks {
		old := b.Values
		b.Values = make([]*ir.Value, 0, len(old))
		seen := 0
		at := map[*ir.Value]int{}
		copies := map[*ir.Value]*ir.Value{}
		fresh := func(a *ir.Value) *ir.Value {
			if !rematerializable(a) || (a.Block == b && at[a] == seen) {
				return a
			}
			if c := copies[a]; c != nil && at[c] == seen {
				return c
			}
			moved[a] = true
			c := cloneConst(b, a)
			at[c] = seen
			copies[a] = c
			return c
		}
		for _, v := range old {
			for i, a := range v.Args {
				v.Args[i] = fresh(a)
			}
			b.Values = append(b.Values, v)
			at[v] = seen
			if calls[v] {
				seen++
			}
		}
		if b.Term.Cond != nil {
			b.Term.Cond = fresh(b.Term.Cond)
		}
		for i, a := range b.Term.Args {
			b.Term.Args[i] = fresh(a)
		}
		for _, e := range b.Term.Succs {
			for i, a := range e.Args {
				e.Args[i] = fresh(a)
			}
		}
	}
	if len(moved) == 0 {
		return
	}
	used := map[*ir.Value]bool{}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			for _, a := range v.Args {
				used[a] = true
			}
		}
		if b.Term.Cond != nil {
			used[b.Term.Cond] = true
		}
		for _, a := range b.Term.Args {
			used[a] = true
		}
		for _, e := range b.Term.Succs {
			for _, a := range e.Args {
				used[a] = true
			}
		}
	}
	for _, b := range f.Blocks {
		kept := b.Values[:0]
		for _, v := range b.Values {
			if !moved[v] || used[v] {
				kept = append(kept, v)
			}
		}
		b.Values = kept
	}
}
```

Clones never land between a tuple call and its extracts: an extract's only arg is the call. `split`'s `b.Values[i+1 : …]` slice therefore stays valid.

- [ ] **Step 5: Hook `rematConsts` into `rewriteFunc`**

Edit: `internal/wasbas/resume/rewrite.go`
Old:
```go
// rewriteFunc turns the may-suspend function f into a resumable L2 function.
func rewriteFunc(m *ir.Module, f *ir.Func, ms []bool) error {
```
New:
```go
// rewriteFunc turns the may-suspend function f into a resumable L2 function. loops
// (resume.Options.Loops) turns on the Part H steps of P5b.
func rewriteFunc(m *ir.Module, f *ir.Func, ms []bool, loops bool) error {
```

Edit: `internal/wasbas/resume/rewrite.go`
Old:
```go
	if len(r.rps) == 0 {
		return fmt.Errorf("may-suspend function without a resume point")
	}
	l := computeLiveness(f)
```
New:
```go
	if len(r.rps) == 0 {
		return fmt.Errorf("may-suspend function without a resume point")
	}
	if loops {
		calls := make(map[*ir.Value]bool, len(r.rps))
		for _, rp := range r.rps {
			calls[rp.call] = true
		}
		rematConsts(f, calls)
	}
	l := computeLiveness(f)
```

Edit: `internal/wasbas/resume/resume.go`
Old:
```go
		if err := rewriteFunc(m, f, ms); err != nil {
```
New:
```go
		if err := rewriteFunc(m, f, ms, o.Loops); err != nil {
```

- [ ] **Step 6: Run the test, the goldens and the touched packages**

```bash
go test ./internal/wasbas/resume -run '(?i)(TestRematConsts|TestL2Goldens)' -count=1 -v
git status --porcelain -- internal/wasbas/testdata/l2
go test ./internal/wasbas/resume ./internal/wasbas/interp ./internal/wasbas/codegen ./internal/wasbas/compiler -count=1
go test ./internal/wasbas/conformance -count=1
```
Expected:
- Both tests `--- PASS`, and `git status` prints nothing (CR H-6: the goldens are unchanged).
- All packages `ok`. Conformance builds with `ResumeLoops` on (compiler default), so it is the semantic check of H1 in all three profiles.
- Under heavy CPU load, WB5006/WB5008 can appear (§16.3). Rerun the package with `-p 1 -parallel 4` before counting it as a failure.

- [ ] **Step 7: Format and vet**

```bash
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/...
```
Expected: no output. If gofmt lists a file, run `gofmt -w` on that file and rerun this step.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): rematerialize constants across resume points (P5b H1)" -- internal/wasbas/resume/remat.go internal/wasbas/resume/remat_test.go internal/wasbas/resume/rewrite.go internal/wasbas/resume/resume.go
```
Expected:
- `detect-changes` lists `rewriteFunc` and `LowerContext`, plus the new `rematerializable`, `cloneConst`, `rematConsts` and `TestRematConsts`.
- PARTIAL is expected (foreign dirty files); note it.
- The helper prints one commit with the four files.

---

### Task H2: fuel wrapper headers

**Files:**
- Create: `internal/wasbas/resume/wrap.go`
- Modify: `internal/wasbas/resume/fuel.go`, `internal/wasbas/resume/resume.go`
- Test: `internal/wasbas/resume/wrap_test.go`

**Minimal test (§17.9 H2):** in an IDE-Run L2 loop function:
- the slow block jumps to a wrapper, which jumps to the header;
- the header's natural loop has no `call.host`.

**Tests this task breaks:** none.
- `TestBackEdgeFuel`, `thin_test.go:87/:98` and `TestFuelLocal` call the unchanged entry points or use `Loops` false.
- `codegen/fuel_test.go` needs no change.

- [ ] **Step 1: Impact checks for the edited symbols**

```bash
for s in insertBackEdgeFuel insertLoopFuel fuelSplit LowerContext; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: one result per symbol. On HIGH or CRITICAL, stop and report. On UNKNOWN, confirm and go on:

```bash
git grep -nE "insertBackEdgeFuel\(|insertLoopFuel\(|fuelSplit\(" -- internal/wasbas
```
Expected (reference tree lines):
- `fuel.go:77`, `:122`, `:124`, `:128`, `:150`, `:158`, `:162`, `:190`;
- `resume.go:47`;
- `resume_test.go:165`;
- `thin_test.go:87`, `:98`.

Both signatures stay. The new result of `fuelSplit` may be ignored.

- [ ] **Step 2: Write the failing test**

File: `internal/wasbas/resume/wrap_test.go`
```go
package resume

import (
	"testing"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// TestWrapFuelHeaders (P5b Part 0 17.9 H2) runs the loop fuel insertion and wrapFuelHeaders on
// loopModule, the state right after H2 (H3's route test checks the lowered function). The
// header b1 sits in the loop of a wrapper W that jumps to b1 with W's params, every edge into b1
// from outside its loop comes from W, the loop of b1 has no call.host, and the slow block
// (wb.slice) jumps to W.
func TestWrapFuelHeaders(t *testing.T) {
	m, f := loopModule()
	b1 := f.Blocks[1]
	pruneUnreachable(m)
	checks, _ := loopFuel(m, f, false)
	wrapFuelHeaders(f, checks)
	l := analysis.Loops(f).Innermost(b1)
	if l == nil || l.Header != b1 || l.Parent == nil {
		t.Fatalf("b1 is not a loop header inside a wrapper loop:\n%s", ir.PrintFunc(m, f))
	}
	w := l.Parent.Header
	if w.Term.Kind != ir.TermJump || w.Term.Succs[0].To != b1 || len(w.Term.Succs[0].Args) != len(b1.Params) {
		t.Fatalf("the wrapper b%d does not jump to b1:\n%s", w.ID, ir.PrintFunc(m, f))
	}
	for j, a := range w.Term.Succs[0].Args {
		if a != w.Params[j] {
			t.Errorf("the wrapper passes v%d as arg %d, want its param", a.ID, j)
		}
	}
	for _, b := range l.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCallHost {
				t.Errorf("the loop of b1 calls %s in b%d", v.Sym, b.ID)
			}
		}
	}
	slows := 0
	for _, b := range f.Blocks {
		for _, e := range b.Term.Succs {
			if e.To == b1 && b != w && !l.Contains(b) {
				t.Errorf("b%d enters b1 from outside its loop", b.ID)
			}
		}
		for _, v := range b.Values {
			if v.Op != ir.OpCallHost || v.Sym != "wb.slice" {
				continue
			}
			slows++
			if b.Term.Kind != ir.TermJump || b.Term.Succs[0].To != w {
				t.Errorf("the slow block b%d does not continue at the wrapper:\n%s", b.ID, ir.PrintFunc(m, f))
			}
		}
	}
	if slows != 1 {
		t.Errorf("%d wb.slice calls, want 1", slows)
	}
}
```

- [ ] **Step 3: Run the test and see it fail**

```bash
go test ./internal/wasbas/resume -run '(?i)(TestWrapFuelHeaders)' -count=1 -v
```
Expected: build failure, `undefined: loopFuel` and `undefined: wrapFuelHeaders`.

- [ ] **Step 4: Make the fuel inserters report their back-edge checks**

Edit: `internal/wasbas/resume/fuel.go`
Old:
```go
// insertBackEdgeFuel splits every back-edge with a fuel check and returns how many it split.
func insertBackEdgeFuel(m *ir.Module, f *ir.Func) int {
	edges := backEdges(f)
	for _, e := range edges {
		old := e.b.Term.Succs[e.i]
		c := f.NewBlock()
		fuelCheck(m, c, old.To, old.Args)
		e.b.Term.Succs[e.i] = ir.Edge{To: c}
	}
	f.ComputePreds()
	return len(edges)
}
```
New:
```go
// insertBackEdgeFuel splits every back-edge with a fuel check and returns how many it split.
func insertBackEdgeFuel(m *ir.Module, f *ir.Func) int {
	return len(backEdgeFuel(m, f))
}

// backEdgeFuel splits every back-edge with a fuel check and returns the check blocks in edge order.
func backEdgeFuel(m *ir.Module, f *ir.Func) []*ir.Block {
	edges := backEdges(f)
	checks := make([]*ir.Block, 0, len(edges))
	for _, e := range edges {
		old := e.b.Term.Succs[e.i]
		c := f.NewBlock()
		fuelCheck(m, c, old.To, old.Args)
		e.b.Term.Succs[e.i] = ir.Edge{To: c}
		checks = append(checks, c)
	}
	f.ComputePreds()
	return checks
}
```

Edit: `internal/wasbas/resume/fuel.go`
Old:
```go
func insertLoopFuel(m *ir.Module, f *ir.Func, thin bool) int {
	if !thin || len(f.Blocks) == 0 {
		return insertBackEdgeFuel(m, f)
	}
	fo := analysis.Loops(f)
	if fo.Irreducible {
		return insertBackEdgeFuel(m, f)
	}
	thinHeader := map[*ir.Block]bool{}
	extra := map[*ir.Block]int64{}
	var exits []edgeRef
	var exitTrips []int64
	for _, l := range fo.Loops {
		t, ok := fuelThinTrips(f, l)
		if !ok {
			continue
		}
		thinHeader[l.Header] = true
		if l.Parent != nil {
			extra[l.Parent.Header] += t
			continue
		}
		for _, e := range l.Exits {
			exits = append(exits, edgeRef{b: e.From, i: e.Succ})
			exitTrips = append(exitTrips, t)
		}
	}
	if len(thinHeader) == 0 {
		return insertBackEdgeFuel(m, f)
	}
	n := 0
	for _, e := range backEdges(f) {
		h := e.b.Term.Succs[e.i].To
		if thinHeader[h] {
			continue
		}
		fuelSplit(m, f, e, fuelWeight+extra[h])
		n++
	}
	for i, e := range exits {
		fuelSplit(m, f, e, exitTrips[i])
		n++
	}
	f.ComputePreds()
	return n
}
```
New:
```go
func insertLoopFuel(m *ir.Module, f *ir.Func, thin bool) int {
	back, exits := loopFuel(m, f, thin)
	return len(back) + exits
}

// loopFuel is insertLoopFuel that returns the check blocks it put on back edges, in the order it
// made them, and the number of thin-loop exit checks. H2 (wrap.go) wraps the headers of the
// back-edge checks.
func loopFuel(m *ir.Module, f *ir.Func, thin bool) ([]*ir.Block, int) {
	if !thin || len(f.Blocks) == 0 {
		return backEdgeFuel(m, f), 0
	}
	fo := analysis.Loops(f)
	if fo.Irreducible {
		return backEdgeFuel(m, f), 0
	}
	thinHeader := map[*ir.Block]bool{}
	extra := map[*ir.Block]int64{}
	var exits []edgeRef
	var exitTrips []int64
	for _, l := range fo.Loops {
		t, ok := fuelThinTrips(f, l)
		if !ok {
			continue
		}
		thinHeader[l.Header] = true
		if l.Parent != nil {
			extra[l.Parent.Header] += t
			continue
		}
		for _, e := range l.Exits {
			exits = append(exits, edgeRef{b: e.From, i: e.Succ})
			exitTrips = append(exitTrips, t)
		}
	}
	if len(thinHeader) == 0 {
		return backEdgeFuel(m, f), 0
	}
	var back []*ir.Block
	for _, e := range backEdges(f) {
		h := e.b.Term.Succs[e.i].To
		if thinHeader[h] {
			continue
		}
		back = append(back, fuelSplit(m, f, e, fuelWeight+extra[h]))
	}
	for i, e := range exits {
		fuelSplit(m, f, e, exitTrips[i])
	}
	f.ComputePreds()
	return back, len(exits)
}
```

Edit: `internal/wasbas/resume/fuel.go`
Old:
```go
// fuelSplit splits edge e with a fuel check of weight w.
func fuelSplit(m *ir.Module, f *ir.Func, e edgeRef, w int64) {
	old := e.b.Term.Succs[e.i]
	c := f.NewBlock()
	fuelCheckWeight(m, c, old.To, old.Args, w)
	e.b.Term.Succs[e.i] = ir.Edge{To: c}
}
```
New:
```go
// fuelSplit splits edge e with a fuel check of weight w and returns the check block.
func fuelSplit(m *ir.Module, f *ir.Func, e edgeRef, w int64) *ir.Block {
	old := e.b.Term.Succs[e.i]
	c := f.NewBlock()
	fuelCheckWeight(m, c, old.To, old.Args, w)
	e.b.Term.Succs[e.i] = ir.Edge{To: c}
	return c
}
```

- [ ] **Step 5: Write `wrap.go` and hook it into `LowerContext`**

File: `internal/wasbas/resume/wrap.go`
```go
package resume

import "aurago/internal/wasbas/ir"

// wrapFuelHeaders is H2 of P5b Part 0 17.6, run right after the loop fuel insertion with Loops
// on. checks are the back-edge fuel checks, each "fuel.dec; if then slow else H(args)". Every H
// that dominates one of its checks gets one wrapper W with H's param types, "W(ps): jump H(ps)".
// Every edge into H from a block that H does not dominate, and the slow block of each such
// check, goes to W with the same args. The wb.slice call then sits in the loop of W, outside the
// natural loop of H. Dominance and the block order are computed once, before any change; W only
// forwards its params, so semantics hold on any graph.
func wrapFuelHeaders(f *ir.Func, checks []*ir.Block) {
	if len(checks) == 0 {
		return
	}
	dom := f.Dominators()
	rpo := f.RPO()
	wrap := map[*ir.Block]*ir.Block{}
	for _, c := range checks {
		h := c.Term.Succs[1].To
		if !dom.Dominates(h, c) {
			continue
		}
		w := wrap[h]
		if w == nil {
			w = f.NewBlock()
			for _, p := range h.Params {
				w.AddParam(p.Type)
			}
			w.SetJump(h, w.Params...)
			wrap[h] = w
		}
		slow := c.Term.Succs[0].To
		slow.Term.Succs[0].To = w
	}
	if len(wrap) == 0 {
		return
	}
	for _, b := range rpo {
		for i := range b.Term.Succs {
			e := &b.Term.Succs[i]
			if w := wrap[e.To]; w != nil && !dom.Dominates(e.To, b) {
				e.To = w
			}
		}
	}
	f.ComputePreds()
}
```

`fuelCheckWeight` (`fuel.go:64-74`) builds `c` as `SetIf(dec, Edge{slow}, Edge{to, args})`, so `Succs[0]` is the slow block and `Succs[1]` is `H`. The slow block ends with `SetJump(to, args...)`.

Edit: `internal/wasbas/resume/resume.go`
Old:
```go
			if fuelled(f) {
				insertLoopFuel(m, f, o.Thin)
			}
```
New:
```go
			if fuelled(f) {
				checks, _ := loopFuel(m, f, o.Thin)
				if o.Loops {
					wrapFuelHeaders(f, checks)
				}
			}
```

- [ ] **Step 6: Run the tests and the touched packages**

```bash
go test ./internal/wasbas/resume -run '(?i)(TestWrapFuelHeaders|TestBackEdgeFuel|TestL2Goldens)' -count=1 -v
go test ./internal/wasbas/resume ./internal/wasbas/interp ./internal/wasbas/codegen ./internal/wasbas/compiler -count=1
go test ./internal/wasbas/conformance -count=1
```
Expected: the three tests `--- PASS`, and every package `ok`. On WB5006/WB5008 under load, rerun with `-p 1 -parallel 4`.

- [ ] **Step 7: Format and vet**

```bash
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/...
```
Expected: no output. If gofmt lists a file, run `gofmt -w` on that file and rerun this step.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): fuel wrapper headers keep wb.slice out of the header loop (P5b H2)" -- internal/wasbas/resume/wrap.go internal/wasbas/resume/wrap_test.go internal/wasbas/resume/fuel.go internal/wasbas/resume/resume.go
```
Expected:
- `detect-changes` lists `insertBackEdgeFuel`, `insertLoopFuel`, `fuelSplit` and `LowerContext`, plus the new `backEdgeFuel`, `loopFuel`, `wrapFuelHeaders` and `TestWrapFuelHeaders`.
- PARTIAL is expected; note it.
- The helper prints one commit with the four files.

---

### Task H3: loop-safe resume entries

**Files:**
- Create: `internal/wasbas/resume/route.go`, `internal/wasbas/testdata/conformance/yield_resume_loops_nested.bas` + `.out`, `internal/wasbas/testdata/conformance/yield_resume_loops_qb.bas` + `.out`, `internal/wasbas/testdata/conformance/yield_resume_loops_sibling.bas` + `.out`, `internal/wasbas/testdata/conformance/yield_resume_loops_module.bas` + `.out`
- Modify: `internal/wasbas/resume/rewrite.go`, `internal/wasbas/resume/resume.go`
- Test: `internal/wasbas/resume/route_test.go` (package `resume_test`)

**Minimal tests (§17.9 H3, CR H-10):**
- `TestRouteInvariant` checks the item-7 invariant:
  - on the nine bench programs and the two new programs;
  - in four settings: IDE-Run thin, IDE-Run unthinned, Release, Debug;
  - with a teeth check that `ResumeLoops` off breaks it.
- `TestRouteSkipsIrreducible`: an irreducible QB `GOTO` SUB keeps its blocks.
- The two conformance programs.

**Unsafe shapes (CR H-5):**
- An irreducible function is skipped: today's lowering, with H1 and H2.
- A target that is a header is skipped (it cannot occur).

**Tests this task breaks:** none (`Loops` false in every resume and codegen unit test).

- [ ] **Step 1: Impact checks for the edited symbols**

```bash
for s in rewriter rewriteFunc repair; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: one result per symbol; `repair` is ambiguous repo-wide. On HIGH or CRITICAL, stop and report. On UNKNOWN, confirm and go on:

```bash
git grep -nE "rewriter\{|\.repair\(\)|rewriteFunc\(" -- internal/wasbas
```
Expected: only `rewrite.go` (the definition of `rewriteFunc`, `r := &rewriter{` and `r.repair()`) and `resume.go` (the call in `LowerContext`).

- [ ] **Step 2: Write the four conformance programs**

File: `internal/wasbas/testdata/conformance/yield_resume_loops_nested.bas`
```
' yield_resume_loops_nested: outer-loop values, call results and Sub calls stay right in loops that suspend; an error after a resume keeps its line
' expect-error: 9 @ 40
Dim ticks As Integer = 0
Sub Tick(n As Integer)
    If n < 0 Then Tick n + 1
    Sleep 0
    ticks += n
End Sub
Function Nap(n As Integer) As Integer
    If n < 0 Then Return Nap(n + 1)
    Sleep 0
    Return n * 2
End Function
Function Weigh(n As Integer) As Long
    Dim total As Long
    Dim b As Long
    Dim r As Integer
    Dim c As Integer
    For r = 1 To n
        b = r * 100
        For c = 1 To 3
            Sleep 0
            total += b + c
        Next
    Next
    Return total
End Function
Dim w(4) As Integer
Dim i As Integer
Dim j As Integer
Dim acc As Integer = 0
For i = 1 To 3
    Tick i
    acc += Nap(i) + i
Next
Print Weigh(3); acc; ticks
For i = 0 To 6 Step 3
    For j = 0 To 1
        Sleep 0
        w(i + j) = i * 10 + j
        Print i + j; w(i + j)
    Next
Next
```

File: `internal/wasbas/testdata/conformance/yield_resume_loops_qb.bas`
```
'$DIALECT: QB
' yield_resume_loops_qb: DEFINT loops that SLEEP and GOSUB keep their counters and sums across resumes; a SUB whose two loops share a GOSUB target stays right too
DEFINT A-Z
total = 0
FOR i = 1 TO 2
    FOR j = 1 TO 3
        SLEEP 1
        GOSUB AddIt
    NEXT j
    PRINT i; total; "|"
NEXT i
CALL Shared2(5)
PRINT "done"; total
END

AddIt:
total = total + i * 10 + j
RETURN

SUB Shared2 (n)
    s = 0
    FOR k = 1 TO 2
        SLEEP 1
        GOSUB Bump
    NEXT k
    DO WHILE s < n
        SLEEP 1
        GOSUB Bump
    LOOP
    PRINT "shared"; s
    EXIT SUB
Bump:
    s = s + 1
    RETURN
END SUB
```

Write the `.out` files with exact bytes. Lines 3 and 4 of the QB output end in one space:

File: `internal/wasbas/testdata/conformance/yield_resume_loops_nested.out`
```text
 1818 18 6
 0 0
 1 1
 3 30
 4 31
```

File: `internal/wasbas/testdata/conformance/yield_resume_loops_qb.out`
```text
 1  36 |
 2  102 |
shared 5 
done 102 
```

File: `internal/wasbas/testdata/conformance/yield_resume_loops_sibling.bas`
```
' yield_resume_loops_sibling: values of an earlier loop and of an outer loop header stay right after a Sleep in the innermost loop
Function Probe(n As Integer) As Double
    Dim i As Integer
    Dim c As Integer
    Dim j As Integer
    Dim s As Long
    Dim d As Double
    Dim t As String
    Dim oc As Long
    Dim k As Long
    Dim m As Integer
    For i = 1 To n
        s += i * 3
        d += i / 2
        t = t + Chr(64 + i)
    Next
    Print "A"; i; s; d; t
    m = 0
    c = 1
    Do While c <= 3
        oc += c * 10
        For j = 1 To 2
            Sleep 0
            k += s + oc + c * j + i
            d += 0.25
            Print c; j; oc; k; d; t
        Next
        m += j
        c += 1
    Loop
    Print "C"; c; oc; m; j; k; d; t; i; s
    Return d + s + k + oc + c + m + i + Len(t)
End Function
Dim r As Double
r = Probe(3)
Print r
r = Probe(1)
Print r
```

File: `internal/wasbas/testdata/conformance/yield_resume_loops_sibling.out`
```text
A 4 18 3ABC
 1 1 10 33 3.25ABC
 1 2 10 67 3.5ABC
 2 1 30 121 3.75ABC
 2 2 30 177 4ABC
 3 1 60 262 4.25ABC
 3 2 60 350 4.5ABC
C 4 60 9 3 350 4.5ABC 4 18
 452.5
A 2 3 0.5A
 1 1 10 16 0.75A
 1 2 10 33 1A
 2 1 30 70 1.25A
 2 2 30 109 1.5A
 3 1 60 177 1.75A
 3 2 60 248 2A
C 4 60 9 3 248 2A 2 3
 329
```

File: `internal/wasbas/testdata/conformance/yield_resume_loops_module.bas`
```
' yield_resume_loops_module: module-level values of a finished loop stay right after a Sleep in a later loop and a sleeping Sub
Dim ticks As Long
Dim i As Integer
Dim j As Integer
Dim s As Long
Dim d As Double
Dim t As String
Dim k As Long
Sub Nap(n As Integer)
    Sleep 0
    ticks += n * 7
End Sub
For i = 1 To 4
    s += i * i
    d += i / 4
    t = t + Str(i)
Next
Print "A"; i; s; d; t
For j = 1 To 3
    Sleep 0
    Nap j
    k += s + j * i + ticks
    d += 0.5
    t = t + "y"
    Print j; k; d; t; ticks
Next
Print "B"; i; s; j; k; d; t; ticks
```

File: `internal/wasbas/testdata/conformance/yield_resume_loops_module.out`
```text
A 5 30 2.51234
 1 42 31234y 7
 2 103 3.51234yy 21
 3 190 41234yyy 42
B 5 30 4 190 41234yyy 42
```

Why these numbers:
- **`Weigh(3)`** = 306 + 606 + 906 = 1818.
- **`acc`** = (2+1) + (4+2) + (6+3) = 18, and **`ticks`** = 1+2+3 = 6.
- **The error:** `w(6)` is out of `Dim w(4)`, so error 9 is raised at line 40, after a `Sleep 0` resume.
- **QB sums:** `total` is 11+12+13 = 36 after `i = 1`, then 36+21+22+23 = 102.
- **`Shared2`:** two `FOR` passes plus three `DO` passes give `s` = 5. It is irreducible (`Bump` is reached from both loops), so it covers the skip path.
- **Inlining:** `Tick` and `Nap` keep a recursive call that never runs, so the inliner leaves them as separate functions.

- [ ] **Step 3: Run the programs before routing (they pin today's behaviour)**

```bash
go test ./internal/wasbas/conformance -run '(?i)(TestConformance)/cases/(yield_resume_loops_nested|yield_resume_loops_qb|yield_resume_loops_sibling|yield_resume_loops_module)$' -count=1 -v
```
Expected: `--- PASS` for all four. H1 and H2 plus the codegen region splitting already run them correctly.

- [ ] **Step 4: Write the failing tests**

File: `internal/wasbas/resume/route_test.go`
```go
package resume_test

import (
	"context"
	"fmt"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// routeCombo is one build setting of TestRouteInvariant; before is the level the resume lowering
// starts from (L0 for Debug, which never optimizes at L2).
type routeCombo struct {
	name    string
	before  ir.Level
	profile ir.Profile
	thin    bool
}

var routeCombos = []routeCombo{
	{"ide", ir.L1, ir.ProfileIDERun, true},
	{"ide-thin-off", ir.L1, ir.ProfileIDERun, false},
	{"release", ir.L1, ir.ProfileRelease, true},
	{"debug", ir.L0, ir.ProfileDebug, true},
}

// loadProject loads the program at path as a fresh project.
func loadProject(t *testing.T, path string) *project.Project {
	t.Helper()
	p, err := project.Load(path)
	if err != nil {
		t.Fatalf("%s: %v", path, err)
	}
	return p
}

// buildIR builds p at level for profile with the given fuel thinning and resume loops.
func buildIR(t *testing.T, p *project.Project, level ir.Level, profile ir.Profile, thin, loops bool) *ir.Module {
	t.Helper()
	res := compiler.IRWith(context.Background(), p, level, profile, compiler.Options{FuelThin: &thin, ResumeLoops: &loops})
	if diag.HasErrors(res.Diagnostics) || res.Module == nil {
		t.Fatalf("%s %s: %v", level, profile, res.Diagnostics)
	}
	return res.Module
}

// routeViolations checks P5b Part 0 17.6 H3 item 7 on the L2 module after: every resumable
// function that is reducible in before stays reducible, and no successor of its state blocks
// lies in a loop. states counts the state blocks it checked.
func routeViolations(before, after *ir.Module) (bad []string, states int) {
	reducible := map[string]bool{}
	for _, f := range before.Funcs {
		reducible[f.Name] = !analysis.Loops(f).Irreducible
	}
	for _, f := range after.Funcs {
		if !f.Resumable || !reducible[f.Name] {
			continue
		}
		fo := analysis.Loops(f)
		if fo.Irreducible {
			bad = append(bad, f.Name+" became irreducible")
			continue
		}
		for _, b := range f.Blocks {
			if b.ResumeState < 0 {
				continue
			}
			states++
			for _, e := range b.Term.Succs {
				if l := fo.Innermost(e.To); l != nil {
					bad = append(bad, fmt.Sprintf("%s: state %d enters the loop of b%d", f.Name, b.ResumeState, l.Header.ID))
				}
			}
		}
	}
	return bad, states
}

// TestRouteInvariant (P5b Part 0 17.9 H3) checks the invariant on the bench programs and on the
// two H3 conformance programs in four build settings. yield_resume_loops_nested holds the two
// hand-written functions of 17.9: Weigh (nested For loops with Sleep 0 in the inner one) and the
// main For loop that calls the suspending Sub Tick. With ResumeLoops off the nested program must
// break the invariant, so the check has teeth.
func TestRouteInvariant(t *testing.T) {
	paths, err := filepath.Glob(filepath.Join("..", "testdata", "bench", "*.bas"))
	if err != nil || len(paths) == 0 {
		t.Fatalf("bench programs: %v (%d found)", err, len(paths))
	}
	nested := filepath.Join("..", "testdata", "conformance", "yield_resume_loops_nested.bas")
	paths = append(paths, nested, filepath.Join("..", "testdata", "conformance", "yield_resume_loops_qb.bas"))
	for _, path := range paths {
		name := strings.TrimSuffix(filepath.Base(path), ".bas")
		for _, c := range routeCombos {
			before := buildIR(t, loadProject(t, path), c.before, c.profile, c.thin, true)
			after := buildIR(t, loadProject(t, path), ir.L2, c.profile, c.thin, true)
			bad, states := routeViolations(before, after)
			for _, s := range bad {
				t.Errorf("%s %s: %s", name, c.name, s)
			}
			if strings.HasPrefix(name, "yield_") && states == 0 {
				t.Errorf("%s %s: no state block in a reducible resumable function", name, c.name)
			}
		}
	}
	before := buildIR(t, loadProject(t, nested), ir.L1, ir.ProfileIDERun, true, false)
	after := buildIR(t, loadProject(t, nested), ir.L2, ir.ProfileIDERun, true, false)
	if bad, _ := routeViolations(before, after); len(bad) == 0 {
		t.Error("with ResumeLoops off yield_resume_loops_nested breaks no invariant; the check has no teeth")
	}
}

// weaveSrc: the QB SUB Weave holds an irreducible GOTO loop (First and Second are both entered
// from the top) and sleeps; its never-taken recursive call keeps it from being inlined.
const weaveSrc = "'$DIALECT: QB\n" +
	"DEFINT A-Z\n" +
	"CALL Weave(1)\n" +
	"CALL Weave(2)\n" +
	"END\n" +
	"\n" +
	"SUB Weave (start)\n" +
	"    IF start < 0 THEN CALL Weave(start + 1)\n" +
	"    k = start\n" +
	"    IF k MOD 2 = 1 THEN GOTO Second\n" +
	"First:\n" +
	"    PRINT \"first\"; k\n" +
	"    k = k + 1\n" +
	"    SLEEP 1\n" +
	"Second:\n" +
	"    PRINT \"second\"; k\n" +
	"    k = k + 1\n" +
	"    IF k < 5 THEN GOTO First\n" +
	"END SUB\n"

// funcNamed finds a function by name, ignoring case (QB names).
func funcNamed(m *ir.Module, name string) *ir.Func {
	for _, f := range m.Funcs {
		if strings.EqualFold(f.Name, name) {
			return f
		}
	}
	return nil
}

// succIDs lists every block of f as its ID followed by its successor IDs.
func succIDs(f *ir.Func) [][]int {
	out := make([][]int, len(f.Blocks))
	for i, b := range f.Blocks {
		row := []int{int(b.ID)}
		for _, e := range b.Term.Succs {
			row = append(row, int(e.To.ID))
		}
		out[i] = row
	}
	return out
}

// TestRouteSkipsIrreducible (P5b Part 0 17.9 H3): H3 leaves the irreducible Weave as before; its
// Release L2 blocks are the same with ResumeLoops on and off.
func TestRouteSkipsIrreducible(t *testing.T) {
	l1 := buildIR(t, project.Single("weave.bas", weaveSrc), ir.L1, ir.ProfileRelease, true, true)
	if f := funcNamed(l1, "Weave"); f == nil || !analysis.Loops(f).Irreducible {
		t.Fatal("Weave is not an irreducible function at L1")
	}
	var shapes [2][][]int
	for i, loops := range []bool{false, true} {
		m := buildIR(t, project.Single("weave.bas", weaveSrc), ir.L2, ir.ProfileRelease, true, loops)
		f := funcNamed(m, "Weave")
		if f == nil || !f.Resumable {
			t.Fatalf("Loops %v: Weave is missing or not resumable", loops)
		}
		shapes[i] = succIDs(f)
	}
	if !reflect.DeepEqual(shapes[0], shapes[1]) {
		t.Errorf("ResumeLoops changed the blocks of the irreducible Weave:\noff %v\non  %v", shapes[0], shapes[1])
	}
}
```

- [ ] **Step 5: Run the tests and see the invariant fail**

```bash
go test ./internal/wasbas/resume -run '(?i)(TestRouteInvariant|TestRouteSkipsIrreducible)' -count=1 -v
```
Expected:
- `TestRouteInvariant` FAILs with lines like `yield_resume_loops_nested ide: Weigh became irreducible` and bench lines such as `… ide: $main became irreducible`.
- `TestRouteSkipsIrreducible` PASSes already; it is a guard.

- [ ] **Step 6: Write `route.go`**

File: `internal/wasbas/resume/route.go`
```go
package resume

import (
	"slices"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// H3 of P5b Part 0 17.6, loop-safe resume entries (with Loops on). No state block jumps into a
// loop. The route of resume point k leaves S_k and enters each loop of its chain, the loops
// around its target outermost first, through the loop's preheader with route = k. A header that
// a route passes through tests its route param: -1, passed by every normal entry and every back
// edge, runs the header's original code; k goes on to the next hop of route k. The last hop
// continues at the target T_k (join_k, or fetch_k for a host call with a fetch import), or, for
// the shortcut, at the preheader of the innermost header with the jump args of join_k. A live
// value defined in the chain loop of depth d is reloaded from the frame in hop d, a live header
// param travels as the edge arg into its preheader, and every other live value keeps the load
// of S_k (CR H-1). repair then rebuilds SSA form with these definitions.

// routeHead is one header H on a route. pre is its preheader P_H and nOrig its param count before
// routing. When passed is set a route goes through H: H gets the i32 param route and the route
// test, its original values and terminator move to body, and hops[k] is the block that route k
// enters from H (nil when route k does not pass H).
type routeHead struct {
	h      *ir.Block
	loop   *analysis.Loop
	passed bool
	nOrig  int
	pre    *ir.Block
	route  *ir.Value
	body   *ir.Block
	hops   []*ir.Block
}

// routePlan is the route of resume point k. heads is its chain, outermost first, and short marks
// the shortcut. level[i] is the depth of the innermost chain loop that holds the definition of
// rp.live[i] (0 for none) and param[i] tells whether that definition is the param of the loop's
// header. hops[0] is S_k and hops[d] is entered from heads[d-1].
type routePlan struct {
	k     int
	rp    *resumePoint
	heads []*routeHead
	short bool
	level []int
	param []bool
	hops  []*ir.Block
}

// routing is the H3 plan of one function: the headers in loop forest order and one plan per
// resume point whose target lies in a loop.
type routing struct {
	heads []*routeHead
	plans []*routePlan
}

// routeDef is an extra definition for repair: val in block defines orig.
type routeDef struct {
	orig  *ir.Value
	block *ir.Block
	val   *ir.Value
}

// routeConst appends the i32 constant x to b.
func routeConst(b *ir.Block, x int64) *ir.Value {
	v := b.NewValue(ir.OpConstI32, ir.I32)
	v.AuxInt = x
	return v
}

// liveIndex returns the index i with resolve(rp.live[i]) == x, or -1.
func (r *rewriter) liveIndex(rp *resumePoint, x *ir.Value) int {
	for i, y := range rp.live {
		if r.resolve(y) == x {
			return i
		}
	}
	return -1
}

// planRoutes is item 1 of H3, run after every split and before fill. It returns nil when f is
// irreducible (H3 then leaves f as it is) or when no target lies in a loop. A target that is a
// loop header cannot occur (join and fetch blocks have one predecessor) and is skipped.
func (r *rewriter) planRoutes() *routing {
	fo := analysis.Loops(r.f)
	if fo.Irreducible {
		return nil
	}
	rt := &routing{}
	byLoop := map[*analysis.Loop]*routeHead{}
	for k, rp := range r.rps {
		target := rp.join
		if rp.fetch != nil {
			target = rp.fetch
		}
		inner := fo.Innermost(target)
		if inner == nil || inner.Header == target {
			continue
		}
		var chain []*analysis.Loop
		for l := inner; l != nil; l = l.Parent {
			chain = append(chain, l)
		}
		slices.Reverse(chain)
		n := len(chain)
		p := &routePlan{k: k, rp: rp, short: r.shortRoute(rp, inner.Header), level: make([]int, len(rp.live)), param: make([]bool, len(rp.live))}
		for i, x := range rp.live {
			c := r.resolve(x)
			for d := n; d >= 1; d-- {
				if chain[d-1].Contains(c.Block) {
					p.level[i] = d
					p.param[i] = c.Op == ir.OpParam && c.Block == chain[d-1].Header
					break
				}
			}
		}
		for d, l := range chain {
			hd := byLoop[l]
			if hd == nil {
				hd = &routeHead{h: l.Header, loop: l, hops: make([]*ir.Block, len(r.rps))}
				byLoop[l] = hd
			}
			if d < n-1 || !p.short {
				hd.passed = true
			}
			p.heads = append(p.heads, hd)
		}
		rt.plans = append(rt.plans, p)
	}
	if len(rt.plans) == 0 {
		return nil
	}
	for _, l := range fo.Loops {
		if hd := byLoop[l]; hd != nil {
			rt.heads = append(rt.heads, hd)
		}
	}
	return rt
}

// shortRoute reports the shortcut of item 2: the target is join_k, which has no params, holds
// only constants and jumps to the innermost header h with args that are those constants or
// values live at the resume point.
func (r *rewriter) shortRoute(rp *resumePoint, h *ir.Block) bool {
	j := rp.join
	if rp.fetch != nil || len(j.Params) != 0 || j.Term.Kind != ir.TermJump || j.Term.Succs[0].To != h {
		return false
	}
	for _, v := range j.Values {
		if !rematerializable(v) {
			return false
		}
	}
	for _, a := range j.Term.Succs[0].Args {
		if a.Block != j && r.liveIndex(rp, a) < 0 {
			return false
		}
	}
	return true
}

// applyRoutes is items 3 to 5 of H3, run after newEntry and before repair. Loop membership is
// that of planRoutes: an edge into a header from outside its loop goes to the preheader.
func (r *rewriter) applyRoutes(rt *routing) {
	f := r.f
	blocks := append([]*ir.Block(nil), f.Blocks...)
	headOf := map[*ir.Block]*routeHead{}
	for _, hd := range rt.heads {
		hd.nOrig = len(hd.h.Params)
		hd.pre = f.NewBlock()
		for _, p := range hd.h.Params {
			hd.pre.AddParam(p.Type)
		}
		if hd.passed {
			hd.pre.AddParam(ir.I32)
			hd.route = hd.h.AddParam(ir.I32)
		}
		headOf[hd.h] = hd
	}
	for _, b := range blocks {
		for i := range b.Term.Succs {
			e := &b.Term.Succs[i]
			hd := headOf[e.To]
			if hd == nil {
				continue
			}
			if !hd.loop.Contains(b) {
				e.To = hd.pre
			}
			if hd.passed {
				e.Args = append(e.Args, routeConst(b, -1))
			}
		}
	}
	for _, hd := range rt.heads {
		hd.pre.SetJump(hd.h, hd.pre.Params...)
		if !hd.passed {
			continue
		}
		hd.body = f.NewBlock()
		hd.body.Values = hd.h.Values
		for _, v := range hd.body.Values {
			v.Block = hd.body
		}
		hd.h.Values = nil
		hd.body.Term = hd.h.Term
		hd.h.Term = ir.Terminator{}
	}
	for _, p := range rt.plans {
		last := len(p.heads)
		if p.short {
			last--
		}
		p.hops = make([]*ir.Block, last+1)
		p.hops[0] = p.rp.state
		for d := 1; d <= last; d++ {
			p.hops[d] = f.NewBlock()
			p.heads[d-1].hops[p.k] = p.hops[d]
		}
	}
	for _, hd := range rt.heads {
		if hd.passed {
			r.routeTest(hd)
		}
	}
	loads := false
	for _, p := range rt.plans {
		if r.fillRoute(p) {
			loads = true
		}
	}
	if loads {
		r.routeVars = append(r.routeVars, r.fr)
	}
}

// routeTest ends the passed header with its route test: -1 runs the moved body, and each route
// k that passes the header goes on to its hop. Several routes are told apart by one compare per
// extra route, in k order (CR H-9).
func (r *rewriter) routeTest(hd *routeHead) {
	var ks []int
	for k, hop := range hd.hops {
		if hop != nil {
			ks = append(ks, k)
		}
	}
	h := hd.h
	if len(ks) == 0 {
		h.SetJump(hd.body)
		return
	}
	next := hd.hops[ks[len(ks)-1]]
	for i := len(ks) - 2; i >= 0; i-- {
		tb := r.f.NewBlock()
		c := tb.NewValue(ir.OpEq, ir.I32, hd.route, routeConst(tb, int64(ks[i])))
		tb.SetIf(c, ir.Edge{To: hd.hops[ks[i]]}, ir.Edge{To: next})
		next = tb
	}
	t := h.NewValue(ir.OpEq, ir.I32, hd.route, routeConst(h, -1))
	h.SetIf(t, ir.Edge{To: hd.body}, ir.Edge{To: next})
}

// fillRoute ends S_k and every hop of p. It records the frame loads of the hops as repair
// definitions and the call results of a non-host S_k as repair variables, and reports whether a
// hop loads from the frame (r.fr is then a repair variable too).
func (r *rewriter) fillRoute(p *routePlan) bool {
	rp, s := p.rp, p.rp.state
	n := len(p.heads)
	last := len(p.hops) - 1
	var res []*ir.Value
	if !rp.host {
		res = append(res, s.Term.Succs[1].Args...)
	}
	r.routeVars = append(r.routeVars, res...)
	loads := false
	got := make([]map[int]*ir.Value, last+1)
	valAt := func(d, i int) *ir.Value {
		if d == 0 {
			return s.Values[i]
		}
		if got[d] == nil {
			got[d] = map[int]*ir.Value{}
		}
		if g := got[d][i]; g != nil {
			return g
		}
		slot := r.layout.slotOf[rp.live[i]]
		g := p.hops[d].NewValue(ir.OpStructGet, r.layout.slots[slot], r.fr)
		g.Heap = r.frame
		g.AuxInt = int64(slot + 1)
		got[d][i] = g
		loads = true
		return g
	}
	supply := make([][]*ir.Value, n)
	for d, hd := range p.heads {
		supply[d] = make([]*ir.Value, hd.nOrig)
	}
	for i, x := range rp.live {
		l := p.level[i]
		if l == 0 || (p.short && l == n) {
			continue
		}
		c := r.resolve(x)
		if p.param[i] {
			supply[l-1][c.AuxInt] = valAt(l-1, i)
			continue
		}
		r.routeDefs = append(r.routeDefs, routeDef{orig: c, block: p.hops[l], val: valAt(l, i)})
	}
	for d := 0; d <= last; d++ {
		hop := p.hops[d]
		var to *ir.Block
		var args []*ir.Value
		switch {
		case d == n:
			to = rp.join
			if rp.fetch != nil {
				to = rp.fetch
			}
			args = res
		case p.short && d == n-1:
			hd := p.heads[d]
			to = hd.pre
			for _, a := range rp.join.Term.Succs[0].Args[:hd.nOrig] {
				if a.Block == rp.join {
					args = append(args, cloneConst(hop, a))
				} else {
					args = append(args, valAt(d, r.liveIndex(rp, a)))
				}
			}
			if hd.passed {
				args = append(args, routeConst(hop, -1))
			}
		default:
			hd := p.heads[d]
			to = hd.pre
			for j, v := range supply[d] {
				if v == nil {
					v = zeroValue(hop, hd.h.Params[j].Type)
				}
				args = append(args, v)
			}
			args = append(args, routeConst(hop, int64(p.k)))
		}
		if d == 0 && !rp.host {
			hop.SetIf(hop.Term.Cond, ir.Edge{To: rp.exit}, ir.Edge{To: to, Args: args})
		} else {
			hop.SetJump(to, args...)
		}
	}
	return loads
}
```

Notes for the implementer. These are facts the code relies on; there are no choices to make here.
- **`fill`'s state block.** `fill` (`rewrite.go:257-292`) puts the `len(rp.live)` frame gets first in `S_k`. Their slot type is the value's real type, so `valAt(0, i)` is `S_k.Values[i]`.
- **The non-host `S_k`.** It ends `if mode.check then exit_k else join_k(res)`, so its results are `Succs[1].Args`.
- **The `-1` on `join_k`'s jump.** Step 2 of `applyRoutes` may append a `-1` to `join_k`'s jump into a passed `Hn`. The shortcut therefore reads only the first `nOrig` args.
- **Level-n values in a shortcut.** In a shortcut, every live value of level `n` is one of the jump args. A value defined in `Hn`'s loop cannot be live-in at `Hn` in valid SSA.

- [ ] **Step 7: Hook routing into `rewriteFunc`**

Edit: `internal/wasbas/resume/rewrite.go`
Old:
```go
type rewriter struct {
	m      *ir.Module
	f      *ir.Func
	frame  *ir.HeapType
	layout frameLayout
	rps    []*resumePoint
	repl   map[*ir.Value]*ir.Value
	fr     *ir.Value
	entry  *ir.Block
}
```
New:
```go
type rewriter struct {
	m      *ir.Module
	f      *ir.Func
	frame  *ir.HeapType
	layout frameLayout
	rps    []*resumePoint
	repl   map[*ir.Value]*ir.Value
	fr     *ir.Value
	entry  *ir.Block

	// routeDefs and routeVars are the extra repair inputs of H3 (route.go): frame loads in
	// hops, and values that a route carries from S_k (call results, the frame).
	routeDefs []routeDef
	routeVars []*ir.Value
}
```

Edit: `internal/wasbas/resume/rewrite.go`
Old:
```go
	for k, rp := range r.rps {
		if err := r.split(k, rp); err != nil {
			return err
		}
	}
	r.fill()
	r.newEntry()
	f.ComputePreds()
	r.repair()
```
New:
```go
	for k, rp := range r.rps {
		if err := r.split(k, rp); err != nil {
			return err
		}
	}
	var rt *routing
	if loops {
		rt = r.planRoutes()
	}
	r.fill()
	r.newEntry()
	if rt != nil {
		r.applyRoutes(rt)
	}
	f.ComputePreds()
	r.repair()
```

- [ ] **Step 8: Feed the extra definitions and variables to `repair`**

Edit: `internal/wasbas/resume/resume.go`
Old:
```go
			rv.defs[rp.state] = rp.state.Values[i]
		}
	}
	if len(vars) == 0 {
		return
	}
```
New:
```go
			rv.defs[rp.state] = rp.state.Values[i]
		}
	}
	for _, d := range r.routeDefs {
		rv := byOrig[d.orig]
		if rv == nil {
			rv = &repairVar{orig: d.orig, defs: map[*ir.Block]*ir.Value{}}
			byOrig[d.orig] = rv
			vars = append(vars, rv)
		}
		rv.defs[d.block] = d.val
	}
	for _, x := range r.routeVars {
		if byOrig[x] == nil {
			rv := &repairVar{orig: x, defs: map[*ir.Block]*ir.Value{}}
			byOrig[x] = rv
			vars = append(vars, rv)
		}
	}
	if len(vars) == 0 {
		return
	}
```

- [ ] **Step 9: Run the route tests and the goldens**

```bash
go test ./internal/wasbas/resume -run '(?i)(TestRouteInvariant|TestRouteSkipsIrreducible|TestWrapFuelHeaders|TestRematConsts|TestL2Goldens)' -count=1 -v
git status --porcelain -- internal/wasbas/testdata/l2
```
Expected:
- All five tests `--- PASS`, and `git status` prints nothing (CR H-6).
- `TestRouteInvariant` passes in all four settings; with `ResumeLoops` off, the nested program breaks the invariant.

- [ ] **Step 10: Packages, conformance, Node and the differential**

```bash
go test ./internal/wasbas/resume ./internal/wasbas/interp ./internal/wasbas/codegen ./internal/wasbas/compiler -count=1
go test ./internal/wasbas/conformance -count=1
npm run test:wasbas
WASBAS_PASS_DIFF=1 go test ./internal/wasbas/conformance -run '(?i)(TestPassDifferential)' -count=1
```
Expected:
- **Go:** every package `ok`. Conformance builds every case with routing on, including the two new cases and their line-40 error.
- **Node:** OK. Every conformance case runs in debug, ide (chaos 1–3) and release, and the demos too, so V8 executes the routed loops and suspends at random slices.
- **Differential:** `ok`. The `-resumeloops` run agrees with the `.out` files.
- **Under load:** on WB5006/WB5008, rerun with `-p 1 -parallel 4`.

- [ ] **Step 11: Format and vet**

```bash
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/...
```
Expected: no output. If gofmt lists a file, run `gofmt -w` on that file and rerun this step.

- [ ] **Step 12: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): loop-safe resume entries through preheaders and route params (P5b H3)" -- internal/wasbas/resume/route.go internal/wasbas/resume/route_test.go internal/wasbas/resume/rewrite.go internal/wasbas/resume/resume.go internal/wasbas/testdata/conformance/yield_resume_loops_nested.bas internal/wasbas/testdata/conformance/yield_resume_loops_nested.out internal/wasbas/testdata/conformance/yield_resume_loops_qb.bas internal/wasbas/testdata/conformance/yield_resume_loops_qb.out internal/wasbas/testdata/conformance/yield_resume_loops_sibling.bas internal/wasbas/testdata/conformance/yield_resume_loops_sibling.out internal/wasbas/testdata/conformance/yield_resume_loops_module.bas internal/wasbas/testdata/conformance/yield_resume_loops_module.out
```
Expected:
- `detect-changes` lists `rewriter`, `rewriteFunc` and `repair`, plus the new `routeHead`, `routePlan`, `routing`, `routeDef`, `routeConst`, `liveIndex`, `planRoutes`, `shortRoute`, `applyRoutes`, `routeTest`, `fillRoute` and the two tests.
- PARTIAL is expected; note it.
- The helper prints one commit with the eight files.

---

### Task H4: wasm peepholes P1 and P3

**Files:**
- Create: `internal/wasbas/codegen/peephole.go`
- Modify: `internal/wasbas/codegen/locals.go` (field `negCond`; hooks in `newFctx`, `edge`, `values`), `internal/wasbas/codegen/structure.go` (the `TermIf` hook in `term`)
- Test: `internal/wasbas/codegen/peephole_test.go`

**Minimal test (§17.9 H4):** with `Peephole` on, a loop function has:
- no `local.get x; local.set x` edge copy;
- no i32 negation right before an `if`.

With `Peephole` off, both shapes come back.

**Tests this task breaks:** none. The codegen tests build with `Options{Profile: …}`, where `Peephole` is false. `select.go` is not touched (§17.3).

- [ ] **Step 1: Impact checks for the edited symbols**

```bash
for s in fctx newFctx edge values term; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected:
- One result per symbol. `edge`, `values` and `term` are ambiguous (`term` is also in `opt/sccp.go`).
- On HIGH or CRITICAL, stop and report. On UNKNOWN, confirm and go on:

```bash
git grep -nE "newFctx\(|\.edge\(|\.values\(|s\.term\(|fctx\{" -- internal/wasbas/codegen
```
Expected:
- `codegen_test.go:136`, `:138`, `:330`, `:334`;
- `locals.go:37`, `:38`;
- `resumable.go:35`;
- `structure.go:118`, `:121`, `:194`;
- `structure_test.go:13`, `:136`.

No signature changes.

- [ ] **Step 2: Write the failing test**

File: `internal/wasbas/codegen/peephole_test.go`
```go
package codegen

import (
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/wasm"
)

// skipModule (L1): Skip(n) sums every i in 1..n that is no multiple of 3. Both conditions are
// BASIC truth values (the i32 neg of a compare), and the latch that skips passes acc to the
// header unchanged. $main stores Skip(10) in @out.
func skipModule() (*ir.Module, *ir.Func) {
	m := ir.NewModule("skip")
	m.Level = ir.L1
	g := m.AddGlobal("out", ir.I32)
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	f := m.NewFunc("Skip", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	n := b0.Params[0]
	b1, b2, b3, b4 := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	z := i32c(b0, 0)
	b0.SetJump(b1, z, z)
	i := b1.AddParam(ir.I32)
	acc := b1.AddParam(ir.I32)
	more := builder{b1}.v(ir.OpLt, ir.I32, i, n)
	b1.SetIf(builder{b1}.v(ir.OpNeg, ir.I32, more), ir.Edge{To: b2}, ir.Edge{To: b4})
	i1 := builder{b2}.v(ir.OpAdd, ir.I32, i, i32c(b2, 1))
	r := builder{b2}.v(ir.OpRemS, ir.I32, i1, i32c(b2, 3))
	eq := builder{b2}.v(ir.OpEq, ir.I32, r, i32c(b2, 0))
	b2.SetIf(builder{b2}.v(ir.OpNeg, ir.I32, eq), ir.Edge{To: b1, Args: []*ir.Value{i1, acc}}, ir.Edge{To: b3})
	b3.SetJump(b1, i1, builder{b3}.v(ir.OpAdd, ir.I32, acc, i1))
	b4.SetReturn(acc)
	mb := main.Entry()
	c := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 10))
	c.Func = f
	gs := builder{mb}.v(ir.OpGlobalSet, ir.Void, c)
	gs.Global = g
	mb.SetReturn()
	return m, f
}

// peepBody lowers a fresh skipModule for Release, emits it with Peephole set to peep and returns
// the decoded body of Skip.
func peepBody(t *testing.T, peep bool) []insn {
	t.Helper()
	m, f := skipModule()
	if err := resume.Lower(m, resume.Options{Profile: ir.ProfileRelease}); err != nil {
		t.Fatalf("resume.Lower: %v", err)
	}
	out, err := Emit(m, Options{Profile: ir.ProfileRelease, Peephole: peep})
	if err != nil {
		t.Fatalf("Emit: %v", err)
	}
	if err := wasm.Validate(out.Wasm); err != nil {
		t.Fatalf("Validate: %v", err)
	}
	mod, err := wasm.Decode(out.Wasm)
	if err != nil {
		t.Fatalf("Decode: %v", err)
	}
	return decodeInsns(t, mod.Code[f.Index].Body)
}

// selfCopies counts the pairs "local.get k; local.set k".
func selfCopies(ins []insn) int {
	n := 0
	for k := 0; k+1 < len(ins); k++ {
		if ins[k].op == wasm.OpLocalGet && ins[k+1].op == wasm.OpLocalSet && ins[k].imm == ins[k+1].imm {
			n++
		}
	}
	return n
}

// negIfs counts i32 negations that feed an if:
// "i32.const 0; local.get; i32.sub; local.set t; local.get t; if".
func negIfs(ins []insn) int {
	n := 0
	for k := 0; k+6 <= len(ins); k++ {
		w := ins[k : k+6]
		if w[0] == (insn{op: wasm.OpI32Const}) && w[1].op == wasm.OpLocalGet && w[2].op == wasm.OpI32Sub &&
			w[3].op == wasm.OpLocalSet && w[4] == (insn{op: wasm.OpLocalGet, imm: w[3].imm}) && w[5].op == wasm.OpIf {
			n++
		}
	}
	return n
}

// TestPeephole (P5b-7, Part 0 17.9 H4): with Peephole on, the loop function Skip has no edge copy
// of a local into itself and no i32 negation right before an if; with it off, both shapes come
// back (two negations, and at least the acc copy of the skipping latch).
func TestPeephole(t *testing.T) {
	off := peepBody(t, false)
	on := peepBody(t, true)
	if got := selfCopies(off); got < 1 {
		t.Errorf("Peephole off: %d self copies, want at least 1", got)
	}
	if got := negIfs(off); got != 2 {
		t.Errorf("Peephole off: %d negations before an if, want 2", got)
	}
	if got := selfCopies(on); got != 0 {
		t.Errorf("Peephole on: %d self copies, want 0", got)
	}
	if got := negIfs(on); got != 0 {
		t.Errorf("Peephole on: %d negations before an if, want 0", got)
	}
	if len(on) >= len(off) {
		t.Errorf("Peephole on: %d instructions, off: %d; want fewer", len(on), len(off))
	}
}
```

- [ ] **Step 3: Run the test and see it fail**

```bash
go test ./internal/wasbas/codegen -run '(?i)(TestPeephole)' -count=1 -v
```
Expected: FAIL with `Peephole on: 1 self copies, want 0`, `Peephole on: 2 negations before an if, want 0` and the instruction-count line.

- [ ] **Step 4: Write `peephole.go`**

File: `internal/wasbas/codegen/peephole.go`
```go
package codegen

import "aurago/internal/wasbas/ir"

// The wasm peepholes of P5b-7 (Part 0 17.6 H4) run when Options.Peephole is set. P1: an edge arg
// that already sits in the target param's local is not copied. P3: an if on "neg x" (i32, in the
// if's block, with no other use) branches on x, and the neg is not emitted.

// peepNegConds marks the negations that P3 folds. newFctx calls it after counting uses and before
// assigning locals: a folded neg gets no local, and the last use of its operand moves to the end
// of the block, so a pooled operand local stays held until the if reads it.
func (fc *fctx) peepNegConds(last map[*ir.Value]int) {
	for _, b := range fc.f.Blocks {
		c := b.Term.Cond
		if b.Term.Kind != ir.TermIf || c == nil || c.Op != ir.OpNeg || c.Block != b || c.Type.Kind != ir.KI32 || fc.uses[c] != 1 {
			continue
		}
		fc.uses[c] = 0
		if x := c.Args[0]; last[x] < len(b.Values) {
			last[x] = len(b.Values)
		}
		if fc.negCond == nil {
			fc.negCond = map[*ir.Value]bool{}
		}
		fc.negCond[c] = true
	}
}

// cond pushes the condition of an if: the operand x of a neg that P3 folded, else c itself.
func (fc *fctx) cond(c *ir.Value) {
	if fc.negCond[c] {
		c = c.Args[0]
	}
	fc.get(c)
}

// edgeNoSelfCopy is edge with P1: args whose local is the target param's own local are left out
// of the parallel copy. Block params have locals of their own, so no other set of this copy
// writes that local and the value stays where it is.
func (fc *fctx) edgeNoSelfCopy(e ir.Edge) {
	var keep []int
	for i, x := range e.Args {
		if l, ok := fc.local[x]; ok {
			if pl, pok := fc.local[e.To.Params[i]]; pok && l == pl {
				continue
			}
		}
		keep = append(keep, i)
	}
	for _, i := range keep {
		fc.get(e.Args[i])
	}
	for j := len(keep) - 1; j >= 0; j-- {
		fc.a.LocalSet(fc.local[e.To.Params[keep[j]]])
	}
}
```

- [ ] **Step 5: Hook the peepholes into `locals.go` and `structure.go`**

Edit: `internal/wasbas/codegen/locals.go`
Old:
```go
	err     error
	// fuel is the i32 local that caches $wb_fuel; hasFuel is set when f has an OpFuelDec
	// (P5 Part 0 §6.1).
	fuel    uint32
	hasFuel bool
}
```
New:
```go
	err     error
	// fuel is the i32 local that caches $wb_fuel; hasFuel is set when f has an OpFuelDec
	// (P5 Part 0 §6.1).
	fuel    uint32
	hasFuel bool
	// negCond holds the i32 negations that peephole P3 folds into their if (peephole.go).
	negCond map[*ir.Value]bool
}
```

Edit: `internal/wasbas/codegen/locals.go`
Old:
```go
			for _, x := range e.Args {
				note(x, b, end)
			}
		}
	}
	for i, b := range f.Blocks {
```
New:
```go
			for _, x := range e.Args {
				note(x, b, end)
			}
		}
	}
	if g.o.Peephole {
		fc.peepNegConds(last)
	}
	for i, b := range f.Blocks {
```

Edit: `internal/wasbas/codegen/locals.go`
Old:
```go
func (fc *fctx) edge(e ir.Edge) {
	for _, x := range e.Args {
		fc.get(x)
	}
```
New:
```go
func (fc *fctx) edge(e ir.Edge) {
	if fc.g.o.Peephole {
		fc.edgeNoSelfCopy(e)
		return
	}
	for _, x := range e.Args {
		fc.get(x)
	}
```

Edit: `internal/wasbas/codegen/locals.go`
Old:
```go
func (fc *fctx) values(b *ir.Block) error {
	for _, v := range b.Values {
		fc.value(v)
```
New:
```go
func (fc *fctx) values(b *ir.Block) error {
	for _, v := range b.Values {
		if fc.negCond[v] {
			continue
		}
		fc.value(v)
```

Edit: `internal/wasbas/codegen/structure.go`
Old:
```go
	case ir.TermIf:
		fc.get(t.Cond)
		a.If(wasm.BlockEmpty)
```
New:
```go
	case ir.TermIf:
		fc.cond(t.Cond)
		a.If(wasm.BlockEmpty)
```

With `Peephole` off:
- `negCond` stays nil, so `values` and `cond` behave exactly as before;
- `edge` takes its old path;
- `newFctx` skips the hook.

The bytes are therefore unchanged.

- [ ] **Step 6: Run the test**

```bash
go test ./internal/wasbas/codegen -run '(?i)(TestPeephole|TestFuelLocal|TestLocalsPoolAndMarks)' -count=1 -v
```
Expected: all three `--- PASS`.

- [ ] **Step 7: Packages, conformance, Node and the differential**

```bash
go test ./internal/wasbas/resume ./internal/wasbas/interp ./internal/wasbas/codegen ./internal/wasbas/compiler -count=1
go test ./internal/wasbas/conformance -count=1
npm run test:wasbas
WASBAS_PASS_DIFF=1 go test ./internal/wasbas/conformance -run '(?i)(TestPassDifferential)' -count=1
```
Expected:
- Every package `ok`.
- Node OK: every case in all profiles, chaos included, and the demos with the peepholes on.
- Differential `ok`: the `-peephole` run agrees.
- On WB5006/WB5008 under load, rerun with `-p 1 -parallel 4`.

- [ ] **Step 8: Format and vet**

```bash
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/...
```
Expected: no output. If gofmt lists a file, run `gofmt -w` on that file and rerun this step.

- [ ] **Step 9: Measure (Part 0 §17.6, not gated, P5-4)**

```bash
npm run bench:wasbas -- --runs 3
```
Expected:
- The kernel table (`kernel, js ms, release ms, rel/js, ide ms, ide/rel, debug ms, dbg/rel, release B`) and the `suspend5` line.
- Every checksum equals JS. No file is written without `--json`/`--fill`.
- Note the `ide/rel` cell of every kernel row and the `suspend5` line.

- [ ] **Step 10: Commit with the IDE-Run vs Release line**

Replace every `<r>` with the `ide/rel` cell of that kernel's row from Step 9. Replace `<suspend5>` with the `suspend5` line as printed.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): wasm peepholes P1 and P3 (P5b H4)" -m "bench:wasbas --runs 3, IDE-Run vs Release (ide/rel): fannkuch <r>, mandelbrot <r>, nbody <r>, sieve <r>, spectralnorm <r>, sprites <r>, strings <r>; <suspend5>. Not gated (P5-4); K3 reports." -- internal/wasbas/codegen/peephole.go internal/wasbas/codegen/peephole_test.go internal/wasbas/codegen/locals.go internal/wasbas/codegen/structure.go
```
Expected:
- `detect-changes` lists `fctx`, `newFctx`, `edge`, `values` and `term`, plus the new `peepNegConds`, `cond`, `edgeNoSelfCopy`, `skipModule`, `peepBody`, `selfCopies`, `negIfs` and `TestPeephole`.
- PARTIAL is expected; note it.
- The helper prints one commit with the four files, and the message carries the bench paragraph.

- [ ] **Step 11: After-batch checks (batch 10 ★, Part 0 §11)**

```bash
go test ./internal/wasbas/... ./cmd/wasbas-dev -count=1
npm run test:wasbas
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/... ./cmd/wasbas-dev
```
Expected:
- Every package `ok`, Node OK, and gofmt and vet print nothing.
- `TestBuildStopsAtDeadline` is wall-clock sensitive: rerun it alone before counting it.
- On WB5006/WB5008, rerun `conformance`, `examples` and `manual` with `-p 1 -parallel 4`.
- Then the coordinator runs the combined ★ review of H1–H4 (reader-agent).

## Self-review

**Part 0 coverage.**
- **§17.6 H1:**
  - Copies are made per use, before the use; terminator copies go at the block end.
  - The check covers other blocks and uses after a resume point (`seen`). Unused moved constants are removed.
  - `OpConstStr` is excluded because it allocates.
  - The hook sits before `computeLiveness`.
- **H2:**
  - There is one `W` per dominating `H`, with `H`'s param types and `jump H(ps)`.
  - The slow blocks and all edges from blocks `H` does not dominate go to `W`.
  - Thin exit checks and entry checks are unchanged.
  - It runs right after `loopFuel`.
- **H3:**
  - **Item 1:** the plan is computed after the splits and before `fill`. An irreducible function is left alone. The target block has the same loops as `join`.
  - **Item 2:** the shortcut needs no params and only constants in `join`, and ends at `P_Hn` with the jump args (constants copied into the hop).
  - **Item 3:** every routed header gets a preheader. Entries are taken from the forest of item 1, so `!Contains` is the same as "H does not dominate" in a reducible graph.
  - **Item 4:** passed headers get the route param. Back edges and outside entries pass `-1`, the body moves out, and the header runs the test (CR H-9).
  - **Item 5:** hops, with CR H-1.
  - **Item 6:** `repair` is unchanged apart from the extra definitions and variables.
  - **Item 7:** `TestRouteInvariant`.
- **P5b-7:** P1 and P3 (CR H-4).
- **Measurement:** H4 Step 9/10.

**§17.9 rows:**
- **H1:** `TestRematConsts`.
- **H2:** `TestWrapFuelHeaders` (CR H-10).
- **H3:**
  - `TestRouteInvariant` (bench programs, the two hand-written functions, both conformance programs, four settings, teeth);
  - `TestRouteSkipsIrreducible`;
  - two programs (CR H-2, H-3).
- **H4:** `TestPeephole`, on and off.

**Toggles off.** Every new path is guarded by `loops`, `o.Loops` or `Peephole`. `loopFuel` reproduces `insertLoopFuel` check for check. The L2 goldens are checked after H1 and H3 (CR H-6), and the P5b-3 differential covers `-resumeloops` and `-peephole`.

**Correctness argument for H3.**
- **Routes are pure.** Route blocks hold only constants, compares and frame `struct.get`s on the popped frame. `OpSaveFrame` is `struct.new`, so after an `again` call `r.fr` still holds state `k`'s slots. A route therefore re-executes nothing.
- **Every live value has a definition on the route.** On route `k`, each value live at the resume point is defined before the target by one of:
  - the `S_k` load (level 0);
  - the hop-`d` load (level `d`, within loop `d-1` and outside loop `d`);
  - the edge into `P_H`, which the header param receives.

  Values not live at the resume point cannot be read before they are redefined, by the definition of liveness.
- **Normal runs are unchanged.** They pass `-1` everywhere and take the original paths.
- **Repair.** It is the existing pruned SSA reconstruction over more definitions.
  - The definitions of `r.fr` and the results sit outside all loops, so their phis land only in the outermost preheaders, never on a header.
  - Hop loads sit right before an inner preheader, so their phis land in that preheader, the joins or the exits.
- **Reducibility.** The new edges are:
  - `S_k` to `P_0` (outside every loop);
  - hop `d` (dominated by `H_{d-1}`) to `P_d` to `H_d`;
  - hop `n` to `T_k`.

  No new cycle has a second entry. A function that was reducible stays reducible, and codegen's region planner keeps each loop nest in one region; the outermost `P_0` becomes a region entry (one cross-region jump per loop entry).
- **Results flow on the route only.** Results of a non-host `S_k` reach hop `n` through the phi at `P_0`. On normal paths, that phi holds zero and nobody reads it.

**H4 correctness.**
- **P1:** a skipped copy leaves the param's own local in place. No other param shares that local, and gets happen before sets.
- **P3:** for i32, `neg x != 0` holds exactly when `x != 0`.
  - The neg has a single use and sits in the same block, so skipping it removes nothing else.
  - Extending `last[x]` keeps a pooled operand local from being reused before the `if` reads it.

**Determinism (P5-21).** Every map is used for lookup only. All iteration runs over `f.Blocks`, `fo.Loops`, `r.rps`, the `rp.live` order or the `checks` order. Wrappers, preheaders, bodies, hops and compare blocks are appended in those orders.

**gofmt and source rules.**
- New structs have no interior comments and uniform alignment. The two new `rewriter` fields form their own section after a blank line. `negCond` has seven characters, like `hasFuel`, so the alignment is unchanged.
- Binary operators in multi-argument calls are compact, following the existing code.
- There are no doc-comment lists and no backslash-u escapes; only the standard library is used.

**Risks and costs.**
- **Passed headers cost a little per iteration.** They pay one i32 constant copy on the back edge and one `eq`/`if` per iteration. Innermost loops whose only resume point is the `wb.slice` shortcut pay nothing.
- **Dead loads in host state blocks.** The `S_k` loads of level ≥ 1 values are dead in host state blocks, but they are kept for the non-host exit path.
- **H2 on irreducible graphs.** H2 can add wrappers to irreducible functions; they only forward their params.
- **Bench numbers.** The figures are recorded for K3 and are not gated.

**Placeholder scan.** The only placeholders are the bench numbers in H4 Step 10. They are measured values, and that step says how to fill them in.
