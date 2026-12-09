---
id: reference-a
title: Abs to Atn
summary: The keywords and builtins from Abs to Atn, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with A. Each entry gives the form, the
rules and an example.

## Abs {#ref-abs}

{{signatures Abs}}

Returns the absolute value of *x*: a positive number stays the same, and a negative number loses its minus sign.
`Abs` keeps the type of its argument.

#### Parameters
- *x* — the number to measure. It can be an `Integer`, a `Long`, a `Single` or a `Double`, and the result has the same
  type.

#### Returns
A number of the same type as *x*. `Abs(-2.5)` is the `Double` 2.5, and `Abs(-5)` is the `Integer` 5.

#### Errors
- Runtime error [[rt6]] (Overflow) when `Option Checked` is on and *x* is the smallest `Integer` or `Long`. The positive
  partner of that value does not fit in its type.

#### Remarks
- Without `Option Checked On`, the smallest `Integer` stays negative: `Abs(-2147483648)` is -2147483648. Integer
  arithmetic wraps around by default, as [[Option]] explains.
- `Abs` does not change *x*. It returns a new value.
- `Single` and `Double` values never overflow here, so `Abs` of a `Double` has no error case.

#### Example
```basic
' Abs keeps the type of its argument
Dim height As Integer = -350
Dim drop As Double = -2.5
Dim depth As Long = -5000000000
Print "height: " & Abs(height)
Print "drop: " & Abs(drop)
Print "depth: " & Abs(depth)
```
```output
height: 350
drop: 2.5
depth: 5000000000
```

With `Option Checked On`, the same negation of the smallest `Integer` stops the program instead of wrapping:

```basic runtime-error=6
' With Option Checked On, the smallest Integer has no positive partner
Option Checked On
Dim low As Integer = -2147483647 - 1
Print "low: " & low
Print Abs(low)
```
```output
low: -2147483648
```

#### See also
[[Sgn]] · [[Int]] · [[Fix]] · [[Option]] · [[math]]

## And {#ref-and}

*Operator*

```syntax
*left* And *right*
```

Combines two values. When both sides are `Boolean`, the result is a `Boolean` that is `True` only when both sides are
`True`. When the sides are whole numbers, `And` combines them bit by bit.

#### Parameters
- *left*, *right* — the two values. Both can be `Boolean`, or whole numbers of type `Integer` or `Long`. A `Boolean`
  may stand next to a number: `True` counts as -1 there.

#### Returns
A `Boolean` when both sides are `Boolean`. Otherwise a whole number of the wider integer type, `Long` if either side
is a `Long`.

#### Errors
- Compile error [[WB2102]] when an operand is neither a `Boolean` nor a whole number, for example a `String`.

#### Remarks
- `True` is -1 and `False` is 0, so `And` on two Booleans gives the same answer as on bits: `True And False` is
  `False`.
- Bit by bit, `6 And 3` is 2, because 110 and 011 share only the bit for 2. `5 And 4` is 4.
- `And` binds more tightly than `Or` and less tightly than comparisons, so `a > 0 And b > 0` needs no parentheses.
  The chapter [[operators]] lists the full order.
- Both sides of `And` are always evaluated. [[AndAlso]] skips the right side when the left side is `False`.

#### Example
```basic
' And on Booleans is logical; on whole numbers it works bit by bit
Dim a As Boolean = True
Dim b As Boolean = False
Print "a And b: " & (a And b)
Print "6 And 3: " & (6 And 3)
Print "5 And 4: " & (5 And 4)
Print "both positive: " & (4 > 0 And 9 > 0)
```
```output
a And b: False
6 And 3: 2
5 And 4: 4
both positive: True
```

#### See also
[[AndAlso]] · [[Or]] · [[Not]] · [[Boolean]] · [[operators]]

## AndAlso {#ref-andalso}

*Operator*

```syntax
*left* AndAlso *right*
```

The logical `And` that stops early. When *left* is `False`, the result is `False` and *right* does not run. When
*left* is `True`, the result is the value of *right*.

#### Parameters
- *left*, *right* — the conditions. Both must be `Boolean`.

#### Returns
A `Boolean`.

#### Errors
- Compile error [[WB2102]] when an operand is not a `Boolean`. `AndAlso` has no bit-by-bit form, so `6 AndAlso 3` does
  not compile.

#### Remarks
- Put the test that guards a risky expression on the left. In `divisor <> 0 AndAlso total \ divisor > 2`, the division
  runs only when `divisor` is not zero.
- A function call on the right side runs only when the left side is `True`. A call that changes a variable therefore
  changes it only in that case.
- [[OrElse]] is the same form for `Or`: it skips its right side when the left side is `True`.
- Use [[And]] when both sides must be evaluated, or when the operands are whole numbers.

#### Example
```basic
' AndAlso does not divide by a zero divisor, because the left side is False
Dim divisors(1) As Integer
divisors(0) = 4
divisors(1) = 0
Dim i As Integer
For i = 0 To 1
    If divisors(i) <> 0 AndAlso 12 \ divisors(i) = 3 Then
        Print "12 \ " & divisors(i) & " is 3"
    Else
        Print "skipped divisor " & divisors(i)
    End If
Next
```
```output
12 \ 4 is 3
skipped divisor 0
```

