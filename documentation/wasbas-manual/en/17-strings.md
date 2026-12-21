---
id: strings
title: Working with text
summary: Measure, cut, search and change text, convert numbers to text and back, and work with character codes.
---

Use `$"fps {fps:F2}"` to insert a formatted value in a string. The format after `:` is passed to `Format`. Use `{{` and `}}` for literal braces.

Most programs handle text: names, messages, file names, the words a player types. A *string* is a piece of text, and
WasBas stores one as a row of characters. This chapter shows every string function that WasBas has. Each one gets an
example, and the last sections explain how numbers become text, how `Print` shows them, and how characters map to
codes.

## The string functions at a glance

The table lists the functions of this chapter. Each name links to its entry in the reference, and the entry lists the
parameters and the errors. The names with a `$` at the end, such as `Mid$`, are aliases: they do the same as the plain
name, and this book uses the plain names.

| Function | Gives back | What it does |
|---|---|---|
| [[Len]] | `Integer` | the number of characters in a string |
| [[UCase]] and [[LCase]] | `String` | the same text in capitals or in small letters |
| [[Trim]], [[LTrim]] and [[RTrim]] | `String` | the text without spaces at the ends |
| [[Left]], [[Right]] and [[Mid]] | `String` | a part of the text, counted from the start, the end or a position |
| [[InStr]] | `Integer` | the position of one text inside another, or 0 |
| [[Replace]] | `String` | the text with every match of one part replaced |
| [[String]] | `String` | a text made of one character repeated |
| [[Space]] | `String` | a text made of spaces |
| [[Split]] | `String()` | text separated into parts |
| [[Join]] | `String` | a String array joined with a separator |
| [[Format]] | `String` | a number formatted with an invariant format |
| [[Str]] | `String` | a number or a Boolean value as text |
| [[Val]] | `Double` | the number at the start of a text |
| [[Chr]] | `String` | the one-character text of a code |
| [[Asc]] | `Integer` | the code of the first character of a text |

A *character* in WasBas is a *code unit* of the UTF-16 encoding. Most characters take one code unit. A character
outside the first 65,536 takes two, as the example in the section on codes shows. So [[Len]] counts code units, which
is what you see for ordinary text.

## Measuring and changing case

[[Len]] returns the length of a string, and [[UCase]] and [[LCase]] change its letters to capitals or small letters.
This program measures a name, cleans it up and prints it in both cases:

```basic title="Measuring and changing a name"
' Measure a name, change its case and clean up its spaces
Dim name As String = "  ada LOVELACE  "
Print "length: " & Len(name)
Print "trimmed: [" & Trim(name) & "]"
Print "upper: " & UCase(Trim(name))
Print "lower: " & LCase(Trim(name))
```
```output
length: 16
trimmed: [ada LOVELACE]
upper: ADA LOVELACE
lower: ada lovelace
```

The name has 16 characters, two spaces at each end included. The `&` operator joins the pieces of each line. A number
joined with `&` prints without a leading space, as the section on numbers explains.

`UCase` and `LCase` change only the letters of the ASCII range and of Latin-1, the letters with accents that European
languages use. Letters outside these ranges stay as they are:

```basic title="Case of accented letters"
' Latin-1 letters change case; the German sharp s and other scripts stay as they are
Print UCase("straße")
Print LCase("ÄÖÜ")
```
```output
STRAßE
äöü
```

The sharp s, `ß`, has no capital of its own in this function, so it stays as it is.

## Removing spaces

[[Trim]] removes the spaces at both ends of a string, [[LTrim]] only at the start and [[RTrim]] only at the end. Only
the space character counts. A tab is not a space, so it stays:

```basic title="Removing spaces from both ends"
' Trim, LTrim and RTrim remove spaces, and only spaces
Dim padded As String = "   WasBas   "
Print "[" & Trim(padded) & "]"
Print "[" & LTrim(padded) & "]"
Print "[" & RTrim(padded) & "]"
Print "tab kept: " & Len(Trim(TAB & "x "))
```
```output
[WasBas]
[WasBas   ]
[   WasBas]
tab kept: 2
```

