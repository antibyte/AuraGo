---
id: reference-a
title: Abs to Atn
summary: The keywords and builtins from Abs to Atn, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with A. Each entry gives the form, the
rules and an example.

## Abs {#ref-abs}

{{signatures Abs}}

Returns the absolute value of *x*: a positive number stays the same, and a negative number loses its minus sign.
`Abs` keeps the type of its argument.

#### Parameters
- *x* — the number to measure. It can be an `Integer`, a `Long`, a `Single` or a `Double`, and the result has the same
  type.

#### Returns
A number of the same type as *x*. `Abs(-2.5)` is the `Double` 2.5, and `Abs(-5)` is the `Integer` 5.

#### Errors
- Runtime error [[rt6]] (Overflow) when `Option Checked` is on and *x* is the smallest `Integer` or `Long`. The positive
  partner of that value does not fit in its type.

#### Remarks
- Without `Option Checked On`, the smallest `Integer` stays negative: `Abs(-2147483648)` is -2147483648. Integer
  arithmetic wraps around by default, as [[Option]] explains.
- `Abs` does not change *x*. It returns a new value.
- `Single` and `Double` values never overflow here, so `Abs` of a `Double` has no error case.

#### Example
```basic
' Abs keeps the type of its argument
Dim height As Integer = -350
Dim drop As Double = -2.5
Dim depth As Long = -5000000000
Print "height: " & Abs(height)
Print "drop: " & Abs(drop)
Print "depth: " & Abs(depth)
```
```output
height: 350
drop: 2.5
depth: 5000000000
```

With `Option Checked On`, the same negation of the smallest `Integer` stops the program instead of wrapping:

```basic runtime-error=6
' With Option Checked On, the smallest Integer has no positive partner
Option Checked On
Dim low As Integer = -2147483647 - 1
Print "low: " & low
Print Abs(low)
```
```output
low: -2147483648
```

#### See also
[[Sgn]] · [[Int]] · [[Fix]] · [[Option]] · [[math]]

## AddBody {#ref-addbody}

{{signatures AddBody}}

Gives an entity a physics body. From then on [[PhysicsStep]] moves the entity, and other bodies collide with it. The
collider is measured from the entity's mesh at the moment of the call.

#### Parameters
- *entity* — the handle of a top-level entity with a shape: a primitive such as [[CreateCube]], a [[CreateMesh]] mesh
  or a model from [[LoadMesh]]. A pivot with mesh children can carry the body for the whole group.
- *kind* — a `String`, in any case:
  - `"dynamic"` — gravity and collisions move the body, and [[ApplyImpulse]] and [[SetVelocity]] act on it;
  - `"static"` — the body never moves by itself, like a floor or a wall;
  - `"kinematic"` — the program moves the body with the transform builtins, and it pushes dynamic bodies aside.
- *shape* — a `String`: `"auto"`, `"box"`, `"sphere"`, `"capsule"`, `"cylinder"`, `"cone"`, `"hull"` or `"mesh"`.
- *mass* — the mass in kilograms, a `Double` that defaults to 1. It must be greater than 0. Only a dynamic body uses
  it.

#### Errors
- Compile error [[WB2501]] when *kind* or *shape* is a string literal that is not one of the words above.
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist, already has a body or has a parent;
  when it is an empty pivot, camera, light, emitter, point cloud or [[FindChild]] child; when *kind* or *shape* is unknown;
  when *mass* is not greater than 0; and when a dynamic body asks for the shape `"mesh"`.
- In the browser, runtime error [[rt5]] also when the entity has no usable geometry, for example a [[CreateMesh]] mesh
  without triangles, or a `"hull"` of fewer than 4 points.

#### Remarks
- For a one-line shortcut use [[Physics3D]]. Its default `"auto"` fits a primitive or takes the convex hull of all
  mesh parts, using a thin box for flat geometry.
