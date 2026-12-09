# WasBas P4a — Part F: Corpus, demo, docs and IDE

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish P4a (Part 0 §11). The work has three parts:
- **Corpus (F1).** Bring the conformance corpus to the exit criterion 2 minimums (≥ 300 programs; `cls_` ≥ 30, `fn_` ≥ 20, `gen_` ≥ 25, `exc_` ≥ 22) and have `TestCorpusCounts` enforce them.
- **Demo (F2).** Ship gallery demo 19, Star Garden.
- **Docs and IDE (F3).** Seven reference topics, the `### Language (P4a)` documentation section, the agent manual's Language list, the IDE declaration kinds, the i18n keys `wasbas.editor.kind_*` and `wasbas.rt.1000`, and an empty `pendingP4a` set.

**Architecture:**
- **F1, corpus top-up.** Parts D and E write the programs that prove their own behaviour. F adds only what the minimums still need. D adds 60 programs (`cls_` 28, `fn_` 16, `gen_` 16). E adds 19 `exc_` (E3 10, E4 9). F adds 19: 2 `cls_`, 4 `fn_`, 9 `gen_` and 4 `exc_`, so the corpus reaches 203 + 60 + 19 + 19 = 301, with `exc_` at 23.
  - F's programs combine features across parts: generic algorithms, overloads with interfaces, callbacks, exceptions out of prelude code, lambdas and members.
  - Every expected output line is derived by hand in the step that adds the program.
  - `TestCorpusCoverage` gets no P4a statement kinds, because the lean-test rule allows only the §12 F1 row (`TestCorpusCounts`).
- **F2, Star Garden** (`internal/wasbas/examples/stargarden/main.bas`, one file of ≤ 300 lines).
  - An original night-garden game that draws shapes only. It uses classes with inheritance, an interface, a property, Overridable/MustOverride methods, an enum, lambdas (one is passed to `RemoveAll`), `List(Of T)`, `Map(Of K, V)`, `Vec2` operators, `For Each` and one `Try`/`Catch` around a user exception.
  - Randomness comes from its own LCG, seeded from `Millisecs()`.
  - Goldens: `expect.json` drives 600 headless frames with scripted keys; `expect.out` and `expect.log` come from the L1 run.
- **F3, topics.** The seven topics go into a new file `reference/topics_lang.go`, and `topics.go` appends them after `sound`, so `topics.go` stays ≤ 800 lines.
- **F3, docs and IDE.**
  - `documentation/wasbas.md` gets a `### Language (P4a)` section.
  - The manual's Language list gains one paragraph per construct.
  - `wasbas-check.js` gets the five new declaration kinds (labels, icons, filters), and `wasbas-lang.js` gets the new `DEFINING` words.
  - All 16 `ui/lang/wasbas/*.json` files get six keys.
  - The i18n test covers runtime number 1000.
  - `pendingP4a` and its hook are deleted from `sema/coverage_test.go`.

**Tech Stack:** Go 1.27.4, module `aurago`, standard library only; plain JS (no new dependencies); Git Bash runs the commands and the commit helper.

**Tasks and batches** (change request 1 moves F1):

| Task | Content | Batch | Needs |
|---|---|---|---|
| F1 | 19 conformance programs, `TestCorpusCounts` minimums | 6 (first in F) | D6, E3 (its ≥ 18 `exc_` programs and catchable lowering) |
| F2 | Star Garden demo, gallery list 19 | 6 | F1 |
| F3 | topics, docs, manual, IDE kinds, i18n, empty pending set | 6 | F2; E1 (`p4a_try.bas`), E2 (`RuntimeMessage(1000)`) |
| F4 | editor indentation and folding for the P4a blocks; `For Each` keeps its own `Next` | 6 (after F3) | F3 (`DEFINING` edit in `wasbas-lang.js`) |

Tests (Part 0 §12, F rows only):
- F1: `TestCorpusCounts`, plus the new programs in `TestConformance` and Node;
- F2: `TestDemos` and the Node stage;
- F3: `TestTopics`, `TestTopicExamplesRun`, the i18n test, the manual examples test, and `TestCoverage` with the empty pending set.

**Files:**
- Modify `internal/wasbas/conformance/coverage_test.go`: `TestCorpusCounts` group minimums and the 300 total (F1)
- Create `internal/wasbas/testdata/conformance/cls_tree_objects.bas` + `.out`: NotInheritable tree, Shared factory, ReadOnly field, `Me` results (F1)
- Create `internal/wasbas/testdata/conformance/cls_ctor_chain.bas` + `.out`: three-level constructor order with a virtual call from the base constructor (F1)
- Create `internal/wasbas/testdata/conformance/fn_recursive_lambdas.bas` + `.out`: self-recursive and mutually recursive lambdas, memo captured in a closure (F1)
- Create `internal/wasbas/testdata/conformance/fn_compose_curry.bas` + `.out`: composition, currying, a pipeline array, a function-typed field (F1)
- Create `internal/wasbas/testdata/conformance/fn_overload_classes.bas` + `.out`: overloads on class and interface parameters, named and optional arguments (F1)
- Create `internal/wasbas/testdata/conformance/fn_callbacks.bas` + `.out`: `Sub`-typed fields, parameters, results and List items (F1)
- Create `internal/wasbas/testdata/conformance/gen_list_nested.bas` + `.out`: `List(Of List(Of Long))`, shared inner references (F1)
- Create `internal/wasbas/testdata/conformance/gen_map_grouping.bas` + `.out`: Map of Lists, counting Map, stable ranking (F1)
- Create `internal/wasbas/testdata/conformance/gen_queue_bfs.bas` + `.out`: BFS with Queue, Map and Stack (F1)
- Create `internal/wasbas/testdata/conformance/gen_stack_rpn.bas` + `.out`: Stack of Double, String and a TYPE (F1)
- Create `internal/wasbas/testdata/conformance/gen_user_collection.bas` + `.out`: user generic ring buffer with a Default property, For Each, generic function with `(Of …)` (F1)
- Create `internal/wasbas/testdata/conformance/gen_generic_sort.bas` + `.out`: generic sort, search and reverse on arrays (F1)
- Create `internal/wasbas/testdata/conformance/gen_vec_motion.bas` + `.out`: `Vec2` operators in Lists (F1)
- Create `internal/wasbas/testdata/conformance/gen_set_algebra.bas` + `.out`: Set algebra through a predicate, enum and String sets (F1)
- Create `internal/wasbas/testdata/conformance/gen_polymorphic_list.bas` + `.out`: List of a MustInherit base, interface view via `TryCast` (F1)
- Create `internal/wasbas/testdata/conformance/exc_prelude_raises.bas` + `.out`: errors 9 and 5 raised inside prelude collections (F1)
- Create `internal/wasbas/testdata/conformance/exc_dispatch_unwind.bas` + `.out`: user exceptions through virtual and interface calls, `When`, `Finally`, `Exit Try`, rethrow (F1)
- Create `internal/wasbas/testdata/conformance/exc_lambda_unwind.bas` + `.out`: exceptions out of lambdas inside `Sort`, `RemoveAll` and closure calls (F1)
- Create `internal/wasbas/testdata/conformance/exc_member_kinds.bas` + `.out`: exceptions from a constructor, a setter, an operator and a Default property (F1)
- Create `internal/wasbas/examples/stargarden/main.bas`: the Star Garden game (F2)
- Create `internal/wasbas/examples/stargarden/meta.json`: id, order 19, tags `game` and `modern`, en/de title and description (F2)
- Create `internal/wasbas/examples/stargarden/expect.json`: 600 frames and the key script (F2)
- Create `internal/wasbas/examples/stargarden/expect.out`: written by `-update` (empty: the game prints nothing) (F2)
- Create `internal/wasbas/examples/stargarden/expect.log`: written by `-update`, the command-log golden (F2)
- Modify `internal/wasbas/examples/examples_test.go`: `galleryIDs` gains `stargarden`, `wantDemos = 19` (F2)
- Modify `ui/js/desktop/apps/wasbas/wasbas-lang.js` and `scripts/wasbas/test-editor-unit.mjs`: P4a block scanner and two checks (F4, added by the coordinator)
- Create `internal/wasbas/reference/topics_lang.go`: the seven P4a topics (F3)
- Modify `internal/wasbas/reference/topics.go`: append the P4a topics after `sound` (F3)
- Modify `internal/wasbas/reference/reference_test.go`: `TestTopics` want list (F3)
- Modify `documentation/wasbas.md`: `### Language (P4a)` section (F3)
- Modify `prompts/tools_manuals/wasbas.md`: Language list gains classes, interfaces, enums, lambdas, generics, collections, `For Each`, `Try` (F3)
- Modify `ui/js/desktop/apps/wasbas/wasbas-check.js`: kinds `class`, `interface`, `enum`, `method`, `property` (labels, icons, filters) (F3)
- Modify `ui/js/desktop/apps/wasbas/wasbas-lang.js`: `DEFINING` gains `class`, `interface`, `enum`, `property`, `operator` (F3)
- Modify `ui/lang/wasbas/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`: `wasbas.editor.kind_class|kind_interface|kind_enum|kind_method|kind_property`, `wasbas.rt.1000` (F3)
- Modify `ui/desktop_wasbas_i18n_test.go`: the runtime-message loop also covers 1000 (F3)
- Modify `internal/wasbas/sema/coverage_test.go`: delete `pendingP4a` and its hook (F3)

---

## Part 0 change requests

1. **Move F1 from batch 5 to batch 6, ahead of F2 and F3.** Batch 6 becomes E4 in parallel with F1 → F2 → F3.
   - **Evidence:**
     - `docs/superpowers/plans/2026-12-08-wasbas-p4a-0-overview.md:969` puts F1 into batch 5 next to E3 ("| 5 | E3, F1 | …").
     - §12 row E3 (line 915) is where the ≥ 18 `exc_` programs and the catchable lowering arrive.
     - §2 exit criterion 2 (line 146) requires `exc_` ≥ 22, which F1's `TestCorpusCounts` enforces.
   - **Why:**
     - F1 cannot pass while E3 is still running. `TestCorpusCounts` counts E3's programs, and F1's four `exc_` programs need `Try`/`Throw` lowering (P4a-10) to compile at all.
     - In batch 5 the two tasks run in parallel, so F1 would fail or race with E3's commits.
     - Batch 6 has no such conflict: E4 touches the runner and the chaos test only.
   - This plan is written as if the request were accepted.

### Task F1: Corpus top-up to 300 programs and the new group minimums

**Files:**
- Modify: `internal/wasbas/conformance/coverage_test.go`
- Create: `internal/wasbas/testdata/conformance/{cls_tree_objects,cls_ctor_chain,fn_recursive_lambdas,fn_compose_curry,fn_overload_classes,fn_callbacks,gen_list_nested,gen_map_grouping,gen_queue_bfs,gen_stack_rpn,gen_user_collection,gen_generic_sort,gen_vec_motion,gen_set_algebra,gen_polymorphic_list,exc_prelude_raises,exc_dispatch_unwind,exc_lambda_unwind,exc_member_kinds}.bas` and the matching `.out` files
- Test: `TestCorpusCounts`; the 19 programs in `TestConformance` (L0, L1, L2 chaos 1–3, three builds) and in Node

Rules every program follows:
- The P1 lint applies: ≤ 80 lines, a comment on line 1, no CR, and a non-empty `.out` that ends with a newline.
- No program uses the name of a builtin (`Left`, `Right`, `Line`, `Str`, `Val`, `Width`, `Sound`, …), a keyword, or a prelude class as an identifier.
- No module variable shares a name, compared case-insensitively, with a class or with a field that a method reads. Globals are declared before the procedures that use them.
- Lambda parameters never share a name with a variable of an enclosing scope, globals included. Single-line `Sub` lambdas appear only as initializers or assignment values. A multi-line lambda is always an initializer or an assignment value, never inside an argument list.
- Every `Catch` variable in a procedure has its own name (E CR1 scopes it to its clause; distinct names are valid either way). Every `For Each … As` variable has its own name within its scope.
- A `Function` is never called as a statement; its result goes into a variable.
- Double results are exact binary fractions, so every printed number is derivable by hand.

- [ ] **Step 1: Check the corpus that D and E left behind**

```bash
for p in cls fn gen exc; do printf '%s %s\n' "$p" "$(ls internal/wasbas/testdata/conformance/${p}_*.bas | wc -l)"; done; ls internal/wasbas/testdata/conformance/*.bas | wc -l
```
Expected: `cls 28`, `fn 16`, `gen 16`, `exc 19` (E3 10, E4 9), and a total of at least `282`.
- If `exc` is below 19, or `cls`/`fn`/`gen` differ from the numbers above, stop and report. The top-up below is sized for exactly these counts.

```bash
ls internal/wasbas/testdata/conformance | grep -E '^(cls_tree_objects|cls_ctor_chain|fn_recursive_lambdas|fn_compose_curry|fn_overload_classes|fn_callbacks|gen_list_nested|gen_map_grouping|gen_queue_bfs|gen_stack_rpn|gen_user_collection|gen_generic_sort|gen_vec_motion|gen_set_algebra|gen_polymorphic_list|exc_prelude_raises|exc_dispatch_unwind|exc_lambda_unwind|exc_member_kinds)\.'
```
Expected: no output (grep exits 1). If any name already exists, stop and report: a D or E program took it.

- [ ] **Step 2: Raise the minimums in `TestCorpusCounts`**

Edit: `internal/wasbas/conformance/coverage_test.go`
Old:
```go
// TestCorpusCounts enforces the per-prefix minimums of Part 0 section 13 and
// exit criterion 1 (>= 150 programs).
```
New:
```go
// TestCorpusCounts enforces the per-prefix minimums of P1 Part 0 section 13,
// the P4a group minimums and the P4a corpus size (P4a Part 0 section 2, exit
// criterion 2: >= 300 programs).
```

Edit: `internal/wasbas/conformance/coverage_test.go`
Old:
```go
		{[]string{"err_", "yield_"}, 15},
	}
```
New:
```go
		{[]string{"err_", "yield_"}, 15},
		{[]string{"cls_"}, 30},
		{[]string{"fn_"}, 20},
		{[]string{"gen_"}, 25},
		{[]string{"exc_"}, 22},
	}
```

Edit: `internal/wasbas/conformance/coverage_test.go`
Old:
```go
	if len(cases) < 177 {
		t.Errorf("corpus has %d cases, need >= 177", len(cases))
	}
```
New:
```go
	if len(cases) < 300 {
		t.Errorf("corpus has %d cases, need >= 300", len(cases))
	}
```

- [ ] **Step 3: Run the count test and watch it fail**

```bash
go test ./internal/wasbas/conformance -run '(?i)(TestCorpusCounts)' -count=1
```
Expected: `FAIL`, with exactly these errors (the total uses the real count from Step 1):
```text
cls_: 28 cases, need >= 30
fn_: 16 cases, need >= 20
gen_: 16 cases, need >= 25
exc_: 19 cases, need >= 22
corpus has 282 cases, need >= 300
```

- [ ] **Step 4: Add the two `cls_` programs**

File: `internal/wasbas/testdata/conformance/cls_tree_objects.bas`
```basic
' cls_tree_objects: a NotInheritable tree class with a Shared factory, a ReadOnly key, Nothing links and methods that return Me
NotInheritable Class TreeNode
    Public ReadOnly Key As Integer
    Public Lo As TreeNode
    Public Hi As TreeNode
    Public Shared Made As Integer
    Sub New(k As Integer)
        Key = k
        Made += 1
    End Sub
    Public Shared Function Grow(keys() As Integer) As TreeNode
        Dim root As New TreeNode(keys(0))
        Dim i As Integer
        For i = 1 To UBound(keys)
            root.Insert(keys(i))
        Next
        Return root
    End Function
    Sub Insert(k As Integer)
        If k = Key Then Return
        If k < Key Then
            If Lo Is Nothing Then Lo = New TreeNode(k) Else Lo.Insert(k)
        Else
            If Hi Is Nothing Then Hi = New TreeNode(k) Else Hi.Insert(k)
        End If
    End Sub
    Function Walk() As String
        Dim s As String
        If Lo IsNot Nothing Then s = Lo.Walk()
        s &= " " & Key
        If Hi IsNot Nothing Then s &= Hi.Walk()
        Return s
    End Function
    Function Depth() As Integer
        Dim a As Integer
        Dim b As Integer
        If Lo IsNot Nothing Then a = Lo.Depth()
        If Hi IsNot Nothing Then b = Hi.Depth()
        Return 1 + Max(a, b)
    End Function
    Function Find(k As Integer) As TreeNode
        If k = Key Then Return Me
        If k < Key Then
            If Lo Is Nothing Then Return Nothing
            Return Lo.Find(k)
        End If
        If Hi Is Nothing Then Return Nothing
        Return Hi.Find(k)
    End Function
End Class
Class Builder
    Private parts As String
    Private n As Integer
    Function Add(p As String) As Builder
        If n > 0 Then parts &= "+"
        parts &= p
        n += 1
        Return Me
    End Function
    Function Done() As String
        Return parts & " (" & n & ")"
    End Function
End Class
Dim ks() As Integer = {50, 30, 70, 20, 40, 60, 80, 30, 65}
Dim tree As TreeNode = TreeNode.Grow(ks)
Print "keys" & tree.Walk()
Print "depth " & tree.Depth() & " made " & TreeNode.Made
Dim hit As TreeNode = tree.Find(60)
Print "find 60: " & hit.Key & " hi " & hit.Hi.Key & " lo " & (hit.Lo Is Nothing)
Print "missing " & (tree.Find(45) Is Nothing) & " root " & (tree.Find(50) Is tree)
Dim extra As New TreeNode(5)
Print extra.Key & " " & extra.Depth() & " made " & hit.Made
Dim bld As New Builder()
Print bld.Add("a").Add("b").Add("c").Done() & " " & (bld.Add("d") Is bld)
```

How the output follows:
- **Building the tree.** Inserting 50, 30, 70, 20, 40, 60, 80 builds a full tree of depth 3. The second 30 returns early. 65 goes right of 50, left of 70, then right of 60. That makes 8 nodes (`Made` 8) and depth 4 (50 → 70 → 60 → 65).
- **Find.** `Find(60)` returns that node: its `Hi` is 65 and its `Lo` is Nothing. `Find(45)` ends at 40's empty `Hi` and returns Nothing. `Find(50)` returns the root itself.
- **Shared field.** `New TreeNode(5)` makes `Made` 9. Reading the Shared field through an instance (`hit.Made`) gives the same global.
- **Builder.** Each `Add` returns `Me`, so the chain builds `a+b+c` with n 3. Then `bld.Add("d") Is bld` is True. The left operand of `&` is evaluated first, so `Done()` runs before the `d` is added.

File: `internal/wasbas/testdata/conformance/cls_tree_objects.out`
```text
keys 20 30 40 50 60 65 70 80
depth 4 made 8
find 60: 60 hi 65 lo True
missing True root True
5 1 made 9
a+b+c (3) True
```

File: `internal/wasbas/testdata/conformance/cls_ctor_chain.bas`
```basic
' cls_ctor_chain: constructors run MyBase.New, then field initializers, then the body; a virtual call from a base constructor sees unset fields
Class Vehicle
    Protected trail As String
    Public Wheels As Integer = 4
    Sub New(tag As String)
        trail = "V(" & tag & ")"
        trail &= " sees " & Describe()
    End Sub
    Overridable Function Describe() As String
        Return "vehicle/" & Wheels
    End Function
    Protected Sub Note(s As String)
        trail &= " " & s
    End Sub
    Function History() As String
        Return trail
    End Function
End Class
Class Truck
    Inherits Vehicle
    Public Cargo As Integer = 10
    Sub New(tag As String, kg As Integer)
        MyBase.New(tag & "!")
        Cargo += kg
        Note("T" & Cargo)
    End Sub
    Overrides Function Describe() As String
        Return "truck/" & Cargo & " " & MyBase.Describe()
    End Function
End Class
Class Tanker
    Inherits Truck
    Public Fluid As String = "water"
    Sub New(kg As Integer)
        MyBase.New("tank", kg * 2)
        Note("K" & Fluid)
        Wheels = 18
    End Sub
    Overrides Function Describe() As String
        Return "tanker(" & Fluid & ") " & MyBase.Describe()
    End Function
End Class
Dim fleet(2) As Vehicle
fleet(0) = New Vehicle("a")
fleet(1) = New Truck("b", 5)
fleet(2) = New Tanker(3)
For Each v As Vehicle In fleet
    Print v.History()
    Print "  now " & v.Describe() & " wheels " & v.Wheels
Next
```

How the output follows (Part 0 §4.2 construction order; every field starts at its Nothing value):
- **`New Vehicle("a")`.** The initializer sets `Wheels` = 4. The body sets `trail` to `V(a)` and appends ` sees vehicle/4`.
- **`New Truck("b", 5)`.**
  - `MyBase.New("b!")` runs Vehicle's initializer (`Wheels` 4) and body.
  - The body's virtual `Describe()` reaches `Truck.Describe` while `Cargo` is still 0, which gives `truck/0 vehicle/4`.
  - Back in Truck, the initializer sets `Cargo` = 10, the body adds 5, and `Note` appends ` T15`.
  - At the end, `Describe` gives `truck/15 vehicle/4`.
- **`New Tanker(3)`.**
  - `MyBase.New("tank", 6)` calls `Vehicle.New("tank!")`. Its `Describe()` reaches `Tanker.Describe`, where `Fluid` is still "" and `Cargo` is 0, so it gives `tanker() truck/0 vehicle/4`.
  - Truck's initializer and body then set `Cargo` to 16 and append ` T16`.
  - Tanker's initializer sets `Fluid` = "water". Its body appends ` Kwater` and sets `Wheels` = 18.

File: `internal/wasbas/testdata/conformance/cls_ctor_chain.out`
```text
V(a) sees vehicle/4
  now vehicle/4 wheels 4
V(b!) sees truck/0 vehicle/4 T15
  now truck/15 vehicle/4 wheels 4
V(tank!) sees tanker() truck/0 vehicle/4 T16 Kwater
  now tanker(water) truck/16 vehicle/18 wheels 18
```

- [ ] **Step 5: Add the four `fn_` programs**

File: `internal/wasbas/testdata/conformance/fn_recursive_lambdas.bas`
```basic
' fn_recursive_lambdas: lambdas call themselves through variables, recurse mutually through globals and keep a memo captured in a closure
Dim isEven As Function(Integer) As Boolean
Dim isOdd As Function(Integer) As Boolean
Dim countdown As Sub(Integer)
Dim fibCalls As Integer
Function Factorial(n As Integer) As Long
    Dim rec As Function(Integer) As Long
    rec = Function(k)
              If k <= 1 Then Return 1
              Return k * rec(k - 1)
          End Function
    Return rec(n)
End Function
Function MakeFib() As Function(Integer) As Long
    Dim memo As New Map(Of Integer, Long)
    Dim self As Function(Integer) As Long
    self = Function(m)
               fibCalls += 1
               If m < 2 Then Return m
               If Not memo.ContainsKey(m) Then memo(m) = self(m - 1) + self(m - 2)
               Return memo(m)
           End Function
    Return self
End Function
isEven = Function(a) a = 0 OrElse isOdd(a - 1)
isOdd = Function(b) b <> 0 AndAlso isEven(b - 1)
Print "even 10 " & isEven(10) & " odd 7 " & isOdd(7) & " even 7 " & isEven(7)
Print "fact 10 = " & Factorial(10) & " 20 = " & Factorial(20)
Dim fib As Function(Integer) As Long = MakeFib()
Print "fib 40 = " & fib(40) & " calls " & fibCalls
Print "again " & fib(40) & " calls " & fibCalls
Print "fib 45 = " & fib(45) & " calls " & fibCalls
Dim other As Function(Integer) As Long = MakeFib()
Print "other " & other(10) & " calls " & fibCalls
countdown = Sub(c)
                If c > 0 Then
                    Print " " & c;
                    countdown(c - 2)
                End If
            End Sub
countdown(7)
Print
```

How the output follows:
- **Even and odd.** `isEven(10)` walks 10, 9, … down to `isEven(0)`, which is True. `isOdd(7)` ends at `isEven(0)` (True). `isEven(7)` ends at `isOdd(0)` (False).
- **Factorial.** 10! = 3628800. 20! = 2432902008176640000 still fits in a Long (`k` is Integer and `rec` is Long, so the product is Long).
- **Memoised fib.** With an empty memo, f(n) for n ≥ 2 calls f(n−1), which fills the memo below n, and then f(n−2), which is one memo hit or base case. So the call count is C(n) = C(n−1) + 2 with C(1) = 1, which gives C(n) = 2n − 1 and C(40) = 79.
  - The second `fib(40)` is one memo hit: 80.
  - `fib(45)` makes 5 non-memo calls (45 … 41), plus the memo hits f(40) and f(39) from f(41), plus one n−2 hit for each of 45 … 42. That is 11 calls, so 91.
  - The memos are separate: `other(10)` costs C(10) = 19, so 110.
- **Countdown.** It prints 7, 5, 3, 1, each after a space, on one line; the final `Print` ends the line.
- **Values.** fib(40) = 102334155 and fib(45) = 1134903170.

File: `internal/wasbas/testdata/conformance/fn_recursive_lambdas.out`
```text
even 10 True odd 7 True even 7 False
fact 10 = 3628800 20 = 2432902008176640000
fib 40 = 102334155 calls 79
again 102334155 calls 80
fib 45 = 1134903170 calls 91
other 55 calls 110
 7 5 3 1
```

