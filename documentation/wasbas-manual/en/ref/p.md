---
id: reference-p
title: Paint to PSet
summary: The entries from Paint to PSet, covering the QB graphics and music statements, sound, the 2D particle procedures, physics stepping, picking and projection results, two 3D transforms, array resizing, the Print statement, class properties and the pixel command.
---

This part of the reference covers the entries whose names run from Paint to PSet. `Paint`, `Palette`, `Play`, `Point`
and `PReset` belong to QB mode. `Print` has the most rules, so its
entry lists the separators, the print zones and the number formats in full. `Preserve` is the option of `ReDim` that keeps
values, and `Property` declares a member that reads and writes like a field. `PhysicsGravity` and `PhysicsStep` drive
the physics world, `PickedEntity`, `PickedX`, `PickedY` and `PickedZ` read the last pick, `PointEntity` and
`PositionEntity` place 3D entities, and `ProjectedX` and `ProjectedY` read the last projection. The 22 entries from
`ParticleAttractor` to `ParticleZoneForce` belong to the 2D particle engine of chapter [[particles]].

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

## ParticleAttractor {#ref-particleattractor}

*Function*

```syntax
ParticleAttractor(*x*, *y*, *radius*, *strength*)
```

Creates a zone that pulls particles towards a point, or pushes them away, and returns its handle. `ParticleAttractor` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *x*, *y* — the centre in pixels.
- *radius* — the distance in pixels at which the pull ends, a `Double` above 0.
- *strength* — the pull at the centre in pixels per second squared. A negative value pushes particles away.

#### Returns
An `Integer` zone handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *radius* is 0 or less.
- Runtime error [[rt7]] (Out of memory) when 64 zones are alive.

#### Remarks
- The pull falls off evenly from *strength* at the centre to nothing at *radius*. Particles further away feel nothing.
- Every emitter feels the attractor, multiplied by the *zoneFactor* of [[ParticleDrag]]. An emitter with a *zoneFactor* of 0 ignores it.
- [[MoveParticleZone]] moves the centre, and [[ParticleZoneForce]] changes the strength.
- Some drag from [[ParticleDrag]] keeps particles from speeding up without end around the centre.

#### Example
```basic graphics frames=120 title="A pull on the left, a push on the right"
' Dots drift to the right; the left zone pulls them in, the right zone pushes them away
Screen 320, 180
Dim drift As Integer = CreateParticles(800)
ParticlePosition drift, 0, 90, True
ParticleShape drift, "line", 0, 160
ParticleRate drift, 200, 3
ParticleMotion drift, 110, 0, 10, 0, 0, 0.3
ParticleLook drift, RGB(150, 220, 255), RGB(80, 100, 255), 4, 3
ParticleDrag drift, 0.6
Dim pull As Integer = ParticleAttractor(110, 90, 70, 220)
Dim push As Integer = ParticleAttractor(230, 90, 60, -260)
Dim frame As Integer
For frame = 1 To 120
    UpdateParticles
    Cls RGB(8, 10, 24)
    Circle 110, 90, 70, RGB(40, 60, 90), False
    Circle 230, 90, 60, RGB(90, 50, 50), False
    DrawParticles drift
    Flip
Next
FreeParticleZone push
FreeParticleZone pull
```

#### See also
[[ParticleWind]] · [[MoveParticleZone]] · [[ParticleZoneForce]] · [[FreeParticleZone]] · [[ParticleDrag]] · [[particles]]

## ParticleBlend {#ref-particleblend}

*Sub*

```syntax
ParticleBlend *e*, *mode*
```

Sets how the particles of an emitter mix with what is behind them. `ParticleBlend` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *mode* — 0 normal, 1 add or 2 multiply, the modes of [[SetBlend]].

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter or *mode* is not 0, 1 or 2. The error reports the line of the call.

#### Remarks
- A new emitter adds (1). The light of its particles adds to the picture, so crowded particles glow white-hot. That suits fire, sparks, embers and magic.
- Normal blending (0) paints each particle over the background, so dark smoke can cover what lies behind it. The oldest particles are drawn first.
- Multiply (2) darkens what lies behind, for soot and shadows.
- The mode applies to the particles of this emitter only. The [[SetBlend]] setting of the other drawing stays as it was.
- The new mode also applies to the particles that are already alive.

#### Example
```basic graphics frames=90 title="Normal, add and multiply over a bright band"
' The same grey puffs with three blend modes
Screen 320, 180
Dim i As Integer
Dim puffs As Integer
For i = 0 To 2
    puffs = CreateParticles(300)
    ParticlePosition puffs, 60 + i * 100, 150, True
    ParticleShape puffs, "circle", 10, 4
    ParticleRate puffs, 60, 2
    ParticleMotion puffs, 40, 270, 15, 0, 0
    ParticleLook puffs, RGB(120, 120, 120), RGB(70, 70, 80), 10, 34
    ParticleFade puffs, 0.8, 0, 0.1, 0.5
    ParticleBlend puffs, i
Next
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(20, 24, 40)
    Rect 0, 60, 320, 40, RGB(240, 200, 90)
    DrawParticles
    DrawText 36, 160, "normal", RGB(255, 255, 255)
    DrawText 148, 160, "add", RGB(255, 255, 255)
    DrawText 228, 160, "multiply", RGB(255, 255, 255)
    Flip
Next
```

#### See also
[[SetBlend]] · [[ParticleLook]] · [[ParticleFade]] · [[DrawParticles]] · [[particles]]

## ParticleBurst {#ref-particleburst}

*Sub*

```syntax
ParticleBurst *e*, *count*
```

Releases *count* particles at once at the emitter's position. `ParticleBurst` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *count* — the number of particles, an `Integer` from 0 to 20,000.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter or *count* is outside 0 to 20,000. The error reports the line of the call.

#### Remarks
- The particles start in the emitter's shape around its position, with the speed, direction, life and look of its settings, just like the particles of [[ParticleRate]].
- Particles that do not fit into the emitter's *max* are dropped without an error.
- The new particles first move at the next [[UpdateParticles]].
- A burst works whatever the rate is. The presets `"explosion"` and `"sparks"` emit nothing until a burst.
- [[ParticleBurstAt]] releases the particles at another place without moving the emitter.

