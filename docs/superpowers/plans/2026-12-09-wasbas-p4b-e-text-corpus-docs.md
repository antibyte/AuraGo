# WasBas P4b — Part E: PRINT USING, QB number text, text corpus, docs and handbook

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** QB files print numbers the way QBasic does and support `PRINT USING` (CR-C8, Part 0 §4.6). P4b also gets:
- its classic text-mode corpus (at least 15 `qbc_` programs) and the P4b corpus minimums;
- the reference topics `qb` and `on-error`;
- the QB sections of the developer and agent docs;
- IDE highlighting of the QB statement words;
- handbook entries for every new expected name, with the full handbook build that closes P4b.

**Architecture:** The QB number text and the whole `PRINT USING` engine are modern-BASIC prelude code in `prelude/qb.bas`. That gives one engine for L0, L1, L2 and wasm, and the decimal digits come from `Str`, which both hosts share (§6.6).
- Lowering calls the prelude: `qbNumText` calls `__QbNum`, and the new `printUsing` calls `__QbUsingStart/Err/Num/Str/End`.
- `printUsing` raises the PRINT USING errors 5 and 13 at the user's statement.
- All text goes out through `printStr`.
- E2 is corpus data plus one test edit.
- E3 is docs-agent work in three tasks: E3a (topics, IDE highlighting, developer and agent docs; one new Go file `reference/topics_qb.go` and one loop in `manual/run.go`), E3b (handbook reference entries) and E3c (appendix entries, coverage complete, the full build).

**Tech Stack:**
- Go (standard library, module `aurago`);
- WasBas modern BASIC (`@prelude/qb.bas`);
- the conformance corpus (L0/L1/L2/wasm);
- the Markdown handbook and its node build;
- the CodeMirror StreamParser (`wasbas-lang.js`).

**Batches:**
- E1 and E2 are batch 6. E2 starts after E1's commit, because its programs use PRINT USING and the new number text.
- E3a, E3b and E3c are batch 7, in that order, and close P4b.

**Files:**
- `internal/wasbas/prelude/qb.bas`: E1 appends `__QbNum`, the `__QbUsing` cursor class and the PRINT USING procedures.
- `internal/wasbas/lower/qb_numtext.go`: E1 replaces the `qbNumText` body; it calls `__QbNum` for Single and Double (CR-C8).
- `internal/wasbas/lower/qb_using.go` (new): E1 adds `printUsing`, the PRINT USING lowering.
- `internal/wasbas/lower/stmt.go`: E1 swaps the `PRINT USING is not lowered` panic for the `printUsing` hook.
- `internal/wasbas/testdata/conformance/qb_using_{digits,signs,fill,exp,strings,errors}.{bas,out}`, `qb_numtext.{bas,out}` (new): E1's tests.
- `internal/wasbas/testdata/conformance/qb_int_suffixes.out`, `qb_int_single.out`, `qb_write.out`: E1 writes the new number text.
- `internal/wasbas/testdata/ir/qb_small.*.ir`, `qb_gosub.*.ir`, `qb_onerror.*.ir`: E1 regenerates them (qb.bas grows; `qb_gosub` prints a Single).
- `internal/wasbas/testdata/conformance/qbc_*.{bas,out}` (new, at least 15): E2's classic text-mode corpus.
- `internal/wasbas/conformance/coverage_test.go`: E2 sets the `TestCorpusCounts` P4b minimums (`qb_` ≥ 40, `qbc_` ≥ 15, total outside `qbc_` ≥ 350).
- `internal/wasbas/reference/topics_qb.go` (new): E3's topics `qb` and `on-error`.
- `internal/wasbas/reference/reference_test.go`: E3 extends the `TestTopics` list.
- `internal/wasbas/manual/run.go`: E3 makes `ExpectedNames` add `qbwords.Statements()`.
- `documentation/wasbas.md`: E3 adds `### QB dialect (P4b)`.
- `prompts/tools_manuals/wasbas.md`: E3 adds the QB section with one example.
- `ui/js/desktop/apps/wasbas/wasbas-lang.js`: E3 highlights QB statement words when line 1 is `'$DIALECT: QB`.
- `documentation/wasbas-manual/en/ref/{b,c,d,e,i,k,m,o,p,r,s,u,w}.md` and `documentation/wasbas-manual/en/22-errors.md` (E3b), and `documentation/wasbas-manual/en/appendix/{a-compile-errors,b-runtime-errors,e-differences}.md` (E3c): the handbook entries and the Differences notes.
- `documentation/wasbas-manual/manual.json`: E3c sets `"coverage": "complete"`.
- `ui/wasbas-manual/`: the `--html-only` output of E1, E2, E3a and E3b, and E3c's full handbook build output.

---

## Contract for later parts

What P4c (F, J, L) may rely on after Part E. Everything else in Part E is internal.

**Number text (E1, CR-C8, CR-E3)**
- `func (fs *fnState) qbNumText(v *ir.Value, t types.Type) *ir.Value` in `lower/qb_numtext.go` stays the only number-to-text step of QB output. It returns the text without the sign space and without the trailing space.
  - Single: `__QbNum(x, 7)`.
  - Double: `__QbNum(x, 16)`.
  - Every other kind: `toStr`.
- J2 uses it for `PRINT #` and `WRITE #` number items, so file text equals screen text.
- `@prelude/qb.bas` has `Private Function __QbNum(x As Double, digits As Integer) As String`. Its rule is CR-E3:
  - `.5`, `-.25`;
  - `1E+07` for a Single 10000000;
  - `.0000001` for a Single 1E-7, but `1E-08` for 1E-8;
  - `1D+20`;
  - at least two exponent digits.

**PRINT USING (E1, §4.6, CR-E1, CR-E2)**
- `func (fs *fnState) printUsing(s *ast.PrintStmt)` lives in `lower/qb_using.go`, and `print` calls it when `s.Using != nil`. It writes only through `fs.printStr(s, …)` and never calls `printZone`, so F3's redirect table covers PRINT USING on every screen.
- Its first statement is the file guard below. J2 replaces exactly that three-line block for `PRINT #n, USING`:

  ```go
  	if s.File != nil {
  		panic(internalf("file output is not lowered"))
  	}
  ```
- Call sequence:
  1. `u = __QbUsingStart(fmt)`.
  2. Per value:
     - `__QbUsingErr(u, kind)`, with kind 1 for a number and 2 for a string;
     - raise its result at the statement when it is not 0;
     - then print `__QbUsingNum(u, v As Double)` or `__QbUsingStr(u, v As String)`.
  3. Print `__QbUsingEnd(u)`.
  4. Print `"\n"` unless the last value has a separator.
- Prelude signatures (all Private; the class has no modifier and is module-private):
  - `Class __QbUsing`
  - `__QbUsingStart(fmt As String) As __QbUsing`
  - `__QbUsingErr(u As __QbUsing, kind As Integer) As Integer`
  - `__QbUsingNum(u As __QbUsing, v As Double) As String`
  - `__QbUsingStr(u As __QbUsing, v As String) As String`
  - `__QbUsingEnd(u As __QbUsing) As String`

  The fields of `__QbUsing` are E1's internals; later parts must not read them.
- Errors: 5 when the format has no field or a numeric field has more than 24 positions; 13 when the kinds differ. Both are raised at the PRINT USING statement, so ERL, RESUME and `expect-error` see the user's line.
- After E1, `qb.bas` ends with `__QbUsingExp`. A later part that appends to `qb.bas` anchors on these exact last lines:

  ```basic
      If Len(sg) + m > w OrElse Len(ex) > u.Carets - 2 Then Return "%" & body & ex & tail
      Return body & ex & tail
  End Function
  ```

**Corpus counts (E2)**
- `TestCorpusCounts` in `conformance/coverage_test.go` gets two group lines after `{[]string{"exc_"}, 22},`:

  ```go
  		{[]string{"qb_"}, 40},
  		{[]string{"qbc_"}, 15},
  ```
  Its total check becomes `if n := len(cases) - count["qbc_"]; n < 350 {` with the message `"corpus has %d cases outside qbc_, need >= 350"`.
- L1 raises the `qbc_` line to 30, and edits these lines for any other P4c minimum.
- E2's programs are named `qbc_<topic>`.

**Docs (E3)**
- Topics:
  - `reference/topics_qb.go` declares `var qbTopics = []topic{…}`, which holds `qb` and then `on-error`.
  - `topics_lang.go` builds the list as `var topics = append(append(coreTopics, langTopics...), qbTopics...)` (E3a Step 5), so the QB topics come after the P4a topics.
  - L3 appends `qb-graphics`, `qb-sound` and `qb-files` to `qbTopics` after `on-error`.
  - The `TestTopics` want list ends with `"exceptions", "qb", "on-error"}`; L3 appends after `"on-error"`.
- `manual.ExpectedNames` loops over `qbwords.Statements()`. Every word in that list needs a handbook entry, so if P4c adds words, L3 writes their entries.
  - The QB word entries are `## <Word> {#ref-<word>}` in `documentation/wasbas-manual/en/ref/<letter>.md`.
  - `DefInt` carries `{{names DefLng, DefSng, DefDbl, DefStr}}`.
- `documentation/wasbas.md`: `### QB dialect (P4b)` sits directly before `### Number formatting`. L3 inserts `### QB screen, sound and files (P4c)` between the two.
- `prompts/tools_manuals/wasbas.md`: a `## QB dialect` section with one run example. L3 extends that section.
- `wasbas-lang.js`:
  - `const QB_WORDS = new Set([...])` holds the lower-case QB statement words;
  - the parser state has `line` and `qb`;
  - L3 adds P4c words to `QB_WORDS`.
- `appendix/e-differences.md` gains a `## QB mode` section listing the QB-mode differences:
  - number text;
  - PRINT USING rules;
  - `STR$`;
  - `SLEEP n`;
  - errors inside `qb.bas`.

  L3 extends that list.
- `documentation/wasbas-manual/manual.json` says `"coverage": "complete"` after E3. F0 sets it to `"partial"` again (P4b-23).

## Part 0 change requests

**CR-E1: qb.bas helpers and the per-value check of PRINT USING (E1).**
- *Change:*
  - §9's `qb.bas` list gains these Private procedures:
    - `Function __QbNum(x As Double, digits As Integer) As String` (CR-C8);
    - `Function __QbUsingErr(u As __QbUsing, kind As Integer) As Integer` (kind 1 number, 2 string; returns 0, 5 or 13);
    - the internal helpers `__QbSci`, `__QbWhole`, `__QbUsingField`, `__QbUsingScan`, `__QbUsingFormat` and `__QbUsingExp`.
  - §9's lowering sentence becomes: "`u = __QbUsingStart(f)`; for each value, raise `__QbUsingErr(u, kind)` at the statement when it is not 0, then print `__QbUsingNum` or `__QbUsingStr`; then print `__QbUsingEnd(u)` and the newline rule."
  - E1 also writes `lower/qb_numtext.go`, the three `qb_*` `.out` files of Step 7 and the three `qb_*` IR goldens, as CR-C8 and CR-C7 provide.
- *Evidence:*
  - part0.md §9 (the qb.bas list and the lowering line);
  - §17.6, the coordinator decision on prelude error locations;
  - `internal/wasbas/lower/ssa.go:369`, `raiseIfNonZero`.
- *Reason:*
  - An error that `__Raise` raises inside `qb.bas` reports the `qb.bas` statement (§17.6).
  - Errors 5 and 13 of §4.6 are the user's errors: ERL, RESUME and `expect-error` must see the PRINT USING line.
  - Returning the code and raising it in lowering uses D's ordinary raise path.

**CR-E2: the PRINT USING rules §4.6 leaves open (E1).**
- *Change (the definitions the engine implements):*
  - **Comma.** A `,` belongs to a numeric field only before the point, and only when the next character is `#`, `,` or `.`. It turns on thousands grouping and adds one position. Any other comma is literal, as in `"###,"`.
  - **`$`.** A single `$` is literal (`"$###.##"`); only `$$` and `**$` start a field.
  - **Field start.** A numeric field starts with `#`, `.#`, `**`, `$$`, `**$`, or a `+` followed by one of these.
  - **`_` escape.** `_` makes the next character literal; a `_` at the end is a literal `_`.
  - **Leading zero.** `0` is printed before the point only when the integer part is 0 and the field has a free position after the sign and `$`. So `"##.##"` prints ` 0.50` for .5, and `"#.##"` prints `-.50` for -.5.
  - **Sign.**
    - The sign of a value that rounds to 0 follows the value.
    - With `$$`, a minus goes left of the `$` (` -$12.50`).
    - A trailing `-` prints a space for a value that is not negative.
  - **Overflow.** It prints `%` followed by the unpadded text, sign and `$` included (`%123.4`, `%-7`).
  - **Exponent fields.**
    - One position before the point holds the sign unless the field has a leading `+` or a trailing sign.
    - The exponent always uses `E` and has `Carets − 2` digits, with `%` in front when it needs more.
    - `**` and `$$` only add positions.
  - **Infinity.** An infinite or NaN value, or one whose scaled value overflows, prints `%` and `Str(v)`.
  - **Limit.** More than 24 positions (`Before + After`) is error 5.
- *Evidence:* part0.md §4.6 lists the masks and rounding but not these cases.
- *Reason:* the engine and the tests need one exact definition.

**CR-E3: the QB number text rule (E1).**
- *Change:* this is `__QbNum`'s definition of CR-C8.
  - 0 prints `0`. NaN and Inf print their `Str` text.
  - Any other value takes its digits from `Str(Abs(x))`, the shortest text that reads back as x (§6.6). A Single is first widened exactly to Double.
  - Those digits are rounded half away from zero to P significant digits (7 for Single, 16 for Double), and trailing zeros are dropped. That gives n digits, and e is the decimal exponent of the first digit.
  - **Plain form** when 0 ≤ e < P, or when e < 0 and n − e − 1 ≤ P (at most P digits after the point, counting the leading zeros). There is no 0 before the point.
  - **Exponent form** otherwise: `d[.ddd]`, then `E` (Single) or `D` (Double), then the sign, then at least two exponent digits.
  - This is the GW-BASIC rule: 1E-7 prints `.0000001`, 1E-8 prints `1E-08`, 1D-16 prints `.0000000000000001` and 1D-17 prints `1D-17`.
- *Known deviation:* QBasic rounds the binary value. If the shortest Double text of a Single has a tie exactly at its 8th digit, the last digit can differ. The Differences appendix (E3) says so.
- *Evidence:*
  - `internal/wasbas/numfmt/numfmt.go:66-72` (`FormatDouble`, shortest text);
  - `lower/qb_numtext.go`, C2's stub with "Part E1 replaces this body".
- *Reason:*
  - CR-C8 asks for QBasic text.
  - A prelude function built on the shared `Str` is the smallest exact choice for every engine.
  - `FormatSingle` text cannot be used: it holds only 8 or 9 digits, so a Single such as 2.5000005 would round from a false tie.

**CR-E4: `STR$` in QB files keeps the modern text in P4b (E3 documents it; P4c candidate).**
- *Decision (Part 0 §17.7):* decided otherwise. QB `STR$` gets the QBasic text in P4b, through a QB builtin list entry bound to `__QbStr` in `qb.bas`. That is E2's first step. The text below is the original proposal, kept for the record.
- *Change:* none in P4b. QB `STR$` stays the modern `Str`: no leading space, and `0.5` rather than ` .5`. E3 writes this into the Differences appendix.
- *Proposal for P4c:* a QB binding of `STR$` to `__QbNum` with a leading space for values that are not negative.
- *Evidence:* `internal/wasbas/builtins/strings.go:29-34` (`Str` overloads); part0.md CR-C8 covers only PRINT and WRITE items.
- *Reason:* a QB overload changes `builtins.All`, which is a hashed handbook input (P4b-23). It also changes what D's `LTRIM$(STR$(...))` programs would mean. It is not needed for the P4b corpus.

### Task E1: PRINT USING and QB number text

**Files:**
- Create:
  - `internal/wasbas/lower/qb_using.go`
  - `internal/wasbas/testdata/conformance/qb_using_digits.bas`, `.out`
  - `internal/wasbas/testdata/conformance/qb_using_signs.bas`, `.out`
  - `internal/wasbas/testdata/conformance/qb_using_fill.bas`, `.out`
  - `internal/wasbas/testdata/conformance/qb_using_exp.bas`, `.out`
  - `internal/wasbas/testdata/conformance/qb_using_strings.bas`, `.out`
  - `internal/wasbas/testdata/conformance/qb_using_errors.bas`, `.out`
  - `internal/wasbas/testdata/conformance/qb_numtext.bas`, `.out`
- Modify:
  - `internal/wasbas/prelude/qb.bas` (header, the `__QbCp` comment, then the appended code);
  - `internal/wasbas/lower/qb_numtext.go` (full rewrite, CR-C8);
  - `internal/wasbas/lower/stmt.go` (the print hook);
  - `internal/wasbas/testdata/conformance/qb_int_suffixes.out`, `qb_int_single.out`, `qb_write.out` (new number text).
- Regenerate (`-update`): `internal/wasbas/testdata/ir/qb_small.l0.ir`, `qb_small.l1.ir`, `qb_gosub.l0.ir`, `qb_gosub.l1.ir`, `qb_onerror.l0.ir`, `qb_onerror.l1.ir`.
- Test:
  - conformance `qb_` and `num_small_`;
  - corpus lint, counts and coverage;
  - `prelude`;
  - `sema` `TestCheckProject*`;
  - `lower` (goldens).

**Minimal tests (§12 E1):**
- Six `qb_using_*` programs cover every mask of §4.6:
  - `#`, `.`, `,`, leading `+`, trailing `+` and `-`;
  - `**`, `$$`, `**$`, `^^^^`, `^^^^^`;
  - `!`, `\ \`, `&`, `_`;
  - literals, the cyclic format, the trailing separator, `%` overflow, and errors 5 and 13.
- `qb_numtext` covers the CR-C8 number text.
- There is no Go unit test.

**Program rules:**
- Line 1 is `'$DIALECT: QB`; line 2 describes the program.
- No `.out` line ends in a space.
- Every value is exact in binary or far from a rounding tie (CR-E2, CR-E3).

- [ ] **Step 1: Impact analysis for `qbNumText`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "qbNumText" --direction upstream --repo .
```
Expected:
- The callers are `printValue` (`lower/stmt.go`) and `writeStmt` (`lower/qb_stmts.go`). Risk is LOW or UNKNOWN. On HIGH or CRITICAL, stop and report.
- On UNKNOWN, confirm with `git grep -n "qbNumText" -- internal/wasbas`: the definition plus those two calls. Then go on.

- [ ] **Step 2: Impact analysis for `print`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "print" --direction upstream --repo .
```
Expected:
- The caller of `(*fnState).print` is the statement switch in `lower/stmt.go`. The name is generic, so the graph may also offer other `print` symbols; use the one in `internal/wasbas/lower/stmt.go`. On HIGH or CRITICAL, stop and report.
- On UNKNOWN, confirm with `git grep -n "fs.print(" -- internal/wasbas/lower`: one call in the statement switch. Then go on.

- [ ] **Step 3: Write the seven conformance programs**

Rules used for the derivations (CR-E2):
- **Position width.** W = Before (+1 with a leading `+`).
- **Fixed fields.** t = |v| × 10^After, r = Int(t), plus 1 when t − r ≥ .5.
- **Leading zero.** A `0` goes before the point when the integer part is empty and there is room.
- **Overflow.** A value too wide prints `%` and the unpadded text.
- **Cyclic format.** The format is used again from its start for the next value. `__QbUsingEnd` prints the literal text up to the next field.

File: `internal/wasbas/testdata/conformance/qb_using_digits.bas`
```basic
'$DIALECT: QB
' qb_using_digits: # and . fields round half away from zero, drop the 0 for a sign, mark overflow with %, and cycle
PRINT USING "[##.##]"; 3.14159
PRINT USING "[##.##]"; 0.5
PRINT USING "[#.##]"; -0.5
PRINT USING "[.##]"; 0.125
PRINT USING "[###]"; 2.5
PRINT USING "[###]"; -2.5
PRINT USING "[##.#]"; 123.4
PRINT USING "[#]"; -7
PRINT USING "[###.]"; 42
PRINT USING "<##>"; 1; 22; 333
PRINT USING "a=# "; 1, 2;
PRINT USING "b=#|"; 3
```

File: `internal/wasbas/testdata/conformance/qb_using_digits.out`
```
[ 3.14]
[ 0.50]
[-.50]
[.13]
[  3]
[ -3]
[%123.4]
[%-7]
[ 42.]
< 1><22><%333>
a=1 a=2 b=3|
```

Derivations:
- **3.14159** is a Single, 3.141590118408203 as a Double. t = 314.159…, so r = 314: ip `3`, fp `14`, padded to W=2.
- **0.5** gives r = 50. The digits `050` give ip `` and fp `50`; there is room (0 < 2), so `0` goes in front: ` 0.50`.
- **−0.5 in `#.##`**: W=1, and the sign `-` fills it, so no `0`: `-.50`.
- **0.125 in `.##`**: t = 12.5, so r = 13 (half away from zero). W=0: `.13`.
- **±2.5 in `###`**: t = 2.5, so r = 3. That gives `  3` and ` -3`.
- **123.4** is the Single 123.40000152587890625. t = 1234.00001…, so r = 1234: ip `123` is wider than W=2, which gives `%123.4`.
- **−7 in `#`**: `-7` is wider than W=1, which gives `%-7`.
- **42 in `###.`**: no decimals, but the point is printed: ` 42.`.
- **`<##>` with three values**:
  - the first value prints `<` and ` 1`;
  - the second prints the rest `>`, wraps, prints `<`, then `22`;
  - the third prints `><` and `%333`;
  - the end prints `>`.
- **`a=# `**:
  - the first value prints `a=1`;
  - the second prints the literal ` `, wraps, prints `a=`, then `2`;
  - the end prints ` `;
  - the trailing `;` keeps the line open, and the next statement prints `b=3|`.

File: `internal/wasbas/testdata/conformance/qb_using_signs.bas`
```basic
'$DIALECT: QB
' qb_using_signs: a leading + prints the sign of every number; a trailing + or - prints it after the digits
PRINT USING "[+##.#]"; 2.5; -2.5
PRINT USING "[##.#+]"; 2.5; -2.5
PRINT USING "[##.#-]"; 2.5; -2.5
PRINT USING "[+#]"; 0
PRINT USING "[+.#]"; -0.25
```

File: `internal/wasbas/testdata/conformance/qb_using_signs.out`
```
[ +2.5][ -2.5]
[ 2.5+][ 2.5-]
[ 2.5 ][ 2.5-]
[+0]
[-.3]
```

Derivations:
- **Two values per line**: the second value prints the literal `]`, wraps, prints `[`, then the field; the end prints `]`.
- **`+##.#`**: W = 2 + 1 = 3. The body `+2` (or `-2`) is padded to ` +2`, then `.5`.
- **`##.#+`**: the tail is `+` or `-`. **`##.#-`**: the tail is a space or `-`. Both lines end in `]`.
- **0 in `+#`**: W=2. The body `+` leaves room, so `0` goes in: `+0`.
- **−0.25 in `+.#`**: W=1. t = 2.5, so r = 3, and the digits `03` give ip `` and fp `3`. `-` fills W, so no `0`: `-.3`.

File: `internal/wasbas/testdata/conformance/qb_using_fill.bas`
```basic
'$DIALECT: QB
' qb_using_fill: ** fills with stars, $$ floats a dollar sign, **$ does both, and commas group thousands
PRINT USING "[**##.##]"; 12.5
PRINT USING "[$$###.##]"; 12.5
PRINT USING "[$$###.##]"; -12.5
PRINT USING "[**$##.##]"; 12.5
PRINT USING "[##,###,###]"; 1234567
PRINT USING "[##,###.##]"; 1234.5
PRINT USING "[####,.##]"; 1234.5
PRINT USING "[**#,###]"; 950
PRINT USING "[$###.##]"; 7.25
```

File: `internal/wasbas/testdata/conformance/qb_using_fill.out`
```
[**12.50]
[  $12.50]
[ -$12.50]
[**$12.50]
[ 1,234,567]
[ 1,234.50]
[1,234.50]
[****950]
[$  7.25]
```

Derivations:
- **`**##.##`**: W = 2 + 2 = 4. `12` is star-filled to `**12`.
- **`$$###.##`**: W = 2 + 3 = 5. The body `$12` is padded to `  $12`. For −12.5 the body is `-$12`, padded to ` -$12`.
- **`**$##.##`**: W = 3 + 2 = 5. `$12` is star-filled to `**$12`.
- **`##,###,###`**: W = 10, counting both commas. `1,234,567` is 9 characters, padded by 1.
- **`##,###.##`**: W = 6, and `1,234` is padded by 1.
- **`####,.##`**: the comma before the point belongs to the field, so W = 5 and `1,234` fits exactly.
- **`**#,###`**: W = 7. `950` gets no comma (3 digits), so four stars.
- **`$###.##`**: a single `$` is literal, followed by the field `###.##`, which prints `  7.25`.

File: `internal/wasbas/testdata/conformance/qb_using_exp.bas`
```basic
'$DIALECT: QB
' qb_using_exp: ^^^^ prints an exponent with two digits and ^^^^^ with three; one leading position holds the sign
PRINT USING "[##.##^^^^]"; 123.456
PRINT USING "[##.##^^^^]"; -0.00125
PRINT USING "[+#.###^^^^]"; 0.5
PRINT USING "[.###^^^^^]"; 98765
PRINT USING "[#.#^^^^]"; 0
PRINT USING "[###^^^^-]"; -4500
```

File: `internal/wasbas/testdata/conformance/qb_using_exp.out`
```
[ 1.23E+02]
[-1.25E-03]
[+5.000E-01]
[.988E+005]
[ .0E+00]
[450E+01-]
```

The rule: m digits go before the point, where m = Before − 1 without an explicit sign; sig = m + After; and the printed exponent is e − m + 1.
- **123.456** is the Single 123.45600128173828: m = 1, sig = 3, digits `123`, e = 2, printed exponent 2. The sign position is a space: ` 1.23E+02`.
- **−0.00125** is the Single 0.0012499999720603228. Its digits `1249…` round to `125`, e = −3: `-1.25E-03`.
- **0.5 with a leading `+`**: m = 1, sig = 4, digits `5000`, e = −1: `+5.000E-01`.
- **98765 in `.###^^^^^`**: m = 0, sig = 3. `98765` rounds to `988` with e = 4, printed exponent 5, and three exponent digits: `.988E+005`.
- **0 in `#.#^^^^`**: m = 0, sig = 1, digits `0`, exponent 0. The sign position is a space: ` .0E+00`.
- **−4500 in `###^^^^-`**: the sign is trailing, so m = 3, sig = 3. `4500` gives digits `450` with e = 3, printed exponent 1, then the tail `-`.

File: `internal/wasbas/testdata/conformance/qb_using_strings.bas`
```basic
'$DIALECT: QB
' qb_using_strings: ! prints one character, \  \ a fixed width, & the whole string, _ makes the next character literal
a$ = "Basic"
PRINT USING "[!]"; a$
PRINT USING "[\  \]"; a$
PRINT USING "[\  \]"; "ab"
PRINT USING "[&]"; a$
PRINT USING "_!& costs _$##.##_!"; "Tea"; 2.5
PRINT USING "!. "; "Quick"; "Basic";
PRINT "|"
PRINT USING "100__ & items"; "x"
```

File: `internal/wasbas/testdata/conformance/qb_using_strings.out`
```
[B]
[Basi]
[ab  ]
[Basic]
!Tea costs $ 2.50!
Q. B. |
100_ x items
```

Derivations:
- **`\  \`** has width 4: `Basi`, and `ab` padded with spaces to `ab  `.
- **`_!& costs _$##.##_!`**:
  - `_!` is a literal `!`, then the `&` field: `!Tea`;
  - then the literal ` costs `, `_$` as a literal `$`, and the field `##.##`: ` 2.50`;
  - the end prints `_!` as `!`.
- **`!. `**: `Q`, then `. ` with a wrap and `B`. The end prints `. `, the trailing `;` keeps the line, and `PRINT "|"` closes it.
- **`100__ & items`**: `__` is a literal `_`, so the line is `100_ `, then `x`, then ` items`.

File: `internal/wasbas/testdata/conformance/qb_using_errors.bas`
```basic
'$DIALECT: QB
' qb_using_errors: a value of the wrong kind raises 13 and a format without a field raises 5, at the PRINT USING line
' expect-error: 13 @ 10
ON ERROR GOTO Trap
PRINT USING "[##]"; "x"
PRINT USING "no field"; 1
PRINT USING "<#>"; 5; "y"
PRINT "|"
ON ERROR GOTO 0
PRINT USING "\ \"; 7
PRINT "not reached"
END
Trap:
PRINT "err"; ERR; "|"
RESUME NEXT
```

File: `internal/wasbas/testdata/conformance/qb_using_errors.out`
```
err 13 |
err 5 |
<5err 13 |
|
```

Derivations:
- **Line 5**: a string for `##` raises 13 before anything is printed, and RESUME NEXT continues.
- **Line 6**: `no field` has no field, so it raises 5.
- **Line 7**: `<5` is printed first. The second value `"y"` meets the numeric field `#` after the wrap and raises 13, and the handler's line continues after `<5`.
- **Line 10**: with the handler off, a number for the string field `\ \` raises 13 at line 10. The raise comes from lowering, not from `qb.bas` (CR-E1).

File: `internal/wasbas/testdata/conformance/qb_numtext.bas`
```basic
'$DIALECT: QB
' qb_numtext: PRINT and WRITE show a SINGLE with 7 digits and a DOUBLE with 16, no 0 before the point, and E or D forms
PRINT 0.5; -0.25; 2 / 3; "|"
PRINT 2# / 3; 1# / 8; "|"
PRINT 1E+10; 1E-07; 1E-08; -1E-20; "|"
x! = 9999999
y! = 12345678
PRINT x!; x! + 1; y!; "|"
PRINT 1D+20; 1D-16; -1D-17; 123456789012345678#; "|"
WRITE 0.5, -1E+10, 2# / 3
```

File: `internal/wasbas/testdata/conformance/qb_numtext.out`
```
 .5 -.25  .6666667 |
 .6666666666666666  .125 |
 1E+10  .0000001  1E-08 -1E-20 |
 9999999  1E+07  1.234568E+07 |
 1D+20  .0000000000000001 -1D-17  1.234567890123457D+17 |
