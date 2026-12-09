# WasBas Handbook — Part M4: Sample content

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Write the M4 sample of Part 0 §11.2: chapter 7 "Repeating things" (30 examples), Reference F (False to Function, 9 entries) and the first part of Appendix A (introduction, WB1020, WB1021). Then remove the M1 fixture, run the full build (HTML, screenshots, PDF), prove every example, measure `ui/wasbas-manual/`, commit, and stop so the user can review the look and the writing style.

**Architecture:**
- **Content only.** The part adds three Markdown files in the §4 source format, written to the §12 style. It changes no Go or JS function, so there are no impact steps.
- **Tasks M4-1 to M4-3** each add one file and list it in `manual.json` next to the fixture. The three files link to each other, so M4-1 and M4-2 only write; M4-3 builds the text outputs with `--html-only`, runs the Go manual tests and commits all three (Part 0 CR-DR-1).
- **Task M4-4** does the final assembly:
  - writes the after-M4 `manual.json` of §4.1 and deletes the fixture;
  - runs the full build;
  - removes outputs that the fixture leaves behind;
  - runs `--check`, the Go tests and the browser smoke once;
  - measures the size, commits and stops.
- **Output blocks.** Every output block was worked out by hand from the interpreter's rules and checked against conformance programs that show the same behaviour. The dry run proves them. The rules used:
  - `Print` puts a leading space before a number that is not negative and no trailing space (`ctl_for_basic`, `fmt_print_mixed`).
  - `&` adds no space (`fmt_concat_amp`).
  - Booleans print as words (`fmt_print_bool`).
  - The `Input` echo is the prompt, then `? `, then the answer (`io_input_prompt`).
  - Doubles print in the shortest form (`numfmt.FormatDouble`).
  - With no display, each `Flip` counts as 1/60 s, and `FixedStep` follows the accumulator rules (`host/media.go`).
- **Cross references** point only at anchors that exist after M4: `loops`, the nine `ref-` entries, `wb-1020` and `wb-1021`.
  - In "See also" lines, names that have no entry yet are code spans (CR 3).
  - Mentions of WB codes other than WB1020 and WB1021 are plain text.
- **Part V titles.** A Part V letter file is titled "<first entry> to <last entry>", here "False to Function" (CR 2).

