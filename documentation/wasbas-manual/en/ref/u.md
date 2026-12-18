---
id: reference-u
title: UBound to UShort
summary: Work with arrays, strings, URL components, loops and unsigned integers.
---

Use [[UrlEncode]] on individual parameter names and values. Keep separators such as `?`, `&` and `=` outside the encoded components.

## UBound {#ref-ubound}

{{signatures UBound}}

Returns the highest index of one dimension of the array *a*. An array of one dimension has one bound. An array of
two or more dimensions has one bound for each dimension, and *dimension* chooses which one to read.

#### Parameters
- *a()* — the array, written with its empty parentheses. It can have any number of dimensions.
- *dimension* — the dimension to read, where 1 is the first. The default is 1.

#### Returns
An `Integer`.

#### Errors
- Runtime error [[rt9]] (Subscript out of range) when *dimension* is less than 1 or greater than the number of dimensions
  of *a*.

#### Remarks
- A dynamic array that has not been allocated has the upper bound -1. That is why `UBound` of a new `Dim names() As String`
  is -1, until a `ReDim` gives the array its size.
- `Dim a(4) As Integer` has the indexes 0 to 4, so `UBound(a)` is 4. With a bound such as `Dim b(1 To 3)`, the lower
  bound is 1 and `UBound(b)` is 3.
- [[LBound]] returns the lower bound of the same dimension.
- The number of elements of a one-dimensional array is `UBound(a) - LBound(a) + 1`.
- The usual loop over every element runs from `LBound(a)` to `UBound(a)`, so that it works with any bounds. The chapter
  [[arrays]] describes arrays and their bounds.

#### Example
```basic
' UBound and LBound of a two-dimensional array, and of an array that is not sized yet
Dim grid(1 To 3, 0 To 4) As Integer
Print "rows: " & LBound(grid) & " to " & UBound(grid)
Print "columns: " & LBound(grid, 2) & " to " & UBound(grid, 2)

Dim names() As String
Print "empty: " & UBound(names)
ReDim names(1 To 5)
Print "after ReDim: " & UBound(names)
```
```output
rows: 1 to 3
columns: 0 to 4
empty: -1
after ReDim: 5
```

```basic runtime-error=9
' A one-dimensional array has no second dimension, so the second UBound stops the program
Dim a(4) As Integer
Dim d As Integer = 2
Print "first: " & UBound(a)
Print "second: " & UBound(a, d)
```
```output
first: 4
```

#### See also
[[LBound]] · [[ReDim]] · [[Dim]] · [[arrays]]

## UCase {#ref-ucase}

{{signatures UCase}}

Returns *s* with its letters changed to capitals. The letters that change are the ASCII letters and the Latin-1 letters,
such as the letter ü, which becomes Ü.

#### Parameters
- *s* — the string to convert.

#### Returns
A `String`. The result is a new string, and *s* keeps its value.

#### Errors
None.

#### Remarks
- `UCase$` is an alias of `UCase`, with the same result.
- Characters that are not letters, such as digits, spaces and punctuation, stay as they are.
- Letters outside the ASCII and Latin-1 ranges, such as Greek or Cyrillic letters, stay unchanged.
- [[LCase]] is the opposite function. It changes the letters to small letters.
- String comparison is case-sensitive, so `"Yes" = "yes"` is `False`. To compare two strings without regard to their case,
  change both with `UCase` first.

#### Example
```basic
' UCase makes letters capital; compare text with UCase on both sides
Dim word As String = "WasBas"
Print UCase(word)
Print UCase$("hello, world 2")
Print "Yes = yes: " & ("Yes" = "yes")
Print "same after UCase: " & (UCase("yes") = UCase("Yes"))
Print "müde becomes " & UCase("müde")
```
```output
WASBAS
HELLO, WORLD 2
Yes = yes: False
same after UCase: True
müde becomes MÜDE
```

#### See also
[[LCase]] · [[Len]] · [[Trim]] · [[strings]]

## Until {#ref-until}

*Keyword*

