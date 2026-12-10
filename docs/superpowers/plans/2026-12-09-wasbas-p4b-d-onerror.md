# WasBas P4b — Part D: On Error and RuntimeError

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** QB `ON ERROR` / `RESUME` / `ERL` in procedures that use them, the new runtime error numbers of §10.2, and `RuntimeError.Line` / `.File` backed by statement tables.
**Architecture:** D1 adds two prelude getters on top of two prelude intrinsics. Lowering turns them into calls of two generated table functions, which are filled at the end of `lower.run`, plus one sema flag. D2 gives every statement of a procedure with ON ERROR a site: a start block, an after block and a lazy raise block. `raiseTarget()` sends raises to the site's raise block, which feeds one dispatcher per procedure. RESUME uses switches over the sites. All new logic is in `lower/onerror.go`, `lower/stmtlines.go` and `sema/qb_flags.go`; existing files get one-line hooks.
**Tech Stack:** Go (stdlib, module `aurago`), WasBas IR/SSA lowering, BASIC prelude, JS runtime table, JSON i18n.
**Files:**
- `internal/wasbas/lower/onerror.go` (new): On Error sites, dispatcher, RESUME, ON ERROR, ERL (D2)
- `internal/wasbas/lower/stmtlines.go` (new): `__ErrLine`/`__ErrFile` lowering, `$rt_stmt_line`/`$rt_stmt_file` (D1)
- `internal/wasbas/sema/qb_flags.go` (new): `Program.StmtLines` (D1)
- `internal/wasbas/lower/stmt.go`: `statement()` hook + two cases (D2)
- `internal/wasbas/lower/exceptions.go`: `excProg.erl`, `excFn.on`, `$wb_erl`, `raiseTarget`/`errExpr` hooks (D2)
- `internal/wasbas/lower/control.go`: `finishLabels` hook and the FOR loop values as SSA variables in `forStmt` (D2, CR-D3)
- `internal/wasbas/lower/intrinsics.go`: two intrinsic cases (D1, CR-D4)
- `internal/wasbas/lower/lower.go`: `fillStmtTables` call in `run` (D1, CR-D4)
- `internal/wasbas/sema/prelude.go`: intrinsics table and argument check (D1)
- `internal/wasbas/sema/sema.go`: one hook at the end of `check` (D1)
- `internal/wasbas/prelude/exceptions.bas`: `Line`, `File`, new message cases (D1)
- `internal/wasbas/diag/runtime.go`, `internal/wasbas/interp/interp.go`, `ui/js/wasbas/runtime/core.js`, `internal/wasbas/manual/manualdata/manualdata.go`: new numbers; interp `File` (D1)
- `ui/lang/wasbas/*.json` (16 files): `wasbas.rt.<n>` keys (D1)
- `internal/wasbas/testdata/conformance/exc_line_{entry,prelude}.{bas,out}` (D1); `qb_onerror_*.{bas,out}`, 9 programs (D2)
- `internal/wasbas/testdata/ir/try.l0.ir`, `try.l1.ir` (regenerated, D1); `qb_onerror.bas` + `.l0.ir`/`.l1.ir` (D2)
- `internal/wasbas/testdata/l2/chaos_onerror.bas`, `internal/wasbas/resume/onerror_test.go` (new), `internal/wasbas/resume/chaos_test.go` (count) (D2)
- `ui/wasbas-manual/` (`--html-only`, D1)

Both tasks are in batch 5 ★ (one combined review).

---

## Contract for later parts

### D.1 RuntimeError members (D1)
- `prelude/exceptions.bas`: `RuntimeError` gains:
  - `ReadOnly Property Line As Integer` (`Return __ErrLine(Me)`);
  - `ReadOnly Property File As String` (`Return __ErrFile(Me)`).
- **Line** is the 1-based source line of the statement whose id is in `Exception.__stmt`.
- **File** is that statement's entry in `ir.Module.Files`:
  - the project-relative path for user files (`"main.bas"`, `"util.bas"`, `"<case>.bas"` in conformance);
  - `"@prelude/<name>.bas"` for prelude code.
- An id outside the table (for example -1 from generated code) gives 0 and "".
- **Who sets `__stmt`:**
  - `$wb_rterr`, which covers every runtime error, `ERROR n` and RESUME's error 20;
  - `Throw`.
- **Known gap:** a `New RuntimeError(n)` that is never thrown keeps `__stmt = 0`, which is the first statement of the entry file. Docs must not describe Line/File of unthrown objects.
- After `ON ERROR GOTO 0` passes an error on, Line and File still name the original failing statement.

### D.2 Statement tables (D1)
- **Sema intrinsics** (prelude files only):
  - `__ErrLine(e As Exception) As Integer` and `__ErrFile(e As Exception) As String`;
  - the table keys are `"__errline"` and `"__errfile"`;
  - the argument is coerced to the prelude class `Exception`.
- **Flag.** `(c *checker) stmtLineFlags()` in `sema/qb_flags.go` is called once, at the end of `check`, after `checkModules`. It sets `Program.StmtLines` when `Info.Props` or `Info.Members` reference a member named Line or File whose `Owner` has IR name `@exceptions.RuntimeError`.
- **Lowering:**
  - `(fs) errLineFile(arg ast.Expr, line bool) (*ir.Value, types.Type)`. With the flag off it returns `i32 0` / `""` and does not evaluate `arg`, so no table exists.
  - `(l) stmtTable(line bool) *ir.Func` returns `$rt_stmt_line (id i32) i32` or `$rt_stmt_file (id i32) str`. Both are `ir.FuncGen`, created without a body on first use. They never raise; call them with `genCall`.
  - `(l) fillStmtTables()` builds the bodies in `run()`, right before `unwindPass()`.
- **Encoding.** Each table is one string constant: two units per statement for the line (low half first), or one unit for the file index. File names come from a `switch` over `m.Files`. The id is range-checked unsigned against `len(m.Stmts)`.

### D.3 Runtime error numbers (D1)
- 20 `Resume without error`, 54 `Bad file mode`, 55 `File already open`, 61 `Disk full`, 64 `Bad file name` and 67 `Too many files` are in every table:
  - `diag.RuntimeMessage`;
  - `interp.runtimeMessages`;
  - `__RuntimeText`;
  - `core.js` `RUNTIME_MESSAGES`;
  - `manualdata.RuntimeErrors`;
  - en/de `wasbas.rt.<n>` plus the 14 byte copies.
- P4c raises 54–67 through its own paths and edits none of these tables. The handbook entries `rt20` … `rt67` belong to E3/L3.
- `interp.RuntimeError` gains `File string` (`m.Files[m.Stmts[stmt].File]`).

### D.4 On Error runtime shape (D2)
- **Scope.** A procedure with `Proc.OnError` in a catchable program. `(fs) onState() *onFn` creates `fs.exc.on` lazily. Generated functions, lambdas and prelude procedures never have it.
- **Sites:**
  - Every statement that has an id in `l.stmtIDs` gets an `onSite{start, after, raise}`. The hook `if fs.onStmt(s) { return }` at the top of `statement()` (before `fs.mark`) does this: it jumps to `start`, re-enters `statement(s)` once, and then continues in `after`.
  - When `statement(s)` returns, `fs.b` is the site's `after` block.
  - Labels, declarations, DATA and CONST have no id, so they get no site.
- **Raise routing:**
  - `raiseTarget()` returns the innermost Try target first.
  - Otherwise, with `fs.exc.on` set, it calls `fs.onRaise()`: the raise block of the innermost statement being lowered, or the unwind exit outside every statement.
  - The raise block writes the site's raise index and its static ERL, then jumps to the one dispatcher.
  - Everything that raises reaches `raiseTarget()`: `fs.raise`, `raiseTo`, `checkOp`, `afterCall`, `takeErr`.
- **SSA state.** The keys are C3's `*irVar`:
  - `h`: 0 none, -1 resume next, j = position in `Proc.ErrLabels` + 1;
  - `in`: 1 while a handler runs;
  - `loc`: the raise index of the failing site;
  - `at`, `atErl`;
  - `exc`: Ref Exception.
- **Globals:**
  - `$wb_erl` (`excProg.erl`) is declared whenever `Program.Erl` is set, even outside catchable mode (ERL then reads 0);
  - plus the P4a `$wb_exc`, `$wb_errnum` and `$wb_errdesc`.
- **Dispatcher:**
  1. `in ≠ 0` or `h = 0`: go to the unwind exit with `$wb_exc` still set.
  2. Otherwise: `exc = $wb_exc`, then clear `$wb_exc`; `setErr`; `$wb_erl = atErl`; `loc = at`.
  3. `h = -1`: switch on `loc` to the `after` blocks. Err is kept (CR-D6).
  4. Otherwise: `in = 1`, then switch on `h` to the handler label blocks.
- **RESUME:**
  - `in = 0` raises 20 at the RESUME statement. An armed handler traps it.
  - Otherwise: `in = 0` and clear Err. Then RESUME switches on `loc` to `start`, RESUME NEXT to `after`, and `RESUME label` jumps to the label.
- **ON ERROR:**
  - `GOTO label`: `h = j` and clear Err.
  - `RESUME NEXT`: `h = -1`.
  - `GOTO 0` with `in ≠ 0`: `$wb_exc = exc`, then the unwind exit. Otherwise `h = 0`.
- **ERL** reads `$wb_erl` through `(fs) erlExpr`, called from `errExpr`. It is the last line-number label at or before the failing statement, in the same procedure body and file, or 0.
- **Finish.** `fs.onFinish()` is the first line of `finishLabels`. It builds the dispatcher and the RESUME switches, then seals the site blocks before the label blocks are sealed.
- **Rules for later parts (E1, F2, J2 …):**
  - A new statement kind needs no On Error code if (a) it raises only through the paths above and (b) it leaves `fs.b` at the continuation, or nil after an unconditional transfer.
  - Nested statements must be lowered through `fs.statement` / `fs.stmts`, so they get their own sites.
  - Never cache a `raiseTarget()` result across statements.
