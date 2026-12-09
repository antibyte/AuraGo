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
