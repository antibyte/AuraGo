---
id: drawing
title: Drawing on the screen
summary: Open a graphics screen, choose colors with RGB, and draw points, lines, boxes and circles.
---

A picture on a screen is a grid of small dots called *pixels*. WasBas lets you set each pixel directly, but most
pictures are built from a few shapes: lines, boxes and circles. This chapter opens a graphics screen, explains how
coordinates locate a pixel, and shows the drawing commands `PSet`, `Line`, `Rect` and `Circle`. It also uses `Cls`
to clear the screen and `Flip` to show the finished picture. Chapter 7 gave the loops that repeat a drawing, and
this chapter uses them where a picture has many similar parts.

## The graphics screen

Drawing needs a graphics screen. The `Screen` statement opens one with a width and a height, both in pixels:

```syntax
Screen *width*, *height*
```

Each side must be between 16 and 2048 pixels. A width or height outside that range stops the program with a runtime
error, as the common mistakes section shows. If your program never calls `Screen`, the first drawing command opens a
screen of 640 by 360 pixels. Calling `Screen` again resizes the screen and clears it.

The examples in this chapter call `Screen 320, 180`. The next example draws the first pixels on that screen:

```basic graphics title="Pixels at the center"
' Mark the center of a 320 by 180 screen with a cross of pixels
Screen 320, 180
Cls RGB(30, 30, 60)
Dim i As Integer
For i = -20 To 20
    PSet 160 + i, 90, RGB(255, 200, 0)
    PSet 160, 90 + i, RGB(255, 200, 0)
Next
Flip
```

### Coordinates

A pixel has two coordinates, `x` and `y`. The origin, the point `0, 0`, is the top left corner. `x` grows to the right,
and `y` grows down. On a screen of 320 by 180 pixels, the first pixel is at `0, 0` and the last at `319, 179`. The cross
above is centered at `160, 90`: `160 + i` moves along the row and `90 + i` moves along the column.

Coordinates are numbers that may hold a fraction. `PSet` paints the pixel at the whole-number part of each coordinate,
so a point at `2.7, 3.9` paints the pixel at `2, 3`. Parts of a shape that lie outside the screen are not drawn, and
no error is raised.

## Colors with RGB

Every drawing command takes a color. You build a color with `RGB(red, green, blue)`, where each part is a number from 0
to 255. The function returns one whole number that holds all three parts. The next example prints four colors as
numbers:

```basic title="Colors as numbers"
' RGB mixes a color from red, green and blue values from 0 to 255
Print "red   " & RGB(255, 0, 0)
Print "green " & RGB(0, 255, 0)
Print "blue  " & RGB(0, 0, 255)
Print "white " & RGB(255, 255, 255)
```
```output
red   16711680
green 65280
blue  255
white 16777215
```

The number that `RGB` returns is written in hexadecimal as `&HRRGGBB`: the first two digits are red, the next two green,
and the last two blue. Pure red is `&HFF0000`, and that is 16711680 in decimal. You never need to type these numbers
yourself; `RGB` makes them readable in your program.

> [!NOTE]
> The `Color` statement from chapter 3 sets the colors of text, with numbers from 0 to 15. It has no effect on the
> colors that `RGB` gives to the drawing commands in this chapter.

`RGB` does not reject a value above 255. It keeps only the lowest eight bits of each value, so 256 acts like 0 and 257
acts like 1. The next example shows the effect:

```basic title="Values outside 0 to 255"
' RGB keeps only the lowest eight bits of each value, so 256 acts like 0
Print RGB(256, 0, 0)
Print RGB(255, 0, 0)
```
```output
 0
 16711680
```

> [!WARNING]
> `RGB(256, 0, 0)` does not stop the program, and it does not give the red you may expect. Check the values you pass
> to `RGB`, because the mistake gives no error message.

## Points: PSet

`PSet` paints one pixel:

```syntax
PSet *x*, *y*, *color*
```

The first example in this chapter used `PSet`. Each call changes one pixel, so a single call is hard to see on a
large screen. Shapes come from the commands below.

## Lines: Line

`Line` draws a straight line from one point to another:

```syntax
Line *x1*, *y1*, *x2*, *y2*, *color*
```

The line starts at `x1, y1` and ends at `x2, y2`. A line is one pixel wide. Chapter 24 shows how to make it thicker.
The next example draws a fan of lines from the top left corner. The counter `i` moves the end point along the bottom
edge:

```basic graphics title="A fan of lines"
' Eleven lines from the top left corner to points along the bottom edge
Screen 320, 180
Cls RGB(20, 20, 40)
Dim i As Integer
For i = 0 To 10
    Line 0, 0, i * 32, 179, RGB(255, 180, 60)
Next
Flip
```

