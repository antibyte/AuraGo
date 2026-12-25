---
id: reference-l
title: LBound to LTrim
summary: The keywords, builtins, language model commands and the classes Light and List from LBound to LTrim, with their forms, rules and examples.
---

This part of the reference covers every keyword, builtin and prelude class whose name starts with L. It also covers the local GGUF functions. The classes `Light`
and `List` have their own entries, and one heading for each of their members. Each entry gives the form, the rules and
an example.

## LBound {#ref-lbound}

{{signatures LBound}}

Returns the lower bound of one dimension of an array. For an array declared `Dim a(5)` the lower bound is 0, and for
`Dim a(1 To 5)` it is 1.

#### Parameters
- *a* — an array of any type and any number of dimensions.
- *dimension* — the dimension to ask about, counted from 1. Without it, the first dimension is used.

#### Returns
An `Integer`.

#### Errors
Runtime error 9 (Subscript out of range) when *dimension* is less than 1 or greater than the number of dimensions of *a*.

#### Remarks
- `LBound` and [[UBound]] together give the bounds that `For Each` and the index checks use. An array's elements run from
  `LBound` to `UBound` in each dimension.
- The lower bound of a dynamic array is the one given by the `ReDim` that allocated it.
- The arrays are described in [[arrays]].

#### Example
```basic
' LBound and UBound give the bounds of each dimension
Dim scores(1 To 3) As Integer
Dim grid(2, 4) As Integer
Print "scores: " & LBound(scores) & " to " & UBound(scores)
Print "grid rows: " & LBound(grid, 1) & " to " & UBound(grid, 1)
Print "grid columns: " & LBound(grid, 2) & " to " & UBound(grid, 2)
```
```output
scores: 1 to 3
grid rows: 0 to 2
grid columns: 0 to 4
```

A dimension that the array does not have raises runtime error 9:

```basic runtime-error=9
Dim scores(1 To 3) As Integer
Print UBound(scores, 2)
```

#### See also
[[UBound]] · [[Erase]] · [[ReDim]] · [[arrays]]

## LCase {#ref-lcase}

{{signatures LCase}}

Returns the text with its upper-case letters changed to lower case. `LCase$` is the same builtin.

#### Parameters
- *s* — the text to convert.

#### Returns
A `String` of the same length as *s*.

#### Errors
None.

#### Remarks
- Only the ASCII letters `A` to `Z` and the Latin-1 letters are changed. Other characters, including digits, spaces and
  punctuation, stay as they are.
- The conversion does not change the length of the text, so `Len` gives the same value before and after.
- The opposite conversion is [[UCase]]. Compare two texts without regard to case by converting both with `LCase`
  first.

#### Example
```basic
' LCase changes capital letters; digits and spaces stay
Dim s As String = "WasBas IS Fun"
Print LCase(s)
Print "same as before: " & (LCase(s) = s)
Print LCase$("MiXeD 123")
```
```output
wasbas is fun
same as before: False
mixed 123
```

#### See also
[[UCase]] · [[Len]] · [[strings]]

## Left {#ref-left}

{{signatures Left}}

Returns the first *n* characters of *s*. `Left$` is the same builtin.

#### Parameters
- *s* — the text to cut.
- *n* — the number of characters to keep, counted in UTF-16 code units.

#### Returns
A `String`: the first *n* characters of *s*. When *n* is larger than the length of *s*, the whole of *s* is returned.

#### Errors
Runtime error 5 (Illegal function call) when *n* is negative.

#### Remarks
- `Left(s, 0)` is the empty string.
- [[Right]] and [[Mid]] cut other parts of the text. [[Len]] gives the length that *n* is compared with.

#### Example
```basic
' Left keeps the first characters; a count past the end keeps all of them
Dim word As String = "WasBas"
Print Left(word, 3)
Print "[" & Left(word, 0) & "]"
Print Left$(word, 100)
```
```output
Was
[]
WasBas
```

A negative count is not allowed:

```basic runtime-error=5
Dim word As String = "WasBas"
Print Left(word, -1)
```

#### See also
[[Right]] · [[Mid]] · [[Len]] · [[strings]]

## Len {#ref-len}

{{signatures Len}}

Returns the number of characters in a string, counted in UTF-16 code units.

#### Parameters
- *s* — the text to measure.

#### Returns
An `Integer`. The empty string has the length 0.

#### Errors
None.

#### Remarks
- A character outside the Basic Multilingual Plane, such as an emoji, takes two code units, so it counts as 2.
- `Len` counts the characters that `Left`, `Right`, `Mid` and `InStr` use for their positions.
- To count the numbers of a number as text, convert it with `Str` first.

#### Example
```basic
' Len counts the characters of a string; the empty string has length 0
Dim title As String = "WasBas"
Print "length: " & Len(title)
Print "empty: " & Len("")
Print "quoted: " & Len("say ""hi""")
```
```output
length: 6
empty: 0
quoted: 8
```

#### See also
[[Left]] · [[Mid]] · [[InStr]] · [[Str]] · [[strings]]

## Let {#ref-let}

*Keyword*

```syntax
[Let] *variable* = *expression*
[Let] *variable* *operator*= *expression*
```

Assigns a value to a variable. `Let` is optional, and it says nothing more than a plain assignment does.

#### Remarks
- `Let x = 5` and `x = 5` are the same statement. Most programs leave `Let` out.
- The compound assignments `+=`, `-=`, `*=`, `/=`, `\=`, `^=` and `&=` also work after `Let`.
- The target may be a variable, an array element or a field of a `TYPE` or class.

#### Example
```basic
' Let is optional; the statement works the same with or without it
Dim x As Integer
Let x = 5
Let x = x * 3
x = x + 1
Print "x = " & x
```
```output
x = 16
```

#### See also
[[Dim]] · [[Const]] · [[variables]]

## LF {#ref-lf}

{{signatures LF}}

The line feed character, `Chr(10)`. Put it into a string to start a new line inside the text.

#### Remarks
- `LF` is one character long. `CRLF` is a carriage return followed by a line feed, and `QUOTE` is a double quote.
- `Print` ends its line on its own. Use `LF` only to make a line break in the middle of a string.

#### Example
```basic
' LF starts a new line inside a string
Print "first line" & LF & "second line"
Print "length of LF: " & Len(LF)
```
```output
first line
second line
length of LF: 1
```

#### See also
[[CRLF]] · [[QUOTE]] · [[TAB]] · [[strings]]

## Light {#cls-light}

*Class*

```syntax
Dim *name* As New Light(*kind*[, *color*[, *intensity*]])
```

A `Light` holds the handle of a light entity. It inherits every member of [[Entity]], so `Position`, `Rotate` and
`Face` place and aim the light. It adds the light members below, and each of them calls one builtin. `Light` is part of
the prelude, so a program uses it without an `Import`.

| Member | Builtin |
|---|---|
| `New` | [[CreateLight]] |
| `Tint` | [[LightColor]] |
| `Reach` | [[LightRange]] |
| `Cone` | [[LightCone]] |
| `CastShadows` | [[LightShadow]] with `True` |

#### Remarks
- The kind passes through a variable, so the compiler does not check it. A wrong kind raises runtime error [[rt5]]
  when the program runs, not compile error [[WB2501]].
- `CastShadows` only turns shadows on. `LightShadow light.Handle, False` turns them off.
- Directional and spot lights shine along their -Z axis, like every entity's front.

#### Example
```basic
' A warm spot light above the stage, with soft edges and shadows
Dim lamp As New Light("spot", RGB(255, 220, 180), 80)
lamp.Position(0, 4, 0)
lamp.Rotate(-90, 0, 0)
lamp.Cone(25, 0.4)
lamp.Reach(12)
lamp.CastShadows(1024, 12)
Print "lamp " & lamp.Handle & " at y " & lamp.Y
```
```output
lamp 1 at y 4
```

