# WasBas Handbook — Part M7: Part III, Graphics, sound and input

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the complete content of Part III, Graphics, sound and input, in the approved style of the M4 sample (Part 0 H-18), with every example proven on the interpreter.

**Architecture:** Part 0 §20.3. Each task writes one Markdown file of the handbook, lists it in `manual.json`, builds the text outputs and screenshots without the PDF (`--no-pdf`, M4b B1), runs the manual tests and commits. The last task builds the PDF of the part (H-20). The Markdown below is byte-identical to the files the dry run built and proved; this plan was generated from them by `C:/disposable/wasbas/manual/m5plan/gen-content-plan.mjs`.

**Tech Stack:** Markdown with the handbook extensions (Part 0 §4), `node scripts/wasbas-manual/build.mjs`, Go tests in `internal/wasbas/manual`, Git Bash.

**Files:**
- `documentation/wasbas-manual/en/23-screen.md`: Chapter 23, The graphics screen
- `documentation/wasbas-manual/en/24-drawing-commands.md`: Chapter 24, Drawing commands
- `documentation/wasbas-manual/en/25-text-graphics.md`: Chapter 25, Text on the graphics screen
- `documentation/wasbas-manual/en/26-images.md`: Chapter 26, Images and sprites
- `documentation/wasbas-manual/en/27-camera.md`: Chapter 27, The camera
- `documentation/wasbas-manual/en/28-sound.md`: Chapter 28, Sound
- `documentation/wasbas-manual/en/29-input-devices.md`: Chapter 29, Keyboard, mouse, touch and gamepads
- `documentation/wasbas-manual/en/30-time.md`: Chapter 30, Time
- `documentation/wasbas-manual/en/31-complete-game.md`: Chapter 31, Writing a complete game
- `documentation/wasbas-manual/manual.json`: the part's chapter list
- `ui/wasbas-manual/**`: generated outputs (HTML fragments, JSON, screenshots, `build.json`, and in the last task the PDF)

---

## Part 0 change requests

None.

**Rules for the executor:** apply every File/Edit block with `C:/disposable/wasbas/plan-dryrun/apply-step.mjs`, never by retyping; run each command from the repo root; stop and report on any build error or failing test; commit only with `commit-paths.sh` (Part 0 §14). Other sessions commit to main in the same checkout.

### Task M7-1: Chapter 23, The graphics screen

**Files:**
- Create: `documentation/wasbas-manual/en/23-screen.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `media` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 23**

File: `documentation/wasbas-manual/en/23-screen.md`
`````markdown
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
> QBasic chooses a screen mode with a number, as in `SCREEN 12`. WasBas has no numbered modes. `Screen` takes a size in pixels,
> and every color is a 24-bit value that `RGB` builds from three components.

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
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": []},
```
New:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 23, The graphics screen" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M7-2: Chapter 24, Drawing commands

**Files:**
- Create: `documentation/wasbas-manual/en/24-drawing-commands.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `media` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 24**

File: `documentation/wasbas-manual/en/24-drawing-commands.md`
`````markdown
---
id: drawing-commands
title: Drawing commands
summary: Draw points, lines and shapes, set line widths, transparency and blend modes, and read and write pixels.
---

The drawing commands put shapes on the graphics screen, and they add nothing else. This chapter describes every one of them:
`PSet` for single points, `Line` for lines, and `Rect`, `Circle`, `Ellipse` and `Triangle` for shapes, each filled or outlined.
It also covers the settings that change how later drawing looks: `LineWidth`, `SetAlpha` and `SetBlend`. The last part of the
chapter shows the pixels of an image, which `SetPixel` and `GetPixel` read and write. Text, images and the camera have their own
chapters. [[drawing]] introduces the same commands in a gentler order, and [[screen]] explains when the picture is shown.

## Coordinates and colors

The screen has its origin in the top left corner. The x coordinate grows to the right, and the y coordinate grows downward, as
in a book. Every coordinate is measured in pixels, and it may have a fraction. A shape with fractional coordinates is drawn at
that exact position, so its edges blend into the background. `PSet` is the exception: it takes the whole pixel that contains the
point, so a point at 10.7 and 20.2 paints the pixel at 10 and 20.

A color is one `Integer`. [[RGB]] builds it from red, green and blue values from 0 to 255, and the result has the form
`&HRRGGBB`. Only the lowest 24 bits count, so the top 8 bits are ignored. There is no depth order: later drawing always paints
over earlier drawing.

The next program paints a gradient one pixel at a time. Each column has its own red and green values, and each row has its own
blue value:

```basic graphics title="A gradient of pixels"
' PSet paints one pixel at a time; the color changes across the columns and the rows
Screen 256, 64
Dim x As Integer
Dim y As Integer
For x = 0 To 255
    For y = 0 To 63
        PSet x, y, RGB(x, 255 - x, y * 4)
    Next
Next
```

`PSet x, y, color` paints one pixel of the screen. The picture of the gradient is 256 pixels wide and 64 pixels high, and the
window scales it up to fit.

## Points and lines

`Line x1, y1, x2, y2, color` draws a straight line from the first point to the second, in the current line width. `LineWidth`
sets that width in pixels. It takes a value from 0.1 to 64, and a value outside that range is moved to the nearest limit. The
width stays in force until the next `LineWidth`.

```basic graphics title="Lines of two widths"
' The upper fan has thin lines; the lower fan has thick lines
Screen 320, 180
Cls RGB(12, 16, 28)
Dim i As Integer
For i = 0 To 8
    Line 20, 40, 20 + i * 36, 10, RGB(120, 220, 255)
Next
LineWidth 6
For i = 0 To 8
    Line 20, 140, 20 + i * 36, 170, RGB(255, 170, 60)
Next
```

The line width also applies to the outlines of the shapes in the next section. An outline is centered on its edge, so half of
its width lies inside the shape and half outside. `LineWidth` is a setting of the graphics state, so it applies to every
later outline, not only to the next one. A `Cls` does not reset it.

## Rectangles, circles, ellipses and triangles

Four commands draw shapes. Each takes its position, its size, a color and an optional `filled` flag:

```syntax
Rect *x*, *y*, *width*, *height*, *color* [, *filled*]
Circle *x*, *y*, *radius*, *color* [, *filled*]
Ellipse *x*, *y*, *radiusX*, *radiusY*, *color* [, *filled*]
Triangle *x1*, *y1*, *x2*, *y2*, *x3*, *y3*, *color* [, *filled*]
```

`Rect` takes the top left corner of the box, and `Circle` and `Ellipse` take the center. `Triangle` takes its three corners.
Without the `filled` argument a shape is filled. Pass `False` to draw only its outline. The next example draws both kinds:

```basic graphics title="Filled and outlined shapes"
' The top row is filled, the middle row is outlined, the bottom row has two triangles
Screen 320, 240
Cls RGB(12, 16, 28)
Rect 20, 20, 80, 50, RGB(255, 120, 90)
Circle 150, 45, 25, RGB(120, 220, 120)
Ellipse 240, 45, 40, 22, RGB(120, 160, 255)
Rect 20, 100, 80, 50, RGB(255, 120, 90), False
Circle 150, 125, 25, RGB(120, 220, 120), False
Ellipse 240, 125, 40, 22, RGB(120, 160, 255), False
Triangle 40, 230, 100, 230, 70, 160, RGB(255, 220, 90)
Triangle 200, 230, 280, 230, 240, 160, RGB(255, 220, 90), False
```

A shape with no size draws nothing. A `Rect` with a width or a height of 0 or less is invisible. So is a `Circle` with a radius of
0 or less, and an `Ellipse` with a radius of 0 or less on either axis. The `Circle` command is the same as an `Ellipse` with equal
radii.

## Transparency with SetAlpha

`SetAlpha a` sets the *alpha* of all later drawing, where 0 is fully transparent and 1 is fully opaque. A value above 1 is
treated as 1, a value below 0 as 0, and a value that is not a number as 1. Alpha applies to shapes, points, lines, text and images.
A `Cls` ignores alpha and always paints an opaque color.

```basic graphics title="Semi-transparent circles"
' With SetAlpha 0.5 each circle is half see-through, so the overlaps blend
Screen 320, 180
Cls RGB(12, 16, 28)
SetAlpha 0.5
Circle 120, 90, 60, RGB(255, 80, 80)
Circle 170, 90, 60, RGB(80, 255, 120)
Circle 145, 130, 60, RGB(80, 140, 255)
```

The alpha stays in force for the rest of the program until the next `SetAlpha`. Set it back to 1 when the drawing that follows
must be opaque.

## Blend modes with SetBlend

`SetBlend mode` chooses how each new pixel combines with the pixel already on the screen. It takes one of three modes:

| Mode | Name | Effect |
|---|---|---|
| 0 | normal | The new pixel replaces the old one, which is the default. |
| 1 | add | The red, green and blue values of both pixels are added, and the result is capped at the maximum. |
| 2 | multiply | The values of both pixels are multiplied, so the result is always darker than either pixel. |

Any other mode raises runtime error 5, and the program stops. Add mode adds the new color to the color already on the screen,
so on a black background two overlapping circles brighten where they meet. Multiply mode needs a light background to show its
effect, because multiplying by black gives black. The next example shows both modes on one screen: it draws the add circles on
black, then a light panel, then the multiply circles over the panel.

```basic graphics title="Add and multiply"
' Left: add brightens the overlap. Right: multiply darkens it on a light panel
Screen 320, 180
Cls RGB(0, 0, 0)
SetBlend 1
Circle 70, 90, 50, RGB(200, 60, 40)
Circle 110, 90, 50, RGB(40, 120, 200)
SetBlend 0
Rect 180, 0, 140, 180, RGB(240, 230, 200)
SetBlend 2
Circle 230, 70, 40, RGB(255, 80, 80)
Circle 270, 110, 40, RGB(80, 140, 255)
SetBlend 0
```

The blend mode is set back to 0 at the end, so later drawing in the same program is normal again. Blend modes apply to images
as well as to shapes. `Cls` ignores the blend mode, as it ignores alpha.

## Pixels of the screen and of images

`PSet` paints one pixel of the screen, as the gradient above shows. There is no matching command that reads a pixel of the
screen. A program that needs the colors it has drawn must keep them in its own variables.

Images have their own pixels, and two commands work on them. `SetPixel img, x, y, color` paints one pixel of the image that
the handle *img* names, and `GetPixel(img, x, y)` returns its color. A handle is the number that `CreateImage` and `LoadImage`
return, and [[images]] explains images in full. Both commands take coordinates that count from 0 in the image's top left
corner.

Two rules apply to image pixels:

- A pixel is either opaque or transparent. A negative color in `SetPixel` makes the pixel transparent, and any other color makes
  it opaque, using only its lowest 24 bits.
- `GetPixel` returns -1 for a transparent pixel. It also returns -1 for a point outside the image, and it does not raise an
  error for that. A new image is entirely transparent until you paint it.

```basic title="Reading pixels back"
' Paint two pixels of a 4 x 4 image, then read them back
Dim img As Integer
img = CreateImage(4, 4)
SetPixel img, 0, 0, RGB(255, 0, 0)
SetPixel img, 2, 1, RGB(0, 255, 0)
SetPixel img, 3, 3, -1
Print "red: " & GetPixel(img, 0, 0)
Print "green: " & GetPixel(img, 2, 1)
Print "untouched: " & GetPixel(img, 1, 1)
Print "outside: " & GetPixel(img, 9, 9)
FreeImage img
```
```output
red: 16711680
green: 65280
untouched: -1
outside: -1
```

The pixel at (3, 3) was made transparent again, and the pixel at (1, 1) was never painted, so both report -1. The value 16711680
is `&HFF0000`, the red of `RGB(255, 0, 0)`. `FreeImage` releases the image when the program no longer needs it, and [[images]]
explains it in full.

## Common mistakes

### A point without a color

Every drawing command needs a color. `PSet` takes three arguments: the position and the color. A call with only two arguments
has the wrong number of arguments, so the checker reports [[WB2010]], "'PSet' expects 3 argument(s) but got 2":

```basic error=WB2010 title="A point without a color"
' Mistake: PSet needs a color as its third argument
PSet 10, 10
```

Add the color, as in `PSet 10, 10, RGB(255, 255, 255)`. The same rule applies to `Line`, `Rect`, `Circle`, `Ellipse` and
`Triangle`.

### A blend mode that does not exist

The blend modes are 0, 1 and 2. A mode of 3 raises runtime error 5, and the program stops at that line:

```basic runtime-error=5 title="Blend mode 3"
' Mistake: the blend modes are 0, 1 and 2; there is no mode 3
SetBlend 1
SetBlend 3
Print "not reached"
```

Look up the mode you need in the table above and use its number.

## Summary

- Coordinates count pixels from the top left corner, with y growing downward. `PSet` paints the pixel that contains a point.
- `Line` draws a line in the current width. `LineWidth` sets the width from 0.1 to 64, and it stays in force.
- `Rect`, `Circle`, `Ellipse` and `Triangle` draw filled shapes by default. Pass `False` as the last argument for an outline.
- Shapes with no size draw nothing. Outlines are centered on their edges.
- `SetAlpha` sets the transparency of later drawing, from 0 to 1. `SetBlend` chooses normal, add (1) or multiply (2).
- `SetPixel` and `GetPixel` work on the pixels of an image, not on the screen. `GetPixel` returns -1 for a transparent or outside pixel.

## Exercises

1. Draw a grid of 10 columns and 6 rows of outlined squares, each 30 pixels wide, with a light gray color.
2. Draw twenty bands across a 320-pixel screen, from dark blue at the top to dark orange at the bottom, with one filled `Rect` for each band.
3. Draw a wheel of twelve spokes around the center (160, 100), each spoke 80 pixels long and 2 pixels wide.
4. Create a 10 by 10 image, paint its diagonal red, count the red pixels with `GetPixel`, and print the count.
5. Draw five bars of different heights as filled rectangles, and draw an outline around the screen with a line width of 2.

## Solutions

### Exercise 1

The loops place the squares at a step of 30 pixels, so there is no gap between them:

```basic graphics title="Solution 1: a grid of squares"
' Ten columns and six rows of outlined squares
Screen 320, 200
Cls RGB(12, 16, 28)
Dim col As Integer
Dim row As Integer
For row = 0 To 5
    For col = 0 To 9
        Rect 20 + col * 30, 20 + row * 30, 30, 30, RGB(200, 200, 200), False
    Next
