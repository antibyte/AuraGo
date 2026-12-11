# WasBas P5b — Part G: escape analysis and scalar replacement of TYPE values

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace F1's `opt/sra.go` stub with the `sra` pass of §17.5 and P5b-4.
- A TYPE value (a `struct.new` of a heap whose name starts with `T_`) that never escapes loses its object. Each of its fields becomes an SSA value, and its `struct.new`, `struct.get`, `struct.set` and `copy` values disappear, along with its ref block params.
- No program output, error number or error line changes.
- G1 adds exactly the §17.9 tests: three unit tests and two conformance programs.
- No `.l1.ir` golden changes, and the Generate step checks this.

**Architecture:** `sra` runs per function in the fixpoint after `copyprop`, as F1 placed it. It uses no Effects. One run has five phases.
1. **Quick exit.** If the function has no `T_` `struct.new`, `sra` returns false at once. Otherwise, if some block is unreachable, it calls `f.RemoveUnreachable()` first (§5.0 rule 2), so that every edge into a new param comes from a block the walks visit.
2. **Webs.** A union-find over slice indices joins every `T_` reference with:
   - the operand of a `copy`;
   - every edge argument into a param.

   A web is a candidate only if all of these hold:
   - it holds a `struct.new`;
   - its members are `struct.new`, `copy` and params of blocks other than the entry, all of one heap;
   - every use of a member is Args[0] of a `struct.get`/`struct.set` of that heap, the operand of a `copy`, or an edge argument into a param of the same web.

   Everything else escapes the whole web (§17.5, recon G E1–E6; see CR G-1 for Args[1] of `struct.set`). Candidates are taken in web order until `sraMaxWork` (blocks × (webs + fields), 1<<20) would be exceeded.
3. **Placement.** This is pruned SSA, copied from promote's `place` into `sra` methods.
   - **Field defs:** a field is defined by the web's `struct.new` (all fields, from its operands) and by a `struct.set` of that field.
   - **Liveness:** it follows the predecessors computed from the terminators.
   - **Field params:** they go on the iterated dominance frontier of the def blocks, where the field is live on entry.
   - **Merge blocks:** each web also gets its merge blocks, the unpruned iterated dominance frontier of its `struct.new` blocks.
4. **Identity check (CR G-2).** One web can hold several objects: a `struct.new` in a loop, or two `struct.new` values joined by a param. A dominator walk gives every object a token:
   - a `struct.new` starts a new token, and so does a merge block;
   - a param takes its block's token;
   - a copy takes its operand's token.

   The web fails unless all of these hold:
   - every `struct.get`/`struct.set` and every edge argument refers to the object whose fields are being tracked;
   - every read field and every edge into a field param has a value.

   This is what makes "one SSA variable per field" sound.
5. **Rewrite.** This is promote's `rename`, copied into an `sra` method.
   - Field params are added in fixed order: web, field, block.
   - A dominator walk then:
     - sets the slots at a `struct.new` from its operands, and at a `struct.set` from Args[1];
     - replaces each `struct.get` through `analysis.UseMap.Replace`;
     - appends the slot values on edges into blocks with field params.
   - `filterValues` drops the dead values, and `removeParam` drops the web's params from high index to low.

Other properties:
- **Determinism:** maps are only looked up; every order comes from `f.Blocks`, `b.Values`, slices and `DomTree.Children` (P5-21).
- **Nested TYPEs** need no special code. The inner object escapes while it is an operand of the outer `struct.new`. Once the outer web is replaced, a later fixpoint round finds the inner object unstored and replaces it too (recon G question 6). `opt_sra_local` (`Nest`) covers this.
- **The differential's `pass-sra` run** is base + `sra` without inline. Every TYPE object there is a `$new_*` call result, which escapes, so that run checks only that `sra` is harmless. Real coverage comes from `TestConformance` (L1 IDE-Run, L2 chaos 1–3, L2-Release), Node and `TestDemos`.

**Tech Stack:** Go 1.27.4, module `aurago`, standard library only; packages `ir`, `analysis`, `opt`, `interp`, `host`, `rtlib`; the conformance harness and the IR golden test. Git Bash runs the commit helper.

**Tasks and batches** (Part 0 §17.10):

