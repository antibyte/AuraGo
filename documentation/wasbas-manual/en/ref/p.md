---
id: reference-p
title: Paint to PSet
summary: The entries from Paint to PSet, covering the QB graphics and music statements, sound, physics stepping, picking and projection results, two 3D transforms, array resizing, the Print statement, class properties and the pixel command.
---

This part of the reference covers the entries whose names run from Paint to PSet. `Paint`, `Palette`, `Play`, `Point`
and `PReset` belong to QB mode. `Print` has the most rules, so its
entry lists the separators, the print zones and the number formats in full. `Preserve` is the option of `ReDim` that keeps
values, and `Property` declares a member that reads and writes like a field. `PhysicsGravity` and `PhysicsStep` drive
the physics world, `PickedEntity`, `PickedX`, `PickedY` and `PickedZ` read the last pick, `PointEntity` and
`PositionEntity` place 3D entities, and `ProjectedX` and `ProjectedY` read the last projection.

## Paint {#ref-paint}

*Statement*

```syntax
Paint [Step] (*x*, *y*) [, [*color*] [, *border*]]
```

In QB mode, fills the area around the point *x*, *y* with *color*. The fill spreads to the four neighbours of each
pixel and stops at pixels of the colour *border*.

#### Parameters
- *x*, *y* — the start point. With `STEP` they count from the last point.
- *color* — the palette index of the fill. The default is the foreground colour.
- *border* — the palette index that bounds the fill. The default is *color*.

#### Errors
- Runtime error 5 (Illegal function call) in SCREEN 0, or for a colour outside the mode. See [[rt5]].
- Compile error [[WB4105]] for a tile pattern: a string as the colour, or a background argument after *border*.

#### Remarks
- A pixel that already has the fill colour also stops the fill. When the start pixel has the border or the fill
  colour, or lies off the screen, nothing happens.
- The shape must be closed, or the paint leaks out to the rest of the screen.

#### Example
```basic graphics frames=1 title="A ring filled with PAINT"
'$DIALECT: QB
' Two circles make a ring; PAINT fills the space between them
SCREEN 13
CIRCLE (160, 100), 60, 15
CIRCLE (160, 100), 30, 15
PAINT (160, 60), 9, 15
```

#### See also
[[Draw]] · [[Screen]] · [[Palette]]

## Palette {#ref-palette}

*Statement*

```syntax
Palette
Palette *attribute*, *rgb*
```

In QB mode, sets the colour that the palette index *attribute* shows. `PALETTE` without arguments restores the
colours of the mode.

#### Parameters
- *attribute* — the palette index, from 0 to the number of colours of the mode minus 1.
- *rgb* — the colour as `65536 * blue + 256 * green + red`, each part from 0 to 63.

#### Errors
- Runtime error 5 (Illegal function call) in SCREEN 0, for an index outside the mode, and for a negative *rgb* or a
  part above 63. See [[rt5]].
- Compile error [[WB4105]] for `PALETTE USING`.

#### Remarks
- Pixels already drawn in that index change colour too, as on a VGA card. Changing the palette each frame animates a
  still picture.
- Each part from 0 to 63 is widened to 0 to 255 for the display.

#### Example
```basic graphics frames=1 title="Sixty-four shades of red from PALETTE"
'$DIALECT: QB
' Colours 16 to 79 become a ramp from black to red, drawn as 64 bars
SCREEN 13
FOR i% = 0 TO 63
    PALETTE 16 + i%, i%
    LINE (i% * 5, 60)-(i% * 5 + 4, 140), 16 + i%, BF
NEXT i%
```

#### See also
[[Screen]] · [[Paint]] · [[differences]]

## PdfCreate {#ref-pdfcreate}

{{signatures PdfCreate}}

Creates an offline PDF in data. Requires `pdf`.

#### Parameters
- *path* — text.
- *document* — JSON string.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print PdfCreate("data/example.txt", "{}")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## PhysicsGravity {#ref-physicsgravity}

{{signatures PhysicsGravity}}

Sets the gravity of the physics world, in metres per second squared along the world axes.

#### Parameters
- *x*, *y*, *z* — the pull of gravity, `Double` values. Gravity starts at 0, -9.81, 0, the gravity of the Earth.