- **Behaviour to document** (E3 topic `on-error`):
  - Handlers are per procedure. An error in a SUB or FUNCTION without a handler becomes an error of the calling statement in the caller: RESUME retries the call, RESUME NEXT continues after it, and ERL is the caller's.
  - An error while a handler runs goes on to the caller; in the main program, the program stops.
  - RESUME outside a handler is error 20.
  - An error in the header of IF, SELECT CASE, FOR, DO or WHILE (condition, bounds, step, loop test) belongs to the whole block: RESUME restarts it, and RESUME NEXT continues after `END IF`, `NEXT`, `LOOP` or `WEND`.
  - ByRef arguments are not copied back when a call ends in an error.

## Part 0 change requests

**CR-D1 — No per-statement onCur store or loop hooks** (§7.3 "Statement indexes", "Loops").
- **Change:**
  - Each site gets one raise block, created when the first raise of that statement is lowered. It writes the site's dense raise index and ERL, then jumps to the dispatcher.
  - The innermost statement being lowered owns each raise site. `onStmt` restores the outer site after a nested statement, so loop tests and increments (lowered after the body) belong to the loop statement. That is the effect §7.3's loop hooks were meant to have.
  - `onLoc` holds the raise index instead of k, so the RESUME tables list only statements that can raise.
- **Reason:** the same semantics with no stores on the normal path. D does not edit `forStmt`, `doStmt` or `whileStmt`.
- **Evidence:** `lower/control.go` `forStmt`/`doStmt` already reset `fs.sid` this way (control.go:133, 203).

**CR-D2 — Hook placement** (C.3 "between `fs.mark(id)` and the switch").
- **Change:** `if fs.onStmt(s) { return }` goes after the BaseStmt skip and before the `fs.mark` block.
- **Reason:** the mark then lands inside `stmt_k`, so RESUME re-marks the statement. `onStmt` re-enters `statement(s)` exactly once through `on.inner`.

**CR-D3 — Where Part D edits `control.go`.**
- **Change:** D edits `control.go` in two places:
  - `fs.onFinish()` becomes the first line of `finishLabels`.
  - `forStmt` keeps the limit, the step and the direction in SSA variables (`tempVar`), not as raw values of the preheader.
- **Reason:**
  - Handler label blocks get dispatcher edges, and they must have them before `finishLabels` seals them (control.go:271–275).
  - A RESUME NEXT edge into a statement of a FOR body enters the loop from the dispatcher. The loop head and the `next` block are then no longer dominated by the preheader, so a raw `end`, `step` or `down` fails the IR verifier (dry run, F-D2-1).
  - Through `readVar` they become block parameters where needed. Programs without On Error get trivial phis, which are removed, so no golden changes.

**CR-D4 — Extra files.** Part D also modifies:
- `lower/intrinsics.go`: one case in `preludeIntrinsic`;
- `lower/lower.go`: `l.fillStmtTables()` before `l.unwindPass()` in `run`;
- `resume/chaos_test.go`: the program count goes from 4 to 5, because `TestChaosAgainstL0` pins it (chaos_test.go:52).

**CR-D5 — Table functions** (§7.4 "rtlib-style functions `rt_stmt_line`/`rt_stmt_file`").
- **Change:** they are generated functions `$rt_stmt_line` / `$rt_stmt_file` (`FuncGen` in `l.gen`), not rtlib registry functions.
- **Reason:** rtlib bodies cannot see `m.Stmts`.

**CR-D6 — ON ERROR RESUME NEXT keeps Err** (§7.3 dispatcher step 3, "clear Err").
- **Change:** the `h = -1` path does not clear Err. ERR keeps the skipped error until RESUME, `ON ERROR GOTO label` or the next error.
- **Reason:**
  - `ON ERROR RESUME NEXT` is the VB-family form, and its whole use is `stmt` followed by `IF ERR THEN …`;
  - with clearing, the `setErr` of step 2 would be dead.
- **Test:** `qb_onerror_skip` pins it.

**CR-D7 — "Imported file" in §12 D1.**
- **Problem:** conformance cases are single-file (`run_test.go:85` uses `project.Single`).
- **Change:**
  - `exc_line_prelude` uses the prelude collections module as the imported file. It pins `e.File` and checks that the two prelude lines are positive and different, but does not pin prelude line numbers, which every edit of collections.bas would break.
  - A real user module (`util.bas`, exact line) is pinned by `TestOnErrorUnderTry` in D2.

---

### Task D1: Runtime messages, RuntimeError.Line/.File, statement tables, interp File

**Files:**
- Create:
  - `internal/wasbas/sema/qb_flags.go`
  - `internal/wasbas/lower/stmtlines.go`
  - `internal/wasbas/testdata/conformance/exc_line_entry.bas`, `.out`
  - `internal/wasbas/testdata/conformance/exc_line_prelude.bas`, `.out`
- Modify:
  - `internal/wasbas/diag/runtime.go` (full rewrite)
  - `internal/wasbas/interp/interp.go`
  - `internal/wasbas/prelude/exceptions.bas`
  - `ui/js/wasbas/runtime/core.js`
  - `internal/wasbas/manual/manualdata/manualdata.go`
  - `ui/lang/wasbas/en.json`, `de.json` and the 14 copies
  - `internal/wasbas/sema/prelude.go`
  - `internal/wasbas/sema/sema.go`
  - `internal/wasbas/lower/intrinsics.go`
  - `internal/wasbas/lower/lower.go`
  - `internal/wasbas/testdata/ir/try.l0.ir`, `try.l1.ir` (regenerated)
  - `ui/wasbas-manual/` (`--html-only`)
- Test:
  - `TestRuntimeMessages`;
  - the i18n guard;
  - conformance `exc_`;
  - `TestIRGoldens/try`;
  - the manual `TestFresh`/`TestCoverage`;
  - `test-runtime-unit.mjs`.

**Minimal tests (P4b-1, §12 D1):** the 2 `exc_line_*` programs, `TestRuntimeMessages`, the i18n test and the `try` goldens. Nothing else is added.

**Tests this task breaks and fixes:**
- `TestRuntimeMessages` and `TestWasBasTranslations`: the new diag numbers need their Case lines and keys.
- `TestIRGoldens/try`: the exceptions prelude gains two getters and six Case branches. The goldens are regenerated.
- `TestFresh`: `DiagnosticsJSON` is a hashed input (P4b-23), so the task runs `--html-only`.
- `TestCoverage` only logs the new expected names (`rt20` …, `runtimeerror.line`/`.file`). E3 writes those entries.

- [ ] **Step 1: Impact checks for every edited function**

```bash
for s in RuntimeMessage RuntimeError rtErr runtimeMessage intrinsic check preludeIntrinsic run; do
  echo "== $s"
  node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .
done
```
Expected:
- **Which symbol to take.** Use the WasBas ones:
  - `diag.RuntimeMessage`;
  - `interp.RuntimeError` and `(*interp).rtErr`;
  - JS `runtimeMessage` in `ui/js/wasbas/runtime/core.js`;
  - `(*checker).intrinsic` in `sema/prelude.go`;
  - `check` in `sema/sema.go`;
  - `(*fnState).preludeIntrinsic`;
  - `(*lowerer).run`.
- **Risk.** The edits only add cases, one field and lines that run only for new inputs.
- **On HIGH or CRITICAL:** stop and report.
- **On UNKNOWN:** confirm the callers with a scoped search, for example `git grep -n "RuntimeMessage(" -- internal/wasbas` or `git grep -n "runtimeMessage" -- ui/js/wasbas scripts/wasbas`, and continue.

- [ ] **Step 2: Write the two failing conformance programs**

File: `internal/wasbas/testdata/conformance/exc_line_entry.bas`
```basic
' exc_line_entry: RuntimeError.Line and .File give the entry file and line of the statement that raised the caught error
Dim a(2) As Integer
Dim i As Integer
Sub Poke(k As Integer)
    a(k) = k
End Sub
Try
    i = 5
    a(i) = 1
Catch e As RuntimeError
    Print e.Number & " at " & e.File & ":" & e.Line
End Try
Try
    Poke(7)
Catch e As RuntimeError
    Print e.Number & " in Poke at " & e.File & ":" & e.Line
End Try
Try
    Throw New RuntimeError(5)
Catch e As RuntimeError
    Print e.Number & " thrown at " & e.File & ":" & e.Line
End Try
Print "done"
```

File: `internal/wasbas/testdata/conformance/exc_line_entry.out`
```text
9 at exc_line_entry.bas:9
9 in Poke at exc_line_entry.bas:5
5 thrown at exc_line_entry.bas:19
done
```

File: `internal/wasbas/testdata/conformance/exc_line_prelude.bas`
```basic
' exc_line_prelude: errors raised inside the prelude collections file report that file and its lines in RuntimeError
Dim piles As New Stack(Of Integer)
Dim xs As New List(Of Integer)
Dim n As Integer
Dim popLine As Integer
Try
    n = piles.Pop()
Catch e As RuntimeError
    popLine = e.Line
    Print e.Number & " from " & e.File
End Try
Try
    n = xs(3)
Catch e As RuntimeError
    Print e.Number & " from " & e.File
    If popLine > 0 And e.Line > 0 And e.Line <> popLine Then Print "two prelude lines"
End Try
Print "done " & n
```

File: `internal/wasbas/testdata/conformance/exc_line_prelude.out`
```text
5 from @prelude/collections.bas
9 from @prelude/collections.bas
two prelude lines
done 0
```

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/exc_line_' -count=1
```
Expected: FAIL. Both cases report a sema error at `e.Line` / `e.File`, because RuntimeError has no such member yet.

- [ ] **Step 3: Add the new numbers to `diag.RuntimeMessage` and watch the table tests fail**

File: `internal/wasbas/diag/runtime.go`
```go
package diag

import "strconv"

// RuntimeMessage returns the English text of a runtime error number; an unknown
// number gives "Runtime error <n>". core.js carries the identical table.
func RuntimeMessage(number int) string {
	switch number {
	case 3:
		return "Return without GoSub"
	case 4:
		return "Out of DATA"
	case 5:
		return "Illegal function call"
	case 6:
		return "Overflow"
	case 7:
		return "Out of memory"
	case 9:
		return "Subscript out of range"
	case 11:
		return "Division by zero"
	case 13:
		return "Type mismatch"
	case 20:
		return "Resume without error"
	case 28:
		return "Out of stack space"
	case 52:
		return "Bad file name or number"
	case 53:
		return "File not found"
	case 54:
		return "Bad file mode"
	case 55:
		return "File already open"
	case 61:
		return "Disk full"
	case 62:
		return "Input past end of file"
	case 64:
		return "Bad file name"
	case 67:
		return "Too many files"
	case 91:
		return "Object variable not set"
	case 1000:
		return "Unhandled exception"
	}
	return "Runtime error " + strconv.Itoa(number)
}
```

```bash
go test ./internal/wasbas/prelude -run '(?i)TestRuntimeMessages' -count=1
go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1
```
Expected:
- both FAIL;
- the prelude test reports `exceptions.bas has no Case 20` and the same for 54, 55, 61, 64 and 67;
- the ui test reports that `en.json wasbas.rt.20` … is missing.

- [ ] **Step 4: Fill the other message tables, the getters and the translations**

Edit: `internal/wasbas/prelude/exceptions.bas`
Old:
```basic
    ReadOnly Property Number As Integer
        Get
            Return __num
        End Get
    End Property
