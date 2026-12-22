---
id: reference-f
title: False to Function
summary: The keywords, builtins and prelude procedures from False to Function, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with F, and the prelude procedures
[[FreeParticles]] and [[FreeParticleZone]] of chapter [[particles]]. Each entry gives the form, the rules and an example.

## False {#ref-false}

*Keyword*

```syntax
False
```

The `Boolean` value for "no". Every comparison that does not hold gives `False`, and every new `Boolean` variable
starts as `False`.

#### Remarks
- Converted to a number, `False` is 0 and `True` is -1. In a condition, 0 counts as false and any other number as
  true.
- `Print` and the `&` operator write `False` as the word False, without a leading space.
- `Not False` is `True`.

#### Example
```basic
' A comparison gives True or False; as a number False is 0
Dim done As Boolean
Print "a new Boolean starts as " & done
done = 3 > 5
Print "3 > 5 is " & done
Print "as a number:"; CInt(False)
Print "Not False is " & (Not False)
```
```output
a new Boolean starts as False
3 > 5 is False
as a number: 0
Not False is True
```

> [!QBASIC]
> QBasic has no `Boolean` type and no `False` keyword; its programs often declare `CONST FALSE = 0`. WasBas keeps
> the QBasic numbers: converted to a number, `False` is 0 and `True` is -1, as in Visual Basic.

#### See also
[[True]] · [[Not]] · [[Boolean]] · [[CInt]]

## FileAppend {#ref-fileappend}

{{signatures FileAppend}}

Appends UTF-8 text. Requires `files.write`.

#### Parameters
- *path* — text.
- *text* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print FileAppend("data/example.txt", "Hi")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## FileDelete {#ref-filedelete}

{{signatures FileDelete}}

Deletes one data file. Requires `files.delete`.

#### Parameters
- *path* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print FileDelete("data/example.txt")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## FileExists {#ref-fileexists}

{{signatures FileExists}}

Checks whether a project file exists. Requires `files.read`.

#### Parameters
- *path* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print FileExists("data/example.txt")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## FileList {#ref-filelist}

{{signatures FileList}}

Lists entries in a project folder. Requires `files.read`.

#### Parameters
- *path* — optional text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print FileList()
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## FileRead {#ref-fileread}

{{signatures FileRead}}

Reads a UTF-8 project file. Requires `files.read`.

#### Parameters
- *path* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print FileRead("data/example.txt")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## FileReadBytes {#ref-filereadbytes}

{{signatures FileReadBytes}}

Reads file bytes as Base64. Requires `files.read`.

#### Parameters
- *path* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print FileReadBytes("data/example.txt")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## FileWrite {#ref-filewrite}

{{signatures FileWrite}}

Atomically writes UTF-8 text. Requires `files.write`.

#### Parameters
- *path* — text.
- *text* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print FileWrite("data/example.txt", "Hi")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## FileWriteBytes {#ref-filewritebytes}

{{signatures FileWriteBytes}}

Writes Base64-encoded bytes. Requires `files.write`.

#### Parameters
- *path* — text.
- *base64* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print FileWriteBytes("data/example.txt", "SGk=")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## FillPolygon {#ref-fillpolygon}

*Sub*

```syntax
FillPolygon points, color
```

Draws a filled polygon. Its corners are the points of the array *points*, in order, and the last corner joins the first one. `FillPolygon` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *points* — an array of [[vec2]] values, in any index range. Each point is one corner.
- *color* — the colour as an `Integer` in the form `&HRRGGBB`, as [[RGB]] builds it.

#### Errors
Runtime error [[rt5]] (Illegal function call) when the array has more than 4096 points. Fewer than 3 points draw nothing.

#### Remarks
- [[Polygon]] draws only the outline of the same shape.
- The points must describe a simple polygon, whose edges do not cross. Where edges cross, the two graphics devices may fill the shape differently.
- The shape appears at the next [[Flip]], like every drawing command.
- The limit of 4096 points exists because the work to fill a polygon grows with the square of its number of points.

#### Example
```basic graphics title="A filled triangle"
' A filled triangle with its corners at the left, top and right of the screen
Screen 320, 180
Cls RGB(16, 24, 48)
Dim tri(2) As Vec2
tri(0) = Vec2(20, 150)
tri(1) = Vec2(160, 20)
tri(2) = Vec2(300, 150)
FillPolygon tri, RGB(0, 200, 120)
Flip
```

