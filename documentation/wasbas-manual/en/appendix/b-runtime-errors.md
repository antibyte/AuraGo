---
id: runtime-errors
title: Runtime errors
summary: Every runtime error number with its message, the statements and builtins that raise it, a program that causes it, and the fix.
---

A program that compiles can still stop while it runs. When a statement cannot do its work, WasBas stops the program
and reports a *runtime error*: a number and a message, and the line where the error happened. The IDE shows the
report in the console, as `Runtime error 9: Subscript out of range (line 3)`. This appendix lists every runtime error
number by its number. Each entry names the statements and builtins that raise the error, shows a short program that
triggers it, and shows the corrected program.

A runtime error is not the same as a compile error. Compile errors are listed in [[compile-errors]], and the checker
reports them before the program starts. A runtime error depends on the values the program has when it reaches the
statement, so the same line may work with one value and stop with another.

## Stopping and catching

A runtime error stops the program at the statement that raised it. No later statement runs. A `Try` block can catch
most runtime errors, as chapter [[errors]] describes, and then the program goes on in the `Catch` clause. Two numbers
cannot be caught: 7 (Out of memory) and 28 (Out of stack space), when the program raises them directly. Those stop the
program even inside a `Try` block.

Some ends of a run are not runtime errors, and they have no number in this appendix. The console reports them as a stop
reason instead:

| Stop reason | Meaning |
|---|---|
| `input_exhausted` | The program asked for input after the input given to it had run out. See [[rt62]]. |
| `memory_limit` | The program used more memory than the limit allows. Its heap is limited to 256 MB. See [[rt7]]. |
| `time_limit` | The program ran longer than the time it is allowed. |

The table below lists the runtime error numbers in order. Entry 62 cannot be raised by a program, as its entry
explains.

| Number | Message | Catchable |
|---|---|---|
| [[rt3]] | Return without GoSub | Yes |
| [[rt4]] | Out of DATA | Yes |
| [[rt5]] | Illegal function call | Yes |
| [[rt6]] | Overflow | Yes |
| [[rt7]] | Out of memory | No |
| [[rt9]] | Subscript out of range | Yes |
| [[rt11]] | Division by zero | Yes |
| [[rt13]] | Type mismatch | Yes |
| [[rt28]] | Out of stack space | No |
| [[rt52]] | Bad file name or number | Yes |
| [[rt53]] | File not found | Yes |
| [[rt62]] | Input past end of file | Not raised by a program |
| [[rt91]] | Object variable not set | Yes |
| [[rt1000]] | Unhandled exception | Yes |

## 3 · Return without GoSub {#rt-3}

{{runtime 3}}

#### Cause
A `Return` ran in QB mode, and no `GoSub` was waiting for it. This happens most often when the program runs on into the
lines of a subroutine instead of jumping there with `GoSub`, for example when an `End` is missing before the first
subroutine label. Each run of a procedure keeps its own list of open `GoSub` calls, so a `Return` in a `Sub` does not
go back to a `GoSub` in the code that called the `Sub`.

A file of the default dialect cannot use `GoSub`, which is [[WB4004]] there, so it never raises this error. For a
subroutine in the default dialect, write a [[Sub]] or a [[Function]] and call it by its name.

## 4 · Out of DATA {#rt-4}

{{runtime 4}}

#### Cause
A `Read` statement needs the next item of the `Data` statements, and no items are left. The program read the items in
order, from the first `Data` line to the last, unless a `Restore` statement moved the reading back. Each `Read`
variable takes one item. This error happens when the variable list asks for more items than the `Data` lines hold.

```basic runtime-error=4
Data 10, 20
Dim a As Integer
Dim b As Integer
Dim c As Integer
Read a
Read b
Read c
Print a + b + c
```

#### Fix
Count the items in the `Data` lines, or change the `Read` statements so that they ask for no more. Here the `Data`
line holds the third item:

```basic
Data 10, 20, 30
Dim a As Integer
Dim b As Integer
Dim c As Integer
Read a
Read b
Read c
Print a + b + c
```
```output
 60
```

## 5 · Illegal function call {#rt-5}

{{runtime 5}}

#### Cause
A builtin received an argument that its definition does not allow. The builtins that raise this error are:

- `Sqr`, for an argument below zero or NaN. The square root of a negative number is not a real number.
- `Log`, for an argument of zero or below, or NaN.
- The string builtins, for a start position below 1, a negative count, or a character code above 65535.
- `Screen`, for a size outside 16 to 2048 pixels, and `Color`, for a text colour outside 0 to 15. The width of the text
  screen is 40 or 80 columns, and its height is 25, 43 or 50 rows. Other sizes also raise 5.
