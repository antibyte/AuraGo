---
id: user-types
title: User-defined types
summary: Group related values under one name with Type, nest types, store them in arrays and pass them to procedures.
---

`With expression` evaluates its receiver once. Inside the block, `.Name` refers to a member of that receiver. Close it with `End With`. A new class instance can also be initialized with `New Box With {.Value = 3}`. Members are assigned in source order.

A program often works with values that belong together. A point has an `x` and a `y`, a playing card has a rank and a
suit, a monster has a name, a health value and a position. You can keep such values in separate variables, but then
every procedure needs a long list of parameters, and nothing ties the parts together. A *user-defined type* groups
them under one name. You declare it with `Type` and `End Type`, and each named part inside it is a *field*.

This chapter explains how to declare a type, how to read and write its fields, how types nest and how they behave
when you copy them, pass them to procedures or store them in arrays.

## Declaring a type

A `Type` declaration names the type and lists its fields. Each field has a name and a type, written as `name As type`:

```syntax
Type *name*
    *field* As *type*
    ...
End Type
```

The declaration describes a kind of value, and it does not create one. A variable of that kind is made with `Dim`, as
any other variable. The following program declares a point with two `Integer` fields and uses it:

```basic title="A point with two fields"
' A Point groups two numbers under one name
Type Point
    x As Integer
    y As Integer
End Type
Dim p As Point
Print "start: " & p.x & ", " & p.y
p.x = 3
p.y = -4
Print "moved: " & p.x & ", " & p.y
Print "squared distance: " & (p.x * p.x + p.y * p.y)
```
```output
start: 0, 0
moved: 3, -4
squared distance: 25
```

A field is read and written with a dot between the variable and the field name: `p.x` is the `x` field of `p`. A
variable of a type behaves like several variables that share one name. The dot is the only way to reach a field, so
the name `x` alone means something else.

Give each field its type. A field without `As` is an error, WB1029, and a field name must be an identifier. The field
names inside one type must be different. A field can have any type, including a `String`, a `Boolean`
or another type that you declared, as the next sections show.

## Default values of the fields

Every new variable of a type starts with its fields at their defaults. The defaults are the same as for ordinary
variables: 0 for the numeric types, `False` for a `Boolean` and the empty text for a `String`.

```basic title="Every field starts with its default"
' Numbers start at 0, Boolean at False and text at the empty string
Type Record
    count As Integer
    total As Long
    ratio As Single
    amount As Double
    done As Boolean
    label As String
End Type
Dim r As Record
Print "[" & r.count & " " & r.total & " " & r.ratio & " " & r.amount & " " & r.done & "][" & r.label & "]"
r.count = 1
r.total = 5000000000
r.ratio = 0.5
r.amount = 0.25
r.done = True
r.label = "x"
Print "[" & r.count & " " & r.total & " " & r.ratio & " " & r.amount & " " & r.done & "][" & r.label & "]"
```
```output
[0 0 0 0 False][]
[1 5000000000 0.5 0.25 True][x]
```

The first line shows the defaults. The `Boolean` field prints as `False` and the empty `String` leaves nothing between the
brackets. The second line shows that each field keeps the value that you give it, including a `Long` above the range of
an `Integer`.

## Nested types

A type can have a field whose type is another type. This is how you build a larger value from smaller ones. A
rectangle made of two points is the usual example. To reach the `y` of the bottom-right corner, you write one dot for
each level of the nesting:

```basic title="A rectangle made of two points"
' A Rect contains two Point values; each level of nesting adds one dot
Type Point
    x As Integer
    y As Integer
End Type
Type Rect
    topLeft As Point
    bottomRight As Point
    name As String
End Type
Dim box As Rect
box.topLeft.x = 1
box.topLeft.y = 2
box.bottomRight.x = 5
box.bottomRight.y = 7
box.name = "box"
Print box.name & " area: " & ((box.bottomRight.x - box.topLeft.x) * (box.bottomRight.y - box.topLeft.y))
```
```output
box area: 20
```

The field `topLeft` of `box` is a whole `Point`, so `box.topLeft.x` names the `x` field of that point. A nested type
is not a reference to another value. It is a part of the outer value, and it lives and dies with it.

A type cannot contain itself. `Type Node` with a field `child As Node` is an error, WB2118, because the size of such a
value would never end.

