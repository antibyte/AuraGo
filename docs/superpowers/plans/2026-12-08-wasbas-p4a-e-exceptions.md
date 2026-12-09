# WasBas P4a — Part E: Exceptions

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement P4a exceptions end to end:
- `Try`/`Catch`/`When`/`Finally`, `Throw`, `Exit Try` and the read-only `Err`;
- the prelude classes `Exception` and `RuntimeError`;
- the host imports `wb.err_take` and `wb.rt_exc` in Go and JS;
- software unwinding in lowering, user code and rtlib/generated code alike;
- uncaught error 1000 with its message;
- a catchable `LoadImage` error 53;
- a chaos test that resumes inside `Try`.

Programs without `Try` or `Throw` compile byte-identically.

**Architecture:**
- **Sema (E1).** A new `sema/exceptions.go` plugs into Part B's handler lists:
  - a statement handler for `TryStmt`, `ThrowStmt` and assignments to `Err`;
  - an expression handler for `Err.Number`/`Err.Description`, recorded in `Info.ErrUses`;
  - a finisher that checks GoTo across Try parts (WB2403).
  It sets `Program.Catchable` for user modules. `flow.go` learns that `Throw` jumps and that Try parts are nested bodies.
- **Prelude (E1).** `prelude/exceptions.bas` holds the two classes, the message table (tested against `diag.RuntimeMessage`) and two private helpers that lowering calls.
- **Host imports (E2).** Registry rows 77–78:
  - Go `interp` records a failing `Stmt` import in a catchable module;
  - JS `core.js` wraps every statement-id import in `stmtGuard`, and `wb.err_take` arms catchability.
- **Lowering (E3).** User code gets its exception edges while it is lowered.
- **Unwind pass (E4).** `lower/unwind.go` rewrites rtlib and generated functions afterwards.
- **Runner and chaos (E5).** The runner shows error 1000; the chaos test proves resume inside `Try`.

**Tasks and batches** (Part 0 §14; E3 is split, see change request 11):

| Task | Batch | Content |
|---|---|---|
| E1 | 4 | exception sema + prelude |
| E2 | 4 | host imports |
| E3 | 5 | lowering of user code, IR golden `try`, about 10 `exc_` programs |
| E4 | 5 | unwind post-pass, remaining `exc_` programs (≥ 18 in total) |
| E5 | 6 | runner error 1000 + chaos test (Part 0 §14's "E4") |

**Tech Stack:**
- Go standard library (`embed`, `regexp`, `strconv`), module `aurago`;
- WasBas BASIC for the prelude source;
- classic-script JS runtime (`ui/js/wasbas/runtime`) and Node ESM test scripts.

**Files:**
- Sema and prelude (E1):
  - Create `internal/wasbas/sema/exceptions.go`: Try, Catch, When, Finally, Throw, Err, WB2401–WB2404, `Program.Catchable`.
  - Modify `internal/wasbas/sema/sema.go`: `excState` in the checker.
  - Modify `internal/wasbas/sema/info.go`: `Info.ErrUses`.
  - Modify `internal/wasbas/sema/flow.go`: Throw ends a run of statements; Try parts are nested bodies.
  - Modify `internal/wasbas/sema/pending.go`: the pending Try/Throw handler goes.
  - Delete `internal/wasbas/sema/pending_test.go`: after Part C its only rows are Try and Throw.
  - Create `internal/wasbas/testdata/sema/p4a_try.bas`: WB2401–WB2404 expectations.
  - Create `internal/wasbas/prelude/exceptions.bas`: `Exception`, `RuntimeError`, the message table, the Err helpers.
  - Modify `internal/wasbas/prelude/prelude.go`: the `exceptions` row first.
  - Modify `internal/wasbas/prelude/prelude_test.go`: the `exceptions` program in `uses`.
  - Create `internal/wasbas/prelude/exceptions_test.go`: the message table against `diag.RuntimeMessage`.
  - Modify `internal/wasbas/diag/runtime.go` and `internal/wasbas/diag/diag_test.go`: `RuntimeMessage(1000)`.
- Host imports (E2):
  - Modify `internal/wasbas/host/registry.go`: rows 77–78, `IdxErrTake`, `IdxRtExc`.
  - Modify `internal/wasbas/host/host_test.go`: 79 rows, `TestP4Rows`.
  - Modify `internal/wasbas/host/js_sync_test.go`: `TestJSSyncCoreP4`.
  - Modify `internal/wasbas/interp/interp.go`, `hostcall.go` and `media.go`: catchable recording, `err_take`, `rt_exc`, message 1000.
  - Create `internal/wasbas/interp/exceptions_test.go`: `TestErrTake` (E2). E3 adds the program-level uncaught-1000 test.
  - Modify `ui/js/wasbas/runtime/core.js`: `err_take`, `rt_exc`, `stmtGuard`, message 1000, error detail.
  - Modify `scripts/wasbas/node-host.mjs`: `error.message` for an exception message.
  - Modify `scripts/wasbas/test-runtime-unit.mjs`: 28 imports, `err_take` and `rt_exc` checks.
- Lowering (E3, E4):
  - Create `internal/wasbas/lower/exceptions.go` (E3): catchable state, `$wb_exc`/`$wb_errnum`/`$wb_errdesc`, raise paths, `$wb_rterr`, `$wb_uncaught`, Err.
  - Create `internal/wasbas/lower/trystmt.go` (E3): Try/Catch/When/Finally with pending actions, Throw, Exit/Continue/Return/GoTo through Finally.
  - Modify `internal/wasbas/lower/lower.go`, `ssa.go`, `expr.go`, `arrays.go`, `members.go`, `casts.go`, `stmt.go` and `control.go` (E3): raise hooks. `lower.go` also runs the unwind pass (E4). E3's and E4's Files lines name the exact set.
  - Create `internal/wasbas/testdata/ir/try.bas`, `try.l0.ir` and `try.l1.ir` (E3): the IR golden.
  - Create `internal/wasbas/testdata/conformance/exc_*.bas` and `.out` (E3, E4): ≥ 18 programs.
  - Create `internal/wasbas/lower/unwind.go` (E4): the unwind post-pass for rtlib and generated functions.
- Runner and chaos (E5):
  - Modify `ui/js/wasbas/runtime/runner.js` and `scripts/wasbas/test-runner-unit.mjs`: error 1000 message and detail.
  - Modify `internal/wasbas/resume/chaos_test.go`; create `internal/wasbas/resume/testdata/l2/chaos_try.bas`.
---

## Part 0 change requests

1. **Catch variables are scoped to their clause.**
   - **Change:** in §4.11, replace "`e` is a new local of the catch type, scoped to the procedure (WasBas has no block scopes)" with "`e` is a new local of the catch type, scoped to its Catch clause (P0-7 block scopes)".
   - **Evidence:** §4.11's own example declares `e` twice with different types (lines 337 and 339). `sema/stmts.go:68-78` gives every nested list its own scope (P0-7), and the catch scope opens the same way. Without this, the example is WB2002.
2. **Leaving a Finally.**
   - P4a-14 names Return, Exit and Continue. Made precise:
     - `Exit Try`, `Exit Sub`/`Function` and any Exit or Continue whose target block lies outside the Finally are WB2404 (`stmt` = "Exit Try", "Exit For", "Continue Do", …), at the statement.
     - `Return` is WB2404 at the `Return` keyword.
     - An Exit or Continue that targets a loop, Select or Try inside the same Finally is allowed.
   - A GoTo out of a Finally is WB2403 (like every GoTo across Try parts).
   - `Throw` and `End` inside a Finally are allowed.
   - **Evidence:** §4.11 says `Exit Try` "leaves the Try (Finally runs)"; inside the Finally itself that leaves it, which is what WB2404 forbids.
3. **Err records and diagnostics** (P4a-13 names none).
   - `Info.ErrUses map[*ast.SelectorExpr]bool`: true = `Err.Number` (Integer), false = `Err.Description` (String).
   - An assignment to `Err.X` is WB2003 (`'Err.Number' cannot be assigned`), at the target. This is the code §4.2 already uses for read-only fields (Part 0 line 224).
   - Any other member is WB2122 with type "Err".
   - A visible user value, type or module named `Err` wins, and the selector is then checked as usual.
   - `Err` is no builtin and has no symbol.
4. **Prelude internals.** §7.2 names only `__stmt`. `exceptions.bas` also has these Private members:
   - fields `__msg` (Exception) and `__num` (RuntimeError);
   - module functions `__RuntimeText(number)` (the message table), `__ErrNumber(e)` (the number, or 1000 for a non-RuntimeError) and `__ErrText(e)` (`e.Message`).
   - Lowering calls the last two by IRName (`@exceptions.__ErrNumber`, `@exceptions.__ErrText`) to set `$wb_errnum`/`$wb_errdesc`.
5. **`RuntimeMessage(1000)` moves to E1.** Part 0 §14 puts it in E2. E1's message-table test (`exceptions.bas` against `diag.RuntimeMessage`) needs it, and both tasks are batch 4.
6. **How the JS host learns catchability.**
   - §9.2 says "a module that imports `wb.err_take` is catchable". Go `interp` checks `m.Hosts` statically.
   - The JS host cannot see the import list: the runner instantiates through an injectable function, and compiling a Module synchronously on the main thread is not allowed. So the first call of `wb.err_take` sets `host.catchable`.
   - Lowering (E3) emits `call.host wb.err_take` (result dropped) as the first instruction of `$main` in every catchable program, so both engines agree before any user statement runs.
7. **Statement-id imports in JS.**
   - `defineImport` wraps every import whose signature has `t` in `stmtGuard`. In a catchable host, a `WasBasRuntimeError` with `stmt ≥ 0` becomes the recorded `err_take` number, and the import returns 0.
   - Errors without a statement (memory growth, error 7 with stmt −1) stay uncatchable, as do traps and other exceptions.
   - A statement-reported 7 ("too many images") is catchable in both engines; P4a-12's 7 means memory exhaustion.
   - Because of this, the "installs fn itself" check in `test-runtime-unit.mjs` now uses signature `i` instead of `it`.
8. **Error 1000 display.**
   - Go `RuntimeError.Message` holds the exception message itself (§9.2).
   - Node `runModule` adds `error.message` only when the error carries one.
   - The runner (E5) keeps `error.message` = "Unhandled exception: <msg>" and adds `error.detail` = msg.
   - The IDE console (Part F) shows `t('wasbas.rt.1000') + ': ' + detail`.
9. **Paths.**
   - The expectation file is `internal/wasbas/testdata/sema/p4a_try.bas`: `TestExpect` reads `../testdata/sema` (`sema/expect_test.go:17`), as Parts A and B do.
   - The IR golden is `internal/wasbas/testdata/ir/try.bas` (+ goldens): `lower/golden_test.go:57` globs there (Part D change request 1).
10. **Files beyond §3 row E:**
    - modify `internal/wasbas/interp/media.go` (`stmtValue` records the error);
    - create `internal/wasbas/interp/exceptions_test.go` and `internal/wasbas/prelude/exceptions_test.go`;
    - modify `internal/wasbas/prelude/prelude_test.go` (Part C's notes ask Part E to);
    - delete `internal/wasbas/sema/pending_test.go`.
11. **Task split.** §14's E3 is split into E3 (lowering of user code, batch 5) and E4 (the unwind post-pass and the rest of the `exc_` programs, batch 5). §14's E4 becomes E5 (runner + chaos, batch 6).

### Task E1: Exception sema and the exceptions prelude

**Files:**
- Create: `internal/wasbas/sema/exceptions.go`, `internal/wasbas/prelude/exceptions.bas`
- Modify: `internal/wasbas/sema/sema.go`, `internal/wasbas/sema/info.go`, `internal/wasbas/sema/flow.go`, `internal/wasbas/sema/pending.go`, `internal/wasbas/prelude/prelude.go`, `internal/wasbas/diag/runtime.go`
- Delete: `internal/wasbas/sema/pending_test.go`
- Test: `internal/wasbas/testdata/sema/p4a_try.bas`, `internal/wasbas/prelude/exceptions_test.go`, `internal/wasbas/prelude/prelude_test.go`, `internal/wasbas/diag/diag_test.go`

Part 0 §12 lists two tests for E1: `p4a_try.bas` and the message-table test. The `exceptions` entry in `uses` makes Part C's `TestModulesCompile` compile the module against a program using all of it. `TestPendingFeatures` goes with its file, because its last two rows pinned the WB4001 that this task removes.

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/testdata/sema/p4a_try.bas`
```basic
' P4a exceptions: Try, Catch, Finally, Throw and Err
Class Oops
    Inherits Exception
    Public Code As Integer
    Sub New(n As Integer)
        MyBase.New("oops")
        Code = n
    End Sub
End Class
Class Plain
End Class
Sub Work(n As Integer)
    Try
        If n > 2 Then Throw New Oops(n)
        If n = 0 Then Exit Try
        Print n
    Catch e As Oops When e.Code > 3
        Print e.Code; Err.Number; Err.Description
        Throw
    Catch e As Exception
        Print e.Message
        Exit Try
    Finally
        Dim j As Integer
        For j = 1 To 3
            If j = 2 Then Exit For
        Next
        Print "done"
    End Try
End Sub
Function Leave() As Integer
    Try
        Leave = 1
    Finally
        Return 2 ' expect: WB2404 @35:9
    End Try
End Function
Work 1
Print Leave()
Dim k As Integer
For k = 1 To 2
    Try
        Print k
    Finally
        Exit For ' expect: WB2404 @45:9
    End Try
Next
Try
    Throw New Plain() ' expect: WB2401 @49:11
Catch p As Plain ' expect: WB2401 @50:12
    Print Err.Bogus ' expect: WB2122 @51:15
    Err.Number = 5 ' expect: WB2003 @52:5
Finally
    Exit Try ' expect: WB2404 @54:5
End Try
Throw ' expect: WB2402 @56:1
GoTo inside ' expect: WB2403 @57:1
Try
inside:
    Print 1
Catch
End Try
```

What the clean lines prove:
- Lines 17 and 20 both declare `e`, with different types (change request 1).
- The `Exit For` on line 26 targets a loop inside the Finally.
- The bare `Throw` on line 19 is inside a Catch.

File: `internal/wasbas/prelude/exceptions_test.go`
```go
package prelude_test

import (
	"regexp"
	"strconv"
	"testing"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/prelude"
)

// caseLine matches one "Case n" line of __RuntimeText and the Return line that
// follows it.
var caseLine = regexp.MustCompile(`(?m)^[ \t]*Case ([0-9]+)[ \t]*\r?\n[ \t]*Return "([^"]*)"`)

// TestRuntimeMessages checks the message table of RuntimeError (Part 0 section
// 7.2) against diag.RuntimeMessage: every Case returns its text, and every
// number up to 1000 that diag.RuntimeMessage knows has a Case.
func TestRuntimeMessages(t *testing.T) {
	text := ""
	for _, m := range prelude.Modules() {
		if m.Name == "exceptions" {
			text = m.Text
		}
	}
	if text == "" {
		t.Fatal("prelude.Modules has no exceptions module")
	}
	cases := map[int]string{}
	for _, match := range caseLine.FindAllStringSubmatch(text, -1) {
		n, _ := strconv.Atoi(match[1])
		cases[n] = match[2]
		if want := diag.RuntimeMessage(n); match[2] != want {
			t.Errorf("Case %d returns %q, diag.RuntimeMessage gives %q", n, match[2], want)
		}
	}
	if len(cases) == 0 {
		t.Fatal("exceptions.bas has no Case lines")
	}
	for n := 0; n <= 1000; n++ {
		msg := diag.RuntimeMessage(n)
		if msg == "Runtime error "+strconv.Itoa(n) {
			continue
		}
		if _, ok := cases[n]; !ok {
			t.Errorf("exceptions.bas has no Case %d (%q)", n, msg)
		}
	}
}
```

Edit: `internal/wasbas/prelude/prelude_test.go`
Old:
```go
	"vec": "Dim a As Vec2 = Vec2(3, 4)\n" +
```
New:
```go
	"exceptions": "Try\n" +
		"    Throw New RuntimeError(5)\n" +
		"Catch e As RuntimeError When e.Number = 5\n" +
		"    Print e.Message; Err.Number; Err.Description\n" +
		"Catch e As Exception\n" +
		"    Print e.Message\n" +
		"Finally\n" +
		"    Print \"done\"\n" +
		"End Try\n" +
		"Dim x As Exception = New Exception(\"m\")\n" +
		"Dim r As RuntimeError = New RuntimeError(9)\n" +
		"Print r.Number; r.Message; x.Message\n",
	"vec": "Dim a As Vec2 = Vec2(3, 4)\n" +
```

Edit: `internal/wasbas/diag/diag_test.go`
Old:
```go
		{91, "Object variable not set"},
```
New:
```go
		{91, "Object variable not set"},
		{1000, "Unhandled exception"},
```

- [ ] **Step 2: Run the tests and see them fail**

```bash
go test ./internal/wasbas/sema/ -run 'TestExpect/p4a_try' -count=1
go test ./internal/wasbas/prelude/ ./internal/wasbas/diag/ -count=1
```
Expected: FAIL.
- `TestExpect/p4a_try` reports `diagnostics differ`. It gets WB4001 at the `Try` and `Throw` keywords and an unknown-type error for `Exception`, instead of the nine expectations.
- `TestRuntimeMessages` fails with `prelude.Modules has no exceptions module`. `TestModulesCompile` still passes, because it walks only `prelude.Modules()`.
- `TestRuntimeMessage` fails with `RuntimeMessage(1000) = "Runtime error 1000", want "Unhandled exception"`.

- [ ] **Step 3: Impact analysis for the functions this task changes**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "bodies" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "jumps" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "endsWithJump" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "newInfo" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Modules" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "pendingStmt" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "RuntimeMessage" --direction upstream --repo .
```
Expected: a risk level and a caller list for each symbol.
- On HIGH or CRITICAL, stop and report the callers.
- On UNKNOWN, or a generic name that resolves elsewhere (`bodies`, `jumps`, `Modules`), confirm with a scoped search and go on:

```bash
git grep -n "bodies(\|jumps(\|endsWithJump(\|newInfo(\|pendingStmt" -- internal/wasbas/sema
git grep -n "prelude.Modules()\|RuntimeMessage(" -- internal/wasbas ui/desktop_wasbas_i18n_test.go
```
Expected:
- `bodies`, `jumps` and `endsWithJump` are used only in `flow.go`; `newInfo` only in `sema.go`; `pendingStmt` only in `pending.go`.
- `prelude.Modules()` is used in `sema/prelude.go` and the prelude tests.
- `RuntimeMessage` is used in the diag test and `ui/desktop_wasbas_i18n_test.go`. That test scans 0..255, so 1000 does not reach it (Part F extends it).

All changes are additive for old programs:
- no old program has a `TryStmt`, a `ThrowStmt` or an `Err.` selector (`git grep -in "err\." -- "*.bas"` finds none);
- the pending handler only claimed `TryStmt` and `ThrowStmt`.

- [ ] **Step 4: Add runtime message 1000**

Edit: `internal/wasbas/diag/runtime.go`
Old:
```go
	case 91:
		return "Object variable not set"
	}
```
New:
```go
	case 91:
		return "Object variable not set"
	case 1000:
		return "Unhandled exception"
	}
```

- [ ] **Step 5: Write the exceptions module**

File: `internal/wasbas/prelude/exceptions.bas`
```basic
' exceptions.bas: Exception and RuntimeError of the prelude (Part 0 section 7.2)
Public Class Exception
    Private __msg As String
    Private __stmt As Integer
    Sub New()
        __msg = "Exception"
    End Sub
    Sub New(message As String)
        __msg = message
    End Sub
    Overridable ReadOnly Property Message As String
        Get
            Return __msg
        End Get
    End Property
End Class

Public Class RuntimeError
    Inherits Exception
    Private __num As Integer
    Sub New(number As Integer)
        MyBase.New(__RuntimeText(number))
        __num = number
    End Sub
    ReadOnly Property Number As Integer
        Get
            Return __num
        End Get
    End Property
End Class

' __RuntimeText is diag.RuntimeMessage; TestRuntimeMessages keeps the two equal.
Private Function __RuntimeText(number As Integer) As String
    Select Case number
        Case 3
            Return "Return without GoSub"
        Case 4
            Return "Out of DATA"
        Case 5
            Return "Illegal function call"
        Case 6
            Return "Overflow"
        Case 7
            Return "Out of memory"
        Case 9
            Return "Subscript out of range"
        Case 11
            Return "Division by zero"
        Case 13
            Return "Type mismatch"
        Case 28
            Return "Out of stack space"
        Case 52
            Return "Bad file name or number"
        Case 53
            Return "File not found"
        Case 62
            Return "Input past end of file"
        Case 91
            Return "Object variable not set"
        Case 1000
            Return "Unhandled exception"
    End Select
    Return "Runtime error " & Str(number)
End Function

' __ErrNumber and __ErrText give Err.Number and Err.Description for a caught
' exception (P4a-13); lowering calls them by name when a Catch is entered.
Private Function __ErrNumber(e As Exception) As Integer
    Dim r As RuntimeError = TryCast(e, RuntimeError)
    If r Is Nothing Then Return 1000
    Return r.Number
End Function

Private Function __ErrText(e As Exception) As String
    Return e.Message
End Function
```

How the module fits the existing rules:
- **Shadowing:** `number` and `message` hide the properties `Number` and `Message` inside the constructors, the way `x` hides `X` in `vec.bas`.
- **`__` names:** they are plain names in prelude code (Part C notes). `__stmt` is never read in BASIC; lowering writes it.
- **Warnings:** warnings inside prelude files are dropped (Part C change request 2), so the unread field gives nothing.

Edit: `internal/wasbas/prelude/prelude.go`
Old:
```go
//go:embed collections.bas
var collectionsText string
```
New:
```go
//go:embed exceptions.bas
var exceptionsText string

//go:embed collections.bas
var collectionsText string
```

Edit: `internal/wasbas/prelude/prelude.go`
Old:
```go
	return []Module{
```
New:
```go
	return []Module{
		{Name: "exceptions", Path: "@prelude/exceptions.bas", Text: exceptionsText, Names: []string{"Exception", "RuntimeError"}},
```

This gives the §7.1 order: exceptions, collections, vec. Part C's scan already includes the module for `Try`/`Throw` (`mentions` in `sema/prelude.go`).

- [ ] **Step 6: Write the exception checker**

File: `internal/wasbas/sema/exceptions.go`
```go
package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// Exceptions (Part 0 sections 4.11 and 9, P4a-10 to P4a-14). A Try runs its
// body; the first Catch clause whose type and When filter match handles an
// exception; Finally runs on every way out. Every Catch clause is a scope of
// its own, so two clauses may both name their variable e. Throw needs an
// Exception value; a bare Throw rethrows inside a Catch. Err.Number and
// Err.Description are read-only. A user module with Try or Throw makes the
// program catchable.

func init() {
	exprHandlers = append([]func(*checker, ast.Expr) (types.Type, bool){(*checker).errExpr}, exprHandlers...)
	stmtHandlers = append(stmtHandlers, (*checker).excStmt)
	finishers = append(finishers, (*checker).tryJumps)
}

// excState is the exception part of the checker. catchProcs holds the
// procedure of every Catch body being checked, innermost last.
type excState struct {
	catchProcs []*Proc
}

// excStmt checks Try and Throw and rejects assignments to an Err member
// (WB2003).
func (c *checker) excStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.TryStmt:
		c.tryStmt(s)
	case *ast.ThrowStmt:
		c.throwStmt(s)
	case *ast.AssignStmt:
		sel, ok := s.Target.(*ast.SelectorExpr)
		if !ok || !c.isErr(sel) {
			return false
		}
		c.expr(s.Value)
		c.report("WB2003", s.Target.Span(), "name", "Err."+sel.Sel.Name)
	default:
		return false
	}
	return true
}

// tryStmt checks the body, every Catch clause and the Finally block, each in
// a scope of its own.
func (c *checker) tryStmt(s *ast.TryStmt) {
	c.noteCatchable()
	c.block(s.Body, s.S)
	exc := c.exceptionClass()
	for _, cl := range s.Catches {
		if cl != nil {
			c.catchClause(cl, exc)
		}
	}
	if s.HasFinally {
		c.finallyLeaves(s.Finally, map[ast.BlockKind]int{})
		c.block(s.Finally, s.FinallySpan)
	}
}

// catchClause checks one Catch clause. Its type must be Exception or derive
// from it (WB2401); without a type it is Exception. The variable is a new
// local of the clause, and When is a condition.
func (c *checker) catchClause(cl *ast.CatchClause, exc *types.ClassType) {
	c.openScope(cl.S)
	var t types.Type
	if exc != nil {
		t = exc
	}
	if cl.Type != nil {
		t = c.resolveType(cl.Type)
		if t != nil && exc != nil && !derivesException(t, exc) {
			c.report("WB2401", cl.Type.S, "name", t.String())
			t = nil
		}
	}
	if cl.Var != nil {
		c.declSuffix(cl.Var)
		c.declareVar(cl.Var, t, StorageLocal, false).Written = true
	}
	if cl.When != nil {
		c.cond(cl.When)
	}
	c.catchProcs = append(c.catchProcs, c.proc)
	c.stmts(cl.Body)
	c.catchProcs = c.catchProcs[:len(c.catchProcs)-1]
	c.closeScope()
}

// throwStmt checks Throw. A bare Throw must be inside a Catch of the current
// procedure (WB2402); a value must be Nothing or of a class derived from
// Exception (WB2401), and is converted to Exception.
func (c *checker) throwStmt(s *ast.ThrowStmt) {
	c.noteCatchable()
	if s.X == nil {
		if !c.inCatch() {
			c.report("WB2402", keywordSpan(s.S, len("Throw")))
		}
		return
	}
	t := c.expr(s.X)
	exc := c.exceptionClass()
	if t == nil || exc == nil {
		return
	}
	if t != types.TNothing && !derivesException(t, exc) {
		c.report("WB2401", s.X.Span(), "name", t.String())
		return
	}
	c.coerce(s.X, t, exc, ctxAssign)
}

// inCatch reports whether a Catch body of the current procedure is being
// checked; a lambda inside a Catch is a procedure of its own.
func (c *checker) inCatch() bool {
	for _, p := range c.catchProcs {
		if p == c.proc {
			return true
		}
	}
	return false
}

// noteCatchable marks the program catchable when the current module is a
// user module (P4a-10).
func (c *checker) noteCatchable() {
	if !c.cur.isPrelude() {
		c.prog.Catchable = true
	}
}

// exceptionClass is the prelude class Exception, or nil when the exceptions
// module is not part of the program.
func (c *checker) exceptionClass() *types.ClassType {
	for _, m := range c.preludeMods {
		if m.Name != "exceptions" {
			continue
		}
		if sym := m.types[fold("Exception")]; sym != nil {
			if ct, ok := sym.Type.(*types.ClassType); ok {
				return ct
			}
		}
	}
	return nil
}

// derivesException reports whether t is exc or a class derived from it.
func derivesException(t types.Type, exc *types.ClassType) bool {
	ct, ok := t.(*types.ClassType)
	return ok && ct.DerivesFrom(exc)
}

// finallyLeaves reports WB2404 for every statement of a Finally block that
// leaves it: Return, and Exit or Continue whose target block is not inside
// the block (inner counts the enclosing blocks inside it, by kind).
func (c *checker) finallyLeaves(list []ast.Stmt, inner map[ast.BlockKind]int) {
	for _, s := range list {
		switch s := s.(type) {
		case *ast.ReturnStmt:
			c.report("WB2404", keywordSpan(s.S, len("Return")), "stmt", "Return")
		case *ast.ExitStmt:
			if inner[s.Kind] == 0 {
				c.report("WB2404", s.S, "stmt", "Exit "+s.Kind.Title())
			}
		case *ast.ContinueStmt:
			if inner[s.Kind] == 0 {
				c.report("WB2404", s.S, "stmt", "Continue "+s.Kind.Title())
			}
		}
		kind := innerKind(s)
		inner[kind]++
		for _, body := range bodies(s) {
			c.finallyLeaves(body, inner)
		}
		inner[kind]--
	}
}

// innerKind is the block kind an Exit or Continue inside s may target, or 0.
func innerKind(s ast.Stmt) ast.BlockKind {
	switch s.(type) {
	case *ast.ForStmt, *ast.ForEachStmt:
		return ast.BlockFor
	case *ast.DoStmt:
		return ast.BlockDo
	case *ast.WhileStmt:
		return ast.BlockWhile
	case *ast.SelectStmt:
		return ast.BlockSelect
	case *ast.TryStmt:
		return ast.BlockTry
	}
	return 0
}

// tryPart names one part of a Try statement: 0 is its body, i+1 its Catch
// clause i, -1 its Finally. The zero tryPart is code outside every Try.
type tryPart struct {
	try  *ast.TryStmt
	part int
}

// jumpSite is a GoTo and the Try part it stands in.
type jumpSite struct {
	g  *ast.GoToStmt
	at tryPart
}

// tryJumps reports WB2403 for every GoTo whose label stands in another Try
// part than the GoTo itself (into or out of a Try, Catch or Finally). It runs
// once all labels are resolved.
func (c *checker) tryJumps() {
	if !c.prog.Catchable {
		return
	}
	c.jumpRegions(c.prog.Main.Body)
	for _, p := range c.prog.Procs {
		c.jumpRegions(p.Body)
	}
}

func (c *checker) jumpRegions(body []ast.Stmt) {
	labels := map[*ast.LabelStmt]tryPart{}
	var gotos []jumpSite
	collectParts(body, tryPart{}, labels, &gotos)
	for _, j := range gotos {
		if l := c.info.Labels[j.g.Label]; l != nil && labels[l] != j.at {
			c.report("WB2403", j.g.S)
		}
	}
}

// collectParts records the Try part of every label and GoTo in list.
func collectParts(list []ast.Stmt, at tryPart, labels map[*ast.LabelStmt]tryPart, gotos *[]jumpSite) {
	for _, s := range list {
		switch s := s.(type) {
		case *ast.LabelStmt:
			labels[s] = at
		case *ast.GoToStmt:
			*gotos = append(*gotos, jumpSite{g: s, at: at})
		case *ast.TryStmt:
			collectParts(s.Body, tryPart{try: s}, labels, gotos)
			for i, cl := range s.Catches {
				if cl != nil {
					collectParts(cl.Body, tryPart{try: s, part: i + 1}, labels, gotos)
				}
			}
			collectParts(s.Finally, tryPart{try: s, part: -1}, labels, gotos)
			continue
		}
		for _, body := range bodies(s) {
			collectParts(body, at, labels, gotos)
		}
	}
}

// errExpr checks Err.Number (Integer) and Err.Description (String) and
// records them in Info.ErrUses (P4a-13); any other member is WB2122.
func (c *checker) errExpr(e ast.Expr) (types.Type, bool) {
	sel, ok := e.(*ast.SelectorExpr)
	if !ok || !c.isErr(sel) {
		return nil, false
	}
	switch fold(sel.Sel.Name) {
	case "number":
		c.info.ErrUses[sel] = true
		return types.TInteger, true
	case "description":
		c.info.ErrUses[sel] = false
		return types.TString, true
	}
	c.report("WB2122", sel.Sel.S, "type", "Err", "name", sel.Sel.Name)
	return nil, true
}

// isErr reports whether sel selects from the Err object: its left side is the
// name Err, and no visible value, module or type of that name hides it.
func (c *checker) isErr(sel *ast.SelectorExpr) bool {
	id, ok := sel.X.(*ast.Ident)
	if !ok || sel.Sel == nil || fold(id.Name) != "err" {
		return false
	}
	return !c.userValue(id.Name) && !c.moduleQualified(id) && c.typeNamed(id) == nil
}
```

How the handlers order:
- `exceptions.go` sorts after `calls.go` and `decls.go` and before `foreach.go`, `objects.go` and `stmts.go`, so `excStmt` sees an `AssignStmt` before `execStmt` does.
- `errExpr` is prepended, so it runs before every Part B expression handler. Parts C's `lambdas.go`, `generic_calls.go` and `prelude.go` prepend their handlers later, and none of those claim a `SelectorExpr`.

- [ ] **Step 7: Wire the state and the record**

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	lambdaState
	genericState
}
```
New:
```go
	lambdaState
	genericState

	// Part E state: the Catch bodies being checked (exceptions.go).
	excState
}
```

Edit: `internal/wasbas/sema/info.go`
Old:
```go
	// Lambdas maps every checked lambda to its procedure (Part C).
	Lambdas map[*ast.LambdaExpr]*Proc
}
```
New:
```go
	// Lambdas maps every checked lambda to its procedure (Part C).
	Lambdas map[*ast.LambdaExpr]*Proc
	// ErrUses marks every checked Err.Number (true) and Err.Description
	// (false) selector (Part E, P4a-13).
	ErrUses map[*ast.SelectorExpr]bool
}
```

Edit: `internal/wasbas/sema/info.go`
Old:
```go
		Lambdas:   map[*ast.LambdaExpr]*Proc{},
