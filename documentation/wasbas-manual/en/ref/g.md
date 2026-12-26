---
id: reference-g
title: GetPixel to GuiSet
summary: Pixel access, jumps, GUI controls, properties and events.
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

## GuiAdd {#ref-guiadd}

{{signatures GuiAdd}}

Creates a form or a control in the current program.

#### Parameters
- *kind* — a control class such as `"Form"`, `"CommandButton"` or `"Timer"`.
- *name* — a unique identifier of up to 63 ASCII letters, digits or underscores, starting with a letter.
- *caption* — the initial text.
- *left*, *top*, *width*, *height* — position and size in pixels. Form positions refer to the player area. Control positions refer to the client area of their form.

#### Returns
None.

#### Errors
Runtime error 5 for an invalid kind or name, duplicate name, missing form, second canvas, oversized text or too many controls on a form.

#### Remarks
Create a form first, then add up to 128 controls to it. Repeat for each new window. There is no fixed
form count. Each control belongs to the most recently declared form. Names are unique across the program.
A single form at 0, 0 opens centered. Multiple windows at 0, 0 open in a cascade.
There is one shared Canvas2D or Canvas3D per program.

#### Example
```basic
GuiAdd "Form", "Form1", "Notes", 0, 0, 320, 200
GuiAdd "Label", "Label1", "Hello", 16, 16, 112, 24
Print GuiGet("Label1", "Caption")
```
```output
Hello
```

#### See also
[[GuiEvent]] · [[GuiGet]] · [[GuiSet]] · [[ide]]

## GuiEvent {#ref-guievent}

{{signatures GuiEvent}}

Takes one queued event without waiting.

#### Parameters
None.

#### Returns
A string such as `"Command1_Click"` or `"Timer1_Timer"`. An empty string means no event is waiting.

#### Errors
None.

#### Remarks
Use [[Sleep]] or [[Flip]] between polls so the browser can deliver input. The close button sends the form name followed by `_Close`. A secondary window hides on close and can reopen from the window strip. Dragging a title bar sends
the form name followed by `_Move` when you release it. The interpreter and headless host request closure of the first form at the first poll.

#### Example
```basic
Print "[" & GuiEvent() & "]"
```
```output
[]
```

#### See also
[[GuiAdd]] · [[GuiGet]] · [[GuiSet]] · [[ide]]

## GuiGet {#ref-guiget}

{{signatures GuiGet}}

Reads a property by control name.

#### Parameters
- *name* — a form or control name.
- *property* — a property such as Caption, Text, Value, Items or Key.

#### Returns
The value as a string, or an empty string when the target or property is missing.

#### Errors
None.

#### Remarks
Names and properties ignore case. Use [[Val]] to read a numeric value. Text reads the selected item of a list. Parent reads a control's form name.
Active reads 1 for the foreground form and 0 for other forms. After a drag, Left and Top give the new position.

#### Example
```basic
GuiAdd "Form", "Form1", "Values", 0, 0, 320, 200
GuiAdd "Slider", "Speed", "", 16, 16, 128, 24
GuiSet "Speed", "Value", "75"
Print Val(GuiGet("Speed", "Value")) * 2
```
```output
 150
```

#### See also
[[GuiAdd]] · [[GuiEvent]] · [[GuiSet]] · [[ide]]

## GuiSet {#ref-guiset}

{{signatures GuiSet}}

Changes a form or control property.

#### Parameters
- *name* — the target control or form.
- *property* — the name of the property.
- *value* — text, including numeric values such as `"1"` for true or `"0"` for false.

#### Returns
None.

#### Errors
Runtime error 5 for a missing control, invalid property identifier, read-only Name, Kind or Parent, an invalid Active request, more than 32 properties or a value above 16,384 UTF-16 units.

#### Remarks
Use the names in the property grid. Custom properties store text. Setting a property in code does not queue a Change event.

Set Active to "1" to show and raise a form. Set Visible to "0" to hide the form and remove its
entry from the window strip. Set Left and Top to move a form without generating a Move event.
The Icon property takes a built-in name such as `save`. A standalone Icon control starts with `star`.
Use `GuiSet "Icon1", "Clickable", "0"` to display an icon without mouse events, keyboard input or focus.
Set Clickable to "1" to use the icon as a button. [[GuiAdd]] defaults to "1" for compatibility.
The designer explicitly sets "0" for newly inserted icons. Icons inside other controls follow their host.

For MenuBar, ToolBar, TabStrip and TreeView, Icons matches Items by position, for example `new||print`.
Empty or unknown names draw no icon. Changing a form's theme restyles its icons automatically.
Use `GuiSet "Icon1", "IconColor", "White"` for a white outline. **Black** also keeps its color
across themes. **Color** restores the default theme artwork. IconColor applies to the whole control,
including all entries of a toolbar, menu, tab strip or tree.

The form property Theme accepts VB6 (default), AuraGoDark, AuraGoLight, iOS, Futuristic, GlossyBlack,
Glass, Ubuntu or Amiga. The values ignore case. An unknown theme raises runtime error 5. [[GuiGet]] reads the
canonical name. See [[ide]] for the visual selector.

#### Example
```basic
GuiAdd "Form", "Form1", "Test", 0, 0, 320, 200
GuiSet "Form1", "Theme", "glass"
Print GuiGet("Form1", "Theme")
```
```output
Glass
```

#### See also
[[GuiAdd]] · [[GuiEvent]] · [[GuiGet]] · [[ide]]