Next
```

### Exercise 2

Each band is 10 pixels high, and the color moves a little from band to band:

```basic graphics title="Solution 2: bands from blue to orange"
' Twenty filled bands, each a little redder and less blue than the one above
Screen 320, 200
Dim band As Integer
For band = 0 To 19
    Rect 0, band * 10, 320, 10, RGB(20 + band * 10, 40 + band * 5, 120 - band * 5)
Next
```

### Exercise 3

Each spoke starts at the center and ends 80 pixels away. The angle of each spoke is 0.5236 radian more than the one before,
so twelve spokes make a full turn:

```basic graphics title="Solution 3: a wheel"
' Twelve spokes around the center, each 80 pixels long
Screen 320, 200
Cls RGB(12, 16, 28)
LineWidth 2
Dim spoke As Integer
Dim angle As Double
For spoke = 0 To 11
    angle = spoke * 0.5236
    Line 160, 100, 160 + 80 * Cos(angle), 100 + 80 * Sin(angle), RGB(255, 220, 90)
Next
```

### Exercise 4

The first loop paints the diagonal, and the second loop checks every pixel with `GetPixel`:

```basic title="Solution 4: counting red pixels"
' Paint the diagonal of a 10 by 10 image and count the red pixels
Dim img As Integer
Dim x As Integer
Dim y As Integer
Dim red As Integer
img = CreateImage(10, 10)
For x = 0 To 9
    SetPixel img, x, x, RGB(255, 0, 0)
Next
For x = 0 To 9
    For y = 0 To 9
        If GetPixel(img, x, y) = RGB(255, 0, 0) Then red += 1
    Next
Next
Print "red pixels: " & red
FreeImage img
```
```output
red pixels: 10
```

### Exercise 5

Each bar is 40 pixels wide, and the outline of the screen is drawn last, so it lies over the bars at the edges:

```basic graphics title="Solution 5: five bars and a frame"
' Five filled bars with an outline around the screen
Screen 320, 200
Cls RGB(12, 16, 28)
Dim bar As Integer
For bar = 0 To 4
    Rect 30 + bar * 56, 180 - (bar + 1) * 30, 40, (bar + 1) * 30, RGB(120, 220, 255)
Next
LineWidth 2
Rect 0, 0, ScreenWidth(), ScreenHeight(), RGB(255, 255, 255), False
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen"]},
```
New:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 24, Drawing commands" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M7-3: Chapter 25, Text on the graphics screen

**Files:**
- Create: `documentation/wasbas-manual/en/25-text-graphics.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `media` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 25**

File: `documentation/wasbas-manual/en/25-text-graphics.md`
`````markdown
---
id: text-graphics
title: Text on the graphics screen
summary: Draw labels, scores and messages on the graphics screen with DrawText, and choose their size with TextSize.
---

A game needs more than shapes. It needs a score, a message and a title, and those are text. `DrawText` puts one line of text on
the graphics screen, in a color of your choice, at a position you give. `TextSize` chooses the size of the letters for the text
that follows. This chapter explains both commands, the way the camera changes text, and the errors that the two commands can
raise.

The text console of the window is a different thing. `Print` writes to the console, which a graphics program hides while the
graphics screen is open. A label that belongs in a picture is drawn with `DrawText`, and `Print` is for messages to the
programmer. [[screen]] explains when the graphics screen opens.

## Drawing a line of text

`DrawText x, y, text` draws the string *text* with its top left corner at the point *x*, *y*. The optional fourth argument is
the color, and it is white when you leave it out:

```syntax
DrawText *x*, *y*, *text* [, *color*]
```

`DrawText` draws one line. It has no notion of a cursor, and it does not wrap long text to the next line. Each call places its
text at the position it is given, so a second line needs a second call with a larger *y*. The next program draws three labels,
two of them in colors and one in the default white:

```basic graphics title="Text in the picture"
' DrawText puts one line of text at a position, in a color of your choice
Screen 320, 120
Cls RGB(12, 16, 28)
DrawText 20, 20, "SCORE 1250", RGB(255, 220, 120)
DrawText 20, 50, "LIVES 3", RGB(255, 120, 110)
DrawText 20, 80, "White by default"
```

The text argument is a `String`. A number must become text before it can be drawn, and the `&` operator does that, as in
`"SCORE " & score`. Unlike `Print`, the `&` operator does not put a space in front of a positive number, so write the space in
the text yourself, as the example does after `SCORE`. An empty string draws nothing.

The font is the generic monospace font of the browser. Its letters, and the space they take on the screen, depend on the system.
WasBas has no command that returns the width of a text, so a program that centers a label must leave some room for the difference.

## Text size

`TextSize size` sets the height of the letters in pixels, for every later `DrawText` until the next `TextSize`. It takes a size
from 6 to 128, and the default is 16. A size outside that range raises runtime error 5, and the program stops at that line.

```basic graphics title="Text sizes"
' TextSize changes the size of the next DrawText calls
Screen 320, 180
Cls RGB(12, 16, 28)
TextSize 8
DrawText 10, 10, "Size 8: the quick brown fox", RGB(255, 255, 255)
TextSize 16
DrawText 10, 40, "Size 16: the quick brown fox", RGB(255, 255, 255)
TextSize 32
DrawText 10, 80, "Size 32", RGB(255, 255, 255)
TextSize 64
DrawText 10, 108, "64", RGB(255, 255, 255)
```

The size counts pixels of the graphics screen. When the window scales the picture, the text grows and shrinks with it, like
everything else on the screen. A large title such as `TextSize 32` is usually a good choice for a heading, and a small size
such as 8 suits a footnote. The example uses a size of 64 for the largest text, with a position that keeps it inside the screen.

## Text and the camera

`DrawText` is a drawing command like any other, so the camera applies to it. Text drawn while a camera is on turns and scales with
the world. A `TextSize` of 16 under a camera with a zoom of 2 gives letters that are 32 pixels high. Line widths scale in the same
way. A label that belongs on the screen, such as a score, must be drawn after `CameraOff`, as [[camera]] explains:

```basic graphics title="A label that follows the camera"
' The camera zooms the first label; the second label is drawn after CameraOff
Screen 320, 180
Cls RGB(12, 16, 28)
Camera 0, 0, 2
DrawText -40, -20, "ZOOMED", RGB(255, 220, 120)
CameraOff
DrawText 10, 150, "NOT ZOOMED", RGB(255, 255, 255)
```

The first label sits 40 units to the left of the center and 20 units above it, so the zoom of 2 puts it 80 pixels to the left of
the center and 40 pixels above it. The second label is drawn after `CameraOff`, so it sits at the position that it names.

## Text that changes every frame

A label that changes in an animation is drawn again in every frame. The program clears the screen, draws the label with the new
value, and calls `Flip`. The value of the label is always the current one, because nothing of the old label survives the `Cls`:

```basic graphics frames=60 title="A label that counts frames"
' The label is drawn again in every frame, so it counts up
Screen 240, 80
Dim frame As Integer
For frame = 1 To 60
    Cls RGB(12, 16, 28)
    DrawText 12, 12, "FRAME " & frame, RGB(255, 230, 150)
    DrawText 12, 44, "of 60", RGB(170, 200, 255)
    Flip
