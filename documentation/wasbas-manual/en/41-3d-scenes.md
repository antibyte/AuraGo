---
id: 3d-scenes
title: 3D scenes
summary: Build a 3D world from a camera, lights and shapes, move, turn and group its entities, and draw it under the 2D picture.
---

The chapters before this one draw on a flat screen. This chapter adds depth. A *3D world* holds shapes at places in
space, lights that shine on them and a camera that looks at them. Each `RenderWorld` draws what the camera sees, with
light, shade and perspective. The program then draws its 2D picture on top and calls `Flip`, as in the game loops of
Part III.

Everything in a 3D world is an *entity*: a camera, a light, a cube, a loaded model, or an invisible point that holds
other entities. This chapter makes entities, moves and turns them, joins them into groups and draws the world. Chapter
[[3d-look]] gives them colours, textures, a sky and shadows. Chapter [[physics]] lets them fall and collide, and chapter
[[3d-sound]] lets them make sounds.

## Where 3D runs

The WasBas IDE runs 3D programs in the browser and draws them with WebGL2, the 3D interface of the browser. Without
WebGL2, the first 3D command stops the program with runtime error 73, [[rt73|Advanced feature unavailable]]. The message
then ends with `3D graphics need WebGL2`.

WasBas can also run a program outside the IDE:

- The interpreter, which checks every example of this handbook, and the Node runtime in its model mode keep a model of
  the world. They keep the handle, place, turn, size and parent of every entity, and they check every call. They draw
  nothing. They do not pick, load model files, play animations, move particles or simulate physics.
- The Node runtime in its real mode loads models, picks and simulates physics as the browser does. It has no screen and
  no speaker.

So the examples in this chapter print places and angles. In the IDE, the same programs also draw. A program that only
makes sense on the screen is shown without a run.

## A first scene

A 3D program needs a camera, a light and something to look at. The next program makes all three. It turns the cube a
little in every frame:

```basic no-run title="A turning cube"
' A camera, a light and a cube; each frame turns the cube and draws the world
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 1.5, 4
LookAt cam, 0, 0, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -45, 30, 0
Dim cube As Integer = CreateCube()
EntityColor cube, RGB(230, 120, 40)
Do
    TurnEntity cube, 0, 60 * DeltaTime(), 0
    RenderWorld
    Flip
Loop
```

`CreateCamera` makes the camera, `CreateLight` the light, and `CreateCube` a cube of 1 metre on each side.
`PositionEntity` puts the camera 1.5 metres up and 4 metres back. `LookAt` turns it towards the middle of the world. The
light is turned so that it shines down at 45 degrees. In the loop, `TurnEntity` turns the cube by 60 degrees per second,
because [[DeltaTime]] is the length of one frame in seconds. `RenderWorld` draws the world, and `Flip` shows the frame.

## Entities and handles

Every command that makes an entity returns its handle. A handle is an `Integer` that names the entity, as `CreateImage`
returns one for an image. The first entity of a run gets handle 1, the next one 2, and so on. Cameras, lights, shapes and
all other entities share this counter. A handle is never given out again in the same run, even after [[FreeEntity]] has
freed its entity. 0 is never a handle. Where a command takes an entity, 0 means "none" or "the scene", as the entry of
the command says.

```basic title="Handles count up from 1"
' Every entity takes the next handle; a freed handle is never given out again
Dim cam As Integer = CreateCamera()
Dim lamp As Integer = CreateLight("point")
Dim box As Integer = CreateCube()
Print "camera " & cam & ", light " & lamp & ", cube " & box
FreeEntity box
Dim ball As Integer = CreateSphere()
Print "sphere " & ball
```
```output
camera 1, light 2, cube 3
sphere 4
```

A handle that names no live entity, or an entity of the wrong kind, stops the program with runtime error 5,
[[rt5|Illegal function call]]. A run holds at most 50,000 live entities. One more raises runtime error 7.