End Class
```
New:
```basic
    ReadOnly Property Number As Integer
        Get
            Return __num
        End Get
    End Property
    ReadOnly Property Line As Integer
        Get
            Return __ErrLine(Me)
        End Get
    End Property
    ReadOnly Property File As String
        Get
            Return __ErrFile(Me)
        End Get
    End Property
End Class
```

Edit: `internal/wasbas/prelude/exceptions.bas`
Old:
```basic
        Case 13
            Return "Type mismatch"
```
New:
```basic
        Case 13
            Return "Type mismatch"
        Case 20
            Return "Resume without error"
```

Edit: `internal/wasbas/prelude/exceptions.bas`
Old:
```basic
        Case 53
            Return "File not found"
```
New:
```basic
        Case 53
            Return "File not found"
        Case 54
            Return "Bad file mode"
        Case 55
            Return "File already open"
        Case 61
            Return "Disk full"
```

Edit: `internal/wasbas/prelude/exceptions.bas`
Old:
```basic
        Case 62
            Return "Input past end of file"
```
New:
```basic
        Case 62
            Return "Input past end of file"
        Case 64
            Return "Bad file name"
        Case 67
            Return "Too many files"
```

Edit: `internal/wasbas/interp/interp.go`
Old:
```go
type RuntimeError struct {
	Number  int
	Stmt    int
	Line    int
	Col     int
	Message string
}
```
New:
```go
type RuntimeError struct {
	Number  int
	Stmt    int
	Line    int
	Col     int
	File    string // m.Files of the statement's file (P4b section 8.1)
	Message string
}
```

Edit: `internal/wasbas/interp/interp.go`
Old:
```go
var runtimeMessages = map[int]string{3: "Return without GoSub", 4: "Out of DATA", 5: "Illegal function call", 6: "Overflow", 7: "Out of memory", 9: "Subscript out of range", 11: "Division by zero", 13: "Type mismatch", 28: "Out of stack space", 52: "Bad file name or number", 53: "File not found", 62: "Input past end of file", 91: "Object variable not set", 1000: "Unhandled exception"}
```
New:
```go
var runtimeMessages = map[int]string{3: "Return without GoSub", 4: "Out of DATA", 5: "Illegal function call", 6: "Overflow", 7: "Out of memory", 9: "Subscript out of range", 11: "Division by zero", 13: "Type mismatch", 20: "Resume without error", 28: "Out of stack space", 52: "Bad file name or number", 53: "File not found", 54: "Bad file mode", 55: "File already open", 61: "Disk full", 62: "Input past end of file", 64: "Bad file name", 67: "Too many files", 91: "Object variable not set", 1000: "Unhandled exception"}
```

Edit: `internal/wasbas/interp/interp.go`
Old:
```go
		e.Stmt, e.Line, e.Col = stmt, s.Line, s.Col
	}
	return e
```
New:
```go
		e.Stmt, e.Line, e.Col = stmt, s.Line, s.Col
		if s.File >= 0 && s.File < len(it.m.Files) {
			e.File = it.m.Files[s.File]
		}
	}
	return e
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
    [13, 'Type mismatch'],
    [28, 'Out of stack space'],
    [52, 'Bad file name or number'],
    [53, 'File not found'],
    [62, 'Input past end of file'],
    [91, 'Object variable not set'],
```
New:
```js
    [13, 'Type mismatch'],
    [20, 'Resume without error'],
    [28, 'Out of stack space'],
    [52, 'Bad file name or number'],
    [53, 'File not found'],
    [54, 'Bad file mode'],
    [55, 'File already open'],
    [61, 'Disk full'],
    [62, 'Input past end of file'],
    [64, 'Bad file name'],
    [67, 'Too many files'],
    [91, 'Object variable not set'],
```

Edit: `internal/wasbas/manual/manualdata/manualdata.go`
Old:
```go
var RuntimeErrors = []int{3, 4, 5, 6, 7, 9, 11, 13, 28, 52, 53, 62, 91, 1000}
```
New:
```go
var RuntimeErrors = []int{3, 4, 5, 6, 7, 9, 11, 13, 20, 28, 52, 53, 54, 55, 61, 62, 64, 67, 91, 1000}
```

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.rt.13": "Type mismatch",
```
New:
```json
  "wasbas.rt.13": "Type mismatch",
  "wasbas.rt.20": "Resume without error",
```

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.rt.53": "File not found",
```
New:
```json
  "wasbas.rt.53": "File not found",
  "wasbas.rt.54": "Bad file mode",
  "wasbas.rt.55": "File already open",
  "wasbas.rt.61": "Disk full",
```

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.rt.62": "Input past end of file",
```
New:
```json
  "wasbas.rt.62": "Input past end of file",
  "wasbas.rt.64": "Bad file name",
  "wasbas.rt.67": "Too many files",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.rt.13": "Typen passen nicht",
```
New:
```json
  "wasbas.rt.13": "Typen passen nicht",
  "wasbas.rt.20": "Resume ohne Fehler",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.rt.53": "Datei nicht gefunden",
```
New:
```json
  "wasbas.rt.53": "Datei nicht gefunden",
  "wasbas.rt.54": "Falscher Dateimodus",
  "wasbas.rt.55": "Datei bereits geöffnet",
  "wasbas.rt.61": "Datenträger voll",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.rt.62": "Eingabe hinter dem Dateiende",
```
New:
```json
  "wasbas.rt.62": "Eingabe hinter dem Dateiende",
  "wasbas.rt.64": "Ungültiger Dateiname",
  "wasbas.rt.67": "Zu viele Dateien",
```

