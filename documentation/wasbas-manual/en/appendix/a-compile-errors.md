---
id: compile-errors
title: Compile errors
summary: Every WB diagnostic with its message, a program that causes it, and the fix.
---

Before a program runs, WasBas checks all of it. Each problem the check finds is a *diagnostic*. This appendix lists
every diagnostic by its code. Each entry explains the cause, shows a short program that triggers the diagnostic, and
shows the corrected program. A few codes cannot come from an ordinary program, such as the internal errors; their
entries say when they appear.

## Reading a diagnostic

A diagnostic has a position, a severity, a code and a message. The WasBas IDE shows diagnostics in its problems list.
In text form, the error from the `Exit For` example in [[loops|Chapter 7]] reads:

```text
main.bas:5:19: error WB1020: 'Exit For' is not inside a For block
```

From left to right:

- `main.bas` is the file, and `5:19` the line and the column where the problem starts. Lines and columns count
  from 1.
- `error` is the severity.
- `WB1020` is the code. A code never changes from one version of WasBas to the next, so it always leads to the same
  entry in this appendix.
- The rest is the message, with names from your program filled in. Each entry below shows the message as a template,
  in which a word in braces, such as `{kind}`, stands for the part that is filled in.

In the IDE, the ? button next to a problem opens its entry here. The editor marks the same place in the text, as
[[ide]] describes. The checker reports every problem it finds, and the problems list keeps them in the order of their
position in the file. One mistake can cause several later problems, so fix the first one in the list and check again.

## Severities

Every code has a fixed severity:

- **Error.** The program cannot run until you fix the problem. Most codes are errors.
- **Warning.** The program compiles and runs, but part of it probably does not do what you meant. Examples are a
  variable that is never used, or a value that is rounded although you did not ask for it. Most warnings point at a
  real mistake, so fix them too.

Every code in the range WB1001 to WB2099 is an error. Warnings have their own codes in the WB3 range and in
WB6003.

## Code ranges

The number of a code tells you which part of the check found the problem. The first digit after `WB` names the
group, and the rest of the number places the code inside it. Numbers that are missing from a range, such as WB1008,
are not used by any code.

| Codes | Found while | Typical problems |
|---|---|---|
| WB1001–WB1034 | reading the program text | invalid characters and literals, blocks without their end, `Exit` or `Continue` outside their block, `Option Base` and `'$DIALECT` lines |
| WB2001–WB2018 | naming and declaring | undeclared or duplicate names, labels, declarations without a type, the arguments of a call, QB suffixes, `DECLARE` lines |
| WB2101–WB2135 | checking types | type mismatches, operators, conversions, arrays, constants, `For` and `For Each` loops, fixed-length strings, `Shared`, `Swap` |
| WB2201–WB2222 | checking classes | inheritance, interfaces, constructors, operators, enums, properties, lambdas, type arguments |
| WB2301 | expanding generics | an error inside one use of a generic class or function |
| WB2401–WB2405 | checking exceptions | `Throw`, `Catch`, jumps into or out of `Try` blocks, and `Resume` without `On Error` |
| WB2501 | checking 3D arguments | a light kind, body kind, body shape or texture slot that is not one of the allowed words |
| WB2601–WB2609 | checking threads | the call that starts a thread, what thread code may write and use, and the body of a `Parallel For` loop |
| WB3001–WB3204 | looking for likely mistakes | the warnings: unused variables, unreachable code, implicit rounding, `ByRef` aliasing |
| WB4001–WB4108 | checking the language level | features this version of WasBas does not support, the structure of modules, QB-only forms, QBasic features WasBas does not have |
| WB5001–WB5009 | checking limits | nesting depth, source size, program size, compile time |
| WB6002–WB6006 | loading the project | the `wasbas.json` file, the entry file, missing modules, model files in an unsupported format; WB6003 is a warning |
| WB9001–WB9003 | inside the compiler | a bug in WasBas; please report it together with the program that caused it |

## Reading an entry

Each entry starts with its code and the message template, which the checker fills in for your program. Under *Cause*,
the entry says when the checker reports the code and what each placeholder stands for. The `basic error=` example
that follows is checked rather than run. The checker must report that code, and it must be the first problem in the
example, so each example is the smallest program that shows exactly this mistake. *Fix* gives the corrected program
and its output.

Some codes come from a project of several files, such as a missing module or an ambiguous name. Their examples show
each file, as chapter [[modules]] describes. A code that a program cannot trigger says so under *Cause* and has no
example.

## WB1001 {#wb-1001}

{{diagnostic WB1001}}

#### Cause
The lexer finds a character that cannot be part of any word, number, text or operator of WasBas. The `{char}`
placeholder is that character, such as `!` or `@`. The lexer skips the character and reads the rest of the line as
usual. Programmers from other languages often write `!` for "not equal", and WasBas writes `<>` for it. The character
`@` directly after a number, as in `5@`, also gives this error.

```basic error=WB1001
Dim n As Integer = 3
If n != 3 Then Print "three"
```

#### Fix
Use `<>` for "not equal". The comparison operators are described in [[operators]].

```basic
Dim n As Integer = 4
If n <> 3 Then Print "not three"
```
```output
not three
```

## WB1002 {#wb-1002}

{{diagnostic WB1002}}

#### Cause
A text starts with a quotation mark, and no closing quotation mark comes before the end of the line or the end of the
file. The error points at the opening quotation mark. A text cannot run onto the next line. Two quotation marks in a
row inside a text stand for one quotation mark, so `""` does not close the text.

```basic error=WB1002
Print "Hello
```

#### Fix
Close the text with a quotation mark at its end:

```basic
Print "Hello"
```
```output
Hello
```

## WB1003 {#wb-1003}

{{diagnostic WB1003}}

#### Cause
A number has a form that the lexer cannot read. The `{text}` placeholder is the number as written, including its
suffix. Typical cases are an exponent without digits, as in `1e`, an underscore that does not stand between two digits,
as in `1_`, a letter that is not a hexadecimal digit after `&H`, and a digit that is not octal after `&O`. A percent
sign after a number with a decimal point, as in `2.5%`, is also malformed. A `!` or `#` suffix is malformed on a number
that starts with `&`.

```basic error=WB1003
Print 2.5%
```

#### Fix
Write the number without the percent sign, and show the percent in the text:

```basic
Dim rate As Double = 2.5
Print rate & " percent"
```
```output
2.5 percent
```

## WB1004 {#wb-1004}

{{diagnostic WB1004}}

#### Cause
A number is too large for the type that it must fit. The `{text}` placeholder is the number as written, and `{type}`
is the type it must fit. A whole number without a suffix must fit `Long`, and a whole number with the suffix `%` must
fit `Integer`. A number with an exponent must fit `Double`, so `1e999` is also too large. The limits of the types are
described in [[types]].

```basic error=WB1004
Print 99999999999999999999
```

#### Fix
Declare a `Long` variable for the value, or choose a value that fits the type:

```basic
Dim population As Long = 9999999999
Print population
```
```output
 9999999999
```

## WB1005 {#wb-1005}

{{diagnostic WB1005}}

#### Cause
A block comment starts with `/'`, and no `'/` closes it later in the file. The comment runs to the end of the file, so
the error points at its start. A block comment may run over several lines, and the line it ends on continues as
usual.

```basic error=WB1005
Print "start"
/' This note is never closed
Print "end"
```

#### Fix
Close the comment with `'/`:

```basic
/' This note is closed '/
Print "start"
```
```output
start
```

## WB1006 {#wb-1006}

{{diagnostic WB1006}}

#### Cause
A line that starts with `'$` is a metacommand. WasBas knows the metacommands `'$DIALECT`, `'$DYNAMIC` and `'$STATIC`.
The `{name}` placeholder is the word after `'$`, as written. A metacommand must be the first thing on its line, and
it is a plain comment everywhere else. A `'$DIALECT` line with a missing colon or an unknown dialect gives [[WB1010]]
instead, and a `'$DIALECT` line below line 1 gives WB1034. In QB mode, `'$INCLUDE` gives WB4103.

```basic error=WB1006
'$ALIGN
Print "hello"
```

#### Fix
A comment that starts with a space after the quotation mark is an ordinary comment:

```basic
' ALIGN is not a metacommand, so this line is an ordinary comment
Print "hello"
```
```output
hello
```

## WB1007 {#wb-1007}

{{diagnostic WB1007}}

#### Cause
The line continuation `_` joins the next line to the current one, so it must be the last character on its line.
Trailing spaces and tabs are allowed after it. When other text follows `_` on the line, the lexer drops the
underscore and reads the rest of the line as usual.

```basic error=WB1007
Dim total As Integer = 1 _ + 2
Print total
```

#### Fix
Move the underscore to the end of the line, and continue the expression on the next line:

```basic
Dim total As Integer = 1 + _
    2
Print total
```
```output
 3
```

## WB1010 {#wb-1010}

{{diagnostic WB1010}}

#### Cause
The parser needed a particular piece of text and found another one. The `{expected}` placeholder names what the parser
needed, such as `expression`, `variable`, `label`, `'='`, `'As <type>'`, `'In'` or `number or string`. The `{found}`
placeholder names the token that it found: a word or a symbol in quotation marks, `end of line`, `end of file`,
`string literal`, or `number '5'`. A line that stops before its expression is complete is the most common cause. The
error then points at the end of the line.

```basic error=WB1010
Dim total As Integer = 2 +
Print total
```

#### Fix
Write the second operand on the same line:

```basic
Dim total As Integer = 2 + 3
Print total
```
```output
 5
```

## WB1011 {#wb-1011}

{{diagnostic WB1011}}

#### Cause
A statement starts with a token that no statement can start with. The `{found}` placeholder names the token in the same
way as [[WB1010]]: `'='`, `')'`, `number '5'` or `string literal`. A common cause is a line that continues an earlier
assignment after a line break, so that the `=` stands alone at the start of its line. The rest of the line is skipped.

```basic error=WB1011
Dim total As Integer = 0
= 5
Print total
```

#### Fix
Put the name in front of the `=`:

```basic
Dim total As Integer = 0
total = 5
Print total
```
```output
 5
```

## WB1012 {#wb-1012}

{{diagnostic WB1012}}

#### Cause
A statement is complete, but more text follows it on the same line. The `{found}` placeholder is the first token of
that text. The usual cause is a missing `&` between two pieces of text. Another cause is a missing `:` between two
statements on one line.

```basic error=WB1012
Dim score As Integer = 10
Print "Score: " score
```

#### Fix
Join the text and the number with `&`:

```basic
Dim score As Integer = 10
Print "Score: " & score
```
```output
Score: 10
```

## WB1013 {#wb-1013}

{{diagnostic WB1013}}

#### Cause
A block was opened, and the file reached a point where its closing words belong but are missing. The `{opener}`
placeholder is the word that opened the block, such as `If`, `For`, `Do`, `While`, `Select`, `Sub`, `Function`,
`Type`, `Class`, `Enum`, `Interface`, `Property`, `Operator` or `Try`. The `{closer}` placeholder is the word that
should end it: `End If`, `Next`, `Loop`, `Wend`, `End Sub`, and for a `Try` block `Catch or Finally`. A `Sub` that is
still open when the next `Sub` starts gives this error too. The error points at the opening word.

```basic error=WB1013
' Mistake: the block If has no End If
Dim score As Integer = 75
If score >= 50 Then
    Print "pass"
```

#### Fix
Add the closing line after the last statement of the block:

```basic
Dim score As Integer = 75
If score >= 50 Then
    Print "pass"
End If
```
```output
pass
```

## WB1014 {#wb-1014}

{{diagnostic WB1014}}

#### Cause
A closing word appears where no block of its kind is open. The `{closer}` placeholder is the closing word, such as
`End If`, `Next`, `Loop`, `Wend`, `Else`, `ElseIf`, `Catch` or `Finally`, and `{opener}` is the kind of block that it
belongs to. A typical cause is an `End If` that was left behind after an `If` block was removed. The statement is
dropped.

```basic error=WB1014
Dim n As Integer = 1
End If
Print n
```

#### Fix
Remove the stray line, and keep the `If` block with its own `End If`:

```basic
Dim n As Integer = 1
If n = 1 Then
    Print "one"
End If
Print n
```
```output
one
 1
```

## WB1015 {#wb-1015}

{{diagnostic WB1015}}

#### Cause
The name after `Next` is not the variable of the `For` loop that it closes. The `{found}` placeholder is the name after
`Next`, and `{expected}` is the loop variable of the `For`. A `Next` without a name is always accepted, and the name is
optional.

```basic error=WB1015
Dim i As Integer
For i = 1 To 3
    Print i
Next j
```

#### Fix
Write the name of the loop variable after `Next`, or leave the name out:

```basic
Dim i As Integer
For i = 1 To 3
    Print i
Next i
```
```output
 1
 2
 3
```

## WB1016 {#wb-1016}

{{diagnostic WB1016}}

#### Cause
A `Do` loop has its test at both ends: a `Do While` or `Do Until` line, and a `Loop While` or `Loop Until` line. The
loop would test the condition twice, so WasBas allows the test at one end only. The error points at the test on the
`Loop` line.

```basic error=WB1016
Dim n As Integer
Do While n < 3
    n += 1
Loop While n < 3
```

#### Fix
Keep the test at the top only, and let `Loop` stand alone:

```basic
Dim n As Integer
Do While n < 3
    n += 1
Loop
Print n
```
```output
 3
```

## WB1017 {#wb-1017}

{{diagnostic WB1017}}

#### Cause
`Case Else` catches every value that no other `Case` catches, so it must be the last `Case` of its `Select Case`. A
`Case` line after `Case Else` is an error. The error points at the `Case` that comes too late.

```basic error=WB1017
Dim n As Integer = 2
Select Case n
    Case Else
        Print "other"
    Case 2
        Print "two"
End Select
```

#### Fix
Move `Case Else` to the bottom:

```basic
Dim n As Integer = 2
Select Case n
    Case 2
        Print "two"
    Case Else
        Print "other"
End Select
```
```output
two
```

## WB1018 {#wb-1018}

{{diagnostic WB1018}}

#### Cause
An `If` block has its clauses in a fixed order: the `If` line, any number of `ElseIf` lines, and at most one `Else` line,
which comes last. The `{clause}` placeholder is `ElseIf` or `Else`, and it names the clause that stands in the wrong
place. The error points at that clause.

```basic error=WB1018
Dim n As Integer = 1
If n = 1 Then
    Print "one"
Else
    Print "other"
ElseIf n = 2 Then
    Print "two"
End If
```

#### Fix
Put the `ElseIf` before the `Else`:

```basic
Dim n As Integer = 1
If n = 1 Then
    Print "one"
ElseIf n = 2 Then
    Print "two"
Else
    Print "other"
End If
```
```output
one
```

## WB1019 {#wb-1019}

{{diagnostic WB1019}}

#### Cause
A declaration stands where only statements are allowed. The `{kind}` placeholder names the declaration. `Public` and
`Private` are not allowed inside a `Sub`, a `Function` or any other block. `Type` is not allowed inside a `Sub` or a
`Function`. `Class`, `Enum` and `Interface` are not allowed inside a procedure or another block. The error points at
the keyword. Visibility and the types of a module belong to its top level.

```basic error=WB1019
Sub Demo()
    Public count As Integer
End Sub
```

#### Fix
Declare the variable at the top level of the module:

```basic
Dim count As Integer
Sub Demo()
    count = count + 1
End Sub
Demo
Print count
```
```output
 1
```

## WB1020 {#wb-1020}

{{diagnostic WB1020}}

#### Cause
An `Exit` statement names a block that does not surround it. Each kind of `Exit` belongs inside its own block:

| Statement | Must stand inside |
|---|---|
| `Exit For` | a `For` or `For Each` loop |
| `Exit Do` | a `Do` loop |
| `Exit While` | a `While` loop |
| `Exit Sub` | a `Sub` |
| `Exit Function` | a `Function` |
| `Exit Select` | a `Select Case` block |
| `Exit Try` | a `Try` block |

The block may be several levels out: `Exit For` inside a `Do` loop that stands inside a `For` loop leaves the `For`
loop. The error usually follows an edit: a loop changed its kind, a `Sub` became a `Function`, or the `Exit` moved out
of its block. Here a `Sub` became a `Function` and kept its `Exit Sub`:

```basic error=WB1020
' A Sub became a Function, but it still leaves with Exit Sub
Function Half(n As Integer) As Integer
    If n < 0 Then Exit Sub
    Return n \ 2
End Function
Print Half(10)
```

#### Fix
Name the block that the statement stands in. A `Function` can be left with `Exit Function`, but `Return` with a
value is usually clearer, because it states the result:

```basic
' Return leaves the Function with a value
Function Half(n As Integer) As Integer
    If n < 0 Then Return 0
    Return n \ 2
End Function
Print Half(10)
```
```output
 5
```

## WB1021 {#wb-1021}

{{diagnostic WB1021}}

#### Cause
A `Continue` statement names a kind of loop that does not surround it. `Continue For` belongs inside a `For` or
`For Each` loop, `Continue Do` inside a `Do` loop, and `Continue While` inside a `While` loop. The loop may be several
levels out; `Continue` then goes on with the next pass of that loop. Only loops can be continued: `Continue` followed
by any other word, such as `Continue Sub`, is error WB1010 instead.

```basic error=WB1021
' The loop is a While loop, so Continue For has no loop to continue
Dim n As Integer
While n < 10
    n += 1
    If n Mod 2 = 0 Then Continue For
    Print n;
Wend
Print
```

#### Fix
Name the kind of loop that the statement stands in:

```basic
' Continue While goes back to the test of the While loop
Dim n As Integer
While n < 10
    n += 1
    If n Mod 2 = 0 Then Continue While
    Print n;
Wend
Print
```
```output
 1 3 5 7 9
```

## WB1022 {#wb-1022}

{{diagnostic WB1022}}

#### Cause
A `Return` with a value stands inside a `Sub`. A `Sub` does not return a value, so the value has nothing to go to. The
error points at the `Return`.

```basic error=WB1022
Sub Show()
    Return 5
End Sub
```

#### Fix
Remove the value. If the procedure must return a value, declare it as a `Function` with `As` and a result type, as
chapter [[procedures]] describes:

```basic
Sub Show()
    Print "shown"
    Return
End Sub
Show
```
```output
shown
```

## WB1023 {#wb-1023}

{{diagnostic WB1023}}

#### Cause
A `Return` without a value stands inside a `Function`. A `Function` must return a value, so the `Return` needs one. The
error points at the `Return`.

```basic error=WB1023
Function Half(n As Integer) As Integer
    If n < 0 Then Return
    Return n \ 2
End Function
Print Half(10)
```

#### Fix
Give the `Return` the value that the caller expects:

```basic
Function Half(n As Integer) As Integer
    If n < 0 Then Return 0
    Return n \ 2
End Function
Print Half(10)
```
```output
 5
```

## WB1024 {#wb-1024}

{{diagnostic WB1024}}

#### Cause
A `Return` stands outside every `Sub` and `Function`, for example at the top level of a module. A `Return` ends a
procedure, and at the top level there is no procedure to end. The error points at the `Return`.

```basic error=WB1024
Print "start"
Return
```

#### Fix
Put the `Return` inside a `Sub`, and call the `Sub`:

```basic
Sub Finish()
    Print "finished"
    Return
End Sub
Finish
```
```output
finished
```

## WB1025 {#wb-1025}

{{diagnostic WB1025}}

#### Cause
An `Option` statement names an option that WasBas does not know. The `{name}` placeholder is the name as written. The
two options are `Explicit`, with `On` or `Off`, and `Checked`, with `On` or `Off`. The statements are described in
[[structure]]. Names such as `Strict` are not options of WasBas. `Option Base` is an option of QB mode, and in a file of
the default dialect it gives [[WB4004]] instead.

```basic error=WB1025
Option Strict On
Print "hello"
```

#### Fix
Use `Option Explicit On`, or leave out the statement:

```basic
Option Explicit On
Print "hello"
```
```output
hello
```

## WB1026 {#wb-1026}

{{diagnostic WB1026}}

#### Cause
An `Option` statement stands after another statement. Only comments and blank lines may come before the `Option` lines
of the file. The error points at the `Option` keyword.

```basic error=WB1026
Print "hello"
Option Checked On
```

#### Fix
Move the `Option` statement to the top of the file:

```basic
Option Checked On
Print "hello"
```
```output
hello
```

## WB1027 {#wb-1027}

{{diagnostic WB1027}}

#### Cause
A single-line `If` takes only simple statements after `Then`. The `{kind}` placeholder names the statement that cannot
stand there: `For`, `Do`, `While`, `Select`, `Sub`, `Function`, `Type`, `Try`, `Class`, `Interface`, `Enum`,
`Property` or `Operator`. Those statements need their own lines, with their closing words. The error points at the
keyword.

```basic error=WB1027
Dim x As Integer = 1
If x > 0 Then While x < 3
```

#### Fix
Put the loop on its own lines as a block `If`, or write the statement that the single line needs:

```basic
Dim x As Integer = 1
If x > 0 Then Print "positive"
```
```output
positive
```

## WB1028 {#wb-1028}

{{diagnostic WB1028}}

#### Cause
A `Case` line stands outside a `Select Case` block. Each `Case` belongs to a `Select Case`, and written inside an `If`
block it has no block to belong to. The error points at the `Case`.

```basic error=WB1028
Dim n As Integer = 2
If n = 2 Then
    Case 2
        Print "two"
End If
```

#### Fix
Write `Select Case n` where the `If` stands, as chapter [[control-flow]] describes:

```basic
Dim n As Integer = 2
Select Case n
    Case 2
        Print "two"
End Select
```
```output
two
```

## WB1029 {#wb-1029}

{{diagnostic WB1029}}

#### Cause
A field of a `Type` has no `As` clause. The `{name}` placeholder is the name of the field. Every field needs its type,
so the line must read `name As type`, as chapter [[user-types]] describes.

```basic error=WB1029
Type Point
    x
End Type
Print "point"
```

#### Fix
Give the field its type:

```basic
Type Point
    x As Integer
End Type
Dim p As Point
p.x = 3
Print p.x
```
```output
 3
```

## WB1030 {#wb-1030}

{{diagnostic WB1030}}

#### Cause
An `Import` statement stands after another statement. The `Import` statements must come before all other statements of
the file, except the `Option` statements. The checker drops the misplaced `Import`, so the names of that module are not
available in the file. The error points at the `Import` keyword.

```basic error=WB1030 title="An Import after a statement"
' Mistake: Import must come before every other statement
Print "starting"
Import Helper
```

#### Fix
Move the `Import` to the top of the file. The example below has a second file, so it is a project, as chapter
[[modules]] describes:

```basic project="wb1030-fix" file="main.bas"
Import Helper
Print "starting"
Hello
```
```basic project="wb1030-fix" file="helper.bas"
Public Sub Hello()
    Print "hello from the helper"
End Sub
```
```output
starting
hello from the helper
```

## WB1031 {#wb-1031}

{{diagnostic WB1031}}

#### Cause
A word stands in a block where it is not allowed. The `{member}` placeholder is the word, and `{container}` names the
block that is open, such as `Class 'Counter'`, `Enum 'Color'` or `Interface 'Shape'`. A class body takes fields,
procedures, properties and operators, and an enum takes member names only. An interface takes method and property
headers. A statement such as `Print` inside a class body, or an `Inherits` line after the first member, is therefore
an error. The error points at the word.

```basic error=WB1031
Enum Color
    Red
    Print "not a member"
End Enum
```

#### Fix
Keep only member names in the enum, and use the enum in a statement:

```basic
Enum Color
    Red
    Green
End Enum
Dim choice As Color = Color.Green
If choice = Color.Green Then Print "green"
```
```output
green
```

## WB1032 {#wb-1032}

{{diagnostic WB1032}}

#### Cause
A positional argument follows a named argument in a call. Named arguments, written with `:=`, may follow the
positional ones, and they may come in any order. A positional argument after a named one has no clear parameter, so
the error points at that argument. The rules of named arguments are described in chapter [[procedures]].

```basic error=WB1032
Sub Greet(who As String, Optional greeting As String = "Hello")
    Print greeting & ", " & who
End Sub
Greet greeting:="Hi", "Bob"
```

#### Fix
Put the positional argument first, and the named argument after it:

```basic
Sub Greet(who As String, Optional greeting As String = "Hello")
    Print greeting & ", " & who
End Sub
Greet "Bob", greeting:="Hi"
```
```output
Hi, Bob
```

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

{{diagnostic WB2001}}

#### Cause
A name is used but never declared. The `{name}` placeholder is the name as written. With `Option Explicit On`, which is
the default, every name must be declared before its first use. A misspelled name is the usual cause. Names that begin
with two underscores are reserved for WasBas, so declaring one of them gives this error too. With `Option Explicit Off`
an undeclared name becomes a `Double` at its first use, as described in [[types]].

```basic error=WB2001
Dim total As Integer = 5
Print totl
```

#### Fix
Write the name as it was declared:

```basic
Dim total As Integer = 5
Print total
```
```output
 5
```

## WB2002 {#wb-2002}

{{diagnostic WB2002}}

#### Cause
A name is declared twice in the same scope. The `{name}` placeholder is the name. The scope may be a block, the parameter
list of a `Sub` or `Function`, the fields of a `Type`, or the top level of a module. The second declaration is the
error, and the first one keeps its meaning. Procedures with the same name but different parameters are overloads, and
they are not an error of this kind; [[WB2125]] describes the case of identical parameter lists.

```basic error=WB2002
Dim a As Integer = 1
Dim a As Long = 2
Print a
```

#### Fix
Give the second variable its own name:

```basic
Dim a As Integer = 1
Dim b As Long = 2
Print a + b
```
```output
 3
```

## WB2003 {#wb-2003}

{{diagnostic WB2003}}

#### Cause
The name on the left of `=`, or the target of an `Input`, has no storage that can change. The `{name}` placeholder is
the name. A `Const` constant cannot be assigned, and neither can the name of a `Sub` or `Function`, or a read-only
member of a class. The name must be a variable, a parameter or a result variable.

```basic error=WB2003
Const Limit = 10
Limit = 20
```

#### Fix
Declare a variable with `Dim` when the value must change:

```basic
Dim limit As Integer = 10
limit = 20
Print limit
```
```output
 20
```

## WB2004 {#wb-2004}

{{diagnostic WB2004}}

#### Cause
A statement calls a name that is not a `Sub` or `Function`. The `{name}` placeholder is the name. A statement that
starts with a name and has no `=` is a call of a `Sub`. A name with parentheses in an expression is a call of a
`Function`. A variable called with arguments gives this error, because a variable is not a procedure. The error
points at the name.

```basic error=WB2004
Dim score As Integer = 0
score 10
Print score
```

#### Fix
If you meant to assign the value, write the `=`:

```basic
Dim score As Integer = 0
score = 10
Print score
```
```output
 10
```

## WB2005 {#wb-2005}

{{diagnostic WB2005}}

#### Cause
A `Sub` is used where a value is needed, for example on the right of `=` or as the initial value of a `Dim`. The
`{name}` placeholder is the name of the `Sub`. Only a `Function` returns a value. The error points at the name.

```basic error=WB2005
Sub Greet()
    Print "hi"
End Sub
Dim message = Greet
Print message
```

#### Fix
Declare the procedure as a `Function`, and call it with its parentheses:

```basic
Function Greeting() As String
    Return "hi"
End Function
Dim message = Greeting()
Print message
```
```output
hi
```

## WB2006 {#wb-2006}

{{diagnostic WB2006}}

#### Cause
The `{name}` placeholder is a name that is not a type. The usual causes are a misspelled type name and a type from
another language. The built-in types of WasBas are described in [[types]], and a class, a `Type` or an enum that you
declare is a type too.

```basic error=WB2006
Dim b As Decimall = 1
Print b
```

#### Fix
Use a type that WasBas has, such as `Integer` for a whole number:

```basic
Dim b As Integer = 1
Print b
```
```output
 1
```

## WB2007 {#wb-2007}

{{diagnostic WB2007}}

#### Cause
A `GoTo` names a label that does not exist in the same procedure. The `{name}` placeholder is the name after `GoTo`. A
label is a name followed by a colon at the start of a line. The error points at the name after `GoTo`.

```basic error=WB2007
Print "start"
GoTo Finish
Done:
Print "done"
```

#### Fix
Jump to the label that exists:

```basic
Print "start"
GoTo Done
Done:
Print "done"
```
```output
start
done
```

## WB2008 {#wb-2008}

{{diagnostic WB2008}}

#### Cause
Two labels in the same procedure have the same name. The `{name}` placeholder is that name. The error points at the
second label, and a `GoTo` to that name would not know which label it means.

```basic error=WB2008
Start:
Print "one"
Start:
Print "two"
```

#### Fix
Give the second label its own name:

```basic
Start:
Print "one"
Finish:
Print "two"
```
```output
one
two
```

## WB2009 {#wb-2009}

{{diagnostic WB2009}}

#### Cause
A declaration gives no type and no initial value, so the checker cannot tell which type the name should have. The
`{name}` placeholder is the name. The declaration may be a `Dim` without `As` and without an initializer, a parameter
without `As`, or a `Function` without an `As` clause for its result. The error points at the name.

```basic error=WB2009
Dim x
Print x
```

#### Fix
Add `As` and a type:

```basic
Dim x As Integer
Print x
```
```output
 0
```

## WB2010 {#wb-2010}

{{diagnostic WB2010}}

#### Cause
A call gives too many or too few arguments. The `{name}` placeholder is the procedure or builtin that is called. The
`{expected}` placeholder is the number of arguments it takes, such as `1`, `4 to 5` or `2 or more`, and `{got}` is the
number that the call gives. Optional parameters may be left out, and every required parameter must be given. Named
arguments count as arguments too. The arguments of a builtin are described in its entry in Part VI.

```basic error=WB2010
Function Square(n As Integer) As Integer
    Return n * n
End Function
Print Square(1, 2)
```

#### Fix
Give the function one argument:

```basic
Function Square(n As Integer) As Integer
    Return n * n
End Function
Print Square(3)
```
```output
 9
```

## WB2011 {#wb-2011}

{{diagnostic WB2011}}

#### Cause
A builtin or an overloaded procedure is called with arguments that none of its versions accepts. The `{name}`
placeholder is the name, and `{args}` lists the types of the arguments that the call gives, such as `Integer, Integer`.
A typical case is a builtin that needs text, such as `Left`, which is given a number as its first argument, as the example shows. The error points at the name.

```basic error=WB2011
Dim s As String = Left(1, 2)
Print s
```

#### Fix
Give the function text as its first argument:

```basic
Dim s As String = Left("hello", 2)
Print s
```
```output
he
```

## WB2012 {#wb-2012}

{{diagnostic WB2012}}

#### Cause
Once a parameter is `Optional`, every parameter after it must be `Optional` too. The `{name}` placeholder is the first
parameter that is required and stands after an optional one. The error points at that parameter. The rule of optional
parameters is described in chapter [[procedures]].

