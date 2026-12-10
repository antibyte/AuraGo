---
id: errors
title: Errors and how programs stop
summary: Tell the kinds of errors apart, catch runtime errors with Try and Catch, read Err, and know what ends a program.
---

Every program meets errors sooner or later. A file is missing, a number is too big for its variable or an index points
past the end of an array. Some errors stop you before the program runs at all, and the compiler reports them. Others
appear while the program runs, and they stop the program on the spot. A third group you can catch and handle, so that
the program goes on. This chapter explains the three kinds, shows how to catch runtime errors with `Try` and `Catch`,
and lists what ends a program in WasBas.

## Three kinds of errors

A *compile error* is found before the program starts. Its code has the form WB followed by four digits, such as WB1010.
The compiler stops and does not run the program. The complete list is in [[compile-errors]].

A *runtime error* happens while the program runs. It has a number, such as 5 for "Illegal function call" or 11 for
"Division by zero". The program stops at the line where the error happens, and the output printed before that line
stays on the screen. The complete list is in [[runtime-errors]], and the table below gives the most common ones.

An *exception* is an error object that a program raises on purpose with `Throw`, or a runtime error that a program
catches with `Try`. Exceptions are the subject of chapter [[exceptions]], and this chapter shows the basic form.

The runtime errors of this manual have their own anchors, so the table can link to each one:

| Number | Message | Typical cause |
|---|---|---|
| [[rt3\|3]] | Return without GoSub | a `Return` in QB mode with no `GoSub` waiting for it |
| [[rt4\|4]] | Out of DATA | a `Read` past the last item of the `Data` statements |
| [[rt5\|5]] | Illegal function call | an argument out of range, such as a negative count |
| [[rt6\|6]] | Overflow | a value too big for its type, or a conversion out of range |
| [[rt7\|7]] | Out of memory | more memory needed than the run allows |
| [[rt9\|9]] | Subscript out of range | an array index outside its bounds |
| [[rt11\|11]] | Division by zero | `\` or `Mod` with a divisor of 0 |
| [[rt13\|13]] | Type mismatch | a value of the wrong type, such as text read into a number |
| [[rt28\|28]] | Out of stack space | procedure calls nested too deeply |
| [[rt52\|52]] | Bad file name or number | a file operation with an invalid name or number |
| [[rt53\|53]] | File not found | a file operation on a file that does not exist |
| [[rt62\|62]] | Input past end of file | an input operation after the end of the file |
| [[rt91\|91]] | Object variable not set | a member used on a variable that holds `Nothing` |
| [[rt1000\|1000]] | Unhandled exception | an exception that no `Catch` handled |

The earlier chapters already showed several of these errors. Error 5 came up with negative counts in chapter
[[strings]], error 13 with DATA in chapter [[data]], and error 6 with rounding in chapter [[math]].

## Catching a runtime error

A `Try` block runs its statements. If one of them fails with a runtime error, the program does not stop. It jumps to the
first `Catch` clause, and the code of that clause runs. After the clause the program goes on after `End Try`:

```syntax
Try
    *statements*
Catch
    *statements*
End Try
```

The next program divides with the backslash operator, which is integer division. Dividing by zero is a runtime error
11, so the `Catch` clause runs instead of stopping the program:

```basic title="Catching a division by zero"
' A backslash division by zero is runtime error 11; Catch handles it
Dim a As Integer = 10
Dim b As Integer = 0
Try
    Print a \ b
Catch
    Print "caught " & Err.Number & ": " & Err.Description
End Try
Print "program goes on"
```
```output
caught 11: Division by zero
program goes on
```

The bare `Catch` catches every error. Inside the clause, `Err` describes the error that was caught. `Err.Number` gives
its number and `Err.Description` its message.

`Err` belongs to the last caught error. Before any error has been caught, `Err.Number` is 0 and `Err.Description` is the
empty text:

```basic title="Err before any error"
' Before any error is caught, Err gives 0 and the empty text
Print "number: " & Err.Number
Print "[" & Err.Description & "]"
```
```output
number: 0
[]
```

### Catching a particular error

A `Catch` clause can name a type and a condition. The clause runs only when the error matches both. The type
[[runtimeerror]] is the class of runtime errors, and its `Number` field gives the number. The `When` part adds a
condition, and the first clause whose type and condition match runs:

```basic title="Catching a single error number"
' Only a subscript error (9) runs the first clause; other errors go on to the second
Dim scores(2) As Integer
Try
    scores(5) = 1
Catch e As RuntimeError When e.Number = 9
    Print "index error " & e.Number
Catch e As RuntimeError
    Print "some other error " & e.Number
End Try
Print "done"
```
```output
index error 9
done
```

The assignment to `scores(5)` is outside the bounds of an array of three elements, so it raises error 9. The first clause
matches, and the second clause is skipped.

### Finally runs every time

A `Finally` clause runs after the `Try` block and the `Catch` clauses, whether an error happened or not. It is the place
for cleanup code that must run on every path:

```basic title="Finally after a caught exception"
' The Finally clause runs whether or not an exception was raised
Try
    Print "working"
    Throw New Exception("stop here")
