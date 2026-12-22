---
id: reference-i
title: If to IsNot
summary: The keywords and builtins from If to IsNot, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with I. Each entry gives the form, the
rules and an example.

## If {#ref-if}

*Statement*

```syntax
If *condition* Then *statements* [Else *else statements*]

If *condition* Then
    *statements*
[ElseIf *condition* Then
    *statements*]
[Else
    *else statements*]
End If
```

The expression `If(condition, yes, no)` evaluates only the selected branch. The two values must have compatible types.

Runs a group of statements only when a condition is `True`. The single-line form keeps the whole statement on one line.
The block form runs one of several groups, depending on which condition is `True`.

#### Parameters
- *condition* — a `Boolean` or a number. A number counts as `False` when it is 0 and as `True` otherwise.
- *statements* — the statements that run when the condition is `True`. In the single-line form they are separated by
  colons.
- *else statements* — the statements that run when no condition is `True`.

#### Remarks
- In the block form, `Then` ends the line of the `If`. The statements follow on the next lines, and the block ends with
  `End If`. A block `If` may have any number of `ElseIf` clauses and at most one `Else`, which comes last. See
  [[Else]] and [[ElseIf]].
- Only the first branch whose condition is `True` runs. Its statements run in order, and the rest of the statement is
  skipped.
- In the single-line form, everything after `Then` on the line belongs to the `If`. A single-line `If` has an `Else`
  part, but no `ElseIf`.
- A single-line `If` cannot contain a `For`, `Do`, `While`, `Select`, `Sub`, `Function` or another block; use the block
  form for those.
- A condition that is neither `Boolean` nor a number, such as a `String`, is compile error WB2106.
- The `AndAlso` and `OrElse` operators skip their right side when the left side already decides the result. Use them
  inside a condition when the right side must not run. See [[operators]].
- The chapter [[decisions]] teaches the block form and the single-line form in order.

#### Errors
- Compile error WB1010 when the keyword `Then` is missing after the condition.
- Compile error WB1013 when a block `If` has no `End If`.
- Compile error WB1027 when a single-line `If` contains a statement that needs a block.
- Compile error WB1018 when an `ElseIf` follows an `Else`, or a second `Else` appears.
- Compile error WB2106 when the condition is neither `Boolean` nor numeric.

#### Example
```basic
' A block If with ElseIf, and a single-line If with Else
Dim temp As Integer
For temp = 5 To 25 Step 10
    If temp < 10 Then
        Print temp & " cold"
    ElseIf temp < 20 Then
        Print temp & " mild"
    Else
        Print temp & " warm"
    End If
Next
Dim wet As Boolean = True
If wet Then Print "take an umbrella" Else Print "no umbrella"
```
```output
5 cold
15 mild
25 warm
take an umbrella
```

#### See also
[[Else]] · [[ElseIf]] · [[Select]] · [[AndAlso]] · [[control-flow]]

## ImageHeight {#ref-imageheight}

{{signatures ImageHeight}}

Returns the height of an image in pixels.

#### Parameters
- *img* — a handle that `CreateImage` or `LoadImage` returned.

#### Returns
An `Integer`, at least 1.

#### Errors
Runtime error 5 (Illegal function call) when *img* is not the handle of a live image: 0, a number that was never
returned, or an image that is already freed.

#### Remarks
- `ImageWidth` and `ImageHeight` give the size that `CreateImage` or `LoadImage` gave the image. The size does not change
  while the image exists.
- Pixels are counted from 0 at the top left, so the last row has the number `ImageHeight(img) - 1`.

#### Example
```basic
' An image has a width and a height in pixels
Dim img As Integer = CreateImage(40, 24)
Print "size: " & ImageWidth(img) & " x " & ImageHeight(img)
FreeImage img
```
```output
size: 40 x 24
```

A handle that has been freed is no longer an image, and the same call then raises runtime error 5:

```basic runtime-error=5
Dim img As Integer = CreateImage(8, 8)
FreeImage img
Print ImageHeight(img)
```

#### See also
[[ImageWidth]] · [[CreateImage]] · [[LoadImage]] · [[FreeImage]] · [[images]]

## ImagePixels {#ref-imagepixels}

*Function*

