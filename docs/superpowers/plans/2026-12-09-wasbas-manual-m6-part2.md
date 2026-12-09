# WasBas Handbook — Part M6: Part II, The language

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the complete content of Part II, The language, in the approved style of the M4 sample (Part 0 H-18), with every example proven on the interpreter.

**Architecture:** Part 0 §20.3. Each task writes one Markdown file of the handbook, lists it in `manual.json`, builds the text outputs and screenshots without the PDF (`--no-pdf`, M4b B1), runs the manual tests and commits. The last task builds the PDF of the part (H-20). The Markdown below is byte-identical to the files the dry run built and proved; this plan was generated from them by `C:/disposable/wasbas/manual/m5plan/gen-content-plan.mjs`.

**Tech Stack:** Markdown with the handbook extensions (Part 0 §4), `node scripts/wasbas-manual/build.mjs`, Go tests in `internal/wasbas/manual`, Git Bash.

**Files:**
- `documentation/wasbas-manual/en/11-structure.md`: Chapter 11, Structure of a program
- `documentation/wasbas-manual/en/12-types.md`: Chapter 12, Types and values
- `documentation/wasbas-manual/en/13-operators.md`: Chapter 13, Operators and precedence
- `documentation/wasbas-manual/en/14-control-flow.md`: Chapter 14, Making decisions and jumping
- `documentation/wasbas-manual/en/15-procedures.md`: Chapter 15, Procedures and parameters
- `documentation/wasbas-manual/en/16-arrays.md`: Chapter 16, Arrays
- `documentation/wasbas-manual/en/17-strings.md`: Chapter 17, Working with text
- `documentation/wasbas-manual/en/18-math.md`: Chapter 18, Math and random numbers
- `documentation/wasbas-manual/en/19-user-types.md`: Chapter 19, User-defined types
- `documentation/wasbas-manual/en/20-data.md`: Chapter 20, Reading DATA
- `documentation/wasbas-manual/en/21-modules.md`: Chapter 21, Modules and projects
- `documentation/wasbas-manual/en/22-errors.md`: Chapter 22, Errors and how programs stop
- `documentation/wasbas-manual/manual.json`: the part's chapter list
- `ui/wasbas-manual/**`: generated outputs (HTML fragments, JSON, screenshots, `build.json`, and in the last task the PDF)

---

## Part 0 change requests

None.

**Rules for the executor:** apply every File/Edit block with `C:/disposable/wasbas/plan-dryrun/apply-step.mjs`, never by retyping; run each command from the repo root; stop and report on any build error or failing test; commit only with `commit-paths.sh` (Part 0 §14). Other sessions commit to main in the same checkout.

### Task M6-1: Chapter 11, Structure of a program

**Files:**
- Create: `documentation/wasbas-manual/en/11-structure.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `language` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 11**

File: `documentation/wasbas-manual/en/11-structure.md`
`````markdown
---
id: structure
title: Structure of a program
summary: Lines, statements, comments, continuation, options, the entry file, and how a program ends.
---

A WasBas program is a text file made of lines. Each line holds one statement, or several statements separated by
colons. This chapter describes the shape of that text: how the parser splits lines into statements, which characters
start comments, how a long statement continues over several lines, where the `Option` statements may stand, which file
starts the program, and how `End` and `Stop` finish a run. Later chapters describe the statements themselves. The
statements in this chapter are the ones that frame every program.

## Lines and statements

A statement ends at the end of its line. A line may hold up to 10000 characters, and a source file may be up to 2 MiB. A project may contain up to 200
files. Both limits are checked before the program runs, so a file that exceeds them stops with an error and nothing
else happens.

```syntax
statement [: statement ...]
```

A colon joins two statements on one line. Colons are useful for short groups of statements, such as a counter and its
start value. Long blocks belong on separate lines, because the reader sees the structure more easily there.

```basic title="Colons and comments"
' Statements on one line are separated by colons
Dim a As Integer: Dim b As Integer
a = 1: b = 2: Print a + b
REM This line is a comment that starts with the keyword REM
Print "sum"; a + b ' an apostrophe starts a comment at the end of a line
```
```output
 3
sum 3
```

Blank lines are allowed anywhere, and a line that holds only a comment counts as blank. Keywords are not case
sensitive, so `print`, `PRINT` and `Print` are the same statement. This manual writes keywords with a capital first
letter.

## Comments

Three forms make a comment. An apostrophe starts a comment that runs to the end of the line. The keyword `REM` starts
a comment that also runs to the end of the line. A block comment starts with `/'` and ends with `'/`. It may span
several lines and may sit in the middle of a line.

```basic title="Three kinds of comment"
/' This block comment
   covers two lines '/
REM A line that starts with REM
Print "after the block"  ' a trailing comment
```
```output
after the block
```

A block comment that is never closed is reported as WB1005.

> [!TIP]
> Use an apostrophe for ordinary notes. Keep block comments for paragraphs that you want to hide for a while, and
> remember that `/'` inside a string is plain text.

### Metacommands

A line whose only content is `'$` followed by a name is a metacommand. It is an instruction to the compiler, not a
comment. This build knows three metacommands:

- `'$DYNAMIC` and `'$STATIC` are accepted and ignored. They have no effect on the program.
- `'$DIALECT: DEFAULT` is accepted and selects the dialect that this manual describes.
- `'$DIALECT: QB` asks for the QBasic dialect. This build does not provide it, so the line is reported as WB4001.

Any other name after `'$` is reported as WB1006. A metacommand must stand alone on its line, so
`Print 1 '$DYNAMIC` is an ordinary comment.

> [!QBASIC]
> QBasic programs often start with `DEFINT` or `'$DYNAMIC`. WasBas has no `DEFINT` statement. Declare each variable
> with `As`, and see [[types]] for the types and suffixes that WasBas uses.

## Continuing a line

A statement that is too wide for one line may continue on the next line. End the first line with an underscore. The lexer joins the
two lines as if they were one. The underscore must be the last thing on the line.

```basic title="Continuing a long statement"
Dim total As Integer
total = 1 + 2 + _
        3 + 4
Print "total is " & _
      total
```
```output
total is 10
```

Inside brackets a line break does not end the statement, so the continuation is often not needed there. Parenthesized
arguments and array literals may span lines without an underscore. The underscore is still the clearest sign to a
reader.

## Option statements

Option statements set rules for the whole program. This build knows two of them:

```syntax
Option Explicit On | Off
Option Checked On | Off
```

`Option Explicit` controls whether a variable must be declared before it is used. It is On by default. With `Option
Explicit On` an undeclared name is reported as WB2001. With `Option Explicit Off` an undeclared name becomes a `Double`
variable, as described in [[types]].

`Option Checked` controls what happens when an `Integer` or `Long` result overflows. It is Off by default, so the value
wraps around. With `Option Checked On` the overflow raises runtime error 6. The detailed rules are in [[operators]] and
[[types]].

```basic error=WB2001
Option Explicit On
count = 1
Print count
```

An Option statement must come before the other statements of the entry file. A comment or a blank line before it is
allowed. An Option statement that appears after other code is reported as WB1026. Any other option name, such as
`Option Strict On`, is reported as WB1025.

```basic error=WB1026
Print "hello"
Option Checked On
```

```basic error=WB1025
Option Strict On
Print "hello"
```

Only the Option statements of the entry file take effect. An Option statement in another file of a project is ignored.
A project manifest may also set the checked and explicit options. The manifest is described in the chapter on
modules, [[modules]].

## The entry file

A program starts in one file, which is called the entry file. The rule for choosing it is fixed:

1. The `entry` field of the project manifest `wasbas.json`, if the manifest sets one.
2. Otherwise `src/main.bas`, if that file exists.
3. Otherwise `main.bas`, if that file exists.
4. Otherwise the only `.bas` file of the project.
5. If none of these applies, the project has no entry file. The rule returns an empty path.

The statements at the top level of the entry file run from the first line to the last, unless `End` or the end of the
program stops them earlier. Subs and Functions declared in the file are available to the top-level statements no matter
where they stand. A program does not need a `Main` procedure. You may still wrap the start of a program in a Sub and
call it from the top, as the chapter on procedures shows in [[procedures]].

## Ending a program

A program ends when the last statement of the entry file has run. `End` stops it at once, from any place in the
program, including inside a procedure. It may be followed by an exit code, which is a number expression:

```syntax
End [code]
```

```basic title="Stopping with End"
Print "before"
End 3
```
```output
before
```

The output shows only the text. The code 3 becomes the exit code of the process, and a script that started the program
can read it. A plain `End` gives the exit code 0.

`Stop` is part of the language, and the parser accepts it, but this build generates no code for it. The statement does
not pause the program and does not end it.

```basic title="Stop does nothing in this build"
Print "one"
Stop
Print "two"
```
```output
one
two
```

Code that follows an `End` with no label in between cannot run. The checker reports it as WB3002, a warning. Code after a label
is reachable again when a `GoTo` jumps to that label, as [[control-flow]] shows.

## Lines that are not supported

`GoSub`, `Return` used with `GoSub`, and the `On … GoTo` and `On … GoSub` forms are not supported in this build of the
default dialect. The parser reports each of them as WB4001. The same code applies to the QBasic dialect and to the
keywords reserved for later versions, such as `With`, `Module` and `Structure`. The control chapter, [[control-flow]],
gives the working alternatives.

```basic error=WB4001
GoSub Greet
Print "back"
End
Greet:
Print "hello"
Return
```

## Summary

- A statement ends at the end of its line. Colons join statements on one line.
- Comments start with an apostrophe or the keyword `REM`. Block comments run from `/'` to `'/`.
- A line ends with an underscore to continue the statement on the next line.
- The metacommands `'$DYNAMIC` and `'$STATIC` do nothing, and `'$DIALECT: QB` is not supported.
- `Option Explicit` and `Option Checked` must come before the other statements of the entry file.
- The entry file is chosen by the manifest, by `src/main.bas`, by `main.bas`, or by the only `.bas` file.
- `End` with an optional code stops the program at once. `Stop` generates no code in this build.
- `GoSub`, `On … GoTo` and the reserved words are not supported and are reported as WB4001.

## Common mistakes

Most mistakes in the structure of a program are caught by the checker before the run starts. The examples below show
the error codes you will meet. Each one is a small, complete program that fails.

```basic error=WB1020
' Exit Sub only makes sense inside a Sub, so this top-level use is an error
Exit Sub
```

```basic error=WB2001
Option Explicit On
' total is never declared with Dim
total = total + 1
Print total
```

```basic error=WB1006
'$ALIGN
Print "hello"
```

## Exercises

1. Write a program that prints `Hello` and `World` on one line, using a colon to join the two `Print` statements.
2. Write a `Print` statement whose text is built from three string pieces joined with `&`, spread over three lines with
   underscores.
3. Add a block comment that covers two lines above a `Print` statement, and check that the program still prints only
   the `Print` output.
4. Find the mistake in this program and write the corrected version: `Print "a"` followed by `Option Explicit Off`.
5. Write a program that prints `start`, ends with `End 2`, and explain in one sentence where the exit code appears.

## Solutions

### Exercise 1

```basic title="Hello and World on one line"
Print "Hello": Print "World"
```
```output
Hello
World
```

### Exercise 2

```basic title="One long string"
Print "Wasm " & _
      "BASIC " & _
      "rules"
```
```output
Wasm BASIC rules
```

### Exercise 3

```basic title="A block comment over two lines"
/' This block comment
   covers two lines '/
Print "shown"
```
```output
shown
```

### Exercise 4

The option statement comes after a statement, so it is reported as WB1026. The fix moves it to the top.

```basic title="The option moved to the top"
Option Explicit Off
Print "a"
```
```output
a
```

### Exercise 5

```basic title="Start and End 2"
Print "start"
End 2
```
```output
start
```

The text `start` is written to the output, and the process ends with exit code 2. The output block cannot show the exit
code.
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": []},
```
New:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 11, Structure of a program" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M6-2: Chapter 12, Types and values

**Files:**
- Create: `documentation/wasbas-manual/en/12-types.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `language` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 12**

File: `documentation/wasbas-manual/en/12-types.md`
`````markdown
---
id: types
title: Types and values
summary: Integer, Long, Single, Double, Boolean and String, their ranges, literals, suffixes, conversions and overflow.
---

Every value in a WasBas program has a type. The type decides how much memory a value takes, which values it can hold,
what happens when a result is too large, and how the value prints. This chapter covers the six built-in types, the
literals that create values of each type, the rules for converting one type into another, and what happens when a
number grows beyond its range. Arrays and user-defined types are covered in [[arrays]] and [[classes]]. The operators
that combine these values are covered in [[operators]].

## The built-in types

WasBas has six built-in types. Their names are written as they appear in a `Dim` statement.

| Type | Stores | Range or size | Suffix | Default value |
| --- | --- | --- | --- | --- |
| `Integer` | Whole number, 32 bits | -2147483648 to 2147483647 | `%` | 0 |
| `Long` | Whole number, 64 bits | -9223372036854775808 to 9223372036854775807 | `&` | 0 |
| `Single` | Decimal number, 32-bit float | About 7 significant digits | `!` | 0 |
| `Double` | Decimal number, 64-bit float | About 15 significant digits | `#` | 0 |
| `Boolean` | `True` or `False` | Two values | none | `False` |
| `String` | Text | Up to 16777216 UTF-16 code units | none | empty text |

Integer and Long hold whole numbers only. Single and Double hold fractions as well, but they store the nearest binary
value, so some decimal fractions are not exact. The example in the section on Single and Double below shows the effect.

> [!NOTE]
> WasBas has no `Byte`, `Short` or `UInteger` type in this build. A `Dim` statement that names one of them is reported as
> WB2006, "Unknown type". Use `Integer` or `Long` for whole numbers instead.

## Declaring a type

A variable gets its type from the `As` clause of its `Dim` statement:

```syntax
Dim name [As type] [= value]
```

```basic title="Declaring one variable of each basic type"
Dim count As Integer = 3
Dim total As Long = 5000000000
Dim ratio As Single = 0.5
Dim exact As Double = 0.1
Dim label As String = "items"
Dim flag As Boolean = True
Print count
Print total
Print ratio
Print exact
Print label
Print flag
```
```output
 3
 5000000000
 0.5
 0.1
items
True
```

A `Dim` statement may name several variables that share one type. The type after `As` applies to every name in the
list:

```basic title="Several names with one type"
Dim x, y, z As Integer
x = 1: y = 2: z = x + y
Print z
```
```output
 3
```

When a `Dim` has an initializer and no `As` clause, WasBas takes the type from the initializer. A `Dim` with neither an
`As` clause nor an initializer is an error, WB2009. The compiler cannot tell which type the variable should have.

```basic error=WB2009
Dim x
Print x
```

With `Option Explicit Off` a name that is not declared at all becomes a `Double` variable at its first use. The option
is described in [[structure]]. The example below uses it only to show the type that such a name receives.

```basic title="Undeclared names with Option Explicit Off"
Option Explicit Off
x = 7 / 2
y = 5
Print x
Print y
```
```output
 3.5
 5
```

> [!QBASIC]
> QBasic uses suffixes such as `%` and `$` on names to give variables a type. WasBas applies the suffixes `%`, `&`, `!`
> and `#` only to literals, as described below. A variable is given its type with `As`. The string functions also accept a `$` alias,
> such as `Str$`, described in the reference entry [[Str]].

## Literals

A literal is a value that you write directly in the program. Its type comes from its form.

- A whole number without a suffix is an `Integer` if it fits in 32 bits, and a `Long` otherwise.
- A number with a decimal point or an exponent is a `Double`.
- The suffix `%` makes a whole number an `Integer`, and `&` makes it a `Long`.
- The suffix `!` makes a number a `Single`, and `#` makes it a `Double`.
- The exponent may be written with `e` or with `d`, so `1.5e3` and `1.5d3` are the same `Double` value.
- Underscores may separate digits, as in `1_000_000`. An underscore must stand between two digits.

Hexadecimal, octal and binary literals start with `&H`, `&O` and `&B`. Their digits are read as unsigned bits, so
`&HFF` is 255 and `&HFFFFFFFF` is the `Long` value 4294967295, not -1.

```basic title="Literal forms and their types"
Print 2147483647
Print 2147483648
Print 1_000_000
Print &HFF; &O17; &B1010
Print 3.0#
Print 2.5!
Print 1.5e3
```
```output
 2147483647
 2147483648
 1000000
 255 15 10
 3
 2.5
 1500
```

A literal that is too large for its type is an error, WB2113. A literal may use the magnitude one past the largest
value of its type only directly after a minus sign, so `-2147483648` and `-9223372036854775808` are accepted as the
smallest values of their types. Without the minus sign the same magnitude is WB2113.

```basic error=WB2113
Dim i As Integer = 3000000000
Print i
```

## Conversions

WasBas converts values between types in two ways: implicitly, when a value is assigned, passed or used in an operation,
and explicitly, with a conversion function.

### Implicit conversion

A value converts implicitly to a wider type without any message. The order from narrow to wide is `Integer`, `Long`,
`Single`, `Double`. A `Long` may be stored in a `Single` without a message, even though a large `Long` can lose its
lowest digits in that step.

A value converts to a narrower type only in these cases:

- A constant that fits in the narrower type. The compiler checks the value, and a constant that does not fit is WB2113.
- A `Double` or `Single` that is assigned to a whole-number type. The value is rounded to the nearest whole number, with
  halves going to the even neighbour. The compiler warns with WB3101, "rounds to the nearest even integer".
- A `Long` assigned to an `Integer` is an error, WB2105, because the value may lose data. Use `CInt` to say that you
  accept the conversion.

Text and numbers never convert implicitly. Assigning a number to a `String` is WB2104, a type mismatch.

```basic error=WB2105
Dim big As Long = 5
Dim small As Integer = big
Print small
```

### Explicit conversion

The functions `CInt`, `CLng`, `CSng` and `CDbl` convert a value to the named type. `CInt` and `CLng` round to the nearest whole number, with halves going to the even neighbour. A value outside the range
of the target type raises runtime error 6.

```basic title="Explicit conversions with rounding"
Print CInt(2.5)
Print CInt(3.5)
Print CInt(-2.5)
Print CInt(-3.5)
Print CInt(2.4999)
Print CLng(-7.5)
Print CInt(True)
Print CSng(0.1)
Print CDbl(CSng(0.1)) = 0.1
```
```output
 2
 4
-2
-4
 2
-8
-1
 0.1
False
```

`True` converts to -1 and `False` to 0. To turn a number into a Boolean, compare it with a value, for example
`n <> 0`. Comparisons are covered in [[operators]].

The conversion `CInt` raises error 6 for the value 2147483647.5, which is slightly above the largest `Integer`. A value of
2147483647.25 is still valid and gives 2147483647.

```basic runtime-error=6
Dim d As Double = 2147483647.5
Print CInt(d)
```

### Text and numbers

The functions `Str` and `Val` convert between numbers and text. `Str` returns the text of a number without a leading
space, and `Val` reads the number at the start of a string, returning 0 when there is none. The `&` operator also turns
a number into text, without a leading space, so `"Wasm" & 42` is `Wasm42`.

## Printing numbers

`Print` formats values in a fixed way, which is worth knowing before you compare printed output with expected output.

- A non-negative number is printed with one leading space, which takes the place of the sign. A negative number has a
  minus sign and no space.
- A `String` and a `Boolean` are printed without a leading space.
- A `Double` or `Single` uses ordinary decimal notation while its decimal exponent is from -5 to 15. Outside that range it
  uses E-notation, such as `1E+16` or `1E-6`.
- `Single` values print the shortest text that identifies the stored value, so `0.1` as a `Single` prints as `0.1`.

```basic title="Where Print changes to E-notation"
Print 1e15
Print 1e16
Print 0.00001
Print 0.000001
Print -2.5e20
```
```output
 1000000000000000
 1E+16
 0.00001
 1E-6
-2.5E+20
```

## Single and Double precision

A `Single` keeps about seven significant digits, and a `Double` keeps about fifteen. The same sum gives different results
in the two types. The example below adds the decimal fractions 0.1 and 0.2 in both precisions.

```basic title="Single and Double side by side"
Dim a As Single = 0.1
Dim b As Single = 0.2
Print a + b
Print 0.1 + 0.2
Print CSng(16777217)
```
```output
 0.3
 0.30000000000000004
 16777216
```

The sum of two `Single` values is a `Single`, and it prints as `0.3`. The sum of two literals is a `Double`, and it shows
the rounding error of binary arithmetic. The value 16777217 cannot be stored exactly in a `Single`, so it becomes
16777216. Use `Double` for money-like sums and for counts that may grow beyond a few million.

## Overflow

Integer and Long arithmetic wraps around silently when the result leaves the range of the type. The default is
`Option Checked Off`, which gives the wrapped value without any message.

```basic title="Wrapping with Option Checked Off"
Option Checked Off
Dim a As Integer = 2147483647
a += 1
Print a
Dim big As Long = 9223372036854775807
Print big + 1
```
```output
-2147483648
-9223372036854775808
```

With `Option Checked On` the same overflow stops the program with runtime error 6, "Overflow". The error is raised at the
operation that overflowed, so no later statement runs.

```basic runtime-error=6
Option Checked On
Dim a As Integer = 2147483647
a += 1
Print a
```

A constant expression that overflows is found at compile time and reported as WB2113. Division by zero at run time raises
error 11, and a string longer than 16777216 code units raises error 7, "Out of memory".

## Strings

A `String` holds text as a sequence of UTF-16 code units. The function `Len` returns the number of code units, which is
the number of characters for ordinary text. Strings are compared by code unit, so `"abc" < "abd"` is `True`, and text
joins with `&`.