Next
```

The picture shows frame 60, the last one.

## Common mistakes

### A text size that is too small

The smallest size is 6 pixels. A size of 4 raises runtime error 5 at the `TextSize` line, and the `DrawText` after it never runs:

```basic runtime-error=5 title="A text size of 4"
' Mistake: the smallest text size is 6 pixels
TextSize 4
DrawText 10, 10, "tiny"
```

Pick a size from 6 to 128. If the size comes from a calculation, keep the result inside that range with `Min` and `Max`.

## Summary

- `DrawText x, y, text [, color]` draws one line of text with its top left corner at *x*, *y*. The default color is white.
- `DrawText` has no cursor and does not wrap. Each line needs its own call with its own position.
- `TextSize size` chooses the size in pixels, from 6 to 128. The default is 16, and the size stays until the next `TextSize`.
- Text under a camera turns and scales with the camera. Draw screen labels after `CameraOff`.
- The font is the browser's generic monospace font, and WasBas has no command that measures a text.
- `Print` writes to the text console, not to the graphics screen.

## Exercises

1. On a 320 by 120 screen, draw the word `WASBAS` in yellow at size 32, with its top left corner at (16, 16).
2. Draw `HIT` on every third frame and `MISS` on the others, over 30 frames.
3. Draw `BIG` at size 128 and `tiny` at size 6 on a screen of 320 by 200 pixels.
4. Use a loop to build the labels `FRAME 1`, `FRAME 2` and `FRAME 3`, and print each one with `Print`.
5. Zoom the camera by 3 on a point at the center of the world, draw the label `MAP` at that point, and draw the label `ZOOM 3`
   in the top left corner after `CameraOff`.

## Solutions

### Exercise 1

```basic graphics title="Solution 1: a title"
' A yellow title in the top left corner
Screen 320, 120
Cls RGB(12, 16, 28)
TextSize 32
DrawText 16, 16, "WASBAS", RGB(255, 220, 60)
```

### Exercise 2

A `Mod` test on the frame number chooses the word. The word is drawn in each frame, so only the last one stays visible:

```basic graphics frames=30 title="Solution 2: hit or miss"
' Every third frame shows HIT, the others show MISS
Screen 240, 80
Dim frame As Integer
For frame = 1 To 30
    Cls RGB(12, 16, 28)
    If frame Mod 3 = 0 Then
        DrawText 40, 28, "HIT", RGB(120, 255, 150)
    Else
        DrawText 40, 28, "MISS", RGB(255, 120, 110)
    End If
    Flip
Next
```

The picture shows frame 30, which is a multiple of 3, so it shows `HIT`.

### Exercise 3

The size 128 text is tall, so it starts at y = 20, and the small text sits below it:

```basic graphics title="Solution 3: the largest and the smallest text"
' The largest text size and the smallest one on the same screen
Screen 320, 200
Cls RGB(12, 16, 28)
TextSize 128
DrawText 20, 20, "BIG", RGB(255, 255, 255)
TextSize 6
DrawText 20, 180, "tiny", RGB(255, 255, 255)
```

### Exercise 4

```basic title="Solution 4: labels in a loop"
' Build the labels with & and print each one
Dim frame As Integer
For frame = 1 To 3
    Print "FRAME " & frame
Next
```
```output
FRAME 1
FRAME 2
FRAME 3
```

### Exercise 5

The center of the world is at the center of the screen. The label `MAP` is drawn under the camera, so it grows three times, and
the label `ZOOM 3` is drawn after `CameraOff`, so it keeps its size:

```basic graphics title="Solution 5: a map label and a zoom label"
' A label at the center of the world, zoomed, and a HUD label after CameraOff
Screen 320, 180
Cls RGB(12, 16, 28)
Camera 0, 0, 3
DrawText -20, -8, "MAP", RGB(255, 220, 120)
CameraOff
DrawText 8, 8, "ZOOM 3", RGB(255, 255, 255)
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands"]},
```
New:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands", "25-text-graphics"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 25, Text on the graphics screen" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M7-4: Chapter 26, Images and sprites

**Files:**
- Create: `documentation/wasbas-manual/en/26-images.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `media` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 26**

File: `documentation/wasbas-manual/en/26-images.md`
`````markdown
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
clockwise by *angle* degrees, and scales it by *scale*. The last two arguments are optional: `angle` defaults to 0, `scale`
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
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands", "25-text-graphics"]},
```
New:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands", "25-text-graphics", "26-images"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 26, Images and sprites" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M7-5: Chapter 27, The camera

**Files:**
- Create: `documentation/wasbas-manual/en/27-camera.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `media` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 27**

File: `documentation/wasbas-manual/en/27-camera.md`
`````markdown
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
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands", "25-text-graphics", "26-images"]},
```
New:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands", "25-text-graphics", "26-images", "27-camera"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 27, The camera" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M7-6: Chapter 28, Sound

**Files:**
- Create: `documentation/wasbas-manual/en/28-sound.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `media` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 28**

File: `documentation/wasbas-manual/en/28-sound.md`
`````markdown
---
id: sound
title: Sound
summary: Queue tones with Beep and Sound, load sound effects from the project, and play, stop and free them.
---

A program that only shows pictures feels silent. A beep when a ball hits a wall, a rising tone when the player scores and a short
effect when the game ends tell the player what happened before the player reads the screen. WasBas gives you two ways to make
sound. *Tones* are made by the program itself: `Beep` and `Sound` play a note of a given pitch for a given time. *Sound effects*
are sound files that the project keeps in its assets folder. You load one with `LoadSound`, play it with `PlaySound`, and free it
when the program no longer needs it. This chapter describes every sound command, its limits and its runtime errors.

Sound does not change the picture, so the examples here show their effect in two ways. Some draw while they play, and some print
the number of tones they queue. The handbook runs its examples without a speaker, and it has no sound files of its own, so the
examples that load a file are shown without a run.

## Tones with Beep and Sound

The simplest sound is a tone, a note with one pitch that lasts for a time. `Sound` plays a tone of any pitch in the audible
range, and `Beep` plays a standard beep:

```syntax
Sound *freq*, *ms* [, *wave*]
Beep
```

*freq* is the pitch in hertz (Hz). A tone that is not silence needs a pitch from 20 to 20000 Hz. A *freq* of 0 is a rest: the
program waits the time in *ms* without a sound. *ms* is the length of the tone in milliseconds and must be from 1 to 10000.
*wave* chooses the shape of the sound and is optional. It defaults to 0.

| Wave | Shape | Sound |
|---|---|---|
| 0 | square | hard and buzzing, the default |
| 1 | triangle | soft and hollow |
| 2 | sine | pure and smooth |
| 3 | sawtooth | bright and rough |

`Beep` takes no arguments. It queues one square tone of 800 Hz that lasts 250 milliseconds, which is the same as `Sound 800, 250`.

`Sound` and `Beep` do not wait. Each call adds its tone to a queue. The first tone starts at once, and every later tone starts when
the tone before it has ended. The program goes on with its next statement while the tones play. A program can queue a melody
in a few lines and then go on drawing:

```basic title="A short melody of tones"
' Queue five tones and a rest; the program does not wait for them
Sound 523, 120, 1
Sound 659, 120, 1
Sound 784, 120, 1
Sound 0, 60
Sound 1046, 360, 2
Print "five tones queued"
```
```output
five tones queued
```

The tones play in the order they were queued, one after another. Each program starts with an empty queue.

Tones suit a game loop well, because a queued tone does not hold up the frame. The next example turns a bouncing ball into a
small instrument. It calls `Beep` at the side walls and `Sound` at the floor and ceiling, so each kind of bounce has its own note:

```basic graphics frames=90 title="A ball that makes a sound at every wall"
' The ball bounces between the walls; side walls beep, top and bottom ring
Screen 320, 180
Dim x As Double = 60
Dim y As Double = 60
Dim dx As Double = 3
Dim dy As Double = 2
Dim frame As Integer
For frame = 1 To 90
    x += dx
    y += dy
    If x < 8 Or x > 312 Then
        dx = -dx
        Beep
    End If
    If y < 8 Or y > 172 Then
        dy = -dy
        Sound 440, 80, 2
    End If
    Cls RGB(12, 16, 28)
    Circle x, y, 8, RGB(255, 220, 90)
    Flip
Next
```

The picture shows the ball after frame 90. The sound cannot be seen in a picture, so the handbook does not compare it. In the IDE
the tones play while the ball bounces.

> [!NOTE]
> A browser can hold back sound until the user has pressed a key or clicked in the window of the program. The IDE then reports
> that the audio is blocked, and the first key press or click starts it. Your program does not need to do anything for this.

> [!WARNING]
> `Beep` and `Sound` are not the same as `PlaySound`. A tone is made from a pitch and a time, so it needs no handle and no
> `FreeSound`. A sound effect is a file that you load first, as the next sections explain.

## Sound effects from the project

A tone sounds the same every time, but a sound effect can be a recorded voice, a splash or an engine. The file of a sound
effect lives in the assets folder of the project, as a picture does for [[images]]. You load it with `LoadSound`:

```syntax
*handle* = LoadSound(*path*)
```

*path* is a string that begins with `"assets/"`, followed by the file name, as for `LoadImage`. A subfolder is allowed, as in
`"assets/effects/splash.wav"`. Each part of the path may contain only letters, digits, the underscore, the space, the period and
the hyphen. A part must start with a letter, a digit or an underscore, and it must not end with a period or a space. The whole
path can be at most 240 characters long.

`LoadSound` returns a handle, an `Integer` that names the loaded sound. Every later command for the sound takes that handle. The
first sound that a run loads gets handle 1, the next one handle 2, and so on. A handle number is never used again in the same run,
even after `FreeSound`.

`LoadSound` waits while the file is fetched from the project and decoded, and the wait ends after 30 seconds at the latest. A
file that is missing, cannot be decoded, or is longer than 120 seconds gives runtime error 53, which is [[rt53|File not found]].
A path that is not valid gives runtime error 52, which is [[rt52|Bad file name or number]]. The handbook has no sound file in its
assets folder, so the examples that load a file are not run. The example below is the call that a real project makes:

```basic no-run title="Loading and playing an effect"
' splash.wav lives in the assets folder of the project
Dim splash As Integer
splash = LoadSound("assets/splash.wav")
PlaySound splash
```

A program that uses an effect many times should load it once, at the start, and keep the handle for the rest of the run.

## Playing and stopping sound effects

`PlaySound` plays a loaded sound once. It takes the handle and three optional settings:

```syntax
PlaySound *handle* [, *volume*] [, *pan*] [, *pitch*]
```

| Argument | Default | Range | Effect |
|---|---|---|---|
| *handle* | none | a live handle | the sound to play |
| *volume* | 1 | 0 to 4 | 0 is silent, 1 is the file's own loudness, and 4 is four times as loud |
| *pan* | 0 | -1 to 1 | -1 plays only on the left, 0 in the middle and 1 only on the right |
| *pitch* | 1 | 0.25 to 4 | 1 is the file's own speed, 2 plays an octave higher and twice as fast, 0.5 an octave lower |

A setting outside its range does not stop the program. `PlaySound` limits it to the nearest value of the range, so a volume of 9
plays at 4. A *handle* that does not name a live sound is different: it raises runtime error 5 ([[rt5|Illegal function call]]).

Each `PlaySound` starts a new voice of the sound. Up to 32 voices play at the same time. When a 33rd sound starts, the oldest
voice stops to make room. A voice ends by itself when the file has played to its end.

`StopSound` stops every voice of one sound at once, and the handle stays valid. `FreeSound` stops the sound and then releases
it. The handle becomes invalid, and every later use of it raises runtime error 5. Sound effects that the program no longer needs
should be freed, for example when a level with its own sounds ends:

```basic no-run title="Stopping and freeing an effect"
' Play a loop of engine noise, stop it, then free the sound for good
Dim engine As Integer
engine = LoadSound("assets/engine.wav")
PlaySound engine, 0.8, 0, 1
Sleep 1000
StopSound engine
FreeSound engine
Print "engine freed"
```

`FreeSound` releases only the handle and its sound. It does not touch tones. `Beep` and `Sound` never need a `FreeSound`.

> [!QBASIC]
> QBasic has `SOUND freq, duration` and `BEEP`. WasBas has the same two ideas as `Sound` and `Beep`, but a tone is queued, and
> the program goes on at once. `LoadSound` and `PlaySound` have no QBasic counterpart.

## Common mistakes

### A tone outside the audible range

A tone with a pitch that is neither 0 nor between 20 and 20000 Hz is refused. The program stops with runtime error 5 at the
`Sound` line, and no tone is queued:

```basic runtime-error=5 title="A pitch too low to hear"
' Mistake: 10 Hz is below the lowest pitch of 20 Hz
Sound 10, 500
Print "not reached"
```

Use a pitch from 20 to 20000 Hz, or 0 for a rest.

### A tone with no length

The length of a tone must be from 1 to 10000 milliseconds. A length of 0 is refused, and runtime error 5 stops the program:

```basic runtime-error=5 title="A tone with no length"
' Mistake: a tone must last at least 1 millisecond
Sound 440, 0
Print "not reached"
```

### A sound file outside the assets folder

A path for `LoadSound` must begin with `"assets/"`. A file name without that folder is not a valid path, and the call raises
runtime error 52:

```basic runtime-error=52 title="A sound path outside the assets folder"
' Mistake: the path must begin with assets/
Dim bang As Integer
bang = LoadSound("bang.wav")
```

Write the path as `"assets/bang.wav"`, and keep the file in the assets folder of the project.

### A sound file that is not in the project

When the file does not exist, `LoadSound` raises runtime error 53, and the program stops at that line:

```basic runtime-error=53 title="A sound that is not in the project"
' The project has no file named bang.wav, so loading it fails
Dim bang As Integer
bang = LoadSound("assets/bang.wav")
Print "loaded " & bang
```

Check the spelling of the file name, including upper and lower case, against the file in the assets folder.

### Playing a handle that was never loaded

A handle names a sound only when `LoadSound` has returned it. The number 0 never names a sound, so `PlaySound` with a handle of 0
raises runtime error 5:

```basic runtime-error=5 title="A handle that names no sound"
' Mistake: no LoadSound has returned the handle 0
Dim effect As Integer
PlaySound effect
Print "not reached"
```

Keep the handle that `LoadSound` returns, and pass that variable to every command for the sound.

## Summary

- `Sound freq, ms [, wave]` queues a tone. The frequency is 0 (a rest) or 20 to 20000 Hz, the length 1 to 10000 ms and the wave 0 to 3.
- `Beep` queues a square tone of 800 Hz for 250 ms. Tones queue behind one another, and the program does not wait for them.
- `LoadSound("assets/name.wav")` loads a sound from the project and returns its handle. A bad path gives runtime error 52, and a missing file gives 53.
- `PlaySound handle [, volume] [, pan] [, pitch]` plays a sound once. Volume is 0 to 4, pan -1 to 1 and pitch 0.25 to 4, and values outside a range are limited to it.
- Up to 32 voices of sound play at the same time. A 33rd sound stops the oldest voice.
- `StopSound handle` stops every voice of a sound and keeps the handle. `FreeSound handle` stops the sound and makes the handle invalid.
- A handle that names no live sound raises runtime error 5.

## Exercises

1. Queue the notes of a C major scale, 262, 294, 330, 349, 392, 440, 494 and 523 Hz, 150 milliseconds each, with `For Each`. Print how many notes you queued.
2. Make a bar slide from left to right across a 320-pixel screen and back. Queue a `Sound 330, 50` each time the bar turns at a side.
3. Queue ten alternating tones of 300 and 600 Hz, 100 milliseconds each, with wave 3, to make an alarm. Print "alarm queued" at the end.
4. Write a program that plays a tone with a pitch of 20000 Hz and a second tone with a pitch of 20001 Hz. Which tone raises runtime error 5, and why?

## Solutions

### Exercise 1

`For Each` visits the notes of the array in order, and the count is the number of elements:

```basic title="Solution 1: a scale of tones"
' Queue a C major scale, one note after another
Dim notes() As Double = {262, 294, 330, 349, 392, 440, 494, 523}
Dim note As Double
Dim count As Integer
For Each note In notes
    Sound note, 150
    count += 1