| Kind | Made by | What it is |
|---|---|---|
| pivot | [[CreatePivot]] | an invisible point that holds other entities |
| mesh | [[CreateCube]], [[CreateSphere]], [[CreateCylinder]], [[CreateCone]], [[CreatePlane]], [[CreateTorus]] | a ready-made shape |
| built mesh | [[CreateMesh]] | a shape that you build from corners and triangles |
| model | [[LoadMesh]] | a model file from the assets folder, see [[3d-look]] |
| child | [[FindChild]] | a named part of a model |
| camera | [[CreateCamera]] | the eye that the world is drawn from |
| light | [[CreateLight]] | a light source |
| emitter, points | [[CreateEmitter]], [[CreatePoints]] | particles and point clouds, see [[3d-look]] |

## Units, axes and angles

Distances are in metres, and angles are in degrees. The X axis points to the right, the Y axis points up, and the Z axis
points out of the screen, towards you. A new entity stands at (0, 0, 0) and faces into the screen.

Forward is `-Z` for every entity. Cameras, lights, shapes and models all look along their own `-Z` axis. three.js, the
3D library that WasBas uses, turns only its cameras and lights this way. WasBas uses the rule for every kind of entity.
So a model whose front points along `+Z` in its file drives backwards when you move it forward. Turn it by 180 degrees
once after you load it.

Three angles describe a turn, the *pitch*, the *yaw* and the *roll*:

| Angle | Turns about | A positive angle |
|---|---|---|
| pitch | the X axis | raises the front |
| yaw | the Y axis | turns to the left, seen from above |
| roll | the Z axis | tilts to the left |

WasBas applies the yaw first. Then it applies the pitch about the turned X axis, and then the roll about the turned Z
axis. This order keeps the horizon level when a camera looks up and then turns.

## Moving and turning

```syntax
PositionEntity *entity*, *x*, *y*, *z* [, *global*]
MoveEntity *entity*, *x*, *y*, *z*
TranslateEntity *entity*, *x*, *y*, *z*
RotateEntity *entity*, *pitch*, *yaw*, *roll*
TurnEntity *entity*, *pitch*, *yaw*, *roll*
ScaleEntity *entity*, *x*, *y*, *z*
LookAt *entity*, *x*, *y*, *z*
PointEntity *entity*, *target*
```

| Command | What it does |
|---|---|
| `PositionEntity` | puts the entity at (*x*, *y*, *z*) in the space of its parent; with *global* `True`, in world space |
| `MoveEntity` | moves along the entity's own axes; `MoveEntity e, 0, 0, -1` is one metre forward |
| `TranslateEntity` | moves along the parent's axes, whatever the entity's turn |
| `RotateEntity` | sets the turn |
| `TurnEntity` | adds a turn about the entity's own axes |
| `ScaleEntity` | sets the size factors; 1, 1, 1 is the size it was made with |
| `LookAt` | turns the entity so that `-Z` faces a point in world space |
| `PointEntity` | turns the entity so that `-Z` faces another entity |

[[EntityX]], [[EntityY]] and [[EntityZ]] read the place back. They give the place in the parent's space, or in world
space when their second argument is `True`. [[EntityPitch]], [[EntityYaw]] and [[EntityRoll]] read the angles. After
`RotateEntity` they read back as you set them. After any other turn they are worked out again: pitch from -90 to 90, yaw
and roll from -180 to 180. [[EntityDistance]] gives the distance between two entities in world space.

The next program moves a pivot. It prints the place in millimetres, rounded with `CLng`, so that tiny rounding errors of
the turn do not show:

```basic title="Moving along the entity's own axes"
' MoveEntity follows the entity's turn; TranslateEntity does not
Sub Report(label As String, e As Integer)
    Print label & ": " & CLng(EntityX(e) * 1000) & ", " & CLng(EntityY(e) * 1000) & ", " & CLng(EntityZ(e) * 1000)
End Sub

Dim rover As Integer = CreatePivot()
PositionEntity rover, 1, 0, 0
Report "start", rover
MoveEntity rover, 0, 0, -2
Report "forward 2", rover
RotateEntity rover, 0, 90, 0
MoveEntity rover, 0, 0, -2
Report "turned left, forward 2", rover
TranslateEntity rover, 0, 0.5, 0
Report "lifted", rover
Print "yaw " & CLng(EntityYaw(rover))
```
```output
start: 1000, 0, 0
forward 2: 1000, 0, -2000
turned left, forward 2: -1000, 0, -2000
lifted: -1000, 500, -2000
yaw 90
```

