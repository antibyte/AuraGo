---
id: reference-t
title: TAB to TypeOf
summary: The keywords, builtins, constants and the Texture and thread classes from TAB to TypeOf, with their forms, rules and examples.
---

This part of the reference covers every keyword, builtin and prelude class whose name starts with T, from the `TAB`
constant to the `TypeOf` operator. Each entry gives the form, the rules and an example. The statements `Try`, `Type`
and `Throw` and the operators `TypeOf` and `TryCast` belong to the exception and class features of [[exceptions]] and
[[classes]]. The class `Texture` has its own entry, and one heading for each of its members.

## TAB {#ref-tab}

{{signatures TAB}}

The string that holds one horizontal tab character, the character with code 9. Use `TAB` in a string expression to put
a tab character into text.

#### Returns
A `String` of exactly one character.

#### Errors
None.

#### Remarks
- `TAB` is a constant, not a function. Write `TAB`, without parentheses.
- `Len(TAB)` is 1, and `Asc(TAB)` is 9.
- `Trim` removes spaces only, so a tab at either end of a string stays. See [[Trim]].
- The other string constants are [[CRLF]], [[LF]] and [[QUOTE]].

> [!QBASIC]
> QBasic's `TAB(n)` is a function that moves the print position to column *n* inside a `PRINT` statement. WasBas has
> no such function; `TAB` is a constant string that holds the tab character.

#### Example
```basic
' TAB is one character, the tab with code 9
Print "TAB holds " & Len(TAB) & " character with code " & Asc(TAB)
Print "Trim removes spaces but not TAB: " & Len(Trim(TAB & " x "))
```
```output
TAB holds 1 character with code 9
Trim removes spaces but not TAB: 3
```

#### See also
[[CRLF]] · [[LF]] · [[QUOTE]] · [[Asc]] · [[Trim]]

## Tan {#ref-tan}

{{signatures Tan}}

Returns the tangent of *x*, the ratio of the sine to the cosine of the angle *x*. The angle is given in radians, not
degrees.

#### Parameters
- *x* — the angle in radians, as a `Double`.

#### Returns
A `Double`.

#### Errors
None. `Tan` raises no error for any value; near an angle of 90 degrees (Pi divided by 2) the result grows very large.

#### Remarks
- `Tan(0)` is 0.
- WasBas has no `Pi` constant. `Atn(1) * 4` gives Pi, so `Atn(1) * 4 / 180` converts one degree to radians.
- `Atn` is the inverse function: for an angle between minus and plus Pi divided by 2, `Atn(Tan(x))` gives back *x*.
- The chapter [[math]] shows the other trigonometric functions with angles.

#### Example
```basic
' Tan(0) is 0, and the tangent of 0.5 radians rounds down to 546 thousandths
Print "Tan(0) = " & Tan(0)
Print "Tan(0.5) * 1000 rounded down = " & Int(Tan(0.5) * 1000)
```
```output
Tan(0) = 0
Tan(0.5) * 1000 rounded down = 546
```

#### See also
[[Atn]] · [[Sin]] · [[Cos]] · [[Sqr]] · [[math]]

## Task {#ref-task}

`Dim pending As Task(Of Integer) = Compute(21)` stores the handle returned by an [[ref-async]] function. Use [[ref-await]] to read the result. `Done` advances the queue. `IsCompleted`, `IsFaulted` and `IsCanceled` read the status. `Wait()` waits for completion. `Cancel()` requests cancellation.

### Task.New {#cls-task-new}

`New Task(Of Integer)(Function() 42)` queues a callback. An async procedure creates its task automatically.

### Task.Result {#cls-task-result}

Reads the result, waiting if necessary. Repeated reads return the stored value or raise the stored exception.

## TaskBase {#cls-taskbase}

The common base of all tasks. Use it when the result type is unimportant.

### TaskBase.Cancel {#cls-taskbase-cancel}

`pending.Cancel()` requests cancellation. A suspended task runs its cleanup when it resumes.

### TaskBase.Done {#cls-taskbase-done}

Gives the queue a turn when called from the main program and returns whether the task has finished.

### TaskBase.IsCanceled {#cls-taskbase-iscanceled}

Returns `True` if cancellation was requested before completion.

### TaskBase.IsCompleted {#cls-taskbase-iscompleted}

Returns `True` after success, failure or completed cancellation. Reading this property leaves the queue untouched.

### TaskBase.IsFaulted {#cls-taskbase-isfaulted}

Returns `True` if an exception ended the task. Read `Result` to raise the exception.

### TaskBase.Wait {#cls-taskbase-wait}

`pending.Wait()` waits for completion. Use `Await pending` to propagate a failure.

## TextSize {#ref-textsize}

{{signatures TextSize}}

Sets the size of the text that [[DrawText]] writes on the graphics screen, in pixels. Until a program calls `TextSize`,
the size is 16 pixels.

#### Parameters
- *px* — the size of the text in pixels, from 6 to 128.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *px* is below 6 or above 128. The program stops.

#### Remarks
- The size applies to every later `DrawText` call until the next `TextSize`.
- `TextSize` changes only the text that `DrawText` draws. The text that `Print` writes to the console keeps its size.
- The size is given in pixels of the graphics screen, so a size of 32 gives larger text than a size of 16.
- `TextSize` takes effect when it runs. A `DrawText` call that comes before it keeps the size that was current then.
- The chapter [[text-graphics]] explains how to place and colour text.

#### Example
```basic graphics title="Three text sizes"
Screen 320, 150
Cls RGB(16, 24, 48)
TextSize 10
DrawText 10, 10, "Ten pixels", RGB(255, 255, 255)
TextSize 20
DrawText 10, 40, "Twenty pixels", RGB(255, 200, 0)
TextSize 32
DrawText 10, 80, "Thirty-two", RGB(120, 220, 255)
Flip
```

The picture shows three lines of text. Each line is drawn after the size that belongs to it was set.

```basic runtime-error=5
' A size of 4 is below the smallest size, so the program stops at TextSize
Print "before the error"
TextSize 4
Print "this line never runs"
```
```output
before the error
```

#### See also
[[DrawText]] · [[Screen]] · [[Color]] · [[text-graphics]]

## Texture {#cls-texture}

*Class*

```syntax
Dim *name* As Texture = Texture.FromImage(*image*)
Dim *name* As Texture = Texture.Load(*path*)
```

A `Texture` holds the handle of a texture. Its shared functions make textures, and its members repeat and free them.
[[Entity.SetTexture]] and the `Map` field of [[Material]] take a `Texture`. `Texture` is part of the prelude, so a
program uses it without an `Import`.

| Member | Builtin |
|---|---|
| `Load` | [[LoadTexture]] |
| `FromImage` | [[CreateTexture]] |
| `Repeat` | [[TextureRepeat]] |
| `Free` | [[FreeTexture]] |

#### Remarks
- Texture handles are counted from 1, apart from the entity handles.
- `Free` frees the texture, but the object keeps its old handle. Using it afterwards raises runtime error [[rt5]].
- The members raise the errors of their builtins.

