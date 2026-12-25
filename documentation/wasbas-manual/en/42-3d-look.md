---
id: 3d-look
title: The look of a 3D world
summary: Colour entities, share materials, put textures on them, load models and play their animations, and set up sky, fog, shadows, bloom and particles.
---

Chapter [[3d-scenes]] built a world of white shapes. This chapter gives it a look. Entities get colours and surfaces,
pictures on their faces and the parts of loaded models. The world gets a sky, fog, shadows and a glow around bright
parts. Particles add sparks and smoke.

> [!NOTE]
> The look exists only in the browser. In the interpreter and the Node runtimes, every command of this chapter checks
> its arguments, and nothing is drawn. In the interpreter and the Node model mode, `LoadMesh` makes an empty model once
> it has found the file. `FindChild` makes an empty child, `AnimationCount` is 0, and emitters make no particles. The
> handbook has no model or picture files, so the examples that load one are shown without a run.

## Colour and surface

```syntax
EntityColor *entity*, *color*
EntityPBR *entity*, *metalness*, *roughness*
EntityEmissive *entity*, *color* [, *intensity*]
EntityAlpha *entity*, *alpha*
EntityWireframe *entity*, *on*
EntityFlat *entity*, *on*
```

Each shape has a *material* that tells how its surface looks. A new shape is white, with a metalness of 0 and a
roughness of 0.5. *metalness* is 0 for wood, stone or plastic and 1 for metal. *roughness* is 0 for a mirror-smooth
surface and 1 for a matt one. Both must be from 0 to 1. `EntityEmissive` makes a surface glow by itself, without any
light. *intensity* is 1 when you leave it out and must not be negative. `EntityAlpha` makes a surface see-through: 1 is
solid and 0 is invisible. `EntityWireframe` draws only the edges, and `EntityFlat` shows each face as one flat colour.
Their *on* is `True` or `False`.

Each command changes the entity and every shape below it. On a model, it changes all its parts at once.

[[CopyEntity]] makes a copy of an entity with its parts. The copy is a new entity on the scene, with the place, turn
and size of the source. Its parts get no handles. A copy shares the materials of its source until the first change on
either side. So painting the copy does not repaint the source, and painting the source does not repaint the copy:

```basic title="Painting a copy"
' The copy starts red like its source; painting it blue leaves the source red
Dim red As Integer = CreateSphere()
EntityColor red, RGB(220, 40, 40)
EntityPBR red, 0, 0.3
Dim blue As Integer = CopyEntity(red)
EntityColor blue, RGB(40, 80, 220)
PositionEntity blue, 1.5, 0, 0
Print "spheres " & red & " and " & blue
```
```output
spheres 1 and 2
```

A copy of a model plays the same animations as its source. There is one known limit. A copy of a model with a skeleton
(a skinned model) keeps its skin on the bones of the source, so it bends only where the source bends. Load the file a
second time instead. Cameras, lights, emitters and point clouds cannot be copied, and `CopyEntity` raises runtime error
5 for them.

The [[Material]] class keeps a set of surface values and applies them to any entity:

```basic title="One material for many entities"
' ApplyTo sets colour, metalness, roughness, glow, alpha and texture in one call
Dim gold As New Material()
gold.Color = RGB(230, 180, 60)
gold.Metalness = 1
gold.Roughness = 0.25
Dim ring As Mesh = Mesh.Torus(0.15)
Dim cup As Mesh = Mesh.Cylinder()
gold.ApplyTo(ring)
gold.ApplyTo(cup)
Print "glow " & gold.Glow & ", alpha " & gold.Alpha
```
```output
glow 1, alpha 1
```

## Textures

```syntax
*texture* = LoadTexture(*path*)
*texture* = CreateTexture(*image*)
TextureRepeat *texture*, *u*, *v*
EntityTexture *entity*, *texture* [, *slot*]
FreeTexture *texture*
```

A *texture* is a picture on the faces of a shape. `LoadTexture` loads a picture file from the assets folder, as
`LoadImage` does. `CreateTexture` copies the pixels of an image that the program made, for example with
[[CreateImage]] and [[SetPixel]]. Later changes to the image do not change the texture. Textures have their own handles,
counted from 1, apart from the entities. A run holds at most 1,024 live textures.

