---
id: particles
title: 2D particles
summary: Sparks, fire, smoke, rain and fireworks from emitters, with presets, layers, zones, collision, chains of emitters, speed tips and the same result on every run.
---

Many effects in a game are made of small dots by the hundred: the sparks of a hit, the smoke of a chimney, rain, snow, a magic glow or a firework. Each dot is a *particle*. It is born, moves, changes its colour and size, fades and dies, mostly within a second or two. A program could keep every dot in arrays and draw it with `Circle`, but that is a lot of work for an effect that lasts a moment. The particle commands do that work.

You create an *emitter*, which sends out particles, and tell it how they start, move and look. Then, in each frame, one call moves every particle of every emitter, and another call draws them. The engine comes with WasBas as a prelude module, so a program uses its 28 commands without an `Import`. It runs the same way in the IDE, in the interpreter and in exported apps.

This chapter builds on the frame loop of chapter [[moving-pictures]] and on `DeltaTime` from chapter [[time]]. The 3D particles of chapter [[3d-look]] are a separate system with commands of their own, such as [[CreateEmitter]].

## Drawing an effect in one call

Try [[Effect2D]] when you want a ready-made effect. Call it once per frame at the point where it belongs.
For example, the following loop draws a fire with drifting sparks. No handle or update call is needed.

```basic title="A fire with floating sparks"
Screen 320, 180
For frame As Integer = 0 To 119
    Cls &H080C19
    Effect2D "fire", 160, 98, 68
    Effect2D "sparkles", 160, 69, 54
    Flip
Next
```

See [[EffectName2D]] for the full selection, including procedural shaders, and [[Effect3D]] for the world-space version. For collision, wind or particles emitted by a moving object, the commands below give you control of individual emitters.

## Mixing effects

Open **Effect editor** in a BASIC file. Choose **2D**, pick a fire, press **+**, then
choose **Distortion** and **swirl**. Move the lens over the flame with X and Y.
Select a layer to edit it. The arrows change the drawing order from left to right.
Move the swirl before the fire to see the background bend while the flame stays straight.

Combine up to eight layers in a screen mix or a separate 3D mix. Give the mix a name
and press **Save** to keep it under **My mixes** in this browser. Use a new name to
keep a variation. **Insert command** writes the call at the cursor and the named
procedure at the end of the file. Move the entire mix by changing the coordinates
in the call. The other layers keep their offsets from the first layer.
The program now contains the mix and works offline without the browser library.

## Emitters and particles

```syntax
*e* = CreateParticles(*max* [, *image*])
ParticleBurst *e*, *count*
ParticleRate *e*, *perSecond* [, *life* [, *lifeSpread*]]
*n* = ParticleCount([*e*])
```

`CreateParticles` creates an emitter and returns its handle, an `Integer` like the handle of an image. *max* is the largest number of particles the emitter keeps alive at once, from 1 to 20,000. The room for them is set aside at once, so choose a number that fits the effect: a burst of sparks needs a few hundred particles, a rain shower a thousand or two. *image* says what each particle looks like; the section "Images and frames" below explains it.

A new emitter is quiet. `ParticleBurst` releases *count* particles at once, and `ParticleRate` makes the emitter send out *perSecond* particles every second. *life* is how long each particle lives, in seconds, and its default is 1. `ParticleCount` returns how many particles of an emitter are alive. Without a handle, it counts the particles of all emitters.

The next program releases 50 particles that live a quarter of a second. It moves time on with `UpdateParticles`, which the next section explains, by 1/16 second per call:

```basic title="A burst that lives a quarter of a second"
' 50 particles start at once and die together after 0.25 seconds
Dim pop As Integer = CreateParticles(100)
ParticleRate pop, 0, 0.25
ParticleBurst pop, 50
Print "emitter " & pop & " has " & ParticleCount(pop) & " particles"
UpdateParticles 0.0625
UpdateParticles 0.0625
UpdateParticles 0.0625
Print "after 3 updates: " & ParticleCount(pop)
UpdateParticles 0.0625
UpdateParticles 0.0625
Print "after 5 updates: " & ParticleCount(pop)
```
```output
emitter 1 has 50 particles
after 3 updates: 50
after 5 updates: 0
```

The rate of 0 keeps the emitter from sending out more particles, and the life of 0.25 applies to the burst as well. Three updates are 0.1875 seconds, so the particles are still alive. After five updates 0.3125 seconds have passed, and all of them have died. A particle that dies is gone, and its place in the emitter is free for a new one.

An emitter never holds more than *max* particles. A burst that does not fit is cut short without an error, and a rate that would go over the limit does not wait: the particles that do not fit are dropped; the stream goes on when old particles die:

```basic title="A burst larger than the emitter"
' The emitter holds 100 particles, so 150 of the 250 are dropped
Dim small As Integer = CreateParticles(100)
ParticleBurst small, 250
Print "alive: " & ParticleCount(small)
```
```output
alive: 100
```

With a rate, the emitter sends out its particles evenly over time. 80 particles per second for a quarter of a second are 20 particles:

```basic title="A steady stream"
' 80 particles per second, for four updates of 1/16 second
Dim stream As Integer = CreateParticles(500)
ParticleRate stream, 80, 2
Dim i As Integer
For i = 1 To 4
    UpdateParticles 0.0625
Next
Print "after 0.25 seconds: " & ParticleCount(stream)
```
```output
after 0.25 seconds: 20
```

Fractions carry over from one update to the next. At 30 particles per second and 60 frames per second, a particle starts every second frame.

## The frame loop

```syntax
UpdateParticles [*dt*]
DrawParticles [*e*]
```