#### See also
[[Entity]] · [[CreateLight]] · [[Camera3D]] · [[3d-scenes]]

### Light.New {#cls-light-new}

```syntax
New Light(*kind*[, *color*[, *intensity*]])
```

The constructor. It creates a light with [[CreateLight]].

#### Parameters
- *kind* — `"ambient"`, `"hemisphere"`, `"directional"`, `"point"` or `"spot"`, in any case.
- *color* — the colour, an `Integer` that defaults to white (`&HFFFFFF`).
- *intensity* — a `Double` of 0 or more. The default -1 takes the value of the kind.

#### Returns
The new `Light`.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *kind* is unknown, or *intensity* is below 0 and not -1.

#### Example
```basic runtime-error=5
' Through the class the kind is checked when the program runs: "lamp" is not a kind
Dim lamp As New Light("lamp")
```

#### See also
[[Light]] · [[CreateLight]]

### Light.Tint {#cls-light-tint}

```syntax
*light*.Tint(*color*, *intensity*[, *ground*])
```

Sets the colour and the strength of the light, with [[LightColor]].

#### Parameters
- *color* — the colour of the light.
- *intensity* — the strength, a `Double` of 0 or more.
- *ground* — the lower colour of a hemisphere light, an `Integer` that defaults to 0 (black). Other kinds ignore it.

#### Example
```basic
' Dim a point light to a warm glow
Dim lamp As New Light("point")
lamp.Tint(RGB(255, 180, 100), 5)
Print "lamp " & lamp.Handle & " dimmed"
```
```output
lamp 1 dimmed
```

#### See also
[[Light]] · [[LightColor]]

### Light.Reach {#cls-light-reach}

```syntax
*light*.Reach(*distance*)
```

Sets how far a point or spot light reaches, with [[LightRange]].

#### Parameters
- *distance* — the reach in metres, a `Double` of 0 or more. 0 means without limit.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the light is not a point or spot light, or *distance* is below 0.

#### See also
[[Light]] · [[LightRange]]

### Light.Cone {#cls-light-cone}

```syntax
*light*.Cone(*angle*[, *penumbra*])
```

Sets the cone of a spot light, with [[LightCone]].

#### Parameters
- *angle* — the angle between the centre and the edge of the cone, in degrees above 0 and up to 90.
- *penumbra* — the soft part of the edge, a `Double` from 0 to 1 that defaults to 0.2.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the light is not a spot light, or a value is out of range.

#### See also
[[Light]] · [[LightCone]]

### Light.CastShadows {#cls-light-castshadows}

```syntax
*light*.CastShadows([*size*[, *range*]])
```

Turns the shadows of the light on, with [[LightShadow]].

#### Parameters
- *size* — the size of the shadow map in pixels, a power of two from 256 to 4096 that defaults to 1024.
- *range* — the distance in metres that the shadows cover, a `Double` that defaults to 20.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the light is ambient or hemisphere, or *size* is not allowed.

#### Remarks
- Shadows appear only while [[WorldShadows]] is on.

#### Example
```basic
' A sun with sharper shadows over a smaller area
WorldShadows True
Dim sun As New Light("directional", RGB(255, 236, 210), 3)
sun.Rotate(-50, 30, 0)
sun.CastShadows(2048, 10)
Print "sun " & sun.Handle & " casts shadows"
```
```output
sun 1 casts shadows
```

#### See also
[[Light]] · [[LightShadow]] · [[WorldShadows]]

## LightColor {#ref-lightcolor}

{{signatures LightColor}}

Sets the colour and the strength of a light. For a hemisphere light it also sets the ground colour.

#### Parameters
- *light* — the handle of a light.
- *color* — the colour of the light, for example from [[RGB]].
- *intensity* — the strength, a `Double` of 0 or more. 0 turns the light off without hiding it.
- *ground* — the lower colour of a hemisphere light, an `Integer` that defaults to 0 (black). Other kinds ignore it.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *light* is not a live light or *intensity* is below 0.

#### Remarks
- Unlike [[CreateLight]], `LightColor` has no default intensity: give the strength every time.
- Ambient and hemisphere lights light everything evenly. Keep them low, about 0.2 to 1, so that the shapes keep their
  shading.
- The interpreter and the Node model mode check the values but keep no light settings.

#### Example
```basic
' A sky-blue hemisphere light with a green ground colour
Dim fill As Integer = CreateLight("hemisphere")
LightColor fill, RGB(150, 190, 255), 0.8, RGB(60, 90, 40)
Print "fill " & fill
```
```output
fill 1
```

```basic runtime-error=5
' A cube is not a light
Dim cube As Integer = CreateCube()
LightColor cube, RGB(255, 255, 255), 1
```

#### See also
[[CreateLight]] · [[Light.Tint]] · [[LightRange]] · [[3d-scenes]]

## LightCone {#ref-lightcone}

{{signatures LightCone}}

Sets the cone of a spot light: how wide it is and how soft its edge is.

#### Parameters
- *light* — the handle of a spot light.
- *angle* — the angle between the centre and the edge of the cone, in degrees above 0 and up to 90.
- *penumbra* — the share of the cone that fades softly, a `Double` from 0 to 1 that defaults to 0.2. 0 gives a hard
  edge, and 1 fades all the way from the centre.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *light* is not a live spot light, *angle* is not above 0 and up
  to 90, or *penumbra* is outside 0 to 1.

#### Remarks
- A new spot light has an angle of 30 degrees and a penumbra of 0.2.
- The cone points along the light's -Z axis. Aim it with [[RotateEntity]], [[LookAt]] or [[PointEntity]].
- The interpreter and the Node model mode check the values only.

#### Example
```basic
' A narrow, soft-edged stage light aimed at the middle
Dim stage As Integer = CreateLight("spot", RGB(255, 245, 230), 120)
PositionEntity stage, 0, 6, 2
LookAt stage, 0, 0, 0
LightCone stage, 15, 0.6
Print "stage light " & stage
```
```output
stage light 1
```

```basic runtime-error=5
' Only a spot light has a cone
Dim bulb As Integer = CreateLight("point")
LightCone bulb, 30
```

#### See also
[[CreateLight]] · [[Light.Cone]] · [[LightRange]] · [[3d-scenes]]

## LightRange {#ref-lightrange}

{{signatures LightRange}}

Sets how far a point or spot light reaches. Beyond that distance the light is gone.

#### Parameters
- *light* — the handle of a point or spot light.
- *distance* — the reach in metres, a `Double` of 0 or more. 0, the default, means without limit.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *light* is not a live point or spot light, or *distance* is
  below 0.

#### Remarks
- Point and spot lights grow weaker with the square of the distance anyway. With a range they also fade smoothly to
  nothing at that distance, so a torch lights its own room only.
- The range of the shadows is separate. [[LightShadow]] sets it.
- The interpreter and the Node model mode check the values only.

#### Example
```basic
' A torch that lights only the 8 m around it
Dim torch As Integer = CreateLight("point", RGB(255, 170, 90), 20)
PositionEntity torch, 0, 2, 0
LightRange torch, 8
Print "torch " & torch & " reaches 8 m"
```
```output
torch 1 reaches 8 m
```

```basic runtime-error=5
' A directional light shines everywhere, so it has no range
Dim sun As Integer = CreateLight("directional")
LightRange sun, 100
```

#### See also
[[CreateLight]] · [[Light.Reach]] · [[LightShadow]] · [[3d-scenes]]

## LightShadow {#ref-lightshadow}

