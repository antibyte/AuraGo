---
id: reference-r
title: Randomize to RuntimeError
summary: The entries from Randomize to RuntimeError, covering random numbers, DATA reading, array resizing, bodies, 3D drawing and rotation, Resume, returns, strings, colours and the runtime error class.
---

This part of the reference covers the entries whose names run from Randomize to RuntimeError. It includes the random
number functions, the `Read` and `Restore` pair that reads `Data` items, `ReDim`, the `Resume` statement of QB mode,
the `Return` statement, the string functions `Replace`, `Right` and `RTrim`, the colour function `RGB`, and the
`RuntimeError` class that a `Catch` receives. The 3D builtins `RemoveBody`, `RenderWorld` and `RotateEntity` take a
body away, draw the 3D world and set the rotation of an entity.

## RaiseEvent {#ref-raiseevent}

`RaiseEvent Changed(7)` invokes the registered receivers in order. The current delivery uses a snapshot. Changes to subscriptions take effect on the next delivery. A class raises its own events.

## Randomize {#ref-randomize}

{{signatures Randomize}}

Seeds the random number generator, so that [[Rnd]] gives a repeatable sequence. Without an argument, the seed comes from
the timer, so each run differs.

#### Parameters
- *seed* — optional, a `Double`. The same seed always gives the same sequence of [[Rnd]] values.

#### Errors
None.

#### Remarks
- `Randomize seed` seeds the generator, and the next [[Rnd]] values follow from that seed.
- `Randomize` without an argument seeds the generator from the timer. Use it once at the start of a game so that each run
  is different.
- A program that needs the same numbers on every run gives an explicit seed, as the example shows.

#### Example
```basic
' The same seed gives the same sequence
Randomize 42
Dim a1 As Double = Rnd()
Dim a2 As Double = Rnd()
Randomize 42
Dim b1 As Double = Rnd()
Dim b2 As Double = Rnd()
Print "same sequence: " & (a1 = b1 And a2 = b2)
```
```output
same sequence: True
```

#### See also
[[Rnd]] · [[Timer]] · [[math]]

## Read {#ref-read}

*Statement*

```syntax
Read *variable*[, *variable*...]
```

Reads the next items from the `Data` statements of the program into the variables, in order. Each variable takes one item.

#### Parameters
- *variable* — a numeric or `String` variable, array element or field. The item is converted to the type of the variable.

#### Errors
- Runtime error 4 (Out of DATA) when there is no item left to read.
- Runtime error 13 (Type mismatch) when a text item is read into a numeric variable. The item is not used up, so a later
  `Read` can read it into a `String`, as the example shows.

#### Remarks
- The items are read in the order of the `Data` statements in the program, however they are placed in the source.
- `Read` keeps a pointer to the next item. [[Restore]] moves the pointer back, to the start or to a label.
- A failed `Read` does not move the pointer, so the item that caused the error is still the next item.
- [[exceptions]] describes the `Try` statement that catches these errors.

#### Example
```basic
' Read takes items in order; a text item raises 13 and stays unread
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
```output
number 7
text seven (error 13)
number 8
error 4: Out of DATA
again 7
```

```basic runtime-error=4
' Reading past the last item is runtime error 4
Dim n As Integer
Read n
Read n
Data 1
```

#### See also
[[Restore]] · [[Data]] · [[exceptions]] · [[WB2101]]

## Rect {#ref-rect}

{{signatures Rect}}

Draws a box whose top left corner is at *x*, *y*. The box is *w* pixels wide and *h* pixels high.

#### Parameters
- *x*, *y* — the top left corner of the box, in screen pixels. They are `Double` values.
- *w*, *h* — the width and the height, in pixels. They are `Double` values.
- *color* — the colour, an `Integer` such as the one that [[RGB]] returns.
- *filled* — optional. Left out, the box is filled. `False` draws only its outline.

#### Errors
None. The statement raises no error at run time.

#### Remarks
- A box with a width or a height of 0 or less is invisible.
- Unlike [[Circle]], which takes its centre, `Rect` takes the top left corner.
- The first drawing call opens the graphics screen, unless [[Screen]] was called before it. Until then the screen is 640 x 360 pixels.
- [[drawing-commands]] describes the shape commands together, with the `filled` argument.

#### Example
```basic graphics frames=1
' A filled box, then an outlined box below it
Screen 320, 240
Cls RGB(12, 16, 28)
Rect 20, 20, 80, 50, RGB(255, 120, 90)
Rect 20, 100, 80, 50, RGB(255, 120, 90), False
Flip
```

#### See also
[[Circle]] · [[Line]] · [[PSet]] · [[RGB]] · [[Screen]] · [[drawing-commands]]

## ReDim {#ref-redim}

*Statement*

```syntax
ReDim [Preserve] *name*(*bounds*)
```

Sets the size of a dynamic array. A dynamic array is declared with no bounds, as in `Dim a() As Integer`, and `ReDim`
gives it bounds. Each `ReDim` makes new elements, and the values of the old elements are lost unless `Preserve` is given.

#### Parameters
- *name* — the dynamic array to size.
- *bounds* — the upper bound, or the lower and upper bound with `To`, such as `1 To 5`. Each bound is an `Integer`.
- `Preserve` — keeps the values of the elements whose index is in both the old and the new bounds. See [[Preserve]].

#### Errors
- Runtime error 9 (Subscript out of range) when a bound makes the array size negative, such as `ReDim a(-2)`. The array
  keeps its old size and values.

#### Remarks
- The first `ReDim` of a dynamic array sets its size. A `ReDim` can be run again to change it.
- [[Erase]] empties an array, and [[UBound]] gives the upper bound of an array.

#### Example
```basic
' A failed ReDim keeps the old array; a Preserve grows it
Dim a() As Integer
ReDim a(3)
a(3) = 33
Try
    ReDim a(-2)