File: `internal/wasbas/testdata/conformance/fn_compose_curry.bas`
```basic
' fn_compose_curry: functions that take and return functions: composition, currying, a pipeline array and a function-typed field
Function Compose(f As Function(Integer) As Integer, g As Function(Integer) As Integer) As Function(Integer) As Integer
    Return Function(x) g(f(x))
End Function
Function Adder(a As Integer) As Function(Integer) As Integer
    Return Function(y) y + a
End Function
Function Twice(h As Function(Integer) As Integer) As Function(Integer) As Integer
    Return Compose(h, h)
End Function
Function Digits(a As Integer) As Function(Integer) As Function(Integer) As Integer
    Return Function(b) Function(c As Integer) a * 100 + b * 10 + c
End Function
Class Scorer
    Public Rule As Function(Integer) As Integer
    Function Score(n As Integer) As Integer
        Dim r As Function(Integer) As Integer = Rule
        If r Is Nothing Then Return n
        Return r(n)
    End Function
End Class
Dim inc As Function(Integer) As Integer = Adder(1)
Dim dbl As Function(Integer) As Integer = Function(v) v * 2
Dim first As Function(Integer) As Integer = Compose(inc, dbl)
Dim second As Function(Integer) As Integer = Compose(dbl, inc)
Dim nine As Function(Integer) As Integer = Twice(Adder(9))
Print first(6) & " " & second(6) & " " & nine(0)
Dim seven As Function(Integer) As Function(Integer) As Integer = Digits(7)
Dim sevenFour As Function(Integer) As Integer = seven(4)
Dim sevenFive As Function(Integer) As Integer = seven(5)
Print sevenFour(2) & " " & sevenFour(9) & " " & sevenFive(0)
Dim steps() As Function(Integer) As Integer = {inc, dbl, Adder(-4), Function(w) w \ 2}
Dim num As Integer = 6
Dim trace As String = "pipeline " & num
For Each st As Function(Integer) As Integer In steps
    num = st(num)
    trace &= " " & num
Next
Print trace & " (" & (UBound(steps) + 1) & " steps)"
Dim folded As Function(Integer) As Integer = steps(0)
Dim i As Integer
For i = 1 To UBound(steps)
    folded = Compose(folded, steps(i))
Next
Print "folded " & folded(6) & " " & folded(0)
Dim sc As New Scorer()
Print "plain " & sc.Score(9)
sc.Rule = Function(q) q * q
Print "squares " & sc.Score(4)
sc.Rule = inc
Print "plus one " & sc.Score(8)
Print "same rule " & (sc.Rule Is inc) & " " & (sc.Rule Is dbl)
Dim fresh As Function(Integer) As Integer = Adder(1)
Print "fresh " & (fresh Is inc) & " " & fresh(1)
```

How the output follows:
- **Compose.** `Compose(f, g)(x)` is `g(f(x))`. So `first(6)` = (6 + 1) · 2 = 14 and `second(6)` = 6 · 2 + 1 = 13. `Twice(Adder(9))(0)` = 9 + 9 = 18.
- **Digits.** `Digits(7)(4)(c)` = 740 + c, which gives 742 and 749. `Digits(7)(5)(0)` = 750.
- **Pipeline.** From 6: +1 → 7, ·2 → 14, −4 → 10, `\ 2` → 5. The array has 4 elements.
- **Folded.** It composes the same four steps left to right: `folded(6)` = 5. From 0: 1, 2, −2, and `−2 \ 2` = −1 (integer division truncates toward zero).
- **Scorer.** A Nothing rule returns n (9). The squaring rule gives 16; `inc` gives 9.
- **Is.** `Is` compares closure identity. `sc.Rule` holds the same value as `inc` (True), not `dbl` (False). A fresh `Adder(1)` is a different closure (False), though `fresh(1)` = 2.

File: `internal/wasbas/testdata/conformance/fn_compose_curry.out`
```text
14 13 18
742 749 750
pipeline 6 7 14 10 5 (4 steps)
folded 5 -1
plain 9
squares 16
plus one 9
same rule True False
fresh False 2
```

File: `internal/wasbas/testdata/conformance/fn_overload_classes.bas`
```basic
' fn_overload_classes: overloads pick the most specific class or interface parameter; named and optional arguments filter the candidates
Interface ITagged
    Function Tag() As String
End Interface
Class Token
    Overridable Function Text() As String
        Return "?"
    End Function
End Class
Class Word
    Inherits Token
    Implements ITagged
    Private s As String
    Sub New(w As String)
        s = w
    End Sub
    Overrides Function Text() As String
        Return s
    End Function
    Function Tag() As String
        Return "#" & s
    End Function
End Class
Class Keyword
    Inherits Word
    Sub New(w As String)
        MyBase.New(w)
    End Sub
    Overrides Function Text() As String
        Return "kw:" & MyBase.Text()
    End Function
End Class
Class Judge
    Function Rate(t As Token, Optional bonus As Integer = 0) As Integer
        Return Len(t.Text()) + bonus
    End Function
    Function Rate(w As Word, Optional bonus As Integer = 0, Optional scale As Integer = 1) As Integer
        Return (100 + bonus) * scale + Len(w.Tag()) - 2
    End Function
End Class
Class Pairing
    Public Shape As String
    Sub New(a As Token, b As Token)
        Shape = "tt " & a.Text() & b.Text()
    End Sub
    Sub New(a As Word, b As Token)
        Shape = "wt " & a.Text() & b.Text()
    End Sub
End Class
Function Kind(t As Token) As String
    Return "token:" & t.Text()
End Function
Function Kind(w As Word) As String
    Return "word:" & w.Text()
End Function
Function Kind(g As ITagged) As String
    Return "tagged:" & g.Tag()
End Function
Dim asToken As Token = New Word("up")
Dim asTag As ITagged = New Word("go")
Print Kind(New Token())
Print Kind(New Word("hi"))
Print Kind(asToken)
Print Kind(asTag)
Print Kind(New Keyword("if"))
Dim j As New Judge()
Print j.Rate(New Token()) & " " & j.Rate(New Word("a"), 3) & " " & j.Rate(New Keyword("b"), scale:=4)
Print j.Rate(New Word("c"), bonus:=9) & " " & j.Rate(t:=New Word("d"))
Dim p1 As New Pairing(New Word("a"), New Word("b"))
Dim p2 As New Pairing(New Token(), New Word("z"))
Dim p3 As New Pairing(New Keyword("k"), New Token())
Print p1.Shape & " " & p2.Shape & " " & p3.Shape
```

How the output follows (P4a-17: exact first, then the most specific by widening; P4a-18: named arguments filter):
- **`Kind`.**
  - A `Token` fits only `Kind(Token)`.
  - A `Word` matches `Kind(Word)` exactly.
  - The static types decide for the variables: `asToken` → Token (its virtual `Text` gives `up`), and `asTag` → ITagged.
  - A `Keyword` fits all three overloads. `Word` widens to both `Token` and `ITagged`, so it is the most specific: `word:` plus `Keyword.Text` = `kw:if`.
- **`Rate`.**
  - `New Token()`: Len("?") + 0 = 1.
  - `New Word("a"), 3`: the `Word` overload is exact, giving (100 + 3) · 1 + Len("#a") − 2 = 103.
  - `scale:=4` exists only on the `Word` overload: (100 + 0) · 4 + Len("#b") − 2 = 400. `Tag` uses the private `s`, not `Text`.
  - `bonus:=9`: both overloads fit, `Word` is more specific, so 109.
  - `t:=` exists only on the `Token` overload: Len("d") = 1.
- **`Pairing`.**
  - (Word, Word) prefers (Word, Token) over (Token, Token): `wt ab`.
  - (Token, Word) fits only (Token, Token): `tt ?z`.
  - (Keyword, Token) prefers (Word, Token): `wt kw:k?`.

File: `internal/wasbas/testdata/conformance/fn_overload_classes.out`
```text
token:?
word:hi
token:up
tagged:#go
word:kw:if
1 103 400
109 1
wt ab tt ?z wt kw:k?
```

File: `internal/wasbas/testdata/conformance/fn_callbacks.bas`
```basic
' fn_callbacks: Sub-typed fields, parameters, results and List items hold callbacks; a Nothing callback is skipped
Dim presses As Integer
Class Button
    Public Caption As String
    Public OnPress As Sub(String)
    Sub New(c As String)
        Caption = c
    End Sub
    Sub Press()
        Dim act As Sub(String) = OnPress
        If act Is Nothing Then
            Print Caption & " does nothing"
        Else
            act(Caption)
        End If
    End Sub
End Class
Function Logger(prefix As String) As Sub(String)
    Return Sub(msg) Print prefix & msg
End Function
Function Counter(start As Integer) As Sub()
    Dim n As Integer = start
    Return Sub()
               n += 1
               Print "tick " & n
           End Sub
End Function
Sub Repeat(times As Integer, act As Sub(Integer))
    Dim i As Integer
    For i = 1 To times
        act(i)
    Next
End Sub
Dim btnGo As New Button("go")
btnGo.OnPress = Logger("log: ")
btnGo.Press()
btnGo.OnPress = Sub(s) Print UCase(s) & "!"
btnGo.Press()
Dim btnOk As New Button("ok")
btnOk.OnPress = Sub(t)
                    presses += 1
                    Print "pressed " & presses & " (" & t & ")"
                End Sub
Dim btnCancel As New Button("cancel")
Dim pads() As Button = {btnOk, btnCancel, btnOk}
For Each pad As Button In pads
    pad.Press()
Next
btnCancel.OnPress = Logger("[")
btnCancel.Press()
btnOk.OnPress = Nothing
btnOk.Press()
Dim tickA As Sub() = Counter(10)
Dim tickB As Sub() = Counter(0)
tickA()
tickA()
tickB()
tickA()
Dim collected As String
Dim gather As Sub(Integer) = Sub(k) collected &= k & ","
Repeat(3, gather)
Print "collected " & collected
Dim handlers As New List(Of Sub(String))
handlers.Add(Logger("> "))
handlers.Add(btnGo.OnPress)
Dim bump As Sub(String) = Sub(s3) presses += 1
handlers.Add(bump)
For Each hd As Sub(String) In handlers
    hd("all")
Next
Print "handlers " & handlers.Count & " pressed " & presses
```

How the output follows:
- **`btnGo`.** It logs `log: go`, then prints `GO!` after its callback is replaced.
- **The pads array** (ok, cancel, ok). `ok` counts presses 1 and 2. `cancel` has a Nothing callback.
- **Callback changes.** `cancel` then gets a `[` logger, and `ok` is reset to Nothing.
- **Counters.** Each `Counter` closure owns its own `n` cell: A goes 11, 12; B goes 1; then A goes 13.
- **Repeat.** It passes 1, 2, 3 to `gather`.
- **Handlers.** The list holds a logger, `btnGo`'s current callback (the `UCase` one) and `bump`. Running them prints `> all` and `ALL!` and makes `presses` 3.

File: `internal/wasbas/testdata/conformance/fn_callbacks.out`
```text
log: go
GO!
pressed 1 (ok)
cancel does nothing
pressed 2 (ok)
[cancel
ok does nothing
tick 11
tick 12
tick 1
tick 13
collected 1,2,3,
> all
ALL!
handlers 3 pressed 3
```

- [ ] **Step 6: Add the nine `gen_` programs**

File: `internal/wasbas/testdata/conformance/gen_list_nested.bas`
```basic
' gen_list_nested: a List of Lists builds Pascal's triangle; the inner lists are shared references
Function NextRow(above As List(Of Long)) As List(Of Long)
    Dim rw As New List(Of Long)
    Dim i As Integer
    rw.Add(1)
    For i = 1 To above.Count - 1
        rw.Add(above(i - 1) + above(i))
    Next
    rw.Add(1)
    Return rw
End Function
Function Shown(xs As List(Of Long)) As String
    Dim s As String = "row"
    For Each x As Long In xs
        s &= " " & x
    Next
    Return s
End Function
Dim rows As New List(Of List(Of Long))
Dim seed As New List(Of Long)
seed.Add(1)
rows.Add(seed)
Dim r As Integer
For r = 1 To 9
    rows.Add(NextRow(rows(r - 1)))
Next
For r = 0 To 4
    Print Shown(rows(r))
Next
Dim ninth As List(Of Long) = rows(9)
Dim total As Long
For Each v As Long In ninth
    total += v
Next
Print "row 9: " & ninth(4) & " sum " & total & " rows " & rows.Count
Dim again As List(Of Long) = rows(2)
again(1) = 7
Dim same As List(Of Long) = rows(2)
Print "alias " & same(1) & " " & (same Is again) & " " & same.Count
Dim extra As New List(Of Long)
extra.Add(11)
rows.Insert(0, extra)
Print "inserted " & rows.Count & " " & rows.IndexOf(extra) & " " & rows.IndexOf(again)
Dim gone As Boolean = rows.Remove(again)
Dim head As List(Of Long) = rows(0)
Print "removed " & gone & " left " & rows.Count & " head " & head(0)
rows.RemoveAt(0)
Print "contains " & rows.Contains(extra) & " " & rows.Contains(seed) & " first " & Shown(rows(0))
```

How the output follows:
- **Rows.** Rows 0–4 are the first five rows of Pascal's triangle. Row 9 is 1 9 36 84 126 126 84 36 9 1: element 4 is 126, the sum is 2⁹ = 512, and there are 10 rows.
- **Alias.** `again` and `same` both refer to row 2, so writing `again(1)` = 7 shows through `same`. Rows 3+ were computed earlier and do not change.
- **Insert.** `extra` goes in at index 0, which moves row 2 to index 3; there are now 11 rows. `IndexOf` on a list of objects compares identity (`__Equals` uses `Is`).
- **Remove.** Removing row 2 leaves 10 rows with `extra` (11) at the head. `RemoveAt(0)` drops `extra`, so `seed` (`row 1`) is first.

File: `internal/wasbas/testdata/conformance/gen_list_nested.out`
```text
row 1
row 1 1
row 1 2 1
row 1 3 3 1
row 1 4 6 4 1
row 9: 126 sum 512 rows 10
alias 7 True 3
inserted 11 0 3
removed True left 10 head 11
contains False True first row 1
```

File: `internal/wasbas/testdata/conformance/gen_map_grouping.bas`
```basic
' gen_map_grouping: a Map of Lists groups words by first letter and a counting Map is ranked with a stable sort
Function SplitWords(s As String) As List(Of String)
    Dim res As New List(Of String)
    Dim start As Integer = 1
    Dim p As Integer = InStr(start, s, " ")
    Do While p > 0
        res.Add(Mid(s, start, p - start))
        start = p + 1
        p = InStr(start, s, " ")
    Loop
    res.Add(Mid(s, start))
    Return res
End Function
Function Joined(xs As List(Of String)) As String
    Dim s As String
    For Each x As String In xs
        s &= " " & x
    Next
    Return s
End Function
Dim words As List(Of String) = SplitWords("the cat and the dog saw a bird and the cat")
Dim byFirst As New Map(Of String, List(Of String))
Dim counts As New Map(Of String, Integer)
Dim initial As String
Dim grp As List(Of String)
For Each w As String In words
    initial = Left(w, 1)
    If Not byFirst.ContainsKey(initial) Then byFirst(initial) = New List(Of String)()
    grp = byFirst(initial)
    grp.Add(w)
    counts(w) = counts.GetOrDefault(w, 0) + 1
Next
Print "words " & words.Count
For Each k As String In byFirst.Keys()
    Print k & ":" & Joined(byFirst(k))
Next
Print "groups " & byFirst.Count
Dim ranked As List(Of String) = counts.Keys()
ranked.Sort(Function(p, q) counts(q) - counts(p))
Dim listing As String = "ranked"
For Each rk As String In ranked
    listing &= " " & rk & "=" & counts(rk)
Next
Print listing
Print counts.ContainsKey("cat") & " " & counts.GetOrDefault("cow", 0) & " " & byFirst.Count
Dim ones As Integer = ranked.RemoveAll(Function(z) counts(z) = 1)
Dim cut As Boolean = counts.Remove("and")
Print "ones " & ones & " left " & ranked.Count & " " & ranked(0) & " " & ranked(1) & " " & cut & " " & counts.Count
counts("and") = 9
Print "keys" & Joined(counts.Keys())
```

How the output follows (Map keeps insertion order, Part 0 §7.2):
- **Groups.** The words, in order, are: the, cat, and, the, dog, saw, a, bird, and, the, cat (11). First letters appear in the order t, c, a, d, s, b. The `a` group collects and(3rd), a(7th) and and(9th).
- **Ranking.** The counts in insertion order are the 3, cat 2, and 2, dog 1, saw 1, a 1, bird 1. The sort is descending and stable, so ties keep that order.
- **RemoveAll.** It drops the four words that occur once, which leaves the, cat, and.
- **Remove and re-add.** `Remove("and")` leaves 6 keys. Setting `and` again appends it at the end: `Remove` only clears the entry's live flag, and `Item` Set appends a new entry.

File: `internal/wasbas/testdata/conformance/gen_map_grouping.out`
```text
words 11
t: the the the
c: cat cat
a: and a and
d: dog
s: saw
b: bird
groups 6
ranked the=3 cat=2 and=2 dog=1 saw=1 a=1 bird=1
True 0 6
ones 4 left 3 the cat True 6
keys the cat dog saw a bird and
```

File: `internal/wasbas/testdata/conformance/gen_queue_bfs.bas`
```basic
' gen_queue_bfs: breadth-first search over a text maze with Queue, Map and Stack
Const COLS = 8
Dim maze() As String = {"S..#....", ".#.#.##.", ".#...#..", "...#.#E#"}
Function CellAt(r As Integer, c As Integer) As String
    If r < 0 OrElse r > UBound(maze) OrElse c < 0 OrElse c >= COLS Then Return "#"
    Return Mid(maze(r), c + 1, 1)
End Function
Dim dr() As Integer = {0, 1, 0, -1}
Dim dc() As Integer = {1, 0, -1, 0}
Dim moveName() As String = {"R", "D", "L", "U"}
Dim dist As New Map(Of Integer, Integer)
Dim parent As New Map(Of Integer, Integer)
Dim todo As New Queue(Of Integer)
Dim goal As Integer = -1
Dim far As Integer
Dim cur As Integer
Dim d As Integer
Dim nb As Integer
dist(0) = 0
todo.Enqueue(0)
Do While todo.Count > 0
    cur = todo.Dequeue()
    If CellAt(cur \ COLS, cur Mod COLS) = "E" Then goal = cur
    For d = 0 To 3
        nb = cur + dr(d) * COLS + dc(d)
        If CellAt(cur \ COLS + dr(d), cur Mod COLS + dc(d)) <> "#" AndAlso Not dist.ContainsKey(nb) Then
            dist(nb) = dist(cur) + 1
            parent(nb) = cur
            todo.Enqueue(nb)
            If dist(nb) > far Then far = dist(nb)
        End If
    Next
Loop
Print "reached " & dist.Count & " cells, goal at " & dist(goal) & ", farthest " & far
Dim back As New Stack(Of Integer)
Dim walk As Integer = goal
Do While walk <> 0
    back.Push(walk)
    walk = parent(walk)
Loop
Dim path As String
Dim prev As Integer
Dim stepTo As Integer
Do While back.Count > 0
    stepTo = back.Pop()
    For d = 0 To 3
        If stepTo - prev = dr(d) * COLS + dc(d) Then path &= moveName(d)
    Next
    prev = stepTo
Loop
Print "path " & path & " (" & Len(path) & " steps)"
Print "stack empty " & back.Count & ", queue empty " & todo.Count
Print "wall " & dist.ContainsKey(3) & ", nook " & dist.GetOrDefault(28, -1)
todo.Enqueue(5)
todo.Enqueue(6)
Print "peek " & todo.Peek() & " of " & todo.Count
```

How the output follows. Cells are numbered row·8 + col. The walls are (0,3), (1,1), (1,3), (1,5), (1,6), (2,1), (2,5), (3,3), (3,5) and (3,7). The BFS visits neighbours in the order right, down, left, up.
- **Reach.** All 22 open cells are reached. The goal E at (3,6) = 30 can only be entered from (2,6), and the only way there runs along the top row: (0,4)…(0,7), (1,7), (2,7), (2,6).
- **Distances.** (0,4) is reached from (1,4) at distance 8. So E is at 15, and nothing is farther.
- **Path.** Following the parents from the goal gives (0,0) R R D D R R U U R R R D D L D: 15 moves.
- **Leftovers.** Both containers are empty at the end. Cell 3 is a wall, and cell 28 = (3,4) is a dead end at distance 7. After two enqueues, `Peek` shows the first one (5) of 2.

File: `internal/wasbas/testdata/conformance/gen_queue_bfs.out`
```text
reached 22 cells, goal at 15, farthest 15
path RRDDRRUURRRDDLD (15 steps)
stack empty 0, queue empty 0
wall False, nook 7
peek 5 of 2
```

File: `internal/wasbas/testdata/conformance/gen_stack_rpn.bas`
```basic
' gen_stack_rpn: Stack(Of Double) evaluates postfix, Stack(Of String) checks brackets and a Stack of TYPE values undoes moves
Function Rpn(expr As String) As Double
    Dim vals As New Stack(Of Double)
    Dim src As String = expr & " "
    Dim tok As String
    Dim i As Integer
    Dim a As Double
    Dim b As Double
    For i = 1 To Len(src)
        If Mid(src, i, 1) <> " " Then
            tok &= Mid(src, i, 1)
        ElseIf tok <> "" Then
            If InStr("+-*/", tok) > 0 Then
                b = vals.Pop()
                a = vals.Pop()
                If tok = "+" Then vals.Push(a + b)
                If tok = "-" Then vals.Push(a - b)
                If tok = "*" Then vals.Push(a * b)
                If tok = "/" Then vals.Push(a / b)
            Else
                vals.Push(Val(tok))
            End If
            tok = ""
        End If
    Next
    Return vals.Pop()
End Function
Function Balanced(s As String) As Boolean
    Dim pending As New Stack(Of String)
    Dim i As Integer
    Dim ch As String
    For i = 1 To Len(s)
        ch = Mid(s, i, 1)
        If InStr("([{", ch) > 0 Then
            pending.Push(ch)
        ElseIf InStr(")]}", ch) > 0 Then
            If pending.Count = 0 Then Return False
            If InStr("([{", pending.Pop()) <> InStr(")]}", ch) Then Return False
        End If
    Next
    Return pending.Count = 0
End Function
Type Cursor
    Row As Integer
    Col As Integer
End Type
Print "rpn " & Rpn("3 4 + 2 *") & " " & Rpn("5 1 2 + 4 * + 4 +") & " " & Rpn("7 2 /") & " " & Rpn("10")
Print "brackets " & Balanced("(a[b]{c})") & " " & Balanced("(]") & " " & Balanced("((") & " " & Balanced(")") & " " & Balanced("")
Dim undo As New Stack(Of Cursor)
Dim cs As Cursor
Dim m As Integer
For m = 1 To 4
    undo.Push(cs)
    cs.Row += m
    cs.Col += m * 2
Next
Print "at " & cs.Row & "," & cs.Col & " saved " & undo.Count
cs = undo.Pop()
Dim top As Cursor = undo.Peek()
Print "undone " & cs.Row & "," & cs.Col & " top " & top.Row & " left " & undo.Count
```

How the output follows:
- **RPN.**
  - (3 + 4) · 2 = 14.
  - 5, (1 + 2) · 4 → 17, + 4 → 21.
  - 7 / 2 = 3.5.
  - A lone `10` is pushed and popped.
- **Brackets.**
  - `(a[b]{c})` closes every bracket in order.
  - `(]` closes the wrong kind.
  - `((` leaves 2 open.
  - `)` closes with nothing open.
  - `""` is balanced.
- **Undo stack.** A TYPE is a value, so each `Push` stores a copy: (0,0), (1,2), (3,6), (6,12). The cursor ends at (10,20). `Pop` returns (6,12), `Peek` shows (3,6), and 3 remain.

File: `internal/wasbas/testdata/conformance/gen_stack_rpn.out`
```text
rpn 14 21 3.5 10
brackets True False False False True
at 10,20 saved 4
undone 6,12 top 3 left 3
```

File: `internal/wasbas/testdata/conformance/gen_user_collection.bas`
```basic
' gen_user_collection: a user generic class with a Default property is walked by For Each and passed to a generic function
Class Ring(Of T)
    Private slots() As T
    Private head As Integer
    Private used As Integer
    Sub New(size As Integer)
        ReDim slots(size - 1)
    End Sub
    Sub Push(x As T)
        slots((head + used) Mod (UBound(slots) + 1)) = x
        If used <= UBound(slots) Then
            used += 1
        Else
            head = (head + 1) Mod (UBound(slots) + 1)
        End If
    End Sub
    ReadOnly Property Count As Integer
        Get
            Return used
        End Get
    End Property
    Default Property Item(i As Integer) As T
        Get
            Return slots((head + i) Mod (UBound(slots) + 1))
        End Get
        Set(value As T)
            slots((head + i) Mod (UBound(slots) + 1)) = value
        End Set
    End Property
End Class
Class Note
    Public Text As String
    Sub New(t As String)
        Text = t
    End Sub
End Class
Function Joined(Of T)(r As Ring(Of T)) As String
    Dim s As String
    For Each x As T In r
        s &= "[" & x & "]"
    Next
    Return s
End Function
Dim nums As New Ring(Of Integer)(3)
Dim k As Integer
For k = 1 To 5
    nums.Push(k)
Next
Print Joined(Of Integer)(nums) & " count " & nums.Count
nums(0) = 30
nums(1) += 10
Print Joined(Of Integer)(nums) & " first " & nums(0) & " via Item " & nums.Item(2)
Dim tags As New Ring(Of String)(2)
tags.Push("w")
tags.Push("x")
tags.Push("y")
Print Joined(Of String)(tags) & " " & tags.Count & " " & tags(1)
Dim notes As New Ring(Of Note)(2)
notes.Push(New Note("a"))
notes.Push(New Note("b"))
notes.Push(New Note("c"))
Dim letters As String
For Each nt As Note In notes
    letters &= nt.Text
Next
Print "notes " & letters & " count " & notes.Count
Dim one As Note
For k = 0 To notes.Count - 1
    one = notes(k)
    one.Text = UCase(one.Text)
Next
Print "upper " & notes(0).Text & " " & notes(1).Text
```

