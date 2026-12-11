---
id: performance
title: Performance and Limits
summary: Learn how WasBas compiles programs to WebAssembly, what the build profiles change, which operations are fast or slow, and which limits stop a program.
---

A WasBas program is not interpreted line by line in the browser. The compiler turns it into WebAssembly, a compact binary format that the browser runs at close to native speed. The same program runs in the headless service too, and there it is interpreted from an intermediate form. This chapter explains what happens between your source file and the running code, which build profile you should choose, which operations cost more than others, and which limits stop a program that runs too long or uses too much.

Most programs need none of this. Write clear code first, then measure. Come back to this chapter when a loop is slow, a string grows too large, or a program stops with a limit. The collection costs in chapter [[collections]] and the cost of generic instances in chapter [[generics]] are the parts of the language where the choice of structure matters most.

## From source to WebAssembly

Compilation has four steps, and each one leaves its result for the next:

1. The parser reads the source text and builds a syntax tree. Errors such as [[WB1013]] are reported here.
2. The checker, called sema, resolves names, types and generic instances. Errors such as [[WB2301]] are reported here.
3. The lowering step turns the checked program into an intermediate representation, called IR. Exception handling, loops and procedure calls become IR operations.
4. The code generator turns the IR into WebAssembly. The result is a module that the browser instantiates.

Before code generation, the IDE and Release profiles run an optimizer over the IR. It folds constants, removes repeated work and checks that cannot fail, moves work that does not change out of loops, inlines small procedures and unrolls short loops. It also keeps a `TYPE` value that never leaves its procedure in plain variables, and it turns a string that grows in a loop into a string builder. A program that the optimizer changes prints the same output and stops with the same errors on the same lines.

The headless service, which runs programs for tests and for the command-line tools, does not produce WebAssembly. It compiles the IR at level 1 and runs it in an interpreter. The results are the same, but the interpreter is slower than the browser, and its limits are stricter.

## Build profiles

A build profile sets how the compiler treats a program. The profile labels that the editor shows are Debug, IDE and Release. The differences are these:

| Profile | Target | Optimizer | Fuel checks | Names kept | Use it for |
|---|---|---|---|---|---|
| Debug | WebAssembly | off | on | yes | finding the cause of a wrong result |
| IDE | WebAssembly | on | on | yes | everyday editing and running; the default |
| Release | WebAssembly | on | off | no | a finished program that runs fast |

*Fuel checks* are counters that the compiled code updates at each loop back-edge and at each entry into a recursive procedure. When the counter runs out, the program stops with a limit error. Fuel checks protect the browser from a program that never ends, and they cost a little time in every pass. Release leaves them out, so a Release program that loops forever keeps running until the page stops it. Test a program in IDE before you choose Release.

*Names kept* means that the compiled module carries the names of procedures and variables, so the debugger can show them. Debug and IDE keep the names, and Release drops them, which makes the module smaller.

Debug does not optimize, so every operation runs as you wrote it. Use Debug when you want the statements to behave exactly as written while you trace a wrong result, and IDE or Release when you want speed.

> [!QBASIC]
> QBasic has no build profiles. Its programs run in one mode, and the profiles of this chapter are specific to WasBas.

## Integers, Longs and Doubles

The integer types have a fixed size, and an operation that goes beyond the size wraps around. `Integer` is 32 bits, so the largest value is 2147483647, and adding 1 gives -2147483648. `Long` is 64 bits, and `Double` is a 64-bit floating-point number. Arithmetic on `Integer` and `Long` is fast, because the processor does it in one step. Arithmetic on `Double` is also fast, but its results are approximate. In WebAssembly, an array of `Byte`, `SByte`, `Short`, `UShort` or `Boolean` stores each element in one or two bytes, so it needs less memory than an `Integer` array of the same length.

The next program adds 1 to the largest `Integer`. Nothing stops the addition, so the value wraps:

```basic title="Integer arithmetic wraps around"
Dim x As Integer = 2147483647
x = x + 1
Print x
```
```output
-2147483648
```

The option `Option Checked On` changes the wrap into an error. The next program does the same addition with the option on, and the program stops with runtime error 6, "Overflow":

```basic runtime-error=6 title="Checked arithmetic raises an error"
Option Checked On
Dim x As Integer = 2147483647
Print "before"
x = x + 1
Print x
```
```output
before
```

The option adds a check to the integer operations. Use it while you test a program, and leave it off when the wrapping is the intended result. A `Long` holds larger values, and it is the type to choose for totals that may grow large:

```basic title="A Long holds the larger sum"
Dim big As Long = 2147483647
big = big + 1
Print big
```
```output
 2147483648
```

## Loops and procedure calls

A loop costs one check of its condition and one jump for each pass. A procedure call costs the call and the copy of its arguments. A `ByVal` parameter that is a `TYPE` value is copied when the procedure starts, so a large `TYPE` passed by value in a loop costs a copy on every call. Pass such a value `ByRef` when the procedure does not change it and the copy is not needed.