```syntax
Do Until *condition*
    *statements*
Loop

Do
    *statements*
Loop Until *condition*
```

A secondary keyword of [[Do]]. It stands after `Do` or after `Loop`, and it says that the loop repeats until the
*condition* becomes true. A `Do Until` loop therefore runs while the condition is still false.

#### Remarks
- With `Until` after `Do`, the condition is tested before each pass, and the body may run zero times.
- With `Until` after `Loop`, the condition is tested after each pass, and the body runs at least once.
- A loop has one condition. Writing a condition after both `Do` and `Loop` is compile error [[WB1016]].
- `Do Until` is the same loop as `Do While Not`. Choose the form that reads more naturally, as the chapter [[loops]]
  explains.
- `While` and `Until` are the two words of the `Do` loop. `Until` is not used with `While … Wend`.

#### Example
```basic
' Do Until repeats while the condition is still false
Dim tries As Integer
Do Until tries = 3
    tries += 1
    Print "try " & tries
Loop
Print "stopped after " & tries & " tries"
```
```output
try 1
try 2
try 3
stopped after 3 tries
```

#### See also
[[Do]] · [[Loop]] · [[While]] · [[loops]]

## UrlDecode {#ref-urldecode}

{{signatures UrlDecode}}

Decodes one percent-encoded UTF-8 component. A plus stays a plus.

#### Parameters
- *value* — plain text.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Encode individual components only. Percent encoding is independent of network permission.

#### Example
```basic
Print UrlDecode("a%2Fb")
```
```output
a/b
```

#### See also
[[UrlEncode]] · [[HttpGet]]

## UrlEncode {#ref-urlencode}

{{signatures UrlEncode}}

Percent-encodes one UTF-8 URL component.

#### Parameters
- *value* — plain text.

#### Returns
A String.

#### Errors
Invalid input or a missing selection returns an empty string.

#### Remarks
Encode individual components only. Percent encoding is independent of network permission.

#### Example
```basic
Print UrlEncode("a/b c")
```
```output
a%2Fb%20c
```

#### See also
[[UrlDecode]] · [[HttpGet]]

## UseCores {#ref-usecores}

*Statement*

```syntax
UseCores *n*
```

Sets how many cores a `Parallel For` loop may use. The value is kept between 1 and [[CpuCount]]. The default is
[[CpuCount]]. `UseCores` is a prelude procedure, so a program calls it without an `Import`.

#### Parameters
- *n* — the number of cores, an `Integer`. A value below 1 becomes 1, and a value above [[CpuCount]] becomes [[CpuCount]].

#### Returns
Nothing.

#### Errors
None.

#### Remarks
- `UseCores` changes the speed of a `Parallel For` loop, not its result. Chapter [[threads]] explains why.
- With one core, `Parallel For` runs its chunks one after another on the main program. The chunks still work on copies, so the result is the same as on many cores.

#### Example
```basic
Dim total As Long
Dim i As Integer
UseCores 1
Parallel For i = 1 To 100
    total += i
Next
Print "one core " & total
```
```output
one core 5050
```

#### See also
[[CpuCount]] · [[threads]]

## UShort {#ref-ushort}

*Type*

```syntax
Dim *name* As UShort [= *value*]
```

A 16-bit whole number without a sign. Its values run from 0 to 65535. A new `UShort` variable starts as 0.

#### Remarks
- Arithmetic on two `UShort` values gives a `UShort` and wraps around at the limits: 0 - 1 is 65535. With
  `Option Checked On`, an overflow raises runtime error [[rt6]] instead.
- A `UShort` and a [[Short]] give an `Integer`, the narrowest type that holds both ranges.
- Convert a wider value with [[CUShort]]. [[Byte]] describes the rules that all small whole-number types share.

#### Example
```basic
' UShort runs from 0 to 65535 and wraps around below 0
Dim u As UShort = 0
Print u - CUShort(1)
```
```output
 65535
```

#### See also
[[CUShort]] · [[Short]] · [[Byte]] · [[types]]
