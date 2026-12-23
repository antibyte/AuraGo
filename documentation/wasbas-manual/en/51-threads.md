---
id: threads
title: Threads
summary: Run a function on a second copy of the program with Thread, pass values with Channel, split a loop over the cores with Parallel For, and follow the rules that code in a thread must keep.
---

Most programs run one step after another. A *thread* runs a function at the same time as the rest of the program. WasBas starts each thread as a second copy of the program, and the copy works on copies of the data. No two threads change the same value, so a program needs no locks.

This chapter covers the `Thread` and `Parallel For` statements, the prelude classes `Channel`, `Thread` and `ThreadError`, and the procedures `WaitAll`, `WaitAny`, `CpuCount` and `UseCores`. The functions that a thread runs are described in chapter [[procedures]]. Chapter [[performance]] explains how to measure a program before you make it faster.

## What a thread is

A *thread* is a function that runs beside the main program. The *main program* is the code that starts at the top of the file. A thread has its own variables, and it works on copies of the values that it receives.

So a thread cannot change a value of the main program. The main program gets results from a thread in one of two ways:

- the thread returns a value, and the main program reads it with `Result`;
- the thread sends values on a [[Channel]], and the main program receives them.

A thread may run on another core of the computer. The IDE and the exported programs run each thread on a *worker*, a part of the browser that runs code in the background. You do not need to know about workers to write threads.

## Starting a thread and reading Result

The word `Thread` followed by a call starts the call in a new thread. The statement does not wait for the thread. If the procedure is a Function, the statement gives a handle of type `Thread(Of R)`, where `R` is the type of the result. If the procedure is a Sub, the result of the handle is True.

Read the result with `Result`. It waits until the thread has finished, and then it returns the value. The first read takes the value from the thread and keeps it. Later reads return the same object, and the value is not copied again.

```basic title="Two threads and their results"
Function SumTo(n As Long) As Long
    Dim s As Long = 0
    Dim i As Long
    For i = 1 To n
        s += i
    Next
    Return s
End Function
Dim a = Thread SumTo(1000)
Dim b = Thread SumTo(2000)
Print "sums " & a.Result & " " & b.Result
```
```output
sums 500500 2001000
```

Both threads add up their numbers while the main program goes on. Each `Result` waits only for its own thread.

`Thread` may also stand alone as a statement, such as `Thread Producer(words, 3)`. The thread then starts, and its handle is dropped.

The word `Thread` followed by a name always starts a thread. Avoid naming your own procedures `Thread`. A file that declares its own procedure named `Thread` keeps the meaning that the word had before threads existed. A procedure named `Thread` that is declared in another file of the project is called with `Call Thread(...)`.

## Done, Wait, Cancel, WaitAll and WaitAny

These members control a thread from the main program. They belong to the class [[ThreadBase]], which is the base class of every thread handle:

- `Done` is True when the thread has finished, failed or been cancelled. When the thread is still busy, each read of `Done` lets the other threads run for one turn. A loop that waits with `Done` therefore makes progress.
- `Wait` waits until `Done` is True. It does not raise the error of the thread. Only `Result` does that. If the thread can never finish, `Wait` still ends the program with error 81 (Deadlock).
- `Cancel` stops the thread at once, even inside an endless loop. A cancelled thread gives no value. Its `Result` raises error 80, and its `Done` is True.

[[WaitAll]] waits for several handles. [[WaitAny]] waits until one of them is done, and it returns the position of that handle, counted from 0. `WaitAny` returns -1 when none of its arguments is a thread.

The next program waits for two threads. Then it starts a third thread and waits for it with `WaitAny`:

```basic title="Waiting for several threads"
Function SumTo(n As Long) As Long
    Dim s As Long = 0
    Dim i As Long
    For i = 1 To n
        s += i
    Next
    Return s
End Function
Dim w1 = Thread SumTo(10)
Dim w2 = Thread SumTo(20)
WaitAll w1, w2
Print "waitall " & w1.Done & " " & w2.Done & " " & w1.Result + w2.Result
Dim only = Thread SumTo(3)
Print "waitany " & WaitAny(only) & " " & only.Result
```
```output
waitall True True 265
waitany 0 6
```

The next program cancels a thread right after it starts. `Result` then raises error 80, and the `Catch` clause receives it:

```basic title="Cancelling a thread"
Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Dim x = Thread Twice(50)
x.Cancel()
Try
    Print x.Result
Catch e As RuntimeError
    Print "cancelled " & e.Number & " " & e.Message
End Try
```
```output
cancelled 80 Thread was cancelled
```

