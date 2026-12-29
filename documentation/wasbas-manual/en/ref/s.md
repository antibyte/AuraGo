---
id: reference-s
title: SaveData to System
summary: The keywords, builtins, types and prelude classes from SaveData to System, with their forms, rules and examples.
---

This part of the reference covers every keyword, builtin and prelude class whose name starts with S. Each entry gives the form, the rules and an example.

## String interpolation {#string-interpolation}

Write `$"fps {fps:F2}"` to insert a value into text. The optional format after `:` is passed to `Format`. Use `{{` and `}}` for literal braces.

```basic
Dim fps As Double = 12.5
Print $"fps {fps:F2}"
```
```output
fps 12.50
```

## SaveData {#ref-savedata}

{{signatures SaveData}}

Stores the text *value* under the name *key* in the program's store. A value stored earlier under the same key is
replaced.

#### Parameters
- *key* — the name, 1 to 64 characters.
- *value* — the text to store. Store a number with [[Str]], and read it back with [[Val]].

#### Errors
- Runtime error 5 (Illegal function call) when *key* is empty or longer than 64 characters. See [[rt5]].
- Runtime error 61 (Disk full) when the store would hold more than 1,048,576 characters in all. See [[rt61]].

#### Remarks
- **One store per project.** It holds these values and the files of [[Open]] in QB mode. The limit counts keys, values, file
  names and file texts together.
- **Saving in the IDE.** While the program runs and when it ends, the runner sends the store to AuraGo. AuraGo keeps it in
  `.wasbas/save/store.json` inside the project folder, and the next run starts with it. On a read-only desktop, the store is not saved.
- **Runs that keep nothing.** A headless run, an example preview and the agent's `run` start with an empty store and keep nothing.
- **Both dialects.** `SaveData`, [[LoadData]] and [[DeleteData]] work in both dialects.

#### Example
```basic
' A high score that survives the end of the program
Dim best As Integer = CInt(Val(LoadData("best")))
Dim score As Integer = 420
If score > best Then
    SaveData "best", Str(score)
    Print "new best: " & score
End If
```
```output
new best: 420
```

#### See also
[[LoadData]] · [[DeleteData]] · [[Open]] · [[rt61]]

## SByte {#ref-sbyte}

*Type*

```syntax
Dim *name* As SByte [= *value*]
```

An 8-bit whole number with a sign. Its values run from -128 to 127. A new `SByte` variable starts as 0.

#### Remarks
- Arithmetic on two `SByte` values gives an `SByte` and wraps around at the limits: 100 + 100 is -56, and the
  negation of -128 is -128 again. With `Option Checked On`, an overflow raises runtime error [[rt6]] instead.
- With a wider type on the other side, the result has the wider type. An `SByte` and a [[Byte]] give a [[Short]].
- Convert a wider value with [[CSByte]]. [[Byte]] describes the rules that all small whole-number types share.

#### Example
```basic
' SByte arithmetic wraps around at -128 and 127
Dim s As SByte = 100
Print s + s
Dim m As SByte = -128
Print -m
```
```output
-56
-128
```

#### See also
[[CSByte]] · [[Byte]] · [[Short]] · [[types]]

## ScaleEntity {#ref-scaleentity}

{{signatures ScaleEntity}}

Sets the scale of an entity along its own X, Y and Z axes.

#### Parameters
- *entity* — the handle of an entity.
- *x*, *y*, *z* — the scale factors, `Double` values. 1 is the original size, and 2 doubles it.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- The scale replaces the old one. A cube of 1 m scaled by 4, 2, 0.2 becomes a wall 4 m wide, 2 m high and 0.2 m thick.
- The scale applies to everything below the entity too, including the distances to its children.
- [[MoveEntity]] distances are not scaled.
- The collider of a body keeps the size it had at [[AddBody]]. Scale an entity before you give it a body.
- A negative value mirrors the entity.
- The interpreter and the Node model mode compute the scale exactly as the browser does.

#### Example
```basic
' Scaling a truck by 2 also doubles the distance to its wheel
Dim truck As Integer = CreatePivot()
Dim wheel As Integer = CreateCylinder()
EntityParent wheel, truck, False
PositionEntity wheel, 3, 0, 0
ScaleEntity truck, 2, 2, 2
Print "wheel at world x " & EntityX(wheel, True)
```
```output
wheel at world x 6
```

#### See also
[[PositionEntity]] · [[RotateEntity]] · [[Entity.Scale]] · [[3d-scenes]]

## Scene {#cls-scene}

*Class*

```syntax
Dim *name* As Scene
```

The result of [[Describe]] and of a [[StartDescribe]] job: the objects, the pieces of text, and the background and the style of the picture.

#### Remarks
- The model is asked only for the parts named in the call. A part that is missing from its answer is empty: its list is empty and its text is `""`.
- Reading the members does not call the model again.
- A scene keeps at most 256 objects and at most 256 texts. Further objects or texts that the model gives are dropped.
- If a program declares its own class named `Scene`, the program's class wins. The AI procedures still work, but their result cannot be stored in a variable declared with that name: the compiler reports WB2104, a type mismatch between two types of the same name. For example, `Dim d As Scene = Describe(img)` fails, while `Describe(img).Objects.Count` compiles. Give the own class another name.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim sc As Scene = Describe(pic, "scene")
Print sc.Background & " / " & sc.Style
```

#### See also
[[Describe]] · [[SceneObject]] · [[SceneText]]

### Scene.New {#cls-scene-new}

```syntax
Dim *name* As New Scene()
```

The constructor. It sets [[Scene.Objects]] and [[Scene.Texts]] to empty lists. [[Describe]] returns finished results, so a program rarely calls it. The class name is known only in a program that also uses [[Describe]] or [[StartDescribe]] (or another AI procedure).

#### Example
```basic no-run
Dim sc As New Scene()
Print "objects " & sc.Objects.Count & ", texts " & sc.Texts.Count
If sc.Objects.Count > 0 Then sc = Describe(LoadImage("assets/kitchen.jpg"))
```

#### See also
[[Scene]]

### Scene.Objects {#cls-scene-objects}

```syntax
*scene*.Objects
```

A `List(Of SceneObject)`: the objects that the model found, in the order that it gave them. It is empty when nothing was found or the answer has no objects. At most 256 objects are kept; further objects that the model gives are dropped.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim sc As Scene = Describe(pic, "objects")
For Each o In sc.Objects
    Print o.Name & " " & o.X & " " & o.Y
Next
```

#### See also
[[SceneObject]] · [[Scene.Texts]] · [[Describe]]

### Scene.Texts {#cls-scene-texts}

```syntax
*scene*.Texts
```

A `List(Of SceneText)`: the pieces of text that the model read in the picture. It is empty when nothing was read or the answer has no text. At most 256 texts are kept; further texts that the model gives are dropped.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/sign.png")
Dim sc As Scene = Describe(pic, "text")
For Each tx In sc.Texts
    Print tx.Text
Next
```

#### See also
[[SceneText]] · [[Scene.Objects]] · [[Describe]]

### Scene.Background {#cls-scene-background}

```syntax
*scene*.Background
```

A `String`: the background of the picture as the model names it. It is `""` when the answer has no scene part or the model named none. It is for display only.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim sc As Scene = Describe(pic, "scene")
Print "background: " & sc.Background
```

#### See also
[[Scene.Style]] · [[Describe]]

### Scene.Style {#cls-scene-style}

```syntax
*scene*.Style
```

A `String`: the style of the picture as the model names it. It is `""` when the answer has no scene part or the model named none. It is for display only.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim sc As Scene = Describe(pic, "scene")
Print "style: " & sc.Style
```

#### See also
[[Scene.Background]] · [[Describe]]

## SceneObject {#cls-sceneobject}

*Class*

```syntax
Dim *name* As SceneObject
```

One object of a [[Scene]]: its name, its box in whole pixels of the picture, its score, its main colour and its outline.

#### Remarks
- The box is given by [[SceneObject.X]], [[SceneObject.Y]], [[SceneObject.Width]] and [[SceneObject.Height]]. The box lies inside the picture.
- An object without a mask has an empty [[SceneObject.Outline]].
- [[SceneObject.Score]] is for display only.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim sc As Scene = Describe(pic, "objects")
For Each o In sc.Objects
    Print o.Name & " " & o.Width & " x " & o.Height & " " & o.Color
Next
```

#### See also
[[Scene]] · [[SceneText]] · [[Describe]]

### SceneObject.Name {#cls-sceneobject-name}

```syntax
*object*.Name
```

A `String`: the name of the object as the model gives it.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim sc As Scene = Describe(pic, "objects")
If sc.Objects.Count > 0 Then Print sc.Objects.Item(0).Name
```

#### See also
[[SceneObject]] · [[SceneObject.Color]]

### SceneObject.X {#cls-sceneobject-x}

```syntax
*object*.X
```

An `Integer`: the X position of the left edge of the box, in whole pixels of the picture as it was given to [[Describe]]. It is between 0 and the width of the picture.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim sc As Scene = Describe(pic, "objects")
If sc.Objects.Count > 0 Then Print "x " & sc.Objects.Item(0).X
```

#### See also
[[SceneObject.Y]] · [[SceneObject.Width]]

### SceneObject.Y {#cls-sceneobject-y}

```syntax
*object*.Y
```

An `Integer`: the Y position of the box, in whole pixels of the picture as it was given to [[Describe]]. It is between 0 and the height of the picture.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim sc As Scene = Describe(pic, "objects")
If sc.Objects.Count > 0 Then Print "y " & sc.Objects.Item(0).Y
```

#### See also
[[SceneObject.X]] · [[SceneObject.Height]]

### SceneObject.Width {#cls-sceneobject-width}

```syntax
*object*.Width
```

An `Integer`: the width of the box in whole pixels, at least 0. X plus Width is never more than the width of the picture.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim sc As Scene = Describe(pic, "objects")
If sc.Objects.Count > 0 Then Print "width " & sc.Objects.Item(0).Width
```

#### See also
[[SceneObject.Height]] · [[SceneObject.X]]

### SceneObject.Height {#cls-sceneobject-height}

```syntax
*object*.Height
```

An `Integer`: the height of the box in whole pixels, at least 0. Y plus Height is never more than the height of the picture.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim sc As Scene = Describe(pic, "objects")
If sc.Objects.Count > 0 Then Print "height " & sc.Objects.Item(0).Height
```

#### See also
[[SceneObject.Width]] · [[SceneObject.Y]]

### SceneObject.Score {#cls-sceneobject-score}

```syntax
*object*.Score
```

A `Double`: the score that the model gave the object. It is for display only. After a Describe, [[AiConfidence]] is the mean of the scores of all objects.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim sc As Scene = Describe(pic, "objects")
If sc.Objects.Count > 0 Then Print "score " & sc.Objects.Item(0).Score
```

#### See also
[[AiConfidence]] · [[SceneObject]]

### SceneObject.Color {#cls-sceneobject-color}

```syntax
*object*.Color
```

A `String`: the main colour of the object as the model names it. It is `""` when the model names none.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim sc As Scene = Describe(pic, "objects")
If sc.Objects.Count > 0 Then Print "colour " & sc.Objects.Item(0).Color
```

#### See also
[[SceneObject.Name]] · [[SceneObject]]

### SceneObject.Outline {#cls-sceneobject-outline}

```syntax
*object*.Outline
```

A `Vec2()` array: the outline of the object as points in pixels of the picture, in the order that the model gave them. It is an empty array when the model gave no outline. An outline keeps at most 4096 points; further points that the model gives are dropped. The points are not rounded, so their X and Y parts can be fractions.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim sc As Scene = Describe(pic, "objects")
If sc.Objects.Count > 0 Then
    Dim o As SceneObject = sc.Objects.Item(0)
    If UBound(o.Outline) >= 0 Then Print "first point " & o.Outline(0).X & ", " & o.Outline(0).Y
End If
```

#### See also
[[Vec2]] · [[SceneObject]] · [[ImagePixels]]

## SceneText {#cls-scenetext}

*Class*

```syntax
Dim *name* As SceneText
```

One piece of text that the model read in a picture: its text, its box and its score.

#### Remarks
- Reading text works for Latin script. A word may be split into two pieces.
- [[SceneText.Text]] is model output. See [[Transcript]] for how a program treats it.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/sign.png")
Dim sc As Scene = Describe(pic, "text")
For Each tx In sc.Texts
    Print tx.Text & " at " & tx.X & ", " & tx.Y
Next
```

#### See also
[[Scene]] · [[Scene.Texts]] · [[Describe]]

### SceneText.Text {#cls-scenetext-text}

```syntax
*text*.Text
```

A `String`: the text as the model read it.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/sign.png")
Dim sc As Scene = Describe(pic, "text")
If sc.Texts.Count > 0 Then Print sc.Texts.Item(0).Text
```

#### See also
[[SceneText]] · [[SceneText.Score]]

### SceneText.X {#cls-scenetext-x}

```syntax
*text*.X
```

An `Integer`: the X position of the left edge of the box, in whole pixels of the picture as it was given to [[Describe]].

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/sign.png")
Dim sc As Scene = Describe(pic, "text")
If sc.Texts.Count > 0 Then Print "x " & sc.Texts.Item(0).X
```

#### See also
[[SceneText.Y]] · [[SceneText.Width]]

### SceneText.Y {#cls-scenetext-y}

```syntax
*text*.Y
```

An `Integer`: the Y position of the box, in whole pixels of the picture as it was given to [[Describe]].

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/sign.png")
Dim sc As Scene = Describe(pic, "text")
If sc.Texts.Count > 0 Then Print "y " & sc.Texts.Item(0).Y
```

#### See also
[[SceneText.X]] · [[SceneText.Height]]

### SceneText.Width {#cls-scenetext-width}

```syntax
*text*.Width
```

An `Integer`: the width of the box in whole pixels, at least 0.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/sign.png")
Dim sc As Scene = Describe(pic, "text")
If sc.Texts.Count > 0 Then Print "width " & sc.Texts.Item(0).Width
```

#### See also
[[SceneText.Height]] · [[SceneText.X]]

### SceneText.Height {#cls-scenetext-height}

```syntax
*text*.Height
```

An `Integer`: the height of the box in whole pixels, at least 0.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/sign.png")
Dim sc As Scene = Describe(pic, "text")
If sc.Texts.Count > 0 Then Print "height " & sc.Texts.Item(0).Height
```

#### See also
[[SceneText.Width]] · [[SceneText.Y]]

### SceneText.Score {#cls-scenetext-score}

```syntax
*text*.Score
```

