---
id: reference-e
title: Effect2D to Extract
summary: Effects, Ellipse, the keywords, builtins and the classes Entity and Exception from Else to Extract, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with E, and the prelude classes `Entity`
and `Exception`.
Each entry gives the form, the rules and an example. Where a keyword belongs to a larger statement, its entry explains
its place there and points to the main entry.

## Effect2D {#ref-effect2d}

*Command*

```syntax
Effect2D *name*, *x*, *y* [, *size*, *age*, *tint*, *density*, *speed*, *rotation*, *opacity*, *seed*]
```

Draw one frame of an effect at *x*, *y*. Repeat the call before each [[Flip]].
The simplest moving fire needs just `Effect2D "fire", 160, 90` inside the frame loop.
The current camera and [[SetAlpha]] apply. A later drawing command can cover the effect.
WebGL2 draws procedural shaders. On a Canvas2D device the same particles use simpler shapes.

#### Parameters
- *name* is one of the 50 strings in [[EffectName2D]]. Case does not matter.
- *x*, *y* give the centre in pixels or camera units. For [[Effect3D]] add *z* in world units.
- *size* is a scale measured in the same units. It defaults to 96 in 2D and 1 in 3D. A typical effect extends about one size either side of the centre. Sparks can travel farther.
- *age* is elapsed time in seconds. Omit it or use -1 for the running clock, which repeats bursts. Pass 0 at impact and count upwards for one shot. Hold the value to freeze the effect.
- *tint* is an [[RGB]] colour. The default -1 selects the preset palette.
- *density* multiplies the number of particles from 0 to 4. At 0 only the large layers remain. A pure particle effect then disappears.
- *speed* multiplies elapsed time from 0 to 100. At 0 you see the initial frame.
- *rotation* turns the whole effect clockwise in degrees in 2D, or around the vertical axis in 3D. It starts at 0.
- *opacity* runs from invisible at 0 to full strength at 1.
- *seed* is an Integer. Change it to vary the paths of simultaneous effects without changing [[Rnd]].

Density, speed, opacity and seed default to 1. Arguments after the position are optional and positional.

Screen effects 31–50 read the picture drawn so far. They move or average the existing pixels.
They ignore *tint*. Use *size* as the lens radius and *density* as the strength (0 disables it).
For animated lenses, *seed* shifts the phase. Try `Effect2D "swirl", 160, 90, 68` after drawing
the landscape and before drawing a score. The score will stay sharp.

#### Errors
Error 5 means an unknown name or invalid number. Size must be positive and at most 1,000,000.
Explicit age must be between 0 and 100,000,000. Coordinates and rotation are limited in magnitude to 10^12 and 10^8 respectively.

#### Example
```basic title="A single explosion"
Screen 640, 360
For frame As Integer = 0 To 89
    Cls &H080C19
    Effect2D "explosion", 320, 180, 110, frame / 60.0, &HFF702B, 1.5
    Flip
Next
```

## Effect3D {#ref-effect3d}

*Command*

```syntax
Effect3D *name*, *x*, *y*, *z* [, *size*, *age*, *tint*, *density*, *speed*, *rotation*, *opacity*, *seed*]
```

Queues one frame at a point in the world. Place the call before [[RenderWorld]].
The camera projects the particles, floor seals, upright sheets and spherical shells.
Opaque surfaces hide what lies behind them. Effects do not write depth or create entity handles.
Each successful render consumes the queue. Submit the effects again for a second camera.
[[ClearWorld]] discards pending effects. A 3D display requires WebGL2.

See [[Effect2D]] for the common arguments and limits, and [[EffectName3D]] for the names.
Each layer or particle uses one of 8,192 slots between renders. A full queue raises error 7.
Reduce density or draw fewer effects. A missing WebGL2 device raises error 73.

#### Example
```basic title="A floating light above a magic seal"
Screen 640, 360
Dim cam As Integer = CreateCamera(42)
PositionEntity cam, 2, 1.6, 3.4
LookAt cam, 0, 0.3, 0
For frame As Integer = 0 To 119
    Effect3D "spellcast", 0, 0, 0, 1.2, frame / 60.0
    RenderWorld cam
    Flip
Next
```

## EffectName2D {#ref-effectname2d}

*Function*

```syntax
EffectName2D(*index*)
```

Returns the preset at an Integer index from 1 through 50. Any other index returns an empty string.
Try Lightworks for the first 30 and Glassworks for the 20 screen distortions.

| Index | 2D name | 3D name |
| --- | --- | --- |
| 1 | `fire` | `fire` |
| 2 | `sparkles` | `sparkles` |
| 3 | `lightning` | `lightning` |
| 4 | `explosion` | `explosion` |
| 5 | `spellcast` | `spellcast` |
| 6 | `smoke` | `smoke` |
| 7 | `fireworks` | `fireworks` |
| 8 | `portal` | `portal` |
| 9 | `shockwave` | `shockwave` |
| 10 | `healing` | `healing` |
| 11 | `rain` | `meteorshower` |
| 12 | `snow` | `blizzard` |
| 13 | `confetti` | `crystalburst` |
| 14 | `bubbles` | `fountain` |
| 15 | `hearts` | `spiritwisps` |
| 16 | `slash` | `tornado` |
| 17 | `laser` | `orbitalstrike` |
| 18 | `muzzleflash` | `thruster` |
| 19 | `comet` | `meteor` |
| 20 | `fireflies` | `galaxy` |
| 21 | `aurora` | `northernlights` |
| 22 | `plasma` | `reactor` |
| 23 | `nebula` | `supernova` |
| 24 | `ripple` | `waterfall` |
| 25 | `sunburst` | `lightpillars` |
| 26 | `vortex` | `singularity` |
| 27 | `hologram` | `forcefield` |
| 28 | `frost` | `icespikes` |
| 29 | `toxic` | `lavageyser` |
| 30 | `eclipse` | `wormhole` |
| 31 | `blur` | — |
| 32 | `motionblur` | — |
| 33 | `zoomblur` | — |
| 34 | `spinblur` | — |
| 35 | `transform` | — |
| 36 | `smudge` | — |
| 37 | `swirl` | — |
| 38 | `pinch` | — |
| 39 | `bulge` | — |
| 40 | `wave` | — |
| 41 | `ripplewarp` | — |
| 42 | `heatwave` | — |
| 43 | `frostedglass` | — |
| 44 | `pixelate` | — |
| 45 | `mirror` | — |
| 46 | `kaleidoscope` | — |
| 47 | `shear` | — |
| 48 | `squeeze` | — |
| 49 | `tunnel` | — |
| 50 | `slices` | — |

With an explicit age, `explosion`, `fireworks`, `shockwave`, `slash`, `muzzleflash`,
`crystalburst` and `supernova` end after 1.5 seconds of scaled time. All other effects continue.
To restart a burst, reset its age to zero.

## EffectName3D {#ref-effectname3d}

*Function*

```syntax
EffectName3D(*index*)
```

Returns the name in the 3D column of the [[EffectName2D]] table. The index is 1 through 30.
Other values return an empty string. Open Aether 3D to inspect the effects from different angles.

```basic
Print EffectName2D(3)
Print EffectName3D(27)
```
```output
lightning
forcefield
```

## Ellipse {#ref-ellipse}

{{signatures Ellipse}}

Draws an ellipse with its centre at *x*, *y* and the radii *rx* (across) and *ry* (up and down). With `filled` left out or
`True`, the ellipse is filled with *color*. With `filled` `False`, only its outline is drawn.

#### Parameters
- *x*, *y* — the centre of the ellipse, as `Double` values in pixels, or in world units while a [[Camera]] is on.
- *rx*, *ry* — the horizontal and the vertical radius in pixels, as `Double` values. Equal radii give a circle.
- *color* — the colour as an `Integer`, such as `RGB(255, 200, 0)`.
- *filled* — a `Boolean` that defaults to `True`.

#### Errors
None. A radius of 0 or less on either axis, or a centre that is not a finite number, draws nothing and raises no error.

#### Remarks
- Only the low 24 bits of *color* are used. Build the colour with [[RGB]], which keeps them in the right order.
- [[Circle]] is the same command for an ellipse with equal radii.
- Until the program calls [[Flip]] for the first time, drawing shows at once. After that, a drawing reaches the screen
  only at the next `Flip`.
- The chapter [[drawing-commands]] lists every shape command.

#### Example
```basic graphics frames=1 title="Filled and outlined ellipses"
' A filled ellipse, an outlined one, and a small circle as an ellipse with equal radii
Screen 320, 180
Cls RGB(16, 24, 48)
Ellipse 80, 90, 60, 30, RGB(0, 180, 120)
Ellipse 240, 90, 60, 30, RGB(255, 200, 0), False
Ellipse 160, 90, 12, 12, RGB(200, 60, 200)
Flip
```

#### See also
[[Circle]] · [[Triangle]] · [[Rect]] · [[RGB]] · [[drawing-commands]]

## Else {#ref-else}

*Keyword*

```syntax
If *condition* Then
    *statements*
Else
    *else statements*
End If

If *condition* Then *statements* [Else *else statements*]
```

Starts the branch of an `If` statement that runs when no condition before it was `True`. In a block `If`, the `Else`
branch runs when the `If` condition and every `ElseIf` condition are `False`. In a single-line `If`, the words after
`Else` on the same line form the branch that runs when the condition is `False`.

#### Remarks
- A block `If` has at most one `Else`, and it comes after every `ElseIf` clause. An `ElseIf` after `Else`, or a second
  `Else`, is compile error WB1018.
- A single-line `If` has an `Else` part and no `ElseIf`. The statements of both parts must be allowed in a single-line
  `If`; a `For`, `Do`, `While` or `Select` there is compile error WB1027.
- An `Else` that does not belong to an open `If` is compile error WB1014. The block `If` is described in
  [[control-flow]].

#### Example
```basic
' Else runs when the condition is False; the single-line form has one too
Dim n As Integer
For n = 1 To 3
    If n Mod 2 = 0 Then
        Print n & " is even"
    Else
        Print n & " is odd"
    End If
Next
Dim flag As Boolean = (n > 3)
If flag Then Print "done" Else Print "not done"
```
```output
1 is odd
2 is even
3 is odd
done
```