#### Example
```basic
' The emitter holds 100 particles, so the second burst fills it and the rest is dropped
Dim pop As Integer = CreateParticles(100)
ParticleBurst pop, 60
Print "after 60: " & ParticleCount(pop)
ParticleBurst pop, 250
Print "after 250 more: " & ParticleCount(pop)
```
```output
after 60: 60
after 250 more: 100
```

#### See also
[[ParticleBurstAt]] · [[ParticleRate]] · [[CreateParticles]] · [[ParticleOnDeath]] · [[particles]]

## ParticleBurstAt {#ref-particleburstat}

*Sub*

```syntax
ParticleBurstAt *e*, *x*, *y*, *count*
```

Releases *count* particles at once around the point *x*, *y*, without moving the emitter. `ParticleBurstAt` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *x*, *y* — the centre of the burst in pixels.
- *count* — the number of particles, an `Integer` from 0 to 20,000.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter or *count* is outside 0 to 20,000. The error reports the line of the call.

#### Remarks
- The particles start in the emitter's shape around *x*, *y*. The emitter keeps its position, so its rate goes on where it was.
- One emitter can make many bursts in different places, such as a hit effect for every enemy.
- Particles that do not fit are dropped without an error.

#### Example
```basic graphics frames=45 title="Three bursts from one emitter"
' One explosion emitter bursts at three places, a quarter of a second apart
Screen 320, 180
Dim boom As Integer = ParticlePreset("explosion", 0, 0, 0.5)
Dim frame As Integer
For frame = 1 To 45
    If frame = 1 Then ParticleBurstAt boom, 70, 90, 120
    If frame = 15 Then ParticleBurstAt boom, 160, 70, 120
    If frame = 30 Then ParticleBurstAt boom, 250, 100, 120
    UpdateParticles
    Cls RGB(10, 8, 20)
    DrawParticles boom
    Flip
Next
```

#### See also
[[ParticleBurst]] · [[ParticlePosition]] · [[ParticlePreset]] · [[particles]]

## ParticleCollide {#ref-particlecollide}

*Sub*

```syntax
ParticleCollide *e*, *mode* [, *bounce* [, *friction*]]
```

Sets what the particles of an emitter do when they meet a ground or a wall. `ParticleCollide` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *mode* — `"none"`, `"bounce"`, `"stick"` or `"die"`, in upper or lower case.
- *bounce* — for `"bounce"`, the share of the speed into the surface that the particle keeps when it bounces back, from 0 to 1. The default is 0.4.
- *friction* — the share of the speed along the surface that a contact takes away, from 0 to 1. The default is 0.2.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, *mode* is another word, or *bounce* or *friction* is outside 0 to 1. The error reports the line of the call.

#### Remarks
- `"none"`, the mode of a new emitter, lets particles pass through grounds and walls.
- `"bounce"` sends a particle back. A particle whose speed into the surface is 30 pixels per second or less comes to rest on it.
- `"stick"` stops a particle where it hits. It stays there, without gravity, until it dies.
- `"die"` removes the particle at once. That does not count as a death for [[ParticleOnDeath]], but it fires [[ParticleOnHit]].
- With `"bounce"` and `"stick"`, a contact with a speed into the surface above 30 pixels per second also fires [[ParticleOnHit]].
- [[ParticleGround]] and [[ParticleWall]] make the surfaces. Make walls at least 10 pixels thick, because a particle that moves further in one update than the wall is thick can pass through it.
- Burst particles are moved and collided in their first update. Only particles that the rate spawns during an update first meet surfaces in the next update.

#### Example
```basic graphics frames=90 title="Bounce, stick and die"
' Three emitters drop dots onto the same ground, each with its own mode
Screen 320, 180
Dim floor As Integer = ParticleGround(140)
Dim modes(2) As String
modes(0) = "bounce"
modes(1) = "stick"
modes(2) = "die"
Dim i As Integer
Dim dots As Integer
For i = 0 To 2
    dots = CreateParticles(300)
    ParticlePosition dots, 60 + i * 100, 20, True
    ParticleShape dots, "line", 60, 0
    ParticleRate dots, 60, 4
    ParticleMotion dots, 20, 90, 10, 0, 300
    ParticleLook dots, RGB(255, 210, 120), RGB(255, 120, 60), 5, 5
    ParticleFade dots, 1, 1, 0, 0
    ParticleCollide dots, modes(i), 0.6
Next
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(14, 16, 32)
    Rect 0, 140, 320, 40, RGB(40, 44, 70)
    DrawParticles
    DrawText 36, 152, "bounce", RGB(220, 220, 240)
    DrawText 140, 152, "stick", RGB(220, 220, 240)
    DrawText 248, 152, "die", RGB(220, 220, 240)
    Flip
Next
```

#### See also
[[ParticleGround]] · [[ParticleWall]] · [[ParticleOnHit]] · [[particles]]

## ParticleCount {#ref-particlecount}

*Function*

```syntax
ParticleCount([*e*])
```

Returns the number of live particles of one emitter, or of all emitters. `ParticleCount` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter. 0, the default, counts the particles of all emitters.

#### Returns
An `Integer` of 0 or more. Before the first emitter is created, it is 0.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is neither 0 nor a live emitter. The error reports the line of the call.

#### Remarks
- The count changes only in [[UpdateParticles]], [[ParticleBurst]], [[ParticleBurstAt]] and [[FreeParticles]].
- With the same time steps, the engine gives the same counts in the browser, in the interpreter and in exported apps, so a test can print them.
- A heads-up display can show the count, to check how busy an effect is.

#### Example
```basic
' Two emitters, counted one by one and together
Dim sparks As Integer = CreateParticles(100)
Dim smoke As Integer = CreateParticles(100)
ParticleBurst sparks, 30
ParticleBurst smoke, 20
Print "sparks " & ParticleCount(sparks) & ", smoke " & ParticleCount(smoke) & ", all " & ParticleCount()
```
```output
sparks 30, smoke 20, all 50
```

#### See also
[[CreateParticles]] · [[UpdateParticles]] · [[particles]]

## ParticleDrag {#ref-particledrag}

*Sub*

```syntax
ParticleDrag *e*, *drag* [, *zoneFactor*]
```

