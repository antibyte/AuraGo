---
id: loops
title: Repeating things
summary: Repeat work with For, While and Do, and leave a loop early.
---

Computers are at their best when a job has to be done many times. Printing a hundred lines, adding up a list of
prices, moving every star on the screen a little to the left: each of these is one small step, repeated. A *loop* is
a part of a program that repeats a group of statements. This chapter shows the three loops you use most in WasBas,
`For`, `While` and `Do`, how to choose between them, and how to leave a loop early.

## Why loops

Write `For i As Integer = 1 To 5` to declare the counter inside the loop. Its name is visible in the loop body and may be repeated after `Next`. A counter declared this way is out of scope after the loop.

Suppose you want to welcome five guests by number. Without a loop, you write one `Print` statement per guest:

```basic title="Five greetings, the long way"
' One Print statement for every guest
Print "Welcome, guest 1"
Print "Welcome, guest 2"
Print "Welcome, guest 3"
Print "Welcome, guest 4"
Print "Welcome, guest 5"
```
```output
Welcome, guest 1
Welcome, guest 2
Welcome, guest 3
Welcome, guest 4
Welcome, guest 5
```

The five lines differ in one number only. Fifty guests would need fifty lines, and a new greeting would need fifty
edits. A loop states the work once and lets the computer repeat it:

```basic title="Five greetings with a loop"
' The Print statement is written once and runs five times
Dim guest As Integer
For guest = 1 To 5
    Print "Welcome, guest " & guest
Next
```
```output
Welcome, guest 1
Welcome, guest 2
Welcome, guest 3
Welcome, guest 4
Welcome, guest 5
```

The statements between `For` and `Next` are the *body* of the loop, and one run through the body is a *pass*. The
variable `guest` is the loop's *counter*: it holds 1 during the first pass, 2 during the second, and 5 during the
last. For fifty guests you change the 5 to 50, and the program does not grow by a single line.

Every loop answers two questions: what to repeat, and when to stop. The loops of WasBas differ in how they answer the
second one.

> [!NOTE]
> WasBas has a fourth loop, `For Each`, which visits every element of an array or a list. It comes with arrays later
> in this book, and the reference entry [[For]] describes it.

## For … Next

Use `For … Next` when you know how many passes you need before the loop starts. This is its form:

```syntax
For *counter* = *start* To *end* [Step *step*]
    *statements*
Next [*counter*]
```

The *counter* is a numeric variable that you declare with `Dim` before the loop. `For` sets it to *start* and runs
the body. After each pass it adds *step*, or 1 when there is no `Step`, and it runs the body again as long as the
counter has not passed *end*. You may repeat the counter's name after `Next`, as in `Next guest`. That helps the
reader of a long loop, and WasBas checks that the name matches.

### Counting up

Adding up a series of numbers is a typical job for a loop. The variable `total` collects the sum, and each pass adds
the current value of the counter:

```basic title="Adding up 1 to 10"
' Add the whole numbers from 1 to 10
Dim n As Integer
Dim total As Integer
For n = 1 To 10
    total = total + n
Next
Print "1 + 2 + ... + 10 = " & total
```
```output
1 + 2 + ... + 10 = 55
```

`total` starts at 0, like every new `Integer`. After the first pass it holds 1, after the second 3, after the third
6, and after the tenth 55. A variable that collects a result pass by pass is called an *accumulator*.

> [!TIP]
> `total += n` is a shorter way to write `total = total + n`. The short form exists for the other operators too:
> `-=`, `*=`, `/=` and `&=`. The rest of this chapter uses it.

### Step sizes

`Step` sets how much the counter changes after each pass. With `Step 5` the counter visits every fifth number:

```basic title="Counting in fives"
' Count from 0 to 20 in steps of 5
Dim n As Integer
For n = 0 To 20 Step 5
    Print n;
Next
Print
```
```output
 0 5 10 15 20
```

The semicolon after `Print n` keeps the cursor on the line, and the empty `Print` after the loop ends the line.
`Print` writes a space in front of every number that has no minus sign, so the numbers stay apart.

The loop does not have to hit *end* exactly. It stops when the next value would pass it: `For n = 0 To 18 Step 5`
runs for 0, 5, 10 and 15, because the next value, 20, lies past 18.

A counter of type `Double` can take fractional steps:

```basic title="Quarter steps"
' A Double counter moves in steps of 0.25
Dim x As Double
For x = 0 To 1 Step 0.25
    Print x;
Next
Print
```
```output
 0 0.25 0.5 0.75 1
```