## Arrays of types

An array can hold values of a type, and each element is a value of its own. `Dim pts(3) As Point` makes four points,
numbered 0 to 3, and each one starts with its fields at their defaults:

```basic title="An array of points"
' Each element of the array is its own Point
Type Point
    x As Integer
    y As Integer
End Type
Dim pts(3) As Point
Dim i As Integer
Dim total As Integer
For i = 0 To 3
    pts(i).x = i
    pts(i).y = i * i
Next
pts(0) = pts(3)
pts(3).x = -1
For i = 0 To 3
    Print pts(i).x; pts(i).y; "|";
Next
Print
For i = 0 To 3
    total += pts(i).x
Next
Print "sum of x: " & total
```
```output
 3 9| 1 1| 2 4|-1 9|
sum of x: 5
```

The statement `pts(0) = pts(3)` copies the whole point, so `pts(0)` holds 3 and 9 and does not change when `pts(3)` changes
later. The index comes before the field: `pts(i).x` first picks the element and then its `x` field.

### Fixed arrays inside a type

A field can be an array too. Give its bounds in the declaration, as in `cells(1 To 3) As Integer`. Fixed bounds must be
constants. A variable bound gives WB2109. The next example shows that an array inside a type is copied together with the rest of the value:

```basic title="A fixed array inside a type"
' The cells array belongs to the Board; copying a Board copies all of its cells
Type Board
    cells(1 To 3) As Integer
    owner As String
End Type
Dim a As Board
Dim b As Board
Dim i As Integer
For i = 1 To 3
    a.cells(i) = i * 11
Next
a.owner = "ann"
b = a
b.cells(2) = 0
Print a.cells(1); a.cells(2); a.cells(3); " "; a.owner
Print b.cells(1); b.cells(2); b.cells(3); " "; b.owner
Print LBound(a.cells); UBound(a.cells)
```
```output
 11 22 33 ann
 11 0 33 ann
 1 3
```

The copy in the second line has its own cells, so the zero in the second element of `b` does not reach `a`. [[LBound]]
and [[UBound]] work on a field array just as they work on any array, and they return 1 and 3 here.

A fixed field keeps its bounds. [[ReDim]] on it gives WB2116.

### Dynamic arrays inside a type

Write `values() As Integer` or `values As Integer()` for a dynamic field. Assigning an array to the field shares
its storage. Copying the record gives it independent fields. Use [[CopyArray]] to copy one array explicitly.

```basic title="Sharing and copying a dynamic field"
Type SampleSet
    values() As Integer
End Type
Dim source = {1, 2}
Dim a As SampleSet, b As SampleSet
a.values = source
b = a
source(0) = 99
ReDim Preserve b.values(3)
Print a.values(0); b.values(0); UBound(b.values)
Erase b.values
Print UBound(a.values); UBound(b.values)
```
```output
 99 1 3
 1-1
```

## Copying a type

Assigning one variable of a type to another copies the whole value. The copy is independent of the original, and it
includes every nested type and every array field. After `b = a`, a change to `b` does not show in `a`:

```basic title="Assignment copies the whole value"
' After b = a, the two variables are independent copies
Type Point
    x As Integer
    y As Integer
End Type
Dim a As Point
Dim b As Point
a.x = 1
a.y = 2
b = a
b.x = 10
Print a.x; a.y
Print b.x; b.y
```
```output
 1 2
 10 2
```

A plain assignment never makes two names refer to one value. When a procedure must change the caller's variable,
pass the variable as a `ByRef` parameter, as the next section explains.

## Passing a type to a procedure

A parameter of a type is passed `ByVal` by default. The procedure then works on a copy, and changes to the parameter
do not reach the caller's variable. A parameter declared `ByRef` is the caller's variable itself, so changes show up
at once:

```basic title="ByVal copies, ByRef shares"
' A ByVal parameter gets a copy; a ByRef parameter is the caller's variable
Type Counter
    n As Integer
    label As String
End Type
Sub BumpCopy(c As Counter)
    c.n += 100
End Sub
Sub BumpShared(ByRef c As Counter)
    c.n += 1
    c.label = c.label & "+"
End Sub
Dim k As Counter
k.label = "k"
BumpCopy k
Print "after copy: " & k.n
BumpShared k
BumpShared k
Print "after shared: " & k.n & " " & k.label
```
```output
after copy: 0
after shared: 2 k++
```