## Starting and awaiting a task

An `Async Function` queues work and immediately returns a `Task(Of T)`. The body returns a value of type `T`. Use `As Task` or `Async Sub` for work without a result. An async method can refer to `Me`, change a shared object, use a callback and update a form. Each call keeps its own parameters and local variables.

`Await` evaluates the task expression once. When the result is pending, the current async procedure saves its place and lets another task run. The same code can await an explicit `Thread` or an AI `Job`. The next example prints `started` before it prints `43`.

```basic title="Awaiting another method"
Class Calculator
    Public Offset As Integer
    Public Async Function Twice(n As Integer) As Task(Of Integer)
        Return n * 2
    End Function
    Public Async Function Compute(n As Integer) As Task(Of Integer)
        Dim stepOne = Me.Twice(n)
        Return Await stepOne + Me.Offset
    End Function
End Class
Dim calc As New Calculator()
calc.Offset = 1
Dim pending As Task(Of Integer) = calc.Compute(21)
Print "started"
Print Await pending
```

The task queue runs cooperatively on the calling instance. A task runs until it completes, fails or yields at a pending wait. Use an explicit `Thread` for CPU work that needs another core. At normal program completion the queue drains. In a form, `GuiEvent`, `Sleep` and `Flip` give tasks a turn.

- `pending.Done` polls the queue. `IsCompleted`, `IsFaulted` and `IsCanceled` inspect the task without running it.
- `pending.Wait()` waits for completion. `Await pending` and `pending.Result` read the stored result or raise the stored error. An exception thrown by the program keeps its type. Runtime errors and cancellation raise `ThreadError`.
- `pending.Cancel()` stops queued work. A suspended task observes cancellation on resumption and runs its `Finally` blocks. The task it was waiting for has its own lifetime.

## What is copied

When a thread starts, it receives a copy of each of its arguments, and a copy of each module-level variable that it reads. The copy is made at the start. Later changes do not reach it. The main program gets a copy of the result when it reads `Result`.

The kind of copy depends on the value:

- A number, a Boolean or a string is copied by its value.
- An array is copied element by element. Two variables that name one array become two arrays after the copy.
- An object is copied with its class, and its fields keep their values. Objects that refer to each other stay linked inside the copy, so a cycle of objects is still a cycle. [[List]], [[Map]], [[Set]], [[Queue]] and [[Stack]] objects are copied in the same way.
- A [[Channel]] is not copied. The copy refers to the same channel, so the thread and the main program share its queue.

Two things follow. A change that a thread makes to its copy is not seen by the main program. A change that the main program makes after the start is not seen by the thread. The next program shows the first case. The thread changes the nodes of its copy, and the main program still sees the old values:

```basic title="A thread works on a copy of the objects"
Class Node
    Public Value As Integer
    Public Link As Node
End Class
Function RingSum(head As Node) As Integer
    Dim s As Integer = 0
    Dim p As Node = head
    Do
        s += p.Value
        p.Value = 0
        p = p.Link
    Loop Until p Is head
    Return s
End Function
Dim n1 As New Node()
Dim n2 As New Node()
n1.Value = 5
n2.Value = 8
n1.Link = n2
n2.Link = n1
Dim r = Thread RingSum(n1)
Print "ring " & r.Result & " original " & n1.Value + n2.Value
```
```output
ring 13 original 13
```

The second case is shown by the next program. The thread reads `Scale` when it starts, so the change to 100 does not reach it:

```basic title="The thread gets the value at its start"
Dim Scale As Integer = 3
Function Scaled(x As Integer) As Integer
    Return x * Scale
End Function
Dim c = Thread Scaled(7)
Scale = 100
Print "scaled " & c.Result & " main " & Scale
```
```output
scaled 21 main 100
```

To get a value back from a thread, return it, or send it on a channel. A value of a function type cannot be copied, so it cannot be passed to a thread. The compiler reports it as [[WB2605]]. A thread handle cannot be copied either.

## The most common mistake: changing an object from outside

The most common mistake is a method call that changes an object declared outside a `Parallel For` body or a thread. Each chunk and each thread works on its own copy, so the change would be lost. The compiler reports the call instead of letting it run.

In a `Parallel For` body, a call such as `results.Add(i * i)` is [[WB2607]] when `results` is declared outside the loop:

