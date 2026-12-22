---
id: control-flow
title: Making decisions and jumping
summary: Every If, Select Case and loop form, Exit and Continue, labels and GoTo, and the forms that need QB mode.
---

A program that only runs its statements from top to bottom can do one thing only. Control flow adds the choices and the
repetitions: a statement runs when a condition holds, a block runs for each value of a selector, a group of statements
runs again and again. This chapter describes every control statement that WasBas accepts. The loops are introduced with
examples in [[loops]], and this chapter gives the complete set of forms and their rules. Two classic forms, `GoSub` and
`On … GoTo`, work only in QB mode and are covered at the end.

## If

The expression `If(condition, yes, no)` returns one of two values. Only the selected expression runs. Both branches must have compatible types. A `While` block may close with `End While` or `Wend`.

An `If` statement runs its statements when a condition is true. The condition may be a `Boolean` or a number, and a
number counts as true when it is not zero. A condition of any other type is WB2106.

The block form ends with `End If`, and it may have any number of `ElseIf` clauses and at most one `Else` clause:

```syntax
If condition Then
    statements
[ElseIf condition Then
    statements]
[Else
    statements]
End If
```

```basic title="A block If with ElseIf and Else"
Dim score As Integer = 72
If score >= 90 Then
    Print "A"
ElseIf score >= 70 Then
    Print "B"
ElseIf score >= 50 Then
    Print "C"
Else
    Print "F"
End If
```
```output
B
```

The clauses are tested from top to bottom, and the first true condition wins. The rest are skipped. An `ElseIf` placed
after `Else` is WB1018, because the `Else` clause has to be the last one.

The single-line form puts the whole `If` on one line. Its statements follow `Then` and are separated by colons. An `Else`
on the same line starts the second group. A single-line `If` takes simple statements only, so a loop or a `Select` inside
it is WB1027.

```basic title="Single-line If"
Dim x As Integer = 5
If x > 3 Then Print "big"
If x Mod 2 = 0 Then Print "even" Else Print "odd"
If x = 5 Then Print "a"; : Print "b"
If 0 Then Print "never" Else Print "zero is false"
```
```output
big
odd
ab
zero is false
```

> [!TIP]
> Use the block form as soon as a branch has more than one statement, or when a later reader will want to add one. The
> single-line form is best for a single guard, such as `If x < 0 Then x = 0`.

## Select Case

`Select Case` compares one value, the subject, with several values in turn. Each `Case` clause lists one or more items,
and the body of the first matching clause runs. The other clauses are skipped, even when they would also match.

```syntax
Select Case subject
    Case item[, item ...]
        statements
    [Case Else
        statements]
End Select
```

Each item has one of four forms:

- A single value, such as `Case 3` or `Case "red"`.
- A list of values separated by commas, such as `Case 1, 2, 3`.
- A range with `To`, such as `Case 2 To 4`. Both ends are included.
- A comparison with `Is`, such as `Case Is < 3`. The keyword `Is` must be followed by one of the comparison operators.

```basic title="Values, ranges and Case Else"
Dim x As Double = 2.5
Select Case x
    Case Is < 3
        Print "below 3"
    Case 2 To 4
        Print "2 to 4"
    Case Else
        Print "else"
End Select
Select Case 7
    Case 1 To 5
        Print "no"
End Select
Print "end"
```
```output
below 3
end
```

The first clause matched, so `2 To 4` was not tried for the value 2.5. The second `Select` has no matching clause and no
`Case Else`, so it runs nothing. Each value in a `Case` must be comparable with the subject. A string item with a numeric
subject is WB2102.

```basic title="Comma lists with strings"
Dim fruit As String = "pear"
Select Case fruit
    Case "apple", "pear"
        Print "pome"
    Case "plum"
        Print "drupe"
End Select
```
```output
pome
```

`Case Else` must be the last clause. Any `Case` clause after `Case Else` is WB1017.

