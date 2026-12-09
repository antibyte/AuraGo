---
id: variables
title: Variables and values
summary: Name values with Dim and Const, use the basic types and arithmetic, and learn the order in which operators work.
---

A program works with values: numbers, text and the answers of yes-or-no questions. A value needs a place where the
program can keep it and find it again. That place is a *variable*. A variable has a name, a type and a current value.
The name tells you what the variable is for, the type tells WasBas what kind of value it may hold, and the value
changes as the program runs. This chapter teaches you to declare variables, to choose their types, to calculate with
them and to store fixed values with constants.

## Declaring a variable

You create a variable with the statement `Dim`, which is short for *dimension*. The statement names the variable and
gives it a type. Here is the form of the statement:

```syntax
Dim *name* As *type* [= *value*]
Dim *name* = *value*
```

The first form names the type yourself. The part `= *value*` is optional, and it gives the variable a starting
value. The second form leaves the type to WasBas. WasBas takes the type from the value, as a later section shows.

A variable must be declared before the program uses it. Once a variable exists, you give it a new value with an
assignment, which is a statement with an equals sign. The left side names the variable, and the right side is the
new value:

```basic title="A variable that changes"
' A variable keeps one value until the program gives it a new one
Dim score As Integer
score = 10
Print score
score = 25
Print score
```
```output
 10
 25
```

The statement `Dim score As Integer` creates the variable and gives it the type `Integer`. The line `score = 10`
stores the number 10 in it. The next `Print` shows the value 10. After `score = 25`, the same variable holds 25, and
the second `Print` shows that new value. The name `score` stays the same, and only its value changes.

Read the statement `score = 10` as "score becomes 10", and not as a statement that something is equal. In WasBas the
equals sign of an assignment means that the variable takes the new value. Chapter 6 shows the equals sign in
comparisons, where it asks a question.

### Names

A name is your choice, as long as it follows three rules. A name starts with a letter. It contains letters, digits and
underscores, and no spaces or other symbols. It is not a keyword of WasBas, such as `Print` or `Dim`. Choose names
that say what a variable holds, such as `score`, `playerName` or `lives`. A name such as `x` is short, and it works,
but a program that uses many variables reads better with longer names.

WasBas does not distinguish between capital and small letters in names. The next example shows this rule:

```basic title="Capital letters in names"
' Score and SCORE name the same variable
Dim score As Integer
SCORE = 7
Print score
```
```output
 7
```

WasBas shows a name in the spelling of the `Dim` statement, so a name that you declare as `score` appears as `score`
in error messages, even when you write it in capital letters somewhere else.

### Every variable is declared

WasBas requires you to declare every variable. This rule is called `Option Explicit`, and it is on by default. A
name that is used without a `Dim` statement is an error, and the program does not run. The rule protects you from
typing mistakes. Without it, a misspelled name would quietly create a new variable with a value of 0.

```basic error=WB2001 title="A misspelled variable name"
Dim total As Integer
totl = 5
```

The error WB2001 says that the name `totl` is not declared. The fix is to write the name as it was declared, `total`.
The entry for [[WB2001]] explains this error in detail. Chapter 11 explains `Option` statements.

## The basic types

A *type* tells WasBas what kind of value a variable may hold, and how much memory the variable needs. Types also tell
WasBas which operations make sense. You cannot multiply a text by a number, for example. The six basic types of this
chapter are these:

| Type | What it holds | Example declaration |
|---|---|---|
| `Integer` | whole numbers from -2147483648 to 2147483647 | `Dim count As Integer = 42` |
| `Long` | larger whole numbers, up to about 9.2 quintillion | `Dim population As Long = 3000000000` |
| `Single` | decimal numbers with about 7 digits of precision | `Dim ratio As Single = 0.5` |
| `Double` | decimal numbers with about 15 digits of precision | `Dim price As Double = 2.5` |
| `String` | text, in quotation marks | `Dim title As String = "Report"` |
| `Boolean` | the answer of a yes-or-no question, `True` or `False` | `Dim ready As Boolean = True` |

`Integer` is the type to use for whole numbers such as the lives of a player or the number of items in a list. Use
`Long` when an `Integer` is too small, for example for a count of bytes or for a large score. Use `Double` for
decimal numbers such as prices or measurements. Use `Single` only when the program must save memory and the lower
precision is acceptable. Chapter 12 describes every numeric type, and Appendix C lists the keywords.

The numbers that you write in a program have types too. A number without a decimal point and without a suffix is an
`Integer` when it fits in an `Integer`. A bigger whole number is a `Long`. A number with a decimal point is a `Double`.
A text in quotation marks is a `String`, and `True` and `False` are `Boolean` values.

### Default values