Refresh the 14 byte copies of en.json (B0's loop):
```bash
for l in cs da el es fr hi it ja nl no pl pt sv zh; do cp ui/lang/wasbas/en.json "ui/lang/wasbas/$l.json"; done
```
Expected: no output.

- [ ] **Step 5: Sema — the intrinsics, the argument check and the StmtLines flag**

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
	"__equals": {2, types.TBoolean},
	"__hash":   {1, types.TInteger},
	"__raise":  {1, types.TVoid},
```
New:
```go
	"__equals":  {2, types.TBoolean},
	"__errfile": {1, types.TString},
	"__errline": {1, types.TInteger},
	"__hash":    {1, types.TInteger},
	"__raise":   {1, types.TVoid},
```

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
	default:
		ok = c.coerce(args[0], t, types.TInteger, ctxConvert)
	}
```
New:
```go
	case "__errline", "__errfile":
		// __ErrLine(e As Exception) and __ErrFile(e As Exception) (P4b section 6.5).
		if exc := c.exceptionClass(); exc != nil {
			ok = c.coerce(args[0], t, exc, ctxConvert) && ok
		} else {
			ok = false
		}
	default:
		ok = c.coerce(args[0], t, types.TInteger, ctxConvert)
	}
```

File: `internal/wasbas/sema/qb_flags.go`
```go
package sema

import "aurago/internal/wasbas/types"

// stmtLineFlags sets Program.StmtLines when the program reads the Line or
// File property of RuntimeError (Part 0 P4b section 6.5). Only then does
// lowering build the statement tables behind __ErrLine and __ErrFile
// (section 7.4). It runs once, at the end of check.
func (c *checker) stmtLineFlags() {
	for _, p := range c.info.Props {
		if p != nil && errLineMember(p.Member) {
			c.prog.StmtLines = true
			return
		}
	}
	for _, m := range c.info.Members {
		if m != nil && errLineMember(m.Member) {
			c.prog.StmtLines = true
			return
		}
	}
}

// errLineMember reports whether m is RuntimeError.Line or RuntimeError.File
// of the exceptions prelude.
func errLineMember(m *types.Member) bool {
	if m == nil {
		return false
	}
	ct, ok := m.Owner.(*types.ClassType)
	if !ok || ct.IRName() != "@exceptions.RuntimeError" {
		return false
	}
	name := fold(m.Name)
	return name == "line" || name == "file"
}
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	if !c.cancelled() && len(files) > 0 && files[0] != nil {
		c.checkModules(files)
	}
```
New:
```go
	if !c.cancelled() && len(files) > 0 && files[0] != nil {
		c.checkModules(files)
		c.stmtLineFlags()
	}
```

- [ ] **Step 6: Lowering — `__ErrLine`/`__ErrFile` and the statement tables**

File: `internal/wasbas/lower/stmtlines.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// Statement tables (Part 0 P4b section 7.4, CR-D5). RuntimeError.Line and
// .File call the intrinsics __ErrLine(e) and __ErrFile(e). When the program
// reads them (Program.StmtLines), the statement id in Exception.__stmt is
// looked up in the generated functions $rt_stmt_line(id) i32 and
// $rt_stmt_file(id) str. Both are created without a body on first use;
// fillStmtTables builds the bodies at the end of lowering from m.Stmts and
// m.Files.

// errLineFile lowers __ErrLine(arg) (line) or __ErrFile(arg). Without
// Program.StmtLines it is 0 or "", and arg is not evaluated.
func (fs *fnState) errLineFile(arg ast.Expr, line bool) (*ir.Value, types.Type) {
	if !fs.l.prog.StmtLines {
		if line {
			return fs.i32(0), types.TInteger
		}
		return fs.strConst(""), types.TString
	}
	v, t := fs.exprT(arg)
	ct, ok := t.(*types.ClassType)
	if !ok {
		panic(internalf("statement table lookup on %s", t))
	}
	id := fs.fieldGet(v, ct, classField(ct, "__stmt"))
	if line {
		return fs.genCall(fs.l.stmtTable(true), id), types.TInteger
	}
	return fs.genCall(fs.l.stmtTable(false), id), types.TString
}

// stmtTable returns $rt_stmt_line (line) or $rt_stmt_file. The function has
// no body until fillStmtTables runs.
func (l *lowerer) stmtTable(line bool) *ir.Func {
	name, res := "$rt_stmt_file", ir.Ref(l.str)
	if line {
		name, res = "$rt_stmt_line", ir.I32
	}
	if f := l.gen[name]; f != nil {
		return f
	}
	f := l.m.NewFunc(name, ir.FuncGen, []ir.Type{ir.I32}, []ir.Type{res})
	l.gen[name] = f
	return f
}

// fillStmtTables builds the bodies of the statement tables that lowering
// used. Every statement has its id by now.
func (l *lowerer) fillStmtTables() {
	if f := l.gen["$rt_stmt_line"]; f != nil {
		l.fillStmtTable(f, true)
	}
	if f := l.gen["$rt_stmt_file"]; f != nil {
		l.fillStmtTable(f, false)
	}
}

// fillStmtTable builds one table. Its data is one string constant: two code
// units per statement for the line (low half first), or one for the file
// index. An id outside 0..len(m.Stmts)-1, such as -1, gives 0 or "".
func (l *lowerer) fillStmtTable(f *ir.Func, line bool) {
	units := make([]uint16, 0, 2*len(l.m.Stmts))
	for _, s := range l.m.Stmts {
		if line {
			units = append(units, uint16(s.Line), uint16(s.Line>>16))
		} else {
			units = append(units, uint16(s.File))
		}
	}
	fs := newFnState(l, nil, f)
	entry := f.Entry()
	fs.sealed[entry] = true
	fs.b = entry
	id := entry.Params[0]
	hit, miss := f.NewBlock(), f.NewBlock()
	fs.branch(fs.v(ir.OpLtU, ir.I32, id, fs.i32(int64(len(l.m.Stmts)))), hit, miss)
	fs.start(miss)
	if line {
		zero := fs.i32(0)
		fs.cur().SetReturn(zero)
	} else {
		empty := fs.strConst("")
		fs.cur().SetReturn(empty)
	}
	fs.start(hit)
	tab := fs.v(ir.OpConstStr, ir.Ref(l.str))
	tab.AuxInt = int64(l.m.AddString(units))
	if line {
		k := fs.v(ir.OpShl, ir.I32, id, fs.i32(1))
		lo := fs.dop(ir.OpDataGet, ir.I32, l.str, tab, k)
		hi := fs.dop(ir.OpDataGet, ir.I32, l.str, tab, fs.v(ir.OpAdd, ir.I32, k, fs.i32(1)))
		v := fs.v(ir.OpOr, ir.I32, lo, fs.v(ir.OpShl, ir.I32, hi, fs.i32(16)))
		fs.cur().SetReturn(v)
	} else {
		idx := fs.dop(ir.OpDataGet, ir.I32, l.str, tab, id)
		cases := make([]ir.Edge, len(l.m.Files))
		for i := range cases {
			cases[i] = ir.Edge{To: f.NewBlock()}
		}
		none := f.NewBlock()
		fs.cur().SetSwitch(idx, cases, ir.Edge{To: none})
		for i, path := range l.m.Files {
			fs.start(cases[i].To)
			s := fs.strConst(path)
			fs.cur().SetReturn(s)
		}
		fs.start(none)
		empty := fs.strConst("")
		fs.cur().SetReturn(empty)
	}
	f.RemoveUnreachable()
}
```

Edit: `internal/wasbas/lower/intrinsics.go`
Old:
```go
		fs.raise(fs.convert(n, t, types.TInteger))
		return nil, types.TVoid
	default:
		panic(internalf("unknown prelude intrinsic %q", name))
```
New:
```go
		fs.raise(fs.convert(n, t, types.TInteger))
		return nil, types.TVoid
	case "__errline", "__errfile":
		intrinsicArgs(c, name, 1)
		return fs.errLineFile(c.Args[0], name == "__errline")
	default:
		panic(internalf("unknown prelude intrinsic %q", name))
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	l.unwindPass()
	l.seedRNG()
}
```
New:
```go
	l.fillStmtTables()
	l.unwindPass()
	l.seedRNG()
}
```
(If C3 or C4 changed these two lines, anchor on `l.unwindPass()` alone. The call must run after every `lowerProc` and before `unwindPass`.)

- [ ] **Step 7: Run the tables, sema, interp and conformance, and see them pass**

```bash
go test ./internal/wasbas/prelude ./internal/wasbas/diag ./internal/wasbas/manual/manualdata ./internal/wasbas/interp ./internal/wasbas/sema -count=1
go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1
go test ./internal/wasbas/conformance -run 'TestConformance/cases/exc_' -count=1
```
Expected:
- all `ok`;
- both `exc_line_*` cases pass at L0, L1, L2 (chaos seeds 1–3) and L2-release, and build for three profiles;
- every older `exc_` case is unchanged.

```bash
go test ./internal/wasbas/lower -count=1
```
Expected: FAIL only in `TestIRGoldens/try` (golden mismatch).
- If a `qb_*` golden also fails, its program includes the exceptions prelude. Check that its diff has the same shape as Step 8's checklist, regenerate it the same way, and add it to the commit.
- If any other test fails, stop and report.

- [ ] **Step 8: Regenerate the `try` goldens (`-update`) and review them**

```bash
go test ./internal/wasbas/lower -run 'TestIRGoldens/try' -update -count=1
go test ./internal/wasbas/lower -count=1
```
Expected: `ok` both times.

Review checklist for `git diff -- internal/wasbas/testdata/ir/try.l0.ir internal/wasbas/testdata/ir/try.l1.ir`. The diff may only:
- add the two getter functions of `RuntimeError` (`Line`, `File`), each returning a constant `0` or `""`, because the program never reads them;
- add the `Case` branches 20, 54, 55, 61, 64 and 67 in `__RuntimeText`, with their string constants;
- renumber values, blocks, functions or strings as a consequence of those additions.

It must not contain `$rt_stmt_line` or `$rt_stmt_file`, and no change in `$main` or in user procedures other than renumbering.

- [ ] **Step 9: Handbook (P4b-23) and the JS runtime unit test**

```bash
node scripts/wasbas-manual/build.mjs --html-only
git status --porcelain -- ui/wasbas-manual
go test ./internal/wasbas/manual -run '(?i)(TestFresh|TestCoverage)' -count=1
node scripts/wasbas/test-runtime-unit.mjs
```
Expected:
- the build ends without error;
- `git status` lists the changed `ui/wasbas-manual/` files (at least `build.json` and the runtime-errors page). Note them for the commit;
- the manual tests are `ok`. `TestCoverage` only logs the missing `rt20` … and `runtimeerror.line`/`.file` entries, which are E3's;
- the Node test exits 0.

If the build fails because the new numbers have no handbook entry, stop and report.

- [ ] **Step 10: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): RuntimeError Line/File, statement tables and the P4b runtime error numbers" -- internal/wasbas/diag/runtime.go internal/wasbas/interp/interp.go internal/wasbas/prelude/exceptions.bas ui/js/wasbas/runtime/core.js internal/wasbas/manual/manualdata/manualdata.go ui/lang/wasbas/en.json ui/lang/wasbas/de.json ui/lang/wasbas/cs.json ui/lang/wasbas/da.json ui/lang/wasbas/el.json ui/lang/wasbas/es.json ui/lang/wasbas/fr.json ui/lang/wasbas/hi.json ui/lang/wasbas/it.json ui/lang/wasbas/ja.json ui/lang/wasbas/nl.json ui/lang/wasbas/no.json ui/lang/wasbas/pl.json ui/lang/wasbas/pt.json ui/lang/wasbas/sv.json ui/lang/wasbas/zh.json internal/wasbas/sema/prelude.go internal/wasbas/sema/qb_flags.go internal/wasbas/sema/sema.go internal/wasbas/lower/stmtlines.go internal/wasbas/lower/intrinsics.go internal/wasbas/lower/lower.go internal/wasbas/testdata/conformance/exc_line_entry.bas internal/wasbas/testdata/conformance/exc_line_entry.out internal/wasbas/testdata/conformance/exc_line_prelude.bas internal/wasbas/testdata/conformance/exc_line_prelude.out internal/wasbas/testdata/ir/try.l0.ir internal/wasbas/testdata/ir/try.l1.ir $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected:
- `detect-changes` may report partial or UNKNOWN for WasBas; note it in the report;
- the script prints the new commit.

---

### Task D2: On Error lowering, RESUME, ERL, chaos and Try tests

**Files:**
- Create:
  - `internal/wasbas/lower/onerror.go`
  - `internal/wasbas/testdata/conformance/qb_onerror_{goto,resume,resume_next,resume_label,goto0,skip,erl,call,resume20}.{bas,out}`
  - `internal/wasbas/testdata/ir/qb_onerror.bas` (+ `.l0.ir`/`.l1.ir` generated)
  - `internal/wasbas/testdata/l2/chaos_onerror.bas`
  - `internal/wasbas/resume/onerror_test.go`
- Modify:
  - `internal/wasbas/lower/stmt.go`
  - `internal/wasbas/lower/exceptions.go`
  - `internal/wasbas/lower/control.go`
  - `internal/wasbas/resume/chaos_test.go`
- Test:
  - conformance `qb_onerror_`;
  - `TestIRGoldens/qb_onerror`;
  - `TestChaosAgainstL0`, `TestOnErrorUnderTry`;
  - the batch-5 closing run.

**Minimal tests (P4b-1, §12 D2):**
- 9 `qb_onerror_*` programs: GOTO handler, RESUME, RESUME NEXT, RESUME label, ON ERROR GOTO 0 re-raise, ON ERROR RESUME NEXT, ERL, error in a called SUB, error 20;
- the IR golden `qb_onerror`;
- `chaos_onerror.bas`;
- `TestOnErrorUnderTry`.

No other test is added.

**Program rules:**
- Numbers are printed only through `LTRIM$(STR$(…))` inside string expressions. No program relies on QB number text (CR-C8, E1).
- No banned words: SLEEP, CLS, COLOR and LOCATE are not used.

**Tests this task breaks and fixes:** `TestChaosAgainstL0` pins 4 programs; it becomes 5 (CR-D4). Every existing golden stays byte-identical, because all new code runs only for `Proc.OnError` or `Program.Erl`.

