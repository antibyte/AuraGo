---
id: reference-e
title: Ellipse to Exp
summary: The builtin Ellipse, the keywords, builtins and the Exception class from Else to Exp, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with E, and the prelude class `Exception`.
Each entry gives the form, the rules and an example. Where a keyword belongs to a larger statement, its entry explains
its place there and points to the main entry.

## Ellipse {#ref-ellipse}

{{signatures Ellipse}}

Draws an ellipse with its centre at *x*, *y* and the radii *rx* (across) and *ry* (up and down). With `filled` left out or
`True`, the ellipse is filled with *color*. With `filled` `False`, only its outline is drawn.

#### Parameters
- *x*, *y* — the centre of the ellipse, as `Double` values in pixels, or in world units while a [[Camera]] is on.
- *rx*, *ry* — the horizontal and the vertical radius in pixels, as `Double` values. Equal radii give a circle.
- *color* — the colour as an `Integer`, such as `RGB(255, 200, 0)`.
- *filled* — a `Boolean` that defaults to `True`.

#### Errors
None. A radius of 0 or less on either axis, or a centre that is not a finite number, draws nothing and raises no error.

#### Remarks
- Only the low 24 bits of *color* are used. Build the colour with [[RGB]], which keeps them in the right order.
- [[Circle]] is the same command for an ellipse with equal radii.
- Until the program calls [[Flip]] for the first time, drawing shows at once. After that, a drawing reaches the screen
  only at the next `Flip`.
- The chapter [[drawing-commands]] lists every shape command.

#### Example
```basic graphics frames=1 title="Filled and outlined ellipses"
' A filled ellipse, an outlined one, and a small circle as an ellipse with equal radii
Screen 320, 180
Cls RGB(16, 24, 48)
Ellipse 80, 90, 60, 30, RGB(0, 180, 120)
Ellipse 240, 90, 60, 30, RGB(255, 200, 0), False
Ellipse 160, 90, 12, 12, RGB(200, 60, 200)
Flip
```

#### See also
[[Circle]] · [[Triangle]] · [[Rect]] · [[RGB]] · [[drawing-commands]]

## Else {#ref-else}

*Keyword*

```syntax
If *condition* Then
    *statements*
Else
    *else statements*
End If

If *condition* Then *statements* [Else *else statements*]
```

Starts the branch of an `If` statement that runs when no condition before it was `True`. In a block `If`, the `Else`
branch runs when the `If` condition and every `ElseIf` condition are `False`. In a single-line `If`, the words after
`Else` on the same line form the branch that runs when the condition is `False`.

#### Remarks
- A block `If` has at most one `Else`, and it comes after every `ElseIf` clause. An `ElseIf` after `Else`, or a second
  `Else`, is compile error WB1018.
- A single-line `If` has an `Else` part and no `ElseIf`. The statements of both parts must be allowed in a single-line
  `If`; a `For`, `Do`, `While` or `Select` there is compile error WB1027.
- An `Else` that does not belong to an open `If` is compile error WB1014. The block `If` is described in
  [[control-flow]].

#### Example
```basic
' Else runs when the condition is False; the single-line form has one too
Dim n As Integer
For n = 1 To 3
    If n Mod 2 = 0 Then
        Print n & " is even"
    Else
        Print n & " is odd"
    End If
Next
Dim flag As Boolean = (n > 3)
If flag Then Print "done" Else Print "not done"
```
```output
1 is odd
2 is even
3 is odd
done
```

#### Errors
- Compile error WB1018 when an `ElseIf` follows `Else`, or when a second `Else` appears in the same `If`.
- Compile error WB1014 when `Else` stands outside an `If`.
- Compile error WB1027 when a single-line `If` holds a statement that needs a block.

#### See also
[[If]] · [[ElseIf]] · [[End]] · [[control-flow]]

## ElseIf {#ref-elseif}

*Keyword*

```syntax
If *condition* Then
    *statements*
ElseIf *condition* Then
    *statements*
[ElseIf *condition* Then
    *statements*]
[Else
    *else statements*]
End If
```

Adds a test to a block `If`. The conditions are tested in order, from the `If` down to the last `ElseIf`, and only the
first one that is `True` runs its statements. The rest are skipped, and so is the `Else` branch.

#### Remarks
- An `ElseIf` condition is tested only when every condition before it was `False`, so it may rely on those tests having
  failed.
- Any number of `ElseIf` clauses may follow the `If`. They must come before the `Else`.
- A single-line `If` has no `ElseIf`. Write a block `If` when you need one.
- An `ElseIf` after an `Else` is compile error WB1018.