```syntax
ImagePixels(img)
```

Returns every pixel of an image as a two-dimensional `Integer` array. The first index is the row *y* and the second is the column *x*, both counted from 0. `ImagePixels` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *img* — the handle of an image, from [[CreateImage]], [[LoadImage]], [[CamImage]] or [[CamSnapshot]].

#### Returns
An `Integer(,)` array with the bounds 0 to *h* − 1 for the rows and 0 to *w* − 1 for the columns, where *w* and *h* are the width and the height of the image. A transparent pixel is -1. Any other pixel is a colour in the form `&HRRGGBB`, as [[RGB]] builds it.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *img* is not the handle of a live image.

#### Remarks
- The array is a copy. Changing it does nothing to the image until [[SetImagePixels]] writes it back.
- An image of 640 by 480 pixels gives an array of 307,200 values, so read a large image only when the program needs all of it.
- [[SetPixel]] and [[GetPixel]] change and read one pixel at a time, which is quicker for a few pixels.

#### Example
```basic
' Read the pixels of a small image through the array
Dim img As Integer = CreateImage(3, 2)
SetPixel img, 1, 0, RGB(255, 0, 0)
Dim pix(,) As Integer = ImagePixels(img)
Print "row 0, column 1: " & pix(0, 1)
Print "rows: " & (UBound(pix, 1) + 1) & ", columns: " & (UBound(pix, 2) + 1)
FreeImage img
```
```output
row 0, column 1: 16711680
rows: 2, columns: 3
```

```basic runtime-error=5
' The handle must belong to a live image
Dim pix(,) As Integer = ImagePixels(99)
Print UBound(pix, 1)
```

#### See also
[[SetImagePixels]] · [[CreateImage]] · [[GetPixel]] · [[SetPixel]] · [[images]]

## ImageWidth {#ref-imagewidth}

{{signatures ImageWidth}}

Returns the width of an image in pixels.

#### Parameters
- *img* — a handle that `CreateImage` or `LoadImage` returned.

#### Returns
An `Integer`, at least 1.

#### Errors
Runtime error 5 (Illegal function call) when *img* is not the handle of a live image.

#### Remarks
- The width is the first number of the size that `CreateImage(w, h)` takes, or the width of the file that `LoadImage`
  loaded.
- The images themselves are described in [[images]].

#### Example
```basic
' Each pass makes a scratch image, measures it and frees it again
Dim n As Integer
Dim img As Integer
For n = 1 To 3
    img = CreateImage(16 * n, 16)
    Print "image " & img & " is " & ImageWidth(img) & " pixels wide"
    FreeImage img
Next
```
```output
image 1 is 16 pixels wide
image 2 is 32 pixels wide
image 3 is 48 pixels wide
```

#### See also
[[ImageHeight]] · [[CreateImage]] · [[LoadImage]] · [[FreeImage]] · [[images]]

## Imp {#ref-imp}

*Operator*

```syntax
*left* Imp *right*
```

Gives the logical implication of two values. On `Boolean` values the result is `False` only when the left side is `True`
and the right side is `False`. On whole numbers the operator works bit by bit, and `a Imp b` is the same as
`(Not a) Or b`.

#### Remarks
- `Imp` has the lowest precedence of all operators, below `Eqv`. Use parentheses when the operators are mixed. The full
  table is in [[operators]].
- Both sides must be `Boolean`, or both whole numbers, as for [[Eqv]]. A `Boolean` with a number is compile error
  WB2102.

#### Example
```basic
' Imp gives False only for True Imp False; on numbers it works bit by bit
Dim a As Integer = 12
Dim b As Integer = 10
Print a Imp b
Print (5 > 9) Imp (3 > 2)
Print True Imp False
```
```output
-5
True
False
```

#### See also
[[Eqv]] · [[Xor]] · [[Not]] · [[operators]]

## Implements {#ref-implements}

*Keyword*

```syntax
Class *name*
    Implements *interface* [, *interface* ...]
    ...
End Class
```

Declares that a class provides the members of one or more interfaces. The `Implements` line stands in the body of the
class, before its members.

#### Parameters
- *interface* — the name of an interface declared with [[Interface]].