#### Errors
- Compile error WB1018 when an `ElseIf` follows `Else`, or when a second `Else` appears in the same `If`.
- Compile error WB1014 when `Else` stands outside an `If`.
- Compile error WB1027 when a single-line `If` holds a statement that needs a block.

#### See also
[[If]] · [[ElseIf]] · [[End]] · [[control-flow]]

## ElseIf {#ref-elseif}

*Keyword*

```syntax
If *condition* Then
    *statements*
ElseIf *condition* Then
    *statements*
[ElseIf *condition* Then
    *statements*]
[Else
    *else statements*]
End If
```

Adds a test to a block `If`. The conditions are tested in order, from the `If` down to the last `ElseIf`, and only the
first one that is `True` runs its statements. The rest are skipped, and so is the `Else` branch.

#### Remarks
- An `ElseIf` condition is tested only when every condition before it was `False`, so it may rely on those tests having
  failed.
- Any number of `ElseIf` clauses may follow the `If`. They must come before the `Else`.
- A single-line `If` has no `ElseIf`. Write a block `If` when you need one.
- An `ElseIf` after an `Else` is compile error WB1018.

#### Example
```basic
' ElseIf tests the next condition only when the ones before it were False
Dim score As Integer
For score = 95 To 55 Step -20
    If score >= 90 Then
        Print score & ": A"
    ElseIf score >= 80 Then
        Print score & ": B"
    ElseIf score >= 70 Then
        Print score & ": C"
    Else
        Print score & ": below C"
    End If
Next
```
```output
95: A
75: C
55: below C
```

#### Errors
- Compile error WB1018 when an `ElseIf` follows an `Else`.
- Compile error WB1014 when `ElseIf` stands outside an `If`.

#### See also
[[If]] · [[Else]] · [[End]] · [[control-flow]]

## Embed {#ref-embed}

*Function*

```syntax
Embed(text As String) As Single()
```

Returns the embedding of *text*: a vector of 3072 `Single` values from the needle3 model. The call waits until the vector is ready. [[StartEmbed]] gives the same vector as a background job.

#### Parameters
- *text* — the text to embed, 1 to 4000 UTF-16 units. An empty text or a longer one raises error 5.

#### Returns
A `Single()` of 3072 values. The values are not normalised: no threshold separates related from unrelated texts.

#### Errors
- [[rt92]] when no model is available. [[AiReason]] gives the reason.
- [[rt93]] when the engine fails.
- [[rt5]] for an empty text or one over 4000 units.

#### Remarks
- The vector is meant for ranking a text against a few short English theme descriptions written like tool descriptions, for example `Notes about cooking: recipes, food, kitchen, baking, ingredients.`
- It is weak for German texts, for comparing two texts with each other, and for absolute values. Compare the order of the scores, and never show them as percentages.
- The text is embedded as written. A prefix or a different spelling changes the vector.
- It takes about 13 to 18 ms per word. [[Similarity]] gives the cosine of two vectors.

#### Example
```basic
Try
    Dim v() As Single = Embed("bread with rye flour")
    Print "vector " & UBound(v)
Catch e As RuntimeError
    Print "no vector, error " & e.Number
End Try
```
```output
no vector, error 92
```

#### See also
[[StartEmbed]] · [[Similarity]] · [[AiReason]] · [[rt92]]

## EmitBurst {#ref-emitburst}

{{signatures EmitBurst}}

Makes an emitter release *count* particles at once, for explosions, sparks and puffs of dust.

#### Parameters
- *emitter* — the handle of an emitter from [[CreateEmitter]].
- *count* — the number of particles, an `Integer` of 0 or more.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *emitter* is not a live emitter or *count* is below 0.

#### Remarks
- The particles start at the emitter's position in the world, with the motion and look that [[EmitterMotion]] and
  [[EmitterLook]] set.
- An emitter never holds more particles than the *max* of [[CreateEmitter]]. A burst starts only as many as fit.
- A burst works on a quiet emitter too, one whose rate is 0, so one emitter can serve many explosions.
- Each emitter draws its random numbers from its own sequence, so a program shows the same particles on every run.
- The interpreter and the Node model mode check the arguments but make no particles.

#### Example
```basic
' A burst of 300 sparks that fall back down
Dim sparks As Integer = CreateEmitter(300)
EmitterMotion sparks, 5, 60, 0, -9.81, 0
EmitterLook sparks, RGB(255, 220, 120), RGB(255, 60, 0), 0.05, 0.01
EmitBurst sparks, 300
Print "burst from emitter " & sparks
```
```output
burst from emitter 1
```

```basic runtime-error=5
' A burst cannot have a negative count
Dim sparks As Integer = CreateEmitter(50)
EmitBurst sparks, -1
```

#### See also
[[CreateEmitter]] · [[EmitterRate]] · [[EmitterMotion]] · [[3d-look]]

## EmitSound {#ref-emitsound}

{{signatures EmitSound}}

Plays a sound from the position of an entity. The sound is louder when the listener is near, and it comes from the
side where the entity is.

#### Parameters
- *snd* — the handle of a sound from [[LoadSound]].
- *entity* — the handle of the entity that the sound comes from.
- *volume* — a `Double` from 0 to 4 that defaults to 1. Values outside that range are clamped.
- *pitch* — a `Double` from 0.25 to 4 that defaults to 1. 2 plays an octave higher and twice as fast. Values outside
  that range are clamped.
- *looped* — a `Boolean` that defaults to `False`. With `True` the sound repeats until it is stopped.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *snd* is not a loaded sound or the entity does not exist.

#### Remarks
- The voice starts at the entity's position in the world. It follows the entity in each [[RenderWorld]].
- Within 3 m the sound plays at full volume. Farther away it drops as 3 divided by the distance: half at 6 m and a
  tenth at 30 m. Beyond 200 m it stays at its 200 m level.
- The listener is the camera of the last [[RenderWorld]], unless [[SoundListener]] chose another entity.
- At most 32 voices play at once, counting every sound of the program. A new voice then stops the oldest one.
- A looping voice stops at [[FreeEntity]] of its entity, at [[ClearWorld]], at [[StopSound]] or [[FreeSound]] of its
  sound, and when the program ends normally. A one-shot voice plays to its end.
- The interpreter and the Node model mode check the arguments but play nothing. Node has no speaker.

#### Example
```basic no-run
' A humming orb that circles the camera; listen with headphones
Dim cam As Integer = CreateCamera()
Dim orb As Integer = CreateSphere()
EntityEmissive orb, RGB(80, 180, 255), 6
Dim hum As Integer = LoadSound("assets/hum.wav")
EmitSound hum, orb, 1, 1, True
Dim t As Double = 0
Do
    t += DeltaTime
    PositionEntity orb, Sin(t) * 5, 0, Cos(t) * 5
    RenderWorld
    Flip
Loop
```

```basic runtime-error=5
' Sound 0 was never loaded
Dim bell As Integer = CreateSphere()
EmitSound 0, bell
```

#### See also
[[SoundListener]] · [[LoadSound]] · [[CollisionSpeed]] · [[3d-sound]]

## EmitterLook {#ref-emitterlook}

{{signatures EmitterLook}}

Sets how the particles of an emitter change their colour and size from birth to death.

#### Parameters
- *emitter* — the handle of an emitter.
- *startColor*, *endColor* — the colours at the start and at the end of a particle's life, for example from [[RGB]].
- *startSize*, *endSize* — the sizes in metres at the start and at the end, `Double` values of 0 or more.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *emitter* is not a live emitter, or *startSize* or *endSize* is
  below 0.

#### Remarks
- Colour and size blend evenly from the start to the end value over the life of each particle.
- A new emitter is white, with a size of 0.1 m from start to end.
- Particles add their light. Dark colours fade toward nothing, so an end colour near black makes a soft finish.
- The new look applies to particles that start afterwards.
- The interpreter and the Node model mode check the arguments only.

#### Example
```basic
' Smoke: grey puffs that grow from 0.2 m to 1.5 m
Dim smoke As Integer = CreateEmitter(200)
EmitterRate smoke, 20, 4
EmitterMotion smoke, 0.6, 15, 0, 0.2, 0
EmitterLook smoke, RGB(90, 90, 90), RGB(10, 10, 10), 0.2, 1.5
Print "smoke " & smoke & " rises"
```
```output
smoke 1 rises
```

#### See also
[[EmitterMotion]] · [[EmitterRate]] · [[CreateEmitter]] · [[3d-look]]

## EmitterMotion {#ref-emittermotion}

{{signatures EmitterMotion}}

Sets the start speed, the spread and the gravity of the particles of an emitter.

#### Parameters
- *emitter* — the handle of an emitter.
- *speed* — the start speed in metres per second, a `Double`. Each particle varies it by up to 20 percent.
- *spread* — the half angle of the cone in which the particles start, in degrees from 0 to 180. 0 sends every particle
  along the emitter's +Y axis, 90 fills a half sphere and 180 a full sphere.
- *gx*, *gy*, *gz* — the gravity of the particles along the world axes, in metres per second squared. -9.81 for *gy*
  is the gravity of the Earth.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *emitter* is not a live emitter or *spread* is outside 0 to 180.

#### Remarks
- The cone points along the emitter's own +Y axis. Turn the emitter to aim it, for example with a pitch of -90 to
  shoot forward along -Z.
- The particle gravity is separate from [[PhysicsGravity]] and needs no physics.
- The new motion applies to particles that start afterwards.
- The interpreter and the Node model mode check the arguments only.

#### Example
```basic
' Sparks in a cone of 45 degrees that fall with gravity
Dim sparks As Integer = CreateEmitter(400)
EmitterRate sparks, 200, 1
EmitterMotion sparks, 6, 45, 0, -9.81, 0
Print "sparks " & sparks & " fly"
```
```output
sparks 1 fly
```