#### Example
```basic
' ElseIf tests the next condition only when the ones before it were False
Dim score As Integer
For score = 95 To 55 Step -20
    If score >= 90 Then
        Print score & ": A"
    ElseIf score >= 80 Then
        Print score & ": B"
    ElseIf score >= 70 Then
        Print score & ": C"
    Else
        Print score & ": below C"
    End If
Next
```
```output
95: A
75: C
55: below C
```

#### Errors
- Compile error WB1018 when an `ElseIf` follows an `Else`.
- Compile error WB1014 when `ElseIf` stands outside an `If`.

#### See also
[[If]] · [[Else]] · [[End]] · [[control-flow]]

## End {#ref-end}

*Statement*

```syntax
End [*exit code*]
End {If | Select | Sub | Function | Type | Class | Interface | Enum | Property | Operator | Try | Get | Set}
```

On its own, `End` stops the program at once. With an *exit code* it stops the program and gives that code to the host.
Followed by one of the block words, `End` closes the block that the word names: `End If`, `End Select`, `End Sub`,
`End Function`, `End Type`, `End Class`, `End Interface`, `End Enum`, `End Property`, `End Operator`, `End Try`, and
the accessor blocks `End Get` and `End Set`.

#### Parameters
- *exit code* — an expression that gives the exit code of the program. `End 3` stops the program with exit code 3.

#### Errors
- `End With`, `End Using`, `End SyncLock`, `End Structure`, `End Module` and `End Namespace` are not supported in
  this version of WasBas; each is compile error WB4001.
- A block closed with the wrong word, or not closed at all, is compile error WB1013 or WB1014.

#### Remarks
- The statements after an `End` that runs are not executed. The output printed before the `End` stays as it is.
- `End` cannot be caught by a `Try` statement, like the run limits, stack overflow (error 28) and out of memory
  (error 7). See [[exceptions]].
- `Stop` pauses the debugger, and it does nothing in a normal run. It does not end the program.

#### Example
```basic
' End stops the program; the lines after it never run
Dim n As Integer
For n = 1 To 10
    If n = 4 Then End
    Print n;
Next
Print "not reached"
```
```output
 1 2 3
```

#### See also
[[If]] · [[Select]] · [[Stop]] · [[exceptions]]

## Enum {#ref-enum}

*Statement*

```syntax
[Public] Enum *name*
    *member* [= *value*]
    ...
End Enum
```

Declares an enumeration: a named type whose values are a list of named Integer constants. Each member is written
`*name*.*member*`, as in `Level.High`.

#### Parameters
- *name* — the name of the new type.
- *member* — a name for one value of the type.
- *value* — an Integer constant that gives the number of the member.

#### Remarks
- The first member is 0 unless it has a value. Each member without a value is one more than the member before it, so a
  member that follows `Medium = 5` is 6.
- A member value must be an Integer constant; any other value is compile error WB2215.
- An enum is a type of its own. A variable declared `As Level` accepts only `Level` values. Its default is the number 0,
  even when no member has that value.
- Enum values compare with `=`, `<>`, `<`, `>`, `<=` and `>=`, and `Select Case` works on them.
- Conversions are explicit: `CInt` gives the number of a value, and `CType` turns a number back into the type without
  checking it. `Print` and `&` show the number.
- `Public Enum` makes the type visible to other modules, as in [[modules]].

#### Example
```basic
' An enum names related Integer constants and is a type of its own
Enum Level
    Low
    Medium = 5
    High
End Enum
Dim lamp As Level = Level.Medium
Print "Medium is " & CInt(lamp)
Print "High is " & CInt(Level.High)
Print "Medium < High: " & (lamp < Level.High)
Dim spare As Level
Print "unset is " & CInt(spare)
```
```output
Medium is 5
High is 6
Medium < High: True
unset is 0
```

#### See also
[[Else]] · [[Integer]] · [[CInt]] · [[enums-operators]]

## Eof {#ref-eof}

*Function*

```syntax
Eof(*n*)
```

In QB mode, gives -1 (true) when the file opened `FOR INPUT` as number *n* has no more text to read, and 0 otherwise.

#### Parameters
- *n* — the file number of [[Open]].

#### Returns
-1 or 0.

#### Errors
- Runtime error 52 (Bad file name or number) when *n* is not an open file. See [[rt52]].
- Runtime error 54 (Bad file mode) when the file is open for `OUTPUT` or `APPEND`. See [[rt54]].

#### Example
```basic
'$DIALECT: QB
' Read lines until EOF says the file is used up
OPEN "list.txt" FOR OUTPUT AS #1
PRINT #1, "red": PRINT #1, "green"
CLOSE #1
OPEN "list.txt" FOR INPUT AS #1
DO WHILE NOT EOF(1)
    LINE INPUT #1, c$
    PRINT c$
LOOP
CLOSE #1
```
```output
red
green
```