| Task | Batch | Needs |
|---|---|---|
| G1 | 9 ★ | batch 8 (F1's `opt/sra.go` stub, the `sra` row and fixpoint entry) |

**Files:**
- Rewrite `internal/wasbas/opt/sra.go`: the `sra` pass, which replaces the F1 stub (G1)
- Create `internal/wasbas/opt/sra_test.go`: the three §17.9 G1 tests (G1)
- Create `internal/wasbas/testdata/conformance/opt_sra_local.bas` + `.out`: TYPE values in a loop with `Sleep 0`, a ByVal copy, a swap through a temporary, a nested TYPE (G1)
- Create `internal/wasbas/testdata/conformance/opt_sra_escape.bas` + `.out`: a ByRef array element, a module global used in a Sub, a Function result (G1)
- `internal/wasbas/testdata/ir/*.l1.ir`: none may change; the Generate step checks it (G1)

---

## Part 0 change requests

**CR G-1 — Args[1] of a `struct.set` always escapes (amends §17.5 "Webs").**
- **Proposed:** drop the clause "and Args[1] of a `struct.set` whose target is in the same web" from the allowed uses. A web member stored as a field value escapes its web, whatever the target.
- **Evidence:**
  - `lower/structs.go:12-20`: `declareStructs` creates the `T_` heaps in dependency order, nested TYPEs first, so no TYPE has a field of its own heap.
  - `ir/verify.go:735-740`: Args[1] of `struct.set` must have the field's type. The clause can therefore only match a field of type `ref $T_X` inside `$T_X`, which lowering never creates.
  - Recon G §3.3 is the source of the clause.
- **Reason:**
  - The clause never matches lowered IR.
  - For hand-built IR, the field-variable rewrite cannot model a member that sits inside a field. A later `struct.get` of that field yields a reference whose identity the pass does not track.
  - Treating the use as an escape is sound and loses nothing.

**CR G-2 — one more rejection rule: every access must be on the tracked object (adds to §17.5 "Webs"/"Rewrite").**
- **Proposed:** add one rule. A candidate web is also left alone when any of these holds:
  - one of its `struct.get`/`struct.set` values does not refer to the object whose fields the rewrite tracks at that point;
  - one of its edge arguments does not refer to that object;
  - a field is read before it has a value.

  `check` decides this with object tokens (see Architecture, phase 4).
- **Evidence:** §17.5 "Rewrite" keeps one SSA variable per field, so it assumes that only one object of a web is in use at any point. The web rule alone (copies and edge arguments) does not guarantee this. Example:

  ```
  b0: o1 = struct.new $T_P(1); o2 = struct.new $T_P(2); if c then b1(o1) else b1(o2)
  b1(p): x = struct.get $T_P.n p; y = struct.get $T_P.n o1
  ```

  `o1`, `o2` and `p` form one web. One variable for `n` cannot give both `x` and `y`. The same happens with a `Dim` in a loop when a value from an earlier iteration is read after the new one.
- **Reason:** soundness ("when in doubt, treat a use as escaping"). The cost is linear in blocks × candidate slots, inside `sraMaxWork`. The patterns lowering produces pass the check: `Dim` at the top of a block or loop body, ByVal copy-in, inlined `$new_`/`$copy_`/Function results, and Braun phis of one variable.

### Task G1: sra — scalar replacement of TYPE values that do not escape

**Files:**
- Modify (full rewrite): `internal/wasbas/opt/sra.go`
- Create: `internal/wasbas/opt/sra_test.go`
- Create: `internal/wasbas/testdata/conformance/opt_sra_local.bas`, `internal/wasbas/testdata/conformance/opt_sra_local.out`, `internal/wasbas/testdata/conformance/opt_sra_escape.bas`, `internal/wasbas/testdata/conformance/opt_sra_escape.out`

**Minimal tests (§17.9 G1, exactly these):**
- `sra_test.go` has three tests:
  - `TestSRALocalWeb`: a local TYPE web disappears, and the interpreter prints the same with and without `sra`.
  - `TestSRAEscapes`: objects that escape through a call, a global and `data.set` are left alone.
  - `TestSRADiamond`: two `struct.new` values meeting in one param become one param per field.
- Two conformance programs, `opt_sra_local` and `opt_sra_escape` (recon G §4).

**Tests this task breaks and fixes:** none. Why:
- The `sra` row, name and error-text pins were updated by F1.
- These tests contain no TYPE, so `sra` returns at its first check:
  - `TestPipelineRounds` and `TestRunOnLoweredPrograms` (`foldSrc`, `registryLoopSrc`);
  - every IR golden;
  - the `cmd/wasbas-dev` tests (they pin no TYPE IR).
- These tests run TYPE programs through `sra` and check only output:
  - `interp` `TestPipelineL0L1` ("types");
  - the `lower` TYPE cases;
  - the `type_*` and `qb_*` conformance cases;
  - `TestDemos`.
- The hand-built `T_P` modules in `codegen`, `interp` and `ir` tests never run opt.

- [ ] **Step 1: Impact check for the rewritten function**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "sra" --direction upstream --repo .
```
Expected:
- One result, `sra` in `internal/wasbas/opt/sra.go`, with the caller `pipeline` (the fixpoint list in `opt.go`) or UNKNOWN. UNKNOWN is likely because the call goes through the `pass.run` function value.
- On HIGH or CRITICAL, stop and report; the coordinator decides (§12).
- On UNKNOWN, confirm with this command and go on:

```bash
git grep -n -w "sra" -- internal/wasbas/opt
```
Expected, with line numbers after batch 8:
- `opt.go:168` (`{name: "sra", on: o.SRA, run: sra}`), the only call site;
- `registry.go:30` and `:44` (comment and row strings);
- `registry_test.go:46`, `:54`, `:58`, `:59` (strings);
- `sra.go:5` and `:8` (the stub itself).

The signature `func sra(pc *passCtx, f *ir.Func) bool` stays, so nothing else changes.

- [ ] **Step 2: Write the failing unit tests and the two conformance programs**

File: `internal/wasbas/opt/sra_test.go`
```go
package opt

import (
	"context"
	"strings"
	"testing"
	"unicode/utf16"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
)

const sraWalkSrc = `Type Pt
  X As Integer
  Y As Integer
  Tag As String
End Type
Function Walk(n As Integer) As Integer
  Dim p As Pt
  Dim i As Integer
  p.Tag = "ab"
  For i = 1 To n
    p.X = p.X + i
    p.Y = p.Y + p.X
  Next
  If p.Tag = "ab" Then p.Y = p.Y + 2
  Return p.Y
End Function
Print Walk(4)
`

// sraTypeOps counts the struct.new, struct.get and struct.set values of f on TYPE heaps.
func sraTypeOps(f *ir.Func) int {
	n := 0
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			switch v.Op {
			case ir.OpStructNew, ir.OpStructGet, ir.OpStructSet:
				if v.Heap != nil && v.Heap.Kind == ir.HStruct && strings.HasPrefix(v.Heap.Name, "T_") {
					n++
				}
			}
		}
	}
	return n
}

// TestSRALocalWeb: with inline and sra, the local TYPE value of Walk leaves no struct.new,
// struct.get or struct.set behind; without sra they stay. Both programs print the same
// (P5 Part 0 §17.9 G1).
func TestSRALocalWeb(t *testing.T) {
	for _, on := range []bool{false, true} {
		m := lowerSrc(t, sraWalkSrc)
		o := BaseOptions()
		o.Inline, o.SRA = true, on
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		f := m.FuncByName("Walk")
		if f == nil {
			t.Fatalf("no Walk:\n%s", ir.Print(m))
		}
		if n := sraTypeOps(f); (n == 0) != on {
			t.Fatalf("sra %v: %d TYPE struct ops in Walk:\n%s", on, n, ir.PrintFunc(m, f))
		}
		r := interp.Run(context.Background(), m, interp.Options{})
		if r.Stop != interp.StopDone || r.Stdout != " 22\n" {
			t.Fatalf("sra %v: run: %s %q %+v %s", on, r.Stop, r.Stdout, r.Error, r.Internal)
		}
	}
}