```basic runtime-error=5
' The spread is at most 180 degrees
Dim sparks As Integer = CreateEmitter(400)
EmitterMotion sparks, 6, 200, 0, 0, 0
```

#### See also
[[EmitterLook]] · [[EmitterRate]] · [[EmitBurst]] · [[3d-look]]

## EmitterRate {#ref-emitterrate}

{{signatures EmitterRate}}

Sets how many particles an emitter makes per second and how many seconds each one lives.

#### Parameters
- *emitter* — the handle of an emitter.
- *perSecond* — the particles per second, a `Double` of 0 or more. 0 stops the stream.
- *life* — the life of each particle in seconds, a `Double` greater than 0.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *emitter* is not a live emitter, *perSecond* is below 0 or *life*
  is not greater than 0.

#### Remarks
- About *perSecond* × *life* particles are alive at once. Give [[CreateEmitter]] a *max* at least that large, or the
  stream thins out.
- A rate of 0 stops new particles, and the ones already out live to their end.
- The particles start in each [[RenderWorld]], by the time of the last frame.
- The interpreter and the Node model mode check the arguments only.

#### Example
```basic
' A campfire: 60 flames per second, each living 0.8 seconds
Dim fire As Integer = CreateEmitter(100)
EmitterRate fire, 60, 0.8
EmitterMotion fire, 1.5, 20, 0, 0.5, 0
EmitterLook fire, RGB(255, 200, 80), RGB(200, 30, 0), 0.4, 0.1
Print "fire " & fire & " is burning"
```
```output
fire 1 is burning
```

```basic runtime-error=5
' A particle must live longer than 0 seconds
Dim fire As Integer = CreateEmitter(100)
EmitterRate fire, 60, 0
```

#### See also
[[CreateEmitter]] · [[EmitBurst]] · [[EmitterMotion]] · [[3d-look]]

## End {#ref-end}

*Statement*

```syntax
End [*exit code*]
End {If | Select | Sub | Function | Type | Class | Interface | Enum | Property | Operator | Try | Get | Set}
```

On its own, `End` stops the program at once. With an *exit code* it stops the program and gives that code to the host.
Followed by one of the block words, `End` closes the block that the word names: `End If`, `End Select`, `End Sub`,
`End Function`, `End Type`, `End Class`, `End Interface`, `End Enum`, `End Property`, `End Operator`, `End Try`, and
the accessor blocks `End Get` and `End Set`.

#### Parameters
- *exit code* — an expression that gives the exit code of the program. `End 3` stops the program with exit code 3.

#### Errors
- `End Namespace`, `End With` and `End Using` close their matching blocks.
- `End SyncLock`, `End Structure` and `End Module` produce compile error WB4001.
- A block closed with the wrong word, or not closed at all, is compile error WB1013 or WB1014.

#### Remarks
- The statements after an `End` that runs are not executed. The output printed before the `End` stays as it is.
- `End` cannot be caught by a `Try` statement, like the run limits, stack overflow (error 28) and out of memory
  (error 7). See [[exceptions]].
- `Stop` pauses the debugger, and it does nothing in a normal run. It does not end the program.

#### Example
```basic
' End stops the program; the lines after it never run
Dim n As Integer
For n = 1 To 10
    If n = 4 Then End
    Print n;
Next
Print "not reached"
```
```output
 1 2 3
```

#### See also
[[If]] · [[Select]] · [[Stop]] · [[exceptions]]

## Entity {#cls-entity}

*Class*

```syntax
Dim *name* As New Entity(*handle*)
```

An `Entity` holds the handle of a 3D entity and offers the entity builtins as members. It is the base class of
[[Mesh]], [[Camera3D]] and [[Light]], so their objects have every member below. A program can also wrap a handle it
already has, as in `New Entity(CreatePivot())`. `Entity` is part of the prelude, so a program uses it without an
`Import`.

Each member calls one builtin with the entity's handle:

| Members | Builtins |
|---|---|
| `Position`, `Move`, `Rotate`, `Turn`, `Scale` | [[PositionEntity]], [[MoveEntity]], [[RotateEntity]], [[TurnEntity]], [[ScaleEntity]] |
| `Forward` | [[MoveEntity]] along -Z |
| `PointAt`, `Face` | [[PointEntity]], [[LookAt]] |
| `Parent` | [[EntityParent]] |
| `Show`, `Hide`, `Free` | [[ShowEntity]], [[HideEntity]], [[FreeEntity]] |
| `X`, `Y`, `Z`, `Pitch`, `Yaw`, `Roll` | [[EntityX]], [[EntityY]], [[EntityZ]], [[EntityPitch]], [[EntityYaw]], [[EntityRoll]] |
| `WorldX`, `WorldY`, `WorldZ` | [[EntityX]], [[EntityY]], [[EntityZ]] with *global* `True` |
| `DistanceTo`, `Child` | [[EntityDistance]], [[FindChild]] |
| `SetColor`, `SetPBR`, `SetEmissive`, `SetAlpha` | [[EntityColor]], [[EntityPBR]], [[EntityEmissive]], [[EntityAlpha]] |
| `SetTexture`, `SetShadows` | [[EntityTexture]], [[EntityShadow]] |
| `Body`, `Push`, `Velocity` | [[AddBody]], [[ApplyImpulse]], [[SetVelocity]] |
| `VX`, `VY`, `VZ`, `Sleeping` | [[VelocityX]], [[VelocityY]], [[VelocityZ]], [[BodySleeping]] |
| `Emit` | [[EmitSound]] |

`New` and `Handle` are described with the other members below.

#### Remarks
- The object holds only the handle. Two objects with the same handle work on the same entity. An object outlives
  [[FreeEntity]], and its members then raise runtime error [[rt5]].
- The members raise the errors of their builtins.
- Builtins without a member, such as [[EntityPickable]] or [[EntityWireframe]], take `Handle`.
- `Handle`, `X`, `Y`, `Z`, `Pitch`, `Yaw`, `Roll`, `VX`, `VY`, `VZ` and `Sleeping` are properties, read without
  parentheses.
- Every entity faces -Z. `Forward` moves along that axis, and `Face` and `PointAt` turn it toward a target.
- The chapter [[3d-scenes]] shows the 3D classes at work.

#### Example
```basic
' Wrap a handle in an Entity and use its members
Dim box As New Entity(CreateCube())
box.Position(0, 1, 0)
box.Turn(0, 45, 0)
box.Forward(2)
Print "handle " & box.Handle & " at y " & box.Y & ", yaw " & CLng(box.Yaw)
```
```output
handle 1 at y 1, yaw 45
```

#### See also
[[Mesh]] · [[Camera3D]] · [[Light]] · [[Material]] · [[3d-scenes]]

### Entity.New {#cls-entity-new}

```syntax
New Entity(*handle*)
```

The constructor. It wraps an existing entity handle and creates no entity.

#### Parameters
- *handle* — the handle of an entity, an `Integer`.

#### Returns
A new `Entity`.

#### Remarks
- The constructor does not check the handle. A wrong handle raises runtime error [[rt5]] at the first member that uses
  it.

#### Example
```basic
' Wrap the handle of a light in an Entity
Dim lamp As New Entity(CreateLight("point"))
lamp.Position(0, 3, 0)
Print "lamp " & lamp.Handle & " at y " & lamp.Y
```
```output
lamp 1 at y 3
```

#### See also
[[Entity]] · [[Entity.Handle]]

### Entity.Handle {#cls-entity-handle}

```syntax
*entity*.Handle
```

A read-only property: the handle that the object holds. Pass it to builtins that have no member.

#### Returns
An `Integer`.

#### Example
```basic
' Handle passes the entity to a builtin without a member
Dim cube As New Entity(CreateCube())
EntityWireframe cube.Handle, True
Print "wire frame on entity " & cube.Handle
```
```output
wire frame on entity 1
```

#### See also
[[Entity]] · [[Entity.New]]

### Entity.Position {#cls-entity-position}

```syntax
*entity*.Position(*x*, *y*, *z*[, *global*])
```

Places the entity at *x*, *y*, *z* with [[PositionEntity]]: in its parent's space, or in the world when *global* is
`True`.

#### Parameters
- *x*, *y*, *z* — the position in metres, `Double` values.
- *global* — a `Boolean` that defaults to `False`.

#### See also
[[PositionEntity]] · [[Entity.Move]] · [[Entity.X]]

### Entity.Move {#cls-entity-move}

```syntax
*entity*.Move(*x*, *y*, *z*)
```

Moves the entity along its own axes with [[MoveEntity]], so a turned entity moves in the direction it faces.

#### Parameters
- *x*, *y*, *z* — the distances in metres along the entity's own X, Y and Z axes, `Double` values.

#### See also
[[MoveEntity]] · [[Entity.Forward]] · [[Entity.Position]]

### Entity.Forward {#cls-entity-forward}

```syntax
*entity*.Forward(*distance*)
```

Moves the entity *distance* metres in the direction it faces, along its -Z axis. It calls [[MoveEntity]] with 0, 0,
-*distance*.

#### Parameters
- *distance* — the distance in metres, a `Double`. A negative distance moves backwards.

#### Example
```basic
' Turned to a yaw of 90 degrees, the front points along -X
Dim walker As New Entity(CreatePivot())
walker.Rotate(0, 90, 0)
walker.Forward(3)
Print "x " & CLng(walker.X) & ", z " & CLng(walker.Z)
```
```output
x -3, z 0
```

#### See also
[[Entity.Move]] · [[MoveEntity]] · [[Entity.Turn]]

### Entity.Rotate {#cls-entity-rotate}

```syntax
*entity*.Rotate(*p*, *y*, *r*)
```

Sets the rotation with [[RotateEntity]], whatever the rotation was before.

#### Parameters
- *p* — the pitch in degrees: tilt up and down.
- *y* — the yaw in degrees: turn around the vertical axis.
- *r* — the roll in degrees: bank to the side.

#### See also
[[RotateEntity]] · [[Entity.Turn]] · [[Entity.Pitch]]

### Entity.Turn {#cls-entity-turn}

