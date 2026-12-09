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
