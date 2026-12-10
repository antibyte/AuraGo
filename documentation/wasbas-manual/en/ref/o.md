---
id: reference-o
title: On to OrElse
summary: The keywords and operators from On to OrElse, with their forms, rules and examples. On works only in QB mode.
---

This part of the reference covers every keyword and operator whose name starts with O. `On ... GoTo`, `On ... GoSub`
and `On Error` work only in QB mode, and the entry explains what the compiler says in other files. `Operator` declares
an operator for a class,
`Option` sets the compile-time rules for a file, and `Optional` marks a parameter that may be left out. `Or` and `OrElse`
combine values, with `OrElse` stopping early.

## On {#ref-on}

*Keyword*

```syntax
On *expression* GoTo *label*[, *label*...]
On *expression* GoSub *label*[, *label*...]
On [Local] Error GoTo *label* | 0
On Error Resume Next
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
- In an error handler, `ERR` gives the error number and [[Erl]] the line number. [[Resume]] ends the handler, and
  [[Error]] raises an error on purpose. `On Error Resume Next` skips every statement that fails. `On Error GoTo 0`
  inside a handler passes the error on to the caller's handler, or stops the program.

#### Example
```basic error=WB4004
' On ... GoTo needs QB mode; Select Case does the same job in the default dialect
Dim choice As Integer = 2
On choice GoTo first, second
first:
Print "first"
second:
Print "second"
```

```basic
' The supported form of a choice by number
Dim choice As Integer = 2
Select Case choice
    Case 1
        Print "first"
    Case 2
        Print "second"
