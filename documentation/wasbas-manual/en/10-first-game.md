---
id: first-game
title: Your first game
summary: Build a catch-the-stars game one step at a time, from a basket on the screen to a finished game with lives and a score.
---

This chapter builds a small game called *catch the stars*. A star falls from the top of the screen, and the player
moves a basket left and right to catch it. Each caught star adds a point to the score. A star that falls past the
basket costs a life, and the game ends when the lives are used up. The game uses every idea of the first nine
chapters: the screen and the drawing commands, variables, decisions, loops, the game loop, `DeltaTime` and the keys.

You build the game in five steps. Each step is a complete program that you can run, and each one adds one idea to the
step before it:

| Step | What it adds |
|---|---|
| 1 | a screen with the basket |
| 2 | a star that falls at a steady speed |
| 3 | the basket moves with the keys |
| 4 | a caught star adds a point, and a new star starts at the top |
| 5 | a missed star costs a life, and the game ends |

After the five steps, the finished game is shown in full, with a score bar and a row of lives. The handbook's examples
press keys for you with the `keys` attribute, so you can see the basket move in each step. In the IDE, type a and d to
move the basket yourself. Type the letters in lower case, because `"a"` and `"A"` are different characters.

## Step 1: the basket

The first step opens the screen and draws the basket near the bottom. It draws one frame and stops:

```basic graphics frames=1 title="Step 1: the basket"
' Step 1: open the screen and draw the basket near the bottom
Screen 320, 240
Cls RGB(16, 24, 48)
Rect 128, 210, 60, 12, RGB(200, 150, 80)
Flip
```

The basket is a box 60 pixels wide and 12 pixels high. Its top left corner is at `128, 210`, so it sits at the bottom of
the screen. The `x` position starts at a multiple of 4, because the basket moves 4 pixels at a time and the edges of the
screen then match its limits exactly. The screen is 240 pixels high, which leaves room below the basket. Every later step uses this screen size.

## Step 2: a falling star

The star falls at a steady speed. The speed is a constant of 120 pixels per second, and the position of the star is a
`Double`, because `STAR_SPEED * DeltaTime` is a fraction of a pixel. When the star passes the bottom of the screen, the
program starts it again at the top. The example runs for 90 frames:

```basic graphics frames=90 title="Step 2: a falling star"
' Step 2: a star falls at 120 pixels per second
Screen 320, 240
Const STAR_SPEED = 120
Dim starY As Double
Do
    starY += STAR_SPEED * DeltaTime
    If starY > 240 Then starY = 0
    Cls RGB(16, 24, 48)
    Rect 128, 210, 60, 12, RGB(200, 150, 80)
    Circle 90, starY, 6, RGB(255, 230, 90)
    Flip
Loop
```

The star is a circle with a radius of 6 pixels. Its `x` position is 90, which is outside the basket for now. Step 4
gives the star a changing `x` position.

## Step 3: moving the basket

The basket moves with the A and D keys. `InKey` returns the next typed character, or `""` when none is waiting. The
program reads one character per frame and moves the basket 4 pixels for each `a` or `d`. The two checks `basketX > 0`
and `basketX < 260` keep the basket inside the screen. The example types twelve `d` characters, so the basket moves
right by 48 pixels:

```basic graphics frames=60 keys="dddddddddddd" title="Step 3: the basket moves"
' Step 3: the A and D keys move the basket, and it stays on the screen
Screen 320, 240
Dim basketX As Integer = 128
Dim k As String
Do
    k = InKey
    If k = "a" And basketX > 0 Then basketX -= 4
    If k = "d" And basketX < 260 Then basketX += 4
    Cls RGB(16, 24, 48)
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Flip
Loop
```

The variable `k` holds the character of this frame. Call `InKey` once per frame and store the result. A second call in
the same frame would take a second character out of the queue.

## Step 4: catching a star

Now the star and the basket meet. Each time the star passes the basket line, the program compares the star's `x`
position with the basket. When the star is over the basket, the score goes up by one. Either way, a new star starts
at the top, at a new `x` position. The score is shown as a bar at the top left: each point makes the bar 10 pixels
wider.

