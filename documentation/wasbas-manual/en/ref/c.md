---
id: reference-c
title: Call to CUShort
summary: The keywords and builtins from Call to CUShort, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with C. Each entry gives the form, the
rules and an example.

## Call {#ref-call}

*Statement*

```syntax
Call *name*[(*argument*, ...)]
Call *name* *argument*, ...
Call *object*.*name*(*argument*, ...)
```

Calls a `Sub` or a `Function` as a statement. `Call` is optional: `Greet "Ada"` does the same as `Call Greet("Ada")`.
The word makes the call easier to see in a program that also uses the name as a value.

#### Parameters
- *name* — the name of the `Sub` or `Function`. A name of a module or an object can precede it, with a dot.
- *argument* — the values for the parameters, in order or by name. With parentheses the arguments follow the name
  inside them; without parentheses they follow the name separated by commas.

#### Errors
- Compile error [[WB2001]] when *name* is not declared.
- Compile error [[WB2004]] when *name* is not a `Sub` or `Function`, for example a variable.
- Compile error [[WB2015]] when an argument does not have the type of a `ByRef` parameter.

#### Remarks
- A `Function` can be called as a statement. Its result is then thrown away, so a call such as `Twice(21)` on its own
  line is valid.
- Both `Call Greet("Linus", 2)` and `Call Greet "Linus", 2` are valid. The example shows the bare form.
- A `Call` cannot be used inside an expression. To use the result of a `Function`, call it inside the expression:
  `total = Twice(21)`.
- The chapter [[procedures]] explains `Sub` and `Function`.

#### Example
```basic
' Call runs a Sub; a Function can be called as a statement too
Sub Greet(who As String, Optional times As Integer = 1)
    Dim i As Integer
    For i = 1 To times
        Print "Hello, " & who
    Next
End Sub
Function Twice(x As Integer) As Integer
    Return x * 2
End Function
Call Greet("Ada")
Call Greet "Linus", 2
Twice(21)
Print "done"
```
```output
Hello, Ada
Hello, Linus
Hello, Linus
done
```

#### See also
[[Sub]] · [[Function]] · [[ByRef]] · [[procedures]]

## Camera {#ref-camera}

{{signatures Camera}}

Shows the world point *x*, *y* at the centre of the graphics screen. Every later drawing command uses the camera until
[[CameraOff]] turns it off. The camera can zoom in or out and turn the picture.

#### Parameters
- *x*, *y* — the world point that appears at the centre of the screen. Both are `Double` values in world units.
- *zoom* — the scale factor, a `Double` that defaults to 1. A zoom of 2 makes everything twice as large. It must be
  greater than 0.
- *angle* — the turn in degrees, a `Double` that defaults to 0. Positive angles turn the picture clockwise.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *zoom* is not a finite number greater than 0.

#### Remarks
- Calling `Camera` again replaces the camera. The new view starts at once.
- The camera changes where a drawing appears, not what it is. [[CameraOff]] puts the coordinates back to screen pixels.
- The chapter [[camera]] teaches the camera step by step.

#### Example
```basic graphics title="Camera on a world point"
' The camera shows world point 100, 60 at the centre, zoomed and turned
Screen 320, 180
Cls RGB(16, 24, 48)
Camera 100, 60, 2, 30
Rect 90, 50, 20, 20, RGB(255, 200, 0)
Circle 100, 60, 6, RGB(255, 255, 255)
CameraOff
Circle 20, 20, 6, RGB(0, 200, 120)
Flip
```

```basic runtime-error=5
' A zoom of 0 is not allowed: the camera needs a positive zoom
Screen 320, 180
Camera 0, 0, 0
Print "not reached"
```

#### See also
[[CameraOff]] · [[Screen]] · [[Rect]] · [[camera]]

## CameraOff {#ref-cameraoff}

{{signatures CameraOff}}

Turns the camera off. Coordinates are screen pixels again, with the top left corner of the graphics screen at 0, 0.

#### Parameters
None.

#### Errors
None. Calling `CameraOff` when no camera is on does nothing.

#### Remarks
- Drawing that happens after `CameraOff` is not moved, zoomed or turned.
- To draw a world in one place and a heads-up display on top of it, draw the world with the camera on, call
  `CameraOff`, and draw the display.

#### Example
```basic graphics title="Camera off again"
' A circle drawn under the camera is moved; the one after CameraOff stays put
Screen 320, 180
Cls RGB(16, 24, 48)
Camera 160, 90, 1, 0
Circle 160, 90, 20, RGB(255, 200, 0)
CameraOff
Circle 20, 20, 8, RGB(0, 200, 120)
Flip
```

