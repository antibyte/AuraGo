---
id: camera
title: The camera
summary: Scroll a world larger than the screen with Camera and CameraOff, zoom and turn the view, and draw only what is visible.
---

Many games take place in a world that is larger than the screen: a level that scrolls, a map, a road that goes on for miles. The
graphics screen shows only 640 by 360 pixels, or whatever size you chose with `Screen`. The *camera* solves the problem. It
decides which part of the world is visible and how it is shown, so that the program can draw the world in its own coordinates
and let the screen show the part that matters.

With the camera off, coordinates are screen pixels, as in the rest of this part of the book. With the camera on, each
coordinate is a point of the *world*, and the camera maps it to a pixel. This chapter explains the mapping, the commands that
follow the camera, and the usual way to scroll a long world.

## The camera

```syntax
Camera *x*, *y* [, *zoom*] [, *angle*]
CameraOff
```

`Camera x, y` shows the world point (*x*, *y*) at the center of the screen. Everything else in the world is placed relative to
that point. The optional *zoom* sets the scale: 1 is normal, 2 makes everything twice as large, and 0.5 halves it. The default
zoom is 1. The optional *angle* turns the view clockwise, in degrees, and its default is 0.

The zoom must be a finite number above 0. Any other zoom raises runtime error 5, and the program stops. The position and the
angle may be any finite numbers, though a value that is not finite has an effect described below.

`CameraOff` turns the camera off, so that coordinates are screen pixels again. A `Screen` call keeps the camera as it is, and
`Cls` ignores it.

The next program scrolls a world of posts past a ship. The world is larger than the screen, and the camera follows the ship. The
posts and the ground stay where they are in the world, and only the view moves. The label in the corner is drawn after
`CameraOff`, so it does not move with the world:

```basic graphics frames=60 title="A scrolling world"
' The posts and the ground stay in place; the camera follows the ship
Screen 320, 180
Dim shipX As Double
Dim post As Integer
Dim frame As Integer
For frame = 1 To 60
    shipX = frame * 6
    Cls RGB(16, 20, 40)
    Camera shipX, 90
    For post = 0 To 19
        Rect post * 120, 120, 8, 60, RGB(120, 90, 60)
    Next
    Circle shipX, 80, 8, RGB(255, 220, 90)
    CameraOff
    DrawText 8, 8, "x " & CInt(shipX), RGB(255, 255, 255)
    Flip
Next
```

The ship moves 6 world units for every frame, and the camera moves with it, so the ship stays in the center of the picture. The
posts seem to slide past. The picture shows frame 60, where the ship is at x = 360 in the world, and the label reads `x 360`.

A camera is set for the drawing that follows it, and it stays set until the next `Camera` or `CameraOff`. So the usual frame
begins with `Cls`, sets the camera, draws the world, turns the camera off, and draws the screen labels.

## Zoom and angle

The zoom and the angle change the view of the whole world at once. In the next example the camera looks at the center of a grid
of lines, zoomed in by 2 and turned clockwise by 20 degrees. The lines reach beyond the screen, so only the middle part of the grid
is visible:

```basic graphics title="Zoom and turn"
' The camera looks at the center of a grid, zoomed in and turned
Screen 320, 180
Cls RGB(12, 16, 28)
Dim i As Integer
Camera 0, 0, 2, 20
For i = -5 To 5
    Line -100, i * 20, 100, i * 20, RGB(90, 120, 180)
    Line i * 20, -100, i * 20, 100, RGB(90, 120, 180)
Next
CameraOff
DrawText 8, 8, "zoom 2, turned 20 degrees", RGB(255, 255, 255)
```

A zoom below 1 shows more of the world, and a zoom above 1 shows less of it. The angle turns the world around the center of the
screen, and it does not move the camera's point. The mapping is the same for every point: a point at a distance *d* from the
camera point appears at *d* times the zoom from the center of the screen, turned by the angle.

## What the camera changes