A particle effect lives in the frame loop of a game. Each frame does three things in this order:
1. `UpdateParticles` moves every particle of every emitter.
2. The program clears the screen and draws its scene, with `DrawParticles` where the particles belong.
3. [[Flip]] shows the frame.

`UpdateParticles` moves time on by *dt* seconds. Without *dt* it uses [[DeltaTime]], the length of the last frame, which is the right choice for a game in the browser. The interpreter and the pictures of this handbook use a fixed 1/60 second per frame. A *dt* above 0.1 counts as 0.1, so a long pause, such as a switch to another browser tab, cannot throw particles far across the screen. To pause an effect, skip `UpdateParticles`. For slow motion, pass a smaller *dt*, such as `DeltaTime() / 4`.

`DrawParticles` draws every emitter in the order in which they were created. With a handle, it draws only that emitter. Like the other drawing commands, it draws at the point of the program where it is called, and its particles appear at the next [[Flip]].

The next program is a fountain. The emitter is set up once, before the loop. In the loop, each frame updates the particles, clears the screen and draws them:

```basic graphics frames=90 title="A fountain of sparks"
' One emitter, set up once, then updated and drawn in every frame
Screen 320, 180
Dim fountain As Integer = CreateParticles(600)
ParticlePosition fountain, 160, 160, True
ParticleRate fountain, 150, 1.6
ParticleMotion fountain, 170, 270, 12, 0, 220
ParticleLook fountain, RGB(255, 250, 200), RGB(255, 80, 20), 7, 2
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(10, 12, 30)
    DrawParticles
    Flip
Next
```

The particles start at the bottom and rise at 170 pixels per second. A gravity of 220 pixels per second squared pulls them back down. Each particle lives 1.6 seconds and turns from pale yellow to red on the way. The picture shows frame 90, a second and a half after the start, when 225 particles are in the air.

> [!TIP]
> Call `UpdateParticles` once per frame, not once per emitter. A single call moves all emitters, and a second call in the same frame makes the particles move twice as fast.

`DrawParticles` leaves the setting of [[SetBlend]] alone for the other drawing commands. Each emitter has its own blend mode, which applies only to its particles. [[SetAlpha]] does act on particles: a `SetAlpha 0.5` before `DrawParticles` draws them half as opaque.

## Shaping an effect

A handful of commands set how particles start, move and look. Each one changes one emitter. You can call them at any time, also while the effect is running. The table lists them, with the values of a new emitter:

| Command | What it sets | Value of a new emitter |
|---|---|---|
| `ParticleRate e, perSecond, life, lifeSpread` | particles per second, their life in seconds, and how much the life varies | 0 per second, 1 second, 0 |
| `ParticleMotion e, speed, direction, spread, gravityX, gravityY, speedSpread` | start speed in pixels per second, direction and spread in degrees, gravity in pixels per second squared, and how much the speed varies | 60, 270 (up), 0, no gravity, 0.2 |
| `ParticleShape e, shape, width, height` | the area where particles start | `"point"` |
| `ParticleLook e, startColor, endColor, startSize, endSize, midColor, sizeSpread` | colour and size over the life | white, 8 pixels, no middle colour, 0 |
| `ParticleFade e, startAlpha, endAlpha, fadeIn, fadeOut` | opacity over the life | 1 to 1, in over the first 10 percent, out over the last 20 percent |
| `ParticleBlend e, mode` | 0 normal, 1 add or 2 multiply | 1 (add) |
| `ParticleSpin e, minSpin, maxSpin, align` | turning in degrees per second, or pointing along the motion | no turning |
| `ParticleDrag e, drag, zoneFactor` | slowing down, and how strongly zones act | no drag, 1 |
| `ParticleFrames e, first, last, loops` | the image frames over the life | frame 0 |

**Direction.** Directions are angles in degrees, as for [[DrawSprite]]: 0 points to the right, 90 down, 180 to the left and 270 up. *spread* is the half angle of the cone in which particles start. 0 sends all of them in the same direction, 30 spreads them over 60 degrees, and 180 sends them every way. Gravity is an acceleration in pixels per second squared. A positive *gravityY* pulls down, and a negative one lifts, as hot gas does.

**Spreads.** *lifeSpread*, *speedSpread* and *sizeSpread* vary each particle a little: 0.2 means up to 20 percent more or less. A little variety makes an effect look natural.

**Shapes.** The shape is the area around the emitter's position where new particles start:
- `"point"` starts all of them at one point.
- `"line"` starts them on a line from (-*width*/2, -*height*/2) to (*width*/2, *height*/2).
- `"circle"` starts them inside an ellipse with the radii *width* and *height*, and `"ring"` on its edge. A *height* of 0, the default, means the same as *width*, so the circle and the ring are round.
- `"rect"` starts them inside a rectangle of *width* by *height* pixels, centred on the position.

`ParticlePosition` moves the emitter.

**Colour, size and fade.** `ParticleLook` blends the colour of each particle from *startColor* to *endColor* over its life. If you give a *midColor*, the colour passes through it at half the life. The size goes from *startSize* to *endSize* pixels, and it is the width the particle is drawn with. `ParticleFade` sets the opacity in the same way, from *startAlpha* to *endAlpha*. It fades the particle in over the first fraction *fadeIn* of its life and out over the last fraction *fadeOut*.

**Blend.** Additive blending (1) adds the light of each particle to what is behind it, so crowded particles glow white-hot. It suits fire, sparks and magic. Normal blending (0) paints the particle over the background, so dark smoke can hide what is behind it. Multiply (2) darkens, for shadows and soot. The blend applies to the particles only, and [[SetBlend]] stays as it was.