## Boxes: Rect

`Rect` draws a rectangle from its top left corner, its width and its height:

```syntax
Rect *x*, *y*, *width*, *height*, *color* [, *filled*]
```

`filled` decides whether the box is painted in its color or only outlined. It is `True` by default, which paints a
filled box. Write `False` to draw only the outline. A width or height of 0 draws nothing, and no error is raised.

```basic graphics title="Filled and outlined boxes"
' The sixth argument decides between a filled box and an outline
Screen 320, 180
Cls RGB(20, 20, 40)
Rect 20, 40, 120, 100, RGB(70, 140, 255)
Rect 180, 40, 120, 100, RGB(255, 140, 70), False
Flip
```

The next example adds a box with a width of 0 that draws nothing. Only the first box appears:

```basic graphics title="A box with no width"
' The second box has a width of 0, so it draws nothing
Screen 320, 180
Cls RGB(20, 20, 40)
Rect 20, 40, 120, 100, RGB(70, 140, 255)
Rect 180, 40, 0, 100, RGB(255, 140, 70)
Flip
```

## Circles: Circle

`Circle` draws a circle from its center and its radius:

```syntax
Circle *x*, *y*, *radius*, *color* [, *filled*]
```

The point `x, y` is the center, not a corner. `filled` works as it does for `Rect`: `True` by default, and `False` for an
outline. A radius of 0 draws nothing. Drawn circles stack, so a later circle covers the parts of an earlier one that
it overlaps. The next example draws a target: a red disk, a white ring, another red disk and a white dot. The last
circle is an outline, which leaves the picture under it visible.

```basic graphics title="A target"
' Circles share a center; each later circle lies on top of the earlier ones
Screen 320, 180
Cls RGB(20, 20, 40)
Circle 160, 90, 80, RGB(230, 60, 60)
Circle 160, 90, 60, RGB(255, 255, 255)
Circle 160, 90, 40, RGB(230, 60, 60)
Circle 160, 90, 20, RGB(255, 255, 255)
Circle 160, 90, 84, RGB(255, 220, 90), False
Flip
```

## A picture from shapes

A house and a sun use all four commands. The sun is a circle above the house, the walls and the door are boxes, and two
lines make the roof. Each shape is one statement, and the statements follow the order in which the shapes are layered:

```basic graphics title="A house and a sun"
' Draw the sky, the sun, the house and the door in that order
Screen 320, 180
Cls RGB(135, 200, 255)
Circle 270, 40, 22, RGB(255, 220, 60)
Rect 90, 90, 140, 80, RGB(200, 150, 100)
Rect 145, 120, 30, 50, RGB(90, 60, 40)
Line 80, 90, 160, 40, RGB(120, 30, 30)
Line 160, 40, 240, 90, RGB(120, 30, 30)
Flip
```

Read the order of the statements as the order of the layers. The sky is drawn first, so every later shape lies on top of
it. A shape drawn later hides any shape it covers, and that is why the door comes after the walls.

## Showing the picture with Flip

`Flip` shows the picture that the drawing commands have made so far, and then waits for the next frame. Until a program
calls `Flip` for the first time, WasBas shows its drawings at once. After the first `Flip`, the screen changes only at
the next `Flip`. Each example in this chapter ends with `Flip`, which is the habit that the next chapter builds on.
Chapter 9 uses `Flip` in a loop, one `Flip` for each frame of an animation.

## Clearing the screen with Cls

`Cls` clears the screen. The form depends on the argument:

```syntax
Cls [*color*]
```

With a color, `Cls` fills the graphics screen with that color. Without one, it clears only the text screen, and the
pictures on the graphics screen stay. The next example shows this with a box that remains after the `Cls` without a
color:

```basic graphics title="Cls without a color"
' Cls with no color clears the text screen only, so the box stays
Screen 320, 180
Rect 20, 20, 80, 40, RGB(255, 200, 0)
Cls
Flip
```

Pictures pile up until you clear them. Each `Cls RGB(...)` at the start of a frame gives a clean background, which
chapter 9 relies on when it animates a picture.

## Common mistakes

### A screen size out of range

Each side of a `Screen` must be between 16 and 2048 pixels. A smaller size stops the program with runtime error 5,
"Illegal function call":

```basic runtime-error=5 title="A screen that is too small"
' Mistake: 10 is below the minimum of 16 pixels
Screen 10, 10
Print "never reached"
```