#### Remarks
- Gravity pulls every dynamic body, whatever its mass. Static and kinematic bodies do not fall.
- A change wakes every dynamic body, so sleeping bodies start to fall in the new direction.
- 0, 0, 0 gives a world without weight, as in space.
- The interpreter and the Node model mode keep no simulation, so gravity has no effect there.

#### Example
```basic
' Moon gravity: the rock falls about six times slower than on the Earth
PhysicsGravity 0, -1.62, 0
Dim rock As Integer = CreateSphere()
PositionEntity rock, 0, 10, 0
AddBody rock, "dynamic", "sphere"
Print "rock " & rock & " falls slowly"
```
```output
rock 1 falls slowly
```

#### See also
[[PhysicsStep]] · [[AddBody]] · [[physics]]

## PhysicsStep {#ref-physicsstep}

{{signatures PhysicsStep}}

Moves the physics world on by *dt* seconds.

#### Parameters
- *dt* — the time in seconds, a `Double`. The default -1 uses [[DeltaTime]], the length of the last frame. Any
  negative value does the same.

#### Remarks
- The engine works in fixed steps of 1/60 second. It runs as many steps as *dt* holds, at most 5 per call, and keeps
  the rest for the next call. A rest of more than one step after 5 steps is dropped, so a long pause does not make the
  world race.
- After the steps, each dynamic body's place and turn are copied to its entity. Kinematic bodies follow their entities
  during the steps.
- Each `PhysicsStep` starts a new list of contacts. [[CollisionCount]] then gives the contacts that started during
  this call.
- Call it once per frame, before [[RenderWorld]]. A smaller *dt*, such as `DeltaTime() / 4`, gives slow motion.
- The interpreter and the Node model mode keep no simulation, so `PhysicsStep` does nothing there.

#### Example
```basic no-run
' Slow motion: the world moves at a quarter of the real speed
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 3, 8
LookAt cam, 0, 1, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -50, 30, 0
Dim floor As Integer = CreatePlane()
ScaleEntity floor, 20, 1, 20
AddBody floor, "static", "box"
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 6, 0
AddBody ball, "dynamic", "sphere"
BodyMaterial ball, 0.5, 0.8
Do
    PhysicsStep DeltaTime() / 4
    RenderWorld
    Flip
Loop
```

```basic
' One step of 1/60 second: the crate is still in the air, so no contact started
Dim floor As Integer = CreateCube()
ScaleEntity floor, 10, 0.2, 10
AddBody floor, "static", "box"
Dim crate As Integer = CreateCube()
PositionEntity crate, 0, 4, 0
AddBody crate, "dynamic", "box"
PhysicsStep 1 / 60
Print "contacts after one step: " & CollisionCount()
```
```output
contacts after one step: 0
```

#### See also
[[PhysicsGravity]] · [[CollisionCount]] · [[AddBody]] · [[physics]]

## PickedEntity {#ref-pickedentity}

{{signatures PickedEntity}}

Returns the entity that the last [[CameraPick]] hit, or 0.

#### Returns
An `Integer` handle. It is 0 when the last pick hit nothing, and before the first pick.

#### Remarks
- It repeats the result of `CameraPick`, so the pick can run in one place of the program and be read in another.
- Each `CameraPick` replaces the result, also when it hits nothing.
- The interpreter and the Node model mode never pick, so `PickedEntity` is always 0 there.

#### Example
```basic
' The camera looks into an empty world, so the pick misses
Dim cam As Integer = CreateCamera()
Dim hit As Integer = CameraPick(cam, 320, 180)
Print "hit " & hit & ", picked " & PickedEntity()
```
```output
hit 0, picked 0
```

#### See also
[[CameraPick]] · [[PickedX]] · [[EntityPickable]] · [[physics]]

## PickedX {#ref-pickedx}

{{signatures PickedX}}

Returns the world x coordinate of the point that the last [[CameraPick]] hit.

#### Returns
A `Double` in metres. It is 0 when the last pick hit nothing, and before the first pick.

#### Remarks
- The point lies on the surface of the entity that was hit. [[PickedY]] and [[PickedZ]] give the other coordinates.
- Use the point to place something where the player clicked, such as a marker on the ground.
- The interpreter and the Node model mode never pick, so the value is always 0 there.