- The explicit shapes use the geometry and scale at the time of the call:
  - `"box"` uses the half sizes of the box;
  - `"sphere"` uses the largest half size as its radius;
  - `"capsule"`, `"cylinder"` and `"cone"` stand upright along Y, with the larger of the X and Z half sizes as their
    radius;
  - `"hull"` wraps the vertices tightly, and `"mesh"` uses the triangles themselves.
- Every half size is at least 5 mm, so a [[CreatePlane]] floor becomes a slab 1 cm thick.
- Scale an entity before `AddBody`. A later [[ScaleEntity]] changes the picture but not the collider.
- A new body has friction 0.5, bounce 0 and no damping. [[BodyMaterial]] and [[BodyDamping]] change them.
- The body belongs to its entity. [[RemoveBody]] takes it away, and [[FreeEntity]] and [[ClearWorld]] free it with the
  entity.
- The interpreter and the Node model mode check every rule except the geometry, and record the body, but they do not
  simulate it. The chapter [[physics]] explains bodies step by step.

#### Example
```basic
' A dynamic ball above a static ground; a new body is awake
Dim ground As Integer = CreateCube()
ScaleEntity ground, 10, 0.2, 10
AddBody ground, "static", "box"
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 3, 0
AddBody ball, "dynamic", "sphere", 2
Print "ball resting: " & BodySleeping(ball)
```
```output
ball resting: False
```

```basic runtime-error=5
' An empty pivot has no shape
Dim hub As Integer = CreatePivot()
AddBody hub, "dynamic", "box"
```

#### See also
[[RemoveBody]] · [[PhysicsStep]] · [[BodyMaterial]] · [[ApplyImpulse]] · [[physics]]

## AddHandler {#ref-addhandler}

`AddHandler Changed, AddressOf Show` registers a matching Sub for an event. Registrations run in order. Keep the same callback or receiver for [[ref-removehandler]].

## AddPoint {#ref-addpoint}

{{signatures AddPoint}}

Adds one coloured point to a point cloud from [[CreatePoints]].

#### Parameters
- *points* — the handle of a point cloud.
- *x*, *y*, *z* — the position of the point in metres, in the cloud's own space.
- *color* — the colour of the point, for example from [[RGB]].

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *points* is not a live point cloud.
- Runtime error [[rt7]] (Out of memory) when the cloud already holds 200,000 points.

#### Remarks
- A point keeps the size in pixels that [[CreatePoints]] set, however near or far it is.
- The cloud is an entity. Move, turn or scale it, and its points follow.
- Points are not lit by the lights, and [[CameraPick]] never hits them.
- The interpreter and the Node model mode count the points and check the limit, but keep no positions.

#### Example
```basic
' A 10 by 10 grid of points, half a metre apart
Dim cloud As Integer = CreatePoints(3)
Dim total As Integer = 0
Dim i As Integer
Dim j As Integer
For i = 0 To 9
    For j = 0 To 9
        AddPoint cloud, i / 2, 0, j / 2, RGB(80, 180, 255)
        total += 1
    Next
Next
Print "points: " & total
```
```output
points: 100
```

#### See also
[[CreatePoints]] · [[CreateEmitter]] · [[3d-look]]

## AddressOf {#ref-addressof}

`AddressOf Show` creates a callback for a named procedure. `AddressOf view.Show` binds the current object. The expected signature selects a matching overload. See [[ref-delegate]].

## AddTriangle {#ref-addtriangle}

{{signatures AddTriangle}}

Adds a triangle to a mesh from [[CreateMesh]]. Its corners are three vertex indexes that [[AddVertex]] returned.

#### Parameters
- *mesh* — the handle of a mesh from [[CreateMesh]].
- *a*, *b*, *c* — the indexes of the three corners, each from 0 to the number of vertices minus 1.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *mesh* is not a live [[CreateMesh]] mesh. A primitive or a loaded
  model is not one.
- Runtime error [[rt9]] (Subscript out of range) when an index is below 0 or not yet a vertex of the mesh.
- Runtime error [[rt7]] (Out of memory) when the mesh already has 2,000,000 triangles.