The new position comes from `(starX * 7 + 37) Mod 280 + 20`. This formula is not random. It gives a different
number from 20 to 299 each time, so the stars do not all fall in the same column. [[math]] explains `Rnd`, which gives
real random numbers.

The example types ten `a` characters. The basket moves to `x = 88`, which still covers the first star at `x = 90`.
That star reaches the basket after 106 frames and is caught. The example runs for 150 frames, so the second star is
still falling in the picture:

```basic graphics frames=150 keys="aaaaaaaaaa" title="Step 4: catching a star"
' Step 4: a caught star adds a point, and a new star starts at the top
Screen 320, 240
Const STAR_SPEED = 120
Dim basketX As Integer = 128
Dim starX As Integer = 90
Dim starY As Double
Dim score As Integer
Dim k As String
Do
    k = InKey
    If k = "a" Then basketX -= 4
    If k = "d" Then basketX += 4
    starY += STAR_SPEED * DeltaTime
    If starY > 210 Then
        If starX >= basketX And starX <= basketX + 60 Then score += 1
        starY = 0
        starX = (starX * 7 + 37) Mod 280 + 20
    End If
    Cls RGB(16, 24, 48)
    Rect 10, 10, score * 10, 8, RGB(255, 220, 60)
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Circle starX, starY, 6, RGB(255, 230, 90)
    Flip
Loop
```

The test `starY > 210` is true when the star has passed the top of the basket. The inner test checks the basket. A star
that is not caught also starts again, so the program does not count misses yet. Step 5 adds that.

## Step 5: lives and the end of the game

A missed star costs a life. The game starts with three lives, and the loop runs as long as one is left. When the loop
ends, the program prints the final score. This version has no drawing for the lives, so it runs in the handbook as an
ordinary program with output. The keys make the same moves as in step 4, and the output shows the game's end:

```basic keys="aaaaaaaaaa" title="Step 5: lives and the end of the game"
' Step 5: a missed star costs a life, and the game ends when the lives run out
Screen 320, 240
Const STAR_SPEED = 120
Dim basketX As Integer = 128
Dim starX As Integer = 90
Dim starY As Double
Dim score As Integer
Dim lives As Integer = 3
Dim k As String
Do While lives > 0
    k = InKey
    If k = "a" Then basketX -= 4
    If k = "d" Then basketX += 4
    starY += STAR_SPEED * DeltaTime
    If starY > 210 Then
        If starX >= basketX And starX <= basketX + 60 Then score += 1 Else lives -= 1
        starY = 0
        starX = (starX * 7 + 37) Mod 280 + 20
    End If
    Cls RGB(16, 24, 48)
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Circle starX, starY, 6, RGB(255, 230, 90)
    Flip
Loop
Print "Game over. Score: " & score
```
```output
Game over. Score: 5
```

The `Do While lives > 0` loop tests its condition before each frame, so the game stops as soon as the last life is
lost. The single-line `If` on the catch test adds a point when the star is over the basket, and takes a life when
it is not. The stars come in this order: 90, 127, 106, 239, 50, 127, 106, 239. The basket covers 88 to 148, so the
first three and the sixth and seventh stars are caught, and the fourth, fifth and eighth are missed. The game ends
after the eighth star with a score of 5.

The step 5 program prints its result as text, so the handbook can compare it with the expected output. The finished
game below draws the lives and the score instead, and it stops after 150 frames.

> [!NOTE]
> The listings of steps 1 to 4 run in the handbook for a fixed number of frames. In the IDE, each one runs until you
> press Stop. Step 5 ends by itself, because the lives run out.

## The finished game

The finished game combines the steps. It keeps the basket inside the screen, it draws the score as a bar and the lives
as small red circles, and the loop ends when the lives are used up. Type a and d to move the basket. The example types
ten `a` characters, and it runs for 150 frames:

```basic graphics frames=150 keys="aaaaaaaaaa" title="Catch the stars"
' The finished game: catch falling stars, keep your lives, watch the score bar
Screen 320, 240
Const STAR_SPEED = 120
Dim basketX As Integer = 128
Dim starX As Integer = 90
Dim starY As Double
Dim score As Integer
Dim lives As Integer = 3
Dim i As Integer
Dim k As String
Do While lives > 0
    k = InKey
    If k = "a" And basketX > 0 Then basketX -= 4
    If k = "d" And basketX < 260 Then basketX += 4
    starY += STAR_SPEED * DeltaTime
    If starY > 210 Then
        If starX >= basketX And starX <= basketX + 60 Then score += 1 Else lives -= 1
        starY = 0
        starX = (starX * 7 + 37) Mod 280 + 20
    End If
    Cls RGB(16, 24, 48)
    Rect 10, 10, score * 10, 8, RGB(255, 220, 60)
    For i = 1 To lives
        Circle 300 - i * 14, 14, 5, RGB(255, 80, 80)
    Next
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Circle starX, starY, 6, RGB(255, 230, 90)
    Flip
Loop
```

The finished game has no `Sub` or `Function`. Procedures, which split a program into named parts, are covered in
[[procedures]]. Every part here is one of the ideas of the first nine chapters.

## Common mistakes

### A misspelled variable

A name that the program never declares is an error. This version of the basket loop writes `basketPos` where the
program declares `basketX`:

```basic error=WB2001 title="A name that was never declared"
' Mistake: the program declares basketX, but the loop changes basketPos
Screen 320, 240
Dim basketX As Integer = 128
Do
    basketPos += 4
    Cls RGB(16, 24, 48)
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Flip
Loop
```

The compiler reports [[WB2001]], "'basketPos' is not declared". The fix is to use the name that you declared, or to
declare the new name with `Dim` before the loop.

### A fraction stored in an Integer

The star position in step 2 is a `Double` for a reason. An `Integer` keeps no fraction, so a small step is rounded
away. The next program adds 0.4 three times to an `Integer`:

```basic title="A fraction stored in an Integer"
' Mistake: each 0.4 is rounded to 0, so the Integer never grows
Dim x As Integer = 0
Dim i As Integer
For i = 1 To 3
    x += 0.4
Next
Print "x is " & x
```
```output
x is 0
```

The compiler gives a warning, WB3101, about the implicit rounding, and the program still runs. Heed the warning. The
fix is a `Double` for the position, as in step 2. The drawing commands take `Double` coordinates, so a position kept
as a `Double` is not rounded at all.

### Reading the keys more than once in a frame

A frame that calls `InKey` twice takes two characters out of the queue, so the basket can skip a key that the player
typed. Read the keys once, at the top of each frame, into a variable such as `k`, and test that variable for the rest
of the frame.

## Summary

- A game is a loop: each frame reads the input, updates the positions, draws the scene and calls `Flip`.
- `DeltaTime` keeps the speed of the star the same on every display.
- `InKey` returns the next typed character. Read it once per frame into a variable.
- Decisions with `If` decide whether the basket is inside the screen, whether a star is caught, and whether the game
  is over.
- The `Do While` loop ends the game when the lives run out. The finished game also draws the score and the lives.

## Exercises

1. Make the basket 80 pixels wide, and change the catch test so that it still covers the whole basket.
2. The star falls at 180 pixels per second instead of 120. Print the number of frames the first star needs to reach
   the basket. Use the same keys as step 4.
3. Print the x positions of the next five stars, after the one at `x = 90`.
4. Move the basket with the arrow keys: `KeyDown(KEY_LEFT)` moves it left and `KeyDown(KEY_RIGHT)` moves it right.
   Use the `hold` attribute to press the arrow keys in the example.
5. Give the player five lives instead of three. Print the final score when the game ends. Use the same keys as step 5.

## Solutions

### Exercise 1

The basket is wider, so the right edge of the catch test moves with it. The basket also moves within the screen up to
`x = 240`, which keeps all 80 pixels visible:

```basic graphics frames=150 keys="aaaaaaaaaa" title="Solution 1: a wider basket"
' The basket is 80 pixels wide; the catch test uses the new width
Screen 320, 240
Const STAR_SPEED = 120
Dim basketX As Integer = 128
Dim starX As Integer = 90
Dim starY As Double
Dim score As Integer
Dim k As String
Do
    k = InKey
    If k = "a" And basketX > 0 Then basketX -= 4
    If k = "d" And basketX < 240 Then basketX += 4
    starY += STAR_SPEED * DeltaTime
    If starY > 210 Then
        If starX >= basketX And starX <= basketX + 80 Then score += 1
        starY = 0
        starX = (starX * 7 + 37) Mod 280 + 20
    End If
    Cls RGB(16, 24, 48)
    Rect 10, 10, score * 10, 8, RGB(255, 220, 60)
    Rect basketX, 210, 80, 12, RGB(200, 150, 80)
    Circle starX, starY, 6, RGB(255, 230, 90)
    Flip
Loop
```

### Exercise 2

At 180 pixels per second the star moves 3 pixels in each frame. The condition `starY > 210` first holds at frame 71,
because 3 times 71 is 213. The program counts the frames until then, and it leaves the loop at once:

```basic keys="aaaaaaaaaa" title="Solution 2: frames until the first catch"
' Count the frames until the first star reaches the basket
Screen 320, 240
Const STAR_SPEED = 180
Dim basketX As Integer = 128
Dim starY As Double
Dim frames As Integer
Dim k As String
Do
    k = InKey
    If k = "a" Then basketX -= 4
    frames += 1
    starY += STAR_SPEED * DeltaTime
    If starY > 210 Then Exit Do
    Cls RGB(16, 24, 48)
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Circle 90, starY, 6, RGB(255, 230, 90)
    Flip
Loop
Print "the first star reached the basket after " & frames & " frames"
```
```output
the first star reached the basket after 71 frames
```

### Exercise 3

Each new position comes from the formula of step 4. The loop applies the formula five times and prints each result:

```basic title="Solution 3: the next five star positions"
' Apply the step 4 formula five times, starting from the first star at x = 90
Dim starX As Integer = 90
Dim i As Integer
For i = 1 To 5
    starX = (starX * 7 + 37) Mod 280 + 20
    Print "star at " & starX
Next
```
```output
star at 127
star at 106
star at 239
star at 50
star at 127
```

### Exercise 4

The keys are held down rather than typed, so the program uses `KeyDown`. The `hold` attribute presses the left arrow
for 20 frames from the start, and the right arrow for 10 frames from frame 25. The left press moves the basket 60
pixels left, from 128 to 68, and the right press moves it 30 pixels right, so the basket ends at `x = 98`:

```basic graphics frames=40 hold="LEFT@0+20 RIGHT@25+10" title="Solution 4: the arrow keys"
' KeyDown moves the basket while an arrow key is held down
Screen 320, 240
Dim basketX As Double = 128
Do
    If KeyDown(KEY_LEFT) And basketX > 0 Then basketX -= 3
    If KeyDown(KEY_RIGHT) And basketX < 260 Then basketX += 3
    Cls RGB(16, 24, 48)
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Flip
Loop
```

### Exercise 5

Five lives let the player miss two more stars than before. The stars come in the same order as before, and the basket
covers 88 to 148. Counting from the first star, stars 4, 5, 8, 9 and 12 are missed, and the fifth miss, on star 12,
ends the game. The player catches the other seven stars, so the score is 7:

```basic keys="aaaaaaaaaa" title="Solution 5: five lives"
' Five lives: the game ends when the fifth life is lost
Screen 320, 240
Const STAR_SPEED = 120
Dim basketX As Integer = 128
Dim starX As Integer = 90
Dim starY As Double
Dim score As Integer
Dim lives As Integer = 5
Dim k As String
Do While lives > 0
    k = InKey
    If k = "a" Then basketX -= 4
    If k = "d" Then basketX += 4
    starY += STAR_SPEED * DeltaTime
    If starY > 210 Then
        If starX >= basketX And starX <= basketX + 60 Then score += 1 Else lives -= 1
        starY = 0
        starX = (starX * 7 + 37) Mod 280 + 20
    End If
    Cls RGB(16, 24, 48)
    Rect basketX, 210, 60, 12, RGB(200, 150, 80)
    Circle starX, starY, 6, RGB(255, 230, 90)
    Flip
Loop
Print "Game over. Score: " & score
```
```output
Game over. Score: 7
```