#### Example
```basic no-run
' A click on the ground places a marker at the point that was hit
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 6, 8
LookAt cam, 0, 0, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -60, 30, 0
Dim ground As Integer = CreatePlane()
ScaleEntity ground, 20, 1, 20
Dim marker As Integer = CreateCone()
ScaleEntity marker, 0.3, 0.6, 0.3
Do
    If MouseHit(1) Then
        If CameraPick(cam, MouseX(), MouseY()) = ground Then
            PositionEntity marker, PickedX(), PickedY() + 0.3, PickedZ()
        End If
    End If
    RenderWorld
    Flip
Loop
```

#### See also
[[PickedY]] · [[PickedZ]] · [[PickedEntity]] · [[CameraPick]]

## PickedY {#ref-pickedy}

{{signatures PickedY}}

Returns the world y coordinate of the point that the last [[CameraPick]] hit.

#### Returns
A `Double` in metres. It is 0 when the last pick hit nothing, and before the first pick.

#### Remarks
- On flat ground, `PickedY` is the height of the ground. Add half the height of an object to stand it on that point.
- The interpreter and the Node model mode never pick, so the value is always 0 there.

#### Example
```basic
' A pick that misses leaves the point at 0, 0, 0
Dim cam As Integer = CreateCamera()
Dim hit As Integer = CameraPick(cam, 100, 100)
Print "hit " & hit & " at " & PickedX() & ", " & PickedY() & ", " & PickedZ()
```
```output
hit 0 at 0, 0, 0
```

#### See also
[[PickedX]] · [[PickedZ]] · [[CameraPick]]

## PickedZ {#ref-pickedz}

{{signatures PickedZ}}

Returns the world z coordinate of the point that the last [[CameraPick]] hit.

#### Returns
A `Double` in metres. It is 0 when the last pick hit nothing, and before the first pick.

#### Remarks
- [[Camera3D.Pick]] runs `CameraPick` too, so `PickedZ` also reads its point.
- The interpreter and the Node model mode never pick, so the value is always 0 there.

#### Example
```basic
' Camera3D.Pick runs CameraPick; the empty world gives no hit
Dim cam As New Camera3D(60)
Dim hit As Integer = cam.Pick(320, 180)
Print "hit " & hit & ", z " & PickedZ()
```
```output
hit 0, z 0
```

#### See also
[[PickedX]] · [[PickedY]] · [[CameraPick]]

## Play {#ref-play}

*Statement*

```syntax
Play *music*
```

In QB mode, plays the notes in the string *music*, written in QBasic's music macro language.

#### Parameters
- *music* — a string of commands. Letters may be upper or lower case, and spaces are skipped.

| Command | Effect |
|---|---|
| `A` to `G` | A note; `#` or `+` after it raises it, `-` lowers it; a number after it is its length (`C8`) |
| `N` *n* | Note number *n*, 1 to 84; `N0` is a pause |
| `P` *n* | A pause of length *n* |
| `O` *n*, `<`, `>` | Octave 0 to 6 (default 4), one octave down, one up; `O3 C` is middle C |
| `L` *n* | Default length 1 to 64, where 4 is a quarter note (default 4) |
| `T` *n* | Tempo, 32 to 255 quarter notes per minute (default 120) |
| `.` | After a note or pause: 1.5 times as long, again for each dot |
| `MN`, `ML`, `MS` | Notes sound 7/8 of their length (default), all of it, or 3/4 |
| `MF`, `MB` | Wait for the notes (default) or play them in the background |

#### Errors
- Runtime error 5 (Illegal function call) for `X`, `=`, an unknown letter, a missing or out-of-range number, and a
  note longer than one hour. Notes queued before the error still play. See [[rt5]].
- Compile error [[WB4104]] for `ON PLAY`, `PLAY ON`, `PLAY OFF` and `PLAY STOP`, and [[WB4001]] for the function
  `PLAY(n)`.

#### Remarks
- A note lasts 240000 / (tempo × length) milliseconds. `N46`, the A of octave 3, is 440 Hz.
- With `MF`, `PLAY` waits only for its own notes. With `MB` it returns at once, so a game loop keeps running. WasBas
  has no limit on the notes waiting in the background.
- The settings stay for the whole run, and they apply to `SOUND` in QB mode too (see [[Sound]]).
- An error that no `ON ERROR` handler traps is reported at a line of `@prelude/qbsound.bas`.