**Spin and drag.** `ParticleSpin` gives each particle a random start angle and a random turn rate between *minSpin* and *maxSpin* degrees per second. The turning shows only on an image that is not round. With *align* set to `True`, each particle points along its motion instead, which suits streaks. `ParticleDrag` slows particles down as air does: in each update their speed is multiplied by 1 / (1 + *drag* × *dt*). At 60 frames per second, a drag of 2 halves the speed in about a third of a second.

The next flame is set up by hand, with every command of the table except frames:

```basic graphics frames=90 title="A gas flame, set up by hand"
' Every setting of the flame is written out
Screen 320, 180
Dim flame As Integer = CreateParticles(800)
ParticlePosition flame, 160, 150, True
ParticleShape flame, "line", 24, 0
ParticleRate flame, 260, 0.8, 0.3
ParticleMotion flame, 60, 270, 8, 0, -90, 0.4
ParticleLook flame, RGB(220, 245, 255), RGB(30, 10, 80), 20, 4, RGB(60, 130, 255), 0.3
ParticleFade flame, 0.9, 0, 0.05, 0.4
ParticleBlend flame, 1
ParticleSpin flame, -90, 90
ParticleDrag flame, 0.5
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(6, 6, 14)
    Rect 136, 150, 48, 10, RGB(70, 72, 84)
    DrawParticles flame
    Flip
Next
```

The particles start on a line 24 pixels wide. The gravity of -90 lifts them, so they rise faster and faster. They shrink from 20 to 4 pixels while their colour goes from white through blue to a dark violet, and their opacity falls from 0.9 to nothing. Where many of them overlap, the additive blend makes the flame bright.

**When a change takes effect.** `ParticleLook` and `ParticleFade` also change the particles that are already alive, because each emitter keeps one table of colours and opacities over the life. A flame that turns red when a key is pressed changes in the same frame. The 3D command [[EmitterLook]] works differently: it changes only the particles that start afterwards. Speed, direction, spread, shape, spin and life are given to each particle when it starts, so a change affects only new particles. Gravity, drag and blend act on all particles from the next update or draw. Frames depend on *loops*. With *loops* 0, each particle keeps the frame it picked at birth. With *loops* above 0, the frame follows the age of each particle, and a new *first* or *last* applies to the live particles at once. A particle born with *loops* above 0 has no picked frame, so if *loops* is later set to 0, it shows the first frame of its birth settings.

## Presets

```syntax
*e* = ParticlePreset(*name*, *x*, *y* [, *scale*])
```

`ParticlePreset` creates an emitter with ready settings for a common effect, places it at *x*, *y* and returns its handle:

| Preset | What it gives | Emits by itself |
|---|---|---|
| `"fire"` | a flame 30 pixels wide, yellow through orange to dark red, additive | 140 particles per second |
| `"smoke"` | grey puffs that grow from 14 to 70 pixels, normal blend | 22 per second |
| `"explosion"` | hot sparks in every direction that slow down quickly | no, it waits for a burst |
| `"sparks"` | fast streaks that point along their motion, fall and bounce | no, it waits for a burst |
| `"embers"` | small glowing dots that drift upwards | 30 per second |
| `"rain"` | blue-grey streaks along a line 1.3 screen widths wide, which die on grounds and walls | 600 per second |
| `"snow"` | white flakes along the same line, which stick to grounds and walls | 90 per second |
| `"magic"` | violet and blue sparkles from a ring | 60 per second |

*scale* multiplies sizes, speeds, gravity and the size of the shape, so 0.5 gives a small fire and 2 a big one. It does not change *max*. A preset is an ordinary emitter, so you can change any setting afterwards, for example with `ParticleLook` for a green fire. `"explosion"` and `"sparks"` emit nothing by themselves; they wait for `ParticleBurst` or `ParticleBurstAt`. Rain and snow measure their line with [[ScreenWidth]] when they are created, so open the screen with `Screen` first. Rain, snow and sparks only collide when there is a ground or a wall to meet; the section "Collision" below explains these.

```basic graphics frames=150 title="A campfire from three presets"
' Smoke at the back, then the logs, then the fire and the embers in front
Screen 320, 180
Dim smoke As Integer = ParticlePreset("smoke", 160, 120)
Dim fire As Integer = ParticlePreset("fire", 160, 146)
Dim embers As Integer = ParticlePreset("embers", 160, 140, 0.8)
Dim frame As Integer
For frame = 1 To 150
    UpdateParticles
    Cls RGB(8, 8, 22)
    Rect 0, 150, 320, 30, RGB(24, 20, 30)
    DrawParticles smoke
    Rect 128, 144, 64, 8, RGB(90, 54, 30)
    Rect 140, 138, 40, 8, RGB(110, 66, 36)
    DrawParticles fire
    DrawParticles embers
    Flip
Next
```

The smoke is drawn first, so the logs and the flames cover its lower part. The fire glows where its particles overlap. The embers have a scale of 0.8, so they are a little smaller and slower than the preset. The picture shows frame 150, two and a half seconds after the start.

## Layers and the camera

Because `DrawParticles` draws at the point of the program where it is called, an emitter is a layer like any other drawing. Draw it before a wall, and the wall hides it. Draw it after the wall, and it glows in front. Give each layer its own emitter and its own `DrawParticles` call: smoke at the back, then the scene, then sparks and fire, then the score.

Particles live in world coordinates. The camera of chapter [[camera]] applies to them as it does to [[DrawSprite]], so they move, scale and turn with the view. After [[CameraOff]] they are drawn in screen pixels, which suits effects of the user interface, such as a glow behind a button.