#### See also
[[Polygon]] · [[vec2]] · [[drawing-commands]]

## Finally {#ref-finally}

*Keyword*

```syntax
Try
    *statements*
[*catch clauses*]
Finally
    *final statements*
End Try
```

Starts the last clause of a `Try` block. The *final statements* run on every way out of the block: after the
*statements* finish, after a `Catch` clause has handled an error, and when `Exit`, `Continue`, `Return` or an
unhandled error leaves the block early.

#### Parameters
- *statements* — the code that may fail.
- *catch clauses* — zero or more `Catch` clauses that handle errors.
- *final statements* — code that must run in every case, such as putting back a setting that the *statements*
  changed.

#### Errors
- A `Try` block needs at least one `Catch` clause or a `Finally` clause; without both it is compile error WB1013.
- `Finally` must be the last clause. A `Catch` after it is compile error WB1031.
- `Return`, and an `Exit` or `Continue` that would leave the *final statements*, are compile error WB2404.

#### Remarks
- When no `Catch` clause of the block handles an error, the *final statements* run first. Then the error continues
  to the next `Try` outside, or ends the program.
- `Exit Try` in the *statements* or in a `Catch` clause jumps to `Finally`.
- A `Try` block may have a `Finally` clause and no `Catch` clause at all. Use this form for cleanup that must happen
  while the error itself is handled further out.

#### Example
```basic
' Finally runs whether the division works or fails
Dim divisor As Integer
For divisor = 2 To 0 Step -2
    Try
        Print "12 \ " & divisor & " = " & (12 \ divisor)
    Catch e As RuntimeError
        Print "error " & e.Number & ": " & e.Message
    Finally
        Print "done with " & divisor
    End Try
Next
```
```output
12 \ 2 = 6
done with 2
error 11: Division by zero
done with 0
```

> [!QBASIC]
> QBasic has no `Try` statement. `Try`, `Catch` and `Finally` work as in Visual Basic .NET.

#### See also
[[Try]] · [[Catch]] · [[Throw]]

## FindChild {#ref-findchild}

{{signatures FindChild}}

Returns the handle of the named node below an entity, or of an empty child when no node has that name; never 0.

#### Parameters
- *entity* — the handle of an entity, usually a model from [[LoadMesh]].
- *name* — the name of the node, a `String`. Upper and lower case do not matter.

#### Returns
An `Integer` handle. It is never 0.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.
- Runtime error [[rt7]] (Out of memory) when a new handle is needed and 50,000 entities are live.

#### Remarks
- A model file names its parts, such as `Wheel` or `Door`. A name is also found in the form that three.js stores it:
  spaces become `_`, and the characters `[ ] . : /` are left out.
- When no node has the name, `FindChild` makes an empty child below the entity. The child can be moved, and other
  entities can be attached to it, so a program can mark a point on any entity.
- The same entity and name give the same handle again while the child lives.
- A child moves with its model. Move, turn, hide or colour the child to change that part alone. [[FreeEntity]] on a
  child removes that part from the model.
- A child cannot have a body. [[CopyEntity]] of a child gives a new top-level model.
- The interpreter and the Node model mode read no model files, so they always make the empty child.

#### Example
```basic
' An empty child marks the top of a pole and moves with it
Dim pole As Integer = CreateCylinder()
Dim tip As Integer = FindChild(pole, "tip")
PositionEntity tip, 0, 1, 0
PositionEntity pole, 5, 0, 0
Print "tip " & tip & " at world x " & EntityX(tip, True) & ", y " & EntityY(tip, True)
```
```output
tip 2 at world x 5, y 1
```

```basic runtime-error=5
' The cube was freed, so it has no children to find
Dim cube As Integer = CreateCube()
FreeEntity cube
Print FindChild(cube, "lid")
```

#### See also
[[LoadMesh]] · [[Entity.Child]] · [[EntityParent]] · [[3d-look]]

## Fix {#ref-fix}

{{signatures Fix}}

Removes the fractional part of a number, so the result moves toward zero: `Fix(2.7)` is 2 and `Fix(-2.7)` is -2.