#### Example
```basic
' A red and white tile pattern on a wall, 6 times across and 3 times down
Dim img As Integer = CreateImage(2, 2)
SetPixel img, 0, 0, RGB(200, 60, 40)
SetPixel img, 1, 0, RGB(240, 240, 240)
SetPixel img, 0, 1, RGB(240, 240, 240)
SetPixel img, 1, 1, RGB(200, 60, 40)
Dim tiles As Texture = Texture.FromImage(img)
tiles.Repeat(6, 3)
Dim wall As Mesh = Mesh.Cube()
wall.Scale(6, 3, 0.2)
wall.SetTexture(tiles)
Print "texture " & tiles.Handle & " on wall " & wall.Handle
```
```output
texture 1 on wall 1
```

#### See also
[[CreateTexture]] · [[EntityTexture]] · [[Material]] · [[3d-look]]

### Texture.New {#cls-texture-new}

```syntax
New Texture(*handle*)
```

The constructor. It wraps the handle of an existing texture and creates no texture. The shared functions call it.

#### Parameters
- *handle* — a texture handle from [[LoadTexture]] or [[CreateTexture]], an `Integer`.

#### Returns
A new `Texture`.

#### Example
```basic
' Wrap a texture handle from CreateTexture in a Texture object
Dim img As Integer = CreateImage(1, 1)
SetPixel img, 0, 0, RGB(30, 160, 60)
Dim grass As New Texture(CreateTexture(img))
Print "grass texture " & grass.Handle
```
```output
grass texture 1
```

#### See also
[[Texture]] · [[Texture.FromImage]]

### Texture.Load {#cls-texture-load}

```syntax
Texture.Load(*path*)
```

A shared function. It loads a picture file from the assets folder with [[LoadTexture]] and returns it as a `Texture`.

#### Parameters
- *path* — the path of the file. It starts with `assets/`.

#### Errors
- Runtime error [[rt52]] for a bad path, runtime error [[rt53]] for a missing or broken file, and runtime error
  [[rt7]] when 1,024 textures are live.

#### Example
```basic runtime-error=53
' The checker has no asset files, so the file is not found
Dim wood As Texture = Texture.Load("assets/wood.png")
```

#### See also
[[LoadTexture]] · [[Texture]]

### Texture.FromImage {#cls-texture-fromimage}

```syntax
Texture.FromImage(*image*)
```

A shared function. It makes a texture from a copy of an image's pixels with [[CreateTexture]] and returns it as a
`Texture`. Later changes to the image do not change the texture.

#### Parameters
- *image* — the handle of an image from [[CreateImage]] or [[LoadImage]].

#### Errors
- Runtime error [[rt5]] when *image* is not a live image, and runtime error [[rt7]] when 1,024 textures are live.

#### See also
[[CreateTexture]] · [[Texture]]

### Texture.Handle {#cls-texture-handle}

```syntax
*texture*.Handle
```

A read-only property: the texture handle that the object holds. Pass it to builtins such as [[EntityTexture]] and
[[CreateEmitter]].

#### Returns
An `Integer`.

#### See also
[[Texture]] · [[Texture.New]]

### Texture.Repeat {#cls-texture-repeat}

```syntax
*texture*.Repeat(*u*, *v*)
```

Repeats the texture *u* times across and *v* times down, with [[TextureRepeat]].

#### Parameters
- *u*, *v* — the repeats, `Double` values above 0.

#### See also
[[TextureRepeat]] · [[Texture]]

### Texture.Free {#cls-texture-free}

```syntax
*texture*.Free()
```

Frees the texture with [[FreeTexture]]. It leaves every entity that showed it.

#### Example
```basic runtime-error=5
' A texture can be freed only once
Dim img As Integer = CreateImage(1, 1)
SetPixel img, 0, 0, RGB(255, 255, 255)
Dim white As Texture = Texture.FromImage(img)
white.Free()
white.Free()
```

#### See also
[[FreeTexture]] · [[Texture]]

## TextureRepeat {#ref-texturerepeat}

{{signatures TextureRepeat}}

Repeats a texture *u* times across and *v* times down the faces that show it.

#### Parameters
- *texture* — the handle of a texture.
- *u*, *v* — the repeats, `Double` values above 0. Fractions such as 2.5 work.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *texture* is not a live texture, or *u* or *v* is not above 0.

#### Remarks
- A new texture has a repeat of 1, 1: once across each face.
- The setting belongs to the texture, so every entity that shows it repeats it the same way. For two different
  repeats, make two textures from the same image.
- Texture coordinates beyond 0 to 1 from [[AddVertex]] repeat the picture as well.
- The interpreter and the Node model mode check the values only.

#### Example
```basic
' One board pattern 12 times along a 24 m fence
Dim img As Integer = CreateImage(2, 1)
SetPixel img, 0, 0, RGB(120, 80, 40)
SetPixel img, 1, 0, RGB(200, 160, 100)
Dim boards As Integer = CreateTexture(img)
TextureRepeat boards, 12, 1
Dim fence As Integer = CreateCube()
ScaleEntity fence, 24, 1, 0.1
EntityTexture fence, boards
Print "fence " & fence & " shows texture " & boards
```
```output
fence 1 shows texture 1
```

```basic runtime-error=5
' A repeat must be above 0
Dim img As Integer = CreateImage(1, 1)
SetPixel img, 0, 0, RGB(255, 255, 255)
Dim t As Integer = CreateTexture(img)
TextureRepeat t, 0, 1
```

#### See also
[[EntityTexture]] · [[CreateTexture]] · [[Texture.Repeat]] · [[3d-look]]

## Then {#ref-then}

*Keyword*

```syntax
If *condition* Then
    *statements*
[ElseIf *condition* Then
    *statements*]
[Else
    *statements*]
End If

If *condition* Then *statements* [Else *statements*]
```

Ends the condition of an `If` statement and starts the code that runs when the condition is true. The block form
puts the statements on the lines below `Then`. The single-line form puts them on the same line.

#### Remarks
- `Then` is required in every `If` and every `ElseIf`. A missing `Then` is compile error [[WB1010]] ("Expected 'Then'").
- After `Then` at the end of a line, the statements of the block run on the following lines, up to the next `ElseIf`,
  `Else` or `End If`.
- In the single-line form, everything after `Then` on the line belongs to the `If`. A colon joins several statements, and
  `Else` on the same line starts the other branch.
- Write `Then` on the same line as the condition. A line break before `Then` is a missing `Then`.

#### Example
```basic
' Then starts the code of both single-line and block Ifs
Dim score As Integer = 72
If score >= 50 Then Print "pass" Else Print "fail"
If score >= 90 Then Print "excellent"
If score >= 60 Then
    Print "a good score"
End If
Print "score " & score
```
```output
pass
a good score
score 72
```

#### See also
[[If]] · [[ElseIf]] · [[Else]] · [[decisions]]

## Thread {#cls-thread}

*Class*

```syntax
Dim *name* = Thread *procedure*(*arguments*)
```

A handle to a function or a Sub that runs in a thread. The statement starts the call and returns at once. The class
`Thread(Of R)` inherits the members of [[ThreadBase]]. A Function gives a `Thread(Of R)`, where *R* is its result type.
Chapter [[threads]] describes threads.

#### Parameters
- *procedure* — a module-level Function or Sub with no `ByRef` parameter. See [[WB2601]].
- *arguments* — copies of the values that the call gets.