## For … Next

`For … Next` repeats its body for each value of a counter, from a start value to an end value, in steps of `Step`. When
`Step` is missing, the step is 1.

```syntax
For counter = start To end [Step step]
    statements
Next [counter]
```

The loop works in this order. First it sets the counter to the start value. Then it tests the counter against the end
value, and the body runs only if the counter has not passed the end. After the body it adds the step and tests again.
This test-first order means that the body may run zero times.

```basic title="Zero trips and the counter after the loop"
Dim i As Integer
Dim n As Integer
For i = 5 To 1
    n += 1
Next
Print n; i
For i = 1 To 0 Step -1
    n += 1
Next
Print n; i
```
```output
 0 5
 2-1
```

The first loop runs zero times, and the counter keeps the start value 5. The second loop has a negative step, so it runs
for 1 and then 0, and the counter ends at -1, one step past the end. The counter of a loop holds the value that failed the
test, which is the value after the last step.

The counter must be a numeric variable, of type `Integer`, `Long`, `Single` or `Double`. Any other counter is WB2115. The name after `Next` is optional, but when it is given it must match the counter, or the checker reports
WB1015.

`Exit For` leaves the innermost `For` loop at once, and `Continue For` skips to the next value of the counter.

```basic title="Exit For and Continue For in nested loops"
Dim i As Integer
Dim j As Integer
For i = 1 To 3
    For j = 1 To 3
        If j = 2 Then Continue For
        If i = 2 Then Exit For
        Print i; j
    Next
Next
```
```output
 1 1
 1 3
 3 1
 3 3
```

`Exit For` in the inner loop left only the inner loop, and the outer loop went on with `i` equal to 3. `Continue For` in
the inner loop went to `j` equal to 3 without running the rest of the body.

### For Each

`For Each` visits each element of an array or of a collection in order. It has no counter, and its loop variable is set
to the element. The form is:

```syntax
For Each name [As type] In collection
    statements
Next [name]
```

The array form is described in [[arrays]], and the form that reads through a class with a `Count` property and an
item access is described in [[classes]].

## Do … Loop

The `Do` loop has four forms, which differ in where the test stands and whether it is a `While` or an `Until` test.

- `Do … Loop` has no test. It runs until an `Exit Do` leaves it.
- `Do While cond … Loop` tests at the top, so the body may run zero times.
- `Do … Loop While cond` tests at the bottom, so the body runs at least once.
- `Do Until cond … Loop` and `Do … Loop Until cond` place the test at the top and at the bottom in the same way, with the
  test reversed. The body runs while the condition is false.

Writing a test at both the top and the bottom is WB1016.

```basic title="A bottom test and a top-of-loop Until"
Dim n As Integer = 10
Do
    Print n;
    n += 1
Loop While n < 3
Print
n = 0
Do
    n += 1
    Print n;
Loop Until n = 3
Print
```
```output
 10
 1 2 3
```

The first loop runs once, even though its condition is false from the start. The second loop tests after each pass, and it
stops when `n` reaches 3.

`Exit Do` leaves the innermost `Do` loop, and `Continue Do` skips the rest of the body and starts the next pass. In the
next example, `Continue Do` skips the even numbers, and `Exit Do` stops at the first odd number above 7.

```basic title="Exit Do and Continue Do"
Dim n As Integer
Do
    n += 1
    If n Mod 2 = 0 Then Continue Do
    If n > 7 Then Exit Do
    Print n;
Loop
Print
Print n
```
```output
 1 3 5 7
 9
```

The `Continue Do` comes before the `Exit Do` test, so the even values never reach the `Print`. The `Exit Do` finds 9, and
the program prints the counter after the loop.

## While … Wend

`While … Wend` is the older loop form. It tests the condition at the top, as `Do While` does, and it has no bottom test.
Use it when you want the form that most BASIC readers know.