```basic title="Length, joining and comparison"
Dim s As String = "Wasm"
Print Len(s)
Print s & 42
Print "abc" < "abd"
Print Len("")
```
```output
 4
Wasm42
True
 0
```

## Common mistakes

The most frequent type errors are a mismatch between a value and the variable it is stored in, and a literal that is
too large for its type.

```basic error=WB2104
Dim label As String = 5
Print label
```

```basic error=WB2006
Dim b As Byte = 1
Print b
```

```basic runtime-error=6
Option Checked On
Dim total As Integer = 2000000000
total = total + total
Print total
```

## Summary

- WasBas has six built-in types: `Integer`, `Long`, `Single`, `Double`, `Boolean` and `String`.
- `Dim` gives a variable its type with `As`, or takes it from the initializer. Without either, the declaration is WB2009.
- A whole number is an `Integer` when it fits in 32 bits, and a `Long` otherwise. A decimal point or an exponent makes a
  `Double`. The suffixes `%`, `&`, `!` and `#` set the type of a literal.
- Widening conversions are implicit. Narrowing a non-constant `Long` to `Integer` is an error, and rounding a fraction to a
  whole number warns.
- `CInt`, `CLng`, `CSng` and `CDbl` convert explicitly. `CInt` rounds half to even.
- `Integer` and `Long` wrap on overflow unless `Option Checked On` is set, and then they raise error 6.
- `Print` puts a leading space before a non-negative number, and `Double` values use E-notation outside a fixed range.

## Exercises

1. Declare a `Long` variable with the value 4000000000 and print it. Then print the same value doubled.
2. Print the result of `CInt(-0.5)`, `CInt(0.5)` and `CInt(1.5)`, and explain the three results.
3. Find the error in `Dim i As Integer = 2147483648` and write a corrected declaration that keeps the same value.
4. Write a program that prints the length of the string `"Hello"` and joins it with the number 2, without a space.
5. Write a program with `Option Checked On` that overflows a `Long` and stops with error 6.

## Solutions

### Exercise 1

```basic title="A large Long"
Dim n As Long = 4000000000
Print n
Print n * 2
```
```output
 4000000000
 8000000000
```

### Exercise 2

```basic title="Rounding halves to even"
Print CInt(-0.5)
Print CInt(0.5)
Print CInt(1.5)
```
```output
 0
 0
 2
```

Halves go to the even neighbour, so 0.5 and -0.5 both round to 0, and 1.5 rounds to 2.

### Exercise 3

The literal 2147483648 is one more than the largest `Integer`, so it is WB2113. Declaring the variable as `Long` keeps the
value.

```basic title="The corrected declaration"
Dim i As Long = 2147483648
Print i
```
```output
 2147483648
```

### Exercise 4

```basic title="Length and join"
Dim word As String = "Hello"
Print Len(word)
Print word & 2
```
```output
 5
Hello2
```

### Exercise 5

```basic runtime-error=6
Option Checked On
Dim big As Long = 9223372036854775807
big += 1
Print big
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure"]},
```
New:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 12, Types and values" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M6-3: Chapter 13, Operators and precedence

**Files:**
- Create: `documentation/wasbas-manual/en/13-operators.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `language` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 13**

File: `documentation/wasbas-manual/en/13-operators.md`
`````markdown
---
id: operators
title: Operators and precedence
summary: Arithmetic, integer division and Mod, string joining, comparisons and logic, with the full precedence table.
---

An operator combines values into a new value. `+` adds two numbers, `&` joins two strings, `=` asks whether two values
are equal, and `And` combines two conditions. This chapter lists every operator that WasBas accepts, explains what each
one does with each type, and gives the precedence table that the parser uses. When an expression has more than one
operator, the precedence table decides which operation runs first. Values and their types are described in [[types]].

## Arithmetic

The arithmetic operators are `+`, `-`, `*`, `/`, `\`, `Mod` and `^`. Unary `-` and `+` change the sign of one value.

- `+`, `-` and `*` give the wider of their two operand types, so two `Integer` values give an `Integer`, and an
  `Integer` with a `Double` gives a `Double`. A result that does not fit is subject to the overflow rules in [[types]].
- `/` always divides as a decimal. Its result is a `Double`, except when both operands are `Single`, in which case the
  result is a `Single`.
- `\` divides whole numbers and discards the fraction. Before it divides, each operand is rounded to a whole number,
  with halves going to the even neighbour.
- `Mod` gives the remainder of a division. Its operands are rounded the same way as for `\`. The result takes the sign
  of the left operand.
- `^` raises a number to a power. Its result is a `Double`.

```basic title="The four division forms"
Print 7 / 2
Print 7 \ 2
Print 7 Mod 3
Print 2 ^ 10
Print -7 Mod 3
```
```output
 3.5
 3
 1
 1024
-1
```

Rounding before integer division can surprise you when the operands are fractions. The next example shows the effect.
The rounding is to the nearest even whole number, so 7.5 becomes 8 and 6.5 becomes 6.

```basic title="Integer division rounds its operands"
Print 7.5 \ 2
Print 6.5 \ 2
Print 2.5 Mod 2
Print 3.5 Mod 2
Print -2.5 \ 1
Print 9.4 \ 2.6
```
```output
 4
 3
 0
 0
-2
 3
```

> [!WARNING]
> A `Mod` with a zero divisor stops the program with runtime error 11, "Division by zero", and the same applies to a
> divisor that is a variable holding zero. The checker reports a constant zero divisor at compile time as WB2114.

## Text

The `&` operator joins two values into one `String`. It accepts numbers, Booleans and strings, and it converts a number
to its text without a leading space. The `+` operator also joins two strings, but it does not accept a number. A number
and a string with `+` is WB2102, a type mismatch in an operator.

```basic title="Joining text with &"
Dim name As String = "Ada"
Dim age As Integer = 36
Print name & " is " & age
Print "x" & 2 * 3
```
```output
Ada is 36
x6
```

`&` has a lower precedence than `+` and `*`, so `"x" & 2 * 3` joins `"x"` with the product 6. The precedence table at the
end of the chapter gives the full order.

## Comparisons

The comparison operators are `=`, `<>`, `<`, `<=`, `>` and `>=`. They compare two numbers, two strings, two Booleans, or
two values of the same enumeration. The result is a `Boolean`. Two numbers of different types are compared after the
narrower one is converted to the wider type. Two strings are compared by their UTF-16 code units, so the uppercase
letters come before the lowercase ones.

```basic title="Comparisons with numbers and strings"
Print "apple" < "banana"
Print "Zebra" < "apple"
Print 10 = 10.0
Print 3 <> 4
Print 0.1 + 0.2 = 0.3
```
```output
True
True
True
True
False
```

The last line is False because the sum of two decimal fractions in `Double` precision is not exactly 0.3. Compare
decimal values with a small tolerance when the exact value matters, and see [[types]] for the details.

`Is` and `IsNot` compare object references and accept `Nothing`. They are used with class instances, which [[classes]]
describes. They have the same precedence as the other comparisons.

## Logic

The logic operators are `Not`, `And`, `Or`, `Xor`, `Eqv` and `Imp`, together with the short-circuit forms `AndAlso` and
`OrElse`. Applied to two `Boolean` values, they give a `Boolean`. Applied to whole numbers, they work bit by bit on the
two's complement value. A `Boolean` is -1 for `True` and 0 for `False`, which is why the bitwise forms agree with the
logical ones on Booleans.

```basic title="Logic on Booleans and on bits"
Dim t As Boolean = True
Dim f As Boolean = False
Print t And f
Print t Or f
Print t Xor t
Print Not f
Print t And 6
Print Not 12
```
```output
False
True
False
True
 6
-13
```

`Eqv` is true when both operands are equal, and `Imp` is false only when the left operand is true and the right operand is
false. Both work on Booleans and bit by bit on integers.

```basic title="Eqv and Imp"
Print True Eqv False
Print True Imp False
Print False Imp False
Print True Xor True
```
```output
False
False
True
False
```

### Short-circuit operators

`AndAlso` and `OrElse` evaluate their right operand only when the left operand does not already decide the result. `And`
and `Or` always evaluate both operands, from left to right. The following program prints the tag of each function call
that runs, so the output shows which calls were skipped.

```basic title="Which calls run"
Function Probe(v As Boolean, tag As String) As Boolean
    Print tag;
    Return v
End Function
Print Probe(False, "a") AndAlso Probe(True, "b")
Print Probe(True, "c") OrElse Probe(True, "d")
Print Probe(False, "e") And Probe(True, "f")
Print Probe(True, "g") Or Probe(False, "h")
```
```output
aFalse
cTrue
efFalse
ghTrue
```

The output shows that `b` and `d` never ran. Use `AndAlso` and `OrElse` when the right operand would fail or be
expensive if the left operand already settled the answer. The two short-circuit operators accept only `Boolean`
operands.

> [!TIP]
> Put the cheap or safe test on the left of `AndAlso`. The right side then runs only when the left side passes.

## Assignment operators

The compound assignment operators read the variable, apply an operator, and store the result back in the same variable.
They are `+=`, `-=`, `*=`, `/=`, `\=`, `^=` and `&=`. There is no `Mod=`, so write `x = x Mod 3` for that case.

```basic title="Compound assignment"
Dim n As Integer = 10
n += 5
n *= 2
n \= 4
Print n
Dim s As String = "a"
s &= "b"
Print s
```
```output
 7
ab
```

## Precedence

The parser decides the order of operations with a fixed table. A higher level binds more tightly. Within one level, all
binary operators are left-associative, so `10 - 4 - 3` is `(10 - 4) - 3`. The table lists the operators from the
highest level to the lowest.

| Level | Operators | Kind |
| --- | --- | --- |
| 14 | `^` | binary |
| 13 | `-`, `+` | unary |
| 12 | `*`, `/` | binary |
| 11 | `\` | binary |
| 10 | `Mod` | binary |
| 9 | `+`, `-` | binary |
| 8 | `&` | binary |
| 7 | `=`, `<>`, `<`, `<=`, `>`, `>=`, `Is`, `IsNot` | binary |
| 6 | `Not` | unary |
| 5 | `And`, `AndAlso` | binary |
| 4 | `Or`, `OrElse` | binary |
| 3 | `Xor` | binary |
| 2 | `Eqv` | binary |
| 1 | `Imp` | binary |

Two rows need a note. The unary minus binds less tightly than `^`, so `-2 ^ 2` is `-(2 ^ 2)`, which is -4. The `Not`
operand is read at the level of the comparisons, so `Not 1 = 2` is `Not (1 = 2)`. Also, because `^` is left-associative,
`2 ^ 3 ^ 2` is `(2 ^ 3) ^ 2`, which is 64 and not 512. Many mathematics texts read it the other way, so add parentheses
when you mean the second reading.

```basic title="Precedence in practice"
Print 2 + 3 * 4
Print (2 + 3) * 4
Print -2 ^ 2
Print 2 ^ 3 ^ 2
Print "a" & 1 + 2
Print 1 + 2 = 3
Print Not 1 = 2
```
```output
 14
 20
-4
 64
a3
True
True
```

> [!TIP]
> Parentheses cost nothing at run time. Use them whenever a reader might need to think about the precedence table.

## Common mistakes

A few mistakes come back often: a `+` used for text and numbers, division by zero, and a comparison chained the way
it reads in mathematics.

```basic error=WB2102
Print "age " + 36
```

```basic runtime-error=11
Dim z As Integer = 0
Print 10 Mod z
```

```basic error=WB2102
Print 1 < 2 < 3
```

The last example is the chained comparison. The first comparison produces a `Boolean`, and a `Boolean` cannot be compared
with the number 3. Write `1 < 2 And 2 < 3` instead.

## Summary

- `/` gives a decimal result. `\` and `Mod` round their operands to whole numbers, and `Mod` takes the sign of the left
  operand.
- `^` gives a `Double`, and it binds more tightly than unary minus, so `-2 ^ 2` is -4.
- `&` joins text, and it binds less tightly than `+`.
- Comparisons give a `Boolean`. Strings compare by UTF-16 code unit.
- Logic operators work on Booleans, and bit by bit on integers. `AndAlso` and `OrElse` skip the right operand when they can.
- The compound operators are `+=`, `-=`, `*=`, `/=`, `\=`, `^=` and `&=`.
- The precedence table fixes the order. All binary operators are left-associative.

## Exercises

1. Print the average of the three integers 4, 7 and 9 as a decimal number, and then as a whole number with `\`.
2. Write a test that prints `True` when a number is even and `False` when it is odd, using `Mod`.
3. Predict the output of `Print 2 + 3 & "x"`, then run it to check.
4. Print the result of `d <> 0 AndAlso 10 \ d > 1` with `d` set to 0, and explain why the program does not stop with
   error 11.
5. Print `(-2) ^ 2` and explain why it differs from `-2 ^ 2`.

## Solutions

### Exercise 1

```basic title="The average of 4, 7 and 9"
Dim total As Integer = 4 + 7 + 9
Print total / 3
Print total \ 3
```
```output
 6.666666666666667
 6
```

The first line is the decimal result. The `\` form drops the fraction.

### Exercise 2

```basic title="Even or odd"
Dim n As Integer = 8
Print n Mod 2 = 0
n = 9
Print n Mod 2 = 0
```
```output
True
False
```

### Exercise 3

```basic title="Plus before ampersand"
Print 2 + 3 & "x"
```
```output
5x
```

The `+` binds more tightly than `&`, so the sum 5 is joined with the text.

### Exercise 4

```basic title="Short-circuit guard"
Dim d As Integer = 0
Print d <> 0 AndAlso 10 \ d > 1
```
```output
False
```

The left operand is False, so `AndAlso` does not evaluate `10 \ d`, and the division by zero never runs.

### Exercise 5

```basic title="Parentheses change the sign"
Print (-2) ^ 2
Print -2 ^ 2
```
```output
 4
-4
```

With parentheses, the minus sign belongs to the number -2, which is then squared. Without them, the power is computed
first and the minus sign is applied to the result.
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types"]},
```
New:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 13, Operators and precedence" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M6-4: Chapter 14, Making decisions and jumping

**Files:**
- Create: `documentation/wasbas-manual/en/14-control-flow.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `language` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 14**

File: `documentation/wasbas-manual/en/14-control-flow.md`
`````markdown
---
id: control-flow
title: Making decisions and jumping
summary: Every If, Select Case and loop form, Exit and Continue, labels and GoTo, and the forms that this build rejects.
---

A program that only runs its statements from top to bottom can do one thing only. Control flow adds the choices and the
repetitions: a statement runs when a condition holds, a block runs for each value of a selector, a group of statements
runs again and again. This chapter describes every control statement that WasBas accepts. The loops are introduced with
examples in [[loops]], and this chapter gives the complete set of forms and their rules. Two forms that other languages
use, `GoSub` and `On … GoTo`, are rejected by this build and are covered at the end.

## If

An `If` statement runs its statements when a condition is true. The condition may be a `Boolean` or a number, and a
number counts as true when it is not zero. A condition of any other type is WB2106.

The block form ends with `End If`, and it may have any number of `ElseIf` clauses and at most one `Else` clause:

```syntax
If condition Then
    statements
[ElseIf condition Then
    statements]
[Else
    statements]
End If
```

```basic title="A block If with ElseIf and Else"
Dim score As Integer = 72
If score >= 90 Then
    Print "A"
ElseIf score >= 70 Then
    Print "B"
ElseIf score >= 50 Then
    Print "C"
Else
    Print "F"
End If
```
```output
B
```

The clauses are tested from top to bottom, and the first true condition wins. The rest are skipped. An `ElseIf` placed
after `Else` is WB1018, because the `Else` clause has to be the last one.

The single-line form puts the whole `If` on one line. Its statements follow `Then` and are separated by colons. An `Else`
on the same line starts the second group. A single-line `If` takes simple statements only, so a loop or a `Select` inside
it is WB1027.

```basic title="Single-line If"
Dim x As Integer = 5
If x > 3 Then Print "big"
If x Mod 2 = 0 Then Print "even" Else Print "odd"
If x = 5 Then Print "a"; : Print "b"
If 0 Then Print "never" Else Print "zero is false"
```
```output
big
odd
ab
zero is false
```

> [!TIP]
> Use the block form as soon as a branch has more than one statement, or when a later reader will want to add one. The
> single-line form is best for a single guard, such as `If x < 0 Then x = 0`.

## Select Case

`Select Case` compares one value, the subject, with several values in turn. Each `Case` clause lists one or more items,
and the body of the first matching clause runs. The other clauses are skipped, even when they would also match.

```syntax
Select Case subject
    Case item[, item ...]
        statements
    [Case Else
        statements]
End Select
```

Each item has one of four forms:

- A single value, such as `Case 3` or `Case "red"`.
- A list of values separated by commas, such as `Case 1, 2, 3`.
- A range with `To`, such as `Case 2 To 4`. Both ends are included.
- A comparison with `Is`, such as `Case Is < 3`. The keyword `Is` must be followed by one of the comparison operators.

```basic title="Values, ranges and Case Else"
Dim x As Double = 2.5
Select Case x
    Case Is < 3
        Print "below 3"
    Case 2 To 4
        Print "2 to 4"
    Case Else
        Print "else"
End Select
Select Case 7
    Case 1 To 5
        Print "no"
End Select
Print "end"
```
```output
below 3
end
```

The first clause matched, so `2 To 4` was not tried for the value 2.5. The second `Select` has no matching clause and no
`Case Else`, so it runs nothing. Each value in a `Case` must be comparable with the subject. A string item with a numeric
subject is WB2102.

```basic title="Comma lists with strings"
Dim fruit As String = "pear"
Select Case fruit
    Case "apple", "pear"
        Print "pome"
    Case "plum"
        Print "drupe"
End Select
```
```output
pome
```

`Case Else` must be the last clause. Any `Case` clause after `Case Else` is WB1017.

## For … Next

`For … Next` repeats its body for each value of a counter, from a start value to an end value, in steps of `Step`. When
`Step` is missing, the step is 1.

```syntax
For counter = start To end [Step step]
    statements
Next [counter]
```

The loop works in this order. First it sets the counter to the start value. Then it tests the counter against the end
value, and the body runs only if the counter has not passed the end. After the body it adds the step and tests again.
This test-first order means that the body may run zero times.

```basic title="Zero trips and the counter after the loop"
Dim i As Integer
Dim n As Integer
For i = 5 To 1
    n += 1
Next
Print n; i
For i = 1 To 0 Step -1
    n += 1
Next
Print n; i
```
```output
 0 5
 2-1
```

The first loop runs zero times, and the counter keeps the start value 5. The second loop has a negative step, so it runs
for 1 and then 0, and the counter ends at -1, one step past the end. The counter of a loop holds the value that failed the
test, which is the value after the last step.

The counter must be a numeric variable, of type `Integer`, `Long`, `Single` or `Double`. Any other counter is WB2115. The name after `Next` is optional, but when it is given it must match the counter, or the checker reports
WB1015.

`Exit For` leaves the innermost `For` loop at once, and `Continue For` skips to the next value of the counter.

```basic title="Exit For and Continue For in nested loops"
Dim i As Integer
Dim j As Integer
For i = 1 To 3
    For j = 1 To 3
        If j = 2 Then Continue For
        If i = 2 Then Exit For
        Print i; j
    Next
Next
```
```output
 1 1
 1 3
 3 1
 3 3
```

`Exit For` in the inner loop left only the inner loop, and the outer loop went on with `i` equal to 3. `Continue For` in
the inner loop went to `j` equal to 3 without running the rest of the body.

### For Each

`For Each` visits each element of an array or of a collection in order. It has no counter, and its loop variable is set
to the element. The form is:

```syntax
For Each name [As type] In collection
    statements
Next [name]
```

The array form is described in [[arrays]], and the form that reads through a class with a `Count` property and an
item access is described in [[classes]].

## Do … Loop

The `Do` loop has four forms, which differ in where the test stands and whether it is a `While` or an `Until` test.

- `Do … Loop` has no test. It runs until an `Exit Do` leaves it.
- `Do While cond … Loop` tests at the top, so the body may run zero times.
- `Do … Loop While cond` tests at the bottom, so the body runs at least once.
- `Do Until cond … Loop` and `Do … Loop Until cond` place the test at the top and at the bottom in the same way, with the
  test reversed. The body runs while the condition is false.

Writing a test at both the top and the bottom is WB1016.

```basic title="A bottom test and a top-of-loop Until"
Dim n As Integer = 10
Do
    Print n;
    n += 1
Loop While n < 3
Print
n = 0
Do
    n += 1
    Print n;
Loop Until n = 3
Print
```
```output
 10
 1 2 3
```

The first loop runs once, even though its condition is false from the start. The second loop tests after each pass, and it
stops when `n` reaches 3.

`Exit Do` leaves the innermost `Do` loop, and `Continue Do` skips the rest of the body and starts the next pass. In the
next example, `Continue Do` skips the even numbers, and `Exit Do` stops at the first odd number above 7.

```basic title="Exit Do and Continue Do"
Dim n As Integer
Do
    n += 1
    If n Mod 2 = 0 Then Continue Do
    If n > 7 Then Exit Do
    Print n;
Loop
Print
Print n
```
```output
 1 3 5 7
 9
```

The `Continue Do` comes before the `Exit Do` test, so the even values never reach the `Print`. The `Exit Do` finds 9, and
the program prints the counter after the loop.

## While … Wend

`While … Wend` is the older loop form. It tests the condition at the top, as `Do While` does, and it has no bottom test.
Use it when you want the form that most BASIC readers know.

```basic title="While and Wend"
Dim k As Integer = 0
While k < 3
    k += 1
    Print k;
Wend
Print
```
```output
 1 2 3
```