Next
Print "queued " & count & " notes"
```
```output
queued 8 notes
```

### Exercise 2

The bar turns when its next position would pass an edge, and a tone is queued at each turn:

```basic graphics frames=120 title="Solution 2: a bar that sounds at its turns"
' The bar bounces between the sides; each turn queues a short tone
Screen 320, 120
Dim x As Integer = 0
Dim dx As Integer = 4
Dim frame As Integer
For frame = 1 To 120
    If x + dx > 280 Or x + dx < 0 Then
        dx = -dx
        Sound 330, 50
    End If
    x += dx
    Cls RGB(12, 16, 28)
    Rect x, 50, 40, 20, RGB(255, 170, 60)
    Flip
Next
```

### Exercise 3

The alarm alternates the two pitches with a loop of ten passes, and the wave 3 gives it a rough sound:

```basic title="Solution 3: an alarm"
' Ten tones that alternate between two pitches
Dim i As Integer
For i = 1 To 10
    If i Mod 2 = 1 Then
        Sound 300, 100, 3
    Else
        Sound 600, 100, 3
    End If
Next
Print "alarm queued"
```
```output
alarm queued
```

### Exercise 4

The pitch 20000 Hz is the highest allowed value, so the first tone is queued. The pitch 20001 Hz is above the range, and the second
tone raises runtime error 5 at its `Sound` line. The program stops there, so the first tone plays and the second one never starts:

```basic runtime-error=5 title="Solution 4: the range of pitches"
' 20000 Hz is the highest pitch; 20001 Hz is outside the range
Sound 20000, 100
Sound 20001, 100
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands", "25-text-graphics", "26-images", "27-camera"]},
```
New:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands", "25-text-graphics", "26-images", "27-camera", "28-sound"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 28, Sound" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M7-7: Chapter 29, Keyboard, mouse, touch and gamepads

**Files:**
- Create: `documentation/wasbas-manual/en/29-input-devices.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `media` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 29**

File: `documentation/wasbas-manual/en/29-input-devices.md`
`````markdown
---
id: input-devices
title: Keyboard, mouse, touch and gamepads
summary: Read the keyboard, the mouse, the touch screen and gamepads, and tell a held key from a key press.
---

A program that only runs is not a game. The player has to steer, choose and answer, and WasBas reads that input from four kinds of
device: the keyboard, the mouse, the touch screen and gamepads. Each device has functions that you call inside your loop, and
the functions answer one question each: is this key held down now, did this key go down since I last asked, where is the pointer,
how many fingers touch the screen. This chapter describes every input function, its arguments, its results and what it returns
when the device is missing.

The most important idea comes first. Some input functions tell you the *state* of a device, and others tell you about an
*event*. A held key is a state, and a key press is an event. The next section explains the difference, and the sections after it
cover each device in turn.

The handbook runs its examples without a pointer, a touch screen or a gamepad, so the examples for those devices show the
values that a program reads when the device is missing. The keyboard examples press their keys with the `hold` attribute,
explained in the next section. Where a difference matters, the text says what you see in the IDE.

## Held and hit

A program that moves a ship has to know two things about the left arrow key. It has to know whether the key is held down right
now, so that the ship keeps moving for as long as the key stays down. It also has to know whether the key has been pressed, so
that a menu moves one item per press and not one item per frame. WasBas answers the first question with the *held* functions
and the second with the *hit* functions:

| Question | Keyboard | Mouse button | Behavior |
|---|---|---|---|
| Is it held down now? | `KeyDown` | `MouseDown` | `True` for every frame while the key or button stays down |
| Was it pressed since I last asked? | `KeyHit` | `MouseHit` | `True` once for each press, and then `False` until the next press |

A hit is cleared when you read it. Each call to `KeyHit` or `MouseHit` returns `True` once, for the key or button named in the
call, and then resets it. Another call returns `False` unless the key was pressed again in the meantime. `KeyDown` and `MouseDown`
do not clear anything.

A hit is recorded even when the key is released before your program looks at it. If the player taps Space between two frames,
`KeyHit` still returns `True` at the next frame. Several presses between two calls count as one. A key that is held down and
repeated by the keyboard does not count again while it stays down.

The handbook presses keys with the `hold` attribute of an example. Its value is a list of presses separated by spaces, and each
press has the form `KEY@frame+frames`. `KEY` is the name of a key constant without the `KEY_` prefix, such as `LEFT` or `SPACE`.
The frame says when the key goes down: 0 is before the first `Flip`, and *n* is after `Flip` number *n*. The `+frames` part says
how long the key stays down, and it defaults to 1 frame. A press has to start before the last frame of a graphics example.

The next example holds the Space key from frame 1 for two frames, and it prints both answers in each of four frames:

```basic hold="SPACE@1+2" title="Held and hit for one key"
' The Space key goes down after the first Flip and stays down for two frames
Dim frame As Integer
For frame = 1 To 4
    Flip
    Print "frame " & frame & ": held " & KeyDown(KEY_SPACE) & ", hit " & KeyHit(KEY_SPACE)
Next
```
```output
frame 1: held True, hit True
frame 2: held True, hit False
frame 3: held False, hit False
frame 4: held False, hit False
```

In frame 1 the press has just started, so the key is held and the hit is waiting. `KeyHit` returns `True` and clears the hit.
In frame 2 the key is still held, but no new press has started, so `KeyHit` returns `False`. In frame 3 the key has been
released, and nothing is held or waiting.

A press before the first `Flip` is already down when the program starts. This example prints the state before any frame
has passed, and then asks for the hit again:

```basic hold="SPACE@0+1" title="A press before the first frame"
' The Space key is already down before the first Flip
Print "before Flip: held " & KeyDown(KEY_SPACE) & ", hit " & KeyHit(KEY_SPACE)
Print "hit again: " & KeyHit(KEY_SPACE)
```
```output
before Flip: held True, hit True
hit again: False
```

A hit stays until the program reads it, even when the key has been released in the meantime. The next example presses Space
after the first `Flip`, releases it after the second, and reads both answers in the third frame:

```basic hold="SPACE@1+1" title="A hit that waits for the reader"
' The key is up again when the program looks, but the hit is still waiting
Dim frame As Integer
For frame = 1 To 3
    Flip
    If frame = 3 Then Print "held " & KeyDown(KEY_SPACE) & ", hit " & KeyHit(KEY_SPACE)
Next
```
```output
held False, hit True
```

> [!NOTE]
> The `hold` attribute presses keys for `KeyDown` and `KeyHit` in a handbook run. The `keys="…"` attribute feeds only `InKey`.
> The mouse, the touch screen and the gamepads receive no input in a handbook run, so their examples show the values of a
> missing device.

## The keyboard

### KeyDown and KeyHit

```syntax
KeyDown(*key*)
KeyHit(*key*)
```

*key* is a key code, an `Integer` that names one key. WasBas has one constant for every key on its key table, named with the
prefix `KEY_` followed by the key's name, such as `KEY_LEFT`, `KEY_SPACE` or `KEY_A`. Both functions return a `Boolean`. Use the
constants rather than numbers, so that your program reads well. The table of all 80 constants with their values is in
[[keys-colors]].

A key that the table does not name gives `False`. A number that is not a key code, such as 300, gives `False` as well.

A program that moves a ship with the arrow keys keeps the test inside the game loop. The next program holds the left arrow for
20 frames, from the start, and then the right arrow for 10 frames, from frame 20. In each pass that sees an arrow key down, the
ship moves three pixels:

```basic graphics frames=40 hold="LEFT@0+20 RIGHT@20+10" title="Moving with the arrow keys"
' The ship moves while an arrow key is held; KeyDown reads the state each frame
Screen 320, 180
Dim shipX As Double = 160
Dim frame As Integer
For frame = 1 To 40
    If KeyDown(KEY_LEFT) Then shipX -= 3
    If KeyDown(KEY_RIGHT) Then shipX += 3
    Cls RGB(12, 16, 28)
    Rect shipX - 12, 160, 24, 8, RGB(120, 220, 255)
    Flip