The second `MoveEntity` moves the rover to the left, because a yaw of 90 degrees has turned its front to the left.
`TranslateEntity` lifts it straight up, whatever its turn.

`LookAt` and `PointEntity` turn an entity so that its front faces a point or another entity:

```basic title="Facing a point and an entity"
' LookAt turns -Z towards a point; PointEntity turns it towards an entity
Dim eye As Integer = CreatePivot()
LookAt eye, 1, 0, 0
Print "right: yaw " & CLng(EntityYaw(eye))
LookAt eye, 0, -1, -1
Print "down: pitch " & CLng(EntityPitch(eye))
Dim kite As Integer = CreatePivot()
PositionEntity kite, 3, 4, 0
PointEntity eye, kite
Print "kite: pitch " & CLng(EntityPitch(eye)) & ", yaw " & CLng(EntityYaw(eye))
Print "distance " & EntityDistance(eye, kite)
```
```output
right: yaw -90
down: pitch -45
kite: pitch 53, yaw -90
distance 5
```

## Groups of entities

```syntax
EntityParent *entity*, *parent* [, *keepWorld*]
```

`EntityParent` puts an entity below another one. The child then moves, turns and scales with its parent. A *parent* of
0 puts the entity back on the scene. With *keepWorld* `True`, the default, the child keeps its place in the world, and
its own numbers change. With `False`, the child keeps its own numbers, so it jumps to the same offset from the new
parent. A parent inside the entity's own group stops the program with runtime error 5.

```basic title="A moon that follows its planet"
' With keepWorld False, the moon's numbers are an offset from the planet
Dim planet As Integer = CreateSphere()
PositionEntity planet, 10, 0, 0
Dim moon As Integer = CreateSphere(12)
ScaleEntity moon, 0.3, 0.3, 0.3
EntityParent moon, planet, False
PositionEntity moon, 2, 0, 0
Print "local x " & EntityX(moon)
Print "world x " & EntityX(moon, True)
TurnEntity planet, 0, 90, 0
Print "after the turn: world x " & CLng(EntityX(moon, True)) & ", world z " & CLng(EntityZ(moon, True))
```
```output
local x 2
world x 12
after the turn: world x 10, world z -2
```

```basic title="Keeping the place in the world"
' With keepWorld True, the flag stays where it is, and its own numbers change
Dim hub As Integer = CreatePivot()
PositionEntity hub, 4, 0, 0
Dim flag As Integer = CreateCube()
PositionEntity flag, 5, 2, 0
EntityParent flag, hub
Print "local " & EntityX(flag) & ", " & EntityY(flag)
Print "world " & EntityX(flag, True) & ", " & EntityY(flag, True)
EntityParent flag, 0
Print "back on the scene: " & EntityX(flag)
```
```output
local 1, 2
world 5, 2
back on the scene: 5
```

[[HideEntity]] hides an entity with its whole group, and [[ShowEntity]] shows it again. [[FreeEntity]] frees the whole
group, and every handle in it becomes invalid.

## Cameras

```syntax
*camera* = CreateCamera([*fov*])
CameraFOV *camera*, *fov*
CameraRange *camera*, *near*, *far*
CameraOrtho *camera*, *height*
```

*fov* is the *field of view*: the angle from the bottom to the top of the picture, in degrees. It is 60 when you leave it
out, and it must be from 1 to 179. The width follows from the shape of the screen. A small angle zooms in. `CameraFOV`
changes it later.

A camera draws only what lies between *near* and *far* metres in front of it. They start at 0.1 and 1000. `CameraRange`
changes them: *near* must be above 0, and *far* above *near*. `CameraOrtho` switches to a picture without perspective.
*height* is the number of metres from the bottom to the top of the picture. A *height* of 0 switches perspective back
on. Values outside these ranges raise runtime error 5.