`Exit While` leaves the innermost `While` loop, and `Continue While` starts its next pass. Both forms are accepted, because
`While` is one of the words that `Exit` and `Continue` take. The full list is in the table in the next section.

## Exit and Continue

`Exit` names the kind of block that it leaves, and it must stand inside a block of that kind.

| Statement | Leaves or continues | Allowed inside |
| --- | --- | --- |
| `Exit For` | The innermost `For` loop | A `For` loop |
| `Exit Do` | The innermost `Do` loop | A `Do` loop |
| `Exit While` | The innermost `While` loop | A `While` loop |
| `Exit Select` | The `Select` block | A `Select` block |
| `Exit Sub` | The current Sub | A Sub |
| `Exit Function` | The current Function | A Function |
| `Exit Try` | The `Try` block | A `Try` block |
| `Continue For`, `Continue Do`, `Continue While` | The next pass of that loop | A loop of the same kind |

An `Exit` or `Continue` that is not inside a block of its kind is WB1020 or WB1021. The `Exit Select` example below
shows the statement inside a `Select` that is itself inside a loop.

```basic title="Exit Select inside a loop"
Dim i As Integer
For i = 1 To 3
    Select Case i
        Case 2
            Print "two";
            If i = 2 Then Exit Select
            Print " never";
        Case Else
            Print i;
    End Select
    Print "|";
Next
Print
```
```output
 1|two| 3|
```

`Exit Select` stopped the `Select` block for the value 2 and nothing else, so the `Print "|"` after the block still ran.

## Labels and GoTo

A label gives a name to a place in the program, so that `GoTo` can jump there. A label has one of two forms:

- A name followed by a colon, alone on its line, such as `Start:`. The colon must be followed by the end of the line.
- A whole number at the start of a line, such as `10`. The number is the label, and the statement after it on the same
  line is the labelled statement.

`GoTo` jumps to a label in the same procedure. A jump to a label that does not exist is WB2007. A label name that is used
twice in one procedure is WB2008. The label may stand before or after the jump.

```basic title="GoTo with numeric line labels"
Dim i As Integer
10 i += 1
20 If i < 3 Then GoTo 10
30 Print "i ="; i
GoTo 50
40 Print "skipped"
50 Print "end"
```
```output
i = 3
end
```

The statement `GoTo 50` skipped the `Print "skipped"` line. The jump backwards to `10` repeated the increment. The checker
reports the statement after an unconditional jump as unreachable, WB3002, until the next label. The label on line 40
ends that stretch, so the statement there is not reported.

```basic title="GoTo with named labels, forward and backward"
Dim n As Integer
Print "start"
GoTo Skip
Print "never"
Skip:
n += 1
Print "pass"; n
If n < 3 Then GoTo Skip
Print "end"
```
```output
start
pass 1
pass 2
pass 3
end
```

The forward jump skips the `Print "never"` statement. The backward jump repeats the block after `Skip:` until `n` reaches 3.

`GoTo` may not jump into or out of a `Try` block, which is WB2403, and the label must be in the same procedure as the
jump. The `GoTo` statement is not a substitute for the loops above, and most programs need no `GoTo` at all.

> [!WARNING]
> A `GoTo` into the middle of a block, such as an `If` body or a loop body, is not part of the rules that this chapter
> states. Write your jumps to the level of the statements around them, and use a loop or an `Exit` when you want to leave
> a block.

## Return in a flow

`Return` ends a procedure and gives its value. Its rules belong to the chapter on procedures, [[procedures]]. At the top
level of a program, a `Return` is WB1024. A Sub may not return a value, which is WB1022, and a Function must return one,
which is WB1023.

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
End
Greet:
Print "hello"
Return
```

## Common mistakes

The mistakes below are the ones that the checker catches most often in control flow.

```basic error=WB1016
Dim n As Integer
Do While n < 3
    n += 1
Loop While n < 3
```

```basic error=WB1020
Exit For
```

```basic error=WB1018
If 1 > 2 Then
    Print "a"
Else
    Print "b"
ElseIf 2 > 1 Then
    Print "c"
End If
```

```basic error=WB1015
Dim i As Integer
Dim j As Integer
For i = 1 To 3
    Print i
Next j
```

```basic error=WB1027
Dim x As Integer = 1
If x > 0 Then While x < 3
```

## Summary

- `If` runs its block when the condition is true. `ElseIf` and `Else` follow in order, and only the first true branch runs.
  The single-line form takes simple statements only.
- `Select Case` runs the first matching clause. Items are values, comma lists, `To` ranges, or `Is` comparisons.
- `For` runs for each value of its counter, with `Step` as the increment. The counter keeps its failing value after the loop.
- `Do` has a top test or a bottom test, using `While` or `Until`. A `Do` without a test runs until `Exit Do`.
- `While … Wend` tests at the top.
- `Exit` and `Continue` name the kind of block they act on, and they must stand inside a block of that kind.
- Labels are names with a colon alone on a line, or line numbers. `GoTo` jumps within a procedure.
- `GoSub`, `Return` used with `GoSub`, and every form of `On` are not supported in this build, and they are WB4001.

## Exercises

1. Write an `If` block that prints `pass` for a score of 50 or more and `fail` otherwise, and check it with the score 49.
2. Use a `For` loop with `Step 2` to add the odd numbers from 1 to 9, and print the sum.
3. Use a `Do` loop with `Exit Do` to find the first whole number whose square is greater than 50, and print it.
4. Write a `Select Case` that prints `small` for values below 10, `medium` for values from 10 to 20, and `large` for
   everything else. Test it with 15.
5. The program below has an error, WB1016. Fix it so that it prints the numbers 1 to 3.

```basic error=WB1016
Dim n As Integer
Do While n < 3
    n += 1
    Print n;
Loop While n < 3
```

## Solutions

### Exercise 1

```basic title="A pass mark"
Dim score As Integer = 49
If score >= 50 Then
    Print "pass"
Else
    Print "fail"
End If
```
```output
fail
```

### Exercise 2

```basic title="Sum of the odd numbers"
Dim k As Integer
Dim total As Integer
For k = 1 To 9 Step 2
    total += k
Next
Print total
```
```output
 25
```

### Exercise 3

```basic title="The first square above 50"
Dim n As Integer = 0
Do
    n += 1
    If n * n > 50 Then Exit Do
Loop
Print n
```
```output
 8
```

### Exercise 4

```basic title="Three size classes"
Dim v As Integer = 15
Select Case v
    Case Is < 10
        Print "small"
    Case 10 To 20
        Print "medium"
    Case Else
        Print "large"
End Select
```
```output
medium
```

### Exercise 5

The loop tests `n < 3` at the bottom as well as at the top, which is the double test that WB1016 reports. The fix keeps
the bottom test and removes the top one, so the body runs at least once.

```basic title="One test only"
Dim n As Integer
Do
    n += 1
    Print n;
Loop While n < 3
Print
```
```output
 1 2 3
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators"]},
```
New:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 14, Making decisions and jumping" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M6-5: Chapter 15, Procedures and parameters

**Files:**
- Create: `documentation/wasbas-manual/en/15-procedures.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `language` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 15**

File: `documentation/wasbas-manual/en/15-procedures.md`
`````markdown
---
id: procedures
title: Procedures and parameters
summary: Sub and Function, ByVal and ByRef, Optional and named arguments, Static locals, scope and recursion.
---

A procedure is a named block of statements that you can call from several places in a program. A `Sub` does a job and
returns nothing. A `Function` does a job and gives back a value. Procedures take parameters, which are the values that
the caller hands over, and a caller may pass them by value or by reference. This chapter describes every part of
that: the declarations, the parameter modes, the optional and named arguments, the rules for local and global names,
the `Static` locals that keep their value between calls, and recursion. Arrays as parameters are covered in [[arrays]],
and the rules for user-defined types and classes are covered in [[classes]].

## Sub and Function

A `Sub` is called as a statement. A `Function` is called inside an expression, and it gives back one value that its
declaration names.

```syntax
Sub name([parameters])
    statements
End Sub

Function name([parameters]) As type
    statements
End Function
```

```basic title="A Sub and a Function"
Sub Greet(name As String)
    Print "Hi "; name
End Sub
Function Square(n As Integer) As Integer
    Return n * n
End Function
Greet "Ann"
Print Square(7)
```
```output
Hi Ann
 49
```

A Sub is called either by its name followed by the arguments, as in `Greet "Ann"`, or with the keyword `Call`, as in
`Call Greet("Ann")`. When the arguments are in parentheses, `Call` is needed only for clarity. A `Function` is usually
called inside an expression, and its parentheses are required when it takes arguments.

### Returning a value

A `Function` gives its value in one of two ways. The `Return` statement ends the function and gives the value that
follows it. Alternatively, you may assign the value to the function's own name, which sets the result without ending
the function. The bare name on the right side reads the result so far.

```basic title="Two ways to give a result"
Function SumTo(n As Integer) As Long
    Dim i As Integer
    For i = 1 To n
        SumTo = SumTo + i
    Next
End Function
Function Label(n As Integer) As String
    Label = "#"
    If n > 0 Then Label = Label & n
End Function
Print SumTo(100)
Print Label(5); Label(0)
```
```output
 5050
#5#
```

The `Return` rules are checked. A `Sub` may not return a value, which is WB1022. A `Function` must return a value, so a
bare `Return` in a `Function` is WB1023. A `Return` at the top level of a program is WB1024.

```basic error=WB1022
Sub Show()
    Return 5
End Sub
```

`Exit Sub` leaves a Sub at once, and `Exit Function` leaves a Function, and in a Function the result is the value
assigned so far. A `Return` in the body of a Function is the more usual way to finish it.

```basic title="Exit Sub and an early Return"
Sub Show(n As Integer)
    If n < 0 Then
        Print "negative"
        Exit Sub
    End If
    Print "value"; n
End Sub
Function FindFirst(limit As Integer) As Integer
    Dim i As Integer
    For i = 1 To limit
        If i * i > 20 Then Return i
    Next
    Return -1
End Function
Show(-4)
Show(2)
Print FindFirst(10)
Print FindFirst(3)
```
```output
negative
value 2
 5
-1
```

## Parameters by value and by reference

Each parameter is either `ByVal` or `ByRef`. Without a keyword, a parameter is `ByVal`.

A `ByVal` parameter receives a copy of the argument. The procedure may change its copy freely, and the caller's variable
stays the same.

A `ByRef` parameter works differently. When the call starts, the value of the argument is copied into the parameter. When
the procedure returns, the parameter's final value is copied back into the caller's variable. So a `ByRef` parameter
changes the argument only at the end of the call, and the caller sees the result after the call returns.

```basic title="ByVal keeps the caller's value, ByRef copies it back"
Sub Change(x As Integer, ByVal s As String)
    x = 99
    s = "changed"
    Print x; s
End Sub
Dim a As Integer = 1
Dim t As String = "orig"
Change a, t
Print a; t
Dim g As Integer = 1
Sub SetBoth(ByRef x As Integer)
    x = 10
    g = 20
    Print "inside"; x; g
End Sub
SetBoth g
Print "after"; g
```
```output
 99changed
 1orig
inside 10 20
after 10
```

The first call passed both arguments by value, because `x` has no keyword and so is `ByVal` by default. The changes stayed
inside `Change`, and `a` and `t` kept their values. The second call uses a `ByRef` parameter. Inside `SetBoth`, `g` was
set to 20 directly, and `x` was set to 10. When the procedure returned, the value of `x` was copied back into `g`, so the
last line prints 10 and overwrites the 20.

> [!WARNING]
> A `ByRef` argument must have exactly the same type as the parameter. Passing an `Integer` to a `ByRef Long` parameter is
> WB2015. Use a variable of the right type, or pass the value `ByVal` if the procedure does not need to change it.

```basic error=WB2015
Sub Take(ByRef v As Long)
    v = 1
End Sub
Dim n As Integer
Take n
```

An argument that is not a variable, such as `v + 0` or the literal `5`, has no variable to copy back. It is passed in a
temporary. The procedure works on the temporary, and nothing is copied back to the caller, so the caller's variable keeps
its value.

```basic title="A temporary for an expression argument"
Sub Bump(ByRef x As Integer)
    x += 100
    Print x
End Sub
Dim v As Integer = 1
Bump v + 0
Print v
Bump 5
Bump v
Print v
```
```output
 101
 1
 105
 101
 101
```

An element of an array or a field of a user-defined type is a variable, so it can be passed `ByRef` and it is copied back
to its place. This is the same rule as for a plain variable.

Arrays are different. An array argument is always passed by reference, and the procedure works on the same array as the
caller, without a copy. [[arrays]] shows the complete rules.

## Optional parameters

An `Optional` parameter may be omitted by the caller. It needs a constant default value, which is used when the argument
is left out.

```syntax
Sub name(required As type, Optional name As type = constant)
```

Once a parameter is `Optional`, every parameter after it must also be `Optional`. A required parameter after an optional
one is WB2012. An `Optional` parameter without a `= value` default is WB2013. A default that names a variable, such as
`Optional n As Integer = k` with a module variable `k`, is WB2001 instead, because the default is evaluated where the
signature is declared, and the module variable is not in scope there. Write a literal default, such as `= 2`.

```basic title="Optional parameters and their defaults"
Sub Show(text As String, Optional times As Integer = 2, Optional sep As String = "-")
    Dim i As Integer
    Dim s As String
    For i = 1 To times
        s = s & text
        If i < times Then s = s & sep
    Next
    Print s
End Sub
Function Area(w As Double, Optional h As Double = 1) As Double
    Return w * h
End Function
Show "ab"
Show "ab", 3
Show "ab", 3, "+"
Print Area(2.5); Area(2.5, 2)
```
```output
ab-ab
ab-ab-ab
ab+ab+ab
 2.5 5
```

The call `Show "ab"` omitted both optional arguments, so `times` was 2 and `sep` was `-`. In the last line, `Print Area(2.5);
Area(2.5, 2)` prints the two results with a semicolon, which puts them on one line.

## Named arguments

An argument may be given by name with the `:=` operator. Named arguments may follow the positional ones, and they may
come in any order. A named argument that is positional after a named one is WB1032. An argument name that the procedure
does not have is WB2126, and an argument given twice is WB2127.

```basic title="Named arguments in any order"
Function Tiles(w As Integer, Optional h As Integer = 1, Optional pad As String = ".") As String
    Dim s As String
    Dim i As Integer
    For i = 1 To w * h
        s = s & pad
    Next
    Return w & "x" & h & " " & s
End Function
Sub Greet(who As String, Optional greeting As String = "Hello", Optional mark As String = "!")
    Print greeting & ", " & who & mark
End Sub
Print Tiles(3)
Print Tiles(2, pad:="#")
Print Tiles(pad:="*", h:=2, w:=2)
Greet "Bob", mark:="?"
Greet greeting:="Hi", who:="Cy"
```
```output
3x1 ...
2x1 ##
2x2 ****
Hello, Bob?
Hi, Cy!
```

A call must supply every required parameter, and too many or too few arguments is WB2010. The arity rule applies
to named calls too, because a missing required parameter is an argument that was not supplied.

```basic error=WB2010
Function Square(n As Integer) As Integer
    Return n * n
End Function
Print Square(1, 2)
```

```basic error=WB1032
Function Tiles(w As Integer, Optional h As Integer = 1) As String
    Return "x"
End Function
Print Tiles(w:=2, 3)
```

A `ParamArray` parameter, which takes any number of extra arguments, must be the last parameter and must be one-dimensional.
Otherwise the declaration is WB2128.

## Scope

A name is visible in the block where it is declared, and in the blocks inside that block. There are three kinds of
variables in a program.

- A local variable is declared with `Dim` inside a procedure. It exists for one call of that procedure, and other
  procedures cannot see it.
- A top-level variable is declared with `Dim` outside every procedure in the entry file. Procedures can read and change it,
  as the examples above show. `Dim Shared` makes such a variable visible to the other files of a project, as described in
  [[modules]].
- A `Static` local is declared inside a procedure with `Static`, and it keeps its value between calls.

A local variable may have the same name as a top-level variable. Inside the procedure, the local name hides the global one.

```basic title="A local hides a global of the same name"
Dim x As Integer = 1
Sub Local1()
    Dim x As Integer = 50
    x += 1
    Print "local"; x
End Sub
Local1
Print "global"; x
```
```output
local 51
global 1
```

The statement `Dim x` inside the procedure creates a new variable, so the global `x` is unchanged. To change a global from
inside a procedure without a local of the same name, use the global's name with no `Dim`. A `Dim` for a name that is
already declared in the same scope is WB2002.

## Static locals

A `Static` local keeps its value between calls. Its initializer runs once, when the program starts, and it must be a
constant, or the checker reports WB2112. A `Static` statement outside a procedure is WB2016.

```basic title="Static locals keep their values"
Function NextId() As Integer
    Static counter As Integer = 100
    counter += 1
    Return counter
End Function
Sub Tick()
    Static n As Integer
    n += 1
    Print "tick"; n
End Sub
Print NextId(); NextId(); NextId()
Tick
Tick
```
```output
 101 102 103
tick 1
tick 2
```

Each `Static` variable belongs to its procedure, and no other procedure can see it. A procedure that is called recursively
shares its static locals among all of its calls.

## Recursion

A procedure may call itself. Each call has its own local variables and parameters, so the results of the nested calls do
not interfere. A recursive procedure needs a case that stops the recursion, or it runs out of stack.

```basic title="Factorial by recursion"
Function Fact(n As Integer) As Long
    If n <= 1 Then Return 1
    Return n * Fact(n - 1)
End Function
Dim i As Integer
For i = 0 To 20 Step 5
    Print i; Fact(i)
Next
```
```output
 0 1
 5 120
 10 3628800
 15 1307674368000
 20 2432902008176640000
```

When the recursion goes too deep, the program stops with runtime error 28, "Out of stack space". The example below
never reaches a stopping case.

```basic runtime-error=28
Function Down(n As Integer) As Integer
    Return Down(n + 1)
End Function
Print Down(0)
```

## Common mistakes

The mistakes below are the ones that the checker reports most often for procedures.

```basic error=WB2012
Sub Pair(Optional a As Integer = 1, b As Integer)
    Print a; b
End Sub
```

```basic error=WB2013
Sub Scale(Optional n As Integer)
    Print n
End Sub
```

```basic error=WB2001
Dim k As Integer = 2
Sub Scale(Optional n As Integer = k)
    Print n
End Sub
```

```basic error=WB2016
Static n As Integer
```

```basic runtime-error=6
Option Checked On
Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Print Twice(2000000000)
```

## Summary

- A `Sub` is called as a statement, and a `Function` is called inside an expression and gives back a value.
- A `Function` gives its value with `Return` or by assigning to its own name.
- `ByVal` passes a copy. `ByRef` copies the value in and copies the final value back, so the argument must have the same type.
- An argument that is an expression gets a temporary and nothing is copied back. Arrays are always passed by reference.
- `Optional` parameters come last and need constant defaults. Named arguments use `:=` and may come in any order.
- A local declared with `Dim` hides a global of the same name. `Static` locals keep their value between calls.
- A recursive procedure needs a stopping case. Too deep a recursion is runtime error 28.

## Exercises

1. Write a `Sub` named `Swap` with two `ByRef Integer` parameters, call it with two variables, and print both.
2. Write a `Function` named `Max` that returns the larger of two `Integer` values, and print `Max(3, 9)`.
3. Write a `Function` named `Power` with an `Optional` exponent whose default is 2, and print `Power(3)` and `Power(2, 5)`.
4. Write a recursive `Function` named `Fib` that returns the Fibonacci number for its argument, with `Fib(0)` equal to 0 and
   `Fib(1)` equal to 1, and print `Fib(10)`.
5. Write a `Sub` with a `Static` counter that prints `call` and the number of calls so far, and call it three times.

## Solutions

### Exercise 1

```basic title="Swap with ByRef"
Sub Swap(ByRef a As Integer, ByRef b As Integer)
    Dim t As Integer = a
    a = b
    b = t
End Sub
Dim p As Integer = 1
Dim q As Integer = 2
Swap p, q
Print p; q
```
```output
 2 1
```

### Exercise 2

```basic title="Max of two values"
Function Max(a As Integer, b As Integer) As Integer
    If a > b Then Return a
    Return b
End Function
Print Max(3, 9)
```
```output
 9
```

### Exercise 3

```basic title="Power with an optional exponent"
Function Power(base As Integer, Optional exp As Integer = 2) As Double
    Return base ^ exp
End Function
Print Power(3)
Print Power(2, 5)
```
```output
 9
 32
```

The `^` operator gives a `Double`, so the function's result is a `Double` and prints in the same way.

### Exercise 4

```basic title="Fibonacci by recursion"
Function Fib(n As Integer) As Integer
    If n <= 1 Then Return n
    Return Fib(n - 1) + Fib(n - 2)
End Function
Print Fib(10)
```
```output
 55
```

### Exercise 5

```basic title="A static call counter"
Sub Count()
    Static calls As Integer
    calls += 1
    Print "call"; calls
End Sub
Count
Count
Count
```
```output
call 1
call 2
call 3
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow"]},
```
New:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 15, Procedures and parameters" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M6-6: Chapter 16, Arrays

**Files:**
- Create: `documentation/wasbas-manual/en/16-arrays.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `language` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 16**

