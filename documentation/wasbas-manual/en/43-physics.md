---
id: physics
title: Physics and picking
summary: Give entities bodies that fall, bounce and collide, step the simulation, read the contacts, and find the entity under the mouse.
---

In a game, things fall, bounce off each other and come to rest. WasBas has a physics engine, Rapier, that does this for
you. You give an entity a *body*, and each `PhysicsStep` moves the bodies by the laws of motion. The engine places the
entities, and your program reads what happened. This chapter also shows *picking*: finding the entity under a point of
the screen, such as the mouse.

> [!NOTE]
> Physics and picking run in the browser and in the Node runtime's real mode. The interpreter, which checks the
> examples of this handbook, and the Node model mode only keep track of the bodies and check every call. `SetVelocity`
> stores a velocity, and `VelocityX`, `VelocityY` and `VelocityZ` read it back. `PhysicsStep` and `ApplyImpulse` do
> nothing, `BodySleeping` is `False`, `CollisionCount` is 0, and `CameraPick` gives 0. The examples here print only
> values that are the same everywhere.

## Bodies

```syntax
AddBody *entity*, *kind*, *shape* [, *mass*]
RemoveBody *entity*
BodyMaterial *entity*, *friction*, *bounce*
BodyDamping *entity*, *linear*, *angular*
PhysicsGravity *x*, *y*, *z*
```

`AddBody` gives an entity a body. *mass* is in kilograms and is 1 when you leave it out. There are three kinds:

| Kind | How it moves |
|---|---|
| `"dynamic"` | by gravity, pushes and contacts; the engine moves its entity |
| `"static"` | never by itself; for floors and walls |
| `"kinematic"` | where your program puts its entity; it pushes dynamic bodies out of its way |

The engine needs a simple *collider* shape for each body. `AddBody` makes it from the shape of the entity's meshes at
that moment, scaled by the entity's size:

| Shape | The collider |
|---|---|
| `"box"` | the box around the meshes |
| `"sphere"` | a ball whose radius is the largest half side of that box |
| `"capsule"` | a pill along Y; its radius is the larger half side in X and Z |
| `"cylinder"` | a cylinder along Y, with the same radius |
| `"cone"` | a cone along Y, with the same radius |
| `"hull"` | the tightest shape around all corners without dents |
| `"mesh"` | the exact triangles; for static and kinematic bodies only |

A later `ScaleEntity` does not change the collider. A plane has no height, so its box becomes a slab 1 centimetre thick.

The rules of `AddBody`:

- An entity has at most one body, and only an entity on the scene, not below a parent, can have one. Put the visible
  parts of a car below the entity that has the body.
- Pivots, cameras, lights, emitters and point clouds have no shape and cannot have a body.
- *mass* must be above 0. A dynamic body cannot have the shape `"mesh"`.
- A kind or shape in quotes is checked before the program runs, and a wrong word is [[WB2501]]. Every other mistake,
  and a model without any triangles, raises runtime error 5.

`BodyMaterial` sets *friction*, which starts at 0.5, and *bounce*, which starts at 0. 0 does not bounce, and 1 bounces
back to the same height. `BodyDamping` slows the moving and the turning down, like air. Both start at 0. None of these
may be negative. Gravity starts at (0, -9.81, 0) metres per second squared, and `PhysicsGravity` changes it.
`RemoveBody` takes the body away, and the entity stays.

```basic title="A ball above a floor"
' The floor is static; the ball is dynamic and starts moving to the right
Dim floor As Integer = CreateCube()
ScaleEntity floor, 10, 0.2, 10
AddBody floor, "static", "box"
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 3, 0
AddBody ball, "dynamic", "sphere", 0.5
BodyMaterial ball, 0.4, 0.6
SetVelocity ball, 1, 0, 0
Print "velocity x " & VelocityX(ball)
If BodySleeping(ball) Then Print "asleep" Else Print "awake"
```
```output
velocity x 1
awake
```

## Stepping the world

```syntax
PhysicsStep [*dt*]
```

`PhysicsStep` moves the world on by *dt* seconds. Leave *dt* out to use [[DeltaTime]], the length of the last frame.
The engine always works in fixed steps of 1/60 second. It runs as many steps as *dt* holds, at most 5 per call, and
keeps the rest for the next call. A rest of more than one step after 5 steps is dropped, so a long pause does not make
the world race. After the steps, each dynamic body's place and turn are copied to its entity.

Call `PhysicsStep` once per frame, before `RenderWorld`:

```basic no-run title="A drop of ten boxes"
' Ten turned boxes fall onto a floor and come to rest
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 4, 10
LookAt cam, 0, 1, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -50, 30, 0
Dim floor As Integer = CreatePlane()
ScaleEntity floor, 20, 1, 20
AddBody floor, "static", "box"
Dim i As Integer
Dim box As Integer
For i = 1 To 10
    box = CreateCube()
    PositionEntity box, (i Mod 3) * 0.4 - 0.4, 1 + i * 1.2, 0
    TurnEntity box, 10 * i, 20 * i, 0
    AddBody box, "dynamic", "box", 2
Next
Do
    PhysicsStep
    RenderWorld
    Flip
Loop
```

The transform commands of chapter [[3d-scenes]] still work on an entity with a body. On a dynamic or static body, they
move the body to the new place at once and wake it. A kinematic body follows its entity during the next step, so it
pushes what is in its way.

## Pushing and reading bodies

```syntax
ApplyImpulse *entity*, *x*, *y*, *z*
SetVelocity *entity*, *x*, *y*, *z*
*v* = VelocityX(*entity*)
*asleep* = BodySleeping(*entity*)
```

`ApplyImpulse` gives a dynamic body a push at its middle, in newton seconds along the world axes. A push of 1 changes
the speed of a 1 kilogram body by 1 metre per second. `SetVelocity` sets the speed directly, in metres per second.
Both wake the body, and both work only on dynamic bodies. [[VelocityX]], [[VelocityY]] and [[VelocityZ]] read the
speed. A body that has not moved for a while falls asleep and costs no time until something touches it.
`BodySleeping` tells whether it sleeps. A static body always sleeps. Each of these commands raises runtime error 5 for
an entity without a body.

The [[Entity]] class has the same commands as members: `Body`, `Push`, `Velocity`, `VX`, `VY`, `VZ` and `Sleeping`:

```basic title="Bodies with the Entity class"
' Body is AddBody, Velocity is SetVelocity, VY is VelocityY, Push is ApplyImpulse
Dim crate As Mesh = Mesh.Cube()
crate.Position(0, 2, 0)
crate.Body("dynamic", "box", 3)
crate.Velocity(0, 4.5, 0)
Print "vy " & crate.VY
If crate.Sleeping Then Print "asleep" Else Print "awake"
crate.Push(0, 1, 0)
```
```output
vy 4.5
awake
```

## Contacts

```syntax
*n* = CollisionCount()
*a* = CollisionA(*index*)
*b* = CollisionB(*index*)
*speed* = CollisionSpeed(*index*)
```

After each `PhysicsStep`, the engine lists the *contacts* that started during that call: pairs of bodies that began to
touch. `CollisionCount` gives their number, at most 64. Index 0 is the first. `CollisionA` and `CollisionB` give the two
entities, and `CollisionSpeed` gives how fast they met: the difference of their speeds just before the step, in metres
per second. A static or sleeping body counts as still. Use the speed for the volume of an impact sound, as chapter
[[3d-sound]] shows. An index outside the list raises runtime error 9.

Write the loop as `For i = 0 To CollisionCount() - 1`. With no contacts, the loop runs zero times:

```basic title="Reading the contacts of a step"
' One step of 1/60 second: the ball is still in the air, so nothing touches yet
Dim floor As Integer = CreateCube()
ScaleEntity floor, 10, 0.2, 10
AddBody floor, "static", "box"
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 3, 0
AddBody ball, "dynamic", "sphere"
PhysicsStep 1 / 60
Dim i As Integer
For i = 0 To CollisionCount() - 1
    Print CollisionA(i) & " hit " & CollisionB(i) & " at " & CollisionSpeed(i)
Next
Print "contacts " & CollisionCount()
```
```output
contacts 0
```

## Picking

```syntax
*hit* = CameraPick(*camera*, *x*, *y*)
*h* = PickedEntity()
*px* = PickedX()
EntityPickable *entity*, *on*
```

`CameraPick` looks from the camera through the screen pixel (*x*, *y*) and returns the nearest entity it sees there,
or 0. It sees the same picture that `RenderWorld` draws from that camera. Only visible shapes can be picked. Emitters
and point clouds never can. When the shape is a part without its own handle, such as a part of a model, the result is
the nearest entity above it that has a handle. [[PickedEntity]] repeats the result. [[PickedX]], [[PickedY]] and
[[PickedZ]] give the point that was hit, in world space. `EntityPickable entity, False` makes an entity and its parts
unpickable, down to the next entity below it that has its own handle.

