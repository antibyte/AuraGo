# WasBas P4a — Part C: Lambdas, generics and prelude

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the Part C share of P4a in sema: the prelude (inclusion scan, prelude modules, `Vec2`/`Vec3`, the generic collections, intrinsics), lambdas with target typing and capture records, structural function types and closure calls, and generics by cloning (class and function templates, inference, WB2219/WB2220/WB2301/WB5009). The records are exactly those Part D consumes (Part D change request 7).
**Architecture:** Three new sema files plug into Part B's hook points. `prelude.go` adds prelude modules ahead of the user modules in `checkModules`, falls back to them in `lookup` and `moduleType`, and filters diagnostics in `report`. `lambdas.go` adds an expression handler and a want handler for `LambdaExpr`, function types in `resolveType`, and `CallClosure` in `callValue`, `callStmt` and `stmtMember`. `generics.go` and `generic_calls.go` register templates in `genericDecl`, instantiate them with `ast.Clone` from type references and calls, and declare instance classes through Part B's member pipeline. The package `internal/wasbas/prelude` embeds the BASIC sources. Batch 3: C1 to C4 run in order, in parallel with D2 and D3.
**Tech Stack:** Go standard library (`embed`, `strings`, `sort`, `strconv`, `fmt`), module `aurago`; WasBas BASIC for the prelude sources.
**Files:**
- Create `internal/wasbas/prelude/prelude.go`: embeds the prelude sources; `Module`, `Modules()` (C1; C4 adds the collections row).
- Create `internal/wasbas/prelude/vec.bas`: `Vec2`, `Vec3` (C1).
- Create `internal/wasbas/prelude/collections.bas`: `List`, `Map`, `Set`, `Queue`, `Stack` (C4).
- Create `internal/wasbas/prelude/prelude_test.go`: every module compiles clean; inclusion scan (C1, C4).
- Create `internal/wasbas/sema/prelude.go`: inclusion scan, prelude modules, lookup fallbacks, diagnostic filter (C1), WB2301 wrapping (C3), intrinsics (C4).
- Create `internal/wasbas/sema/lambdas.go`: lambdas, function types, closure calls (C2).
- Create `internal/wasbas/sema/generics.go`: templates, generic type references, instances, WB5009 (C3).
- Create `internal/wasbas/sema/generic_calls.go`: explicit and inferred generic function calls, WB2220 (C3).
- Create `internal/wasbas/sema/generics_test.go`: WB5009 depth limit (C3).
- Create `internal/wasbas/testdata/sema/p4a_lambdas.bas`: WB2217, WB2218 expectations (C2).
- Create `internal/wasbas/testdata/sema/p4a_generics.bas`: WB2219, WB2220, WB2301 expectations (C3).
- Modify `internal/wasbas/sema/sema.go`: Part C state; file set; prelude modules in `checkModules`; `report` filter; prelude files in `Result.Files`; instance context in `checkProc`.
- Modify `internal/wasbas/sema/symbols.go`: prelude values in `lookup`; `resolveType` through `specialType`.
- Modify `internal/wasbas/sema/modules.go`: prelude types in `moduleType`.
- Modify `internal/wasbas/sema/index.go`: prelude and instance symbols stay out of the index.
- Modify `internal/wasbas/sema/info.go`: `Info.Lambdas`; the lambda case of `Proc.IRName`.
- Modify `internal/wasbas/sema/calls.go`: closure call statements.
- Modify `internal/wasbas/sema/objects.go`: closure calls in `callValue` and `stmtMember`.
- Modify `internal/wasbas/sema/args.go`: lambdas in `fitsTarget`.
- Modify `internal/wasbas/sema/members.go`: `skipLabelScan`; instances in `declareMembers`.
- Modify `internal/wasbas/sema/classes.go`: instances skipped in `resolveBases`; `checkState` carries the instance.
- Modify `internal/wasbas/sema/pending.go`: the Part C pending cases go; `genericDecl` moves to `generics.go`.
- Modify `internal/wasbas/sema/pending_test.go`: the Part C rows go.
---

## Part 0 change requests

1. **§7.1 prelude test program.** Part 0 says "compiles every prelude module with an empty program". Under P4a-8 an empty program mentions no Public name, so nothing would be included and the test would check nothing.
   - Proposed: "A Go test (Part C) compiles, for every prelude module, a small program that uses its Public names (`prelude_test.go`, map `uses`; Part E adds the `exceptions` entry) and requires zero diagnostics."
2. **Prelude files in the result.** The prelude files are added to the FileSet after the user files and appended to `Result.Files` in file-set order.
   - Evidence: `internal/wasbas/lower/lower.go:92-95` walks `res.Files` in file-set order, and span file indexes must equal IR file indexes. So prelude files cannot be dropped from the result.
   - Prelude template class declarations are left out of `Main.Body`. A program that only mentions a name like `stack` keeps its `Main.Body` and its lowered statements.
   - §7.1 "never appear in diagnostics" is kept for warnings, which are dropped. An error in a prelude file outside an instance is a prelude bug, so it is reported at its prelude position. The §7.1 test pins that there are none.
3. **Lambda parameter and result errors.**
   - P4a-15 allows only ByVal parameters. `ByRef`, `Optional` and `ParamArray` on a lambda parameter are WB4001, with feature "ByRef lambda parameter", "Optional lambda parameter" and "ParamArray lambda parameter", reported at the parameter name.
   - A multi-line `Function` lambda with neither `As` nor a target type is WB2009 with name `Function`, at the keyword (§4.9 names no code).
4. **Shared initializers in generic classes** are WB4001 "Shared initializer in a generic class", at the member name. An instance has no module statement that could run them; a template's `ClassDecl` is skipped by lowering.
5. **WB2301 and WB5009 details (P4a-9).**
   - Warnings inside instances are dropped.
   - An error inside an instance becomes WB2301 at the outermost user instantiation site, with arguments `instance` (that site's instance name) and `message` (the original message). Its `Related` holds the original location (message = original message), then every intermediate instantiation site (message = the instance name there).
   - One WB2301 is kept per site (the first error), using the usual per-position deduplication.
   - WB5009 (limit 16) is reported unwrapped at the outermost user site. That chain then stops instantiating.
6. **Generic functions.**
   - Inside a generic function its own name is not the result variable (P0-18 does not apply); the body uses `Return`.
   - `o.M(Of T)(…)` in an expression is WB4001 "Generic methods". Part A already rejects generic method declarations with WB1031.
7. **`__Equals` operands** (§7.3): both operands are evaluated. The second is converted to the type of the first (ctxConvert) when they differ, so that `__Equals(item, buf(i))` with `T` on both sides always checks.
8. **Closure call statements.** `f(1)` / `f 1` with a function-typed variable, parameter, result or member, and `o.f(1)` with a function-typed field or property, are closure calls. A module-qualified function-typed global as a statement (`Mod.f(1)`) stays WB2004.
9. **Index.** Symbols declared in prelude files and every symbol of a generic instance stay out of the index. Template bodies are never checked, so they get no index entries and no diagnostics until they are instantiated.

**Notes for Parts D and E** (records and hooks they consume):
- **Lambdas** (CR7): `Info.Lambdas[lambda]` is a `*Proc`.
  - It has `Role == RoleLambda`, `Parent` (the enclosing Proc; `Program.Main` at top level), `Params` (ByVal `SymParam`s with `Proc` = the lambda), `Result` (nil for a Sub), `Sig`, `Body` (`LambdaExpr.Body`: nil for a single-line Function) and `Module`/`Owner` of the enclosing code.
  - `Captures` is transitive, in source order of first use. It holds locals, parameters and results of strict ancestors, never globals, statics or Me.
  - `UsesMe` is set when the body or a nested lambda uses `Me`, `MyBase` or an implicit-Me member. `Proc.Me` is the enclosing Me when `UsesMe`, else nil.
  - Lambdas are never in `Program.Procs`.
  - `Info.Types[lambda]` is the `*types.Signature`.
  - `IRName()` is `<Parent.IRName()>$lambda<k>`, k 1-based per Parent in source order. A top-level lambda is `$main$lambda<k>`.
- **Closure calls**: `Info.Calls[node] = Call{Kind: CallClosure, Recv, Args, Defaults, ByRefOut, Result}`. `node` is the CallExpr or the CallStmt.
  - `Recv` is `e.Fun` for `f(1)(2)` / `f(1)`, the name Ident for a statement `f 1`, or, for a statement `o.f 1`, a SelectorExpr built by sema (it is not in the tree, but `Info.Types`/`Members`/`Props` are recorded for it).
- **Intrinsics**: `Info.Calls[node] = Call{Kind: CallIntrinsic, Args, Result}`, where `node` is the CallExpr or CallStmt. They exist only in prelude modules.
- **Generic instances**:
  - A class instance is a `*types.ClassType` named `List(Of Integer)`, with `Module` = the template module's prefix and `TypeArgs` set. It is in `Program.Classes` and `Program.ClassInfo`, with `ClassInfo.Decl` = the cloned `ClassDecl` and no `ClassDecls` entry.
  - Its member Procs are in `Program.Procs` with `Module` = the template module.
  - A function instance is a `RoleModule` Proc named `Pick(Of Integer)`, so its IRName is `Pick(Of Integer)` or `<prefix>.Pick(Of Integer)`. Names may carry `#n` after a spelling clash.
  - Clone spans are the template's positions, and clone statements are not reachable from `Result.Files`.
- **Prelude**:
  - Modules come first in `Program.Modules`, with `Key` `@prelude/<name>`, `Prefix` `@<name>` and `Path` `@prelude/<name>.bas`.
  - Prelude files follow the user files in `Result.Files`.
  - Runtime errors inside prelude code point at prelude lines.
- **Part E** (batch 4):
  - Add `//go:embed exceptions.bas` with `var exceptionsText string`, and the `exceptions` row first in the `return []Module{` list of `prelude/prelude.go`.
  - Add an `"exceptions"` entry to `uses` in `prelude/prelude_test.go`.
  - The scan already includes the exceptions module for `Try`/`Throw`.
  - Names starting with `__` (`__stmt`) are reserved: WB2001 in user code, plain names in prelude code.

### Task C1: Prelude package, vec module and inclusion

**Files:**
- Create: `internal/wasbas/prelude/prelude.go`, `internal/wasbas/prelude/vec.bas`, `internal/wasbas/sema/prelude.go`
- Modify: `internal/wasbas/sema/sema.go`, `internal/wasbas/sema/symbols.go`, `internal/wasbas/sema/modules.go`, `internal/wasbas/sema/index.go`
- Test: `internal/wasbas/prelude/prelude_test.go`

- [ ] **Step 1: Write the failing prelude test**

File: `internal/wasbas/prelude/prelude_test.go`
```go
package prelude_test

import (
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/prelude"
	"aurago/internal/wasbas/sema"
)

// uses holds one small program per prelude module that touches its Public
// names, so that the inclusion scan (P4a-8) selects the module; an empty
// program would include nothing. Part E adds "exceptions".
var uses = map[string]string{
	"vec": "Dim a As Vec2 = Vec2(3, 4)\n" +
		"Dim b As Vec2 = -a + a * 2.0 - 2.0 * a / 2.0\n" +
		"Print a.Length(); a.Normalized().X; a.Dot(b); a = b; a <> b\n" +
		"Dim p As Vec3 = Vec3(1, 2, 3)\n" +
		"Dim q As Vec3 = -p + p * 2.0 - 2.0 * p / 2.0\n" +
		"Print p.Length(); p.Normalized().Z; p.Dot(q); p.Cross(q).X; p = q; p <> q\n",
}

// TestModulesCompile checks every prelude module (Part 0 section 7.1): its
// program compiles without any diagnostic, the module is included under its
// key, and its text declares each of its Public names.
func TestModulesCompile(t *testing.T) {
	for _, m := range prelude.Modules() {
		src, ok := uses[m.Name]
		if !ok {
			t.Errorf("%s: no program in uses", m.Name)
			continue
		}
		if m.Path != "@prelude/"+m.Name+".bas" {
			t.Errorf("%s: path %q", m.Name, m.Path)
		}
		res := sema.CheckSource("main.bas", src, sema.DefaultOptions())
		if len(res.Diags) > 0 {
			t.Errorf("%s: diagnostics:\n%s", m.Name, render(res.Diags))
		}
		if keys := moduleKeys(res); !strings.Contains(keys, "@prelude/"+m.Name) {
			t.Errorf("%s: modules %q", m.Name, keys)
		}
		text := strings.ToLower(m.Text)
		for _, n := range m.Names {
			n = strings.ToLower(n)
			if !strings.Contains(text, "public class "+n) && !strings.Contains(text, "public type "+n) {
				t.Errorf("%s: no Public declaration of %s", m.Name, n)
			}
		}
	}
}

// TestInclusionScan checks the inclusion rule (P4a-8): the accessor keywords
// Get and Set are no mention (Part B change request 5), a Public name is.
func TestInclusionScan(t *testing.T) {
	cases := []struct{ src, keys string }{
		{"Class Box\n    Private v As Integer\n    Property Value As Integer\n        Get\n            Return v\n        End Get\n" +
			"        Set(x As Integer)\n            v = x\n        End Set\n    End Property\nEnd Class\n" +
			"Dim b As Box = New Box()\nb.Value = 2\nPrint b.Value\n", "main"},
		{"Dim v As Vec2 = Vec2(1, 2)\nPrint v.X\n", "@prelude/vec main"},
	}
	for _, tc := range cases {
		res := sema.CheckSource("main.bas", tc.src, sema.DefaultOptions())
		if diag.HasErrors(res.Diags) {
			t.Errorf("%q: errors:\n%s", tc.src, render(res.Diags))
		}
		if got := moduleKeys(res); got != tc.keys {
			t.Errorf("%q: modules %q, want %q", tc.src, got, tc.keys)
		}
	}
}

func moduleKeys(res *sema.Result) string {
	keys := make([]string, len(res.Program.Modules))
	for i, m := range res.Program.Modules {
		keys[i] = m.Key
	}
	return strings.Join(keys, " ")
}

func render(ds []diag.Diagnostic) string {
	var b strings.Builder
	for _, d := range ds {
		fmt.Fprintf(&b, "%s %d:%d %s\n", d.Code, d.Span.Start.Line, d.Span.Start.Col, d.Message)
	}
	return b.String()
}
```

- [ ] **Step 2: Run the test to see it fail**

```bash
go test ./internal/wasbas/prelude/ -count=1
```
Expected: FAIL. The build fails because package `aurago/internal/wasbas/prelude` has no non-test Go files.

- [ ] **Step 3: Create the prelude package and the vec module**

File: `internal/wasbas/prelude/prelude.go`
```go
// Package prelude holds the WasBas prelude modules (Part 0 section 7): BASIC
// sources that sema compiles as extra modules when a program mentions one of
// their Public names (P4a-8).
package prelude

import _ "embed"

// Module is one prelude source file: Name ("collections", "vec",
// "exceptions"), Path ("@prelude/<name>.bas"), Text (the BASIC source) and
// Names (its Public names, for the inclusion scan, P4a-8).
type Module struct {
	Name  string
	Path  string
	Text  string
	Names []string
}

//go:embed vec.bas
var vecText string

// Modules returns the prelude modules in their fixed order (exceptions,
// collections, vec). Every call returns a fresh slice.
func Modules() []Module {
	return []Module{
		{Name: "vec", Path: "@prelude/vec.bas", Text: vecText, Names: []string{"Vec2", "Vec3"}},
	}
}
```

File: `internal/wasbas/prelude/vec.bas`
```basic
' vec.bas: 2D and 3D vectors of the prelude (Part 0 section 7.2)
Public Type Vec2
    X As Double
    Y As Double
    Sub New(x As Double, y As Double)
        Me.X = x
        Me.Y = y
    End Sub
    Function Length() As Double
        Return Sqr(X * X + Y * Y)
    End Function
    Function Normalized() As Vec2
        Dim n As Double = Length()
        If n = 0 Then Return Vec2(0, 0)
        Return Vec2(X / n, Y / n)
    End Function
    Function Dot(o As Vec2) As Double
        Return X * o.X + Y * o.Y
    End Function
    Operator +(a As Vec2, b As Vec2) As Vec2
        Return Vec2(a.X + b.X, a.Y + b.Y)
    End Operator
    Operator -(a As Vec2, b As Vec2) As Vec2
        Return Vec2(a.X - b.X, a.Y - b.Y)
    End Operator
    Operator -(a As Vec2) As Vec2
        Return Vec2(-a.X, -a.Y)
    End Operator
    Operator *(a As Vec2, s As Double) As Vec2
        Return Vec2(a.X * s, a.Y * s)
    End Operator
    Operator *(s As Double, a As Vec2) As Vec2
        Return Vec2(a.X * s, a.Y * s)
    End Operator
    Operator /(a As Vec2, s As Double) As Vec2
        Return Vec2(a.X / s, a.Y / s)
    End Operator
    Operator =(a As Vec2, b As Vec2) As Boolean
        Return a.X = b.X AndAlso a.Y = b.Y
    End Operator
    Operator <>(a As Vec2, b As Vec2) As Boolean
        Return a.X <> b.X OrElse a.Y <> b.Y
    End Operator
End Type

Public Type Vec3
    X As Double
    Y As Double
    Z As Double
    Sub New(x As Double, y As Double, z As Double)
        Me.X = x
        Me.Y = y
        Me.Z = z
    End Sub
    Function Length() As Double
        Return Sqr(X * X + Y * Y + Z * Z)
    End Function
    Function Normalized() As Vec3
        Dim n As Double = Length()
        If n = 0 Then Return Vec3(0, 0, 0)
        Return Vec3(X / n, Y / n, Z / n)
    End Function
    Function Dot(o As Vec3) As Double
        Return X * o.X + Y * o.Y + Z * o.Z
    End Function
    Function Cross(o As Vec3) As Vec3
        Return Vec3(Y * o.Z - Z * o.Y, Z * o.X - X * o.Z, X * o.Y - Y * o.X)
    End Function
    Operator +(a As Vec3, b As Vec3) As Vec3
        Return Vec3(a.X + b.X, a.Y + b.Y, a.Z + b.Z)
    End Operator
    Operator -(a As Vec3, b As Vec3) As Vec3
        Return Vec3(a.X - b.X, a.Y - b.Y, a.Z - b.Z)
    End Operator
    Operator -(a As Vec3) As Vec3
        Return Vec3(-a.X, -a.Y, -a.Z)
    End Operator
    Operator *(a As Vec3, s As Double) As Vec3
        Return Vec3(a.X * s, a.Y * s, a.Z * s)
    End Operator
    Operator *(s As Double, a As Vec3) As Vec3
        Return Vec3(a.X * s, a.Y * s, a.Z * s)
    End Operator
    Operator /(a As Vec3, s As Double) As Vec3
        Return Vec3(a.X / s, a.Y / s, a.Z / s)
    End Operator
    Operator =(a As Vec3, b As Vec3) As Boolean
        Return a.X = b.X AndAlso a.Y = b.Y AndAlso a.Z = b.Z
    End Operator
    Operator <>(a As Vec3, b As Vec3) As Boolean
        Return a.X <> b.X OrElse a.Y <> b.Y OrElse a.Z <> b.Z
    End Operator
End Type
```

- [ ] **Step 4: Impact analysis of the sema functions this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "check" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "report" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkModules" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "lookup" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "moduleType" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "buildIndex" --direction upstream --repo .
```
Expected: a risk level and a caller list for each symbol.
- HIGH/CRITICAL: stop and report the callers.
- UNKNOWN, or a name that resolves to a symbol outside `internal/wasbas/sema` (`check`, `report` and `lookup` are common names): confirm the callers with `git grep -n "c.report(\|checkModules(\|c.lookup(\|moduleType(\|buildIndex(\|check(ctx" -- internal/wasbas/sema` and go on.

Every edit is additive. A program that mentions no prelude name never reaches the new branches: no prelude module is parsed, `preludeIDs` stays empty and the fallbacks find nothing.

- [ ] **Step 5: Write the sema prelude file**

File: `internal/wasbas/sema/prelude.go`
```go
package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/prelude"
	"aurago/internal/wasbas/source"
)

