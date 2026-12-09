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