{{signatures LightShadow}}

Turns the shadows of a directional, point or spot light on or off.

#### Parameters
- *light* — the handle of a directional, point or spot light.
- *on* — a `Boolean`: `True` turns the shadows on.
- *size* — the size of the shadow map in pixels, an `Integer` that is a power of two from 256 to 4096. The default is
  1024.
- *range* — the distance in metres that the shadows cover, a `Double` that defaults to 20. A range of 0 or less uses 20.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *light* is not a live light, is an ambient or hemisphere light,
  or *size* is not a power of two from 256 to 4096.

#### Remarks
- Shadows appear only while [[WorldShadows]] is on. Every mesh casts and receives shadows unless [[EntityShadow]] says
  otherwise.
- A directional light works out its shadows in a box around its position: *range* metres to each side, and 4 ×
  *range* metres in front and behind. Place it above the middle of the area that needs shadows.
- Point and spot lights cast shadows up to *range* metres away. A point light's shadow costs about six times as much as
  a spot light's.
- A larger *size* gives sharper shadows and costs more memory and time. A larger *range* covers more ground but blurs
  the shadows.
- The interpreter and the Node model mode check the values only.

#### Example
```basic
' A sun that casts shadows over the 20 m around it
WorldShadows True
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -50, 30, 0
LightShadow sun, True, 2048, 20
Print "shadows from light " & sun
```
```output
shadows from light 1
```

```basic runtime-error=5
' The size of a shadow map must be a power of two, such as 1024
Dim sun As Integer = CreateLight("directional")
LightShadow sun, True, 1000
```

#### See also
[[WorldShadows]] · [[EntityShadow]] · [[Light.CastShadows]] · [[3d-look]]

## Line {#ref-line}

{{signatures Line}}

Draws a straight line from one point to another, in the colour given. The line has the width that [[LineWidth]] sets.

#### Parameters
- *x1*, *y1* — the start point, in pixels, as `Double` values.
- *x2*, *y2* — the end point, in pixels, as `Double` values.
- *color* — the colour, in the form `&HRRGGBB` that [[RGB]] returns.

#### Errors
None.

#### Remarks
- Like the other drawing commands, `Line` opens the graphics screen when it is the first command to draw, and the screen
  is 640 by 360 pixels unless [[Screen]] set another size.
- The statement has no parentheses, as in `Line 10, 10, 300, 160, RGB(255, 0, 0)`.
- `Line Input` is a different statement that reads text. See [[LineInput]].
- The drawing commands are described in [[drawing-commands]].

#### Example
```basic graphics title="Lines of two widths"
' Line draws from the first point to the second; LineWidth sets the thickness
Screen 320, 180
Cls RGB(16, 24, 48)
LineWidth 6
Line 20, 20, 300, 160, RGB(255, 200, 0)
LineWidth 1
Line 300, 20, 20, 160, RGB(0, 200, 255)
Flip
```

#### QB mode
```syntax
Line [[Step] (*x1*, *y1*)]-[Step] (*x2*, *y2*) [, [*color*] [, [B | BF] [, *style*]]]
```
In a QB file, `LINE` draws on the screen of [[Screen]] in a palette colour.
- `B` draws the outline of the box with the two points as corners, and `BF` fills it.
- *style* is a 16-bit mask for dashed lines: pixel *k* is drawn when bit 15 − (*k* mod 16) is set.
- Without the first point, the line starts at the last point. `STEP` counts from the last point, and for the second
  point from the first.
- The example of [[Screen]] uses each form.

#### See also
[[LineWidth]] · [[PSet]] · [[Rect]] · [[Circle]] · [[drawing-commands]]

## LineInput {#ref-lineinput}

*Statement*

```syntax
Line Input [*prompt* (; | ,)] *variable*
LineInput [*prompt* (; | ,)] *variable*
```

Reads one whole line of text from the console into a `String` variable. The line may contain commas, quotes and leading
spaces, and none of them is special.

#### Parameters
- *prompt* — a string literal shown before the answer. The prompt is printed exactly as written, so no question mark is
  added.
- *variable* — a `String` variable, an array element or a field.

#### Remarks
- The two spellings `Line Input` and `LineInput` are the same statement.
- The line is echoed on the console after the prompt, as it is when you type. The line feed that ends the line is not
  stored.
- When the input has no more lines, the run stops at this statement with the stop reason `input_exhausted`.
- [[Input]] splits the line into fields at its commas and converts numbers. Use `LineInput` for text, and `Input` for
  numbers.
- In QB mode, `LINE INPUT #n, s$` reads the next line of the file opened as number *n* (see [[Open]]). A CR before the
  line end is dropped. Past the end it raises [[rt62]].
- The console is described in [[input]].

#### Errors
- Compile error WB2104 when the target is not a `String`.
- Compile error WB2014 when the target is not a variable, array element or field.

#### Example
```basic stdin="Ada, Lovelace\n  lead"
' Line Input reads the whole line, commas and leading spaces included
Dim name As String
Line Input "Name: "; name
Print "[" & name & "]"
Line Input name
Print "length " & Len(name)
```
```output
Name: Ada, Lovelace
[Ada, Lovelace]
  lead
length 6
```

A numeric target is a mistake; the compiler reports it:

```basic error=WB2104
Dim age As Integer
Line Input "Age: "; age
```

#### See also
[[Input]] · [[Print]] · [[input]]

## LineWidth {#ref-linewidth}

{{signatures LineWidth}}

Sets the width of lines and outlines, in pixels, for every drawing command that follows.

#### Parameters
- *w* — the width in pixels, as a `Double`.

#### Remarks
- The width applies to [[Line]] and to the outlines of shapes drawn with `False` as the last argument, such as
  `Rect x, y, w, h, color, False`.
- Values below 0.1 are raised to 0.1, and values above 64 are lowered to 64. A width that is not a number gives 1.
- `LineWidth` does not change filled shapes.
- The width stays until the next `LineWidth` call.

#### Errors
None.

#### Example
```basic graphics title="Outlines at width 4"
' LineWidth sets the thickness of lines and of outlines
Screen 320, 180
Cls RGB(16, 24, 48)
LineWidth 4
Rect 40, 40, 100, 60, RGB(255, 200, 0), False
LineWidth 1
Circle 240, 90, 30, RGB(80, 200, 120), False
Flip
```

#### See also
[[Line]] · [[Rect]] · [[Circle]] · [[drawing-commands]]

## List {#cls-list}

*Class*

```syntax
Dim *name* As New List(Of *T*)
Dim *name* As List(Of *T*) = New List(Of *T*)()
```

A `List` is a growing, ordered collection of items that all have the type *T*. The items keep the order in which they
were added, and each item has an index that counts from 0. `List` is part of the prelude, so a program can use it
without an `Import`. It is a generic class, described in [[generics]], and the collections of WasBas are described in
[[collections]].

A new list is empty. Add items with `Add` or `Insert`, read and change them with the index in parentheses, such as
`names(0)`, and remove them with `Remove`, `RemoveAt` or `RemoveAll`.

#### Remarks
- The storage grows by itself. It doubles when it is full, and starts with room for 8 items, so `Add` takes a constant
  time on average.
- `Insert`, `RemoveAt` and `Remove` move the items behind the change, so each takes time in proportion to the number of
  items. `IndexOf`, `Contains` and `Remove` search from the first item, so they also take time in proportion to the
  number of items. `Sort` takes time in proportion to *n* times the logarithm of *n*.
- An index outside the list raises runtime error 9 (Subscript out of range).
- The items of a list are compared with `=` for numbers and `String` values, and by reference for objects. A `TYPE`
  item is compared with its own `=` operator when it declares one, and field by field otherwise.