#### Parameters
- *x* — the number to cut.

#### Returns
A number of the same type as *x*. `Fix(2.7)` is the `Double` value 2, and `Fix(7)` is the `Integer` 7.

#### Errors
None.

#### Remarks
- For positive numbers `Fix` and `Int` agree. For negative numbers `Fix` moves toward zero and `Int` moves down:
  `Fix(-2.7)` is -2, `Int(-2.7)` is -3.
- To store the result in an `Integer` variable, convert it with `CInt(Fix(x))`. Assigning a `Double` to an
  `Integer` directly rounds to the nearest whole number and gives warning WB3101.

#### Example
```basic
' Fix drops the fraction; Int rounds down
Print "Fix(3.7) = " & Fix(3.7)
Print "Fix(-3.7) = " & Fix(-3.7)
Print "Int(-3.7) = " & Int(-3.7)
```
```output
Fix(3.7) = 3
Fix(-3.7) = -3
Int(-3.7) = -4
```

> [!QBASIC]
> `FIX` in QBasic and `Fix` in Visual Basic behave the same way.

#### See also
[[Int]] · [[CInt]] · [[Abs]]

## FixedStep {#ref-fixedstep}

{{signatures FixedStep}}

Returns `True` while enough frame time is saved up for one more update of *step* seconds, and uses up that time.
Placed in a `Do While FixedStep(step) … Loop`, it runs a game's updates at a fixed rate, however fast or slow the
display is.

#### Parameters
- *step* — the length of one update in seconds, such as `1 / 60`.

#### Returns
A `Boolean`.

#### Errors
Runtime error 5 (Illegal function call) when *step* is 0, negative or not a finite number.

#### Remarks
- WasBas keeps an account of frame time. Each [[Flip]] adds the time the frame took, and each call that returns
  `True` takes *step* seconds out. The account never holds more than 0.25 seconds, so after a long pause, such as a
  hidden browser tab, the game does not race through hundreds of updates.
- Before the first `Flip` the account is empty, so a game's first frame runs no update.
- On a fast display the loop runs in only some frames, on a slow one several times per frame. Either way the game
  moves at the same speed.
- A run without a display, such as the handbook's checks, counts every frame as exactly 1/60 second.

#### Example
```basic
' Thirty frames, with updates at 120 steps per second
Dim frame As Integer
Dim updates As Integer
For frame = 1 To 30
    Do While FixedStep(1 / 120)
        updates += 1
    Loop
    Flip
Next
Print "updates: " & updates
```
```output
updates: 58
```

Each frame saves 1/60 second, enough for two steps of 1/120 second. The first frame has nothing saved yet, so only the
29 frames after it run two updates each. On a real display the count follows the time that really passed.

#### See also
[[Flip]] · [[DeltaTime]] · [[SetFPS]] · [[Millisecs]]

## Flip {#ref-flip}

{{signatures Flip}}

Shows the frame drawn so far and waits until it is time for the next one.

#### Errors
None.

#### Remarks
- Drawing commands paint a frame that nobody sees yet. `Flip` puts that frame on the screen, then waits for the
  display's next refresh, or longer when `SetFPS` limits the frame rate.
- A game loop calls `Flip` once per pass, after the whole frame is drawn: clear the screen, draw everything, `Flip`.
- Until a program calls `Flip` for the first time, WasBas shows its drawing without one, so a still picture needs no
  `Flip`. Once a program has called `Flip`, the screen changes only at `Flip`.
- Each `Flip` adds the frame's duration to the time that `DeltaTime` and [[FixedStep]] read. A run without a
  display, such as the handbook's checks, counts every frame as 1/60 second.

#### Example
```basic graphics frames=30 title="A growing circle"
' Each pass draws one frame, and Flip shows it
Screen 320, 180
Dim frame As Integer
For frame = 1 To 30
    Cls RGB(16, 24, 48)
    Circle 160, 90, frame * 2, RGB(255, 200, 0)
    Flip
Next
```

The picture shows frame 30, the last one.

> [!QBASIC]
> QBasic has no `Flip`. Smooth animation there needs a second screen page and `PCOPY`; in WasBas, `Flip` does that
> work.

#### See also
[[FixedStep]] · [[Cls]] · [[SetFPS]] · [[DeltaTime]]

