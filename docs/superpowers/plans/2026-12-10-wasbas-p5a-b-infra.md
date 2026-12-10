# WasBas P5a — Part B: optimizer infrastructure

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the shared infrastructure that every P5a pass uses:
- the new package `internal/wasbas/analysis`: use lists, the loop forest, dominance frontiers, the call graph, memory effects with call summaries, and trip counts;
- the pass registry `opt.Passes` with `Options`, `ForProfile`, `BaseOptions` and `ParsePasses`, plus the pipeline of P5-7 with eight stub passes that change nothing;
- `compiler.Options` with `IRWith`/`BuildWith`, `resume.Options.Thin`, the CLI flag `--passes` and the command `passes`, `TestPassDifferential`, the `opt_` conformance prefix, and the Developer CLI docs.

Part B changes no program output. The stubs return false, and every `.l0.ir`, `.l1.ir` and L2 golden stays byte-identical.

**Architecture:**
- **analysis** is a leaf package over `ir`.
  - Every analysis reads the current terminators, never `Block.Preds`.
  - It iterates IR slices in order, never maps.
  - It is linear per function, plus the dominator tree.
- **opt** keeps its four P1 passes.
  - `registry.go` is the only source of pass names.
  - `opt.go` runs the P5-7 order through `pipeline`, which `RunContext` calls.
  - Eight stub files hold the new passes. Each later task replaces one of them in full.
- **compiler** gains `Options`, `IRWith` and `BuildWith`. `IR` and `Build` delegate with `Options{}`.
  - The pass set follows P5-6.
  - `FuelThin` feeds `resume.Options.Thin`, which stays unused until D2.
- **CLI.** One helper, `passFlag`, adds `--passes` to `build`, `run`, `ir` and `build-suite`. The new command `passes` prints the table.
- **conformance** gets `TestPassDifferential` (P5-8) and the prefix `opt_`.

**Tech Stack:** Go 1.27.4, module `aurago`, standard library only. Git Bash runs the commit helper.

**Tasks and batches** (Part 0 §13):

| Task | Batch | Needs |
|---|---|---|
| B0 | 1 (with A1 and B1) | nothing |
| B1 | 1 (with A1) | nothing |
| B2 | 2 (with A2) | B1 |
| B3 | 3 ★ | B2 |

**Files:**
- Modify `internal/wasbas/resume/rewrite.go`: `fill` reads the frame slot type (B0, bug fix)
- Create `internal/wasbas/testdata/conformance/io_line_input_loop.bas`, `.in`, `.out`: regression case (B0)
- Create `internal/wasbas/analysis/uses.go`: package doc, `Uses`, `UseMap.Replace` (B1)
- Create `internal/wasbas/analysis/loops.go`: loop forest, `Innermost`, `Frontiers`, irreducibility (B1)
- Create `internal/wasbas/analysis/callgraph.go`: `Calls`, Tarjan SCCs, call sites (B1)
- Create `internal/wasbas/analysis/effects.go`: alias classes, call summaries, `MainOnly`, `Read`, `Writes`, `Pure`, `Speculable`, `NonNull`, `CanonField` (B1)
- Create `internal/wasbas/analysis/trip.go`: `Trip` with the expression evaluator of change request B-1 (B1)
- Create `internal/wasbas/analysis/analysis_test.go`: the four tests of Part 0 §11 B1 (B1)
- Create `internal/wasbas/opt/registry.go`: `Options`, `Pass`, `Passes`, profile sets, `ParsePasses` (B2)
- Modify `internal/wasbas/opt/opt.go`: full rewrite with `passCtx`, `pass` and the P5-7 pipeline (B2)
- Create `internal/wasbas/opt/promote.go`, `sccp.go`, `gvn.go`, `licm.go`, `range.go`, `strbuild.go`, `inline.go`, `unroll.go`: stubs that change nothing (B2)
- Create `internal/wasbas/opt/registry_test.go`: grammar, profile sets, round-count guard (B2)
- Modify `internal/wasbas/compiler/compiler.go`: `Options`, `IRWith`, `BuildWith`, `passSet`, the `Thin` wiring (B3)
- Create `internal/wasbas/compiler/options_test.go` (B3)
- Modify `internal/wasbas/resume/resume.go`: the field `Options.Thin` only (B3)
- Create `cmd/wasbas-dev/passes.go`: the command `passes` and `passFlag` (B3)
- Modify `cmd/wasbas-dev/main.go` (doc comment), `build.go`, `check.go` and `suite.go` (`--passes`), and `main_test.go` (B3)
- Modify `internal/wasbas/conformance/conformance.go`: `Prefixes` gains `"opt_"` (B3)
- Modify `internal/wasbas/conformance/run_test.go`: `runCaseWith`, `TestPassDifferential` (B3)
- Modify `documentation/wasbas.md`: the Developer CLI rows and the "Pass lists" paragraph (B3)

---

## Contract for later parts

This section binds Parts C, D and E. It is Part 0 §4, §5.0 and §8 as Part B implements them.

**The only difference from Part 0** is change request B-1, which concerns the header test that `Trip` accepts. Everything else is unchanged.

**Taken names.** The names listed as "taken" are package-level identifiers that Part B adds. Later parts must not declare them again.

### B.1 `internal/wasbas/analysis` (B1)

These declarations are implemented exactly as written:

```go
// Package analysis holds the IR analyses shared by opt and resume (P5 Part 0 §4).
package analysis

// ---- uses.go ----

// UseKind says where an operand slot sits.
type UseKind uint8

const (
	UseArg  UseKind = iota // User.Args[Index]
	UseCond                // Block.Term.Cond
	UseRet                 // Block.Term.Args[Index]
	UseEdge                // Block.Term.Succs[Succ].Args[Index]
)

// Use is one operand slot that holds a value.
type Use struct {
	Kind  UseKind
	Block *ir.Block
	User  *ir.Value // UseArg only
	Succ  int       // UseEdge only
	Index int       // UseArg, UseRet, UseEdge
}

// UseMap lists the uses of every value of one function.
type UseMap map[*ir.Value][]Use

// Uses scans f once: blocks in f.Blocks order, values in order, then Cond, return args, edge args.
func Uses(f *ir.Func) UseMap

// Replace stores new in every slot recorded for old and moves those uses to new.
func (u UseMap) Replace(old, new *ir.Value)

// ---- loops.go ----

// Loop is a natural loop; natural loops that share a header are one Loop.
type Loop struct {
	Header   *ir.Block
	Latches  []*ir.Block // loop blocks with an edge to Header, in f.Blocks order
	Blocks   []*ir.Block // Header first, then the other blocks in reverse postorder
	Exits    []Exit      // edges from a loop block to a block outside, in Blocks then successor order
	Parent   *Loop       // innermost enclosing loop; nil for an outermost loop
	Children []*Loop
	Depth    int // 1 for an outermost loop
}

// Contains reports whether b belongs to l (blocks of nested loops included).
func (l *Loop) Contains(b *ir.Block) bool

// Exit is successor Succ of From; it leaves the loop.
type Exit struct {
	From *ir.Block
	Succ int
}

// To returns the block the exit edge enters.
func (e Exit) To() *ir.Block

// Forest is the loop forest of one function.
type Forest struct {
	Loops       []*Loop     // every loop; a parent before its children; siblings in RPO of their headers
	Dom         *ir.DomTree // the dominator tree the forest was built from
	Irreducible bool        // a retreating edge enters a block that does not dominate its source
}

// Loops builds the forest from the current terminators.
func Loops(f *ir.Func) *Forest

// Innermost returns the innermost loop that contains b, or nil.
func (fo *Forest) Innermost(b *ir.Block) *Loop

// Frontiers returns the dominance frontier of every reachable block (Cooper, Harvey and Kennedy).
func Frontiers(f *ir.Func, dom *ir.DomTree) map[*ir.Block][]*ir.Block

// ---- callgraph.go ----

// CallGraph is the direct call graph of a module (OpCall only; WasBas emits no indirect calls).
type CallGraph struct {
	SCCs      [][]*ir.Func      // strongly connected components, callees first (Tarjan)
	Recursive map[*ir.Func]bool // in an SCC with two or more members, or calls itself
	Sites     map[*ir.Func]int  // number of OpCall values in the module that target the function
}

// Calls builds the call graph of m.
func Calls(m *ir.Module) *CallGraph

// ---- effects.go ----

// ClassKind is the kind of a memory alias class.
type ClassKind uint8

const (
	ClassNone   ClassKind = iota
	ClassGlobal           // one module global: Global
	ClassField            // one field: Heap (canonical, see CanonField) and Field
	ClassData             // the elements of one data or string heap type: Heap
	ClassAny              // all memory
)

// Class is one memory alias class.
type Class struct {
	Kind   ClassKind
	Global *ir.Global
	Heap   *ir.HeapType
	Field  int
}

// FieldKey names a canonical field.
type FieldKey struct {
	Heap  *ir.HeapType
	Field int
}

// ClassSet is a set of classes; the zero value is empty.
type ClassSet struct {
	Any     bool
	Globals map[*ir.Global]bool
	Fields  map[FieldKey]bool
	Data    map[*ir.HeapType]bool
}

func (s *ClassSet) Add(c Class)
func (s *ClassSet) AddAll(t *ClassSet)

// Has reports whether s may contain memory of class c (always true when s.Any).
func (s *ClassSet) Has(c Class) bool

// Summary is what calling a function may do, callees included.
type Summary struct {
	Reads, Writes ClassSet
	Raises        bool // may stop with a runtime error (check, OpRaise, OpRefCast, host call, or a callee that may)
	Throws        bool // may write the exception global "$wb_exc"
	Suspends      bool // may reach a suspending host import
}

// Effects holds the summaries of one module, computed bottom-up over the SCCs of Calls(m).
type Effects struct{ /* unexported */ }

func Analyze(m *ir.Module) *Effects
func (e *Effects) Func(f *ir.Func) *Summary
func (e *Effects) Calls() *CallGraph

// MainOnly reports whether no function other than m.Entry contains a GlobalGet or GlobalSet of g.
// Every function of the module counts: user, rtlib, generated, lambdas and m.QBFlush.
func (e *Effects) MainOnly(g *ir.Global) bool

// Read returns the class a load reads (GlobalGet, StructGet, DataGet, DataLen), else Class{}.
func (e *Effects) Read(v *ir.Value) Class

// Writes reports whether v may write memory of class c.
func (e *Effects) Writes(v *ir.Value, c Class) bool

// Pure reports ops without memory access, allocation, raise or mark.
func Pure(v *ir.Value) bool

// Speculable reports pure ops that never trap, so they may run on a path that did not run them.
func Speculable(v *ir.Value) bool

// NonNull lists the refs of f that cannot be null: StructNew, DataNew and ConstStr results, and
// block params all of whose incoming args are non-null (cycles count as non-null).
func NonNull(f *ir.Func) map[*ir.Value]bool

// CanonField returns the heap type that owns field index field of h: for a class, the topmost
// ancestor (Super chain) that still has that field; otherwise h.
func CanonField(h *ir.HeapType, field int) *ir.HeapType

// ---- trip.go ----

// TripLimit bounds the trip counts Trip reports.
const TripLimit = 4096

// Counted describes a counted loop.
type Counted struct {
	IV     *ir.Value // the header param that counts
	Start  int64
	Step   int64
	N      int64 // how many times the header test enters the body, 0..TripLimit
	Single bool  // the header test is the only exit of the loop
}

// Trip reports the constant trip count of l, or false.
func Trip(f *ir.Func, l *Loop) (Counted, bool)
```

**Behaviour.** The "Guarantees and rules" of Part 0 §4 hold. For `Trip`, the header-test rules of change request B-1 apply. These details are fixed by B1:
- **Predecessors.** `Loops`, `Frontiers` and `Trip` read predecessors from the current terminators, never from `Block.Preds`. A `Forest` keeps them, so `Trip` on a loop of a forest does not scan the function again.
- **Frontiers.** The entry block counts as a join point when it has a predecessor. The function entry reaches it too.
- **Calls.**
  - It never renumbers functions.
  - `Sites` counts every `OpCall` value, also one whose callee is not in `m.Funcs`.
  - `Recursive` holds only `true` entries.
- **Effects:**
  - **Functions added later.** A function that is not in `m.Funcs` when `Analyze` ran gets the summary that does everything: Reads and Writes `Any`, `Raises`, `Suspends`, and `Throws` when `"$wb_exc"` exists. An example is a function that a pass adds.
  - **L2 ops.** `mode.check`, `mode.set`, `fuel.dec`, `frame.save` and `frame.load` read and write everything in a summary. `Writes` is true for `mode.set`, `fuel.dec` and `frame.save`. opt never sees these ops; resume may.
  - **`Raises`** comes from checks (`ir.TestOf` ok), `OpRaise`, `OpRefCast`, every host call, and callees.
  - **`Suspends`** comes from a host import with `Suspends`, an import index out of range, or callees.
- **ClassSet.**
  - `Add` and `AddAll` keep no single classes once `Any` is set.
  - `Has(Class{Kind: ClassAny})` is true when the set holds any class.
  - `Has` is always true when `Any` is set, even for `ClassNone`. `Writes(v, Class{})` is still false.
- **NonNull** starts optimistic for the ref params of non-entry blocks that have incoming args, then refutes them with a worklist.
- **Determinism.** No result depends on Go map order. Slices come out in IR order.

**Taken unexported names in package analysis:**
- `termPreds`, `irreducible`, `(*Forest).claim`, `(*CallGraph).tarjan`;
- `(*Effects).markOutside`, `(*Effects).collect`, `(*Effects).host`, `(*Summary).merge`, `(Use).store`;
- the fields `Loop.forest`, `Forest.inner`, `Forest.preds`, `CallGraph.posOf`, `CallGraph.edges`;
- every name that starts with `trip`: `tripDepth`, `tripVal`, `tripFn`, `tripEval` and its methods `induction`, `stepOf`, `compile`, `konst`, `konstOf`, `konstParam`, and `tripStrip`, `tripRun`, `tripKnown`, `tripApply`, `tripWrap`.

### B.2 opt registry and pipeline (B2)

`opt/registry.go`, with the exact declarations of §5.0:

```go
// Options select the passes (one bool per row of Passes) and the inline budgets.
type Options struct {
	ConstFold, CopyProp, DCE, SimplifyCFG                     bool
	Promote, SCCP, GVN, LICM, Range, StrBuild, Inline, Unroll bool

	InlineBudget int // largest callee (IR values) inline takes at any call site; 0 means 30
	InlineSingle int // largest callee with exactly one call site in the module; 0 turns the rule off
}

// Pass is one row of the pass table.
type Pass struct {
	Name  string
	Desc  string
	Field func(o *Options) *bool
}

var Passes []Pass // constfold, copyprop, dce, simplifycfg, promote, sccp, gvn, licm, range, strbuild, inline, unroll

func DefaultOptions() Options         // ForProfile(ir.ProfileIDERun)
func BaseOptions() Options            // constfold, copyprop, dce, simplifycfg
func ForProfile(p ir.Profile) Options // Debug: none; Release: all, 60/200; any other value: all, 30/0
func ParsePasses(spec string, base Options) (Options, error)
```

- **The blank line inside `Options`** only stops gofmt from aligning the budget fields with the bool lists. The declaration is the one of Part 0.
- **`Desc`** strings are exactly those of the Part 0 §5.0 table.
- **ParsePasses grammar.** It is exactly that of §5.0, and its unknown-item error is the §5.0 text. `-name` is split with `strings.CutPrefix(item, "-")`, so the item `-` alone is an unknown pass.

`opt/opt.go`:

```go
type passCtx struct {
	ctx context.Context
	m   *ir.Module
	o   Options
	eff *analysis.Effects // nil until effects() is called; reset before every pass run
}

func (pc *passCtx) effects() *analysis.Effects

type pass struct {
	name   string
	on     bool
	run    func(pc *passCtx, f *ir.Func) bool // per function with blocks, in m.Funcs order
	module func(pc *passCtx) bool             // whole-module pass (inline); run is nil then
}

const maxRounds = 8

func Run(m *ir.Module, o Options) error
func RunContext(ctx context.Context, m *ir.Module, o Options) error
func pipeline(ctx context.Context, m *ir.Module, o Options) (int, error) // largest round count of a fixpoint loop
func fixpoint(pc *passCtx, fix []pass, first bool) (int, error)
func runOnce(pc *passCtx, ps []pass) (bool, error)
func runStep(pc *passCtx, p pass, always bool) (bool, error)
func runPass(pc *passCtx, p pass) (bool, error)
```

**Pipeline facts:**
- **Order:**
  1. Round 0: `promote` (per function), then `inline` (module pass).
  2. The fixpoint loop of `sccp`, `constfold`, `copyprop`, `gvn`, `licm`, `range` (`rangeChecks`), `dce`, `simplifycfg`.
  3. The late passes `strbuild`, then `unroll`.
  4. If a late pass changed the module, the fixpoint loop runs again with `first` = false.
- **Verification.** `runStep` verifies after a pass run that reported a change. With `always` set, it also verifies after a run that changed nothing. `always` is `first && round == 0`, so the round-0 passes and the late passes verify only when they change something.
  - Errors are `"<pass>: <verifier detail>"` and `"<pass>: internal error: <panic>"`.
- **ctx checks:**
  - `fixpoint` checks ctx at the start of each round.
  - `runStep` checks it before each enabled pass.
  - `runPass` checks it before each function of a per-function pass, and once after a module pass.
- **Per pass run.** `runPass` sets `pc.eff = nil` before the pass runs. It visits only functions with blocks, in `m.Funcs` order. Functions a pass appends during the run are not visited in that run.
- **Round guard.** `TestPipelineRounds` runs `pipeline` with `DefaultOptions()` on `foldSrc` and on `registryLoopSrc`, and requires `1 ≤ rounds < maxRounds`. C and D keep it green.
- **Callers.** `opt.DefaultOptions()` now turns all twelve passes on. With the stubs, no output changes. `opt.Run(m, opt.Options{})` still changes only the level.

**Stubs.** The files and function names are those of Part 0 §5.0. Each stub has a doc comment and the body `return false`. `inline.go` imports nothing; the others import `aurago/internal/wasbas/ir`.

**Taken names in package opt:**
- `pipeline`, `fixpoint`, `runOnce`, `runStep`, `runPass`, `maxRounds`, `passCtx`, `pass`;
- `setAllPasses`, `passByName`, `passNames`;
- test names: `registryLoopSrc`, `TestParsePasses`, `TestProfileSets`, `TestPipelineRounds`.

### B.3 compiler, resume and CLI (B3)