`BumpCopy` adds 100 to its own copy, so `k.n` stays 0. `BumpShared` changes the variable `k` itself, and two calls give `n`
the value 2 and append two plus signs to the label.

## Returning a type from a function

A function can return a whole type value, with [[Return]] or by assigning to the function's name, as a function returns
any other value. The next program computes the midpoint of two points and returns it as a new point:

```basic title="A function that returns a type"
' A Function can return a whole TYPE value
Type Point
    x As Double
    y As Double
End Type
Function Midpoint(a As Point, b As Point) As Point
    Dim result As Point
    result.x = (a.x + b.x) / 2
    result.y = (a.y + b.y) / 2
    Return result
End Function
Dim origin As Point
Dim target As Point
target.x = 3
target.y = 5
Dim middle As Point
middle = Midpoint(origin, target)
Print middle.x; middle.y
```
```output
 1.5 2.5
```

The function builds its own `result`, so the two arguments are not changed. The caller stores the returned value in
`middle`. A function can also assign to its own name instead of using `Return`, as in
`Midpoint.x = (a.x + b.x) / 2`.

## Variables of a type in loops and procedures

A variable of a type that is declared in a loop starts again on every pass. The `Dim` inside the loop creates a new
value each time, so the field does not keep its old number:

```basic title="Fresh values in every pass"
' A Dim inside a loop starts again at zero on each pass
Type Total
    sum As Integer
End Type
Dim i As Integer
For i = 1 To 3
    Dim t As Total
    t.sum += i
    Print t.sum;
Next
Print
```
```output
 1 2 3
```

If the variable is declared once, before the loop, its fields keep their values from one pass to the next. Declare it
inside the loop when each pass needs a clean value.

A variable declared at the top of the program is visible to every procedure of the program. A `Sub` can read and write
its fields, which saves passing it as a parameter:

```basic title="A global type variable in a Sub"
' A Sub reads and writes a module-level variable of a TYPE
Type Settings
    volume As Integer
    title As String
End Type
Dim settings As Settings
Sub Configure()
    settings.volume = 7
    settings.title = "Game"
End Sub
Configure
Print settings.title & " at volume " & settings.volume
```
```output
Game at volume 7
```

The `Sub` takes no parameter, and it changes the global `settings` directly. Such shared variables are convenient, but
a procedure that changes a global value is harder to follow than one that receives the value as a parameter.

## Types and members

A type can also hold procedures: a constructor, `Sub` and `Function` members, properties and operators. The prelude
type [[Vec2]], which represents a two-dimensional vector, is a type of this kind, with a constructor and operators.
Chapter [[classes]] explains members with classes, and the same rules apply to types.

## Common mistakes

The most common type error is a misspelled field name. The compiler reports it as WB2110, because the type has no field
with that name:

```basic error=WB2110 title="A misspelled field"
' Mistake: the field is named y, not Y, and the type has no field z
Type Point
    x As Integer
    y As Integer
End Type
Dim p As Point
p.z = 3
```

The same kind of error comes from a field declared without its type. Each field needs `As` and a type name, and a
field without `As` is WB1029. Less obvious is a type declared inside a procedure. A type belongs to the program, so
the compiler rejects a `Type` inside a `Sub` or a `Function` with WB1019:

```basic error=WB1019 title="A type inside a Sub"
' Mistake: a Type can be declared at the top level of the program only
Sub Demo()
    Type Local
        n As Integer
    End Type
End Sub
```

The fix for both is to declare the type at the top level, next to the other declarations, and to reach its fields
with the dot.

## Summary

- `Type` and `End Type` declare a kind of value with named fields. `Dim` creates a variable of that kind.
- A field is read and written with a dot. A nested type adds one dot for each level.
- A new variable starts with every field at its default: 0, `False` or the empty text.
- Fixed and dynamic array fields are copied with the rest of the value.
- Assignment copies a whole value, including nested types and array fields.
- A parameter is `ByVal` by default and gets a copy. `ByRef` passes the caller's variable.
- A function can return a type value, and an array can hold type values. Each element is its own value.

## Exercises