```
New:
```go
		Lambdas:   map[*ast.LambdaExpr]*Proc{},
		ErrUses:   map[*ast.SelectorExpr]bool{},
```

- [ ] **Step 8: Teach flow.go about Throw and Try**

Edit: `internal/wasbas/sema/flow.go`
Old:
```go
// unreachable walks one statement list. After GoTo, Exit, Continue, Return or
// End the following statements are unreachable until the next label; each
// such run warns once, at its first executable statement. Nested lists are
// walked on their own.
```
New:
```go
// unreachable walks one statement list. After GoTo, Exit, Continue, Return,
// End or Throw the following statements are unreachable until the next label;
// each such run warns once, at its first executable statement. Nested lists
// (the parts of a Try included) are walked on their own.
```

Edit: `internal/wasbas/sema/flow.go`
Old:
```go
	case *ast.GoToStmt, *ast.ExitStmt, *ast.ContinueStmt, *ast.ReturnStmt, *ast.EndStmt:
```
New:
```go
	case *ast.GoToStmt, *ast.ExitStmt, *ast.ContinueStmt, *ast.ReturnStmt, *ast.EndStmt, *ast.ThrowStmt:
```

Edit: `internal/wasbas/sema/flow.go`
Old:
```go
	case *ast.ForEachStmt:
		return [][]ast.Stmt{s.Body}
	}
```
New:
```go
	case *ast.ForEachStmt:
		return [][]ast.Stmt{s.Body}
	case *ast.TryStmt:
		out := [][]ast.Stmt{s.Body}
		for _, cl := range s.Catches {
			if cl != nil {
				out = append(out, cl.Body)
			}
		}
		return append(out, s.Finally)
	}
```

Edit: `internal/wasbas/sema/flow.go`
Old:
```go
// endsWithJump reports a body whose last statement is End or GoTo, so that
// falling off the end without a result cannot happen there.
func endsWithJump(body []ast.Stmt) bool {
	for i := len(body) - 1; i >= 0; i-- {
		if body[i] == nil {
			continue
		}
		switch body[i].(type) {
		case *ast.EndStmt, *ast.GoToStmt:
```
New:
```go
// endsWithJump reports a body whose last statement is End, GoTo or Throw, so
// that falling off the end without a result cannot happen there.
func endsWithJump(body []ast.Stmt) bool {
	for i := len(body) - 1; i >= 0; i-- {
		if body[i] == nil {
			continue
		}
		switch body[i].(type) {
		case *ast.EndStmt, *ast.GoToStmt, *ast.ThrowStmt:
```

- [ ] **Step 9: Remove the pending Try and Throw cases**

Edit: `internal/wasbas/sema/pending.go`
Old:
```go
// The P4a constructs that Part E implements give a clean WB4001 until then
// (Part B contract C5): Try and Throw. Part E deletes the cases here and the
// rows in pending_test.go.
func init() {
	stmtHandlers = append(stmtHandlers, (*checker).pendingStmt)
}

// wantHandlers check target-typed expressions (array literals, lambdas) against
```
New:
```go
// wantHandlers check target-typed expressions (array literals, lambdas) against
```

Edit: `internal/wasbas/sema/pending.go`
Old:
```go
func (c *checker) pendingStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.TryStmt:
		c.unsupported(keywordSpan(s.S, len("Try")), "Try")
	case *ast.ThrowStmt:
		c.unsupported(keywordSpan(s.S, len("Throw")), "Throw")
	default:
		return false
	}
	return true
}

// arrayOf makes the array type of elem with rank dimensions. Arrays of arrays
```
New:
```go
// arrayOf makes the array type of elem with rank dimensions. Arrays of arrays
```

The file keeps all its imports:
- `ast`: `wantHandlers` and `exprWant`;
- `source`: `unsupported`, `arrayOf` and `keywordSpan`;
- `types`: `wantHandlers`, `exprWant` and `arrayOf`.

`unsupported` stays in use (arrays of arrays).

After Part C, `pending_test.go` holds only `TestPendingFeatures` with the Try and Throw rows, which are no longer true. Delete the file:

```bash
rm internal/wasbas/sema/pending_test.go
```
Expected: no output. The helpers it used (`checkText`, `codes`, `messages`) live in other test files and stay.

- [ ] **Step 10: Run the tests, format and vet**

```bash
go test ./internal/wasbas/diag/ ./internal/wasbas/prelude/ ./internal/wasbas/sema/ -count=1
```
Expected: three `ok` lines.
- `TestExpect/p4a_try` gives exactly `WB2404 @35:9`, `WB2404 @45:9`, `WB2401 @49:11`, `WB2401 @50:12`, `WB2122 @51:15`, `WB2003 @52:5`, `WB2404 @54:5`, `WB2402 @56:1` and `WB2403 @57:1`.
- `TestModulesCompile` compiles the `exceptions` program without a diagnostic.
- `TestRuntimeMessages` and `TestRuntimeMessage` pass.
- `TestCoverage` passes: WB2401–WB2404 now have expectations and are still in the pending set.

If `TestExpect/p4a_try` lists an error inside `@prelude/exceptions.bas`, that is a prelude bug: fix `exceptions.bas`, not the expectations.

```bash
gofmt -l internal/wasbas/sema internal/wasbas/prelude internal/wasbas/diag
go vet ./internal/wasbas/sema/ ./internal/wasbas/prelude/ ./internal/wasbas/diag/
```
Expected: no output from either command.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): exception sema, Err and the exceptions prelude" -- internal/wasbas/sema/exceptions.go internal/wasbas/sema/sema.go internal/wasbas/sema/info.go internal/wasbas/sema/flow.go internal/wasbas/sema/pending.go internal/wasbas/sema/pending_test.go internal/wasbas/testdata/sema/p4a_try.bas internal/wasbas/prelude/exceptions.bas internal/wasbas/prelude/prelude.go internal/wasbas/prelude/prelude_test.go internal/wasbas/prelude/exceptions_test.go internal/wasbas/diag/runtime.go internal/wasbas/diag/diag_test.go
```
Expected:
- `detect-changes` lists only symbols in these files (re-run it if it reports `partial` or `truncated`);
- the commit stat shows the 13 paths, with `pending_test.go` deleted.

### Task E2: Host imports err_take and rt_exc

**Files:**
- Modify: `internal/wasbas/host/registry.go`, `internal/wasbas/interp/interp.go`, `internal/wasbas/interp/hostcall.go`, `internal/wasbas/interp/media.go`, `ui/js/wasbas/runtime/core.js`, `scripts/wasbas/node-host.mjs`
- Create: `internal/wasbas/interp/exceptions_test.go`
- Test: `internal/wasbas/host/host_test.go`, `internal/wasbas/host/js_sync_test.go`, `scripts/wasbas/test-runtime-unit.mjs`

Part 0 §12 lists four tests for E2:
- the registry count 79;
- one interp test;
- runtime unit checks for `err_take` and `rt_exc`;
- `js_sync` for the two rows.

This task fixes two existing tests that it breaks:
- `TestRegistryTable` counts 77 rows;
- `test-runtime-unit.mjs` counts 26 `wb` imports and pins that a `t` import is installed unwrapped (change request 7).

- [ ] **Step 1: Write the failing tests**

Edit: `internal/wasbas/host/host_test.go`
Old:
```go
	if len(Registry) != 77 {
		t.Fatalf("Registry has %d rows, want 77", len(Registry))
```
New:
```go
	if len(Registry) != 79 {
		t.Fatalf("Registry has %d rows, want 79", len(Registry))
```

Edit: `internal/wasbas/host/host_test.go`
Old:
```go
// nameSet turns a space-separated list into a set.
```
New:
```go
// TestP4Rows checks the two exception rows of P4a Part 0 section 9.2
// (indexes 77..78).
func TestP4Rows(t *testing.T) {
	if IdxErrTake != 77 || IdxRtExc != 78 || len(Registry) != 79 {
		t.Fatalf("IdxErrTake %d, IdxRtExc %d, %d rows; want 77, 78 and 79", IdxErrTake, IdxRtExc, len(Registry))
	}
	take, exc := Registry[IdxErrTake], Registry[IdxRtExc]
	if take.Module != "wb" || take.Name != "err_take" || len(take.Params) != 0 || len(take.Results) != 1 || take.Results[0] != VI32 ||
		take.NoReturn || take.Stmt || take.ErrCode || take.Suspends || take.Fetch != "" {
		t.Errorf("row 78 = %+v", take)
	}
	if exc.Module != "wb" || exc.Name != "rt_exc" || len(exc.Params) != 3 || exc.Params[0] != VI32 || exc.Params[1] != VI32 ||
		exc.Params[2] != VStr || len(exc.Results) != 0 || !exc.NoReturn || exc.Stmt || exc.ErrCode || exc.Suspends {
		t.Errorf("row 79 = %+v", exc)
	}
	for _, imp := range []Import{take, exc} {
		if imp.JSFile != "core.js" || imp.Phase != 4 || imp.Doc == "" {
			t.Errorf("%s: JSFile %q Phase %d Doc %q", imp.Name, imp.JSFile, imp.Phase, imp.Doc)
		}
	}
}

// nameSet turns a space-separated list into a set.
```

Edit: `internal/wasbas/host/js_sync_test.go`
Old:
```go
func TestJSSyncKeys(t *testing.T) {
```
New:
```go
// jsCoreLine matches one "wb.<name> = function (<params>)" line of core.js.
var jsCoreLine = regexp.MustCompile(`(?m)^[ \t]*wb\.([a-z0-9_]+) = function \(([a-z, ]*)\)`)

// TestJSSyncCoreP4 checks that core.js defines both Phase 4 rows (P4a Part 0
// section 9.2) with one JS parameter per wasm parameter (a String is ptr, len).
func TestJSSyncCoreP4(t *testing.T) {
	params := map[string]int{}
	for _, m := range jsCoreLine.FindAllStringSubmatch(readRuntimeJS(t, "core.js"), -1) {
		n := 0
		if s := strings.TrimSpace(m[2]); s != "" {
			n = len(strings.Split(s, ","))
		}
		params[m[1]] = n
	}
	rows := 0
	for _, imp := range Registry {
		if imp.Phase != 4 {
			continue
		}
		rows++
		want := 0
		for _, p := range imp.Params {
			want++
			if p == VStr {
				want++
			}
		}
		got, ok := params[imp.Name]
		switch {
		case imp.Module != "wb" || imp.JSFile != "core.js":
			t.Errorf("row %s.%s: JSFile %q, want module wb in core.js", imp.Module, imp.Name, imp.JSFile)
		case !ok:
			t.Errorf("core.js: no line wb.%s = function (…)", imp.Name)
		case got != want:
			t.Errorf("core.js: wb.%s takes %d parameters, the wasm import %d", imp.Name, got, want)
		}
	}
	if rows != 2 {
		t.Errorf("%d Phase 4 rows, want 2", rows)
	}
}

func TestJSSyncKeys(t *testing.T) {
```

File: `internal/wasbas/interp/exceptions_test.go`
```go
package interp

import (
	"context"
	"testing"

	"aurago/internal/wasbas/ir"
)

// excModule is a module with one statement (line 3) and a $main whose entry
// block the caller fills.
func excModule() (*ir.Module, *ir.Block) {
	m := ir.NewModule("t")
	m.AddFile("main.bas")
	m.AddStmt(ir.StmtInfo{File: 0, Line: 3, Col: 5, EndLine: 3, EndCol: 9})
	return m, m.NewFunc("$main", ir.FuncMain, nil, nil).Entry()
}

// TestErrTake checks the P4a host imports in interp (P4a Part 0 section 9.2).
// A module that imports wb.err_take records a failing Stmt import (GetPixel
// on a bad handle: error 5, result 0) instead of stopping, and err_take
// returns the number once. wb.rt_exc stops with its number, statement and
// message.
func TestErrTake(t *testing.T) {
	m, b := excModule()
	px := callImport(m, b, "wb_gfx.get_pixel", ir.I32, k32(b, 99), k32(b, 0), k32(b, 0), k32(b, 0))
	first := callImport(m, b, "wb.err_take", ir.I32)
	second := callImport(m, b, "wb.err_take", ir.I32)
	code := b.NewValue(ir.OpAdd, ir.I32, b.NewValue(ir.OpMul, ir.I32, first, k32(b, 10)), second)
	callImport(m, b, "wb.end", ir.Void, b.NewValue(ir.OpAdd, ir.I32, code, px))
	b.SetUnreachable()
	if err := ir.Verify(m); err != nil {
		t.Fatalf("verify: %v", err)
	}
	if r := Run(context.Background(), m, Options{}); r.Stop != StopDone || r.ExitCode != 50 {
		t.Fatalf("err_take: stop %s exit %d error %+v internal %q", r.Stop, r.ExitCode, r.Error, r.Internal)
	}

	m, b = excModule()
	callImport(m, b, "wb.err_take", ir.I32)
	callImport(m, b, "wb.rt_exc", ir.Void, k32(b, 1000), k32(b, 0), strConst(m, b, "boom"))
	b.SetUnreachable()
	if err := ir.Verify(m); err != nil {
		t.Fatalf("verify: %v", err)
	}
	r := Run(context.Background(), m, Options{})
	if r.Stop != StopError || r.Error == nil || r.Error.Number != 1000 || r.Error.Message != "boom" || r.Error.Line != 3 {
		t.Fatalf("rt_exc: stop %s error %+v internal %q", r.Stop, r.Error, r.Internal)
	}
}
```

`callImport`, `strConst` (`l2_test.go`) and `k32` (`interp_test.go`) are the package's test helpers. The exit code 50 is the first `err_take` (5) × 10, plus the second (0) and the pixel result (0).

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
const CORE_IMPORTS = ['sleep', 'timer', 'slice', 'rt_error', 'end', 'math_sin', 'math_cos', 'math_tan', 'math_atan', 'math_exp', 'math_log', 'math_pow', 'fmt_f64', 'fmt_f32', 'parse_f64', 'res_i32', 'res_f64', 'res_str'];
```
New:
```js
const CORE_IMPORTS = ['sleep', 'timer', 'slice', 'rt_error', 'end', 'math_sin', 'math_cos', 'math_tan', 'math_atan', 'math_exp', 'math_log', 'math_pow', 'fmt_f64', 'fmt_f32', 'parse_f64', 'res_i32', 'res_f64', 'res_str', 'err_take', 'rt_exc'];
```

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
check('the host provides the 26 wb imports', () => {
  const names = Object.keys(newHost().wb).sort();
  assert.equal(names.length, 26);
```
New:
```js
check('the host provides the 28 wb imports', () => {
  const names = Object.keys(newHost().wb).sort();
  assert.equal(names.length, 28);
```

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
  R.defineImport(quiet, 'wb_snd', 'probe', 'it', fn);
```
New:
```js
  R.defineImport(quiet, 'wb_snd', 'probe', 'i', fn);
```

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
  assert.equal(host.result.error, null);
  assert.equal(host.wb.res_i32(), 4);
});
```
New:
```js
  assert.equal(host.result.error, null);
  assert.equal(host.wb.res_i32(), 4);
});

check('err_take arms a catchable host: statement errors and load errors are recorded, not thrown (P4a)', () => {
  const host = newHost();
  R.defineImport(host, 'wb_snd', 'probe', 'it', (x, stmt) => {
    if (x < 0) throw new R.WasBasRuntimeError(5, stmt);
    if (x === 0) throw new R.WasBasRuntimeError(7, -1);
    return x;
  });
  const probe = host.imports.wb_snd.probe;
  assert.throws(() => probe(-1, 2), (e) => e instanceof R.WasBasRuntimeError && e.number === 5 && e.stmt === 2);
  assert.equal(host.wb.err_take(), 0);
  assert.equal(probe(-1, 2), 0);
  assert.equal(probe(4, 2), 4);
  assert.equal(host.wb.err_take(), 5);
  assert.equal(host.wb.err_take(), 0);
  assert.throws(() => probe(0, 2), (e) => e instanceof R.WasBasRuntimeError && e.number === 7 && e.stmt === -1);
  host.result.i32 = 4;
  host.result.error = { number: 53, stmt: 4 };
  assert.equal(host.wb.res_i32(), 0);
  assert.equal(host.result.error, null);
  assert.equal(host.wb.err_take(), 53);
  assert.equal(host.wb.res_i32(), 4);
});

check('rt_exc raises the runtime error with the exception message as detail (P4a)', () => {
  const host = newHost();
  const n = host.writeStr('boom');
  assert.throws(() => host.wb.rt_exc(1000, 3, SCRATCH, n), (e) => e instanceof R.WasBasRuntimeError && e.number === 1000 && e.stmt === 3 && e.detail === 'boom' && e.message.endsWith(': boom'));
  assert.equal(R.runtimeMessage(1000), 'Unhandled exception');
  assert.equal(new R.WasBasRuntimeError(9, 3).detail, '');
});
```

- [ ] **Step 2: Run the tests and see them fail**

```bash
go test ./internal/wasbas/host/ ./internal/wasbas/interp/ -count=1
node scripts/wasbas/test-runtime-unit.mjs
```
Expected: FAIL.
- **host:** the build fails with `undefined: IdxErrTake` (and `IdxRtExc`).
- **interp:** `TestErrTake` panics with `host: unknown import wb.err_take`.
- **runtime unit:** it ends with `wasbas runtime unit: 3 of … checks failed`:
  - the import count is 26, not 28;
  - `host.wb.err_take is not a function`;
  - `host.wb.rt_exc is not a function`.
  The `probe` check with signature `i` already passes.

- [ ] **Step 3: Impact analysis for the functions this task changes**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "hostCall" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "stmtValue" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "newInterp" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "defineImport" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "installCore" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "createHost" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "WasBasRuntimeError" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "classify" --direction upstream --repo .
```
Expected: a risk level and a caller list for each symbol.
- On HIGH or CRITICAL, stop and report the callers.
- On UNKNOWN (the JS symbols are reached through `R.` properties and plain-object calls), confirm with a scoped search and go on:

```bash
git grep -n "hostCall(\|stmtValue(\|newInterp(" -- internal/wasbas/interp
git grep -n "defineImport\|createHost\|WasBasRuntimeError(" -- ui/js/wasbas scripts/wasbas
```
Expected:
- **Go:** `hostCall` is called from `hostcall.go` and `l2.go`, `stmtValue` from `media.go`, and `newInterp` from `Run` and the tests.
- **JS:** `defineImport` is called from `gfx2d.js`, `input.js`, `audio.js` and the unit test, and `createHost` from `node-host.mjs`, `runner.js` and the tests.

Old modules never import `wb.err_take`, so in Go `catchable` stays false. In JS, `host.catchable` stays false until `err_take` runs, and `stmtGuard` then only forwards the call.

- [ ] **Step 4: Add the registry rows**

Edit: `internal/wasbas/host/registry.go`
Old:
```go
	{Module: "wb_snd", Name: "beep", JSFile: "audio.js", Phase: 3, Doc: "Queues Sound 800, 250"},
}
```
New:
```go
	{Module: "wb_snd", Name: "beep", JSFile: "audio.js", Phase: 3, Doc: "Queues Sound 800, 250"},
	// P4a exception rows (P4a Part 0 section 9.2), indexes 77..78.
	{Module: "wb", Name: "err_take", Results: []ValType{VI32}, JSFile: "core.js", Phase: 4, Doc: "Returns and clears the error number a Stmt import recorded (0 = none); a module that imports it is catchable"},
	{Module: "wb", Name: "rt_exc", Params: []ValType{VI32, VI32, VStr}, NoReturn: true, JSFile: "core.js", Phase: 4, Doc: "Runtime error number at stmt with the message of an uncaught exception (error 1000); NoReturn"},
}
```

Edit: `internal/wasbas/host/registry.go`
Old:
```go
	IdxSndTone
	IdxSndBeep
)
```
New:
```go
	IdxSndTone
	IdxSndBeep
)