`compiler/compiler.go`:

```go
// Options override the profile defaults of IR and Build. The zero value keeps them.
type Options struct {
	Passes   *opt.Options // optimizer pass set; ignored for the Debug profile at L2, which never optimizes
	FuelThin *bool        // fuel-check thinning for Debug and IDE-Run; nil = on
}

func IRWith(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile, o Options) *IRResult
func BuildWith(ctx context.Context, p *project.Project, profile ir.Profile, o Options) *BuildResult

// internal
func passSet(level ir.Level, profile ir.Profile, o Options) opt.Options
func runStages(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile, o Options) *stages
func runBuild(ctx context.Context, p *project.Project, profile ir.Profile, o Options) *BuildResult
```

- **`passSet`** returns `*o.Passes` when it is set. Otherwise it returns `opt.ForProfile(ir.ProfileIDERun)` at L1 for every non-Release profile, and `opt.ForProfile(profile)` in every other case. `runStages` has already mapped ProfileNone to IDE-Run.
- **Resume call:** `resume.Options{Profile: profile, Thin: o.FuelThin == nil || *o.FuelThin}`.
- **`IR` and `Build`** keep their signatures and doc comments. Their bodies are `return IRWith(…, Options{})` and `return BuildWith(…, Options{})`.

`resume/resume.go` after B3. D2 bases its Old texts on this; the fuel loop at `resume.go:33-43` is unchanged:

```go
// Options selects the profile: Debug and IDE-Run insert fuel checks, Release does not.
// Thin turns on the fuel-check thinning of P5 Part 0 §6.2 (wired by D2); the zero value keeps a
// check on every back edge.
type Options struct {
	Profile ir.Profile
	Thin    bool
}
```

**CLI (`cmd/wasbas-dev/passes.go`):**

```go
func passFlag(list string, level ir.Level, profile ir.Profile) (compiler.Options, error)
func passBase(level ir.Level, profile ir.Profile) opt.Options // the P5-6 set a list starts from
func knownPass(name string) bool
func passListNames() []string
func passProfiles(field func(o *opt.Options) *bool) string
func cmdPasses(args []string, stdout, stderr io.Writer) int
const fuelThinDesc = "no fuel check in short counted loops; the enclosing check pays their trips"
```

- **Usage and messages.** Usage strings, the error text, the `passes` output and the exit codes are exactly those of Part 0 §8. The argument error is `passes: takes no arguments`.
- **build-suite** checks the list once with `passFlag(list, ir.L1, ir.ProfileNone)` before it loads the cases. A bad item exits 2.
- **New `buildCase` signature:** `buildCase(c *conformance.Case, outDir string, profiles []ir.Profile, passList string, stderr io.Writer) (suiteCase, bool, error)`.
- **Taken names in package main:** `passFlag`, `passBase`, `knownPass`, `passListNames`, `passProfiles`, `cmdPasses`, `fuelThinDesc`, and the test `TestPassesCommandAndFlag`.

### B.4 `TestPassDifferential` (B3)

- **Location.** It lives in `conformance/run_test.go`, together with `runCaseWith(t *testing.T, c *Case, spec runSpec, maxSteps int64, o compiler.Options)`. `runCase(t, c, spec, maxSteps)` is now a wrapper that passes `compiler.Options{}`.
- **Structure.** The test runs `t.Run("cases", …)`, then `t.Run(c.Name, …)` with `t.Parallel()`, for finite cases only. It is skipped under `-short`.
- **Labels, in this order:** `pass-promote`, `pass-sccp`, `pass-gvn`, `pass-licm`, `pass-range`, `pass-strbuild`, `pass-inline`, `pass-unroll`, `pass-fuelthin`.
  - Each `pass-<name>` run is L1, `ProfileNone`, `c.MaxSteps`, with `Passes: &o`, where `o = opt.BaseOptions()` with that one pass on.
  - `pass-fuelthin` is L2, IDE-Run, chaos seed 1, with `Passes: &base` (`opt.BaseOptions()`) and `FuelThin: &on`.
- **Command for new programs** (Part 0 §11): `go test ./internal/wasbas/conformance -run '(?i)(TestConformance|TestPassDifferential)/cases/opt_' -count=1`.
- **Prefixes.** `conformance.Prefixes` ends with `"qbc_", "opt_"`.

## Part 0 change requests

### CR B-1: Trip evaluates a small integer expression of the IV (Part 0 §4, Trip rules)

**Proposed change.** In §4 "Guarantees and rules", replace the four Trip sub-bullets "Header test", "IV", "Constants" and "N" with the following. The bullet "Single" stays as it is.

- **Header test.** `Header.Term` is `TermIf` with exactly one successor inside l. The header is not the function entry.
- **IV.** The IV is the first I32 or I64 header param that meets all three conditions:
  - every edge from outside l passes the same constant start;
  - every latch edge passes the same step: `Add(IV, k)`, `Add(k, IV)` or `Sub(IV, k)`. The IV operand may be seen through `OpCopy`, and k is a non-zero constant;
  - the header test depends on it.
- **Test expression.** `Cond` is an integer expression of the IV and constants, at most 8 levels deep. It is built from:
  - `OpCopy`;
  - `Add`, `Sub`, `Mul` and `Neg`, wrapping in their type;
  - `And`, `Or` and `Xor`;
  - the compares `Eq…GeU`;
  - `Select`, of which only the chosen arm is evaluated;
  - `ExtendS`, `ExtendU` and `Wrap`.

  Parts that do not depend on the IV are folded once.
- **Constants.**
  - A constant is `OpConstI32` or `OpConstI64`, or one of the ops above applied to constants.
  - Constants are seen through `OpCopy` and through "trivially constant" params, up to depth 8. Such a param gets the same constant or itself as every incoming arg. A param of the entry block never counts.
  - `forStmt` keeps end and step in SSA temps (`lower/control.go:151`); this rule covers them.
- **N** is computed by simulation:
  - start at Start and evaluate the test at each step;
  - stop when the test leaves the loop;
  - otherwise add Step.

  The result is false in two cases: Step would take the IV outside its type's range, or the test enters the body more than `TripLimit` times.

**Evidence:**
- `internal/wasbas/lower/control.go:148`: `down := fs.v(ir.OpLt, ir.I32, step, fs.zeroIR(it))` is computed before the loop, and L0 does not fold it.
- `internal/wasbas/lower/control.go:167`: the header test is `over := Select(down, Lt(i, end), Gt(i, end))`. `:171` branches `fs.branch(over, done, body)`, so the body is entered when the test is 0.
- `internal/wasbas/testdata/ir/loop.l0.ir:39` has `v6: i32 = lt v4, v5` in `b0`. Lines `:44-47` show the header `b2` testing `v11: i32 = select v6, v9, v10`.
- Part 0 requires `Cond` to be "an integer compare … between the IV and a constant". At L0, `Cond` is a `select`, so no L0 `For` loop ever matches.
- Debug builds lower at L0 and never run opt (`compiler.go:223`). So P5-14 thinning, which is on by default for Debug, would never apply there.
- At L1, constfold reduces the test to a plain `gt` (`internal/wasbas/testdata/ir/loop.l1.ir`). That is a special case of the general rule.
- §11 B1 test (3) lowers its `For` loops at L0 (`lower.Program`), so it passes only with this change.

**Reason:**
- Trip sees the shape that lowering produces, without any lowering change and without folding in resume.
- The cost stays linear in the test. IV-free parts are memoized, and the test is compiled once into closures. Each simulation step is a few closure calls, bounded by `TripLimit`.
- The strict Part 0 form is still accepted unchanged.

### Task B0: resume refills a live value with its frame slot type (bug fix)

**Files:**
- Modify: `internal/wasbas/resume/rewrite.go` (`fill`, one line)
- Test: `internal/wasbas/testdata/conformance/io_line_input_loop.bas`, `.in`, `.out` (create)

**Batch and dependencies:** batch 1, next to A1 and B1 (no shared file). B0 needs nothing, and it must land before C1.

**Why this task exists.** The P5a dry run found a compiler crash that is already on `main` (2aae3648b). A Sub or Function that reads `Line Input` into a local String and then runs a loop does not compile for Debug or IDE-Run:

```
error WB9002: Internal compiler error: IR verification failed after resume: resume: func Show b14: v43 struct.get: result has type i32, want ref $str.
```

Mechanism (`internal/wasbas/resume/rewrite.go`):
- `rewriteFunc` computes liveness and `rp.live` of every resume point before it calls `split`.
- `split` retypes a suspending host call that has a result (for example `wb.input_line`, result `ref $str`) to the i32 mode result (`v.Type = ir.I32`) and moves its uses to the join param.
- The loop's fuel check calls `wb.slice`, which is a resume point. Its stale `rp.live` still lists the original call value.
- `layoutFrame` gave that value a `ref $str` slot, but `fill` builds the `struct.get` with `x.Type`, which is now `i32`. The verifier rejects it.
- `saveAndReturn` and `repair` resolve the value through `r.resolve`; only `fill` reads the raw type.

At module level the bug is hidden today, because module variables live in globals. C1 (`promote`) turns them into SSA values, so after C1 every module-level `Line Input` followed by a loop would crash too (the demos `calc` and `adventure` did in the dry run). The fix reads the slot type, which is the type the verifier compares against.

**Minimal tests:** one conformance case, `io_line_input_loop`. It runs the Sub and the Function shape at every level and profile (and in the Node harness), so it fails today at the level 2 Debug and IDE-Run builds.

- [ ] **Step 1: Impact check for `fill`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "fill" --direction upstream --repo .
```
Expected: `fill` is an ambiguous name. Judge only the entry in `internal/wasbas/resume/rewrite.go`: its only caller is `rewriteFunc`, and the risk is LOW or UNKNOWN. On HIGH or CRITICAL for that entry, stop and report. On UNKNOWN, confirm with:

```bash
git grep -n "r.fill()\|func (r \*rewriter) fill" -- internal/wasbas/resume
```
Expected: two lines in `internal/wasbas/resume/rewrite.go`, the definition and the call in `rewriteFunc`.

- [ ] **Step 2: Add the regression case**

File: `internal/wasbas/testdata/conformance/io_line_input_loop.bas`
```basic
' io_line_input_loop: a line read into a local before a loop keeps its string across the loop's fuel checks
Sub Show()
    Dim s As String
    Line Input s
    Dim i As Integer
    For i = 1 To 3
        Print s; i
    Next
End Sub

Function Twice() As String
    Dim s As String
    Line Input s
    Dim i As Integer
    Dim r As String
    For i = 1 To 2
        r = r & s
    Next
    Twice = r
End Function

Show
Print Twice()
```

File: `internal/wasbas/testdata/conformance/io_line_input_loop.in`
```text
ab
cd
```

File: `internal/wasbas/testdata/conformance/io_line_input_loop.out`
```text
ab
ab 1
ab 2
ab 3
cd
cdcd
```

- [ ] **Step 3: Run the case and see it fail**

```bash
go test ./internal/wasbas/conformance -run '(?i)TestConformance/cases/io_line_input_loop$' -count=1
```
Expected: FAIL. The level 2 runs and the Debug/IDE-Run builds report `WB9002 … struct.get: result has type i32, want ref $str`.

- [ ] **Step 4: Fix `fill`**

Edit: `internal/wasbas/resume/rewrite.go`
Old:
```go
		for _, x := range rp.live {
			g := s.NewValue(ir.OpStructGet, x.Type, r.fr)
			g.Heap = r.frame
			g.AuxInt = int64(r.layout.slotOf[x] + 1)
		}
```
New:
```go
		for _, x := range rp.live {
			// rp.live was computed before split, and split retypes a suspending host call with a
			// result to the i32 mode result. The frame slot keeps the value's real type.
			g := s.NewValue(ir.OpStructGet, r.layout.slots[r.layout.slotOf[x]], r.fr)
			g.Heap = r.frame
			g.AuxInt = int64(r.layout.slotOf[x] + 1)
		}
```

- [ ] **Step 5: Run the tests and see them pass**

```bash
go test ./internal/wasbas/conformance -run '(?i)TestConformance/cases/io_line_input_loop$' -count=1
go test ./internal/wasbas/resume ./internal/wasbas/conformance ./internal/wasbas/examples -count=1
npm run test:wasbas
```
Expected: `ok` for each Go package, and the harness ends with `wasbas: <cases> cases, <runs> runs, <demos> demos OK`. No golden changes: the IR goldens have no resume point with a stale host-call result.

- [ ] **Step 6: Format and vet**

```bash
gofmt -l internal/wasbas/resume
go vet ./internal/wasbas/resume
```
Expected: no output.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "fix(wasbas): resume refills a live value with its frame slot type" -- internal/wasbas/resume/rewrite.go internal/wasbas/testdata/conformance/io_line_input_loop.bas internal/wasbas/testdata/conformance/io_line_input_loop.in internal/wasbas/testdata/conformance/io_line_input_loop.out
```
Expected: detect-changes lists `fill` (PARTIAL because of foreign dirty files; note it). The helper prints one commit with the four files.

### Task B1: analysis package

**Files:**
- Create: `internal/wasbas/analysis/uses.go`, `internal/wasbas/analysis/loops.go`, `internal/wasbas/analysis/callgraph.go`, `internal/wasbas/analysis/effects.go`, `internal/wasbas/analysis/trip.go`
- Test: `internal/wasbas/analysis/analysis_test.go`

**Batch:** 1, together with A1. It needs nothing.

**Minimal tests:** exactly the four of Part 0 §11 B1:
- `TestLoops`, which also checks two dominance frontiers, because the CHK walk is easy to get wrong;
- `TestEffects`;
- `TestTrip`;
- `TestUsesReplace`.

- [ ] **Step 1: Confirm the package is new**

B1 creates a new package and edits no existing symbol, so there is no impact step.

```bash
git ls-files internal/wasbas/analysis
```
Expected: no output.

- [ ] **Step 2: Write the failing tests**

