---
id: reference-k
title: Key to Kill
summary: The QB statements Key and Kill and the keyboard builtins KeyDown and KeyHit, with their forms, key codes, rules and examples.
---

This part of the reference covers the QB statements `Key` and `Kill` and the two keyboard builtins whose name starts with K. The
builtins take a key code, and the codes are named with constants that start with `KEY_`. The complete list of key
codes is in [[keys-colors]]. Each entry gives the form, the rules and an example.

## Key {#ref-key}

*Statement*

```syntax
Key On
Key Off
```

In QB mode, `KEY ON` and `KEY OFF` are accepted and do nothing. QBasic used them to show or hide the line of function
key labels at the bottom of the screen, and WasBas has no such line.

#### Errors
- Compile error [[WB4103]] for `KEY n, text` and `KEY LIST`, which define and list function keys.
- Compile error [[WB4104]] for `KEY(n) ON`, `KEY(n) OFF` and `KEY(n) STOP`, which turn on event trapping.

#### Remarks
- To react to a key, read [[InKey]] in a loop, or use [[KeyDown]] and [[KeyHit]] in a frame loop.

#### Example
```basic
'$DIALECT: QB
' KEY OFF hides QBasic's function key line; WasBas has none, so nothing changes
KEY OFF
PRINT "ready"
```
```output
ready
```

```basic error=WB4104
'$DIALECT: QB
' KEY(n) ON turns on event trapping, which QB mode does not support
KEY(1) ON
PRINT "ready"
```

#### See also
[[InKey]] · [[KeyDown]] · [[KeyHit]] · [[WB4104]]

## KeyDown {#ref-keydown}

{{signatures KeyDown}}

Returns `True` while a key is held down, and `False` as soon as the key is let go.

#### Parameters
- *key* — the code of the key, such as `KEY_LEFT` or `KEY_A`. Each key has one constant that the keyboard table of
  [[keys-colors]] lists.

#### Returns
A `Boolean`.

#### Errors
None. A *key* that is not one of the key codes gives `False`.

#### Remarks
- `KeyDown` reports the state of the key at the moment of the call. A frame loop calls it once per frame, so a key that
  is held through several frames is `True` in each of them. Multiply the movement by [[DeltaTime]] or update in
  [[FixedStep]] steps, so that the speed does not depend on the frame rate.
- A key pressed and released between two calls is not reported by `KeyDown`. Use [[KeyHit]] for a press that must not
  be missed.
- `KeyDown` reads the keyboard only. For gamepads, use [[JoyDown]].
- Typed characters are read with [[InKey]], which gives each character once, in the order it was typed.
- The `hold` attribute of an example fence presses keys for the run: `hold="LEFT@0+3"` holds the left arrow from frame 0
  for 3 frames. `KeyDown` and `KeyHit` see these presses exactly as they see real ones.
- The chapter [[moving-pictures]] shows the frame loop with `KeyDown`.

#### Example
```basic hold="LEFT@0+3"
' KeyDown is True for the held key and False for every other key code
Print "left arrow: " & KeyDown(KEY_LEFT)
Print "space: " & KeyDown(KEY_SPACE)
Print "a code that is no key: " & KeyDown(-5)
```
```output
left arrow: True
space: False
a code that is no key: False
```

A frame loop that moves a box while the left arrow is held. The left arrow is held from frame 2 for 10 frames, so the box
moves in those frames only:

```basic graphics frames=30 hold="LEFT@2+10" title="A box that moves while the left arrow is held"
' KeyDown is True while the left arrow is held; the hold attribute presses it from frame 2
Screen 320, 180
Dim x As Double = 160
Dim frame As Integer
For frame = 1 To 30
    If KeyDown(KEY_LEFT) Then x -= 2
    Cls RGB(16, 24, 48)
    Rect x - 20, 150, 40, 10, RGB(80, 200, 120)
    Flip
Next
```

#### See also
[[KeyHit]] · [[InKey]] · [[JoyDown]] · [[MouseDown]] · [[Flip]] · [[keys-colors]]

## KeyHit {#ref-keyhit}

{{signatures KeyHit}}

Returns `True` once for each press of a key. A call that returns `True` clears the presses of that key, so the next call
returns `True` only after a new press.

#### Parameters
- *key* — the code of the key, such as `KEY_SPACE` or `KEY_ESCAPE`. The codes are listed in [[keys-colors]].

#### Returns
A `Boolean`: `True` when the key was pressed since the last `KeyHit` for that key, `False` otherwise.

#### Errors
None. A *key* that is not one of the key codes gives `False`.

#### Remarks
- Each key has its own count of presses. Reading `KeyHit` for `KEY_A` does not change the count for `KEY_SPACE`.
- A key that is held down counts as one press. Holding it does not give more presses, so a program that wants a second
  press must release the key first.
- A press is counted once, on the frame where it starts. The count is kept until a `KeyHit` call for that key reads it,
  so `KeyHit` is the function for actions that must happen once per press, such as firing a shot or opening a menu.
- In the `hold` attribute, `KEY@n` starts the press on frame n; a press that starts on frame 0 is in effect before the
  first `Flip`.
- [[KeyDown]] reports a key while it is held, and `KeyHit` reports each press once. Choose the one that matches the
  action.

#### Example
```basic hold="SPACE@0+1"
' One press of space: the first KeyHit reads it, the second finds it already used
Print "space hit: " & KeyHit(KEY_SPACE)
Print "space hit again: " & KeyHit(KEY_SPACE)
Print "A hit: " & KeyHit(KEY_A)
```
```output
space hit: True
space hit again: False
A hit: False
```

#### See also
[[KeyDown]] · [[InKey]] · [[MouseHit]] · [[JoyDown]] · [[keys-colors]]

## Kill {#ref-kill}

*Statement*

```syntax
Kill *name*
```

In QB mode, deletes the file *name* from the program's store.

#### Parameters
- *name* — the file name, with the rules of [[Open]].

#### Errors
- Runtime error 53 (File not found) when there is no such file. See [[rt53]].
- Runtime error 55 (File already open) when the file is open. See [[rt55]].
- Runtime error 64 (Bad file name) for a name that breaks the rules of [[Open]]. See [[rt64]].
- Compile error [[WB4102]] for a name in quotes that contains `:`, such as a drive.

#### Remarks
- QBasic's `KILL` takes wildcards such as `*.TXT`. WasBas's does not, because `*` is not allowed in a name.

#### Example
```basic runtime-error=53
'$DIALECT: QB
' After KILL the file is gone, so opening it for INPUT fails
OPEN "old.txt" FOR OUTPUT AS #1
CLOSE #1
KILL "old.txt"
OPEN "old.txt" FOR INPUT AS #1
```

#### See also
[[Open]] · [[Close]] · [[DeleteData]]