// The prelude (Part 0 P4a-8 and section 7). A prelude module is compiled when
// a user module mentions one of its Public names as an identifier (in any
// case); the exceptions module also when the program uses Try or Throw.
// Prelude modules come ahead of the user modules, with key "@prelude/<name>"
// and IR prefix "@<name>". Their Public declarations are found after the
// scopes, the module globals and the imports and before the builtins, so a
// user declaration of the same name wins. Prelude files stay out of the index;
// inside them only errors (a prelude bug) are reported.

// preludeKey starts the key of every prelude module.
const preludeKey = "@prelude/"

// preludeState is the prelude part of the checker.
type preludeState struct {
	fs           *source.FileSet
	preludeMods  []*Module
	preludeFiles []*ast.File
	preludeIDs   map[int]bool
}

// isPrelude reports whether m is a prelude module.
func (m *Module) isPrelude() bool { return m != nil && strings.HasPrefix(m.Key, preludeKey) }

// preludeModules scans the user files and returns the prelude modules they
// need, parsed, in prelude.Modules order. A needed prelude module that
// mentions another one pulls it in too. Names that start with "__" are
// reserved for the prelude: WB2001 in user code.
func (c *checker) preludeModules(files []*ast.File) []*Module {
	idents, exc := c.scanIdents(files, true)
	if c.fs == nil {
		return nil
	}
	all := prelude.Modules()
	parsed := make([]*ast.File, len(all))
	for changed := true; changed; {
		changed = false
		for i, pm := range all {
			if parsed[i] != nil || !mentions(pm, idents, exc) {
				continue
			}
			f, ds := parser.ParseFile(c.fs.Add(pm.Path, pm.Text))
			for _, d := range ds {
				if d.Severity == diag.Error {
					c.diags = append(c.diags, d)
				}
			}
			parsed[i] = f
			if c.preludeIDs == nil {
				c.preludeIDs = map[int]bool{}
			}
			c.preludeIDs[f.Source.ID] = true
			c.preludeFiles = append(c.preludeFiles, f)
			own, _ := c.scanIdents([]*ast.File{f}, false)
			for k := range own {
				idents[k] = true
			}
			changed = true
		}
	}
	for i, pm := range all {
		f := parsed[i]
		if f == nil {
			continue
		}
		m := &Module{Name: pm.Name, Key: preludeKey + pm.Name, Prefix: "@" + pm.Name, Path: pm.Path, File: f}
		m.global = newScope(nil, f.S)
		m.types = map[string]*Symbol{}
		m.body = c.preludeBody(m)
		c.preludeMods = append(c.preludeMods, m)
	}
	return c.preludeMods
}

// preludeBody is the module body of prelude module m without its generic
// class templates, so a program that only mentions a template name keeps its
// Main.Body unchanged.
func (c *checker) preludeBody(m *Module) []ast.Stmt {
	var body []ast.Stmt
	for _, s := range c.moduleBody(m) {
		if d, ok := s.(*ast.ClassDecl); ok && len(d.TypeParams) > 0 {
			continue
		}
		body = append(body, s)
	}
	return body
}

// scanIdents collects the case-folded identifiers of files and reports whether
// they use Try or Throw. In user files (user set) a name that starts with "__"
// is WB2001.
func (c *checker) scanIdents(files []*ast.File, user bool) (map[string]bool, bool) {
	idents := map[string]bool{}
	exc := false
	for _, f := range files {
		ast.Inspect(f, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.Ident:
				idents[fold(n.Name)] = true
				if user && strings.HasPrefix(n.Name, "__") {
					c.report("WB2001", n.S, "name", n.Name)
				}
			case *ast.TryStmt, *ast.ThrowStmt:
				exc = true
			}
			return true
		})
	}
	return idents, exc
}

// mentions reports whether prelude module pm is needed: one of its Public
// names is among idents, or it is the exceptions module and exc is set.
func mentions(pm prelude.Module, idents map[string]bool, exc bool) bool {
	if exc && pm.Name == "exceptions" {
		return true
	}
	for _, n := range pm.Names {
		if idents[fold(n)] {
			return true
		}
	}
	return false
}

// preludeSym finds a Public value declaration (procedure, variable or
// constant) of a prelude module other than the current one.
func (c *checker) preludeSym(key string) *Symbol {
	for _, m := range c.preludeMods {
		if m == c.cur {
			continue
		}
		if s := m.global.syms[key]; s != nil && s.Public && s.Module == m {
			return s
		}
	}
	return nil
}

// preludeType finds a Public type of a prelude module other than the current
// one.
func (c *checker) preludeType(key string) *Symbol {
	for _, m := range c.preludeMods {
		if m == c.cur {
			continue
		}
		if s := m.types[key]; s != nil && s.Public {
			return s
		}
	}
	return nil
}

// redirect filters a diagnostic before report records it; true drops it.
// Inside a prelude file only errors stay.
func (c *checker) redirect(code diag.Code, span source.Span, kv []string) bool {
	if !c.preludeIDs[span.Start.File] {
		return false
	}
	e, _ := diag.Lookup(code)
	return e.Severity != diag.Error
}

// hiddenSym reports the symbols that stay out of the index: those declared in
// a prelude file.
func (c *checker) hiddenSym(sym *Symbol) bool {
	return c.preludeIDs[sym.Decl.Start.File]
}