File: `internal/wasbas/analysis/analysis_test.go`
```go
package analysis

import (
	"slices"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/sema"
)

// TestLoops builds two nested loops and an irreducible two-entry cycle by hand.
func TestLoops(t *testing.T) {
	m := ir.NewModule("t")
	f := m.NewFunc("F", ir.FuncUser, []ir.Type{ir.I32}, nil)
	b0 := f.Entry()
	n := b0.Params[0]
	b1, b2, b3, b4, b5 := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	b0.SetJump(b1)
	b1.SetIf(n, ir.Edge{To: b2}, ir.Edge{To: b5})
	b2.SetIf(n, ir.Edge{To: b3}, ir.Edge{To: b4})
	b3.SetJump(b2)
	b4.SetJump(b1)
	b5.SetReturn()
	fo := Loops(f)
	if fo.Irreducible || len(fo.Loops) != 2 {
		t.Fatalf("irreducible %v, %d loops", fo.Irreducible, len(fo.Loops))
	}
	outer, inner := fo.Loops[0], fo.Loops[1]
	if outer.Header != b1 || outer.Depth != 1 || outer.Parent != nil || !slices.Equal(outer.Latches, []*ir.Block{b4}) || !slices.Equal(outer.Blocks, []*ir.Block{b1, b2, b4, b3}) {
		t.Fatalf("outer loop: header b%d depth %d, %d blocks", outer.Header.ID, outer.Depth, len(outer.Blocks))
	}
	if inner.Header != b2 || inner.Depth != 2 || inner.Parent != outer || !slices.Equal(outer.Children, []*Loop{inner}) || !slices.Equal(inner.Latches, []*ir.Block{b3}) || !slices.Equal(inner.Blocks, []*ir.Block{b2, b3}) {
		t.Fatalf("inner loop: header b%d depth %d, %d blocks", inner.Header.ID, inner.Depth, len(inner.Blocks))
	}
	if !slices.Equal(outer.Exits, []Exit{{From: b1, Succ: 1}}) || outer.Exits[0].To() != b5 || !slices.Equal(inner.Exits, []Exit{{From: b2, Succ: 1}}) {
		t.Fatalf("exits %v and %v", outer.Exits, inner.Exits)
	}
	if fo.Innermost(b3) != inner || fo.Innermost(b4) != outer || fo.Innermost(b5) != nil || !outer.Contains(b3) || inner.Contains(b4) {
		t.Fatal("Innermost or Contains is wrong")
	}
	df := Frontiers(f, fo.Dom)
	if !slices.Equal(df[b4], []*ir.Block{b1}) || !slices.Equal(df[b2], []*ir.Block{b1, b2}) || len(df[b5]) != 0 {
		t.Fatalf("frontiers: b4 %v, b2 %v", df[b4], df[b2])
	}
	g := m.NewFunc("G", ir.FuncUser, []ir.Type{ir.I32}, nil)
	c0 := g.Entry()
	c1, c2, c3 := g.NewBlock(), g.NewBlock(), g.NewBlock()
	c0.SetIf(c0.Params[0], ir.Edge{To: c1}, ir.Edge{To: c2})
	c1.SetIf(c0.Params[0], ir.Edge{To: c2}, ir.Edge{To: c3})
	c2.SetJump(c1)
	c3.SetReturn()
	if gf := Loops(g); !gf.Irreducible || len(gf.Loops) != 0 {
		t.Fatalf("two-entry cycle: irreducible %v, %d loops", gf.Irreducible, len(gf.Loops))
	}
}

// TestEffects checks a call summary, a host call and MainOnly on a hand-built module.
func TestEffects(t *testing.T) {
	m := ir.NewModule("t")
	g, h, q := m.AddGlobal("g", ir.I32), m.AddGlobal("h", ir.I32), m.AddGlobal("q", ir.I32)
	str := m.StrType()
	m.Hosts = append(m.Hosts, &ir.HostImport{Index: 0, Module: "wb", Name: "print_str", Params: []ir.Type{ir.Ref(str)}})
	mainFn := m.NewFunc("$main", ir.FuncMain, nil, nil)
	set := m.NewFunc("Set", ir.FuncUser, nil, nil)
	caller := m.NewFunc("Caller", ir.FuncUser, nil, nil)
	flush := m.NewFunc("Flush", ir.FuncUser, nil, nil)
	m.QBFlush = flush

	sb := set.Entry()
	one := sb.NewValue(ir.OpConstI32, ir.I32)
	one.AuxInt = 1
	sb.NewValue(ir.OpGlobalSet, ir.Void, one).Global = g
	sb.SetReturn()

	cb := caller.Entry()
	cb.NewValue(ir.OpCall, ir.Void).Func = set
	cb.SetReturn()

	fb := flush.Entry()
	fb.NewValue(ir.OpGlobalGet, ir.I32).Global = q
	fb.SetReturn()

	mb := mainFn.Entry()
	toCaller := mb.NewValue(ir.OpCall, ir.Void)
	toCaller.Func = caller
	hv := mb.NewValue(ir.OpGlobalGet, ir.I32)
	hv.Global = h
	mb.NewValue(ir.OpGlobalSet, ir.Void, hv).Global = h
	mb.NewValue(ir.OpGlobalGet, ir.I32).Global = q
	s := mb.NewValue(ir.OpConstStr, ir.Ref(str))
	host := mb.NewValue(ir.OpCallHost, ir.Void, s)
	host.Sym = m.Hosts[0].FullName()
	mb.SetReturn()

	e := Analyze(m)
	gc, hc, qc := Class{Kind: ClassGlobal, Global: g}, Class{Kind: ClassGlobal, Global: h}, Class{Kind: ClassGlobal, Global: q}
	cs := e.Func(caller)
	if !cs.Writes.Has(gc) || cs.Writes.Has(hc) || cs.Writes.Any || cs.Raises || cs.Suspends || !e.Writes(toCaller, gc) {
		t.Fatalf("Caller summary %+v: a global written through a call belongs to the caller's Writes", *cs)
	}
	if !e.MainOnly(h) || e.MainOnly(q) || e.MainOnly(g) {
		t.Fatal("MainOnly: h is used only in $main, QBFlush reads q, Set writes g")
	}
	if e.Writes(host, hc) || !e.Writes(host, qc) || !e.Writes(host, Class{Kind: ClassData, Heap: str}) || !e.Func(mainFn).Raises {
		t.Fatal("a host call writes everything except main-only globals, and it may raise")
	}
	if cg := e.Calls(); len(cg.SCCs) != 4 || cg.SCCs[0][0] != set || cg.Sites[set] != 1 || cg.Recursive[set] {
		t.Fatalf("call graph SCCs %v", cg.SCCs)
	}
}

const tripSrc = "Sub TripA()\n  Dim i As Integer\n  For i = 1 To 10\n    Print i\n  Next\nEnd Sub\n" +
	"Sub TripB()\n  Dim i As Integer\n  For i = 1 To 10 Step 2\n    Print i\n  Next\nEnd Sub\n" +
	"Sub TripC(n As Integer)\n  Dim i As Integer\n  For i = 1 To n\n    Print i\n  Next\nEnd Sub\n" +
	"TripA\nTripB\nTripC 3\n"

// TestTrip lowers three For loops to L0 (change request B-1) and counts their trips.
func TestTrip(t *testing.T) {
	res := sema.CheckSource("main.bas", tripSrc, sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("sema errors: %+v", res.Diags)
	}
	m, ds := lower.Program(res)
	if len(ds) > 0 || m == nil {
		t.Fatalf("lower: %+v", ds)
	}
	for _, c := range []struct {
		name           string
		ok             bool
		start, step, n int64
	}{
		{"TripA", true, 1, 1, 10},
		{"TripB", true, 1, 2, 5},
		{"TripC", false, 0, 0, 0},
	} {
		f := m.FuncByName(c.name)
		if f == nil {
			t.Fatalf("no function %s", c.name)
		}
		fo := Loops(f)
		if len(fo.Loops) != 1 {
			t.Fatalf("%s: %d loops", c.name, len(fo.Loops))
		}
		got, ok := Trip(f, fo.Loops[0])
		if ok != c.ok || got.Start != c.start || got.Step != c.step || got.N != c.n || (ok && (!got.Single || got.IV == nil)) {
			t.Fatalf("%s: Trip = %+v, %v", c.name, got, ok)
		}
	}
}

// TestUsesReplace lists the uses of one function and moves them to a new value.
func TestUsesReplace(t *testing.T) {
	m := ir.NewModule("t")
	f := m.NewFunc("U", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	x := b0.Params[0]
	b1 := f.NewBlock()
	p := b1.AddParam(ir.I32)
	a := b0.NewValue(ir.OpAdd, ir.I32, x, x)
	b0.SetIf(x, ir.Edge{To: b1, Args: []*ir.Value{a}}, ir.Edge{To: b1, Args: []*ir.Value{x}})
	b1.SetReturn(p)
	u := Uses(f)
	want := []Use{{Kind: UseArg, Block: b0, User: a}, {Kind: UseArg, Block: b0, User: a, Index: 1}, {Kind: UseCond, Block: b0}, {Kind: UseEdge, Block: b0, Succ: 1}}
	if !slices.Equal(u[x], want) || !slices.Equal(u[a], []Use{{Kind: UseEdge, Block: b0}}) || !slices.Equal(u[p], []Use{{Kind: UseRet, Block: b1}}) {
		t.Fatalf("uses: x %v, a %v, p %v", u[x], u[a], u[p])
	}
	c := b0.InsertValue(0, ir.OpConstI32, ir.I32)
	u.Replace(x, c)
	if a.Args[0] != c || a.Args[1] != c || b0.Term.Cond != c || b0.Term.Succs[1].Args[0] != c || len(u[c]) != 4 || len(u[x]) != 0 {
		t.Fatal("Replace must rewrite all four slots and move the uses")
	}
}
```

- [ ] **Step 3: Run the tests and see them fail**

```bash
go test ./internal/wasbas/analysis -count=1
```
Expected: FAIL to build. The errors include `undefined: Loops`, `undefined: Frontiers`, `undefined: Analyze`, `undefined: Trip` and `undefined: Uses`.

- [ ] **Step 4: Create the use lists**

File: `internal/wasbas/analysis/uses.go`
```go
// Package analysis holds the IR analyses shared by opt and resume (P5 Part 0 §4).
// It imports only the IR package; opt and resume import it, never the other way round.
package analysis

import "aurago/internal/wasbas/ir"

// UseKind says where an operand slot sits.
type UseKind uint8

const (
	UseArg  UseKind = iota // User.Args[Index]
	UseCond                // Block.Term.Cond
	UseRet                 // Block.Term.Args[Index]
	UseEdge                // Block.Term.Succs[Succ].Args[Index]
)

// Use is one operand slot that holds a value.
type Use struct {
	Kind  UseKind
	Block *ir.Block
	User  *ir.Value // UseArg only
	Succ  int       // UseEdge only
	Index int       // UseArg, UseRet, UseEdge
}

// UseMap lists the uses of every value of one function.
type UseMap map[*ir.Value][]Use

// Uses scans f once: blocks in f.Blocks order, values in order, then Cond, return args, edge args.
func Uses(f *ir.Func) UseMap {
	u := UseMap{}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			for i, a := range v.Args {
				u[a] = append(u[a], Use{Kind: UseArg, Block: b, User: v, Index: i})
			}
		}
		if c := b.Term.Cond; c != nil {
			u[c] = append(u[c], Use{Kind: UseCond, Block: b})
		}
		for i, a := range b.Term.Args {
			u[a] = append(u[a], Use{Kind: UseRet, Block: b, Index: i})
		}
		for s, e := range b.Term.Succs {
			for i, a := range e.Args {
				u[a] = append(u[a], Use{Kind: UseEdge, Block: b, Succ: s, Index: i})
			}
		}
	}
	return u
}

// Replace stores new in every slot recorded for old and moves those uses to new.
func (u UseMap) Replace(old, new *ir.Value) {
	if old == new {
		return
	}
	uses := u[old]
	for _, x := range uses {
		x.store(new)
	}
	delete(u, old)
	if new != nil && len(uses) > 0 {
		u[new] = append(u[new], uses...)
	}
}

// store writes v into the slot of x.
func (x Use) store(v *ir.Value) {
	switch x.Kind {
	case UseArg:
		x.User.Args[x.Index] = v
	case UseCond:
		x.Block.Term.Cond = v
	case UseRet:
		x.Block.Term.Args[x.Index] = v
	case UseEdge:
		x.Block.Term.Succs[x.Succ].Args[x.Index] = v
	}
}
```

- [ ] **Step 5: Create the loop forest**

File: `internal/wasbas/analysis/loops.go`
```go
package analysis

import (
	"slices"

	"aurago/internal/wasbas/ir"
)

// Loop is a natural loop; natural loops that share a header are one Loop.
type Loop struct {
	Header   *ir.Block
	Latches  []*ir.Block // loop blocks with an edge to Header, in f.Blocks order
	Blocks   []*ir.Block // Header first, then the other blocks in reverse postorder
	Exits    []Exit      // edges from a loop block to a block outside, in Blocks then successor order
	Parent   *Loop       // innermost enclosing loop; nil for an outermost loop
	Children []*Loop
	Depth    int // 1 for an outermost loop

	forest *Forest
}

// Contains reports whether b belongs to l (blocks of nested loops included).
func (l *Loop) Contains(b *ir.Block) bool {
	if l == nil || l.forest == nil {
		return false
	}
	for x := l.forest.inner[b]; x != nil; x = x.Parent {
		if x == l {
			return true
		}
		if x.Depth <= l.Depth {
			return false
		}
	}
	return false
}

// Exit is successor Succ of From; it leaves the loop.
type Exit struct {
	From *ir.Block
	Succ int
}

// To returns the block the exit edge enters.
func (e Exit) To() *ir.Block { return e.From.Term.Succs[e.Succ].To }

// Forest is the loop forest of one function.
type Forest struct {
	Loops       []*Loop     // every loop; a parent before its children; siblings in RPO of their headers
	Dom         *ir.DomTree // the dominator tree the forest was built from
	Irreducible bool        // a retreating edge enters a block that does not dominate its source

	// inner is the innermost loop of every loop block; preds lists the predecessors of every
	// reachable block from the terminators, one entry per edge.
	inner map[*ir.Block]*Loop
	preds map[*ir.Block][]*ir.Block
}

// Loops builds the forest from the current terminators.
func Loops(f *ir.Func) *Forest {
	rpo := f.RPO()
	fo := &Forest{Dom: f.Dominators(), inner: map[*ir.Block]*Loop{}, preds: termPreds(rpo)}
	if len(rpo) == 0 {
		return fo
	}
	pos := make(map[*ir.Block]int, len(f.Blocks))
	for i, b := range f.Blocks {
		pos[b] = i
	}
	latches := map[*ir.Block][]*ir.Block{}
	var headers []*ir.Block
	for _, b := range rpo {
		for _, s := range fo.preds[b] {
			if fo.Dom.Dominates(b, s) && !slices.Contains(latches[b], s) {
				latches[b] = append(latches[b], s)
			}
		}
		if len(latches[b]) > 0 {
			headers = append(headers, b)
		}
	}
	// Inner loops first: an inner header is dominated by the outer one, so it comes later in RPO.
	for i := len(headers) - 1; i >= 0; i-- {
		h := headers[i]
		l := &Loop{Header: h, Latches: latches[h], forest: fo}
		slices.SortFunc(l.Latches, func(a, b *ir.Block) int { return pos[a] - pos[b] })
		fo.inner[h] = l
		fo.claim(l)
	}
	for _, h := range headers {
		l := fo.inner[h]
		fo.Loops = append(fo.Loops, l)
		if l.Parent == nil {
			l.Depth = 1
			continue
		}
		l.Depth = l.Parent.Depth + 1
		l.Parent.Children = append(l.Parent.Children, l)
	}
	for _, b := range rpo {
		for l := fo.inner[b]; l != nil; l = l.Parent {
			l.Blocks = append(l.Blocks, b)
		}
	}
	for _, l := range fo.Loops {
		for _, b := range l.Blocks {
			for s, e := range b.Term.Succs {
				if !l.Contains(e.To) {
					l.Exits = append(l.Exits, Exit{From: b, Succ: s})
				}
			}
		}
	}
	fo.Irreducible = irreducible(f, fo.Dom)
	return fo
}

// claim walks backwards from the latches of l to its header and claims every block on the way.
// A block that already belongs to an inner loop stands for that whole loop: its outermost loop
// so far becomes a child of l, and the walk goes on from that loop's header.
func (fo *Forest) claim(l *Loop) {
	work := append([]*ir.Block(nil), l.Latches...)
	for len(work) > 0 {
		b := work[len(work)-1]
		work = work[:len(work)-1]
		if b == l.Header {
			continue
		}
		top := fo.inner[b]
		if top == nil {
			fo.inner[b] = l
			work = append(work, fo.preds[b]...)
			continue
		}
		for top.Parent != nil {
			top = top.Parent
		}
		if top != l {
			top.Parent = l
			work = append(work, fo.preds[top.Header]...)
		}
	}
}

// Innermost returns the innermost loop that contains b, or nil.
func (fo *Forest) Innermost(b *ir.Block) *Loop {
	if fo == nil {
		return nil
	}
	return fo.inner[b]
}

// termPreds lists the predecessors of the blocks reached from rpo, taken from the terminators:
// one entry per edge, sources in rpo order.
func termPreds(rpo []*ir.Block) map[*ir.Block][]*ir.Block {
	preds := make(map[*ir.Block][]*ir.Block, len(rpo))
	for _, b := range rpo {
		for _, e := range b.Term.Succs {
			preds[e.To] = append(preds[e.To], b)
		}
	}
	return preds
}

// irreducible reports whether a DFS from the entry finds a retreating edge (its target is on the
// DFS stack, as in resume's backEdges) whose target does not dominate its source.
func irreducible(f *ir.Func, dom *ir.DomTree) bool {
	if len(f.Blocks) == 0 {
		return false
	}
	type frame struct {
		b *ir.Block
		i int
	}
	const onStack, done = 1, 2
	state := make(map[*ir.Block]uint8, len(f.Blocks))
	stack := []frame{{f.Blocks[0], 0}}
	state[f.Blocks[0]] = onStack
	for len(stack) > 0 {
		top := &stack[len(stack)-1]
		if top.i == len(top.b.Term.Succs) {
			state[top.b] = done
			stack = stack[:len(stack)-1]
			continue
		}
		from, to := top.b, top.b.Term.Succs[top.i].To
		top.i++
		switch state[to] {
		case 0:
			state[to] = onStack
			stack = append(stack, frame{to, 0})
		case onStack:
			if !dom.Dominates(to, from) {
				return true
			}
		}
	}
	return false
}

// Frontiers returns the dominance frontier of every reachable block (Cooper, Harvey and Kennedy).
// The entry block counts as a join point when it has a predecessor, because the function entry
// reaches it too.
func Frontiers(f *ir.Func, dom *ir.DomTree) map[*ir.Block][]*ir.Block {
	rpo := f.RPO()
	preds := termPreds(rpo)
	df := make(map[*ir.Block][]*ir.Block, len(rpo))
	for _, b := range rpo {
		df[b] = nil
	}
	for i, b := range rpo {
		ps := preds[b]
		if len(ps) < 2 && (i != 0 || len(ps) == 0) {
			continue
		}
		stop := dom.Idom(b)
		for _, p := range ps {
			for r := p; r != nil && r != stop; r = dom.Idom(r) {
				if l := df[r]; len(l) > 0 && l[len(l)-1] == b {
					break
				}
				df[r] = append(df[r], b)
			}
		}
	}
	return df
}
```

- [ ] **Step 6: Create the call graph**

File: `internal/wasbas/analysis/callgraph.go`
```go
package analysis

import "aurago/internal/wasbas/ir"

// CallGraph is the direct call graph of a module (OpCall only; WasBas emits no indirect calls).
type CallGraph struct {
	SCCs      [][]*ir.Func      // strongly connected components, callees first (Tarjan)
	Recursive map[*ir.Func]bool // in an SCC with two or more members, or calls itself
	Sites     map[*ir.Func]int  // number of OpCall values in the module that target the function

	// posOf is the position of every function in m.Funcs; edges lists the distinct callee
	// positions of every function, in call order.
	posOf map[*ir.Func]int
	edges [][]int
}

// Calls builds the call graph of m. It never renumbers functions.
func Calls(m *ir.Module) *CallGraph {
	n := len(m.Funcs)
	g := &CallGraph{Recursive: map[*ir.Func]bool{}, Sites: map[*ir.Func]int{}, posOf: make(map[*ir.Func]int, n), edges: make([][]int, n)}
	for i, f := range m.Funcs {
		g.posOf[f] = i
	}
	stamp := make([]int, n) // stamp[t] == i+1 once t is a callee of function i
	for i, f := range m.Funcs {
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op != ir.OpCall || v.Func == nil {
					continue
				}
				g.Sites[v.Func]++
				t, ok := g.posOf[v.Func]
				if !ok {
					continue
				}
				if t == i {
					g.Recursive[f] = true
				}
				if stamp[t] != i+1 {
					stamp[t] = i + 1
					g.edges[i] = append(g.edges[i], t)
				}
			}
		}
	}
	g.tarjan(m.Funcs)
	return g
}

// tarjan fills SCCs, callees first, and marks the members of SCCs with two or more functions.
func (g *CallGraph) tarjan(funcs []*ir.Func) {
	n := len(funcs)
	index, low, onStack := make([]int, n), make([]int, n), make([]bool, n)
	for i := range index {
		index[i] = -1
	}
	var stack []int
	next := 0
	var visit func(v int)
	visit = func(v int) {
		index[v], low[v] = next, next
		next++
		stack = append(stack, v)
		onStack[v] = true
		for _, w := range g.edges[v] {
			if index[w] < 0 {
				visit(w)
				low[v] = min(low[v], low[w])
			} else if onStack[w] {
				low[v] = min(low[v], index[w])
			}
		}
		if low[v] != index[v] {
			return
		}
		var comp []*ir.Func
		for {
			w := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			onStack[w] = false
			comp = append(comp, funcs[w])
			if w == v {
				break
			}
		}
		if len(comp) > 1 {
			for _, f := range comp {
				g.Recursive[f] = true
			}
		}
		g.SCCs = append(g.SCCs, comp)
	}
	for v := 0; v < n; v++ {
		if index[v] < 0 {
			visit(v)
		}
	}
}
```

- [ ] **Step 7: Create the memory effects**