#### Remarks
- The thread runs on a copy of the program. Its changes are not seen by the main program. See [[threads]].
- A thread handle cannot be copied into another thread. A thread cannot start another thread. See [[WB2604]].

#### Example
```basic
Function SumTo(n As Long) As Long
    Dim s As Long = 0
    Dim i As Long
    For i = 1 To n
        s += i
    Next
    Return s
End Function
Dim t = Thread SumTo(1000)
Print "sum " & t.Result
```
```output
sum 500500
```

#### See also
[[ThreadBase]] · [[ThreadError]] · [[threads]]

### Thread.Result {#cls-thread-result}

```syntax
*thread*.Result
```

A read-only property of type *R*. It waits until the thread has finished and returns the value that the thread returned.

#### Returns
The value of the thread's Function, of type *R*.

#### Errors
- A thread that failed raises a [[ThreadError]]. It carries the number, the message and the line of the original error.
- A thread that [[ThreadBase.Cancel]] stopped raises a `ThreadError` with the number 80. See [[rt80]].

#### Remarks
- The first read takes the value from the thread and keeps it. Later reads return the same object, and the value is not copied again.
- A Sub thread gives True as its result.

#### Example
```basic
Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Dim t = Thread Twice(21)
Print "result " & t.Result
```
```output
result 42
```

#### See also
[[ThreadError]] · [[ThreadBase.Wait]] · [[WaitAll]]

## ThreadBase {#cls-threadbase}

*Class*

```syntax
Dim *name* As New ThreadBase()
```

The base class of every thread handle. It holds the members that do not depend on the result type. You rarely create a
`ThreadBase` directly. Use it as the parameter type when a procedure takes any thread, as [[WaitAll]] does.

#### Remarks
- Use [[Thread]] to start a thread. A `ThreadBase` made with `New` is not connected to any thread.

#### Example
```basic
Dim none As New ThreadBase()
Print "made"
```
```output
made
```

#### See also
[[Thread]] · [[ThreadBase.Done]] · [[ThreadBase.Wait]] · [[ThreadBase.Cancel]]

### ThreadBase.New {#cls-threadbase-new}

```syntax
New ThreadBase()
```

The constructor. It takes no parameters and creates a handle that is not connected to a thread.

#### Example
```basic
Dim handle As New ThreadBase()
Print "handle ready"
```
```output
handle ready
```

#### See also
[[ThreadBase]]

### ThreadBase.Done {#cls-threadbase-done}

```syntax
*thread*.Done
```

A read-only `Boolean` property. It is True when the thread has finished, failed or been cancelled.

#### Remarks
- Each read gives other threads a turn to run, so a loop that waits with `Done` makes progress.
- The moment at which `Done` turns True is not fixed.

#### Example
```basic
Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Dim t = Thread Twice(4)
t.Wait()
Print "done " & t.Done
```
```output
done True
```

#### See also
[[ThreadBase.Wait]] · [[WaitAny]]

### ThreadBase.Wait {#cls-threadbase-wait}

```syntax
*thread*.Wait()
```

Waits until the thread has finished, failed or been cancelled. It does not raise the error of the thread. Only
[[Thread.Result]] does that.

#### Errors
- Runtime error [[rt81]] (Deadlock) when the thread can never finish. The Go interpreter reports it. A browser with real workers cannot see the deadlock, so the run waits until it is stopped.

#### Remarks
- `Wait` does not raise the error of the thread. Only [[Thread.Result]] does that.

#### Example
```basic
Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Dim t = Thread Twice(5)
t.Wait()
Print "waited " & t.Done
```
```output
waited True
```

#### See also
[[ThreadBase.Done]] · [[WaitAll]] · [[WaitAny]]

### ThreadBase.Cancel {#cls-threadbase-cancel}

```syntax
*thread*.Cancel()
```

Stops the thread at once, even inside a loop. The thread gives no value. Its `Result` raises error 80.

#### Remarks
- Cancelling a thread that has finished does nothing.

#### Example
```basic
Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Dim t = Thread Twice(50)
t.Cancel()
Try
    Print t.Result
Catch e As RuntimeError
    Print "cancelled " & e.Number & " " & e.Message
End Try
```
```output
cancelled 80 Thread was cancelled
```

#### See also
[[rt80]] · [[Thread.Result]] · [[threads]]

## ThreadError {#cls-threaderror}

*Class*

```syntax
Throw New ThreadError(*number*, *message*)
```

The error that `Result` raises when a thread failed or was cancelled. It inherits from [[RuntimeError]], so it has the
members `Number`, `Line` and `File` of that class. Its `Message` is the message of the original error.

#### Remarks
- A `Catch` clause for `ThreadError` or for `RuntimeError` receives it.
- A program may also create and throw a `ThreadError` itself, as the example shows.

#### Example
```basic
Try
    Throw New ThreadError(80, "stopped early")
Catch e As ThreadError
    Print "error " & e.Number & " " & e.Message
End Try
```
```output
error 80 stopped early
```

#### See also
[[Thread.Result]] · [[RuntimeError]] · [[threads]]

### ThreadError.New {#cls-threaderror-new}

```syntax
New ThreadError(*number* As Integer, *message* As String)
```

The constructor. *number* is the error number and *message* is the text of the error.

#### Parameters
- *number* — the error number, such as 80.
- *message* — the text that `Message` returns.

#### Example
```basic
Dim err As New ThreadError(80, "stopped early")
Print "error " & err.Number & " " & err.Message
```
```output
error 80 stopped early
```

#### See also
[[ThreadError]]

### ThreadError.Message {#cls-threaderror-message}

```syntax
*error*.Message
```

A read-only `String` property. It returns the text given to the constructor, or the message of the original error when
the error came from a thread.

#### Example
```basic
Dim err As New ThreadError(81, "no answer")
Print err.Message
```
```output
no answer
```

#### See also
[[ThreadError]] · [[ThreadError.New]]

## Throw {#ref-throw}

*Statement*

```syntax
Throw [*exception*]
```

Raises an exception. The program then continues at the first `Catch` clause that matches, in this procedure or in the
calling procedures, and runs the `Finally` clauses on the way out. Without a `Catch` clause, the program stops.

#### Parameters
- *exception* — an object of the class [[Exception]] or of a class that inherits from it, such as `New Exception("text")`.
  Leave it out inside a `Catch` clause to raise again the exception that the clause caught.

#### Errors
- Compile error [[WB2402]] when `Throw` has no value and stands outside a `Catch` clause of its procedure.
- Compile error [[WB2401]] when *exception* is not an `Exception` or a class derived from it.
- Runtime error [[rt91]] (Object variable not set) when *exception* is `Nothing`.
- An exception that no clause catches ends the program. A [[RuntimeError]] ends it with its own number. Any other
  exception ends it with runtime error [[rt1000]] (Unhandled exception) and its message.

#### Remarks
- `Throw e` inside a `Catch` clause passes the same object on. An outer clause receives that very object, and `Is`
  reports that the two are the same object.
- A bare `Throw` in a `Catch` clause raises the caught exception again. Use it when the clause has printed a message or
  done its own cleanup, and the error must still go on to an outer `Try`.