With the camera on, these commands draw in world coordinates: `PSet`, `Line`, `Rect`, `Circle`, `Ellipse`, `Triangle`, `DrawText`,
`DrawImage` and `DrawSprite`. The zoom changes their size, and the angle turns them, so a shape drawn with the camera on takes its
position, size and direction from the world. The line width and the text size scale too: a `LineWidth` of 2 with a zoom of 3 gives
lines 6 pixels wide.

`Cls` ignores the camera, so the background is always the whole screen. [[SetAlpha]] and [[SetBlend]] keep their effect under the
camera, because they are settings of the drawing, not of the coordinates.

If the camera has a value that is not a finite number, such as a position or angle that has become infinite, the drawing commands
draw nothing until the camera changes or turns off. A program that needs the camera to stay on should keep its values within a
sensible range.

## Scrolling a long world

A world can be far larger than the screen. Drawing every object in it, in every frame, wastes time on objects that the camera cannot
see. The usual way is to work out which part of the world is visible and draw only that part. The next program has 1000 posts,
spaced 120 units apart, and the camera moves along them. Each frame draws only the seven posts that could be on the screen:

```basic graphics frames=60 title="Only the visible part of a long world"
' The world has 1000 posts; each frame draws the 7 that the camera can see
Screen 320, 120
Dim shipX As Double
Dim first As Integer
Dim post As Integer
Dim frame As Integer
For frame = 1 To 60
    shipX = frame * 30
    first = CInt(Int(shipX / 120)) - 2
    Cls RGB(16, 20, 40)
    Camera shipX, 60
    For post = first To first + 6
        If post >= 0 And post < 1000 Then Rect post * 120, 80, 8, 40, RGB(120, 90, 60)
    Next
    Circle shipX, 50, 8, RGB(255, 220, 90)
    CameraOff
    DrawText 8, 8, "post " & CInt(Int(shipX / 120)), RGB(255, 255, 255)
    Flip
Next
```

The first post to draw is found by dividing the ship's position by the spacing and stepping back two posts, so that the first posts
on the left are drawn as well. The test `post >= 0 And post < 1000` keeps the loop inside the world. The picture shows frame 60, with
the ship at x = 1800, which is post 15.

> [!TIP]
> Draw the world with the camera on and the labels with the camera off. A label that is drawn while the camera is on moves with the
> world and changes its size with the zoom.

## Common mistakes

### A zoom of zero

A zoom must be greater than zero. A zoom of 0 would show no world at all, so the call raises runtime error 5 at the `Camera` line:

```basic runtime-error=5 title="A zoom of zero"
' Mistake: the zoom must be greater than zero
Camera 0, 0, 0
```

Use a zoom of 1 for normal size, or a positive value such as 0.5 or 2 to change the view.

### A label that moves with the world

A label that is drawn while the camera is on is a part of the world. It moves when the camera moves, and it is scaled by the zoom.
The fix is to put the label after `CameraOff`, as the examples in this chapter and in [[text-graphics]] do. Labels that belong to
the screen, such as a score, are always drawn with the camera off.

## Summary

- `Camera x, y [, zoom] [, angle]` shows the world point (*x*, *y*) at the center of the screen. The zoom defaults to 1 and the angle to 0 degrees.
- The zoom must be a finite number above 0. Any other zoom raises runtime error 5.
- `CameraOff` returns to screen pixels. A `Screen` call keeps the camera, and `Cls` ignores it.
- `PSet`, the shapes, `DrawText`, `DrawImage` and `DrawSprite` follow the camera. Line widths and text sizes scale with the zoom.
- Draw labels that belong to the screen after `CameraOff`.
- A scrolling world draws only the part that is visible, which keeps large worlds fast.

## Exercises

