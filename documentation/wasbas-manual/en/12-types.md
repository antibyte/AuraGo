---
id: types
title: Types and values
summary: How to choose a type, write literals and convert numbers, text, dates, optional values and tuples.
---

Every value in a WasBas program has a type. The type decides how much memory a value takes, which values it can hold,
what happens when a result is too large, and how the value prints. This chapter covers the built-in types, the
literals that create values of each type, the rules for converting one type into another, and what happens when a
number grows beyond its range. Arrays and user-defined types are covered in [[arrays]] and [[classes]]. The operators
that combine these values are covered in [[operators]].

## The built-in types

These common built-in types use the same names in declarations and procedure signatures.

| Type | Stores | Range or size | Suffix | Default value |
| --- | --- | --- | --- | --- |
| `Integer` | Whole number, 32 bits | -2147483648 to 2147483647 | `%` | 0 |
| `Long` | Whole number, 64 bits | -9223372036854775808 to 9223372036854775807 | `&` | 0 |
| `Single` | Decimal number, 32-bit float | About 7 significant digits | `!` | 0 |
| `Double` | Decimal number, 64-bit float | About 15 significant digits | `#` | 0 |
| `Boolean` | `True` or `False` | Two values | none | `False` |
| `String` | Text | Up to 16777216 UTF-16 code units | none | empty text |

Integer and Long hold whole numbers only. Single and Double hold fractions as well, but they store the nearest binary
value, so some decimal fractions are not exact. The example in the section on Single and Double below shows the effect.

> [!NOTE]
> Four smaller whole-number types exist as well: `Byte` (0 to 255), `SByte` (-128 to 127), `Short` (-32768 to 32767)
> and `UShort` (0 to 65535). `CByte`, `CSByte`, `CShort` and `CUShort` convert a value to them.

## Exact numbers, characters and dates

Choose a representation by the values you need to keep.

| Type | Example | Range or meaning |
| --- | --- | --- |
| `UInteger` | `4294967295UI` | 0 through 4294967295 |
| `ULong` | `18446744073709551615UL` | 0 through 18446744073709551615 |
| `Decimal` | `19.95D` | Base ten, absolute value below 10^28, up to 28 fractional digits |
| `Char` | `"A"c` | One Unicode scalar |
| `Date` | `#2024-02-29#` | One calendar day, years 0001 through 9999 |

Use `D` on decimal literals to keep the arithmetic in base ten. Rounding at the 28th fractional place chooses the
nearest value and rounds ties to even. Unsigned values must be whole and nonnegative. Use a valid calendar date in
year-month-day order. A `Char` can represent a supplementary Unicode character. Two characters require a `String`.

```basic title="Keeping cents"
Dim amount As Decimal = 0.1D + 0.2D
Dim due As Date = #2024-02-29#
Print amount
Print due < #2024-03-01#
```

## Optional values and tuples

Append `?` to let a variable represent a missing value. `Nothing` clears it. Test `Is Nothing` or `HasValue` before
reading `Value`. A present zero is distinct from a missing number. A tuple puts several typed fields into one value.
Refer to those fields as `Item1`, `Item2` and so on. A tuple assignment copies the fields.

```basic title="Reading a pair"
Function Caption(pair As (Integer, String)) As String
    Return pair.Item2 & pair.Item1
End Function
Dim count As Integer? = Nothing
Print count Is Nothing
count = 7
If count.HasValue Then Print Caption((count.Value, "item "))
```

## Declaring a type

A variable gets its type from the `As` clause of its `Dim` statement:

```syntax
Dim name [As type] [= value]
```

```basic title="Declaring one variable of each basic type"
Dim count As Integer = 3
Dim total As Long = 5000000000
Dim ratio As Single = 0.5
Dim exact As Double = 0.1
Dim label As String = "items"
Dim flag As Boolean = True
Print count
Print total
Print ratio
Print exact
Print label
Print flag
```
```output
 3
 5000000000
 0.5
 0.1
items
True
```

A `Dim` statement may name several variables that share one type. The type after `As` applies to every name in the
list:

```basic title="Several names with one type"
Dim x, y, z As Integer
x = 1: y = 2: z = x + y
Print z
```
```output
 3
```

When a `Dim` has an initializer and no `As` clause, WasBas takes the type from the initializer. A `Dim` with neither an
`As` clause nor an initializer is an error, WB2009. The compiler cannot tell which type the variable should have.

```basic error=WB2009
Dim x
Print x
```

With `Option Explicit Off` a name that is not declared at all becomes a `Double` variable at its first use. The option
is described in [[structure]]. The example below uses it only to show the type that such a name receives.

```basic title="Undeclared names with Option Explicit Off"
Option Explicit Off
x = 7 / 2
y = 5
Print x
Print y
```
```output
 3.5
 5
```

> [!QBASIC]
> QBasic uses suffixes such as `%` and `$` on names to give variables a type. WasBas applies the suffixes `%`, `&`, `!`
> and `#` only to literals, as described below. A variable is given its type with `As`. The string functions also accept a `$` alias,
> such as `Str$`, described in the reference entry [[Str]].