## FolderCreate {#ref-foldercreate}

{{signatures FolderCreate}}

Creates a folder below data. Requires `files.write`.

#### Parameters
- *path* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print FolderCreate("data/example.txt")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## For … Next {#ref-for}

*Statement*

```syntax
For *counter* = *start* To *end* [Step *step*]
    *statements*
Next [*counter*]

For *counter* As *type* = *start* To *end* [Step *step*]
    *statements*
Next [*counter*]

For Each *item* [As *type*] In *source*
    *statements*
Next [*item*]
```

Repeats statements with a counter that runs through a range of numbers. As `For Each`, it repeats them once for every
element of an array or a collection.

#### Parameters
- *counter* — a numeric variable. `As` declares a counter local to the loop. Without `As`, declare the variable before the loop.
- *start*, *end* — the first value and the limit, converted to the type of *counter*.
- *step* — the amount added after each pass, 1 when omitted. It may be negative, and with a `Single` or `Double`
  counter it may be fractional.
- *item* — the element variable of `For Each`. Without `As`, a name that is not declared yet becomes a new variable
  of the element type, which exists only inside the loop.
- *type* — the type of a new *item* variable. Each element is converted to it.
- *source* — an array of any rank, an array literal such as `{1, 2, 3}`, a `List`, or a class or TYPE with an
  `Integer` `Count` and a Default `Item` property.

#### Errors
- Compile error WB2115 when *counter* is not a numeric variable.
- Compile error WB1015 when the name after `Next` differs from the counter.
- Compile error WB2129 when `For Each` gets a *source* it cannot walk.
- Compile error WB1027 when a `For` loop starts inside a single-line `If`.
- With `Option Checked`, a counter that overflows its type raises runtime error 6 (Overflow).

#### Remarks
- *start*, *end* and *step* are evaluated once, before the first pass. Changing a variable used in them does not
  change the loop.
- The counter is tested before every pass. With a step of 0 or more the loop runs while *counter* is at most *end*;
  with a negative step, while it is at least *end*. A loop whose *start* is already past *end* runs zero times.
- After the loop ends on its own, the counter holds the first value that failed the test. After `Exit For`, it keeps
  its current value.
- The step is added to whatever the counter holds at `Next`, so assigning to the counter inside the body changes the
  passes that follow.
- `Step 0` never moves the counter: the loop runs forever unless *start* is past *end*.
- `Exit For` leaves the innermost `For` or `For Each` loop, and `Continue For` goes on with its next value.
- `For Each` walks arrays in storage order, row by row. For a collection it reads `Count` once, before the first
  pass.

#### Example
```basic
' For counts with a number; For Each visits the items of an array
Dim i As Integer
For i = 10 To 0 Step -5
    Print i;
Next i
Print
Dim planets() As String = {"Mercury", "Venus", "Earth"}
For Each planet In planets
    Print planet & " has " & Len(planet) & " letters"
Next
```
```output
 10 5 0
Mercury has 7 letters
Venus has 5 letters
Earth has 5 letters
```

> [!QBASIC]
> - QBasic's `NEXT j, i` closes two loops at once; WasBas needs one `Next` per `For`.
> - Visual Basic .NET can declare the counter in the loop, as in `For i As Integer = 1 To 10`. In WasBas, declare it
>   with `Dim` first. `For Each` does accept `As`.
> - As in QBasic, the end value and the step are evaluated only once.

#### See also
[[loops|Chapter 7: Repeating things]] · [[Do]] · [[While]] · [[Exit]] · [[Continue]]

## FrameCount {#ref-framecount}

{{signatures FrameCount}}

Counts complete frames of a sprite sheet.

#### Parameters
- *image* — a live image handle from [[CreateImage]] or [[LoadImage]].

#### Returns
An Integer.

#### Errors
Runtime error 5 for an invalid image handle.

#### Remarks
Before [[SetFrames]], the image is one complete frame. Incomplete cells at the right and bottom edges are ignored.

#### Example
```basic
Dim sheet As Integer = CreateImage(67, 25)
SetFrames sheet, 16, 12
Print FrameCount(sheet)
```
```output
 8
```

#### See also
[[images]] · [[DrawSprite]] · [[SetFrames]] · [[DrawSpriteQuad]]