File: `internal/wasbas/analysis/effects.go`
```go
package analysis

import "aurago/internal/wasbas/ir"

// ClassKind is the kind of a memory alias class.
type ClassKind uint8

const (
	ClassNone   ClassKind = iota
	ClassGlobal           // one module global: Global
	ClassField            // one field: Heap (canonical, see CanonField) and Field
	ClassData             // the elements of one data or string heap type: Heap
	ClassAny              // all memory
)

// Class is one memory alias class.
type Class struct {
	Kind   ClassKind
	Global *ir.Global
	Heap   *ir.HeapType
	Field  int
}

// FieldKey names a canonical field.
type FieldKey struct {
	Heap  *ir.HeapType
	Field int
}

// ClassSet is a set of classes; the zero value is empty.
type ClassSet struct {
	Any     bool
	Globals map[*ir.Global]bool
	Fields  map[FieldKey]bool
	Data    map[*ir.HeapType]bool
}

// Add puts c into s. A field is kept under its canonical heap type. Once s.Any is set, the
// single classes are dropped, because Any covers them.
func (s *ClassSet) Add(c Class) {
	if s.Any {
		return
	}
	switch c.Kind {
	case ClassGlobal:
		if s.Globals == nil {
			s.Globals = map[*ir.Global]bool{}
		}
		s.Globals[c.Global] = true
	case ClassField:
		if s.Fields == nil {
			s.Fields = map[FieldKey]bool{}
		}
		s.Fields[FieldKey{Heap: CanonField(c.Heap, c.Field), Field: c.Field}] = true
	case ClassData:
		if s.Data == nil {
			s.Data = map[*ir.HeapType]bool{}
		}
		s.Data[c.Heap] = true
	case ClassAny:
		*s = ClassSet{Any: true}
	}
}

// AddAll puts every class of t into s.
func (s *ClassSet) AddAll(t *ClassSet) {
	if t.Any {
		*s = ClassSet{Any: true}
		return
	}
	for g := range t.Globals {
		s.Add(Class{Kind: ClassGlobal, Global: g})
	}
	for k := range t.Fields {
		s.Add(Class{Kind: ClassField, Heap: k.Heap, Field: k.Field})
	}
	for h := range t.Data {
		s.Add(Class{Kind: ClassData, Heap: h})
	}
}

// Has reports whether s may contain memory of class c (always true when s.Any).
// For ClassAny it reports whether s holds any class at all.
func (s *ClassSet) Has(c Class) bool {
	if s.Any {
		return true
	}
	switch c.Kind {
	case ClassGlobal:
		return s.Globals[c.Global]
	case ClassField:
		return s.Fields[FieldKey{Heap: CanonField(c.Heap, c.Field), Field: c.Field}]
	case ClassData:
		return s.Data[c.Heap]
	case ClassAny:
		return len(s.Globals)+len(s.Fields)+len(s.Data) > 0
	}
	return false
}

// Summary is what calling a function may do, callees included.
type Summary struct {
	Reads, Writes ClassSet
	Raises        bool // may stop with a runtime error (check, OpRaise, OpRefCast, host call, or a callee that may)
	Throws        bool // may write the exception global "$wb_exc"
	Suspends      bool // may reach a suspending host import
}

// merge adds what calling a function with summary t does to s. Throws is derived from Writes
// once the whole SCC is collected.
func (s *Summary) merge(t *Summary) {
	s.Reads.AddAll(&t.Reads)
	s.Writes.AddAll(&t.Writes)
	s.Raises = s.Raises || t.Raises
	s.Suspends = s.Suspends || t.Suspends
}

// Effects holds the summaries of one module, computed bottom-up over the SCCs of Calls(m).
type Effects struct {
	m       *ir.Module
	calls   *CallGraph
	sums    map[*ir.Func]*Summary
	outside map[*ir.Global]bool
	exc     *ir.Global
	top     *Summary
}

// Analyze computes the summary of every function of m; the functions of one SCC share one
// summary. A function that is not in m.Funcs (one that a pass adds later) gets the summary
// that may do everything.
func Analyze(m *ir.Module) *Effects {
	e := &Effects{m: m, calls: Calls(m), sums: map[*ir.Func]*Summary{}, outside: map[*ir.Global]bool{}}
	for _, g := range m.Globals {
		if g.Name == "$wb_exc" {
			e.exc = g
		}
	}
	e.top = &Summary{Reads: ClassSet{Any: true}, Writes: ClassSet{Any: true}, Raises: true, Throws: e.exc != nil, Suspends: true}
	for _, f := range m.Funcs {
		e.markOutside(f)
	}
	if _, listed := e.calls.posOf[m.QBFlush]; m.QBFlush != nil && !listed {
		e.markOutside(m.QBFlush)
	}
	merged := map[*Summary]*Summary{}
	for _, comp := range e.calls.SCCs {
		s := &Summary{}
		for _, f := range comp {
			e.collect(s, f, merged)
		}
		s.Throws = e.exc != nil && s.Writes.Has(Class{Kind: ClassGlobal, Global: e.exc})
		for _, f := range comp {
			e.sums[f] = s
		}
	}
	return e
}

// markOutside records every global that f reads or writes, unless f is the entry function.
func (e *Effects) markOutside(f *ir.Func) {
	if f == e.m.Entry {
		return
	}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if (v.Op == ir.OpGlobalGet || v.Op == ir.OpGlobalSet) && v.Global != nil {
				e.outside[v.Global] = true
			}
		}
	}
}

// collect adds the direct effects of f and the summaries of its callees outside the SCC to s.
// merged remembers into which SCC summary a callee summary was merged last, so that every
// callee summary is merged once per SCC.
func (e *Effects) collect(s *Summary, f *ir.Func, merged map[*Summary]*Summary) {
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			switch v.Op {
			case ir.OpGlobalGet, ir.OpStructGet, ir.OpDataGet, ir.OpDataLen:
				s.Reads.Add(e.Read(v))
			case ir.OpGlobalSet:
				s.Writes.Add(Class{Kind: ClassGlobal, Global: v.Global})
			case ir.OpStructSet:
				s.Writes.Add(Class{Kind: ClassField, Heap: v.Heap, Field: int(v.AuxInt)})
			case ir.OpDataSet, ir.OpDataFill:
				s.Writes.Add(Class{Kind: ClassData, Heap: v.Heap})
			case ir.OpDataCopy:
				s.Reads.Add(Class{Kind: ClassData, Heap: v.Heap})
				s.Writes.Add(Class{Kind: ClassData, Heap: v.Heap})
			case ir.OpCall:
				cs := e.sums[v.Func]
				if cs == nil {
					if _, known := e.calls.posOf[v.Func]; known {
						continue // same SCC: its values are collected directly
					}
					cs = e.top
				}
				if merged[cs] != s {
					merged[cs] = s
					s.merge(cs)
				}
			case ir.OpCallHost:
				s.Reads.Add(Class{Kind: ClassAny})
				s.Writes.Add(Class{Kind: ClassAny})
				s.Raises = true
				if h := e.host(v); h == nil || h.Suspends {
					s.Suspends = true
				}
			case ir.OpRaise, ir.OpRefCast:
				s.Raises = true
			case ir.OpModeCheck, ir.OpModeSet, ir.OpFuelDec, ir.OpSaveFrame, ir.OpLoadFrame:
				s.Reads.Add(Class{Kind: ClassAny})
				s.Writes.Add(Class{Kind: ClassAny})
			default:
				if _, check := ir.TestOf(v.Op); check {
					s.Raises = true
				}
			}
		}
	}
}

// host returns the import that host call v calls, or nil when the index is out of range.
func (e *Effects) host(v *ir.Value) *ir.HostImport {
	if v.AuxInt < 0 || int(v.AuxInt) >= len(e.m.Hosts) {
		return nil
	}
	return e.m.Hosts[v.AuxInt]
}

// Func returns the summary of f; a function the analysis has not seen may do everything.
func (e *Effects) Func(f *ir.Func) *Summary {
	if s := e.sums[f]; s != nil {
		return s
	}
	return e.top
}

// Calls returns the call graph the summaries were built from.
func (e *Effects) Calls() *CallGraph { return e.calls }

// MainOnly reports whether no function other than m.Entry contains a GlobalGet or GlobalSet of g.
// Every function of the module counts: user, rtlib, generated, lambdas and m.QBFlush.
func (e *Effects) MainOnly(g *ir.Global) bool { return g != nil && !e.outside[g] }

// Read returns the class a load reads (GlobalGet, StructGet, DataGet, DataLen), else Class{}.
func (e *Effects) Read(v *ir.Value) Class {
	switch v.Op {
	case ir.OpGlobalGet:
		return Class{Kind: ClassGlobal, Global: v.Global}
	case ir.OpStructGet:
		return Class{Kind: ClassField, Heap: CanonField(v.Heap, int(v.AuxInt)), Field: int(v.AuxInt)}
	case ir.OpDataGet, ir.OpDataLen:
		return Class{Kind: ClassData, Heap: v.Heap}
	}
	return Class{}
}

// Writes reports whether v may write memory of class c. A call or host call never writes a
// global that only m.Entry touches. Apart from that, a host call writes everything, and a call
// writes what its callee summary writes. ClassAny asks whether v writes anything at all.
func (e *Effects) Writes(v *ir.Value, c Class) bool {
	if c.Kind == ClassNone {
		return false
	}
	switch v.Op {
	case ir.OpCall, ir.OpCallHost:
		if c.Kind == ClassGlobal && e.MainOnly(c.Global) {
			return false
		}
		if v.Op == ir.OpCallHost {
			return true
		}
		return e.Func(v.Func).Writes.Has(c)
	case ir.OpGlobalSet:
		return c.Kind == ClassAny || (c.Kind == ClassGlobal && c.Global == v.Global)
	case ir.OpStructSet:
		f := int(v.AuxInt)
		return c.Kind == ClassAny || (c.Kind == ClassField && c.Field == f && CanonField(c.Heap, c.Field) == CanonField(v.Heap, f))
	case ir.OpDataSet, ir.OpDataFill, ir.OpDataCopy:
		return c.Kind == ClassAny || (c.Kind == ClassData && c.Heap == v.Heap)
	case ir.OpModeSet, ir.OpFuelDec, ir.OpSaveFrame:
		return true
	}
	return false
}

// Pure reports ops without memory access, allocation, raise or mark.
func Pure(v *ir.Value) bool {
	switch v.Op {
	case ir.OpConstI32, ir.OpConstI64, ir.OpConstF32, ir.OpConstF64, ir.OpConstNull, ir.OpCopy,
		ir.OpAdd, ir.OpSub, ir.OpMul, ir.OpNeg, ir.OpDivF, ir.OpDivS, ir.OpRemS,
		ir.OpAnd, ir.OpOr, ir.OpXor, ir.OpNot, ir.OpShl, ir.OpShrS, ir.OpShrU, ir.OpRotl,
		ir.OpAbsF, ir.OpFloor, ir.OpTrunc, ir.OpSqrt,
		ir.OpEq, ir.OpNe, ir.OpLt, ir.OpLe, ir.OpGt, ir.OpGe, ir.OpLtU, ir.OpLeU, ir.OpGtU, ir.OpGeU,
		ir.OpSelect, ir.OpExtendS, ir.OpExtendU, ir.OpWrap, ir.OpI2F, ir.OpF2F, ir.OpF2I, ir.OpBits,
		ir.OpExtract, ir.OpRefEq:
		return true
	}
	_, test := ir.CheckOf(v.Op)
	return test
}

// Speculable reports pure ops that never trap, so they may run on a path that did not run them.
// An integer DivS or RemS qualifies only with a constant divisor other than 0 (codegen handles
// the divisor -1 without a trap).
func Speculable(v *ir.Value) bool {
	if !Pure(v) {
		return false
	}
	if (v.Op == ir.OpDivS || v.Op == ir.OpRemS) && v.Type.IsInt() {
		d := v.Args[1]
		return (d.Op == ir.OpConstI32 || d.Op == ir.OpConstI64) && d.AuxInt != 0
	}
	return true
}

// NonNull lists the refs of f that cannot be null: StructNew, DataNew and ConstStr results, and
// block params all of whose incoming args are non-null (cycles count as non-null).
func NonNull(f *ir.Func) map[*ir.Value]bool {
	nn := map[*ir.Value]bool{}
	in := map[*ir.Value][]*ir.Value{}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpStructNew || v.Op == ir.OpDataNew || v.Op == ir.OpConstStr {
				nn[v] = true
			}
		}
		for _, e := range b.Term.Succs {
			for i, a := range e.Args {
				if i < len(e.To.Params) && e.To.Params[i].Type.Kind == ir.KRef {
					p := e.To.Params[i]
					in[p] = append(in[p], a)
				}
			}
		}
	}
	// Optimistic start: every ref param of a non-entry block with incoming args is non-null.
	var cand []*ir.Value
	for _, b := range f.Blocks {
		if b == f.Entry() {
			continue
		}
		for _, p := range b.Params {
			if len(in[p]) > 0 {
				nn[p] = true
				cand = append(cand, p)
			}
		}
	}
	feeds := map[*ir.Value][]*ir.Value{}
	var work []*ir.Value
	for _, p := range cand {
		bad := false
		for _, a := range in[p] {
			feeds[a] = append(feeds[a], p)
			bad = bad || !nn[a]
		}
		if bad {
			work = append(work, p)
		}
	}
	// Refute: a param with a possibly-null arg is possibly null, and so are the params it feeds.
	for len(work) > 0 {
		p := work[len(work)-1]
		work = work[:len(work)-1]
		if !nn[p] {
			continue
		}
		delete(nn, p)
		work = append(work, feeds[p]...)
	}
	return nn
}

// CanonField returns the heap type that owns field index field of h: for a class, the topmost
// ancestor (Super chain) that still has that field; otherwise h.
func CanonField(h *ir.HeapType, field int) *ir.HeapType {
	if h == nil || h.Kind != ir.HClass {
		return h
	}
	for h.Super != nil && field < len(h.Super.Fields) {
		h = h.Super
	}
	return h
}
```

- [ ] **Step 8: Create the trip counts**