```syntax
*entity*.Turn(*p*, *y*, *r*)
```

Turns the entity from its current rotation by *p*, *y* and *r* degrees around its own axes, with [[TurnEntity]].

#### Parameters
- *p*, *y*, *r* — the extra pitch, yaw and roll in degrees, `Double` values.

#### See also
[[TurnEntity]] · [[Entity.Rotate]] · [[Entity.Yaw]]

### Entity.Scale {#cls-entity-scale}

```syntax
*entity*.Scale(*x*, *y*, *z*)
```

Sets the scale along the entity's own axes with [[ScaleEntity]]. 1 is the original size.

#### Parameters
- *x*, *y*, *z* — the scale factors, `Double` values.

#### See also
[[ScaleEntity]] · [[Entity.Position]]

### Entity.PointAt {#cls-entity-pointat}

```syntax
*entity*.PointAt(*target*)
```

Turns the entity so that its front (-Z) faces another entity, with [[PointEntity]].

#### Parameters
- *target* — an `Entity`. `Nothing` raises runtime error [[rt91]] (Object variable not set).

#### Example
```basic
' Aim a spot light at a cube
Dim cube As New Entity(CreateCube())
cube.Position(3, 4, 0)
Dim spot As New Entity(CreateLight("spot"))
spot.PointAt(cube)
Print "pitch " & CLng(spot.Pitch) & ", yaw " & CLng(spot.Yaw)
```
```output
pitch 53, yaw -90
```

#### See also
[[PointEntity]] · [[Entity.Face]]

### Entity.Face {#cls-entity-face}

```syntax
*entity*.Face(*x*, *y*, *z*)
```

Turns the entity so that its front (-Z) faces the world point *x*, *y*, *z*, with [[LookAt]].

#### Parameters
- *x*, *y*, *z* — the world point in metres, `Double` values.

#### See also
[[LookAt]] · [[Entity.PointAt]]

### Entity.Parent {#cls-entity-parent}

```syntax
*entity*.Parent(*parent*[, *keepWorld*])
```

Attaches the entity to another entity with [[EntityParent]]. With `Nothing` it attaches the entity to the world.

#### Parameters
- *parent* — an `Entity`, or `Nothing` for the world.
- *keepWorld* — a `Boolean` that defaults to `True`: the entity keeps its place in the world. With `False` it keeps
  its local position, which is now measured from the parent.

#### Example
```basic
' Carry a crate on a cart, then put it down where it is
Dim cart As New Entity(CreatePivot())
cart.Position(5, 0, 0)
Dim crate As New Entity(CreateCube())
crate.Parent(cart, False)
Print "on the cart: " & crate.WorldX()
cart.Position(8, 0, 0)
Print "cart moved: " & crate.WorldX()
crate.Parent(Nothing)
Print "put down: " & crate.X
```
```output
on the cart: 5
cart moved: 8
put down: 8
```

#### See also
[[EntityParent]] · [[Entity.WorldX]]

### Entity.Show {#cls-entity-show}

```syntax
*entity*.Show()
```

Shows a hidden entity again, with [[ShowEntity]].

#### See also
[[Entity.Hide]] · [[ShowEntity]]

### Entity.Hide {#cls-entity-hide}

```syntax
*entity*.Hide()
```

Hides the entity and everything below it, with [[HideEntity]]. A hidden entity is not drawn and not picked.

#### See also
[[Entity.Show]] · [[HideEntity]]

### Entity.Free {#cls-entity-free}

```syntax
*entity*.Free()
```

Frees the entity with everything below it, its body and its looping sounds, with [[FreeEntity]]. The object stays,
but its members then raise runtime error [[rt5]].

#### See also
[[FreeEntity]] · [[ClearWorld]]

### Entity.X {#cls-entity-x}

```syntax
*entity*.X
```

A read-only property: the x position in the parent's space, from [[EntityX]].

#### Returns
A `Double` in metres.

#### See also
[[Entity.WorldX]] · [[Entity.Y]] · [[Entity.Z]]

### Entity.Y {#cls-entity-y}

```syntax
*entity*.Y
```

A read-only property: the y position in the parent's space, from [[EntityY]].

#### Returns
A `Double` in metres.

#### See also
[[Entity.WorldY]] · [[Entity.X]] · [[Entity.Z]]

### Entity.Z {#cls-entity-z}

```syntax
*entity*.Z
```

A read-only property: the z position in the parent's space, from [[EntityZ]].

#### Returns
A `Double` in metres.

#### See also
[[Entity.WorldZ]] · [[Entity.X]] · [[Entity.Y]]

### Entity.Pitch {#cls-entity-pitch}

```syntax
*entity*.Pitch
```

A read-only property: the pitch in degrees, from [[EntityPitch]].

#### Returns
A `Double`.

#### See also
[[Entity.Yaw]] · [[Entity.Roll]] · [[Entity.Rotate]]

### Entity.Yaw {#cls-entity-yaw}

```syntax
*entity*.Yaw
```

A read-only property: the yaw in degrees, from [[EntityYaw]].

#### Returns
A `Double`.

#### See also
[[Entity.Pitch]] · [[Entity.Roll]] · [[Entity.Turn]]

### Entity.Roll {#cls-entity-roll}

```syntax
*entity*.Roll
```

A read-only property: the roll in degrees, from [[EntityRoll]].

#### Returns
A `Double`.

#### See also
[[Entity.Pitch]] · [[Entity.Yaw]]

### Entity.WorldX {#cls-entity-worldx}

```syntax
*entity*.WorldX()
```

Returns the x position in the world, from [[EntityX]] with *global* `True`.

#### Returns
A `Double` in metres. For a top-level entity it equals `X`.

#### See also
[[Entity.X]] · [[Entity.Parent]]

### Entity.WorldY {#cls-entity-worldy}

```syntax
*entity*.WorldY()
```

Returns the y position in the world, from [[EntityY]] with *global* `True`.

#### Returns
A `Double` in metres.

#### See also
[[Entity.Y]] · [[Entity.WorldX]]

### Entity.WorldZ {#cls-entity-worldz}

```syntax
*entity*.WorldZ()
```

Returns the z position in the world, from [[EntityZ]] with *global* `True`.

#### Returns
A `Double` in metres.

#### See also
[[Entity.Z]] · [[Entity.WorldX]]

### Entity.DistanceTo {#cls-entity-distanceto}

```syntax
*entity*.DistanceTo(*other*)
```

Returns the distance between the two entities in the world, from [[EntityDistance]].

#### Parameters
- *other* — an `Entity`. `Nothing` raises runtime error [[rt91]] (Object variable not set).

#### Returns
A `Double` in metres.

#### Example
```basic
' Two pivots 5 m apart
Dim a As New Entity(CreatePivot())
Dim b As New Entity(CreatePivot())
b.Position(3, 4, 0)
Print "distance: " & a.DistanceTo(b)
```
```output
distance: 5
```

#### See also
[[EntityDistance]] · [[Entity.WorldX]]

### Entity.Child {#cls-entity-child}

```syntax
*entity*.Child(*name*)
```

Returns an `Entity` for the named node below this entity, from [[FindChild]]. When no node has that name, the result is
an empty child that can still be moved. It is never `Nothing`.

#### Parameters
- *name* — the name of the node in the model, a `String`. Upper and lower case do not matter.

#### Returns
A new `Entity`. The same name gives the same handle again.

#### Example
```basic
' Child returns the same handle for the same name
Dim car As New Entity(CreateCube())
Dim wheel As Entity = car.Child("wheel")
Print "wheel " & wheel.Handle & ", again " & car.Child("wheel").Handle
```
```output
wheel 2, again 2
```

#### See also
[[FindChild]] · [[LoadMesh]]

### Entity.SetColor {#cls-entity-setcolor}

```syntax
*entity*.SetColor(*c*)
```

Sets the colour of the entity and of every mesh below it, with [[EntityColor]].

#### Parameters
- *c* — the colour, for example from [[RGB]].

#### See also
[[EntityColor]] · [[Material]]

### Entity.SetPBR {#cls-entity-setpbr}

```syntax
*entity*.SetPBR(*m*, *r*)
```

Sets how metallic and how rough the entity looks, with [[EntityPBR]].

#### Parameters
- *m* — the metalness, a `Double` from 0 to 1.
- *r* — the roughness, a `Double` from 0 to 1.

#### See also
[[EntityPBR]] · [[Material]]

### Entity.SetEmissive {#cls-entity-setemissive}

```syntax
*entity*.SetEmissive(*c*[, *i*])
```

Makes the entity glow in colour *c*, with [[EntityEmissive]].

#### Parameters
- *c* — the glow colour. 0 (black) turns the glow off.
- *i* — the intensity, a `Double` of 0 or more that defaults to 1.

#### See also
[[EntityEmissive]] · [[WorldBloom]]

### Entity.SetAlpha {#cls-entity-setalpha}

```syntax
*entity*.SetAlpha(*a*)
```

Sets the opacity of the entity, with [[EntityAlpha]].

#### Parameters
- *a* — a `Double` from 0 (invisible) to 1 (solid).

#### See also
[[EntityAlpha]] · [[Entity.Hide]]

### Entity.SetTexture {#cls-entity-settexture}

```syntax
*entity*.SetTexture(*t*[, *slot*])
```

Puts a texture into a slot of the entity, with [[EntityTexture]]. `Nothing` removes the texture from the slot.

#### Parameters
- *t* — a [[Texture]], or `Nothing`.
- *slot* — `"color"`, `"emissive"`, `"normal"`, `"roughness"` or `"bump"`, a `String` that defaults to `"color"`. The
  word is checked when the program runs, so a wrong one raises runtime error [[rt5]].

#### Example
```basic
' Put a texture on a cube, then take it off again
Dim cube As New Entity(CreateCube())
Dim tex As Texture = Texture.FromImage(CreateImage(8, 8))
cube.SetTexture(tex)
cube.SetTexture(Nothing)
Print "texture " & tex.Handle & " is off again"
```
```output
texture 1 is off again
```

#### See also
[[EntityTexture]] · [[Texture]]