- `For Each` walks a list in the order of its items. See [[For]].

#### Example
```basic
' A List keeps its items in insertion order and grows as you add
Dim names As New List(Of String)
names.Add("Ada")
names.Add("Grace")
names.Insert(1, "Linus")
Print "count: " & names.Count
For Each who As String In names
    Print who
Next
Print "first: " & names(0)
```
```output
count: 3
Ada
Linus
Grace
first: Ada
```

#### See also
[[Map]] · [[Set]] · [[Queue]] · [[Stack]] · [[generics]] · [[collections]]

### List.New {#cls-list-new}

Creates an empty list. A `Dim` with `As New` does the same.

#### Parameters
None. The constructor has no arguments.

#### Returns
A new `List(Of T)` with no items.

#### Remarks
- Both spellings in the syntax box create an empty list. A variable of the list type holds a reference to its list, so
  two variables can name one list.

#### Example
```basic
' New creates an empty list; Dim with As New does the same
Dim empty As New List(Of Integer)
Dim other As List(Of Integer) = New List(Of Integer)()
Print "empty: " & empty.Count & ", other: " & other.Count
```
```output
empty: 0, other: 0
```

#### See also
[[List]] · [[List.Clear]]

### List.Add {#cls-list-add}

Appends an item at the end of the list.

#### Parameters
- *item* — the item to add. Its type is *T*.

#### Remarks
- The new item gets the index that is one more than the last index. `Count` goes up by one.
- The list grows when it is full, as the class overview describes.

#### Example
```basic
' Add appends at the end; the indexes count from 0
Dim scores As New List(Of Integer)
scores.Add(70)
scores.Add(85)
Print "total: " & (scores(0) + scores(1))
Print "count: " & scores.Count
```
```output
total: 155
count: 2
```

#### See also
[[List.Insert]] · [[List.Count]] · [[List]]

### List.Clear {#cls-list-clear}

Removes every item from the list and releases its storage. The list is empty afterwards and can be used again.

#### Remarks
- After `Clear`, `Count` is 0, and `Add` works as on a new list.

#### Example
```basic
' Clear empties the list; it can be filled again
Dim tags As New List(Of String)
tags.Add("a")
tags.Clear()
Print "count after Clear: " & tags.Count
tags.Add("b")
Print "first: " & tags(0)
```
```output
count after Clear: 0
first: b
```

#### See also
[[List.Remove]] · [[List.RemoveAll]] · [[List]]

### List.Contains {#cls-list-contains}

Tells whether an item equal to *item* is in the list.

#### Parameters
- *item* — the item to look for.

#### Returns
A `Boolean`: `True` when an equal item is in the list, `False` otherwise.

#### Remarks
- `Contains` is the same test as [[List.IndexOf]] with a result of -1 or more. Equality follows the rules of
  the class overview.

#### Example
```basic
' Contains tests for an equal item
Dim colours As New List(Of String)
colours.Add("red")
colours.Add("blue")
Print "blue: " & colours.Contains("blue")
Print "green: " & colours.Contains("green")
```
```output
blue: True
green: False
```

#### See also
[[List.IndexOf]] · [[List.Remove]] · [[List]]

### List.Count {#cls-list-count}

A read-only property that gives the number of items in the list.

#### Returns
An `Integer`, 0 or more.

#### Remarks
- The property has no setter. The number of items changes only with `Add`, `Insert`, `Remove`, `RemoveAt`, `RemoveAll`
  and `Clear`.
- The last item has the index `Count - 1`.

#### Example
```basic
' Count is the number of items; the last index is one less
Dim nums As New List(Of Integer)
Dim i As Integer
For i = 1 To 4
    nums.Add(i * i)
Next
Print "count: " & nums.Count
Print "last: " & nums(nums.Count - 1)
```
```output
count: 4
last: 16
```

#### See also
[[List.Add]] · [[List.Clear]] · [[List]]

### List.IndexOf {#cls-list-indexof}

Gives the index of the first item equal to *item*.

#### Parameters
- *item* — the item to look for.

#### Returns
An `Integer`: the index of the first equal item, counted from 0, or -1 when no item is equal.

#### Remarks
- The search starts at the first item and stops at the first match, so a repeated item gives the index of its first
  occurrence.

#### Example
```basic
' IndexOf gives the position of the first match, or -1
Dim tags As New List(Of String)
tags.Add("b")
tags.Add("a")
tags.Add("b")
Print "first b at " & tags.IndexOf("b")
Print "x at " & tags.IndexOf("x")
```
```output
first b at 0
x at -1
```

#### See also
[[List.Contains]] · [[List.Remove]] · [[List]]

### List.Insert {#cls-list-insert}

Puts an item in front of the item that has the index *index*. The items behind it move one index up.

#### Parameters
- *index* — the position of the new item, from 0 to `Count`. The position `Count` appends the item at the end.
- *item* — the item to insert.

#### Errors
Runtime error 9 (Subscript out of range) when *index* is less than 0 or greater than `Count`.

#### Remarks
- Inserting at 0 puts the item first, and inserting at `Count` puts it last, as `Add` does.

#### Example
```basic
' Insert puts an item at an index; the position Count appends
Dim queue As New List(Of String)
queue.Add("second")
queue.Insert(0, "first")
queue.Insert(queue.Count, "third")
For Each item As String In queue
    Print item
Next
```
```output
first
second
third
```

#### See also
[[List.Add]] · [[List.RemoveAt]] · [[List]]

### List.Item {#cls-list-item}

The default property of the list: the item at an index. `nums(i)` and `nums.Item(i)` are the same, and the property
can be read and written.

#### Parameters
- *index* — the index of the item, from 0 to `Count - 1`.

#### Returns
The item of type *T*.

#### Errors
Runtime error 9 (Subscript out of range) when *index* is less than 0 or not less than `Count`. Reading and writing both
raise it.

#### Remarks
- Writing to an index that exists replaces the item there. Writing to an index outside the list raises the same error.
- To add an item at the end, use [[List.Add]], not an index.

#### Example
```basic
' The item at an index can be read and written; nums(1) and nums.Item(1) are the same item
Dim nums As New List(Of Integer)
nums.Add(10)
nums.Add(20)
nums(1) = 25
nums.Item(0) += 5
Print "items: " & nums(0) & " and " & nums(1)
```
```output
items: 15 and 25
```

An index that is not in the list raises runtime error 9:

```basic runtime-error=9
Dim nums As New List(Of Integer)
nums.Add(10)
Print nums(1)
```

#### See also
[[List.Count]] · [[List.Add]] · [[List]] · [[arrays]]

### List.Remove {#cls-list-remove}

Removes the first item equal to *item*.

#### Parameters
- *item* — the item to remove.

#### Returns
A `Boolean`: `True` when an item was removed, `False` when no item was equal.

#### Remarks
- Only the first equal item goes. Other equal items stay in the list.
- The items behind the removed item move one index down.

#### Example
```basic
' Remove takes out the first equal item and reports whether it found one
Dim tags As New List(Of String)
tags.Add("b")
tags.Add("a")
tags.Add("b")
Print "removed: " & tags.Remove("b")
Print "removed: " & tags.Remove("z")
Print "items: " & tags(0) & tags(1) & ", count " & tags.Count
```
```output
removed: True
removed: False
items: ab, count 2
```

#### See also
[[List.RemoveAt]] · [[List.RemoveAll]] · [[List.Contains]] · [[List]]

### List.RemoveAll {#cls-list-removeall}

Removes every item for which a test function returns `True`.

#### Parameters
- *match* — a function that takes one item and returns a `Boolean`. A lambda is the usual form, such as
  `Function(w) Len(w) = 4`. See [[lambdas]].