How the output follows. A full ring overwrites its oldest slot and moves `head` on. `For Each` walks `Item(0 … Count−1)` (P4a-21). `Joined`'s parameter is `Ring(Of T)`, not `T` or `T()`, so T cannot be inferred and every call gives `(Of …)`.
- **Integer ring** (size 3).
  - Pushing 1–5 leaves the slots [4, 5, 3] with `head` = 2, so the items are 3 4 5.
  - `nums(0) = 30` writes slot 2. `nums(1) += 10` reads 4 and writes 14 to slot 0.
  - The items are now 30 14 5, and `Item(2)` = 5.
- **String ring** (size 2). After w, x, y the items are x y.
- **Note ring** (size 2). After a, b, c the items are b c. The loop upper-cases the shared objects through the Default property.

File: `internal/wasbas/testdata/conformance/gen_user_collection.out`
```text
[3][4][5] count 3
[30][14][5] first 30 via Item 5
[x][y] 2 y
notes bc count 2
upper B C
```

File: `internal/wasbas/testdata/conformance/gen_generic_sort.bas`
```basic
' gen_generic_sort: generic procedures sort, search and reverse arrays; T is inferred from T() and T parameters or given with Of
Sub SortArr(Of T)(xs() As T)
    Dim i As Integer
    Dim j As Integer
    Dim cur As T
    For i = 1 To UBound(xs)
        cur = xs(i)
        j = i - 1
        Do While j >= 0 AndAlso xs(j) > cur
            xs(j + 1) = xs(j)
            j -= 1
        Loop
        xs(j + 1) = cur
    Next
End Sub
Function Search(Of T)(xs() As T, want As T) As Integer
    Dim lo As Integer
    Dim hi As Integer = UBound(xs)
    Dim md As Integer
    Do While lo <= hi
        md = (lo + hi) \ 2
        If xs(md) = want Then Return md
        If xs(md) < want Then
            lo = md + 1
        Else
            hi = md - 1
        End If
    Loop
    Return -1
End Function
Function Reversed(Of T)(xs() As T) As T()
    Dim res() As T
    Dim i As Integer
    If UBound(xs) < 0 Then Return res
    ReDim res(UBound(xs))
    For i = 0 To UBound(xs)
        res(i) = xs(UBound(xs) - i)
    Next
    Return res
End Function
Function Shown(Of T)(xs() As T) As String
    Dim s As String
    For Each x As T In xs
        s &= " " & x
    Next
    Return s
End Function
Dim ints() As Integer = {42, 7, 19, 3, 25, 7}
SortArr(ints)
Print "ints" & Shown(ints) & " find 19 at " & Search(ints, 19) & ", 8 at " & Search(ints, 8)
Dim strs() As String = {"pear", "fig", "apple", "banana"}
SortArr(strs)
Print "strs" & Shown(strs) & " find fig at " & Search(strs, "fig")
Dim dbls() As Double = {2.5, -1, 0.25}
SortArr(dbls)
Dim back() As Double = Reversed(dbls)
Print "dbls" & Shown(dbls) & " reversed" & Shown(back) & " at " & Search(dbls, 2.5)
Dim pair() As Double = {1.5, 3}
Print "widen " & Search(pair, 3) & " " & Search(Of Double)(pair, 1.5)
Dim rs() As String = Reversed(strs)
Print "reversed strs " & rs(0) & " " & UBound(rs)
Dim blank() As Integer
Dim blank2() As Integer = Reversed(blank)
SortArr(blank)
Print "empty " & UBound(blank2) & " " & Search(blank, 5)
```

How the output follows:
- **Ints.** Insertion sort gives 3 7 7 19 25 42.
  - Searching 19: lo 0, hi 5 → md 2 (7 < 19) → lo 3 → md 4 (25 > 19) → hi 3 → md 3 hits.
  - Searching 8: md 2 → lo 3, md 4 → hi 3, md 3 (19 > 8) → hi 2 < lo, so −1.
- **Strings.** They sort to apple banana fig pear. `fig`: md 1 (banana < fig) → lo 2 → md 2 hits.
- **Doubles.** They sort to −1 0.25 2.5; reversed, 2.5 0.25 −1. Searching 2.5: md 1 → lo 2 → md 2 hits.
- **Widening.** `Search(pair, 3)` infers Double, the widest of Double() and Integer (P4a-9): md 0 (1.5 < 3) → md 1 hits. The explicit `(Of Double)` call finds 1.5 at 0.
- **Reversed strings.** pear comes first, and the upper bound is 3.
- **Empty array.** `UBound` is −1, `Reversed` returns an empty array, and the search loop never runs.

File: `internal/wasbas/testdata/conformance/gen_generic_sort.out`
```text
ints 3 7 7 19 25 42 find 19 at 3, 8 at -1
strs apple banana fig pear find fig at 2
dbls -1 0.25 2.5 reversed 2.5 0.25 -1 at 2
widen 1 0
reversed strs pear 3
empty -1 -1
```

File: `internal/wasbas/testdata/conformance/gen_vec_motion.bas`
```basic
' gen_vec_motion: Vec2 operators move bodies kept in Lists, with bounces, a sort by X and the vector helpers
Function Fmt(w As Vec2) As String
    Return w.X & "," & w.Y
End Function
Dim place As New List(Of Vec2)
Dim speed As New List(Of Vec2)
place.Add(Vec2(0, 0))
speed.Add(Vec2(1, 1))
place.Add(Vec2(4, 0))
speed.Add(Vec2(1, 2))
place.Add(Vec2(2, 3))
speed.Add(Vec2(0.75, 0))
Dim gravity As Vec2 = Vec2(0, -0.5)
Dim bounces As Integer
Dim tick As Integer
Dim i As Integer
Dim p As Vec2
Dim v As Vec2
For tick = 1 To 4
    For i = 0 To place.Count - 1
        v = speed(i) + gravity
        p = place(i) + v
        If p.Y < 0 Then
            p.Y = 0
            v = Vec2(v.X, -v.Y)
            bounces += 1
        End If
        place(i) = p
        speed(i) = v
    Next
Next
Print "places " & Fmt(place(0)) & " " & Fmt(place(1)) & " " & Fmt(place(2))
Dim total As Vec2
For Each pv As Vec2 In place
    total += pv
Next
Print "sum " & Fmt(total) & " quarter " & Fmt(total / 4)
Dim best As Integer
Dim bestLen As Double
For i = 0 To speed.Count - 1
    v = speed(i)
    If v.Length() > bestLen Then
        best = i
        bestLen = v.Length()
    End If
Next
Print "fastest " & best & ", bounced " & bounces & ", rest " & Fmt(speed(1))
place.Sort(Function(a, b) Sgn(a.X - b.X))
Dim xs As String
For Each q As Vec2 In place
    xs &= " " & q.X
Next
Print "by x" & xs
Dim trip As Vec2 = Vec2(3, 4)
Dim unit As Vec2 = trip.Normalized()
Dim zero As Vec2
Dim still As Vec2 = zero.Normalized()
Print "trip len " & trip.Length() & " unit " & Fmt(unit) & " twice " & Fmt(2 * unit) & " dot " & trip.Dot(Vec2(2, -1))
Print "neg " & Fmt(-trip) & " diff " & Fmt(trip - Vec2(1, 1)) & " " & (trip = Vec2(3, 4)) & " " & (trip <> unit) & " still " & still.Length()
```

How the output follows. Every value is an exact binary fraction.
- **Body 0** (p (0,0), v (1,1)):
  - v (1,0.5) → p (1,0.5);
  - v (1,0) → p (2,0.5);
  - v (1,−0.5) → p (3,0);
  - v (1,−1) → p (4,−1), which bounces to p (4,0) with v (1,1).
- **Body 1** (p (4,0), v (1,2)): v (1,1.5) → p (5,1.5); v (1,1) → p (6,2.5); v (1,0.5) → p (7,3); v (1,0) → p (8,3).
- **Body 2** (p (2,3), v (0.75,0)):
  - v (0.75,−0.5) → p (2.75,2.5);
  - v (0.75,−1) → p (3.5,1.5);
  - v (0.75,−1.5) → p (4.25,0);
  - v (0.75,−2) → p (5,−2), which bounces to p (5,0) with v (0.75,2).
- **Totals.** The sum is (17,3) and a quarter of it is (4.25,0.75). The speed lengths are √2, 1 and √4.5625, so index 2 is the fastest. There were 2 bounces.
- **Sort.** Sorting by X gives 4 5 8.
- **Helpers.**
  - (3,4) has length 5. Normalized it is (3/5, 4/5), which prints as 0.6 and 0.8. Doubling is exact: 1.2 and 1.6.
  - The dot product with (2,−1) is 2.
  - Unary minus gives (−3,−4), and (3,4) − (1,1) = (2,3).
  - `=` and `<>` both give True. The zero vector normalizes to zero (length 0).

File: `internal/wasbas/testdata/conformance/gen_vec_motion.out`
```text
places 4,0 8,3 5,0
sum 17,3 quarter 4.25,0.75
fastest 2, bounced 2, rest 1,0
by x 4 5 8
trip len 5 unit 0.6,0.8 twice 1.2,1.6 dot 2
neg -3,-4 diff 2,3 True True still 0
```

File: `internal/wasbas/testdata/conformance/gen_set_algebra.bas`
```basic
' gen_set_algebra: Set(Of T) union, intersection, difference and xor through a predicate, with enum and string members
Enum Tint
    Red
    Green
    Blue
End Enum
Dim dupes As Integer
Function MakeSet(xs() As Integer) As Set(Of Integer)
    Dim s As New Set(Of Integer)
    For Each x As Integer In xs
        If Not s.Add(x) Then dupes += 1
    Next
    Return s
End Function
Function Combine(a As Set(Of Integer), b As Set(Of Integer), keep As Function(Boolean, Boolean) As Boolean) As Set(Of Integer)
    Dim res As New Set(Of Integer)
    Dim added As Boolean
    For Each x As Integer In a.ToList()
        If keep(True, b.Contains(x)) Then added = res.Add(x)
    Next
    For Each y As Integer In b.ToList()
        If keep(a.Contains(y), True) Then added = res.Add(y)
    Next
    Return res
End Function
Function Listed(s As Set(Of Integer)) As String
    Dim items As List(Of Integer) = s.ToList()
    Dim res As String = "{"
    Dim i As Integer
    items.Sort(Function(p, q) p - q)
    For i = 0 To items.Count - 1
        If i > 0 Then res &= " "
        res &= items(i)
    Next
    Return res & "}"
End Function
Dim sa As Set(Of Integer) = MakeSet({1, 2, 3, 4, 5, 2})
Dim sb As Set(Of Integer) = MakeSet({4, 5, 6, 7, 7})
Print "sizes " & sa.Count & " " & sb.Count & " dupes " & dupes
Dim both As Set(Of Integer) = Combine(sa, sb, Function(inA, inB) inA AndAlso inB)
Dim either As Set(Of Integer) = Combine(sa, sb, Function(inA, inB) inA OrElse inB)
Dim onlyA As Set(Of Integer) = Combine(sa, sb, Function(inA, inB) inA AndAlso Not inB)
Dim odd As Set(Of Integer) = Combine(sa, sb, Function(inA, inB) inA Xor inB)
Print Listed(either) & " " & Listed(both)
Print Listed(onlyA) & " " & Listed(odd)
Dim tints As New Set(Of Tint)
Dim added2 As Boolean = tints.Add(Tint.Green)
Dim again As Boolean = tints.Add(Tint.Green)
added2 = tints.Add(Tint.Red)
Print "tints " & tints.Count & " " & Tint.Blue & " " & tints.Contains(Tint.Red) & " " & again
Dim removed As Boolean = tints.Remove(Tint.Green)
Print "removed " & removed & " " & tints.Remove(Tint.Green) & " left " & tints.Count
Dim tags As New Set(Of String)
For Each tg As String In {"a", "c", "a", "b", "c"}
    added2 = tags.Add(tg)
Next
Dim tagList As List(Of String) = tags.ToList()
Print "tags " & tagList(0) & tagList(1) & tagList(2) & " " & tags.Count & " " & tags.Contains("b")
tags.Clear()
Print "cleared " & tags.Count & " " & tags.Contains("a")
```

How the output follows:
- **Building the sets.** `sa` = {1..5}, with one duplicate (2). `sb` = {4..7}, with one duplicate (7).
- **Combine.** It keeps the members of a for which `keep(True, inB)` holds, then the members of b for which `keep(inA, True)` holds.
  - OR gives {1..7}.
  - AND gives {4 5}.
  - AND NOT gives {1 2 3}.
  - XOR gives {1 2 3} from a and {6 7} from b.
- **Enum set.** Green is added and then rejected, Red is added: 2 members. `&` shows `Tint.Blue` as 2. Green is removed once (True), then the second removal is False, which leaves 1.
- **String set.** It keeps insertion order: a, c, b.

File: `internal/wasbas/testdata/conformance/gen_set_algebra.out`
```text
sizes 5 4 dupes 2
{1 2 3 4 5 6 7} {4 5}
{1 2 3} {1 2 3 6 7}
tints 2 2 True False
removed True False left 1
tags acb 3 True
cleared 0 False
```

File: `internal/wasbas/testdata/conformance/gen_polymorphic_list.bas`
```basic
' gen_polymorphic_list: a List of a MustInherit base holds subclasses; overrides, MyBase, an interface view and recursive weights
Interface IPriced
    ReadOnly Property Price As Integer
End Interface
MustInherit Class Good
    Public Title As String
    MustOverride Function Weight() As Integer
    Overridable Function Label() As String
        Return Title & "/" & Weight()
    End Function
End Class
Class Brick
    Inherits Good
    Sub New(t As String)
        Title = t
    End Sub
    Overrides Function Weight() As Integer
        Return 3
    End Function
End Class
Class Crate
    Inherits Good
    Implements IPriced
    Public Inside As New List(Of Good)
    Sub New(t As String)
        Title = t
    End Sub
    Overrides Function Weight() As Integer
        Dim w As Integer = 1
        For Each g As Good In Inside
            w += g.Weight()
        Next
        Return w
    End Function
    Overrides Function Label() As String
        Return "[" & MyBase.Label() & " x" & Inside.Count & "]"
    End Function
    ReadOnly Property Price As Integer
        Get
            Return 5 + Inside.Count
        End Get
    End Property
End Class
Dim goods As New List(Of Good)
Dim box As New Crate("box")
box.Inside.Add(New Brick("b1"))
Dim big As New Crate("big")
big.Inside.Add(box)
big.Inside.Add(New Brick("b2"))
goods.Add(big)
goods.Add(New Brick("b3"))
goods.Add(box)
Dim shown As String
For Each gd As Good In goods
    shown &= " " & gd.Label()
Next
Print "goods" & shown
goods.Sort(Function(a, b) a.Weight() - b.Weight())
Print "sorted " & goods(0).Title & " " & goods(1).Title & " " & goods(2).Title & " box at " & goods.IndexOf(box)
Dim priced As New List(Of IPriced)
Dim pc As IPriced
For Each gd2 As Good In goods
    pc = TryCast(gd2, IPriced)
    If pc IsNot Nothing Then priced.Add(pc)
Next
Dim bill As Integer
For Each ip As IPriced In priced
    bill += ip.Price
Next
Print "priced " & priced.Count & " bill " & bill & " big at " & priced.IndexOf(big)
Dim cut As Integer = goods.RemoveAll(Function(c) TypeOf c Is Brick)
Print "removed " & cut & " left " & goods.Count & " " & goods(0).Label()
box.Inside.Add(New Brick("b4"))
Print big.Label() & " " & box.Weight()
Dim first As Good = box.Inside(0)
Print first.Label() & " " & (TypeOf first Is Brick) & " " & box.Inside.Count
```

How the output follows:
- **Weights.** box = 1 + 3 = 4, big = 1 + 4 + 3 = 8, b3 = 3. `Crate.Label` wraps `MyBase.Label()` (title/weight) with its item count.
- **Sort.** By weight: b3 (3), box (4), big (8). box is at index 1.
- **Interface view.** `TryCast` keeps the two crates in order box, big. Their prices are 6 and 7, so the bill is 13. big is at index 1 of the interface list (identity).
- **RemoveAll.** It drops b3, which leaves box first.
- **Recomputed weights.** Adding b4 to box makes box 7 and big 1 + 7 + 3 = 11. box's first item is b1, a Brick, and box now holds 2 items.

File: `internal/wasbas/testdata/conformance/gen_polymorphic_list.out`
```text
goods [big/8 x2] b3/3 [box/4 x1]
sorted b3 box big box at 1
priced 2 bill 13 big at 1
removed 1 left 2 [box/4 x1]
[big/11 x2] 7
b1/3 True 2
```

- [ ] **Step 7: Add the four `exc_` programs**

File: `internal/wasbas/testdata/conformance/exc_prelude_raises.bas`
```basic
' exc_prelude_raises: errors raised inside prelude collections are caught as RuntimeError with their numbers and messages
Dim xs As New List(Of Integer)
Dim got As Integer
xs.Add(1)
Try
    got = xs(1)
Catch e1 As RuntimeError
    Print "list " & e1.Number & ": " & e1.Message
End Try
Dim ages As New Map(Of String, Integer)
ages("ann") = 31
Try
    got = ages("bob")
Catch e2 As RuntimeError When e2.Number = 9
    Print "map " & e2.Number & " err " & Err.Number & " " & Err.Description
End Try
Dim waiting As New Queue(Of String)
Dim piles As New Stack(Of Double)
Dim word As String
Dim num As Double
Dim k As Integer
For k = 1 To 3
    Try
        Select Case k
            Case 1
                word = waiting.Dequeue()
            Case 2
                word = waiting.Peek()
            Case Else
                num = piles.Pop()
        End Select
        Print "no error " & word & num
    Catch e3 As RuntimeError
        Print "empty " & k & " -> " & e3.Number & " " & e3.Message
    End Try
Next
Try
    xs.RemoveAt(5)
Catch
    Print "catch-all " & Err.Number
End Try
Dim fin As Integer
Try
    xs.Insert(0, 7)
Catch e4 As RuntimeError
    Print "not reached " & e4.Number
Finally
    fin += 1
End Try
Print "finally count " & fin & " items " & xs.Count
Try
    Try
        got = xs(10)
    Finally
        Print "inner finally"
    End Try
Catch e5 As RuntimeError
    Print "outer " & e5.Message
End Try
Print "err " & Err.Number & " " & Err.Description & " got " & got
```

How the output follows (P4a-24: collection index errors and a missing `Map` key give 9; an empty `Queue`/`Stack` gives 5; messages come from `diag.RuntimeMessage`):
- **Item reads.** `xs(1)` on a one-item list raises 9, and so does `ages("bob")`. In the second case the `When` filter matches, and `Err` holds that catch's number and message.
- **Empty containers.** `Dequeue`, `Peek` and `Pop` on empty containers each raise 5 ("Illegal function call").
- **Catch-all.** `RemoveAt(5)` raises 9 into a variable-less `Catch`.
- **Finally without an error.** `Insert(0, 7)` succeeds, so only `Finally` runs and the list has 2 items.
- **Nested Try.** The inner `Try` has only `Finally`, so it prints before the outer `Catch` receives error 9.
- **End state.** `Err` still shows the last entered catch (9). `got` was never assigned.

File: `internal/wasbas/testdata/conformance/exc_prelude_raises.out`
```text
list 9: Subscript out of range
map 9 err 9 Subscript out of range
empty 1 -> 5 Illegal function call
empty 2 -> 5 Illegal function call
empty 3 -> 5 Illegal function call
catch-all 9
finally count 1 items 2
inner finally
outer Subscript out of range
err 9 Subscript out of range got 0
```

File: `internal/wasbas/testdata/conformance/exc_dispatch_unwind.bas`
```basic
' exc_dispatch_unwind: user exceptions thrown from virtual and interface calls unwind through Finally blocks to the first matching Catch
Class AppError
    Inherits Exception
    Public Code As Integer
    Sub New(msg As String, c As Integer)
        MyBase.New(msg)
        Code = c
    End Sub
End Class
Class ParseError
    Inherits AppError
    Sub New(msg As String)
        MyBase.New("parse: " & msg, 2)
    End Sub
End Class
Interface IStep
    Function Run(n As Integer) As Integer
End Interface
Class Halver
    Implements IStep
    Overridable Function Run(n As Integer) As Integer
        If n Mod 2 = 1 Then Throw New ParseError("odd " & n)
        Return n \ 2
    End Function
End Class
Class Checked
    Inherits Halver
    Overrides Function Run(n As Integer) As Integer
        If n > 100 Then Throw New AppError("too big " & n, n \ 100)
        Try
            Return MyBase.Run(n)
        Finally
            Print "  checked " & n
        End Try
    End Function
End Class
Function Chain(s As IStep, n As Integer) As Integer
    Try
        Do While n > 1
            n = s.Run(n)
        Loop
    Finally
        Print "  chain ended at " & n
    End Try
    Return n
End Function
Sub Attempt(s As IStep, n As Integer)
    Try
        Print "result " & Chain(s, n)
    Catch pe As ParseError
        Print "parse error " & pe.Code & ": " & pe.Message
    Catch ae As AppError When ae.Code > 5
        Print "app error " & ae.Code & ": " & ae.Message
    Catch ex As Exception
        Print "other: " & ex.Message & " " & Err.Number
    End Try
End Sub
Function Guarded(s As IStep, n As Integer) As String
    Dim outcome As String = "skipped"
    Try
        If n = 0 Then Exit Try
        outcome = "half " & s.Run(n)
    Catch pe2 As ParseError
        If n > 10 Then Throw
        outcome = "caught " & n
    Finally
        Print "  guarded " & n
    End Try
    Return outcome
End Function
Attempt(New Halver(), 8)
Attempt(New Checked(), 6)
Attempt(New Checked(), 400)
Attempt(New Checked(), 900)
Print Guarded(New Halver(), 0) & ", " & Guarded(New Halver(), 4) & ", " & Guarded(New Halver(), 5)
Try
    Print Guarded(New Halver(), 11)
Catch ex2 As Exception
    Print "rethrown " & ex2.Message & " " & Err.Number
End Try
```

How the output follows (clauses are tried in order; `When` runs after the type matches; `Finally` runs on every exit; a non-runtime exception sets `Err.Number` to 1000, P4a-13):
- **Halver 8.** 8 → 4 → 2 → 1. The chain's `Finally` prints, then `result 1`.
- **Checked 6.**
  - `Run(6)` returns 3 through `Checked`'s `Finally` ("checked 6").
  - `Run(3)` reaches `Halver.Run`, which throws `ParseError("odd 3")`. `Checked`'s `Finally` prints "checked 3", then the chain's prints "chain ended at 3" (n was never reassigned).
  - The first clause catches it: code 2, message `parse: odd 3`.
- **Checked 400.** It throws `AppError` with code 4 before its `Try`, so only the chain's `Finally` prints. The `ParseError` clause does not match, and `When 4 > 5` fails, so it falls to `Exception`: `other: too big 400 1000`.
- **Checked 900.** Code 9 passes the filter: `app error 9`.
- **Guarded 0, 4, 5** (the three calls are evaluated left to right before the line prints):
  - 0 leaves through `Exit Try` (`Finally` runs) and returns "skipped";
  - 4 returns "half 2";
  - 5 catches `ParseError` and returns "caught 5".
- **Guarded 11.** The catch rethrows; `Finally` prints "guarded 11"; the outer `Catch` sees the same `ParseError` with `Err.Number` 1000.

File: `internal/wasbas/testdata/conformance/exc_dispatch_unwind.out`
```text
  chain ended at 1
result 1
  checked 6
  checked 3
  chain ended at 3
parse error 2: parse: odd 3
  chain ended at 400
other: too big 400 1000
  chain ended at 900
app error 9: too big 900
  guarded 0
  guarded 4
  guarded 5
skipped, half 2, caught 5
  guarded 11
rethrown parse: odd 11 1000
```

