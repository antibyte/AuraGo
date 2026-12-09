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