// TestSRAEscapes: an object passed to a call (and used as the fill value of data.new), one
// stored in a global and one stored with data.set all escape, so sra reports no change and
// leaves the function exactly as it was.
func TestSRAEscapes(t *testing.T) {
	m := newMod()
	h := m.StructType("T_P", []ir.Field{{Name: "n", Type: ir.I32}})
	ref := ir.Ref(h)
	g := m.AddGlobal("keep", ref)
	dh := m.DataType(ref)
	sink := m.NewFunc("Sink", ir.FuncUser, []ir.Type{ref}, nil)
	sink.Entry().SetReturn()
	f := m.NewFunc("F", ir.FuncUser, nil, []ir.Type{ir.I32})
	b := f.Entry()
	obj := func(n int64) *ir.Value {
		v := b.NewValue(ir.OpStructNew, ref, ci(b, ir.I32, n))
		v.Heap = h
		return v
	}
	o1, o2, o3 := obj(1), obj(2), obj(3)
	b.NewValue(ir.OpCall, ir.Void, o1).Func = sink
	b.NewValue(ir.OpGlobalSet, ir.Void, o2).Global = g
	arr := b.NewValue(ir.OpDataNew, ir.Ref(dh), ci(b, ir.I32, 1), o1)
	arr.Heap = dh
	b.NewValue(ir.OpDataSet, ir.Void, arr, ci(b, ir.I32, 0), o3).Heap = dh
	sum := ci(b, ir.I32, 0)
	for _, o := range []*ir.Value{o1, o2, o3} {
		get := b.NewValue(ir.OpStructGet, ir.I32, o)
		get.Heap = h
		sum = b.NewValue(ir.OpAdd, ir.I32, sum, get)
	}
	b.SetReturn(sum)
	verify(t, m)
	before := ir.PrintFunc(m, f)
	if sra(&passCtx{ctx: context.Background(), m: m}, f) {
		t.Fatalf("sra must leave escaping objects alone:\n%s", ir.PrintFunc(m, f))
	}
	if after := ir.PrintFunc(m, f); after != before {
		t.Fatalf("sra changed the function:\n%s\nwant:\n%s", after, before)
	}
}