// Registry indexes of the P4a exception imports (P4a Part 0 section 9.2).
const (
	IdxErrTake = 77
	IdxRtExc   = 78
)
```

`mediaCall` dispatches only `IdxGfxScreen..IdxSndBeep`, so the new rows reach `hostCall`'s own cases. `Use` copies the flags as before; neither row has `Stmt`.

- [ ] **Step 5: Implement the imports in interp**

Edit: `internal/wasbas/interp/interp.go`
Old:
```go
var runtimeMessages = map[int]string{3: "Return without GoSub", 4: "Out of DATA", 5: "Illegal function call", 6: "Overflow", 7: "Out of memory", 9: "Subscript out of range", 11: "Division by zero", 13: "Type mismatch", 28: "Out of stack space", 52: "Bad file name or number", 53: "File not found", 62: "Input past end of file", 91: "Object variable not set"}
```
New:
```go
var runtimeMessages = map[int]string{3: "Return without GoSub", 4: "Out of DATA", 5: "Illegal function call", 6: "Overflow", 7: "Out of memory", 9: "Subscript out of range", 11: "Division by zero", 13: "Type mismatch", 28: "Out of stack space", 52: "Bad file name or number", 53: "File not found", 62: "Input past end of file", 91: "Object variable not set", 1000: "Unhandled exception"}
```

Edit: `internal/wasbas/interp/interp.go`
Old:
```go
	tmpI []int64
	tmpF []float64
	tmpR []any

	commands map[string]int
}
```
New:
```go
	tmpI []int64
	tmpF []float64
	tmpR []any

	commands map[string]int

	// catchable is set when the module imports wb.err_take (P4a Part 0
	// section 9.2); a failing Stmt import then records its error in errTaken.
	catchable bool
	errTaken  int32
}
```

Edit: `internal/wasbas/interp/interp.go`
Old:
```go
	it.funcs = make([]*cfunc, len(m.Funcs))
```
New:
```go
	for _, h := range m.Hosts {
		if h.Registry == host.IdxErrTake {
			it.catchable = true
		}
	}
	it.funcs = make([]*cfunc, len(m.Funcs))
```

Edit: `internal/wasbas/interp/hostcall.go`
Old:
```go
	case host.IdxRtError:
		it.raise(int(argI32(args, 0)), int(argI32(args, 1)))
```
New:
```go
	case host.IdxRtError:
		it.raise(int(argI32(args, 0)), int(argI32(args, 1)))
	case host.IdxErrTake:
		n := it.errTaken
		it.errTaken = 0
		return []any{int64(n)}
	case host.IdxRtExc:
		e := it.rtErr(int(argI32(args, 0)), int(argI32(args, 1)))
		e.Message = argStr(args, 2)
		panic(stopSignal{reason: StopError, err: e})
