---
id: reference-c
title: Call to CUShort
summary: The keywords, builtins and prelude names from Call to CUShort, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with C. Each entry gives the form, the
rules and an example. The prelude class [[Channel]] and the procedure [[CpuCount]] are C names too, and chapter
[[threads]] explains them. [[CreateParticles]] creates an emitter of the 2D particle engine of chapter [[particles]].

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

## Camera3D {#cls-camera3d}

*Class*

```syntax
Dim *name* As New Camera3D([*fov*])
```

A `Camera3D` holds the handle of a camera entity. It inherits every member of [[Entity]], so `Position`, `Turn` and
`Face` move and turn the camera. It adds the camera members below, and each of them calls one builtin. `Camera3D` is
part of the prelude, so a program uses it without an `Import`.

| Member | Builtin |
|---|---|
| `New` | [[CreateCamera]] |
| `Zoom` | [[CameraFOV]] |
| `Range` | [[CameraRange]] |
| `Ortho` | [[CameraOrtho]] |
| `Pick` | [[CameraPick]] |
| `Render` | [[RenderWorld]] |
| `Listen` | [[SoundListener]] |

#### Remarks
- The camera looks along its own -Z axis, as every entity faces -Z.
- The members raise the errors of their builtins.
- `Handle` gives the camera's handle to builtins that have no member, such as [[CameraProject]].
- The chapter [[3d-scenes]] shows the class at work.

#### Example
```basic
' A camera object: zoom, range, place and aim
Dim cam As New Camera3D(75)
cam.Zoom(50)
cam.Range(0.1, 500)
cam.Position(0, 2, 6)
cam.Face(0, 0, 0)
Print "camera " & cam.Handle & " at z " & cam.Z
```
```output
camera 1 at z 6
```

#### See also
[[Entity]] · [[CreateCamera]] · [[RenderWorld]] · [[3d-scenes]]

### Camera3D.New {#cls-camera3d-new}

```syntax
New Camera3D([*fov*])
```

The constructor. It creates a perspective camera with [[CreateCamera]].

#### Parameters
- *fov* — the vertical field of view in degrees, a `Double` from 1 to 179 that defaults to 60.

#### Returns
The new `Camera3D`.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *fov* is outside 1 to 179.

#### Remarks
- [[RenderWorld]] without a camera argument draws through the newest live camera.

#### Example
```basic
' Each camera is a new entity with its own handle
Dim wide As New Camera3D()
Dim tele As New Camera3D(20)
Print "handles: " & wide.Handle & ", " & tele.Handle
```
```output
handles: 1, 2
```

#### See also
[[Camera3D]] · [[CreateCamera]]

### Camera3D.Zoom {#cls-camera3d-zoom}

```syntax
*camera*.Zoom(*fov*)
```

Sets the vertical field of view with [[CameraFOV]]. A smaller angle zooms in.

#### Parameters
- *fov* — the angle in degrees, a `Double` from 1 to 179.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *fov* is outside 1 to 179.

#### Example
```basic
' Zoom in from 60 to 30 degrees
Dim cam As New Camera3D()
cam.Zoom(30)
Print "zoomed in"
```
```output
zoomed in
```

#### See also
[[Camera3D]] · [[CameraFOV]]

### Camera3D.Range {#cls-camera3d-range}

```syntax
*camera*.Range(*near*, *far*)
```

Sets the nearest and the farthest distance that the camera draws, with [[CameraRange]].

#### Parameters
- *near* — the nearest distance in metres, a `Double` greater than 0.
- *far* — the farthest distance in metres, a `Double` greater than *near*.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *near* is not greater than 0 or *far* is not greater than *near*.

#### Example
```basic runtime-error=5
' far must lie beyond near
Dim cam As New Camera3D()
cam.Range(0.5, 2000)
Print "range 0.5 to 2000 m"
cam.Range(10, 10)
```
```output
range 0.5 to 2000 m
```

#### See also
[[Camera3D]] · [[CameraRange]]

### Camera3D.Ortho {#cls-camera3d-ortho}

```syntax
*camera*.Ortho(*height*)
```

Makes the camera orthographic with [[CameraOrtho]]: far things look as large as near ones.

#### Parameters
- *height* — the height of the view in metres, a `Double` of 0 or more. 0 makes the camera perspective again.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *height* is below 0.

#### Example
```basic
' A map view 20 m high, looking straight down
Dim cam As New Camera3D()
cam.Position(0, 30, 0)
cam.Rotate(-90, 0, 0)
cam.Ortho(20)
Print "map view from " & cam.Y & " m"
```
```output
map view from 30 m
```

#### See also
[[Camera3D]] · [[CameraOrtho]]

### Camera3D.Pick {#cls-camera3d-pick}

```syntax
*camera*.Pick(*x*, *y*)
```

Returns the entity under the screen point *x*, *y* as the camera sees it, or 0. It calls [[CameraPick]].

#### Parameters
- *x*, *y* — the point in pixels of the graphics screen, `Double` values, such as `MouseX()` and `MouseY()`.

#### Returns
An `Integer`: the handle of the entity that was hit, or 0. [[PickedX]], [[PickedY]] and [[PickedZ]] give the point
that was hit.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the camera was freed.

#### Remarks
- The interpreter and the Node model mode always return 0.

#### Example
```basic
' An empty world: the pick hits nothing
Dim cam As New Camera3D()
Print "hit: " & cam.Pick(320, 180)
```
```output
hit: 0
```

#### See also
[[Camera3D]] · [[CameraPick]] · [[PickedEntity]]

### Camera3D.Render {#cls-camera3d-render}

```syntax
*camera*.Render()
```

Draws the 3D world through this camera. It calls [[RenderWorld]].

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the camera was freed.

#### Remarks
- Call `Render` once in each frame: after the moves of the frame, before the 2D drawing that belongs on top, and
  before `Flip`.
- With two cameras, `Render` chooses the one that draws, whichever camera is the newest.

#### Example
```basic no-run
' A turning cube, drawn through a Camera3D
Dim cam As New Camera3D()
cam.Position(0, 1, 4)
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -45, 30, 0
Dim cube As Integer = CreateCube()
Do
    TurnEntity cube, 0, 60 * DeltaTime, 0
    cam.Render()
    Flip
Loop
```

#### See also
[[Camera3D]] · [[RenderWorld]]

### Camera3D.Listen {#cls-camera3d-listen}

```syntax
*camera*.Listen()
```

Makes the positional sounds heard from this camera. It calls [[SoundListener]].

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the camera was freed.

#### Remarks
- Without `Listen`, the listener is the camera of the last [[RenderWorld]], which is what most games want.
- `SoundListener 0` returns to that default.

#### Example
```basic
' Hear the world from the camera, even before the first frame
Dim cam As New Camera3D()
cam.Listen()
Print "listening from camera " & cam.Handle
```
```output
listening from camera 1
```

#### See also
[[Camera3D]] · [[SoundListener]] · [[EmitSound]] · [[3d-sound]]

## CameraFOV {#ref-camerafov}

{{signatures CameraFOV}}

Sets the vertical field of view of a camera: the angle from the bottom edge to the top edge of the picture.

