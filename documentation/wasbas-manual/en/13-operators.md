---
id: operators
title: Operators and precedence
summary: Arithmetic, integer division and Mod, string joining, comparisons and logic, with the full precedence table.
---

An operator combines values into a new value. `+` adds two numbers, `&` joins two strings, `=` asks whether two values
are equal, and `And` combines two conditions. This chapter lists every operator that WasBas accepts, explains what each
one does with each type, and gives the precedence table that the parser uses. When an expression has more than one
operator, the precedence table decides which operation runs first. Values and their types are described in [[types]].

## Arithmetic

Integer values support `<<` and `>>`. Right shift preserves the sign. Shift counts use the low five bits for 32-bit integers and the low six bits for Long. Compound assignments include `And=`, `Or=`, `Xor=`, `Mod=`, `<<=` and `>>=`.

The arithmetic operators are `+`, `-`, `*`, `/`, `\`, `Mod` and `^`. Unary `-` and `+` change the sign of one value.

- `+`, `-` and `*` give the wider of their two operand types, so two `Integer` values give an `Integer`, and an
  `Integer` with a `Double` gives a `Double`. A result that does not fit is subject to the overflow rules in [[types]].
- `/` always divides as a decimal. Its result is a `Double`, except when both operands are `Single`, in which case the
  result is a `Single`.
- `\` divides whole numbers and discards the fraction. Before it divides, each operand is rounded to a whole number,
  with halves going to the even neighbour.
- `Mod` gives the remainder of a division. Its operands are rounded the same way as for `\`. The result takes the sign
  of the left operand.
- `^` raises a number to a power. Its result is a `Double`.

```basic title="The four division forms"
Print 7 / 2
Print 7 \ 2
Print 7 Mod 3
Print 2 ^ 10
Print -7 Mod 3
```
```output
 3.5
 3
 1
 1024
-1
```

Rounding before integer division can surprise you when the operands are fractions. The next example shows the effect.
The rounding is to the nearest even whole number, so 7.5 becomes 8 and 6.5 becomes 6.

```basic title="Integer division rounds its operands"
Print 7.5 \ 2
Print 6.5 \ 2
Print 2.5 Mod 2
Print 3.5 Mod 2
Print -2.5 \ 1
Print 9.4 \ 2.6
```
```output
 4
 3
 0
 0
-2
 3
```

> [!WARNING]
> A `Mod` with a zero divisor stops the program with runtime error 11, "Division by zero", and the same applies to a
> divisor that is a variable holding zero. The checker reports a constant zero divisor at compile time as WB2114.

## Text

The `&` operator joins two values into one `String`. It accepts numbers, Booleans and strings, and it converts a number
to its text without a leading space. The `+` operator also joins two strings, but it does not accept a number. A number
and a string with `+` is WB2102, a type mismatch in an operator.

```basic title="Joining text with &"
Dim name As String = "Ada"
Dim age As Integer = 36
Print name & " is " & age
Print "x" & 2 * 3
```
```output
Ada is 36
x6
```

`&` has a lower precedence than `+` and `*`, so `"x" & 2 * 3` joins `"x"` with the product 6. The precedence table at the
end of the chapter gives the full order.

## Comparisons

The comparison operators are `=`, `<>`, `<`, `<=`, `>` and `>=`. They compare two numbers, two strings, two Booleans, or
two values of the same enumeration. The result is a `Boolean`. Two numbers of different types are compared after the
narrower one is converted to the wider type. Two strings are compared by their UTF-16 code units, so the uppercase
letters come before the lowercase ones.

```basic title="Comparisons with numbers and strings"
Print "apple" < "banana"
Print "Zebra" < "apple"
Print 10 = 10.0
Print 3 <> 4
Print 0.1 + 0.2 = 0.3
```
```output
True
True
True
True
False
```

The last line is False because the sum of two decimal fractions in `Double` precision is not exactly 0.3. Compare
decimal values with a small tolerance when the exact value matters, and see [[types]] for the details.

`Is` and `IsNot` compare object references and accept `Nothing`. They are used with class instances, which [[classes]]
describes. They have the same precedence as the other comparisons.

## Logic

The logic operators are `Not`, `And`, `Or`, `Xor`, `Eqv` and `Imp`, together with the short-circuit forms `AndAlso` and
`OrElse`. Applied to two `Boolean` values, they give a `Boolean`. Applied to whole numbers, they work bit by bit on the
two's complement value. A `Boolean` is -1 for `True` and 0 for `False`, which is why the bitwise forms agree with the
logical ones on Booleans.

```basic title="Logic on Booleans and on bits"
Dim t As Boolean = True
Dim f As Boolean = False
Print t And f
Print t Or f
Print t Xor t
Print Not f
Print t And 6
Print Not 12
```
```output
False
True
False
True
 6
-13
```

`Eqv` is true when both operands are equal, and `Imp` is false only when the left operand is true and the right operand is
false. Both work on Booleans and bit by bit on integers.

```basic title="Eqv and Imp"
Print True Eqv False
Print True Imp False
Print False Imp False
Print True Xor True
```
```output
False
False
True
False
```

### Short-circuit operators

`AndAlso` and `OrElse` evaluate their right operand only when the left operand does not already decide the result. `And`
and `Or` always evaluate both operands, from left to right. The following program prints the tag of each function call
that runs, so the output shows which calls were skipped.

```basic title="Which calls run"
Function Probe(v As Boolean, tag As String) As Boolean
    Print tag;
    Return v