The next program sums the numbers from 1 to 100000 with a `Long`. The loop runs 100000 passes, and the sum is kept in a `Long` so that it does not wrap:

```basic title="A loop that sums a hundred thousand numbers"
Dim total As Long
Dim i As Long
For i = 1 To 100000
    total += i
Next
Print total
```
```output
 5000050000
```

The sum is the formula n times n+1 divided by 2, which gives 5000050000 for n = 100000. The loop does the same work in both the browser and the headless service, so a loop of this size completes quickly in either.

Recursion costs a call for each level. The interpreter has a limit on the depth of nested calls, and deep recursion stops with error 28. A loop that does the same work usually needs no more memory and runs without the depth limit.

## Strings

A string is a sequence of characters, and its length is limited, as the next section explains. Joining two strings with `&` creates a new string and copies both parts into it. A loop that adds one character to a string at the end would copy the whole string in every pass, so the total work would grow with the square of the length. In the IDE and Release profiles, the optimizer turns a loop that only appends to a string into a string builder: the text grows in one buffer, and the string is made once after the loop. Debug runs no optimizer, and a loop that also reads the string, for example with `Len`, keeps the copies. The next program builds a string of 1000 characters, one at a time, and prints its length:

```basic title="Building a string in a loop"
Dim s As String
Dim i As Integer
For i = 1 To 1000
    s = s & "a"
Next
Print Len(s)
```
```output
 1000
```

For a few hundred characters, the copy costs nothing you would notice. For many thousands in a loop that cannot use the string builder, collect the pieces in a `List(Of String)` and join them at the end, as the exercises show.

The limit of a string is 16,777,216 code units. A concatenation that would make a longer string stops the program with error 7, "Out of memory". Error 7 cannot be caught, as chapter [[exceptions]] explains. Keep the text that you build well below the limit.

## Collections

The costs of the prelude collections are in the table of chapter [[collections]]. The most important rule is that a `List` is fast when you add or remove at its end, and slow when you insert or remove in front of its items. A loop that calls `RemoveAt(0)` on a list of ten thousand items moves almost fifty million items in total. Use a `Queue` when items leave from the front.

A `Map` or a `Set` is fast for lookups by key, but a `String` key takes time in proportion to its length, because the key must be read in full. Keys that are short numbers are the fastest choice.

`Keys()`, `Values()`, `ToList()` and `ToArray()` build a new collection each time they are called. Calling `Keys()` in the test of a loop builds a list in every pass. Store the result in a variable before the loop.

## Generic instances

Each list of type arguments makes a separate copy of a generic class or procedure, as chapter [[generics]] explains. A generic class used with ten different types has ten copies of its code. The copies make the program larger, but they do not make it slower. A generic procedure used with one type is as fast as an ordinary procedure.

The compiler limits how deeply generic instances may nest. An instance that creates an instance that creates an instance, and so on, stops at 16 levels, and the compiler reports [[WB5009]] at the place where the chain goes too deep.

## Limits

A program may not run forever, and it may not use all the memory of the host. The limits below are the ones that a program can reach. Their values are the defaults, and the host may set them differently.

| Limit | Default | What happens |
|---|---|---|
| steps in the interpreter | 50,000,000 | the program stops with a limit error |
| time of a headless run | 5 seconds | the run stops |
| time of an interpreter run | 10 seconds | the run stops |
| output of a headless run | 1 MiB | the run stops |
| depth of nested calls | 10,000 | error 28, "Out of stack space" |
| code units in a string | 16,777,216 | error 7, "Out of memory" |
| source files in a project | 200 | the project is refused |
| size of the source of a project | 2 MiB | the project is refused |
| characters in one source line | 10,000 | the line is refused |
| nesting of blocks | 256 | the source is refused |
| nesting of expressions | 512 | the source is refused |
| nesting of generic instances | 16 | [[WB5009]] |

In the browser, the fuel checks of Debug and IDE stop a loop that never ends. The stop is an error that cannot be caught, the same as the limits above. Release has no fuel checks, so a loop that never ends runs until the page is closed or the host stops it.

The headless service stops a program by counting steps in the interpreter, and by the time of the run. A program that is close to 50 million steps is close to the limit, and a change of a few lines can push it over. Test a long-running program with the headless service before you rely on it in a larger program.

> [!NOTE]
> The limit values are the defaults of the compiler and the service. They may change between versions. Read the reference topic for the version you use if a program stops at a limit that this table does not list.

## What is fast and what is slow

The following list gives the rough order of the costs. The most expensive items come first.

- A string that is built by repeated concatenation without the string builder (in Debug, or in a loop that also reads the string), or a list whose front is removed in a loop: the cost grows with the square of the size.
- A collection operation that scans all its items, such as `Contains` on a list: the cost grows with the size.
- A `Map` or `Set` lookup by a `String` key: the cost depends on the length of the key.
- Arithmetic on integers and doubles, and loops over arrays: each pass is a few steps.
- A call of a procedure with a small argument: a few steps.