A `Double`: the score that the model gave the text. It is for display only.

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/sign.png")
Dim sc As Scene = Describe(pic, "text")
If sc.Texts.Count > 0 Then Print "score " & sc.Texts.Item(0).Score
```

#### See also
[[SceneText.Text]] · [[SceneText]]

## Screen {#ref-screen}

{{signatures Screen}}

Opens the graphics screen at *w* by *h* pixels and clears it. From then on, drawing commands paint on this screen, and the text console gives way to it. `Print` output still reaches the console panel.

#### Parameters
- *w* — the width in pixels, from 16 to 2048.
- *h* — the height in pixels, from 16 to 2048.

#### Errors
Runtime error 5 (Illegal function call) when *w* or *h* is outside 16 to 2048. The screen still opens and is cleared, but it keeps the size it had before. See [[rt5]].

#### Remarks
- A program that never calls `Screen` gets a screen of 640 by 360 pixels when it first draws. [[ScreenWidth]] and [[ScreenHeight]] report that size until `Screen` changes it.
- A second `Screen` resizes the screen and clears it again.
- Pixel coordinates count from 0 at the top left corner.
- Drawing paints a frame that nobody sees yet. To show each frame of an animation, call [[Flip]] once per frame. Until the first `Flip`, the picture shows without one.
- [[Cls]] clears the screen to a colour without changing its size.

#### Example
```basic graphics frames=1 title="A circle on a dark blue screen"
' Open a small screen, clear it to dark blue and draw a yellow circle
Screen 320, 180
Cls RGB(16, 24, 48)
Circle 160, 90, 60, RGB(255, 200, 0)
```

A size outside the limits is a runtime error, and the program stops there.

```basic runtime-error=5
' 8 is below the minimum of 16, so the size is refused
Screen 8, 200
```

#### QB mode
In a QB file, `SCREEN` *mode* opens one of QBasic's graphics modes. The drawing statements then take palette indexes,
not [[RGB]] colours.

| Mode | Size | Colours | Text rows × columns |
|---|---|---|---|
| 0 | the text console | 16 | 25 × 80 |
| 1 | 320 × 200 | 4 | 25 × 40 |
| 2 | 640 × 200 | 2 | 25 × 80 |
| 7 | 320 × 200 | 16 | 25 × 40 |
| 9 | 640 × 350 | 16 | 25 × 80 |
| 12 | 640 × 480 | 16 | 30 × 80 |
| 13 | 320 × 200 | 256 | 25 × 40 |

- **A fresh start.** Every `SCREEN` with a graphics mode starts fresh:
  - all pixels are 0;
  - the palette is the default;
  - the text cursor is at row 1, column 1;
  - the last point is in the middle.

  `SCREEN 0` shows the text console again.
- **Errors.**
  - Another mode number raises [[rt5]].
  - A second argument (screen pages) gives [[WB4105]], and so do `VIEW`, `WINDOW`, `PCOPY` and the graphics `GET` and `PUT`.
- **The statements:** [[PReset]] (with `PSET`), [[Line]], [[Circle]], [[Paint]], [[Draw]], [[Palette]], [[Wait]] and the function [[Point]].
- **Text.** `PRINT`, `CLS`, `COLOR` and `LOCATE` draw text on the graphics screen with an 8 by 8 font. Modes 9 and 12 have taller cells. `INPUT` and `LINE INPUT` show the text console while they wait.
- **Display.** The IDE stretches every mode to a 4:3 box, as a monitor of the time did.

```basic graphics frames=1 title="QB drawing statements in SCREEN 13"
'$DIALECT: QB
' A box, a filled box, a dashed line, a circle, an arc with radius lines, and text
SCREEN 13
LINE (20, 20)-(140, 90), 14, B
LINE (30, 30)-(130, 80), 1, BF
LINE (20, 110)-(300, 110), 15, , &HF0F0
CIRCLE (230, 55), 40, 12
CIRCLE (230, 150), 35, 10, -0.5, -2.5
COLOR 11
LOCATE 23, 3
PRINT "SCREEN 13: 320 x 200, 256 colours"
```

#### See also
[[ScreenWidth]] · [[ScreenHeight]] · [[Cls]] · [[Flip]] · [[drawing-commands]] · [[screen]]

## ScreenHeight {#ref-screenheight}

{{signatures ScreenHeight}}

Returns the height of the graphics screen in pixels.

#### Parameters
None.

#### Returns
An `Integer`: 360 before the program sets the screen size, and the *h* of the last [[Screen]] call after that.

#### Errors
None.

#### Remarks
- Use `ScreenHeight` with [[ScreenWidth]] to place things relative to the screen's bottom edge or centre, so the same code works after a `Screen` call changes the size.

#### Example
```basic
' The height is 360 until Screen sets it; then it is 180
Print ScreenHeight
Screen 320, 180
Print ScreenHeight
Screen 16, 16
Print ScreenWidth; ScreenHeight
```
```output
 360
 180
 16 16
```

#### See also
[[ScreenWidth]] · [[Screen]] · [[SetFrames]]

## ScreenWidth {#ref-screenwidth}

{{signatures ScreenWidth}}

Returns the width of the graphics screen in pixels.

#### Parameters
None.

#### Returns
An `Integer`: 640 before the program sets the screen size, and the *w* of the last [[Screen]] call after that.

#### Errors
None.

#### Remarks
- A failed [[Screen]] call, which raises runtime error 5, leaves the width unchanged.

#### Example
```basic
' The width is 640 until Screen sets it; then it is 320
Print ScreenWidth & "x" & ScreenHeight
Screen 320, 180
Print ScreenWidth & "x" & ScreenHeight
```
```output
640x360
320x180
```

The example joins the numbers with `&`, which writes them without the leading space that `Print` adds in front of each number after a `;`. See [[strings]] for how numbers print.

#### See also
[[ScreenHeight]] · [[Screen]]

## Select {#ref-select}

*Statement*

```syntax
Select Case *subject*
    Case *item* [, *item*] ...
        *statements*
    [Case Else
        *statements*]
End Select
```

Runs the statements of the first `Case` clause with an item that matches *subject*. Each item can be a value, a range written with `To`, or a comparison written with `Is`. `Case Else` runs when no clause matches.

#### Parameters
- *subject* — any expression. It is evaluated once, before the first `Case`.
- *item* — one of three forms:
  - *value*, which matches when the subject equals it;
  - *first* `To` *last*, which matches when the subject is at least *first* and at most *last*;
  - `Is` *op* *value*, which matches when the comparison *subject op value* is true. The operator *op* is `=`, `<>`, `<`, `<=`, `>` or `>=`.
- *statements* — the code of one clause. It may be empty.

#### Returns
None.

#### Errors
- [[WB1010]] when the first line after `Select Case` is not a `Case`, when a `Case` has no item, or when `Is` is not followed by a comparison operator.
- [[WB1017]] when a `Case` clause follows `Case Else`. That includes a second `Case Else`.
- [[WB1013]] when the block has no `End Select`.
- [[WB2102]] when an item cannot be compared with the subject, for example a string item with an `Integer` subject.
- [[WB1028]] when a `Case` stands outside a `Select Case` block.

#### Remarks
- Only the first matching clause runs. A later clause that would also match is skipped. A value that appears in two clauses is not an error.
- The clauses are tested from top to bottom, and the items of one clause from left to right. Once an item matches, the rest of its clause and the clauses below are not evaluated.
- Each item is compared with the subject with the operator that the item implies, using the common type of both. The subject itself is never converted. A `Double` subject with `Integer` items is compared as a `Double`.
- A range includes both ends. A range whose first value is above its last value matches nothing, and it is not an error.
- Strings compare one code unit at a time, in ordinal order. Upper-case letters sort before lower-case letters, so `"Mango"` is less than `"a"`.
- `Case Else` must come last, and it runs only when no other clause matched. Without it, a subject with no matching clause runs nothing.
- A clause body may be empty.
- `Exit Select` leaves the innermost `Select Case` block early. Outside a `Select` block it is [[WB1020]].
- `Select Case` can be nested, and it is often placed inside a loop, which repeats the whole block.
- The forms are taught with examples in [[control-flow]].

#### Example
```basic
' Each value meets the first Case that matches it
Dim n As Integer
For n = 0 To 12 Step 3
    Select Case n
        Case 0
            Print n; " zero"
        Case 1, 2, 3
            Print n; " small"
        Case 4 To 7
            Print n; " medium"
        Case Is > 10
            Print n; " large"
        Case Else
            Print n; " other"
    End Select
Next
```
```output
 0 zero
 3 small
 6 medium
 9 other
 12 large
```

A `Select` on strings compares them in code unit order.

```basic
' Strings compare by code unit, so "Mango" sorts before "a"
Dim words(4) As String
Dim i As Integer
words(0) = "apple"
words(1) = "kiwi"
words(2) = "zebra"
words(3) = ""
words(4) = "Mango"
For i = 0 To 4
    Select Case words(i)
        Case ""
            Print "empty"
        Case "apple", "pear"
            Print "pome"
        Case "a" To "m"
            Print "a to m: "; words(i)
        Case Is >= "n"
            Print "n or later: "; words(i)
        Case Else
            Print "else: "; words(i)
    End Select
Next
```
```output
pome
a to m: kiwi
n or later: zebra
empty
else: Mango
```

#### See also
[[Case]] · [[Is]] · [[To]] · [[Exit]] · [[If]] · [[control-flow]]

## ServerCall {#ref-servercall}

{{signatures ServerCall}}

Calls a declared BASIC action with JSON. Requires `server`.

#### Parameters
- *action* — text.
- *payload* — optional JSON string.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print ServerCall("score")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## ServerRole {#ref-serverrole}

{{signatures ServerRole}}

Returns the authenticated role.

#### Remarks
This is a synchronous host operation.

#### Example
```basic
Print ServerRole()
```

#### See also
[[host-data]] · [[host-actions]]

## ServerUser {#ref-serveruser}

{{signatures ServerUser}}

Returns the current user name.

#### Remarks
This is a synchronous host operation.

#### Example
```basic
Print ServerUser()
```

#### See also
[[host-data]] · [[host-actions]]

## ServiceRequest {#ref-servicerequest}

{{signatures ServiceRequest}}

Calls a configured HTTPS service. Requires `network.https`.

#### Parameters
- *service* — text.
- *body* — optional text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print ServiceRequest("weather")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## ServiceSocketClose {#ref-servicesocketclose}

{{signatures ServiceSocketClose}}

Closes the service socket. Requires `network.wss`.

#### Parameters
- *service* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print ServiceSocketClose("weather")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## ServiceSocketOpen {#ref-servicesocketopen}

{{signatures ServiceSocketOpen}}

Opens a configured secure WebSocket. Requires `network.wss`.

#### Parameters
- *service* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print ServiceSocketOpen("weather")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## ServiceSocketReceive {#ref-servicesocketreceive}

{{signatures ServiceSocketReceive}}

Polls the next service message. Requires `network.wss`.

#### Parameters
- *service* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print ServiceSocketReceive("weather")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## ServiceSocketSend {#ref-servicesocketsend}

{{signatures ServiceSocketSend}}

Sends text to a service socket. Requires `network.wss`.

#### Parameters
- *service* — text.
- *message* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print ServiceSocketSend("weather", "{}")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## Set {#cls-set}

```syntax
Dim name As New Set(Of T)
```

`Set(Of T)` is a prelude class that holds distinct values of type *T*. Adding a value that is already in the set changes nothing. The items keep the order in which they were first added, so a loop over [[Set.ToList]] always visits them in the same order.

#### Parameters
The class is generic. *T* is the type of the items, given as in `Set(Of String)` or `Set(Of Integer)`.

#### Returns
None.

#### Errors
None of its own. The members listed below describe their errors.

#### Remarks
- `Set` is built on `Map(Of T, Boolean)`. Its items are the keys of a hash table, so [[Set.Add]], [[Set.Contains]] and [[Set.Remove]] take about constant time on average. [[Set.ToList]] copies every item and takes time in proportion to the count. The equality and hashing rules that the items must follow are in [[collections]].
- `Count` is a read-only property, written without parentheses: `seen.Count`.
- The word `Set` has a second meaning. Inside a `Property` declaration, `Set` starts the setter, the code that runs when the program assigns a value to the property. It is a contextual word, not a keyword, and it has no meaning elsewhere:

```syntax
Property name As type
    Get
        *statements*
    End Get
    Set(value As type)
        *statements*
    End Set
End Property
```

The setter takes exactly one parameter. The accessors are taught in [[classes]], and the declaration itself is [[Property]].

#### Example
```basic
' A Set keeps each word once, in the order the words first appear
Dim seen As New Set(Of String)
For Each word In {"to", "be", "or", "not", "to", "be"}
    If seen.Add(word) Then Print "new: "; word