Slows the particles of an emitter down, as air does, and sets how strongly zones act on them. `ParticleDrag` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *drag* — 0 or more. In each update, the speed of every particle is multiplied by 1 / (1 + *drag* × *dt*).
- *zoneFactor* — 0 or more. It multiplies the force of every wind and attractor for this emitter. The default is 1, and 0 makes the emitter ignore winds and attractors.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, or *drag* or *zoneFactor* is below 0. The error reports the line of the call.

#### Remarks
- A new emitter has no drag and a *zoneFactor* of 1.
- At 60 frames per second, a drag of 1 takes away half the speed in about 0.7 seconds, and a drag of 4 in less than 0.2 seconds. Fast bursts with strong drag spread quickly and then hang in the air, like an explosion.
- Drag acts on all live particles of the emitter from the next update.
- The *zoneFactor* does not change grounds and walls; [[ParticleCollide]] decides about those.
- An emitter with a *zoneFactor* of 0 skips the zones, which also saves time.

#### Example
```basic graphics frames=40 title="The same burst without drag and with a drag of 3"
' Left: no drag, the ring keeps growing. Right: a drag of 3, the ring slows down and hangs
Screen 320, 180
Dim loose As Integer = CreateParticles(300)
Dim held As Integer = CreateParticles(300)
ParticlePosition loose, 90, 90, True
ParticlePosition held, 230, 90, True
ParticleMotion loose, 120, 0, 180, 0, 0, 0
ParticleMotion held, 120, 0, 180, 0, 0, 0
ParticleRate loose, 0, 2
ParticleRate held, 0, 2
ParticleLook loose, RGB(255, 200, 90), RGB(255, 90, 40), 5, 3
ParticleLook held, RGB(120, 220, 255), RGB(60, 90, 255), 5, 3
ParticleDrag held, 3
ParticleBurst loose, 200
ParticleBurst held, 200
Dim frame As Integer
For frame = 1 To 40
    UpdateParticles
    Cls RGB(10, 10, 24)
    DrawParticles
    Flip
Next
```

#### See also
[[ParticleMotion]] · [[ParticleWind]] · [[ParticleAttractor]] · [[particles]]

## ParticleFade {#ref-particlefade}

*Sub*

```syntax
ParticleFade *e*, *startAlpha*, *endAlpha* [, *fadeIn* [, *fadeOut*]]
```

Sets how opaque the particles of an emitter are over their life. `ParticleFade` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *startAlpha*, *endAlpha* — the opacity at the start and at the end of the life, from 0 (invisible) to 1 (solid).
- *fadeIn* — the first part of the life, as a fraction from 0 to 1, over which a particle fades in from nothing. The default is 0.1.
- *fadeOut* — the last part of the life over which it fades out to nothing. The default is 0.2.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, an alpha is outside 0 to 1, a fade is below 0, or *fadeIn* and *fadeOut* add up to more than 1. The error reports the line of the call.

#### Remarks
- The opacity goes evenly from *startAlpha* to *endAlpha* over the life, and the two fades soften the start and the end.
- A new emitter has the values 1, 1, 0.1 and 0.2: solid, with a soft start and a soft end.
- `ParticleFade e, 1, 1, 0, 0` keeps particles solid until they vanish.
- The change also applies to the particles that are already alive. Each emitter keeps one table of opacities and colours over the life, and `ParticleFade` and [[ParticleLook]] rebuild it at once.
- [[SetAlpha]] multiplies the opacity of every particle as it is drawn.

#### Example
```basic graphics frames=120 title="Hard edges on the left, soft fades on the right"
' The same rising dots, solid on the left and faded on the right
Screen 320, 180
Dim hard As Integer = CreateParticles(400)
Dim soft As Integer = CreateParticles(400)
ParticlePosition hard, 100, 170, True
ParticlePosition soft, 220, 170, True
ParticleRate hard, 80, 2
ParticleRate soft, 80, 2
ParticleMotion hard, 70, 270, 6, 0, 0, 0
ParticleMotion soft, 70, 270, 6, 0, 0, 0
ParticleLook hard, RGB(255, 190, 90), RGB(255, 190, 90), 7, 7
ParticleLook soft, RGB(255, 190, 90), RGB(255, 190, 90), 7, 7
ParticleFade hard, 1, 1, 0, 0
ParticleFade soft, 1, 0, 0.5, 0.3
Dim frame As Integer
For frame = 1 To 120
    UpdateParticles
    Cls RGB(12, 12, 28)
    DrawParticles
    Flip
Next
```

#### See also
[[ParticleLook]] · [[ParticleBlend]] · [[SetAlpha]] · [[particles]]

## ParticleFrames {#ref-particleframes}

*Sub*

```syntax
ParticleFrames *e*, *first*, *last* [, *loops*]
```

Sets which frames of its image a particle shows over its life. `ParticleFrames` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter whose image has frames from [[SetFrames]].
- *first*, *last* — the first and the last frame, `Integer` values from 0 to one less than the [[FrameCount]] of the image. *first* must not be greater than *last*.
- *loops* — how often a particle steps from *first* to *last* over its life, an `Integer` of 0 or more. The default is 1. With 0, each particle shows one frame from *first* to *last*, picked at random when it starts.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, a frame is outside the image, *first* is greater than *last*, or *loops* is below 0. The built-in dot and streak have only frame 0. The error reports the line of the call.

#### Remarks
- Split the image with [[SetFrames]] before you create the emitter with [[CreateParticles]], then choose the frames.
- A new emitter shows frame 0.
- The frames step evenly over the life, so a particle with a longer life plays them more slowly.
- A *loops* of 0 with several frames gives variety, such as leaves or confetti of different shapes from one sheet.
- A change also applies to the particles that are alive. With loops 0, each live particle keeps the frame it picked at birth. With loops above 0, the frame of each live particle follows its age, and a new *first*, *last* or *loops* applies at once. A particle born with loops above 0 has no picked frame, so if loops is later set to 0, it shows the first frame of its birth settings.