.5,-1E+10,.6666666666666666
```

Derivations (CR-E3). n is the digit count and e the exponent of the first digit. The plain form is used when 0 ≤ e < P, or when e < 0 and n − e − 1 ≤ P.
- **Line 1**: `2 / 3` is a Single, 0.6666666865348816. Its 8th digit is 8, so it rounds up to `6666667`; n = 7, e = −1, and 7 ≤ 7, so it prints `.6666667`.
- **Line 2**: `2# / 3` has the shortest text `0.6666666666666666`, with 16 digits, and 16 ≤ 16, so it stays plain.
- **Line 3**:
  - The Single 1E+10 is exact: n = 1, e = 10 ≥ 7, so `1E+10`.
  - The Single 1E-7 is 1.0000000116860974E-7, which rounds to `1` with e = −7, and 1 + 7 − 1 = 7 ≤ 7, so `.0000001`.
  - The Single 1E-8 is 9.99999993922529E-9. It rounds up to `1` with e = −8, and 8 > 7, so `1E-08`.
  - The Single −1E-20 rounds to `1` with e = −20, so `-1E-20`.
- **Line 4**:
  - 9999999 has e = 6, so it stays plain.
  - 10000000 has e = 7 ≥ 7, so `1E+07`.
  - 12345678 rounds to `1234568`, so `1.234568E+07`.
- **Line 5**:
  - 1D+20 prints `1D+20`.
  - 1D-16: 1 + 16 − 1 = 16 ≤ 16, so it is plain.
  - 1D-17: 17 > 16, so it is `1D-17`.
  - `123456789012345678#` is the Double 123456789012345680, with the shortest text `1.2345678901234568E+17`. Rounding to 16 digits gives `1234567890123457`, with e = 17 ≥ 16.
- **Line 6**: WRITE prints number text without the sign space and the trailing space.

- [ ] **Step 4: Run the new programs and see them fail**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/(qb_using_|qb_numtext)' -count=1
```
Expected: FAIL, and only these seven cases fail:
- the six `qb_using_*` cases stop at lowering with the internal error `PRINT USING is not lowered`;
- `qb_numtext` reports a stdout difference at line 1 (`got  0.5 -0.25  0.6666667 |`).

- [ ] **Step 5: Add the number text and PRINT USING to `qb.bas`**

Edit: `internal/wasbas/prelude/qb.bas`
Old:
```
' qb.bas: the QB console forms of the prelude (P4b-18, P4b-20). Sema binds
' CLS, COLOR, LOCATE, SLEEP, INPUT$ and STRING$ in QB files to these
' procedures (builtins.BindPrelude). The file is modern BASIC: every procedure
' is Private and uses only __Raise and modern builtins.
```
New:
```
' qb.bas: the QB console forms, the QB number text and PRINT USING of the
' prelude (P4b-18, P4b-20, CR-C8, Part 0 section 4.6). Sema binds CLS, COLOR,
' LOCATE, SLEEP, INPUT$ and STRING$ in QB files to these procedures
' (builtins.BindPrelude); lowering calls __QbNum and the __QbUsing procedures.
' The file is modern BASIC: every procedure is Private and uses only __Raise
' and modern builtins.
```

Edit: `internal/wasbas/prelude/qb.bas`
Old:
```
' It stays the last procedure of the file: E1 appends after it.
```
New:
```
' The QB number text and PRINT USING follow it (P4b E1).
```

Edit: `internal/wasbas/prelude/qb.bas`
Old:
```
    Return Chr(v)
End Function
```
New:
```
    Return Chr(v)
End Function

' __QbSci returns the significant digits of x (not 0) rounded half away from
' zero to at most digits digits, without trailing zeros, and sets e to the
' decimal exponent of the first digit. The digits come from Str, the shortest
' text that reads back as x (Part 0 section 6.6), so every engine agrees.
Private Function __QbSci(x As Double, digits As Integer, ByRef e As Integer) As String
    Dim s As String = Str(Abs(x))
    Dim ex As Integer = 0
    Dim k As Integer = InStr(s, "E")
    Dim intLen As Integer
    Dim lead As Integer = 0
    Dim i As Integer
    If k > 0 Then
        ex = CInt(Val(Mid(s, k + 1)))
        s = Left(s, k - 1)
    End If
    intLen = InStr(s, ".") - 1
    If intLen < 0 Then
        intLen = Len(s)
    Else
        s = Left(s, intLen) & Mid(s, intLen + 2)
    End If
    Do While lead < Len(s) - 1 AndAlso Mid(s, lead + 1, 1) = "0"
        lead = lead + 1
    Loop
    s = Mid(s, lead + 1)
    e = intLen - lead - 1 + ex
    If Len(s) > digits Then
        If Asc(Mid(s, digits + 1, 1)) >= 53 Then
            i = digits
            Do While i > 0 AndAlso Mid(s, i, 1) = "9"
                i = i - 1
            Loop
            If i = 0 Then
                s = "1"
                e = e + 1
            Else
                s = Left(s, i - 1) & Chr(Asc(Mid(s, i, 1)) + 1)
            End If
        Else
            s = Left(s, digits)
        End If
    End If
    i = Len(s)
    Do While i > 1 AndAlso Mid(s, i, 1) = "0"
        i = i - 1
    Loop
    Return Left(s, i)
End Function

' __QbNum is the text QBasic prints for a Single (digits 7) or a Double
' (digits 16) x, without the sign space (CR-C8, CR-E3): at most digits
' significant digits, no 0 before the point, and d.dddE+nn (D+nn for a
' Double) when the plain form would need more than digits digits.
Private Function __QbNum(x As Double, digits As Integer) As String
    Dim s As String = Str(x)
    Dim e As Integer = 0
    Dim d As String
    Dim n As Integer
    Dim t As String
    If x = 0 OrElse InStr(s, "N") > 0 OrElse InStr(s, "I") > 0 Then Return s
    d = __QbSci(x, digits, e)
    n = Len(d)
    If e >= 0 AndAlso e < digits Then
        If n > e + 1 Then
            t = Left(d, e + 1) & "." & Mid(d, e + 2)
        Else
            t = d & String(e + 1 - n, "0")
        End If
    ElseIf e < 0 AndAlso n - e - 1 <= digits Then
        t = "." & String(-e - 1, "0") & d
    Else
        t = Left(d, 1)
        If n > 1 Then t = t & "." & Mid(d, 2)
        If digits > 7 Then
            t = t & "D"
        Else
            t = t & "E"
        End If
        If e < 0 Then
            t = t & "-"
        Else
            t = t & "+"
        End If
        s = Str(Abs(e))
        If Len(s) < 2 Then s = "0" & s
        t = t & s
    End If
    If x < 0 Then t = "-" & t
    Return t
End Function

' __QbWhole is the decimal digits of a whole number r >= 0.
Private Function __QbWhole(r As Double) As String
    Dim e As Integer = 0
    Dim d As String
    If r < 1 Then Return "0"
    d = __QbSci(r, 17, e)
    Return d & String(e + 1 - Len(d), "0")
End Function

' __QbUsing is the cursor of one PRINT USING statement (Part 0 section 4.6):
' the format, the position after the last field, the literal text before the
' next field and that field. Lowering keeps it for the whole statement.
Class __QbUsing
    Public Fmt As String
    Public At As Integer
    Public Ready As Boolean
    Public Lit As String
    Public Kind As Integer
    Public EndAt As Integer
    Public Size As Integer
    Public Plus As Boolean
    Public Trail As Integer
    Public Star As Boolean
    Public Dollar As Boolean
    Public Comma As Boolean
    Public Before As Integer
    Public After As Integer
    Public HasPoint As Boolean
    Public Carets As Integer
End Class

' __QbUsingStart begins PRINT USING with the format string fmt.
Private Function __QbUsingStart(fmt As String) As __QbUsing
    Dim u As __QbUsing = New __QbUsing()
    u.Fmt = fmt
    u.At = 1
    u.Lit = ""
    Return u
End Function

' __QbUsingField parses the field that starts at position p of u.Fmt into u
' and returns True, or returns False when no field starts there (CR-E2).
' String fields: ! (Size 1), & (Size -1) and \ spaces \ (Size is its width).
' Numeric fields: an optional +, then **$, **, $$, # or .#, then # . and ,
' positions (a comma belongs to the field only before the point and before
' #, a comma or the point), then ^^^^ or ^^^^^, then a trailing + or -.
' EndAt is the position after the field.
Private Function __QbUsingField(u As __QbUsing, p As Integer) As Boolean
    Dim f As String = u.Fmt
    Dim c As String = Mid(f, p, 1)
    Dim q As Integer = p
    Dim nx As String
    u.Kind = 0
    If c = "!" OrElse c = "&" Then
        u.Kind = 2
        u.Size = 1
        If c = "&" Then u.Size = -1
        u.EndAt = p + 1
        Return True
    End If
    If c = "\" Then
        q = p + 1
        Do While Mid(f, q, 1) = " "
            q = q + 1
        Loop
        If Mid(f, q, 1) <> "\" Then Return False
        u.Kind = 2
        u.Size = q - p + 1
        u.EndAt = q + 1
        Return True
    End If
    u.Plus = (c = "+")
    If u.Plus Then q = p + 1
    u.Star = False
    u.Dollar = False
    u.Before = 0
    If Mid(f, q, 3) = "**$" Then
        u.Star = True
        u.Dollar = True
        u.Before = 3
    ElseIf Mid(f, q, 2) = "**" Then
        u.Star = True
        u.Before = 2
    ElseIf Mid(f, q, 2) = "$$" Then
        u.Dollar = True
        u.Before = 2
    ElseIf Mid(f, q, 1) <> "#" AndAlso Mid(f, q, 2) <> ".#" Then
        Return False
    End If
    q = q + u.Before
    u.After = 0
    u.HasPoint = False
    u.Comma = False
    c = Mid(f, q, 1)
    Do While c = "#" OrElse c = "." OrElse c = ","
        nx = Mid(f, q + 1, 1)
        If c = "." Then
            If u.HasPoint Then Exit Do
            u.HasPoint = True
        ElseIf c = "," Then
            If u.HasPoint OrElse (nx <> "#" AndAlso nx <> "," AndAlso nx <> ".") Then Exit Do
            u.Comma = True
            u.Before = u.Before + 1
        ElseIf u.HasPoint Then
            u.After = u.After + 1
        Else
            u.Before = u.Before + 1
        End If
        q = q + 1
        c = Mid(f, q, 1)
    Loop
    u.Carets = 0
    If Mid(f, q, 5) = "^^^^^" Then
        u.Carets = 5
    ElseIf Mid(f, q, 4) = "^^^^" Then
        u.Carets = 4
    End If
    q = q + u.Carets
    c = Mid(f, q, 1)
    u.Trail = 0
    If c = "-" Then
        u.Trail = 2
    ElseIf c = "+" AndAlso Not u.Plus Then
        u.Trail = 1
    End If
    If u.Trail > 0 Then q = q + 1
    u.Kind = 1
    u.EndAt = q
    Return True
End Function

' __QbUsingScan collects the literal text from u.At up to the next field in
' u.Lit (_ makes the next character literal) and parses that field. With
' wrap, the end of the format wraps to its start once; u.Kind stays 0 when
' the format has no field.
Private Sub __QbUsingScan(u As __QbUsing, wrap As Boolean)
    Dim p As Integer = u.At
    Dim c As String
    Dim wrapped As Boolean = False
    u.Lit = ""
    u.Kind = 0
    u.Ready = True
    Do While u.Kind = 0
        If p > Len(u.Fmt) Then
            If Not wrap OrElse wrapped Then Exit Sub
            wrapped = True
            p = 1
        ElseIf Not __QbUsingField(u, p) Then
            c = Mid(u.Fmt, p, 1)
            If c = "_" AndAlso p < Len(u.Fmt) Then
                p = p + 1
                c = Mid(u.Fmt, p, 1)
            End If
            u.Lit = u.Lit & c
            p = p + 1
        End If
    Loop
End Sub

' __QbUsingErr finds the field for the next value (kind 1 number, 2 string)
' and returns the error that value raises: 5 when the format has no field or
' a numeric field has more than 24 positions, 13 when the kinds differ, 0
' otherwise. Lowering raises it at the PRINT USING statement (CR-E1).
Private Function __QbUsingErr(u As __QbUsing, kind As Integer) As Integer
    If Not u.Ready Then __QbUsingScan u, True
    If u.Kind = 0 Then Return 5
    If u.Kind <> kind Then Return 13
    If kind = 1 AndAlso u.Before + u.After > 24 Then Return 5
    Return 0
End Function

' __QbUsingNum returns the literal text before the next field and v in that
' numeric field; __QbUsingErr has checked the field.
Private Function __QbUsingNum(u As __QbUsing, v As Double) As String
    If Not u.Ready Then __QbUsingScan u, True
    u.Ready = False
    u.At = u.EndAt
    Return u.Lit & __QbUsingFormat(u, v)
End Function

' __QbUsingStr returns the literal text before the next field and v in that
' string field: its first character, a fixed width, or all of v.
Private Function __QbUsingStr(u As __QbUsing, v As String) As String
    If Not u.Ready Then __QbUsingScan u, True
    u.Ready = False
    u.At = u.EndAt
    If u.Size < 0 Then Return u.Lit & v
    Return u.Lit & Left(v & Space(u.Size), u.Size)
End Function

' __QbUsingEnd returns the literal text after the last field up to the next
' field or the end of the format, without wrapping.
Private Function __QbUsingEnd(u As __QbUsing) As String
    __QbUsingScan u, False
    Return u.Lit
End Function

' __QbUsingFormat is v in the numeric field of u (CR-E2): rounded half away
' from zero on the Double scaled by 10 ^ After, with the sign (leading, + or
' trailing), $, thousands commas, * or space fill, a 0 before the point when
' there is room, and % before a value that does not fit. Exponent fields go
' to __QbUsingExp.
Private Function __QbUsingFormat(u As __QbUsing, v As Double) As String
    Dim neg As Boolean = v < 0
    Dim a As Double = Abs(v)
    Dim w As Integer = u.Before
    Dim sg As String = ""
    Dim tail As String = ""
    Dim scale As Double = 1
    Dim t As Double
    Dim r As Double
    Dim ds As String
    Dim ip As String
    Dim fp As String = ""
    Dim grouped As String = ""
    Dim body As String
    Dim pt As String = ""
    Dim i As Integer
    If a - a <> 0 Then Return "%" & Str(v)
    If u.Plus Then w = w + 1
    If u.Trail = 1 Then
        tail = "+"
        If neg Then tail = "-"
    ElseIf u.Trail = 2 Then
        tail = " "
        If neg Then tail = "-"
    ElseIf u.Plus Then
        sg = "+"
        If neg Then sg = "-"
    ElseIf neg Then
        sg = "-"
    End If
    If u.Carets > 0 Then Return __QbUsingExp(u, a, sg, tail, w)
    For i = 1 To u.After
        scale = scale * 10
    Next
    t = a * scale
    If t - t <> 0 Then Return "%" & Str(v)
    r = Int(t)
    If t - r >= 0.5 Then r = r + 1
    ds = __QbWhole(r)
    If u.After > 0 Then
        If Len(ds) <= u.After Then ds = String(u.After + 1 - Len(ds), "0") & ds
        ip = Left(ds, Len(ds) - u.After)
        fp = Right(ds, u.After)
    Else
        ip = ds
    End If
    If u.HasPoint Then pt = "."
    If ip = "0" Then ip = ""
    If u.Comma Then
        i = Len(ip)
        Do While i > 3
            grouped = "," & Mid(ip, i - 2, 3) & grouped
            i = i - 3
        Loop
        ip = Left(ip, i) & grouped
    End If
    body = sg
    If u.Dollar Then body = body & "$"
    If ip = "" AndAlso Len(body) < w Then ip = "0"
    body = body & ip
    If Len(body) > w Then Return "%" & body & pt & fp & tail
    If u.Star Then
        body = String(w - Len(body), "*") & body
    Else
        body = Space(w - Len(body)) & body
    End If
    Return body & pt & fp & tail
End Function

' __QbUsingExp is a (>= 0) in the exponent field of u: the first position
' holds the sign unless the field has a + or a trailing sign, the other
' positions before the point and the After positions hold digits, and the
' exponent has Carets - 2 digits. ** and $$ only count as positions here.
Private Function __QbUsingExp(u As __QbUsing, a As Double, sg As String, tail As String, w As Integer) As String
    Dim m As Integer = u.Before
    Dim sig As Integer
    Dim e As Integer = 0
    Dim d As String = "0"
    Dim body As String
    Dim ex As String
    If Not u.Plus AndAlso u.Trail = 0 AndAlso m > 0 Then m = m - 1
    sig = m + u.After
    If sig < 1 Then sig = 1
    If a > 0 Then
        d = __QbSci(a, sig, e)
        e = e - m + 1
    End If
    d = Left(d & String(sig, "0"), sig)
    body = sg & Left(d, m)
    If Len(body) < w Then body = Space(w - Len(body)) & body
    If u.HasPoint Then body = body & "."
    body = body & Mid(d, m + 1, u.After) & "E"
    If e < 0 Then
        body = body & "-"
    Else
        body = body & "+"
    End If
    ex = Str(Abs(e))
    If Len(ex) < u.Carets - 2 Then ex = String(u.Carets - 2 - Len(ex), "0") & ex
    If Len(sg) + m > w OrElse Len(ex) > u.Carets - 2 Then Return "%" & body & ex & tail
    Return body & ex & tail
End Function
```

Notes for the implementer:
- `TestModulesCompile` needs zero diagnostics, so the code avoids all four warnings:
  - every local is used, so no WB3001;
  - every Function ends with `Return`, so no WB3003;
  - Double becomes Integer only through `CInt`, so no WB3101;
  - the only ByRef argument is a local, so no WB3204.
- Sub calls use the paren-less form (`__QbUsingScan u, True`), as `cls_byref_fields.bas` does.
- No local is named after a builtin (`Sgn`, `Exp`, `Int`, `Fix`), which is why the sign text is `sg`.
- `Mid` never gets a start below 1. A start past the end returns `""` (`rt_str_mid2`, `rtlib_test.go:254`).
- `String(n, "0")` and `Space(n)` never get a negative n.

- [ ] **Step 6: Rewrite `qbNumText`, add `printUsing` and hook it into `print`**

File: `internal/wasbas/lower/qb_numtext.go`
```go
package lower

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// qbNumText is the text of a number that a QB PRINT or WRITE item shows,
// without the sign space and without the trailing space (CR-C8). A Single or
// Double goes through the qb prelude's __QbNum: QBasic's number text with 7
// (Single) or 16 (Double) significant digits, no 0 before the point and the
// E or D form (CR-E3). Whole-number kinds keep their decimal text.
func (fs *fnState) qbNumText(v *ir.Value, t types.Type) *ir.Value {
	var digits int64
	switch t.Kind() {
	case types.Single:
		digits = 7
	case types.Double:
		digits = 16
	default:
		return fs.toStr(v, t)
	}
	x := fs.convert(v, t, types.TDouble)
	return fs.callFunc(fs.l.preludeFunc("qb", "__QbNum"), x, fs.i32(digits))
}
```

File: `internal/wasbas/lower/qb_using.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// The value kinds that __QbUsingErr compares with the kind of the next field.
const (
	usingNumber = 1
	usingString = 2
)