```

Edit: `internal/wasbas/interp/media.go`
Old:
```go
// stmtValue is the result of a Stmt row: the value, or the error raised at the
// statement id in the last argument (P3-12).
func (it *interp) stmtValue(v, rc int32, args []any) []any {
	if rc != 0 {
```
New:
```go
// stmtValue is the result of a Stmt row: the value, or the error raised at the
// statement id in the last argument (P3-12). In a catchable module the error
// is recorded for wb.err_take instead, and the result is 0 (P4a Part 0
// section 9.2).
func (it *interp) stmtValue(v, rc int32, args []any) []any {
	if rc != 0 && it.catchable {
		it.errTaken = rc
		return []any{int64(0)}
	}
	if rc != 0 {
```

At L2 the driver completes a suspending `LoadImage` through `hostCall` → `stmtValue` and stores the result for the `res_i32` fetch (`l2.go` `complete`). In a catchable module that result is 0 and the number waits in `errTaken`. This is §9.2's "the same for the `res_i32` fetch", with no change to `l2.go`.

- [ ] **Step 6: Implement the imports in core.js**

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
// to Go internal/wasbas/numfmt), the host factory and the 18 core imports of module "wb".
```
New:
```js
// to Go internal/wasbas/numfmt), the host factory and the 20 core imports of module "wb".
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
// requests that core does not know; the asset path check; the frame limit.
(function () {
```
New:
```js
// requests that core does not know; the asset path check; the frame limit.
// P4a (P4a Part 0 section 9.2): wb.err_take and wb.rt_exc. A module that calls wb.err_take is catchable: a
// statement-id import and the res_i32 fetch then record their error for err_take instead of throwing.
(function () {
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
    [91, 'Object variable not set'],
  ]);
```
New:
```js
    [91, 'Object variable not set'],
    [1000, 'Unhandled exception'],
  ]);
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
  class WasBasRuntimeError extends Error {
    constructor(number, stmt) {
      super('runtime error ' + number + ' (' + runtimeMessage(number) + ')');
      this.name = 'WasBasRuntimeError';
      this.number = number;
      this.stmt = stmt;
    }
  }
```
New:
```js
  // detail is the message of an uncaught exception (error 1000, P4a Part 0 section 9.2), else ''.
  class WasBasRuntimeError extends Error {
    constructor(number, stmt, detail) {
      const text = typeof detail === 'string' ? detail : '';
      super('runtime error ' + number + ' (' + runtimeMessage(number) + ')' + (text ? ': ' + text : ''));
      this.name = 'WasBasRuntimeError';
      this.number = number;
      this.stmt = stmt;
      this.detail = text;
    }
  }
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
  // Without recording and without a String the import is fn itself: nothing needs decoding and a call
  // allocates nothing. Otherwise a wrapper decodes the Strings, records the call when host.recordCommands is on
  // and returns fn(...decoded). host.recordCommands is read when createHost installs the modules.
  function defineImport(host, module, name, sig, fn) {
    const table = host.imports[module];
    if (!table) throw new Error('wasbas: unknown import module ' + module);
    if (!host.recordCommands && sig.indexOf('s') < 0) {
      table[name] = fn;
      return;
    }
```
New:
```js
  // A sig with t first wraps fn in stmtGuard (P4a). Without recording and without a String the import is that
  // function itself: nothing needs decoding and a call allocates nothing. Otherwise a wrapper decodes the
  // Strings, records the call when host.recordCommands is on and returns its result for the decoded arguments.
  // host.recordCommands is read when createHost installs the modules.
  function defineImport(host, module, name, sig, fn) {
    const table = host.imports[module];
    if (!table) throw new Error('wasbas: unknown import module ' + module);
    const call = sig.indexOf('t') < 0 ? fn : stmtGuard(host, fn);
    if (!host.recordCommands && sig.indexOf('s') < 0) {
      table[name] = call;
      return;
    }
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
      return fn.apply(null, args);
    };
  }
```
New:
```js
      return call.apply(null, args);
    };
  }

  // stmtGuard wraps the fn of a statement-id import (P4a Part 0 section 9.2). In a catchable host a
  // WasBasRuntimeError that fn raises at its statement is recorded for wb.err_take and the import returns 0
  // (res_i32 then fetches 0 too). Errors without a statement (stmt -1, memory growth) and every other
  // exception still throw.
  function stmtGuard(host, fn) {
    return function () {
      if (!host.catchable) return fn.apply(null, arguments);
      try {
        return fn.apply(null, arguments);
      } catch (err) {
        if (!(err instanceof WasBasRuntimeError) || !(err.stmt >= 0)) throw err;
        host.errTaken = err.number;
        host.result.i32 = 0;
        return 0;
      }
    };
  }
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
      result: { i32: 0, f64: 0, str: '', error: null },
```
New:
```js
      result: { i32: 0, f64: 0, str: '', error: null },
      catchable: false,
      errTaken: 0,
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
    wb.rt_error = function (number, stmt) {
      throw new WasBasRuntimeError(number | 0, stmt | 0);
    };
```
New:
```js
    wb.rt_error = function (number, stmt) {
      throw new WasBasRuntimeError(number | 0, stmt | 0);
    };
    // err_take returns and clears the error a statement-id import recorded (0 when none). Its first call makes
    // the host catchable; lowering calls it first in $main of every catchable program (P4a Part 0 section 9.2).
    wb.err_take = function () {
      host.catchable = true;
      const number = host.errTaken;
      host.errTaken = 0;
      return number;
    };
    // rt_exc raises runtime error number at stmt with the message of an uncaught exception as detail.
    wb.rt_exc = function (number, stmt, ptr, len) {
      throw new WasBasRuntimeError(number | 0, stmt | 0, host.readStr(ptr, len));
    };
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
    // res_i32 is also the fetch of LoadImage and LoadSound: a failed load stored its error here (P3 Part 0 §7.7).
    wb.res_i32 = function () {
      const error = host.result.error;
      if (error) {
        host.result.error = null;
        throw new WasBasRuntimeError(error.number, error.stmt);
      }
```
New:
```js
    // res_i32 is also the fetch of LoadImage and LoadSound: a failed load stored its error here (P3 Part 0 §7.7).
    // A catchable host records it for wb.err_take and returns 0 (P4a Part 0 section 9.2).
    wb.res_i32 = function () {
      const error = host.result.error;
      if (error) {
        host.result.error = null;
        if (host.catchable && error.stmt >= 0) {
          host.errTaken = error.number;
          return 0;
        }
        throw new WasBasRuntimeError(error.number, error.stmt);
      }
```

How a failing `LoadImage` behaves:
- **Headless:** `assetMissing` stores `{number: 53, stmt}`. In a catchable module the fetch returns 0 and `err_take` then returns 53.
- **Bad path:** `load_image` throws error 52 synchronously. `stmtGuard` turns that into status 0, and the fetch returns the zeroed `result.i32`.

`core.js` grows from 528 to about 560 lines (budget < 1100).

- [ ] **Step 7: Report the exception message in the Node host**

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
    out.error = { number: err.number, stmt: err.stmt, line: stmtLine(debugMap, err.stmt) };
```
New:
```js
    out.error = { number: err.number, stmt: err.stmt, line: stmtLine(debugMap, err.stmt) };
    if (err.detail) out.error.message = err.detail;
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
// null, yields, slices, frames, commands: {counts, last}, assetsMissing}, plus detail for a trap.
```
New:
```js
// null, yields, slices, frames, commands: {counts, last}, assetsMissing}, plus detail for a trap.
// P4a: error.message holds the exception message of an uncaught error 1000; it is absent otherwise.
```

The two `runModule` checks in `test-runtime-unit.mjs` (`deepEqual(r.error, { number: 9, stmt: 3, line: … })`) keep passing, because `rt_error` carries no detail. The Go decoders of this JSON (`cmd/wasbas-dev`, `internal/wasbas/service`) read named fields and ignore the extra key.

- [ ] **Step 8: Run the tests, format and vet**

```bash
go test ./internal/wasbas/host/ ./internal/wasbas/interp/ ./internal/wasbas/diag/ -count=1
node scripts/wasbas/test-runtime-unit.mjs
```
Expected:
- **Go:** three `ok` lines.
  - `TestRegistryTable`, `TestP4Rows`, `TestJSSyncCoreP4`, `TestJSSyncImports` and `TestErrTake` pass.
  - The interp media and L2 tests are unchanged: no module there imports `err_take`.
- **runtime unit:** `wasbas runtime unit: N checks OK`, with two more checks than before.

```bash
gofmt -l internal/wasbas/host internal/wasbas/interp
go vet ./internal/wasbas/host/ ./internal/wasbas/interp/
```
Expected: no output from either command.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): err_take and rt_exc host imports" -- internal/wasbas/host/registry.go internal/wasbas/host/host_test.go internal/wasbas/host/js_sync_test.go internal/wasbas/interp/interp.go internal/wasbas/interp/hostcall.go internal/wasbas/interp/media.go internal/wasbas/interp/exceptions_test.go ui/js/wasbas/runtime/core.js scripts/wasbas/node-host.mjs scripts/wasbas/test-runtime-unit.mjs
```
Expected:
- `detect-changes` lists only symbols in these files (re-run it on `partial` or `truncated`);
- the commit stat shows the 10 paths.

## Notes for Part F

- **i18n `wasbas.rt.1000`:**
  - Add it to `ui/lang/wasbas/en.json` ("Unhandled exception") and `de.json` ("Unbehandelte Ausnahme"), and to the 14 byte copies of `en.json`.
  - `ui/desktop_wasbas_i18n_test.go:150` scans runtime numbers 0..255 only, and line 168 rejects `wasbas.rt.*` keys outside the scan. Extend the scan to include 1000 in the same task.
- **Console:**
  - The runner (E5) keeps `error.message` = "Unhandled exception: <msg>" and adds `error.detail` = msg for error 1000.
  - `wasbas-console.js` `runtimeMessage` should show `t('wasbas.rt.1000') + ': ' + error.detail` when a detail is present (change request 8).
- **Corpus:**
  - E3 and E4 deliver ≥ 18 `exc_` programs, including `LoadImage` error 53 caught and uncaught error 1000. Their names are listed in those tasks.
  - The exit criterion needs `exc_` ≥ 22, so F adds at least 4 with other names. Good gaps:
    - `Finally` with `Continue` inside a loop;
    - a `When` filter that throws;
    - `Throw Nothing` (error 91);
    - `Err` before any Catch (0 and "").
  - E's programs cover the statement kinds `TryStmt` and `ThrowStmt` for the conformance coverage test.
- **Pending set:** after E1, WB2401–WB2404 have expectations in `internal/wasbas/testdata/sema/p4a_try.bas`. They stay in `pendingP4a` (`sema/coverage_test.go`) until F's last task empties the set.
- **Topics and docs:**
  - The reference topic for exceptions covers `Try`/`Catch`/`When`/`Finally`/`Exit Try`/`Throw`, `Exception.Message`, `RuntimeError.Number`, `Err.Number`/`Err.Description` (read-only) and error 1000.
  - `Err`, `Exception` and `RuntimeError` are no builtins: `Err` is sema-only, and the classes come from the prelude. They do not belong in builtin lists.
  - `documentation/wasbas.md` (`### Language (P4a)`) and the agent manual's Language list need the same items.
  - The host import table in `documentation/wasbas.md`, if it lists rows, gains `wb.err_take` and `wb.rt_exc`.
- **Reserved names:** `__`-prefixed names are reserved (Part C). The exceptions prelude uses `__msg`, `__stmt`, `__num`, `__RuntimeText`, `__ErrNumber` and `__ErrText`.
- **Star Garden:** its `Try` makes it a catchable program. Its IR then has `$wb_exc`, the `err_take` prologue call and post-call tests, so its L1 step count rises slightly. Check `max_steps` headroom when you write `expect.json`.

## Part 0 change requests (continued)

12. **Every procedure of a catchable program is lowered in catchable mode.**
   - **Change:** in §9.1.3, "user code" means every function that lowering builds from BASIC source:
     - user modules and prelude modules (`exceptions`, `collections`, `vec`);
     - generic instances, class members (methods, accessors, operators, constructors), init procs and lambdas.
   - `Program.Catchable` is still set only by `Try`/`Throw` in a user module (P4a-10). Once it is set, it switches all of these functions to catchable mode. Only rtlib functions and generated (`FuncGen`) functions are left to the post-pass of §9.1.4.
   - **Evidence:**
     - Part D's notes (D6, `D-06.md:76`) say `__Raise(n)` "is `fs.raise(n)` at the current statement, which is the prelude statement that calls it".
     - `List.Item` raises 9 and `Queue.Dequeue` raises 5 that way (C4 `collections.bas`). `List.Sort` and `List.RemoveAll` call user lambdas.
     - If prelude code were lowered in trap mode, none of these errors could be caught, and a lambda's exception could not pass back through `Sort`.
   - **Implementation:** `lowerProc` runs for each of these functions, and E3 hooks catchable mode into `lowerProc`. No function is excluded.
   - **Pinned by:** `exc_prelude_catch` (E3). It catches `Queue.Dequeue` on an empty queue as `RuntimeError` with `Number = 5`, catches `List` item 9, and catches error 11 raised by a `Sort` comparer and by a `RemoveAll` predicate.
13. **Precise points of §9.1** (written down for the implementation and for Part F):
   - **`$wb_exc` stays null while a `Finally` runs.**
     - On the way out, the exception waits in a local and is stored again after the `Finally`. §9.1.5's "`$wb_exc = e` again" happens after the Finally, not before it.
     - Otherwise every post-call test inside the Finally would see the pending exception and jump away.
     - `$wb_uncaught` also clears `$wb_exc` before it calls `__ErrText`, for the same reason.
   - **Leaving with Return, Exit or Continue.** These statements (including `Exit Try`) store a pending action when they leave a Try body or Catch clause that has a Finally. The Finally ends with one `switch` on that value: 0 = past the Try, 1 = rethrow, 2+k = the k-th recorded jump.
   - **ByRef arguments are not copied back when the callee throws.** The post-call test runs before the copy-out (P0-10 copy-in/copy-out).
   - **Clause tests use the Try statement's id.** A clause's type test and its `When` filter run under the id of the `Try` statement (a `CatchClause` has no statement id). An error inside a filter therefore reports the `Try` line.
   - **The `err_take` prologue call.** Lowering inserts `call.host wb.err_take` as the first value of `$main`. `seedRNG` later puts its two values in front of it. `rt_rnd_seed` reports no statement errors, so change request 6 still holds.

### Task E3: Catchable lowering of Try, Catch, When, Finally and Throw

**Files:**
- Create: `internal/wasbas/lower/exceptions.go` (catchable state, `$wb_exc`/`$wb_errnum`/`$wb_errdesc`, check and raise paths, post-call and `err_take` tests, `$wb_rterr`, `$wb_uncaught`, `Err`)
- Create: `internal/wasbas/lower/trystmt.go` (Try/Catch/When/Finally with pending actions, Throw, leaving through Finally)
- Modify: `internal/wasbas/lower/lower.go` (field `exc`, `declareExc` in `run`, `excBegin`/`excEnd` in `lowerProc`)
- Modify: `internal/wasbas/lower/ssa.go` (field `exc`; `check`, `raise` and `host` hooks)
- Modify: `internal/wasbas/lower/expr.go` (division, narrowing and float-to-int checks; `Err` reads)
- Modify: `internal/wasbas/lower/arrays.go` (two bounds checks)
- Modify: `internal/wasbas/lower/members.go` (`callFunc` post-call test, `checkNull`)
- Modify: `internal/wasbas/lower/control.go` (`exitStmt`, `continueStmt`, `returnStmt` through Finally; `innermostAt`)
- Modify: `internal/wasbas/lower/stmt.go` (`TryStmt`, `ThrowStmt` cases)
- Modify: `internal/wasbas/interp/exceptions_test.go` (`TestUncaughtException`)
- Create: `internal/wasbas/testdata/ir/try.bas`; `try.l0.ir` and `try.l1.ir` are written by `-update`
- Create: `internal/wasbas/testdata/conformance/{exc_catch_runtime,exc_when_filter,exc_finally_paths,exc_throw_custom,exc_rethrow,exc_propagate_calls,exc_uncaught_custom,exc_uncaught_runtime,exc_loadimage_53,exc_prelude_catch}.bas` and the matching `.out` files
- Test: `TestConformance/cases/exc_*`, `TestUncaughtException`, `TestIRGoldens`, the Node stage `scripts/test-wasbas.mjs`

`casts.go` and `intrinsics.go` need no edit, although the header lists `casts.go`. `raiseWhen` (13) and `__Raise` both go through `fs.raise`, which this task hooks.

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/testdata/conformance/exc_catch_runtime.bas`
```basic
' exc_catch_runtime: errors 11, 9, 6 and 91 in a callee become catchable RuntimeErrors
Class Box
    Public Count As Integer
End Class
Function Fail(kind As Integer) As Integer
    Dim a(2) As Integer
    Dim d As Integer
    Dim big As Long = 3000000000
    Dim b As Box
    Select Case kind
        Case 1
            Return 7 \ d
        Case 2
            Return a(kind + 1)
        Case 3
            Return CInt(big)
        Case 4
            Return b.Count
    End Select
    Return kind * 10
End Function
Dim k As Integer
Dim r As Integer
For k = 1 To 5
    Try
        r = Fail(k)
        Print "kind " & k & " gives " & r
    Catch e As RuntimeError
        Print "kind " & k & " error " & e.Number & ": " & e.Message
        Print "err " & Err.Number & " " & Err.Description
    End Try
Next
Print "done"
```

File: `internal/wasbas/testdata/conformance/exc_catch_runtime.out`
```text
kind 1 error 11: Division by zero
err 11 Division by zero
kind 2 error 9: Subscript out of range
err 9 Subscript out of range
kind 3 error 6: Overflow
err 6 Overflow
kind 4 error 91: Object variable not set
err 91 Object variable not set
kind 5 gives 50
done
```

File: `internal/wasbas/testdata/conformance/exc_when_filter.bas`
```basic
' exc_when_filter: When picks among Catch clauses after the type test; the first match wins
Function Pick(n As Integer) As String
    Dim d As Integer
    Dim q As Integer
    Dim a(1) As Integer
    Dim r As String = "no error"
    Try
        If n = 1 Then q = n \ d
        If n = 2 Then a(n) = 1
        If n = 3 Then Throw New Exception("plain " & n)
        If n = 4 Then Throw New Exception("abc")
    Catch e As RuntimeError When e.Number = 9
        r = "nine"
    Catch e As RuntimeError When e.Number > 100
        r = "big"
    Catch e As RuntimeError
        r = "runtime " & e.Number
    Catch e As Exception When Len(e.Message) > 5
        r = "long " & e.Message
    End Try
    Return r
End Function
Dim i As Integer
Dim s As String
For i = 0 To 4
    Try
        s = Pick(i)
        Print i & ": " & s
    Catch e As Exception
        Print i & ": passed on " & e.Message & " " & Err.Number
    End Try
Next
```

File: `internal/wasbas/testdata/conformance/exc_when_filter.out`
```text
0: no error
1: runtime 11
2: nine
3: long plain 3
4: passed on abc 1000
```

File: `internal/wasbas/testdata/conformance/exc_finally_paths.bas`
```basic
' exc_finally_paths: Finally runs on the normal path, on exceptions, Exit, Continue and Return
Dim trace As String
Function Early(n As Integer) As Integer
    Try
        If n > 0 Then Return n * 2
        trace &= "[body]"
    Finally
        trace &= "[fin " & n & "]"
    End Try
    Return -1
End Function
Sub Walk(n As Integer)
    Try
        Try
            If n = 1 Then Exit Sub
            If n = 2 Then Exit Try
            trace &= "[inner]"
        Finally
            trace &= "[f1]"
        End Try
        trace &= "[after]"
    Finally
        trace &= "[f2]"
    End Try
End Sub
Dim r As Integer
r = Early(3)
Print r & " " & trace
trace = ""
r = Early(0)
Print r & " " & trace
Dim m As Integer
For m = 1 To 3
    trace = ""
    Walk(m)
    Print m & " " & trace
Next
trace = ""
Dim i As Integer
For i = 1 To 5
    Try
        If i = 2 Then Continue For
        If i = 4 Then Exit For
        trace &= "<" & i & ">"
    Finally
        trace &= "f" & i
    End Try
Next
Print trace & " i=" & i
trace = ""
Try
    Try
        trace &= "a"
        Dim z As Integer
        z = 1 \ (i - i)
    Finally
        trace &= "b"
    End Try
Catch e As RuntimeError
    trace &= "c" & e.Number
Finally
    trace &= "d"
End Try
Print trace
```

File: `internal/wasbas/testdata/conformance/exc_finally_paths.out`
```text
6 [fin 3]
-1 [body][fin 0]
1 [f1][f2]
2 [f1][after][f2]
3 [inner][f1][after][f2]
<1>f1f2<3>f3f4 i=4
abc11d
```

File: `internal/wasbas/testdata/conformance/exc_throw_custom.bas`
```basic
' exc_throw_custom: user exception classes with fields and an overridden Message
Class GameError
    Inherits Exception
    Public Level As Integer
    Sub New(msg As String, lvl As Integer)
        MyBase.New(msg)
        Level = lvl
    End Sub
End Class
Class OutOfFuel
    Inherits GameError
    Sub New()
        MyBase.New("fuel", 3)
    End Sub
    Overrides ReadOnly Property Message As String
        Get
            Return "out of fuel at level " & Level
        End Get
    End Property
End Class
Sub Fly(stage As Integer)
    If stage = 1 Then Throw New GameError("crash", 2)
    If stage = 2 Then Throw New OutOfFuel()
    If stage = 3 Then Throw New Exception("generic")
    Print "flying " & stage
End Sub
Dim s As Integer
For s = 0 To 3
    Try
        Fly(s)
    Catch f As OutOfFuel
        Print "fuel: " & f.Message & " (" & f.Level & ")"
    Catch g As GameError
        Print "game: " & g.Message & " level " & g.Level
    Catch x As Exception
        Dim ge As GameError = TryCast(x, GameError)
        Print "other: " & x.Message & " " & (ge Is Nothing) & " " & Err.Number
    End Try
Next
Dim boxed As Exception = New OutOfFuel()
Print boxed.Message
```

File: `internal/wasbas/testdata/conformance/exc_throw_custom.out`
```text
flying 0
game: crash level 2
fuel: out of fuel at level 3 (3)
other: generic True 1000
out of fuel at level 3
```

File: `internal/wasbas/testdata/conformance/exc_rethrow.bas`
```basic
' exc_rethrow: a bare Throw passes the same exception on through Finally, and Throw e keeps it too
Dim trail As String
Sub Inner()
    Throw New Exception("deep")
End Sub
Sub Middle()
    Try
        Inner()
    Catch e As Exception
        trail &= "middle saw " & e.Message & ";"
        Throw
    Finally
        trail &= "middle finally;"
    End Try
End Sub
Dim first As Exception
Try
    Try
        Middle()
    Catch e As Exception
        first = e
        trail &= "outer saw " & e.Message & ";"
        Throw e
    End Try
Catch again As Exception
    trail &= "same " & (again Is first) & ";"
End Try
Print trail
Try
    Dim n As Integer = 0
    Try
        n = 5 \ n
    Catch e As RuntimeError When e.Number = 11
        Throw
    End Try
Catch e As RuntimeError
    Print "rethrown " & e.Number & " " & Err.Description
End Try
```

File: `internal/wasbas/testdata/conformance/exc_rethrow.out`
```text
middle saw deep;middle finally;outer saw deep;same True;
rethrown 11 Division by zero
```

File: `internal/wasbas/testdata/conformance/exc_propagate_calls.bas`
```basic
' exc_propagate_calls: an error deep in a call chain skips the rest of every caller up to the handler
Class Account
    Public Balance As Integer
    Sub Withdraw(amount As Integer)
        If amount > Balance Then Throw New Exception("short by " & (amount - Balance))
        Balance -= amount
    End Sub
End Class
Function Spend(acc As Account, amount As Integer) As Integer
    acc.Withdraw(amount)
    Print "spent " & amount
    Return acc.Balance
End Function
Function Budget(acc As Account, items() As Integer) As Integer
    Dim i As Integer
    Dim last As Integer
    For i = 0 To UBound(items)
        last = Spend(acc, items(i))
    Next
    Return last
End Function
Dim wallet As New Account
wallet.Balance = 10
Dim plan(2) As Integer
plan(0) = 3
plan(1) = 9
plan(2) = 1
Dim rest As Integer = -1
Try
    rest = Budget(wallet, plan)
    Print "never"
Catch e As Exception
    Print "stopped: " & e.Message & ", balance " & wallet.Balance & ", rest " & rest
End Try
Print "err " & Err.Number & " " & Err.Description
Dim none As Account
Try
    rest = Spend(none, 1)
Catch e As RuntimeError
    Print "error " & e.Number & " rest " & rest
End Try
```

File: `internal/wasbas/testdata/conformance/exc_propagate_calls.out`
```text
spent 3
stopped: short by 2, balance 7, rest -1
err 1000 short by 2
error 91 rest -1
```

File: `internal/wasbas/testdata/conformance/exc_uncaught_custom.bas`
```basic
' exc_uncaught_custom: an exception nobody catches stops with error 1000 at its Throw after Finally ran
' expect-error: 1000 @ 8
Sub Launch(code As Integer)
    Try
        Print "countdown " & code
        If code > 2 Then
            Print "abort"
            Throw New Exception("launch aborted")
        End If
    Finally
        Print "pad cleared"
    End Try
End Sub
Launch(1)
Launch(3)
Print "never"
```

File: `internal/wasbas/testdata/conformance/exc_uncaught_custom.out`
```text
countdown 1
pad cleared
countdown 3
abort
pad cleared
```

File: `internal/wasbas/testdata/conformance/exc_uncaught_runtime.bas`
```basic
' exc_uncaught_runtime: an uncaught runtime error keeps its number and line after Finally runs
' expect-error: 9 @ 8
Dim slots(3) As Integer
Sub Fill(i As Integer)
    Try
        Print "fill " & i
        slots(i) = i * i
        slots(i + 2) = i
    Finally
        Print "checked " & i
    End Try
End Sub
Fill(1)
Try
    Fill(2)
Catch e As RuntimeError When e.Number = 11
    Print "never"
End Try
Print "never"
```

File: `internal/wasbas/testdata/conformance/exc_uncaught_runtime.out`
```text
fill 1
checked 1
fill 2
checked 2
```

File: `internal/wasbas/testdata/conformance/exc_loadimage_53.bas`
```basic
' exc_loadimage_53: LoadImage errors 53 (missing asset) and 52 (bad path) become catchable
Function Probe(spot As String) As String
    Dim h As Integer
    Dim r As String = "loaded"
    Try
        h = LoadImage(spot)
        r = "handle " & h
    Catch e As RuntimeError
        r = "error " & e.Number & " " & e.Message
    End Try
    Return r
End Function
Dim a As String
a = Probe("assets/missing.png")
Print a
a = Probe("../outside.png")
Print a
Print "err " & Err.Number & " " & Err.Description
```

File: `internal/wasbas/testdata/conformance/exc_loadimage_53.out`
```text
error 53 File not found
error 52 Bad file name or number
err 52 Bad file name or number
```

File: `internal/wasbas/testdata/conformance/exc_prelude_catch.bas`
```basic
' exc_prelude_catch: errors raised inside prelude code reach a user Try (Part E change request 12)
Dim q As New Queue(Of Integer)
Dim xs As New List(Of Integer)
Dim got As Integer
Dim zero As Integer
q.Enqueue(4)
got = q.Dequeue()
Try
    got = q.Dequeue()
    Print "never"
Catch e As RuntimeError
    Print "dequeue: " & e.Number & " " & e.Message & " got " & got
End Try
xs.Add(30)
xs.Add(10)
xs.Add(20)
Try
    got = xs(3)
Catch e As RuntimeError When e.Number = 9
    Print "item: " & e.Number & " count " & xs.Count
End Try
Try
    xs.Sort(Function(a, b) (a - b) \ zero)
Catch e As RuntimeError
    Print "sort: " & e.Number & " first " & xs(0)
End Try
Try
    got = xs.RemoveAll(Function(v) v \ zero > 0)
Catch e As RuntimeError
    Print "removeall: " & e.Number & " count " & xs.Count
End Try
Print "sum " & (xs(0) + xs(1) + xs(2))
```

File: `internal/wasbas/testdata/conformance/exc_prelude_catch.out`
```text
dequeue: 5 Illegal function call got 4
item: 9 count 3
sort: 11 first 30
removeall: 11 count 3
sum 60
```

The `Sort` comparer fails on its first call. That call is `compare(buf(0), buf(1))` with stride 1, which comes before any write to `buf`. `RemoveAll` fails on `match(buf(0))`. Neither one changes the list.

File: `internal/wasbas/testdata/ir/try.bas`
```basic
' try: Try, Catch with a type and When, Finally with Return, Throw, Err and Exit Try
Function Half(d As Integer) As Integer
    Try
        Return 10 \ d
    Finally
        Print "f"; d
    End Try
End Function

Sub Check(n As Integer)
    If n < 0 Then Throw New Exception("neg")
    Print Half(n)
End Sub

Try
    Check(2)
    Check(0)
Catch e As RuntimeError When e.Number = 11
    Print Err.Number; " "; e.Message
    Try
        Check(-1)
    Catch
        Print Err.Description
        Exit Try
    End Try
Catch x As Exception
    Throw
End Try
Print "end"
```

The golden program avoids two kinds of errors on purpose:
- rtlib errors such as `Mid` or `Sqr`;
- calls through virtual dispatchers.

So the E4 post-pass leaves it unchanged. Its stdout at L0 and L1 is `f 2`, ` 5`, `f 0`, ` 11 Division by zero`, `neg`, `end`.

Edit: `internal/wasbas/interp/exceptions_test.go`
Old:
```go
	r := Run(context.Background(), m, Options{})
	if r.Stop != StopError || r.Error == nil || r.Error.Number != 1000 || r.Error.Message != "boom" || r.Error.Line != 3 {
		t.Fatalf("rt_exc: stop %s error %+v internal %q", r.Stop, r.Error, r.Internal)
	}
}
```
New:
```go
	r := Run(context.Background(), m, Options{})
	if r.Stop != StopError || r.Error == nil || r.Error.Number != 1000 || r.Error.Message != "boom" || r.Error.Line != 3 {
		t.Fatalf("rt_exc: stop %s error %+v internal %q", r.Stop, r.Error, r.Internal)
	}
}

// TestUncaughtException runs a catchable program at L0 and L1 (P4a-11): a
// caught runtime error prints its number, and an exception nobody catches
// stops with error 1000 at its Throw and carries its message.
func TestUncaughtException(t *testing.T) {
	src := joinLines(
		"Dim d As Integer",
		"Try",
		"    Print 1 \x5c d",
		"Catch e As RuntimeError",
		"    Print e.Number",
		"End Try",
		"Throw New Exception(\"boom\")",
	)
	for _, optimize := range []bool{false, true} {
		r := Run(context.Background(), buildProgram(t, src, optimize), Options{})
		if r.Stop != StopError || r.Error == nil || r.Error.Number != 1000 || r.Error.Message != "boom" || r.Error.Line != 7 || r.Stdout != " 11\n" {
			t.Fatalf("optimize %v: stop %s error %+v stdout %q internal %q", optimize, r.Stop, r.Error, r.Stdout, r.Internal)
		}
	}
}
```

`buildProgram` and `joinLines` are the package's test helpers (`bench_test.go`). No import changes.

- [ ] **Step 2: Run the new tests and see them fail**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/exc_' -count=1
go test ./internal/wasbas/interp -run 'TestUncaughtException' -count=1
go test ./internal/wasbas/lower -run 'TestIRGoldens/^try$' -count=1
```
Expected: all three FAIL with WB9001 from lowering, `statement *ast.TryStmt is not lowered` (or `*ast.ThrowStmt`, whichever function is lowered first).
- The conformance run fails every one of the ten `exc_` cases with "compile failed".
- The interp test fails inside `buildProgram` ("lower: …").
- Sema must accept every program. A WB1xxx or WB2xxx diagnostic is a Part A/B/E1 gap: stop and report it rather than change the program.

- [ ] **Step 3: Impact analysis of the functions this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "lowerProc" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "callFunc" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkNull" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "elemLval" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "f2i" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "binary" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "exitStmt" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "continueStmt" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "returnStmt" --direction upstream --repo .
```
Expected: `risk: UNKNOWN` or LOW for each, because the index lacks most WasBas symbols. On HIGH or CRITICAL, stop and report.

`run`, `check`, `raise`, `host`, `natural`, `convert`, `bound` and `statement` also get hooks. Their names are too generic for the index, so treat them as UNKNOWN and confirm the callers with a scoped grep:

```bash
git grep -n -e "l\.run(" -e "fs\.check(" -e "fs\.raise(" -e "fs\.host(" -e "fs\.natural(" -e "fs\.convert(" -e "fs\.bound(" -e "fs\.statement(" -e "fs\.callFunc(" -e "fs\.checkNull(" -- internal/wasbas
```
Expected: every hit is in `internal/wasbas/lower/`, since all of these are unexported. Continue.

Every hook keeps the old emission when `fs.exc` is nil, which it is in every non-catchable program. The goldens in Step 11 prove it.

- [ ] **Step 4: Create `exceptions.go`**

File: `internal/wasbas/lower/exceptions.go`
```go
package lower

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// excProg is the program-wide exception state (Part 0 P4a §9.1). A catchable
// program lowers every function that comes from BASIC source in catchable
// mode: user and prelude modules, generic instances, members, init procs and
// lambdas (Part E change request 12). Generated and rtlib functions are left
// to the unwind pass.
type excProg struct {
	// catchable is Program.Catchable.
	catchable bool
	// global is $wb_exc, the exception in flight; nil unless catchable.
	global *ir.Global
	// errNum and errDesc are $wb_errnum and $wb_errdesc; nil unless Err is used.
	errNum, errDesc *ir.Global
	// exc and rt are the prelude classes Exception and RuntimeError.
	exc, rt *types.ClassType
	// stmtField is Exception.__stmt and numField RuntimeError.__num.
	stmtField, numField *types.Field
	// rtCtor is RuntimeError.New(number).
	rtCtor *sema.Proc
	// errNumber and errText are @exceptions.__ErrNumber and __ErrText.
	errNumber, errText *sema.Proc
}

// excFn is the exception state of one function in catchable mode.
type excFn struct {
	// unwind is the unwind exit: zero results, or $wb_uncaught in $main.
	unwind *ir.Block
	// targets are the blocks a raise goes to, innermost last.
	targets []*ir.Block
	// fins are the enclosing Finally blocks, innermost last.
	fins []*finCtx
	// caught holds the exception of each enclosing Catch, for a bare Throw.
	caught []*ir.Value
}

// declareExc creates the exception globals and finds the prelude members that
// lowering calls. A program without Try, Throw and Err gets nothing, so its IR
// stays byte-identical.
func (l *lowerer) declareExc() {
	x := &excProg{catchable: l.prog.Catchable}
	l.exc = x
	if x.catchable {
		for _, ct := range l.prog.Classes {
			switch ct.IRName() {
			case "@exceptions.Exception":
				x.exc = ct
			case "@exceptions.RuntimeError":
				x.rt = ct
			}
		}
		if x.exc == nil || x.rt == nil {
			panic(internalf("catchable program without the exceptions prelude"))
		}
		x.stmtField = classField(x.exc, "__stmt")
		x.numField = classField(x.rt, "__num")
		for _, m := range x.rt.Ctors() {
			if mi := l.prog.Members[m]; mi != nil && mi.Proc != nil && len(mi.Proc.Params) == 1 {
				x.rtCtor = mi.Proc
			}
		}
		for _, p := range l.prog.Procs {
			switch p.IRName() {
			case "@exceptions.__ErrNumber":
				x.errNumber = p
			case "@exceptions.__ErrText":
				x.errText = p
			}
		}
		if x.rtCtor == nil || x.errNumber == nil || x.errText == nil {
			panic(internalf("the exceptions prelude lacks RuntimeError.New, __ErrNumber or __ErrText"))
		}
		x.global = l.m.AddGlobal("$wb_exc", l.irType(x.exc))
	}
	if len(l.info.ErrUses) > 0 {
		x.errNum = l.m.AddGlobal("$wb_errnum", ir.I32)
		x.errDesc = l.m.AddGlobal("$wb_errdesc", ir.Ref(l.str))
	}
}

// classField returns the field of class ct named name (case-insensitive).
func classField(ct *types.ClassType, name string) *types.Field {
	for _, f := range ct.Fields {
		if strings.EqualFold(f.Name, name) {
			return f
		}
	}
	panic(internalf("class %s has no field %s", ct, name))
}

// excBegin runs right after fs.exit is created. $main sets Err.Description to
// "". In a catchable program every function gets its unwind exit, and $main
// arms wb.err_take as its first value (Part E change request 6) and builds
// $wb_uncaught.
func (fs *fnState) excBegin() {
	x := fs.l.exc
	if x == nil {
		return
	}
	isMain := fs.f.Kind == ir.FuncMain
	if isMain && x.errDesc != nil {
		fs.gset(x.errDesc, fs.strConst(""))
	}
	if !x.catchable {
		return
	}
	fs.exc = &excFn{unwind: fs.f.NewBlock()}
	if isMain {
		fs.atEntry(func() *ir.Value { return fs.host("wb.err_take") })
		fs.l.uncaughtFunc()
	}
}

// excEnd completes the unwind exit after the normal exit. $main reports the
// exception through $wb_uncaught; any other function returns zero values, and
// its caller's post-call test takes over.
func (fs *fnState) excEnd() {
	if fs.exc == nil {
		return
	}
	fs.start(fs.exc.unwind)
	if fs.f.Kind == ir.FuncMain {
		u := fs.l.uncaughtFunc()
		fs.v(ir.OpCall, ir.Void).Func = u
		fs.cur().SetUnreachable()
		fs.b = nil
		return
	}
	vals := make([]*ir.Value, len(fs.f.Results))
	for i, t := range fs.f.Results {
		vals[i] = fs.zeroOf(t)
	}
	fs.cur().SetReturn(vals...)
	fs.b = nil
}

// zeroOf is the zero of IR type t: 0, or a typed null for a reference.
func (fs *fnState) zeroOf(t ir.Type) *ir.Value {
	if t.Kind == ir.KRef {
		return fs.dop(ir.OpConstNull, t, t.Heap)
	}
	return fs.zeroIR(t)
}

// gget reads global g.
func (fs *fnState) gget(g *ir.Global) *ir.Value {
	v := fs.v(ir.OpGlobalGet, g.Type)
	v.Global = g
	return v
}

// gset writes v to global g.
func (fs *fnState) gset(g *ir.Global, v *ir.Value) {
	fs.v(ir.OpGlobalSet, ir.Void, v).Global = g
}

// checkOp emits the runtime check op with operands args. Outside catchable
// mode it is the check itself (operands, then the stmt id), exactly as before.
// In catchable mode it is the matching test op and a branch to a raise block
// (Part 0 P4a §9.1.3).
func (fs *fnState) checkOp(op ir.Op, aux int64, args ...*ir.Value) {
	if fs.exc == nil {
		c := fs.v(op, ir.Void, append(args, fs.stmtVal())...)
		c.AuxInt = aux
		return
	}
	if fs.ins != nil {
		panic(internalf("check inside the entry prologue"))
	}
	top, ok := ir.TestOf(op)
	if !ok {
		panic(internalf("op %v has no test op", op))
	}
	t := fs.v(top, ir.I32, args...)
	t.AuxInt = aux
	bad, good := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(t, bad, good)
	fs.start(bad)
	fs.raiseTo(fs.i32(int64(checkNumber(op))))
	fs.start(good)
}

// checkNumber is the runtime error a check op raises (the numbers codegen and
// interp use).
func checkNumber(op ir.Op) int {
	switch op {
	case ir.OpCheckBounds:
		return 9
	case ir.OpCheckNull:
		return 91
	case ir.OpCheckDivZero:
		return 11
	}
	return 6
}

// raiseTo raises runtime error num at the current statement in catchable mode:
// $wb_rterr stores a new RuntimeError, then control goes to the innermost
// handler or the unwind exit.
func (fs *fnState) raiseTo(num *ir.Value) {
	st := fs.stmtVal()
	fs.v(ir.OpCall, ir.Void, num, st).Func = fs.l.rterrFunc()
	fs.jump(fs.raiseTarget())
}

// raiseTarget is where an exception raised here goes: the innermost handler,
// or the unwind exit.
func (fs *fnState) raiseTarget() *ir.Block {
	if n := len(fs.exc.targets); n > 0 {
		return fs.exc.targets[n-1]
	}
	return fs.exc.unwind
}

// afterCall follows a call to a function that may throw: a non-null $wb_exc
// goes to the innermost handler or the unwind exit (Part 0 P4a §9.1.3).
func (fs *fnState) afterCall() {
	if fs.ins != nil {
		panic(internalf("call check inside the entry prologue"))
	}
	none := fs.v(ir.OpTestNull, ir.I32, fs.gget(fs.l.exc.global))
	ok := fs.f.NewBlock()
	fs.branch(none, ok, fs.raiseTarget())
	fs.start(ok)
}

// takeErr follows a Stmt host import in catchable mode. The import recorded
// its error instead of stopping (Part 0 P4a §9.2), and wb.err_take returns it,
// or 0.
func (fs *fnState) takeErr() {
	n := fs.host("wb.err_take")
	bad, good := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(n, bad, good)
	fs.start(bad)
	fs.raiseTo(n)
	fs.start(good)
}

// mayThrow reports whether a call to f needs the post-call test. Allocations,
// copies, equality, hashes and interface tests are generated code that never
// raises (Part 0 P4a §9.1.3); dispatchers and every BASIC function may.
func mayThrow(f *ir.Func) bool {
	if f.Kind != ir.FuncGen {
		return true
	}
	for _, p := range []string{"$new_", "$copy_", "$eq_", "$isa_", "$hash_str"} {
		if strings.HasPrefix(f.Name, p) {
			return false
		}
	}
	return true
}

// setErr makes Err describe the caught exception e when the program uses Err
// (P4a-13).
func (fs *fnState) setErr(e *ir.Value) {
	x := fs.l.exc
	if x.errNum == nil {
		return
	}
	n := fs.callFunc(fs.l.funcs[x.errNumber], e)
	d := fs.callFunc(fs.l.funcs[x.errText], e)
	fs.gset(x.errNum, n)
	fs.gset(x.errDesc, d)
}

// errExpr lowers Err.Number and Err.Description (P4a-13, Part E change
// request 3): reads of the globals that each entered Catch sets.
func (fs *fnState) errExpr(e ast.Expr) (*ir.Value, types.Type, bool) {
	sel, ok := e.(*ast.SelectorExpr)
	if !ok {
		return nil, nil, false
	}
	num, ok := fs.l.info.ErrUses[sel]
	if !ok {
		return nil, nil, false
	}
	if num {
		return fs.gget(fs.l.exc.errNum), types.TInteger, true
	}
	return fs.gget(fs.l.exc.errDesc), types.TString, true
}

// rterrFunc is $wb_rterr(num, stmt): $wb_exc = New RuntimeError(num) with
// __stmt = stmt. Its callers jump to a handler right after it, so it needs
// no test of its own; the unwind pass skips it.
func (l *lowerer) rterrFunc() *ir.Func {
	x := l.exc
	return l.genFunc("$wb_rterr", []ir.Type{ir.I32, ir.I32}, nil, func(fs *fnState) {
		p := fs.f.Entry().Params
		alloc := l.allocFunc(x.rt)
		obj := fs.v(ir.OpCall, alloc.Results[0])
		obj.Func = alloc
		fs.callFunc(l.funcs[x.rtCtor], obj, p[0])
		fs.fieldSet(obj, x.exc, x.stmtField, p[1])
		fs.gset(x.global, fs.refTo(obj, l.classHeap(x.exc)))
		fs.cur().SetReturn()
	})
}

// uncaughtFunc is $wb_uncaught(), the end of $main's unwind exit (Part 0 P4a
// §9.1.7). A RuntimeError stops with its number; any other exception stops
// with error 1000 and its message. $wb_exc is cleared first, so __ErrText
// runs like any other call (Part E change request 13). The unwind pass skips
// it.
func (l *lowerer) uncaughtFunc() *ir.Func {
	x := l.exc
	return l.genFunc("$wb_uncaught", nil, nil, func(fs *fnState) {
		e := fs.gget(x.global)
		fs.gset(x.global, fs.null(x.exc))
		st := fs.fieldGet(e, x.exc, x.stmtField)
		rt, other := fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(fs.instanceOf(e, x.rt), rt, other)
		fs.start(rt)
		num := fs.fieldGet(fs.refTo(e, l.classHeap(x.rt)), x.rt, x.numField)
		fs.host("wb.rt_error", num, st)
		fs.cur().SetUnreachable()
		fs.b = nil
		fs.start(other)
		msg := fs.callFunc(l.funcs[x.errText], e)
		fs.host("wb.rt_exc", fs.i32(1000), st, msg)
		fs.cur().SetUnreachable()
		fs.b = nil
	})
}
```

Notes on the API this file relies on:
- **From D2:** `fs.null`, `fs.fieldGet`/`fieldSet`, `fs.callFunc`, `l.allocFunc` and `l.classHeap`.
- **From D3:** `fs.instanceOf` (cid range test on a non-null object) and `fs.refTo`.
- **From D1:** `ir.TestOf` and `ir.OpTestNull`.
- **Calls inside the generated functions.** `$wb_rterr` and `$wb_uncaught` are built by `genFunc`, whose `fnState` has `exc == nil`. Their calls therefore get no post-call test, and their host calls get no `err_take`.

- [ ] **Step 5: Create `trystmt.go`**

File: `internal/wasbas/lower/trystmt.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// finCtx is a Finally while the body and the Catch clauses of its Try are
// lowered (Part 0 P4a §9.1.6). Each way out of them sets pending and enters
// the Finally, which is lowered once and then continues by pending: 0 past
// the Try, 1 rethrow saved, 2+k the k-th recorded jump.
type finCtx struct {
	// entry is the first block of the Finally.
	entry *ir.Block
	// pending selects the continuation after the Finally.
	pending *tempVar
	// saved is the exception a rethrow stores again after the Finally.
	saved *tempVar
	// depth is len(fs.flow.loops) inside the Try: a jump to a loop-stack
	// entry below it leaves the Try.
	depth int
	// actions are the jumps that leave through the Finally (pending 2+k).
	actions []finAction
}

// finAction is a jump out of a Try: its target and the loop-stack index of
// the block it belongs to (-1 for the function exit).
type finAction struct {
	target *ir.Block
	at     int
}

// tryStmt lowers Try/Catch/When/Finally (Part 0 P4a §9.1.5-6). The body
// raises to handler, which takes the exception and tests the clauses in
// order. An exception that no clause takes goes on outward, through the
// Finally when there is one. The Try is a BlockTry entry of the loop stack,
// so Exit Try leaves to done.
func (fs *fnState) tryStmt(s *ast.TryStmt) {
	ex := fs.exc
	if ex == nil {
		panic(internalf("Try in a program that is not catchable"))
	}
	x := fs.l.exc
	id := fs.sid
	done, handler := fs.f.NewBlock(), fs.f.NewBlock()
	fs.push(ast.BlockTry, done, nil)
	var fin *finCtx
	if s.HasFinally {
		fin = &finCtx{entry: fs.f.NewBlock(), pending: &tempVar{t: types.TInteger}, saved: &tempVar{t: x.exc}, depth: len(fs.flow.loops)}
		fs.writeVar(fin.saved, fs.null(x.exc))
		ex.fins = append(ex.fins, fin)
	}
	ex.targets = append(ex.targets, handler)
	fs.stmts(s.Body)
	ex.targets = ex.targets[:len(ex.targets)-1]
	fs.endPart(fin, done)

	var rethrow *ir.Block
	if fin != nil {
		rethrow = fs.f.NewBlock()
	}
	if len(handler.Preds) > 0 {
		fs.start(handler)
		fs.sid = id
		e := fs.gget(x.global)
		fs.gset(x.global, fs.null(x.exc))
		if rethrow != nil {
			ex.targets = append(ex.targets, rethrow)
		}
		ex.caught = append(ex.caught, e)
		for _, cl := range s.Catches {
			if fs.b == nil {
				break
			}
			if cl != nil {
				fs.catchClause(cl, e, id, fin, done)
			}
		}
		ex.caught = ex.caught[:len(ex.caught)-1]
		if rethrow != nil {
			ex.targets = ex.targets[:len(ex.targets)-1]
		}
		if fs.b != nil {
			fs.passOn(fin, e)
		}
	}
	if rethrow != nil && len(rethrow.Preds) > 0 {
		// An exception raised inside a Catch clause runs the Finally too.
		fs.start(rethrow)
		fs.sid = id
		r := fs.gget(x.global)
		fs.gset(x.global, fs.null(x.exc))
		fs.passOn(fin, r)
	}
	fs.pop()
	if fin != nil {
		ex.fins = ex.fins[:len(ex.fins)-1]
		fs.finally(s.Finally, fin, id, done)
	}
	fs.start(done)
}

// catchClause lowers one Catch clause for the exception e: the type test, the
// variable, When, Err and the body. It leaves fs.b at the next clause's test,
// or nil when the clause takes every exception.
func (fs *fnState) catchClause(cl *ast.CatchClause, e *ir.Value, id int, fin *finCtx, done *ir.Block) {
	x := fs.l.exc
	fs.sid = id
	ct := x.exc
	var sym *sema.Symbol
	if cl.Var != nil {
		sym = fs.l.info.Defs[cl.Var]
		if sym == nil {
			panic(internalf("Catch variable %s is not declared", cl.Var.Name))
		}
		if c, ok := sym.Type.(*types.ClassType); ok {
			ct = c
		}
	}
	miss := fs.f.NewBlock()
	if ct != x.exc {
		hit := fs.f.NewBlock()
		fs.branch(fs.instanceOf(e, ct), hit, miss)
		fs.start(hit)
	}
	if sym != nil {
		fs.dimCell(sym)
		fs.store(sym, fs.refTo(e, fs.l.classHeap(ct)))
	}
	if cl.When != nil {
		hit := fs.f.NewBlock()
		fs.branch(fs.cond(cl.When), hit, miss)
		fs.start(hit)
	}
	fs.setErr(e)
	fs.stmts(cl.Body)
	fs.endPart(fin, done)
	if len(miss.Preds) == 0 {
		fs.b = nil
		return
	}
	fs.start(miss)
}

// endPart ends the Try body or a Catch clause on its normal path: into the
// Finally with pending 0, or straight past the Try.
func (fs *fnState) endPart(fin *finCtx, done *ir.Block) {
	if fs.b == nil {
		return
	}
	if fin == nil {
		fs.jump(done)
		return
	}
	fs.writeVar(fin.pending, fs.i32(0))
	fs.jump(fin.entry)
}

// passOn sends the exception e outward: through the Finally when there is one
// ($wb_exc stays null while it runs, Part E change request 13), else straight
// to the enclosing handler or the unwind exit.
func (fs *fnState) passOn(fin *finCtx, e *ir.Value) {
	if fin != nil {
		fs.writeVar(fin.saved, e)
		fs.writeVar(fin.pending, fs.i32(1))
		fs.jump(fin.entry)
		return
	}
	fs.gset(fs.l.exc.global, e)
	fs.jump(fs.raiseTarget())
}

// finally lowers the Finally block once and continues by pending: past the
// Try (0, and any value without a case), rethrow (1) or the recorded jumps
// (2+k).
func (fs *fnState) finally(body []ast.Stmt, fin *finCtx, id int, done *ir.Block) {
	if len(fin.entry.Preds) == 0 {
		return
	}
	fs.start(fin.entry)
	fs.sid = id
	fs.stmts(body)
	if fs.b == nil {
		return
	}
	p := fs.readVar(fin.pending)
	out := fs.f.NewBlock()
	cases := []ir.Edge{{To: done}, {To: out}}
	acts := make([]*ir.Block, len(fin.actions))
	for i := range acts {
		acts[i] = fs.f.NewBlock()
		cases = append(cases, ir.Edge{To: acts[i]})
	}
	fs.cur().SetSwitch(p, cases, ir.Edge{To: done})
	fs.b = nil
	fs.start(out)
	fs.gset(fs.l.exc.global, fs.readVar(fin.saved))
	fs.jump(fs.raiseTarget())
	for i, a := range fin.actions {
		fs.start(acts[i])
		fs.leave(a.target, a.at)
	}
}

// leave jumps to target, the exit or next block of loop-stack entry at (-1:
// the function exit). When Finally blocks lie in between, the jump becomes a
// pending action of the innermost one, whose dispatch leaves again from there
// (Part 0 P4a §9.1.6). Outside catchable mode it is a plain jump.
func (fs *fnState) leave(target *ir.Block, at int) {
	if fs.exc == nil || fs.b == nil {
		fs.jump(target)
		return
	}
	fins := fs.exc.fins
	if len(fins) == 0 || fins[len(fins)-1].depth <= at {
		fs.jump(target)
		return
	}
	fin := fins[len(fins)-1]
	k := -1
	for i, a := range fin.actions {
		if a.target == target {
			k = i
		}
	}
	if k < 0 {
		k = len(fin.actions)
		fin.actions = append(fin.actions, finAction{target: target, at: at})
	}
	fs.writeVar(fin.pending, fs.i32(int64(2+k)))
	fs.jump(fin.entry)
}

// throwStmt lowers Throw x and the bare Throw of a Catch (Part 0 P4a §9.1.3).
// Throw x raises error 91 when x is Nothing; otherwise x.__stmt becomes this
// statement. A bare Throw stores the caught exception again, unchanged.
func (fs *fnState) throwStmt(s *ast.ThrowStmt) {
	ex := fs.exc
	if ex == nil {
		panic(internalf("Throw in a program that is not catchable"))
	}
	x := fs.l.exc
	if s.X == nil {
		n := len(ex.caught)
		if n == 0 {
			panic(internalf("bare Throw outside a Catch"))
		}
		fs.gset(x.global, ex.caught[n-1])
		fs.jump(fs.raiseTarget())
		return
	}
	v, _ := fs.exprT(s.X)
	v = fs.refTo(v, fs.l.classHeap(x.exc))
	fs.checkOp(ir.OpCheckNull, 0, v)
	fs.fieldSet(v, x.exc, x.stmtField, fs.stmtVal())
	fs.gset(x.global, v)
	fs.jump(fs.raiseTarget())
}
```

How the pieces fit:
- **Sealing.** The handler, `miss`, `rethrow`, the Finally entry and `done` are each started (sealed) only after every edge into them exists. Braun SSA therefore fills their block parameters from all raise sites, post-call tests and pending jumps.
- **`Throw x`.** Sema converts `x` to `Exception` (E1 `throwStmt` → `coerce`), and `exprT` applies that conversion. `Throw Nothing` gives a typed null, which the null test turns into error 91.
- **Catch variables.** `dimCell` gives a captured Catch variable a fresh cell, like a `Dim` (P4a-15).

- [ ] **Step 6: `ssa.go`: the state field and the check, raise and host hooks**

Edit: `internal/wasbas/lower/ssa.go`
Old:
```go
	cells  map[*sema.Symbol]bool
	envMe  *ir.Value
	meType types.Type
}
```
New:
```go
	cells  map[*sema.Symbol]bool
	envMe  *ir.Value
	meType types.Type

	// Exceptions (E3): the state of catchable mode, nil outside it.
	exc *excFn
}
```

Edit: `internal/wasbas/lower/ssa.go`
Old:
```go
	v := fs.v(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = h.FullName()
	return v
}
```
New:
```go
	v := fs.v(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = h.FullName()
	if fs.exc != nil && host.Registry[h.Registry].Stmt {
		fs.takeErr()
	}
	return v
}
```

Edit: `internal/wasbas/lower/ssa.go`
Old:
```go
func (fs *fnState) check(kind ir.ArithKind, args ...*ir.Value) {
	c := fs.v(ir.OpCheckOverflow, ir.Void, append(args, fs.stmtVal())...)
	c.AuxInt = int64(kind)
}
```
New:
```go
func (fs *fnState) check(kind ir.ArithKind, args ...*ir.Value) {
	fs.checkOp(ir.OpCheckOverflow, int64(kind), args...)
}
```

Edit: `internal/wasbas/lower/ssa.go`
Old:
```go
// raise ends the current block with raise num + unreachable.
func (fs *fnState) raise(num *ir.Value) {
	st := fs.stmtVal()
```
New:
```go
// raise ends the current block with raise num + unreachable. In catchable
// mode it takes the raise path of raiseTo instead (Part 0 P4a §9.1.3); that
// covers raiseIfNonZero, raiseWhen (casts.go) and __Raise (intrinsics.go).
func (fs *fnState) raise(num *ir.Value) {
	if fs.exc != nil {
		fs.raiseTo(num)
		return
	}
	st := fs.stmtVal()
```

`host.Registry[h.Registry].Stmt` is the registry row's flag (`ir.HostImport` does not copy `Stmt`). `wb.err_take` itself has no `Stmt`, so `takeErr` does not recurse.

- [ ] **Step 7: `lower.go`: the field, the globals and the function shape**

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	clo      *closureState
	intr     map[*sema.Call]string
```
New:
```go
	clo      *closureState
	intr     map[*sema.Call]string
	exc      *excProg
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	l.declareShared()
	main := l.m.NewFunc("$main", ir.FuncMain, nil, nil)
```
New:
```go
	l.declareShared()
	l.declareExc()
	main := l.m.NewFunc("$main", ir.FuncMain, nil, nil)
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	fs.exit = f.NewBlock()
	fs.memberPrologue()
```
New:
```go
	fs.exit = f.NewBlock()
	fs.excBegin()
	fs.memberPrologue()
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	fs.exit.SetReturn(fs.results()...)
	f.RemoveUnreachable()
}
```
New:
```go
	fs.exit.SetReturn(fs.results()...)
	fs.excEnd()
	f.RemoveUnreachable()
}
```

**Ordering.**
- `excBegin` runs before `memberPrologue`, so a constructor's base call and init-proc call already get their post-call tests.
- The exception globals come after the Shared globals, so older programs keep their global indexes.
- `lowerProc` lowers user procedures, prelude procedures, generic instances, init procs and lambdas alike. That is change request 12.

- [ ] **Step 8: `expr.go`, `arrays.go`, `members.go`: checks, `Err` and post-call tests**

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	if v, t, ok := fs.objectExpr(e); ok {
		return v, t
	}
```
New:
```go
	if v, t, ok := fs.objectExpr(e); ok {
		return v, t
	}
	if v, t, ok := fs.errExpr(e); ok {
		return v, t
	}
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
		fs.v(ir.OpCheckDivZero, ir.Void, y, fs.stmtVal())
```
New:
```go
		fs.checkOp(ir.OpCheckDivZero, 0, y)
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
			fs.v(ir.OpCheckNarrow, ir.Void, v, fs.stmtVal())
```
New:
```go
			fs.checkOp(ir.OpCheckNarrow, 0, v)
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	c := fs.v(ir.OpCheckF2I, ir.Void, v, fs.stmtVal())
	c.AuxInt = int64(k)
```
New:
```go
	fs.checkOp(ir.OpCheckF2I, int64(k), v)
```

Edit: `internal/wasbas/lower/arrays.go`
Old:
```go
		rel := fs.v(ir.OpSub, ir.I32, s, lb)
		fs.v(ir.OpCheckBounds, ir.Void, rel, n, fs.stmtVal())
```
New:
```go
		rel := fs.v(ir.OpSub, ir.I32, s, lb)
		fs.checkOp(ir.OpCheckBounds, 0, rel, n)
```

Edit: `internal/wasbas/lower/arrays.go`
Old:
```go
	fs.v(ir.OpCheckBounds, ir.Void, dm1, fs.i32(int64(t.Rank)), fs.stmtVal())
```
New:
```go
	fs.checkOp(ir.OpCheckBounds, 0, dm1, fs.i32(int64(t.Rank)))
```

Edit: `internal/wasbas/lower/members.go`
Old:
```go
	call := fs.v(ir.OpCall, t, args...)
	call.Func = f
	return call
}

// checkNull raises error 91 when the object x is Nothing.
func (fs *fnState) checkNull(x *ir.Value) {
	fs.v(ir.OpCheckNull, ir.Void, x, fs.stmtVal())
}
```
New:
```go
	call := fs.v(ir.OpCall, t, args...)
	call.Func = f
	if fs.exc != nil && mayThrow(f) {
		fs.afterCall()
	}
	return call
}