```basic error=WB2012
Sub Shout(Optional times As Integer = 2, text As String)
    Print text
End Sub
```

#### Fix
Put the required parameter first, and the optional one after it:

```basic
Sub Shout(text As String, Optional times As Integer = 2)
    Dim i As Integer
    For i = 1 To times
        Print text
    Next
End Sub
Shout "hi", 2
```
```output
hi
hi
```

## WB2013 {#wb-2013}

{{diagnostic WB2013}}

#### Cause
An `Optional` parameter has no default value, or its default is not a constant. The `{name}` placeholder is the
parameter. A default such as a function call is not a constant. A default that names a variable gives [[WB2001]]
instead, because the variable is not in scope where the parameter is declared.

```basic error=WB2013
Sub Show(Optional text As String)
    Print text
End Sub
```

#### Fix
Give the parameter a literal default:

```basic
Sub Show(Optional text As String = "none")
    Print text
End Sub
Show "hello"
```
```output
hello
```

## WB2014 {#wb-2014}

{{diagnostic WB2014}}

#### Cause
The target of a statement must be a variable, an array element or a field. The `{what}` placeholder names the
statement: `Assignment`, `Input`, `Line Input` or `Read`. A call of a `Function` or any other expression is not a
target, and the error points at it.

```basic error=WB2014
Function Area(side As Integer) As Integer
    Return side * side
End Function
Area(2) = 5
```

#### Fix
Read the result of the call into a variable, and assign to the variable:

```basic
Function Area(side As Integer) As Integer
    Return side * side
End Function
Dim result As Integer = Area(2)
Print result
```
```output
 4
```

## WB2015 {#wb-2015}

{{diagnostic WB2015}}

#### Cause
A `ByRef` parameter must receive a variable of exactly the same type. The `{param}` placeholder is the parameter, `{to}`
is its type, and `{from}` is the type of the argument. The argument is copied back into the variable after the call,
so the types must match. The error points at the argument.

```basic error=WB2015
Sub Take(ByRef v As Long)
    v = 1
End Sub
Dim n As Integer
Take n
```

#### Fix
Declare the variable with the type of the parameter:

```basic
Sub Take(ByRef v As Long)
    v = 1
End Sub
Dim n As Long
Take n
Print n
```
```output
 1
```

## WB2016 {#wb-2016}

{{diagnostic WB2016}}

#### Cause
`Static` declares a variable that keeps its value between calls, and it is allowed only inside a `Sub` or a `Function`.
A `Static` at the top level of a module has no procedure to keep a value for. The error points at the keyword.

```basic error=WB2016
Static total As Integer
total = total + 1
Print total
```

#### Fix
Move the declaration into a `Sub`, and call the `Sub` twice:

```basic
Sub Tick()
    Static total As Integer
    total = total + 1
    Print total
End Sub
Tick
Tick
```
```output
 1
 2
```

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

{{diagnostic WB2101}}

#### Cause
A value has a type that does not convert to the type the place needs. The message gives both types. `{from}` is the
type of the value, and `{to}` is the type that the place needs. The check reports this code in these places:

- an argument of a `Sub` or `Function` call, or of a constructor, whose parameter has another type;
- a `Return` value whose type differs from the `As` type of the `Function`;
- a `For` start, end or step value that does not convert to the loop variable;
- an `Optional` parameter whose default value has the wrong type;
- the `Set` accessor of a property whose parameter has another type than the property;
- the target of `Input` or `Read` when it is not a number or a `String`;
- a value that `Print` cannot show, such as an object of a class or a `TYPE` value.

An assignment or an initial value reports [[WB2104]] instead. A number that loses data, such as a `Long` stored in an
`Integer`, reports [[WB2105]].

```basic error=WB2101
' Twice needs a number, and "21" is text
Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Print Twice("21")
```

#### Fix
Pass a number, as in `Twice(21)`. When the number comes as text, for example from `Input`, read it with `Val` and
convert it, as chapter [[input]] shows:

```basic
' Twice takes a number, so the argument is a number
Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Print "twice: " & Twice(21)
```
```output
twice: 42
```

## WB2102 {#wb-2102}

{{diagnostic WB2102}}

#### Cause
An operator does not accept the two types it is given. `{op}` is the operator symbol, and `{left}` and `{right}` are
the types of its operands. `+` joins two `String` values, and the arithmetic operators work on numbers. So a `+` between
a `String` and a number is an error, and so is a `-` between two `String` values. The same message appears for a `Case`
value that the subject cannot be compared with, and for an enum compared with a number.

The `&` operator joins text and numbers, and it converts the numbers for you. Chapter [[operators]] lists the operators
and the types that each one takes.

```basic error=WB2102
Dim total As Integer = 5
Print "Total: " + total
```

#### Fix
Use `&` to join text and a number:

```basic
Dim total As Integer = 5
Print "Total: " & total
```
```output
Total: 5
```

## WB2103 {#wb-2103}

{{diagnostic WB2103}}

#### Cause
A unary operator does not accept the type of its operand. `{op}` is the operator and `{type}` is the type of the
operand. The sign operators `-` and `+` need a number, and `Not` needs a Boolean or an integer type. A `String` takes
neither, so `-name` for a `String` variable is an error. Operators that a class declares with `Operator` are checked
against their declaration instead, see [[enums-operators]].

```basic error=WB2103
Dim name As String = "Ada"
Print -name
```

#### Fix
Negate a number. The value must be a number before the minus sign is applied:

```basic
Dim count As Integer = 3
Print "minus: " & -count
```
```output
minus: -3
```

## WB2104 {#wb-2104}

{{diagnostic WB2104}}

#### Cause
A value is stored in a place of another type. The message gives the type of the value as `{from}` and the type of the
place as `{to}`. This is the code for an assignment, for the initial value of a `Dim`, and for the target
of `Line Input`, which must be a `String`. It also appears when an array literal has an element that does not fit the
element type, and when a `Dim` name with `()` takes an initial value that is not an array of that rank.

Text and numbers never convert by themselves, so assigning a `String` to an `Integer` is this error. Assigning a number
to an enum variable is also this error. Use `CType` for an explicit conversion, as chapter [[enums-operators]] shows.

```basic error=WB2104
Dim count As Integer = "three"
Print count
```

#### Fix
Store a number in the `Integer`:

```basic
Dim count As Integer = 3
Print "count: " & count
```
```output
count: 3
```

## WB2105 {#wb-2105}

{{diagnostic WB2105}}

#### Cause
A value of a wider type is stored in a narrower one, and the value may lose data. The message gives the types, and
`{fn}` names the explicit conversion that says you accept the loss. The conversion functions are `CInt` for an
`Integer`, `CLng` for a `Long`, `CSng` for a `Single` and `CDbl` for a `Double`. The order from narrow to wide is
`Integer`, `Long`, `Single` and `Double`.

Some conversions are allowed without the message. A constant that fits in the narrower type is accepted, and a
`Double` stored in a whole-number type is rounded with the warning [[WB3101]]. A compound assignment such as
`count += big` reports this code when the result does not fit the target. The message is the same for a `Double`
stored in a `Single`.

```basic error=WB2105
Dim big As Long = 5
Dim small As Integer = big
Print small
```

#### Fix
Say that you accept the conversion with `CInt`:

```basic
Dim big As Long = 5
Dim small As Integer = CInt(big)
Print "small: " & small
```
```output
small: 5
```

## WB2106 {#wb-2106}

{{diagnostic WB2106}}

#### Cause
A condition must be a Boolean or a number. `{type}` is the type of the condition that the statement tests. An `If`,
`ElseIf`, `While` or `Do` loop test with a `String` gives this error, because a `String` is neither. Write a comparison
such as `answer = "yes"`, which gives a Boolean. Chapter [[decisions]] describes the conditions.

```basic error=WB2106
Dim answer As String = "yes"
If answer Then Print "confirmed"
```

#### Fix
Compare the text with the value that you expect:

```basic
Dim answer As String = "yes"
If answer = "yes" Then Print "confirmed"
```
```output
confirmed
```

## WB2107 {#wb-2107}

{{diagnostic WB2107}}

#### Cause
A name is followed by parentheses and a subscript, but the name is not an array. `{name}` is the name. A variable that
holds one value, such as an `Integer`, cannot be indexed. The same message comes from `ReDim` and `Erase` when they name
something other than an array. Declare the array with bounds, or with `()` for a dynamic array, as chapter
[[arrays]] shows.

```basic error=WB2107
Dim score As Integer = 10
Print score(1)
```

#### Fix
Declare the name as an array with bounds, and then index it:

```basic
Dim scores(3) As Integer
scores(1) = 10
Print "second: " & scores(1)
```
```output
second: 10
```

## WB2108 {#wb-2108}

{{diagnostic WB2108}}

#### Cause
An array is indexed with a different number of subscripts than its dimensions. `{name}` is the array, `{expected}` is
the number of its dimensions, and `{got}` is the number of subscripts in the expression. Each dimension takes one
subscript, and the subscripts are separated by commas, as in `grid(2, 3)`. Chapter [[arrays]] describes the dimensions.

```basic error=WB2108
Dim grid(3, 3) As Integer
Print grid(1)
```

#### Fix
Give one subscript for each dimension:

```basic
Dim grid(3, 3) As Integer
grid(1, 2) = 7
Print "cell: " & grid(1, 2)
```
```output
cell: 7
```

## WB2109 {#wb-2109}

{{diagnostic WB2109}}

#### Cause
The bounds of an array field in a `TYPE` are part of the size of the `TYPE`, so the compiler needs them when the
program is compiled. `{name}` is the field. A bound must be a constant. A number or a `Const` is accepted, and a
function call such as `Len("abc")` is not, because the compiler does not run functions while it compiles. Chapter
[[user-types]] describes the fields of a
`TYPE`.

```basic error=WB2109
Type Board
    cells(Len("abc")) As Integer
End Type
```

#### Fix
Name the size in a `Const`, and use the constant as the bound:

```basic
Const Size = 8
Type Board
    cells(Size) As Integer
End Type
Dim b As Board
b.cells(3) = 7
Print "cell: " & b.cells(3)
```
```output
cell: 7
```

## WB2110 {#wb-2110}

{{diagnostic WB2110}}

#### Cause
A field is read or written through a `TYPE` value, but the `TYPE` has no field of that name. `{type}` is the name of the
`TYPE`, and `{field}` is the name that the program uses. Names are not case sensitive, so `Y` finds the field `y`. A
different spelling, or a field that was never declared, gives this error. Chapter [[user-types]] shows the fields of a
`TYPE`.

```basic error=WB2110
Type Point
    x As Integer
    y As Integer
End Type
Dim p As Point
p.z = 3
```

#### Fix
Use the fields that the `TYPE` declares:

```basic
Type Point
    x As Integer
    y As Integer
End Type
Dim p As Point
p.x = 3
p.y = 4
Print "point: " & p.x & ", " & p.y
```
```output
point: 3, 4
```

## WB2111 {#wb-2111}

{{diagnostic WB2111}}

#### Cause
A dot follows a value that has no fields and no members. `{type}` is the type of the value before the dot. The dot
works on `TYPE` values, on objects of classes and interfaces, and on the names of modules and enums. After a plain value,
such as a number or a `String`, it has no meaning, so the compiler reports this code.

```basic error=WB2111
Dim count As Integer = 3
Print "size: " & count.Size
```

#### Fix
Use the value itself, or read the member of the object that holds it:

```basic
Dim count As Integer = 3
Print "size: " & count
```
```output
size: 3
```

## WB2112 {#wb-2112}

{{diagnostic WB2112}}

#### Cause
A `Const` declaration, the initial value of a `Static` variable and a constant member of a class need a value that is
known when the program is compiled. A call to a builtin, such as `Millisecs`, has no value at that time. A variable
in the expression is not visible in a `Const` initializer either, and it gives [[WB2001]] instead of this code. Use a
number, or another `Const`, in the expression. The constant rules are in chapter [[variables]].

```basic error=WB2112
' A constant needs a value that is known when the program is compiled; a call to a builtin is not
Const Start = Millisecs()
Print "start: " & Start
```

#### Fix
Give the constant a number:

```basic
Const Start = 100
Print "start: " & Start
```
```output
start: 100
```

## WB2113 {#wb-2113}

{{diagnostic WB2113}}

#### Cause
A constant value does not fit in the type it is given to. `{type}` is that type. A literal is a constant, and so is the
result of folding a constant expression. A literal with the magnitude one past the largest value of its type is accepted
only directly after a minus sign, as chapter [[types]] explains. A `Long` literal such as `3000000000` does not fit in an
`Integer`, so this error comes with the `Integer` type. The constant folding of an overflow in a `Const` gives the same
message.

```basic error=WB2113
Dim i As Integer = 3000000000
Print i
```

#### Fix
Use a `Long` for the larger value:

```basic
Dim i As Long = 3000000000
Print "value: " & i
```
```output
value: 3000000000
```

## WB2114 {#wb-2114}

{{diagnostic WB2114}}

#### Cause
A constant expression divides by zero, so it has no value. The integer division operator `\` is the case that this
entry shows: `10 \ 0` in a `Const` cannot be computed while the program is compiled. At run time the same division
stops the program with runtime error 11, unless a `Try` block catches it, as chapter [[errors]] shows.

```basic error=WB2114
Const Share = 10 \ 0
Print "share: " & Share
```

#### Fix
Divide by a number that is not zero:

```basic
Const Share = 10 \ 2
Print "share: " & Share
```
```output
share: 5
```

## WB2115 {#wb-2115}

{{diagnostic WB2115}}

#### Cause
The variable of a `For` loop must be a numeric variable, such as an `Integer`, a `Long`, a `Single` or a `Double`. A
`String`, a `Boolean` or a `Const` as the loop variable gives this error. A `Next` that names another variable is
reported as [[WB1015]] instead. Chapter [[loops]] describes the loop.

```basic error=WB2115
Dim label As String
For label = 1 To 3
    Print label
Next
```

#### Fix
Declare the loop variable as a number:

```basic
Dim index As Integer
For index = 1 To 3
    Print "pass " & index
Next
```
```output
pass 1
pass 2
pass 3
```

## WB2116 {#wb-2116}

{{diagnostic WB2116}}

#### Cause
A `ReDim` names an array with fixed bounds, such as `Dim f(3) As Integer`. Only a dynamic array, declared with `()`
and no bounds, can be resized. `{name}` is the array. A fixed array keeps its bounds for its whole life. Chapter
[[arrays]] describes both kinds of array.

```basic error=WB2116
Dim f(3) As Integer
ReDim f(5)
```

#### Fix
Declare the array as dynamic, allocate it with `ReDim`, and resize it:

```basic
Dim f() As Integer
ReDim f(3)
ReDim f(5)
Print "upper: " & UBound(f)
```
```output
upper: 5
```

## WB2117 {#wb-2117}

{{diagnostic WB2117}}

#### Cause
A `ReDim` gives an array a different number of dimensions from the one it was declared with. `{name}` is the array,
`{from}` is its number of dimensions, and `{to}` is the number of dimensions in the `ReDim`. The declaration `Dim m(,)`
has two dimensions, so a `ReDim m(3)` with one subscript is an error. Resizing keeps the rank, and only the bounds
change.

```basic error=WB2117
Dim m(,) As Integer
ReDim m(3)
```

#### Fix
Give the `ReDim` one subscript for each dimension:

```basic
Dim m(,) As Integer
ReDim m(3, 3)
m(2, 3) = 7
Print "cell: " & m(2, 3)
```
```output
cell: 7
```

## WB2118 {#wb-2118}

{{diagnostic WB2118}}

#### Cause
A `TYPE` contains itself, either directly or through another `TYPE` or through a fixed array field. The size of such a
`TYPE` would be infinite, because each value would hold another value of the same kind. `{name}` is the `TYPE` at which
the cycle was found. For a structure that links to another item of its own kind, use a `Class`: an object of a class
is a reference, so the field holds only a link. Chapter [[classes]] describes objects.

```basic error=WB2118
Type Node
    Value As Integer
    Child As Node