// TestSRADiamond: two struct.new values that meet in one block param become one param per
// field (n, then s) of the join block, and $main prints the same before and after.
func TestSRADiamond(t *testing.T) {
	m := newMod()
	str := ir.Ref(m.StrType())
	h := m.StructType("T_Q", []ir.Field{{Name: "n", Type: ir.I32}, {Name: "s", Type: str}})
	text := func(b *ir.Block, s string) *ir.Value {
		v := b.NewValue(ir.OpConstStr, str)
		v.AuxInt = int64(m.AddString(utf16.Encode([]rune(s))))
		return v
	}
	f := m.NewFunc("F", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	entry := f.Entry()
	left, right, join := f.NewBlock(), f.NewBlock(), f.NewBlock()
	entry.SetIf(entry.Params[0], ir.Edge{To: left}, ir.Edge{To: right})
	side := func(b *ir.Block, n int64, s string) {
		o := b.NewValue(ir.OpStructNew, ir.Ref(h), ci(b, ir.I32, n), text(b, s))
		o.Heap = h
		b.SetJump(join, o)
	}
	side(left, 10, "a")
	side(right, 20, "bc")
	p := join.AddParam(ir.Ref(h))
	n := join.NewValue(ir.OpStructGet, ir.I32, p)
	n.Heap = h
	s := join.NewValue(ir.OpStructGet, str, p)
	s.Heap, s.AuxInt = h, 1
	size := join.NewValue(ir.OpDataLen, ir.I32, s)
	size.Heap = m.StrType()
	join.SetReturn(join.NewValue(ir.OpAdd, ir.I32, n, size))
	mb := m.Entry.Entry()
	pr := host.Use(m, "wb.print_str")
	show := func(v *ir.Value) {
		c := mb.NewValue(ir.OpCallHost, ir.Void, v)
		c.AuxInt, c.Sym = int64(pr.Index), pr.FullName()
	}
	toStr := rtlib.Require(m, "rt_str_i32")
	for _, c := range []int64{1, 0} {
		call := mb.NewValue(ir.OpCall, ir.I32, ci(mb, ir.I32, c))
		call.Func = f
		sv := mb.NewValue(ir.OpCall, str, call)
		sv.Func = toStr
		show(sv)
		show(text(mb, ";"))
	}
	mb.SetReturn()
	verify(t, m)
	run := func(when string) {
		t.Helper()
		r := interp.Run(context.Background(), m, interp.Options{})
		if r.Stop != interp.StopDone || r.Stdout != "11;22;" {
			t.Fatalf("%s sra: %s %q %+v %s", when, r.Stop, r.Stdout, r.Error, r.Internal)
		}
	}
	run("before")
	if !sra(&passCtx{ctx: context.Background(), m: m}, f) {
		t.Fatalf("sra must replace the diamond:\n%s", ir.PrintFunc(m, f))
	}
	verify(t, m)
	if sraTypeOps(f) != 0 || len(join.Params) != 2 || !join.Params[0].Type.Equal(ir.I32) || !join.Params[1].Type.Equal(str) {
		t.Fatalf("the fields must become the params of the join:\n%s", ir.PrintFunc(m, f))
	}
	run("after")
}
```

File: `internal/wasbas/testdata/conformance/opt_sra_local.bas`
```basic
' opt_sra_local: local TYPE values (in a loop with Sleep, a ByVal copy, a swap, a nested TYPE) keep their fields
Type Pair
    a As Integer
    b As Integer
    w As Double
    tag As String
End Type
Type Box
    inner As Pair
    n As Integer
End Type
Function Doubled(p As Pair) As Integer
    p.a *= 2
    Return p.a + p.b
End Function
Function Accumulate(n As Integer) As Integer
    Dim acc As Pair
    Dim i As Integer
    acc.tag = "r"
    For i = 1 To n
        Dim pt As Pair
        pt.a = i
        pt.b = i * i
        acc.a += Doubled(pt)
        If pt.a Mod 2 = 0 Then
            acc.tag &= "e"
        Else
            acc.b += pt.a
            acc.w += 0.75
        End If
        Sleep 0
    Next
    Print acc.tag; acc.b; acc.w
    Return acc.a
End Function
Sub SwapDemo(x As Integer, y As Integer)
    Dim p As Pair, q As Pair, t As Pair
    p.a = x: p.tag = "p"
    q.a = y: q.tag = "q"
    t = p
    p = q
    q = t
    t.a = 0
    Print p.tag; p.a; " "; q.tag; q.a; " "; t.tag; t.a
End Sub
Sub Nest()
    Dim bx As Box
    bx.inner.a = 7
    bx.n = bx.inner.a + 1
    Print bx.n; bx.inner.a
End Sub
Dim r As Integer = Accumulate(4)
Print r
SwapDemo 3, 8
Nest
```

File: `internal/wasbas/testdata/conformance/opt_sra_local.out`
```text
ree 4 1.5
 50
q 8 p 3 p 0
 8 7
```

File: `internal/wasbas/testdata/conformance/opt_sra_escape.bas`
```basic
' opt_sra_escape: TYPE values that escape (a ByRef array element, a global used in a Sub, a Function result) keep their fields
Type Tally
    v As Integer
    s As String
End Type
Dim grid(2) As Tally
Dim stash As Tally
Sub Bump(ByRef c As Tally, d As Integer)
    c.v += d
    c.s &= "+"
End Sub
Sub Touch()
    stash.v += 100
End Sub
Function MakeTally(v As Integer) As Tally
    Dim r As Tally
    r.v = v
    r.s = "m"
    Return r
End Function
Dim i As Integer
For i = 0 To 2
    grid(i).s = "g"
    Bump grid(i), i + 1
Next
Bump grid(1), 10
Dim mine As Tally
mine = MakeTally(5)
mine.v += 1
grid(2) = mine
mine.s = "x"
Touch
Touch
stash.s = "sh"
Dim nine As Tally = MakeTally(9)
Print grid(0).v; grid(1).v; grid(2).v
Print grid(0).s; " "; grid(1).s; " "; grid(2).s
Print stash.v; " "; stash.s
Print nine.v; " "; nine.s; " "; mine.s
```

File: `internal/wasbas/testdata/conformance/opt_sra_escape.out`
```text
 1 12 6
g+ g++ m
 200 sh
 9 m x
```

- [ ] **Step 3: Run the tests and see the unit tests fail (the programs pin today's behaviour)**

```bash
go test ./internal/wasbas/opt -run '(?i)(TestSRALocalWeb|TestSRAEscapes|TestSRADiamond)' -count=1 -v
go test ./internal/wasbas/conformance -run '(?i)(TestConformance)/cases/(opt_sra_local|opt_sra_escape)$' -count=1 -v
```
Expected:
- **opt:** `FAIL`.
  - `TestSRALocalWeb` fails with `sra true: N TYPE struct ops in Walk:` (N > 0), because the stub changes nothing.
  - `TestSRADiamond` fails with `sra must replace the diamond:`.
  - `TestSRAEscapes` passes; the stub leaves everything alone.
- **conformance:** `ok`, with `--- PASS` for both cases. They run at L0, L1, L2 (IDE chaos 1–3) and L2-Release, and the builds validate.
  - The stub changes nothing, so a failure here means the program or its `.out` is wrong, not the code. In that case:
    1. Stop. Do not edit code.
    2. Report the failure with the output of `go run ./cmd/wasbas-dev run --level 0 <file>`.

    The coordinator corrects the plan text.

- [ ] **Step 4: Implement `sra` (full rewrite of the stub)**

File: `internal/wasbas/opt/sra.go`
```go
package opt

import (
	"strings"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// sraMaxWork bounds one run of sra: the blocks of the function times the candidate webs and
// field slots it works on. Candidate webs past the bound, in web order, stay as they are.
const sraMaxWork = 1 << 20

// sraWeb is one web: the TYPE references that copies and block params join (P5 Part 0 §17.5).
// on marks a candidate and failed a candidate that check rejected. idx numbers the candidates,
// base is the slot of field 0 (field k is slot base+k), and phis lists, per field, the blocks
// that get a param for it.
type sraWeb struct {
	heap    *ir.HeapType
	members []*ir.Value
	on      bool
	failed  bool
	idx     int
	base    int
	phis    [][]int
}

// sraPhi is a block param that sra adds for a field slot.
type sraPhi struct {
	slot int
	p    *ir.Value
}

// sraState is one run of sra over a function. A block is named by its position in blocks
// (pos), and preds lists its predecessors from the terminators, one entry per edge. webs holds
// the candidates, web maps every TYPE reference to its web, and slots maps every field slot to
// its web. merges lists, per block, the candidates whose objects meet there, and planned the
// slots that get a param there. tok and canon are the object tokens of check; phiAt and dead
// belong to the rewrite.
type sraState struct {
	f       *ir.Func
	dom     *ir.DomTree
	blocks  []*ir.Block
	pos     map[*ir.Block]int
	preds   [][]int
	uses    analysis.UseMap
	webs    []*sraWeb
	web     map[*ir.Value]*sraWeb
	slots   []*sraWeb
	merges  [][]*sraWeb
	planned [][]int
	tok     int32
	canon   map[*ir.Value]int32
	phiAt   [][]sraPhi
	dead    map[*ir.Value]bool
}

// sra is scalar replacement of aggregates (P5b-2, P5 Part 0 §17.5): the fields of a TYPE value
// that does not escape become SSA values.
//
// A web is a set of references to one TYPE heap (an HStruct named "T_" plus the TYPE name)
// that copies and edge arguments join. It is a candidate when it holds a struct.new, its
// members are struct.new, copy and params of blocks other than the entry, and every use of a
// member is the object operand of a struct.get or struct.set, the operand of a copy, or an
// edge argument into a param of the same web. Every other use escapes the whole web: calls,
// stores into objects, arrays and globals, returns, casts, comparisons and null checks.
//
// One web may hold several objects (a struct.new in a loop, two struct.new values joined by a
// param). check gives every object a token and rejects a web unless every access and every
// edge argument refers to the object whose fields the rewrite tracks, and every read field
// has a value (change request G-2). The rewrite keeps each field in an SSA variable: a
// struct.new sets all fields from its operands, a struct.set sets one, a struct.get reads the
// current value. Field params go on the iterated dominance frontiers where the field is live
// (pruned SSA, as promote's place), and a dominator walk renames them (as promote's rename).
// The struct.new, struct.get, struct.set and copy values of the web and its params go away.
//
// When the function has a TYPE struct.new, unreachable blocks are removed first, so that every
// edge into a new param comes from a block the walks visit. A TYPE value stored in another one
// escapes while it is stored; once sra has replaced the outer value, a later fixpoint round
// may replace the inner one.
func sra(pc *passCtx, f *ir.Func) bool {
	if !sraHasNew(f) {
		return false
	}
	changed := false
	if len(f.RPO()) != len(f.Blocks) {
		f.RemoveUnreachable()
		changed = true
	}
	s := &sraState{f: f, blocks: f.Blocks, pos: make(map[*ir.Block]int, len(f.Blocks)), web: map[*ir.Value]*sraWeb{}, canon: map[*ir.Value]int32{}}
	for i, b := range s.blocks {
		s.pos[b] = i
	}
	s.uses = analysis.Uses(f)
	if !s.pick(s.findWebs()) {
		return changed
	}
	s.preds = make([][]int, len(s.blocks))
	for i, b := range s.blocks {
		for _, e := range b.Term.Succs {
			j := s.pos[e.To]
			s.preds[j] = append(s.preds[j], i)
		}
	}
	s.dom = f.Dominators()
	s.place(analysis.Frontiers(f, s.dom))
	s.check(s.blocks[0], make([]int32, len(s.webs)), make([]bool, len(s.slots)))
	return s.rewrite() || changed
}

// sraHasNew reports whether f allocates a TYPE value.
func sraHasNew(f *ir.Func) bool {
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpStructNew && sraTypeHeap(v.Type) != nil {
				return true
			}
		}
	}
	return false
}

