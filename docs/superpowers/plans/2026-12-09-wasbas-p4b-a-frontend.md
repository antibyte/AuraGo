# WasBas P4b — Part A: Front end

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Teach the WasBas front end the QB dialect of P4b. That covers five things:
- a per-file dialect carrier;
- the QB lexer rules;
- the QB AST nodes;
- a parser for the QB statements and declarations of Part 0 §4.1–§4.6 and §4.10;
- the WB4004 diagnostics for QB-only forms in modern files, together with the handbook passages those flips break.

**Architecture:**
- **Dialect.** `source.File.Dialect` comes from line 1 (`'$DIALECT: QB`) or from a caller default. The lexer and the parser read it from the file, so no signature changes.
- **New files.** QB-only code goes into new files: `source/dialect.go`, `lexer/qb.go`, `ast/qb.go`, `parser/qb_stmt.go`, `parser/qb_decl.go` and `qbwords/qbwords.go`.
- **Hooks.** Existing files get small hooks guarded by the dialect, so modern files tokenize and parse exactly as before.
- **Statement words.** QB statement words are not keywords. In QB files the parser recognizes them at the start of a statement. It looks up unsupported words in the `qbwords` table, which sema also uses for names in expressions.

**Tech Stack:**
- Go 1.27, standard library only, module `aurago`.
- WasBas packages `source`, `lexer`, `ast`, `parser`, `format`, `diag` and `sema`.
- Golden files under `internal/wasbas/testdata/`.
- The handbook build `node scripts/wasbas-manual/build.mjs --html-only`.

**Files:**

*Task A1: dialect carrier and QB lexer rules*
- `internal/wasbas/source/dialect.go` (create): `Dialect`, `DialectModern`, `DialectQB`, `DetectDialect`.
- `internal/wasbas/source/dialect_test.go` (create): `DetectDialect` on 4 inputs, plus the `Add`/`AddWithDialect` defaults.
- `internal/wasbas/source/source.go` (modify): `File.Dialect`; `Add` now calls the new `AddWithDialect`.
- `internal/wasbas/lexer/qb.go` (create): the 26 IDENT words, `INPUT$`, the raw `DATA` scan and the QB literal limits.
- `internal/wasbas/lexer/qb_test.go` (create): token kinds of a 6-line QB file, and the literal limits.
- `internal/wasbas/lexer/lexer.go` (modify): `qb` state and hooks in `ident`, `punct` and `metacommand`.
- `internal/wasbas/lexer/token.go` (modify): token kinds `HASH` and `DATATEXT`.
- `internal/wasbas/lexer/number.go` (modify): QB literal-limit hook in `finishNumber`.

*Task A2: AST nodes, fields, Clone and Inspect*
- `internal/wasbas/ast/qb.go` (create): the QB nodes, the `QBNeed` bits, `inspectQB` and `letterRangesText`.
- `internal/wasbas/ast/ast.go` (modify): `File.Dialect` and `File.QBNeeds`.
- `internal/wasbas/ast/expr.go` (modify): `Ident.Suffix` doc.
- `internal/wasbas/ast/stmt.go` (modify):
  - `TypeRef.Fixed`;
  - `ProcDecl.Static` and `DefFn`;
  - `PrintStmt.File` and `Using`;
  - `InputStmt.File` and `LineInputStmt.File`;
  - `DataItem.Raw`;
  - docs.
- `internal/wasbas/ast/print.go` (modify): scalars for `uint32` and `[]LetterRange`. Without them the printer panics.
- `internal/wasbas/ast/walk.go` (modify): the new fields, and the `inspectQB` fallback.
- `internal/wasbas/ast/clone_test.go` (modify): Clone and Inspect over a QB file.

*Task A3: parser QB statements*
- `internal/wasbas/qbwords/qbwords.go` (create): unsupported QB words with their codes, and the supported QB statement words.
- `internal/wasbas/parser/qb_stmt.go` (create):
  - the QB statements of §4.2, §4.5 and §4.6;
  - the statement-word dispatch;
  - the label rule;
  - the `NEXT a, b` split.
- `internal/wasbas/parser/control.go` (modify): `THEN n`, `ELSE n` and `IF … GOTO` hooks.
- `internal/wasbas/testdata/parse/qb_stmt.bas` and `qb_stmt.ast` (create): parse golden.
- `internal/wasbas/testdata/sema/qb_parse.bas` (create): QB statement diagnostics.

*Task A4: parser QB declarations*
- `internal/wasbas/parser/qb_decl.go` (create): the QB declarations of §4.3, plus `DATA` items (§4.4).
- `internal/wasbas/parser/decl.go` (modify): hooks in `parseDim`, `procDecl` and `parseParam`.
- `internal/wasbas/parser/typeref.go` (modify): `STRING * n` hook.
- `internal/wasbas/parser/class.go` (modify): `LINE` as a member name in declarations.
- `internal/wasbas/testdata/parse/qb_decl.bas` and `qb_decl.ast` (create): parse golden.
- `internal/wasbas/testdata/sema/qb_parse.bas` (modify): gains WB1033.
- `internal/wasbas/format/format.go` (modify): a QB file comes back unchanged.
- `internal/wasbas/format/format_test.go` (modify): one QB format test.

*Task A5: WB4004 flips, pins and handbook fixes*
- `internal/wasbas/sema/symbols.go` (modify): `declSuffix` gives WB4004.
- `internal/wasbas/sema/sema_test.go` (modify): pin `Dim n% As Integer`.
- `internal/wasbas/testdata/sema/sema_names.bas` (modify): the same pin.
- `internal/wasbas/testdata/sema/qb_modern.bas` (create): WB4004 at its four sites.
- Handbook sources under `documentation/wasbas-manual/en/` (modify): the WB4001 → WB4004 examples and prose, plus the `'$DIALECT` and On Error passages.
- `ui/wasbas-manual/` (modify): output of `--html-only` (rule P4b-23).

*Files touched by more than one task*
- `internal/wasbas/parser/stmt.go` (modify):
  - A1: `metacommand` accepts QB and MODERN.
  - A3: statement hooks and `metacommand`.
  - A4: `parseData` and `parseOption`.
  - A5: WB4004.
- `internal/wasbas/parser/parser_test.go` (modify): `'$DIALECT` pins in A1; GoSub pins in A5.
- `internal/wasbas/parser/parser.go` (modify): A2 sets `ast.File.Dialect`; A3 adds the `qb` state and calls the `NEXT a, b` split.
- `internal/wasbas/parser/expr.go` (modify): bare `ERR` (A3); `LINE` member name (A4).
- `internal/wasbas/sema/coverage_test.go` (modify, A3, A4, A5): delete each task's codes from B0's `pending` set (CR-A8).

---

## Contract for later parts

This section fixes what Parts B–L may rely on. Every name below exists after the task in brackets.

### C.1 Dialect carrier (A1)

```go
// package source
type Dialect uint8

const (
	DialectModern Dialect = iota // the zero value
	DialectQB
)

func (d Dialect) String() string                // "modern" or "qb"
func DetectDialect(text string) (Dialect, bool) // §4.1; see below
func (fs *FileSet) Add(path, text string) *File // = AddWithDialect(path, text, DialectModern)
func (fs *FileSet) AddWithDialect(path, text string, def Dialect) *File

type File struct {
	ID      int
	Path    string
	Text    string
	Dialect Dialect
	// unexported fields
}
```

**What `DetectDialect` matches.** It works on line 1 of `text`:
- Line 1 is the text up to the first LF, with a trailing CR removed.
- A UTF-8 BOM `"\xef\xbb\xbf"` and leading spaces and tabs are removed.
- The line must then read: `'`, optional spaces, `$DIALECT` (any case), optional blanks, `:`, optional blanks, a word W, optional blanks.

**What it returns:**

| W | Result |
|---|---|
| `QB` | `(DialectQB, true)` |
| `MODERN` | `(DialectModern, true)` |
| `DEFAULT` | `(DialectModern, true)` (CR-A1) |
| any other line | `(DialectModern, false)` |

**How a file gets its dialect.** `AddWithDialect` uses the detected dialect when the second result is true. Otherwise it uses `def`.
- B2 passes the manifest default.
- Prelude callers keep `Add`. A prelude file must never start with `'$DIALECT: QB`.

**Bad `'$DIALECT` lines.** The parser reports a bad value on line 1, and any `'$DIALECT` on another line (A3, §C.6).

### C.2 Tokens and the QB lexer state (A1)

**New token kinds.** They sit between `COLONEQ` and the keywords. They occur only in QB files.

| Kind | `String()` | Text | Span |
|---|---|---|---|
| `HASH` | `#` | `"#"` | the `#` |
| `DATATEXT` | `DATATEXT` | the raw item, trimmed of blanks; may be `""` | trimmed text. An empty item is zero-width at its stop character (`,`, `:` or the line end). |

**Lexer state.** The unexported `lexer.qb` field is `f.Dialect == source.DialectQB`. `Tokenize(f)` keeps its signature, and the keyword table and `Keywords()` do not change.

**Rules in QB files** (modern files keep every current rule):

1. **26 keywords lex as `IDENT`.** These are `AndAlso Catch Class Continue CType DirectCast Enum False Finally Implements Import Inherits Interface IsNot Me MyBase New Nothing Operator OrElse Property Throw True Try TryCast TypeOf`.
   - The text is as written, with an optional type suffix.
   - So a QB file never contains Class, Interface, Enum, Property, Operator, Try, Throw, Import, lambda-with-New, `Me` or `MyBase` nodes, and it has no `True` or `False` literals.
2. **The `&` suffix.** An `&` directly after an identifier character is that identifier's suffix: `a&` is `IDENT a` with suffix `&`. Elsewhere `&` is unchanged.
3. **`INPUT$`.** `INPUT` directly followed by `$` is `IDENT` with suffix `$`. The text is the word as written (e.g. `"INPUT"`), like every IDENT.
4. **`?`** is `PRINT`. This is unchanged and true in both dialects.
5. **`#`.** A `#` that is not a name or number suffix is `HASH`. In modern files it is still WB1001.
6. **`DATA`.** After the `DATA` keyword, the rest of the statement is scanned raw, up to the line end or a `:` outside quotes.
   - A quoted item gives `STRING`.
   - Any other item gives one `DATATEXT`.
   - `COMMA` separates the items.
   - A `'` inside the items is data.
   - `DATA` alone gives one empty `DATATEXT`.
7. **`'$INCLUDE`** at line start gives `METACMD`, so the parser can report WB4103 (CR-A11). In modern files it is still WB1006.
8. **Integer literal limits** (WB1004 `type` text in brackets):

   | Literal | Decimal limit | Based limit (`&H`, `&O`, `&B`) |
   |---|---|---|
   | `%` | 32768 (`Short`) | &HFFFF (`Short`) |
   | `&` | 2^31 (`Integer`) | &HFFFFFFFF (`Integer`) |
   | no suffix | none (see below) | &HFFFFFFFF (`Integer`) |

   - The decimal limits 32768 and 2^31 exist only so that a leading minus gives the minimum. Sema (B2) rejects them when they are not negated.
   - An unsuffixed decimal integer that does not fit 64 bits lexes as `FLOAT` (P4b-8 makes it a Double; CR-A12).
   - Values from 2^63 to 2^64−1 stay `INT`. B2 types them.

### C.3 AST declarations (A2; final)

`internal/wasbas/ast/qb.go`:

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

// QBNeed bits of File.QBNeeds (P4c): QBNeedScreen for SCREEN, PSET, PRESET,
// graphics LINE, CIRCLE, PAINT, DRAW, PALETTE and POINT; QBNeedSound for
// SOUND and PLAY.
const (
	QBNeedScreen uint32 = 1 << iota
	QBNeedSound
)
```

**Changed nodes** (field order is final; Fprint prints in this order):

```go
type File struct {
	Base
	Source  *source.File
	Dialect source.Dialect // copied from Source by ParseFile; printed as dialect=qb only for QB files
	QBNeeds uint32         // P4c; Fprint key qBNeeds
	Body    []Stmt
}
type TypeRef struct {
	Base
	Qual  *Ident       // module of Mod.Name
	Name  *Ident       // nil for a function type
	Args  []*TypeRef   // (Of A, B)
	Rank  int          // trailing "()" = 1, "(,)" = 2 ...; 0 = not an array type
	Func  *FuncTypeRef // Function(...) As R / Sub(...)
	Fixed Expr         // QB "STRING * n": the length n (Name is String); nil otherwise
}
// ProcDecl gains, after Abstract:
	Static     bool   // QB: SUB or FUNCTION ... STATIC
	DefFn      bool   // QB: a single-line DEF FN; Body is one ReturnStmt
type PrintStmt struct {
	Base
	File  Expr // QB PRINT # (P4c); nil = console
	Using Expr // QB PRINT USING format; nil = plain Print
	Items []*PrintItem
}
// InputStmt and LineInputStmt gain File Expr as their first field (P4c; nil = keyboard).
type DataItem struct {
	Base
	String bool
	Raw    bool // unquoted QB item; Text is the trimmed text as written
	Text   string
}
```

In the real files these trailing comments become doc comments wherever gofmt alignment would otherwise change. Field names and order are as shown.

**Fprint, Clone and Inspect:**
- `Ident.Suffix` may be `% & ! # $` in QB files.
- Fprint prints `[]LetterRange` as one scalar, `ranges="a-z,i"`.
- `Clone` copies every new node and field. `LetterRange` values are copied, not shared.
- `Inspect` visits:
  - `PrintStmt`: File, Using, Items;
  - `InputStmt`: File, Prompt, Targets;
  - `LineInputStmt`: File, Prompt, Target;
  - `TypeRef`: Qual, Name, Args, Func, Fixed;
  - each QB node: its child fields in declaration order.
- P4c's `OpenStmt`, `CloseStmt` and `KillStmt` (J2) go into `ast/qb.go` and get a case in `inspectQB`.

### C.4 Which construct gives which node (A3, A4)

The table covers QB files unless it says otherwise. *Span* means `Base.S`. Statement spans run from the first token to the last consumed token, as for every existing statement.

| Source | Node | Notes on spans and fields |
|---|---|---|
| `GOSUB lbl` | `GoSubStmt{Label}` | `Label` is an `Ident` with the label token's span. A line number gives `Name: "100"`. |
| `RETURN` / `RETURN lbl` | `GoSubReturnStmt{Label}` | Always, also inside SUB/FUNCTION. QB files never produce `ReturnStmt` except inside a DEF FN, and never WB1022–WB1024. |
| `ON e GOTO l1, l2` / `ON e GOSUB …` | `OnGoToStmt{Index, GoSub, Labels}` | |
| `ON [LOCAL] ERROR GOTO lbl` | `OnErrorStmt{Label}` | `LOCAL` is accepted and dropped. |
| `ON ERROR GOTO 0` | `OnErrorStmt{}` | |
| `ON ERROR RESUME NEXT` | `OnErrorStmt{ResumeNext: true}` | |
| `RESUME`, `RESUME 0` | `ResumeStmt{}` | |
| `RESUME NEXT` | `ResumeStmt{Next: true}` | |
| `RESUME lbl` | `ResumeStmt{Label}` | |
| `ERROR e` | `ErrorStmt{Number}` | |
| `IF c THEN 100 [ELSE 200]` | `IfStmt{SingleLine: true, Then: [GoToStmt], Else: [GoToStmt]}` | Each GoTo and its `Label` have the span of the number token. `ELSE stmts` and `THEN stmts ELSE 200` mix freely. |
| `IF c GOTO lbl` | as `IF c THEN GOTO lbl` | CR-A6. |
| `NEXT a, b` | closes two `ForStmt`s, innermost first | `NextVar` is `a`, then `b`. The parser rewrites the comma as `: NEXT`. The made-up tokens have the comma's span, so the outer `ForStmt` ends at `b`. |
| `lbl: stmt` at line start | `LabelStmt{Name}` then the statement | The label span covers the name and the colon. The name has no suffix and is not a builtin or QB statement word (CR-A13). |
| `100 stmt` | `LabelStmt{Number: true}` then the statement | Unchanged. |
| `SYSTEM` | `EndStmt{}` | Span is the word. |
| `? …` | `PrintStmt` | Unchanged. |
| `PRINT USING f; a; b, c[;]` | `PrintStmt{Using: f, Items}` | Items have the plain-Print shape: `Value` plus the separator after it (`;`, `,` or 0). Every item has a Value. The `;` after the format is required and is not an item. |
| bare `ERR` (next token is not `.`) | `&SelectorExpr{X: &Ident{Name: "Err"}, Sel: &Ident{Name: "Number"}}` | All three spans are the word's span. |
| `DEFINT a-z, i` (also DEFLNG, DEFSNG, DEFDBL, DEFSTR) | `DefTypeStmt{Type: '%', Ranges: [{a,z},{i,i}]}` | Letters are lower-cased. A reversed range `z-a` is stored as `{a,z}`. |
| `DEF FNx[(params)] = e` | `ProcDecl{Function: true, DefFn: true, Name, Params, Body: [ReturnStmt{Value: e}]}` | `Name` is written as is, including `FN` and any suffix. `HeaderSpan`, `EndSpan` and `S` are the statement span. The `ReturnStmt` span is `e`'s span. `Result` is nil (B2 types it from the suffix or the DEF table). |
| `DECLARE SUB/FUNCTION n [CDECL] [ALIAS "x"] [(params)]` | `DeclareStmt{Function, Name, Params, HasParams}` | `CDECL`, `ALIAS` and `SEG` are dropped. `BYVAL` gives `Mode: ModeByVal`. `x()` gives `Array: true, Rank: 1`. `AS ANY` gives `Type: nil`. |
| `COMMON [SHARED] [/blk/] vars` | `DimStmt{Shared: true, Vars}` | The block name is dropped. |
| `SHARED vars` | `SharedStmt{Vars}` | At module level too; sema reports WB2134 there. |
| `SUB n[(params)] STATIC`, `FUNCTION … STATIC` | `ProcDecl{Static: true}` | |
| `OPTION BASE 0` / `1` | `OptionStmt{Name: "Base", On: n == 1}` | `Name` is exactly `"Base"`, as Part 0 says, while the modern names stay lower case. Allowed anywhere at module level in QB files. |
| `AS STRING * n` | `TypeRef{Name: Ident "STRING" as written, Fixed: IntLit or Ident}` | The TypeRef spans `STRING` to `n`. |
| `DIM a, b AS INTEGER` | `a` keeps `Type: nil` | CR-A4: no type copying in QB files. |
| `DATA 1, "x", abc` | `DataItem{Raw: true, Text: "1"}`, `{String: true, Text: "x"}`, `{Raw: true, Text: "abc"}` | Item span = token span. Every unquoted item is Raw, numbers included. |
| `SWAP a, b` | `SwapStmt{A, B}` | |
| `MID$(t, s[, n]) = v` | `MidAssignStmt` | Only at statement start. `MID$` in an expression stays a call. |
| `WRITE [items]` | `WriteStmt{Items}` | `File` is nil in P4b. |
| `KEY ON`, `KEY OFF` | no node | `parseStmt` returns nil, as for metacommands. |
| `x.Line`, `Property Line`, `Function Line`, `Sub Line` (both dialects) | an `Ident{Name: "Line"}` | A4: the keyword `LINE` is accepted as a member name. |
| `FUNCTION f$ (a%, b AS INTEGER)` | `ProcDecl.Name.Suffix == '$'`, `Params[0].Name.Suffix == '%'`, `Params[1].Type` set | `Result` is nil unless `AS type` follows the parameter list. |

### C.5 `qbwords` (A3)

```go
package qbwords // import "aurago/internal/wasbas/qbwords"

type Word struct{ Code, Feature string } // Code "WB4101" ...; Feature is the {feature} text

func Statement(key string) (Word, bool) // statement words the parser rejects
func Name(key string) (Word, bool)      // names sema rejects in expressions (B2)
func Statements() []string              // supported QB statement words, lower case, §4.1 order
```

**Keys** are lower case, and a name keeps its type suffix (`"date$"`, `"csrlin"`). A two-word statement joins its words with one space (`"def seg"`, `"view print"`, `"timer on"`, `"call absolute"`, `"on key"`). A key that ends in `(` means "the word followed by a `(` token" (`"key("`, `"com("`, `"strig("`).

**Lookup order at the start of a statement:**
1. The two-word key, when the next token has text.
2. The `(` key.
3. The single word.

**Statements()** returns `resume error defint deflng defsng defdbl defstr def declare common swap mid$ write system key` (E3 adds them to `manual.ExpectedNames`).

**P4c.** P4c registers parsers for its words (§C.6), and a registered parser wins over the table. When P4c implements a word it replaces that word's WB4001 row (P4b only) with its own code.

### C.6 Parser facts (A3, A4)

**Dialect state.**
- `ParseFile` sets `ast.File.Dialect = f.Dialect`.
- The parser keeps an unexported `qb` flag. A4 adds an Option Base state.

**Statement dispatch in QB files.** At the start of a statement, an `IDENT` whose lower-case word plus suffix is a key of `qbStmtWords` is parsed by that function.
- `qbStmtWords` is a `map[string]stmtFunc`, filled in `init()` by `qb_stmt.go` and `qb_decl.go`. P4c's `qb_gfx.go` and `qb_files.go` add entries the same way.
- Any other word goes to `qbwords.Statement`.
- Keyword statements (`PRINT`, `INPUT`, `LINE`, `RETURN`, `ON`, `GOSUB`, `CALL`, `END`, `EXIT`, `DATA`, `OPTION`, `SHARED`, `IF`, `NEXT`) get QB branches inside their existing parsers.
- The P4b WB4001 branches for `LINE` graphics and `PRINT #`, `INPUT #`, `WRITE #` and `LINE INPUT #` sit in one function each in `qb_stmt.go`, so F2 and J2 can replace them.

**Diagnostics Part A emits** (spans start at the first word unless stated):

| Code | Where | Args |
|---|---|---|
| WB1004 | QB literal limits (lexer) | `text`, `type` (`Short`, `Integer`) |
| WB1010 | `'$DIALECT` without `:` (`expected` `':'`) or with a bad word (`expected` `QB or Modern`) | `found` is `'W'` or `end of line` |
| WB1019 | `DEFINT`…, `DEF FN`, `DECLARE` or `COMMON` inside a SUB/FUNCTION | `kind` is the upper-case word (`DEF FN` for DEF FN) |
| WB1033 | `OPTION BASE` with a value other than 0/1, or a second one with another value; at the number | none |
| WB1034 | `'$DIALECT` on a line other than 1 | none |
| WB4001 | P4b-only: `LINE` graphics, `PRINT #`, `INPUT #`, `WRITE #`, `LINE INPUT #`, and the P4c words of §4.10 plus the WB4102/WB4105 words (CR-A14) | `feature` = upper-case word(s) |
| WB4101, WB4103, WB4104, WB4108 | `qbwords.Statement` hits; `'$INCLUDE` (WB4103, feature `'$INCLUDE`) | `feature` from the table |
| WB4107 | `EXIT DEF`, `END DEF` (A3); multi-line `DEF FN` (A4) | none |
| WB4004 (A5, modern files) | `GoSub` (feature `GoSub`), `On … GoTo` (`On ... GoTo`), `On Error` (`On Error`), `Option Base` at the word `Base` (`Option Base`), and in sema `declSuffix` (`Type suffix '%'` etc.) | `feature` |

**Format.** A QB file that parses without errors comes back from `format.Source` byte for byte, with `OK: true` and `Changed: false` (A4).

---

## Part 0 change requests

The coordinator should fold these into Part 0, or tell the Part B writer about them.

1. **CR-A1: `DEFAULT` stays an alias of Modern.**
   - The handbook documents it (`11-structure.md:70`; `appendix/a-compile-errors.md:4011` and `:4026`), and `sema/sema_test.go:536` pins `"dialect": "default"` with no diagnostic.
   - So `DetectDialect` maps `'$DIALECT: DEFAULT` to `(DialectModern, true)`, the parser accepts it, and B2 accepts manifest `"default"` next to `"qb"`, `"modern"` and `""`.
