---
id: reference-p
title: Paint to PSet
summary: The entries from Paint to PSet, covering the QB graphics and music statements, sound, array resizing, the Print statement, class properties and the pixel command.
---

This part of the reference covers the entries whose names run from Paint to PSet. `Paint`, `Palette`, `Play`, `Point`
and `PReset` belong to QB mode. `Print` has the most rules, so its
entry lists the separators, the print zones and the number formats in full. `Preserve` is the option of `ReDim` that keeps
values, and `Property` declares a member that reads and writes like a field.

## Paint {#ref-paint}

*Statement*

```syntax
Paint [Step] (*x*, *y*) [, [*color*] [, *border*]]
```

In QB mode, fills the area around the point *x*, *y* with *color*. The fill spreads to the four neighbours of each
pixel and stops at pixels of the colour *border*.

#### Parameters
- *x*, *y* — the start point. With `STEP` they count from the last point.
- *color* — the palette index of the fill. The default is the foreground colour.
- *border* — the palette index that bounds the fill. The default is *color*.

#### Errors
- Runtime error 5 (Illegal function call) in SCREEN 0, or for a colour outside the mode. See [[rt5]].
- Compile error [[WB4105]] for a tile pattern: a string as the colour, or a background argument after *border*.

#### Remarks
- A pixel that already has the fill colour also stops the fill. When the start pixel has the border or the fill
  colour, or lies off the screen, nothing happens.
- The shape must be closed, or the paint leaks out to the rest of the screen.

#### Example
```basic graphics frames=1 title="A ring filled with PAINT"
'$DIALECT: QB
' Two circles make a ring; PAINT fills the space between them
SCREEN 13
CIRCLE (160, 100), 60, 15
CIRCLE (160, 100), 30, 15
PAINT (160, 60), 9, 15
```

#### See also
[[Draw]] · [[Screen]] · [[Palette]]

## Palette {#ref-palette}

*Statement*

```syntax
Palette
Palette *attribute*, *rgb*
```

In QB mode, sets the colour that the palette index *attribute* shows. `PALETTE` without arguments restores the
colours of the mode.

#### Parameters
- *attribute* — the palette index, from 0 to the number of colours of the mode minus 1.
- *rgb* — the colour as `65536 * blue + 256 * green + red`, each part from 0 to 63.

#### Errors
- Runtime error 5 (Illegal function call) in SCREEN 0, for an index outside the mode, and for a negative *rgb* or a
  part above 63. See [[rt5]].
- Compile error [[WB4105]] for `PALETTE USING`.

#### Remarks
- Pixels already drawn in that index change colour too, as on a VGA card. Changing the palette each frame animates a
  still picture.
- Each part from 0 to 63 is widened to 0 to 255 for the display.

#### Example
```basic graphics frames=1 title="Sixty-four shades of red from PALETTE"
'$DIALECT: QB
' Colours 16 to 79 become a ramp from black to red, drawn as 64 bars
SCREEN 13
FOR i% = 0 TO 63
    PALETTE 16 + i%, i%
    LINE (i% * 5, 60)-(i% * 5 + 4, 140), 16 + i%, BF
NEXT i%
```

#### See also
[[Screen]] · [[Paint]] · [[differences]]

## Play {#ref-play}

*Statement*

```syntax
Play *music*
```

In QB mode, plays the notes in the string *music*, written in QBasic's music macro language.

#### Parameters
- *music* — a string of commands. Letters may be upper or lower case, and spaces are skipped.

| Command | Effect |
|---|---|
| `A` to `G` | A note; `#` or `+` after it raises it, `-` lowers it; a number after it is its length (`C8`) |
| `N` *n* | Note number *n*, 1 to 84; `N0` is a pause |
| `P` *n* | A pause of length *n* |
| `O` *n*, `<`, `>` | Octave 0 to 6 (default 4), one octave down, one up; `O3 C` is middle C |
| `L` *n* | Default length 1 to 64, where 4 is a quarter note (default 4) |
| `T` *n* | Tempo, 32 to 255 quarter notes per minute (default 120) |
| `.` | After a note or pause: 1.5 times as long, again for each dot |
| `MN`, `ML`, `MS` | Notes sound 7/8 of their length (default), all of it, or 3/4 |
| `MF`, `MB` | Wait for the notes (default) or play them in the background |

#### Errors
- Runtime error 5 (Illegal function call) for `X`, `=`, an unknown letter, a missing or out-of-range number, and a
  note longer than one hour. Notes queued before the error still play. See [[rt5]].