## FrameHeight {#ref-frameheight}

{{signatures FrameHeight}}

Returns the height of one sprite frame in pixels.

#### Parameters
- *image* — a live image handle from [[CreateImage]] or [[LoadImage]].

#### Returns
An Integer.

#### Errors
Runtime error 5 for an invalid image handle.

#### Remarks
Before [[SetFrames]], the image is one complete frame. Incomplete cells at the right and bottom edges are ignored.

#### Example
```basic
Dim sheet As Integer = CreateImage(67, 25)
SetFrames sheet, 16, 12
Print FrameHeight(sheet)
```
```output
 12
```

#### See also
[[images]] · [[DrawSprite]] · [[SetFrames]] · [[DrawSpriteQuad]]

## FrameWidth {#ref-framewidth}

{{signatures FrameWidth}}

Returns the width of one sprite frame in pixels.

#### Parameters
- *image* — a live image handle from [[CreateImage]] or [[LoadImage]].

#### Returns
An Integer.

#### Errors
Runtime error 5 for an invalid image handle.

#### Remarks
Before [[SetFrames]], the image is one complete frame. Incomplete cells at the right and bottom edges are ignored.

#### Example
```basic
Dim sheet As Integer = CreateImage(67, 25)
SetFrames sheet, 16, 12
Print FrameWidth(sheet)
```
```output
 16
```

#### See also
[[images]] · [[DrawSprite]] · [[SetFrames]] · [[DrawSpriteQuad]]

## FreeEntity {#ref-freeentity}

{{signatures FreeEntity}}

Frees an entity with everything below it, its body and its looping sounds.

#### Parameters
- *entity* — the handle of an entity.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The handles of the entity and of every entity below it become invalid, and using one raises runtime error [[rt5]].
  Handles are not reused: the next entity gets a new number.
- The bodies of the freed entities leave the physics world. Their looping sounds from [[EmitSound]] stop, and one-shot
  sounds play to their end.
- Textures and images stay. [[FreeTexture]] and [[FreeImage]] free them.
- [[ClearWorld]] frees the whole world at once. To take an entity out of sight for a while, use [[HideEntity]], which
  keeps the handle.

#### Example
```basic
' Freeing a parent frees its child too; the next handle is new
Dim hub As Integer = CreatePivot()
Dim cube As Integer = CreateCube()
EntityParent cube, hub
FreeEntity hub
Dim fresh As Integer = CreatePivot()
Print "new handle: " & fresh
```
```output
new handle: 3
```

```basic runtime-error=5
' The cube was freed together with its parent
Dim hub As Integer = CreatePivot()
Dim cube As Integer = CreateCube()
EntityParent cube, hub
FreeEntity hub
ShowEntity cube
```

#### See also
[[ClearWorld]] · [[HideEntity]] · [[RemoveBody]] · [[3d-scenes]]

## FreeFile {#ref-freefile}

*Function*

```syntax
FreeFile
```

In QB mode, gives the lowest file number from 1 to 255 that no open file uses. Pass it to [[Open]] when the program
does not know which numbers are taken.

#### Returns
A whole number from 1 to 255.

#### Errors
- Runtime error 67 (Too many files) when all 255 numbers are open. See [[rt67]].

#### Example
```basic
'$DIALECT: QB
' FREEFILE skips the numbers that are in use
OPEN "a.txt" FOR OUTPUT AS #1
f% = FREEFILE
OPEN "b.txt" FOR OUTPUT AS #f%
PRINT "first free" + STR$(f%) + ", next free" + STR$(FREEFILE)
CLOSE
```
```output
first free 2, next free 3
```

#### See also
[[Open]] · [[Close]]

## FreeImage {#ref-freeimage}

{{signatures FreeImage}}

Frees an image and the memory it uses. Its handle becomes invalid.

#### Parameters
- *img* — a handle that `CreateImage` or `LoadImage` returned.

#### Errors
Runtime error 5 (Illegal function call) when *img* is not the handle of a live image: 0, a number that was never
returned, or an image that is already freed. Every later use of a freed handle raises the same error.

#### Remarks
- A program can hold at most 1024 images at the same time. Creating one more raises runtime error 7 (Out of memory).
  Free the images you no longer need, for example the images of a finished level.