2. **CR-A2: A1 removes the parser's WB4001 for `'$DIALECT: QB`, not A5.**
   - From batch 2 on, every QB test file starts with that line. A WB4001 at 1:1 would sit in every QB golden and sema expectation until A5.
   - A1 updates `parser/parser_test.go:50` and deletes `:77`.
   - The handbook prose that still says WB4001 is fixed in A5. No handbook example uses `'$DIALECT`.
3. **CR-A3: B2 owns the manifest side of P4b-3.**
   - B2 reads `dialect`, passes the default to `AddWithDialect`, and updates the pin `sema/sema_test.go:537` (`"qb"` no longer gives WB4001).
   - §10.1 lists "manifest qb accepted" among A5's changes. A5 only fixes the handbook prose about it (`21-modules.md:206`; `a-compile-errors.md:4011–4012`, `:4026`).
4. **CR-A4: No type copying in QB `DIM` lists.**
   - In QB, `DIM a, b AS INTEGER` declares `a` with its suffix or DEF type. QBasic does the same.
   - So A4 skips `shareTypes` in QB files, and B2 sees `DimVar.Type == nil` for `a`.
5. **CR-A5: More files in Part A's modify list.** Add:
   - `parser/typeref.go` (the `STRING * n` hook);
   - `ast/ast.go` and `ast/expr.go` (File fields, Ident doc);
   - `ast/print.go`. Its `scalarText` would otherwise panic on the `uint32` QBNeeds and on the `[]LetterRange` struct slice.
6. **CR-A6: `IF cond GOTO label` without `THEN` is accepted in QB files.** It parses as `IF cond THEN GOTO label`. Classic programs use it, and §4.2 lacks it.
7. **CR-A7: WB4107 has two emitters.** A3 emits it for `EXIT DEF` and `END DEF`; A4 emits it for multi-line `DEF FN`. The catalog row says "A3".
8. **CR-A8: Pending-set edits in B0's file.**
   - A3, A4 and A5 delete their codes from `var pending` in `sema/coverage_test.go`:
     - A3: WB1034, WB4101, WB4103, WB4104, WB4107, WB4108;
     - A4: WB1033;
     - A5: WB4004.
   - Part A assumes B0 writes one entry per line as `"WB1034": true,`, with an optional trailing comment.
   - B2 must not expect WB4101 and WB4103 to be pending any more.
9. **CR-A9: A5's `declSuffix` edit depends on B2.**
   - B2 must leave the three-line WB4001 branch of `declSuffix` (`sema/symbols.go:87-92`) byte for byte, although it may add a QB branch above it.
   - Use-site suffixes (`useSuffix`) in modern files stay WB4001, because §10.1 flips only declared names.
10. **CR-A10: The `'$DIALECT` syntax is strict.**
    - The colon is required, so `'$DIALECT QB` and a bare `'$DIALECT` now give WB1010. Before, they gave WB4001 or were accepted silently.
    - The handbook's `appendix/c-operators-keywords.md:241` and `appendix/e-differences.md:223` spell it without a colon. A5 rewrites them.
11. **CR-A11: `'$INCLUDE` in QB files lexes as a metacommand**, so the parser can report WB4103 `'$INCLUDE`. Modern files keep WB1006.
12. **CR-A12: An unsuffixed decimal integer beyond 64 bits lexes as `FLOAT` in QB files**, instead of WB1004.
13. **CR-A13: Exceptions to the QB label rule.** `Name:` at line start followed by a statement is a label unless Name is a builtin (`builtins.Lookup`) or a QB statement word (`qbStmtWords`, `qbwords.Statement`). So `CLS: PRINT` stays a call of `Cls`. The parser imports `builtins`; there is no cycle, because `builtins` → `types`, `host` → `source`, `ir`, `numfmt`.
14. **CR-A14: In P4b, WB4001 also covers the WB4102 and WB4105 words.** These are `GET PUT FIELD LSET RSET SEEK LOCK UNLOCK VIEW WINDOW PCOPY` as statements, and `PMAP LOC MKI$ MKL$ MKS$ MKD$ CVI CVL CVS CVD` as names. The P4b-only WB4001 row of §4.10 does not list them, but the text below §4.10 says those codes are P4c.

---

### Task A1: Dialect carrier and QB lexer rules

**Files:**
- Create: `internal/wasbas/source/dialect.go`, `internal/wasbas/lexer/qb.go`
- Modify: `internal/wasbas/source/source.go`, `internal/wasbas/lexer/token.go`, `internal/wasbas/lexer/lexer.go`, `internal/wasbas/lexer/number.go`, `internal/wasbas/parser/stmt.go` (`metacommand` only), `internal/wasbas/parser/parser_test.go` (two pins)
- Test: `internal/wasbas/source/dialect_test.go`, `internal/wasbas/lexer/qb_test.go`

This task adds minimal tests only (P4b-1): one source test with 4 detection inputs plus the `Add` defaults, and one lexer test (a 6-line snippet plus the literal limits).

- [ ] **Step 1: Write the failing source test**

File: `internal/wasbas/source/dialect_test.go`
```go
package source

import "testing"

// TestDetectDialect checks the line-1 rule of P4b Part 0 section 4.1 and the
// dialect that Add and AddWithDialect store.
func TestDetectDialect(t *testing.T) {
	cases := []struct {
		text string
		want Dialect
		ok   bool
	}{
		{"'$DIALECT: QB\nPRINT 1\n", DialectQB, true},
		{"'$dialect:Modern\r\nPrint 1\r\n", DialectModern, true},
		{"\xef\xbb\xbf \t' $Dialect :  qb  \nx = 1\n", DialectQB, true},
		{"Print 1\n'$DIALECT: QB\n", DialectModern, false},
	}
	for _, c := range cases {
		if d, ok := DetectDialect(c.text); d != c.want || ok != c.ok {
			t.Errorf("DetectDialect(%q) = %v, %v; want %v, %v", c.text, d, ok, c.want, c.ok)
		}
	}
	fs := NewFileSet()
	if f := fs.Add("a.bas", "'$DIALECT: QB\n"); f.Dialect != DialectQB || f.Dialect.String() != "qb" {
		t.Errorf("Add: dialect %v", f.Dialect)
	}
	if f := fs.AddWithDialect("b.bas", "PRINT 1\n", DialectQB); f.Dialect != DialectQB {
		t.Errorf("AddWithDialect without a metacommand: dialect %v, want qb", f.Dialect)
	}
	if f := fs.AddWithDialect("c.bas", "'$DIALECT: MODERN\n", DialectQB); f.Dialect != DialectModern || f.Dialect.String() != "modern" {
		t.Errorf("AddWithDialect with '$DIALECT: MODERN: dialect %v, want modern", f.Dialect)
	}
}
```

- [ ] **Step 2: Write the failing lexer test**

File: `internal/wasbas/lexer/qb_test.go`
```go
package lexer

import "testing"

// TestQBLexer checks the QB rules of P4b Part 0 section 4.1 on a 6-line QB
// file (the '&' suffix, TRUE as a name, INPUT$, '?', HASH and raw DATA
// items), then the QB literal limits.
func TestQBLexer(t *testing.T) {
	toks, ds := lex("'$DIALECT: QB\na& = 70000&\nIF TRUE THEN k$ = INPUT$(1)\n? a&\nPRINT #1, a&\nDATA 1, \"two\" , three four ,: x = 2\n")
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	want := "METACMD NEWLINE IDENT = INT NEWLINE IF IDENT THEN IDENT = IDENT ( INT ) NEWLINE PRINT IDENT NEWLINE " +
		"PRINT # INT , IDENT NEWLINE DATA DATATEXT , STRING , DATATEXT , DATATEXT : IDENT = INT NEWLINE EOF"
	if got := kinds(toks); got != want {
		t.Fatalf("kinds =\n%s\nwant\n%s", got, want)
	}
	if toks[2].Suffix != '&' || toks[4].Suffix != '&' || toks[4].Text != "70000" || toks[7].Text != "TRUE" {
		t.Errorf("a& / 70000& / TRUE = %+v %+v %+v", toks[2], toks[4], toks[7])
	}
	if in := toks[11]; in.Text != "INPUT" || in.Suffix != '$' || in.Span.End.Col != 25 {
		t.Errorf("INPUT$ = %+v", in)
	}
	if got := toks[26].Text + "|" + toks[28].Text + "|" + toks[30].Text + "|" + toks[32].Text; got != "1|two|three four|" {
		t.Errorf("DATA items = %q", got)
	}
	if e := toks[32].Span; e.Start.Col != 29 || e.End.Col != 29 {
		t.Errorf("empty DATA item span = %+v, want zero width at 6:29", e)
	}

	toks, ds = lex("'$DIALECT: QB\nx = 32768% + 32769% + &HFFFF% + &H10000% + 2147483649& + 99999999999999999999\n")
	if got := codes(ds); got != "WB1004@2:14 WB1004@2:33 WB1004@2:44" {
		t.Fatalf("QB literal limits: %s", got)
	}
	if ds[0].Message != "Number literal '32769%' does not fit in Short" {
		t.Errorf("message = %q", ds[0].Message)
	}
	if k := toks[len(toks)-3].Kind; k != FLOAT {
		t.Errorf("a 20-digit QB literal lexes as %s, want FLOAT", k)
	}
}
```

- [ ] **Step 3: Run both tests and watch them fail**

```bash
go test ./internal/wasbas/source/ ./internal/wasbas/lexer/ -run '(?i)(TestDetectDialect|TestQBLexer)' -count=1
```
Expected:
- `source` fails to build with `undefined: Dialect`, `undefined: DetectDialect` and `fs.AddWithDialect undefined`.
- `lexer` builds. `TestQBLexer` FAILs on the `kinds =` line: `&` is still AMP, `TRUE` is still TRUE, `#` is WB1001, and there are no DATATEXT tokens.

- [ ] **Step 4: Create the dialect type and detection**

File: `internal/wasbas/source/dialect.go`
```go
package source

import "strings"

// Dialect is the language dialect of one file (P4b-3). The zero value is the
// modern dialect that the handbook describes.
type Dialect uint8

const (
	// DialectModern is the default dialect.
	DialectModern Dialect = iota
	// DialectQB is the QBasic dialect, selected by '$DIALECT: QB on line 1.
	DialectQB
)

// String returns "modern" or "qb".
func (d Dialect) String() string {
	if d == DialectQB {
		return "qb"
	}
	return "modern"
}

// DetectDialect reads the '$DIALECT metacommand on line 1 of text (P4b Part 0
// section 4.1). Line 1 ends at the first LF, without a trailing CR; a UTF-8
// byte order mark and leading blanks are skipped. The line must be "'",
// optional spaces, "$DIALECT" in any case, optional blanks, ":", optional
// blanks, one word W and optional blanks. W "QB" gives (DialectQB, true); W
// "MODERN" or "DEFAULT" gives (DialectModern, true). Any other line gives
// (DialectModern, false); the parser reports a bad W.
func DetectDialect(text string) (Dialect, bool) {
	line := text
	if i := strings.IndexByte(line, '\n'); i >= 0 {
		line = line[:i]
	}
	line = strings.TrimSuffix(line, "\r")
	line = strings.TrimPrefix(line, "\xef\xbb\xbf")
	rest, ok := strings.CutPrefix(strings.TrimLeft(line, " \t"), "'")
	if !ok {
		return DialectModern, false
	}
	rest = strings.TrimLeft(rest, " ")
	const meta = "$DIALECT"
	if len(rest) < len(meta) || !strings.EqualFold(rest[:len(meta)], meta) {
		return DialectModern, false
	}
	rest, ok = strings.CutPrefix(strings.TrimLeft(rest[len(meta):], " \t"), ":")
	if !ok {
		return DialectModern, false
	}
	switch strings.ToUpper(strings.Trim(rest, " \t")) {
	case "QB":
		return DialectQB, true
	case "MODERN", "DEFAULT":
		return DialectModern, true
	}
	return DialectModern, false
}
```

- [ ] **Step 5: Impact of `FileSet.Add`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "FileSet.Add" --direction upstream --repo .
```
Expected: a risk level.
- On HIGH or CRITICAL: stop and report to the coordinator. The change keeps modern files byte-for-byte as they are; it only adds a field and moves the body into `AddWithDialect`.
- On UNKNOWN: confirm the callers with `git grep -n "NewFileSet()" -- internal/wasbas cmd` and go on. Every caller uses the returned `*File` and keeps working.

- [ ] **Step 6: Add the field and `AddWithDialect`**

Edit: `internal/wasbas/source/source.go`

Old:
```go
// Add appends a file. path is project-relative with forward slashes ("main.bas", "src/main.bas").
func (fs *FileSet) Add(path, text string) *File {
	f := &File{ID: len(fs.Files), Path: path, Text: text}
	f.buildLines()
	fs.Files = append(fs.Files, f)
	return f
}
```
New:
```go
// Add appends a file. path is project-relative with forward slashes ("main.bas", "src/main.bas").
// The file's dialect comes from a '$DIALECT line 1 (DetectDialect) and is modern otherwise.
func (fs *FileSet) Add(path, text string) *File {
	return fs.AddWithDialect(path, text, DialectModern)
}

// AddWithDialect appends a file like Add. def is the dialect when line 1 has no
// valid '$DIALECT metacommand; sema passes the manifest default (P4b-3).
func (fs *FileSet) AddWithDialect(path, text string, def Dialect) *File {
	d, ok := DetectDialect(text)
	if !ok {
		d = def
	}
	f := &File{ID: len(fs.Files), Path: path, Text: text, Dialect: d}
	f.buildLines()
	fs.Files = append(fs.Files, f)
	return f
}
```

Edit: `internal/wasbas/source/source.go`

Old:
```go
// File is one source file. Text is the original UTF-8 text (line endings preserved).
type File struct {
	ID    int
	Path  string
	Text  string
	lines []lineInfo
}
```
New:
```go
// File is one source file. Text is the original UTF-8 text (line endings preserved).
// Dialect is the file's dialect (P4b-3), set by Add or AddWithDialect.
type File struct {
	ID      int
	Path    string
	Text    string
	Dialect Dialect
	lines   []lineInfo
}
```

- [ ] **Step 7: Impact of the lexer functions**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Tokenize" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "lexer.ident" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "lexer.punct" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "lexer.metacommand" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "lexer.finishNumber" --direction upstream --repo .
```
Expected: one result per symbol.
- On HIGH or CRITICAL: stop and report.
- On UNKNOWN: confirm with `git grep -n -E "Tokenize\(|lx\.(ident|punct|metacommand|finishNumber)\(" -- internal/wasbas` and go on. The methods are called only inside package `lexer`; `Tokenize` is called by the parser, format and the IDE tooling, and they all get the same tokens for modern files.

- [ ] **Step 8: Add the token kinds**

Edit: `internal/wasbas/lexer/token.go`

Old:
```go
// Token kinds. String() returns the matching kindNames entry: "EOF", "NEWLINE",
// "IDENT", "INT", "FLOAT", "STRING", "METACMD", operator spellings ("+", "<=",
// "+=", "{", ":=") and keyword names in upper case. The order here and in
// kindNames must match.
```
New:
```go
// Token kinds. String() returns the matching kindNames entry: "EOF", "NEWLINE",
// "IDENT", "INT", "FLOAT", "STRING", "METACMD", operator spellings ("+", "<=",
// "+=", "{", ":=", "#"), "DATATEXT" and keyword names in upper case. The order
// here and in kindNames must match.
```

Edit: `internal/wasbas/lexer/token.go`

Old:
```go
	RBRACE
	COLONEQ
	keywordBeg
```
New:
```go
	RBRACE
	COLONEQ
	// HASH and DATATEXT occur in QB files only (P4b Part 0 section 4.1): a '#'
	// that is not a suffix, and an unquoted DATA item.
	HASH
	DATATEXT
	keywordBeg
```

Edit: `internal/wasbas/lexer/token.go`

Old:
```go
	"{", "}", ":=",
	"",
```
New:
```go
	"{", "}", ":=", "#", "DATATEXT",
	"",
```

Edit: `internal/wasbas/lexer/token.go`

Old:
```go
// METACMD holds the comment text after the quote, trimmed). Suffix is 0 or one of
```
New:
```go
// METACMD holds the comment text after the quote, trimmed; DATATEXT holds the
// trimmed raw item). Suffix is 0 or one of
```

- [ ] **Step 9: Create the QB lexer rules**

File: `internal/wasbas/lexer/qb.go`
```go
package lexer

import "math"

// qbIdentWords are the 26 modern-only keywords that lex as IDENT in QB files
// (P4b-4), so that classic programs may use them as names.
var qbIdentWords = map[Kind]bool{
	ANDALSO: true, CATCH: true, CLASS: true, CONTINUE: true, CTYPE: true, DIRECTCAST: true,
	ENUM: true, FALSE: true, FINALLY: true, IMPLEMENTS: true, IMPORT: true, INHERITS: true,
	INTERFACE: true, ISNOT: true, ME: true, MYBASE: true, NEW: true, NOTHING: true,
	OPERATOR: true, ORELSE: true, PROPERTY: true, THROW: true, TRUE: true, TRY: true,
	TRYCAST: true, TYPEOF: true,
}

// qbKeyword emits the keyword k at src[start:end] of a QB file when k has a
// QB rule, and reports whether it did. INPUT directly followed by '$' is the
// builtin name INPUT$ (an IDENT with suffix '$'); DATA is followed by its raw
// items.
func (lx *lexer) qbKeyword(k Kind, start, end int) bool {
	switch {
	case k == INPUT && lx.at(end) == '$':
		lx.pos = end + 1
		lx.emit(IDENT, start, end+1, lx.src[start:end], '$')
	case k == DATA:
		lx.pos = end
		lx.emit(DATA, start, end, lx.src[start:end], 0)
		lx.dataItems()
	default:
		return false
	}
	return true
}

// dataItems scans the raw items of a QB DATA statement (P4b-15) up to the end
// of the line or a ':' outside quotes. A quoted item is a STRING. Any other
// item is one DATATEXT token, trimmed of blanks; an empty item is a
// zero-width token at its stop character. COMMA tokens separate the items. A
// "'" inside the items is data, as in QBasic.
func (lx *lexer) dataItems() {
	for {
		lx.skipBlanks()
		if lx.at(lx.pos) == '"' {
			lx.stringLit()
			lx.skipBlanks()
		} else {
			start := lx.pos
			i := start
			for i < len(lx.src) && !isDataStop(lx.src[i]) {
				i++
			}
			end := i
			for end > start && (lx.src[end-1] == ' ' || lx.src[end-1] == '\t') {
				end--
			}
			lx.emit(DATATEXT, start, end, lx.src[start:end], 0)
			lx.pos = i
		}
		if lx.at(lx.pos) != ',' {
			return
		}
		lx.emit(COMMA, lx.pos, lx.pos+1, ",", 0)
		lx.pos++
	}
}

func isDataStop(c byte) bool { return c == ',' || c == ':' || c == '\n' || c == '\r' }

func (lx *lexer) skipBlanks() {
	for c := lx.at(lx.pos); c == ' ' || c == '\t'; c = lx.at(lx.pos) {
		lx.pos++
	}
}

// qbIntLimit is intLimit for QB files (P4b-8): '%' is Short and '&' is the
// 32-bit Integer. Decimal literals may reach 32768 and 2^31 so that a leading
// minus gives the minimum (sema rejects them otherwise); based literals stop
// at &HFFFF and &HFFFFFFFF (two's complement). An unsuffixed decimal has no
// limit: QB makes a large one a Double.
func qbIntLimit(based bool, suffix byte) (uint64, string) {
	switch {
	case suffix == '%' && based:
		return 0xFFFF, "Short"
	case suffix == '%':
		return 1 << 15, "Short"
	case based:
		return 0xFFFFFFFF, "Integer"
	case suffix == '&':
		return 1 << 31, "Integer"
	}
	return math.MaxUint64, "Double"
}
```

- [ ] **Step 10: Hook the lexer**

Edit: `internal/wasbas/lexer/lexer.go`

Old:
```go
	lx := &lexer{f: f, src: f.Text, lineStart: true}
```
New:
```go
	lx := &lexer{f: f, src: f.Text, lineStart: true, qb: f.Dialect == source.DialectQB}
```

Edit: `internal/wasbas/lexer/lexer.go`

Old:
```go
	soft      []softBreak // line breaks inside brackets, for promote (softbreak.go)
}
```
New:
```go
	soft      []softBreak // line breaks inside brackets, for promote (softbreak.go)
	qb        bool        // a QB file (P4b-3): the rules of qb.go apply
}
```

Edit: `internal/wasbas/lexer/lexer.go`

Old:
```go
	switch strings.ToUpper(body[:n]) {
	case "$DIALECT", "$DYNAMIC", "$STATIC":
```
New:
```go
	switch name := strings.ToUpper(body[:n]); {
	case name == "$DIALECT", name == "$DYNAMIC", name == "$STATIC", name == "$INCLUDE" && lx.qb:
```

Edit: `internal/wasbas/lexer/lexer.go`

Old:
```go
	if k, ok := keywords[lower]; ok {
		lx.pos = i
		lx.emit(k, start, i, word, 0)
		return
	}
	var suffix byte
	if c := lx.at(i); c == '$' || c == '%' || c == '!' || c == '#' {
```
New:
```go
	if k, ok := keywords[lower]; ok && !(lx.qb && qbIdentWords[k]) {
		if lx.qb && lx.qbKeyword(k, start, i) {
			return
		}
		lx.pos = i
		lx.emit(k, start, i, word, 0)
		return
	}
	var suffix byte
	if c := lx.at(i); c == '$' || c == '%' || c == '!' || c == '#' || (c == '&' && lx.qb) {
```

Edit: `internal/wasbas/lexer/lexer.go`

Old:
```go
	r, size := utf8.DecodeRuneInString(lx.src[start:])
	lx.errorAt(start, start+size, "WB1001", "char", charName(r))
	lx.pos += size
}
```
New:
```go
	if lx.qb && lx.src[start] == '#' {
		lx.pos++
		lx.emit(HASH, start, lx.pos, "#", 0)
		return
	}
	r, size := utf8.DecodeRuneInString(lx.src[start:])
	lx.errorAt(start, start+size, "WB1001", "char", charName(r))
	lx.pos += size
}
```

- [ ] **Step 11: Hook the literal limits**

Edit: `internal/wasbas/lexer/number.go`

Old:
```go
	case kind == INT:
		limit, typ := intLimit(strings.HasPrefix(text, "&"), suffix)
		if v, ok := IntValue(text); !ok || v > limit {
			lx.errorAt(start, end, "WB1004", "text", lit, "type", typ)
		}
```
New:
```go
	case kind == INT:
		based := strings.HasPrefix(text, "&")
		limit, typ := intLimit(based, suffix)
		if lx.qb {
			limit, typ = qbIntLimit(based, suffix)
		}
		v, ok := IntValue(text)
		if !ok && lx.qb && !based && suffix == 0 {
			if _, fok := FloatValue(text); fok {
				kind = FLOAT // P4b-8: a QB whole number beyond 64 bits is a Double
				break
			}
		}
		if !ok || v > limit {
			lx.errorAt(start, end, "WB1004", "text", lit, "type", typ)
		}
```

- [ ] **Step 12: Let the parser accept `'$DIALECT: QB` and `MODERN` (CR-A2)**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parser.metacommand" --direction upstream --repo .
```
Expected: one result.
- On HIGH or CRITICAL: stop and report.
- On UNKNOWN: confirm with `git grep -n "metacommand()" -- internal/wasbas/parser` (one caller, `parseStmt`) and go on.

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
	switch value {
	case "QB":
		p.errorAt(t.Span, "WB4001", "feature", "QB dialect")
	case "", "DEFAULT":
	default:
```
New:
```go
	switch value {
	case "", "DEFAULT", "MODERN", "QB":
	default:
```

Edit: `internal/wasbas/parser/parser_test.go`

Old:
```go
		{"'$DIALECT: QB", "WB4001@1:1"},
```
New:
```go
		{"'$DIALECT: QB", ""},
```