// printUsing lowers PRINT USING (Part 0 §4.6 and §9, CR-E1). The qb prelude
// formats: u = __QbUsingStart(format); for each value, __QbUsingErr(u, kind)
// finds the next field and returns the error the value raises (5: no field or
// more than 24 positions, 13: a string for a numeric field or a number for a
// string field), which is raised here so that it reports the user's
// statement; then __QbUsingNum or __QbUsingStr returns the literal text
// before the field and the field. __QbUsingEnd returns the literal text up to
// the next field. ';' and ',' only separate the values, and a trailing one
// suppresses the newline. All text goes out through printStr (P4b §7.2).
// PRINT # USING is J2's.
func (fs *fnState) printUsing(s *ast.PrintStmt) {
	if s.File != nil {
		panic(internalf("file output is not lowered"))
	}
	fv, ft := fs.exprT(s.Using)
	u := fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingStart"), fs.convert(fv, ft, types.TString))
	newline := true
	for _, item := range s.Items {
		v, t := fs.exprT(item.Value)
		kind := int64(usingNumber)
		if isStrKind(t) {
			kind = usingString
		}
		fs.raiseIfNonZero(fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingErr"), u, fs.i32(kind)))
		if kind == usingString {
			fs.printStr(s, fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingStr"), u, fs.convert(v, t, types.TString)))
		} else {
			fs.printStr(s, fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingNum"), u, fs.convert(v, t, types.TDouble)))
		}
		newline = item.Sep == 0
	}
	fs.printStr(s, fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingEnd"), u))
	if newline {
		fs.printStr(s, fs.strConst("\n"))
	}
}
```

Notes:
- `exprT` applies sema's conversion of the format to String (`sema/qb_stmts.go:197-204`); `convert` also turns a fixed-length string into a String.
- A Boolean or enum item goes to a numeric field as its Integer value (`convert`, `lower/expr.go:300-305`).
- The parser gives every item a value (`parser/qb_stmt.go:384-409`).

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
	if s.Using != nil {
		panic(internalf("PRINT USING is not lowered"))
	}
```
New:
```go
	if s.Using != nil {
		fs.printUsing(s) // PRINT USING: qb_using.go
		return
	}
```

- [ ] **Step 7: Write the new number text into the three QB `.out` files it changes (CR-C8)**

Every other `qb_*` `.out` keeps its text. Those programs print whole numbers, CLNG/CINT values, integer kinds or strings: C2's other `qb_int_*`, all of C3 except `qb_write`, all of C4, and all of D2. A search of the `qb_*.out` files for a digit, a point and a digit finds only these three files plus `qb_data_raw.out` (`-3.5`) and `qb_def_fn.out` (`2.25`), whose text does not change.

File: `internal/wasbas/testdata/conformance/qb_int_suffixes.out`
```
 32767  100000  7 |
 .3333333 |
 .3333333333333333 |
text 4 |
-32768  2147483647 |
```
- Line 2: `c! = 1 / 3` is 0.3333333432674408. Rounded to 7 digits that is `3333333`; n = 7, e = −1, and 7 ≤ 7, so it prints `.3333333`.
- Line 3: `1 / 3#` has 16 digits and stays plain: `.3333333333333333`.

File: `internal/wasbas/testdata/conformance/qb_int_single.out`
```
 2.5  .125 |
 .3333333 |
 .3333333333333333 |
 1.414214 |
 3.141593  3.14159265 |
 3 |
```
- `1 / 8` prints `.125`.
- `2 ^ 0.5` is the Single 1.4142135381698608. Its 8th digit is 5 followed by 38…, so it rounds up to `1.414214`.
- `x = 3.14159265` is the Single 3.1415927410125732, so `3.141593`.
- `y#` keeps `3.14159265` (9 digits ≤ 16).

File: `internal/wasbas/testdata/conformance/qb_write.out`
```
5,-2.5,"hi"

"x",.25,5000
```
- `1 / 4` prints `.25`.
- Lines 1 and 2 are unchanged.

- [ ] **Step 8: Run the tests and see them pass**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/(qb_|num_small_)' -count=1
```
Expected: `ok  aurago/internal/wasbas/conformance`.
- All 44 `qb_` cases pass: the 37 from C and D plus these 7.
- They run at L0, L1, L2 with the chaos seeds and at L2-release, and build for the three profiles.
- The `num_small_` cases are unchanged (modern files never call `qbNumText`).

```bash
go test ./internal/wasbas/conformance -run '(?i)(TestCorpusLint|TestCorpusCounts|TestCorpusCoverage)' -count=1
```
Expected: `ok  aurago/internal/wasbas/conformance`. The corpus now has 353 cases outside `qbc_`, still against B0's minimum of 300; E2 raises it.

```bash
go test ./internal/wasbas/prelude/ -count=1
```
Expected: `ok  aurago/internal/wasbas/prelude`.
- `TestModulesCompile` compiles `uses["qb"]`, which includes the grown `qb.bas`, with no diagnostics.
- `PreludeNames` stays the same: `__QbUsing` is not Public.

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestCheckProject)' -count=1
```
Expected: `ok  aurago/internal/wasbas/sema`. The QB project checks include `qb.bas` with no diagnostics.

- [ ] **Step 9: Regenerate the `qb_small`, `qb_gosub` and `qb_onerror` goldens (`-update`) and review them**

```bash
go test ./internal/wasbas/lower/ -run '(?i)(TestIRGoldens)/(qb_small|qb_gosub|qb_onerror)' -count=1
```
Expected: FAIL in all three subtests with a golden mismatch. Every QB program now lowers the new `qb.bas` code.

```bash
go test ./internal/wasbas/lower/ -run '(?i)(TestIRGoldens)/(qb_small|qb_gosub|qb_onerror)' -count=1 -update
git diff --stat -- internal/wasbas/testdata/ir
```
Expected: `ok  aurago/internal/wasbas/lower`. The stat lists exactly:
- `qb_small.l0.ir` and `qb_small.l1.ir`;
- `qb_gosub.l0.ir` and `qb_gosub.l1.ir`;
- `qb_onerror.l0.ir` and `qb_onerror.l1.ir`.

Review checklist. Open the diff of each file and confirm every point. Stop and report if any point fails.
1. **`qb_small` and `qb_onerror`: `$main` is unchanged.** Its blocks and instructions match the old file. Only `string #`, `stmt #`, `file` and `import` numbers may differ.
   - `qb_small` prints a Short, a comparison (a Short) and a fixed string.
   - `qb_onerror` prints strings.
   - Neither calls `__QbNum`.
2. **`qb_gosub`: `$main` changes only at `PRINT n; "|"`.**
   - The Single `n` is widened to f64 and passed with the i32 constant 7 to `call @@qb.__QbNum`.
   - Its result goes to `@$rt_str_print_num` and `wb.print_str` as before.
   - `call.host wb.fmt_f32` is gone, and so is the `wb.fmt_f32` import, so the import numbers shift.
   - `@$qb_gosub_push` and the other C3 functions are unchanged.
3. **New `@@qb` functions (kind=user) after `@@qb.__QbCp`, in this order:**
   - `__QbSci`, `__QbNum(f64, i32) -> (ref $str)`, `__QbWhole(f64) -> (ref $str)`;
   - `__QbUsingStart`, `__QbUsingField`, `__QbUsingScan`, `__QbUsingErr`;
   - `__QbUsingNum`, `__QbUsingStr`, `__QbUsingEnd`, `__QbUsingFormat`, `__QbUsingExp`.
4. **The class `__QbUsing`:**
   - its heap type with 16 fields;
   - any construction function that class lowering emits for a class without members.
5. **New supporting entries:**
   - the imports `wb.fmt_f64` (`Str` of a Double) and `wb.parse_f64` (`Val`);
   - the rtlib functions the new code uses, such as `$rt_str_mid2`, `$rt_str_left`, `$rt_str_right`, `$rt_str_space` and `$rt_str_asc`;
   - new string constants (`"E"`, `"**$"`, `"^^^^^"`, `"%"` and others);
   - `stmt` entries in `@prelude/qb.bas`.
6. **C4's eight `@@qb` functions are unchanged.**
7. **L1.** Each `.l1.ir` has the same function set in optimized form, and the `$main` points above hold there too.

```bash
go test ./internal/wasbas/lower/ -count=1
```
Expected: `ok  aurago/internal/wasbas/lower`. This checks every golden without `-update`: the modern goldens are unchanged, and the three regenerated ones match.

- [ ] **Step 10: Format check, broken tests and commit**

```bash
gofmt -l internal/wasbas/lower
```
Expected: no output.

**Tests this task breaks:**
- `TestConformance/cases/qb_int_suffixes`, `/qb_int_single` and `/qb_write` break on the new number text (CR-C8). Step 7 rewrites their `.out` files.
- `TestIRGoldens/qb_small`, `/qb_gosub` and `/qb_onerror` break because `qb.bas` grew and `qb_gosub` prints a Single. Step 9 regenerates them.
- The Node conformance run reads the same `.out` files. E2's closing `npm run test:wasbas` runs it.
- Nothing else breaks:
  - modern programs never include `qb`;
  - `builtins.All`, the keywords, the topics, `diag.Catalog` and the handbook sources do not change, so the handbook hash and the expected-name set stay the same and there is no `--html-only` run (P4b-23).

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): PRINT USING and QBasic number text in QB files (P4b E1)" -- internal/wasbas/prelude/qb.bas internal/wasbas/lower/qb_numtext.go internal/wasbas/lower/qb_using.go internal/wasbas/lower/stmt.go internal/wasbas/testdata/conformance/qb_using_digits.bas internal/wasbas/testdata/conformance/qb_using_digits.out internal/wasbas/testdata/conformance/qb_using_signs.bas internal/wasbas/testdata/conformance/qb_using_signs.out internal/wasbas/testdata/conformance/qb_using_fill.bas internal/wasbas/testdata/conformance/qb_using_fill.out internal/wasbas/testdata/conformance/qb_using_exp.bas internal/wasbas/testdata/conformance/qb_using_exp.out internal/wasbas/testdata/conformance/qb_using_strings.bas internal/wasbas/testdata/conformance/qb_using_strings.out internal/wasbas/testdata/conformance/qb_using_errors.bas internal/wasbas/testdata/conformance/qb_using_errors.out internal/wasbas/testdata/conformance/qb_numtext.bas internal/wasbas/testdata/conformance/qb_numtext.out internal/wasbas/testdata/conformance/qb_int_suffixes.out internal/wasbas/testdata/conformance/qb_int_single.out internal/wasbas/testdata/conformance/qb_write.out internal/wasbas/testdata/ir/qb_small.l0.ir internal/wasbas/testdata/ir/qb_small.l1.ir internal/wasbas/testdata/ir/qb_gosub.l0.ir internal/wasbas/testdata/ir/qb_gosub.l1.ir internal/wasbas/testdata/ir/qb_onerror.l0.ir internal/wasbas/testdata/ir/qb_onerror.l1.ir
```
Expected:
- `detect-changes` lists `qbNumText` and `print` as modified and `printUsing` as new, in `lower/`. A partial or UNKNOWN result for WasBas is expected; note it in the report. If the result is `truncated`, re-run it.
- The commit holds exactly these 27 paths.

### Task E2: QB STR$ and the qbc_ text corpus

Batch 6, after E1. The maker-agent writes and the test-agent runs the commands. Steps 1–7 add QBasic's `STR$` (the coordinator's decision on CR-E4). Steps 8–12 add the `qbc_` text corpus and the P4b corpus minimums, and close batch 6.

**Correction to the brief.** The IR goldens that change are not only the ones whose program uses STR$. The `qb` prelude module is emitted whole into every program that has a QB file: today each of the six `testdata/ir/qb_*.ir` goldens holds all 21 `@@qb.` functions, at L0 and at L1. So all six goldens gain the six new procedures. `qb_onerror` also changes its `$main`.

**Files:**
- Create: `internal/wasbas/testdata/conformance/qb_str.bas`, `qb_str.out` (pins the QB STR$ text)
- Create: in `internal/wasbas/testdata/conformance/`, 16 programs with `.bas` + `.out`, plus `qbc_guess_number.in`:
  - `qbc_guess_number`, `qbc_temperature`, `qbc_sales_report`, `qbc_high_scores`
  - `qbc_primes`, `qbc_roman`, `qbc_calendar`, `qbc_hangman`
  - `qbc_tictactoe`, `qbc_life`, `qbc_vending`, `qbc_accounts`
  - `qbc_word_stats`, `qbc_collatz`, `qbc_safe_divide`, `qbc_rain_chart`
- Modify: `internal/wasbas/prelude/qb.bas`:
  - the header line;
  - `__QbStr`, `__QbStrI`, `__QbStrL`, `__QbStrS`, `__QbStrD` and `__QbStrB` after `__QbUsingExp`.
- Modify: `internal/wasbas/builtins/qb.go` (`attachQBLists` gets the `Str` QB list)
- Modify: `internal/wasbas/builtins/builtins_test.go` (`TestQBLists` pins)
- Modify: `internal/wasbas/conformance/coverage_test.go` (`TestCorpusCounts`: `qb_` ≥ 40, `qbc_` ≥ 15, ≥ 350 cases outside `qbc_`)
- Modify (regenerated): in `internal/wasbas/testdata/ir/`, `qb_small.l0.ir`, `qb_small.l1.ir`, `qb_gosub.l0.ir`, `qb_gosub.l1.ir`, `qb_onerror.l0.ir`, `qb_onerror.l1.ir`
- Modify (only if listed in Step 7): files under `ui/wasbas-manual/`
- Test: `go test ./internal/wasbas/builtins/`, `prelude` `TestModulesCompile`, the conformance subset, lint/counts/coverage, `lower` `TestIRGoldens`, manual `TestFresh`/`TestCoverage`, `go test ./internal/wasbas/...`, `npm run test:wasbas`

**Minimal tests:**
- one conformance program, `qb_str`: ` 5`, `-5`, ` 0`, ` .5`, ` 1E+08` (Single) and the 16-digit Double forms;
- the `TestQBLists` pin;
- 16 `qbc_` programs (§12 asks for at least 15);
- the `TestCorpusCounts` P4b minimums.

`TestModulesCompile` already compiles `qb.bas` with zero diagnostics, so it covers the new prelude code.

**Tests this task breaks:**
- `TestQBLists`: `Str` gains a QB list. Updated in Step 2.
- `TestIRGoldens/qb_small`, `/qb_gosub` and `/qb_onerror`, at L0 and L1: the qb module grows by six procedures, and `qb_onerror`'s `$main` now calls `__QbStrI` for `STR$(q%)` and `STR$(ERL)`. Regenerated in Step 6.
- Nothing else. D's `qb_onerror_*` programs, `testdata/ir/qb_onerror.bas`, `testdata/l2/chaos_onerror.bas` and `resume/onerror_test.go` only use `LTRIM$(STR$(<whole number>))`. `LTRIM$` removes the new leading space, and none of those values is negative, so their outputs do not change (Step 1 confirms).

- [ ] **Step 1: QB STR$: impact and the programs that already use STR$ (read-only)**

Run one impact call per symbol this task edits.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "attachQBLists" --direction upstream --repo .
```

Expected: a risk verdict. HIGH or CRITICAL: stop and report. UNKNOWN: confirm with the `git grep` below.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestQBLists" --direction upstream --repo .
```

Expected: LOW or UNKNOWN (a test function has no callers).

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestCorpusCounts" --direction upstream --repo .
```

Expected: LOW or UNKNOWN.

```bash
git grep -n -e attachQBLists -e TestQBLists -e TestCorpusCounts -- internal/wasbas
```

Expected:
- `builtins/builtins.go:85: attachQBLists(all)`, the only caller;
- the definition and its comment in `builtins/qb.go`;
- `builtins/builtins_test.go` (comment and func of TestQBLists);
- `conformance/coverage_test.go` (comment and func of TestCorpusCounts).

Nothing else.

```bash
git grep -n -i -F 'str$(' -- internal/wasbas/testdata internal/wasbas/resume
```

Expected:
- Every match in a QB file has the form `LTRIM$(STR$(<whole number>))`. The QB files are:
  - `testdata/conformance/qb_onerror_*.bas`;
  - `testdata/ir/qb_onerror.bas`;
  - `testdata/l2/chaos_onerror.bas`;
  - the program text in `resume/onerror_test.go`.
- The only bare call is `testdata/conformance/fmt_str_no_space.bas:8: Print Str$(9)`. That is a modern file and keeps the modern binding.

So no existing `.out`, chaos comparison or `TestOnErrorUnderTry` want-string changes.

- [ ] **Step 2: Write the failing tests (qb_str and the TestQBLists pins)**

File: `internal/wasbas/testdata/conformance/qb_str.bas`
```basic
'$DIALECT: QB
' qb_str: STR$ gives a space or a minus sign, then QBasic's number text: whole numbers, SINGLE 7 digits, DOUBLE 16
PRINT "[" + STR$(5) + "][" + STR$(-5) + "][" + STR$(0) + "]"
x! = 0.5
PRINT "[" + STR$(x!) + "][" + STR$(-x!) + "]"
y! = 1E+08
PRINT "[" + STR$(y!) + "][" + STR$(-y!) + "][" + STR$(2 / 3) + "]"
d# = 2# / 3
PRINT "[" + STR$(d#) + "][" + STR$(-d#) + "][" + STR$(1D+20) + "]"
n& = 100000
PRINT "Score:" + STR$(n&) + " Lives:" + STR$(3)
PRINT LEN(STR$(7)); LTRIM$(STR$(-7)); "|"
```

File: `internal/wasbas/testdata/conformance/qb_str.out`
```text
[ 5][-5][ 0]
[ .5][-.5]
[ 1E+08][-1E+08][ .6666667]
[ .6666666666666666][-.6666666666666666][ 1D+20]
Score: 100000 Lives: 3
 2 -7|
```

How the output follows:
- `5`, `-5` and `0` are Short and bind `__QbStrI`.
- `x!`, `y!` and `2 / 3` are Single and use 7 digits. `1E+08` has e = 8 ≥ 7, so it prints in E form, as in `qb_numtext`.
- `d#` and `1D+20` are Double and use 16 digits (`qb_numtext` line 2 shows the same `.6666666666666666`).
- `n&` is Integer.
- `LEN` returns Integer 2. PRINT shows it as ` 2 `, and `LTRIM$` drops the space of `STR$(-7)`'s sign position.

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
	if got, want := strings.Join(names, " "), "Chr Asc String CInt CLng Sqr Sin Cos Tan Atn Exp Log Rnd Randomize Input Sleep Cls Locate Color"; got != want {
```
New:
```go
	if got, want := strings.Join(names, " "), "Str Chr Asc String CInt CLng Sqr Sin Cos Tan Atn Exp Log Rnd Randomize Input Sleep Cls Locate Color"; got != want {
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
		"Cls": "qb.__QbCls", "Locate": "qb.__QbLocate", "Color": "qb.__QbColor",
	} {
```
New:
```go
		"Cls": "qb.__QbCls", "Locate": "qb.__QbLocate", "Color": "qb.__QbColor",
		"Str": "qb.__QbStrI qb.__QbStrL qb.__QbStrS qb.__QbStrD qb.__QbStrB",
	} {
```

(`Str` comes before `Chr` in `builtins.All` because `strings.go` declares it at line 29 and `Chr` at line 37.)

- [ ] **Step 3: Run the new tests and see them fail**

```bash
go test ./internal/wasbas/builtins/ -run TestQBLists -count=1
```

Expected: FAIL with two errors:
- `entries with a QB list = Chr Asc String ... Color, want Str Chr Asc String ... Color`;
- `Str QB targets = "", want "qb.__QbStrI qb.__QbStrL qb.__QbStrS qb.__QbStrD qb.__QbStrB"`.

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_str$' -count=1
```

Expected: FAIL in every run with a stdout mismatch. The modern `Str` prints `[5][-5][0]` and `[0.5][-0.5]`.

- [ ] **Step 4: Implement QB STR$ (qb.bas and the Str QB list)**

Edit: `internal/wasbas/prelude/qb.bas`
Old:
```basic
' LOCATE, SLEEP, INPUT$ and STRING$ in QB files to these procedures
```
New:
```basic
' LOCATE, SLEEP, INPUT$, STRING$ and STR$ in QB files to these procedures
```

Edit: `internal/wasbas/prelude/qb.bas`
Old:
```basic
    If Len(sg) + m > w OrElse Len(ex) > u.Carets - 2 Then Return "%" & body & ex & tail
    Return body & ex & tail
End Function
```
New:
```basic
    If Len(sg) + m > w OrElse Len(ex) > u.Carets - 2 Then Return "%" & body & ex & tail
    Return body & ex & tail
End Function

' __QbStr is STR$ of a Single (digits 7) or a Double (digits 16) in a QB file
' (P4b E2): a space for a value that is not negative, else a minus sign, then
' the QB number text of the absolute value.
Private Function __QbStr(x As Double, digits As Integer) As String
    If x < 0 Then Return "-" & __QbNum(-x, digits)
    Return " " & __QbNum(x, digits)
End Function

' STR$ in QB files binds by argument type to one of these procedures (the Str
' QB list of builtins). Whole numbers keep all their digits after the sign
' position.
Private Function __QbStrI(x As Integer) As String
    If x < 0 Then Return Str(x)
    Return " " & Str(x)
End Function

Private Function __QbStrL(x As Long) As String
    If x < 0 Then Return Str(x)
    Return " " & Str(x)
End Function

Private Function __QbStrS(x As Single) As String
    Return __QbStr(x, 7)
End Function

Private Function __QbStrD(x As Double) As String
    Return __QbStr(x, 16)
End Function

' A Boolean shows as -1 or 0, the values of a QB comparison.
Private Function __QbStrB(b As Boolean) As String
    If b Then Return "-1"
    Return " 0"
End Function
```

Notes:
- `qb.bas` is a prelude file and therefore modern, so the `Str` calls inside it bind the modern overloads. There is no recursion.
- `__QbNum` already returns `Str(x)` for 0, NaN and infinities. The minus zero of a Single negation reaches the "not negative" branch, and `Str` prints it as `0` (`fmt_double_special`), so the result is ` 0`.
- Each overload needs its own procedure name, because `preludeProc` finds a procedure by its folded name.

Edit: `internal/wasbas/builtins/qb.go`
Old:
```go
//   - the qb prelude procedures for String, Input, Sleep, Cls, Locate and
//     Color (P4b-18).
```
New:
```go
//   - the qb prelude procedures for String, Input, Sleep, Cls, Locate and
//     Color (P4b-18), and for Str (QBasic's sign space, P4b E2).
```

Edit: `internal/wasbas/builtins/qb.go`
Old:
```go
	byName["Asc"].QB = []Overload{withStmt(ov(BindRtlib, "rt_qb_asc", tI, arg("s", tStr)))}
```
New:
```go
	byName["Asc"].QB = []Overload{withStmt(ov(BindRtlib, "rt_qb_asc", tI, arg("s", tStr)))}
	byName["Str"].QB = []Overload{
		ov(BindPrelude, "qb.__QbStrI", tStr, arg("x", tI)),
		ov(BindPrelude, "qb.__QbStrL", tStr, arg("x", tL)),
		ov(BindPrelude, "qb.__QbStrS", tStr, arg("x", tS)),
		ov(BindPrelude, "qb.__QbStrD", tStr, arg("x", tD)),
		ov(BindPrelude, "qb.__QbStrB", tStr, arg("x", tB)),
	}
```

The list has the same shape as the modern `Str` overloads (`strings.go:29-34`), so overload resolution behaves the same:
- Short, Byte and the other small kinds widen to the Integer overload through the §6.6 tie-break;
- a Single or Double matches exactly.

The alias `Str$` names the same registry entry, so it gets the list too.

- [ ] **Step 5: Run the STR$ tests and see them pass**

```bash
go test ./internal/wasbas/builtins/ -count=1
go test ./internal/wasbas/prelude/ -run TestModulesCompile -count=1
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_' -count=1
gofmt -l internal/wasbas/builtins
```

Expected:
- `ok` for the three test commands. The conformance run covers `qb_str` and every other `qb_` program, D's ten `qb_onerror_*` programs among them, with their `.out` files unchanged.
- `gofmt -l` prints nothing.

- [ ] **Step 6: Regenerate the qb_ IR goldens (-update) and review them**

```bash
go test ./internal/wasbas/lower -run TestIRGoldens -count=1
```

Expected: FAIL in `TestIRGoldens/qb_gosub`, `/qb_onerror` and `/qb_small`, each with `… differs at line N (review, then run with -update)`. Every other IR golden passes.

```bash
go test ./internal/wasbas/lower -run TestIRGoldens -count=1 -update
git diff --stat -- internal/wasbas/testdata/ir
```

Expected: `ok`. The diff stat lists exactly these files, with additions only, apart from `qb_onerror`'s `$main`:
- `qb_small.l0.ir`, `qb_small.l1.ir`
- `qb_gosub.l0.ir`, `qb_gosub.l1.ir`
- `qb_onerror.l0.ir`, `qb_onerror.l1.ir`

Review checklist (`git diff -- internal/wasbas/testdata/ir`):
1. Each of the six files gains these six functions after `func @@qb.__QbUsingExp`, with no other change to any `@@qb.` function:
   - `func @@qb.__QbStr(f64, i32) -> (ref $str)`
   - `@@qb.__QbStrI(i32)`
   - `@@qb.__QbStrL(i64)`
   - `@@qb.__QbStrS(f32)`
   - `@@qb.__QbStrD(f64)`
   - `@@qb.__QbStrB(i32)`
2. The rtlib functions those bodies call may be appended near the end of the file. For example, `func @$rt_str_i64` appears where the program did not use it before. Nothing else is appended.
3. In `qb_onerror.l0.ir` and `qb_onerror.l1.ir`, only `$main` changes besides points 1 and 2. Its two calls `call @$rt_str_i32(...)` (for `STR$(q%)` and `STR$(ERL)`) become `call @@qb.__QbStrI(...)`, and value numbers after them in `$main` may shift. `@@exceptions.__RuntimeText` keeps its own `rt_str_i32` call.
4. No modern golden (any file not named `qb_*`) appears in the diff.

```bash
go test ./internal/wasbas/lower -run TestIRGoldens -count=1
```

Expected: `ok`. The test also confirms that L0 and L1 print the same output.

- [ ] **Step 7: Handbook freshness (P4b-23)**

`builtins.All` changed, so rule P4b-23 applies.

```bash
node scripts/wasbas-manual/build.mjs --html-only
git status --porcelain -- ui/wasbas-manual
go test ./internal/wasbas/manual -run '(?i)(TestFresh|TestCoverage)' -count=1
```

Expected:
- The build exits 0.
- `git status` (read-only) most likely prints nothing. The source hash covers the reference JSON, and `reference.signatures` lists only the modern `Overloads`, not QB lists, so the hash stays the same. If it does list files, add exactly those paths to the commit in Step 12.
- The manual tests print `ok`. `manual.json` still says `"coverage": "partial"`, so a stale PDF is only a warning.

- [ ] **Step 8: TestCorpusCounts gets the P4b minimums (test first)**

Edit: `internal/wasbas/conformance/coverage_test.go`
Old:
```go
// TestCorpusCounts enforces the per-prefix minimums of P1 Part 0 section 13,
// the P4a group minimums and the P4a corpus size (P4a Part 0 section 2, exit
// criterion 2: >= 300 programs).
```
New:
```go
// TestCorpusCounts enforces the per-prefix minimums of P1 Part 0 section 13,
// the P4a group minimums, the P4b groups qb_ (>= 40) and qbc_ (>= 15) and the
// P4b corpus size: >= 350 programs outside qbc_ (P4b Part 0 section 11).
```

Edit: `internal/wasbas/conformance/coverage_test.go`
Old:
```go
		{[]string{"exc_"}, 22},
	}
```
New:
```go
		{[]string{"exc_"}, 22},
		{[]string{"qb_"}, 40},
		{[]string{"qbc_"}, 15},
	}
```

Edit: `internal/wasbas/conformance/coverage_test.go`
Old:
```go
	if n := len(cases) - count["qbc_"]; n < 300 {
		t.Errorf("corpus has %d cases outside qbc_, need >= 300", n)
	}
```
New:
```go
	if n := len(cases) - count["qbc_"]; n < 350 {
		t.Errorf("corpus has %d cases outside qbc_, need >= 350", n)
	}
```

```bash
go test ./internal/wasbas/conformance -run '(?i)(TestCorpusLint|TestCorpusCounts|TestCorpusCoverage)' -count=1
```

Expected: FAIL with exactly one error: `qbc_: 0 cases, need >= 15`. The `qb_` group has 45 cases (44 after E1, plus `qb_str`), and there are 354 cases outside `qbc_`.

- [ ] **Step 9: Write the 16 qbc_ programs**

Rules for this step:
- Every File block is the whole file and ends with one LF after its last line.
- No line has trailing spaces; each `.out` line ends in text, never in a PRINT number's trailing space.
- The `.bas` files contain literal backslashes (`\` integer division, `"\ \"` and `"\        \"` string fields). Write them unchanged; none of them is an escape.
- `qbc_rain_chart.out` holds U+2588 FULL BLOCK characters (UTF-8 `E2 96 88`), the CP437 character 219 of `STRING$(n, 219)`.

The programs are original and in classic style: line numbers, DEFINT, GOSUB, DATA, PRINT USING, STR$. Every value is exact or far from a rounding boundary.

File: `internal/wasbas/testdata/conformance/qbc_guess_number.bas`
```basic
'$DIALECT: QB
' qbc_guess_number: a guessing game with line numbers, IF ... THEN line jumps and INPUT from the player
DEFINT A-Z
10 secret = 37: tries = 0
20 PRINT "I am thinking of a number from 1 to 100."
30 INPUT "Your guess"; g
40 tries = tries + 1
50 IF g = secret THEN 90
60 IF g < secret THEN PRINT "Too low." ELSE PRINT "Too high."
70 IF tries < 7 THEN 30
80 PRINT "Out of tries. It was" + STR$(secret) + ".": END
90 PRINT "Right! You needed" + STR$(tries) + " tries."
100 END
```

File: `internal/wasbas/testdata/conformance/qbc_guess_number.in`
```text
50
25
37
```

File: `internal/wasbas/testdata/conformance/qbc_guess_number.out`
```text
I am thinking of a number from 1 to 100.
Your guess? 50
Too high.
Your guess? 25
Too low.
Your guess? 37
Right! You needed 3 tries.
```

Derivation:
- `INPUT "…";` prints the prompt, then `? `, and the host echoes the line (`io_input_prompt`).
- 50 is too high and 25 too low. 37 jumps to line 90 with tries = 3, and `STR$(3)` is ` 3`.

File: `internal/wasbas/testdata/conformance/qbc_temperature.bas`
```basic
'$DIALECT: QB
' qbc_temperature: a Fahrenheit to Celsius table with a SINGLE FOR ... STEP loop and PRINT USING columns
PRINT "  F       C"
PRINT "---  ------"
FOR f = 0 TO 100 STEP 20
    c = (f - 32) * 5 / 9
    PRINT USING "###   ###.#"; f; c
NEXT f
PRINT USING "Water boils at ###.# C"; (212 - 32) * 5 / 9
```

File: `internal/wasbas/testdata/conformance/qbc_temperature.out`
```text
  F       C
---  ------
  0   -17.8
 20    -6.7
 40     4.4
 60    15.6
 80    26.7
100    37.8
Water boils at 100.0 C
```

Derivation:
- c is -160/9, -60/9, 40/9, 140/9, 240/9 and 340/9. Tenths, rounded half away from zero: -17.8, -6.7, 4.4, 15.6, 26.7, 37.8. No value is near .x5.
- `###.#` has 3 positions before the point, and the minus sign takes one of them (`qb_using_digits`).
- 180 * 5 / 9 is exactly 100, printed as `100.0`.

File: `internal/wasbas/testdata/conformance/qbc_sales_report.bas`
```basic
'$DIALECT: QB
' qbc_sales_report: a sales report from DATA with PRINT USING, a fixed-width name field, floating $, commas and totals
DEFINT A-Z
READ n
PRINT "Regions:" + STR$(n)
PRINT "Region     Units      Revenue"
FOR i = 1 TO n
    READ region$, units, price#
    amount# = units * price#
    total& = total& + units
    revenue# = revenue# + amount#
    PRINT USING "\        \ #####  $$##,###.##"; region$; units; amount#
NEXT i
PRINT STRING$(29, "-")
PRINT USING "Total      #####  $$##,###.##"; total&; revenue#
PRINT USING "Average per region $$##,###.##"; revenue# / n
DATA 4
DATA North, 120, 12.5
DATA South, 85, 4.25
DATA East, 1500, 0.75
DATA West, 42, 250
```

File: `internal/wasbas/testdata/conformance/qbc_sales_report.out`
```text
Regions: 4
Region     Units      Revenue
North        120    $1,500.00
South         85      $361.25
East        1500    $1,125.00
West          42   $10,500.00
-----------------------------
Total       1747   $13,486.25
Average per region   $3,371.56
```

Derivation:
- `\        \` is a 10-wide string field, and `#####` is 5 wide.
- `$$##,###.##` has Before = 2 + 2 + 1 + 3 = 8 (`__QbUsingField`). The body `$` + grouped digits is right-aligned in 8 places, followed by `.` and 2 digits.
- Amounts are 1500, 361.25, 1125 and 10500, all exact in binary. The total is 13486.25, and 13486.25 / 4 = 3371.5625 rounds to 3,371.56 (.25 is below .5).

File: `internal/wasbas/testdata/conformance/qbc_high_scores.bas`
```basic
'$DIALECT: QB
' qbc_high_scores: a high-score table sorted by a bubble sort with SWAP, printed with STR$ and LEFT$ padding
DEFINT A-Z
CONST MAXP = 6
DIM nm$(1 TO MAXP), sc(1 TO MAXP)
FOR i = 1 TO MAXP
    READ nm$(i), sc(i)
NEXT i
DO
    swapped = 0
    FOR i = 1 TO MAXP - 1
        IF sc(i) < sc(i + 1) THEN
            SWAP sc(i), sc(i + 1)
            SWAP nm$(i), nm$(i + 1)
            swapped = -1
        END IF
    NEXT i
LOOP WHILE swapped
PRINT "RANK NAME       SCORE"
FOR i = 1 TO MAXP
    PRINT STR$(i) + ".  " + LEFT$(nm$(i) + "..........", 10) + STR$(sc(i))
NEXT i
DATA ZED, 1200, AMY, 4500, BOB, 300, KIM, 4500, LEO, 2750, MAX, 900
```

File: `internal/wasbas/testdata/conformance/qbc_high_scores.out`
```text
RANK NAME       SCORE
 1.  AMY....... 4500
 2.  KIM....... 4500
 3.  LEO....... 2750
 4.  ZED....... 1200
 5.  MAX....... 900
 6.  BOB....... 300
```

Derivation:
- Swapping only on a strict `<` keeps equal scores in input order, so AMY stays before KIM. Three passes; the third makes no swap.
- `STR$` gives ` 1` and ` 4500`.

File: `internal/wasbas/testdata/conformance/qbc_primes.bas`
```basic
'$DIALECT: QB
' qbc_primes: the sieve of Eratosthenes up to 100 with DEFINT, a flag array, NOT and rows built with RIGHT$ and STR$
DEFINT A-Z
CONST LIMIT = 100
DIM composite(LIMIT)
FOR i = 2 TO LIMIT
    IF composite(i) = 0 THEN
        FOR j = i * i TO LIMIT STEP i
            composite(j) = -1
        NEXT j
    END IF
NEXT i
count = 0: row$ = ""
FOR i = 2 TO LIMIT
    IF NOT composite(i) THEN
        count = count + 1
        row$ = row$ + RIGHT$(SPACE$(4) + STR$(i), 4)
        IF count MOD 10 = 0 THEN PRINT row$: row$ = ""
    END IF
NEXT i
IF row$ <> "" THEN PRINT row$
PRINT "There are" + STR$(count) + " primes up to" + STR$(LIMIT) + "."
```

File: `internal/wasbas/testdata/conformance/qbc_primes.out`
```text
   2   3   5   7  11  13  17  19  23  29
  31  37  41  43  47  53  59  61  67  71
  73  79  83  89  97
There are 25 primes up to 100.
```

Derivation:
- There are 25 primes up to 100, printed 10 per row in 4-wide cells.
- `i * i` is at most 97 * 97 = 9409, so it fits a Short. For i ≥ 11 the inner loop is empty.

File: `internal/wasbas/testdata/conformance/qbc_roman.bas`
```basic
'$DIALECT: QB
' qbc_roman: Roman numerals from a DATA table read through GOSUB, with RESTORE to a label before each number
DEFINT A-Z
DIM nums(1 TO 5)
FOR k = 1 TO 5
    READ nums(k)
NEXT k
PRINT "Arabic to Roman"
FOR k = 1 TO 5
    n = nums(k)
    GOSUB ToRoman
    PRINT STR$(nums(k)) + " = " + r$
NEXT k
END

ToRoman:
r$ = ""
RESTORE Numerals
FOR t = 1 TO 13
    READ v, s$
    WHILE n >= v
        r$ = r$ + s$
        n = n - v
    WEND
NEXT t
RETURN

DATA 4, 9, 14, 1987, 2026
Numerals:
DATA 1000, M, 900, CM, 500, D, 400, CD, 100, C, 90, XC
DATA 50, L, 40, XL, 10, X, 9, IX, 5, V, 4, IV, 1, I
```

File: `internal/wasbas/testdata/conformance/qbc_roman.out`
```text
Arabic to Roman
 4 = IV
 9 = IX
 14 = XIV
 1987 = MCMLXXXVII
 2026 = MMXXVI
```

Derivation:
- The five numbers are read first, from the first DATA line. Each conversion then RESTOREs to `Numerals`.
- 1987 = M + CM + L + XXX + V + II.
- 2026 = MM + XX + V + I.

File: `internal/wasbas/testdata/conformance/qbc_calendar.bas`
```basic
'$DIALECT: QB
' qbc_calendar: month calendars with Zeller's congruence, a DEF FN leap-year rule, DATA tables and PRINT USING cells
DEFINT A-Z
DEF FNleap (yr) = (yr MOD 4 = 0 AND yr MOD 100 <> 0) OR yr MOD 400 = 0
DIM mlen(1 TO 12), mname$(1 TO 12)
FOR i = 1 TO 12
    READ mname$(i), mlen(i)
NEXT i
m = 4: y = 2026: GOSUB ShowMonth
m = 2: y = 2028: GOSUB ShowMonth
END

ShowMonth:
days = mlen(m)
IF m = 2 AND FNleap(y) THEN days = 29
mm = m: yy = y
IF mm < 3 THEN mm = mm + 12: yy = yy - 1
k = yy MOD 100: j = yy \ 100
h = (1 + (13 * (mm + 1)) \ 5 + k + k \ 4 + j \ 4 + 5 * j) MOD 7
col = (h + 6) MOD 7
PRINT mname$(m) + STR$(y)
PRINT " Su Mo Tu We Th Fr Sa"
PRINT SPACE$(3 * col);
FOR d = 1 TO days
    PRINT USING "###"; d;
    col = col + 1
    IF col = 7 THEN PRINT : col = 0
NEXT d
IF col > 0 THEN PRINT
RETURN

DATA January, 31, February, 28, March, 31, April, 30, May, 31, June, 30
DATA July, 31, August, 31, September, 30, October, 31, November, 30, December, 31
```

File: `internal/wasbas/testdata/conformance/qbc_calendar.out`
```text
April 2026
 Su Mo Tu We Th Fr Sa
           1  2  3  4
  5  6  7  8  9 10 11
 12 13 14 15 16 17 18
 19 20 21 22 23 24 25
 26 27 28 29 30
February 2028
 Su Mo Tu We Th Fr Sa
        1  2  3  4  5
  6  7  8  9 10 11 12
 13 14 15 16 17 18 19
 20 21 22 23 24 25 26
 27 28 29
```

Derivation:
- April 2026: (1 + 65 \ 5 + 26 + 6 + 5 + 100) MOD 7 = 151 MOD 7 = 4 (Wednesday), so col = 3 and the first row has 9 spaces.
- February 2028 is computed as month 14 of 2027: (1 + 195 \ 5 + 27 + 6 + 5 + 100) MOD 7 = 178 MOD 7 = 3 (Tuesday), so col = 2 (6 spaces). 2028 is a leap year, so the month has 29 days.
- Check: 1 Jan 2026 is a Thursday, so 1 Apr 2026 is a Wednesday and 1 Feb 2028 a Tuesday.

File: `internal/wasbas/testdata/conformance/qbc_hangman.bas`
```basic
'$DIALECT: QB
' qbc_hangman: a hangman round played from DATA guesses with MID$ assignment, STRING$, UCASE$ and DO ... LOOP UNTIL
DEFINT A-Z
word$ = "COMPILER"
shown$ = STRING$(LEN(word$), "-")
misses = 0
PRINT "Word: " + shown$
DO
    READ g$
    g$ = UCASE$(g$)
    hit = 0
    FOR i = 1 TO LEN(word$)
        IF MID$(word$, i, 1) = g$ THEN
            MID$(shown$, i, 1) = g$
            hit = hit + 1
        END IF
    NEXT i
    IF hit = 0 THEN misses = misses + 1
    PRINT g$ + ": " + shown$ + "  misses:" + STR$(misses)
LOOP UNTIL shown$ = word$ OR misses = 6
IF shown$ = word$ THEN PRINT "Solved with" + STR$(misses) + " misses." ELSE PRINT "Hanged!"
DATA e, a, o, x, c, i, z, p, l, m, r
```

File: `internal/wasbas/testdata/conformance/qbc_hangman.out`
```text
Word: --------
E: ------E-  misses: 0
A: ------E-  misses: 1
O: -O----E-  misses: 1
X: -O----E-  misses: 2
C: CO----E-  misses: 2
I: CO--I-E-  misses: 2
Z: CO--I-E-  misses: 3
P: CO-PI-E-  misses: 3
L: CO-PILE-  misses: 3
M: COMPILE-  misses: 3
R: COMPILER  misses: 3
Solved with 3 misses.
```

Derivation:
- COMPILER has C1 O2 M3 P4 I5 L6 E7 R8. A, X and Z miss.
- After R the word is complete, so the loop ends.

File: `internal/wasbas/testdata/conformance/qbc_tictactoe.bas`
```basic
'$DIALECT: QB
' qbc_tictactoe: a tic-tac-toe game replayed from DATA moves with DECLARE, a DIM SHARED board, a SUB and a FUNCTION
DEFINT A-Z
DECLARE SUB ShowBoard ()
DECLARE FUNCTION HasWon% (p$)
DIM SHARED cell$(1 TO 3, 1 TO 3)
FOR r = 1 TO 3
    FOR c = 1 TO 3
        cell$(r, c) = "."
    NEXT c
NEXT r
player$ = "X"
FOR turn = 1 TO 9
    READ r, c
    cell$(r, c) = player$
    IF HasWon%(player$) THEN
        ShowBoard
        PRINT player$ + " wins on turn" + STR$(turn) + "."
        END
    END IF
    IF player$ = "X" THEN player$ = "O" ELSE player$ = "X"
NEXT turn
ShowBoard
PRINT "Draw."
DATA 2, 2, 1, 2, 1, 1, 3, 3, 3, 1, 2, 1, 1, 3

SUB ShowBoard
    FOR r = 1 TO 3
        PRINT " " + cell$(r, 1) + " | " + cell$(r, 2) + " | " + cell$(r, 3)
        IF r < 3 THEN PRINT "---+---+---"
    NEXT r
END SUB

FUNCTION HasWon% (p$)
    HasWon% = 0
    FOR i = 1 TO 3
        IF cell$(i, 1) = p$ AND cell$(i, 2) = p$ AND cell$(i, 3) = p$ THEN HasWon% = -1
        IF cell$(1, i) = p$ AND cell$(2, i) = p$ AND cell$(3, i) = p$ THEN HasWon% = -1
    NEXT i
    IF cell$(1, 1) = p$ AND cell$(2, 2) = p$ AND cell$(3, 3) = p$ THEN HasWon% = -1
    IF cell$(1, 3) = p$ AND cell$(2, 2) = p$ AND cell$(3, 1) = p$ THEN HasWon% = -1
END FUNCTION
```

File: `internal/wasbas/testdata/conformance/qbc_tictactoe.out`
```text
 X | O | X
---+---+---
 O | X | .
---+---+---
 X | . | O
X wins on turn 7.
```

Derivation:
- Moves: X 2,2; O 1,2; X 1,1; O 3,3; X 3,1 (a fork); O 2,1 (blocks column 1); X 1,3 completes the diagonal 1,3 / 2,2 / 3,1.
- No earlier move completes a line for either player.
- `ShowBoard`'s `r` is a local of the SUB; `cell$` is shared.

File: `internal/wasbas/testdata/conformance/qbc_life.bas`
```basic
'$DIALECT: QB
' qbc_life: Conway's Game of Life on a 6 x 6 board with a blinker and a block, border cells and nested FOR loops
DEFINT A-Z
CONST N = 6
DIM g(0 TO N + 1, 0 TO N + 1), nx(0 TO N + 1, 0 TO N + 1)
FOR i = 1 TO N
    READ row$
    FOR j = 1 TO N
        IF MID$(row$, j, 1) = "#" THEN g(i, j) = 1
    NEXT j
NEXT i
FOR gen = 0 TO 2
    PRINT "Generation" + STR$(gen)
    pop = 0
    FOR i = 1 TO N
        row$ = ""
        FOR j = 1 TO N
            IF g(i, j) THEN row$ = row$ + "#": pop = pop + 1 ELSE row$ = row$ + "."
        NEXT j
        PRINT row$
    NEXT i
    PRINT "Population" + STR$(pop)
    FOR i = 1 TO N
        FOR j = 1 TO N
            s = g(i - 1, j - 1) + g(i - 1, j) + g(i - 1, j + 1) + g(i, j - 1)
            s = s + g(i, j + 1) + g(i + 1, j - 1) + g(i + 1, j) + g(i + 1, j + 1)
            IF s = 3 OR (s = 2 AND g(i, j) = 1) THEN nx(i, j) = 1 ELSE nx(i, j) = 0
        NEXT j
    NEXT i
    FOR i = 1 TO N
        FOR j = 1 TO N
            g(i, j) = nx(i, j)
        NEXT j
    NEXT i
NEXT gen
DATA "......", ".###..", "......", "......", "....##", "....##"
```

File: `internal/wasbas/testdata/conformance/qbc_life.out`
```text
Generation 0
......
.###..
......
......
....##
....##
Population 7
Generation 1
..#...
..#...
..#...
......
....##
....##
Population 7
Generation 2
......
.###..
......
......
....##
....##
Population 7
```

Derivation:
- The blinker (2,2)-(2,4) turns vertical, (1,3)-(3,3), and back again.
- The block (5,5)-(6,6) is a still life. Its cells keep 3 neighbours each; border cells of row and column 7 are always 0.
- No dead cell between the two shapes ever has 3 live neighbours. (4,4) has at most 2: (3,3) and (5,5).

File: `internal/wasbas/testdata/conformance/qbc_vending.bas`
```basic
'$DIALECT: QB
' qbc_vending: a vending machine driven by DATA with SELECT CASE, ON ... GOSUB, labels with statements and coin change
DEFINT A-Z
credit = 0
DO
    READ act$, amt
    SELECT CASE act$
        CASE "COIN"
            credit = credit + amt
            PRINT "Inserted" + STR$(amt) + " cents, credit" + STR$(credit)
        CASE "BUY"
            IF amt < 1 OR amt > 3 THEN PRINT "No item" + STR$(amt)
            ON amt GOSUB Cola, Chips, Candy
        CASE "END"
            EXIT DO
        CASE ELSE
            PRINT "Unknown action " + act$
    END SELECT
LOOP
PRINT "Change:";
GOSUB GiveChange
END

Cola: price = 125: item$ = "cola": GOSUB Vend: RETURN
Chips: price = 45: item$ = "chips": GOSUB Vend: RETURN
Candy: price = 65: item$ = "candy": GOSUB Vend: RETURN

Vend:
IF credit >= price THEN
    credit = credit - price
    PRINT "Vending " + item$ + ", credit" + STR$(credit)
ELSE
    PRINT "Need" + STR$(price - credit) + " more cents for " + item$
END IF
RETURN

GiveChange:
FOR c = 1 TO 4
    READ coin
    n = credit \ coin
    credit = credit MOD coin
    IF n > 0 THEN PRINT STR$(n) + " x" + STR$(coin) + ";";
NEXT c
PRINT
RETURN

DATA COIN, 100, BUY, 1, COIN, 50, BUY, 1, BUY, 3, COIN, 25, BUY, 2
DATA COIN, 200, BUY, 4, END, 0
DATA 100, 25, 10, 5
```

File: `internal/wasbas/testdata/conformance/qbc_vending.out`
```text
Inserted 100 cents, credit 100
Need 25 more cents for cola
Inserted 50 cents, credit 150
Vending cola, credit 25
Need 40 more cents for candy
Inserted 25 cents, credit 50
Vending chips, credit 5
Inserted 200 cents, credit 205
No item 4
Change: 2 x 100; 1 x 5;
```

Derivation:
- `ON 4 GOSUB` with three labels falls through (P4b-14).
- The change is 205 = 2 × 100 + 1 × 5. The coin values are read after the `END, 0` record.

File: `internal/wasbas/testdata/conformance/qbc_accounts.bas`
```basic
'$DIALECT: QB
' qbc_accounts: account records in a TYPE with a STRING * 8 field, interest in LONG cents and a PRINT USING statement
DEFINT A-Z
TYPE Account
    owner AS STRING * 8
    cents AS LONG
    rate AS INTEGER
END TYPE
DIM acct(1 TO 3) AS Account
FOR i = 1 TO 3
    READ acct(i).owner, acct(i).cents, acct(i).rate
NEXT i
FOR period = 1 TO 3
    FOR i = 1 TO 3
        interest& = (acct(i).cents * acct(i).rate + 50) \ 100
        acct(i).cents = acct(i).cents + interest&
    NEXT i
NEXT period
PRINT "Owner        Balance Rate"
total& = 0
FOR i = 1 TO 3
    PRINT USING "& $$###,###.## ##%"; acct(i).owner; acct(i).cents / 100#; acct(i).rate
    total& = total& + acct(i).cents
NEXT i
PRINT "Total cents:" + STR$(total&)
DATA Ada, 150000, 3, Grace, 99950, 5, Linus, 1234567, 2
```

File: `internal/wasbas/testdata/conformance/qbc_accounts.out`
```text
Owner        Balance Rate
Ada         $1,639.09  3%
Grace       $1,157.05  5%
Linus      $13,101.32  2%
Total cents: 1589746
```

Derivation:
- Interest per period is (cents × rate + 50) \ 100:
  - Ada: 150000 → 154500 → 159135 → 163909;
  - Grace: 99950 → 104948 → 110195 → 115705;
  - Linus: 1234567 → 1259258 → 1284443 → 1310132.
- The total is 1589746.
- `&` prints the 8-wide fixed string. `$$###,###.##` has Before = 9. `%` is a literal.
- cents / 100# times 100 lands within 1e-9 of a whole number, so the cents are exact.

File: `internal/wasbas/testdata/conformance/qbc_word_stats.bas`
```basic
'$DIALECT: QB
' qbc_word_stats: words, vowels and the longest word of a sentence with MID$, INSTR, UCASE$ and SELECT CASE ranges
DEFINT A-Z
READ s$
s$ = UCASE$(s$)
PRINT s$
words = 0: vowels = 0: longest$ = "": w$ = ""
t$ = s$ + " "
FOR i = 1 TO LEN(t$)
    ch$ = MID$(t$, i, 1)
    SELECT CASE ch$
        CASE "A", "E", "I", "O", "U"
            vowels = vowels + 1
            w$ = w$ + ch$
        CASE "A" TO "Z"
            w$ = w$ + ch$
        CASE ELSE
            IF LEN(w$) > 0 THEN
                words = words + 1
                IF LEN(w$) > LEN(longest$) THEN longest$ = w$
                w$ = ""
            END IF
    END SELECT
NEXT i
PRINT "Words:" + STR$(words)
PRINT "Vowels:" + STR$(vowels)
PRINT "Longest: " + longest$
p = INSTR(s$, "GOSUB")
IF p > 0 THEN PRINT "GOSUB at" + STR$(p)
DATA "Old programs never die, they just GOSUB away."
```

File: `internal/wasbas/testdata/conformance/qbc_word_stats.out`
```text
OLD PROGRAMS NEVER DIE, THEY JUST GOSUB AWAY.
Words: 8
Vowels: 13
Longest: PROGRAMS
GOSUB at 35
```

Derivation:
- Vowels per word: OLD 1, PROGRAMS 2, NEVER 2, DIE 2, THEY 1, JUST 1, GOSUB 2, AWAY 2, for 13 in all.
- PROGRAMS (8 letters) is the longest word.
- `GOSUB` starts at position 35: positions 1–34 hold `OLD PROGRAMS NEVER DIE, THEY JUST `.

File: `internal/wasbas/testdata/conformance/qbc_collatz.bas`
```basic
'$DIALECT: QB
' qbc_collatz: Collatz step counts for 1 to 10 with WHILE ... WEND, MOD, LONG values and PRINT USING columns
DEFINT A-Z
best = 0: bestN = 0
FOR n = 1 TO 10
    v& = n: steps = 0: peak& = n
    WHILE v& <> 1
        IF v& MOD 2 = 0 THEN v& = v& \ 2 ELSE v& = 3 * v& + 1
        IF v& > peak& THEN peak& = v&
        steps = steps + 1
    WEND
    PRINT USING "n=## steps=## peak=###"; n; steps; peak&
    IF steps > best THEN best = steps: bestN = n
NEXT n
PRINT "Longest:" + STR$(bestN) + " with" + STR$(best) + " steps"
```

File: `internal/wasbas/testdata/conformance/qbc_collatz.out`
```text
n= 1 steps= 0 peak=  1
n= 2 steps= 1 peak=  2
n= 3 steps= 7 peak= 16
n= 4 steps= 2 peak=  4
n= 5 steps= 5 peak= 16
n= 6 steps= 8 peak= 16
n= 7 steps=16 peak= 52
n= 8 steps= 3 peak=  8
n= 9 steps=19 peak= 52
n=10 steps= 6 peak= 16
Longest: 9 with 19 steps
```

Derivation:
- 3 → 10 → 5 → 16 → 8 → 4 → 2 → 1 takes 7 steps, and 6 and 10 reach it after 1 step.
- 7 → 22 → … → 52 → … → 1 takes 16 steps, and 9 → 28 → 14 → 7 adds 3, for 19.
- The record is kept on a strict `>`.

File: `internal/wasbas/testdata/conformance/qbc_safe_divide.bas`
```basic
'$DIALECT: QB
' qbc_safe_divide: integer division with ON ERROR GOTO, ERR, ERL and RESUME NEXT over numbered lines
DEFINT A-Z
10 ON ERROR GOTO 900
20 FOR i = 1 TO 5
30     READ a, b
40     ok = -1: q = a \ b
50     IF ok THEN PRINT STR$(a) + " \" + STR$(b) + " =" + STR$(q)
60 NEXT i
70 PRINT "Errors trapped:" + STR$(errs)
80 END
900 errs = errs + 1: ok = 0
910 PRINT "Error" + STR$(ERR) + " in line" + STR$(ERL)
920 RESUME NEXT
DATA 17, 5, 9, 0, 32000, 3, -32768, -1, 100, -7
```

File: `internal/wasbas/testdata/conformance/qbc_safe_divide.out`
```text
 17 \ 5 = 3
Error 11 in line 40
 32000 \ 3 = 10666
Error 6 in line 40
 100 \-7 =-14
Errors trapped: 2
```

Derivation:
- 9 \ 0 raises 11.
- -32768 \ -1 is 32768, which leaves the INTEGER range, so the checked narrowing raises 6 (P4b-9, §7.2).
- `RESUME NEXT` continues after `q = a \ b`, so line 50 runs with `ok` = 0 and prints nothing.
- 100 \ -7 truncates to -14. `STR$` of a negative value has no space, which is QBasic's look.

File: `internal/wasbas/testdata/conformance/qbc_rain_chart.bas`
```basic
'$DIALECT: QB
' qbc_rain_chart: a rainfall bar chart from DATA with STRING$ bars of CP437 block characters and PRINT USING totals
DEFINT A-Z
PRINT "Rainfall in mm, one block per 10 mm"
total = 0: most = -1
FOR i = 1 TO 6
    READ mon$, mm
    total = total + mm
    IF mm > most THEN most = mm: wettest$ = mon$
    PRINT USING "\ \ ### "; mon$; mm;
    PRINT STRING$((mm + 5) \ 10, 219)
NEXT i
PRINT USING "Total #### mm, average ###.# mm"; total; total / 6
PRINT "Wettest month: " + wettest$
DATA Jan, 78, Feb, 54, Mar, 61, Apr, 45, May, 5, Jun, 112
```

File: `internal/wasbas/testdata/conformance/qbc_rain_chart.out`
```text
Rainfall in mm, one block per 10 mm
Jan  78 ████████
Feb  54 █████
Mar  61 ██████
Apr  45 █████
May   5 █
Jun 112 ███████████
Total  355 mm, average  59.2 mm
Wettest month: Jun
```

Derivation:
- Bars have (mm + 5) \ 10 blocks: 8, 5, 6, 5, 1 and 11. `STRING$(n, 219)` is U+2588 (`qb_chr_asc`).
- The trailing `;` keeps the format's last literal space and suppresses the newline.
- The total is 355, and 355 / 6 = 59.1666… (Single) prints as 59.2.
- The `,` in `mm, average` is a literal, because it does not follow a numeric field position.

- [ ] **Step 10: Run the corpus checks and see them pass**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/(qb_|qbc_|num_small_)' -count=1
go test ./internal/wasbas/conformance -run '(?i)(TestCorpusLint|TestCorpusCounts|TestCorpusCoverage)' -count=1
gofmt -l internal/wasbas/conformance
```

Expected:
- `ok` for both test runs. The counts are 45 `qb_`, 16 `qbc_` and 354 cases outside `qbc_`.
- `gofmt -l` prints nothing.

If a `qbc_` program fails:
1. Compare the printed got/want with the derivation under its File block.
2. If the derivation is wrong, fix the `.out` and say so in the report.
3. If the derivation is right, stop and report a compiler defect with the program name and the first differing line. Do not bend the `.out` to the engine.

- [ ] **Step 11: Close batch 6**

```bash
go test ./internal/wasbas/... -count=1
npm run test:wasbas
```

Expected:
- `ok` for every package under `internal/wasbas`.
- `npm run test:wasbas` exits 0, and its conformance stage runs `qb_str` and the 16 `qbc_` programs in the JS engine.

`TestBuildStopsAtDeadline` is wall-clock sensitive: rerun it alone before you treat it as a failure. Report other foreign failures; do not fix them.

- [ ] **Step 12: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): QB STR\$ with the QBasic sign space and the qbc_ text corpus" -- internal/wasbas/prelude/qb.bas internal/wasbas/builtins/qb.go internal/wasbas/builtins/builtins_test.go internal/wasbas/conformance/coverage_test.go internal/wasbas/testdata/ir/qb_small.l0.ir internal/wasbas/testdata/ir/qb_small.l1.ir internal/wasbas/testdata/ir/qb_gosub.l0.ir internal/wasbas/testdata/ir/qb_gosub.l1.ir internal/wasbas/testdata/ir/qb_onerror.l0.ir internal/wasbas/testdata/ir/qb_onerror.l1.ir internal/wasbas/testdata/conformance/qb_str.bas internal/wasbas/testdata/conformance/qb_str.out internal/wasbas/testdata/conformance/qbc_*
```

Expected:
- `detect-changes` reports the changed symbols. A partial or UNKNOWN result is expected for WasBas; note it in the report.
- The commit script prints the new commit with exactly these paths. The glob `qbc_*` expands to the 33 new files (16 `.bas`, 16 `.out`, 1 `.in`).
- If Step 7 listed `ui/wasbas-manual/` files, append them to the path list.

### Task E3a: QB reference topics, IDE highlighting and developer docs

**Agent:** docs-agent. **Batch:** 7, the last batch of P4b. Run E3a, E3b and E3c in that order. E3c switches the handbook to `"coverage": "complete"`; `manual.json` stays `"partial"` until then.

**Files:**
- Create: `internal/wasbas/reference/topics_qb.go`
- Modify: `internal/wasbas/reference/topics_lang.go` (the `topics` var)
- Modify: `internal/wasbas/manual/run.go` (`ExpectedNames` plus one import)
- Modify: `ui/js/desktop/apps/wasbas/wasbas-lang.js` (`identifier`, `readToken`, `createParser`, header comment)
- Modify: `prompts/tools_manuals/wasbas.md`
- Modify: `documentation/wasbas.md`
- Modify (generated): the files under `ui/wasbas-manual/` that `--html-only` rewrites. The reference JSON is a hashed input, and the topics are part of it.
- Test: `internal/wasbas/reference/reference_test.go` (`TestTopics` want list)
- Test: `scripts/wasbas/test-editor-unit.mjs` (one new check)

**Minimal tests (Part 0 §12, E3 row):**
- `TestTopics`, `TestTopicExamplesRun` and `TestSearch*` in `internal/wasbas/reference`
- the editor unit script
- the agent manual tests (`TestWasBasManualExamplesAreValidCalls`, `TestToolSchemaManualSync`)
- manual `TestCoverage` (still partial) and `TestFresh` after `--html-only`

**Tests this task breaks:** none.
- `TestCoverage` stays green because coverage is still `"partial"`. It now logs 46 missing names: the 32 from before plus the 14 QB statement words.
- E3b and E3c write those entries.

- [ ] **Step 1: Impact analysis (read-only)**

Run from the repo root, one call per symbol:

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "ExpectedNames" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestTopics" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "identifier" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "readToken" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "createParser" --direction upstream --repo .
```

Expected:
- Risk is LOW or MEDIUM for every call.
  - `ExpectedNames` is called only by `TestCoverage`.
  - `createParser` is called by `support` and `scripts/wasbas/test-editor-unit.mjs`.
  - `identifier` and `readToken` are called only inside `wasbas-lang.js`.
- `identifier` is a common name. Use only the entry for `ui/js/desktop/apps/wasbas/wasbas-lang.js`.
- HIGH or CRITICAL: stop and report.
- UNKNOWN: confirm with the two scoped greps below. Expected: the hits are the ones listed above and nothing else.

```bash
git grep -n "ExpectedNames" -- internal/wasbas
git grep -n -e "identifier(" -e "readToken(" -e "createParser(" -- ui/js/desktop/apps/wasbas scripts/wasbas
```

Expected:
- `ExpectedNames`: only `internal/wasbas/manual/run.go` (the definition) and `internal/wasbas/manual/coverage_test.go`.
- The JS names: only `wasbas-lang.js` and the `L.createParser(REF)` line of `test-editor-unit.mjs`.

- [ ] **Step 2: Write the failing topic test**

Edit: `internal/wasbas/reference/reference_test.go`

Old:
```go
		"classes", "properties", "enums", "lambdas", "generics", "for-each", "exceptions"}
```
New:
```go
		"classes", "properties", "enums", "lambdas", "generics", "for-each", "exceptions", "qb", "on-error"}
```

```bash
go test ./internal/wasbas/reference -run '(?i)TestTopics$' -count=1
```

Expected: `--- FAIL: TestTopics` with `28 topics, want 30`, and exit code 1.

- [ ] **Step 3: Write the failing tokenizer check**

Edit: `scripts/wasbas/test-editor-unit.mjs`

Old:
```js
check('tokenizer: a continued line has no label', () => {
  assert.deepEqual(tokens(PARSER, ['Print 1 + _', '10']), ['keyword:Print', 'number:1', 'operator:+', 'meta:_', 'number:10']);
});
```
New:
```js
check('tokenizer: a continued line has no label', () => {
  assert.deepEqual(tokens(PARSER, ['Print 1 + _', '10']), ['keyword:Print', 'number:1', 'operator:+', 'meta:_', 'number:10']);
});

check('tokenizer: QB statement words are keywords only in a QB file', () => {
  assert.deepEqual(tokens(PARSER, ["'$DIALECT: QB", 'SWAP a, b', 'MID$(s, 1) = x$', 'RESUME NEXT']), [
    "meta:'$DIALECT: QB",
    'keyword:SWAP', 'variableName:a', 'punctuation:,', 'variableName:b',
    'keyword:MID$', 'paren:(', 'variableName:s', 'punctuation:,', 'number:1', 'paren:)', 'operator:=', 'variableName:x$',
    'keyword:RESUME', 'keyword:NEXT',
  ]);
  assert.deepEqual(tokens(PARSER, ['SWAP a, b']), ['variableName:SWAP', 'variableName:a', 'punctuation:,', 'variableName:b']);
});
```

```bash
node scripts/wasbas/test-editor-unit.mjs
```

Expected:
- The new check fails with an `AssertionError`: `SWAP` comes out as `variableName:SWAP`.
- The script prints `wasbas editor unit: 1 of 24 checks failed` and exits with code 1.

- [ ] **Step 4: Create the QB topics**

File: `internal/wasbas/reference/topics_qb.go`
```go
package reference

// qbTopics are the P4b QB topics (P4b Part 0 section 11), in reference order
// after "exceptions". Each example starts with '$DIALECT: QB, compiles at L1
// without any diagnostic and runs to the end. The formatter returns QB files
// unchanged, so TestTopicExamplesRun's format check holds by construction.
var qbTopics = []topic{
	{
		ID:       "qb",
		Title:    "QB mode",
		Keywords: []string{"'$DIALECT: QB", "DEFINT", "GOSUB", "SWAP", "SHARED", "DEF FN", "DATA", "PRINT USING", "WRITE"},
		Body: "'$DIALECT: QB on line 1 (or \"dialect\": \"qb\" in wasbas.json) puts a file in QB mode, the QBasic dialect. Suffixes give types: % INTEGER (16 bits), & LONG (32 bits), ! SINGLE, # DOUBLE, $ STRING. Other names take the type of their DEFINT ... DEFSTR letter range, else SINGLE. DIM is optional; an array used without DIM ends at index 10.\n" +
			"GOSUB label ... RETURN runs a subroutine, ON n GOTO or GOSUB picks a label by number, and line numbers are labels. A SUB sees module variables only through DIM SHARED, COMMON or its own SHARED statement. Parameters are ByRef. DEF FNsq(x) = x * x is a one-line function.\n" +
			"DATA items may be unquoted text. SWAP a, b exchanges two values, MID$(s$, 2) = \"xy\" overwrites characters, WRITE prints values separated by commas, and PRINT USING formats with fields such as ##.## and &.\n" +
			"PRINT puts a space (or the minus sign) before a number and a space after it. SINGLE shows 7 digits and DOUBLE 16, with no 0 before the point: STR$(.5) is \" .5\". QB programs run checked, so an overflow raises error 6. QBasic words for hardware, DOS, events and printers give WB4101 to WB4108.",
		Example: `'$DIALECT: QB
' QB mode: suffixes, DEFINT, GOSUB, raw DATA and PRINT USING
DEFINT I-N
total! = 0
FOR i = 1 TO 3
    READ item$, price!
    GOSUB AddItem
NEXT i
PRINT USING "Total: ##.##"; total!
END

AddItem:
PRINT USING "& ##.##"; item$; price!
total! = total! + price!
RETURN

DATA apple, 1.25, pear, .5, plum, 2
`,
	},
	{
		ID:       "on-error",
		Title:    "On Error and Resume",
		Keywords: []string{"On Error", "On Error GoTo", "Resume", "Resume Next", "Err", "Erl", "Error"},
		Body: "In QB mode, ON ERROR GOTO label sends a runtime error to the handler at label. There ERR is the error number and ERL the last line number at or before the failing statement, or 0. RESUME runs the failing statement again, RESUME NEXT goes on after it and RESUME label continues at label.\n" +
			"ON ERROR GOTO 0 turns the handler off; inside a handler it passes the error on to the caller's handler or stops the program. ON ERROR RESUME NEXT skips every failing statement. ERROR n raises error n (1 to 255, else error 5). RESUME without an active error raises error 20.\n" +
			"ON ERROR inside a SUB or FUNCTION arms a handler of that procedure. An error in a procedure without a handler goes to the handler of its caller, where the CALL counts as the failing statement. Out of memory (7), stack overflow (28) and the run limits stay fatal.\n" +
			"Files in the default dialect use Try ... Catch instead (topic exceptions). There a RuntimeError also has Line and File: the line and file of the statement that raised it.",
		Example: `'$DIALECT: QB
' ON ERROR GOTO sends a runtime error to a handler; RESUME NEXT goes on after the failing statement
ON ERROR GOTO Handler
DIM v%(2)
FOR i% = 1 TO 3
    v%(i%) = i% * 10
NEXT i%
PRINT "filled"
10 ERROR 42
PRINT "done"
END

Handler:
PRINT "error"; ERR; "near line"; ERL
RESUME NEXT
`,
	},
}
```

Notes for the implementer:
- Both bodies are under 1200 characters (about 1100 and 930).
- If `TestTopics` reports a body over the limit after an edit, shorten the last paragraph. Do not touch the limit.
- The `on-error` example prints `error 9 near line 0`, `filled`, `error 42 near line 10` and `done`, each line with QB's trailing space.
  - `ERROR` is not a jump in `sema/flow.go`, so `PRINT "done"` gets no WB3002.
  - The labels after `END` start a reachable run, and `DATA` is not executable.

- [ ] **Step 5: Add the QB topics to the topic list**

Edit: `internal/wasbas/reference/topics_lang.go`

Old:
```go
// topics lists every topic in reference order: the P1 to P3 topics of
// topics.go (coreTopics), then the P4a language topics.
var topics = append(coreTopics, langTopics...)
```
New:
```go
// topics lists every topic in reference order: the P1 to P3 topics of
// topics.go (coreTopics), the P4a language topics, then the QB topics of
// topics_qb.go.
var topics = append(append(coreTopics, langTopics...), qbTopics...)
```

```bash
gofmt -l internal/wasbas/reference
go test ./internal/wasbas/reference -run '(?i)(TestTopics|TestTopicExamplesRun|TestSearch)' -count=1
```

Expected:
- `gofmt -l` prints nothing.
- `ok  	aurago/internal/wasbas/reference`.
- `TestTopicExamplesRun/qb` and `TestTopicExamplesRun/on-error` pass with no diagnostic.
- The `TestSearchRanking` cases stay as they are:
  - `data` still gives `builtin:Data topic:data`, because the `DATA` keyword of `qb` ranks 2;
  - `goto` still gives `topic:goto`.

- [ ] **Step 6: Add the QB statement words to the expected handbook names**

Edit: `internal/wasbas/manual/run.go` (imports)

Old:
```go
	"aurago/internal/wasbas/prelude"
	"aurago/internal/wasbas/project"
```
New:
```go
	"aurago/internal/wasbas/prelude"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/qbwords"
```

Edit: `internal/wasbas/manual/run.go` (doc comment)

Old:
```go
// ExpectedNames lists, sorted and lower case, every name the handbook must
// cover: keywords, builtin names, reference types, diagnostic codes ("wb1020"),
// runtime errors ("rt9") and the public prelude types and members.
```
New:
```go
// ExpectedNames lists, sorted and lower case, every name the handbook must
// cover: keywords, builtin names, reference types, diagnostic codes ("wb1020"),
// runtime errors ("rt9"), the QB statement words (qbwords.Statements, P4b)
// and the public prelude types and members.
```

Edit: `internal/wasbas/manual/run.go` (body)

Old:
```go
	for _, n := range manualdata.RuntimeErrors {
		set["rt"+strconv.Itoa(n)] = true
	}
```
New:
```go
	for _, n := range manualdata.RuntimeErrors {
		set["rt"+strconv.Itoa(n)] = true
	}
	for _, w := range qbwords.Statements() {
		set[w] = true
	}
```

Notes:
- `qbwords` imports only `strings`, so this adds no import cycle.
- `Statements()` returns the 15 words `resume`, `error`, `defint`, `deflng`, `defsng`, `defdbl`, `defstr`, `def`, `declare`, `common`, `swap`, `mid$`, `write`, `system` and `key`.
- `mid$` is already covered by `{#ref-mid}`, because `Mid$` is an alias of the `Mid` builtin. The other 14 are new missing names.

```bash
gofmt -l internal/wasbas/manual
go vet ./internal/wasbas/manual
```

Expected: no output from either command.

- [ ] **Step 7: Highlight QB statement words in the IDE**

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js` (header comment)

Old:
```js
//   decimal numbers with their suffixes, labels; keyword, type and builtin names come from the reference document
//   (§4.4) and match without regard to case;
```
New:
```js
//   decimal numbers with their suffixes, labels; keyword, type and builtin names come from the reference document
//   (§4.4) and match without regard to case; in a file whose line 1 is '$DIALECT: QB, the QB statement words
//   (QB_WORDS, P4b §11) are keywords too;
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js` (constants)

Old:
```js
    const INDENT_ON_INPUT = /^\s*(?:end\s+(?:if|select|sub|function|type|class|interface|enum|property|get|set|operator|try)|next|loop|wend|else|elseif|case|catch|finally|get|set)$/i;
```
New:
```js
    const INDENT_ON_INPUT = /^\s*(?:end\s+(?:if|select|sub|function|type|class|interface|enum|property|get|set|operator|try)|next|loop|wend|else|elseif|case|catch|finally|get|set)$/i;
    // The QB statement words of qbwords.Statements (P4b §4.1). They are keywords only in a file whose line 1 is the
    // '$DIALECT: QB metacommand (source.DetectDialect); a project-wide "dialect": "qb" does not reach the tokenizer.
    const QB_WORDS = new Set(['resume', 'error', 'defint', 'deflng', 'defsng', 'defdbl', 'defstr', 'def', 'declare',
        'common', 'swap', 'mid$', 'write', 'system', 'key']);
    const QB_DIALECT_RE = /^[ \t]*' *\$dialect[ \t]*:[ \t]*qb[ \t]*$/i;
    const BOM = String.fromCodePoint(0xFEFF);
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js` (`identifier`)

Old:
```js
        let suffixed = '';
        const next = stream.peek();
        if (next === '$' || next === '%' || next === '!' || next === '#') suffixed = lower + stream.next();
        let style = 'variableName';
```
New:
```js
        let suffixed = '';
        const next = stream.peek();
        if (next === '$' || next === '%' || next === '!' || next === '#') suffixed = lower + stream.next();
        // MID$ is the QB statement only at the start of a statement; elsewhere it is the function.
        if (state.qb && !state.afterDot && QB_WORDS.has(suffixed || lower) && (atStart || suffixed !== 'mid$')) {
            settle(state);
            state.prev = lower;
            return 'keyword';
        }
        let style = 'variableName';
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js` (`readToken`)

Old:
```js
        if (stream.sol()) {
            state.lineStart = !state.cont && state.paren === 0;
```
New:
```js
        if (stream.sol()) {
            state.line++;
            if (state.line === 1) {
                const text = stream.string;
                state.qb = QB_DIALECT_RE.test(text.startsWith(BOM) ? text.slice(1) : text);
            }
            state.lineStart = !state.cont && state.paren === 0;
```

Edit: `ui/js/desktop/apps/wasbas/wasbas-lang.js` (`createParser`)

Old:
```js
            startState: () => ({ inBlock: false, lineStart: true, cont: false, paren: 0, afterDot: false, defNext: false, prev: '' }),
```
New:
```js
            startState: () => ({ inBlock: false, lineStart: true, cont: false, paren: 0, afterDot: false, defNext: false, prev: '', line: 0, qb: false }),
            // CodeMirror calls blankLine instead of token for an empty line; counting it keeps line 1 exact.
            blankLine: (state) => { state.line++; },
```

Notes:
- `QB_DIALECT_RE` follows `DetectDialect`:
  - blanks, then `'`, then spaces, then `$DIALECT` in any case;
  - blanks, `:`, blanks, then `QB`, then blanks;
  - a BOM is skipped.
- `stream.sol()` is true once per non-empty line, so `state.line` counts lines.
- No backslash-u escape is used. The BOM comes from `String.fromCodePoint`.

```bash
node scripts/wasbas/test-editor-unit.mjs
```

Expected: `wasbas editor unit: 24 checks OK`, exit code 0.

- [ ] **Step 8: Agent manual: QB section, types and topics**

Edit: `prompts/tools_manuals/wasbas.md`

Old:
```
- **Types:** `Integer`, `Long`, `Single`, `Double`, `Boolean`, `String`.
```
New:
```
- **Types:** `Integer`, `Long`, `Single`, `Double`, `Boolean`, `String`, and the small integers `Byte`, `SByte`, `Short` and `UShort` (convert with `CByte`, `CSByte`, `CShort`, `CUShort`; out of range raises error 6).
```

Edit: `prompts/tools_manuals/wasbas.md`

Old:
```
When unsure whether a statement or builtin exists, ask `docs`. Its topics include `graphics`, `game-loop`, `sound`, `classes`, `properties`, `enums`, `lambdas`, `generics`, `for-each` and `exceptions`.
```
New:
```
When unsure whether a statement or builtin exists, ask `docs`. Its topics include `graphics`, `game-loop`, `sound`, `classes`, `properties`, `enums`, `lambdas`, `generics`, `for-each`, `exceptions`, `qb` and `on-error`.
```

Edit: `prompts/tools_manuals/wasbas.md`

Old:
```
## Graphics, input and sound

Games and animations draw on a graphics screen
```
New:
````
## QB dialect

Put `'$DIALECT: QB` on line 1 to write classic QBasic, or set `"dialect": "qb"` in `wasbas.json`. In a QB file:
- Suffixes give types: `%` INTEGER (16-bit), `&` LONG (32-bit), `!` SINGLE, `#` DOUBLE, `$` STRING. `DEFINT A-Z` and the other DEF statements set the default (else SINGLE). `DIM` is optional and Option Explicit is off.
- `GOSUB`/`RETURN`, `ON n GOTO`/`GOSUB`, line numbers as labels, one-line `DEF FN`, `SWAP`, the `MID$` statement, `WRITE`, `PRINT USING`, unquoted `DATA`, `DIM SHARED`/`SHARED`/`COMMON`, `DECLARE`, `OPTION BASE` and `STRING * n`.
- `ON ERROR GOTO label` with `ERR`, `ERL`, `RESUME`, `RESUME NEXT` and `ERROR n`.
- Numbers print QBasic style: a space before and after, no 0 before the point (`.5`), 7 digits for SINGLE. `STR$` keeps the sign space. Overflow raises error 6. `SLEEP n` waits n seconds.
- Not in this version: `SCREEN`, `PSET`, `PLAY`, `OPEN` and the other graphics, sound and file statements (WB4001). Hardware, DOS, event trapping and `LPRINT` are WB4101 to WB4108.
- The formatter leaves QB files as they are.

```json
{"action": "wasbas", "operation": "run", "code": "'$DIALECT: QB\nDEFINT A-Z\nFOR i = 1 TO 3\n    GOSUB Show\nNEXT\nEND\nShow:\nPRINT USING \"Item ## of 3\"; i\nRETURN\n"}
```

## Graphics, input and sound

Games and animations draw on a graphics screen
````

```bash
go test ./internal/agent -run '(?i)(wasbas|ToolSchemaManualSync)' -count=1
```

Expected: `ok  	aurago/internal/agent`. `TestWasBasManualExamplesAreValidCalls` runs the new example with `"status":"ok"`.

- [ ] **Step 9: Developer docs: QB dialect section and the P4a/P4b/P4c bullet**

Edit: `documentation/wasbas.md`

Old:
```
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
New:
```
- **P4a, P4b and P4c** (P4a-2, P4b Part 0 §2).
  - P4a is this modern language. It brings the conformance corpus to at least 300 programs (`cls_`, `fn_`, `gen_`, `exc_`) and adds gallery demo 19, Star Garden.
  - P4b adds the QB dialect in text mode (see QB dialect below):
    - the small integer types `Byte`, `SByte`, `Short` and `UShort` (`UInteger` and `ULong` are out of scope);
    - `On Error`/`Resume`/`Erl`, and `RuntimeError.Line` and `.File`;
    - `PRINT USING`;
    - at least 350 conformance programs, 40 of them `qb_`, and at least 15 `qbc_` programs.
  - P4c adds `SCREEN` modes, `PLAY`, `DRAW`, `PAINT`, storage-backed `OPEN`, gallery demo 20, at least 30 `qbc_` programs and at least 400 conformance programs.

### QB dialect (P4b)

P4b adds the QB dialect: QBasic programs in text mode. The reference topics `qb` and `on-error` and the handbook describe it for programmers; this section covers how it is built. P4c adds graphics, sound and files.

- **Choosing the dialect.**
  - `source.DetectDialect` reads line 1 of each file: `'$DIALECT: QB`, `MODERN` or `DEFAULT` in any case, after a byte order mark and blanks. A file without the line takes `"dialect"` from `wasbas.json`; the default is modern. `'$DIALECT` on a later line is WB1034.
  - Every module has its own dialect (`Module.Dialect`, `Program.QBFiles`), so a modern file can import a QB file.
- **Front end.**
  - `lexer/qb.go` reads `&` as a name suffix, unquoted `DATA` items, and `TRUE` and `FALSE` as plain names.
  - `parser/qb_stmt.go` and `parser/qb_decl.go` parse the QB statements and declarations (Part 0 §4.2 to §4.6). The nodes are in `ast/qb.go`.
  - A modern file that uses a QB form (GoSub, On ... GoTo, On Error, Option Base, the `%` suffix) gets WB4004.
  - The formatter returns a QB file unchanged.
- **`qbwords`.**
  - It lists the QBasic words that WasBas rejects, each with its code:
    - WB4101 for memory and ports;
    - WB4103 for DOS and system words;
    - WB4104 for event trapping;
    - WB4107 for multi-line `DEF FN`;
    - WB4108 for the printer;
    - WB4001 for the statements that P4c brings.
  - The parser checks statement keys. Sema checks names before it creates an implicit variable.
  - `qbwords.Statements()` lists the supported statement words. `manual.ExpectedNames` adds them to the handbook's coverage.
- **Sema** (`sema/qb_*.go`).
  - **Names.** `%` is Short, `&` Integer, `!` Single, `#` Double and `$` String. Other names take the type of their DEF letter range, else Single.
    - A declared type wins, and a different suffix is WB2017.
    - Arrays and scalars share one namespace (WB4106).
    - An array used without `DIM` gets the bounds `OPTION BASE` to 10. Another `OPTION BASE` value in the same file is WB1033.
  - **Scope.** A SUB or FUNCTION sees module variables only through `DIM SHARED`, `COMMON` or its own `SHARED`; `SHARED` at module level is WB2134. A one-line `DEF FN` sees all module variables.
    - Option Explicit is off in QB files, and parameters are ByRef.
  - **Numbers.**
    - An integer literal is Short when it fits, else Integer, else Double. A float literal with at most 7 significant digits is Single.
    - `/` and `^` give Single unless a Double takes part. Comparisons give Short -1 or 0.
    - `CInt` gives Short and `CLng` Integer.
  - **Checked.** A program that contains a QB file runs with `Option Checked On` in every module, unless the entry file says `Option Checked Off`. Overflow raises 6.
  - **Builtins.**
    - `Builtin.QB` is the overload list a QB file uses instead of `Overloads`. `QBOnly` hides `Erl` from modern files.
    - `BindPrelude` binds an overload to a procedure of the `qb` prelude module (`prelude/qb.bas`): `STR$`, `STRING$`, `INPUT$`, `SLEEP`, `CLS`, `LOCATE` and `COLOR`.
    - `CHR$` and `ASC` use code page 437. `RND` and `RANDOMIZE` use the QBasic generator (`rtlib/qbrnd.go`).
- **Small integers.** `Byte`, `SByte`, `Short` and `UShort` work in both dialects.
  - They live in i32, always normalized. Narrowing reuses `OpCheckNarrow`/`OpTestNarrow` with new range codes, so there is no new IR op and no new wasm feature.
  - `CByte`, `CSByte`, `CShort` and `CUShort` raise 6 out of range.
- **Back end.**
  - **GOSUB** (`lower/qb_gosub.go`). Each procedure keeps its own return stack in two SSA variables: an i32 array and its size.
    - GOSUB pushes a continuation id. RETURN pops it and switches over the continuation blocks.
    - RETURN with an empty stack raises 3, and a full stack of 65536 entries raises 28.
    - `ON n` with n outside 0..255 raises 5. 0 and n above the label count fall through.
  - **ON ERROR** (`lower/onerror.go`, Part 0 §7.3). A program with ON ERROR is catchable and uses the P4a software unwinding.
    - In a procedure with ON ERROR, each statement is a site. A raise passes the site index and ERL (`$wb_erl`) to the procedure's dispatcher.
    - The dispatcher enters the armed handler, continues after the statement (ON ERROR RESUME NEXT), or unwinds to the caller.
    - RESUME and RESUME NEXT switch on the failing site.
    - ON ERROR GOTO 0 inside a handler passes the error to the caller, or to `$wb_uncaught` in `$main`.
  - **Statement tables** (`lower/stmtlines.go`). When the program reads `RuntimeError.Line` or `.File` (`Program.StmtLines`), they look the statement id up in the generated `$rt_stmt_line` and `$rt_stmt_file`. Otherwise they are 0 and "".
  - **Number text** (`lower/qb_numtext.go`). PRINT, WRITE and `STR$` of a Single or Double use `__QbNum(x, digits)` with 7 or 16 digits: no 0 before the point, and the E or D form outside the fixed range.
    - PRINT adds the sign space and a trailing space. WRITE adds neither.
  - **PRINT USING** (`lower/qb_using.go`). The call order is `__QbUsingStart`, then per item `__QbUsingErr` and `__QbUsingNum` or `__QbUsingStr`, then `__QbUsingEnd`.
    - A wrong item kind raises 13 and a format without a field raises 5, both at the user's statement.
  - **Errors in the qb prelude.** An error raised inside a `qb` prelude procedure (`CLS 3`, `COLOR 99`) that nobody handles reports the prelude statement. ON ERROR handlers see the user's line in ERL and RESUME.
- **Tests.**
  - Conformance groups: `qb_` (at least 40), `qbc_` (at least 15 classic-style programs, up to 200 lines each) and `num_small_`.
  - Parse goldens `testdata/parse/qb_stmt` and `qb_decl`.
  - Sema cases `testdata/sema/qb_*.bas` and `small_types.bas`.
  - IR goldens `testdata/ir/qb_small`, `qb_gosub` and `qb_onerror`.
  - `testdata/l2/chaos_onerror.bas` under `TestChaosAgainstL0`, and `TestOnErrorUnderTry` (`internal/wasbas/resume`).
- **IDE.** `wasbas-lang.js` highlights the QB statement words as keywords when line 1 of the file is `'$DIALECT: QB`. A project-wide `"dialect": "qb"` does not reach the tokenizer.

### Number formatting
```

No test reads `documentation/wasbas.md`. Check the edit by reading the two sections once.

- [ ] **Step 10: Rebuild the handbook HTML and check coverage and freshness**

```bash
node scripts/wasbas-manual/build.mjs --html-only
```

Expected:
- `wasbas-manual: --html-only keeps the old screenshots and PDF; …` and `wasbas-manual: wrote ui/wasbas-manual (… files, … examples)`.
- Exit code 0 and no `wasbas-manual: <file>:<line>:` error lines.
- `pending link …` lines may appear while coverage is partial.

```bash
go test ./internal/wasbas/manual -run '(?i)(TestCoverage|TestFresh)' -v -count=1
```

Expected:
- `--- PASS: TestCoverage` with the log `coverage is partial: 46 of … names have no entry`, then a `first missing: …` line that includes QB words such as `common` and `declare`.
- `--- PASS: TestFresh`. A stale PDF is allowed while coverage is partial.
- `ok  	aurago/internal/wasbas/manual`.

Then list the generated files (read-only):

```bash
git status --porcelain -- ui/wasbas-manual
```

Expected: a few modified files under `ui/wasbas-manual/`, such as `index.json` and the page that embeds reference data. The commit in Step 11 takes every listed path through `$(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)`.

- [ ] **Step 11: Change analysis and commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```

Expected:
- The changed symbols are only `ExpectedNames`, `TestTopics`, `topics`/`qbTopics`, and `identifier`, `readToken`, `createParser` in `wasbas-lang.js`.
- Risk is LOW or MEDIUM. `partial: true` or `truncated: true` means run it again.
- HIGH or CRITICAL: stop and report.

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas): QB reference topics, IDE highlighting and docs (P4b E3a)" -- internal/wasbas/reference/topics_qb.go internal/wasbas/reference/topics_lang.go internal/wasbas/reference/reference_test.go internal/wasbas/manual/run.go ui/js/desktop/apps/wasbas/wasbas-lang.js scripts/wasbas/test-editor-unit.mjs prompts/tools_manuals/wasbas.md documentation/wasbas.md $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```

Expected: one new commit on `main` with exactly these paths, and exit code 0. Exit 3 means nothing to commit, which is an error at this point.

### Task E3b: QB and small-type reference entries in the handbook

**Agent:** docs-agent. **Batch:** 7. Run this task after E3a and before E3c.

**Files:**
- Modify: `documentation/wasbas-manual/en/ref/b.md` (Byte)
- Modify: `documentation/wasbas-manual/en/ref/c.md` (CByte, Common, CSByte, CShort, CUShort; Chr and CInt QB remarks; title)
- Modify: `documentation/wasbas-manual/en/ref/d.md` (Declare, Def FN, DefInt; Data QB remark)
- Modify: `documentation/wasbas-manual/en/ref/e.md` (Erl, Error)
- Modify: `documentation/wasbas-manual/en/ref/i.md` (Integer QB remark)
- Modify: `documentation/wasbas-manual/en/ref/k.md` (Key; title and intro)
- Modify: `documentation/wasbas-manual/en/ref/m.md` (QB MID$ statement)
- Modify: `documentation/wasbas-manual/en/ref/o.md` (On Error Resume Next, links)
- Modify: `documentation/wasbas-manual/en/ref/p.md` (QB number text, Print Using)
- Modify: `documentation/wasbas-manual/en/ref/r.md` (Resume, RuntimeError.Line and .File, the error list)
- Modify: `documentation/wasbas-manual/en/ref/s.md` (SByte, Short, Swap, System; Shared, Sleep, Str and String QB rules; title)
- Modify: `documentation/wasbas-manual/en/ref/u.md` (UShort; title and intro)
- Modify: `documentation/wasbas-manual/en/ref/w.md` (Write; title and intro)
- Modify: `documentation/wasbas-manual/en/22-errors.md` (links)
- Modify (generated): the files under `ui/wasbas-manual/` that `--html-only` rewrites
- Test: manual `TestCoverage` (still partial), `TestExamples`, `TestFresh`

**Minimal tests:**
- manual `TestCoverage -v`: the missing count drops from 46 to 21.
- `TestExamples`: every new example runs and its output matches.
- `TestFresh`.

**Tests this task breaks:** none.

**Notes:**
- No Go or JS function changes, so there is no impact step.
- Links to the WB and rt entries that E3c writes stay pending until E3c. Pending links are allowed while coverage is `"partial"`: [[WB1033]], [[WB2017]], [[WB2018]], [[WB2133]], [[WB2134]], [[WB2135]], [[WB2405]], [[WB4004]], [[WB4101]], [[WB4103]], [[WB4104]], [[WB4106]], [[WB4107]], [[WB4108]] and [[rt20]].
- No QB example ends a PRINT line with a number. `RunExample` trims only trailing newlines, and QB prints a space after a number.
- The examples avoid bare `SLEEP`, `INPUT` and `LOCATE`.
- Where an output could be checked, it is copied from a passing conformance case:
  - `qb_write`, `qb_mid_assign`, `qb_swap`, `qb_shared`, `qb_def_fn`
  - `qb_using_digits`, `qb_using_strings`, `qb_str`, `qb_numtext`
  - `qb_onerror_erl`, `qb_onerror_resume`, `qb_int_overflow`
  - `num_small_wrap`, `num_small_convert`, `exc_line_entry`
- COMMON, DECLARE, KEY OFF and SYSTEM have no conformance run.
  - COMMON parses to `DimStmt{Shared: true}` (`parser/qb_decl.go`).
  - `KEY ON` and `KEY OFF` give no node.
  - SYSTEM is an `EndStmt`.
  - If one of these examples fails in `TestExamples`, report it. Do not weaken the example to `no-run`.

- [ ] **Step 1: Baseline coverage (read-only)**

```bash
go test ./internal/wasbas/manual -run '(?i)TestCoverage' -v -count=1
```

Expected:
- `--- PASS: TestCoverage` with `coverage is partial: 46 of … names have no entry`.
- The `first missing: …` line starts with `byte, cbyte, common, csbyte, cshort, cushort, declare, def, defdbl, …`.

- [ ] **Step 2: Byte (b.md)**

Edit: `documentation/wasbas-manual/en/ref/b.md`

Old:
```
#### See also
[[ByVal]] · [[Sub]] · [[Function]] · [[Optional]] · [[procedures]]

## ByVal {#ref-byval}
```
New:
````
#### See also
[[ByVal]] · [[Sub]] · [[Function]] · [[Optional]] · [[procedures]]

## Byte {#ref-byte}

*Type*

```syntax
Dim *name* As Byte [= *value*]
```

An 8-bit whole number without a sign. Its values run from 0 to 255. A new `Byte` variable starts as 0.

#### Remarks
- Arithmetic on two `Byte` values gives a `Byte` and wraps around at the limits: 200 + 100 is 44, and 100 - 200 is
  156. With `Option Checked On`, an overflow raises runtime error [[rt6]] (Overflow) instead. QB programs run checked.
- With a wider type on the other side, the result has the wider type, so a `Byte` times an `Integer` is an `Integer`.
  A `Byte` and an [[SByte]] give a [[Short]], the narrowest type that holds both ranges.
- A constant that fits can be stored in a `Byte`, as in `Dim b As Byte = 200`. An `Integer` variable needs [[CByte]];
  without it the compiler reports [[WB2105]].
- An array of `Byte` takes as much memory per element as an array of `Integer` in this version.
- `Byte`, [[SByte]], [[Short]] and [[UShort]] are the small whole-number types. The other types are described in
  [[types]].

#### Example
```basic
' Byte arithmetic wraps around at 0 and 255; an Integer on one side gives an Integer
Dim a As Byte = 200
Dim b As Byte = 100
Print a + b
Print b - a
Print a * 1000
```
```output
 44
 156
 200000
```

#### See also
[[CByte]] · [[SByte]] · [[Short]] · [[UShort]] · [[Integer]] · [[types]]

## ByVal {#ref-byval}
````

- [ ] **Step 3: Conversions, Common, Chr and CInt (c.md)**

Edit: `documentation/wasbas-manual/en/ref/c.md` (title)

Old:
```
title: Call to CType
summary: The keywords and builtins from Call to CType, with their forms, rules and examples.
```
New:
```
title: Call to CUShort
summary: The keywords and builtins from Call to CUShort, with their forms, rules and examples.
```

Edit: `documentation/wasbas-manual/en/ref/c.md` (CByte)

Old:
```
#### See also
[[Try]] · [[Finally]] · [[Throw]] · [[exceptions]]

## CDbl {#ref-cdbl}
```
New:
````
#### See also
[[Try]] · [[Finally]] · [[Throw]] · [[exceptions]]

## CByte {#ref-cbyte}

{{signatures CByte}}

Converts *x* to a `Byte`, a whole number from 0 to 255. A fraction is rounded to the nearest whole number, and a
halfway value goes to the even neighbour, as in [[CInt]]: `CByte(2.5)` is 2 and `CByte(3.5)` is 4.

#### Parameters
- *x* — the value to convert: an `Integer`, a `Long`, a `Single`, a `Double` or a `Boolean`. A `Byte`, `SByte`,
  `Short` or `UShort` is widened to `Integer` first.

#### Returns
A [[Byte]].

#### Errors
- Runtime error [[rt6]] (Overflow) when the rounded value is below 0 or above 255.

#### Remarks
- The range check does not depend on `Option Checked`. A value that does not fit always raises error 6, as with
  [[CInt]].
- `CByte` is how an `Integer` or `Long` variable goes into a `Byte`. Without it, `Dim b As Byte = n` is compile error
  [[WB2105]].
- [[CSByte]], [[CShort]] and [[CUShort]] convert to the other small whole-number types by the same rules.

#### Example
```basic
' CByte rounds half to even and checks the range 0 to 255
Dim n As Integer = 255
Print CByte(n)
Print CByte(2.5); CByte(3.5)
```
```output
 255
 2 4
```

```basic runtime-error=6
' 256 does not fit in a Byte
Dim n As Integer = 255
Print CByte(n)
Print CByte(n + 1)
```
```output
 255
```

```basic error=WB2105
' An Integer variable needs CByte before it goes into a Byte
Dim n As Integer = 200
Dim b As Byte = n
```

#### See also
[[Byte]] · [[CSByte]] · [[CShort]] · [[CUShort]] · [[CInt]] · [[types]]

## CDbl {#ref-cdbl}
````

Edit: `documentation/wasbas-manual/en/ref/c.md` (Chr QB remark)

Old:
```
- Use [[String]] to repeat one character, as in `String(10, 42)` for ten stars.
```
New:
```
- Use [[String]] to repeat one character, as in `String(10, 42)` for ten stars.
- In QB mode, `CHR$` and `ASC` use code page 437, the character set of the PC text screen, so `CHR$(219)` is the full
  block. The code must be from 0 to 255, else runtime error [[rt5]].
```

Edit: `documentation/wasbas-manual/en/ref/c.md` (CInt QB remark)

Old:
```
- For a value that may not fit in an `Integer`, use [[CLng]], whose range is larger.
```
New:
```
- For a value that may not fit in an `Integer`, use [[CLng]], whose range is larger.
- In QB mode, `CINT` returns a [[Short]], the `INTEGER` of QBasic, and raises error 6 outside -32768 to 32767. `CLNG`
  returns an `Integer` there.
```

Edit: `documentation/wasbas-manual/en/ref/c.md` (Common)

Old:
```
#### See also
[[Cls]] · [[Locate]] · [[RGB]] · [[input-devices]]

## Const {#ref-const}
```
New:
````
#### See also
[[Cls]] · [[Locate]] · [[RGB]] · [[input-devices]]

## Common {#ref-common}

*Statement*

```syntax
Common [Shared] [/*block*/] *name* [As *type*] [, *name* [As *type*]]...
```

Declares module variables in QB mode. WasBas treats `COMMON` and `COMMON SHARED` like `DIM SHARED`: every `SUB` and
`FUNCTION` of the file sees the variables. It works only in QB mode, in a file that starts with `'$DIALECT: QB`.

#### Parameters
- *block* — the name of a common block. WasBas accepts it and ignores it.
- *name* — a variable, with a type suffix or an `As` clause.

#### Errors
- Compile error [[WB1019]] when `COMMON` stands inside a `SUB` or a `FUNCTION`.

#### Remarks
- QBasic used `COMMON` to pass variables to the next program of a `CHAIN`. WasBas has no `CHAIN`, so `COMMON` shares
  the variables only inside the file.
- [[Shared]] describes `DIM SHARED` and the `SHARED` statement.

#### Example
```basic
'$DIALECT: QB
' COMMON SHARED makes a module variable visible in every SUB of the file
COMMON SHARED total AS INTEGER
total = 40
AddTwo
PRINT "total is " + LTRIM$(STR$(total))
SUB AddTwo
    total = total + 2
END SUB
```
```output
total is 42
```

#### See also
[[Shared]] · [[Dim]] · [[Sub]] · [[procedures]]

## Const {#ref-const}
````

Edit: `documentation/wasbas-manual/en/ref/c.md` (CSByte, CShort)

Old:
```
#### See also
[[LF]] · [[TAB]] · [[QUOTE]] · [[Chr]] · [[strings]]

## CSng {#ref-csng}
```
New:
````
#### See also
[[LF]] · [[TAB]] · [[QUOTE]] · [[Chr]] · [[strings]]

## CSByte {#ref-csbyte}

{{signatures CSByte}}

Converts *x* to an `SByte`, a whole number from -128 to 127. A fraction is rounded to the nearest whole number, and a
halfway value goes to the even neighbour.

#### Parameters
- *x* — the value to convert: an `Integer`, a `Long`, a `Single`, a `Double` or a `Boolean`.

#### Returns
An [[SByte]].

#### Errors
- Runtime error [[rt6]] (Overflow) when the rounded value is below -128 or above 127.

#### Remarks
- -128.4 rounds to -128, which fits. 99.5 and 100.5 both round to 100, the even neighbour.
- [[CByte]] describes the rules that the small conversions share.

#### Example
```basic
' CSByte rounds half to even and checks the range -128 to 127
Print CSByte(-128.4)
Print CSByte(99.5); CSByte(100.5)
```
```output
-128
 100 100
```

#### See also
[[SByte]] · [[CByte]] · [[CShort]] · [[types]]

## CShort {#ref-cshort}

{{signatures CShort}}

Converts *x* to a `Short`, a whole number from -32768 to 32767. A fraction is rounded to the nearest whole number,
and a halfway value goes to the even neighbour.

#### Parameters
- *x* — the value to convert: an `Integer`, a `Long`, a `Single`, a `Double` or a `Boolean`.

#### Returns
A [[Short]].

#### Errors
- Runtime error [[rt6]] (Overflow) when the rounded value is below -32768 or above 32767.

#### Remarks
- In QB mode, `CINT` also returns a `Short`, because the `INTEGER` of QBasic is 16 bits wide.
- [[CByte]] describes the rules that the small conversions share.

#### Example
```basic
' CShort rounds half to even and checks the range -32768 to 32767
Print CShort(2.5); CShort(3.5)
Dim big As Integer = 32768
Print CShort(big - 1)
```
```output
 2 4
 32767
```

#### See also
[[Short]] · [[CInt]] · [[CUShort]] · [[CByte]] · [[types]]

## CSng {#ref-csng}
````

Edit: `documentation/wasbas-manual/en/ref/c.md` (CUShort, at the end of the file)

Old:
```
#### See also
[[DirectCast]] · [[TryCast]] · [[CInt]] · [[enums-operators]] · [[inheritance]]
```
New:
````
#### See also
[[DirectCast]] · [[TryCast]] · [[CInt]] · [[enums-operators]] · [[inheritance]]

## CUShort {#ref-cushort}

{{signatures CUShort}}

Converts *x* to a `UShort`, a whole number from 0 to 65535. A fraction is rounded to the nearest whole number, and a
halfway value goes to the even neighbour.

#### Parameters
- *x* — the value to convert: an `Integer`, a `Long`, a `Single`, a `Double` or a `Boolean`.

#### Returns
A [[UShort]].

#### Errors
- Runtime error [[rt6]] (Overflow) when the rounded value is below 0 or above 65535.

#### Remarks
- 65535.4 rounds to 65535, which fits. 0.5 rounds to 0 and 1.5 to 2, the even neighbours.
- [[CByte]] describes the rules that the small conversions share.

#### Example
```basic
' CUShort rounds half to even and checks the range 0 to 65535
Print CUShort(65535.4)
Print CUShort(0.5); CUShort(1.5)
```
```output
 65535
 0 2
```

#### See also
[[UShort]] · [[CShort]] · [[CByte]] · [[types]]
````

- [ ] **Step 4: Declare, Def FN, DefInt and the QB Data rule (d.md)**

Edit: `documentation/wasbas-manual/en/ref/d.md` (Data errors)

Old:
```
- Compile error [[WB1010]] when an item is neither a number nor a string, for example a name or an expression such as
  `1 + 2`.
```
New:
```
- Compile error [[WB1010]] in the default dialect when an item is neither a number nor a string, for example a name
  or an expression such as `1 + 2`.
```

Edit: `documentation/wasbas-manual/en/ref/d.md` (Data QB remark)

Old:
```
- Only constants can be listed. To keep values that a program computes, store them in an array.
```
New:
```
- Only constants can be listed. To keep values that a program computes, store them in an array.
- In QB mode, an item may also be unquoted text, as in `DATA apple, 1.25`. It reads as text into a string variable
  and as a number into a numeric one. Text that is not a number raises [[rt13]] there, and an empty item reads as 0.
```

Edit: `documentation/wasbas-manual/en/ref/d.md` (new entries)

Old:
```
#### See also
[[Read]] · [[Restore]] · [[Dim]] · [[data]]

## DeltaTime {#ref-deltatime}
```
New:
````
#### See also
[[Read]] · [[Restore]] · [[Dim]] · [[data]]

## Declare {#ref-declare}

*Statement*

```syntax
Declare Sub *name* [CDecl] [Alias "*text*"] [([*parameter*, ...])]
Declare Function *name* [CDecl] [Alias "*text*"] [([*parameter*, ...])]
```

Announces a `SUB` or `FUNCTION` of the same file in QB mode. WasBas does not need the line, because a procedure can be
called before its body. It checks that the declaration matches the procedure.

#### Parameters
- *name* — the name of a `SUB` or `FUNCTION` in the same file.
- *parameter* — the parameters, as in the procedure's own first line. `CDecl` and `Alias` are accepted and ignored.

#### Errors
- Compile error [[WB2018]] when the file has no `SUB` or `FUNCTION` with that name and number of parameters.
- Compile error [[WB1019]] when `DECLARE` stands inside a procedure.

#### Remarks
- The QBasic editor wrote `DECLARE` lines on its own. Programs typed in from QBasic keep them, and WasBas checks them.

#### Example
```basic
'$DIALECT: QB
' DECLARE names a SUB before its body; the parameter list must match
DECLARE SUB Greet (who AS STRING)
Greet "Ada"
SUB Greet (who AS STRING)
    PRINT "Hello, "; who
END SUB
```
```output
Hello, Ada
```

#### See also
[[Sub]] · [[Function]] · [[WB2018]] · [[procedures]]

## Def FN {#ref-def}

*Statement*

```syntax
Def FN*name*[(*parameter*[, *parameter*]...)] = *expression*
```

Defines a one-line function in QB mode. Its name starts with `FN`, and a call writes the whole name, as in
`FNsq(3)`. The type of the result comes from the name's suffix or its `DEFINT` letter range.

#### Parameters
- *name* — the rest of the function name after `FN`, with an optional type suffix such as `$`.
- *parameter* — a parameter name, with an optional suffix or `As` clause.
- *expression* — the value of the function. It can use the parameters and every module variable.

#### Errors
- Compile error [[WB4107]] for a multi-line `DEF FN`: a `DEF FN` line without `=`, `EXIT DEF` or `END DEF`. Write a
  `FUNCTION` instead.
- Compile error [[WB1010]] when the name after `DEF` does not start with `FN`.
- Compile error [[WB4101]] for `DEF SEG`, which selects DOS memory.

#### Remarks
- A `DEF FN` function belongs to the module. A `FUNCTION` has its own variables and can have many lines; see
  [[Function]].

#### Example
```basic
'$DIALECT: QB
' DEF FN defines a one-line function; its name starts with FN
DEF FNsq(x) = x * x
DEF FNtag$(s$) = "<" + s$ + ">"
PRINT FNtag$("qb") + " " + LTRIM$(STR$(FNsq(1.5)))
```
```output
<qb> 2.25
```

#### See also
[[Function]] · [[DefInt]] · [[WB4107]] · [[procedures]]

## DefInt {#ref-defint}

*Statement*

```syntax
DefInt *letter*[-*letter*] [, *letter*[-*letter*]]...
DefLng *letter*[-*letter*] [, ...]
DefSng *letter*[-*letter*] [, ...]
DefDbl *letter*[-*letter*] [, ...]
DefStr *letter*[-*letter*] [, ...]
```

{{names DefLng, DefSng, DefDbl, DefStr}}

In QB mode, sets the type of names by their first letter:
- `DEFINT` gives `INTEGER` (a [[Short]]);
- `DEFLNG` gives `LONG` (an [[Integer]]);
- `DEFSNG` gives `SINGLE`;
- `DEFDBL` gives `DOUBLE`;
- `DEFSTR` gives `STRING`.

#### Parameters
- *letter* — a letter, or a range such as `I-N`. `A-Z` covers every name.

#### Remarks
- A name with a type suffix, or one declared with `As`, keeps that type.
- For any other name, the last DEF statement before the name that covers its first letter decides. Inside a `SUB` or
  `FUNCTION`, the DEF statements before the procedure count. Without one, the name is a `SINGLE`.
- `DEFINT A-Z` on the first lines makes every plain name an `INTEGER`. Many QBasic programs start that way.

#### Example
```basic
'$DIALECT: QB
' DEFINT I-K makes names that start with I, J or K INTEGER; other names stay SINGLE
DEFINT I-K
x = 2.75
i = x
PRINT "x is " + LTRIM$(STR$(x)) + ", i is " + LTRIM$(STR$(i))
```
```output
x is 2.75, i is 3
```

#### See also
[[Dim]] · [[Short]] · [[Single]] · [[types]]

## DeltaTime {#ref-deltatime}
````

- [ ] **Step 5: Erl and Error (e.md)**

Edit: `documentation/wasbas-manual/en/ref/e.md`

Old:
```
#### See also
[[ReDim]] · [[LBound]] · [[UBound]] · [[arrays]]

## Exception {#cls-exception}
```
New:
````
#### See also
[[ReDim]] · [[LBound]] · [[UBound]] · [[arrays]]

## Erl {#ref-erl}

*Function*

```syntax
Erl
```

In QB mode, gives the number of the last numbered line at or before the statement that raised the error. It gives 0
when no numbered line comes before that statement. Read it in an error handler.

#### Returns
A whole number.

#### Remarks
- Only line numbers count. A label with a name, such as `Handler:`, does not change `ERL`.
- `ERR` gives the number of the error. [[On]] names the handler, and [[Resume]] ends it.
- `Erl` exists only in QB mode. In the default dialect, [[RuntimeError.Line]] gives the line of any statement.

#### Example
```basic
'$DIALECT: QB
' ERL is the last line number at or before the failing statement
ON ERROR GOTO 900
d% = 0
10 PRINT "ten"
20 q% = 2 \ d%
PRINT "after 20"
END
900 PRINT "error " + LTRIM$(STR$(ERR)) + " near line " + LTRIM$(STR$(ERL))
RESUME NEXT
```
```output
ten
error 11 near line 20
after 20
```

#### See also
[[On]] · [[Resume]] · [[Error]] · [[RuntimeError.Line]] · [[errors]]

## Error {#ref-error}

*Statement*

```syntax
Error *number*
```

In QB mode, raises runtime error *number*, as if a statement had failed with it. An `On Error` handler can trap it.

#### Parameters
- *number* — the error number, a whole number from 1 to 255.

#### Errors
- Runtime error *number* itself. It stops the program when no handler traps it.
- Runtime error [[rt5]] (Illegal function call) when *number* is below 1 or above 255.

#### Remarks
- A number that has no text of its own is reported as `Runtime error` followed by the number.
- In the default dialect, `Throw New RuntimeError(number)` does the same. See [[RuntimeError]].
- [[On]] and [[Resume]] describe the handler.

#### Example
```basic runtime-error=13
'$DIALECT: QB
' ERROR n raises runtime error n
PRINT "checking"
ERROR 13
PRINT "never printed"
```
```output
checking
```

```basic
'$DIALECT: QB
' A handler traps the error that ERROR raises
ON ERROR GOTO Report
ERROR 42
PRINT "back again"
END
Report:
PRINT "error " + LTRIM$(STR$(ERR))
RESUME NEXT
```
```output
error 42
back again
```

#### See also
[[On]] · [[Resume]] · [[Erl]] · [[RuntimeError]] · [[errors]]

## Exception {#cls-exception}
````

- [ ] **Step 6: Integer QB remark (i.md) and Key (k.md)**

Edit: `documentation/wasbas-manual/en/ref/i.md`

Old:
```
- A whole-number literal is an `Integer` when it fits, and a [[Long]] otherwise. The other types are described in
  [[types]].
```
New:
```
- A whole-number literal is an `Integer` when it fits, and a [[Long]] otherwise. The other types are described in
  [[types]].
- In QB mode, `INTEGER` and the suffix `%` mean a 16-bit [[Short]], and `LONG` and the suffix `&` mean this `Integer`.
  QB programs run with `Option Checked On`, so an overflow raises error 6.
```

Edit: `documentation/wasbas-manual/en/ref/k.md`

Old:
```
title: KeyDown to KeyHit
summary: The keyboard builtins KeyDown and KeyHit, with their forms, key codes, rules and examples.
---

This part of the reference covers the two keyboard builtins whose name starts with K. Both take a key code, and the
codes are named with constants that start with `KEY_`. The complete list of key codes is in [[keys-colors]]. Each
entry gives the form, the rules and an example.

## KeyDown {#ref-keydown}
```
New:
````
title: Key to KeyHit
summary: The QB statement Key and the keyboard builtins KeyDown and KeyHit, with their forms, key codes, rules and examples.
---

This part of the reference covers the QB statement `Key` and the two keyboard builtins whose name starts with K. The
builtins take a key code, and the codes are named with constants that start with `KEY_`. The complete list of key
codes is in [[keys-colors]]. Each entry gives the form, the rules and an example.

## Key {#ref-key}

*Statement*

```syntax
Key On
Key Off
```

In QB mode, `KEY ON` and `KEY OFF` are accepted and do nothing. QBasic used them to show or hide the line of function
key labels at the bottom of the screen, and WasBas has no such line.

#### Errors
- Compile error [[WB4103]] for `KEY n, text` and `KEY LIST`, which define and list function keys.
- Compile error [[WB4104]] for `KEY(n) ON`, `KEY(n) OFF` and `KEY(n) STOP`, which turn on event trapping.

#### Remarks
- To react to a key, read [[InKey]] in a loop, or use [[KeyDown]] and [[KeyHit]] in a frame loop.

#### Example
```basic
'$DIALECT: QB
' KEY OFF hides QBasic's function key line; WasBas has none, so nothing changes
KEY OFF
PRINT "ready"
```
```output
ready
```

```basic error=WB4104
'$DIALECT: QB
' KEY(n) ON turns on event trapping, which QB mode does not support
KEY(1) ON
PRINT "ready"
```

#### See also
[[InKey]] · [[KeyDown]] · [[KeyHit]] · [[WB4104]]

## KeyDown {#ref-keydown}
````

- [ ] **Step 7: MID$ statement (m.md), On (o.md) and Print (p.md)**

Edit: `documentation/wasbas-manual/en/ref/m.md` (remark)

Old:
```
- `Mid` is a function. It cannot be the target of an assignment, so `Mid(s, 2, 1) = "x"` is not valid. Build a new string
  from [[Left]], `Mid` and `&` instead.
```
New:
```
- In the default dialect, `Mid` is a function. It cannot be the target of an assignment, so `Mid(s, 2, 1) = "x"` is not
  valid. Build a new string from [[Left]], `Mid` and `&` instead.
- In QB mode, `MID$(s$, start[, length]) = text` at the start of a statement overwrites characters of `s$` in place.
  It never changes the length of `s$`. It writes at most *length* characters and stops at the end of `s$`. A *start*
  past the end raises runtime error [[rt5]].
```

Edit: `documentation/wasbas-manual/en/ref/m.md` (QB example)

Old:
```
#### See also
[[Right]] · [[Left]] · [[InStr]] · [[Len]] · [[strings]]
```
New:
````
```basic
'$DIALECT: QB
' In QB mode, MID$ at the start of a statement overwrites characters in place
s$ = "abcdef"
MID$(s$, 2) = "XY"
PRINT s$
MID$(s$, 5) = "LONGER"
PRINT s$
```
```output
aXYdef
aXYdLO
```

#### See also
[[Right]] · [[Left]] · [[InStr]] · [[Len]] · [[strings]]
````

Edit: `documentation/wasbas-manual/en/ref/o.md` (syntax)

Old:
```
On [Local] Error GoTo *label* | 0
```
New:
```
On [Local] Error GoTo *label* | 0
On Error Resume Next
```

Edit: `documentation/wasbas-manual/en/ref/o.md` (remarks)

Old:
```
- [[GoSub]] describes the subroutine that `On ... GoSub` calls, and [[GoTo]] the jump to one label.
```
New:
```
- [[GoSub]] describes the subroutine that `On ... GoSub` calls, and [[GoTo]] the jump to one label.
- In an error handler, `ERR` gives the error number and [[Erl]] the line number. [[Resume]] ends the handler, and
  [[Error]] raises an error on purpose. `On Error Resume Next` skips every statement that fails. `On Error GoTo 0`
  inside a handler passes the error on to the caller's handler, or stops the program.
```

Edit: `documentation/wasbas-manual/en/ref/p.md` (syntax)

Old:
```
Print [*item*][*separator* *item*]... [;|,]
? [*item*]...
```
New:
```
Print [*item*][*separator* *item*]... [;|,]
? [*item*]...
Print Using *format*; *item* [; *item*]... [;]
```

Edit: `documentation/wasbas-manual/en/ref/p.md` (QB remarks)

Old:
```
- **The screen** is 80 columns wide. Text longer than that wraps onto the next screen row, but the printed stream keeps
  the text as one line.
```
New:
```
- **The screen** is 80 columns wide. Text longer than that wraps onto the next screen row, but the printed stream keeps
  the text as one line.
- **In QB mode** a number is written as QBasic writes it: a space or a minus sign, the number, and one space after it.
  A `Single` shows 7 digits and a `Double` 16, with no 0 before the point, so `PRINT 2 / 3` shows ` .6666667 `.
- **`Print Using`** works in QB mode. It writes the items through the fields of *format*:
  - `#` is a digit and `.` the decimal point; `,` before the point groups thousands;
  - `+` and `-` place the sign;
  - `$$` floats a dollar sign, `**` fills with stars, and `**$` does both;
  - `^^^^` writes an exponent;
  - `!` takes the first character of a string, `\ \` a string as wide as the field, and `&` a whole string;
  - `_` writes the next character as it is, and other characters are copied.
- **Print Using rules.**
  - A number too wide for its field is written in full after a `%`.
  - When there are more items than fields, the format starts again from the beginning.
  - An item of the wrong kind raises runtime error [[rt13]].
  - A format without a field, or a number field with more than 24 digit places, raises [[rt5]].
```

Edit: `documentation/wasbas-manual/en/ref/p.md` (QB example)

Old:
```
#### See also
[[Str]] · [[Input]] · [[LineInput]] · [[WB2101]]
```
New:
````
```basic
'$DIALECT: QB
' QB mode: numbers get a space on both sides; PRINT USING formats fields
PRINT 1; 2; "|"
PRINT 2 / 3; "|"
PRINT USING "[##.##]"; 3.14159
PRINT USING "[##.#]"; 123.4
PRINT USING "<##>"; 1; 22; 333
PRINT USING "[\  \]"; "Basic"
```
```output
 1  2 |
 .6666667 |
[ 3.14]
[%123.4]
< 1><22><%333>
[Basi]
```

#### See also
[[Str]] · [[Input]] · [[LineInput]] · [[Write]] · [[WB2101]]
````

- [ ] **Step 8: Resume and RuntimeError.Line and .File (r.md)**

Edit: `documentation/wasbas-manual/en/ref/r.md` (summary and intro)

Old:
```
summary: The entries from Randomize to RuntimeError, covering random numbers, DATA reading, array resizing, returns, strings, colours and the runtime error class.
---

This part of the reference covers the entries whose names run from Randomize to RuntimeError. It includes the random
number functions, the `Read` and `Restore` pair that reads `Data` items, `ReDim`, the `Return` statement, the string
functions `Replace`, `Right` and `RTrim`, the colour function `RGB`, and the `RuntimeError` class that a `Catch` receives.
```
New:
```
summary: The entries from Randomize to RuntimeError, covering random numbers, DATA reading, array resizing, Resume, returns, strings, colours and the runtime error class.
---

This part of the reference covers the entries whose names run from Randomize to RuntimeError. It includes the random
number functions, the `Read` and `Restore` pair that reads `Data` items, `ReDim`, the `Resume` statement of QB mode,
the `Return` statement, the string functions `Replace`, `Right` and `RTrim`, the colour function `RGB`, and the
`RuntimeError` class that a `Catch` receives.
```

Edit: `documentation/wasbas-manual/en/ref/r.md` (Resume)

Old:
```
#### See also
[[Read]] · [[Data]] · [[GoTo]]

## Return {#ref-return}
```
New:
````
#### See also
[[Read]] · [[Data]] · [[GoTo]]

## Resume {#ref-resume}

*Statement*

```syntax
Resume
Resume Next
Resume *label*
```

In QB mode, ends an error handler and goes on with the program:
- `Resume` runs the failing statement again;
- `Resume Next` goes on with the statement after it;
- `Resume label` continues at *label*.

#### Parameters
- *label* — a line label or line number in the same procedure. `Resume 0` is the same as `Resume`.

#### Errors
- Compile error [[WB2405]] when the procedure has no `On Error` statement.
- Runtime error [[rt20]] (Resume without error) when a `Resume` runs while no error is being handled.

#### Remarks
- `Resume` suits an error whose cause the handler can fix, as the example shows. Without a fix, the statement fails
  again and the handler runs again.
- When the error happened in a `SUB` without its own handler, the failing statement is the call of that `SUB`.
- [[On]] names the handler, [[Erl]] gives the line number, and [[Error]] raises an error on purpose.
- In the default dialect, `Try` and `Catch` handle errors. See [[Try]].

#### Example
```basic
'$DIALECT: QB
' RESUME runs the failing statement again after the handler fixed its cause
ON ERROR GOTO Fix
d% = 0
q% = 100 \ d%
PRINT "q is " + LTRIM$(STR$(q%))
END
Fix:
PRINT "fixing error " + LTRIM$(STR$(ERR))
d% = 4
RESUME
```
```output
fixing error 11
q is 25
```

```basic error=WB2405
'$DIALECT: QB
' RESUME needs an ON ERROR statement in the same procedure
PRINT "start"
RESUME NEXT
```

#### See also
[[On]] · [[Erl]] · [[Error]] · [[Try]] · [[errors]]

## Return {#ref-return}
````

Edit: `documentation/wasbas-manual/en/ref/r.md` (error list)

Old:
```
- The runtime errors that have text are 4, 5, 6, 7, 9, 11, 13, 28, 52, 53, 62, 91 and 1000. Error 3 has text too, but
  WasBas does not raise it.
```
New:
```
- The runtime errors that have text are 3, 4, 5, 6, 7, 9, 11, 13, 20, 28, 52, 53, 54, 55, 61, 62, 64, 67, 91 and 1000.
  Errors 3 and 20 come from `Return` and `Resume` in QB mode. No statement of this version raises 54, 55, 61, 64 or 67;
  they are there for the file statements of a later version.
- [[RuntimeError.Line]] and [[RuntimeError.File]] tell where the error was raised.
```

Edit: `documentation/wasbas-manual/en/ref/r.md` (RuntimeError See also)

Old:
```
#### See also
[[RuntimeError.New]] · [[RuntimeError.Number]] · [[exceptions]] · [[Exception]] · [[runtime-errors]]
```
New:
```
#### See also
[[RuntimeError.New]] · [[RuntimeError.Number]] · [[RuntimeError.Line]] · [[RuntimeError.File]] · [[exceptions]] ·
[[Exception]] · [[runtime-errors]]
```

Edit: `documentation/wasbas-manual/en/ref/r.md` (Line and File, at the end of the file)

Old:
```
#### See also
[[RuntimeError]] · [[RuntimeError.New]] · [[Read]]
```
New:
````
#### See also
[[RuntimeError]] · [[RuntimeError.New]] · [[Read]]

### RuntimeError.Line {#cls-runtimeerror-line}

```syntax
name.Line
```

A read-only `Integer` property with the line of the statement that raised the error.

#### Parameters
None. `Line` is a property, so write it without parentheses.

#### Errors
None.

#### Remarks
- An error inside a procedure gives the line inside the procedure, not the line of the call.
- For a `Throw`, the line is the line of the `Throw` statement.
- An error raised inside a built-in class, such as an empty [[Stack]], gives a line of the prelude file that
  [[RuntimeError.File]] names.

#### Example
```basic
' Line holds the line of the statement that raised the error
Dim scores(2) As Integer
Dim i As Integer = 3
Try
    scores(i) = 10
Catch e As RuntimeError
    Print "error " & e.Number & " on line " & e.Line
End Try
```
```output
error 9 on line 5
```

#### See also
[[RuntimeError]] · [[RuntimeError.File]] · [[RuntimeError.Number]] · [[Erl]]

### RuntimeError.File {#cls-runtimeerror-file}

```syntax
name.File
```

A read-only `String` property with the path of the source file of the statement that raised the error.

#### Parameters
None. `File` is a property, so write it without parentheses.

#### Errors
None.

#### Remarks
- The path is the one the project uses, such as `main.bas` or `src/util.bas`.
- An error raised inside a built-in collection names the prelude file, such as `@prelude/collections.bas`.

#### Example
```basic
' File names the source file of the statement that raised the error
Try
    Throw New RuntimeError(5)
Catch e As RuntimeError
    Print e.Number & " in " & e.File & " at line " & e.Line
End Try
```
```output
5 in main.bas at line 3
```

#### See also
[[RuntimeError]] · [[RuntimeError.Line]] · [[Import]]
````

Note: `[[Import]]` exists (P3 modules, `ref-import`). If the build reports it unknown, drop it from the line instead of adding an anchor.

- [ ] **Step 9: SByte, Short, Swap, System and the QB rules of Shared, Sleep, Str and String (s.md)**

Edit: `documentation/wasbas-manual/en/ref/s.md` (title, SByte)

Old:
```
title: Screen to Sub
summary: The keywords, builtins and prelude classes from Screen to Sub, with their forms, rules and examples.
---

This part of the reference covers every keyword, builtin and prelude class whose name starts with S. Each entry gives the form, the rules and an example.

## Screen {#ref-screen}
```
New:
````
title: SByte to System
summary: The keywords, builtins, types and prelude classes from SByte to System, with their forms, rules and examples.
---

This part of the reference covers every keyword, builtin and prelude class whose name starts with S. Each entry gives the form, the rules and an example.

## SByte {#ref-sbyte}

*Type*

```syntax
Dim *name* As SByte [= *value*]
```

An 8-bit whole number with a sign. Its values run from -128 to 127. A new `SByte` variable starts as 0.

#### Remarks
- Arithmetic on two `SByte` values gives an `SByte` and wraps around at the limits: 100 + 100 is -56, and the
  negation of -128 is -128 again. With `Option Checked On`, an overflow raises runtime error [[rt6]] instead.
- With a wider type on the other side, the result has the wider type. An `SByte` and a [[Byte]] give a [[Short]].
- Convert a wider value with [[CSByte]]. [[Byte]] describes the rules that all small whole-number types share.

#### Example
```basic
' SByte arithmetic wraps around at -128 and 127
Dim s As SByte = 100
Print s + s
Dim m As SByte = -128
Print -m
```
```output
-56
-128
```

#### See also
[[CSByte]] · [[Byte]] · [[Short]] · [[types]]

## Screen {#ref-screen}
````

Edit: `documentation/wasbas-manual/en/ref/s.md` (Shared syntax)

Old:
```
Dim Shared name [As type] [= value]
[Public | Private | Protected] Shared member
```
New:
```
Dim Shared name [As type] [= value]
[Public | Private | Protected] Shared member
Shared name [, name ...]
```

Edit: `documentation/wasbas-manual/en/ref/s.md` (Shared errors)

Old:
```
- A `Shared` initializer in a generic class is not supported in this build.
```
New:
```
- A `Shared` initializer in a generic class is not supported in this build.
- [[WB2134]] in QB mode when a `SHARED` statement stands at module level instead of inside a `SUB` or `FUNCTION`.
```

Edit: `documentation/wasbas-manual/en/ref/s.md` (Shared remark)

Old:
```
- At the top level of a program, `Dim Shared` and `Dim` declare the same kind of variable: a global that every procedure can read and write. The first example shows this.
```
New:
```
- At the top level of a program, `Dim Shared` and `Dim` declare the same kind of variable: a global that every procedure can read and write. The first example shows this.
- QB mode follows QBasic instead. A `SUB` or `FUNCTION` sees a module variable only when the module declares it with
  `DIM SHARED` or [[Common]], or when the procedure names it in a `SHARED` statement. The last example shows both.
```

Edit: `documentation/wasbas-manual/en/ref/s.md` (Shared QB example and callout, Short)

Old:
```
> [!QBASIC]
> QBasic needs `DIM SHARED` at the top of the module so that a `SUB` can see a module variable. WasBas procedures see every top-level variable without it, as the first example shows.

#### See also
[[Dim]] · [[Static]] · [[Class]] · [[Me]] · [[classes]]

## Sin {#ref-sin}
```
New:
````
```basic
'$DIALECT: QB
' QB mode: a SUB sees total through DIM SHARED and hits through its own SHARED statement
DIM SHARED total AS INTEGER
hits = 5
total = 10
AddUp 3
PRINT "total is " + LTRIM$(STR$(total)) + ", hits is " + LTRIM$(STR$(hits))
SUB AddUp (n AS INTEGER)
    SHARED hits
    total = total + n
    hits = hits + 1
END SUB
```
```output
total is 13, hits is 6
```

> [!QBASIC]
> QBasic needs `DIM SHARED` at the top of the module so that a `SUB` can see a module variable. QB mode keeps that rule,
> as the last example shows. Procedures of the default dialect see every top-level variable without it, as the first
> example shows.

#### See also
[[Dim]] · [[Static]] · [[Common]] · [[Class]] · [[Me]] · [[classes]]

## Short {#ref-short}

*Type*

```syntax
Dim *name* As Short [= *value*]
```

A 16-bit whole number. Its values run from -32768 to 32767. A new `Short` variable starts as 0. In QB mode, `INTEGER`
and the suffix `%` name this type.

#### Remarks
- Arithmetic on two `Short` values gives a `Short` and wraps around at the limits: 32767 + 1 is -32768. With
  `Option Checked On`, an overflow raises runtime error [[rt6]] instead.
- QB programs run with `Option Checked On`, so `a% = a% + 1` raises error 6 when `a%` is 32767, as in QBasic. In QB
  mode a whole-number literal that fits, such as `1`, is a `Short`.
- With a wider type on the other side, the result has the wider type. In the default dialect `h + 1` is an `Integer`,
  because the literal 1 is an `Integer` there.
- Convert a wider value with [[CShort]]. In QB mode `CINT` gives a `Short` too. [[Byte]] describes the rules that all
  small whole-number types share.

#### Example
```basic
' Short wraps around at 32767; with an Integer on one side the sum is an Integer
Dim h As Short = 32767
Print h + CShort(1)
Print h + 1
```
```output
-32768
 32768
```

```basic runtime-error=6
'$DIALECT: QB
' In QB mode INTEGER is a Short, and overflow is checked: 32767 + 1 raises error 6
a% = 32767
PRINT "a% is " + LTRIM$(STR$(a%))
a% = a% + 1
```
```output
a% is 32767
```

#### See also
[[CShort]] · [[Integer]] · [[UShort]] · [[Byte]] · [[types]]

## Sin {#ref-sin}
````

Edit: `documentation/wasbas-manual/en/ref/s.md` (Sleep callout)

Old:
```
> [!QBASIC]
> QBasic's `SLEEP` counts seconds, not milliseconds. `SLEEP 1` waits one second in QBasic and one millisecond in WasBas.
```
New:
```
> [!QBASIC]
> QBasic's `SLEEP` counts seconds, not milliseconds. `SLEEP 1` waits one second in QBasic and one millisecond in WasBas.
> In QB mode, `SLEEP n` counts seconds as QBasic does, but a key press does not end it early. `SLEEP` and `SLEEP 0`
> wait until a key is pressed and use that key up, so [[InKey]] does not see it.
```

Edit: `documentation/wasbas-manual/en/ref/s.md` (Str remark)

Old:
```
- The text has no leading space. [[Print]] writes a space before a positive number, so `Print 5` shows ` 5`, while `Str(5)` is `"5"`.
```
New:
```
- The text has no leading space. [[Print]] writes a space before a positive number, so `Print 5` shows ` 5`, while `Str(5)` is `"5"`.
- In QB mode, `STR$` gives the text that QBasic gives: a space or a minus sign, then the number, with 7 digits for a
  `Single`, 16 for a `Double` and no 0 before the point. `STR$(5)` is `" 5"` and `STR$(.5)` is `" .5"`.
  `LTRIM$(STR$(n))` drops the space.
```

Edit: `documentation/wasbas-manual/en/ref/s.md` (Str QB example and callout)

Old:
```
> [!QBASIC]
> QBasic's `STR$` puts a leading space before a positive number. WasBas's `Str` does not add one.
```
New:
````
```basic
'$DIALECT: QB
' In QB mode STR$ keeps QBasic's sign space and digits
PRINT "[" + STR$(5) + "][" + STR$(-5) + "][" + STR$(.5) + "]"
PRINT "[" + STR$(2 / 3) + "][" + STR$(2# / 3) + "]"
PRINT "Score: " + LTRIM$(STR$(100))
```
```output
[ 5][-5][ .5]
[ .6666667][ .6666666666666666]
Score: 100
```

> [!QBASIC]
> QBasic's `STR$` puts a leading space before a positive number. WasBas's `Str` adds none in the default dialect, and
> QB mode keeps QBasic's space, as the second example shows.
````

Edit: `documentation/wasbas-manual/en/ref/s.md` (String QB remark)

Old:
```
- [[Space]] is the same as `String` with the code 32.
```
New:
```
- [[Space]] is the same as `String` with the code 32.
- In QB mode, `STRING$(n, code)` takes a code from 0 to 255 of code page 437, as [[Chr]] does there. Another code
  raises runtime error [[rt5]].
```

Edit: `documentation/wasbas-manual/en/ref/s.md` (Swap and System, at the end of the file)

Old:
```
[[Function]] · [[Return]] · [[Exit]] · [[Static]] · [[Optional]] · [[ByRef]] · [[procedures]] · [[lambdas]]
```
New:
````
[[Function]] · [[Return]] · [[Exit]] · [[Static]] · [[Optional]] · [[ByRef]] · [[procedures]] · [[lambdas]]

## Swap {#ref-swap}

*Statement*

```syntax
Swap *variable1*, *variable2*
```

In QB mode, exchanges the values of two variables of the same type: numbers, strings, array elements or TYPE values.

#### Parameters
- *variable1*, *variable2* — two variables, array elements or TYPE fields of the same type.

#### Errors
- Compile error [[WB2135]] when the two types differ, as in `SWAP a%, b&`.

#### Remarks
- A `STRING * n` variable and a `STRING` can be swapped. The fixed one keeps its length and pads or cuts the text.
- In the default dialect, exchange two values through a third variable.

#### Example
```basic
'$DIALECT: QB
' SWAP exchanges two variables of the same type
a% = 1: b% = 2
SWAP a%, b%
l$ = "left": r$ = "right"
SWAP l$, r$
PRINT "a% is " + LTRIM$(STR$(a%)) + ", b% is " + LTRIM$(STR$(b%))
PRINT l$; " "; r$
```
```output
a% is 2, b% is 1
right left
```

```basic error=WB2135
'$DIALECT: QB
' SWAP needs two variables of the same type; a% is INTEGER and b& is LONG
a% = 1: b& = 2
SWAP a%, b&
```

#### See also
[[Dim]] · [[Short]] · [[WB2135]]

## System {#ref-system}

*Statement*

```syntax
System
```

In QB mode, ends the program, as [[End]] does. QBasic returned to DOS with it.

#### Remarks
- No statement after `SYSTEM` runs.

#### Example
```basic
'$DIALECT: QB
' SYSTEM ends the program, as END does
FOR i% = 1 TO 5
    PRINT "step " + LTRIM$(STR$(i%))
    IF i% = 2 THEN SYSTEM
NEXT i%
PRINT "never printed"
```
```output
step 1
step 2
```

#### See also
[[End]] · [[Stop]]
````

- [ ] **Step 10: UShort (u.md), Write (w.md) and the errors chapter**

Edit: `documentation/wasbas-manual/en/ref/u.md` (title and intro)

Old:
```
title: UBound to Until
summary: The builtins and keyword from UBound to Until, with their forms, rules and examples.
---

This part of the reference covers every builtin and keyword whose name starts with U: the array function `UBound`, the
string function `UCase`, and the `Until` keyword of the `Do` loop. Each entry gives the form, the rules and an example.
```
New:
```
title: UBound to UShort
summary: The builtins, keyword and type from UBound to UShort, with their forms, rules and examples.
---

This part of the reference covers every builtin, keyword and type whose name starts with U: the array function
`UBound`, the string function `UCase`, the `Until` keyword of the `Do` loop, and the type `UShort`. Each entry gives the
form, the rules and an example.
```

Edit: `documentation/wasbas-manual/en/ref/u.md` (UShort, at the end of the file)

Old:
```
#### See also
[[Do]] · [[Loop]] · [[While]] · [[loops]]
```
New:
````
#### See also
[[Do]] · [[Loop]] · [[While]] · [[loops]]

## UShort {#ref-ushort}

*Type*

```syntax
Dim *name* As UShort [= *value*]
```

A 16-bit whole number without a sign. Its values run from 0 to 65535. A new `UShort` variable starts as 0.

#### Remarks
- Arithmetic on two `UShort` values gives a `UShort` and wraps around at the limits: 0 - 1 is 65535. With
  `Option Checked On`, an overflow raises runtime error [[rt6]] instead.
- A `UShort` and a [[Short]] give an `Integer`, the narrowest type that holds both ranges.
- Convert a wider value with [[CUShort]]. [[Byte]] describes the rules that all small whole-number types share.

#### Example
```basic
' UShort runs from 0 to 65535 and wraps around below 0
Dim u As UShort = 0
Print u - CUShort(1)
```
```output
 65535
```

#### See also
[[CUShort]] · [[Short]] · [[Byte]] · [[types]]
````

Edit: `documentation/wasbas-manual/en/ref/w.md` (title and intro)

Old:
```
title: Wend to Width
summary: The While loop, its closing keyword Wend, and the Width statement, with their forms, rules and examples.
---

This part of the reference covers the `While … Wend` loop with its closing keyword `Wend`, and the `Width` statement that
sets the size of the text screen. Each entry gives the form, the rules and an example.
```
New:
```
title: Wend to Write
summary: The While loop, its closing keyword Wend, the Width statement and the QB statement Write, with their forms, rules and examples.
---

This part of the reference covers the `While … Wend` loop with its closing keyword `Wend`, the `Width` statement that
sets the size of the text screen, and the `Write` statement of QB mode. Each entry gives the form, the rules and an
example.
```

Edit: `documentation/wasbas-manual/en/ref/w.md` (Write, at the end of the file)

Old:
```
#### See also
[[Cls]] · [[Print]] · [[Locate]] · [[Color]] · [[screen]]
```
New:
````
#### See also
[[Cls]] · [[Print]] · [[Locate]] · [[Color]] · [[screen]]

## Write {#ref-write}

*Statement*

```syntax
Write [*item* [, *item*]...]
```

In QB mode, writes its items on one line, separated by commas. Strings are written in double quotes, and numbers
without the spaces that [[Print]] adds. `WRITE` with no item writes an empty line.

#### Parameters
- *item* — a number or a string.

#### Errors
- Compile error [[WB4001]] for `WRITE #`, which writes to a file. This version has no file statements.

#### Remarks
- Numbers use the QB number text: 7 digits for a `SINGLE`, 16 for a `DOUBLE`, and no 0 before the point.
- QBasic wrote data files with `WRITE #` and read them back with `INPUT #`. On the screen, `WRITE` shows the same line.

#### Example
```basic
'$DIALECT: QB
' WRITE separates items with commas, quotes strings and adds no spaces
a% = 5: b = -2.5: c$ = "hi"
WRITE a%, b, c$
WRITE "x", 1 / 4
```
```output
5,-2.5,"hi"
"x",.25
```

#### See also
[[Print]] · [[Str]]
````

Edit: `documentation/wasbas-manual/en/22-errors.md`

Old:
```
Programs written for the QBASIC dialect use `On Error` and `Resume`. They work only in QB mode, which `'$DIALECT: QB` on
line 1 selects. In a file of the default dialect, `On Error` is error WB4004, and `Try` and `Catch` handle the errors.
```
New:
```
Programs written for the QBASIC dialect use `On Error` and `Resume`. They work only in QB mode, which `'$DIALECT: QB` on
line 1 selects. [[On]], [[Resume]], [[Erl]] and [[Error]] describe them. In a file of the default dialect, `On Error` is
error [[WB4004]], and `Try` and `Catch` handle the errors.
```

- [ ] **Step 11: Rebuild the HTML and check coverage, examples and freshness**

```bash
node scripts/wasbas-manual/build.mjs --html-only
```

Expected:
- `wasbas-manual: wrote ui/wasbas-manual (… files, … examples)`. The example count is 32 higher than before (dry run: 1288 to 1320).
- Exit code 0 and no `wasbas-manual: <file>:<line>:` error lines.
  - A `name 'x' already points to …` error means an anchor is duplicated. Fix the entry, not the anchor rules.
- `pending link` lines name only these 15 targets, which E3c writes: WB1033, WB2017, WB2018, WB2133, WB2134, WB2135, WB2405, WB4004, WB4101, WB4103, WB4104, WB4106, WB4107, WB4108 and rt20.

```bash
go test ./internal/wasbas/manual -run '(?i)(TestCoverage|TestExamples|TestFresh)' -v -count=1
```

Expected:
- `--- PASS: TestCoverage` with `coverage is partial: 21 of … names have no entry`.
- `first missing: rt20, rt54, rt55, rt61, rt64, rt67, wb1033, wb1034, wb2017, wb2018, wb2133, wb2134, wb2135, wb2405, wb4004, wb4101, wb4103, wb4104, wb4106, wb4107`.
- `--- PASS: TestExamples`, including every new example. `--- PASS: TestFresh`.
- `ok  	aurago/internal/wasbas/manual`.
- If an example fails, the test names `documentation/wasbas-manual/<file>:<line>`. Fix that example and run Step 11 again.

```bash
git status --porcelain -- ui/wasbas-manual
```

Expected: modified files under `ui/wasbas-manual/` (`index.json`, `examples.json`, the reference pages and the search data). The commit in Step 12 takes every listed path through `$(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)`.

- [ ] **Step 12: Change analysis and commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```

Expected:
- No Go or JS symbol changed, only Markdown and generated handbook files.
- Risk is LOW. `partial: true` or `truncated: true` means run it again.

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas): QB reference entries in the handbook (P4b E3b)" -- documentation/wasbas-manual/en/ref/b.md documentation/wasbas-manual/en/ref/c.md documentation/wasbas-manual/en/ref/d.md documentation/wasbas-manual/en/ref/e.md documentation/wasbas-manual/en/ref/i.md documentation/wasbas-manual/en/ref/k.md documentation/wasbas-manual/en/ref/m.md documentation/wasbas-manual/en/ref/o.md documentation/wasbas-manual/en/ref/p.md documentation/wasbas-manual/en/ref/r.md documentation/wasbas-manual/en/ref/s.md documentation/wasbas-manual/en/ref/u.md documentation/wasbas-manual/en/ref/w.md documentation/wasbas-manual/en/22-errors.md $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```

Expected: one new commit on `main` with exactly these paths, and exit code 0.

### Task E3c: QB compile and runtime error entries, complete handbook coverage

**Owner:** docs-agent, batch 7, runs after E3b. This task closes P4b.

**Files:**
- Modify: `documentation/wasbas-manual/en/appendix/a-compile-errors.md` (code ranges, 15 entries)
- Modify: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md` (QB paragraph, table, rt6 notes, 6 entries)
- Modify: `documentation/wasbas-manual/en/appendix/e-differences.md` (QB notes, section "QB mode")
- Modify: `documentation/wasbas-manual/manual.json` (language P4b, coverage complete)
- Modify: `scripts/wasbas-manual/pdf.mjs` (`MAX_PAGES` 1000 to 1500, dry-run fix F-E3c-1)
- Modify (generated): `ui/wasbas-manual/` (full build: HTML, index, examples, toc, screenshots, PDF, build.json)
- Test: no test file changes. The manual tests `TestCoverage` (complete), `TestExamples`, `TestFresh` and `TestHashPin` cover the task.

**Minimal tests (Part 0 §12, E3 row):**
- manual `TestCoverage` with coverage complete;
- `TestFresh` after the full build;
- `TestExamples` for the 34 new examples (30 in appendix A, 2 in B, 2 in E).

Step 9 is the batch 7 close and runs once.

**Tests this task breaks:** none. From Step 1 to Step 7, `TestCoverage` and `TestFresh` fail on purpose. Step 8 shows them green.

E3c changes no Go or JS function. Its one code edit is the constant `MAX_PAGES` in `scripts/wasbas-manual/pdf.mjs` (Step 7), which has its own impact check.

- [ ] **Step 1: Switch the handbook to complete coverage and watch TestCoverage fail**

Edit: `documentation/wasbas-manual/manual.json`

Old:
```
  "language": "WasBas P4a",
  "coverage": "partial",
```

New:
```
  "language": "WasBas P4b",
  "coverage": "complete",
```

```bash
go test ./internal/wasbas/manual -run '(?i)(TestCoverage)' -count=1
```
Expected: FAIL with exactly 21 lines `no handbook entry for <name>`, in the order of `ExpectedNames`. The names are:
- rt20, rt54, rt55, rt61, rt64, rt67;
- wb1033, wb1034, wb2017, wb2018, wb2133, wb2134, wb2135, wb2405;
- wb4004, wb4101, wb4103, wb4104, wb4106, wb4107, wb4108.

If any other name is listed, E3a or E3b is not fully applied. Stop and report it.

- [ ] **Step 2: Appendix A, code ranges**

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md` (code ranges)

Old:
```
| WB1001–WB1032 | reading the program text | invalid characters and literals, blocks without their end, `Exit` or `Continue` outside their block |
| WB2001–WB2016 | naming and declaring | undeclared or duplicate names, labels, declarations without a type, the arguments of a call |
| WB2101–WB2132 | checking types | type mismatches, operators, conversions, arrays, constants, `For` and `For Each` loops |
| WB2201–WB2221 | checking classes | inheritance, interfaces, constructors, operators, enums, properties, lambdas, type arguments |
| WB2301 | expanding generics | an error inside one use of a generic class or function |
| WB2401–WB2404 | checking exceptions | `Throw`, `Catch`, and jumps into or out of `Try` blocks |
| WB3001–WB3204 | looking for likely mistakes | the warnings: unused variables, unreachable code, implicit rounding, `ByRef` aliasing |
| WB4001–WB4003 | checking the language level | features this version of WasBas does not support, the structure of modules |
```

New:
```
| WB1001–WB1034 | reading the program text | invalid characters and literals, blocks without their end, `Exit` or `Continue` outside their block, `Option Base` and `'$DIALECT` lines |
| WB2001–WB2018 | naming and declaring | undeclared or duplicate names, labels, declarations without a type, the arguments of a call, QB suffixes, `DECLARE` lines |
| WB2101–WB2135 | checking types | type mismatches, operators, conversions, arrays, constants, `For` and `For Each` loops, fixed-length strings, `Shared`, `Swap` |
| WB2201–WB2221 | checking classes | inheritance, interfaces, constructors, operators, enums, properties, lambdas, type arguments |
| WB2301 | expanding generics | an error inside one use of a generic class or function |
| WB2401–WB2405 | checking exceptions | `Throw`, `Catch`, jumps into or out of `Try` blocks, and `Resume` without `On Error` |
| WB3001–WB3204 | looking for likely mistakes | the warnings: unused variables, unreachable code, implicit rounding, `ByRef` aliasing |
| WB4001–WB4108 | checking the language level | features this version of WasBas does not support, the structure of modules, QB-only forms, QBasic features WasBas does not have |
```

- [ ] **Step 3: Appendix A, the 15 entries**

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md` (WB1033, WB1034)

Old:
````
## WB2001 {#wb-2001}
````

New:
````
## WB1033 {#wb-1033}

{{diagnostic WB1033}}

#### Cause
An `OPTION BASE` statement in a QB file gives a value other than 0 or 1. `OPTION BASE` sets the lower bound of the
arrays that the file declares without one, and QBasic allows only these two values. The setting applies to the whole
file, so a second `OPTION BASE` with another value than the first gives WB1033 as well. In a file of the default
dialect, `Option Base` gives [[WB4004]] instead.

```basic error=WB1033
'$DIALECT: QB
' OPTION BASE takes 0 or 1
OPTION BASE 2
DIM scores(3) AS INTEGER
PRINT LBOUND(scores)
```

#### Fix
Write `OPTION BASE 0` or `OPTION BASE 1`. For another lower bound, give both bounds in the `DIM` statement, as in
`DIM scores(2 TO 5)`.

```basic
'$DIALECT: QB
' OPTION BASE 1 makes the arrays of the file start at index 1
OPTION BASE 1
DIM scores(3) AS INTEGER
PRINT "first index " + LTRIM$(STR$(LBOUND(scores)))
```
```output
first index 1
```

## WB1034 {#wb-1034}

{{diagnostic WB1034}}

#### Cause
The metacommand `'$DIALECT` stands on a line other than line 1. A file chooses its dialect with its first line only,
so this line has no effect, and the checker reports it. A comment or an empty line above it counts as a line too. The
file keeps the dialect of the project, which is the default dialect unless `wasbas.json` says `"dialect": "qb"`.

```basic error=WB1034
' report printer
'$DIALECT: QB
PRINT "hello"
```

#### Fix
Move the `'$DIALECT` line to line 1, above every comment:

```basic
'$DIALECT: QB
' report printer
PRINT "hello"
```
```output
hello
```

## WB2001 {#wb-2001}
````

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md` (WB2017, WB2018)

Old:
````
## WB2101 {#wb-2101}
````

New:
````
## WB2017 {#wb-2017}

{{diagnostic WB2017}}

#### Cause
In a QB file, a name that is declared with `AS`, such as `DIM count AS INTEGER`, keeps that type. You may write it
without a suffix, or with the suffix of its own type, as in `count%`. A suffix of another type gives WB2017, and
QBasic rejects that form too. `{name}` is the name, `{type}` the declared type, and `{suffix}` the suffix that you
wrote. The message uses the WasBas type names, so a QB `INTEGER` appears as `Short` and a QB `LONG` as `Integer`.

```basic error=WB2017
'$DIALECT: QB
' count is an INTEGER, and ! is the suffix of SINGLE
DIM count AS INTEGER
count = 5
count! = 2.5
```

#### Fix
Give the other value a name of its own:

```basic
'$DIALECT: QB
' ratio! is a SINGLE with its own name
DIM count AS INTEGER
count = 5
ratio! = 2.5
PRINT "count is " + LTRIM$(STR$(count)) + ", ratio is " + LTRIM$(STR$(ratio!))
```
```output
count is 5, ratio is 2.5
```

## WB2018 {#wb-2018}

{{diagnostic WB2018}}

#### Cause
A `DECLARE` line in a QB file names a `SUB` or a `FUNCTION` that the file does not define in that form. The checker
compares the kind and, when the `DECLARE` line has a parameter list, the number of parameters. `{kind}` is `SUB` or
`FUNCTION`, as the `DECLARE` line says, and `{name}` is the name. WasBas finds every procedure of the file without a
`DECLARE` line. The line documents the procedure, and the check keeps it correct.

```basic error=WB2018
'$DIALECT: QB
' The DECLARE line names two parameters, and the SUB has one
DECLARE SUB Greet (who AS STRING, times AS INTEGER)
Greet "Ada"
SUB Greet (who AS STRING)
    PRINT "Hello, "; who
END SUB
```

#### Fix
Make the `DECLARE` line match the procedure, or remove it:

```basic
'$DIALECT: QB
' The DECLARE line matches the SUB
DECLARE SUB Greet (who AS STRING)
Greet "Ada"
SUB Greet (who AS STRING)
    PRINT "Hello, "; who
END SUB
```
```output
Hello, Ada
```

## WB2101 {#wb-2101}
````

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md` (WB2133, WB2134, WB2135)

Old:
````
## WB2201 {#wb-2201}
````

New:
````
## WB2133 {#wb-2133}

{{diagnostic WB2133}}

#### Cause
A fixed-length string, `STRING * n`, stands where it is not allowed, or its length is not a constant from 1 to 32767.
The variables of `DIM`, `STATIC`, `SHARED` and `COMMON` statements may be fixed-length strings, and so may `TYPE`
fields and array elements. A parameter may not. A fixed-length string pads every text that you store in it with
spaces, or cuts it, to its length.

```basic error=WB2133
'$DIALECT: QB
' A parameter cannot be a fixed-length string
SUB ShowWord (item AS STRING * 8)
    PRINT "["; item; "]"
END SUB
```

#### Fix
Declare the parameter as a plain `STRING`. You can still pass a fixed-length string to it, and the procedure gets its
text with the padding:

```basic
'$DIALECT: QB
' The parameter is a plain STRING, and the variable keeps its fixed length
DIM word AS STRING * 8
word = "total"
ShowWord word
SUB ShowWord (item AS STRING)
    PRINT "["; item; "]"
END SUB
```
```output
[total   ]
```

## WB2134 {#wb-2134}

{{diagnostic WB2134}}

#### Cause
A `SHARED` statement stands at the module level of a QB file. `SHARED` belongs inside a `SUB` or a `FUNCTION`, where
it names the module variables that the procedure uses. At the module level, `DIM SHARED` shares a variable with every
procedure of the file.

```basic error=WB2134
'$DIALECT: QB
' SHARED at the module level
SHARED total
total = 1
PRINT total
```

#### Fix
Declare the variable with `DIM SHARED` at the module level:

```basic
'$DIALECT: QB
' DIM SHARED gives every SUB of the file access to total
DIM SHARED total AS INTEGER
total = 1
AddOne
PRINT "total is " + LTRIM$(STR$(total))
SUB AddOne
    total = total + 1
END SUB
```
```output
total is 2
```

## WB2135 {#wb-2135}

{{diagnostic WB2135}}

#### Cause
`SWAP` exchanges the values of two variables, and both must have the same type. `{left}` and `{right}` are the two
types, with their WasBas names: a QB `INTEGER` is `Short`, a `LONG` is `Integer`, and a `SINGLE` is `Single`.

```basic error=WB2135
'$DIALECT: QB
' a% is an INTEGER and b& is a LONG
a% = 1
b& = 2
SWAP a%, b&
```

#### Fix
Give both variables the same type:

```basic
'$DIALECT: QB
' Both variables are INTEGER
a% = 1
b% = 2
SWAP a%, b%
PRINT "a% is " + LTRIM$(STR$(a%)) + ", b% is " + LTRIM$(STR$(b%))
```
```output
a% is 2, b% is 1
```

## WB2201 {#wb-2201}
````

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md` (WB2405)

Old:
````
## WB3001 {#wb-3001}
````

New:
````
## WB2405 {#wb-2405}

{{diagnostic WB2405}}

#### Cause
A `Resume` statement stands in a procedure, or in the module-level code, that has no `On Error` statement. `Resume`
ends the handling of an error, so it belongs in the handler that `On Error GoTo` names. `{stmt}` is `Resume` or
`Resume Next`. A `Resume` with a label is reported as `Resume`. Any `On Error` statement in the same procedure
satisfies the check, `On Error GoTo 0` included. A `Resume` that runs while no error is being handled raises [[rt20]].

```basic error=WB2405
'$DIALECT: QB
' RESUME NEXT without ON ERROR
PRINT "start"
RESUME NEXT
```

#### Fix
Install a handler with `ON ERROR GOTO`, and put the `RESUME` into it. `END` keeps the main code out of the handler:

```basic
'$DIALECT: QB
' The handler runs after the error, and RESUME NEXT goes on after ERROR
ON ERROR GOTO Handler
PRINT "start"
ERROR 5
PRINT "after the error"
END
Handler:
PRINT "handled error " + LTRIM$(STR$(ERR))
RESUME NEXT
```
```output
start
handled error 5
after the error
```

The entry [[On]] describes `On Error`, and the entry [[Resume]] describes `Resume`.

## WB3001 {#wb-3001}
````

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md` (WB4004 to WB4108)

Old:
````
## WB5001 {#wb-5001}
````

New:
````
## WB4004 {#wb-4004}

{{diagnostic WB4004}}

#### Cause
A file of the default dialect uses a form that works only in QB mode. `{feature}` names it:

- `GoSub`;
- `On ... GoTo`, which also stands for `On ... GoSub`;
- `On Error`;
- `Option Base`;
- a type suffix on a declared name, such as `Type suffix '%'` for `Dim total%`.

A suffix on the use of a name gives [[WB4001]] instead.

```basic error=WB4004
GoSub Greet
End
Greet:
Print "hello"
Return
```

#### Fix
Put `'$DIALECT: QB` on line 1, so that the file runs in QB mode:

```basic
'$DIALECT: QB
' GOSUB works in QB mode
GOSUB Greet
END
Greet:
PRINT "hello"
RETURN
```
```output
hello
```

In the default dialect, write the WasBas form instead, such as a `Sub` for the subroutine. Appendix [[differences]]
lists each form with its replacement.

## WB4101 {#wb-4101}

{{diagnostic WB4101}}

#### Cause
A QB file uses a QBasic feature that reads or writes the memory or the hardware ports of a DOS computer. The features
are `PEEK`, `POKE`, `INP`, `OUT`, `WAIT`, `DEF SEG`, `BLOAD`, `BSAVE`, `VARPTR`, `VARPTR$`, `VARSEG`, `SADD`,
`SETMEM`, `INTERRUPT`, `INTERRUPTX`, `CALL ABSOLUTE`, `CALL INTERRUPT` and `CALL INTERRUPTX`. A WasBas program has no
such memory and no ports. `{feature}` names the feature.

```basic error=WB4101
'$DIALECT: QB
' POKE writes to DOS memory
POKE 100, 1
```

#### Fix
Keep the values in variables or arrays of the program:

```basic
'$DIALECT: QB
' An array takes the place of the memory cells
DIM cells(255) AS INTEGER
cells(100) = 1
PRINT "stored " + LTRIM$(STR$(cells(100)))
```
```output
stored 1
```

## WB4103 {#wb-4103}

{{diagnostic WB4103}}

#### Cause
A QB file uses a QBasic feature that needs DOS or a device that WasBas does not have. `{feature}` names it. The
features are:

- the program and disk statements `CHAIN`, `RUN`, `SHELL`, `ENVIRON`, `FILES`, `CHDIR`, `MKDIR`, `RMDIR` and `NAME`;
- `CLEAR`, `TRON`, `TROFF`, `IOCTL`, `VIEW PRINT` and the metacommand `'$INCLUDE`;
- the `KEY` statements that define or list the function keys, such as `KEY 1, text` and `KEY LIST`;
- `DATE$`, `TIME$`, `PEN`, `STRIG` and `STICK`;
- the functions `ENVIRON$`, `COMMAND$`, `FRE`, `ERDEV`, `ERDEV$`, `IOCTL$`, `CSRLIN` and `POS`.

`KEY ON` and `KEY OFF` are allowed and do nothing. `KEY(n)` gives [[WB4104]].

```basic error=WB4103
'$DIALECT: QB
' KEY 1 would put a text on the F1 key
KEY 1, "HELP"
PRINT "press F1"
```

#### Fix
Remove the statement. To react to a key, read it with `INKEY$`, which returns an empty text when no key is waiting:

```basic
'$DIALECT: QB
' INKEY$ reads a key without waiting
k$ = INKEY$
IF k$ = "" THEN PRINT "no key pressed"
```
```output
no key pressed
```

## WB4104 {#wb-4104}

{{diagnostic WB4104}}

#### Cause
A QB file uses event trapping. The forms are:

- `ON KEY`, `ON TIMER`, `ON PLAY`, `ON STRIG`, `ON COM`, `ON PEN` and `ON UEVENT`;
- the switches `TIMER ON`, `PLAY ON` and `STRIG ON`, and their `OFF` and `STOP` forms;
- `KEY(n)`, `COM(n)` and `STRIG(n)`.

Event trapping runs a subroutine between two statements when the event happens, and WasBas has no such mechanism.
`{feature}` names the form.

```basic error=WB4104
'$DIALECT: QB
' ON TIMER would run Tick every second
ON TIMER(1) GOSUB Tick
TIMER ON
END
Tick:
PRINT "tick"
RETURN
```

#### Fix
Check for the event yourself, in a loop. `INKEY$` tells you whether a key is waiting, and `SLEEP` and `TIMER` measure
the time. This loop prints a tick each second:

```basic
'$DIALECT: QB
' SLEEP 1 waits one second in QB mode
FOR n% = 1 TO 3
    SLEEP 1
    PRINT "tick " + LTRIM$(STR$(n%))
NEXT
```
```output
tick 1
tick 2
tick 3
```

## WB4106 {#wb-4106}

{{diagnostic WB4106}}

#### Cause
In a QB file, a name is used as an array, as in `x(2)`, and also as a plain variable. In QBasic, the variable `x` and
the array `x()` are two different things. QB mode gives each name one meaning, and it reports the use that does not
fit. `{name}` is the name.

```basic error=WB4106
'$DIALECT: QB
' x is a variable, and x(2) uses it as an array
x = 1
PRINT x(2)
```

#### Fix
Give the array a name of its own:

```basic
'$DIALECT: QB
' The array xs has its own name
x = 1
DIM xs(3)
xs(2) = 7
PRINT "x is " + LTRIM$(STR$(x)) + ", xs(2) is " + LTRIM$(STR$(xs(2)))
```
```output
x is 1, xs(2) is 7
```

## WB4107 {#wb-4107}

{{diagnostic WB4107}}

#### Cause
A `DEF FN` function in a QB file has a body of several lines that ends with `END DEF`. QB mode supports only the
single-line form, `DEF FNname(parameters) = expression`. The checker reports the `DEF FN` line and skips the lines up
to `END DEF`. An `EXIT DEF` or an `END DEF` outside such a body gives WB4107 as well.

```basic error=WB4107
'$DIALECT: QB
' A DEF FN with a body of several lines
DEF FNtwice(n)
    FNtwice = n * 2
END DEF
PRINT FNtwice(4)
```

#### Fix
Write the function in one line. A function that needs several statements becomes a `FUNCTION`:

```basic
'$DIALECT: QB
' A single-line DEF FN
DEF FNtwice(n) = n * 2
PRINT "twice 4 is " + LTRIM$(STR$(FNtwice(4)))
```
```output
twice 4 is 8
```

## WB4108 {#wb-4108}

{{diagnostic WB4108}}

#### Cause
A QB file prints to a printer with `LPRINT`, `LPRINT USING` or `WIDTH LPRINT`, or asks for the position of the print
head with `LPOS`. WasBas has no printer. `{feature}` names the word.

```basic error=WB4108
'$DIALECT: QB
' LPRINT sends the text to a printer
LPRINT "report"
```

#### Fix
Print to the screen with `PRINT` or `PRINT USING`:

```basic
'$DIALECT: QB
' PRINT shows the text on the screen
PRINT "report"
```
```output
report
```

## WB5001 {#wb-5001}
````

- [ ] **Step 4: Appendix B, On Error, the table, the rt6 notes and six entries**

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md` (On Error)

Old:
```
A runtime error stops the program at the statement that raised it. No later statement runs. A `Try` block can catch
most runtime errors, as chapter [[errors]] describes, and then the program goes on in the `Catch` clause. Two numbers
cannot be caught: 7 (Out of memory) and 28 (Out of stack space), when the program raises them directly. Those stop the
program even inside a `Try` block.
```

New:
```
A runtime error stops the program at the statement that raised it. No later statement runs. A `Try` block can catch
most runtime errors, as chapter [[errors]] describes, and then the program goes on in the `Catch` clause. Two numbers
cannot be caught: 7 (Out of memory) and 28 (Out of stack space), when the program raises them directly. Those stop the
program even inside a `Try` block.

In QB mode, an `On Error GoTo` handler traps runtime errors as well, as the entries [[On]] and [[Resume]] describe.
It cannot trap 7 and 28 either.
```

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md` (table intro)

Old:
```
The table below lists the runtime error numbers in order. Entry 62 cannot be raised by a program, as its entry
explains.
```

New:
```
The table below lists the runtime error numbers in order. Entry 62 cannot be raised by a program, as its entry
explains. No statement of this version raises 54, 55, 61, 64 or 67. Those numbers belong to the file statements of
QBasic, which a later version of WasBas adds.
```

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md` (table rows)

Old:
```
| [[rt13]] | Type mismatch | Yes |
| [[rt28]] | Out of stack space | No |
| [[rt52]] | Bad file name or number | Yes |
| [[rt53]] | File not found | Yes |
| [[rt62]] | Input past end of file | Not raised by a program |
| [[rt91]] | Object variable not set | Yes |
```

New:
```
| [[rt13]] | Type mismatch | Yes |
| [[rt20]] | Resume without error | Yes |
| [[rt28]] | Out of stack space | No |
| [[rt52]] | Bad file name or number | Yes |
| [[rt53]] | File not found | Yes |
| [[rt54]] | Bad file mode | Yes |
| [[rt55]] | File already open | Yes |
| [[rt61]] | Disk full | Yes |
| [[rt62]] | Input past end of file | Not raised by a program |
| [[rt64]] | Bad file name | Yes |
| [[rt67]] | Too many files | Yes |
| [[rt91]] | Object variable not set | Yes |
```

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md` (rt6, small types and QB mode)

Old:
```
- `+`, `-`, `*` and unary minus on `Integer` and `Long` values.
- `CInt`, `CLng` and the other conversions to an integer type, when the value is outside the target range. For
  example, `CInt(2147483647.5)` raises 6, since the value rounds to 2147483648, which is above the largest `Integer`.
- Assigning a `Long` to an `Integer`, and changing a floating-point value to an integer.
```

New:
```
- `+`, `-`, `*` and unary minus on `Integer` and `Long` values, and on the small types `Byte`, `SByte`, `Short` and
  `UShort`. With `Option Checked Off`, the small types wrap around as well.
- `CInt`, `CLng` and the other conversions to an integer type, when the value is outside the target range. For
  example, `CInt(2147483647.5)` raises 6, since the value rounds to 2147483648, which is above the largest `Integer`.
- Assigning a `Long` to an `Integer`, and changing a floating-point value to an integer.

The conversions `CByte`, `CSByte`, `CShort` and `CUShort` raise 6 for a value outside the range of their type, even
with `Option Checked Off`.

In QB mode, `INTEGER` is the 16-bit `Short`, and `LONG` is the 32-bit `Integer`. A program that contains a QB file runs
with `Option Checked On`, unless its entry file says `Option Checked Off`. So an `INTEGER` result outside -32768 to
32767 raises 6, as in QBasic.
```

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md` (rt20)

Old:
````
## 28 · Out of stack space {#rt-28}
````

New:
````
## 20 · Resume without error {#rt-20}

{{runtime 20}}

#### Cause
A `Resume` statement ran in QB mode while no error was being handled. `Resume`, `Resume Next` and `Resume` with a
label end the handling of an error, so they belong in the handler that `On Error GoTo` names. This happens most often
when the main code runs on into the lines of the handler, because an `End` or an `Exit Sub` is missing before the
handler label. If a handler is armed at that moment, it traps error 20 like any other error, and the handler runs a
second time.

The checker reports a `Resume` in a procedure without any `On Error` statement as [[WB2405]]. `On Error GoTo 0`
satisfies that check and turns the handler off, so the next program compiles and stops at the `Resume`:

```basic runtime-error=20
'$DIALECT: QB
' No error is being handled when RESUME runs
ON ERROR GOTO 0
PRINT "start"
RESUME
```

#### Fix
Put the `Resume` into a handler, and end the main code before the handler label:

```basic
'$DIALECT: QB
' END keeps the main code out of the handler
ON ERROR GOTO Handler
PRINT "start"
ERROR 5
PRINT "done"
END
Handler:
PRINT "handled error " + LTRIM$(STR$(ERR))
RESUME NEXT
```
```output
start
handled error 5
done
```

In the default dialect, `Try` and `Catch` handle the errors, and they have no `Resume`.

## 28 · Out of stack space {#rt-28}
````

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md` (rt54, rt55, rt61)

Old:
````
## 62 · Input past end of file {#rt-62}
````

New:
````
## 54 · Bad file mode {#rt-54}

{{runtime 54}}

#### Cause
No statement of this version raises this error. It belongs to the file statements of QBasic, which a later version of
WasBas adds. In QBasic, a file statement raises it when the statement does not fit the mode that the file was opened
in, such as `PRINT #` on a file opened `FOR INPUT`. A program can raise the number itself, with `ERROR 54` in QB mode
or `Throw New RuntimeError(54)`, and the message is then `Bad file mode`.

## 55 · File already open {#rt-55}

{{runtime 55}}

#### Cause
No statement of this version raises this error. It belongs to the file statements of QBasic, which a later version of
WasBas adds. In QBasic, `OPEN` raises it for a file number that is already in use, and `KILL` or `NAME` for a file
that is open. A program can raise the number itself, with `ERROR 55` in QB mode or `Throw New RuntimeError(55)`, and
the message is then `File already open`.

## 61 · Disk full {#rt-61}

{{runtime 61}}

#### Cause
No statement of this version raises this error. It belongs to the file statements of QBasic, which a later version of
WasBas adds. In QBasic, a statement that writes to a file raises it when the disk has no room left. A program can
raise the number itself, with `ERROR 61` in QB mode or `Throw New RuntimeError(61)`, and the message is then
`Disk full`.

## 62 · Input past end of file {#rt-62}
````

Edit: `documentation/wasbas-manual/en/appendix/b-runtime-errors.md` (rt64, rt67)

Old:
````
## 91 · Object variable not set {#rt-91}
````

New:
````
## 64 · Bad file name {#rt-64}

{{runtime 64}}

#### Cause
No statement of this version raises this error. It belongs to the file statements of QBasic, which a later version of
WasBas adds. In QBasic, `OPEN`, `KILL` and `NAME` raise it for a file name that DOS does not accept. A program can
raise the number itself, with `ERROR 64` in QB mode or `Throw New RuntimeError(64)`, and the message is then
`Bad file name`.

## 67 · Too many files {#rt-67}

{{runtime 67}}

#### Cause
No statement of this version raises this error. It belongs to the file statements of QBasic, which a later version of
WasBas adds. In QBasic, `OPEN` raises it when too many files are open at once, or when the directory has no room for
another file. A program can raise the number itself, with `ERROR 67` in QB mode or `Throw New RuntimeError(67)`, and
the message is then `Too many files`.

## 91 · Object variable not set {#rt-91}
````

- [ ] **Step 5: Appendix E, QB notes and the section "QB mode"**

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md` (intro)

Old:
```
`On Error`, `Resume` and `Option Base`. The rest of this appendix describes the default dialect.
```

New:
```
`On Error`, `Resume` and `Option Base`. The rest of this appendix describes the default dialect, except the section
*QB mode*, which lists where QB mode itself differs from QBasic.
```

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md` (DIM SHARED)

Old:
```
QBasic needs `DIM SHARED` at the top of the module so that a `Sub` can see a module variable. WasBas procedures see every
top-level variable without it, as the first example of [[procedures]] shows.
```

New:
```
QBasic needs `DIM SHARED` at the top of the module so that a `Sub` can see a module variable. WasBas procedures see every
top-level variable without it, as the first example of [[procedures]] shows. In QB mode, a `SUB` sees a module
variable only when the variable is declared with `DIM SHARED` or `COMMON`, or when the `SUB` names it in a `SHARED`
statement, as in QBasic.
```

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md` (SLEEP)

Old:
```
QBasic's `SLEEP` counts seconds, not milliseconds. `SLEEP 1` waits one second in QBasic and one millisecond in WasBas.
```

New:
```
QBasic's `SLEEP` counts seconds, not milliseconds. `SLEEP 1` waits one second in QBasic and one millisecond in WasBas.
In QB mode, `SLEEP` counts seconds, as in QBasic. The section *QB mode* describes how it waits there.
```

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md` (STR$)

Old:
```
QBasic's `STR$` puts a leading space before a positive number. WasBas's `Str` does not add one.

> [!QBASIC]
> QBasic's `STR$` puts a leading space before a positive number. WasBas's `Str` does not add one.
```

New:
```
QBasic's `STR$` puts a leading space before a number that is not negative. In the default dialect, WasBas's `Str`
does not add one. In QB mode, `STR$` writes the number as QBasic does, with the space. `LTRIM$(STR$(n))` gives the
digits alone in both.

> [!QBASIC]
> QBasic's `STR$` puts a leading space before a number that is not negative. In QB mode, WasBas's `STR$` does the
> same. In the default dialect, `Str` does not add the space.
```

Edit: `documentation/wasbas-manual/en/appendix/e-differences.md` (section "QB mode")

Old:
````
## Not supported in this version
````

New:
````
## QB mode

QB mode runs most QBasic text programs without changes. It still differs from QBasic in the points below. It also
rejects the QBasic features that WasBas cannot provide, with codes of their own.

### Numbers

In QB mode, `INTEGER` is the 16-bit type `Short`, and `LONG` is the 32-bit type `Integer`. Messages use these WasBas
names, so a QB `INTEGER` variable appears as `Short` in a compile error. A program that contains a QB file runs with
`Option Checked On`, unless its entry file says `Option Checked Off`. An `INTEGER` result outside -32768 to 32767 then
raises [[rt6]], as in QBasic.

`PRINT` and `STR$` put a space in front of a number that is not negative, and `PRINT` adds a space after each number.
`WRITE` adds neither. A `SINGLE` shows up to 7 significant digits, and a `DOUBLE` up to 16. A number between -1 and 1
has no 0 before the point. Very large and very small numbers use the `E` form, or the `D` form for a `DOUBLE`.

```basic
'$DIALECT: QB
' Numbers print in QBasic's form
PRINT 0.5; -0.25; 2 / 3; "|"
PRINT "[" + STR$(5) + "][" + STR$(2# / 3) + "]"
```
```output
 .5 -.25  .6666667 |
[ 5][ .6666666666666666]
```

One rounding case differs. WasBas rounds the shortest decimal text of a `SINGLE` to 7 digits, half away from zero.
QBasic rounds the binary value. When the 8th significant digit of that text is a 5 and no digit follows it, the 7th
digit can differ by one from QBasic.

### PRINT USING

`PRINT USING` takes QBasic's format strings. A number that does not fit its field prints with `%` in front of it, as
in QBasic. A numeric field with more than 24 digit places raises [[rt5]], and so does a format string without any
field. A number for a string field, or a text for a numeric field, raises [[rt13]].

```basic
'$DIALECT: QB
' A field that is too narrow for the number prints % in front of it
PRINT USING "[##.##]"; 3.14159
PRINT USING "[##.#]"; 123.4
```
```output
[ 3.14]
[%123.4]
```

### Waiting, keys and errors

- `SLEEP` with a number above 0 waits that many seconds. In QBasic, a key press ends the wait early. In WasBas it
  does not.
- `SLEEP` without a number, and `SLEEP 0`, wait for a key and take it, so a later `INKEY$` does not return that key.
  In QBasic, the key stays in the keyboard buffer.
- `KEY ON` and `KEY OFF` do nothing, because WasBas has no function key line. The other `KEY` statements give
  [[WB4103]] or [[WB4104]].
- `COMMON` and `COMMON SHARED` share variables within the file, as `DIM SHARED` does. `CHAIN` gives [[WB4103]], so
  `COMMON` has no other use.
- `CHR$`, `STRING$` and `ASC` use code page 437, the character set of QBasic. `CHR$` and `STRING$` raise [[rt5]]
  for a code outside 0 to 255.
- Some QBasic statements and functions are written in BASIC, in the prelude file `@prelude/qb.bas`. Among them are
  `CLS`, `COLOR`, `STRING$` and `INPUT$`. When one of them raises a runtime error and no handler traps it, as
  `CLS 3` or `COLOR 99` does, the console reports the line in `@prelude/qb.bas`, not your line. Under `ON ERROR`,
  the error arrives at your statement, so `ERL`, `RESUME` and `RESUME NEXT` work on your line.

### QBasic features that QB mode rejects

QB mode reports these QBasic features with the codes below. The program does not run until you remove them. The
features that give WB4001 come with a later version of WasBas.

| Feature | Diagnostic | Use instead |
|---|---|---|
| `PEEK`, `POKE`, `INP`, `OUT`, `WAIT`, `DEF SEG`, `BLOAD`, `BSAVE`, `VARPTR`, `VARSEG`, `SADD`, `SETMEM` | WB4101 | Variables and arrays of the program |
| `CALL ABSOLUTE`, `CALL INTERRUPT`, `CALL INTERRUPTX` | WB4101 | A `SUB` or a `FUNCTION` in BASIC |
| `SHELL`, `CHAIN`, `RUN`, `ENVIRON`, `FILES`, `CHDIR`, `MKDIR`, `RMDIR`, `NAME` | WB4103 | The modules of the project, as [[modules]] describes |
| `CLEAR`, `TRON`, `TROFF`, `IOCTL`, `VIEW PRINT`, `'$INCLUDE` | WB4103 | Remove the statement; put shared code in a module |
| `KEY n, text`, `KEY LIST`, `DATE$`, `TIME$`, `PEN`, `STRIG`, `STICK` | WB4103 | `INKEY$` for keys; remove the rest |
| `ENVIRON$`, `COMMAND$`, `FRE`, `ERDEV`, `ERDEV$`, `IOCTL$`, `CSRLIN`, `POS` | WB4103 | A variable of your own |
| `ON KEY`, `ON TIMER`, `ON PLAY`, `ON STRIG`, `ON COM`, `ON PEN`, `ON UEVENT` | WB4104 | A loop that checks `INKEY$` or `TIMER` |
| `TIMER ON`, `KEY(n) ON`, `COM(n)`, `STRIG(n)` and the other event switches | WB4104 | A loop that checks `INKEY$` or `TIMER` |
| A multi-line `DEF FN`, `EXIT DEF`, `END DEF` | WB4107 | A `FUNCTION`, or a single-line `DEF FN` |
| `LPRINT`, `LPRINT USING`, `WIDTH LPRINT`, `LPOS` | WB4108 | `PRINT` and `PRINT USING` |
| `SCREEN`, `PSET`, `PRESET`, `CIRCLE`, `PAINT`, `DRAW`, `PALETTE`, `VIEW`, `WINDOW`, `PCOPY`, `POINT`, `PMAP` | WB4001 | The default dialect, as [[drawing]] describes |
| `SOUND`, `PLAY` | WB4001 | `Sound` and `Beep` in the default dialect |
| `OPEN`, `CLOSE`, `GET`, `PUT`, `FIELD`, `LSET`, `RSET`, `SEEK`, `LOCK`, `UNLOCK`, `KILL`, `WRITE #` | WB4001 | `DATA` and `READ` for fixed data |
| `EOF`, `LOF`, `LOC`, `FREEFILE`, `MKI$`, `MKL$`, `MKS$`, `MKD$`, `CVI`, `CVL`, `CVS`, `CVD` | WB4001 | A later version of WasBas |

Section [[compile-errors]] has an entry for each of these codes.

## Not supported in this version
````

- [ ] **Step 6: HTML build and the fast checks**

```bash
node scripts/wasbas-manual/build.mjs --html-only
```
Expected:
- `wasbas-manual: wrote ui/wasbas-manual (N files, M examples)`, where M is 34 higher than after E3b;
- the line `wasbas-manual: --html-only keeps the old screenshots and PDF; …`;
- no line of the form `wasbas-manual: <file>:<line>: …`.

With coverage complete, an unresolved `[[target]]` is an error, not a pending line. If one appears, it is in text from E3a to E3c. Fix the link in the named file and run this step again.

```bash
go test ./internal/wasbas/manual -run '(?i)(TestCoverage|TestExamples)' -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)'
```
Expected: `--- PASS: TestCoverage`, `--- PASS: TestExamples` and `ok`, with no `--- FAIL`. `TestFresh` still fails until Step 7, because the PDF is stale.

- [ ] **Step 7: Raise the PDF page guard, then the full build (screenshots and PDF)**

The dry run built a 1008-page PDF from E3c's text, and `pdf.mjs` refuses a PDF above 1000 pages (`pdf: 1008 pages is outside 1 to 1000`). The guard is a sanity bound, not a layout rule, and P4c adds more pages, so it goes to 1500.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "MAX_PAGES" --direction upstream --repo .
git grep -n "MAX_PAGES" -- scripts/wasbas-manual
```
Expected: risk LOW, MEDIUM or UNKNOWN; the grep shows only the definition and the page check in `scripts/wasbas-manual/pdf.mjs`. HIGH or CRITICAL: stop and report.

Edit: `scripts/wasbas-manual/pdf.mjs` (header comment)

Old:
```
// PDF is checked: outline present, 1-1000 pages, every font embedded, metadata title = toc.json title. Page
```
New:
```
// PDF is checked: outline present, 1-1500 pages, every font embedded, metadata title = toc.json title. Page
```

Edit: `scripts/wasbas-manual/pdf.mjs` (constant)

Old:
```
const MAX_PAGES = 1000;
```
New:
```
const MAX_PAGES = 1500;
```

```bash
npm run build:wasbas-manual
```
Expected:
- `wasbas-manual: wrote ui/wasbas-manual (N files, M examples)`, with the same M as in Step 6;
- `wasbas-manual: screenshots: R rendered, K kept`. R counts the graphics examples that P4b added since the last full build, and is 0 if there are none;
- `wasbas-manual: pdf: P pages, B bytes`, with P above the 968 pages of the P4a handbook (the dry run gave 1008 pages, about 34 MB);
- no error line.

```bash
node scripts/wasbas-manual/build.mjs --check
```
Expected: `wasbas-manual: up to date`

- [ ] **Step 8: The manual tests are green with coverage complete**

```bash
go test ./internal/wasbas/manual -count=1 -v 2>&1 | grep -E '^(--- |ok|FAIL)'
```
Expected: no `--- FAIL`, and `ok`. The output includes:
- `--- PASS: TestCoverage`;
- `--- PASS: TestExamples`;
- `--- PASS: TestFresh`;
- `--- PASS: TestHashPin`.

- [ ] **Step 9: Batch 7 close (end of P4b)**

```bash
go test ./internal/wasbas/... -count=1
```
Expected: every package prints `ok` or `no test files`.

```bash
go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1
```
Expected: `ok`. The guard also checks the new handbook HTML and PDF for external loads.

```bash
npm run test:wasbas
```
Expected: no failure, and the counts after E3a: 370 cases, 2269 runs, 19 demos, editor unit 24 checks. E3c changes no runtime or editor code, so any other count means a stray edit.

- [ ] **Step 10: Graph check and commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected: E3c's changes are the four documentation files, the `MAX_PAGES` constant in `scripts/wasbas-manual/pdf.mjs` and the generated `ui/wasbas-manual/` files, with no Go symbol changes. Files of other sessions may also appear; they are not committed. `partial: true` or `truncated: true` is not a clean check, so run it again.

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas): QB compile and runtime error entries, complete handbook coverage (P4b E3c)" -- documentation/wasbas-manual/en/appendix/a-compile-errors.md documentation/wasbas-manual/en/appendix/b-runtime-errors.md documentation/wasbas-manual/en/appendix/e-differences.md documentation/wasbas-manual/manual.json scripts/wasbas-manual/pdf.mjs $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected: one commit on main with exactly these paths. The `ui/wasbas-manual` part includes:
- `wasbas-handbook.pdf`, `build.json`, `index.json`, `examples.json` and `toc.json`;
- the HTML of the three appendices and of the pages that link to them;
- any new screenshots.

Exit code 3 (nothing to commit) cannot happen here.

## Self-review

**Part 0 coverage (Part E).**
- §11 row E:
  - E1: `lower/qb_using.go`, the PRINT USING print hook in `lower/stmt.go`, and the `prelude/qb.bas` helpers (CR-E1, CR-E2).
  - E2: QB `STR$` through `__QbStr`, as CR-E4 was decided, plus the `qbc_` corpus and the `coverage_test.go` counts.
  - E3a and E3b:
    - `reference/topics_qb.go` and `reference_test.go`;
    - `manual/run.go` (`ExpectedNames` adds `qbwords.Statements()`);
    - `documentation/wasbas.md`, the agent manual and `wasbas-lang.js`;
    - the handbook reference entries.
  - E3c: the appendix entries, `manual.json` and the full `ui/wasbas-manual/` build.
- §12 E3 row:
  - E3a runs `TestTopics`, `TestTopicExamplesRun`, the agent manual tests and i18n.
  - E3c runs `TestCoverage` (complete) and `TestFresh` after the full build (Steps 7–8).
  - The batch close re-runs the package tree once.
- P4b-23: E1, E2, E3a and E3b build with `--html-only`. E3c is the one full build of P4b (L3 is P4c's).
- §17.6, C4 duties: E3c documents both in the appendix E "QB mode" section, under "Waiting, keys and errors":
  - `SLEEP n` (n > 0) is not ended by a key;
  - the location of uncaught `qb.bas` errors, while ERL and RESUME stay on the user's line.
- §17.7:
  - the CR-E3 Single tie deviation is under "Numbers";
  - CR-E4: the STR$ note in appendix E now gives QB mode's QBasic text, and the old deviation is gone.
- §18.2 F-D1-1 and F-E3a-1: the E3c commit uses the porcelain expansion with the `ui/wasbas-manual` path.

**Placeholder scan.**
- E3c has no `<…>` placeholder in any command or commit line, and no TBD or TODO.
- `N`, `M`, `R`, `K`, `P` and `B` appear only in Expected texts, as counts that the build prints.
- You already fixed the placeholders in the E3a and E3b commit lines.

**Type and name consistency.**
- Every diagnostic code and template matches `diag/catalog.go`, and each Cause explains that template's placeholders (`{feature}`, `{name}`, `{type}`, `{suffix}`, `{kind}`, `{left}`, `{right}`, `{stmt}`).
- Runtime numbers 20, 54, 55, 61, 64 and 67 match `manualdata.RuntimeErrors` and the `diag/runtime.go` messages.
- The feature lists in WB4101, WB4103, WB4104, WB4107 and WB4108, and the appendix E table, match the maps in `qbwords/qbwords.go`. That includes `KEY` (WB4103), `KEY(` (WB4104) and the P4c words (WB4001).
- The diagnostic examples copy sites from the sema corpus: `qb_parse.bas`, `qb_names.bas`, `qb_stmts.bas` and `qb_modern.bas`.
- Run outputs follow the conformance goldens:
  - `qb_numtext` and `qb_str` for number text;
  - `qb_using_digits` for PRINT USING;
  - `qb_shared`, `qb_def_fn` and `qb_gosub_basic` for the forms used;
  - `qb_onerror_resume20` for the rt20 case.
  - No run example ends a PRINT line with a number.
- The rt20 example turns the handler off with `ON ERROR GOTO 0`. An armed handler would trap error 20 (`qb_onerror_resume20`), and the run would not stop.

**Notes for the coordinator.**
- E3 is split into E3a, E3b and E3c, all in batch 7. The missing names go from 46 to 21 to 0, and coverage stays partial until E3c Step 1.
- E3c adds 34 examples. The "38 examples" figure in E3b was an estimate; the M printed in Step 6 is the measured number.
- Dry-run points to watch:
  - Once coverage is complete, any unresolved link fails the build, and Step 6 catches it.
  - `RunExample` checks only that the code is reported. The WB2018 and WB4107 examples may give a second, later diagnostic, which does no harm.
  - The WB4103 fix assumes `INKEY$` is empty in the headless run.
  - The WB4104 fix relies on the interpreter's virtual clock for `SLEEP 1`.
- Appendix E states that QBasic's bare `SLEEP` leaves the key in the keyboard buffer. That is a fact about QBasic. The WasBas side is pinned by `qb_sleep_keys`.