#### See also
[[Camera]] · [[Screen]] · [[camera]]

## Case {#ref-case}

*Keyword*

```syntax
Select Case *subject*
    Case *value*[, *value* ...]
    Case *low* To *high*
    Case Is *comparison* *value*
    Case Else
End Select
```

Starts one branch of a [[Select]] `Case` block. `Case` lists the values, ranges or comparisons that a *subject* must
match for the branch to run. The first branch that matches runs, and the others are skipped.

#### Parameters
- *subject* — the value that the `Select Case` checks. It can be a number, a `String` or an enum value.
- *value* — a value that must be equal to the subject. A comma separates several values in one `Case`.
- *low*, *high* — a range that includes both ends, written with `To`.
- *comparison* — one of `=`, `<>`, `<`, `>`, `<=` or `>=`, with `Is` before it or without it. The branch runs when the
  comparison of the subject with *value* is true.
- `Case Else` — the branch that runs when no other branch matched.

#### Errors
- Compile error [[WB1028]] when `Case` stands outside a `Select Case` block.
- Compile error [[WB1017]] when a second `Case Else` follows the first, because `Case Else` must be the last branch.
- Compile error [[WB1010]] when `Is` is not followed by a comparison operator.

#### Remarks
- `Case` values are compared in the order in which they stand, and the first match wins. Put the most specific values
  first.
- Strings are compared by their UTF-16 code units, so the comparison is case-sensitive: `"Kiwi"` does not match
  `"kiwi"`.
- `Exit Select` leaves the `Select Case` block before the end.
- The chapter [[control-flow]] shows when `Select Case` is clearer than `If`.

#### Example
```basic
' Case lists values, ranges and comparisons; the first matching branch runs
Dim score As Integer
For score = 100 To 20 Step -40
    Select Case score
        Case 100
            Print "perfect"
        Case 65 To 99
            Print "good"
        Case Is >= 50, 30
            Print "pass"
        Case Else
            Print "try again"
    End Select
Next
Dim word As String = "kiwi"
Select Case word
    Case "apple", "pear"
        Print "pome fruit"
    Case Else
        Print "other fruit: " & word
End Select
```
```output
perfect
pass
try again
other fruit: kiwi
```

```basic error=WB1028
' Case belongs to a Select Case block, not to a plain program
Case 2
    Print "two"
```

#### See also
[[Select]] · [[If]] · [[Is]] · [[control-flow]]

## Catch {#ref-catch}

*Keyword*

```syntax
Try
    *statements*
Catch [*name* [As *type*]] [When *condition*]
    *statements*
Finally
    *statements*
End Try
```

Starts a clause of a [[Try]] block. The clause runs when an error or a [[Throw]] in the *statements* above it reaches
it, and when its type and its `When` condition fit the error. A `Try` block has any number of `Catch` clauses, and at
most one `Finally` clause, which must come last.

#### Parameters
- *name* — the variable that holds the error inside the clause. It is a new local variable of the clause.
- *type* — the class of errors that the clause takes. `Catch e` alone means `Catch e As Exception`, which takes every
  exception. A class such as [[RuntimeError]] takes only the errors of that class.
- *condition* — a `Boolean` expression after `When`. The clause runs only when the condition is `True`. The variable
  of the clause can be used in the condition, as in `When e.Number = 9`.
- A bare `Catch`, with no name and no type, takes every error.

#### Errors
- Compile error [[WB2401]] when *type* is not `Exception` or a class that derives from it.
- Compile error [[WB1031]] when a `Catch` follows the `Finally` clause.
- Compile error [[WB1013]] when a `Try` block has neither a `Catch` nor a `Finally` clause.
- Compile error [[WB2402]] when a `Throw` without a value stands outside a `Catch` clause.

#### Remarks
- The clauses are checked from the top down. The first clause whose type and `When` condition both fit runs, and the
  others are skipped.
- `Finally` runs after every way out of the block, including `Exit Try` and `Return`.
- An error that no clause takes continues to the next `Try` block outside, or ends the program.
- Inside a clause, `Throw` on its own raises the caught error again.
- The chapter [[exceptions]] explains the exception classes, and [[errors]] lists the runtime errors.

#### Example
```basic
' Catch clauses check the kind of error; When adds a condition
Dim values(2) As Integer
Dim index As Integer
For index = 0 To 3
    Try
        values(index) = 100 \ (index - 1)
        Print "value " & index & " is " & values(index)
    Catch e As RuntimeError When e.Number = 11
        Print "index " & index & ": division by zero"
    Catch e As RuntimeError
        Print "index " & index & ": error " & e.Number
    End Try
Next
```
```output
value 0 is -100
index 1: division by zero
value 2 is 100
index 3: error 9
```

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