Catch ex As Exception
    Print "caught: " & ex.Message
Finally
    Print "cleanup"
End Try
Print "done"
```
```output
working
caught: stop here
cleanup
done
```

The `Throw` statement raises an exception that the program chooses to raise, and the `Catch` clause receives it. Its
`Message` is the text that was passed to `New`. For an exception of this kind, `Err.Number` gives 1000, the number
of the unhandled-exception error, because no runtime error was involved.

## What Err is and is not

`Err` is read-only. Its `Number` and `Description` describe the last caught exception, and a program cannot change them.
Assigning to them is an error, WB2003. `Err` has no other members, so a name such as `Err.Message` is WB2122.

```basic error=WB2003 title="Assigning to Err"
' Mistake: Err describes the last error and cannot be changed
Try
    Print 1 \ 0
Catch
    Err.Number = 5
End Try
```

```basic error=WB2122 title="A member Err does not have"
' Mistake: Err has Number and Description only; use e.Message for an exception
Try
    Print 1 \ 0
Catch
    Print Err.Message
End Try
```

## Division and overflow

Not every bad number is an error. Division by zero depends on the operator. The `/` operator gives a special value, `Inf`
for a positive number and `-Inf` for a negative one, and `NaN` for zero divided by zero. The program keeps running:

```basic title="Floating-point division by zero"
' The / operator gives Inf or NaN instead of an error
Print "one over zero: " & (1 / 0)
Print "minus one over zero: " & (-1 / 0)
Print "zero over zero: " & (0 / 0)
```
```output
one over zero: Inf
minus one over zero: -Inf
zero over zero: NaN
```

The backslash operator `\` divides whole numbers, and [[Mod]] gives the remainder. A divisor of 0 in either one is runtime
error 11, as the next example shows:

```basic runtime-error=11 title="Integer division by zero"
' The backslash operator stops the program on a zero divisor
Dim total As Integer = 7
Dim parts As Integer = 0
Print "start"
Print total \ parts
Print "never reached"
```
```output
start
```

An integer overflow wraps around by default. The number after the largest `Integer` is the smallest one, so the next
program prints a negative number instead of stopping:

```basic title="Integer overflow wraps around"
' Without Option Checked, an Integer wraps around from its largest value to its smallest
Dim n As Integer = 2147483647
n = n + 1
Print n
```
```output
-2147483648
```

`Option Checked On` changes that. The overflow then stops the program with error 6, as the next example shows. The same
setting is available in the project file, as the `checked` option in chapter [[modules]] describes:

```basic runtime-error=6 title="Overflow with Option Checked"
' With Option Checked On, an Integer overflow is runtime error 6
Option Checked On
Dim n As Integer = 2147483647
Print "before"
n = n + 1
Print n
```
```output
before
```

## What ends a program

Several things end a program, and they differ in whether a `Try` block can catch them.

The `End` statement stops the program at once. It can take a number, which becomes the exit code of the program. Nothing
after `End` runs:

```basic title="End stops the program"
' End stops at once and sets the exit code to 3; the last line never runs
Print "before"
End 3
Print "after"
```
```output
before
```

The `Stop` statement does nothing in this version of WasBas, and the program goes on past it:

```basic title="Stop does nothing"
' In this version, Stop is a no-op, and the program continues
Print "a"
Stop
Print "b"
```
```output
a
b
```

A program that reaches the end of its last statement ends normally. A program that runs longer than its run limits, or
that prints more output than the limit allows, also ends. Those limits belong to the environment that runs the program,
and so do the limits on frames and on the number of steps. A `Try` block cannot catch `End`, `Stop` or any of those
limits.

The two most serious runtime errors cannot be caught either. A stack overflow, error 28, happens when procedure calls
nest too deeply, and an out-of-memory condition, error 7, happens when the program needs more memory than the run allows.
Both stop the program at once:

```basic runtime-error=28 title="Calls nested without end"
' Spin calls itself forever; the call stack runs out and the program stops with error 28
Sub Spin()
    Spin()
End Sub
Print "start"
Spin()
```
```output
start
```

An exception that no `Catch` clause handles is an unhandled exception. It stops the program with runtime error 1000:

```basic runtime-error=1000 title="An uncaught exception"
' Throw with no Catch around it stops the program with runtime error 1000
Print "before"
Throw New Exception("bad input")
Print "after"
```
```output
before
```

## Null references

A variable of a class type that has not been given an object holds `Nothing`. Using a member of such a variable is error
91, "Object variable not set". The next program declares a `Box` without creating one:

```basic runtime-error=91 title="A member of Nothing"
' A variable that has no object yet holds Nothing; calling a member fails with 91
Class Box
    Public Sub Show()
        Print "box"
    End Sub