#### Remarks
- The front of a triangle is the side from which *a*, *b*, *c* run counter-clockwise. A built mesh shows only the
  front, so a triangle seen from behind is invisible. Swap two indexes to turn it round.
- The normals come from the triangles, so lighting works without extra data. Triangles that share an index are shaded
  smoothly across their common corner.
- The triangle appears at the next [[RenderWorld]].

#### Example
```basic
' One triangle that faces +Z: its corners run counter-clockwise seen from there
Dim tri As Integer = CreateMesh()
Dim a As Integer = AddVertex(tri, 0, 0, 0)
Dim b As Integer = AddVertex(tri, 1, 0, 0)
Dim c As Integer = AddVertex(tri, 0, 1, 0)
AddTriangle tri, a, b, c
Print "corners: " & a & ", " & b & ", " & c
```
```output
corners: 0, 1, 2
```

```basic runtime-error=9
' The mesh has the vertices 0, 1 and 2, so index 3 does not exist
Dim tri As Integer = CreateMesh()
Print "vertices " & AddVertex(tri, 0, 0, 0) & " " & AddVertex(tri, 1, 0, 0) & " " & AddVertex(tri, 0, 1, 0)
AddTriangle tri, 0, 1, 3
```

#### See also
[[AddVertex]] · [[VertexColor]] · [[CreateMesh]] · [[3d-scenes]]

## AddVertex {#ref-addvertex}

{{signatures AddVertex}}

Adds a corner point to a mesh from [[CreateMesh]] and returns its index. [[AddTriangle]] joins three indexes into a
triangle.

#### Parameters
- *mesh* — the handle of a mesh from [[CreateMesh]].
- *x*, *y*, *z* — the position in metres, in the mesh's own space.
- *u*, *v* — the texture coordinates, `Double` values that default to 0. 0, 0 is the bottom left corner of a texture,
  and 1, 1 is the top right corner.

#### Returns
An `Integer`: the index of the new vertex. The first vertex is 0, the next is 1, and so on.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *mesh* is not a live [[CreateMesh]] mesh.
- Runtime error [[rt7]] (Out of memory) when the mesh already has 1,000,000 vertices.

#### Remarks
- A new vertex is white. [[VertexColor]] gives it a colour, and [[EntityColor]] tints the whole mesh on top.
- Add a corner once and use its index in several triangles. The triangles then share the corner.

#### Example
```basic
' A square from four vertices and two triangles
Dim quad As Integer = CreateMesh()
Dim a As Integer = AddVertex(quad, 0, 0, 0, 0, 0)
Dim b As Integer = AddVertex(quad, 1, 0, 0, 1, 0)
Dim c As Integer = AddVertex(quad, 1, 1, 0, 1, 1)
Dim d As Integer = AddVertex(quad, 0, 1, 0, 0, 1)
AddTriangle quad, a, b, c
AddTriangle quad, a, c, d
Print "indexes: " & a & " " & b & " " & c & " " & d
```
```output
indexes: 0 1 2 3
```

```basic runtime-error=5
' A cube is a primitive, not a CreateMesh mesh
Dim cube As Integer = CreateCube()
Print AddVertex(cube, 0, 0, 0)
```

#### See also
[[AddTriangle]] · [[VertexColor]] · [[CreateMesh]] · [[TextureRepeat]]

## AgentAsk {#ref-agentask}

{{signatures AgentAsk}}

Asks the project agent or configured model. Requires `agent`.

#### Parameters
- *prompt* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print AgentAsk("Hello")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## AiConfidence {#ref-aiconfidence}

*Function*

```syntax
AiConfidence()
```

Returns the confidence that the engine gave for the last [[Understand]] or [[Extract]] call that finished, or for the last [[Transcribe]] or [[Describe]] result that was read. It is for display only. A program shows it and does not use it to decide anything.

#### Parameters
None.

#### Returns
A `Double`. It is 0 after a call that failed and when the engine gave no confidence.