Every new variable starts with a *default value*. The default depends on the type. An `Integer`, a `Long`, a `Single`
and a `Double` start at 0. A `String` starts as the empty text, which has no characters at all. A `Boolean` starts as
`False`. The next example shows the default values of three variables:

```basic title="Starting values"
' Every new variable starts with a default value
Dim count As Integer
Dim label As String
Dim done As Boolean
Print count
Print "[" & label & "]"
Print done
```
```output
 0
[]
False
```

The square brackets around `label` in the second line are not part of the program's syntax. They are text that the
program writes around the empty string, so that you can see where the empty text is. The `&` operator, which joins
text, appears in a later section of this chapter.

Notice that the `Integer` prints as ` 0`, with a space in front, and the `Boolean` prints as `False`, without one.
Chapter 3 explained the space in front of a number.

### Values give the type

When you write `Dim` with a value, and without a type, WasBas takes the type from the value. The rule is simple: a
whole number that fits in an `Integer` gives an `Integer`, a bigger whole number gives a `Long`, a number with a
decimal point gives a `Double`, a text gives a `String`, and `True` or `False` gives a `Boolean`:

```basic title="Types from the value"
' Dim with a value takes the type of the value
Dim items = 5
Dim big = 3000000000
Dim price = 2.5
Dim title = "Report"
Dim ready = True
Print items
Print big
Print price
Print title
Print ready
```
```output
 5
 3000000000
 2.5
Report
True
```

The number 3000000000 is larger than an `Integer` can hold, so WasBas makes `big` a `Long`. Each of the five variables
takes its type from its value, and nothing else tells WasBas which type to use.

A `Dim` statement without a type and without a value is an error, because WasBas cannot know the type of the variable:

```basic error=WB2009 title="A variable without a type"
Dim score
```

The entry for [[WB2009]] shows the fix: add `As` and a type, or give the variable a value.

### Several names in one Dim

One `Dim` statement can declare several variables. A type that comes after the last name applies to all names of the
statement. Here both names are `Integer`, because the type follows both of them:

```basic title="Several names in one Dim"
' Both names are Integer, because the type comes after both of them
Dim width, height As Integer
width = 4
height = 9
Print width
Print height
```
```output
 4
 9
```

> [!NOTE]
> The type after a list of names applies to every name in that list. Write `Dim width, height As Integer` when both
> variables are `Integer`. Write `Dim width As Integer, height As Double` when they need different types, with its own
> `As` for each name.

## Arithmetic

WasBas calculates with the *arithmetic operators*, which are the symbols that you already know from mathematics. An
*operator* is a symbol that combines values. The arithmetic operators are these:

- `+` adds two numbers.
- `-` subtracts the second number from the first. A minus sign in front of a single number makes it negative.
- `*` multiplies two numbers.
- `/` divides the first number by the second. Its result is always a decimal number.
- `\` divides and drops the fraction. Its result is a whole number. Chapter 13 covers it in detail.
- `Mod` gives the remainder of a division.
- `^` raises the first number to the power of the second.

The next program uses each operator on the same two variables, so that you can compare the results:

```basic title="The arithmetic operators"
' Each operator works on the same two whole numbers
Dim a As Integer = 7
Dim b As Integer = 2
Print a + b
Print a - b
Print a * b
Print a / b
Print a \ b
Print a Mod b
Print a ^ b
```
```output
 9
 5
 14
 3.5
 3
 1
 49
```

The division `a / b` gives 3.5, because `/` keeps the fraction. The integer division `a \ b` gives 3, because `\` drops
the fraction. The remainder `a Mod b` is 1, because 7 is one more than the 6 that three times 2 makes. The power `a ^ b`
is 49, which is 7 times 7. Its result is a `Double`, but a whole result prints without a decimal point.

The division `/` always gives a decimal number, even when the result is whole. `8 / 2` is the `Double` 4, and it
prints as ` 4`. Use `\` when you want a whole number as the answer.

The next program shows the difference between `/`, `\` and `Mod` with negative numbers:

```basic title="Division that drops the fraction"
' / keeps the fraction; \ drops it and rounds toward zero
Print 7 / 2
Print 7 \ 2
Print -7 \ 2
Print 17 Mod 5
Print -7 Mod 3
```
```output
 3.5
 3
-3
 2
-1
```

The integer division of -7 by 2 gives -3, not -4, because `\` drops the fraction of -3.5 by moving toward zero. The
remainder takes the sign of the first number, so `-7 Mod 3` is -1, and `17 Mod 5` is 2.

### Constants

Sometimes a value must not change. The number of pages of a book is one such value, and the tax rate of a shop is
another. For fixed values, use a *constant*. A constant is declared with `Const`, and its value cannot be changed
after the declaration. Here is the form of the statement:

```syntax
Const *name* [As *type*] = *value*
```

The `Const` statement gives a name to a value, and the name tells the reader what the value means. Here are two
constants, one with an explicit type, and one that WasBas types for you:

```basic title="Constants"
' A constant has a fixed value that cannot change
Const Pages = 12
Const Ratio As Double = 0.5
Print Pages
Print Ratio
```
```output
 12
 0.5