> [!WARNING]
> Use fractional steps that the computer stores exactly, such as 0.5, 0.25 or 0.125. A value like 0.1 has no exact
> binary form, so every addition rounds a little: ten steps of 0.1 add up to 0.9999999999999999, not 1. When you need
> tenths, count with an `Integer` from 0 to 10 and divide by 10 inside the loop.

### Counting down

A negative step makes the counter count down. The loop then runs as long as the counter is not below *end*:

```basic title="Countdown"
' Count down from 5 to 1
Dim seconds As Integer
For seconds = 5 To 1 Step -1
    Print seconds & "..."
Next
Print "Liftoff."
```
```output
5...
4...
3...
2...
1...
Liftoff.
```

Leave out `Step -1` and the same loop does not run at all. `For` tests the counter before every pass, the first one
included, and when the loop counts up, a start of 5 has already passed an end of 1:

```basic title="A loop that runs zero times"
' Counting up from 5 to 1 ends before the first pass
Dim seconds As Integer
Dim passes As Integer
For seconds = 5 To 1
    passes += 1
Next
Print "passes: " & passes
```
```output
passes: 0
```

### The counter after the loop

When a `For` loop ends on its own, the counter holds the first value that failed the test, one step past *end*:

```basic title="The counter after Next"
' After the loop the counter is one step past the end
Dim i As Integer
For i = 1 To 3
    Print "inside: " & i
Next
Print "after: " & i
```
```output
inside: 1
inside: 2
inside: 3
after: 4
```

If you need the last value the body saw, keep it in a variable of its own. A loop that you leave with `Exit For` is
different: there the counter keeps the value it had when the loop stopped, as the section on leaving early shows.

### Changing the bounds inside the loop

`For` reads *start*, *end* and *step* once, when the loop begins. Changing a variable that gave the end value has no
effect on the number of passes:

```basic title="The end value is read once"
' Raising last inside the loop does not make the loop longer
Dim i As Integer
Dim last As Integer = 3
For i = 1 To last
    Print i;
    last = 10
Next
Print
Print "last is now " & last
```
```output
 1 2 3
last is now 10
```

The counter is a different matter. It is an ordinary variable, and the next pass continues from whatever value it
holds at `Next`:

```basic title="Changing the counter"
' Setting the counter to 8 skips the values in between
Dim i As Integer
For i = 1 To 10
    Print i;
    If i = 3 Then i = 8
Next
Print
```
```output
 1 2 3 9 10
```

> [!WARNING]
> A loop that changes its own counter is hard to follow. To skip a pass, use `Continue For`; to stop the loop, use
> `Exit For`. Both appear later in this chapter.

## While … Wend

A `While` loop repeats as long as a condition is true. Use it when you cannot know the number of passes in advance:

```syntax
While *condition*
    *statements*
Wend
```

`While` tests the condition before each pass. When the condition is false, the program continues after `Wend`; when
it is false the very first time, the body never runs.

```basic title="Doubling until past 1000"
' How many doublings take 1 past 1000?
Dim n As Integer = 1
Dim steps As Integer
While n <= 1000
    n *= 2
    steps += 1
Wend
Print "after " & steps & " doublings n is " & n
```
```output
after 10 doublings n is 1024
```

Something in the body has to make the condition false in the end. Here `n` grows with every pass, so `n <= 1000`
turns false after the tenth pass.

### Reading until a stop value

A loop that reads input often stops at a *sentinel*, a special value that means "no more data". This program adds up
numbers until the user types 0:

```basic title="Adding numbers until 0" stdin="12\n7\n30\n0"
' Add up numbers; the value 0 ends the input
Dim value As Integer
Dim total As Integer
Input "Number (0 to stop)"; value
While value <> 0
    total += value
    Input "Number (0 to stop)"; value
Wend
Print "Total: " & total
```
```output
Number (0 to stop)? 12
Number (0 to stop)? 7
Number (0 to stop)? 30
Number (0 to stop)? 0
Total: 49
```

When the handbook runs this program, it types the answers 12, 7, 30 and 0, and the console shows each answer after its
question, as it does when you type. The program needs two `Input` statements: one before the loop, so that the first
test has a value to look at, and one at the end of the body. The `Do` loop in the next section removes this
repetition.

## Do … Loop

`Do … Loop` is the most flexible loop. Its condition can stand at the top, at the bottom, or nowhere, and it can
repeat while a condition holds or until it does.

### Testing at the top

```syntax
Do {While | Until} *condition*
    *statements*
Loop
```

`Do While` behaves like `While … Wend`: it tests before each pass and runs the body while the condition is true.

