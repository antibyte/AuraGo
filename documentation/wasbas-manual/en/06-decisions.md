---
id: decisions
title: Making decisions
summary: Choose what a program does with If, ElseIf and Else, comparisons, And, Or, Not and Select Case.
---

A program that does the same thing every time is not very useful. Real programs check something first: is the score
high enough, is the password right, did the player press the left arrow? This chapter shows how WasBas makes a
decision. You write a *condition* with comparisons, combine conditions with `And`, `Or` and `Not`, and choose one
path out of several with `If` and `Select Case`. Chapter 7 adds loops, so this chapter uses none.

## One decision

A decision asks a question that has two answers. The question is a *condition*, a statement that is either true or
false. The program runs one part of the code when the condition is true and another part when it is false. The
simplest form is `If … Then … Else … End If`:

```basic title="Adult or minor"
' Print one of two messages, depending on the age
Dim age As Integer = 16
If age >= 18 Then
    Print "You may vote."
Else
    Print "You may not vote yet."
End If
```
```output
You may not vote yet.
```

The condition is `age >= 18`, a comparison. It is true for 18 and for every larger age, and false otherwise. When it is
true, the statements between `Then` and `Else` run. When it is false, the statements between `Else` and `End If` run.
Exactly one of the two parts runs. Each part is a *branch*, and the program continues after `End If` either way.

If you only need a branch for the true case, leave out `Else`. The program then does nothing when the condition is
false:

```basic title="A message only for large numbers"
' Print a message only when the number is above 100
Dim count As Integer = 42
If count > 100 Then
    Print "That is a lot."
End If
Print "count is " & count
```
```output
count is 42
```

## Comparisons

A comparison sets two values side by side and asks how they relate. WasBas has six comparison operators:

| Operator | Question it answers |
|---|---|
| `=` | is the left value equal to the right value? |
| `<>` | is the left value not equal to the right value? |
| `<` | is the left value less than the right value? |
| `<=` | is the left value less than or equal to the right value? |
| `>` | is the left value greater than the right value? |
| `>=` | is the left value greater than or equal to the right value? |

A comparison gives a `Boolean` result, which is `True` or `False`. Inside a condition the `=` sign means "equal to".
In a statement such as `x = 5` it stores a value instead, and that statement is an *assignment*, not a comparison.
The next example uses comparisons as values:

```basic title="Comparisons as values"
' A comparison gives True or False, so it can be printed and stored
Dim x As Integer = 7
Print "x = 7 is " & (x = 7)
Print "x <> 7 is " & (x <> 7)
Print "x < 10 is " & (x < 10)
Print "x >= 8 is " & (x >= 8)
```
```output
x = 7 is True
x <> 7 is False
x < 10 is True
x >= 8 is False
```

The parentheses around each comparison are needed. The `&` operator binds more tightly than a comparison, so
`"x = 7 is " & x = 7` would first join the text and the number, and then compare the text with 7. The
[[WB2102]] example in the section on common mistakes shows what the compiler reports for that line.

Numbers of different types compare by their value. An `Integer` and a `Double` that hold the same value are equal:
`3 = 3.0` is `True`. Fractions need care, because most of them are stored with a small rounding error:

```basic title="Rounding in comparisons"
' 0.1 + 0.2 is stored as a number a little above 0.3
Dim sum As Double = 0.1 + 0.2
Print "0.1 + 0.2 = 0.3 is " & (sum = 0.3)
```
```output
0.1 + 0.2 = 0.3 is False
```

> [!WARNING]
> Do not compare two `Double` values for equality when a small difference does not matter. Compare with a range
> instead, for example `Abs(sum - 0.3) < 0.000001`, or round the numbers first. Chapter 18 covers `Abs` and rounding.

## Boolean values

The type `Boolean` stores one of two values, `True` or `False`. A new `Boolean` variable starts as `False`. `Print`
writes the words `True` and `False` without a leading space, and the `&` operator does the same:

