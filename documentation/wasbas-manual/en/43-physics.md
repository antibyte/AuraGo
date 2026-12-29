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

## Two short ways to start

Each solver runs in its own local WebAssembly module. The player loads just the dimensions you use.
Open **Moonhop** to steer an animated rabbit or **Starbowl** to knock down a rack of modelled pins.
**Pinwheel** and **Breakwater** show how to play with the built-in shapes.

### Give an existing object a body {#ref-physics2d}

{{names Physics3D}}

Set the object's size and starting pose, then call `Physics2D sprite` or `Physics3D model` once.
The next step moves the object. Add a mass of `0` for scenery or `-1` for a platform you move yourself.
Any positive mass makes the object dynamic. The default is 1 kg.

```syntax
Physics2D sprite [, mass [, shape]]
Physics2D image, x, y [, mass [, shape]]
Physics3D model [, mass [, shape]]
```

In 2D use a [[Sprite2D]] or pass a picture from [[LoadImage]] or [[CreateImage]] with its centre in pixels.
Both calls return a body handle. For an existing sprite you can also read it from [[Sprite2D.Body]].

```basic title="Give a painted tile a push"
Dim tile As Integer = CreateImage(2, 2)
SetPixel tile, 0, 0, &HFFB548
SetPixel tile, 1, 0, &HFFB548
SetPixel tile, 0, 1, &H57E2C2
Dim badge As New Sprite2D(tile, 120, 45)
badge.Zoom(18)
Physics2D badge
ApplyImpulse2D badge.Body, 80, 0
PhysicsStep2D
DrawPhysics2D
RemoveBody2D badge.Body
Print badge.Body
```
```output
 0
```

- The default `"auto"` and `"hull"` wrap the opaque pixels of the selected frame in a convex outline. Dents
  and holes fill in. An empty picture uses its four corners. For a simpler shape use `"box"` or `"circle"`
  around the frame. For example, `Physics2D wheel, 2, "circle"` makes a round 2 kg body.
- The sprite's pivot is the body's origin. Call `sprite.Update(dt)` as usual for animation. [[PhysicsStep2D]]
  applies changes to X, Y and Angle, advances the world and writes the new pose back. [[DrawPhysics2D]]
  draws the shapes followed by the live sprites. Use `sprite.Draw()` instead for your own draw order.
- [[RemoveBody2D]] and [[ClearPhysics2D]] release the binding and leave your picture and sprite intact.
  Remove the body before freeing the picture. To fit a new frame or size, remove the body and attach it again.

In 3D pass a top-level entity handle or a [[Mesh]] or [[Entity]] object. The result is the entity handle.
The default `"auto"` uses the matching shape for simple primitives and a convex hull for other geometry,
including child meshes. Flat geometry gets a thin box. For a group, parent the parts to one [[CreatePivot]]
and give the pivot a body. The entire group then moves together. See [[AddBody]] for the other shapes.

```basic no-run title="Drop a cone onto a platform"
PhysicsScene3D
Floor3D 0
Dim model As Mesh = Mesh.Cone()
model.Position(0, 4, 0)
Physics3D model
Do
    PhysicsFrame3D
Loop
```

Both dimensions measure the shape once. An invalid shape, a second body on the same object or a mass
below zero other than `-1` raises [[rt5]]. Use [[RemoveBody]] to detach a 3D body.

### Start with a built-in shape

In 2D the origin is at the top left. Measure positions from the centres of shapes. One metre is 100 pixels.
Gravity starts at 981 pixels per second squared, downwards.

```basic no-run title="A bouncing ball in 2D"
Screen 640, 360
Dim ground As Integer = Floor2D(320, 340, 640)
Dim orb As Integer = Ball2D(320, 40, 18)
BodyMaterial2D orb, 0.3, 0.92
Do
    PhysicsFrame2D
Loop
```

In 3D use metres and positive Y for up. The same idea works with a lit view and ordinary mesh handles.

```basic no-run title="A bouncing ball in 3D"
PhysicsScene3D
Dim ground As Integer = Floor3D(0)
Dim orb As Integer = Ball3D(0, 4, 0, 0.6)
BodyMaterial3D orb, 0.3, 0.92
Do
    PhysicsFrame3D
Loop
```

These constructors default to a 1 kg dynamic body. Pass a positive mass for a moving object, 0 for fixed scenery
or -1 for a platform you move yourself. An optional RGB integer after the mass sets the colour. A floor is
always fixed. All sizes are full dimensions apart from radii. Invalid sizes or masses raise error 5.
The 3D commands from earlier versions also accept a 3D suffix. For instance, `PhysicsStep3D` and
`PhysicsStep` advance the same world. Reuse an existing model with [[AddBody]].

### Quick 3D scene and frames {#ref-physicsscene3d}

{{names PhysicsFrame3D, Ball3D, Box3D, Cylinder3D, Floor3D, PhysicsFrame2D}}