{{signatures CDbl}}

Converts *x* to a `Double`. An `Integer` and a `Single` are widened to a `Double` without loss, a `Long` keeps every
digit up to 2^53, and a `Boolean` becomes -1 for `True` and 0 for `False`.

#### Parameters
- *x* — the value to convert: an `Integer`, a `Long`, a `Single`, a `Double` or a `Boolean`.

#### Returns
A `Double`.

#### Errors
None.

#### Remarks
- `/` always gives a `Double`, or a `Single` when both sides are `Single`, so `CDbl` is rarely needed before a division.
  Use it to store a whole number or a `Single` as a `Double` when the value must keep the `Double` type.
- A `Single` converted with `CDbl` keeps the rounding it had when it was a `Single`. See [[CSng]].
- No function converts a `String`. Use [[Val]] to read a number from text.

#### Example
```basic
' CDbl widens a number so that a division keeps its fraction
Dim count As Integer = 7
Print "half of " & count & " is " & CDbl(count) / 2
Print "CDbl(True) = " & CDbl(True)
```
```output
half of 7 is 3.5
CDbl(True) = -1
```

#### See also
[[CSng]] · [[CInt]] · [[CLng]] · [[Val]] · [[math]]

## Chr {#ref-chr}

{{signatures Chr}}

Returns the one-character string whose UTF-16 code unit is *code*. The alias `Chr$` does the same and makes the result
explicitly a `String`.

#### Parameters
- *code* — the code unit, an `Integer` from 0 to 65535.

#### Returns
A `String` of exactly one character.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *code* is outside 0 to 65535, including every negative value.

#### Remarks
- `Chr(65)` is "A". The codes 32 to 126 are the printable characters of the ASCII table, with the space first.
- A code in the surrogate range (55296 to 57343) gives a single half of a character pair. Such a string is not a
  complete character.
- Use [[String]] to repeat one character, as in `String(10, 42)` for ten stars.
- In QB mode, `CHR$` and `ASC` use code page 437, the character set of the PC text screen, so `CHR$(219)` is the full
  block. The code must be from 0 to 255, else runtime error [[rt5]].

#### Example
```basic
' Chr makes a character from its code; Chr$ is the same function
Print "Chr(65) = " & Chr(65)
Print "Asc of z: " & Asc("z")
Print "Chr$(72) & Chr$(105) = " & Chr$(72) & Chr$(105)
```
```output
Chr(65) = A
Asc of z: 122
Chr$(72) & Chr$(105) = Hi
```

```basic runtime-error=5
' Chr accepts codes from 0 to 65535 only
Dim code As Integer = 65535
Print "length: " & Len(Chr(code))
code += 1
Print Chr(code)
```
```output
length: 1
```

#### See also
[[Asc]] · [[String]] · [[strings]]

## CInt {#ref-cint}

{{signatures CInt}}

Converts *x* to an `Integer`. The fraction of a `Double` or `Single` is rounded to the nearest whole number, and a
halfway value goes to the even neighbour: `CInt(2.5)` is 2 and `CInt(3.5)` is 4.

#### Parameters
- *x* — the value to convert: an `Integer`, a `Long`, a `Single`, a `Double` or a `Boolean`. An enum value is converted
  too, as its `Integer`.

#### Returns
An `Integer`. A `Boolean` gives -1 for `True` and 0 for `False`.

#### Errors
- Runtime error [[rt6]] (Overflow) when the value, after rounding half to even, does not fit in an `Integer`. For
  example 2147483647.5 rounds to 2147483648, which is too large, while 2147483647.25 gives 2147483647.

#### Remarks
- Rounding is half to even, which is how a `Double` is rounded when it is stored in an `Integer` variable. `CInt(2.4999)`
  is 2, and `CInt(-2.5)` is -2.
- Assigning a `Double` to an `Integer` variable without `CInt` also rounds, but it gives warning [[WB3101]]. Write
  `CInt` to show that the rounding is meant.
- To cut the fraction off instead of rounding, use [[Fix]] or [[Int]]: `CInt(Fix(x))` keeps the integer part.
- For a value that may not fit in an `Integer`, use [[CLng]], whose range is larger.
- In QB mode, `CINT` returns a [[Short]], the `INTEGER` of QBasic, and raises error 6 outside -32768 to 32767. `CLNG`
  returns an `Integer` there.

