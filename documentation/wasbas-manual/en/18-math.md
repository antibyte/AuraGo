---
id: math
title: Math and random numbers
summary: Use every math function, control rounding, convert between number types and draw random numbers from a seed.
---

Programs calculate all the time: prices with tax, distances between sprites, angles for a turning ship, the chance of
a hit. WasBas has a function for each common calculation, and this chapter shows all of them. It also explains the
rounding rules, because the same number can round up in one function and down in another, and it covers random
numbers. A random number in WasBas comes from a seed, so the same seed always gives the same numbers, which makes
programs repeatable.

## The math functions at a glance

The table lists every math function. The argument types of each function are listed in its reference entry. Most
functions take a `Double`, and any number you pass is converted to `Double` first.

| Function | Gives back | What it does |
|---|---|---|
| [[Abs]] | the type of the argument | the absolute value, without the sign |
| [[Sgn]] | `Integer` | -1, 0 or 1, the sign of the argument |
| [[Int]] | the type of the argument | the largest whole number that is not greater than the argument |
| [[Fix]] | the type of the argument | the argument without its fraction, rounded toward zero |
| [[CInt]] | `Integer` | the argument rounded to the nearest whole number, halves to even |
| [[CLng]] | `Long` | the same, as a `Long` |
| [[CSng]] | `Single` | the argument as a `Single` |
| [[CDbl]] | `Double` | the argument as a `Double` |
| [[Sqr]] | `Double` | the square root |
| [[Sin]], [[Cos]] and [[Tan]] | `Double` | sine, cosine and tangent of an angle in radians |
| [[Atn]] | `Double` | the arc tangent, the angle in radians whose tangent is the argument |
| [[Exp]] | `Double` | *e* raised to the power of the argument |
| [[Log]] | `Double` | the natural logarithm |
| [[Min]] and [[Max]] | the type of the arguments | the smaller or the larger of two numbers |
| [[Rnd]] | `Double` | a random number from 0 up to, but not including, 1 |
| [[Randomize]] | nothing | starts the random numbers from a seed |

Powers are not in this table, because WasBas writes them with the `^` operator. WasBas
has no built-in constant for pi. `4 * Atn(1)` computes it.

## Absolute value and sign

[[Abs]] drops the minus sign of a number, and it keeps the type of the argument. [[Sgn]] reports the direction of a
number: -1 for a negative number, 1 for a positive one and 0 for zero. Its result is always an `Integer`:

```basic title="Absolute value and sign"
' Abs drops the minus sign; Sgn reports which way a number points
Dim temperature As Integer = -7
Print Abs(temperature)
Print Sgn(temperature)
Print Sgn(0)
Print Abs(-2.5)
```
```output
 7
-1
 0
 2.5
```

The smallest `Integer`, -2147483648, has no positive partner of the same type, so [[Abs]] returns it unchanged by
default. With `Option Checked On` it raises error 6 instead, as the next example shows:

```basic runtime-error=6 title="Abs under Option Checked"
' Under Option Checked, the absolute value of the smallest Integer overflows
Option Checked On
Dim low As Integer = -2147483647 - 1
Print "low: " & low
Print "absolute: " & Abs(low)
```
```output
low: -2147483648
```

## Rounding to whole numbers

WasBas has four functions that turn a fraction into a whole number, and they round differently. [[Int]] rounds down,
toward negative infinity. [[Fix]] cuts off the fraction, which rounds toward zero. [[CInt]] rounds to the nearest whole
number. The example compares them on a positive and a negative value:

```basic title="Floor, truncate and round"
' Int rounds down, Fix cuts toward zero, CInt rounds to the nearest whole number
Print "Int: " & Int(2.7) & " and " & Int(-2.7)
Print "Fix: " & Fix(2.7) & " and " & Fix(-2.7)
Print "CInt: " & CInt(2.7) & " and " & CInt(-2.7)
```
```output
Int: 2 and -3
Fix: 2 and -2
CInt: 3 and -3
```

For positive numbers [[Int]] and [[Fix]] agree. For negative numbers they differ, because [[Fix]] moves toward zero and
[[Int]] moves down. [[Int]] and [[Fix]] keep the type they are given: an `Integer` argument gives an `Integer` back.

### Halves round to the even neighbor

When a number lies exactly halfway between two whole numbers, [[CInt]] and [[CLng]] round it to the even one. This
rule is called *banker's rounding*, and it keeps the totals of many rounded values from drifting up or down:

```basic title="Halves round to the even neighbor"
' CInt rounds a half to the even whole number, so 2.5 goes down and 3.5 goes up
Print "2.5 becomes " & CInt(2.5)
Print "3.5 becomes " & CInt(3.5)
Print "-2.5 becomes " & CInt(-2.5)
Print "2.4999 becomes " & CInt(2.4999)
```
```output
2.5 becomes 2
3.5 becomes 4
-2.5 becomes -2
2.4999 becomes 2
```

[[CLng]] follows the same rule and gives a `Long`. A value that does not fit in the result type stops the program with
runtime error 6, "Overflow":

```basic runtime-error=6 title="Too big for an Integer"
' CInt needs a value that fits in an Integer, and 3000000000 does not
Dim big As Double = 3000000000
Print "converting"
Print CInt(big)
```
```output
converting
```

> [!WARNING]
> Storing a fraction in a whole-number variable without [[CInt]] also rounds to the even neighbor, but the compiler
> warns about it with [[WB3101]]. Write [[CInt]] or [[CLng]] yourself to say that you want the rounding, and the
> warning goes away.

## Converting between number types

The conversion functions [[CSng]] and [[CDbl]] change the type of a number without a loss of value, except for the
precision that a `Single` cannot hold. Use them when a value of one floating-point type must go into the other, which
the compiler does not do by itself:

```basic title="Converting between types"
' Each conversion function returns the type that its name says
Dim s As Single = CSng(0.1)
Print s
Print CDbl(CSng(0.5)) / 2
Print CSng(16777217)
Print CInt(True); CDbl(False)
```
```output
 0.1
 0.25
 16777216
-1 0
```

The `Single` in the third line cannot hold 16777217, so it becomes the nearest value it can hold, 16777216. The last line
shows that a `Boolean` converts to numbers too: `True` becomes -1 and `False` becomes 0.

Widening is automatic. An `Integer` can go into a `Long`, `Single` or `Double` variable, a `Long` into a `Single` or
`Double`, and a `Single` into a `Double`. Narrowing a value that is not a constant is different for each pair of types.
A fraction stored in an `Integer` rounds, with a warning, as the next callout explains. Any other narrowing needs an
explicit conversion, and the compiler stops with an error when you leave it out. A `Double` stored in a `Single` is one
such case, and so is a `Long` stored in an `Integer`:

```basic error=WB2105 title="A Long does not narrow by itself"
' Mistake: a Long variable cannot be stored in an Integer without CInt
Dim big As Long = 100000
Dim small As Integer = big
Print small
```

The fix is to say what you mean. For a value that fits, [[CInt]] does the conversion:

```basic title="Narrowing with CInt"
' CInt converts the Long on purpose, and the value fits in an Integer
Dim big As Long = 100000
Dim small As Integer = CInt(big)
Print small
```
```output
 100000
```

## Square roots, exponents and logarithms

[[Sqr]] returns the square root of a number, [[Exp]] returns *e* raised to a power, and [[Log]] returns the natural
logarithm, the logarithm to base *e*. The results are `Double` values, and the calculations follow the IEEE rules
for floating-point numbers. A result can therefore differ from the exact value by a tiny amount:

```basic title="Square roots and exact results"
' Sqr gives the square root; floating-point rounding can hide an exact answer
Print Sqr(16)
Print Sqr(2)
Print Sqr(2) * Sqr(2) = 2
```
```output
 4
 1.4142135623730951
False
```

The square of `Sqr(2)` is not exactly 2, so the comparison is false. Compare floating-point numbers with a tolerance
when you need to know that two values match.

[[Sqr]] and [[Log]] are defined only for some arguments. The square root of a negative number and the logarithm of zero
or of a negative number stop the program with runtime error 5. The next section rounds results for printing, and it
uses [[Exp]] and [[Log]] as well as the trigonometric functions.

## Trigonometry and rounding for printing

[[Sin]], [[Cos]], [[Tan]] and [[Atn]] work with angles in radians. A full turn is 2 * pi radians, about 6.283185.
Printing these results shows many digits, so the next program rounds them to six decimal places with a function of its
own. The function uses [[Int]], which rounds down, so it adds half a unit before it cuts the number:

```basic title="Rounding to six decimal places"
' Round to six decimal places: add half a unit, then cut off the rest with Int
Function Round6(x As Double) As Double
    Return Int(x * 1000000 + 0.5) / 1000000
End Function

Print "e = " & Round6(Exp(1))
Print "ln 10 = " & Round6(Log(10))
Print "sin 1 = " & Round6(Sin(1))
Print "cos 1 = " & Round6(Cos(1))
Print "tan 1 = " & Round6(Tan(1))
Print "pi = " & Round6(4 * Atn(1))
```
```output
e = 2.718282
ln 10 = 2.302585
sin 1 = 0.841471
cos 1 = 0.540302
tan 1 = 1.557408
pi = 3.141593
```