Call `PhysicsScene3D [width, height]` once for a 960 × 576 default view with a camera and two lights.
`PhysicsFrame3D` calls [[PhysicsStep]], [[RenderWorld]] and [[Flip]]. `PhysicsFrame2D [background]` clears to dark
blue by default, then calls [[PhysicsStep2D]], [[DrawPhysics2D]] and [[Flip]]. Use either shortcut once per frame.
For overlays or mixed worlds call the individual operations and finish with one shared Flip.

```syntax
Ball3D(x, y, z, radius [, mass, tint])
Box3D(x, y, z, width, height, depth [, mass, tint])
Cylinder3D(x, y, z, radius, height [, mass, tint])
Floor3D(y [, width, depth, tint])
```

`Floor3D` centres a 20 × 20 slab on X and Z, with the top surface at Y. Free a 3D shape with [[FreeEntity]].


### Create a 2D body {#ref-ball2d}

{{names Box2D, Floor2D, Capsule2D, PolygonBody2D}}

Each function returns a body handle. Keep it to read the position, give a push or test for contacts.
A capsule has a straight middle and two semicircular ends. A regular polygon takes 3 to 32 corners.

{{signatures Ball2D}}

{{signatures Box2D}}

{{signatures Floor2D}}

{{signatures Capsule2D}}

{{signatures PolygonBody2D}}


### Advance and draw the 2D world {#ref-physicsstep2d}

{{names PhysicsGravity2D, DrawPhysics2D, BodyColor2D, RemoveBody2D, ClearPhysics2D}}

The step uses [[DeltaTime]] by default and accumulates 1/120-second ticks with at most 0.1 seconds accepted
per call. Draw all bodies or supply one handle. Attached sprites draw their current frame automatically.
Removing a body also frees its joints. Clearing resets gravity and removes all bodies in the 2D world.
Body and joint handles belong to their own dimension. Invalid handles raise error 5. Exceeding 8,192 live
2D bodies or 8,192 live joints per dimension raises error 7.

{{signatures PhysicsStep2D}}

{{signatures PhysicsGravity2D}}

{{signatures DrawPhysics2D}}

{{signatures BodyColor2D}}

{{signatures RemoveBody2D}}

{{signatures ClearPhysics2D}}


### Place a body and read its movement {#ref-positionbody2d}

{{names RotateBody2D, BodyX2D, BodyY2D, BodyAngle2D, SetVelocity2D, VelocityX2D, VelocityY2D, ApplyImpulse2D, BodyMaterial2D, BodyDamping2D, BodySleeping2D}}

Angles are clockwise degrees. Set the target of a kinematic body before stepping. Other bodies move to the
given position immediately. Velocities are pixels per second. Impulses are kg times pixels per second.
Friction, restitution and damping cannot be negative. A bounce of zero absorbs a hit, one is elastic.
Rapier combines both surfaces. Set both materials for predictable rebounds.

{{signatures PositionBody2D}}

{{signatures RotateBody2D}}

{{signatures BodyX2D}}

{{signatures BodyY2D}}

{{signatures BodyAngle2D}}

{{signatures SetVelocity2D}}

{{signatures VelocityX2D}}

{{signatures VelocityY2D}}

{{signatures ApplyImpulse2D}}

{{signatures BodyMaterial2D}}

{{signatures BodyDamping2D}}

{{signatures BodySleeping2D}}


### Observe collisions and find a body {#ref-collisioncount2d}

{{names CollisionA2D, CollisionB2D, CollisionSpeed2D, PickBody2D}}

Read up to 256 new pairs per 2D step with indices from zero. An index outside the list raises error 9.
Speed is the relative speed just before impact. Pick after stepping with world X and Y. Zero means no hit.
The headless model reports no contacts or picks and keeps explicit poses and velocities without integrating motion.

{{signatures CollisionCount2D}}

{{signatures CollisionA2D}}

{{signatures CollisionB2D}}

{{signatures CollisionSpeed2D}}

{{signatures PickBody2D}}


## Forces and queries in either dimension

### Push and spin {#ref-applyforce2d}

{{names ApplyForce3D, ApplyTorque2D, ApplyTorque3D, ClearForces2D, ClearForces3D, ApplyImpulseAt2D, ApplyImpulseAt3D, SetSpin2D, SetSpin3D, BodyGravity2D, BodyGravity3D, LockRotation2D, LockRotation3D, WakeBody2D, WakeBody3D}}

Forces and torques accumulate until you clear them. For a single push use an impulse.
The final coordinates of an off-centre impulse are the world point of application.
Spin is in degrees per second, gravity scale 0 makes a body weightless, and rotation locks keep characters upright.

{{signatures ApplyForce2D}}

{{signatures ApplyForce3D}}

{{signatures ApplyTorque2D}}

{{signatures ApplyTorque3D}}

{{signatures ClearForces2D}}

{{signatures ClearForces3D}}

{{signatures ApplyImpulseAt2D}}