File: `documentation/wasbas-manual/en/16-arrays.md`
`````markdown
---
id: arrays
title: Arrays
summary: Fixed and dynamic arrays, bounds, several dimensions, ReDim, Preserve, Erase, LBound and UBound, and arrays as parameters.
---

An array holds a numbered row of values of one type. Each value is an element, and its number is the index, which you
write in parentheses after the array's name. Arrays let a program keep many values under one name, such as the scores of
a class or the cells of a board, and a loop can visit them one after another. This chapter describes how an array is
declared, how its bounds are set, how a dynamic array changes size, how several dimensions work, and how arrays are
passed to procedures. The loop statements that go over arrays are described in [[control-flow]], and the procedure rules
that apply to array parameters are in [[procedures]].

## Declaring a fixed array

A fixed array has bounds that are set when it is declared. The number in parentheses after the name is the upper bound,
and the lower bound is 0 unless you say otherwise. An array declared with `Dim a(3)` therefore has four elements, with
indexes 0, 1, 2 and 3.

```syntax
Dim name(upper) As type
Dim name(lower To upper) As type
```

```basic title="Upper bounds and the element count"
Dim a(3) As Integer
Dim i As Integer
For i = 0 To 3
    a(i) = i * i
Next
Print a(3); UBound(a)
```
```output
 9 3
```

The second form gives both bounds, and the lower bound may be negative. The bounds may be any `Integer` expression that
is known when the statement runs, so `Dim b(n * 2) As Integer` is valid when `n` is a variable. A bound that is a `Long`
is WB2105, because the index must be an `Integer`.

```basic title="Explicit and negative lower bounds"
Dim a(1 To 5) As Integer
Dim b(-2 To 2) As String
Dim i As Integer
For i = -2 To 2
    b(i) = "b" & i
Next
Print LBound(a); UBound(a)
Print LBound(b); UBound(b)
Print b(-2); b(0); b(2)
```
```output
 1 5
-2 2
b-2b0b2
```

A bound pair whose lower end is above its upper end gives a negative size, and the program stops with runtime error 9.
An array may hold at most 16777216 elements, and a larger request stops the program with runtime error 7.

### Default values

Every element starts with a default value that depends on its type. A numeric element is 0, a `Boolean` element is `False`,
and a `String` element is the empty string. The example below shows the empty strings as `[]`.

```basic title="Elements start with default values"
Dim names(3) As String
Dim i As Integer
Dim s As String
names(1) = "Ann"
names(3) = "Cy"
For i = 0 To 3
    s = s & "[" & names(i) & "]"
Next
Print s
Print Len(names(0))
```
```output
[][Ann][][Cy]
 0
```

### Subscripts and range checks

An index outside the bounds of its dimension stops the program with runtime error 9, "Subscript out of range". The
example below uses the index 4 for an array whose largest index is 3.

```basic runtime-error=9
Dim a(3) As Integer
Print a(4)
```

The index must be an `Integer`. A `Long` index is WB2105, and the fix is to convert the index with `CInt` or to declare
the variable as `Integer`.

## Several dimensions

An array with more than one dimension has one index for each dimension, separated by commas. The number of dimensions is
the rank. The declaration `Dim m(2, 3)` makes a rank-2 array with three rows of indexes 0 to 2 and four columns of indexes
0 to 3, which is 12 elements in all.

```basic title="A two-dimensional table"
Dim m(2, 3) As Integer
Dim r As Integer
Dim c As Integer
For r = 0 To 2
    For c = 0 To 3
        m(r, c) = r * 10 + c
    Next
Next
For r = 0 To 2
    For c = 0 To 3
        Print m(r, c);
    Next
    Print
Next
Print UBound(m, 1); UBound(m, 2); LBound(m, 2)
```
```output
 0 1 2 3
 10 11 12 13
 20 21 22 23
 2 3 0
```

The last line shows `UBound` and `LBound` for each dimension. Their use is described in the next section.

## Dynamic arrays and ReDim

A dynamic array is declared with empty parentheses, as in `Dim a() As Integer`. It has no size until a `ReDim` statement
allocates it. Until then its bounds are 0 and -1, so `UBound` is -1, and any index is out of range.

```syntax
Dim name() As type
ReDim [Preserve] name(bounds)
```

`ReDim` allocates the array with the bounds that you give, and the new elements start with their default values. A second
`ReDim` gives the array new bounds and discards the old elements, unless you add `Preserve`.

```basic title="Unallocated, allocated, and reallocated"
Dim a() As Integer
Print LBound(a); UBound(a)
ReDim a(3)
Print LBound(a); UBound(a); a(3)
a(3) = 7
ReDim a(1 To 2)
Print LBound(a); UBound(a); a(2)
```
```output
 0-1
 0 3 0
 1 2 0
```

### ReDim Preserve

`ReDim Preserve` keeps the elements whose indexes lie in both the old and the new bounds. Elements outside the common range
are lost, and new elements take their default values. The lower bound may move, and the example below moves it.

```basic title="Preserve keeps the common range"
Dim a() As Integer
Dim i As Integer
ReDim a(1 To 3)
For i = 1 To 3
    a(i) = i * 10
Next
ReDim Preserve a(1 To 5)
For i = 1 To 5
    Print a(i);
Next
Print
ReDim Preserve a(2 To 4)
For i = 2 To 4
    Print a(i);
Next
Print
ReDim Preserve a(1)
Print UBound(a); a(0); a(1)
```
```output
 10 20 30 0 0
 20 30 0
 1 0 0
```

`Preserve` works for an array of any rank, as long as the rank does not change. A two-dimensional table is enlarged the
same way: `ReDim Preserve m(2, 2)` keeps every element whose two indexes lie inside both the old and the new bounds.

A `ReDim` may not change the rank of an array, which is WB2117. A `ReDim` of an array declared with fixed bounds is WB2116,
because only dynamic arrays may be resized.

```basic error=WB2116
Dim f(3) As Integer
ReDim f(5)
```

### Erase

`Erase` releases the contents of an array. For a dynamic array, the array becomes unallocated again, with bounds 0 and -1.
For a fixed array, every element is reset to its default value, and the bounds stay as they were.

```basic title="Erase and ReDim again"
Dim a() As Integer
ReDim a(2)
a(1) = 5
Erase a
Print UBound(a)
ReDim a(2)
Print a(1); UBound(a)
```
```output
-1
 0 2
```

## LBound and UBound

`LBound` gives the lowest index of a dimension, and `UBound` gives the highest. Both take an optional second argument, the
dimension number, which starts at 1. Without it, the first dimension is used. A dimension number outside the rank is
runtime error 9.

```basic title="Bounds of each dimension"
Dim g(,) As String
Print UBound(g, 1); UBound(g, 2)
ReDim g(1 To 3, -1 To 1)
Print LBound(g); UBound(g); LBound(g, 2); UBound(g, 2)
g(3, -1) = "corner"
Print g(3, -1); Len(g(1, 0))
```
```output
-1-1
 1 3-1 1
corner 0
```

The declaration `Dim g(,) As String` gives a rank-2 dynamic array. Its first `UBound` is -1 because nothing is allocated
yet.

## Arrays as parameters

An array parameter is declared with empty parentheses, as in `a() As Integer`. An array argument is always passed by
reference. The procedure works on the caller's array, and it does not receive a copy, so changes are visible after the call.
This rule is not affected by `ByVal` or `ByRef`. The procedures in this example fill an array and add up its elements.

```basic title="Arrays are passed by reference"
Sub Fill(a() As Integer, v As Integer)
    Dim i As Integer
    For i = LBound(a) To UBound(a)
        a(i) = v + i
    Next
End Sub
Function Total(a() As Integer) As Long
    Dim i As Integer
    For i = LBound(a) To UBound(a)
        Total = Total + a(i)
    Next
End Function
Dim nums(1 To 4) As Integer
Fill nums, 10
Print nums(1); nums(4)
Print Total(nums)
```
```output
 11 14
 50
```

The parameter has no fixed size, so the procedure reads its bounds with `LBound` and `UBound`. A call may pass any array of
the same rank and element type.

## Array literals and whole-array assignment

An array literal lists its elements in braces, as in `{4, 5, 6}`. A literal without a target has the lowest bound 0. When
the literal is assigned to a dynamic array variable, the variable takes its shape and element type from the literal.

```basic title="Assigning a literal to a dynamic array"
Dim a() As Integer
a = {4, 5, 6}
Print UBound(a); a(0)
```
```output
 2 4
```

Whole-array assignment is allowed only for dynamic array variables and for the result of a Function. Assigning an array to
a fixed array is WB4001, so copy the elements with a loop instead.

```basic error=WB4001
Dim x(2) As Integer
Dim y(2) As Integer
x = y
```

Arrays of arrays are not supported, and an array of a user-defined type or class is declared like any other array.

## Common mistakes

The mistakes below are the ones that the checker reports most often for arrays.

```basic error=WB2105
Dim l As Long = 1
Dim a(3) As Integer
Print a(l)
```

```basic error=WB2116
Dim f(3) As Integer
ReDim f(5)
```

```basic runtime-error=9
Dim a(3) As Integer
Print a(-1)
```

```basic error=WB2117
Dim m(,) As Integer
ReDim m(3)
```

## Summary

- A fixed array is declared with an upper bound, or with `lower To upper`. Its elements start with default values.
- A dynamic array is declared with `()` and allocated with `ReDim`. Its bounds are 0 and -1 until then.
- `ReDim` replaces the contents, and `ReDim Preserve` keeps the common range. The rank can not change.
- `Erase` releases a dynamic array, and it resets a fixed array to its default values.
- `LBound` and `UBound` give the bounds of any dimension, and a dimension outside the rank is runtime error 9.
- An array parameter is passed by reference, so the procedure works on the caller's array.
- A whole array may be assigned only to a dynamic variable, and an index must be an `Integer`.

## Exercises

1. Declare an array of five squares with the bounds 1 To 5, fill it with a loop, and print the element at index 5.
2. Declare a table with two rows and three columns, fill it with the product of the row and column numbers, and print the
   row with index 2.
3. Declare a dynamic array, allocate three elements, then use `ReDim Preserve` to add a fourth element. Print the values of
   the first three elements.
4. Declare a dynamic array, fill it, and use `Erase` to empty it. Print `UBound` before and after.
5. Write a `Sub` named `ReverseItems` that reverses an `Integer` array in place, and call it on an array of 1 To 4 values.

## Solutions

### Exercise 1

```basic title="The squares from 1 to 5"
Dim sq(1 To 5) As Integer
Dim i As Integer
For i = 1 To 5
    sq(i) = i * i
Next
Print sq(5)
```
```output
 25
```

### Exercise 2

```basic title="A product table"
Dim t(1, 2) As Integer
Dim r As Integer
Dim c As Integer
For r = 0 To 1
    For c = 0 To 2
        t(r, c) = (r + 1) * (c + 1)
    Next
Next
For c = 0 To 2
    Print t(1, c);
Next
Print
```
```output
 2 4 6
```

Row index 1 is the second row of the table, so its values are the products of 2 with 1, 2 and 3.

### Exercise 3

```basic title="Growing an array with Preserve"
Dim v() As Integer
ReDim v(0 To 2)
v(0) = 1: v(1) = 2: v(2) = 3
ReDim Preserve v(0 To 3)
Print v(0); v(1); v(2)
```
```output
 1 2 3
```

### Exercise 4

```basic title="Erase a dynamic array"
Dim e() As Integer
ReDim e(4)
Print UBound(e)
Erase e
Print UBound(e)
```
```output
 4
-1
```

### Exercise 5

```basic title="Reversing an array in place"
Sub ReverseItems(a() As Integer)
    Dim i As Integer
    Dim j As Integer
    Dim t As Integer
    i = LBound(a)
    j = UBound(a)
    Do While i < j
        t = a(i)
        a(i) = a(j)
        a(j) = t
        i += 1
        j -= 1
    Loop
End Sub
Dim d(1 To 4) As Integer
d(1) = 1: d(2) = 2: d(3) = 3: d(4) = 4
ReverseItems d
Print d(1); d(2); d(3); d(4)
```
```output
 4 3 2 1
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures"]},
```
New:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures", "16-arrays"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 16, Arrays" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M6-7: Chapter 17, Working with text

**Files:**
- Create: `documentation/wasbas-manual/en/17-strings.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `language` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 17**

File: `documentation/wasbas-manual/en/17-strings.md`
`````markdown
---
id: strings
title: Working with text
summary: Measure, cut, search and change text, convert numbers to text and back, and work with character codes.
---

Most programs handle text: names, messages, file names, the words a player types. A *string* is a piece of text, and
WasBas stores one as a row of characters. This chapter shows every string function that WasBas has. Each one gets an
example, and the last sections explain how numbers become text, how `Print` shows them, and how characters map to
codes.

## The string functions at a glance

The table lists the functions of this chapter. Each name links to its entry in the reference, and the entry lists the
parameters and the errors. The names with a `$` at the end, such as `Mid$`, are aliases: they do the same as the plain
name, and this book uses the plain names.

| Function | Gives back | What it does |
|---|---|---|
| [[Len]] | `Integer` | the number of characters in a string |
| [[UCase]] and [[LCase]] | `String` | the same text in capitals or in small letters |
| [[Trim]], [[LTrim]] and [[RTrim]] | `String` | the text without spaces at the ends |
| [[Left]], [[Right]] and [[Mid]] | `String` | a part of the text, counted from the start, the end or a position |
| [[InStr]] | `Integer` | the position of one text inside another, or 0 |
| [[Replace]] | `String` | the text with every match of one part replaced |
| [[String]] | `String` | a text made of one character repeated |
| [[Space]] | `String` | a text made of spaces |
| [[Str]] | `String` | a number or a Boolean value as text |
| [[Val]] | `Double` | the number at the start of a text |
| [[Chr]] | `String` | the one-character text of a code |
| [[Asc]] | `Integer` | the code of the first character of a text |

A *character* in WasBas is a *code unit* of the UTF-16 encoding. Most characters take one code unit. A character
outside the first 65,536 takes two, as the example in the section on codes shows. So [[Len]] counts code units, which
is what you see for ordinary text.

## Measuring and changing case

[[Len]] returns the length of a string, and [[UCase]] and [[LCase]] change its letters to capitals or small letters.
This program measures a name, cleans it up and prints it in both cases:

```basic title="Measuring and changing a name"
' Measure a name, change its case and clean up its spaces
Dim name As String = "  ada LOVELACE  "
Print "length: " & Len(name)
Print "trimmed: [" & Trim(name) & "]"
Print "upper: " & UCase(Trim(name))
Print "lower: " & LCase(Trim(name))
```
```output
length: 16
trimmed: [ada LOVELACE]
upper: ADA LOVELACE
lower: ada lovelace
```

The name has 16 characters, two spaces at each end included. The `&` operator joins the pieces of each line. A number
joined with `&` prints without a leading space, as the section on numbers explains.

`UCase` and `LCase` change only the letters of the ASCII range and of Latin-1, the letters with accents that European
languages use. Letters outside these ranges stay as they are:

```basic title="Case of accented letters"
' Latin-1 letters change case; the German sharp s and other scripts stay as they are
Print UCase("straße")
Print LCase("ÄÖÜ")
```
```output
STRAßE
äöü
```

The sharp s, `ß`, has no capital of its own in this function, so it stays as it is.

## Removing spaces

[[Trim]] removes the spaces at both ends of a string, [[LTrim]] only at the start and [[RTrim]] only at the end. Only
the space character counts. A tab is not a space, so it stays:

```basic title="Removing spaces from both ends"
' Trim, LTrim and RTrim remove spaces, and only spaces
Dim padded As String = "   WasBas   "
Print "[" & Trim(padded) & "]"
Print "[" & LTrim(padded) & "]"
Print "[" & RTrim(padded) & "]"
Print "tab kept: " & Len(Trim(TAB & "x "))
```
```output
[WasBas]
[WasBas   ]
[   WasBas]
tab kept: 2
```

The tab in the last line stays, because [[Trim]] removes only the trailing space. The text is then a tab and an `x`,
two characters long.

## Cutting out parts of a text

[[Left]] returns the first characters of a string, [[Right]] the last ones, and [[Mid]] a part that starts at a
position you choose. [[Mid]] takes the position first, counted from 1, and an optional number of characters. Without
that number, [[Mid]] returns everything from the position to the end.

This program splits a file name at its dot:

```basic title="Splitting a file name"
' Split a file name into its base name and its extension
Dim file As String = "report2026.txt"
Dim dot As Integer = InStr(file, ".")
Print "base: " & Left(file, dot - 1)
Print "extension: " & Mid(file, dot + 1)
Print "last 3: " & Right(file, 3)
Print "middle: " & Mid(file, 7, 4)
```
```output
base: report2026
extension: txt
last 3: txt
middle: 2026
```

[[InStr]] finds the dot, at position 11. `Left(file, dot - 1)` takes the ten characters before it, and
`Mid(file, dot + 1)` everything after it.

Asking for more characters than the text has is not an error. [[Left]] and [[Right]] return the whole text when the
count is larger than its length, and [[Mid]] returns an empty text when the position lies past the end. A count below
zero is an error, as the last section of this chapter shows.

## Finding text

[[InStr]] returns the position of one text inside another, counted from 1. It returns 0 when the text is not there.
With a start position, [[InStr]] takes three arguments in the order *start*, *text* and *find*, and the search begins at
*start*. Without a start position it takes *text* and *find*:

```basic title="Finding every match"
' Search "banana" for "an" again and again, starting after each match
Dim text As String = "banana"
Dim position As Integer = 1
Dim found As Integer
Do
    found = InStr(position, text, "an")
    If found = 0 Then Exit Do
    Print "match at " & found
    position = found + 1
Loop
```
```output
match at 2
match at 4
```

The first search starts at position 1 and finds "an" at position 2. The next search starts at position 3, which is
after the first match. It finds the second match at position 4, and the third search finds nothing, so the loop ends.

> [!NOTE]
> [[InStr]] returns 0 when the searched text is empty, even when the text to find is empty too. For an empty text to
> find, it returns the start position when that position lies inside the text, as in `InStr(2, "banana", "")`, which
> gives 2.

## Replacing text

[[Replace]] returns a copy of a text in which every match of one part is replaced by another part. The search is case
sensitive, it runs from left to right, and each match is used only once:

```basic title="Replacing text"
' Replace is case sensitive, works from left to right and never reuses a match
Print Replace("a-b-c", "-", " / ")
Print Replace("Bob and bob", "bob", "Ann")
Print Replace("aaaa", "aa", "b")
Print "[" & Replace("abc", "", "x") & "]"
```
```output
a / b / c
Bob and Ann
bb
[abc]
```

In the third line the two pairs of "a" each form one match, so the result has two "b". The last line shows a rule that
is easy to forget: an empty text to find changes nothing, and the result is the original text.

## Repeating characters and spaces

[[String]] returns a text made of one character repeated, and [[Space]] returns a text made of spaces. [[String]]
takes the count first and then either a code or a text. From a text it uses the first character:

```basic title="A box around a title"
' Draw a title inside a frame made of repeated characters
Dim title As String = "WasBas"
Dim edge As String = String(Len(title) + 4, "*")
Print edge
Print "* " & title & " *"
Print edge
```
```output
**********
* WasBas *
**********
```

The frame is four characters wider than the title, so `Len(title) + 4` gives the width of the edge. The count of
[[String]] and [[Space]] may be 0, which gives an empty text.

## Numbers as text

[[Str]] converts a number or a Boolean value into text, and [[Val]] goes the other way. [[Val]] reads a number from
the start of a text and ignores everything after it. The example shows both:

```basic title="Numbers as text"
' Str turns numbers and Boolean values into text; Val reads a number from the start of text
Dim count As Integer = 42
Dim text As String = Str(count) & " items"
Print text
Print "twice: " & Str(count * 2)
Print "flag: " & Str(3 > 2)
Print Val("3.5 kg")
Print Val("  17 apples") + 1
Print Val("apples")
```
```output
42 items
twice: 84
flag: True
 3.5
 18
 0
```

[[Str]] and `&` both give text without a leading space, so `"twice: " & Str(count * 2)` has no gap after the colon.
The last three lines are numbers, and `Print` writes a space in front of every non-negative number. That is why they
begin with a space.

[[Val]] stops at the first character that cannot be part of a number, and it returns 0 when the text starts with no
number at all. It accepts leading spaces and tabs, an optional sign, the digits, one decimal point and an exponent
that starts with `E`, `e`, `D` or `d`. Some further rules:

- A hexadecimal number starts with `&H`, an octal number with `&O` and a binary number with `&B`. `Val("&HFF")` is
  255, and the prefix letters may be upper or lower case.
- A sign in front of the prefix is not part of the number: `Val("-&HFF")` gives 0.
- A number with an exponent far beyond the range of `Double` gives `Inf`.
- Underscores end the number: `Val("1_000")` gives 1.

```basic title="Val reads hexadecimal, octal and binary"
' Val accepts the &H, &O and &B prefixes
Print Val("&HFF")
Print Val("&O17")
Print Val("&B101")
Print Val("&H1G")
```
```output
 255
 15
 5
 1
```

## How numbers print

`Print` and `&` do not show numbers in the same way. `Print` writes a space in front of every number that is not
negative, so that the numbers of a list stay apart. `&` and [[Str]] write the number as it is. The example puts the two
side by side:

```basic title="Print adds a space, Str does not"
' Print adds a space in front of a positive number; Str and & do not
Dim n As Integer = 7
Print n
Print "[" & Str(n) & "]"
Print "[" & n & "]"
Print n; "apples"
Print -n
```
```output
 7
[7]
[7]
 7apples
