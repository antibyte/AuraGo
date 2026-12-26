---
id: reference-d
title: Data to DrawText
summary: The keywords, builtins and prelude procedures from Data to DrawText, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with D, and the prelude procedure
[[DrawParticles]] of chapter [[particles]]. Each entry gives the form, the rules and an example.

## Data {#ref-data}

*Statement*

```syntax
Data *item* [, *item* ...]
```

Lists constant numbers and strings for [[Read]]. The items of all `Data` statements form one list, in the order in
which the statements stand in the program.

#### Parameters
- *item* — a number, with an optional `+` or `-` sign, or a string in double quotes, as in `"apple"`. Every other item
  is a compile error.

#### Errors
- Compile error [[WB1010]] in the default dialect when an item is neither a number nor a string, for example a name
  or an expression such as `1 + 2`.
- Runtime error [[rt4]] (Out of DATA) when [[Read]] needs an item after the last one in the list.
- Runtime error [[rt13]] (Type mismatch) when [[Read]] takes a string item into a numeric variable.

#### Remarks
- A `Data` statement can stand anywhere in the main file, before or after the code that reads it. In an imported module
  it stands inside a procedure.
- [[Read]] takes the items in order, and each `Read` continues after the last item it took. [[Restore]] moves back to
  the first item, or to the first item after a label.
- A number is stored as a `Double` and converted when it is read. Reading it into an `Integer` variable converts it;
  reading it into a `String` variable gives the text as it was written in the `Data` statement.
- Only constants can be listed. To keep values that a program computes, store them in an array.
- In QB mode, an item may also be unquoted text, as in `DATA apple, 1.25`. It reads as text into a string variable
  and as a number into a numeric one. Text that is not a number raises [[rt13]] there, and an empty item reads as 0.
- The chapter [[data]] teaches `Data`, `Read` and `Restore` in context.

#### Example
```basic
' Read takes the DATA items in order and adds up the prices
Dim fruit As String
Dim price As Double
Dim total As Double
Dim i As Integer
For i = 1 To 3
    Read fruit, price
    Print fruit & ": " & price
    total += price
Next
Print "total: " & total
Data "apple", 0.5, "pear", 0.75, "plum", 1.25
```
```output
apple: 0.5
pear: 0.75
plum: 1.25
total: 2.5
```

```basic runtime-error=4
' Read past the last DATA item raises error 4
Dim n As Integer
Read n
Print "first: " & n
Read n
Data 7
```
```output
first: 7
```

#### See also
[[Read]] · [[Restore]] · [[Dim]] · [[data]]

## Date {#ref-date}

`Dim due As Date = #2024-02-29#` stores a calendar day. Write the four-digit year, month and day in that order. Comparison follows calendar order.

## DbClose {#ref-dbclose}

{{signatures DbClose}}

Releases a database after use. Requires `database.open`.

#### Parameters
- *database* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print DbClose("shop")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## DbCreateTable {#ref-dbcreatetable}

{{signatures DbCreateTable}}

Creates a table with a JSON column definition. Requires `database.create`.

#### Parameters
- *database* — text.
- *table* — text.
- *columns* — JSON string.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print DbCreateTable("shop", "customers", "{""name"":""TEXT""}")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## DbDelete {#ref-dbdelete}

{{signatures DbDelete}}

Deletes matching rows. A filter is required. Requires `database.delete`.

#### Parameters
- *database* — text.
- *table* — text.
- *filter* — JSON string.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print DbDelete("shop", "customers", "{""id"":1}")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## DbInsert {#ref-dbinsert}

{{signatures DbInsert}}

Inserts a JSON object. Requires `database.insert`.

#### Parameters
- *database* — text.
- *table* — text.
- *row* — JSON string.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print DbInsert("shop", "customers", "{""name"":""Max""}")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## DbOpen {#ref-dbopen}

{{signatures DbOpen}}

Opens a named SQLite database and applies declared tables. Requires `database.open`.

#### Parameters
- *database* — text.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print DbOpen("shop")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## DbQuery {#ref-dbquery}

{{signatures DbQuery}}

Runs a named SELECT with bound parameters. Requires `database.named_queries`.

#### Parameters
- *database* — text.
- *query* — text.
- *params* — optional JSON string.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print DbQuery("shop", "adults")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## DbSelect {#ref-dbselect}

{{signatures DbSelect}}

Selects rows matching a JSON filter. Requires `database.read`.

#### Parameters
- *database* — text.
- *table* — text.
- *filter* — optional JSON string.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print DbSelect("shop", "customers")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## DbUpdate {#ref-dbupdate}

{{signatures DbUpdate}}

Updates matching rows. A filter is required. Requires `database.update`.

