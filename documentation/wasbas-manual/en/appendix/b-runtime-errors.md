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
cannot be caught: 7 (Out of memory) and 28 (Out of stack space), when the program raises them directly, and 81 (Deadlock),
which a thread program can raise. Those stop the program even inside a `Try` block.

In QB mode, an `On Error GoTo` handler traps runtime errors as well, as the entries [[On]] and [[Resume]] describe.
It cannot trap 7 and 28 either.

Some ends of a run are not runtime errors, and they have no number in this appendix. The console reports them as a stop
reason instead:

| Stop reason | Meaning |
|---|---|
| `input_exhausted` | The program asked for input after the input given to it had run out. See [[rt62]]. |
| `memory_limit` | The program used more memory than the limit allows. Its heap is limited to 256 MB. See [[rt7]]. |
| `time_limit` | The program ran longer than the time it is allowed. |

The table below lists the runtime error numbers in order. The numbers 52 to 67 come from the file statements of QB
mode and from the store builtins [[SaveData]] and [[DeleteData]]; 52 and 53 also come from the asset loaders.
Number 73 comes only from the 3D builtins in the browser. Numbers 80 and 81 come from threads, as chapter [[threads]]
describes.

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
| [[rt20]] | Resume without error | Yes |
| [[rt28]] | Out of stack space | No |
| [[rt52]] | Bad file name or number | Yes |
| [[rt53]] | File not found | Yes |
| [[rt54]] | Bad file mode | Yes |
| [[rt55]] | File already open | Yes |
| [[rt61]] | Disk full | Yes |
| [[rt62]] | Input past end of file | Yes |
| [[rt64]] | Bad file name | Yes |
| [[rt67]] | Too many files | Yes |
| [[rt73]] | Advanced feature unavailable | Yes |
| [[rt80]] | Thread was cancelled | Yes |
| [[rt81]] | Deadlock | No |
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

- `+`, `-`, `*` and unary minus on `Integer` and `Long` values, and on the small types `Byte`, `SByte`, `Short` and
  `UShort`. With `Option Checked Off`, the small types wrap around as well.
- `CInt`, `CLng` and the other conversions to an integer type, when the value is outside the target range. For
  example, `CInt(2147483647.5)` raises 6, since the value rounds to 2147483648, which is above the largest `Integer`.
- Assigning a `Long` to an `Integer`, and changing a floating-point value to an integer.

The conversions `CByte`, `CSByte`, `CShort` and `CUShort` raise 6 for a value outside the range of their type, even
with `Option Checked Off`.

In QB mode, `INTEGER` is the 16-bit `Short`, and `LONG` is the 32-bit `Integer`. A program that contains a QB file runs
with `Option Checked On`, unless its entry file says `Option Checked Off`. So an `INTEGER` result outside -32768 to
32767 raises 6, as in QBasic.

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
- `Narrate`, when 16 lines are already waiting.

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

## 20 · Resume without error {#rt-20}

{{runtime 20}}

#### Cause
A `Resume` statement ran in QB mode while no error was being handled. `Resume`, `Resume Next` and `Resume` with a
label end the handling of an error, so they belong in the handler that `On Error GoTo` names. This happens most often
when the main code runs on into the lines of the handler, because an `End` or an `Exit Sub` is missing before the
handler label. If a handler is armed at that moment, it traps error 20 like any other error, and the handler runs a
second time.

The checker reports a `Resume` in a procedure without any `On Error` statement as [[WB2405]]. `On Error GoTo 0`
satisfies that check and turns the handler off, so the next program compiles and stops at the `Resume`:

```basic runtime-error=20
'$DIALECT: QB
' No error is being handled when RESUME runs
ON ERROR GOTO 0
PRINT "start"
RESUME
```

#### Fix
Put the `Resume` into a handler, and end the main code before the handler label:

```basic
'$DIALECT: QB
' END keeps the main code out of the handler
ON ERROR GOTO Handler
PRINT "start"
ERROR 5
PRINT "done"
END
Handler:
PRINT "handled error " + LTRIM$(STR$(ERR))
RESUME NEXT
```
```output
start
handled error 5
done
```