```basic error=WB2607 title="A list that a Parallel For body adds to"
Dim results As New List(Of Integer)()
Dim i As Integer
Parallel For i = 1 To 100
    results.Add(i * i)
Next
```

The fix is to fill an array row by row, because each pass writes its own element. A reduction works too, as the section on `Parallel For` shows:

```basic title="Fill an array element by element"
Dim squares(99) As Integer
Dim i As Integer
Parallel For i = 0 To 99
    squares(i) = i * i
Next
Print "squares " & squares(9) & " " & squares(99)
```
```output
squares 81 9801
```

In thread code, the same call is [[WB2602]] at the `Thread` word:

```basic error=WB2602 title="A thread that adds to a list outside it"
Dim seen As New List(Of Integer)()
Function Collect(n As Integer) As Integer
    seen.Add(n)
    Return n
End Function
Dim t = Thread Collect(4)
```

The fix is to return the value from the thread, and to change the list in the main program:

```basic title="Return the value and add it in the main program"
Dim seen As New List(Of Integer)()
Function Collect(n As Integer) As Integer
    Return n
End Function
Dim t = Thread Collect(4)
seen.Add(t.Result)
Print "seen " & seen.Count
```
```output
seen 1
```

A thread may also send the value on a [[Channel]]. The methods `Send`, `Receive`, `Available`, `Done` and `Wait` do not change their object, so they are allowed on an object from outside.

The compiler follows a direct chain of names from a module-level variable, such as `gl.Add(n)` or `gt.Inner.Bump()`. It cannot see an alias such as `Dim x = results` followed by `x.Add(1)`, and it cannot see an object that you pass as an argument. In those cases the change is made on the copy and is lost, and no error is shown.

## Channels

A `Channel(Of T)` is a queue for values of type `T`. A thread or the main program puts a value in at the end with `Send`, and takes the oldest value out with `Receive`. A channel has no limit on its size.

- `Send` copies a value into the channel. It does not wait.
- `Receive` takes the oldest value out of the channel. It waits until a value is there.
- `Available` is True when `Receive` would not wait.

A channel can be passed to a thread as an argument. The next program has a producer thread. It sends three texts and then an empty text. The main program receives the three texts:

```basic title="A producer thread and the main program"
Sub Producer(ch As Channel(Of String), n As Integer)
    Dim i As Integer
    For i = 1 To n
        ch.Send "item " & i
    Next
    ch.Send ""
End Sub
Dim words As New Channel(Of String)
Dim p = Thread Producer(words, 3)
Dim k As Integer
For k = 1 To 3
    Print words.Receive()
Next
Print "producer " & p.Result
```
```output
item 1
item 2
item 3
producer True
```

The next program uses a channel in the main program only. It shows `Available` before and after the `Receive`:

```basic title="Available and Receive in one program"
Dim local As New Channel(Of Integer)
local.Send 41
Print "local " & local.Available & " " & (local.Receive() + 1) & " " & local.Available
```
```output
local True 42 False
```

Values come out in the order in which they were sent. When several receivers wait on one channel, the value that comes next goes to the receiver that started to wait first. The main program counts as a receiver too. In the next program the main program takes the first value, and the thread that waits for the second value gets the second one:

```basic title="Receivers are served in the order in which they wait"
Function Taker(ch As Channel(Of String)) As String
    Return ch.Receive()
End Function
Sub Feeder(ch As Channel(Of String))
    ch.Send "one"
    ch.Send "two"
End Sub
Dim ch As New Channel(Of String)
Dim t = Thread Taker(ch)
Dim f = Thread Feeder(ch)
Dim first As String = ch.Receive()
Print "main " & first
Print "worker " & t.Result
Print "empty " & ch.Available
```
```output
main one
worker two
empty False
```

## Parallel For

`Parallel For` runs the passes of a loop on several cores. Write the word `Parallel` in front of `For`:

```syntax
Parallel For *v* = *a* To *b* [Step *s*]
    *statements*
Next
```

The passes are cut into *chunks*, and the chunks run on free workers. The chunks always have the same ranges, and their results are joined in the same order. Every chunk works on copies of the data. This holds on one core and inside a thread too, so the result never depends on the number of cores.

The body of a `Parallel For` loop may write only these places:

- a variable that the body declares itself;
- the loop variable of an inner `For` loop. Each chunk has its own copy of it. After the loop, the variable keeps the value that it had before the loop;
- a reduction on a variable that the body reads nowhere else: `s += e`, `s -= e`, `s *= e`, `s = s + e`, `s = s * e`, `s = Min(s, e)` or `s = Max(s, e)`;
- an element `a(v, ...)` of an array, where `v` is the loop variable and is the first index.