Next
```

The left arrow is down for the first 20 passes, so the ship moves 60 pixels to the left. The right arrow is down for the next 10
passes, so the ship moves back 30 pixels. The picture shows the ship at x = 130 after frame 40. In the IDE, the ship moves while
you hold an arrow key, and it stops as soon as you let go.

A menu needs `KeyHit`, because one press should move the choice by one item. The next program presses Down after the first
`Flip` and again after the third, and each press moves the choice once, however long the key is held:

```basic hold="DOWN@1 DOWN@3" title="A menu that moves once per press"
' Each press of Down moves the choice once, however long the key is held
Dim choice As Integer = 1
Dim frame As Integer
For frame = 1 To 4
    Flip
    If KeyHit(KEY_DOWN) Then choice += 1
Next
Print "choice " & choice
```
```output
choice 3
```

### Reading typed characters with InKey

`KeyDown` and `KeyHit` follow the physical keys, so they know about Shift and arrows but never about the letters that the player
types. `InKey` reads the typed text instead. It returns the next character of the key queue as a `String`, and it returns the
empty string `""` when no character is waiting:

```syntax
*text* = InKey
*text* = InKey$()
```

Each call takes one character out of the queue, so a loop that reads the whole queue calls `InKey` until it gets an empty string.
The queue keeps the characters in the order they were typed. When the queue holds more than 64 characters, the oldest ones are
dropped. In the IDE, the queue receives:

- every printable character that the player types, with Shift and the keyboard layout applied;
- Enter as character 13, Backspace as 8, Tab as 9 and Escape as 27;
- the arrow keys, Home, End, Page Up, Page Down, Delete and Insert as two characters: character 0 followed by a letter, as in the
  QBasic codes;
- the function keys F1 to F10 as character 0 followed by characters 59 to 68.

Keys that are pressed with Ctrl, Alt or the Windows key do not enter the queue, so the browser's own shortcuts keep working.

The handbook feeds `InKey` with the text of the `keys="…"` attribute, one character for each call. This lets a handbook run test
typed commands, and the next example shows the rule. It reads all characters of the queue and prints them with a number:

```basic keys="wasd"
' InKey returns the typed characters one at a time, then the empty string
Dim k As String
Dim n As Integer
k = InKey
Do While k <> ""
    n += 1
    Print "key " & n & ": " & k
    k = InKey
Loop
Print "queue empty after " & n & " keys"
```
```output
key 1: w
key 2: a
key 3: s
key 4: d
queue empty after 4 keys
```

> [!TIP]
> Use `KeyDown` to move a character that the player holds, and `InKey` for typed commands such as a letter that picks a menu entry or
> a space that fires. Holding a key in the browser repeats the character only after a short delay, so a character read through
> `InKey` stutters if you use it for steady movement.

> [!QBASIC]
> QBasic reads the keyboard with `INKEY$`, which returns the character or the two-character code of an extended key. WasBas has
> `InKey` for this, and its codes match the QBasic codes of the arrow and function keys. QBasic has no `KeyDown`; WasBas adds it
> for the held keys.

## The mouse

### Position

`MouseX()` and `MouseY()` return the position of the pointer in pixels of the graphics screen. The origin is the top left corner
of the screen, as for all drawing, and the values are whole numbers:

```syntax
MouseX()
MouseY()
```

The position is clamped to the screen. A value left of or above the screen gives 0, and a value right of or below it gives the last
pixel, `ScreenWidth() - 1` or `ScreenHeight() - 1`. While the graphics screen is not open, the browser returns 0 for both.

The pointer position is measured on the screen, not in the world of a camera. With the camera on, the program converts the position
itself. The next example draws a small dot at the place under the pointer. It sets a camera with zoom 2 on the world point
(500, 300), converts the pointer position into world coordinates, and draws the dot with the camera on:

```basic graphics frames=1 title="A dot under the pointer, with the camera on"
' Convert the pointer position into world coordinates, then draw a dot there
Screen 320, 180
Const Zoom = 2
Dim worldX As Double
Dim worldY As Double
Camera 500, 300, Zoom
worldX = 500 + (MouseX() - ScreenWidth() \ 2) / Zoom
worldY = 300 + (MouseY() - ScreenHeight() \ 2) / Zoom
Cls RGB(12, 16, 28)
Circle worldX, worldY, 4, RGB(255, 220, 90)
CameraOff
```

The formula works for a camera without an angle. A point at a distance *d* from the camera point appears at *d* times the zoom from
the center of the screen, so the program divides the distance on the screen by the zoom to get back to the world. A camera with an
angle turns the offset back before it divides, which this example does not do. The handbook's pointer is at (0, 0), so the dot
appears at the top left corner of the screen. In the IDE the dot follows the pointer.

### Buttons

`MouseDown(*button*)` returns `True` while a mouse button is held down. `MouseHit(*button*)` returns `True` once for each press of
the button since the last `MouseHit` for it. Both use the same numbers for the buttons:

| Button | Number |
|---|---|
| left | 1 |
| right | 2 |
| middle | 3 |

A button number outside 1 to 3 gives `False`. A touch on a touch screen counts as a press of the left button, as the next section
explains.

```basic title="Reading the mouse buttons"
' Without a pointer no button is held and no press is waiting
Print "left held: " & MouseDown(1)
Print "left hit: " & MouseHit(1)
```
```output
left held: False
left hit: False
```

### The wheel

`MouseZ()` returns the sum of the wheel steps since the program started. A step down adds 1, and a step up subtracts 1. The value
never resets, so the program keeps the last value it read and compares it with the next one to find the steps of a frame:

```basic title="The wheel total"
' The wheel total stays at zero when the mouse wheel is not used
Print "wheel total " & MouseZ()
```
```output
wheel total 0
```

## Touch

On a touch screen each finger is a *touch*. `TouchCount()` returns the number of fingers on the screen, and `TouchX(i)` and
`TouchY(i)` return the position of touch number *i*, where *i* runs from 1 to `TouchCount()`:

```syntax
TouchCount()
TouchX(*i*)
TouchY(*i*)
```

The touches are numbered in the order in which they started, so touch 1 is the finger that touched the screen first. The
positions are in pixels of the graphics screen, as for the mouse. A value of *i* outside 1 to `TouchCount()` gives 0.

The first touch also acts as the mouse. It moves the pointer, so `MouseX()` and `MouseY()` follow it, and it holds the left button,
so `MouseDown(1)` is `True` while the finger stays on the screen. A program that uses both devices therefore sees one touch twice,
which is what most games want.

```basic title="Touches and the first finger"
' With no touch on the screen, there is no position to read
If TouchCount() = 0 Then
    Print "no touch"
Else
    Print "first touch at " & TouchX(1) & ", " & TouchY(1)
End If
```
```output
no touch
```

## Gamepads

A gamepad has buttons and sticks, and WasBas can read up to four of them, which are the *pads* 1 to 4. `JoyCount()` returns the
number of gamepads that are connected:

```syntax
JoyCount()
JoyDown(*button* [, *pad*])
JoyAxis(*axis* [, *pad*])
```

`JoyDown` returns `True` while a button is held. *button* is a number from 0 to 16, the buttons of a standard gamepad in the order
of the browser's gamepad mapping. *pad* is the pad number from 1 to 4 and defaults to 1. A button number outside 0 to 16 gives
`False`, and a pad that is not connected gives `False`.

`JoyAxis` returns the position of an analog stick or trigger as a `Double` from -1 to 1. *axis* is a number from 0 to 3, and *pad*
works as for `JoyDown`. A value whose size is less than 0.15 is read as 0, so a stick resting in its middle gives 0 and not a small
drift. An axis number outside 0 to 3 gives 0.

```basic title="Gamepads when none is connected"
' Without a gamepad the count is 0 and every reading is zero or False
Print "gamepads: " & JoyCount()
Print "pad 1 button 0 held: " & JoyDown(0)
Print "pad 1 stick x: " & JoyAxis(0)
```
```output
gamepads: 0
pad 1 button 0 held: False
pad 1 stick x: 0
```

A game that needs a gamepad should check `JoyCount()` first, and show a message when it is 0. The keyboard usually stays available as
a second way to play.

## Without a device

A program can run on a machine that has no mouse, touch screen or gamepad, and it must not fail there. The input functions give a
fixed value when their device is missing:

| Function | Without the device |
|---|---|
| `KeyDown`, `KeyHit` | `False` while no key is pressed |
| `MouseX`, `MouseY` | 0 |
| `MouseZ` | 0 |
| `MouseDown`, `MouseHit` | `False` |
| `TouchCount` | 0 |
| `TouchX`, `TouchY` | 0 |
| `JoyCount` | 0 |
| `JoyDown` | `False` |
| `JoyAxis` | 0 |
| `InKey` | `""` when the queue is empty |

The handbook's runs have no pointer, no touch and no gamepad, so each of them reads these fixed values. The examples above show
them. In the IDE, the same program reads the real devices, and a device that is connected later is seen from then on.

## Common mistakes

### An input function without its argument

`KeyDown` needs the key code it tests. A call with no argument has the wrong number of arguments, and the checker reports
[[WB2010]], "'KeyDown' expects 1 argument(s) but got 0":

```basic error=WB2010 title="KeyDown without a key"
' Mistake: KeyDown needs the key to test
If KeyDown() Then Print "pressed"
```

Name the key, as in `KeyDown(KEY_SPACE)`.

### Expecting KeyHit to stay True

`KeyHit` is `True` once for each press, not for as long as the key stays down. A program that moves a ship with `KeyHit` moves it
once per press, and it stops when the player holds the key:

```basic hold="LEFT@0+5" title="KeyHit for steady movement"
' Mistake: KeyHit is True only once per press, so the ship moves once
Dim shipX As Integer = 100
Dim frame As Integer
For frame = 1 To 5
    Flip
    If KeyHit(KEY_LEFT) Then shipX -= 2