File: `internal/wasbas/analysis/trip.go`
```go
package analysis

import (
	"math"

	"aurago/internal/wasbas/ir"
)

// TripLimit bounds the trip counts Trip reports.
const TripLimit = 4096

// Counted describes a counted loop.
type Counted struct {
	IV     *ir.Value // the header param that counts
	Start  int64
	Step   int64
	N      int64 // how many times the header test enters the body, 0..TripLimit
	Single bool  // the header test is the only exit of the loop
}

// tripDepth bounds the depth of the expressions Trip folds and compiles.
const tripDepth = 8

// Trip reports the constant trip count of l, or false.
//
// The header must end with an if that has exactly one successor inside l, and it must not be
// the entry block. The IV is the first integer header param with three properties: every edge
// from outside l enters it with one constant; every latch edge passes it as IV + k, k + IV or
// IV - k for one constant k != 0; and the header test depends on it. The test may be any
// integer expression of the IV and constants built from copies, + - * & | ^, negation, the
// compares, select, extend and wrap (P5a Part B change request B-1). It is simulated from the
// start value until it leaves the loop.
func Trip(f *ir.Func, l *Loop) (Counted, bool) {
	if f == nil || l == nil || l.Header == nil {
		return Counted{}, false
	}
	h, t := l.Header, l.Header.Term
	if h == f.Entry() || t.Kind != ir.TermIf || t.Cond == nil || len(t.Succs) != 2 {
		return Counted{}, false
	}
	in0 := l.Contains(t.Succs[0].To)
	if in0 == l.Contains(t.Succs[1].To) {
		return Counted{}, false
	}
	var preds map[*ir.Block][]*ir.Block
	if l.forest != nil {
		preds = l.forest.preds
	}
	if preds == nil {
		preds = termPreds(f.RPO())
	}
	ev := &tripEval{entry: f.Entry(), preds: preds, memo: map[*ir.Value]tripVal{}}
	for _, p := range h.Params {
		if !p.Type.IsInt() {
			continue
		}
		c, ok := ev.induction(l, p)
		if !ok {
			continue
		}
		ev.iv, ev.sawIV = p, false
		test, ok := ev.compile(t.Cond, 0)
		if !ok || !ev.sawIV {
			continue
		}
		if c.N, ok = tripRun(test, c.Start, c.Step, p.Type.Kind == ir.KI32, in0); ok {
			c.Single = len(l.Exits) == 1
			return c, true
		}
	}
	return Counted{}, false
}

// tripVal is a memoized constant.
type tripVal struct {
	n  int64
	ok bool
}

// tripFn is a compiled expression: its value for the IV value x.
type tripFn func(x int64) int64

// tripEval evaluates the header test of one loop.
type tripEval struct {
	entry *ir.Block
	preds map[*ir.Block][]*ir.Block
	memo  map[*ir.Value]tripVal // konst results; a value under evaluation counts as not constant
	iv    *ir.Value
	sawIV bool
}

// induction reports the start and the step of p when every edge from outside l enters p with
// one constant and every latch edge passes p + k, k + p or p - k for one constant k != 0.
func (ev *tripEval) induction(l *Loop, p *ir.Value) (Counted, bool) {
	c := Counted{IV: p}
	start, step := false, false
	var last *ir.Block
	for _, pr := range ev.preds[l.Header] {
		if pr == last {
			continue
		}
		last = pr
		inside := l.Contains(pr)
		for _, e := range pr.Term.Succs {
			if e.To != l.Header || int(p.AuxInt) >= len(e.Args) {
				continue
			}
			a := e.Args[p.AuxInt]
			if inside {
				k, ok := ev.stepOf(a, p)
				if !ok || (step && k != c.Step) {
					return Counted{}, false
				}
				c.Step, step = k, true
				continue
			}
			n, ok := ev.konst(a, 0)
			if !ok || (start && n != c.Start) {
				return Counted{}, false
			}
			c.Start, start = n, true
		}
	}
	return c, start && step
}

// stepOf returns k when a is p + k, k + p or p - k, seen through copies, for a constant k != 0.
func (ev *tripEval) stepOf(a, p *ir.Value) (int64, bool) {
	a = tripStrip(a)
	if (a.Op != ir.OpAdd && a.Op != ir.OpSub) || len(a.Args) != 2 {
		return 0, false
	}
	x, k := tripStrip(a.Args[0]), a.Args[1]
	if a.Op == ir.OpAdd && x != p {
		x, k = tripStrip(a.Args[1]), a.Args[0]
	}
	if x != p {
		return 0, false
	}
	n, ok := ev.konst(k, 0)
	if !ok || n == 0 || (a.Op == ir.OpSub && n == math.MinInt64) {
		return 0, false
	}
	if a.Op == ir.OpSub {
		n = -n
	}
	return n, true
}

// tripStrip sees through copies.
func tripStrip(v *ir.Value) *ir.Value {
	for i := 0; i < tripDepth && v.Op == ir.OpCopy && len(v.Args) == 1; i++ {
		v = v.Args[0]
	}
	return v
}

// compile turns v into a function of the IV. Parts that do not depend on the IV are folded once.
func (ev *tripEval) compile(v *ir.Value, depth int) (tripFn, bool) {
	if v == ev.iv {
		ev.sawIV = true
		return func(x int64) int64 { return x }, true
	}
	if n, ok := ev.konst(v, 0); ok {
		return func(int64) int64 { return n }, true
	}
	if depth >= tripDepth || !v.Type.IsInt() || (v.Op != ir.OpCopy && v.Op != ir.OpSelect && !tripKnown(v.Op)) {
		return nil, false
	}
	args := make([]tripFn, len(v.Args))
	for i, a := range v.Args {
		fn, ok := ev.compile(a, depth+1)
		if !ok {
			return nil, false
		}
		args[i] = fn
	}
	op, rt := v.Op, v.Type
	switch {
	case op == ir.OpCopy && len(args) == 1:
		return args[0], true
	case op == ir.OpSelect && len(args) == 3:
		c, a, b := args[0], args[1], args[2]
		return func(x int64) int64 {
			if c(x) != 0 {
				return a(x)
			}
			return b(x)
		}, true
	case op != ir.OpCopy && op != ir.OpSelect && len(args) == 1:
		a, at := args[0], v.Args[0].Type
		return func(x int64) int64 { return tripApply(op, rt, at, a(x), 0) }, true
	case op != ir.OpCopy && op != ir.OpSelect && len(args) == 2:
		a, b, at := args[0], args[1], v.Args[0].Type
		return func(x int64) int64 { return tripApply(op, rt, at, a(x), b(x)) }, true
	}
	return nil, false
}

// konst returns the value of v when v does not depend on any loop: integer constants, seen
// through copies, the ops of compile and trivially constant params. Results are memoized.
func (ev *tripEval) konst(v *ir.Value, depth int) (int64, bool) {
	if r, ok := ev.memo[v]; ok {
		return r.n, r.ok
	}
	ev.memo[v] = tripVal{}
	n, ok := ev.konstOf(v, depth)
	ev.memo[v] = tripVal{n: n, ok: ok}
	return n, ok
}

// konstOf computes konst without the memo.
func (ev *tripEval) konstOf(v *ir.Value, depth int) (int64, bool) {
	if depth >= tripDepth || !v.Type.IsInt() {
		return 0, false
	}
	switch v.Op {
	case ir.OpConstI32:
		return int64(int32(v.AuxInt)), true
	case ir.OpConstI64:
		return v.AuxInt, true
	case ir.OpParam:
		return ev.konstParam(v, depth)
	case ir.OpCopy:
		return ev.konst(v.Args[0], depth+1)
	case ir.OpSelect:
		c, ok := ev.konst(v.Args[0], depth+1)
		if !ok {
			return 0, false
		}
		if c != 0 {
			return ev.konst(v.Args[1], depth+1)
		}
		return ev.konst(v.Args[2], depth+1)
	}
	if !tripKnown(v.Op) || len(v.Args) == 0 || len(v.Args) > 2 {
		return 0, false
	}
	var xs [2]int64
	for i, a := range v.Args {
		n, ok := ev.konst(a, depth+1)
		if !ok {
			return 0, false
		}
		xs[i] = n
	}
	return tripApply(v.Op, v.Type, v.Args[0].Type, xs[0], xs[1]), true
}

// konstParam folds a param whose incoming args are all one constant or the param itself.
// Params of the entry block come from the caller and are never constant.
func (ev *tripEval) konstParam(p *ir.Value, depth int) (int64, bool) {
	b := p.Block
	if b == nil || b == ev.entry {
		return 0, false
	}
	var n int64
	have := false
	var last *ir.Block
	for _, pr := range ev.preds[b] {
		if pr == last {
			continue
		}
		last = pr
		for _, e := range pr.Term.Succs {
			if e.To != b || int(p.AuxInt) >= len(e.Args) || e.Args[p.AuxInt] == p {
				continue
			}
			c, ok := ev.konst(e.Args[p.AuxInt], depth+1)
			if !ok || (have && c != n) {
				return 0, false
			}
			n, have = c, true
		}
	}
	return n, have
}

// tripRun simulates the header test from start and returns how often it enters the body.
// enter is the test outcome (true = non-zero) that enters it. More than TripLimit entries, or
// a step that takes the IV out of its type's range, gives false.
func tripRun(test tripFn, start, step int64, is32, enter bool) (int64, bool) {
	lo, hi := int64(math.MinInt64), int64(math.MaxInt64)
	if is32 {
		lo, hi = math.MinInt32, math.MaxInt32
	}
	x := start
	for n := int64(0); ; n++ {
		if (test(x) != 0) != enter {
			return n, true
		}
		if n == TripLimit || (step > 0 && x > hi-step) || (step < 0 && x < lo-step) {
			return 0, false
		}
		x += step
	}
}

// tripKnown lists the integer ops Trip evaluates besides copy and select.
func tripKnown(op ir.Op) bool {
	switch op {
	case ir.OpAdd, ir.OpSub, ir.OpMul, ir.OpNeg, ir.OpAnd, ir.OpOr, ir.OpXor,
		ir.OpEq, ir.OpNe, ir.OpLt, ir.OpLe, ir.OpGt, ir.OpGe, ir.OpLtU, ir.OpLeU, ir.OpGtU, ir.OpGeU,
		ir.OpExtendS, ir.OpExtendU, ir.OpWrap:
		return true
	}
	return false
}

// tripApply computes a tripKnown op. Values are kept sign-extended to 64 bits; rt is the result
// type and at the type of the first operand.
func tripApply(op ir.Op, rt, at ir.Type, a, b int64) int64 {
	switch op {
	case ir.OpAdd:
		return tripWrap(rt, a+b)
	case ir.OpSub:
		return tripWrap(rt, a-b)
	case ir.OpMul:
		return tripWrap(rt, a*b)
	case ir.OpNeg:
		return tripWrap(rt, -a)
	case ir.OpAnd:
		return a & b
	case ir.OpOr:
		return a | b
	case ir.OpXor:
		return a ^ b
	case ir.OpExtendS, ir.OpWrap:
		return int64(int32(a))
	case ir.OpExtendU:
		return int64(uint32(a))
	}
	ua, ub := uint64(a), uint64(b)
	if at.Kind == ir.KI32 {
		ua, ub = uint64(uint32(a)), uint64(uint32(b))
	}
	var r bool
	switch op {
	case ir.OpEq:
		r = a == b
	case ir.OpNe:
		r = a != b
	case ir.OpLt:
		r = a < b
	case ir.OpLe:
		r = a <= b
	case ir.OpGt:
		r = a > b
	case ir.OpGe:
		r = a >= b
	case ir.OpLtU:
		r = ua < ub
	case ir.OpLeU:
		r = ua <= ub
	case ir.OpGtU:
		r = ua > ub
	case ir.OpGeU:
		r = ua >= ub
	}
	if r {
		return 1
	}
	return 0
}

// tripWrap wraps n to the integer type t.
func tripWrap(t ir.Type, n int64) int64 {
	if t.Kind == ir.KI32 {
		return int64(int32(n))
	}
	return n
}
```

- [ ] **Step 9: Run the tests and see them pass**

```bash
go test ./internal/wasbas/analysis -count=1
```
Expected: `ok  aurago/internal/wasbas/analysis`.

- [ ] **Step 10: Check format, vet and imports**

```bash
gofmt -l internal/wasbas/analysis
go vet ./internal/wasbas/analysis
go list -f '{{join .Imports " "}}' ./internal/wasbas/analysis
```
Expected:
- gofmt prints nothing.
- vet prints nothing.
- `go list` prints exactly `aurago/internal/wasbas/ir math slices`. The package imports only `ir` and the standard library.

If gofmt lists a file, run `gofmt -w` on that file and rerun Step 9.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): analysis package with use lists, loop forest, call graph, effects and trip counts" -- internal/wasbas/analysis/uses.go internal/wasbas/analysis/loops.go internal/wasbas/analysis/callgraph.go internal/wasbas/analysis/effects.go internal/wasbas/analysis/trip.go internal/wasbas/analysis/analysis_test.go
```
Expected:
- `detect-changes` lists only new symbols. A PARTIAL result is expected (Part 0 §12) and is noted in the report.
- `commit-paths.sh` prints one commit with the six files.


### Task B2: opt registry, pipeline and pass stubs

**Files:**
- Create: `internal/wasbas/opt/registry.go`
- Create (stubs): `internal/wasbas/opt/promote.go`, `internal/wasbas/opt/sccp.go`, `internal/wasbas/opt/gvn.go`, `internal/wasbas/opt/licm.go`, `internal/wasbas/opt/range.go`, `internal/wasbas/opt/strbuild.go`, `internal/wasbas/opt/inline.go`, `internal/wasbas/opt/unroll.go`
- Modify: `internal/wasbas/opt/opt.go` (full rewrite)
- Test: `internal/wasbas/opt/registry_test.go`

**Batch and dependencies:** batch 2, together with A2. B2 needs B1, because `opt.go` imports `analysis`.

**Minimal tests** (Part 0 §11 B2):
- `TestParsePasses`: 8 rows.
- `TestProfileSets`.
- `TestPipelineRounds`: the round-count guard of Part 0 §14. It lowers the program of `TestRunOnLoweredPrograms` plus one loop program.

`TestRunOnLoweredPrograms` stays unchanged and green.

**No visible change.** `DefaultOptions()` now turns all twelve passes on. The eight new ones are stubs that return false, so no IR text, golden or program output changes.

- [ ] **Step 1: Impact checks for the edited opt symbols**

Run each call on its own.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "RunContext" --direction upstream --repo .
```
Expected: callers `Run` (in `opt.go`), `runStages` (in `internal/wasbas/compiler/compiler.go`) and the opt and compiler tests; the risk is LOW, MEDIUM or UNKNOWN. On HIGH or CRITICAL, stop and report. On UNKNOWN, confirm with the `git grep` of this step and go on.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "runPass" --direction upstream --repo .
```
Expected: the only caller is `RunContext`. On HIGH or CRITICAL, stop and report. On UNKNOWN, confirm with `git grep -n "runPass" -- internal/wasbas`: only `internal/wasbas/opt/opt.go` should appear.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "DefaultOptions" --direction upstream --repo .
```
Expected: the name is ambiguous, because `sema.DefaultOptions` exists too. Only the result for `internal/wasbas/opt` counts. On HIGH or CRITICAL for opt's function, stop and report. On UNKNOWN, confirm with the `git grep` of this step.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Options" --direction upstream --repo .
```
Expected: `Options` is one of the ambiguous names in Part 0 §12, so a HIGH or ambiguous result is expected. Stop and report it as P4c §22 did; the coordinator decides. On UNKNOWN, confirm with the following command and go on:

```bash
git grep -nE "opt\.(Run|RunContext|DefaultOptions|Options)[({]" -- internal cmd
```
Expected, with line numbers at 2aae3648b:
- `internal/wasbas/compiler/compiler.go:227`
- `internal/wasbas/compiler/cancel_test.go:36`
- `internal/wasbas/codegen/debugmap_test.go:150` and `:276`
- `internal/wasbas/interp/bench_test.go:27`
- `internal/wasbas/interp/narrow_test.go:53`
- `internal/wasbas/lower/golden_test.go:67`
- `internal/wasbas/resume/chaos_test.go:39`
- `internal/wasbas/resume/onerror_test.go:78`

Each of them calls `opt.Run`, `opt.RunContext` or `opt.DefaultOptions()`. No unkeyed `opt.Options{…}` literal exists, so the new fields break no caller.

- [ ] **Step 2: Write the failing registry tests**

File: `internal/wasbas/opt/registry_test.go`
```go
package opt

import (
	"context"
	"slices"
	"testing"

	"aurago/internal/wasbas/ir"
)

// registryLoopSrc has a counted loop inside a function, where the loop passes work.
const registryLoopSrc = "Function Sum(n As Integer) As Integer\n  Dim i As Integer, s As Integer\n  For i = 1 To n\n    s += i\n  Next\n  Sum = s\nEnd Function\nPrint Sum(10)\n"

// TestParsePasses pins the --passes grammar of Part 0 §5.0.
func TestParsePasses(t *testing.T) {
	base := BaseOptions()
	base.InlineBudget, base.InlineSingle = 60, 200
	none := Options{InlineBudget: 60, InlineSingle: 200}
	all := none
	setAllPasses(&all, true)
	only := func(name string) Options {
		o := none
		p, _ := passByName(name)
		*p.Field(&o) = true
		return o
	}
	noDCE := base
	noDCE.DCE = false
	for _, c := range []struct {
		spec string
		want Options
	}{
		{"", base},
		{"none,default", base},
		{" none , ", none},
		{"none,all", all},
		{"none,promote", only("promote")},
		{"-dce", noDCE},
		{"-gvn,gvn,none,sccp", only("sccp")},
	} {
		got, err := ParsePasses(c.spec, base)
		if err != nil || got != c.want {
			t.Errorf("ParsePasses(%q) = %+v, %v; want %+v", c.spec, got, err, c.want)
		}
	}
	const want = `unknown pass "bogus" (valid: constfold, copyprop, dce, simplifycfg, promote, sccp, gvn, licm, range, strbuild, inline, unroll, default, none, all)`
	if _, err := ParsePasses("gvn,bogus", base); err == nil || err.Error() != want {
		t.Errorf("unknown pass: got %v", err)
	}
}

// TestProfileSets pins the table order, the Field accessors and the pass sets of P5-6.
func TestProfileSets(t *testing.T) {
	names := []string{"constfold", "copyprop", "dce", "simplifycfg", "promote", "sccp", "gvn", "licm", "range", "strbuild", "inline", "unroll"}
	if got := passNames(); !slices.Equal(got, names) {
		t.Fatalf("pass names %v", got)
	}
	all := Options{ConstFold: true, CopyProp: true, DCE: true, SimplifyCFG: true, Promote: true, SCCP: true, GVN: true, LICM: true, Range: true, StrBuild: true, Inline: true, Unroll: true}
	var viaFields Options
	setAllPasses(&viaFields, true)
	if viaFields != all {
		t.Fatalf("the Field accessors set %+v", viaFields)
	}
	release, ide := all, all
	release.InlineBudget, release.InlineSingle = 60, 200
	ide.InlineBudget = 30
	if ForProfile(ir.ProfileDebug) != (Options{}) {
		t.Error("Debug runs no pass")
	}
	if ForProfile(ir.ProfileRelease) != release {
		t.Error("Release runs every pass with the inline budgets 60 and 200")
	}
	if ForProfile(ir.ProfileIDERun) != ide || ForProfile(ir.ProfileNone) != ide || DefaultOptions() != ide {
		t.Error("IDE-Run, ProfileNone and DefaultOptions run every pass with the inline budget 30")
	}
	if BaseOptions() != (Options{ConstFold: true, CopyProp: true, DCE: true, SimplifyCFG: true}) {
		t.Error("BaseOptions runs the four P1 passes")
	}
}

// TestPipelineRounds guards against ping-pong between passes (Part 0 §14): with every pass on,
// each fixpoint loop reaches its fixed point before maxRounds.
func TestPipelineRounds(t *testing.T) {
	for _, src := range []string{foldSrc, registryLoopSrc} {
		m := lowerSrc(t, src)
		rounds, err := pipeline(context.Background(), m, DefaultOptions())
		if err != nil {
			t.Fatal(err)
		}
		if rounds < 1 || rounds >= maxRounds {
			t.Fatalf("%d rounds, want 1..%d", rounds, maxRounds-1)
		}
	}
}
```

- [ ] **Step 3: Run the tests and see them fail**

```bash
go test ./internal/wasbas/opt -run '(?i)(TestParsePasses|TestProfileSets|TestPipelineRounds)' -count=1
```
Expected: FAIL to build. The errors include `unknown field InlineBudget in struct literal of type Options`, `undefined: BaseOptions`, `undefined: setAllPasses`, `undefined: passByName`, `undefined: ParsePasses` and `undefined: passNames`.

- [ ] **Step 4: Create the registry**

File: `internal/wasbas/opt/registry.go`
```go
package opt

import (
	"fmt"
	"strings"

	"aurago/internal/wasbas/ir"
)

// Options select the passes (one bool per row of Passes) and the inline budgets.
type Options struct {
	ConstFold, CopyProp, DCE, SimplifyCFG                     bool
	Promote, SCCP, GVN, LICM, Range, StrBuild, Inline, Unroll bool

	InlineBudget int // largest callee (IR values) inline takes at any call site; 0 means 30
	InlineSingle int // largest callee with exactly one call site in the module; 0 turns the rule off
}

// Pass is one row of the pass table.
type Pass struct {
	Name  string
	Desc  string
	Field func(o *Options) *bool
}

// Passes is the pass table, in this order: constfold, copyprop, dce, simplifycfg, promote, sccp,
// gvn, licm, range, strbuild, inline, unroll. It is the only source of pass names.
var Passes = []Pass{
	{Name: "constfold", Desc: "fold constant operations, passing checks and constant branches", Field: func(o *Options) *bool { return &o.ConstFold }},
	{Name: "copyprop", Desc: "replace copies and trivial block parameters", Field: func(o *Options) *bool { return &o.CopyProp }},
	{Name: "dce", Desc: "remove values without uses or effects", Field: func(o *Options) *bool { return &o.DCE }},
	{Name: "simplifycfg", Desc: "remove unreachable blocks, thread empty blocks, merge chains", Field: func(o *Options) *bool { return &o.SimplifyCFG }},
	{Name: "promote", Desc: "keep module variables that only the main program uses in SSA values", Field: func(o *Options) *bool { return &o.Promote }},
	{Name: "sccp", Desc: "sparse conditional constant propagation", Field: func(o *Options) *bool { return &o.SCCP }},
	{Name: "gvn", Desc: "global value numbering; removes repeated loads and dominated duplicate checks", Field: func(o *Options) *bool { return &o.GVN }},
	{Name: "licm", Desc: "hoist loop-invariant pure values and safe loads into a loop preheader", Field: func(o *Options) *bool { return &o.LICM }},
	{Name: "range", Desc: "integer ranges; removes bounds, null, overflow, division and narrowing checks that cannot fail", Field: func(o *Options) *bool { return &o.Range }},
	{Name: "strbuild", Desc: "turn s = s + x in a loop into a string builder", Field: func(o *Options) *bool { return &o.StrBuild }},
	{Name: "inline", Desc: "inline small non-recursive functions (IDE-Run 30, Release 60 values; Release single call 200)", Field: func(o *Options) *bool { return &o.Inline }},
	{Name: "unroll", Desc: "fully unroll innermost loops with at most 8 iterations", Field: func(o *Options) *bool { return &o.Unroll }},
}

// DefaultOptions returns ForProfile(ir.ProfileIDERun).
func DefaultOptions() Options { return ForProfile(ir.ProfileIDERun) }

// BaseOptions turns on the four P1 passes: constfold, copyprop, dce and simplifycfg.
func BaseOptions() Options {
	return Options{ConstFold: true, CopyProp: true, DCE: true, SimplifyCFG: true}
}