In the default dialect, `Try` and `Catch` handle the errors, and they have no `Resume`.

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
The name of an asset is not allowed. Assets are the images, sounds and models of the project, and an asset name must
begin with `assets/`, followed by a relative path inside that folder. A name without that prefix, such as `ship.png`,
raises 52. So does a name with a drive letter or a leading slash, and a name that uses `..` to leave the folder. The
builtins that raise it are `LoadImage`, `LoadSound`, [[LoadMesh]] and [[LoadTexture]], and all four check the name
before they look for the file. `LoadMesh` also raises 52 for a name in a variable whose extension is not `.glb`,
`.gltf`, `.obj` or `.stl`; the same name as a string literal is compile error [[WB6006]].

```basic runtime-error=52
Dim pic As Integer
pic = LoadImage("ship.png")
Print "loaded"
```

In QB mode, the file statements raise 52 for a file number outside 1 to 255, and for a number that no `OPEN` uses:

```basic runtime-error=52
'$DIALECT: QB
' Number 2 was never opened
OPEN "a.txt" FOR OUTPUT AS #1
PRINT #2, "hello"
```

#### Fix
For a file number, open the file first and use the number of its `OPEN`; [[FreeFile]] gives a free one. For an asset,
put the file in the assets folder of the project, and give its name with the `assets/` prefix. The example needs that
file, so it is not run by the checker.

```basic no-run
Dim pic As Integer
pic = LoadImage("assets/ship.png")
Print "loaded"
```

## 53 · File not found {#rt-53}

{{runtime 53}}

#### Cause
The asset name has the `assets/` prefix, but no file is found under it, or the file cannot be decoded as an image, a
sound or a model. The builtins `LoadImage`, `LoadSound`, [[LoadMesh]] and [[LoadTexture]] raise this error. In the
headless runner there are no asset files, so every name with the `assets/` prefix raises 53 there. Check the spelling
of the name and the folder of the project.

```basic runtime-error=53
Dim pic As Integer
pic = LoadImage("assets/missing.png")
Print "loaded"
```

In QB mode, `OPEN … FOR INPUT` and `KILL` raise 53 when the program's store has no file of that name:

```basic runtime-error=53
'$DIALECT: QB
' The store of a new run is empty, so there is nothing to read
OPEN "missing.txt" FOR INPUT AS #1
```

#### Fix
Write the file before the program reads it, or check the spelling of its name. For an asset, use the name of a file
that exists in the assets folder. The example needs that file, so it is not run by the checker.

```basic no-run
Dim pic As Integer
pic = LoadImage("assets/ship.png")
Print "loaded"
```

## 54 · Bad file mode {#rt-54}

{{runtime 54}}

#### Cause
A file statement does not fit the mode of its file in QB mode. `PRINT #` or `WRITE #` was used on a file opened
`FOR INPUT`, or `INPUT #`, `LINE INPUT #` or [[Eof]] on a file opened `FOR OUTPUT` or `APPEND`.

```basic runtime-error=54
'$DIALECT: QB
' A file opened FOR INPUT cannot be written
OPEN "log.txt" FOR OUTPUT AS #1
CLOSE #1
OPEN "log.txt" FOR INPUT AS #1
PRINT #1, "more"
```

#### Fix
Close the file and open it again in the mode you need: `OUTPUT` or `APPEND` to write, `INPUT` to read.

## 55 · File already open {#rt-55}

{{runtime 55}}

#### Cause
In QB mode, [[Open]] raises it in three cases:
- the file number is already in use;
- the file is opened `FOR INPUT` while it is open for writing;
- the file is opened `FOR OUTPUT` or `APPEND` while it is open at all.

[[Kill]] raises it for a file that is open.

```basic runtime-error=55
'$DIALECT: QB
' Number 1 is still open
OPEN "a.txt" FOR OUTPUT AS #1
OPEN "b.txt" FOR OUTPUT AS #1
```

#### Fix
Close the first file before its number is used again, or take another number from [[FreeFile]].

## 61 · Disk full {#rt-61}

{{runtime 61}}