// sraTypeHeap returns the TYPE heap t refers to: an HStruct whose name starts with "T_"
// (lower/structs.go declareStructs). It returns nil for every other type, so class, closure,
// cell, frame, builder and array heaps are never candidates.
func sraTypeHeap(t ir.Type) *ir.HeapType {
	if t.Kind != ir.KRef || t.Heap == nil || t.Heap.Kind != ir.HStruct || !strings.HasPrefix(t.Heap.Name, "T_") {
		return nil
	}
	return t.Heap
}

// findWebs groups the TYPE references of f into webs with a union-find over slice indices: a
// copy joins its operand, an edge argument joins the param it feeds. Webs come in the order of
// their first member (blocks in order, params before values) and are entered in s.web.
func (s *sraState) findWebs() []*sraWeb {
	var refs []*ir.Value
	index := map[*ir.Value]int{}
	add := func(v *ir.Value) {
		if sraTypeHeap(v.Type) != nil {
			index[v] = len(refs)
			refs = append(refs, v)
		}
	}
	for _, b := range s.blocks {
		for _, p := range b.Params {
			add(p)
		}
		for _, v := range b.Values {
			add(v)
		}
	}
	parent := make([]int, len(refs))
	for i := range parent {
		parent[i] = i
	}
	find := func(i int) int {
		for parent[i] != i {
			parent[i] = parent[parent[i]]
			i = parent[i]
		}
		return i
	}
	union := func(x, y *ir.Value) {
		i, okx := index[x]
		j, oky := index[y]
		if !okx || !oky {
			return
		}
		i, j = find(i), find(j)
		if i > j {
			i, j = j, i
		}
		parent[j] = i
	}
	for _, b := range s.blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCopy && len(v.Args) == 1 {
				union(v, v.Args[0])
			}
		}
		for _, e := range b.Term.Succs {
			for k, a := range e.Args {
				if k < len(e.To.Params) {
					union(a, e.To.Params[k])
				}
			}
		}
	}
	var webs []*sraWeb
	byRoot := make([]*sraWeb, len(refs))
	for i, v := range refs {
		r := find(i)
		w := byRoot[r]
		if w == nil {
			w = &sraWeb{heap: v.Type.Heap}
			byRoot[r] = w
			webs = append(webs, w)
		}
		w.members = append(w.members, v)
		s.web[v] = w
	}
	return webs
}

// pick marks the local webs as candidates, in web order, until the work bound would be
// exceeded; it numbers them and gives their fields slots. It reports whether there is one.
func (s *sraState) pick(webs []*sraWeb) bool {
	work := 0
	for _, w := range webs {
		if !s.local(w) {
			continue
		}
		work += (1 + len(w.heap.Fields)) * len(s.blocks)
		if work > sraMaxWork {
			break
		}
		w.on, w.idx, w.base = true, len(s.webs), len(s.slots)
		w.phis = make([][]int, len(w.heap.Fields))
		for range w.heap.Fields {
			s.slots = append(s.slots, w)
		}
		s.webs = append(s.webs, w)
	}
	return len(s.webs) > 0
}

// local reports whether w may be replaced (§17.5): it holds a struct.new, its members are
// struct.new, copy and params of blocks other than the entry, all of one heap, and every use
// of a member stays in the web (inWeb). A member of any other kind (an entry param, a call
// result, a load, a cast, a null) or any other use escapes the whole web.
func (s *sraState) local(w *sraWeb) bool {
	entry := s.blocks[0]
	hasNew := false
	for _, m := range w.members {
		switch {
		case m.Type.Heap != w.heap:
			return false
		case m.Op == ir.OpStructNew:
			hasNew = true
		case m.Op == ir.OpCopy:
		case m.Op == ir.OpParam && m.Block != entry:
		default:
			return false
		}
		for _, u := range s.uses[m] {
			if !s.inWeb(w, u) {
				return false
			}
		}
	}
	return hasNew
}

// inWeb reports whether use u of a member of w keeps the object inside w: the object operand
// of a struct.get or struct.set of w's heap, the operand of a copy, or an edge argument into a
// param of w. Storing a member with struct.set (Args[1]) escapes (change request G-1).
func (s *sraState) inWeb(w *sraWeb, u analysis.Use) bool {
	switch u.Kind {
	case analysis.UseArg:
		switch x := u.User; x.Op {
		case ir.OpCopy:
			return true
		case ir.OpStructGet, ir.OpStructSet:
			return u.Index == 0 && x.Heap == w.heap
		}
	case analysis.UseEdge:
		e := u.Block.Term.Succs[u.Succ]
		return u.Index < len(e.To.Params) && s.web[e.To.Params[u.Index]] == w
	}
	return false
}

// cand returns the web of v when it is a candidate, else nil.
func (s *sraState) cand(v *ir.Value) *sraWeb {
	if w := s.web[v]; w != nil && w.on {
		return w
	}
	return nil
}