// ForProfile returns the pass set of profile p (P5-6): no pass for Debug; every pass with the
// inline budgets 60 and 200 for Release; every pass with the inline budget 30 for IDE-Run,
// ProfileNone and any other value.
func ForProfile(p ir.Profile) Options {
	if p == ir.ProfileDebug {
		return Options{}
	}
	var o Options
	setAllPasses(&o, true)
	if p == ir.ProfileRelease {
		o.InlineBudget, o.InlineSingle = 60, 200
	} else {
		o.InlineBudget = 30
	}
	return o
}

// ParsePasses applies a --passes list to base (Part 0 §5.0). Items are trimmed and empty items
// ignored. "default" restores base, "none" and "all" switch every pass, "name" turns one pass
// on and "-name" turns it off. The inline budgets always stay those of base.
func ParsePasses(spec string, base Options) (Options, error) {
	o := base
	for _, item := range strings.Split(spec, ",") {
		item = strings.TrimSpace(item)
		switch item {
		case "":
		case "default":
			o = base
		case "none":
			setAllPasses(&o, false)
		case "all":
			setAllPasses(&o, true)
		default:
			name, off := strings.CutPrefix(item, "-")
			p, ok := passByName(name)
			if !ok {
				return Options{}, fmt.Errorf("unknown pass %q (valid: %s, default, none, all)", item, strings.Join(passNames(), ", "))
			}
			*p.Field(&o) = !off
		}
	}
	return o, nil
}

// setAllPasses switches every pass of o; the inline budgets stay.
func setAllPasses(o *Options, on bool) {
	for _, p := range Passes {
		*p.Field(o) = on
	}
}

// passByName returns the row of Passes with this name.
func passByName(name string) (Pass, bool) {
	for _, p := range Passes {
		if p.Name == name {
			return p, true
		}
	}
	return Pass{}, false
}

// passNames lists the pass names in table order.
func passNames() []string {
	names := make([]string, len(Passes))
	for i, p := range Passes {
		names[i] = p.Name
	}
	return names
}
```

- [ ] **Step 5: Rewrite the pipeline**

The helpers `incoming`, `removeParam`, `mapOperands` and `filterValues` are kept verbatim from the current file.

File: `internal/wasbas/opt/opt.go`
```go
// Package opt turns WasBas IR L0 into L1. registry.go holds the pass table, the pass sets of
// the profiles and the --passes grammar; this file runs the pipeline of P5 Part 0 P5-7. Every
// pass keeps the exact semantics of Part 0 §4.8, including statement marks and checks that
// can raise.
package opt

import (
	"context"
	"errors"
	"fmt"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// passCtx is what a pass sees besides the function.
type passCtx struct {
	ctx context.Context
	m   *ir.Module
	o   Options
	eff *analysis.Effects // nil until effects() is called; reset before every pass run
}

// effects returns analysis.Analyze(pc.m), computed once per pass run.
func (pc *passCtx) effects() *analysis.Effects {
	if pc.eff == nil {
		pc.eff = analysis.Analyze(pc.m)
	}
	return pc.eff
}

type pass struct {
	name   string
	on     bool
	run    func(pc *passCtx, f *ir.Func) bool // per function with blocks, in m.Funcs order
	module func(pc *passCtx) bool             // whole-module pass (inline); run is nil then
}

// maxRounds bounds a fixpoint loop; programs usually reach the fixed point in two rounds.
const maxRounds = 8

// Run turns L0 into L1 in place (m.Level = L1) and verifies after each pass.
// A verifier failure or a pass panic is returned as "<pass>: <detail>".
func Run(m *ir.Module, o Options) error {
	return RunContext(context.Background(), m, o)
}

// RunContext is Run with cooperative cancellation: it looks at ctx before every
// round of a fixpoint loop, every pass and every function, and returns ctx.Err()
// (context.Canceled or context.DeadlineExceeded) once ctx has ended. The module is
// then partly optimized and must be discarded.
func RunContext(ctx context.Context, m *ir.Module, o Options) error {
	if m == nil {
		return errors.New("opt: nil module")
	}
	if m.Level == ir.L2 {
		return errors.New("opt: L2 modules cannot be optimized")
	}
	m.Level = ir.L1
	_, err := pipeline(ctx, m, o)
	return err
}

// pipeline runs the passes in the order of P5-7. Round 0 runs promote and inline once. The
// fixpoint loop follows, then strbuild and unroll once (late). The fixpoint loop runs again
// when a late pass changed the module. pipeline returns the largest number of rounds a
// fixpoint loop ran.
func pipeline(ctx context.Context, m *ir.Module, o Options) (int, error) {
	pc := &passCtx{ctx: ctx, m: m, o: o}
	early := []pass{
		{name: "promote", on: o.Promote, run: promote},
		{name: "inline", on: o.Inline, module: inline},
	}
	fix := []pass{
		{name: "sccp", on: o.SCCP, run: sccp},
		{name: "constfold", on: o.ConstFold, run: func(_ *passCtx, f *ir.Func) bool { return constFold(f) }},
		{name: "copyprop", on: o.CopyProp, run: func(_ *passCtx, f *ir.Func) bool { return copyProp(f) }},
		{name: "gvn", on: o.GVN, run: gvn},
		{name: "licm", on: o.LICM, run: licm},
		{name: "range", on: o.Range, run: rangeChecks},
		{name: "dce", on: o.DCE, run: func(_ *passCtx, f *ir.Func) bool { return dce(f) }},
		{name: "simplifycfg", on: o.SimplifyCFG, run: func(_ *passCtx, f *ir.Func) bool { return simplifyCFG(f) }},
	}
	late := []pass{
		{name: "strbuild", on: o.StrBuild, run: strBuild},
		{name: "unroll", on: o.Unroll, run: unroll},
	}
	if _, err := runOnce(pc, early); err != nil {
		return 0, err
	}
	rounds, err := fixpoint(pc, fix, true)
	if err != nil {
		return rounds, err
	}
	changed, err := runOnce(pc, late)
	if err != nil || !changed {
		return rounds, err
	}
	again, err := fixpoint(pc, fix, false)
	return max(rounds, again), err
}

// fixpoint runs the passes of fix in rounds until a round changes nothing, at most maxRounds
// rounds, and returns the number of rounds it ran. first marks the first fixpoint loop of the
// pipeline: its round 0 verifies after every enabled pass, as P1 did.
func fixpoint(pc *passCtx, fix []pass, first bool) (int, error) {
	for round := 0; round < maxRounds; round++ {
		if err := pc.ctx.Err(); err != nil {
			return round, err
		}
		changed := false
		for _, p := range fix {
			c, err := runStep(pc, p, first && round == 0)
			if err != nil {
				return round + 1, err
			}
			changed = changed || c
		}
		if !changed {
			return round + 1, nil
		}
	}
	return maxRounds, nil
}

// runOnce runs each pass of ps once and reports whether any of them changed the module.
func runOnce(pc *passCtx, ps []pass) (bool, error) {
	changed := false
	for _, p := range ps {
		c, err := runStep(pc, p, false)
		if err != nil {
			return changed, err
		}
		changed = changed || c
	}
	return changed, nil
}

// runStep runs p when it is on. It verifies the module when the pass changed it, and also when
// always is set.
func runStep(pc *passCtx, p pass, always bool) (bool, error) {
	if !p.on {
		return false, nil
	}
	if err := pc.ctx.Err(); err != nil {
		return false, err
	}
	c, err := runPass(pc, p)
	if err != nil {
		return c, err
	}
	if c || always {
		if verr := ir.Verify(pc.m); verr != nil {
			return c, fmt.Errorf("%s: %v", p.name, verr)
		}
	}
	return c, nil
}

// runPass runs p once over the module.
//
// A per-function pass sees the functions that have blocks, in m.Funcs order, and ctx is checked
// before each of them. A module pass is called once, and ctx is checked after it. Effects are
// recomputed for every run. A panic becomes "<pass>: internal error: <panic>".
func runPass(pc *passCtx, p pass) (changed bool, err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("%s: internal error: %v", p.name, r)
		}
	}()
	pc.eff = nil
	if p.module != nil {
		changed = p.module(pc)
		return changed, pc.ctx.Err()
	}
	for _, f := range pc.m.Funcs {
		if cerr := pc.ctx.Err(); cerr != nil {
			return changed, cerr
		}
		if len(f.Blocks) > 0 && p.run(pc, f) {
			changed = true
		}
	}
	return changed, nil
}

// incoming maps every block to pointers at the edges that target it.
func incoming(f *ir.Func) map[*ir.Block][]*ir.Edge {
	in := make(map[*ir.Block][]*ir.Edge, len(f.Blocks))
	for _, b := range f.Blocks {
		for i := range b.Term.Succs {
			e := &b.Term.Succs[i]
			in[e.To] = append(in[e.To], e)
		}
	}
	return in
}

// removeParam deletes param k of b and the matching argument of every incoming edge.
// The caller has already replaced every use of the param or proven it dead.
func removeParam(b *ir.Block, k int, in []*ir.Edge) {
	b.Params = append(b.Params[:k], b.Params[k+1:]...)
	for i := k; i < len(b.Params); i++ {
		b.Params[i].AuxInt = int64(i)
	}
	for _, e := range in {
		e.Args = append(e.Args[:k], e.Args[k+1:]...)
	}
}

// mapOperands rewrites every operand (value args, conditions, return and edge args) through fn.
func mapOperands(f *ir.Func, fn func(*ir.Value) *ir.Value) {
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			for i, a := range v.Args {
				v.Args[i] = fn(a)
			}
		}
		if b.Term.Cond != nil {
			b.Term.Cond = fn(b.Term.Cond)
		}
		for i, a := range b.Term.Args {
			b.Term.Args[i] = fn(a)
		}
		for _, e := range b.Term.Succs {
			for i, a := range e.Args {
				e.Args[i] = fn(a)
			}
		}
	}
}

// filterValues keeps the values of b for which keep is true and reports whether any was dropped.
func filterValues(b *ir.Block, keep func(*ir.Value) bool) bool {
	kept := b.Values[:0]
	for _, v := range b.Values {
		if keep(v) {
			kept = append(kept, v)
		}
	}
	dropped := len(kept) != len(b.Values)
	for i := len(kept); i < len(b.Values); i++ {
		b.Values[i] = nil
	}
	b.Values = kept
	return dropped
}
```

- [ ] **Step 6: Create the eight pass stubs**

Each later task replaces its stub file in full.

File: `internal/wasbas/opt/promote.go`
```go
package opt

import "aurago/internal/wasbas/ir"

// promote keeps the module globals that only $main references in SSA values (P5 Part 0 §5.1).
// B2 stub: C1 replaces this file; until then the pass changes nothing.
func promote(pc *passCtx, f *ir.Func) bool {
	return false
}
```

File: `internal/wasbas/opt/sccp.go`
```go
package opt

import "aurago/internal/wasbas/ir"

// sccp is sparse conditional constant propagation (P5 Part 0 §5.2).
// B2 stub: C2 replaces this file; until then the pass changes nothing.
func sccp(pc *passCtx, f *ir.Func) bool {
	return false
}
```

File: `internal/wasbas/opt/gvn.go`
```go
package opt

import "aurago/internal/wasbas/ir"

// gvn is global value numbering over loads and checks (P5 Part 0 §5.3).
// B2 stub: C3 replaces this file; until then the pass changes nothing.
func gvn(pc *passCtx, f *ir.Func) bool {
	return false
}
```

File: `internal/wasbas/opt/licm.go`
```go
package opt

import "aurago/internal/wasbas/ir"

// licm hoists loop-invariant pure values and safe loads into a loop preheader (P5 Part 0 §5.4).
// B2 stub: C4 replaces this file; until then the pass changes nothing.
func licm(pc *passCtx, f *ir.Func) bool {
	return false
}
```

File: `internal/wasbas/opt/range.go`
```go
package opt

import "aurago/internal/wasbas/ir"

// rangeChecks is the range pass (P5 Part 0 §5.5); range is a Go keyword. It removes checks that
// integer ranges prove can never fail.
// B2 stub: C5 replaces this file; until then the pass changes nothing.
func rangeChecks(pc *passCtx, f *ir.Func) bool {
	return false
}
```

File: `internal/wasbas/opt/strbuild.go`
```go
package opt

import "aurago/internal/wasbas/ir"

// strBuild turns s = s + x in a loop into a string builder (P5 Part 0 §5.6).
// B2 stub: D3 replaces this file; until then the pass changes nothing.
func strBuild(pc *passCtx, f *ir.Func) bool {
	return false
}
```

File: `internal/wasbas/opt/inline.go`
```go
package opt

// inline inlines small non-recursive functions; it is a whole-module pass (P5 Part 0 §5.7).
// B2 stub: D4 replaces this file; until then the pass changes nothing.
func inline(pc *passCtx) bool {
	return false
}
```

File: `internal/wasbas/opt/unroll.go`
```go
package opt

import "aurago/internal/wasbas/ir"

// unroll fully unrolls innermost loops with at most 8 iterations (P5 Part 0 §5.8).
// B2 stub: D5 replaces this file; until then the pass changes nothing.
func unroll(pc *passCtx, f *ir.Func) bool {
	return false
}
```

- [ ] **Step 7: Run the tests and see them pass**

```bash
go test ./internal/wasbas/opt -count=1
go test ./internal/wasbas/lower -run '(?i)(TestIRGoldens)' -count=1
go test ./internal/wasbas/compiler -count=1
```
Expected:
- `ok  aurago/internal/wasbas/opt`. This covers the three new tests and the unchanged `TestRunOnLoweredPrograms`.
- `ok  aurago/internal/wasbas/lower`. `TestIRGoldens` passes without `-update`, so every `.l0.ir` and `.l1.ir` golden is unchanged.
- `ok  aurago/internal/wasbas/compiler`.

`TestBuildStopsAtDeadline` depends on wall-clock time. If it fails, rerun it alone before you treat it as a failure.

- [ ] **Step 8: Check format and vet; compile every caller**

```bash
gofmt -l internal/wasbas/opt
go vet ./internal/wasbas/opt ./internal/wasbas/lower ./internal/wasbas/codegen ./internal/wasbas/interp ./internal/wasbas/resume ./internal/wasbas/compiler
```
Expected: no output from either command. vet also compiles the test files that call `opt.Run`, `opt.RunContext` and `opt.DefaultOptions`. If gofmt lists a file, run `gofmt -w` on it and rerun Step 7.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): optimizer pass registry, profile pass sets and the P5 pipeline with pass stubs" -- internal/wasbas/opt/opt.go internal/wasbas/opt/registry.go internal/wasbas/opt/registry_test.go internal/wasbas/opt/promote.go internal/wasbas/opt/sccp.go internal/wasbas/opt/gvn.go internal/wasbas/opt/licm.go internal/wasbas/opt/range.go internal/wasbas/opt/strbuild.go internal/wasbas/opt/inline.go internal/wasbas/opt/unroll.go
```
Expected:
- `detect-changes` lists `RunContext`, `runPass`, `DefaultOptions` and `Options` as changed, plus the new symbols. A PARTIAL result is expected; note it in the report.
- `commit-paths.sh` prints one commit with the eleven files.

### Task B3: compiler options, --passes, the passes command and the per-pass differential

**Files:**
- Create: `cmd/wasbas-dev/passes.go`
- Modify: `internal/wasbas/compiler/compiler.go`, `internal/wasbas/resume/resume.go` (field `Thin` only), `cmd/wasbas-dev/main.go`, `cmd/wasbas-dev/build.go`, `cmd/wasbas-dev/check.go`, `cmd/wasbas-dev/suite.go`, `internal/wasbas/conformance/conformance.go`, `documentation/wasbas.md` (Developer CLI only)
- Test: create `internal/wasbas/compiler/options_test.go`; modify `cmd/wasbas-dev/main_test.go` and `internal/wasbas/conformance/run_test.go` (`runCaseWith`, `TestPassDifferential`)

**Batch and dependencies:** batch 3 ★. B3 needs B2.

**Minimal tests** (Part 0 §11 B3):
- **`compiler/options_test.go`:**
  - `IRWith` at L1 with `Passes: &opt.Options{}` prints as L0 except `level=`;
  - `BuildWith` IDE-Run with `FuelThin: &false` builds.
- **`main_test.go`, in one test:**
  - `passes` prints 14 lines;
  - `build --passes bogus` exits 2 with the exact text;
  - `ir --passes none` matches L0 except the level.
- **`TestPassDifferential`**, green with the stubs.

**No breakage expected.** `IR` and `Build` keep their signatures. `runCase` and `buildCase` keep their callers. `resume.Options` gains a field that every keyed literal ignores. No existing test pins a usage string.

- [ ] **Step 1: Impact checks for the edited symbols**

```bash
for s in runStages runBuild IR Build Options cmdBuild cmdRun cmdIR cmdBuildSuite buildCase runCase Prefixes; do
  node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .
done
```
Expected:
- One result per symbol.
- **Ambiguous names.** Part 0 §12 lists `IR`, `Build`, `Options`, `buildCase`, `runCase` and `runBuild` as ambiguous; `runBuild` also exists in `internal/cydcreator`. A HIGH or ambiguous result is expected for them.
- On HIGH or CRITICAL, stop and report as P4c §22 did; the coordinator decides.
- On UNKNOWN, confirm with these commands and go on:

```bash
git grep -nE "compiler\.(IR|Build)\(" -- internal cmd
git grep -nE "runStages\(|runBuild\(" -- internal/wasbas
git grep -n "resume.Options{" -- internal
git grep -nE "cmdBuild|cmdRun|cmdIR|cmdBuildSuite|buildCase\(" -- cmd/wasbas-dev
git grep -nE "runCase\(|Prefixes" -- internal/wasbas/conformance
```
Expected, with line numbers at 2aae3648b:
- **`compiler.IR` / `compiler.Build`** in:
  - `cmd/wasbas-dev` `build.go:45`, `:113`, `check.go:134`, `qbshot.go:49`, `suite.go:175`, `:193`;
  - `conformance/run_test.go:92`, `:141`;
  - `examples/examples_test.go:137`, `:154`, `:162`;
  - `manual/run.go:167`;
  - `reference/reference_test.go:214`;
  - `service/modules_test.go:37`, `:46`, `service/run.go:109`, `service/service.go:158`.

  The signatures stay, so all of them keep compiling. B3 rewrites the four calls in `build.go`, `check.go` and `suite.go`.
