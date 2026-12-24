---
id: images
title: Images and sprites
summary: Create and load images, draw them whole or as sprites with frames, and free them when the program no longer needs them.
---

Shapes and text cover a lot of a picture, but a game also needs artwork: a ship, a tile, a character with several poses. WasBas
handles artwork as *images*. An image is a rectangle of pixels that lives in memory. You draw it on the graphics screen with
`DrawImage`, or you draw one cell of it with `DrawSprite`. This chapter shows how to make an image in the program, how to load
one from the project's assets folder, how to cut an image into frames, and how to free an image again.

Every image is named by a *handle*. A handle is an `Integer` that `CreateImage` and `LoadImage` return. A program keeps the
handle in a variable and passes it to every command that works on the image. Copying a handle into another variable does not
copy the image: both variables name the same image.

## Creating an image

`CreateImage(width, height)` makes a new image of the given size in pixels, and it returns the handle of that image. Both sides
must be from 1 to 2048. A new image is transparent, so nothing shows until you paint it. You paint an image with [[SetPixel]],
which [[drawing-commands]] explains together with [[GetPixel]].

The next program makes a disc of yellow pixels in a 16 by 16 image. The loops test each pixel: a pixel lies inside the disc when
its distance from the center, which is at (7, 7), is at most 7 pixels. The other pixels stay transparent. Then the program draws the
image three ways:

```basic graphics title="A ball drawn into an image"
' Paint a yellow disc into a 16 x 16 image, then draw it three ways
Screen 320, 120
Cls RGB(12, 16, 28)
Dim ball As Integer
Dim x As Integer
Dim y As Integer
ball = CreateImage(16, 16)
For x = 0 To 15
    For y = 0 To 15
        If (x - 7) * (x - 7) + (y - 7) * (y - 7) <= 49 Then SetPixel ball, x, y, RGB(255, 210, 60)
    Next
Next
DrawImage ball, 20, 20
DrawSprite ball, 120, 60, 0, 2
DrawSprite ball, 220, 60, 45, 3
```

`DrawImage` draws the whole image with its top left corner at (20, 20), at its own size. `DrawSprite` centers the image on the point
(120, 60) and scales it by 2, and the last call turns the ball by 45 degrees and scales it by 3. The picture shows the three
balls, with their edges looking blocky, because WasBas draws images without smoothing.

A transparent pixel leaves the screen as it was, so the disc shows the dark background through its corners. An image that you
paint or load counts toward the memory of the program, at 4 bytes for each pixel.

## Loading an image from the project

`LoadImage(path)` loads a picture file from the project and returns its handle. The path is a string that begins with
`"assets/"`, followed by the file name. A subfolder is allowed, as in `"assets/levels/one.png"`. Each part of the path must use
only letters, digits, the underscore, the space, the period and the hyphen. A part must start with a letter, a digit or an
underscore, and it must not end with a period or a space. The whole path can be at most 240 characters long.

The file must be a PNG, JPEG or GIF picture. Each side of the picture must be from 1 to 2048 pixels. Each pixel of a loaded picture
is either opaque or transparent, with no half-way values: a pixel whose alpha value is 128 or more becomes opaque, and every
other pixel becomes transparent.

`LoadImage` waits while the picture is fetched from the project, and then it returns the handle. The wait ends after 30 seconds
at the latest. A file that is missing, cannot be decoded, is too large, or has a side outside the range gives runtime error 53,
which is [[rt53|File not found]]. A path that is not valid raises runtime error 52, which is
[[rt52|Bad file name or number]].

> [!NOTE]
> The handbook has no picture file in its assets folder, so the examples in this chapter that load a file are not run. The
> example that loads a file, below, shows the call that a project makes. A real project keeps its pictures in its own assets
> folder and loads them with the same call.

```basic no-run title="Loading a picture from the project"
' hero.png lives in the assets folder of the project
Dim hero As Integer
hero = LoadImage("assets/hero.png")
DrawImage hero, 20, 20
```

A program that uses a picture many times should load it once, at the start, and keep the handle for the rest of the run.

## Image size

`ImageWidth(img)` and `ImageHeight(img)` return the size of an image in pixels. A handle that does not name a live image raises
runtime error 5 ([[rt5|Illegal function call]]). The next example creates an image and reads its size. It then cuts the image
into frames of 8 by 5 pixels, and it counts how many frames fit across and down:

```basic title="Sizes and frames of an image"
' An image of 24 x 10 pixels, cut into frames of 8 x 5 pixels
Dim sheet As Integer
sheet = CreateImage(24, 10)
Print "size " & ImageWidth(sheet) & " x " & ImageHeight(sheet)
SetFrames sheet, 8, 5
Print "frames across " & (ImageWidth(sheet) \ 8) & ", down " & (ImageHeight(sheet) \ 5)
FreeImage sheet
```
```output
size 24 x 10
frames across 3, down 2
```

`SetFrames` is the call that cuts the image, and the next section explains it.

## Sprite sheets and frames

A *sprite sheet* is one image that holds several pictures of the same size, such as the poses of a character. `SetFrames img,
frameWidth, frameHeight` cuts the image into cells of that size. The cells are numbered from 0, starting in the top left corner,
and they run row by row from left to right. An image that is not cut by `SetFrames` has one frame, the whole image.

`DrawSprite` draws one cell. The call `DrawSprite img, x, y, angle, scale, frame` centers the cell on the point (x, y), turns it
clockwise by *angle* degrees, and scales it by *scale*. The last three arguments are optional: `angle` defaults to 0, `scale`
defaults to 1, and `frame` defaults to 0. The frame must be from 0 to the number of cells minus 1; any other frame raises runtime
error 5. A scale of 0 or less draws nothing.

The next program paints four cells of different colors into one image. It then shows one cell after another, with a new cell in
every frame of the animation:

```basic graphics frames=40 title="Cycling through a sprite sheet"
' A sheet of four 8 x 8 cells; each frame shows the next cell
Screen 160, 90
Dim sheet As Integer
Dim cell As Integer
Dim x As Integer
Dim y As Integer
Dim frame As Integer
sheet = CreateImage(32, 8)
For cell = 0 To 3
    For x = 0 To 7
        For y = 0 To 7
            SetPixel sheet, cell * 8 + x, y, RGB(60 + cell * 50, 200 - cell * 40, 255)
        Next
    Next
Next
SetFrames sheet, 8, 8
For frame = 1 To 40
    Cls RGB(12, 16, 28)
    DrawSprite sheet, 80, 45, 0, 4, frame Mod 4
    Flip
Next
```

The picture shows frame 40, which uses cell 0, because 40 is a multiple of 4. Each cell is a block of one color here, which makes the
change clear. A real sprite sheet holds drawn cells, and the program changes the cell to animate the drawing.

Images follow the camera like all other drawing, and `DrawSprite` sets its own transform for each cell. [[camera]] explains the
camera.

## Sharing a sprite sheet

Use **Insert asset → Sprite sheets** to copy a whole Game Maker grid. Pick an action to
preview its cells and insert that sequence. **2D** also offers individual actions such as
`boar hit up-right`. WasBas packs the selected action into one strip, even when the source
frames come from different atlases. It keeps intentional holds, the pivot and the original
speed. The inserted lines set up playback. Put the suggested `Update` and `Draw` calls
inside your game loop before [[Flip]].

For your own file, `SpriteSheet.Load("assets/hero.png", 16, 24)` makes a sheet of
16 × 24 pixel cells. To use an existing image, pass its handle to the constructor.
The sheet sets the image's frame grid. Cells start at zero and run left to right, then
top to bottom. `Count` counts complete cells. Keep this grid unchanged while sprites
use it. Free the image once with `FreeImage tiles.Handle` after the last sprite.

```basic
Dim tiles As New SpriteSheet(CreateImage(32, 16), 8, 8)
Dim poses = {4, 5, 6, 5}
tiles.Sequence("walk", poses, 4)
tiles.Define("jump", 3, 0, 8, False)
Dim actor As Sprite2D = tiles.CreateSprite(40, 50)
Dim partner As Sprite2D = tiles.CreateSprite(80, 50)
tiles.Play(actor, "walk")
tiles.Play(partner, "jump")
actor.Update(0.75)
partner.Update(0.75)
Print "walk=" & actor.Frame & " jump=" & partner.Frame
```
```output
walk=5 jump=0
```

- `Define(name, first, last, fps [, looping, pingPong])` registers an inclusive range.
  `Sequence(name, indices, fps [, looping, pingPong])` takes an Integer array in playback order.
  Looping defaults to True and ping-pong to False. Each sequence keeps a copy of the indices.
- `Play(sprite, name)` starts an independent clock on a sprite of that image. Names ignore case.
  A new definition with the same name affects future plays. Unknown names, invalid frames,
  a different image or a nonpositive rate raise [[rt5]].
- `actor.PlaySequence(poses, 4)` plays an ordered array directly with the same optional flags.
  `PauseAnimation()` and `ResumeAnimation()` preserve fractional progress and leave motion running.
  `ImageHandle` identifies the sprite's shared image.