#### Errors
None.

#### Remarks
- In the measurements, right answers had confidences from 0.02 to 0.88 and wrong answers reached 0.61. No threshold separates them, and the program has no threshold setting.
- After [[Transcribe]] it is the mean probability of the words, and after [[Describe]] it is the mean score of the objects. Both are 0 when there are none.
- The value belongs to the last call that finished. Read it straight after that call. A job sets it when its result is read.

#### Example
```basic
' Without a model no call finishes, so the confidence is 0
Print "confidence " & AiConfidence()
```
```output
confidence 0
```

#### See also
[[Understand]] · [[Understanding]] · [[AiReason]]

## AiContext {#ref-aicontext}

{{signatures AiContext}}

Sets facts that the later [[Understand]] and [[Extract]] calls get, such as the date. An empty text removes them.

#### Parameters
- *text* — the facts as a `String`, for example `"Today is Friday, 18 December 2026."`. At most 4000 UTF-16 units. `""` removes the facts.

#### Returns
Nothing.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *text* is longer than 4000 units.

#### Remarks
- A job keeps the facts that were set when it started. A later `AiContext` does not change a job that is already running.
- The facts are context for the model. They are not a script: the model reads them while it chooses a tool.

#### Example
```basic
AiContext "Today is Friday, 18 December 2026."
Print "context set"
```
```output
context set
```

#### See also
[[Understand]] · [[Extract]] · [[AiReady]]

## AiProgress {#ref-aiprogress}

{{signatures AiProgress}}

Returns how far the loading of the AI models that this program needs has come, from 0 to 1.

#### Parameters
None.

#### Returns
A `Double` from 0 to 1. It is 1 when the program needs no model.

#### Errors
None.

#### Remarks
- The value counts the bytes of all needed models together. The IDE shows the same progress in its model line.
- Without an engine, the value stays at 0 while a call needs a model.

#### Example
```basic
' A program that calls no model needs nothing to load
Print "Progress: " & AiProgress()
```
```output
Progress: 1
```

#### See also
[[AiWait]] · [[AiReady]]

## AiReady {#ref-aiready}

{{signatures AiReady}}

Returns True when every AI model that this program needs is loaded.

#### Parameters
None.

#### Returns
A `Boolean`. Without an engine it is False, also for a program that needs no model.

#### Errors
None.

#### Remarks
- `AiReady` only checks. [[AiWait]] waits until the answer is known.
- A job depends only on its own model. A missing mirage model stops [[Describe]] but not [[Understand]], although `AiReady` is False, because it looks at every model that the program needs.

#### Example
```basic
' Without an engine nothing is ready
Print AiReady()
```
```output
False
```

#### See also
[[AiWait]] · [[AiProgress]] · [[AiReason]]

## AiReason {#ref-aireason}

*Function*

```syntax
AiReason()
```

Returns the reason of the last [[Understand]] or [[Extract]] call that finished, or of the last job that failed.

#### Returns
A `String`. The reasons are:
- after [[Understand]]: `""` when at least one call ran, `refused: <text>` for the first refused call, `withheld` when only suppressed calls came back, and `no call` otherwise (see [[Understanding.Reason]]);
- after [[Extract]]: `no record`, `not grounded: <fields>` when the model could not ground a field in the text, or `negated request`;
- after [[Transcribe]] and [[Describe]]: `""` when the result gave an answer, also with empty text or no objects;
- error 92 in a browser: `missing`, `declined`, `offline`, `checksum`, `network`, `failed` or `no engine`. The Go interpreter, which the agent's tool and `wasbas-dev` use, gives one of `missing`, `checksum`, `failed` or `no engine`. `declined`, `offline` and `network` occur only in a browser;
- error 93: `engine restarted`, `engine stopped after repeated failures`, or the engine's own text cut to 200 characters.

#### Errors
None.

#### Remarks
- Each finished call replaces the reason. Read it right after the call that failed.