#### See also
[[Open]] · [[Lof]] · [[LineInput]] · [[rt62]]

## Eqv {#ref-eqv}

*Operator*

```syntax
*left* Eqv *right*
```

Gives the logical equivalence of two values. On `Boolean` values the result is `True` when both sides are equal, and
`False` when they differ. On whole numbers the operator works bit by bit: a bit of the result is 1 where the two bits
are equal.

#### Remarks
- `a Eqv b` is the same as `Not (a Xor b)`.
- `Eqv` has a lower precedence than `Xor` and a higher one than `Imp`, so `a Xor b Eqv c` means `(a Xor b) Eqv c`. Use
  parentheses when you are not sure. The full table is in [[operators]].
- Both sides must be `Boolean`, or both whole numbers, which may have different widths. A `Boolean` with a number is
  compile error WB2102.

#### Example
```basic
' Eqv is True where both sides agree; on numbers it works bit by bit
Dim a As Integer = 12
Dim b As Integer = 10
Print a Eqv b
Print (3 > 2) Eqv (5 > 9)
Print True Eqv True
```
```output
-7
False
True
```

#### See also
[[Xor]] · [[Imp]] · [[Not]] · [[operators]]

## Erase {#ref-erase}

*Statement*

```syntax
Erase *array* [, *array* ...]
```

Resets one or more arrays. A dynamic array becomes empty, and a fixed-size array is cleared.

#### Parameters
- *array* — the name of an array variable. Several names are separated by commas.

#### Errors
- Compile error WB2107 when a name is not an array.

#### Remarks
- A dynamic array, declared with `Dim a() As Integer` and sized with `ReDim`, is released. Its upper bound becomes -1, so
  `UBound` gives -1 until the next `ReDim`.
- A fixed-size array, declared with `Dim a(2) As Integer`, keeps its bounds. Every element becomes 0, `False` or the
  empty string.
- After `Erase`, a `ReDim` of a dynamic array allocates it again, with every element set to its default value.
- The arrays themselves are described in [[arrays]].

#### Example
```basic
' Erase empties a dynamic array and clears a fixed one
Dim dyn() As Integer
ReDim dyn(2)
dyn(1) = 5
Dim fixed(2) As Integer
fixed(1) = 7
Erase dyn, fixed
Print "dynamic upper bound: " & UBound(dyn)
Print "fixed element: " & fixed(1)
ReDim dyn(2)
Print "after ReDim: " & dyn(1) & " " & UBound(dyn)
```
```output
dynamic upper bound: -1
fixed element: 0
after ReDim: 0 2
```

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

*Class*

```syntax
New Exception()
New Exception(*message* As String)
```

The base class of every exception. `Throw` raises an object of this class or of a class that inherits from it, and a
`Try` statement catches it by its type. `Exception` is part of the prelude, so a program can use it without an `Import`.

`Exception` has one property, `Message`, which gives the text of the exception. A program makes its own exception classes
by inheriting from `Exception` and passing a text to `MyBase.New`.

#### Remarks
- `RuntimeError` is a subclass of `Exception`. Runtime errors caught by a `Try` statement are `RuntimeError` objects.
- In a `Catch` clause, the `Err` object gives the number and the description of the caught exception. An exception that
  is not a `RuntimeError` gives the number 1000 (Unhandled exception). The chapter [[exceptions]] explains the rules.
- The class has the members `New` and `Message`, described below.

#### Errors
- Compile error WB2401 when `Throw` gets a value whose class does not inherit from `Exception`.
- Compile error WB2402 when `Throw` has no value outside a `Catch` clause.

#### Example
```basic
' Exception carries a message; Throw raises it and Catch receives it
Class BadInput
    Inherits Exception
    Sub New(reason As String)
        MyBase.New("bad input: " & reason)
    End Sub
End Class
Sub Check(value As Integer)
    If value < 0 Then Throw New BadInput("negative")
    Print "ok " & value
End Sub
Try
    Check(5)
    Check(-1)
    Print "not printed"
Catch e As Exception
    Print "caught: " & e.Message
End Try
Dim plain As New Exception()
Print "plain: " & plain.Message
```
```output
ok 5
caught: bad input: negative
plain: Exception
```

#### See also
[[Throw]] · [[Try]] · [[Catch]] · [[RuntimeError]] · [[exceptions]]

### Exception.New {#cls-exception-new}

Creates an exception. The constructor takes an optional text, which becomes the `Message`.

#### Parameters
- *message* — the text of the exception. Without it, the text is `Exception`.