The tab in the last line stays, because [[Trim]] removes only the trailing space. The text is then a tab and an `x`,
two characters long.

## Cutting out parts of a text

[[Left]] returns the first characters of a string, [[Right]] the last ones, and [[Mid]] a part that starts at a
position you choose. [[Mid]] takes the position first, counted from 1, and an optional number of characters. Without
that number, [[Mid]] returns everything from the position to the end.

This program splits a file name at its dot:

```basic title="Splitting a file name"
' Split a file name into its base name and its extension
Dim file As String = "report2026.txt"
Dim dot As Integer = InStr(file, ".")
Print "base: " & Left(file, dot - 1)
Print "extension: " & Mid(file, dot + 1)
Print "last 3: " & Right(file, 3)
Print "middle: " & Mid(file, 7, 4)
```
```output
base: report2026
extension: txt
last 3: txt
middle: 2026
```

[[InStr]] finds the dot, at position 11. `Left(file, dot - 1)` takes the ten characters before it, and
`Mid(file, dot + 1)` everything after it.

Asking for more characters than the text has is not an error. [[Left]] and [[Right]] return the whole text when the
count is larger than its length, and [[Mid]] returns an empty text when the position lies past the end. A count below
zero is an error, as the last section of this chapter shows.

## Finding text

[[InStr]] returns the position of one text inside another, counted from 1. It returns 0 when the text is not there.
With a start position, [[InStr]] takes three arguments in the order *start*, *text* and *find*, and the search begins at
*start*. Without a start position it takes *text* and *find*:

```basic title="Finding every match"
' Search "banana" for "an" again and again, starting after each match
Dim text As String = "banana"
Dim position As Integer = 1
Dim found As Integer
Do
    found = InStr(position, text, "an")
    If found = 0 Then Exit Do
    Print "match at " & found
    position = found + 1
Loop
```
```output
match at 2
match at 4
```

The first search starts at position 1 and finds "an" at position 2. The next search starts at position 3, which is
after the first match. It finds the second match at position 4, and the third search finds nothing, so the loop ends.

> [!NOTE]
> [[InStr]] returns 0 when the searched text is empty, even when the text to find is empty too. For an empty text to
> find, it returns the start position when that position lies inside the text, as in `InStr(2, "banana", "")`, which
> gives 2.

## Replacing text

[[Replace]] returns a copy of a text in which every match of one part is replaced by another part. The search is case
sensitive, it runs from left to right, and each match is used only once:

```basic title="Replacing text"
' Replace is case sensitive, works from left to right and never reuses a match
Print Replace("a-b-c", "-", " / ")
Print Replace("Bob and bob", "bob", "Ann")
Print Replace("aaaa", "aa", "b")
Print "[" & Replace("abc", "", "x") & "]"
```
```output
a / b / c
Bob and Ann
bb
[abc]
```

In the third line the two pairs of "a" each form one match, so the result has two "b". The last line shows a rule that
is easy to forget: an empty text to find changes nothing, and the result is the original text.

## Repeating characters and spaces

[[String]] returns a text made of one character repeated, and [[Space]] returns a text made of spaces. [[String]]
takes the count first and then either a code or a text. From a text it uses the first character:

```basic title="A box around a title"
' Draw a title inside a frame made of repeated characters
Dim title As String = "WasBas"
Dim edge As String = String(Len(title) + 4, "*")
Print edge
Print "* " & title & " *"
Print edge
```
```output
**********
* WasBas *
**********
```

The frame is four characters wider than the title, so `Len(title) + 4` gives the width of the edge. The count of
[[String]] and [[Space]] may be 0, which gives an empty text.

## Numbers as text

[[Str]] converts a number or a Boolean value into text, and [[Val]] goes the other way. [[Val]] reads a number from
the start of a text and ignores everything after it. The example shows both:

```basic title="Numbers as text"
' Str turns numbers and Boolean values into text; Val reads a number from the start of text
Dim count As Integer = 42
Dim text As String = Str(count) & " items"
Print text
Print "twice: " & Str(count * 2)
Print "flag: " & Str(3 > 2)
Print Val("3.5 kg")
Print Val("  17 apples") + 1
Print Val("apples")
```
```output
42 items
twice: 84
flag: True
 3.5
 18
 0
```