Row 0 of the picture is the top of the texture. A transparent pixel leaves a hole in the surface. `TextureRepeat`
repeats the picture *u* times across and *v* times down a face. Both must be above 0.

`EntityTexture` puts a texture into one *slot* of the material:

| Slot | What the picture sets |
|---|---|
| `"color"` | the colour of the surface; this is the default |
| `"emissive"` | the parts that glow |
| `"normal"` | small bumps that catch the light, as a normal map |
| `"roughness"` | rough and smooth parts |
| `"bump"` | small bumps, as a height map |

A *texture* of 0 empties the slot. A slot name in quotes is checked before the program runs, and a wrong one is
[[WB2501]]. `FreeTexture` frees a texture and takes it off every material.

```basic title="A checkerboard texture"
' Paint an 8 x 8 checkerboard into an image, then put it on a floor 4 x 4 times
Dim img As Integer = CreateImage(8, 8)
Dim x As Integer
Dim y As Integer
For x = 0 To 7
    For y = 0 To 7
        If (x + y) Mod 2 = 0 Then SetPixel img, x, y, RGB(240, 240, 240) Else SetPixel img, x, y, RGB(40, 40, 40)
    Next
Next
Dim checks As Integer = CreateTexture(img)
TextureRepeat checks, 4, 4
Dim floor As Integer = CreatePlane()
ScaleEntity floor, 20, 1, 20
EntityTexture floor, checks
Print "texture " & checks & " on entity " & floor
```
```output
texture 1 on entity 1
```

## Models and animation

```syntax
*model* = LoadMesh(*path*)
*part* = FindChild(*entity*, *name*)
Animate *entity*, *clip* [, *speed*]
*count* = AnimationCount(*entity*)
```

`LoadMesh` loads a model file from the assets folder and returns the handle of the whole model. The program waits while
the file loads. It reads four formats:

- `.glb`, and `.gltf` when the file holds all its data inside it;
- `.obj`, without its `.mtl` material file;
- `.stl`, binary or text.

Files compressed with Meshopt work. A file that needs Draco or KTX2 compression, or a `.gltf` file that refers to other
files, raises runtime error 73. Its message names the reason, for example `glTF extension KHR_draco_mesh_compression is
not supported`. A path in quotes with another extension is compile error [[WB6006]]. A bad path raises runtime error 52,
and a missing file, or a file that does not decode, raises 53.

`FindChild` returns the handle of a named part of a model, such as a wheel. Upper and lower case do not match exactly:
`"wheel"` finds `Wheel`. A name with spaces or dots in the file is also found in the form that three.js stores: spaces
become `_`, and the characters `[ ] . : /` are left out. `FindChild` never returns 0. When no part has the name, it
returns an empty child that you can still move. The same name gives the same handle again:

```basic title="FindChild never returns 0"
' A cube has no part called Lid, so FindChild makes an empty child below it
Dim box As Integer = CreateCube()
Dim lid As Integer = FindChild(box, "Lid")
Print "lid " & lid & ", again " & FindChild(box, "LID")
PositionEntity lid, 0, 0.5, 0
Print "lid world y " & EntityY(lid, True)
```
```output
lid 2, again 2
lid world y 0.5
```

A model can bring *clips*, its animations. `AnimationCount` gives their number, and `Animate` plays clip 0, 1 and so on
in a loop. One clip plays at a time. *speed* is 1 when you leave it out, and 2 plays twice as fast. Playing the same clip
again only changes the speed. A clip of -1 stops the animation, and a number past the last clip does nothing. Clips move
on in each `RenderWorld`.

```basic no-run title="A model with a moving part and an animation"
' The ship comes from the assets folder of the project
Dim ship As Integer = LoadMesh("assets/ship.glb")
TurnEntity ship, 0, 180, 0
Dim flap As Integer = FindChild(ship, "LeftFlap")
TurnEntity flap, 20, 0, 0
If AnimationCount(ship) > 0 Then Animate ship, 0
```

The ship is turned by 180 degrees because its file has the front along `+Z`.

### Choose an animation by name

In **Insert asset → 3D**, try `diver swim`. Select a clip or choose **No animation** for a
stationary start. WasBas embeds the shared bone tracks in the imported GLB. The program can
use any of its clips offline. The model file defines the order, so use [[AnimationName]] to
inspect a numbered clip or [[PlayAnimation]] to request a particular action.