### Entity.SetShadows {#cls-entity-setshadows}

```syntax
*entity*.SetShadows(*cast*[, *receive*])
```

Sets whether the entity casts and receives shadows, with [[EntityShadow]].

#### Parameters
- *cast* — a `Boolean`: `True` casts shadows.
- *receive* — a `Boolean` that defaults to `True`: `True` shows the shadows of others on the entity.

#### See also
[[EntityShadow]] · [[LightShadow]]

### Entity.Body {#cls-entity-body}

```syntax
*entity*.Body(*kind*, *shape*[, *mass*])
```

Gives the entity a physics body, with [[AddBody]].

#### Parameters
- *kind* — `"dynamic"`, `"static"` or `"kinematic"`.
- *shape* — `"auto"`, `"box"`, `"sphere"`, `"capsule"`, `"cylinder"`, `"cone"`, `"hull"` or `"mesh"`.
- *mass* — the mass in kilograms, a `Double` that defaults to 1.

#### Remarks
- The words pass through a variable, so the compiler does not check them. A wrong word raises runtime error [[rt5]].

#### See also
[[AddBody]] · [[Entity.Push]] · [[Entity.Velocity]]

### Entity.Push {#cls-entity-push}

```syntax
*entity*.Push(*x*, *y*, *z*)
```

Pushes the entity's dynamic body at its centre with an impulse along the world axes, with [[ApplyImpulse]].

#### Parameters
- *x*, *y*, *z* — the impulse in newton seconds, `Double` values.

#### See also
[[ApplyImpulse]] · [[Entity.Velocity]]

### Entity.Velocity {#cls-entity-velocity}

```syntax
*entity*.Velocity(*x*, *y*, *z*)
```

Sets the velocity of the entity's body in metres per second, with [[SetVelocity]].

#### Parameters
- *x*, *y*, *z* — the velocity along the world axes, `Double` values.

#### Example
```basic
' Throw a ball upward at 4.5 m/s
Dim ball As New Entity(CreateSphere())
ball.Body("dynamic", "sphere")
ball.Velocity(0, 4.5, 0)
Print "speed up: " & ball.VY & ", resting: " & ball.Sleeping
```
```output
speed up: 4.5, resting: False
```

#### See also
[[SetVelocity]] · [[Entity.VY]] · [[Entity.Push]]

### Entity.VX {#cls-entity-vx}

```syntax
*entity*.VX
```

A read-only property: the x velocity of the entity's body, from [[VelocityX]].

#### Returns
A `Double` in metres per second.

#### See also
[[Entity.VY]] · [[Entity.VZ]] · [[Entity.Velocity]]

### Entity.VY {#cls-entity-vy}

```syntax
*entity*.VY
```

A read-only property: the y velocity of the entity's body, from [[VelocityY]].

#### Returns
A `Double` in metres per second.

#### See also
[[Entity.VX]] · [[Entity.VZ]] · [[Entity.Velocity]]

### Entity.VZ {#cls-entity-vz}

```syntax
*entity*.VZ
```

A read-only property: the z velocity of the entity's body, from [[VelocityZ]].

#### Returns
A `Double` in metres per second.

#### See also
[[Entity.VX]] · [[Entity.VY]] · [[Entity.Velocity]]

### Entity.Sleeping {#cls-entity-sleeping}

```syntax
*entity*.Sleeping
```

A read-only property: `True` when the entity's body has come to rest, from [[BodySleeping]].

#### Returns
A `Boolean`.

#### See also
[[BodySleeping]] · [[Entity.Body]]

### Entity.Emit {#cls-entity-emit}

```syntax
*entity*.Emit(*sound*[, *volume*[, *pitch*[, *looped*]]])
```

Plays a sound from the position of the entity, with [[EmitSound]].

#### Parameters
- *sound* — the handle of a sound from [[LoadSound]].
- *volume* — a `Double` from 0 to 4 that defaults to 1.
- *pitch* — a `Double` from 0.25 to 4 that defaults to 1.
- *looped* — a `Boolean` that defaults to `False`.

#### Example
```basic runtime-error=5
' Sound 0 was never loaded, so there is nothing to play
Dim bell As New Entity(CreateSphere())
bell.Emit(0)
```

#### See also
[[EmitSound]] · [[Camera3D.Listen]] · [[3d-sound]]

## EntityAlpha {#ref-entityalpha}

{{signatures EntityAlpha}}

Sets the opacity of an entity and of every mesh below it.

#### Parameters
- *entity* — the handle of an entity.
- *alpha* — a `Double` from 0 (invisible) to 1 (solid, the default).

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or *alpha* is outside 0 to 1.

#### Remarks
- An entity with alpha 0 cannot be seen, but [[CameraPick]] still hits it. [[HideEntity]] hides it from both.
- Transparent surfaces are drawn after the solid ones. Where several transparent entities overlap, the nearer one can
  be drawn first.
- On a see-through entity, the transparent pixels of its [[EntityTexture]] fade out softly instead of being cut out.
  A fine pattern of set and unset pixels then looks like smoke or mist from a distance.
- The interpreter and the Node model mode check the value but keep no materials.

#### Example
```basic
' A pane of pale blue glass
Dim glass As Integer = CreateCube()
ScaleEntity glass, 2, 1.5, 0.02
EntityColor glass, RGB(150, 220, 255)
EntityAlpha glass, 0.3
Print "glass " & glass
```
```output
glass 1
```

```basic runtime-error=5
' Alpha is at most 1
Dim glass As Integer = CreateCube()
EntityAlpha glass, 1.5
```

#### See also
[[EntityColor]] · [[HideEntity]] · [[CreateTexture]] · [[3d-look]]

## EntityColor {#ref-entitycolor}

{{signatures EntityColor}}

Sets the colour of an entity and of every mesh below it, including the entities attached to it.

#### Parameters
- *entity* — the handle of an entity.
- *color* — the colour, for example from [[RGB]].

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- A colour texture ([[EntityTexture]]) is tinted by the colour. Use white to show the texture as it is.
- A built mesh multiplies the colour with its vertex colours ([[VertexColor]]).
- Lights, cameras, emitters and point clouds have no surface; `EntityColor` changes nothing on them. [[LightColor]] and
  [[EmitterLook]] set their colours.
- A [[CopyEntity]] copy shares its materials with the original until either one changes its look, so colouring one
  never colours the other.
- The interpreter and the Node model mode keep no materials.

#### Example
```basic
' Colour a whole group through its pivot, then give the roof its own colour
Dim rig As Integer = CreatePivot()
Dim cabin As Integer = CreateCube()
Dim roof As Integer = CreateCone(4)
EntityParent cabin, rig
EntityParent roof, rig
EntityColor rig, RGB(200, 60, 40)
EntityColor roof, RGB(90, 60, 40)
Print "group " & rig & " coloured"
```
```output
group 1 coloured
```

#### See also
[[EntityPBR]] · [[EntityTexture]] · [[EntityEmissive]] · [[3d-look]]

## EntityDistance {#ref-entitydistance}

{{signatures EntityDistance}}

Returns the distance between two entities in the world.

#### Parameters
- *a*, *b* — the handles of the two entities.

#### Returns
A `Double` in metres, measured between the world positions of the two entities, whatever their parents are.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when one of the entities does not exist.

#### Remarks
- The distance runs between the entities' positions, not between their surfaces.
- The interpreter and the Node model mode compute it exactly as the browser does.

#### Example
```basic
' Two pivots 5 m apart
Dim q As Integer = CreatePivot()
Dim r As Integer = CreatePivot()
PositionEntity q, 3, 4, 0
Print "distance: " & EntityDistance(q, r)
```
```output
distance: 5
```

```basic runtime-error=5
' The second entity was freed
Dim a As Integer = CreatePivot()
Dim b As Integer = CreatePivot()
FreeEntity b
Print EntityDistance(a, b)
```

#### See also
[[EntityX]] · [[PointEntity]] · [[3d-scenes]]

## EntityEmissive {#ref-entityemissive}

{{signatures EntityEmissive}}

Makes an entity and every mesh below it glow in a colour, as if lit from inside.

#### Parameters
- *entity* — the handle of an entity.
- *color* — the glow colour. 0 (black), the default of every mesh, turns the glow off.
- *intensity* — the strength, a `Double` of 0 or more that defaults to 1.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or *intensity* is below 0.

#### Remarks
- The glow does not light other entities. Add a point light ([[CreateLight]]) at the same place for that.
- With [[WorldBloom]], a part glows when *intensity* × the brightness of *color* rises about 1 above the bloom
  threshold. Under [[WorldSun]] with threshold 1.5, white needs an intensity of 2.5 or more. A blue orb of
  `RGB(80, 180, 255)` at intensity 6 reaches about 2.5.
- An emissive texture ([[EntityTexture]] slot `"emissive"`) shows only where the glow colour is not black.
- The interpreter and the Node model mode check the value but keep no materials.

#### Example
```basic
' A bulb that glows warm white, bright enough for bloom at threshold 1.5
Dim bulb As Integer = CreateSphere()
ScaleEntity bulb, 0.2, 0.2, 0.2
EntityEmissive bulb, RGB(255, 240, 200), 3
Print "bulb " & bulb & " glows"
```
```output
bulb 1 glows
```

```basic runtime-error=5
' The intensity cannot be negative
Dim bulb As Integer = CreateSphere()
EntityEmissive bulb, RGB(255, 0, 0), -1
```

#### See also
[[WorldBloom]] · [[EntityColor]] · [[CreateLight]] · [[3d-look]]

## EntityFlat {#ref-entityflat}

{{signatures EntityFlat}}

Shades an entity and every mesh below it with flat facets, or smoothly again.

#### Parameters
- *entity* — the handle of an entity.
- *on* — a `Boolean`: `True` shows flat facets and `False` shades smoothly.

#### Errors
- Compile error [[WB2011]] when *on* is a number such as `1`. Write `True` or `False`.
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- Flat facets give a low-poly look, best with few segments, such as `CreateSphere(6)`.
- The interpreter and the Node model mode keep no materials.