#### Cause
The program's store would grow past its limit of 1,048,576 characters. The limit counts every key and value of
[[SaveData]] and every file name and file text. `SaveData` and the statements that write to a file raise it, and
nothing changes.

```basic runtime-error=61
' One value cannot be larger than the store
SaveData "big", Space(1048576)
```

#### Fix
Store less. Remove the values the program no longer needs with [[DeleteData]], and the files with [[Kill]].

## 62 · Input past end of file {#rt-62}

{{runtime 62}}

#### Cause
In QB mode, `INPUT #` or `LINE INPUT #` reads past the end of a file.

```basic runtime-error=62
'$DIALECT: QB
' The file has one line, so the second LINE INPUT # finds nothing
OPEN "one.txt" FOR OUTPUT AS #1
PRINT #1, "only line"
CLOSE #1
OPEN "one.txt" FOR INPUT AS #1
LINE INPUT #1, a$
LINE INPUT #1, b$
```

The console is different. When the program asks for console input and the input supplied to it has run out, the run
stops with the stop reason `input_exhausted`, which no `Try` block and no `ON ERROR` handler sees. For how the IDE
shows the input of a running program, see [[ide]].

#### Fix
Check [[Eof]] before each read, as in `DO WHILE NOT EOF(1)`.

## 64 · Bad file name {#rt-64}

{{runtime 64}}

#### Cause
In QB mode, [[Open]] or [[Kill]] gets a file name that breaks the rules of the store. A name has 1 to 64 characters
from `A`–`Z`, `a`–`z`, `0`–`9`, `_`, `-` and `.`, and it does not start with `.`. A folder, a drive or a space inside
the name is not allowed. A name in quotes that contains `:` is already compile error [[WB4102]].

```basic runtime-error=64
'$DIALECT: QB
' Files in the store have no folders
OPEN "notes/a.txt" FOR OUTPUT AS #1
```

#### Fix
Use a plain name such as `notes-a.txt`.

## 67 · Too many files {#rt-67}

{{runtime 67}}

#### Cause
In QB mode, all 255 file numbers are open, and [[FreeFile]] has no free number left to give.

```basic runtime-error=67
'$DIALECT: QB
' Open 255 files, then ask for one more number
FOR n% = 1 TO 255
    OPEN "f" + LTRIM$(STR$(n%)) + ".txt" FOR OUTPUT AS #n%
NEXT n%
f% = FREEFILE
```

#### Fix
Close the files that the program no longer needs with [[Close]].

## 73 · Advanced feature unavailable {#rt-73}

{{runtime 73}}

#### Cause
The browser cannot run a 3D feature that the program uses, and a thread may not make some calls. For a 3D feature the message names the cause:
- `3D graphics need WebGL2` — the graphics screen runs without WebGL2. The first 3D builtin that the program calls
  raises 73.
- `glTF extension <name> is not supported` — [[LoadMesh]] got a model that requires an extension WasBas does not
  have, such as Draco or KTX2 compression.
- `external glTF files are not supported` — a `.gltf` file refers to other files for its buffers or images.
- An AI, microphone or camera call inside a [[threads|Thread]] — these calls raise 73 in a thread, in the browser and in the Go interpreter.

The interpreter and the Node model mode never raise the 3D causes above, so the checker cannot show them. The next program raises it in a
browser without WebGL2:

```basic no-run
' The first 3D builtin raises 73 when the browser has no WebGL2
Dim cam As Integer = CreateCamera()
Print "camera " & cam
```

#### Fix
- For WebGL2, use a current browser and turn its hardware acceleration on.
- For a model, export it again as one binary `.glb` file, without Draco or KTX2 compression. Meshopt compression
  works.

## 80 · Thread was cancelled {#rt-80}

{{runtime 80}}

#### Cause
`Result` of a thread that [[ThreadBase.Cancel]] stopped raises 80. The thread may have been cancelled before it started,
or while it ran. The error is a [[ThreadError]], so both `Catch e As ThreadError` and `Catch e As RuntimeError` receive
it. `Done` is True for a cancelled thread, and `Wait` does not raise the error. Chapter [[threads]] describes threads.