#### Parameters
- *database* — text.
- *table* — text.
- *changes* — JSON string.
- *filter* — JSON string.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print DbUpdate("shop", "customers", "{""name"":""Kim""}", "{""id"":1}")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## Decide {#ref-decide}

{{signatures Decide}}

Evaluates JSON questions and options. Requires `decisions`.

#### Parameters
- *request* — JSON string.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print Decide("{}")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## Decimal {#ref-decimal}

`Dim total As Decimal = 0.1D + 0.2D` yields `0.3`. Magnitudes stay below 10^28. At 28 fractional digits rounding chooses the nearest value, with ties to even.

## Declare {#ref-declare}

*Statement*

```syntax
Declare Sub *name* [CDecl] [Alias "*text*"] [([*parameter*, ...])]
Declare Function *name* [CDecl] [Alias "*text*"] [([*parameter*, ...])]
```

Announces a `SUB` or `FUNCTION` of the same file in QB mode. WasBas does not need the line, because a procedure can be
called before its body. It checks that the declaration matches the procedure.

#### Parameters
- *name* — the name of a `SUB` or `FUNCTION` in the same file.
- *parameter* — the parameters, as in the procedure's own first line. `CDecl` and `Alias` are accepted and ignored.

#### Errors
- Compile error [[WB2018]] when the file has no `SUB` or `FUNCTION` with that name and number of parameters.
- Compile error [[WB1019]] when `DECLARE` stands inside a procedure.

#### Remarks
- The QBasic editor wrote `DECLARE` lines on its own. Programs typed in from QBasic keep them, and WasBas checks them.

#### Example
```basic
'$DIALECT: QB
' DECLARE names a SUB before its body; the parameter list must match
DECLARE SUB Greet (who AS STRING)
Greet "Ada"
SUB Greet (who AS STRING)
    PRINT "Hello, "; who
END SUB
```
```output
Hello, Ada
```

#### See also
[[Sub]] · [[Function]] · [[WB2018]] · [[procedures]]

## Def FN {#ref-def}

*Statement*

```syntax
Def FN*name*[(*parameter*[, *parameter*]...)] = *expression*
```

Defines a one-line function in QB mode. Its name starts with `FN`, and a call writes the whole name, as in
`FNsq(3)`. The type of the result comes from the name's suffix or its `DEFINT` letter range.

#### Parameters
- *name* — the rest of the function name after `FN`, with an optional type suffix such as `$`.
- *parameter* — a parameter name, with an optional suffix or `As` clause.
- *expression* — the value of the function. It can use the parameters and every module variable.

#### Errors
- Compile error [[WB4107]] for a multi-line `DEF FN`: a `DEF FN` line without `=`, `EXIT DEF` or `END DEF`. Write a
  `FUNCTION` instead.
- Compile error [[WB1010]] when the name after `DEF` does not start with `FN`.
- Compile error [[WB4101]] for `DEF SEG`, which selects DOS memory.

#### Remarks
- A `DEF FN` function belongs to the module. A `FUNCTION` has its own variables and can have many lines; see
  [[Function]].

#### Example
```basic
'$DIALECT: QB
' DEF FN defines a one-line function; its name starts with FN
DEF FNsq(x) = x * x
DEF FNtag$(s$) = "<" + s$ + ">"
PRINT FNtag$("qb") + " " + LTRIM$(STR$(FNsq(1.5)))
```
```output
<qb> 2.25
```

#### See also
[[Function]] · [[DefInt]] · [[WB4107]] · [[procedures]]

## DefInt {#ref-defint}

*Statement*

```syntax
DefInt *letter*[-*letter*] [, *letter*[-*letter*]]...
DefLng *letter*[-*letter*] [, ...]
DefSng *letter*[-*letter*] [, ...]
DefDbl *letter*[-*letter*] [, ...]
DefStr *letter*[-*letter*] [, ...]
```

{{names DefLng, DefSng, DefDbl, DefStr}}

In QB mode, sets the type of names by their first letter:
- `DEFINT` gives `INTEGER` (a [[Short]]);
- `DEFLNG` gives `LONG` (an [[Integer]]);
- `DEFSNG` gives `SINGLE`;
- `DEFDBL` gives `DOUBLE`;
- `DEFSTR` gives `STRING`.

#### Parameters
- *letter* — a letter, or a range such as `I-N`. `A-Z` covers every name.

#### Remarks
- A name with a type suffix, or one declared with `As`, keeps that type.
- For any other name, the last DEF statement before the name that covers its first letter decides. Inside a `SUB` or
  `FUNCTION`, the DEF statements before the procedure count. Without one, the name is a `SINGLE`.
- `DEFINT A-Z` on the first lines makes every plain name an `INTEGER`. Many QBasic programs start that way.