An emitter that moves leaves a trail. `ParticlePosition` moves it. The particles of the next update start spread out along the way from the old position to the new one, so even a fast emitter leaves a smooth line. With *jump* set to `True` the emitter moves without a trail, which is right for the first placement.

```basic graphics frames=90 title="A trail behind a ship, with the camera"
' The trail is drawn in the world; the label is drawn on the screen
Screen 320, 180
Dim trail As Integer = CreateParticles(800)
ParticlePosition trail, -10, 90, True
ParticleRate trail, 240, 1.2
ParticleMotion trail, 30, 180, 25, 0, 0
ParticleLook trail, RGB(140, 220, 255), RGB(40, 60, 200), 9, 2
ParticleDrag trail, 1.5
Dim shipX As Double
Dim frame As Integer
For frame = 1 To 90
    shipX = frame * 4
    ParticlePosition trail, shipX - 10, 90
    UpdateParticles
    Cls RGB(6, 8, 20)
    Camera shipX, 90
    DrawParticles trail
    Triangle shipX - 10, 82, shipX - 10, 98, shipX + 12, 90, RGB(230, 230, 240)
    CameraOff
    DrawText 8, 8, "particles " & ParticleCount(trail), RGB(255, 255, 255)
    Flip
Next
```

The ship flies 4 world units per frame, and the camera follows it. Each particle stays at the place in the world where it started, so the trail stretches out behind the ship. The label is drawn after `CameraOff`, so it stays in the corner and shows about 290 live particles.

## Images and frames

```syntax
*e* = CreateParticles(*max*, *image*)
ParticleFrames *e*, *first*, *last* [, *loops*]
```

*image* chooses what each particle looks like:
- 0 is the built-in soft dot, which suits glows, fire and smoke.
- -1 is the built-in streak, a soft line eight times as long as it is high. It is drawn *size* pixels long and *size*/8 pixels high, but at least 1 pixel high, along the angle of the particle. With `ParticleSpin e, 0, 0, True` it points along the motion, which makes rain and fast sparks.
- Any other value is an image handle from [[LoadImage]] or [[CreateImage]]. An image keeps its proportions: *size* is the drawn width, and the height follows.

The colour of the emitter tints the image. Each pixel is multiplied by the colour, so white pixels take the colour fully and black pixels stay black. Transparent pixels stay transparent. Draw particle images in white or grey, and let `ParticleLook` colour them.

An image that [[SetFrames]] has split into frames can play its frames over the life of each particle. `ParticleFrames e, first, last` steps from frame *first* to frame *last* once per life, and *loops* repeats the steps. A *loops* of 0 gives each particle one fixed frame, picked at random when it starts, for variety. Split the image with `SetFrames` before you create the emitter, then choose the frames. [[FrameCount]] tells how many frames an image has.

```basic graphics frames=90 title="Glitter from a four-frame sheet"
' A sheet of four diamonds that get smaller, drawn with SetPixel
Screen 320, 180
Dim sheet As Integer = CreateImage(32, 8)
Dim f As Integer
Dim px As Integer
Dim py As Integer
For f = 0 To 3
    For py = 0 To 7
        For px = 0 To 7
            If Abs(px * 2 - 7) + Abs(py * 2 - 7) <= 8 - f * 2 Then SetPixel sheet, f * 8 + px, py, RGB(255, 255, 255)
        Next
    Next
Next
SetFrames sheet, 8, 8
Dim glitter As Integer = CreateParticles(400, sheet)
ParticlePosition glitter, 160, 90, True
ParticleShape glitter, "ring", 50, 50
ParticleRate glitter, 90, 1.5
ParticleMotion glitter, 20, 270, 180, 0, -20
ParticleLook glitter, RGB(255, 230, 120), RGB(255, 90, 200), 16, 12, RGB(120, 220, 255)
ParticleFrames glitter, 0, 3
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(14, 10, 30)
    DrawParticles glitter
    Flip
Next
```

The sheet is drawn once with [[SetPixel]]: four white diamonds that get smaller from frame to frame. Each particle plays the four frames once over its life of 1.5 seconds, so it shrinks in steps while its colour goes from gold through light blue to pink. The particles start on a ring and drift slowly upwards.

## Zones

```syntax
*z* = ParticleWind(*forceX*, *forceY* [, *x*, *y*, *width*, *height*])
*z* = ParticleAttractor(*x*, *y*, *radius*, *strength*)
MoveParticleZone *z*, *x*, *y*
ParticleZoneForce *z*, *forceX* [, *forceY*]
FreeParticleZone *z*
```

A *zone* is an area that acts on the particles in it. Zones are shared, so every emitter feels every zone.

`ParticleWind` adds an acceleration of *forceX*, *forceY* pixels per second squared to every particle inside a rectangle. The rectangle has its top left corner at *x*, *y* and the size *width* by *height*. Without a rectangle, or with a width or height of 0, the wind blows everywhere.

`ParticleAttractor` pulls particles towards the point *x*, *y*. The pull is *strength* pixels per second squared at the centre, and it falls off evenly to nothing at the distance *radius*. A negative *strength* pushes particles away, which suits a mouse pointer that scatters a swarm.

Both commands return a zone handle:
- `MoveParticleZone` moves a zone: the top left corner of a wind, or the centre of an attractor.
- `ParticleZoneForce` changes the force of a wind or the strength of an attractor, which makes gusts and pulses.
- `FreeParticleZone` removes a zone.

