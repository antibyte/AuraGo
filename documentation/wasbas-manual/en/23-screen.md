---
id: screen
title: The graphics screen
summary: Open the graphics screen, clear it, show each frame with Flip, and keep time with DeltaTime, SetFPS and FixedStep.
---

Every picture that a WasBas program draws goes onto one *graphics screen*. This chapter explains how you open that screen and
choose its size, how you clear it, and how you show a finished picture with `Flip`. It also covers the frame counter, the time
that each frame takes, and the fixed-step loop that keeps a game at the same speed on every display. The drawing commands
themselves follow in [[drawing-commands]]. Text, images and the camera come after that, in the chapters that follow.

## The graphics screen

### Opening the screen

The graphics screen starts closed, and the text console fills the window. The first graphics command opens it. You can open
it with `Screen`, or with any drawing command that paints something, such as `Cls` with a color or `Circle`. From then on the
canvas replaces the text console in the window, and `Print` output still goes to the console panel of the IDE.

Use `Screen` to choose the size:

```syntax
Screen *width*, *height*
```

Both sides are measured in pixels, and each must be from 16 to 2048. Until a program calls `Screen`, the screen is 640 pixels
wide and 360 pixels high. `ScreenWidth()` and `ScreenHeight()` return the current size, so a program can place things
relative to the edges:

```basic graphics title="A screen of 320 by 180 pixels"
' Open a small screen and draw a frame that follows its edges
Screen 320, 180
Cls RGB(18, 22, 40)
Rect 4, 4, ScreenWidth() - 8, ScreenHeight() - 8, RGB(70, 90, 140), False
DrawText 16, 16, "ScreenWidth " & ScreenWidth(), RGB(255, 255, 255)
DrawText 16, 36, "ScreenHeight " & ScreenHeight(), RGB(255, 255, 255)
```

The window scales the picture to fit its box and keeps the proportions of the screen. The coordinates stay in screen pixels,
whatever the size of the window, so a program never has to know how large the window is on the display.

A second call to `Screen` resizes the screen and clears it to black. A side outside the range from 16 to 2048 raises runtime
error 5 ([[rt5|Illegal function call]]). The screen still opens in that case, at its current size, but the program stops at the
`Screen` line. [[Screen]] lists the rule in the reference.

> [!QBASIC]
> QBasic chooses a screen mode with a number, as in `SCREEN 12`. The default dialect has no numbered modes. `Screen` takes a
> size in pixels, and every color is a 24-bit value that `RGB` builds from three components. In QB mode, `SCREEN 12` and the
> other QBasic modes work with palette colours, as [[Screen]] describes.

> [!NOTE]
> `ScreenWidth` and `ScreenHeight` describe the graphics screen. The `Width` statement is different: it sets the number of
> columns of the text console, 40 or 80, and it has nothing to do with the graphics screen. See [[Width]].

### Clearing the screen

`Cls` with a color clears the whole graphics screen to that color. `Cls` without a color clears the text console, which a
graphics program does not show while the canvas is open. A common start for a picture is one `Cls` with a dark background color, followed by the drawing commands. Clearing is a separate
decision from drawing. The next example draws twenty dots and clears the screen only once, at the start. The dots pile up,
because nothing erases them:

```basic graphics frames=20 title="Dots without Cls"
' The screen is cleared once, so every dot stays on the screen
Screen 320, 180
Cls RGB(10, 10, 30)
Dim frame As Integer
For frame = 1 To 20
    Circle 20 + frame * 14, 90 + (frame Mod 2) * 30, 5, RGB(255, 200, 80)
    Flip
Next
```

The picture shows all twenty dots, the last one at the right edge of the screen. A `Cls` clears the screen to an opaque
color whatever the state of the camera, [[SetAlpha]] or [[SetBlend]]: it ignores all three.

## Pictures, frames and Flip

### Showing a frame with Flip

A *frame* is one picture of an animation. The program draws a frame, and `Flip` shows it. Each `Flip` also counts one frame,
and it waits until the display is ready for the next picture, so a loop with a `Flip` runs at the speed of the display. A
loop that moves something and draws it again, one step per frame, is an animation:

```basic graphics frames=40 title="One frame at a time"
' Each pass clears the screen, draws the bar at its new place and shows the frame
Screen 320, 120
Dim frame As Integer
For frame = 1 To 40
    Cls RGB(12, 16, 28)
    Rect frame * 6, 50, 40, 20, RGB(255, 170, 60)
    Flip
Next
```