-7
```

The rules for the other number types are the same. Integers and `Long` values print as plain digits with a minus
sign where needed. `Double` and `Single` values print in one of two forms, and the rules are these:

- The number gets as many digits as it needs to read back as the same value, and no more. A `Double` may show up to
  17 digits, and a `Single` up to 9.
- A `Double` uses the usual decimal form for values from 0.00001 up to, but not including, 10000000000000000 (1E+16).
  A `Single` uses it for values from 0.00001 up to, but not including, 100000000 (1E+8).
- Outside those limits the number uses the exponent form. It has one digit before the point, the other digits after
  it, then `E`, a sign that is always shown, and the exponent without leading zeros, as in `1E-6` or `-2.5E+20`.
- Zero prints as 0, negative zero too. The special values print as `NaN`, `Inf` and `-Inf`.
- A `Boolean` prints as `True` or `False` without a leading space.

The next example shows the forms with a `Double` value on each line:

```basic title="How numbers print"
' Print writes each number in the form WasBas chooses for its size
Dim part As Single = 0.1
Print 2.5
Print 100.0
Print 1234.5
Print 7 / 2
Print 1 / 3
Print 1e15
Print 1e16
Print 0.00001
Print 0.000001
Print part
Print -0.75
```
```output
 2.5
 100
 1234.5
 3.5
 0.3333333333333333
 1000000000000000
 1E+16
 0.00001
 1E-6
 0.1
-0.75
```

The value of `1 / 3` has no exact decimal form. The shortest text that reads back as the same `Double` has 16 digits after
the point, so that is what `Print` shows.

The two floating-point types have different precision. A `Single` keeps fewer digits, and its results often print
shorter:

```basic title="Single and Double precision"
' A Single holds fewer digits than a Double, so its results print shorter
Dim one As Single = 1
Dim three As Single = 3
Dim a As Single = 0.1
Dim b As Single = 0.2
Print one / three
Print a + b
Print 0.1 + 0.2
```
```output
 0.33333334
 0.3
 0.30000000000000004
```

The `Single` values print with the fewest digits that give the same `Single` back, which is why `a + b` shows 0.3.
The `Double` in the last line keeps its full precision.

## Padding numbers in columns

WasBas has no format function. To line up numbers, convert each one with [[Str]], measure the text with [[Len]] and
put the right number of spaces in front with [[Space]]:

```basic title="Right-aligning a column"
' Right-align three numbers in a column six characters wide
Dim values(2) As Integer
values(0) = 1
values(1) = 334
values(2) = 1000
Dim i As Integer
Dim text As String
For i = 0 To 2
    text = Str(values(i))
    Print Space(6 - Len(text)) & text
Next
```
```output
     1
   334
  1000
```

The number of spaces is the width of the column minus the length of the text. Because the column is six characters
wide, the number 1000 gets two spaces in front of it.

## Characters and codes

Every character has a code, and [[Asc]] and [[Chr]] convert in both directions. [[Asc]] returns the code of the first
character of a text, and [[Chr]] returns the one-character text for a code from 0 to 65535. The constants [[CRLF]],
[[LF]], [[TAB]] and [[QUOTE]] give the characters that you need most often:

| Constant | Text | Code | Use |
|---|---|---|---|
| [[CRLF]] | carriage return and line feed | 13 and 10 | a line break for files and text fields that expect Windows line ends |
| [[LF]] | line feed | 10 | a line break in a text |
| [[TAB]] | tab | 9 | a separator between fields, such as the columns of a text that another program reads |
| [[QUOTE]] | double quote | 34 | a quote inside a text, because a quote in the text ends it |

```basic title="Characters and codes"
' Asc gives the code of a character, Chr gives the character of a code
Print Asc("A")
Print Chr(97)
Print "He said " & QUOTE & "hi" & QUOTE
Print Asc(TAB); Asc(LF); Len(CRLF)
```
```output
 65
a
He said "hi"
 9 10 2
```

The code of `"A"` is 65, and `Chr(97)` gives the small letter `a`. The last line shows the codes of the three special
characters. [[CRLF]] has two characters, so its [[Len]] is 2.

A character outside the first 65,536 codes takes two code units. That pair of codes is called a *surrogate pair*. You
can build such a character from its two halves with [[Chr]], and [[Len]] counts both:

```basic title="A character outside the first 65 536"
' One emoji takes two code units, and Len counts both
Dim smile As String = Chr(55357) & Chr(56832)
Print smile
Print "length: " & Len(smile)
```
```output
😀
length: 2
```

To break a text into lines, join the pieces with [[LF]]. This works in the console and in files:

```basic title="Two lines from one Print"
' LF starts a new line inside the text
Print "first" & LF & "second"
```
```output
first
second
```

> [!TIP]
> Use [[CRLF]] when a file or another program expects Windows line ends, and [[LF]] everywhere else. Most text in a
> WasBas program needs no line ends at all, because `Print` already starts a new line.

## Common mistakes

Three mistakes account for most text errors: passing a number where text is expected, asking for a negative count and
trusting [[Val]] to report bad input. The first one is a compile error, because [[Len]] accepts text only:

```basic error=WB2011 title="Len of a number"
' Mistake: Len measures text, and a number is not text
Dim total As Integer = 12345
Print Len(total)
```

The fix is to convert the number first. [[Str]] turns it into text, and then [[Len]] can measure it:

```basic title="Measuring the digits"
' Str turns the number into text, and Len counts its characters
Dim total As Integer = 12345
Print "digits: " & Len(Str(total))
```
```output
digits: 5
```

The second mistake is a count below zero. [[Left]], [[Right]], [[Mid]] with a length, [[Space]] and [[String]] stop the
program with runtime error 5, "Illegal function call". The same error comes from [[Mid]] with a start below 1, from
[[Asc]] of an empty text, from [[Chr]] with a code outside the range 0 to 65535. The program prints what it has printed up to that point:

```basic runtime-error=5 title="A negative count"
' Mistake: Left needs a count of 0 or more
Dim n As Integer = 2
Print Left("WasBas", n)
n = n - 5
Print Left("WasBas", n)
```
```output
Wa
```

The first call works and prints `Wa`. The second call has the count -3, and the program stops at that line. The error
is listed as [[rt5]] in the runtime error appendix.

The third mistake is quieter. [[Val]] never reports an error, so a text that is not a number gives 0 without a warning:

```basic title="Val does not complain"
' Val returns 0 for text that holds no number, and it gives no warning
Print Val("abc")
Print Val("12abc")
```
```output
 0
 12
```

If the input has to be a number, check it before you trust the result, for example by comparing the text with
[[Str]] of the number you get back.

## Summary

- [[Len]] counts the code units of a string. [[UCase]] and [[LCase]] change the case of ASCII and Latin-1 letters only.
- [[Trim]], [[LTrim]] and [[RTrim]] remove spaces only, never tabs.
- [[Left]], [[Right]] and [[Mid]] cut out parts. A count below zero is error 5.
- [[InStr]] finds a text and returns its position, or 0. [[Replace]] replaces every match from left to right.
- [[String]] repeats a character and [[Space]] makes spaces.
- [[Str]] converts a number or a Boolean value to text without a leading space. [[Val]] reads the number at the start of
  a text and returns 0 when there is none.
- `Print` writes a space in front of a non-negative number. `&` and [[Str]] do not.
- [[Asc]] and [[Chr]] convert between characters and codes. [[CRLF]], [[LF]], [[TAB]] and [[QUOTE]] are constants.

The reference entries [[Len]], [[Mid]], [[InStr]] and [[Str]] list every parameter and error of these functions.

## Exercises

1. Print the text `wasbas` in capitals on one line, and its length on the next line, as `length: 6`.
2. A line of settings has the form `key=value`, such as `speed=120`. Store the setting in a `String`, then print the key and
   the value on two lines. Use [[InStr]], [[Left]] and [[Mid]].
3. Count how many times the letter `a` appears in `banana`. Use a loop with [[InStr]], as in the section on finding
   text, and print `a appears 3 times`.
4. Print a frame around the word `Hi`: a line of stars, a line with the word between two stars and a line of stars.
   Make the frame with [[String]] and the width with [[Len]].
5. The text `2026` holds a year. Use [[Val]] to read it, add 1 and print `next year: 2027`.

## Solutions

### Exercise 1

[[UCase]] changes the letters, and [[Len]] counts them:

```basic title="Solution 1: capitals and length"
' Capitals of a word, and its length
Dim word As String = "wasbas"
Print UCase(word)
Print "length: " & Len(word)
```
```output
WASBAS
length: 6
```

### Exercise 2

The position of the equal sign splits the setting. The key ends one character before it, and the value starts one
character after it:

```basic title="Solution 2: key and value"
' Split a setting at its equal sign
Dim setting As String = "speed=120"
Dim equals As Integer = InStr(setting, "=")
Print "key: " & Left(setting, equals - 1)
Print "value: " & Mid(setting, equals + 1)
```
```output
key: speed
value: 120
```

### Exercise 3

Each match moves the search start one position past the match. Counting the matches gives the answer:

```basic title="Solution 3: counting letters"
' Count the letter a in banana by searching again after each match
Dim text As String = "banana"
Dim position As Integer = 1
Dim found As Integer
Dim count As Integer
Do
    found = InStr(position, text, "a")
    If found = 0 Then Exit Do
    count += 1
    position = found + 1
Loop
Print "a appears " & count & " times"
```
```output
a appears 3 times
```

### Exercise 4

The edge is the width of the word plus four characters, so the middle line has two spaces and two stars around the
word:

```basic title="Solution 4: a frame around Hi"
' A frame around one word
Dim word As String = "Hi"
Dim edge As String = String(Len(word) + 4, "*")
Print edge
Print "* " & word & " *"
Print edge
```
```output
******
* Hi *
******
```

### Exercise 5

[[Val]] reads the text as a number, so the addition works on numbers. The `&` operator then joins the result to the
label:

```basic title="Solution 5: next year"
' Read a year from text and print the next one
Dim text As String = "2026"
Print "next year: " & (Val(text) + 1)
```
```output
next year: 2027
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures", "16-arrays"]},
```
New:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures", "16-arrays", "17-strings"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 17, Working with text" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M6-8: Chapter 18, Math and random numbers

**Files:**
- Create: `documentation/wasbas-manual/en/18-math.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `language` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 18**

File: `documentation/wasbas-manual/en/18-math.md`
`````markdown
---
id: math
title: Math and random numbers
summary: Use every math function, control rounding, convert between number types and draw random numbers from a seed.
---

Programs calculate all the time: prices with tax, distances between sprites, angles for a turning ship, the chance of
a hit. WasBas has a function for each common calculation, and this chapter shows all of them. It also explains the
rounding rules, because the same number can round up in one function and down in another, and it covers random
numbers. A random number in WasBas comes from a seed, so the same seed always gives the same numbers, which makes
programs repeatable.

## The math functions at a glance

The table lists every math function. The argument types of each function are listed in its reference entry. Most
functions take a `Double`, and any number you pass is converted to `Double` first.

| Function | Gives back | What it does |
|---|---|---|
| [[Abs]] | the type of the argument | the absolute value, without the sign |
| [[Sgn]] | `Integer` | -1, 0 or 1, the sign of the argument |
| [[Int]] | the type of the argument | the largest whole number that is not greater than the argument |
| [[Fix]] | the type of the argument | the argument without its fraction, rounded toward zero |
| [[CInt]] | `Integer` | the argument rounded to the nearest whole number, halves to even |
| [[CLng]] | `Long` | the same, as a `Long` |
| [[CSng]] | `Single` | the argument as a `Single` |
| [[CDbl]] | `Double` | the argument as a `Double` |
| [[Sqr]] | `Double` | the square root |
| [[Sin]], [[Cos]] and [[Tan]] | `Double` | sine, cosine and tangent of an angle in radians |
| [[Atn]] | `Double` | the arc tangent, the angle in radians whose tangent is the argument |
| [[Exp]] | `Double` | *e* raised to the power of the argument |
| [[Log]] | `Double` | the natural logarithm |
| [[Min]] and [[Max]] | the type of the arguments | the smaller or the larger of two numbers |
| [[Rnd]] | `Double` | a random number from 0 up to, but not including, 1 |
| [[Randomize]] | nothing | starts the random numbers from a seed |

Powers are not in this table, because WasBas writes them with the `^` operator. WasBas
has no built-in constant for pi. `4 * Atn(1)` computes it.

## Absolute value and sign

[[Abs]] drops the minus sign of a number, and it keeps the type of the argument. [[Sgn]] reports the direction of a
number: -1 for a negative number, 1 for a positive one and 0 for zero. Its result is always an `Integer`:

```basic title="Absolute value and sign"
' Abs drops the minus sign; Sgn reports which way a number points
Dim temperature As Integer = -7
Print Abs(temperature)
Print Sgn(temperature)
Print Sgn(0)
Print Abs(-2.5)
```
```output
 7
-1
 0
 2.5
```

The smallest `Integer`, -2147483648, has no positive partner of the same type, so [[Abs]] returns it unchanged by
default. With `Option Checked On` it raises error 6 instead, as the next example shows:

```basic runtime-error=6 title="Abs under Option Checked"
' Under Option Checked, the absolute value of the smallest Integer overflows
Option Checked On
Dim low As Integer = -2147483647 - 1
Print "low: " & low
Print "absolute: " & Abs(low)
```
```output
low: -2147483648
```

## Rounding to whole numbers

WasBas has four functions that turn a fraction into a whole number, and they round differently. [[Int]] rounds down,
toward negative infinity. [[Fix]] cuts off the fraction, which rounds toward zero. [[CInt]] rounds to the nearest whole
number. The example compares them on a positive and a negative value:

```basic title="Floor, truncate and round"
' Int rounds down, Fix cuts toward zero, CInt rounds to the nearest whole number
Print "Int: " & Int(2.7) & " and " & Int(-2.7)
Print "Fix: " & Fix(2.7) & " and " & Fix(-2.7)
Print "CInt: " & CInt(2.7) & " and " & CInt(-2.7)
```
```output
Int: 2 and -3
Fix: 2 and -2
CInt: 3 and -3
```

For positive numbers [[Int]] and [[Fix]] agree. For negative numbers they differ, because [[Fix]] moves toward zero and
[[Int]] moves down. [[Int]] and [[Fix]] keep the type they are given: an `Integer` argument gives an `Integer` back.

### Halves round to the even neighbor

When a number lies exactly halfway between two whole numbers, [[CInt]] and [[CLng]] round it to the even one. This
rule is called *banker's rounding*, and it keeps the totals of many rounded values from drifting up or down:

```basic title="Halves round to the even neighbor"
' CInt rounds a half to the even whole number, so 2.5 goes down and 3.5 goes up
Print "2.5 becomes " & CInt(2.5)
Print "3.5 becomes " & CInt(3.5)
Print "-2.5 becomes " & CInt(-2.5)
Print "2.4999 becomes " & CInt(2.4999)
```
```output
2.5 becomes 2
3.5 becomes 4
-2.5 becomes -2
2.4999 becomes 2
```

[[CLng]] follows the same rule and gives a `Long`. A value that does not fit in the result type stops the program with
runtime error 6, "Overflow":

```basic runtime-error=6 title="Too big for an Integer"
' CInt needs a value that fits in an Integer, and 3000000000 does not
Dim big As Double = 3000000000
Print "converting"
Print CInt(big)
```
```output
converting
```

> [!WARNING]
> Storing a fraction in a whole-number variable without [[CInt]] also rounds to the even neighbor, but the compiler
> warns about it with [[WB3101]]. Write [[CInt]] or [[CLng]] yourself to say that you want the rounding, and the
> warning goes away.

## Converting between number types

The conversion functions [[CSng]] and [[CDbl]] change the type of a number without a loss of value, except for the
precision that a `Single` cannot hold. Use them when a value of one floating-point type must go into the other, which
the compiler does not do by itself:

```basic title="Converting between types"
' Each conversion function returns the type that its name says
Dim s As Single = CSng(0.1)
Print s
Print CDbl(CSng(0.5)) / 2
Print CSng(16777217)
Print CInt(True); CDbl(False)
```
```output
 0.1
 0.25
 16777216
-1 0
```

The `Single` in the third line cannot hold 16777217, so it becomes the nearest value it can hold, 16777216. The last line
shows that a `Boolean` converts to numbers too: `True` becomes -1 and `False` becomes 0.

Widening is automatic. An `Integer` can go into a `Long`, `Single` or `Double` variable, a `Long` into a `Single` or
`Double`, and a `Single` into a `Double`. Narrowing a value that is not a constant is different for each pair of types.
A fraction stored in an `Integer` rounds, with a warning, as the next callout explains. Any other narrowing needs an
explicit conversion, and the compiler stops with an error when you leave it out. A `Double` stored in a `Single` is one
such case, and so is a `Long` stored in an `Integer`:

```basic error=WB2105 title="A Long does not narrow by itself"
' Mistake: a Long variable cannot be stored in an Integer without CInt
Dim big As Long = 100000
Dim small As Integer = big
Print small
```

The fix is to say what you mean. For a value that fits, [[CInt]] does the conversion:

```basic title="Narrowing with CInt"
' CInt converts the Long on purpose, and the value fits in an Integer
Dim big As Long = 100000
Dim small As Integer = CInt(big)
Print small
```
```output
 100000
```

## Square roots, exponents and logarithms

[[Sqr]] returns the square root of a number, [[Exp]] returns *e* raised to a power, and [[Log]] returns the natural
logarithm, the logarithm to base *e*. The results are `Double` values, and the calculations follow the IEEE rules
for floating-point numbers. A result can therefore differ from the exact value by a tiny amount:

```basic title="Square roots and exact results"
' Sqr gives the square root; floating-point rounding can hide an exact answer
Print Sqr(16)
Print Sqr(2)
Print Sqr(2) * Sqr(2) = 2
```
```output
 4
 1.4142135623730951
False
```

The square of `Sqr(2)` is not exactly 2, so the comparison is false. Compare floating-point numbers with a tolerance
when you need to know that two values match.

[[Sqr]] and [[Log]] are defined only for some arguments. The square root of a negative number and the logarithm of zero
or of a negative number stop the program with runtime error 5. The next section rounds results for printing, and it
uses [[Exp]] and [[Log]] as well as the trigonometric functions.

## Trigonometry and rounding for printing

[[Sin]], [[Cos]], [[Tan]] and [[Atn]] work with angles in radians. A full turn is 2 * pi radians, about 6.283185.
Printing these results shows many digits, so the next program rounds them to six decimal places with a function of its
own. The function uses [[Int]], which rounds down, so it adds half a unit before it cuts the number:

```basic title="Rounding to six decimal places"
' Round to six decimal places: add half a unit, then cut off the rest with Int
Function Round6(x As Double) As Double
    Return Int(x * 1000000 + 0.5) / 1000000
End Function

Print "e = " & Round6(Exp(1))
Print "ln 10 = " & Round6(Log(10))
Print "sin 1 = " & Round6(Sin(1))
Print "cos 1 = " & Round6(Cos(1))
Print "tan 1 = " & Round6(Tan(1))
Print "pi = " & Round6(4 * Atn(1))
```
```output
e = 2.718282
ln 10 = 2.302585
sin 1 = 0.841471
cos 1 = 0.540302
tan 1 = 1.557408
pi = 3.141593
```

The function rounds a half toward positive infinity, so for a negative number the last digit can differ from what you
expect. For a rule that treats both signs alike, scale the number and pass it to [[CInt]], which rounds halves to the
even neighbor.

## Smaller and larger values

[[Min]] and [[Max]] return the smaller and the larger of two numbers. Both arguments must have the same type after the
usual widening, and the result has that type. The example uses the four numeric types that have their own versions:

```basic title="Smaller and larger values"
' Min and Max return the smaller or the larger of two numbers
Dim low As Long = 5000000000
Dim high As Long = 4000000000
Print Min(3, 5); Max(3, 5)
Print Min(-2, -7); Max(-2, -7)
Print Min(low, high); Max(low, high)
Print Min(2.5, 1.5); Max(2.5, 1.5)
```
```output
 3 5
-7-2
 4000000000 5000000000
 1.5 2.5
```

The second line shows how `Print` treats negative numbers. A negative number prints without a leading space, so -7 and
-2 run together as `-7-2`.

## Random numbers

[[Rnd]] returns a random `Double` from 0 up to, but not including, 1. Each call gives the next number of a sequence.
[[Randomize]] starts a sequence from a *seed*, a number that decides the whole sequence. The same seed always gives the
same numbers, so you can test a program and repeat its results.

WasBas starts every program with the seed 0. Without a [[Randomize]] statement, a program therefore draws the same numbers
on every run. The first example repeats a sequence by seeding the generator again:

```basic title="Repeatable random numbers"
' The same seed gives the same sequence of random numbers
Randomize 42
Dim first As Double = Rnd()
Randomize 42
Print "same first number: " & (Rnd() = first)
```
```output
same first number: True
```

The second example shows the range. Every value of [[Rnd]] lies in the half-open range from 0 up to 1:

```basic title="Rnd stays in its range"
' Rnd gives numbers from 0 up to, but not including, 1
Dim i As Integer
Dim outside As Integer
Dim r As Double
Randomize 7
For i = 1 To 1000
    r = Rnd()
    If r < 0 Or r >= 1 Then outside += 1
Next
Print "outside the range: " & outside
```
```output
outside the range: 0
```

To get a whole number in a range, multiply by the size of the range and cut off the fraction. The expression
`Int(Rnd() * 6) + 1` gives the faces of a die, the numbers 1 to 6. [[Int]] returns a `Double`, so [[CInt]] converts it
before it is used as an index into an array:

```basic title="Rolling dice"
' Int(Rnd() * 6) + 1 gives the faces 1 to 6; count the faces of 600 rolls
Dim faces(1 To 6) As Integer
Dim i As Integer
Dim face As Integer
Dim missing As Integer
Randomize 2026
For i = 1 To 600
    face = CInt(Int(Rnd() * 6)) + 1
    faces(face) += 1