## Moving and deforming a Sprite2D

For a single stamp use [[DrawSprite]]. For a moving object create a `Sprite2D` from an image handle.
Multiple objects can share the same sheet. Each has its own pose, animation clock and path. Call
`Update(seconds)` once per simulation step, then `Draw()` whenever you want to display the current pose.
Use [[DeltaTime]] for real time or a fixed step for reproducible motion. The first call to [[Flip]]
presents the first frame.

```basic graphics title="A sprite sharing one sheet across three poses"
Screen 320, 150
Cls RGB(13, 26, 48)
Dim tile As Integer = CreateImage(16, 16)
Dim x, y As Integer
For y = 0 To 15
    For x = 0 To 15
        If (x-7)*(x-7) + (y-7)*(y-7) <= 56 Then
            SetPixel tile, x, y, RGB(40 + x*12, 210, 248 - y*9)
        End If
    Next
Next
Dim gem As New Sprite2D(tile, 54, 75)
gem.Zoom(4)
gem.Draw()
gem.Position(156, 75)
gem.Scale(4, 2)
gem.Turn(35)
gem.Draw()
gem.Position(255, 75)
gem.Rotate(0)
gem.Scale(-4, 4)
gem.Warp(1, 4, -5)
gem.Shear(0.25, 0)
gem.Draw()
Flip
```

- `X`, `Y` and `Position(x, y)` place the pivot in world space. Position also stops a path or position tween.
- `Pivot(u, v)` uses fractions of the frame. The default is (0.5, 0.5) at its center. For a character standing on the ground try (0.5, 1).
- `Zoom(factor)` sets both axes. `Scale(sx, sy)` accepts independent factors. Negative values mirror the image.
- `Rotate(degrees)` sets an absolute clockwise angle. `Turn(degrees)` adds to it. You can also write `ScaleX`, `ScaleY`, `Angle`, `PivotX`, `PivotY`, `ShearX` and `ShearY` directly.
- `Warp(index, dx, dy)` sets the offset of one corner in source pixels. The indices are 0 top left, 1 top right, 2 bottom right and 3 bottom left. `Shear(horizontal, vertical)` adds a fraction of each coordinate to the other. `ResetWarp()` clears offsets and shear.
- Offsets and pivot come first, then shear, scale, the bump effect, rotation and translation. Read the resulting world coordinates with `CornerX(index)` and `CornerY(index)`. To join strips of cloth, pass shared corners to [[DrawSpriteQuad]] as in Silk Sky.

## Paths, frame animation and effects

Start a `SpritePath` at a point. Add straight sections with `LineTo(x, y)` and cubic curves with
`CurveTo(bx, by, cx, cy, x, y [, segments])`. The two control points bend the section toward the
endpoint. Each curve is sampled once into 48 segments by default, adjustable from 1 to 4096.
`Close()` adds a line back to the start. Read `Length`, `XAt(distance)`, `YAt(distance)` or
`AngleAt(distance)` to sample the route. Repeated points are ignored.

```basic
Dim route As New SpritePath(0, 0)
route.LineTo(60, 0)
route.CurveTo(90, 0, 120, 30, 120, 60)
Dim strip As Integer = CreateImage(32, 8)
SetFrames strip, 8, 8
Dim runner As New Sprite2D(strip)
runner.Follow(route, 40, False, True)
runner.Play(0, 3, 8, True, True)
runner.Update(0.25)
Print "x=" & runner.X & " frame=" & runner.Frame
```
```output
x=10 frame=2
```

- `Follow(path, speed [, looping, align, distance])` moves in world pixels per second. Looping and alignment to the tangent default to True. The starting distance defaults to 0. Use a negative speed and the path length as starting distance for reverse travel. Non-looping travel stops at the endpoint. Check `Following` or call `StopPath()`.
- `Play(first, last, fps [, looping, pingPong])` uses inclusive, zero-based frames. Reverse the indices to run backwards. Looping defaults to True and ping-pong to False. `Playing` tells you if the clock is active. `StopAnimation()` freezes the current `Frame`. The next update can advance several frames if time has passed.
- `TweenTo(x, y, seconds [, curve])` replaces path movement. `TweenLook(sx, sy, angle, seconds [, curve])` changes appearance independently. Disable alignment on the path when tweening rotation. Calling Zoom, Scale, Rotate or Turn cancels a look tween.
- Curves are 0 linear, 1 smoothstep (default), 2 cubic ease-out, 3 overshoot and 4 damped spring. For custom interpolation call `Sprite2D.Ease(t, curve)` with progress from 0 to 1.
- `Bump([amount, seconds])` adds a decaying squash and stretch, defaulting to 0.32 over 0.34 seconds. It leaves the base scale intact.
- Use positive durations and frame rates. An invalid curve, empty route, invalid frame, negative time step or invalid segment count raises error 5. A bad corner index raises error 9.