An array that the body writes may appear only in the form `a(v, ...)`. `LBound` and `UBound` of such an array are allowed for the second and later dimensions. Every other write is an error. The table in the section on the rules for thread code lists the codes.

The loop variable must be an `Integer` or a `Long`. Any `Step` is allowed. After the loop, the loop variable holds the value that a normal `For` loop would leave: the first value past the end. After `Parallel For y = 0 To 99` it is 100.

The body may not leave the loop with `Exit For`, `Return`, `GoTo` or `End`, and it may not contain a lambda.

The rules for reductions and for procedures that the body calls are stricter than they look:

- An integer reduction variable (`Byte`, `Short`, `Integer` or `Long`) needs an integer operand. `isum -= 0.5` is [[WB2607]]. A floating-point variable accepts any number.
- A procedure that the body calls may not read a module-level variable that the loop owns: the loop variable, an inner `For` variable, or a reduction variable. Pass the value as an argument instead. This is [[WB2607]] at the owning place.
- A call of a method that changes an object declared outside the body is [[WB2607]], as the section on the most common mistake shows.

```basic error=WB2607 title="A procedure that reads the loop variable"
Dim lv As Integer
Function ShowLv() As Integer
    Return lv
End Function
Parallel For lv = 1 To 3
    Dim t = ShowLv()
Next
```

```basic title="Pass the loop variable as an argument"
Dim lv As Integer
Function Show(n As Integer) As Integer
    Return n
End Function
Parallel For lv = 1 To 3
    Dim t = Show(lv)
Next
Print "after " & lv
```
```output
after 4
```

```basic error=WB2607 title="A whole number reduced by a fraction"
Dim isum As Integer
Dim i As Integer
Parallel For i = 1 To 10
    isum -= 0.5
Next
```

```basic title="A Double reduction accepts a fraction"
Dim dsum As Double
Dim i As Integer
Parallel For i = 1 To 10
    dsum += i * 0.5
Next
Print "half " & dsum
```
```output
half 27.5
```

The next program fills a grid of 100 rows with a parallel loop. Each element `grid(y, x)` has the loop variable as its first index, so each chunk writes its own rows. `total` and `best` are reductions, and all chunks update them:

```basic title="A Parallel For that sums and fills a grid"
Function Cell(y As Integer, x As Integer) As Integer
    Return y * 10 + x
End Function
Dim grid(99, 9) As Integer
Dim total As Long
Dim best As Integer
Dim y As Integer
Dim x As Integer
best = -1
Parallel For y = 0 To 99
    For x = 0 To 9
        grid(y, x) = Cell(y, x)
        total += grid(y, x)
        best = Max(best, grid(y, x))
    Next
Next
Print "total " & total & " best " & best & " y " & y & " x " & x
Print "rows " & grid(0, 0) & " " & grid(50, 5) & " " & grid(99, 9)
```
```output
total 499500 best 999 y 100 x 0
rows 0 505 999
```

The inner loop variable `x` keeps its value 0 from before the loop, and `y` holds the end value 100.

The gallery demo *Ray Cores* is a worked example of `Parallel For`. It draws a ray-traced scene of spheres over a checkered floor. In every frame, one `Parallel For` loop traces the 180 rows of the picture, and each pass calls `Shade`, a pure function that only reads the scene and returns a colour. Press the keys 1 to 8 to choose the number of cores, B to measure the one-core baseline, and Space to pause the animation. Watch the render time and the speed-up on the screen change as you switch the number of cores. The numbers depend on your computer.

## CpuCount and UseCores

`CpuCount()` gives the number of cores that the host reports. In the browser it is the number of logical processors, and the Go interpreter uses 4. The number differs from one computer to another, so do not print it in a program whose output you compare.

`UseCores n` limits the number of workers that `Parallel For` uses. The value of `n` is kept between 1 and `CpuCount()`, and the default is `CpuCount()`. `UseCores` changes only the speed. A loop with one usable core, or with one chunk, runs its chunks one after another on the main program. The chunks still work on copies, so the result is the same as on many cores.

```basic title="UseCores changes the speed, not the result"
Dim total As Long
Dim i As Integer
UseCores 1
Parallel For i = 1 To 100
    total += i
Next
Print "one core " & total
UseCores CpuCount()
total = 0
Parallel For i = 1 To 100
    total += i
Next
Print "all cores " & total
```
```output
one core 5050
all cores 5050
```