A program can make several cameras. `RenderWorld cam` draws from one of them. `RenderWorld` alone draws from the camera
that was made last and is still alive.

## Lights

```syntax
*light* = CreateLight(*kind* [, *color*] [, *intensity*])
LightColor *light*, *color*, *intensity* [, *ground*]
LightRange *light*, *distance*
LightCone *light*, *angle* [, *penumbra*]
```

*kind* is one of five words, in any case. *color* is white when you leave it out. An *intensity* of -1, the default,
picks the kind's own value:

| Kind | Default intensity | The light |
|---|---|---|
| `"ambient"` | 0.4 | the same from every side, without shading |
| `"hemisphere"` | 1 | the colour from above, a *ground* colour from below |
| `"directional"` | 2.5 | parallel rays like sunlight, along the light's `-Z` |
| `"point"` | 30 | from one point to every side |
| `"spot"` | 60 | a cone along the light's `-Z` |

A directional light shines the same everywhere, so only its turn matters. A hemisphere light starts at (0, 1, 0), so
its colour comes from above. Point and spot lights get weaker with the square of the distance. Their intensity is in
candela. `LightRange` cuts them off at a distance in metres, and 0 means no limit. `LightCone` sets the angle between the
middle of a spot's cone and its edge, above 0 and up to 90 degrees. *penumbra* softens the edge, from 0 to 1, and is 0.2
when you leave it out. A new spot has an angle of 30 degrees. `LightColor` changes colour and intensity later. Its
*ground* colour is used only by a hemisphere light.

A word that is not a light kind is compile error [[WB2501]] when you write it in quotes. A word in a variable is checked
when the program runs and gives runtime error 5.

```basic title="Lights are entities"
' Lights have handles, places and turns like every other entity
Dim fill As Integer = CreateLight("hemisphere")
LightColor fill, RGB(190, 210, 255), 0.8, RGB(70, 60, 50)
Dim lamp As Integer = CreateLight("Point", RGB(255, 200, 140), 40)
PositionEntity lamp, 0, 3, 0
LightRange lamp, 12
Dim torch As Integer = CreateLight("spot")
LightCone torch, 25, 0.3
LookAt torch, -10, 0, 0
Print "fill at y " & EntityY(fill)
Print "lamp at y " & EntityY(lamp)
Print "torch yaw " & CLng(EntityYaw(torch))
```
```output
fill at y 1
lamp at y 3
torch yaw 90
```

## Shapes

| Command | The shape |
|---|---|
| `CreateCube()` | a cube of 1 metre on each side |
| `CreateSphere([segments])` | a ball 1 metre across |
| `CreateCylinder([segments])` | a cylinder 1 metre across and 1 metre high, along Y |
| `CreateCone([segments])` | a cone 1 metre across and 1 metre high, tip up |
| `CreatePlane([divisions])` | a flat square of 1 by 1 metre in the X-Z plane, facing up |
| `CreateTorus([thickness] [, segments])` | a ring 1 metre across, with a tube *thickness* metres thick |
| `CreatePivot()` | no shape: an invisible point |

*segments* is the number of steps around a round shape, from 3 to 128, and 24 when you leave it out (32 for the torus).
More steps look smoother. *divisions* splits the plane into a grid, from 1 to 256. *thickness* is above 0 and below 1,
and 0.25 when you leave it out. Every shape is centred on its own (0, 0, 0). Use `ScaleEntity` for other sizes: a floor
of 20 by 20 metres is a plane scaled by 20, 1, 20.

`CreateMesh` makes an empty shape that you build yourself. [[AddVertex]] adds a corner and returns its index, starting
at 0. [[AddTriangle]] joins three corners. The front of a triangle is the side from which its corners run
counter-clockwise, and only the front is drawn. [[VertexColor]] colours one corner, and the colour blends across the
triangle. A built shape holds up to 1,000,000 corners and 2,000,000 triangles. An index that is not a corner raises
runtime error 9.