// checkNull raises error 91 when the object x is Nothing.
func (fs *fnState) checkNull(x *ir.Value) {
	fs.checkOp(ir.OpCheckNull, 0, x)
}
```

**Byte-identical IR.** Outside catchable mode, `checkOp` emits the same values in the same order as the old lines: the operands are evaluated first, then `stmtVal`, then the check. A check op without an aux keeps `AuxInt` 0.

**Where the post-call test goes.** It comes right after the call value, before `finishCall`'s result extracts and copy-outs. A throwing callee's ByRef arguments are therefore not copied back (change request 13).

- [ ] **Step 9: `control.go` and `stmt.go`: leaving through Finally, Try and Throw**

Edit: `internal/wasbas/lower/control.go`
Old:
```go
	panic(internalf("no enclosing block of kind %d", k))
}

func (fs *fnState) ifStmt(s *ast.IfStmt) {
```
New:
```go
	panic(internalf("no enclosing block of kind %d", k))
}

// innermostAt is innermost with the index of the block in fs.flow.loops.
func (fs *fnState) innermostAt(k ast.BlockKind) (loopCtx, int) {
	for i := len(fs.flow.loops) - 1; i >= 0; i-- {
		if fs.flow.loops[i].kind == k {
			return fs.flow.loops[i], i
		}
	}
	panic(internalf("no enclosing block of kind %d", k))
}