#### Example
```basic
Try
    Dim v() As Single = Embed("bread with rye flour")
    Print "vector " & UBound(v)
Catch e As RuntimeError
    Print "error " & e.Number & " " & AiReason()
End Try
```
```output
error 92 missing
```

#### See also
[[AiConfidence]] · [[Understanding.Reason]] · [[rt92]] · [[rt93]]

## AiWait {#ref-aiwait}

{{signatures AiWait}}

Waits until the AI models that this program needs are loaded. It returns True when all of them are loaded and False when one is not available. Without an engine it returns False at once.

#### Parameters
None.

#### Returns
A `Boolean`: True when every needed model is loaded.

#### Errors
None. A model that cannot be loaded gives False, and no error is raised here. The next call that needs that model raises [[rt92]] instead. A call that needs only a model that is loaded still runs.

#### Remarks
- Loading starts with the run. In the IDE a model is downloaded only after the player agrees. The question for a model that is not on the server yet appears once per run. **Download** starts the download and shows its progress. **Not now**, Escape, or stopping or starting the program while the question is open lets the run go on without the model, so calls that need it raise [[rt92]]. The next run asks again, also after a failed download. After a finished download the question does not come back.
- AI models also load when the IDE is opened over a plain `http://` address in the local network.
- `AiWait` waits while a model is still loading. It does not stop the program.
- A job depends only on its own model: [[Understand]] needs needle3, [[Transcribe]] needs whistle and [[Describe]] needs mirage. [[AiReady]] describes the models of the whole program.
- [[AiReady]] checks without waiting, and [[AiProgress]] reports how far the loading has come.

#### Example
```basic
' Without a model AiWait returns False at once
If AiWait() Then
    Print "ready"
Else
    Print "no model"
End If
```
```output
no model
```

#### See also
[[AiReady]] · [[AiProgress]] · [[AiReason]] · [[rt92]]

## And {#ref-and}

*Operator*

```syntax
*left* And *right*
```

Combines two values. When both sides are `Boolean`, the result is a `Boolean` that is `True` only when both sides are
`True`. When the sides are whole numbers, `And` combines them bit by bit.

#### Parameters
- *left*, *right* — the two values. Both can be `Boolean`, or whole numbers of type `Integer` or `Long`. A `Boolean`
  may stand next to a number: `True` counts as -1 there.

#### Returns
A `Boolean` when both sides are `Boolean`. Otherwise a whole number of the wider integer type, `Long` if either side
is a `Long`.

#### Errors
- Compile error [[WB2102]] when an operand is neither a `Boolean` nor a whole number, for example a `String`.

#### Remarks
- `True` is -1 and `False` is 0, so `And` on two Booleans gives the same answer as on bits: `True And False` is
  `False`.
- Bit by bit, `6 And 3` is 2, because 110 and 011 share only the bit for 2. `5 And 4` is 4.
- `And` binds more tightly than `Or` and less tightly than comparisons, so `a > 0 And b > 0` needs no parentheses.
  The chapter [[operators]] lists the full order.
- Both sides of `And` are always evaluated. [[AndAlso]] skips the right side when the left side is `False`.

#### Example
```basic
' And on Booleans is logical; on whole numbers it works bit by bit
Dim a As Boolean = True
Dim b As Boolean = False
Print "a And b: " & (a And b)
Print "6 And 3: " & (6 And 3)
Print "5 And 4: " & (5 And 4)
Print "both positive: " & (4 > 0 And 9 > 0)
```
```output
a And b: False
6 And 3: 2
5 And 4: 4
both positive: True
```

#### See also
[[AndAlso]] · [[Or]] · [[Not]] · [[Boolean]] · [[operators]]

## AndAlso {#ref-andalso}

*Operator*

```syntax
*left* AndAlso *right*
```

The logical `And` that stops early. When *left* is `False`, the result is `False` and *right* does not run. When
*left* is `True`, the result is the value of *right*.

#### Parameters
- *left*, *right* — the conditions. Both must be `Boolean`.

#### Returns
A `Boolean`.