The fix is a size between 16 and 2048, such as `Screen 320, 180`. Runtime errors are listed in the [[runtime-errors]]
appendix.

### A missing color

`PSet`, `Line`, `Rect` and `Circle` each need a color as a required argument. `Circle` takes four required arguments,
`x`, `y`, `radius` and `color`, and one optional fifth argument, `filled`. Three arguments are therefore too few:

```basic error=WB2010 title="A Circle without a color"
' Mistake: the color argument is missing from the Circle call
Screen 320, 180
Circle 160, 90, 40
Flip
```

The compiler reports [[WB2010]], "'Circle' expects 4 to 5 argument(s) but got 3". The fix is to add the color:
`Circle 160, 90, 40, RGB(255, 255, 255)`. Add `False` after the color only when you want an outline.

### Colors above 255

Section "Colors with RGB" showed that `RGB(256, 0, 0)` is not an error. Check each value before you pass it, because a
wrong value gives a wrong color and nothing else.

## Summary

- `Screen width, height` opens a graphics screen of 16 to 2048 pixels on each side. Without it, the first drawing command
  opens a 640 by 360 screen.
- Coordinates start at the top left corner: `x` grows to the right and `y` grows down.
- `RGB(red, green, blue)` makes a color from three values from 0 to 255. The `Color` statement works only on text.
- `PSet` paints a pixel, `Line` draws a line, `Rect` draws a box from its top left corner, and `Circle` draws a circle
  around its center. Each takes a color, and `Rect` and `Circle` take an optional `filled` argument.
- `Cls color` fills the graphics screen. `Cls` without a color clears only the text.
- `Flip` shows the picture. A program that draws and then calls `Flip` shows the finished picture.

The reference entries [[Screen]], [[RGB]], [[Circle]] and [[Flip]] list every parameter and error. The commands
[[Ellipse]], [[Triangle]] and [[LineWidth]] are covered in [[drawing-commands]].

## Exercises

1. Draw a traffic light: a dark box with three circles in red, yellow and green, one above the other.
2. Draw a sky that fades from dark blue at the top to lighter blue at the bottom, with one `Line` for each row.
3. Draw a ladder of five boxes, each box wider than the one above it.
4. Print the number that `RGB(0, 128, 0)` returns.
5. Draw a smiley face: a yellow circle, two black eyes and a mouth made from one box.

## Solutions

### Exercise 1

Each light is a filled circle. The three circles share one `x`, and their `y` values step down the screen:

```basic graphics title="Solution 1: traffic light"
' A dark box holds three lights, one above the other
Screen 320, 180
Cls RGB(20, 20, 40)
Rect 130, 10, 60, 160, RGB(40, 40, 40)
Circle 160, 40, 20, RGB(230, 60, 60)
Circle 160, 90, 20, RGB(240, 200, 60)
Circle 160, 140, 20, RGB(60, 200, 90)
Flip
```

### Exercise 2

The loop counts the rows from 0 to 179. Each row gets a blue value that grows with the row, from 40 to 219:

```basic graphics title="Solution 2: a fading sky"
' One line per row; the blue part of the color grows from top to bottom
Screen 320, 180
Cls RGB(0, 0, 0)
Dim row As Integer
For row = 0 To 179
    Line 0, row, 319, row, RGB(0, 40, 40 + row)
Next
Flip
```

### Exercise 3

Each box starts 30 pixels below the one before it, and each box is 40 pixels wider than the one before it:

```basic graphics title="Solution 3: a ladder of boxes"
' Box number i is i * 40 pixels wide and starts at y = i * 30 - 10
Screen 320, 180
Cls RGB(20, 20, 40)
Dim i As Integer
For i = 1 To 5
    Rect 40, i * 30 - 10, i * 40, 20, RGB(255, 200, 0)
Next
Flip
```

### Exercise 4

The green part is 128, so the value is 128 * 256 = 32768:

```basic title="Solution 4: a color number"
' Green is the middle pair of digits, so 128 green is 128 * 256
Print "green " & RGB(0, 128, 0)
```
```output
green 32768
```

### Exercise 5

The eyes and mouth are drawn after the face, so they lie on top of it:

```basic graphics title="Solution 5: a smiley"
' The face is drawn first; the eyes and the mouth lie on top of it
Screen 320, 180
Cls RGB(60, 110, 180)
Circle 160, 90, 60, RGB(255, 220, 60)
Circle 138, 70, 7, RGB(20, 20, 20)
Circle 182, 70, 7, RGB(20, 20, 20)
Rect 125, 110, 70, 10, RGB(120, 30, 30)
Flip
```