#### Example
```basic
'$DIALECT: QB
' Three quarter notes at tempo 120 take 1.5 seconds; MB returns at once
t0 = TIMER
PLAY "T120 L4 O3 C D E"
PRINT "foreground:" + STR$(CLNG((TIMER - t0) * 1000)) + " ms"
t0 = TIMER
PLAY "MB O4 L8 C E G > C"
PRINT "background:" + STR$(CLNG((TIMER - t0) * 1000)) + " ms"
```
```output
foreground: 1500 ms
background: 0 ms
```

#### See also
[[Sound]] · [[Timer]] · [[sound]] · [[differences]]

## PlaySound {#ref-playsound}

{{signatures PlaySound}}

Plays a sound that was loaded with `LoadSound`. The optional arguments set its volume, its pan and its pitch.

#### Parameters
- *snd* — the sound handle, an `Integer`, as returned by `LoadSound`.
- *volume* — optional, a `Double`. The volume runs from 0 to 4, and the default is 1. A value outside the range is clamped to
  it.
- *pan* — optional, a `Double`. The pan runs from -1 (left) to 1 (right), and the default is 0. A value outside the range
  is clamped.
- *pitch* — optional, a `Double`. The pitch runs from 0.25 to 4, and the default is 1. A value outside the range is clamped.

#### Errors
- Runtime error 5 (Illegal function call) when *snd* is not a live sound handle, for example when it is 0, when the sound
  was freed with `FreeSound`, or when the sound was never loaded.

#### Remarks
- `PlaySound` starts the sound and returns at once. Several sounds can play together, each with its own settings.
- `StopSound` stops every voice of a sound, and `FreeSound` stops it and makes its handle invalid. A freed handle raises
  runtime error 5 when it is used again.
- The audio is described at [[sound]].

#### Example
```basic runtime-error=5
' A handle that was never loaded is not a live sound
Dim snd As Integer = 0
PlaySound snd
```

#### See also
[[LoadSound]] · [[StopSound]] · [[FreeSound]] · [[sound]] · [[runtime-errors]]

## Point {#ref-point}

*Function*

```syntax
Point(*x*, *y*)
```

In QB mode, gives the palette index of the pixel at *x*, *y* on the graphics screen, or -1 when the point lies off the
screen.

#### Parameters
- *x*, *y* — the position, rounded like `CINT`.

#### Returns
A whole number.

#### Errors
- Runtime error 5 (Illegal function call) in SCREEN 0. See [[rt5]].
- Compile error [[WB4105]] for the form `POINT(n)` with one argument, which reads the graphics cursor in QBasic.

#### Example
```basic
'$DIALECT: QB
' Draw, read the pixels back, then show the numbers on the text console
SCREEN 13
LINE (10, 10)-(100, 60), 4, B
PSET (5, 5), 2
a% = POINT(10, 10): b% = POINT(5, 5): c% = POINT(50, 30): d% = POINT(400, 0)
SCREEN 0
PRINT "box" + STR$(a%) + ", pixel" + STR$(b%) + ", inside" + STR$(c%) + ", outside " + LTRIM$(STR$(d%))
```
```output
box 4, pixel 2, inside 0, outside -1
```

#### See also
[[PReset]] · [[Screen]]

## PointEntity {#ref-pointentity}

{{signatures PointEntity}}

Turns an entity so that its front (-Z) faces another entity.

#### Parameters
- *entity* — the handle of the entity to turn.
- *target* — the handle of the entity to face. Its position in the world counts, also when it has a parent.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when either entity does not exist.

#### Remarks
- It works for every kind of entity: cameras, lights, meshes and models alike. The entity stays upright, without roll.
- `PointEntity` turns the entity once. To follow a moving target, call it in every frame, for example for a camera that
  watches the player.
- It is [[LookAt]] with the world position of *target*. Straight above or below, the yaw is not defined.
- The interpreter and the Node model mode compute the rotation exactly as the browser does.

#### Example
```basic
' A turret at the origin aims at a target 3 m to the right and 4 m up
Dim turret As Integer = CreatePivot()
Dim target As Integer = CreateCube()
PositionEntity target, 3, 4, 0
PointEntity turret, target
Print "pitch " & CLng(EntityPitch(turret)) & ", yaw " & CLng(EntityYaw(turret)) & ", distance " & EntityDistance(turret, target)
```
```output
pitch 53, yaw -90, distance 5
```