Next
Print "ship at x " & shipX
```
```output
ship at x 98
```

The left arrow is held for five frames, but the program moves the ship only once, so it prints 98. With `KeyDown` in
the same loop, the ship would move in each of the five frames.

Use `KeyDown` for movement that continues while the key is held, and keep `KeyHit` for the actions that should happen once.

## Summary

- A held key or button is a state, read with `KeyDown` and `MouseDown`. A press is an event, read with `KeyHit` and `MouseHit`, and
  each call clears the hit that it returns.
- `KEY_` constants name the keys. `KeyDown(KEY_LEFT)` is `True` while the left arrow key is held.
- `InKey` returns the typed characters one at a time, and `""` when none is waiting. The handbook feeds it with `keys="…"`.
- A handbook example presses keys for `KeyDown` and `KeyHit` with `hold="KEY@frame+frames"`. Presses are separated by spaces.
- `MouseX()` and `MouseY()` return the pointer position in screen pixels, clamped to the screen. With a camera, the program converts the position.
- `MouseDown(1)`, `MouseDown(2)` and `MouseDown(3)` read the left, right and middle buttons. `MouseZ()` is the running wheel total.
- `TouchCount()`, `TouchX(i)` and `TouchY(i)` read the fingers on the screen. The first touch also acts as the left mouse button.
- `JoyCount()`, `JoyDown(button, pad)` and `JoyAxis(axis, pad)` read up to four gamepads. An axis smaller than 0.15 reads as 0.
- Without a device the functions return 0 or `False`, and the program keeps running.

## Exercises

1. Print the key codes of `KEY_ENTER`, `KEY_ESCAPE`, `KEY_UP` and `KEY_DOWN`, one line each, in the form `UP = 200`.
2. Read the typed text "banana" with `InKey` and print how many letters "a" the player typed.
3. Draw a crosshair on a 320 by 180 screen: a horizontal line and a vertical line that cross at the pointer position.
4. Print "gamepad ready" when `JoyCount()` is greater than 0, and "no gamepad" otherwise.
5. Count the presses of the Space key over three frames with `KeyHit`, and print the count.

## Solutions

### Exercise 1

Each constant is printed with its name and its value:

```basic title="Solution 1: key codes"
' The codes of four keys from the key table
Print "ENTER = " & KEY_ENTER
Print "ESCAPE = " & KEY_ESCAPE
Print "UP = " & KEY_UP
Print "DOWN = " & KEY_DOWN
```
```output
ENTER = 28
ESCAPE = 1
UP = 200
DOWN = 208
```

### Exercise 2

The loop reads the queue until it is empty and counts each "a":

```basic keys="banana" title="Solution 2: counting a letter"
' Count the letters a in the typed text
Dim k As String
Dim count As Integer
k = InKey
Do While k <> ""
    If k = "a" Then count += 1
    k = InKey
Loop
Print "letters a: " & count
```
```output
letters a: 3
```

### Exercise 3

The two lines are drawn across the whole screen, at the pointer position. In the handbook the pointer is at (0, 0), so the lines
meet in the top left corner:

```basic graphics frames=1 title="Solution 3: a crosshair"
' A horizontal and a vertical line that cross at the pointer
Screen 320, 180
Cls RGB(12, 16, 28)
Line 0, MouseY(), ScreenWidth(), MouseY(), RGB(255, 255, 255)
Line MouseX(), 0, MouseX(), ScreenHeight(), RGB(255, 255, 255)
```

### Exercise 4

With no gamepad, `JoyCount()` is 0, so the second message is printed:

```basic title="Solution 4: a gamepad check"
' Report whether a gamepad is connected
If JoyCount() > 0 Then
    Print "gamepad ready"
Else
    Print "no gamepad"
End If
```
```output
no gamepad
```

### Exercise 5

`KeyHit` is called once in each frame. The Space key is pressed after the first `Flip` and again after the third, so the
program counts two presses:

```basic hold="SPACE@1 SPACE@3" title="Solution 5: presses of Space"
' Count the presses of Space in three frames
Dim frame As Integer
Dim presses As Integer
For frame = 1 To 3
    Flip
    If KeyHit(KEY_SPACE) Then presses += 1
Next
Print "presses " & presses
```
```output
presses 2
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands", "25-text-graphics", "26-images", "27-camera", "28-sound"]},
```
New:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands", "25-text-graphics", "26-images", "27-camera", "28-sound", "29-input-devices"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 29, Keyboard, mouse, touch and gamepads" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M7-8: Chapter 30, Time

**Files:**
- Create: `documentation/wasbas-manual/en/30-time.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `media` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 30**

File: `documentation/wasbas-manual/en/30-time.md`
`````markdown
---
id: time
title: Time
summary: Read the clock with Timer and Millisecs, pause with Sleep, measure the frame time with DeltaTime, and move things at the same speed on every display.
---

A game lives in time. A ball should cross the screen in the same number of seconds on a fast computer and on a slow one, a timer
should count down in real seconds, and a program should pause for a moment without freezing the picture. WasBas gives you four
tools for this. `Timer` and `Millisecs` read the clock, `Sleep` pauses the program, and `DeltaTime` tells you how long the last
frame took. Together they let you write movement that depends on time and not on the speed of the display.

The clock of a running program has two faces, and this chapter explains both. In the IDE, `Timer` shows the time of day and
`Millisecs` counts from the start of the program, both in real time. In the handbook, and in any run without a display, the clock
is a *virtual clock*. It starts at 0, it moves only when the program calls `Sleep` or `Flip`, and it gives the same numbers on every
run. The examples here print only values that are the same in both: a difference rounded to a whole unit, or a count.

## Timer and Millisecs

`Timer()` returns the time of day as a `Double`, in seconds. In the IDE it counts from midnight in local time, with the
milliseconds as the fraction. `Millisecs()` returns an `Integer`, the milliseconds since the program started. In the IDE both
follow the real clock:

```syntax
Timer()
Millisecs()
```

Use `Millisecs` to measure how long something takes. Use `Timer` when you need the time of day, such as a clock on the screen.
`Millisecs` does not jump at midnight, and `Timer` does. `Millisecs` is an `Integer`, so it wraps around to a negative number after
about 24.8 days, and a program that runs longer than that should measure differences of the values, not their size.

In a run without a display, the virtual clock starts at 0 in the handbook. `Timer` then returns 0 at the start, and `Millisecs`
returns 0 too. The clock moves in two ways only. `Sleep` adds its time, and every `Flip` adds the time of one frame, which is 16
or 17 milliseconds. Sixty `Flip` calls add exactly 1000 milliseconds, so the virtual clock keeps step with a real second.

The next example measures a pause. It reads `Timer` before and after a `Sleep` of 1500 milliseconds, and it prints the difference in
tenths of a second. The rounding makes the answer the same in the handbook, where the pause lasts exactly 1.5 seconds, and in the
IDE, where it lasts a little more:

```basic title="Measuring a pause with Timer"
' Measure a pause of 1500 milliseconds in tenths of a second
Dim start As Double
start = Timer()
Sleep 1500
Print "tenths of a second: " & CInt((Timer() - start) * 10)
```
```output
tenths of a second: 15
```

The next example measures a frame count with `Millisecs`. Sixty frames take a real second, and the program prints the answer
rounded to whole seconds:

```basic title="Timing sixty frames with Millisecs"
' Sixty frames of the virtual clock add up to exactly one second
Dim startMs As Integer
Dim frame As Integer
startMs = Millisecs()
For frame = 1 To 60
    Flip
Next
Print "60 frames took about " & CInt((Millisecs() - startMs) / 1000) & " second"
```
```output
60 frames took about 1 second
```

## Waiting with Sleep

`Sleep` pauses the program for a number of milliseconds:

```syntax
Sleep [*ms*]
```

*ms* is an `Integer`. In the IDE, `Sleep 500` waits half a second. The rest of the browser keeps running while the program waits, so
the window stays responsive. A `Sleep` with a shorter wait than 200 milliseconds does not change the status line of the IDE, so a
short pause in an animation does not flood the status with changes.

`Sleep` without a number, or with a negative number, does not wait for a time. In the IDE it waits for a key press, and the key
press is not used up: the program can read that key afterwards with `InKey`. In a run without a display, a `Sleep` with no number
or a negative one returns at once and does not advance the virtual clock, and a `Sleep` with 0 does not advance it either. The
next example pauses at a title. In the IDE it would wait for a key press at that point, and the handbook run goes on at once:

```basic title="A title that waits for a key"
' Without a number, Sleep waits for a key in the IDE; the handbook run goes on at once
Print "press any key to start"
Sleep
Print "started"
```
```output
press any key to start
started
```

> [!NOTE]
> A `Sleep` pauses the program, not the picture. In a graphics loop, the picture stays on the screen while the program sleeps, and
> nothing is drawn until the next frame. To move things at a steady pace in a game loop, use `Flip` and `DeltaTime` rather than
> `Sleep`, because `Sleep` does not follow the frames of the display.

## DeltaTime and frame time

`DeltaTime()` returns the seconds that the last frame took, as a `Double`. A frame is the time between two `Flip` calls. Before the
first `Flip`, `DeltaTime()` returns 1/60 of a second:

```syntax
DeltaTime()
```

In the IDE, `DeltaTime` is the real time between two `Flip` calls, and it never returns more than 0.25 second. That limit keeps a
hidden browser tab from making the next frame jump far. A run without a display counts every frame as exactly 1/60 second, so
`DeltaTime` is always 1/60 in the handbook. The next example prints the frame time in milliseconds, rounded to whole milliseconds,
for the first frame and for the second one:

```basic title="The frame time of the first frames"
' Before the first Flip the frame time is 1/60 second, about 17 ms
Print "first frame: " & CInt(DeltaTime() * 1000) & " ms"
Flip
Print "after one Flip: " & CInt(DeltaTime() * 1000) & " ms"
```
```output
first frame: 17 ms
after one Flip: 17 ms
```

`SetFPS` and `FixedStep` control how often frames come, and [[screen]] explains them with examples. This chapter uses only
`DeltaTime`, which tells a program how much time has passed.

## Frame-rate independent movement

Suppose a ball moves 4 pixels in every frame. On a display that shows 60 frames a second, it crosses 240 pixels in one second. On a
display that shows 30 frames a second, the same ball needs two seconds, and on a display that shows 120 frames a second it needs
half a second. The ball's speed depends on the speed of the display, and the player sees a different game on each machine.

The cure is to measure the speed in pixels per second and multiply it by `DeltaTime()` in every frame. The distance of one frame is
then the speed times the time of the frame, and the sum of the distances over one second is the speed, whatever the frame rate is.
The next program moves two bars. The first bar moves 4 pixels per frame, and the second moves 240 pixels per second with
`DeltaTime`. In the handbook both bars reach the same place after 60 frames, which is one second of virtual time:

```basic graphics frames=60 title="Per frame and per second"
' The orange bar moves 4 pixels per frame; the blue bar moves 240 pixels per second
Screen 320, 120
Dim perFrame As Integer
Dim perSecond As Double
Dim frame As Integer
For frame = 1 To 60
    perFrame += 4
    perSecond += 240 * DeltaTime()
    Cls RGB(12, 16, 28)
    Rect perFrame, 30, 30, 20, RGB(255, 170, 60)
    Rect perSecond, 70, 30, 20, RGB(120, 220, 255)
    DrawText 8, 8, "per frame: orange, per second: blue", RGB(255, 255, 255)
    Flip
Next
```

The picture shows frame 60, where both bars are at x = 240. On a display that is slower than 60 frames a second, the orange bar
falls behind, and the blue bar stays on time. On a faster display the orange bar gets ahead. Movement that depends on frames is the
reason that a game plays differently on each machine, so use `DeltaTime` for every speed of a game.

> [!TIP]
> Keep the speeds of a game in pixels per second, or in the units of the game per second. Multiply by `DeltaTime()` in the
> update of each object, and check that the values stay sensible: a speed of 240 pixels per second is 4 pixels per frame at 60
> frames a second.

## Fixed steps

Some updates need a fixed step, such as a physics rule that works best at 60 updates a second, whatever the frame rate is.
[[screen]] explains `FixedStep` in full, with its account of saved frame time. The short form of the rule is this: each `Flip`
adds the frame time to an account, `FixedStep(step)` returns `True` while the account holds enough time for one step, and each
`True` uses up one step.

The first frame has no saved time, so it runs no update. Every later frame saves 1/60 second, which is exactly one step of 1/60
second. The next example counts the updates over sixty frames. The first frame runs none, and each of the other 59 frames runs one:

```basic title="Updates at sixty steps a second"
' Count the fixed steps of 1/60 second during sixty frames
Dim frame As Integer
Dim updates As Integer
For frame = 1 To 60
    Do While FixedStep(1 / 60)
        updates += 1
    Loop
    Flip