#### Parameters
- *camera* — the handle of a camera.
- *fov* — the angle in degrees, a `Double` from 1 to 179.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *camera* is not a live camera or *fov* is outside 1 to 179.

#### Remarks
- A small angle zooms in, like a telephoto lens. A large one shows more, like a wide-angle lens. 50 to 75 degrees
  looks natural.
- The horizontal angle follows from the shape of the graphics screen.
- An orthographic camera ([[CameraOrtho]]) keeps the angle and uses it again when it turns perspective.

#### Example
```basic
' Zoom from the default 60 degrees to 30
Dim cam As Integer = CreateCamera()
CameraFOV cam, 30
Print "camera " & cam & " zoomed"
```
```output
camera 1 zoomed
```

```basic runtime-error=5
' 180 degrees is outside the allowed angles
Dim cam As Integer = CreateCamera()
CameraFOV cam, 180
```

#### See also
[[CreateCamera]] · [[CameraOrtho]] · [[CameraRange]] · [[3d-scenes]]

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

## CameraOrtho {#ref-cameraortho}

{{signatures CameraOrtho}}

Makes a camera orthographic: things far away look as large as things near by, as on a map or a plan. A height of 0
makes the camera perspective again.

#### Parameters
- *camera* — the handle of a camera.
- *height* — the height of the view in metres, a `Double` of 0 or more. The width follows from the shape of the
  graphics screen.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *camera* is not a live camera or *height* is below 0.

#### Remarks
- Strategy games and puzzles often use an orthographic camera that looks down at an angle.
- The camera still looks along its -Z axis. Turn it with the transform builtins as usual.

#### Example
```basic
' A view 20 m high, looking straight down
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 30, 0
RotateEntity cam, -90, 0, 0
CameraOrtho cam, 20
Print "pitch: " & CLng(EntityPitch(cam))
```
```output
pitch: -90
```

#### See also
[[CameraFOV]] · [[Camera3D.Ortho]] · [[CreateCamera]]

## CameraPick {#ref-camerapick}

{{signatures CameraPick}}

Returns the entity under the screen point *x*, *y*, as a camera sees it. This is how a program finds what the mouse
points at.

#### Parameters
- *camera* — the handle of a camera.
- *x*, *y* — the point in pixels of the graphics screen, `Double` values. 0, 0 is the top left corner.

#### Returns
An `Integer`: the handle of the nearest entity that was hit, or 0 when nothing was hit.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *camera* is not a live camera.

#### Remarks
- Only visible meshes that can be picked are hit. [[EntityPickable]] turns picking off for an entity and for the
  meshes below it, down to the next entity with a handle. Emitters and point clouds are never hit.
- A hit on a part without its own handle, such as a mesh inside a loaded model, returns the nearest entity above it
  that has a handle: a [[FindChild]] child, or else the model.
- [[PickedEntity]] gives the same handle again, and [[PickedX]], [[PickedY]] and [[PickedZ]] give the world point
  that was hit. Each `CameraPick` replaces them.
- The interpreter and the Node model mode always return 0.

#### Example
```basic no-run
' Click a cube to colour it red
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 0, 6
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -45, 30, 0
Dim cube As Integer
Dim i As Integer
For i = 0 To 2
    cube = CreateCube()
    PositionEntity cube, i * 2 - 2, 0, 0
Next
Dim hit As Integer
Do
    If MouseHit(1) Then
        hit = CameraPick(cam, MouseX(), MouseY())
        If hit <> 0 Then EntityColor hit, RGB(255, 60, 60)
    End If
    RenderWorld
    Flip
Loop
```

#### See also
[[PickedEntity]] · [[EntityPickable]] · [[CameraProject]] · [[physics]]

## CameraProject {#ref-cameraproject}

{{signatures CameraProject}}

Works out where the world point *x*, *y*, *z* appears on the graphics screen, as a camera sees it. [[ProjectedX]] and
[[ProjectedY]] then return that screen point.

#### Parameters
- *camera* — the handle of a camera.
- *x*, *y*, *z* — the world point in metres.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *camera* is not a live camera.

#### Remarks
- The result is in pixels of the graphics screen, with 0, 0 at the top left corner, as for the 2D drawing commands.
- A point behind the camera gives -1, -1. A point in front of the camera but outside its view gives a point outside
  the screen.
- Use it to draw a name or a health bar over an entity: project the entity's position, then draw in 2D after
  [[RenderWorld]].
- The interpreter and the Node model mode give 0, 0.

#### Example
```basic no-run
' A label that floats above a moving cube
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 1, 5
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -45, 30, 0
Dim cube As Integer = CreateCube()
Dim t As Double = 0
Do
    t += DeltaTime
    PositionEntity cube, Sin(t) * 2, 0, 0
    RenderWorld
    CameraProject cam, EntityX(cube), EntityY(cube) + 0.8, EntityZ(cube)
    If ProjectedX() >= 0 Then DrawText ProjectedX() - 16, ProjectedY(), "cube"
    Flip
Loop
```

#### See also
[[ProjectedX]] · [[ProjectedY]] · [[CameraPick]] · [[DrawText]] · [[3d-scenes]]

## CameraRange {#ref-camerarange}

{{signatures CameraRange}}

Sets the nearest and the farthest distance that a camera draws. Things nearer than *near* or farther than *far* are
cut away.

#### Parameters
- *camera* — the handle of a camera.
- *near* — the nearest distance in metres, a `Double` greater than 0. A new camera uses 0.1.
- *far* — the farthest distance in metres, a `Double` greater than *near*. A new camera uses 1000.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *camera* is not a live camera, when *near* is not greater than 0,
  or when *far* is not greater than *near*.

#### Remarks
- Keep *near* as large as the scene allows. A very small *near* together with a large *far* makes distant surfaces
  flicker where they overlap.
- [[WorldFog]] can hide the far edge, so that the world fades out instead of ending sharply.

#### Example
```basic
' A large landscape: draw from half a metre up to 5 km
Dim cam As Integer = CreateCamera()
CameraRange cam, 0.5, 5000
Print "camera " & cam & " sees 5 km far"
```
```output
camera 1 sees 5 km far
```

```basic runtime-error=5
' far must be larger than near
Dim cam As Integer = CreateCamera()
CameraRange cam, 10, 5
```

#### See also
[[CameraFOV]] · [[CreateCamera]] · [[WorldFog]] · [[3d-scenes]]

## CamFrame {#ref-camframe}

{{signatures CamFrame}}

Returns the number of camera frames that have arrived in this run. It is 0 until the first picture arrives, and it stays at 0 while the camera is off.

#### Parameters
None.

#### Returns
An `Integer`, 0 or more.

#### Errors
None.

#### Remarks
- Frames arrive while the program runs. In a loop, compare the count with the value of the previous pass to see whether a new picture came in.
- The live image of [[CamImage]] always shows the latest frame, so a program needs `CamFrame` only to detect new pictures.

#### Example
```basic
' Without a camera the count stays at 0
If CamRequest(320, 240) Then
    Print "camera on"
Else
    Print "no camera"
End If
Print "frames: " & CamFrame()
```
```output
no camera
frames: 0
```