#### Returns
An `Integer`: the number of items that were removed.

#### Remarks
- The function is called once for each item, in order from the first to the last. The items that stay keep their order.
- Removing items does not change the order of the others.

#### Example
```basic
' RemoveAll drops every item that the test picks and counts them
Dim words As New List(Of String)
words.Add("pear")
words.Add("fig")
words.Add("apple")
words.Add("kiwi")
Dim removed As Integer = words.RemoveAll(Function(w) Len(w) = 4)
Print "removed " & removed & ", left " & words.Count
Print "remaining: " & words(0) & " " & words(1)
```
```output
removed 2, left 2
remaining: fig apple
```

#### See also
[[List.Remove]] · [[List.Sort]] · [[lambdas]]

### List.RemoveAt {#cls-list-removeat}

Removes the item at an index. The items behind it move one index down.

#### Parameters
- *index* — the index of the item to remove, from 0 to `Count - 1`.

#### Errors
Runtime error 9 (Subscript out of range) when *index* is less than 0 or not less than `Count`.

#### Remarks
- `RemoveAt` removes the item at the index, while `Remove` removes the first item that is equal to a value.

#### Example
```basic
' RemoveAt takes out the item at an index; the others move up
Dim nums As New List(Of Integer)
nums.Add(1)
nums.Add(2)
nums.Add(3)
nums.RemoveAt(1)
For Each n As Integer In nums
    Print "item " & n
Next
```
```output
item 1
item 3
```

#### See also
[[List.Remove]] · [[List.Insert]] · [[List]]

### List.Sort {#cls-list-sort}

Sorts the items with a comparison function.

#### Parameters
- *compare* — a function that takes two items and returns an `Integer`. A negative result means that the first item comes
  before the second, 0 means that they are equal, and a positive result means that the first comes after the second.

#### Remarks
- The sort is stable: items that compare equal keep the order they had before the sort.
- The sort changes the list itself and returns nothing.
- A list with fewer than two items is not changed.

#### Example
```basic
' Sort orders the items by the comparison; equal lengths keep their order
Dim words As New List(Of String)
words.Add("pear")
words.Add("fig")
words.Add("apple")
words.Add("kiwi")
words.Sort(Function(p, q) Len(p) - Len(q))
For Each w As String In words
    Print w
Next
```
```output
fig
pear
kiwi
apple
```

#### See also
[[List.RemoveAll]] · [[List.ToArray]] · [[lambdas]]

### List.ToArray {#cls-list-toarray}

Copies the items into a new array.

#### Returns
An array of type *T* with the items in order. Its lower bound is 0, and its upper bound is `Count - 1`. An empty list gives
an empty array, with upper bound -1.

#### Remarks
- The array is a copy. Changing it does not change the list, and changing the list does not change the array.
- The arrays are described in [[arrays]].

#### Example
```basic
' ToArray gives a copy; changing the copy leaves the list alone
Dim nums As New List(Of Integer)
nums.Add(4)
nums.Add(7)
Dim arr() As Integer = nums.ToArray()
arr(0) = 99
Print "array: " & (UBound(arr) + 1) & " items, first " & arr(0)
Print "list still holds " & nums(0)
```
```output
array: 2 items, first 99
list still holds 4
```

#### See also
[[List.Sort]] · [[arrays]] · [[List]]

## LlmBackend {#ref-llmbackend}

*Function*

```syntax
LlmBackend()
```

Reports the engine in use for this run.

#### Parameters
None.

#### Returns
A `String` containing `WebGPU` when layers were offloaded, `WASM` for CPU inference, or `""` before a successful load.

#### Errors
None.

#### Remarks
Read it after [[LlmLoad]] or when [[LlmReady]] becomes true. A GPU run can still perform some operations on the CPU.

#### Example
```basic
If LlmLoad() Then Print LlmBackend()
```

#### See also
[[LlmReady]] · [[ai-models]]

## LlmBusy {#ref-llmbusy}

*Function*

```syntax
LlmBusy()
```

Tests whether a model is being loaded or a reply is being generated.

#### Parameters
None.

#### Returns
A `Boolean`. It stays true while the source chooser is open.

#### Errors
None.

#### Remarks
Use [[Flip]] or [[Sleep]] inside polling loops so that the browser can deliver updates.

#### Example
```basic
If LlmBusy() Then Print LlmText()
```

#### See also
[[LlmCancel]] · [[ai-models]]

## LlmCancel {#ref-llmcancel}

*Statement*

```syntax
LlmCancel
```

Cancels an active load or answer.

#### Parameters
None.

#### Returns
Nothing.

#### Errors
None.

#### Remarks
Cancelling generation keeps the model and the partial [[LlmText]]. Cancelling a load drops the new session. Cancelling an idle session has no effect.

#### Example
```basic
If LlmBusy() Then LlmCancel
```

#### See also
[[LlmUnload]] · [[ai-models]]

## LlmError {#ref-llmerror}

*Function*

```syntax
LlmError()
```

Reads the most recent session error.

#### Parameters
None.

#### Returns
A `String`. An empty result means there is no reported error.

#### Errors
None.

#### Remarks
Reasons include `declined`, `cancelled`, `no engine`, `invalid source`, `invalid GGUF`, `network`, `checksum`, `load failed`, `not loaded`, `invalid input`, `empty response`, `output limit` and `generation failed`. Starting a new operation clears the previous result.

#### Example
```basic
If Not LlmLoad() Then Print LlmError()
```

#### See also
[[LlmLoad]] · [[ai-models]]

## LlmGenerate {#ref-llmgenerate}

*Function*

```syntax
LlmGenerate(prompt [, maxTokens [, temperature [, instruction [, jsonMode]]]])
```

Generates one reply and waits while the browser works.

#### Parameters
- *prompt* is a nonempty string, up to 8000 UTF-16 units.
- *maxTokens* is an integer from 1 to 1024, default 128.
- *temperature* is a number from 0 to 2, default 0.6. Use 0 for greedy selection.
- *instruction* is an optional system message, up to 2000 UTF-16 units.
- *jsonMode* defaults to False. True requests a JSON object.

#### Returns
A `String` containing the answer so far, or `""` if the request was refused.

#### Errors
A busy session refuses a second operation and leaves the first one running. Other failures are reported by [[LlmError]].

#### Remarks
Check [[LlmError]] and validate structured output with [[JsonValid]] and [[JsonHas]]. The token limit can cut off a JSON object. Use [[LlmStart]] for animations.

#### Example
```basic
If LlmLoad() Then Print LlmGenerate("Name a moon of Mars.", 24, 0)
```

#### See also
[[LlmText]] · [[ai-models]]

## LlmLoad {#ref-llmload}

*Function*

```syntax
LlmLoad([source])
```

Loads a GGUF language model in the browser and waits for the result.

#### Parameters
The optional string *source* is `"auto"` for a choice, `"local"` for the file picker, or `"hf"` for LiquidAI LFM3 1.7B Q4_K_M. The repository name `"LiquidAI/LFM3-1.7B-GGUF"` also selects the pinned download. The default is `"auto"`.

#### Returns
A `Boolean` indicating success.

#### Errors
A busy session refuses a second operation and leaves the first one running. Other failures are reported by [[LlmError]].

#### Remarks
A new load releases the old session. A click is required to download or select a file, and only when no usable saved copy exists. The browser saves the pinned download once in IndexedDB and checks it once per page. A local file is not saved. See [[ai-models]] for device and memory limits.

#### Example
```basic
If LlmLoad("local") Then Print LlmBackend()
```

#### See also
[[LlmStartLoad]] · [[ai-models]]