The function rounds a half toward positive infinity, so for a negative number the last digit can differ from what you
expect. For a rule that treats both signs alike, scale the number and pass it to [[CInt]], which rounds halves to the
even neighbor.

## Smaller and larger values

[[Min]] and [[Max]] return the smaller and the larger of two numbers. Both arguments must have the same type after the
usual widening, and the result has that type. The example uses the four numeric types that have their own versions:

```basic title="Smaller and larger values"
' Min and Max return the smaller or the larger of two numbers
Dim low As Long = 5000000000
Dim high As Long = 4000000000
Print Min(3, 5); Max(3, 5)
Print Min(-2, -7); Max(-2, -7)
Print Min(low, high); Max(low, high)
Print Min(2.5, 1.5); Max(2.5, 1.5)
```
```output
 3 5
-7-2
 4000000000 5000000000
 1.5 2.5
```

The second line shows how `Print` treats negative numbers. A negative number prints without a leading space, so -7 and
-2 run together as `-7-2`.

## Random numbers

[[Rnd]] returns a random `Double` from 0 up to, but not including, 1. Each call gives the next number of a sequence.
[[Randomize]] starts a sequence from a *seed*, a number that decides the whole sequence. The same seed always gives the
same numbers, so you can test a program and repeat its results.

WasBas starts every program with the seed 0. Without a [[Randomize]] statement, a program therefore draws the same numbers
on every run. The first example repeats a sequence by seeding the generator again:

```basic title="Repeatable random numbers"
' The same seed gives the same sequence of random numbers
Randomize 42
Dim first As Double = Rnd()
Randomize 42
Print "same first number: " & (Rnd() = first)
```
```output
same first number: True
```

The second example shows the range. Every value of [[Rnd]] lies in the half-open range from 0 up to 1:

```basic title="Rnd stays in its range"
' Rnd gives numbers from 0 up to, but not including, 1
Dim i As Integer
Dim outside As Integer
Dim r As Double
Randomize 7
For i = 1 To 1000
    r = Rnd()
    If r < 0 Or r >= 1 Then outside += 1
Next
Print "outside the range: " & outside
```
```output
outside the range: 0
```

To get a whole number in a range, multiply by the size of the range and cut off the fraction. The expression
`Int(Rnd() * 6) + 1` gives the faces of a die, the numbers 1 to 6. [[Int]] returns a `Double`, so [[CInt]] converts it
before it is used as an index into an array:

```basic title="Rolling dice"
' Int(Rnd() * 6) + 1 gives the faces 1 to 6; count the faces of 600 rolls
Dim faces(1 To 6) As Integer
Dim i As Integer
Dim face As Integer
Dim missing As Integer
Randomize 2026
For i = 1 To 600
    face = CInt(Int(Rnd() * 6)) + 1
    faces(face) += 1
Next
For i = 1 To 6
    If faces(i) = 0 Then missing += 1
Next
Print "faces that never came up: " & missing
Print "rolls counted: " & (faces(1) + faces(2) + faces(3) + faces(4) + faces(5) + faces(6))
```
```output
faces that never came up: 0
rolls counted: 600
```

[[Rnd]] also takes an argument, and the argument decides what happens. A negative argument reseeds the generator with
that number and then draws. An argument of 0 returns the last number again, and a positive argument draws the next
number, as an ordinary [[Rnd]] does. The following program uses both special forms:

```basic title="Rnd with an argument"
' Rnd(-42) seeds the generator and draws; Rnd(0) repeats the last number
Dim a As Double
Dim b As Double
a = Rnd(-42)
b = Rnd(0)
Print "repeat: " & (a = b)
Print "new number: " & (Rnd(1) <> a)
```
```output
repeat: True
new number: True
```

> [!WARNING]
> [[Randomize]] without an argument seeds the generator from [[Timer]], so the numbers change from run to run. Use a
> fixed seed, such as `Randomize 42`, whenever the results must be repeatable, for tests and for examples in documents.

## Common mistakes

The most frequent mistake with numbers is a conversion that the compiler refuses, because the value could lose data.
The compiler asks for the explicit conversion, as the example in the section on conversions showed. A second mistake
is a function called outside its domain. [[Sqr]] of a negative number stops the program:

```basic runtime-error=5 title="The square root of a negative number"
' Mistake: Sqr accepts only numbers that are zero or more
Dim balance As Double = 25
Print "root: " & Sqr(balance)
balance = balance - 30
Print "root: " & Sqr(balance)
```
```output
root: 5
```

