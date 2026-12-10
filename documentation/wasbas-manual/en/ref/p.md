---
id: reference-p
title: PlaySound to PSet
summary: The entries from PlaySound to PSet, covering sound, array resizing, the Print statement, class properties and the pixel command.
---

This part of the reference covers the entries whose names run from PlaySound to PSet. `Print` has the most rules, so its
entry lists the separators, the print zones and the number formats in full. `Preserve` is the option of `ReDim` that keeps
values, and `Property` declares a member that reads and writes like a field.

## PlaySound {#ref-playsound}

{{signatures PlaySound}}

Plays a sound that was loaded with `LoadSound`. The optional arguments set its volume, its pan and its pitch.

#### Parameters
- *snd* — the sound handle, an `Integer`, as returned by `LoadSound`.
- *volume* — optional, a `Double`. The volume runs from 0 to 4, and the default is 1. A value outside the range is clamped to
  it.
- *pan* — optional, a `Double`. The pan runs from -1 (left) to 1 (right), and the default is 0. A value outside the range
  is clamped.
- *pitch* — optional, a `Double`. The pitch runs from 0.25 to 4, and the default is 1. A value outside the range is clamped.

#### Errors
- Runtime error 5 (Illegal function call) when *snd* is not a live sound handle, for example when it is 0, when the sound
  was freed with `FreeSound`, or when the sound was never loaded.

#### Remarks
- `PlaySound` starts the sound and returns at once. Several sounds can play together, each with its own settings.
- `StopSound` stops every voice of a sound, and `FreeSound` stops it and makes its handle invalid. A freed handle raises
  runtime error 5 when it is used again.
- The audio is described at [[sound]].

#### Example
```basic runtime-error=5
' A handle that was never loaded is not a live sound
Dim snd As Integer = 0
PlaySound snd
```

#### See also
[[LoadSound]] · [[StopSound]] · [[FreeSound]] · [[sound]] · [[runtime-errors]]

## Preserve {#ref-preserve}

*Keyword*

```syntax
ReDim Preserve *name*(*bounds*)
```

The `Preserve` option of `ReDim` changes the size of a dynamic array and keeps the values that still have an index in
the new size.

#### Parameters
- *name* — the dynamic array to resize. Its bounds are given as in a `ReDim` without `Preserve`, as in `ReDim Preserve a(1 To 5)`.

#### Remarks
- Each element whose index lies in both the old and the new bounds keeps its value. The check is made for every dimension,
  so a two-dimensional array keeps the elements that are inside the new size on both axes.
- Elements that are outside the new bounds are dropped. Elements that are new are set to the default value of the type,
  which is 0 for a number and an empty string for a `String`.
- The lower bound can change. The values are matched by index, so after `ReDim Preserve a(2 To 4)` the old element 2 is
  still element 2.
- A `ReDim` without `Preserve` gives the array new bounds and new values.
- The examples use a dynamic array, which is declared without bounds, as in `Dim a() As Integer`.
- [[erase]] empties a dynamic array, and [[arrays]] describes the array forms.

#### Example
```basic
' Preserve keeps the values that have an index in the new bounds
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
```
```output
 10 20 30 0 0
 20 30 0
```

```basic
' A two-dimensional array keeps its elements by index on both axes
Dim m(,) As Integer
Dim r As Integer, c As Integer
ReDim m(1, 1)
For r = 0 To 1
    For c = 0 To 1
        m(r, c) = (r + 1) * 10 + c + 1
    Next
Next
ReDim Preserve m(2, 2)
For r = 0 To 2
    For c = 0 To 2
        Print m(r, c);
    Next
    Print
Next
```
```output
 11 12 0
 21 22 0
 0 0 0
```

#### See also
[[ReDim]] · [[Erase]] · [[UBound]] · [[arrays]]

## Print {#ref-print}

*Statement*

```syntax
Print [*item*][*separator* *item*]... [;|,]
? [*item*]...
Print Using *format*; *item* [; *item*]... [;]
```

Writes its items to the console, one after another. A `;` between items joins them with no space. A `,` moves to the next
print zone. A line ends with a newline, unless the statement ends with `;` or `,`. `?` is an alias of `Print`.

#### Parameters
- *item* — any expression of a type that can be written as text: a `String`, a number or a `Boolean`. A value of another
  type, such as a class object, is compile error WB2101.
- *separator* — `;` or `,`, as described under Remarks.