```basic title="Boolean variables"
' A Boolean variable holds the result of a comparison
Dim isOpen As Boolean
Print "isOpen starts as " & isOpen
isOpen = 3 > 5
Print "after 3 > 5, isOpen is " & isOpen
Dim ready As Boolean = True
Print "ready: " & ready
```
```output
isOpen starts as False
after 3 > 5, isOpen is False
ready: True
```

Inside a condition, a `Boolean` variable works without a comparison. `If ready Then` does the same job as
`If ready = True Then`. A number works as a condition too. Zero counts as false, and every other number counts as true. The next
example uses that rule with a plain `Integer`:

```basic title="Numbers as conditions"
' Zero is false; any other number is true
Dim lives As Integer = 2
If lives Then Print "still playing"
lives = 0
If lives Then Print "never printed" Else Print "no lives left"
```
```output
still playing
no lives left
```

A string is not a condition. Using one is a compile error, as the common mistakes section shows.

## Combining conditions: And, Or and Not

Three operators combine conditions:

- `a And b` is `True` only when both *a* and *b* are `True`.
- `a Or b` is `True` when at least one of *a* and *b* is `True`.
- `Not a` is `True` when *a* is `False`, and `False` when *a* is `True`.

```basic title="And, Or and Not"
' Print the results for two Boolean values
Dim a As Boolean = True
Dim b As Boolean = False
Print "a And b: " & (a And b)
Print "a Or b:  " & (a Or b)
Print "Not a:   " & (Not a)
```
```output
a And b: False
a Or b:  True
Not a:   False
```

A range check reads most clearly with `And` between two comparisons, one for each end of the range:

```basic title="A range check"
' The score is valid when it is at least 0 and at most 100
Dim score As Integer = 72
If score >= 0 And score <= 100 Then
    Print "valid score: " & score
Else
    Print "score out of range"
End If
```
```output
valid score: 72
```

### Precedence

Operators with higher precedence are worked out first. In WasBas the comparisons come before `Not`, `And` and `Or`,
so a comparison needs no parentheses inside a condition. Arithmetic and `&` come before the comparisons. The next
example shows what that means:

```basic title="Comparisons before And and Not"
' Comparisons are worked out before And, Or and Not
Dim x As Integer = 4
If x > 3 And x < 10 Then Print "x is between 3 and 10"
Print "Not x = 4 is " & (Not x = 4)
Print "2 + 3 = 5 is " & (2 + 3 = 5)
```
```output
x is between 3 and 10
Not x = 4 is False
2 + 3 = 5 is True
```

`Not x = 4` means `Not (x = 4)`. Here `x = 4` is `True`, so `Not` makes the result `False`.

> [!NOTE]
> On whole numbers, `And`, `Or`, `Not` and `Xor` work bit by bit instead of as conditions. For example, `6 And 3` is 2.
> This chapter uses them only on `Boolean` values. [[operators]] describes the bit-level rules, and it also describes
> `AndAlso` and `OrElse`, which stop as soon as the answer is known.

## Several choices: ElseIf and Else

When more than two answers are possible, put `ElseIf` clauses between `If` and `Else`. The program tests the
conditions from top to bottom. The first branch whose condition is true runs, and all the others are skipped:

```syntax
If *condition* Then
    *statements*
ElseIf *condition* Then
    *statements*
Else
    *statements*
End If
```

You may write as many `ElseIf` clauses as you need. `Else` is optional, it may appear only once, and it must come
after every `ElseIf`.

```basic title="Grades from a score"
' Pick the grade for a score; the tests run from the top down
Dim score As Integer = 83
If score >= 90 Then
    Print "Grade: A"
ElseIf score >= 80 Then
    Print "Grade: B"
ElseIf score >= 70 Then
    Print "Grade: C"
Else
    Print "Grade: D or lower"
End If
```
```output
Grade: B
```