The first call prints `root: 5`. After the subtraction the balance is -5, and the second call stops the program with
runtime error 5, "Illegal function call". The same error comes from [[Log]] of zero or of a negative number, so check the
value before the call whenever it can fall outside the domain.

## Summary

- [[Abs]] and [[Sgn]] give the size and the sign of a number. [[Sgn]] returns an `Integer`.
- [[Int]] rounds down, [[Fix]] rounds toward zero, and both keep the type of their argument.
- [[CInt]] and [[CLng]] round to the nearest whole number, and a half goes to the even neighbor. A value that does not fit
  raises error 6.
- [[CSng]] and [[CDbl]] convert between the floating-point types. A `Double` stored in a `Single`, or a `Long` stored in an
  `Integer`, needs an explicit conversion when the value is not a constant. A fraction stored in an `Integer` rounds with
  warning [[WB3101]].
- [[Sqr]], [[Exp]], [[Log]], [[Sin]], [[Cos]], [[Tan]] and [[Atn]] return `Double` values. [[Sqr]] and [[Log]] raise
  error 5 outside their domain.
- [[Min]] and [[Max]] return the smaller or larger of two numbers of the same type.
- [[Rnd]] returns a number from 0 up to, but not including, 1. [[Randomize]] with a seed repeats a sequence.
  A program without [[Randomize]] uses the seed 0.

## Exercises

1. Print the square root of 2 rounded to four decimal places, so that the output is `1.4142`. Use [[Int]] as the
   rounding function does in the section on trigonometry.
2. Convert 25 degrees Celsius to Fahrenheit with the formula `F = C * 9 / 5 + 32`, and print the result as
   `fahrenheit: 77`.
3. The sides of a right triangle are 3 and 4. Use [[Sqr]] to compute the hypotenuse and print `distance: 5`.
4. Use [[Randomize]] with the seed 99 to toss a coin 100 times, with [[Rnd]] and [[CInt]] on each toss. Count the heads and
   the tails, and print `heads and tails make 100: True`.
5. Write a function `Clamp(value As Double, low As Double, high As Double) As Double` that returns `value` limited to the
   range from `low` to `high`, using [[Min]] and [[Max]]. Print `clamped: 100` for `Clamp(150, 0, 100)` and
   `clamped: 0` for `Clamp(-5, 0, 100)`.

## Solutions

### Exercise 1

[[Int]] cuts the number after the add of half a unit, as the rounding function of this chapter does:

```basic title="Solution 1: the square root of 2"
' The square root of 2, rounded to four decimal places
Print "root: " & Int(Sqr(2) * 10000 + 0.5) / 10000
```
```output
root: 1.4142
```

### Exercise 2

The formula gives an exact result for 25, so the printed value needs no rounding:

```basic title="Solution 2: Celsius to Fahrenheit"
' Convert a temperature from Celsius to Fahrenheit
Dim celsius As Double = 25
Print "fahrenheit: " & (celsius * 9 / 5 + 32)
```
```output
fahrenheit: 77
```

### Exercise 3

The hypotenuse is the square root of the sum of the squares of the two sides:

```basic title="Solution 3: the hypotenuse"
' The hypotenuse of a right triangle with sides 3 and 4
Dim a As Double = 3
Dim b As Double = 4
Print "distance: " & Sqr(a * a + b * b)
```
```output
distance: 5
```

### Exercise 4

Each toss gives 0 or 1, and every toss counts in exactly one of the two totals, so the totals add up to 100. The
program checks that, and it does not print the individual results:

```basic title="Solution 4: a seeded coin"
' Toss a coin 100 times with a fixed seed and count the sides
Dim heads As Integer
Dim tails As Integer
Dim toss As Integer
Dim i As Integer
Randomize 99
For i = 1 To 100
    toss = CInt(Int(Rnd() * 2))
    If toss = 1 Then
        heads += 1
    Else
        tails += 1
    End If
Next
Print "heads and tails make 100: " & (heads + tails = 100)
```
```output
heads and tails make 100: True
```

### Exercise 5

[[Min]] stops the value at the high end, and [[Max]] stops it at the low end:

```basic title="Solution 5: clamping a value"
' Limit a value to the range from low to high
Function Clamp(value As Double, low As Double, high As Double) As Double
    Return Max(low, Min(value, high))
End Function

Print "clamped: " & Clamp(150, 0, 100)
Print "clamped: " & Clamp(-5, 0, 100)
```
```output
clamped: 100
clamped: 0
```