// place plans the field params (pruned SSA, as promote's place): at the iterated dominance
// frontier of the blocks that define a field (a struct.new of the web, a struct.set of the
// field), where the field is live on entry. Liveness follows the terminator preds. It also
// lists the merge blocks of every candidate, the iterated dominance frontier of its struct.new
// blocks, where check starts a new object token.
func (s *sraState) place(df map[*ir.Block][]*ir.Block) {
	nb := len(s.blocks)
	def := make([][]bool, len(s.slots))
	live := make([][]bool, len(s.slots))
	defs := make([][]int, len(s.slots))
	work := make([][]int, len(s.slots))
	news := make([][]int, len(s.webs))
	for k := range s.slots {
		def[k], live[k] = make([]bool, nb), make([]bool, nb)
	}
	mark := func(k, i int) {
		if !def[k][i] {
			def[k][i] = true
			defs[k] = append(defs[k], i)
		}
	}
	for i, b := range s.blocks {
		for _, v := range b.Values {
			switch v.Op {
			case ir.OpStructNew:
				w := s.cand(v)
				if w == nil {
					break
				}
				if nl := news[w.idx]; len(nl) == 0 || nl[len(nl)-1] != i {
					news[w.idx] = append(nl, i)
				}
				for k := range w.heap.Fields {
					mark(w.base+k, i)
				}
			case ir.OpStructGet, ir.OpStructSet:
				w := s.cand(v.Args[0])
				if w == nil {
					break
				}
				k := w.base + int(v.AuxInt)
				if v.Op == ir.OpStructSet {
					mark(k, i)
				} else if !def[k][i] && !live[k][i] {
					live[k][i] = true
					work[k] = append(work[k], i)
				}
			}
		}
	}
	s.planned = make([][]int, nb)
	for k, w := range s.slots {
		wl := work[k]
		for len(wl) > 0 {
			i := wl[len(wl)-1]
			wl = wl[:len(wl)-1]
			for _, p := range s.preds[i] {
				if !live[k][p] && !def[k][p] {
					live[k][p] = true
					wl = append(wl, p)
				}
			}
		}
		for _, i := range s.frontier(df, defs[k], live[k]) {
			s.planned[i] = append(s.planned[i], k)
			w.phis[k-w.base] = append(w.phis[k-w.base], i)
		}
	}
	s.merges = make([][]*sraWeb, nb)
	for _, w := range s.webs {
		for _, i := range s.frontier(df, news[w.idx], nil) {
			s.merges[i] = append(s.merges[i], w)
		}
	}
}

// frontier returns the iterated dominance frontier of the blocks in from, in work-list order.
// With live set it keeps, and goes on from, only the blocks where live is true.
func (s *sraState) frontier(df map[*ir.Block][]*ir.Block, from []int, live []bool) []int {
	var out []int
	placed := make([]bool, len(s.blocks))
	queued := make([]bool, len(s.blocks))
	q := append([]int(nil), from...)
	for _, i := range q {
		queued[i] = true
	}
	for len(q) > 0 {
		i := q[len(q)-1]
		q = q[:len(q)-1]
		for _, y := range df[s.blocks[i]] {
			j := s.pos[y]
			if placed[j] || (live != nil && !live[j]) {
				continue
			}
			placed[j] = true
			out = append(out, j)
			if !queued[j] {
				queued[j] = true
				q = append(q, j)
			}
		}
	}
	return out
}

// check walks the dominator tree from b and fails every candidate the rewrite would get wrong
// (change request G-2). A web can hold several objects, so check names them: a struct.new
// starts a new object token, and so does a merge block of the web, for the objects its params
// receive. in holds, per candidate, the token whose fields the rewrite tracks at the start of b
// (0: no object yet), and inDef whether each slot has a value; b works on copies. A param takes
// the token of its block, a copy the token of its operand. Every struct.get, struct.set and
// edge argument must refer to the tracked object; every struct.get must read a slot that has a
// value, and so must every edge into a planned field param.
func (s *sraState) check(b *ir.Block, in []int32, inDef []bool) {
	id := append([]int32(nil), in...)
	def := append([]bool(nil), inDef...)
	i := s.pos[b]
	for _, w := range s.merges[i] {
		s.tok++
		id[w.idx] = s.tok
	}
	for _, p := range b.Params {
		if w := s.cand(p); w != nil {
			s.canon[p] = id[w.idx]
		}
	}
	for _, k := range s.planned[i] {
		def[k] = true
	}
	for _, v := range b.Values {
		switch v.Op {
		case ir.OpStructNew:
			if w := s.cand(v); w != nil {
				s.tok++
				id[w.idx], s.canon[v] = s.tok, s.tok
				for k := range w.heap.Fields {
					def[w.base+k] = true
				}
			}
		case ir.OpCopy:
			if s.cand(v) != nil {
				s.canon[v] = s.canon[v.Args[0]]
			}
		case ir.OpStructGet, ir.OpStructSet:
			w := s.cand(v.Args[0])
			if w == nil {
				break
			}
			k := w.base + int(v.AuxInt)
			if !s.current(w, id, v.Args[0]) || (v.Op == ir.OpStructGet && !def[k]) {
				w.failed = true
			}
			if v.Op == ir.OpStructSet {
				def[k] = true
			}
		}
	}
	for _, e := range b.Term.Succs {
		for _, a := range e.Args {
			if w := s.cand(a); w != nil && !s.current(w, id, a) {
				w.failed = true
			}
		}
		for _, k := range s.planned[s.pos[e.To]] {
			if !def[k] {
				s.slots[k].failed = true
			}
		}
	}
	for _, c := range s.dom.Children(b) {
		s.check(c, id, def)
	}
}

// current reports whether r, a member of w, refers to the object whose fields the rewrite
// tracks under the tokens id.
func (s *sraState) current(w *sraWeb, id []int32, r *ir.Value) bool {
	return id[w.idx] != 0 && s.canon[r] == id[w.idx]
}