The score 83 is not at least 90, so the first test fails. It is at least 80, so the second test succeeds and its branch
runs. The tests after it are not checked at all. A score of 95 would make the first test true, and the program would
print `Grade: A` and skip the rest. The order of the tests therefore matters, and the common mistakes section shows
what goes wrong when the order is reversed.

## One line

A short decision fits on one line. The single-line form puts the condition, `Then` and the statements on the same
line, with an optional `Else` at the end:

```syntax
If *condition* Then *statement* [Else *statement*]
```

Several statements may follow `Then` when they are separated by colons. All of them belong to the `Then` part, up to
an `Else` or the end of the line:

```basic title="Single-line If"
' Short decisions can share one line; a colon adds a second statement to the Then part
Dim balance As Integer = 40
If balance < 50 Then Print "low balance" Else Print "balance ok"
Dim total As Integer = 3
If total > 2 Then Print "big": total = 0
Print "total is " & total
```
```output
low balance
big
total is 0
```

A single-line `If` cannot hold a `For`, `Do`, `While` or `Select Case` statement. Use the block form for those. The
compiler reports the mistake as [[WB1027]].

## Select Case

`If` with many `ElseIf` clauses tests one value again and again. `Select Case` is the better form when one value
decides between several answers. It compares the value with each `Case` in turn, from top to bottom. The first `Case`
that matches runs, and the rest are skipped:

```syntax
Select Case *subject*
    Case *value* [, *value*] ...
        *statements*
    Case *from* To *to*
        *statements*
    Case Is *operator* *value*
        *statements*
    Case Else
        *statements*
End Select
```

A `Case` line takes one of four forms:

- a single value, such as `Case 1`;
- a list of values separated by commas, such as `Case 6, 7`;
- a range with `To`, such as `Case 2 To 5`. Both ends belong to the range;
- a comparison with `Is`, such as `Case Is < 0`.

`Case Else` runs when no other `Case` matches. It is optional, and it must be the last `Case`. When no `Case` matches
and there is no `Case Else`, nothing in the block runs.

```basic title="Select Case with values, lists and ranges"
' Name the part of the week for a day number from 1 to 7
Dim day As Integer = 6
Select Case day
    Case 1
        Print "Monday"
    Case 2 To 5
        Print "weekday"
    Case 6, 7
        Print "weekend"
    Case Else
        Print "not a day"
End Select
```
```output
weekend
```

The comparison form is useful when the cases are ranges that are open at one end:

```basic title="Select Case with Is"
' Describe a temperature with comparisons in the Case lines
Dim temp As Integer = -4
Select Case temp
    Case Is < 0
        Print "freezing"
    Case Is < 15
        Print "cool"
    Case Is < 25
        Print "mild"
    Case Else
        Print "warm"
End Select
```
```output
freezing
```

A `Double` subject works with the same forms. `Case 2 To 4` matches any value from 2 up to 4, including fractions such
as 2.5. In the next example, 2.5 is also below 3, so the first `Case` matches and the second one is never tried:

```basic title="A Double subject"
' 2.5 is below 3, so the first matching Case runs and the others are skipped
Dim x As Double = 2.5
Select Case x
    Case Is < 3
        Print "below 3"
    Case 2 To 4
        Print "2 to 4"
    Case Else
        Print "else"
End Select
```
```output
below 3
```

The next example shows a `Select Case` that matches nothing:

```basic title="No matching Case"
' Only the first matching Case runs; with no match and no Case Else, nothing runs
Dim n As Integer = 7
Select Case n
    Case 1 To 5
        Print "small"
End Select
Print "done"
```
```output
done
```

### Text

A `String` subject works with `Case` values and ranges too. Strings are compared one UTF-16 code unit at a time, in
the order of the character codes. The comparison is case-sensitive: a capital letter has a smaller code than any
lowercase letter, so `"B" < "a"` is `True`:

```basic title="Select Case on text"
' Compare text with values and with a list of alternatives
Dim command As String = "stop"
Select Case command
    Case "go", "start"
        Print "moving"
    Case "stop"
        Print "halted"
    Case Else
        Print "unknown command"
End Select
```
```output
halted
```