#### Remarks
- A class that implements an interface gives every member of it as a member of the class, with the same name and the
  same parameters. The members are `Public` by default.
- A class can implement several interfaces; each name follows the keyword and is separated by a comma.
- Classes that have nothing in common can implement the same interface. A variable of the interface type can then
  hold an object of either class, and calls reach the member of the class that the object belongs to.
- A variable declared with the interface type can be assigned an object of any class that implements it. Compare the
  variable with `Nothing` by using [[Is]] and [[IsNot]].
- Classes and their members are described in [[classes]], and interfaces in [[interfaces]].

#### Errors
- Compile error WB2206 when the class does not provide a member of the interface.
- Compile error WB2203 when the name after `Implements` is not an interface.
- Compile error WB1031 when `Implements` stands after a member, or in an interface, a `Type` or an `Enum`.

#### Example
```basic
' A class that implements an interface provides each member as a Public member
Interface IShape
    Function Area() As Double
End Interface
Class Square
    Implements IShape
    Private side As Double
    Sub New(s As Double)
        side = s
    End Sub
    Function Area() As Double
        Return side * side
    End Function
End Class
Dim shape As IShape = New Square(3)
Print "area " & shape.Area()
```
```output
area 9
```

#### See also
[[Interface]] · [[Inherits]] · [[Class]] · [[classes]] · [[interfaces]]

## Import {#ref-import}

*Statement*

```syntax
Import *module* [. *module* ...]
```

Makes the public procedures, types and constants of another module of the project available to the program. The
statement names the module by its path, with a dot between the parts.

#### Parameters
- *module* — one part of the module name. `Import geometry` loads the file `geometry.bas`, and `Import Engine.Physics`
  loads the file `engine/physics.bas`, both from the folder of the entry file. The lookup ignores case.

#### Remarks
- An `Import` stands at the top level of the file, before every other statement except `Option`.
- A module file holds declarations only, such as procedures, types, constants and enums. Its `Public` members are
  visible to the file that imports it. See [[modules]].
- A module that is not in the project is compile error WB6005. A chain of imports that leads back to a file already
  being loaded is compile error WB4002.
- When two imported modules declare a public member of the same name, a plain use of the name is compile error WB2119.
  Such a name must be written with the module name in front.

#### Errors
- Compile error WB1030 when an `Import` stands after another statement, or inside a procedure or block.
- Compile error WB6005 when the module file is not in the project.
- Compile error WB4002 when imports form a cycle.
- Compile error WB4003 when a module file holds a statement that is not a declaration.

#### Example
```basic error=WB1030
' Import belongs to the top of the file, before the first statement
Print "first"
Import geometry
```

A program that imports a module needs the module's file in its project. This project has two files:

```basic project="shapes" file="main.bas" title="Importing a module"
' main.bas imports geometry.bas from the same project
Import geometry
Print "double of 21 is " & Twice(21)
```
```basic project="shapes" file="geometry.bas"
' A module holds declarations only; Public makes its procedures visible
Public Function Twice(n As Integer) As Integer
    Return n * 2
End Function
```
```output
double of 21 is 42
```

#### See also
[[modules]] · [[WB1030]] · [[WB6005]] · [[WB2119]]

## Inherits {#ref-inherits}

*Keyword*

```syntax
Class *name*
    Inherits *base*
    ...
End Class
```

Makes a class a subclass of another class, the *base class*. The subclass has the members of the base class, and it may
add members or replace members that the base class marks as `Overridable`.

#### Parameters
- *base* — the name of the class that is inherited.

#### Remarks
- `Inherits` stands in the body of the class, before its members. It can be used once, and before any `Implements`
  line.
- A class that is marked `NotInheritable` cannot be a base class. A class cannot inherit from itself.
- A subclass replaces a member of the base class with `Overrides`. The base class marks such a member `Overridable`,
  which means it has a body that a subclass may replace, or `MustOverride`, which means every subclass must supply it.
- `MyBase.Name(args)` calls the base class's version of a member, and `MyBase.New(args)` calls its constructor. The
  call `MyBase.New` must be the first statement of a constructor (WB2210).
- `TypeOf` tests the class of an object. See [[TypeOf]].
- Inheritance is described in [[inheritance]].