// rewrite replaces the candidates that passed check: it adds their field params, renames
// (rename), drops their struct.new, struct.get, struct.set and copy values and removes their
// params with the matching edge arguments. It reports whether a web was replaced.
func (s *sraState) rewrite() bool {
	s.phiAt = make([][]sraPhi, len(s.blocks))
	some := false
	for _, w := range s.webs {
		if w.failed {
			continue
		}
		some = true
		for k, blocks := range w.phis {
			slot := w.base + k
			for _, i := range blocks {
				s.phiAt[i] = append(s.phiAt[i], sraPhi{slot: slot, p: s.blocks[i].AddParam(w.heap.Fields[k].Type)})
			}
		}
	}
	if !some {
		return false
	}
	s.dead = map[*ir.Value]bool{}
	s.rename(s.blocks[0], make([]*ir.Value, len(s.slots)))
	in := incoming(s.f)
	for _, b := range s.blocks {
		filterValues(b, func(v *ir.Value) bool { return !s.dead[v] })
		for k := len(b.Params) - 1; k >= 0; k-- {
			if s.done(b.Params[k]) != nil {
				removeParam(b, k, in[b])
			}
		}
	}
	return true
}

// rename walks the dominator tree from b, as promote's rename. in holds the value of every
// slot at the end of b's immediate dominator; b works on its own copy. A struct.new sets the
// slots of its web from its operands, a struct.set sets one slot, a struct.get is replaced by
// the slot's value, and every edge into a block with field params passes the slot values.
func (s *sraState) rename(b *ir.Block, in []*ir.Value) {
	cur := append([]*ir.Value(nil), in...)
	for _, ph := range s.phiAt[s.pos[b]] {
		cur[ph.slot] = ph.p
	}
	for _, v := range b.Values {
		switch v.Op {
		case ir.OpStructNew:
			if w := s.done(v); w != nil {
				for k, a := range v.Args {
					cur[w.base+k] = a
				}
				s.dead[v] = true
			}
		case ir.OpCopy:
			if s.done(v) != nil {
				s.dead[v] = true
			}
		case ir.OpStructGet:
			if w := s.done(v.Args[0]); w != nil {
				s.uses.Replace(v, cur[w.base+int(v.AuxInt)])
				s.dead[v] = true
			}
		case ir.OpStructSet:
			if w := s.done(v.Args[0]); w != nil {
				cur[w.base+int(v.AuxInt)] = v.Args[1]
				s.dead[v] = true
			}
		}
	}
	for j := range b.Term.Succs {
		e := &b.Term.Succs[j]
		for _, ph := range s.phiAt[s.pos[e.To]] {
			e.Args = append(e.Args, cur[ph.slot])
		}
	}
	for _, c := range s.dom.Children(b) {
		s.rename(c, cur)
	}
}

// done returns the web of v when the rewrite replaces it, else nil.
func (s *sraState) done(v *ir.Value) *sraWeb {
	if w := s.cand(v); w != nil && !w.failed {
		return w
	}
	return nil
}
```

Why the rewrite is safe:
- No other code can see a passing web's object: every use of a member stays in the web, and the members are only `struct.new`, copies and non-entry params.
- **Calls:** no call or host call sees the object.
- **Traps:** field access on a TYPE ref has no `check.null`, and a TYPE ref is never null (recon G §3.4). So removing the `struct.get`/`struct.set` values drops no trap.
- **Statement marks, checks and raises:** they stay where they are.
- **Replaced reads:** `Replace` runs in dominator order, so a value a slot captures from a `struct.new` or `struct.set` operand has already been replaced whenever it was itself a `struct.get` of a passing web.
- **Edge arguments** appended to an edge go after its old arguments, so the `UseMap` slots stay valid.
- **L2:** the new field params are ordinary SSA values, and resume saves them like any other value.

- [ ] **Step 5: Run the unit tests and the opt package**

```bash
go test ./internal/wasbas/opt -run '(?i)(TestSRALocalWeb|TestSRAEscapes|TestSRADiamond)' -count=1 -v
go test ./internal/wasbas/opt/ -count=1
```
Expected:
- `--- PASS` for all three tests.
- The opt package is `ok`. `TestRunOnLoweredPrograms`, `TestPipelineRounds`, `TestParsePasses` and `TestProfileSets` stay green.
- If `TestSRALocalWeb` still finds TYPE struct ops in Walk:
  1. Do not loosen `local`/`inWeb`/`check`.
  2. Report the printed IR. It shows a use the plan did not foresee, and the coordinator decides.

- [ ] **Step 6: Generate — regenerate the `.l1.ir` goldens and check that none changed**

```bash
go test ./internal/wasbas/lower -run '(?i)(TestIRGoldens)' -count=1 -update
```

```bash
git status --porcelain --untracked-files=all -- internal/wasbas/testdata/ir
go test ./internal/wasbas/lower -run '(?i)(TestIRGoldens)' -count=1
```
Expected:
- The `-update` run is `ok`.
- `git status` prints nothing. No golden contains a `T_` `struct.new`, so `sra` returns at its first check in every golden function (§17.5 "Goldens").
- `TestIRGoldens` without `-update` is `ok`.

Review checklist (§5.9):
- No `.l0.ir` changed.
- No `.l1.ir` changed. G expects none.
- `TestIRGoldens` passes without `-update`; it also checks that L0 and L1 print alike.

If `git status` prints any path:
1. Stop. Do not commit any golden.
2. Run `git diff --stat -- internal/wasbas/testdata/ir` and `git diff -- internal/wasbas/testdata/ir`, and report both outputs with the listed paths to the coordinator.
3. Do not restore the files yourself; the brief forbids `git checkout`/`git restore`. The coordinator restores them and decides.

A change here means `sra` touched a function without a TYPE value, which the contract rules out.

- [ ] **Step 7: Conformance, demos and the touched packages**

```bash
go test ./internal/wasbas/conformance -run '(?i)(TestConformance)/cases/(opt_sra_local|opt_sra_escape)$' -count=1 -v
go test ./internal/wasbas/interp/ ./internal/wasbas/lower/ ./internal/wasbas/conformance/ ./internal/wasbas/examples/ -count=1
```
Expected:
- **The two new cases:** `--- PASS` for both.
  - `opt_sra_local` exercises these, with `Sleep 0` making `Accumulate` resumable at L2:
    - fields replaced in a loop;
    - a ByVal copy-in after inline;
    - a swap through a temporary;
    - a nested TYPE.
  - `opt_sra_escape` exercises webs that escape (array elements through an inlined ByRef param, a global used in a Sub) next to replaced Function results in `$main`.
- **The packages:** all `ok`. These cover TYPE programs through the full IDE-Run and Release pass sets:
  - interp `TestPipelineL0L1` ("types");
  - the `lower` TYPE cases;
  - all `type_*`, `qb_*` and `arr_packed_small` (a TYPE with a `Byte` array field) conformance cases;
  - `TestDemos` (the TYPE demos).
- Under heavy CPU load, WB5006/WB5008 can appear (§16.3). Then rerun the failing package with `-p 1 -parallel 4` before treating it as a failure.

- [ ] **Step 8: Format and vet**

```bash
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/opt/
```
Expected: no output. If gofmt lists a file, run `gofmt -w` on that file and rerun this step.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): sra replaces TYPE values that do not escape by their fields" -- internal/wasbas/opt/sra.go internal/wasbas/opt/sra_test.go internal/wasbas/testdata/conformance/opt_sra_local.bas internal/wasbas/testdata/conformance/opt_sra_local.out internal/wasbas/testdata/conformance/opt_sra_escape.bas internal/wasbas/testdata/conformance/opt_sra_escape.out
```
Expected:
- `detect-changes` lists:
  - the modified `sra`;
  - the new `sraMaxWork`, `sraWeb`, `sraPhi`, `sraState`, `sraHasNew` and `sraTypeHeap`;
  - the `sraState` methods `findWebs`, `pick`, `local`, `inWeb`, `cand`, `place`, `frontier`, `check`, `current`, `rewrite`, `rename` and `done`. `place` and `rename` may show as ambiguous with `promoteState`'s methods;
  - the tests `TestSRALocalWeb`, `TestSRAEscapes`, `TestSRADiamond`, `sraTypeOps` and `sraWalkSrc`.