File: `internal/wasbas/testdata/conformance/exc_lambda_unwind.bas`
```basic
' exc_lambda_unwind: exceptions thrown inside lambdas unwind through List.Sort, RemoveAll and closure calls
Class NoEights
    Inherits Exception
    Sub New()
        MyBase.New("no eights")
    End Sub
End Class
Dim compares As Integer
Dim checks As Integer
Dim total As Integer
Dim nums As New List(Of Integer)
For Each n0 As Integer In {5, 3, 8, 1}
    nums.Add(n0)
Next
Dim cmp As Function(Integer, Integer) As Integer = Function(a, b)
                                                       compares += 1
                                                       If a = 8 OrElse b = 8 Then Throw New NoEights()
                                                       Return a - b
                                                   End Function
Try
    nums.Sort(cmp)
Catch e1 As NoEights
    Print "sort stopped: " & e1.Message & " after " & compares & " compares"
End Try
Dim order As String
For Each n1 As Integer In nums
    order &= " " & n1
Next
Print "order" & order
Dim pick As Function(Integer) As Boolean = Function(c)
                                               checks += 1
                                               If c = 8 Then Throw New Exception("hit 8")
                                               Return c < 4
                                           End Function
Try
    Print nums.RemoveAll(pick)
Catch e2 As Exception
    Print "removeall stopped at " & Mid(e2.Message, 5) & " after " & checks & " checks, count " & nums.Count
End Try
Dim missing As Function(Integer) As Integer
Try
    Print missing(1)
Catch e3 As RuntimeError
    Print "nothing " & e3.Number & " " & e3.Message
End Try
Dim tick As Sub(Integer) = Sub(t)
                               If t Mod 3 = 0 Then Throw New Exception("skip")
                               total += t
                           End Sub
Dim i As Integer
For i = 1 To 7
    Try
        tick(i)
    Catch e4 As Exception
        Print e4.Message & " tick " & i
    End Try
Next
Print "total " & total
Dim safeDiv As Function(Integer, Integer) As Integer = Function(p, q)
                                                           Try
                                                               Print "  in " & p
                                                               Return p \ q
                                                           Finally
                                                               Print "  out " & q
                                                           End Try
                                                       End Function
Try
    Print safeDiv(12, 4) + safeDiv(3, 0)
Catch e5 As RuntimeError
    Print "div " & e5.Number
End Try
```

How the output follows (the prelude sources are in C4: `List.Sort` writes into `tmp` and copies back only after a full pass; `RemoveAll` sets `cnt` only after its loop):
- **Sort.** The first pass compares (5,3), then (8,1). The second compare throws. No pass finished, so the list is still 5 3 8 1.
- **RemoveAll.** It checks 5 (kept, written back in place), then 3 (marked for removal), then 8, which throws. `cnt` was never updated, so the count stays 4.
- **Nothing callback.** Calling the Nothing function value raises 91 (P4a-16), and it is catchable.
- **tick.** It throws at 3 and 6, so the total is 1 + 2 + 4 + 5 + 7 = 19.
- **safeDiv.** `safeDiv(12, 4)` prints in/out and returns 3. `safeDiv(3, 0)` prints "in 3"; `3 \ 0` raises 11; its `Finally` prints "out 0" before the outer catch.

File: `internal/wasbas/testdata/conformance/exc_lambda_unwind.out`
```text
sort stopped: no eights after 2 compares
order 5 3 8 1
removeall stopped at 8 after 3 checks, count 4
nothing 91 Object variable not set
skip tick 3
skip tick 6
total 19
  in 12
  out 4
  in 3
  out 0
div 11
```

File: `internal/wasbas/testdata/conformance/exc_member_kinds.bas`
```basic
' exc_member_kinds: exceptions thrown from a constructor, a property setter, an operator and a Default property
Class RangeFault
    Inherits Exception
    Private top As Integer
    Sub New(t As Integer)
        top = t
    End Sub
    Overrides ReadOnly Property Message As String
        Get
            Return "outside 0.." & top
        End Get
    End Property
End Class
Class Meter
    Private lvl As Integer
    Sub New(start As Integer)
        If start < 0 Then Throw New RangeFault(99)
        lvl = start
    End Sub
    Property Level As Integer
        Get
            Return lvl
        End Get
        Set(value As Integer)
            If value > 99 Then Throw New RangeFault(99)
            lvl = value
        End Set
    End Property
    Operator +(m As Meter, n As Integer) As Meter
        Dim r As New Meter(0)
        r.Level = m.Level + n
        Return r
    End Operator
End Class
Class Slots(Of T)
    Private cells() As T
    Sub New(n As Integer)
        ReDim cells(n - 1)
    End Sub
    Default Property Item(i As Integer) As T
        Get
            If i < 0 OrElse i > UBound(cells) Then Throw New RangeFault(UBound(cells))
            Return cells(i)
        End Get
        Set(value As T)
            cells(i) = value
        End Set
    End Property
End Class
Dim mt As New Meter(5)
Dim total As Meter
Try
    mt.Level = 150
Catch f1 As RangeFault
    Print "set: " & f1.Message & " level " & mt.Level
End Try
mt.Level = 7
Try
    total = mt + 100
Catch f2 As Exception
    Print "operator: " & f2.Message & " still " & mt.Level & " " & (total Is Nothing)
End Try
Try
    total = New Meter(-1)
Catch f3 As RangeFault
    Print "ctor: " & f3.Message & " " & (total Is Nothing)
End Try
Dim sl As New Slots(Of Integer)(2)
sl(0) = 10
Try
    Print sl(2)
Catch f4 As RangeFault
    Print "item: " & f4.Message & " now " & sl(0)
End Try
Try
    sl(5) = 1
Catch f5 As RuntimeError
    Print "item set: " & f5.Number & " err " & Err.Number & " " & Err.Description
End Try
```

How the output follows:
- **Message override.** `RangeFault` calls the implicit `Exception.New()` and overrides the virtual `Message`, so a catch typed `Exception` still shows the override.
- **Setter.** Setting `Level` to 150 throws, and `lvl` stays 5.
- **Operator.** `mt + 100` builds a fresh `Meter(0)`, and its setter throws at 107. `mt` stays 7 and `total` is still Nothing.
- **Constructor.** `New Meter(-1)` throws inside its constructor, so `total` is never assigned.
- **Default property get.** `sl(2)` throws `RangeFault(1)` from the getter.
- **Default property set.** `sl(5) = 1` is unchecked by the class, so the array bound raises runtime error 9.

File: `internal/wasbas/testdata/conformance/exc_member_kinds.out`
```text
set: outside 0..99 level 5
operator: outside 0..99 still 7 True
ctor: outside 0..99 True
item: outside 0..1 now 10
item set: 9 err 9 Subscript out of range
```

- [ ] **Step 8: Run the 19 new programs**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/(cls_tree_objects|cls_ctor_chain|fn_recursive_lambdas|fn_compose_curry|fn_overload_classes|fn_callbacks|gen_list_nested|gen_map_grouping|gen_queue_bfs|gen_stack_rpn|gen_user_collection|gen_generic_sort|gen_vec_motion|gen_set_algebra|gen_polymorphic_list|exc_prelude_raises|exc_dispatch_unwind|exc_lambda_unwind|exc_member_kinds)$' -count=1
```
Expected: `ok  	aurago/internal/wasbas/conformance`. Every case passes at L0, L1, L2 (IDE chaos 1–3 and Release) and builds Debug, IDE and Release.

If a case fails:
- **An error diagnostic** (only errors fail; warnings are allowed in the corpus). Check the program against the rules above Step 1, such as a name clash or a statement-position Function call. Fix the program, not the compiler.
- **An output difference.** Redo the derivation under that program.
  - If the derivation was wrong, fix the `.out` file.
  - If the derivation stands and L0, L1 and L2 agree with each other but not with it, the compiler disagrees with Part 0. Stop and report the case, the expected line, the got line and the Part 0 rule. F1 never changes the compiler.

- [ ] **Step 9: Run the whole conformance package**

```bash
go test ./internal/wasbas/conformance -count=1
```
Expected: `ok  	aurago/internal/wasbas/conformance`.
- `TestCorpusCounts` passes, with `cls_` 30, `fn_` 20, `gen_` 25, `exc_` 23 and at least 301 cases.
- `TestCorpusLint`, `TestCorpusCoverage` and all `TestConformance` cases pass.

- [ ] **Step 10: Run the Node stage**

```bash
npm run test:wasbas
```
Expected: exit 0. The conformance stage runs all programs, including the 19 new ones, in the three wasm builds under Node.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): P4a corpus top-up to 300 programs and the new group minimums" -- internal/wasbas/conformance/coverage_test.go internal/wasbas/testdata/conformance/cls_tree_objects.bas internal/wasbas/testdata/conformance/cls_tree_objects.out internal/wasbas/testdata/conformance/cls_ctor_chain.bas internal/wasbas/testdata/conformance/cls_ctor_chain.out internal/wasbas/testdata/conformance/fn_recursive_lambdas.bas internal/wasbas/testdata/conformance/fn_recursive_lambdas.out internal/wasbas/testdata/conformance/fn_compose_curry.bas internal/wasbas/testdata/conformance/fn_compose_curry.out internal/wasbas/testdata/conformance/fn_overload_classes.bas internal/wasbas/testdata/conformance/fn_overload_classes.out internal/wasbas/testdata/conformance/fn_callbacks.bas internal/wasbas/testdata/conformance/fn_callbacks.out internal/wasbas/testdata/conformance/gen_list_nested.bas internal/wasbas/testdata/conformance/gen_list_nested.out internal/wasbas/testdata/conformance/gen_map_grouping.bas internal/wasbas/testdata/conformance/gen_map_grouping.out internal/wasbas/testdata/conformance/gen_queue_bfs.bas internal/wasbas/testdata/conformance/gen_queue_bfs.out internal/wasbas/testdata/conformance/gen_stack_rpn.bas internal/wasbas/testdata/conformance/gen_stack_rpn.out internal/wasbas/testdata/conformance/gen_user_collection.bas internal/wasbas/testdata/conformance/gen_user_collection.out internal/wasbas/testdata/conformance/gen_generic_sort.bas internal/wasbas/testdata/conformance/gen_generic_sort.out internal/wasbas/testdata/conformance/gen_vec_motion.bas internal/wasbas/testdata/conformance/gen_vec_motion.out internal/wasbas/testdata/conformance/gen_set_algebra.bas internal/wasbas/testdata/conformance/gen_set_algebra.out internal/wasbas/testdata/conformance/gen_polymorphic_list.bas internal/wasbas/testdata/conformance/gen_polymorphic_list.out internal/wasbas/testdata/conformance/exc_prelude_raises.bas internal/wasbas/testdata/conformance/exc_prelude_raises.out internal/wasbas/testdata/conformance/exc_dispatch_unwind.bas internal/wasbas/testdata/conformance/exc_dispatch_unwind.out internal/wasbas/testdata/conformance/exc_lambda_unwind.bas internal/wasbas/testdata/conformance/exc_lambda_unwind.out internal/wasbas/testdata/conformance/exc_member_kinds.bas internal/wasbas/testdata/conformance/exc_member_kinds.out
```
Expected:
- detect-changes reports the WasBas test files (`partial`/`UNKNOWN` is expected for WasBas, Part 0 §13);
- the helper prints the new commit with 39 paths.

### Task F2: Star Garden demo (gallery 19)

**Files:**
- Modify: `internal/wasbas/examples/examples_test.go` (`galleryIDs` gains `stargarden`; `wantDemos = 19`)
- Create: `internal/wasbas/examples/stargarden/main.bas`, `internal/wasbas/examples/stargarden/meta.json`, `internal/wasbas/examples/stargarden/expect.json`
- Create (written by `-update`): `internal/wasbas/examples/stargarden/expect.out` (empty), `internal/wasbas/examples/stargarden/expect.log`
- Test: `TestDemos` (plus `TestDemoMeta`, which reads the edited list) and the Node stage `npm run test:wasbas`

**Needs:**
- F1, the batch 6 order.
- E3–E4: the demo's one `Try` makes the program catchable, so it needs catchable lowering and unwinding.
- C4: `List`, `Map`, `Vec2`.
- D2–D5.