#### Errors
- Compile error WB2201 when a class inherits from itself.
- Compile error WB2202 when the name after `Inherits` is not a class.
- Compile error WB2204 when the base class is `NotInheritable`.
- Compile error WB2211 when the base class has no constructor without parameters, and the subclass does not call
  `MyBase.New` with arguments.
- Compile error WB1031 when `Inherits` stands after a member.

#### Example
```basic
' A subclass inherits Name and replaces Noise
Class Animal
    Public Name As String
    Sub New(n As String)
        Name = n
    End Sub
    Overridable Function Noise() As String
        Return "..."
    End Function
End Class
Class Dog
    Inherits Animal
    Sub New(n As String)
        MyBase.New(n)
    End Sub
    Overrides Function Noise() As String
        Return "woof"
    End Function
End Class
Dim pets(1) As Animal
pets(0) = New Animal("Snail")
pets(1) = New Dog("Rex")
Dim i As Integer
For i = 0 To 1
    Print pets(i).Name & " says " & pets(i).Noise()
Next
```
```output
Snail says ...
Rex says woof
```

#### See also
[[Implements]] · [[MyBase]] · [[Class]] · [[inheritance]]

## InKey {#ref-inkey}

{{signatures InKey}}

Returns the next character that the player typed, or an empty string when none is waiting. Each call takes one character
out of the queue.

#### Returns
A `String` of one character, or `""`.

#### Errors
None.

#### Remarks
- The queue holds the characters of typed keys, in the order they were typed. A call that finds the queue empty gives
  `""` and does not wait.
- Each call takes one character, so a loop that calls `InKey` once per pass reads one character per pass. The chapters
  [[moving-pictures]] and [[first-game]] show the frame loop.
- Keys without a character, such as the arrow keys, are read with [[KeyDown]] instead.
- `InKey$` is the same builtin with the `$` suffix.
- The handbook's examples feed characters into the queue with the `keys` attribute of the example.

#### Example
```basic keys="ok"
' InKey takes one typed character per call; "" means the queue is empty
Dim k As String
Dim count As Integer
Do
    k = InKey
    If k = "" Then Exit Do
    count += 1
    Print "key " & count & ": " & k
Loop
Print "keys read: " & count
```
```output
key 1: o
key 2: k
keys read: 2
```

#### See also
[[KeyDown]] · [[KeyHit]] · [[Input]] · [[moving-pictures]] · [[input-devices]]

## Input {#ref-input}

*Statement*

```syntax
Input [*prompt* (; | ,)] *variable* [, *variable* ...]
```

Reads one line of text from the console and stores its fields in the variables. The line is echoed on the console after
the prompt, as it is when you type.

#### Parameters
- *prompt* — a string literal shown before the answer. A `;` after the prompt adds a question mark, and a `,` does not.
- *variable* — a variable, an array element or a field of a `TYPE` or class that receives one field of the line.

#### Remarks
- The fields are separated by commas. Spaces around an unquoted field are removed. A field in double quotes runs to its
  closing quote, so it may contain commas. The text after the closing quote up to the next comma is ignored.
- A field that is missing from the line is empty. A `String` variable receives the field as text.
- A numeric variable reads the number at the start of its field, as `Val` does, so text with no number gives 0.
- Without a prompt, `Input` shows a question mark before the answer.
- When the input has no more lines, the run stops at this statement with the stop reason `input_exhausted`. That is not
  a runtime error.
- [[LineInput]] reads a whole line into one `String`, commas and all. Use it for text that may contain commas.
- In QB mode, `INPUT #n, a, b$` reads items from the file opened as number *n* (see [[Open]]). It shows no prompt.
- While `INPUT` waits on a QB graphics screen, the IDE shows the text console. The picture comes back after Enter.
- The console is described in [[input]].

#### Errors
- Compile error WB2014 when a target is not a variable, array element or field.

#### Example
```basic stdin="4,5"
' Input reads one line; the commas split it into the two targets
Dim a As Integer
Dim b As Integer
Input "Two numbers"; a, b
Print "sum " & (a + b)
```
```output
Two numbers? 4,5
sum 9
```

#### See also
[[LineInput]] · [[Print]] · [[Val]] · [[input]]

## InStr {#ref-instr}