Next
Print "distinct words:"; seen.Count
Print "has or: " & seen.Contains("or")
```
```output
new: to
new: be
new: or
new: not
distinct words: 4
has or: True
```

#### See also
[[Stack]] · [[Map]] · [[List]] · [[collections]] · [[generics]]

### Set.New {#cls-set-new}

```syntax
Dim name As New Set(Of T)
```

Creates an empty set. `New` is the constructor, and it stands in the `Dim` that declares the set.

#### Parameters
None.

#### Returns
A new `Set(Of T)` with no items.

#### Errors
None.

#### Remarks
- `New` takes no arguments. The only thing written after the class name is the type parameter.

#### Example
```basic
' A new set starts empty
Dim seen As New Set(Of String)
Print "items:"; seen.Count
```
```output
items: 0
```

#### See also
[[Set]] · [[New]] · [[generics]]

### Set.Add {#cls-set-add}

```syntax
name.Add(item) As Boolean
```

Adds *item* to the set when it is not there yet.

#### Parameters
- *item* — the value to add, of type *T*.

#### Returns
A `Boolean`: `True` when *item* was added, and `False` when the set already held it.

#### Errors
None.

#### Remarks
- The return value tells the program whether the item was new, so `If seen.Add(word) Then` counts each distinct word once.

#### Example
```basic
Dim seen As New Set(Of String)
Print "to: " & seen.Add("to") & ", again: " & seen.Add("to")
```
```output
to: True, again: False
```

#### See also
[[Set]] · [[Set.Contains]] · [[Set.Remove]]

### Set.Clear {#cls-set-clear}

```syntax
name.Clear()
```

Removes every item from the set. The set stays usable.

#### Parameters
None.

#### Returns
None.

#### Errors
None.

#### Remarks
- After `Clear`, [[Set.Count]] is 0.

#### Example
```basic
Dim seen As New Set(Of Integer)
Print "added "; seen.Add(4)
seen.Clear()
Print "count after Clear:"; seen.Count
```
```output
added True
count after Clear: 0
```

#### See also
[[Set]] · [[Set.Count]]

### Set.Contains {#cls-set-contains}

```syntax
name.Contains(item) As Boolean
```

Tells whether *item* is in the set.

#### Parameters
- *item* — the value to look for, of type *T*.

#### Returns
A `Boolean`: `True` when the set holds *item*, otherwise `False`.

#### Errors
None.

#### Remarks
- `Contains` does not change the set.

#### Example
```basic
Dim primes As New Set(Of Integer)
primes.Add(2)
primes.Add(3)
Print "has 3: " & primes.Contains(3) & ", has 4: " & primes.Contains(4)
```
```output
has 3: True, has 4: False
```

#### See also
[[Set]] · [[Set.Add]] · [[Set.Remove]]

### Set.Count {#cls-set-count}

```syntax
name.Count
```

The number of items in the set, as an `Integer`.

#### Parameters
None. `Count` is a read-only property, so it is written without parentheses.

#### Returns
An `Integer`.

#### Errors
None.

#### Remarks
- `Count` goes down when [[Set.Remove]] takes an item out, and it goes to 0 after [[Set.Clear]].

#### Example
```basic
Dim colors As New Set(Of String)
colors.Add("red")
colors.Add("red")
colors.Add("blue")
Print "distinct:"; colors.Count
```
```output
distinct: 2
```

#### See also
[[Set]] · [[Set.Add]] · [[Set.Clear]]

### Set.Remove {#cls-set-remove}

```syntax
name.Remove(item) As Boolean
```

Takes *item* out of the set when it is there.

#### Parameters
- *item* — the value to remove, of type *T*.

#### Returns
A `Boolean`: `True` when *item* was in the set and is now removed, and `False` when it was not there.

#### Errors
None.

#### Remarks
- Removing an item that is not in the set is not an error. It returns `False`.

#### Example
```basic
Dim seen As New Set(Of String)
seen.Add("or")
Print seen.Remove("or") & " " & seen.Remove("or")
```
```output
True False
```

#### See also
[[Set]] · [[Set.Add]] · [[Set.Contains]]

### Set.ToList {#cls-set-tolist}

```syntax
name.ToList() As List(Of T)
```

Returns the items of the set as a new `List(Of T)`, in the order they were first added.

#### Parameters
None.

#### Returns
A `List(Of T)` that holds every item once. The list is a copy, so changing it does not change the set.

#### Errors
None.

#### Remarks
- Use `ToList` to loop over the items in insertion order with `For Each`, or to sort them with [[List.Sort]].

#### Example
```basic
Dim seen As New Set(Of String)
seen.Add("to")
seen.Add("be")
seen.Add("to")
For Each word In seen.ToList()
    Print word
Next
```
```output
to
be
```

#### See also
[[Set]] · [[List]] · [[For]] · [[collections]]

## SetAlpha {#ref-setalpha}

{{signatures SetAlpha}}

Sets the opacity of all later drawing. An opacity of 1 draws solid colour, and 0 draws nothing. The setting stays until the next `SetAlpha` call. Pictures that are already drawn do not change.

#### Parameters
- *a* — the opacity, a `Double` from 0 to 1. A value below 0 counts as 0, and a value above 1 counts as 1. Not-a-number gives 1.

#### Returns
None.

#### Errors
None. Out-of-range values are clamped, not refused.

#### Remarks
- Combine `SetAlpha` with [[SetBlend]] to choose how translucent colours mix with the picture underneath.
- The opacity starts at 1 for every run.
- Transparency is taught with the drawing commands in [[drawing-commands]].

#### Example
```basic graphics frames=1 title="Two translucent circles"
' Half-transparent circles overlap and show the colour underneath
Screen 320, 180
Cls RGB(16, 24, 48)
SetAlpha 0.5
Circle 130, 90, 60, RGB(255, 80, 80)
Circle 190, 90, 60, RGB(80, 160, 255)
```

#### See also
[[SetBlend]] · [[Circle]] · [[Rect]] · [[drawing-commands]]

## SetBlend {#ref-setblend}

{{signatures SetBlend}}

Sets the blend mode of all later drawing. The mode decides how each new colour combines with the colour already on the screen.

#### Parameters
- *mode* — an `Integer`: 0 for normal drawing, which replaces the colour underneath; 1 for add, which adds the new colour to the colour underneath; or 2 for multiply, which multiplies the two colours and so darkens the picture.

#### Returns
None.

#### Errors
Runtime error 5 (Illegal function call) when *mode* is not 0, 1 or 2. The blend mode is then unchanged. See [[rt5]].

#### Remarks
- The mode starts as normal, and it stays until the next `SetBlend`.
- Add brightens where shapes overlap. Multiply darkens.
- [[SetAlpha]] sets the opacity, and the two settings work together.

#### Example
```basic graphics frames=1 title="Add and multiply"
' Add brightens where the circles overlap; multiply darkens the rectangle
Screen 320, 180
Cls RGB(16, 24, 48)
SetBlend 1
Circle 120, 90, 50, RGB(200, 60, 0)
Circle 160, 90, 50, RGB(0, 120, 200)
SetBlend 2
Rect 200, 40, 90, 100, RGB(255, 160, 0)
SetBlend 0
```

A mode outside 0 to 2 is a runtime error.

```basic runtime-error=5
' Blend modes are 0, 1 and 2 only
SetBlend 3
```

#### See also
[[SetAlpha]] · [[Rect]] · [[Circle]] · [[drawing-commands]]

## SetFPS {#ref-setfps}

{{signatures SetFPS}}

Limits how often [[Flip]] shows a new frame to *n* frames per second. Zero removes the limit, so frames come at the rate of the display.

#### Parameters
- *n* — the frame limit, an `Integer` from 0 to 1000. Zero means the display rate.

#### Returns
None.

#### Errors
Runtime error 5 (Illegal function call) when *n* is below 0 or above 1000. See [[rt5]].

#### Remarks
- The limit applies to [[Flip]]. When a frame is ready early, `Flip` waits until its time comes.
- On a real display, [[DeltaTime]] reports the time that the frames really took, so a limit lengthens them.
- In a run without a display, such as the examples of this handbook, `SetFPS` only checks its value. Every frame there counts as 1/60 second.

#### Example
```basic
' SetFPS limits Flip; a run without a display only checks the value
SetFPS 30
Print "frame rate limit set"
SetFPS 0
Print "limit removed"
```
```output
frame rate limit set
limit removed
```

```basic runtime-error=5
' The limit must be between 0 and 1000 frames per second
SetFPS 1001
```

#### See also
[[Flip]] · [[DeltaTime]] · [[FixedStep]] · [[time]]

## SetFrames {#ref-setframes}

{{signatures SetFrames}}

Splits an image into frames of *frameW* by *frameH* pixels. The frames are taken row by row from the top left corner, and they are numbered from 0. [[DrawSprite]] draws one frame by its number.

#### Parameters
- *img* — a handle that [[CreateImage]] or [[LoadImage]] returned.
- *frameW* — the frame width in pixels, from 1 up to the width of the image.
- *frameH* — the frame height in pixels, from 1 up to the height of the image.

#### Returns
None.

#### Errors
Runtime error 5 (Illegal function call) when *img* is not a live image, or when *frameW* or *frameH* is outside its range. The image keeps its earlier split. See [[rt5]].

#### Remarks
- The number of frames is `(width \ frameW) * (height \ frameH)`, where `\` is whole-number division. Parts of the image that do not fill a whole frame at the right or the bottom edge are not counted.
- A new `SetFrames` call splits the image again. It does not change the pixels.
- [[DrawSprite]] raises runtime error 5 for a frame number outside the range from 0 to the frame count minus 1.

#### Example
```basic
' A 64 by 32 image cut into 16 by 16 frames has 8 frames, numbered 0 to 7
Dim sheet As Integer = CreateImage(64, 32)
SetFrames sheet, 16, 16
DrawSprite sheet, 8, 8, 0, 1, 7
Print "frame 7 drawn"
```
```output
frame 7 drawn
```

```basic runtime-error=5
' Frame 8 does not exist in a sheet of 8 frames
Dim sheet As Integer = CreateImage(64, 32)
SetFrames sheet, 16, 16
Print "drawing frame 8"
DrawSprite sheet, 8, 8, 0, 1, 8
```
```output
drawing frame 8
```

#### See also
[[DrawSprite]] · [[CreateImage]] · [[LoadImage]] · [[ImageWidth]] · [[images]]

## SetImagePixels {#ref-setimagepixels}

*Sub*

```syntax
SetImagePixels img, pixels
```

Writes an array of pixels back into an image. The array must have the size of the image, with the same bounds that [[ImagePixels]] returns. `SetImagePixels` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *img* — the handle of an image, from [[CreateImage]], [[LoadImage]], [[CamImage]] or [[CamSnapshot]].
- *pixels* — a two-dimensional `Integer` array with the bounds 0 to *h* − 1 for the rows and 0 to *w* − 1 for the columns.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *img* is not the handle of a live image, when *pixels* does not have the size of the image, or when its bounds are different.

#### Remarks
- A value below 0 makes the pixel transparent. Any other value keeps its colour in the form `&HRRGGBB`; the bits above the colour are dropped.
- [[SetPixel]] changes one pixel at a time. `SetImagePixels` replaces all of them at once.

#### Example
```basic
' Paint two corners of a 2 by 2 image and read them back
Dim img As Integer = CreateImage(2, 2)
Dim pix(,) As Integer = ImagePixels(img)
pix(0, 0) = RGB(0, 0, 255)
pix(1, 1) = RGB(255, 255, 255)
SetImagePixels img, pix
Dim check(,) As Integer = ImagePixels(img)
Print "top left: " & check(0, 0)
Print "bottom right: " & check(1, 1)
FreeImage img
```
```output
top left: 255
bottom right: 16777215
```

```basic runtime-error=5
' The array must have the size of the image
Dim small As Integer = CreateImage(2, 2)
Dim big(,) As Integer = ImagePixels(CreateImage(3, 3))
SetImagePixels small, big
```

#### See also
[[ImagePixels]] · [[SetPixel]] · [[CreateImage]] · [[images]]

## SetPixel {#ref-setpixel}

{{signatures SetPixel}}

Sets one pixel of an image to a colour. A negative colour makes the pixel transparent. [[PSet]] does the same job on the screen.

#### Parameters
- *img* — a handle that [[CreateImage]] or [[LoadImage]] returned.
- *x*, *y* — the pixel, counted from 0 at the top left corner.
- *color* — the colour as an `Integer` in the form `&HRRGGBB` (see [[RGB]]). A negative value makes the pixel transparent. Any other value is masked to its 24 colour bits, so the bits above them are ignored.

#### Returns
None.

#### Errors
- Runtime error 5 (Illegal function call) when *img* is not a live image. See [[rt5]].
- A pixel outside the image is ignored, and it raises no error.

#### Remarks
- A new image is transparent everywhere. [[GetPixel]] reports a transparent pixel as -1.
- Use `SetPixel` to build pictures in code. Use [[PSet]] to draw on the screen.

#### Example
```basic
' Set two pixels of a 4 by 4 image and read them back
Dim pic As Integer = CreateImage(4, 4)
SetPixel pic, 1, 1, RGB(255, 0, 0)
SetPixel pic, 2, 2, -1
SetPixel pic, 9, 9, RGB(0, 0, 255)
Print GetPixel(pic, 1, 1)
Print GetPixel(pic, 2, 2)
Print GetPixel(pic, 0, 0)
Print GetPixel(pic, 9, 9)
```
```output
 16711680
-1
-1
-1
```

```basic runtime-error=5
' Handle 0 is never a live image
SetPixel 0, 0, 0, RGB(0, 0, 0)
```

#### See also
[[GetPixel]] · [[PSet]] · [[RGB]] · [[CreateImage]] · [[images]]

## SetVelocity {#ref-setvelocity}

{{signatures SetVelocity}}

Sets the velocity of a body in metres per second, along the world axes.

#### Parameters
- *entity* — the handle of an entity with a body.
- *x*, *y*, *z* — the velocity along the world X, Y and Z axes, `Double` values.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist or has no body.

#### Remarks
- The new velocity replaces the old one at once and wakes the body. [[ApplyImpulse]] adds a push instead.
- In the browser, `SetVelocity` acts on dynamic bodies only, and static and kinematic bodies ignore it. Move a kinematic
  body by moving its entity.
- The engine keeps velocities with about 7 significant digits, so [[VelocityX]] may return 0.1 as 0.10000000149011612.
- The interpreter and the Node model mode store the values for every kind of body, and `VelocityX`, `VelocityY` and
  `VelocityZ` read them back.

#### Example
```basic
' Throw a ball up and away from the camera
Dim ball As Integer = CreateSphere()
PositionEntity ball, 0, 1, 0
AddBody ball, "dynamic", "sphere"
SetVelocity ball, 0, 6, -2
Print "vy " & VelocityY(ball) & ", vz " & VelocityZ(ball)
```
```output
vy 6, vz -2
```

```basic runtime-error=5
' A light has no body, so it has no velocity to set
Dim lamp As Integer = CreateLight("point")
SetVelocity lamp, 1, 0, 0
```

#### See also
[[ApplyImpulse]] · [[VelocityX]] · [[Entity.Velocity]] · [[physics]]

## Sgn {#ref-sgn}

{{signatures Sgn}}

Returns the sign of *x*: -1 for a negative number, 0 for zero and 1 for a positive number.

#### Parameters
- *x* — the number. It may be an `Integer`, `Long`, `Single` or `Double`.

#### Returns
An `Integer`, whatever the type of *x*. `Sgn(2.5)` is 1.

#### Errors
None.

#### Remarks
- `Sgn` of not-a-number is 0.
- [[Abs]] gives the size of a number, and `Sgn` gives its direction.

#### Example
```basic
' Sgn gives the sign as an Integer, whatever the number type
Print Sgn(-7)
Print Sgn(0)
Print Sgn(2.5)
```
```output
-1
 0
 1