Edit: `internal/wasbas/parser/parser_test.go`

Old:
```go
		{"GoSub 10", "'GoSub' is not supported in this version of WasBas"},
		{"'$DIALECT: QB", "'QB dialect' is not supported in this version of WasBas"},
```
New:
```go
		{"GoSub 10", "'GoSub' is not supported in this version of WasBas"},
```

These two pins break because of the change above. `TestErrorMessages` needs exactly one diagnostic per row, so its `'$DIALECT` row is deleted, not rewritten.

- [ ] **Step 13: Run the touched packages and watch them pass**

```bash
gofmt -l internal/wasbas/source internal/wasbas/lexer internal/wasbas/parser
go test ./internal/wasbas/source/ ./internal/wasbas/lexer/ ./internal/wasbas/parser/ -count=1
```
Expected:
- `gofmt -l` prints nothing. If it lists a file you wrote, run `gofmt -w` on that file; the change is whitespace only.
- `ok` for all three packages. `TestKindNames` still passes, because both lists grew by two.
- `TestMetacommands` is unchanged: its `'$DIALECT: QB` is on line 4 of a modern file.
- The parse goldens are unchanged: no golden file starts with `'$DIALECT`.

- [ ] **Step 14: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): P4b A1 dialect carrier and QB lexer rules" -- internal/wasbas/source/dialect.go internal/wasbas/source/dialect_test.go internal/wasbas/source/source.go internal/wasbas/lexer/qb.go internal/wasbas/lexer/qb_test.go internal/wasbas/lexer/lexer.go internal/wasbas/lexer/token.go internal/wasbas/lexer/number.go internal/wasbas/parser/stmt.go internal/wasbas/parser/parser_test.go
```
Expected: `detect-changes` lists the edited symbols. A partial or UNKNOWN result is expected for WasBas; note it in the report. The commit holds exactly these ten paths.

---

### Task A2: AST nodes, fields, Clone and Inspect

**Files:**
- Create: `internal/wasbas/ast/qb.go`
- Modify: `internal/wasbas/ast/ast.go`, `internal/wasbas/ast/expr.go`, `internal/wasbas/ast/stmt.go`, `internal/wasbas/ast/print.go`, `internal/wasbas/ast/walk.go`, `internal/wasbas/parser/parser.go` (one line in `ParseFile`)
- Test: `internal/wasbas/ast/clone_test.go`

This task adds minimal tests only (P4b-1): one Clone test and one Inspect test over a QB file that holds every new node and field.

- [ ] **Step 1: Write the failing tests**

Edit: `internal/wasbas/ast/clone_test.go`

Old:
```go
import (
	"reflect"
	"strings"
	"testing"
)
```
New:
```go
import (
	"reflect"
	"strings"
	"testing"

	"aurago/internal/wasbas/source"
)
```

Edit: `internal/wasbas/ast/clone_test.go`

Old:
```go
	want := "Shape T Base IShape items List ListArg Limit Run rest FnArg FnResult handler lamParam baseCall elem " +
		"Oops code codeValue e Exception isLeft castTarget castValue CastType item ItemType source flag probe ProbeType itemNext " +
		"Item index ItemType2 Pick PickArg value IShape2 Area Double Kind Circle CircleValue Vec X Double2 fieldInit + U"
	if got := strings.Join(names, " "); got != want {
		t.Errorf("Inspect names =\n%s\nwant\n%s", got, want)
	}
}
```
New:
```go
	want := "Shape T Base IShape items List ListArg Limit Run rest FnArg FnResult handler lamParam baseCall elem " +
		"Oops code codeValue e Exception isLeft castTarget castValue CastType item ItemType source flag probe ProbeType itemNext " +
		"Item index ItemType2 Pick PickArg value IShape2 Area Double Kind Circle CircleValue Vec X Double2 fieldInit + U"
	if got := strings.Join(names, " "); got != want {
		t.Errorf("Inspect names =\n%s\nwant\n%s", got, want)
	}
}

// qbFile builds a QB file with every QB node and every field that P4b adds,
// one node per line.
func qbFile() *File {
	line := 0
	next := func() Base {
		line++
		return b(line, 1, line, 9)
	}
	id := func(name string) *Ident { return &Ident{Base: next(), Name: name} }
	deftype := &DefTypeStmt{Base: next(), Type: '%', Ranges: []LetterRange{{From: 'a', To: 'z'}, {From: 'i', To: 'i'}}}
	gosub := &GoSubStmt{Base: next(), Label: id("sub1")}
	ret := &GoSubReturnStmt{Base: next(), Label: id("back")}
	on := &OnGoToStmt{Base: next(), Index: id("pick"), GoSub: true, Labels: []*Ident{id("l1"), id("l2")}}
	onErr := &OnErrorStmt{Base: next(), Label: id("handler")}
	resume := &ResumeStmt{Base: next(), Label: id("again")}
	errStmt := &ErrorStmt{Base: next(), Number: id("code")}
	decl := &DeclareStmt{Base: next(), Function: true, Name: id("Twice"), Params: []*Param{{Base: next(), Name: id("n")}}, HasParams: true}
	swap := &SwapStmt{Base: next(), A: id("left"), B: id("right")}
	mid := &MidAssignStmt{Base: next(), Target: id("text"), Start: id("start"), Length: id("length"), Value: id("value")}
	write := &WriteStmt{Base: next(), File: id("wfile"), Items: []Expr{id("item")}}
	qcall := &QBCallStmt{Base: next(), Word: "PSET", Module: "qbscreen", Proc: "__QbPSet", Args: []Expr{id("px")}}
	print := &PrintStmt{Base: next(), File: id("pfile"), Using: id("format"), Items: []*PrintItem{{Base: next(), Value: id("amount")}}}
	input := &InputStmt{Base: next(), File: id("ifile"), Targets: []Expr{id("target")}}
	lineIn := &LineInputStmt{Base: next(), File: id("lfile"), Target: id("lineTarget")}
	data := &DataStmt{Base: next(), Items: []*DataItem{{Base: next(), Raw: true, Text: "raw text"}}}
	fixed := &TypeRef{Base: next(), Name: id("String"), Fixed: id("width")}
	shared := &SharedStmt{Base: next(), Vars: []*DimVar{{Base: next(), Name: id("total"), Type: fixed}}}
	fn := &ProcDecl{Base: next(), Function: true, Static: true, DefFn: true, Name: &Ident{Base: next(), Name: "FNsq", Suffix: '#'},
		Body: []Stmt{&ReturnStmt{Base: next(), Value: id("sq")}}}
	body := []Stmt{deftype, gosub, ret, on, onErr, resume, errStmt, decl, swap, mid, write, qcall, print, input, lineIn, data, shared, fn}
	return &File{Base: next(), Dialect: source.DialectQB, QBNeeds: QBNeedScreen | QBNeedSound, Body: body}
}

// TestCloneQB checks Clone and Fprint on the QB nodes: the copy prints the
// same, the new scalars print, and the letter ranges are copied, not shared.
func TestCloneQB(t *testing.T) {
	orig := qbFile()
	want := printFile(t, orig)
	dup := Clone(orig).(*File)
	if got := printFile(t, dup); got != want {
		t.Fatalf("clone prints differently:\n--- clone\n%s--- original\n%s", got, want)
	}
	for _, s := range []string{"dialect=qb", "qBNeeds=3", `ranges="a-z,i"`, "type=%", "raw=true", "defFn=true", "static=true", `word="PSET"`} {
		if !strings.Contains(want, s) {
			t.Errorf("Fprint lost %s:\n%s", s, want)
		}
	}
	dup.Body[0].(*DefTypeStmt).Ranges[0].From = 'b'
	if got := printFile(t, orig); got != want {
		t.Error("changing the clone's letter ranges changed the original")
	}
}

// TestInspectQB checks that Inspect reaches a name inside every QB container
// and every new field, in source order.
func TestInspectQB(t *testing.T) {
	var names []string
	Inspect(qbFile(), func(n Node) bool {
		if id, ok := n.(*Ident); ok {
			names = append(names, id.Name)
		}
		return true
	})
	want := "sub1 back pick l1 l2 handler again code Twice n left right text start length value wfile item px " +
		"pfile format amount ifile target lfile lineTarget total String width FNsq sq"
	if got := strings.Join(names, " "); got != want {
		t.Errorf("Inspect names =\n%s\nwant\n%s", got, want)
	}
}
```

- [ ] **Step 2: Run the tests and watch them fail**

```bash
go test ./internal/wasbas/ast/ -run '(?i)(TestCloneQB|TestInspectQB)' -count=1
```
Expected: the build fails with `undefined: DefTypeStmt`, `unknown field Dialect in struct literal of type File` and similar errors.

- [ ] **Step 3: Create the QB nodes**

File: `internal/wasbas/ast/qb.go`
```go
package ast

import "strings"

// The QB nodes of P4b (Part 0 section 5). The parser builds them only for
// files whose dialect is QB.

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

// QBNeed bits of File.QBNeeds (P4c): QBNeedScreen for SCREEN, PSET, PRESET,
// graphics LINE, CIRCLE, PAINT, DRAW, PALETTE and POINT; QBNeedSound for
// SOUND and PLAY.
const (
	QBNeedScreen uint32 = 1 << iota
	QBNeedSound
)

func (*DefTypeStmt) stmtNode() {}

func (*GoSubStmt) stmtNode() {}

func (*GoSubReturnStmt) stmtNode() {}

func (*OnGoToStmt) stmtNode() {}

func (*OnErrorStmt) stmtNode() {}

func (*ResumeStmt) stmtNode() {}

func (*ErrorStmt) stmtNode() {}

func (*DeclareStmt) stmtNode() {}

func (*SharedStmt) stmtNode() {}

func (*SwapStmt) stmtNode() {}

func (*MidAssignStmt) stmtNode() {}

func (*WriteStmt) stmtNode() {}

func (*QBCallStmt) stmtNode() {}

// inspectQB visits the children of the QB nodes in declaration order.
func inspectQB(n Node, f func(Node) bool) {
	switch n := n.(type) {
	case *GoSubStmt:
		Inspect(n.Label, f)
	case *GoSubReturnStmt:
		Inspect(n.Label, f)
	case *OnGoToStmt:
		Inspect(n.Index, f)
		each(n.Labels, f)
	case *OnErrorStmt:
		Inspect(n.Label, f)
	case *ResumeStmt:
		Inspect(n.Label, f)
	case *ErrorStmt:
		Inspect(n.Number, f)
	case *DeclareStmt:
		Inspect(n.Name, f)
		each(n.Params, f)
	case *SharedStmt:
		each(n.Vars, f)
	case *SwapStmt:
		Inspect(n.A, f)
		Inspect(n.B, f)
	case *MidAssignStmt:
		Inspect(n.Target, f)
		Inspect(n.Start, f)
		Inspect(n.Length, f)
		Inspect(n.Value, f)
	case *WriteStmt:
		Inspect(n.File, f)
		each(n.Items, f)
	case *QBCallStmt:
		each(n.Args, f)
	}
}

// letterRangesText formats DefTypeStmt.Ranges for Fprint: "a-z,i".
func letterRangesText(rs []LetterRange) string {
	parts := make([]string, len(rs))
	for i, r := range rs {
		parts[i] = string(rune(r.From))
		if r.To != r.From {
			parts[i] += "-" + string(rune(r.To))
		}
	}
	return strings.Join(parts, ",")
}
```

- [ ] **Step 4: Add the fields to the existing nodes**

Edit: `internal/wasbas/ast/ast.go`

Old:
```go
// File is one parsed file. Body holds the top level in source order, including
// *ProcDecl and *TypeDecl.
type File struct {
	Base
	Source *source.File
	Body   []Stmt
}
```
New:
```go
// File is one parsed file. Body holds the top level in source order, including
// *ProcDecl and *TypeDecl. Dialect is copied from Source by the parser (P4b-3);
// QBNeeds holds the QBNeed bits of a QB file (P4c).
type File struct {
	Base
	Source  *source.File
	Dialect source.Dialect
	QBNeeds uint32
	Body    []Stmt
}
```

Edit: `internal/wasbas/ast/expr.go`

Old:
```go
// Ident is a name as written, without its suffix. Suffix is 0 or '$' (P1).
```
New:
```go
// Ident is a name as written, without its suffix. Suffix is 0 or the type
// suffix as written: '$', '%', '!' or '#', and in QB files also '&'. Modern
// files accept only '$' on builtins (P1); sema reports the others.
```

Edit: `internal/wasbas/ast/stmt.go`

Old:
```go
type TypeRef struct {
	Base
	Qual *Ident       // module of Mod.Name
	Name *Ident       // nil for a function type
	Args []*TypeRef   // (Of A, B)
	Rank int          // trailing "()" = 1, "(,)" = 2 ...; 0 = not an array type
	Func *FuncTypeRef // Function(...) As R / Sub(...)
}
```
New:
```go
type TypeRef struct {
	Base
	Qual  *Ident       // module of Mod.Name
	Name  *Ident       // nil for a function type
	Args  []*TypeRef   // (Of A, B)
	Rank  int          // trailing "()" = 1, "(,)" = 2 ...; 0 = not an array type
	Func  *FuncTypeRef // Function(...) As R / Sub(...)
	Fixed Expr         // QB "STRING * n": the length n (Name is String); nil otherwise
}
```

Edit: `internal/wasbas/ast/stmt.go`

Old:
```go
// The parser copies a later "As T" to preceding vars that have neither As nor
// Init (FreeBASIC rule); the TypeRef pointer is shared. Type nil = infer from Init.
```
New:
```go
// In modern files the parser copies a later "As T" to preceding vars that have
// neither As nor Init (FreeBASIC rule); the TypeRef pointer is shared. QB files
// do not copy (P4b CR-A4). Type nil = infer from Init, or in QB files from the
// suffix or the DEF table.
```

Edit: `internal/wasbas/ast/stmt.go`

Old:
```go
// OptionStmt is Option Explicit|Checked [On|Off]; Name is "explicit" or "checked".
```
New:
```go
// OptionStmt is Option Explicit|Checked [On|Off]; Name is "explicit" or
// "checked". QB OPTION BASE n has Name "Base" and On = (n == 1).
```

Edit: `internal/wasbas/ast/stmt.go`

Old:
```go
	Operator   string // canonical spelling ("+", "Mod", "Not", ...); Name holds the same text
	Abstract   bool   // no body: interface member or MustOverride
}
```
New:
```go
	Operator   string // canonical spelling ("+", "Mod", "Not", ...); Name holds the same text
	Abstract   bool   // no body: interface member or MustOverride
	Static     bool   // QB: SUB or FUNCTION ... STATIC
	DefFn      bool   // QB: a single-line DEF FN; Body is one ReturnStmt
}
```

Edit: `internal/wasbas/ast/stmt.go`

Old:
```go
// PrintStmt is Print (alias "?").
type PrintStmt struct {
	Base
	Items []*PrintItem
}
```
New:
```go
// PrintStmt is Print (alias "?"). In QB files Using is the format of PRINT
// USING (nil for a plain Print) and File the file number of PRINT # (P4c; nil
// prints to the console).
type PrintStmt struct {
	Base
	File  Expr
	Using Expr
	Items []*PrintItem
}
```

Edit: `internal/wasbas/ast/stmt.go`

Old:
```go
// InputStmt is Input [prompt (;|,)] targets. PromptSep is 0 when Prompt is nil.
type InputStmt struct {
	Base
	Prompt    Expr
	PromptSep byte
	Targets   []Expr
}

// LineInputStmt is Line Input [prompt (;|,)] target.
type LineInputStmt struct {
	Base
	Prompt    Expr
	PromptSep byte
	Target    Expr
}
```
New:
```go
// InputStmt is Input [prompt (;|,)] targets. PromptSep is 0 when Prompt is nil.
// File is the file number of QB INPUT # (P4c); nil reads the keyboard.
type InputStmt struct {
	Base
	File      Expr
	Prompt    Expr
	PromptSep byte
	Targets   []Expr
}

// LineInputStmt is Line Input [prompt (;|,)] target. File is the file number
// of QB LINE INPUT # (P4c); nil reads the keyboard.
type LineInputStmt struct {
	Base
	File      Expr
	Prompt    Expr
	PromptSep byte
	Target    Expr
}
```

Edit: `internal/wasbas/ast/stmt.go`

Old:
```go
// DataItem is one Data item; Text is the decoded string or the number's source text including its sign.
type DataItem struct {
	Base
	String bool
	Text   string
}
```
New:
```go
// DataItem is one Data item; Text is the decoded string or the number's source text including its sign.
// Raw marks an unquoted QB item (P4b-15); Text is then the trimmed text as written.
type DataItem struct {
	Base
	String bool
	Raw    bool
	Text   string
}
```

- [ ] **Step 5: Impact of the printer and walker functions**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "scalarText" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Inspect" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "inspectStmt" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "inspectP4a" --direction upstream --repo .
```
Expected: one result per symbol.
- On HIGH or CRITICAL: stop and report. `Inspect` has many callers in sema and lowering, but the change only adds visits of fields that are nil in modern trees.
- On UNKNOWN: confirm with `git grep -n -E "scalarText\(|inspectStmt\(|inspectP4a\(" -- internal/wasbas/ast` (internal only) and `git grep -n "ast.Inspect(" -- internal/wasbas`, and go on.

- [ ] **Step 6: Print the new scalars**

Edit: `internal/wasbas/ast/print.go`

Old:
```go
//   - a Mods field is one scalar mods="Public Shared" (Mods.String, quoted with
//     %q), omitted when no modifier is set;
```
New:
```go
//   - a Mods field is one scalar mods="Public Shared" (Mods.String, quoted with
//     %q), omitted when no modifier is set; the letter ranges of a QB DEF type
//     statement are one scalar ranges="a-z,i";
```

Edit: `internal/wasbas/ast/print.go`

Old:
```go
var (
	baseType = reflect.TypeOf(Base{})
	spanType = reflect.TypeOf(source.Span{})
	fileType = reflect.TypeOf((*source.File)(nil))
	modsType = reflect.TypeOf(Mods{})
)
```
New:
```go
var (
	baseType   = reflect.TypeOf(Base{})
	spanType   = reflect.TypeOf(source.Span{})
	fileType   = reflect.TypeOf((*source.File)(nil))
	modsType   = reflect.TypeOf(Mods{})
	rangesType = reflect.TypeOf([]LetterRange(nil))
)
```

Edit: `internal/wasbas/ast/print.go`

Old:
```go
func scalarText(v reflect.Value) (string, bool) {
	if v.Kind() == reflect.Uint8 && v.Type().Name() != "uint8" {
		return v.Interface().(fmt.Stringer).String(), true
	}
```
New:
```go
func scalarText(v reflect.Value) (string, bool) {
	if v.Type() == rangesType {
		return strconv.Quote(letterRangesText(v.Interface().([]LetterRange))), true
	}
	if v.Kind() == reflect.Uint8 && v.Type().Name() != "uint8" {
		return v.Interface().(fmt.Stringer).String(), true
	}
```

Edit: `internal/wasbas/ast/print.go`

Old:
```go
	case reflect.Int:
		return strconv.FormatInt(v.Int(), 10), true
```
New:
```go
	case reflect.Int:
		return strconv.FormatInt(v.Int(), 10), true
	case reflect.Uint32:
		return strconv.FormatUint(v.Uint(), 10), true
```

`File.Dialect` is a named `uint8` with a `String()` method, so it takes the existing Stringer branch. It prints ` dialect=qb` for QB files and is left out for modern files (zero value), so every existing golden stays the same.

- [ ] **Step 7: Walk the new fields**

Edit: `internal/wasbas/ast/walk.go`

Old:
```go
	case *TypeRef:
		Inspect(n.Qual, f)
		Inspect(n.Name, f)
		each(n.Args, f)
		Inspect(n.Func, f)
```
New:
```go
	case *TypeRef:
		Inspect(n.Qual, f)
		Inspect(n.Name, f)
		each(n.Args, f)
		Inspect(n.Func, f)
		Inspect(n.Fixed, f)
```

Edit: `internal/wasbas/ast/walk.go`

Old:
```go
	case *PrintStmt:
		each(n.Items, f)
	case *PrintItem:
		Inspect(n.Value, f)
	case *InputStmt:
		Inspect(n.Prompt, f)
		each(n.Targets, f)
	case *LineInputStmt:
		Inspect(n.Prompt, f)
		Inspect(n.Target, f)
```
New:
```go
	case *PrintStmt:
		Inspect(n.File, f)
		Inspect(n.Using, f)
		each(n.Items, f)
	case *PrintItem:
		Inspect(n.Value, f)
	case *InputStmt:
		Inspect(n.File, f)
		Inspect(n.Prompt, f)
		each(n.Targets, f)
	case *LineInputStmt:
		Inspect(n.File, f)
		Inspect(n.Prompt, f)
		Inspect(n.Target, f)
```

Edit: `internal/wasbas/ast/walk.go`

Old:
```go
	case *NamedArg:
		Inspect(n.Name, f)
		Inspect(n.Value, f)
	}
}
```
New:
```go
	case *NamedArg:
		Inspect(n.Name, f)
		Inspect(n.Value, f)
	default:
		inspectQB(n, f)
	}
}
```

- [ ] **Step 8: Copy the dialect into the parsed file**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "ParseFile" --direction upstream --repo .
```
Expected: one result.
- On HIGH or CRITICAL: stop and report. The change only fills a new field, which is zero for modern files.
- On UNKNOWN: confirm with `git grep -n "parser.ParseFile(" -- internal/wasbas cmd` and go on.

Edit: `internal/wasbas/parser/parser.go`

Old:
```go
	file := &ast.File{Source: f}
```
New:
```go
	file := &ast.File{Source: f, Dialect: f.Dialect}
```

- [ ] **Step 9: Run the touched packages and watch them pass**

```bash
gofmt -l internal/wasbas/ast internal/wasbas/parser
go test ./internal/wasbas/ast/ ./internal/wasbas/parser/ -count=1
```
Expected:
- `gofmt -l` prints nothing. If it lists a file you wrote, run `gofmt -w` on it.
- `ok` for both packages. `TestCloneQB` and `TestInspectQB` pass.
- `TestClone`, `TestInspectP4a`, `TestInspectOrderAndSkip` and every parse golden are unchanged, because the new fields are nil or zero in modern trees.

- [ ] **Step 10: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): P4b A2 QB AST nodes, fields, Clone and Inspect" -- internal/wasbas/ast/qb.go internal/wasbas/ast/ast.go internal/wasbas/ast/expr.go internal/wasbas/ast/stmt.go internal/wasbas/ast/print.go internal/wasbas/ast/walk.go internal/wasbas/ast/clone_test.go internal/wasbas/parser/parser.go
```
Expected: `detect-changes` lists the edited symbols. Note any partial or UNKNOWN result in the report. The commit holds exactly these eight paths.

## Errata to the sections above (coordinator CR-B1, CR-B2, CR-B3, CR-B9)

The coordinator accepted four Part B change requests after the first chunk. They override the text above wherever the two disagree.

1. **CR-B2 replaces CR-A8. Only A5 touches the pending set.**
   - A3 and A4 do **not** edit `internal/wasbas/sema/coverage_test.go`.
   - B0 creates `var pending = map[diag.Code]bool{…}` with all 15 P4b codes. TestCoverage skips codes in it.
   - B2 removes WB1033, WB1034, WB2017, WB2018, WB2133, WB2134, WB4101, WB4103, WB4104, WB4106, WB4107 and WB4108. B3 removes WB2135 and WB2405.
   - A5 (batch 4) removes WB4004. It then deletes the empty set together with its doc comment ("// pending lists the P4b codes whose sema expectations arrive with later tasks …") and its use `&& !pending[e.Code]` in TestCoverage.
   - The header's Files list is corrected: `coverage_test.go` belongs to A5 only.