End Class
Dim b As Box
Print "start"
b.Show()
```
```output
start
```

## Common mistakes

Three mistakes account for most of the trouble with errors. The first is catching the error with a clause that is too
broad. A bare `Catch` takes every error, including the ones you did not expect, so it can hide a real bug. Use a typed
clause with a `When` condition when you know which error to expect, as the clause for error 9 did above.

The second mistake is expecting `Err` to keep a value after the `Catch` clause. `Err` describes the last caught error,
and the next error replaces it. Copy the number or the message into your own variable in the clause, when you need it
later.

The third mistake is expecting every bad value to be an error. Floating-point division by zero gives `Inf` and `NaN`, and
an integer overflow wraps around unless `Option Checked On` is set. Check such values in your program when a wrong result
would matter.

The fourth mistake is trying to catch a stack overflow or a time limit. Such an error cannot be caught, so the fix is to
prevent it: avoid unbounded recursion, and check the size of input before a long loop.

Programs written for the QBASIC dialect use `On Error` and `Resume`. They work only in QB mode, which `'$DIALECT: QB` on
line 1 selects. [[On]], [[Resume]], [[Erl]] and [[Error]] describe them. In a file of the default dialect, `On Error` is
error [[WB4004]], and `Try` and `Catch` handle the errors.

## Summary

- Compile errors are WB codes and stop the program before it runs. Runtime errors have numbers and stop it while it runs.
- `Try` and `Catch` handle runtime errors and exceptions. `Finally` runs on every path, and `Catch e As RuntimeError
  When` selects the errors to handle.
- `Err.Number` and `Err.Description` describe the last caught error. Before any error, they are 0 and the empty text.
  They are read-only.
- `/` gives `Inf` or `NaN` for a zero divisor, and `\` and [[Mod]] raise error 11.
- Integer overflow wraps around unless `Option Checked On` is set, and then it raises error 6.
- `End` stops the program and sets its exit code. `Stop` does nothing in this version.
- Stack overflow (28) and out of memory (7) cannot be caught, and neither can the run limits.
- An uncaught exception stops the program with error 1000. A member of `Nothing` raises error 91.

## Exercises

1. Write a `Try` block that divides 100 by a variable holding 0 with `\`. Catch the error and print `could not divide`.
2. Store the numbers 4, 0 and 2 in an array of three elements. Loop over the array, and in each pass try to print 8 \ the
   element. Print the error number, and continue with the next element. Use a `Catch` clause in each pass.
3. Write a program that prints `working`, then throws an exception and catches it. In the `Finally` clause print `closed`.
   Print `after` as the last line.
4. Show that `/` by zero does not stop a program. Print the result of `1 / 0` in a sentence.
5. Write a program that prints three lines, then calls `End 0`. Add a line after `End` that never runs, and explain in the
   solution why it does not appear in the output.

## Solutions

### Exercise 1

The divisor is a variable, so the division is not checked by the compiler. The error comes at run time, and the `Catch`
clause handles it:

```basic title="Solution 1: a caught division"
' Catch a division by zero and print a message instead of stopping
Dim divisor As Integer = 0
Try
    Print 100 \ divisor
Catch
    Print "could not divide"
End Try
```
```output
could not divide
```

### Exercise 2

Each pass has its own `Try` block. A failed division prints the error number, and the loop goes on with the next element:

```basic title="Solution 2: errors inside a loop"
' Each pass catches its own error, so the loop goes on after a failure
Dim values(2) As Integer
values(0) = 4
values(1) = 0
values(2) = 2
Dim i As Integer
For i = 0 To 2
    Try
        Print 8 \ values(i)
    Catch
        Print "error " & Err.Number & " at index " & i
    End Try
Next
```
```output
 2
error 11 at index 1
 4
```

The first pass prints 2, the second fails with error 11, and the third prints 4. A failed pass does not stop the loop.

### Exercise 3

The exception is raised inside the `Try` block, the `Catch` clause prints its message, and the `Finally` clause runs last
before the program goes on:

```basic title="Solution 3: exception and Finally"
' Throw, catch and clean up in Finally
Try
    Print "working"
    Throw New Exception("failure")
Catch ex As Exception
    Print "caught " & ex.Message
Finally
    Print "closed"
End Try
Print "after"
```
```output
working
caught failure
closed
after
```

### Exercise 4

The division does not raise an error, so the sentence prints the result as the text `Inf`:

```basic title="Solution 4: division by zero gives Inf"
' The / operator returns Inf and the program keeps running
Print "the result of 1 / 0 is " & (1 / 0)
Print "the program is still running"
```
```output
the result of 1 / 0 is Inf
the program is still running
```

### Exercise 5

`End 0` stops the program before the last line, so only the three lines before it print. The exit code is 0:

```basic title="Solution 5: End stops the program"
' End 0 stops the program; nothing after it runs
Print "one"
Print "two"
Print "three"
End 0
Print "never shown"
```
```output
one
two
three
```

The line after `End` is never reached. `End` leaves the program at once, and the statement that follows it is not run.