Next
Print "updates in 60 frames: " & updates
```
```output
updates in 60 frames: 59
```

A step of 1/30 second needs two frames of saved time, so it runs about half as many updates. The account caps the saved time at
0.25 second, so a long pause produces a few updates and never hundreds of them at once.

## Common mistakes

### A speed per frame on a display that varies

A program that adds a fixed amount per frame, as the orange bar in the example above does, looks right on the handbook's clock,
where every frame is exactly 1/60 second. On a display with another frame rate it moves at the wrong speed. The program does not
stop with an error, which makes the mistake hard to notice. Multiply the speed by
`DeltaTime()` for anything that should move at a known speed.

### A frame rate limit that is too high

`SetFPS` takes a number from 0 to 1000. A larger number raises runtime error 5 ([[rt5|Illegal function call]]), and the program
stops at the `SetFPS` line:

```basic runtime-error=5 title="A frame rate above 1000"
' Mistake: SetFPS takes a number from 0 to 1000
SetFPS 2000
Print "not reached"
```

Use 0 to remove the limit, or a number such as 60 for a limit of 60 frames a second.

## Summary

- `Timer()` returns the time of day in seconds, and `Millisecs()` the milliseconds since the program started. In a run without a display, both count a virtual clock that starts at 0.
- `Sleep ms` pauses the program for *ms* milliseconds. `Sleep` alone waits for a key in the IDE, and returns at once in a run without a display.
- `DeltaTime()` returns the seconds of the last frame. It is 1/60 before the first `Flip` and in every run without a display.
- Multiply a speed in pixels per second by `DeltaTime()` to move things at the same speed on every display.
- `FixedStep(1 / 60)` runs the updates at a steady rate, and the first frame runs none.
- `SetFPS` takes 0 to 1000. A larger value raises runtime error 5.

## Exercises

1. Use `Millisecs` to measure a `Sleep 300`, and print the result rounded to the nearest 50 milliseconds.
2. Print the seconds that `Timer` gained during `Sleep 2000`, rounded to whole seconds.
3. Move a ball at 150 pixels per second with `DeltaTime` over 90 frames, and print its position as a whole number. Use a basic program and `Flip`.
4. Count the updates of `FixedStep(1 / 30)` over 60 frames, and print the number.

## Solutions

### Exercise 1

The pause is 300 milliseconds, and rounding to the nearest 50 gives 300 in the handbook and in the IDE:

```basic title="Solution 1: a measured pause"
' Measure a pause of 300 milliseconds, rounded to 50 ms
Dim startMs As Integer
startMs = Millisecs()
Sleep 300
Print "pause about " & CInt((Millisecs() - startMs) / 50) * 50 & " ms"
```
```output
pause about 300 ms
```

### Exercise 2

`Sleep 2000` lasts two seconds, so the difference of the two readings is 2:

```basic title="Solution 2: seconds of Timer"
' The difference of Timer before and after a pause of two seconds
Dim start As Double
start = Timer()
Sleep 2000
Print "seconds gained: " & CInt(Timer() - start)
```
```output
seconds gained: 2
```

### Exercise 3

Each frame moves the ball by 150 times `DeltaTime()`, which is 2.5 pixels in a run without a display. After 90 frames the ball is
at x = 225:

```basic title="Solution 3: a ball at 150 pixels a second"
' The ball moves 150 pixels per second, measured by the frame time
Dim x As Double
Dim frame As Integer
For frame = 1 To 90
    x += 150 * DeltaTime()
    Flip
Next
Print "x after 90 frames: " & CInt(x)
```
```output
x after 90 frames: 225
```

### Exercise 4

The first frame runs no update. Each step needs two frames of saved time, so the updates come in frames 3, 5, 7 and so on up to 59,
which makes 29 updates:

```basic title="Solution 4: updates at thirty steps a second"
' Count the fixed steps of 1/30 second during sixty frames
Dim frame As Integer
Dim updates As Integer
For frame = 1 To 60
    Do While FixedStep(1 / 30)
        updates += 1
    Loop
    Flip
Next
Print "updates: " & updates
```
```output
updates: 29
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands", "25-text-graphics", "26-images", "27-camera", "28-sound", "29-input-devices"]},
```
New:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands", "25-text-graphics", "26-images", "27-camera", "28-sound", "29-input-devices", "30-time"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 30, Time" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M7-9: Chapter 31, Writing a complete game

**Files:**
- Create: `documentation/wasbas-manual/en/31-complete-game.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `media` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 31**

File: `documentation/wasbas-manual/en/31-complete-game.md`
`````markdown
---
id: complete-game
title: Writing a complete game
summary: Build Star Guard step by step, a small shooting game that uses the screen, drawing, images, sound, input, time and the camera.
---

This chapter brings Part III together. You build a small game called *Star Guard*. A ship sits at the bottom of the screen and moves
left and right. A star falls from the top, and the player fires a shot upward to hit it. Each hit scores a point, and each star that
reaches the bottom costs a life. When the lives are gone, the game shows GAME OVER. The game is small on purpose, so that you can
follow every line, but it has the parts that every larger game has: a game loop, a state that decides what happens, collisions,
a score, sound, a picture that moves with the time, and a final screen.

You build the game in six steps. Each step is a complete program that runs on its own, and each one adds one idea to the one
before it. The first five steps have at most 25 lines. The sixth step is the complete game, with at most 60 lines. The examples
read the keys with `KeyDown` for movement that lasts as long as a key is held, and with `KeyHit` for a press that should count
once. The `hold="…"` attribute of each example presses the keys in the handbook's run, and the same program reacts to your keys in the IDE.

> [!TIP]
> Type the steps yourself, and run each one before you read the next. A small change in a game shows its effect at once, and that
> is the quickest way to learn how the pieces fit together.

## The game loop

Every game of this chapter has the same shape. It runs a loop with one pass per frame, and each pass does four things in order:

1. It reads the input, such as the keys that the player typed.
2. It moves everything that moves, such as the ship, the shot and the star.
3. It checks the rules, such as a hit, a miss or the end of the game.
4. It draws the whole picture, and it calls `Flip` to show it.

The drawing comes last in each pass, and it starts with a `Cls`. That `Cls` wipes out the frame before it, so every frame paints the
whole picture again. The shapes that the drawing adds are drawn after the `Cls` and before `Flip`, so the player sees the complete
frame at once. Keep the four steps in this order, and the game stays simple to change.

## Step 1: the ship

The first step draws the ship as a rectangle at the bottom of the screen. The left and right arrow keys move it by 3 pixels in
every frame in which the key is held down:

```basic graphics frames=60 hold="LEFT@0+20 RIGHT@20+10" title="Step 1: a ship that moves"
' Step 1: a ship at the bottom that moves with the arrow keys
Screen 320, 180
Dim shipX As Double = 160
Dim frame As Integer
For frame = 1 To 60
    If KeyDown(KEY_LEFT) Then shipX -= 3
    If KeyDown(KEY_RIGHT) Then shipX += 3
    Cls RGB(12, 16, 28)
    Rect shipX - 12, 160, 24, 8, RGB(120, 220, 255)
    Flip
Next
```

The `hold` attribute holds the left arrow for the first 20 frames and the right arrow for the 10 frames from frame 20. The ship
moves 60 pixels to the left, then 30 pixels back to the right, so the picture shows it at x = 130 after frame 60. In the IDE, the
ship moves for as long as you hold an arrow key.

## Step 2: a falling star

The second step adds the target. The star falls at 60 pixels a second, which is the time that `DeltaTime` measures. When it passes
the bottom edge, it starts again at the top, at a new x position. The new position comes from the frame number, so the star does
not repeat its path exactly:

```basic graphics frames=200 title="Step 2: a falling star"
' Step 2: a star falls at 60 pixels a second and starts again at the top
Screen 320, 180
Dim starX As Double = 100
Dim starY As Double
Dim frame As Integer
For frame = 1 To 200
    starY += 60 * DeltaTime()
    If starY > 180 Then
        starY = 0
        starX = (frame * 97) Mod 280 + 20
    End If
    Cls RGB(12, 16, 28)
    Circle starX, starY, 5, RGB(255, 220, 90)
    Flip
Next
```

The star takes three seconds to fall, which is 180 frames in a run without a display. The picture shows frame 200, when the star
has started again near the top after its fall.

## Step 3: a shot

The player fires with the Space key. `KeyHit` is the right test for a fire button, because one press should send one shot. A shot
starts at the height of the ship and rises at 120 pixels a second, and only one shot flies at a time. The variable `shotY` holds
the height of the shot, and a negative height means that no shot is flying. The program fires only when `shotY` is negative:

```basic graphics frames=30 hold="LEFT@0+5 SPACE@2" title="Step 3: a shot that rises"
' Step 3: Space fires one shot that rises; the arrow keys move the ship
Screen 320, 180
Dim shipX As Double = 160
Dim shotX As Double
Dim shotY As Double = -10
Dim frame As Integer
For frame = 1 To 30
    If KeyDown(KEY_LEFT) Then shipX -= 3
    If KeyDown(KEY_RIGHT) Then shipX += 3
    If KeyHit(KEY_SPACE) And shotY < 0 Then
        shotX = shipX
        shotY = 160
    End If
    If shotY >= 0 Then shotY -= 120 * DeltaTime()
    Cls RGB(12, 16, 28)
    Rect shipX - 12, 160, 24, 8, RGB(120, 220, 255)
    If shotY >= 0 Then Rect shotX - 1, shotY, 2, 8, RGB(255, 255, 255)
    Flip
Next
```

The shot keeps the x position of the ship at the moment of firing, so it flies straight up even when the ship moves on. The
Space press starts after the second `Flip`, so the shot starts in the third frame and rises 2 pixels in each of the 28 frames
after that. At the end of frame 30 it is at about y = 104. A press that comes while a shot is still flying is used up, so the
player has to press again after the shot has gone.

## Step 4: a hit scores a point

Now the shot can hit the star. The check compares the distance between the shot and the star in both directions, and a distance of
less than 10 pixels counts as a hit. In this step the shot is fired from x = 20, which is where the first star starts, so the first shot meets it. A hit adds
one to the score, sends the shot away and starts the star again at the top. The score appears in the corner of the picture:

```basic graphics frames=60 hold="SPACE@0" title="Step 4: scoring a hit"
' Step 4: a shot that hits the star scores a point and sends the star back up
Screen 320, 180
Dim starX As Double = 20
Dim starY As Double
Dim shotX As Double = 20
Dim shotY As Double = -10
Dim score As Integer
Dim frame As Integer
For frame = 1 To 60
    If KeyHit(KEY_SPACE) And shotY < 0 Then shotY = 160
    starY += 60 * DeltaTime()
    If shotY >= 0 Then shotY -= 120 * DeltaTime()
    If shotY >= 0 And Abs(shotX - starX) < 10 And Abs(shotY - starY) < 10 Then
        score += 1
        shotY = -10
        starY = 0
        starX = (score * 97) Mod 280 + 20
        Sound 880, 60, 2
    End If
    Cls RGB(12, 16, 28)
    Circle starX, starY, 5, RGB(255, 220, 90)
    If shotY >= 0 Then Rect shotX - 1, shotY, 2, 8, RGB(255, 255, 255)
    DrawText 8, 8, "score " & score, RGB(255, 255, 255)
    Flip
