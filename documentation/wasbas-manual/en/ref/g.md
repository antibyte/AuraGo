---
id: reference-g
title: GetPixel to GoTo
summary: The builtin GetPixel and the statements GoSub and GoTo, with their forms, rules and examples.
---

This part of the reference covers every builtin and statement whose name starts with G. Each entry gives the form, the
rules and an example.

## GetPixel {#ref-getpixel}

{{signatures GetPixel}}

Returns the colour of one pixel of an image. The colour has the form `&HRRGGBB`, the same form that `RGB` returns.

#### Parameters
- *img* — a handle that `CreateImage` or `LoadImage` returned.
- *x*, *y* — the position of the pixel, counted from 0 at the top left of the image.

#### Returns
An `Integer`: the colour of the pixel, or -1 when the pixel is transparent or lies outside the image.

#### Errors
Runtime error 5 (Illegal function call) when *img* is not the handle of a live image.

#### Remarks
- A pixel that was never painted is transparent, so `GetPixel` gives -1 for it. `CreateImage` makes a transparent image.
- Coordinates outside the image give -1 and do not raise an error. Only a bad handle raises runtime error 5.
- `SetPixel` writes a pixel, and `GetPixel` reads it back. Use the two together to inspect or edit an image pixel by pixel.
- The images themselves are described in [[images]].

#### Example
```basic
' Make a 2 by 2 image, paint one pixel, and read the pixels back
Dim img As Integer = CreateImage(2, 2)
SetPixel img, 1, 0, RGB(255, 0, 0)
Print "painted: " & GetPixel(img, 1, 0)
Print "empty: " & GetPixel(img, 0, 0)
Print "outside: " & GetPixel(img, 5, 5)
FreeImage img
```
```output
painted: 16711680
empty: -1
outside: -1
```

#### See also
[[SetPixel]] · [[CreateImage]] · [[LoadImage]] · [[ImageWidth]] · [[RGB]] · [[images]]

## GoSub {#ref-gosub}

*Statement*

```syntax
GoSub *label*
    ...
*label*:
    ...
Return [*label*]
```

The classic BASIC subroutine call: it jumps to a label and continues after the `GoSub` when a `Return` is reached. It
works only in QB mode, in a file that starts with `'$DIALECT: QB` or in a project whose manifest selects `"qb"`.

#### Errors
- Compile error WB4004 at every `GoSub` in a file that is not in QB mode: `'GoSub' is only available in QB mode; put
  '$DIALECT: QB on line 1`. The rest of the statement is skipped.
- Runtime error 3 (Return without GoSub) when a `Return` runs and no `GoSub` is waiting for it.
- Runtime error 28 (Out of stack space) when more than 65536 `GoSub` calls wait for their `Return` at the same time.

#### Remarks
- The label must be in the same procedure as the `GoSub`. Each run of a procedure keeps its own list of the `GoSub`
  calls that wait for a `Return`.
- `Return` with a label removes the newest waiting `GoSub` and jumps to that label instead of the statement after the
  `GoSub`.
- In the default dialect, write the subroutine as a `Sub` or a `Function`. A `Sub` has a name, its own variables and
  parameters, and it can be called from any place in the program. See [[procedures]].
- `On ... GoSub` calls one of several labels, picked by a number. See [[On]].

#### Example
```basic error=WB4004
' GoSub needs QB mode; in the default dialect the subroutine must be a Sub
GoSub Show
Show:
Print "shown"
```

Write the same work as a `Sub`, and call it by its name:

```basic
' A Sub holds the work that the subroutine used to do
Sub Show()
    Print "shown"
End Sub
Show
```
```output
shown
```

#### See also
[[GoTo]] · [[Sub]] · [[Return]] · [[On]] · [[WB4004]] · [[procedures]]

## GoTo {#ref-goto}

*Statement*

```syntax
GoTo *label*

*label*:
GoTo *label*
```

Continues the program at a label. A label is a name followed by a colon at the start of a line, such as `Again:`, or a
line number at the start of a line, such as `20 Print "done"`.

#### Parameters
- *label* — the name or the line number of the label. The name is not case-sensitive.

#### Errors
- Compile error WB2007 when no label of that name stands in the procedure, or in the top-level code, where the `GoTo`
  is. A label of another procedure does not count.
- Compile error WB2008 when a label is defined twice in the same procedure.
- Compile error WB2403 when the `GoTo` jumps into or out of a `Try`, `Catch` or `Finally` block.

#### Remarks
- A label belongs to one procedure or to the top-level code. A `GoTo` can jump forward or backward inside that part.
- A statement that follows an unconditional `GoTo` cannot be reached until the next label. The compiler reports it with
  warning WB3002.
- `Restore` also takes a label, which marks a place in the `Data` lines. See [[data]].
- Loops and `Select Case` say the same things more clearly. Use `GoTo` for programs that are built around jumps, and
  keep it out of new code where a loop or a `Sub` does the job.

#### Example
```basic
' GoTo jumps to a name label, and a line number works as a label too
Dim n As Integer
Again:
n += 1
If n Mod 2 = 0 Then GoTo Even
Print n & " is odd"
GoTo Check
Even:
Print n & " is even"
Check:
If n < 4 Then GoTo Again
20 Print "done at " & n
```
```output
1 is odd
2 is even
3 is odd
4 is even
done at 4
```

#### See also
[[GoSub]] · [[Do]] · [[For]] · [[control-flow]] · [[WB2007]] · [[WB2403]]