End Type
```

#### Fix
Declare the structure as a class, so that the field holds a reference to another object:

```basic
Class Node
    Public Value As Integer
    Public Child As Node
End Class
Dim second As New Node()
second.Value = 2
Dim first As New Node()
first.Value = 1
first.Child = second
Print "child: " & first.Child.Value
```
```output
child: 2
```

## WB2119 {#wb-2119}

{{diagnostic WB2119}}

#### Cause
Two imported modules each have a `Public` name of the same spelling, and the program uses the name without a module
name in front of it. The compiler cannot tell which one is meant. `{name}` is the name, and `{modules}` lists the modules
that have it, separated by commas. A `Public` type name in two modules gives the same error. Put the module name in
front of the name, as in `Alpha.Label()`, as chapter [[modules]] shows.

```basic error=WB2119 project="a2-ambiguous" file="main.bas"
Import Alpha
Import Beta
Print Label()
```
```basic project="a2-ambiguous" file="alpha.bas"
Public Function Label() As String
    Return "from alpha"
End Function
```
```basic project="a2-ambiguous" file="beta.bas"
Public Function Label() As String
    Return "from beta"
End Function
```

#### Fix
Qualify each use with the module that it comes from:

```basic project="a2-ambiguous-fix" file="main.bas"
Import Alpha
Import Beta
Print Alpha.Label()
Print Beta.Label()
```
```basic project="a2-ambiguous-fix" file="alpha.bas"
Public Function Label() As String
    Return "from alpha"
End Function
```
```basic project="a2-ambiguous-fix" file="beta.bas"
Public Function Label() As String
    Return "from beta"
End Function
```
```output
from alpha
from beta
```

## WB2120 {#wb-2120}

{{diagnostic WB2120}}

#### Cause
A name is used with a module name in front of it, such as `Helper.Total`, and the module has no `Public` declaration of
that name. `{module}` is the module and `{name}` is the name. The name may be misspelled, or the module may not declare
it at all. When the module does declare the name, but without `Public`, the compiler reports [[WB2121]] instead. A
qualified `TYPE` name that the module does not have gives this code too.

```basic error=WB2120 project="a2-no-member" file="main.bas"
Import Helper
Print Helper.Total
```
```basic project="a2-no-member" file="helper.bas"
Public Dim value As Integer = 7
```

#### Fix
Use the name that the module declares, which is `value`:

```basic project="a2-no-member-fix" file="main.bas"
Import Helper
Print "value: " & Helper.value
```
```basic project="a2-no-member-fix" file="helper.bas"
Public Dim value As Integer = 7
```
```output
value: 7
```

## WB2121 {#wb-2121}

{{diagnostic WB2121}}

#### Cause
A name is declared `Private` in the module that holds it, and another module uses it through the module name. `{name}`
is the name and `{module}` is the module. A name at the top level of a module is `Private` unless it is marked `Public`,
so other modules cannot read it. Chapter [[modules]] describes `Public` and `Private`.

```basic error=WB2121 project="a2-private" file="main.bas"
Import Helper
Print Helper.secret
```
```basic project="a2-private" file="helper.bas"
Private Dim secret As Integer = 42

Public Function Hint() As Integer
    Return secret
End Function
```

#### Fix
Mark the variable `Public`, so that the importing module may read it:

```basic project="a2-private-fix" file="main.bas"
Import Helper
Print "secret: " & Helper.secret
```
```basic project="a2-private-fix" file="helper.bas"
Public Dim secret As Integer = 42
```
```output
secret: 42
```

## WB2122 {#wb-2122}

{{diagnostic WB2122}}

#### Cause
A member is read or called on a value whose type has no member of that name. `{type}` is the type and `{name}` is the
member name. `Err` has only the members `Number` and `Description`, so `{type}` is `Err` here and `{name}` is `Message`.
The text of a caught error comes from `Err.Description`, or from the exception object that a `Catch` clause with a name
receives. Chapter [[errors]] describes `Err` and the exception objects.

```basic error=WB2122
Dim a As Integer = 10
Dim b As Integer = 0
Try
    Print a \ b
Catch
    Print Err.Message
End Try
```

#### Fix
Read `Err.Number` and `Err.Description`, which describe the caught error:

```basic
Dim a As Integer = 10
Dim b As Integer = 0
Try
    Print a \ b
Catch
    Print "caught " & Err.Number & ": " & Err.Description
End Try
```
```output
caught 11: Division by zero
```

## WB2123 {#wb-2123}

{{diagnostic WB2123}}

#### Cause
A member is used from code that its access does not allow. `{name}` is the member, `{access}` is its access, such as
`Private` or `Protected`, and `{type}` is the class or `TYPE` that declares it. A `Private` member is visible only inside
its own class. A `Protected` member is visible also inside the classes that inherit from it. A constructor that is not
`Public` gives this code when `New` is used from outside. Chapter [[classes]] describes access.

```basic error=WB2123
Class Account
    Private balance As Integer
End Class

Dim acc As New Account
Print acc.balance
```

#### Fix
Read or change the value through a `Public` method, as the class does with `Total`:

```basic
Class Account
    Private balance As Integer
    Public Sub Deposit(amount As Integer)
        balance += amount
    End Sub
    Public Function Total() As Integer
        Return balance
    End Function
End Class

Dim acc As New Account
acc.Deposit(40)
Print "total: " & acc.Total()
```
```output
total: 40
```

## WB2124 {#wb-2124}

{{diagnostic WB2124}}

#### Cause
A call matches two or more overloads of the same name equally well, so the compiler cannot choose one. `{name}` is the
name of the procedure and `{count}` is the number of overloads that fit. The compiler prefers the overload whose
parameter types match the arguments exactly. Otherwise it accepts one that needs only widening conversions, such as an
`Integer` passed as a `Double`. When two overloads each need a widening in a different argument, neither is better, and
the call is ambiguous. The example below has that situation, with both arguments `Integer` values.

```basic error=WB2124
Sub Show(a As Integer, b As Double)
    Print "int, double"
End Sub
Sub Show(a As Double, b As Integer)
    Print "double, int"
End Sub
Show 1, 2
```

#### Fix
Pass a `Double` as the second argument. Then only the first overload fits exactly:

```basic
Sub Show(a As Integer, b As Double)
    Print "int, double"
End Sub
Sub Show(a As Double, b As Integer)
    Print "double, int"
End Sub
Show 1, 2.5
```
```output
int, double
```

## WB2125 {#wb-2125}

{{diagnostic WB2125}}

#### Cause
Two procedures have the same name and the same parameter types, so a call could not tell them apart. `{name}` is the
name that is declared twice. Overloads differ in the types of their parameters. The names of the parameters do not
make two overloads different. The error is reported at the second declaration. Chapter [[procedures]] describes
procedures and their parameters.

```basic error=WB2125
Sub Greet(name As String)
    Print "hello " & name
End Sub
Sub Greet(who As String)
    Print "hi " & who
End Sub
```

#### Fix
Give the second procedure a parameter of another type:

```basic
Sub Greet(name As String)
    Print "hello " & name
End Sub
Sub Greet(count As Integer)
    Print "hello " & count & " times"
End Sub
Greet "Ada"
Greet 2
```
```output
hello Ada
hello 2 times
```

## WB2126 {#wb-2126}

{{diagnostic WB2126}}

#### Cause
A named argument, such as `z:=3`, names a parameter that the procedure does not have. `{proc}` is the procedure, and
`{name}` is the name in the call. Names of parameters are matched without regard to case. The same message comes from a
named argument of a builtin function. Check the spelling against the declaration, and see chapter [[procedures]] for
named arguments.

```basic error=WB2126
Function Pick(x As Integer, Optional y As Integer = 2) As Integer
    Return x + y
End Function
Print Pick(1, z:=3)
```

#### Fix
Name a parameter that the procedure declares:

```basic
Function Pick(x As Integer, Optional y As Integer = 2) As Integer
    Return x + y
End Function
Print "pick: " & Pick(1, y:=3)
```
```output
pick: 4
```

## WB2127 {#wb-2127}

{{diagnostic WB2127}}

#### Cause
The same parameter receives two arguments. This happens when a positional argument and a named argument both give the
value of one parameter, or when two named arguments name the same parameter. `{name}` is the parameter. Each parameter
takes one argument, so one of the two must go.

```basic error=WB2127
Function Pick(x As Integer, Optional y As Integer = 2) As Integer
    Return x + y
End Function
Print Pick(1, x:=3)
```

#### Fix
Give each parameter one argument. Here both arguments are named:

```basic
Function Pick(x As Integer, Optional y As Integer = 2) As Integer
    Return x + y
End Function
Print "pick: " & Pick(x:=1, y:=3)
```
```output
pick: 4
```

## WB2128 {#wb-2128}

{{diagnostic WB2128}}

#### Cause
A `ParamArray` parameter must be the last parameter, and it must be a one-dimensional array. The `ParamArray` collects
all the arguments that are left over, so a parameter after it could never receive a value. The error is reported at the
parameter that is wrong. Chapter [[procedures]] describes `ParamArray`.

```basic error=WB2128
Sub AddUp(ParamArray values() As Integer, label As String)
    Print "sum"
End Sub
```

#### Fix
Put the `ParamArray` last, and add up the values in a loop:

```basic
Sub AddUp(label As String, ParamArray values() As Integer)
    Dim total As Integer
    For Each v In values
        total += v
    Next
    Print label & ": " & total
End Sub
AddUp "sum", 4, 5, 6
```
```output
sum: 15
```

## WB2129 {#wb-2129}

{{diagnostic WB2129}}

#### Cause
A `For Each` loop walks an array, or a collection that has a `Count` property and a default `Item` property. `{type}`
is the type of the value after `In`. A `String` has neither, so `For Each` cannot walk its characters. A `Set` has a
`Count` but no way to read an item by its position, so `For Each` cannot walk it either. Chapter [[collections]]
describes the collections.

```basic error=WB2129
Dim word As String = "abc"
For Each ch In word
    Print ch
Next
```

#### Fix
Walk a `List`, which holds its items in the order in which they were added:

```basic
Dim tags As New List(Of String)
tags.Add("red")
tags.Add("green")
For Each tag In tags
    Print tag
Next
```
```output
red
green
```

## WB2130 {#wb-2130}

{{diagnostic WB2130}}

#### Cause
The compiler cannot give an array literal, such as `{1, 2, 3}`, an element type when it has no items, or when its items
have different types. An empty literal `{}` has no items to take a type from. A literal such as `{1, "two"}` has a
number and a `String`, and no single type fits both. Give the array a type with `As` in the declaration, as in
`Dim words() As String = {}`, or give the items one type.

```basic error=WB2130
Dim mixed = {1, "two"}
Print "count: " & UBound(mixed)
```

#### Fix
Give all the items one type:

```basic
Dim words = {"one", "two"}
Print "second: " & words(1)
```
```output
second: two
```

## WB2131 {#wb-2131}

{{diagnostic WB2131}}

#### Cause
The operator `Is` compares two references, which are objects of classes and interfaces, or `Nothing`. `{op}` is the
operator, which is `Is`, `IsNot` or `TypeOf`, and `{type}` is the type of the operand that is not a reference. A number,
a `String`, a Boolean or a `TYPE` value is not an object, so `Is` cannot compare it. Compare such values with `=`.
Chapter [[classes]] describes objects and their references.

```basic error=WB2131
Dim count As Integer = 3
If count Is Nothing Then Print "none"
```

#### Fix
Compare an object with `Nothing`:

```basic
Class Token
End Class
Dim tok As New Token()
If tok Is Nothing Then
    Print "no token"
Else
    Print "has token"
End If
```
```output
has token
```

## WB2132 {#wb-2132}

{{diagnostic WB2132}}

#### Cause
A cast cannot convert the operand to the target type. `{cast}` is the name of the cast, `CType`, `DirectCast` or
`TryCast`. `{from}` is the type of the operand, and `{to}` is the target type. `CType` converts between numbers,
Booleans, enums and classes, but it does not read a number from text. The reading of text is the job of [[Val]], which
gives the number that the text starts with. Chapter [[enums-operators]] describes `CType`.

```basic error=WB2132
Dim text As String = "42"
Print CType(text, Integer)
```

#### Fix
Read the number from the text with `Val`:

```basic
Dim text As String = "42"
Print "value: " & (Val(text) + 1)
```
```output
value: 43
```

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

{{diagnostic WB2201}}

#### Cause
A class inherits from itself, so it has no base class to start from. `{name}` is the class. The same check also finds a
longer loop, such as class `A` inheriting from `B` while `B` inherits from `A`. The compiler reports one loop once, at the
`Inherits` line of one of its classes, and it stops the loop there.

```basic error=WB2201
Class Robot
    Inherits Robot
End Class
```

#### Fix
Inherit from a different class. The base class must be declared as its own class:

```basic
Class Machine
    Public Name As String
End Class
Class Robot
    Inherits Machine
End Class
Dim r As New Robot()
r.Name = "R2"
Print "robot: " & r.Name
```
```output
robot: R2
```

## WB2202 {#wb-2202}

{{diagnostic WB2202}}

#### Cause
An `Inherits` line names something that is not a class. `{name}` is that name. A `TYPE`, an enum, an interface or a
procedure are examples. A class can inherit from a class only, and an interface is taken with `Implements`. The same
message comes from `New` applied to a name that is not a class. Chapter [[inheritance]] describes `Inherits`.

```basic error=WB2202
Type Pt
    X As Integer
End Type
Class Dot
    Inherits Pt
End Class
```

#### Fix
Declare the base as a class:

```basic
Class Point
    Public X As Integer
End Class
Class Dot
    Inherits Point
    Public Label As String
End Class
Dim d As New Dot()
d.X = 4
d.Label = "dot"
Print d.Label & " at " & d.X
```
```output
dot at 4
```

## WB2203 {#wb-2203}

{{diagnostic WB2203}}

#### Cause
An `Implements` line names something that is not an interface. `{name}` is that name. `Implements` takes interfaces only,
and a class is not one, however many members it has. Use `Inherits` to build on a class. Chapter [[interfaces]]
describes interfaces.

```basic error=WB2203
Class Animal
End Class
Class Dog
    Implements Animal
End Class
```

#### Fix
Declare the contract as an interface, and implement it:

```basic
Interface ISpeak
    Function Speak() As String
End Interface
Class Dog
    Implements ISpeak
    Function Speak() As String
        Return "woof"
    End Function
End Class
Dim pet As ISpeak = New Dog()
Print pet.Speak()
```
```output
woof
```

## WB2204 {#wb-2204}

{{diagnostic WB2204}}

#### Cause
A class inherits from a class that is declared `NotInheritable`. `{name}` is the derived class and `{base}` is the base
class. A `NotInheritable` class is final, so no class can extend it. Chapter [[inheritance]] describes the modifiers of
inheritance.

```basic error=WB2204
NotInheritable Class Vault
End Class

Class SafeVault
    Inherits Vault
End Class
```

#### Fix
Remove `NotInheritable` from the base class, and inherit from it:

```basic
Class Vault
End Class
Class SafeVault
    Inherits Vault
    Public Function Status() As String
        Return "locked"
    End Function
