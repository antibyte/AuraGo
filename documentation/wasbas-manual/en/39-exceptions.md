---
id: exceptions
title: Exceptions
summary: Catch runtime errors and your own exceptions with Try, Catch, When and Finally, throw exceptions with Throw, and learn which errors cannot be caught.
---

A program that is correct in every case still meets errors that it cannot prevent: a file is missing, a list is empty, a number is divided by zero. An *exception* is the way a program receives such an error at the place where it can deal with it, instead of stopping. A `Try` block runs statements that may fail. A `Catch` block runs when the statements fail, and a `Finally` block runs in every case, whether the statements failed or not. You raise your own exceptions with `Throw`, and you can define your own kinds of exception as classes.

This chapter covers the `Try`, `Catch`, `When`, `Finally` and `Throw` statements, the prelude classes `Exception` and `RuntimeError`, and the errors that no `Catch` can receive. Chapter [[errors]] describes the error messages that the runtime shows when no handler exists, and chapter [[classes]] describes the classes that the custom exceptions of this chapter are built from. The runtime errors that a `Try` block receives are the numbers that the chapter [[errors]] lists.

## Why exceptions

Without exceptions, a program checks every step that can fail. The next program divides numbers from a list, and it skips the zero by testing it first:

```basic title="Checking before the division"
Dim values() As Integer = {4, 0, 2}
Dim i As Integer
For i = 0 To 2
    If values(i) = 0 Then
        Print "skip zero"
    Else
        Print 12 \ values(i)
    End If
Next
```
```output
 3
skip zero
 6
```

That works because the program knows which value is dangerous. When the danger is hidden in a called procedure, a test in the caller is not enough. An exception lets the failure travel up to a `Catch` that knows what to do.

## Try and Catch

A `Try` block holds the statements that may fail. A `Catch` clause follows it and names the kind of exception it receives:

```syntax
Try
    *statements*
Catch *name* As RuntimeError
    *statements*
End Try
```

When a statement in the `Try` block fails, the rest of the block is skipped and the `Catch` block runs. The next program divides by zero inside the `Try` block, and the `Catch` block reports it:

```basic title="Catching a division by zero"
Dim d As Integer
Try
    Print "before"
    Print 10 \ d
    Print "never printed"
Catch e As RuntimeError
    Print "caught " & e.Number & ": " & e.Message
End Try
Print "after the Try"
```
```output
before
caught 11: Division by zero
after the Try
```

The statement `Print 10 \ d` raised runtime error 11. The `Catch` clause received the error as the variable `e`, which has the type `RuntimeError`. The program then continued after `End Try`. The statement `Print "never printed"` did not run.

`RuntimeError` is a class from the prelude. It has a `Number`, which is the runtime error number, and a `Message`, which is the text of the error. Both are read-only.

### A Catch without a name

A `Catch` may leave out the name and the type. It then receives every exception, and it cannot read the exception. Use it only when the handler does not need the details:

```basic title="A Catch that does not name the exception"
Dim d As Integer
Try
    Print 10 \ d
Catch
    Print "something went wrong"
End Try
```
```output
something went wrong
```

## Your own exceptions

A class that inherits `Exception` is a custom exception. The prelude class `Exception` has the read-only property `Message`, and a `Sub New` that takes the message. Your class calls `MyBase.New` with the message, and then it can be thrown:

```basic title="A custom exception class"
Class BadInput
    Inherits Exception
    Sub New(text As String)
        MyBase.New(text)
    End Sub
End Class

Sub Check(n As Integer)
    If n < 0 Then Throw New BadInput("negative: " & n)
    Print "ok " & n
End Sub

Try
    Check(4)
    Check(-2)
    Print "never printed"
Catch e As BadInput
    Print "caught " & e.Message
End Try
```
```output
ok 4
caught negative: -2
```

`Throw New BadInput("negative: " & n)` creates the exception and throws it. The `Catch e As BadInput` clause receives only exceptions of the class `BadInput`, or of a class that inherits from it.

A `Catch` clause receives its exception when the type of the exception matches the type of the clause. The types are tested in the order in which the clauses are written. A `Catch e As Exception` clause after the others receives every exception that the earlier clauses did not, because each class inherits from `Exception`.

## Several Catch clauses and When

A `Try` block may have several `Catch` clauses. Each one has a type. The first clause whose type matches receives the exception. A `When` condition adds a test that the exception must also pass. The next program has two clauses for runtime errors, and it sends the errors to different handlers:

```basic title="Two Catch clauses with When"
Function Describe(n As Integer) As String
    Dim d As Integer
    Dim q As Integer
    Dim a(1) As Integer
    Try
        If n = 1 Then q = 10 \ d
        If n = 2 Then a(5) = 1
        Return "fine"
    Catch e As RuntimeError When e.Number = 11
        Return "division by zero"
    Catch e As RuntimeError
        Return "runtime error " & e.Number
    End Try
End Function

Print Describe(0)
Print Describe(1)
Print Describe(2)
```
```output
fine
division by zero
runtime error 9
```

Calling `Describe(2)` raised runtime error 9 inside the `Try` block. The first clause has a `When` test that fails for number 9, so the second clause receives the error. The `Return` statements in the handlers end the function, and the `Finally` section of the next example shows how a `Return` interacts with the clean-up code.

> [!QBASIC]
> QBasic has `ON ERROR GOTO` and `RESUME`, which run code at a label after an error. WasBas uses `Try`, `Catch` and `End Try` instead, and the handler is a block of statements, not a jump to a label. Code in the `Catch` block continues after `End Try`.

## Finally

A `Finally` block runs after the `Try` block, whether the block finished, failed or left early with `Exit`, `Continue` or `Return`. It is the place for clean-up, such as closing a file or resetting a counter. The next program runs the clean-up in each of three cases:

```basic title="Finally runs on every path"
Dim trace As String
Function Early(n As Integer) As Integer
    Try
        If n > 0 Then Return n * 2
        trace &= "[body]"
    Finally
        trace &= "[fin " & n & "]"
    End Try
    Return -1
End Function

Dim r As Integer
r = Early(3)
Print r & " " & trace
trace = ""
r = Early(0)
Print r & " " & trace
```
```output
6 [fin 3]
-1 [body][fin 0]
```

With `n = 3`, the `Return` runs first, and the `Finally` block runs before the function returns the value 6. With `n = 0`, the body runs to its end, then the `Finally` block runs, and the statement after `End Try` returns -1.

A `Finally` block may not leave with a `Return`, `Exit` or `Continue` statement. The compiler reports [[WB2404]] for that, as the common mistakes section shows.

The next example shows `Finally` with a `Try` block that is left by `Continue For`. The loop still runs the clean-up for each pass:

```basic title="Finally with Continue and Exit"
Dim trace As String
Dim i As Integer
For i = 1 To 5
    Try
        If i = 2 Then Continue For
        If i = 4 Then Exit For
        trace &= "<" & i & ">"
    Finally
        trace &= "f" & i
    End Try
Next
Print trace & " i=" & i
```
```output
<1>f1f2<3>f3f4 i=4
```

Pass 2 ran its clean-up before `Continue For` moved to the next pass. Pass 4 ran its clean-up before `Exit For` left the loop, so `i` is 4 after the loop.

## Releasing a resource with Using

A `Using` block keeps the acquired object and calls its parameterless `Dispose` method once on the way out.
This includes normal completion, `Return`, leaving a loop and exceptions. You can also write `Using existing` for
an object you already have. A `Nothing` reference needs no cleanup. When a declaration lists several resources,
acquisition runs from left to right. Cleanup runs in reverse order, including when a later acquisition fails.

```basic title="Cleanup on return"
Class Resource
    Public Sub Dispose()
        Print "closed"
    End Sub
End Class
Function ReadValue() As Integer
    Using handle As New Resource()
        Return 42
    End Using
End Function
Print ReadValue()
```

The program prints `closed` before it prints `42`. Keep the cleanup code in `Dispose` so every exit follows the
same rule.

## Nested handlers and Throw

An exception that no handler in the current procedure receives travels up to the caller. The procedure's `Finally` blocks run on the way, and the caller's `Catch` clauses are tried. A bare `Throw` inside a `Catch` block raises the same exception again, so the outer handler gets the original error:

```basic title="Rethrowing to an outer handler"
Sub Inner()
    Dim d As Integer
    Print 1 \ d
End Sub

Sub Middle()
    Try
        Inner()
    Catch e As RuntimeError
        Print "middle saw " & e.Number
        Throw
    End Try
End Sub

Try
    Middle()
Catch e As RuntimeError
    Print "outer saw " & e.Message
End Try
```
```output
middle saw 11
outer saw Division by zero
```

`Throw` without an expression is allowed only inside a `Catch` block. Outside one, the compiler reports [[WB2402]].

`Throw` with an expression raises any object of a class that inherits `Exception`. The next program creates the exception with `New` and checks that the program recovered from the first error:

```basic title="Throw with a new exception"
Dim attempts As Integer
Try
    attempts += 1
    Throw New Exception("first try failed")
Catch e As Exception
    Print e.Message & " after " & attempts & " attempt"
End Try
```
```output
first try failed after 1 attempt
```