## LlmProgress {#ref-llmprogress}

*Function*

```syntax
LlmProgress()
```

Reports loading progress for the current model.

#### Parameters
None.

#### Returns
A `Double` between 0 and 1.

#### Errors
None.

#### Remarks
The transfer accounts for up to 90 percent. A local file skips this step. Initialization finishes at 1. This value does not measure generated tokens.

#### Example
```basic
Print CInt(LlmProgress() * 100) & "%"
```

#### See also
[[LlmReady]] · [[ai-models]]

## LlmReady {#ref-llmready}

*Function*

```syntax
LlmReady()
```

Checks whether the session holds a loaded model.

#### Parameters
None.

#### Returns
A `Boolean`. A loaded model remains ready during generation.

#### Errors
None.

#### Remarks
Check [[LlmBusy]] as well before sending a new prompt.

#### Example
```basic
If LlmReady() Then Print LlmBackend()
```

#### See also
[[LlmLoad]] · [[ai-models]]

## LlmStart {#ref-llmstart}

*Function*

```syntax
LlmStart(prompt [, maxTokens [, temperature [, instruction [, jsonMode]]]])
```

Starts one streaming reply and returns immediately.

#### Parameters
- *prompt* is a nonempty string, up to 8000 UTF-16 units.
- *maxTokens* is an integer from 1 to 1024, default 128.
- *temperature* is a number from 0 to 2, default 0.6. Use 0 for greedy selection.
- *instruction* is an optional system message, up to 2000 UTF-16 units.
- *jsonMode* defaults to False. True requests a JSON object.

#### Returns
A `Boolean` indicating whether the request started.

#### Errors
A busy session refuses a second operation and leaves the first one running. Other failures are reported by [[LlmError]].

#### Remarks
Poll [[LlmText]] for the full text so far. The answer replaces the previous one. Only the supplied instruction and prompt are used, so keep any conversation history in BASIC.

#### Example
```basic
If LlmReady() Then Print LlmStart("Invent a star name.")
```

#### See also
[[LlmGenerate]] · [[ai-models]]

## LlmStartLoad {#ref-llmstartload}

*Function*

```syntax
LlmStartLoad([source])
```

Requests a model without blocking the frame loop.

#### Parameters
The optional string *source* is `"auto"` for a choice, `"local"` for the file picker, or `"hf"` for LiquidAI LFM3 1.7B Q4_K_M. The repository name `"LiquidAI/LFM3-1.7B-GGUF"` also selects the pinned download. The default is `"auto"`.

#### Returns
A `Boolean` indicating whether loading started.

#### Errors
A busy session refuses a second operation and leaves the first one running. Other failures are reported by [[LlmError]].

#### Remarks
Poll [[LlmProgress]] while [[LlmBusy]] is true. When it becomes false, read [[LlmReady]] and [[LlmError]].

#### Example
```basic
If LlmStartLoad() Then Print "Waiting for a model"
```

#### See also
[[LlmLoad]] · [[ai-models]]

## LlmText {#ref-llmtext}

*Function*

```syntax
LlmText()
```

Returns the current reply, including streamed partial text.

#### Parameters
None.

#### Returns
A `String`, initially empty.

#### Errors
None.

#### Remarks
Replace the displayed text on each poll. Treat generated material as untrusted text. Do not execute it or pass it directly to a service.

#### Example
```basic
If Not LlmBusy() Then Print LlmText()
```

#### See also
[[LlmStart]] · [[ai-models]]

## LlmUnload {#ref-llmunload}

*Statement*

```syntax
LlmUnload
```

Stops pending work and releases the model, worker, output and session status.

#### Parameters
None.

#### Returns
Nothing.

#### Errors
None.

#### Remarks
The player also releases the session at program exit. A verified download stays in the browser's IndexedDB, so the next load uses it with no question. A local file must be selected again.

#### Example
```basic
LlmUnload
```

#### See also
[[LlmCancel]] · [[ai-models]]

## LoadBfxr {#ref-loadbfxr}

{{signatures LoadBfxr}}

Loads an exported Bfxr patch as a sound handle.

#### Parameters
- *path* — project path starting with `assets/`.

#### Returns
An `Integer` handle for PlaySound or LoopSound.

#### Errors
Runtime error [[rt52]] for an invalid path or [[rt53]] for a missing, invalid or oversized file.

#### Remarks
Use one Bfxr patch per file. Save the JSON export, compact Bfxr string or complete bfxr.net share link as text. The player renders it locally once on load.

#### Example
```basic no-run
Dim fx As Integer = LoadBfxr("assets/comet.bfxr")
PlaySound fx
```

#### See also
[[Bfxr]] · [[PlaySound]] · [[FreeSound]] · [[sound]]

## LoadData {#ref-loaddata}

{{signatures LoadData}}

Gives the value that [[SaveData]] stored under *key*, or an empty `String` when there is none.

#### Parameters
- *key* — the name of the value.

#### Returns
A `String`.

#### Errors
- None.

#### Remarks
- In the IDE, the store is saved with the project, so a value is still there in the next run. A headless run, such as
  the agent's `run`, starts with an empty store.
- [[SaveData]] describes the store and its limit.

#### Example
```basic
' Count the runs; in the IDE the count goes up from run to run
Dim runs As Integer = CInt(Val(LoadData("runs"))) + 1
SaveData "runs", Str(runs)
Print "run " & runs
```
```output
run 1
```

#### See also
[[SaveData]] · [[DeleteData]] · [[Val]]

## LoadImage {#ref-loadimage}

{{signatures LoadImage}}

Loads an image file from the assets folder of the project and returns its handle. The program waits until the file is
loaded.

#### Parameters
- *path* — the path of the file. It must start with `assets/`, and it may name a subfolder, such as `assets/sprites/hero.png`.

#### Returns
An `Integer`: the handle of the image. Draw it with [[DrawImage]] or [[DrawSprite]], and free it with [[FreeImage]] when
you no longer need it.

#### Errors
- Runtime error 52 (Bad file name or number) when *path* does not start with `assets/`, or when a part of it starts with
  a dot or ends with a dot or a space.
- Runtime error 53 (File not found) when the file is missing or is not a picture that can be decoded.
- Runtime error 7 (Out of memory) when the program already holds 1024 images.

#### Remarks
- The handbook's examples read no image files. Its examples that need pictures make their own images with
  [[CreateImage]].
- A picture is loaded once. Load it before the frame loop, not in every frame.
- The images are described in [[images]].

#### Example
```basic runtime-error=53
' A missing file gives runtime error 53
Dim hero As Integer = LoadImage("assets/no-such-picture.png")
Print "loaded " & hero
```

A path that does not start with `assets/` gives runtime error 52:

```basic runtime-error=52
Dim hero As Integer = LoadImage("hero.png")
Print "loaded " & hero
```

#### See also
[[CreateImage]] · [[DrawImage]] · [[DrawSprite]] · [[FreeImage]] · [[images]]

## LoadMesh {#ref-loadmesh}

{{signatures LoadMesh}}

Loads a 3D model from the assets folder of the project and returns the handle of the whole model. The program waits
until the file is loaded.

#### Parameters
- *path* — the path of the file. It must start with `assets/` and end in one of these formats:
  - `.glb`, and `.gltf` when the file holds all its data inside it;
  - `.obj`, without its `.mtl` material file;
  - `.stl`, binary or text.

#### Returns
An `Integer`: the handle of the model, a new top-level entity.

#### Errors
- Compile error [[WB6006]] when *path* is a string literal with another extension.
- Runtime error [[rt52]] (Bad file name or number) when *path* does not start with `assets/`, when a part of it starts
  with a dot or ends with a dot or a space, or when a path in a variable has another extension.