**Tech Stack:** Markdown in the §4 format (rendered by M1's markdown-it build), WasBas P4a, Node ≥ 22 (`build.mjs`), Go 1.27 (`internal/wasbas/manual` tests), Chrome (screenshots and PDF through M3), Git Bash.

**Files:**
- Create `documentation/wasbas-manual/en/07-loops.md`: chapter 7 "Repeating things", 30 examples (2 graphics, 3 stdin, 1 error, 1 no-run, the rest run with output), with exercises and solutions (M4-1)
- Create `documentation/wasbas-manual/en/ref/f.md`: Reference F, entries False, Finally, Fix, FixedStep, Flip, For … Next, FreeImage, FreeSound, Function (M4-2)
- Create `documentation/wasbas-manual/en/appendix/a-compile-errors.md`: Appendix A introduction (reading a diagnostic, severities, code ranges), WB1020, WB1021 (M4-3)
- Modify `documentation/wasbas-manual/manual.json`: chapter lists, one file at a time, ending in the after-M4 state of §4.1 (M4-1 to M4-4)
- Delete `documentation/wasbas-manual/en/90-fixture.md`: the M1 fixture chapter (M4-4)
- Modify (generated) `ui/wasbas-manual/**`:
  - M4-1 to M4-4: `toc.json`, `index.json`, `examples.json`, `search.json`, `build.json`, `chapters/*.html`;
  - M4-4: screenshots `img/ex-*.png` and `wasbas-handbook.pdf`; the fixture's chapter fragment and screenshot are removed.
---

## Part 0 change requests

1. **Automatic anchors of `####` headings must not collide.**
   - **Proposed change.** §4.5 gets one sentence: "Inside a `section.wbm-entry`, a `####` heading without an explicit anchor gets `<entryAnchor>--<slug>` (`ref-for--example`, `wb-1020--fix`). Elsewhere, a repeated automatic anchor gets the suffix `-2`, `-3`, … in document order. Only explicit anchors must be unique."
   - **Evidence.** §4.5 gives every `##`/`###`/`####` heading without `{#id}` the anchor `<chapterId>--<slug>` and makes duplicate anchors a build error. The templates of §12.3 (`#### Parameters`, `#### Example`, `#### See also` in every entry) and §12.4 (`#### Cause`, `#### Fix` in every entry) repeat the same `####` titles. So `reference-f--example` would appear nine times and `compile-errors--cause` twice, and the build would fail on the binding templates themselves.
   - **Why.** M4's Reference F and Appendix A follow the templates exactly. This part is written as if the request were accepted. No cross reference in M4 targets a `####` anchor, so either form of the fix works for M4.
2. **Title rule for Part V files** (§11.1, for M9).
   - **Proposed change.** "The front matter of a Part V file has `title: <first entry> to <last entry>` and a one-sentence summary. Example: `ref/f.md` has the title `False to Function`. A letter with one entry uses that entry's name alone."
   - **Evidence.** §4.1 fixes the label "Reference F", but the title of a Part V file is not fixed anywhere. A title of "F" would print "Reference F · F" in the running head and the TOC.
   - **Why.** All 26 letter files should look the same. M4 sets the first one.
3. **M9 may edit the "See also" lines of `en/ref/f.md`.**
   - **Proposed change.** §3, row M9: "may edit the See also lines of `en/ref/f.md` to turn code-span names into `[[…]]` links once their entries exist."
   - **Evidence.** §4.5: an unresolved `[[target]]` is a build error. Reference F's natural "See also" targets (`True`, `Not`, `Try`, `Int`, `CreateImage`, `LoadSound`, `Sub`, `Return`, …) have no entries before M9.
   - **Why.** Until M9, these names are code spans. Without this rule, they would stay unlinked for good, because §3 gives `f.md` to M4.

### Task M4-1: Chapter 7 "Repeating things"

**Files:**
- Create: `documentation/wasbas-manual/en/07-loops.md`
- Modify: `documentation/wasbas-manual/manual.json`
- Built, tested and committed in Task M4-3 (its examples are `loops-1` … `loops-30`)

- [ ] **Step 1: Check the starting state**

```bash
git status --short -- documentation/wasbas-manual ui/wasbas-manual scripts/wasbas-manual internal/wasbas/manual
ls documentation/wasbas-manual/en
```
Expected:
- `git status` prints nothing, because batches 1 and 2 are committed. If it lists a file, stop: another task has uncommitted work there.
- `ls` lists `90-fixture.md`.

- [ ] **Step 2: Make sure the fixture does not use this part's anchors**

```bash
grep -nE '\{#(ref-(false|finally|fix|fixedstep|flip|for|freeimage|freesound|function)|wb-102[01])\}' documentation/wasbas-manual/en/90-fixture.md || echo "no clash"
```
Expected: `no clash`.
- If a heading line prints instead, the fixture already defines an anchor that this part adds. Listing both would be a duplicate-anchor build error.
- In that case, leave `"90-fixture"` out of the `start` chapter list in Step 4, note this in the task report, and go on. M4-4 deletes the fixture anyway.

- [ ] **Step 3: Write the chapter**

File: `documentation/wasbas-manual/en/07-loops.md`
````markdown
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
````

- [ ] **Step 4: List the chapter in the manual**

This is a full rewrite with the metadata of Part 0 §4.1. The fixture stays listed until M4-4 (see Step 2 for the exception).

File: `documentation/wasbas-manual/manual.json`
```json
{
  "title": "WasBas Handbook",
  "subtitle": "The complete guide to the WasBas BASIC language",
  "edition": "First edition",
  "language": "WasBas P4a",
  "coverage": "partial",
  "parts": [
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["07-loops", "90-fixture"]},
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": []},
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": []},
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": []},
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": []},
    {"id": "appendix", "numeral": "", "title": "Appendices", "color": "#6B7280", "chapters": []}
  ]
}
```

- [ ] **Step 5: Do not build or commit yet**

The chapter links to entries that M4-2 and M4-3 write (`[[For]]`, `[[Flip]]`, `[[WB1020]]`, `[[WB1021]]`), and those entries link back to the chapter. Part 0 §4.5 makes an unresolved `[[…]]` a build error, so
the three sample files can only be built together. Task M4-3 builds, tests and commits all three. Go on with the
next task; the working tree now holds an unbuilt source file, and `TestFresh` reports it as stale until M4-3.

### Task M4-2: Reference F

**Files:**
- Create: `documentation/wasbas-manual/en/ref/f.md`
- Modify: `documentation/wasbas-manual/manual.json`
- Built, tested and committed in Task M4-3 (its examples are `reference-f-1` … `reference-f-9`)

- [ ] **Step 1: Write Reference F**

The F names were checked against the code:
- `lexer.Keywords()`: False, Finally, For, Function.
- `builtins.All`: Fix, FixedStep, Flip, FreeImage, FreeSound.

`Each` is an identifier, not a keyword, so the For entry has no `{{names Each}}`.

File: `documentation/wasbas-manual/en/ref/f.md`
````markdown
---
id: reference-f
title: False to Function
summary: The keywords and builtins from False to Function, with their forms, rules and examples.
---

This part of the reference covers every keyword and builtin whose name starts with F. Each entry gives the form, the
rules and an example.

## False {#ref-false}

*Keyword*

```syntax
False
```

The `Boolean` value for "no". Every comparison that does not hold gives `False`, and every new `Boolean` variable
starts as `False`.

#### Remarks
- Converted to a number, `False` is 0 and `True` is -1. In a condition, 0 counts as false and any other number as
  true.
- `Print` and the `&` operator write `False` as the word False, without a leading space.
- `Not False` is `True`.

#### Example
```basic
' A comparison gives True or False; as a number False is 0
Dim done As Boolean
Print "a new Boolean starts as " & done
done = 3 > 5
Print "3 > 5 is " & done
Print "as a number:"; CInt(False)
Print "Not False is " & (Not False)
```
```output
a new Boolean starts as False
3 > 5 is False
as a number: 0
Not False is True
```

> [!QBASIC]
> QBasic has no `Boolean` type and no `False` keyword; its programs often declare `CONST FALSE = 0`. WasBas keeps
> the QBasic numbers: converted to a number, `False` is 0 and `True` is -1, as in Visual Basic.

#### See also
`True` · `Not` · `Boolean` · `CInt`

## Finally {#ref-finally}

*Keyword*

```syntax
Try
    *statements*
[*catch clauses*]
Finally
    *final statements*
End Try
```

Starts the last clause of a `Try` block. The *final statements* run on every way out of the block: after the
*statements* finish, after a `Catch` clause has handled an error, and when `Exit`, `Continue`, `Return` or an
unhandled error leaves the block early.

#### Parameters
- *statements* — the code that may fail.
- *catch clauses* — zero or more `Catch` clauses that handle errors.
- *final statements* — code that must run in every case, such as putting back a setting that the *statements*
  changed.

#### Errors
- A `Try` block needs at least one `Catch` clause or a `Finally` clause; without both it is compile error WB1013.
- `Finally` must be the last clause. A `Catch` after it is compile error WB1031.
- `Return`, and an `Exit` or `Continue` that would leave the *final statements*, are compile error WB2404.

#### Remarks
- When no `Catch` clause of the block handles an error, the *final statements* run first. Then the error continues
  to the next `Try` outside, or ends the program.
- `Exit Try` in the *statements* or in a `Catch` clause jumps to `Finally`.
- A `Try` block may have a `Finally` clause and no `Catch` clause at all. Use this form for cleanup that must happen
  while the error itself is handled further out.

#### Example
```basic
' Finally runs whether the division works or fails
Dim divisor As Integer
For divisor = 2 To 0 Step -2
    Try
        Print "12 \ " & divisor & " = " & (12 \ divisor)
    Catch e As RuntimeError
        Print "error " & e.Number & ": " & e.Message
    Finally
        Print "done with " & divisor
    End Try
Next
```
```output
12 \ 2 = 6
done with 2
error 11: Division by zero
done with 0
```

> [!QBASIC]
> QBasic has no `Try` statement. `Try`, `Catch` and `Finally` work as in Visual Basic .NET.

#### See also
`Try` · `Catch` · `Throw`

## Fix {#ref-fix}

{{signatures Fix}}

Removes the fractional part of a number, so the result moves toward zero: `Fix(2.7)` is 2 and `Fix(-2.7)` is -2.

#### Parameters
- *x* — the number to cut.

#### Returns
A number of the same type as *x*. `Fix(2.7)` is the `Double` value 2, and `Fix(7)` is the `Integer` 7.

#### Errors
None.

#### Remarks
- For positive numbers `Fix` and `Int` agree. For negative numbers `Fix` moves toward zero and `Int` moves down:
  `Fix(-2.7)` is -2, `Int(-2.7)` is -3.
- To store the result in an `Integer` variable, convert it with `CInt(Fix(x))`. Assigning a `Double` to an
  `Integer` directly rounds to the nearest whole number and gives warning WB3101.

#### Example
```basic
' Fix drops the fraction; Int rounds down
Print "Fix(3.7) = " & Fix(3.7)
Print "Fix(-3.7) = " & Fix(-3.7)
Print "Int(-3.7) = " & Int(-3.7)
```
```output
Fix(3.7) = 3
Fix(-3.7) = -3
Int(-3.7) = -4
```

> [!QBASIC]
> `FIX` in QBasic and `Fix` in Visual Basic behave the same way.

#### See also
`Int` · `CInt` · `Abs`

## FixedStep {#ref-fixedstep}

{{signatures FixedStep}}

Returns `True` while enough frame time is saved up for one more update of *step* seconds, and uses up that time.
Placed in a `Do While FixedStep(step) … Loop`, it runs a game's updates at a fixed rate, however fast or slow the
display is.

#### Parameters
- *step* — the length of one update in seconds, such as `1 / 60`.

#### Returns
A `Boolean`.

#### Errors
Runtime error 5 (Illegal function call) when *step* is 0, negative or not a finite number.

#### Remarks
- WasBas keeps an account of frame time. Each [[Flip]] adds the time the frame took, and each call that returns
  `True` takes *step* seconds out. The account never holds more than 0.25 seconds, so after a long pause, such as a
  hidden browser tab, the game does not race through hundreds of updates.
- Before the first `Flip` the account is empty, so a game's first frame runs no update.
- On a fast display the loop runs in only some frames, on a slow one several times per frame. Either way the game
  moves at the same speed.
- A run without a display, such as the handbook's checks, counts every frame as exactly 1/60 second.

#### Example
```basic
' Thirty frames, with updates at 120 steps per second
Dim frame As Integer
Dim updates As Integer
For frame = 1 To 30
    Do While FixedStep(1 / 120)
        updates += 1
    Loop
    Flip
Next
Print "updates: " & updates
```
```output
updates: 58
```

Each frame saves 1/60 second, enough for two steps of 1/120 second. The first frame has nothing saved yet, so only the
29 frames after it run two updates each. On a real display the count follows the time that really passed.

#### See also
[[Flip]] · `DeltaTime` · `SetFPS` · `Millisecs`

## Flip {#ref-flip}

{{signatures Flip}}

Shows the frame drawn so far and waits until it is time for the next one.

#### Errors
None.

#### Remarks
- Drawing commands paint a frame that nobody sees yet. `Flip` puts that frame on the screen, then waits for the
  display's next refresh, or longer when `SetFPS` limits the frame rate.
- A game loop calls `Flip` once per pass, after the whole frame is drawn: clear the screen, draw everything, `Flip`.
- Until a program calls `Flip` for the first time, WasBas shows its drawing without one, so a still picture needs no
  `Flip`. Once a program has called `Flip`, the screen changes only at `Flip`.
- Each `Flip` adds the frame's duration to the time that `DeltaTime` and [[FixedStep]] read. A run without a
  display, such as the handbook's checks, counts every frame as 1/60 second.

#### Example
```basic graphics frames=30 title="A growing circle"
' Each pass draws one frame, and Flip shows it
Screen 320, 180
Dim frame As Integer
For frame = 1 To 30
    Cls RGB(16, 24, 48)
    Circle 160, 90, frame * 2, RGB(255, 200, 0)
    Flip
Next
```

The picture shows frame 30, the last one.

> [!QBASIC]
> QBasic has no `Flip`. Smooth animation there needs a second screen page and `PCOPY`; in WasBas, `Flip` does that
> work.

#### See also
[[FixedStep]] · `Cls` · `SetFPS` · `DeltaTime`

## For … Next {#ref-for}

*Statement*

```syntax
For *counter* = *start* To *end* [Step *step*]
    *statements*
Next [*counter*]

For Each *item* [As *type*] In *source*
    *statements*
Next [*item*]
```

Repeats statements with a counter that runs through a range of numbers. As `For Each`, it repeats them once for every
element of an array or a collection.

#### Parameters
- *counter* — a numeric variable, declared before the loop. It cannot be an array element or a field, and `For`
  cannot declare it.
- *start*, *end* — the first value and the limit, converted to the type of *counter*.
- *step* — the amount added after each pass, 1 when omitted. It may be negative, and with a `Single` or `Double`
  counter it may be fractional.
- *item* — the element variable of `For Each`. Without `As`, a name that is not declared yet becomes a new variable
  of the element type, which exists only inside the loop.
- *type* — the type of a new *item* variable. Each element is converted to it.
- *source* — an array of any rank, an array literal such as `{1, 2, 3}`, a `List`, or a class or TYPE with an
  `Integer` `Count` and a Default `Item` property.

#### Errors
- Compile error WB2115 when *counter* is not a numeric variable.
- Compile error WB1015 when the name after `Next` differs from the counter.
- Compile error WB2129 when `For Each` gets a *source* it cannot walk.
- Compile error WB1027 when a `For` loop starts inside a single-line `If`.
- With `Option Checked`, a counter that overflows its type raises runtime error 6 (Overflow).

#### Remarks
- *start*, *end* and *step* are evaluated once, before the first pass. Changing a variable used in them does not
  change the loop.
- The counter is tested before every pass. With a step of 0 or more the loop runs while *counter* is at most *end*;
  with a negative step, while it is at least *end*. A loop whose *start* is already past *end* runs zero times.
- After the loop ends on its own, the counter holds the first value that failed the test. After `Exit For`, it keeps
  its current value.
- The step is added to whatever the counter holds at `Next`, so assigning to the counter inside the body changes the
  passes that follow.
- `Step 0` never moves the counter: the loop runs forever unless *start* is past *end*.
- `Exit For` leaves the innermost `For` or `For Each` loop, and `Continue For` goes on with its next value.
- `For Each` walks arrays in storage order, row by row. For a collection it reads `Count` once, before the first
  pass.

#### Example
```basic
' For counts with a number; For Each visits the items of an array
Dim i As Integer
For i = 10 To 0 Step -5
    Print i;
Next i
Print
Dim planets() As String = {"Mercury", "Venus", "Earth"}
For Each planet In planets
    Print planet & " has " & Len(planet) & " letters"
Next
```
```output
 10 5 0
Mercury has 7 letters
Venus has 5 letters
Earth has 5 letters
```

> [!QBASIC]
> - QBasic's `NEXT j, i` closes two loops at once; WasBas needs one `Next` per `For`.
> - Visual Basic .NET can declare the counter in the loop, as in `For i As Integer = 1 To 10`. In WasBas, declare it
>   with `Dim` first. `For Each` does accept `As`.
> - As in QBasic, the end value and the step are evaluated only once.

#### See also
[[loops|Chapter 7: Repeating things]] · `Do` · `While` · `Exit` · `Continue`

## FreeImage {#ref-freeimage}

{{signatures FreeImage}}

Frees an image and the memory it uses. Its handle becomes invalid.

#### Parameters
- *img* — a handle that `CreateImage` or `LoadImage` returned.

#### Errors
Runtime error 5 (Illegal function call) when *img* is not the handle of a live image: 0, a number that was never
returned, or an image that is already freed. Every later use of a freed handle raises the same error.

#### Remarks
- A program can hold at most 1024 images at the same time. Creating one more raises runtime error 7 (Out of memory).
  Free the images you no longer need, for example the images of a finished level.
- WasBas does not reuse handle numbers. Every new image gets the next number, even after `FreeImage`.
- All images are freed when the program ends.

#### Example
```basic
' Each pass makes a scratch image, measures it and frees it again
Dim n As Integer
Dim img As Integer
For n = 1 To 3
    img = CreateImage(16 * n, 16)
    Print "image"; img; " is"; ImageWidth(img); " pixels wide"
    FreeImage img
Next
```
```output
image 1 is 16 pixels wide
image 2 is 32 pixels wide
image 3 is 48 pixels wide
```

#### See also
[[FreeSound]] · `CreateImage` · `LoadImage` · `ImageWidth`

## FreeSound {#ref-freesound}

{{signatures FreeSound}}

Stops every voice of a sound and frees it. Its handle becomes invalid.

#### Parameters
- *snd* — a handle that `LoadSound` returned.

#### Errors
Runtime error 5 (Illegal function call) when *snd* is not the handle of a live sound: 0, a number that was never
returned, or a sound that is already freed.

#### Remarks
- Freeing a sound that is playing stops it at once.
- Tones queued with `Sound` and `Beep` are not loaded sounds and need no `FreeSound`.
- Free the sound effects that the program no longer needs, for example when a level with its own sounds ends.

#### Example
```basic no-run
' Play an effect, give it a second to sound, then free it
Dim splash As Integer = LoadSound("assets/splash.wav")
PlaySound splash
Sleep 1000
FreeSound splash
Print "splash freed"
```

The program needs a sound file `assets/splash.wav` in its project, so the handbook does not run it. `FreeSound`
stops the sound, which is why the program waits a second before it frees it.

#### See also
[[FreeImage]] · `LoadSound` · `PlaySound` · `StopSound`

## Function {#ref-function}

*Statement*

```syntax
[{Public | Private}] Function *name*[(Of *T*, ...)]([*parameter*, ...]) As *type*
    *statements*
End Function
```

Declares a procedure that computes a value and returns it to the caller.

#### Parameters
- *name* — the name of the function. Inside the body, the bare name also stands for the result: assigning to it sets
  the value the function returns.
- *T* — the type parameters of a generic function.
- *parameter* — `[Optional] [ByVal | ByRef] name[()] As type [= default]`. Parameters are `ByVal` unless marked
  `ByRef`, and an `Optional` parameter needs a constant default.
- *type* — the type of the result.

#### Returns
The value given to `Return`, or the last value assigned to the function's name. Without either, the default value of
*type*: 0, the empty string, `False` or `Nothing`.

#### Errors
- Compile error WB2009 when `As` *type* is missing.
- Compile error WB1023 when a `Return` inside the function has no value.
- Warning WB3003 when a path through the body can end without a result.
- Runtime error 28 (Out of stack space) when a function calls itself too deeply.

#### Remarks
- Call a function inside an expression, with parentheses: `y = Square(4)`. Arguments match the parameters by
  position or by name, as in `Area(width:=3, height:=4)`.
- `Return` *value* ends the function at once with that value. `Exit Function` ends it with the value assigned so far.
- A function can stand anywhere in the file, and it runs only when it is called. It may call itself.
- Several functions may share a name when their parameter types differ. WasBas picks the right one when it compiles
  the call.
- In a module other than the main file, `Public Function` makes the function visible to other modules. Inside a
  `Class` or `TYPE`, a function is a method.
- `Function(x) x * 2`, with no name, is a lambda: a function written inside an expression.

#### Example
```basic
' Two functions: one returns with Return, one assigns to its name
Function Square(n As Integer) As Integer
    Return n * n
End Function

Function Average(a As Double, b As Double) As Double
    Average = (a + b) / 2
End Function

Dim i As Integer
For i = 1 To 4
    Print Square(i);
Next
Print
Print "average: " & Average(3, 4)
```
```output
 1 4 9 16
average: 3.5
```

> [!QBASIC]
> QBasic marks the result type of a `FUNCTION` with a suffix, as in `FUNCTION Half! (x!)`, and has no `Return` with
> a value; a function there assigns to its own name, which WasBas accepts too. `As` *type* and `Return` *value* work
> as in Visual Basic .NET.

#### See also
`Sub` · `Return` · `Exit` · `Optional` · `ByRef`
````

- [ ] **Step 2: List Reference F in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
"title": "Reference A–Z", "color": "#5F6B7A", "chapters": []},
```
New:
```json
"title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/f"]},
```

- [ ] **Step 3: Do not build or commit yet**

Reference F links to `[[Flip]]`, `[[FixedStep]]` and to chapter 7 (`[[loops|Chapter 7]]`), and chapter 7 links to Appendix A. Part 0 §4.5 makes an unresolved `[[…]]` a build error, so
the three sample files can only be built together. Task M4-3 builds, tests and commits all three. Go on with the
next task; the working tree now holds an unbuilt source file, and `TestFresh` reports it as stale until M4-3.

### Task M4-3: Appendix A, introduction and WB1020, WB1021; build and commit the sample

**Files:**
- Create: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`
- Modify: `documentation/wasbas-manual/manual.json`
- Commit: `documentation/wasbas-manual/en/07-loops.md` (M4-1) and `documentation/wasbas-manual/en/ref/f.md` (M4-2)
- Modify (generated): `ui/wasbas-manual/` text outputs
- Test: `go test ./internal/wasbas/manual/... -count=1` (runs `loops-1` … `loops-30`, `reference-f-1` … `reference-f-9` and `compile-errors-1` … `compile-errors-4`)