```basic no-run title="Two instances of one character"
Dim diver As Integer = LoadMesh("assets/diver.glb")
Dim other As Integer = CopyEntity(diver)
PositionEntity other, 2, 0, 0
PlayAnimation diver, "swim"
PlayAnimation other, "hit", 1, False
Dim cam As Integer = CreateCamera()
PositionEntity cam, 1, 1, 5
Do
    RenderWorld cam
    Flip
Loop Until KeyHit(KEY_ESCAPE)
```

Start a clip once when the action changes. Calling `PlayAnimation` again restarts it.
Each copy has an independent skeleton. A single play holds its final pose, and
[[AnimationPlaying]] becomes False. With the object interface use `Mesh.Load(path)`,
`actor.PlayNamed("swim")`, `actor.ClipName(0)` and `actor.Playing`.

## Sky, sun and fog

```syntax
WorldClearColor *color*
WorldSky *top*, *horizon*, *ground*
WorldSun *elevation*, *azimuth* [, *turbidity*]
WorldEnvironment *intensity*
WorldExposure *exposure*
WorldFog *color*, *near*, *far*
WorldFogDensity *color*, *density*
```

Without a sky, the background has the colour of `WorldClearColor`, which starts black. `WorldSky` paints a smooth sky
from a *top* colour through a *horizon* colour to a *ground* colour. `WorldSun` draws a real sky with clouds and a sun.
*elevation* is the height of the sun above the horizon in degrees. *azimuth* is its direction, clockwise from north
(`-Z`) towards east (`+X`). *turbidity* makes the air hazier, from 1 to 20, and is 2 when you leave it out.
`WorldSky` and `WorldSun` replace each other.

A sky also lights the world. Metal surfaces mirror it, and other surfaces pick up its colour. `WorldEnvironment` scales
that light and starts at 1. `WorldExposure` makes the whole picture brighter or darker and starts at 1.

`WorldSun` does not light the world on its own. Pair it with a directional light that shines from the sun's place. The
sun sky is scaled to the brightness of WasBas lights, so a light of intensity 3 in a warm white works well. Turn it with
a pitch of `-elevation` and a yaw of `180 - azimuth`, and keep the exposure at 1. Intensities from 2.5 to 4 work.

```basic title="A sun and its light"
' The light shines from the sun's place: pitch -elevation, yaw 180 - azimuth
Dim elevation As Double = 30
Dim azimuth As Double = 135
WorldSun elevation, azimuth
WorldExposure 1
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -elevation, 180 - azimuth, 0
Print "light pitch " & CLng(EntityPitch(sun)) & ", yaw " & CLng(EntityYaw(sun))
```
```output
light pitch -30, yaw 45
```

*Fog* hides far things in a colour. `WorldFog` starts the fog at *near* metres, and at *far* metres everything is fog.
A *far* of 0 switches the fog off. `WorldFogDensity` makes fog that thickens steadily with the distance, and a
*density* of 0 switches it off. Use the fog colour as the clear colour too, so that far things fade into the background.

## Shadows

```syntax
WorldShadows *on*
LightShadow *light*, *on* [, *size*] [, *range*]
EntityShadow *entity*, *cast* [, *receive*]
```

Shadows need three things: `WorldShadows True`, a light with `LightShadow light, True`, and shapes that cast and
receive them. New shapes do both. `EntityShadow` changes that, and *receive* is `True` when you leave it out. These
arguments are Booleans, so write `True` and `False`.

*size* is the sharpness of the shadows, a power of two from 256 to 4096, and 1024 when you leave it out. *range* is in
metres and is 20 when you leave it out. A directional light's shadows cover a box around the light: *range* metres to
each side, and 4 × *range* metres forward and back along its rays. Put such a light near the middle of the scene. A
point or spot light casts shadows up to *range* metres. Ambient and hemisphere lights cast no shadows, and
`LightShadow` raises runtime error 5 for them.

```basic title="A post that casts a shadow"
' Shadows need WorldShadows, a light with LightShadow, and shapes that cast them
WorldShadows True
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -40, 150, 0
LightShadow sun, True, 2048, 8
Dim ground As Integer = CreatePlane()
ScaleEntity ground, 30, 1, 30
EntityShadow ground, False, True
Dim post As Integer = CreateCylinder()
ScaleEntity post, 0.3, 2, 0.3
PositionEntity post, 0, 1, 0
Print "shadows from light " & sun
```
```output
shadows from light 1
```