{{signatures ApplyImpulseAt3D}}

{{signatures SetSpin2D}}

{{signatures SetSpin3D}}

{{signatures BodyGravity2D}}

{{signatures BodyGravity3D}}

{{signatures LockRotation2D}}

{{signatures LockRotation3D}}

{{signatures WakeBody2D}}

{{signatures WakeBody3D}}


### Sensors, fast objects and filters {#ref-bodysensor2d}

{{names BodySensor3D, BodyCCD2D, BodyCCD3D, BodyGroups2D, BodyGroups3D, Touching2D, Touching3D, Collided2D, Collided3D}}

Use a sensor as a goal line and enable continuous collision detection (CCD) for fast projectiles.
Pass False to disable a switch. Each group and filter is a 16-bit mask.
Each object's group must share at least one bit with the other's filter. Use Touching after a step for a
lasting contact, or Collided to check the start of a contact with a particular body or any body.

```basic no-run title="Count a goal once on entry"
Screen 640, 360
Dim goal As Integer = Box2D(320, 270, 240, 8, 0)
BodySensor2D goal
Dim ball As Integer = Ball2D(320, 52, 16)
BodyCCD2D ball
Do
    PhysicsStep2D
    If Collided2D(ball, goal) Then ApplyImpulse2D ball, 0, -1300
    Cls &H101633
    DrawPhysics2D
    Flip
Loop
```

{{signatures BodySensor2D}}

{{signatures BodySensor3D}}

{{signatures BodyCCD2D}}

{{signatures BodyCCD3D}}

{{signatures BodyGroups2D}}

{{signatures BodyGroups3D}}

{{signatures Touching2D}}

{{signatures Touching3D}}

{{signatures Collided2D}}

{{signatures Collided3D}}


### Cast a segment {#ref-raycast2d}

{{names RayCast3D, RayHitX2D, RayHitX3D, RayHitY2D, RayHitY3D, RayNormalX2D, RayNormalX3D, RayNormalY2D, RayNormalY3D, RayHitZ3D, RayNormalZ3D}}

After stepping, supply the two end points. Optionally skip one body, for example the shooter.
The result is the nearest body handle or zero. Read the hit point and surface normal before the next cast.
A miss resets both to zero.

{{signatures RayCast2D}}

{{signatures RayCast3D}}

{{signatures RayHitX2D}}

{{signatures RayHitX3D}}

{{signatures RayHitY2D}}

{{signatures RayHitY3D}}

{{signatures RayNormalX2D}}

{{signatures RayNormalX3D}}

{{signatures RayNormalY2D}}

{{signatures RayNormalY3D}}

{{signatures RayHitZ3D}}

{{signatures RayNormalZ3D}}


### Connect bodies {#ref-hinge2d}

{{names Hinge3D, Slider2D, Slider3D, Weld2D, Weld3D, Spring2D, Spring3D, Rope2D, Rope3D, BallJoint3D}}

Each joint connects two different bodies and returns a joint handle. The bodies stop colliding with one another.
Hinges, sliders and ball joints take one pivot in world coordinates. Use a nonzero axis for a 3D hinge or
slider. Align both bodies before adding a slider. A weld preserves the current relative pose.
A rope limits the distance between centres. A spring pulls or pushes towards its rest length.
Ropes need a positive length. Spring length, stiffness and damping must be nonnegative.

{{signatures Hinge2D}}

{{signatures Hinge3D}}

{{signatures Slider2D}}

{{signatures Slider3D}}

{{signatures Weld2D}}

{{signatures Weld3D}}

{{signatures Spring2D}}

{{signatures Spring3D}}

{{signatures Rope2D}}

{{signatures Rope3D}}

{{signatures BallJoint3D}}


### Drive, limit and release joints {#ref-jointmotor2d}

{{names JointMotor3D, JointLimits2D, JointLimits3D, FreeJoint2D, FreeJoint3D}}

Only hinges and sliders accept motors or limits. Use degrees for a hinge and world units for a slider.
The target speed is per second. Strength is a nonnegative velocity gain. Lower limits cannot exceed upper limits.
Freeing a joint leaves both bodies intact.

```basic no-run title="Build a motorised gate"
Screen 640, 360
Dim pin As Integer = Ball2D(320, 180, 8, 0)
Dim arm As Integer = Box2D(320, 180, 160, 12)
Dim drive As Integer = Hinge2D(pin, arm, 320, 180)
JointMotor2D drive, 90, 12000
Do
    PhysicsFrame2D
Loop
```

{{signatures JointMotor2D}}

{{signatures JointMotor3D}}

{{signatures JointLimits2D}}

{{signatures JointLimits3D}}

{{signatures FreeJoint2D}}

{{signatures FreeJoint3D}}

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
| `"auto"` | fits a primitive or wraps the model and its attached parts |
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
- A pivot needs a mesh or model below it. Empty pivots, cameras, lights, emitters and point clouds have no shape.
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