Catch e As RuntimeError
    Print "redim: " & e.Number & " " & e.Message & ", ubound " & UBound(a) & ", a(3) " & a(3)
End Try
ReDim Preserve a(5)
Print "grown: " & UBound(a) & " " & a(3)
```
```output
redim: 9 Subscript out of range, ubound 3, a(3) 33
grown: 5 33
```

#### See also
[[Preserve]] · [[Erase]] · [[UBound]] · [[arrays]] · [[WB2101]]

## RemoveBody {#ref-removebody}

{{signatures RemoveBody}}

Removes the body of an entity. The entity stays where it is.

#### Parameters
- *entity* — the handle of an entity with a body.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or has no body.

#### Remarks
- The engine no longer moves the entity, and other bodies pass through it.
- [[AddBody]] can give the entity a new body, for example of another kind.
- [[FreeEntity]] removes the body together with the entity.
- The interpreter and the Node model mode forget the recorded body.

#### Example
```basic
' A crate becomes static: remove its dynamic body and add a static one
Dim crate As Integer = CreateCube()
AddBody crate, "dynamic", "box"
RemoveBody crate
AddBody crate, "static", "box"
Print "crate " & crate & " is static now"
```
```output
crate 1 is static now
```

```basic runtime-error=5
' The cube never had a body
Dim cube As Integer = CreateCube()
RemoveBody cube
```

#### See also
[[AddBody]] · [[FreeEntity]] · [[physics]]

## RemoveHandler {#ref-removehandler}

`RemoveHandler Changed, AddressOf Show` removes a matching registration. For a method, use the same receiver you used when registering.

## RenderWorld {#ref-renderworld}

{{signatures RenderWorld}}

Draws the 3D world through a camera over the whole screen.

#### Parameters
- *camera* — the handle of a camera. The default 0 uses the newest live camera.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *camera* is not a live camera, or when it is 0 and no camera
  lives.
- Runtime error [[rt73]] (Advanced feature unavailable) on a device without WebGL2.

#### Remarks
- Before it draws, `RenderWorld` moves animations and particles on by [[DeltaTime]]. It also moves the positional
  sounds and the listener to their entities.
- It opens the graphics screen. The picture has the size that [[Screen]] set, or 640 by 360 pixels, and the camera's
  view adapts to it.
- `RenderWorld` covers everything that was drawn before it in the frame. Draw the 2D parts, such as text and a score,
  after it, then call [[Flip]].
- Call it once per frame. With several cameras, pass the one to draw.
- The interpreter and the Node model mode check the camera and open the screen, but draw nothing.

#### Example
```basic no-run
' The frame loop: move, draw the world, draw the 2D score on top, show the frame
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 2, 6
LookAt cam, 0, 0, 0
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -45, 30, 0
Dim cube As Integer = CreateCube()
Dim score As Integer
Do
    TurnEntity cube, 0, 90 * DeltaTime(), 0
    score += 1
    RenderWorld cam
    DrawText 10, 10, "score " & score, RGB(255, 255, 255)
    Flip