```basic runtime-error=5
' The target was freed, so there is nothing to face
Dim turret As Integer = CreatePivot()
Dim target As Integer = CreateCube()
FreeEntity target
PointEntity turret, target
```

#### See also
[[LookAt]] · [[Entity.PointAt]] · [[EntityDistance]] · [[3d-scenes]]

## Polygon {#ref-polygon}

*Sub*

```syntax
Polygon points, color
```

Draws the outline of a polygon. Its corners are the points of the array *points*, in order, and the last corner joins the first one. `Polygon` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *points* — an array of [[vec2]] values, in any index range. Each point is one corner.
- *color* — the colour as an `Integer` in the form `&HRRGGBB`, as [[RGB]] builds it.

#### Errors
Runtime error [[rt5]] (Illegal function call) when the array has more than 4096 points. Fewer than 3 points draw nothing.

#### Remarks
- Like the other drawing commands, `Polygon` opens the graphics screen when it is the first, and the shape appears at the next [[Flip]].
- [[FillPolygon]] draws the same polygon filled with its colour.
- The points must describe a simple polygon, whose edges do not cross. Where edges cross, the two graphics devices may fill the shape differently.
- The chapter [[drawing-commands]] lists the other drawing commands.

#### Example
```basic graphics title="A triangle outline"
' Three points make a triangle, drawn as an outline
Screen 320, 180
Cls RGB(16, 24, 48)
Dim tri(2) As Vec2
tri(0) = Vec2(20, 150)
tri(1) = Vec2(160, 20)
tri(2) = Vec2(300, 150)
Polygon tri, RGB(255, 200, 0)
Flip
```

#### See also
[[FillPolygon]] · [[vec2]] · [[drawing-commands]]

## PositionEntity {#ref-positionentity}

{{signatures PositionEntity}}

Places an entity at *x*, *y*, *z* in its parent's space, or in the world when *global* is `True`.

#### Parameters
- *entity* — the handle of an entity.
- *x*, *y*, *z* — the position in metres, `Double` values.
- *global* — a `Boolean` that defaults to `False`. With `True`, *x*, *y* and *z* are world coordinates.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- For an entity without a parent, both ways are the same: the world.
- A child is placed relative to its parent, and it moves, turns and scales with the parent. [[EntityX]] with `True`
  reads the world position back.
- On an entity with a dynamic or static body, the body jumps to the new place and wakes up. A kinematic body follows at
  the next [[PhysicsStep]].
- The interpreter and the Node model mode compute positions exactly as the browser does.

#### Example
```basic
' A wheel below a car: local positions follow the car, global ones are in the world
Dim car As Integer = CreatePivot()
PositionEntity car, 10, 0, 0
Dim wheel As Integer = CreateCube()
EntityParent wheel, car, False
PositionEntity wheel, 1, 0, 0
Print "local x " & EntityX(wheel) & ", world x " & EntityX(wheel, True)
PositionEntity wheel, 4, 0, 0, True
Print "local x " & EntityX(wheel) & ", world x " & EntityX(wheel, True)
```
```output
local x 1, world x 11
local x -6, world x 4
```

#### See also
[[MoveEntity]] · [[TranslateEntity]] · [[EntityX]] · [[Entity.Position]] · [[3d-scenes]]

## Preserve {#ref-preserve}

*Keyword*

```syntax
ReDim Preserve *name*(*bounds*)
```

The `Preserve` option of `ReDim` changes the size of a dynamic array and keeps the values that still have an index in
the new size.

#### Parameters
- *name* — the dynamic array to resize. Its bounds are given as in a `ReDim` without `Preserve`, as in `ReDim Preserve a(1 To 5)`.

#### Remarks
- Each element whose index lies in both the old and the new bounds keeps its value. The check is made for every dimension,
  so a two-dimensional array keeps the elements that are inside the new size on both axes.
- Elements that are outside the new bounds are dropped. Elements that are new are set to the default value of the type,
  which is 0 for a number and an empty string for a `String`.
- The lower bound can change. The values are matched by index, so after `ReDim Preserve a(2 To 4)` the old element 2 is
  still element 2.
- A `ReDim` without `Preserve` gives the array new bounds and new values.
- The examples use a dynamic array, which is declared without bounds, as in `Dim a() As Integer`.
- [[erase]] empties a dynamic array, and [[arrays]] describes the array forms.

