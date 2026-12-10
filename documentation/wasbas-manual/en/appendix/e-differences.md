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
`On Error`, `Resume` and `Option Base`. The rest of this appendix describes the default dialect.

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
top-level variable without it, as the first example of [[procedures]] shows.

The `STATIC` statement in QBasic takes no initial value. In WasBas, a `Static` variable takes a constant as its initial
value.

### Screen, sound and time

QBasic chooses a screen mode with a number, as in `SCREEN 12`. WasBas has no numbered modes. `Screen` takes a size in pixels,
as in `Screen 320, 180`, and [[screen]] describes the sizes that are allowed.

> [!QBASIC]
> QBasic chooses a screen mode with a number, as in `SCREEN 12`. WasBas has no numbered modes. `Screen` takes a size in pixels,
> and `ScreenWidth` and `ScreenHeight` describe the graphics screen. The `Width` statement is different: it sets the number of
> columns of the text console, 40 or 80.

QBasic has no `Flip`. Smooth animation there needs a second screen page and `PCOPY`. In WasBas, `Flip` shows the frame
that has been drawn, as [[drawing]] describes. QBasic games usually check the time with `TIMER` and draw on a second screen
page. WasBas uses `FixedStep` and `Flip` for the same purpose.

QBasic's `SLEEP` counts seconds, not milliseconds. `SLEEP 1` waits one second in QBasic and one millisecond in WasBas.

QBasic's `SOUND` takes its length in clock ticks, not milliseconds, and it has no wave argument. WasBas's `Sound` takes
milliseconds and an optional wave. QBasic has `SOUND freq, duration` and `BEEP`. WasBas has the same two ideas as `Sound`
and `Beep`, but a tone is queued, and the program goes on at once. `LoadSound` and `PlaySound` have no QBasic counterpart.

### Keyboard

QBasic reads the keyboard with `INKEY$`, which returns the character or the two-character code of an extended key. WasBas
has `InKey` for this, and its codes match the QBasic codes of the arrow and function keys. QBasic has no `KeyDown`; WasBas
adds it, and it reads the keys by the `KEY_` constants that [[keys-colors]] lists.

### Text

QBasic's `STR$` puts a leading space before a positive number. WasBas's `Str` does not add one.

> [!QBASIC]
> QBasic's `STR$` puts a leading space before a positive number. WasBas's `Str` does not add one.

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

## Not supported in this version

These features are read by the checker and reported with WB4001 or WB4004. The program stops at the compile error and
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

Section [[compile-errors]] describes WB4001 and the other compile errors.