The picture shows the screen after frame 40, the last one. The bar has moved 6 pixels for every frame, so it has reached x
equal to 240.

These rules govern `Flip`:

- Before the first `Flip`, the screen shows what the program has drawn, so a still picture needs no `Flip`.
- After the first `Flip`, the screen changes only at a `Flip`. Drawing commands paint the frame that nobody sees yet.
- `Flip` does not open the screen by itself. A program that only calls `Flip` never opens the graphics screen.
- A `Flip` in a run without a display, such as the checks of this handbook, shows no picture and waits for nothing.

### Time per frame: DeltaTime

Moving things by a fixed amount per frame makes them faster on a fast display. `DeltaTime()` returns the seconds that the last
frame took. Multiplying a speed in pixels per second by `DeltaTime()` gives the distance for one frame, so the object moves at
the same speed on every display. Before the first `Flip`, `DeltaTime()` returns 1/60 second.

```basic graphics frames=60 title="Moving by time"
' The bar moves 120 pixels a second, whatever the frame rate is
Screen 320, 120
Dim x As Double
Dim frame As Integer
For frame = 1 To 60
    x += 120 * DeltaTime()
    Cls RGB(12, 16, 28)
    Rect x, 50, 40, 20, RGB(120, 220, 255)
    Flip
Next
```

After 60 frames the bar is at x = 120. In a browser, `DeltaTime()` measures the real time between two `Flip` calls, and it never
returns more than 0.25 second, so a hidden browser tab does not make the next frame jump far. A run without a display, such as
the checks of this handbook, counts every frame as exactly 1/60 second, as the example shows.

`Millisecs()` returns the milliseconds since the program started. A run without a display advances it with each `Flip`, by 16 or
17 milliseconds a frame. [[time]] describes `Millisecs`, `Timer` and `Sleep` together.

### Limiting the frame rate with SetFPS

`SetFPS n` asks `Flip` to show at most *n* frames each second. `SetFPS 0` removes the limit, and the frames then come at the rate
of the display. The value must be from 0 to 1000; any other value raises runtime error 5.

```basic graphics frames=30 title="A frame rate limit"
' Ask for at most 30 frames a second, then animate a dot
SetFPS 30
Screen 200, 60
Dim frame As Integer
For frame = 1 To 30
    Cls RGB(12, 16, 28)
    Circle frame * 6, 30, 10, RGB(150, 255, 150)
    Flip
Next
```

A limit above the rate of the display has no effect, because the display never shows frames faster than it refreshes. In a run
without a display, `SetFPS` changes nothing at all.

### Fixed steps with FixedStep

Physics and game rules often need updates at a fixed rate, such as 120 updates a second, whatever the frame rate is. `FixedStep(step)`
is a function that returns `True` while enough frame time is saved up for one more update of *step* seconds, and it uses that
time up. A loop of the form `Do While FixedStep(1 / 120) ... Loop` runs as many updates as the time since the last frame allows.

Each `Flip` adds the time of the frame to an account of saved time. The account never holds more than 0.25 second, so a long pause
does not produce hundreds of updates at once. The first frame has nothing saved, so no update runs in it. An update takes the
step out of the account when the account holds at least that much, with a tolerance of one billionth of a second for rounding.

```basic graphics frames=60 title="Fixed steps"
' Updates run 120 times a second; the dot moves 2 pixels per update
Screen 320, 120
Dim x As Double
Dim updates As Integer
Dim frame As Integer
For frame = 1 To 60
    Do While FixedStep(1 / 120)
        x += 2
        updates += 1
    Loop
    Cls RGB(12, 16, 28)
    Circle x, 60, 8, RGB(255, 120, 200)
    DrawText 8, 8, "updates " & updates, RGB(255, 255, 255)
    Flip
Next
```

The first frame runs no update, and every later frame runs two, because each frame saves 1/60 second and an update needs 1/120
second. After 60 frames the count is 118, and the dot is at x = 236. On a fast display one frame may hold no update at all, and on
a slow display several. Either way the dot moves at the same speed. [[FixedStep]] lists the rules in the reference.

### Frames of an image

The word *frame* has a second meaning for images. `SetFrames` cuts an image into equal cells, which together make a
*sprite sheet*, and `DrawSprite` draws one of the cells. The cells are numbered from 0. Chapter [[images]] explains sprite
sheets with examples.

## Common mistakes

### A screen that is too small

`Screen` needs both sides from 16 to 2048. A side of 8 pixels is too small. The program stops with runtime error 5 at the
`Screen` line, and the screen keeps its previous size:

```basic runtime-error=5 title="A screen of 8 pixels"
' Mistake: 8 pixels is below the smallest screen side, which is 16
Screen 8, 8
```

Check the sizes before you call `Screen`, or choose a size from the constants of your program.

### A fixed step of zero

`FixedStep` needs a step above zero. A step of zero would never use up any time, so the loop could not end. The program stops
with runtime error 5 at the first call:

```basic runtime-error=5 title="A step of zero"
' Mistake: the step must be greater than zero
Dim updates As Integer
Do While FixedStep(0)
    updates += 1
Loop
Print updates
```

## Summary

- `Screen width, height` opens the graphics screen at a size from 16 to 2048 pixels per side. Until then, the screen is 640 by 360.
- `Cls color` clears the graphics screen to a color. Without a color, `Cls` clears the text console.
- Before the first `Flip`, the screen shows what you draw. After it, the screen changes only at a `Flip`, and each `Flip` counts one frame.
- `DeltaTime()` returns the time of the last frame, and 1/60 second before the first `Flip`. Multiply speeds by it to keep motion steady.
- `SetFPS` limits the frame rate; `SetFPS 0` removes the limit.
- `FixedStep(step)` returns `True` while enough saved time is left for one more update. Use it in a `Do While` loop for steady updates.
- `ScreenWidth()` and `ScreenHeight()` return the size of the graphics screen.

## Exercises

1. Open a screen of 400 by 200 pixels, clear it to blue, and draw a white outline 6 pixels in from each edge.
2. Move a bar from left to right and back again, 8 pixels for each frame, over 60 frames. Turn the bar around at both edges of a 320-pixel screen.
3. Move a circle 90 pixels a second, using `DeltaTime()`, over 90 frames.
4. Count the updates that `FixedStep(1 / 60)` allows in ten frames, and print the number.
5. Do the same count with `FixedStep(1 / 30)` instead.

## Solutions

### Exercise 1

Both corners of the outline are 6 pixels from the edges, so the outline is 388 pixels wide and 188 pixels high:

```basic graphics title="Solution 1: a blue screen with a border"
' A blue screen with a white outline inside its edges
Screen 400, 200
Cls RGB(20, 60, 160)
Rect 6, 6, ScreenWidth() - 12, ScreenHeight() - 12, RGB(255, 255, 255), False
```

### Exercise 2

The check for the next position comes before the move, so the bar never leaves the screen. The bar is 40 pixels wide, so its
left edge can go as far as 280:

```basic graphics frames=60 title="Solution 2: back and forth"
' The bar turns at both edges; it checks the next position first
Screen 320, 120
Dim x As Integer = 0
Dim dx As Integer = 8
Dim frame As Integer
For frame = 1 To 60
    If x + dx > 280 Or x + dx < 0 Then dx = -dx
    x += dx
    Cls RGB(12, 16, 28)
    Rect x, 50, 40, 20, RGB(255, 170, 60)
    Flip
Next
```

The bar reaches 280 at frame 35, turns around, and is at x = 80 after frame 60.

### Exercise 3

Each frame moves the circle by 90 times `DeltaTime()`, which is 1.5 pixels in a run without a display:

```basic graphics frames=90 title="Solution 3: ninety pixels a second"
' The circle moves 90 pixels a second, measured by frame time
Screen 320, 120
Dim x As Double
Dim frame As Integer
For frame = 1 To 90
    x += 90 * DeltaTime()
    Cls RGB(12, 16, 28)
    Circle x, 60, 10, RGB(255, 220, 90)
    Flip
Next
```

After 90 frames, which last 1.5 seconds, the circle is at x = 135.

### Exercise 4

The first frame has no saved time, so it runs no update. Each of the other nine frames saves 1/60 second and runs one update:

```basic title="Solution 4: updates in ten frames"
' Count the fixed steps taken during ten frames
Dim frame As Integer
Dim updates As Integer
For frame = 1 To 10
    Do While FixedStep(1 / 60)
        updates += 1
    Loop
    Flip
Next
Print "updates in 10 frames: " & updates
```
```output
updates in 10 frames: 9
```

### Exercise 5

An update needs two frames of saved time, so the updates come in frames 3, 5, 7 and 9:

```basic title="Solution 5: updates at thirty steps a second"
' Count the fixed steps at 30 updates a second during ten frames
Dim frame As Integer
Dim updates As Integer
For frame = 1 To 10
    Do While FixedStep(1 / 30)
        updates += 1
    Loop
    Flip
Next
Print "updates: " & updates
```
```output
updates: 4
```
</content>