E5 (the runner's error 1000) is not needed.

**What the demo shows, and where** (Part 0 §11.2, P2 §9.2, P3-23):

| Requirement | Where in `main.bas` |
|---|---|
| Classes with inheritance | `Mote` → `Pod`, `Comet`, `Spark`; `BedTaken` → `Exception` |
| An interface | `IDrawable`, implemented by `Cart` and `Moon` and walked as `List(Of IDrawable)` in `DrawScene` |
| A property | `Cart.X`, with `Get` and a clamping `Set` |
| Overridable / MustOverride | `Mote.Update` (Spark overrides it and calls `MyBase.Update()`), `Mote.Draw` |
| An enum | `Stage`: field type, `Select Case`, `=`/`<>`, `CInt(Phase)` |
| Lambdas, one passed to `RemoveAll` | `jig` (a stored `Function(Integer) As Double`, then called); `things.RemoveAll(Function(mt) Not mt.Alive)` |
| `List` / `Map` | `things`, `decor`; `garden` (`ContainsKey`, Default set, `GetOrDefault`, `Remove`, `Values`, `Clear`) |
| `Vec2` operators | `Pos += Vel`, `Vel * 0.92 + Vec2(0, 0.05)`, `aim - start`, `Pos - Vel * 6`, `Normalized()` |
| `For Each` | over `things`, `decor` and `garden.Values()` |
| One `Try`/`Catch` | `TryPlant` catches the `BedTaken` that `Plant` throws |
| Not used | Shared initializers in generic classes, generic methods, arrays of arrays, `Rnd`/`Randomize`, `Sin`/`Cos`/`Atn`/`Exp`/`Log` |

Two of those exclusions have reasons:
- **No transcendental functions.** Their host results may differ between Go and JS in the last bit, and `expect.log` floats are compared exactly. `Sqr` (inside `Normalized`), `+`, `-`, `*` and `/` are correctly rounded in both engines.
- **Own randomness.** The program uses its own LCG, seeded from `Millisecs()` at each start. The headless virtual clock makes the run repeat.

The program has 296 lines, draws shapes only and loads no assets.

- [ ] **Step 1: Check the starting state**

```bash
ls -d internal/wasbas/examples/*/ | wc -l; ls internal/wasbas/examples/stargarden 2>&1 | head -1
git grep -n -E 'galleryIDs|wantDemos' -- internal/wasbas
```
Expected:
- `18`, then `ls: cannot access 'internal/wasbas/examples/stargarden': No such file or directory`.
- Five grep lines, all in `internal/wasbas/examples/examples_test.go`: lines 32, 33, 35, 36 and 319 (`galleryIDs[:wantDemos]` in `shippedDemos`).
- No function is edited, only a package variable and a constant, so no impact run is needed. The grep shows every reader.

- [ ] **Step 2: Add the demo to the gallery list (the failing test)**

Edit: `internal/wasbas/examples/examples_test.go`
Old:
```go
var galleryIDs = []string{"mandelbrot", "primes", "life", "hanoi", "queens", "sortlab", "pidigits", "calc", "adventure", "snake", "catcher", "breaker", "cave", "swarm", "raytracer", "zxspectrum", "voxelflight", "glowdigger"}

// wantDemos is the size of the gallery (Part 0 section 9.3).
const wantDemos = 18
```
New:
```go
var galleryIDs = []string{"mandelbrot", "primes", "life", "hanoi", "queens", "sortlab", "pidigits", "calc", "adventure", "snake", "catcher", "breaker", "cave", "swarm", "raytracer", "zxspectrum", "voxelflight", "glowdigger", "stargarden"}

// wantDemos is the size of the gallery (Part 0 section 9.3; P4a Part 0
// section 11.2 adds Star Garden as demo 19).
const wantDemos = 19
```

- [ ] **Step 3: Run the gallery check and watch it fail**

```bash
go test ./internal/wasbas/examples -run '(?i)(TestDemoMeta)' -count=1
```
Expected: `FAIL`, with `IDs() = [mandelbrot primes life hanoi queens sortlab pidigits calc adventure snake catcher breaker cave swarm raytracer zxspectrum voxelflight glowdigger], want [mandelbrot … glowdigger stargarden]`.

- [ ] **Step 4: Create meta.json**

File: `internal/wasbas/examples/stargarden/meta.json`
```json
{
  "id": "stargarden",
  "order": 19,
  "tags": ["game", "modern"],
  "title": {
    "en": "Star Garden",
    "de": "Sternengarten"
  },
  "description": {
    "en": "Tend a night garden: seed pods sprout into flowers, Space picks the blooms, and comets wilt what they hit. Written in the modern language: classes, an interface, a property, an enum, lambdas, List and Map, Vec2 operators, For Each and Try/Catch.",
    "de": "Pflege einen Nachtgarten: Samenkapseln keimen zu Blumen, die Leertaste pflückt die Blüten, und Kometen lassen welken, was sie treffen. Geschrieben in der modernen Sprache: Klassen, eine Schnittstelle, eine Eigenschaft, ein Enum, Lambdas, List und Map, Vec2-Operatoren, For Each und Try/Catch."
  }
}
```

- [ ] **Step 5: Create expect.json (600 frames and the key script)**

File: `internal/wasbas/examples/stargarden/expect.json`
```json
{
  "frames": 600,
  "key_events": [
    {"frame": 5, "key": "SPACE", "hold": 1},
    {"frame": 40, "key": "SPACE", "hold": 1},
    {"frame": 45, "key": "SPACE", "hold": 1},
    {"frame": 60, "key": "RIGHT", "hold": 90},
    {"frame": 160, "key": "SPACE", "hold": 1},
    {"frame": 200, "key": "LEFT", "hold": 75},
    {"frame": 300, "key": "SPACE", "hold": 1},
    {"frame": 320, "key": "SPACE", "hold": 1},
    {"frame": 340, "key": "RIGHT", "hold": 80},
    {"frame": 430, "key": "SPACE", "hold": 1},
    {"frame": 450, "key": "LEFT", "hold": 75},
    {"frame": 530, "key": "SPACE", "hold": 1},
    {"frame": 540, "key": "LEFT", "hold": 60},
    {"frame": 590, "key": "SPACE", "hold": 1}
  ]
}
```

**When events take effect.** `host.Media.applyScript` presses a key when the frame counter reaches `frame`. So loop iteration k (0 … 600) sees the events of frame k, and a hold of h keeps the key down for iterations k … k+h−1.

**Timing facts the table uses:**
- `tick` = iteration − 5 from iteration 6 on.
- A flower planted in iteration p is `age` k − p + 1 in iteration k, because `Tend` runs before the `Grow` loop.
- Pods spawn at iterations 25, 95, 165, … 585 and land 213 iterations later (214 updates of +1.5 from y −8 to ≥ 312): at iterations 238, 308, 378, 448, 518 and 588.
- Comets spawn at iterations 155, 325 and 495. Each needs 101 to 214 updates to reach the ground.

| Iteration | Key | What happens |
|---|---|---|
| 5 | SPACE | Title screen → `StartGame`: one `Millisecs()`, tones 523 and 784, mode 1 |
| 40 | SPACE | Cart at x 320 → bed 8 is empty → a bud, tone 660 |
| 45 | SPACE | Bed 8 holds a bud → `Plant` throws `BedTaken(8)` → `TryPlant`'s `Catch`: tone 110 and 6 grey sparks. This happens in every run: no pod lands before iteration 238. |
| 60–149 | RIGHT ×90 | Cart to x 620 (clamped by the `X` setter from iteration 134); bed 15 |
| 160 | SPACE | Bed 15 is empty → a bud |
| 200–274 | LEFT ×75 | Cart back to x 320; bed 8 |
| 300 | SPACE | Bed 8's flower is age 261, a bloom → +25, 12 gold sparks, tone 1320 |
| 320 | SPACE | Bed 8 is free → a bud. If the pod of iteration 308 landed there, it is a knock instead. |
| 340–419 | RIGHT ×80 | Cart to x 620 (clamped from 414); bed 15 |
| 430 | SPACE | Bed 15's flower is age 271, a bloom → +25 |
| 450–524 | LEFT ×75 | Cart to x 320; bed 8 |
| 530 | SPACE | Bed 8's flower is age ≥ 211, a bloom → +25 |
| 540–599 | LEFT ×60 | Cart to x 80; bed 2 |
| 590 | SPACE | Bed 2: a bud or a knock |

A comet that lands on bed 8 or 15 before its harvest turns that harvest into a knock. So the final score is 75, 50, 25 or 0.

A game over needs all three comets of the run to hit the cart, and the third cannot land before iteration 596. The checklist in Step 9 gives the counts for the run without one, and says what changes if it happened.

- [ ] **Step 6: Create main.bas**

File: `internal/wasbas/examples/stargarden/main.bas`
```basic
' Star Garden
' ----------------------------------------------------------------------------
' Shows: classes with inheritance, an interface, a property, Overridable and
' MustOverride methods, an enum, lambdas, List(Of T) and Map(Of K, V), Vec2
' operators, For Each, and a Try/Catch around a user exception.
'
' Seed pods drift into a night garden and sprout where they land. The arrow
' keys push the lantern cart; Space picks a bloom (25 points) or plants a bud
' into a free bed. Comets wilt flowers and cost one of three lanterns when
' they hit the cart. Space starts, Esc quits. Shapes only, no pictures.

Const SW = 640
Const SH = 360
Const BEDS = 16
Const BEDW = 40
Const GROUND = 320

' A flower's life; IDrawable is what the scenery list holds.
Enum Stage
    Bud
    Sprout
    Bloom
    Wilted
End Enum
Interface IDrawable
    Sub Draw()
End Interface

' Plant throws BedTaken when the bed already holds a flower.
Class BedTaken
    Inherits Exception
    Public ReadOnly Bed As Integer
    Sub New(b As Integer)
        MyBase.New("Bed " & (b + 1) & " is taken.")
        Bed = b
    End Sub
End Class
' A Mote moves by its velocity every frame: a pod, a comet or a spark.
MustInherit Class Mote
    Public Pos As Vec2
    Public Vel As Vec2
    Public Alive As Boolean = True
    Overridable Sub Update()
        Pos += Vel
    End Sub
    MustOverride Sub Draw()
End Class
' A Pod sinks slowly and plants a bud where it lands.
Class Pod
    Inherits Mote
    Sub New(x As Double)
        Pos = Vec2(x, -8)
        Vel = Vec2(0, 1.5)
    End Sub
    Overrides Sub Draw()
        Line Pos.X, Pos.Y - 10, Pos.X, Pos.Y - 3, RGB(150, 200, 120)
        Circle Pos.X, Pos.Y, 4, RGB(240, 220, 140)
    End Sub
End Class
' A Comet flies straight from start to aim and trails a tail.
Class Comet
    Inherits Mote
    Sub New(start As Vec2, aim As Vec2)
        Dim d As Vec2 = aim - start
        Pos = start
        Vel = d.Normalized() * 3.2
    End Sub
    Overrides Sub Draw()
        Dim tail As Vec2 = Pos - Vel * 6
        Line tail.X, tail.Y, Pos.X, Pos.Y, RGB(255, 140, 80)
        Circle Pos.X, Pos.Y, 4, RGB(255, 230, 190)
    End Sub
End Class
' A Spark slows down, sinks a little and shrinks away in 30 frames.
Class Spark
    Inherits Mote
    Private life As Integer = 30
    Private tint As Integer
    Sub New(spot As Vec2, v As Vec2, c As Integer)
        Pos = spot
        Vel = v
        tint = c
    End Sub
    Overrides Sub Update()
        MyBase.Update()
        Vel = Vel * 0.92 + Vec2(0, 0.05)
        life -= 1
        If life <= 0 Then Alive = False
    End Sub
    Overrides Sub Draw()
        Circle Pos.X, Pos.Y, life / 12, tint
    End Sub
End Class
' A Flower sprouts at 60 frames, blooms at 150, wilts at 420, is gone at 540.
Class Flower
    Public Phase As Stage = Stage.Bud
    Public ReadOnly Bed As Integer
    Private age As Integer
    Private hue As Integer
    Sub New(b As Integer, c As Integer)
        Bed = b
        hue = c
    End Sub
    Function Grow() As Boolean
        age += 1
        If age = 60 AndAlso Phase = Stage.Bud Then Phase = Stage.Sprout
        If age = 150 AndAlso Phase = Stage.Sprout Then Phase = Stage.Bloom
        If age = 420 Then Phase = Stage.Wilted
        Return age < 540
    End Function
    Sub Draw()
        Dim x As Double = Bed * BEDW + BEDW / 2
        Dim top As Double = GROUND - 6 - Min(age, 150) / 5
        Line x, GROUND, x, top, RGB(70, 150, 80)
        Select Case Phase
            Case Stage.Bloom
                SetAlpha 0.35
                Circle x, top, 13, hue
                SetAlpha 1
                Circle x, top, 6, hue
            Case Stage.Wilted
                Circle x, top + 6, 5, RGB(110, 90, 70)
            Case Else
                Circle x, top, 3 + 2 * CInt(Phase), RGB(110, 200, 110)
        End Select
    End Sub
End Class
' The Cart carries the lantern; its X property keeps it on the screen.
Class Cart
    Implements IDrawable
    Private px As Double = SW / 2
    Property X As Double
        Get
            Return px
        End Get
        Set(value As Double)
            px = Max(20, Min(SW - 20, value))
        End Set
    End Property
    Sub Draw()
        Rect px - 18, GROUND - 16, 36, 11, RGB(150, 100, 60)
        Circle px - 11, GROUND - 4, 4, RGB(60, 50, 40)
        Circle px + 11, GROUND - 4, 4, RGB(60, 50, 40)
        SetAlpha 0.3
        Circle px + 12, GROUND - 26, 11, RGB(255, 210, 120)
        SetAlpha 1
        Circle px + 12, GROUND - 26, 4, RGB(255, 230, 150)
    End Sub
End Class
' The Moon is a pale disc with a disc of night sky over one side.
Class Moon
    Implements IDrawable
    Sub Draw()
        Circle 560, 64, 26, RGB(235, 235, 210)
        Circle 572, 56, 24, RGB(10, 14, 40)
    End Sub
End Class

Dim rng, score, lanterns, mode, tick As Integer ' mode: 0 title, 1 playing, 2 game over
Dim player As New Cart()
Dim things As New List(Of Mote)
Dim garden As New Map(Of Integer, Flower)
Dim decor As New List(Of IDrawable)
Dim hues() As Integer = {RGB(255, 120, 170), RGB(170, 140, 255), RGB(255, 190, 90), RGB(120, 220, 255)}
' NextRandom returns 0 to span - 1 from a 32-bit LCG; Integer math wraps around.
Function NextRandom(span As Integer) As Integer
    rng = rng * 1103515245 + 12345
    Return ((rng \ 65536) And 32767) Mod span
End Function
' BedX is the middle of bed b; BedOf is the bed under screen position x.
Function BedX(b As Integer) As Double
    Return b * BEDW + BEDW / 2
End Function
Function BedOf(x As Double) As Integer
    Return Min(BEDS - 1, Max(0, CInt(Int(x)) \ BEDW))
End Function
' Burst throws n sparks of colour c out of spot; the lambda jig scatters them.
Sub Burst(spot As Vec2, c As Integer, n As Integer)
    Dim jig As Function(Integer) As Double = Function(span) (NextRandom(2 * span + 1) - span) / 10
    Dim k As Integer
    For k = 1 To n
        things.Add(New Spark(spot, Vec2(jig(20), jig(20) - 2), c))
    Next
End Sub
' Plant puts a bud into bed b; a bed in use makes it throw BedTaken.
Sub Plant(b As Integer)
    If garden.ContainsKey(b) Then Throw New BedTaken(b)
    garden(b) = New Flower(b, hues(NextRandom(4)))
End Sub
' TryPlant holds the one Try: a taken bed only costs a knock and some dust.
Sub TryPlant(b As Integer)
    Try
        Plant b
        Sound 660, 60, 1
    Catch taken As BedTaken
        Sound 110, 90, 3
        Burst Vec2(BedX(taken.Bed), GROUND - 10), RGB(140, 140, 150), 6
    End Try
End Sub
' Land: a pod plants a bud; a comet hits the cart or wilts a flower.
Sub Land(m As Mote)
    Dim b As Integer = BedOf(m.Pos.X)
    Dim hit As Flower = garden.GetOrDefault(b, Nothing)
    m.Alive = False
    If TypeOf m Is Pod Then
        TryPlant b
    ElseIf Abs(m.Pos.X - player.X) < 22 Then
        lanterns -= 1
        Sound 150, 220, 3
        Burst m.Pos, RGB(255, 170, 90), 10
        If lanterns = 0 Then mode = 2
    Else
        Sound 90, 160, 3
        Burst m.Pos, RGB(255, 110, 60), 8
        If hit IsNot Nothing Then hit.Phase = Stage.Wilted
    End If
End Sub
' Tend picks the bloom under the cart, or else tries to plant there.
Sub Tend()
    Dim b As Integer = BedOf(player.X)
    Dim fl As Flower = garden.GetOrDefault(b, Nothing)
    If fl Is Nothing OrElse fl.Phase <> Stage.Bloom Then
        TryPlant b
    ElseIf garden.Remove(b) Then
        score += 25
        Burst Vec2(BedX(b), GROUND - 30), RGB(255, 230, 140), 12
        Sound 1320, 90, 2
    End If
End Sub
' UpdateWorld plays one frame; the lambda given to RemoveAll drops spent motes.
Sub UpdateWorld()
    Dim gone As Integer, freed As Boolean
    If KeyDown(KEY_LEFT) Then player.X = player.X - 4
    If KeyDown(KEY_RIGHT) Then player.X = player.X + 4
    If KeyHit(KEY_SPACE) Then Tend
    tick += 1
    If tick Mod 70 = 20 Then things.Add(New Pod(BedX(NextRandom(BEDS)) + NextRandom(9) - 4))
    If tick Mod 170 = 150 Then things.Add(New Comet(Vec2(NextRandom(SW), -10), Vec2(BedX(NextRandom(BEDS)), GROUND)))
    For Each m As Mote In things
        m.Update()
        If m.Pos.Y >= GROUND - 8 AndAlso TypeOf m IsNot Spark Then Land m
    Next
    gone = things.RemoveAll(Function(mt) Not mt.Alive)
    For Each fl As Flower In garden.Values()
        If Not fl.Grow() Then freed = garden.Remove(fl.Bed)
    Next
End Sub
' StartGame seeds the random generator from the clock and clears the garden.
Sub StartGame()
    rng = Millisecs()
    things.Clear()
    garden.Clear()
    score = 0
    lanterns = 3
    tick = 0
    mode = 1
    Sound 523, 80, 2
    Sound 784, 120, 2
End Sub
' DrawScene paints stars, ground, flowers, the IDrawable scenery, motes, texts.
Sub DrawScene()
    Dim s As Integer
    Cls RGB(10, 14, 40)
    For s = 1 To 60
        PSet s * 397 Mod SW, s * 211 Mod 280, RGB(200, 210, 255)
    Next
    Rect 0, GROUND, SW, SH - GROUND, RGB(36, 28, 24)
    For Each fl As Flower In garden.Values()
        fl.Draw()
    Next
    For Each dr As IDrawable In decor
        dr.Draw()
    Next
    For Each m As Mote In things
        m.Draw()
    Next
    DrawText 12, 8, "SCORE " & score, RGB(255, 220, 120)
    DrawText SW - 124, 8, "LANTERNS " & lanterns, RGB(255, 190, 120)
    If mode = 0 Then DrawText 96, 160, "STAR GARDEN: arrow keys push the cart, Space tends a bed", RGB(255, 240, 200)
    If mode = 2 Then DrawText 176, 160, "GAME OVER: Space plants a new garden", RGB(255, 150, 130)
End Sub

' Hang up the moon and the cart, then run one frame per Flip until Esc.
decor.Add(New Moon())
decor.Add(player)
Screen SW, SH
Do
    If KeyHit(KEY_ESCAPE) Then End
    If mode = 1 Then
        UpdateWorld
    ElseIf KeyHit(KEY_SPACE) Then
        StartGame
    End If
    DrawScene
    Flip
Loop
```

The program was written to these rules (they come from the warnings that are fatal for a demo, and from the P4a rules F1 lists):
- **Fatal warnings.**
  - WB3001: every local and global is read or written. `gone` and `freed` take the unused `RemoveAll`/`Remove` results, and a written variable does not warn (`sema/flow.go`).
  - WB3002: no code follows `End` or `Exit` in a block.
  - WB3003: every `Function` and `Get` ends in `Return`.
  - WB3101: every Integer parameter (`RGB` channels, `Sound` ms and wave, `NextRandom`) gets an Integer expression. Double-to-Integer goes through `CInt(Int(x))`.
- **Calls.** No `Function` is called as a statement.
- **Names.**
  - Lambda parameters `span` and `mt` shadow nothing.
  - No module variable shares a name with a class or a field.
  - Class methods read only constants, so the globals can follow the classes.
  - The globals come before every procedure that uses them.
- **Parsing.** `PSet s * 397 Mod SW, …` needs no parentheses: `*` binds tighter than `Mod` (`parser/expr.go`), and a leading `(` would turn the call into `PSet(…)`.
- **Changing collections during `For Each`.**
  - Over a `List`, `Count` is read once (P4a-21), so sparks that `Land` adds to `things` during the walk are simply not visited.
  - `garden.Values()` is a snapshot, so `garden.Remove` inside its loop is safe.

- [ ] **Step 7: Check size, tabs and banned calls**

```bash
wc -l < internal/wasbas/examples/stargarden/main.bas; grep -c $'\t' internal/wasbas/examples/stargarden/main.bas; grep -ciE '\b(rnd|randomize|sin|cos|atn|exp|log)\(' internal/wasbas/examples/stargarden/main.bas
```
Expected: `296`, `0`, `0`. The limit is 300 lines (`maxLines`). The `grep -c` calls exit with 1 when they print 0; that is fine.

- [ ] **Step 8: Run the demo tests: everything passes except the missing goldens**

```bash
go test ./internal/wasbas/examples -run '(?i)(TestDemoMeta|TestDemos)' -count=1
```
Expected: `FAIL`, with exactly two problems:
- `TestDemoMeta`: `stargarden/expect.out is missing`.
- `TestDemos/all/stargarden`: `stargarden/expect.out is missing; generate it with: go test ./internal/wasbas/examples -run TestDemos -update`.

The other 18 demos pass.

If `TestDemos/all/stargarden` fails earlier, with `L1 compile (a demo has no errors and no warnings):`, act on the diagnostic:
- **A WB3001, WB3002, WB3003 or WB3101 at a `stargarden/main.bas` line.** Fix that line as the rules after Step 6 describe, for example add a `CInt(…)`. Keep the file at ≤ 300 lines.
- **Any diagnostic at an `@prelude/…` path.** Stop and report. The prelude must compile clean (C1). F2 does not change it.
- **An error on a construct Part 0 allows.** For example:
  - `Pos += Vel` on a field (§4.5);
  - `garden.GetOrDefault(b, Nothing)` (P4a-6);
  - `TypeOf m IsNot Spark` (§4.7);
  - `CInt(Phase)` (§4.6);
  - `player.X = player.X - 4` (§4.2).

  Stop and report the diagnostic, the line and the Part 0 section. Do not rewrite the demo around a compiler gap.

- [ ] **Step 9: Write the goldens from the L1 run, then review them**

```bash
go test ./internal/wasbas/examples -run 'TestDemos/all/stargarden$' -update -count=1 -v
```
Expected:
- `--- PASS: TestDemos/all/stargarden`, with the log line `L1: <N> steps (limit 30000000), 600 frames`, then `ok  	aurago/internal/wasbas/examples`.
- `-update` writes `stargarden/expect.out` (0 bytes) and `stargarden/expect.log`, and no `expect.screen`: `Cls RGB(…)` is the graphics clear (`wb_gfx.clear`) and leaves the text screen untouched.
- The `-run` pattern limits `-update` to this demo, so no other demo's goldens are rewritten.
- If it fails with `-update: L1 ended with error <n> at line <l>`, the demo has a logic fault on that line, for example error 9 from a `Map` key. Fix it and rerun.

**Step budget, and how it was derived.**

The interpreter counts one step per executed instruction (`interp/exec.go`, `it.steps++` in `run`). Unit costs, from the L1 IR shapes:

| Operation | Steps |
|---|---|
| Host call | about 1 per argument + 1 |
| User call or virtual/interface dispatch | about 8 |
| `Vec2` operator (call, `Vec2(…)` constructor call, field reads, return) | about 20 |
| One `For Each` step over a `List` (the `Item` getter with its bounds check) | about 15 |
| Catchable post-call test (E3–E4) | about 2 |
| HUD text (integer-to-string plus concatenation) | about 200 |

Per frame, with M motes and F flowers:
- **Fixed part.** 60 stars × 10 = 600, HUD 2 × 200 = 400, and about 150 for `Cls`, ground, moon and cart. Add about 100 for the main loop and the `UpdateWorld` bookkeeping, and two `garden.Values()` snapshots of about 2 × (20 + 30·F). The sum is about 1,300 + 60·F.
- **Per mote:** about 250·M. This covers the update with its `Vec2` operators, the ground test, the draw and the `RemoveAll` lambda.
- **Per flower:** about 110·F, for `Grow` and `Draw`.

Bounds from the spawn timers and the key script:
- at most 4 pods and 2 comets fly at once;
- a burst adds 6 to 12 sparks for 30 frames;
- so M ≤ 25, and F ≤ 16 beds.

That gives:
- **Worst frame:** about 1,300 + 25 × 250 + 16 × 170 ≈ 10,300 steps.
- **Typical frame** (M ≈ 11, F ≈ 5): about 4,900 steps.
- **Whole run** (601 loop iterations): about 2.9 M steps typical. If every frame were a worst frame, about 6.2 M. Start-up adds under 0.01 M.
- **Ceiling:** 30 M less 5% headroom is 28.5 M. Even a 4× under-estimate of the 6.2 M bound passes.

**Review checklist** (compare with the files just written):
1. **`expect.out`.** It is empty: `wc -c < internal/wasbas/examples/stargarden/expect.out` prints `0`. The program prints nothing.
2. **Status.** `git status --short internal/wasbas/examples` shows only ` M internal/wasbas/examples/examples_test.go` and `?? internal/wasbas/examples/stargarden/`. No other demo changed. `expect.log` is git-ignored (`*.log`) but still committed in Step 12, as the other demos' logs are.
3. **Steps.** The logged `N` is at most `28500000`; about 3 M is expected.
   - If N is above 28.5 M: set `"frames"` in `expect.json` to `480`, delete the last three key events (frames 530, 540 and 590), and rerun this step.
   - The counts in item 5 then become: `flip` and `clear` 481, `pset` 28860, `rect` 962, `key_hit` 962, `key_down` 950, `draw_text` 967.
4. **Frames.** `expect.log` starts with `"frames": 600`.
5. **Counts derived from the program.** There are 601 loop iterations (0 … 600), and the 601st `Flip` hits the frame limit and is logged.

   | Count | Value | Derivation |
   |---|---|---|
   | `wb_gfx.screen` | 1 | |
   | `wb_gfx.flip` | 601 | one per iteration |
   | `wb_gfx.clear` | 601 | one per iteration |
   | `wb_gfx.pset` | 36060 | 60 × 601 |
   | `wb_gfx.rect` | 1202 | ground and cart, each × 601 |
   | `wb_in.key_hit` | 1202 | Esc, plus Space either in `UpdateWorld` or in the `ElseIf`, in every iteration and every mode |
   | `wb_in.key_down` | 1190 | `UpdateWorld` runs in iterations 6 … 600, 2 calls each |
   | `wb_gfx.draw_text` | 1207 | 2 × 601, plus the title in iterations 0 … 4 |
   | `wb_gfx.millisecs` | 1 | one start |

   The last three values assume the run had no game over. A game over lowers `key_down`, raises `draw_text` by its `GAME OVER` frames, and gives `millisecs` 2 when the Space at 530 or 590 restarts. Record it in the report if it happened.
6. **Counts that are only bounded:**
   - `wb_gfx.circle` ≥ 3606 (moon 2 + cart 4, × 601);
   - `wb_gfx.set_alpha` ≥ 1202 (cart glow 2 × 601; blooms add 2 each);
   - `wb_snd.tone` ≥ 5 (start 2, the plant at 40, the knock at 45, bed 15 at 160);
   - `wb_gfx.line` is present (pods, comets, stems).
   - There is no `wb_gfx.text_size` and no `wb_gfx.triangle`.
7. **The `last` list.** It ends with `{"name":"wb_gfx.flip","args":[]}`, preceded by the `draw_text` entries `"SCORE <s>"` and `"LANTERNS <l>"`.
   - `s` is 75, 50, 25 or 0 (Step 5's table explains the three harvests).
   - `l` is 1 to 3.
   - Coordinates are plain decimals: no `NaN`, no `Infinity`.

- [ ] **Step 10: Run the package**

```bash
go test ./internal/wasbas/examples -count=1
```
Expected: `ok  	aurago/internal/wasbas/examples`. This covers `TestDemos` for all 19 demos at L1, L2 IDE chaos seed 1 and three builds, plus `TestDemoMeta` and `TestExamplesAPI` with the 19-entry list.

- [ ] **Step 11: Run the Node stage**

```bash
npm run test:wasbas
```
Expected: exit 0, ending with `wasbas: <cases> cases, <runs> runs, 19 demos OK`. `runDemos` builds `stargarden` for debug, ide and release and compares stdout and the command log exactly with the Go goldens.

If only the command log differs (`command log differs from expect.log`), look at the first `last[i]` or `counts` difference it prints:
- **A float that differs in the last digits.** An operation is not correctly rounded in one engine. The program uses none by design, so stop and report the entry.
- **A count that differs.** A host import is recorded differently in Go and JS. Stop and report; F2 does not change either runtime.

- [ ] **Step 12: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): Star Garden demo (gallery 19)" -- internal/wasbas/examples/examples_test.go internal/wasbas/examples/stargarden/main.bas internal/wasbas/examples/stargarden/meta.json internal/wasbas/examples/stargarden/expect.json internal/wasbas/examples/stargarden/expect.out internal/wasbas/examples/stargarden/expect.log
```
Expected:
- **detect-changes** lists the six paths, with neither `partial` nor `truncated` set. Other entries belong to other sessions in this checkout; leave them alone.
- **commit-paths.sh** commits only the six paths. `git show --stat HEAD` lists exactly them, including the 0-byte `expect.out` and the git-ignored `expect.log`: the helper writes blobs with `hash-object` and `update-index --add`.

## Part 0 change requests (continued)

2. **F3 also edits `ui/js/desktop/apps/wasbas/wasbas-console.js` and `ui/js/desktop/apps/wasbas/wasbas-run.js`.** Neither file is in §3 row F, and no P4a part owns them.
   - **Evidence:**
     - E's change request 8 gives Part F the IDE display of error 1000: `t('wasbas.rt.1000') + ': ' + detail`.
     - `wasbas-run.js` `cleanError` (lines 59–68) copies only `number`, `message`, `line`, `col` and `file` from the runner's `wb:exit`. Without an edit there, `error.detail` never reaches the console.
   - **Change:**
     - `cleanError` keeps `detail` only when the runner sends a non-empty one. The `deepEqual` checks in `scripts/wasbas/test-runner-unit.mjs` (lines 250, 271, 568 and 798) compare errors without a detail, so they still hold.
     - `runtimeMessage` appends the detail to the localized text.
   - Batch 6 order is unchanged: F3 still runs after F2, in parallel with E5.

### Task F3: Reference topics, docs, manual, IDE kinds, i18n and the empty pending set

**Precondition:** these tasks are committed:
- F2;
- E1 (`internal/wasbas/testdata/sema/p4a_try.bas`, and `diag.RuntimeMessage(1000)` = "Unhandled exception", E change request 5);
- E3–E4 (catchable lowering; the `exceptions` topic example needs it).

E5 may still be running. F3 does not depend on it (see change request 2).

**Files:**
- Create: `internal/wasbas/reference/topics_lang.go`. It holds `langTopics`, the seven P4a topics, and defines `topics` as `coreTopics` followed by `langTopics`.
- Modify: `internal/wasbas/reference/topics.go`. The literal list is renamed to `coreTopics`, which puts the P4a topics after `sound`.
- Modify: `internal/wasbas/reference/reference_test.go` (the `TestTopics` want list).
- Modify: `ui/desktop_wasbas_i18n_test.go`:
  - five frozen kind texts;
  - the runtime scan runs 0..1000.
- Modify: `ui/lang/wasbas/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`:
  - `wasbas.editor.kind_class`, `kind_interface`, `kind_enum`, `kind_method` and `kind_property`;
  - `wasbas.rt.1000`.
- Modify: `ui/js/desktop/apps/wasbas/wasbas-check.js` (kinds, labels, icons, filters, members after `.`, method containers).
- Modify: `ui/js/desktop/apps/wasbas/wasbas-lang.js` (`DEFINING`).
- Modify: `ui/js/desktop/apps/wasbas/wasbas-console.js` (`runtimeMessage`) and `ui/js/desktop/apps/wasbas/wasbas-run.js` (`cleanError`), under change request 2.
- Modify: `documentation/wasbas.md`:
  - `### Language (P4a)`;
  - the two new `wb` imports.
- Modify: `prompts/tools_manuals/wasbas.md` (the Language list).
- Modify: `internal/wasbas/sema/coverage_test.go` (delete `pendingP4a` and its hook).
- **Tests.** §12 row F3 allows only these:
  - `TestTopics`, `TestTopicExamplesRun`;
  - `TestWasBasTranslations`;
  - `TestWasBasManualExamplesAreValidCalls`;
  - `TestCoverage` with the empty pending set.
- **Guards that must stay green:**
  - `internal/wasbas/reference` `TestSearch*` and `TestDocumentShape`;
  - `TestWasBasScriptKeysExist` and `TestWasBasPanelModulesKeepTheirContracts`;
  - `TestToolSchemaManualSync`;
  - `scripts/wasbas/test-editor-unit.mjs`, `test-desktop-console.mjs` and `test-runner-unit.mjs`.

Notes:
- **Lean tests.** No new Go test and no new JS check (P4a-1). The JS changes are covered by the existing editor, console and runner unit scripts.
- **Rules for the seven examples.** They follow F1's program rules plus the topic rules:
  - Identifiers are no builtin, keyword or prelude class name, and no global shares a name with a class.
  - Every `For Each … As` and `Catch` variable has its own name.
  - Lambda parameters never share a name with an outer variable.
  - A `Function` is never called as a statement.
  - Contextual words (`Of`, `Each`, `In`, `When`, `Get`, `Set`, `ReadOnly`, `Default`, the modifiers) are written in canonical case, because the formatter keeps them as written (A5 known limits).
  - Indentation is 4 spaces, with no tab, no blank line and no backslash.
  - Every example prints something and ends normally.
- **Body length.** Each body is about 640 to 1110 characters, under the 1200 limit.
- **No topic for overloads and named arguments.** No new topic covers them; the doc and the manual do. `ParamArray` gets one sentence in `for-each`.
- **Why `topics_lang.go` builds `topics`.** It keeps `topics.go` at 527 lines, and package-level initialization orders `topics` after both lists.

- [ ] **Step 1: Write the failing tests**

Edit: `internal/wasbas/reference/reference_test.go`
Old:
```go
	want := []string{"program", "comments", "types", "dim", "const", "arrays", "type-blocks", "operators", "strings", "if", "select", "for", "do", "while", "exit-continue", "goto", "procedures", "data", "graphics", "game-loop", "sound"}
```
New:
```go
	want := []string{"program", "comments", "types", "dim", "const", "arrays", "type-blocks", "operators", "strings", "if", "select", "for", "do", "while", "exit-continue", "goto", "procedures", "data", "graphics", "game-loop", "sound",
		"classes", "properties", "enums", "lambdas", "generics", "for-each", "exceptions"}
```

Edit: `ui/desktop_wasbas_i18n_test.go`
Old:
```go
	"wasbas.editor.kind_label":     {"label", "Sprungmarke"},
```
New:
```go
	"wasbas.editor.kind_label":     {"label", "Sprungmarke"},
	"wasbas.editor.kind_class":     {"class", "Klasse"},
	"wasbas.editor.kind_interface": {"interface", "Schnittstelle"},
	"wasbas.editor.kind_enum":      {"enum", "Enum"},
	"wasbas.editor.kind_method":    {"method", "Methode"},
	"wasbas.editor.kind_property":  {"property", "Eigenschaft"},
```

Edit: `ui/desktop_wasbas_i18n_test.go`
Old:
```go
	runtimeKeys := map[string]bool{}
	for n := 0; n <= 255; n++ {
```
New:
```go
	runtimeKeys := map[string]bool{}
	for n := 0; n <= 1000; n++ { // P4a: 1000 is "Unhandled exception" (P4a-11)
```

- [ ] **Step 2: Run the tests and see them fail**

```bash
go test ./internal/wasbas/reference/ -run '(?i)(TestTopics|TestTopicExamplesRun)' -count=1
```
Expected: FAIL. `TestTopics` reports `21 topics, want 28`. `TestTopicExamplesRun` still passes its 21 subtests.

```bash
go test ./ui -run '(?i)(TestWasBasTranslations)' -count=1
```
Expected: FAIL with these lines:
- `en.json wasbas.editor.kind_class = "", want the frozen text "class" (Part 0 section 10)`, and the same for `kind_interface`, `kind_enum`, `kind_method` and `kind_property`, in en.json and de.json;
- `en.json wasbas.rt.1000 = "", want the runtime text "Unhandled exception"`.

If the second line is missing, `RuntimeMessage(1000)` has not landed (E1). Stop and report.

- [ ] **Step 3: Impact analysis for the symbols this task changes**

```bash
for s in topics needsExpect kindLabel containerOf visibleDecls fieldsOf procSnippet declText declInfo declOption typeOptions runtimeMessage cleanError; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: LOW or UNKNOWN for each symbol (UNKNOWN is normal for WasBas). On HIGH or CRITICAL, stop and report.

On UNKNOWN, confirm the callers with scoped searches and go on:
```bash
git grep -n -E "\b(topics|coreTopics|needsExpect)\b" -- internal/wasbas/reference internal/wasbas/sema
git grep -n -E "\b(kindLabel|containerOf|visibleDecls|fieldsOf|procSnippet|declText|declInfo|declOption|typeOptions)\b" -- ui/js/desktop/apps/wasbas scripts/wasbas
git grep -n -E "\b(runtimeMessage|cleanError)\b" -- ui/js/desktop/apps/wasbas scripts/wasbas
```
Expected callers:
- **Go:**
  - `topics`: `Search`, `build` and the reference tests;
  - `needsExpect`: `TestCoverage` only.
- **`wasbas-check.js`:**
  - `kindLabel`: `declInfo` and `declOption`;
  - `containerOf`: `scopeAt`;
  - `visibleDecls`: `declByName`, `complete` and `findDecl`;
  - `fieldsOf`: `chainFields`;
  - `procSnippet`: `declOption`;
  - `declText`: `declInfo`;
  - `declInfo`: `declOption` and `describe`;
  - `declOption` and `typeOptions`: inner functions of `createChecker`, called by `complete`.
- **`test-editor-unit.mjs`:** the same helpers through `checkInternal`.
- **Other JS:**
  - `runtimeMessage`: `exitInfo` in `wasbas-console.js` and `test-desktop-console.mjs`. `core.js` has its own `runtimeMessage` on `WasBasRuntime`, which a graph may conflate with it; this task does not touch it.
  - `cleanError`: `checkIncoming` in `wasbas-run.js`.

- [ ] **Step 4: Add the seven topics**

File: `internal/wasbas/reference/topics_lang.go`
```go
package reference

// langTopics are the P4a language topics (P4a Part 0 section 11.3), in
// reference order after "sound". The examples avoid builtin names, declare
// every name once and compile at L1 without any diagnostic.
var langTopics = []topic{
	{
		ID:       "classes",
		Title:    "Classes and interfaces",
		Keywords: []string{"Class", "End Class", "New", "Me", "MyBase", "Inherits", "Overridable", "Overrides", "MustInherit", "MustOverride", "NotInheritable", "Shared", "Protected", "Interface", "Implements", "Nothing", "IsNot", "TypeOf", "DirectCast", "TryCast"},
		Body: "Class Name ... End Class declares a reference type with fields, methods, properties and constructors (Sub New). New Name(args) creates an object, and a variable holds a reference to it, so two variables can share one object. A class variable starts as Nothing; calling a member on Nothing raises runtime error 91.\n" +
			"Fields declared with Dim or without a modifier are Private; methods, properties and constructors are Public, and Protected members are visible in subclasses. Shared members exist once per class. Me is the current object.\n" +
			"Inherits Base, first in the body, makes a subclass. Overrides replaces an Overridable method; a MustInherit class can leave MustOverride members to its subclasses, and NotInheritable forbids subclasses. MyBase.M() calls the base version, and MyBase.New(...) must be the first statement of a constructor.\n" +
			"Interface IName lists members without bodies; a class that Implements IName needs them as Public members with the same signatures. a Is b compares references. TypeOf x Is T tests the class, TryCast(x, T) gives Nothing on a mismatch, and DirectCast(x, T) raises error 13.",
		Example: `' Objects are made with New; variables hold references to them.
Interface IGreeter
    Function Greet(who As String) As String
End Interface
Class Animal
    Public Name As String
    Private legs As Integer
    Sub New(n As String, legCount As Integer)
        Name = n
        legs = legCount
    End Sub
    Overridable Function Noise() As String
        Return "..."
    End Function
    Function Describe() As String
        Return Name & " (" & legs & " legs) says " & Noise()
    End Function
End Class
Class Dog
    Inherits Animal
    Implements IGreeter
    Sub New(n As String)
        MyBase.New(n, 4)
    End Sub
    Overrides Function Noise() As String
        Return "woof"
    End Function
    Function Greet(who As String) As String
        Return Name & " wags at " & who
    End Function
End Class
Dim pets(1) As Animal
pets(0) = New Animal("Snail", 0)
pets(1) = New Dog("Rex")
Dim i As Integer
For i = 0 To 1
    Print pets(i).Describe()
Next
Dim g As IGreeter = TryCast(pets(1), IGreeter)
If g IsNot Nothing Then Print g.Greet("Ada")
Dim same As Animal = pets(1)
Print "same object: "; same Is pets(1); ", a Dog: "; TypeOf same Is Dog
`,
	},
	{
		ID:       "properties",
		Title:    "Properties and operators",
		Keywords: []string{"Property", "End Property", "Get", "Set", "ReadOnly", "Default", "Operator", "End Operator", "Vec2", "Vec3"},
		Body: "A property looks like a field but runs code. Property Name As T [= value] alone is an auto-property that stores the value. A full property has a Get block that returns the value and a Set(value As T) block that stores it; ReadOnly drops Set. Read and write it like a field: a.Balance -= 5 runs Get, then Set.\n" +
			"A Default property with parameters lets an object be indexed: shelf(2) means shelf.Item(2).\n" +
			"Operator +(a As T, b As T) As T ... End Operator defines an operator for a class or TYPE; at least one parameter has that type. Binary + - * / Mod ^ & = <> < > <= >= And Or Xor and unary - Not are allowed, and a += b then works too.\n" +
			"A TYPE can also hold methods, Sub New, properties, operators and Const, and T(args) builds a value through its Sub New. A TYPE method changes the variable it is called on. The built-in TYPEs Vec2 and Vec3 work this way: Vec2(3, 4) * 2, a.Length(), a.Dot(b), a.Normalized().",
		Example: `' Properties run code on reads and writes; operators work on your own types.
Class Account
    Private cents As Long
    Public Property Owner As String = "nobody"
    Public Property Balance As Double
        Get
            Return cents / 100
        End Get
        Set(value As Double)
            If value < 0 Then value = 0
            cents = CLng(value * 100)
        End Set
    End Property
    Public ReadOnly Property Report As String
        Get
            Return Owner & " has " & Balance
        End Get
    End Property
End Class
Class Shelf
    Private books(4) As String
    Public Default Property Item(i As Integer) As String
        Get
            Return books(i)
        End Get
        Set(value As String)
            books(i) = value
        End Set
    End Property
End Class
Type Coins
    Count As Integer
    Sub New(n As Integer)
        Count = n
    End Sub
    Operator +(a As Coins, b As Coins) As Coins
        Return Coins(a.Count + b.Count)
    End Operator
End Type
Dim acc As New Account
acc.Owner = "Ada"
acc.Balance = 12.5
Print acc.Report
acc.Balance -= 20
Print acc.Report
Dim s As New Shelf
s(0) = "Dune"
s.Item(1) = "Emma"
Print s(0); " and "; s(1)
Dim purse As Coins = Coins(3) + Coins(4)
purse += Coins(1)
Print "coins:"; purse.Count
Dim v As Vec2 = Vec2(3, 4) * 2
Print "vector"; v.X; v.Y; ", length"; v.Length()
`,
	},
	{
		ID:       "enums",
		Title:    "Enums",
		Keywords: []string{"Enum", "End Enum"},
		Body: "Enum Name ... End Enum lists named Integer constants. The first member is 0 and each next one adds 1, unless it gives its own value: Green = 10. Members are written Name.Member, like Light.Red.\n" +
			"An enum is a type of its own: a variable As Light accepts only Light values, values of one enum compare with = <> < > <= >=, and Select Case works on them.\n" +
			"Conversions are explicit: CInt(lamp) or CType(lamp, Integer) gives the number, and CType(n, Light) turns a number back into a Light without checking it. Print and & show the number.\n" +
			"Enums can be Map keys and Set items. A Public Enum in a module is visible to the modules that import it.",
		Example: `' An enum names related Integer constants and is a type of its own.
Enum Light
    Red
    Yellow
    Green = 10
End Enum
Function NextLight(c As Light) As Light
    Select Case c
        Case Light.Red
            Return Light.Green
        Case Light.Green
            Return Light.Yellow
        Case Else
            Return Light.Red
    End Select
End Function
Dim lamp As Light = Light.Red
Dim i As Integer
For i = 1 To 4
    Print "step"; i; ": light"; lamp; ", go: "; lamp = Light.Green
    lamp = NextLight(lamp)
Next
Dim code As Integer = CInt(Light.Yellow) + 1
Print "Yellow + 1 ="; code; ", back to a Light:"; CType(code, Light)
`,
	},
	{
		ID:       "lambdas",
		Title:    "Lambdas and function values",
		Keywords: []string{"Lambda", "Closure"},
		Body: "A lambda is a function written inside an expression. Function(x) x * 2 returns its expression, Sub(s) Print s runs one statement, and a multi-line Function(a As Integer) As Integer ... End Function or Sub() ... End Sub holds a whole body.\n" +
			"Function types describe them: Function(Integer, Integer) As Integer and Sub(String). A variable, parameter, field or result of such a type holds a lambda, and f(args) calls it; f() calls one without arguments. Such a value starts as Nothing, and calling Nothing raises error 91.\n" +
			"With a target type, parameters need no As; without one, every parameter needs As. Lambda parameters are always ByVal.\n" +
			"A lambda captures the local variables and parameters it uses: it shares them with the procedure, even after the procedure returns. Globals are used directly, and a lambda cannot use a ByRef parameter of its procedure. There is no AddressOf; pass a procedure as Function(a, b) Compare(a, b).",
		Example: `' Lambdas are function values; a lambda can capture the variables around it.
Function Apply(f As Function(Integer) As Integer, v As Integer) As Integer
    Return f(v)
End Function
Function MakeCounter() As Function() As Integer
    Dim n As Integer
    Return Function() As Integer
        n += 1
        Return n
    End Function
End Function
Dim twice As Function(Integer) As Integer = Function(x) x * 2
Dim shout As Sub(String) = Sub(s) Print UCase(s) & "!"
Dim tick As Function() As Integer = MakeCounter()
Print twice(21); Apply(twice, 5); Apply(Function(x) x + 100, 1)
shout("hello")
Print "ticks:"; tick(); tick(); tick()
Dim later As Sub()
Print "later is set: "; later IsNot Nothing
`,
	},
	{
		ID:       "generics",
		Title:    "Generics and collections",
		Keywords: []string{"Of", "List", "Map", "Set", "Queue", "Stack"},
		Body: "Class Box(Of T) and Function Pick(Of T)(a As T, b As T) As T are generic: T stands for a type given at the use, as in Dim b As Box(Of String) or Pick(Of Double)(1, 2.5). A call can leave out (Of ...) when every type parameter appears as T or T() in a parameter: Pick(3, 5). There are no constraints, generic interfaces or generic methods inside classes.\n" +
			"Built-in collections keep insertion order. List(Of T): Add, Insert, RemoveAt, Remove, RemoveAll(predicate), Contains, IndexOf, Sort(compare), ToArray, Count and list(i). Map(Of K, V): map(key) reads (error 9 when missing) and writes, ContainsKey, GetOrDefault, Remove, Keys() and Values(). Set(Of T): Add (False when present), Contains, Remove, ToList(). Queue(Of T): Enqueue, Dequeue, Peek; Stack(Of T): Push, Pop, Peek; both raise error 5 when empty.\n" +
			"Map keys and Set items are numbers, Booleans, Strings or enums. Every collection has Count and Clear().",
		Example: `' Generic procedures and classes take type parameters with (Of ...).
Function Largest(Of T)(items() As T, better As Function(T, T) As Boolean) As T
    Dim best As T = items(0)
    Dim i As Integer
    For i = 1 To UBound(items)
        If better(items(i), best) Then best = items(i)
    Next
    Return best
End Function
Class Pair(Of A, B)
    Public Head As A
    Public Tail As B
    Sub New(x As A, y As B)
        Head = x
        Tail = y
    End Sub
End Class
Dim nums() As Integer = {4, 9, 2}
Dim words() As String = {"fig", "banana", "kiwi"}
Print Largest(nums, Function(p, q) p > q); " "; Largest(words, Function(p, q) Len(p) > Len(q))
Dim age As Pair(Of String, Integer) = New Pair(Of String, Integer)("Ada", 36)
Print age.Head; age.Tail
Dim stock As New Map(Of String, Integer)
stock("apple") = 3
stock("apple") += 2
Dim jobs As New Queue(Of String)
jobs.Enqueue("wash")
jobs.Enqueue("dry")
Print stock("apple"); stock.GetOrDefault("pear", 0); " "; jobs.Dequeue(); jobs.Count
`,
	},
	{
		ID:       "for-each",
		Title:    "For Each and array literals",
		Keywords: []string{"For Each", "Each", "In"},
		Body: "For Each x As T In collection ... Next runs the body once per element, in order. Without As, an undeclared x becomes a new local of the element type; Next x may repeat the name.\n" +
			"It walks arrays of any rank (row by row), a List, and any class or TYPE with an Integer Count and a Default Item(Integer) property; Count is read once before the first pass. A Map or Set is walked through Keys(), Values() or ToList(), and a String cannot be walked.\n" +
			"An array literal {1, 2, 3} makes a new 0-based array: Dim xs() As Integer = {4, 5}, or For Each w As String In {\"a\", \"b\"}. Its element type comes from the target, else from the items; {} needs a target. Functions may return arrays: Function Pair() As Integer(). A last parameter ParamArray xs() As Integer packs the extra arguments of a call into a new array.",
		Example: `' For Each visits every element of an array, a List or a Keys() list.
Dim primes() As Integer = {2, 3, 5, 7}
Dim total As Integer
For Each p As Integer In primes
    total += p
Next
Print "sum of primes:"; total
Dim crew As New List(Of String)
crew.Add("Ada")
crew.Add("Grace")
For Each who As String In crew
    Print who; " has"; Len(who); " letters"
Next
Dim ages As New Map(Of String, Integer)
ages("Ada") = 36
ages("Alan") = 41
For Each person As String In ages.Keys()
    Print person; ages(person)
Next
For Each colour As String In {"red", "green", "blue"}
    Print colour; " ";
Next
Print
`,
	},
	{
		ID:       "exceptions",
		Title:    "Try, Catch and exceptions",
		Keywords: []string{"Try", "Catch", "When", "Finally", "End Try", "Exit Try", "Throw", "Exception", "RuntimeError", "Err"},
		Body: "Try ... Catch ... Finally ... End Try handles errors. When a statement in the Try block fails or throws, the first Catch clause whose type matches, and whose When condition is True, runs; Catch e alone means Catch e As Exception, and a bare Catch catches everything. Finally runs on every way out of the Try, including Exit Try and Return.\n" +
			"Throw New BadInput(\"no name\") raises an exception: an object of class Exception or a class that Inherits it. Exception has Message; a subclass passes its text with MyBase.New(text). Inside a Catch, Throw alone raises the caught exception again.\n" +
			"Runtime errors inside a program that uses Try or Throw become RuntimeError objects with Number and Message. Err.Number and Err.Description read the number and message of the last caught exception (1000 for other exceptions); they are 0 and \"\" before the first.\n" +
			"An exception nobody catches ends the program: a RuntimeError with its own number, any other exception with error 1000 (Unhandled exception) and its message. End, Stop, the run limits, stack overflow (28) and out of memory (7) cannot be caught.",
		Example: `' Try catches runtime errors and thrown exceptions; Finally always runs.
Class TooBig
    Inherits Exception
    Public Limit As Integer
    Sub New(n As Integer)
        MyBase.New("more than " & n)
        Limit = n
    End Sub
End Class
Dim slots(2) As Integer
Sub Store(i As Integer, v As Integer)
    If v > 99 Then Throw New TooBig(99)
    slots(i) = v
End Sub
Dim places() As Integer = {1, 5, 2}
Dim amounts() As Integer = {10, 20, 500}
Dim k As Integer
For k = 0 To 2
    Try
        Store(places(k), amounts(k))
        Print "stored"; amounts(k)
    Catch e As RuntimeError When e.Number = 9
        Print "error"; e.Number; ": "; e.Message
    Catch big As TooBig
        Print big.Message; ", limit"; big.Limit
    Finally
        Print "  pass"; k; " done"
    End Try
Next
Try
    Throw New Exception("plain trouble")
Catch ex As Exception
    Print "caught: "; ex.Message; ", Err.Number ="; Err.Number
End Try
`,
	},
}

// topics lists every topic in reference order: the P1 to P3 topics of
// topics.go (coreTopics), then the P4a language topics.
var topics = append(coreTopics, langTopics...)
```

Edit: `internal/wasbas/reference/topics.go`
Old:
```go
// topics lists the topics in reference order.
var topics = []topic{
```
New:
```go
// coreTopics lists the P1 to P3 topics in reference order. topics_lang.go
// appends the P4a language topics to form topics.
var coreTopics = []topic{
```

- [ ] **Step 5: Run the reference package**

```bash
gofmt -l internal/wasbas/reference
go vet ./internal/wasbas/reference/
go test ./internal/wasbas/reference/ -count=1
```
Expected:
- `gofmt -l` prints nothing. If it lists `topics_lang.go`, run `gofmt -w internal/wasbas/reference/topics_lang.go`. It only realigns struct keys and never touches string contents.
- `go vet` is silent.
- `ok  	aurago/internal/wasbas/reference`:
  - `TestTopics` sees 28 topics, each body ≤ 1200 runes;
  - `TestTopicExamplesRun` has 28 passing subtests, including `TestTopicExamplesRun/classes` … `TestTopicExamplesRun/exceptions`;
  - `TestSearchRanking`, `TestSearchLimit`, `TestSearchEmptyQueryListsTopics`, `TestDocumentShape` and `TestJSONPerLanguageAndETag` are unchanged.

If something fails:
- **An example reports a diagnostic or a runtime error:** fix only the example (rename, add a declaration), and keep its body text true.
- **The diagnostic contradicts Part 0:** for example `TryCast` from a class to an interface it does not implement, a TYPE built with `Coins(3)`, or `Dim x As New List(Of String)`. Stop and report the code, line and message.
- **The formatter changes an example:** the test prints `f.Text`. Copy that text into the example exactly.

- [ ] **Step 6: Add the i18n keys**

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.editor.kind_label": "label",
```
New:
```json
  "wasbas.editor.kind_label": "label",
  "wasbas.editor.kind_class": "class",
  "wasbas.editor.kind_interface": "interface",
  "wasbas.editor.kind_enum": "enum",
  "wasbas.editor.kind_method": "method",
  "wasbas.editor.kind_property": "property",
```

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.rt.91": "Object variable not set",
```
New:
```json
  "wasbas.rt.91": "Object variable not set",
  "wasbas.rt.1000": "Unhandled exception",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.editor.kind_label": "Sprungmarke",
```
New:
```json
  "wasbas.editor.kind_label": "Sprungmarke",
  "wasbas.editor.kind_class": "Klasse",
  "wasbas.editor.kind_interface": "Schnittstelle",
  "wasbas.editor.kind_enum": "Enum",
  "wasbas.editor.kind_method": "Methode",
  "wasbas.editor.kind_property": "Eigenschaft",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.rt.91": "Objektvariable nicht gesetzt",
```
New:
```json
  "wasbas.rt.91": "Objektvariable nicht gesetzt",
  "wasbas.rt.1000": "Unbehandelte Ausnahme",
```

Copy en.json over the 14 locales that must stay byte copies (`ui/desktop_wasbas_i18n_test.go:97`):
```bash
for l in cs da el es fr hi it ja nl no pl pt sv zh; do cp ui/lang/wasbas/en.json ui/lang/wasbas/$l.json; done
```
Expected: no output.

- [ ] **Step 7: IDE kinds in the checker, the tokenizer, the console and the runner bridge**

Edit: `ui/js/desktop/apps/wasbas/wasbas-check.js`
Old:
```js
//   - completion: keywords, types and builtins from the reference, with snippets, plus the declarations in scope
//     from the last index; fields after "."; labels after GoTo/Restore; types after As;
```
New:
```js
//   - completion: keywords, types and builtins from the reference, with snippets, plus the declarations in scope
//     from the last index (inside a method also the members of its class); members after "."; labels after
//     GoTo/Restore; types, classes, interfaces and enums after As;
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-check.js`
Old:
```js
    const PROC_START_RE = /^\s*(?:(?:static|shared)\s+)*(?:sub|function)\s+([\p{L}_][\p{L}\p{Nd}_]*)/iu;
    const PROC_END_RE = /^\s*end\s+(?:sub|function)(?![\p{L}\p{Nd}_])/iu;
    const END_BLOCK_RE = /^\s+(?:if|select|sub|function|type)(?![\p{L}\p{Nd}_])/iu;
    const RESULT_TYPE_RE = /\)\s*As\s+([\p{L}_][\p{L}\p{Nd}_]*)\s*$/iu;
    const PROC_TYPE_RE = /^(?:sub|function)\s*\(/i;
    const DECL_ICONS = { variable: 'variable', constant: 'constant', parameter: 'variable', sub: 'function', function: 'function', type: 'class', field: 'property', label: 'text' };
```
New:
```js
    // A method header may start with modifiers (P4a); MustOverride and interface members have no body, so they are
    // not listed here.
    const PROC_START_RE = /^\s*(?:(?:public|private|protected|shared|static|overridable|overrides)\s+)*(?:sub|function)\s+([\p{L}_][\p{L}\p{Nd}_]*)/iu;
    const PROC_END_RE = /^\s*end\s+(?:sub|function)(?![\p{L}\p{Nd}_])/iu;
    const END_BLOCK_RE = /^\s+(?:if|select|sub|function|type|class|interface|enum|property|get|set|operator|try)(?![\p{L}\p{Nd}_])/iu;
    const RESULT_TYPE_RE = /\)\s*As\s+([\p{L}_][\p{L}\p{Nd}_]*)\s*$/iu;
    const PROC_TYPE_RE = /^(?:sub|function)\s*\(/i;
    const DECL_ICONS = {
        variable: 'variable', constant: 'constant', parameter: 'variable', sub: 'function', function: 'function', type: 'class',
        class: 'class', interface: 'interface', enum: 'enum', method: 'method', property: 'property', field: 'property', label: 'text'
    };
    // TYPE_KINDS name a declared type; MEMBER_KINDS follow "x." (constants: enum members and class or TYPE Consts).
    // Constructors (New) and operators are "method" declarations that no code reaches by name.
    const TYPE_KINDS = new Set(['type', 'class', 'interface', 'enum']);
    const MEMBER_KINDS = new Set(['field', 'method', 'property', 'constant']);
    const NOT_MEMBER_NAMES = new Set(['new', 'mod', 'not', 'and', 'or', 'xor']);
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-check.js`
Old:
```js
            case 'label': return t('wasbas.editor.kind_label');
            default: return t('wasbas.editor.kind_variable');
```
New:
```js
            case 'label': return t('wasbas.editor.kind_label');
            case 'class': return t('wasbas.editor.kind_class');
            case 'interface': return t('wasbas.editor.kind_interface');
            case 'enum': return t('wasbas.editor.kind_enum');
            case 'method': return t('wasbas.editor.kind_method');
            case 'property': return t('wasbas.editor.kind_property');
            default: return t('wasbas.editor.kind_variable');
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-check.js`
Old:
```js
    // containerOf(index, procName, path) -> decl id of the top-level Sub/Function procName (the same file first), or -1.
    function containerOf(index, procName, path) {
        if (!index || !procName) return -1;
        const name = lower(procName);
        let found = -1;
        for (const d of list(index.decls)) {
            if (!d || (d.kind !== 'sub' && d.kind !== 'function') || d.container !== -1 || lower(d.name) !== name) continue;
            if (d.file === path) return d.id;
            if (found < 0) found = d.id;
        }
        return found;
    }

    // visibleDecls(index, {container, path, line, col, fresh}) -> declarations usable at the cursor: the top level
    // and the enclosing procedure (no fields, no labels). With a fresh index, block scopes of the current file must
    // contain the cursor. Locals come first and shadow globals of the same name.
    function visibleDecls(index, scope) {
        if (!index) return [];
        const s = scope || {};
        const container = typeof s.container === 'number' ? s.container : -1;
        const picked = list(index.decls).filter(d => {
            if (!d || d.kind === 'field' || d.kind === 'label') return false;
            if (d.container !== -1 && d.container !== container) return false;
            if (s.fresh && d.file === s.path && !wholeFile(d.scope)) return rangeHas(d.scope, s.line, s.col, true);
            return true;
        });
        const ordered = picked.filter(d => d.container === container).concat(picked.filter(d => d.container !== container));
```
New:
```js
    // containerOf(index, procName, path) -> decl id of the top-level Sub/Function or the method procName (the same
    // file first), or -1. Methods of different classes may share a name; then the first one wins.
    function containerOf(index, procName, path) {
        if (!index || !procName) return -1;
        const name = lower(procName);
        let found = -1;
        for (const d of list(index.decls)) {
            if (!d || lower(d.name) !== name) continue;
            const proc = (d.kind === 'sub' || d.kind === 'function') && d.container === -1;
            if (!proc && d.kind !== 'method') continue;
            if (d.file === path) return d.id;
            if (found < 0) found = d.id;
        }
        return found;
    }

    // ownerOf(index, container) -> id of the class or TYPE whose method or property is container, or -1.
    function ownerOf(index, container) {
        if (container < 0) return -1;
        const d = list(index.decls).find(x => x && x.id === container);
        return d && (d.kind === 'method' || d.kind === 'property') ? d.container : -1;
    }

    // visibleDecls(index, {container, path, line, col, fresh}) -> declarations usable at the cursor: the top level,
    // the enclosing procedure and, inside a method, the members of its class or TYPE (no other fields or members, no
    // labels). With a fresh index, block scopes of the current file must contain the cursor. Locals come first, then
    // the members; both shadow globals of the same name.
    function visibleDecls(index, scope) {
        if (!index) return [];
        const s = scope || {};
        const container = typeof s.container === 'number' ? s.container : -1;
        const owner = ownerOf(index, container);
        const picked = list(index.decls).filter(d => {
            if (!d || d.kind === 'label') return false;
            if (owner >= 0 && d.container === owner) return namedMember(d);
            if (d.kind === 'field') return false;
            if (d.container !== -1 && d.container !== container) return false;
            if (s.fresh && d.file === s.path && !wholeFile(d.scope)) return rangeHas(d.scope, s.line, s.col, true);
            return true;
        });
        const rank = d => (d.container === container ? 0 : owner >= 0 && d.container === owner ? 1 : 2);
        const ordered = [0, 1, 2].flatMap(r => picked.filter(d => rank(d) === r));
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-check.js`
Old:
```js
    function fieldsOf(index, typeName) {
        if (!index || !typeName) return [];
        const name = lower(typeName);
        const type = list(index.decls).find(d => d && d.kind === 'type' && lower(d.name) === name);
        if (!type) return [];
        return list(index.decls).filter(d => d && d.kind === 'field' && d.container === type.id);
    }
```
New:
```js
    // namedMember(d): a member that code reaches by name; constructors and operators are not.
    function namedMember(d) {
        return !NOT_MEMBER_NAMES.has(lower(d.name)) && WORD_VALID_RE.test(String(d.name == null ? '' : d.name));
    }

    // fieldsOf(index, typeName) -> what may follow "x." for a value of the declared TYPE, class, interface or enum
    // typeName: its fields, methods, properties and constants (enum members). Inherited members are not listed.
    function fieldsOf(index, typeName) {
        if (!index || !typeName) return [];
        const name = lower(typeName);
        const type = list(index.decls).find(d => d && TYPE_KINDS.has(d.kind) && lower(d.name) === name);
        if (!type) return [];
        return list(index.decls).filter(d => d && MEMBER_KINDS.has(d.kind) && d.container === type.id && namedMember(d));
    }
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-check.js`
Old:
```js
    function procSnippet(index, decl) {
        const params = procParams(index, decl.id);
        if (!params.length) return '';
        const fields = params.map(p => snippetField(p.name)).join(', ');
        return decl.kind === 'function' ? decl.name + '(' + fields + ')' : decl.name + ' ' + fields;
    }
```
New:
```js
    // returnsValue(decl): a Function, or a method whose index type is a Function type ("Function(Integer) As Long").
    function returnsValue(decl) {
        return decl.kind === 'function' || (decl.kind === 'method' && /^function/i.test(String(decl.type || '')));
    }

    function procSnippet(index, decl) {
        const params = procParams(index, decl.id);
        if (!params.length) return '';
        const fields = params.map(p => snippetField(p.name)).join(', ');
        return returnsValue(decl) ? decl.name + '(' + fields + ')' : decl.name + ' ' + fields;
    }
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-check.js`
Old:
```js
            case 'type': return 'Type ' + name;
            case 'label': return name + ':';
```
New:
```js
            case 'type': return 'Type ' + name;
            case 'class': return 'Class ' + name;
            case 'interface': return 'Interface ' + name;
            case 'enum': return 'Enum ' + name;
            case 'property': return 'Property ' + name + (type ? ' As ' + type : '');
            case 'method': return declText({ name, type, kind: returnsValue(decl) ? 'function' : 'sub' });
            case 'label': return name + ':';
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-check.js`
Old:
```js
        if (decl.kind === 'sub' || decl.kind === 'function') {
            appendList(box, t, procParams(index, decl.id).map(p => p.name + (p.type ? ' As ' + p.type : '')));
            const result = decl.kind === 'function' ? RESULT_TYPE_RE.exec(String(decl.type || '')) : null;
```
New:
```js
        if (decl.kind === 'sub' || decl.kind === 'function' || decl.kind === 'method') {
            appendList(box, t, procParams(index, decl.id).map(p => p.name + (p.type ? ' As ' + p.type : '')));
            const result = returnsValue(decl) ? RESULT_TYPE_RE.exec(String(decl.type || '')) : null;
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-check.js`
Old:
```js
            const snippet = decl.kind === 'sub' || decl.kind === 'function' ? procSnippet(index, decl) : '';
```
New:
```js
            const snippet = decl.kind === 'sub' || decl.kind === 'function' || decl.kind === 'method' ? procSnippet(index, decl) : '';
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-check.js`
Old:
```js
            const user = index ? list(index.decls).filter(d => d && d.kind === 'type' && d.container === -1).map(d => declOption(d, index)) : [];
```
New:
```js
            const user = index ? list(index.decls).filter(d => d && TYPE_KINDS.has(d.kind) && d.container === -1).map(d => declOption(d, index)) : [];
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js`
Old:
```js
    const DEFINING = new Set(['sub', 'function', 'type']);
```
New:
```js
    // The name after these keywords is a definition. P4a adds class, interface, enum, property and operator; an
    // operator symbol is no identifier, so "operator" never marks one.
    const DEFINING = new Set(['sub', 'function', 'type', 'class', 'interface', 'enum', 'property', 'operator']);
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-console.js`
Old:
```js
    function runtimeMessage(t, error) {
        const e = error || {};
        const key = 'wasbas.rt.' + (Number(e.number) || 0);
        const text = t(key);
        return text !== key ? text : String(e.message || '');
    }
```
New:
```js
    // runtimeMessage localizes the error through wasbas.rt.<n>, else keeps the runner's English message. An uncaught
    // exception (error 1000, P4a) carries its own message as detail, shown after the localized text.
    function runtimeMessage(t, error) {
        const e = error || {};
        const key = 'wasbas.rt.' + (Number(e.number) || 0);
        const text = t(key);
        if (text === key) return String(e.message || '');
        return e.detail ? text + ': ' + String(e.detail) : text;
    }
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-run.js`
Old:
```js
    function cleanError(raw) {
        if (!isObject(raw) || !isInt(raw.number)) return null;
        return {
            number: raw.number,
            message: clip(raw.message, 400),
            line: isInt(raw.line) ? raw.line : 0,
            col: isInt(raw.col) ? raw.col : 0,
            file: clip(raw.file, 240),
        };
    }
```
New:
```js
    // cleanError keeps the fields of a runtime error, and detail (the message of an uncaught exception, error 1000)
    // only when the runner sent one.
    function cleanError(raw) {
        if (!isObject(raw) || !isInt(raw.number)) return null;
        const error = {
            number: raw.number,
            message: clip(raw.message, 400),
            line: isInt(raw.line) ? raw.line : 0,
            col: isInt(raw.col) ? raw.col : 0,
            file: clip(raw.file, 240),
        };
        if (typeof raw.detail === 'string' && raw.detail) error.detail = clip(raw.detail, 400);
        return error;
    }
```

- [ ] **Step 8: Run the i18n and IDE guards**

```bash
go test ./ui -run '(?i)(TestWasBasTranslations|TestWasBasScriptKeysExist|TestWasBasPanelModulesKeepTheirContracts)' -count=1
```
Expected: `ok  	aurago/ui`. The frozen kind texts, `wasbas.rt.1000` and the 14 byte copies pass. Every new `t('wasbas.editor.kind_…')` in `wasbas-check.js` exists in en.json. The console still contains its contract strings.

```bash
node scripts/wasbas/test-editor-unit.mjs
node scripts/wasbas/test-desktop-console.mjs
node scripts/wasbas/test-runner-unit.mjs
wc -l ui/js/desktop/apps/wasbas/wasbas-check.js ui/js/desktop/apps/wasbas/wasbas-lang.js ui/js/desktop/apps/wasbas/wasbas-console.js ui/js/desktop/apps/wasbas/wasbas-run.js
```
Expected:
- each script ends with its "… checks OK" line and exit code 0. The editor checks on `visibleDecls`, `containerOf`, `fieldsOf`, `procSnippet`, `kindLabel` and `declText` pass unchanged, because their index has no method, so `ownerOf` gives -1;
- every file has fewer than 1100 lines (`wasbas-check.js` has about 845).

`test-runner-unit.mjs` belongs to E5. If E5 is editing it and it fails on a runner check, report the failing check and do not edit the file.

- [ ] **Step 9: Documentation and the agent manual**

Edit: `documentation/wasbas.md`
Old:
```markdown
- `locate`, `color` and `width` return 0, or 5 for an invalid argument.
```
New:
```markdown
- `locate`, `color` and `width` return 0, or 5 for an invalid argument.
- P4a adds two `core.js` imports to module `wb` for exceptions (see Language (P4a)): `err_take` returns and clears the error number that a failed statement import recorded, and `rt_exc(number, stmt, message)` reports an uncaught exception (never returns). The registry then holds 79 imports.
```

Edit: `documentation/wasbas.md`
Old:
```markdown
### Number formatting
```
New:
```markdown
### Language (P4a)

P4a adds the modern language: classes, interfaces, enums, lambdas, generics, the built-in collections, `For Each` and exceptions. The reference topics `classes`, `properties`, `enums`, `lambdas`, `generics`, `for-each` and `exceptions` describe it for programmers; this section covers how it is built.

- **Surface.**
  - **Classes** have fields, `Sub New` constructors, methods, properties (auto, full, `ReadOnly`, indexed, one `Default`), operators and `Shared` members.
    - Inheritance is single, with `Overridable`, `Overrides`, `MustOverride`, `MustInherit` and `NotInheritable`.
    - Fields declared with `Dim` or without a modifier are Private; the other members are Public.
  - **TYPEs** gain methods, `Sub New`, properties, operators and `Const`. `T(args)` builds a TYPE value; there is no `New` for TYPEs.
  - **Interfaces** are implemented implicitly by name and signature. There is no `Implements I.M` and no interface inheritance.
  - **Enums** are Integer constants of their own type.
  - **`Nothing`** is the default value of every type. `Is`/`IsNot`, `TypeOf x Is T`, `DirectCast`, `TryCast` and `CType` work on classes and interfaces.
  - **Lambdas**, single-line and multi-line, have the structural function types `Function(A) As R` and `Sub(A)`. There is no `AddressOf`.
  - **Generics:** generic classes and module-level generic procedures (`Of`). Type arguments are inferred only from parameters typed `T` or `T()`.
  - **Calls and arrays:** user overloads, named arguments (`name:=value`), `ParamArray`, array literals `{...}`, array results and `For Each`.
  - **Exceptions:** `Try`/`Catch`/`When`/`Finally`/`End Try`, `Throw`, `Exit Try`, and the read-only `Err.Number` and `Err.Description`.
  - **Keywords:** 17 new reserved words bring the keyword count to 80. The modifiers and `Of`, `Each`, `In`, `Get`, `Set` and `When` stay contextual identifiers.
- **Class layout.**
  - The root is `$Object = struct {cid i32}`. Each class is a non-final struct subtype of its base, or of `$Object`. Its fields are `cid`, then the base fields, then its own.
  - Class ids are assigned in DFS preorder over the inheritance forest: prelude modules first, then modules in init order.
    - `C.ID`..`C.Last` covers the subtree, so `TypeOf x Is C` is a range test on `cid`.
    - Interface tests call a generated `$isa_<I>`.
  - Interface values and `Nothing` are `(ref null $Object)` in IR, and `Is` compiles to `ref.eq`.
  - **Construction.** `New C(args)` allocates with every field at its `Nothing` value, then runs the constructor: the base constructor, then this class's field initializers, then the body.
  - TYPE methods take the struct reference as `Me`, so they change the value in place.
- **Dispatchers.** WasBas uses no vtables, itables or `call_ref`. Indirect calls go through generated IR functions that make direct calls:
  - `$virt_...`: one per (static receiver class, method). It switches on `cid` and calls each override after a `ref.cast`.
  - `$iface_...`: one per (interface, member). It switches on `cid` over all classes.
  - `$call_<k>`: one per function signature. It switches on the closure's `fid`.
    - A closure is `$Closure {fid i32, env (ref null $Env)}`.
    - A captured local lives in a cell `$Cell_<k> {v}`.
  - The dispatchers are ordinary functions, so the call graph, `pruneUnreachable`, `maySuspend`, SCC fuel and the resume frames need no change.
  - Class hierarchy analysis calls a method directly when the receiver's subtree has one implementation. `MyBase` calls are always direct.
- **Catchable mode.** Exceptions use software unwinding, with no wasm exception handling.
  - **Which programs.** A program is catchable when a user module contains `Try` or `Throw`. Every other program compiles exactly as before, and its errors still trap through `wb.rt_error`.
  - **Which functions.** In a catchable program, every function lowered from source runs in catchable mode: user and prelude modules, generic instances, class members, init procedures and lambdas.
    - A raise point, or the test after a call, branches to the innermost handler or to the function's unwind exit.
    - The exception in flight lives in the global `$wb_exc`.
  - **Host imports.** `$main` starts with `call.host wb.err_take`. A host import that fails at a statement records the error number instead of throwing, and the `wb.err_take` test after the call turns it into an exception.
  - **Uncaught exceptions.** A runtime error becomes `New RuntimeError(number)`.
    - An uncaught `RuntimeError` is reported with its number and statement, as before.
    - Any other uncaught exception is runtime error 1000 "Unhandled exception" with the exception's message (`wb.rt_exc`). The IDE console shows the message after the localized text.
  - **`Finally`** runs on the normal path, on the exception path, and on `Exit`, `Return` or `Continue` out of the `Try`.
    - Those statements store a pending action, which the end of the `Finally` dispatches.
    - `$wb_exc` stays clear while a `Finally` runs.
  - **Uncatchable.** Stack overflow (28), out of memory (7), `Stop`, `End`, input exhaustion, the step, time and frame limits, and traps stay fatal and skip `Finally`.
- **Prelude.** `internal/wasbas/prelude` embeds three WasBas modules: `exceptions` (`Exception`, `RuntimeError`), `collections` (`List`, `Map`, `Set`, `Queue`, `Stack`) and `vec` (`Vec2`, `Vec3`).
  - **Inclusion.** A module takes part only when a user module mentions one of its public names, case-insensitively. `exceptions` is also included when a user module contains `Try` or `Throw`. A program that mentions none compiles byte for byte as before.
  - **Names.** The module key is `@prelude/<name>`, the IR prefix `@<name>`, and the source path `@prelude/<name>.bas`.
    - Public prelude names are found after local, module and imported names and before builtins; a user declaration with the same name wins.
    - Names starting with `__` are reserved.
  - **Index and errors.** Prelude declarations never appear in the symbol index. A runtime error raised in prelude code reports the prelude statement (`@prelude/collections.bas`).
  - **Intrinsics.** `__Equals`, `__Hash` and `__Raise` exist only inside the prelude. `Err`, `Exception` and `RuntimeError` are not builtins.
- **Runtime errors.**
  - 9: a collection index out of range, or a missing `Map` key.
  - 5: an empty `Queue` or `Stack`.
  - 13: a failed `DirectCast` or `CType` on classes.
  - 91: a member access or call on `Nothing`, including a `Nothing` function value.
  - 1000: an uncaught exception that is not a runtime error.
- **IDE.** The symbol index reports the kinds `class`, `interface`, `enum`, `method` (constructors and operators too) and `property`. Members name their class, TYPE or enum as container. `wasbas-check.js`:
  - labels the new kinds;
  - lists members after `.`;
  - offers classes, interfaces and enums after `As`;
  - inside a method, also offers the members of its class (not inherited ones).
- **P4a and P4b** (P4a-2).
  - P4a is this modern language. It brings the conformance corpus to at least 300 programs (`cls_`, `fn_`, `gen_`, `exc_`) and adds gallery demo 19, Star Garden.
  - P4b adds the QB dialect:
    - the small integer types `Byte`, `SByte`, `Short`, `UShort`, `UInteger` and `ULong`;
    - `On Error`/`Resume`/`Erl`, and `RuntimeError.Line` and `.File`;
    - `PLAY`, `DRAW`, `PAINT`, `SCREEN` modes and `PRINT USING`;
    - storage-backed `OPEN`;
    - a 30-program QB corpus, and at least 400 conformance programs.

### Number formatting
```

Edit: `prompts/tools_manuals/wasbas.md`
Old:
```markdown
- **Graphics, input and sound:** see the next section. When unsure whether a statement or builtin exists, ask `docs` (topics `graphics`, `game-loop` and `sound`).
```
New:
```markdown
- **Classes:** `Class Name ... End Class` with fields, `Sub New` constructors, methods, properties and operators.
  - `New Name(args)` makes an object. Variables hold references, and `Nothing` is the empty reference (error 91 when used).
  - Fields declared with `Dim` are Private; other members are Public.
  - Also: `Me`, `MyBase.Method()`, `MyBase.New(...)` (the first line of a constructor), `Inherits Base`, `Overridable`/`Overrides`, `MustInherit`/`MustOverride`, `NotInheritable`, `Shared`, `Protected`.
- **Properties and TYPE members:**
  - A property is either `Property X As T` (auto) or has `Get ... End Get` and `Set(value As T) ... End Set`. `ReadOnly` drops `Set`.
  - One `Default Property Item(i As Integer)` makes `obj(i)` work.
  - Operators: `Operator +(a As T, b As T) As T`.
  - A TYPE may hold methods, `Sub New` (`Pt(1, 2)` builds one; there is no `New` for TYPEs), properties and operators.
- **Interfaces:** `Interface IName ... End Interface` lists members without bodies. `Implements IName` in a class needs them as Public members with the same signatures.
  - Comparisons and casts: `a Is b`, `IsNot`, `TypeOf x Is T`, `CType`.
  - `DirectCast(x, T)` raises error 13 on a wrong class; `TryCast(x, T)` gives `Nothing` instead.
- **Enums:** `Enum Light ... End Enum`. `Light.Red` is an Integer constant of type `Light`; convert with `CInt(v)` and `CType(n, Light)`.
- **Lambdas:**
  - Forms: `Function(x) x * 2`, `Sub(s) Print s`, and multi-line `Function(a As Integer) As Integer ... End Function`.
  - Function types are `Function(Integer) As Integer` and `Sub(String)`, and `f(3)` calls one.
  - Lambdas capture local variables. There is no `AddressOf`: wrap a procedure in a lambda.
- **Generics:** `Class Box(Of T)`, `Function Pick(Of T)(a As T, b As T) As T`. Use `New Box(Of Integer)()`, `Pick(Of Double)(1, 2)`, or the inferred `Pick(3, 5)`.
- **Collections** (built in, no import):
  - `List(Of T)`: `Add`, `Insert`, `RemoveAt`, `Remove`, `RemoveAll(predicate)`, `Contains`, `IndexOf`, `Sort(comparison)`, `ToArray`, `Count`, `xs(i)`.
  - `Map(Of K, V)`: `m(key)` (error 9 for a missing key), `ContainsKey`, `GetOrDefault`, `Remove`, `Keys()`, `Values()`.
  - `Set(Of T)`, `Queue(Of T)` and `Stack(Of T)`. An empty Queue or Stack raises error 5.
  - The TYPEs `Vec2`/`Vec3`, with operators, `Length()`, `Dot()` and `Normalized()`.
  - Example: `Dim xs As New List(Of Integer)`.
- **`For Each`:** `For Each x As T In e ... Next` walks arrays, Lists, and classes with `Count` and a `Default Item`. Walk a Map with `Keys()` or `Values()`.
  - Array literals: `{1, 2, 3}`. Functions may return arrays.
  - Calls: user overloads, named arguments `name:=value`, and a last `ParamArray xs() As T` parameter.
- **`Try`:** `Try ... Catch e As RuntimeError When e.Number = 9 ... Catch e As Exception ... Finally ... End Try`.
  - `Throw New MyError("text")` throws a class that `Inherits Exception` and passes its text with `MyBase.New(text)`.
  - `Throw` alone rethrows inside `Catch`, and `Exit Try` leaves the block.
  - Read the error with `e.Message`, `Err.Number` and `Err.Description` (read-only).
- **Graphics, input and sound:** see the next section.

When unsure whether a statement or builtin exists, ask `docs`. Its topics include `graphics`, `game-loop`, `sound`, `classes`, `properties`, `enums`, `lambdas`, `generics`, `for-each` and `exceptions`.
```

Edit: `prompts/tools_manuals/wasbas.md`
Old:
```markdown
A runtime error stops the program.
```
New:
```markdown
An uncaught runtime error stops the program; inside `Try` it is a `RuntimeError` with `Number` and `Message`, and any other uncaught exception ends the run with error 1000.
```

```bash
go test ./internal/agent -run '(?i)(WasBasManualExamples|ToolSchemaManualSync)' -count=1
```
Expected: `ok  	aurago/internal/agent`. `TestWasBasManualExamplesAreValidCalls` still finds its JSON examples (this task adds none), and they all run. `TestToolSchemaManualSync` is unchanged.

- [ ] **Step 10: Empty the pending set**

Deleting the set is the test change. After it, `TestCoverage` requires an expectation for every P4a WB1–WB4 code:
- A: WB1031, WB1032;
- B1–B5: WB2122–WB2132, WB2201–WB2216;
- C2–C3: WB2217–WB2220, WB2301;
- E1: WB2401–WB2404.

WB5009 is WB5, so `needsExpect` never asked for it.

Run the impact step for `needsExpect` (Step 3) first.

Edit: `internal/wasbas/sema/coverage_test.go`
Old:
```go
func needsExpect(code diag.Code) bool {
	if pendingP4a[code] {
		return false
	}
	switch code {
```
New:
```go
func needsExpect(code diag.Code) bool {
	switch code {
```

Edit: `internal/wasbas/sema/coverage_test.go`
Old:
```go
// pendingP4a lists the 39 P4a codes (Part 0 section 10). Their expectation
// files arrive with later tasks; a code with an expectation passes anyway.
// Part F's last task empties the set.
var pendingP4a = map[diag.Code]bool{
	"WB1031": true, "WB1032": true,
	"WB2122": true, "WB2123": true, "WB2124": true, "WB2125": true, "WB2126": true, "WB2127": true,
	"WB2128": true, "WB2129": true, "WB2130": true, "WB2131": true, "WB2132": true,
	"WB2201": true, "WB2202": true, "WB2203": true, "WB2204": true, "WB2205": true, "WB2206": true,
	"WB2207": true, "WB2208": true, "WB2209": true, "WB2210": true, "WB2211": true, "WB2212": true,
	"WB2213": true, "WB2214": true, "WB2215": true, "WB2216": true, "WB2217": true, "WB2218": true,
	"WB2219": true, "WB2220": true,
	"WB2301": true,
	"WB2401": true, "WB2402": true, "WB2403": true, "WB2404": true,
	"WB5009": true,
}

// TestCoverage requires every WB1-WB4 catalog code to appear in an expectation
```
New:
```go
// TestCoverage requires every WB1-WB4 catalog code to appear in an expectation
```

The Old blocks are B0's text. If an earlier task changed the map, delete the whole `pendingP4a` declaration with its comment, and the `if pendingP4a[code]` hook, as they stand. After that, `git grep -n pendingP4a -- internal/wasbas` must print nothing.

```bash
git grep -n pendingP4a -- internal/wasbas
go test ./internal/wasbas/sema/ -run '(?i)(TestCoverage)' -count=1
```
Expected:
- `git grep` prints nothing;
- `ok  	aurago/internal/wasbas/sema`.

If `TestCoverage` fails with `catalog codes without a sema expectation: WB…`, the listed code's owning task is missing its expectation file. Stop and report the code and its owner (section 10 table). Do not bring the set back.

- [ ] **Step 11: Format and vet the touched Go packages**

```bash
gofmt -l internal/wasbas/reference internal/wasbas/sema ui/desktop_wasbas_i18n_test.go
go vet ./internal/wasbas/reference/ ./internal/wasbas/sema/
```
Expected: `gofmt -l` prints nothing; `go vet` is silent. If gofmt lists `ui/desktop_wasbas_i18n_test.go`, run `gofmt -w ui/desktop_wasbas_i18n_test.go`; only the alignment of the frozen-text map changes.

- [ ] **Step 12: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): P4a reference topics, docs, IDE kinds and error 1000 text" -m "Seven language topics after sound, a Language (P4a) documentation section, the agent manual's Language list, the IDE declaration kinds with labels, icons and member completion, wasbas.rt.1000 with the exception message in the console, and an empty pending set in TestCoverage." -- internal/wasbas/reference/topics_lang.go internal/wasbas/reference/topics.go internal/wasbas/reference/reference_test.go ui/desktop_wasbas_i18n_test.go ui/lang/wasbas/cs.json ui/lang/wasbas/da.json ui/lang/wasbas/de.json ui/lang/wasbas/el.json ui/lang/wasbas/en.json ui/lang/wasbas/es.json ui/lang/wasbas/fr.json ui/lang/wasbas/hi.json ui/lang/wasbas/it.json ui/lang/wasbas/ja.json ui/lang/wasbas/nl.json ui/lang/wasbas/no.json ui/lang/wasbas/pl.json ui/lang/wasbas/pt.json ui/lang/wasbas/sv.json ui/lang/wasbas/zh.json ui/js/desktop/apps/wasbas/wasbas-check.js ui/js/desktop/apps/wasbas/wasbas-lang.js ui/js/desktop/apps/wasbas/wasbas-console.js ui/js/desktop/apps/wasbas/wasbas-run.js documentation/wasbas.md prompts/tools_manuals/wasbas.md internal/wasbas/sema/coverage_test.go
```
Expected:
- detect-changes lists:
  - the reference topics;
  - the checker helpers (`kindLabel`, `containerOf`, `visibleDecls`, `fieldsOf`, `procSnippet`, `declText`, `declInfo`);
  - `runtimeMessage`, `cleanError` and `needsExpect`.

  Partial or UNKNOWN is normal for WasBas. If it reports `partial: true` or `truncated: true`, run it again before committing.
- The helper prints the new commit on `main`.

## Self-review

**Spec coverage:**
- **Exit criterion 2 and §11.1 → F1:**
  - 19 programs bring the corpus to 300;
  - `TestCorpusCounts` enforces `cls_` ≥ 30, `fn_` ≥ 20, `gen_` ≥ 25, `exc_` ≥ 22 and a total ≥ 300.
- **§11.2 → F2.** Star Garden is demo 19 (order 19, tags `game` and `modern`). It has:
  - one `main.bas` of 296 lines, with an own LCG and no `Rnd`;
  - 600 headless frames with a key script, and `expect.log`;
  - `wantDemos = 19`.
- **§11.3 → F3:**
  - the seven topics, in order after `sound`;
  - `### Language (P4a)` with the class layout, dispatchers, catchable mode, prelude and the P4a-2 split;
  - the new `wb` imports;
  - the manual's Language list (classes, interfaces, enums, lambdas, generics, collections, `For Each`, `Try`);
  - the five IDE kinds with labels, icons and filters;
  - the `DEFINING` words;
  - the i18n keys in all 16 files.
- **§3 row F:**
  - the frozen kind list;
  - the runtime range including 1000;
  - the empty pending set, deleted by the last task in F.
- **E's notes for Part F:**
  - `wasbas.rt.1000` and the scan;
  - the console detail (change request 8, F change request 2);
  - the topic, doc and manual items for exceptions;
  - `Err`, `Exception` and `RuntimeError` described as non-builtins;
  - the reserved `__` names in the doc;
  - Star Garden's catchable headroom, handled in F2.
- **§12 F rows:** only the listed tests are added. The JS changes rely on the existing editor, console and runner unit scripts.

**Placeholder scan:**
- Every `File:` block is complete, with no TBD or TODO. `...` appears only in prose, topic bodies and comments.
- Old blocks are copied from the current files. The exceptions:
  - `coverage_test.go` is copied from B0's plan text (Step 10 gives the fallback);
  - en.json and de.json use the `kind_label` and `rt.91` lines, which B0's diagnostic inserts do not touch.
- Every command has an `Expected:` line. Every edited function has an impact step with a scoped `git grep` fallback.

**Type and name consistency:**
- **Go names:**
  - `langTopics`, `coreTopics` and `topics` (the latter is still used by `Search`, `build` and the tests);
  - `needsExpect` loses only its hook.
- **Kinds** follow B5's `indexTypeKind` and `indexMemberKind`:
  - `class`, `interface` and `enum` for types;
  - `field`, `constant`, `method` and `property` for members;
  - methods have the index type `Sub(…)` or `Function(…) As T` (B5's `TestIndexClasses`: `method Add "Sub(Integer)"`).
- **i18n keys:** `wasbas.editor.kind_class|kind_interface|kind_enum|kind_method|kind_property` and `wasbas.rt.1000` are the same in:
  - `kindLabel`;
  - en.json and de.json;
  - `wasbasFrozenText`;
  - the en text (class, interface, enum, method, property, "Unhandled exception");
  - the de text (Klasse, Schnittstelle, Enum, Methode, Eigenschaft, "Unbehandelte Ausnahme").
- **Test names:** `TestTopics`, `TestTopicExamplesRun`, `TestWasBasTranslations`, `TestWasBasManualExamplesAreValidCalls`, `TestCoverage`, `TestCorpusCounts`, `TestDemos/all/stargarden`.

**Assumptions about E:**
- **E1:**
  - `diag.RuntimeMessage(1000)` = "Unhandled exception" (E change request 5);
  - `p4a_try.bas` holds WB2401–WB2404.
- **E3–E4:**
  - catchable lowering runs in `interp` at L1, so the `exceptions` example ends with `StopDone`;
  - a runtime error inside a callee is caught as a `RuntimeError`;
  - `Err.Number` is 1000 after catching a plain `Exception` (`__ErrNumber`, E change request 4);
  - E4 adds at least 8 more `exc_` programs, and rtlib errors are catchable after E4. F1 relies on both.
- **E5:**
  - the runner puts the exception message in `error.detail` inside `wb:exit` (E change request 8). If E5 puts it elsewhere, the console shows only the localized "Unhandled exception";
  - E5 owns `runner.js` and `test-runner-unit.mjs`. F3 only runs the latter, and `cleanError` adds `detail` only when it is present.
- **No overlap:** no E task touches `ui/lang/wasbas/*.json`, the i18n test, `internal/wasbas/reference` or the IDE scripts.

### Task F4: Editor blocks for P4a

**Precondition:** F3 is committed. F3 changed `DEFINING` in `wasbas-lang.js`; F4's Old texts are elsewhere in that file.

**Files:**
- Modify: `ui/js/desktop/apps/wasbas/wasbas-lang.js`:
  - the header comment and `INDENT_ON_INPUT`;
  - the scanner constants: `LEAD_RE` becomes `WORD_RE`, and `CLOSERS`, `MOD_WORDS`, `DECL_WORDS`, `MEMBER_HOSTS` and the lambda patterns are new or changed;
  - the new helpers `statementLead`, `closingParen`, `balanced`, `isAccessor` and `lambdaKind`;
  - `analyze`.
- Modify: `scripts/wasbas/test-editor-unit.mjs` (two checks).
- Test: `node scripts/wasbas/test-editor-unit.mjs`

Notes:
- **The scanner follows the P4a formatter** (A5 `internal/wasbas/format/layout.go`, levels as in `TestP4aRoundTrip`):
  - Modifier words (A5 `modWords` plus `Shared`) are skipped only in front of a declaration keyword (A5 `skipMods`). A variable named `Default` or `ReadOnly` (contextual words) therefore stays a statement word.
  - `Class`, `Interface`, `Enum`, `Operator` and `Try` open a level. `Catch` and `Finally` sit at the level of their `Try`, as `Else` sits at the level of its `If`.
  - `Sub` and `Function` open a level, except a `MustOverride` header and a member inside an `Interface`. Neither has an `End`.
  - **Properties.** A `Property` header opens nothing. The formatter learns from the parse whether `Get`/`Set` follow; the line scanner reads one line at a time and cannot.
    - The first `Get` or `Set` in a class or TYPE body opens the Property frame and its own frame at once. The levels are the formatter's.
    - The only difference: the header line itself does not fold. Its `Get` and `Set` blocks do.
    - An auto-property never opens anything.
  - **Get and Set as accessors.** `Get` and `Set` count as accessors only when they stand alone (`Set` may carry its parameter list), and only in a class or TYPE body or in a Property block. A variable named `Get` or `Set` stays a statement.
  - **The bug fix.** `For Each` now pushes a `For` frame, so its `Next` closes it and not an enclosing `For`.
- **Multi-line lambdas: a cheap textual rule** (`lambdaKind`).
  - A `Function(`/`Sub(` whose `)` ends the statement opens a level. A `Function(…) As T` with a balanced type that ends the statement does too.
  - This covers lambdas used as an initializer, an assignment value or after `Return`.
  - `Function(`/`Sub(` after `As` or `Of` is a function type. A single-line lambda has its body after the `)`.
- **Known limits.**
  - A multi-line lambda inside an argument list keeps the call's parenthesis open, so the scanner reads its lines as continuation lines. The body is one level deeper, as in the formatter, but so is its `End Sub, 3)` line, which the formatter puts at the statement level.
  - A multi-line lambda in an `If` condition or a single-line `If` is not meaningful. This is a known limit of the formatter too (A5).
- **Lean tests:**
  - two checks in the existing script:
    - indentation (one line per block kind, the `For Each` nesting and three `indentOnInput` samples);
    - folding.
  - No new test file.
- **Size:**
  - `wasbas-lang.js` grows from about 519 to about 600 lines;
  - the test script grows from 508 to about 590.
- No backslash-u anywhere: the patterns use `\p{L}`, `\s` and the `u` flag only.

- [ ] **Step 1: Write the failing checks**

Edit: `scripts/wasbas/test-editor-unit.mjs`
Old:
```js
check('createEditor shows the load error when the CodeMirror bundle cannot load', async () => {
```
New:
```js
// The P4a blocks in the formatter's layout (internal/wasbas/format/p4a_test.go): header-only members open nothing, the
// first Get or Set opens the Property block, Catch and Finally sit at the Try level, a For Each inside a For keeps its
// own Next, and a multi-line lambda indents its body. The fold check uses 0-based line indexes.
const P4A_PROGRAM = [
  'Interface IShape',
  'Function Area() As Double',
  'ReadOnly Property Name As String',
  'End Interface',
  'Enum Colour',
  'Red',
  'Green = 5',
  'End Enum',
  'MustInherit Class Shape',
  'Implements IShape',
  'MustOverride Function Area() As Double',
  'Public Property Name As String',
  'End Class',
  'Class Box',
  'Inherits Shape',
  'Public Property Count As Integer',
  'Get',
  'Return 0',
  'End Get',
  'Set(value As Integer)',
  'Print value',
  'End Set',
  'End Property',
  'Overrides Function Area() As Double',
  'Return 1',
  'End Function',
  'Public Shared Operator +(a As Box, b As Box) As Box',
  'Return a',
  'End Operator',
  'End Class',
  'Public Sub Run(xs() As Integer)',
  'For i = 1 To 2',
  'For Each x As Integer In xs',
  'Try',
  'If x > 2 Then Throw New Oops(x)',
  'Catch e As Oops When e.Code > 0',
  'Print e.Code',
  'Finally',
  'Print "done"',
  'End Try',
  'Next',
  'Print i',
  'Next',
  'End Sub',
  'Dim twice As Function(Integer) As Integer = Function(v As Integer) As Integer',
  'Return v * 2',
  'End Function',
  'Dim shout As Sub(String) = Sub(s) Print s',
  'Dim later As Sub() = Sub()',
  'Print "later"',
  'End Sub',
];
const P4A_LEVELS = [
  0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 1, 0,
  0, 1, 1, 2, 3, 2, 2, 3, 2, 1, 1, 2, 1, 1, 2, 1, 0,
  0, 1, 2, 3, 4, 3, 4, 3, 4, 3, 2, 2, 1, 0,
  0, 1, 0, 0, 0, 1, 0,
];

check('indentation follows the P4a block rules', () => {
  const source = L.arraySource(P4A_PROGRAM);
  const cache = { states: [] };
  assert.deepEqual(P4A_PROGRAM.map((_, i) => L.lineIndent(source, i, cache)), P4A_LEVELS);
  const reindent = PARSER.languageData.indentOnInput;
  for (const text of ['  End Try', 'Catch', 'Finally', '    Get', 'Set', 'End Property']) assert.ok(reindent.test(text), text);
});

check('folding covers the P4a blocks', () => {
  const source = L.arraySource(P4A_PROGRAM);
  const cache = { states: [] };
  const ends = {};
  for (const i of [0, 1, 4, 10, 11, 13, 15, 16, 19, 26, 31, 32, 33, 35, 37, 44, 47, 48]) ends[i] = L.foldEnd(source, i, cache);
  // Interface members, MustOverride and auto-property headers do not fold; a Property folds at its Get and Set. The
  // For Each (32) ends at its own Next (40), the enclosing For (31) at the second Next (42).
  assert.deepEqual(ends, { 0: 3, 1: -1, 4: 7, 10: -1, 11: -1, 13: 29, 15: -1, 16: 18, 19: 21, 26: 28, 31: 42, 32: 40, 33: 35, 35: 37, 37: 39, 44: 46, 47: -1, 48: 50 });
});

check('createEditor shows the load error when the CodeMirror bundle cannot load', async () => {
```

- [ ] **Step 2: Run the script and see the new checks fail**

```bash
node scripts/wasbas/test-editor-unit.mjs
```
Expected: exit code 1. The output contains:
```text
FAIL indentation follows the P4a block rules
FAIL folding covers the P4a blocks
wasbas editor unit: 2 of N checks failed
```
N is the previous number of checks plus 2. The old scanner:
- opens the interface member on line 1;
- leaves `Class`, `Try`, `Get` and the lambdas flat;
- lets the `Next` on line 40 close the outer `For`.

Every other check passes.

- [ ] **Step 3: Impact analysis**

```bash
for s in analyze createParser; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
git grep -n -E "\b(analyze|LEAD_RE|CLOSERS|INDENT_ON_INPUT)\b" -- ui/js/desktop/apps/wasbas scripts/wasbas
```
Expected:
- LOW or UNKNOWN for both symbols. On HIGH or CRITICAL, stop and report. `analyze` is a common name in the repo, so the grep output shows the WasBas callers for that report.
- The grep shows:
  - `analyze` called only by `stepLine` (twice), in `wasbas-lang.js`;
  - `LEAD_RE` and `CLOSERS` used only in `analyze`;
  - `INDENT_ON_INPUT` used only in `createParser`.

  `createParser` is called by `support` and by `scripts/wasbas/test-editor-unit.mjs`.

- [ ] **Step 4: Teach the scanner the P4a blocks**

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js`
Old:
```js
// - an indentation service and a fold service that follow the formatter's block rules (§4.3);
```
New:
```js
// - an indentation service and a fold service that follow the formatter's block rules (§4.3), with the P4a blocks
//   (Class, Interface, Enum, Property with Get/Set, Operator, Try/Catch/Finally, For Each, multi-line lambdas);
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js`
Old:
```js
    const INDENT_ON_INPUT = /^\s*(?:end\s+(?:if|select|sub|function|type)|next|loop|wend|else|elseif|case)$/i;
```
New:
```js
    const INDENT_ON_INPUT = /^\s*(?:end\s+(?:if|select|sub|function|type|class|interface|enum|property|get|set|operator|try)|next|loop|wend|else|elseif|case|catch|finally|get|set)$/i;
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js`
Old:
```js
    const LEAD_RE = /^\s*([\p{L}_][\p{L}\p{Nd}_]*)[$%!#]?(?:\s+([\p{L}_][\p{L}\p{Nd}_]*))?/u;
```
New:
```js
    const WORD_RE = /\s*([\p{L}_][\p{L}\p{Nd}_]*)([$%!#]?)/uy;
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js`
Old:
```js
    const CLOSERS = new Set(['if', 'select', 'sub', 'function', 'type']);
```
New:
```js
    const CLOSERS = new Set(['if', 'select', 'sub', 'function', 'type', 'class', 'interface', 'enum', 'property', 'get', 'set', 'operator', 'try']);
    // MOD_WORDS are the formatter's modifier words (modWords and Shared). Like its skipMods, the scanner skips them
    // only in front of one of DECL_WORDS.
    const MOD_WORDS = new Set(['public', 'private', 'protected', 'shared', 'overridable', 'overrides', 'mustoverride', 'mustinherit',
        'notinheritable', 'readonly', 'default', 'friend', 'shadows', 'overloads', 'writeonly', 'notoverridable']);
    const DECL_WORDS = new Set(['sub', 'function', 'property', 'operator', 'class', 'interface', 'enum', 'type', 'const', 'dim']);
    // A Get or Set accessor opens its Property block directly in a class or TYPE body.
    const MEMBER_HOSTS = new Set(['class', 'type']);
    const ACCESSOR_RE = /^\s*(?:get|set)/i;
    const LAMBDA_RE = /(^|[^\p{L}\p{Nd}_.])(function|sub)\s*\(/giu;
    const TYPE_CONTEXT_RE = /(?:^|[^\p{L}\p{Nd}_])(?:as|of)\s*$/iu;
    const AS_START_RE = /^\s*as\s/i;
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js`
Old:
```js
    // analyze(code, stack) -> {indent, stack, min}: the indentation level of a logical line (from its first
    // statement), the block stack after it and the smallest stack depth reached while it closed blocks.
    function analyze(code, stackIn) {
```
New:
```js
    // statementLead(part) -> {w1, w2, flat}: the first two words of a statement, in lower case. Modifier words are
    // skipped only in front of a declaration keyword, like the formatter's skipMods, so a variable named Default
    // stays a statement word; flat marks a MustOverride header, which has no body.
    function statementLead(part) {
        const words = [];
        WORD_RE.lastIndex = 0;
        let m;
        while (words.length < 8 && (m = WORD_RE.exec(part))) words.push({ word: m[1].toLowerCase(), plain: !m[2] });
        let i = 0;
        while (i < words.length && words[i].plain && MOD_WORDS.has(words[i].word)) i++;
        if (i === words.length || !DECL_WORDS.has(words[i].word)) i = 0;
        const flat = words.slice(0, i).some(w => w.word === 'mustoverride');
        return { w1: words[i] ? words[i].word : '', w2: words[i + 1] ? words[i + 1].word : '', flat };
    }

    // closingParen(code, open) -> index of the ")" that closes the "(" at open, or -1.
    function closingParen(code, open) {
        let depth = 0;
        for (let i = open; i < code.length; i++) {
            if (code[i] === '(') depth++;
            else if (code[i] === ')' && --depth === 0) return i;
        }
        return -1;
    }

    // balanced(code) reports parentheses that close in order and all close.
    function balanced(code) {
        let depth = 0;
        for (const ch of code) {
            if (ch === '(') depth++;
            else if (ch === ')' && --depth < 0) return false;
        }
        return depth === 0;
    }

    // isAccessor(part, word) reports a Get or Set accessor line: Get alone, or Set alone or with its parameter list.
    function isAccessor(part, word) {
        const rest = part.replace(ACCESSOR_RE, '');
        if (!rest.trim()) return true;
        if (word !== 'set' || !/^\s*\(/.test(rest)) return false;
        const end = closingParen(rest, rest.indexOf('('));
        return end >= 0 && !rest.slice(end + 1).trim();
    }

    // lambdaKind(part) -> 'function', 'sub' or '': the kind of a multi-line lambda whose header ends the statement, as
    // in "Dim f As Function(Integer) As Integer = Function(x As Integer) As Integer" or "Return Sub()". Sub( and
    // Function( after As or Of name a function type; a single-line lambda has its body after the ")".
    function lambdaKind(part) {
        LAMBDA_RE.lastIndex = 0;
        let m;
        while ((m = LAMBDA_RE.exec(part))) {
            const at = m.index + m[1].length;
            if (TYPE_CONTEXT_RE.test(part.slice(0, at))) continue;
            const end = closingParen(part, LAMBDA_RE.lastIndex - 1);
            if (end < 0) return '';
            const kind = m[2].toLowerCase();
            const rest = part.slice(end + 1);
            if (!rest.trim()) return kind;
            if (kind === 'function' && AS_START_RE.test(rest) && balanced(rest)) return kind;
        }
        return '';
    }

    // analyze(code, stack) -> {indent, stack, min}: the indentation level of a logical line (from its first
    // statement), the block stack after it and the smallest stack depth reached while it closed blocks. As in the
    // formatter (internal/wasbas/format/layout.go), headers without a body open nothing: interface members,
    // MustOverride members and auto-properties. A line scanner cannot see whether Get or Set follows a Property
    // header, so the first accessor opens the Property block and its own block at once; the levels match the
    // formatter, but the header line does not fold. Catch and Finally sit at the level of their Try.
    function analyze(code, stackIn) {
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js`
Old:
```js
            const m = LEAD_RE.exec(part);
            let lead = stack.length;
            if (m) {
                const w1 = m[1].toLowerCase();
                const w2 = (m[2] || '').toLowerCase();
```
New:
```js
            const s = statementLead(part);
            let lead = stack.length;
            if (s.w1) {
                const w1 = s.w1;
                const w2 = s.w2;
                const top = stack[stack.length - 1];
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js`
Old:
```js
                    case 'else':
                        if (stack[stack.length - 1] === 'if') lead = stack.length - 1;
                        break;
```
New:
```js
                    case 'else':
                        if (top === 'if') lead = stack.length - 1;
                        break;
                    case 'catch':
                    case 'finally':
                        if (top === 'try') lead = stack.length - 1;
                        break;
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js`
Old:
```js
                    case 'for':
                        if (w2 !== 'each') stack.push('for');
                        break;
```
New:
```js
                    case 'for':
                        // For Each too: its Next closes it, not an enclosing For.
                        stack.push('for');
                        break;
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js`
Old:
```js
                    case 'sub':
                    case 'function':
                    case 'type':
                        stack.push(w1);
                        break;
                    default:
                        break;
                }
```
New:
```js
                    case 'sub':
                    case 'function':
                        // Interface members and MustOverride headers have no body.
                        if (!s.flat && top !== 'interface') stack.push(w1);
                        break;
                    case 'type':
                    case 'class':
                    case 'interface':
                    case 'enum':
                    case 'operator':
                    case 'try':
                        stack.push(w1);
                        break;
                    case 'get':
                    case 'set':
                        // The first accessor opens the Property block one level below the header.
                        if (!isAccessor(part, w1)) break;
                        if (MEMBER_HOSTS.has(top)) stack.push('property');
                        if (stack[stack.length - 1] === 'property') {
                            lead = stack.length;
                            stack.push(w1);
                        }
                        break;
                    default: {
                        const lambda = lambdaKind(part);
                        if (lambda) stack.push(lambda);
                        break;
                    }
                }
```

- [ ] **Step 5: Run the script**

```bash
node scripts/wasbas/test-editor-unit.mjs
git grep -n "LEAD_RE" -- ui/js/desktop/apps/wasbas
wc -l ui/js/desktop/apps/wasbas/wasbas-lang.js scripts/wasbas/test-editor-unit.mjs
```
Expected:
- the script exits with code 0 and prints `wasbas editor unit: N checks OK`:
  - the two new checks pass;
  - the P1 checks ('indentation follows the formatter block rules', 'folding covers block pairs and case clauses', the tokenizer checks and the `wasbas-check.js` checks) pass unchanged, because no P1 statement starts with a modifier word or holds a multi-line lambda;
- `git grep` prints nothing;
- `wasbas-lang.js` has about 600 lines (< 1100).

If a level or a fold differs, compare the line with A5's `TestP4aRoundTrip` want text:
- Where the formatter agrees with the expected value, fix the scanner.
- Where the formatter disagrees with it, stop and report the line.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): editor indentation and folding for the P4a blocks, For Each keeps its own Next" -m "Class, Interface, Enum, Operator, Try with Catch/Finally, Property blocks opened by their first Get or Set, and multi-line lambdas at the end of a statement, as in the formatter. Interface members, MustOverride headers and auto-properties open nothing." -- ui/js/desktop/apps/wasbas/wasbas-lang.js scripts/wasbas/test-editor-unit.mjs
```
Expected:
- detect-changes lists `analyze` and the new helpers in `wasbas-lang.js`. `partial` or UNKNOWN is normal for WasBas. On `partial: true` or `truncated: true`, run it again before committing.
- The helper prints the new commit with 2 paths.

## Self-review (addendum)

**F4 scope coverage** (the coordinator's list):

| Item | Where |
|---|---|
| `Class`/`Interface`/`Enum` | the `class`/`interface`/`enum` cases; P4a lines 0–12 |
| `Property` with `Get`/`Set` | `isAccessor` and `MEMBER_HOSTS`; lines 15–22 |
| `Operator` | line 26 |
| `Try` with `Catch`/`Finally` | lines 33–39 |
| Multi-line lambdas | `lambdaKind`; lines 44–50, covering a `Function … As T` lambda, a single-line `Sub` lambda that opens nothing, and a `Sub()` lambda |
| `For Each` inside `For` | lines 31–42; the fold check pins 32→40 and 31→42 |
| Auto-properties and interface members never open | lines 2, 11 and 15 keep their levels; folds 1, 10, 11 and 15 are −1 |
| `CLOSERS` and `INDENT_ON_INPUT` | the new `End` words, `Catch`, `Finally`, `Get` and `Set`; the `indentOnInput` samples |

The limits are stated in the task notes:
- a lambda inside an argument list;
- a lambda inside an If;
- no fold on a Property header.

**Placeholder scan.**
- Every Old text is copied from the current `wasbas-lang.js`. None overlaps F3's `DEFINING` edit.
- The test anchor (`check('createEditor shows …'`) occurs once.
- `N` in Steps 2 and 5 is the script's own count, not a placeholder.

**Consistency:**
- **Frame names** are the words after `End` (`close(stack, w2)` with `CLOSERS`), plus `for`, `do`, `while` and `case`.
- **`MOD_WORDS` and `DECL_WORDS`** match A5's `modWords` plus `Shared`, and the `skipMods` keyword list.
- **The levels** are derived from A5's `nesting.line` rules:
  - accessor at the header level + 1;
  - `Catch`/`Finally` at `len - 1`;
  - lambda bodies one level in, closer at the statement level.

**Corrections from E's notes (update 2):**
- **F1 counts.** E writes exactly 19 `exc_` programs, so F1 reaches `exc_` 23 and a total of at least 301. The corrections at the top only make F1's expected numbers exact; F1 as saved already tolerated more than 18.
- **Error 7.** No F program catches it:
  - F1's four `exc_` programs raise through prelude collections (9, 5), `Throw` and user code;
  - Star Garden catches only `BedTaken`.
- **Chaos programs.** Part F adds no program under `internal/wasbas/testdata/l2/`, so `TestChaosAgainstL0`'s count of 4 stands.
- **F3 needs no correction:**
  - `cleanError` keeps `detail` when it is a non-empty string, clipped to 400. The runner only sets a non-empty detail.
  - `runtimeMessage` shows `t('wasbas.rt.1000') + ': ' + detail`.
  - The doc's `rt_exc(number, stmt, message)` and "79 imports" match E1/E2 (`IdxErrTake` 77, `IdxRtExc` 78, 79 rows).
  - E5 tests `runnerExitInfo` in `runner.js`, not `cleanError`, so F3 and E5 do not touch the same check.