- A class that inherits from `Exception` carries its own data. Its `Sub New` passes the message to the base class with
  `MyBase.New(text)`, as the chapter [[exceptions]] shows.
- `Throw` works in procedures too. When a procedure throws, it ends at once, and the caller's `Try` receives the
  exception.
- `Throw Nothing` is not a way to end a program. It raises runtime error 91 at the `Throw`.

> [!QBASIC]
> QBasic has no `Throw` statement and no exceptions; its errors go to an `ON ERROR` handler. `Throw` works as in Visual
> Basic .NET.

#### Example
```basic
' A function throws when the amount is too large; the caller catches it
Function Withdraw(balance As Integer, amount As Integer) As Integer
    If amount > balance Then Throw New Exception("not enough money")
    Return balance - amount
End Function

Try
    Print "left: " & Withdraw(50, 20)
    Print "left: " & Withdraw(50, 80)
Catch e As Exception
    Print "error: " & e.Message
End Try
```
```output
left: 30
error: not enough money
```

#### See also
[[Try]] · [[Catch]] · [[Finally]] · [[Exception]] · [[RuntimeError]] · [[exceptions]]

## Timer {#ref-timer}

{{signatures Timer}}

Returns the time as the number of seconds since midnight, with a fraction for the parts of a second.

#### Returns
A `Double`.

#### Errors
None.

#### Remarks
- In a browser `Timer` reads the clock of the computer, so the value depends on the time of day.
- In a headless run, such as the handbook's checks, the clock is virtual. It starts at 0 and moves forward only when the
  program waits with [[Sleep]]. A test can therefore check the value exactly.
- To measure how long something takes, read `Timer` before and after it, and subtract the two values.
- For the time of each frame of a game, use [[DeltaTime]] or [[Millisecs]] instead. They count frames, not the clock.
- The chapter [[time]] explains the clock and the waiting functions.

#### Example
```basic
' Timer tells the time in seconds; Sleep moves the clock forward
Dim start As Double = Timer
Sleep 500
Print "waited " & (Timer - start) & " seconds"
```
```output
waited 0.5 seconds
```

#### See also
[[DeltaTime]] · [[Millisecs]] · [[Sleep]] · [[time]]

## To {#ref-to}

*Keyword*

```syntax
For *counter* = *start* To *end* [Step *step*]
Dim *name*(*low* To *high*) [As *type*]
ReDim [Preserve] *name*(*low* To *high*)
Case *low* To *high*
```

Separates the two ends of a range. In a `For` loop, `To` sits between the start value and the end value. In an array
bound, it sets the lowest and the highest index. In a `Select Case` clause, it gives a range of values.

#### Remarks
- In a `For` loop, the end value is included: `For n = 1 To 3` runs with 1, 2 and 3. The compiler reports a missing
  `To` as compile error [[WB1010]].
- In an array bound without `To`, the one number is the highest index, and the lowest index is 0. `Dim a(4)` has the
  indexes 0 to 4. Chapter [[arrays]] describes arrays.
- A `Case` range includes both of its ends. `Case 70 To 99` matches the values 70 and 99, and every value between them.

#### Example
```basic
' To joins the two ends of a range: in an array bound, in a loop and in Case
Dim days(1 To 3) As String
days(1) = "Mon"
days(2) = "Tue"
days(3) = "Wed"
Dim i As Integer
For i = 1 To 3
    Select Case i
        Case 1 To 2
            Print days(i) & " is early in the week"
        Case Else
            Print days(i) & " is later"
    End Select
Next
```
```output
Mon is early in the week
Tue is early in the week
Wed is later
```

#### See also
[[For]] · [[Dim]] · [[ReDim]] · [[Select]] · [[arrays]] · [[control-flow]]

## Tool {#ref-tool}

```syntax
[Public] Tool Sub *name*(*parameters*) [When *words*]
```

`Tool` marks a module-level Sub as a tool that the model can choose with [[Understand]]. A Tool Sub may be Public or Private, like any Sub. The model fills in its parameters from the text, and the Sub runs only when a call from the model passes every check. `Tool` is a contextual word: anywhere else it is an ordinary name, so a variable called `tool` keeps working.

#### Parameters
- *name* — the name of the tool. Two tools may not share a name, whatever the capitals (WB2616).
- *parameters* — the arguments the model fills in. Their types are `String`, `Boolean`, `Byte`, `SByte`, `Short`, `UShort`, `Integer`, `Long`, `Single`, `Double` and `Enum`. Arrays, objects, `ByRef`, `ParamArray` and generic types are not allowed (WB2611). `Optional` with a default makes a parameter optional for the model.
- *words* — the trigger words of [[When]].

#### Remarks
- **The description** is the block of comment lines directly above the `Tool Sub` line. A blank line ends the block. A line such as `' item: the thing to pick up` describes the parameter `item`, and every other line describes the tool. Without a description the compiler warns (WB3205).
- **Terse descriptions work best.** One sentence, then an `Also:` list of the words that users write, in each language the program expects. Do not add rules or example values. They leak into the answers, and long rule lists gave worse results in the measurements.
- **Give every number a range.** A line such as `' warp [0 To 9]: the warp factor` declares the range of the parameter. The model's value outside the range is refused, and the program falls back. A range needs a number parameter and a lower bound that is not above the upper one (WB2615).
- **Enum parameters** take the member names, ignoring case. The model copies enum values from words of the text, so members should be words that users write. Words in other languages are reached only in some cases. A program that expects German uses a `String` parameter and its own table.
- **QB mode** has no `Tool`: the compiler reports WB4103.

#### Errors
- WB2610 when `Tool` is put before something other than a module-level Sub.
- WB2611, WB2615, WB2616, WB2618 and WB2619 for the declaration rules above and for [[When]].
- WB3205 (a warning) when the description is missing.

#### Example
```basic no-run
' Takes an item. Also: grab, pick up, nimm.
' item: the thing to pick up, in the player's words
Tool Sub Take(item As String) When "take", "grab", "pick up", "nimm"
    Print "take " & item
End Sub
' Sets the ship's speed. Also: warp, speed, Geschwindigkeit.
' warp [0 To 9]: the warp factor the speaker names
Tool Sub Speed(warp As Integer)
    Print "speed " & warp
End Sub
```

#### See also
[[When]] · [[Understand]] · [[ToolCall]] · [[WB2610]] · [[WB3205]]

## ToolCall {#cls-toolcall}

*Class*

```syntax
Dim *name* As ToolCall
```

One call of a Tool Sub that [[Understand]] ran. The items of [[Understanding.Calls]] are `ToolCall` objects. The prelude makes them, so a program reads them and does not change them.

#### Example
```basic no-run
Tool Sub Take(item As String)
    Print "take " & item
End Sub
Dim u As Understanding
u = Understand("take the lantern", Take)
If u.Calls.Count > 0 Then Print u.Calls.Item(0).Arguments
```

#### See also
[[Understanding.Calls]] · [[ToolCall.Name]] · [[ToolCall.Arguments]]

### ToolCall.Name {#cls-toolcall-name}

```syntax
*call*.Name
```

A `String`: the name of the Tool Sub as it is declared, with the capitals of the declaration.