## Precise collisions

`a.Overlaps(b)` tests the transformed triangles, including transparent areas. `a.Hits(b)`
also checks the opaque pixels of the active frames. `a.Contains(x, y)` tests a world point.
Pass False as the final argument to Hits or Contains for geometry alone.

```basic
Dim mask As Integer = CreateImage(8, 8)
SetPixel mask, 2, 2, 0
Dim a As New Sprite2D(mask, 10, 10)
Dim b As New Sprite2D(mask, 12, 10)
If a.Overlaps(b) Then Print "hulls overlap"
If Not a.Hits(b) Then Print "pixels apart"
b.TweenTo(10, 10, 0.25)
b.Update(0.25)
If a.Hits(b) Then Print "contact"
```
```output
hulls overlap
pixels apart
contact
```

Collisions use world coordinates before the camera. Transparent holes, frame changes, mirroring,
rotation, shear, corner offsets and bump affect the result. Global drawing opacity and blend modes
do not modify the source mask. A shared edge alone has zero area. Collision tests check the current
pose. With fast motion, use smaller simulation steps and test each one, as in Prism Pass.
Koi Garden shows how to combine a path, frame animation and pointer hits.

## Freeing an image

`FreeImage img` releases an image and the memory it uses. Its handle becomes invalid, and every later use of that handle raises
runtime error 5. A program can hold at most 1024 images at the same time. Creating one more raises runtime error 7 ([[rt7|Out of memory]]), so
free the images that a finished level or a finished screen no longer needs.

WasBas does not reuse handle numbers. Every new image gets the next number, even when an earlier image has been freed. All
images are freed when the program ends. The next program creates and frees 5000 images, one after another. The limit of 1024
live images is never reached, because each image is freed before the next one is made:

```basic title="Creating and freeing images in turn"
' Only one image is alive at a time, so the limit is never reached
Dim i As Integer
Dim created As Integer
Dim img As Integer
For i = 1 To 5000
    img = CreateImage(1, 1)
    FreeImage img
    created += 1
Next
Print "created " & created & " images"
```
```output
created 5000 images
```

## Common mistakes

### A path that does not begin with assets

A path for `LoadImage` must begin with `"assets/"`. A file name without that folder is not a valid path, and the call raises
runtime error 52:

```basic runtime-error=52 title="A path outside the assets folder"
' Mistake: the path must begin with assets/
Dim picture As Integer
picture = LoadImage("hero.png")
```

Write the path as `"assets/hero.png"`. The file must sit in the assets folder of the project.

### A picture that is not in the project

When the file does not exist, `LoadImage` raises runtime error 53, and the program stops at that line:

```basic runtime-error=53 title="A picture that is not in the project"
' The project has no file named missing.png, so loading it fails
Dim picture As Integer
picture = LoadImage("assets/missing.png")
Print "loaded " & picture
```

Check the spelling of the file name, including upper and lower case, against the file in the assets folder.

### Drawing with a freed image

After `FreeImage`, the handle names no image. Drawing with it raises runtime error 5:

```basic runtime-error=5 title="A freed image"
' Mistake: a freed image has no handle any more
Dim img As Integer
img = CreateImage(8, 8)
FreeImage img
DrawImage img, 0, 0
```

Keep each handle until you have drawn the last time with it, and then free it.

### One image too many

A program can hold 1024 images at the same time. This loop keeps every image, so the 1025th `CreateImage` raises runtime error 7:

```basic runtime-error=7 title="One image too many"
' Each CreateImage adds a live image; the 1025th one has no room
Dim i As Integer
Dim img As Integer
For i = 1 To 1025
    img = CreateImage(1, 1)
Next
```

Free each image when it is no longer needed, as the example of the last section does.

## Summary

- `CreateImage(width, height)` makes a transparent image, with both sides from 1 to 2048. It returns the handle.
- `LoadImage("assets/name.png")` loads a PNG, JPEG or GIF picture from the project's assets folder. A missing or unreadable file raises runtime error 53.
- A pixel of a loaded picture is opaque when its alpha value is 128 or more, and transparent otherwise.
- `DrawImage img, x, y` draws the whole image with its top left corner at *x*, *y*.
- `SetFrames img, frameWidth, frameHeight` cuts an image into numbered cells, from 0, row by row.
- `DrawSprite img, x, y [, angle] [, scale] [, frame]` draws one cell centered on the point, turned and scaled.
- `ImageWidth` and `ImageHeight` return the size of an image. `FreeImage` releases it, and a freed handle raises runtime error 5.
- A program can hold at most 1024 images at the same time.