#### Example
```basic
' A low-poly gem: few segments, flat facets
Dim gem As Integer = CreateSphere(6)
EntityFlat gem, True
Print "gem " & gem
```
```output
gem 1
```

```basic error=WB2011
' Mistake: the switch is a Boolean; write True, not 1
Dim gem As Integer = CreateSphere(6)
EntityFlat gem, 1
```

#### See also
[[EntityWireframe]] · [[CreateSphere]] · [[3d-look]]

## EntityParent {#ref-entityparent}

{{signatures EntityParent}}

Attaches an entity to a parent entity. From then on the entity moves, turns and scales with its parent.

#### Parameters
- *entity* — the handle of the entity to attach.
- *parent* — the handle of the new parent, or 0 for the world.
- *keepWorld* — a `Boolean` that defaults to `True`. With `True` the entity keeps its place in the world, and its
  local position changes. With `False` it keeps its local position, which is now measured from the parent.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity or the parent does not exist, or when the parent is the
  entity itself or lies below it.

#### Remarks
- [[PositionEntity]], [[EntityX]] and the other local builtins work in the parent's space. With *global* `True` they
  work in the world.
- [[HideEntity]] and [[FreeEntity]] of a parent act on everything below it.
- An entity with a parent cannot get a body ([[AddBody]]). A dynamic body moves its entity only while the entity is
  top-level.
- The interpreter and the Node model mode compute parents exactly as the browser does.

#### Example
```basic
' A moon on a turned arm: its local z becomes a world x
Dim arm As Integer = CreatePivot()
PositionEntity arm, 10, 0, 0
RotateEntity arm, 0, 90, 0
Dim moon As Integer = CreateSphere()
EntityParent moon, arm, False
PositionEntity moon, 0, 0, -2
Print "moon in the world: " & CLng(EntityX(moon, True)) & ", " & CLng(EntityZ(moon, True))
Print "moon local z: " & EntityZ(moon)
```
```output
moon in the world: 8, 0
moon local z: -2
```

```basic runtime-error=5
' An entity cannot hang below its own child
Dim arm As Integer = CreatePivot()
Dim moon As Integer = CreateSphere()
EntityParent moon, arm
EntityParent arm, moon
```

#### See also
[[CreatePivot]] · [[EntityX]] · [[FreeEntity]] · [[3d-scenes]]

## EntityPBR {#ref-entitypbr}

{{signatures EntityPBR}}

Sets how metallic and how rough an entity and every mesh below it look.

#### Parameters
- *entity* — the handle of an entity.
- *metalness* — a `Double` from 0 to 1. 0, the default, is plastic, wood or stone; 1 is metal.
- *roughness* — a `Double` from 0 to 1. 0 is a mirror finish and 1 is fully matt. The default is 0.5.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist, or *metalness* or *roughness* is
  outside 0 to 1.

#### Remarks
- Metal shows little of its own light and much of its surroundings. It looks best with [[WorldSky]] or [[WorldSun]],
  whose light the metal reflects.
- A texture in the slot `"roughness"` ([[EntityTexture]]) varies the roughness across the surface.
- The interpreter and the Node model mode check the values but keep no materials.

#### Example
```basic
' Polished gold: fully metallic and fairly smooth
Dim ring As Integer = CreateTorus()
EntityColor ring, RGB(255, 200, 80)
EntityPBR ring, 1, 0.25
Print "gold ring " & ring
```
```output
gold ring 1
```

```basic runtime-error=5
' Metalness runs from 0 to 1
Dim ring As Integer = CreateTorus()
EntityPBR ring, 2, 0.5
```

#### See also
[[EntityColor]] · [[EntityEmissive]] · [[WorldEnvironment]] · [[3d-look]]

## EntityPickable {#ref-entitypickable}

{{signatures EntityPickable}}

Sets whether [[CameraPick]] can hit an entity.

#### Parameters
- *entity* — the handle of an entity.
- *on* — a `Boolean`: `True`, the default of every entity, lets picks hit it, and `False` lets them pass through.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The setting covers the entity's meshes and the meshes below it, down to the next entity with its own handle. That
  entity keeps its own setting.
- Emitters and point clouds are never hit, whatever the setting.
- A [[CopyEntity]] copy takes the setting of the original.
- The interpreter and the Node model mode never pick, so the setting has no effect there.

#### Example
```basic
' The ground should not catch the clicks meant for the units on it
Dim ground As Integer = CreatePlane()
ScaleEntity ground, 50, 1, 50
EntityPickable ground, False
Print "ground " & ground & " ignores picks"
```
```output
ground 1 ignores picks
```

#### See also
[[CameraPick]] · [[PickedEntity]] · [[physics]]

## EntityPitch {#ref-entitypitch}

{{signatures EntityPitch}}

Returns the pitch of an entity in degrees: how far it tilts up or down.

#### Parameters
- *entity* — the handle of an entity.

#### Returns
A `Double` in degrees, relative to the parent. A positive pitch tilts the front (-Z) up.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- Pitch, yaw and roll apply in the order yaw, then pitch, then roll.
- After [[RotateEntity]] the angles read back as they were set. After [[TurnEntity]], [[LookAt]], [[PointEntity]] or
  a physics step they are worked out again from the rotation: the pitch then lies from -90 to 90, the yaw and the roll
  from -180 to 180.
- The interpreter and the Node model mode compute the angles exactly as the browser does.

#### Example
```basic
' Look at a point 1 m lower and 1 m ahead: a pitch of -45 degrees
Dim cam As Integer = CreateCamera()
LookAt cam, 0, -1, -1
Print "pitch: " & CLng(EntityPitch(cam))
```
```output
pitch: -45
```

#### See also
[[EntityYaw]] · [[EntityRoll]] · [[RotateEntity]] · [[3d-scenes]]

## EntityRoll {#ref-entityroll}

{{signatures EntityRoll}}

Returns the roll of an entity in degrees: how far it banks to the side.

#### Parameters
- *entity* — the handle of an entity.

#### Returns
A `Double` in degrees, relative to the parent.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The angles follow the rules of [[EntityPitch]].
- [[TurnEntity]] turns around the entity's own axes. A tilt followed by a turn around the entity's own up axis
  therefore reads back as a roll, as the example shows.

#### Example
```basic
' Tilt 30 degrees, then turn 90 degrees around the own up axis: the tilt becomes a roll
Dim wing As Integer = CreateCube()
RotateEntity wing, 30, 0, 0
TurnEntity wing, 0, 90, 0
Print "pitch " & CLng(EntityPitch(wing)) & ", yaw " & CLng(EntityYaw(wing)) & ", roll " & CLng(EntityRoll(wing))
```
```output
pitch 0, yaw 90, roll 30
```

#### See also
[[EntityPitch]] · [[EntityYaw]] · [[TurnEntity]]

## EntityShadow {#ref-entityshadow}

{{signatures EntityShadow}}

Sets whether an entity and every mesh below it cast shadows and receive them.

#### Parameters
- *entity* — the handle of an entity.
- *cast* — a `Boolean`: `True` casts shadows onto other entities.
- *receive* — a `Boolean` that defaults to `True`: `True` shows the shadows of other entities on this one.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- Every new mesh casts and receives shadows. Shadows appear only when [[WorldShadows]] is on and a light has
  [[LightShadow]].
- Turn casting off for entities that should not darken the world, such as glass or a distant backdrop.
- The interpreter and the Node model mode keep no shadow settings.

#### Example
```basic
' A glass pane: shadows fall on it, but it casts none
Dim pane As Integer = CreateCube()
ScaleEntity pane, 2, 1.5, 0.02
EntityAlpha pane, 0.25
EntityShadow pane, False
Print "pane " & pane & " casts no shadow"
```
```output
pane 1 casts no shadow
```

#### See also
[[WorldShadows]] · [[LightShadow]] · [[3d-look]]

## EntityTexture {#ref-entitytexture}

{{signatures EntityTexture}}

Puts a texture into one slot of an entity and of every mesh below it. Texture 0 removes the texture from the slot.

#### Parameters
- *entity* — the handle of an entity.
- *texture* — a texture from [[LoadTexture]] or [[CreateTexture]], or 0.
- *slot* — a `String` in any case that defaults to `"color"`:
  - `"color"` — the picture on the surface, tinted by [[EntityColor]];
  - `"emissive"` — where the surface glows, in the colour of [[EntityEmissive]];
  - `"normal"` — a normal map, which adds fine bumps to the lighting;
  - `"roughness"` — its green channel varies the roughness of [[EntityPBR]];
  - `"bump"` — a grey height map: bright parts look raised.

#### Errors
- Compile error [[WB2501]] when *slot* is a string literal that is not one of the five words.
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist, *slot* is unknown, or *texture* is
  neither 0 nor a live texture.

#### Remarks
- [[AddVertex]] gives a built mesh its texture coordinates. Primitives and models bring their own.
- A colour texture whose image has transparent pixels cuts those parts out of the surface.
- [[FreeTexture]] removes a texture from every slot that shows it.
- The interpreter and the Node model mode check the arguments but keep no materials.

#### Example
```basic
' A checker texture as the colour and as a bump map of a cube
Dim img As Integer = CreateImage(2, 2)
SetPixel img, 0, 0, RGB(255, 255, 255)
SetPixel img, 1, 1, RGB(255, 255, 255)
SetPixel img, 1, 0, RGB(40, 40, 40)
SetPixel img, 0, 1, RGB(40, 40, 40)
Dim checker As Integer = CreateTexture(img)
Dim cube As Integer = CreateCube()
EntityTexture cube, checker
EntityTexture cube, checker, "bump"
Print "texture " & checker & " on cube " & cube
```
```output
texture 1 on cube 1
```

```basic error=WB2501
' Mistake: the colour slot is "color", not "diffuse"
Dim cube As Integer = CreateCube()
EntityTexture cube, 0, "diffuse"
```

#### See also
[[CreateTexture]] · [[LoadTexture]] · [[TextureRepeat]] · [[3d-look]]