1. Declare a type `Book` with a `title` as `String`, a `pages` as `Integer` and a `rating` as `Double`. Create one book,
   fill in its fields and print them on one line.
2. Declare a type `Card` with a `rank` as `Integer` and a `suit` as `String`. Store three cards in an array of size 3,
   and print the suit of the card at index 2.
3. Write a `Sub` `Swap` that takes two `Card` values `ByRef` and exchanges them. Print the cards before and after the call.
4. Declare a type `Triangle` that has three points as fields, `a`, `b` and `c`, each of type `Point`. Set the points to
   (0, 0), (4, 0) and (0, 3), and print the length of the side from `a` to `b` and the side from `a` to `c`.
5. Write a function `Scaled(p As Point, factor As Integer) As Point` that returns a new point with both coordinates
   multiplied by `factor`. Show that the original point is unchanged.

## Solutions

### Exercise 1

The fields are read and written with dots, one per field:

```basic title="Solution 1: a book record"
' One book with three fields
Type Book
    title As String
    pages As Integer
    rating As Double
End Type
Dim novel As Book
novel.title = "Dune"
novel.pages = 412
novel.rating = 4.5
Print novel.title & ", " & novel.pages & " pages, rating " & novel.rating
```
```output
Dune, 412 pages, rating 4.5
```

### Exercise 2

Each element of the array is a card. The index selects the element, and the dot selects its field:

```basic title="Solution 2: an array of cards"
' Three cards in an array; print the suit of the card at index 2
Type Card
    rank As Integer
    suit As String
End Type
Dim hand(2) As Card
hand(0).rank = 12
hand(0).suit = "hearts"
hand(1).rank = 1
hand(1).suit = "spades"
hand(2).rank = 7
hand(2).suit = "clubs"
Print hand(2).suit
```
```output
clubs
```

### Exercise 3

A `ByRef` parameter refers to the caller's variable, so the exchange changes the two cards that were passed in. It
uses a temporary card to hold one of the values during the swap:

```basic title="Solution 3: swapping cards"
' A Sub that exchanges two cards passed by reference
Type Card
    rank As Integer
    suit As String
End Type
Sub Swap(ByRef first As Card, ByRef second As Card)
    Dim temp As Card
    temp = first
    first = second
    second = temp
End Sub
Dim a As Card
Dim b As Card
a.rank = 12
a.suit = "hearts"
b.rank = 1
b.suit = "spades"
Print "before: " & a.rank & " " & a.suit & ", " & b.rank & " " & b.suit
Swap a, b
Print "after: " & a.rank & " " & a.suit & ", " & b.rank & " " & b.suit
```
```output
before: 12 hearts, 1 spades
after: 1 spades, 12 hearts
```

### Exercise 4

A nested type has one field per point, so each point is reached with two dots. The side lengths come from the
Pythagorean theorem, with [[Sqr]]:

```basic title="Solution 4: the sides of a triangle"
' A triangle made of three points; print two side lengths
Type Point
    x As Double
    y As Double
End Type
Type Triangle
    a As Point
    b As Point
    c As Point
End Type
Dim t As Triangle
t.a.x = 0
t.a.y = 0
t.b.x = 4
t.b.y = 0
t.c.x = 0
t.c.y = 3
Dim dx As Double = t.b.x - t.a.x
Dim dy As Double = t.b.y - t.a.y
Print "a to b: " & Sqr(dx * dx + dy * dy)
dx = t.c.x - t.a.x
dy = t.c.y - t.a.y
Print "a to c: " & Sqr(dx * dx + dy * dy)
```
```output
a to b: 4
a to c: 3
```

### Exercise 5

The function reads the parameter as a copy, builds a new point and returns it. The original point is not changed:

```basic title="Solution 5: a scaled copy"
' Return a point with both coordinates multiplied, and leave the original alone
Type Point
    x As Integer
    y As Integer
End Type
Function Scaled(p As Point, factor As Integer) As Point
    Dim result As Point
    result.x = p.x * factor
    result.y = p.y * factor
    Return result
End Function
Dim original As Point
original.x = 2
original.y = -3
Dim bigger As Point
bigger = Scaled(original, 10)
Print "bigger: " & bigger.x & ", " & bigger.y
Print "original: " & original.x & ", " & original.y
```
```output
bigger: 20, -30
original: 2, -3
```