// withPrelude returns the user files followed by the parsed prelude files,
// which is file-set order.
func (c *checker) withPrelude(files []*ast.File) []*ast.File {
	if len(c.preludeFiles) == 0 {
		return files
	}
	out := make([]*ast.File, 0, len(files)+len(c.preludeFiles))
	out = append(out, files...)
	return append(out, c.preludeFiles...)
}
```

- [ ] **Step 6: Wire the prelude into the checker**

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	enumOf      map[*types.EnumType]*enumDecl
}
```
New:
```go
	enumOf      map[*types.EnumType]*enumDecl

	// Part C state: the prelude (prelude.go), lambdas (lambdas.go) and
	// generic instances (generics.go).
	preludeState
}
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
// check is Check under ctx; a check that stopped early reports WB5006.
```
New:
```go
// check is Check under ctx; a check that stopped early reports WB5006. The
// prelude files it parsed follow the user files in Result.Files (file-set
// order).
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	c := newChecker(opts)
	c.ctx = ctx
```
New:
```go
	c := newChecker(opts)
	c.ctx = ctx
	c.fs = fs
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	return &Result{FileSet: fs, Files: files, Info: c.info, Program: c.prog, Index: buildIndex(c), Diags: c.diags}
```
New:
```go
	return &Result{FileSet: fs, Files: c.withPrelude(files), Info: c.info, Program: c.prog, Index: buildIndex(c), Diags: c.diags}
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	mods := c.buildModules(files)
	entry := mods[len(mods)-1]
```
New:
```go
	mods := c.buildModules(files)
	mods = append(c.preludeModules(files), mods...)
	entry := mods[len(mods)-1]
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
// report records a catalog diagnostic once per (code, position).
func (c *checker) report(code diag.Code, span source.Span, kv ...string) {
```
New:
```go
// report records a catalog diagnostic once per (code, position). Diagnostics
// inside prelude files and generic instances pass redirect first.
func (c *checker) report(code diag.Code, span source.Span, kv ...string) {
	if c.redirect(code, span, kv) {
		return
	}
```

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
	if b := builtins.Lookup(name); b != nil && b.Kind != builtins.SpecialKind {
		return c.builtinSymbol(b)
	}
	return nil
}
```
New:
```go
	if sym := c.preludeSym(key); sym != nil {
		return sym
	}
	if b := builtins.Lookup(name); b != nil && b.Kind != builtins.SpecialKind {
		return c.builtinSymbol(b)
	}
	return nil
}
```

Edit: `internal/wasbas/sema/modules.go`
Old:
```go
	if len(from) > 1 {
		c.report("WB2119", tr.Name.S, "name", tr.Name.Name, "modules", moduleNames(from))
	}
	return sym, false
}
```
New:
```go
	if len(from) > 1 {
		c.report("WB2119", tr.Name.S, "name", tr.Name.Name, "modules", moduleNames(from))
	}
	if sym == nil {
		sym = c.preludeType(key)
	}
	return sym, false
}
```

Edit: `internal/wasbas/sema/index.go`
Old:
```go
		kind := indexKind(sym)
		if kind == "" || !sym.Decl.IsValid() {
```
New:
```go
		kind := indexKind(sym)
		if kind == "" || !sym.Decl.IsValid() || c.hiddenSym(sym) {
```

The `lookup` doc comment already says "then among the builtins". The prelude sits between the imports and the builtins, as Part 0 P4a-8 orders them.

- [ ] **Step 7: Run the prelude and sema tests**

```bash
go test ./internal/wasbas/prelude/ ./internal/wasbas/sema/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/prelude` and `ok  	aurago/internal/wasbas/sema`.
- `TestModulesCompile/vec` reports no diagnostics.
- `TestInclusionScan` gives `main` and `@prelude/vec main`.
- The existing sema tests (TestModules, TestIndex, TestExpect, TestCoverage, TestPendingFeatures) are unchanged, because none of their programs mentions `Vec2` or `Vec3`.

- [ ] **Step 8: Format and vet**

```bash
gofmt -l internal/wasbas/prelude internal/wasbas/sema
```
Expected: no output.

```bash
go vet ./internal/wasbas/prelude/ ./internal/wasbas/sema/
```
Expected: no output.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): prelude modules, inclusion scan and Vec2/Vec3" -- internal/wasbas/prelude/prelude.go internal/wasbas/prelude/vec.bas internal/wasbas/prelude/prelude_test.go internal/wasbas/sema/prelude.go internal/wasbas/sema/sema.go internal/wasbas/sema/symbols.go internal/wasbas/sema/modules.go internal/wasbas/sema/index.go
```
Expected: detect-changes lists only the touched sema symbols (`check`, `report`, `checkModules`, `lookup`, `moduleType`, `buildIndex`) and the new files; it is not `partial`/`truncated` (re-run it if it is). The commit script prints the new commit hash.

**D5 record check (no change request).** I checked Task D5's "Records used" list against C2. Every record is provided the way D5 reads it:
- **`Info.Lambdas`** maps each lambda to a Proc with:
  - `Role == RoleLambda`, `Parent` and `UsesMe`;
  - transitive `Captures`;
  - ByVal `Params` (SymParam, `Proc` = the lambda);
  - `Result`: nil for a Sub; a single-line Function also gets a result symbol, typed by its expression;
  - `Sig`;
  - `IRName()` = `<Parent.IRName()>$lambda<k>`, with `$main` for a top-level lambda.
- **`Proc.Me`** is the enclosing Me exactly when `UsesMe`, else nil, which matches D5's `UsesMe || Me != nil`. Me is never in `Captures`. Lambdas are not in `Program.Procs`. `Proc.Owner` stays nil for lambdas.
- **Symbols**: `Symbol.Captured` is set, and `Symbol.Proc` is the owning procedure. Lambda statics are in `Program.Statics` (declareVar).
- **Function values** are `*types.Signature`. `Nothing` → function type is Part B's existing conversion (`Widens` Nothing → any valid type), recorded in `Info.Convert`.
- **`CallClosure`**: `Recv` is the function-value expression, `Args` are in parameter order, and there are no Optional or ParamArray parameters (function types and lambdas never have them).
  - For the statement `o.f args`, `Recv` is a SelectorExpr that sema builds; it is not in the tree. Its `Info.Members`/`Props`/`Fields`/`Types` entries are recorded, so lowering it "through fs.object" works like any other expression.
- **Generic instances**: lambdas there are clones (C3) whose Parent is the instance procedure. Template lambdas are never checked, so `Info.Lambdas` holds no template lambdas.

### Task C2: Lambdas, function types and closure calls

**Files:**
- Create: `internal/wasbas/sema/lambdas.go`
- Modify: `internal/wasbas/sema/sema.go`, `internal/wasbas/sema/symbols.go`, `internal/wasbas/sema/info.go`, `internal/wasbas/sema/calls.go`, `internal/wasbas/sema/objects.go`, `internal/wasbas/sema/args.go`, `internal/wasbas/sema/members.go`, `internal/wasbas/sema/pending.go`, `internal/wasbas/sema/pending_test.go`
- Test: `internal/wasbas/testdata/sema/p4a_lambdas.bas`

- [ ] **Step 1: Write the failing expectation program**

File: `internal/wasbas/testdata/sema/p4a_lambdas.bas`
```basic
' p4a_lambdas: lambdas, function types, closure calls and captures (Part C, task C2)
Dim twice As Function(Integer) As Integer = Function(x) x * 2
Dim greet As Sub(String) = Sub(s) Print s
Dim add = Function(a As Integer, b As Integer) a + b
Print twice(21); add(1, 2)
greet("hi")
greet "ho"
Dim bad = Function(x) x * 2 ' expect: WB2217 @8:20
Sub Apply(ByRef n As Integer, ByVal m As Integer)
    Dim f As Function(Integer) As Integer = Function(k) k + n ' expect: WB2218 @10:61
    Dim h As Function(Integer) As Integer = Function(k) k + m
    Print f(1); h(2)
End Sub
Function MakeCounter() As Function() As Integer
    Dim count As Integer = 0
    Return Function() As Integer
               count = count + 1
               Return count
           End Function
End Function
Dim tick As Function() As Integer = MakeCounter()
Print tick(); tick()
Class Button
    Public OnClick As Sub(Integer)
    Sub Press()
        OnClick(1)
        Me.OnClick(2)
    End Sub
End Class
Dim b As New Button()
b.OnClick = Sub(n) Print n * 10
b.Press()
b.OnClick(3)
Sub Nest(k As Integer)
    Dim outer As Function(Integer) As Integer = Function(a) twice(a) + k
    Dim run As Sub() = Sub()
                           Dim inner As Function() As Integer = Function() k + 1
                           Print outer(inner())
                       End Sub
    run()
End Sub
Nest 5
Class Clock
    Private ticks As Integer
    Function Ticker() As Function() As Integer
        Return Function() ticks + 1
    End Function
End Class
```

What the program pins:
- line 8: an untyped parameter without a target is WB2217 at the parameter;
- line 10: an enclosing ByRef parameter is WB2218 at its use in the lambda;
- every other line is clean. They cover target typing (`Dim`, assignment, `Return`), the natural type of a typed lambda, closure calls in expressions and as statements (`greet("hi")`, `greet "ho"`, `run()`, `OnClick(1)`, `Me.OnClick(2)`, `b.OnClick(3)`), a multi-line Function and a multi-line Sub, nested capture (`k` through `run` into `inner`), and implicit Me inside a lambda (`ticks`).

- [ ] **Step 2: Run it to see it fail**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect)' -count=1
```
Expected: FAIL in `TestExpect/p4a_lambdas.bas`. The function-typed declarations give WB4001 "Function types" and the lambdas give WB4001 "Lambda". `WB2217 @8:20` and `WB2218 @10:61` are missing.

- [ ] **Step 3: Impact analysis of the functions this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "resolveType" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "callStmt" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "callValue" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "stmtMember" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "fitsTarget" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "IRName" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "skipLabelScan" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "pendingExpr" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "pendingTypeRef" --direction upstream --repo .
```
Expected: a risk level and a caller list for each symbol.
- HIGH/CRITICAL: stop and report the callers.
- UNKNOWN, or names that the index does not have yet (the Part B functions) or that resolve elsewhere (`IRName` exists in `types` too): confirm with `git grep -n "resolveType(\|callStmt(\|callValue(\|stmtMember(\|fitsTarget(\|IRName()\|skipLabelScan(\|pendingExpr\|pendingTypeRef(" -- internal/wasbas` and go on.

All edits only add branches for lambdas, function types and function values, which no existing program contains. `Proc.IRName` gets a new first case for `RoleLambda` only.

- [ ] **Step 4: Write the lambda checker**

File: `internal/wasbas/sema/lambdas.go`
```go
package sema

import (
	"sort"
	"strconv"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Lambdas and function values (Part 0 P4a-15, P4a-16 and section 4.9). A
// lambda is checked where it appears, as a procedure of its own (RoleLambda)
// whose scope sits inside the enclosing one. A fitting function type from the
// context types the parameters without "As" and the result. Function types
// are structural signatures; calling a function value is a CallClosure.

func init() {
	exprHandlers = append([]func(*checker, ast.Expr) (types.Type, bool){(*checker).lambdaExpr}, exprHandlers...)
	stmtHandlers = append([]func(*checker, ast.Stmt) bool{(*checker).markStmtCall}, stmtHandlers...)
	wantHandlers = append(wantHandlers, (*checker).lambdaWant)
	finishers = append(finishers, (*checker).numberLambdas)
}

// lambdaState is the lambda part of the checker: stmtCalls marks the call
// expressions of ExprStmts (their result is discarded), lambdaTypes the
// lambdas already checked, with their type (nil after an error).
type lambdaState struct {
	stmtCalls   map[ast.Expr]bool
	lambdaTypes map[*ast.LambdaExpr]types.Type
}

// markStmtCall remembers the call expression of an ExprStmt for closureCall,
// because objectExpr clears c.stmtCall before a function value is called. It
// never claims the statement.
func (c *checker) markStmtCall(s ast.Stmt) bool {
	if es, ok := s.(*ast.ExprStmt); ok && es.X != nil {
		if c.stmtCalls == nil {
			c.stmtCalls = map[ast.Expr]bool{}
		}
		c.stmtCalls[es.X] = true
	}
	return false
}

func (c *checker) lambdaExpr(e ast.Expr) (types.Type, bool) {
	l, ok := e.(*ast.LambdaExpr)
	if !ok {
		return nil, false
	}
	return c.lambda(l, nil), true
}

func (c *checker) lambdaWant(e ast.Expr, want types.Type) (types.Type, bool) {
	l, ok := e.(*ast.LambdaExpr)
	if !ok {
		return nil, false
	}
	sig, _ := want.(*types.Signature)
	return c.lambda(l, sig), true
}

// lambdaFits reports whether a lambda can take its types from sig: as many
// parameters, and a Sub for a Sub lambda, a Function for a Function lambda.
func lambdaFits(l *ast.LambdaExpr, sig *types.Signature) bool {
	if sig == nil || len(sig.Params) != len(l.Params) {
		return false
	}
	isSub := sig.Result == nil || sig.Result.Kind() == types.Void
	return isSub == l.Sub
}

// lambda checks lambda l against target (nil when the context gives no
// function type, or one that does not fit) and returns its signature, or nil
// after an error. Each lambda is checked once and recorded in Info.Lambdas.
func (c *checker) lambda(l *ast.LambdaExpr, target *types.Signature) types.Type {
	if t, done := c.lambdaTypes[l]; done {
		return t
	}
	if target != nil && !lambdaFits(l, target) {
		target = nil
	}
	st, stmtCall, compound := c.save(), c.stmtCall, c.compound
	c.stmtCall, c.compound = false, false
	n := len("Function")
	if l.Sub {
		n = len("Sub")
	}
	at := keywordSpan(l.S, n)
	p := &Proc{Role: RoleLambda, Parent: c.proc, Module: c.cur, Me: c.proc.Me, Name: "$lambda", Body: l.Body,
		Labels: map[string]*ast.LabelStmt{}}
	p.Decl = &ast.ProcDecl{Base: l.Base, Function: !l.Sub, Name: &ast.Ident{Base: ast.Base{S: at}, Name: p.Name},
		Params: l.Params, Result: l.Result, Body: l.Body}
	p.Sig = &types.Signature{Result: types.TVoid}
	c.proc = p
	c.openScope(l.S)
	c.procScope = c.scope
	ok := true
	for i, prm := range l.Params {
		if prm == nil || prm.Name == nil {
			ok = false
			continue
		}
		var want types.Type
		if target != nil {
			want = target.Params[i].Type
		}
		tp, good := c.lambdaParam(p, prm, want)
		ok = ok && good
		p.Sig.Params = append(p.Sig.Params, tp)
	}
	if !c.lambdaResult(l, p, target, at) {
		ok = false
	}
	if l.Body != nil {
		c.collectLabels(p, l.Body, l.S)
		c.stmts(l.Body)
	}
	c.restore(st)
	c.stmtCall, c.compound = stmtCall, compound
	c.captures(l, p)
	if !p.UsesMe {
		p.Me = nil
	}
	c.info.Lambdas[l] = p
	var t types.Type
	if ok {
		t = p.Sig
	}
	if c.lambdaTypes == nil {
		c.lambdaTypes = map[*ast.LambdaExpr]types.Type{}
	}
	c.lambdaTypes[l] = t
	return t
}

// lambdaParam declares parameter prm of lambda p in the lambda scope. Its type
// is "As T", else want (the target's parameter type), else WB2217. Lambda
// parameters are ByVal only: ByRef, Optional and ParamArray are WB4001.
func (c *checker) lambdaParam(p *Proc, prm *ast.Param, want types.Type) (*types.Param, bool) {
	ok := true
	feature := ""
	switch {
	case prm.Mode == ast.ModeByRef:
		feature = "ByRef lambda parameter"
	case prm.Optional:
		feature = "Optional lambda parameter"
	case prm.ParamArray:
		feature = "ParamArray lambda parameter"
	}
	if feature != "" {
		c.unsupported(prm.Name.S, feature)
		ok = false
	}
	var t types.Type = types.TInvalid
	switch {
	case prm.Type != nil:
		if rt := c.resolveType(prm.Type); rt != nil {
			t = rt
			if prm.Array {
				t = types.TInvalid
				if at := c.arrayOf(rt, prm.Rank, prm.Type.S); at != nil {
					t = at
				}
			}
		}
	case want != nil:
		t = want
	default:
		c.report("WB2217", prm.Name.S, "name", prm.Name.Name)
	}
	if bad(t) {
		ok = false
	}
	_, isArray := t.(*types.ArrayType)
	tp := &types.Param{Name: prm.Name.Name, Type: t, Array: isArray}
	ps := c.newSymbol(SymParam, prm.Name.Name, valid(t))
	ps.Storage = StorageParam
	ps.Dynamic = isArray
	ps.Proc = p
	ps.Param = tp
	ps.ParamIndex = len(p.Params)
	c.declare(prm.Name, ps)
	p.Params = append(p.Params, ps)
	return tp, ok
}

// lambdaResult gives lambda p its result. A Sub has none. A multi-line
// Function takes "As T", else the target's result; without either it is
// WB2009 (name "Function") at the keyword. A single-line Function's expression
// is checked here: its type is the result, converted to the target's result
// when there is a target. It returns false after an error.
func (c *checker) lambdaResult(l *ast.LambdaExpr, p *Proc, target *types.Signature, at source.Span) bool {
	if l.Sub {
		return true
	}
	var want types.Type
	if target != nil {
		want = target.Result
	}
	var rt types.Type = types.TInvalid
	if l.Expr == nil {
		switch {
		case l.Result != nil:
			if t := c.resolveType(l.Result); t != nil {
				rt = t
			}
		case want != nil:
			rt = want
		default:
			c.report("WB2009", at, "name", "Function")
		}
	} else {
		t := c.exprWant(l.Expr, want)
		switch {
		case t == nil:
		case want != nil:
			if c.coerce(l.Expr, t, want, ctxConvert) {
				rt = want
			}
		case t.Kind() == types.Void, t.Kind() == types.Nothing:
			c.report("WB2009", at, "name", "Function")
		default:
			rt = t
		}
	}
	p.Sig.Result = rt
	rs := c.newSymbol(SymResult, p.Name, valid(rt))
	rs.Storage = StorageLocal
	rs.Scope = l.S
	rs.Proc = p
	p.Result = rs
	return !bad(rt)
}

// captures fills the capture records of lambda p (P4a-15). Every local,
// parameter or result of an enclosing procedure that l uses is captured,
// nested lambdas included, so Captures is transitive. Globals and statics are
// not captured. Me, MyBase and implicit-Me members set UsesMe.
func (c *checker) captures(l *ast.LambdaExpr, p *Proc) {
	ast.Inspect(l, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.Ident:
			c.capture(p, n)
		case *ast.MeExpr, *ast.MyBaseExpr:
			p.UsesMe = true
		}
		if c.usesMe(n) {
			p.UsesMe = true
		}
		return true
	})
}

// capture records the symbol that id uses if lambda p captures it. An
// enclosing ByRef parameter cannot be captured (WB2218).
func (c *checker) capture(p *Proc, id *ast.Ident) {
	sym := c.info.Uses[id]
	if sym == nil || sym.Proc == nil || sym.Proc == p {
		return
	}
	switch sym.Kind {
	case SymVar, SymParam, SymResult:
	default:
		return
	}
	if sym.Storage == StorageGlobal || sym.Storage == StorageStatic || sym == sym.Proc.Me || !encloses(sym.Proc, p) {
		return
	}
	if sym.Param != nil && sym.Param.ByRef {
		c.report("WB2218", id.S, "name", id.Name)
		return
	}
	sym.Captured = true
	for _, s := range p.Captures {
		if s == sym {
			return
		}
	}
	p.Captures = append(p.Captures, sym)
}

// encloses reports whether q is a strict ancestor of lambda p.
func encloses(q, p *Proc) bool {
	for x := p.Parent; x != nil; x = x.Parent {
		if x == q {
			return true
		}
	}
	return false
}

// usesMe reports whether node n reads the current Me: an implicit-Me call,
// member or property access, or a closure call through such a value.
func (c *checker) usesMe(n ast.Node) bool {
	if call := c.info.Calls[n]; call != nil {
		if call.ImplicitMe || (call.Kind == CallClosure && call.Recv != nil && c.usesMe(call.Recv)) {
			return true
		}
	}
	x, isExpr := n.(ast.Expr)
	if !isExpr {
		return false
	}
	if ref := c.info.Members[x]; ref != nil && ref.Me {
		return true
	}
	if pr := c.info.Props[x]; pr != nil {
		return (pr.Get != nil && pr.Get.ImplicitMe) || (pr.Set != nil && pr.Set.ImplicitMe)
	}
	return false
}

// numberLambdas names every lambda "$lambda<k>": k counts the lambdas of one
// parent procedure from 1 in source order (Proc.IRName adds the parent).
func (c *checker) numberLambdas() {
	byParent := map[*Proc][]*Proc{}
	for _, p := range c.info.Lambdas {
		byParent[p.Parent] = append(byParent[p.Parent], p)
	}
	for _, list := range byParent {
		sort.Slice(list, func(i, j int) bool {
			a, b := list[i].Decl.S.Start, list[j].Decl.S.Start
			if a.File != b.File {
				return a.File < b.File
			}
			return a.Offset < b.Offset
		})
		for k, p := range list {
			p.Name = "$lambda" + strconv.Itoa(k+1)
		}
	}
}

// funcType resolves "Function(T1, ...) As R" or "Sub(T1, ...)" to a
// structural signature (P4a-16) with ByVal, unnamed parameters; nil after an
// error.
func (c *checker) funcType(ft *ast.FuncTypeRef) types.Type {
	sig := &types.Signature{Result: types.TVoid}
	ok := true
	for _, ptr := range ft.Params {
		t := c.resolveType(ptr)
		if t == nil {
			ok = false
			continue
		}
		_, isArray := t.(*types.ArrayType)
		sig.Params = append(sig.Params, &types.Param{Type: t, Array: isArray})
	}
	if !ft.Sub {
		if t := c.resolveType(ft.Result); t != nil {
			sig.Result = t
		} else {
			ok = false
		}
	}
	if !ok {
		return nil
	}
	return sig
}

// closureCall binds the call e of a function value of type sig (CallClosure,
// Recv = e.Fun). Calling a Sub value inside an expression is WB2005; the
// outermost call of an ExprStmt may be a Sub.
func (c *checker) closureCall(e *ast.CallExpr, sig *types.Signature) (types.Type, bool) {
	name := &ast.Ident{Base: ast.Base{S: nameSpan(e.Fun)}, Name: exprName(e.Fun)}
	res := c.bindCall(name, []candidate{{sig: sig}}, e.Args)
	if res == nil {
		return nil, true
	}
	res.Kind, res.Recv = CallClosure, e.Fun
	c.info.Calls[e] = res
	if res.Result.Kind() == types.Void && !c.stmtCalls[e] {
		c.report("WB2005", name.S, "name", name.Name)
		return nil, true
	}
	return res.Result, true
}

// closureStmt checks "f args" and "f(args)" for a variable, parameter or
// result f of function type (CallClosure, Recv = the name). It returns false
// for any other symbol.
func (c *checker) closureStmt(s *ast.CallStmt, sym *Symbol) bool {
	switch sym.Kind {
	case SymVar, SymParam, SymResult:
	default:
		return false
	}
	if _, ok := sym.Type.(*types.Signature); !ok {
		return false
	}
	sig, ok := c.expr(s.Name).(*types.Signature)
	if !ok {
		c.exprs(s.Args)
		return true
	}
	res := c.bindCall(s.Name, []candidate{{sig: sig}}, s.Args)
	if res == nil {
		return true
	}
	res.Kind, res.Recv = CallClosure, s.Name
	c.info.Calls[s] = res
	return true
}

// closureMember checks a statement call of a field or property f of function
// type: "o.f args" (Recv is a SelectorExpr built for the statement) or "f args"
// inside a member (Recv is the name, read through the implicit Me). The value
// is read like any member, then called. It returns false for other members.
func (c *checker) closureMember(node ast.Node, sel *ast.Ident, r recvInfo, m *types.Member, args []ast.Expr) bool {
	if _, ok := m.Type.(*types.Signature); !ok || (m.Kind != types.MemberField && m.Kind != types.MemberProperty) {
		return false
	}
	var fn ast.Expr = sel
	if cs, ok := node.(*ast.CallStmt); ok && cs.Qual != nil {
		fn = &ast.SelectorExpr{Base: ast.Base{S: source.Span{Start: cs.Qual.S.Start, End: sel.S.End}}, X: cs.Qual, Sel: sel}
	}
	sig, ok := c.record(fn, c.memberUse(fn, sel, r, nil, true)).(*types.Signature)
	if !ok {
		c.exprs(args)
		return true
	}
	res := c.bindCall(sel, []candidate{{sig: sig}}, args)
	if res == nil {
		return true
	}
	res.Kind, res.Recv = CallClosure, fn
	c.info.Calls[node] = res
	return true
}
```

- [ ] **Step 5: Wire lambdas, function types and closure calls into sema**

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	preludeState
}
```
New:
```go
	preludeState
	lambdaState
}
```

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
// resolveType resolves a TypeRef to a basic type, a TYPE, a class, an
// interface or an enum, or with Rank to an array of it, and records it in
// Info.TypeRefs. Function types and (Of ...) arguments are WB4001 until Part C.
func (c *checker) resolveType(tr *ast.TypeRef) types.Type {
	if tr == nil || c.pendingTypeRef(tr) || tr.Name == nil {
		return nil
	}
	t := c.namedType(tr)
	if t != nil && tr.Rank > 0 {
```
New:
```go
// resolveType resolves a TypeRef to a basic type, a TYPE, a class, an
// interface, an enum or a function type, or with Rank to an array of it, and
// records it in Info.TypeRefs. specialType handles the TypeRefs that are not
// a plain name.
func (c *checker) resolveType(tr *ast.TypeRef) types.Type {
	if tr == nil {
		return nil
	}
	t, handled := c.specialType(tr)
	if !handled {
		if tr.Name == nil {
			return nil
		}
		t = c.namedType(tr)
	}
	if t != nil && tr.Rank > 0 {
```

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
// namedType resolves the name of a TypeRef: a primitive, or a type declared in
// the current or an imported module (the use is recorded).
```
New:
```go
// specialType resolves function types (Part C); (Of ...) arguments stay
// WB4001 until generics (pendingTypeRef). handled is false for a plain name.
func (c *checker) specialType(tr *ast.TypeRef) (types.Type, bool) {
	if tr.Func != nil {
		return c.funcType(tr.Func), true
	}
	return nil, c.pendingTypeRef(tr)
}

// namedType resolves the name of a TypeRef: a primitive, or a type declared in
// the current or an imported module (the use is recorded).
```

Edit: `internal/wasbas/sema/info.go`
Old:
```go
	// ForEach describes every checked For Each statement.
	ForEach map[*ast.ForEachStmt]*ForEachInfo
}
```
New:
```go
	// ForEach describes every checked For Each statement.
	ForEach map[*ast.ForEachStmt]*ForEachInfo
	// Lambdas maps every checked lambda to its procedure (Part C).
	Lambdas map[*ast.LambdaExpr]*Proc
}
```

Edit: `internal/wasbas/sema/info.go`
Old:
```go
		ForEach:   map[*ast.ForEachStmt]*ForEachInfo{},
```
New:
```go
		ForEach:   map[*ast.ForEachStmt]*ForEachInfo{},
		Lambdas:   map[*ast.LambdaExpr]*Proc{},