- WasBas does not reuse handle numbers. Every new image gets the next number, even after `FreeImage`.
- All images are freed when the program ends.

#### Example
```basic
' Each pass makes a scratch image, measures it and frees it again
Dim n As Integer
Dim img As Integer
For n = 1 To 3
    img = CreateImage(16 * n, 16)
    Print "image"; img; " is"; ImageWidth(img); " pixels wide"
    FreeImage img
Next
```
```output
image 1 is 16 pixels wide
image 2 is 32 pixels wide
image 3 is 48 pixels wide
```

#### See also
[[FreeSound]] · [[CreateImage]] · [[LoadImage]] · [[ImageWidth]]

## FreeParticles {#ref-freeparticles}

*Sub*

```syntax
FreeParticles *e*
```

Removes an emitter and all its particles. Its handle becomes invalid, and its room no longer counts against the limit of 100,000 particles. `FreeParticles` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of a live emitter.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, for example when it was freed before. The error reports the line of the call.

#### Remarks
- A handle is never given out twice. A new emitter gets a new handle, so an old handle that a program kept by mistake raises error 5 instead of reaching the wrong emitter.
- Links from [[ParticleOnDeath]] and [[ParticleOnHit]] that point at the freed emitter do nothing from then on.
- Zones are not emitters: [[FreeParticleZone]] removes a zone.

#### Example
```basic
' After FreeParticles, only the particles of the other emitter are left
Dim puffs As Integer = CreateParticles(100)
Dim glints As Integer = CreateParticles(100)
ParticleBurst puffs, 30
ParticleBurst glints, 20
FreeParticles puffs
Print "left: " & ParticleCount()
Dim fresh As Integer = CreateParticles(100)
Print "new handle: " & fresh
```
```output
left: 20
new handle: 513
```

```basic runtime-error=5
' Mistake: the handle is no longer valid after the first FreeParticles
Dim puffs As Integer = CreateParticles(100)
FreeParticles puffs
FreeParticles puffs
```

#### See also
[[CreateParticles]] · [[FreeParticleZone]] · [[ParticleCount]] · [[particles]]

## FreeParticleZone {#ref-freeparticlezone}

*Sub*

```syntax
FreeParticleZone *z*
```

Removes a zone: a wind, an attractor, a ground or a wall. Its handle becomes invalid. `FreeParticleZone` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *z* — the handle of a live zone from [[ParticleWind]], [[ParticleAttractor]], [[ParticleGround]] or [[ParticleWall]].

#### Errors
Runtime error [[rt5]] (Illegal function call) when *z* is not a live zone. An emitter handle is not a zone. The error reports the line of the call.

#### Remarks
- Particles that stuck to a removed ground or wall stay where they are until they die.
- At most 64 zones are alive at once, so freeing one makes room for a new one.
- A zone handle is never given out twice.

#### Example
```basic
' The ground is removed before the drops arrive, so none of them dies
Dim drops As Integer = CreateParticles(40)
ParticleMotion drops, 100, 90, 0, 0, 0, 0
ParticleCollide drops, "die"
Dim floor As Integer = ParticleGround(5)
FreeParticleZone floor
ParticleBurst drops, 40
UpdateParticles 0.03125
UpdateParticles 0.03125
Print "drops left: " & ParticleCount(drops)
```
```output
drops left: 40
```

#### See also
[[ParticleGround]] · [[ParticleWall]] · [[ParticleWind]] · [[ParticleAttractor]] · [[MoveParticleZone]] · [[particles]]

## FreeSound {#ref-freesound}

{{signatures FreeSound}}

Stops every voice of a sound and frees it. Its handle becomes invalid.

#### Parameters
- *snd* — a handle that `LoadSound` returned.

#### Errors
Runtime error 5 (Illegal function call) when *snd* is not the handle of a live sound: 0, a number that was never
returned, or a sound that is already freed.

#### Remarks
- Freeing a sound that is playing stops it at once.
- Tones queued with `Sound` and `Beep` are not loaded sounds and need no `FreeSound`.
- Free the sound effects that the program no longer needs, for example when a level with its own sounds ends.

#### Example
```basic no-run
' Play an effect, give it a second to sound, then free it
Dim splash As Integer = LoadSound("assets/splash.wav")
PlaySound splash
Sleep 1000
FreeSound splash
Print "splash freed"
```