> [!QBASIC]
> QBasic has `AND` but no short-circuit form. Its `AND` always evaluates both sides. `AndAlso` comes from Visual Basic
> .NET, where it works the same way.

#### See also
[[And]] · [[OrElse]] · [[If]] · [[Boolean]] · [[control-flow]]

## As {#ref-as}

*Keyword*

```syntax
Dim *name* As *type*
Function *name*(*parameter* As *type*) As *type*
Catch *name* As *type*
For Each *item* As *type* In *source*
```

Gives a name its type. The name can be a variable, an array, a parameter, the result of a function, the variable of a
`Catch` clause or the item of a `For Each` loop. The type follows `As`, for example `Integer`, `String`, a `TYPE` or a
class.

#### Parameters
- *name*, *item* — the name that gets the type.
- *type* — the type. A `Dim` can also create an object with `As New`, as in `Dim counter As New Counter(10)`.

#### Errors
- Compile error [[WB2009]] when a `Dim` has neither `As` nor an initializer, because WasBas cannot tell the type.
- A `Catch` variable must have an exception class as its type. Any other type is compile error [[WB2401]].

#### Remarks
- `Dim a, b As Integer` gives both names the type `Integer`. The `As` applies to every name before it that has no type
  of its own.
- A `Dim` can set a start value after the type: `Dim n As Integer = 5`. Without `As`, the type comes from the
  initializer: `Dim n = 5` is an `Integer`, and `Dim s = "text"` is a `String`.
- A function gives its result type after the parameter list, as in `Function Area(w As Integer) As Integer`.
- The type of a variable never changes. Assigning a value of another type either converts it or is a compile error.
  The chapter [[variables]] explains the conversions.

#### Example
```basic
' As gives a variable, a parameter and a result their types
Function Area(w As Integer, h As Integer) As Integer
    Return w * h
End Function
Dim rooms(1) As Integer
rooms(0) = Area(3, 4)
rooms(1) = Area(2, 5)
Print "rooms: " & rooms(0) & " and " & rooms(1)
```
```output
rooms: 12 and 10
```

#### See also
[[Dim]] · [[Function]] · [[Catch]] · [[For]] · [[Class]] · [[types]]

## Asc {#ref-asc}

{{signatures Asc}}

Returns the code of the first character of *s*. The code is the UTF-16 code unit of that character, so `Asc("A")` is 65
and `Asc("a")` is 97.

#### Parameters
- *s* — the string. Only its first code unit is read.

#### Returns
An `Integer` from 0 to 65535.

#### Errors
- Runtime error [[rt5]] (Illegal function call) when *s* is the empty string, because it has no first character.

#### Remarks
- `Asc` is the reverse of [[Chr]]. For any one character inside the Basic Multilingual Plane, `Chr(Asc(c))` gives `c`
  back.
- A character outside the Basic Multilingual Plane, such as an emoji, takes two code units. `Asc` returns the first of
  them, which is the high surrogate.
- `Asc` reads the code of one character. To find the position of a character in a string, use [[InStr]].

#### Example
```basic
' Asc gives the code of the first character; Chr turns a code back into a character
Dim word As String = "Basic"
Print "first code: " & Asc(word)
Print "letter 3 code: " & Asc(Mid(word, 3, 1))
Print "back again: " & Chr(Asc(word))
```
```output
first code: 66
letter 3 code: 115
back again: B
```

```basic runtime-error=5
' Asc needs one character to read, and an empty string has none
Dim empty As String
Print "code: " & Asc(empty)
```

#### See also
[[Chr]] · [[Len]] · [[Mid]] · [[strings]]

## Atn {#ref-atn}

{{signatures Atn}}

Returns the arc tangent of *x* in radians: the angle whose tangent is *x*. The result lies between -π/2 and π/2, which
is about -1.5708 and 1.5708.

#### Parameters
- *x* — the tangent of the angle, a `Double`. An `Integer`, `Long` or `Single` value is converted to `Double` first.

#### Returns
A `Double` angle in radians.

#### Errors
None.

#### Remarks
- The angle is in radians, not degrees. A full turn is 2 × π. `Atn(1)` is π/4, so `4 * Atn(1)` is π.
- To turn an angle in radians into degrees, multiply it by 180 and divide by π, as the example does.
- For the reverse direction, see [[Cos]], [[Sin]] and [[Tan]]. The chapter [[math]] shows how the trigonometric
  functions fit together.

#### Example
```basic
' Four times Atn(1) is pi; a 45 degree slope comes out of Atn(1) too
Dim pi As Double
pi = 4 * Atn(1)
Print "pi is about " & Int(pi * 100) / 100
Print "a 45 degree slope is " & Int(Atn(1) * 180 / pi + 0.5) & " degrees"
```
```output
pi is about 3.14
a 45 degree slope is 45 degrees
```

#### See also
[[Cos]] · [[Sin]] · [[Tan]] · [[math]]