1. Change the scrolling world so that the ship also moves up and down, with its world height given by `80 + 20 * Sin(frame / 5)`, and let the camera follow that height.
2. Calculate, in a run without a display, where a world point at x 500 appears on the screen when the camera is at x 300 and the zoom is 2, and print the screen x. The screen is 320 pixels wide.
3. Draw the grid of the zoom example with a zoom of 0.5, so that the whole grid is visible.
4. Turn the camera a little more in each frame, by 3 degrees, and draw the grid over 60 frames.
5. Place a ship at the center of the screen, with the camera at the world point (500, 300) and a zoom of 1. Draw a star at the world point (520, 290) with the same camera.

## Solutions

### Exercise 1

The camera follows the ship's height as well as its position, so the ship stays at the center of the picture while it bobs:

```basic graphics frames=60 title="Solution 1: a ship that bobs"
' The ship moves up and down; the camera follows it in both directions
Screen 320, 180
Dim shipX As Double
Dim shipY As Double
Dim post As Integer
Dim frame As Integer
For frame = 1 To 60
    shipX = frame * 6
    shipY = 80 + 20 * Sin(frame / 5)
    Cls RGB(16, 20, 40)
    Camera shipX, shipY
    For post = 0 To 19
        Rect post * 120, 120, 8, 60, RGB(120, 90, 60)
    Next
    Circle shipX, shipY, 8, RGB(255, 220, 90)
    CameraOff
    Flip
Next
```

### Exercise 2

The screen x of a world point is the center of the screen plus the zoom times the distance from the camera point. Here the
distance is 500 minus 300, which is 200, and the zoom of 2 makes it 400 pixels, so the point is at 160 plus 400:

```basic title="Solution 2: where a world point appears"
' The screen x is the center plus the zoom times the distance from the camera
Dim worldX As Integer = 500
Dim cameraX As Integer = 300
Dim zoom As Integer = 2
Print "screen x: " & (160 + zoom * (worldX - cameraX))
```
```output
screen x: 560
```

The point lies at x = 560, which is outside a 320-pixel screen, so it is not visible.

### Exercise 3

A zoom of 0.5 halves the size of everything in the world. The lines of the grid now reach only 50 pixels from the center, so the
whole grid fits on the screen:

```basic graphics title="Solution 3: the grid at half zoom"
' The grid of the zoom example, zoomed out to half size
Screen 320, 180
Cls RGB(12, 16, 28)
Dim i As Integer
Camera 0, 0, 0.5, 20
For i = -5 To 5
    Line -100, i * 20, 100, i * 20, RGB(90, 120, 180)
    Line i * 20, -100, i * 20, 100, RGB(90, 120, 180)
Next
CameraOff
DrawText 8, 8, "zoom 0.5, turned 20 degrees", RGB(255, 255, 255)
```

### Exercise 4

The camera is set again in every frame, with an angle that grows by 3 degrees each time:

```basic graphics frames=60 title="Solution 4: a turning camera"
' The grid turns a little more in each frame
Screen 320, 180
Dim i As Integer
Dim frame As Integer
For frame = 1 To 60
    Cls RGB(12, 16, 28)
    Camera 0, 0, 1, frame * 3
    For i = -5 To 5
        Line -200, i * 20, 200, i * 20, RGB(90, 120, 180)
        Line i * 20, -200, i * 20, 200, RGB(90, 120, 180)
    Next
    CameraOff
    Flip
Next
```

The picture shows frame 60, with the grid turned by 180 degrees.

### Exercise 5

The camera point is at the center of the screen, so the ship is drawn at the center. The star lies 20 units to the right of the
camera point and 10 units above it, so it appears 20 pixels to the right of the center and 10 pixels above it:

```basic graphics title="Solution 5: a ship and a star in the world"
' The ship sits at the camera point; the star is 20 right and 10 up from it
Screen 320, 180
Cls RGB(12, 16, 28)
Camera 500, 300
Circle 500, 300, 8, RGB(255, 220, 90)
Circle 520, 290, 3, RGB(255, 255, 255)
CameraOff
```
</content>