#### Example
```basic graphics frames=90 title="Three shapes, picked at random"
' A sheet of three 6 by 6 frames: a square, a plus and a dot
Screen 320, 180
Dim sheet As Integer = CreateImage(18, 6)
Dim x As Integer
Dim y As Integer
For y = 0 To 5
    For x = 0 To 5
        SetPixel sheet, x, y, RGB(255, 255, 255)
        If x = 2 Or x = 3 Or y = 2 Or y = 3 Then SetPixel sheet, 6 + x, y, RGB(255, 255, 255)
        If x >= 2 And x <= 3 And y >= 2 And y <= 3 Then SetPixel sheet, 12 + x, y, RGB(255, 255, 255)
    Next
Next
SetFrames sheet, 6, 6
Dim flakes As Integer = CreateParticles(500, sheet)
ParticlePosition flakes, 160, -10, True
ParticleShape flakes, "line", 340, 0
ParticleRate flakes, 120, 3
ParticleMotion flakes, 80, 90, 20, 0, 20
ParticleLook flakes, RGB(255, 255, 255), RGB(160, 200, 255), 12, 12
ParticleFrames flakes, 0, 2, 0
ParticleSpin flakes, -120, 120
ParticleBlend flakes, 0
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(16, 24, 48)
    DrawParticles
    Flip
Next
```

#### See also
[[SetFrames]] · [[FrameCount]] · [[CreateParticles]] · [[CreateImage]] · [[particles]]

## ParticleGround {#ref-particleground}

*Function*

```syntax
ParticleGround(*y*)
```

Creates a ground, a horizontal line at the height *y* that particles meet on their way down, and returns its zone handle. `ParticleGround` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *y* — the height of the line in pixels, a `Double`.

#### Returns
An `Integer` zone handle. The first zone of a program gets 257.

#### Errors
Runtime error [[rt7]] (Out of memory) when 64 zones are alive.

#### Remarks
- The ground reaches across the whole world from left to right. A particle meets it when it crosses the line downwards in an update. A particle that moves up through the line passes.
- Only emitters with a mode from [[ParticleCollide]] meet the ground. The particles of other emitters pass through.
- The test is exact, so no particle can pass through a ground, however fast it is.
- [[MoveParticleZone]] changes its height, and [[FreeParticleZone]] removes it. [[ParticleZoneForce]] does not apply to a ground.

#### Example
```basic
' Two emitters drop 40 particles onto one ground; one emitter bounces, the other dies
Dim floor As Integer = ParticleGround(5)
Dim balls As Integer = CreateParticles(40)
Dim drops As Integer = CreateParticles(40)
ParticleMotion balls, 100, 90, 0, 0, 0, 0
ParticleMotion drops, 100, 90, 0, 0, 0, 0
ParticleCollide balls, "bounce"
ParticleCollide drops, "die"
ParticleBurst balls, 40
ParticleBurst drops, 40
UpdateParticles 0.03125
UpdateParticles 0.03125
Print "ground " & floor & ": bounced " & ParticleCount(balls) & ", died " & (40 - ParticleCount(drops))
```
```output
ground 257: bounced 40, died 40
```

#### See also
[[ParticleWall]] · [[ParticleCollide]] · [[MoveParticleZone]] · [[FreeParticleZone]] · [[particles]]

## ParticleLook {#ref-particlelook}

*Sub*

```syntax
ParticleLook *e*, *startColor*, *endColor*, *startSize*, *endSize* [, *midColor* [, *sizeSpread*]]
```

Sets the colour and the size of the particles of an emitter over their life. `ParticleLook` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *startColor*, *endColor* — the colours at the start and at the end of the life, as [[RGB]] makes them.
- *startSize*, *endSize* — the drawn width in pixels at the start and at the end, `Double` values of 0 or more.
- *midColor* — a colour at half the life, or -1, the default, for none. With a middle colour, the colour goes from *startColor* to *midColor* and on to *endColor*.
- *sizeSpread* — varies the size of each particle by up to this fraction, from 0 to 1. The default is 0.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, a size is below 0, or *sizeSpread* is outside 0 to 1. The error reports the line of the call.

#### Remarks
- A new emitter is white, and 8 pixels wide from start to end.
- The colour of an image particle multiplies the image, so white pixels take the colour fully. The built-in dot and streak take it fully too.
- The size is the drawn width. An image keeps its proportions, and the streak (image -1 of [[CreateParticles]]) is an eighth as high as it is long, but at least 1 pixel high.
- The change also applies to the particles that are already alive. Each emitter keeps one table of colours and opacities over the life, and `ParticleLook` and [[ParticleFade]] rebuild it at once. This is unlike [[EmitterLook]] of the 3D emitters, which changes only the particles that start afterwards.
- With additive blending, dark colours fade towards nothing, so an end colour near black gives a soft finish.
- A colour keeps only its low 24 bits.

#### Example
```basic graphics frames=90 title="A column that turns blue at once"
' At frame 60, ParticleLook gives the column new colours, and every live particle changes
Screen 320, 180
Dim column As Integer = CreateParticles(500)
ParticlePosition column, 160, 170, True
ParticleShape column, "line", 30, 0
ParticleRate column, 120, 1.5
ParticleMotion column, 90, 270, 4, 0, 0
ParticleLook column, RGB(255, 255, 220), RGB(120, 0, 0), 12, 3, RGB(255, 170, 40)
Dim frame As Integer
For frame = 1 To 90
    If frame = 60 Then ParticleLook column, RGB(230, 250, 255), RGB(0, 0, 120), 12, 3, RGB(60, 150, 255)
    UpdateParticles
    Cls RGB(8, 8, 20)
    DrawParticles
    Flip
Next
```

The picture shows frame 90. Every particle is blue, including those that started yellow before frame 60.

#### See also
[[ParticleFade]] · [[ParticleBlend]] · [[RGB]] · [[EmitterLook]] · [[particles]]

## ParticleMotion {#ref-particlemotion}

*Sub*

```syntax
ParticleMotion *e*, *speed*, *direction*, *spread*, *gravityX*, *gravityY* [, *speedSpread*]
```

Sets how fast and in which direction new particles start, and the gravity on all of them. `ParticleMotion` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *speed* — the start speed in pixels per second, 0 or more.
- *direction* — the direction in degrees: 0 right, 90 down, 180 left and 270 up, as for [[DrawSprite]].
- *spread* — the half angle of the cone in which particles start, from 0 to 180. 0 sends all of them in *direction*, and 180 sends them every way.
- *gravityX*, *gravityY* — an acceleration in pixels per second squared. A positive *gravityY* pulls down, and a negative one lifts.
- *speedSpread* — varies the speed of each particle by up to this fraction, from 0 to 1. The default is 0.2.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, *speed* is below 0, *spread* is outside 0 to 180, or *speedSpread* is outside 0 to 1. The error reports the line of the call.