## Literals

A literal is a value that you write directly in the program. Its type comes from its form.

- A whole number without a suffix is an `Integer` if it fits in 32 bits, and a `Long` otherwise.
- A number with a decimal point or an exponent is a `Double`.
- The suffix `%` makes a whole number an `Integer`, and `&` makes it a `Long`.
- The suffix `!` makes a number a `Single`, and `#` makes it a `Double`.
- The exponent may be written with `e` or with `d`, so `1.5e3` and `1.5d3` are the same `Double` value.
- Underscores may separate digits, as in `1_000_000`. An underscore must stand between two digits.

Hexadecimal, octal and binary literals start with `&H`, `&O` and `&B`. Their digits are read as unsigned bits, so
`&HFF` is 255 and `&HFFFFFFFF` is the `Long` value 4294967295, not -1.

```basic title="Literal forms and their types"
Print 2147483647
Print 2147483648
Print 1_000_000
Print &HFF; &O17; &B1010
Print 3.0#
Print 2.5!
Print 1.5e3
```
```output
 2147483647
 2147483648
 1000000
 255 15 10
 3
 2.5
 1500
```

A literal that is too large for its type is an error, WB2113. A literal may use the magnitude one past the largest
value of its type only directly after a minus sign, so `-2147483648` and `-9223372036854775808` are accepted as the
smallest values of their types. Without the minus sign the same magnitude is WB2113.

```basic error=WB2113
Dim i As Integer = 3000000000
Print i
```

## Conversions

WasBas converts values between types in two ways: implicitly, when a value is assigned, passed or used in an operation,
and explicitly, with a conversion function.

### Implicit conversion

A value converts implicitly to a wider type without any message. The order from narrow to wide is `Integer`, `Long`,
`Single`, `Double`. A `Long` may be stored in a `Single` without a message, even though a large `Long` can lose its
lowest digits in that step.

A value converts to a narrower type only in these cases:

- A constant that fits in the narrower type. The compiler checks the value, and a constant that does not fit is WB2113.
- A `Double` or `Single` that is assigned to a whole-number type. The value is rounded to the nearest whole number, with
  halves going to the even neighbour. The compiler warns with WB3101, "rounds to the nearest even integer".
- A `Long` assigned to an `Integer` is an error, WB2105, because the value may lose data. Use `CInt` to say that you
  accept the conversion.

Text and numbers never convert implicitly. Assigning a number to a `String` is WB2104, a type mismatch.

```basic error=WB2105
Dim big As Long = 5
Dim small As Integer = big
Print small
```

### Explicit conversion

The functions `CInt`, `CLng`, `CSng` and `CDbl` convert a value to the named type. `CInt` and `CLng` round to the nearest whole number, with halves going to the even neighbour. A value outside the range
of the target type raises runtime error 6.

```basic title="Explicit conversions with rounding"
Print CInt(2.5)
Print CInt(3.5)
Print CInt(-2.5)
Print CInt(-3.5)
Print CInt(2.4999)
Print CLng(-7.5)
Print CInt(True)
Print CSng(0.1)
Print CDbl(CSng(0.1)) = 0.1
```
```output
 2
 4
-2
-4
 2
-8
-1
 0.1
False
```

`True` converts to -1 and `False` to 0. To turn a number into a Boolean, compare it with a value, for example
`n <> 0`. Comparisons are covered in [[operators]].

The conversion `CInt` raises error 6 for the value 2147483647.5, which is slightly above the largest `Integer`. A value of
2147483647.25 is still valid and gives 2147483647.

```basic runtime-error=6
Dim d As Double = 2147483647.5
Print CInt(d)
```

### Text and numbers

The functions `Str` and `Val` convert between numbers and text. `Str` returns the text of a number without a leading
space, and `Val` reads the number at the start of a string, returning 0 when there is none. The `&` operator also turns
a number into text, without a leading space, so `"Wasm" & 42` is `Wasm42`.

## Printing numbers

`Print` formats values in a fixed way, which is worth knowing before you compare printed output with expected output.

- A non-negative number is printed with one leading space, which takes the place of the sign. A negative number has a
  minus sign and no space.
- A `String` and a `Boolean` are printed without a leading space.
- A `Double` or `Single` uses ordinary decimal notation while its decimal exponent is from -5 to 15. Outside that range it
  uses E-notation, such as `1E+16` or `1E-6`.
- `Single` values print the shortest text that identifies the stored value, so `0.1` as a `Single` prints as `0.1`.

```basic title="Where Print changes to E-notation"
Print 1e15
Print 1e16
Print 0.00001
Print 0.000001
Print -2.5e20
```
```output
 1000000000000000
 1E+16
 0.00001
 1E-6
-2.5E+20
```

## Single and Double precision