Zone handles are not emitter handles, and passing one where the other is expected is runtime error 5.

Some emitters can feel zones more strongly than others. The optional *zoneFactor* of `ParticleDrag` multiplies every wind and attractor for that emitter, and 0 makes it ignore them. That keeps a heavy effect steady while light snow blows away.

```basic graphics frames=120 title="Fireflies around a moving light"
' An attractor pulls the swarm; a breeze blows along the ground
Screen 320, 180
Dim swarm As Integer = CreateParticles(600)
ParticlePosition swarm, 160, 90, True
ParticleShape swarm, "rect", 300, 160
ParticleRate swarm, 150, 3, 0.3
ParticleMotion swarm, 15, 0, 180, 0, 0
ParticleLook swarm, RGB(230, 255, 140), RGB(60, 200, 80), 6, 3
ParticleFade swarm, 1, 0.6, 0.3, 0.3
ParticleDrag swarm, 0.8
Dim lamp As Integer = ParticleAttractor(100, 80, 150, 160)
Dim breeze As Integer = ParticleWind(70, 0, 0, 130, 320, 50)
Dim frame As Integer
For frame = 1 To 120
    MoveParticleZone lamp, 100 + frame, 80
    UpdateParticles
    Cls RGB(4, 10, 18)
    Rect 0, 130, 320, 50, RGB(10, 26, 30)
    Circle 100 + frame, 80, 4, RGB(255, 240, 180)
    DrawParticles
    Flip
Next
FreeParticleZone breeze
FreeParticleZone lamp
```

The light moves one pixel to the right in each frame, and the attractor moves with it, so the swarm gathers and follows. Near the ground, the breeze pushes the fireflies to the right. Drag keeps them from speeding up without end.

## Collision

```syntax
*z* = ParticleGround(*y*)
*z* = ParticleWall(*x*, *y*, *width*, *height*)
ParticleCollide *e*, *mode* [, *bounce* [, *friction*]]
```

Grounds and walls are zones too. `ParticleGround` is a horizontal line at the height *y*, and a particle that crosses it on the way down meets it. `ParticleWall` is a solid rectangle with its top left corner at *x*, *y*. For a ground, `MoveParticleZone` changes only *y*.

Only emitters with a collision mode meet grounds and walls. `ParticleCollide` sets the mode:
- `"none"`, the mode of a new emitter: particles pass through.
- `"bounce"`: the particle bounces back. *bounce*, from 0 to 1 with a default of 0.4, is the share of its speed into the surface that it keeps. *friction*, from 0 to 1 with a default of 0.2, is the share of its speed along the surface that it loses. A particle whose speed into the surface is 30 pixels per second or less comes to rest on it.
- `"stick"`: the particle stops where it hits and stays there, without gravity, until it dies, as snow does.
- `"die"`: the particle dies at once, as a raindrop does.

```basic title="One ground, two modes"
' Both emitters drop 40 particles onto a ground 5 pixels below them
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
Print "after 1 update: " & ParticleCount(balls) & " and " & ParticleCount(drops)
UpdateParticles 0.03125
Print "after 2 updates: " & ParticleCount(balls) & " and " & ParticleCount(drops)
```
```output
after 1 update: 40 and 40
after 2 updates: 40 and 0
```

Both emitters sit at the default position 0, 0 and send their particles straight down at 100 pixels per second, without spread. After the first update, the particles are 3.125 pixels down, still above the ground. In the second update they cross it: the bouncing ones turn back, and the dying ones are gone.

The engine tests walls at the positions of the particles after each update. A particle that moves further in one update than the wall is thick can jump over it. At 600 pixels per second and 60 frames per second, a particle moves 10 pixels per frame. Make walls at least 10 pixels thick, and thicker for faster particles. The cap of 0.1 second on *dt* keeps a long frame from making the steps much larger. A ground is a line that is tested exactly, so no particle can pass through it, however fast it is.

```basic graphics frames=120 title="Sparks that bounce off a floor and a wall"
' Every half second a burst of sparks flies up, falls and bounces
Screen 320, 180
Dim sparks As Integer = ParticlePreset("sparks", 90, 140)
Dim floor As Integer = ParticleGround(150)
Dim wall As Integer = ParticleWall(210, 60, 14, 90)
Dim frame As Integer
For frame = 1 To 120
    If frame Mod 30 = 1 Then ParticleBurst sparks, 80
    UpdateParticles
    Cls RGB(12, 12, 26)
    Rect 0, 150, 320, 30, RGB(46, 46, 66)
    Rect 210, 60, 14, 90, RGB(84, 84, 116)
    DrawParticles sparks
    Flip
Next
FreeParticleZone wall
FreeParticleZone floor
```

The sparks preset draws streaks that point along their motion and already has the mode `"bounce"`. The ground and the wall give it something to bounce off. The wall is 14 pixels thick, so even the fastest sparks cannot jump over it.

## Chains of emitters

```syntax
ParticleOnDeath *e*, *target*, *count* [, *inherit*]
ParticleOnHit *e*, *target*, *count* [, *inherit*]
```

One emitter can start another:
- With `ParticleOnDeath`, every particle of *e* that dies of old age makes the emitter *target* burst *count* particles where it died.
- With `ParticleOnHit`, the same happens when a particle of *e* hits a ground or a wall. That is when it dies there with `"die"`, at any speed, or when it bounces or sticks with a speed into the surface above 30 pixels per second.