#### Remarks
- A new emitter sends particles straight up at 60 pixels per second, up to 20 percent faster or slower, without spread or gravity.
- Speed, direction and spread apply to the particles that start afterwards. Gravity acts on all live particles.
- At the usual screen sizes, a gravity of about 200 to 400 looks like falling objects. Smoke and flames use a small negative *gravityY*.

#### Example
```basic graphics frames=90 title="Two fountains, one in a side wind"
' Both fountains are alike, but the right one also has a gravity to the right
Screen 320, 180
Dim calm As Integer = CreateParticles(500)
Dim windy As Integer = CreateParticles(500)
ParticlePosition calm, 90, 170, True
ParticlePosition windy, 210, 170, True
ParticleRate calm, 120, 1.6
ParticleRate windy, 120, 1.6
ParticleMotion calm, 160, 270, 10, 0, 200
ParticleMotion windy, 160, 270, 10, 60, 200
ParticleLook calm, RGB(160, 230, 255), RGB(40, 90, 220), 6, 2
ParticleLook windy, RGB(160, 230, 255), RGB(40, 90, 220), 6, 2
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(8, 12, 28)
    DrawParticles
    Flip
Next
```

#### See also
[[ParticleRate]] · [[ParticleShape]] · [[ParticleDrag]] · [[ParticleWind]] · [[particles]]

## ParticleOnDeath {#ref-particleondeath}

*Sub*

```syntax
ParticleOnDeath *e*, *target*, *count* [, *inherit*]
```

Links two emitters: whenever a particle of *e* dies of old age, the emitter *target* bursts *count* particles where it died. `ParticleOnDeath` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of the emitter whose particles die.
- *target* — the handle of the emitter that bursts. It may be *e* itself.
- *count* — the number of particles per death, an `Integer` from 0 to 1000. 0 removes the link.
- *inherit* — the share of the dying particle's velocity that the new particles take on, from 0 to 1. The default is 0.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, *count* is outside 0 to 1000, *target* is not a live emitter and *count* is above 0, or *inherit* is outside 0 to 1. A *count* of 0 removes the link without checking *target*. The error reports the line of the call.

#### Remarks
- Each emitter has one death link, and a new call replaces it.
- Only a death of old age counts. A particle removed by the `"die"` mode of [[ParticleCollide]] fires [[ParticleOnHit]] instead, and [[FreeParticles]] fires nothing.
- The bursts run after every emitter has moved in [[UpdateParticles]], and their particles first move in the next update, so a chain never runs away inside one call.
- A link from an emitter to itself makes crackling chains, and the *max* of the emitter limits them.
- At most 4096 bursts wait per update, and further ones are dropped.
- If *target* is freed later, the link does nothing.
- The new particles take the shape, speed and look of *target*, plus the inherited velocity.

#### Example
```basic
' A link to itself: every spark that dies of age bursts 2 new sparks, until the emitter is full
Dim sparks As Integer = CreateParticles(50)
ParticleRate sparks, 0, 0.2
ParticleOnDeath sparks, sparks, 2
ParticleBurst sparks, 10
Dim i As Integer
For i = 1 To 12
    UpdateParticles 0.0625
    If i Mod 4 = 0 Then Print "after " & i & " updates: " & ParticleCount(sparks)
Next
```
```output
after 4 updates: 20
after 8 updates: 40
after 12 updates: 50
```

Each generation lives 0.2 seconds and dies in its fourth update. 10 deaths give 20 sparks, and 20 deaths give 40. The 80 sparks of the fourth generation (the 10 starting particles are the first) do not fit into the 50 places, so 30 of them are dropped.

#### See also
[[ParticleOnHit]] · [[ParticleBurst]] · [[ParticleRate]] · [[particles]]

## ParticleOnHit {#ref-particleonhit}

*Sub*

```syntax
ParticleOnHit *e*, *target*, *count* [, *inherit*]
```

Links two emitters: whenever a particle of *e* hits a ground or a wall, the emitter *target* bursts *count* particles where it hit. `ParticleOnHit` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of the emitter whose particles hit.
- *target* — the handle of the emitter that bursts. It may be *e* itself.
- *count* — the number of particles per hit, an `Integer` from 0 to 1000. 0 removes the link.
- *inherit* — the share of the velocity the particle would have after a bounce at the contact that the new particles take on, from 0 to 1. The bounce uses the *bounce* and *friction* of [[ParticleCollide]]. This holds also for `"stick"` and `"die"`, where the particle itself stops or dies. The default is 0.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, *count* is outside 0 to 1000, *target* is not a live emitter and *count* is above 0, or *inherit* is outside 0 to 1. A *count* of 0 removes the link without checking *target*. The error reports the line of the call.

#### Remarks
- A hit is every collision of the `"die"` mode of [[ParticleCollide]], at any speed, or a `"bounce"` or `"stick"` contact with a speed into the surface above 30 pixels per second. The limit keeps particles that rest on a surface from firing again and again.
- Each emitter has one hit link, and a new call replaces it.
- The bursts run at the end of [[UpdateParticles]], like those of [[ParticleOnDeath]], and share its limit of 4096 per update.
- Rain with a hit link to a small splash emitter makes splashes on the street.

#### Example
```basic
' Each drop that dies on the ground bursts 2 splash particles
Dim floor As Integer = ParticleGround(5)
Dim drops As Integer = CreateParticles(40)
Dim splash As Integer = CreateParticles(100)
ParticleMotion drops, 100, 90, 0, 0, 0, 0
ParticleCollide drops, "die"
ParticleOnHit drops, splash, 2
ParticleBurst drops, 40
UpdateParticles 0.03125
Print "after 1 update: " & ParticleCount(drops) & " drops, " & ParticleCount(splash) & " splashes"
UpdateParticles 0.03125
Print "after 2 updates: " & ParticleCount(drops) & " drops, " & ParticleCount(splash) & " splashes"
```
```output
after 1 update: 40 drops, 0 splashes
after 2 updates: 0 drops, 80 splashes
```

#### See also
[[ParticleOnDeath]] · [[ParticleCollide]] · [[ParticleGround]] · [[ParticleWall]] · [[particles]]