End Function
Print Probe(False, "a") AndAlso Probe(True, "b")
Print Probe(True, "c") OrElse Probe(True, "d")
Print Probe(False, "e") And Probe(True, "f")
Print Probe(True, "g") Or Probe(False, "h")
```
```output
aFalse
cTrue
efFalse
ghTrue
```

The output shows that `b` and `d` never ran. Use `AndAlso` and `OrElse` when the right operand would fail or be
expensive if the left operand already settled the answer. The two short-circuit operators accept only `Boolean`
operands.

> [!TIP]
> Put the cheap or safe test on the left of `AndAlso`. The right side then runs only when the left side passes.

## Assignment operators

The compound assignment operators read the variable, apply an operator, and store the result back in the same variable.
They are `+=`, `-=`, `*=`, `/=`, `\=`, `^=` and `&=`. There is no `Mod=`, so write `x = x Mod 3` for that case.

```basic title="Compound assignment"
Dim n As Integer = 10
n += 5
n *= 2
n \= 4
Print n
Dim s As String = "a"
s &= "b"
Print s
```
```output
 7
ab
```

## Precedence

The parser decides the order of operations with a fixed table. A higher level binds more tightly. Within one level, all
binary operators are left-associative, so `10 - 4 - 3` is `(10 - 4) - 3`. The table lists the operators from the
highest level to the lowest.

| Level | Operators | Kind |
| --- | --- | --- |
| 14 | `^` | binary |
| 13 | `-`, `+` | unary |
| 12 | `*`, `/` | binary |
| 11 | `\` | binary |
| 10 | `Mod` | binary |
| 9 | `+`, `-` | binary |
| 8 | `&` | binary |
| 7 | `=`, `<>`, `<`, `<=`, `>`, `>=`, `Is`, `IsNot` | binary |
| 6 | `Not` | unary |
| 5 | `And`, `AndAlso` | binary |
| 4 | `Or`, `OrElse` | binary |
| 3 | `Xor` | binary |
| 2 | `Eqv` | binary |
| 1 | `Imp` | binary |

Two rows need a note. The unary minus binds less tightly than `^`, so `-2 ^ 2` is `-(2 ^ 2)`, which is -4. The `Not`
operand is read at the level of the comparisons, so `Not 1 = 2` is `Not (1 = 2)`. Also, because `^` is left-associative,
`2 ^ 3 ^ 2` is `(2 ^ 3) ^ 2`, which is 64 and not 512. Many mathematics texts read it the other way, so add parentheses
when you mean the second reading.

```basic title="Precedence in practice"
Print 2 + 3 * 4
Print (2 + 3) * 4
Print -2 ^ 2
Print 2 ^ 3 ^ 2
Print "a" & 1 + 2
Print 1 + 2 = 3
Print Not 1 = 2
```
```output
 14
 20
-4
 64
a3
True
True
```

> [!TIP]
> Parentheses cost nothing at run time. Use them whenever a reader might need to think about the precedence table.

## Common mistakes

A few mistakes come back often: a `+` used for text and numbers, division by zero, and a comparison chained the way
it reads in mathematics.

```basic error=WB2102
Print "age " + 36
```

```basic runtime-error=11
Dim z As Integer = 0
Print 10 Mod z
```

```basic error=WB2102
Print 1 < 2 < 3
```

The last example is the chained comparison. The first comparison produces a `Boolean`, and a `Boolean` cannot be compared
with the number 3. Write `1 < 2 And 2 < 3` instead.

## Summary

- `/` gives a decimal result. `\` and `Mod` round their operands to whole numbers, and `Mod` takes the sign of the left
  operand.
- `^` gives a `Double`, and it binds more tightly than unary minus, so `-2 ^ 2` is -4.
- `&` joins text, and it binds less tightly than `+`.
- Comparisons give a `Boolean`. Strings compare by UTF-16 code unit.
- Logic operators work on Booleans, and bit by bit on integers. `AndAlso` and `OrElse` skip the right operand when they can.
- The compound operators are `+=`, `-=`, `*=`, `/=`, `\=`, `^=` and `&=`.
- The precedence table fixes the order. All binary operators are left-associative.

## Exercises

1. Print the average of the three integers 4, 7 and 9 as a decimal number, and then as a whole number with `\`.
2. Write a test that prints `True` when a number is even and `False` when it is odd, using `Mod`.
3. Predict the output of `Print 2 + 3 & "x"`, then run it to check.
4. Print the result of `d <> 0 AndAlso 10 \ d > 1` with `d` set to 0, and explain why the program does not stop with
   error 11.
5. Print `(-2) ^ 2` and explain why it differs from `-2 ^ 2`.

## Solutions

### Exercise 1

```basic title="The average of 4, 7 and 9"
Dim total As Integer = 4 + 7 + 9
Print total / 3
Print total \ 3
```
```output
 6.666666666666667
 6
```

The first line is the decimal result. The `\` form drops the fraction.

### Exercise 2

```basic title="Even or odd"
Dim n As Integer = 8
Print n Mod 2 = 0
n = 9
Print n Mod 2 = 0
```
```output
True
False
```

### Exercise 3

```basic title="Plus before ampersand"
Print 2 + 3 & "x"
```
```output
5x
```

The `+` binds more tightly than `&`, so the sum 5 is joined with the text.

### Exercise 4

```basic title="Short-circuit guard"
Dim d As Integer = 0
Print d <> 0 AndAlso 10 \ d > 1
```
```output
False
```

The left operand is False, so `AndAlso` does not evaluate `10 \ d`, and the division by zero never runs.

### Exercise 5

```basic title="Parentheses change the sign"
Print (-2) ^ 2
Print -2 ^ 2
```
```output
 4
-4
```

With parentheses, the minus sign belongs to the number -2, which is then squared. Without them, the power is computed
first and the minus sign is applied to the result.