## Rules for code in a thread

Every procedure that a thread runs is *thread code*. That includes the procedures that thread code calls, the methods that it calls, and the lambdas created inside it. The body of a `Parallel For` loop is thread code too. The checker reports a broken rule with the code in the table. Each code has its own entry in [[compile-errors]].

| Rule | Code |
|---|---|
| `Thread` needs a call of a Function or Sub that is declared at the top level, with no `ByRef` parameter. A method call is not allowed. | [[WB2601]] |
| Thread code may not write a module-level variable, a `Shared` field or a `Static` variable. Assigning a field of an object that a module-level variable holds is a write too, and so is a call of a method that changes such an object. | [[WB2602]] |
| Thread code may not use a builtin that only the main program may use, and it may not use `Read` or `Restore`. | [[WB2603]] |
| Thread code may not start a thread. | [[WB2604]] |
| A parameter, a result or a global variable that thread code reads may not have a type that contains a function type. | [[WB2605]] |
| A `Parallel For` body may not leave the loop, and it may not contain a lambda. | [[WB2606]] |
| A `Parallel For` body may write only the places that the section on `Parallel For` lists. It may not call a method that changes an object declared outside the body, may not reduce an integer variable by a fraction, and may not call a procedure that reads a variable the loop owns. | [[WB2607]] |
| The loop variable of `Parallel For` must be an `Integer` or a `Long`. | [[WB2608]] |
| An array that a `Parallel For` body writes may appear only as `a(v, ...)`. | [[WB2609]] |

## What only the main program may do

Some actions use the screen, the speakers, the keyboard, the files, the network or the clock of the main program. Thread code may not use them. Such a use is reported as [[WB2603]]:

- drawing, sound, input, windows and forms;
- files and storage, the network, and the services of the host;
- `Sleep`, `Timer`, `Cls`, `Locate`, `Color`, `Width`, `Input`, `InKey` and `End`;
- `Read` and `Restore`, which read the `Data` lines.

`Randomize` without an argument works in a thread.

## Print in a thread

`Print` works in a thread. Its text goes to the console of the main program. The lines of one thread keep their order. The order of lines from several threads that run at the same time is not fixed, so do not depend on it.

## Errors in a thread

A runtime error in a thread stops that thread. Its worker is replaced, so the worker can run the next thread. The error does not reach the main program until the main program reads the result.

`Result` raises the error as a [[ThreadError]] at the line where you read it. A `ThreadError` has the number, the message, the line and the file of the original error. So `e.Line` gives the line in the thread's own procedure, as the next program shows:

```basic title="The error of a thread, raised by Result"
Function Divide(a As Integer, b As Integer) As Integer
    Return a \ b
End Function
Dim d = Thread Divide(1, 0)
Try
    Print d.Result
Catch e As ThreadError
    Print "thread error " & e.Number & " line " & e.Line & " " & e.Message
End Try
```
```output
thread error 11 line 2 Division by zero
```

A `Catch e As RuntimeError` clause also receives the error, because `ThreadError` inherits from [[RuntimeError]]. A custom exception class is not kept across the thread. `Result` raises a `ThreadError` for it instead, so a `Catch` clause that names your exception class does not catch it.

Two numbers have their own meaning:

- Error 80, "Thread was cancelled", is raised by `Result` of a thread that [[ThreadBase.Cancel]] stopped. See [[rt80]].
- Error 81, "Deadlock", is raised when the main program waits for something that cannot happen, such as a `Receive` on a channel that no thread will fill, or a `Wait` on a thread that can never finish. The interpreter reports it. A browser with real workers cannot see that the workers are blocked, so the run waits until you stop it. Error 81 cannot be caught. See [[rt81]].

A `Parallel For` loop raises the error of its lowest failing chunk, with the number and the line of the statement that failed. The chunks after the failing one are not started. The next program divides by zero in the chunk that contains `y = 30`:

```basic title="An error inside a Parallel For"
Function Check(y As Integer) As Integer
    If y = 70 Or y = 30 Then Return 1 \ (y - y)
    Return y
End Function
Dim total As Long
Dim y As Integer
Try
    Parallel For y = 0 To 99
        total += Check(y)
    Next
Catch e As RuntimeError
    Print "failed " & e.Number & " line " & e.Line
End Try
```
```output
failed 11 line 2
```

## Determinism

Some results of threads are always the same, and some can change from one run to the next:

| Same on every machine and for every number of cores | Can differ between runs |
|---|---|
| The results and the errors of threads | The order of `Print` lines from several threads, with real browser workers |
| The results of `Parallel For`, because the chunks are joined in the same order | The order in which values arrive on a channel that several threads send to |
| The random numbers of each thread and each chunk | Which thread [[WaitAny]] reports when several finish at the same time |
| The error that `Parallel For` raises: the one of the lowest chunk | When `Done` turns True, and the value of [[CpuCount]] |

The random numbers of each thread and each chunk come from their own stream, so a program that uses them gives the same numbers on every run.

## Limits

- At most 64 threads run at the same time. A thread that starts while 64 are running waits in a queue, and it starts when one of them ends.
- A queued thread cannot run. If a running thread waits for a value that only the queued thread can send, the program deadlocks.
- Values that pass between threads, such as arguments, results, channel values and the data of a `Parallel For`, are limited to 16,777,216 UTF-16 units. Larger data raises error 7.
- A `Parallel For` loop uses at most 64 chunks, and at most as many workers as [[UseCores]] allows. A loop that runs inside a thread, or inside the body of another `Parallel For`, runs its chunks in order on the same thread.
- A `Parallel For` loop with a `Step` of 0 raises error 5.
- Each worker has a number. After about 2,000 threads have failed or been cancelled, the worker numbers reach 2048, and from then on a thread cannot create a [[Channel]].
- Messages between threads move only at these calls: [[Sleep]], `Flip`, `Input`, and the calls `Wait`, `Result`, `Done`, `Receive`, `Send`, [[WaitAll]] and [[WaitAny]]. A main program that computes for a long time without any of them keeps the messages back. Call [[Sleep]] now and then.
- A method call that changes an object held by a module-level variable, such as `g.Add(1)`, is reported as [[WB2602]] in thread code and as [[WB2607]] in a `Parallel For` body. The compiler follows only direct chains of names. An alias such as `Dim x = g` followed by `x.Add(1)`, and an object passed as an argument, are not seen. There the change is made on the copy and is lost.
- In a `Parallel For` body, a read of an array that the body writes, under another name, sees the values from before the loop. The result is the same on every run, but it is not what a sequential loop gives.
- An integer sum in a `Parallel For` loop can overflow where the same sum in a sequential loop would overflow in the middle of the loop, and so raise error 6. The chunked loop does not overflow in the same way.
- There are no locks, no shared memory, and no way to close a channel. A function value cannot be copied to a thread.
- An AI call, a microphone call or a camera call inside a thread raises runtime error [[rt73]], "Advanced feature unavailable", in the browser and in the Go interpreter. Chapters [[ai-models]] and [[microphone-camera]] describe these calls.
- In the in-thread mode, a thread that loops for a long time without any call that waits can keep the other threads from running.

## Exports and browsers without workers

A program that uses threads also runs them in an exported HTML file. The export gives the page permission to start workers from its own inline code. Only programs that use threads or `Parallel For` get that permission. Other exports keep their policy.

When a browser cannot start a worker, the thread runs on the main page instead. Its turns alternate with the other threads, and a `Parallel For` loop runs its chunks on the main page. The results are the same, but the program does not run faster. The native desktop app may also run threads this way.

The program does not wait for threads that are still running when it ends. The IDE shows a hint when that happens.

## QB-mode files

Threads and `Parallel For` are not available in QB-mode files. A QB-mode file that starts a thread or uses `Parallel For` reports [[WB4103]]:

```basic error=WB4103 title="Thread in a QB file"
'$DIALECT: QB
SUB Hello (n%)
    PRINT n%
END SUB
THREAD Hello(3)
```

Write the program in the default dialect when it needs threads.

## Summary

- A thread runs a function on a copy of the program. Its result comes back through `Result`, and its values through a [[Channel]].
- `Done`, `Wait`, `Cancel`, [[WaitAll]] and [[WaitAny]] control the threads. `Result` raises a [[ThreadError]] for a failed or cancelled thread.
- A thread works on copies. A change that it makes to its copy is not seen by the main program.
- `Parallel For` runs a loop in chunks. Its body may write body variables, inner loop variables, reductions and elements `a(v, ...)`.
- Thread code may not write module-level variables, start threads or use builtins that only the main program may use. The codes [[WB2601]] to [[WB2609]] name the rules.
- [[CpuCount]] gives the cores of the host, and [[UseCores]] limits the workers. The results do not depend on them.