#### Example
```basic
' Preserve keeps the values that have an index in the new bounds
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
```
```output
 10 20 30 0 0
 20 30 0
```

```basic
' A two-dimensional array keeps its elements by index on both axes
Dim m(,) As Integer
Dim r As Integer, c As Integer
ReDim m(1, 1)
For r = 0 To 1
    For c = 0 To 1
        m(r, c) = (r + 1) * 10 + c + 1
    Next
Next
ReDim Preserve m(2, 2)
For r = 0 To 2
    For c = 0 To 2
        Print m(r, c);
    Next
    Print
Next
```
```output
 11 12 0
 21 22 0
 0 0 0
```

#### See also
[[ReDim]] · [[Erase]] · [[UBound]] · [[arrays]]

## PReset {#ref-preset}

*Statement*

```syntax
PSet [Step] (*x*, *y*) [, *color*]
PReset [Step] (*x*, *y*) [, *color*]
```

In QB mode, `PSET` sets the pixel at *x*, *y* to *color*. `PRESET` does the same, with the background colour as its
default. Both move the last point to *x*, *y*.

#### Parameters
- *x*, *y* — the point, rounded like `CINT`. With `STEP` they count from the last point. A point off the screen is
  skipped.
- *color* — a palette index of the mode. `PSET` uses the foreground colour of `COLOR` by default, and `PRESET` the
  background colour.

#### Errors
- Runtime error 5 (Illegal function call) in SCREEN 0, or for a colour outside the mode. See [[rt5]].

#### Remarks
- `PSet x, y, color` in the default dialect takes an [[RGB]] colour. See [[PSet]].
- A release build sets all 64000 pixels of SCREEN 13 in a few milliseconds, so a pixel effect can redraw the whole
  screen in every frame. The QB demos of the examples gallery do that.

#### Example
```basic graphics frames=1 title="A colour square drawn pixel by pixel"
'$DIALECT: QB
' Every pixel of a 64 by 64 square takes its colour from the SCREEN 13 palette; PRESET clears one
SCREEN 13
FOR y% = 0 TO 63
    FOR x% = 0 TO 63
        PSET (128 + x%, 68 + y%), 32 + (x% \ 8) * 3 + y% \ 22
    NEXT x%
NEXT y%
PRESET (160, 100)
```

#### See also
[[Point]] · [[Screen]] · [[PSet]]

## Print {#ref-print}

*Statement*

```syntax
Print [*item*][*separator* *item*]... [;|,]
? [*item*]...
Print Using *format*; *item* [; *item*]... [;]
```

Writes its items to the console, one after another. A `;` between items joins them with no space. A `,` moves to the next
print zone. A line ends with a newline, unless the statement ends with `;` or `,`. `?` is an alias of `Print`.

#### Parameters
- *item* — any expression of a type that can be written as text: a `String`, a number or a `Boolean`. A value of another
  type, such as a class object, is compile error WB2101.
- *separator* — `;` or `,`, as described under Remarks.

#### Remarks
- **Items with `;`** are written one after another, with nothing added between them. A number that is not negative has a
  leading space, so `Print 1; 2; 3` shows ` 1 2 3`, and `Print -1; -2; -3` shows `-1-2-3`.
- **Items with `,`** move the cursor to the next print zone. The zones are 14 columns wide and start at columns 1, 15, 29,
  43, 57, 71, and so on. The text of the item is written from the start of the zone, and the rest of the zone is spaces.
- **A zone past the end of the screen** starts a new line. The screen is 80 columns wide, so a comma after the zone at
  column 71 goes to a new line, because the next zone at column 85 is past the edge.
- **A trailing `;` or `,`** keeps the cursor on the same line, so the next `Print` continues it. A trailing `,` pads the
  line to the next zone, and an empty item between two commas pads one more zone.
- **A `Print` with no items** writes only the newline. `Print` with `;` at the end and a following `Print` on the same
  line is the way to build a line in parts.
- **Strings** are written as they are, with no space added. A line feed inside a string (`LF`, as in `"a" & LF & "b"`)
  starts a new line.
- **Numbers** are written in their shortest form that reads back as the same value, with a leading space when they are not
  negative. [[Str]] writes the same digits without the leading space, and the `&` operator uses the `Str` rule, so
  `"n=" & 5` gives `n=5`.