- [ ] **Step 1: Write the appendix**

The sample diagnostic line was checked by hand against the code:
- Line 5 of the chapter 7 error example is `    If n = 5 Then Exit For`.
- The `Exit` token starts in column 19 (4 spaces plus `If n = 5 Then `). `parseExit` reports WB1020 at that token; compare `control_test.go` case `If a Then Exit Do` → `WB1020@1:11`.
- `diag.Format` prints `<path>:<line>:<col>: <severity> <code>: <message>`.

File: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`
````markdown
---
id: compile-errors
title: Compile errors
summary: Every WB diagnostic with its message, a program that causes it, and the fix.
---

Before a program runs, WasBas checks all of it. Each problem the check finds is a *diagnostic*. This appendix lists
every diagnostic by its code. Each entry explains the cause, shows a short program that triggers the diagnostic, and
shows the corrected program. A few codes cannot come from an ordinary program, such as the internal errors; their
entries say when they appear.

## Reading a diagnostic

A diagnostic has a position, a severity, a code and a message. The WasBas IDE shows diagnostics in its problems list.
In text form, the error from the `Exit For` example in [[loops|Chapter 7]] reads:

```text
main.bas:5:19: error WB1020: 'Exit For' is not inside a For block
```

From left to right:

- `main.bas` is the file, and `5:19` the line and the column where the problem starts. Lines and columns count
  from 1.
- `error` is the severity.
- `WB1020` is the code. A code never changes from one version of WasBas to the next, so it always leads to the same
  entry in this appendix.
- The rest is the message, with names from your program filled in. Each entry below shows the message as a template,
  in which a word in braces, such as `{kind}`, stands for the part that is filled in.

In the IDE, the ? button next to a problem opens its entry here.

## Severities

Every code has a fixed severity:

- **Error.** The program cannot run until you fix the problem. Most codes are errors.
- **Warning.** The program compiles and runs, but part of it probably does not do what you meant. Examples are a
  variable that is never used, or a value that is rounded although you did not ask for it. Most warnings point at a
  real mistake, so fix them too.

## Code ranges

The number of a code tells you which part of the check found the problem:

| Codes | Found while | Typical problems |
|---|---|---|
| WB1001–WB1032 | reading the program text | invalid characters and literals, blocks without their end, `Exit` or `Continue` outside their block |
| WB2001–WB2016 | resolving names | undeclared or duplicate names, labels, the wrong number of arguments |
| WB2101–WB2132 | checking types | type mismatches, operators, conversions, arrays, constants, `For` and `For Each` loops |
| WB2201–WB2221 | checking classes | inheritance, interfaces, constructors, operators, enums, properties, lambdas, type arguments |
| WB2301 | expanding generics | an error inside one use of a generic class or function |
| WB2401–WB2404 | checking exceptions | `Throw`, `Catch`, and jumps into or out of `Try` blocks |
| WB3001–WB3204 | looking for likely mistakes | the warnings: unused variables, unreachable code, implicit rounding, `ByRef` aliasing |
| WB4001–WB4003 | checking the language level | features this version of WasBas does not support, the structure of modules |
| WB5001–WB5009 | checking limits | nesting depth, source size, program size, compile time |
| WB6002–WB6005 | loading the project | the `wasbas.json` file, the entry file, missing modules; WB6003 is a warning |
| WB9001–WB9003 | inside the compiler | a bug in WasBas; please report it together with the program that caused it |

## WB1020 {#wb-1020}

{{diagnostic WB1020}}

#### Cause
An `Exit` statement names a block that does not surround it. Each kind of `Exit` belongs inside its own block:

| Statement | Must stand inside |
|---|---|
| `Exit For` | a `For` or `For Each` loop |
| `Exit Do` | a `Do` loop |
| `Exit While` | a `While` loop |
| `Exit Sub` | a `Sub` |
| `Exit Function` | a `Function` |
| `Exit Select` | a `Select Case` block |
| `Exit Try` | a `Try` block |

The block may be several levels out: `Exit For` inside a `Do` loop that stands inside a `For` loop leaves the `For`
loop. The error usually follows an edit: a loop changed its kind, a `Sub` became a `Function`, or the `Exit` moved out
of its block. Here a `Sub` became a `Function` and kept its `Exit Sub`:

```basic error=WB1020
' A Sub became a Function, but it still leaves with Exit Sub
Function Half(n As Integer) As Integer
    If n < 0 Then Exit Sub
    Return n \ 2