func (fs *fnState) ifStmt(s *ast.IfStmt) {
```

Edit: `internal/wasbas/lower/control.go`
Old:
```go
func (fs *fnState) exitStmt(s *ast.ExitStmt) {
	if s.Kind == ast.BlockSub || s.Kind == ast.BlockFunction {
		fs.jump(fs.exit)
		return
	}
	fs.jump(fs.innermost(s.Kind).exit)
}

func (fs *fnState) continueStmt(s *ast.ContinueStmt) {
	fs.jump(fs.innermost(s.Kind).next)
}
```
New:
```go
// exitStmt leaves the innermost block of its kind, or the procedure; Exit Try
// is a BlockTry exit. A Finally in between runs first (leave).
func (fs *fnState) exitStmt(s *ast.ExitStmt) {
	if s.Kind == ast.BlockSub || s.Kind == ast.BlockFunction {
		fs.leave(fs.exit, -1)
		return
	}
	c, at := fs.innermostAt(s.Kind)
	fs.leave(c.exit, at)
}

func (fs *fnState) continueStmt(s *ast.ContinueStmt) {
	c, at := fs.innermostAt(s.Kind)
	fs.leave(c.next, at)
}
```

Edit: `internal/wasbas/lower/control.go`
Old:
```go
			fs.store(res, fs.convert(v, t, res.Type))
		}
	}
	fs.jump(fs.exit)
}
```
New:
```go
			fs.store(res, fs.convert(v, t, res.Type))
		}
	}
	fs.leave(fs.exit, -1)
}
```

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
	case *ast.ReturnStmt:
		fs.returnStmt(s)
	default:
```
New:
```go
	case *ast.ReturnStmt:
		fs.returnStmt(s)
	case *ast.TryStmt:
		fs.tryStmt(s)
	case *ast.ThrowStmt:
		fs.throwStmt(s)
	default:
```

Outside catchable mode `leave` is `fs.jump(target)`, and `innermostAt` returns the same entry as `innermost`. The jumps are therefore unchanged.

Sema rules out the cases this lowering does not handle:
- GoTo across Try parts (WB2403);
- leaving a Finally with Return, Exit or Continue (WB2404).

- [ ] **Step 10: Format, vet and run the new tests**

```bash
gofmt -w internal/wasbas/lower/exceptions.go internal/wasbas/lower/trystmt.go internal/wasbas/lower/lower.go internal/wasbas/lower/ssa.go internal/wasbas/lower/expr.go internal/wasbas/lower/arrays.go internal/wasbas/lower/members.go internal/wasbas/lower/control.go internal/wasbas/lower/stmt.go internal/wasbas/interp/exceptions_test.go
gofmt -l internal/wasbas/lower internal/wasbas/interp
go vet ./internal/wasbas/lower ./internal/wasbas/interp
```
Expected: `gofmt -l` prints nothing and `go vet` prints nothing.

```bash
go build ./internal/wasbas/...
go test ./internal/wasbas/conformance -run 'TestConformance/cases/exc_' -count=1 -v
go test ./internal/wasbas/interp -run 'TestUncaughtException' -count=1
```
Expected: the build succeeds, and both test commands end with `ok`.
- The conformance run prints one `--- PASS: TestConformance/cases/exc_<name>` line for each of the ten programs. Each case ran at L0, L1, L2-IDE chaos 1–3 and L2-Release, and was built for the three profiles.

If a case fails, check these first:
- **WB9001 "Try in a program that is not catchable"**: E1's `noteCatchable` did not run for the user module.
- **WB9001 "catchable program without the exceptions prelude"**: Part C's prelude scan did not load `exceptions` for `Try`/`Throw`.
- **A verifier error about a block parameter or an edge**: a handler or Finally entry was started before all its edges existed. Every `fs.start` of such a block must come after the code that jumps to it.
- **`exc_loadimage_53` at L2 only**: the `res_i32` fetch path of E2 (`stmtValue` and `core.js` `res_i32`).

- [ ] **Step 11: Generate the IR golden `try` (writes goldens with `-update`) and review it**

```bash
go test ./internal/wasbas/lower -run 'TestIRGoldens/^try$' -count=1 -update
```
Expected: `ok`. The command creates `internal/wasbas/testdata/ir/try.l0.ir` and `try.l1.ir`. The run also checks that L0 and L1 both end with `StopDone` and the same stdout.

Review checklist for `try.l0.ir` (then `try.l1.ir`):
- **Globals:** the list ends with `@$wb_exc` (a ref to `C_@exceptions.Exception`), `@$wb_errnum` (i32) and `@$wb_errdesc` (ref str), in that order.
- **Start of `$main`:** the first value of the entry block is `call.host wb.err_take`. `try.bas` uses no RNG, so nothing comes before it.
- **End of `$main`:** a block ends with `call $wb_uncaught` followed by `unreachable`.
- **`Half`:**
  - `test.divzero` branches to a block with `call $wb_rterr`, which jumps to the Try's handler.
  - The handler reads `@$wb_exc` and stores `const.null` into it.
  - The Finally block prints, then ends with a `switch` on the pending value: three cases (past the Try, rethrow, the `Return` action) plus the default.
- **`Check`:** `Throw` stores the statement id into field 2 of `C_@exceptions.Exception` (`__stmt`; field 0 is `cid`, field 1 is `__msg`) before `global.set @$wb_exc`, and has a `test.null` on the thrown object.
- **Post-call tests:** every `call` to a user or prelude function is followed by `global.get @$wb_exc`, `test.null` and an `if`. Exceptions are `$new_…` allocations, `$wb_rterr` and rtlib calls.
- **Clause order in `$main`'s handler:**
  - the cid range test for `RuntimeError`;
  - the `Number` getter call for `When`;
  - calls to `@exceptions.__ErrNumber` and `__ErrText`, then `global.set @$wb_errnum` / `@$wb_errdesc`;
  - for the bare `Throw`, a `global.set @$wb_exc` of the handler's exception.
- **No traps left in BASIC functions:** no `check.*` op and no `raise` remain in user or prelude functions. rtlib functions may still have them until E4.
- **Unwind exits:** every user function except `$main` ends with an unwind block that returns zero values.
- **L1:** the same shape after opt. The tests are not folded away.

```bash
go test ./internal/wasbas/lower -count=1
```
Expected: `ok`. Without `-update`, every existing golden in `testdata/ir` compares equal, and so does `try`.

- [ ] **Step 12: Prove that programs without Try and Throw are unchanged**

```bash
git status --short internal/wasbas/testdata/ir
```
Expected: exactly three lines:
- `?? internal/wasbas/testdata/ir/try.bas`
- `?? internal/wasbas/testdata/ir/try.l0.ir`
- `?? internal/wasbas/testdata/ir/try.l1.ir`

No existing golden is modified. Their IR is byte-identical, because no golden program uses `Try`, `Throw` or `Err`.

- [ ] **Step 13: Run the Node stage**

```bash
node scripts/test-wasbas.mjs
```
Expected: no `FAIL` line, and the output ends with `wasbas: number cross-check … values OK` and `wasbas: … cases, … runs, … demos OK`. The script builds every conformance case for the three profiles and runs them in Node, including chaos seeds for `ide`. This takes several minutes.
- **What it checks for the new cases:** the ten `exc_` cases run in wasm, `exc_uncaught_custom` reports `1000@8`, and `exc_uncaught_runtime` reports `9@8`.
- **The other cases** prove that the wasm of non-catchable programs still behaves as before.

- [ ] **Step 14: Check file sizes**

```bash
wc -l internal/wasbas/lower/exceptions.go internal/wasbas/lower/trystmt.go internal/wasbas/lower/lower.go internal/wasbas/lower/ssa.go internal/wasbas/lower/expr.go internal/wasbas/lower/control.go internal/wasbas/lower/members.go internal/wasbas/lower/arrays.go internal/wasbas/lower/stmt.go
```
Expected: every file has at most 800 lines. `exceptions.go` and `trystmt.go` are each under 330. If an edited file is above 800, stop and report.

- [ ] **Step 15: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): catchable lowering of Try, Catch, When, Finally and Throw" -- internal/wasbas/lower/exceptions.go internal/wasbas/lower/trystmt.go internal/wasbas/lower/lower.go internal/wasbas/lower/ssa.go internal/wasbas/lower/expr.go internal/wasbas/lower/arrays.go internal/wasbas/lower/members.go internal/wasbas/lower/control.go internal/wasbas/lower/stmt.go internal/wasbas/interp/exceptions_test.go internal/wasbas/testdata/ir/try.bas internal/wasbas/testdata/ir/try.l0.ir internal/wasbas/testdata/ir/try.l1.ir internal/wasbas/testdata/conformance/exc_catch_runtime.bas internal/wasbas/testdata/conformance/exc_catch_runtime.out internal/wasbas/testdata/conformance/exc_when_filter.bas internal/wasbas/testdata/conformance/exc_when_filter.out internal/wasbas/testdata/conformance/exc_finally_paths.bas internal/wasbas/testdata/conformance/exc_finally_paths.out internal/wasbas/testdata/conformance/exc_throw_custom.bas internal/wasbas/testdata/conformance/exc_throw_custom.out internal/wasbas/testdata/conformance/exc_rethrow.bas internal/wasbas/testdata/conformance/exc_rethrow.out internal/wasbas/testdata/conformance/exc_propagate_calls.bas internal/wasbas/testdata/conformance/exc_propagate_calls.out internal/wasbas/testdata/conformance/exc_uncaught_custom.bas internal/wasbas/testdata/conformance/exc_uncaught_custom.out internal/wasbas/testdata/conformance/exc_uncaught_runtime.bas internal/wasbas/testdata/conformance/exc_uncaught_runtime.out internal/wasbas/testdata/conformance/exc_loadimage_53.bas internal/wasbas/testdata/conformance/exc_loadimage_53.out internal/wasbas/testdata/conformance/exc_prelude_catch.bas internal/wasbas/testdata/conformance/exc_prelude_catch.out
```
Expected:
- `detect-changes` lists the changed `lower` symbols. If it reports `partial: true` or `truncated: true`, run it again.
- The script makes one commit with the 33 paths: 2 new and 7 changed Go files in `lower`, the interp test, 3 IR golden files and 20 conformance files.

## Notes for Part F (update)

- **E3's `exc_` programs (10):**
  - `exc_catch_runtime`, `exc_when_filter`, `exc_finally_paths`, `exc_throw_custom`, `exc_rethrow`;
  - `exc_propagate_calls`, `exc_uncaught_custom`, `exc_uncaught_runtime`, `exc_loadimage_53`, `exc_prelude_catch`.

  E4 adds at least 8 more, so `exc` is at least 18 before F1. No name collides with F1's `exc_prelude_raises`, `exc_dispatch_unwind`, `exc_lambda_unwind` or `exc_member_kinds`.
- **Overlap with F1:** `exc_prelude_catch` already catches `Queue.Dequeue` 5, `List` item 9, and error 11 out of a `Sort` comparer and a `RemoveAll` predicate. F1's prelude and lambda programs can stay as planned; the overlap is harmless. To add coverage, prefer other members: `Stack.Pop`/`Peek` 5, `List.Insert`/`RemoveAt` 9, `Map`, closures called directly.
- **Gaps from the first notes:**
  - now covered: `Finally` with `Continue` in a loop (`exc_finally_paths`);
  - still open: a `When` filter that throws, `Throw Nothing` (91), and `Err` before any Catch (0 and `""`).
- **Semantics to respect when writing `.out` files** (change request 13):
  - When a callee throws, its ByRef arguments are not copied back.
  - An error inside a `When` filter reports the `Try` statement's line.
  - An uncaught error raised in prelude code reports the prelude statement (`@prelude/collections.bas`), as before.
- **Catch variables are clause-scoped (change request 1).** `exc_when_filter` reuses `e` in four clauses, like Part 0 §4.11's example. F1's rule "every Catch variable has its own name" is stricter than needed but harmless.
- **rtlib errors become catchable only in E4.** Until E4, errors raised inside rtlib still stop the program even inside `Try`: `Mid`/`Left`/`Right`/`Chr`/`String`/`Space` 5, `Sqr`/`Log` 5, `Read` 4/13, `ReDim` 9. F1 runs after E4 (F's change request 1), so it may use them.
- **Programs that use `Err` without `Try`/`Throw`** get `$wb_errnum`/`$wb_errdesc` but stay non-catchable. `Err` reads 0 and `""` there.

### Task E4: Unwind pass for rtlib and generated functions, and the remaining `exc_` programs

**Files:**
- Create: `internal/wasbas/lower/unwind.go` (the post-pass of Part 0 §9.1.4, the throw set, `rtThrows`)
- Create: `internal/wasbas/lower/unwind_test.go` (`TestUnwindPass`: the shape of one rewritten rtlib function and its call site)
- Modify: `internal/wasbas/lower/ssa.go` (`rt`: the `$wb_exc` test after an rtlib function that can raise a catchable error)
- Modify: `internal/wasbas/lower/lower.go` (`run` calls `unwindPass` before `seedRNG`)
- Create: `internal/wasbas/testdata/conformance/{exc_rtlib_strings,exc_rtlib_math,exc_read_data,exc_redim_bounds,exc_rtlib_uncaught,exc_fatal_memory,exc_when_throws,exc_throw_nothing,exc_virtual_rtlib}.bas` and the matching `.out` files
- Test: `TestUnwindPass`, `TestConformance/cases/exc_*` (19 programs with E3's ten), `TestIRGoldens` (unchanged), the Node stage `scripts/test-wasbas.mjs`

**What the pass does.** It runs only in catchable programs, after every function has been lowered.

- **Which functions it rewrites.** It computes the throw set: every BASIC function, plus every rtlib or generated function that can raise a catchable error itself or that calls a member of the set.
- **How it rewrites them.** Each rtlib or generated member gets an unwind exit, and three kinds of site change:
  - a check op becomes its test op plus a raise block that calls `$wb_rterr`;
  - an `OpRaise` becomes a call of `$wb_rterr`;
  - a call to a member is followed by the `$wb_exc` test.
- **What stays fatal.** Raises of a constant 7 or 28 stay fatal (P4a-12). So `rt_str_concat`, `rt_arr_mul` and the other functions that can only run out of memory stay unchanged.
- **The matching call sites in BASIC code.** The `rt` hook adds the `$wb_exc` test after exactly the rtlib functions the pass rewrites. `rtThrows` answers that question while lowering, using the same `raiseSite` rule.
- **The invariant it enforces.** E3's `mayThrow` skips the test after `$new_…`, `$copy_…`, `$eq_…`, `$isa_…` and `$hash_str`. If one of those functions ever turns out to be in the throw set, the pass stops with WB9001. Without that check, the program would silently go on after an exception.

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/lower/unwind_test.go`
```go
package lower

import (
	"testing"

	"aurago/internal/wasbas/ir"
)

// TestUnwindPass checks the post-pass of Part 0 P4a section 9.1.4 on a
// catchable program. Mid's error 5 becomes a $wb_rterr call that leaves through
// the unwind exit, and $main tests $wb_exc right after calling Mid. A
// concatenation can only raise error 7, which stays fatal (P4a-12), so
// $rt_str_concat keeps its raise and its call gets no test.
func TestUnwindPass(t *testing.T) {
	m := compile(t, lines(
		"Dim s As String = \"abc\"",
		"Dim n As Integer",
		"Try",
		"    s = Mid(s, n) & s",
		"Catch e As RuntimeError",
		"    s = \"caught\"",
		"End Try",
		"Print s",
	))
	mid, concat, mainF := m.FuncByName("$rt_str_mid2"), m.FuncByName("$rt_str_concat"), m.FuncByName("$main")
	if mid == nil || concat == nil || mainF == nil {
		t.Fatal("missing $rt_str_mid2, $rt_str_concat or $main")
	}
	count := func(f *ir.Func, pred func(v *ir.Value) bool) int {
		n := 0
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if pred(v) {
					n++
				}
			}
		}
		return n
	}
	isRaise := func(v *ir.Value) bool { return v.Op == ir.OpRaise }
	isRterr := func(v *ir.Value) bool { return v.Op == ir.OpCall && v.Func.Name == "$wb_rterr" }
	if n := count(mid, isRaise); n != 0 {
		t.Errorf("$rt_str_mid2 keeps %d raise ops, want 0", n)
	}
	if n := count(mid, isRterr); n != 1 {
		t.Errorf("$rt_str_mid2 calls $wb_rterr %d times, want 1", n)
	}
	if n := count(concat, isRaise); n != 1 {
		t.Errorf("$rt_str_concat has %d raise ops, want its fatal error 7", n)
	}
	if n := count(concat, isRterr); n != 0 {
		t.Errorf("$rt_str_concat calls $wb_rterr %d times, want 0", n)
	}
	after := func(name string) *ir.Value {
		for _, b := range mainF.Blocks {
			for i, v := range b.Values {
				if v.Op == ir.OpCall && v.Func.Name == name && i+1 < len(b.Values) {
					return b.Values[i+1]
				}
			}
		}
		return nil
	}
	isExcRead := func(v *ir.Value) bool {
		return v != nil && v.Op == ir.OpGlobalGet && v.Global.Name == "$wb_exc"
	}
	if !isExcRead(after("$rt_str_mid2")) {
		t.Error("$main does not read $wb_exc right after the call to Mid")
	}
	if isExcRead(after("$rt_str_concat")) {
		t.Error("$main reads $wb_exc after the concatenation, which cannot raise a catchable error")
	}
}
```