#### Errors
- Compile error [[WB2102]] when an operand is not a `Boolean`. `AndAlso` has no bit-by-bit form, so `6 AndAlso 3` does
  not compile.

#### Remarks
- Put the test that guards a risky expression on the left. In `divisor <> 0 AndAlso total \ divisor > 2`, the division
  runs only when `divisor` is not zero.
- A function call on the right side runs only when the left side is `True`. A call that changes a variable therefore
  changes it only in that case.
- [[OrElse]] is the same form for `Or`: it skips its right side when the left side is `True`.
- Use [[And]] when both sides must be evaluated, or when the operands are whole numbers.

#### Example
```basic
' AndAlso does not divide by a zero divisor, because the left side is False
Dim divisors(1) As Integer
divisors(0) = 4
divisors(1) = 0
Dim i As Integer
For i = 0 To 1
    If divisors(i) <> 0 AndAlso 12 \ divisors(i) = 3 Then
        Print "12 \ " & divisors(i) & " is 3"
    Else
        Print "skipped divisor " & divisors(i)
    End If
Next
```
```output
12 \ 4 is 3
skipped divisor 0
```

> [!QBASIC]
> QBasic has `AND` but no short-circuit form. Its `AND` always evaluates both sides. `AndAlso` comes from Visual Basic
> .NET, where it works the same way.

#### See also
[[And]] · [[OrElse]] · [[If]] · [[Boolean]] · [[control-flow]]

## Animate {#ref-animate}

{{signatures Animate}}

Plays one animation clip of a model from [[LoadMesh]] in a loop, or stops it.

#### Parameters
- *entity* — the handle of the model.
- *clip* — the number of the clip, from 0 to [[AnimationCount]] minus 1, or -1 to stop the clip that plays.
- *speed* — the playing speed, a `Double` that defaults to 1. 2 plays twice as fast, and 0 holds the current pose.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or *clip* is below -1.

#### Remarks
- One clip plays at a time. A new clip replaces the one that plays and starts from its beginning.
- `Animate` with the clip that already plays changes only its speed; the clip does not restart.
- A clip number past the last clip is ignored, so `Animate` on a primitive does nothing.
- The clip moves on in each [[RenderWorld]], by the time of the last frame.
- A [[CopyEntity]] copy of a skinned model keeps its skin bound to the bones of the original. This is a known limit:
  the copy's own clips do not move it. Load the model a second time for a second animated figure.
- The interpreter and the Node model mode check the arguments but play nothing.

#### Example
```basic
' A primitive has no clips: AnimationCount is 0 and Animate ignores clip 0
Dim cube As Integer = CreateCube()
Print "clips: " & AnimationCount(cube)
Animate cube, 0
Print "nothing to play"
```
```output
clips: 0
nothing to play
```

```basic no-run
' Play the first clip of a model at half speed
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 1.5, 4
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -45, 30, 0
Dim robot As Integer = LoadMesh("assets/robot.glb")
If AnimationCount(robot) > 0 Then Animate robot, 0, 0.5
Do
    RenderWorld
    Flip
Loop
```

#### See also
[[AnimationCount]] · [[LoadMesh]] · [[3d-look]]

## AnimationCount {#ref-animationcount}

{{signatures AnimationCount}}

Returns the number of animation clips of a model from [[LoadMesh]].

#### Parameters
- *entity* — the handle of an entity.

#### Returns
An `Integer`: the number of clips. It is 0 for an entity without clips, such as a primitive or a pivot.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The clips are numbered from 0, in the order of the model file. [[Animate]] plays them.
- A [[CopyEntity]] copy of a model has the same clips.
- In the interpreter and the Node model mode `AnimationCount` is always 0, since they do not read model files.

#### Example
```basic
' A pivot and a cube have no clips
Print "pivot: " & AnimationCount(CreatePivot()) & ", cube: " & AnimationCount(CreateCube())
```
```output
pivot: 0, cube: 0
```