*inherit*, from 0 to 1, passes that share of the velocity the particle would have after a bounce at the contact on to the new ones, so the pieces of a moving rocket fly on in its direction. The bounce is the one set by [[ParticleCollide]]: the speed into the surface is turned around and scaled by *bounce*, and it counts as 0 when the speed into the surface is 30 pixels per second or less; the speed along the surface is scaled by 1 minus *friction*. This holds also for `"stick"` and `"die"`, where the particle itself stops or dies.

The bursts wait until every emitter has moved in the update. The new particles first move in the next update, so a chain never runs away inside one call. *target* may be *e* itself, which makes crackling chains; the *max* of the emitter limits them. A count of 0 removes the link. At most 4096 bursts wait per update, and further ones are dropped. If the target emitter is freed, the link does nothing.

```basic title="Sparks that crackle when they die"
' Each spark that dies of age bursts 3 crackles where it was
Dim sparks As Integer = CreateParticles(50)
Dim crackle As Integer = CreateParticles(100)
ParticleRate sparks, 0, 0.2
ParticleRate crackle, 0, 2
ParticleOnDeath sparks, crackle, 3
ParticleBurst sparks, 10
Dim i As Integer
For i = 1 To 3
    UpdateParticles 0.0625
Next
Print "after 3 updates: " & ParticleCount(sparks) & " sparks, " & ParticleCount(crackle) & " crackles"
UpdateParticles 0.0625
UpdateParticles 0.0625
Print "after 5 updates: " & ParticleCount(sparks) & " sparks, " & ParticleCount(crackle) & " crackles"
```
```output
after 3 updates: 10 sparks, 0 crackles
after 5 updates: 0 sparks, 30 crackles
```

The sparks live 0.2 seconds. After three updates of 1/16 second they are still alive. In the fourth update they die, and each death bursts 3 crackles, so 10 deaths give 30 crackles, which live 2 seconds.

A firework is a chain of this kind. Rockets rise and die, and each death bursts a ball of light from a second emitter:

```basic graphics frames=150 title="Fireworks from two emitters"
' Rockets are streaks that rise; where one dies, the explosion emitter bursts
Screen 320, 180
Dim rockets As Integer = CreateParticles(20, -1)
ParticlePosition rockets, 160, 180, True
ParticleRate rockets, 0, 0.9
ParticleMotion rockets, 230, 270, 20, 0, 120, 0.1
ParticleSpin rockets, 0, 0, True
ParticleLook rockets, RGB(255, 230, 160), RGB(255, 160, 60), 14, 10
Dim stars As Integer = ParticlePreset("explosion", 0, 0, 0.6)
ParticleOnDeath rockets, stars, 60, 0.3
Dim frame As Integer
For frame = 1 To 150
    If frame Mod 40 = 1 Then ParticleBurst rockets, 3
    UpdateParticles
    Cls RGB(4, 4, 16)
    DrawParticles
    Flip
Next
```

The rockets use the streak (image -1) and point along their motion. Each lives 0.9 seconds, which brings it near the top of the screen. Its death bursts 60 particles of the explosion preset, which take on 30 percent of the rocket's velocity. The explosion emitter sits at 0, 0, but that does not matter: chain bursts start where the old particle died.

`ParticleOnHit` makes splashes. Rain dies on the street, and each drop that dies bursts two small drops of a splash emitter:

```basic graphics frames=120 title="Rain that splashes on the street"
' The rain dies on the ground; each hit bursts 2 splash drops
Screen 320, 180
Dim rain As Integer = ParticlePreset("rain", 160, -10)
Dim splash As Integer = CreateParticles(1500)
ParticleRate splash, 0, 0.35
ParticleMotion splash, 70, 270, 50, 0, 400
ParticleLook splash, RGB(170, 200, 255), RGB(90, 110, 180), 3, 1
ParticleBlend splash, 0
Dim street As Integer = ParticleGround(150)
ParticleOnHit rain, splash, 2
Dim frame As Integer
For frame = 1 To 120
    UpdateParticles
    Cls RGB(14, 18, 30)
    Rect 0, 150, 320, 30, RGB(30, 34, 48)
    DrawParticles
    Flip
Next
FreeParticleZone street
```

## Limits and errors

The engine checks every argument. A wrong value raises runtime error [[rt5]] (Illegal function call). The causes are:
- a handle that is not a live emitter where an emitter is expected, or not a live zone where a zone is expected, such as a freed handle or a zone handle in place of an emitter handle;
- a number outside its range, such as a negative speed, a spread above 180, or a fade-in and fade-out that add up to more than 1;
- an unknown shape, mode or preset name;
- an image that does not exist, or frames that the image does not have;
- a *dt* below 0, except -1, which means `DeltaTime`.

Three limits raise runtime error [[rt7]] (Out of memory):
- a 257th emitter, because at most 256 emitters are alive at once;
- a total *max* of all live emitters above 100,000;
- a 65th zone.

A burst of more than 20,000 particles, and a chain burst of more than 1000 particles, is a count out of range and raises runtime error [[rt5]] (Illegal function call). You can catch each of these errors with [[Try]]. Like every error of the particle commands, they report the line of your own statement, not a line inside the engine. The line is in [[RuntimeError.Line]] and in the error message of the IDE:

```basic title="The line of the error"
' The error names the line of your own statement
Dim spray As Integer = CreateParticles(50)
FreeParticles spray
Try
    ParticleBurst spray, 10
Catch e As RuntimeError
    Print "error " & e.Number & " in " & e.File & " at line " & e.Line
End Try
```
```output
error 5 in main.bas at line 5
```

The next program fills the total capacity with five emitters of 20,000 particles, so a sixth emitter does not fit. Freeing one emitter makes room again:

```basic title="The limit of 100,000 particles"
' Five emitters of 20,000 use the whole capacity of 100,000
Dim tanks(4) As Integer
Dim i As Integer
For i = 0 To 4
    tanks(i) = CreateParticles(20000)
Next
Try
    Print CreateParticles(1)
Catch e As RuntimeError
    Print "error " & e.Number & ": " & e.Message
End Try
FreeParticles tanks(4)
Print "after FreeParticles: emitter " & CreateParticles(1)
```
```output
error 7: Out of memory
after FreeParticles: emitter 517
```

The new emitter gets the handle 517, not 5, because a handle is never given out twice. If a program keeps an old handle by mistake, the handle raises error 5 instead of reaching the wrong emitter.

## Speed

Every particle costs work twice in each frame: once to move it and once to draw it.

In the browser, the IDE draws with WebGL2 when it can. In a measurement with headless Chrome, which draws in software and so gives only a lower bound for a real graphics card, 20,000 particles ran at about 12 frames per second on the test computer. Of the 83 milliseconds of such a frame, the program itself needed less than 7: 0.4 for moving the particles and 6.3 for preparing the drawing. The rest was the software drawing.

The same test computer also has a graphics card, an Intel Arc B580. With it, the storm scene of the gallery demo Volcano Night showed about 18,000 particles. The browser was busy for about 9 milliseconds per frame. A frame at 60 frames per second has about 16.7 milliseconds. With the limit of the display switched off, the scene ran at about 57 frames per second.

When the browser has no WebGL2, Canvas2D draws instead. It manages about 3,000 to 5,000 particles at 60 frames per second and slows down gently beyond that. In the same test, 20,000 particles on Canvas2D ran at about 4 frames per second.

In the interpreter, which runs a program without a display, each particle costs about 180 steps per frame. So 250 particles over 600 frames take about 27 million of the 50 million steps that chapter [[performance]] describes. The table shows where the steps go:

| Work per particle and frame | Steps |
|---|---|
| moving it | about 83 |
| drawing it | about 97 |
| each wind zone | a few more |
| each attractor | a few more |
| each ground | a few more |
| each wall | a few more, and more on a hit |
| `align` of `ParticleSpin` | a few more |
| keeping the order of a normal or multiply emitter | a few more |

The first two rows were measured with 20,000 simple particles. The rows below them are small extras on top of that, and they add up when many zones act on many particles.

Tips for fast effects:
- Only live particles cost time. *max* costs memory, not speed, but it counts against the limit of 100,000.
- A few large particles often look better than many small ones. Soft dots that overlap look like a solid flame.
- Additive emitters are the cheapest. The order of their particles does not matter, so a dead particle is simply replaced by the last one. Normal and multiply emitters keep the oldest particle at the back, which costs a little more.
- Zones cost time for every particle of every emitter that feels them. Give an effect that needs no wind a *zoneFactor* of 0.
- Free an emitter you no longer need with `FreeParticles`, and a zone with `FreeParticleZone`.
- A game that must also run on Canvas2D should stay near a few thousand particles.

## The same result on every run

The particle engine gives the same result on every run, in the IDE, in the interpreter and in exported apps. It uses its own random numbers, one stream per emitter, started from the emitter's handle, and its own exact arithmetic for angles. So `ParticleCount` returns the same numbers everywhere, and the tests of a game can check them.

The engine does not use [[Rnd]] and does not change it. A program that uses `Rnd` and `Randomize` for its own purposes gets the same numbers with or without particles.

One thing differs. In the browser, [[DeltaTime]] depends on the speed of the computer, so a game that calls `UpdateParticles` without *dt* moves its particles by slightly different times. A program that must move its particles in the same steps on every computer passes a fixed *dt* inside a loop with [[FixedStep]]:

```basic fragment
' Fixed steps of 1/60 second, as many as the frame time allows
Do While FixedStep(1 / 60)
    UpdateParticles 1 / 60
Loop
```

## The commands at a glance

| Command | What it does |
|---|---|
| [[CreateParticles]] | creates an emitter |
| [[ParticlePreset]] | creates a ready emitter: fire, smoke, explosion, sparks, embers, rain, snow or magic |
| [[FreeParticles]] | removes an emitter and its particles |
| [[ParticleRate]] | sets the particles per second and their life |
| [[ParticleMotion]] | sets the speed, direction, spread and gravity |
| [[ParticleShape]] | sets the area where particles start |
| [[ParticleLook]] | sets the colour and size over the life |
| [[ParticleFade]] | sets the opacity over the life |
| [[ParticleBlend]] | sets normal, additive or multiply blending |
| [[ParticleSpin]] | turns particles, or points them along their motion |
| [[ParticleDrag]] | sets the air drag, and how strongly zones act |
| [[ParticleFrames]] | plays image frames over the life |
| [[ParticleCollide]] | sets what happens at grounds and walls |
| [[ParticleOnDeath]] | bursts another emitter where a particle dies |
| [[ParticleOnHit]] | bursts another emitter where a particle hits |
| [[ParticlePosition]] | moves the emitter |
| [[ParticleBurst]] | releases particles at once |
| [[ParticleBurstAt]] | releases particles at once at another place |
| [[UpdateParticles]] | moves all particles on by a time step |
| [[DrawParticles]] | draws all emitters, or one |
| [[ParticleCount]] | counts live particles |
| [[ParticleWind]] | creates a wind zone |
| [[ParticleAttractor]] | creates a zone that pulls or pushes |
| [[ParticleGround]] | creates a ground line |
| [[ParticleWall]] | creates a solid rectangle |
| [[MoveParticleZone]] | moves a zone |
| [[ParticleZoneForce]] | changes the force of a wind or an attractor |
| [[FreeParticleZone]] | removes a zone |