Loop
```

```basic runtime-error=5
' A light is not a camera
Dim cam As Integer = CreateCamera()
Dim sun As Integer = CreateLight("directional")
RenderWorld sun
```

#### See also
[[CreateCamera]] · [[Flip]] · [[Camera3D.Render]] · [[3d-scenes]]

## Replace {#ref-replace}

{{signatures Replace}}

Returns a copy of *s* in which every occurrence of *find* is replaced by *replacement*. The search goes from left to right,
and the text that is replaced is not searched again.

#### Parameters
- *s* — the string to search.
- *find* — the text to look for.
- *replacement* — the text that takes its place.

#### Returns
A `String`: the new text. When *find* does not occur in *s*, the result is *s*.

#### Errors
- Runtime error 7 (Out of memory) when the result would be longer than 16777216 characters.

#### Remarks
- When *find* is an empty string, the result is *s* unchanged. An empty search would otherwise match between every
  character, so `Replace` does nothing in that case.
- The comparison is case-sensitive: `"A"` and `"a"` are different text.
- `Replace` does not change *s*, because strings are not changed in place.
- [[strings]] describes the other string functions.

#### Example
```basic
' Every "-" is replaced; an empty find string changes nothing
Print Replace("a-b-c", "-", "+")
Print Replace("aaa", "a", "bb")
Print Replace("abc", "", "x")
```
```output
a+b+c
bbbbbb
abc
```

#### See also
[[Mid]] · [[Right]] · [[InStr]] · [[strings]]

## Restore {#ref-restore}

*Statement*

```syntax
Restore
Restore *label*
```

Moves the `Read` pointer back, so that the next [[Read]] takes the first item of the `Data` statements, or the first item
after *label*.

#### Parameters
- *label* — optional, a line label that is placed before a `Data` statement.

#### Errors
None of its own. A later `Read` can raise runtime error 4 when no item is left.

#### Remarks
- `Restore` with no label moves the pointer to the first `Data` item of the program. The items of the main file come
  first, then those of the imported modules.
- `Restore` with a label moves the pointer to the items of the `Data` statement after that label.
- [[Read]] describes the reading of the items and their errors.

#### Example
```basic
' Restore starts the data again from its first item
Dim n As Integer
Read n
Read n
Restore
Read n
Print "first again: " & n
Data 7, 8
```
```output
first again: 7
```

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

*Statement*

```syntax
Return
Return *value*
```

Ends a `Sub` or a `Function` and returns to the caller. In a `Function`, `Return` gives the value that the function returns.

#### Parameters
- *value* — the value to return from a `Function`, of the function's return type. A `Return` in a `Sub` has no value.

#### Errors
- Compile error WB1022 when a `Sub` has `Return` with a value: `'Return' in a Sub cannot have a value`.
- Compile error WB1023 when a `Function` has `Return` without a value: `'Return' in a Function needs a value`.
- Compile error WB1024 when `Return` stands outside a `Sub` or a `Function`: `'Return' is only allowed inside a Sub or
  Function`.

#### Remarks
- A procedure that reaches its `End Sub` or `End Function` returns in the same way, without a `Return`. For a `Function`,
  the value is then the one last assigned to the function's name.
- `Return` leaves the procedure at once, so the statements after it do not run.
- In QB mode, `Return` always ends a `GoSub` subroutine, also inside a `Sub` or a `Function`. [[GoSub]] describes that
  form.
- [[procedures]] describes `Sub` and `Function`.

#### Example
```basic
' A Function returns its value; Return leaves at once
Function Sign(n As Integer) As Integer
    If n < 0 Then Return -1
    If n > 0 Then Return 1
    Return 0
End Function
Print Sign(-5); Sign(0); Sign(12)
```
```output
-1 0 1
```

```basic error=WB1022
' A Sub returns nothing
Sub Greet()
    Return "hello"
End Sub
```

#### See also
[[Sub]] · [[Function]] · [[GoSub]] · [[procedures]] · [[WB1022]] · [[WB1023]] · [[WB1024]]

## RGB {#ref-rgb}

{{signatures RGB}}

Returns the colour that has the red, green and blue parts given, as one whole number in the form `&HRRGGBB`.

#### Parameters
- *r* — the red part, from 0 to 255.
- *g* — the green part, from 0 to 255.
- *b* — the blue part, from 0 to 255.

#### Returns
An `Integer`: `r` times 65536, plus `g` times 256, plus `b`.

#### Errors
None.

#### Remarks
- The colour value is what the graphics commands take, such as [[PSet]] and [[Line]].
- `&HFF0000` is pure red, `&H00FF00` pure green and `&H0000FF` pure blue. `RGB(255, 0, 0)` gives the same number as `&HFF0000`.

#### Example
```basic
' The red, green and blue parts are packed into one number
Print RGB(255, 0, 0)
Print RGB(0, 255, 0)
Print RGB(0, 0, 255)
Print RGB(255, 0, 0) = &HFF0000
```
```output
 16711680
 65280
 255