#### See also
[[Animate]] · [[LoadMesh]] · [[CopyEntity]]

## AnimationName {#ref-animationname}

{{signatures AnimationName}}

Reads the name stored in a model's animation clip.

#### Parameters
- *entity* — a live entity handle.
- *clip* — the zero-based index in the file.

#### Returns
A `String`. Missing clips and the headless interpreter return an empty string.

#### Errors
- Runtime error [[rt5]] for an invalid handle.

#### Example
```basic
Print "name=[" & AnimationName(CreateCube(), 0) & "]"
```
```output
name=[]
```

#### See also
[[AnimationCount]] · [[PlayAnimation]] · [[3d-look]]

## AnimationPlaying {#ref-animationplaying}

{{signatures AnimationPlaying}}

Checks playback on a single model instance.

#### Parameters
- *entity* — a live entity handle.

#### Returns
A `Boolean`. True while the clip is advancing, False at zero speed, after stopping, after
a single play finishes or when no clips are available.

#### Errors
- Runtime error [[rt5]] for an invalid handle.

#### Example
```basic
Print AnimationPlaying(CreatePivot())
```
```output
False
```

#### See also
[[PlayAnimation]] · [[Animate]] · [[RenderWorld]]

## ApplyImpulse {#ref-applyimpulse}

{{signatures ApplyImpulse}}

Gives a dynamic body a push at its centre. The push is an impulse along the world axes.

#### Parameters
- *entity* — the handle of an entity with a body.
- *x*, *y*, *z* — the impulse along the world X, Y and Z axes, `Double` values in newton seconds (kilogram metres per
  second).

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity has no body.

#### Remarks
- The speed changes by the impulse divided by the mass. An impulse of 5 adds 5 m/s to a body of 1 kg, and 1 m/s to a
  body of 5 kg.
- The push acts at the centre, so it does not make the body spin.
- A static or kinematic body ignores the push. A sleeping body wakes up.
- To set a speed directly, use [[SetVelocity]].
- In the interpreter and the Node model mode the push has no effect. They only check that the entity has a body.

#### Example
```basic no-run
' Press Space to make the ball jump
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 3, 8
LookAt cam, 0, 1, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -50, 30, 0
Dim ground As Integer = CreateCube()
ScaleEntity ground, 10, 0.2, 10
AddBody ground, "static", "box"
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 2, 0
AddBody ball, "dynamic", "sphere"
Do
    If KeyHit(KEY_SPACE) Then ApplyImpulse ball, 0, 5, 0
    PhysicsStep
    RenderWorld
    Flip
Loop
```

```basic runtime-error=5
' The cube has no body to push
Dim cube As Integer = CreateCube()
ApplyImpulse cube, 0, 5, 0
```

#### See also
[[SetVelocity]] · [[AddBody]] · [[PhysicsStep]] · [[physics]]

## As {#ref-as}

*Keyword*

```syntax
Dim *name* As *type*
Function *name*(*parameter* As *type*) As *type*
Catch *name* As *type*
For Each *item* As *type* In *source*
```

Gives a name its type. The name can be a variable, an array, a parameter, the result of a function, the variable of a
`Catch` clause or the item of a `For Each` loop. The type follows `As`, for example `Integer`, `String`, a `TYPE` or a
class.

#### Parameters
- *name*, *item* — the name that gets the type.
- *type* — the type. A `Dim` can also create an object with `As New`, as in `Dim counter As New Counter(10)`.

#### Errors
- Compile error [[WB2009]] when a `Dim` has neither `As` nor an initializer, because WasBas cannot tell the type.
- A `Catch` variable must have an exception class as its type. Any other type is compile error [[WB2401]].

#### Remarks
- `Dim a, b As Integer` gives both names the type `Integer`. The `As` applies to every name before it that has no type
  of its own.
- A `Dim` can set a start value after the type: `Dim n As Integer = 5`. Without `As`, the type comes from the
  initializer: `Dim n = 5` is an `Integer`, and `Dim s = "text"` is a `String`.
