---
id: arrays
title: Arrays
summary: Fixed and dynamic arrays, bounds, several dimensions, ReDim, Preserve, Erase, LBound and UBound, and arrays as parameters.
---

An array holds a numbered row of values of one type. Each value is an element, and its number is the index, which you
write in parentheses after the array's name. Arrays let a program keep many values under one name, such as the scores of
a class or the cells of a board, and a loop can visit them one after another. This chapter describes how an array is
declared, how its bounds are set, how a dynamic array changes size, how several dimensions work, and how arrays are
passed to procedures. The loop statements that go over arrays are described in [[control-flow]], and the procedure rules
that apply to array parameters are in [[procedures]].

## Declaring a fixed array

A fixed array has bounds that are set when it is declared. The number in parentheses after the name is the upper bound,
and the lower bound is 0 unless you say otherwise. An array declared with `Dim a(3)` therefore has four elements, with
indexes 0, 1, 2 and 3.

```syntax
Dim name(upper) As type
Dim name(lower To upper) As type
```

```basic title="Upper bounds and the element count"
Dim a(3) As Integer
Dim i As Integer
For i = 0 To 3
    a(i) = i * i
Next
Print a(3); UBound(a)
```
```output
 9 3
```

The second form gives both bounds, and the lower bound may be negative. The bounds may be any `Integer` expression that
is known when the statement runs, so `Dim b(n * 2) As Integer` is valid when `n` is a variable. A bound that is a `Long`
is WB2105, because the index must be an `Integer`.

```basic title="Explicit and negative lower bounds"
Dim a(1 To 5) As Integer
Dim b(-2 To 2) As String
Dim i As Integer
For i = -2 To 2
    b(i) = "b" & i
Next
Print LBound(a); UBound(a)
Print LBound(b); UBound(b)
Print b(-2); b(0); b(2)
```
```output
 1 5
-2 2
b-2b0b2
```

A bound pair whose lower end is above its upper end gives a negative size, and the program stops with runtime error 9.
An array may hold at most 16777216 elements, and a larger request stops the program with runtime error 7.

### Default values

Every element starts with a default value that depends on its type. A numeric element is 0, a `Boolean` element is `False`,
and a `String` element is the empty string. The example below shows the empty strings as `[]`.

```basic title="Elements start with default values"
Dim names(3) As String
Dim i As Integer
Dim s As String
names(1) = "Ann"
names(3) = "Cy"
For i = 0 To 3
    s = s & "[" & names(i) & "]"
Next
Print s
Print Len(names(0))
```
```output
[][Ann][][Cy]
 0
```

### Subscripts and range checks

An index outside the bounds of its dimension stops the program with runtime error 9, "Subscript out of range". The
example below uses the index 4 for an array whose largest index is 3.

```basic runtime-error=9
Dim a(3) As Integer
Print a(4)
```

The index must be an `Integer`. A `Long` index is WB2105, and the fix is to convert the index with `CInt` or to declare
the variable as `Integer`.

## Several dimensions

An array with more than one dimension has one index for each dimension, separated by commas. The number of dimensions is
the rank. The declaration `Dim m(2, 3)` makes a rank-2 array with three rows of indexes 0 to 2 and four columns of indexes
0 to 3, which is 12 elements in all.

```basic title="A two-dimensional table"
Dim m(2, 3) As Integer
Dim r As Integer
Dim c As Integer
For r = 0 To 2
    For c = 0 To 3
        m(r, c) = r * 10 + c
    Next
Next
For r = 0 To 2
    For c = 0 To 3
        Print m(r, c);
    Next
    Print
Next
Print UBound(m, 1); UBound(m, 2); LBound(m, 2)
```
```output
 0 1 2 3
 10 11 12 13
 20 21 22 23
 2 3 0
```

The last line shows `UBound` and `LBound` for each dimension. Their use is described in the next section.

## Dynamic arrays and ReDim

A dynamic array is declared with empty parentheses, as in `Dim a() As Integer`. It has no size until a `ReDim` statement
allocates it. Until then its bounds are 0 and -1, so `UBound` is -1, and any index is out of range.

```syntax
Dim name() As type
ReDim [Preserve] name(bounds)
```