```

#### See also
[[Abs]] · [[Int]] · [[Fix]] · [[math]]

## Shared {#ref-shared}

*Keyword*

```syntax
Dim Shared name [As type] [= value]
[Public | Private | Protected] Shared member
Shared name [, name ...]
```

Marks a variable as shared, or a class member as shared. A `Dim Shared` variable is a global. A `Shared` class member exists once for the whole class, not once per object.

#### Parameters
- *name* — the variable, declared as with [[Dim]].
- *member* — a field, a property, a `Sub` or `Function`, or an operator. Operators are always shared.

#### Returns
None.

#### Errors
- [[WB2209]] when a `Shared` member uses `Me` or an instance member, because it has no object to reach.
- [[WB2214]] when a modifier is not allowed on the member, for example `Shared Sub New`.
- A `Shared` initializer in a generic class is not supported in this build.
- [[WB2134]] in QB mode when a `SHARED` statement stands at module level instead of inside a `SUB` or `FUNCTION`.

#### Remarks
- At the top level of a program, `Dim Shared` and `Dim` declare the same kind of variable: a global that every procedure can read and write. The first example shows this.
- QB mode follows QBasic instead. A `SUB` or `FUNCTION` sees a module variable only when the module declares it with
  `DIM SHARED` or [[Common]], or when the procedure names it in a `SHARED` statement. The last example shows both.
- A `Shared` field or property is reached through the class name or through an object. `Ticket.Issued` and `a.Issued` read the same variable.
- A `Shared` method runs without an object, so it has no `Me`. Call it through the class name, as in `Ticket.Remaining()`.
- The initializer of a `Shared` field runs where the class declaration stands in the program.
- Enum members are always shared constants.
- Classes are taught in [[classes]], and procedures in [[procedures]].

#### Example
```basic
' Dim Shared at the top level: the variable is visible in every procedure
Dim Shared label As String = "sum"
Dim total As Integer
Sub Add(n As Integer)
    total += n
End Sub
Sub Report()
    Print label; "="; total
End Sub
Add 3
Add 4
Report
```
```output
sum= 7
```

A `Shared` field exists once for the class, however many objects the program makes.

```basic
' Shared fields and methods belong to the class; each object has its own Number
Class Ticket
    Public Shared Issued As Integer = 100
    Public Number As Integer
    Sub New()
        Issued += 1
        Number = Issued
    End Sub
    Public Shared Function Remaining() As Integer
        Return 103 - Issued
    End Function
End Class
Print "start " & Ticket.Issued & " left " & Ticket.Remaining()
Dim a As New Ticket
Dim b As New Ticket
Print a.Number & " " & b.Number & " left " & Ticket.Remaining()
```
```output
start 100 left 3
101 102 left 1
```

```basic
'$DIALECT: QB
' QB mode: a SUB sees total through DIM SHARED and hits through its own SHARED statement
DIM SHARED total AS INTEGER
hits = 5
total = 10
AddUp 3
PRINT "total is " + LTRIM$(STR$(total)) + ", hits is " + LTRIM$(STR$(hits))
SUB AddUp (n AS INTEGER)
    SHARED hits
    total = total + n
    hits = hits + 1
END SUB
```
```output
total is 13, hits is 6
```

> [!QBASIC]
> QBasic needs `DIM SHARED` at the top of the module so that a `SUB` can see a module variable. QB mode keeps that rule,
> as the last example shows. Procedures of the default dialect see every top-level variable without it, as the first
> example shows.

#### See also
[[Dim]] · [[Static]] · [[Common]] · [[Class]] · [[Me]] · [[classes]]

## Short {#ref-short}

*Type*

```syntax
Dim *name* As Short [= *value*]
```

A 16-bit whole number. Its values run from -32768 to 32767. A new `Short` variable starts as 0. In QB mode, `INTEGER`
and the suffix `%` name this type.

#### Remarks
- Arithmetic on two `Short` values gives a `Short` and wraps around at the limits: 32767 + 1 is -32768. With
  `Option Checked On`, an overflow raises runtime error [[rt6]] instead.
- QB programs run with `Option Checked On`, so `a% = a% + 1` raises error 6 when `a%` is 32767, as in QBasic. In QB
  mode a whole-number literal that fits, such as `1`, is a `Short`.
- With a wider type on the other side, the result has the wider type. In the default dialect `h + 1` is an `Integer`,
  because the literal 1 is an `Integer` there.
- Convert a wider value with [[CShort]]. In QB mode `CINT` gives a `Short` too. [[Byte]] describes the rules that all
  small whole-number types share.

#### Example
```basic
' Short wraps around at 32767; with an Integer on one side the sum is an Integer
Dim h As Short = 32767
Print h + CShort(1)
Print h + 1
```
```output
-32768
 32768
```

```basic runtime-error=6
'$DIALECT: QB
' In QB mode INTEGER is a Short, and overflow is checked: 32767 + 1 raises error 6
a% = 32767
PRINT "a% is " + LTRIM$(STR$(a%))
a% = a% + 1
```
```output
a% is 32767
```

#### See also
[[CShort]] · [[Integer]] · [[UShort]] · [[Byte]] · [[types]]

## ShowEntity {#ref-showentity}

{{signatures ShowEntity}}

Shows a hidden entity again.

#### Parameters
- *entity* — the handle of an entity.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when the entity does not exist.

#### Remarks
- A new entity is visible, so `ShowEntity` only undoes [[HideEntity]].
- It shows only this entity. A child that was hidden by its own `HideEntity` stays hidden, and nothing shows while a
  parent above is hidden.
- The interpreter and the Node model mode record the visibility only.

#### Example
```basic
' A hidden marker becomes visible again
Dim marker As Integer = CreateSphere()
HideEntity marker
ShowEntity marker
Print "marker " & marker & " is visible"
```
```output
marker 1 is visible
```

```basic runtime-error=5
' 0 is never the handle of an entity
ShowEntity 0
```

#### See also
[[HideEntity]] · [[Entity.Show]] · [[3d-scenes]]

## SIMDActive {#ref-simdactive}

{{signatures SIMDActive}}

Reports whether the compiler emitted SIMD instructions for a loop in this module.

#### Parameters
None.

#### Returns
A `Boolean`. The interpreter, Debug and IDE runs return `False`.

#### Errors
None.

#### Remarks
Choose Release on a browser with SIMD support. A suitable loop can process four `Single` or two `Double`
values per instruction. The result describes the compiled module, even when execution skips that loop.
It makes no prediction about speed. In PULSE 128, SOLVE times the field calculation including seeding
and combining the banks. M steps/s counts the millions of iterations completed per wall second including
drawing and waiting for the next frame.

#### Example
```basic
' A program with no array loop stays scalar.
Print SIMDActive()
```
```output
False
```

#### See also
[[Single]] · [[Millisecs]] · [[sound]]

## Similarity {#ref-similarity}

*Function*

```syntax
Similarity(a() As Single, b() As Single) As Double
```

Returns the cosine of two vectors: 1 for vectors that point the same way, and values below 1 for the rest. A zero vector gives 0. It is pure BASIC, so it needs no model and runs everywhere.

#### Parameters
- *a*, *b* — two `Single()` arrays of the same length, with at least one element.

#### Returns
A `Double`. A zero vector gives 0.

#### Errors
[[rt5]] (Illegal function call) when the arrays differ in length or are empty.

#### Remarks
- It is a ranking tool. No threshold separates related from unrelated texts. Compare the scores of one text against several others, and never show them as percentages.
- It works on any `Single()` of equal length, so reduced vectors work too.
- It is weak for German texts and for comparing two texts with each other. [[Embed]] vectors of short English theme descriptions give the best results.

#### Example
```basic
Dim a(1) As Single
Dim b(1) As Single
Dim z(1) As Single
a(0) = 3
a(1) = 4
b(0) = 4
b(1) = 3
Print Similarity(a, a) = 1
Print Similarity(a, z) = 0
Print Similarity(a, b) > 0.9
Print Similarity(a, b) < 1
```
```output
True
True
True
True
```

#### See also
[[Embed]] · [[StartEmbed]] · [[Job]]

## Sin {#ref-sin}

{{signatures Sin}}

Returns the sine of *x*. The angle is in radians, so a full turn is 2 times pi.

#### Parameters
- *x* — the angle in radians, a `Double`. An `Integer` or `Single` is converted to `Double`.

#### Returns
A `Double` from -1 to 1.

#### Errors
None.

#### Remarks
- WasBas has no built-in constant for pi. Write one yourself, for example `Const Pi = 3.14159265358979`, and convert degrees with `deg * Pi / 180`.
- The other trigonometric functions are [[Cos]], [[Tan]] and [[Atn]].

#### Example
```basic
' Sin of 0 is exactly 0; Sin of 0.5 is about 0.479
Print Sin(0)
Print (Sin(0.5) > 0.47) And (Sin(0.5) < 0.48)
```
```output
 0
True
```

#### See also
[[Cos]] · [[Tan]] · [[Atn]] · [[Sqr]] · [[math]]

## Single {#ref-single}

*Type*

```syntax
Single
```

The `Single` type holds a 32-bit floating-point number. A `Single` keeps about seven significant decimal digits, which is less precision than a [[Double]] keeps.

#### Remarks
- Declare a variable with `Dim x As Single`. Write a literal as a `Single` with the suffix `!`, as in `0.1!`. Convert a value with [[CSng]].
- A `Single` prints with the fewest digits, up to nine, that still identify its value. A `Single` prints in plain notation for exponents from -5 to 7, and in E notation outside that range.
- A `Double` prints with the shortest digits that identify its value, in plain notation for exponents from -5 to 15.
- Storing a `Single` in a `Double` keeps its rounded value, so the extra digits show. The example shows this.
- Types are taught in [[types]].

#### Example
```basic
' A Single keeps about seven digits, so 0.1 read back as a Double shows its rounding
Dim tenth As Single = 0.1!
Dim wide As Double = tenth
Dim big As Single = 123456789
Print tenth
Print wide
Print big
```
```output
 0.1
 0.10000000149011612
 1.2345679E+8
```

#### See also
[[Double]] · [[Integer]] · [[CSng]] · [[Str]] · [[types]]

## Sleep {#ref-sleep}

{{signatures Sleep}}

Waits for *ms* milliseconds, then goes on with the next statement. Without an argument, `Sleep` waits until a key is pressed.

#### Parameters
- *ms* — the wait in milliseconds, an `Integer`. The default is -1, which waits for a key. Zero returns at once. Any negative number waits for a key, as -1 does.

#### Returns
None.

#### Errors
None.

#### Remarks
- In a browser, a sleep waits in real time, and the rest of the program and the page keep running meanwhile. A sleep of 200 milliseconds or more shows the program as sleeping in the IDE.
- A key press ends a `Sleep` that waits for a key. The key is not used up, so [[InKey]] can still read it.
- In a run without a display, such as the examples of this handbook, `Sleep` does not wait. It moves the clock that [[Timer]] reads forward by *ms*. A `Sleep` without a number returns at once there.
- `Sleep` is not a frame timer. For animation, call [[Flip]] once per frame, and use [[DeltaTime]] or [[FixedStep]] (see [[time]]).

#### Example
```basic
' Sleep 1500 moves the program's clock forward by 1.5 seconds
Sleep 1500
Print Timer
Sleep 250
Sleep 250
Print Timer
```
```output
 1.5
 2
```

A `Sleep` without a number waits for a key in a browser. The handbook's runs do not wait, so the program goes on at once.

```basic
Print "before"
Sleep
Print "after"
```
```output
before
after
```

> [!QBASIC]
> QBasic's `SLEEP` counts seconds, not milliseconds. `SLEEP 1` waits one second in QBasic and one millisecond in WasBas.
> In QB mode, `SLEEP n` counts seconds as QBasic does, but a key press does not end it early. `SLEEP` and `SLEEP 0`
> wait until a key is pressed and use that key up, so [[InKey]] does not see it.

#### See also
[[Timer]] · [[Millisecs]] · [[Flip]] · [[InKey]] · [[time]]

## SocketAvailable {#ref-socketavailable}

{{signatures SocketAvailable}}

Counts unread text messages.

#### Parameters
- *handle* — the integer returned when starting the operation.

#### Returns
An Integer.

#### Errors
Read [[NetError]] for transport or permission failures. HTTP status codes are separate.

#### Remarks
The example output is for the offline interpreter. In the browser yield with [[Sleep]] or [[Flip]] and check [[NetState]] before reading results.

#### Example
```basic
Print SocketAvailable(0)
```
```output
 0
```

#### See also
[[HttpRequest]] · [[NetState]] · [[NetError]] · [[NetClose]] · [[SocketOpen]]

## SocketOpen {#ref-socketopen}

{{signatures SocketOpen}}

Starts a text WebSocket and returns its handle.

#### Parameters
- *url* — an absolute URL with no embedded credentials.

#### Returns
A positive integer handle or 0 if unavailable.

#### Errors
Read [[NetError]] for transport or permission failures. HTTP status codes are separate.

#### Remarks
Use a wss:// URL, or ws:// on localhost or 127.0.0.1. The server must accept an opaque origin. The browser may attach cookies. The handshake timeout is 15 seconds. Binary frames and queues above 64 messages or 1048576 UTF-16 code units end the connection. The Echo Terminal demo reads frames on a timer. The example runs offline.

#### Example
```basic
Print SocketOpen("wss://example.org/")
```
```output
 0
```

#### See also
[[HttpRequest]] · [[NetState]] · [[NetError]] · [[NetClose]]

## SocketReceive {#ref-socketreceive}

{{signatures SocketReceive}}

Removes the oldest text message from the queue.

#### Parameters
- *handle* — the integer returned when starting the operation.

#### Returns
A String.

#### Errors
Read [[NetError]] for transport or permission failures. HTTP status codes are separate.

#### Remarks
An empty frame also returns an empty string. Check [[SocketAvailable]] before reading. Drain buffered messages before closing the handle.

#### Example
```basic
Print "[" & SocketReceive(0) & "]"
```
```output
[]
```

#### See also
[[HttpRequest]] · [[NetState]] · [[NetError]] · [[NetClose]] · [[SocketOpen]]

## SocketSend {#ref-socketsend}

{{signatures SocketSend}}

Queues a text message. Returns 1 if accepted for sending, 0 otherwise.

#### Parameters
- *handle* — the integer returned when starting the operation.
- *message* — a text frame of at most 65536 UTF-16 code units.

#### Returns
An Integer.

#### Errors
Read [[NetError]] for transport or permission failures. HTTP status codes are separate.

#### Remarks
The example output is for the offline interpreter. In the browser yield with [[Sleep]] or [[Flip]] and check [[NetState]] before reading results.

#### Example
```basic
Print SocketSend(0, "Hello")
```
```output
 0