- PARTIAL is expected; note it.
- The helper prints one commit with the six files. No golden is in it (Step 6).

- [ ] **Step 10: After-batch checks (batch 9 ★, Part 0 §11 and §17.9)**

```bash
go test ./internal/wasbas/... ./cmd/wasbas-dev -count=1
npm run test:wasbas
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/... ./cmd/wasbas-dev
WASBAS_PASS_DIFF=1 go test ./internal/wasbas/conformance -run '(?i)(TestPassDifferential)' -count=1
```
Expected:
- Every package `ok`, and Node OK: every conformance case, the two new ones included, in debug, ide and release, plus the demos. gofmt and vet print nothing.
- The differential is `ok`, with every per-pass run including `pass-sra`, plus `pass-packed`, `pass-fuelthin` and `pass-resumeloops`. `pass-sra` runs without inline, so there it only shows that `sra` is harmless (Architecture).
  - If the differential stops at the 10-minute default test timeout, rerun that command with `-timeout 30m` added.
- `TestBuildStopsAtDeadline` is wall-clock sensitive: rerun it alone before counting it.
- On WB5006/WB5008 under load, rerun `conformance`, `examples` and `manual` with `-p 1 -parallel 4` (§16.3).
- Then the coordinator runs the ★ review of G1 (reader-agent).

## Self-review

- **Part 0 coverage.**
  - **§17.5 Candidates:** only `struct.new` of an HStruct named `T_…` (`sraTypeHeap`). Class, closure, cell, frame, `sb` and array heaps never qualify.
  - **§17.5 Webs:** union-find over slice indices through `copy` and edge args. Allowed uses are exactly Args[0] of `struct.get`/`struct.set` of the web's heap, `copy`, and edge args into a param of the same web. The Args[1] clause is dropped (CR G-1).
    - Every other use escapes the whole web (E1–E6): calls including un-inlined `$copy_`/`$new_`, stores, returns, `ref.cast`, `ref.eq`, `check.null`/`test.null`, `select`, `extract`, and params fed by non-web values (E5 through member kinds).
    - The extra token rule is CR G-2.
  - **Nested TYPEs** escape while stored. Un-inlined `$copy_`/`$new_` calls are not expanded.
  - **Rewrite:** field params on the pruned iterated frontiers, and a dominator-walk rename. The code is copied into `sraState` methods, and no helper is shared with promote. It reuses only opt's existing `incoming`, `removeParam` and `filterValues`, and the `analysis` and `ir` APIs.
  - **Determinism (P5-21):** all orders come from slices, `f.Blocks`, `b.Values` and `DomTree.Children`. Maps are lookups only. A function without a `T_` `struct.new` returns at once.
  - **P5b-2 is unchanged:** signature `func sra(pc *passCtx, f *ir.Func) bool`, the F1 row and fixpoint position, no Effects.
  - **P5b-4:** only TYPE `struct.new`/`get`/`set` of non-escaping objects are removed, and no check is removed.
  - **§5.0 rules:** the `sra…` naming, unreachable blocks removed with `f.RemoveUnreachable()`, `analysis.Uses` instead of `ReplaceUses`. No function, `ResumeState` or `OpRaise` is touched.
  - **§17.9 G1:** exactly the three unit tests and the two conformance programs (each ≤ 80 lines, line 1 a comment, `.out` ending with a newline).
  - **§11 and §17.9:** the after-batch commands and the `WASBAS_PASS_DIFF=1` differential close the task.
- **Placeholder scan:** none. Both Go files and all four testdata files are complete. There are no Edit blocks, so no Old text.
- **Type consistency:**
  - `ir.Value.AuxInt` (field index) is `int64`, converted once per use with `int(...)`.
  - `analysis.Use{Kind, Block, User, Succ, Index}`.
  - `ir.DomTree.Children`, `analysis.Frontiers(f, dom) map[*ir.Block][]*ir.Block`.
  - `removeParam(b, k, in []*ir.Edge)`, `filterValues(b, keep) bool`, `incoming(f)`.
  - `host.Use(m, name).Index`/`FullName()`, `rtlib.Require(m, "rt_str_i32")` (`i>s`, no leading space, so `"11;22;"`).
  - The test helpers `newMod`, `ci`, `verify` and `lowerSrc` come from `opt_test.go`.
- **gofmt and source rules:** tabs, aligned struct fields, no trailing comments, no backslash-u escapes. `sra.go` is about 420 lines.
- **Goldens:** none may change. Step 6 regenerates them, checks with `git status`, and says what to do otherwise.
- **Commit line:** six explicit paths. No golden, no out-of-repo file, no path-less expansion.
- **Existing tests broken:** none expected (task head lists why).