```basic title="A triangle of your own"
' A built mesh starts empty; AddVertex returns the index of the new corner
Dim tri As Integer = CreateMesh()
Dim a As Integer = AddVertex(tri, 0, 0, 0)
Dim b As Integer = AddVertex(tri, 1, 0, 0)
Dim c As Integer = AddVertex(tri, 0, 1, 0)
AddTriangle tri, a, b, c
VertexColor tri, a, RGB(255, 0, 0)
VertexColor tri, b, RGB(0, 255, 0)
VertexColor tri, c, RGB(0, 0, 255)
Print "corners " & a & ", " & b & ", " & c
```
```output
corners 0, 1, 2
```

The corners run counter-clockwise when you look from `+Z`, so the triangle faces a camera in front of it.

## Drawing the world

```syntax
RenderWorld [*camera*]
CameraProject *camera*, *x*, *y*, *z*
```

`RenderWorld` draws the world over the whole screen. Before it draws, it moves animations, particles and sounds on by
one frame. The screen has the size that [[Screen]] set, or 640 by 360 pixels. Draw your 2D picture after `RenderWorld`,
because `RenderWorld` covers everything that was drawn before it in the frame. Then call `Flip`. Without a live camera,
`RenderWorld` raises runtime error 5.

`CameraProject` finds the screen pixel of a point in the world. [[ProjectedX]] and [[ProjectedY]] then give the pixel. A
point behind the camera gives -1, -1. Use it to put a 2D label over a 3D object:

```basic no-run title="A label over a turning cube"
' The label follows the top of the cube; the 2D text is drawn after RenderWorld
Screen 640, 360
Dim cam As Integer = CreateCamera(50)
PositionEntity cam, 0, 1, 4
LookAt cam, 0, 0, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -40, 30, 0
Dim cube As Integer = CreateCube()
Do
    TurnEntity cube, 0, 45 * DeltaTime(), 0
    RenderWorld
    CameraProject cam, EntityX(cube, True), EntityY(cube, True) + 0.9, EntityZ(cube, True)
    If ProjectedX() >= 0 Then DrawText ProjectedX() - 20, ProjectedY(), "cube", RGB(255, 255, 255)
    DrawText 10, 10, "yaw " & CLng(EntityYaw(cube)), RGB(255, 255, 255)
    Flip
Loop
```

In the model, `CameraProject` gives 0, 0.

## The 3D classes

The prelude wraps the commands in classes. [[Entity]] holds a handle and has a member for each transform command.
[[Mesh]] makes shapes, [[Camera3D]] makes cameras, and [[Light]] makes lights. All three inherit from `Entity`. Each
member calls its command, so both styles mix freely: the `Handle` property gives the handle for a command, and
`New Entity(handle)` wraps a handle from a command.

```basic title="The same scene with classes"
' Camera3D, Mesh and Light inherit the transform members of Entity
Dim cam As New Camera3D(60)
cam.Position(0, 2, 6)
Dim box As Mesh = Mesh.Cube()
box.Position(1, 0, 0)
box.Rotate(0, 90, 0)
box.Forward(2)
Print "box at x " & CLng(box.X) & ", yaw " & CLng(box.Yaw)
Dim sun As New Light("directional")
sun.Face(0, -1, -1)
Print "sun pitch " & CLng(sun.Pitch)
Print "handles " & cam.Handle & ", " & box.Handle & ", " & sun.Handle
```
```output
box at x -1, yaw 90
sun pitch -45
handles 1, 2, 3
```

`Forward(2)` is `MoveEntity h, 0, 0, -2`, and `Face` is `LookAt`. `cam.Render()` draws from this camera.

## Common mistakes

### Drawing without a camera

`RenderWorld` needs a live camera. Without one, the program stops with runtime error 5:

```basic runtime-error=5 title="A world without a camera"
' Mistake: no CreateCamera before RenderWorld
Dim cube As Integer = CreateCube()
RenderWorld
```

Make a camera first. It does not need to be the first entity.

### A light kind that does not exist

The kind of a light is one of five words. A kind in quotes is checked before the program runs:

```basic error=WB2501 title="A light kind that does not exist"
' Mistake: there is no light kind called lamp
Dim lamp As Integer = CreateLight("lamp")
```