#### See also
[[CamOn]] · [[CamImage]] · [[CamRequest]]

## CamHeight {#ref-camheight}

{{signatures CamHeight}}

Returns the height of the live camera image in pixels. It is 480 before the first frame, and the height of the latest frame after that.

#### Parameters
None.

#### Returns
An `Integer`, at least 1.

#### Errors
None.

#### Remarks
- The live image takes the size of each frame, so `CamWidth` and `CamHeight` can change while the program runs.
- See [[CamRequest]] for how a frame is fitted into the requested size.

#### Example
```basic
' Before the first frame the live image is 480 pixels high
Print "height: " & CamHeight()
```
```output
height: 480
```

#### See also
[[CamWidth]] · [[CamImage]] · [[CamRequest]]

## CamImage {#ref-camimage}

{{signatures CamImage}}

Returns the handle of the live camera image. The camera writes every frame into this image, so the same handle serves the whole run.

#### Parameters
None.

#### Returns
An `Integer`, the handle of an image. Pass it to [[DrawImage]], [[ImagePixels]], [[ImageWidth]] and the other image functions. The first call creates the image, which starts black (opaque) at 640 by 480 pixels.

#### Errors
Runtime error 7 (Out of memory) when the live image cannot be created, because the program already holds 1024 images.

#### Remarks
- The first call of [[CamRequest]], `CamImage` or [[CamSnapshot]] creates the live image. It takes the next image handle, as any new image does.
- [[FreeImage]] cannot free the live image. Calling it raises runtime error 5 (Illegal function call).
- To keep a picture, copy it with [[CamSnapshot]]. A copy does not change when new frames arrive.
- A picture control that is given the live image shows the frame of the moment it is set. To follow the camera, set the control again, or draw the image on the canvas with [[DrawImage]].

#### Example
```basic
' The live image has one handle for the whole run
Dim live As Integer = CamImage()
If live = CamImage() Then Print "same handle"
Print "size: " & ImageWidth(live) & " by " & ImageHeight(live)
```
```output
same handle
size: 640 by 480
```

```basic runtime-error=5
' The live image belongs to the camera and cannot be freed
Dim live As Integer = CamImage()
FreeImage live
```

#### See also
[[CamSnapshot]] · [[CamFrame]] · [[ImagePixels]] · [[DrawImage]] · [[images]]

## CamOff {#ref-camoff}

{{signatures CamOff}}

Turns the camera off for this run, and frames stop arriving. The player can turn the camera on again from the toolbar.

#### Parameters
None.

#### Errors
None. Calling `CamOff` when the camera is already off does nothing.

#### Remarks
- The live image keeps its handle, so a program can still draw it or read it.
- [[CamOn]] returns False after `CamOff`.

#### Example
```basic
' CamOff turns the camera off; without a camera it changes nothing
CamOff
If CamOn() Then
    Print "frames arrive"
Else
    Print "camera off"
End If
```
```output
camera off
```

#### See also
[[CamOn]] · [[CamRequest]] · [[CamFrame]]

## CamOn {#ref-camon}

{{signatures CamOn}}

Returns True while camera frames arrive, which is while the camera is on for this run.

#### Parameters
None.

#### Returns
A `Boolean`. It is False until [[CamRequest]] has been allowed, after [[CamOff]], and when the player denies the camera.

#### Errors
None.

#### Remarks
- `CamOn` only tells whether the camera is on. Use [[CamFrame]] to see whether pictures actually arrived.

#### Example
```basic
' Without a camera no frames arrive
If CamOn() Then
    Print "frames arrive"
Else
    Print "no frames"
End If
```
```output
no frames
```

#### See also
[[CamRequest]] · [[CamOff]] · [[CamFrame]]

## CamRequest {#ref-camrequest}

{{signatures CamRequest}}

Asks for the camera through the consent bar of the desktop. Each frame is scaled down to fit into *width* by *height* pixels, keeping its proportions. The program waits for the player's answer, and it gets True when the camera is on.

#### Parameters
- *width* — the largest width of a frame, from 16 to 1280, as an `Integer`. Optional; the default is 640.
- *height* — the largest height of a frame, from 16 to 960, as an `Integer`. Optional; the default is 480.

#### Returns
A `Boolean`: True when the camera is on. False when there is no camera, when the player denies it, or when the player has turned the camera off earlier in this run.

#### Errors
- Runtime error 5 (Illegal function call) when *width* is outside 16 to 1280, or *height* is outside 16 to 960.
- Runtime error 7 (Out of memory) when the live image cannot be created, because the program already holds 1024 images.

#### Remarks
- The consent bar shows the question. Allow lets the camera start, and Deny or Escape refuses it. A camera that the player denied or turned off gives False for later requests in the same run, without another bar.
- A frame is never enlarged. With the default size, a 1920 by 1080 camera gives frames of 640 by 360.
- The live image takes the size of each frame, so it can be smaller than 640 by 480. Read [[CamWidth]] and [[CamHeight]] for its size.
- Native shells have no camera, and the request gives False there.
- The chapter [[images]] covers images, and [[CamImage]] gives the live picture.
- The consent bar adds one extra line when the program also uses a network function, or a function that talks to the AuraGo server (for example files, database, documents, agent, services, channels), unless the program runs as a standalone export without a server; or [[Speak]], when the server's speech service makes the spoken text and not the browser's own voices. Programs that only use the local AI models do not get the line.

#### Example
```basic
' Without a camera the request answers False
If CamRequest(320, 240) Then
    Print "camera on"
Else
    Print "no camera"
End If
```
```output
no camera
```

```basic runtime-error=5
' A frame must be at least 16 pixels on each side
Print CamRequest(8, 8)
```

#### See also
[[CamOn]] · [[CamImage]] · [[CamSnapshot]] · [[MicRequest]]

## CamSnapshot {#ref-camsnapshot}

{{signatures CamSnapshot}}

Returns the handle of a new image that holds a copy of the current live picture. The copy keeps its pixels when later frames arrive.

#### Parameters
None.

#### Returns
An `Integer`, the handle of a new image with the size of the live image.

#### Errors
Runtime error 7 (Out of memory) when the program already holds 1024 images.

#### Remarks
- The snapshot is an ordinary image. [[DrawImage]], [[ImagePixels]], [[ImageWidth]] and [[FreeImage]] work on it.
- Before the first frame the snapshot is black.

#### Example
```basic
' A snapshot is a new image with a copy of the live picture
Dim shot As Integer = CamSnapshot()
Print "snapshot: " & ImageWidth(shot) & " by " & ImageHeight(shot)
FreeImage shot
```
```output
snapshot: 640 by 480
```

#### See also
[[CamImage]] · [[CreateImage]] · [[FreeImage]] · [[images]]

## CamWidth {#ref-camwidth}

{{signatures CamWidth}}

Returns the width of the live camera image in pixels. It is 640 before the first frame, and the width of the latest frame after that.

#### Parameters
None.

#### Returns
An `Integer`, at least 1.

#### Errors
None.