The program needs a sound file `assets/splash.wav` in its project, so the handbook does not run it. `FreeSound`
stops the sound, which is why the program waits a second before it frees it.

#### See also
[[FreeImage]] · [[LoadSound]] · [[PlaySound]] · [[StopSound]]

## FreeTexture {#ref-freetexture}

{{signatures FreeTexture}}

Frees a texture. Its handle becomes invalid.

#### Parameters
- *texture* — the handle of a texture from [[LoadTexture]] or [[CreateTexture]].

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *texture* is not a live texture.

#### Remarks
- The texture leaves every slot of every entity that showed it.
- Texture handles are not reused. Freeing makes room under the limit of 1,024 live textures.
- The image that a texture was made from stays. [[FreeImage]] frees it.

#### Example
```basic
' Free a texture; the next one gets a new handle
Dim img As Integer = CreateImage(4, 4)
Dim t1 As Integer = CreateTexture(img)
FreeTexture t1
Dim t2 As Integer = CreateTexture(img)
Print "first " & t1 & ", next " & t2
```
```output
first 1, next 2
```

```basic runtime-error=5
' A texture can be freed only once
Dim img As Integer = CreateImage(4, 4)
Dim t1 As Integer = CreateTexture(img)
FreeTexture t1
FreeTexture t1
```

#### See also
[[CreateTexture]] · [[LoadTexture]] · [[EntityTexture]] · [[3d-look]]

## Function {#ref-function}

*Statement*

```syntax
[{Public | Private}] Function *name*[(Of *T*, ...)]([*parameter*, ...]) As *type*
    *statements*
End Function
```

Declares a procedure that computes a value and returns it to the caller.

#### Parameters
- *name* — the name of the function. Inside the body, the bare name also stands for the result: assigning to it sets
  the value the function returns.
- *T* — the type parameters of a generic function.
- *parameter* — `[Optional] [ByVal | ByRef] name[()] As type [= default]`. Parameters are `ByVal` unless marked
  `ByRef`, and an `Optional` parameter needs a constant default.
- *type* — the type of the result.

#### Returns
The value given to `Return`, or the last value assigned to the function's name. Without either, the default value of
*type*: 0, the empty string, `False` or `Nothing`.

#### Errors
- Compile error WB2009 when `As` *type* is missing.
- Compile error WB1023 when a `Return` inside the function has no value.
- Warning WB3003 when a path through the body can end without a result.
- Runtime error 28 (Out of stack space) when a function calls itself too deeply.

#### Remarks
- Call a function inside an expression, with parentheses: `y = Square(4)`. Arguments match the parameters by
  position or by name, as in `Area(width:=3, height:=4)`.
- `Return` *value* ends the function at once with that value. `Exit Function` ends it with the value assigned so far.
- A function can stand anywhere in the file, and it runs only when it is called. It may call itself.
- Several functions may share a name when their parameter types differ. WasBas picks the right one when it compiles
  the call.
- In a module other than the main file, `Public Function` makes the function visible to other modules. Inside a
  `Class` or `TYPE`, a function is a method.
- `Function(x) x * 2`, with no name, is a lambda: a function written inside an expression.

#### Example
```basic
' Two functions: one returns with Return, one assigns to its name
Function Square(n As Integer) As Integer
    Return n * n
End Function

Function Average(a As Double, b As Double) As Double
    Average = (a + b) / 2
End Function

Dim i As Integer
For i = 1 To 4
    Print Square(i);
Next
Print
Print "average: " & Average(3, 4)
```
```output
 1 4 9 16
average: 3.5
```

> [!QBASIC]
> QBasic marks the result type of a `FUNCTION` with a suffix, as in `FUNCTION Half! (x!)`, and has no `Return` with
> a value; a function there assigns to its own name, which WasBas accepts too. `As` *type* and `Return` *value* work
> as in Visual Basic .NET.

#### See also
[[Sub]] · [[Return]] · [[Exit]] · [[Optional]] · [[ByRef]]

## Format {#ref-format}

{{signatures Format}}

Formats a number as text. For example, `Format(12.5, "F2")` produces `12.50`. The format also accepts the standard numeric forms supported by the runtime. See [[string-interpolation]].