The same rule holds for comparisons in conditions. The next example shows why a capital letter behaves differently:

```basic title="Capital letters sort first"
' "M" has a smaller code than "a", and "Mango" differs from "mango"
Dim word As String = "Mango"
If word < "apple" Then Print "Mango comes first"
Print "same as mango? " & (word = "mango")
```
```output
Mango comes first
same as mango? False
```

> [!NOTE]
> `Exit Select` leaves a `Select Case` block early, like `Exit For` leaves a loop. [[control-flow]] covers it with the
> other forms of control flow.

## Common mistakes

Each of the following programs has a mistake that the compiler reports. The output shows the error code. Read the
message in the IDE to find the line that needs the fix.

### A block If without End If

A block `If` needs its `End If`. Without it, the compiler reports the missing closing line:

```basic error=WB1013 title="An If without End If"
' Mistake: the block If has no End If
Dim score As Integer = 75
If score >= 50 Then
    Print "pass"
```

The compiler reports [[WB1013]], "'If' is missing its 'End If'". The fix is to add the closing line after the last
statement of the block.

### Case Else in the middle

`Case Else` catches every value that no other `Case` catches, so it must come last. A `Case` after it is an error:

```basic error=WB1017 title="Case Else before another Case"
' Mistake: Case Else stands before Case 2
Dim n As Integer = 2
Select Case n
    Case Else
        Print "other"
    Case 2
        Print "two"
End Select
```

The compiler reports [[WB1017]], "'Case Else' must be the last Case". The fix is to move `Case Else` to the bottom.

### Case outside Select Case

Each `Case` line belongs to a `Select Case` block. Written inside an `If` block, it has no block to belong to:

```basic error=WB1028 title="Case inside an If block"
' Mistake: the Case line belongs to a Select Case, not to an If
Dim n As Integer = 2
If n = 2 Then
    Case 2
        Print "two"
End If
```

The compiler reports [[WB1028]], "'Case' is only allowed inside 'Select Case'". The fix is to write `Select Case n`
where the `If` stands, or to use `If n = 2 Then` with its own statements.

### Comparing text with a number

Two values can be compared only when their types fit together. Here the `&` operator runs before the comparison, so
the line compares the text with the number 7:

```basic error=WB2102 title="A comparison joined with &"
' Mistake: & binds more tightly than =, so this compares text with 7
Dim x As Integer = 7
Print "x = 7 is " & x = 7
```

The compiler reports [[WB2102]], "Operator '=' is not defined for String and Integer". The fix is the parenthesized form
from the comparisons section: `Print "x = 7 is " & (x = 7)`.

### A string as a condition

A condition must be a `Boolean` or a number. Text is neither, even when it reads "yes":

```basic error=WB2106 title="A String as a condition"
' Mistake: the condition is text, not a Boolean
Dim answer As String = "yes"
If answer Then Print "confirmed"
```

The compiler reports [[WB2106]], "A condition must be Boolean or numeric, found String". The fix is to compare the text
with the answer you expect: `If answer = "yes" Then`.

### ElseIf after Else

`ElseIf` must come before `Else`. An `ElseIf` after it is an error:

```basic error=WB1018 title="ElseIf after Else"
' Mistake: the ElseIf stands after the Else
Dim n As Integer = 1
If n = 1 Then
    Print "one"
Else
    Print "other"
ElseIf n = 2 Then
    Print "two"
End If
```

The compiler reports [[WB1018]], "'ElseIf' cannot follow 'Else'". The fix is to move the `Else` branch to the end.

### The first true test wins

Not every mistake is an error. When the tests overlap, the first true one decides, and the others are never checked.
This version lists the tests from the smallest threshold up, so a score of 95 gets the wrong grade:

```basic title="Tests in the wrong order"
' Mistake: the test for 80 comes before the test for 90
Dim score As Integer = 95
If score >= 80 Then
    Print "Grade: B"
ElseIf score >= 90 Then
    Print "Grade: A"
End If
```
```output
Grade: B
```

