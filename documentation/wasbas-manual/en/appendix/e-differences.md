---
id: differences
title: Differences from QBasic and Visual Basic
summary: Where WasBas differs from QBasic and from Visual Basic .NET, grouped by topic, with the features this version does not support and the diagnostic each one gives.
---

WasBas is a BASIC for new programs, and it borrows its words from QBasic and from Visual Basic .NET. Many programs
from those languages run with small changes. This appendix lists the differences by topic. Each difference is marked
with a QBasic note in the chapter or the reference entry where it is described, and the topics below repeat those
notes in one place.

Many QBasic programs run with fewer changes in QB mode. Put `'$DIALECT: QB` on line 1 of a file, or set
`"dialect": "qb"` in the manifest, as [[structure]] and [[modules]] describe. QB mode accepts the QBasic forms that the
topics below name: type suffixes on names, `DEFINT` and the other `DEF` type statements, `GoSub`, `On ... GoTo`,
`On Error`, `Resume` and `Option Base`. The rest of this appendix describes the default dialect, except the section
*QB mode*, which lists where QB mode itself differs from QBasic.

Some features of QBasic and Visual Basic are not supported at all. For each of them, the table in the last section
gives the diagnostic that the checker reports, and what to write in its place. The checker reports these features as
the compile error WB4001, or WB4004 for a QBasic form that works only in QB mode, and the program does not run until
they are removed. The error text names the feature.

## Types and suffixes

QBasic gives a variable its type with a suffix on its name, such as `%` or `$`. WasBas does not. A variable gets its
type with `As`, as in Visual Basic .NET. The suffixes `%`, `&`, `!` and `#` remain on literals, where they set the type
of a number, as [[types]] describes.

> [!QBASIC]
> QBasic uses suffixes such as `%` and `$` on names to give variables a type. WasBas applies the suffixes `%`, `&`, `!`
> and `#` only to literals. A variable is given its type with `As`. The string functions also accept a `$` alias,
> such as `Str$`, described in the reference entry [[Str]].

In a file of the default dialect, a suffix on a declared name, such as `Dim total%`, gives WB4004, because suffixes on
names belong to QB mode. A suffix on the use of a name gives WB4001, except the `$` of a string builtin such as `Str$`.

```basic error=WB4004
Dim total% = 3
Print total%
```

Use `As` in place of the suffix:

```basic
Dim total As Integer = 3
Print total
```
```output
 3
```

QBasic has `DEFINT` and similar statements, which give a type to all names that start with a letter. They work in QB
mode. In the default dialect, declare each variable with `As`, as [[structure]] describes.

Booleans are numbers in QBasic, and that is kept where a Boolean is converted to a number. A `Boolean` in WasBas
has the values `True` and `False`. Converted to a number, `False` is 0 and `True` is -1, as in Visual Basic. QBasic
programs that declare `CONST FALSE = 0` must remove that declaration, because `False` is a keyword in WasBas and cannot be a name.

> [!QBASIC]
> QBasic has no `Boolean` type and no `False` keyword; its programs often declare `CONST FALSE = 0`. WasBas keeps
> the QBasic numbers: converted to a number, `False` is 0 and `True` is -1, as in Visual Basic.

## Operators

The precedence of the operators follows the table in [[operators]], and it matches QBasic for the arithmetic operators.
One difference is common in older programs: QBasic's `AND` and `OR` always evaluate both sides. `AndAlso` and `OrElse`
are the short-circuit forms from Visual Basic, and they skip the right side when the left one decides the result.

> [!QBASIC]
> QBasic has `AND` but no short-circuit form. Its `AND` always evaluates both sides. `AndAlso` comes from Visual Basic
> and evaluates its right operand only when the left one does not decide the result.

In QBasic, the power `^` comes before a minus sign in front of a number, so `-2 ^ 2` is -4 there too. WasBas gives the same
result. Use parentheses when a program is read by people who expect the other order.

