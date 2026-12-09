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