#### Remarks
- **Items with `;`** are written one after another, with nothing added between them. A number that is not negative has a
  leading space, so `Print 1; 2; 3` shows ` 1 2 3`, and `Print -1; -2; -3` shows `-1-2-3`.
- **Items with `,`** move the cursor to the next print zone. The zones are 14 columns wide and start at columns 1, 15, 29,
  43, 57, 71, and so on. The text of the item is written from the start of the zone, and the rest of the zone is spaces.
- **A zone past the end of the screen** starts a new line. The screen is 80 columns wide, so a comma after the zone at
  column 71 goes to a new line, because the next zone at column 85 is past the edge.
- **A trailing `;` or `,`** keeps the cursor on the same line, so the next `Print` continues it. A trailing `,` pads the
  line to the next zone, and an empty item between two commas pads one more zone.
- **A `Print` with no items** writes only the newline. `Print` with `;` at the end and a following `Print` on the same
  line is the way to build a line in parts.
- **Strings** are written as they are, with no space added. A line feed inside a string (`LF`, as in `"a" & LF & "b"`)
  starts a new line.
- **Numbers** are written in their shortest form that reads back as the same value, with a leading space when they are not
  negative. [[Str]] writes the same digits without the leading space, and the `&` operator uses the `Str` rule, so
  `"n=" & 5` gives `n=5`.
- **Integers and Longs** are written with all their digits: `Print 2147483647` shows ` 2147483647`, and `Print -2147483647 - 1`
  shows `-2147483648`.
- **Doubles** are written in fixed form when the decimal exponent is from -5 to 15, so `1e15` shows ` 1000000000000000`.
  Outside that range they use E-notation with a sign on the exponent, as in ` 1E+16`, ` 1E-6` and `-2.5E+20`. Values such
  as `0.1 + 0.2` show all the digits that are needed, as ` 0.30000000000000004`.
- **Singles** use the same rule with a range of -5 to 7 for the exponent, and their digits are the shortest that read back
  as the same single value: `Print 1 / 3` with a `Single` shows ` 0.33333334`.
- **Special values** are written as `Inf`, `-Inf` and `NaN`. Minus zero is written as ` 0`.
- **Booleans** are written as `True` and `False`, with no leading space: `Print True; False` shows `TrueFalse`.
- **`?`** is an alias of `Print`, so `? "hello"` and `Print "hello"` are the same statement.
- **The screen** is 80 columns wide. Text longer than that wraps onto the next screen row, but the printed stream keeps
  the text as one line.
- **In QB mode** a number is written as QBasic writes it: a space or a minus sign, the number, and one space after it.
  A `Single` shows 7 digits and a `Double` 16, with no 0 before the point, so `PRINT 2 / 3` shows ` .6666667 `.
- **`Print Using`** works in QB mode. It writes the items through the fields of *format*:
  - `#` is a digit and `.` the decimal point; `,` before the point groups thousands;
  - `+` and `-` place the sign;
  - `$$` floats a dollar sign, `**` fills with stars, and `**$` does both;
  - `^^^^` writes an exponent;
  - `!` takes the first character of a string, `\ \` a string as wide as the field, and `&` a whole string;
  - `_` writes the next character as it is, and other characters are copied.
- **Print Using rules.**
  - A number too wide for its field is written in full after a `%`.
  - When there are more items than fields, the format starts again from the beginning.
  - An item of the wrong kind raises runtime error [[rt13]].
  - A format without a field, or a number field with more than 24 digit places, raises [[rt5]].

#### Example
```basic
' Separators: ; joins with no space, , moves to the next zone
Print "a", "b"
Print "x"; 1; "y"
Print "ab",
Print "cd"
Print "sum", 7 - 2
```
```output
a             b
x 1y
ab            cd
sum            5
```

```basic
' Number and Boolean forms
Dim x As Integer = -3
Dim y As Double = 1.5
Print "x="; x; " y="; y
Print x; y; "!"
Dim t As Boolean = True
Dim f As Boolean
Print t; f
Print Str(42)
Print 0.1 + 0.2
Print 1 / 3
```
```output
x=-3 y= 1.5
-3 1.5!
TrueFalse
42
 0.30000000000000004
 0.3333333333333333
```

```basic
' ? is the same statement as Print; a trailing comma keeps the line open
? "hello"
? 1 + 1
? "a"; "b",
? "c"
```
```output
hello
 2