{{signatures InStr}}

Returns the position of the first occurrence of *find* in *s*, counted from 1, or 0 when *find* does not occur. The search
can begin at a given position.

#### Parameters
- *start* — the position where the search begins, counted from 1. It must not be less than 1.
- *s* — the text to search.
- *find* — the text to look for. Its match is case-sensitive.

#### Returns
An `Integer`: the position of the match, or 0 when there is none.

#### Errors
Runtime error 5 (Illegal function call) when *start* is less than 1.

#### Remarks
- The positions count UTF-16 code units, as [[Len]] does.
- An empty *find* gives *start*, as long as *start* is not past the end of *s*.
- A *start* past the end of *s* gives 0.
- The search compares the characters exactly. Use [[LCase]] on both texts for a search that ignores case.

#### Example
```basic
' InStr finds the first match, from a start position when one is given
Dim s As String = "banana"
Print "first an at " & InStr(s, "an")
Print "an from 3 at " & InStr(3, s, "an")
Print "xyz at " & InStr(s, "xyz")
Print "empty find at " & InStr(s, "")
```
```output
first an at 2
an from 3 at 4
xyz at 0
empty find at 1
```

#### See also
[[Mid]] · [[Left]] · [[Len]] · [[LCase]] · [[strings]]

## Int {#ref-int}

{{signatures Int}}

Rounds *x* down to the nearest whole number, toward negative infinity. For a negative number the result is further from
zero than the number itself.

#### Parameters
- *x* — the number to round. It may be an `Integer`, `Long`, `Single` or `Double`.

#### Returns
A number of the same type as *x*. `Int(3.7)` is the `Double` 3, and `Int(7)` is the `Integer` 7.

#### Errors
None.

#### Remarks
- For positive numbers `Int` and [[Fix]] agree. For negative numbers `Fix` moves toward zero and `Int` moves down, so
  `Int(-3.7)` is -4 and `Fix(-3.7)` is -3.
- To store the result in an `Integer` variable, convert it with [[CInt]].
- Compare [[CInt]], which rounds to the nearest whole number, half to even.

#### Example
```basic
' Int rounds down; Fix drops the fraction toward zero
Print "Int(3.7) = " & Int(3.7)
Print "Int(-3.7) = " & Int(-3.7)
Print "Int(7) = " & Int(7)
Print "Fix(-3.7) = " & Fix(-3.7)
```
```output
Int(3.7) = 3
Int(-3.7) = -4
Int(7) = 7
Fix(-3.7) = -3
```

#### See also
[[Fix]] · [[CInt]] · [[Abs]] · [[math]]

## Integer {#ref-integer}

*Type*

```syntax
Dim *name* As Integer [= *value*]
```

A 32-bit whole number. Its values run from -2147483648 to 2147483647. A new `Integer` variable starts as 0.

#### Remarks
- Arithmetic on `Integer` values wraps around at the limits, as in two's complement. `2147483647 + 1` is -2147483648.
  With `Option Checked On`, an overflow raises runtime error 6 (Overflow) instead.
- Assigning a `Double` to an `Integer` rounds the value to the nearest whole number, half to even, and the compiler
  gives warning WB3101. [[CInt]] does the same conversion on purpose.
- A whole-number literal is an `Integer` when it fits, and a [[Long]] otherwise. The other types are described in
  [[types]].
- In QB mode, `INTEGER` and the suffix `%` mean a 16-bit [[Short]], and `LONG` and the suffix `&` mean this `Integer`.
  QB programs run with `Option Checked On`, so an overflow raises error 6.

#### Example
```basic
' Integer arithmetic wraps around at its limits
Dim big As Integer = 2147483647
Print big + 1
Print "sum " & (CInt(2.5) + CInt(3.5))
```
```output
-2147483648
sum 6
```

#### See also
[[Long]] · [[Double]] · [[CInt]] · [[Option]] · [[types]]

## Interface {#ref-interface}

*Statement*

```syntax
Interface *name*
    Function *name*([*parameter*, ...]) As *type*
    Sub *name*([*parameter*, ...])
    Property *name* As *type*
End Interface
```

Declares an interface: a list of members without bodies that a class can promise to provide. A class says which
interfaces it implements with [[Implements]].