#### Remarks
- The live image takes the size of each frame. See [[CamRequest]] for how a frame is fitted.

#### Example
```basic
' Before the first frame the live image is 640 pixels wide
Print "width: " & CamWidth()
```
```output
width: 640
```

#### See also
[[CamHeight]] · [[CamImage]] · [[CamRequest]]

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

## Channel {#cls-channel}

*Class*

```syntax
Dim *name* As New Channel(Of *T*)
```

A `Channel(Of T)` is an unlimited first-in, first-out queue of values of type *T*. A thread sends values to the main
program through a channel, and the main program sends values to a thread the same way. `Channel` is part of the prelude,
so a program uses it without an `Import`. It is a generic class, described in [[generics]].

The builtins whose names begin with `Channel`, such as [[ChannelBroadcast]], publish room messages of server actions.
They are a different feature, and they are not this class.

#### Remarks
- A channel is not copied when it is passed to a thread. The thread and the program then share one queue.
- The values are copied in and out. The type *T* must be a type that can be copied, so a function type is not allowed.
- Values come out in the order in which they were sent. With several senders, the order between them is not fixed.
- A `Receive` that no thread can answer raises runtime error [[rt81]].
- Chapter [[threads]] describes the threads that use channels.

#### Example
```basic
Dim pipe As New Channel(Of String)
pipe.Send "hello"
Print pipe.Receive()
```
```output
hello
```

#### See also
[[Channel.New]] · [[Channel.Send]] · [[Channel.Receive]] · [[Channel.Available]] · [[threads]] · [[generics]]

### Channel.New {#cls-channel-new}

```syntax
New Channel(Of *T*)()
```

The constructor. It creates an empty channel. A `Dim` with `As New` does the same.

#### Parameters
None. The type *T* is given in the `Of` list, as in `New Channel(Of Integer)`.

#### Returns
A new `Channel(Of T)` with no values in it.

#### Errors
None.

#### Example
```basic
Dim ch As New Channel(Of Integer)
Print "ready " & ch.Available
```
```output
ready False
```

#### See also
[[Channel]] · [[Channel.Available]]

### Channel.Send {#cls-channel-send}

```syntax
*channel*.Send(*value*)
```

Puts a copy of *value* at the end of the channel. It does not wait.

#### Parameters
- *value* — the value to send, of type *T*.

#### Returns
Nothing.

#### Errors
None.

#### Remarks
- The value is copied. A later change to the variable does not change the value in the channel.
- The channel has no limit on its size, so `Send` never waits.

#### Example
```basic
Dim ch As New Channel(Of String)
Dim word As String = "first"
ch.Send word
word = "second"
ch.Send word
Print ch.Receive() & " " & ch.Receive()
```
```output
first second
```

#### See also
[[Channel]] · [[Channel.Receive]]

### Channel.Receive {#cls-channel-receive}

```syntax
*channel*.Receive()
```

Takes the oldest value out of the channel and returns it. When the channel is empty, it waits until a value arrives.

#### Returns
A value of type *T*.

#### Errors
- Runtime error [[rt81]] (Deadlock) when no value can ever arrive. The Go interpreter reports it. A browser with real
  workers waits until the run is stopped.

#### Remarks
- Each value is taken once. The next `Receive` takes the value after it.
- When several receivers wait on one channel, they are served in the order in which they started to wait. The main program counts as a receiver too.

#### Example
```basic
Dim numbers As New Channel(Of Integer)
numbers.Send 5
numbers.Send 6
Print "first " & numbers.Receive()
Print "second " & numbers.Receive()
```
```output
first 5
second 6
```

#### See also
[[Channel.Send]] · [[Channel.Available]] · [[threads]]

### Channel.Available {#cls-channel-available}

```syntax
*channel*.Available
```

A read-only `Boolean` property. It is True when `Receive` would not wait, which means that a value is in the channel.

#### Remarks
- Reading `Available` does not take a value out of the channel.

#### Example
```basic
Dim ch As New Channel(Of Integer)
Print "before " & ch.Available
ch.Send 3
Print "after " & ch.Available
```
```output
before False
after True
```

#### See also
[[Channel]] · [[Channel.Receive]]

## ChannelBroadcast {#ref-channelbroadcast}

{{signatures ChannelBroadcast}}

Publishes a room message from a server action. Requires `channels.broadcast`.

#### Parameters
- *room* — text.
- *message* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print ChannelBroadcast("lobby", "{}")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## ChannelClose {#ref-channelclose}

{{signatures ChannelClose}}

Leaves the room. Requires `channels`.

#### Parameters
- *room* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print ChannelClose("lobby")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## ChannelOpen {#ref-channelopen}

{{signatures ChannelOpen}}

Joins an authorized room. Requires `channels`.

#### Parameters
- *room* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print ChannelOpen("lobby")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## ChannelReceive {#ref-channelreceive}

{{signatures ChannelReceive}}

Polls the next room message. Requires `channels`.

#### Parameters
- *room* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print ChannelReceive("lobby")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## ChannelSend {#ref-channelsend}

{{signatures ChannelSend}}

Sends a message to the room handler. Requires `channels`.

#### Parameters
- *room* — text.
- *message* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print ChannelSend("lobby", "{}")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## Char {#ref-char}

`Dim ch As Char = "A"c` stores one Unicode scalar. A string with several characters cannot be stored in a Char.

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

## ClearWorld {#ref-clearworld}

{{signatures ClearWorld}}

Frees every entity and every texture of the 3D world at once, with their bodies and their looping sounds. Use it to
leave one level and build the next.

#### Parameters
None.

#### Errors
None.

#### Remarks
- Every old handle becomes invalid, and using one raises runtime error [[rt5]].
- The handle counters go on: the first entity after `ClearWorld` does not get handle 1 again.
- The world settings stay: the clear colour, fog, sky, sun, shadows, exposure and bloom. Images from [[CreateImage]]
  and loaded sounds stay too.
- Looping sounds of [[EmitSound]] stop. One-shot sounds play to their end.

#### Example
```basic
' Handles go on after ClearWorld
Dim a As Integer = CreateCube()
Dim b As Integer = CreateSphere()
ClearWorld
Dim c As Integer = CreateCube()
Print "before: " & a & ", " & b & "; after: " & c
```
```output
before: 1, 2; after: 3
```

```basic runtime-error=5
' The old handle is gone after ClearWorld
Dim cube As Integer = CreateCube()
ClearWorld
ShowEntity cube
```

#### See also
[[FreeEntity]] · [[FreeTexture]] · [[3d-scenes]]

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

## CollisionA {#ref-collisiona}

{{signatures CollisionA}}

Returns the first entity of a collision that started in the last [[PhysicsStep]].

#### Parameters
- *index* — the number of the collision, from 0 to [[CollisionCount]] minus 1.

#### Returns
An `Integer`: the handle of one of the two entities that touched. [[CollisionB]] returns the other one.

#### Errors
- Runtime error [[rt9]] (Subscript out of range) when *index* is outside 0 to `CollisionCount() - 1`.

#### Remarks
- Which entity is A and which is B is not fixed. Test both, as the example of [[CollisionCount]] does.
- The interpreter and the Node model mode have no collisions, so every index raises 9 there.