- **Integers and Longs** are written with all their digits: `Print 2147483647` shows ` 2147483647`, and `Print -2147483647 - 1`
  shows `-2147483648`.
- **Doubles** are written in fixed form when the decimal exponent is from -5 to 15, so `1e15` shows ` 1000000000000000`.
  Outside that range they use E-notation with a sign on the exponent, as in ` 1E+16`, ` 1E-6` and `-2.5E+20`. Values such
  as `0.1 + 0.2` show all the digits that are needed, as ` 0.30000000000000004`.
- **Singles** use the same rule with a range of -5 to 7 for the exponent, and their digits are the shortest that read back
  as the same single value: `Print 1 / 3` with a `Single` shows ` 0.33333334`.
- **Special values** are written as `Inf`, `-Inf` and `NaN`. Minus zero is written as ` 0`.
- **Booleans** are written as `True` and `False`, with no leading space: `Print True; False` shows `TrueFalse`.
- **`?`** is an alias of `Print`, so `? "hello"` and `Print "hello"` are the same statement.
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

#### Example
```basic
' Separators: ; joins with no space, , moves to the next zone
Print "a", "b"
Print "x"; 1; "y"
Print "ab",
Print "cd"
Print "sum", 7 - 2
```
```output
a             b
x 1y
ab            cd
sum            5
```

```basic
' Number and Boolean forms
Dim x As Integer = -3
Dim y As Double = 1.5
Print "x="; x; " y="; y
Print x; y; "!"
Dim t As Boolean = True
Dim f As Boolean
Print t; f
Print Str(42)
Print 0.1 + 0.2
Print 1 / 3
```
```output
x=-3 y= 1.5
-3 1.5!
TrueFalse
42
 0.30000000000000004
 0.3333333333333333
```

```basic
' ? is the same statement as Print; a trailing comma keeps the line open
? "hello"
? 1 + 1
? "a"; "b",
? "c"
```
```output
hello
 2
ab            c
```

```basic
' Zones 1 to 71 fit on one line; the zone at column 85 starts a new line
Print 1, 2, 3, 4, 5, 6, 7
Print "done"
```
```output
 1             2             3             4             5             6
 7
done
```

```basic error=WB2101
' An object has no text form that Print can write
Class Box
    Public Size As Integer
End Class
Dim b As New Box
Print b
```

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

#### QB mode
- `PRINT #n, ...` writes the same text to the file opened as number *n* (see [[Open]]). `PRINT #n, USING` works
  too.
- In a graphics mode of [[Screen]], `PRINT` draws its text on the screen with an 8 by 8 font, not on the console.

#### See also
[[Str]] · [[Input]] · [[LineInput]] · [[Write]] · [[Open]] · [[WB2101]]

## ProjectedX {#ref-projectedx}

{{signatures ProjectedX}}

Returns the screen x of the point that the last [[CameraProject]] projected, or -1 when the point was behind the camera.

#### Returns
A `Double`: the pixels from the left edge of the screen. It is 0 before the first `CameraProject`.

#### Remarks
- The value is not rounded. A point in front of the camera but outside its view gives a value outside the screen: below
  0, or beyond the width.
- A point behind the camera gives -1 for both `ProjectedX` and [[ProjectedY]]. Test this before you draw a label.
- Draw the label after [[RenderWorld]], so that it shows on top of the 3D picture.
- The interpreter and the Node model mode project nothing, so the values are 0 there.

#### Example
```basic no-run
' A name tag floats above a turning crate
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 1.5, 5
LookAt cam, 0, 0, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -45, 30, 0
Dim crate As Integer = CreateCube()
Do
    TurnEntity crate, 0, 45 * DeltaTime(), 0
    RenderWorld
    CameraProject cam, 0, 1, 0
    If ProjectedX() <> -1 Then DrawText ProjectedX() - 16, ProjectedY(), "crate", RGB(255, 255, 255)
    Flip
Loop
```

```basic
' Before the first CameraProject, both values are 0
Print "x " & ProjectedX() & ", y " & ProjectedY()
```
```output
x 0, y 0
```

#### See also
[[CameraProject]] · [[ProjectedY]] · [[DrawText]] · [[3d-scenes]]

## ProjectedY {#ref-projectedy}

{{signatures ProjectedY}}