End Class
Dim safe As New SafeVault()
Print safe.Status()
```
```output
locked
```

## WB2205 {#wb-2205}

{{diagnostic WB2205}}

#### Cause
`New` is used on a `MustInherit` class. `{name}` is that class. A `MustInherit` class is a pattern for the classes that
inherit from it, and it cannot have objects of its own. Its `MustOverride` members have no code, so a new object would
be incomplete. Create an object of a derived class instead. Chapter [[inheritance]] describes `MustInherit`.

```basic error=WB2205
MustInherit Class Shape
    Public Name As String
End Class
Dim s As New Shape()
Print s.Name
```

#### Fix
Create an object of a class that inherits from `Shape`:

```basic
MustInherit Class Shape
    Public Name As String
End Class
Class Square
    Inherits Shape
End Class
Dim s As New Square()
s.Name = "square"
Print s.Name
```
```output
square
```

## WB2206 {#wb-2206}

{{diagnostic WB2206}}

#### Cause
A class does not provide a member that an interface or a base class requires. `{name}` is the class, `{member}` is the
missing member, and `{owner}` is the interface or the base class that declares it. The check looks for a `Public`
member with the same name and parameters, so a `Private` method with the same name does not count. Chapter
[[interfaces]] describes the members of an interface.

```basic error=WB2206
Interface IPriced
    Function Price() As Integer
    Function Label() As String
End Interface

Class Book
    Implements IPriced
    Function Price() As Integer
        Return 12
    End Function
End Class
```

#### Fix
Add the missing member, with the same parameters and return type as the interface:

```basic
Interface IPriced
    Function Price() As Integer
    Function Label() As String
End Interface

Class Book
    Implements IPriced
    Function Price() As Integer
        Return 12
    End Function
    Function Label() As String
        Return "novel"
    End Function
End Class

Dim item As IPriced = New Book()
Print item.Label() & ": " & item.Price()
```
```output
novel: 12
```

## WB2207 {#wb-2207}

{{diagnostic WB2207}}

#### Cause
A member is marked `Overrides`, but no base class has an `Overridable` member, or a `MustOverride` member, with the same
name and parameters. `{name}` is the member. The keyword `Overrides` promises that the member replaces a member of the
base class, and that promise cannot be kept here. Mark the base member `Overridable`, or remove `Overrides`.

```basic error=WB2207
Class Animal
    Function Noise() As String
        Return "..."
    End Function
End Class

Class Cat
    Inherits Animal
    Overrides Function Noise() As String
        Return "meow"
    End Function
End Class
```

#### Fix
Mark the base member `Overridable`, so that the derived class may replace it:

```basic
Class Animal
    Overridable Sub Speak()
        Print "..."
    End Sub
End Class
Class Cat
    Inherits Animal
    Overrides Sub Speak()
        Print "meow"
    End Sub
End Class
Dim pet As New Cat()
pet.Speak()
```
```output
meow
```

## WB2208 {#wb-2208}

{{diagnostic WB2208}}

#### Cause
A method in a derived class has the name and parameters of an `Overridable` method of its base class, but it does not say
`Overrides`. Without the keyword the method would hide the base method, and the compiler asks for the keyword so that
the replacement is intended. `{name}` is the member, and `{base}` is the base class. Chapter [[inheritance]] describes
overriding.

```basic error=WB2208
Class Animal
    Overridable Function Noise() As String
        Return "..."
    End Function
End Class

Class Cat
    Inherits Animal
    Function Noise() As String
        Return "meow"
    End Function
End Class
```

#### Fix
Write `Overrides` in front of the method:

```basic
Class Animal
    Overridable Function Noise() As String
        Return "..."
    End Function
End Class

Class Cat
    Inherits Animal
    Overrides Function Noise() As String
        Return "meow"
    End Function
End Class

Dim pet As New Cat()
Print pet.Noise()
```
```output
meow
```

## WB2209 {#wb-2209}

{{diagnostic WB2209}}

#### Cause
An instance member is used where no object exists to hold it. `{name}` is the member. Three cases give this code: an
instance member is reached through the class name, as in `Ticket.Label()`; `Me` is used in a `Shared` member; and
`MyBase` is used outside an instance member of a derived class. Create an object with `New` first, and then use its
members. Chapter [[classes]] describes instance and `Shared` members.

```basic error=WB2209
Class Ticket
    Public Number As Integer
    Function Label() As String
        Return "T" & Number
    End Function
End Class

Print Ticket.Label()
```

#### Fix
Create an object, and call the method through it:

```basic
Class Ticket
    Public Number As Integer
    Function Label() As String
        Return "T" & Number
    End Function
End Class

Dim t As New Ticket()
t.Number = 7
Print t.Label()
```
```output
T7
```

## WB2210 {#wb-2210}

{{diagnostic WB2210}}

#### Cause
`MyBase.New` calls the constructor of the base class. It must be the first statement of a constructor, so that the base
class is built before the derived class runs any code. The same message comes from `MyBase.New` in a procedure that is
not a constructor. Chapter [[inheritance]] describes constructors.

```basic error=WB2210
Class Animal
    Sub New(name As String)
    End Sub
End Class

Class Dog
    Inherits Animal
    Sub New()
        Print "starting"
        MyBase.New("rex")
    End Sub
End Class
```

#### Fix
Call `MyBase.New` first, and then do the rest of the work:

```basic
Class Animal
    Sub New(name As String)
        Print "animal " & name
    End Sub
End Class

Class Dog
    Inherits Animal
    Sub New()
        MyBase.New("rex")
        Print "dog created"
    End Sub
    Function Speak() As String
        Return "woof"
    End Function
End Class

Dim d As New Dog()
Print d.Speak()
```
```output
animal rex
dog created
woof
```

## WB2211 {#wb-2211}

{{diagnostic WB2211}}

#### Cause
A derived class has a constructor that does not call `MyBase.New` with arguments, or it has no constructor at all, and
the base class has no constructor without parameters. The compiler must know which base constructor runs first, and it
cannot choose one by itself. `{base}` is the base class. A derived class without any constructor gets this error too,
when its base class has only constructors with parameters.

```basic error=WB2211
Class Animal
    Sub New(name As String)
    End Sub
End Class

Class Dog
    Inherits Animal
    Sub New()
        Print "dog"
    End Sub
End Class
```

#### Fix
Call the base constructor with its argument as the first statement:

```basic
Class Animal
    Sub New(name As String)
        Print "animal " & name
    End Sub
End Class

Class Dog
    Inherits Animal
    Sub New()
        MyBase.New("rex")
        Print "dog created"
    End Sub
    Function Speak() As String
        Return "woof"
    End Function
End Class

Dim d As New Dog()
Print d.Speak()
```
```output
animal rex
dog created
woof
```

## WB2212 {#wb-2212}

{{diagnostic WB2212}}

#### Cause
An `Operator` must take at least one parameter of the type that declares it, which is a class or a `TYPE`. `{op}` is the
operator symbol and `{type}` is the declaring type. An operator for two `Integer` values would change the arithmetic of
every program, so the compiler refuses it inside a class. Chapter [[enums-operators]] describes operators.

```basic error=WB2212
Class Money
    Public Cents As Integer
    Public Operator +(a As Integer, b As Integer) As Integer
        Return a + b
    End Operator
End Class
```

#### Fix
Take the declaring type as a parameter, and return an object of that type:

```basic
Class Money
    Public Cents As Integer
    Sub New(c As Integer)
        Cents = c
    End Sub
    Public Operator +(a As Money, b As Money) As Money
        Return New Money(a.Cents + b.Cents)
    End Operator
    Function Show() As String
        Return "$" & Cents
    End Function
End Class

Dim wallet As New Money(250)
Dim coin As New Money(75)
Dim total As Money = wallet + coin
Print "total " & total.Show()
```
```output
total $325
```

## WB2213 {#wb-2213}

{{diagnostic WB2213}}

#### Cause
An operator has the wrong number of parameters. `{op}` is the operator, and `{expected}` is the number it needs. A binary
operator such as `*` takes two parameters. The operators `+` and `-` take one parameter when they are unary, and two
when they are binary. The operator `Not` takes one parameter. Chapter [[enums-operators]] describes the forms.

```basic error=WB2213
Class Money
    Public Cents As Integer
    Public Operator *(a As Money) As Money
        Return a
    End Operator
End Class
```

#### Fix
Give the binary operator its two parameters, a `Money` and a number:

```basic
Class Money
    Public Cents As Integer
    Sub New(c As Integer)
        Cents = c
    End Sub
    Public Operator *(a As Money, k As Integer) As Money
        Return New Money(a.Cents * k)
    End Operator
    Function Show() As String
        Return "$" & Cents
    End Function
End Class

Dim price As New Money(25)
Dim triple As Money = price * 3
Print "three: " & triple.Show()
```
```output
three: $75
```

## WB2214 {#wb-2214}

{{diagnostic WB2214}}

#### Cause
A modifier is written on a member that does not allow it. `{modifier}` is the modifier, and `{what}` names the kind of
member. Examples are `Overridable` on a member of a `TYPE`, which cannot inherit, `Shared` on a constructor, and
`ReadOnly` on a method. Other cases are `MustOverride` in a class that is not `MustInherit`, and `Default` on a property
without parameters. Chapter [[classes]] lists the modifiers and where each one may stand.

```basic error=WB2214
Type Vec
    X As Double
    Overridable Function Doubled() As Double
        Return X * 2
    End Function
End Type
```

#### Fix
Remove the modifier. A `TYPE` has no inheritance, so the member needs no `Overridable`:

```basic
Type Vec
    X As Double
    Function Doubled() As Double
        Return X * 2
    End Function
End Type
Dim v As Vec
v.X = 4
Print "doubled: " & v.Doubled()
```
```output
doubled: 8
```

## WB2215 {#wb-2215}

{{diagnostic WB2215}}

#### Cause
An enum member has a value that is not an `Integer` constant. `{name}` is the member. A value such as `1.5` or `"g"` is
not accepted. A member without a value takes the value of the member before it plus 1, and the first member is 0 if it
has no value. Chapter [[enums-operators]] describes enums.

```basic error=WB2215
Enum Grade
    Low = 1.5
    High
End Enum
```

#### Fix
Give the member a whole number:

```basic
Enum Grade
    Low = 1
    High
End Enum
Print "high: " & CInt(Grade.High)
```
```output
high: 2
```

## WB2216 {#wb-2216}

{{diagnostic WB2216}}

#### Cause
A property with a `Set` accessor needs a `Get` accessor as well, because the property must be readable. `{name}` is the
property. The same message comes from an auto-property, which has no accessors of its own, when it is given parameters.
Chapter [[classes]] describes properties.

```basic error=WB2216
Class Counter
    Private count As Integer
    Property Size As Integer
        Set(value As Integer)
            count = value
        End Set
    End Property
End Class
```

#### Fix
Add the `Get` accessor that returns the value:

```basic
Class Counter
    Private count As Integer
    Property Size As Integer
        Get
            Return count
        End Get
        Set(value As Integer)
            count = value
        End Set
    End Property
End Class
Dim c As New Counter()
c.Size = 5
Print "size: " & c.Size
```
```output
size: 5
```

## WB2217 {#wb-2217}

{{diagnostic WB2217}}

#### Cause
A lambda parameter has no `As` type, and the lambda has no target that gives one. `{name}` is the parameter. A lambda takes
the types of its parameters from an `As` on the parameter or from the function type that the lambda is assigned to. When
neither gives a type, the compiler cannot infer it. Chapter [[lambdas]] describes lambdas and their targets.

```basic error=WB2217
Dim twice = Function(n) n * 2
```

#### Fix
Declare the variable with a function type, and let the lambda take its parameter type from it:

```basic
Dim twice As Function(Integer) As Integer = Function(n) n * 2
Print "double: " & twice(21)
```
```output
double: 42
```

## WB2218 {#wb-2218}

{{diagnostic WB2218}}

#### Cause
A lambda uses a parameter that its procedure receives `ByRef`. `{name}` is the parameter. A `ByRef` parameter refers to the
caller's variable, and the lambda may run after the procedure has returned. The reference would then be gone, so the
compiler does not let a lambda capture it. Chapter [[lambdas]] describes captured values.

```basic error=WB2218
Sub Count(ByRef total As Integer)
    Dim bump As Sub() = Sub() total += 1
    bump()
End Sub

Dim n As Integer
Count(n)
```

#### Fix
Copy the value into a local variable, let the lambda change the copy, and store the result back:

```basic
Sub Count(ByRef total As Integer)
    Dim current As Integer = total
    Dim bump As Sub() = Sub() current += 1
    bump()
    total = current
End Sub

Dim n As Integer
Count(n)
Print "n: " & n
```
```output
n: 1
```

## WB2219 {#wb-2219}

{{diagnostic WB2219}}

#### Cause
A generic class or a generic type is used with a different number of type arguments from the number it declares.
`{name}` is the name, `{expected}` is the number of type arguments it needs, and `{got}` is the number that the program
gives. A generic class named without any arguments has `{got}` set to 0, because a class template is not a type. A type
that is not generic, given type arguments, gets an `{expected}` of 0. Chapter [[generics]] describes generic classes.

```basic error=WB2219
Class Box(Of T)
    Public Content As T
End Class

Dim b As Box
```

#### Fix
Give the class its type argument:

```basic
Class Box(Of T)
    Public Content As T
End Class

Dim b As New Box(Of Integer)
b.Content = 42
Print "box: " & b.Content
```
```output
box: 42
```

## WB2220 {#wb-2220}

{{diagnostic WB2220}}

#### Cause
The compiler cannot work out a type argument of a generic procedure from the arguments of a call. `{name}` is the type
parameter and `{proc}` is the procedure. A type parameter is found from a parameter whose type uses it, such as `T` or
`Box(Of T)`. If no argument gives a candidate, the type argument must be written after the name. Chapter [[generics]]
describes the inference rules.

```basic error=WB2220
Class Box(Of T)
    Public Content As T
    Sub New(v As T)
        Content = v
    End Sub
End Class

Function Describe(Of T)(b As Box(Of T)) As String
    Return "box holds " & b.Content
End Function

Dim tag As New Box(Of String)("open")
Print Describe(tag)
```

#### Fix
Write the type argument after the name of the procedure:

```basic
Class Box(Of T)
    Public Content As T
    Sub New(v As T)
        Content = v
    End Sub
End Class

Function Describe(Of T)(b As Box(Of T)) As String
    Return "box holds " & b.Content
End Function

Dim tag As New Box(Of String)("open")
Print Describe(Of String)(tag)
```
```output
box holds open
```

## WB2221 {#wb-2221}

{{diagnostic WB2221}}

#### Cause
`MyBase` calls a member of the base class that is declared `MustOverride`. `{name}` is the member. A `MustOverride` member
has no body, so there is no code for `MyBase` to call. The derived class must write its own code for the member.
Chapter [[inheritance]] describes `MustOverride`.

```basic error=WB2221
MustInherit Class Shape
    MustOverride Function Area() As Double
End Class

Class Square
    Inherits Shape
    Public Side As Double = 3
    Public Overrides Function Area() As Double
        Return MyBase.Area() * 2
    End Function
End Class
```

#### Fix
Compute the area from the fields of the derived class, without `MyBase`:

```basic
MustInherit Class Shape
    MustOverride Function Area() As Double
End Class

Class Square
    Inherits Shape
    Public Side As Double = 3
    Public Overrides Function Area() As Double
        Return Side * Side
    End Function
End Class

Dim s As New Square()
Print "area: " & s.Area()
```
```output
area: 9
```

## WB2222 {#wb-2222}

{{diagnostic WB2222}}

A type argument must meet the constraint declared for its type parameter. In this example `T As Class` requires
a class instance. An integer fails the constraint at the call.

```basic error=WB2222
Function Identity(Of T As Class)(item As T) As T
    Return item