End Function
Print Half(10)
```

#### Fix
Name the block that the statement stands in. A `Function` can be left with `Exit Function`, but `Return` with a
value is usually clearer, because it states the result:

```basic
' Return leaves the Function with a value
Function Half(n As Integer) As Integer
    If n < 0 Then Return 0
    Return n \ 2
End Function
Print Half(10)
```
```output
 5
```

## WB1021 {#wb-1021}

{{diagnostic WB1021}}

#### Cause
A `Continue` statement names a kind of loop that does not surround it. `Continue For` belongs inside a `For` or
`For Each` loop, `Continue Do` inside a `Do` loop, and `Continue While` inside a `While` loop. The loop may be several
levels out; `Continue` then goes on with the next pass of that loop. Only loops can be continued: `Continue` followed
by any other word, such as `Continue Sub`, is error WB1010 instead.

```basic error=WB1021
' The loop is a While loop, so Continue For has no loop to continue
Dim n As Integer
While n < 10
    n += 1
    If n Mod 2 = 0 Then Continue For
    Print n;
Wend
Print
```

#### Fix
Name the kind of loop that the statement stands in:

```basic
' Continue While goes back to the test of the While loop
Dim n As Integer
While n < 10
    n += 1
    If n Mod 2 = 0 Then Continue While
    Print n;