Returns the screen y of the point that the last [[CameraProject]] projected, or -1 when the point was behind the camera.

#### Returns
A `Double`: the pixels from the top edge of the screen. It is 0 before the first `CameraProject`.

#### Remarks
- Screen y grows downwards, so a point higher up in the world has a smaller `ProjectedY`.
- The interpreter and the Node model mode project nothing, so the values are 0 there.

#### Example
```basic
' A point 10 m in front of the camera is not behind it
Dim cam As Integer = CreateCamera()
CameraProject cam, 0, 2, -10
If ProjectedY() = -1 Then Print "behind the camera" Else Print "in front of the camera"
```
```output
in front of the camera
```

#### See also
[[CameraProject]] · [[ProjectedX]] · [[3d-scenes]]

## Property {#ref-property}

*Keyword*

```syntax
[Default] Property *name*[(*params*)] As *type* [= *value*]
[ReadOnly] Property *name* As *type*
    Get
        [statements]
    End Get
    Set(*value* As *type*)
        [statements]
    End Set
End Property
```

Declares a member of a class that is read and written like a field, `obj.name`, but runs code in its `Get` and `Set`
accessors. A property without accessors stores its value, like a field; this is an auto-property. A property can also
take parameters, which makes it an indexed property such as `Item(i)`.

#### Parameters
- *name* — the name of the property. It follows the same rules as a field name.
- *params* — optional parameters for an indexed property.
- *type* — the type of the value.
- *value* — for an auto-property, the initial value written after `=`.

#### Remarks
- A **full property** has a `Get` accessor, and it may have a `Set` accessor. `Set` receives the new value as its one
  parameter, under the name the programmer gives it.
- A `ReadOnly` property has no `Set` accessor. Writing a `Set` to a `ReadOnly` property is compile error WB2214.
- A full property needs a `Get` accessor. Without one the compiler reports WB2216, `Property '{name}' needs a Get accessor`.
- A `Default` property is the one that `obj(i)` uses. It must have parameters, and a class can have only one. A second one
  is WB2214, and a `Default` property without parameters is WB2214 too.
- In an `Interface`, a property is declared without accessors, and only `ReadOnly` may come before `Property`.
- [[classes]] describes class members, and [[Map]] uses `Default Property Item` for its `name(key)` form.

#### Example
```basic
' A full property converts on the way in and out; a ReadOnly one only reads
Class Thermo
    Private m_c As Double
    Public Property Celsius As Double
        Get
            Return m_c
        End Get
        Set(value As Double)
            m_c = value
        End Set
    End Property
    Public ReadOnly Property Kelvin As Double
        Get
            Return m_c + 273.15
        End Get
    End Property
End Class
Dim t As New Thermo
t.Celsius = 0
Print "Kelvin: " & t.Kelvin
```
```output
Kelvin: 273.15
```

```basic error=WB2214
' ReadOnly forbids a Set accessor
Class Thermo
    Private m_c As Double
    Public ReadOnly Property Kelvin As Double
        Get
            Return m_c + 273.15
        End Get
        Set(value As Double)
            m_c = value - 273.15
        End Set
    End Property
End Class
```

#### See also
[[classes]] · [[Map]] · `Default` · `ReadOnly` · [[WB2214]] · [[WB2216]]

## PSet {#ref-pset}

{{signatures PSet}}

Sets the pixel at *x*, *y* to *color*.

#### Parameters
- *x*, *y* — the position of the pixel in screen pixels, counted from the top left corner. They are `Double` values, so a
  whole number is accepted.
- *color* — the colour, an `Integer` such as the one that [[RGB]] returns.

#### Errors
- None. The statement raises no error at run time.

#### Remarks
- The colour is an `Integer` with the red, green and blue parts of [[RGB]], so `PSet x, y, RGB(255, 0, 0)` draws a red pixel.
- For a shape, [[Line]] and [[Rect]] draw in one call. [[screen]] describes the screen and the coordinate system.
- In QB mode, `PSET (x, y), c` takes a palette index of a `SCREEN` mode. See [[PReset]].

#### Example
```basic
' One red pixel, then a line of text to show the program went on
PSet 10, 20, RGB(255, 0, 0)
Print "pixel set"
```
```output
pixel set
```

#### See also
[[RGB]] · [[Line]] · [[Rect]] · [[Flip]] · [[screen]]