#### Example
```basic
'$DIALECT: QB
' DEFINT I-K makes names that start with I, J or K INTEGER; other names stay SINGLE
DEFINT I-K
x = 2.75
i = x
PRINT "x is " + LTRIM$(STR$(x)) + ", i is " + LTRIM$(STR$(i))
```
```output
x is 2.75, i is 3
```

#### See also
[[Dim]] · [[Short]] · [[Single]] · [[types]]

## Delegate {#ref-delegate}

`Delegate Sub Notice(n As Integer)` names a callback signature. `Delegate Function Check(n As Integer) As Boolean` names a function signature. Use [[ref-addressof]] to bind a matching procedure.

## DeleteData {#ref-deletedata}

{{signatures DeleteData}}

Removes *key* and its value from the program's store. A key that is not there is no error.

#### Parameters
- *key* — the name of the value, 1 to 64 characters.

#### Errors
- Runtime error 5 (Illegal function call) when *key* is empty or longer than 64 characters. See [[rt5]].

#### Remarks
- [[SaveData]] stores a value and [[LoadData]] reads it. All three work in both dialects.

#### Example
```basic
' After DeleteData, LoadData gives an empty String
SaveData "name", "Ada"
DeleteData "name"
Print "[" & LoadData("name") & "]"
```
```output
[]
```

#### See also
[[SaveData]] · [[LoadData]]

## DeltaTime {#ref-deltatime}

{{signatures DeltaTime}}

Returns the time in seconds that the last frame took. A frame ends at each [[Flip]], so `DeltaTime` is the time between
the last two `Flip` calls. Multiply a speed in units per second by it to move an object the right distance in each
frame.

#### Parameters
None.

#### Returns
A `Double` in seconds.

#### Errors
None.

#### Remarks
- Before the first `Flip`, `DeltaTime` is 1/60 second, about 0.0167.
- A frame that takes longer than a quarter of a second counts as a quarter of a second. A long pause, such as a hidden
  browser tab, therefore does not make the next frame jump far.
- A run without a display, such as the handbook's checks, counts every frame as exactly 1/60 second.
- [[FixedStep]] is the better tool for physics that must update in fixed steps, because it does not depend on the
  frame rate.
- [[Millisecs]] gives the time since the program started, when the program needs a clock instead of a frame time.

#### Example
```basic
' DeltaTime before the first Flip is one frame, 1/60 second
Print "frame time in ms: " & Int(DeltaTime() * 1000 + 0.5)
```
```output
frame time in ms: 17
```

```basic graphics frames=60 title="A ball moving at 120 pixels a second"
' The ball moves 120 pixels in each second, however many frames pass
Screen 320, 180
Dim x As Double = 20
Dim frame As Integer
For frame = 1 To 60
    x += 120 * DeltaTime()
    Cls RGB(16, 24, 48)
    Circle x, 90, 8, RGB(255, 200, 0)
    Flip
Next
```

#### See also
[[Flip]] · [[FixedStep]] · [[SetFPS]] · [[Millisecs]] · [[moving-pictures]]

## Describe {#ref-describe}

*Function*

```syntax
Describe(image As Integer [, parts As String] [, language As String]) As Scene
```

Lets the model mirage describe a picture as a [[Scene]]: its objects with boxes, outlines and scores, the text that it can read, and the background and the style of the picture. The call waits for the result. The model runs on the device. [[StartDescribe]] does the same in the background.

#### Parameters
- *image* — the handle of an image: from [[LoadImage]], [[CreateImage]] or [[CamImage]], which is the live camera picture.
- *parts* — the parts to describe, separated by commas: `objects`, `text` and `scene`. The default is `"objects,text,scene"`. A name may appear only once, and at least one name is needed. The names may come in any order, and upper case, lower case and spaces around the names do not matter.
- *language* — `""` for automatic, or one of `en`, `de`, `fr`, `es`, `it`, `nl` or `pl`. The code is passed to the engine with the picture.

#### Returns
A [[Scene]]. The model is asked only for the parts in *parts*. A part that is missing from its answer comes back empty: its list is empty and its text is `""`.

#### Errors
- [[rt5]] when *image* is not a valid image, when *parts* is empty, names something other than `objects`, `text` or `scene`, or names a part twice, or when *language* is not in the list.
- [[rt7]] when 64 jobs are already live.
- [[rt92]] when the mirage model is not available and [[rt93]] when the engine fails. [[AiReason]] gives the reason.

