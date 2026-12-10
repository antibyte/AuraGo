---
id: reference-w
title: Wait to Write
summary: The QB frame sync Wait, the While loop, its closing keyword Wend, the Width statement and the QB statement Write, with their forms, rules and examples.
---

This part of the reference covers the frame sync `Wait` of QB mode, the `While … Wend` loop with its closing keyword `Wend`, the `Width` statement that
sets the size of the text screen, and the `Write` statement of QB mode. Each entry gives the form, the rules and an
example.

## Wait {#ref-wait}

*Statement*

```syntax
Wait &H3DA, 8 [, *x*]
```

In QB mode, `WAIT &H3DA, 8` is the frame sync of QBasic demos. It shows the frame drawn so far and waits for the next
frame of the display, like [[Flip]]. Put one at the end of each frame of an animation.

#### Parameters
- *x* — optional. When bit 3 of *x* is set, as in `WAIT &H3DA, 8, 8`, the statement returns at once. QBasic programs
  pair that line with a plain `WAIT &H3DA, 8`, so the pair waits for one frame.

#### Errors
- Compile error [[WB4101]] for every other form of `WAIT`, which reads a hardware port in QBasic. The port must be
  written as `&H3DA` or `986`, and the mask as `8`.

#### Remarks
- Each `WAIT &H3DA, 8` counts as a frame, like `Flip`, so a headless run with a frame limit stops after that many.
- It also works in SCREEN 0, where it only waits.

#### Example
```basic graphics frames=30 title="A bar that grows in each frame"
'$DIALECT: QB
' Thirty frames: each one adds a piece to the bar, shows it and waits for the next frame
SCREEN 13
FOR f% = 1 TO 30
    LINE (f% * 10, 90)-(f% * 10 + 9, 110), 10, BF
    WAIT &H3DA, 8
NEXT f%
```

#### See also
[[Flip]] · [[Screen]] · [[WB4101]]

## Wend {#ref-wend}

*Keyword*

```syntax
While *condition*
    *statements*
Wend
```

A secondary keyword of [[While]]. It closes a `While` loop, and the program continues after it. Every `While` needs its
`Wend`, and a `Wend` needs a `While` before it.

#### Remarks
- `Wend` is the only word that closes a `While` loop. WasBas has no `End While`.
- A `While` without its `Wend` is compile error [[WB1013]] ("'While' is missing its 'Wend'").
- A `Wend` without a `While` before it is compile error [[WB1014]] ("'Wend' has no matching 'While'").
- The `Do While … Loop` form in [[Do]] does the same work, and closes with `Loop`.

#### Example
```basic
' Wend closes the loop; the program goes on after it
Dim seconds As Integer = 3
While seconds > 0
    Print seconds & "..."
    seconds -= 1
Wend
Print "go"
```
```output
3...
2...
1...
go
```

#### See also
[[While]] · [[Do]] · [[Exit]] · [[Continue]] · [[loops]]

## While … Wend {#ref-while}

*Statement*

```syntax
While *condition*
    *statements*
Wend
```

Repeats *statements* as long as *condition* is true. The condition is tested before each pass, so the body does not run at
all when the condition is false from the start.

#### Parameters
- *condition* — an expression that gives a `Boolean`, or a number, where 0 is false and any other number is true.
- *statements* — the body of the loop. It runs once for every pass.

#### Errors
- Compile error [[WB1013]] when the `While` has no `Wend`.
- Compile error [[WB1014]] when a `Wend` has no `While`.
- Compile error [[WB1020]] when an `Exit While` stands outside a `While` loop.
- Compile error [[WB1021]] when a `Continue While` stands outside a `While` loop.

#### Remarks
- The loop works like `Do While … Loop`. The test comes before each pass.
- Make sure that the body changes the condition. Otherwise the loop never ends, as the chapter [[loops]] explains.
- `Exit While` leaves the loop at once, and the program continues after the `Wend`.
- `Continue While` skips the rest of the body and tests the condition again.
- Loops may be nested. `Exit While` and `Continue While` act on the innermost `While` loop around them.
- Use `While` when the number of passes is not known before the loop starts. Use [[For]] when it is known.

> [!QBASIC]
> QBasic has the same `WHILE … WEND` loop, and WasBas keeps its spelling. Visual Basic .NET closes the loop with
> `End While` instead of `Wend`.

#### Example
```basic
' Halve a value until the loop has halved it three times; Exit While stops it early
Dim value As Integer = 100
Dim halvings As Integer
While value > 1
    value \= 2
    halvings += 1
    If halvings = 3 Then Exit While
Wend
Print "value " & value & " after " & halvings & " halvings"
```
```output
value 12 after 3 halvings
```

#### See also
[[Wend]] · [[Do]] · [[Exit]] · [[Continue]] · [[For]] · [[loops]]

## Width {#ref-width}

{{signatures Width}}

Sets the size of the text screen to *cols* columns and *rows* rows, and clears the screen. The text screen is the screen
that `Print` and `Input` use. The graphics screen that [[Screen]] opens is not changed.

#### Parameters
- *cols* — the number of columns: 40 or 80.
- *rows* — the number of rows: 25, 43 or 50. The default, -1, keeps the number of rows that the screen has.

#### Errors
Runtime error [[rt5]] (Illegal function call) when *cols* is not 40 or 80, or when *rows* is not -1, 25, 43 or 50. The
size is not changed, and the program stops.

#### Remarks
- `Width` clears the text screen, as [[Cls]] does with no colour.
- A comma in [[Print]] moves to the next print zone, and a zone is 14 columns wide. A comma whose zone would start beyond
  the last column of the screen starts a new line instead. With 40 columns the zones start at columns 0, 14 and 28.

> [!QBASIC]
> QBasic's `WIDTH` also sets the columns and the lines of the text screen, with the same kind of values.

#### Example
```basic
' Width 40 gives a narrower text screen; a comma starts a new line after the third zone
Width 40
Print "a", "b", "c", "d"
Print "ready"
```
```output
a             b             c
d
ready
```

```basic runtime-error=5
' Only 40 and 80 columns exist, so 60 stops the program
Print "before"
Width 60
Print "never printed"
```
```output
before
```

#### See also
[[Cls]] · [[Print]] · [[Locate]] · [[Color]] · [[screen]]

## Write {#ref-write}

*Statement*

```syntax
Write [*item* [, *item*]...]
```

In QB mode, writes its items on one line, separated by commas. Strings are written in double quotes, and numbers
without the spaces that [[Print]] adds. `WRITE` with no item writes an empty line.

#### Parameters
- *item* — a number or a string.

#### Errors
- Compile error [[WB1010]] when `WRITE #n` has no comma after the number.

#### Remarks
- Numbers use the QB number text: 7 digits for a `SINGLE`, 16 for a `DOUBLE`, and no 0 before the point.
- `WRITE #n, ...` writes the same line to the file opened as number *n*, and `INPUT #n` reads the items back (see
  [[Open]]). `WRITE #n,` alone writes an empty line.

#### Example
```basic
'$DIALECT: QB
' WRITE separates items with commas, quotes strings and adds no spaces
a% = 5: b = -2.5: c$ = "hi"
WRITE a%, b, c$
WRITE "x", 1 / 4
```
```output
5,-2.5,"hi"
"x",.25
```

#### See also
[[Print]] · [[Str]] · [[Open]]