Next
For i = 1 To 6
    If faces(i) = 0 Then missing += 1
Next
Print "faces that never came up: " & missing
Print "rolls counted: " & (faces(1) + faces(2) + faces(3) + faces(4) + faces(5) + faces(6))
```
```output
faces that never came up: 0
rolls counted: 600
```

[[Rnd]] also takes an argument, and the argument decides what happens. A negative argument reseeds the generator with
that number and then draws. An argument of 0 returns the last number again, and a positive argument draws the next
number, as an ordinary [[Rnd]] does. The following program uses both special forms:

```basic title="Rnd with an argument"
' Rnd(-42) seeds the generator and draws; Rnd(0) repeats the last number
Dim a As Double
Dim b As Double
a = Rnd(-42)
b = Rnd(0)
Print "repeat: " & (a = b)
Print "new number: " & (Rnd(1) <> a)
```
```output
repeat: True
new number: True
```

> [!WARNING]
> [[Randomize]] without an argument seeds the generator from [[Timer]], so the numbers change from run to run. Use a
> fixed seed, such as `Randomize 42`, whenever the results must be repeatable, for tests and for examples in documents.

## Common mistakes

The most frequent mistake with numbers is a conversion that the compiler refuses, because the value could lose data.
The compiler asks for the explicit conversion, as the example in the section on conversions showed. A second mistake
is a function called outside its domain. [[Sqr]] of a negative number stops the program:

```basic runtime-error=5 title="The square root of a negative number"
' Mistake: Sqr accepts only numbers that are zero or more
Dim balance As Double = 25
Print "root: " & Sqr(balance)
balance = balance - 30
Print "root: " & Sqr(balance)
```
```output
root: 5
```

The first call prints `root: 5`. After the subtraction the balance is -5, and the second call stops the program with
runtime error 5, "Illegal function call". The same error comes from [[Log]] of zero or of a negative number, so check the
value before the call whenever it can fall outside the domain.

## Summary

- [[Abs]] and [[Sgn]] give the size and the sign of a number. [[Sgn]] returns an `Integer`.
- [[Int]] rounds down, [[Fix]] rounds toward zero, and both keep the type of their argument.
- [[CInt]] and [[CLng]] round to the nearest whole number, and a half goes to the even neighbor. A value that does not fit
  raises error 6.
- [[CSng]] and [[CDbl]] convert between the floating-point types. A `Double` stored in a `Single`, or a `Long` stored in an
  `Integer`, needs an explicit conversion when the value is not a constant. A fraction stored in an `Integer` rounds with
  warning [[WB3101]].
- [[Sqr]], [[Exp]], [[Log]], [[Sin]], [[Cos]], [[Tan]] and [[Atn]] return `Double` values. [[Sqr]] and [[Log]] raise
  error 5 outside their domain.
- [[Min]] and [[Max]] return the smaller or larger of two numbers of the same type.
- [[Rnd]] returns a number from 0 up to, but not including, 1. [[Randomize]] with a seed repeats a sequence.
  A program without [[Randomize]] uses the seed 0.

## Exercises

1. Print the square root of 2 rounded to four decimal places, so that the output is `1.4142`. Use [[Int]] as the
   rounding function does in the section on trigonometry.
2. Convert 25 degrees Celsius to Fahrenheit with the formula `F = C * 9 / 5 + 32`, and print the result as
   `fahrenheit: 77`.
3. The sides of a right triangle are 3 and 4. Use [[Sqr]] to compute the hypotenuse and print `distance: 5`.
4. Use [[Randomize]] with the seed 99 to toss a coin 100 times, with [[Rnd]] and [[CInt]] on each toss. Count the heads and
   the tails, and print `heads and tails make 100: True`.
5. Write a function `Clamp(value As Double, low As Double, high As Double) As Double` that returns `value` limited to the
   range from `low` to `high`, using [[Min]] and [[Max]]. Print `clamped: 100` for `Clamp(150, 0, 100)` and
   `clamped: 0` for `Clamp(-5, 0, 100)`.

## Solutions

### Exercise 1

[[Int]] cuts the number after the add of half a unit, as the rounding function of this chapter does:

```basic title="Solution 1: the square root of 2"
' The square root of 2, rounded to four decimal places
Print "root: " & Int(Sqr(2) * 10000 + 0.5) / 10000
```
```output
root: 1.4142
```

### Exercise 2

The formula gives an exact result for 25, so the printed value needs no rounding:

```basic title="Solution 2: Celsius to Fahrenheit"
' Convert a temperature from Celsius to Fahrenheit
Dim celsius As Double = 25
Print "fahrenheit: " & (celsius * 9 / 5 + 32)
```
```output
fahrenheit: 77
```

### Exercise 3

The hypotenuse is the square root of the sum of the squares of the two sides:

```basic title="Solution 3: the hypotenuse"
' The hypotenuse of a right triangle with sides 3 and 4
Dim a As Double = 3
Dim b As Double = 4
Print "distance: " & Sqr(a * a + b * b)
```
```output
distance: 5
```

### Exercise 4

Each toss gives 0 or 1, and every toss counts in exactly one of the two totals, so the totals add up to 100. The
program checks that, and it does not print the individual results:

```basic title="Solution 4: a seeded coin"
' Toss a coin 100 times with a fixed seed and count the sides
Dim heads As Integer
Dim tails As Integer
Dim toss As Integer
Dim i As Integer
Randomize 99
For i = 1 To 100
    toss = CInt(Int(Rnd() * 2))
    If toss = 1 Then
        heads += 1
    Else
        tails += 1
    End If
Next
Print "heads and tails make 100: " & (heads + tails = 100)
```
```output
heads and tails make 100: True
```

### Exercise 5

[[Min]] stops the value at the high end, and [[Max]] stops it at the low end:

```basic title="Solution 5: clamping a value"
' Limit a value to the range from low to high
Function Clamp(value As Double, low As Double, high As Double) As Double
    Return Max(low, Min(value, high))
End Function

Print "clamped: " & Clamp(150, 0, 100)
Print "clamped: " & Clamp(-5, 0, 100)
```
```output
clamped: 100
clamped: 0
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures", "16-arrays", "17-strings"]},
```
New:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures", "16-arrays", "17-strings", "18-math"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 18, Math and random numbers" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M6-9: Chapter 19, User-defined types

**Files:**
- Create: `documentation/wasbas-manual/en/19-user-types.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `language` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 19**

File: `documentation/wasbas-manual/en/19-user-types.md`
`````markdown
---
id: user-types
title: User-defined types
summary: Group related values under one name with Type, nest types, store them in arrays and pass them to procedures.
---

A program often works with values that belong together. A point has an `x` and a `y`, a playing card has a rank and a
suit, a monster has a name, a health value and a position. You can keep such values in separate variables, but then
every procedure needs a long list of parameters, and nothing ties the parts together. A *user-defined type* groups
them under one name. You declare it with `Type` and `End Type`, and each named part inside it is a *field*.

This chapter explains how to declare a type, how to read and write its fields, how types nest and how they behave
when you copy them, pass them to procedures or store them in arrays.

## Declaring a type

A `Type` declaration names the type and lists its fields. Each field has a name and a type, written as `name As type`:

```syntax
Type *name*
    *field* As *type*
    ...
End Type
```

The declaration describes a kind of value, and it does not create one. A variable of that kind is made with `Dim`, as
any other variable. The following program declares a point with two `Integer` fields and uses it:

```basic title="A point with two fields"
' A Point groups two numbers under one name
Type Point
    x As Integer
    y As Integer
End Type
Dim p As Point
Print "start: " & p.x & ", " & p.y
p.x = 3
p.y = -4
Print "moved: " & p.x & ", " & p.y
Print "squared distance: " & (p.x * p.x + p.y * p.y)
```
```output
start: 0, 0
moved: 3, -4
squared distance: 25
```

A field is read and written with a dot between the variable and the field name: `p.x` is the `x` field of `p`. A
variable of a type behaves like several variables that share one name. The dot is the only way to reach a field, so
the name `x` alone means something else.

Give each field its type. A field without `As` is an error, WB1029, and a field name must be an identifier. The field
names inside one type must be different. A field can have any type, including a `String`, a `Boolean`
or another type that you declared, as the next sections show.

## Default values of the fields

Every new variable of a type starts with its fields at their defaults. The defaults are the same as for ordinary
variables: 0 for the numeric types, `False` for a `Boolean` and the empty text for a `String`.

```basic title="Every field starts with its default"
' Numbers start at 0, Boolean at False and text at the empty string
Type Record
    count As Integer
    total As Long
    ratio As Single
    amount As Double
    done As Boolean
    label As String
End Type
Dim r As Record
Print "[" & r.count & " " & r.total & " " & r.ratio & " " & r.amount & " " & r.done & "][" & r.label & "]"
r.count = 1
r.total = 5000000000
r.ratio = 0.5
r.amount = 0.25
r.done = True
r.label = "x"
Print "[" & r.count & " " & r.total & " " & r.ratio & " " & r.amount & " " & r.done & "][" & r.label & "]"
```
```output
[0 0 0 0 False][]
[1 5000000000 0.5 0.25 True][x]
```

The first line shows the defaults. The `Boolean` field prints as `False` and the empty `String` leaves nothing between the
brackets. The second line shows that each field keeps the value that you give it, including a `Long` above the range of
an `Integer`.

## Nested types

A type can have a field whose type is another type. This is how you build a larger value from smaller ones. A
rectangle made of two points is the usual example. To reach the `y` of the bottom-right corner, you write one dot for
each level of the nesting:

```basic title="A rectangle made of two points"
' A Rect contains two Point values; each level of nesting adds one dot
Type Point
    x As Integer
    y As Integer
End Type
Type Rect
    topLeft As Point
    bottomRight As Point
    name As String
End Type
Dim box As Rect
box.topLeft.x = 1
box.topLeft.y = 2
box.bottomRight.x = 5
box.bottomRight.y = 7
box.name = "box"
Print box.name & " area: " & ((box.bottomRight.x - box.topLeft.x) * (box.bottomRight.y - box.topLeft.y))
```
```output
box area: 20
```

The field `topLeft` of `box` is a whole `Point`, so `box.topLeft.x` names the `x` field of that point. A nested type
is not a reference to another value. It is a part of the outer value, and it lives and dies with it.

A type cannot contain itself. `Type Node` with a field `child As Node` is an error, WB2118, because the size of such a
value would never end.

## Arrays of types

An array can hold values of a type, and each element is a value of its own. `Dim pts(3) As Point` makes four points,
numbered 0 to 3, and each one starts with its fields at their defaults:

```basic title="An array of points"
' Each element of the array is its own Point
Type Point
    x As Integer
    y As Integer
End Type
Dim pts(3) As Point
Dim i As Integer
Dim total As Integer
For i = 0 To 3
    pts(i).x = i
    pts(i).y = i * i
Next
pts(0) = pts(3)
pts(3).x = -1
For i = 0 To 3
    Print pts(i).x; pts(i).y; "|";
Next
Print
For i = 0 To 3
    total += pts(i).x
Next
Print "sum of x: " & total
```
```output
 3 9| 1 1| 2 4|-1 9|
sum of x: 5
```

The statement `pts(0) = pts(3)` copies the whole point, so `pts(0)` holds 3 and 9 and does not change when `pts(3)` changes
later. The index comes before the field: `pts(i).x` first picks the element and then its `x` field.

### Fixed arrays inside a type

A field can be an array too. Give its bounds in the declaration, as in `cells(1 To 3) As Integer`. A field array has
fixed bounds, so the bounds must be constants. Empty brackets are a syntax error, and a bound that is a variable gives
WB2109. The next example shows that an array inside a type is copied together with the rest of the value:

```basic title="A fixed array inside a type"
' The cells array belongs to the Board; copying a Board copies all of its cells
Type Board
    cells(1 To 3) As Integer
    owner As String
End Type
Dim a As Board
Dim b As Board
Dim i As Integer
For i = 1 To 3
    a.cells(i) = i * 11
Next
a.owner = "ann"
b = a
b.cells(2) = 0
Print a.cells(1); a.cells(2); a.cells(3); " "; a.owner
Print b.cells(1); b.cells(2); b.cells(3); " "; b.owner
Print LBound(a.cells); UBound(a.cells)
```
```output
 11 22 33 ann
 11 0 33 ann
 1 3
```

The copy in the second line has its own cells, so the zero in the second element of `b` does not reach `a`. [[LBound]]
and [[UBound]] work on a field array just as they work on any array, and they return 1 and 3 here.

A field array cannot change its size, because its bounds are part of the type. [[ReDim]] does not apply to such a field,
and the compiler reports a fixed-bounds array with WB2116.

## Copying a type

Assigning one variable of a type to another copies the whole value. The copy is independent of the original, and it
includes every nested type and every array field. After `b = a`, a change to `b` does not show in `a`:

```basic title="Assignment copies the whole value"
' After b = a, the two variables are independent copies
Type Point
    x As Integer
    y As Integer
End Type
Dim a As Point
Dim b As Point
a.x = 1
a.y = 2
b = a
b.x = 10
Print a.x; a.y
Print b.x; b.y
```
```output
 1 2
 10 2
```

A plain assignment never makes two names refer to one value. When a procedure must change the caller's variable,
pass the variable as a `ByRef` parameter, as the next section explains.

## Passing a type to a procedure

A parameter of a type is passed `ByVal` by default. The procedure then works on a copy, and changes to the parameter
do not reach the caller's variable. A parameter declared `ByRef` is the caller's variable itself, so changes show up
at once:

```basic title="ByVal copies, ByRef shares"
' A ByVal parameter gets a copy; a ByRef parameter is the caller's variable
Type Counter
    n As Integer
    label As String
End Type
Sub BumpCopy(c As Counter)
    c.n += 100
End Sub
Sub BumpShared(ByRef c As Counter)
    c.n += 1
    c.label = c.label & "+"
End Sub
Dim k As Counter
k.label = "k"
BumpCopy k
Print "after copy: " & k.n
BumpShared k
BumpShared k
Print "after shared: " & k.n & " " & k.label
```
```output
after copy: 0
after shared: 2 k++
```

`BumpCopy` adds 100 to its own copy, so `k.n` stays 0. `BumpShared` changes the variable `k` itself, and two calls give `n`
the value 2 and append two plus signs to the label.

## Returning a type from a function

A function can return a whole type value, with [[Return]] or by assigning to the function's name, as a function returns
any other value. The next program computes the midpoint of two points and returns it as a new point:

```basic title="A function that returns a type"
' A Function can return a whole TYPE value
Type Point
    x As Double
    y As Double
End Type
Function Midpoint(a As Point, b As Point) As Point
    Dim result As Point
    result.x = (a.x + b.x) / 2
    result.y = (a.y + b.y) / 2
    Return result
End Function
Dim origin As Point
Dim target As Point
target.x = 3
target.y = 5
Dim middle As Point
middle = Midpoint(origin, target)
Print middle.x; middle.y
```
```output
 1.5 2.5
```

The function builds its own `result`, so the two arguments are not changed. The caller stores the returned value in
`middle`. A function can also assign to its own name instead of using `Return`, as in
`Midpoint.x = (a.x + b.x) / 2`.

## Variables of a type in loops and procedures

A variable of a type that is declared in a loop starts again on every pass. The `Dim` inside the loop creates a new
value each time, so the field does not keep its old number:

```basic title="Fresh values in every pass"
' A Dim inside a loop starts again at zero on each pass
Type Total
    sum As Integer
End Type
Dim i As Integer
For i = 1 To 3
    Dim t As Total
    t.sum += i
    Print t.sum;
Next
Print
```
```output
 1 2 3
```

If the variable is declared once, before the loop, its fields keep their values from one pass to the next. Declare it
inside the loop when each pass needs a clean value.

A variable declared at the top of the program is visible to every procedure of the program. A `Sub` can read and write
its fields, which saves passing it as a parameter:

```basic title="A global type variable in a Sub"
' A Sub reads and writes a module-level variable of a TYPE
Type Settings
    volume As Integer
    title As String
End Type
Dim settings As Settings
Sub Configure()
    settings.volume = 7
    settings.title = "Game"
End Sub
Configure
Print settings.title & " at volume " & settings.volume
```
```output
Game at volume 7
```

The `Sub` takes no parameter, and it changes the global `settings` directly. Such shared variables are convenient, but
a procedure that changes a global value is harder to follow than one that receives the value as a parameter.

## Types and members

A type can also hold procedures: a constructor, `Sub` and `Function` members, properties and operators. The prelude
type [[Vec2]], which represents a two-dimensional vector, is a type of this kind, with a constructor and operators.
Chapter [[classes]] explains members with classes, and the same rules apply to types.

## Common mistakes

The most common type error is a misspelled field name. The compiler reports it as WB2110, because the type has no field
with that name:

```basic error=WB2110 title="A misspelled field"
' Mistake: the field is named y, not Y, and the type has no field z
Type Point
    x As Integer
    y As Integer
End Type
Dim p As Point
p.z = 3
```

The same kind of error comes from a field declared without its type. Each field needs `As` and a type name, and a
field without `As` is WB1029. Less obvious is a type declared inside a procedure. A type belongs to the program, so
the compiler rejects a `Type` inside a `Sub` or a `Function` with WB1019:

```basic error=WB1019 title="A type inside a Sub"
' Mistake: a Type can be declared at the top level of the program only
Sub Demo()
    Type Local
        n As Integer
    End Type
End Sub
```

The fix for both is to declare the type at the top level, next to the other declarations, and to reach its fields
with the dot.

## Summary

- `Type` and `End Type` declare a kind of value with named fields. `Dim` creates a variable of that kind.
- A field is read and written with a dot. A nested type adds one dot for each level.
- A new variable starts with every field at its default: 0, `False` or the empty text.
- A field array has fixed, constant bounds, and it is copied with the rest of the value.
- Assignment copies a whole value, including nested types and array fields.
- A parameter is `ByVal` by default and gets a copy. `ByRef` passes the caller's variable.
- A function can return a type value, and an array can hold type values. Each element is its own value.

## Exercises

1. Declare a type `Book` with a `title` as `String`, a `pages` as `Integer` and a `rating` as `Double`. Create one book,
   fill in its fields and print them on one line.
2. Declare a type `Card` with a `rank` as `Integer` and a `suit` as `String`. Store three cards in an array of size 3,
   and print the suit of the card at index 2.
3. Write a `Sub` `Swap` that takes two `Card` values `ByRef` and exchanges them. Print the cards before and after the call.
4. Declare a type `Triangle` that has three points as fields, `a`, `b` and `c`, each of type `Point`. Set the points to
   (0, 0), (4, 0) and (0, 3), and print the length of the side from `a` to `b` and the side from `a` to `c`.
5. Write a function `Scaled(p As Point, factor As Integer) As Point` that returns a new point with both coordinates
   multiplied by `factor`. Show that the original point is unchanged.

## Solutions

### Exercise 1

The fields are read and written with dots, one per field:

```basic title="Solution 1: a book record"
' One book with three fields
Type Book
    title As String
    pages As Integer
    rating As Double
End Type
Dim novel As Book
novel.title = "Dune"
novel.pages = 412
novel.rating = 4.5
Print novel.title & ", " & novel.pages & " pages, rating " & novel.rating
```
```output
Dune, 412 pages, rating 4.5
```

### Exercise 2

Each element of the array is a card. The index selects the element, and the dot selects its field:

```basic title="Solution 2: an array of cards"
' Three cards in an array; print the suit of the card at index 2
Type Card
    rank As Integer
    suit As String
End Type
Dim hand(2) As Card
hand(0).rank = 12
hand(0).suit = "hearts"
hand(1).rank = 1
hand(1).suit = "spades"
hand(2).rank = 7
hand(2).suit = "clubs"
Print hand(2).suit
```
```output
clubs
```

### Exercise 3

A `ByRef` parameter refers to the caller's variable, so the exchange changes the two cards that were passed in. It
uses a temporary card to hold one of the values during the swap:

```basic title="Solution 3: swapping cards"
' A Sub that exchanges two cards passed by reference
Type Card
    rank As Integer
    suit As String
End Type
Sub Swap(ByRef first As Card, ByRef second As Card)
    Dim temp As Card
    temp = first
    first = second
    second = temp
End Sub
Dim a As Card
Dim b As Card
a.rank = 12
a.suit = "hearts"
b.rank = 1
b.suit = "spades"
Print "before: " & a.rank & " " & a.suit & ", " & b.rank & " " & b.suit
Swap a, b
Print "after: " & a.rank & " " & a.suit & ", " & b.rank & " " & b.suit
```
```output
before: 12 hearts, 1 spades
after: 1 spades, 12 hearts
```

### Exercise 4

A nested type has one field per point, so each point is reached with two dots. The side lengths come from the
Pythagorean theorem, with [[Sqr]]:

```basic title="Solution 4: the sides of a triangle"
' A triangle made of three points; print two side lengths
Type Point
    x As Double
    y As Double
End Type
Type Triangle
    a As Point
    b As Point
    c As Point
End Type
Dim t As Triangle
t.a.x = 0
t.a.y = 0
t.b.x = 4
t.b.y = 0
t.c.x = 0
t.c.y = 3
Dim dx As Double = t.b.x - t.a.x
Dim dy As Double = t.b.y - t.a.y
Print "a to b: " & Sqr(dx * dx + dy * dy)
dx = t.c.x - t.a.x
dy = t.c.y - t.a.y
Print "a to c: " & Sqr(dx * dx + dy * dy)
```
```output
a to b: 4
a to c: 3
```

### Exercise 5

The function reads the parameter as a copy, builds a new point and returns it. The original point is not changed:

```basic title="Solution 5: a scaled copy"
' Return a point with both coordinates multiplied, and leave the original alone
Type Point
    x As Integer
    y As Integer