- Runtime error [[rt53]] (File not found) when the file is missing or cannot be decoded.
- Runtime error [[rt73]] (Advanced feature unavailable) when the model needs Draco or KTX2 compression or another glTF
  extension that WasBas lacks, or when a `.gltf` file refers to other files. Meshopt compression works.
- Runtime error [[rt7]] (Out of memory) when 50,000 entities are live.

#### Remarks
- The parts of the model hang below the model entity. [[FindChild]] reaches a part by its name, and [[Animate]] plays
  the model's clips.
- Each `LoadMesh` makes a new, separate model. [[CopyEntity]] makes cheaper copies that share the geometry.
- Many model files face +Z. Turn such a model by a yaw of 180 degrees, so that its front faces -Z like every entity.
- The look builtins, such as [[EntityColor]], change every mesh of the model.
- A model takes a body with [[AddBody]] when it has geometry. In the browser, a model without usable geometry raises
  runtime error [[rt5]] there.
- Gallery previews load bundled assets from memory, even in a read-only workspace. Missing assets still raise error 53.
- The interpreter and the Node model mode check the path and that the file exists, then make an empty model without
  parts or clips. The handbook's checker has no asset files, so every load stops with 53 there.

#### Example
```basic no-run
' Load a ship, turn its front to -Z and play its first clip
Dim ship As Integer = LoadMesh("assets/ship.glb")
TurnEntity ship, 0, 180, 0
If AnimationCount(ship) > 0 Then Animate ship, 0
Print "ship " & ship & " has " & AnimationCount(ship) & " clips"
```

```basic runtime-error=53
' The checker has no asset files, so the file is not found
Dim ship As Integer = LoadMesh("assets/ship.glb")
```

```basic runtime-error=52
' An asset name starts with assets/
Dim ship As Integer = LoadMesh("ship.glb")
```

#### See also
[[FindChild]] · [[Animate]] · [[CopyEntity]] · [[Mesh.Load]] · [[3d-look]]

## LoadMidi {#ref-loadmidi}

{{signatures LoadMidi}}

Loads a Standard MIDI File (0 or 1) as a sound handle.

#### Parameters
- *path* — project path starting with `assets/`.

#### Returns
An `Integer` handle for PlaySound or LoopSound.

#### Errors
Runtime error [[rt52]] for an invalid path or [[rt53]] for a missing, invalid or oversized file.

#### Remarks
Night Train includes a multitrack score. The player follows tempo changes and uses its own synth bank. A pitch change also changes playback speed.

#### Example
```basic no-run
Dim song As Integer = LoadMidi("assets/night-train.mid")
LoopSound song, 0.7
Sleep 5000
FreeSound song
```

#### See also
[[MidiMessage]] · [[LoopSound]] · [[SoundPosition]] · [[sound]]

## LoadMod {#ref-loadmod}

{{signatures LoadMod}}

Loads an Amiga tracker module as a sound handle.

#### Parameters
- *path* — project path starting with `assets/`.

#### Returns
An `Integer` handle for PlaySound or LoopSound.

#### Errors
Runtime error [[rt52]] for an invalid path or [[rt53]] for a missing, invalid or oversized file.

#### Remarks
Try the file in Copper Tide. The player renders patterns and samples as it goes. Query the order and row for visual cues.

#### Example
```basic no-run
Dim song As Integer = LoadMod("assets/copper-bars.mod")
PlaySound song, 0.6
```

#### See also
[[ModOrder]] · [[ModRow]] · [[LoopSound]] · [[sound]]

## LoadSound {#ref-loadsound}

{{signatures LoadSound}}

Loads a sound file from the assets folder of the project and returns its handle. The program waits until the file is
loaded.

#### Parameters
- *path* — the path of the file. It must start with `assets/`, and it may name a subfolder, such as `assets/sounds/hit.wav`.

#### Returns
An `Integer`: the handle of the sound. Play it with [[PlaySound]], stop it with [[StopSound]], and free it with
[[FreeSound]] when you no longer need it.

#### Errors
- Runtime error 52 (Bad file name or number) when *path* does not start with `assets/`, or when a part of it starts with
  a dot or ends with a dot or a space.
- Runtime error 53 (File not found) when the file is missing or cannot be decoded.

#### Remarks
- The sound is loaded once. Load it before the game loop, and play it from there.
- The tones of [[Sound]] and [[Beep]] need no loaded sound.
- The sound system is described in [[sound]].

#### Example
```basic runtime-error=53
' A missing file gives runtime error 53
Dim hit As Integer = LoadSound("assets/no-such-sound.wav")
Print "loaded " & hit
```

#### See also
[[PlaySound]] · [[StopSound]] · [[FreeSound]] · [[sound]]

## LoadTexture {#ref-loadtexture}

{{signatures LoadTexture}}

Loads a picture file from the assets folder of the project as a texture and returns its handle. The program waits until
the file is loaded.

#### Parameters
- *path* — the path of the file. It must start with `assets/`, and it may name a subfolder, such as
  `assets/textures/wood.png`.

#### Returns
An `Integer` texture handle. Texture handles have their own count, separate from entity handles, starting at 1.

#### Errors
- Runtime error [[rt52]] (Bad file name or number) when *path* does not start with `assets/`, or when a part of it
  starts with a dot or ends with a dot or a space.
- Runtime error [[rt53]] (File not found) when the file is missing, cannot be decoded as a picture, or is wider or
  taller than 4096 pixels.
- Runtime error [[rt7]] (Out of memory) when 1,024 textures are live.

#### Remarks
- It reads the picture files that [[LoadImage]] reads.
- Row 0 of the picture is the top of the texture. Pixels that are more than half transparent are cut out of the
  surface; [[EntityAlpha]] gives these cut-outs soft edges.
- Load a texture once, before the frame loop. [[EntityTexture]] puts it on entities, and [[TextureRepeat]] tiles it.
- The interpreter and the Node model mode check the path and that the file exists, then return a texture handle. The
  handbook's checker has no asset files, so every load stops with 53 there.

#### Example
```basic runtime-error=53
' The checker has no asset files, so the file is not found
Dim wood As Integer = LoadTexture("assets/wood.png")
```

```basic no-run
' A wooden floor, its texture repeated 10 times each way
Dim wood As Integer = LoadTexture("assets/wood.png")
TextureRepeat wood, 10, 10
Dim floor As Integer = CreatePlane()
ScaleEntity floor, 20, 1, 20
EntityTexture floor, wood
```

#### See also
[[CreateTexture]] · [[EntityTexture]] · [[FreeTexture]] · [[3d-look]]

## Locate {#ref-locate}

{{signatures Locate}}

Moves the text cursor to a row and a column of the text screen. The next `Print` starts at that position.

#### Parameters
- *row* — the row, counted from 1 at the top. The value -1 keeps the current row.
- *col* — the column, counted from 1 at the left. The value -1 keeps the current column.

#### Errors
Runtime error 5 (Illegal function call) when *row* or *col* is outside the screen, and the cursor does not move. The
screen has 80 columns and 25 rows by default, and [[Width]] changes its size.

#### Remarks
- Both arguments are optional. `Locate 5` moves to row 5 and keeps the column, and `Locate , 10` moves to column 10 and
  keeps the row.
- The position matters on the text screen, but the text that `Print` writes to the output is the same wherever the
  cursor is.
- The screen is described in [[screen]].

#### Example
```basic
' Locate moves the cursor; the text is printed where the cursor is
Locate 3, 10
Print "here"
```
```output
here
```

A row outside the screen raises runtime error 5:

```basic runtime-error=5
Locate 0, 1
Print "never"
```