2. **CR-B3: B2 owns `sema/sema.go`.** B2 makes `manifestOptions` accept "qb" and "modern" and updates the `sema_test.go` pin `{"qb dialect", …, "WB4001@0:0"}`.
   - A5 rewrites only the handbook text about the manifest dialect.
   - A5 still flips the declared-suffix pin `{"Dim n% As Integer\n", "WB4001@1:5"}` in `sema_test.go`. That is a different row.
   - A1's `source.FileSet.AddWithDialect(path, text string, def source.Dialect)` stays as written, because B2 calls it.
3. **CR-B9: WB1033.** A4 reports both forms:
   - a value other than 0 or 1;
   - a second `OPTION BASE` in the same file with a different value.

   `OptionStmt.Name` stays `"Base"` as C.4 says. Sema compares it with `strings.EqualFold(name, "base")`, so either case would work.
4. **CR-B1: `INPUT$` and `STRING$` are plain calls.** `INPUT$(n)` parses as `CallExpr{Fun: &Ident{Name: <as written, e.g. "INPUT">, Suffix: '$'}, Args}`. `STRING$(n, c)` parses as the same kind of call of the name `STRING`.
   - The parser produces no special node.
   - The name keeps its written case, like every other `Ident`.
   - `builtins.Lookup` folds case, and B1's `LookupIn` must fold case the same way.
   - A3's golden pins `INPUT$(1)` in this form.

---

### Task A3: Parser QB statements

Minimal tests: the parse golden `qb_stmt` and the sema program `qb_parse.bas` (Part 0 §12), plus one pin row for CR-A10 next to A1's `'$DIALECT` row.

This task gives QB files the statement forms of §4.2, §4.5 and §4.6:
- GOSUB, RETURN, ON … GOTO/GOSUB, ON ERROR, RESUME, ERROR;
- `THEN n`, `ELSE n` and `IF c GOTO`;
- `NEXT a, b`;
- labels followed by a statement;
- SYSTEM, SWAP, `MID$` assignment, WRITE, `KEY ON`/`KEY OFF`;
- PRINT USING;
- bare `ERR`.

It also adds:
- the `qbwords` package with its statement-start checks (WB4101, WB4103, WB4104, WB4107, WB4108, and WB4001 for the P4c words);
- the strict `'$DIALECT` check (WB1034 and WB1010).

Modern files parse exactly as before. The only change for them is the `'$DIALECT` rule (CR-A10).

**Files:**
- Create: `internal/wasbas/qbwords/qbwords.go`
- Create: `internal/wasbas/parser/qb_stmt.go`
- Modify: `internal/wasbas/parser/parser.go` (`parser` gains `qb`; `ParseFile`)
- Modify: `internal/wasbas/parser/stmt.go` (`init`, `parseStmt`, `metacommand`, `parseCall`, `parsePrint`, `parseInput`, `parseLine`, `parseEnd`, `parseExit`, `parseReturn`)
- Modify: `internal/wasbas/parser/control.go` (`parseIf`)
- Modify: `internal/wasbas/parser/expr.go` (`parsePrimary`)
- Test: `internal/wasbas/parser/parser_test.go` (one row)
- Test: `internal/wasbas/testdata/parse/qb_stmt.bas`, and the generated `qb_stmt.ast`
- Test: `internal/wasbas/testdata/sema/qb_parse.bas`

- [ ] **Step 1: Write the failing tests**

Edit: `internal/wasbas/parser/parser_test.go`

Old:
```go
		{"'$DIALECT: QB", ""},
```
New:
```go
		{"'$DIALECT: QB", ""},
		{"'$DIALECT QB", "WB1010@1:1"},
```

File: `internal/wasbas/testdata/parse/qb_stmt.bas`
```
'$DIALECT: QB
' qb_stmt: the QB statements of Part 0 sections 4.2, 4.5 and 4.6 (P4b A3).
10 GOSUB 100
GOSUB Sub1
ON n GOTO 10, Sub1
ON n + 1 GOSUB 100, 200
ON ERROR GOTO Handler
ON LOCAL ERROR GOTO 0
ON ERROR RESUME NEXT
IF a THEN 10 ELSE 20
IF a THEN PRINT 1 ELSE 20
IF a GOTO 10
FOR i = 1 TO 2: FOR j = 1 TO 2
NEXT j, i
Again: PRINT ERR
? "x"; 1
PRINT USING "##.#"; x; y, z;
SWAP a, b
MID$(s$, 2, 1) = "x"
MID$(s$, 2) = t$
WRITE 1, "a"
WRITE
KEY ON
KEY OFF
ERROR 5
x = ERR + Err.Number
y$ = INPUT$(1)
20 SYSTEM
Sub1: RETURN
100 RETURN
200 RETURN Again
Handler: RESUME NEXT
RESUME
RESUME 0
RESUME Again
```

File: `internal/wasbas/testdata/sema/qb_parse.bas`
```
'$DIALECT: QB
' qb_parse: parser diagnostics of QB files (P4b A3, A4). Every checked line is a BadStmt.
'$DIALECT: QB ' expect: WB1034 @3:1
POKE 100, 1 ' expect: WB4101 @4:1
CALL ABSOLUTE(0) ' expect: WB4101 @5:1
SHELL "dir" ' expect: WB4103 @6:1
KEY 1, "x" ' expect: WB4103 @7:1
'$INCLUDE: 'qb.bi' ' expect: WB4103 @8:1
ON TIMER(1) GOSUB 10 ' expect: WB4104 @9:1
TIMER ON ' expect: WB4104 @10:1
KEY(1) ON ' expect: WB4104 @11:1
EXIT DEF ' expect: WB4107 @12:1
END DEF ' expect: WB4107 @13:1
LPRINT "x" ' expect: WB4108 @14:1
```

Notes on `qb_parse.bas`:
- Line 1 carries no expectation comment, because a comment would make the `'$DIALECT` value invalid.
- Every checked line ends as a BadStmt, so sema adds nothing, before or after B2.
- The file has no DATA line, because raw DATA would swallow the expectation comment.
- A4 appends its WB1033 lines at the end.

- [ ] **Step 2: Run the tests and watch them fail**

```bash
go test ./internal/wasbas/parser/ -run 'TestStatementErrors' -count=1
go test ./internal/wasbas/parser/ -run 'TestParseGoldens/qb_stmt' -count=1
go test ./internal/wasbas/sema/ -run 'TestExpect/qb_parse' -count=1
```
Expected: all three FAIL.
- `TestStatementErrors` reports `"'$DIALECT QB": diagnostics "", want "WB1010@1:1"`.
- `TestParseGoldens/qb_stmt` stops because `qb_stmt.ast` cannot be read.
- `TestExpect/qb_parse` reports "diagnostics differ": WB1034 and the WB41xx codes are missing, and sema errors for the unknown names appear instead.

- [ ] **Step 3: Create the `qbwords` package**

File: `internal/wasbas/qbwords/qbwords.go`
```go
// Package qbwords lists the QB words that WasBas rejects in QB files (Part 0
// §4.10). The parser checks statement words at the start of a statement; sema
// checks names in expressions before it creates an implicit variable. Every
// entry carries its diagnostic code and the text of the code's {feature}
// argument.
package qbwords

import "strings"

// Word is one rejected QB word: its diagnostic code ("WB4101" ...) and the
// {feature} text of the message. WB4107 has no {feature}; its Feature is only
// informational.
type Word struct{ Code, Feature string }

// The codes of §4.10: hardware is WB4101 (DOS memory and ports), dos WB4103
// (DOS services and devices), events WB4104 (event trapping), deffn WB4107
// (multi-line DEF FN), printer WB4108, and later WB4001 for the P4c words that
// P4b rejects (CR-A14).
const (
	hardware = "WB4101"
	dos      = "WB4103"
	events   = "WB4104"
	deffn    = "WB4107"
	printer  = "WB4108"
	later    = "WB4001"
)

// statements holds the statement keys (C.5): lower case, a name keeps its
// suffix, two words are joined by one space, and a trailing "(" means that the
// word is followed by a "(" token.
var statements = map[string]Word{}

// names holds the names that sema rejects in expressions, keyed like statements.
var names = map[string]Word{}

func init() {
	add(statements, hardware, "POKE", "OUT", "WAIT", "BLOAD", "BSAVE", "DEF SEG", "INTERRUPT", "INTERRUPTX",
		"CALL ABSOLUTE", "CALL INTERRUPT", "CALL INTERRUPTX")
	add(names, hardware, "PEEK", "INP", "VARPTR", "VARPTR$", "VARSEG", "SADD", "SETMEM")

	add(statements, dos, "CHAIN", "RUN", "SHELL", "ENVIRON", "CLEAR", "FILES", "CHDIR", "MKDIR", "RMDIR", "NAME",
		"TRON", "TROFF", "IOCTL", "VIEW PRINT", "KEY", "DATE$", "TIME$", "PEN", "STRIG")
	statements["$include"] = Word{dos, "'$INCLUDE"}
	add(names, dos, "ENVIRON$", "COMMAND$", "FRE", "ERDEV", "ERDEV$", "IOCTL$", "CSRLIN", "POS", "STICK",
		"DATE$", "TIME$", "PEN", "STRIG")

	add(statements, events, "ON KEY", "ON TIMER", "ON PLAY", "ON STRIG", "ON COM", "ON PEN", "ON UEVENT")
	for _, w := range []string{"TIMER", "PLAY", "STRIG"} {
		add(statements, events, w+" ON", w+" OFF", w+" STOP")
	}
	statements["key("] = Word{events, "KEY(n)"}
	statements["com("] = Word{events, "COM(n)"}
	statements["strig("] = Word{events, "STRIG(n)"}

	add(statements, deffn, "EXIT DEF", "END DEF")

	add(statements, printer, "LPRINT", "LPRINT USING", "WIDTH LPRINT")
	add(names, printer, "LPOS")

	add(statements, later, "SCREEN", "PSET", "PRESET", "CIRCLE", "PAINT", "DRAW", "PALETTE", "SOUND", "PLAY",
		"OPEN", "CLOSE", "KILL", "VIEW", "WINDOW", "PCOPY", "GET", "PUT", "FIELD", "LSET", "RSET", "SEEK",
		"LOCK", "UNLOCK")
	// "WRITE#1" lexes as the name WRITE with the suffix '#'; so do the other file words.
	for _, w := range []string{"CLOSE", "GET", "PUT", "FIELD", "SEEK", "LOCK", "UNLOCK", "WRITE"} {
		statements[strings.ToLower(w)+"#"] = Word{later, w + " #"}
	}
	add(names, later, "EOF", "LOF", "FREEFILE", "POINT", "PMAP", "LOC", "MKI$", "MKL$", "MKS$", "MKD$",
		"CVI", "CVL", "CVS", "CVD")
}

// add enters each feature under its lower-case spelling.
func add(m map[string]Word, code string, features ...string) {
	for _, f := range features {
		m[strings.ToLower(f)] = Word{code, f}
	}
}

// Statement returns the entry of a statement key (C.5), matched case-insensitively.
func Statement(key string) (Word, bool) {
	w, ok := statements[strings.ToLower(key)]
	return w, ok
}

// Name returns the entry of a name used in an expression ("csrlin", "peek",
// "date$"), matched case-insensitively. Sema calls it before it creates an
// implicit variable (B2).
func Name(key string) (Word, bool) {
	w, ok := names[strings.ToLower(key)]
	return w, ok
}

// Statements returns the QB statement words that WasBas supports (§4.1), lower
// case and in §4.1 order, for manual.ExpectedNames. P4c appends its words.
func Statements() []string {
	return []string{"resume", "error", "defint", "deflng", "defsng", "defdbl", "defstr", "def", "declare",
		"common", "swap", "mid$", "write", "system", "key"}
}
```

`qbwords` imports only `strings`. It is a leaf package that both the parser and sema can import. Every code is one of the six constants:
- `qb_parse.bas` exercises each WB41xx constant at least once;
- WB4001 is an existing catalog code.

So a misspelt code cannot reach `diag.New`.

- [ ] **Step 4: Impact analysis for the functions this task edits**

Run one call per symbol:
```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseStmt" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "metacommand" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseCall" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parsePrint" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseInput" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseLine" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseEnd" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseExit" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseReturn" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseIf" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parsePrimary" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "ParseFile" --direction upstream --repo .
```
Expected: one risk level per symbol.
- On HIGH or CRITICAL: stop and report to the coordinator. Every QB branch is guarded by `p.qb`, which is false for modern files. The only modern change is the stricter `'$DIALECT` check.
- On UNKNOWN (common for WasBas symbols): confirm the callers with the commands below, then continue.

```bash
git grep -n -w -E "parseStmt|metacommand|parseCall|parsePrint|parseInput|parseLine|parseEnd|parseExit|parseReturn|parseIf|parsePrimary" -- internal/wasbas/parser
git grep -n "parser.ParseFile(" -- internal cmd
```
Expected:
- The first command finds callers only inside `internal/wasbas/parser`: the `stmtParsers` registrations, `parseBlock` and `singleLineStmts`, and the expression parser.
- The second finds the existing ParseFile users. The file does not use it this way, so their modern input is unaffected.

The `init` registration in `stmt.go` and the new unexported `parser.qb` field have no callers outside the package. No impact call is needed for them.

- [ ] **Step 5: Create `qb_stmt.go`**

File: `internal/wasbas/parser/qb_stmt.go`
```go
package parser

import (
	"slices"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/qbwords"
	"aurago/internal/wasbas/source"
)

// qbStmtWords maps a QB statement word to its parser (C.6). The key is the word
// in lower case plus its suffix ("mid$"). qb_stmt.go and qb_decl.go fill the
// map in init(), which avoids an initialization cycle; P4c adds its words the
// same way.
var qbStmtWords = map[string]stmtFunc{}

func init() {
	qbStmtWords["resume"] = parseResume
	qbStmtWords["error"] = parseErrorStmt
	qbStmtWords["swap"] = parseSwap
	qbStmtWords["mid$"] = parseMidAssign
	qbStmtWords["write"] = parseWrite
	qbStmtWords["system"] = parseSystem
	qbStmtWords["key"] = parseKey
}

// splitNext rewrites "NEXT a, b" as "NEXT a : NEXT b" in a QB file (P4b-13),
// so that each NEXT closes one For. The made-up COLON and NEXT tokens take the
// comma's span.
func splitNext(toks []lexer.Token) []lexer.Token {
	out := make([]lexer.Token, 0, len(toks))
	inNext := false
	for i, t := range toks {
		split := inNext && t.Kind == lexer.COMMA && toks[i-1].Kind == lexer.IDENT &&
			i+1 < len(toks) && toks[i+1].Kind == lexer.IDENT
		switch {
		case split:
			colon := lexer.Token{Kind: lexer.COLON, Span: t.Span, Text: ":"}
			next := lexer.Token{Kind: lexer.NEXT, Span: t.Span, Text: "NEXT"}
			out = append(out, colon, next)
			continue
		case t.Kind == lexer.NEXT:
			inNext = true
		case t.Kind == lexer.IDENT:
			// A name keeps the state: "NEXT a" may go on with ", b".
		default:
			inNext = false
		}
		out = append(out, t)
	}
	return out
}

// wordKey is the lookup key of a word: lower case plus its suffix ("mid$").
func wordKey(t lexer.Token) string {
	key := strings.ToLower(t.Text)
	if t.Suffix != 0 {
		key += string(t.Suffix)
	}
	return key
}

// peekTok returns the token n places ahead, or the last token (EOF) at the end.
func (p *parser) peekTok(n int) lexer.Token {
	if i := p.pos + n; i < len(p.toks) {
		return p.toks[i]
	}
	return p.toks[len(p.toks)-1]
}

// isZero reports whether t is the number 0 (ON ERROR GOTO 0, RESUME 0).
func isZero(t lexer.Token) bool {
	v, ok := lexer.IntValue(t.Text)
	return t.Kind == lexer.INT && ok && v == 0
}

// skipBad skips the rest of the statement and returns a BadStmt from t.
func (p *parser) skipBad(t lexer.Token) ast.Stmt {
	p.skipToEOS()
	return p.bad(t)
}

// qbLabel reports whether "Name:" at the start of a line, with a statement
// after it, is a label. That holds only in QB files, and only when Name is
// neither a builtin nor a QB statement word (P4b-13, CR-A13), so "CLS: PRINT"
// stays a call.
func (p *parser) qbLabel(t lexer.Token) bool {
	if !p.qb || builtins.Lookup(t.Text) != nil {
		return false
	}
	key := wordKey(t)
	if _, ok := qbStmtWords[key]; ok {
		return false
	}
	_, ok := qbwords.Statement(key)
	return !ok
}

// qbStmt parses the QB statement word at the current IDENT (C.6): a
// qbStmtWords entry, else a qbwords entry, which is rejected with its code. ok
// is false outside QB files, before an assignment, "." or ":=", and for every
// other name.
func (p *parser) qbStmt() (ast.Stmt, bool) {
	if !p.qb {
		return nil, false
	}
	next := p.peekKind(1)
	if _, isAssign := assignOp(next); isAssign || next == lexer.DOT || next == lexer.COLONEQ {
		return nil, false
	}
	if fn, ok := qbStmtWords[wordKey(p.cur())]; ok {
		return fn(p), true
	}
	return p.rejectWord()
}

// rejectWord reports the qbwords entry of the statement at the current token.
// It tries the two-word key, then the "(" key, then the word itself (C.5). It
// skips the statement and returns a BadStmt; ok is false when the table has no
// entry.
func (p *parser) rejectWord() (ast.Stmt, bool) {
	t, n := p.cur(), p.peekTok(1)
	key := wordKey(t)
	if n.Kind == lexer.IDENT || n.Kind.IsKeyword() {
		if w, ok := qbwords.Statement(key + " " + wordKey(n)); ok {
			return p.reject(t, n, w), true
		}
	}
	if n.Kind == lexer.LPAREN {
		if w, ok := qbwords.Statement(key + "("); ok {
			return p.reject(t, t, w), true
		}
	}
	if w, ok := qbwords.Statement(key); ok {
		return p.reject(t, t, w), true
	}
	return nil, false
}

// reject reports w over the tokens first to last, skips the rest of the
// statement and returns a BadStmt.
func (p *parser) reject(first, last lexer.Token, w qbwords.Word) ast.Stmt {
	p.reportWord(source.Span{Start: first.Span.Start, End: last.Span.End}, w)
	return p.skipBad(first)
}

// reportWord reports a qbwords entry. The {feature} argument is passed only
// when the code's template has it (WB4107 has none).
func (p *parser) reportWord(s source.Span, w qbwords.Word) {
	code := diag.Code(w.Code)
	if e, ok := diag.Lookup(code); ok && slices.Contains(e.Args, "feature") {
		p.errorAt(s, code, "feature", w.Feature)
		return
	}
	p.errorAt(s, code)
}

// parseGoSub parses GOSUB label (§4.2). Modern files keep parseUnsupported.
func parseGoSub(p *parser) ast.Stmt {
	if !p.qb {
		return parseUnsupported(p)
	}
	t := p.next()
	label := p.labelRef()
	if label == nil {
		return p.skipBad(t)
	}
	return &ast.GoSubStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Label: label}
}

// parseGoSubReturn parses RETURN [label] in a QB file. It is always a GOSUB
// return, also inside a SUB or FUNCTION (C.4).
func parseGoSubReturn(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.GoSubReturnStmt{}
	if !p.isEOS() {
		if s.Label = p.labelRef(); s.Label == nil {
			return p.skipBad(t)
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseOn parses the ON statements of a QB file (§4.2): ON [LOCAL] ERROR ...,
// the event traps (WB4104) and ON expr GOTO|GOSUB labels. Modern files keep
// parseUnsupported.
func parseOn(p *parser) ast.Stmt {
	if !p.qb {
		return parseUnsupported(p)
	}
	t := p.next()
	if isWord(p.cur(), "local") && isWord(p.peekTok(1), "error") {
		p.next()
	}
	if isWord(p.cur(), "error") {
		return p.parseOnError(t)
	}
	if n := p.cur(); n.Kind == lexer.IDENT {
		if w, ok := qbwords.Statement("on " + wordKey(n)); ok {
			return p.reject(t, n, w)
		}
	}
	s := &ast.OnGoToStmt{Index: p.parseExpr()}
	switch p.kind() {
	case lexer.GOTO:
	case lexer.GOSUB:
		s.GoSub = true
	default:
		p.expect(lexer.GOTO, "'GoTo' or 'GoSub'")
		return p.skipBad(t)
	}
	p.next()
	for {
		label := p.labelRef()
		if label == nil {
			return p.skipBad(t)
		}
		s.Labels = append(s.Labels, label)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseOnError parses the rest of ON [LOCAL] ERROR: GOTO label, GOTO 0 or
// RESUME NEXT (§4.2). t is the ON token; the current token is ERROR.
func (p *parser) parseOnError(t lexer.Token) ast.Stmt {
	p.next()
	s := &ast.OnErrorStmt{}
	switch {
	case p.got(lexer.GOTO):
		if isZero(p.cur()) {
			p.next()
		} else if s.Label = p.labelRef(); s.Label == nil {
			return p.skipBad(t)
		}
	case isWord(p.cur(), "resume") && p.peekKind(1) == lexer.NEXT:
		p.next()
		p.next()
		s.ResumeNext = true
	default:
		p.errorAt(p.cur().Span, "WB1010", "expected", "'GoTo' or 'Resume Next'", "found", describe(p.cur()))
		return p.skipBad(t)
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseResume parses RESUME, RESUME 0, RESUME NEXT and RESUME label (§4.2).
func parseResume(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ResumeStmt{}
	switch {
	case p.isEOS():
	case p.kind() == lexer.NEXT:
		p.next()
		s.Next = true
	case isZero(p.cur()):
		p.next()
	default:
		if s.Label = p.labelRef(); s.Label == nil {
			return p.skipBad(t)
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseErrorStmt parses ERROR n (§4.2).
func parseErrorStmt(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ErrorStmt{Number: p.parseExpr()}
	s.S = p.span(t.Span.Start)
	return s
}

// parseSwap parses SWAP a, b (§4.5); sema checks that both are variables.
func parseSwap(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.SwapStmt{A: p.parseTarget()}
	if _, ok := p.expect(lexer.COMMA, "','"); !ok {
		return p.skipBad(t)
	}
	s.B = p.parseTarget()
	s.S = p.span(t.Span.Start)
	return s
}

// parseMidAssign parses MID$(target, start[, length]) = value (§4.5). Only a
// MID$ at the start of a statement is an assignment; in an expression it stays
// a call.
func parseMidAssign(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.MidAssignStmt{}
	if _, ok := p.expect(lexer.LPAREN, "'('"); !ok {
		return p.skipBad(t)
	}
	s.Target = p.parseExpr()
	if _, ok := p.expect(lexer.COMMA, "','"); !ok {
		return p.skipBad(t)
	}
	s.Start = p.parseExpr()
	if p.got(lexer.COMMA) {
		s.Length = p.parseExpr()
	}
	if _, ok := p.expect(lexer.RPAREN, "')'"); !ok {
		return p.skipBad(t)
	}
	if _, ok := p.expect(lexer.EQ, "'='"); !ok {
		return p.skipBad(t)
	}
	s.Value = p.parseExpr()
	s.S = p.span(t.Span.Start)
	return s
}

// parseWrite parses WRITE [expr {, expr}] (§4.5). WRITE # is P4c.
func parseWrite(p *parser) ast.Stmt {
	t := p.next()
	if p.kind() == lexer.HASH {
		return p.fileStmt(t, "WRITE #")
	}
	s := &ast.WriteStmt{}
	if !p.isEOS() {
		s.Items = append(s.Items, p.parseExpr())
		for p.got(lexer.COMMA) {
			s.Items = append(s.Items, p.parseExpr())
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseSystem parses SYSTEM: an End without a code (§4.2).
func parseSystem(p *parser) ast.Stmt {
	t := p.next()
	return &ast.EndStmt{Base: ast.Base{S: t.Span}}
}

// parseKey parses KEY ON and KEY OFF, which give no node (C.4). Every other KEY
// form is rejected through qbwords: KEY(n) with WB4104, the rest with WB4103.
func parseKey(p *parser) ast.Stmt {
	if n := p.peekTok(1); n.Kind == lexer.ON || isWord(n, "off") {
		p.next()
		p.next()
		return nil
	}
	s, _ := p.rejectWord()
	return s
}

// thenWord consumes THEN. In QB files a GOTO may stand in its place, because
// "IF c GOTO lbl" is "IF c THEN GOTO lbl" (CR-A6); the GOTO stays for the
// branch to parse.
func (p *parser) thenWord() bool {
	if p.qb && p.kind() == lexer.GOTO {
		return true
	}
	_, ok := p.expect(lexer.THEN, "'Then'")
	return ok
}

// lineBranch parses the statements of a single-line If branch. In QB files a
// line number alone is a GoTo with the number's span (P4b-13).
func (p *parser) lineBranch() []ast.Stmt {
	if p.qb && p.kind() == lexer.INT {
		t := p.next()
		label := &ast.Ident{Base: ast.Base{S: t.Span}, Name: t.Text}
		return []ast.Stmt{&ast.GoToStmt{Base: ast.Base{S: t.Span}, Label: label}}
	}
	return p.singleLineStmts()
}

// parsePrintUsing parses PRINT USING f; v {(; | ,) v} [; | ,] (§4.6). The items
// have the plain Print shape and every item has a Value; the ";" after the
// format is not an item. t is PRINT; the current token is USING.
func (p *parser) parsePrintUsing(t lexer.Token, s *ast.PrintStmt) ast.Stmt {
	p.next()
	s.Using = p.parseExpr()
	if _, ok := p.expect(lexer.SEMI, "';'"); !ok {
		return p.skipBad(t)
	}
	for {
		start := p.cur().Span.Start
		item := &ast.PrintItem{Value: p.parseExpr()}
		switch p.kind() {
		case lexer.SEMI:
			item.Sep = ';'
			p.next()
		case lexer.COMMA:
			item.Sep = ','
			p.next()
		}
		item.S = p.span(start)
		s.Items = append(s.Items, item)
		if item.Sep == 0 || p.isEOS() {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// fileStmt rejects PRINT #, INPUT #, WRITE # and LINE INPUT # until P4c
// (§4.10). t is the statement's first token; the current token is the HASH.
func (p *parser) fileStmt(t lexer.Token, feature string) ast.Stmt {
	p.errorAt(t.Span, "WB4001", "feature", feature)
	return p.skipBad(t)
}

// lineGraphics rejects QB LINE graphics until P4c (§4.8). t is LINE.
func (p *parser) lineGraphics(t lexer.Token) ast.Stmt {
	p.errorAt(t.Span, "WB4001", "feature", "LINE")
	return p.skipBad(t)
}

// defEnd rejects EXIT DEF and END DEF (WB4107, CR-A7). t is EXIT or END; the
// current token is DEF.
func (p *parser) defEnd(t lexer.Token) ast.Stmt {
	w, _ := qbwords.Statement(wordKey(t) + " def")
	return p.reject(t, p.cur(), w)
}

// callWord rejects CALL ABSOLUTE, CALL INTERRUPT and CALL INTERRUPTX (WB4101).
// t is CALL; the current token is the procedure name.
func (p *parser) callWord(t lexer.Token) (ast.Stmt, bool) {
	n := p.cur()
	w, ok := qbwords.Statement("call " + wordKey(n))
	if !ok {
		return nil, false
	}
	return p.reject(t, n, w), true
}

// errNumber is a bare ERR in a QB expression: Err.Number, with every span on
// the word (C.4).
func errNumber(t lexer.Token) ast.Expr {
	b := ast.Base{S: t.Span}
	return &ast.SelectorExpr{Base: b, X: &ast.Ident{Base: b, Name: "Err"}, Sel: &ast.Ident{Base: b, Name: "Number"}}
}

// dialectLine checks a '$DIALECT metacommand. It must be on line 1 (WB1034)
// and have the strict form "'$DIALECT: QB|Modern|Default" of §4.1 (WB1010,
// CR-A10). source.DetectDialect decides what is valid, so the parser and
// FileSet.Add agree.
func (p *parser) dialectLine(t lexer.Token) {
	if t.Span.Start.Line != 1 {
		p.errorAt(t.Span, "WB1034")
		return
	}
	if _, ok := source.DetectDialect("'" + t.Text); ok {
		return
	}
	rest := strings.TrimSpace(t.Text[len("$DIALECT"):])
	if value, ok := strings.CutPrefix(rest, ":"); ok {
		p.errorAt(t.Span, "WB1010", "expected", "QB or Modern", "found", foundText(value))
		return
	}
	p.errorAt(t.Span, "WB1010", "expected", "':'", "found", foundText(rest))
}

// foundText is the {found} text of a '$DIALECT error: the text in quotes, or
// "end of line".
func foundText(s string) string {
	if s = strings.TrimSpace(s); s == "" {
		return "end of line"
	}
	return "'" + s + "'"
}

// includeLine rejects '$INCLUDE (WB4103). The lexer makes it a metacommand in
// QB files only (CR-A11).
func (p *parser) includeLine(t lexer.Token) {
	w, _ := qbwords.Statement("$include")
	p.reportWord(t.Span, w)
}
```