- A function gives its result type after the parameter list, as in `Function Area(w As Integer) As Integer`.
- The type of a variable never changes. Assigning a value of another type either converts it or is a compile error.
  The chapter [[variables]] explains the conversions.

#### Example
```basic
' As gives a variable, a parameter and a result their types
Function Area(w As Integer, h As Integer) As Integer
    Return w * h
End Function
Dim rooms(1) As Integer
rooms(0) = Area(3, 4)
rooms(1) = Area(2, 5)
Print "rooms: " & rooms(0) & " and " & rooms(1)
```
```output
rooms: 12 and 10
```

#### See also
[[Dim]] · [[Function]] · [[Catch]] · [[For]] · [[Class]] · [[types]]

## Asc {#ref-asc}

{{signatures Asc}}

Returns the code of the first character of *s*. The code is the UTF-16 code unit of that character, so `Asc("A")` is 65
and `Asc("a")` is 97.

#### Parameters
- *s* — the string. Only its first code unit is read.

#### Returns
An `Integer` from 0 to 65535.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *s* is the empty string, because it has no first character.

#### Remarks
- `Asc` is the reverse of [[Chr]]. For any one character inside the Basic Multilingual Plane, `Chr(Asc(c))` gives `c`
  back.
- A character outside the Basic Multilingual Plane, such as an emoji, takes two code units. `Asc` returns the first of
  them, which is the high surrogate.
- `Asc` reads the code of one character. To find the position of a character in a string, use [[InStr]].

#### Example
```basic
' Asc gives the code of the first character; Chr turns a code back into a character
Dim word As String = "Basic"
Print "first code: " & Asc(word)
Print "letter 3 code: " & Asc(Mid(word, 3, 1))
Print "back again: " & Chr(Asc(word))
```
```output
first code: 66
letter 3 code: 115
back again: B
```

```basic runtime-error=5
' Asc needs one character to read, and an empty string has none
Dim empty As String
Print "code: " & Asc(empty)
```

#### See also
[[Chr]] · [[Len]] · [[Mid]] · [[strings]]

## Async {#ref-async}

`Async Function Twice(n As Integer) As Task(Of Integer)` queues work on the calling instance. Use `Return n * 2` to supply the result. Methods can use `Me` and access the GUI. Use `Async Sub` or `As Task` for work without a result. See [[ref-await]].

## Atn {#ref-atn}

{{signatures Atn}}

Returns the arc tangent of *x* in radians: the angle whose tangent is *x*. The result lies between -π/2 and π/2, which
is about -1.5708 and 1.5708.

#### Parameters
- *x* — the tangent of the angle, a `Double`. An `Integer`, `Long` or `Single` value is converted to `Double` first.

#### Returns
A `Double` angle in radians.

#### Errors
None.

#### Remarks
- The angle is in radians, not degrees. A full turn is 2 × π. `Atn(1)` is π/4, so `4 * Atn(1)` is π.
- To turn an angle in radians into degrees, multiply it by 180 and divide by π, as the example does.
- For the reverse direction, see [[Cos]], [[Sin]] and [[Tan]]. The chapter [[math]] shows how the trigonometric
  functions fit together.

#### Example
```basic
' Four times Atn(1) is pi; a 45 degree slope comes out of Atn(1) too
Dim pi As Double
pi = 4 * Atn(1)
Print "pi is about " & Int(pi * 100) / 100
Print "a 45 degree slope is " & Int(Atn(1) * 180 / pi + 0.5) & " degrees"
```
```output
pi is about 3.14
a 45 degree slope is 45 degrees
```

#### See also
[[Cos]] · [[Sin]] · [[Tan]] · [[math]]

## Await {#ref-await}

`Print Await pending` reads a task, thread or AI job result. Inside an async procedure, a pending wait lets other tasks run. Use `Await Save()` to wait without reading a value. Exceptions propagate at the wait. Use `pending.Done` to poll and `pending.Cancel()` to request cancellation.