## EntityWireframe {#ref-entitywireframe}

{{signatures EntityWireframe}}

Draws an entity and every mesh below it as a wire frame of its triangles, or solid again.

#### Parameters
- *entity* — the handle of an entity.
- *on* — a `Boolean`: `True` draws the wire frame and `False` draws the surface.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- A wire frame shows how a mesh is built, which helps when you build one with [[AddTriangle]].
- The interpreter and the Node model mode keep no materials.

#### Example
```basic
' Show a sphere as its frame of triangles
Dim ball As Integer = CreateSphere(12)
EntityWireframe ball, True
Print "wire ball " & ball
```
```output
wire ball 1
```

#### See also
[[EntityFlat]] · [[CreateMesh]] · [[3d-look]]

## EntityX {#ref-entityx}

{{signatures EntityX}}

Returns the x position of an entity: in its parent's space, or in the world when *global* is `True`.

#### Parameters
- *entity* — the handle of an entity.
- *global* — a `Boolean` that defaults to `False`.

#### Returns
A `Double` in metres. For a top-level entity both answers are the same.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- [[EntityY]] and [[EntityZ]] give the other two coordinates in the same way.
- The interpreter and the Node model mode compute positions exactly as the browser does.

#### Example
```basic
' A cube 2 m to the right of a pivot that stands at x 10
Dim hub As Integer = CreatePivot()
PositionEntity hub, 10, 0, 0
Dim kid As Integer = CreateCube()
EntityParent kid, hub, False
PositionEntity kid, 2, 0, 0
Print "local x: " & EntityX(kid) & ", world x: " & EntityX(kid, True)
```
```output
local x: 2, world x: 12
```

```basic runtime-error=5
' The ball was freed
Dim ball As Integer = CreateSphere()
FreeEntity ball
Print EntityX(ball)
```

#### See also
[[EntityY]] · [[EntityZ]] · [[PositionEntity]] · [[EntityParent]]

## EntityY {#ref-entityy}

{{signatures EntityY}}

Returns the y position of an entity: in its parent's space, or in the world when *global* is `True`.

#### Parameters
- *entity* — the handle of an entity.
- *global* — a `Boolean` that defaults to `False`.

#### Returns
A `Double` in metres. Y points up.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Example
```basic
' A ball placed 3 m up
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 3, 0
Print "height: " & EntityY(ball)
```
```output
height: 3
```

#### See also
[[EntityX]] · [[EntityZ]] · [[PositionEntity]]

## EntityYaw {#ref-entityyaw}

{{signatures EntityYaw}}

Returns the yaw of an entity in degrees: how far it is turned around the vertical axis.

#### Parameters
- *entity* — the handle of an entity.

#### Returns
A `Double` in degrees, relative to the parent. Yaw 0 faces -Z, yaw 90 faces -X and yaw -90 faces +X.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The angles follow the rules of [[EntityPitch]].

#### Example
```basic
' Facing +X is a yaw of -90 degrees, because the front is -Z
Dim cam As Integer = CreateCamera()
LookAt cam, 1, 0, 0
Print "yaw: " & CLng(EntityYaw(cam))
```
```output
yaw: -90
```

#### See also
[[EntityPitch]] · [[EntityRoll]] · [[TurnEntity]] · [[3d-scenes]]

## EntityZ {#ref-entityz}

{{signatures EntityZ}}

Returns the z position of an entity: in its parent's space, or in the world when *global* is `True`.

#### Parameters
- *entity* — the handle of an entity.
- *global* — a `Boolean` that defaults to `False`.

#### Returns
A `Double` in metres. Every entity faces -Z, so moving forward makes z smaller while the entity is unturned.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Example
```basic
' A camera at z 10 moves 4 m forward
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 0, 10
MoveEntity cam, 0, 0, -4
Print "z: " & EntityZ(cam)
```
```output
z: 6
```

#### See also
[[EntityX]] · [[EntityY]] · [[MoveEntity]]

## Enum {#ref-enum}

*Statement*

```syntax
[Public] Enum *name*
    *member* [= *value*]
    ...
End Enum
```

Declares an enumeration: a named type whose values are a list of named Integer constants. Each member is written
`*name*.*member*`, as in `Level.High`.

#### Parameters
- *name* — the name of the new type.
- *member* — a name for one value of the type.
- *value* — an Integer constant that gives the number of the member.

#### Remarks
- The first member is 0 unless it has a value. Each member without a value is one more than the member before it, so a
  member that follows `Medium = 5` is 6.
- A member value must be an Integer constant; any other value is compile error WB2215.
- An enum is a type of its own. A variable declared `As Level` accepts only `Level` values. Its default is the number 0,
  even when no member has that value.
- Enum values compare with `=`, `<>`, `<`, `>`, `<=` and `>=`, and `Select Case` works on them.
- Conversions are explicit: `CInt` gives the number of a value, and `CType` turns a number back into the type without
  checking it. `Print` and `&` show the number.
- `Public Enum` makes the type visible to other modules, as in [[modules]].

#### Example
```basic
' An enum names related Integer constants and is a type of its own
Enum Level
    Low
    Medium = 5
    High
End Enum
Dim lamp As Level = Level.Medium
Print "Medium is " & CInt(lamp)
Print "High is " & CInt(Level.High)
Print "Medium < High: " & (lamp < Level.High)
Dim spare As Level
Print "unset is " & CInt(spare)
```
```output
Medium is 5
High is 6
Medium < High: True
unset is 0
```

#### See also
[[Else]] · [[Integer]] · [[CInt]] · [[enums-operators]]

## Eof {#ref-eof}

*Function*

```syntax
Eof(*n*)
```

In QB mode, gives -1 (true) when the file opened `FOR INPUT` as number *n* has no more text to read, and 0 otherwise.

#### Parameters
- *n* — the file number of [[Open]].

#### Returns
-1 or 0.

#### Errors
- Runtime error 52 (Bad file name or number) when *n* is not an open file. See [[rt52]].
- Runtime error 54 (Bad file mode) when the file is open for `OUTPUT` or `APPEND`. See [[rt54]].

#### Example
```basic
'$DIALECT: QB
' Read lines until EOF says the file is used up
OPEN "list.txt" FOR OUTPUT AS #1
PRINT #1, "red": PRINT #1, "green"
CLOSE #1
OPEN "list.txt" FOR INPUT AS #1
DO WHILE NOT EOF(1)
    LINE INPUT #1, c$
    PRINT c$
LOOP
CLOSE #1
```
```output
red
green
```

#### See also
[[Open]] · [[Lof]] · [[LineInput]] · [[rt62]]

## Eqv {#ref-eqv}

*Operator*

```syntax
*left* Eqv *right*
```

Gives the logical equivalence of two values. On `Boolean` values the result is `True` when both sides are equal, and
`False` when they differ. On whole numbers the operator works bit by bit: a bit of the result is 1 where the two bits
are equal.

#### Remarks
- `a Eqv b` is the same as `Not (a Xor b)`.
- `Eqv` has a lower precedence than `Xor` and a higher one than `Imp`, so `a Xor b Eqv c` means `(a Xor b) Eqv c`. Use
  parentheses when you are not sure. The full table is in [[operators]].
- Both sides must be `Boolean`, or both whole numbers, which may have different widths. A `Boolean` with a number is
  compile error WB2102.

#### Example
```basic
' Eqv is True where both sides agree; on numbers it works bit by bit
Dim a As Integer = 12
Dim b As Integer = 10
Print a Eqv b
Print (3 > 2) Eqv (5 > 9)
Print True Eqv True
```
```output
-7
False
True
```

#### See also
[[Xor]] · [[Imp]] · [[Not]] · [[operators]]

## Erase {#ref-erase}

*Statement*

```syntax
Erase *array* [, *array* ...]
```

Resets one or more arrays. A dynamic array becomes empty, and a fixed-size array is cleared.

#### Parameters
- *array* — the name of an array variable. Several names are separated by commas.

#### Errors
- Compile error WB2107 when a name is not an array.

#### Remarks
- A dynamic array, declared with `Dim a() As Integer` and sized with `ReDim`, is released. Its upper bound becomes -1, so
  `UBound` gives -1 until the next `ReDim`.
- A fixed-size array, declared with `Dim a(2) As Integer`, keeps its bounds. Every element becomes 0, `False` or the
  empty string.
- After `Erase`, a `ReDim` of a dynamic array allocates it again, with every element set to its default value.
- The arrays themselves are described in [[arrays]].

#### Example
```basic
' Erase empties a dynamic array and clears a fixed one
Dim dyn() As Integer
ReDim dyn(2)
dyn(1) = 5
Dim fixed(2) As Integer
fixed(1) = 7
Erase dyn, fixed
Print "dynamic upper bound: " & UBound(dyn)
Print "fixed element: " & fixed(1)
ReDim dyn(2)
Print "after ReDim: " & dyn(1) & " " & UBound(dyn)
```
```output
dynamic upper bound: -1
fixed element: 0
after ReDim: 0 2
```

#### See also
[[ReDim]] · [[LBound]] · [[UBound]] · [[arrays]]

## Erl {#ref-erl}

*Function*

```syntax
Erl
```

In QB mode, gives the number of the last numbered line at or before the statement that raised the error. It gives 0
when no numbered line comes before that statement. Read it in an error handler.

#### Returns
A whole number.

#### Remarks
- Only line numbers count. A label with a name, such as `Handler:`, does not change `ERL`.
- `ERR` gives the number of the error. [[On]] names the handler, and [[Resume]] ends it.
- `Erl` exists only in QB mode. In the default dialect, [[RuntimeError.Line]] gives the line of any statement.

#### Example
```basic
'$DIALECT: QB
' ERL is the last line number at or before the failing statement
ON ERROR GOTO 900
d% = 0
10 PRINT "ten"
20 q% = 2 \ d%
PRINT "after 20"
END
900 PRINT "error " + LTRIM$(STR$(ERR)) + " near line " + LTRIM$(STR$(ERL))
RESUME NEXT
```
```output
ten
error 11 near line 20
after 20
```