#### See also
[[ToolCall.Arguments]] · [[Tool]]

### ToolCall.Arguments {#cls-toolcall-arguments}

```syntax
*call*.Arguments
```

A `String` that reads like the call: `item = "lantern"`. Text values are in quotes, enum values are written as member names, booleans as `True` or `False`, and several arguments are separated by `, `. The arguments are sorted by parameter name, whatever the order of the parameters in the Sub or of the keys in the model's answer.

#### See also
[[ToolCall.Name]] · [[Understanding.Calls]]

## TouchCount {#ref-touchcount}

{{signatures TouchCount}}

Returns the number of touches on the screen at the moment the program reads it. A touch is a finger or a pen that
touches the screen of the browser.

#### Returns
An `Integer`.

#### Errors
None.

#### Remarks
- In a headless run, such as the handbook's checks, there is no touch. `TouchCount` is 0, and [[TouchX]] and [[TouchY]]
  return 0.
- In a browser, the touches are numbered in the order in which they started. Touch 1 is the one that started first and
  is still on the screen.
- The first touch also moves the pointer that [[MouseX]] and [[MouseY]] read, and it counts as the left mouse button for
  [[MouseDown]].
- Read `TouchCount` once per frame, and then read the positions of the touches with `TouchX` and `TouchY`.
- The chapter [[input-devices]] shows the keyboard, mouse, gamepad and touch functions together.

#### Example
```basic
' Report every touch on the screen; a headless run reports none
Dim count As Integer = TouchCount
Print "touches: " & count
Dim i As Integer
For i = 1 To count
    Print "touch " & i & " at " & TouchX(i) & "," & TouchY(i)
Next
Print "touch 1 x without a touch: " & TouchX(1)
```
```output
touches: 0
touch 1 x without a touch: 0
```

#### See also
[[TouchX]] · [[TouchY]] · [[MouseX]] · [[MouseDown]] · [[input-devices]]

## TouchX {#ref-touchx}

{{signatures TouchX}}

Returns the horizontal position of touch *i* in pixels of the graphics screen. Touch 1 is the first touch that started.

#### Parameters
- *i* — the number of the touch, from 1 to [[TouchCount]].

#### Returns
An `Integer`.

#### Errors
None. A number of a touch that does not exist returns 0 rather than an error.

#### Remarks
- The result is 0 when no graphics screen is open, and when *i* is 0, negative or larger than `TouchCount`.
- A position outside the screen is limited to the screen. A position left of the screen reads as 0, and a position right
  of it reads as the last pixel column of the screen. A screen 320 pixels wide has the columns 0 to 319.
- In a headless run there is no touch, so the result is always 0.
- [[TouchY]] gives the vertical position of the same touch.

#### Example
```basic
' Without a touch, and for a touch number that does not exist, the position is 0
Print "x: " & TouchX(1) & ", y: " & TouchY(1)
Print "touch 0 at: " & TouchX(0) & ", " & TouchY(0)
```
```output
x: 0, y: 0
touch 0 at: 0, 0
```

#### See also
[[TouchY]] · [[TouchCount]] · [[Screen]] · [[input-devices]]

## TouchY {#ref-touchy}

{{signatures TouchY}}

Returns the vertical position of touch *i* in pixels of the graphics screen. The number *i* counts the touches in the
order in which they started, exactly as for [[TouchX]].

#### Parameters
- *i* — the number of the touch, from 1 to [[TouchCount]].

#### Returns
An `Integer`.

#### Errors
None. A number of a touch that does not exist returns 0.

#### Remarks
- The result is 0 when no graphics screen is open, and when *i* does not number an existing touch.
- The value is limited to the screen. A position above the screen reads as 0, and one below it reads as the last pixel
  row of the screen. A screen 180 pixels high has the rows 0 to 179.
- Read `TouchX` and `TouchY` for the same *i* in the same frame, so that both values belong to the same touch.

#### Example
```basic
' Make a point from the first touch, which reads 0, 0 in a headless run
Dim px As Integer = TouchX(1)
Dim py As Integer = TouchY(1)
Print "the first touch is at (" & px & ", " & py & ")"
```
```output
the first touch is at (0, 0)
```

#### See also
[[TouchX]] · [[TouchCount]] · [[input-devices]]

## Transcribe {#ref-transcribe}

*Function*

```syntax
Transcribe(sound As Integer [, language As String] [, keywords As String]) As Transcript
```

Turns the speech in a sound into a [[Transcript]]: the text, the language that the engine heard and one [[Word]] for each recognised word. The call waits for the result. The model is whistle, and it runs on the device. [[StartTranscribe]] does the same in the background.

#### Parameters
- *sound* — the handle of a sound with samples: a WAV file from [[LoadSound]] or a microphone clip from [[MicRecord]]. The microphone works in the IDE and in exported apps, which run in a browser. The Go interpreter has no microphone, see the Remarks.
- *language* — `""` for automatic detection, or one of `en`, `de`, `fr`, `es`, `it`, `nl` or `pl`. Upper case and spaces around the code do not matter, so `" DE "` is German.
- *keywords* — words that the engine should expect, such as names, as a hint. `""` for none. At most 4000 UTF-16 units, the unit that [[Len]] counts in.

#### Returns
A [[Transcript]].

#### Errors
- [[rt5]] when *sound* is not a sound with samples, when it is longer than 120 seconds, when *language* is not in the list, or when *keywords* is longer than 4000 units or contains the character with code 0 (this is checked right after the length).
- [[rt7]] when 64 jobs are already live.
- [[rt92]] when the whistle model is not available and [[rt93]] when the engine fails. [[AiReason]] gives the reason.

#### Remarks
- **Sounds.** A WAV file from [[LoadSound]] works. A microphone clip from [[MicRecord]] works in the IDE and in exported apps, which run in a browser. In the Go interpreter, [[MicRecord]] returns 0, which is not a sound, so the call raises error 5. A generated sound, such as one from [[Bfxr]], has no samples and gives error 5. The sound is not changed.
- **Length.** A sound may be at most 120 seconds long. Cut a longer recording first.
- **Times.** [[Word.Start]] and [[Word.Finish]] are in seconds.
- **Silence.** A sound without speech gives an empty [[Transcript.Text]] and no words. The call still succeeds, so [[Job.Success]] is True.
- **Confidence.** [[AiConfidence]] is the mean probability of the words, and 0 with no words. [[AiReason]] is `""` after a transcribe that gave an answer.
- **Speed.** In a test, the speech model returned "Turn off the kitchen lights and set a timer for 10 minutes." with 12 timed words for a 3-second English clip, in about 1.2 s in Chrome.
- **Model.** Transcribe needs only whistle. A missing whistle model raises [[rt92]] for this call, and when the result of a [[StartTranscribe]] job is read. Calls that need other models are not affected.
- **Privacy.** Nothing leaves the device. The sound is processed on the device.

#### Example
```basic no-run
' Print the text, the language and the words of a clip, with their times
Dim snd As Integer = LoadSound("assets/speech.wav")
Dim t As Transcript = Transcribe(snd, "en", "kitchen, timer")
Print "[" & t.Text & "] " & t.Language
For Each w In t.Words
    Print w.Text & " " & w.Start & " " & w.Finish
Next
```