**Design notes:**
- Sites stay unsealed until `onFinish`, as label blocks stay unsealed until `finishLabels`. Braun's incomplete phis resolve when they are sealed.
- RESUME edges can enter loop bodies from outside, which gives irreducible CFGs. Codegen supports these (`codegen/irreducible.go`, `ctl_goto_irreducible*`).
- `fs.exc.unwind` keeps its P4a meaning: in `$main` it calls `$wb_uncaught`, elsewhere it returns zero results.
- Copy-out is skipped on unwind, because `callFunc` tests `$wb_exc` before `finishCall` stores the ByRef results.

- [ ] **Step 1: Impact checks for every edited function**

```bash
for s in statement raiseTarget errExpr declareExc finishLabels forStmt TestChaosAgainstL0; do
  echo "== $s"
  node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .
done
```
Expected:
- **Which symbol to take.** Use the `lower` methods `(*fnState).statement`, `raiseTarget`, `errExpr`, `finishLabels`, `forStmt` and `(*lowerer).declareExc`, and the resume test.
- **Hot spots.** `statement` and `raiseTarget` are §13 hot spots. Each edit adds one early-out line that is inert unless `Proc.OnError` is set.
- **On HIGH or CRITICAL:** stop and report.
- **On UNKNOWN:** confirm with `git grep -n "<symbol>(" -- internal/wasbas/lower internal/wasbas/resume` and continue.

- [ ] **Step 2: Write the failing programs, the golden program, the chaos program and the Try test**

File: `internal/wasbas/testdata/conformance/qb_onerror_goto.bas`
```basic
'$DIALECT: QB
' qb_onerror_goto: ON ERROR GOTO sends a runtime error to the handler label, where ERR holds its number
PRINT "err " + LTRIM$(STR$(ERR))
ON ERROR GOTO Trap
DIM a%(3)
i% = 5
PRINT "start"
a%(i%) = 1
PRINT "never"
END
Trap:
PRINT "trapped " + LTRIM$(STR$(ERR))
PRINT "done"
END
```

File: `internal/wasbas/testdata/conformance/qb_onerror_goto.out`
```text
err 0
start
trapped 9
done
```

File: `internal/wasbas/testdata/conformance/qb_onerror_resume.bas`
```basic
'$DIALECT: QB
' qb_onerror_resume: RESUME runs the failing statement again after the handler fixed its cause; ERROR n is trapped too
ON ERROR GOTO Fix
d% = 0
tries% = 0
q% = 100 \ d%
PRINT "q " + LTRIM$(STR$(q%)) + " tries " + LTRIM$(STR$(tries%))
ERROR 42
PRINT "end"
END
Fix:
tries% = tries% + 1
PRINT "fix " + LTRIM$(STR$(ERR))
IF ERR = 42 THEN
    RESUME NEXT
END IF
d% = d% + 2
RESUME
```

File: `internal/wasbas/testdata/conformance/qb_onerror_resume.out`
```text
fix 11
q 50 tries 1
fix 42
end
```

File: `internal/wasbas/testdata/conformance/qb_onerror_resume_next.bas`
```basic
'$DIALECT: QB
' qb_onerror_resume_next: RESUME NEXT continues with the statement after the failing one, also inside FOR and IF blocks
ON ERROR GOTO Skip
DIM v%(2)
FOR i% = 1 TO 4
    v%(i%) = i% * 10
    PRINT "set " + LTRIM$(STR$(i%))
NEXT i%
IF v%(1) = 10 THEN
    x% = v%(9)
    PRINT "in if"
END IF
PRINT "sum " + LTRIM$(STR$(v%(1) + v%(2)))
END
Skip:
PRINT "skip " + LTRIM$(STR$(ERR))
RESUME NEXT
```

File: `internal/wasbas/testdata/conformance/qb_onerror_resume_next.out`
```text
set 1
set 2
skip 9
set 3
skip 9
set 4
skip 9
in if
sum 30
```

File: `internal/wasbas/testdata/conformance/qb_onerror_resume_label.bas`
```basic
'$DIALECT: QB
' qb_onerror_resume_label: RESUME label continues at the label, and the handler runs again for the next error
ON ERROR GOTO Trap
n% = 0
Again:
n% = n% + 1
PRINT "round " + LTRIM$(STR$(n%))
IF n% < 3 THEN
    ERROR 7 + n%
END IF
PRINT "finished"
END
Trap:
PRINT "trap " + LTRIM$(STR$(ERR))
RESUME Again
```

File: `internal/wasbas/testdata/conformance/qb_onerror_resume_label.out`
```text
round 1
trap 8
round 2
trap 9
round 3
finished
```

File: `internal/wasbas/testdata/conformance/qb_onerror_goto0.bas`
```basic
'$DIALECT: QB
' qb_onerror_goto0: ON ERROR GOTO 0 inside the handler passes the pending error on, so the program stops with it
' expect-error: 11 @ 7
ON ERROR GOTO Trap
PRINT "start"
d% = 0
q% = 5 \ d%
PRINT "never"
END
Trap:
PRINT "trap " + LTRIM$(STR$(ERR))
ON ERROR GOTO 0
PRINT "never either"
```

File: `internal/wasbas/testdata/conformance/qb_onerror_goto0.out`
```text
start
trap 11
```

File: `internal/wasbas/testdata/conformance/qb_onerror_skip.bas`
```basic
'$DIALECT: QB
' qb_onerror_skip: ON ERROR RESUME NEXT skips failing statements and keeps ERR; ON ERROR GOTO clears it
ON ERROR RESUME NEXT
d% = 0
q% = 7
q% = 1 \ d%
PRINT "q " + LTRIM$(STR$(q%)) + " err " + LTRIM$(STR$(ERR))
DIM w%(1)
w%(5) = 1
PRINT "err " + LTRIM$(STR$(ERR))
ON ERROR GOTO Trap
PRINT "reset " + LTRIM$(STR$(ERR))
ERROR 12
PRINT "end"
END
Trap:
PRINT "trap " + LTRIM$(STR$(ERR))
RESUME NEXT
```

File: `internal/wasbas/testdata/conformance/qb_onerror_skip.out`
```text
q 7 err 11
err 9
reset 0
trap 12
end
```

File: `internal/wasbas/testdata/conformance/qb_onerror_erl.bas`
```basic
'$DIALECT: QB
' qb_onerror_erl: ERL is the last line number at or before the failing statement, or 0 without one
ON ERROR GOTO 900
d% = 0
q% = 1 \ d%
10 PRINT "ten"
20 q% = 2 \ d%
PRINT "unnumbered"
q% = 3 \ d%
30 IF d% = 0 THEN
    q% = 4 \ d%
END IF
PRINT "end"
END
900 PRINT "err " + LTRIM$(STR$(ERR)) + " erl " + LTRIM$(STR$(ERL))
RESUME NEXT
```

File: `internal/wasbas/testdata/conformance/qb_onerror_erl.out`
```text
err 11 erl 0
ten
err 11 erl 20
unnumbered
err 11 erl 20
err 11 erl 30
end
```

File: `internal/wasbas/testdata/conformance/qb_onerror_call.bas`
```basic
'$DIALECT: QB
' qb_onerror_call: an error in a SUB without a handler resumes after the CALL; a SUB with its own handler keeps it local
ON ERROR GOTO Trap
CALL Plain(0)
PRINT "after plain"
CALL Guarded(0)
PRINT "after guarded"
CALL Plain(2)
PRINT "end"
END
Trap:
PRINT "main trap " + LTRIM$(STR$(ERR))
RESUME NEXT

SUB Plain (n%)
    PRINT "plain in"
    r% = 10 \ n%
    PRINT "plain out " + LTRIM$(STR$(r%))
END SUB

SUB Guarded (n%)
    ON ERROR GOTO Inner
    PRINT "guarded in"
    r% = 10 \ n%
    PRINT "guarded out"
    EXIT SUB
Inner:
    PRINT "inner trap " + LTRIM$(STR$(ERR))
    RESUME NEXT
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_onerror_call.out`
```text
plain in
main trap 11
after plain
guarded in
inner trap 11
guarded out
after guarded
plain in
plain out 5
end
```

File: `internal/wasbas/testdata/conformance/qb_onerror_resume20.bas`
```basic
'$DIALECT: QB
' qb_onerror_resume20: RESUME outside a handler is error 20; an armed handler traps it, without one it stops the program
' expect-error: 20 @ 10
ON ERROR GOTO Fixit
PRINT "start"
RESUME
PRINT "after trapped " + LTRIM$(STR$(ERR))
ON ERROR GOTO 0
PRINT "no handler"
RESUME
PRINT "never"
END
Fixit:
PRINT "trapped " + LTRIM$(STR$(ERR))
RESUME NEXT
```

File: `internal/wasbas/testdata/conformance/qb_onerror_resume20.out`
```text
start
trapped 20
after trapped 0
no handler
```

File: `internal/wasbas/testdata/ir/qb_onerror.bas`
```basic
'$DIALECT: QB
' qb_onerror: statement sites, the dispatcher, ERL and the RESUME switch of a program with ON ERROR
ON ERROR GOTO Trap
d% = 0
10 q% = 1 \ d%
PRINT "q " + LTRIM$(STR$(q%))
END
Trap:
PRINT "erl " + LTRIM$(STR$(ERL))
d% = 1
RESUME
```