#### Example
```basic
' CInt rounds to the nearest whole number, and halves go to the even neighbour
Print "CInt(2.5) = " & CInt(2.5)
Print "CInt(3.5) = " & CInt(3.5)
Print "CInt(2.4999) = " & CInt(2.4999)
Print "CInt(-2.5) = " & CInt(-2.5)
Print "CInt(True) = " & CInt(True)
```
```output
CInt(2.5) = 2
CInt(3.5) = 4
CInt(2.4999) = 2
CInt(-2.5) = -2
CInt(True) = -1
```

```basic runtime-error=6
' CInt rounds 2147483647.5 up to 2147483648, which no Integer can hold
Dim big As Double = 2147483647.5
Print "converting"
Print CInt(big)
```
```output
converting
```

#### See also
[[CLng]] · [[CDbl]] · [[Fix]] · [[Int]] · [[CType]]

## Circle {#ref-circle}

{{signatures Circle}}

Draws a circle with its centre at *x*, *y* and radius *r*. With `filled` left out or `True`, the circle is filled with
*color*. With `filled` `False`, only its outline is drawn.

#### Parameters
- *x*, *y* — the centre of the circle, as `Double` values in pixels, or in world units while a [[Camera]] is on.
- *r* — the radius in pixels, a `Double`.
- *color* — the colour as an `Integer`, such as `RGB(255, 200, 0)`.
- *filled* — a `Boolean` that defaults to `True`.

#### Errors
None. A radius of 0 or less, or a centre that is not a finite number, draws nothing and raises no error.

#### Remarks
- Only the low 24 bits of *color* are used. Build the colour with [[RGB]], which keeps them in the right order.
- Until the program calls [[Flip]] for the first time, drawing shows at once. After that, a drawing reaches the screen
  only at the next `Flip`.
- For an ellipse with two different radii, use [[Ellipse]].
- The chapter [[drawing-commands]] lists every shape command.

#### Example
```basic graphics title="Filled and outlined circles"
' A filled circle, an outlined circle and a small circle inside the first one
Screen 320, 180
Cls RGB(16, 24, 48)
Circle 80, 90, 50, RGB(0, 180, 120)
Circle 240, 90, 50, RGB(255, 200, 0), False
Circle 240, 90, 25, RGB(200, 60, 200)
Flip
```

#### QB mode
```syntax
Circle [Step] (*x*, *y*), *radius* [, [*color*] [, [*start*] [, [*end*] [, *aspect*]]]]
```
In a QB file, `CIRCLE` draws an outline on the screen of [[Screen]] in a palette colour.
- *start* and *end* are angles in radians, counter-clockwise from the right. A negative angle also draws a line from
  the centre to the arc.
- *aspect* is the height divided by the width. The default makes a round circle on a 4:3 screen, 5/6 in SCREEN 13.
- A negative radius or aspect raises [[rt5]]. The example of [[Screen]] draws a circle and an arc.

#### See also
[[Ellipse]] · [[Rect]] · [[Triangle]] · [[RGB]] · [[drawing-commands]]

## Class {#ref-class}

*Statement*

```syntax
[Public | Private] [MustInherit | NotInheritable] Class *name*[(Of *T*, ...)]
    [Inherits *base*]
    [Implements *interface*[, ...]]
    *members*
End Class
```

Declares a class: a reference type that groups fields, constructors, methods, properties, operators and constants. An
object is made with [[New]], and a variable holds a reference to it. Two variables can refer to the same object.

#### Parameters
- *name* — the name of the class. A `Class` may take type parameters after `Of`, as in `Class Pair(Of A, B)`.
- `Public`, `Private` — whether other modules can use the class. A class is `Private` unless it is declared `Public`.
- `MustInherit` — the class can only be a base for other classes; `New` on it is an error.
- `NotInheritable` — no other class can inherit from it.
- *base* — the class that this class extends, given by `Inherits`. It must come first in the body.
- *interface* — an interface that the class must implement, given by `Implements`.
- *members* — fields (declared with `Dim`), constructors (`Sub New`), methods (`Sub` and `Function`), properties and
  operators. `Shared` makes a member belong to the class instead of to each object.