```basic title="While and Wend"
Dim k As Integer = 0
While k < 3
    k += 1
    Print k;
Wend
Print
```
```output
 1 2 3
```

`Exit While` leaves the innermost `While` loop, and `Continue While` starts its next pass. Both forms are accepted, because
`While` is one of the words that `Exit` and `Continue` take. The full list is in the table in the next section.

## Exit and Continue

`Exit` names the kind of block that it leaves, and it must stand inside a block of that kind.

| Statement | Leaves or continues | Allowed inside |
| --- | --- | --- |
| `Exit For` | The innermost `For` loop | A `For` loop |
| `Exit Do` | The innermost `Do` loop | A `Do` loop |
| `Exit While` | The innermost `While` loop | A `While` loop |
| `Exit Select` | The `Select` block | A `Select` block |
| `Exit Sub` | The current Sub | A Sub |
| `Exit Function` | The current Function | A Function |
| `Exit Try` | The `Try` block | A `Try` block |
| `Continue For`, `Continue Do`, `Continue While` | The next pass of that loop | A loop of the same kind |

An `Exit` or `Continue` that is not inside a block of its kind is WB1020 or WB1021. The `Exit Select` example below
shows the statement inside a `Select` that is itself inside a loop.

```basic title="Exit Select inside a loop"
Dim i As Integer
For i = 1 To 3
    Select Case i
        Case 2
            Print "two";
            If i = 2 Then Exit Select
            Print " never";
        Case Else
            Print i;
    End Select
    Print "|";
Next
Print
```
```output
 1|two| 3|
```

`Exit Select` stopped the `Select` block for the value 2 and nothing else, so the `Print "|"` after the block still ran.

## Labels and GoTo

A label gives a name to a place in the program, so that `GoTo` can jump there. A label has one of two forms:

- A name followed by a colon, alone on its line, such as `Start:`. The colon must be followed by the end of the line.
- A whole number at the start of a line, such as `10`. The number is the label, and the statement after it on the same
  line is the labelled statement.

`GoTo` jumps to a label in the same procedure. A jump to a label that does not exist is WB2007. A label name that is used
twice in one procedure is WB2008. The label may stand before or after the jump.

```basic title="GoTo with numeric line labels"
Dim i As Integer
10 i += 1
20 If i < 3 Then GoTo 10
30 Print "i ="; i
GoTo 50
40 Print "skipped"
50 Print "end"
```
```output
i = 3
end
```

The statement `GoTo 50` skipped the `Print "skipped"` line. The jump backwards to `10` repeated the increment. The checker
reports the statement after an unconditional jump as unreachable, WB3002, until the next label. The label on line 40
ends that stretch, so the statement there is not reported.

```basic title="GoTo with named labels, forward and backward"
Dim n As Integer
Print "start"
GoTo Skip
Print "never"
Skip:
n += 1
Print "pass"; n
If n < 3 Then GoTo Skip
Print "end"
```
```output
start
pass 1
pass 2
pass 3
end
```

The forward jump skips the `Print "never"` statement. The backward jump repeats the block after `Skip:` until `n` reaches 3.

`GoTo` may not jump into or out of a `Try` block, which is WB2403, and the label must be in the same procedure as the
jump. The `GoTo` statement is not a substitute for the loops above, and most programs need no `GoTo` at all.

> [!WARNING]
> A `GoTo` into the middle of a block, such as an `If` body or a loop body, is not part of the rules that this chapter
> states. Write your jumps to the level of the statements around them, and use a loop or an `Exit` when you want to leave
> a block.

## Return in a flow

`Return` ends a procedure and gives its value. Its rules belong to the chapter on procedures, [[procedures]]. At the top
level of a program, a `Return` is WB1024. A Sub may not return a value, which is WB1022, and a Function must return one,
which is WB1023.

## Forms that need QB mode