When a program is slow, look for the first item in the list above. Changing a list to a map, or a string build to a list join, is often the whole fix.

## Common mistakes

### A loop that never ends in Release

A Release build has no fuel checks. A loop whose condition never becomes false runs until the page is stopped. Test a program in IDE, which keeps the checks, before you choose Release.

### A string that outgrows its limit

Building a string without a check on its length can reach the limit, and the program then stops with error 7. The limit cannot be caught, so the handler never runs. Keep the string small, or split the work into several strings.

### Relying on integer wrap-around by accident

Integer arithmetic wraps, and it does so silently unless the option `Option Checked On` is set. A total that grows past 2147483647 becomes negative without a warning. Use `Long` for totals that may grow large.

## Summary

- WasBas compiles a program through a syntax tree, a checker, an intermediate representation and an optimizer to WebAssembly. The headless service interprets the intermediate form instead.
- In IDE and Release, the optimizer removes repeated work and checks that cannot fail, inlines small procedures, unrolls short loops and turns a string that grows in a loop into a string builder.
- Debug runs without an optimizer and with fuel checks, IDE is the default, and Release has no fuel checks and no names.
- Integer arithmetic wraps around. `Option Checked On` turns an overflow into runtime error 6.
- A string that is built by concatenation in a loop costs more with each pass unless the optimizer turns the loop into a string builder, and its length is limited to 16,777,216 code units.
- The limits are the step count, the time of a run, the output size, the depth of calls, the size of strings and the size of the source.

## Exercises

1. Sum the numbers from 1 to 100000 in a `Long`, but add only the even numbers. Print the sum. Hint: use `Step 2` in the `For` loop, starting at 2.
2. Show that an `Integer` product wraps: print 65536 times 65536. The result is 2 to the power of 32, which does not fit in an `Integer`.
3. Build a string of 500 copies of the letter "x" with a loop and print its length. Then build the same text by collecting 500 copies in a `List(Of String)` and joining them with a loop, and print its length too.
4. Count the prime numbers below 100 with a loop and trial division, and print the count. A number is prime when no number from 2 up to its square root divides it.
5. Move a `Vec2` point 4 times by the velocity `Vec2(0.5, 0.25)` and print its X and Y values. Use a loop and the `+` operator.

## Solutions

### Exercise 1

The loop starts at 2 and steps by 2, so it visits only the even numbers. The sum of the even numbers up to 100000 is 50000 times 50001, which is 2500050000:

```basic title="Solution 1: the sum of the even numbers"
Dim total As Long
Dim i As Long
For i = 2 To 100000 Step 2
    total += i
Next
Print total
```
```output
 2500050000
```

### Exercise 2

The product 2 to the power of 32 wraps to 0, because the low 32 bits of the product are all zero:

```basic title="Solution 2: an Integer product that wraps"
Dim p As Integer = 65536 * 65536
Print p
```
```output
 0
```

### Exercise 3

Both loops build the same text. The first concatenates the letter in each pass, and the second collects the pieces in a list and joins them at the end:

```basic title="Solution 3: concatenation and a list join"
Dim s As String
Dim i As Integer
For i = 1 To 500
    s = s & "x"
Next
Print "by concatenation: " & Len(s)

Dim parts As New List(Of String)
For i = 1 To 500
    parts.Add("x")
Next
Dim joined As String
For i = 0 To parts.Count - 1
    joined = joined & parts(i)
Next
Print "by list: " & Len(joined)
```
```output
by concatenation: 500
by list: 500
```

The join in the second part still concatenates, so this exercise shows the form of the code, not a speed gain for 500 items. In IDE and Release, the optimizer can turn both loops into a string builder. The list pays off for many thousands of items in a loop that cannot use the builder, where it avoids the repeated copies.

### Exercise 4

Each candidate is tested against the primes up to its square root. The primes below 100 are 25 in number:

```basic title="Solution 4: counting primes below 100"
Dim count As Integer
Dim n As Integer
Dim d As Integer
Dim prime As Boolean
For n = 2 To 99
    prime = True
    For d = 2 To n - 1
        If d * d > n Then Exit For
        If n Mod d = 0 Then
            prime = False
            Exit For
        End If
    Next
    If prime Then count += 1
Next
Print "primes below 100: " & count
```
```output
primes below 100: 25
```

### Exercise 5

Each pass adds the velocity to the point. Four passes move the point by (2, 1):

```basic title="Solution 5: moving a point"
Dim point As Vec2 = Vec2(0, 0)
Dim velocity As Vec2 = Vec2(0.5, 0.25)
Dim i As Integer
For i = 1 To 4
    point = point + velocity
Next
Print point.X & "," & point.Y
```
```output
2,1
```