#### Errors
- Compile error [[WB1019]] when a `Class` stands inside a `Sub`, a `Function` or a block.
- Compile error [[WB2201]] when a class inherits from itself, and [[WB2202]] when *base* is not a class.
- Compile error [[WB2204]] when the base class is `NotInheritable`.
- Compile error [[WB2205]] when `New` creates an object of a `MustInherit` class.
- Compile error [[WB2206]] when the class does not implement a member of an interface it implements.
- Compile error [[WB2207]] when a member is marked `Overrides` but no base class has a matching `Overridable` member.
- Compile error [[WB2208]] when a member hides an `Overridable` member of the base class and does not say `Overrides`.
- Compile error [[WB2210]] when `MyBase.New` is not the first statement of a constructor.
- Compile error [[WB2211]] when the base class has no constructor without parameters, and the subclass does not call
  `MyBase.New`.
- Runtime error [[rt91]] (Object variable not set) when a member is used through a variable that holds `Nothing`.

#### Remarks
- A new variable of a class type holds `Nothing` until it gets an object. `Dim memo As Note` alone gives `Nothing`.
- `Dim counter As New Counter(10)` declares the variable and creates the object in one statement.
- `Me` is the object that the code belongs to.
- `Inherits` and `Implements` must come before every member. Writing them after a member is a compile error
  ([[WB1031]]).
- Assignment copies the reference, not the object. Use [[TYPE]] when a value must be copied as a whole.
- The chapters [[classes]], [[inheritance]] and [[interfaces]] teach the class statement step by step.

#### Example
```basic
' A class groups a value with the code that works on it
Class Counter
    Private count As Integer
    Sub New(start As Integer)
        count = start
    End Sub
    Sub Tick()
        count += 1
    End Sub
    Function Value() As Integer
        Return count
    End Function
End Class
Dim clicks As New Counter(10)
clicks.Tick()
clicks.Tick()
Print "count: " & clicks.Value()
```
```output
count: 12
```

```basic runtime-error=91
' A class variable starts as Nothing; using a member of Nothing stops the program
Class Note
    Public Text As String
End Class
Dim memo As Note
Print "start"
Print memo.Text
```
```output
start
```

```basic error=WB1019
' A class belongs at the top level of the module, not inside a procedure
Sub Setup()
    Class Inner
    End Class
End Sub
```

#### See also
[[New]] · [[Me]] · [[Inherits]] · [[Implements]] · [[Interface]] · [[classes]]

## CLng {#ref-clng}

{{signatures CLng}}

Converts *x* to a `Long`, a 64-bit whole number. Like [[CInt]], it rounds the fraction half to even.

#### Parameters
- *x* — the value to convert: an `Integer`, a `Long`, a `Single`, a `Double` or a `Boolean`. An enum value is converted
  too, as its `Integer`.

#### Returns
A `Long`. A `Boolean` gives -1 for `True` and 0 for `False`.

#### Errors
- Runtime error [[rt6]] (Overflow) when the value, after rounding, does not fit in a `Long`.

#### Remarks
- Use `CLng` for values that are larger than the `Integer` range, such as populations or byte counts.
- `CLng(1e10 + 0.5)` is 10000000000, because the halfway value goes to the even neighbour.
- A `Long` is wider than an `Integer`, so `CInt` of a `Long` may overflow where `CLng` does not.

#### Example
```basic
' CLng keeps values beyond the Integer range; the halfway value rounds to the even neighbour
Print "CLng(1e10 + 0.5) = " & CLng(1e10 + 0.5)
Print "CLng(-7.5) = " & CLng(-7.5)
Dim population As Long = 3000000000
Print "population / 2 = " & CLng(population / 2)
```
```output
CLng(1e10 + 0.5) = 10000000000
CLng(-7.5) = -8
population / 2 = 1500000000
```

#### See also
[[CInt]] · [[CDbl]] · [[Long]] · [[Int]] · [[CType]]

## Close {#ref-close}

*Statement*

```syntax
Close
Close [#]*n* [, [#]*n*]...
```

In QB mode, closes the files that [[Open]] opened under the numbers *n*. `CLOSE` with no number, or `CLOSE 0`, closes
every open file.

#### Parameters
- *n* — a file number from 1 to 255. The `#` is optional.

#### Errors
- None. A number that is not open, or that lies outside 1 to 255, is ignored.

#### Remarks
- What the program wrote to a file counts in the store when the file is closed. The end of the program closes every
  file.
- After `CLOSE`, the number is free again for [[Open]] and [[FreeFile]].

#### Example
```basic
'$DIALECT: QB
' CLOSE frees number 1, so OPEN can use it again
OPEN "a.txt" FOR OUTPUT AS #1
PRINT #1, "one"
CLOSE #1
OPEN "a.txt" FOR INPUT AS #1
LINE INPUT #1, s$
CLOSE
PRINT s$
```
```output
one
```