## ParticlePosition {#ref-particleposition}

*Sub*

```syntax
ParticlePosition *e*, *x*, *y* [, *jump*]
```

Moves an emitter to *x*, *y*. `ParticlePosition` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *x*, *y* — the new position in pixels, as `Double` values. The particles are drawn through the camera, so with the camera on these are world coordinates.
- *jump* — `True` moves the emitter without a trail. The default is `False`.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter. The error reports the line of the call.

#### Remarks
- In the next [[UpdateParticles]], the particles from [[ParticleRate]] start spread out along the way from the old position to the new one. So a fast emitter leaves an even trail instead of clumps.
- Use *jump* for the first placement and for a teleport. Otherwise, the first update of an emitter with a rate draws a line of particles from the position 0, 0.
- Particles that are already out stay where they are, because they move in the world, not with the emitter.
- A new emitter is at 0, 0. [[ParticlePreset]] places its emitter at the point you give.

#### Example
```basic graphics frames=36 title="A trail, and jumps without one"
' Both emitters fly right at 480 pixels per second; the top one leaves a trail, the bottom one jumps
Screen 320, 180
Dim smooth As Integer = CreateParticles(600)
Dim beads As Integer = CreateParticles(600)
ParticleRate smooth, 300, 1
ParticleRate beads, 300, 1
ParticleMotion smooth, 0, 0, 0, 0, 0, 0
ParticleMotion beads, 0, 0, 0, 0, 0, 0
ParticleLook smooth, RGB(255, 230, 140), RGB(255, 90, 30), 6, 2
ParticleLook beads, RGB(140, 230, 255), RGB(30, 90, 255), 6, 2
ParticlePosition smooth, 10, 60, True
ParticlePosition beads, 10, 120, True
Dim frame As Integer
For frame = 1 To 36
    ParticlePosition smooth, 10 + frame * 8, 60
    ParticlePosition beads, 10 + frame * 8, 120, True
    UpdateParticles
    Cls RGB(10, 10, 24)
    DrawParticles
    Flip
Next
```

#### See also
[[ParticleBurstAt]] · [[ParticleShape]] · [[CreateParticles]] · [[particles]]

## ParticlePreset {#ref-particlepreset}

*Function*

```syntax
ParticlePreset(*name*, *x*, *y* [, *scale*])
```

Creates an emitter with ready settings for a common effect, places it at *x*, *y* and returns its handle. `ParticlePreset` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *name* — the effect, in upper or lower case: `"fire"`, `"smoke"`, `"explosion"`, `"sparks"`, `"embers"`, `"rain"`, `"snow"` or `"magic"`.
- *x*, *y* — the position of the emitter in pixels.
- *scale* — multiplies sizes, speeds, gravity and the size of the shape, a `Double` above 0. The default is 1.

#### Returns
An `Integer` emitter handle, the same kind that [[CreateParticles]] returns.

#### Errors
- Runtime error [[rt5]] (Illegal function call) for any other *name*, or for a *scale* of 0 or less.
- Runtime error [[rt7]] (Out of memory) when 256 emitters are alive, or when the total capacity would go above 100,000.

#### Remarks
The presets at scale 1:

| Preset | Look | Room, and particles per second |
|---|---|---|
| `"fire"` | a flame 30 pixels wide, yellow through orange to dark red, additive | 600, 140 |
| `"smoke"` | grey puffs that grow from 14 to 70 pixels, normal blend | 300, 22 |
| `"explosion"` | hot sparks in every direction that slow down quickly | 400, bursts only |
| `"sparks"` | fast streaks that point along their motion, fall and bounce | 500, bursts only |
| `"embers"` | small glowing dots that drift upwards | 300, 30 |
| `"rain"` | blue-grey streaks along a line 1.3 screen widths wide, which die on grounds and walls | 1500, 600 |
| `"snow"` | white flakes along the same line, which stick to grounds and walls | 1200, 90 |
| `"magic"` | violet and blue sparkles from a ring | 400, 60 |

- *scale* does not change the room for particles.
- The emitter is an ordinary one, so you can change every setting afterwards, for example with [[ParticleLook]] for a green fire.
- `"explosion"` and `"sparks"` emit nothing until [[ParticleBurst]] or [[ParticleBurstAt]].
- `"rain"` and `"snow"` measure their line with [[ScreenWidth]] when they are created, so open the screen with [[Screen]] first. They and `"sparks"` collide only with the zones of [[ParticleGround]] and [[ParticleWall]].
- Wind and attractors act on embers 1.5 times as strongly, on snow 1.6 times as strongly, and on rain only 0.4 times as strongly.

#### Example
```basic graphics frames=120 title="Four presets at a smaller scale"
' Fire, smoke and magic run by themselves; the explosion waits for bursts
Screen 320, 180
Dim fire As Integer = ParticlePreset("fire", 50, 150, 0.6)
Dim smoke As Integer = ParticlePreset("smoke", 130, 150, 0.6)
Dim magic As Integer = ParticlePreset("magic", 210, 100, 0.8)
Dim boom As Integer = ParticlePreset("explosion", 280, 90, 0.5)
Dim frame As Integer
For frame = 1 To 120
    If frame Mod 40 = 30 Then ParticleBurst boom, 150
    UpdateParticles
    Cls RGB(10, 10, 26)
    DrawParticles
    Flip
Next
```

```basic runtime-error=5
' Mistake: there is no preset called lava
Dim lava As Integer = ParticlePreset("lava", 160, 90)
```

#### See also
[[CreateParticles]] · [[ParticleBurst]] · [[ParticleLook]] · [[particles]]

## ParticleRate {#ref-particlerate}

*Sub*

```syntax
ParticleRate *e*, *perSecond* [, *life* [, *lifeSpread*]]
```

Sets how many particles an emitter sends out per second, and how long each particle lives. `ParticleRate` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *perSecond* — the particles per second, 0 or more. 0 stops the stream.
- *life* — the life of each new particle in seconds, above 0. The default is 1.
- *lifeSpread* — varies the life of each particle by up to this fraction, from 0 to 1. The default is 0.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, *perSecond* is below 0, *life* is 0 or less, or *lifeSpread* is outside 0 to 1. The error reports the line of the call.