The `GoSub` statement and the `Return` that goes with it, and the `On` statement in all of its forms, including
`On … GoTo`, `On … GoSub` and `On Error`, are QBasic forms. They work only in QB mode, in a file that starts with
`'$DIALECT: QB`, as [[structure]] describes. In a file of the default dialect, the parser reports each of them as
WB4004, "only available in QB mode". There, use `Select Case` for a choice among several values, use a Sub for the code
that a `GoSub` would have called, and use `Try` to handle runtime errors.

```basic error=WB4004
Dim x As Integer = 1
On x GoTo 10
10 Print "ten"
```

```basic error=WB4004
GoSub Greet
End
Greet:
Print "hello"
Return
```

## Common mistakes

The mistakes below are the ones that the checker catches most often in control flow.

```basic error=WB1016
Dim n As Integer
Do While n < 3
    n += 1
Loop While n < 3
```

```basic error=WB1020
Exit For
```

```basic error=WB1018
If 1 > 2 Then
    Print "a"
Else
    Print "b"
ElseIf 2 > 1 Then
    Print "c"
End If
```

```basic error=WB1015
Dim i As Integer
Dim j As Integer
For i = 1 To 3
    Print i
Next j
```

```basic error=WB1027
Dim x As Integer = 1
If x > 0 Then While x < 3
```

## Summary

- `If` runs its block when the condition is true. `ElseIf` and `Else` follow in order, and only the first true branch runs.
  The single-line form takes simple statements only.
- `Select Case` runs the first matching clause. Items are values, comma lists, `To` ranges, or `Is` comparisons.
- `For` runs for each value of its counter, with `Step` as the increment. The counter keeps its failing value after the loop.
- `Do` has a top test or a bottom test, using `While` or `Until`. A `Do` without a test runs until `Exit Do`.
- `While … Wend` tests at the top.
- `Exit` and `Continue` name the kind of block they act on, and they must stand inside a block of that kind.
- Labels are names with a colon alone on a line, or line numbers. `GoTo` jumps within a procedure.
- `GoSub`, `Return` used with `GoSub`, and every form of `On` work only in QB mode. In other files they are WB4004.

## Exercises

1. Write an `If` block that prints `pass` for a score of 50 or more and `fail` otherwise, and check it with the score 49.
2. Use a `For` loop with `Step 2` to add the odd numbers from 1 to 9, and print the sum.
3. Use a `Do` loop with `Exit Do` to find the first whole number whose square is greater than 50, and print it.
4. Write a `Select Case` that prints `small` for values below 10, `medium` for values from 10 to 20, and `large` for
   everything else. Test it with 15.
5. The program below has an error, WB1016. Fix it so that it prints the numbers 1 to 3.

```basic error=WB1016
Dim n As Integer
Do While n < 3
    n += 1
    Print n;
Loop While n < 3
```

## Solutions

### Exercise 1

```basic title="A pass mark"
Dim score As Integer = 49
If score >= 50 Then
    Print "pass"
Else
    Print "fail"
End If
```
```output
fail
```

### Exercise 2

```basic title="Sum of the odd numbers"
Dim k As Integer
Dim total As Integer
For k = 1 To 9 Step 2
    total += k
Next
Print total
```
```output
 25
```

### Exercise 3

```basic title="The first square above 50"
Dim n As Integer = 0
Do
    n += 1
    If n * n > 50 Then Exit Do
Loop
Print n
```
```output
 8
```

### Exercise 4

```basic title="Three size classes"
Dim v As Integer = 15
Select Case v
    Case Is < 10
        Print "small"
    Case 10 To 20
        Print "medium"
    Case Else
        Print "large"
End Select
```
```output
medium
```

### Exercise 5

The loop tests `n < 3` at the bottom as well as at the top, which is the double test that WB1016 reports. The fix keeps
the bottom test and removes the top one, so the body runs at least once.

```basic title="One test only"
Dim n As Integer
Do
    n += 1
    Print n;
Loop While n < 3
Print
```
```output
 1 2 3
```