#### Example
```basic runtime-error=9
' Without a PhysicsStep there are no collisions, so index 0 does not exist
Print "collisions: " & CollisionCount()
Print CollisionA(0)
```
```output
collisions: 0
```

#### See also
[[CollisionB]] · [[CollisionCount]] · [[CollisionSpeed]] · [[physics]]

## CollisionB {#ref-collisionb}

{{signatures CollisionB}}

Returns the second entity of a collision that started in the last [[PhysicsStep]].

#### Parameters
- *index* — the number of the collision, from 0 to [[CollisionCount]] minus 1.

#### Returns
An `Integer`: the handle of the other entity of the collision. [[CollisionA]] returns the first one.

#### Errors
- Runtime error [[rt9]] (Subscript out of range) when *index* is outside 0 to `CollisionCount() - 1`.

#### Remarks
- Which entity is A and which is B is not fixed, so test both.
- The interpreter and the Node model mode have no collisions, so every index raises 9 there.

#### Example
```basic runtime-error=9
' A collision number is never negative
Print CollisionB(-1)
```

#### See also
[[CollisionA]] · [[CollisionCount]] · [[CollisionSpeed]] · [[physics]]

## CollisionCount {#ref-collisioncount}

{{signatures CollisionCount}}

Returns the number of collisions that started in the last [[PhysicsStep]].

#### Parameters
None.

#### Returns
An `Integer` from 0 to 64.

#### Errors
None.

#### Remarks
- A collision counts once, in the step in which two bodies begin to touch. Bodies that keep touching, such as a box
  that rests on the floor, do not count again until they part and meet again.
- One step reports at most 64 collisions. Any further collisions of that step are dropped.
- Each `PhysicsStep` replaces the list, so read it right after the step.
- [[CollisionA]], [[CollisionB]] and [[CollisionSpeed]] describe each collision.
- The interpreter and the Node model mode always return 0.

#### Example
```basic
' Before the first PhysicsStep there are no collisions
Print "collisions: " & CollisionCount()
```
```output
collisions: 0
```

```basic no-run
' Print each time the ball lands on the ground
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 2, 8
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -50, 30, 0
Dim ground As Integer = CreateCube()
ScaleEntity ground, 10, 0.2, 10
AddBody ground, "static", "box"
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 4, 0
AddBody ball, "dynamic", "sphere"
BodyMaterial ball, 0.5, 0.7
Dim i As Integer
Do
    PhysicsStep
    For i = 0 To CollisionCount() - 1
        If CollisionA(i) = ball OrElse CollisionB(i) = ball Then
            Print "landed at " & CLng(CollisionSpeed(i) * 10) / 10 & " m/s"
        End If
    Next
    RenderWorld
    Flip
Loop
```

#### See also
[[CollisionA]] · [[CollisionSpeed]] · [[PhysicsStep]] · [[physics]]

## CollisionSpeed {#ref-collisionspeed}

{{signatures CollisionSpeed}}

Returns how fast the two entities of a collision moved against each other when they met, in metres per second.

#### Parameters
- *index* — the number of the collision, from 0 to [[CollisionCount]] minus 1.

#### Returns
A `Double` of 0 or more: the length of the difference of the two velocities just before the step.

#### Errors
- Runtime error [[rt9]] (Subscript out of range) when *index* is outside 0 to `CollisionCount() - 1`.

#### Remarks
- A static body and a sleeping body count as standing still.
- Use the speed to choose how loud an impact sound is, and to ignore gentle touches. The chapter [[3d-sound]] shows
  this with [[EmitSound]].
- The interpreter and the Node model mode have no collisions, so every index raises 9 there.

#### Example
```basic runtime-error=9
' There is no collision 0 before the first PhysicsStep
Print CollisionSpeed(0)
```

#### See also
[[CollisionCount]] · [[CollisionA]] · [[BodyMaterial]] · [[3d-sound]]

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

## CopyArray {#ref-copyarray}

{{signatures CopyArray}}

Makes an independent, resizable copy of an array.

#### Parameters
- *a* — the source array of any element type and rank.

#### Returns
An array with the same dimensions, bounds and values as *a*.

#### Remarks
- Nested arrays and `Type` values are copied recursively. Class elements refer to the same objects.
- Use [[ByVal]] to request a private copy at a procedure boundary.

#### Example
```basic
Dim original = {3, 5}
Dim other = CopyArray(original)
other(0) = 7
Print original(0); other(0)
```
```output
 3 7
```

#### See also
[[arrays]] · [[ReDim]] · [[ByVal]]

## CopyEntity {#ref-copyentity}

{{signatures CopyEntity}}

Copies an entity with everything below it and returns the handle of the copy. The copy is a new top-level entity.

#### Parameters
- *entity* — the handle of a pivot, a mesh, a model or a [[FindChild]] child.

#### Returns
An `Integer`: the handle of the copy.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist, or is a camera, a light, an emitter or
  a point cloud.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- The copy starts with the local position, rotation, scale and visibility of the original, and with its pickable
  setting. It hangs below the world even when the original has a parent, so the copy of a child can appear in
  another place.
- The entities below the original are copied too, but the copies below get no handles. Use [[FindChild]] on the copy
  to reach them.
- Copy and original share their geometry, which saves memory. They also share their materials until either one
  changes its look with a builtin such as [[EntityColor]]; from then on each has its own.
- A copy of a [[CreateMesh]] mesh is a plain mesh, so [[AddVertex]] does not work on it. A copy of a child is a model.
- The copy has no body and plays no sound. It has the animation clips of the original. A copy of a skinned model
  keeps its skin bound to the bones of the original. This is a known limit: load the model again for a second
  animated figure.

#### Example
```basic
' A row of five trees from one original
Dim tree As Integer = CreateCone()
PositionEntity tree, 0, 0.5, -3
RotateEntity tree, 0, 30, 0
Dim i As Integer
Dim twin As Integer
For i = 1 To 4
    twin = CopyEntity(tree)
    TranslateEntity twin, i * 2, 0, 0
Next
Print "last copy " & twin & " at x " & EntityX(twin) & ", yaw " & CLng(EntityYaw(twin))
```
```output
last copy 5 at x 8, yaw 30
```

```basic runtime-error=5
' A camera cannot be copied
Dim cam As Integer = CreateCamera()
Print CopyEntity(cam)
```

#### See also
[[FreeEntity]] · [[FindChild]] · [[LoadMesh]] · [[3d-look]]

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

## CpuCount {#ref-cpucount}

*Function*

```syntax
CpuCount()
```

Returns the number of cores that the host reports. In the browser it is the number of logical processors that
`navigator.hardwareConcurrency` gives. The Go interpreter uses 4 by default. `CpuCount` is a prelude procedure, so a
program calls it without an `Import`.

#### Parameters
None. Write it with empty parentheses, as `CpuCount()`.

#### Returns
An `Integer` of 1 or more.

#### Errors
None.

#### Remarks
- The number differs from one computer to another. Do not print it in a program whose output must stay the same.
- [[UseCores]] limits how many cores a `Parallel For` loop uses. Its default is the value of `CpuCount`.
- Chapter [[threads]] describes the cores and the threads.