#### Remarks
- **Coordinates.** Every box and outline is in whole pixels of the picture as it was given to Describe. The model answers on a grid from 0 to 1000 for each side. A grid value *g* on a side of *n* pixels becomes *g* × *n* / 1000, rounded to the nearest whole pixel with halves going up, and kept between 0 and *n*. The width of a box is the difference of its two rounded edges. Outline points are not rounded.
- **Large pictures.** When the longer side is more than 512 pixels, the model gets a smaller copy whose longer side is 512 pixels. The coordinates still refer to the original picture.
- **Transparent pixels** count as black.
- **Outlines.** An object without an outline has an empty [[SceneObject.Outline]].
- **Text.** Reading text works for Latin script and may split a word into two pieces. [[SceneText.Text]] is model output: see [[Transcript]] for how a program treats it.
- **Weak cases.** Detections on screenshots and drawings are weak.
- **Confidence.** After a result is read, [[AiConfidence]] is the mean score of the objects, and 0 when there are none. [[AiReason]] is `""` after a Describe that gave an answer, also when it found no objects. Both are for display only: the program has no threshold setting.
- **Speed.** In a test, the vision model described a 256 × 256 test picture in about 4.2 s, and it placed the box of a rectangle within 8 pixels.
- **Camera.** [[CamImage]] works. The current camera picture is used.
- **Privacy.** Nothing leaves the device. The picture is processed on the device.

#### Example
```basic no-run
' List the objects of a photo with the position and size of each box, and the text on it
Dim pic As Integer = LoadImage("assets/kitchen.jpg")
Dim sc As Scene = Describe(pic, "objects,text")
For Each o In sc.Objects
    Print o.Name & " " & o.X & " " & o.Y & " " & o.Width & " " & o.Height
Next
For Each tx In sc.Texts
    Print "text: " & tx.Text
Next
```

#### See also
[[StartDescribe]] · [[Scene]] · [[SceneObject]] · [[SceneText]] · [[AiConfidence]] · [[rt92]]

## Dim {#ref-dim}

*Statement*

```syntax
Dim [Shared] *name* [(*bounds*)] [As *type* [= *value*]] [, ...]
Dim *name* = *value*
Static *name* [(*bounds*)] [As *type* [= *value*]]
```

Declares variables and arrays. A variable is declared before its first use, as [[Option]] `Explicit` requires by
default. `Static` declares a local variable that keeps its value between calls.

#### Parameters
- *name* — the name of the variable or array. Names are not case-sensitive.
- *bounds* — the size of an array: `(10)` gives the indexes 0 to 10, `(1 To 3)` gives 1 to 3, and `(2, 3)` gives two
  dimensions. An empty pair `()` declares a dynamic array with no elements yet, which [[ReDim]] sets.
- *type* — the type of the variable. `As New` followed by a class name and arguments creates an object at once.
- *value* — the starting value. Without `As`, the type comes from the value. A `Static` value must be a constant.

#### Errors
- Compile error [[WB2009]] when a name has neither `As` nor an initializer, because WasBas cannot tell its type.
- Compile error [[WB2002]] when a name is declared twice in the same scope.
- Compile error [[WB2016]] when `Static` stands outside a `Sub` or `Function`.
- Compile error [[WB2001]] when a program uses a name that was never declared.

#### Remarks
- `Dim a, b As Integer` gives both names the type `Integer`. A name without `As` takes the type of the next `As` in the
  same statement.
- A new variable starts as 0, as `False`, as the empty string, or as [[Nothing]] for a class. An array's elements start
  the same way.
- A `Dim` at the top level of a module declares a global. Every `Sub` and `Function` can use it. [[Shared]] makes the same
  thing explicit.
- A `Dim` inside a `Sub`, a `Function` or a block such as `If` or `For` declares a local. The local starts fresh each
  time the `Dim` runs. A local may hide a global, but a second local of the same name in the same scope is an error.
- `Static` inside a procedure gives the local a value that is kept from one call to the next. The first call starts it,
  and later calls continue from the last value.
- The chapter [[variables]] teaches `Dim` with examples, and [[arrays]] covers the array forms.

#### Example
```basic
' Dim declares variables, with or without a type and a start value
Dim count As Integer
Dim a, b As Integer
Dim ratio As Double = 0.5
Dim label = "items"
Dim names(2) As String
count = 3
a = 4
b = a * count
names(0) = "Ada"
Print label & ": " & count & ", " & b & ", " & ratio
Print "names(0) = " & names(0) & ", names(2) empty: " & (names(2) = "")
```
```output
items: 3, 12, 0.5
names(0) = Ada, names(2) empty: True
```

```basic
' Static keeps its value between calls; a plain Dim starts again each time
Sub Tick()
    Static calls As Integer
    Dim fresh As Integer
    calls += 1
    fresh += 1
    Print "calls: " & calls & ", fresh: " & fresh
End Sub
Tick
Tick
```
```output
calls: 1, fresh: 1
calls: 2, fresh: 1
```