```

#### See also
[[HttpRequest]] · [[NetState]] · [[NetError]] · [[NetClose]] · [[SocketOpen]]

## Sound {#ref-sound}

{{signatures Sound}}

Queues a tone of *freq* hertz that plays for *ms* milliseconds with the wave shape *wave*. Tones play one after another. `Sound` returns at once, so the program does not wait for the tone to end.

#### Parameters
- *freq* — the frequency in hertz, a `Double`. Zero is a rest, which is silence for *ms* milliseconds. Any other value must be from 20 to 20000.
- *ms* — the length in milliseconds, an `Integer` from 1 to 10000.
- *wave* — the wave shape, an optional `Integer` from 0 to 3. The default is 0: 0 is square, 1 is triangle, 2 is sine and 3 is sawtooth.

#### Returns
None.

#### Errors
Runtime error 5 (Illegal function call) when *freq* is neither 0 nor from 20 to 20000, when *ms* is outside 1 to 10000, or when *wave* is outside 0 to 3. The tone is not queued. See [[rt5]].

#### Remarks
- A tone is not a sound handle. It needs no [[LoadSound]] and no [[FreeSound]].
- [[Beep]] queues a tone of 800 hertz for 250 milliseconds.
- In a run without a display, the arguments are checked, and no sound plays.
- [[PlaySound]] plays a sound effect from the project instead, with its own volume, pan and pitch.

#### Example
```basic
' Queue four tones, one after another; the program does not wait for them
Sound 440, 300
Sound 660, 300, 2
Sound 0, 100
Sound 880, 300, 3
Print "queued"
```
```output
queued
```

#### QB mode
In a QB file, `SOUND` takes its length in clock ticks, as in QBasic. A tick is 1/18.2 seconds, so `SOUND 440, 18.2`
sounds for one second.

```syntax
Sound *frequency*, *ticks*
```

- *frequency* — 37 to 20000 Hz. A higher value plays silence for the length, and a lower one raises [[rt5]].
- *ticks* — 0 to 65535, else [[rt5]]. The length is `INT(ticks * 5000 / 91 + .5)` milliseconds, and 0 plays nothing.
- `SOUND` waits for its tone, unless [[Play]] switched to the background with `MB`. It shares the settings of `PLAY`.
- There is no wave argument.

```basic
'$DIALECT: QB
' 18.2 ticks make one second
t0 = TIMER
SOUND 440, 18.2
PRINT "waited" + STR$(CLNG((TIMER - t0) * 1000)) + " ms"
```
```output
waited 1000 ms
```

#### See also
[[Beep]] · [[PlaySound]] · [[LoadSound]] · [[sound]]

## SoundDuration {#ref-soundduration}

{{signatures SoundDuration}}

Returns the length of the sound at normal speed in seconds.

#### Parameters
- *snd* — sound handle to inspect.

#### Returns
A `Double` in seconds, or 0 if unavailable.

#### Errors
None.

#### Remarks
Divide by the playback pitch for the expected time of one pass. Stopping a voice keeps its duration available until FreeSound.

#### Example
```basic no-run
Dim fx As Integer = Bfxr("jump")
Print SoundDuration(fx)
```

#### See also
[[SoundPosition]] · [[SoundPlaying]] · [[sound]]

## SoundLevel {#ref-soundlevel}

{{signatures SoundLevel}}

Measures the program's mixed output, including tones, effects and looping sounds.

#### Parameters
- *band* — 0 for overall level (default), 1 for bass, 2 for midrange or 3 for treble.

#### Returns
A `Double` from 0 to 1. Returns 0 for an invalid band, in the interpreter or while audio is unavailable.

#### Errors
None.

#### Remarks
Band 0 measures root mean square amplitude. The other bands measure the strongest frequency bin
on a logarithmic scale with boundaries at 250 and 2500 Hz. They exclude microphone input.
Read once per frame. Click in the picture if the browser has suspended sound.

#### Example
```basic
' No sound is playing.
Print SoundLevel() = 0
```
```output
True
```

#### See also
[[LoopSound]] · [[MicLevel]] · [[sound]]

## SoundListener {#ref-soundlistener}

{{signatures SoundListener}}

Hears positional sounds from an entity. 0 hears them from the camera of the last [[RenderWorld]].

#### Parameters
- *entity* — the handle of an entity, or 0 for the camera.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *entity* is not 0 and does not exist.

#### Remarks
- The listener hears from the place of the entity, facing its -Z, with its +Y up. Each `RenderWorld` moves the
  listener there.
- At first the listener is the camera of the last `RenderWorld`. Choose another entity when the camera follows the
  player from behind, so that sounds come from where the player is.
- When the chosen entity is freed later, the camera listens again.
- [[Camera3D.Listen]] makes a camera the listener.
- The interpreter and the Node model mode check the handle only.

#### Example
```basic
' The player hears from its own place while the camera follows behind it
Dim player As Integer = CreatePivot()
Dim cam As Integer = CreateCamera()
EntityParent cam, player
PositionEntity cam, 0, 2, 6
SoundListener player
Print "listener " & player & ", camera " & cam
```
```output
listener 1, camera 2
```

```basic runtime-error=5
' Entity 7 was never made
Dim cam As Integer = CreateCamera()
SoundListener 7
```

#### See also
[[EmitSound]] · [[Camera3D.Listen]] · [[3d-sound]]

## SoundPlaying {#ref-soundplaying}

{{signatures SoundPlaying}}

True while a voice of this sound is playing.

#### Parameters
- *snd* — sound handle to inspect.

#### Returns
A `Boolean`. Returns False in a headless run.

#### Errors
None.

#### Remarks
LoopSound stays active until stopped. Include a way out of a loop waiting for audio if playback may be blocked.

#### Example
```basic no-run
Dim fx As Integer = Bfxr("chime")
PlaySound fx
Do While SoundPlaying(fx)
    Sleep 20
Loop
FreeSound fx
```

#### See also
[[SoundPosition]] · [[StopSound]] · [[sound]]

## SoundPosition {#ref-soundposition}

{{signatures SoundPosition}}

Playback position of the newest voice in seconds, or 0.

#### Parameters
- *snd* — sound handle to inspect.

#### Returns
A `Double` in seconds, or 0 if unavailable.

#### Errors
None.

#### Remarks
The playhead follows playback speed and wraps at the start of each loop. A stopped voice has position zero.

#### Example
```basic no-run
Dim song As Integer = LoadMidi("assets/night-train.mid")
PlaySound song
Sleep 1000
Print SoundPosition(song)
```

#### See also
[[SoundPlaying]] · [[SoundDuration]] · [[sound]]

## SoundSamples {#ref-soundsamples}

*Function*

```syntax
SoundSamples(sound)
```

Returns the samples of a loaded sound as a `Single()` array, mono at 16 kHz. A program can measure a sound or draw its shape from these values. `SoundSamples` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *sound* — the handle that [[LoadSound]] returned.

#### Returns
A `Single()` array from index 0 with one value per sample. The values run from about -1 to 1. A file at another rate is converted to 16 kHz.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *sound* is not the handle of a loaded sound, when the file is not a RIFF/WAVE file with PCM or float samples, or when it is longer than 120 seconds.

#### Remarks
- Only a sound loaded from a file has samples. A sound made by [[Sound]] or by the synthesizer has none.
- The chapter [[sound]] describes [[LoadSound]] and the other sound functions.

#### Example
```basic runtime-error=5
' Handle 0 is not a loaded sound, so it has no samples
Dim wave() As Single = SoundSamples(0)
Print UBound(wave)
```

#### See also
[[LoadSound]] · [[MicSamples]] · [[SoundDuration]] · [[sound]]

## Space {#ref-space}

{{signatures Space}}

Returns a string of *n* spaces. `Space$` is an alias that returns the same text.

#### Parameters
- *n* — the number of spaces, an `Integer`.

#### Returns
A `String` of *n* characters. `Space(0)` is the empty string.

#### Errors
- Runtime error 5 (Illegal function call) when *n* is negative. See [[rt5]].
- Runtime error 7 (Out of memory) when *n* is more than 16777216, the longest string a program can make. See [[rt7]].

#### Remarks
- `Space(n)` is the same as `String(n, 32)`, because code unit 32 is the space. See [[String]].
- Use `Space` to pad text to a column width, as the example does.

#### Example
```basic
' Space pads a label to a fixed width
Dim label As String = "Score"
Print "[" & Space(3) & label & "]"
Print "[" & Space$(0) & "]"
```
```output
[   Score]
[]
```

```basic runtime-error=5
' A negative count of spaces is an illegal function call
Dim count As Integer = -1
Print "before"
Print Space(count)
```
```output
before
```

#### See also
[[String]] · [[Len]] · [[Str]] · [[strings]]

## Speak {#ref-speak}

{{signatures Speak}}

Queues speech with a local browser voice by language or name.

#### Parameters
- *text* — up to 2048 UTF-16 code units.
- *voice* — optional name or language code, up to 128 UTF-16 code units.
- *rate* — speed from 0.1 to 10. Defaults to 1.
- *pitch* — pitch from 0 to 2. Defaults to 1.
- *volume* — loudness from 0 to 1. Defaults to 1.

#### Returns
None.

#### Errors
Runtime error [[rt5]] for an argument outside its range.

#### Remarks
A browser may require a click first. Only local voices qualify. The browser tries the name, language, default local voice, then any local voice. Show captions if none is available. Up to 16 lines can wait behind the active line. Further calls are ignored while the queue is full.

#### Example
```basic no-run
Speak "Guten Morgen!", "de-DE", 0.95, 1.1, 0.8
```

#### See also
[[SpeechVoice]] · [[Speaking]] · [[StopSpeech]] · [[sound]]

## Speaking {#ref-speaking}

{{signatures Speaking}}

True while a spoken line is queued or playing.

#### Parameters
None.

#### Returns
A `Boolean`. Returns False in a headless run.

#### Errors
None.

#### Remarks
Includes time waiting for the local voice list. A missing speech engine or an empty queue returns False.

#### Example
```basic no-run
Speak "Ready", "en-US"
Do While Speaking()
    Sleep 50