- `Sound`, for a frequency or a duration out of range.
- `Dequeue` and `Peek` of a `Queue`, and `Pop` and `Peek` of a `Stack`, when the collection is empty. The prelude
  collections raise 5 in these cases.

`Pow` does not raise this error, and it returns NaN or Inf for the arguments that cannot be computed.

```basic runtime-error=5
Dim r As Double
r = Sqr(-4)
Print r
```

#### Fix
Check the argument before the call, and give the builtin a value it accepts:

```basic
Dim r As Double
r = Sqr(16)
Print r
```
```output
 4
```

## 6 · Overflow {#rt-6}

{{runtime 6}}

#### Cause
A result does not fit in its type. This error happens only under `Option Checked On`. With the default `Option Checked
Off`, an `Integer` or `Long` result that is too large wraps around and no error is reported, as chapter [[types]]
describes. The operations that check the result are:

- `+`, `-`, `*` and unary minus on `Integer` and `Long` values.
- `CInt`, `CLng` and the other conversions to an integer type, when the value is outside the target range. For
  example, `CInt(2147483647.5)` raises 6, since the value rounds to 2147483648, which is above the largest `Integer`.
- Assigning a `Long` to an `Integer`, and changing a floating-point value to an integer.

The message does not name the operation. The error is raised at the statement that overflowed, so the line in the
console is the line of that statement.

```basic runtime-error=6
Option Checked On
Dim n As Integer = 2147483647
n = n + 1
Print n
```

#### Fix
Use a type that holds the result, here `Long`:

```basic
Option Checked On
Dim n As Long = 2147483647
n = n + 1
Print n
```
```output
 2147483648
```

## 7 · Out of memory {#rt-7}

{{runtime 7}}

#### Cause
An array would have more elements than the largest size WasBas allows, which is 16777216 elements, or a string would be
longer than 16777216 characters. The statements and builtins that raise 7 are:

- `Dim` and `ReDim` of an array whose number of elements is above 16777216.
- An array whose total size, for example the product of its dimensions, is above 16777216.
- A string operation whose result is longer than 16777216 characters.
- `LoadImage`, when 1024 images are already loaded.

This error is fatal. It stops the program even inside a `Try` block.

When the program uses too much memory in general, the run does not stop with this error. The heap is limited to 256 MB,
and when the program exceeds it, the run stops with the stop reason `memory_limit`. The console reports the memory
limit, and the number 7 is not reported. A string that doubles by concatenation runs into that limit before it reaches
the length limit, so this entry shows the length limit with an array instead.

```basic runtime-error=7
Dim big() As Integer
ReDim big(0 To 20000000)
Print UBound(big)
```

#### Fix
Give the array a size inside the limit:

```basic
Dim big() As Integer
ReDim big(0 To 1000000)
Print UBound(big)
```
```output
 1000000
```

## 9 · Subscript out of range {#rt-9}

{{runtime 9}}

#### Cause
An index is outside the bounds of an array. The bounds are the lower and the upper bound of the dimension, both
included. The error also happens for these index operations:

- `Item` and `Insert` and `RemoveAt` of a `List`, when the index is not a position in the list.
- `Item` of a `Map`, when the key is not in the map.
- `LBound` and `UBound` with a dimension number that the array does not have.
- `ReDim` with a negative length.

The error happens when the program reads or writes the element. The array keeps its old values.

```basic runtime-error=9
Dim scores(0 To 2) As Integer
scores(3) = 90
Print scores(3)
```

#### Fix
Use an index inside the bounds, here the last element:

```basic
Dim scores(0 To 2) As Integer
scores(2) = 90
Print scores(2)
```
```output
 90
```

## 11 · Division by zero {#rt-11}

{{runtime 11}}

#### Cause
The divisor of an integer division is zero. The integer division operator `\` and the operator `Mod` raise this error.
The division operator `/` does not: it works with `Double` values and gives `Inf` or `NaN` for a zero divisor, as
[[operators]] describes. Division by zero in a constant expression is a compile error, WB2114.

```basic runtime-error=11
Dim z As Integer = 0
Print 10 \ z
```

#### Fix
Test the divisor before the division:

```basic
Dim z As Integer = 0
If z <> 0 Then
    Print 10 \ z
Else
    Print "no zero"
End If
```
```output
no zero
```

## 13 · Type mismatch {#rt-13}

{{runtime 13}}

#### Cause
A value cannot be used as the type that the program asks for. The statements and builtins that raise this error are:

- `Read`, when the next `Data` item is text and the variable is numeric. A numeric item can be read into a `String`
  variable, but the reverse is an error.
- `DirectCast` and `CType`, when the value at run time cannot be converted to the target type.

`Input` never raises this error. Check the text that `Input` reads before you use it as a number.

```basic runtime-error=13
Data 7, "seven", 8
Dim n As Integer
Read n
Read n
Print n
```

#### Fix
Read the text item into a `String` variable, and use only the numeric items as numbers:

```basic
Data 7, "seven", 8
Dim n As Integer
Dim word As String
Read n
Print n
Read word
Print word
```
```output
 7