```basic error=WB2009
' A Dim needs a type or a start value
Dim total
Print total
```

#### See also
[[ReDim]] · [[Erase]] · [[Const]] · [[Static]] · [[Shared]] · [[variables]]

## DirectCast {#ref-directcast}

*Keyword*

```syntax
DirectCast(*expression*, *type*)
```

Converts a value to *type* and checks at run time that the object really is of that class or interface. `DirectCast`
keeps the object and gives it the type, so that its members can be used.

#### Parameters
- *expression* — the object to convert. `Nothing` is also accepted and stays `Nothing`. An `Integer` can be converted to
  an enum type.
- *type* — the class, the interface or the enum type to convert to.

#### Returns
The object as a value of *type*.

#### Errors
- Compile error [[WB2132]] when the conversion can never succeed, for example between two classes that are not related
  by inheritance, or to a numeric type from a different type.
- Runtime error [[rt13]] (Type mismatch) when the object is not an instance of *type*, for example when a `Pear` object
  is converted to `Apple`.

#### Remarks
- Converting to a base class always works, because every subclass object is also an instance of its base class. Only a
  conversion to a subclass can fail.
- Use [[TryCast]] when a mismatch is expected and the program should continue. It gives `Nothing` in that case.
- Use [[TypeOf]] … [[Is]] when the program only needs to know the class of an object.
- [[CType]] does the same check for classes, and also converts numbers and enum values.
- The chapter [[inheritance]] shows the class hierarchy that these conversions follow.

#### Example
```basic
' DirectCast gives an Apple reference back its real class
Class Fruit
End Class
Class Apple
    Inherits Fruit
End Class
Class Pear
    Inherits Fruit
End Class
Dim basket As Fruit = New Apple()
Dim crate As Apple = DirectCast(basket, Apple)
Print "crate holds an apple: " & (crate Is basket)
```
```output
crate holds an apple: True
```

```basic runtime-error=13
' A Pear is a Fruit, but it is not an Apple, so the conversion stops the program
Class Fruit
End Class
Class Apple
    Inherits Fruit
End Class
Class Pear
    Inherits Fruit
End Class
Dim basket As Fruit = New Pear()
Print "converting"
Dim crate As Apple = DirectCast(basket, Apple)
Print "not reached"
```
```output
converting
```

#### See also
[[TryCast]] · [[CType]] · [[TypeOf]] · [[Is]] · [[inheritance]] · [[interfaces]]

## Do … Loop {#ref-do}

*Statement*

```syntax
Do [{While | Until} *condition*]
    *statements*
Loop

Do
    *statements*
Loop [{While | Until} *condition*]
```

Repeats *statements* until the loop is left. A condition can stand after `Do`, which tests it before each pass, or after
`Loop`, which tests it after each pass. Without a condition, the loop repeats until an [[Exit]] `Do` or an [[End]]
statement, or a jump, leaves it.

#### Parameters
- *condition* — a `Boolean` or numeric expression. `While` repeats the body while the condition is true, and `Until`
  repeats it until the condition becomes true.

#### Errors
- Compile error [[WB1016]] when a condition stands both after `Do` and after `Loop`.
- Compile error [[WB1013]] when a `Do` has no matching `Loop`.
- Compile error [[WB1020]] when `Exit Do` stands outside a `Do` loop.
- Compile error [[WB1021]] when `Continue Do` stands outside a `Do` loop.

#### Remarks
- A condition after `Do` can be tested before the first pass, so the body may not run at all. A condition after `Loop`
  is tested after each pass, so the body runs at least once.
- `Do While` and `Do Until` are the same loop with the test reversed. `Do While x` runs while `x` is true, and
  `Do Until x` runs until `x` is true.
- A `Do` loop without a condition is an endless loop. It ends when `Exit Do` runs, and the chapter [[loops]] shows the
  usual pattern.
- [[Continue]] `Do` skips the rest of the body and tests the condition again.
- `While … Wend` is the older loop with a condition before each pass. [[While]] describes it.
- The chapter [[loops]] compares the forms, with the table of the right loop for each job.

#### Example
```basic
' Do While tests before each pass; Loop Until tests after it
Dim n As Integer = 1
Do While n < 4
    Print n;
    n += 1
Loop
Print
Dim tries As Integer
Do
    tries += 1
Loop Until tries >= 3
Print "tries: " & tries
Dim square As Integer
Do
    square += 1
    If square * square > 50 Then Exit Do
Loop
Print "first square above 50 is " & square * square
```
```output
 1 2 3
tries: 3
first square above 50 is 64
```

#### See also
[[Exit]] · [[Continue]] · [[While]] · [[Until]] · [[Loop]] · [[loops]]