#### Example
```basic
Print "cores ok " & (CpuCount() >= 1)
```
```output
cores ok True
```

#### See also
[[UseCores]] · [[threads]]

## CreateCamera {#ref-createcamera}

{{signatures CreateCamera}}

Creates a perspective camera and returns its handle. A camera is an entity: place it and turn it like any other.

#### Parameters
- *fov* — the vertical field of view in degrees, a `Double` from 1 to 179 that defaults to 60.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *fov* is outside 1 to 179.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- A new camera stands at 0, 0, 0 and looks along -Z, as every entity faces -Z. It draws from 0.1 m to 1000 m, and
  [[CameraRange]] changes that.
- [[RenderWorld]] without a camera argument draws through the newest live camera.
- The camera of the last `RenderWorld` is also the default listener for positional sound.
- [[Camera3D]] wraps a camera in a class.

#### Example
```basic
' A camera 5 m in front of the origin, looking at it along -Z
Dim cam As Integer = CreateCamera(70)
PositionEntity cam, 0, 0, 5
Print "camera " & cam & " at z " & EntityZ(cam)
```
```output
camera 1 at z 5
```

#### See also
[[RenderWorld]] · [[CameraFOV]] · [[Camera3D]] · [[3d-scenes]]

## CreateCone {#ref-createcone}

{{signatures CreateCone}}

Creates a cone 1 m high, with a round base 1 m across, and returns its handle. The tip points up (+Y), and the cone
reaches from 0.5 m below its position to 0.5 m above it.

#### Parameters
- *segments* — the number of sides around, an `Integer` from 3 to 128 that defaults to 24. Few segments give a
  pyramid: 4 makes a four-sided one.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *segments* is outside 3 to 128.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- Like every primitive, the cone is white, with roughness 0.5 and metalness 0, and it casts and receives shadows.
- [[ScaleEntity]] changes its size.

#### Example
```basic
' A four-sided pyramid, twice as tall as wide
Dim pyramid As Integer = CreateCone(4)
ScaleEntity pyramid, 1, 2, 1
PositionEntity pyramid, 0, 1, 0
Print "pyramid " & pyramid & " stands on the ground"
```
```output
pyramid 1 stands on the ground
```

#### See also
[[CreateCylinder]] · [[CreateCube]] · [[ScaleEntity]] · [[3d-scenes]]

## CreateCube {#ref-createcube}

{{signatures CreateCube}}

Creates a cube with sides of 1 m and returns its handle. The cube is centred on its position.

#### Parameters
None.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- Like every primitive, the cube is white, with roughness 0.5 and metalness 0, and it casts and receives shadows.
- [[ScaleEntity]] turns the cube into any box. A scaled cube makes a sturdy floor for [[AddBody]].

#### Example
```basic
' A desk top: a cube scaled to 2 by 0.05 by 1 m
Dim desk As Integer = CreateCube()
ScaleEntity desk, 2, 0.05, 1
PositionEntity desk, 0, 0.75, 0
Print "desk " & desk & " at height " & EntityY(desk)
```
```output
desk 1 at height 0.75
```

#### See also
[[CreateSphere]] · [[CreatePlane]] · [[ScaleEntity]] · [[3d-scenes]]

## CreateCylinder {#ref-createcylinder}

{{signatures CreateCylinder}}

Creates a cylinder 1 m high and 1 m across and returns its handle. It stands upright along the Y axis and reaches
from 0.5 m below its position to 0.5 m above it.

#### Parameters
- *segments* — the number of sides around, an `Integer` from 3 to 128 that defaults to 24. Few segments give a
  prism: 6 makes a column with six sides.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *segments* is outside 3 to 128.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- Like every primitive, the cylinder is white, with roughness 0.5 and metalness 0, and it casts and receives shadows.
- To lay it on its side, for example as a wheel, turn it with a roll of 90.

#### Example
```basic
' A tall column with six sides
Dim column As Integer = CreateCylinder(6)
ScaleEntity column, 0.6, 4, 0.6
PositionEntity column, 0, 2, 0
Print "column " & column & " reaches up to " & (EntityY(column) + 2) & " m"
```
```output
column 1 reaches up to 4 m
```

```basic runtime-error=5
' 200 segments is more than the limit of 128
Dim pipe As Integer = CreateCylinder(200)
```

#### See also
[[CreateCone]] · [[CreateCube]] · [[ScaleEntity]] · [[3d-scenes]]

## CreateEmitter {#ref-createemitter}

{{signatures CreateEmitter}}

Creates a particle emitter and returns its handle. An emitter sends out small glowing particles for fire, sparks,
smoke or magic.

#### Parameters
- *max* — the most particles that are alive at once, an `Integer` from 1 to 20,000.
- *texture* — a texture from [[LoadTexture]] or [[CreateTexture]] for each particle, or 0, the default, for a round
  dot. Row 0 of the texture's image is the top of the particle.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *max* is outside 1 to 20,000, or *texture* is neither 0 nor a
  live texture.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- A new emitter is quiet: its rate is 0. [[EmitterRate]] makes it emit steadily, and [[EmitBurst]] releases a number
  of particles at once.
- By default each particle lives 1 second and starts at 1 m/s along the emitter's +Y axis, without gravity. It is
  white and 0.1 m large. [[EmitterMotion]] and [[EmitterLook]] change these values.
- Particles add their light to what is behind them. They fade in over the first tenth of their life and fade out
  over the last fifth.
- Particles move in the world, not with the emitter. When the emitter moves, the particles already out stay behind
  like a trail.
- While *max* particles are alive, no new particle starts until an old one dies.
- A particle's colour is at most 1 in each channel. Under the bloom threshold of 1.5 that suits [[WorldSun]], a
  particle does not glow.
- The particles advance in each [[RenderWorld]]. The interpreter and the Node model mode check the arguments but make
  no particles.

#### Example
```basic
' A fountain: 200 particles per second that live 2 seconds
Dim fountain As Integer = CreateEmitter(500)
EmitterRate fountain, 200, 2
EmitterMotion fountain, 4, 15, 0, -9.81, 0
EmitterLook fountain, RGB(120, 200, 255), RGB(20, 60, 160), 0.08, 0.02
Print "emitter " & fountain & " is running"
```
```output
emitter 1 is running
```

```basic runtime-error=5
' An emitter holds at least one particle
Dim sparks As Integer = CreateEmitter(0)
```

#### See also
[[EmitterRate]] · [[EmitBurst]] · [[EmitterMotion]] · [[EmitterLook]] · [[3d-look]]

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

## CreateLight {#ref-createlight}

{{signatures CreateLight}}

Creates a light and returns its handle. A light is an entity: place it and turn it like any other.

#### Parameters
- *kind* — a `String`, in any case:
  - `"ambient"` — lights everything evenly, from no direction;
  - `"hemisphere"` — lights from above with *color* and from below with a ground colour, like sky and earth;
  - `"directional"` — parallel rays along the light's -Z axis, like the sun;
  - `"point"` — shines in all directions from its position, like a bulb;
  - `"spot"` — a cone of light along its -Z axis, like a torch.