File: `internal/wasbas/testdata/l2/chaos_onerror.bas`
```basic
'$DIALECT: QB
' chaos_onerror: fuel suspensions inside ON ERROR handlers, retried statements and called SUBs keep the handler state
DIM SHARED trail$
ON ERROR GOTO Fail
FOR i% = 1 TO 4
    CALL Work(i%)
    trail$ = trail$ + "w" + LTRIM$(STR$(i%))
NEXT i%
s& = 0
FOR j% = 1 TO 3000
    s& = s& + j%
NEXT j%
d% = 0
q% = 100 \ d%
PRINT "q " + LTRIM$(STR$(q%)) + " sum " + LTRIM$(STR$(s&))
PRINT trail$
END
Fail:
t& = 0
FOR k% = 1 TO 2000
    t& = t& + k%
NEXT k%
trail$ = trail$ + "e" + LTRIM$(STR$(ERR))
IF ERR = 11 THEN
    d% = 4
    RESUME
END IF
RESUME NEXT

SUB Work (n%)
    ON ERROR GOTO Oops
    a% = 0
    FOR m% = 1 TO 1500
        a% = (a% + m%) MOD 1000
    NEXT m%
    IF n% = 2 THEN
        ERROR 5
    END IF
    IF n% = 3 THEN
        x% = 32767
        x% = x% + n%
    END IF
    trail$ = trail$ + "s" + LTRIM$(STR$(n%))
    EXIT SUB
Oops:
    trail$ = trail$ + "L" + LTRIM$(STR$(ERR))
    IF n% = 3 THEN
        ON ERROR GOTO 0
    END IF
    RESUME NEXT
END SUB
```
(At L0 it prints `q 25 sum 4501500` and `s1w1L5s2w2L6e6w3s4w4e11`. The test compares L2 runs with L0 and pins nothing.)

Edit: `internal/wasbas/resume/chaos_test.go`
Old:
```go
	if err != nil || len(files) != 4 {
```
New:
```go
	if err != nil || len(files) != 5 {
```

File: `internal/wasbas/resume/onerror_test.go`
```go
package resume

import (
	"context"
	"strings"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/sema"
)

// underTryMain is a modern entry whose Try catches what the QB SUB Risky
// passes on.
var underTryMain = strings.Join([]string{
	"Import Util",
	"Dim i As Integer",
	"Dim n As Integer",
	"For i = 1 To 3",
	"    n = i",
	"    Try",
	"        Risky(n)",
	`        Print "back " & i`,
	"    Catch e As RuntimeError",
	`        Print "caught " & e.Number & " err " & Err.Number & " at " & e.File & ":" & e.Line`,
	"    End Try",
	"Next",
	`Print "end"`,
}, "\n") + "\n"

// underTryUtil is the QB module: ERROR 9 is resumed by its handler, and
// ERROR 6 (line 12) is passed on by ON ERROR GOTO 0 inside the handler.
var underTryUtil = strings.Join([]string{
	"'$DIALECT: QB",
	"SUB Risky (n&)",
	"    ON ERROR GOTO Oops",
	"    t& = 0",
	"    FOR k% = 1 TO 2000",
	"        t& = t& + k%",
	"    NEXT k%",
	"    IF n& = 2 THEN",
	"        ERROR 9",
	"    END IF",
	"    IF n& = 3 THEN",
	"        ERROR 6",
	"    END IF",
	`    PRINT "done " + LTRIM$(STR$(n&)) + " sum " + LTRIM$(STR$(t&))`,
	"    EXIT SUB",
	"Oops:",
	`    PRINT "handler " + LTRIM$(STR$(ERR))`,
	"    IF ERR = 6 THEN",
	"        ON ERROR GOTO 0",
	"    END IF",
	"    RESUME NEXT",
	"END SUB",
}, "\n") + "\n"

// compileUnderTry compiles the two-file project at L0, or at L2 for profile p.
func compileUnderTry(t *testing.T, l2 bool, p ir.Profile) *ir.Module {
	t.Helper()
	res := sema.CheckProject(project.FromFiles([]project.File{
		{Path: "main.bas", Text: underTryMain},
		{Path: "util.bas", Text: underTryUtil},
	}))
	if res.HasErrors() {
		t.Fatalf("sema errors: %+v", res.Diags)
	}
	m, diags := lower.Program(res)
	if len(diags) > 0 || m == nil {
		t.Fatalf("lower: %+v", diags)
	}
	if !l2 {
		return m
	}
	if err := opt.Run(m, opt.DefaultOptions()); err != nil {
		t.Fatalf("opt: %v", err)
	}
	if err := Lower(m, Options{Profile: p}); err != nil {
		t.Fatalf("resume.Lower(%s): %v", p, err)
	}
	return m
}

// TestOnErrorUnderTry runs a QB SUB with ON ERROR under a modern Try, at L0
// and at L2 with chaos seeds 1-3. The handler resumes one trapped error, and
// ON ERROR GOTO 0 inside the handler passes error 6 to the caller's Catch,
// with the line and file of the ERROR statement. Fuel suspensions inside the
// SUB keep the On Error state.
func TestOnErrorUnderTry(t *testing.T) {
	want := "done 1 sum 2001000\nback 1\nhandler 9\ndone 2 sum 2001000\nback 2\nhandler 6\ncaught 6 err 6 at util.bas:12\nend\n"
	r := interp.Run(context.Background(), compileUnderTry(t, false, ir.ProfileDebug), interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != want {
		t.Fatalf("L0: stop %s error %+v internal %q stdout %q, want %q", r.Stop, r.Error, r.Internal, r.Stdout, want)
	}
	suspends := 0
	for seed := uint64(1); seed <= 3; seed++ {
		got := interp.Run(context.Background(), compileUnderTry(t, true, ir.ProfileIDERun), interp.Options{Chaos: true, Seed: seed, Fuel: 100})
		if got.Stop != interp.StopDone || got.Stdout != want {
			t.Errorf("seed %d: stop %s error %+v internal %q stdout %q, want %q", seed, got.Stop, got.Error, got.Internal, got.Stdout, want)
		}
		suspends += got.Suspends
	}
	if suspends == 0 {
		t.Error("no suspension in three chaos runs")
	}
}
```

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_onerror_' -count=1
go test ./internal/wasbas/resume -run '(?i)(TestOnErrorUnderTry|TestChaosAgainstL0)' -count=1
```
Expected: FAIL. Lowering stops with the internal error `statement *ast.OnErrorStmt is not lowered`, from C3's `qbStmt` default.

- [ ] **Step 3: Write `lower/onerror.go`**

File: `internal/wasbas/lower/onerror.go`
```go
package lower

import (
	"strconv"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
)

// On Error lowering (Part 0 P4b section 7.3, CR-D1, CR-D6). In a procedure
// whose Proc.OnError is set, every statement with a statement id gets a site:
// the block where it starts (stmt_k), the block where normal flow continues
// after it (after_k) and, once something inside it can raise, a raise block.
// The raise block passes the site's raise index and ERL to the dispatcher. The
// dispatcher enters the armed handler, continues after the statement (ON ERROR
// RESUME NEXT) or leaves through the unwind exit. RESUME and RESUME NEXT
// switch on the raise index of the failing site.

// onFn is the On Error state of one procedure (excFn.on).
type onFn struct {
	// h is the armed handler: 0 none, -1 ON ERROR RESUME NEXT, j >= 1 the
	// label Proc.ErrLabels[j-1].
	h *irVar
	// in is 1 while a handler runs.
	in *irVar
	// loc is the raise index of the failing site.
	loc *irVar
	// at and atErl carry a raise block's index and ERL to the dispatcher.
	at, atErl *irVar
	// exc is the pending exception, for ON ERROR GOTO 0 inside a handler.
	exc *irVar
	// sites lists every site in lowering order.
	sites []*onSite
	// raised lists the sites that have a raise block, by raise index.
	raised []*onSite
	// cur is the site of the innermost statement being lowered; nil outside.
	cur *onSite
	// inner is the statement whose site onStmt has just opened.
	inner ast.Stmt
	// resumes are the blocks of RESUME and RESUME NEXT; onFinish ends them.
	resumes []onResume
	// disp is the dispatcher; bad is the unreachable default of every switch.
	disp, bad *ir.Block
	// lines are the numbered lines of the procedure body, for ERL.
	lines []onLine
}

// onSite is the site of one statement.
type onSite struct {
	start, after, raise *ir.Block
	index               int
	erl                 int64
}

// onResume is the block of a RESUME (next false) or RESUME NEXT.
type onResume struct {
	b    *ir.Block
	next bool
}

// onLine is one line number label.
type onLine struct {
	file, offset int
	num          int64
}

// onState returns the On Error state of the procedure and creates it on
// first use. It is nil when the procedure has no ON ERROR.
func (fs *fnState) onState() *onFn {
	if fs.exc == nil || fs.proc == nil || !fs.proc.OnError {
		return nil
	}
	if fs.exc.on == nil {
		on := &onFn{exc: &irVar{t: fs.l.irType(fs.l.exc.exc)}, bad: fs.f.NewBlock()}
		on.h, on.in, on.loc = &irVar{t: ir.I32}, &irVar{t: ir.I32}, &irVar{t: ir.I32}
		on.at, on.atErl = &irVar{t: ir.I32}, &irVar{t: ir.I32}
		if fs.l.prog.Erl {
			on.lines = numberedLines(fs.proc.Body)
		}
		fs.exc.on = on
	}
	return fs.exc.on
}

// onStmt lowers statement s inside its site and reports true. It reports
// false, and statement lowers s itself, outside a procedure with ON ERROR,
// for a statement without an id (labels, declarations) and on the re-entry
// from onStmt. The site's blocks stay unsealed until onFinish.
func (fs *fnState) onStmt(s ast.Stmt) bool {
	on := fs.onState()
	if on == nil {
		return false
	}
	if on.inner == s {
		on.inner = nil
		return false
	}
	if _, ok := fs.l.stmtIDs[s]; !ok {
		return false
	}
	site := &onSite{start: fs.f.NewBlock(), erl: on.erlOf(s)}
	on.sites = append(on.sites, site)
	fs.jump(site.start)
	fs.b = site.start
	outer := on.cur
	on.cur, on.inner = site, s
	fs.statement(s)
	on.cur = outer
	site.after = fs.f.NewBlock()
	fs.jump(site.after)
	fs.b = site.after
	return true
}

// erlOf is the ERL of statement s: the last line number at or before it in
// the same file, or 0.
func (on *onFn) erlOf(s ast.Stmt) int64 {
	p := s.Span().Start
	var num int64
	best := -1
	for _, ln := range on.lines {
		if ln.file == p.File && ln.offset <= p.Offset && ln.offset > best {
			num, best = ln.num, ln.offset
		}
	}
	return num
}

// numberedLines collects the line number labels of a procedure body. The
// bodies of nested declarations belong to their own procedures.
func numberedLines(body []ast.Stmt) []onLine {
	var out []onLine
	for _, s := range body {
		ast.Inspect(s, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.ProcDecl, *ast.ClassDecl:
				return false
			case *ast.LabelStmt:
				if !n.Number {
					break
				}
				if v, err := strconv.ParseInt(n.Name, 10, 32); err == nil {
					p := n.Span().Start
					out = append(out, onLine{file: p.File, offset: p.Offset, num: v})
				}
			}
			return true
		})
	}
	return out
}