## DocxCreate {#ref-docxcreate}

{{signatures DocxCreate}}

Creates a Writer document in data. Requires `docx`.

#### Parameters
- *path* — text.
- *document* — JSON string.

#### Remarks
Returns a job handle. Wait for completion before using its result. Offline execution returns a failed job.

#### Example
```basic
Print DocxCreate("data/example.txt", "{}")
```

#### See also
[[HostCan]] · [[HostState]] · [[HostResult]] · [[HostError]] · [[HostClose]]

## Double {#ref-double}

*Type*

```syntax
Double
```

The type of a 64-bit floating-point number. It is the default type of a number with a decimal point, and it holds
fractions, such as 0.5 or 3.14159.

#### Remarks
- A literal with a decimal point, such as 2.5, is a `Double`. A whole number literal is an `Integer`, or a `Long` when it
  is too large for an `Integer`.
- `/` always gives a `Double`, or a `Single` when both sides are `Single`. `^` gives a `Double` too.
- Arithmetic uses the wider of the two types: an `Integer` with a `Double` gives a `Double`.
- A `Double` converts to a whole number with [[CInt]] or [[CLng]], which round. [[Int]] rounds down and [[Fix]] cuts off
  the fraction.
- A `Double` holds about 15 to 16 significant digits. Values such as 0.1 have no exact binary form, so a sum of them can
  differ from the expected value by a tiny amount.
- A new `Double` variable starts as 0.

> [!QBASIC]
> QBasic marks a double-precision variable with the suffix `#`, as in `price# = 2.5`. WasBas writes `As Double` instead,
> as Visual Basic .NET does.

#### Example
```basic
' Double stores fractions; / always gives a Double, and \ cuts off the fraction
Dim price As Double = 2.5
Dim share As Double
share = 7 / 2
Print "price: " & price
Print "7 / 2 = " & share
Print "7 \ 2 = " & 7 \ 2
```
```output
price: 2.5
7 / 2 = 3.5
7 \ 2 = 3
```

#### See also
[[Single]] · [[Integer]] · [[CDbl]] · [[CInt]] · [[types]]

## Draw {#ref-draw}

*Statement*

```syntax
Draw *commands*
```

In QB mode, draws lines with the pen commands in the string *commands*. The pen starts at the last point of the
graphics screen.

#### Parameters
- *commands* — a string of commands. Letters may be upper or lower case. Spaces and `;` between commands are skipped.

| Command | Effect |
|---|---|
| `U` *n*, `D` *n*, `L` *n*, `R` *n* | Move up, down, left or right by *n* units (default 1) |
| `E` *n*, `F` *n*, `G` *n*, `H` *n* | Move diagonally: up-right, down-right, down-left, up-left |
| `M` *x*,*y* | Move to the point *x*, *y*; with a sign on *x*, as in `M+5,-3`, move by that much |
| `B` | Prefix: the next move does not draw |
| `N` | Prefix: the next move draws, and the pen returns |
| `C` *n* | Draw the next lines in colour *n* |
| `S` *n* | Scale: a unit is *n*/4 pixels, 1 to 255 (default 4) |
| `A` *n* | Turn the moves by *n* × 90 degrees, 0 to 3 |
| `TA` *n* | Turn the moves by *n* degrees, -360 to 360 |
| `P` *c*,*b* | Paint from the pen with colour *c* up to the border colour *b* |

#### Errors
- Runtime error 5 (Illegal function call) in SCREEN 0, for `X`, `=` or an unknown letter, and for a missing or
  out-of-range number. See [[rt5]].

#### Remarks
- Each relative move is turned counter-clockwise by A·90 + TA degrees and scaled by S/4. It is then rounded to whole
  pixels, so a long path of small moves can end a pixel away from QBasic's.
- `C`, `S`, `A` and `TA` keep their values for later `DRAW` statements until the next [[Screen]].

#### Example
```basic graphics frames=1 title="A house drawn with DRAW"
'$DIALECT: QB
' Walls and roof with pen moves, a red fill with P, then a yellow door
SCREEN 13
DRAW "BM140,150 C15 U40 E20 F20 D40 L40"
DRAW "BM160,130 P4,15"
DRAW "BM150,150 C14 U15 R10 D15"
```

#### See also
[[Paint]] · [[Screen]] · [[PReset]] · [[differences]]

## DrawImage {#ref-drawimage}

{{signatures DrawImage}}

Draws the whole image *img*. `DrawImage img, x, y` puts its top left corner at *x*, *y* and draws it at its own size.
`DrawImage img, x, y, width, height` scales the whole image into the rectangle that starts at *x*, *y* and is *width*
pixels wide and *height* pixels high. The image keeps its transparent pixels, so the background shows through them.