True
```

#### See also
[[PSet]] · [[Line]] · [[Rect]] · [[screen]]

## Right {#ref-right}

{{signatures Right}}

Returns the last *n* characters of *s*. `Right$` is an alias of `Right` and does the same work.

#### Parameters
- *s* — the string to cut.
- *n* — the number of characters to return, as an `Integer`.

#### Returns
A `String` with the last *n* characters of *s*.

#### Errors
- Runtime error 5 (Illegal function call) when *n* is negative.

#### Remarks
- Positions and lengths count UTF-16 code units, the same units that [[Len]] counts.
- `Right` is the mirror of [[Left]], and [[Mid]] takes a part from any position.

#### Example
```basic
' Right gives the end of a string
Print Right("WasBas", 3)
Print Right$("name.bas", 4)
```
```output
Bas
.bas
```

```basic runtime-error=5
' A negative count is an illegal call
Dim n As Integer = -1
Print Right("abc", n)
```

#### See also
[[Left]] · [[Mid]] · [[Len]] · [[strings]]

## Rnd {#ref-rnd}

{{signatures Rnd}}

Returns a pseudo-random number from 0 up to, but not including, 1. With an argument, it also reseeds or repeats the
sequence.

#### Parameters
- *x* — optional, a `Double`. Its sign and value choose what `Rnd` does, as described under Remarks.

#### Returns
A `Double` in the range from 0 to 1, not including 1.

#### Errors
None.

#### Remarks
- `Rnd` with no argument gives the next number in the sequence.
- `Rnd(x)` with *x* below 0 reseeds the generator from *x* and then gives a number. The same *x* gives the same sequence.
- `Rnd(x)` with *x* equal to 0 gives the last number again, and does not advance the sequence.
- `Rnd(x)` with *x* above 0 gives the next number in the sequence.
- To get a whole number from 1 to *n*, use `Int(Rnd() * n) + 1`. [[Randomize]] sets the seed.

#### Example
```basic
' Rnd is always from 0 up to 1; a reseed repeats the values
Dim r As Double = Rnd()
Print "in range: " & (r >= 0 And r < 1)
Dim first As Double = Rnd(-7)
Dim again As Double = Rnd(-7)
Print "repeat: " & (first = again)
Dim last As Double = Rnd(0)
Print "last again: " & (last = Rnd(0))
```
```output
in range: True
repeat: True
last again: True
```

#### See also
[[Randomize]] · [[Int]] · [[math]]

## RotateEntity {#ref-rotateentity}

{{signatures RotateEntity}}

Sets the rotation of an entity to *pitch*, *yaw* and *roll* degrees, relative to its parent.

#### Parameters
- *entity* — the handle of an entity.
- *pitch* — the tilt around the X axis, in degrees. A positive pitch tips the front up.
- *yaw* — the turn around the Y axis, in degrees. A positive yaw turns the front from -Z towards -X, to the left seen
  from above.
- *roll* — the turn around the Z axis, in degrees. A positive roll lifts the right side.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The angles replace the old rotation. [[TurnEntity]] turns on from the current rotation instead.
- WasBas turns in this order: the yaw around Y, then the pitch around the turned X axis, then the roll around the turned
  Z axis. So yaw and pitch aim the front like a camera on a tripod.
- [[EntityPitch]], [[EntityYaw]] and [[EntityRoll]] read the angles back as they were set. After [[TurnEntity]],
  [[LookAt]] or [[PointEntity]], they come back in standard ranges: the pitch from -90 to 90, the yaw and the roll from
  -180 to 180.
- On an entity with a dynamic or static body, the body turns at once and wakes up. A kinematic body follows at the next
  [[PhysicsStep]].
- The interpreter and the Node model mode compute rotations exactly as the browser does.

#### Example
```basic
' A jet with its nose 10 degrees up, heading 45 degrees left, right wing 20 degrees down
Dim jet As Integer = CreatePivot()
RotateEntity jet, 10, 45, -20
Print "pitch " & CLng(EntityPitch(jet)) & ", yaw " & CLng(EntityYaw(jet)) & ", roll " & CLng(EntityRoll(jet))
```
```output
pitch 10, yaw 45, roll -20
```

#### See also
[[TurnEntity]] · [[LookAt]] · [[EntityYaw]] · [[Entity.Rotate]] · [[3d-scenes]]

## RTrim {#ref-rtrim}

{{signatures RTrim}}

Returns *s* with its trailing spaces removed. `RTrim$` is an alias of `RTrim` and does the same work.

#### Parameters
- *s* — the string to trim.

#### Returns
A `String` with no space characters at its end.

#### Errors
None.

#### Remarks
- Only the space character (code 32) is removed. A tab or a line feed at the end of *s* stays.
- `RTrim` leaves the start of the string as it is.

#### Example
```basic
' Trailing spaces go; the text inside stays
Print "[" & RTrim("abc   ") & "]"
Print "[" & RTrim$("  x  ") & "]"
```
```output
[abc]
[  x]
```

#### See also
[[Len]] · [[strings]]

## RuntimeError {#cls-runtimeerror}

*Class*

```syntax
Catch e As RuntimeError
Throw New RuntimeError(number)
```

The exception class for the runtime errors of WasBas. A runtime error that a `Try` catches arrives as a `RuntimeError`,
with its number and a message. The class inherits from `Exception`, so a `Catch` for `Exception` also catches it.

#### Remarks
- The message is the text for the number, such as `Out of DATA` for 4 or `Subscript out of range` for 9. A number that has
  no text of its own gives `Runtime error` followed by the number.
- The runtime errors that have text are 3, 4, 5, 6, 7, 9, 11, 13, 20, 28, 52, 53, 54, 55, 61, 62, 64, 67, 91 and 1000.
  Errors 3 and 20 come from `Return` and `Resume` in QB mode. Errors 52 to 67 come from the file statements of QB mode,
  from [[SaveData]], and (52 and 53) from the asset loaders.
- [[RuntimeError.Line]] and [[RuntimeError.File]] tell where the error was raised.
- A program can raise its own runtime error with `Throw New RuntimeError(number)`.
- [[exceptions]] describes the `Try` statement and the other exception classes.

#### Example
```basic
' A RuntimeError from a program carries its number and message
Try
    Throw New RuntimeError(5)