```

A constant can be calculated from other constants. The value is worked out when the program is compiled:

```basic title="Constants from expressions"
' A constant can be worked out from another constant
Const Pages = 12
Const Total = Pages * 2
Print Total
```
```output
 24
```

Trying to change a constant is an error. The next program tries to assign a new value to `Limit`:

```basic error=WB2003 title="Changing a constant"
Const Limit = 10
Limit = 20
```

The error WB2003 says that the name `Limit` cannot be assigned. Use a `Dim` variable when the value must change.

## Operator precedence

An expression with several operators has to be worked out in a fixed order. The order is called the *precedence* of
the operators. Operators with a higher precedence are worked out first. Multiplication, for example, comes before
addition, so `2 + 3 * 4` is 14, and not 20. The table lists the operators of this chapter, from the highest
precedence to the lowest:

| Operator | What it does |
|---|---|
| `^` | raises to a power |
| `-` in front of a number | makes a number negative |
| `*` and `/` | multiply and divide |
| `\` | integer division |
| `Mod` | remainder |
| `+` and `-` | add and subtract |
| `&` | joins text |

Operators of the same precedence are worked out from left to right. The table is short on purpose. Chapter 13 gives the
complete table with the comparisons and the logical operators, and Appendix C repeats it.

The parentheses `(` and `)` change the order. Whatever stands inside them is worked out first, as in mathematics. The
next program shows the rules at work:

```basic title="Which operation comes first"
' Multiplication comes before addition, and ^ comes before the minus sign
Print 2 + 3 * 4
Print (2 + 3) * 4
Print -2 ^ 2
Print 10 - 4 - 3
```
```output
 14
 20
-4
 3
```

The first line gives 14, because `3 * 4` is worked out before `2 + 3`. The second line uses parentheses, so `2 + 3` comes
first, and the result is 20. The third line is -4, not 4. The power `2 ^ 2` is worked out before the minus sign, so the
line means minus the square of 2. Write `(-2) ^ 2` when you want the square of -2. The last line gives 3, because
the two minus signs are worked out from left to right: `10 - 4` is 6, and `6 - 3` is 3.

> [!QBASIC]
> In QBasic the power `^` also comes before a minus sign in front of a number, so `-2 ^ 2` is -4 there too. Visual Basic
> .NET follows the same rule. Appendix E lists the other differences in the arithmetic of the three languages.

## Joining text

The operator `&` joins two texts into one text. It also converts a number into text before it joins, so you can
combine text and numbers in one line. `&` has a lower precedence than `+`, which matters when a line contains both:

```basic title="Joining text with &"
' & joins text and numbers, and + adds numbers before it joins anything
Dim points As Integer = 12
Print "Points: " & points
Print "Next: " & points + 1
```
```output
Points: 12
Next: 13
```

The second line works as you would expect, because `points + 1` is worked out first. The result, 13, is then joined to
the text. The `+` operator adds numbers, and it does not join text to numbers. Chapter 17 describes the operations on
text in detail.

> [!WARNING]
> The `+` operator joins two texts, but it does not join a text and a number. Use `&` to combine text with a number.
> The next example shows the error that WasBas reports for `+` with text and a number:

```basic error=WB2102 title="Plus with text and a number"
Print "Score: " + 10
```

The error WB2102 says that the operator `+` is not defined for `String` and `Integer`. The fix is to write `&` in its
place: `Print "Score: " & 10`. The entry for [[WB2102]] explains the error in detail.

## Limits of the types

An `Integer` holds numbers from -2147483648 to 2147483647. A result that is larger than that range does not stop the
program. It wraps around, and the number continues from the smallest value:

```basic title="Integers wrap around"
' The largest Integer plus 1 wraps around to the smallest
Dim big As Integer = 2147483647
Print big + 1
```
```output
-2147483648
```

Wrapping is silent. The program does not warn you, and the result is wrong for most purposes. Choose `Long` for
values that may grow, and check the range of a value before you multiply two large numbers. Chapter 12 explains how
to make an overflow stop the program instead.

Decimal numbers have a limit too. A `Double` keeps about 15 digits, and a `Single` keeps about 7. Most decimal numbers
cannot be stored exactly in binary, so a small rounding error can appear. The next program shows this:

```basic title="Single and Double precision"
' A Single keeps about 7 digits, a Double about 15
Dim one As Single = 1
Dim three As Single = 3
Dim sum As Double = 0.1 + 0.2
Print one / three
Print sum
```
```output
 0.33333334
 0.30000000000000004