- [ ] **Step 6: Give the parser its dialect flag and the `NEXT a, b` pass**

Edit: `internal/wasbas/parser/parser.go`

Old:
```go
	container  string // WB1031 container text of the member list being parsed; "" outside
}
```
New:
```go
	container  string // WB1031 container text of the member list being parsed; "" outside
	qb         bool   // a QB file (P4b-3): qb_stmt.go and qb_decl.go apply
}
```

Edit: `internal/wasbas/parser/parser.go`

Old:
```go
	toks, lexDiags := lexer.Tokenize(f)
	p := &parser{f: f, toks: toks, errAt: map[int]bool{}}
```
New:
```go
	toks, lexDiags := lexer.Tokenize(f)
	qb := f.Dialect == source.DialectQB
	if qb {
		toks = splitNext(toks)
	}
	p := &parser{f: f, toks: toks, errAt: map[int]bool{}, qb: qb}
```

- [ ] **Step 7: Hook the QB forms into `stmt.go`**

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
	stmtParsers[lexer.CALL] = parseCall
	for _, k := range []lexer.Kind{lexer.GOSUB, lexer.ON} {
		stmtParsers[k] = parseUnsupported
	}
}
```
New:
```go
	stmtParsers[lexer.CALL] = parseCall
	stmtParsers[lexer.GOSUB] = parseGoSub
	stmtParsers[lexer.ON] = parseOn
}
```

The registration stays in `stmt.go`. The init functions run in file-name order, and `stmt.go` runs after `qb_stmt.go`, so a registration in `qb_stmt.go` would be overwritten.

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
		if t.Kind == lexer.IDENT && t.Suffix == 0 && p.peekKind(1) == lexer.COLON &&
			(p.peekKind(2) == lexer.NEWLINE || p.peekKind(2) == lexer.EOF) {
```
New:
```go
		if t.Kind == lexer.IDENT && t.Suffix == 0 && p.peekKind(1) == lexer.COLON &&
			(p.peekKind(2) == lexer.NEWLINE || p.peekKind(2) == lexer.EOF || p.qbLabel(t)) {
```

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
	if t.Kind == lexer.IDENT {
		return p.parseSimple()
	}
```
New:
```go
	if t.Kind == lexer.IDENT {
		if s, ok := p.qbStmt(); ok {
			return s
		}
		return p.parseSimple()
	}