## Common mistakes

### Nothing moves

If particles stay where they started, or an emitter with a rate shows nothing at all, the frame loop usually lacks `UpdateParticles`. Call it once per frame, before `DrawParticles`.

### Smears instead of particles

Without `Cls` at the start of each frame, every particle leaves a smear across the screen. Clear the screen, then draw the scene and the particles.

### A handle after FreeParticles

After `FreeParticles`, the handle is no longer valid. Using it raises runtime error 5 at the line of the call:

```basic runtime-error=5 title="A freed emitter"
' Mistake: the emitter was freed, so its handle is no longer valid
Dim puff As Integer = CreateParticles(100)
FreeParticles puff
ParticleBurst puff, 10
```

Set a handle variable to 0 after you free it, and check it before you use it.

### A word that is not a shape

Shapes, collision modes and presets are words from a fixed list, and any other word raises runtime error 5:

```basic runtime-error=5 title="An unknown shape"
' Mistake: the shapes are point, line, circle, ring and rect
Dim dust As Integer = CreateParticles(100)
ParticleShape dust, "square", 20, 20
```

A square area is `"rect"` with the same width and height.

### Sparks that pass through a wall

A thin wall lets fast particles through, because the engine tests their positions only once per update. Make walls at least 10 pixels thick, or use a ground, which no particle can pass.

### Rain that falls through the floor

The rain, snow and sparks presets collide, but only with grounds and walls. Without a `ParticleGround`, the drops fall off the bottom of the screen. Add a ground where the street is.

## Summary

- `CreateParticles(max, image)` creates an emitter for up to 20,000 particles. `ParticlePreset` creates a ready one for fire, smoke, explosion, sparks, embers, rain, snow or magic.
- `ParticleBurst` and `ParticleBurstAt` release particles at once, and `ParticleRate` sends them out steadily.
- Motion, shape, look, fade, blend, spin, drag and frames have one command each. `ParticleLook` and `ParticleFade` also recolour the particles that are alive.
- In each frame, call `UpdateParticles` once, then `DrawParticles` where the layer belongs, then `Flip`. *dt* defaults to `DeltaTime` and is capped at 0.1.
- Particles follow the camera. Draw them after `CameraOff` for effects on the screen.
- Zones act on all emitters: wind, attractors, grounds and walls. `ParticleCollide` chooses bounce, stick or die. Make walls at least 10 pixels thick.
- `ParticleOnDeath` and `ParticleOnHit` chain emitters, and their bursts run at the end of the update.
- Error 5 means a bad handle or value. Error 7 means a limit: 256 emitters, 100,000 particles in all or 64 zones. Both report the line of your statement.
- Counts are the same on every run, in every place where WasBas runs.

## Exercises

1. Change the fountain of this chapter so that it sprays to the right, 30 degrees above the horizontal.
2. In a run without a display, release 20 particles with a life of half a second. Count them after 7 updates and after 9 updates of 1/16 second.
3. Count hits: let 25 particles fall onto a ground and die there, and let each hit burst one particle in a second emitter. Print how many particles the second emitter has after two updates of 1/32 second.

## Solutions

### Exercise 1

The direction 330 lies between 270 (up) and 360, which is the same as 0 (right), so it points 30 degrees above the horizontal, to the right. The emitter moves to the left edge, so the arc has room:

```basic graphics frames=90 title="Solution 1: a fountain that sprays to the right"
' The direction 330 points 30 degrees above the horizontal, to the right
Screen 320, 180
Dim fountain As Integer = CreateParticles(600)
ParticlePosition fountain, 40, 160, True
ParticleRate fountain, 150, 1.6
ParticleMotion fountain, 170, 330, 12, 0, 220
ParticleLook fountain, RGB(255, 250, 200), RGB(255, 80, 20), 7, 2
Dim frame As Integer
For frame = 1 To 90
    UpdateParticles
    Cls RGB(10, 12, 30)
    DrawParticles
    Flip
Next
```

### Exercise 2

Seven updates are 0.4375 seconds, so the particles are still alive. They die in the eighth update, at 0.5 seconds:

```basic title="Solution 2: counting a burst"
' A life of 0.5 seconds ends during the eighth update of 1/16 second
Dim pop As Integer = CreateParticles(50)
ParticleRate pop, 0, 0.5
ParticleBurst pop, 20
Dim i As Integer
For i = 1 To 7
    UpdateParticles 0.0625
Next
Print "after 7 updates: " & ParticleCount(pop)
UpdateParticles 0.0625
UpdateParticles 0.0625
Print "after 9 updates: " & ParticleCount(pop)
```
```output
after 7 updates: 20
after 9 updates: 0
```

### Exercise 3

The drops fall 3.125 pixels per update, so they cross the ground at 5 pixels in the second update. Every drop that dies there bursts one particle in the counter, which lives 10 seconds:

```basic title="Solution 3: counting hits"
' Each drop that dies on the ground bursts one particle in the counter
Dim floor As Integer = ParticleGround(5)
Dim drops As Integer = CreateParticles(25)
Dim counter As Integer = CreateParticles(100)
ParticleMotion drops, 100, 90, 0, 0, 0, 0
ParticleCollide drops, "die"
ParticleRate counter, 0, 10
ParticleOnHit drops, counter, 1
ParticleBurst drops, 25
UpdateParticles 0.03125
UpdateParticles 0.03125
Print "hits: " & ParticleCount(counter)
```
```output
hits: 25
```