- *color* — the colour of the light, an `Integer` that defaults to white (`&HFFFFFF`).
- *intensity* — the strength, a `Double` of 0 or more. The default -1 takes the value of the kind: 0.4 for ambient, 1
  for hemisphere, 2.5 for directional, 30 for point and 60 for spot.

#### Returns
An `Integer` handle.

#### Errors
- Compile error [[WB2501]] when *kind* is a string literal that is not one of the five words.
- Runtime error [[rt5]] (Illegal function call) when *kind* is unknown, or when *intensity* is below 0 and not -1.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- A directional or spot light shines along its -Z axis. Turn it with [[RotateEntity]], or aim it with [[LookAt]] or
  [[PointEntity]]. The position of a directional light does not change its light, only where its shadows are worked
  out.
- Point and spot lights grow weaker with the square of the distance, as real lamps do. [[LightRange]] cuts them off at
  a distance.
- A spot light starts with a cone of 30 degrees and a soft edge of 0.2. [[LightCone]] changes them.
- A hemisphere light starts at 0, 1, 0, and its position sets which way is up. Its ground colour starts black, and
  [[LightColor]] sets it.
- With [[WorldSun]], a directional light of colour `RGB(255, 236, 210)` and intensity 3, turned with
  `RotateEntity light, -elevation, 180 - azimuth, 0`, matches the sun in the sky.
- A light casts no shadows until [[LightShadow]] turns them on and [[WorldShadows]] allows them.

#### Example
```basic
' A warm sun at 50 degrees and a soft fill light from the sky
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -50, 30, 0
Dim fill As Integer = CreateLight("hemisphere", RGB(170, 200, 255), 0.6)
Print "sun pitch: " & CLng(EntityPitch(sun)) & ", fill height: " & EntityY(fill)
```
```output
sun pitch: -50, fill height: 1
```

```basic error=WB2501
' Mistake: "lamp" is not a light kind; a bulb is "point"
Dim lamp As Integer = CreateLight("lamp")
```

#### See also
[[LightColor]] · [[LightShadow]] · [[LightCone]] · [[WorldSun]] · [[3d-scenes]]

## CreateMesh {#ref-createmesh}

{{signatures CreateMesh}}

Creates an empty mesh that the program builds itself, and returns its handle. [[AddVertex]] adds corner points, and
[[AddTriangle]] joins them into triangles.

#### Parameters
None.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- A built mesh shows only the front of its triangles. [[AddTriangle]] explains which side is the front.
- Its vertices are white until [[VertexColor]] colours them, and its normals come from the triangles.
- Like the primitives, it is white with roughness 0.5, and it casts and receives shadows.
- Once it has triangles, a built mesh can take a body with [[AddBody]]. The shapes `"hull"` and `"mesh"` follow its
  form most closely.

#### Example
```basic
' A triangle with a red, a green and a blue corner
Dim tri As Integer = CreateMesh()
Dim a As Integer = AddVertex(tri, -1, 0, 0)
Dim b As Integer = AddVertex(tri, 1, 0, 0)
Dim c As Integer = AddVertex(tri, 0, 1.5, 0)
VertexColor tri, a, RGB(255, 0, 0)
VertexColor tri, b, RGB(0, 255, 0)
VertexColor tri, c, RGB(0, 0, 255)
AddTriangle tri, a, b, c
Print "mesh " & tri & " has corners " & a & ", " & b & ", " & c
```
```output
mesh 1 has corners 0, 1, 2
```

#### See also
[[AddVertex]] · [[AddTriangle]] · [[VertexColor]] · [[3d-scenes]]

## CreateParticles {#ref-createparticles}

*Function*

```syntax
CreateParticles(*max* [, *image*])
```

Creates a 2D particle emitter and returns its handle. An emitter sends out particles for sparks, fire, smoke, rain or magic, and [[UpdateParticles]] and [[DrawParticles]] move and draw them. `CreateParticles` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *max* — the largest number of particles that are alive at once, an `Integer` from 1 to 20,000.
- *image* — what each particle looks like: 0, the default, for a soft round dot; -1 for a streak, a soft line eight times as long as it is high; or an image handle from [[LoadImage]] or [[CreateImage]].

#### Returns
An `Integer` handle. The first emitter of a program gets 1, and a handle is never given out twice.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *max* is outside 1 to 20,000, or *image* is neither 0, -1 nor a live image.
- Runtime error [[rt7]] (Out of memory) when 256 emitters are alive, or when the *max* values of all live emitters would add up to more than 100,000.
- Both errors report the line of the call.

#### Remarks
- A new emitter is quiet: its rate is 0. [[ParticleRate]] makes it emit steadily, and [[ParticleBurst]] releases particles at once.
- By default, each particle starts at the emitter's position and moves straight up at 60 pixels per second, up to 20 percent faster or slower. It lives 1 second and feels no gravity. It is white and 8 pixels wide. It fades in over the first tenth of its life and out over the last fifth, and it adds its light to what is behind it.
- The emitter starts at the position 0, 0. [[ParticlePosition]] moves it.
- The room for *max* particles is set aside at once, but only live particles cost time in each frame.
- [[ParticlePreset]] creates an emitter with ready settings for a common effect.
- The 3D emitters of [[CreateEmitter]] are a separate system.
- Chapter [[particles]] explains emitters, the frame loop and the other particle commands.

#### Example
```basic
' A new emitter is quiet until it gets a burst or a rate
Dim glow As Integer = CreateParticles(300)
Print "emitter " & glow & " has " & ParticleCount(glow) & " particles"
ParticleBurst glow, 40
Print "after the burst: " & ParticleCount(glow)
```
```output
emitter 1 has 0 particles
after the burst: 40
```

```basic runtime-error=5
' Mistake: an emitter holds at least one particle
Dim tiny As Integer = CreateParticles(0)
```

#### See also
[[ParticlePreset]] · [[FreeParticles]] · [[ParticleRate]] · [[ParticleBurst]] · [[UpdateParticles]] · [[DrawParticles]] · [[particles]]

## CreatePivot {#ref-createpivot}

{{signatures CreatePivot}}

Creates an empty entity and returns its handle. A pivot has no shape and is never drawn. It groups other entities:
move or turn the pivot, and everything below it follows.

#### Parameters
None.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- Attach entities to it with [[EntityParent]]. A pivot also makes a good centre to circle a camera around, or a point
  for a light to aim at with [[PointEntity]].
- A top-level pivot with mesh children can carry a shared body. Attach the parts first, then call [[Physics3D]].

#### Example
```basic
' A pivot carries two wheels; moving the pivot moves both
Dim cart As Integer = CreatePivot()
Dim wheelA As Integer = CreateCylinder()
Dim wheelB As Integer = CreateCylinder()
PositionEntity wheelA, -1, 0, 0
PositionEntity wheelB, 1, 0, 0
EntityParent wheelA, cart
EntityParent wheelB, cart
PositionEntity cart, 0, 0, -10
Print "wheel B in the world: " & EntityX(wheelB, True) & ", " & EntityZ(wheelB, True)
```
```output
wheel B in the world: 1, -10
```