#### See also
[[StartTranscribe]] · [[Transcript]] · [[Word]] · [[LoadSound]] · [[AiConfidence]] · [[rt92]]

## Transcript {#cls-transcript}

*Class*

```syntax
Dim *name* As Transcript
```

The result of [[Transcribe]] and of a [[StartTranscribe]] job: the text, the language that the engine heard and the words.

#### Remarks
- **Model output.** [[Transcript.Text]] is text that a speech model wrote. A program must treat [[Transcript.Text]] and [[SceneText.Text]] as untrusted input: show it, or compare it with the program's own lists. Never run it, use it as a file name or an asset path, as an index without a range check, or as code.
- Reading the members does not call the model again.
- If a program declares its own class named `Transcript`, the program's class wins. The AI procedures still work, but their result cannot be stored in a variable declared with that name: `Dim t As Transcript = Transcribe(snd)` and `Dim j As Job(Of Transcript) = StartTranscribe(snd)` fail with WB2104, a type mismatch between two types of the same name. Reading the result directly compiles, for example `Print Transcribe(snd).Text` and `Transcribe(snd).Words.Count`. Give the own class another name.

#### Example
```basic no-run
Dim snd As Integer = LoadSound("assets/speech.wav")
Dim t As Transcript = Transcribe(snd)
Print t.Language & ": " & t.Text
```

#### See also
[[Transcribe]] · [[StartTranscribe]] · [[Word]] · [[AiConfidence]]

### Transcript.New {#cls-transcript-new}

```syntax
Dim *name* As New Transcript()
```

The constructor. It sets [[Transcript.Words]] to an empty list. [[Transcribe]] returns finished results, so a program rarely calls it. The class name is known only in a program that also uses [[Transcribe]] or [[StartTranscribe]] (or another AI procedure).

#### Example
```basic no-run
Dim t As New Transcript()
Print "words " & t.Words.Count
If t.Words.Count > 0 Then t = Transcribe(LoadSound("assets/speech.wav"))
```

#### See also
[[Transcript]]

### Transcript.Text {#cls-transcript-text}

```syntax
*transcript*.Text
```

A `String`: the spoken text with the spaces at both ends removed. It is empty for silence.

#### Example
```basic no-run
Dim snd As Integer = LoadSound("assets/speech.wav")
Dim t As Transcript = Transcribe(snd)
Print "[" & t.Text & "]"
```

#### See also
[[Transcript]] · [[Transcript.Words]]

### Transcript.Language {#cls-transcript-language}

```syntax
*transcript*.Language
```

A `String`: the language code that the engine heard, such as `en`. It is `""` when the engine gives none, for example for silence.

#### Example
```basic no-run
Dim snd As Integer = LoadSound("assets/speech.wav")
Dim t As Transcript = Transcribe(snd)
Print "heard " & t.Language
```

#### See also
[[Transcribe]] · [[Transcript.Text]]

### Transcript.Words {#cls-transcript-words}

```syntax
*transcript*.Words
```

A `List(Of Word)`: one [[Word]] for each recognised word, in the order that the engine gave them. It is empty for silence. A transcript keeps at most 1024 words; words that the engine gives beyond that are dropped.

#### Example
```basic no-run
Dim snd As Integer = LoadSound("assets/speech.wav")
Dim t As Transcript = Transcribe(snd)
Print t.Words.Count & " words"
```

#### See also
[[Word]] · [[Transcript.Text]] · [[Transcribe]]

## TranslateEntity {#ref-translateentity}

{{signatures TranslateEntity}}

Moves an entity along its parent's axes, whatever way the entity itself is turned.

#### Parameters
- *entity* — the handle of an entity.
- *x*, *y*, *z* — the distances in metres along the parent's X, Y and Z axes, `Double` values. For an entity without
  a parent, these are the world axes.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- Use it for moves that do not depend on the facing, such as wind or a conveyor belt. [[MoveEntity]] moves along the
  entity's own axes instead.
- On an entity with a dynamic or static body, the body jumps to the new place and wakes up. A kinematic body follows at
  the next [[PhysicsStep]].
- The interpreter and the Node model mode compute the move exactly as the browser does.

#### Example
```basic
' Turned to a yaw of 90 degrees, TranslateEntity still moves along the world's -Z
Dim tank As Integer = CreatePivot()
RotateEntity tank, 0, 90, 0
TranslateEntity tank, 0, 0, -5
Print "x " & EntityX(tank) & ", z " & EntityZ(tank)
```
```output
x 0, z -5
```

#### See also
[[MoveEntity]] · [[PositionEntity]] · [[Entity.Move]] · [[3d-scenes]]

## Triangle {#ref-triangle}

{{signatures Triangle}}

Draws a triangle with the corners (*x1*, *y1*), (*x2*, *y2*) and (*x3*, *y3*). The triangle is filled with the colour, or
drawn as an outline when *filled* is `False`.

#### Parameters
- *x1*, *y1* — the first corner, as `Double` values in pixels.
- *x2*, *y2* — the second corner.
- *x3*, *y3* — the third corner.
- *color* — the colour, as an `Integer` such as `RGB(255, 200, 0)`.
- *filled* — a `Boolean`. `True` fills the triangle and is the default. `False` draws only its outline.

#### Errors
None. A corner with a coordinate that is not a finite number is skipped, and the triangle is not drawn.

#### Remarks
- The three corners may be given in any order. The triangle is the same either way.
- Like the other drawing commands, `Triangle` paints the frame that nobody sees yet. The triangle is shown by the next
  [[Flip]].
- When a [[Camera]] is on, the corners are world coordinates, as for every other drawing command.
- [[SetAlpha]] and [[SetBlend]] change a triangle in the same way as every other later drawing.
- The chapter [[drawing-commands]] lists the drawing commands together.

#### Example
```basic graphics title="A filled and an outlined triangle"
Screen 320, 180
Cls RGB(16, 24, 48)
Triangle 160, 20, 60, 160, 260, 160, RGB(255, 200, 0)
Triangle 160, 60, 110, 130, 210, 130, RGB(200, 60, 40), False
Flip
```

The picture shows a large yellow triangle with a smaller red outline inside its top part.

#### See also
[[Rect]] · [[Circle]] · [[Line]] · [[Flip]] · [[drawing-commands]]

## Trim {#ref-trim}

{{signatures Trim}}

Returns *s* without its leading and its trailing spaces. Spaces inside the text stay.

#### Parameters
- *s* — the string to trim.

#### Returns
A `String`. The result is a new string, and *s* keeps its value.

#### Errors
None.

#### Remarks
- Only the space character, with code 32, is removed. A tab, a line feed or any other character stays.
- `Trim("  a b  ")` gives `"a b"`. The space between the letters stays.
- A string that holds only spaces gives the empty string.
- `Trim$` is an alias of `Trim`, with the same result.
- To remove one side only, use [[LTrim]] for the leading spaces and [[RTrim]] for the trailing spaces.