```

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
func (p *parser) metacommand() {
	t := p.next()
	upper := strings.ToUpper(t.Text)
	if !strings.HasPrefix(upper, "$DIALECT") {
		return
	}
	value := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(upper[len("$DIALECT"):]), ":"))
	switch value {
	case "", "DEFAULT", "MODERN", "QB":
	default:
		p.errorAt(t.Span, "WB1006", "name", t.Text)
	}
}
```
New:
```go
// metacommand checks a metacommand line: '$DIALECT (dialectLine) and, in QB
// files, '$INCLUDE (WB4103, CR-A11). '$DYNAMIC and '$STATIC do nothing.
func (p *parser) metacommand() {
	t := p.next()
	upper := strings.ToUpper(t.Text)
	switch {
	case strings.HasPrefix(upper, "$DIALECT"):
		p.dialectLine(t)
	case strings.HasPrefix(upper, "$INCLUDE"):
		p.includeLine(t)
	}
}
```

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
func parseCall(p *parser) ast.Stmt {
	t := p.next()
	if p.kind() != lexer.IDENT {
```
New:
```go
func parseCall(p *parser) ast.Stmt {
	t := p.next()
	if p.qb && p.kind() == lexer.IDENT {
		if s, ok := p.callWord(t); ok {
			return s
		}
	}
	if p.kind() != lexer.IDENT {
```

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
func parsePrint(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.PrintStmt{}
	for !p.isEOS() {
```
New:
```go
func parsePrint(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.PrintStmt{}
	if p.qb && p.kind() == lexer.HASH {
		return p.fileStmt(t, "PRINT #")
	}
	if p.qb && isWord(p.cur(), "using") {
		return p.parsePrintUsing(t, s)
	}
	for !p.isEOS() {
```

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
func parseInput(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.InputStmt{}
```
New:
```go
func parseInput(p *parser) ast.Stmt {
	t := p.next()
	if p.qb && p.kind() == lexer.HASH {
		return p.fileStmt(t, "INPUT #")
	}
	s := &ast.InputStmt{}
```

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
	if t.Kind == lexer.LINE {
		if p.kind() != lexer.INPUT {
```
New:
```go
	if t.Kind == lexer.LINE {
		if p.qb && p.kind() != lexer.INPUT {
			return p.lineGraphics(t)
		}
		if p.kind() != lexer.INPUT {
```

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
		p.next()
	}
	s := &ast.LineInputStmt{}
```
New:
```go
		p.next()
	}
	if p.qb && p.kind() == lexer.HASH {
		return p.fileStmt(t, "LINE INPUT #")
	}
	s := &ast.LineInputStmt{}
```

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
func parseEnd(p *parser) ast.Stmt {
	t := p.next()
	if f := p.endFeature(); f != "" {
```
New:
```go
func parseEnd(p *parser) ast.Stmt {
	t := p.next()
	if p.qb && isWord(p.cur(), "def") {
		return p.defEnd(t)
	}
	if f := p.endFeature(); f != "" {
```

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
func parseExit(p *parser) ast.Stmt {
	t := p.next()
	kind, ok := exitKind(p.kind())
```
New:
```go
func parseExit(p *parser) ast.Stmt {
	t := p.next()
	if p.qb && isWord(p.cur(), "def") {
		return p.defEnd(t)
	}
	kind, ok := exitKind(p.kind())
```

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
func parseReturn(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ReturnStmt{}
```
New:
```go
func parseReturn(p *parser) ast.Stmt {
	if p.qb {
		return parseGoSubReturn(p)
	}
	t := p.next()
	s := &ast.ReturnStmt{}
```

`stmt.go` keeps its imports. `strings` is still used by `metacommand` and `parseOption`, and WB1006 for unknown metacommands stays in the lexer.

- [ ] **Step 8: `THEN n`, `ELSE n` and `IF c GOTO` in `parseIf`**

Edit: `internal/wasbas/parser/control.go`

Old:
```go
	if _, ok := p.expect(lexer.THEN, "'Then'"); !ok {
		p.skipToEOS()
		s.S = p.span(t.Span.Start)
		return s
	}
	if k := p.kind(); k != lexer.NEWLINE && k != lexer.EOF {
		s.SingleLine = true
		p.singleLine++
		s.Then = p.singleLineStmts()
		if p.got(lexer.ELSE) {
			s.HasElse = true
			s.Else = p.singleLineStmts()
		}
```
New:
```go
	if !p.thenWord() {
		p.skipToEOS()
		s.S = p.span(t.Span.Start)
		return s
	}
	if k := p.kind(); k != lexer.NEWLINE && k != lexer.EOF {
		s.SingleLine = true
		p.singleLine++
		s.Then = p.lineBranch()
		if p.got(lexer.ELSE) {
			s.HasElse = true
			s.Else = p.lineBranch()
		}
```

- [ ] **Step 9: Bare `ERR` in `parsePrimary`**

Edit: `internal/wasbas/parser/expr.go`

Old:
```go
	case lexer.IDENT:
		return p.parsePostfixName()
	case lexer.LPAREN:
		p.next()
		x := p.parseExpr()
```
New:
```go
	case lexer.IDENT:
		if p.qb && isWord(t, "err") && p.peekKind(1) != lexer.DOT {
			return errNumber(p.next())
		}
		return p.parsePostfixName()
	case lexer.LPAREN:
		p.next()
		x := p.parseExpr()
```

- [ ] **Step 10: Generate the `qb_stmt` parse golden and review it**

This step writes a golden with `-update`. The `-run` filter leaves every other golden as it is.

```bash
gofmt -l internal/wasbas/qbwords internal/wasbas/parser
go test ./internal/wasbas/parser/ -run 'TestParseGoldens/qb_stmt' -update -count=1
git status --short -- internal/wasbas/testdata/parse
```
Expected:
- `gofmt -l` prints nothing.
- The test prints `ok`.
- `git status` lists only `?? internal/wasbas/testdata/parse/qb_stmt.bas` and `?? internal/wasbas/testdata/parse/qb_stmt.ast`.

Review `qb_stmt.ast` against this checklist. If a line is wrong, **fix the parser, not the golden**, and then regenerate.
- The `File` node shows the QB dialect.
- There is **no** `Diagnostics:` section.
- `10 GOSUB 100` gives `LabelStmt{Name "10", Number true}`, then `GoSubStmt` whose `Label` is the Ident "100". `GOSUB Sub1` gives the Label "Sub1".
- `ON n GOTO 10, Sub1` gives `OnGoToStmt{GoSub false}` with Labels "10" and "Sub1". The GOSUB line has `GoSub true` and an `Index` that is a binary `n + 1`.
- The three ON ERROR lines give, in order:
  - `OnErrorStmt` with Label "Handler";
  - `OnErrorStmt` with no Label and `ResumeNext false`;
  - `OnErrorStmt{ResumeNext true}`.

  `LOCAL` leaves no trace.
- `IF a THEN 10 ELSE 20` gives a single-line `IfStmt` with `HasElse`. `Then` holds one `GoToStmt` "10" and `Else` holds one `GoToStmt` "20". Each GoTo and its Label have the span of the number token alone.
- `IF a THEN PRINT 1 ELSE 20` gives Then `[PrintStmt]` and Else `[GoToStmt "20"]`.
- `IF a GOTO 10` gives Then `[GoToStmt "10"]`. Its span starts at `GOTO`.
- The outer `ForStmt` (`i`, NextVar `i`) holds the inner `ForStmt` (`j`, NextVar `j`). The outer span ends at the `i` of `NEXT j, i`.
- `Again: PRINT ERR` gives `LabelStmt "Again"`, then a `PrintStmt` whose item `Value` is `SelectorExpr`. In it, `X` is the Ident "Err" and `Sel` is the Ident "Number", and all three spans equal the `ERR` word's span.
- `? "x"; 1` gives a `PrintStmt` with two items: "x" with Sep `;`, and 1 with no Sep.
- PRINT USING gives `Using` = StringLit "##.#" and three items (x `;`, y `,`, z `;`), every one with a Value.
- `SwapStmt{A a, B b}`. The first `MidAssignStmt` has Target, Start, Length and Value. The second has a nil Length.
- `WRITE 1, "a"` gives a `WriteStmt` with 2 Items and a nil File. `WRITE` gives a `WriteStmt` with no Items.
- `KEY ON` and `KEY OFF` leave **no** node: `ErrorStmt{IntLit 5}` follows the empty WRITE directly.
- `x = ERR + Err.Number`: the left operand is the bare-ERR `SelectorExpr`, with all spans on the word. The right operand is the ordinary `SelectorExpr` (`Ident Err`, `Sel Number`), with its own spans.
- `y$ = INPUT$(1)`: the value is a `CallExpr` whose `Fun` is an Ident with Name "INPUT" and Suffix `$` (CR-B1).
- `20 SYSTEM` gives `LabelStmt "20"` and then `EndStmt` with no Code, spanning the word.
- `Sub1: RETURN` and `100 RETURN` give `GoSubReturnStmt` without a Label. `200 RETURN Again` gives the Label "Again".
- `Handler: RESUME NEXT` gives `ResumeStmt{Next true}`. `RESUME` and `RESUME 0` give `ResumeStmt{}`. `RESUME Again` gives the Label "Again".
- No `ReturnStmt` appears anywhere.

- [ ] **Step 11: Run the parser and sema tests and watch them pass**

```bash
go test ./internal/wasbas/parser/ -count=1
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect|TestCoverage)' -count=1
```
Expected: both print `ok`.
- `TestStatementErrors` passes with the new `'$DIALECT QB` row.
- Every other parse golden is unchanged.
- `TestExpect/qb_parse` matches all 11 expectations.
- `TestCoverage` stays green, because the P4b codes are still in B0's `pending` set (CR-B2).

A3 changes no hashed handbook input, so rule P4b-23 does not apply.

- [ ] **Step 12: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): P4b A3 parser QB statements and qbwords" -- internal/wasbas/qbwords/qbwords.go internal/wasbas/parser/qb_stmt.go internal/wasbas/parser/parser.go internal/wasbas/parser/stmt.go internal/wasbas/parser/control.go internal/wasbas/parser/expr.go internal/wasbas/parser/parser_test.go internal/wasbas/testdata/parse/qb_stmt.bas internal/wasbas/testdata/parse/qb_stmt.ast internal/wasbas/testdata/sema/qb_parse.bas
```
Expected: `detect-changes` lists the edited parser symbols and the new files. Note any partial or UNKNOWN result in the report. The commit holds exactly these ten paths.

## Check: callers of `parseStmt` and a nil statement (no erratum needed)

I checked whether every caller copes with the nil statement that `parseKey` returns for `KEY ON` and `KEY OFF`. They all do, so A3 needs no change.

**Callers of `parseStmt`:**
- `parser.go:196` (`parseBlock`) appends only a non-nil result. Its label test `s.(*ast.LabelStmt)` on a nil interface gives false, so the code goes on to `endStmt`.
- `control.go:53` (`singleLineStmts`) appends only a non-nil result. This covers `IF x THEN KEY ON`, and A3's `lineBranch` calls `singleLineStmts`.
- `lambda.go:55` (`lambdaStmt`) returns `nil` instead of `[]ast.Stmt{s}`. A multi-line lambda body goes through `parseBlock`.
- `class.go:256` and `class.go:287` (`member`) throw the result away.
- `unsupported.go:56` returns `p.parseStmt(), true` to `parseSimple`, which passes it on to `parseStmt`'s caller. That caller is one of the callers above.

**Callers of a `stmtParsers` entry:**
- `stmt.go:71` (`parseStmt`).
- `module.go:83`: `Public`/`Private` before DIM, CONST, SUB, FUNCTION or TYPE. It checks `if s == nil { return nil, true }`, and it never dispatches to KEY.

A3 returns a plain nil interface, never a typed nil: `return nil` in `parseKey`, and `rejectWord` returns `nil, false`.

---

### Task A4: Parser QB declarations

Minimal tests:
- the parse golden `qb_decl`;
- `qb_parse.bas` gains its WB1033 lines;
- one format test: a QB file comes back unchanged (Part 0 §12).

This task gives QB files:
- the declarations of §4.3: DEFtype, single-line `DEF FN`, DECLARE, COMMON, SHARED, `SUB … STATIC`, `OPTION BASE`, `STRING * n`;
- no type sharing in `DIM a, b AS T` (CR-A4);
- the raw DATA items of §4.4.

Both dialects get the keyword `LINE` as a member name (`e.Line`, `Property Line`, `Function Line`, `Sub Line`). The formatter returns a QB file unchanged.

Modern files parse exactly as before, with one exception: `x.Line` and the `Line` members were WB1010 and are now names.

Diagnostics this task adds:
- WB1019 for DEFtype, DEF FN, DECLARE, COMMON and OPTION BASE inside a procedure. The kind is the upper-case word, or "DEF FN" or "OPTION BASE". Part 0 only says "module level" for OPTION BASE. WB1019 names the rule better than WB1026 ("must come before all other statements"), which QB files do not follow.
- WB1033 for both forms (CR-B9), at the value token.
- WB4107 for a multi-line DEF FN (CR-A7).
- WB4101 for DEF SEG. `qbStmtWords["def"]` comes before the qbwords lookup, so `parseDef` checks "def seg" itself.

**Files:**
- Create: `internal/wasbas/parser/qb_decl.go`
- Modify: `internal/wasbas/parser/parser.go` (`parser` gains `optionBase`)
- Modify: `internal/wasbas/parser/decl.go` (`parseDim`, `procDecl`, `parseParam`)
- Modify: `internal/wasbas/parser/stmt.go` (`parseData`, `parseOption`)
- Modify: `internal/wasbas/parser/typeref.go` (`typeRef`)
- Modify: `internal/wasbas/parser/expr.go` (`memberName`)
- Modify: `internal/wasbas/parser/class.go` (`parseProperty`)
- Modify: `internal/wasbas/format/format.go` (`Source`)
- Test: `internal/wasbas/format/format_test.go` (one test)
- Test: `internal/wasbas/testdata/parse/qb_decl.bas`, and the generated `qb_decl.ast`
- Test: `internal/wasbas/testdata/sema/qb_parse.bas` (three lines)

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/testdata/parse/qb_decl.bas`
```
'$DIALECT: QB
' qb_decl: QB declarations of Part 0 sections 4.3 and 4.4, and the Line member name (P4b A4).
DEFINT A-Z, i
DEFSTR z-s
DEF FNsq (x) = x * x
DEF FNpi# = 3.14159
DECLARE SUB Show (BYVAL a AS INTEGER, s$, arr() AS ANY)
DECLARE FUNCTION Total& CDECL ALIAS "total" (SEG n AS LONG)
DECLARE SUB Bare
COMMON SHARED /blk/ c%, d AS STRING * 8
OPTION BASE 1
DIM a, b AS INTEGER
DIM SHARED title$ AS STRING * 20, k&
CONST MAXN% = 10
DATA 1, "two", three, , -4.5E1
SUB Show (BYVAL a AS INTEGER, s$, arr() AS INTEGER) STATIC
    SHARED c%, k&
    STATIC hits AS INTEGER
END SUB
FUNCTION Total& (n AS LONG)
    Total& = n + e.Line
END FUNCTION
```

Edit: `internal/wasbas/testdata/sema/qb_parse.bas`

Old:
```
LPRINT "x" ' expect: WB4108 @14:1
```
New:
```
LPRINT "x" ' expect: WB4108 @14:1
OPTION BASE 2 ' expect: WB1033 @15:13
OPTION BASE 0
OPTION BASE 1 ' expect: WB1033 @17:13
```

What the three new lines check:
- Line 15 has a value other than 0 or 1.
- Line 16 is the first valid `OPTION BASE`, and it stays an `OptionStmt`. Sema ignores option names it does not know before B2, and B2 takes this first one.
- Line 17 has a different value from the first valid one.

Edit: `internal/wasbas/format/format_test.go`

Old:
```go
			t.Errorf("Source(%q) = OK %v, %q, changed %v; want %q, changed %v", c.in, r.OK, r.Text, r.Changed, c.want, c.changed)
		}
	}
}
```
New:
```go
			t.Errorf("Source(%q) = OK %v, %q, changed %v; want %q, changed %v", c.in, r.OK, r.Text, r.Changed, c.want, c.changed)
		}
	}
}

// TestQBFileUnchanged: a QB file comes back as it is, line ends included (P4b-3).
func TestQBFileUnchanged(t *testing.T) {
	in := "'$DIALECT: QB\r\nif x then   print 1\r\n"
	r := Source("t.bas", in)
	if !r.OK || r.Changed || r.Text != in {
		t.Errorf("QB file: OK=%v Changed=%v Text=%q", r.OK, r.Changed, r.Text)
	}
}
```

- [ ] **Step 2: Run the tests and watch them fail**

```bash
go test ./internal/wasbas/format/ -run 'TestQBFileUnchanged' -count=1
go test ./internal/wasbas/parser/ -run 'TestParseGoldens/qb_decl' -count=1
go test ./internal/wasbas/sema/ -run 'TestExpect/qb_parse' -count=1
```
Expected: all three FAIL.
- `TestQBFileUnchanged` reports `Changed=true` and the reformatted text.
- `TestParseGoldens/qb_decl` stops because `qb_decl.ast` cannot be read.
- `TestExpect/qb_parse` reports "diagnostics differ": WB1026 and WB1025 appear where WB1033 is expected.

- [ ] **Step 3: Impact analysis for the functions this task edits**

Run one call per symbol:
```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseDim" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "procDecl" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseParam" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseData" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseOption" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "typeRef" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "memberName" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseProperty" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Source" --direction upstream --repo .
```
Expected: one risk level per symbol.
- On HIGH or CRITICAL: stop and report to the coordinator.
  - Every QB branch is guarded by `p.qb` or by `f.Dialect`.
  - The only modern change is `LINE` as a member name. It used to be a WB1010 error, so no valid modern program changes meaning.
- On UNKNOWN: confirm the callers with the commands below, then continue. `Source` is a common name, so read only the result for `internal/wasbas/format/format.go`.

```bash
git grep -n -w -E "parseDim|procDecl|parseParam|parseData|parseOption|typeRef|memberName|parseProperty" -- internal/wasbas/parser
git grep -n "format.Source(" -- internal cmd
```
Expected:
- The first command finds callers only inside `internal/wasbas/parser`.
- The second finds the existing formatter users. They pass modern files and get the same results as before.

- [ ] **Step 4: Create `qb_decl.go`**

File: `internal/wasbas/parser/qb_decl.go`
```go
package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/qbwords"
	"aurago/internal/wasbas/source"
)

func init() {
	for _, w := range []string{"defint", "deflng", "defsng", "defdbl", "defstr"} {
		qbStmtWords[w] = parseDefType
	}
	qbStmtWords["def"] = parseDef
	qbStmtWords["declare"] = parseDeclare
	qbStmtWords["common"] = parseCommon
	stmtParsers[lexer.SHARED] = parseShared
}

// defTypes maps a DEFtype word to the type character it sets (§4.3).
var defTypes = map[string]byte{"defint": '%', "deflng": '&', "defsng": '!', "defdbl": '#', "defstr": '$'}

// atModuleLevel reports WB1019 for a QB declaration inside a procedure and then
// returns false; the caller skips the statement.
func (p *parser) atModuleLevel(t lexer.Token, kind string) bool {
	if p.proc == nil {
		return true
	}
	p.errorAt(t.Span, "WB1019", "kind", kind)
	return false
}

// parseDefType parses DEFINT, DEFLNG, DEFSNG, DEFDBL and DEFSTR followed by
// letters {, letters} (§4.3).
func parseDefType(p *parser) ast.Stmt {
	t := p.next()
	if !p.atModuleLevel(t, strings.ToUpper(t.Text)) {
		return p.skipBad(t)
	}
	s := &ast.DefTypeStmt{Type: defTypes[wordKey(t)]}
	for {
		r, ok := p.letterRange()
		if !ok {
			return p.skipBad(t)
		}
		s.Ranges = append(s.Ranges, r)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// letterRange parses LETTER [- LETTER] of a DEF statement: lower case, and a
// reversed range is swapped so that From <= To.
func (p *parser) letterRange() (ast.LetterRange, bool) {
	from, ok := p.letter()
	if !ok {
		return ast.LetterRange{}, false
	}
	to := from
	if p.got(lexer.MINUS) {
		if to, ok = p.letter(); !ok {
			return ast.LetterRange{}, false
		}
	}
	if to < from {
		from, to = to, from
	}
	return ast.LetterRange{From: from, To: to}, true
}

// letter reads one ASCII letter, written as a name without suffix, in lower
// case; anything else is WB1010.
func (p *parser) letter() (byte, bool) {
	t := p.cur()
	if t.Kind == lexer.IDENT && t.Suffix == 0 && len(t.Text) == 1 {
		if c := t.Text[0] | 0x20; c >= 'a' && c <= 'z' {
			p.next()
			return c, true
		}
	}
	p.errorAt(t.Span, "WB1010", "expected", "letter", "found", describe(t))
	return 0, false
}

// parseDef parses DEF FNname[(params)] = expr (§4.3): a single-line function,
// ProcDecl{Function, DefFn} whose body returns expr. HeaderSpan, EndSpan and S
// are the statement span; the ReturnStmt has the span of expr. DEF SEG is
// WB4101. A DEF FN without "=" on its line is multi-line (WB4107).
func parseDef(p *parser) ast.Stmt {
	t := p.next()
	n := p.cur()
	if w, ok := qbwords.Statement("def " + wordKey(n)); ok && n.Kind == lexer.IDENT {
		return p.reject(t, n, w)
	}
	if !p.atModuleLevel(t, "DEF FN") {
		return p.skipBad(t)
	}
	if n.Kind != lexer.IDENT || !strings.HasPrefix(strings.ToLower(n.Text), "fn") {
		p.errorAt(n.Span, "WB1010", "expected", "FN name", "found", describe(n))
		return p.skipBad(t)
	}
	d := &ast.ProcDecl{Function: true, DefFn: true, Name: p.ident()}
	if p.got(lexer.LPAREN) {
		d.Params = p.parseParams()
	}
	if !p.got(lexer.EQ) {
		return p.multiLineDef(t)
	}
	value := p.parseExpr()
	d.Body = []ast.Stmt{&ast.ReturnStmt{Base: ast.Base{S: value.Span()}, Value: value}}
	d.S = p.span(t.Span.Start)
	d.HeaderSpan, d.EndSpan = d.S, d.S
	return d
}

// multiLineDef reports a multi-line DEF FN (WB4107, CR-A7) over its header and
// skips the body through END DEF, so that the body's EXIT DEF and END DEF give
// no second error. t is DEF.
func (p *parser) multiLineDef(t lexer.Token) ast.Stmt {
	p.errorAt(source.Span{Start: t.Span.Start, End: p.prevEnd()}, "WB4107")
	for p.kind() != lexer.EOF {
		if p.kind() == lexer.END && isWord(p.peekTok(1), "def") {
			p.next()
			p.next()
			break
		}
		p.next()
	}
	return p.bad(t)
}

// parseDeclare parses DECLARE SUB|FUNCTION name [CDECL] [ALIAS "x"]
// [(params)] (§4.3). CDECL and ALIAS are dropped; parseParam drops SEG and
// leaves AS ANY untyped.
func parseDeclare(p *parser) ast.Stmt {
	t := p.next()
	if !p.atModuleLevel(t, "DECLARE") {
		return p.skipBad(t)
	}
	d := &ast.DeclareStmt{}
	switch p.kind() {
	case lexer.SUB:
	case lexer.FUNCTION:
		d.Function = true
	default:
		p.expect(lexer.SUB, "'Sub' or 'Function'")
		return p.skipBad(t)
	}
	p.next()
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "procedure name")
		return p.skipBad(t)
	}
	d.Name = p.ident()
	if isWord(p.cur(), "cdecl") {
		p.next()
	}
	if isWord(p.cur(), "alias") && p.peekKind(1) == lexer.STRING {
		p.next()
		p.next()
	}
	if p.got(lexer.LPAREN) {
		d.HasParams = true
		d.Params = p.parseParams()
	}
	d.S = p.span(t.Span.Start)
	return d
}

// anyType consumes the word ANY after AS in a QB parameter (DECLARE ... AS ANY);
// the parameter keeps a nil Type.
func (p *parser) anyType() bool {
	if p.qb && isWord(p.cur(), "any") {
		p.next()
		return true
	}
	return false
}

// parseCommon parses COMMON [SHARED] [/block/] vars (§4.3) as
// DimStmt{Shared: true}; the block name is dropped.
func parseCommon(p *parser) ast.Stmt {
	t := p.next()
	if !p.atModuleLevel(t, "COMMON") {
		return p.skipBad(t)
	}
	p.got(lexer.SHARED)
	if p.got(lexer.SLASH) {
		if p.kind() == lexer.IDENT {
			p.next()
		}
		p.expect(lexer.SLASH, "'/'")
	}
	d := &ast.DimStmt{Shared: true, Vars: p.dimVars()}
	d.S = p.span(t.Span.Start)
	return d
}

// parseShared parses SHARED vars in a QB file (§4.3). Sema reports WB2134 at
// module level. A modern file keeps WB1011, as before SHARED had a parser.
func parseShared(p *parser) ast.Stmt {
	t := p.next()
	if !p.qb {
		p.errorAt(t.Span, "WB1011", "found", describe(t))
		return p.skipBad(t)
	}
	s := &ast.SharedStmt{Vars: p.dimVars()}
	s.S = p.span(t.Span.Start)
	return s
}

// dimVars parses "var {, var}" as Dim does.
func (p *parser) dimVars() []*ast.DimVar {
	var vars []*ast.DimVar
	for {
		v := p.parseDimVar()
		if v == nil {
			break
		}
		vars = append(vars, v)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	return vars
}

// parseRawData parses DATA in a QB file (§4.4). The lexer gives STRING and
// DATATEXT items between commas; every unquoted item is Raw, numbers included,
// and an item's span is its token's span.
func parseRawData(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.DataStmt{}
	for {
		v := p.cur()
		item := &ast.DataItem{Base: ast.Base{S: v.Span}}
		switch v.Kind {
		case lexer.STRING:
			p.next()
			item.String, item.Text = true, v.Text
		case lexer.DATATEXT:
			p.next()
			item.Raw, item.Text = true, v.Text
		default:
			// An empty item the lexer did not mark: zero width at the stop token.
			item.Raw = true
			item.S = source.Span{Start: v.Span.Start, End: v.Span.Start}
		}
		s.Items = append(s.Items, item)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseOptionBase parses OPTION BASE 0|1 in a QB file (P4b-12). It may stand
// anywhere at module level (WB1019 inside a procedure). A value other than 0
// or 1, and a later OPTION BASE with another value than the first, are WB1033
// at the value (CR-B9). t is OPTION; the current token is BASE.
func (p *parser) parseOptionBase(t lexer.Token) ast.Stmt {
	p.next()
	if !p.atModuleLevel(t, "OPTION BASE") {
		return p.skipBad(t)
	}
	n := p.cur()
	v, ok := lexer.IntValue(n.Text)
	if n.Kind != lexer.INT || !ok || v > 1 {
		p.errorAt(n.Span, "WB1033")
		return p.skipBad(t)
	}
	p.next()
	switch base := int(v) + 1; {
	case p.optionBase == 0:
		p.optionBase = base
	case p.optionBase != base:
		p.errorAt(n.Span, "WB1033")
		return p.skipBad(t)
	}
	return &ast.OptionStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Name: "Base", On: v == 1}
}

// fixedString parses "* n" after the type name STRING in a QB file (P4b-11).
// n is an integer literal or a constant name; sema checks 1..32767. ok is
// false for every other type.
func (p *parser) fixedString(name *ast.Ident) (ast.Expr, bool) {
	if !p.qb || p.kind() != lexer.STAR || name.Suffix != 0 || !strings.EqualFold(name.Name, "string") {
		return nil, false
	}
	p.next()
	t := p.cur()
	switch t.Kind {
	case lexer.INT:
		p.next()
		v, _ := lexer.IntValue(t.Text)
		return &ast.IntLit{Base: ast.Base{S: t.Span}, Value: v, Suffix: t.Suffix, Text: t.Text}, true
	case lexer.IDENT:
		return p.ident(), true
	}
	p.errorAt(t.Span, "WB1010", "expected", "string length", "found", describe(t))
	return &ast.BadExpr{Base: ast.Base{S: source.Span{Start: t.Span.Start, End: t.Span.Start}}}, true
}

// lineName reads the keyword LINE as the member name "Line" (P4b-17). This
// applies after "." and as the name of a member Property, Function or Sub, in
// both dialects.
func (p *parser) lineName() *ast.Ident {
	t := p.next()
	return &ast.Ident{Base: ast.Base{S: t.Span}, Name: "Line"}
}
```

Two notes on this file:
- The `init` in `qb_decl.go` runs before the one in `stmt.go`, and `stmt.go` registers no `SHARED` parser, so the `SHARED` entry is not overwritten.
- A multi-line DEF FN inside a procedure gives WB1019 at `DEF`, then WB4107 at its `END DEF` through A3's `defEnd`. That cascade is accepted.

- [ ] **Step 5: The Option Base state**

Edit: `internal/wasbas/parser/parser.go`

Old:
```go
	qb         bool   // a QB file (P4b-3): qb_stmt.go and qb_decl.go apply
}
```
New:
```go
	qb         bool   // a QB file (P4b-3): qb_stmt.go and qb_decl.go apply
	optionBase int    // the first OPTION BASE value plus one; 0 before it (A4)
}
```

- [ ] **Step 6: DIM, procedures and parameters in `decl.go`**

Edit: `internal/wasbas/parser/decl.go`

Old:
```go
	shareTypes(d.Vars)
	d.S = p.span(t.Span.Start)
	return d
}
```
New:
```go
	if !p.qb {
		shareTypes(d.Vars)
	}
	d.S = p.span(t.Span.Start)
	return d
}
```

Edit: `internal/wasbas/parser/decl.go`

Old:
```go
	case p.kind() == lexer.NEW && !d.Function:
```
New:
```go
	case p.kind() == lexer.LINE && p.container != "":
		d.Name = p.lineName()
	case p.kind() == lexer.NEW && !d.Function:
```

Edit: `internal/wasbas/parser/decl.go`

Old:
```go
	if d.Function && p.got(lexer.AS) {
		d.Result = p.parseTypeRef()
	}
	d.HeaderSpan = p.span(t.Span.Start)
```
New:
```go
	if d.Function && p.got(lexer.AS) {
		d.Result = p.parseTypeRef()
	}
	if p.qb && p.got(lexer.STATIC) {
		d.Static = true
	}
	d.HeaderSpan = p.span(t.Span.Start)
```

Edit: `internal/wasbas/parser/decl.go`

Old:
```go
		case lexer.IDENT:
			done = !isWord(p.cur(), "paramarray") || p.peekKind(1) != lexer.IDENT
```
New:
```go
		case lexer.IDENT:
			if p.qb && isWord(p.cur(), "seg") && p.peekKind(1) == lexer.IDENT {
				// DECLARE ... (SEG x): SEG is dropped (C.4).
				p.next()
				continue
			}
			done = !isWord(p.cur(), "paramarray") || p.peekKind(1) != lexer.IDENT
```

Edit: `internal/wasbas/parser/decl.go`

Old:
```go
	if p.got(lexer.AS) {
		prm.Type = p.parseTypeRef()
	}
```
New:
```go
	if p.got(lexer.AS) && !p.anyType() {
		prm.Type = p.parseTypeRef()
	}
```

The `continue` sits inside the `switch` and continues the `for done` loop, the same way the other modifier cases loop.

- [ ] **Step 7: DATA and OPTION BASE in `stmt.go`**

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
func parseData(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.DataStmt{}
```
New:
```go
func parseData(p *parser) ast.Stmt {
	if p.qb {
		return parseRawData(p)
	}
	t := p.next()
	s := &ast.DataStmt{}
```

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
func parseOption(p *parser) ast.Stmt {
	t := p.next()
	if p.seenCode || p.proc != nil {
```
New:
```go
func parseOption(p *parser) ast.Stmt {
	t := p.next()
	if p.qb && isWord(p.cur(), "base") {
		return p.parseOptionBase(t)
	}
	if p.seenCode || p.proc != nil {
```

A modern `Option Base 1` keeps WB1025 in this task. A5 changes it to WB4004.

- [ ] **Step 8: `STRING * n` in `typeRef`**

Edit: `internal/wasbas/parser/typeref.go`

Old:
```go
	case lexer.IDENT:
		tr.Name = p.ident()
		if p.kind() == lexer.DOT && p.peekKind(1) == lexer.IDENT {
```
New:
```go
	case lexer.IDENT:
		tr.Name = p.ident()
		if fixed, ok := p.fixedString(tr.Name); ok {
			tr.Fixed = fixed
			break
		}
		if p.kind() == lexer.DOT && p.peekKind(1) == lexer.IDENT {
```

The `break` leaves the `switch`. The TypeRef span then runs from `STRING` to `n`, as C.4 says.

- [ ] **Step 9: `Line` as a member name**

Edit: `internal/wasbas/parser/expr.go`

Old:
```go
// memberName reads the name after "."; the keyword New counts as a name
// (MyBase.New). nil after WB1010.
func (p *parser) memberName() *ast.Ident {
	if p.kind() == lexer.NEW {
```
New:
```go
// memberName reads the name after "."; the keywords New (MyBase.New) and Line
// (e.Line, P4b-17) count as names. nil after WB1010.
func (p *parser) memberName() *ast.Ident {
	if p.kind() == lexer.LINE {
		return p.lineName()
	}
	if p.kind() == lexer.NEW {
```

Edit: `internal/wasbas/parser/class.go`

Old:
```go
	d := &ast.PropertyDecl{Mods: mods, Abstract: abstract, Name: p.declName("Property")}
```
New:
```go
	d := &ast.PropertyDecl{Mods: mods, Abstract: abstract}
	if p.kind() == lexer.LINE {
		d.Name = p.lineName()
	} else {
		d.Name = p.declName("Property")
	}
```

- [ ] **Step 10: The formatter returns a QB file unchanged**

Edit: `internal/wasbas/format/format.go`

Old:
```go
	if diag.HasErrors(ds) {
		return Result{Text: text, FileSet: fs, Diagnostics: ds}
	}
	toks, _ := lexer.Tokenize(f)
```
New:
```go
	if diag.HasErrors(ds) {
		return Result{Text: text, FileSet: fs, Diagnostics: ds}
	}
	if f.Dialect == source.DialectQB {
		// P4b-3: a QB file comes back unchanged.
		return Result{Text: text, OK: true, FileSet: fs}
	}
	toks, _ := lexer.Tokenize(f)
```

`format.go` already imports `source`. A QB file with syntax errors is still refused as before.

- [ ] **Step 11: Generate the `qb_decl` parse golden and review it**

This step writes a golden with `-update`. The `-run` filter leaves every other golden as it is.

```bash
gofmt -l internal/wasbas/parser internal/wasbas/format
go test ./internal/wasbas/parser/ -run 'TestParseGoldens/qb_decl' -update -count=1
git status --short -- internal/wasbas/testdata/parse
```
Expected:
- `gofmt -l` prints nothing.
- The test prints `ok`.
- `git status` lists only `?? internal/wasbas/testdata/parse/qb_decl.bas` and `?? internal/wasbas/testdata/parse/qb_decl.ast`.

Review `qb_decl.ast` against this checklist. If a line is wrong, **fix the parser, not the golden**, and then regenerate.
- The `File` node shows the QB dialect. There is **no** `Diagnostics:` section.
- `DEFINT A-Z, i` gives `DefTypeStmt{Type '%'}` with ranges `a-z` and `i-i` in lower case. `DEFSTR z-s` gives `Type '$'` with the swapped range `s-z`.
- `DEF FNsq (x) = x * x` gives `ProcDecl{Function, DefFn}` named "FNsq" with one Param `x` and a nil Result.
  - Its body is one `ReturnStmt` whose span is that of `x * x`.
  - `HeaderSpan`, `EndSpan` and the node span are all the whole line.
- `DEF FNpi# = 3.14159` gives the name "FNpi" with Suffix `#` and no Params.
- `DECLARE SUB Show (...)` gives `DeclareStmt{Function false, HasParams true}` with three Params:
  - `a` with Mode ByVal and Type INTEGER;
  - `s` with Suffix `$`;
  - `arr` with `Array true, Rank 1` and a nil Type.
- `DECLARE FUNCTION Total& CDECL ALIAS "total" (SEG n AS LONG)` gives `Function true`, the name "Total" with Suffix `&`, and one Param `n` with Type LONG. No CDECL, ALIAS or SEG remains.
- `DECLARE SUB Bare` gives `HasParams false` and no Params.
- `COMMON SHARED /blk/ c%, d AS STRING * 8` gives `DimStmt{Shared true}` with the Vars `c%` and `d`. The TypeRef of `d` is Name "STRING" with `Fixed` = IntLit 8, and it spans `STRING * 8`.
- `OPTION BASE 1` gives `OptionStmt{Name "Base", On true}`.
- `DIM a, b AS INTEGER`: `a` has a **nil** Type (CR-A4), and `b` has INTEGER.
- `DIM SHARED title$ AS STRING * 20, k&` gives `Shared true`, `title$` with `Fixed` 20, and `k` with Suffix `&`.
- `CONST MAXN% = 10` gives a ConstItem named "MAXN" with Suffix `%`.
- `DATA 1, "two", three, , -4.5E1` gives five items:
  - `Raw "1"`;
  - `String "two"`;
  - `Raw "three"`;
  - `Raw ""`, zero-width at the second comma;
  - `Raw "-4.5E1"`.
- `SUB Show (...) STATIC` gives `ProcDecl{Static true}`.
  - Its body holds `SharedStmt` with the Vars `c%` and `k&`, then `DimStmt{Static true}` for `hits`.
  - Its Param `arr` has `Array true, Rank 1` and Type INTEGER.
- `FUNCTION Total& (n AS LONG)` gives the name Suffix `&` and a nil Result.
  - Its body is an `AssignStmt` to `Total&`.
  - The right side is a binary `n + SelectorExpr`, whose `Sel` is the Ident "Line" with the span of the word.

- [ ] **Step 12: Run the parser, format and sema tests and watch them pass**

```bash
go test ./internal/wasbas/parser/ -count=1
go test ./internal/wasbas/format/ -count=1
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect|TestCoverage)' -count=1
```
Expected: all three print `ok`.
- Every older parse golden is unchanged.
- `TestQBFileUnchanged` passes.
- `TestExpect/qb_parse` now matches 13 expectations.
- `TestCoverage` stays green; WB1033 stays in B0's `pending` set until B2 removes it (CR-B2).

A4 changes no hashed handbook input, so rule P4b-23 does not apply.

- [ ] **Step 13: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): P4b A4 parser QB declarations, raw DATA and the Line member name" -- internal/wasbas/parser/qb_decl.go internal/wasbas/parser/parser.go internal/wasbas/parser/decl.go internal/wasbas/parser/stmt.go internal/wasbas/parser/typeref.go internal/wasbas/parser/expr.go internal/wasbas/parser/class.go internal/wasbas/format/format.go internal/wasbas/format/format_test.go internal/wasbas/testdata/parse/qb_decl.bas internal/wasbas/testdata/parse/qb_decl.ast internal/wasbas/testdata/sema/qb_parse.bas
```
Expected: `detect-changes` lists the edited symbols and the new files. Note any partial or UNKNOWN result in the report. The commit holds exactly these twelve paths.

**Checks requested for A4 (result: no erratum needed).**

1. **WB1019 takes `kind`.** `internal/wasbas/diag/catalog.go:22` is `entry("WB1019", Error, "'{kind}' is not allowed inside a procedure")`. So A4's call `p.errorAt(t.Span, "WB1019", "kind", kind)` is correct.
2. **Sema ignores `OptionStmt{Name: "base"}` until B2.**
   - `internal/wasbas/sema/sema.go:431-444` (`applyOptions`) switches on `o.Name` with only `case "explicit"` and `case "checked"`, and has no `default` branch.
   - `sema/decls.go:28` (`declStmt`) lists `*ast.OptionStmt` among the statements that need no checking.
   - `sema/flow.go:63`, `lower/lower.go:179` and `lower/stmt.go:34` treat it as a no-op too.
   - So A4's `qb_parse.bas` lines `OPTION BASE 2`, `OPTION BASE 0` and `OPTION BASE 1` give exactly the WB1033 expectations that A4 lists, and nothing from sema. They stay as written.

### Task A5: WB4004 for QB-only forms in modern files, pins and handbook fixes

**Batch 4** (with C2, C3 and C4; it needs B2 and B3). Minimal tests (P4b-1):
- `testdata/sema/qb_modern.bas`: WB4004 at its four sites (GOSUB, ON, a suffix on a declared name, `Option Base`);
- the flipped pins in `parser_test.go`, `sema_test.go` and `sema_names.bas`, plus two message rows that pin the feature names `On Error` and `Option Base`;
- `TestExamples` and `TestFresh` for the handbook.

This task also closes the pending set (CR-B2): WB4004 is its last code. The manifest dialect (`sema.go`, the `"qb dialect"` pin) belongs to B2 (CR-B3). Here only its handbook text changes.

**Files:**
- Modify: `internal/wasbas/parser/stmt.go`: `parseUnsupported` reports WB4004 and names `On Error`; `parseOption` reports WB4004 for `Option Base` in a modern file.
- Modify: `internal/wasbas/sema/symbols.go`: `declSuffix` reports WB4004.
- Create: `internal/wasbas/testdata/sema/qb_modern.bas`: WB4004 at its four sites.
- Test: `internal/wasbas/parser/parser_test.go`: the GOSUB pin flips; message rows for GoSub, On Error and Option Base.
- Test: `internal/wasbas/sema/sema_test.go`: the `Dim n%` pin flips.
- Test: `internal/wasbas/testdata/sema/sema_names.bas`: the `Dim n%` expectation flips.
- Test: `internal/wasbas/sema/coverage_test.go`: the emptied pending set and its use go away (CR-B2).
- Modify (handbook, all under `documentation/wasbas-manual/en/`):
  - `11-structure.md`
  - `14-control-flow.md`
  - `21-modules.md`
  - `22-errors.md`
  - `appendix/a-compile-errors.md`
  - `appendix/b-runtime-errors.md`
  - `appendix/c-operators-keywords.md`
  - `appendix/e-differences.md`
  - `ref/g.md`
  - `ref/o.md`
  - `ref/r.md`
- Regenerate: `ui/wasbas-manual/`: the files that `--html-only` changes (P4b-23).

The tests this task breaks, all fixed below:
- `parser` `TestStatementErrors` and `TestErrorMessages`: the GoSub rows;
- `sema` `TestDeclarationErrors`: the `Dim n%` row;
- `sema` `TestExpect/sema_names`;
- `manual` `TestExamples`: seven examples marked `error=WB4001` that now give WB4004.

The handbook passages that become false are rewritten in the same commit: "On Error is not supported", the rt-3 text, the unsupported-features table, the `'$DIALECT` and manifest texts.

- [ ] **Step 1: Flip the parser pins**

Edit: `internal/wasbas/parser/parser_test.go`

Old:
```go
		{"GoSub 10", "WB4001@1:1"},
```
New:
```go
		{"GoSub 10", "WB4004@1:1"},
```

Edit: `internal/wasbas/parser/parser_test.go`

Old:
```go
		{"GoSub 10", "'GoSub' is not supported in this version of WasBas"},
```
New:
```go
		{"GoSub 10", "'GoSub' is only available in QB mode; put '$DIALECT: QB on line 1"},
		{"On Error GoTo 0", "'On Error' is only available in QB mode; put '$DIALECT: QB on line 1"},
		{"Option Base 1", "'Option Base' is only available in QB mode; put '$DIALECT: QB on line 1"},
```

- [ ] **Step 2: Flip the sema pins and add `qb_modern.bas`**

Edit: `internal/wasbas/sema/sema_test.go`

Old:
```go
		{"Dim n% As Integer\n", "WB4001@1:5"},
```
New:
```go
		{"Dim n% As Integer\n", "WB4004@1:5"},
```

Edit: `internal/wasbas/testdata/sema/sema_names.bas`

Old:
```
Dim n% As Integer ' expect: WB4001 @15:5
```
New:
```
Dim n% As Integer ' expect: WB4004 @15:5
```

File: `internal/wasbas/testdata/sema/qb_modern.bas`
```
' qb_modern: the QB-only forms in a file of the default dialect give WB4004 (P4b A5).
Option Base 1 ' expect: WB4004 @2:8
Dim n% As Integer ' expect: WB4004 @3:5
GoSub Done ' expect: WB4004 @4:1
On 1 GoTo Done ' expect: WB4004 @5:1
Done:
```

The columns:
- 2:8 is the word `Base`; the parser reports at the option name, like WB1025.
- 3:5 is `n%`.
- GOSUB and ON report at the keyword.
- Line 2 is the first statement, so WB1026 does not fire.

- [ ] **Step 3: Remove the emptied pending set (CR-B2)**

B0 added `var pending = map[diag.Code]bool{…}`, with the doc comment "// pending lists the P4b codes whose sema expectations arrive with later tasks …". It also added `&& !pending[e.Code]` in `TestCoverage`. B2 and B3 removed their codes, so WB4004 is the only entry left. With `qb_modern.bas` in place, the set and its use go away, and the file returns to its text from before B0. The exact formatting of the remaining set depends on B2/B3, so the file is written whole.

File: `internal/wasbas/sema/coverage_test.go`
```go
package sema

import (
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
)

// needsExpect reports the catalog codes that testdata/sema must cover: WB1xxx
// to WB4xxx, except the codes that need several files (WB2119-WB2121, WB4002,
// WB4003; tested in modules_test.go). WB5xxx and WB6xxx are tested in
// parser_test.go, sema_test.go and project_test.go; WB9xxx cannot be provoked.
func needsExpect(code diag.Code) bool {
	switch code {
	case "WB2119", "WB2120", "WB2121", "WB4002", "WB4003":
		return false
	}
	switch string(code)[:3] {
	case "WB1", "WB2", "WB3", "WB4":
		return true
	}
	return false
}

// TestCoverage requires every WB1-WB4 catalog code to appear in an expectation
// of some testdata/sema program (Part 0 section 8.2).
func TestCoverage(t *testing.T) {
	seen := map[diag.Code]bool{}
	for _, path := range expectFiles(t) {
		_, want := readExpects(t, path)
		for _, e := range want {
			if _, ok := diag.Lookup(e.code); !ok {
				t.Errorf("%s: unknown code %s", filepath.Base(path), e.code)
			}
			seen[e.code] = true
		}
	}
	var missing []string
	for _, e := range diag.Catalog {
		if needsExpect(e.Code) && !seen[e.Code] {
			missing = append(missing, string(e.Code))
		}
	}
	if len(missing) > 0 {
		t.Errorf("catalog codes without a sema expectation: %s", strings.Join(missing, " "))
	}
}
```

```bash
git diff -- internal/wasbas/sema/coverage_test.go
```

Expected:
- The diff only removes the `pending` doc comment and the `var pending = …` declaration.
- It turns the condition back into `if needsExpect(e.Code) && !seen[e.Code] {`.
- If any other line differs, B0 changed more than CR-B2 says: stop and report.

- [ ] **Step 4: Run the tests and watch them fail**

```bash
go test ./internal/wasbas/parser -run '(?i)(TestStatementErrors|TestErrorMessages)' -count=1
go test ./internal/wasbas/sema -run '(?i)(TestExpect|TestCoverage|TestDeclarationErrors)' -count=1
```

Expected: FAIL.
- parser `TestStatementErrors`: `"GoSub 10": diagnostics "WB4001@1:1", want "WB4004@1:1"`.
- parser `TestErrorMessages` fails three rows:
  - the GoSub row still says "is not supported in this version of WasBas";
  - `On Error GoTo 0` gives `'On ... GoTo' is not supported…`;
  - `Option Base 1` gives `Unknown option 'Base'` (WB1025).
- sema `TestExpect/qb_modern` gets WB1025 @2:8 and WB4001 @3:5, @4:1, @5:1 instead of four WB4004.
- sema `TestExpect/sema_names` gets WB4001 @15:5.
- sema `TestDeclarationErrors` gets `WB4001@1:5` for `"Dim n% As Integer\n"`.
- sema `TestCoverage` already passes: WB4004 now has an expectation.

- [ ] **Step 5: Impact of the three functions**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseUnsupported" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseOption" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "declSuffix" --direction upstream --repo .
```

Expected: one report per symbol.
- `parseUnsupported`: called by `parseGoSub` and `parseOn` (`qb_stmt.go`, A3) for modern files.
- `parseOption`: registered in `stmtParsers`. That is dynamic dispatch, so UNKNOWN is likely.
- `declSuffix`: called by `declare` (`symbols.go`) and by the class, member, parameter, field and Catch declarations in `classes.go`, `decls.go`, `members.go` and `exceptions.go`.

On HIGH or CRITICAL, stop and report. The change only swaps the code string WB4001 for WB4004 and adds two feature checks, which the coordinator can weigh. On UNKNOWN, confirm with a scoped grep and go on:

```bash
git grep -n "parseUnsupported" -- internal/wasbas/parser
git grep -n "parseOption" -- internal/wasbas/parser
git grep -n "declSuffix" -- internal/wasbas/sema
```

Expected:
- `parseUnsupported`: its definition in `stmt.go` and the two calls in `qb_stmt.go`.
- `parseOption`: the `stmtParsers[lexer.OPTION]` registration and the definition in `stmt.go`, plus `parseOptionBase` in `qb_decl.go` (A4), which is a different function.
- `declSuffix`: its definition and the call sites in sema listed above, plus any B2 guard. Nothing outside `internal/wasbas/sema`.

- [ ] **Step 6: `parseUnsupported` reports WB4004 and names `On Error`**

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
func parseUnsupported(p *parser) ast.Stmt {
	t := p.next()
	feature := t.Text
	switch t.Kind {
	case lexer.GOSUB:
		feature = "GoSub"
	case lexer.ON:
		feature = "On ... GoTo"
	}
	p.errorAt(t.Span, "WB4001", "feature", feature)
```
New:
```go
// parseUnsupported reports GOSUB and every ON form in a file of the default
// dialect: they are QB-only forms (WB4004, P4b-21). ON ERROR and ON LOCAL
// ERROR name their own feature.
func parseUnsupported(p *parser) ast.Stmt {
	t := p.next()
	feature := t.Text
	switch t.Kind {
	case lexer.GOSUB:
		feature = "GoSub"
	case lexer.ON:
		feature = "On ... GoTo"
		w := p.cur()
		if isWord(w, "local") {
			w = p.peekTok(1)
		}
		if isWord(w, "error") {
			feature = "On Error"
		}
	}
	p.errorAt(t.Span, "WB4004", "feature", feature)
```

`isWord` (`class.go`) needs an IDENT without a suffix, and `Error` and `Local` are IDENTs in both dialects. `p.peekTok` comes from A3.

- [ ] **Step 7: `Option Base` in a modern file is WB4004**

In QB files, `parseOption` hands `Option Base` to `parseOptionBase` before this point (A4), so only modern files reach the new branch.

Edit: `internal/wasbas/parser/stmt.go`

Old:
```go
	lower := strings.ToLower(nameTok.Text)
	if lower != "explicit" && lower != "checked" {
```
New:
```go
	lower := strings.ToLower(nameTok.Text)
	if lower == "base" {
		p.errorAt(nameTok.Span, "WB4004", "feature", "Option Base")
		p.skipToEOS()
		return p.bad(t)
	}
	if lower != "explicit" && lower != "checked" {
```

- [ ] **Step 8: `declSuffix` reports WB4004**

Edit: `internal/wasbas/sema/symbols.go`

Old:
```go
// declSuffix reports WB4001 for a type suffix on a declared name (P0-11).
func (c *checker) declSuffix(id *ast.Ident) {
	if c.qbAt(id.S) {
		return // QB: the suffix is part of the name (P4b-6)
	}
	if id.Suffix != 0 {
		c.report("WB4001", id.S, "feature", "Type suffix '"+string(id.Suffix)+"'")
	}
}
```
New:
```go
// declSuffix reports WB4004 for a type suffix on a declared name: suffixes on
// declarations are a QB-only form (P0-11, P4b-21). A suffix on a use stays
// WB4001 (useSuffix).
func (c *checker) declSuffix(id *ast.Ident) {
	if c.qbAt(id.S) {
		return // QB: the suffix is part of the name (P4b-6)
	}
	if id.Suffix != 0 {
		c.report("WB4004", id.S, "feature", "Type suffix '"+string(id.Suffix)+"'")
	}
}
```

- [ ] **Step 9: gofmt, then run the parser and sema tests**

```bash
gofmt -l internal/wasbas/parser internal/wasbas/sema
go test ./internal/wasbas/parser -run '(?i)(TestStatementErrors|TestErrorMessages)' -count=1
go test ./internal/wasbas/sema -run '(?i)(TestExpect|TestCoverage|TestDeclarationErrors)' -count=1
go test ./internal/wasbas/parser ./internal/wasbas/sema -count=1
```

Expected:
- `gofmt -l` prints nothing.
- All four test commands print `ok`.
- The whole-package runs show that no other parser or sema test pinned the old codes.
- `sema_test.go`'s `"qb dialect"` manifest pin passes as B2 left it (CR-B3).

- [ ] **Step 10: See which handbook examples break**

```bash
go test ./internal/wasbas/manual -run '(?i)(TestExamples)' -count=1
```

Expected: FAIL. Exactly seven subtests report "the checker does not report WB4001":
- `11-structure.md`: `GoSub Greet` (about line 199);
- `14-control-flow.md`: `On x GoTo 10` (about 394) and `GoSub Greet` (about 400);
- `appendix/a-compile-errors.md`: the WB4001 example (about 3702);
- `appendix/e-differences.md`: `Gosub Show` (about 87);
- `ref/g.md`: `GoSub Show` (about 76);
- `ref/o.md`: `On choice GoTo` (about 41).

The `Dim total%` example in `appendix/e-differences.md` still passes, because `Print total%` keeps WB4001. Steps 11–17 fix all of them and the prose around them.

- [ ] **Step 11: Chapter 11, structure**

Edit: `documentation/wasbas-manual/en/11-structure.md`

Old:
```markdown
- `'$DIALECT: DEFAULT` is accepted and selects the dialect that this manual describes.
- `'$DIALECT: QB` asks for the QBasic dialect. This build does not provide it, so the line is reported as WB4001.

Any other name after `'$` is reported as WB1006. A metacommand must stand alone on its line, so
```
New:
```markdown
- `'$DIALECT: DEFAULT` and `'$DIALECT: MODERN` select the dialect that this manual describes.
- `'$DIALECT: QB` selects QB mode, the QBasic dialect of WasBas. A file in QB mode may also use the classic QBasic
  forms, such as `GoSub`, `On Error`, `DEFINT` and type suffixes on names. Appendix [[differences]] lists them.

A `'$DIALECT` line must be line 1 of its file, with a colon before the dialect. On any other line it is WB1034, and a
missing colon or an unknown dialect is WB1010. The manifest of a project can choose QB mode for all its files, as
[[modules]] describes. Any other name after `'$` is reported as WB1006, and in QB mode `'$INCLUDE` is WB4103. A
metacommand must stand alone on its line, so
```

Edit: `documentation/wasbas-manual/en/11-structure.md`

Old:
```markdown
> QBasic programs often start with `DEFINT` or `'$DYNAMIC`. WasBas has no `DEFINT` statement. Declare each variable
> with `As`, and see [[types]] for the types and suffixes that WasBas uses.
```
New:
```markdown
> QBasic programs often start with `DEFINT` or `'$DYNAMIC`. Such a program can run in QB mode, where `DEFINT` and the
> type suffixes on names work. In the default dialect, declare each variable with `As`, and see [[types]] for the types
> and suffixes that WasBas uses.
```

Edit: `documentation/wasbas-manual/en/11-structure.md`

Old:
```markdown
`Option Strict On`, is reported as WB1025.
```
New:
```markdown
`Option Strict On`, is reported as WB1025. In QB mode, `Option Base 0` and `Option Base 1` set the lowest index of
arrays. In a file of the default dialect, `Option Base` is WB4004.
```

Edit: `documentation/wasbas-manual/en/11-structure.md`

Old:
````markdown
## Lines that are not supported

`GoSub`, `Return` used with `GoSub`, and the `On … GoTo` and `On … GoSub` forms are not supported in this build of the
default dialect. The parser reports each of them as WB4001. The same code applies to the QBasic dialect and to the
keywords reserved for later versions, such as `With`, `Module` and `Structure`. The control chapter, [[control-flow]],
gives the working alternatives.

```basic error=WB4001
GoSub Greet
````
New:
````markdown
## Lines that need QB mode

`GoSub`, `Return` used with `GoSub`, the `On … GoTo` and `On … GoSub` forms, and `On Error` are QBasic forms. They work
only in QB mode, which `'$DIALECT: QB` on line 1 selects. In a file of the default dialect, the parser reports each of
them as WB4004, "only available in QB mode". The keywords reserved for later versions, such as `With`, `Module` and
`Structure`, are WB4001, "not supported in this version of WasBas". The control chapter, [[control-flow]], gives the
alternatives in the default dialect.

```basic error=WB4004
GoSub Greet
````

Edit: `documentation/wasbas-manual/en/11-structure.md`

Old:
```markdown
- The metacommands `'$DYNAMIC` and `'$STATIC` do nothing, and `'$DIALECT: QB` is not supported.
```
New:
```markdown
- The metacommands `'$DYNAMIC` and `'$STATIC` do nothing, and `'$DIALECT: QB` on line 1 selects QB mode.
```

Edit: `documentation/wasbas-manual/en/11-structure.md`

Old:
```markdown
- `GoSub`, `On … GoTo` and the reserved words are not supported and are reported as WB4001.
```
New:
```markdown
- `GoSub`, `On … GoTo` and `On Error` need QB mode and are WB4004 elsewhere. The reserved words are WB4001.
```

- [ ] **Step 12: Chapter 14, control flow**

Edit: `documentation/wasbas-manual/en/14-control-flow.md`

Old:
```markdown
summary: Every If, Select Case and loop form, Exit and Continue, labels and GoTo, and the forms that this build rejects.
```
New:
```markdown
summary: Every If, Select Case and loop form, Exit and Continue, labels and GoTo, and the forms that need QB mode.
```

Edit: `documentation/wasbas-manual/en/14-control-flow.md`

Old:
```markdown
examples in [[loops]], and this chapter gives the complete set of forms and their rules. Two forms that other languages
use, `GoSub` and `On … GoTo`, are rejected by this build and are covered at the end.
```
New:
```markdown
examples in [[loops]], and this chapter gives the complete set of forms and their rules. Two classic forms, `GoSub` and
`On … GoTo`, work only in QB mode and are covered at the end.
```

Edit: `documentation/wasbas-manual/en/14-control-flow.md`

Old:
````markdown
## Forms that this build rejects

The `GoSub` statement and the `Return` that goes with it are not supported in this build. The `On` statement is not
supported in any of its forms, including `On … GoTo`, `On … GoSub` and `On Error`. The parser reports each of them as
WB4001, "not supported in this version of WasBas". Use `Select Case` for a choice among several values, and use a
Sub for the code that a `GoSub` would have called.

```basic error=WB4001
Dim x As Integer = 1
On x GoTo 10
10 Print "ten"
```

```basic error=WB4001
GoSub Greet
````
New:
````markdown
## Forms that need QB mode

The `GoSub` statement and the `Return` that goes with it, and the `On` statement in all of its forms, including
`On … GoTo`, `On … GoSub` and `On Error`, are QBasic forms. They work only in QB mode, in a file that starts with
`'$DIALECT: QB`, as [[structure]] describes. In a file of the default dialect, the parser reports each of them as
WB4004, "only available in QB mode". There, use `Select Case` for a choice among several values, use a Sub for the code
that a `GoSub` would have called, and use `Try` to handle runtime errors.

```basic error=WB4004
Dim x As Integer = 1
On x GoTo 10
10 Print "ten"
```

```basic error=WB4004
GoSub Greet
````

Edit: `documentation/wasbas-manual/en/14-control-flow.md`

Old:
```markdown
- `GoSub`, `Return` used with `GoSub`, and every form of `On` are not supported in this build, and they are WB4001.
```
New:
```markdown
- `GoSub`, `Return` used with `GoSub`, and every form of `On` work only in QB mode. In other files they are WB4004.
```

- [ ] **Step 13: Chapters 21 and 22, modules and errors**

Edit: `documentation/wasbas-manual/en/21-modules.md`

Old:
```markdown
- `dialect` selects a language dialect. Only the default dialect is supported, and `"qb"` gives error WB4001.
```
New:
```markdown
- `dialect` selects the dialect of the files that do not start with a `'$DIALECT` line. `"qb"` selects QB mode, and
  `"modern"` the default dialect. Without the field, the default dialect applies.
```

Edit: `documentation/wasbas-manual/en/21-modules.md`

Old:
```markdown
> QBASIC programs use `On Error` and `Resume` for error handling, and WasBas does not support them. Use `Try` and `Catch`,
> as chapter [[errors]] shows.
```
New:
```markdown
> QBASIC programs use `On Error` and `Resume` for error handling. They work in QB mode, which the field `dialect` or a
> `'$DIALECT: QB` line selects. In the default dialect, use `Try` and `Catch`, as chapter [[errors]] shows.
```

Edit: `documentation/wasbas-manual/en/22-errors.md`

Old:
```markdown
| [[rt3\|3]] | Return without GoSub | never raised: `GoSub` is not supported ([[WB4001]]), so the number only keeps the classic table complete |
```
New:
```markdown
| [[rt3\|3]] | Return without GoSub | a `Return` in QB mode with no `GoSub` waiting for it |
```

Edit: `documentation/wasbas-manual/en/22-errors.md`

Old:
```markdown
Programs written for the QBASIC dialect use `On Error` and `Resume`. WasBas does not support them, and a program that
selects the QB dialect gives error WB4001.
```
New:
```markdown
Programs written for the QBASIC dialect use `On Error` and `Resume`. They work only in QB mode, which `'$DIALECT: QB` on
line 1 selects. In a file of the default dialect, `On Error` is error WB4004, and `Try` and `Catch` handle the errors.
```

- [ ] **Step 14: Appendix A, compile errors**

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`

Old:
```markdown
it is a plain comment everywhere else. For `'$DIALECT` with a value that WasBas does not know, the placeholder holds
the whole line, and `'$DIALECT QB` gives [[WB4001]] instead.
```
New:
```markdown
it is a plain comment everywhere else. A `'$DIALECT` line with a missing colon or an unknown dialect gives [[WB1010]]
instead, and a `'$DIALECT` line below line 1 gives WB1034. In QB mode, `'$INCLUDE` gives WB4103.
```

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`

Old:
```markdown
[[structure]]. Names such as `Strict` are not options of WasBas.
```
New:
```markdown
[[structure]]. Names such as `Strict` are not options of WasBas. `Option Base` is an option of QB mode, and in a file of
the default dialect it gives [[WB4004]] instead.
```

The WB4001 section loses its GoSub example, which is now WB4004. A whole-array assignment stays WB4001; it is the same case as `16-arrays.md`.

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`

Old:
````markdown
The program uses a feature that this version of WasBas does not support. The placeholder `{feature}` names the feature.
The parser reports the unsupported statements and declarations, such as `GoSub`, `On … GoTo`, `AddressOf`, `Handles`,
`With`, `Structure`, `Module`, `Namespace`, `Event` and `WithEvents`. The checker reports other features,
such as an assignment to a whole fixed-size array (`Array assignment`), a type suffix that the language does not take
(`Type suffix '%'`), and the QB dialect (`QB dialect`), which the `dialect` field of `wasbas.json` or a `'$DIALECT` line
selects. The compiler then skips the rest of the statement.

The next program uses `GoSub`:

```basic error=WB4001
Sub Greet()
    Print "hello"
End Sub
GoSub Greet
```

#### Fix
Use a `Sub` and call it with its name and parentheses. The unsupported statements have replacements in the language:
`Select Case` for a choice among several values, and a `Sub` for the code that `GoSub` would have called:

```basic
Sub Greet()
    Print "hello"
End Sub
Greet()
```
```output
hello
```

The list of unsupported features is in chapter [[structure]], and chapter [[control-flow]] shows the replacements for
`GoSub` and `On`.
````
New:
````markdown
The program uses a feature that this version of WasBas does not support. The placeholder `{feature}` names the feature.
The parser reports the unsupported statements and declarations, such as `AddressOf`, `Handles`, `With`, `Structure`,
`Module`, `Namespace`, `Event` and `WithEvents`. The checker reports other features, such as an assignment to a whole
fixed-size array (`Array assignment`) and a type suffix on the use of a name (`Type suffix '%'`). In QB mode, the
QBasic graphics, sound and file statements that this version does not provide yet give WB4001 as well. The compiler
then skips the rest of the statement. The QBasic forms that work in QB mode, such as `GoSub` and `On … GoTo`, give
[[WB4004]] in other files instead.

The next program assigns a whole fixed-size array:

```basic error=WB4001
Dim x(2) As Integer
Dim y(2) As Integer
x = y
```

#### Fix
Write the feature in a form that the language supports. For an array, copy the elements with a loop:

```basic
Dim x(2) As Integer
Dim y(2) As Integer
Dim i As Integer
y(1) = 5
For i = 0 To 2
    x(i) = y(i)
Next
Print x(1)
```
```output
 5
```

Appendix [[differences]] lists the unsupported features with their replacements.
````

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`

Old:
```markdown
- The `dialect` field names a dialect that is not known. Only the empty value and `"default"` are accepted. The value `"qb"`
  gives [[WB4001]] instead, because the QB dialect is not supported.
```
New:
```markdown
- The `dialect` field names a dialect that is not known. The value `"qb"` selects QB mode and `"modern"` the default
  dialect, and an empty value or a missing field keeps the default dialect.
```

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`

Old:
```markdown
Write valid JSON, with the field names of the manifest. Use `"dialect": "default"`, or leave the field out:
```
New:
```markdown
Write valid JSON, with the field names of the manifest. Use `"dialect": "qb"` or `"dialect": "modern"`, or leave the
field out:
```

- [ ] **Step 15: Appendices B and C, runtime errors and keywords**

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`

Old:
```markdown
The table below lists the runtime error numbers in order. Entries 3 and 62 cannot be raised by a program, as their
entries explain.
```
New:
```markdown
The table below lists the runtime error numbers in order. Entry 62 cannot be raised by a program, as its entry
explains.
```

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`

Old:
```markdown
| [[rt3]] | Return without GoSub | Not raised by a program |
```
New:
```markdown
| [[rt3]] | Return without GoSub | Yes |
```

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`

Old:
```markdown
WasBas never raises this error. The `GoSub` statement, which would push a return address, is not supported in this
version. Writing `GoSub` is the compile error [[WB4001]], so no program reaches a `Return` that could fail for lack of a
`GoSub`. The number is listed only so that the message has a name. For a subroutine, write a [[Sub]] or a [[Function]]
and call it by its name.
```
New:
```markdown
A `Return` ran in QB mode, and no `GoSub` was waiting for it. This happens most often when the program runs on into the
lines of a subroutine instead of jumping there with `GoSub`, for example when an `End` is missing before the first
subroutine label. Each run of a procedure keeps its own list of open `GoSub` calls, so a `Return` in a `Sub` does not
go back to a `GoSub` in the code that called the `Sub`.

A file of the default dialect cannot use `GoSub`, which is [[WB4004]] there, so it never raises this error. For a
subroutine in the default dialect, write a [[Sub]] or a [[Function]] and call it by its name.
```

Edit: `documentation/wasbas-manual/en/appendix/c-operators-keywords.md`

Old:
```markdown
| [[GoSub]] | A subroutine with a return. This version does not support it. |
```
New:
```markdown
| [[GoSub]] | A subroutine with a return, in QB mode only |
```

Edit: `documentation/wasbas-manual/en/appendix/c-operators-keywords.md`

Old:
```markdown
| [[On]] | The `On ... GoTo` form of a branch. This version does not support it. |
```
New:
```markdown
| [[On]] | The `On ... GoTo`, `On ... GoSub` and `On Error` branches, in QB mode only |
```

Edit: `documentation/wasbas-manual/en/appendix/c-operators-keywords.md`

Old:
```markdown
The keywords [[GoSub]] and [[On]] are not supported either, and so is the metacommand `$DIALECT QB`. The error for each
is WB4001. [[differences]] describes the features that differ from QBasic and Visual Basic, and what to write in
```
New:
```markdown
The keywords [[GoSub]] and [[On]] work only in QB mode, which the metacommand `'$DIALECT: QB` selects. In a file of the
default dialect, each of them is WB4004. [[differences]] describes the features that differ from QBasic and Visual
Basic, and what to write in
```

- [ ] **Step 16: Appendix E, differences**

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md`

Old:
```markdown
Some features of QBasic and Visual Basic are not supported at all. For each of them, the table in the last section
gives the diagnostic that the checker reports, and what to write in its place. The checker reports these features as
the compile error WB4001, and the program does not run until they are removed. The error text names the feature.
```
New:
```markdown
Many QBasic programs run with fewer changes in QB mode. Put `'$DIALECT: QB` on line 1 of a file, or set
`"dialect": "qb"` in the manifest, as [[structure]] and [[modules]] describe. QB mode accepts the QBasic forms that the
topics below name: type suffixes on names, `DEFINT` and the other `DEF` type statements, `GoSub`, `On ... GoTo`,
`On Error`, `Resume` and `Option Base`. The rest of this appendix describes the default dialect.

Some features of QBasic and Visual Basic are not supported at all. For each of them, the table in the last section
gives the diagnostic that the checker reports, and what to write in its place. The checker reports these features as
the compile error WB4001, or WB4004 for a QBasic form that works only in QB mode, and the program does not run until
they are removed. The error text names the feature.
```

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md`

Old:
````markdown
A suffix on a declared name, such as `Dim total%`, gives WB4001. A suffix on the use of a name also gives WB4001, except
the `$` of a string builtin such as `Str$`.

```basic error=WB4001
Dim total% = 3
````
New:
````markdown
In a file of the default dialect, a suffix on a declared name, such as `Dim total%`, gives WB4004, because suffixes on
names belong to QB mode. A suffix on the use of a name gives WB4001, except the `$` of a string builtin such as `Str$`.

```basic error=WB4004
Dim total% = 3
````

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md`

Old:
```markdown
QBasic has `DEFINT` and similar statements, which give a type to all names that start with a letter. WasBas has no
`DEFINT` statement. Declare each variable with `As`, as [[structure]] describes.
```
New:
```markdown
QBasic has `DEFINT` and similar statements, which give a type to all names that start with a letter. They work in QB
mode. In the default dialect, declare each variable with `As`, as [[structure]] describes.
```

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md`

Old:
```markdown
WasBas has no `GoSub`, no `Return` to a line, and no `On ... GoTo`. A subroutine is a `Sub` or a `Function`, and a choice
between branches is a `Select Case` statement or an `If` block. The `On Error` and `Resume` statements are not supported
either. Errors are handled with `Try` and `Catch`.
```
New:
```markdown
The default dialect has no `GoSub`, no `Return` to a line, and no `On ... GoTo`. A subroutine is a `Sub` or a `Function`,
and a choice between branches is a `Select Case` statement or an `If` block. Errors are handled with `Try` and `Catch`
instead of `On Error` and `Resume`. All of these QBasic statements work in QB mode.
```

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md`

Old:
````markdown
A `GoSub` in a program gives WB4001, and the program does not run.

```basic error=WB4001
Gosub Show
````
New:
````markdown
In a file of the default dialect, a `GoSub` gives WB4004, and the program does not run.

```basic error=WB4004
Gosub Show
````

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md`

Old:
```markdown
These features are read by the checker and reported with WB4001. The program stops at the compile error and does not
run. Remove the feature or write its replacement from the list.

| Feature | Diagnostic | Use instead |
|---|---|---|
| `GoSub` and `Return` to a line | WB4001, `GoSub` | A `Sub` or a `Function` |
| `On ... GoTo` and `On ... GoSub` | WB4001, the `On` statement | `Select Case` or an `If` block |
| `On Error` and `Resume` | WB4001, the `On` statement | `Try` and `Catch` |
| Type suffix on a declared name, such as `Dim total%` | WB4001, `Type suffix '%'` | `As` with a type |
```
New:
```markdown
These features are read by the checker and reported with WB4001 or WB4004. The program stops at the compile error and
does not run. Remove the feature or write its replacement from the list. The features reported with WB4004 work in QB
mode, so `'$DIALECT: QB` on line 1 is the other way out for them.

| Feature | Diagnostic | Use instead |
|---|---|---|
| `GoSub` and `Return` to a line | WB4004, `GoSub` | A `Sub` or a `Function`, or QB mode |
| `On ... GoTo` and `On ... GoSub` | WB4004, `On ... GoTo` | `Select Case` or an `If` block, or QB mode |
| `On Error` and `Resume` | WB4004, `On Error` | `Try` and `Catch`, or QB mode |
| Type suffix on a declared name, such as `Dim total%` | WB4004, `Type suffix '%'` | `As` with a type, or QB mode |
| `Option Base` | WB4004, `Option Base` | Arrays that start at index 0, or QB mode |
```

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md`

Old:
```markdown
| An initial value for a fixed-size array in `Dim` | WB4001, `Array initializer` | Assign the elements after the `Dim` |
| `$DIALECT QB` | WB4001, `QB dialect` | Remove the metacommand |
```
New:
```markdown
| An initial value for a fixed-size array in `Dim` | WB4001, `Array initializer` | Assign the elements after the `Dim` |
```

- [ ] **Step 17: Reference G, O and R**

Edit: `documentation/wasbas-manual/en/ref/g.md`

Old:
````markdown
```syntax
GoSub *label*
    ...
*label*:
    ...
Return
```

The classic BASIC subroutine call: it jumps to a label and continues after the `GoSub` when a `Return` is reached. It
is not supported in this version of WasBas.

#### Errors
- Compile error WB4001 (feature not supported) at every `GoSub`. The rest of the statement is skipped.

#### Remarks
- Write the subroutine as a `Sub` or a `Function` instead. A `Sub` has a name, its own variables and parameters, and it
  can be called from any place in the program. See [[procedures]].
- `Return` ends a `Sub` where it stands, so the `Sub` takes the place of the subroutine. See [[Return]].
- `On ... GoSub` and `On ... GoTo` are not supported in this version either; each is compile error WB4001.

#### Example
```basic error=WB4001
' GoSub is not supported in this version; the subroutine must be a Sub
````
New:
````markdown
```syntax
GoSub *label*
    ...
*label*:
    ...
Return [*label*]
```

The classic BASIC subroutine call: it jumps to a label and continues after the `GoSub` when a `Return` is reached. It
works only in QB mode, in a file that starts with `'$DIALECT: QB` or in a project whose manifest selects `"qb"`.

#### Errors
- Compile error WB4004 at every `GoSub` in a file that is not in QB mode: `'GoSub' is only available in QB mode; put
  '$DIALECT: QB on line 1`. The rest of the statement is skipped.
- Runtime error 3 (Return without GoSub) when a `Return` runs and no `GoSub` is waiting for it.
- Runtime error 28 (Out of stack space) when more than 65536 `GoSub` calls wait for their `Return` at the same time.

#### Remarks
- The label must be in the same procedure as the `GoSub`. Each run of a procedure keeps its own list of the `GoSub`
  calls that wait for a `Return`.
- `Return` with a label removes the newest waiting `GoSub` and jumps to that label instead of the statement after the
  `GoSub`.
- In the default dialect, write the subroutine as a `Sub` or a `Function`. A `Sub` has a name, its own variables and
  parameters, and it can be called from any place in the program. See [[procedures]].
- `On ... GoSub` calls one of several labels, picked by a number. See [[On]].

#### Example
```basic error=WB4004
' GoSub needs QB mode; in the default dialect the subroutine must be a Sub
````

Edit: `documentation/wasbas-manual/en/ref/g.md`

Old:
```markdown
[[GoTo]] · [[Sub]] · [[Return]] · [[WB4001]] · [[procedures]]
```
New:
```markdown
[[GoTo]] · [[Sub]] · [[Return]] · [[On]] · [[WB4004]] · [[procedures]]
```

Edit: `documentation/wasbas-manual/en/ref/o.md`

Old:
```markdown
summary: The keywords and operators from On to OrElse, with their forms, rules and examples. On and GoSub are not supported.
```
New:
```markdown
summary: The keywords and operators from On to OrElse, with their forms, rules and examples. On works only in QB mode.
```

Edit: `documentation/wasbas-manual/en/ref/o.md`

Old:
```markdown
This part of the reference covers every keyword and operator whose name starts with O. `On ... GoTo` and `On ... GoSub`
are not supported in WasBas, and the entry explains what the compiler says. `Operator` declares an operator for a class,
```
New:
```markdown
This part of the reference covers every keyword and operator whose name starts with O. `On ... GoTo`, `On ... GoSub`
and `On Error` work only in QB mode, and the entry explains what the compiler says in other files. `Operator` declares
an operator for a class,
```

Edit: `documentation/wasbas-manual/en/ref/o.md`

Old:
````markdown
```syntax
On *expression* GoTo *label*[, *label*...]
On *expression* GoSub *label*[, *label*...]
```

`On ... GoTo` and `On ... GoSub` choose one line label from a list, by the value of an expression. WasBas does not support
them. Writing either form is compile error WB4001 in every program.

#### Parameters
- *expression* — the number that would pick the label.
- *label* — the line label to jump to or call.

#### Errors
- Compile error WB4001 with the feature name `On ... GoTo` or `On ... GoSub`. The message reads `'{feature}' is not
  supported in this version of WasBas`.

#### Remarks
- `On` is not a block, so there is no `End On`.
- To choose one of several actions, use [[Select|Select Case]]. It takes the same number and is clearer to read:
  `Select Case choice` with `Case 1`, `Case 2` and so on.
- `GoSub` is not supported either, so there is no `Return` that goes back to a caller in the old style. Use a `Sub` or a
  `Function` and a call to it. [[GoSub]] and [[Return]] describe the two forms.
- [[GoTo]] describes the `GoTo` statement, which jumps to one label.

#### Example
```basic error=WB4001
' On ... GoTo is not supported; Select Case does the same job
````
New:
````markdown
```syntax
On *expression* GoTo *label*[, *label*...]
On *expression* GoSub *label*[, *label*...]
On [Local] Error GoTo *label* | 0
```

`On ... GoTo` and `On ... GoSub` choose one line label from a list, by the value of an expression. `On Error GoTo` names
the label that handles runtime errors, and `On Error GoTo 0` turns the handler off. All forms are QBasic forms: they
work only in QB mode, in a file that starts with `'$DIALECT: QB`.

#### Parameters
- *expression* — the number that picks the label: 1 picks the first label, 2 the second, and so on. It is rounded to a
  whole number first.
- *label* — the line label or line number to jump to or call. It must be in the same procedure as the `On` statement.

#### Errors
- Compile error WB4004 in a file that is not in QB mode, with the feature name `On ... GoTo` or `On Error`. The message
  reads `'{feature}' is only available in QB mode; put '$DIALECT: QB on line 1`.
- Runtime error 5 (Illegal function call) when the number is below 0 or above 255.

#### Remarks
- A number of 0, or a number above the count of labels, picks no label, and the program goes on with the next statement.
- `On` is not a block, so there is no `End On`.
- In the default dialect, use [[Select|Select Case]] to choose one of several actions. It takes the same number and is
  clearer to read: `Select Case choice` with `Case 1`, `Case 2` and so on. `Try` and `Catch` take the place of
  `On Error`, as [[errors]] describes.
- [[GoSub]] describes the subroutine that `On ... GoSub` calls, and [[GoTo]] the jump to one label.

#### Example
```basic error=WB4004
' On ... GoTo needs QB mode; Select Case does the same job in the default dialect
````

Edit: `documentation/wasbas-manual/en/ref/o.md`

Old:
```markdown
[[Select|Select Case]] · [[GoTo]] · [[GoSub]] · [[Return]] · [[WB4001]] · [[control-flow]]
```
New:
```markdown
[[Select|Select Case]] · [[GoTo]] · [[GoSub]] · [[Return]] · [[WB4004]] · [[control-flow]]
```

Edit: `documentation/wasbas-manual/en/ref/o.md`

Old:
````markdown
```syntax
Option Explicit On | Off
Option Checked On | Off
```

Sets a rule for the whole file. `Option Explicit` says whether every variable must be declared. `Option Checked` says
whether integer arithmetic is checked for overflow. The statement must come before all other statements in the file.
````
New:
````markdown
```syntax
Option Explicit On | Off
Option Checked On | Off
Option Base 0 | 1
```

Sets a rule for the whole file. `Option Explicit` says whether every variable must be declared. `Option Checked` says
whether integer arithmetic is checked for overflow. The statement must come before all other statements in the file.
`Option Base` sets the lowest index of the arrays that do not name one. It works only in QB mode, and there it must
stand at the module level, not inside a procedure.
````

Edit: `documentation/wasbas-manual/en/ref/o.md`

Old:
```markdown
- Compile error WB1026 when an `Option` statement comes after another statement: `Option statements must come before all
  other statements`.
```
New:
```markdown
- Compile error WB1026 when an `Option` statement comes after another statement: `Option statements must come before all
  other statements`.
- Compile error WB4004 for `Option Base` in a file that is not in QB mode, and WB1033 in QB mode when the base is not
  0 or 1.
```

Edit: `documentation/wasbas-manual/en/ref/r.md`

Old:
```markdown
- The `GoSub` form of return is not supported in WasBas, and [[GoSub]] explains why.
```
New:
```markdown
- In QB mode, `Return` always ends a `GoSub` subroutine, also inside a `Sub` or a `Function`. [[GoSub]] describes that
  form.
```

The three QBASIC callouts on `ON ERROR GOTO` stay unchanged: `39-exceptions.md:152`, `appendix/e-differences.md:81-83`, and `ref/t.md:213` and `:608`. They compare QBasic with the default dialect and claim nothing about QB mode. `16-arrays.md:289`, `36-lambdas.md:411` and `37-generics.md:389` keep `error=WB4001`, because their features stay WB4001.

- [ ] **Step 18: Rebuild the handbook HTML and run the handbook tests**

```bash
node scripts/wasbas-manual/build.mjs --html-only
go test ./internal/wasbas/manual -run '(?i)(TestExamples|TestFresh)' -count=1
git status --porcelain -- ui/wasbas-manual
```

Expected:
- The build exits 0. While `manual.json` says `"coverage": "partial"` (B0), it logs pending cross references, such as `WB4004`; that is allowed.
- The test prints `ok`. The seven examples of Step 10 now pass, and so does the new WB4001 Fix example (output ` 5`).
- `git status` lists only modified files (` M`), no `??` and no ` D`. They are `examples.json`, `build.json`, `index.json`, `search.json` and `toc.json` as far as their content changed, and the chapter pages of the eleven edited sources under `ui/wasbas-manual/chapters/`.
- If an example still fails, fix the Markdown passage, never the checker.

- [ ] **Step 19: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): P4b A5 WB4004 for QB-only forms in modern files, pins and handbook" -- internal/wasbas/parser/stmt.go internal/wasbas/parser/parser_test.go internal/wasbas/sema/symbols.go internal/wasbas/sema/sema_test.go internal/wasbas/sema/coverage_test.go internal/wasbas/testdata/sema/sema_names.bas internal/wasbas/testdata/sema/qb_modern.bas documentation/wasbas-manual/en/11-structure.md documentation/wasbas-manual/en/14-control-flow.md documentation/wasbas-manual/en/21-modules.md documentation/wasbas-manual/en/22-errors.md documentation/wasbas-manual/en/appendix/a-compile-errors.md documentation/wasbas-manual/en/appendix/b-runtime-errors.md documentation/wasbas-manual/en/appendix/c-operators-keywords.md documentation/wasbas-manual/en/appendix/e-differences.md documentation/wasbas-manual/en/ref/g.md documentation/wasbas-manual/en/ref/o.md documentation/wasbas-manual/en/ref/r.md $(git status --porcelain -- ui/wasbas-manual | cut -c4-)
```

Expected:
- `detect-changes` lists `parseUnsupported`, `parseOption` and `declSuffix` plus the test and Markdown files. A partial or UNKNOWN result is expected for WasBas; note it in the report.
- The commit holds exactly these 18 paths plus the `ui/wasbas-manual/` paths that Step 18 listed.

## Self-review

**Part 0 coverage (Part A):**
- §3, P4b-3 (dialect carrier) and P4b-4 (QB words as IDENT): A1.
- P4b-14 (GOSUB/ON parsing): A3.
- P4b-15 (raw DATA): A1 lexer and A4 `parseRawData`.
- P4b-21:
  - WB41xx statements: A3.
  - WB4004 at all four modern sites: A5.
  - P4c words stay WB4001: A3 (CR-A14).
- P4b-22 (DECLARE, DEF FN, STATIC, COMMON, SWAP, MID$, SYSTEM, KEY): A3 and A4.
- §4.1 (detection, WB1034, lexer rules): A1 and A3.
- §4.2, §4.5 and §4.6: A3.
- §4.3 and §4.4 (incl. `Line` as a member name and the formatter rule): A4.
- §5 (AST nodes and fields, Clone, Inspect): A2.
- §10.1:
  - WB1033 (both forms, CR-B9): A4.
  - WB1034, WB4101, WB4103, WB4104, WB4107 and WB4108: A3.
  - WB4004 and the four "codes that change": A5.
  - The manifest flip belongs to B2 (CR-B3); A5 rewrites its handbook text.
  - The pending set is empty and removed in A5 (CR-B2).
- §11 handbook breaking examples, i.e. the GOSUB, ON, suffix, On Error, rt-3 and unsupported-table passages: A5, verified by `TestExamples`.
- §12 minimal tests: each A row is implemented as listed. A5 adds two message rows (On Error, Option Base) for the feature names.
- §14 batches: A1 is batch 1; A2–A4 are batch 2; A5 is batch 4.
- CR decisions as recorded:
  - CR-A1–A7 and CR-A9–A14 are applied.
  - CR-A8 is replaced by CR-B2; only A5 edits `coverage_test.go`.
  - The A4 checks above need no erratum.

**Placeholder scan:**
- No TBD, no "…" in Go code, and no "same as above".
- The `…` characters in the Markdown blocks are the handbook's own ellipses, copied byte for byte.
- Generated paths are computed. The A5 commit takes its `ui/wasbas-manual/` paths from `git status --porcelain` (P4b-23 rule).
- One full-file rewrite (`coverage_test.go`) stands in for an Old block whose formatting depends on B2 and B3. Step 3 guards it with a `git diff` check.

**Type and name consistency across chunks:**
- **Dialect API:** `source.Dialect`, `DialectModern`, `DialectQB`, `DetectDialect(text) (Dialect, bool)`, `FileSet.AddWithDialect(path, text, def)`, `File.Dialect`.
- **Lexer:** the token kinds `HASH`, `DATATEXT` and `METACMD`.
- **AST:** `ast.File.Dialect` and `QBNeeds`; `TypeRef.Fixed`; `ProcDecl.Static` and `DefFn`; `PrintStmt.File` and `Using`; `DataItem.Raw`.
- **Parser state:** `p.qb` and `p.optionBase`.
- **Parser helpers:** `qbStmtWords`, `reportWord`, `skipBad`, `peekTok(n int) lexer.Token`, `wordKey`, `lineName`, `atModuleLevel`, `(*parser).parseOptionBase(t lexer.Token)`, `isWord(t lexer.Token, w string)` (existing, `class.go`).
- **`qbwords`:** `Word{Code, Feature}`, `Statement`, `Name`, `Statements()`.
- **A5 uses only these, unchanged:** `isWord`, `p.peekTok`, `p.errorAt(span, code, kv...)`, `p.skipToEOS`, `p.bad`, `c.report`.
- **Diagnostic arguments match the catalog:** WB4004 `feature`, WB1019 `kind`, WB1025 `name`.