```basic no-run title="Clicking boxes away"
' A left click frees the box under the mouse
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 2, 8
LookAt cam, 0, 0, 0
Dim sun As Integer = CreateLight("directional")
RotateEntity sun, -45, 20, 0
Dim i As Integer
Dim box As Integer
Dim hit As Integer
For i = 0 To 4
    box = CreateCube()
    PositionEntity box, i * 1.5 - 3, 0, 0
Next
Do
    RenderWorld
    If MouseHit(1) Then
        hit = CameraPick(cam, MouseX(), MouseY())
        If hit <> 0 Then FreeEntity hit
    End If
    Flip
Loop
```

The model never picks. The next program prints `picked 0 at z 0` here. In the IDE, it picks the cube, handle 2, at a z
near -4.5:

```basic title="Picking in the model"
' The camera looks along -Z through the middle of the 640 x 360 screen
Dim cam As Integer = CreateCamera()
Dim box As Integer = CreateCube()
PositionEntity box, 0, 0, -5
Print "picked " & CameraPick(cam, 320, 180) & " at z " & PickedZ()
```
```output
picked 0 at z 0
```

## Common mistakes

### A body below a parent

Only an entity on the scene can have a body:

```basic runtime-error=5 title="A wheel below its car"
' Mistake: the wheel has a parent
Dim car As Integer = CreateCube()
Dim wheel As Integer = CreateCylinder()
EntityParent wheel, car
AddBody wheel, "dynamic", "cylinder"
```

Give the car the body, or give the wheel a body and no parent.

### A dynamic body with the mesh shape

Exact triangles cannot move freely. Use `"hull"` for a dynamic body with a complex shape:

```basic runtime-error=5 title="A moving body with exact triangles"
' Mistake: the shape mesh is for static and kinematic bodies
Dim rock As Integer = CreateSphere()
AddBody rock, "dynamic", "mesh"
```

### A misspelt kind

```basic error=WB2501 title="A body kind that does not exist"
' Mistake: the kind is spelt dynamic
Dim ball As Integer = CreateSphere()
AddBody ball, "dynamik", "sphere"
```

### Reading a body that is not there

`VelocityY` and the other body commands need a body:

```basic runtime-error=5 title="A velocity without a body"
' Mistake: AddBody was never called
Dim ball As Integer = CreateSphere()
Print VelocityY(ball)
```

## Summary

- `AddBody entity, kind, shape [, mass]` gives an entity on the scene a dynamic, static or kinematic body. The collider
  comes from the entity's meshes and size at that moment.
- `PhysicsStep` runs fixed steps of 1/60 second, at most 5 per call, and copies the dynamic bodies to their entities.
- `ApplyImpulse` and `SetVelocity` move dynamic bodies. `VelocityX/Y/Z` and `BodySleeping` read them.
- `CollisionCount`, `CollisionA`, `CollisionB` and `CollisionSpeed` list the contacts that started in the last step.
- `CameraPick` returns the entity under a screen pixel, or 0, and `PickedX/Y/Z` give the point that was hit.
- Physics and picking run in the browser and the Node real mode. The interpreter and the Node model mode only check the
  calls.

## Exercises

1. Make a static floor and five dynamic balls in a row. Give ball *i* (1 to 5) a bounce of *i* / 5, and print each
   handle with its bounce.
2. Make a paddle: a flat box with a kinematic body. Move it 2 metres to the right with `PositionEntity`, and print its
   x.
3. Why does `Print CollisionSpeed(0)` stop a program that has not stepped yet?

## Solutions

### Exercise 1

The floor is handle 1, so the balls are 2 to 6:

```basic title="Solution 1: five bounces"
Dim floor As Integer = CreatePlane()
ScaleEntity floor, 20, 1, 20
AddBody floor, "static", "box"
Dim i As Integer
Dim ball As Integer
For i = 1 To 5
    ball = CreateSphere()
    PositionEntity ball, i - 3, 2, 0
    AddBody ball, "dynamic", "sphere"
    BodyMaterial ball, 0.5, i / 5
    Print "ball " & ball & " bounce " & i / 5
Next
```
```output
ball 2 bounce 0.2
ball 3 bounce 0.4
ball 4 bounce 0.6
ball 5 bounce 0.8
ball 6 bounce 1
```

### Exercise 2

A kinematic body goes where its entity goes:

```basic title="Solution 2: a kinematic paddle"
Dim paddle As Integer = CreateCube()
ScaleEntity paddle, 2, 0.3, 0.5
AddBody paddle, "kinematic", "box"
PositionEntity paddle, 2, 0, 0
Print "paddle x " & EntityX(paddle)
```
```output
paddle x 2
```

### Exercise 3

The contact list is empty, so index 0 is outside it, and the program stops with runtime error 9:

```basic runtime-error=9 title="Solution 3: an empty contact list"
Print CollisionSpeed(0)
```
