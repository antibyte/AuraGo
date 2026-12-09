---
id: moving-pictures
title: Moving pictures
summary: Build a game loop that draws a frame, reads the keyboard and shows the frame with Flip, at a steady speed.
---

A picture that moves is a series of still pictures, each one shown for a short time. A program makes the series with a
loop: each pass clears the screen, draws the scene in its new state, and calls `Flip` to show the result. This loop is
called the *game loop*, and almost every game in WasBas is built around it. This chapter builds the loop step by step.
It moves a shape with a counter, then with the time that the last frame took, and then with the keyboard. Chapter 7
gave the loops, and chapter 8 gave the drawing commands that this chapter uses.

## The game loop

A *frame* is one pass of the game loop. In each frame the program does three things: it clears the screen, it draws
the scene, and it calls `Flip` to show the frame. The next example moves a yellow ball across the screen, one step
for each frame. The `Do … Loop` has no condition, so it repeats until the program stops:

```basic graphics frames=60 title="A ball that moves"
' Each pass of the loop draws one frame and shows it with Flip
Screen 320, 180
Dim x As Integer = 30
Do
    Cls RGB(16, 24, 48)
    Circle x, 90, 12, RGB(255, 200, 0)
    x += 2
    Flip
Loop
```

The loop has no `Exit` and no condition, so it would run forever. This is the endless `Do … Loop` from chapter 7, and a
game uses it on purpose. The example has a `frames=60` attribute, and that tells the handbook to stop it after 60
frames. In the IDE, the same program runs until you press Stop.

Notice the order inside the loop. `Cls` comes first, so each frame starts with a clean background. The ball is drawn
at its new position after `x += 2`, and `Flip` comes last. If `Flip` stood before the drawing, the ball would appear one
frame late.

## Frames and Flip

`Flip` ends a frame. It shows what was drawn since the previous `Flip`, and then it waits for the next frame. In a
game, each `Flip` is one step of time. The number of frames a program has shown is the number of `Flip` calls it has
made, and the handbook counts frames in the same way.

The speed of the ball in the last example depends on the frame rate. The ball moves 2 pixels per frame, so on a
display that shows 30 frames per second it crosses the screen twice as slowly as on one that shows 60. The next section
fixes that with the time that the frames take.

## Speed in pixels per second: DeltaTime

`DeltaTime` returns the number of seconds that the last frame took. Multiply a speed by `DeltaTime`, and the object
moves the same distance each second, whatever the frame rate. Before the first `Flip`, `DeltaTime` is 1/60 of a second.
The handbook's runs count each frame as exactly 1/60 of a second, so the next example moves the ball 2 pixels per
frame in the handbook and 120 pixels per second in the IDE:

```basic graphics frames=60 title="Speed in pixels per second"
' The ball moves 120 pixels each second, at any frame rate
Screen 320, 180
Const SPEED = 120
Dim x As Double = 30
Do
    x += SPEED * DeltaTime
    If x > 290 Then x = 30
    Cls RGB(16, 24, 48)
    Circle x, 90, 12, RGB(255, 200, 0)
    Flip
Loop
```

The position is a `Double` here, because `SPEED * DeltaTime` is a fraction of a pixel. An `Integer` variable would
round the result to a whole number and lose the movement. The statement `If x > 290 Then x = 30` starts the ball
again at the left when it reaches the right side.

> [!TIP]
> Give every speed in your game as a number of units per second, and multiply it by `DeltaTime` in the frame where the
> object moves. Then the game keeps its pace on a slow computer and on a fast one.

## Bouncing off the walls

A ball that bounces needs a second variable for its speed. When the ball reaches a wall, the program reverses the speed
instead of stopping the ball. The next example keeps the ball between the walls at x = 20 and x = 300:

```basic graphics frames=300 title="A ball that bounces"
' The ball turns around at the walls at x = 20 and x = 300
Screen 320, 180
Dim x As Double = 40
Dim speedX As Double = 150
Do
    x += speedX * DeltaTime
    If x > 300 Or x < 20 Then speedX = -speedX
    Cls RGB(16, 24, 48)
    Circle x, 90, 12, RGB(255, 200, 0)
    Flip
Loop
```

The condition `x > 300 Or x < 20` is true when the ball is beyond either wall. `speedX = -speedX` changes the sign, so
the ball moves the other way. Chapter 6 explains why the comparisons need no parentheses here.

## Limiting the frame rate: SetFPS

`SetFPS n` limits `Flip` to `n` frames per second. The value must be from 0 to 1000. The value 0 means that the
frame rate is the rate of the display. On a real display, the next example shows each frame for at least 1/30 of a
second:

```basic graphics frames=30 title="Limiting the frame rate"
' SetFPS caps Flip at 30 frames per second on a real display
Screen 320, 180
SetFPS 30
Dim x As Integer = 20
Do
    Cls RGB(16, 24, 48)
    Circle x, 90, 12, RGB(255, 200, 0)
    x += 3
    Flip
Loop
```

The handbook's runs do not wait between frames, so `SetFPS` changes nothing in the picture that the handbook shows.

## Keys held down: KeyDown

`KeyDown(key)` returns `True` while the key is held down, and `False` as soon as the player lets it go. The key is a
number, and WasBas gives each key a constant that starts with `KEY_`. The constants used in this chapter are these:

| Constant | Key | Constant | Key |
|---|---|---|---|
| `KEY_LEFT` | left arrow | `KEY_SPACE` | space bar |
| `KEY_RIGHT` | right arrow | `KEY_A` | the A key |
| `KEY_UP` | up arrow | `KEY_D` | the D key |
| `KEY_DOWN` | down arrow | `KEY_ESCAPE` | the Esc key |

[[keys-colors]] lists every key constant. The next example moves a paddle to the left while the left arrow is held. The `hold` attribute presses the key for the
handbook's run. Each press has the form `KEY@frame+frames`: the key goes down before the frame after the given `Flip`
number, and it stays down for the given number of frames. Here the left arrow goes down before the first `Flip` and
stays down for 20 frames.

```basic graphics frames=30 hold="LEFT@0+20" title="A paddle that follows the left arrow"
' KeyDown is True while the left arrow key is held down
Screen 320, 180
Dim paddleX As Double = 160
Do
    If KeyDown(KEY_LEFT) Then paddleX -= 150 * DeltaTime
    Cls RGB(16, 24, 48)
    Rect paddleX - 30, 160, 60, 8, RGB(80, 200, 120)
    Flip
Loop
```

The left arrow is down for 20 passes of the loop, and each pass moves the paddle 2.5 pixels, so the paddle ends at
`x = 110` and the screenshot shows it 50 pixels left of its start. Holding the key longer moves it farther, and the
IDE reads the real keyboard in the same way. [[KeyHit]] is the companion function: it returns `True` once for each
press of a key, and a program uses it for actions that should happen once, such as firing a shot.

## Typed keys: InKey

`InKey` reads the keys that the player has typed. Each call returns the next typed character, or `""` when no key is
waiting. A call takes one character out of the queue, so a game that reads `InKey` once per frame handles at most one
key per frame. The handbook can put characters into that queue with the `keys` attribute of the example, which makes
the next example reproducible: the box moves ten steps to the right.

```basic graphics frames=40 keys="dddddddddd" title="Typed keys move the box"
' InKey returns one typed character per call; a and d move the box
Screen 320, 180
Dim x As Integer = 100
Dim k As String
Do
    k = InKey
    If k = "a" Then x -= 10
    If k = "d" Then x += 10
    Cls RGB(16, 24, 48)
    Rect x, 150, 40, 10, RGB(80, 200, 120)
    Flip
Loop
```

The `keys` attribute feeds the characters into the queue in the order they are written, and each `InKey` takes one of
them. The characters are case-sensitive, so `"D"` is not `"d"`. The arrow keys send two characters each: a NUL
character and a code. Use `KeyDown` for the arrow keys, and `InKey` for the letters and digits that the player types.

> [!NOTE]
> The `hold` attribute presses keys for `KeyDown` and `KeyHit`, and the `keys` attribute types characters for `InKey`.
> `KeyDown` reports a key while it is held, and `InKey` reports each character once. Choose the one that matches the
> action: holding to move, typing to choose.

## Common mistakes

### Forgetting Cls

A frame that is not cleared keeps the drawings of the frames before it, and every position that the ball has visited
stays on the screen. The next example is a mistake on purpose, so that you can see the trail:

```basic graphics frames=40 title="Without Cls the ball leaves a trail"
' Mistake: the screen is never cleared, so each frame adds to the last one
Screen 320, 180
Dim x As Integer = 30
Do
    Circle x, 90, 12, RGB(255, 200, 0)
    x += 4
    Flip
Loop
```

The fix is `Cls RGB(16, 24, 48)` as the first statement of the loop body. The program runs without an error in both
versions, so the trail is the only sign of the mistake.

### A frame rate out of range

`SetFPS` accepts values from 0 to 1000. A larger value stops the program with runtime error 5, "Illegal function
call":

```basic runtime-error=5 title="SetFPS above 1000"
' Mistake: 2000 frames per second is above the limit of 1000
Screen 320, 180
SetFPS 2000
Flip
```

The fix is a value from 0 to 1000, and 0 for the rate of the display. The list of runtime errors is in the
[[runtime-errors]] appendix.

### A misspelled key constant

A key constant that is not declared stops the compiler with an error about the name. The next program misspells
`KEY_LEFT` as `KEY_LEFTT`:

```basic error=WB2001 title="A misspelled key name"
' Mistake: KEY_LEFTT is not a key constant; the name is KEY_LEFT
Screen 320, 180
Dim paddleX As Double = 160
Do
    If KeyDown(KEY_LEFTT) Then paddleX -= 3
    Flip
Loop
```

The compiler reports [[WB2001]], "'KEY_LEFTT' is not declared". The fix is to write the name as it appears in the
table of key constants above.

## Summary

- A game loop repeats the same three steps in each frame: clear the screen, draw the scene, and call `Flip`.
- `Flip` shows the frame and waits for the next one. Each call is one frame.
- `DeltaTime` is the time the last frame took, in seconds. Multiply a speed by it to move objects at the same pace on
  any display.
- `SetFPS` caps the frame rate. The values run from 0, the display rate, to 1000.
- `KeyDown(KEY_…)` is `True` while a key is held. `KeyHit` reports each press once.
- `InKey` returns the next typed character, or `""`. The `keys` attribute of an example feeds characters to it.

The reference entries [[Flip]], [[DeltaTime]], [[SetFPS]] and [[KeyDown]] list every rule. Chapter 10 builds a game
from these parts.

## Exercises

1. Change the ball of the speed example so that it moves 200 pixels per second.
2. Change the typed-keys example so that the box stops at the right edge, at x = 280, and does not move past the
   left edge, at x = 0.
3. Make the bouncing ball bounce off the top and bottom walls as well. Use one speed for each direction.
4. Stop a moving ball after 100 frames, with a counter and `Exit Do`. Then print how many frames the loop drew.
5. Show a ball only while the space bar is held down.

## Solutions

### Exercise 1

Only the constant changes. The ball covers 200 pixels in each second:

```basic graphics frames=60 title="Solution 1: 200 pixels per second"
' The ball moves 200 pixels each second, at any frame rate
Screen 320, 180
Const SPEED = 200
Dim x As Double = 30
Do
    x += SPEED * DeltaTime
    If x > 290 Then x = 30
    Cls RGB(16, 24, 48)
    Circle x, 90, 12, RGB(255, 200, 0)
    Flip
Loop
```

### Exercise 2

The condition on each key stops the change at the edge. The example sends 20 presses of the D key, so the box
reaches its limit before the frames run out:

```basic graphics frames=40 keys="dddddddddddddddddddd" title="Solution 2: the box stops at the edge"
' a and d move the box, but never past x = 0 or x = 280
Screen 320, 180
Dim x As Integer = 100
Dim k As String
Do
    k = InKey
    If k = "a" And x > 0 Then x -= 10
    If k = "d" And x < 280 Then x += 10
    Cls RGB(16, 24, 48)
    Rect x, 150, 40, 10, RGB(80, 200, 120)
    Flip
Loop
```

### Exercise 3

The ball needs a second position and a second speed. The reversal conditions for `y` work like the ones for `x`:

```basic graphics frames=300 title="Solution 3: bouncing in two directions"
' The ball bounces off the side walls and off the floor and the ceiling
Screen 320, 180
Dim x As Double = 40
Dim y As Double = 40
Dim speedX As Double = 150
Dim speedY As Double = 100
Do
    x += speedX * DeltaTime
    y += speedY * DeltaTime
    If x > 300 Or x < 20 Then speedX = -speedX
    If y > 160 Or y < 20 Then speedY = -speedY
    Cls RGB(16, 24, 48)
    Circle x, y, 12, RGB(255, 200, 0)
    Flip
Loop
```

### Exercise 4

This program is not a graphics example, so it has no `frames` attribute. The loop ends with `Exit Do` when the counter
reaches 100. `Flip` still runs in every frame, so the 100th frame is drawn before the loop ends:

```basic title="Solution 4: stop after 100 frames"
' The loop ends with Exit Do after 100 frames; Flip runs in every frame
Dim frame As Integer
Dim x As Integer = 20
Screen 320, 180
Do
    frame += 1
    x += 2
    Cls RGB(16, 24, 48)
    Circle x, 90, 12, RGB(255, 200, 0)
    Flip
    If frame = 100 Then Exit Do
Loop
Print "frames drawn: " & frame
```
```output
frames drawn: 100
```

### Exercise 5

The circle is drawn only when `KeyDown` is `True`. The space bar goes down before frame 10 and stays down for 25
frames, so the frames from 10 on show the ball, and the final frame of the screenshot shows it too:

```basic graphics frames=30 hold="SPACE@10+25" title="Solution 5: a ball while space is held"
' The ball appears while the space bar is held down
Screen 320, 180
Do
    Cls RGB(16, 24, 48)
    If KeyDown(KEY_SPACE) Then Circle 160, 90, 12, RGB(255, 200, 0)
    Flip
Loop
```