#### See also
[[Open]] · [[FreeFile]] · [[Kill]] · [[differences]]

## Cls {#ref-cls}

{{signatures Cls}}

Clears a screen. Without an argument it clears the text console. With a colour it fills the graphics screen with that
colour, and it opens the graphics screen when that has not happened yet.

#### Parameters
- *color* — the colour to fill the graphics screen with, an `Integer` such as `RGB(16, 24, 48)`. Only the low 24 bits
  are used.

#### Errors
None.

#### Remarks
- Use `Cls` at the start of each frame of a game, before the drawing commands. The frame then starts with an empty
  screen.
- The graphics screen takes over from the text console as soon as the program opens it, as [[Screen]] does. The text
  console can be cleared at any time with a plain `Cls`.
- [[Color]] sets the text colours for the console. It does not change the graphics screen.

#### Example
```basic graphics title="Cls with a colour"
' Cls with a colour fills the graphics screen; the drawing then goes on top of it
Screen 320, 180
Cls RGB(0, 0, 64)
Rect 20, 20, 120, 60, RGB(0, 200, 0)
Flip
```

#### See also
[[Screen]] · [[Color]] · [[Flip]] · [[RGB]] · [[drawing]]

## Color {#ref-color}

{{signatures Color}}

Sets the colours of the text console: *fg* for the characters and *bg* for the background behind them. Later text uses
the new colours.

#### Parameters
- *fg* — the foreground colour, an `Integer` from 0 to 15. Left out or -1 keeps the current colour.
- *bg* — the background colour, an `Integer` from 0 to 15. Left out or -1 keeps the current colour.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *fg* or *bg* is below -1 or above 15.

#### Remarks
- The console has sixteen colour numbers, 0 to 15. Each one is used for the foreground or the background.
- `Color` changes only the text console. Graphics are coloured with [[RGB]] values instead.

#### Example
```basic
' Color sets the foreground and background of the text console
Color 15, 1
Print "white on blue"
Color 7, 0
Print "back to the default"
```
```output
white on blue
back to the default
```

```basic runtime-error=5
' Colour numbers run from 0 to 15
Color 16, 0
Print "not reached"
```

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

*Statement*

```syntax
Const *name* [As *type*] = *value* [, *name* [As *type*] = *value* ...]
```

Gives a name to a value that never changes. A constant can be declared at the top level or inside a `Sub`, a
`Function` or a block, and it is used like a variable that cannot be assigned.

#### Parameters
- *name* — the name of the constant. It can be used anywhere a value of its type can be used.
- *type* — the type of the constant. Without `As`, the type comes from the value.
- *value* — a constant expression: a literal, another constant, or an operator applied to those.

#### Errors
- Compile error [[WB2112]] when *value* is not a constant expression. A constant expression is built only from literals,
  other constants and operators on them, and from the built-in constants such as [[CRLF]]. A call to a builtin such as
  [[Millisecs]] or [[Len]] is not constant, so `Const Start = Millisecs()` gives WB2112.
- A variable named in the initializer is not visible there. The checker reports [[WB2001]] ("is not declared") at the
  name, not WB2112, so `Const Limit = n * 2` with a variable `n` fails with WB2001 and a warning that `n` is never
  used. Use a literal or another constant instead.
- Compile error [[WB2113]] when the value does not fit in the type given with `As`.
- Compile error [[WB2003]] when a program assigns a new value to the constant.
- Compile error [[WB2114]] when a constant expression divides by zero.

#### Remarks
- A `Public` constant at the top level of a module can be used by other modules. A constant inside a procedure is local
  to it.
- `True`, `False`, [[CRLF]], [[LF]], [[TAB]] and [[QUOTE]] are constants that WasBas supplies.
- The chapter [[variables]] explains constants next to variables.

#### Example
```basic
' Const names a value that stays the same
Const Lives = 3
Const Title As String = "Galaxy"
Const Bonus = Lives * 100
Print Title & ": " & Lives & " lives, bonus " & Bonus
```
```output
Galaxy: 3 lives, bonus 300
```

```basic error=WB2112
' A constant needs a value that is known when the program is compiled; a call to a builtin is not
Const Start = Millisecs()
Print "start: " & Start
```

#### See also
[[Dim]] · [[Enum]] · [[CRLF]] · [[variables]]

## Continue {#ref-continue}

*Statement*

```syntax
Continue For
Continue Do
Continue While
```

Skips the rest of the body of the innermost loop of that kind and starts its next pass. `Continue For` moves the counter
on to its next value. `Continue Do` and `Continue While` test the condition again.