#### Parameters
- *img* — the handle of the image, from [[CreateImage]], [[LoadImage]], [[CamImage]] or [[CamSnapshot]].
- *x*, *y* — the top left corner in pixels, as `Double` values. They are world units while a [[Camera]] is on.
- *width*, *height* — the size of the rectangle in pixels, as `Double` values. A width or height of 0 or less draws
  nothing.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *img* is not the handle of a live image.

#### Remarks
- `DrawImage` always draws the whole image. To draw one frame of a sheet of frames, use [[DrawSprite]].
- Like every drawing command, `DrawImage` paints the frame that is being drawn. The picture reaches the screen with
  the next [[Flip]], as described there.
- To turn an image, use [[DrawSprite]], which takes an angle and a scale. The form with *width* and *height* scales
  without turning.
- The chapter [[images]] covers images, and [[drawing-commands]] lists the other drawing commands.
- [[ImagePixels]] reads every pixel of an image, and [[CamImage]] is the live picture from the camera.

#### Example
```basic graphics title="DrawImage draws a whole image"
' A small checked image, drawn at the top left of the screen
Screen 320, 180
Cls RGB(16, 32, 64)
Dim tile As Integer
Dim x As Integer
Dim y As Integer
tile = CreateImage(8, 8)
For x = 0 To 7
    For y = 0 To 7
        If (x + y) Mod 2 = 0 Then
            SetPixel tile, x, y, RGB(255, 200, 0)
        Else
            SetPixel tile, x, y, RGB(200, 60, 200)
        End If
    Next
Next
DrawImage tile, 20, 20
Flip
```

```basic runtime-error=5
' DrawImage needs the handle of an image that is still in use
DrawImage 99, 0, 0
Print "not reached"
```

With four numbers after the handle, the image is scaled into a rectangle. This example stretches a 4 by 2 image over
120 by 60 pixels:

```basic graphics title="DrawImage with a size"
' A 4 by 2 image stretched over a 120 by 60 rectangle
Screen 320, 180
Cls RGB(16, 32, 64)
Dim band As Integer = CreateImage(4, 2)
SetPixel band, 0, 0, RGB(255, 200, 0)
SetPixel band, 3, 1, RGB(200, 60, 200)
DrawImage band, 100, 60, 120, 60
Flip
```

#### See also
[[DrawSprite]] · [[CreateImage]] · [[LoadImage]] · [[SetPixel]] · [[ImagePixels]] · [[images]]

## DrawParticles {#ref-drawparticles}

*Sub*

```syntax
DrawParticles [*e*]
```

Draws the live particles of all emitters, or of one emitter. `DrawParticles` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *e* — the handle of an emitter. 0, the default, draws all emitters in the order in which they were created.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *e* is neither 0 nor a live emitter. The error reports the line of the call.

#### Remarks
- Like the other drawing commands, `DrawParticles` draws at the point of the program where it is called, and the particles appear at the next [[Flip]]. Call it in each frame, after [[UpdateParticles]].
- Each emitter draws with its own blend mode from [[ParticleBlend]]. The mode applies to its particles only, and [[SetBlend]] stays as it was for the drawing that follows.
- [[SetAlpha]] acts on particles too: it multiplies the opacity of each particle.
- The camera applies as it does to [[DrawSprite]], so particles live in world coordinates. After [[CameraOff]] they are drawn in screen pixels.
- An emitter with normal or multiply blending draws its oldest particles first, so newer ones lie on top.
- Before the first emitter is created, `DrawParticles` draws nothing.

#### Example
```basic graphics frames=120 title="Smoke behind a house, sparks in front"
' The smoke is drawn before the house, the sparks after it
Screen 320, 180
Dim smoke As Integer = ParticlePreset("smoke", 238, 58, 0.7)
Dim sparks As Integer = CreateParticles(300)
ParticlePosition sparks, 238, 52, True
ParticleRate sparks, 40, 0.8
ParticleMotion sparks, 60, 270, 25, 0, 50
ParticleLook sparks, RGB(255, 220, 120), RGB(255, 80, 0), 4, 1
Dim frame As Integer
For frame = 1 To 120
    UpdateParticles
    Cls RGB(20, 24, 50)
    DrawParticles smoke
    Triangle 110, 100, 290, 100, 200, 54, RGB(80, 40, 36)
    Rect 230, 52, 16, 40, RGB(60, 42, 40)
    Rect 120, 100, 160, 80, RGB(52, 38, 40)
    DrawParticles sparks
    Flip
Next
```

#### See also
[[UpdateParticles]] · [[ParticleBlend]] · [[CreateParticles]] · [[DrawSprite]] · [[particles]]

## DrawSprite {#ref-drawsprite}

{{signatures DrawSprite}}