A `Single` keeps about seven significant digits, and a `Double` keeps about fifteen. The same sum gives different results
in the two types. The example below adds the decimal fractions 0.1 and 0.2 in both precisions.

```basic title="Single and Double side by side"
Dim a As Single = 0.1
Dim b As Single = 0.2
Print a + b
Print 0.1 + 0.2
Print CSng(16777217)
```
```output
 0.3
 0.30000000000000004
 16777216
```

The sum of two `Single` values is a `Single`, and it prints as `0.3`. The sum of two literals is a `Double`, and it shows
the rounding error of binary arithmetic. The value 16777217 cannot be stored exactly in a `Single`, so it becomes
16777216. Use `Double` for money-like sums and for counts that may grow beyond a few million.

## Overflow

Integer and Long arithmetic wraps around silently when the result leaves the range of the type. The default is
`Option Checked Off`, which gives the wrapped value without any message.

```basic title="Wrapping with Option Checked Off"
Option Checked Off
Dim a As Integer = 2147483647
a += 1
Print a
Dim big As Long = 9223372036854775807
Print big + 1
```
```output
-2147483648
-9223372036854775808
```

With `Option Checked On` the same overflow stops the program with runtime error 6, "Overflow". The error is raised at the
operation that overflowed, so no later statement runs.

```basic runtime-error=6
Option Checked On
Dim a As Integer = 2147483647
a += 1
Print a
```

A constant expression that overflows is found at compile time and reported as WB2113. Division by zero at run time raises
error 11, and a string longer than 16777216 code units raises error 7, "Out of memory".

## Strings

A `String` holds text as a sequence of UTF-16 code units. The function `Len` returns the number of code units, which is
the number of characters for ordinary text. Strings are compared by code unit, so `"abc" < "abd"` is `True`, and text
joins with `&`.

```basic title="Length, joining and comparison"
Dim s As String = "Wasm"
Print Len(s)
Print s & 42
Print "abc" < "abd"
Print Len("")
```
```output
 4
Wasm42
True
 0
```

## Common mistakes

The most frequent type errors are a mismatch between a value and the variable it is stored in, and a literal that is
too large for its type.

```basic error=WB2104
Dim label As String = 5
Print label
```

```basic error=WB2006
Dim b As Decimall = 1
Print b
```

```basic runtime-error=6
Option Checked On
Dim total As Integer = 2000000000
total = total + total
Print total
```

## Summary

- `Integer` and `Long` are signed. `UInteger` and `ULong` hold nonnegative integers. `Single` and `Double` use
  binary floating point. Use `Decimal` for base-ten values.
- `Char` holds one Unicode scalar, `String` holds text and `Date` holds a calendar day. Write `Integer?` for an
  optional integer or `(Integer, String)` for a pair.
- `Dim` gives a variable its type with `As`, or takes it from the initializer. Without either, the declaration is WB2009.
- A whole number is an `Integer` when it fits in 32 bits, and a `Long` otherwise. A decimal point or an exponent makes a
  `Double`. The suffixes `%`, `&`, `!` and `#` set the type of a literal.
- Widening conversions are implicit. Narrowing a non-constant `Long` to `Integer` is an error, and rounding a fraction to a
  whole number warns.
- `CInt`, `CLng`, `CSng` and `CDbl` convert explicitly. `CInt` rounds half to even.
- `Integer` and `Long` wrap on overflow unless `Option Checked On` is set, and then they raise error 6.
- `Print` puts a leading space before a non-negative number, and `Double` values use E-notation outside a fixed range.

## Exercises

1. Declare a `Long` variable with the value 4000000000 and print it. Then print the same value doubled.
2. Print the result of `CInt(-0.5)`, `CInt(0.5)` and `CInt(1.5)`, and explain the three results.
3. Find the error in `Dim i As Integer = 2147483648` and write a corrected declaration that keeps the same value.
4. Write a program that prints the length of the string `"Hello"` and joins it with the number 2, without a space.
5. Write a program with `Option Checked On` that overflows a `Long` and stops with error 6.

## Solutions

### Exercise 1

```basic title="A large Long"
Dim n As Long = 4000000000
Print n
Print n * 2
```
```output
 4000000000
 8000000000
```

### Exercise 2

```basic title="Rounding halves to even"
Print CInt(-0.5)
Print CInt(0.5)
Print CInt(1.5)
```
```output
 0
 0
 2
```

Halves go to the even neighbour, so 0.5 and -0.5 both round to 0, and 1.5 rounds to 2.

### Exercise 3

The literal 2147483648 is one more than the largest `Integer`, so it is WB2113. Declaring the variable as `Long` keeps the
value.

```basic title="The corrected declaration"
Dim i As Long = 2147483648
Print i
```
```output
 2147483648
```

### Exercise 4

```basic title="Length and join"
Dim word As String = "Hello"
Print Len(word)
Print word & 2
```
```output
 5
Hello2
```

### Exercise 5

```basic runtime-error=6
Option Checked On
Dim big As Long = 9223372036854775807
big += 1
Print big
```