#### Returns
A new `Exception` object.

#### Remarks
- A subclass sets its text by calling `MyBase.New(message)` as the first statement of its own constructor. Compile error
  WB2210 reports a call that stands anywhere else.
- A subclass whose base class has no constructor without parameters must call `MyBase.New` with arguments; otherwise it
  gets compile error WB2211.

#### Example
```basic
' The constructor takes an optional message
Dim plain As New Exception()
Dim named As New Exception("disk full")
Print plain.Message
Print named.Message
```
```output
Exception
disk full
```

#### See also
[[Exception]] · [[Exception.Message|Exception.Message]] · [[Throw]]

### Exception.Message {#cls-exception-message}

A read-only property that gives the text of the exception.

#### Returns
A `String`.

#### Remarks
- The property has no setter. The text is given when the exception is created, through `New`.
- The property is overridable. A subclass replaces it with `Overrides ReadOnly Property Message As String` and a
  `Get` block. Reading `Message` through a variable of the base type then gives the new text, as the example shows.

#### Example
```basic
' A subclass replaces Message; the Catch clause sees the new text
Class OutOfFuel
    Inherits Exception
    Public Level As Integer
    Sub New(lvl As Integer)
        MyBase.New("fuel")
        Level = lvl
    End Sub
    Overrides ReadOnly Property Message As String
        Get
            Return "out of fuel at level " & Level
        End Get
    End Property
End Class
Dim boxed As Exception = New OutOfFuel(3)
Print boxed.Message
```
```output
out of fuel at level 3
```

#### See also
[[Exception]] · [[Exception.New|Exception.New]] · [[exceptions]]

## Exit {#ref-exit}

*Statement*

```syntax
Exit {For | Do | While | Sub | Function | Select | Try}
```

Leaves the innermost block of the named kind at once. The program continues after the end of that block.

#### Remarks
- `Exit For` leaves the innermost `For` or `For Each` loop, and `Exit Do` and `Exit While` leave their loops.
  Each of them continues after the matching `Next`, `Loop` or `Wend`. See [[loops]].
- `Exit Sub` returns from a `Sub`. `Exit Function` returns from a `Function` with the value assigned to the function's
  name so far. See [[procedures]].
- `Exit Select` leaves a `Select Case` block. See [[control-flow]].
- `Exit Try` leaves the `Try` block and runs its `Finally` clause, if there is one. See [[exceptions]].
- The block may be several levels out. An `Exit For` inside a `Do` loop inside a `For` loop leaves the `For` loop.
- An `Exit` cannot leave a `Finally` clause; the compiler reports WB2404 for it.

#### Errors
- Compile error WB1020 when no block of the named kind surrounds the statement. The message names the kind, as in
  "'Exit For' is not inside a For block".
- Compile error WB1010 when the word after `Exit` is not one of the seven kinds.
- Compile error WB2404 when an `Exit` would leave a `Finally` clause.

#### Example
```basic
' Exit Function leaves early with the value assigned so far
Function FirstDivisor(n As Integer) As Integer
    FirstDivisor = n
    Dim d As Integer
    For d = 2 To n - 1
        If n Mod d = 0 Then
            FirstDivisor = d
            Exit Function
        End If
    Next
End Function
Print "smallest divisor of 91: " & FirstDivisor(91)
Print "smallest divisor of 13: " & FirstDivisor(13)
```
```output
smallest divisor of 91: 7
smallest divisor of 13: 13
```

#### See also
[[Continue]] · [[For]] · [[Do]] · [[While]] · [[Return]] · [[WB1020]]

## Exp {#ref-exp}

{{signatures Exp}}

Returns *e* (about 2.71828) raised to the power *x*. `Exp` is the inverse of `Log`, up to rounding.

#### Parameters
- *x* — the exponent, a `Double`. An `Integer` or `Single` argument is converted to `Double`.

#### Returns
A `Double`.

#### Errors
None. A very large *x* gives `Inf`, which `Print` writes as `Inf`.

#### Remarks
- `Exp(0)` is 1, and `Exp(x)` grows quickly with *x*.
- The result is a floating-point value. Compare results with a tolerance rather than with `=`, or round them with `CInt`
  first.

#### Example
```basic
' Exp(0) is 1; the natural logarithm undoes Exp
Print "Exp(0) = " & Exp(0)
Print "Log(Exp(2)) rounds to " & CInt(Log(Exp(2)))
Print "Exp(10) is above 22000: " & (Exp(10) > 22000)
```
```output
Exp(0) = 1
Log(Exp(2)) rounds to 2
Exp(10) is above 22000: True
```

#### See also
[[Log]] · [[Sqr]] · [[math]]
