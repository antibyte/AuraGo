---
id: compile-errors
title: Compile errors
summary: Every WB diagnostic with its message, a program that causes it, and the fix.
---

Before a program runs, WasBas checks all of it. Each problem the check finds is a *diagnostic*. This appendix lists
every diagnostic by its code. Each entry explains the cause, shows a short program that triggers the diagnostic, and
shows the corrected program. A few codes cannot come from an ordinary program, such as the internal errors; their
entries say when they appear.

## Reading a diagnostic

A diagnostic has a position, a severity, a code and a message. The WasBas IDE shows diagnostics in its problems list.
In text form, the error from the `Exit For` example in [[loops|Chapter 7]] reads:

```text
main.bas:5:19: error WB1020: 'Exit For' is not inside a For block
```

From left to right:

- `main.bas` is the file, and `5:19` the line and the column where the problem starts. Lines and columns count
  from 1.
- `error` is the severity.
- `WB1020` is the code. A code never changes from one version of WasBas to the next, so it always leads to the same
  entry in this appendix.
- The rest is the message, with names from your program filled in. Each entry below shows the message as a template,
  in which a word in braces, such as `{kind}`, stands for the part that is filled in.

In the IDE, the ? button next to a problem opens its entry here.

## Severities

Every code has a fixed severity:

- **Error.** The program cannot run until you fix the problem. Most codes are errors.
- **Warning.** The program compiles and runs, but part of it probably does not do what you meant. Examples are a
  variable that is never used, or a value that is rounded although you did not ask for it. Most warnings point at a
  real mistake, so fix them too.

## Code ranges

The number of a code tells you which part of the check found the problem:

| Codes | Found while | Typical problems |
|---|---|---|
| WB1001–WB1032 | reading the program text | invalid characters and literals, blocks without their end, `Exit` or `Continue` outside their block |
| WB2001–WB2016 | resolving names | undeclared or duplicate names, labels, the wrong number of arguments |
| WB2101–WB2132 | checking types | type mismatches, operators, conversions, arrays, constants, `For` and `For Each` loops |
| WB2201–WB2221 | checking classes | inheritance, interfaces, constructors, operators, enums, properties, lambdas, type arguments |
| WB2301 | expanding generics | an error inside one use of a generic class or function |
| WB2401–WB2404 | checking exceptions | `Throw`, `Catch`, and jumps into or out of `Try` blocks |
| WB3001–WB3204 | looking for likely mistakes | the warnings: unused variables, unreachable code, implicit rounding, `ByRef` aliasing |
| WB4001–WB4003 | checking the language level | features this version of WasBas does not support, the structure of modules |
| WB5001–WB5009 | checking limits | nesting depth, source size, program size, compile time |
| WB6002–WB6005 | loading the project | the `wasbas.json` file, the entry file, missing modules; WB6003 is a warning |
| WB9001–WB9003 | inside the compiler | a bug in WasBas; please report it together with the program that caused it |

## WB1020 {#wb-1020}

{{diagnostic WB1020}}

#### Cause
An `Exit` statement names a block that does not surround it. Each kind of `Exit` belongs inside its own block:

| Statement | Must stand inside |
|---|---|
| `Exit For` | a `For` or `For Each` loop |
| `Exit Do` | a `Do` loop |
| `Exit While` | a `While` loop |
| `Exit Sub` | a `Sub` |
| `Exit Function` | a `Function` |
| `Exit Select` | a `Select Case` block |
| `Exit Try` | a `Try` block |

The block may be several levels out: `Exit For` inside a `Do` loop that stands inside a `For` loop leaves the `For`
loop. The error usually follows an edit: a loop changed its kind, a `Sub` became a `Function`, or the `Exit` moved out
of its block. Here a `Sub` became a `Function` and kept its `Exit Sub`:

```basic error=WB1020
' A Sub became a Function, but it still leaves with Exit Sub
Function Half(n As Integer) As Integer
    If n < 0 Then Exit Sub
    Return n \ 2
End Function
Print Half(10)
```

#### Fix
Name the block that the statement stands in. A `Function` can be left with `Exit Function`, but `Return` with a
value is usually clearer, because it states the result:

```basic
' Return leaves the Function with a value
Function Half(n As Integer) As Integer
    If n < 0 Then Return 0
    Return n \ 2
End Function
Print Half(10)
```
```output
 5
```

## WB1021 {#wb-1021}

{{diagnostic WB1021}}

#### Cause
A `Continue` statement names a kind of loop that does not surround it. `Continue For` belongs inside a `For` or
`For Each` loop, `Continue Do` inside a `Do` loop, and `Continue While` inside a `While` loop. The loop may be several
levels out; `Continue` then goes on with the next pass of that loop. Only loops can be continued: `Continue` followed
by any other word, such as `Continue Sub`, is error WB1010 instead.

```basic error=WB1021
' The loop is a While loop, so Continue For has no loop to continue
Dim n As Integer
While n < 10
    n += 1
    If n Mod 2 = 0 Then Continue For
    Print n;
Wend
Print
```

#### Fix
Name the kind of loop that the statement stands in:

```basic
' Continue While goes back to the test of the While loop
Dim n As Integer
While n < 10
    n += 1
    If n Mod 2 = 0 Then Continue While
    Print n;
Wend
Print
```
```output
 1 3 5 7 9
```