- **`runStages` / `runBuild`:** only in `compiler/compiler.go`. The `internal/cydcreator` method of the same name is outside this scope.
- **`resume.Options{`:** keyed literals only:
  - `compiler.go:245` and `compiler/cancel_test.go:40`;
  - `codegen/debugmap_test.go:43`, `:154`, `:279` and `codegen/structure_test.go:207`;
  - `interp/media_test.go:39` and `interp/narrow_test.go:60`;
  - the resume tests `chaos_test.go:43`, `onerror_test.go:81` and `resume_test.go:294`, `:341`, `:348`, `:361`, `:368`, `:404`.
- **CLI commands:** the `register` lines and the definitions in `build.go`, `check.go` and `suite.go`, and the single `buildCase(` call in `suite.go:117`.
- **`runCase` and `Prefixes`:** the `runCase` call in `run_test.go:76`, plus `Prefixes` in `conformance.go:18`, `:91` and `:156`.

- [ ] **Step 2: Write the failing compiler test**

File: `internal/wasbas/compiler/options_test.go`
```go
package compiler

import (
	"context"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/wasm"
)

// optionsSrc has a call and a counted loop, so a pass set or fuel-check thinning shows in it.
const optionsSrc = "Function Sum(n As Integer) As Integer\n  Dim i As Integer, s As Integer\n  For i = 1 To n\n    s += i\n  Next\n  Sum = s\nEnd Function\nPrint Sum(10)\n"

// TestOptionsPassesAndFuelThin checks P5 Part 0 §8: an empty pass set at L1 prints like L0
// except the level, and a build with fuel-check thinning off still builds.
func TestOptionsPassesAndFuelThin(t *testing.T) {
	ctx := context.Background()
	src := func() *project.Project { return project.Single("main.bas", optionsSrc) }
	l0 := IR(ctx, src(), ir.L0, ir.ProfileNone)
	none := IRWith(ctx, src(), ir.L1, ir.ProfileNone, Options{Passes: &opt.Options{}})
	if l0.Module == nil || none.Module == nil {
		t.Fatalf("no module: %v / %v", l0.Diagnostics, none.Diagnostics)
	}
	if got, want := ir.Print(none.Module), strings.Replace(ir.Print(l0.Module), "level=L0", "level=L1", 1); got != want {
		t.Fatalf("L1 without passes must print as L0 except the level:\n%s", got)
	}
	off := false
	b := BuildWith(ctx, src(), ir.ProfileIDERun, Options{FuelThin: &off})
	if diag.HasErrors(b.Diagnostics) || b.Wasm == nil {
		t.Fatalf("build with FuelThin off: %v", b.Diagnostics)
	}
	if err := wasm.Validate(b.Wasm); err != nil {
		t.Fatalf("validate: %v", err)
	}
}
```

- [ ] **Step 3: Write the failing CLI test**

Edit: `cmd/wasbas-dev/main_test.go`
Old:
```go
import (
	"bytes"
	"encoding/json"
	"image/png"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
)
```
New:
```go
import (
	"bytes"
	"encoding/json"
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"

	"aurago/internal/wasbas/opt"
)
```

Edit: `cmd/wasbas-dev/main_test.go`
Old:
```go
	if code, _, _ := runCLI(t, "diagnostics", "extra"); code != 2 {
		t.Fatalf("diagnostics with an argument: exit %d, want 2", code)
	}
}
```
New:
```go
	if code, _, _ := runCLI(t, "diagnostics", "extra"); code != 2 {
		t.Fatalf("diagnostics with an argument: exit %d, want 2", code)
	}
}

// TestPassesCommandAndFlag pins the passes table, the --passes error text, and that an empty
// pass list at L1 prints like L0 except the level (P5 Part 0 §8).
func TestPassesCommandAndFlag(t *testing.T) {
	row := func(a, b, c string) string { return fmt.Sprintf("%-12s %-12s %s\n", a, b, c) }
	want := row("PASS", "PROFILES", "DESCRIPTION")
	for _, p := range opt.Passes {
		want += row(p.Name, "ide,release", p.Desc)
	}
	want += row("fuelthin", "debug,ide", "no fuel check in short counted loops; the enclosing check pays their trips")
	code, stdout, stderr := runCLI(t, "passes")
	if code != 0 || stderr != "" || stdout != want || strings.Count(stdout, "\n") != 14 {
		t.Fatalf("passes: exit %d, stderr %q, stdout:\n%s", code, stderr, stdout)
	}
	if code, _, stderr := runCLI(t, "passes", "x"); code != 2 || stderr != "passes: takes no arguments\n" {
		t.Fatalf("passes x: exit %d, stderr %q", code, stderr)
	}
	path := program(t, "Print 1 + 2\n")
	out := filepath.Join(t.TempDir(), "out.wasm")
	code, _, stderr = runCLI(t, "build", "--profile", "ide", "-o", out, "--passes", "bogus", path)
	if want := "build: --passes: unknown pass \"bogus\" (valid: constfold, copyprop, dce, simplifycfg, promote, sccp, gvn, licm, range, strbuild, inline, unroll, fuelthin, default, none, all)\n"; code != 2 || stderr != want {
		t.Fatalf("build --passes bogus: exit %d, stderr %q", code, stderr)
	}
	_, l0, _ := runCLI(t, "ir", "--level", "0", path)
	code, none, stderr := runCLI(t, "ir", "--passes", "none", path)
	if code != 0 || none != strings.Replace(l0, "level=L0", "level=L1", 1) {
		t.Fatalf("ir --passes none: exit %d, stderr %q, stdout:\n%s", code, stderr, none)
	}
}
```

- [ ] **Step 4: Write the differential test**

Edit: `internal/wasbas/conformance/run_test.go`
Old:
```go
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
```
New:
```go
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/project"
```

Edit: `internal/wasbas/conformance/run_test.go`
Old:
```go
// runCase lowers the case to spec.level, runs it in the interpreter and
// compares the outcome with the expectations.
func runCase(t *testing.T, c *Case, spec runSpec, maxSteps int64) {
	t.Helper()
	ctx := context.Background()
	res := compiler.IR(ctx, project.Single(c.Name+".bas", c.Source), spec.level, spec.profile)
```
New:
```go
// TestPassDifferential (P5-8) compiles every finite case at L1 with the four P1 passes plus
// one new pass, once per new pass, and checks the expectations. Then it runs the case once at
// L2 IDE-Run with fuel-check thinning on and chaos seed 1. TestConformance keeps covering all
// passes together.
func TestPassDifferential(t *testing.T) {
	if testing.Short() {
		t.Skip("the per-pass differential does not run under -short")
	}
	cases, err := Load(DefaultDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Run("cases", func(t *testing.T) {
		for _, c := range cases {
			if c.Endless {
				continue
			}
			t.Run(c.Name, func(t *testing.T) {
				t.Parallel()
				for _, p := range opt.Passes[4:] {
					o := opt.BaseOptions()
					*p.Field(&o) = true
					runCaseWith(t, c, runSpec{label: "pass-" + p.Name, level: ir.L1, profile: ir.ProfileNone}, c.MaxSteps, compiler.Options{Passes: &o})
				}
				base, on := opt.BaseOptions(), true
				runCaseWith(t, c, runSpec{label: "pass-fuelthin", level: ir.L2, profile: ir.ProfileIDERun, chaos: true, seed: 1}, c.MaxSteps, compiler.Options{Passes: &base, FuelThin: &on})
			})
		}
	})
}

// runCase lowers the case to spec.level, runs it in the interpreter and
// compares the outcome with the expectations.
func runCase(t *testing.T, c *Case, spec runSpec, maxSteps int64) {
	t.Helper()
	runCaseWith(t, c, spec, maxSteps, compiler.Options{})
}

// runCaseWith is runCase with compiler options: a pass set and fuel-check thinning.
func runCaseWith(t *testing.T, c *Case, spec runSpec, maxSteps int64, co compiler.Options) {
	t.Helper()
	ctx := context.Background()
	res := compiler.IRWith(ctx, project.Single(c.Name+".bas", c.Source), spec.level, spec.profile, co)
```

- [ ] **Step 5: Run the new tests and see them fail**

```bash
go test ./internal/wasbas/compiler -run '(?i)(TestOptionsPassesAndFuelThin)' -count=1
go test ./internal/wasbas/conformance -run '(?i)(TestPassDifferential)' -count=1
go test ./cmd/wasbas-dev -run '(?i)(TestPassesCommandAndFlag)' -count=1
```
Expected:
- **compiler:** FAIL to build, with `undefined: IRWith`, `undefined: Options` and `undefined: BuildWith`.
- **conformance:** FAIL to build, with `undefined: compiler.Options` and `undefined: compiler.IRWith`.
- **CLI:** FAIL with `passes: exit 2, stderr "wasbas-dev: unknown command \"passes\"\nusage:…`.

- [ ] **Step 6: Add resume.Options.Thin**

Edit: `internal/wasbas/resume/resume.go`
Old:
```go
// Options selects the profile: Debug and IDE-Run insert fuel checks, Release does not.
type Options struct{ Profile ir.Profile }
```
New:
```go
// Options selects the profile: Debug and IDE-Run insert fuel checks, Release does not.
// Thin turns on the fuel-check thinning of P5 Part 0 §6.2 (wired by D2); the zero value keeps a
// check on every back edge.
type Options struct {
	Profile ir.Profile
	Thin    bool
}
```