#### Parameters
- `For` — the innermost `For` or `For Each` loop.
- `Do` — the innermost `Do … Loop`, with or without a condition.
- `While` — the innermost [[While]] loop.

#### Errors
- Compile error [[WB1021]] when the matching loop does not surround the statement.
- Compile error [[WB1010]] when the word after `Continue` is not `For`, `Do` or `While`.

#### Remarks
- In a `For` loop, the counter moves on to its next value before the next pass, as it does after the body ends.
- In a `Do` or `While` loop, the condition is tested again straight away. A variable that the loop changes must change
  before the `Continue`, or the loop may repeat forever. Put the step first, as the example does.
- `Continue For` inside a `Do` loop that stands inside a `For` loop leaves the `Do` loop at once and goes on with the
  next value of the `For`. The word after `Continue` picks the loop, not the nesting.
- [[Exit]] leaves a loop instead of skipping a pass.
- The chapter [[loops]] shows `Continue` in use.

#### Example
```basic
' Continue For skips the multiples of 3; Continue Do skips the even numbers
Dim n As Integer
For n = 1 To 10
    If n Mod 3 = 0 Then Continue For
    Print n;
Next
Print
Dim k As Integer
Dim odd As Integer
Do While k < 7
    k += 1
    If k Mod 2 = 0 Then Continue Do
    odd += 1
Loop
Print "odd numbers up to 7: " & odd
```
```output
 1 2 4 5 7 8 10
odd numbers up to 7: 4
```

```basic error=WB1021
' Continue For needs a For loop; this one stands inside a Do loop
Dim n As Integer
Do While n < 3
    n += 1
    Continue For
Loop
```

#### See also
[[Exit]] · [[For]] · [[Do]] · [[While]] · [[loops]]

## Cos {#ref-cos}

{{signatures Cos}}

Returns the cosine of *x*, an angle in radians. The result lies between -1 and 1.

#### Parameters
- *x* — the angle in radians, a `Double`. An `Integer` or `Long` is converted to `Double` first.

#### Returns
A `Double`.

#### Errors
None.

#### Remarks
- The angle is in radians, not degrees. A half turn is π, which is about 3.14159. [[Atn]] shows how to get π.
- `Cos(0)` is 1, and `Cos` of π is close to -1 but not exactly -1, because π itself is stored with a rounding error.
- The cosine of an angle and the sine of the same angle, [[Sin]], give the coordinates of a point on the circle of
  radius 1.
- The chapter [[math]] covers the trigonometric functions.

#### Example
```basic
' Cos takes radians; Cos(0) is 1, and Cos of pi is close to -1
Print "cos(0) = " & Cos(0)
Dim pi As Double
pi = 4 * Atn(1)
Print "cos(pi) rounded = " & Int(Cos(pi) + 0.5)
```
```output
cos(0) = 1
cos(pi) rounded = -1
```

#### See also
[[Sin]] · [[Tan]] · [[Atn]] · [[math]]

## CreateImage {#ref-createimage}

{{signatures CreateImage}}

Creates a new transparent image of *w* by *h* pixels and returns its handle, a whole number that the other image
commands use. A transparent image shows nothing until its pixels are set.

#### Parameters
- *w* — the width in pixels, an `Integer` from 1 to 2048.
- *h* — the height in pixels, an `Integer` from 1 to 2048.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *w* or *h* is outside 1 to 2048.
- Runtime error [[rt7]] (Out of memory) when the program already holds 1024 images. Free the images that it no longer
  needs with [[FreeImage]].

#### Remarks
- Set the pixels with [[SetPixel]] and read them with [[GetPixel]]. A pixel that was never set is transparent, and
  `GetPixel` reports it as -1.
- [[LoadImage]] loads a picture from the project's assets folder, and returns a handle in the same way.
- A handle is not reused after [[FreeImage]]. Each new image gets a new number.
- The chapter [[images]] builds pictures pixel by pixel.

#### Example
```basic
' CreateImage makes a transparent image; ImageWidth and ImageHeight measure it
Dim sprite As Integer
sprite = CreateImage(32, 16)
Print "width: " & ImageWidth(sprite) & ", height: " & ImageHeight(sprite)
Print "pixel 0, 0 is transparent: " & (GetPixel(sprite, 0, 0) = -1)
FreeImage sprite
```
```output
width: 32, height: 16
pixel 0, 0 is transparent: True
```

```basic runtime-error=5
' An image needs at least one pixel in each direction
Print CreateImage(0, 10)
```