#### See also
[[On]] · [[Resume]] · [[Error]] · [[RuntimeError.Line]] · [[errors]]

## Error {#ref-error}

*Statement*

```syntax
Error *number*
```

In QB mode, raises runtime error *number*, as if a statement had failed with it. An `On Error` handler can trap it.

#### Parameters
- *number* — the error number, a whole number from 1 to 255.

#### Errors
- Runtime error *number* itself. It stops the program when no handler traps it.
- Runtime error [[rt5]] (Illegal function call) when *number* is below 1 or above 255.

#### Remarks
- A number that has no text of its own is reported as `Runtime error` followed by the number.
- In the default dialect, `Throw New RuntimeError(number)` does the same. See [[RuntimeError]].
- [[On]] and [[Resume]] describe the handler.

#### Example
```basic runtime-error=13
'$DIALECT: QB
' ERROR n raises runtime error n
PRINT "checking"
ERROR 13
PRINT "never printed"
```
```output
checking
```

```basic
'$DIALECT: QB
' A handler traps the error that ERROR raises
ON ERROR GOTO Report
ERROR 42
PRINT "back again"
END
Report:
PRINT "error " + LTRIM$(STR$(ERR))
RESUME NEXT
```
```output
error 42
back again
```

#### See also
[[On]] · [[Resume]] · [[Erl]] · [[RuntimeError]] · [[errors]]

## Event {#ref-event}

`Event Changed(n As Integer)` declares a notification. Register receivers with [[ref-addhandler]], invoke them with [[ref-raiseevent]] and unsubscribe with [[ref-removehandler]].

## Exception {#cls-exception}

*Class*

```syntax
New Exception()
New Exception(*message* As String)
```

The base class of every exception. `Throw` raises an object of this class or of a class that inherits from it, and a
`Try` statement catches it by its type. `Exception` is part of the prelude, so a program can use it without an `Import`.

`Exception` has one property, `Message`, which gives the text of the exception. A program makes its own exception classes
by inheriting from `Exception` and passing a text to `MyBase.New`.

#### Remarks
- `RuntimeError` is a subclass of `Exception`. Runtime errors caught by a `Try` statement are `RuntimeError` objects.
- In a `Catch` clause, the `Err` object gives the number and the description of the caught exception. An exception that
  is not a `RuntimeError` gives the number 1000 (Unhandled exception). The chapter [[exceptions]] explains the rules.
- The class has the members `New` and `Message`, described below.

#### Errors
- Compile error WB2401 when `Throw` gets a value whose class does not inherit from `Exception`.
- Compile error WB2402 when `Throw` has no value outside a `Catch` clause.

#### Example
```basic
' Exception carries a message; Throw raises it and Catch receives it
Class BadInput
    Inherits Exception
    Sub New(reason As String)
        MyBase.New("bad input: " & reason)
    End Sub
End Class
Sub Check(value As Integer)
    If value < 0 Then Throw New BadInput("negative")
    Print "ok " & value
End Sub
Try
    Check(5)
    Check(-1)
    Print "not printed"
Catch e As Exception
    Print "caught: " & e.Message
End Try
Dim plain As New Exception()
Print "plain: " & plain.Message
```
```output
ok 5
caught: bad input: negative
plain: Exception
```

#### See also
[[Throw]] · [[Try]] · [[Catch]] · [[RuntimeError]] · [[exceptions]]

### Exception.New {#cls-exception-new}

Creates an exception. The constructor takes an optional text, which becomes the `Message`.

#### Parameters
- *message* — the text of the exception. Without it, the text is `Exception`.

#### Returns
A new `Exception` object.

#### Remarks
- A subclass sets its text by calling `MyBase.New(message)` as the first statement of its own constructor. Compile error
  WB2210 reports a call that stands anywhere else.
- A subclass whose base class has no constructor without parameters must call `MyBase.New` with arguments; otherwise it
  gets compile error WB2211.

#### Example
```basic
' The constructor takes an optional message
Dim plain As New Exception()
Dim named As New Exception("disk full")
Print plain.Message
Print named.Message
```
```output
Exception
disk full
```

#### See also
[[Exception]] · [[Exception.Message|Exception.Message]] · [[Throw]]

### Exception.Message {#cls-exception-message}

A read-only property that gives the text of the exception.

#### Returns
A `String`.

#### Remarks
- The property has no setter. The text is given when the exception is created, through `New`.
- The property is overridable. A subclass replaces it with `Overrides ReadOnly Property Message As String` and a
  `Get` block. Reading `Message` through a variable of the base type then gives the new text, as the example shows.

#### Example
```basic
' A subclass replaces Message; the Catch clause sees the new text
Class OutOfFuel
    Inherits Exception
    Public Level As Integer
    Sub New(lvl As Integer)
        MyBase.New("fuel")
        Level = lvl
    End Sub
    Overrides ReadOnly Property Message As String
        Get
            Return "out of fuel at level " & Level
        End Get
    End Property
End Class
Dim boxed As Exception = New OutOfFuel(3)
Print boxed.Message
```
```output
out of fuel at level 3
```

#### See also
[[Exception]] · [[Exception.New|Exception.New]] · [[exceptions]]

## Exit {#ref-exit}

*Statement*

```syntax
Exit {For | Do | While | Sub | Function | Select | Try}
```

Leaves the innermost block of the named kind at once. The program continues after the end of that block.

#### Remarks
- `Exit For` leaves the innermost `For` or `For Each` loop, and `Exit Do` and `Exit While` leave their loops.
  Each of them continues after the matching `Next`, `Loop` or `Wend`. See [[loops]].
- `Exit Sub` returns from a `Sub`. `Exit Function` returns from a `Function` with the value assigned to the function's
  name so far. See [[procedures]].
- `Exit Select` leaves a `Select Case` block. See [[control-flow]].
- `Exit Try` leaves the `Try` block and runs its `Finally` clause, if there is one. See [[exceptions]].
- The block may be several levels out. An `Exit For` inside a `Do` loop inside a `For` loop leaves the `For` loop.
- An `Exit` cannot leave a `Finally` clause; the compiler reports WB2404 for it.

#### Errors
- Compile error WB1020 when no block of the named kind surrounds the statement. The message names the kind, as in
  "'Exit For' is not inside a For block".
- Compile error WB1010 when the word after `Exit` is not one of the seven kinds.
- Compile error WB2404 when an `Exit` would leave a `Finally` clause.

#### Example
```basic
' Exit Function leaves early with the value assigned so far
Function FirstDivisor(n As Integer) As Integer
    FirstDivisor = n
    Dim d As Integer
    For d = 2 To n - 1
        If n Mod d = 0 Then
            FirstDivisor = d
            Exit Function
        End If
    Next
End Function
Print "smallest divisor of 91: " & FirstDivisor(91)
Print "smallest divisor of 13: " & FirstDivisor(13)
```
```output
smallest divisor of 91: 7
smallest divisor of 13: 13
```

#### See also
[[Continue]] · [[For]] · [[Do]] · [[While]] · [[Return]] · [[WB1020]]

## Exp {#ref-exp}

{{signatures Exp}}

Returns *e* (about 2.71828) raised to the power *x*. `Exp` is the inverse of `Log`, up to rounding.

#### Parameters
- *x* — the exponent, a `Double`. An `Integer` or `Single` argument is converted to `Double`.

#### Returns
A `Double`.

#### Errors
None. A very large *x* gives `Inf`, which `Print` writes as `Inf`.

#### Remarks
- `Exp(0)` is 1, and `Exp(x)` grows quickly with *x*.
- The result is a floating-point value. Compare results with a tolerance rather than with `=`, or round them with `CInt`
  first.

#### Example
```basic
' Exp(0) is 1; the natural logarithm undoes Exp
Print "Exp(0) = " & Exp(0)
Print "Log(Exp(2)) rounds to " & CInt(Log(Exp(2)))
Print "Exp(10) is above 22000: " & (Exp(10) > 22000)
```
```output
Exp(0) = 1
Log(Exp(2)) rounds to 2
Exp(10) is above 22000: True
```

#### See also
[[Log]] · [[Sqr]] · [[math]]

## Extract {#ref-extract}

*Function*

```syntax
Extract(text As String, ByRef target As T) As Boolean
```

Fills the fields of *target* that the text names, and returns True when the model gave a record. *T* is a user `Type` whose fields are `String`, `Boolean`, whole numbers, `Single`, `Double` or an `Enum`. [[StartExtract]] does the same as a background job.

#### Parameters
- *text* — one complete sentence with the literal values, 1 to 4000 UTF-16 units.
- *target* — the variable of the record type. Fields that the text does not name keep their value.

#### Returns
`True` when step 6 of the record check ran and the fields were filled. `False` when no record came back, when a field was not grounded in the text or when the request was negated. The variable is then unchanged, and [[AiReason]] says why.

#### Errors
- [[rt92]] or [[rt93]] when the model is not available or fails.
- [[rt5]] for an empty text or one over 4000 units.
- WB2614 at compile time when *T* is not a record type with the allowed fields.

#### Remarks
- The description of the record is the comment block above its `Type` line. The model sees it as the description of one tool named after the record. Every field is optional.
- Use it on complete sentences with literal values: names, numbers, amounts, and dates and times as written. It is weak on fragments such as `um 16 Uhr mit Ben`: in the measurements 3 of 12 fragments came back fully right.
- String fields keep the language of the text.
- An `Enum` field takes a word from the text that matches a member. The model does not infer a class that the text does not name.
- The model may normalise values, so `12,50` can come back as `12.5`. Accept the normalised value, or read the original line again.

#### Example
```basic
' An order that Extract fills from a sentence
Type Order
    Item As String
    Count As Integer
End Type
Dim o As Order
Try
    Dim ok As Boolean = Extract("two oranges", o)
    Print "found " & ok
Catch e As RuntimeError
    Print "extract " & e.Number & " " & AiReason()
End Try
```
```output
extract 92 missing
```

#### See also
[[StartExtract]] · [[Understand]] · [[AiReason]] · [[WB2614]]