```

The sum of 0.1 and 0.2 is not exactly 0.3, because neither number has an exact binary form. The `Single` shows the
rounding after seven digits, and the `Double` shows it after sixteen. Do not compare decimal numbers with `=` when you
need an exact result. Compare them with a small difference, or round them first.

### Decimal numbers in whole-number variables

Storing a decimal number in an `Integer` loses the fraction. WasBas rounds the number to the nearest whole number. When
the fraction is exactly one half, WasBas rounds to the even whole number, so 2.5 becomes 2 and 3.5 becomes 4:

```basic title="A decimal number in a whole-number variable"
' 2.5 is rounded to the nearest even whole number when it is stored
Dim n As Integer
n = 2.5
Print n
```
```output
 2
```

The program compiles with the warning WB3101, which says that the conversion rounds. A warning does not stop the
program, but it tells you that the rounding may not be the one you wanted. Use `CInt` to convert on purpose, as
chapter 5 shows.

## Common mistakes

The mistakes in this chapter are the ones that WasBas reports most often. Each example below does not compile, and
the code in the error box names the error.

### A variable without a type

A `Dim` statement needs either a type or a value. The next program gives neither:

```basic error=WB2009 title="A Dim without a type"
Dim total
total = 0
```

The entry for [[WB2009]] shows the fix: `Dim total As Integer`.

### Text stored in a number

A variable of type `Integer` holds only whole numbers. Assigning a text to it is an error:

```basic error=WB2104 title="Text stored in a number"
Dim age As Integer
age = "forty"
```

The error WB2104 says that the type `String` cannot be assigned to `Integer`. The fix is to store a number, such as
`age = 40`. Chapter 5 shows how to read a number from text that the user types.

## Summary

- `Dim` declares a variable with a name and a type, and the value of the variable can change. A `Dim` with a value and
  no type takes its type from the value.
- The basic types are `Integer`, `Long`, `Single`, `Double`, `String` and `Boolean`. A new variable starts with a
  default value: 0 for the numbers, the empty text for `String`, and `False` for `Boolean`.
- `Option Explicit` is on by default, so every variable must be declared. An undeclared name is an error.
- The arithmetic operators are `+`, `-`, `*`, `/`, `\`, `Mod` and `^`. The operator `/` always gives a decimal result.
- `Const` declares a value that cannot change. A constant may be calculated from other constants.
- Operators have a precedence. `^` comes first, then the minus sign in front of a number, then `*` and `/`, then `\`,
  then `Mod`, then `+` and `-`, and finally `&`. Parentheses change the order.
- `&` joins text, and it converts numbers into text. `+` adds numbers, and it does not join a text and a number.

## Exercises

1. Declare an `Integer` variable for your age, give it a value, and print it. Then change the value and print it again.
2. Declare two `Integer` variables, `length` and `width`, and print their area. Use `*`.
3. Declare a `Const` for a price of 12, and print the total of three items with `&`, so that the output reads
   `Total: 36`.
4. Print the number of whole groups of 4 in 23, and the number left over. Use `\` and `Mod`. Both answers must be in
   one line of text each, such as `Groups: 5`.
5. Declare a `Double` variable with the value 100, then print half of it. Print a line that reads `Half: 50`.
6. The following program does not compile. Find the error, and correct it:
   `Dim total As Integer` followed by `totl = 5`.

## Solutions

### Exercise 1

```basic title="Solution 1: an age that changes"
' An age is a whole number, so it is an Integer
Dim age As Integer = 36
Print age
age = 37
Print age
```
```output
 36
 37
```

### Exercise 2

```basic title="Solution 2: the area of a rectangle"
' The area is the length times the width
Dim length As Integer = 7
Dim width As Integer = 3
Print "Area: " & length * width
```
```output
Area: 21
```

### Exercise 3

```basic title="Solution 3: the total of three items"
' Three items at the price of 12 each
Const Price = 12
Print "Total: " & Price * 3
```
```output
Total: 36
```

### Exercise 4

```basic title="Solution 4: groups and the rest"
' Whole groups of 4 with \, and the remainder with Mod
Print "Groups: " & 23 \ 4
Print "Left over: " & 23 Mod 4
```
```output
Groups: 5
Left over: 3
```

### Exercise 5

```basic title="Solution 5: half of a value"
' Half of 100 is 50, and the Double division keeps the fraction
Dim value As Double = 100
Print "Half: " & value / 2
```
```output
Half: 50
```

### Exercise 6

The name `totl` is not declared, because the declaration says `total`. WasBas reports WB2001. The fix writes the name
as it was declared:

```basic title="Solution 6: the name as declared"
' The name must match the declaration exactly, apart from capital letters
Dim total As Integer
total = 5
Print total
```
```output
 5
```