`Exception` is the base class of every exception, so a `Catch e As Exception` clause receives the program's own exceptions and the runtime errors alike. A runtime error is a `RuntimeError`, which inherits from `Exception`.

### Throwing an empty variable

A `Throw` of an object variable that holds nothing raises runtime error 91, "Object variable not set", so the error is a runtime error and a `RuntimeError` clause receives it:

```basic title="Throwing Nothing"
Dim none As Exception
Try
    Throw none
Catch e As RuntimeError
    Print "error " & e.Number & " " & e.Message
End Try
```
```output
error 91 Object variable not set
```

## Errors that cannot be caught

Some errors stop the program at once. No `Catch` clause receives them, and a `Finally` block does not run. These errors are:

- error 7, "Out of memory", which a string of more than 16,777,216 code units raises, and other allocations that do not fit;
- error 28, "Out of stack space", for a recursion that goes too deep;
- the `End` and `Stop` statements, which end the program on purpose;
- the limits of the run, such as the step count and the time limit of the host, which are described in chapter [[performance]].

Because a `Catch` clause cannot receive these errors, do not write a `Try` block around a loop that might use all the memory and rely on a handler. Limit the size of the data instead.

## Uncaught exceptions

When an exception reaches the top of the program with no handler, the program stops with the error. For a `RuntimeError` the error is the runtime error number, and for your own exception the error is number 1000. The following program stops after a `Finally` block has run:

```basic runtime-error=1000 title="An exception nobody catches"
Sub Launch(code As Integer)
    Try
        Print "countdown " & code
        If code > 2 Then
            Print "abort"
            Throw New Exception("launch aborted")
        End If
    Finally
        Print "pad cleared"
    End Try
End Sub

Launch(1)
Launch(3)
Print "never printed"
```
```output
countdown 1
pad cleared
countdown 3
abort
pad cleared
```

The statement `Print "never printed"` did not run. The `Finally` block ran in both calls, and then the exception stopped the program with error 1000 at the `Throw` line.

> [!NOTE]
> The text of the message that the IDE shows for error 1000 can differ from the headless run. The program stops either way, and the error number is the same.

## Common mistakes

### An empty Try

A `Try` must have a `Catch` clause or a `Finally` block. A `Try` with neither has nothing to do, and the compiler reports [[WB1013]]:

```basic error=WB1013 title="A Try with no Catch and no Finally"
Dim d As Integer
Try
    Print 10 \ d
End Try
```

Add a `Catch` clause, or a `Finally` block when the statements need clean-up only.

### A Throw of a class that is not an exception

`Throw` raises objects of classes that inherit `Exception`. A class that does not inherit it is not an exception, and the compiler reports [[WB2401]]:

```basic error=WB2401 title="Throwing a class that is not an exception"
Class Oops
    Public Note As String
End Class

Throw New Oops()
```

Write `Inherits Exception` in the class, and call `MyBase.New` in its constructor.

### A bare Throw outside a Catch

A `Throw` with no expression rethrows the exception that the `Catch` block is handling. Outside a `Catch` block there is nothing to rethrow, and the compiler reports [[WB2402]]:

```basic error=WB2402 title="A bare Throw outside a Catch"
Print "start"
Throw
```

### A Return inside a Finally

A `Finally` block may not leave the procedure. The `Return` below would replace the value of the `Try` block, so the compiler reports [[WB2404]]:

```basic error=WB2404 title="A Return inside a Finally block"
Function Value() As Integer
    Try
        Return 1
    Finally
        Return 2
    End Try
End Function
```

Move the clean-up out of the `Finally` block, or keep the value in a variable and return it after `End Try`.

### A When test that does not match

A `When` test that is False for the error leaves the `Catch` clause unused, and the error travels on. The next program divides by zero, and its handler is for error 9 only. The error is not handled, so the program stops with error 11:

```basic runtime-error=11 title="A When test that does not match"
Dim d As Integer
Try
    Print "dividing"
    Print 10 \ d
Catch e As RuntimeError When e.Number = 9
    Print "index problem"
End Try
Print "never printed"
```
```output
dividing
```

Catch only the errors you can handle, and give a handler a `When` test that says which errors it handles. A handler that catches everything and does nothing hides the cause of the error.

### An error inside the Finally block

An error raised inside a `Finally` block is not caught by the `Catch` clauses of the same `Try`. Keep the clean-up block short and free of operations that can fail.

## Summary