Wend
Print
```
```output
 1 3 5 7 9
```
````

- [ ] **Step 2: List the appendix in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
"title": "Appendices", "color": "#6B7280", "chapters": []}
```
New:
```json
"title": "Appendices", "color": "#6B7280", "chapters": ["appendix/a-compile-errors"]}
```

- [ ] **Step 3: Build the text outputs**

```bash
node scripts/wasbas-manual/build.mjs --html-only
ls ui/wasbas-manual/chapters
```
Expected:
- `wasbas-manual: wrote ui/wasbas-manual (9 files, 52 examples)`, exit 0, with no `wasbas-manual: <file>:<line>:` error line.
- `ls` lists `compile-errors.html`, `fixture.html`, `loops.html` and `reference-f.html`.

- [ ] **Step 4: Run the examples and the manual tests**

```bash
go test ./internal/wasbas/manual/... -count=1
```
Expected: `ok  aurago/internal/wasbas/manual` and `ok  aurago/internal/wasbas/manual/manualdata`.
- A failure names the subtest (`loops-<n>`, `reference-f-<n>`, `compile-errors-<n>`) and `<file>:<line>`.
- To fix one, correct the program and its output block together, so that both stay true to the prose around them. Never fit an output block to a program that does something the text does not describe. Then repeat Step 3 and this step.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
out=$( { git ls-files -- ui/wasbas-manual; git ls-files --others --exclude-standard -- ui/wasbas-manual; } | sort -u )
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): sample content: chapter 7, Reference F, Appendix A" -- documentation/wasbas-manual/en/07-loops.md documentation/wasbas-manual/en/ref/f.md documentation/wasbas-manual/en/appendix/a-compile-errors.md documentation/wasbas-manual/manual.json $out
```
Expected:
- `detect-changes` reports partial results.
- The commit lists the three source files, `manual.json`, `chapters/loops.html`, `chapters/reference-f.html`, `chapters/compile-errors.html` and the updated JSON outputs.

### Task M4-4: Final assembly, full build, measurement, STOP

**Files:**
- Modify: `documentation/wasbas-manual/manual.json` (the after-M4 state of Part 0 §4.1)
- Delete: `documentation/wasbas-manual/en/90-fixture.md`
- Modify (generated): `ui/wasbas-manual/**`:
  - all text outputs;
  - the three new screenshots: "A row of circles", "A checkerboard", "A growing circle";
  - `wasbas-handbook.pdf` and `build.json`;
  - removed: the fixture's chapter fragment and screenshot.
- Test:
  - the full build and `--check`;
  - `go test ./internal/wasbas/manual/... ./cmd/wasbas-dev -count=1`;
  - the browser smoke `TestWasBasManualBrowser`, once.

- [ ] **Step 1: Write the after-M4 manual**

This is a full rewrite, byte for byte the JSON of Part 0 §4.1.

File: `documentation/wasbas-manual/manual.json`
```json
{
  "title": "WasBas Handbook",
  "subtitle": "The complete guide to the WasBas BASIC language",
  "edition": "First edition",
  "language": "WasBas P4a",
  "coverage": "partial",
  "parts": [
    {"id": "start", "numeral": "I", "title": "Getting started", "color": "#1D9E75", "chapters": ["07-loops"]},
    {"id": "language", "numeral": "II", "title": "The language", "color": "#2F6FDE", "chapters": []},
    {"id": "media", "numeral": "III", "title": "Graphics, sound and input", "color": "#D85A30", "chapters": []},
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": []},
    {"id": "reference", "numeral": "V", "title": "Reference A–Z", "color": "#5F6B7A", "chapters": ["ref/f"]},
    {"id": "appendix", "numeral": "", "title": "Appendices", "color": "#6B7280", "chapters": ["appendix/a-compile-errors"]}
  ]
}
```

- [ ] **Step 2: Delete the fixture chapter and confirm nothing depends on it**

```bash
rm documentation/wasbas-manual/en/90-fixture.md
grep -rn "90-fixture" documentation/wasbas-manual scripts/wasbas-manual internal/wasbas/manual cmd/wasbas-dev package.json || echo "no reference"
```
Expected: `no reference`.
- If a test or script still names the fixture, stop and report. Part 0 §13 says M4-4 deletes the fixture, so M1 and M3 must not depend on it.
- If the cause is a test in `scripts/wasbas-manual/*.test.mjs` that reads the file, M1 or M3 must switch it to inline input.

- [ ] **Step 3: Run the full build**

```bash
npm run build:wasbas-manual
```
Expected:
- Exit code 0, with no `wasbas-manual: <file>:<line>:` error line.
- If M3's stages log their results, the screenshot stage reports 3 rendered images (two from chapter 7, one from Reference F), and the PDF stage reports a page count and passes its self-check (§9.4 step 5).
- Chrome starts headless with its own profile; see Part 0 §16 if it does not start.

- [ ] **Step 4: Remove outputs the fixture left behind**

The build keeps existing files (§9.5) and may not delete the fixture's chapter fragment and screenshot. This step removes every `img/ex-*.png` that no current example uses, and every chapter fragment that `toc.json` does not list.

```bash
node -e '
const fs = require("fs");
const dir = "ui/wasbas-manual/";
const ex = JSON.parse(fs.readFileSync(dir + "examples.json", "utf8"));
const keepImg = new Set(ex.examples.map((e) => e.image).filter(Boolean));
if (fs.existsSync(dir + "img")) {
  for (const f of fs.readdirSync(dir + "img")) {
    if (f.startsWith("ex-") && !keepImg.has("img/" + f)) { fs.rmSync(dir + "img/" + f); console.log("removed img/" + f); }
  }
}
const toc = JSON.parse(fs.readFileSync(dir + "toc.json", "utf8"));
const keepCh = new Set(toc.parts.flatMap((p) => p.chapters.map((c) => c.file)));
for (const f of fs.readdirSync(dir + "chapters")) {
  if (!keepCh.has("chapters/" + f)) { fs.rmSync(dir + "chapters/" + f); console.log("removed chapters/" + f); }
}
console.log("kept images: " + keepImg.size + ", chapters: " + keepCh.size);
'
```
Expected:
- The last line is `kept images: 3, chapters: 3`.
- Before it, `removed chapters/fixture.html` and one `removed img/ex-….png` line appear, unless the build already pruned those files.

- [ ] **Step 5: Confirm the outputs are fresh**

```bash
node scripts/wasbas-manual/build.mjs --check
```
Expected: the build reports "up to date" and exits 0.

- [ ] **Step 6: Run the Go tests**

```bash
go test ./internal/wasbas/manual/... ./cmd/wasbas-dev -count=1
go test ./internal/wasbas/manual -count=1 -v -run '(?i)(coverage)' 2>&1 | tail -n 25
```
Expected:
- The first command prints `ok` for `aurago/internal/wasbas/manual`, `aurago/internal/wasbas/manual/manualdata` and `aurago/cmd/wasbas-dev`. That proves all 43 examples: chapter 7 has 30, Reference F 9 and Appendix A 4.
- The second command shows the partial-coverage log line with the count of names still missing, then `--- PASS` and `ok`. Record the missing count for the report.

- [ ] **Step 7: Run the browser smoke once**

```bash
AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '^TestWasBasManualBrowser$' -count=1 -timeout 20m
```
Expected: `ok  aurago/internal/server`. The smoke serves its own fixture (Part 0 §13), so it proves that the window and the IDE hooks still work next to the new content.

- [ ] **Step 8: Measure the handbook**

```bash
du -sb ui/wasbas-manual
du -sb ui/wasbas-manual/wasbas-handbook.pdf
du -sb ui/wasbas-manual/img
node -e 'const b = require("./ui/wasbas-manual/build.json"); console.log("pdf pages:", b.pdf.pages, "images:", Object.keys(b.images).length)'
```
Expected:
- Three byte counts: the whole folder, the PDF and the screenshots.
- Then `pdf pages: <n> images: 3`.
- Record all four numbers. H-14 asks the user to decide on them.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
out=$( { git ls-files -- ui/wasbas-manual; git ls-files --others --exclude-standard -- ui/wasbas-manual; } | sort -u )
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas-manual): sample complete, fixture removed, full build with screenshots and PDF" -- documentation/wasbas-manual/manual.json documentation/wasbas-manual/en/90-fixture.md $out
```
Expected:
- `detect-changes` reports partial results.
- The commit shows `manual.json`, the deletion of `90-fixture.md` and the deletion of the fixture's outputs. It also shows the three new `img/ex-*.png`, the new `wasbas-handbook.pdf`, and the updated `build.json` and JSON and HTML outputs.
- `commit-paths.sh` force-removes tracked files that no longer exist.

- [ ] **Step 10: STOP — the user reviews the sample**

Do not start any further work. Report to the user and wait for the answer.

The report contains:
- **The commit hash.**
- **The numbers:**
  - the measured sizes: the whole `ui/wasbas-manual/`, the PDF and `img/`;
  - the PDF page count;
  - 43 of 43 examples passing;
  - the partial-coverage missing count.

The report asks the user to review the sample in two places:
- **In the handbook window,** on an AuraGo that runs this commit. Open "WasBas Handbook" from the Start menu, or with F1 or the Handbook button in the WasBas editor.
  - Read Chapter 7, Reference F and Appendix A.
  - Search for `For`.
  - Use "Open in editor" on an example.
  - Follow a cross reference.
  - Switch the desktop to a dark scheme.
- **In the PDF,** at `ui/wasbas-manual/wasbas-handbook.pdf`, or through the PDF button of the handbook toolbar. Check:
  - the cover and the contents with page numbers;
  - the chapter opener on a right-hand page;
  - running heads and folios;
  - example boxes with output;
  - the three screenshots;
  - the index.

The report asks the user to decide:
1. Is the look approved, online and in print? If not, what should change?
2. Is the writing style approved? It is the binding model for Parts M5–M9 (Part 0 §12). If not, what should change?
3. Does the PDF stay in the production asset pack, given its measured size (H-14), or does it become an on-demand download?

M5–M9 are planned only after these answers (H-2).

## Self-review

- **Spec coverage (Part 0 §11.2, §12, §13, §15).**
  - Chapter 7 has every listed section:
    - why loops;
    - `For … Next` with counting up, `Step`, counting down, zero passes, the counter after the loop, and bounds that change inside the loop;
    - `While … Wend`;
    - `Do … Loop` with the test at the top and at the bottom, and the endless form;
    - the choice table;
    - `Exit` and `Continue`;
    - nested loops with a multiplication table;
    - the graphics row of circles;
    - common mistakes: endless loop, off-by-one, and an `error=WB1020` example;
    - summary, exercises and solutions.
  - Chapter 7 has 30 examples, against the minimum of 14: 25 `run` examples with output, 2 `graphics`, 3 `stdin`, 1 `error` and 1 `no-run`. Every example has at most 25 lines and starts with an intent comment.
  - Reference F has the nine §11.2 entries in alphabetical order, each with its frozen anchor, checked against `lexer.Keywords()` and `builtins.All`. Builtins use `{{signatures}}`; keywords use a kind line and a `syntax` box. Every entry has exactly one example and a "See also" line. `Each` is not a keyword, so there is no `{{names}}`.
  - Appendix A has the introduction (reading a diagnostic, severities, code ranges) and §12.4 entries for WB1020 and WB1021: `{{diagnostic}}`, Cause, an `error=` example, and Fix with the corrected program and its output.
  - M4-4 does what §15 lists: it writes `manual.json` exactly as §4.1, removes the fixture, runs the full build, the Go tests and the browser smoke once, measures, commits and stops. The tests are exactly the M4 row of §13, plus `--check`.
- **Style (§12.1).**
  - The prose uses second person and present tense. Headings are in sentence case. Spelling is American.
  - The prose has no exclamation marks and no "just", "simply" or "easy".
  - New terms appear in italics once: loop, body, pass, counter, accumulator, sentinel, endless loop, nested loop, off-by-one error, diagnostic.
- **Placeholder scan.** No "…" stands in for content, and nothing says "same as above". Repeated output blocks are written out in full. In the `syntax` boxes, `...` is the "repeat" notation of §4.3. In headings, `…` is the typographic ellipsis of "For … Next".
- **Consistency.**
  - The front matter ids are `loops`, `reference-f` and `compile-errors`.
  - `manual.json` lists the paths `07-loops`, `ref/f` and `appendix/a-compile-errors`.
  - Every `[[…]]` target exists after M4: `For`, `Flip`, `FixedStep`, `FreeImage`, `FreeSound`, `WB1020`, `WB1021` and `loops`.
  - No cross reference targets a `####` anchor (CR 1) or an entry that M4 does not write (CR 3).
- **Risks for the dry run.**
  - **`####` anchors (CR 1).** If M1 rejects repeated `####` anchors, the build fails at M4-2. Fix M1 as CR 1 says, not the content.
  - **FixedStep in the IDE.** The FixedStep output, 58, depends on the headless frame clock. This is stated in the entry, and the browser IDE may show a different count.
  - **The FreeSound example is `no-run`,** because it needs a project asset that "Open in editor" cannot carry.