```basic runtime-error=80 title="Reading the result of a cancelled thread"
Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Dim x = Thread Twice(50)
x.Cancel()
Print "before the read"
Print x.Result
Print "never printed"
```
```output
before the read
```

#### Fix
Read the result only of a thread that was not cancelled. The thread below is waited for, and then its result is read:

```basic title="Wait for the thread, then read its result"
Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Dim t = Thread Twice(21)
t.Wait()
Print "result " & t.Result
```
```output
result 42
```

## 81 · Deadlock {#rt-81}

{{runtime 81}}

#### Cause
The main program waits for something that cannot happen. The usual case is a `Receive` on a [[Channel]] that no thread
sends to, while every thread is blocked or finished. `Wait` on a thread can raise it too. The Go interpreter reports
the error at the statement that waits. A browser with real workers cannot see that the workers are blocked, so the run
does not stop. It waits until you stop it. Error 81 cannot be caught.

```basic runtime-error=81 title="A Receive that no thread answers"
Sub Idle(ch As Channel(Of Integer))
    Dim v As Integer = ch.Receive()
End Sub
Dim ch As New Channel(Of Integer)
Thread Idle(ch): Print "waiting"
Print ch.Receive()
```
```output
waiting
```

#### Fix
Send the value before the program receives it, or start the thread that sends it. The next program sends first:

```basic title="Send the value before it is received"
Dim ch As New Channel(Of Integer)
ch.Send 7
Print "got " & ch.Receive()
```
```output
got 7
```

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

## AI reasons for errors 92 and 93

[[AiReason]] gives one of these reasons after an AI call raised error 92 or 93. For error 93 the reason can also be a short text of the engine itself, cut to 200 characters. The last column says where the reason occurs: the browser (the IDE and exported apps), or the Go interpreter of an agent run and of `wasbas-dev run`.

| Error | Reason | Meaning | Where |
| --- | --- | --- | --- |
| 92 | `missing` | The model is not in the store. | browser, Go interpreter |
| 92 | `declined` | The player chose **Not now** or Escape, or the question was still open when the run stopped. | browser |
| 92 | `offline` | The model is not stored, and there is no network to download it. | browser |
| 92 | `checksum` | The file does not match its pinned SHA-256 checksum. | browser, Go interpreter |
| 92 | `network` | The download failed. | browser |
| 92 | `failed` | The model did not load. | browser, Go interpreter |
| 92 | `no engine` | This run has no engine. | browser, Go interpreter |
| 93 | `engine restarted` | The engine was restarted while the job ran. | browser, Go interpreter |
| 93 | `engine stopped after repeated failures` | Three engine failures in a row stopped the engine for the rest of the run. | browser, Go interpreter |
| 93 | `busy` | Another run holds the one engine of the server, and this run waited 10 seconds without getting it. | Go interpreter |
| 93 | `time limit` | The model time of the run (300 seconds) or the limit of one model call (150 seconds) is spent. | Go interpreter |
| 93 | `unreadable answer` | The engine returned an answer that the runtime could not read. | browser, Go interpreter |
| 93 | `out of memory` | The engine could not get the memory that a call needed. | browser, Go interpreter |
| 93 | `bad input` | The runtime refused the input before the engine ran: a sound with no samples or with more than 120 seconds, a picture with a side over 512 pixels or with the wrong amount of pixel data, or a language, keyword or options text of more than 4000 units or with a NUL character. | browser, Go interpreter |
| 93 | `engine failed` | The Go provider failed in a way that is not an engine error, for example a panic. A panic gives `engine failed:` followed by the panic value. | Go interpreter |

## 92 · AI model not available {#rt-92}

{{runtime 92}}

#### Cause
A call that needs an AI model cannot run, because the model is not loaded or cannot be loaded. The calls are [[Understand]], [[Extract]], [[Embed]], [[Transcribe]], [[Describe]] and the [[Job.Result]] of their jobs, including [[StartTranscribe]] and [[StartDescribe]]. [[Understand]], [[Extract]] and [[Embed]] need the needle3 model, [[Transcribe]] needs whistle and [[Describe]] needs mirage. A missing whistle or mirage model does not stop the other calls. [[AiReason]] gives the reason: `missing` (the model is not in the store), `declined` (the player chose **Not now** or Escape for this run, or the program was stopped or started again while the question was open), `offline` (there is no network to download it), `checksum` (the file does not match its pinned SHA-256), `network`, `failed` (the model did not load) or `no engine` (this run has no engine). [[Job.Done]], [[Job.Wait]] and [[Job.Success]] do not raise this error.