## Exercises

1. Create an 8 by 8 image with a checkerboard of light and dark pixels, and draw it four times in a row with `DrawImage`.
2. Draw the ball of the first example eight times in one row, at the angles 0, 45, 90 and so on up to 315 degrees.
3. Create a 5 by 5 image, paint its diagonal red, count the transparent pixels with `GetPixel`, and print the count.
4. Create an image of 4 by 4 pixels, make its cells with `SetFrames` as 2 by 2 frames, and print the number of frames across and down.
5. Draw frame 2 of a sprite sheet of four 8 by 8 cells, scaled by 5 and centered on the screen.

## Solutions

### Exercise 1

The checkerboard is painted with two loops and a test on the sum of the coordinates. The four copies are drawn in a row, 40
pixels apart:

```basic graphics title="Solution 1: a checkerboard, four times"
' An 8 x 8 checkerboard image, drawn four times
Screen 200, 60
Cls RGB(12, 16, 28)
Dim board As Integer
Dim x As Integer
Dim y As Integer
Dim copy As Integer
board = CreateImage(8, 8)
For x = 0 To 7
    For y = 0 To 7
        If (x + y) Mod 2 = 0 Then
            SetPixel board, x, y, RGB(240, 230, 200)
        Else
            SetPixel board, x, y, RGB(90, 70, 50)
        End If
    Next
Next
For copy = 0 To 3
    DrawImage board, 10 + copy * 40, 10
Next
```

### Exercise 2

The loop turns the ball by 45 degrees each time, and the scale of 2 keeps the balls large enough to see:

```basic graphics title="Solution 2: the ball at eight angles"
' The ball turned in steps of 45 degrees
Screen 320, 80
Cls RGB(12, 16, 28)
Dim ball As Integer
Dim x As Integer
Dim y As Integer
Dim i As Integer
ball = CreateImage(16, 16)
For x = 0 To 15
    For y = 0 To 15
        If (x - 7) * (x - 7) + (y - 7) * (y - 7) <= 49 Then SetPixel ball, x, y, RGB(255, 210, 60)
    Next
Next
For i = 0 To 7
    DrawSprite ball, 20 + i * 38, 40, i * 45, 2
Next
```

### Exercise 3

Each of the 25 pixels is read once, and the five painted ones are not transparent, so 20 pixels are counted:

```basic title="Solution 3: transparent pixels"
' Paint the diagonal of a 5 by 5 image and count the transparent pixels
Dim img As Integer
Dim x As Integer
Dim y As Integer
Dim empty As Integer
img = CreateImage(5, 5)
For x = 0 To 4
    SetPixel img, x, x, RGB(255, 0, 0)
Next
For x = 0 To 4
    For y = 0 To 4
        If GetPixel(img, x, y) = -1 Then empty += 1
    Next
Next
Print "transparent pixels: " & empty
FreeImage img
```
```output
transparent pixels: 20
```

### Exercise 4

A 4 by 4 image holds two frames across and two down, because 4 divided by 2 is 2 in each direction:

```basic title="Solution 4: frames of a small image"
' Cut a 4 x 4 image into 2 x 2 frames and count them
Dim img As Integer
img = CreateImage(4, 4)
SetFrames img, 2, 2
Print "frames across " & (ImageWidth(img) \ 2) & ", down " & (ImageHeight(img) \ 2)
FreeImage img
```
```output
frames across 2, down 2
```

### Exercise 5

The sheet is built as in the sprite sheet example. Frame 2 is the third cell, because frames count from 0. The scale of 5 makes each
cell 40 pixels wide:

```basic graphics title="Solution 5: frame 2, scaled"
' Frame 2 of a sheet of four cells, drawn at the center of the screen
Screen 160, 90
Cls RGB(12, 16, 28)
Dim sheet As Integer
Dim cell As Integer
Dim x As Integer
Dim y As Integer
sheet = CreateImage(32, 8)
For cell = 0 To 3
    For x = 0 To 7
        For y = 0 To 7
            SetPixel sheet, cell * 8 + x, y, RGB(60 + cell * 50, 200 - cell * 40, 255)
        Next
    Next
Next
SetFrames sheet, 8, 8
DrawSprite sheet, 80, 45, 0, 5, 2
```
</content>