#### See also
[[FreeImage]] · [[LoadImage]] · [[SetPixel]] · [[GetPixel]] · [[images]]

## CRLF {#ref-crlf}

{{signatures CRLF}}

A constant string of two characters: a carriage return followed by a line feed, the pair of characters that many text
formats use to end a line.

#### Parameters
None. `CRLF` is a constant, so it has no parentheses.

#### Errors
None.

#### Remarks
- `Len(CRLF)` is 2. The first character has code 13, and the second, [[LF]], has code 10.
- Join it with text when a text file or a message needs the two-character line end: `"first" & CRLF & "second"`.
- The built-in constants [[TAB]] and [[QUOTE]] are used in the same way.

#### Example
```basic
' CRLF is a carriage return followed by a line feed
Print "length: " & Len(CRLF)
Print "codes: " & Asc(CRLF) & " and " & Asc(Right(CRLF, 1))
```
```output
length: 2
codes: 13 and 10
```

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

{{signatures CSng}}

Converts *x* to a `Single`, a 32-bit floating-point number. The value is rounded to the precision of a `Single`, about
seven significant digits.

#### Parameters
- *x* — the value to convert: an `Integer`, a `Long`, a `Single`, a `Double` or a `Boolean`. An enum value is converted
  too, as its `Integer`.

#### Returns
A `Single`.

#### Errors
None.

#### Remarks
- A `Single` takes half the memory of a `Double`, but its precision is lower. Above 16777216 it cannot store every whole
  number: `CSng(16777217)` is 16777216.
- `CDbl(CSng(0.1))` is not exactly 0.1, because 0.1 has no exact binary form and the `Single` rounds it again.
- Use [[CDbl]] to go back to a `Double`. It keeps the value the `Single` holds.

#### Example
```basic
' CSng keeps about seven digits; the rounding shows in the comparison
Print "CSng(0.1) = " & CSng(0.1)
Print "CSng(16777217) = " & CSng(16777217)
Print "CDbl(CSng(0.1)) = 0.1 is " & (CDbl(CSng(0.1)) = 0.1)
```
```output
CSng(0.1) = 0.1
CSng(16777217) = 16777216
CDbl(CSng(0.1)) = 0.1 is False
```

#### See also
[[CDbl]] · [[CInt]] · [[CLng]] · [[types]]

## CType {#ref-ctype}

*Keyword*

```syntax
CType(*expression*, *type*)
```

Converts a value to *type* or checks that a class reference is of that class. For numbers it does the same as the
`C` conversion functions. For classes it checks the object at run time, as [[DirectCast]] does.

#### Parameters
- *expression* — the value to convert. Numbers, `Boolean` values, enum values and class references can be converted.
- *type* — the type to convert to: a numeric type, an enum, or a class or interface.

#### Returns
A value of *type*.

#### Errors
- Compile error [[WB2132]] when the conversion is not allowed, for example from a `String` to an `Integer`. Use
  [[Val]] to read a number from text.
- Runtime error [[rt13]] (Type mismatch) when *type* is a class and the object is not of that class.

#### Remarks
- Converting to a numeric type rounds in the same way as [[CInt]], [[CLng]], [[CSng]] and [[CDbl]]: `CType(3.7, Integer)`
  is 4, and `CType(True, Integer)` is -1.
- Converting an `Integer` to an enum takes the number as it is. `CType(9, Light)` gives an enum value that matches no
  member, and the program does not check it.
- `Nothing` stays `Nothing` when converted to a class.
- `CType` can be followed by a member, as in `CType(shape, Circle).Radius`.
- [[TryCast]] gives `Nothing` instead of an error when the class does not match, and it does not convert numbers.

#### Example
```basic
' CType converts numbers, Booleans and enum values
Enum Light
    Red
    Yellow
    Green = 10
End Enum
Dim lamp As Light = CType(10, Light)
Print "lamp is green: " & (lamp = Light.Green)
Print "as a number: " & CType(lamp, Integer)
Print "CType(3.7, Integer) = " & CType(3.7, Integer)
Print "CType(True, Integer) = " & CType(True, Integer)
```
```output
lamp is green: True
as a number: 10
CType(3.7, Integer) = 4
CType(True, Integer) = -1
```

```basic error=WB2132
' CType does not read numbers from text; Val does that
Dim text As String = "42"
Print CType(text, Integer)
```

> [!QBASIC]
> QBasic has no `CType`. Its conversion functions are `CINT`, `CLNG`, `CSNG` and `CDBL`, which WasBas also has. `CType`
> comes from Visual Basic .NET, where it also converts to and from enum values and classes.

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
