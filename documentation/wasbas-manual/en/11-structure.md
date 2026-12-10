---
id: structure
title: Structure of a program
summary: Lines, statements, comments, continuation, options, the entry file, and how a program ends.
---

A WasBas program is a text file made of lines. Each line holds one statement, or several statements separated by
colons. This chapter describes the shape of that text: how the parser splits lines into statements, which characters
start comments, how a long statement continues over several lines, where the `Option` statements may stand, which file
starts the program, and how `End` and `Stop` finish a run. Later chapters describe the statements themselves. The
statements in this chapter are the ones that frame every program.

## Lines and statements

A statement ends at the end of its line. A line may hold up to 10000 characters, and a source file may be up to 2 MiB. A project may contain up to 200
files. Both limits are checked before the program runs, so a file that exceeds them stops with an error and nothing
else happens.

```syntax
statement [: statement ...]
```

A colon joins two statements on one line. Colons are useful for short groups of statements, such as a counter and its
start value. Long blocks belong on separate lines, because the reader sees the structure more easily there.

```basic title="Colons and comments"
' Statements on one line are separated by colons
Dim a As Integer: Dim b As Integer
a = 1: b = 2: Print a + b
REM This line is a comment that starts with the keyword REM
Print "sum"; a + b ' an apostrophe starts a comment at the end of a line
```
```output
 3
sum 3
```

Blank lines are allowed anywhere, and a line that holds only a comment counts as blank. Keywords are not case
sensitive, so `print`, `PRINT` and `Print` are the same statement. This manual writes keywords with a capital first
letter.

## Comments

Three forms make a comment. An apostrophe starts a comment that runs to the end of the line. The keyword `REM` starts
a comment that also runs to the end of the line. A block comment starts with `/'` and ends with `'/`. It may span
several lines and may sit in the middle of a line.

```basic title="Three kinds of comment"
/' This block comment
   covers two lines '/
REM A line that starts with REM
Print "after the block"  ' a trailing comment
```
```output
after the block
```

A block comment that is never closed is reported as WB1005.

> [!TIP]
> Use an apostrophe for ordinary notes. Keep block comments for paragraphs that you want to hide for a while, and
> remember that `/'` inside a string is plain text.

### Metacommands

A line whose only content is `'$` followed by a name is a metacommand. It is an instruction to the compiler, not a
comment. This build knows three metacommands:

- `'$DYNAMIC` and `'$STATIC` are accepted and ignored. They have no effect on the program.
- `'$DIALECT: DEFAULT` and `'$DIALECT: MODERN` select the dialect that this manual describes.
- `'$DIALECT: QB` selects QB mode, the QBasic dialect of WasBas. A file in QB mode may also use the classic QBasic
  forms, such as `GoSub`, `On Error`, `DEFINT` and type suffixes on names. Appendix [[differences]] lists them.

A `'$DIALECT` line must be line 1 of its file, with a colon before the dialect. On any other line it is WB1034, and a
missing colon or an unknown dialect is WB1010. The manifest of a project can choose QB mode for all its files, as
[[modules]] describes. Any other name after `'$` is reported as WB1006, and in QB mode `'$INCLUDE` is WB4103. A
metacommand must stand alone on its line, so
`Print 1 '$DYNAMIC` is an ordinary comment.

> [!QBASIC]
> QBasic programs often start with `DEFINT` or `'$DYNAMIC`. Such a program can run in QB mode, where `DEFINT` and the
> type suffixes on names work. In the default dialect, declare each variable with `As`, and see [[types]] for the types
> and suffixes that WasBas uses.

## Continuing a line

A statement that is too wide for one line may continue on the next line. End the first line with an underscore. The lexer joins the
two lines as if they were one. The underscore must be the last thing on the line.

```basic title="Continuing a long statement"
Dim total As Integer
total = 1 + 2 + _
        3 + 4
Print "total is " & _
      total
```
```output
total is 10
```

Inside brackets a line break does not end the statement, so the continuation is often not needed there. Parenthesized
arguments and array literals may span lines without an underscore. The underscore is still the clearest sign to a
reader.

## Option statements

Option statements set rules for the whole program. This build knows two of them:

```syntax
Option Explicit On | Off
Option Checked On | Off
```

`Option Explicit` controls whether a variable must be declared before it is used. It is On by default. With `Option
Explicit On` an undeclared name is reported as WB2001. With `Option Explicit Off` an undeclared name becomes a `Double`
variable, as described in [[types]].

`Option Checked` controls what happens when an `Integer` or `Long` result overflows. It is Off by default, so the value
wraps around. With `Option Checked On` the overflow raises runtime error 6. The detailed rules are in [[operators]] and
[[types]].

```basic error=WB2001
Option Explicit On
count = 1
Print count
```

An Option statement must come before the other statements of the entry file. A comment or a blank line before it is
allowed. An Option statement that appears after other code is reported as WB1026. Any other option name, such as
`Option Strict On`, is reported as WB1025. In QB mode, `Option Base 0` and `Option Base 1` set the lowest index of
arrays. In a file of the default dialect, `Option Base` is WB4004.

