---
id: reference-j
title: JoyAxis to JoyDown
summary: The gamepad builtins JoyAxis, JoyCount and JoyDown, with their forms, rules and examples.
---

This part of the reference covers every builtin whose name starts with J. They read gamepads, and each of them gives a
value without a gamepad, so a program that has none still runs. Each entry gives the form, the rules and an example.

## JoyAxis {#ref-joyaxis}

{{signatures JoyAxis}}

Returns the position of one axis of a gamepad, from -1 to 1.

#### Parameters
- *axis* — the number of the axis, from 0 to 3. The meaning of each number follows the order in which the browser's
  Gamepad API reports the axes of the pad.
- *pad* — the number of the gamepad, from 1 to 4, in the order in which the gamepads are connected. Without it, the first
  gamepad is read.

#### Returns
A `Double` from -1 to 1. A reading whose size is less than 0.15 is reported as 0, so that a stick at rest reads 0.

#### Errors
None. An *axis* outside 0 to 3, or a *pad* outside 1 to 4, gives 0.

#### Remarks
- Read the axis once per frame and use the value to move something. A value of 0 means the stick is in the middle, and
  -1 or 1 means that it is pushed to one end.
- The reading is 0 in every run without a gamepad, such as the handbook's examples.
- [[JoyDown]] reads the buttons of the same gamepad, and [[JoyCount]] tells you how many gamepads are connected.
- The chapter [[input-devices]] describes the input devices together.

#### Example
```basic
' Without a gamepad every axis reads 0, and the pad count is 0
Print "pads: " & JoyCount
Print "axis 0: " & JoyAxis(0)
Print "axis 3 of pad 2: " & JoyAxis(3, 2)
```
```output
pads: 0
axis 0: 0
axis 3 of pad 2: 0
```

#### See also
[[JoyDown]] · [[JoyCount]] · [[KeyDown]] · [[MouseX]] · [[input-devices]]

## JoyCount {#ref-joycount}

{{signatures JoyCount}}

Returns the number of gamepads that are connected.

#### Returns
An `Integer`, 0 or more. Only the first four gamepads can be read by [[JoyDown]] and [[JoyAxis]].

#### Errors
None.

#### Remarks
- Use `JoyCount` to find out whether a gamepad is present before you read it. A program that works with the keyboard
  alone can skip the gamepad code when the count is 0.
- The count is 0 in every run without a gamepad, such as the handbook's examples.

#### Example
```basic
' JoyCount is the number of connected gamepads
Dim pads As Integer = JoyCount
If pads = 0 Then
    Print "no gamepad: use the keyboard"
Else
    Print "gamepads: " & pads
End If
```
```output
no gamepad: use the keyboard
```

#### See also
[[JoyDown]] · [[JoyAxis]] · [[input-devices]]

## JoyDown {#ref-joydown}

{{signatures JoyDown}}

Returns `True` while a button of a gamepad is held down.

#### Parameters
- *button* — the number of the button, from 0 to 16. The meaning of each number follows the order in which the browser's
  Gamepad API reports the buttons of the pad.
- *pad* — the number of the gamepad, from 1 to 4, in the order in which the gamepads are connected. Without it, the
  first gamepad is read.

#### Returns
A `Boolean`: `True` while the button is held down, `False` otherwise.

#### Errors
None. A *button* outside 0 to 16, or a *pad* that is not connected, gives `False`.

#### Remarks
- `JoyDown` is `True` for as long as the button is held, so a frame loop that reads it sees the button on every frame
  that it is held. For an action that must happen once per press, a program remembers the earlier reading and reacts
  only when the value changes from `False` to `True`.
- The reading is `False` in every run without a gamepad, such as the handbook's examples.
- The keyboard equivalents are [[KeyDown]] and [[KeyHit]].

#### Example
```basic
' Without a gamepad no button is down, so the action never runs
Dim jumping As Boolean = JoyDown(0)
Print "button 0 down: " & jumping
Print "button 0 of pad 2 down: " & JoyDown(0, 2)
Print "button 40 down: " & JoyDown(40)
```
```output
button 0 down: False
button 0 of pad 2 down: False
button 40 down: False
```

#### See also
[[JoyAxis]] · [[JoyCount]] · [[KeyDown]] · [[MouseDown]] · [[input-devices]]