Loop
```

#### See also
[[Speak]] · [[StopSpeech]] · [[sound]]

## SpeechSound {#ref-speechsound}

{{signatures SpeechSound}}

Makes the whole text into a new sound with the speech model and returns its handle. The program waits until the sound is ready. The handle works like one from [[LoadSound]] with [[PlaySound]], [[LoopSound]], [[EmitSound]], [[SoundDuration]], [[SoundPlaying]] and [[Transcribe]].

#### Parameters
- *text* — 1 to 2,000 characters, counted as [[Len]] counts them.
- *voice* — a voice name, a language code or `""`, as for [[Narrate]].
- *language* — `"en"`, `"fr"`, `"de"`, `"es"`, `"pt"` or `""`, as for [[Narrate]].

#### Returns
An `Integer`: the handle of the new sound.

#### Errors
- [[rt5]] for an empty or too long text, another language code, or more than 120 seconds of audio.
- [[rt95]] when the speech model is not available.
- [[rt96]] when no voice fits *voice*.

#### Remarks
- The request runs after the line that is heard now and before the lines that [[Narrate]] queued.
- The same text, voice and language give the same sound each time.

#### Example
```basic no-run
' A door that announces itself
Dim door As Integer = SpeechSound("Door open.", "Anton")
PlaySound door
```

#### See also
[[Narrate]] · [[PlaySound]] · [[NarratorWait]] · [[sound]]

## SpeechVoice {#ref-speechvoice}

{{signatures SpeechVoice}}

Returns a local voice name by zero-based index or an empty string.

#### Parameters
- *index* — position in the local voice list, starting at 0.

#### Returns
A `String`, empty when no such local voice exists.

#### Errors
None.

#### Remarks
The list may arrive after startup. Check again on a later frame and offer a language code or captions as a fallback.

#### Example
```basic no-run
Dim voiceName As String = SpeechVoice(0)
If voiceName <> "" Then Speak "Welcome", voiceName
```

#### See also
[[Speak]] · [[Speaking]] · [[sound]]

## Sprite2D {#cls-sprite2d}

A drawable object with a shared image, an independent pose and animation clocks. No import is needed. See [[images]] for runnable examples of drawing, playback and pixel collision. The examples below use `s` for the sprite, `wall` for a second sprite, `tile` for a live image and `route` for a [[SpritePath]].

### Sprite2D.Angle {#cls-sprite2d-angle}

```syntax
s.Angle
```

Clockwise rotation in degrees. Follow with alignment or a look tween can change it on Update.

Example — `s.Angle = 45`

### Sprite2D.Body {#cls-sprite2d-body}

```syntax
s.Body
```

The read-only Integer handle from [[Physics2D]], or 0 before attachment and after [[RemoveBody2D]] or
[[ClearPhysics2D]]. For example, `ApplyImpulse2D s.Body, 0, -250` pushes the sprite upwards.

### Sprite2D.Bump {#cls-sprite2d-bump}

```syntax
s.Bump([amount, seconds])
```

Start a decaying stretch along one axis and compression along the other. The defaults are 0.32 and 0.34 seconds. The effect leaves the underlying scale intact.

Example — `s.Bump(0.25, 0.4)`

### Sprite2D.Contains {#cls-sprite2d-contains}

```syntax
s.Contains(x, y [, pixels])
```

Return True when the world point falls on an opaque pixel in this frame. Pass False to include transparent areas. Apply the inverse camera transform first for screen coordinates.

Example — `If s.Contains(80, 60) Then s.Bump()`

### Sprite2D.CornerX {#cls-sprite2d-cornerx}

```syntax
s.CornerX(index)
```

Return the transformed horizontal position in world space. Corner 0 is the source top left, followed clockwise by 1, 2 and 3. Invalid indices raise error 9.

Example — `Print s.CornerX(0)`

### Sprite2D.CornerY {#cls-sprite2d-cornery}

```syntax
s.CornerY(index)
```

Return the transformed vertical position in world space. Corner indices match [[Sprite2D.Warp]]. Invalid indices raise error 9.

Example — `Print s.CornerY(2)`

### Sprite2D.Draw {#cls-sprite2d-draw}

```syntax
s.Draw()
```

Draw the current frame at its transformed corners with [[DrawSpriteQuad]]. The camera and drawing state apply. Drawing never advances the animation.

Example — `s.Draw()`

### Sprite2D.Ease {#cls-sprite2d-ease}

```syntax
Sprite2D.Ease(t [, curve])
```

Return eased progress for t from 0 to 1. Curves are linear (0), smoothstep (1, default), cubic out (2), overshoot (3) and spring (4). Values outside the time range return the corresponding endpoint. Unknown curves raise error 5.

Example — `Print Sprite2D.Ease(0.5, 1)`

### Sprite2D.Follow {#cls-sprite2d-follow}

```syntax
s.Follow(path, speed [, looping, align, distance])
```

Start at the given distance along a [[SpritePath]], default 0. Speed is in world pixels per second. Looping and alignment default to True. Negative speeds reverse travel. This replaces a position tween. A missing or empty path raises error 5.

Example — `s.Follow(route, 80, True, True)`

### Sprite2D.Following {#cls-sprite2d-following}

```syntax
s.Following
```

Read whether the sprite is attached to a path. A non-looping path detaches at the destination.

Example — `If s.Following Then s.StopPath()`

### Sprite2D.Frame {#cls-sprite2d-frame}

```syntax
s.Frame
```

Zero-based index into the shared sheet. An invalid frame raises error 5 when the pose is prepared. Stop playback to keep a manually selected frame.

Example — `s.Frame = 0`

### Sprite2D.Hits {#cls-sprite2d-hits}

```syntax
s.Hits(other [, pixels])
```

Return True for positive-area contact between opaque source pixels of the two current frames. Passing False selects geometric overlap. Check both objects after moving them. Use substeps for fast motion.

Example — `If s.Hits(wall) Then s.Bump()`

### Sprite2D.ImageHandle {#cls-sprite2d-imagehandle}

`s.ImageHandle` returns the shared image. Use [[FrameCount]] to inspect the grid.

### Sprite2D.New {#cls-sprite2d-new}

```syntax
New Sprite2D(image [, x, y])
```

Create an independent sprite with its pivot at the supplied position, default (0, 0). The image must be live. Scale begins at 1 on each axis and frame and angle at 0.

Example — `Dim hero As New Sprite2D(tile, 80, 60)`

### Sprite2D.Overlaps {#cls-sprite2d-overlaps}

```syntax
s.Overlaps(other)
```

Test the two transformed triangles of each sprite, including transparent pixels. A shared edge alone has no area.

Example — `If s.Overlaps(wall) Then Print "overlap"`

### Sprite2D.PauseAnimation {#cls-sprite2d-pauseanimation}

`s.PauseAnimation()` suspends frame changes until [[Sprite2D.ResumeAnimation]].
Position and other movement continue.

### Sprite2D.Pivot {#cls-sprite2d-pivot}

```syntax
s.Pivot(u, v)
```

Set the local origin in fractions of a frame before scaling and rotation. The default center is (0.5, 0.5). Use the bottom center for a walking figure.

Example — `s.Pivot(0.5, 1)`

### Sprite2D.PivotX {#cls-sprite2d-pivotx}

```syntax
s.PivotX
```

Horizontal origin as a fraction of the frame width. Zero means the left edge.

Example — `s.PivotX = 0`

### Sprite2D.PivotY {#cls-sprite2d-pivoty}

```syntax
s.PivotY
```

Vertical origin as a fraction of the frame height. One means the lower edge.

Example — `s.PivotY = 1`

### Sprite2D.Play {#cls-sprite2d-play}

```syntax
s.Play(first, last, fps [, looping, pingPong])
```

Advance through inclusive frame indices at a positive rate. Looping defaults to True. Ping-pong defaults to False and returns along the same frames. Reverse the indices for backward playback. Invalid frames or rates raise error 5.

Example — `s.Play(0, 3, 12, True, True)`

### Sprite2D.Playing {#cls-sprite2d-playing}

```syntax
s.Playing
```

Read whether a frame animation is active. False after a one-shot clip finishes or playback stops.

Example — `If s.Playing Then s.StopAnimation()`

### Sprite2D.PlaySequence {#cls-sprite2d-playsequence}

`s.PlaySequence(cells, fps [, looping, pingPong])` copies the given Integer array
and plays its zero-based frame numbers in order. Include a number twice to hold a pose.
Looping defaults to True and ping-pong to False. Out-of-range cells and nonpositive
rates raise [[rt5]]. Use [[SpriteSheet.Sequence]] to name a reusable sequence.

### Sprite2D.Position {#cls-sprite2d-position}

```syntax
s.Position(x, y)
```

Move the pivot immediately and cancel path following and position tweening. Frame playback and look effects continue.

Example — `s.Position(160, 90)`

### Sprite2D.ResetWarp {#cls-sprite2d-resetwarp}

```syntax
s.ResetWarp()
```

Reset all four local corner offsets and both shear factors. Keep the pivot, rotation and scale.

Example — `s.ResetWarp()`

### Sprite2D.ResumeAnimation {#cls-sprite2d-resumeanimation}

`s.ResumeAnimation()` resumes a paused clip at the same time within its frame.
It leaves stopped and finished clips alone.

### Sprite2D.Rotate {#cls-sprite2d-rotate}

```syntax
s.Rotate(degrees)
```

Set an absolute clockwise angle. Cancels an active look tween.

Example — `s.Rotate(90)`

### Sprite2D.Scale {#cls-sprite2d-scale}

```syntax
s.Scale(sx, sy)
```

Set independent axis factors and cancel a look tween. Negative values reflect the image. A collapsed triangle has no collision area.

Example — `s.Scale(-2, 1.5)`

### Sprite2D.ScaleX {#cls-sprite2d-scalex}

```syntax
s.ScaleX
```

Horizontal multiplier before rotation and the transient bump effect. Negative values flip horizontally.

Example — `s.ScaleX = -1`

### Sprite2D.ScaleY {#cls-sprite2d-scaley}

```syntax
s.ScaleY
```

Vertical multiplier before rotation and the transient bump effect. Negative values flip vertically.

Example — `s.ScaleY = 2`

### Sprite2D.Shear {#cls-sprite2d-shear}

```syntax
s.Shear(horizontal, vertical)
```

Add a fraction of each local coordinate to the other. Both use the coordinates before shearing. Scaling follows this operation.

Example — `s.Shear(0.3, 0)`

### Sprite2D.ShearX {#cls-sprite2d-shearx}

```syntax
s.ShearX
```

Fraction of the local y coordinate added to x. Defaults to zero.

Example — `s.ShearX = 0.2`

### Sprite2D.ShearY {#cls-sprite2d-sheary}

```syntax
s.ShearY
```

Fraction of the local x coordinate added to y. Defaults to zero.

Example — `s.ShearY = -0.15`

### Sprite2D.StopAnimation {#cls-sprite2d-stopanimation}

```syntax
s.StopAnimation()
```

Freeze the current frame. The path, position and look clocks continue.

Example — `s.StopAnimation()`

### Sprite2D.StopPath {#cls-sprite2d-stoppath}

```syntax
s.StopPath()
```

Detach from the path and keep the current position and angle.

Example — `s.StopPath()`

### Sprite2D.Turn {#cls-sprite2d-turn}

```syntax
s.Turn(degrees)
```

Add a clockwise rotation to the current angle. Cancels a look tween.

Example — `s.Turn(-15)`

### Sprite2D.TweenLook {#cls-sprite2d-tweenlook}

```syntax
s.TweenLook(sx, sy, angle, seconds [, curve])
```

Interpolate to absolute scale factors and an angle independently of position. Turn off path alignment for independent rotation. Use a positive duration and a curve from [[Sprite2D.Ease]].

Example — `s.TweenLook(2, 2, 360, 1.5, 2)`

### Sprite2D.TweenTo {#cls-sprite2d-tweento}

```syntax
s.TweenTo(x, y, seconds [, curve])
```

Move the pivot to a target, replacing any path or previous position tween. A nonpositive duration or invalid curve raises error 5. The curve defaults to smoothstep.

Example — `s.TweenTo(320, 100, 0.7, 4)`

### Sprite2D.Update {#cls-sprite2d-update}

```syntax
s.Update(seconds)
```

Advance movement, playback, look and bump effects together. Negative time steps raise error 5. Call once per simulation step before checking contacts and drawing.

Example — `s.Update(DeltaTime())`

### Sprite2D.Warp {#cls-sprite2d-warp}

```syntax
s.Warp(index, dx, dy)
```

Set a corner offset in source pixels before shear and scaling. Number corners 0 through 3 from the top left clockwise. Other indices raise error 9.

Example — `s.Warp(1, 6, -2)`

### Sprite2D.X {#cls-sprite2d-x}

```syntax
s.X
```

World x coordinate of the pivot. Active movement may overwrite a direct assignment. Use [[Sprite2D.Position]] to stop it.

Example — `s.X = 120`

### Sprite2D.Y {#cls-sprite2d-y}

```syntax
s.Y
```

World y coordinate of the pivot. Positive y points down before camera transforms.

Example — `s.Y = 80`

### Sprite2D.Zoom {#cls-sprite2d-zoom}

```syntax
s.Zoom(factor)
```

Set both scale factors together and cancel a look tween. One restores the original size.

Example — `s.Zoom(2)`

## SpritePath {#cls-spritepath}

A reusable route of straight segments and sampled cubic curves. Sprites sharing the same route can travel at different speeds or in opposite directions. The snippets use `route` for an existing path. See [[images]] for a complete program.

### SpritePath.AngleAt {#cls-spritepath-angleat}

```syntax
route.AngleAt(distance)
```

Return the clockwise direction of the current segment in degrees. The positive x direction is 0. An empty path returns 0.

Example — `Print route.AngleAt(12)`

### SpritePath.Close {#cls-spritepath-close}

```syntax
route.Close()
```

Add a straight segment to the initial point. Calling Close on an already closed path adds no length.

Example — `route.Close()`

### SpritePath.CurveTo {#cls-spritepath-curveto}

```syntax
route.CurveTo(bx, by, cx, cy, x, y [, segments])
```

Add a cubic Bézier curve from the previous point to (x, y) using two control points. The default is 48 straight segments. Use 1 to 4096 segments. Other counts raise error 5.

Example — `route.CurveTo(30, 0, 80, 50, 90, 90)`

### SpritePath.Length {#cls-spritepath-length}

```syntax
route.Length
```

Read the total length of the sampled route in world pixels. Divide by the absolute speed to obtain travel time in seconds.

Example — `Print route.Length`

### SpritePath.LineTo {#cls-spritepath-lineto}

```syntax
route.LineTo(x, y)
```

Extend the path to a world position with a straight line. The path ignores consecutive duplicate positions.

Example — `route.LineTo(100, 50)`

### SpritePath.New {#cls-spritepath-new}

```syntax
New SpritePath(x, y)
```

Start an empty route at the specified world position. Add a nonzero segment before calling [[Sprite2D.Follow]].

Example — `Dim track As New SpritePath(25, 30)`

### SpritePath.XAt {#cls-spritepath-xat}

```syntax
route.XAt(distance)
```

Read the horizontal position by distance from the start. Distances are clamped to the route endpoints.

Example — `Print route.XAt(route.Length / 2)`

### SpritePath.YAt {#cls-spritepath-yat}

```syntax
route.YAt(distance)
```

Read the vertical position by distance from the start. Interpolation is linear within each sampled segment.

Example — `Print route.YAt(20)`

## Sqr {#ref-sqr}

{{signatures Sqr}}

Returns the square root of *x*.

#### Parameters
- *x* — the number to take the root of, a `Double`. An `Integer` is converted to `Double`.

#### Returns
A `Double`. The root of 16 is the `Double` 4.

#### Errors
Runtime error 5 (Illegal function call) when *x* is negative or not a number. See [[rt5]].

#### Remarks
- `Sqr(0)` is 0.
- Test a number for being negative before you take its root, so that the program never raises the error.

#### Example
```basic
' The root of 16 is exact; the root of 2 is between 1.41 and 1.42
Print Sqr(16)
Print (Sqr(2) > 1.41) And (Sqr(2) < 1.42)
```
```output
 4
True
```

```basic runtime-error=5
' The root of a negative number is not a real number
Dim x As Double = -4
Print Sqr(x)
```

#### See also
[[Sin]] · [[Abs]] · [[Int]] · [[math]]

## SpriteSheet {#cls-spritesheet}

A grid of equal cells and named clips shared by independent [[Sprite2D]] players.
See [[images]] for a complete example.

### SpriteSheet.Count {#cls-spritesheet-count}

`tiles.Count` counts complete cells. The first is zero and the last is `tiles.Count - 1`.

### SpriteSheet.CreateSprite {#cls-spritesheet-createsprite}

`tiles.CreateSprite([x, y])` returns a sprite on the shared image. Coordinates default to zero.

### SpriteSheet.Define {#cls-spritesheet-define}

`tiles.Define(name, first, last, fps [, looping, pingPong])` names an inclusive range.
`tiles.Define("jump", 5, 2, 8, False)` plays cells 5 through 2 once when started.

### SpriteSheet.Handle {#cls-spritesheet-handle}

`tiles.Handle` is the image handle. Release it once with [[FreeImage]] when all players are done.

### SpriteSheet.Load {#cls-spritesheet-load}

`SpriteSheet.Load(path, cellWidth, cellHeight)` loads a project image and sets the cell size
in pixels. Each side must fit at least one cell. See [[LoadImage]].

### SpriteSheet.New {#cls-spritesheet-new}

`New SpriteSheet(image, cellWidth, cellHeight)` sets the frame size of an existing
image with [[SetFrames]]. The image remains shared.

### SpriteSheet.Play {#cls-spritesheet-play}

`tiles.Play(actor, name)` starts or restarts a clip. The name ignores case.
A missing clip or a player on a different image raises [[rt5]].

### SpriteSheet.Sequence {#cls-spritesheet-sequence}

`tiles.Sequence(name, cells, fps [, looping, pingPong])` stores a copy of an Integer array.
The flags default to True and False respectively. Defining the same name replaces it for
future playback. See [[Sprite2D.PlaySequence]] for cell numbering and errors.

## Stack {#cls-stack}

```syntax
Dim name As New Stack(Of T)
```

`Stack(Of T)` is a prelude class: a last-in, first-out collection. [[Stack.Push]] puts an item on top. [[Stack.Pop]] takes the top item off. [[Stack.Peek]] reads the top item and leaves it in place.

The stack keeps its items in an array that grows as needed. [[Stack.Push]] and [[Stack.Pop]] take constant time, except that when the array has to grow, a push copies the stored items into the larger array.

#### Parameters
The class is generic. *T* is the type of the items, as in `Stack(Of String)`.

#### Returns
None.

#### Errors
None of its own. The members listed below describe their errors.

#### Remarks
- The item pushed last is the first one popped.
- A stack grows as items are pushed. Popping lowers [[Stack.Count]] but does not give back the memory of the array.
- [[collections]] teaches the collection classes.

#### Example
```basic
' A stack returns the last item pushed first
Dim plates As New Stack(Of String)
plates.Push("red")
plates.Push("green")
plates.Push("blue")
Print "top " & plates.Peek() & " size " & plates.Count
Dim popped As String
Do While plates.Count > 0
    popped &= " " & plates.Pop()