## Glow with bloom

```syntax
WorldBloom *strength*, *radius*, *threshold*
```

*Bloom* makes very bright parts glow into their surroundings. Only the brightness above *threshold* glows, and each
pixel adds at most 8 to the glow. So a sun disc or a gleam on metal gives a glow of limited size. *strength* scales the
glow: 0 switches bloom off, and 0.3 to 0.6 suits most scenes. *radius*, from 0 to 1, spreads it wider.

The threshold depends on the sky:

- Under `WorldSun`, use a threshold of 1.5. The sky away from the sun stays below it, and the glare around the sun
  glows.
- With `WorldSky`, or in a night scene, use 0.85 to 1.

An emissive surface glows when its intensity times the brightness of its colour is about 1 above the threshold. White
needs an intensity of 2.5 or more at a threshold of 1.5. The blue `RGB(80, 180, 255)` has a brightness of about 0.42,
so it needs 6. Particles are never brighter than their colour, so sparks glow only with a threshold below 1 over a dark
background, or where many of them overlap. For a sense of scale: in a test scene with the sun at 10 degrees, the sky
overhead had a brightness of 0.35, the sun disc 3,370, and a blue sphere with an emissive intensity of 6 had 2.54.

```basic title="A glowing orb under the sun"
' Threshold 1.5 under WorldSun; the orb's blue at intensity 6 is above it
WorldSun 20, 200
WorldExposure 1
WorldBloom 0.5, 0.4, 1.5
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -20, -20, 0
Dim orb As Integer = CreateSphere(48)
EntityEmissive orb, RGB(80, 180, 255), 6
Print "orb " & orb
```
```output
orb 2
```

## Particles and point clouds

```syntax
*emitter* = CreateEmitter(*max* [, *texture*])
EmitterRate *emitter*, *perSecond*, *life*
EmitterMotion *emitter*, *speed*, *spread*, *gx*, *gy*, *gz*
EmitterLook *emitter*, *startColor*, *endColor*, *startSize*, *endSize*
EmitBurst *emitter*, *count*
*cloud* = CreatePoints([*size*])
AddPoint *cloud*, *x*, *y*, *z*, *color*
```

An emitter sends out *particles*, small glowing dots for sparks, smoke or magic. *max* is the number that can live at
once, from 1 to 20,000. `EmitterRate` makes *perSecond* new particles each second, and each lives *life* seconds. A rate
of 0 makes particles only on `EmitBurst`. `EmitterMotion` sends them along the emitter's `+Y` axis at *speed* metres per
second, inside a cone of *spread* degrees (0 is a straight line, 180 is every direction). *gx*, *gy* and *gz* pull them
like gravity, in metres per second squared. `EmitterLook` blends the colour and the size from start to end. Sizes are
in metres.

Particles add their light to what lies behind them. They fade in at the start and out at the end of their life. Once
out, they move on their own, so a moving emitter leaves a trail. With a *texture*, each particle shows that picture
instead of a soft dot. A new emitter makes no particles until you set a rate or call `EmitBurst`.

```basic title="A fountain of sparks"
' 300 sparks a second rise in a 30 degree cone and fall back
Dim sparks As Integer = CreateEmitter(2000)
PositionEntity sparks, 0, 1, 0
EmitterRate sparks, 300, 1.2
EmitterMotion sparks, 2, 30, 0, -3, 0
EmitterLook sparks, RGB(255, 220, 120), RGB(255, 40, 0), 0.05, 0.01
EmitBurst sparks, 50
Print "emitter " & sparks
```
```output
emitter 1
```

A *point cloud* is a set of fixed dots, such as stars. `CreatePoints` makes an empty cloud, and *size* is the size of
each dot in screen pixels, at any distance. `AddPoint` adds a dot at a place in the cloud's own space, so the dots move
with the cloud. A cloud holds up to 200,000 dots.

```basic title="A ring of stars"
' 360 white dots on a circle of 50 metres
Dim stars As Integer = CreatePoints(2)
Dim i As Integer
For i = 0 To 359
    AddPoint stars, 50 * Cos(i * 3.14159265 / 180), 10, 50 * Sin(i * 3.14159265 / 180), RGB(255, 255, 255)
Next
Print "cloud " & stars
```
```output
cloud 1
```