// onRaise is raiseTarget in a procedure with ON ERROR: the raise block of the
// innermost statement, created on first use, or the unwind exit outside every
// statement (prologue code, the dispatcher's own calls).
func (fs *fnState) onRaise() *ir.Block {
	on := fs.exc.on
	site := on.cur
	if site == nil {
		return fs.exc.unwind
	}
	if site.raise == nil {
		if on.disp == nil {
			on.disp = fs.f.NewBlock()
		}
		site.raise = fs.f.NewBlock()
		site.index = len(on.raised)
		on.raised = append(on.raised, site)
		saved := fs.b
		fs.b = site.raise
		fs.writeVar(on.at, fs.i32(int64(site.index)))
		if fs.l.exc.erl != nil {
			fs.writeVar(on.atErl, fs.i32(site.erl))
		}
		fs.jump(on.disp)
		fs.b = saved
	}
	return site.raise
}

// onFinish runs first in finishLabels. It builds the dispatcher, ends the
// RESUME blocks with their switches and seals every site, so the handler
// labels have all their predecessors before finishLabels seals them.
func (fs *fnState) onFinish() {
	if fs.exc == nil || fs.exc.on == nil {
		return
	}
	on := fs.exc.on
	saved := fs.b
	on.cur = nil
	on.bad.SetUnreachable()
	fs.seal(on.bad)
	for _, site := range on.raised {
		fs.seal(site.raise)
	}
	if on.disp != nil {
		fs.start(on.disp)
		fs.dispatch()
	}
	for _, r := range on.resumes {
		fs.b = r.b
		fs.resumeSwitch(fs.readVar(on.loc), r.next)
	}
	for _, site := range on.sites {
		fs.seal(site.start)
		fs.seal(site.after)
	}
	fs.b = saved
}

// dispatch fills the dispatcher. Without an armed handler, or inside one,
// the error goes on to the unwind exit with $wb_exc still set. Otherwise the
// exception becomes onExc and Err, ERL is published and the failing site is
// recorded. Then ON ERROR RESUME NEXT continues after the site (Err is kept,
// CR-D6), and a handler label is entered with onIn = 1.
func (fs *fnState) dispatch() {
	on, x := fs.exc.on, fs.l.exc
	h := fs.readVar(on.h)
	none := fs.v(ir.OpEq, ir.I32, h, fs.i32(0))
	off := fs.v(ir.OpOr, ir.I32, fs.readVar(on.in), none)
	take := fs.f.NewBlock()
	fs.branch(off, fs.exc.unwind, take)
	fs.start(take)
	e := fs.gget(x.global)
	fs.gset(x.global, fs.null(x.exc))
	fs.writeVar(on.exc, e)
	fs.setErr(e)
	if x.erl != nil {
		fs.gset(x.erl, fs.readVar(on.atErl))
	}
	fs.writeVar(on.loc, fs.readVar(on.at))
	next, handle := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.v(ir.OpEq, ir.I32, h, fs.i32(-1)), next, handle)
	fs.start(next)
	fs.resumeSwitch(fs.readVar(on.loc), true)
	fs.start(handle)
	fs.writeVar(on.in, fs.i32(1))
	cases := []ir.Edge{{To: on.bad}}
	for _, lab := range fs.proc.ErrLabels {
		cases = append(cases, ir.Edge{To: fs.labelBlock(lab)})
	}
	fs.cur().SetSwitch(h, cases, ir.Edge{To: on.bad})
	fs.b = nil
}

// resumeSwitch ends the current block with a switch on the raise index loc:
// to the start of the failing site (RESUME) or after it (next).
func (fs *fnState) resumeSwitch(loc *ir.Value, next bool) {
	on := fs.exc.on
	cases := make([]ir.Edge, len(on.raised))
	for i, site := range on.raised {
		to := site.start
		if next {
			to = site.after
		}
		cases[i] = ir.Edge{To: to}
	}
	fs.cur().SetSwitch(loc, cases, ir.Edge{To: on.bad})
	fs.b = nil
}

// onErrorStmt lowers ON ERROR GOTO label, ON ERROR RESUME NEXT and ON ERROR
// GOTO 0. GOTO 0 inside a handler passes the pending error on to the caller,
// or to $wb_uncaught in $main.
func (fs *fnState) onErrorStmt(s *ast.OnErrorStmt) {
	on := fs.onState()
	if on == nil {
		panic(internalf("ON ERROR in a procedure without On Error state"))
	}
	switch {
	case s.ResumeNext:
		fs.writeVar(on.h, fs.i32(-1))
	case s.Label != nil:
		fs.writeVar(on.h, fs.i32(fs.onHandler(s.Label)))
		fs.clearErr()
	default:
		pass, off := fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(fs.readVar(on.in), pass, off)
		fs.start(pass)
		fs.gset(fs.l.exc.global, fs.readVar(on.exc))
		fs.jump(fs.exc.unwind)
		fs.start(off)
		fs.writeVar(on.h, fs.i32(0))
	}
}

// onHandler is the handler number of ON ERROR GOTO label: the label's
// 1-based position in Proc.ErrLabels (B3).
func (fs *fnState) onHandler(id *ast.Ident) int64 {
	target := fs.l.info.Labels[id]
	for i, lab := range fs.proc.ErrLabels {
		if lab == target {
			return int64(i + 1)
		}
	}
	panic(internalf("ON ERROR GOTO %s has no handler entry", id.Name))
}

// resumeStmt lowers RESUME, RESUME NEXT and RESUME label. Outside a handler
// it raises error 20 at the RESUME itself, which an armed handler traps.
// Otherwise it leaves the handler, clears Err and continues. The switches of
// RESUME and RESUME NEXT are built in onFinish, once every site is known.
func (fs *fnState) resumeStmt(s *ast.ResumeStmt) {
	on := fs.onState()
	if on == nil {
		panic(internalf("RESUME in a procedure without On Error state"))
	}
	bad, good := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.readVar(on.in), good, bad)
	fs.start(bad)
	fs.raiseTo(fs.i32(20))
	fs.start(good)
	fs.writeVar(on.in, fs.i32(0))
	fs.clearErr()
	if s.Label != nil {
		target := fs.l.info.Labels[s.Label]
		if target == nil {
			panic(internalf("RESUME %s has no target", s.Label.Name))
		}
		fs.jump(fs.labelBlock(target))
		return
	}
	on.resumes = append(on.resumes, onResume{b: fs.cur(), next: s.Next})
	fs.b = nil
}

// clearErr sets Err.Number to 0 and Err.Description to "" when the program
// uses Err.
func (fs *fnState) clearErr() {
	x := fs.l.exc
	if x.errNum == nil {
		return
	}
	fs.gset(x.errNum, fs.i32(0))
	fs.gset(x.errDesc, fs.strConst(""))
}

// erlExpr lowers a read of ERL (CR-B16, recorded as CallBuiltin "Erl") as
// $wb_erl. It reports false for any other node.
func (fs *fnState) erlExpr(e ast.Expr) (*ir.Value, bool) {
	x := fs.l.exc
	if x == nil || x.erl == nil {
		return nil, false
	}
	switch e.(type) {
	case *ast.Ident, *ast.CallExpr:
	default:
		return nil, false
	}
	c := fs.l.info.Calls[e]
	if c == nil || c.Kind != sema.CallBuiltin || c.Builtin == nil || c.Builtin.Name != "Erl" {
		return nil, false
	}
	return fs.gget(x.erl), true
}
```

- [ ] **Step 4: Hook statement(), the exception state, raiseTarget, errExpr and finishLabels**

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
	if id, ok := fs.l.stmtIDs[s]; ok {
		fs.mark(id)
	}
	switch s := s.(type) {
```
New:
```go
	if fs.onStmt(s) {
		return
	}
	if id, ok := fs.l.stmtIDs[s]; ok {
		fs.mark(id)
	}
	switch s := s.(type) {
```

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
	case *ast.ThrowStmt:
		fs.throwStmt(s)
```
New:
```go
	case *ast.ThrowStmt:
		fs.throwStmt(s)
	case *ast.OnErrorStmt:
		fs.onErrorStmt(s)
	case *ast.ResumeStmt:
		fs.resumeStmt(s)