Loop
Print "popped" & popped
```
```output
top blue size 3
popped blue green red
```

#### See also
[[Queue]] · [[List]] · [[Set]] · [[collections]] · [[generics]]

### Stack.New {#cls-stack-new}

```syntax
Dim name As New Stack(Of T)
```

Creates an empty stack. `New` is the constructor, and it stands in the `Dim` that declares the stack.

#### Parameters
None.

#### Returns
A new `Stack(Of T)` with no items.

#### Errors
None.

#### Remarks
- A new stack has a [[Stack.Count]] of 0.

#### Example
```basic
' A new stack is empty
Dim plates As New Stack(Of String)
Print "size:"; plates.Count
```
```output
size: 0
```

#### See also
[[Stack]] · [[New]] · [[generics]]

### Stack.Clear {#cls-stack-clear}

```syntax
name.Clear()
```

Removes every item from the stack. The stack stays usable.

#### Parameters
None.

#### Returns
None.

#### Errors
None.

#### Remarks
- After `Clear`, [[Stack.Count]] is 0.

#### Example
```basic
Dim plates As New Stack(Of String)
plates.Push("red")
plates.Clear()
Print "size:"; plates.Count
```
```output
size: 0
```

#### See also
[[Stack]] · [[Stack.Count]]

### Stack.Count {#cls-stack-count}

```syntax
name.Count
```

The number of items on the stack, as an `Integer`.

#### Parameters
None. `Count` is a read-only property, so it is written without parentheses.

#### Returns
An `Integer`.

#### Errors
None.

#### Remarks
- `Count` goes up with each [[Stack.Push]] and down with each [[Stack.Pop]].

#### Example
```basic
Dim plates As New Stack(Of String)
plates.Push("red")
plates.Push("blue")
Print "items:"; plates.Count
```
```output
items: 2
```

#### See also
[[Stack]] · [[Stack.Push]] · [[Stack.Pop]]

### Stack.Peek {#cls-stack-peek}

```syntax
name.Peek() As T
```

Returns the top item without taking it off the stack.

#### Parameters
None.

#### Returns
A value of type *T*: the item pushed last that has not been popped.

#### Errors
Runtime error 5 (Illegal function call) when the stack is empty. See [[rt5]].

#### Remarks
- `Peek` does not change the stack, so [[Stack.Count]] stays the same.

#### Example
```basic
Dim plates As New Stack(Of String)
plates.Push("red")
plates.Push("green")
Print "top: "; plates.Peek()
Print "size:"; plates.Count
```
```output
top: green
size: 2
```

#### See also
[[Stack]] · [[Stack.Pop]] · [[Stack.Push]]

### Stack.Pop {#cls-stack-pop}

```syntax
name.Pop() As T
```

Takes the top item off the stack and returns it.

#### Parameters
None.

#### Returns
A value of type *T*: the item that was on top.

#### Errors
Runtime error 5 (Illegal function call) when the stack is empty. See [[rt5]].

#### Remarks
- Each `Pop` lowers [[Stack.Count]] by one.
- Test [[Stack.Count]] before popping when the stack might be empty.

#### Example
```basic
Dim plates As New Stack(Of String)
plates.Push("red")
plates.Push("green")
Print plates.Pop()
Print plates.Pop()
```
```output
green
red
```

```basic runtime-error=5
' Pop on an empty stack is illegal
Dim plates As New Stack(Of String)
Print "about to pop"
Print plates.Pop()
```
```output
about to pop
```

#### See also
[[Stack]] · [[Stack.Peek]] · [[Stack.Push]]

### Stack.Push {#cls-stack-push}

```syntax
name.Push(item)
```

Puts *item* on top of the stack.

#### Parameters
- *item* — the value to push, of type *T*.

#### Returns
None.

#### Errors
None.

#### Remarks
- Pushing grows the stack when its array is full. The growth copies the stored items, as the class overview describes.

#### Example
```basic
Dim plates As New Stack(Of String)
plates.Push("red")
plates.Push("green")
Print "size:"; plates.Count
```
```output
size: 2
```

#### See also
[[Stack]] · [[Stack.Pop]] · [[Stack.Peek]]

## StartDescribe {#ref-startdescribe}

*Function*

```syntax
StartDescribe(image As Integer [, parts As String] [, language As String]) As Job(Of Scene)
```

The background form of [[Describe]], with the same arguments and checks. It returns a [[Job]] whose result is a [[Scene]].

#### Parameters
- *image*, *parts* and *language* — as for [[Describe]]. The picture is read when the job starts, so later drawing on it does not change the job.

#### Returns
A `Job(Of Scene)`.

#### Errors
- [[rt5]] at the call for an invalid image, parts or language.
- [[rt7]] at the call when 64 jobs are already live.
- [[rt92]], [[rt93]] and [[rt94]] when the result is read with [[Job.Result]]: the mirage model is not available, the engine failed or the job was cancelled.

#### Remarks
- A job whose mirage model is not available is finished at once: [[Job.Done]] is True and reading [[Job.Result]] raises [[rt92]].
- [[AiConfidence]] and [[AiReason]] are set when the result is read, by [[Job.Result]] or [[Job.Success]].

#### Example
```basic no-run
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim j As Job(Of Scene) = StartDescribe(pic, "objects,text", "en")
j.Wait()
Dim sc As Scene = j.Result
Print sc.Objects.Count & " objects"
```

#### See also
[[Describe]] · [[Scene]] · [[Job]] · [[Job.Wait]]

## StartEmbed {#ref-startembed}

*Function*

```syntax
StartEmbed(text As String) As Job(Of Single())
```

The background form of [[Embed]]. It returns a [[Job]] at once, and the [[Job.Result]] of that job is the vector.

#### Parameters
- *text* — as for [[Embed]]: 1 to 4000 UTF-16 units.

#### Returns
A `Job(Of Single())`.

#### Errors
[[rt5]] for an empty text or one over 4000 units. Errors of the model come from the job's [[Job.Result]] as [[rt92]] or [[rt93]].

#### Remarks
- Jobs run one at a time, in the order they were started. At most 64 are live.

#### Example
```basic
Dim j As Job(Of Single()) = StartEmbed("bread with rye flour")
j.Wait()
Print "waited " & j.Done
```
```output
waited True
```

#### See also
[[Embed]] · [[Job]] · [[Job.Wait]]

## StartExtract {#ref-startextract}

*Function*

```syntax
StartExtract(text As String, sample As T) As Job(Of T)
```

The background form of [[Extract]]. *sample* is the record variable. Its fields are the values that the job keeps when the model does not fill them. The result of the job is a copy of *sample* with the filled fields.

#### Parameters
- *text* — one complete sentence with the literal values, 1 to 4000 UTF-16 units.
- *sample* — a variable of the record type *T*.

#### Returns
A `Job(Of T)`.

#### Errors
[[rt5]] for an empty text or one over 4000 units. WB2614 at compile time when *T* is not a record type with the allowed fields.

#### Remarks
- The record and its fields follow the rules of [[Extract]].

#### Example
```basic no-run
Type Order
    Item As String
    Count As Integer
End Type
Dim sample As Order
Dim j As Job(Of Order) = StartExtract("two oranges", sample)
j.Wait()
Dim o As Order = j.Result
Print o.Item
```

#### See also
[[Extract]] · [[Job]]

## StartTranscribe {#ref-starttranscribe}

*Function*

```syntax
StartTranscribe(sound As Integer [, language As String] [, keywords As String]) As Job(Of Transcript)
```

The background form of [[Transcribe]], with the same arguments and checks. It returns a [[Job]] whose result is a [[Transcript]].

#### Parameters
- *sound*, *language* and *keywords* — as for [[Transcribe]]. The sound is read when the job starts.

#### Returns
A `Job(Of Transcript)`.

#### Errors
- [[rt5]] at the call for an invalid sound, language or keywords, including keywords that contain the character with code 0.
- [[rt7]] at the call when 64 jobs are already live.
- [[rt92]], [[rt93]] and [[rt94]] when the result is read with [[Job.Result]]: the whistle model is not available, the engine failed or the job was cancelled.

#### Remarks
- Jobs run one at a time, in the order they were started. A job waits for its own model.
- A job whose whistle model is not available is finished at once: [[Job.Done]] is True and reading [[Job.Result]] raises [[rt92]].
- [[AiConfidence]] and [[AiReason]] are set when the result is read, by [[Job.Result]] or [[Job.Success]].

#### Example
```basic no-run
Dim snd As Integer = LoadSound("assets/speech.wav")
Dim j As Job(Of Transcript) = StartTranscribe(snd, "de")
Print "waiting"
j.Wait()
Dim t As Transcript = j.Result
Print t.Text
```

#### See also
[[Transcribe]] · [[Transcript]] · [[Job]] · [[Job.Wait]]

## StartUnderstand {#ref-startunderstand}

*Function*

```syntax
StartUnderstand(text As String [, tool, tool …]) As Job(Of Understanding)
```

The background form of [[Understand]], with the same tool names and the same limit of 8 Tool Sub calls per answer. It returns a [[Job]] whose result is an [[Understanding]].

#### Parameters
- *text* — the words to understand, 1 to 4000 UTF-16 units.
- *tool* — the names of the Tool Subs of this call. Without names, every Tool Sub of the program is offered.

#### Returns
A `Job(Of Understanding)`.

#### Errors
[[rt5]] for an empty text or one over 4000 units. WB2612, WB2613, WB2617 and WB3206 at compile time, as for [[Understand]].

#### Example
```basic no-run
' Looks at something. Also: look, see, schau.
Tool Sub Look(target As String)
    Print "look " & target
End Sub
Dim j As Job(Of Understanding) = StartUnderstand("look at the door", Look)
j.Wait()
Dim u As Understanding = j.Result
Print u.Calls.Count
```

#### See also
[[Understand]] · [[Understanding]] · [[Job]]

## static {#ref-static}

*Statement*

```syntax
Static *name* [As *type*] [= *constant*]
```

Declares a local variable of a [[Sub]] or a [[Function]] that keeps its value from one call to the next. Its initial value is a constant, and it is set once, when the program starts.

#### Parameters
- *name* — the variable name. The variable is local to the procedure in which it stands.
- *type* — the type of the variable. It may be left out when *constant* gives one.
- *constant* — the initial value, a constant expression such as `100`, or a name made with [[Const]].

#### Errors
- [[WB2016]] when `Static` stands outside a `Sub` or `Function`.
- [[WB2112]] when the initial value is not a constant expression.
- [[WB2009]] when neither *type* nor *constant* is given.

#### Remarks
- Without an initial value, the variable starts with the default value of its type: 0, the empty string or `False`.
- Each procedure has its own static variables. Two procedures that each declare a `Static` of the same name keep separate values.
- A recursive call uses the same static variable, because the variable belongs to the procedure and not to one call.
- A static variable keeps its value for the whole run. Use [[Dim]] for a variable that starts again on every call.
- Procedures are taught in [[procedures]].

#### Example
```basic
' Static locals keep their values between calls
Function NextId() As Integer
    Static counter As Integer = 100
    counter += 1
    Return counter
End Function
Sub Tick()
    Static n As Integer
    n += 1
    Print "tick"; n
End Sub
Print NextId(); NextId(); NextId()
Tick
Tick
```
```output
 101 102 103
tick 1
tick 2
```

> [!QBASIC]
> QBasic's `STATIC` takes no initial value, so the program sets the value on the first call. WasBas takes a constant as the initial value.

#### See also
[[Dim]] · [[Shared]] · [[Sub]] · [[Function]] · [[procedures]]

## Step {#ref-step}

*Keyword*

```syntax
For *counter* = *start* To *end* Step *step*
    *statements*
Next
```

`Step` is a keyword of [[For]]. It sets the amount by which *counter* changes after each pass. It is optional, and it follows the *end* value.

#### Parameters
- *step* — the amount to add to the counter after each pass. It is evaluated once, before the first pass, and converted to the type of the counter. Without `Step`, the amount is 1.

#### Errors
None of its own. A `Step` of 0 is not an error, but it never ends the loop (see the remarks).

#### Remarks
- A negative *step* counts down. The loop then runs while the counter is at least *end*.
- A fractional *step* is allowed when the counter is a `Single` or a `Double`.
- `Step 0` never moves the counter, so the loop runs forever unless *start* is already past *end*.
- The rest of the loop's rules, including the value of the counter after `Next`, are in [[For]].

#### Example
```basic
' Step counts down by 2, then goes up by 0.5 with a Double counter
Dim n As Integer
For n = 10 To 0 Step -2
    Print n;
Next
Print
Dim x As Double
For x = 0 To 1 Step 0.5
    Print x;
Next
Print
```
```output
 10 8 6 4 2 0
 0 0.5 1