Draws one frame of the image *img*, centred on *x*, *y*. The frame can be turned by *angle* degrees and scaled by
*scale*. An image with no frames set by [[SetFrames]] has one frame, numbered 0.

#### Parameters
- *img* — the handle of the image, from [[CreateImage]] or [[LoadImage]].
- *x*, *y* — the centre of the frame, as `Double` values.
- *angle* — the turn in degrees, a `Double` that defaults to 0. Positive angles turn the frame clockwise.
- *scale* — the size factor, a `Double` that defaults to 1. A scale of 2 makes the frame twice as large.
- *frame* — the number of the frame, an `Integer` that defaults to 0. The frames are numbered from 0, row by row.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *img* is not the handle of a live image, or when *frame* is below 0
  or not less than the number of frames.

#### Remarks
- [[SetFrames]] cuts an image into frames of the same size. `DrawSprite` then draws one of them, which is how a sheet of
  animation frames is used.
- The centre of the frame is at *x*, *y*, so the frame is drawn half its width to the left and half its height above.
- [[DrawImage]] draws the whole image at a corner, without a turn or a scale.
- The chapter [[images]] shows sprite sheets and frames.

#### Example
```basic graphics title="DrawSprite turns and scales a tile"
' The same checked tile drawn once plain and once turned and scaled
Screen 320, 180
Cls RGB(16, 32, 64)
Dim tile As Integer
Dim x As Integer
Dim y As Integer
tile = CreateImage(8, 8)
For x = 0 To 7
    For y = 0 To 7
        If (x + y) Mod 2 = 0 Then
            SetPixel tile, x, y, RGB(255, 200, 0)
        Else
            SetPixel tile, x, y, RGB(200, 60, 200)
        End If
    Next
Next
DrawSprite tile, 60, 90
DrawSprite tile, 200, 90, 45, 4
Flip
```

```basic runtime-error=5
' An image without SetFrames has only frame 0
Dim tile As Integer
tile = CreateImage(8, 8)
DrawSprite tile, 20, 20, 0, 1, 1
Print "not reached"
```

#### See also
[[DrawImage]] · [[SetFrames]] · [[CreateImage]] · [[LoadImage]] · [[images]]

## DrawSpriteQuad {#ref-drawspritequad}

{{signatures DrawSpriteQuad}}

Maps a frame to four world corners in top-left, top-right, bottom-right, bottom-left order.

#### Parameters
- *image* — a live image handle from [[CreateImage]] or [[LoadImage]].
- *ax*, *ay*, *bx*, *by*, *cx*, *cy*, *dx*, *dy* — the four world positions in texture order.
- *frame* — the zero-based frame number, default 0.

#### Returns
None.

#### Errors
Runtime error 5 for an invalid image handle or frame.

#### Remarks
The top left to bottom right diagonal splits the frame into two affine triangles. Keep corner order consistent when joining several strips. The current camera, opacity and blend apply.

#### Example
```basic graphics title="Mapping a checkerboard to a sail"
Screen 240, 150
Cls RGB(13, 24, 50)
Dim tile As Integer = CreateImage(8, 8)
Dim x, y As Integer
For y = 0 To 7
    For x = 0 To 7
        SetPixel tile, x, y, RGB(235, 80 + ((x+y) Mod 2)*130, 70)
    Next
Next
DrawSpriteQuad tile, 30, 20, 200, 36, 166, 101, 42, 138
Flip
```

#### See also
[[images]] · [[DrawSprite]] · [[SetFrames]] · [[FrameCount]]

## DrawText {#ref-drawtext}

{{signatures DrawText}}

Draws the string *text* with its top left corner at *x*, *y*. The text is drawn at the size set by [[TextSize]], which
is 16 pixels when the program does not set it.

#### Parameters
- *x*, *y* — the top left corner in pixels, as `Double` values.
- *text* — the string to draw. It can be any text, including the result of `&`.
- *color* — the colour of the letters, an `Integer` that defaults to 16777215, which is white (`&HFFFFFF`).

#### Errors
None.

#### Remarks
- Build the colour with [[RGB]], as for the shapes.
- To write numbers, join them to text with `&`, as in `DrawText 4, 4, "Score " & score`.
- The chapter [[text-graphics]] covers text on the graphics screen.

#### Example
```basic graphics title="Text in two sizes"
' Two lines of text, the second one drawn larger
Screen 320, 180
Cls RGB(20, 20, 30)
DrawText 20, 20, "Hello, WasBas", RGB(255, 255, 255)
TextSize 32
DrawText 20, 60, "Bigger", RGB(255, 200, 0)
Flip
```

#### See also
[[TextSize]] · [[RGB]] · [[Print]] · [[text-graphics]]