- `Try` holds the statements that may fail. A `Catch` clause receives the exception when its type matches, and a `When` condition adds a test.
- `RuntimeError` is the class of runtime errors, with the read-only properties `Number` and `Message`.
- A class that inherits `Exception` is a custom exception. Its constructor calls `MyBase.New` with the message.
- `Finally` runs on every path out of its `Try` block, including `Exit`, `Continue` and `Return`. It may not leave with `Return`, `Exit` or `Continue`.
- `Throw` raises an exception. A bare `Throw` inside a `Catch` rethrows the exception that the handler received.
- Errors 7 and 28, and the `End` and `Stop` statements, cannot be caught. An uncaught custom exception stops the program with error 1000.

## Exercises

1. Write a function `SafeDiv(a As Integer, b As Integer) As String` that returns the quotient as text, or the text "undefined" when `b` is zero, using a `Try` block and a `Catch` clause. Print the results for 12 and 4, and for 12 and 0.
2. Write a custom exception class `TooLarge` that inherits `Exception`. Write a `Sub Store(n As Integer)` that throws `TooLarge` with the message "too large: " followed by n when n is greater than 100, and otherwise prints "stored". Call `Store` with 5 and 500 inside a `Try` block with a `Catch` clause for `TooLarge`.
3. Write a `Function Lookup(i As Integer) As Integer` that reads an element of a 3-element array with the index `i`, and returns -1 when the index is outside the array. Use a `Try` block with a `Catch` clause for `RuntimeError` that uses a `When` test for error 9. Print the results for index 1 and index 7.
4. Write a `Finally` block that prints "cleanup" and runs when a `For` loop leaves early with `Exit For`. Use the loop from 1 to 10, and exit when the loop variable is 3. Print the loop variable after the loop.
5. Write a program that calls a `Sub` which divides by zero, catches the error in the `Sub` with a `Catch` clause that prints the number, and then rethrows the error with a bare `Throw`. In the caller, catch it again and print "main saw" with the number.

## Solutions

### Exercise 1

The `Try` block returns the quotient. The `Catch` clause returns the fallback:

```basic title="Solution 1: a safe division"
Function SafeDiv(a As Integer, b As Integer) As String
    Try
        Return "" & (a \ b)
    Catch e As RuntimeError
        Return "undefined"
    End Try
End Function

Print SafeDiv(12, 4)
Print SafeDiv(12, 0)
```
```output
3
undefined
```

The `&` operator joins the number to an empty string, so the text has no leading space.

### Exercise 2

The `Sub` throws only when the number is too large. The caller catches the exception and prints its message:

```basic title="Solution 2: a custom exception"
Class TooLarge
    Inherits Exception
    Sub New(text As String)
        MyBase.New(text)
    End Sub
End Class

Sub Store(n As Integer)
    If n > 100 Then Throw New TooLarge("too large: " & n)
    Print "stored"
End Sub

Try
    Store(5)
    Store(500)
Catch e As TooLarge
    Print e.Message
End Try
```
```output
stored
too large: 500
```

### Exercise 3

The `When` test matches only error 9, which is the index error. Any other runtime error stays uncaught, as the common mistakes section explains:

```basic title="Solution 3: a lookup with a fallback"
Dim items(2) As Integer

Function Lookup(i As Integer) As Integer
    Try
        Return items(i)
    Catch e As RuntimeError When e.Number = 9
        Return -1
    End Try
End Function

items(0) = 10
items(1) = 20
items(2) = 30
Print Lookup(1)
Print Lookup(7)
```
```output
 20
-1
```

### Exercise 4

The `Finally` block runs when `Exit For` leaves the loop. The loop variable keeps the value 3 after the loop:

```basic title="Solution 4: clean-up on Exit For"
Dim i As Integer
For i = 1 To 10
    Try
        If i = 3 Then Exit For
    Finally
        Print "cleanup"
    End Try
Next
Print "stopped at " & i
```
```output
cleanup
cleanup
cleanup
stopped at 3
```

Passes 1 and 2 ran the clean-up and continued. Pass 3 ran the clean-up when `Exit For` left the loop, so the clean-up ran three times.

### Exercise 5

The `Sub` catches the error, prints its number, and rethrows it. The caller receives it and prints its own message:

```basic title="Solution 5: rethrowing to the caller"
Sub Divide()
    Dim d As Integer
    Try
        Print 1 \ d
    Catch e As RuntimeError
        Print "sub saw " & e.Number
        Throw
    End Try
End Sub

Try
    Divide()
Catch e As RuntimeError
    Print "main saw " & e.Number
End Try
```
```output
sub saw 11
main saw 11
```