```

Edit: `internal/wasbas/sema/info.go`
Old:
```go
// "<class>.__init" for the field initializer procedure.
func (p *Proc) IRName() string {
	switch {
	case p.Role == RoleInit:
```
New:
```go
// "<class>.__init" for the field initializer procedure; "<parent>$lambda<k>"
// for a lambda, with "$main" for a lambda at the top level.
func (p *Proc) IRName() string {
	switch {
	case p.Role == RoleLambda:
		parent := "$main"
		if p.Parent != nil {
			if n := p.Parent.IRName(); n != "" {
				parent = n
			}
		}
		return parent + p.Name
	case p.Role == RoleInit:
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
	c.info.Uses[id] = sym
	if sym.Kind == SymMember {
		c.memberCallStmt(s)
		return
	}
```
New:
```go
	c.info.Uses[id] = sym
	if c.closureStmt(s, sym) {
		return
	}
	if sym.Kind == SymMember {
		c.memberCallStmt(s)
		return
	}
```

Edit: `internal/wasbas/sema/objects.go`
Old:
```go
// callValue applies arguments to a class or TYPE value through its Default
// property: "o(i)" reads o.Item(i). handled is false when there is none.
func (c *checker) callValue(e *ast.CallExpr, t types.Type) (types.Type, bool) {
	m := types.DefaultProperty(t)
```
New:
```go
// callValue applies arguments to a value: a function value is called
// (CallClosure); a class or TYPE value goes through its Default property,
// "o(i)" reads o.Item(i). handled is false when neither applies.
func (c *checker) callValue(e *ast.CallExpr, t types.Type) (types.Type, bool) {
	if sig, ok := t.(*types.Signature); ok {
		return c.closureCall(e, sig)
	}
	m := types.DefaultProperty(t)
```

Edit: `internal/wasbas/sema/objects.go`
Old:
```go
	if ms[0].Kind != types.MemberMethod {
		c.report("WB2004", sel.S, "name", sel.Name)
		c.exprs(args)
		return
	}
```
New:
```go
	if ms[0].Kind != types.MemberMethod {
		if c.closureMember(node, sel, r, ms[0], args) {
			return
		}
		c.report("WB2004", sel.S, "name", sel.Name)
		c.exprs(args)
		return
	}
```

Edit: `internal/wasbas/sema/args.go`
Old:
```go
// fitsTarget reports whether a target-typed argument can bind to type to: an
// array literal needs a one-dimensional array; a lambda is left to its own
// check (WB4001 in P4a).
func fitsTarget(x ast.Expr, to types.Type) bool {
	if _, isLit := x.(*ast.ArrayLit); isLit {
		at, ok := to.(*types.ArrayType)
		return ok && at.Rank == 1
	}
	return true
}
```
New:
```go
// fitsTarget reports whether a target-typed argument can bind to type to: an
// array literal needs a one-dimensional array; a lambda needs a function type
// that lambdaFits (as many parameters, Sub for Sub, Function for Function).
func fitsTarget(x ast.Expr, to types.Type) bool {
	switch x := x.(type) {
	case *ast.ArrayLit:
		at, ok := to.(*types.ArrayType)
		return ok && at.Rank == 1
	case *ast.LambdaExpr:
		sig, ok := to.(*types.Signature)
		return ok && lambdaFits(x, sig)
	}
	return true
}
```

Edit: `internal/wasbas/sema/members.go`
Old:
```go
// skipLabelScan keeps collectLabels out of declarations whose bodies are
// procedures of their own.
func skipLabelScan(n ast.Node) bool {
	switch n.(type) {
	case *ast.ClassDecl, *ast.InterfaceDecl, *ast.EnumDecl, *ast.TypeDecl:
```
New:
```go
// skipLabelScan keeps collectLabels out of declarations whose bodies are
// procedures of their own, and out of lambdas (each has its own labels).
func skipLabelScan(n ast.Node) bool {
	switch n.(type) {
	case *ast.ClassDecl, *ast.InterfaceDecl, *ast.EnumDecl, *ast.TypeDecl, *ast.LambdaExpr:
```

- [ ] **Step 6: Remove the pending lambda and function-type cases**

Edit: `internal/wasbas/sema/pending.go`
Old:
```go
// (Part B contract C5): lambdas, generics and function types (Part C), Try and
// Throw (Part E). Each part deletes its cases here and its rows in
```
New:
```go
// (Part B contract C5): generics (Part C), Try and Throw (Part E). Each part
// deletes its cases here and its rows in
```

Edit: `internal/wasbas/sema/pending.go`
Old:
```go
	switch e := e.(type) {
	case *ast.LambdaExpr:
		n := len("Function")
		if e.Sub {
			n = len("Sub")
		}
		c.unsupported(keywordSpan(e.S, n), "Lambda")
	case *ast.GenericExpr:
```
New:
```go
	switch e := e.(type) {
	case *ast.GenericExpr:
```

Edit: `internal/wasbas/sema/pending.go`
Old:
```go
// pendingTypeRef reports WB4001 for a function type or a TypeRef with (Of ...)
// arguments and returns true; resolveType then yields nil.
func (c *checker) pendingTypeRef(tr *ast.TypeRef) bool {
	switch {
	case tr.Func != nil:
		c.unsupported(tr.S, "Function types")
	case len(tr.Args) > 0:
```
New:
```go
// pendingTypeRef reports WB4001 for a TypeRef with (Of ...) arguments and
// returns true; resolveType then yields nil.
func (c *checker) pendingTypeRef(tr *ast.TypeRef) bool {
	switch {
	case len(tr.Args) > 0:
```

`TestPendingFeatures` pins the two removed cases, so their rows go too. The generic rows stay until C3.

Edit: `internal/wasbas/sema/pending_test.go`
Old:
```go
		{"Dim f As Function(Integer) As Integer\n", "WB4001@1:10", "Function types"},
		{"Dim p As Pair(Of Integer)\n", "WB4001@1:10", "Generics"},
		{"Dim g = Function(x As Integer) x * 2\n", "WB4001@1:9", "Lambda"},
		{"Dim m = Pick(Of Integer)(1, 2)\n", "WB4001@1:9", "Generics"},
```
New:
```go
		{"Dim p As Pair(Of Integer)\n", "WB4001@1:10", "Generics"},
		{"Dim m = Pick(Of Integer)(1, 2)\n", "WB4001@1:9", "Generics"},
```

- [ ] **Step 7: Run the tests**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect|TestPendingFeatures|TestCoverage)' -count=1
```
Expected: `ok  	aurago/internal/wasbas/sema`. `TestExpect/p4a_lambdas.bas` gives exactly `WB2217 @8:20` and `WB2218 @10:61`. `TestPendingFeatures` passes with the six remaining rows.

```bash
go test ./internal/wasbas/prelude/ ./internal/wasbas/sema/ -count=1
```
Expected: both `ok`. The older programs never reach the new branches.

- [ ] **Step 8: Format and vet**

```bash
gofmt -l internal/wasbas/sema
```
Expected: no output.

```bash
go vet ./internal/wasbas/sema/ ./internal/wasbas/lower/
```
Expected: no output. `lower` still compiles with the added `Info.Lambdas` field.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): lambdas, function types and closure calls" -- internal/wasbas/testdata/sema/p4a_lambdas.bas internal/wasbas/sema/lambdas.go internal/wasbas/sema/sema.go internal/wasbas/sema/symbols.go internal/wasbas/sema/info.go internal/wasbas/sema/calls.go internal/wasbas/sema/objects.go internal/wasbas/sema/args.go internal/wasbas/sema/members.go internal/wasbas/sema/pending.go internal/wasbas/sema/pending_test.go
```
Expected: detect-changes lists the edited sema symbols and the new file, and it is not `partial`/`truncated` (re-run it if it is). The commit script prints the new commit hash.

**D6 record check.** I checked C3 and C4 against Task D6's "Records used" list and its "Part C assumptions to check".
- **What matches:**
  - **Intrinsics (C4):** `__Equals(a, b)` returns Boolean. `__Hash(x)` returns Integer. `__Raise(n)` returns Void and takes an Integer argument, which is converted when needed.
  - **`__Equals` operand types:** both operands have the first operand's type. The second is converted through `Info.Convert` when the types differ, which is change request 7. In the prelude both operands are always `T`.
  - **Intrinsic call keys:** `CallIntrinsic` is keyed on the CallExpr whose `Fun` is the identifier, or on the CallStmt with that `Name`. Names are case-insensitive.
  - **Instance records:** an instance's `ClassInfo.Decl` is its clone. Instance classes are in `Program.Classes` and `Program.ClassInfo`, with no `ClassDecls` entry. Procedure instances are in `Program.Procs` with cloned bodies.
  - **Templates:** a user template's `ClassDecl` stays in `Main.Body`.
  - **Prelude files:** they follow the user files in `Result.Files`, so `Files[0]` stays the entry file. `CheckSource` runs the prelude scan, because it goes through `check`.
  - **Vec operators:** a TYPE's `Operator =` is an ordinary operator member, and `Program.Members[m].Proc` is set.
- **What differs:** change request 10. Change request 11 adds call-form rules that D6 does not depend on.

10. **Shared members of generic instances.**
   - **D6 expects** Shared initializers in an instance's `ClassInfo.Shared`, run at the template's `ClassDecl`.
   - **Part C keeps change request 4:** a Shared field or auto-property initializer in a generic class is WB4001 "Shared initializer in a generic class", at the template's member name. So a program that reaches lowering never has an entry in an instance's `ClassInfo.Shared`.
   - **What does reach lowering:** Shared fields and auto-properties without an initializer are in `Program.Shared`, with one symbol per instance, and start at zero values.
   - **Effect on D6:** its `instancesOf`/`sharedInits` path stays correct and finds nothing to run.
   - **Why not lift the restriction:** an instance requested after the template's `ClassDecl` statement has no place where sema could check its initializers in Main context.
11. **Generic call forms and names (P4a-9, §4.10).**
   - A generic procedure is called with an argument list: `Pick(3, 5)`, `Pick(Of Long)(1, 2)`, `Swap x, y`, `Mod.Pick(1, 2)`.
     - `Pick(Of Long)` with no argument list is WB4001 "Generic call without an argument list". No lowering record exists for it.
     - A bare `Pick` is an inferred call with no arguments, so it is WB2220.
   - A class template named without `(Of …)`, such as `Dim b As Box`, is WB2219 with expected = its parameter count and got = 0. This does not apply when a plain type of that name is found at the same or an earlier lookup level.
   - **Names:**
     - A template's name is unique within its module, among types for a class template and among procedures and other module names for a procedure template. Another declaration of that name is WB2002 at the template if it comes earlier, or if it comes later and is not generic.
     - Generic procedures do not overload.
     - A repeated type parameter is WB2002.
   - `Box(Of Integer)(1)` with a class template is WB2004.
   - `Mod.Name(Of T)` where `Name` is no template is WB2004. When `Mod` has no Public `Name`, it is WB2120/WB2121 instead.
   - **Warnings inside templates:** a warning at a position inside a template is dropped, including a warning a finisher reports after checking (`c.inst` is nil by then). Only clones are checked there.

### Task C3: Generics: templates, instances, generic calls, WB2219/WB2220/WB2301/WB5009

**Files:**
- Create: `internal/wasbas/sema/generics.go`, `internal/wasbas/sema/generic_calls.go`
- Modify: `internal/wasbas/sema/sema.go`, `internal/wasbas/sema/symbols.go`, `internal/wasbas/sema/classes.go`, `internal/wasbas/sema/members.go`, `internal/wasbas/sema/prelude.go`, `internal/wasbas/sema/pending.go`, `internal/wasbas/sema/pending_test.go`
- Test: `internal/wasbas/testdata/sema/p4a_generics.bas`, `internal/wasbas/sema/generics_test.go`

- [ ] **Step 1: Write the failing expectation program and the depth test**

File: `internal/wasbas/testdata/sema/p4a_generics.bas`
```basic
' p4a_generics: generic classes and procedures, inference and instance errors (Part C, task C3)
Class Box(Of T)
    Public Item As T
    Sub New(v As T)
        Item = v
    End Sub
    Function Peek() As T
        Return Item
    End Function
End Class
Class Pair(Of A, B)
    Public First As A
    Public Second As B
End Class
Class Holder(Of T)
    Public Item As T
    Function Measure() As Double
        Return Item.Area()
    End Function
End Class
Class Square
    Public Side As Double
    Function Area() As Double
        Return Side * Side
    End Function
End Class
Function Pick(Of T)(a As T, b As T) As T
    If a > b Then
        Return a
    End If
    Return b
End Function
Sub Swap(Of T)(ByRef a As T, ByRef b As T)
    Dim keep As T = a
    a = b
    b = keep
End Sub
Function Head(Of T)(xs() As T) As T
    Return xs(0)
End Function
Dim bi As New Box(Of Integer)(5)
Dim bb As Box(Of Box(Of String)) = New Box(Of Box(Of String))(New Box(Of String)("hi"))
Print bi.Peek(); bb.Peek().Peek()
Dim p As New Pair(Of Integer, String)()
p.First = 1
p.Second = "one"
Print p.First; p.Second; Pick(3, 5); Pick(2, 7.5); Pick(Of Long)(1, 2)
Dim x As Integer = 1
Dim y As Integer = 2
Swap x, y
Dim nums() As Integer = {4, 5, 6}
Print x; y; Head(nums)
Dim hs As New Holder(Of Square)()
Print hs.Measure()
Dim hi As New Holder(Of Integer)() ' expect: WB2301 @55:15
Dim b2 As Box(Of Integer, String) ' expect: WB2219 @56:11
Dim b0 As Box ' expect: WB2219 @57:11
Print Pick(1, "a") ' expect: WB2220 @58:7
```

What the program pins:
- **line 55:** `Holder(Of Integer)` instantiates cleanly. Its `Measure` body then fails, because `Integer` has no `Area`. That error becomes WB2301 at the instantiation site, the TypeRef after `New`.
- **lines 56 and 57:** two type arguments for `Box(Of T)`, and `Box` without any, are WB2219 at the type name.
- **line 58:** Integer and String cannot be unified for `T`, so it is WB2220 at the called name.
- **every other line is clean.** Together they cover:
  - a class template with a constructor, a field and a method;
  - a nested instance (`Box(Of Box(Of String))`);
  - a two-parameter template;
  - `Holder(Of Square)`;
  - inference from `T` (Integer, and Integer with Double giving Double);
  - explicit `(Of Long)`;
  - a generic Sub as a statement with ByRef arguments;
  - inference from `xs() As T`.

File: `internal/wasbas/sema/generics_test.go`
```go
package sema

import (
	"testing"

	"aurago/internal/wasbas/diag"
)

// TestGenericDepth pins WB5009: every instance of Box nests the next one in a
// field, so the chain stops at depth 16 with one error at the user's site.
func TestGenericDepth(t *testing.T) {
	src := "Class Box(Of T)\n    Public Inner As Box(Of Box(Of T))\nEnd Class\nDim b As Box(Of Integer)\nPrint b Is Nothing\n"
	k := checkText(t, src)
	if got := codes(k.all, diag.Error); got != "WB5009@4:10" {
		t.Errorf("got %q, want WB5009@4:10\n%s", got, messages(k.all))
	}
}
```

- [ ] **Step 2: Run them to see them fail**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect|TestGenericDepth)' -count=1
```
Expected: FAIL.
- `TestExpect/p4a_generics` gives WB4001 "Generics" at every template and generic reference. The four expectations are missing.
- `TestGenericDepth` gives `got "WB4001@1:7 WB4001@2:21 WB4001@4:10"`. The exact list does not matter; it is not `WB5009@4:10`.

- [ ] **Step 3: Impact analysis of the functions this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkProc" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "specialType" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "save" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "restore" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "resolveBases" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "finishClass" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "declareMembers" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "redirect" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "hiddenSym" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "genericDecl" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "pendingExpr" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "pendingTypeRef" --direction upstream --repo .
```
Expected: a risk level and a caller list for each symbol.
- **HIGH or CRITICAL:** stop and report the callers.
- **UNKNOWN, or a name the index lacks:** this covers the Part B and C functions, and names that resolve elsewhere such as `save`/`restore`. Confirm the callers with the command below and go on.

```bash
git grep -n "checkProc(\|specialType(\|\.save()\|\.restore(\|resolveBases(\|finishClass(\|declareMembers(\|redirect(\|hiddenSym(\|genericDecl(\|pendingExpr\|pendingTypeRef(" -- internal/wasbas
```
Expected callers:
- `checkModules` calls `checkProc`, `resolveBases` and `declareMembers`.
- `resolveType` calls `specialType`.
- `evalEnum` and `lambda` call `save`/`restore`.
- `declareMembers` calls `finishClass`.
- `report` calls `redirect`, and `buildIndex` calls `hiddenSym`.
- `declareClasses` and `declareProcs` call `genericDecl`.
- `pendingExpr` is used only by the pending.go `init`, and `pendingTypeRef` has no caller after C2.

Programs without generics are unaffected:
- `c.inst` stays nil.
- `instClass` is empty.
- `redirect` and `hiddenSym` add only an empty template scan.

- [ ] **Step 4: Write the template and instance checker**

File: `internal/wasbas/sema/generics.go`
```go
package sema

import (
	"fmt"
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Generics by AST cloning (Part 0 P4a-9 and section 4.10). A generic class or
// module procedure is a template: genericDecl registers it, and it is only
// parsed. Each distinct list of type arguments clones the template with
// ast.Clone and declares the clone as an ordinary class or procedure of the
// template's module, named "<template>(Of <arguments>)". The type parameters
// are bound while a clone is declared and checked (c.inst). An error inside an
// instance becomes WB2301 at the user's instantiation site (wrap); instances
// nested deeper than maxInstDepth are WB5009.

// maxInstDepth is the instantiation depth limit (WB5009).
const maxInstDepth = 16

// noLevel is the lookup level of a name that levels does not find.
const noLevel = 3

// template is a generic class or procedure. span is its declaration, insts
// its instances by typeKey, names the instance names already given.
type template struct {
	name   string
	span   source.Span
	class  *ast.ClassDecl
	proc   *ast.ProcDecl
	params []*ast.Ident
	mod    *Module
	public bool
	insts  map[string]*instance
	names  map[string]bool
}

// instance is one instantiation of a template. binds maps the folded type
// parameter names to args. site is where it was first requested and outer the
// instance whose declaration or body requested it (nil for a site outside
// instances); depth counts the chain from 1. class or proc is the clone.
type instance struct {
	tmpl  *template
	args  []types.Type
	binds map[string]types.Type
	name  string
	site  source.Span
	outer *instance
	depth int
	class *ClassInfo
	proc  *Proc
}

// genericState is the generics part of the checker: the templates of every
// module by folded name, the instance of every instance class and procedure,
// and the class instances whose members are not declared yet. membersReady is
// set once declareMembers has run; inst is the instance being declared or
// checked.
type genericState struct {
	templates    map[*Module]map[string]*template
	instClass    map[*ClassInfo]*instance
	instOf       map[*Proc]*instance
	pendingInst  []*instance
	membersReady bool
	draining     bool
	tooDeep      bool
	inst         *instance
}

// genericDecl registers a generic class or procedure of the current module as
// a template and returns true, so that the caller skips the declaration. A
// taken name (templateClash) or a repeated type parameter is WB2002; a Shared
// initializer is WB4001 (Part C change request 4).
func (c *checker) genericDecl(name *ast.Ident, params []*ast.Ident) bool {
	if len(params) == 0 || name == nil {
		return false
	}
	t := &template{name: name.Name, params: params, mod: c.cur, insts: map[string]*instance{}, names: map[string]bool{}}
	for _, s := range c.cur.File.Body {
		switch d := s.(type) {
		case *ast.ClassDecl:
			if d.Name == name {
				t.class, t.public, t.span = d, d.Public, d.S
			}
		case *ast.ProcDecl:
			if d.Name == name {
				t.proc, t.public, t.span = d, d.Public, d.S
			}
		}
	}
	if t.class == nil && t.proc == nil {
		return true
	}
	if c.templateClash(t, name) {
		c.report("WB2002", name.S, "name", name.Name)
		return true
	}
	c.typeParams(params)
	if t.class != nil {
		c.sharedInits(t.class)
	}
	if c.templates == nil {
		c.templates = map[*Module]map[string]*template{}
	}
	if c.templates[c.cur] == nil {
		c.templates[c.cur] = map[string]*template{}
	}
	c.templates[c.cur][fold(name.Name)] = t
	return true
}

// declName returns the name of a top-level declaration, whether it declares a
// type (else a procedure) and whether it is generic.
func declName(s ast.Stmt) (id *ast.Ident, isType, generic bool) {
	switch d := s.(type) {
	case *ast.ClassDecl:
		return d.Name, true, len(d.TypeParams) > 0
	case *ast.InterfaceDecl:
		return d.Name, true, false
	case *ast.EnumDecl:
		return d.Name, true, false
	case *ast.TypeDecl:
		return d.Name, true, false
	case *ast.ProcDecl:
		return d.Name, false, len(d.TypeParams) > 0
	}
	return nil, false, false
}

// templateClash reports whether the name of template t is taken in its
// namespace (types for a class template, module names for a procedure
// template): already declared, declared earlier in the module, or declared
// later by a declaration that is not generic.
func (c *checker) templateClash(t *template, name *ast.Ident) bool {
	key := fold(name.Name)
	isType := t.class != nil
	if isType && (c.typeSyms[key] != nil || types.Primitive(name.Name) != nil) {
		return true
	}
	if !isType && c.global.syms[key] != nil {
		return true
	}
	seen := false
	for _, s := range c.cur.File.Body {
		id, typ, generic := declName(s)
		switch {
		case id == name:
			seen = true
		case id == nil || typ != isType || fold(id.Name) != key:
		case !seen || !generic:
			return true
		}
	}
	return false
}

// typeParams reports a repeated type parameter name (WB2002).
func (c *checker) typeParams(params []*ast.Ident) {
	seen := map[string]bool{}
	for _, p := range params {
		if p == nil {
			continue
		}
		key := fold(p.Name)
		if seen[key] {
			c.report("WB2002", p.S, "name", p.Name)
		}
		seen[key] = true
	}
}

// sharedInits reports the Shared initializers of a generic class: no module
// statement of an instance could run them.
func (c *checker) sharedInits(d *ast.ClassDecl) {
	for _, s := range d.Members {
		switch m := s.(type) {
		case *ast.FieldDecl:
			if m.Mods.Shared && m.Init != nil && m.Name != nil {
				c.unsupported(m.Name.S, "Shared initializer in a generic class")
			}
		case *ast.PropertyDecl:
			if m.Mods.Shared && m.Init != nil && m.Name != nil {
				c.unsupported(m.Name.S, "Shared initializer in a generic class")
			}
		}
	}
}

// levels lists the modules that an unqualified name searches, nearest first:
// the current module, its direct imports, the other prelude modules (Part 0
// P4a-8). Past the first level only Public declarations count.
func (c *checker) levels() [][]*Module {
	if c.cur == nil {
		return nil
	}
	var prel []*Module
	for _, m := range c.preludeMods {
		if m != c.cur {
			prel = append(prel, m)
		}
	}
	return [][]*Module{{c.cur}, c.cur.Imports, prel}
}

// findTemplate finds the nearest visible class template (class set) or
// procedure template called key, with its level; noLevel when there is none.
func (c *checker) findTemplate(key string, class bool) (*template, int) {
	if len(c.templates) == 0 {
		return nil, noLevel
	}
	for i, mods := range c.levels() {
		for _, m := range mods {
			t := c.templates[m][key]
			if t != nil && (t.class != nil) == class && (i == 0 || t.public) {
				return t, i
			}
		}
	}
	return nil, noLevel
}

// typeLevel is the level of the nearest plain type called key, noLevel when
// there is none.
func (c *checker) typeLevel(key string) int {
	for i, mods := range c.levels() {
		for _, m := range mods {
			if s := m.types[key]; s != nil && (i == 0 || s.Public) {
				return i
			}
		}
	}
	return noLevel
}

// classTemplate finds the class template that tr names, "Name" or "Mod.Name".
// For an unqualified name the nearest level wins, and at one level a template
// comes before a plain type. A plain type takes no type arguments (WB2219); no
// type at all is WB2006. It returns nil after an error.
func (c *checker) classTemplate(tr *ast.TypeRef) *template {
	if tr.Qual != nil {
		return c.qualifiedTemplate(tr)
	}
	key := fold(tr.Name.Name)
	t, level := c.findTemplate(key, true)
	plain := c.typeLevel(key)
	switch {
	case t != nil && level <= plain:
		return t
	case plain < noLevel || types.Primitive(tr.Name.Name) != nil:
		c.typeArgCount(tr.Name, 0, len(tr.Args))
	default:
		c.report("WB2006", tr.Name.S, "name", tr.Name.Name)
	}
	return nil
}

// qualifiedTemplate finds the class template "Mod.Name": WB2006 when Mod is no
// module here, WB2120 when the module has no such type, WB2121 when it is
// Private, WB2219 for a plain type.
func (c *checker) qualifiedTemplate(tr *ast.TypeRef) *template {
	m, ok := c.qualifier(tr.Qual)
	if !ok {
		c.report("WB2006", tr.Qual.S, "name", tr.Qual.Name+"."+tr.Name.Name)
		return nil
	}
	if m == nil {
		return nil
	}
	key := fold(tr.Name.Name)
	t := c.templates[m][key]
	if t != nil && t.class == nil {
		t = nil
	}
	s := m.types[key]
	switch {
	case t == nil && s == nil:
		c.report("WB2120", tr.Name.S, "module", m.Name, "name", tr.Name.Name)
	case (t != nil && !t.public) || (t == nil && !s.Public):
		c.report("WB2121", tr.Name.S, "name", tr.Name.Name, "module", m.Name)
	case t == nil:
		c.typeArgCount(tr.Name, 0, len(tr.Args))
	default:
		return t
	}
	return nil
}

// bareTemplate reports WB2219 for a class template named without type
// arguments, unless a plain type of that name is as near. handled is false
// when the name is no class template.
func (c *checker) bareTemplate(tr *ast.TypeRef) (types.Type, bool) {
	if tr.Qual != nil || len(c.templates) == 0 || types.Primitive(tr.Name.Name) != nil {
		return nil, false
	}
	key := fold(tr.Name.Name)
	t, level := c.findTemplate(key, true)
	if t == nil || c.typeLevel(key) <= level {
		return nil, false
	}
	c.typeArgCount(tr.Name, len(t.params), 0)
	return nil, true
}

// genericType resolves "Name(Of A, ...)" to its class instance and records the
// use of the name at the instance's symbol.
func (c *checker) genericType(tr *ast.TypeRef) types.Type {
	t := c.classTemplate(tr)
	args, ok := c.typeArgs(tr.Args)
	if t == nil || !ok || !c.typeArgCount(tr.Name, len(t.params), len(args)) {
		return nil
	}
	in := c.instantiate(t, args, tr.S)
	if in == nil {
		return nil
	}
	c.info.Uses[tr.Name] = in.class.Sym
	return in.class.Type
}

// typeArgs resolves the type arguments of a generic type or call; ok is false
// after an error.
func (c *checker) typeArgs(trs []*ast.TypeRef) ([]types.Type, bool) {
	args := make([]types.Type, len(trs))
	ok := true
	for i, a := range trs {
		args[i] = c.resolveType(a)
		if bad(args[i]) {
			ok = false
		}
	}
	return args, ok
}

// typeArgCount reports WB2219 at id unless got equals expected.
func (c *checker) typeArgCount(id *ast.Ident, expected, got int) bool {
	if expected == got {
		return true
	}
	c.report("WB2219", id.S, "name", id.Name, "expected", strconv.Itoa(expected), "got", strconv.Itoa(got))
	return false
}

// instantiate returns the instance of t for args and creates it on first use.
// A class instance is declared at once after the members phase, else by
// declareMembers. A procedure instance gets its signature now, and its body is
// checked with the other procedures. Past maxInstDepth it reports WB5009 at
// the outermost site, stops all further instantiation and returns nil.
func (c *checker) instantiate(t *template, args []types.Type, site source.Span) *instance {
	key := typeKey(args)
	if in := t.insts[key]; in != nil {
		return in
	}
	if c.tooDeep {
		return nil
	}
	in := &instance{tmpl: t, args: args, binds: map[string]types.Type{}, site: site, outer: c.inst, depth: 1}
	if c.inst != nil {
		in.depth = c.inst.depth + 1
	}
	if in.depth > maxInstDepth {
		c.tooDeep = true
		c.add(diag.New("WB5009", in.root().site, "limit", strconv.Itoa(maxInstDepth)))
		return nil
	}
	for i, p := range t.params {
		in.binds[fold(p.Name)] = args[i]
	}
	in.name = t.instanceName(args)
	t.insts[key] = in
	stmtCall, compound := c.stmtCall, c.compound
	c.stmtCall, c.compound = false, false
	if t.class != nil {
		c.classInstance(in)
	} else {
		c.procInstance(in)
	}
	c.stmtCall, c.compound = stmtCall, compound
	return in
}

// root is the outermost instance of in's chain; its site is outside instances.
func (in *instance) root() *instance {
	for in.outer != nil {
		in = in.outer
	}
	return in
}

// instanceName is "<template>(Of <arguments>)", with "#n" appended when an
// instance with other arguments already has that name.
func (t *template) instanceName(args []types.Type) string {
	parts := make([]string, len(args))
	for i, a := range args {
		parts[i] = spell(a)
	}
	base := t.name + "(Of " + strings.Join(parts, ", ") + ")"
	name := base
	for n := 2; t.names[name]; n++ {
		name = base + "#" + strconv.Itoa(n)
	}
	t.names[name] = true
	return name
}

// spell is how instance names spell a type argument (Part 0 section 4.8):
// arrays as "T()" or "T(,)", function types by their signature, named types by
// name, qualified with the module prefix outside the entry and prelude
// modules.
func spell(t types.Type) string {
	switch t := t.(type) {
	case *types.ArrayType:
		return spell(t.Elem) + "(" + strings.Repeat(",", t.Rank-1) + ")"
	case *types.ClassType:
		return qualify(t.Module, t.Name)
	case *types.StructType:
		return qualify(t.Module, t.Name)
	case *types.InterfaceType:
		return qualify(t.Module, t.Name)
	case *types.EnumType:
		return qualify(t.Module, t.Name)
	}
	return t.String()
}

func qualify(prefix, name string) string {
	if prefix == "" || strings.HasPrefix(prefix, "@") {
		return name
	}
	return prefix + "." + name
}

// typeKey identifies a list of type arguments: arrays and function types
// structurally, every other type by identity.
func typeKey(args []types.Type) string {
	var b strings.Builder
	for _, t := range args {
		writeKey(&b, t)
		b.WriteByte(';')
	}
	return b.String()
}

func writeKey(b *strings.Builder, t types.Type) {
	switch t := t.(type) {
	case *types.ArrayType:
		writeKey(b, t.Elem)
		fmt.Fprintf(b, "(%d)", t.Rank)
	case *types.Signature:
		b.WriteString("fn(")
		for _, p := range t.Params {
			writeKey(b, p.Type)
			b.WriteByte(',')
		}
		b.WriteString(")")
		writeKey(b, t.Result)
	default:
		fmt.Fprintf(b, "%p", t)
	}
}

// classInstance creates the class of instance in from a clone of the template
// and queues it for declareInstance; after the members phase the queue is
// drained at once.
func (c *checker) classInstance(in *instance) {
	t := in.tmpl
	clone := ast.Clone(t.class).(*ast.ClassDecl)
	ct := &types.ClassType{Name: in.name, Module: t.mod.Prefix, Decl: t.class.Name.S, MustInherit: clone.MustInherit,
		NotInheritable: clone.NotInheritable, Impls: map[*types.Member]*types.Member{}, TypeArgs: in.args}
	sym := c.newSymbol(SymType, in.name, ct)
	sym.Module = t.mod
	sym.Public = true
	sym.Scope = t.mod.global.span
	ci := &ClassInfo{Type: ct, Decl: clone, Sym: sym, Module: t.mod}
	in.class = ci
	c.classList = append(c.classList, ci)
	c.prog.ClassInfo[ct] = ci
	if c.instClass == nil {
		c.instClass = map[*ClassInfo]*instance{}
	}
	c.instClass[ci] = in
	c.pendingInst = append(c.pendingInst, in)
	if c.membersReady && !c.draining {
		c.drainInstances()
	}
}

// drainInstances declares every pending class instance, including those that
// declaring them requests, and finishes them once the members phase is over
// (before that, declareMembers finishes them with the other classes).
func (c *checker) drainInstances() {
	c.draining = true
	var done []*instance
	for len(c.pendingInst) > 0 {
		in := c.pendingInst[0]
		c.pendingInst = c.pendingInst[1:]
		c.declareInstance(in)
		done = append(done, in)
	}
	c.draining = false
	if !c.membersReady {
		return
	}
	for _, in := range done {
		c.finishClass(in.class)
	}
}

// declareInstance declares a class instance the way declareMembers declares a
// class, in the template's module and the instance context. It covers the
// bases (the cloned Inherits and Implements, with the cycle check of
// resolveBases), the members, the implicit constructor and the init procedure.
func (c *checker) declareInstance(in *instance) {
	ci := in.class
	st := c.save()
	c.enter(ci.Module)
	c.proc = c.prog.Main
	c.owner = nil
	c.inst = in
	c.classBases(ci)
	if ci.Type.Base != nil && c.inCycle(ci.Type) {
		c.report("WB2201", typeRefSpan(ci.Decl.Inherits), "name", ci.Type.Name)
		ci.Type.Base = nil
	}
	first := len(c.prog.Procs)
	ms := newMemberScope(ci.Type, ci.Sym, ci.Decl.S, &ci.Type.Members, ci)
	c.declareMemberList(ms, ci.Decl.Members)
	c.implicitCtor(ms)
	c.initProc(ci)
	c.adoptProcs(first, in)
	c.restore(st)
}

// procInstance creates the procedure of instance in: a clone of the template's
// ProcDecl named after the instance, in the template's module (RoleModule).
// Its signature is resolved with the parameters bound; checkProc checks its
// body in the instance context.
func (c *checker) procInstance(in *instance) {
	t := in.tmpl
	d := ast.Clone(t.proc).(*ast.ProcDecl)
	st := c.save()
	c.enter(t.mod)
	c.proc = c.prog.Main
	c.owner = nil
	c.inst = in
	p := &Proc{Decl: d, Name: in.name, Body: d.Body, Labels: map[string]*ast.LabelStmt{}, Module: t.mod}
	sym := c.newSymbol(SymProc, in.name, nil)
	sym.Public = true
	sym.Proc = p
	sym.Scope = t.mod.global.span
	p.Sym = sym
	p.Sig = c.signature(p)
	sym.Type = p.Sig
	in.proc = p
	c.prog.Procs = append(c.prog.Procs, p)
	c.adoptProcs(len(c.prog.Procs)-1, in)
	c.restore(st)
}

// adoptProcs marks the procedures from index first on as belonging to
// instance in (unless they are instances of their own) and collects their
// labels once the label phase is over.
func (c *checker) adoptProcs(first int, in *instance) {
	if c.instOf == nil {
		c.instOf = map[*Proc]*instance{}
	}
	for _, p := range c.prog.Procs[first:] {
		if c.instOf[p] != nil {
			continue
		}
		c.instOf[p] = in
		if c.membersReady {
			c.collectLabels(p, p.Body, p.Decl.S)
		}
	}
}

// wrap reports error d of the instance being checked as WB2301 at the user's
// instantiation site (Part C change request 5). Related holds the original
// location, then every intermediate instantiation site.
func (c *checker) wrap(d diag.Diagnostic) {
	root := c.inst.root()
	w := diag.New("WB2301", root.site, "instance", root.name, "message", d.Message)
	w.Related = []diag.Related{{Span: d.Span, Message: d.Message}}
	for in := c.inst; in != root; in = in.outer {
		w.Related = append(w.Related, diag.Related{Span: in.site, Message: in.name})
	}
	c.add(w)
}

// add records d once per (code, position), without redirect.
func (c *checker) add(d diag.Diagnostic) {
	k := diagKey{code: d.Code, file: d.Span.Start.File, offset: d.Span.Start.Offset}
	if c.seen[k] {
		return
	}
	c.seen[k] = true
	c.diags = append(c.diags, d)
}

// inTemplate reports whether span lies inside a template declaration, where
// only clones are checked.
func (c *checker) inTemplate(span source.Span) bool {
	for _, byName := range c.templates {
		for _, t := range byName {
			if within(span, t.span) {
				return true
			}
		}
	}
	return false
}

// within reports whether span s lies inside outer.
func within(s, outer source.Span) bool {
	return s.IsValid() && s.Start.File == outer.Start.File &&
		outer.Start.Offset <= s.Start.Offset && s.End.Offset <= outer.End.Offset
}
```

Notes on the design:
- **Instance names:** an instance keeps the template's spans and module, so its IR name is `<template IR name>(Of …)`. Instance symbols have no `Decl`. Every symbol declared inside a clone has a template position, and `hiddenSym` keeps both kinds out of the index.
- **Instance classes and `declareMembers`:** an instance class requested before the members phase sits in `pendingInst`. `declareMembers` declares it after the ordinary classes and finishes it with them. A later request declares and finishes the instance at once.
- **Requests while draining:** an instance requested while the queue drains is only queued. Base instances are therefore declared before any instance is finished.

- [ ] **Step 5: Write the generic call checker**

File: `internal/wasbas/sema/generic_calls.go`
```go
package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// Calls of generic procedures (Part 0 section 4.10): explicit type arguments
// "Pick(Of Long)(1, 2)", inferred ones "Pick(3, 5)" and "Swap x, y", each also
// module-qualified. The instance procedure is bound like an ordinary one
// (CallUser on the instance Proc).

func init() {
	exprHandlers = append([]func(*checker, ast.Expr) (types.Type, bool){(*checker).genericCall}, exprHandlers...)
	stmtHandlers = append([]func(*checker, ast.Stmt) bool{(*checker).genericStmt}, stmtHandlers...)
}

// genericCall checks the expressions that call a procedure template, and
// every GenericExpr. Like objectExpr it reads and clears c.stmtCall when it
// claims e.
func (c *checker) genericCall(e ast.Expr) (types.Type, bool) {
	switch e := e.(type) {
	case *ast.CallExpr:
		switch fun := e.Fun.(type) {
		case *ast.GenericExpr:
			return c.explicitCall(e, fun, c.claimStmtCall()), true
		case *ast.Ident:
			if t := c.procTemplate(fun); t != nil {
				return c.inferredCall(e, fun, t, e.Args, c.claimStmtCall()), true
			}
		case *ast.SelectorExpr:
			q, _ := fun.X.(*ast.Ident)
			if t, ok := c.moduleTemplate(q, fun.Sel); ok {
				inExpr := c.claimStmtCall()
				if t == nil {
					c.exprs(e.Args)
					return nil, true
				}
				return c.inferredCall(e, fun.Sel, t, e.Args, inExpr), true
			}
		}
	case *ast.GenericExpr:
		c.claimStmtCall()
		if t, _ := c.calledTemplate(e.X); t != nil {
			c.unsupported(e.S, "Generic call without an argument list")
		}
		return nil, true
	case *ast.Ident:
		if t := c.procTemplate(e); t != nil {
			return c.inferredCall(e, e, t, nil, c.claimStmtCall()), true
		}
	}
	return nil, false
}

// claimStmtCall reads and clears c.stmtCall. It returns true when the call is
// inside an expression, so its result is used.
func (c *checker) claimStmtCall() bool {
	inExpr := !c.stmtCall
	c.stmtCall = false
	return inExpr
}

// genericStmt checks "Pick a, b", "Pick(a, b)" and "Mod.Pick a, b" when Pick
// is a procedure template.
func (c *checker) genericStmt(s ast.Stmt) bool {
	cs, ok := s.(*ast.CallStmt)
	if !ok || cs.Name == nil {
		return false
	}
	var t *template
	if cs.Qual == nil {
		t = c.procTemplate(cs.Name)
	} else {
		var handled bool
		if t, handled = c.moduleTemplate(cs.Qual, cs.Name); handled && t == nil {
			c.exprs(cs.Args)
			return true
		}
	}
	if t == nil {
		return false
	}
	c.inferredCall(cs, cs.Name, t, cs.Args, false)
	return true
}

// procTemplate returns the procedure template that the unqualified name id
// calls, or nil: a visible value or procedure of that name wins.
func (c *checker) procTemplate(id *ast.Ident) *template {
	t, _ := c.findTemplate(fold(id.Name), false)
	if t == nil || c.userValue(id.Name) {
		return nil
	}
	return t
}

// moduleTemplate finds the procedure template "q.name" of a directly imported
// module. handled is false when q is no module qualifier or the module has no
// procedure template called name, so the ordinary checks apply. A Private
// template is WB2121.
func (c *checker) moduleTemplate(q, name *ast.Ident) (*template, bool) {
	if q == nil || len(c.templates) == 0 || !c.moduleQualified(q) {
		return nil, false
	}
	mods := c.modulesNamed(q.Name)
	if len(mods) != 1 {
		return nil, false
	}
	t := c.templates[mods[0]][fold(name.Name)]
	switch {
	case t == nil || t.proc == nil:
		return nil, false
	case !t.public:
		c.report("WB2121", name.S, "name", name.Name, "module", mods[0].Name)
		return nil, true
	}
	return t, true
}

// calledTemplate finds the procedure template that the X of a GenericExpr
// names, "Name" or "Mod.Name", and returns it with the called name. A class
// template or another value is WB2004, an unknown name WB2001; "o.M(Of T)" is
// WB4001 (there are no generic methods). The template is nil after an error.
func (c *checker) calledTemplate(x ast.Expr) (*template, *ast.Ident) {
	switch x := x.(type) {
	case *ast.Ident:
		if t := c.procTemplate(x); t != nil {
			return t, x
		}
		if ct, _ := c.findTemplate(fold(x.Name), true); ct != nil || c.userValue(x.Name) {
			c.report("WB2004", x.S, "name", x.Name)
		} else {
			c.report("WB2001", x.S, "name", x.Name)
		}
		return nil, x
	case *ast.SelectorExpr:
		q, _ := x.X.(*ast.Ident)
		if t, handled := c.moduleTemplate(q, x.Sel); handled {
			return t, x.Sel
		}
		if q != nil && c.moduleQualified(q) {
			if m, ok := c.qualifier(q); ok && m != nil && c.member(m, x.Sel) != nil {
				c.report("WB2004", x.Sel.S, "name", x.Sel.Name)
			}
			return nil, x.Sel
		}
		c.unsupported(x.Sel.S, "Generic methods")
		return nil, x.Sel
	}
	c.report("WB2004", nameSpan(x), "name", exprName(x))
	return nil, nil
}

// explicitCall checks "Name(Of A, ...)(args)": the template is instantiated
// with the given type arguments, then its instance is called.
func (c *checker) explicitCall(e *ast.CallExpr, g *ast.GenericExpr, inExpr bool) types.Type {
	t, name := c.calledTemplate(g.X)
	targs, ok := c.typeArgs(g.Args)
	if t == nil || !ok || !c.typeArgCount(name, len(t.params), len(targs)) {
		c.exprs(e.Args)
		return nil
	}
	in := c.instantiate(t, targs, g.S)
	if in == nil {
		c.exprs(e.Args)
		return nil
	}
	cd := candidate{proc: in.proc, sig: in.proc.Sig}
	return c.finishGenericCall(e, name, in, c.bindCall(name, []candidate{cd}, e.Args), inExpr)
}

// inferredCall checks a call of procedure template t without "(Of ...)": the
// type arguments are inferred from the arguments (infer), then the instance is
// called. The arguments are evaluated once.
func (c *checker) inferredCall(node ast.Node, name *ast.Ident, t *template, args []ast.Expr, inExpr bool) types.Type {
	vals, ok := c.argVals(args)
	if !ok {
		return nil
	}
	targs := c.infer(name, t, vals)
	if targs == nil {
		return nil
	}
	in := c.instantiate(t, targs, name.S)
	if in == nil {
		return nil
	}
	cd := candidate{proc: in.proc, sig: in.proc.Sig}
	m, ok := c.mapArgs(name, cd, vals, true)
	if !ok {
		return nil
	}
	return c.finishGenericCall(node, name, in, c.bindMapped(cd, m, vals), inExpr)
}

// infer infers the type arguments of t from vals (P4a-9). An argument gives a
// candidate for type parameter T when its parameter is declared exactly as T
// (the argument's type) or as a one-dimensional array of T (the element type
// of a one-dimensional array argument). The extra arguments of a ParamArray
// of T each give a candidate, or a single array argument its element type.
// Target-typed, omitted and Nothing arguments give none. All-numeric
// candidates give the widest type; any others must be identical. Otherwise it
// is WB2220 at name.
func (c *checker) infer(name *ast.Ident, t *template, vals []argVal) []types.Type {
	params := t.proc.Params
	n := len(params)
	fixed := n
	if n > 0 && params[n-1] != nil && params[n-1].ParamArray {
		fixed = n - 1
	}
	cands := make([][]types.Type, len(t.params))
	var extra []argVal
	for k, v := range vals {
		switch {
		case v.name != nil:
			addCandidate(t, cands, paramNamed(params[:fixed], v.name.Name), v, false)
		case k < fixed:
			addCandidate(t, cands, params[k], v, false)
		case fixed < n:
			extra = append(extra, v)
		}
	}
	if fixed < n {
		packed := true
		if len(extra) == 1 {
			_, isArray := extra[0].t.(*types.ArrayType)
			packed = !isArray
		}
		for _, v := range extra {
			addCandidate(t, cands, params[n-1], v, packed)
		}
	}
	out := make([]types.Type, len(t.params))
	for i, list := range cands {
		if out[i] = unify(list); out[i] == nil {
			c.report("WB2220", name.S, "name", t.params[i].Name, "proc", t.name)
			return nil
		}
	}
	return out
}

// addCandidate records the candidate that argument v gives the type parameter
// of prm. packed marks an element of a ParamArray.
func addCandidate(t *template, cands [][]types.Type, prm *ast.Param, v argVal, packed bool) {
	if v.x == nil || v.target || bad(v.t) || v.t.Kind() == types.Nothing {
		return
	}
	i, array := typeParamOf(t, prm)
	if i < 0 {
		return
	}
	at := v.t
	if array && !packed {
		a, ok := at.(*types.ArrayType)
		if !ok || a.Rank != 1 {
			return
		}
		at = a.Elem
	}
	cands[i] = append(cands[i], at)
}

// typeParamOf reports which type parameter of t the parameter prm is declared
// as. It is exactly T (array false), or a one-dimensional array of T,
// "x() As T" or "x As T()" (array true). The index is -1 for any other
// declaration.
func typeParamOf(t *template, prm *ast.Param) (int, bool) {
	if prm == nil || prm.Type == nil {
		return -1, false
	}
	tr := prm.Type
	if tr.Name == nil || tr.Qual != nil || len(tr.Args) > 0 || tr.Func != nil {
		return -1, false
	}
	rank := tr.Rank
	if prm.Array {
		if rank > 0 {
			return -1, false
		}
		rank = prm.Rank
	}
	if rank > 1 {
		return -1, false
	}
	for i, p := range t.params {
		if strings.EqualFold(p.Name, tr.Name.Name) {
			return i, rank == 1
		}
	}
	return -1, false
}

// paramNamed finds the parameter called name (case-insensitive); nil if none.
func paramNamed(params []*ast.Param, name string) *ast.Param {
	for _, p := range params {
		if p != nil && p.Name != nil && strings.EqualFold(p.Name.Name, name) {
			return p
		}
	}
	return nil
}

// unify combines the candidates for one type parameter: the widest when all
// are numeric, else their common type; nil when there is none.
func unify(list []types.Type) types.Type {
	if len(list) == 0 {
		return nil
	}
	numeric := true
	for _, t := range list {
		numeric = numeric && types.IsNumeric(t)
	}
	best := list[0]
	for _, t := range list[1:] {
		switch {
		case numeric:
			best = types.Promote(best, t)
		case !types.Identical(best, t):
			return nil
		}
	}
	return best
}

// finishGenericCall records a bound call of instance in at name: the use of
// the name, the call and its result. A Sub inside an expression is WB2005.
func (c *checker) finishGenericCall(node ast.Node, name *ast.Ident, in *instance, res *Call, inExpr bool) types.Type {
	if res == nil {
		return nil
	}
	c.info.Uses[name] = in.proc.Sym
	c.info.Calls[node] = res
	if res.Result.Kind() == types.Void && inExpr {
		c.report("WB2005", name.S, "name", name.Name)
		return nil
	}
	return res.Result
}
```

The handlers are prepended. Init order is alphabetical, so C4's `prelude.go` and C2's `lambdas.go` prepend after this file. That gives:
- `exprHandlers`: `intrinsicExpr` (C4), `lambdaExpr`, `genericCall`, `callHandler`, and so on.
- `stmtHandlers`: `intrinsicStmt` (C4), `markStmtCall`, `genericStmt`, `callStmtHandler`, and so on.

`genericCall` sees `c.stmtCall` before `objectExpr` does, so an ExprStmt `Swap(Of Integer)(a, b)` may call a Sub.

- [ ] **Step 6: Wire generics into sema**

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	preludeState
	lambdaState
}
```
New:
```go
	preludeState
	lambdaState
	genericState
}
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
// parameters (duplicates were reported when the signature was declared). A
// member body runs with its owner in c.owner, after the prologue.
func (c *checker) checkProc(p *Proc) {
	c.proc = p
```
New:
```go
// parameters (duplicates were reported when the signature was declared). A
// member body runs with its owner in c.owner, after the prologue; the body of
// a generic instance runs in its instance context (c.inst).
func (c *checker) checkProc(p *Proc) {
	c.inst = c.instOf[p]
	c.proc = p
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	c.scope = c.global
	c.procScope = nil
	c.proc = c.prog.Main
	c.owner = nil
}
```
New:
```go
	c.scope = c.global
	c.procScope = nil
	c.proc = c.prog.Main
	c.owner = nil
	c.inst = nil
}
```

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
// specialType resolves function types (Part C); (Of ...) arguments stay
// WB4001 until generics (pendingTypeRef). handled is false for a plain name.
func (c *checker) specialType(tr *ast.TypeRef) (types.Type, bool) {
	if tr.Func != nil {
		return c.funcType(tr.Func), true
	}
	return nil, c.pendingTypeRef(tr)
}
```
New:
```go
// specialType resolves the TypeRefs that are not a plain type name: function
// types, generic instances "Name(Of A, ...)", the type parameters of the
// generic instance being checked, and a class template named without type
// arguments (WB2219). handled is false for a plain name.
func (c *checker) specialType(tr *ast.TypeRef) (types.Type, bool) {
	switch {
	case tr.Func != nil:
		return c.funcType(tr.Func), true
	case tr.Name == nil:
		return nil, false
	case len(tr.Args) > 0:
		return c.genericType(tr), true
	case tr.Qual == nil && c.inst != nil:
		if t := c.inst.binds[fold(tr.Name.Name)]; t != nil {
			return t, true
		}
	}
	return c.bareTemplate(tr)
}
```

Edit: `internal/wasbas/sema/classes.go`
Old:
```go
	proc      *Proc
	owner     types.Type
}

func (c *checker) save() checkState {
	return checkState{cur: c.cur, global: c.global, scope: c.scope, procScope: c.procScope, typeSyms: c.typeSyms, proc: c.proc, owner: c.owner}
}

func (c *checker) restore(s checkState) {
	c.cur, c.global, c.scope, c.procScope = s.cur, s.global, s.scope, s.procScope
	c.typeSyms, c.proc, c.owner = s.typeSyms, s.proc, s.owner
}
```
New:
```go
	proc      *Proc
	owner     types.Type
	inst      *instance
}

func (c *checker) save() checkState {
	return checkState{cur: c.cur, global: c.global, scope: c.scope, procScope: c.procScope, typeSyms: c.typeSyms, proc: c.proc, owner: c.owner,
		inst: c.inst}
}

func (c *checker) restore(s checkState) {
	c.cur, c.global, c.scope, c.procScope = s.cur, s.global, s.scope, s.procScope
	c.typeSyms, c.proc, c.owner, c.inst = s.typeSyms, s.proc, s.owner, s.inst
}
```

Edit: `internal/wasbas/sema/classes.go`
Old:
```go
	for _, ci := range c.classList {
		c.enter(ci.Module)
		if ci.Decl.Inherits != nil {
			c.resolveBase(ci.Type, ci.Decl.Inherits)
		}
		for _, tr := range ci.Decl.Implements {
			t := c.resolveType(tr)
			if t == nil {
				continue
			}
			it, ok := t.(*types.InterfaceType)
			if !ok {
				c.report("WB2203", typeRefSpan(tr), "name", t.String())
				continue
			}
			if !containsIface(ci.Type.Ifaces, it) {
				ci.Type.Ifaces = append(ci.Type.Ifaces, it)
			}
		}
	}
```
New:
```go
	for _, ci := range c.classList {
		if c.instClass[ci] != nil {
			continue
		}
		c.enter(ci.Module)
		c.classBases(ci)
	}
```

Edit: `internal/wasbas/sema/classes.go`
Old:
```go
// resolveBase sets the base class of ct: WB2202 when tr is no class, WB2201
```
New:
```go
// classBases resolves the Inherits and Implements of one class (WB2202 to
// WB2204). Generic instances run it from declareInstance.
func (c *checker) classBases(ci *ClassInfo) {
	if ci.Decl.Inherits != nil {
		c.resolveBase(ci.Type, ci.Decl.Inherits)
	}
	for _, tr := range ci.Decl.Implements {
		t := c.resolveType(tr)
		if t == nil {
			continue
		}
		it, ok := t.(*types.InterfaceType)
		if !ok {
			c.report("WB2203", typeRefSpan(tr), "name", t.String())
			continue
		}
		if !containsIface(ci.Type.Ifaces, it) {
			ci.Type.Ifaces = append(ci.Type.Ifaces, it)
		}
	}
}

// resolveBase sets the base class of ct: WB2202 when tr is no class, WB2201
```

Edit: `internal/wasbas/sema/classes.go`
Old:
```go
// obligations and interface implementations (WB2206).
func (c *checker) finishClass(ci *ClassInfo) {
```
New:
```go
// obligations and interface implementations (WB2206). A generic instance is
// finished in its instance context, so its errors become WB2301.
func (c *checker) finishClass(ci *ClassInfo) {
```

Edit: `internal/wasbas/sema/classes.go`
Old:
```go
	ci.done = true
	ct := ci.Type
```
New:
```go
	ci.done = true
	saved := c.inst
	c.inst = c.instClass[ci]
	defer func() { c.inst = saved }()
	ct := ci.Type
```

Edit: `internal/wasbas/sema/members.go`
Old:
```go
// declareMembers declares the members of every interface, TYPE and class, in
// that order, then finishes the classes base first (Part B contract C5).
```
New:
```go
// declareMembers declares the members of every interface, TYPE and class, in
// that order, then those of the generic instances requested so far (Part C),
// then finishes the classes base first (Part B contract C5). Instances
// requested later are declared and finished when they are requested.
```

Edit: `internal/wasbas/sema/members.go`
Old:
```go
	for _, ci := range c.classList {
		c.enter(ci.Module)
		ms := newMemberScope(ci.Type, ci.Sym, ci.Decl.S, &ci.Type.Members, ci)
		c.declareMemberList(ms, ci.Decl.Members)
		c.implicitCtor(ms)
		c.initProc(ci)
	}
	for _, ci := range c.classList {
		c.finishClass(ci)
	}
}
```
New:
```go
	for _, ci := range c.classList {
		if c.instClass[ci] != nil {
			continue
		}
		c.enter(ci.Module)
		ms := newMemberScope(ci.Type, ci.Sym, ci.Decl.S, &ci.Type.Members, ci)
		c.declareMemberList(ms, ci.Decl.Members)
		c.implicitCtor(ms)
		c.initProc(ci)
	}
	c.drainInstances()
	for _, ci := range c.classList {
		c.finishClass(ci)
	}
	c.membersReady = true
}
```

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
// redirect filters a diagnostic before report records it; true drops it.
// Inside a prelude file only errors stay.
func (c *checker) redirect(code diag.Code, span source.Span, kv []string) bool {
	if !c.preludeIDs[span.Start.File] {
		return false
	}
	e, _ := diag.Lookup(code)
	return e.Severity != diag.Error
}

// hiddenSym reports the symbols that stay out of the index: those declared in
// a prelude file.
func (c *checker) hiddenSym(sym *Symbol) bool {
	return c.preludeIDs[sym.Decl.Start.File]
}
```
New:
```go
// redirect filters a diagnostic before report records it; true drops it.
// Warnings are dropped inside prelude files, inside the generic instance being
// checked and anywhere inside a template, where only clones are checked.
// Inside an instance an error becomes WB2301 at the user's site (wrap).
func (c *checker) redirect(code diag.Code, span source.Span, kv []string) bool {
	e, _ := diag.Lookup(code)
	if e.Severity != diag.Error {
		return c.preludeIDs[span.Start.File] || c.inst != nil || c.inTemplate(span)
	}
	if c.inst == nil {
		return false
	}
	c.wrap(diag.New(code, span, kv...))
	return true
}

// hiddenSym reports the symbols that stay out of the index: those declared in
// a prelude file or inside a generic template (the symbols of instances).
func (c *checker) hiddenSym(sym *Symbol) bool {
	return c.preludeIDs[sym.Decl.Start.File] || c.inTemplate(sym.Decl)
}
```

- [ ] **Step 7: Remove the pending generic cases**

`genericDecl` now lives in `generics.go`, and resolving `(Of …)` goes through `specialType`. Only Part E's Try and Throw cases stay in pending.go. The file keeps all its imports: `wantHandlers` uses `types`, `pendingStmt` uses `ast`, and `unsupported`, `arrayOf` and `keywordSpan` use `source`.

Edit: `internal/wasbas/sema/pending.go`
Old:
```go
// The P4a constructs that later parts implement give a clean WB4001 until then
// (Part B contract C5): generics (Part C), Try and Throw (Part E). Each part
// deletes its cases here and its rows in
// pending_test.go.
func init() {
	stmtHandlers = append(stmtHandlers, (*checker).pendingStmt)
	exprHandlers = append(exprHandlers, (*checker).pendingExpr)
}
```
New:
```go
// The P4a constructs that Part E implements give a clean WB4001 until then
// (Part B contract C5): Try and Throw. Part E deletes the cases here and the
// rows in pending_test.go.
func init() {
	stmtHandlers = append(stmtHandlers, (*checker).pendingStmt)
}
```

Edit: `internal/wasbas/sema/pending.go`
Old:
```go
func (c *checker) pendingExpr(e ast.Expr) (types.Type, bool) {
	switch e := e.(type) {
	case *ast.GenericExpr:
		c.unsupported(e.S, "Generics")
	default:
		return nil, false
	}
	return nil, true
}

// pendingTypeRef reports WB4001 for a TypeRef with (Of ...) arguments and
// returns true; resolveType then yields nil.
func (c *checker) pendingTypeRef(tr *ast.TypeRef) bool {
	switch {
	case len(tr.Args) > 0:
		c.unsupported(tr.S, "Generics")
	default:
		return false
	}
	return true
}

// genericDecl reports WB4001 for a generic class or procedure and returns true;
// the declaration is then skipped. Part C replaces it with template
// registration.
func (c *checker) genericDecl(name *ast.Ident, params []*ast.Ident) bool {
	if len(params) == 0 || name == nil {
		return false
	}
	c.unsupported(name.S, "Generics")
	return true
}

// arrayOf makes the array type of elem with rank dimensions. Arrays of arrays
```
New:
```go
// arrayOf makes the array type of elem with rank dimensions. Arrays of arrays
```

Edit: `internal/wasbas/sema/pending_test.go`
Old:
```go
// TestPendingFeatures pins the clean WB4001 of the P4a constructs that later
// parts implement (Part B contract C5). Part C deletes the function type,
// generic and lambda rows, Part E the Try and Throw rows.
```
New:
```go
// TestPendingFeatures pins the clean WB4001 of the P4a constructs that Part E
// implements (Part B contract C5); Part E deletes the Try and Throw rows.
```

Edit: `internal/wasbas/sema/pending_test.go`
Old:
```go
		{"Dim p As Pair(Of Integer)\n", "WB4001@1:10", "Generics"},
		{"Dim m = Pick(Of Integer)(1, 2)\n", "WB4001@1:9", "Generics"},
		{"Try\n    Print 1\nCatch\nEnd Try\n", "WB4001@1:1", "Try"},
		{"Throw\n", "WB4001@1:1", "Throw"},
		{"Class Box(Of T)\nEnd Class\n", "WB4001@1:7", "Generics"},
		{"Sub Swap(Of T)(a As T)\nEnd Sub\n", "WB4001@1:5", "Generics"},
```
New:
```go
		{"Try\n    Print 1\nCatch\nEnd Try\n", "WB4001@1:1", "Try"},
		{"Throw\n", "WB4001@1:1", "Throw"},
```

- [ ] **Step 8: Run the tests**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect|TestGenericDepth|TestPendingFeatures|TestCoverage)' -count=1
```
Expected: `ok  	aurago/internal/wasbas/sema`.
- `TestExpect/p4a_generics` gives exactly `WB2301 @55:15`, `WB2219 @56:11`, `WB2219 @57:11` and `WB2220 @58:7`.
- `TestGenericDepth` gives `WB5009@4:10`.
- `TestPendingFeatures` passes with the Try and Throw rows.

```bash
go test ./internal/wasbas/prelude/ ./internal/wasbas/sema/ -count=1
```
Expected: both `ok`. Programs without templates never reach the new branches. `TestExpect/p4a_lambdas` and the prelude tests are unchanged.

- [ ] **Step 9: Format and vet**

```bash
gofmt -l internal/wasbas/sema
```
Expected: no output.

```bash
go vet ./internal/wasbas/sema/ ./internal/wasbas/lower/
```
Expected: no output.

- [ ] **Step 10: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): generics by cloning, inferred calls, WB2219/WB2220/WB2301/WB5009" -- internal/wasbas/testdata/sema/p4a_generics.bas internal/wasbas/sema/generics_test.go internal/wasbas/sema/generics.go internal/wasbas/sema/generic_calls.go internal/wasbas/sema/sema.go internal/wasbas/sema/symbols.go internal/wasbas/sema/classes.go internal/wasbas/sema/members.go internal/wasbas/sema/prelude.go internal/wasbas/sema/pending.go internal/wasbas/sema/pending_test.go
```
Expected:
- detect-changes lists the edited sema symbols and the two new files, and it is not `partial` or `truncated`. Re-run it if it is.
- The commit script prints the new commit hash.

**D6 check (C4).** I checked C4 against Task D6's records and tests again. There are no new change requests.
- `CallIntrinsic` goes on the CallExpr whose `Fun` is the identifier, or on the CallStmt with that `Name`. Names are case-insensitive. `Args` are in parameter order, and the `Result` values are Boolean, Integer and Void.
- `__Raise` takes an Integer, converted when needed.
- `TestPreludeIntrinsicsLowering`:
  - `List(Of Spot).Contains` reaches `__Equals` on a TYPE, so lowering builds `$eq_Spot`.
  - `Map(Of String, Integer)` reaches `__Hash` on a String, so lowering builds `$hash_str`.
  - `Queue.Dequeue` on an empty queue runs the statement `__Raise(5)` in `@prelude/collections.bas`.
- The twelve `gen_` programs use only the members of Part 0 §7.2. I traced each `.out` against the `collections.bas` below:
  - insertion order after replace, remove and re-add;
  - stable `Sort`;
  - `RemoveAll` count and order;
  - ring-buffer growth of `Queue`;
  - error 9 and error 5 cases.
- Only the three intrinsic names are claimed. Other `__` names stay plain names in prelude code, as Part E needs (for example `__stmt`).

### Task C4: Prelude intrinsics and the collections module

**Files:**
- Create: `internal/wasbas/prelude/collections.bas`
- Modify: `internal/wasbas/prelude/prelude.go`, `internal/wasbas/sema/prelude.go`
- Test: `internal/wasbas/prelude/prelude_test.go`

Part 0 §12 leaves C4's behaviour to D6's `gen_` programs (§12 names D5, but the programs are in D6). This task adds two checks of its own:
- the `collections` entry of `uses`, so `TestModulesCompile` checks every class against the API without a single diagnostic;
- `TestHashKeyType`, which tests the one intrinsic error a user can reach.

- [ ] **Step 1: Write the failing tests**

Edit: `internal/wasbas/prelude/prelude_test.go`
Old:
```go
var uses = map[string]string{
	"vec": "Dim a As Vec2 = Vec2(3, 4)\n" +
```
New:
```go
var uses = map[string]string{
	"collections": "Dim xs As New List(Of Integer)\n" +
		"xs.Add(3)\n" +
		"xs.Sort(Function(a, b) a - b)\n" +
		"Dim m As New Map(Of String, Integer)\n" +
		"m(\"a\") = xs(0)\n" +
		"Dim ks As List(Of String) = m.Keys()\n" +
		"Dim s As New Set(Of Long)\n" +
		"Dim q As New Queue(Of String)\n" +
		"q.Enqueue(\"x\")\n" +
		"Dim st As New Stack(Of Double)\n" +
		"st.Push(1.5)\n" +
		"Print xs.Count; ks(0); s.Add(4); q.Dequeue(); st.Pop()\n",
	"vec": "Dim a As Vec2 = Vec2(3, 4)\n" +
```

Edit: `internal/wasbas/prelude/prelude_test.go`
Old:
```go
func moduleKeys(res *sema.Result) string {
```
New:
```go
// TestHashKeyType checks the key rule of __Hash (Part 0 section 7.3): a class
// key gives exactly one error, WB2301 at the user's instantiation site, and its
// message names __Hash.
func TestHashKeyType(t *testing.T) {
	src := "Class Box\nEnd Class\nDim m As New Map(Of Box, Integer)()\nPrint m.Count\n"
	res := sema.CheckSource("main.bas", src, sema.DefaultOptions())
	var errs []diag.Diagnostic
	for _, d := range res.Diags {
		if d.Severity == diag.Error {
			errs = append(errs, d)
		}
	}
	got := render(errs)
	if !strings.HasPrefix(got, "WB2301 3:14 ") || strings.Count(got, "\n") != 1 || !strings.Contains(got, "'__Hash'") {
		t.Fatalf("errors:\n%s", got)
	}
}

func moduleKeys(res *sema.Result) string {
```

- [ ] **Step 2: Run the tests to see them fail**

```bash
go test ./internal/wasbas/prelude/ -run '(?i)(TestModulesCompile|TestHashKeyType)' -count=1
```
Expected: FAIL in `TestHashKeyType`. Its errors are not a single WB2301 at 3:14, because `Map` does not exist yet. `TestModulesCompile` still passes, because it only walks `prelude.Modules()`.

- [ ] **Step 3: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Modules" --direction upstream --repo .
```
Expected: `risk: UNKNOWN` or LOW. `Modules` is new since C1 and its name is generic. On HIGH or CRITICAL, stop and report the callers. On UNKNOWN, confirm the callers with:

```bash
git grep -n "prelude.Modules()" -- internal/wasbas
git grep -n "exprHandlers = append\|stmtHandlers = append" -- internal/wasbas/sema
```
Expected:
- **First command:** `internal/wasbas/sema/prelude.go` (`preludeModules`) and `internal/wasbas/prelude/prelude_test.go` (`TestModulesCompile`).
- **Second command:** the registrations of Parts B and C, among them `generic_calls.go` and `lambdas.go`.

In `internal/wasbas/sema/prelude.go` this task only extends the import block and adds new functions with an `init`. No existing function changes.

The new handlers decline every node outside a prelude file, so user programs follow the same paths as before. `prelude.go` sorts after `generic_calls.go`, `generics.go`, `lambdas.go` and `pending.go`, so its `init` prepends last. That puts `intrinsicExpr` and `intrinsicStmt` first, as C3 noted.

- [ ] **Step 4: Write the collections module**

File: `internal/wasbas/prelude/collections.bas`
```basic
' collections.bas: the generic collections of the prelude (Part 0 section 7.2).
' Insertion order is preserved everywhere, so iteration is deterministic.
' __Equals, __Hash and __Raise are the prelude intrinsics (section 7.3).

Public Class List(Of T)
    Private buf() As T
    Private cnt As Integer

    Public Sub New()
    End Sub

    Public ReadOnly Property Count As Integer
        Get
            Return cnt
        End Get
    End Property

    Public Default Property Item(index As Integer) As T
        Get
            If index < 0 OrElse index >= cnt Then __Raise(9)
            Return buf(index)
        End Get
        Set(value As T)
            If index < 0 OrElse index >= cnt Then __Raise(9)
            buf(index) = value
        End Set
    End Property

    Public Sub Add(item As T)
        Grow(cnt + 1)
        buf(cnt) = item
        cnt += 1
    End Sub

    Public Sub Insert(index As Integer, item As T)
        Dim i As Integer
        If index < 0 OrElse index > cnt Then __Raise(9)
        Grow(cnt + 1)
        For i = cnt To index + 1 Step -1
            buf(i) = buf(i - 1)
        Next
        buf(index) = item
        cnt += 1
    End Sub

    Public Sub RemoveAt(index As Integer)
        Dim i As Integer
        If index < 0 OrElse index >= cnt Then __Raise(9)
        For i = index To cnt - 2
            buf(i) = buf(i + 1)
        Next
        cnt -= 1
    End Sub

    Public Function Remove(item As T) As Boolean
        Dim i As Integer = IndexOf(item)
        If i < 0 Then Return False
        RemoveAt(i)
        Return True
    End Function

    ' RemoveAll calls match once per item, in order, and keeps the order of
    ' the items it keeps.
    Public Function RemoveAll(match As Function(T) As Boolean) As Integer
        Dim kept As Integer
        Dim gone As Integer
        Dim i As Integer
        For i = 0 To cnt - 1
            If Not match(buf(i)) Then
                buf(kept) = buf(i)
                kept += 1
            End If
        Next
        gone = cnt - kept
        cnt = kept
        Return gone
    End Function

    Public Sub Clear()
        Erase buf
        cnt = 0
    End Sub

    Public Function Contains(item As T) As Boolean
        Return IndexOf(item) >= 0
    End Function

    Public Function IndexOf(item As T) As Integer
        Dim i As Integer
        For i = 0 To cnt - 1
            If __Equals(buf(i), item) Then Return i
        Next
        Return -1
    End Function

    ' Sort is a bottom-up merge sort. It is stable: on a tie the item of the
    ' left run goes first.
    Public Sub Sort(compare As Function(T, T) As Integer)
        Dim tmp() As T
        Dim stride As Integer = 1
        Dim lo As Integer
        Dim md As Integer
        Dim hi As Integer
        Dim i As Integer
        Dim j As Integer
        Dim k As Integer
        If cnt < 2 Then Return
        ReDim tmp(cnt - 1)
        Do While stride < cnt
            lo = 0
            Do While lo < cnt
                md = lo + stride
                If md > cnt Then md = cnt
                hi = md + stride
                If hi > cnt Then hi = cnt
                i = lo
                j = md
                For k = lo To hi - 1
                    If i < md AndAlso (j >= hi OrElse compare(buf(i), buf(j)) <= 0) Then
                        tmp(k) = buf(i)
                        i += 1
                    Else
                        tmp(k) = buf(j)
                        j += 1
                    End If
                Next
                lo = hi
            Loop
            For k = 0 To cnt - 1
                buf(k) = tmp(k)
            Next
            stride *= 2
        Loop
    End Sub

    Public Function ToArray() As T()
        Dim res() As T
        Dim i As Integer
        If cnt > 0 Then
            ReDim res(cnt - 1)
            For i = 0 To cnt - 1
                res(i) = buf(i)
            Next
        End If
        Return res
    End Function

    ' Grow makes room for n items by doubling the storage (8 at least).
    Private Sub Grow(n As Integer)
        Dim size As Integer = UBound(buf) + 1
        If n <= size Then Return
        size *= 2
        If size < 8 Then size = 8
        ReDim Preserve buf(size - 1)
    End Sub
End Class

' Map keeps its entries in insertion order in ks, vs, hs (hash) and live.
' heads (per bucket) and nxt (per entry) chain the entries of a bucket; both
' hold an entry index + 1, so 0 ends a chain. Remove only clears live; Rebuild
' drops the removed entries when the arrays are full.
Public Class Map(Of K, V)
    Private ks() As K
    Private vs() As V
    Private hs() As Integer
    Private nxt() As Integer
    Private live() As Boolean
    Private heads() As Integer
    Private used As Integer
    Private cnt As Integer

    Public Sub New()
        Clear()
    End Sub

    Public ReadOnly Property Count As Integer
        Get
            Return cnt
        End Get
    End Property

    Public Default Property Item(key As K) As V
        Get
            Dim i As Integer = Find(key, __Hash(key))
            If i < 0 Then __Raise(9)
            Return vs(i)
        End Get
        Set(value As V)
            Dim h As Integer = __Hash(key)
            Dim i As Integer = Find(key, h)
            If i >= 0 Then
                vs(i) = value
            Else
                Append(key, value, h)
            End If
        End Set
    End Property

    Public Function ContainsKey(key As K) As Boolean
        Return Find(key, __Hash(key)) >= 0
    End Function

    Public Function GetOrDefault(key As K, fallback As V) As V
        Dim i As Integer = Find(key, __Hash(key))
        If i < 0 Then Return fallback
        Return vs(i)
    End Function

    Public Function Remove(key As K) As Boolean
        Dim i As Integer = Find(key, __Hash(key))
        If i < 0 Then Return False
        live(i) = False
        cnt -= 1
        Return True
    End Function

    Public Sub Clear()
        ReDim ks(7)
        ReDim vs(7)
        ReDim hs(7)
        ReDim nxt(7)
        ReDim live(7)
        ReDim heads(7)
        used = 0
        cnt = 0
    End Sub

    Public Function Keys() As List(Of K)
        Dim res As New List(Of K)
        Dim i As Integer
        For i = 0 To used - 1
            If live(i) Then
                res.Add(ks(i))
            End If
        Next
        Return res
    End Function

    Public Function Values() As List(Of V)
        Dim res As New List(Of V)
        Dim i As Integer
        For i = 0 To used - 1
            If live(i) Then
                res.Add(vs(i))
            End If
        Next
        Return res
    End Function

    ' Find returns the entry index of key (hash h), or -1.
    Private Function Find(key As K, h As Integer) As Integer
        Dim i As Integer = heads(Slot(h)) - 1
        Do While i >= 0
            If live(i) AndAlso hs(i) = h AndAlso __Equals(ks(i), key) Then Return i
            i = nxt(i) - 1
        Loop
        Return -1
    End Function

    Private Function Slot(h As Integer) As Integer
        Dim b As Integer = h Mod (UBound(heads) + 1)
        If b < 0 Then b += UBound(heads) + 1
        Return b
    End Function

    Private Sub Append(key As K, value As V, h As Integer)
        Dim b As Integer
        If used > UBound(ks) Then Rebuild()
        b = Slot(h)
        ks(used) = key
        vs(used) = value
        hs(used) = h
        live(used) = True
        nxt(used) = heads(b)
        heads(b) = used + 1
        used += 1
        cnt += 1
    End Sub

    ' Rebuild moves the live entries to the front in their order, sizes the
    ' arrays to at least twice the live entries plus one, and relinks them.
    Private Sub Rebuild()
        Dim n As Integer
        Dim i As Integer
        Dim b As Integer
        Dim size As Integer = 8
        For i = 0 To used - 1
            If live(i) Then
                ks(n) = ks(i)
                vs(n) = vs(i)
                hs(n) = hs(i)
                n += 1
            End If
        Next
        Do While size < 2 * (n + 1)
            size *= 2
        Loop
        used = n
        ReDim Preserve ks(size - 1)
        ReDim Preserve vs(size - 1)
        ReDim Preserve hs(size - 1)
        ReDim nxt(size - 1)
        ReDim live(size - 1)
        ReDim heads(size - 1)
        For i = 0 To n - 1
            b = Slot(hs(i))
            live(i) = True
            nxt(i) = heads(b)
            heads(b) = i + 1
        Next
    End Sub
End Class

Public Class Set(Of T)
    Private items As New Map(Of T, Boolean)

    Public Sub New()
    End Sub

    Public ReadOnly Property Count As Integer
        Get
            Return items.Count
        End Get
    End Property

    Public Function Add(item As T) As Boolean
        If items.ContainsKey(item) Then Return False
        items(item) = True
        Return True
    End Function

    Public Function Contains(item As T) As Boolean
        Return items.ContainsKey(item)
    End Function

    Public Function Remove(item As T) As Boolean
        Return items.Remove(item)
    End Function

    Public Sub Clear()
        items.Clear()
    End Sub

    Public Function ToList() As List(Of T)
        Return items.Keys()
    End Function
End Class

' Queue is a ring buffer: the items are buf(head), buf(head + 1), ... modulo
' the buffer size.
Public Class Queue(Of T)
    Private buf() As T
    Private head As Integer
    Private cnt As Integer

    Public Sub New()
    End Sub

    Public ReadOnly Property Count As Integer
        Get
            Return cnt
        End Get
    End Property

    Public Sub Enqueue(item As T)
        If cnt > UBound(buf) Then Grow()
        buf((head + cnt) Mod (UBound(buf) + 1)) = item
        cnt += 1
    End Sub

    Public Function Dequeue() As T
        Dim v As T
        If cnt = 0 Then __Raise(5)
        v = buf(head)
        head = (head + 1) Mod (UBound(buf) + 1)
        cnt -= 1
        Return v
    End Function

    Public Function Peek() As T
        If cnt = 0 Then __Raise(5)
        Return buf(head)
    End Function

    Public Sub Clear()
        Erase buf
        head = 0
        cnt = 0
    End Sub

    ' Grow copies the items in order into a larger buffer that starts at 0.
    Private Sub Grow()
        Dim size As Integer = UBound(buf) + 1
        Dim fresh() As T
        Dim i As Integer
        ReDim fresh(2 * size + 7)
        For i = 0 To cnt - 1
            fresh(i) = buf((head + i) Mod size)
        Next
        buf = fresh
        head = 0
    End Sub
End Class

Public Class Stack(Of T)
    Private buf() As T
    Private cnt As Integer

    Public Sub New()
    End Sub

    Public ReadOnly Property Count As Integer
        Get
            Return cnt
        End Get
    End Property

    Public Sub Push(item As T)
        If cnt > UBound(buf) Then
            ReDim Preserve buf(2 * cnt + 7)
        End If
        buf(cnt) = item
        cnt += 1
    End Sub

    Public Function Pop() As T
        If cnt = 0 Then __Raise(5)
        cnt -= 1
        Return buf(cnt)
    End Function

    Public Function Peek() As T
        If cnt = 0 Then __Raise(5)
        Return buf(cnt - 1)
    End Function

    Public Sub Clear()
        Erase buf
        cnt = 0
    End Sub
End Class
```

Notes on the module:
- **Public API:** the members of §7.2 with their parameter names (`item`, `index`, `key`, `fallback`, `match`, `compare`), since named arguments use them. The helpers are Private.
- **Shadowing:** a parameter `item` hides the property `Item` inside its method, the way `x` hides `X` in `vec.bas`. The module never uses `Item` internally.
- **`__Raise` placement:** every `__Raise` is followed by a `Return` on the same path, so no Function lacks a return value. WB3003 would be dropped inside instances anyway.
- **Arrays:** they are references and `ReDim`/`Erase` change them in place (D4). No member returns or receives `buf`. `ToArray`, `Keys`, `Values` and `ToList` always build new objects.
- **Map buckets:** the bucket is `h Mod size`, corrected to be non-negative, so negative hashes and the Long fold collisions (D6 `gen_map_key_kinds`) end up in valid buckets. Equal hashes are told apart by `__Equals`.
- **Set:** `Set(Of T)` instantiates `Map(Of T, Boolean)`, and through `Keys` also `List(Of T)`. That is a depth of 3, well under the limit of 16.

- [ ] **Step 5: Add the module to the prelude package**

Edit: `internal/wasbas/prelude/prelude.go`
Old:
```go
//go:embed vec.bas
var vecText string
```
New:
```go
//go:embed collections.bas
var collectionsText string

//go:embed vec.bas
var vecText string
```

Edit: `internal/wasbas/prelude/prelude.go`
Old:
```go
	return []Module{
		{Name: "vec", Path: "@prelude/vec.bas", Text: vecText, Names: []string{"Vec2", "Vec3"}},
	}
```
New:
```go
	return []Module{
		{Name: "collections", Path: "@prelude/collections.bas", Text: collectionsText, Names: []string{"List", "Map", "Set", "Queue", "Stack"}},
		{Name: "vec", Path: "@prelude/vec.bas", Text: vecText, Names: []string{"Vec2", "Vec3"}},
	}
```

Part E later puts the `exceptions` row first, which gives the order of §7.1.

- [ ] **Step 6: Check the intrinsics in sema**

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/prelude"
	"aurago/internal/wasbas/source"
)
```
New:
```go
import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/prelude"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)
```

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
	out = append(out, files...)
	return append(out, c.preludeFiles...)
}
```
New:
```go
	out = append(out, files...)
	return append(out, c.preludeFiles...)
}

// Intrinsics (Part 0 section 7.3). __Equals, __Hash and __Raise exist only in
// prelude files. User code gets WB2001 for every "__" name (scanIdents); other
// "__" names are plain names in prelude code. A call is recorded as
// Call{Kind: CallIntrinsic, Args, Result} under the CallExpr or the CallStmt,
// with Args in parameter order. This file sorts after the other Part C files,
// so its init prepends last and these handlers run first.

func init() {
	exprHandlers = append([]func(*checker, ast.Expr) (types.Type, bool){(*checker).intrinsicExpr}, exprHandlers...)
	stmtHandlers = append([]func(*checker, ast.Stmt) bool{(*checker).intrinsicStmt}, stmtHandlers...)
}

// intrinsics holds the parameter count and the result of each intrinsic, by
// case-folded name.
var intrinsics = map[string]struct {
	params int
	result types.Type
}{
	"__equals": {2, types.TBoolean},
	"__hash":   {1, types.TInteger},
	"__raise":  {1, types.TVoid},
}

// intrinsicExpr checks "__Name(args)" in an expression of a prelude file. Like
// objectExpr it reads and clears c.stmtCall.
func (c *checker) intrinsicExpr(e ast.Expr) (types.Type, bool) {
	call, ok := e.(*ast.CallExpr)
	if !ok {
		return nil, false
	}
	id, ok := call.Fun.(*ast.Ident)
	if !ok || !c.intrinsicName(id) {
		return nil, false
	}
	return c.intrinsic(call, id, call.Args, c.claimStmtCall()), true
}

// intrinsicStmt checks the statements "__Name args" and "__Name(args)" of a
// prelude file.
func (c *checker) intrinsicStmt(s ast.Stmt) bool {
	cs, ok := s.(*ast.CallStmt)
	if !ok || cs.Qual != nil || cs.Name == nil || !c.intrinsicName(cs.Name) {
		return false
	}
	c.intrinsic(cs, cs.Name, cs.Args, false)
	return true
}

// intrinsicName reports whether id names an intrinsic inside a prelude file.
// Instance clones keep the template's positions, so their calls qualify too.
func (c *checker) intrinsicName(id *ast.Ident) bool {
	_, ok := intrinsics[fold(id.Name)]
	return ok && c.preludeIDs[id.S.Start.File]
}

// intrinsic checks the call of intrinsic id and records it under node. A wrong
// argument count is WB2010. __Equals converts its second operand to the type of
// the first (change request 7). __Hash takes a number, Boolean, String or enum,
// else WB2103 with op "__Hash" (WB2301 inside an instance). __Raise takes an
// Integer and has no value: WB2005 when inExpr.
func (c *checker) intrinsic(node ast.Node, id *ast.Ident, args []ast.Expr, inExpr bool) types.Type {
	spec := intrinsics[fold(id.Name)]
	if len(args) != spec.params || countArgs(args) != len(args) {
		c.report("WB2010", id.S, "name", id.Name, "expected", strconv.Itoa(spec.params), "got", strconv.Itoa(countArgs(args)))
		c.exprs(args)
		return nil
	}
	t := c.expr(args[0])
	ok := !bad(t)
	switch fold(id.Name) {
	case "__equals":
		ok = c.coerce(args[1], c.expr(args[1]), t, ctxConvert) && ok
	case "__hash":
		if ok && !hashable(t) {
			c.report("WB2103", args[0].Span(), "op", "__Hash", "type", t.String())
			ok = false
		}
	default:
		ok = c.coerce(args[0], t, types.TInteger, ctxConvert)
	}
	if !ok {
		return nil
	}
	n := len(args)
	c.info.Calls[node] = &Call{Kind: CallIntrinsic, Args: args, Defaults: make([]*types.ConstValue, n), ByRefOut: make([]bool, n), Result: spec.result}
	if inExpr && spec.result.Kind() == types.Void {
		c.report("WB2005", id.S, "name", id.Name)
		return nil
	}
	return spec.result
}

// hashable reports whether __Hash takes a value of type t (Part 0 section 7.3).
func hashable(t types.Type) bool {
	switch t.Kind() {
	case types.Integer, types.Long, types.Single, types.Double, types.Boolean, types.String, types.Enum:
		return true
	}
	return false
}
```

Notes:
- `coerce` returns false without a report when a type is invalid, so an operand that already failed adds nothing.
- The WB2103 of `__Hash` goes through `report`. Inside an instance, `redirect` wraps it as WB2301 at the user's site. Every error of that instance lands on the same site, so only one WB2301 is kept there.
- Templates are never checked, so the intrinsics run only in instance clones and in non-generic prelude code.

- [ ] **Step 7: Run the tests**

```bash
go test ./internal/wasbas/prelude/ ./internal/wasbas/sema/ -count=1
```
Expected: both `ok`.
- `TestModulesCompile/collections` instantiates `List(Of Integer)`, `List(Of String)`, `List(Of Long)`, `Map(Of String, Integer)`, `Map(Of Long, Boolean)`, `Set(Of Long)`, `Queue(Of String)` and `Stack(Of Double)` without a single diagnostic.
- `TestInclusionScan` case 1 now also pins that the `Set` accessor keyword does not include the collections module (Part B change request 5).
- `TestHashKeyType` gives exactly one error: `WB2301 3:14 Error in Map(Of Box, Integer): Operator '__Hash' is not defined for Box`.

If `TestModulesCompile` reports WB2001 for `__Equals`, `__Hash` or `__Raise`, another handler claimed the call before `intrinsicExpr`. Check the registration order from Step 3.

```bash
go test ./internal/wasbas/examples/ -run 'TestDemos/all/hanoi' -count=1
```
Expected: `ok`. The hanoi demo has an array named `stack`, so it now includes the collections module. The prelude file follows the user file, and its class templates are left out of the module body (change request 2). The user's statement ids, the demo's output and its builds therefore stay the same.

On failure, stop and report the output. Do not change lowering in this task.

- [ ] **Step 8: Format and vet**

```bash
gofmt -l internal/wasbas/sema internal/wasbas/prelude
```
Expected: no output.

```bash
go vet ./internal/wasbas/sema/ ./internal/wasbas/prelude/
```
Expected: no output.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): prelude collections and intrinsics" -- internal/wasbas/prelude/collections.bas internal/wasbas/prelude/prelude.go internal/wasbas/prelude/prelude_test.go internal/wasbas/sema/prelude.go
```
Expected:
- `detect-changes` lists the new sema functions, the `Modules` edit and the new `.bas` file. It must not be `partial` or `truncated`; re-run it if it is.
- The commit script prints the new commit hash.

## Self-review

**Spec coverage (Part 0):**
- **P4a-8, §7.1** (prelude package, inclusion scan, modules ahead of user modules, prelude files after user files, lookup order, index and diagnostic filters): C1. C4 adds the `collections` row.
- **§7.2:** `vec.bas` comes from C1, and `collections.bas` from C4, member for member, with an explicit `Sub New()`.
- **§7.3:** C4 checks the intrinsics. C1's `scanIdents` makes `__` names WB2001 in user code.
- **P4a-15, P4a-16, §4.9** (lambdas, captures, function types, closure calls): C2.
- **P4a-9, §4.10** (templates, cloning, inference, WB2219, WB2220, WB2301, WB5009): C3.
- **§12 rows:**
  - C1: `TestModulesCompile`, `TestInclusionScan` (2 cases).
  - C2: `p4a_lambdas.bas`.
  - C3: `p4a_generics.bas` and `TestGenericDepth`.
  - C4: D6's `gen_` programs, plus the `collections` entry of `uses` and `TestHashKeyType`.

**Change requests:**

| # | Topic | Task |
|---|---|---|
| 1 | `uses` programs | C1, C4 |
| 2 | prelude files in `Result.Files`, templates left out of the body | C1 |
| 3 | lambda parameter and result errors | C2 |
| 4 | Shared initializers in generic classes | C3 |
| 5 | WB2301 and WB5009 details | C3 |
| 6 | generic functions | C3 |
| 7 | `__Equals` operands | C4 |
| 8 | closure call statements | C2 |
| 9 | index | C1, C3 |
| 10 | accepted, D6 to be revised | C3 |
| 11 | accepted | C3 |

**Placeholder scan:** none. Every new file is given in full. Every edit quotes text as it stands after Parts A and B and the earlier C tasks. Every command has an Expected line.

**Type consistency:**
- **Checker state:** `preludeState` (C1), `lambdaState` (C2) and `genericState` (C3) are embedded in `checker`. `c.inst` and `instOf` come from C3. `redirect` and `hiddenSym` (C1, replaced in C3) use `inTemplate` and `wrap`; `wrap` reports through `add` (C3).
- **Generics:** `genericDecl` and `instantiate` are in `generics.go`. `claimStmtCall` is defined in `generic_calls.go` and used by C4's `intrinsicExpr`.
- **Call records:** `Info.Lambdas` comes from C2. `CallClosure` and `CallIntrinsic` (B2 constants) are keyed on the CallExpr or CallStmt, as D5 and D6 read them.
- **Prelude package:** `prelude.Module{Name, Path, Text, Names}` and `Modules()` (C1) match the C4 row.
- **Existing helpers:** `countArgs`, `coerce`, `ctxConvert`, `bad` and `fold` are used with their current signatures.
- **C4 names:** `intrinsicExpr`, `intrinsicStmt`, `intrinsicName`, `intrinsic`, `intrinsics` and `hashable` are new in package sema and clash with nothing in Parts B and C.
- **File sizes:** `sema/prelude.go` stays near 300 lines and `collections.bas` near 430 lines, both under the 800-line limit.