ab            c
```

```basic
' Zones 1 to 71 fit on one line; the zone at column 85 starts a new line
Print 1, 2, 3, 4, 5, 6, 7
Print "done"
```
```output
 1             2             3             4             5             6
 7
done
```

```basic error=WB2101
' An object has no text form that Print can write
Class Box
    Public Size As Integer
End Class
Dim b As New Box
Print b
```

```basic
'$DIALECT: QB
' QB mode: numbers get a space on both sides; PRINT USING formats fields
PRINT 1; 2; "|"
PRINT 2 / 3; "|"
PRINT USING "[##.##]"; 3.14159
PRINT USING "[##.#]"; 123.4
PRINT USING "<##>"; 1; 22; 333
PRINT USING "[\  \]"; "Basic"
```
```output
 1  2 |
 .6666667 |
[ 3.14]
[%123.4]
< 1><22><%333>
[Basi]
```

#### See also
[[Str]] · [[Input]] · [[LineInput]] · [[Write]] · [[WB2101]]

## Property {#ref-property}

*Keyword*

```syntax
[Default] Property *name*[(*params*)] As *type* [= *value*]
[ReadOnly] Property *name* As *type*
    Get
        [statements]
    End Get
    Set(*value* As *type*)
        [statements]
    End Set
End Property
```

Declares a member of a class that is read and written like a field, `obj.name`, but runs code in its `Get` and `Set`
accessors. A property without accessors stores its value, like a field; this is an auto-property. A property can also
take parameters, which makes it an indexed property such as `Item(i)`.

#### Parameters
- *name* — the name of the property. It follows the same rules as a field name.
- *params* — optional parameters for an indexed property.
- *type* — the type of the value.
- *value* — for an auto-property, the initial value written after `=`.

#### Remarks
- A **full property** has a `Get` accessor, and it may have a `Set` accessor. `Set` receives the new value as its one
  parameter, under the name the programmer gives it.
- A `ReadOnly` property has no `Set` accessor. Writing a `Set` to a `ReadOnly` property is compile error WB2214.
- A full property needs a `Get` accessor. Without one the compiler reports WB2216, `Property '{name}' needs a Get accessor`.
- A `Default` property is the one that `obj(i)` uses. It must have parameters, and a class can have only one. A second one
  is WB2214, and a `Default` property without parameters is WB2214 too.
- In an `Interface`, a property is declared without accessors, and only `ReadOnly` may come before `Property`.
- [[classes]] describes class members, and [[Map]] uses `Default Property Item` for its `name(key)` form.

#### Example
```basic
' A full property converts on the way in and out; a ReadOnly one only reads
Class Thermo
    Private m_c As Double
    Public Property Celsius As Double
        Get
            Return m_c
        End Get
        Set(value As Double)
            m_c = value
        End Set
    End Property
    Public ReadOnly Property Kelvin As Double
        Get
            Return m_c + 273.15
        End Get
    End Property
End Class
Dim t As New Thermo
t.Celsius = 0
Print "Kelvin: " & t.Kelvin
```
```output
Kelvin: 273.15
```

```basic error=WB2214
' ReadOnly forbids a Set accessor
Class Thermo
    Private m_c As Double
    Public ReadOnly Property Kelvin As Double
        Get
            Return m_c + 273.15
        End Get
        Set(value As Double)
            m_c = value - 273.15
        End Set
    End Property
End Class
```

#### See also
[[classes]] · [[Map]] · `Default` · `ReadOnly` · [[WB2214]] · [[WB2216]]

## PSet {#ref-pset}

{{signatures PSet}}

Sets the pixel at *x*, *y* to *color*.

#### Parameters
- *x*, *y* — the position of the pixel in screen pixels, counted from the top left corner. They are `Double` values, so a
  whole number is accepted.
- *color* — the colour, an `Integer` such as the one that [[RGB]] returns.

#### Errors
- None. The statement raises no error at run time.

#### Remarks
- The colour is an `Integer` with the red, green and blue parts of [[RGB]], so `PSet x, y, RGB(255, 0, 0)` draws a red pixel.
- For a shape, [[Line]] and [[Rect]] draw in one call. [[screen]] describes the screen and the coordinate system.

#### Example
```basic
' One red pixel, then a line of text to show the program went on
PSet 10, 20, RGB(255, 0, 0)
Print "pixel set"
```
```output
pixel set
```

#### See also
[[RGB]] · [[Line]] · [[Rect]] · [[Flip]] · [[screen]]