End Select
```
```output
second
```

#### See also
[[Select|Select Case]] · [[GoTo]] · [[GoSub]] · [[Return]] · [[WB4004]] · [[control-flow]]

## Open {#ref-open}

*Statement*

```syntax
Open *name* For Input As [#]*n*
Open *name* For Output As [#]*n*
Open *name* For Append As [#]*n*
```

In QB mode, opens the text file *name* in the program's store under the number *n*:
- `INPUT` reads an existing file from its start;
- `OUTPUT` creates the file or empties it;
- `APPEND` adds to its end, and creates it when it is missing.

#### Parameters
- *name* — the file name: 1 to 64 characters from `A`–`Z`, `a`–`z`, `0`–`9`, `_`, `-` and `.`, not starting with `.`.
  Spaces around it are dropped, and upper and lower case name the same file. There are no folders.
- *n* — the file number, 1 to 255. [[FreeFile]] gives a free one.

#### Errors
- Runtime error 52 (Bad file name or number) when *n* is outside 1 to 255. See [[rt52]].
- Runtime error 53 (File not found) for `INPUT` of a missing file. See [[rt53]].
- Runtime error 55 (File already open) when *n* is in use. It is also raised for `INPUT` of a file that is open for
  writing, and for `OUTPUT` or `APPEND` of a file that is open at all. See [[rt55]].
- Runtime error 61 (Disk full) when the store would grow past 1,048,576 characters. See [[rt61]].
- Runtime error 64 (Bad file name) for a name that breaks the rules. See [[rt64]].
- Compile error [[WB4102]] for `RANDOM`, `BINARY`, `ACCESS`, `SHARED`, `LOCK`, `LEN =`, the old form
  `OPEN "O", #1, name`, and a name in quotes that contains `:`.

#### Remarks
- **The store.** Files live in the program's store, next to the values of [[SaveData]]. In the IDE the store is saved with the project; a
  headless run starts with an empty store.
- **Reading and writing.** `PRINT #n`, `WRITE #n`, `INPUT #n` and `LINE INPUT #n` write and read the file, and the comma after `#n` is
  required. [[Eof]] and [[Lof]] tell where the file stands, and [[Close]] ends the work with it.
- **Line ends.** `PRINT #` ends lines with LF alone. `LINE INPUT #` also accepts CR LF.
- **When writes count.** What a program writes counts in the store when the file is closed or the program ends.

#### Example
```basic
'$DIALECT: QB
' Write a small table with WRITE #, then read it back item by item with INPUT #
OPEN "scores.txt" FOR OUTPUT AS #1
WRITE #1, "Ada", 120
WRITE #1, "Bob", 95
CLOSE #1
OPEN "scores.txt" FOR INPUT AS #1
DO WHILE NOT EOF(1)
    INPUT #1, who$, points%
    PRINT who$ + STR$(points%)
LOOP
CLOSE #1
```
```output
Ada 120
Bob 95
```

A name with a folder breaks the rules:

```basic runtime-error=64
'$DIALECT: QB
' Files in the store have no folders
OPEN "notes/a.txt" FOR OUTPUT AS #1
```

#### See also
[[Close]] · [[Eof]] · [[Lof]] · [[FreeFile]] · [[Kill]] · [[SaveData]] · [[differences]]

## Operator {#ref-operator}

*Keyword*

```syntax
Operator *symbol* ([*left* As *T*][, *right* As *T*]) As *R*
    *statements*
End Operator
```

Declares an operator of a class or `TYPE`, so that the values of that type can be used with the symbol. The statement is
written inside the class or the `TYPE`. An operator is always `Shared`, so it is called with its operands and not with an
object.

#### Parameters
- *symbol* — the operator to define. The symbols are `+`, `-`, `*`, `/`, `\`, `^`, `&`, `=`, `<>`, `<`, `>`, `<=`, `>=`,
  `Mod`, `And`, `Or`, `Xor` and `Not`.
- *left*, *right* — the operands, of the class type or of another type. A unary operator takes one parameter. A binary
  operator takes two.
- *R* — the type that the operator gives.

#### Returns
The operator's result, of type *R*. The expression that uses the symbol has that type.

#### Errors
- Compile error WB2212 when no parameter of the operator's type is given: `Operator '{op}' needs a parameter of type
  '{type}'`.
- Compile error WB2213 when the operator takes the wrong number of parameters: `Operator '{op}' takes {expected}
  parameter(s)`.
- Compile error WB2214 when a modifier is used on a member that does not allow it: `'{modifier}' is not allowed on
  {what}`.

#### Remarks
- `a + b` calls the operator with `a` and `b` as its two parameters.
- A class that defines `Operator Mod` can be used with the `Mod` keyword. See [[Mod]].
- [[operators]] lists the built-in operators and [[classes]] describes class members.

#### Example
```basic
' A small vector type with + and an equality operator
Class Vec
    Public X As Integer
    Public Y As Integer
    Sub New(x As Integer, y As Integer)
        Me.X = x
        Me.Y = y
    End Sub
    Operator +(a As Vec, b As Vec) As Vec
        Return New Vec(a.X + b.X, a.Y + b.Y)
    End Operator
    Operator =(a As Vec, b As Vec) As Boolean
        Return a.X = b.X And a.Y = b.Y
    End Operator
End Class
Dim p As New Vec(1, 2)
Dim q As Vec = p + New Vec(3, 4)
Print "x=" & q.X & " y=" & q.Y
Print "equal: " & (q = New Vec(4, 6))
```
```output
x=4 y=6
equal: True
```

```basic error=WB2213
' A binary operator such as * needs two parameters; this one has one
Class Vec
    Public X As Integer
    Public Operator *(a As Vec) As Vec
        Return a
    End Operator
End Class
```

> [!QBASIC]
> QBasic has no classes and no operator overloading. The operators in this entry are only a feature of WasBas classes.

#### See also
[[operators]] · [[Mod]] · [[Not]] · [[classes]] · [[WB2212]] · [[WB2213]] · [[WB2214]]

## Option {#ref-option}

*Statement*

```syntax
Option Explicit On | Off
Option Checked On | Off
Option Base 0 | 1
```

Sets a rule for the whole file. `Option Explicit` says whether every variable must be declared. `Option Checked` says
whether integer arithmetic is checked for overflow. The statement must come before all other statements in the file.
`Option Base` sets the lowest index of the arrays that do not name one. It works only in QB mode, and there it must
stand at the module level, not inside a procedure.

#### Parameters
- *Explicit* — `On` requires every variable to be declared with `Dim` before use. `Off` allows an undeclared variable to be
  used. The default is `On`.
- *Checked* — `On` checks integer and `Long` arithmetic for overflow. `Off` lets the result wrap around. The default is
  `Off`. A program's manifest can set either option, and the `Option` statement changes it for the file.

#### Errors
- Compile error WB1025 when the option name is not `Explicit` or `Checked`: `Unknown option '{name}'`.
- Compile error WB1026 when an `Option` statement comes after another statement: `Option statements must come before all
  other statements`.
- Compile error WB4004 for `Option Base` in a file that is not in QB mode, and WB1033 in QB mode when the base is not
  0 or 1.

#### Remarks
- An `Option` statement that is left out keeps the default. The program does not need to write the default.
- `Option Explicit Off` is useful for a quick test, but a program that is kept should declare its variables.
- [[structure]] shows where the options go in a program, and [[types]] describes the integer types.

#### Example
```basic
' Checked Off lets an Integer wrap around past its largest value
Option Checked Off
Dim a As Integer = 2147483647
a += 1
Print a
Print a - 1
```
```output
-2147483648
 2147483647
```

```basic error=WB1026
' An Option statement must come first in the file
Print "hello"
Option Explicit Off
```

```basic error=WB1025
' Only Explicit and Checked are known options
Option Strict On
```

#### See also
[[structure]] · [[types]] · [[Dim]] · [[WB1025]] · [[WB1026]]

## Optional {#ref-optional}

*Keyword*

```syntax
Sub|Function *name*(*param* As *T*, Optional *param* As *T* = *default*)
```

Marks a parameter that the caller may leave out. The default value is used when the caller gives no argument for it.

#### Parameters
- *default* — the value that the parameter takes when no argument is given. It is written after `=`, and it has the
  parameter's type.

#### Remarks
- The caller can leave out an optional argument, or name it with `name:=value`. Named arguments bind by name after the
  positional ones, so `Tiles(pad:="*", h:=2, w:=2)` is valid, and an omitted optional parameter takes its default.
- [[procedures]] shows the forms of Sub and Function.

#### Example
```basic
' Optional parameters take their defaults; named arguments skip ahead
Function Tiles(w As Integer, Optional h As Integer = 1, Optional pad As String = ".") As String
    Dim s As String
    Dim i As Integer
    For i = 1 To w * h
        s = s & pad
    Next
    Return w & "x" & h & " " & s
End Function
Print Tiles(3)
Print Tiles(2, pad:="#")
Print Tiles(1, h:=3)
```
```output
3x1 ...
2x1 ##
1x3 ...
```

#### See also
[[Sub]] · [[Function]] · [[procedures]] · [[Option]]

## Or {#ref-or}

*Operator*

```syntax
left Or right
```

Combines two values with a bitwise or for whole numbers, or with a logical or for `Boolean` values. The logical form
always evaluates both sides.

#### Parameters
- *left*, *right* — two `Boolean` values, or two whole numbers (`Integer` or `Long`).

#### Returns
For `Boolean` operands, `True` when either side is `True`. For whole numbers, a bit is set when it is set in either
operand.

#### Errors
- Compile error WB2102 when an operand is not a `Boolean` or a whole number, for example a `String`: `Operator 'Or' is not
  defined for {left} and {right}`.

#### Remarks
- `Or` evaluates both sides, even when the left side is `True`. Use [[OrElse]] to stop after the left side when it
  decides the result.
- Bitwise `Or` on numbers is used for flags, as in `flags = 1 Or 4`.
- A class can define its own `Or` with `Operator Or`. See [[Operator]].

#### Example
```basic
' Boolean Or is True when one side is; numbers combine bit by bit
Dim a As Boolean = False
Dim b As Boolean = True
Print "Boolean: " & (a Or b)
Print "bits: " & (5 Or 2)
```
```output
Boolean: True
bits: 7
```

```basic error=WB2102
' Or is not defined for a String operand
Dim s As String = "a"
Print s Or 1
```

#### See also
[[OrElse]] · [[And]] · [[Xor]] · [[Not]] · [[operators]] · [[WB2102]]

## OrElse {#ref-orelse}

*Operator*

```syntax
left OrElse right
```

A short-circuit `Or` for `Boolean` values. The right side is evaluated only when the left side is `False`.

#### Parameters
- *left*, *right* — two `Boolean` values.

#### Returns
`True` when either side is `True`, and `False` when both are `False`.

#### Errors
- Compile error WB2102 when an operand is not `Boolean`, because `OrElse` is defined only for two `Boolean` values.

#### Remarks
- When *left* is `True`, the result is `True` and *right* is not evaluated, so a call on the right side does not run.
- `OrElse` is the one to use for a check that guards a second one. Write `If index < 0 OrElse list(index) = 0` so that
  `list(index)` is read only when `index` is not below 0.
- For whole numbers there is no short-circuit form; use [[Or]].

#### Example
```basic
' The right side is not evaluated once the left side is True
Function Check() As Boolean
    Print "Check was called"
    Return True
End Function
Print "first: " & (True OrElse Check())
Print "second: " & (False OrElse Check())
```
```output
first: True
Check was called
second: True
```

#### See also
[[Or]] · [[AndAlso]] · [[operators]] · [[WB2102]]