#### Remarks
- Each call sets all three values, so `ParticleRate e, 0` also sets the life back to 1 second. Pass the life again when you stop a stream, as in `ParticleRate e, 0, 2`.
- The particles of one update start spread over the time and the path of that update, so a stream stays smooth at any frame rate. Fractions carry over: at 30 per second and 60 frames per second, a particle starts every second frame.
- A full emitter sends nothing until old particles die. The excess is dropped; there is no backlog.
- The life also applies to [[ParticleBurst]], [[ParticleBurstAt]] and chain bursts. A rate of 0 with a life suits an emitter that only bursts.
- When the rate stops, the particles that are out live to their end.

#### Example
```basic
' 40 particles per second for half a second, then the stream stops
Dim stream As Integer = CreateParticles(200)
ParticleRate stream, 40
Dim i As Integer
For i = 1 To 8
    UpdateParticles 0.0625
Next
Print "after 8 updates of 1/16 second: " & ParticleCount(stream)
ParticleRate stream, 0
UpdateParticles 0.0625
UpdateParticles 0.0625
Print "after 2 more without a rate: " & ParticleCount(stream)
```
```output
after 8 updates of 1/16 second: 20
after 2 more without a rate: 20
```

#### See also
[[ParticleBurst]] · [[ParticleMotion]] · [[UpdateParticles]] · [[particles]]

## ParticleShape {#ref-particleshape}

*Sub*

```syntax
ParticleShape *e*, *shape* [, *width* [, *height*]]
```

Sets the area around the emitter's position where new particles start. `ParticleShape` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *shape* — one of these words, in upper or lower case:
  - `"point"`: all particles start at the position;
  - `"line"`: on a line from -*width*/2, -*height*/2 to *width*/2, *height*/2 around the position;
  - `"circle"`: inside an ellipse with the radii *width* and *height*;
  - `"ring"`: on the edge of that ellipse;
  - `"rect"`: inside a rectangle of *width* by *height* pixels, centred on the position.
- *width*, *height* — the size in pixels, 0 or more. The defaults are 0. For `"circle"` and `"ring"`, a *height* of 0 means the same as *width*, so the shape is round.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter, *shape* is another word, or a size is below 0. The error reports the line of the call.

#### Remarks
- A new emitter has the shape `"point"`.
- The shape only sets where particles start. Their direction still comes from [[ParticleMotion]].
- A wide `"line"` above the screen makes rain or snow, and a `"ring"` makes portals and halos.
- The shape moves with the emitter, as [[ParticlePosition]] describes.

#### Example
```basic graphics title="The five shapes"
' Each emitter bursts 200 dots that do not move, so the picture shows where particles start
Screen 320, 180
Dim names(4) As String
Dim wide(4) As Double
Dim high(4) As Double
names(0) = "point"
names(1) = "line"
names(2) = "circle"
names(3) = "ring"
names(4) = "rect"
wide(1) = 48
wide(2) = 24
high(2) = 24
wide(3) = 24
high(3) = 24
wide(4) = 44
high(4) = 44
Dim i As Integer
Dim dots As Integer
For i = 0 To 4
    dots = CreateParticles(200)
    ParticlePosition dots, 32 + i * 64, 80, True
    ParticleShape dots, names(i), wide(i), high(i)
    ParticleMotion dots, 0, 0, 0, 0, 0, 0
    ParticleFade dots, 1, 1, 0, 0
    ParticleLook dots, RGB(130, 210, 255), RGB(130, 210, 255), 3, 3
    ParticleBurst dots, 200
Next
Cls RGB(10, 14, 30)
DrawParticles
For i = 0 To 4
    DrawText 14 + i * 64, 136, names(i), RGB(210, 210, 230)
Next
Flip
```

#### See also
[[ParticlePosition]] · [[ParticleMotion]] · [[CreateParticles]] · [[particles]]

## ParticleSpin {#ref-particlespin}

*Sub*

```syntax
ParticleSpin *e*, *minSpin*, *maxSpin* [, *align*]
```

Makes the particles of an emitter turn, or point along their motion. `ParticleSpin` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter.
- *minSpin*, *maxSpin* — the range of turn rates in degrees per second. Each new particle gets a random rate from this range and a random start angle. A negative rate turns anticlockwise.
- *align* — `True` points each particle along its motion instead of turning it. The default is `False`.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is not a live emitter or *minSpin* is greater than *maxSpin*. The error reports the line of the call.

#### Remarks
- A new emitter does not turn its particles.
- Turning shows only on images that are not round. The built-in dot looks the same at every angle.
- *align* suits the streak (image -1 of [[CreateParticles]]) for rain and sparks, and images of arrows or leaves. It costs a little more time per particle.
- The turn rate is given to each particle when it starts, so a change affects only new particles.

#### Example
```basic graphics frames=90 title="Confetti that tumbles"
' Small white squares, tinted three ways, turn as they fall
Screen 320, 180
Dim chip As Integer = CreateImage(4, 4)
Dim x As Integer
Dim y As Integer
For y = 0 To 3
    For x = 0 To 3
        SetPixel chip, x, y, RGB(255, 255, 255)
    Next
Next
Dim tints(2) As Integer
tints(0) = RGB(255, 80, 120)
tints(1) = RGB(80, 220, 140)
tints(2) = RGB(255, 210, 60)
Dim i As Integer
Dim confetti As Integer
For i = 0 To 2
    confetti = CreateParticles(300, chip)
    ParticlePosition confetti, 160, 40, True
    ParticleRate confetti, 0, 2.5
    ParticleMotion confetti, 160, 270, 70, 0, 160
    ParticleLook confetti, tints(i), tints(i), 7, 7, -1, 0.4
    ParticleSpin confetti, -400, 400
    ParticleDrag confetti, 1.2
    ParticleBlend confetti, 0
    ParticleFade confetti, 1, 1, 0, 0.2
    ParticleBurst confetti, 90
Next
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(24, 22, 40)
    DrawParticles
    Flip
Next
```

#### See also
[[ParticleMotion]] · [[ParticleFrames]] · [[CreateParticles]] · [[particles]]

## ParticleWall {#ref-particlewall}

*Function*

```syntax
ParticleWall(*x*, *y*, *width*, *height*)
```

Creates a wall, a solid rectangle that particles meet, and returns its zone handle. `ParticleWall` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *x*, *y* — the top left corner in pixels.
- *width*, *height* — the size in pixels, both above 0.