```

#### See also
[[For]] · [[To]] · [[Next]] · [[loops]]

## Stop {#ref-stop}

*Statement*

```syntax
Stop
```

`Stop` is a statement of the language, but this build generates no code for it. It does not pause the program, and it does not end it. The program goes on with the next statement.

#### Parameters
None.

#### Errors
None.

#### Remarks
- The parser accepts `Stop` wherever a statement can stand, and the checker reports nothing for it. The code generator emits no instructions for it, so a `Stop` costs nothing when the program runs.
- The IDE's Stop button, with the Shift+F5 key, ends a run. That is a command of the IDE, not this statement.
- To end a program, use [[End]]. The program structure is taught in [[structure]].

#### Example
```basic
' Stop does nothing in this build; the program runs to the end
Print "one"
Stop
Print "two"
```
```output
one
two
```

> [!QBASIC]
> In QBasic, `STOP` halts the program and returns to the editor. WasBas's `Stop` does nothing, so a program that must halt uses [[End]].

#### See also
[[End]] · [[structure]]

## StopNarrating {#ref-stopnarrating}

{{signatures StopNarrating}}

Stops the line that is heard now and clears the queue of [[Narrate]]. Without the speech model it does nothing.

#### Parameters
None.

#### Returns
None.

#### Errors
None.

#### Example
```basic
' Afterwards nothing is heard
StopNarrating
Print Narrating()
```
```output
False
```

#### See also
[[Narrate]] · [[Narrating]] · [[StopSpeech]]

## StopSound {#ref-stopsound}

{{signatures StopSound}}

Stops every voice of the sound *snd* that is playing. The sound stays loaded, so [[PlaySound]] can start it again. To release the sound, use [[FreeSound]].

#### Parameters
- *snd* — a handle that [[LoadSound]] returned.

#### Returns
None.

#### Errors
Runtime error 5 (Illegal function call) when *snd* is not a live sound: 0, a number that was never returned, or a sound that has been freed. See [[rt5]].

#### Remarks
- A sound can play several times at once, and each playing copy is a voice. `StopSound` stops all of them.
- When nothing is playing, `StopSound` does nothing and raises no error.

#### Example
```basic runtime-error=5
' Handle 0 is never a live sound
Print "stopping"
StopSound 0
```
```output
stopping
```

The next program needs a sound file, so the handbook does not run it. The file `assets/hit.wav` must be in the project.

```basic no-run
' Start a sound effect, let it play for half a second, then stop it
Dim hit As Integer = LoadSound("assets/hit.wav")
PlaySound hit
Sleep 500
StopSound hit
Print "stopped; the sound is still loaded"
```

#### See also
[[PlaySound]] · [[LoadSound]] · [[FreeSound]] · [[Sound]]

## StopSpeech {#ref-stopspeech}

{{signatures StopSpeech}}

Stops speech and clears the queue.

#### Parameters
None.

#### Returns
None.

#### Errors
None.

#### Remarks
Use this before replacing a narration or skipping a scene. Music and synth notes continue.

#### Example
```basic no-run
Speak "Stand by", "en-GB"
StopSpeech
```

#### See also
[[Speak]] · [[Speaking]] · [[sound]]

## Str {#ref-str}

{{signatures Str}}

Converts a number or a Boolean to text. `Str$` is an alias that returns the same text.

#### Parameters
- *x* — the value to convert: an `Integer`, `Long`, `Single`, `Double` or `Boolean`.

#### Returns
A `String`. `Str(True)` is `"True"`, and `Str(False)` is `"False"`.

#### Errors
None.

#### Remarks
- The text has no leading space. [[Print]] writes a space before a positive number, so `Print 5` shows ` 5`, while `Str(5)` is `"5"`.
- In QB mode, `STR$` gives the text that QBasic gives: a space or a minus sign, then the number, with 7 digits for a
  `Single`, 16 for a `Double` and no 0 before the point. `STR$(5)` is `" 5"` and `STR$(.5)` is `" .5"`.
  `LTRIM$(STR$(n))` drops the space.
- A negative number starts with a minus sign.
- A `Single` is written with the digits described in [[Single]]. A `Double` is written with the shortest digits that identify it.
- To read text back as a number, use [[Val]]. [[String]] makes text from a character code, not from a number.

#### Example
```basic
' Str gives text without the leading space that Print adds
Print "[" & Str(42) & "]"
Print "[" & Str(-3.5) & "]"
Print Str(True) & " " & Str(False)
Dim wide As Double = 1
Print "[" & Str(wide / 8) & "]"
```
```output
[42]
[-3.5]
True False
[0.125]
```

```basic
'$DIALECT: QB
' In QB mode STR$ keeps QBasic's sign space and digits
PRINT "[" + STR$(5) + "][" + STR$(-5) + "][" + STR$(.5) + "]"
PRINT "[" + STR$(2 / 3) + "][" + STR$(2# / 3) + "]"
PRINT "Score: " + LTRIM$(STR$(100))
```
```output
[ 5][-5][ .5]
[ .6666667][ .6666666666666666]
Score: 100
```

> [!QBASIC]
> QBasic's `STR$` puts a leading space before a positive number. WasBas's `Str` adds none in the default dialect, and
> QB mode keeps QBasic's space, as the second example shows.

#### See also
[[Val]] · [[Print]] · [[Single]] · [[String]] · [[strings]]

## String {#ref-string}

{{signatures String}}

Returns a string of *n* copies of one character. `String$` is an alias that returns the same text.

#### Parameters
- *n* — the number of characters, an `Integer`.
- *code* — the character, as a UTF-16 code unit from 0 to 65535. The overload with *code* takes an `Integer`.
- *s* — a `String` whose first code unit is repeated. The overload with *s* takes a `String`, and only its first code unit is used.

#### Returns
A `String` of *n* code units. `String(0, 65)` is the empty string.

#### Errors
- Runtime error 5 (Illegal function call) when *n* is negative, when *code* is outside 0 to 65535, or when *s* is empty. See [[rt5]].
- Runtime error 7 (Out of memory) when *n* is more than 16777216. See [[rt7]].

#### Remarks
- A code unit is one unit of UTF-16. Most characters are one unit, and characters beyond the basic plane take two. [[Len]] counts in the same units.
- [[Chr]] returns a one-character string for a code, and [[Asc]] returns the code of the first character.
- [[Space]] is the same as `String` with the code 32.
- In QB mode, `STRING$(n, code)` takes a code from 0 to 255 of code page 437, as [[Chr]] does there. Another code
  raises runtime error [[rt5]].

#### Example
```basic
' String repeats a code unit, or the first unit of a text
Print String(5, 42)
Print String(3, "ab")
Print "[" & String$(0, 65) & "]"
```
```output
*****
aaa
[]
```

#### See also
[[Space]] · [[Chr]] · [[Asc]] · [[Len]] · [[strings]]

## Sub {#ref-sub}

*Statement*

```syntax
[{Public | Private}] Sub *name*[(Of *T*, ...)][([*parameter*, ...])]
    *statements*
End Sub
```

Declares a procedure that runs statements and returns no value. Call it by its name, with the arguments after the name and no parentheses, as in `Greet "Ada", 2`.

#### Parameters
- *name* — the name of the Sub. Inside a [[Class]], `Sub New` is the constructor, as taught in [[New]].
- *T* — the type parameters of a generic Sub that stands at the top level of the program.
- *parameter* — `[Optional] [ByVal | ByRef] name[()] As type [= default]`. Parameters are [[ByVal]] unless they are marked [[ByRef]], and an [[Optional]] parameter needs a constant default.

#### Returns
None. A `Sub` has no `As` clause. Use [[Function]] to return a value.

#### Errors
- [[WB2005]] when the call of a Sub is used as a value.
- [[WB1019]] when a Sub is declared inside another procedure or inside a block of statements.
- Runtime error 28 (Out of stack space) when calls nest too deeply, for example when a Sub calls itself without an end. A program cannot catch this error with [[Try]]. See [[rt28]].

#### Remarks
- A Sub can stand anywhere in the file. It runs only when it is called, and it may call itself.
- `Exit Sub` ends the Sub early. A [[Return]] with no value does the same.
- In a module other than the main file, `Public Sub` makes the Sub visible to the other files of the program.
- Inside a [[Class]] or a [[Type]], a Sub is a method.
- `Sub(...)` written inside an expression, with no name, is a lambda. Lambdas are taught in [[lambdas]].
- Procedures are taught in [[procedures]].

#### Example
```basic
' A Sub prints a line; the arguments follow its name without parentheses
Sub Greet(name As String, times As Integer)
    Dim i As Integer
    For i = 1 To times
        Print "Hello, "; name
    Next
End Sub
Greet "Ada", 2
Greet "Ben", 1
```
```output
Hello, Ada
Hello, Ada
Hello, Ben
```

#### See also
[[Function]] · [[Return]] · [[Exit]] · [[Static]] · [[Optional]] · [[ByRef]] · [[procedures]] · [[lambdas]]

## Swap {#ref-swap}

*Statement*

```syntax
Swap *variable1*, *variable2*
```

In QB mode, exchanges the values of two variables of the same type: numbers, strings, array elements or TYPE values.

#### Parameters
- *variable1*, *variable2* — two variables, array elements or TYPE fields of the same type.

#### Errors
- Compile error [[WB2135]] when the two types differ, as in `SWAP a%, b&`.

#### Remarks
- A `STRING * n` variable and a `STRING` can be swapped. The fixed one keeps its length and pads or cuts the text.
- In the default dialect, exchange two values through a third variable.

#### Example
```basic
'$DIALECT: QB
' SWAP exchanges two variables of the same type
a% = 1: b% = 2
SWAP a%, b%
l$ = "left": r$ = "right"
SWAP l$, r$
PRINT "a% is " + LTRIM$(STR$(a%)) + ", b% is " + LTRIM$(STR$(b%))
PRINT l$; " "; r$
```
```output
a% is 2, b% is 1
right left
```

```basic error=WB2135
'$DIALECT: QB
' SWAP needs two variables of the same type; a% is INTEGER and b& is LONG
a% = 1: b& = 2
SWAP a%, b&
```

#### See also
[[Dim]] · [[Short]] · [[WB2135]]

## SynthEffect {#ref-syntheffect}

{{signatures SynthEffect}}

Sets an effect on a channel or the master (0). Zero amount bypasses the effect.

#### Parameters
- *channel* — 1 to 16 for a synth channel or 0 for the master.
- *effect* — case-insensitive effect name.
- *amount* — strength from 0 to 1. Zero removes the effect.
- *rate* — 0 for the default, up to 20000. Milliseconds for delay and reverb pre-delay, Hz for modulation and filters. Drive and crush use amount alone.

#### Returns
None.

#### Errors
Runtime error [[rt5]] for an unknown name or an argument outside its range.

#### Remarks
Use reverb, delay, chorus, flanger, phaser, tremolo, autopan, drive, crush, ring, lowpass or highpass. Effects stack in insertion order. The master includes songs and samples. Speech uses a separate output.

#### Example
```basic no-run
SynthEffect 1, "delay", 0.36, 250
SynthEffect 1, "reverb", 0.2
SynthNote 1, 72
```

#### See also
[[SynthFilter]] · [[SoundLevel]] · [[sound]]

## SynthEnvelope {#ref-synthenvelope}

{{signatures SynthEnvelope}}

Sets attack, decay and release in ms and sustain from 0 to 1.

#### Parameters
- *channel* — synth channel from 1 to 16.
- *attack* — time to reach full level, 0 to 10000 ms.
- *decay* — time to reach the sustain level, 0 to 10000 ms.
- *sustain* — level while held, 0 to 1.
- *release* — fade time after release, 0 to 10000 ms.

#### Returns
None.

#### Errors
Runtime error [[rt5]] for an argument outside its range.

#### Remarks
A note first rises to full level, drops to the sustain level, then fades after the key is released. Select the patch first.

#### Example
```basic no-run
SynthPatch 1, "strings"
SynthEnvelope 1, 180, 400, 0.6, 750
SynthNote 1, 62, 1200
```

#### See also
[[SynthPatch]] · [[SynthNote]] · [[SynthStop]] · [[sound]]

## SynthFilter {#ref-synthfilter}

{{signatures SynthFilter}}

Sets the voice filter, cutoff in Hz and resonance (Q).

#### Parameters
- *channel* — synth channel from 1 to 16.
- *kind* — off, lowpass, highpass, bandpass, notch or allpass.
- *cutoff* — frequency from 20 to 20000 Hz.
- *resonance* — filter Q from 0.01 to 30. Defaults to 1.

#### Returns
None.

#### Errors
Runtime error [[rt5]] for an unknown name or an argument outside its range.

#### Remarks
A low-pass filter softens bright tones. A high-pass filter removes bass. Changes apply to the next notes.

#### Example
```basic no-run
SynthPatch 2, "saw"
SynthFilter 2, "lowpass", 1400, 3
SynthNote 2, 45, 600
```

#### See also
[[SynthPatch]] · [[SynthEffect]] · [[sound]]

## SynthNote {#ref-synthnote}

{{signatures SynthNote}}

Plays a MIDI pitch (60 = middle C) with optional delay in ms. Duration 0 holds the note.

#### Parameters
- *channel* — synth channel from 1 to 16.
- *note* — pitch from 0 to 127. Fractions give microtones.
- *ms* — duration from 0 to 60000 ms. Defaults to 250. Zero holds a key.
- *velocity* — strength from 0 to 1. Defaults to 1.
- *pan* — stereo position from -1 (left) to 1 (right). Defaults to 0.
- *delay* — start offset from 0 to 10000 ms. Defaults to 0.

#### Returns
None.

#### Errors
Runtime error [[rt5]] for an argument outside its range.

#### Remarks
Notes overlap. Use a short delay to strum a chord without blocking the drawing loop. Up to 48 voices share the live instrument. Drum patches end automatically.

#### Example
```basic no-run
SynthNote 1, 60, 700
SynthNote 1, 64, 600, 0.7, -0.5, 100
SynthNote 1, 67, 500, 0.7, 0.5, 200
```

#### See also
[[SynthPatch]] · [[SynthStop]] · [[MidiMessage]] · [[sound]]

## SynthPatch {#ref-synthpatch}

{{signatures SynthPatch}}

Selects a voice on channel 1–16 and resets its envelope and filter.

#### Parameters
- *channel* — synth channel from 1 to 16.
- *preset* — case-insensitive instrument name.

#### Returns
None.

#### Errors
Runtime error [[rt5]] for an unknown name or an argument outside its range.

#### Remarks
Choose sine, triangle, saw, square, noise, piano, epiano, organ, pluck, bell, mallet, bass, lead, brass, strings, pad, choir, flute, glass, kick, snare, hat, clap, tom or cymbal. Existing notes keep their sound.

#### Example
```basic no-run
SynthPatch 3, "glass"
SynthNote 3, 79, 340
```

#### See also
[[SynthEnvelope]] · [[SynthFilter]] · [[SynthNote]] · [[sound]]

## SynthStop {#ref-synthstop}

{{signatures SynthStop}}

Releases a pitch, a channel or all synth notes.

#### Parameters
- *channel* — 1 to 16, or 0 for all channels (default).
- *note* — 0 to 127, or -1 for all notes (default).

#### Returns
None.

#### Errors
Runtime error [[rt5]] for an argument outside its range.

#### Remarks
Held notes use the release time set by SynthEnvelope. A scheduled note that has yet to start is cancelled. Use StopSound for music files.

#### Example
```basic no-run
SynthNote 2, 48, 0
Sleep 300
SynthStop 2, 48
```

#### See also
[[SynthEnvelope]] · [[SynthNote]] · [[StopSound]] · [[sound]]

## System {#ref-system}

*Statement*

```syntax
System
```

In QB mode, ends the program, as [[End]] does. QBasic returned to DOS with it.

#### Remarks
- No statement after `SYSTEM` runs.

#### Example
```basic
'$DIALECT: QB
' SYSTEM ends the program, as END does
FOR i% = 1 TO 5
    PRINT "step " + LTRIM$(STR$(i%))
    IF i% = 2 THEN SYSTEM
NEXT i%
PRINT "never printed"
```
```output
step 1
step 2
```

#### See also
[[End]] · [[Stop]]

## Split {#ref-split}

{{signatures Split}}

Splits text at each occurrence of a separator and returns a String array. Empty pieces are preserved.