```basic runtime-error=92 title="A call without a model"
' Opens a door or a box.
Tool Sub Open(target As String)
    Print "open " & target
End Sub
Print "before"
Dim u As Understanding = Understand("open the door", Open)
Print "not printed"
```
```output
before
```

#### Fix
Check the model first, and take another path when it is not ready. [[AiWait]] waits for the models and returns False when one is not available:

```basic title="Check the model before the call"
If AiWait() Then
    Print "ask the model"
Else
    Print "no model, use the menu"
End If
```
```output
no model, use the menu
```

## 93 · AI request failed {#rt-93}

{{runtime 93}}

#### Cause
The engine answered with an error, or it was restarted while the job ran. The job fails, and every read of its [[Job.Result]] raises this error. [[AiReason]] gives the reason: `engine restarted` after a restart of the engine, or the engine's own text cut to 200 characters. The engine can stop in the browser and in the Go interpreter. After three engine failures in a row with no finished job in between, the engine is stopped for the rest of the run: AI calls raise error 93, and [[AiReason]] returns `engine stopped after repeated failures`. In an agent run and in `wasbas-dev run` two more reasons occur. `busy` means that another run holds the one engine of the server and this run waited 10 seconds for it. `time limit` means that the model time of the run (300 seconds) or the limit of one model call (150 seconds) is spent. A program without a model does not see this error. Its calls raise [[rt92]] instead.

```basic no-run title="Catch a failed call"
' Opens a door or a box.
Tool Sub Open(target As String)
    Print "open " & target
End Sub
Dim u As Understanding
Try
    u = Understand("open the door", Open)
Catch e As RuntimeError
    If e.Number = 93 Then Print "engine failed: " & AiReason()
End Try
```

#### Fix
Catch the error and go on with a plain answer. After a restart the engine reloads its models, so a later call can work again. After repeated failures the engine stays stopped until the run ends.

## 94 · AI job was cancelled {#rt-94}

{{runtime 94}}

#### Cause
The [[Job.Result]] of a job that [[Job.Cancel]] stopped. A queued job is removed, and the answer of a running job is dropped. The error is raised on every read. A job that had finished before the cancel keeps its value.

```basic no-run title="Read the result of a cancelled job"
Dim j As Job(Of Single()) = StartEmbed("bread with rye flour")
j.Cancel()
Try
    Dim v() As Single = j.Result
Catch e As RuntimeError
    Print "result " & e.Number
End Try
```

#### Fix
Read the result only of a job that was not cancelled. [[Job.Success]] is False for a cancelled job and does not raise.

## 95 · Speech model not available {#rt-95}

{{runtime 95}}

#### Cause
[[Narrate]] or [[SpeechSound]] was called, and the speech model cannot run. The model may be missing where the program runs, its loading may have failed, the browser may lack WebAssembly SIMD, the engine may have stopped after repeated failures, or the run may have used up its speech time. The handbook runs its examples without the speech model.

```basic runtime-error=95 title="A line without the speech model"
Print "before"
Narrate "Welcome aboard."
Print "not printed"
```
```output
before
```

#### Fix
Call [[NarratorWait]] before the first line, and show the text instead when it returns False. A `Try` block around the call catches the error as well.

## 96 · Speech voice not available {#rt-96}

{{runtime 96}}

#### Cause
The *voice* argument of [[Narrate]] or [[SpeechSound]] fits no voice of the run's list. It is neither the name of a voice nor the language code of one. [[NarratorVoices]] gives the length of the list.

```basic no-run title="A voice that is not in the list"
If NarratorWait() Then
    Narrate "Hello.", "Nobody"
End If
```

#### Fix
Use a name that [[NarratorVoice]] returns, a language code such as `"de"`, or `""` for the first voice.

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
