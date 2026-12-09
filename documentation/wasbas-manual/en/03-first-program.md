---
id: first-program
title: Your first program
summary: Print text and numbers, write comments, and control the text screen with Cls, Locate and Color.
---

A program is a list of instructions that the computer carries out in order, from the first line to the last. In
WasBas each instruction is a *statement*. Most statements start with a word that tells the computer what to do, such
as `Print`, which writes text to the screen. This chapter teaches your first statements. You will print text and
numbers, leave notes for yourself in the program, and place text and colors on the screen.

Chapter 2 showed you how to run a program in the IDE. Every example in this chapter is a complete program. Type it
into a new project, press F5, and compare the result with the Output block under the code. The Output block shows
exactly what the program prints.

## Printing text

The statement `Print` writes what follows it to the screen, and then it moves the cursor to the start of the next
line. The text that you want to print goes in double quotation marks. A piece of text inside quotation marks is a
*string*. A string is text, and WasBas prints it exactly as you wrote it.

```syntax
Print [*item*] [{; | ,} *item*] ...
```

The syntax box shows the form of `Print`. An *item* is text, a number or, later in the book, a value of another kind.
You may leave out all items. The words in square brackets are optional, and the three dots mean that the part before
them may repeat. Here is the simplest form, one line of text:

```basic title="Printing one line of text"
' Print writes the text, then moves to the next line
Print "Hello from WasBas"
```
```output
Hello from WasBas
```

Each `Print` statement starts a new line. When you write more than one, every text appears on its own line:

```basic title="Three lines"
Print "Line one"
Print "Line two"
Print "Line three"
```
```output
Line one
Line two
Line three
```

A `Print` with nothing after it writes an empty line. Use it to leave a gap in the output:

```basic title="A blank line"
Print "Above the gap"
Print
Print "Below the gap"
```
```output
Above the gap

Below the gap
```

> [!NOTE]
> Text in the program must be inside quotation marks, or WasBas reads it as a name. Chapter 4 explains names. Section
> "Common mistakes" below shows what happens when you forget the quotation marks.

## Printing numbers

A number needs no quotation marks. `Print` writes the digits of the number:

```basic title="Numbers and their sign"
' Print writes a space in front of a number that is not negative
Print 42
Print -42
Print 0
```
```output
 42
-42
 0
```

Look at the Output block closely. The positive numbers 42 and 0 have one space in front of their digits. The negative
number -42 has its minus sign in that place. WasBas keeps the space free for the minus sign, so the digits of every
number start in the same column. The rule applies to every number that you print, and it is the reason why the
Output blocks of this book often begin a number with a space.

The space appears only in front of a number, not behind it. A `Print` of a number ends the line right after the digits.

Numbers and text can share one `Print`. The semicolon, `;`, joins the items of one statement, and it adds no space
between them:

```basic title="Text and numbers with a semicolon"
' A semicolon joins the items of one Print with no space added
Print "Lives:"; 3
Print "Level"; 2
Print "Gold:"; 150; " coins"
```
```output
Lives: 3
Level 2
Gold: 150 coins
```

The first line shows the space in front of the 3. The text `Lives:` has no space at its end, and the number brings its
own. The third line puts a text after a number, and the text is printed exactly as it is written. If a text ends with a
space, the number adds a second space, as the warning below shows.

> [!WARNING]
> A text that ends with a space and a number that follows it give two spaces. `Print "Score: "; 42` writes
> `Score:  42`. To write one space, leave the space out of the text and let the number bring its own.

## Keeping the cursor on the line

A semicolon at the end of a `Print` statement keeps the cursor on the same line. The next `Print` continues the line:

```basic title="Staying on the same line"
' A semicolon at the end of a Print keeps the cursor on its line
Print "Loading";
Print "..."
Print "Done"
```
```output
Loading...
Done
```

The first `Print` writes `Loading` and leaves the cursor after it. The second writes `...` straight after the
word, because a text adds no space in front of itself. The third starts a new line, because it has no semicolon at its
end.

## Printing in columns

A comma between two items moves the second item to the next *print zone*. A print zone is 14 columns wide. The first
zone starts in column 1, the second in column 15, the third in column 29, and so on. Commas are the easiest way to
line up a table:

```basic title="Columns with commas"
' A comma moves to the next print zone, 14 columns wide
Print "Name", "Town"
Print "Ada", "London"
Print "Grace", "Arlington"
```
```output
Name          Town
Ada           London
Grace         Arlington
```

Each second item starts in column 15, so the words line up. The names are of different lengths, but the towns start in
the same column. A comma at the end of a `Print` moves the cursor to the next zone and keeps it on the same line.

The text screen has 80 columns. After the zone that starts in column 71, a comma starts a new line, because the next
zone would begin after the right edge of the screen.

## Quotation marks inside text

A text cannot contain a quotation mark, because the quotation mark ends the text. To put one quotation mark into a
text, write two quotation marks in a row:

```basic title="Quotation marks inside text"
' Two quotation marks in a row make one quotation mark in the text
Print "She said ""Hello"" to me"
```
```output
She said "Hello" to me
```

The question mark, `?`, is a shorter way to write `Print`. Both words do the same thing, and the question mark is
common in older programs:

```basic title="The question mark"
' ? is a shorter way to write Print
? "Short form"
? "Same result"
```
```output
Short form
Same result
```

## Comments

A *comment* is a note for the reader of the program. WasBas ignores comments completely, so they never change the
result. Use comments to explain why a part of the program is written the way it is. Comments do not repeat what the
statement already says.

WasBas has three kinds of comment:

- An apostrophe, `'`, starts a comment that runs to the end of the line.
- The word `REM` starts a comment that runs to the end of the line. It is the older form of the comment.
- A block comment starts with `/'` and ends with `'/`. A block comment may run over several lines.

```basic title="Three kinds of comment"
' An apostrophe starts a comment that runs to the end of the line
REM The word REM starts a comment as well
/' A block comment
   can run over several lines '/
Print "Only this line prints"
```
```output
Only this line prints
```

Most programs in this book use the apostrophe. Begin each program with a comment that says what the program does,
as the examples in this chapter do.

## Clearing the screen

The statement `Cls` clears the text screen. The cursor goes back to the top left corner, and the screen is empty
again. Use `Cls` to start a new screen, for example at the start of a menu or after a page of text.

```basic title="Clearing the screen"
' Cls clears the text screen; the second line is the only one left on it
Print "This line is on the screen"
Cls
Print "Only this line is on the screen now"
```
```output
This line is on the screen
Only this line is on the screen now
```

The Output block shows both lines, but the runner shows only the second one. `Cls` clears the screen that you see, and
it does not remove text from the console. The console keeps a record of every line that the program prints. This
difference is useful when you want to check what a program printed, even when it has cleared the screen since.

## Placing text with Locate

The statement `Locate` moves the cursor to a row and a column of the text screen. The next `Print` starts at that
place. Rows count from 1 at the top, and columns count from 1 at the left edge. The screen has 25 rows and 80 columns.

```basic title="Placing text with Locate"
' Row 1 is the top line of the screen, column 1 is the left edge
Cls
Locate 3, 10
Print "Row 3, column 10"
Locate 1, 1
Print "Row 1, column 1"
```
```output
Row 3, column 10
Row 1, column 1
```

The first `Print` appears in row 3, starting in column 10. The second appears at the top left corner. In the runner you
see both lines in their places. The Output block lists them in the order in which they were printed.

A `Locate` with a missing number keeps the old value of that number. `Locate , 20` moves the cursor to column 20 and
keeps its row.

## Coloring text with Color

The statement `Color` sets the color of the text and the color of its background. Each color is a number from 0 to 15.
The first number is the text color, and the second is the background color. A missing number keeps the old color. The
default text color is 7, and the default background is 0. Appendix D lists all 16 colors.

```basic title="Text colors"
' Color sets the text color and the background color, from 0 to 15
Color 14, 1
Print "Text in color 14 on color 1"
Color 7, 0
Print "Back to the normal colors"
```
```output
Text in color 14 on color 1
Back to the normal colors
```

The colors change only the screen. The text itself stays the same, so the Output block shows the words without any color.

## Common mistakes

WasBas checks the program before it runs it. When it finds an error, it reports the error with a code, and the program
does not run. The following examples show the most common mistakes of this chapter.

### Text without quotation marks

Without quotation marks, WasBas reads the word after `Print` as a name. A name must be declared before it is used, so
WasBas stops with an error:

```basic error=WB2001 title="Text without quotation marks"
' Without quotation marks, Hello is read as a name that does not exist
Print Hello
```

The fix is to put the text in quotation marks: `Print "Hello"`. Chapter 4 explains names. The entry for [[WB2001]]
explains this error in detail.

### A text that is not closed

A text that starts with a quotation mark must end with one. When the line ends first, WasBas stops with the error
WB1002:

```basic error=WB1002 title="A missing closing quotation mark"
Print "Hello
```

The fix is to add the closing quotation mark at the end of the text. The error is listed under [[WB1002]].

### A row or a color that does not exist

The text screen has 25 rows, and the colors run from 0 to 15. A statement that asks for a row or a color outside these
ranges stops the program with runtime error 5, "Illegal function call". The program stops at that line, so the
`Print` after it never runs:

```basic runtime-error=5 title="A row that is off the screen"
' The text screen has 25 rows, so row 26 does not exist
Cls
Locate 26, 1
Print "This line is never printed"
```

The color in the next example is outside its range too:

```basic runtime-error=5 title="A color that does not exist"
' Colors run from 0 to 15, so 16 is not a color
Color 16
Print "This line is never printed"
```

Both programs stop with the message "Illegal function call". Appendix B lists every runtime error.

> [!TIP]
> When a program prints text that runs past the right edge of the screen, the text continues on the next row. When the
> text reaches the bottom row, the whole screen moves up one row to make room. The Output block shows the text as one
> long line, because it keeps the text as the program printed it, and not as the screen splits it.

## Summary

- `Print` writes text and numbers, and then it moves the cursor to the next line. A `Print` with nothing after it
  writes an empty line.
- A text goes in double quotation marks. Two quotation marks in a row make one quotation mark inside a text.
- A number that is not negative has a space in front of its digits. The space is the place where a minus sign goes.
- A semicolon joins items without adding a space. A comma moves to the next print zone, which is 14 columns wide.
  A semicolon at the end of a `Print` keeps the cursor on its line.
- A comment starts with an apostrophe, with `REM`, or with `/'` and ends with `'/`. WasBas ignores comments.
- `Cls` clears the screen. `Locate` moves the cursor to a row and a column. `Color` sets the text and background
  colors, from 0 to 15.

## Exercises

1. Print your first name on one line, and the name of your home town on the next line.
2. Print a price list of three items in two columns. Use a comma to start the second column.
3. Print the words `Score:` and a number, so that the output reads `Score: 1200`. Use a semicolon.
4. Print three words, each in a different color. Use `Color` before each `Print`, and set the background to 0.
5. Use `Locate` to write `WasBas` in row 2, column 30. Then write `Done` on the line below it.
6. The following program does not compile. Find the error and correct it:
   `Print "Total: 5`.

## Solutions

### Exercise 1

```basic title="Solution 1: a name and a town"
' A first name and a home town, one line each
Print "Ada"
Print "London"
```
```output
Ada
London
```

### Exercise 2

```basic title="Solution 2: a price list"
' Items in the first column, prices in the second
Print "Item", "Price"
Print "Bread", "2"
Print "Milk", "1"
Print "Cheese", "5"
```
```output
Item          Price
Bread         2
Milk          1
Cheese        5
```

### Exercise 3

```basic title="Solution 3: a score"
' A text, a semicolon and a number: the text needs no space at its end
Print "Score:"; 1200
```
```output
Score: 1200
```

### Exercise 4

```basic title="Solution 4: three colors"
' Each word has its own color; the background stays color 0
Color 10, 0
Print "First"
Color 12, 0
Print "Second"
Color 9, 0
Print "Third"
Color 7, 0
```
```output
First
Second
Third
```

### Exercise 5

```basic title="Solution 5: placing a word"
' Row 2, column 30 holds the word; the Print after it starts the next line
Cls
Locate 2, 30
Print "WasBas"
Print "Done"
```
```output
WasBas
Done
```

### Exercise 6

The text is not closed, so WasBas reports WB1002. The fix adds the closing quotation mark, and the text becomes
`Total: 5`:

```basic title="Solution 6: a closed text"
' The closing quotation mark ends the text
Print "Total: 5"
```
```output
Total: 5
```