#### Example
```basic
' Trim removes the spaces at both ends; LTrim and RTrim remove one side
Dim padded As String = "   Ada Lovelace   "
Print "[" & Trim(padded) & "]"
Print "[" & LTrim(padded) & "]"
Print "[" & RTrim(padded) & "]"
Print "[" & Trim("   ") & "]"
Print "[" & Trim$(" q ") & LTrim$(" r") & RTrim$("s ") & "]"
```
```output
[Ada Lovelace]
[Ada Lovelace   ]
[   Ada Lovelace]
[]
[qrs]
```

#### See also
[[LTrim]] · [[RTrim]] · [[Len]] · [[strings]]

## True {#ref-true}

*Keyword*

```syntax
True
```

The `Boolean` value for "yes". A comparison that holds gives `True`, and `Not False` gives `True`.

#### Remarks
- As a number, `True` is -1. `CInt(True)` is -1.
- `Print` and the `&` operator write `True` as the word True, without a leading space.
- The operators `And`, `Or`, `Xor`, `Eqv` and `Imp` work on two `Boolean` values and give a `Boolean`.
- Compare [[False]], the value for "no".

> [!QBASIC]
> QBasic has no `Boolean` type and no `True` keyword; its programs often declare `CONST TRUE = -1`. WasBas keeps the
> QBasic numbers: converted to a number, `True` is -1.

#### Example
```basic
' True is -1 as a number; Xor gives True when exactly one side is True
Dim ready As Boolean = True
Print "ready is " & ready
Print "as a number: " & CInt(ready)
Print "True And False is " & (True And False)
Print "True Xor True is " & (True Xor True)
```
```output
ready is True
as a number: -1
True And False is False
True Xor True is False
```

#### See also
[[False]] · [[Boolean]] · [[Not]] · [[Xor]] · [[CInt]]

## Try … Catch … Finally … End Try {#ref-try}

*Statement*

```syntax
Try
    *statements*
[Catch [*name*] [As *type*] [When *condition*]
    *catch statements*]...
[Finally
    *final statements*]
End Try
```

Runs *statements*. When one of them fails or throws an exception, the first `Catch` clause whose type matches, and whose
`When` condition is true, handles the error. The `Finally` clause runs on every way out of the block.

#### Parameters
- *statements* — the code that may fail.
- *name* — the variable that holds the exception inside the clause. It is a new local variable of the clause, so two
  clauses may both name it `e`.
- *type* — the class of the exceptions that the clause handles. It is `Exception` or a class derived from it. Without
  `As`, a clause handles every exception.
- *condition* — a `When` filter. The clause runs only when the condition is true. Otherwise the next clause is tried.
- *catch statements* — the code that handles the error.
- *final statements* — the code that runs in every case. See [[Finally]].