```basic error=WB1026
Print "hello"
Option Checked On
```

```basic error=WB1025
Option Strict On
Print "hello"
```

Only the Option statements of the entry file take effect. An Option statement in another file of a project is ignored.
A project manifest may also set the checked and explicit options. The manifest is described in the chapter on
modules, [[modules]].

## The entry file

A program starts in one file, which is called the entry file. The rule for choosing it is fixed:

1. The `entry` field of the project manifest `wasbas.json`, if the manifest sets one.
2. Otherwise `src/main.bas`, if that file exists.
3. Otherwise `main.bas`, if that file exists.
4. Otherwise the only `.bas` file of the project.
5. If none of these applies, the project has no entry file. The rule returns an empty path.

The statements at the top level of the entry file run from the first line to the last, unless `End` or the end of the
program stops them earlier. Subs and Functions declared in the file are available to the top-level statements no matter
where they stand. A program does not need a `Main` procedure. You may still wrap the start of a program in a Sub and
call it from the top, as the chapter on procedures shows in [[procedures]].

## Ending a program

A program ends when the last statement of the entry file has run. `End` stops it at once, from any place in the
program, including inside a procedure. It may be followed by an exit code, which is a number expression:

```syntax
End [code]
```

```basic title="Stopping with End"
Print "before"
End 3
```
```output
before
```

The output shows only the text. The code 3 becomes the exit code of the process, and a script that started the program
can read it. A plain `End` gives the exit code 0.

`Stop` is part of the language, and the parser accepts it, but this build generates no code for it. The statement does
not pause the program and does not end it.

```basic title="Stop does nothing in this build"
Print "one"
Stop
Print "two"
```
```output
one
two
```

Code that follows an `End` with no label in between cannot run. The checker reports it as WB3002, a warning. Code after a label
is reachable again when a `GoTo` jumps to that label, as [[control-flow]] shows.

## Lines that need QB mode

`GoSub`, `Return` used with `GoSub`, the `On … GoTo` and `On … GoSub` forms, and `On Error` are QBasic forms. They work
only in QB mode, which `'$DIALECT: QB` on line 1 selects. In a file of the default dialect, the parser reports each of
them as WB4004, "only available in QB mode". The keywords reserved for later versions, such as `With`, `Module` and
`Structure`, are WB4001, "not supported in this version of WasBas". The control chapter, [[control-flow]], gives the
alternatives in the default dialect.

```basic error=WB4004
GoSub Greet
Print "back"
End
Greet:
Print "hello"
Return
```

## Summary

- A statement ends at the end of its line. Colons join statements on one line.
- Comments start with an apostrophe or the keyword `REM`. Block comments run from `/'` to `'/`.
- A line ends with an underscore to continue the statement on the next line.
- The metacommands `'$DYNAMIC` and `'$STATIC` do nothing, and `'$DIALECT: QB` on line 1 selects QB mode.
- `Option Explicit` and `Option Checked` must come before the other statements of the entry file.
- The entry file is chosen by the manifest, by `src/main.bas`, by `main.bas`, or by the only `.bas` file.
- `End` with an optional code stops the program at once. `Stop` generates no code in this build.
- `GoSub`, `On … GoTo` and `On Error` need QB mode and are WB4004 elsewhere. The reserved words are WB4001.

## Common mistakes

Most mistakes in the structure of a program are caught by the checker before the run starts. The examples below show
the error codes you will meet. Each one is a small, complete program that fails.

```basic error=WB1020
' Exit Sub only makes sense inside a Sub, so this top-level use is an error
Exit Sub
```

```basic error=WB2001
Option Explicit On
' total is never declared with Dim
total = total + 1
Print total
```

```basic error=WB1006
'$ALIGN
Print "hello"
```

## Exercises

1. Write a program that prints `Hello` and `World` on one line, using a colon to join the two `Print` statements.
2. Write a `Print` statement whose text is built from three string pieces joined with `&`, spread over three lines with
   underscores.
3. Add a block comment that covers two lines above a `Print` statement, and check that the program still prints only
   the `Print` output.
4. Find the mistake in this program and write the corrected version: `Print "a"` followed by `Option Explicit Off`.
5. Write a program that prints `start`, ends with `End 2`, and explain in one sentence where the exit code appears.

## Solutions

### Exercise 1

```basic title="Hello and World on one line"
Print "Hello": Print "World"
```
```output
Hello
World
```

### Exercise 2

```basic title="One long string"
Print "Wasm " & _
      "BASIC " & _
      "rules"
```
```output
Wasm BASIC rules
```

### Exercise 3

```basic title="A block comment over two lines"
/' This block comment
   covers two lines '/
Print "shown"
```
```output
shown
```

### Exercise 4

The option statement comes after a statement, so it is reported as WB1026. The fix moves it to the top.

```basic title="The option moved to the top"
Option Explicit Off
Print "a"
```
```output
a
```

### Exercise 5

```basic title="Start and End 2"
Print "start"
End 2
```
```output
start
```

The text `start` is written to the output, and the process ends with exit code 2. The output block cannot show the exit
code.