#### See also
[[EntityParent]] · [[FindChild]] · [[PointEntity]] · [[3d-scenes]]

## CreatePlane {#ref-createplane}

{{signatures CreatePlane}}

Creates a flat square, 1 m by 1 m, and returns its handle. The square lies in the XZ plane and faces up (+Y). It
makes floors, water and walls.

#### Parameters
- *divisions* — the number of squares along each side, an `Integer` from 1 to 256 that defaults to 1.
  [[EntityWireframe]] shows them as a grid.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *divisions* is outside 1 to 256.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- The plane is seen from above only. From below it is invisible.
- [[ScaleEntity]] sets its size: `ScaleEntity floor, 20, 1, 20` makes a floor of 20 by 20 m.
- With a pitch of 90 the plane stands upright and faces +Z, like a wall.
- As a body, a plane becomes a slab 1 cm thick. A scaled [[CreateCube]] makes a sturdier floor.

#### Example
```basic
' A 20 by 20 m floor, shown as a grid of 1 m squares
Dim ground As Integer = CreatePlane(20)
ScaleEntity ground, 20, 1, 20
EntityWireframe ground, True
Print "floor " & ground & " is ready"
```
```output
floor 1 is ready
```

```basic runtime-error=5
' A plane has at least one square per side
Dim tile As Integer = CreatePlane(0)
```

#### See also
[[CreateCube]] · [[ScaleEntity]] · [[EntityTexture]] · [[3d-scenes]]

## CreatePoints {#ref-createpoints}

{{signatures CreatePoints}}

Creates an empty point cloud and returns its handle. [[AddPoint]] adds coloured points to it. Point clouds draw
stars, scanned shapes and data in 3D.

#### Parameters
- *size* — the size of each point in pixels on the screen, a `Double` greater than 0 that defaults to 1.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *size* is not greater than 0.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- A point keeps its size in pixels at any distance.
- The cloud is an entity. Move, turn or scale it, and its points follow.
- [[CameraPick]] never hits a point cloud.

#### Example
```basic
' A line of 50 points that fades from yellow to red
Dim trail As Integer = CreatePoints(4)
Dim i As Integer
For i = 0 To 49
    AddPoint trail, i / 10, 0, 0, RGB(255, 255 - i * 5, 0)
Next
Print "trail " & trail & " has 50 points"
```
```output
trail 1 has 50 points
```

```basic runtime-error=5
' A point needs a size above 0
Dim stars As Integer = CreatePoints(0)
```

#### See also
[[AddPoint]] · [[CreateEmitter]] · [[3d-look]]

## CreateSphere {#ref-createsphere}

{{signatures CreateSphere}}

Creates a sphere 1 m across, with a radius of 0.5 m, and returns its handle.

#### Parameters
- *segments* — the number of segments around, an `Integer` from 3 to 128 that defaults to 24. From top to bottom
  the sphere has half as many. Few segments give a faceted ball; 48 or more look round up close.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *segments* is outside 3 to 128.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- Like every primitive, the sphere is white, with roughness 0.5 and metalness 0, and it casts and receives shadows.
- [[EntityFlat]] shows the facets of a sphere with few segments, for a low-poly look.

#### Example
```basic
' A smooth planet and a low-poly moon
Dim planet As Integer = CreateSphere(64)
Dim moon As Integer = CreateSphere(8)
ScaleEntity moon, 0.3, 0.3, 0.3
PositionEntity moon, 1.5, 0, 0
EntityFlat moon, True
Print "planet " & planet & ", moon " & moon
```
```output
planet 1, moon 2
```

```basic runtime-error=5
' A sphere needs at least 3 segments
Dim ball As Integer = CreateSphere(2)
```

#### See also
[[CreateCube]] · [[EntityFlat]] · [[ScaleEntity]] · [[3d-scenes]]

## CreateTexture {#ref-createtexture}

{{signatures CreateTexture}}

Creates a texture from the pixels of an image and returns its handle. The image comes from [[CreateImage]] or
[[LoadImage]].

#### Parameters
- *image* — the handle of an image.

#### Returns
An `Integer` texture handle. Texture handles have their own count, separate from entity handles, starting at 1.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *image* is not a live image.
- Runtime error [[rt7]] (Out of memory) when 1,024 textures are live. [[FreeTexture]] frees one.

#### Remarks
- The texture copies the pixels when it is created. A later [[SetPixel]] on the image does not change it; create a new
  texture instead.
- Row 0 of the image is the top of the texture.
- Pixels that are more than half transparent are cut out of the surface, and the other pixels are shown fully.
  [[EntityAlpha]] makes a whole entity see-through and gives the cut-outs soft edges.
- [[EntityTexture]] puts the texture on an entity, and [[TextureRepeat]] tiles it.

#### Example
```basic
' A 2 by 2 checker image becomes a texture that tiles a floor
Dim img As Integer = CreateImage(2, 2)
SetPixel img, 0, 0, RGB(255, 255, 255)
SetPixel img, 1, 1, RGB(255, 255, 255)
SetPixel img, 1, 0, RGB(40, 40, 40)
SetPixel img, 0, 1, RGB(40, 40, 40)
Dim checker As Integer = CreateTexture(img)
TextureRepeat checker, 10, 10
Dim ground As Integer = CreatePlane()
ScaleEntity ground, 20, 1, 20
EntityTexture ground, checker
Print "texture " & checker & " on floor " & ground
```
```output
texture 1 on floor 1
```

#### See also
[[EntityTexture]] · [[TextureRepeat]] · [[FreeTexture]] · [[LoadTexture]] · [[3d-look]]

## CreateTorus {#ref-createtorus}

{{signatures CreateTorus}}

Creates a ring 1 m across, like a doughnut, and returns its handle. The ring stands upright in the XY plane, so its
hole faces along the Z axis.

#### Parameters
- *thickness* — how thick the tube is, a `Double` above 0 and below 1 that defaults to 0.25. The ring is 1 m across,
  so the tube is *thickness* metres thick and the hole is 1 − 2 × *thickness* metres wide.
- *segments* — the number of segments around the ring, an `Integer` from 3 to 128 that defaults to 32. The tube has
  half as many around itself.

#### Returns
An `Integer` handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *thickness* is not above 0 and below 1, or *segments* is outside
  3 to 128.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- Like every primitive, the ring is white, with roughness 0.5 and metalness 0, and it casts and receives shadows.
- To lay the ring flat, turn it with a pitch of 90.

#### Example
```basic
' A flat ring with a thin tube, lying on the ground
Dim ring As Integer = CreateTorus(0.1, 64)
RotateEntity ring, 90, 0, 0
PositionEntity ring, 0, 0.05, 0
Print "ring " & ring & " pitch " & CLng(EntityPitch(ring))
```
```output
ring 1 pitch 90
```

```basic runtime-error=5
' A thickness of 1 leaves no hole
Dim ring As Integer = CreateTorus(1)
```

#### See also
[[CreateSphere]] · [[CreateCylinder]] · [[RotateEntity]] · [[3d-scenes]]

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