[[Str]] and `&` both give text without a leading space, so `"twice: " & Str(count * 2)` has no gap after the colon.
The last three lines are numbers, and `Print` writes a space in front of every non-negative number. That is why they
begin with a space.

[[Val]] stops at the first character that cannot be part of a number, and it returns 0 when the text starts with no
number at all. It accepts leading spaces and tabs, an optional sign, the digits, one decimal point and an exponent
that starts with `E`, `e`, `D` or `d`. Some further rules:

- A hexadecimal number starts with `&H`, an octal number with `&O` and a binary number with `&B`. `Val("&HFF")` is
  255, and the prefix letters may be upper or lower case.
- A sign in front of the prefix is not part of the number: `Val("-&HFF")` gives 0.
- A number with an exponent far beyond the range of `Double` gives `Inf`.
- Underscores end the number: `Val("1_000")` gives 1.

```basic title="Val reads hexadecimal, octal and binary"
' Val accepts the &H, &O and &B prefixes
Print Val("&HFF")
Print Val("&O17")
Print Val("&B101")
Print Val("&H1G")
```
```output
 255
 15
 5
 1
```

## How numbers print

`Print` and `&` do not show numbers in the same way. `Print` writes a space in front of every number that is not
negative, so that the numbers of a list stay apart. `&` and [[Str]] write the number as it is. The example puts the two
side by side:

```basic title="Print adds a space, Str does not"
' Print adds a space in front of a positive number; Str and & do not
Dim n As Integer = 7
Print n
Print "[" & Str(n) & "]"
Print "[" & n & "]"
Print n; "apples"
Print -n
```
```output
 7
[7]
[7]
 7apples
-7
```

The rules for the other number types are the same. Integers and `Long` values print as plain digits with a minus
sign where needed. `Double` and `Single` values print in one of two forms, and the rules are these:

- The number gets as many digits as it needs to read back as the same value, and no more. A `Double` may show up to
  17 digits, and a `Single` up to 9.
- A `Double` uses the usual decimal form for values from 0.00001 up to, but not including, 10000000000000000 (1E+16).
  A `Single` uses it for values from 0.00001 up to, but not including, 100000000 (1E+8).
- Outside those limits the number uses the exponent form. It has one digit before the point, the other digits after
  it, then `E`, a sign that is always shown, and the exponent without leading zeros, as in `1E-6` or `-2.5E+20`.
- Zero prints as 0, negative zero too. The special values print as `NaN`, `Inf` and `-Inf`.
- A `Boolean` prints as `True` or `False` without a leading space.

The next example shows the forms with a `Double` value on each line:

```basic title="How numbers print"
' Print writes each number in the form WasBas chooses for its size
Dim part As Single = 0.1
Print 2.5
Print 100.0
Print 1234.5
Print 7 / 2
Print 1 / 3
Print 1e15
Print 1e16
Print 0.00001
Print 0.000001
Print part
Print -0.75
```
```output
 2.5
 100
 1234.5
 3.5
 0.3333333333333333
 1000000000000000
 1E+16
 0.00001
 1E-6
 0.1
-0.75
```

The value of `1 / 3` has no exact decimal form. The shortest text that reads back as the same `Double` has 16 digits after
the point, so that is what `Print` shows.

The two floating-point types have different precision. A `Single` keeps fewer digits, and its results often print
shorter:

```basic title="Single and Double precision"
' A Single holds fewer digits than a Double, so its results print shorter
Dim one As Single = 1
Dim three As Single = 3
Dim a As Single = 0.1
Dim b As Single = 0.2
Print one / three
Print a + b
Print 0.1 + 0.2
```
```output
 0.33333334
 0.3
 0.30000000000000004
```

The `Single` values print with the fewest digits that give the same `Single` back, which is why `a + b` shows 0.3.
The `Double` in the last line keeps its full precision.

## Padding numbers in columns

WasBas has no format function. To line up numbers, convert each one with [[Str]], measure the text with [[Len]] and
put the right number of spaces in front with [[Space]]:

```basic title="Right-aligning a column"
' Right-align three numbers in a column six characters wide
Dim values(2) As Integer
values(0) = 1
values(1) = 334
values(2) = 1000
Dim i As Integer
Dim text As String
For i = 0 To 2
    text = Str(values(i))
    Print Space(6 - Len(text)) & text
Next
```
```output
     1
   334
  1000
```

The number of spaces is the width of the column minus the length of the text. Because the column is six characters
wide, the number 1000 gets two spaces in front of it.

## Characters and codes

Every character has a code, and [[Asc]] and [[Chr]] convert in both directions. [[Asc]] returns the code of the first
character of a text, and [[Chr]] returns the one-character text for a code from 0 to 65535. The constants [[CRLF]],
[[LF]], [[TAB]] and [[QUOTE]] give the characters that you need most often:

| Constant | Text | Code | Use |
|---|---|---|---|
| [[CRLF]] | carriage return and line feed | 13 and 10 | a line break for files and text fields that expect Windows line ends |
| [[LF]] | line feed | 10 | a line break in a text |
| [[TAB]] | tab | 9 | a separator between fields, such as the columns of a text that another program reads |
| [[QUOTE]] | double quote | 34 | a quote inside a text, because a quote in the text ends it |

```basic title="Characters and codes"
' Asc gives the code of a character, Chr gives the character of a code
Print Asc("A")
Print Chr(97)
Print "He said " & QUOTE & "hi" & QUOTE
Print Asc(TAB); Asc(LF); Len(CRLF)
```
```output
 65
a
He said "hi"
 9 10 2
```

The code of `"A"` is 65, and `Chr(97)` gives the small letter `a`. The last line shows the codes of the three special
characters. [[CRLF]] has two characters, so its [[Len]] is 2.

A character outside the first 65,536 codes takes two code units. That pair of codes is called a *surrogate pair*. You
can build such a character from its two halves with [[Chr]], and [[Len]] counts both:

```basic title="A character outside the first 65 536"
' One emoji takes two code units, and Len counts both
Dim smile As String = Chr(55357) & Chr(56832)
Print smile
Print "length: " & Len(smile)
```
```output
😀
length: 2
```

To break a text into lines, join the pieces with [[LF]]. This works in the console and in files:

```basic title="Two lines from one Print"
' LF starts a new line inside the text
Print "first" & LF & "second"
```
```output
first
second
```

> [!TIP]
> Use [[CRLF]] when a file or another program expects Windows line ends, and [[LF]] everywhere else. Most text in a
> WasBas program needs no line ends at all, because `Print` already starts a new line.

## Common mistakes

Three mistakes account for most text errors: passing a number where text is expected, asking for a negative count and
trusting [[Val]] to report bad input. The first one is a compile error, because [[Len]] accepts text only:

```basic error=WB2011 title="Len of a number"
' Mistake: Len measures text, and a number is not text
Dim total As Integer = 12345
Print Len(total)
```

The fix is to convert the number first. [[Str]] turns it into text, and then [[Len]] can measure it:

```basic title="Measuring the digits"
' Str turns the number into text, and Len counts its characters
Dim total As Integer = 12345
Print "digits: " & Len(Str(total))
```
```output
digits: 5
```

The second mistake is a count below zero. [[Left]], [[Right]], [[Mid]] with a length, [[Space]] and [[String]] stop the
program with runtime error 5, "Illegal function call". The same error comes from [[Mid]] with a start below 1, from
[[Asc]] of an empty text, from [[Chr]] with a code outside the range 0 to 65535. The program prints what it has printed up to that point:

```basic runtime-error=5 title="A negative count"
' Mistake: Left needs a count of 0 or more
Dim n As Integer = 2
Print Left("WasBas", n)
n = n - 5
Print Left("WasBas", n)
```
```output
Wa
```

The first call works and prints `Wa`. The second call has the count -3, and the program stops at that line. The error
is listed as [[rt5]] in the runtime error appendix.

The third mistake is quieter. [[Val]] never reports an error, so a text that is not a number gives 0 without a warning:

```basic title="Val does not complain"
' Val returns 0 for text that holds no number, and it gives no warning
Print Val("abc")
Print Val("12abc")
```
```output
 0
 12
```