Use `"point"` for a lamp. Upper and lower case do not matter.

### Using an entity after FreeEntity

A freed handle names nothing, and every command with it raises runtime error 5:

```basic runtime-error=5 title="A handle after FreeEntity"
' Mistake: the box no longer exists
Dim box As Integer = CreateCube()
FreeEntity box
PositionEntity box, 0, 1, 0
```

Set the variable to 0 after `FreeEntity`, and test it before you use it.

### A group that holds itself

An entity cannot hang below its own child, because the group would hold itself:

```basic runtime-error=5 title="A group cannot hold itself"
' Mistake: the hub is the arm's parent, so the arm cannot be the hub's parent
Dim hub As Integer = CreatePivot()
Dim arm As Integer = CreatePivot()
EntityParent arm, hub
EntityParent hub, arm
```

## Summary

- A 3D world is made of entities. Each one has a handle from 1 upwards, shared by all kinds and never reused in a run.
- Distances are metres, and angles are degrees. Y points up, and forward is `-Z` for every entity.
- A turn is a yaw, then a pitch, then a roll. `RotateEntity` sets it, and `TurnEntity` adds to it.
- `MoveEntity` follows the entity's own axes. `PositionEntity` and `TranslateEntity` use the parent's axes.
- `EntityParent` builds groups. *keepWorld* `True` keeps the place in the world.
- Cameras have a field of view, a near and far range, and an orthographic mode. Lights come in five kinds.
- `RenderWorld` draws the world from a camera. Draw 2D after it, then call `Flip`.
- The browser draws with WebGL2, and without it 3D raises runtime error 73. The interpreter and the Node model mode keep
  places and turns but draw, pick and simulate nothing.

## Exercises

1. Place a pivot at (2, 0, 0). Turn it by 180 degrees with `TurnEntity`, and move it 3 metres forward. Print its place in
   whole metres.
2. A clock hand: a pivot holds a thin cube at (0, 1, 0). Turn the pivot by a roll of -90 degrees, and print the world
   place of the cube in whole metres.
3. Make a camera, then three cubes in a loop. Free the second cube and make a sphere. Print the handle of the sphere.
4. One of these lines compiles and one does not: `CreateLight("Spot")` and `CreateLight("torch")`. Which one fails, and
   why?

## Solutions

### Exercise 1

After the half turn, forward points along `+Z`:

```basic title="Solution 1: half a turn, then forward"
Dim p As Integer = CreatePivot()
PositionEntity p, 2, 0, 0
TurnEntity p, 0, 180, 0
MoveEntity p, 0, 0, -3
Print CLng(EntityX(p)) & ", " & CLng(EntityY(p)) & ", " & CLng(EntityZ(p))
```
```output
2, 0, 3
```

### Exercise 2

A negative roll turns clockwise, seen from the front, so the hand moves from 12 o'clock to 3 o'clock:

```basic title="Solution 2: a clock hand"
Dim hub As Integer = CreatePivot()
Dim hand As Integer = CreateCube()
ScaleEntity hand, 0.1, 1, 0.1
EntityParent hand, hub
PositionEntity hand, 0, 1, 0
TurnEntity hub, 0, 0, -90
Print CLng(EntityX(hand, True)) & ", " & CLng(EntityY(hand, True)) & ", " & CLng(EntityZ(hand, True))
```
```output
1, 0, 0
```

### Exercise 3

The camera is 1 and the cubes are 2, 3 and 4. Freeing cube 3 does not free its number, so the sphere gets 5:

```basic title="Solution 3: handles are not reused"
Dim cam As Integer = CreateCamera()
Dim cubes(1 To 3) As Integer
Dim i As Integer
For i = 1 To 3
    cubes(i) = CreateCube()
Next
FreeEntity cubes(2)
Print "sphere " & CreateSphere()
```
```output
sphere 5
```

### Exercise 4

`"Spot"` compiles, because the case of a light kind does not matter. `"torch"` is not a light kind, so the checker
reports WB2501:

```basic error=WB2501 title="Solution 4: torch is not a light kind"
Dim torch As Integer = CreateLight("torch")
```