End Function
Print Identity(1)
```

Pass an instance of a matching class or declare a type parameter that accepts the intended values.

## WB2301 {#wb-2301}

{{diagnostic WB2301}}

#### Cause
A generic class or function is checked once for each list of type arguments that the program uses. Each of these
instances is checked with the real types. When an instance has an error that appears only with those types, the
compiler reports it as WB2301 at the place where the generic was used, and the message names the instance.

The placeholders mean:

- `{instance}` is the name of the instance, such as `Half(Of String)`.
- `{message}` is the message that the same error gives in an ordinary procedure that uses those types.

The next program calls a generic function with a `String`. The division is legal for an `Integer`, but a `String` has
no `\` operator:

```basic error=WB2301
Function Half(Of T)(v As T) As T
    Return v \ 2
End Function

Print "half: " & Half("ten")
```

#### Fix
Call the function with a type that supports the operation, or change the body so that it works for every type that
you use. Here the function gets a number:

```basic
Function Half(Of T)(v As T) As T
    Return v \ 2
End Function

Print "half: " & Half(20)
```
```output
half: 10
```

The rules of generic procedures are in chapter [[generics]].

## WB2401 {#wb-2401}

{{diagnostic WB2401}}

#### Cause
A `Throw` statement with a value, and a `Catch` clause with a type, must name an exception. An exception is an object
of the class `Exception` or of a class that inherits from it. The compiler reports WB2401 when the type does not
inherit from `Exception`. The placeholder `{name}` is the type that the program used.

A class that is not declared with `Inherits Exception` is an ordinary class. The next program throws an object of
such a class:

```basic error=WB2401
Class Oops
    Public Note As String
End Class

Throw New Oops()
```

#### Fix
Make the class an exception. Write `Inherits Exception` in the class, and call `MyBase.New` with the message in its
`Sub New`. Then the `Throw` statement and the `Catch` clause accept the class:

```basic
Class Oops
    Inherits Exception
    Sub New(text As String)
        MyBase.New(text)
    End Sub
End Class

Try
    Throw New Oops("the note")
Catch e As Oops
    Print "caught: " & e.Message
End Try
```
```output
caught: the note
```

The chapter [[exceptions]] describes your own exception classes.

## WB2402 {#wb-2402}

{{diagnostic WB2402}}

#### Cause
A `Throw` with no expression rethrows the exception that a `Catch` clause is handling. It is allowed only inside a
`Catch` block of the same procedure. Outside one, nothing is there to rethrow, and the compiler reports WB2402. A
`Catch` block of an outer procedure does not count either.

```basic error=WB2402
Print "start"
Throw
```

#### Fix
Throw an exception with a value. A `Throw` with `New` creates the exception, and a `Catch` clause receives it:

```basic
Try
    Print "start"
    Throw New Exception("stopped")
Catch e As Exception
    Print "caught: " & e.Message
End Try
```
```output
start
caught: stopped
```

A bare `Throw` is useful inside a `Catch` block when that block should pass the exception on to an outer handler, as
chapter [[exceptions]] shows.

## WB2403 {#wb-2403}

{{diagnostic WB2403}}

#### Cause
A `GoTo` statement may jump only inside one part of a `Try` statement. The parts are the `Try` block, each `Catch`
block, the `Finally` block and the code outside the `Try` statement. The compiler reports WB2403 when the label stands
in another part than the `GoTo`. The jump then goes into a `Try` part from outside it, out of a `Try` part, or from one
`Catch` block to another part.

The check runs only in a program that has a `Try` statement or a `Throw` statement in code that you wrote. A program
without them accepts the same jump. The next program jumps from outside the `Try` block to a label inside it:

```basic error=WB2403
Dim n As Integer
If n = 0 Then GoTo Inside
Try
Inside:
    n += 1
    Print "pass " & n
Catch e As Exception
    Print "caught"
End Try
```

#### Fix
Place the label outside the `Try` statement, and jump to it from the same part of the program. A `GoTo` may also stay
within one `Try` block, but a loop or an `Exit` is usually clearer. Here the label is before the `Try` statement, and
the jump goes backward until `n` reaches 3:

```basic
Dim n As Integer
' The label stands outside the Try block, so the jump stays in one part
Start:
n += 1
If n < 3 Then GoTo Start
Try
    Print "pass " & n
Catch e As Exception
    Print "caught"
End Try
```
```output
pass 3
```

The rules of jumps are in chapter [[control-flow]], and the entry for [[GoTo]] describes the statement.

## WB2404 {#wb-2404}

{{diagnostic WB2404}}

#### Cause
A `Finally` block runs on every way out of its `Try` statement, so it may not leave the procedure or the loop that
contains it. The compiler reports WB2404 for each statement of the `Finally` block that would leave it. The placeholder
`{stmt}` names that statement:

- `Return` is reported as `Return`.
- `Exit` and `Continue` are reported with the kind of block that they name, such as `Exit For`, `Exit Try`,
  `Exit Sub` or `Continue Do`.

An `Exit` or a `Continue` that names a loop which starts inside the `Finally` block is allowed, because it does not
leave the block. The next function returns a value from its `Finally` block:

```basic error=WB2404
Function Value() As Integer
    Try
        Return 1
    Finally
        Return 2
    End Try
End Function
```

#### Fix
Move the clean-up out of the `Finally` block, and keep the value in a variable that you return after `End Try`. The
`Finally` block then only does the clean-up:

```basic
Function Value() As Integer
    Dim answer As Integer
    Try
        answer = 1
    Finally
        Print "cleanup"
    End Try
    Return answer
End Function

Print Value()
```
```output
cleanup
 1
```

The `Print` statement shows the number with a space in front, as every number that you print directly does.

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

## WB2501 {#wb-2501}

{{diagnostic WB2501}}

#### Cause
Some 3D builtins take a word in a string, and the string literal in the call is not one of their words. The check
covers the light kind of [[CreateLight]], the body kind and the body shape of [[AddBody]], and the texture slot of
[[EntityTexture]]. Upper and lower case do not matter, so `"Point"` is fine. The placeholder `{value}` is the
string, `{what}` names what it should be, and `{choices}` lists the allowed words.

```basic error=WB2501 title="A light kind that does not exist"
' Mistake: there is no light kind "lamp"
Dim lamp As Integer = CreateLight("lamp")
```

#### Fix
Use one of the listed words:

```basic
' Fixed: a bulb is the light kind "point"
Dim lamp As Integer = CreateLight("point")
Print "light " & lamp
```
```output
light 1
```

The compiler checks only a string literal that is written in the call. A word in a variable, or a word that a class
such as [[Light]] passes on, is checked when the program runs, and a wrong one raises runtime error [[rt5]]. The
chapters [[3d-scenes]] and [[physics]] list the words of each builtin.

## WB2601 {#wb-2601}

{{diagnostic WB2601}}

#### Cause
`Thread` must be followed by a call of a Function or a Sub that is declared at the top level of the module. The checker
reports the call when it is a method, such as `b.Bump()`, or when the procedure has a `ByRef` parameter. The error points
at the `Thread` word. Chapter [[threads]] describes the thread statement.

```basic error=WB2601 title="A thread call with a ByRef parameter"
Sub Bump(ByRef n As Integer)
    n += 1
End Sub
Dim v As Integer
Dim t = Thread Bump(v)
```

#### Fix
Pass the value, and return the new value as the result:

```basic title="Return the value instead of changing it"
Function Bumped(n As Integer) As Integer
    Return n + 1
End Function
Dim t = Thread Bumped(4)
Print "bumped " & t.Result
```
```output
bumped 5
```

## WB2602 {#wb-2602}

{{diagnostic WB2602}}

#### Cause
A procedure that a thread runs, directly or through the procedures it calls, writes a module-level variable, a `Shared`
field or a `Static` variable. The placeholder `{proc}` names the procedure that makes the write, and `{name}` names the
variable. Each thread has its own copy of every variable, so the write would change only the copy and would be lost.
The error points at the `Thread` word, and a related note points at the write. Assigning a field of an object that a
module-level variable holds, such as `gh.X = n`, is also WB2602. So is a call of a method that changes such an object, such as `seen.Add(n)` on a module-level list. The compiler follows only a direct chain of names; an alias such as `Dim x = seen` is not followed. Chapter [[threads]] explains the fix in its section on the most common mistake.

```basic error=WB2602 title="A thread that writes a module-level variable"
Dim Counter As Integer
Function Store(n As Integer) As Integer
    Counter = n
    Return n
End Function
Dim t = Thread Store(3)
```

#### Fix
Return the value, and let the main program store it:

```basic title="Store the result in the main program"
Function Store(n As Integer) As Integer
    Return n
End Function
Dim counter As Integer
Dim t = Thread Store(3)
counter = t.Result
Print "counter " & counter
```
```output
counter 3
```

## WB2603 {#wb-2603}

{{diagnostic WB2603}}

#### Cause
A procedure that a thread runs uses a builtin that only the main program may use. The placeholder `{proc}` names the
procedure and `{builtin}` names the builtin. The main-only builtins are the drawing, sound, input, window, file, network
and host builtins, and `Sleep`, `Timer`, `Cls`, `Locate`, `Color`, `Width`, `Input`, `InKey` and `End`. `Read` and
`Restore` are main-only too. `Print` is allowed in a thread.

```basic error=WB2603 title="Cls in a thread"
Function Draw(n As Integer) As Integer
    Cls
    Return n
End Function
Dim d = Thread Draw(3)
```

#### Fix
Keep the thread to computing, and return the values. Use the main-only builtins in the main program:

```basic title="Compute in the thread and print in the main program"
Function Triple(n As Integer) As Integer
    Return n * 3
End Function
Dim d = Thread Triple(3)
Print "tripled " & d.Result
```
```output
tripled 9
```

## WB2604 {#wb-2604}

{{diagnostic WB2604}}

#### Cause
A procedure that a thread runs starts another thread with `Thread`. Only the main program starts threads. The error points
at the `Thread` word of the call that starts the second thread, and a related note points at the call of the first
thread.

```basic error=WB2604 title="A thread that starts a thread"
Function Pure(n As Integer) As Integer
    Return n + 1
End Function
Function Nested(n As Integer) As Integer
    Dim t = Thread Pure(n)
    Return t.Result
End Function
Dim outer = Thread Nested(4)
```

#### Fix
Start both threads in the main program:

```basic title="Start the thread in the main program"
Function Pure(n As Integer) As Integer
    Return n + 1
End Function
Dim inner = Thread Pure(4)
Print "inner " & inner.Result
```
```output
inner 5
```

## WB2605 {#wb-2605}

{{diagnostic WB2605}}

#### Cause
A value of a type that contains a function type cannot be copied to a thread or back from one. The placeholder `{type}`
names the type. The rule covers the parameters and the result of a thread procedure, and the global variables that it
reads. A function value cannot be copied, so the compiler stops the program before it runs.

```basic error=WB2605 title="A function value passed to a thread"
Function Plus1(f As Function(Integer) As Integer) As Integer
    Return f(1)
End Function
Dim t = Thread Plus1(Function(k) k)
```

#### Fix
Call the function in the main program, and pass the thread only the numbers:

```basic title="Pass the number, not the function"
Function Plus1(n As Integer) As Integer
    Return n + 1
End Function
Dim t = Thread Plus1(1)
Print "plus one " & t.Result
```
```output
plus one 2
```

## WB2606 {#wb-2606}

{{diagnostic WB2606}}

#### Cause
The body of a `Parallel For` loop leaves the loop with `Exit For`, `Return`, `GoTo` or `End`, or it contains a lambda.
The placeholder `{stmt}` names the statement. The chunks of the loop run at the same time, so one chunk cannot stop the
others. The error points at the statement in the body.

```basic error=WB2606 title="Exit For inside a Parallel For"
Dim i As Integer
Parallel For i = 0 To 9
    If i = 5 Then Exit For
Next
```

#### Fix
Let every pass run, and store the value of each pass in an element of an array:

```basic title="Run every pass and store its value"
Dim seen(9) As Integer
Dim i As Integer
Parallel For i = 0 To 9
    seen(i) = i * 2
Next
Print "last " & seen(9)
```
```output
last 18
```

## WB2607 {#wb-2607}

{{diagnostic WB2607}}

#### Cause
The body of a `Parallel For` loop writes a place that is not allowed. The allowed places are a variable that the body
declares, the loop variable of an inner `For` loop, a reduction such as `s += e`, and an element `a(v, ...)` whose first
index is the loop variable. The placeholder `{name}` names the place. A plain module-level variable, a field, a `Shared`
member and a whole array are not allowed. The error points at the write, and a related note points at the `Parallel` word.

The same code is also reported for three other cases. A call of a method that changes an object declared outside the
body, such as `results.Add(i * i)`, is reported at the call. A reduction of an integer variable by a fraction, such as
`isum -= 0.5`, is reported at the reduction. A call of a procedure that reads the loop variable, an inner `For` variable
or a reduction variable is reported at the owning place. Chapter [[threads]] lists these rules with fixes.

```basic error=WB2607 title="A plain variable written in a Parallel For"
Dim g As Integer
Dim i As Integer
Parallel For i = 0 To 9
    g = i
Next
```

#### Fix
Write the result as a reduction, which every chunk may update:

```basic title="Add up in a reduction"
Dim total As Integer
Dim i As Integer
Parallel For i = 0 To 9
    total += i
Next
Print "total " & total
```
```output
total 45
```

## WB2608 {#wb-2608}

{{diagnostic WB2608}}

#### Cause
The loop variable of a `Parallel For` loop is not an `Integer` or a `Long`. A `Double`, a `Single` or a `String` is not
allowed. The error points at the `Parallel` word.

```basic error=WB2608 title="A Double loop variable"
Dim d As Double
Dim count As Integer
Parallel For d = 0 To 9
    count += 1
Next
```

#### Fix
Use an `Integer` loop variable. The `Step` of the loop may be any value:

```basic title="An Integer loop variable"
Dim i As Integer
Dim count As Integer
Parallel For i = 0 To 9
    count += 1
Next
Print "count " & count
```
```output
count 10
```

## WB2609 {#wb-2609}

{{diagnostic WB2609}}

#### Cause
A written array is used in a `Parallel For` body in a way that is not allowed. The placeholder `{arr}` names the array, and
`{var}` names the loop variable. The array may appear only as `{arr}({var}, ...)`. Reading or writing it with another
first index, such as `a(i - 1)`, passing it on, or using it as a whole is an error.

```basic error=WB2609 title="A written array read with another index"
Dim a(9) As Integer
Dim i As Integer
Parallel For i = 1 To 9
    a(i) = a(i - 1)
Next
```

#### Fix
Compute each element from the loop variable only:

```basic title="Each element from its own index"
Dim a(9) As Integer
Dim i As Integer
Parallel For i = 0 To 9
    a(i) = i * i
Next
Print "a(9) " & a(9)
```
```output
a(9) 81
```

## WB2610 {#wb-2610}

{{diagnostic WB2610}}

#### Cause
`Tool` must come before a module-level `Sub`, because only a Sub can be a Tool Sub. A `Tool Function`, and a `Tool` inside a class, are reported. The error points at the `Tool` word.

```basic error=WB2610 title="A Tool Function"
Tool Function Bad() As Integer
    Return 1
End Function
```

#### Fix
Write a Sub. The model gets no return value from a tool.

```basic no-run title="A Tool Sub"
' Opens a door or a box.
Tool Sub Open(target As String)
    Print "open " & target