seven
```

## 28 · Out of stack space {#rt-28}

{{runtime 28}}

#### Cause
The procedure calls are nested deeper than the limit of 10000 calls. Each call that is not finished takes a place on the
stack. A `Sub` or a `Function` that calls itself without an end, or without a base case, makes the stack grow until it
is full. This error is fatal, and it stops the program even inside a `Try` block.

In the browser, a call stack that the JavaScript engine cannot hold is also reported as 28.

```basic runtime-error=28
Function Down(n As Integer) As Integer
    Return Down(n + 1)
End Function

Print Down(1)
```

#### Fix
Give the recursion a base case, a value at which it stops calling itself:

```basic
Function Count(n As Integer) As Integer
    If n = 0 Then Return 0
    Return 1 + Count(n - 1)
End Function

Print Count(100)
```
```output
 100
```

## 52 · Bad file name or number {#rt-52}

{{runtime 52}}

#### Cause
The name of an asset is not allowed. Assets are the images and sounds of the project, and an asset name must begin with
`assets/`, followed by a relative path inside that folder. A name without that prefix, such as `ship.png`, raises 52.
So does a name with a drive letter or a leading slash, and a name that uses `..` to leave the folder. The statements and
builtins that raise it are `LoadImage` and `LoadSound`, and both check the name before they look for the file.

```basic runtime-error=52
Dim pic As Integer
pic = LoadImage("ship.png")
Print "loaded"
```

#### Fix
Put the file in the assets folder of the project, and give its name with the `assets/` prefix. The example needs that
file, so it is not run by the checker.

```basic no-run
Dim pic As Integer
pic = LoadImage("assets/ship.png")
Print "loaded"
```

## 53 · File not found {#rt-53}

{{runtime 53}}

#### Cause
The asset name has the `assets/` prefix, but no file is found under it, or the file cannot be decoded as an image or a
sound. The builtins `LoadImage` and `LoadSound` raise this error. In the headless runner there are no asset files, so
every name with the `assets/` prefix raises 53 there. Check the spelling of the name and the folder of the project.

```basic runtime-error=53
Dim pic As Integer
pic = LoadImage("assets/missing.png")
Print "loaded"
```

#### Fix
Use the name of a file that exists in the assets folder. The example needs that file, so it is not run by the checker.

```basic no-run
Dim pic As Integer
pic = LoadImage("assets/ship.png")
Print "loaded"
```

## 62 · Input past end of file {#rt-62}

{{runtime 62}}

#### Cause
A program cannot raise this error. When the program asks for input and the input supplied to it has run out, the run
stops with the stop reason `input_exhausted`, and the console reports that the input was used up. The number 62 is in
the list of runtime errors so that the message has a name. A `Try` block does not catch it, because the program does not
continue after the stop.

For how the IDE shows the input of a running program, see [[ide]].

## 91 · Object variable not set {#rt-91}

{{runtime 91}}

#### Cause
A member is used through a variable that holds `Nothing`. A variable of a class type holds no object until an object is
created for it, as chapter [[classes]] describes. The error happens when the program uses a member, such as a field, a
property or a method, of such a variable. It also happens when `Throw` is used with `Nothing`.

```basic runtime-error=91
Class Counter
    Public Count As Integer
End Class

Dim c As Counter
Print c.Count
```

#### Fix
Create the object before using it. `Dim c As New Counter` creates the object in the same statement:

```basic
Class Counter
    Public Count As Integer
End Class

Dim c As New Counter
Print c.Count
```
```output
 0
```

## 1000 · Unhandled exception {#rt-1000}

{{runtime 1000}}

#### Cause
A `Throw` statement raised an exception, and no `Catch` clause caught it. The exception is an object of a class such as
`Exception`. The console reports the number 1000 with this message, and the text that the exception was created with is
kept in its `Message` member. A `Catch` clause, bare or with a type, catches the exception. Inside a `Catch` clause,
`Err.Number` gives 1000 for an exception of this kind, and `Err.Description` gives the message. See [[errors]].

```basic runtime-error=1000
Throw New Exception("bad input")
```

#### Fix
Catch the exception and handle it in the `Catch` clause:

```basic
Try
    Throw New Exception("bad input")
Catch ex As Exception
    Print "caught: " & ex.Message
End Try
```
```output
caught: bad input
```