`compile` and `lines` are the package's test helpers (`lower_test.go`).

File: `internal/wasbas/testdata/conformance/exc_rtlib_strings.bas`
```basic
' exc_rtlib_strings: string builtins raise error 5 inside the runtime library, and Try catches it
Function Attempt(op As Integer, n As Integer) As String
    Dim s As String = "abc"
    Dim r As String
    Try
        Select Case op
            Case 1
                r = Mid(s, n)
            Case 2
                r = Left(s, n)
            Case 3
                r = Right(s, n)
            Case 4
                r = Chr(n * 33)
            Case 5
                r = String(n, "x")
            Case 6
                r = "[" & Space(n) & "]"
            Case 7
                r = "pos " & InStr(n, s, "c")
            Case 8
                r = "code " & Asc(Left(s, n + 1))
        End Select
    Catch e As RuntimeError
        r = "error " & e.Number
    End Try
    Return r
End Function
Dim k As Integer
For k = 1 To 8
    Print k & " good: " & Attempt(k, 2) & " | bad: " & Attempt(k, -1)
Next
Print Err.Number & " " & Err.Description
```

File: `internal/wasbas/testdata/conformance/exc_rtlib_strings.out`
```text
1 good: bc | bad: error 5
2 good: ab | bad: error 5
3 good: bc | bad: error 5
4 good: B | bad: error 5
5 good: xx | bad: error 5
6 good: [  ] | bad: error 5
7 good: pos 3 | bad: error 5
8 good: code 97 | bad: error 5
5 Illegal function call
```

How `n = -1` reaches each error:
- `Mid` gets start < 1, `InStr` gets start < 1.
- `Left`, `Right`, `String` and `Space` get n < 0.
- `Chr(-33)` is above 65535 when read unsigned.
- `Asc(Left(s, 0))` is `Asc("")`.

File: `internal/wasbas/testdata/conformance/exc_rtlib_math.bas`
```basic
' exc_rtlib_math: Sqr and Log raise error 5 in the runtime library, and the error unwinds through Finally
Dim history As String
Function Root(x As Double) As Double
    Try
        history &= "[" & x & "]"
        Return Sqr(x)
    Finally
        history &= "f"
    End Try
End Function
Function LogOk(x As Double) As Boolean
    Dim y As Double = Log(x)
    Return y < 100
End Function
Dim xs(2) As Double
xs(0) = 9
xs(1) = -4
xs(2) = 0
Dim i As Integer
Dim v As Double
Dim ok As Boolean
For i = 0 To 2
    v = -1
    Try
        v = Root(xs(i))
        ok = LogOk(xs(i))
        Print xs(i) & ": root " & v & ", log " & ok
    Catch e As RuntimeError
        Print xs(i) & ": error " & e.Number & " (" & e.Message & "), v " & v
    End Try
Next
Print history
```

File: `internal/wasbas/testdata/conformance/exc_rtlib_math.out`
```text
9: root 3, log True
-4: error 5 (Illegal function call), v -1
0: error 5 (Illegal function call), v 0
[9]f[-4]f[0]f
```

File: `internal/wasbas/testdata/conformance/exc_read_data.bas`
```basic
' exc_read_data: Read raises 13 for a string item and 4 past the end, and both are catchable
Dim n As Integer
Dim s As String
Dim k As Integer
For k = 1 To 4
    Try
        Read n
        Print "number " & n
    Catch e As RuntimeError When e.Number = 13
        Read s
        Print "text " & s & " (error " & e.Number & ")"
    Catch e As RuntimeError
        Print "error " & e.Number & ": " & e.Message
    End Try
Next
Restore
Read n
Print "again " & n
Data 7, "seven", 8
```

File: `internal/wasbas/testdata/conformance/exc_read_data.out`
```text
number 7
text seven (error 13)
number 8
error 4: Out of DATA
again 7
```

A failed numeric `Read` does not advance the DATA position (`rtlib/data.go:34`), so the clause reads the same item as text.

File: `internal/wasbas/testdata/conformance/exc_redim_bounds.bas`
```basic
' exc_redim_bounds: a negative array size raises 9 in ReDim, and a failed ReDim keeps the old array
Sub Make(n As Integer)
    Dim b() As String
    ReDim b(n)
    b(n) = "last"
    Print "made " & UBound(b) & " " & b(n)
End Sub
Dim a() As Integer
Dim want As Integer = -2
Dim m As Integer
ReDim a(3)
a(3) = 33
Try
    ReDim a(want)
    Print "never"
Catch e As RuntimeError
    Print "redim: " & e.Number & " " & e.Message & ", ubound " & UBound(a) & ", a(3) " & a(3)
End Try
ReDim Preserve a(5)
Print "grown: " & UBound(a) & " " & a(3)
For m = 0 To -2 Step -2
    Try
        Make(m)
    Catch e As RuntimeError
        Print "make " & m & ": error " & e.Number
    End Try
Next
```

File: `internal/wasbas/testdata/conformance/exc_redim_bounds.out`
```text
redim: 9 Subscript out of range, ubound 3, a(3) 33
grown: 5 33
made 0 last
make -2: error 9
```

`redim` computes all bounds through `rt_arr_dim` before it touches the array (`lower/arrays.go:140`). A failed `ReDim` therefore leaves the old data and bounds in place.

File: `internal/wasbas/testdata/conformance/exc_rtlib_uncaught.bas`
```basic
' exc_rtlib_uncaught: an uncaught runtime-library error keeps its number and line after Finally ran
' expect-error: 5 @ 8
Sub Show(word As String, start As Integer)
    Try
        Print "show " & start
        Dim part As String
        part = Left(word, 2)
        part = Mid(word, start)
        Print part
    Finally
        Print "tidy " & start
    End Try
End Sub
Show("hello", 2)
Show("hello", 0)
Print "never"
```

File: `internal/wasbas/testdata/conformance/exc_rtlib_uncaught.out`
```text
show 2
ello
tidy 2
show 0
tidy 0
```

File: `internal/wasbas/testdata/conformance/exc_fatal_memory.bas`
```basic
' exc_fatal_memory: out of memory (error 7) stays fatal inside Try and skips Catch and Finally (P4a-12)
' expect-error: 7 @ 7
Dim n As Integer = 16777217
Dim s As String
Try
    Print "building"
    s = String(n, 65)
    Print "never " & Len(s)
Catch e As Exception
    Print "caught " & e.Message
Finally
    Print "finally"
End Try
```

File: `internal/wasbas/testdata/conformance/exc_fatal_memory.out`
```text
building
```

`rt_str_string_n` checks n < 0 and the code first (error 5, catchable). It then raises the constant 7 above `MaxLen` = 16777216 (`rtlib/strings.go:194-196`) before it allocates anything.

File: `internal/wasbas/testdata/conformance/exc_when_throws.bas`
```basic
' exc_when_throws: an error inside a When filter replaces the exception and propagates (P4a-14)
Dim calls As Integer
Function Picky(e As Exception) As Boolean
    Dim zero As Integer
    calls += 1
    Return Len(e.Message) \ zero > 0
End Function
Sub Inner(tag As String)
    Try
        Throw New Exception(tag)
    Catch e As Exception When Picky(e)
        Print "never"
    Finally
        Print "inner finally " & tag
    End Try
End Sub
Try
    Inner("one")
Catch e As RuntimeError
    Print "outer: " & e.Number & " " & e.Message & ", calls " & calls
End Try
Dim d As Integer
Dim a(3) As Integer
Try
    Try
        d = 1 \ d
    Catch e As RuntimeError When a(e.Number) > 0
        Print "never"
    Catch e As RuntimeError
        Print "never either"
    End Try
Catch e As RuntimeError
    Print "filter error " & e.Number & ", err " & Err.Number
End Try
```

File: `internal/wasbas/testdata/conformance/exc_when_throws.out`
```text
inner finally one
outer: 11 Division by zero, calls 1
filter error 9, err 9
```

What happens in the two filters:
- **Inside `Inner`.** The filter's error 11 goes to the Try's rethrow path. The Finally runs, then error 11 leaves `Inner`.
- **In the second block.** The filter's `a(11)` raises 9. The inner Try has no Finally, so the filter's error goes straight to the outer handler. Later clauses of the inner Try are not tried.

File: `internal/wasbas/testdata/conformance/exc_throw_nothing.bas`
```basic
' exc_throw_nothing: Throw of Nothing raises 91, and Err reads 0 and "" before any Catch
Function Maybe(n As Integer) As Exception
    If n > 0 Then Return New Exception("real " & n)
    Return Nothing
End Function
Print "before: " & Err.Number & " [" & Err.Description & "]"
Dim k As Integer
For k = 1 To 0 Step -1
    Try
        Throw Maybe(k)
    Catch e As RuntimeError
        Print k & ": runtime " & e.Number & " " & e.Message
    Catch e As Exception
        Print k & ": " & e.Message
    End Try
Next
Print "after: " & Err.Number & " [" & Err.Description & "]"
```

File: `internal/wasbas/testdata/conformance/exc_throw_nothing.out`
```text
before: 0 []
1: real 1
0: runtime 91 Object variable not set
after: 91 [Object variable not set]
```

File: `internal/wasbas/testdata/conformance/exc_virtual_rtlib.bas`
```basic
' exc_virtual_rtlib: a runtime-library error inside an overriding method unwinds through the dispatcher
Class Shape
    Public Tag As String
    Overridable Function Measure() As Double
        Return 0
    End Function
End Class
Class Plate
    Inherits Shape
    Public Side As Double
    Overrides Function Measure() As Double
        Return Side * Side
    End Function
End Class
Class Disc
    Inherits Shape
    Public Radius As Double
    Overrides Function Measure() As Double
        Return 3 * Sqr(Radius)
    End Function
End Class
Function Describe(s As Shape) As String
    Dim r As String = s.Tag & ": "
    Try
        r &= s.Measure()
    Catch e As RuntimeError
        r &= "error " & e.Number
    Finally
        r &= ";"
    End Try
    Return r
End Function
Dim sq As New Plate
sq.Tag = "plate"
sq.Side = 3
Dim d1 As New Disc
d1.Tag = "disc"
d1.Radius = 4
Dim d2 As New Disc
d2.Tag = "bad disc"
d2.Radius = -1
Dim report As String = Describe(sq) & " " & Describe(d1) & " " & Describe(d2)
Print report
Print "err " & Err.Number
```

File: `internal/wasbas/testdata/conformance/exc_virtual_rtlib.out`
```text
plate: 9; disc: 6; bad disc: error 5;
err 5
```

`Measure` is overridden, so `s.Measure()` goes through a `$virt_` dispatcher (a `FuncGen`). The pass gives the dispatcher a `$wb_exc` test after its call to `Disc.Measure`.

- [ ] **Step 2: Run the new tests and see them fail**

```bash
go test ./internal/wasbas/lower -run 'TestUnwindPass' -count=1
go test ./internal/wasbas/conformance -run 'TestConformance/cases/exc_' -count=1 -v
```
Expected:
- **`TestUnwindPass`** fails with three errors:
  - `$rt_str_mid2 keeps 1 raise ops, want 0`;
  - `$rt_str_mid2 calls $wb_rterr 0 times, want 1`;
  - `$main does not read $wb_exc right after the call to Mid`.

  The two concatenation checks already pass.
- **Conformance:** six cases FAIL: `exc_rtlib_strings`, `exc_rtlib_math`, `exc_read_data`, `exc_redim_bounds`, `exc_rtlib_uncaught` and `exc_virtual_rtlib`.
  - In each, the first failing rtlib call stops the program with its error (5, 13 or 9) instead of reaching the Catch.
  - `exc_rtlib_uncaught` stops with 5 @ 8, but stdout lacks `tidy 0`.
- **Conformance:** 13 cases PASS: E3's ten, plus `exc_fatal_memory`, `exc_when_throws` and `exc_throw_nothing`.
  - These three only check behaviour that E3 already gives. They close gaps that no E3 program covers.
  - `exc_fatal_memory` must keep passing after the pass.

- [ ] **Step 3: Impact analysis of `rt` and `run`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "rt" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "run" --direction upstream --repo .
```
Expected: `risk: UNKNOWN` or an ambiguous match, because both names are generic. On HIGH or CRITICAL, stop and report. Confirm the callers:

```bash
git grep -n -e "fs\.rt(" -e "l\.run(" -- internal/wasbas
```
Expected: every hit is in `internal/wasbas/lower/`, since both are unexported. Continue.

Outside catchable mode, `fs.exc` is nil and `unwindPass` returns at once. Programs without `Try` and `Throw` therefore keep their IR byte for byte.

- [ ] **Step 4: Create `unwind.go`**

File: `internal/wasbas/lower/unwind.go`
```go
package lower

import "aurago/internal/wasbas/ir"

// unwindPass is the post-pass of Part 0 P4a section 9.1.4. In a catchable
// program it rewrites every rtlib and generated function that can raise a
// catchable error, so the error reaches the caller in $wb_exc instead of
// stopping the program. A check op becomes its test op and a branch to a raise
// block, an OpRaise becomes a call of $wb_rterr, and a call to a function that
// may throw is followed by the $wb_exc test. Every raise and every failed test
// leaves through a new unwind exit that returns zero values; the caller tests
// $wb_exc next. A raise of a constant 7 (out of memory) or 28 (stack overflow)
// stays fatal (P4a-12). BASIC code is in catchable mode already (E3), and
// $wb_rterr and $wb_uncaught are left alone.
func (l *lowerer) unwindPass() {
	x := l.exc
	if x == nil || !x.catchable {
		return
	}
	throws := throwSet(l.m)
	for _, f := range append([]*ir.Func(nil), l.m.Funcs...) {
		if (f.Kind != ir.FuncRtlib && f.Kind != ir.FuncGen) || !throws[f] {
			continue
		}
		if !mayThrow(f) {
			panic(internalf("%s can raise, but its callers do not test $wb_exc", f.Name))
		}
		l.unwindFunc(f, throws)
	}
}

// throwSet holds the functions that may return with $wb_exc set once the pass
// has run: every BASIC function, and every rtlib or generated function that
// raises a catchable error itself or calls a member of the set. The fixpoint
// covers call cycles.
func throwSet(m *ir.Module) map[*ir.Func]bool {
	set := map[*ir.Func]bool{}
	for changed := true; changed; {
		changed = false
		for _, f := range m.Funcs {
			if !set[f] && throwsIn(f, set) {
				set[f] = true
				changed = true
			}
		}
	}
	return set
}

// throwsIn reports whether f belongs to the throw set, given the members found
// so far. $wb_rterr does not: its callers jump to a handler right after it.
func throwsIn(f *ir.Func, set map[*ir.Func]bool) bool {
	switch {
	case f.Kind == ir.FuncUser || f.Kind == ir.FuncMain:
		return true
	case excHelper(f):
		return false
	}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if raiseSite(v) || (v.Op == ir.OpCall && set[v.Func]) {
				return true
			}
		}
	}
	return false
}

// rtThrows reports whether the rtlib function f can raise a catchable error,
// itself or in an rtlib function it calls. The rt hook asks while BASIC code
// is lowered. rtlib functions call only rtlib functions, and Require builds
// them completely, so the answer is final and matches throwSet. seen guards
// against call cycles.
func rtThrows(f *ir.Func, seen map[*ir.Func]bool) bool {
	if seen[f] {
		return false
	}
	seen[f] = true
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if raiseSite(v) || (v.Op == ir.OpCall && v.Func.Kind == ir.FuncRtlib && rtThrows(v.Func, seen)) {
				return true
			}
		}
	}
	return false
}

// excHelper reports whether f is $wb_rterr or $wb_uncaught.
func excHelper(f *ir.Func) bool {
	return f.Kind == ir.FuncGen && (f.Name == "$wb_rterr" || f.Name == "$wb_uncaught")
}

// isCheck reports whether op is a check op, one that has a test op.
func isCheck(op ir.Op) bool {
	_, ok := ir.TestOf(op)
	return ok
}

// raiseSite reports whether v raises a catchable error itself: a check op, or
// an OpRaise whose number is not a constant 7 or 28.
func raiseSite(v *ir.Value) bool {
	if v.Op != ir.OpRaise {
		return isCheck(v.Op)
	}
	n := v.Args[0]
	return n.Op != ir.OpConstI32 || (n.AuxInt != 7 && n.AuxInt != 28)
}

// unwindFunc rewrites f. Each rewrite splits a block right after its raise
// point, so the work list holds the blocks that are still to scan.
func (l *lowerer) unwindFunc(f *ir.Func, throws map[*ir.Func]bool) {
	u := f.NewBlock()
	zeros := make([]*ir.Value, len(f.Results))
	for i, t := range f.Results {
		zeros[i] = zeroConst(u, t)
	}
	u.SetReturn(zeros...)
	work := append([]*ir.Block(nil), f.Blocks[:len(f.Blocks)-1]...)
	for len(work) > 0 {
		b := work[len(work)-1]
		work = work[:len(work)-1]
		if tail := l.unwindBlock(b, u, throws); tail != nil {
			work = append(work, tail)
		}
	}
	f.RemoveUnreachable()
}

// unwindBlock rewrites the first raise point of b toward the unwind exit u. It
// returns the new block that holds the rest of b, or nil when b has no raise
// point left.
func (l *lowerer) unwindBlock(b, u *ir.Block, throws map[*ir.Func]bool) *ir.Block {
	for i, v := range b.Values {
		switch {
		case v.Op == ir.OpRaise && raiseSite(v):
			// raise num, stmt; unreachable  =>  call $wb_rterr(num, stmt); jump u
			v.Op = ir.OpCall
			v.Func = l.rterrFunc()
			b.Values = b.Values[:i+1]
			b.Term = ir.Terminator{}
			b.SetJump(u)
			return nil
		case isCheck(v.Op):
			num := int64(checkNumber(v.Op))
			top, _ := ir.TestOf(v.Op)
			st := v.Args[len(v.Args)-1]
			v.Op, v.Type, v.Args = top, ir.I32, v.Args[:len(v.Args)-1]
			tail := splitAfter(b, i)
			bad := b.Func.NewBlock()
			n := bad.NewValue(ir.OpConstI32, ir.I32)
			n.AuxInt = num
			bad.NewValue(ir.OpCall, ir.Void, n, st).Func = l.rterrFunc()
			bad.SetJump(u)
			b.SetIf(v, ir.Edge{To: bad}, ir.Edge{To: tail})
			return tail
		case v.Op == ir.OpCall && throws[v.Func]:
			tail := splitAfter(b, i)
			g := b.NewValue(ir.OpGlobalGet, l.exc.global.Type)
			g.Global = l.exc.global
			none := b.NewValue(ir.OpTestNull, ir.I32, g)
			b.SetIf(none, ir.Edge{To: tail}, ir.Edge{To: u})
			return tail
		}
	}
	return nil
}

// splitAfter moves the values after index i of b, and b's terminator, into a
// new block and returns it. b is left without a terminator for the caller to
// set; unwindFunc recomputes Preds at the end.
func splitAfter(b *ir.Block, i int) *ir.Block {
	tail := b.Func.NewBlock()
	tail.Values = append([]*ir.Value(nil), b.Values[i+1:]...)
	for _, v := range tail.Values {
		v.Block = tail
	}
	b.Values = b.Values[:i+1]
	tail.Term = b.Term
	b.Term = ir.Terminator{}
	return tail
}