End Type
Function Scaled(p As Point, factor As Integer) As Point
    Dim result As Point
    result.x = p.x * factor
    result.y = p.y * factor
    Return result
End Function
Dim original As Point
original.x = 2
original.y = -3
Dim bigger As Point
bigger = Scaled(original, 10)
Print "bigger: " & bigger.x & ", " & bigger.y
Print "original: " & original.x & ", " & original.y
```
```output
bigger: 20, -30
original: 2, -3
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures", "16-arrays", "17-strings", "18-math"]},
```
New:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures", "16-arrays", "17-strings", "18-math", "19-user-types"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 19, User-defined types" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M6-10: Chapter 20, Reading DATA

**Files:**
- Create: `documentation/wasbas-manual/en/20-data.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `language` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 20**

File: `documentation/wasbas-manual/en/20-data.md`
`````markdown
---
id: data
title: Reading DATA
summary: Store values inside a program with Data, read them in order with Read, and move the read position with Restore.
---

Some values never change while a program runs: the names of the months, the levels of a game, the starting scores of
the players. You can put such values in the program text itself with the `Data` statement. The program then reads them
with `Read`, one after another, into variables. This chapter describes both statements and `Restore`, which moves the
read position back to the start or to a label.

## Storing values with Data

A `Data` statement lists values, separated by commas. It stands among the other statements, and it does nothing when the
program runs. Its values are collected before the program starts, in the order in which the `Data` statements appear
in the program text:

```syntax
Data *item* [, *item*] ...
```

Each item is either a number or a string. A *number* is a number literal, with an optional `+` or `-` in front. A
*string* is text in double quotes. The string may contain commas, because the quotes mark where it begins and ends.
Any other item is an error, WB1010, and a sign in front of a string is also an error.

The next program reads three values from the `Data` statement at its end. The statement can stand after the code that
reads it, because the values are collected before the program starts:

```basic title="Reading three values"
' Read takes the DATA items in order, one per variable
Dim name As String
Dim age As Integer
Dim height As Double
Read name, age, height
Print name & " is " & age & " years old and " & height & " m tall"
Data "Ada", 36, 1.68
```
```output
Ada is 36 years old and 1.68 m tall
```

Each `Read` takes the next items in order, so the first `Read` gets `"Ada"`, `36` and `1.68`.

## Reading the items

[[Read]] takes a list of variables, and it fills them from the items in the order of the `Data` statements. A variable
can be an ordinary variable, an array element or a field of a type. Every `Read` continues where the last one stopped,
and so the program can read one value at a time in a loop:

```syntax
Read *variable* [, *variable*] ...
```

The first item is the count, and the rest are the values that the count describes. The loop reads the count first and
then reads that many values:

```basic title="A count followed by its values"
' The first DATA item tells the program how many values follow
Dim count As Integer
Dim value As Double
Dim total As Double
Dim i As Integer
Read count
For i = 1 To count
    Read value
    total += value
Next
Print "count " & count & ", total " & total & ", average " & total / count
Data 4
Data 0.5, 1.25, 2, 4.25
```
```output
count 4, total 8, average 2
```

The `Data` statements can be split as the program needs. Here the count is in one statement and the values in another,
and the program reads them as one list.

### Numbers and text

A numeric item can go into a numeric variable, and it can also go into a `String` variable. Reading a number into a
`String` gives its text exactly as it is written in the `Data` statement, with the sign, the zeros and the exponent
letter. That is different from reading it into a `Double`, which gives the number:

```basic title="Numbers as text"
' A String variable receives a number exactly as it is written in DATA
Dim text As String
Dim number As Double
Dim i As Integer
For i = 1 To 4
    Read text
    Print "[" & text & "]"
Next
Restore
Read number
Print "as a number: " & number
Data 1.50, -007, +25, 2.5e1
```
```output
[1.50]
[-007]
[+25]
[2.5e1]
as a number: 1.5
```

The `Restore` in the middle of the program puts the read position back to the first item, so the last `Read` gets
`1.50` again and stores it as the number 1.5. [[Restore]] is described in its own section below.

A string item must be read into a `String` variable or the program stops. Reading a text item into a numeric variable
gives runtime error 13, and the common mistake section shows that case.

### Whole numbers and Booleans

A number item can go into an `Integer` or `Long` variable too. The value is rounded to the nearest whole number, and a
half goes to the even neighbor, as [[CInt]] does. A value that does not fit the variable stops the program with error
6. A `Read` target must be a numeric variable or a `String`. A `Boolean` target is not accepted, and the compiler
reports it, as the common mistakes section shows.

```basic title="Numbers that become whole numbers"
' An Integer takes a DATA number rounded to the nearest whole number
Dim a As Integer
Dim b As Integer
Dim c As Integer
Dim d As Integer
Read a, b, c, d
Print "Integers: " & a & " " & b & " " & c & " " & d
Data 2.5, 3.5, -0.4, 0
```
```output
Integers: 2 4 0 0
```

The value 2.5 becomes 2 and 3.5 becomes 4, because the halves go to the even neighbor. The value -0.4 rounds to 0.

### Text with commas and quotes

A quoted text item keeps everything between its quotes, including commas and spaces. The comma between two items is
only a separator when it stands outside the quotes:

```basic title="Text items with commas"
' Quoted text may contain commas; numbers are not quoted
Dim n As Integer
Dim s As String
Dim d As Double
Dim t As String
Read n, d, s
Print n; d; " "; s
Read n, t
Print n; " "; t
Data 10, 2.5, "ten"
Data -3, "minus, three"
```
```output
 10 2.5 ten
-3 minus, three
```

The `Data` statements of this program add up to five items: 10, 2.5, `ten`, -3 and `minus, three`. The first `Read`
takes the first three of them, and the second `Read` takes the last two.

## Restore

[[Restore]] moves the read position. Without a label, it moves to the first item of the program. With a label, it moves to
the first item in the `Data` statements that follow the label:

```syntax
Restore [*label*]
```

A label is a name followed by a colon on a line of its own. The next program shows both forms, and it places the
labels in front of the `Data` statements that they select:

```basic title="Moving the read position with Restore"
' Restore without a label goes to the first item; with a label, to the first item after the label
Dim n As Integer
Dim i As Integer
Restore Second
Read n
Print "after Restore Second: " & n
Restore
Read n
Print "after Restore: " & n
Restore Second
For i = 1 To 3
    Read n
    Print n;
Next
Print
First:
Data 1, 2
Second:
Data 30, 40
Data 50
```
```output
after Restore Second: 30
after Restore: 1
 30 40 50
```

The first [[Restore]] names `Second`, so the first `Read` gets 30. The second [[Restore]] has no label, and the next `Read`
starts again at the first item, 1. The third [[Restore]] names `Second` again, and the loop reads 30, 40 and 50.

A label can come before or after the [[Restore]] that uses it. The label must exist, however, and a [[Restore]] to a
label that is not defined is an error, WB2007.

If no `Data` statement follows the label, the next `Read` finds no item and stops the program with error 4. So a label
at the end of the program is a way to make a program run out of data on purpose.

## DATA inside procedures

`Read` and `Restore` work inside a procedure too. The DATA items are one list for the whole program, so a `Function`
reads the same items that the main program would read. Each call takes the next item:

```basic title="DATA works from a procedure"
' A Function reads one DATA item per call, and Restore starts again from the top
Function NextWord() As String
    Dim w As String
    Read w
    Return w
End Function
Print NextWord(); " "; NextWord()
Restore
Print NextWord()
Data "alpha", "beta"
```
```output
alpha beta
alpha
```

The first line calls the function twice, and each call reads one item. The `Restore` moves back to the start, so the
next call reads `alpha` again.

## Common mistakes

Three mistakes cause most trouble with DATA: text without quotes, a text item read as a number, and reading more
values than exist. The first one is a compile error. Text in a `Data` statement must be in quotes:

```basic error=WB1010 title="Unquoted text in DATA"
' Mistake: text in a Data statement needs quotes
Dim word As String
Read word
Data hello
```

A `Restore` to a label that is not in the program is also a compile error. The compiler reports it with WB2007:

```basic error=WB2007 title="A label that does not exist"
' Mistake: Restore names a label that the program does not define
Restore Missing
Data 1
```

The next mistake compiles, and it fails when the program runs. The variable `word` takes the first text item, and then the
program reads the second text item into a number:

```basic runtime-error=13 title="A word where a number belongs"
' Mistake: the second DATA item is text, but the variable is a number
Dim n As Integer
Dim word As String
Read word
Print "word: " & word
Read n
Data "first", "second"
```
```output
word: first
```

The program stops at the `Read n` line with error 13, "Type mismatch". Read the text into a `String` variable, or
change the `Data` item to a number.

A `Read` into a `Boolean` variable is also a compile error. The compiler accepts only numeric and `String` targets, so
the program does not run:

```basic error=WB2101 title="Read into a Boolean"
' Mistake: Read accepts numeric and String variables only, not Boolean
Dim done As Boolean
Read done
Data 1
```

Read the number into an `Integer` and compare it with 0 when you need the flag.

The third mistake is reading past the end of the data. The loop below reads three values, but the `Data` statement
holds only two:

```basic runtime-error=4 title="Running out of DATA"
' Mistake: the program reads one value more than DATA holds
Dim i As Integer
Dim n As Integer
For i = 1 To 3
    Read n
    Print "read " & n
Next
Data 1, 2
```
```output
read 1
read 2
```

The third `Read` finds no item and stops the program with runtime error 4, "Out of DATA". The loop must count no
more values than the `Data` statements hold, or the program must test for the end before it reads.

## Summary

- A `Data` statement lists number and string items. It does nothing when the program runs, and its items are collected in
  the order of the program text.
- Numbers may have a sign. Text must be in double quotes. Any other item is error WB1010.
- [[Read]] takes the next items in order. A number read into a `String` gives its text as written.
- A number read into an `Integer` or `Long` is rounded to the nearest whole number, and a value out of range is error 6.
  A `Read` target must be numeric or a `String`. A `Boolean` target is WB2101.
- A text item read into a numeric variable is error 13. Reading past the last item is error 4.
- [[Restore]] without a label moves to the first item. With a label, it moves to the first item after the label.
  A label that does not exist is error WB2007.

## Exercises

1. Store five names in a `Data` statement, and read them in a loop. Print each name with its number, as `1. Ann`.
2. Store three prices, 2.5, 4 and 1.25, in a `Data` statement. Read them, add them up and print `total: 7.75`.
3. Read the same three prices twice, with a [[Restore]] in between, and compare the two totals. Print
   `sums match: True`.
4. Store three pairs of a name and a score in a `Data` statement. Read the pairs in a loop, and print the name of the
   player with the highest score.
5. Store the words of a short sentence in a `Data` statement, and print them joined by spaces. Use a count item in front
   of the words, as the program in the section on reading does.

## Solutions

### Exercise 1

The loop reads one name per pass and prints it with its number:

```basic title="Solution 1: numbered names"
' Five names, read one per pass and printed with their numbers
Dim name As String
Dim i As Integer
For i = 1 To 5
    Read name
    Print i & ". " & name
Next
Data "Ann", "Ben", "Cy", "Dana", "Eli"
```
```output
1. Ann
2. Ben
3. Cy
4. Dana
5. Eli
```

### Exercise 2

The prices are read into a `Double` variable, so the total is a `Double` too:

```basic title="Solution 2: total of the prices"
' Three prices read from DATA and added up
Dim price As Double
Dim total As Double
Dim i As Integer
For i = 1 To 3
    Read price
    total += price
Next
Print "total: " & total
Data 2.5, 4, 1.25
```
```output
total: 7.75
```

### Exercise 3

The first loop reads the prices and adds them. The [[Restore]] moves back to the start, and the second loop adds them
again:

```basic title="Solution 3: reading twice"
' Read the same prices twice; Restore starts the second pass at the first price
Dim price As Double
Dim first As Double
Dim second As Double
Dim i As Integer
For i = 1 To 3
    Read price
    first += price
Next
Restore
For i = 1 To 3
    Read price
    second += price
Next
Print "sums match: " & (first = second)
Data 2.5, 4, 1.25
```
```output
sums match: True
```

### Exercise 4

Each pass reads a name and a score. The program keeps the name of the best score so far:

```basic title="Solution 4: the best player"
' Pairs of name and score; print the name with the highest score
Dim name As String
Dim score As Integer
Dim bestName As String
Dim bestScore As Integer
Dim i As Integer
For i = 1 To 3
    Read name, score
    If score > bestScore Then
        bestScore = score
        bestName = name
    End If
Next
Print "best: " & bestName & " with " & bestScore
Data "Ann", 40, "Ben", 75, "Cy", 60
```
```output
best: Ben with 75
```

### Exercise 5

The first item is the count of words. The loop reads the count, then reads that many words and joins them with a space
in front of every word after the first:

```basic title="Solution 5: a sentence from DATA"
' A count followed by the words of a sentence
Dim count As Integer
Dim word As String
Dim sentence As String
Dim i As Integer
Read count
For i = 1 To count
    Read word
    If i = 1 Then
        sentence = word
    Else
        sentence = sentence & " " & word
    End If
Next
Print sentence
Data 5, "the", "data", "is", "read", "in", "order"
```
```output
the data is read in
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures", "16-arrays", "17-strings", "18-math", "19-user-types"]},
```
New:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures", "16-arrays", "17-strings", "18-math", "19-user-types", "20-data"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 20, Reading DATA" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M6-11: Chapter 21, Modules and projects

**Files:**
- Create: `documentation/wasbas-manual/en/21-modules.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `language` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 21**

File: `documentation/wasbas-manual/en/21-modules.md`
`````markdown
---
id: modules
title: Modules and projects
summary: Split a program into files, import them, control what they share and set up a project with wasbas.json.
---

A small program fits in one file. A larger one does not. Once a program has a few hundred lines, you want the drawing
code in one file, the game rules in another and the sound code in a third. A *module* is one of those files. Each file
with the extension `.bas` is a module, and the `Import` statement brings the names of one module into another. This
chapter shows how modules are named and imported, how `Public` and `Private` control what a module shares, how a
project is set up and which modules WasBas provides for you.

## One file, one module

A module takes its name from its file. The file `helper.bas` is the module `helper`, and the file name is not case
sensitive, so `Helper` and `helper` name the same module. A file name must start with a letter, and it may contain
only letters, digits and underscores.

One module is the *entry* module. Its statements run when the program starts, and it is usually called `main.bas`. The
other modules contribute declarations, such as procedures, types and constants, and they do not run statements of
their own. The next example shows a project of two files. The entry module imports the second one, and the examples in
this chapter use the same form:

```basic project="greeter" file="main.bas"
Import Helper
Hello
Print "twice: " & Helper.Twice(21)
```
```basic project="greeter" file="helper.bas"
Public Sub Hello()
    Print "hello from the helper"
End Sub

Public Function Twice(n As Integer) As Integer
    Return n * 2
End Function
```
```output
hello from the helper
twice: 42
```

The project has two blocks, one for each file. The output block follows the last block of the project, because the
program runs once for the whole project. The first line of the entry module imports `Helper`, and the second line calls
`Hello` without a prefix, because `Hello` is a `Public` name of the imported module.

## Importing a module

`Import` takes the name of a module, and it brings that module's `Public` names into the importing file. An `Import`
must come before every statement of the file, apart from `Option` lines and other `Import` lines. An `Import` placed
after a statement is an error, WB1030, and the import is not used:

```basic error=WB1030 title="An Import after a statement"
' Mistake: Import must come before every other statement
Print "starting"
Import Helper
```

Imports are direct. If `main` imports `helper`, and `helper` imports `tools`, `main` cannot use the names of `tools`
unless it imports `tools` itself. This keeps the names that a file uses visible in its own list of imports.

### Qualified names

A name from an imported module can be used alone, as `Hello` in the first example, or with the module name in front of
it, as `Helper.Hello`. The qualified form makes the source of a name clear, and it is needed when two imported modules
have a `Public` name of the same spelling. The unqualified name then gives error WB2119, because the compiler cannot
tell which one you mean:

```basic project="qualified" file="main.bas"
Import Alpha
Import Beta
Print Alpha.Label()
Print Beta.Label()
```
```basic project="qualified" file="alpha.bas"
Public Function Label() As String
    Return "from alpha"
End Function
```
```basic project="qualified" file="beta.bas"
Public Function Label() As String
    Return "from beta"
End Function
```
```output
from alpha
from beta
```

### Module paths and folders

An `Import` names a path made of parts separated by dots. Each part but the last is a folder, and the last part is the
file name. The folders are taken relative to the folder of the entry file. So `Import Engine.Physics` refers to the file
`engine/physics.bas`, and `Import Physics` refers to `physics.bas` in the entry folder:

```basic fragment title="Module paths"
' Import Engine.Physics looks for engine/physics.bas next to the entry file
Import Engine.Physics
Print Physics.Gravity()
```

The qualifier of such an import is the last part of the path, so the module above is used as `Physics`.

## Public and Private

A name declared at the top level of a module is `Private` by default. A `Private` name is visible only inside its own
module, so the importing file cannot see it. To share a name, mark it `Public`. A `Public` name can be a `Dim`, a
`Const`, a `Sub`, a `Function` or a `Type`. The short form `Public name As Type` also works for a variable.

The example below shows both kinds of name in one module. The importing file uses the public variable and the public
function, and the private variable stays inside the module:

```basic project="visibility" file="main.bas"
Import Helper
Print "total: " & Helper.total
Print "twice: " & Helper.Twice(7)
```
```basic project="visibility" file="helper.bas"
Private Dim secret As Integer = 42
Public Dim total As Integer = 7

Public Function Twice(n As Integer) As Integer
    Return (n + secret - 42) * 2
End Function
```
```output
total: 7
twice: 14
```

The function `Twice` uses the private variable `secret` inside the module, which is allowed. Only the code of the importing
file is restricted. The next example reaches for the private variable from outside, and the compiler stops:

```basic error=WB2121 project="privacy" file="main.bas"
Import Helper
Print Helper.secret
```
```basic project="privacy" file="helper.bas"
Private Dim secret As Integer = 42
```

The compiler reports the private member with WB2121. A name that the module does not declare at all gives WB2120,
which says that the module has no public member of that name.

> [!NOTE]
> `Public` and `Private` are allowed only at the top level of a module. A `Public` or `Private` inside a `Sub` or a
> `Function` is an error, WB1019.

### Declarations only in other modules

A module that is imported may contain only declarations at its top level: `Dim`, `Const`, `Class`, `Sub`, `Function`,
`Type`, `Interface` and `Enum`. A plain statement such as `Print` at the top level of an imported module is an error,
WB4003, because the statement would have no clear time to run. The entry module can have statements, of course.

## Initialization order

The top level of a module can have a `Dim` with an initial value. Those initial values run before the statements of the
entry module, in the order of the imports. The next project shows the order. The helper prints during its
initialization, and the entry module prints afterward:

```basic project="startup" file="main.bas"
Import Helper
Print "main: start"
Print "label: " & Helper.label
```
```basic project="startup" file="helper.bas"
Public Function Announce(text As String) As String
    Print "helper: " & text
    Return text
End Function

Public Dim label As String = Announce("initialized")
```
```output
helper: initialized
main: start
label: initialized
```

The `Dim` in the helper runs before the first line of `main.bas`. That is why `helper: initialized` comes first in the
output. Keep the initial values of a module simple, because the code of another module may run during the start of the
program in an order that is hard to read.

## Project files

A project is the set of `.bas` files in one folder, and it may have a file named `wasbas.json` beside them. The file
tells WasBas which module starts the program and which options apply. Every field is optional:

```text
{
  "entry": "main.bas",
  "options": {
    "checked": true,
    "explicit": true
  }
}
```

The fields have these meanings:

- `entry` names the entry module. Without this field, WasBas uses `src/main.bas` if it exists, then `main.bas`, and
  then the only `.bas` file of the project, if there is only one.
- `options.checked` turns on integer overflow checks, so that an overflow stops the program with error 6. Its default is
  false, and the program then wraps around as described in [[math]].
- `options.explicit` requires every name to be declared before use. Its default is true.
- `dialect` selects a language dialect. Only the default dialect is supported, and `"qb"` gives error WB4001.

A field that WasBas does not know gives the warning WB6003, and the program still runs. A project may contain at most 200
`.bas` files, which gives error WB5005 beyond that count, and its sources may not exceed 2 MiB in total.

> [!QBASIC]
> QBASIC programs use `On Error` and `Resume` for error handling, and WasBas does not support them. Use `Try` and `Catch`,
> as chapter [[errors]] shows.

## Prelude modules

WasBas comes with a *prelude*, a set of modules that the language provides without any file of your own. You do not
`Import` them. The prelude covers three areas:

- Exceptions: the classes `Exception` and `RuntimeError`, described in chapter [[exceptions]].
- Collections: the generic classes [[list]], [[map]], `Set`, `Queue` and `Stack`.
- Vectors: the types [[vec2]] and `Vec3`, which are used for positions and directions.

The next program uses `Vec2` without any `Import` line. The `Vec2` constructor takes two numbers, and the type has
methods and operators, as the next section explains:

```basic title="Vectors from the prelude"
' Vec2 comes from the prelude, so no Import is needed
Dim trip As Vec2 = Vec2(3, 4)
Dim unit As Vec2 = trip.Normalized()
Print "length: " & trip.Length()
Print "unit: " & unit.X & ", " & unit.Y
Print "dot: " & trip.Dot(Vec2(2, -1))
Dim moved As Vec2 = trip + Vec2(1, 1)
Print "moved: " & moved.X & ", " & moved.Y
```
```output
length: 5
unit: 0.6, 0.8
dot: 2
moved: 4, 5
```

`Length` gives the distance from the origin, and `Normalized` gives a vector of length 1 in the same direction. `Dot`
multiplies the matching parts of two vectors and adds them up. The `+` operator adds two vectors part by part.

The collections of the prelude are generic, which means that the type of their items is written in the declaration, as
`List(Of Vec2)`. A `List` keeps its items in the order in which you added them, and its `Count` property gives the number
of items:

```basic title="A list of vectors"
' A generic List that stores Vec2 values in the order they were added
Dim place As New List(Of Vec2)
place.Add(Vec2(0, 0))
place.Add(Vec2(3, 4))
Print "count: " & place.Count
Dim second As Vec2 = place(1)
Print "second length: " & second.Length()
```
```output
count: 2
second length: 5
```

The prelude modules are compiled only when a program uses one of their names. They are not part of every program, and a
program that does not mention `List` does not pay for it.

## Names that are reserved

A name that starts with two underscores, such as `__Helper`, is reserved for WasBas. The compiler gives error WB2001 for
such a name in your own code. The prelude uses these names internally, so you must not choose them.

## Common mistakes

The most common mistake with modules is a missing module. The name in `Import` must match a `.bas` file in the project,
and if it does not, the compiler reports WB6005 and names the path it looked for:

```basic error=WB6005 title="A module that does not exist"
' Mistake: there is no file missing.bas in the project
Import Missing
Print "never reached"
```

A second mistake is a cycle of imports. Two modules that import each other make a loop that WasBas cannot load, and the
compiler reports the loop with WB4002. The next project has a cycle, and the error block shows its message, which
lists the modules of the cycle:

```basic error=WB4002 project="cycle" file="main.bas"
Import Alpha
Print "never reached"
```
```basic project="cycle" file="alpha.bas"
Import Beta
Public Sub Ping()
    Print "ping"