## Common mistakes

### A model format that WasBas does not read

A path in quotes is checked before the program runs. An `.fbx` file is not one of the four formats:

```basic error=WB6006 title="An unsupported model format"
' Mistake: LoadMesh reads .glb, .gltf, .obj and .stl
Dim ship As Integer = LoadMesh("assets/ship.fbx")
```

Export the model as `.glb` from your 3D editor.

### A model that is not in the project

When the file is missing, `LoadMesh` raises runtime error 53:

```basic runtime-error=53 title="A model that is not in the project"
' The handbook has no assets, so the file is missing here
Dim ship As Integer = LoadMesh("assets/ship.glb")
Print "loaded " & ship
```

### A number where a Boolean belongs

`WorldShadows`, `LightShadow`, `EntityShadow`, `EntityWireframe` and `EntityFlat` take `True` or `False`. A number does
not compile:

```basic error=WB2011 title="A number for a Boolean argument"
' Mistake: write WorldShadows True
WorldShadows 1
```

### Shadows from a light that cannot cast them

Ambient and hemisphere lights have no direction, so they cast no shadows:

```basic runtime-error=5 title="Shadows from an ambient light"
' Mistake: only directional, point and spot lights cast shadows
Dim fill As Integer = CreateLight("ambient")
LightShadow fill, True
```

### A texture slot with another spelling

The slot names are fixed. A slot in quotes is checked before the program runs:

```basic error=WB2501 title="A texture slot that does not exist"
' Mistake: the slot is called color
Dim box As Integer = CreateCube()
Dim tex As Integer = CreateTexture(CreateImage(4, 4))
EntityTexture box, tex, "colour"
```

## Summary

- `EntityColor`, `EntityPBR`, `EntityEmissive`, `EntityAlpha`, `EntityWireframe` and `EntityFlat` change an entity and
  every shape below it. The `Material` class applies a set of values at once.
- A `CopyEntity` copy shares materials with its source until the first change on either side.
- Textures have their own handles. `EntityTexture` puts one into the `color`, `emissive`, `normal`, `roughness` or
  `bump` slot.
- `LoadMesh` reads `.glb`, `.gltf`, `.obj` and `.stl`. `FindChild` finds a part, and it never returns 0. `Animate`
  plays a clip.
- `WorldSun` needs a directional light of about 3, turned by pitch `-elevation` and yaw `180 - azimuth`, at exposure 1.
- Shadows need `WorldShadows True`, `LightShadow light, True` and shapes that cast them.
- Bloom: a threshold of 1.5 under `WorldSun`, 0.85 to 1 otherwise, and a strength of 0.3 to 0.6.
- Emitters send out particles that add light. Point clouds show fixed dots of a size in pixels.

## Exercises

1. Make three metal spheres side by side in a loop, with the roughness 0, 0.5 and 1. Print each handle with its
   roughness.
2. Set up a night: a dark blue clear colour, fog of the same colour from 5 to 40 metres, and a warm point light of 40
   candela that reaches 15 metres, 2.5 metres up. Print `night ready`.
3. What does `WorldFog 0, 10, 5` do?

## Solutions

### Exercise 1

The roughness is half the loop counter:

```basic title="Solution 1: three roughness values"
Dim i As Integer
Dim ball As Integer
Dim rough As Double
For i = 0 To 2
    ball = CreateSphere(32)
    PositionEntity ball, i * 1.2, 0, 0
    rough = i * 0.5
    EntityPBR ball, 1, rough
    Print "sphere " & ball & " roughness " & rough
Next
```
```output
sphere 1 roughness 0
sphere 2 roughness 0.5
sphere 3 roughness 1
```

### Exercise 2

The clear colour and the fog colour are the same, so far things fade into the night:

```basic title="Solution 2: a night scene"
WorldClearColor RGB(5, 8, 20)
WorldFog RGB(5, 8, 20), 5, 40
Dim lamp As Integer = CreateLight("point", RGB(255, 190, 120), 40)
PositionEntity lamp, 0, 2.5, 0
LightRange lamp, 15
Print "night ready"
```
```output
night ready
```

### Exercise 3

The fog would end before it starts, because *far* is above 0 but not above *near*. `WorldFog` raises runtime error 5:

```basic runtime-error=5 title="Solution 3: far before near"
WorldFog 0, 10, 5
```