Catch e As RuntimeError
    Print "error " & e.Number & ": " & e.Message
End Try
```
```output
error 5: Illegal function call
```

#### See also
[[RuntimeError.New]] · [[RuntimeError.Number]] · [[RuntimeError.Line]] · [[RuntimeError.File]] · [[exceptions]] ·
[[Exception]] · [[runtime-errors]]

### RuntimeError.New {#cls-runtimeerror-new}

```syntax
Dim name As New RuntimeError(number)
Throw New RuntimeError(number)
```

Creates a runtime error object with the given number.

#### Parameters
- *number* — the runtime error number, an `Integer`.

#### Errors
None.

#### Remarks
- The message of the new object is the text for *number*, as listed under [[RuntimeError]].
- Creating the object raises nothing. `Throw` raises it.

#### Example
```basic
' The object holds the number and its text, and nothing is raised yet
Dim err As New RuntimeError(9)
Print err.Number & " " & err.Message
```
```output
9 Subscript out of range
```

#### See also
[[RuntimeError]] · [[RuntimeError.Number]] · [[Throw]]

### RuntimeError.Number {#cls-runtimeerror-number}

```syntax
name.Number
```

A read-only `Integer` property with the runtime error number.

#### Parameters
None. `Number` is a property, so write it without parentheses.

#### Errors
None.

#### Remarks
- The value is the number that the error was raised with, such as 13 for a type mismatch.
- A `Catch` that tests `e.Number` picks out one kind of error, as the example in [[Read]] does with `When e.Number = 13`.

#### Example
```basic
' Number tells the kinds of error apart
Dim n As Integer
Try
    Read n
Catch e As RuntimeError When e.Number = 4
    Print "no data: " & e.Number
End Try
```
```output
no data: 4
```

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
- An error raised inside the procedures of the particle engine of chapter [[particles]], or of the threads of chapter
  [[threads]], gives the line of your statement that called them, such as a [[ParticleBurst]] with a freed handle.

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
- An error raised inside the procedures of the particle engine of chapter [[particles]], or of the threads of chapter
  [[threads]], names your file: the file of the statement that called them.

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