#### Returns
An `Integer` zone handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *width* or *height* is 0 or less.
- Runtime error [[rt7]] (Out of memory) when 64 zones are alive.

#### Remarks
- Only emitters with a mode from [[ParticleCollide]] meet walls.
- A particle meets the wall when it ends an update inside the rectangle. The side it came from decides which way it bounces.
- A particle that moves further in one update than the wall is thick can pass through it. At 60 frames per second, a particle with a speed of 600 pixels per second moves 10 pixels per frame. So make walls at least 10 pixels thick, and thicker for faster particles.
- [[MoveParticleZone]] moves the top left corner, and [[FreeParticleZone]] removes the wall. [[ParticleZoneForce]] does not apply to a wall.

#### Example
```basic
' The particles fly right into a wall 5 pixels away and die there
Dim block As Integer = ParticleWall(5, -10, 10, 20)
Dim darts As Integer = CreateParticles(30)
ParticleMotion darts, 100, 0, 0, 0, 0, 0
ParticleCollide darts, "die"
ParticleBurst darts, 30
UpdateParticles 0.03125
Print "after 1 update: " & ParticleCount(darts)
UpdateParticles 0.03125
Print "after 2 updates: " & ParticleCount(darts)
```
```output
after 1 update: 30
after 2 updates: 0
```

#### See also
[[ParticleGround]] · [[ParticleCollide]] · [[MoveParticleZone]] · [[FreeParticleZone]] · [[particles]]

## ParticleWind {#ref-particlewind}

*Function*

```syntax
ParticleWind(*forceX*, *forceY* [, *x*, *y*, *width*, *height*])
```

Creates a wind, a zone that pushes particles with a steady acceleration, and returns its handle. `ParticleWind` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *forceX*, *forceY* — the acceleration in pixels per second squared.
- *x*, *y* — the top left corner of the rectangle where the wind blows. The defaults are 0.
- *width*, *height* — the size of the rectangle, 0 or more. With a width or a height of 0, the default, the wind blows everywhere.

#### Returns
An `Integer` zone handle.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *width* or *height* is below 0.
- Runtime error [[rt7]] (Out of memory) when 64 zones are alive.

#### Remarks
- Every emitter feels the wind, multiplied by the *zoneFactor* of [[ParticleDrag]]. Light particles such as snow can get a higher factor, and heavy ones 0.
- A wind is an acceleration, like gravity, so particles in it go faster and faster. Drag from [[ParticleDrag]] limits their speed, as air does.
- [[ParticleZoneForce]] changes the force, for gusts, and [[MoveParticleZone]] moves the rectangle.

#### Example
```basic graphics frames=150 title="Smoke that meets a wind high up"
' Above the line at y = 110, a wind pushes the smoke to the right
Screen 320, 180
Dim smoke As Integer = ParticlePreset("smoke", 90, 170, 0.8)
Dim gust As Integer = ParticleWind(90, 0, 0, 0, 320, 110)
Dim frame As Integer
For frame = 1 To 150
    UpdateParticles
    Cls RGB(150, 180, 210)
    Line 0, 110, 320, 110, RGB(120, 150, 180)
    DrawParticles smoke
    Flip
Next
FreeParticleZone gust
```

#### See also
[[ParticleAttractor]] · [[ParticleZoneForce]] · [[MoveParticleZone]] · [[ParticleDrag]] · [[particles]]

## ParticleZoneForce {#ref-particlezoneforce}

*Sub*

```syntax
ParticleZoneForce *z*, *forceX* [, *forceY*]
```

Changes the force of a wind or the strength of an attractor. `ParticleZoneForce` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *z* — the handle of a wind from [[ParticleWind]] or of an attractor from [[ParticleAttractor]].
- *forceX* — the new force of a wind along x, or the new strength of an attractor.
- *forceY* — the new force of a wind along y. The default is 0. An attractor ignores it.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *z* is not a live zone, or is a ground or a wall. The error reports the line of the call.

#### Remarks
- The new force applies from the next [[UpdateParticles]].
- Changing a wind a little in every frame makes gusts. A triangle wave, which rises and falls in straight steps, does this without [[Sin]].
- An attractor whose strength changes sign switches between pulling and pushing.

#### Example
```basic graphics frames=180 title="Gusts that come and go"
' The wind rises and falls in a triangle wave, and the snow sways with it
Screen 320, 180
Dim snow As Integer = ParticlePreset("snow", 160, -6)
Dim breeze As Integer = ParticleWind(0, 0)
Dim frame As Integer
Dim phase As Integer
For frame = 1 To 180
    phase = frame Mod 60
    If phase < 30 Then
        ParticleZoneForce breeze, phase * 4 - 60
    Else
        ParticleZoneForce breeze, 180 - phase * 4
    End If
    UpdateParticles
    Cls RGB(20, 28, 52)
    DrawParticles snow
    Flip
Next
FreeParticleZone breeze
```

```basic runtime-error=5
' Mistake: a ground has no force to change
Dim floor As Integer = ParticleGround(170)
ParticleZoneForce floor, 50
```

#### See also
[[ParticleWind]] · [[ParticleAttractor]] · [[MoveParticleZone]] · [[particles]]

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

## PlayAnimation {#ref-playanimation}

{{signatures PlayAnimation}}

Starts a model clip by name. Call once per action change.

#### Parameters
- *entity* — a live entity handle.
- *name* — a clip name, matched without regard to case.
- *speed* — optional playback multiplier, default 1. Negative values play backwards from
  the end. Zero pauses playback.
- *looping* — optional, True by default. False plays once and holds the final pose.

#### Errors
- Runtime error [[rt5]] for an invalid handle or a non-finite speed.

#### Remarks
Each call restarts a matching clip. An unknown name leaves the current clip unchanged.
[[RenderWorld]] advances playback. Use `Animate entity, -1` to stop and release the pose.
The interpreter has no clips.

#### Example
```basic
Dim prop As Integer = CreateCube()
PlayAnimation prop, "idle"
Print AnimationPlaying(prop)
```
```output
False
```

#### See also
[[AnimationName]] · [[AnimationCount]] · [[AnimationPlaying]] · [[LoadMesh]] · [[3d-look]]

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