End Sub
```

## WB2611 {#wb-2611}

{{diagnostic WB2611}}

#### Cause
A parameter of a Tool Sub has a type that the model cannot fill. The placeholders name the Tool Sub `{name}`, the parameter `{param}` and its type `{type}`. The allowed types are String, Boolean, Byte, SByte, Short, UShort, Integer, Long, Single, Double and Enum. Arrays, objects, `ByRef`, `ParamArray` and generic types are not allowed. The error points at the parameter.

```basic error=WB2611 title="An array parameter"
Tool Sub Store(items() As Integer)
End Sub
```

#### Fix
Give each item its own parameter of an allowed type:

```basic no-run title="One value per parameter"
' Stores one item.
Tool Sub Store(item As String, count As Integer)
    Print item & " " & count
End Sub
```

## WB2612 {#wb-2612}

{{diagnostic WB2612}}

#### Cause
A name in the tool list of [[Understand]] or [[StartUnderstand]] is not a Tool Sub. It may be a Function or a Sub without `Tool`. The placeholder `{name}` names it, and the error points at the name.

```basic error=WB2612 title="A Function in the tool list"
Function Plain() As Integer
    Return 1
End Function
Dim u As Understanding
u = Understand("take the lamp", Plain)
```

#### Fix
Name only Tool Subs:

```basic no-run title="A Tool Sub in the tool list"
' Takes an item.
Tool Sub Take(item As String)
    Print "take " & item
End Sub
Dim u As Understanding
u = Understand("take the lamp", Take)
```

## WB2613 {#wb-2613}

{{diagnostic WB2613}}

#### Cause
[[Understand]] or [[StartUnderstand]] is called without tool names, and the program declares no Tool Sub. There is nothing for the model to choose. The error points at the call.

```basic error=WB2613 title="Understand without any Tool Sub"
Dim u As Understanding
u = Understand("take the lamp")
```

#### Fix
Declare the tools that the call should choose from:

```basic no-run title="A program with a Tool Sub"
' Takes an item.
Tool Sub Take(item As String)
    Print "take " & item
End Sub
Dim u As Understanding
u = Understand("take the lamp")
```

## WB2614 {#wb-2614}

{{diagnostic WB2614}}

#### Cause
The type that [[Extract]] or [[StartExtract]] gets must be a record Type whose fields are String, Boolean, numbers or Enum values. The type of a [[Job]] must be an [[Understanding]], a [[Transcript]], a [[Scene]], a record Type or `Single()`, so `Job(Of Integer)` is reported too. The error points at the call or the declaration.

```basic error=WB2614 title="Extract into an Integer"
Dim n As Integer
Dim ok As Boolean = Extract("two oranges", n)
```

#### Fix
Extract into a record Type:

```basic no-run title="Extract into a record"
Type Order
    Item As String
    Count As Integer
End Type
Dim o As Order
Dim ok As Boolean = Extract("two oranges", o)
```

## WB2615 {#wb-2615}

{{diagnostic WB2615}}

#### Cause
A range line of a Tool Sub description (`' name [lo To hi]: text`) is wrong. The parameter is not a number, or its lower bound is above its upper bound. The placeholder `{param}` names the parameter, and the error points at it.

```basic error=WB2615 title="A reversed range"
' speed [9 To 1]: a range with the lower bound above the upper one
Tool Sub Speed(speed As Integer)
End Sub
```

#### Fix
Write the lower bound first:

```basic no-run title="A range in order"
' speed [1 To 9]: the speed the speaker names
Tool Sub Speed(speed As Integer)
    Print "speed " & speed
End Sub
```

## WB2616 {#wb-2616}

{{diagnostic WB2616}}

#### Cause
Two Tool Subs have the same name, whatever the capitals. The model could not tell them apart. The placeholder `{name}` gives the name, and the error points at the second declaration.

```basic error=WB2616 title="Two tools with one name"
Tool Sub Twice(a As String)
End Sub
Tool Sub TWICE(a As Integer)
End Sub
```

#### Fix
Give each tool its own name:

```basic no-run title="Distinct names"
' Repeats a word.
Tool Sub Echo(word As String)
    Print word & word
End Sub
' Doubles a number.
Tool Sub Twice(a As Integer)
    Print a * 2
End Sub
```

## WB2617 {#wb-2617}

{{diagnostic WB2617}}

#### Cause
A tool list of [[Understand]] or [[StartUnderstand]] holds something other than a plain name, such as a call like `Chr(65)` or a parenthesised name. The placeholder `{name}` names the item, and the error points at it.

```basic error=WB2617 title="A call in the tool list"
' Takes an item.
Tool Sub Take(item As String)
End Sub
Dim u As Understanding
u = Understand("take the lamp", Take, Chr(65))
```

#### Fix
List the Tool Subs by name only:

```basic no-run title="Names only"
' Takes an item.
Tool Sub Take(item As String)
    Print "take " & item
End Sub
Dim u As Understanding
u = Understand("take the lamp", Take)
```

## WB2618 {#wb-2618}

{{diagnostic WB2618}}

#### Cause
A trigger word of [[When]] is not a String literal of 1 to 40 characters, or the list holds more than 24 words. The placeholder `{n}` gives the position of the word in the list, and the error points at the word.

```basic error=WB2618 title="An empty trigger word"
' Takes an item.
Tool Sub Take(item As String) When "take", ""
End Sub
```

#### Fix
Use plain words or phrases, as the player writes them:

```basic no-run title="Trigger words of the right size"
' Takes an item. Also: grab, pick up.
Tool Sub Take(item As String) When "take", "grab", "pick up"
    Print "take " & item
End Sub
```

## WB2619 {#wb-2619}

{{diagnostic WB2619}}

#### Cause
`When` follows a Sub that is not a Tool Sub. Trigger words belong to tools only. The error points at the `When` word.

```basic error=WB2619 title="When on a plain Sub"
' Looks at something.
Sub Look(target As String) When "look"
End Sub
```

#### Fix
Declare the Sub as `Tool Sub`:

```basic no-run title="A Tool Sub with trigger words"
' Looks at something. Also: look, see.
Tool Sub Look(target As String) When "look", "see"
    Print "look " & target
End Sub
```

## WB3001 {#wb-3001}

{{diagnostic WB3001}}

#### Cause
This is a warning. The program still compiles and runs, but the variable does nothing. The compiler reports WB3001 for a
variable that is declared and that no statement reads or assigns. The placeholder `{name}` is the name of the variable,
as it was declared. Variables of an imported module that are declared `Public` are exempt, because other modules may
use them.

A variable that the program assigns but never reads does not get this warning, because an assignment counts as a use.
The next program declares `unused` and never touches it:

```basic error=WB3001
Dim unused As Integer
Dim total As Integer
total = 5
Print total
```

#### Fix
Delete the declaration of the variable that the program does not need. The variable `total` stays:

```basic
Dim total As Integer
total = 5
Print total
```
```output
 5
```

If the variable is meant for later, use it, or remove it until it is needed.

## WB3002 {#wb-3002}

{{diagnostic WB3002}}

#### Cause
This is a warning. The statement can never run, so the compiler reports it. A statement that follows `End`, `GoTo`,
`Exit`, `Continue`, `Return` or `Throw` cannot run until the next label. The compiler reports the first statement that
does run in each such stretch, and only once. The checker ignores statements that do not run code, such as `Const`,
`Option` and `DATA` lines, and the declarations of procedures, classes and types.

The next program has a statement after `End`:

```basic error=WB3002
Print "start"
End
Print "never printed"
```

#### Fix
Delete the statement, or move it in front of the `End` statement if the program should run it:

```basic
Print "start"
Print "finished"
End
```
```output
start
finished
```

The rules of unreachable code are in chapter [[control-flow]].

## WB3003 {#wb-3003}

{{diagnostic WB3003}}

#### Cause
This is a warning. The program still compiles and runs. The compiler reports WB3003 when the body of a `Function` never gives it a value. The placeholder
`{name}` is the name of the function.

The check is less strict than the message suggests. It warns only when the body does not set the result anywhere, which
means that no `Return` with a value and no assignment to the function name appear in the body. A body that does return a
value on some paths and not on others gets no warning from this check. A body whose last statement is `End`, `GoTo` or
`Throw` is also exempt.

The next function prints a value but does not return it:

```basic error=WB3003
Function Half(n As Integer) As Integer
    Print n \ 2
End Function

Print Half(10)
```

#### Fix
Return the value with `Return`:

```basic
Function Half(n As Integer) As Integer
    Return n \ 2
End Function

Print Half(10)
```
```output
 5
```

The chapter [[procedures]] describes the result of a `Function`.

## WB3101 {#wb-3101}

{{diagnostic WB3101}}

#### Cause
This is a warning. The program still compiles and runs. The compiler reports WB3101 when a number with a fraction goes
into a whole-number variable without a conversion function. The placeholders `{from}` and `{to}` are the two types, such
as `Double` and `Integer`. The conversion rounds to the nearest whole number, and a fraction of exactly one half goes to
the even neighbor, so 2.5 becomes 2 and 3.5 becomes 4. The warning applies to a value in a variable and to a constant
with a fraction, such as `2.5`.

The next program stores a `Double` in an `Integer`. The rounding is not what the program states, so the compiler warns:

```basic error=WB3101
Dim price As Double = 19.5
Dim cents As Integer
cents = price
Print cents
```

#### Fix
Write the conversion in the program with `CInt`, which says that you want the rounding. The warning goes away, and
the program prints the same value:

```basic
Dim price As Double = 19.5
Dim cents As Integer
cents = CInt(price)
Print cents
```
```output
 20
```

Use [[CLng]] when the variable is a `Long`. The conversion functions are described in chapter [[math]].

## WB3204 {#wb-3204}

{{diagnostic WB3204}}

#### Cause
This is a warning. The program still compiles, but the result may differ from QBasic. A parameter declared `ByRef`
receives a copy of the variable when the call starts, and the copy goes back when the procedure ends. The compiler
reports WB3204 in two cases, and the placeholders name the variable `{name}` and the procedure `{proc}` that is called:

- A plain variable is passed `ByRef` twice in one call, as in `P g, g`. The second argument is reported.
- A module-level variable is passed `ByRef` to a procedure, and the body of that procedure uses the same variable. The
  call is reported.

The next program passes the global `total` to `AddTo`, and `AddTo` reads and writes the same `total` in its body:

```basic error=WB3204
Dim total As Integer
Sub AddTo(ByRef amount As Integer)
    total = total + amount
End Sub
total = 5
AddTo total
Print total
```

#### Fix
Give the procedure the value that it needs, and return the new value from a `Function`. The function below reads the
module-level `total` but does not receive it as a `ByRef` argument:

```basic
Dim total As Integer
Function Plus(amount As Integer) As Integer
    Return total + amount
End Function

total = 5
total = Plus(10)
Print total
```
```output
 15
```

The rules of `ByRef` and `ByVal` parameters are in chapter [[procedures]].

## WB3205 {#wb-3205}

{{diagnostic WB3205}}

#### Cause
This is a warning. The program still compiles, but the model has no description of the tool and chooses by its name alone. The placeholder `{name}` names the tool, and the error points at the name.

```basic error=WB3205 title="A Tool Sub without a description"
Tool Sub NoDoc(a As String)
End Sub
```

#### Fix
Write the comment lines directly above the `Tool Sub` line:

```basic no-run title="A described tool"
' Opens a door or a box. Also: open, öffne.
Tool Sub Open(target As String)
    Print "open " & target
End Sub
```

## WB3206 {#wb-3206}

{{diagnostic WB3206}}

#### Cause
This is a warning. A call of [[Understand]] or [[StartUnderstand]] gives the model more than five tools. In the measurements, accuracy fell as the number of tools grew. The placeholder `{n}` gives the number of tools, and the error points at the tool list.

```basic error=WB3206 title="Six tools in one call"
' Takes an item.
Tool Sub Take(item As String)
End Sub
' Drops an item.
Tool Sub Drop(item As String)
End Sub
' Walks somewhere.
Tool Sub Walk(item As String)
End Sub
' Rests.
Tool Sub Rest(item As String)
End Sub
' Looks around.
Tool Sub Look(item As String)
End Sub
' Opens something.
Tool Sub Open(item As String)
End Sub
Dim u As Understanding
u = Understand("take the lamp", Take, Drop, Walk, Rest, Look, Open)
```

#### Fix
Pass only the tools of the current situation:

```basic no-run title="Three tools for the situation"
' Takes an item. Also: grab, pick up.
Tool Sub Take(item As String) When "take", "grab", "pick up"
    Print "take " & item
End Sub
' Looks around. Also: look, see.
Tool Sub Look(target As String)
    Print "look " & target
End Sub
' Opens something. Also: open, öffne.
Tool Sub Open(target As String) When "open", "öffne"
    Print "open " & target
End Sub
Dim u As Understanding
u = Understand("take the lamp", Take, Look, Open)
```

## WB4001 {#wb-4001}

{{diagnostic WB4001}}

#### Cause
The program uses a feature that this version of WasBas does not support. The placeholder `{feature}` names the feature.
The parser reports the unsupported statements and declarations, such as `Handles`, `Structure`,
`Module` and `WithEvents`. The checker reports other features, such as an assignment to a whole
fixed-size array (`Array assignment`) and a type suffix on the use of a name (`Type suffix '%'`). In QB mode, the
function `PLAY(n)`, which counts the notes in QBasic's music buffer, gives WB4001 as well. The compiler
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

## WB4002 {#wb-4002}

{{diagnostic WB4002}}

#### Cause
Two or more modules import each other, directly or through other modules, so that no order exists in which they can be
loaded. The placeholder `{cycle}` is the chain of module names, joined with arrows, from the first module of the loop
back to itself. The compiler reports the cycle at the `Import` statement that closes it.

The next project has a cycle. `main.bas` imports `alpha.bas`, which imports `beta.bas`, which imports `alpha.bas`
again:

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

#### Fix
Move the declarations that both modules need into a third module, and let both modules import that one. The imports then
form a line instead of a loop. In the next project `alpha.bas` and `beta.bas` import `helpers.bas`, which imports
nothing:

```basic project="cycle-fixed" file="main.bas"
Import Alpha
Import Beta
Print Alpha.Ping()
Print Beta.Pong()
```
```basic project="cycle-fixed" file="alpha.bas"
Import Helpers
Public Function Ping() As String
    Return Helpers.Shout("ping")
End Function
```
```basic project="cycle-fixed" file="beta.bas"
Import Helpers
Public Function Pong() As String
    Return Helpers.Shout("pong")
End Function
```
```basic project="cycle-fixed" file="helpers.bas"
Public Function Shout(text As String) As String
    Return "<" & text & ">"
End Function
```
```output
<ping>
<pong>
```

The rules of modules are in chapter [[modules]].

## WB4003 {#wb-4003}

{{diagnostic WB4003}}

#### Cause
A module that another file imports may contain only declarations at its top level. The declarations are `Dim`,
`Const`, `Class`, `Sub`, `Function`, `Type`, `Interface` and `Enum`, and `Import` statements. Any other statement, such
as `Print`, has no clear time to run, because the module starts before the entry module does. The compiler reports
WB4003 for each such statement. The placeholder `{module}` is the name of the module that holds the statement.

The entry module, `main.bas`, may contain statements. The next project puts a `Print` into the imported module:

```basic error=WB4003 project="topdecl" file="main.bas"
Import Helper
Print Helper.Twice(4)
```
```basic project="topdecl" file="helper.bas"
Public Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Print "helper loaded"
```

#### Fix
Remove the statement from the imported module, and keep it in the entry module if the program needs it there:

```basic project="topdecl-fixed" file="main.bas"
Import Helper
Print Helper.Twice(4)
```
```basic project="topdecl-fixed" file="helper.bas"
Public Function Twice(n As Integer) As Integer
    Return n * 2
End Function
```
```output
 8
```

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
such memory and no ports. `{feature}` names the feature. One form of `WAIT` is allowed: `WAIT &H3DA, 8`, the frame
sync of QBasic demos, waits for the next frame (see [[Wait]]).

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

## WB4102 {#wb-4102}

{{diagnostic WB4102}}

#### Cause
A QB file uses a file feature of QBasic that WasBas does not have. WasBas keeps text files in the program's store and
reads and writes them line by line or item by item. `{feature}` names the feature:

- `OPEN` with `FOR RANDOM` or `FOR BINARY`, `ACCESS`, `SHARED`, `LOCK` or `LEN =`, and the old form `OPEN "O", #1, name`;
- the record and byte statements `GET #`, `PUT #`, `FIELD`, `LSET`, `RSET`, `SEEK`, `LOCK` and `UNLOCK`;
- the functions `LOC`, `MKI$`, `MKL$`, `MKS$`, `MKD$`, `CVI`, `CVL`, `CVS` and `CVD`;
- a file name in quotes that contains `:`, such as a drive or a device, in `OPEN` and `KILL`.

```basic error=WB4102
'$DIALECT: QB
' A file of fixed-length records
OPEN "data.bin" FOR RANDOM AS #1 LEN = 16
```

#### Fix
Write the values as text with `WRITE #` and read them back with `INPUT #`, or keep single values with [[SaveData]]:

```basic
'$DIALECT: QB
' A record as a line of text
OPEN "data.txt" FOR OUTPUT AS #1
WRITE #1, "Ada", 36
CLOSE #1
OPEN "data.txt" FOR INPUT AS #1
INPUT #1, n$, age%
CLOSE #1
PRINT n$ + " is" + STR$(age%)
```
```output
Ada is 36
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
- the functions `ENVIRON$`, `COMMAND$`, `FRE`, `ERDEV`, `ERDEV$`, `IOCTL$`, `CSRLIN` and `POS`;
- the thread statements `Thread` and `Parallel For`, which exist only in the default dialect (chapter [[threads]]).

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

## WB4105 {#wb-4105}

{{diagnostic WB4105}}

#### Cause
A QB file uses a graphics feature of QBasic that WasBas does not have. WasBas draws on one visible screen with plain
pixel coordinates. `{feature}` names the feature:

- `SCREEN` with a second argument, which chooses screen pages, and `PCOPY`, which copies pages;
- `VIEW` and `WINDOW`, which set a viewport and world coordinates, and the function `PMAP`;
- the graphics forms of `GET` and `PUT`, which copy blocks of pixels;
- `PAINT` with a tile pattern, `PALETTE USING`, and `POINT(n)` with one argument.

`VIEW PRINT` gives [[WB4103]].

```basic error=WB4105
'$DIALECT: QB
' WINDOW would turn on world coordinates
SCREEN 13
WINDOW (-1, -1)-(1, 1)
PSET (0, 0), 15
```

#### Fix
Compute the pixel position yourself. For a picture that changes, redraw it and end each frame with [[Wait]] instead
of copying pages:

```basic graphics frames=1 title="World coordinates computed by hand"
'$DIALECT: QB
' Map x and y from -1 to 1 onto the 320 by 200 screen
SCREEN 13
FOR i% = 0 TO 200
    x = -1 + i% / 100
    y = x * x * x
    PSET (160 + x * 150, 100 - y * 90), 14
NEXT i%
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

{{diagnostic WB5001}}

#### Cause
The blocks of a procedure or the top level are nested more than 256 levels deep. A block is an `If`, a loop, a `Select
Case`, a `Try`, a `Sub` or a `Function`, and each one inside another adds a level. The compiler reports WB5001 at the
first block beyond the limit, and skips the statements inside it.

The placeholder `{limit}` is the limit, 256. No program of a normal size reaches that depth. A program that does reach
it usually has a generated or copied structure, and the fix is to split the code into `Sub` or `Function` procedures,
which start their own nesting. No example is shown, because the example would need 257 nested blocks.

#### Fix
Split the deep part into procedures, and call them from the outer blocks. A procedure may use its own `Select Case` or
loops, and the nesting starts again at the start of each procedure.

## WB5002 {#wb-5002}

{{diagnostic WB5002}}

#### Cause
An expression or a type reference is nested more than 512 levels deep. Nested parentheses are the usual cause. The
placeholder `{limit}` is the limit, 512. The compiler reports WB5002 at the part of the expression that goes beyond the
limit. No example is shown, because the example would need 513 nested levels in one expression.

#### Fix
Split the expression into several statements, each with a `Dim` variable that holds an intermediate result. Each
statement then nests only a few levels.

## WB5003 {#wb-5003}

{{diagnostic WB5003}}

#### Cause
The `.bas` files of a project together are larger than 2 MiB, which is 2097152 bytes. The compiler adds the sizes of
the source text of all `.bas` files, and it does not count `wasbas.json`. The placeholder `{limit}` is the limit, 2097152.
No example is shown, because the example would need more than 2 MiB of source text.

#### Fix
Remove the code that the program no longer uses, and keep large amounts of data in a file that the program reads while
it runs, instead of in the source text.

## WB5004 {#wb-5004}

{{diagnostic WB5004}}

#### Cause
A line of a source file has more than 10000 characters. The compiler counts characters, not bytes, so a line with
accented letters reaches the limit with fewer bytes. The placeholder `{line}` is the number of the long line, counted
from 1, and `{limit}` is the limit, 10000. The compiler reports WB5004 and does not parse the file, so this error comes
before any other error of that file.

No example is shown, because the example would be a line of 10001 characters.

#### Fix
Break the line into several statements. A long text can be built in a `String` variable, one part on each line, with
`&=` for each part.

## WB5005 {#wb-5005}

{{diagnostic WB5005}}

#### Cause
A project has more than 200 `.bas` files. The placeholder `{limit}` is the limit, 200. The file `wasbas.json` does not
count. No example is shown, because the example would need 201 files.

#### Fix
Combine small modules that belong together into one module, and remove the files that the program does not use.

## WB5006 {#wb-5006}

{{diagnostic WB5006}}

#### Cause
The compiler did not finish within its time limit. The limit is 5 seconds for up to 128 KiB of source text. Each further
64 KiB adds 5 seconds, up to 45 seconds. The placeholder `{limit}` is the limit in milliseconds. The compiler stops the
check and reports this error in place of the other diagnostics of the program.

A program that is normal in size finishes well within the limit. No example is shown, because a program that takes
longer than 5 seconds to compile would be too large for the handbook.

#### Fix
Make the program smaller, and remove generic instances and deep nesting that the program does not need. Compile again
when the machine is not busy with other work.

## WB5007 {#wb-5007}

{{diagnostic WB5007}}

#### Cause
The WebAssembly module that the compiler produces is larger than 33554432 bytes, which is 32 MiB. The placeholder
`{limit}` is the limit, 33554432. The check runs after the code is generated, so the program was accepted by the
checker and only its compiled form is too large.

No example is shown, because a program of that size would be far too large for the handbook.

#### Fix
Reduce the size of the program. Remove the procedures that it does not call, and do not copy the same code into many
places. Keep large data in a file, and read it while the program runs.

## WB5008 {#wb-5008}

{{diagnostic WB5008}}

#### Cause
The compiler runs only a few checks at once. The number is half the number of processors of the machine, and at least
one. A check that waits for a free slot gives up when its time limit ends or its request is cancelled, and then it
reports WB5008. The message has no placeholder.

A program cannot cause this error by its own text. It appears when many compile requests run at the same time, such as
several projects compiled together. No example is shown.

#### Fix
Compile the program again, when fewer other compiles are running. If the error keeps coming back, report it with the
program that you were compiling.

## WB5009 {#wb-5009}

{{diagnostic WB5009}}

#### Cause
The compiler creates one class or procedure for each list of type arguments of a generic class or function. These
instances can create other instances. The compiler counts the nesting, and it stops at 16 levels with WB5009. The
placeholder `{limit}` is the limit, 16.

The usual cause is a generic class that creates an instance of itself with a bigger type argument each time, such as
`Nest(Of Box(Of T))` inside `Nest(Of T)`. Each new instance then needs another one, and the chain never ends. The next
program does that:

```basic error=WB5009
Class Box(Of T)
    Public Content As T
End Class

Class Nest(Of T)
    Public Sub Deeper()
        Dim inner As New Nest(Of Box(Of T))()
        inner.Deeper()
    End Sub
End Class

Dim start As New Nest(Of Integer)()
start.Deeper()
```

#### Fix
Give the class a type argument that stays the same in its own body. Here the class creates a `Box` of the same type
as its own parameter:

```basic
Class Box(Of T)
    Public Content As T
End Class

Class Nest(Of T)
    Public Sub Show(value As T)
        Dim inner As New Box(Of T)()
        inner.Content = value
        Print "inner holds " & inner.Content
    End Sub
End Class

Dim start As New Nest(Of Integer)()
start.Show(7)
```
```output
inner holds 7
```

The chapter [[generics]] describes the type arguments of a class.

## WB6002 {#wb-6002}

{{diagnostic WB6002}}

#### Cause
The file `wasbas.json` of a project cannot be used. The placeholder `{detail}` tells why. The compiler reports WB6002 in
three cases:

- The file is not valid JSON. The detail is the message of the JSON reader.
- The file is larger than 65536 bytes (64 KiB). The detail says so.
- The `dialect` field names a dialect that is not known. The value `"qb"` selects QB mode and `"modern"` the default
  dialect, and an empty value or a missing field keeps the default dialect.

The next manifest selects a dialect that does not exist. The message reads `wasbas.json is invalid: unknown dialect 'vb'`:

```text
{
  "entry": "main.bas",
  "dialect": "vb"
}
```

No runnable example is shown, because the handbook's examples can contain only `.bas` files.

#### Fix
Write valid JSON, with the field names of the manifest. Use `"dialect": "qb"` or `"dialect": "modern"`, or leave the
field out:

```text
{
  "entry": "main.bas",
  "options": {
    "explicit": true
  }
}
```

## WB6003 {#wb-6003}

{{diagnostic WB6003}}

#### Cause
This is a warning. The program still compiles and runs, but the manifest has a field that WasBas does not know. The
placeholder `{field}` is the name of the field. A field in the `options` object is named `options.` and its name, so
`options.color` is reported as `'options.color'`. The names are compared without regard to upper and lower case, as the
JSON reader does.

The known fields are `entry`, `dialect`, and the `checked` and `explicit` fields of `options`. The next manifest has a
field named `color` that the compiler does not know, and the warning reads `wasbas.json: unknown field 'color'`:

```text
{
  "entry": "main.bas",
  "color": "blue"
}
```

No runnable example is shown, because the handbook's examples can contain only `.bas` files.

#### Fix
Delete the field, or correct its name to one of the known fields. A correct manifest has no warning:

```text
{
  "entry": "main.bas",
  "options": {
    "checked": true
  }
}
```

The fields of `wasbas.json` are described in chapter [[modules]].

## WB6004 {#wb-6004}

{{diagnostic WB6004}}

#### Cause
The compiler cannot find the entry file, which is the file that starts the program. The entry is chosen in this order:
the `entry` field of `wasbas.json`, then `src/main.bas`, then `main.bas`, and then the only `.bas` file of the project. A
project with two or more `.bas` files and no `main.bas` has no entry, and the compiler reports WB6004. The placeholder
`{path}` is the entry file that it looked for, and it is `main.bas` when the project has no entry field.

The handbook cannot show this error as an example, because every example project has a `main.bas` file, and the
IDE always creates one. The error appears in a project that a user builds by hand, without `main.bas`.

#### Fix
Add a `main.bas` file. It starts the program, and it imports the other modules:

```basic project="noentry-fixed" file="main.bas"
Import Helper
Print Helper.Twice(4)
```
```basic project="noentry-fixed" file="helper.bas"
Public Function Twice(n As Integer) As Integer
    Return n * 2
End Function
```
```output
 8
```

## WB6005 {#wb-6005}

{{diagnostic WB6005}}

#### Cause
An `Import` statement names a module, and the project has no file for it. A module named `Missing` belongs in a file
`missing.bas` in the same project. The placeholder `{name}` is the name in the `Import` statement, and `{path}` is the
file that the compiler looked for. The compiler reports WB6005 at the `Import` statement.

The next program imports a module that the project does not have:

```basic error=WB6005 title="A module that does not exist"
' Mistake: there is no file missing.bas in the project
Import Missing
Print "never reached"
```

#### Fix
Create the file with the name of the module, and put the module's declarations in it. The next project has the file
`helper.bas`, and the `Import` statement finds it:

```basic project="missing-fixed" file="main.bas"
Import Helper
Print Helper.Twice(4)
```
```basic project="missing-fixed" file="helper.bas"
Public Function Twice(n As Integer) As Integer
    Return n * 2
End Function
```
```output
 8
```

The chapter [[modules]] describes how the files of a project are found.

## WB6006 {#wb-6006}

{{diagnostic WB6006}}

#### Cause
[[LoadMesh]] gets a string literal whose file extension is not `.glb`, `.gltf`, `.obj` or `.stl`. Upper and lower
case do not matter, so `.GLB` is fine. The placeholder `{path}` is the path in the call.

```basic error=WB6006 title="A model format WasBas cannot load"
' Mistake: FBX files are not supported
Dim robot As Integer = LoadMesh("assets/robot.fbx")
```

#### Fix
Export the model as binary glTF (`.glb`) and load that file. The example needs the file, so the checker does not run
it.

```basic no-run
Dim robot As Integer = LoadMesh("assets/robot.glb")
Print "loaded " & robot
```

A path in a variable is checked when the program runs, and an unsupported extension then raises runtime error
[[rt52]]. The chapter [[3d-look]] describes the model formats.

## WB9001 {#wb-9001}

{{diagnostic WB9001}}

#### Cause
This is an internal error, and it is a bug in WasBas. The compiler reports WB9001 when one of its own stages fails: the
checker, the lowering to the intermediate form, or a safety check of the formatter. The placeholder
`{detail}` says what failed. When a stage panics, the detail begins with `panic:`, followed by the text of the panic.

A program normally cannot trigger this error. No example is shown, because a correct program does not reach the
failing stage, and an example would have no fix.

If you see this error, report it together with the program that caused it.

#### Fix
Change the program around the statement that the error points to, and compile again. If the error keeps coming back
with the same program, report the bug with the program and the full message.

## WB9002 {#wb-9002}

{{diagnostic WB9002}}

#### Cause
This is an internal error, and it is a bug in WasBas. After one of the passes that transform the intermediate form of the
program, the verifier found that the form is not valid. The placeholder `{pass}` is the name of the pass that ran last,
and `{detail}` is what the verifier found. The compiler stops and reports no program.

A program normally cannot trigger this error. No example is shown, because a correct program does not produce an invalid
intermediate form.

If you see this error, report it together with the program that caused it.

#### Fix
Change the program, and compile again. Report the bug with the program, the pass name and the detail if the error
comes back.

## WB9003 {#wb-9003}

{{diagnostic WB9003}}

#### Cause
This is an internal error, and it is a bug in WasBas. The compiler generates the WebAssembly module from the program,
and then checks the module before it returns it. The placeholder `{detail}` is the message of that check. When the check
fails, the compiler reports WB9003 and returns no module.

A program normally cannot trigger this error. No example is shown, because a correct program produces a valid module.

If you see this error, report it together with the program that caused it.

#### Fix
Change the program, and compile again. Report the bug with the program and the detail if the error comes back.