Next
```

The shot and the star meet at about frame 53, so the picture shows the score 1 at the end. The `Sound 880, 60, 2` line plays a short sine
tone at the hit. The condition is a single `If` with three tests joined by `And`, because the shot must be flying, and the star and
the shot must be close in both x and y.

> [!NOTE]
> The condition `shotY >= 0` comes first on purpose. A negative height means that no shot is flying, and without that test a
> star near height -10 could count as a hit by a shot that does not exist.

## Step 5: lives and the end of the game

A star that passes the bottom edge costs a life. This step has no ship and no shots, so that the rule shows on its own. The game
starts with three lives, and each landing takes one away:

```basic graphics frames=200 title="Step 5: lives"
' Step 5: a star that lands costs a life, and the lives show on the screen
Screen 320, 180
Dim starX As Double = 20
Dim starY As Double
Dim lives As Integer = 3
Dim frame As Integer
For frame = 1 To 200
    starY += 60 * DeltaTime()
    If starY > 180 Then
        lives -= 1
        starY = 0
        starX = (frame * 97) Mod 280 + 20
        Sound 150, 220, 3
    End If
    Cls RGB(12, 16, 28)
    Circle starX, starY, 5, RGB(255, 220, 90)
    DrawText 8, 8, "lives " & lives, RGB(255, 255, 255)
    Flip
Next
```

The first star lands at frame 181, so the picture shows lives 2 at frame 200. The sawtooth tone of wave 3 marks the miss, and it sounds
different from the sine tone of the hit.

## Step 6: the complete game

The last step puts the parts together into one program. The ship becomes a picture: the program paints a small triangle into an
image with `SetPixel`, and it draws the image with `DrawImage`. The movement is in *fixed steps*: `FixedStep(1 / 60)` runs the update
60 times a second, so the game plays at the same speed on every display. The arrow keys are read with `KeyDown` in each update,
the Space key with `KeyHit`, and the star and the shot move 1 and 2 pixels in each update. The camera shakes the world for a few frames after a hit, and the score and lives are drawn after `CameraOff`, so they do
not shake. The game stops when the lives reach 0, and the text GAME OVER appears.

```basic graphics frames=300 hold="SPACE@10 LEFT@20+30 RIGHT@60+30" title="Star Guard, the complete game"
' Star Guard: A and D move the ship, Space fires, and a star that lands costs a life
Screen 320, 180
Dim ship As Integer
Dim x As Integer
Dim y As Integer
ship = CreateImage(16, 8)
For x = 0 To 15
    For y = 0 To 7
        If Abs(x - 8) <= y Then SetPixel ship, x, y, RGB(120, 220, 255)
    Next
Next
Dim shipX As Double = 160
Dim starX As Double = 100
Dim starY As Double
Dim shotX As Double
Dim shotY As Double = -10
Dim score As Integer
Dim lives As Integer = 3
Dim shake As Integer
Dim frame As Integer
Dim hit As Boolean
For frame = 1 To 300
    If shake > 0 Then shake -= 1
    Do While FixedStep(1 / 60) And lives > 0
        If KeyDown(KEY_LEFT) Then shipX -= 3
        If KeyDown(KEY_RIGHT) Then shipX += 3
        If KeyHit(KEY_SPACE) And shotY < 0 Then
            shotX = shipX
            shotY = 160
        End If
        If shotY >= 0 Then shotY -= 2
        starY += 1 + score \ 4
        hit = shotY >= 0 And Abs(shotX - starX) < 10 And Abs(shotY - starY) < 10
        If hit Then
            score += 1
            shotY = -10
            shake = 8
            Sound 880, 60, 2
        End If
        If starY > 180 And Not hit Then
            lives -= 1
            Sound 150, 220, 3
        End If
        If hit Or starY > 180 Then
            starY = 0
            starX = (frame * 97) Mod 280 + 20
        End If
    Loop
    Cls RGB(12, 16, 28)
    Camera 160 + (shake Mod 2) * 4, 90
    Circle starX, starY, 5, RGB(255, 220, 90)
    DrawImage ship, shipX - 8, 160
    If shotY >= 0 Then Rect shotX - 1, shotY, 2, 8, RGB(255, 255, 255)
    CameraOff
    DrawText 8, 8, "score " & score & "  lives " & lives, RGB(255, 255, 255)
    If lives = 0 Then DrawText 120, 80, "GAME OVER", RGB(255, 120, 90)
    Flip
Next
```

Read the final program as a list of the parts. The first block paints the ship image, and the next block declares the state of
the game: the ship, the star, the shot, the score, the lives and the shake. Each pass of the frame loop first lets the shake
fade, and then runs the `Do While FixedStep(1 / 60) And lives > 0` loop. In each update the arrow keys move the ship, a Space
press starts a shot, the shot rises, the star falls, and a hit or a miss is checked. A hit or a miss sends the star back to the top. The condition `lives > 0` is the state of the game. When it is false, the rules stop, and the
picture still shows the final score. The drawing comes last, with the camera on for the world and off for the text, and `Flip` shows
the frame.

The speed of the star grows with the score: `1 + score \ 4` adds one pixel per update for every four points. The integer division
`\` keeps the speed a whole number, so the rule reads clearly.

> [!QBASIC]
> QBasic games usually check the time with `TIMER` and draw on a second screen page. WasBas uses `FixedStep` and `Flip` for the same
> jobs, and `Sound` replaces `SOUND`.

## Common mistakes

### A drawing command without its color

Each shape needs a color, and a call that leaves it out has the wrong number of arguments. The checker reports [[WB2010]], as it does
for `PSet` in [[drawing-commands]]:

```basic error=WB2010 title="A star without a color"
' Mistake: Circle needs a color after its radius
Circle 100, 0, 5
```

Add the color last, as in `Circle 100, 0, 5, RGB(255, 220, 90)`.

### A camera with zero zoom

The camera shake of the complete game moves the camera by a few pixels, and it keeps the zoom at 1. A zoom of 0 is refused, and the
program stops with runtime error 5 at the `Camera` line:

```basic runtime-error=5 title="A camera with zero zoom"
' Mistake: the zoom of a camera must be greater than zero
Camera 160, 90, 0
Print "not reached"
```

Use a zoom of 1 for the normal view, as the shake does.

### Clearing after drawing

No error shows this mistake, but the picture goes blank. A `Cls` that comes after the drawing paints over every shape, so the frame
shows only the background. Put `Cls` at the start of the drawing, as the steps above do.

## Summary

- A game loop reads the input, moves the objects, checks the rules and draws the frame before it calls `Flip`.
- A state, such as `lives > 0`, decides which rules run. When the state changes, the game changes its behavior.
- A collision is a test on the distance between two objects, and a hit adds to the score.
- Sound marks each event: `Sound` for a hit, and a different wave for a miss.
- `DeltaTime` moves objects in steps of the frame time, and `FixedStep` runs the rules at a steady rate.
- Images, the camera and `DrawText` complete the picture, and the camera stays off for the text.

## Exercises

1. Write a basic program that counts the frames until a star falls past y = 180.5, using `DeltaTime` and no graphics. Print the number of frames.
2. Write a basic program that counts the frames until three stars have landed and the game is over, with one star that lands every 181 frames. Print the count.
3. Make the ship move while an arrow key is held, with `KeyDown`. Give the example a hold of ten frames for the left arrow, and print nothing: the picture shows the ship.
4. Add a pause. Each press of the P key stops the star and shows the text PAUSED, and the next press starts it again. Test it with a press of P before the first frame.

## Solutions

### Exercise 1

The loop moves the star by 60 times `DeltaTime()` in each frame, which is exactly one pixel per frame. The threshold 180.5 lies
between the positions 180 and 181, so the star is past it after 181 frames:

```basic title="Solution 1: frames until the landing"
' Count the frames until the star falls past y = 180.5
Dim starY As Double
Dim frames As Integer
Do While starY <= 180.5
    starY += 60 * DeltaTime()
    frames += 1
    Flip
Loop
Print "landed after " & frames & " frames"
```
```output
landed after 181 frames
```

### Exercise 2

Each star lands after 181 frames, and the game ends when the third landing takes the last life. The loop counts the frames
until the lives reach 0:

```basic title="Solution 2: frames until game over"
' Each star lands after 181 frames; three landings end the game
Dim starY As Double
Dim lives As Integer = 3
Dim frames As Integer
Do While lives > 0
    starY += 60 * DeltaTime()
    If starY > 180.5 Then
        lives -= 1
        starY = 0
    End If
    frames += 1
    Flip
Loop
Print "game over after " & frames & " frames"
```
```output
game over after 543 frames
```

### Exercise 3

`KeyDown` reports a key that is held, so the ship moves in every frame for which the arrow key stays down. The left arrow is held
for ten frames here, so the ship moves 30 pixels to the left and the picture shows it at x = 130:

```basic graphics frames=60 hold="LEFT@0+10" title="Solution 3: held movement"
' The ship moves while an arrow key is held
Screen 320, 180
Dim shipX As Double = 160
Dim frame As Integer
For frame = 1 To 60
    If KeyDown(KEY_LEFT) Then shipX -= 3
    If KeyDown(KEY_RIGHT) Then shipX += 3
    Cls RGB(12, 16, 28)
    Rect shipX - 12, 160, 24, 8, RGB(120, 220, 255)
    Flip
Next
```

### Exercise 4

The variable `paused` changes with every press of P. The star moves only while the game is not paused, and the text appears while it
is. `KeyHit` reports each press once. The example presses P before the first frame, so the game starts paused: the star stays
where it started and the text shows:

```basic graphics frames=60 hold="P@0" title="Solution 4: pause"
' Each press of P toggles the pause; a paused star does not fall
Screen 320, 180
Dim starY As Double
Dim paused As Boolean
Dim frame As Integer
For frame = 1 To 60
    If KeyHit(KEY_P) Then paused = Not paused
    If Not paused Then starY += 60 * DeltaTime()
    Cls RGB(12, 16, 28)
    Circle 100, starY, 5, RGB(255, 220, 90)
    If paused Then DrawText 130, 80, "PAUSED", RGB(255, 255, 255)
    Flip
Next
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands", "25-text-graphics", "26-images", "27-camera", "28-sound", "29-input-devices", "30-time"]},
```
New:
```json
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": ["23-screen", "24-drawing-commands", "25-text-graphics", "26-images", "27-camera", "28-sound", "29-input-devices", "30-time", "31-complete-game"]},
```

- [ ] **Step 3: Run the full build (the part's PDF, H-20)**

```bash
npm run build:wasbas-manual
```
Expected: exit 0 and the lines `pdf: <N> pages, <M> bytes` and `pdf: <k> fonts embedded`; no Type 3 font for Inter (B4). `pending link` lines are expected until M9.

- [ ] **Step 4: Check freshness and run the tests**

```bash
node scripts/wasbas-manual/build.mjs --check
go test ./internal/wasbas/manual/... ./cmd/wasbas-dev -count=1
```
Expected: `wasbas-manual: up to date` and `ok` for every package.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 31, Writing a complete game and the part PDF" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`, including `wasbas-handbook.pdf`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