Division by zero also differs. In WasBas, the integer division `\` and `Mod` stop the program with runtime error 11, and
the `/` operator gives `Inf` or `NaN`, as [[rt11]] describes.

## Statements that differ

### Branching and error handling

The default dialect has no `GoSub`, no `Return` to a line, and no `On ... GoTo`. A subroutine is a `Sub` or a `Function`,
and a choice between branches is a `Select Case` statement or an `If` block. Errors are handled with `Try` and `Catch`
instead of `On Error` and `Resume`. All of these QBasic statements work in QB mode.

> [!QBASIC]
> QBasic has `ON ERROR GOTO` and `RESUME`, which run code at a label after an error. WasBas uses `Try`, `Catch` and
> `End Try` instead, and the handler is a block of statements, not a jump to a label. Code in the `Catch` block
> continues after `End Try`.

In a file of the default dialect, a `GoSub` gives WB4004, and the program does not run.

```basic error=WB4004
Gosub Show
Print "done"
End
Show:
Print "shown"
Return
```

Write the subroutine as a `Sub` and call it by name:

```basic
Sub Show()
    Print "shown"
End Sub

Show()
Print "done"
```
```output
shown
done
```

### Stop and End

`Stop` in QBasic halts the program and returns to the editor. In WasBas, the `Stop` statement compiles to nothing and does
not halt the program. The stopped state comes only from the IDE's Stop button. A program that must halt uses [[End]].
Check every `Stop` in a program that you port from QBasic.

> [!QBASIC]
> In QBasic, `STOP` halts the program and returns to the editor. In WasBas, `Stop` compiles to nothing, so a program that must halt uses [[End]].

### Loops

QBasic's `NEXT j, i` closes two loops at once. WasBas needs one `Next` for each `For`, so write two `Next` lines.
`Exit For` and `Exit Do` exist in both. `Continue` and `Exit While` exist only in WasBas and Visual Basic .NET.

> [!QBASIC]
> QBasic has `EXIT FOR` and `EXIT DO`, but no `Exit While` and no `Continue`. Visual Basic .NET has all of them and
> WasBas has them too.

Visual Basic .NET can declare the counter of a `For` loop in the loop itself, as in `For i As Integer = 1 To 10`. In
WasBas, declare the counter before the loop, as [[loops]] shows. As in QBasic, the end value and the step are evaluated
only once, when the loop starts.

### Procedures

QBasic passes arguments by reference unless the parameter is marked `ByVal`. WasBas and Visual Basic .NET do the
opposite: they pass by value unless the parameter is marked `ByRef`.

> [!QBASIC]
> QBasic passes arguments by reference unless the parameter is marked `ByVal`. WasBas and Visual Basic .NET do the
> opposite: they pass by value unless the parameter is marked `ByRef`.

QBasic marks the result type of a `FUNCTION` with a suffix, as in `FUNCTION Half! (x!)`. WasBas uses `As` for it.
QBasic has no `Return` with a value, and a function there assigns to its own name. WasBas accepts that form too, and it
also accepts `Return` with a value, as in Visual Basic .NET.

QBasic needs `DIM SHARED` at the top of the module so that a `Sub` can see a module variable. WasBas procedures see every
top-level variable without it, as the first example of [[procedures]] shows. In QB mode, a `SUB` sees a module
variable only when the variable is declared with `DIM SHARED` or `COMMON`, or when the `SUB` names it in a `SHARED`
statement, as in QBasic.

The `STATIC` statement in QBasic takes no initial value. In WasBas, a `Static` variable takes a constant as its initial
value.

### Screen, sound and time

QBasic chooses a screen mode with a number, as in `SCREEN 12`. The default dialect has no numbered modes. `Screen` takes
a size in pixels, as in `Screen 320, 180`, and [[screen]] describes the sizes that are allowed. QB mode has QBasic's
modes, as the section *QB mode* describes.

> [!QBASIC]
> QBasic chooses a screen mode with a number, as in `SCREEN 12`. The default dialect has no numbered modes. `Screen` takes a size in pixels,
> and `ScreenWidth` and `ScreenHeight` describe the graphics screen. The `Width` statement is different: it sets the number of
> columns of the text console, 40 or 80.

QBasic has no `Flip`. Smooth animation there needs a second screen page and `PCOPY`. In WasBas, `Flip` shows the frame
that has been drawn, as [[drawing]] describes. QBasic games usually check the time with `TIMER` and draw on a second screen
page. WasBas uses `FixedStep` and `Flip` for the same purpose.

QBasic's `SLEEP` counts seconds, not milliseconds. `SLEEP 1` waits one second in QBasic and one millisecond in WasBas.
In QB mode, `SLEEP` counts seconds, as in QBasic. The section *QB mode* describes how it waits there.

QBasic's `SOUND` takes its length in clock ticks, not milliseconds, and it has no wave argument. WasBas's `Sound` takes
milliseconds and an optional wave. QBasic has `SOUND freq, duration` and `BEEP`. WasBas has the same two ideas as `Sound`
and `Beep`, but a tone is queued, and the program goes on at once. `LoadSound` and `PlaySound` have no QBasic counterpart.
In QB mode, `SOUND` counts clock ticks and `PLAY` plays music strings, as in QBasic.

### Keyboard

QBasic reads the keyboard with `INKEY$`, which returns the character or the two-character code of an extended key. WasBas
has `InKey` for this, and its codes match the QBasic codes of the arrow and function keys. QBasic has no `KeyDown`; WasBas
adds it, and it reads the keys by the `KEY_` constants that [[keys-colors]] lists.

### Text

QBasic's `STR$` puts a leading space before a number that is not negative. In the default dialect, WasBas's `Str`
does not add one. In QB mode, `STR$` writes the number as QBasic does, with the space. `LTRIM$(STR$(n))` gives the
digits alone in both.

> [!QBASIC]
> QBasic's `STR$` puts a leading space before a number that is not negative. In QB mode, WasBas's `STR$` does the
> same. In the default dialect, `Str` does not add the space.

QBasic's `TAB(n)` is a function that moves the print position to column *n* inside a `PRINT` statement. WasBas has no
`TAB(n)` function. The reference entry [[TAB]] describes what WasBas provides in its place.

`FIX` in QBasic and `Fix` in Visual Basic behave the same way, and WasBas has `Fix` with the same rule.

## Classes, generics and collections

QBasic has no classes, no `New` for objects, no `Me`, and no operator overloading. The class features of WasBas are in
[[classes]], and they follow Visual Basic .NET for the keywords `New`, `Me` and `Operator`.

> [!QBASIC]
> QBasic has no classes, so it has no `New` for objects. Visual Basic .NET creates objects with `New` in the same way as
> WasBas.

QBasic has no generic procedures. Visual Basic .NET writes them with the same `(Of T)` syntax as WasBas, but it also lets
you add constraints with `As`. WasBas has no constraints, as the section on limits in [[generics]] explains.

QBasic has no queues and no stacks in its language. Programs there keep an array and an index of their own, which WasBas
allows too (chapter [[arrays]]). The prelude classes do that work for you, and they check for an empty collection.

QBasic has no `Throw` statement and no exceptions. `Throw` works as in Visual Basic .NET. The `CType` function comes from
Visual Basic .NET, since QBasic has no `CType`. Its conversion functions are `CINT`, `CLNG`, `CSNG` and `CDBL`, which
WasBas also has.

## QB mode

QB mode runs most QBasic text programs without changes. It still differs from QBasic in the points below. It also
rejects the QBasic features that WasBas cannot provide, with codes of their own.

### Numbers

In QB mode, `INTEGER` is the 16-bit type `Short`, and `LONG` is the 32-bit type `Integer`. Messages use these WasBas
names, so a QB `INTEGER` variable appears as `Short` in a compile error. A program that contains a QB file runs with
`Option Checked On`, unless its entry file says `Option Checked Off`. An `INTEGER` result outside -32768 to 32767 then
raises [[rt6]], as in QBasic.

`PRINT` and `STR$` put a space in front of a number that is not negative, and `PRINT` adds a space after each number.
`WRITE` adds neither. A `SINGLE` shows up to 7 significant digits, and a `DOUBLE` up to 16. A number between -1 and 1
has no 0 before the point. Very large and very small numbers use the `E` form, or the `D` form for a `DOUBLE`.

```basic
'$DIALECT: QB
' Numbers print in QBasic's form
PRINT 0.5; -0.25; 2 / 3; "|"
PRINT "[" + STR$(5) + "][" + STR$(2# / 3) + "]"
```
```output
 .5 -.25  .6666667 |
[ 5][ .6666666666666666]
```

One rounding case differs. WasBas rounds the shortest decimal text of a `SINGLE` to 7 digits, half away from zero.
QBasic rounds the binary value. When the 8th significant digit of that text is a 5 and no digit follows it, the 7th
digit can differ by one from QBasic.

Two more number cases differ:
- **Division by zero.** `1 / 0` gives an infinity, where QBasic raises error 11 (Division by zero). `\` by zero still raises [[rt11]].
- **`READ` of text into a number.** When `READ` puts a `DATA` item that is not a number into a numeric variable, it raises [[rt13]]. QBasic may report a syntax error (2) instead.

### PRINT USING

`PRINT USING` takes QBasic's format strings. A number that does not fit its field prints with `%` in front of it, as
in QBasic. A numeric field with more than 24 digit places raises [[rt5]], and so does a format string without any
field. A number for a string field, or a text for a numeric field, raises [[rt13]].

```basic
'$DIALECT: QB
' A field that is too narrow for the number prints % in front of it
PRINT USING "[##.##]"; 3.14159
PRINT USING "[##.#]"; 123.4
```
```output
[ 3.14]
[%123.4]
```

### Waiting, keys and errors

- `SLEEP` with a number above 0 waits that many seconds. In QBasic, a key press ends the wait early. In WasBas it
  does not.
- `SLEEP` without a number, and `SLEEP 0`, wait for a key and take it, so a later `INKEY$` does not return that key.
  In QBasic, the key stays in the keyboard buffer.
- `KEY ON` and `KEY OFF` do nothing, because WasBas has no function key line. The other `KEY` statements give
  [[WB4103]] or [[WB4104]].
- `COMMON` and `COMMON SHARED` share variables within the file, as `DIM SHARED` does. `CHAIN` gives [[WB4103]], so
  `COMMON` has no other use.
- `CHR$`, `STRING$` and `ASC` use code page 437, the character set of QBasic. `CHR$` and `STRING$` raise [[rt5]]
  for a code outside 0 to 255.
- Some QBasic statements and functions are written in BASIC, in the prelude file `@prelude/qb.bas`. Among them are
  `CLS`, `COLOR`, `STRING$` and `INPUT$`. When one of them raises a runtime error and no handler traps it, as
  `CLS 3` or `COLOR 99` does, the console reports the line in `@prelude/qb.bas`, not your line. Under `ON ERROR`,
  the error arrives at your statement, so `ERL`, `RESUME` and `RESUME NEXT` work on your line.
- Some errors are raised by the test at the end of a loop, such as an overflow of the counter at `NEXT` or an error in
  the condition of `LOOP UNTIL`. For those, the console and `RuntimeError.Line` name the line of the `DO` or the
  `FOR`. `ERL` names the right line.
- An array used without `DIM` with seven subscripts would need more than 19 million elements. It raises [[rt7]], and
  the error names line 0.
- While `INPUT` or `LINE INPUT` waits in a graphics mode, the IDE shows the text console with the answer line, and the
  picture comes back after Enter. QBasic draws the question on the graphics screen.

### Graphics

- **Modes.** `SCREEN` takes the modes 0, 1, 2, 7, 9, 12 and 13. There are no screen pages, so `SCREEN` takes only the
  mode.
- **Rejected forms.** These give [[WB4105]]:
  - `PCOPY`, `VIEW`, `WINDOW` and `PMAP`;
  - the graphics `GET` and `PUT`;
  - `PAINT` with a tile pattern, `PALETTE USING` and `POINT(n)`.
- **Frame sync.** `WAIT &H3DA, 8` shows the picture and waits for the next frame of the display, so QBasic demos run at
  the display rate. Each one counts as a frame, like `Flip`.
- **Display.** The IDE shows every mode in a 4:3 box.
- **Text.** Text in graphics modes uses an 8 by 8 font drawn for WasBas, not the font of the VGA card, so letters look
  different.
  - A character code below 32, other than line feed, carriage return and tab, draws a hollow box.
  - `COLOR` takes palette indexes and has no blinking colours 16 to 31.
- **SCREEN 13 colours.** Colours 16 to 255 come from WasBas's own default palette: a grey ramp and blocks of hues, close
  to the VGA default but not the same. Set exact colours with [[Palette]].
- **DRAW.** [[Draw]] turns each move by A·90 + TA degrees and scales it by S/4. It then rounds the move to whole pixels,
  so a long path of small moves can end a pixel away from QBasic's. `C`, `S`, `A` and `TA` stay set until the next
  `SCREEN`.

### Sound

- **SOUND.** `SOUND` counts its length in clock ticks of 1/18.2 seconds, as in QBasic.
  - A frequency above 20000 Hz plays silence. QBasic raises error 5 above 32767.
  - `SOUND f, 0` plays nothing and does not stop a tone that is playing.
- **Waiting.** In `MF` mode, `PLAY` and `SOUND` wait only for their own notes, not for notes queued before in `MB` mode.
  `MB` has no buffer of 32 notes, so it never waits.
- **Error 5.** A note or pause longer than one hour raises [[rt5]]. So do `X` and `=`, because WasBas has no `VARPTR$`.
- **Rejected forms.** `PLAY(n)` gives [[WB4001]]. `ON PLAY`, `PLAY ON`, `PLAY OFF` and `PLAY STOP` give [[WB4104]].
- **Error lines.** A sound error that no `ON ERROR` handler traps names a line of `@prelude/qbsound.bas`. Under
  `ON ERROR`, `ERL` and `RESUME` see your line.

### Files and saved data

- **The store.** Files live in the program's store, not on a disk.
  - Each project has one store of at most 1,048,576 characters, shared with [[SaveData]].
  - The IDE saves it in `.wasbas/save/store.json` in the project folder.
  - A headless run, an example preview and the agent's `run` start with an empty store and keep nothing.
- **File names.** A file name has 1 to 64 characters from `A`–`Z`, `a`–`z`, `0`–`9`, `_`, `-` and `.`, does not start
  with `.`, and ignores case. There are no folders, drives or devices: a name in quotes with `:` gives [[WB4102]],
  and a computed one raises [[rt64]].
- **Text files only.** `RANDOM`, `BINARY`, `GET #`, `PUT #`, `FIELD`, `LSET`, `RSET`, `SEEK`, `LOCK`, `UNLOCK`, `LOC`
  and the `MKx$` and `CVx` functions give [[WB4102]].
- **Line ends and lengths.** `PRINT #` ends a line with LF alone, and `LINE INPUT #` drops a CR before the LF. [[Lof]]
  counts characters (UTF-16 units), not bytes.
- **Closing and EOF.** `CLOSE` of a number that is not open does nothing. [[Eof]] of a file opened for writing raises
  [[rt54]].
- **The comma.** The comma after `#n` is required in `PRINT #`, `WRITE #`, `INPUT #` and `LINE INPUT #`. Without it,
  the line is [[WB1010]].
- **When writes count.** Text written to a file counts in the store when the file is closed or the program ends.
- **Saving in the IDE.**
  - The runner sends the store to AuraGo at most twice a second and at the end of the run. So up to half a second of
    changes is lost when a run is cut off, for example by closing the window.
  - A damaged `store.json` makes runs start empty, and the console shows a hint until the file is fixed or deleted.
  - On a read-only desktop, the store is not saved.

### QBasic features that QB mode rejects

QB mode reports these QBasic features with the codes below. The program does not run until you remove them.

| Feature | Diagnostic | Use instead |
|---|---|---|
| `PEEK`, `POKE`, `INP`, `OUT`, `WAIT` (except `WAIT &H3DA, 8`), `DEF SEG`, `BLOAD`, `BSAVE`, `VARPTR`, `VARSEG`, `SADD`, `SETMEM` | WB4101 | Variables and arrays of the program |
| `CALL ABSOLUTE`, `CALL INTERRUPT`, `CALL INTERRUPTX` | WB4101 | A `SUB` or a `FUNCTION` in BASIC |
| `SHELL`, `CHAIN`, `RUN`, `ENVIRON`, `FILES`, `CHDIR`, `MKDIR`, `RMDIR`, `NAME` | WB4103 | The modules of the project, as [[modules]] describes |
| `CLEAR`, `TRON`, `TROFF`, `IOCTL`, `VIEW PRINT`, `'$INCLUDE` | WB4103 | Remove the statement; put shared code in a module |
| `KEY n, text`, `KEY LIST`, `DATE$`, `TIME$`, `PEN`, `STRIG`, `STICK` | WB4103 | `INKEY$` for keys; remove the rest |
| `ENVIRON$`, `COMMAND$`, `FRE`, `ERDEV`, `ERDEV$`, `IOCTL$`, `CSRLIN`, `POS` | WB4103 | A variable of your own |
| `ON KEY`, `ON TIMER`, `ON PLAY`, `ON STRIG`, `ON COM`, `ON PEN`, `ON UEVENT` | WB4104 | A loop that checks `INKEY$` or `TIMER` |
| `TIMER ON`, `PLAY ON`, `KEY(n) ON`, `COM(n)`, `STRIG(n)` and the other event switches | WB4104 | A loop that checks `INKEY$` or `TIMER` |
| A multi-line `DEF FN`, `EXIT DEF`, `END DEF` | WB4107 | A `FUNCTION`, or a single-line `DEF FN` |
| `LPRINT`, `LPRINT USING`, `WIDTH LPRINT`, `LPOS` | WB4108 | `PRINT` and `PRINT USING` |
| `SCREEN` pages, `PCOPY`, `VIEW`, `WINDOW`, `PMAP`, the graphics `GET` and `PUT`, `PAINT` tiles, `PALETTE USING`, `POINT(n)` | WB4105 | One screen with pixel coordinates, and [[Wait]] for each frame |
| `OPEN` with `RANDOM`, `BINARY`, `ACCESS`, `LOCK` or `LEN =`, the form `OPEN "O", #1, name`, a name in quotes with `:` | WB4102 | Text files `FOR INPUT`, `OUTPUT` or `APPEND` |
| `GET #`, `PUT #`, `FIELD`, `LSET`, `RSET`, `SEEK`, `LOCK`, `UNLOCK`, `LOC`, `MKI$`, `MKL$`, `MKS$`, `MKD$`, `CVI`, `CVL`, `CVS`, `CVD` | WB4102 | `WRITE #` and `INPUT #`, or [[SaveData]] |
| The function `PLAY(n)` | WB4001 | Time the music with `TIMER` |

Section [[compile-errors]] has an entry for each of these codes.

## Not supported in this version

These features are read by the checker and reported with WB1010, WB4001 or WB4004. The program stops at the compile error and
does not run. Remove the feature or write its replacement from the list. The features reported with WB4004 work in QB
mode, so `'$DIALECT: QB` on line 1 is the other way out for them.

| Feature | Diagnostic | Use instead |
|---|---|---|
| `GoSub` and `Return` to a line | WB4004, `GoSub` | A `Sub` or a `Function`, or QB mode |
| `On ... GoTo` and `On ... GoSub` | WB4004, `On ... GoTo` | `Select Case` or an `If` block, or QB mode |
| `On Error` and `Resume` | WB4004, `On Error` | `Try` and `Catch`, or QB mode |
| Type suffix on a declared name, such as `Dim total%` | WB4004, `Type suffix '%'` | `As` with a type, or QB mode |
| `Option Base` | WB4004, `Option Base` | Arrays that start at index 0, or QB mode |
| Type suffix on a use of a name, except `$` on a string builtin | WB4001, `Type suffix` | The variable's declared type |
| Assigning a whole array to another array | WB4001, `Array assignment` | A `For` loop that copies the elements |
| An initial value for a fixed-size array in `Dim` | WB4001, `Array initializer` | Assign the elements after the `Dim` |
| `AddressOf`, `Handles`, `Event`, `RaiseEvent`, `WithEvents` | WB4001, the word | Procedures and class members |
| `With`, `Using`, `SyncLock` | WB4001, the word | Plain statements, or a variable for the object |
| `Module`, `Namespace`, `Structure` | WB4001, the word | Top-level declarations, or a `Class` or a `Type` |
| `Friend`, `Shadows`, `Overloads`, `NotOverridable`, `WriteOnly` | WB4001, the word | The default access, or remove the word |
| A statement whose first argument begins with a parenthesis, such as `LOCATE (y) + 1, x` | WB1010 | Put the value in a variable first, or write `LOCATE y + 1, x` |

The WB1010 row does not apply to the point in parentheses of `PSET`, `PRESET`, `LINE`, `CIRCLE` and `PAINT`, which is
part of those statements.

Section [[compile-errors]] describes WB4001 and the other compile errors.