#### Parameters
- *name* — the name of the interface. Interface names conventionally begin with `I`.
- *parameter* — a parameter as in a `Function`, with its name and type.

#### Remarks
- An interface holds `Function`, `Sub` and `Property` members. A constant or an operator is not allowed in an interface:
  compile error WB1031.
- The members of an interface are public. A class that implements it gives them the same names and parameter lists.
- A variable of an interface type holds any object whose class implements the interface. Its default is `Nothing`.
- An interface type is a reference type, and `Is`, `IsNot` and `Nothing` work on it.
- Interfaces are described in [[interfaces]].

#### Errors
- Compile error WB1031 when an interface contains a member that is not a `Function`, `Sub` or `Property`.
- Compile error WB2203 when a class or a variable uses a name as an interface that is not one.

#### Example
```basic
' Unrelated classes implement one interface; calls through it reach each class
Interface IGreeter
    Function Greet(who As String) As String
End Interface
Class English
    Implements IGreeter
    Function Greet(who As String) As String
        Return "hello " & who
    End Function
End Class
Class Pirate
    Implements IGreeter
    Function Greet(who As String) As String
        Return "ahoy " & who
    End Function
End Class
Sub Meet(g As IGreeter, who As String)
    Print g.Greet(who)
End Sub
Dim e As New English
Dim p As New Pirate
Meet e, "ann"
Meet p, "bob"
```
```output
hello ann
ahoy bob
```

#### See also
[[Implements]] · [[Class]] · [[Is]] · [[interfaces]]

## Is {#ref-is}

*Operator*

```syntax
*left* Is *right*
```

Compares two references. The result is `True` when both sides refer to the same object, or when both are `Nothing`.
`Is` works on objects, interface values, function values and `Nothing`. It compares identity, not content.

#### Remarks
- Two variables that hold the same object are `Is` each other. Two objects with equal fields are not, because they are two
  objects.
- `IsNot` is the negation of `Is`.
- `Is` also appears in [[Select]] as `Case Is`, where it introduces a comparison with a value. That form is not this
  operator.
- `TypeOf x Is T` is a separate form that tests the class of an object; see [[TypeOf]].
- Numbers, `String` values and `Boolean` values are compared with `=`, not with `Is`.

#### Errors
- Compile error WB2131 when an operand is not an object, interface, function value or `Nothing`. The message names the
  operator and the type that was found.

#### Example
```basic
' Is compares references: two variables can name one object
Class Box
    Public Size As Integer
End Class
Dim first As New Box
Dim second As Box = first
Dim other As New Box
Dim spare As Box
Print "same: " & (second Is first)
Print "other: " & (other Is first)
Print "spare is nothing: " & (spare Is Nothing)
Print "other is not first: " & (other IsNot first)
```
```output
same: True
other: False
spare is nothing: True
other is not first: True
```

#### See also
[[IsNot]] · [[Nothing]] · [[TypeOf]] · [[Select]] · [[classes]]

## IsNot {#ref-isnot}

*Operator*

```syntax
*left* IsNot *right*
```

Compares two references and gives `True` when they do not refer to the same object. `a IsNot b` is the same as
`Not (a Is b)`.

#### Remarks
- `IsNot` is the usual way to test that an object variable holds an object, as in `If node IsNot Nothing Then`.
- The operands are the same kinds of values as for [[Is]]: objects, interface values, function values and `Nothing`.
- A `Nothing` on one side and an object on the other gives `True`.

#### Errors
- Compile error WB2131 when an operand is not an object, interface, function value or `Nothing`.

#### Example
```basic
' IsNot tests whether an object variable holds an object
Class Box
    Public Size As Integer
End Class
Dim crate As New Box
Dim parcel As Box
Print "parcel is set: " & (parcel IsNot Nothing)
Print "crate is set: " & (crate IsNot Nothing)
```
```output
parcel is set: False
crate is set: True
```

#### See also
[[Is]] · [[Nothing]] · [[TypeOf]] · [[classes]]

## Iterator {#ref-iterator}

`Iterator Function Numbers() As IEnumerable(Of Integer)` defines a sequence. Each [[ref-yield]] supplies one item to a `For Each` loop. `Exit For` stops the producer.