`ReDim` allocates the array with the bounds that you give, and the new elements start with their default values. A second
`ReDim` gives the array new bounds and discards the old elements, unless you add `Preserve`.

```basic title="Unallocated, allocated, and reallocated"
Dim a() As Integer
Print LBound(a); UBound(a)
ReDim a(3)
Print LBound(a); UBound(a); a(3)
a(3) = 7
ReDim a(1 To 2)
Print LBound(a); UBound(a); a(2)
```
```output
 0-1
 0 3 0
 1 2 0
```

### ReDim Preserve

`ReDim Preserve` keeps the elements whose indexes lie in both the old and the new bounds. Elements outside the common range
are lost, and new elements take their default values. The lower bound may move, and the example below moves it.

```basic title="Preserve keeps the common range"
Dim a() As Integer
Dim i As Integer
ReDim a(1 To 3)
For i = 1 To 3
    a(i) = i * 10
Next
ReDim Preserve a(1 To 5)
For i = 1 To 5
    Print a(i);
Next
Print
ReDim Preserve a(2 To 4)
For i = 2 To 4
    Print a(i);
Next
Print
ReDim Preserve a(1)
Print UBound(a); a(0); a(1)
```
```output
 10 20 30 0 0
 20 30 0
 1 0 0
```

`Preserve` works for an array of any rank, as long as the rank does not change. A two-dimensional table is enlarged the
same way: `ReDim Preserve m(2, 2)` keeps every element whose two indexes lie inside both the old and the new bounds.

A `ReDim` may not change the rank of an array, which is WB2117. A `ReDim` of an array declared with fixed bounds is WB2116,
because only dynamic arrays may be resized.

```basic error=WB2116
Dim f(3) As Integer
ReDim f(5)
```

### Erase

`Erase` releases the contents of an array. For a dynamic array, the array becomes unallocated again, with bounds 0 and -1.
For a fixed array, every element is reset to its default value, and the bounds stay as they were.

```basic title="Erase and ReDim again"
Dim a() As Integer
ReDim a(2)
a(1) = 5
Erase a
Print UBound(a)
ReDim a(2)
Print a(1); UBound(a)
```
```output
-1
 0 2
```

## LBound and UBound

`LBound` gives the lowest index of a dimension, and `UBound` gives the highest. Both take an optional second argument, the
dimension number, which starts at 1. Without it, the first dimension is used. A dimension number outside the rank is
runtime error 9.

```basic title="Bounds of each dimension"
Dim g(,) As String
Print UBound(g, 1); UBound(g, 2)
ReDim g(1 To 3, -1 To 1)
Print LBound(g); UBound(g); LBound(g, 2); UBound(g, 2)
g(3, -1) = "corner"
Print g(3, -1); Len(g(1, 0))
```
```output
-1-1
 1 3-1 1
corner 0
```

The declaration `Dim g(,) As String` gives a rank-2 dynamic array. Its first `UBound` is -1 because nothing is allocated
yet.

## Arrays as parameters

An array parameter is declared with empty parentheses, as in `a() As Integer`. The default and `ByRef` share
the caller's array. Explicit `ByVal` creates a private copy with identical bounds and values. With a shared fixed array,
`Erase` restores the default elements and an attempt to resize through an alias raises [[rt9]].
The procedures in this example share an array to fill it and add up its elements.

```basic title="Arrays are passed by reference"
Sub Fill(a() As Integer, v As Integer)
    Dim i As Integer
    For i = LBound(a) To UBound(a)
        a(i) = v + i
    Next
End Sub
Function Total(a() As Integer) As Long
    Dim i As Integer
    For i = LBound(a) To UBound(a)
        Total = Total + a(i)
    Next
End Function
Dim nums(1 To 4) As Integer
Fill nums, 10
Print nums(1); nums(4)
Print Total(nums)
```
```output
 11 14
 50
```

The parameter has no fixed size, so the procedure reads its bounds with `LBound` and `UBound`. A call may pass any array of
the same rank and element type.

## Array literals and whole-array assignment

An array literal lists its elements in braces, as in `{4, 5, 6}`. A literal without a target has the lowest bound 0. When
the literal is assigned to a dynamic array variable, the variable takes its shape and element type from the literal.