// zeroConst appends the zero value of t to b: 0, or a typed null.
func zeroConst(b *ir.Block, t ir.Type) *ir.Value {
	switch t.Kind {
	case ir.KI64:
		return b.NewValue(ir.OpConstI64, ir.I64)
	case ir.KF32:
		return b.NewValue(ir.OpConstF32, ir.F32)
	case ir.KF64:
		return b.NewValue(ir.OpConstF64, ir.F64)
	case ir.KRef:
		z := b.NewValue(ir.OpConstNull, t)
		z.Heap = t.Heap
		return z
	}
	return b.NewValue(ir.OpConstI32, ir.I32)
}
```

**Why the rewrite is valid IR:**
- **Dominance and edges.**
  - The tail has a single predecessor, `b`, so every value defined in `b` still dominates its uses in the tail and beyond.
  - The moved terminator keeps its edge arguments. `RemoveUnreachable` rebuilds every `Preds` list (the same technique as `resume.insertEntryFuel`).
  - `const.null` is legal at every level after D1.
- **Uses of `checkNumber` (E3).**
  - The raise number of a check comes from `checkNumber`, so the codegen and interp numbers are the same (9, 91, 11, 6).
  - The test keeps the check's `AuxInt` (overflow kind, f2i kind).
- **Tuple calls.**
  - Splitting after a call that returns a tuple moves its extracts into the tail.
  - At L2, `resume.normalizeTuples` puts the extracts right after the call again (`resume/rewrite.go:35-61`), the same as for E3's post-call tests in BASIC code.
- **Effect on L0 user code.**
  - `$wb_rterr` is built on first use, so a function created during the pass is not in the snapshot it walks.
  - The rewritten rtlib functions get no fuel (`resume/fuel.go:18`). The pass adds no loops.

- [ ] **Step 5: `ssa.go`: the `$wb_exc` test after an rtlib call that can raise**

Edit: `internal/wasbas/lower/ssa.go`
Old:
```go
// rt calls the rtlib function name.
func (fs *fnState) rt(name string, args ...*ir.Value) *ir.Value {
	f := rtlib.Require(fs.l.m, name)
	t := ir.Void
	if len(f.Results) == 1 {
		t = f.Results[0]
	}
	v := fs.v(ir.OpCall, t, args...)
	v.Func = f
	return v
}
```
New:
```go
// rt calls the rtlib function name. In catchable mode a function that can raise
// a catchable error is followed by the $wb_exc test, because the unwind pass
// makes it return with the error in $wb_exc (Part 0 P4a section 9.1.4).
func (fs *fnState) rt(name string, args ...*ir.Value) *ir.Value {
	f := rtlib.Require(fs.l.m, name)
	t := ir.Void
	if len(f.Results) == 1 {
		t = f.Results[0]
	}
	v := fs.v(ir.OpCall, t, args...)
	v.Func = f
	if fs.exc != nil && rtThrows(f, map[*ir.Func]bool{}) {
		fs.afterCall()
	}
	return v
}
```

**Which call sites change.** Every rtlib call in BASIC code goes through `fs.rt`:
- builtin calls bound to rtlib (`builtinCall`);
- `rt_arr_dim`/`rt_arr_mul` in `bounds`;
- `rt_read_num`/`rt_read_str` in `Read`;
- the string conversions in `toStr`.

Only the functions with a catchable raise get the test:
- 5: `Mid`, `Left`, `Right`, `InStr` with start, `Chr`, `Asc`, `String`, `Space`, `Sqr`, `Log`;
- 4 and 13: `Read`;
- 9: `rt_arr_dim`.

Conversions and concatenation raise only 7, so their call sites stay as they were.

- [ ] **Step 6: `lower.go`: run the pass**

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
		l.lowerProc(p, l.funcs[p])
	}
	l.seedRNG()
}
```
New:
```go
		l.lowerProc(p, l.funcs[p])
	}
	l.unwindPass()
	l.seedRNG()
}
```

The Old text is the end of D5's lambda loop in `run`. The loop over `l.prog.Procs` above it ends in `\t\t}` and does not match.

The pass runs after every function exists and before `seedRNG`. `rt_rnd_seed` raises nothing, so the seed call that `seedRNG` puts in front of `$main` needs no test.

- [ ] **Step 7: Format, vet and run the tests**

```bash
gofmt -l internal/wasbas/lower
go vet ./internal/wasbas/lower
go build ./internal/wasbas/...
go test ./internal/wasbas/lower -run 'TestUnwindPass' -count=1
go test ./internal/wasbas/conformance -run 'TestConformance/cases/exc_' -count=1 -v
```
Expected:
- `gofmt -l` and `go vet` print nothing, and the build succeeds.
- `TestUnwindPass` gives `ok`.
- The conformance run ends with `ok`, after 19 `--- PASS: TestConformance/cases/exc_…` lines: E3's ten plus the nine above. Each case ran at L0, L1, L2-IDE chaos 1–3 and L2-Release, and was built for the three profiles.

If a case fails, check these first:
- **WB9001 `… can raise, but its callers do not test $wb_exc`.** A generated function on E3's never-throws list (`$new_`, `$copy_`, `$eq_`, `$isa_`, `$hash_str`) now reaches a raise site. Report the name; do not drop the check.
- **A verifier error about an undefined operand or dominance.** A value moved by `splitAfter` lost its `Block`, or a `bad` block uses a value that `b` does not dominate.
- **`exc_fatal_memory` catches error 7.** `raiseSite` treats the constant 7 as catchable.

- [ ] **Step 8: Prove that the goldens are unchanged**

```bash
go test ./internal/wasbas/lower -count=1
git status --short internal/wasbas/testdata/ir
```
Expected: `ok`, and `git status` prints nothing.

- **Non-catchable programs:** their goldens cannot change, because the pass and the hook do nothing outside catchable mode.
- **`try`:** stays as E3 wrote it.
  - `try.bas` calls only rtlib functions that raise at most 7 (number formatting, `Str`, concatenation), and no dispatcher. The throw set therefore holds no rtlib or generated function, and the pass changes nothing.
  - If `TestIRGoldens/try` fails, do not run `-update`. A diff means `raiseSite`, `rtThrows` or `throwSet` classify a function wrongly.

- [ ] **Step 9: Run the Node stage**

```bash
node scripts/test-wasbas.mjs
```
Expected: no `FAIL` line, and the output ends with the `values OK` and `demos OK` summary lines.
- The rewritten rtlib functions run in wasm for the 19 `exc_` cases, including chaos seeds for `ide`.
- `exc_rtlib_uncaught` reports `5@8` and `exc_fatal_memory` reports `7@7`.

- [ ] **Step 10: Check file sizes**

```bash
wc -l internal/wasbas/lower/unwind.go internal/wasbas/lower/unwind_test.go internal/wasbas/lower/ssa.go internal/wasbas/lower/lower.go
```
Expected: every file has at most 800 lines. `unwind.go` has about 190.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): unwind pass for runtime library and generated functions" -- internal/wasbas/lower/unwind.go internal/wasbas/lower/unwind_test.go internal/wasbas/lower/ssa.go internal/wasbas/lower/lower.go internal/wasbas/testdata/conformance/exc_rtlib_strings.bas internal/wasbas/testdata/conformance/exc_rtlib_strings.out internal/wasbas/testdata/conformance/exc_rtlib_math.bas internal/wasbas/testdata/conformance/exc_rtlib_math.out internal/wasbas/testdata/conformance/exc_read_data.bas internal/wasbas/testdata/conformance/exc_read_data.out internal/wasbas/testdata/conformance/exc_redim_bounds.bas internal/wasbas/testdata/conformance/exc_redim_bounds.out internal/wasbas/testdata/conformance/exc_rtlib_uncaught.bas internal/wasbas/testdata/conformance/exc_rtlib_uncaught.out internal/wasbas/testdata/conformance/exc_fatal_memory.bas internal/wasbas/testdata/conformance/exc_fatal_memory.out internal/wasbas/testdata/conformance/exc_when_throws.bas internal/wasbas/testdata/conformance/exc_when_throws.out internal/wasbas/testdata/conformance/exc_throw_nothing.bas internal/wasbas/testdata/conformance/exc_throw_nothing.out internal/wasbas/testdata/conformance/exc_virtual_rtlib.bas internal/wasbas/testdata/conformance/exc_virtual_rtlib.out
```
Expected:
- `detect-changes` lists the changed `lower` symbols. If it reports `partial: true` or `truncated: true`, run it again.
- The script makes one commit with the 22 paths.

### Task E5: Runner error 1000 and the chaos test inside Try

**Path correction.** The header's Files list names `internal/wasbas/resume/testdata/l2/chaos_try.bas`. `TestChaosAgainstL0` globs `../testdata/l2/chaos_*.bas` from `internal/wasbas/resume` (`resume/chaos_test.go:51`), and the three existing programs live in `internal/wasbas/testdata/l2/`. This task uses that real path.

**Files:**
- Modify: `ui/js/wasbas/runtime/runner.js` (`runtimeError`: message `Unhandled exception: <msg>` and `error.detail` for error 1000)
- Modify: `scripts/wasbas/test-runner-unit.mjs` (two assertions in the `runnerExitInfo` check)
- Modify: `internal/wasbas/resume/chaos_test.go` (four chaos programs)
- Create: `internal/wasbas/testdata/l2/chaos_try.bas`
- Test: `node scripts/wasbas/test-runner-unit.mjs`, `TestChaosAgainstL0`

- [ ] **Step 1: Write the failing runner assertion**

Edit: `scripts/wasbas/test-runner-unit.mjs`
Old:
```js
  assert.deepEqual(X(new R.WasBasRuntimeError(11, 99), TEST_MAP).error, { number: 11, message: 'Division by zero', line: 0, col: 0, file: '' });
```
New:
```js
  assert.deepEqual(X(new R.WasBasRuntimeError(11, 99), TEST_MAP).error, { number: 11, message: 'Division by zero', line: 0, col: 0, file: '' });
  assert.deepEqual(X(new R.WasBasRuntimeError(1000, 3, 'boom'), TEST_MAP).error, { number: 1000, message: 'Unhandled exception: boom', line: 4, col: 1, file: 't.bas', detail: 'boom' });
  assert.equal(X(new R.WasBasRuntimeError(1000, 3, 'x'.repeat(2500)), TEST_MAP).error.detail.length, 2000);
```

The `WasBasRuntimeError(number, stmt, detail)` constructor and `runtimeMessage(1000)` come from E2 (`core.js`). The deep-equal assertion just above, for error 11, stays: an error without detail keeps its old shape, without a `detail` key.

- [ ] **Step 2: Run it and see it fail**

```bash
node scripts/wasbas/test-runner-unit.mjs
```
Expected: exit code 1.
- The output contains `FAIL runnerExitInfo maps exceptions like node-host and positions errors through the debug map`. The assertion diff shows `message: 'Unhandled exception'` without `: boom` and no `detail` key.
- The last line is `wasbas runner unit: 1 of N checks failed`.

- [ ] **Step 3: Impact analysis of the runner functions**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "runtimeError" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "runnerExitInfo" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestChaosAgainstL0" --direction upstream --repo .
```
Expected: `risk: UNKNOWN` or LOW. On HIGH or CRITICAL, stop and report. Confirm the callers:

```bash
git grep -n -e "runtimeError(" -e "runnerExitInfo" -- ui/js scripts/wasbas
```
Expected:
- `runtimeError(` is called only inside `ui/js/wasbas/runtime/runner.js`: twice in `runnerExitInfo`, plus its definition.
- `runnerExitInfo` appears in `runner.js` (two `finish` calls and the export) and in `scripts/wasbas/test-runner-unit.mjs`.

Continue.

- [ ] **Step 4: `runner.js`: the message and detail of error 1000**

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
  function runtimeError(number, stmt, debugMap) {
    const pos = errorPosition(debugMap, stmt);
    return { number: number, message: R.runtimeMessage(number), line: pos.line, col: pos.col, file: pos.file };
  }
```
New:
```js
  // runtimeError positions error number at stmt. An uncaught exception (error 1000) carries its message as
  // detail: error.message becomes "Unhandled exception: <detail>" and error.detail holds it, clipped to
  // DETAIL_MAX (P4a Part 0 section 9.2, Part E change request 8). Other errors keep their shape.
  function runtimeError(number, stmt, debugMap, detail) {
    const pos = errorPosition(debugMap, stmt);
    const error = { number: number, message: R.runtimeMessage(number), line: pos.line, col: pos.col, file: pos.file };
    if (typeof detail === 'string' && detail) {
      error.detail = detail.slice(0, DETAIL_MAX);
      error.message += ': ' + error.detail;
    }
    return error;
  }
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    if (err instanceof R.WasBasRuntimeError) return { status: 'error', exitCode: 0, error: runtimeError(err.number, err.stmt, debugMap), detail: '' };
```
New:
```js
    if (err instanceof R.WasBasRuntimeError) return { status: 'error', exitCode: 0, error: runtimeError(err.number, err.stmt, debugMap, err.detail), detail: '' };
```

`runner.js` grows from 709 to about 717 lines (budget < 1100). The `wb:exit` message carries the whole `error` object, so `error.detail` reaches the IDE as it is. What the IDE keeps of it is Part F's concern (see the notes below).

- [ ] **Step 5: Run the runner unit test**

```bash
node scripts/wasbas/test-runner-unit.mjs
```
Expected: `wasbas runner unit: N checks OK`, with the same N as before. The two new assertions are inside an existing check.

- [ ] **Step 6: Add the chaos program**

File: `internal/wasbas/testdata/l2/chaos_try.bas`
```basic
' chaos_try: suspensions inside Try, Catch and Finally keep the exception, Err and the pending action
Dim trail As String
Function Risky(n As Integer) As Integer
    Dim d As Integer
    Sleep 1
    If n = 2 Then Throw New Exception("bad " & n)
    Return 100 \ (d + n - 3)
End Function
Function Guarded(n As Integer) As String
    Dim r As String
    Try
        r = "ok " & Risky(n)
    Catch e As RuntimeError
        Sleep 0
        r = "rt " & e.Number & " " & Err.Description
    Catch e As Exception
        Sleep 1
        r = "ex " & e.Message
    Finally
        Sleep 0
        trail &= "f" & n
    End Try
    Return r
End Function
Dim i As Integer
Dim got As Integer
Dim saved As Exception
For i = 1 To 4
    Print Guarded(i)
Next
Try
    Try
        got = Risky(2)
    Catch e As Exception
        saved = e
        Sleep 1
        Throw
    End Try
Catch again As Exception
    Sleep 0
    Print "same " & (again Is saved) & " " & again.Message & " " & Err.Number
End Try
For i = 1 To 5
    Try
        If i = 3 Then Exit For
        trail &= "<" & i & ">"
    Finally
        Sleep 0
        trail &= "."
    End Try
Next
Print trail & " i=" & i
Dim s As Long
Try
    For i = 1 To 2000
        s = s + i
    Next
    Sleep 1
    Print Mid("abc", i - 2001)
Catch e As RuntimeError
    Print "sum " & s & ", error " & e.Number
End Try
```

The program's output is whatever L0 prints; the test needs no `.out` file. It is:
- `ok -50`, `ex bad 2`, `rt 11 Division by zero`, `ok 100`;
- `same True bad 2 1000`;
- `f1f2f3f4<1>.<2>.. i=3`;
- `sum 2001000, error 5`.

What it covers in the chaos runs:
- **Inside Try, Catch and Finally:** a suspension (`Sleep`) inside each part.
- **Across a suspension:** a caught exception held in `saved` and in the bare `Throw`'s handler value; a pending `Exit For` action across the Finally's `Sleep`.
- **Fuel:** a loop inside a Try sliced by fuel 100.
- **After a suspension:** an rtlib error 5 (E4).

Edit: `internal/wasbas/resume/chaos_test.go`
Old:
```go
	if err != nil || len(files) != 3 {
```
New:
```go
	if err != nil || len(files) != 4 {
```

- [ ] **Step 7: Run the chaos test**

```bash
go test ./internal/wasbas/resume -run 'TestChaosAgainstL0' -count=1 -v
```
Expected: `--- PASS: TestChaosAgainstL0` and `ok`. The four programs match L0 in IDE chaos seeds 1–3, Debug and Release, and every program suspends at least once.

This test pins the behaviour of E3 and E4 under resume (Part 0 §9.1.8), so it passes on its first run. If a label fails (for example `chaos_try ide chaos seed 2`), the bug is in how resume and exception edges interact. Report the label and the stdout diff instead of changing the program.

- [ ] **Step 8: Format and vet the Go test**

```bash
gofmt -l internal/wasbas/resume
go vet ./internal/wasbas/resume
```
Expected: no output from either command.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): runner shows the message of an uncaught exception, chaos test inside Try" -- ui/js/wasbas/runtime/runner.js scripts/wasbas/test-runner-unit.mjs internal/wasbas/resume/chaos_test.go internal/wasbas/testdata/l2/chaos_try.bas
```
Expected:
- `detect-changes` lists `runtimeError`, `runnerExitInfo` and `TestChaosAgainstL0`, or reports UNKNOWN. If it reports `partial: true` or `truncated: true`, run it again.
- The script makes one commit with the 4 paths.

## Notes for Part F (update 2)

- **E4's `exc_` programs (9):**
  - `exc_rtlib_strings`, `exc_rtlib_math`, `exc_read_data`, `exc_redim_bounds`, `exc_rtlib_uncaught`;
  - `exc_fatal_memory`, `exc_when_throws`, `exc_throw_nothing`, `exc_virtual_rtlib`.

  With E3's ten, `exc` has **19** programs before F1. No name collides with F1's four.
- **Gaps now covered.** All four gaps from the first notes are closed:
  - a `When` filter that throws (`exc_when_throws`);
  - `Throw Nothing` → 91 and `Err` before any Catch (`exc_throw_nothing`);
  - `Finally` with `Continue` (E3's `exc_finally_paths`).

  F1's own four programs are not affected.
- **rtlib errors are catchable after E4** (batch 5, before F1 in batch 6). That covers 5 from string and math builtins, 4 and 13 from `Read`, and 9 from `Dim`/`ReDim` sizes.
- **Error 7 stays fatal.** An rtlib error 7 (a string or array above 16777216 units) is never caught, and its `Finally` does not run (`exc_fatal_memory`). No F program may expect to catch it.
- **IDE console:**
  - For error 1000, the runner's `wb:exit` `error` now carries `message` = `"Unhandled exception: <msg>"` and `detail` = `<msg>` (at most 2000 characters).
  - `ui/js/desktop/apps/wasbas/wasbas-run.js` `cleanError` (lines 59–68) keeps only `number`, `message`, `line`, `col` and `file`. F3 must also keep `detail` (for example `detail: clip(raw.detail, 400)` when it is a string). Otherwise the console never sees the detail it should show after `t('wasbas.rt.1000')`.
- **Chaos programs.** `TestChaosAgainstL0` now expects 4 programs in `internal/wasbas/testdata/l2/`. A Part F chaos program must raise that count.

## Self-review

**Spec coverage (Part 0 for Part E):**

| Part 0 item | Where it is implemented |
|---|---|
| §4.11 language | E1 sema, with change requests 1–3 |
| §7.2 `Exception`/`RuntimeError` | E1 `exceptions.bas` |
| §10 WB2401–WB2404 | E1 `p4a_try.bas` |
| §9.2 host rows 77–78 | E2: Go registry, interp recording, `core.js` `stmtGuard`/`err_take`/`rt_exc`, Node `error.message` |
| `RuntimeMessage(1000)` | E1 (change request 5) |
| §9.1.1 globals | E3 `declareExc` |
| §9.1.2 unwind exit | E3 `excEnd` (BASIC code); E4 `unwindFunc` (rtlib and generated code) |
| §9.1.3 BASIC code | E3 hooks: checks, raises, `callFunc`, Stmt hosts, `Throw`; E4 `rt` |
| §9.1.3 every procedure of a catchable program | change request 12 |
| §9.1.4 post-pass | E4 |
| §9.1.5–6 handler and Finally | E3 (with change request 13) |
| §9.1.7 `$wb_uncaught` | E3 |
| §9.1.8 resume | E5 `chaos_try` |
| P4a-12 error 7 stays fatal | `exc_fatal_memory` |
| P4a-13 `Err` | `exc_catch_runtime`, `exc_throw_nothing` |
| P4a-14 `When` and `Finally` | `exc_when_filter`, `exc_when_throws`, `exc_finally_paths` |
| §12 E3/E4 corpus | 19 `exc_` programs, including `LoadImage` 53 caught (`exc_loadimage_53`) and uncaught 1000 (`exc_uncaught_custom`), plus IR golden `try` |
| §12 E5 | runner unit (error 1000 message) and `chaos_try` in `TestChaosAgainstL0` |
| Exit 5 (byte-identical IR) | the `git status` checks in E3 Step 12 and E4 Step 8 |

**Placeholder scan.** Every created file is given in full. There is no "…" in code, and every Edit has an exact Old text.
- The Old texts of `lower.go`, `ssa.go`, `members.go` and `control.go` are based on the files as Parts A–D leave them. The anchors are `declareShared`/`NewFunc("$main")` (D2), the end of D5's lambda loop, `callFunc` and `checkNull` (D2), and `rt`, which no other part touches.

**Type and name consistency:**
- `Program.Catchable` and `Info.ErrUses` (E1) are used by E3.
- `excProg`/`excFn`/`finCtx`, `checkOp`, `checkNumber`, `raiseTo`, `afterCall`, `takeErr`, `mayThrow`, `rterrFunc` (`$wb_rterr`) and `uncaughtFunc` (`$wb_uncaught`) are defined in E3. E4 reuses `checkNumber`, `mayThrow`, `afterCall`, `rterrFunc` and `l.exc.global`.
- The IR globals are `$wb_exc`, `$wb_errnum` and `$wb_errdesc`. The host indexes are `IdxErrTake` and `IdxRtExc`.
- JS: `WasBasRuntimeError(number, stmt, detail)` and `error.detail` (E2 → E5).
- E4's new names (`unwindPass`, `throwSet`, `throwsIn`, `rtThrows`, `excHelper`, `isCheck`, `raiseSite`, `unwindFunc`, `unwindBlock`, `splitAfter`, `zeroConst`) clash with nothing in `lower` or in the Part C/D plans. `resume` has its own `splitAfter` in another package.

**Corrections to chunk 1:**
- E3 does not edit `casts.go`.
- E4 adds `lower/unwind_test.go`.
- `chaos_try.bas` lives in `internal/wasbas/testdata/l2/`, not under `resume/`.

**Known limit.** Suppose an uncaught exception's own `Message` override throws while `$wb_uncaught` reports it. `__ErrText` then returns a null String to `wb.rt_exc`, and the run ends as a trap rather than error 1000. No program or demo does this.