```

Edit: `internal/wasbas/lower/exceptions.go`
Old:
```go
	// errNumber and errText are @exceptions.__ErrNumber and __ErrText.
	errNumber, errText *sema.Proc
}
```
New:
```go
	// errNumber and errText are @exceptions.__ErrNumber and __ErrText.
	errNumber, errText *sema.Proc
	// erl is $wb_erl, the ERL of the last error a handler took; nil unless
	// the program reads ERL (P4b).
	erl *ir.Global
}
```

Edit: `internal/wasbas/lower/exceptions.go`
Old:
```go
	// caught holds the exception of each enclosing Catch, for a bare Throw.
	caught []*ir.Value
}
```
New:
```go
	// caught holds the exception of each enclosing Catch, for a bare Throw.
	caught []*ir.Value
	// on is the On Error state of a procedure with ON ERROR (onerror.go).
	on *onFn
}
```

Edit: `internal/wasbas/lower/exceptions.go`
Old:
```go
	if len(l.info.ErrUses) > 0 {
		x.errNum = l.m.AddGlobal("$wb_errnum", ir.I32)
		x.errDesc = l.m.AddGlobal("$wb_errdesc", ir.Ref(l.str))
	}
}
```
New:
```go
	if len(l.info.ErrUses) > 0 {
		x.errNum = l.m.AddGlobal("$wb_errnum", ir.I32)
		x.errDesc = l.m.AddGlobal("$wb_errdesc", ir.Ref(l.str))
	}
	if l.prog.Erl {
		x.erl = l.m.AddGlobal("$wb_erl", ir.I32)
	}
}
```

Edit: `internal/wasbas/lower/exceptions.go`
Old:
```go
	if n := len(fs.exc.targets); n > 0 {
		return fs.exc.targets[n-1]
	}
	return fs.exc.unwind
}
```
New:
```go
	if n := len(fs.exc.targets); n > 0 {
		return fs.exc.targets[n-1]
	}
	if fs.exc.on != nil {
		return fs.onRaise()
	}
	return fs.exc.unwind
}
```

Edit: `internal/wasbas/lower/exceptions.go`
Old:
```go
func (fs *fnState) errExpr(e ast.Expr) (*ir.Value, types.Type, bool) {
	sel, ok := e.(*ast.SelectorExpr)
```
New:
```go
func (fs *fnState) errExpr(e ast.Expr) (*ir.Value, types.Type, bool) {
	if v, ok := fs.erlExpr(e); ok {
		return v, types.TInteger, true
	}
	sel, ok := e.(*ast.SelectorExpr)
```

Edit: `internal/wasbas/lower/control.go`
Old:
```go
func (fs *fnState) finishLabels() {
	for _, b := range fs.flow.labelOrder {
```
New:
```go
func (fs *fnState) finishLabels() {
	fs.onFinish()
	for _, b := range fs.flow.labelOrder {
```

A RESUME NEXT edge can enter a FOR body from the dispatcher (CR-D3). So `forStmt` keeps the limit, the step and the direction in SSA variables, and the loop head and the `next` block read them through `readVar`.

Edit: `internal/wasbas/lower/control.go`
Old:
```go
	down := fs.v(ir.OpLt, ir.I32, step, fs.zeroIR(it))
	fs.store(sym, start)
	head, body, next, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.jump(head)
	fs.b = head
	i := fs.load(sym)
	over := fs.v(ir.OpSelect, ir.I32, down, fs.v(ir.OpLt, ir.I32, i, end), fs.v(ir.OpGt, ir.I32, i, end))
```
New:
```go
	down := fs.v(ir.OpLt, ir.I32, step, fs.zeroIR(it))
	// end, step and down are SSA variables: the head and the next block are
	// reached from the On Error resume switches too, not only from here.
	endVar, stepVar, downVar := &tempVar{t: vt}, &tempVar{t: vt}, &tempVar{t: types.TBoolean}
	fs.writeVar(endVar, end)
	fs.writeVar(stepVar, step)
	fs.writeVar(downVar, down)
	fs.store(sym, start)
	head, body, next, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.jump(head)
	fs.b = head
	i := fs.load(sym)
	over := fs.v(ir.OpSelect, ir.I32, fs.readVar(downVar), fs.v(ir.OpLt, ir.I32, i, fs.readVar(endVar)), fs.v(ir.OpGt, ir.I32, i, fs.readVar(endVar)))
```

Edit: `internal/wasbas/lower/control.go`
Old:
```go
	if types.IsSmallInt(vt) {
		fs.store(sym, fs.fitSmall(fs.v(ir.OpAdd, it, iv, step), vt))
	} else {
		if it.IsInt() && fs.l.checked {
			fs.check(ir.ArithAdd, iv, step)
		}
		fs.store(sym, fs.v(ir.OpAdd, it, iv, step))
	}
```
New:
```go
	if types.IsSmallInt(vt) {
		fs.store(sym, fs.fitSmall(fs.v(ir.OpAdd, it, iv, fs.readVar(stepVar)), vt))
	} else {
		if it.IsInt() && fs.l.checked {
			fs.check(ir.ArithAdd, iv, fs.readVar(stepVar))
		}
		fs.store(sym, fs.v(ir.OpAdd, it, iv, fs.readVar(stepVar)))
	}
```

- [ ] **Step 5: Run the programs and the resume tests, and see them pass**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_onerror_' -count=1
go test ./internal/wasbas/resume -run '(?i)(TestOnErrorUnderTry|TestChaosAgainstL0)' -count=1
```
Expected:
- `ok` for both;
- all 9 cases pass at L0, L1, L2 (three chaos seeds) and L2-release, and build for three profiles;
- the chaos test runs 5 programs with suspensions;
- `TestOnErrorUnderTry` passes at L0 and at seeds 1–3.

- [ ] **Step 6: Generate the `qb_onerror` golden (`-update`) and review it**

```bash
go test ./internal/wasbas/lower -run 'TestIRGoldens/qb_onerror' -update -count=1
go test ./internal/wasbas/lower ./internal/wasbas/sema -count=1
```
Expected: `ok`. Every other golden, including `try`, `qb_small` and `qb_gosub`, is unchanged.

Review checklist for `qb_onerror.l0.ir`:
- **Globals:** `$wb_exc`, `$wb_errnum`, `$wb_errdesc` and `$wb_erl` are declared.
- **Sites:** every statement of `$main` starts in its own block, reached by a jump. The `qb.bas` procedures have no sites.
- **Raise block:** the `1 \ d%` division test branches to a block that calls `$wb_rterr`, then a raise block. That raise block writes constant index 0 and ERL 10, then jumps to the dispatcher.
- **Dispatcher:**
  - `or` of onIn and `h == 0` branches to the unwind block, which calls `$wb_uncaught`;
  - otherwise it reads and clears `$wb_exc`, calls `__ErrNumber`/`__ErrText`, sets the Err globals and `$wb_erl`;
  - it switches on `h` with case 1 to the `Trap` label block and default to an `unreachable` block.
- **RESUME:** a branch on onIn whose bad side calls `$wb_rterr` with 20, and a `switch` over the site start blocks.
- **L1 (`qb_onerror.l1.ir`):** empty blocks may be threaded, but the switch targets remain.

- [ ] **Step 7: Batch 5 closing run (§14)**

```bash
go test ./internal/wasbas/... -count=1
npm run test:wasbas
```
Expected:
- `ok` for every package, and the Node suite passes;
- the 303 existing programs, the 19 demos and every golden not named in §12 are unchanged;
- if `TestBuildStopsAtDeadline` fails, rerun it alone before treating it as a failure. Report any other foreign failure without fixing it.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): QB ON ERROR, RESUME and ERL" -- internal/wasbas/lower/onerror.go internal/wasbas/lower/stmt.go internal/wasbas/lower/exceptions.go internal/wasbas/lower/control.go internal/wasbas/resume/chaos_test.go internal/wasbas/resume/onerror_test.go internal/wasbas/testdata/l2/chaos_onerror.bas internal/wasbas/testdata/ir/qb_onerror.bas internal/wasbas/testdata/ir/qb_onerror.l0.ir internal/wasbas/testdata/ir/qb_onerror.l1.ir internal/wasbas/testdata/conformance/qb_onerror_goto.bas internal/wasbas/testdata/conformance/qb_onerror_goto.out internal/wasbas/testdata/conformance/qb_onerror_resume.bas internal/wasbas/testdata/conformance/qb_onerror_resume.out internal/wasbas/testdata/conformance/qb_onerror_resume_next.bas internal/wasbas/testdata/conformance/qb_onerror_resume_next.out internal/wasbas/testdata/conformance/qb_onerror_resume_label.bas internal/wasbas/testdata/conformance/qb_onerror_resume_label.out internal/wasbas/testdata/conformance/qb_onerror_goto0.bas internal/wasbas/testdata/conformance/qb_onerror_goto0.out internal/wasbas/testdata/conformance/qb_onerror_skip.bas internal/wasbas/testdata/conformance/qb_onerror_skip.out internal/wasbas/testdata/conformance/qb_onerror_erl.bas internal/wasbas/testdata/conformance/qb_onerror_erl.out internal/wasbas/testdata/conformance/qb_onerror_call.bas internal/wasbas/testdata/conformance/qb_onerror_call.out internal/wasbas/testdata/conformance/qb_onerror_resume20.bas internal/wasbas/testdata/conformance/qb_onerror_resume20.out
```
Expected:
- `detect-changes` may report partial or UNKNOWN for WasBas; note it in the report;
- the script prints the new commit.

---

## Self-review

**Part 0 coverage:**
- §3: D creates `lower/onerror.go`, `lower/stmtlines.go`, `sema/qb_flags.go`, `resume/onerror_test.go`, `chaos_onerror.bas`, `qb_onerror_*`, `exc_line_*` and `testdata/ir/qb_onerror.*`.
- §3: D modifies:
  - every listed file;
  - `control.go` through `finishLabels`, and `forStmt` keeps its loop values in SSA variables (CR-D1, CR-D3, dry-run fix F-D2-1);
  - `lower/intrinsics.go`, `lower/lower.go` and `resume/chaos_test.go` in addition (CR-D4).
- §6.5: the two intrinsics; the `qb_flags` hook at the end of `check`.
- §7.3: sites, dispatcher, the RESUME forms, the ON ERROR forms and `$wb_erl`. Deviations: static onCur (CR-D1) and Err kept under RESUME NEXT (CR-D6).
- §7.4: the tables and the flag-off constants, with the names of CR-D5.
- §8.1: all five message tables, the i18n keys and the copies, interp `File`.
- §10.2: all six numbers.
- §12: D1 and D2 tests exactly. The imported-file reading is CR-D7.
- §13 and §14: impact and commit steps; batch 5 ★ with the closing run in D2 Step 7.
- P4b-23: `--html-only` in D1.

**Placeholder scan:** no "…" in code. The ui/wasbas-manual files that Step 9 produces enter the commit through `$(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)` (dry-run fix F-D1-1).

**Type consistency:**
- `irVar{t ir.Type}` and `keyIR`/`keyZero` for `*irVar` come from C3. The zero of a Ref `irVar` is null, as C3 needs for `gs`.
- `Proc.ErrLabels []*ast.LabelStmt` and `Info.Labels map[*ast.Ident]*ast.LabelStmt` come from B3.
- `ast.OnErrorStmt{Label, ResumeNext}` and `ast.ResumeStmt{Next, Label}` come from A.
- `Call.Builtin.Name == "Erl"` comes from CR-B16.
- `genCall`, `fieldGet`, `classField`, `setErr`, `gget`/`gset`, `raiseTo`, `labelBlock` and `SetSwitch(cond, cases, def)` match the real signatures.
- The sema map literal is aligned for gofmt.

**Dry-run notes for the coordinator:**
- Re-check D2's anchors in `lower/stmt.go` (the mark block, the ThrowStmt case) and D1's anchors in `lower/lower.go` (`l.unwindPass()`/`l.seedRNG()`) against C3/C4 once their chunks exist. C-1 and C-2 leave them unchanged.
- D1's `exc_line_entry` pins `e.File` as `"exc_line_entry.bas"`. That relies on conformance building with `project.Single(c.Name+".bas")` in both `run_test.go` paths, which is true today.