The fix is to test the largest threshold first, as in the grades example earlier in this chapter.

## Summary

- A condition is true or false. `If … Then … Else … End If` runs one branch, depending on the condition.
- The comparisons `=`, `<>`, `<`, `<=`, `>` and `>=` give a `Boolean` result. In a condition, `=` means "equal to".
- `And` needs both sides to be `True`, `Or` needs one, and `Not` reverses a condition. Comparisons are worked out
  before `Not`, `And` and `Or`, but `&` is worked out before the comparisons, so parenthesize a comparison that you
  join with `&`.
- `ElseIf` clauses come before `Else`. The first true condition wins, so test the most specific condition first.
- A single-line `If` puts `Then` and the statements on one line. Colons separate several statements.
- `Select Case` compares one value with several `Case` lines. The first match runs, `To` gives an inclusive range,
  `Is` gives a comparison, and `Case Else` comes last.
- Strings compare by character code, so capital letters sort before lowercase letters.

The reference entries [[If]], [[Select]] and [[Boolean]] give every form and the exact rules.

## Exercises

1. Ask for a number with `Input` and print whether it is positive, negative or zero.
2. Store a temperature in a variable. Print "Wear a warm coat." below 10 degrees, "Take a light jacket." from 10 to 19,
   and "Shorts are fine." from 20 upward.
3. Store three integers in `a`, `b` and `c`. Print `True` when `a` is the largest of the three, and `False` otherwise.
   Use a comparison for each part of the condition.
4. Rewrite the grades example with `Select Case`, using `To` ranges for the grades A to C.
5. Store a traffic light color as text, for example `"yellow"`. Print "Go.", "Prepare to stop." or "Stop.", with
   `Case Else` for any other text.

## Solutions

### Exercise 1

Test the value against zero. The `ElseIf` tests the negative case, and `Else` catches zero:

```basic stdin="-4" title="Solution 1: sign of a number"
' Report the sign of a number that the user types
Dim number As Integer
Input "Number"; number
If number > 0 Then
    Print "positive"
ElseIf number < 0 Then
    Print "negative"
Else
    Print "zero"
End If
```
```output
Number? -4
negative
```

### Exercise 2

The thresholds come in order from the lowest, so each `ElseIf` needs only its upper limit:

```basic title="Solution 2: clothing advice"
' Choose the advice from the temperature in degrees
Dim temp As Integer = 14
If temp < 10 Then
    Print "Wear a warm coat."
ElseIf temp < 20 Then
    Print "Take a light jacket."
Else
    Print "Shorts are fine."
End If
```
```output
Take a light jacket.
```

### Exercise 3

Each part of the condition is a comparison, and `And` joins the two parts:

```basic title="Solution 3: the largest of three"
' a is the largest when it is greater than both b and c
Dim a As Integer = 7
Dim b As Integer = 3
Dim c As Integer = 5
Print "a is the largest: " & (a > b And a > c)
```
```output
a is the largest: True
```

### Exercise 4

Each grade becomes a `To` range. The ranges do not overlap, so their order does not change the result:

```basic title="Solution 4: grades with Select Case"
' The ranges pick the grade; Case Else covers scores below 70
Dim score As Integer = 83
Select Case score
    Case 90 To 100
        Print "Grade: A"
    Case 80 To 89
        Print "Grade: B"
    Case 70 To 79
        Print "Grade: C"
    Case Else
        Print "Grade: D or lower"
End Select
```
```output
Grade: B
```

### Exercise 5

The text decides which message appears. `Case Else` handles any color that the list does not name:

```basic title="Solution 5: traffic light"
' Print the instruction for a traffic light color
Dim light As String = "yellow"
Select Case light
    Case "green"
        Print "Go."
    Case "yellow"
        Print "Prepare to stop."
    Case "red"
        Print "Stop."
    Case Else
        Print "Unknown color."
End Select
```
```output
Prepare to stop.
```