```basic title="Assigning a literal to a dynamic array"
Dim a() As Integer
a = {4, 5, 6}
Print UBound(a); a(0)
```
```output
 2 4
```

Whole-array assignment is allowed only for dynamic array variables and for the result of a Function. Assigning an array to
a fixed array is WB4001, so copy the elements with a loop instead.

```basic error=WB4001
Dim x(2) As Integer
Dim y(2) As Integer
x = y
```

An explicitly typed array may contain independent rows. For example, `Dim rows() As Integer() = {{1,2},{3}}`
gives two rows of different lengths. `rows(0)(1)` reads 2. Use [[CopyArray]] to copy every row.
An array of a user-defined type or class is declared like any other array.

## Common mistakes

The mistakes below are the ones that the checker reports most often for arrays.

```basic error=WB2105
Dim l As Long = 1
Dim a(3) As Integer
Print a(l)
```

```basic error=WB2116
Dim f(3) As Integer
ReDim f(5)
```

```basic runtime-error=9
Dim a(3) As Integer
Print a(-1)
```

```basic error=WB2117
Dim m(,) As Integer
ReDim m(3)
```

## Summary

- A fixed array is declared with an upper bound, or with `lower To upper`. Its elements start with default values.
- A dynamic array is declared with `()` and allocated with `ReDim`. Its bounds are 0 and -1 until then.
- `ReDim` replaces the contents, and `ReDim Preserve` keeps the common range. The rank can not change.
- `Erase` releases a dynamic array, and it resets a fixed array to its default values.
- `LBound` and `UBound` give the bounds of any dimension, and a dimension outside the rank is runtime error 9.
- An array parameter shares the array by default. Write `ByVal` to pass a private copy.
- A whole array may be assigned only to a dynamic variable, and an index must be an `Integer`.

## Exercises

1. Declare an array of five squares with the bounds 1 To 5, fill it with a loop, and print the element at index 5.
2. Declare a table with two rows and three columns, fill it with the product of the row and column numbers, and print the
   row with index 2.
3. Declare a dynamic array, allocate three elements, then use `ReDim Preserve` to add a fourth element. Print the values of
   the first three elements.
4. Declare a dynamic array, fill it, and use `Erase` to empty it. Print `UBound` before and after.
5. Write a `Sub` named `ReverseItems` that reverses an `Integer` array in place, and call it on an array of 1 To 4 values.

## Solutions

### Exercise 1

```basic title="The squares from 1 to 5"
Dim sq(1 To 5) As Integer
Dim i As Integer
For i = 1 To 5
    sq(i) = i * i
Next
Print sq(5)
```
```output
 25
```

### Exercise 2

```basic title="A product table"
Dim t(1, 2) As Integer
Dim r As Integer
Dim c As Integer
For r = 0 To 1
    For c = 0 To 2
        t(r, c) = (r + 1) * (c + 1)
    Next
Next
For c = 0 To 2
    Print t(1, c);
Next
Print
```
```output
 2 4 6
```

Row index 1 is the second row of the table, so its values are the products of 2 with 1, 2 and 3.

### Exercise 3

```basic title="Growing an array with Preserve"
Dim v() As Integer
ReDim v(0 To 2)
v(0) = 1: v(1) = 2: v(2) = 3
ReDim Preserve v(0 To 3)
Print v(0); v(1); v(2)
```
```output
 1 2 3
```

### Exercise 4

```basic title="Erase a dynamic array"
Dim e() As Integer
ReDim e(4)
Print UBound(e)
Erase e
Print UBound(e)
```
```output
 4
-1
```

### Exercise 5

```basic title="Reversing an array in place"
Sub ReverseItems(a() As Integer)
    Dim i As Integer
    Dim j As Integer
    Dim t As Integer
    i = LBound(a)
    j = UBound(a)
    Do While i < j
        t = a(i)
        a(i) = a(j)
        a(j) = t
        i += 1
        j -= 1
    Loop
End Sub
Dim d(1 To 4) As Integer
d(1) = 1: d(2) = 2: d(3) = 3: d(4) = 4
ReverseItems d
Print d(1); d(2); d(3); d(4)
```
```output
 4 3 2 1
```