#### See also
[[Color]] · [[Width]] · [[Print]] · [[screen]]

## Lof {#ref-lof}

*Function*

```syntax
Lof(*n*)
```

In QB mode, gives the length of the open file number *n* in characters (UTF-16 units). For a file open for writing,
the length includes the text written so far.

#### Parameters
- *n* — the file number of [[Open]].

#### Returns
A whole number.

#### Errors
- Runtime error 52 (Bad file name or number) when *n* is not an open file. See [[rt52]].

#### Remarks
- `PRINT #` ends a line with one character, LF. QBasic writes CR and LF, so its lengths are larger by one per line.

#### Example
```basic
'$DIALECT: QB
' Two lines of 3 characters plus their line ends make 8
OPEN "n.txt" FOR OUTPUT AS #1
PRINT #1, "abc"
PRINT #1, "def"
PRINT "while writing" + STR$(LOF(1))
CLOSE #1
```
```output
while writing 8
```

#### See also
[[Open]] · [[Eof]]

## Log {#ref-log}

{{signatures Log}}

Returns the natural logarithm of *x*: the power to which *e* (about 2.71828) must be raised to give *x*.

#### Parameters
- *x* — a positive number, as a `Double`. An `Integer` argument is converted to `Double`.

#### Returns
A `Double`.

#### Errors
Runtime error 5 (Illegal function call) when *x* is 0, negative or not a number.

#### Remarks
- `Log(1)` is 0, and `Log` is the inverse of [[Exp]], up to rounding.
- For a logarithm to another base, divide by the logarithm of that base: `Log(x) / Log(10)` is the base-10 logarithm.

#### Example
```basic
' Log is the natural logarithm; Log(1) is 0
Print "Log(1) = " & Log(1)
Print "Log(10) to three places: " & Int(Log(10) * 1000) / 1000
Print "Log(Exp(3)) rounds to " & CInt(Log(Exp(3)))
```
```output
Log(1) = 0
Log(10) to three places: 2.302
Log(Exp(3)) rounds to 3
```

A value of zero has no logarithm:

```basic runtime-error=5
Print Log(0)
```

#### See also
[[Exp]] · [[Sqr]] · [[math]]

## Long {#ref-long}

*Type*

```syntax
Dim *name* As Long [= *value*]
```

A 64-bit whole number. Its values run from -9223372036854775808 to 9223372036854775807. A new `Long` variable starts as 0.

#### Remarks
- Arithmetic on `Long` values wraps around at the limits, as on `Integer` values, unless `Option Checked On` is in effect.
  With `Option Checked On`, an overflow raises runtime error 6 (Overflow).
- A whole-number literal that does not fit in an [[Integer]] is a `Long`, so `Dim big As Long = 3000000000` needs no
  other form.
- An arithmetic operation that mixes `Integer` and `Long` values uses `Long`.
- [[CLng]] converts a value to `Long` and rounds half to even. A value outside the range of `Long` raises runtime error
  6 (Overflow).

#### Example
```basic
' A Long holds values beyond the Integer range
Dim big As Long = 3000000000
Print "double: " & big * 2
Print "as Integer: " & CInt(big / 1000)
```
```output
double: 6000000000
as Integer: 3000000
```

#### See also
[[Integer]] · [[Double]] · [[CLng]] · [[types]]

## LookAt {#ref-lookat}

{{signatures LookAt}}

Turns an entity so that its front (-Z) faces the world point *x*, *y*, *z*.

#### Parameters
- *entity* — the handle of an entity.
- *x*, *y*, *z* — the world point in metres, `Double` values.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- It works for every kind of entity: cameras, lights, meshes and models alike. Every entity faces -Z.
- The entity stays upright, without roll.
- The point is in world coordinates, also for an entity with a parent.
- `LookAt` turns the entity once. To follow a moving target, call it in every frame. [[PointEntity]] aims at another
  entity.
- Straight up or straight down, the direction of the yaw is not defined. For a view straight down, use
  [[RotateEntity]] with a pitch of -90.
- The interpreter and the Node model mode compute the rotation exactly as the browser does.

#### Example
```basic
' A camera up and in front of the origin looks down at it
Dim cam As Integer = CreateCamera()
PositionEntity cam, 0, 5, 5
LookAt cam, 0, 0, 0
Print "pitch " & CLng(EntityPitch(cam)) & ", yaw " & CLng(EntityYaw(cam))
```
```output
pitch -45, yaw 0
```

#### See also
[[PointEntity]] · [[RotateEntity]] · [[EntityPitch]] · [[3d-scenes]]

## Loop {#ref-loop}

*Keyword*

```syntax
Do {While | Until} *condition*
    *statements*
Loop

Do
    *statements*
Loop {While | Until} *condition*
```

Ends a `Do` block. The `Loop` line may hold the condition that decides whether the block repeats, and a `Loop` without
a condition makes the block repeat until an `Exit Do` leaves it.

#### Remarks
- A condition may stand at the `Do` or at the `Loop`, but not at both. A second condition is compile error WB1016.
- `Loop While` and `Loop Until` test after each pass, so the body runs at least once. `Do While` and `Do Until` test
  before each pass, so it may not run at all.
- A `Loop` that does not close a `Do` is compile error WB1014. A `Do` without a `Loop` is compile error WB1013.
- The loops are described in [[loops]].

#### Errors
- Compile error WB1016 when a `Do` loop has a condition at both ends.
- Compile error WB1013 when a `Do` has no matching `Loop`.
- Compile error WB1014 when a `Loop` has no open `Do`.

#### Example
```basic
' The test after Loop runs at the bottom, so the body always runs once
Dim n As Integer
Do
    n += 1
    Print "pass " & n
Loop Until n = 3
```
```output
pass 1
pass 2
pass 3
```

#### See also
[[Do]] · [[Exit]] · [[Continue]] · [[loops]]

## LoopSound {#ref-loopsound}

{{signatures LoopSound}}

Repeats a loaded sound from beginning to end without waiting for a frame.

#### Parameters
- *snd* — a live handle from [[LoadSound]].
- *volume* — gain from 0 to 4, default 1.
- *pan* — stereo position from −1 to 1, default 0.
- *pitch* — playback rate from 0.25 to 4, default 1.

#### Errors
An invalid handle raises runtime error [[rt5]]. The other arguments are clamped as for [[PlaySound]].

#### Remarks
Each call starts a voice in the shared pool of 32. The oldest voice can be displaced.
[[StopSound]], [[FreeSound]] and the end of the run stop loops. Use a file with matching ends.

#### Example
```basic no-run
' Use the file in the PULSE 128 example.
Dim track As Integer = LoadSound("assets/halo.wav")
LoopSound track, 0.7
Sleep 15000
FreeSound track
```

#### See also
[[SoundLevel]] · [[PlaySound]] · [[sound]]

## LTrim {#ref-ltrim}

{{signatures LTrim}}

Returns the text without its leading spaces. `LTrim$` is the same builtin.

#### Parameters
- *s* — the text to trim.

#### Returns
A `String`: *s* without the spaces at its start. A text of spaces only gives the empty string.

#### Errors
None.

#### Remarks
- Only the space character (code 32) is removed. Tabs and other whitespace stay.
- The trailing spaces at the end stay. [[RTrim]] removes them, and [[Trim]] removes both kinds.

#### Example
```basic
' LTrim removes the spaces at the start only
Dim padded As String = "   WasBas   "
Print "[" & LTrim(padded) & "]"
Print "[" & Trim(padded) & "]"
```
```output
[WasBas   ]
[WasBas]
```

#### See also
[[RTrim]] · [[Trim]] · [[Len]] · [[strings]]