#### Errors
- Compile error [[WB1013]] when the block has neither a `Catch` nor a `Finally` clause ("'Try' is missing its 'Catch or
  Finally'").
- Compile error [[WB1031]] when a `Catch` clause follows the `Finally` clause.
- Compile error [[WB2401]] when a `Catch` clause names a type that is not `Exception` or a class derived from it.
- Compile error [[WB2403]] when a `GoTo` jumps into or out of a `Try`, `Catch` or `Finally` part.
- Compile error [[WB2404]] when a `Finally` clause contains a `Return`, or an `Exit` or `Continue` that leaves it.

#### Remarks
- Runtime errors and thrown exceptions both reach the `Catch` clauses. A runtime error arrives as a [[RuntimeError]]
  object with its `Number` and `Message`. For example, a division with `\` by zero is runtime error [[rt11]], and a
  subscript outside an array is runtime error [[rt9]].
- After a `Catch` clause has run, `Err.Number` holds the number of the caught error, and `Err.Description` holds its
  message. For an exception that is not a `RuntimeError`, `Err.Number` is 1000. Both are 0 and the empty string before
  any `Catch` has run. They keep their values after the `Try` block ends.
- `Exit Try` in *statements* or in a `Catch` clause jumps to the `Finally` clause.
- The `Finally` clause runs when a clause handles an error, when no clause does, and when `Exit`, `Continue` or `Return`
  leaves the block early.
- When no clause handles an error, the `Finally` clause runs first, and then the error goes on to the next `Try` block
  outside. An error that nothing catches ends the program.
- `End`, `Stop`, the limits of a run, stack overflow ([[rt28]]) and out of memory ([[rt7]]) cannot be caught.
- A `Try` block may stand inside another. A clause that does not match passes the exception outward.
- A `Try` may have a `Finally` clause and no `Catch` clause. The error then continues outward after the cleanup.
- The chapter [[exceptions]] explains how to write your own exception classes.

> [!QBASIC]
> QBasic has no `Try` statement. Its errors are handled with `ON ERROR GOTO`. `Try`, `Catch` and `Finally` work as in
> Visual Basic .NET.

#### Example
```basic
' The first Catch whose type matches handles each error
Function Half(n As Integer) As Integer
    If n Mod 2 <> 0 Then Throw New Exception("odd number " & n)
    Return n \ 2
End Function

Dim values() As Integer = {8, 7, 0}
Dim i As Integer
For i = 0 To UBound(values)
    Try
        Print "half of " & values(i) & " is " & Half(values(i))
        Print "  zero check: " & (10 \ values(i))
    Catch e As RuntimeError
        Print "runtime error " & e.Number & ": " & e.Message
    Catch e As Exception
        Print "exception: " & e.Message
    End Try
Next
```
```output
half of 8 is 4
  zero check: 1
exception: odd number 7
half of 0 is 0
runtime error 11: Division by zero
```

#### See also
[[Catch]] · [[Finally]] · [[Throw]] · [[Exception]] · [[RuntimeError]] · [[exceptions]] · [[errors]]

## TryCast {#ref-trycast}

*Function*

```syntax
TryCast(*value*, *type*)
```

Converts *value* to the class or interface *type*, when *value* is an instance of it. When the conversion does not apply,
the result is `Nothing` and no error is raised.

#### Parameters
- *value* — an object, such as a variable of a class type. `Nothing` is also allowed.
- *type* — the class or interface to convert to.

#### Returns
A reference of type *type*, or `Nothing` when *value* is not an instance of *type*. `Nothing` stays `Nothing`.

#### Errors
- Compile error [[WB2132]] when the two types are unrelated classes, so that no object could be both, or when *value* is
  not a class or interface value.
- No runtime error. A mismatch gives `Nothing`.

#### Remarks
- To test the result, compare it with `Nothing`, as `If TryCast(pet, Dog) Is Nothing Then` does.
- [[DirectCast]] does the same conversion, but a mismatch raises runtime error [[rt13]] (Type mismatch) instead.
- [[CType]] is the general conversion. For a class value it works like `DirectCast`.
- [[TypeOf]] answers the question without the conversion, and returns a `Boolean`.
- `TryCast` also converts to an interface. The chapter [[interfaces]] shows the form.

> [!QBASIC]
> QBasic has no classes and no `TryCast`. Visual Basic .NET has the same operator, and it works in the same way.

#### Example
```basic
' TryCast gives a Dog reference, or Nothing when the object is not a Dog
Class Animal
End Class
Class Dog
    Inherits Animal
End Class

Dim pet As Animal = New Dog()
Dim asDog As Dog = TryCast(pet, Dog)
Print "as Dog: " & (asDog Is Nothing)

Dim other As Animal = New Animal()
Dim asDog2 As Dog = TryCast(other, Dog)
Print "other as Dog is Nothing: " & (asDog2 Is Nothing)
```
```output
as Dog: False
other as Dog is Nothing: True
```

#### See also
[[DirectCast]] · [[CType]] · [[TypeOf]] · [[classes]] · [[interfaces]]

## TurnEntity {#ref-turnentity}

{{signatures TurnEntity}}

Turns an entity by *pitch*, *yaw* and *roll* degrees from its current rotation, around its own axes.

#### Parameters
- *entity* — the handle of an entity.
- *pitch*, *yaw*, *roll* — the turns in degrees around the entity's own X, Y and Z axes, `Double` values.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The turns add to the current rotation. [[RotateEntity]] sets the rotation instead.
- The axes are the entity's own, so they lean with the entity. A tipped entity that turns around its own Y axis also
  rolls, as the second line of the example shows.
- For a smooth turn, use [[DeltaTime]]: `TurnEntity e, 0, 90 * DeltaTime(), 0` turns 90 degrees per second.
- Afterwards, [[EntityPitch]] gives -90 to 90, and [[EntityYaw]] and [[EntityRoll]] give -180 to 180.
- The interpreter and the Node model mode compute rotations exactly as the browser does.

#### Example
```basic
' Turns happen around the entity's own axes
Dim drone As Integer = CreatePivot()
RotateEntity drone, 0, 90, 0
TurnEntity drone, 30, 0, 0
Print "pitch " & CLng(EntityPitch(drone)) & ", yaw " & CLng(EntityYaw(drone)) & ", roll " & CLng(EntityRoll(drone))
Dim probe As Integer = CreatePivot()
RotateEntity probe, 30, 0, 0
TurnEntity probe, 0, 90, 0
Print "pitch " & CLng(EntityPitch(probe)) & ", yaw " & CLng(EntityYaw(probe)) & ", roll " & CLng(EntityRoll(probe))
```
```output
pitch 30, yaw 90, roll 0
pitch 0, yaw 90, roll 30
```

#### See also
[[RotateEntity]] · [[MoveEntity]] · [[Entity.Turn]] · [[3d-scenes]]

## Type … End Type {#ref-type}

*Statement*

```syntax
[Public] Type *name*
    *field* [(*bounds*)] As *type*
    ...
    *member*
    ...
End Type
```

Declares a record type: a value that groups named fields. A `Type` can also hold methods, a constructor `Sub New`,
properties, operators and constants. A variable of a `Type` holds the whole value, and assigning one variable to another
copies every field.

#### Parameters
- *name* — the name of the type. Use it in `Dim` like any other type name.
- *field* — the name of a field, followed by `As` and its type. A field can have a basic type, another `Type`, or an
  array with fixed bounds such as `values(1 To 3) As Integer` or dynamic bounds such as `values() As Integer`.
- *member* — a `Sub New`, `Sub`, `Function`, `Property`, `Operator` or `Const`. The chapters [[user-types]] and
  [[enums-operators]] show them.

#### Errors
- Compile error [[WB1019]] when the `Type` stands inside a `Sub` or `Function`.
- Compile error [[WB1029]] when a field has no `As` clause.
- Compile error [[WB1031]] when the `Type` has an `Inherits` clause. Only a `Class` can inherit.

#### Remarks
- `Dim p As Point` creates a record. It needs no `New`. Each field starts with the default value of its type.
- Assigning one record variable to another copies every field, including nested records and array fields. The two
  variables then stay independent.
- A record passed `ByVal` to a procedure is a copy. A record passed `ByRef` lets the procedure change the caller's
  variable.
- A method changes the variable it is called on. A constructor is called with `T(args)`, which builds a new value.
- `Public` in front of `Type` makes the type visible to the other modules of a program, as the prelude does for
  [[Vec2]] and [[Vec3]].
- A `Class` is a reference type: two variables may hold the same object. Two `Type` variables never share their values.
  The chapter [[classes]] describes classes.

> [!QBASIC]
> QBasic has `TYPE … END TYPE` records with fields. A WasBas `Type` is the same idea and can also hold methods and
> operators. Visual Basic .NET calls the same idea a `Structure`.

#### Example
```basic
' A Type groups fields into one value; copying a Type copies every field
Type Cell
    row As Integer
    column As Integer
    label As String
End Type

Dim first As Cell
first.row = 2
first.column = 5
first.label = "start"

Dim second As Cell
second = first
second.label = "goal"

Print first.label & " at " & first.row & "," & first.column
Print second.label & " at " & second.row & "," & second.column
```
```output
start at 2,5
goal at 2,5
```

#### See also
[[user-types]] · [[Class]] · [[Dim]] · [[Operator]] · [[Vec2]] · [[types]]

## TypeOf … Is {#ref-typeof}

*Operator*

```syntax
TypeOf *value* Is *type*
TypeOf *value* IsNot *type*
```

Tests whether *value* is an instance of the class or interface *type*. The result is a `Boolean`. `TypeOf` looks at the
class of the object, not at the type that the variable was declared with. It also finds instances of the classes that
inherit from *type*, and of the classes that implement it when *type* is an interface.

#### Parameters
- *value* — an object reference, or `Nothing`.
- *type* — the name of a class or interface.

#### Returns
A `Boolean`: `True` when *value* is an instance of *type*, otherwise `False`. With `IsNot` the result is the opposite.
`Nothing` is of no type, so `TypeOf` gives `False` for it, and `TypeOf … IsNot` gives `True`.

#### Errors
- Compile error [[WB2131]] when *value* is not a class, an interface or `Nothing`.
- Compile error [[WB2202]] when *type* is not a class or an interface.
- Compile error [[WB1010]] when neither `Is` nor `IsNot` follows *value*.

#### Remarks
- `TypeOf` is an expression, so it works in an `If` condition, as in `If TypeOf item Is Car Then`. Put parentheses
  around it when you print it, as in `(TypeOf item Is Car)`.
- In a larger condition `TypeOf` binds tighter than `AndAlso`, so `TypeOf a Is Car AndAlso ready` tests the class first
  and then the `Boolean`.
- [[TryCast]] also tests the class, and gives back the object converted to the class when the test succeeds.
- [[Is]] compares two references. `TypeOf` compares the class of a reference.
- The chapter [[interfaces]] uses `TypeOf` with interfaces.

> [!QBASIC]
> QBasic has no classes, so it has no `TypeOf`. Visual Basic .NET has `TypeOf … Is` with the same meaning.

#### Example
```basic
' TypeOf tests the class of an object, including the classes it inherits from
Class Vehicle
End Class
Class Car
    Inherits Vehicle
End Class

Dim v As Vehicle = New Car()
Print "is a Car: " & (TypeOf v Is Car)
Print "is a Vehicle: " & (TypeOf v Is Vehicle)
Print "not a Car: " & (TypeOf v IsNot Car)

Dim spare As Vehicle
Print "Nothing is a Car: " & (TypeOf spare Is Car)
```
```output
is a Car: True
is a Vehicle: True
not a Car: False
Nothing is a Car: False
```

#### See also
[[TryCast]] · [[Is]] · [[Nothing]] · [[classes]] · [[interfaces]]