```basic title="Halving"
' Halve a size until it drops below 1
Dim size As Double = 100
Do While size >= 1
    Print size;
    size /= 2
Loop
Print
```
```output
 100 50 25 12.5 6.25 3.125 1.5625
```

`Do Until` turns the test around and repeats until the condition becomes true. Choose the form that reads more
naturally. "Until the savings reach 200" is clearer than "while the savings are below 200":

```basic title="Years until the savings double"
' Grow 100 by 10 percent a year until it reaches 200
Dim money As Double = 100
Dim years As Integer
Do Until money >= 200
    money *= 1.1
    years += 1
Loop
Print "years: " & years
```
```output
years: 8
```

### Testing at the bottom

```syntax
Do
    *statements*
Loop {While | Until} *condition*
```

With the condition after `Loop`, the test comes after each pass, so the body runs at least once. That is what the
input loop from the previous section needs: ask first, then decide.

```basic title="Adding numbers, asking once" stdin="12\n7\n30\n0"
' The test at the bottom lets the Input statement appear once
Dim value As Integer
Dim total As Integer
Do
    Input "Number (0 to stop)"; value
    total += value
Loop Until value = 0
Print "Total: " & total
```
```output
Number (0 to stop)? 12
Number (0 to stop)? 7
Number (0 to stop)? 30
Number (0 to stop)? 0
Total: 49
```

The last answer, 0, goes into the total as well, which changes nothing. A `Do` loop can have its condition at the
top or at the bottom, but not at both ends; the compiler rejects a second condition with error WB1016.

### The endless Do … Loop

```syntax
Do
    *statements*
Loop
```

A `Do … Loop` without a condition repeats forever. That sounds like a mistake, but it is the right tool when the
decision to stop falls in the middle of the body. `Exit Do` ends the loop at that point:

```basic title="The first square above 200"
' Try 1, 2, 3, ... until the square is larger than 200
Dim n As Integer
Do
    n += 1
    If n * n > 200 Then Exit Do
Loop
Print n & " squared is " & n * n
```
```output
15 squared is 225
```

Games use the same shape. Their main loop runs until the player quits, and the code that notices the quit leaves the
loop. Chapter 9 builds such a game loop.

## Choosing the right loop

Each loop can do the work of the others, but one of them usually says most clearly what you mean:

| You want to | Use | The body runs |
|---|---|---|
| repeat a known number of times, or count through a range | `For … Next` | once per counter value, possibly zero times |
| repeat while something is true | `Do While … Loop` or `While … Wend` | zero or more times |
| repeat until something becomes true | `Do Until … Loop` | zero or more times |
| do the work once, then decide whether to repeat | `Do … Loop While` or `Do … Loop Until` | at least once |
| stop somewhere in the middle of the body | `Do … Loop` with `Exit Do` | until `Exit Do` runs |

`While … Wend` and `Do While … Loop` do the same thing. `While … Wend` is the older, shorter form; `Do` offers every
variation in one statement.

## Leaving early and skipping ahead

### Exit

```syntax
Exit {For | Do | While}
```

`Exit For`, `Exit Do` and `Exit While` leave a loop at once, and the program continues after its `Next`, `Loop` or
`Wend`. Use them when the body finds its answer before the loop would end on its own:

```basic title="Searching with Exit For"
' Find the smallest number that both 6 and 8 divide
Dim n As Integer
For n = 1 To 100
    If n Mod 6 = 0 And n Mod 8 = 0 Then Exit For
Next
Print "found: " & n
```
```output
found: 24
```

`n Mod 6` is the remainder when `n` is divided by 6, so it is 0 exactly when 6 divides `n`. Because `Exit For` ended
the loop, `n` keeps the value 24. Had the loop run to its end, `n` would hold 101.

The word after `Exit` names the kind of loop to leave, and a loop of that kind must surround the statement. When
several loops of the same kind sit inside each other, `Exit` leaves the innermost one.

### Continue

```syntax
Continue {For | Do | While}
```

`Continue` skips the rest of the body and starts the next pass. In a `For` loop the counter moves on to its next
value first; in a `Do` or `While` loop the condition is tested again.

```basic title="Skipping with Continue For"
' Print 1 to 10, leaving out the multiples of 3
Dim n As Integer
For n = 1 To 10
    If n Mod 3 = 0 Then Continue For
    Print n;
Next
Print
```
```output
 1 2 4 5 7 8 10
```

> [!WARNING]
> In a `While` or `Do` loop, `Continue` jumps straight back to the test, and the rest of the body does not run. If the
> line that moves the loop forward comes after the `Continue`, the loop can repeat forever. Put that line first.