- Compile error [[WB4104]] for `ON PLAY`, `PLAY ON`, `PLAY OFF` and `PLAY STOP`, and [[WB4001]] for the function
  `PLAY(n)`.

#### Remarks
- A note lasts 240000 / (tempo × length) milliseconds. `N46`, the A of octave 3, is 440 Hz.
- With `MF`, `PLAY` waits only for its own notes. With `MB` it returns at once, so a game loop keeps running. WasBas
  has no limit on the notes waiting in the background.
- The settings stay for the whole run, and they apply to `SOUND` in QB mode too (see [[Sound]]).
- An error that no `ON ERROR` handler traps is reported at a line of `@prelude/qbsound.bas`.

#### Example
```basic
'$DIALECT: QB
' Three quarter notes at tempo 120 take 1.5 seconds; MB returns at once
t0 = TIMER
PLAY "T120 L4 O3 C D E"
PRINT "foreground:" + STR$(CLNG((TIMER - t0) * 1000)) + " ms"
t0 = TIMER
PLAY "MB O4 L8 C E G > C"
PRINT "background:" + STR$(CLNG((TIMER - t0) * 1000)) + " ms"
```
```output
foreground: 1500 ms
background: 0 ms
```

#### See also
[[Sound]] · [[Timer]] · [[sound]] · [[differences]]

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

## Point {#ref-point}

*Function*

```syntax
Point(*x*, *y*)
```

In QB mode, gives the palette index of the pixel at *x*, *y* on the graphics screen, or -1 when the point lies off the
screen.

#### Parameters
- *x*, *y* — the position, rounded like `CINT`.

#### Returns
A whole number.

#### Errors
- Runtime error 5 (Illegal function call) in SCREEN 0. See [[rt5]].
- Compile error [[WB4105]] for the form `POINT(n)` with one argument, which reads the graphics cursor in QBasic.

#### Example
```basic
'$DIALECT: QB
' Draw, read the pixels back, then show the numbers on the text console
SCREEN 13
LINE (10, 10)-(100, 60), 4, B
PSET (5, 5), 2
a% = POINT(10, 10): b% = POINT(5, 5): c% = POINT(50, 30): d% = POINT(400, 0)
SCREEN 0
PRINT "box" + STR$(a%) + ", pixel" + STR$(b%) + ", inside" + STR$(c%) + ", outside " + LTRIM$(STR$(d%))
```
```output
box 4, pixel 2, inside 0, outside -1
```

#### See also
[[PReset]] · [[Screen]]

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

## PReset {#ref-preset}

*Statement*

```syntax
PSet [Step] (*x*, *y*) [, *color*]
PReset [Step] (*x*, *y*) [, *color*]
```

In QB mode, `PSET` sets the pixel at *x*, *y* to *color*. `PRESET` does the same, with the background colour as its
default. Both move the last point to *x*, *y*.

#### Parameters
- *x*, *y* — the point, rounded like `CINT`. With `STEP` they count from the last point. A point off the screen is
  skipped.
- *color* — a palette index of the mode. `PSET` uses the foreground colour of `COLOR` by default, and `PRESET` the
  background colour.

#### Errors
- Runtime error 5 (Illegal function call) in SCREEN 0, or for a colour outside the mode. See [[rt5]].

#### Remarks
- `PSet x, y, color` in the default dialect takes an [[RGB]] colour. See [[PSet]].
- A release build sets all 64000 pixels of SCREEN 13 in a few milliseconds, so a pixel effect can redraw the whole
  screen in every frame. The QB demos of the examples gallery do that.

#### Example
```basic graphics frames=1 title="A colour square drawn pixel by pixel"
'$DIALECT: QB
' Every pixel of a 64 by 64 square takes its colour from the SCREEN 13 palette; PRESET clears one
SCREEN 13
FOR y% = 0 TO 63
    FOR x% = 0 TO 63
        PSET (128 + x%, 68 + y%), 32 + (x% \ 8) * 3 + y% \ 22
    NEXT x%
NEXT y%
PRESET (160, 100)
```

#### See also
[[Point]] · [[Screen]] · [[PSet]]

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

#### QB mode
- `PRINT #n, ...` writes the same text to the file opened as number *n* (see [[Open]]). `PRINT #n, USING` works
  too.
- In a graphics mode of [[Screen]], `PRINT` draws its text on the screen with an 8 by 8 font, not on the console.

#### See also
[[Str]] · [[Input]] · [[LineInput]] · [[Write]] · [[Open]] · [[WB2101]]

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
- In QB mode, `PSET (x, y), c` takes a palette index of a `SCREEN` mode. See [[PReset]].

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