End Sub
```
```basic project="cycle" file="beta.bas"
Import Alpha
Public Sub Pong()
    Print "pong"
End Sub
```

The fix is to move the shared declarations into a third module that both modules import. Then the imports form a line
instead of a loop.

The third mistake is a `Public` declaration inside a procedure, which is WB1019. Visibility belongs to the top level of
a module:

```basic error=WB1019 title="Public inside a Sub"
' Mistake: Public declares a module-level name, not a local one
Sub Demo()
    Public count As Integer
End Sub
```

## Summary

- Each `.bas` file is a module named after its file. The entry module holds the statements that run first.
- `Import` must come before every other statement. It brings in the `Public` names of the module.
- A name may be used alone or qualified with its module name, as `Helper.Hello`. Two imports that share a name need the
  qualified form.
- `Import Engine.Physics` looks for `engine/physics.bas` beside the entry file.
- Top-level names are `Private` by default. `Public` shares a `Dim`, `Const`, `Sub`, `Function`, `Type` or variable.
- Imported modules hold declarations only. Their `Dim` initial values run before the entry module starts.
- `wasbas.json` may set the entry module and the `checked` and `explicit` options.
- The prelude gives you exceptions, collections and vectors without an `Import`.

## Exercises

1. Create a project with `main.bas` and `greetings.bas`. The module `greetings` holds a `Public Function Greet(name As
   String) As String` that returns `"Hello, " & name`. Print the greeting for `"Ada"`.
2. Add a `Private Dim` to the module of exercise 1 and show that the entry module cannot read it. Write the error
   block with WB2121.
3. Explain in the solution why an `Import` placed after a `Print` is an error, and show the fixed order.
4. Use the prelude type [[vec2]] to find the length of the vector from (1, 1) to (4, 5). Compute the difference with `-`,
   and print the length.
5. Write a `Public Dim` of type `Integer` in a helper module, set to 10, and a `Public Sub` that doubles it. Call the
   sub from the entry module and print the new value.

## Solutions

### Exercise 1

The module returns the text, and the entry module prints it. The qualified form is used, so the source of the name is
clear:

```basic project="solution-greet" file="main.bas"
Import Greetings
Print Greetings.Greet("Ada")
```
```basic project="solution-greet" file="greetings.bas"
Public Function Greet(name As String) As String
    Return "Hello, " & name
End Function
```
```output
Hello, Ada
```

### Exercise 2

The private variable belongs to the module, so the entry module gets error WB2121 when it reads it:

```basic error=WB2121 project="solution-private" file="main.bas"
Import Greetings
Print Greetings.salutation
```
```basic project="solution-private" file="greetings.bas"
Private Dim salutation As String = "Hello, "

Public Function Greet(name As String) As String
    Return salutation & name
End Function
```

### Exercise 3

An `Import` must come before every statement, because the names of the imported module must be known before the
statements of the file are checked. A `Print` before the `Import` is therefore an error, WB1030. The fix is to move the
`Import` to the top:

```basic project="solution-import" file="main.bas"
' The Import comes before the Print
Import Helper
Print "starting"
Hello
```
```basic project="solution-import" file="helper.bas"
Public Sub Hello()
    Print "hello from the helper"
End Sub
```
```output
starting
hello from the helper
```

### Exercise 4

The difference of two vectors is a vector, and its length is the distance between the points. The difference of (4, 5)
and (1, 1) is (3, 4), which has length 5:

```basic title="Solution 4: distance with vec2"
' The distance from (1, 1) to (4, 5) is the length of the difference vector
Dim a As Vec2 = Vec2(1, 1)
Dim b As Vec2 = Vec2(4, 5)
Dim delta As Vec2 = b - a
Print "distance: " & delta.Length()
```
```output
distance: 5
```

### Exercise 5

The sub changes the public variable of its own module. The entry module reads the new value through the qualified name:

```basic project="solution-double" file="main.bas"
Import Counter
Doubler
Print "value: " & Counter.value
```
```basic project="solution-double" file="counter.bas"
Public Dim value As Integer = 10

Public Sub Doubler()
    value = value * 2
End Sub
```
```output
value: 20
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures", "16-arrays", "17-strings", "18-math", "19-user-types", "20-data"]},
```
New:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures", "16-arrays", "17-strings", "18-math", "19-user-types", "20-data", "21-modules"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 21, Modules and projects" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M6-12: Chapter 22, Errors and how programs stop

**Files:**
- Create: `documentation/wasbas-manual/en/22-errors.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `language` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 22**

File: `documentation/wasbas-manual/en/22-errors.md`
`````markdown
---
id: errors
title: Errors and how programs stop
summary: Tell the kinds of errors apart, catch runtime errors with Try and Catch, read Err, and know what ends a program.
---

Every program meets errors sooner or later. A file is missing, a number is too big for its variable or an index points
past the end of an array. Some errors stop you before the program runs at all, and the compiler reports them. Others
appear while the program runs, and they stop the program on the spot. A third group you can catch and handle, so that
the program goes on. This chapter explains the three kinds, shows how to catch runtime errors with `Try` and `Catch`,
and lists what ends a program in WasBas.

## Three kinds of errors

A *compile error* is found before the program starts. Its code has the form WB followed by four digits, such as WB1010.
The compiler stops and does not run the program. The complete list is in [[compile-errors]].

A *runtime error* happens while the program runs. It has a number, such as 5 for "Illegal function call" or 11 for
"Division by zero". The program stops at the line where the error happens, and the output printed before that line
stays on the screen. The complete list is in [[runtime-errors]], and the table below gives the most common ones.

An *exception* is an error object that a program raises on purpose with `Throw`, or a runtime error that a program
catches with `Try`. Exceptions are the subject of chapter [[exceptions]], and this chapter shows the basic form.

The runtime errors of this manual have their own anchors, so the table can link to each one:

| Number | Message | Typical cause |
|---|---|---|
| [[rt3\|3]] | Return without GoSub | never raised: `GoSub` is not supported ([[WB4001]]), so the number only keeps the classic table complete |
| [[rt4\|4]] | Out of DATA | a `Read` past the last item of the `Data` statements |
| [[rt5\|5]] | Illegal function call | an argument out of range, such as a negative count |
| [[rt6\|6]] | Overflow | a value too big for its type, or a conversion out of range |
| [[rt7\|7]] | Out of memory | more memory needed than the run allows |
| [[rt9\|9]] | Subscript out of range | an array index outside its bounds |
| [[rt11\|11]] | Division by zero | `\` or `Mod` with a divisor of 0 |
| [[rt13\|13]] | Type mismatch | a value of the wrong type, such as text read into a number |
| [[rt28\|28]] | Out of stack space | procedure calls nested too deeply |
| [[rt52\|52]] | Bad file name or number | a file operation with an invalid name or number |
| [[rt53\|53]] | File not found | a file operation on a file that does not exist |
| [[rt62\|62]] | Input past end of file | an input operation after the end of the file |
| [[rt91\|91]] | Object variable not set | a member used on a variable that holds `Nothing` |
| [[rt1000\|1000]] | Unhandled exception | an exception that no `Catch` handled |

The earlier chapters already showed several of these errors. Error 5 came up with negative counts in chapter
[[strings]], error 13 with DATA in chapter [[data]], and error 6 with rounding in chapter [[math]].

## Catching a runtime error

A `Try` block runs its statements. If one of them fails with a runtime error, the program does not stop. It jumps to the
first `Catch` clause, and the code of that clause runs. After the clause the program goes on after `End Try`:

```syntax
Try
    *statements*
Catch
    *statements*
End Try
```

The next program divides with the backslash operator, which is integer division. Dividing by zero is a runtime error
11, so the `Catch` clause runs instead of stopping the program:

```basic title="Catching a division by zero"
' A backslash division by zero is runtime error 11; Catch handles it
Dim a As Integer = 10
Dim b As Integer = 0
Try
    Print a \ b
Catch
    Print "caught " & Err.Number & ": " & Err.Description
End Try
Print "program goes on"
```
```output
caught 11: Division by zero
program goes on
```

The bare `Catch` catches every error. Inside the clause, `Err` describes the error that was caught. `Err.Number` gives
its number and `Err.Description` its message.

`Err` belongs to the last caught error. Before any error has been caught, `Err.Number` is 0 and `Err.Description` is the
empty text:

```basic title="Err before any error"
' Before any error is caught, Err gives 0 and the empty text
Print "number: " & Err.Number
Print "[" & Err.Description & "]"
```
```output
number: 0
[]
```

### Catching a particular error

A `Catch` clause can name a type and a condition. The clause runs only when the error matches both. The type
[[runtimeerror]] is the class of runtime errors, and its `Number` field gives the number. The `When` part adds a
condition, and the first clause whose type and condition match runs:

```basic title="Catching a single error number"
' Only a subscript error (9) runs the first clause; other errors go on to the second
Dim scores(2) As Integer
Try
    scores(5) = 1
Catch e As RuntimeError When e.Number = 9
    Print "index error " & e.Number
Catch e As RuntimeError
    Print "some other error " & e.Number
End Try
Print "done"
```
```output
index error 9
done
```

The assignment to `scores(5)` is outside the bounds of an array of three elements, so it raises error 9. The first clause
matches, and the second clause is skipped.

### Finally runs every time

A `Finally` clause runs after the `Try` block and the `Catch` clauses, whether an error happened or not. It is the place
for cleanup code that must run on every path:

```basic title="Finally after a caught exception"
' The Finally clause runs whether or not an exception was raised
Try
    Print "working"
    Throw New Exception("stop here")
Catch ex As Exception
    Print "caught: " & ex.Message
Finally
    Print "cleanup"
End Try
Print "done"
```
```output
working
caught: stop here
cleanup
done
```

The `Throw` statement raises an exception that the program chooses to raise, and the `Catch` clause receives it. Its
`Message` is the text that was passed to `New`. For an exception of this kind, `Err.Number` gives 1000, the number
of the unhandled-exception error, because no runtime error was involved.

## What Err is and is not

`Err` is read-only. Its `Number` and `Description` describe the last caught exception, and a program cannot change them.
Assigning to them is an error, WB2003. `Err` has no other members, so a name such as `Err.Message` is WB2122.

```basic error=WB2003 title="Assigning to Err"
' Mistake: Err describes the last error and cannot be changed
Try
    Print 1 \ 0
Catch
    Err.Number = 5
End Try
```

```basic error=WB2122 title="A member Err does not have"
' Mistake: Err has Number and Description only; use e.Message for an exception
Try
    Print 1 \ 0
Catch
    Print Err.Message
End Try
```

## Division and overflow

Not every bad number is an error. Division by zero depends on the operator. The `/` operator gives a special value, `Inf`
for a positive number and `-Inf` for a negative one, and `NaN` for zero divided by zero. The program keeps running:

```basic title="Floating-point division by zero"
' The / operator gives Inf or NaN instead of an error
Print "one over zero: " & (1 / 0)
Print "minus one over zero: " & (-1 / 0)
Print "zero over zero: " & (0 / 0)
```
```output
one over zero: Inf
minus one over zero: -Inf
zero over zero: NaN
```

The backslash operator `\` divides whole numbers, and [[Mod]] gives the remainder. A divisor of 0 in either one is runtime
error 11, as the next example shows:

```basic runtime-error=11 title="Integer division by zero"
' The backslash operator stops the program on a zero divisor
Dim total As Integer = 7
Dim parts As Integer = 0
Print "start"
Print total \ parts
Print "never reached"
```
```output
start
```

An integer overflow wraps around by default. The number after the largest `Integer` is the smallest one, so the next
program prints a negative number instead of stopping:

```basic title="Integer overflow wraps around"
' Without Option Checked, an Integer wraps around from its largest value to its smallest
Dim n As Integer = 2147483647
n = n + 1
Print n
```
```output
-2147483648
```

`Option Checked On` changes that. The overflow then stops the program with error 6, as the next example shows. The same
setting is available in the project file, as the `checked` option in chapter [[modules]] describes:

```basic runtime-error=6 title="Overflow with Option Checked"
' With Option Checked On, an Integer overflow is runtime error 6
Option Checked On
Dim n As Integer = 2147483647
Print "before"
n = n + 1
Print n
```
```output
before
```

## What ends a program

Several things end a program, and they differ in whether a `Try` block can catch them.

The `End` statement stops the program at once. It can take a number, which becomes the exit code of the program. Nothing
after `End` runs:

```basic title="End stops the program"
' End stops at once and sets the exit code to 3; the last line never runs
Print "before"
End 3
Print "after"
```
```output
before
```

The `Stop` statement does nothing in this version of WasBas, and the program goes on past it:

```basic title="Stop does nothing"
' In this version, Stop is a no-op, and the program continues
Print "a"
Stop
Print "b"
```
```output
a
b
```

A program that reaches the end of its last statement ends normally. A program that runs longer than its run limits, or
that prints more output than the limit allows, also ends. Those limits belong to the environment that runs the program,
and so do the limits on frames and on the number of steps. A `Try` block cannot catch `End`, `Stop` or any of those
limits.

The two most serious runtime errors cannot be caught either. A stack overflow, error 28, happens when procedure calls
nest too deeply, and an out-of-memory condition, error 7, happens when the program needs more memory than the run allows.
Both stop the program at once:

```basic runtime-error=28 title="Calls nested without end"
' Spin calls itself forever; the call stack runs out and the program stops with error 28
Sub Spin()
    Spin()
End Sub
Print "start"
Spin()
```
```output
start
```

An exception that no `Catch` clause handles is an unhandled exception. It stops the program with runtime error 1000:

```basic runtime-error=1000 title="An uncaught exception"
' Throw with no Catch around it stops the program with runtime error 1000
Print "before"
Throw New Exception("bad input")
Print "after"
```
```output
before
```

## Null references

A variable of a class type that has not been given an object holds `Nothing`. Using a member of such a variable is error
91, "Object variable not set". The next program declares a `Box` without creating one:

```basic runtime-error=91 title="A member of Nothing"
' A variable that has no object yet holds Nothing; calling a member fails with 91
Class Box
    Public Sub Show()
        Print "box"
    End Sub
End Class
Dim b As Box
Print "start"
b.Show()
```
```output
start
```

## Common mistakes

Three mistakes account for most of the trouble with errors. The first is catching the error with a clause that is too
broad. A bare `Catch` takes every error, including the ones you did not expect, so it can hide a real bug. Use a typed
clause with a `When` condition when you know which error to expect, as the clause for error 9 did above.

The second mistake is expecting `Err` to keep a value after the `Catch` clause. `Err` describes the last caught error,
and the next error replaces it. Copy the number or the message into your own variable in the clause, when you need it
later.

The third mistake is expecting every bad value to be an error. Floating-point division by zero gives `Inf` and `NaN`, and
an integer overflow wraps around unless `Option Checked On` is set. Check such values in your program when a wrong result
would matter.

The fourth mistake is trying to catch a stack overflow or a time limit. Such an error cannot be caught, so the fix is to
prevent it: avoid unbounded recursion, and check the size of input before a long loop.

Programs written for the QBASIC dialect use `On Error` and `Resume`. WasBas does not support them, and a program that
selects the QB dialect gives error WB4001.

## Summary

- Compile errors are WB codes and stop the program before it runs. Runtime errors have numbers and stop it while it runs.
- `Try` and `Catch` handle runtime errors and exceptions. `Finally` runs on every path, and `Catch e As RuntimeError
  When` selects the errors to handle.
- `Err.Number` and `Err.Description` describe the last caught error. Before any error, they are 0 and the empty text.
  They are read-only.
- `/` gives `Inf` or `NaN` for a zero divisor, and `\` and [[Mod]] raise error 11.
- Integer overflow wraps around unless `Option Checked On` is set, and then it raises error 6.
- `End` stops the program and sets its exit code. `Stop` does nothing in this version.
- Stack overflow (28) and out of memory (7) cannot be caught, and neither can the run limits.
- An uncaught exception stops the program with error 1000. A member of `Nothing` raises error 91.

## Exercises

1. Write a `Try` block that divides 100 by a variable holding 0 with `\`. Catch the error and print `could not divide`.
2. Store the numbers 4, 0 and 2 in an array of three elements. Loop over the array, and in each pass try to print 8 \ the
   element. Print the error number, and continue with the next element. Use a `Catch` clause in each pass.
3. Write a program that prints `working`, then throws an exception and catches it. In the `Finally` clause print `closed`.
   Print `after` as the last line.
4. Show that `/` by zero does not stop a program. Print the result of `1 / 0` in a sentence.
5. Write a program that prints three lines, then calls `End 0`. Add a line after `End` that never runs, and explain in the
   solution why it does not appear in the output.

## Solutions

### Exercise 1

The divisor is a variable, so the division is not checked by the compiler. The error comes at run time, and the `Catch`
clause handles it:

```basic title="Solution 1: a caught division"
' Catch a division by zero and print a message instead of stopping
Dim divisor As Integer = 0
Try
    Print 100 \ divisor
Catch
    Print "could not divide"
End Try
```
```output
could not divide
```

### Exercise 2

Each pass has its own `Try` block. A failed division prints the error number, and the loop goes on with the next element:

```basic title="Solution 2: errors inside a loop"
' Each pass catches its own error, so the loop goes on after a failure
Dim values(2) As Integer
values(0) = 4
values(1) = 0
values(2) = 2
Dim i As Integer
For i = 0 To 2
    Try
        Print 8 \ values(i)
    Catch
        Print "error " & Err.Number & " at index " & i
    End Try
Next
```
```output
 2
error 11 at index 1
 4
```

The first pass prints 2, the second fails with error 11, and the third prints 4. A failed pass does not stop the loop.

### Exercise 3

The exception is raised inside the `Try` block, the `Catch` clause prints its message, and the `Finally` clause runs last
before the program goes on:

```basic title="Solution 3: exception and Finally"
' Throw, catch and clean up in Finally
Try
    Print "working"
    Throw New Exception("failure")
Catch ex As Exception
    Print "caught " & ex.Message
Finally
    Print "closed"
End Try
Print "after"
```
```output
working
caught failure
closed
after
```

### Exercise 4

The division does not raise an error, so the sentence prints the result as the text `Inf`:

```basic title="Solution 4: division by zero gives Inf"
' The / operator returns Inf and the program keeps running
Print "the result of 1 / 0 is " & (1 / 0)
Print "the program is still running"
```
```output
the result of 1 / 0 is Inf
the program is still running
```

### Exercise 5

`End 0` stops the program before the last line, so only the three lines before it print. The exit code is 0:

```basic title="Solution 5: End stops the program"
' End 0 stops the program; nothing after it runs
Print "one"
Print "two"
Print "three"
End 0
Print "never shown"
```
```output
one
two
three
```

The line after `End` is never reached. `End` leaves the program at once, and the statement that follows it is not run.
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures", "16-arrays", "17-strings", "18-math", "19-user-types", "20-data", "21-modules"]},
```
New:
```json
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": ["11-structure", "12-types", "13-operators", "14-control-flow", "15-procedures", "16-arrays", "17-strings", "18-math", "19-user-types", "20-data", "21-modules", "22-errors"]},
```

- [ ] **Step 3: Run the full build (the part's PDF, H-20)**

```bash
npm run build:wasbas-manual
```
Expected: exit 0 and the lines `pdf: <N> pages, <M> bytes` and `pdf: <k> fonts embedded`; no Type 3 font for Inter (B4). `pending link` lines are expected until M9.

- [ ] **Step 4: Check freshness and run the tests**

```bash
node scripts/wasbas-manual/build.mjs --check
go test ./internal/wasbas/manual/... ./cmd/wasbas-dev -count=1
```
Expected: `wasbas-manual: up to date` and `ok` for every package.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 22, Errors and how programs stop and the part PDF" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`, including `wasbas-handbook.pdf`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