> [!QBASIC]
> QBasic has `EXIT FOR` and `EXIT DO`, but no `Exit While` and no `Continue`. Visual Basic .NET has all of them and
> writes them as WasBas does.

## Nested loops

The body of a loop can contain another loop. The inner loop then runs completely during every pass of the outer one,
which makes it a *nested loop*. A multiplication table is the classic case: the outer loop walks the rows, the inner
loop the columns.

```basic title="Multiplication table"
' Rows 1 to 9, columns 1 to 9
Dim row As Integer
Dim col As Integer
Dim product As Integer
For row = 1 To 9
    For col = 1 To 9
        product = row * col
        If product < 10 Then Print " ";
        Print product;
    Next
    Print
Next
```
```output
  1  2  3  4  5  6  7  8  9
  2  4  6  8 10 12 14 16 18
  3  6  9 12 15 18 21 24 27
  4  8 12 16 20 24 28 32 36
  5 10 15 20 25 30 35 40 45
  6 12 18 24 30 36 42 48 54
  7 14 21 28 35 42 49 56 63
  8 16 24 32 40 48 56 64 72
  9 18 27 36 45 54 63 72 81
```

The extra space in front of the one-digit products keeps the columns straight, and the `Print` after the inner loop
ends each row. In total the inner body runs 9 × 9 = 81 times.

The inner loop can depend on the outer counter. Here each row has as many stars as its number:

```basic title="A triangle of stars"
' Row 1 has one star, row 2 has two, and so on
Dim row As Integer
Dim star As Integer
For row = 1 To 5
    For star = 1 To row
        Print "*";
    Next
    Print
Next
```
```output
*
**
***
****
*****
```

Give each loop its own counter. If the inner loop also counted with `row`, it would change the outer loop's counter,
and the rows would come out wrong.

`Exit For` and `Continue For` act on the innermost `For` loop around them. In the multiplication table, an `Exit For`
in the inner loop would end the current row early, and the outer loop would go on with the next row.

## Loops that draw

On the graphics screen, a loop becomes a picture. The next program uses a handful of commands that Chapter 8 explains
in full. `Screen` opens a drawing area 640 pixels wide and 360 pixels high. `Cls` fills it with a color, and
`RGB(red, green, blue)` mixes that color from three values between 0 and 255. `Circle` draws a filled circle from its
center, its radius and a color, and `Flip` shows the finished picture. Each pass of the loop moves the center to the
right and makes the circle larger and warmer in color.

```basic graphics title="A row of circles"
' Eight circles, each further right, larger and warmer in color
Screen 640, 360
Cls RGB(20, 24, 40)
Dim i As Integer
For i = 1 To 8
    Circle i * 72 - 4, 180, 6 + i * 3, RGB(60 + i * 24, 140, 255 - i * 20)
Next
Flip
```

The counter does all the work: `i * 72 - 4` puts the centers 72 pixels apart, `6 + i * 3` makes each radius 3 pixels
larger than the one before, and the color gains red and loses blue from circle to circle.

Two nested loops cover a grid. `Rect` draws a filled rectangle from its top-left corner, its width and its height. A
square is light when its row and column add up to an even number:

```basic graphics title="A checkerboard"
' Two nested loops draw 8 rows of 8 squares
Screen 640, 360
Cls RGB(40, 40, 40)
Dim row As Integer
Dim col As Integer
For row = 0 To 7
    For col = 0 To 7
        If (row + col) Mod 2 = 0 Then
            Rect 160 + col * 40, 20 + row * 40, 40, 40, RGB(235, 220, 190)
        Else
            Rect 160 + col * 40, 20 + row * 40, 40, 40, RGB(120, 80, 50)
        End If
    Next
Next
Flip
```

The reference entry [[Flip]] explains how `Flip` turns such pictures into animation.

## Common mistakes

### The loop that never ends

An *endless loop* is a loop whose condition never changes. This one forgets to increase `n`, so `n <= 5` stays true:

```basic no-run title="An endless loop"
' Mistake: nothing in the body changes n
Dim n As Integer = 1
Do While n <= 5
    Print n
Loop
```

The program prints 1 again and again until you press Stop in the WasBas toolbar, which is why the handbook does not
run it. The fix is the missing line `n += 1` in the body. When a program hangs in a loop, find the variable in the
condition and check that every pass moves it toward the end.

### Off by one

An *off-by-one error* makes a loop run one pass too many or too few. Common causes are a range that starts at 0
instead of 1 and a test with `<` where `<=` was meant:

```basic title="Counting the passes"
' 0 To 10 and 1 To 10 differ by one pass
Dim i As Integer
Dim passes As Integer
For i = 0 To 10
    passes += 1
Next
Print "0 To 10 runs " & passes & " times"
passes = 0
For i = 1 To 10
    passes += 1
Next
Print "1 To 10 runs " & passes & " times"
```
```output
0 To 10 runs 11 times
1 To 10 runs 10 times
```

A range from *a* to *b* holds `b - a + 1` values. When in doubt, run the loop with a small end value and count the
passes, or print the counter in the first and the last pass.

### Exit outside its loop

`Exit` and `Continue` must stand inside a loop of the kind they name. This program started as a `For` loop and became
a `Do` loop, but its `Exit For` stayed behind:

```basic error=WB1020 title="Exit For in a Do loop"
' Mistake: the loop is a Do loop, so Exit For has no loop to leave
Dim n As Integer
Do
    n += 1
    If n = 5 Then Exit For
Loop
Print n
```

WasBas does not run this program. It reports [[WB1020]], "'Exit For' is not inside a For block", and points at the
`Exit`. Write `Exit Do` instead. The matching error for `Continue` is [[WB1021]].

## Summary

- `For … Next` repeats with a counter. *start*, *end* and *step* are read once, and the counter is tested before
  every pass, so a loop can run zero times.
- A negative `Step` counts down. After a loop ends on its own, the counter is one step past *end*.
- `While … Wend`, `Do While … Loop` and `Do Until … Loop` test before each pass. `Do … Loop While` and
  `Do … Loop Until` test after it, so their body runs at least once.
- `Do … Loop` without a condition repeats until `Exit Do` leaves it.
- `Exit For`, `Exit Do` and `Exit While` leave a loop; `Continue For`, `Continue Do` and `Continue While` start its
  next pass.
- In nested loops, the inner loop runs completely in every pass of the outer loop. Give each loop its own counter.
- Every loop needs a way to end. Check the variable in its condition, and check the first and the last pass of every
  range.

The reference entry [[For]] collects every rule of `For … Next` and `For Each`.

## Exercises

1. Print the even numbers from 2 to 20 on one line.
2. Use a `For` loop to compute 1 × 2 × 3 × … × 10, the number called 10 factorial.
3. With a `While` loop, print on one line the powers of 2 that are smaller than 1000: 1, 2, 4, 8 and so on.
4. Print a triangle of stars that starts with a row of five stars and ends with a row of one.
5. Write a guessing game with the secret number 37. Ask for a guess with `Input` and answer "Too high." or
   "Too low." When the guess is right, tell the player how many tries it took.

## Solutions

### Exercise 1

Start at 2 and step by 2:

```basic title="Solution 1: even numbers"
' The even numbers from 2 to 20
Dim n As Integer
For n = 2 To 20 Step 2
    Print n;
Next
Print
```
```output
 2 4 6 8 10 12 14 16 18 20
```

### Exercise 2

The product starts at 1, not 0, because multiplying by 0 would give 0 at every step:

```basic title="Solution 2: 10 factorial"
' Multiply 1 * 2 * ... * 10
Dim n As Integer
Dim product As Integer = 1
For n = 1 To 10
    product *= n
Next
Print "10 factorial = " & product
```
```output
10 factorial = 3628800
```

### Exercise 3

Test before each pass, and double after printing:

```basic title="Solution 3: powers of 2"
' The powers of 2 below 1000
Dim power As Integer = 1
While power < 1000
    Print power;
    power *= 2
Wend
Print
```
```output
 1 2 4 8 16 32 64 128 256 512
```

### Exercise 4

Let the outer loop count down with `Step -1`; the inner loop stays as it was:

```basic title="Solution 4: stars counting down"
' Five stars in the first row, one in the last
Dim row As Integer
Dim star As Integer
For row = 5 To 1 Step -1
    For star = 1 To row
        Print "*";
    Next
    Print
Next
```
```output
*****
****
***
**
*
```

### Exercise 5

The player has to guess at least once, so the test belongs at the bottom of a `Do` loop. The handbook plays with the
guesses 50, 25 and 37:

```basic title="Solution 5: guessing game" stdin="50\n25\n37"
' Guess the secret number; the loop ends at the right guess
Const Secret = 37
Dim guess As Integer
Dim tries As Integer
Do
    Input "Your guess"; guess
    tries += 1
    If guess > Secret Then
        Print "Too high."
    ElseIf guess < Secret Then
        Print "Too low."
    End If
Loop Until guess = Secret
Print "Right. You needed " & tries & " tries."
```
```output
Your guess? 50
Too high.
Your guess? 25
Too low.
Your guess? 37
Right. You needed 3 tries.
```
