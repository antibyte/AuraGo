---
id: fixture
title: Fixture
summary: A test chapter that uses every handbook extension once.
---

This chapter is the test bed of the handbook build. It uses every Markdown extension once and has one example of
every mode. It links to [[Len]], to [[ref-len--example|the Len example]], to [[WB2207]], to
[[rt-9|runtime error 9]], to [[List.Add]], to the [[fixture--callouts|callouts]] and to the
[[fixture-modes|table of modes]].

## Programs that run

A graphics example runs a fixed number of frames, and the build keeps a picture of the last one.

```basic graphics frames=3 title="Three circles"
Dim i As Integer
Screen 320, 180
Cls RGB(16, 20, 40)
For i = 1 To 3
    Circle 80 * i, 90, 24, RGB(255, 200, 60)
    Flip
Next
```

The `keys` attribute queues key presses for `InKey`.

```basic keys="ab" title="Reading keys"
Dim k As String
k = InKey
Print "["; k; "]"
k = InKey
Print "["; k; "]"
```
```output
[a]
[b]
```

A project example has several files. The entry file is `main.bas`.

```basic project="greeting" file="main.bas"
Import Greeter
SayHello "Ada"
```
```basic project="greeting" file="greeter.bas"
Public Sub SayHello(who As String)
    Print "Hello, " & who
End Sub
```
```output
Hello, Ada
```

## Programs that stop early

The checker rejects an `Exit For` outside a loop.

```basic error=WB1020
Print "Start"
Exit For
```

An endless loop is compiled but not run.

```basic no-run
Do
    Print "Forever"
Loop
```

A fragment is only parsed.

```basic fragment
If score > 100 Then
    Print "High score"
End If
```

## Callouts

> [!TIP]
> A tip shows a shortcut.

> [!NOTE]
> A note adds background.

> [!WARNING]
> A warning points out a trap.

> [!QBASIC]
> This box compares WasBas with QBasic and Visual Basic.

## Syntax and plain text

```syntax
For *counter* = *start* To *end* [Step *step*]
    *statements*
Next [*counter*]
```

```text
project/
  main.bas
  greeter.bas
```

## Modes at a glance {#fixture-modes}

| Mode | Runs the program | Compares the output |
|---|---|---|
| run | yes | when an output block follows |
| graphics | yes, for a number of frames | no |
| error | no | no |
| runtime-error | until the error | when an output block follows |
| no-run | no | no |
| fragment | no | no |

## Len {#ref-len}

{{signatures Len}}

Returns the number of characters in a string.

#### Example

```basic title="Measuring a word"
Dim word As String
word = "Hello"
Print Len(word)
```
```output
 5
```

## Input {#ref-input}

{{names LineInput}}

{{signatures Input}}

Reads a line from the console into a variable.

#### Example

```basic stdin="Bob"
Dim n As String
Input "Name"; n
Print "Hi "; n
```
```output
Name? Bob
Hi Bob
```

## List {#cls-list}

A list keeps items in order and grows as you add more.

### List.Add {#cls-list-add}

Adds an item at the end of the list.

## WB2207 {#wb-2207}

{{diagnostic WB2207}}

A member is marked `Overrides`, but no base class has a matching `Overridable` member.

## 9 · Subscript out of range {#rt-9}

{{runtime 9}}

#### Cause

```basic runtime-error=9
Dim scores(2) As Integer
Print "Before"
scores(5) = 1
Print "After"
```
```output
Before
```