If the input has to be a number, check it before you trust the result, for example by comparing the text with
[[Str]] of the number you get back.

## Summary

- [[Len]] counts the code units of a string. [[UCase]] and [[LCase]] change the case of ASCII and Latin-1 letters only.
- [[Trim]], [[LTrim]] and [[RTrim]] remove spaces only, never tabs.
- [[Left]], [[Right]] and [[Mid]] cut out parts. A count below zero is error 5.
- [[InStr]] finds a text and returns its position, or 0. [[Replace]] replaces every match from left to right.
- [[String]] repeats a character and [[Space]] makes spaces.
- [[Str]] converts a number or a Boolean value to text without a leading space. [[Val]] reads the number at the start of
  a text and returns 0 when there is none.
- `Print` writes a space in front of a non-negative number. `&` and [[Str]] do not.
- [[Asc]] and [[Chr]] convert between characters and codes. [[CRLF]], [[LF]], [[TAB]] and [[QUOTE]] are constants.

The reference entries [[Len]], [[Mid]], [[InStr]] and [[Str]] list every parameter and error of these functions.

## Exercises

1. Print the text `wasbas` in capitals on one line, and its length on the next line, as `length: 6`.
2. A line of settings has the form `key=value`, such as `speed=120`. Store the setting in a `String`, then print the key and
   the value on two lines. Use [[InStr]], [[Left]] and [[Mid]].
3. Count how many times the letter `a` appears in `banana`. Use a loop with [[InStr]], as in the section on finding
   text, and print `a appears 3 times`.
4. Print a frame around the word `Hi`: a line of stars, a line with the word between two stars and a line of stars.
   Make the frame with [[String]] and the width with [[Len]].
5. The text `2026` holds a year. Use [[Val]] to read it, add 1 and print `next year: 2027`.

## Solutions

### Exercise 1

[[UCase]] changes the letters, and [[Len]] counts them:

```basic title="Solution 1: capitals and length"
' Capitals of a word, and its length
Dim word As String = "wasbas"
Print UCase(word)
Print "length: " & Len(word)
```
```output
WASBAS
length: 6
```

### Exercise 2

The position of the equal sign splits the setting. The key ends one character before it, and the value starts one
character after it:

```basic title="Solution 2: key and value"
' Split a setting at its equal sign
Dim setting As String = "speed=120"
Dim equals As Integer = InStr(setting, "=")
Print "key: " & Left(setting, equals - 1)
Print "value: " & Mid(setting, equals + 1)
```
```output
key: speed
value: 120
```

### Exercise 3

Each match moves the search start one position past the match. Counting the matches gives the answer:

```basic title="Solution 3: counting letters"
' Count the letter a in banana by searching again after each match
Dim text As String = "banana"
Dim position As Integer = 1
Dim found As Integer
Dim count As Integer
Do
    found = InStr(position, text, "a")
    If found = 0 Then Exit Do
    count += 1
    position = found + 1
Loop
Print "a appears " & count & " times"
```
```output
a appears 3 times
```

### Exercise 4

The edge is the width of the word plus four characters, so the middle line has two spaces and two stars around the
word:

```basic title="Solution 4: a frame around Hi"
' A frame around one word
Dim word As String = "Hi"
Dim edge As String = String(Len(word) + 4, "*")
Print edge
Print "* " & word & " *"
Print edge
```
```output
******
* Hi *
******
```

### Exercise 5

[[Val]] reads the text as a number, so the addition works on numbers. The `&` operator then joins the result to the
label:

```basic title="Solution 5: next year"
' Read a year from text and print the next one
Dim text As String = "2026"
Print "next year: " & (Val(text) + 1)
```
```output
next year: 2027
```

## Splitting, joining and formatting

`Split(s, separator)` returns a String array. Adjacent separators and a trailing separator produce empty fields. An empty separator splits the text into UTF-16 code units. `Join(parts, separator)` inserts the separator between the elements of a String array. An empty array joins to an empty string.

`Format(value, format)` formats numbers without using the system locale. Use `F2` for two decimal places, `D4` for an integer padded to four digits, or `X` for hexadecimal integers. The formats `E` and `G` also accept a precision. An unrecognized format returns an empty string.