- [ ] **Step 7: Add compiler.Options, IRWith, BuildWith and the pass set**

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
// IR: L0 = lower; L1 = lower+opt; L2 = lower(+opt unless profile == ProfileDebug)+resume(profile).
// profile is ignored below L2; ProfileNone at L2 means ProfileIDERun.
// Verifier errors → WB9002; panics → WB9001; deadline → WB5006.
func IR(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile) *IRResult {
	ctx, cancel := context.WithTimeout(ctx, deadline)
	defer cancel()
	st, ds := guarded(ctx, func() *stages { return runStages(ctx, p, level, profile) })
```
New:
```go
// Options override the profile defaults of IR and Build. The zero value keeps them.
type Options struct {
	Passes   *opt.Options // optimizer pass set; ignored for the Debug profile at L2, which never optimizes
	FuelThin *bool        // fuel-check thinning for Debug and IDE-Run; nil = on
}

// IR: L0 = lower; L1 = lower+opt; L2 = lower(+opt unless profile == ProfileDebug)+resume(profile).
// profile is ignored below L2; ProfileNone at L2 means ProfileIDERun.
// Verifier errors → WB9002; panics → WB9001; deadline → WB5006.
func IR(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile) *IRResult {
	return IRWith(ctx, p, level, profile, Options{})
}

// IRWith is IR with options. Without o.Passes, the pass set is chosen by P5-6. At L1 it is the
// Release set for Release and the IDE-Run set for every other profile. At L2 it is the set of
// the profile.
func IRWith(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile, o Options) *IRResult {
	ctx, cancel := context.WithTimeout(ctx, deadline)
	defer cancel()
	st, ds := guarded(ctx, func() *stages { return runStages(ctx, p, level, profile, o) })
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
func Build(ctx context.Context, p *project.Project, profile ir.Profile) *BuildResult {
	if profile == ir.ProfileNone {
		profile = ir.ProfileIDERun
	}
	ctx, cancel := context.WithTimeout(ctx, deadline)
	defer cancel()
	b, ds := guarded(ctx, func() *BuildResult { return runBuild(ctx, p, profile) })
```
New:
```go
func Build(ctx context.Context, p *project.Project, profile ir.Profile) *BuildResult {
	return BuildWith(ctx, p, profile, Options{})
}

// BuildWith is Build with options (pass set and fuel-check thinning).
func BuildWith(ctx context.Context, p *project.Project, profile ir.Profile, o Options) *BuildResult {
	if profile == ir.ProfileNone {
		profile = ir.ProfileIDERun
	}
	ctx, cancel := context.WithTimeout(ctx, deadline)
	defer cancel()
	b, ds := guarded(ctx, func() *BuildResult { return runBuild(ctx, p, profile, o) })
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
func runStages(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile) *stages {
```
New:
```go
func runStages(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile, o Options) *stages {
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
		if err := opt.RunContext(ctx, m, opt.DefaultOptions()); err != nil {
```
New:
```go
		if err := opt.RunContext(ctx, m, passSet(level, profile, o)); err != nil {
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
	if err := resume.LowerContext(ctx, m, resume.Options{Profile: profile}); err != nil {
```
New:
```go
	if err := resume.LowerContext(ctx, m, resume.Options{Profile: profile, Thin: o.FuelThin == nil || *o.FuelThin}); err != nil {
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
// runBuild runs the L2 pipeline, then emits, validates and size-checks the module.
func runBuild(ctx context.Context, p *project.Project, profile ir.Profile) *BuildResult {
	st := runStages(ctx, p, ir.L2, profile)
```
New:
```go
// passSet is the optimizer pass set of runStages (P5-6). It is o.Passes when that is set. At L1
// it is the Release set for Release and the IDE-Run set otherwise. At L2 it is the set of the
// profile, which runStages has already mapped from ProfileNone to IDE-Run.
func passSet(level ir.Level, profile ir.Profile, o Options) opt.Options {
	if o.Passes != nil {
		return *o.Passes
	}
	if level == ir.L1 && profile != ir.ProfileRelease {
		return opt.ForProfile(ir.ProfileIDERun)
	}
	return opt.ForProfile(profile)
}

// runBuild runs the L2 pipeline, then emits, validates and size-checks the module.
func runBuild(ctx context.Context, p *project.Project, profile ir.Profile, o Options) *BuildResult {
	st := runStages(ctx, p, ir.L2, profile, o)
```

- [ ] **Step 8: Run the compiler tests and see them pass**

```bash
go test ./internal/wasbas/compiler -count=1
```
Expected: `ok  aurago/internal/wasbas/compiler`. `TestBuildStopsAtDeadline` depends on wall-clock time; if it fails, rerun it alone before you treat it as a failure.

- [ ] **Step 9: Create the passes command and the --passes helper**

File: `cmd/wasbas-dev/passes.go`
```go
package main

import (
	"fmt"
	"io"
	"strings"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/opt"
)

func init() {
	register("passes", "(no arguments; prints the optimizer passes, their profiles and what they do)", cmdPasses)
}

// fuelThinDesc describes fuelthin, which is a resume toggle, not an opt pass (P5-5).
const fuelThinDesc = "no fuel check in short counted loops; the enclosing check pays their trips"

// cmdPasses prints the pass table: a header, one row per opt.Passes entry and the fuelthin row.
func cmdPasses(args []string, stdout, stderr io.Writer) int {
	if len(args) != 0 {
		fmt.Fprintln(stderr, "passes: takes no arguments")
		return exitUsage
	}
	fmt.Fprintf(stdout, "%-12s %-12s %s\n", "PASS", "PROFILES", "DESCRIPTION")
	for _, p := range opt.Passes {
		fmt.Fprintf(stdout, "%-12s %-12s %s\n", p.Name, passProfiles(p.Field), p.Desc)
	}
	fmt.Fprintf(stdout, "%-12s %-12s %s\n", "fuelthin", "debug,ide", fuelThinDesc)
	return exitOK
}

// passProfiles lists debug, ide and release, in this order, for the profiles whose pass set
// turns the pass on.
func passProfiles(field func(o *opt.Options) *bool) string {
	var on []string
	for _, p := range []ir.Profile{ir.ProfileDebug, ir.ProfileIDERun, ir.ProfileRelease} {
		o := opt.ForProfile(p)
		if *field(&o) {
			on = append(on, p.String())
		}
	}
	return strings.Join(on, ",")
}

// passFlag turns a --passes LIST into compiler options for one IR run (level, profile after
// the command's own defaults). The empty LIST gives compiler.Options{}.
func passFlag(list string, level ir.Level, profile ir.Profile) (compiler.Options, error) {
	var rest []string
	var thin *bool
	setThin := func(on bool) { thin = &on }
	for _, item := range strings.Split(list, ",") {
		item = strings.TrimSpace(item)
		switch item {
		case "":
			continue
		case "fuelthin", "-fuelthin":
			setThin(item == "fuelthin")
			continue
		case "default":
			thin = nil
		case "none":
			setThin(false)
		case "all":
			setThin(true)
		default:
			if !knownPass(strings.TrimPrefix(item, "-")) {
				return compiler.Options{}, fmt.Errorf("--passes: unknown pass %q (valid: %s, fuelthin, default, none, all)", item, strings.Join(passListNames(), ", "))
			}
		}
		rest = append(rest, item)
	}
	o := compiler.Options{FuelThin: thin}
	if len(rest) > 0 {
		set, err := opt.ParsePasses(strings.Join(rest, ","), passBase(level, profile))
		if err != nil {
			return compiler.Options{}, fmt.Errorf("--passes: %v", err)
		}
		o.Passes = &set
	}
	return o, nil
}

// passBase is the P5-6 pass set a --passes list starts from. At L2 it is the set of the
// profile, with ProfileNone meaning IDE-Run. Below L2 it is the Release set for Release and the
// IDE-Run set otherwise.
func passBase(level ir.Level, profile ir.Profile) opt.Options {
	if profile == ir.ProfileNone {
		profile = ir.ProfileIDERun
	}
	if level != ir.L2 && profile != ir.ProfileRelease {
		return opt.ForProfile(ir.ProfileIDERun)
	}
	return opt.ForProfile(profile)
}

// knownPass reports whether name is a row of opt.Passes.
func knownPass(name string) bool {
	for _, p := range opt.Passes {
		if p.Name == name {
			return true
		}
	}
	return false
}

// passListNames lists the opt pass names in table order.
func passListNames() []string {
	names := make([]string, len(opt.Passes))
	for i, p := range opt.Passes {
		names[i] = p.Name
	}
	return names
}
```

- [ ] **Step 10: Wire --passes into build and run**

Edit: `cmd/wasbas-dev/build.go`
Old:
```go
	register("build", "--profile debug|ide|release -o OUT.wasm [--map OUT.map.json] PATH", cmdBuild)
	register("run", "[--level 0|1|2] [--profile debug|ide|release] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--json] PATH", cmdRun)
```
New:
```go
	register("build", "--profile debug|ide|release -o OUT.wasm [--map OUT.map.json] [--passes LIST] PATH", cmdBuild)
	register("run", "[--level 0|1|2] [--profile debug|ide|release] [--passes LIST] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--json] PATH", cmdRun)
```

Edit: `cmd/wasbas-dev/build.go`
Old:
```go
	mapPath := fl.String("map", "", "debug map output file")
```
New:
```go
	mapPath := fl.String("map", "", "debug map output file")
	passList := fl.String("passes", "", "optimizer pass list (see wasbas-dev passes)")
```

Edit: `cmd/wasbas-dev/build.go`
Old:
```go
	p, ok := loadProject(path, stderr)
	if !ok {
		return exitUsage
	}
	res := compiler.Build(context.Background(), p, prof)
```
New:
```go
	opts, err := passFlag(*passList, ir.L2, prof)
	if err != nil {
		fmt.Fprintf(stderr, "build: %v\n", err)
		return exitUsage
	}
	p, ok := loadProject(path, stderr)
	if !ok {
		return exitUsage
	}
	res := compiler.BuildWith(context.Background(), p, prof, opts)
```

Edit: `cmd/wasbas-dev/build.go`
Old:
```go
	asJSON := fl.Bool("json", false, "print the result as JSON")
```
New:
```go
	asJSON := fl.Bool("json", false, "print the result as JSON")
	passList := fl.String("passes", "", "optimizer pass list (see wasbas-dev passes)")
```

Edit: `cmd/wasbas-dev/build.go`
Old:
```go
	if chaos && lvl != ir.L2 {
		fmt.Fprintln(stderr, "run: --chaos needs --level 2")
		return exitUsage
	}
```
New:
```go
	if chaos && lvl != ir.L2 {
		fmt.Fprintln(stderr, "run: --chaos needs --level 2")
		return exitUsage
	}
	copts, err := passFlag(*passList, lvl, prof)
	if err != nil {
		fmt.Fprintf(stderr, "run: %v\n", err)
		return exitUsage
	}
```

Edit: `cmd/wasbas-dev/build.go`
Old:
```go
	res := compiler.IR(context.Background(), p, lvl, prof)
```
New:
```go
	res := compiler.IRWith(context.Background(), p, lvl, prof, copts)
```

- [ ] **Step 11: Wire --passes into ir**

Edit: `cmd/wasbas-dev/check.go`
Old:
```go
	register("ir", "[--level 0|1|2] [--profile debug|ide|release] [--func NAME] PATH", cmdIR)
```
New:
```go
	register("ir", "[--level 0|1|2] [--profile debug|ide|release] [--passes LIST] [--func NAME] PATH", cmdIR)
```

Edit: `cmd/wasbas-dev/check.go`
Old:
```go
	funcName := fl.String("func", "", "print only this function")
```
New:
```go
	funcName := fl.String("func", "", "print only this function")
	passList := fl.String("passes", "", "optimizer pass list (see wasbas-dev passes)")
```

Edit: `cmd/wasbas-dev/check.go`
Old:
```go
	p, ok := loadProject(path, stderr)
	if !ok {
		return exitUsage
	}
	res := compiler.IR(context.Background(), p, lvl, prof)
```
New:
```go
	copts, err := passFlag(*passList, lvl, prof)
	if err != nil {
		fmt.Fprintf(stderr, "ir: %v\n", err)
		return exitUsage
	}
	p, ok := loadProject(path, stderr)
	if !ok {
		return exitUsage
	}
	res := compiler.IRWith(context.Background(), p, lvl, prof, copts)
```

- [ ] **Step 12: Wire --passes into build-suite**

Edit: `cmd/wasbas-dev/suite.go`
Old:
```go
	register("build-suite", "--out DIR [--suite DIR] [--profiles debug,ide,release] [--filter REGEX]", cmdBuildSuite)
```
New:
```go
	register("build-suite", "--out DIR [--suite DIR] [--profiles debug,ide,release] [--filter REGEX] [--passes LIST]", cmdBuildSuite)
```

Edit: `cmd/wasbas-dev/suite.go`
Old:
```go
	filter := fl.String("filter", "", "only cases whose name matches this regular expression")
```
New:
```go
	filter := fl.String("filter", "", "only cases whose name matches this regular expression")
	passList := fl.String("passes", "", "optimizer pass list for the L1 reference and every build (see wasbas-dev passes)")
```

Edit: `cmd/wasbas-dev/suite.go`
Old:
```go
	profiles, err := parseProfiles(*profileList)
	if err != nil {
		fmt.Fprintf(stderr, "build-suite: %v\n", err)
		return exitUsage
	}
```
New:
```go
	profiles, err := parseProfiles(*profileList)
	if err != nil {
		fmt.Fprintf(stderr, "build-suite: %v\n", err)
		return exitUsage
	}
	if _, err := passFlag(*passList, ir.L1, ir.ProfileNone); err != nil {
		fmt.Fprintf(stderr, "build-suite: %v\n", err)
		return exitUsage
	}
```

Edit: `cmd/wasbas-dev/suite.go`
Old:
```go
		sc, ok, err := buildCase(c, *outDir, profiles, stderr)
```
New:
```go
		sc, ok, err := buildCase(c, *outDir, profiles, *passList, stderr)
```

Edit: `cmd/wasbas-dev/suite.go`
Old:
```go
// buildCase runs the L1 interpreter reference (non-endless cases) and builds every profile.
// ok is false when a stage failed; err is an I/O error that aborts the whole suite.
func buildCase(c *conformance.Case, outDir string, profiles []ir.Profile, stderr io.Writer) (suiteCase, bool, error) {
```
New:
```go
// buildCase runs the L1 interpreter reference (non-endless cases) and builds every profile,
// both with the --passes list passList, which cmdBuildSuite has already checked.
// ok is false when a stage failed; err is an I/O error that aborts the whole suite.
func buildCase(c *conformance.Case, outDir string, profiles []ir.Profile, passList string, stderr io.Writer) (suiteCase, bool, error) {
```

Edit: `cmd/wasbas-dev/suite.go`
Old:
```go
		res := compiler.IR(ctx, p, ir.L1, ir.ProfileNone)
```
New:
```go
		l1, err := passFlag(passList, ir.L1, ir.ProfileNone)
		if err != nil {
			return sc, false, err
		}
		res := compiler.IRWith(ctx, p, ir.L1, ir.ProfileNone, l1)
```

Edit: `cmd/wasbas-dev/suite.go`
Old:
```go
		b := compiler.Build(ctx, p, prof)
```
New:
```go
		bo, err := passFlag(passList, ir.L2, prof)
		if err != nil {
			return sc, false, err
		}
		b := compiler.BuildWith(ctx, p, prof, bo)
```

- [ ] **Step 13: Update the main.go doc comment**

Edit: `cmd/wasbas-dev/main.go`
Old:
```go
//	wasbas-dev build --profile debug|ide|release -o OUT.wasm [--map OUT.map.json] PATH
//	wasbas-dev run [--level 0|1|2] [--profile debug|ide|release] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--json] PATH
//	wasbas-dev ir [--level 0|1|2] [--profile debug|ide|release] [--func NAME] PATH
//	wasbas-dev dump [--tokens | --ast] PATH
//	wasbas-dev build-suite --out DIR [--suite DIR] [--profiles debug,ide,release] [--filter REGEX]
```
New:
```go
//	wasbas-dev build --profile debug|ide|release -o OUT.wasm [--map OUT.map.json] [--passes LIST] PATH
//	wasbas-dev run [--level 0|1|2] [--profile debug|ide|release] [--passes LIST] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--json] PATH
//	wasbas-dev ir [--level 0|1|2] [--profile debug|ide|release] [--passes LIST] [--func NAME] PATH
//	wasbas-dev dump [--tokens | --ast] PATH
//	wasbas-dev build-suite --out DIR [--suite DIR] [--profiles debug,ide,release] [--filter REGEX] [--passes LIST]
//	wasbas-dev passes
```

- [ ] **Step 14: Run the CLI tests and see them pass**

```bash
go test ./cmd/wasbas-dev -count=1
```
Expected: `ok  aurago/cmd/wasbas-dev`. This includes `TestPassesCommandAndFlag` and the unchanged `TestBuildSuite`, `TestIRLevelsAndFunc` and `TestBuildWritesWasmAndMap`.

- [ ] **Step 15: Add the opt_ prefix**

Edit: `internal/wasbas/conformance/conformance.go`
Old:
```go
var Prefixes = []string{"fmt_", "num_", "str_", "ctl_", "proc_", "arr_", "type_", "io_", "data_", "rnd_", "math_", "err_", "yield_", "cls_", "fn_", "gen_", "exc_", "qb_", "qbc_"}
```
New:
```go
var Prefixes = []string{"fmt_", "num_", "str_", "ctl_", "proc_", "arr_", "type_", "io_", "data_", "rnd_", "math_", "err_", "yield_", "cls_", "fn_", "gen_", "exc_", "qb_", "qbc_", "opt_"}
```

- [ ] **Step 16: Run the differential and the loader tests**

```bash
go test ./internal/wasbas/conformance -run '(?i)(TestPassDifferential|TestLoad|TestCorpusCounts)' -count=1
```
Expected: `ok  aurago/internal/wasbas/conformance`.
- With the stubs, every `pass-<name>` run equals the base-pass L1 run, and `pass-fuelthin` equals today's L2 IDE-Run chaos-1 run.
- Note the elapsed time in the report. Part 0 §16.0 lets the coordinator move the test behind a switch if it more than doubles the package time.

- [ ] **Step 17: Document --passes and passes**

Edit: `documentation/wasbas.md`
Old:
```
| `build --profile P -o OUT.wasm [--map OUT.map.json] PATH` | Writes the module and its debug map |
| `run [--level 0\|1\|2] [--profile P] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--json] PATH` | Runs the interpreter at the given IR level |
| `ir [--level 0\|1\|2] [--profile P] [--func NAME] PATH` | Prints the IR text |
| `dump [--tokens \| --ast] PATH` | Prints the tokens or the syntax tree |
| `build-suite --out DIR [--suite DIR] [--profiles LIST] [--filter REGEX]` | Builds the conformance corpus and the interpreter reference for the Node harness |
```
New:
```
| `build --profile P -o OUT.wasm [--map OUT.map.json] [--passes LIST] PATH` | Writes the module and its debug map |
| `run [--level 0\|1\|2] [--profile P] [--passes LIST] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--json] PATH` | Runs the interpreter at the given IR level |
| `ir [--level 0\|1\|2] [--profile P] [--passes LIST] [--func NAME] PATH` | Prints the IR text |
| `dump [--tokens \| --ast] PATH` | Prints the tokens or the syntax tree |
| `build-suite --out DIR [--suite DIR] [--profiles LIST] [--filter REGEX] [--passes LIST]` | Builds the conformance corpus and the interpreter reference for the Node harness |
| `passes` | Lists the optimizer passes, their profiles and what they do |
```

Edit: `documentation/wasbas.md`
Old:
```
- 5: any other stop (`run` only).

### Profiles
```
New:
```
- 5: any other stop (`run` only).

**Pass lists.** `--passes LIST` changes the optimizer passes of one command. LIST is a comma list. Its items apply from left to right, starting from the pass set of the level and profile:
- `default` restores that set, `none` turns every pass off and `all` turns every pass on.
- A name that `wasbas-dev passes` lists turns that pass on; `-name` turns it off.
- `fuelthin` is fuel-check thinning in Debug and IDE-Run builds, not an optimizer pass. It is on unless the list turns it off with `-fuelthin` or `none`. `fuelthin`, `all` and `default` turn it on again.

Debug at level 2 never optimizes, so only `fuelthin` matters there. Level 0 ignores the list. An unknown item is a usage error (exit code 2). Two examples:
- `--passes default,-inline` keeps the profile's set without inlining.
- `--passes none,promote` runs only `promote`.

### Profiles
```

- [ ] **Step 18: Run the facade users and the edited packages**

Part 0 §11 runs the facade users for B3 only.

First make the baseline of `TestBuildStopsAtDeadline` independent of the real compile deadline. B3 adds `TestPassDifferential` (8 L1 runs and 1 L2 run per finite case) to the conformance package. Under `go test ./internal/wasbas/... ./cmd/wasbas-dev` the packages run in parallel, and the baseline build of `busyProgram` (about 2.2 s alone) then exceeds the 5 s `deadline` and fails with WB5006 (seen twice in the dry run; the test passes alone). The test sets `deadline` itself, so the baseline now runs with a one-minute deadline; the measured part is unchanged.

Edit: `internal/wasbas/compiler/cancel_test.go`
Old:
```go
	base := time.Now()
	if res := Build(context.Background(), busyProgram(), ir.ProfileIDERun); res.Wasm == nil {
		t.Fatalf("baseline build failed: %v", res.Diagnostics)
	}
	full := time.Since(base)
	waitInFlight(t, 0, time.Second)
	old := deadline
	deadline = 50 * time.Millisecond
	t.Cleanup(func() { deadline = old })
```
New:
```go
	old := deadline
	t.Cleanup(func() { deadline = old })
	// The baseline must not hit the real compile deadline: under the full parallel test run
	// (TestPassDifferential and the other wasbas packages) it can take longer than 5 s.
	deadline = time.Minute
	base := time.Now()
	if res := Build(context.Background(), busyProgram(), ir.ProfileIDERun); res.Wasm == nil {
		t.Fatalf("baseline build failed: %v", res.Diagnostics)
	}
	full := time.Since(base)
	waitInFlight(t, 0, time.Second)
	deadline = 50 * time.Millisecond
```

```bash
go test ./internal/wasbas/compiler -run '(?i)(TestBuildStopsAtDeadline)' -count=1
```
Expected: `ok  	aurago/internal/wasbas/compiler`.

```bash
go test ./internal/wasbas/service -count=1
go test ./internal/server -run '(?i)wasbas' -count=1
go test ./internal/wasbas/resume -count=1
```
Expected: `ok` for each of the three packages. If any test outside WasBas fails for a reason unrelated to this task, it is a known foreign failure: report it and do not fix it.

- [ ] **Step 19: Check format and vet**

```bash
gofmt -l internal/wasbas/compiler internal/wasbas/resume internal/wasbas/conformance cmd/wasbas-dev
go vet ./internal/wasbas/compiler ./internal/wasbas/resume ./internal/wasbas/conformance ./internal/wasbas/codegen ./internal/wasbas/interp ./cmd/wasbas-dev
```
Expected: no output from either command. vet also compiles every keyed `resume.Options` literal. If gofmt lists a file, run `gofmt -w` on it and rerun Steps 8, 14 and 16.

- [ ] **Step 20: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): compiler options, --passes and the passes command, per-pass differential" -- internal/wasbas/compiler/compiler.go internal/wasbas/compiler/options_test.go internal/wasbas/compiler/cancel_test.go internal/wasbas/resume/resume.go cmd/wasbas-dev/passes.go cmd/wasbas-dev/main.go cmd/wasbas-dev/build.go cmd/wasbas-dev/check.go cmd/wasbas-dev/suite.go cmd/wasbas-dev/main_test.go internal/wasbas/conformance/conformance.go internal/wasbas/conformance/run_test.go documentation/wasbas.md
```
Expected:
- `detect-changes` lists `runStages`, `runBuild`, `IR`, `Build`, `Options`, `cmdBuild`, `cmdRun`, `cmdIR`, `cmdBuildSuite`, `buildCase`, `runCase` and `Prefixes` as changed, plus the new symbols. A PARTIAL result is expected; note it in the report.
- `commit-paths.sh` prints one commit with the thirteen files.

After this task, batch 3 is complete. Run the after-batch checks of Part 0 §11: `go test ./internal/wasbas/... ./cmd/wasbas-dev -count=1`, `npm run test:wasbas`, gofmt and vet. The combined ★ review then follows.

## Self-review

**Part 0 coverage:**
- **§4:** every declaration is implemented in B1 with the exact names and types.
  - The Trip rules follow change request B-1: a generalized header test. The strict Part 0 form is a special case.
  - Additions are listed in the contract section B.1: L2 ops count as conservative, functions added later get the summary that does everything, and predecessors come from the terminators.
- **§5.0:**
  - **Registry.** `Options`, `Pass`, `Passes` (the exact Desc strings), `DefaultOptions`, `BaseOptions`, `ForProfile` and `ParsePasses`, with the exact error text.
  - **Pipeline.** `passCtx`, `effects()`, `pass`, the P5-7 order, the verify rule and the error forms.
  - **Stubs.** All eight files with the exact function names.
- **§8:** `compiler.Options`, `IRWith`, `BuildWith`, the pass-set rule and the `Thin` wiring. The CLI side is `passFlag`, the five usage strings, the `main.go` doc, the error texts, the `passes` output, build-suite validation, `runCaseWith`, `TestPassDifferential` with the labels of B.4, and `Prefixes` + `"opt_"`.
- **§10:** the Developer CLI rows, the `passes` row and the "Pass lists" paragraph with both examples.
- **§11:** tests exactly as listed for B1, B2 and B3. `TestPipelineRounds` is the round guard that §14 names. `TestLoops` also checks two frontiers, because a reviewer needs that to trust the CHK walk.
- **§12:** every task has impact steps for each edited existing symbol, with scoped `git grep` confirmations, detect-changes before each commit, and one commit per task.

**Placeholder scan:** none. Every `File:` block is complete, and every `Old:` text was copied from the current files.
- B3's Old texts in `compiler.go`, `resume.go`, the CLI, the conformance files and `wasbas.md` anchor on code that A1, B1 and B2 leave unchanged. A1 adds only `compiler/bench_test.go`.

**Type consistency:**
- **Stub signatures** match `pass.run` (`func(pc *passCtx, f *ir.Func) bool`) and `pass.module` (`func(pc *passCtx) bool`).
- **`opt.Options` is comparable,** which the registry tests rely on.
- **`compiler.Options`** uses `*opt.Options` and `*bool`, as in §8.
- **`resume.Options{Profile, Thin}`** matches §6.2, and every existing literal is keyed.
- **`passFlag`** returns `compiler.Options`. The test labels are built from `opt.Passes[4:]`, whose order is pinned by `TestProfileSets`.

**Goldens and commit lines:**
- No task regenerates a golden; B2 Step 7 runs `TestIRGoldens` without `-update`.
- Every commit line names each path explicitly, and none points outside the repo.

**Risks to note in the batch review:**
1. **Round-0 verifies.** In round 0 of the first fixpoint loop, `ir.Verify` now also runs after the four stubs `sccp`, `gvn`, `licm` and `range`. That is four extra verifier runs per compile until the passes land. It is the P5-7 rule, and its compile-time cost is visible in A1's `BenchmarkBuildRelease10k`.
2. **Thin is on by default.** `Thin` is true for every compiler build from B3 on, but resume ignores it until D2. D2 must make `Thin: true` the only path that thins.
3. **Differential run time.** `TestPassDifferential` adds 8 L1 runs and 1 L2 run per finite case. B3 Step 16 records its time for the §16.0 decision.
4. **Change request B-1** changes the meaning of `analysis.Trip` for Part D. D2 and D5 should read the contract section B.1 together with CR B-1.