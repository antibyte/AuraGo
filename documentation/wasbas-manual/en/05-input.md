---
id: input
title: Asking the user
summary: Read text and numbers from the user with Input and LineInput, and convert text to numbers with Val and CInt.
---

Until now, every program has printed its own information. A useful program also asks the user for information. A
calculator needs the numbers to add, a greeting needs a name, and a game needs the player's choice. WasBas asks the
user with the statements `Input` and `LineInput`. Each of them waits until the user types a line of text and presses
Enter, and then it stores what was typed in a variable.

This chapter explains both statements and shows how the answer is stored. It also explains how to turn the text of an
answer into a number, which the program can calculate with. The answers of the examples are typed for you, as the
handbook runs them. Each answer appears in the Output block right after its question, the same way it appears on the
screen when you type it yourself.

## Asking with Input

The statement `Input` shows a question, waits for the answer and stores the answer in a variable. Here is its form:

```syntax
Input [*prompt* {; | ,}] *variable* [, *variable*] ...
```

The *prompt* is the question. It is a text in quotation marks, and it is optional. The character after the prompt
decides how the question looks. A semicolon adds a question mark and a space after the prompt. A comma prints the
prompt exactly as it is written. A program without a prompt shows only a question mark and a space. The *variable* is
the name of a variable that the answer goes into. You may name several variables, separated by commas. Section
"Several answers on one line" explains that case.

The first example asks for a name and greets the user with it:

```basic title="Asking for a name" stdin="Ada"
' Input shows the prompt, then waits for the answer
Dim person As String
Input "Name"; person
Print "Hello, " & person & "."
```
```output
Name? Ada
Hello, Ada.
```

The statement `Input "Name"; person` prints `Name`, adds the question mark and the space, and waits. The user types
`Ada` and presses Enter. The answer goes into `person`, and the next line uses it. The `Print` line joins the text
with the answer by means of `&`, which was explained in Chapter 4.

The variable `person` is a `String`, because a name is text. Declare a variable with the type that matches the
answer. Numbers need an `Integer`, a `Long` or a `Double`, and text needs a `String`.

### How the question looks

The character after the prompt decides how the question looks. Compare the next two programs. The first uses a
comma, and the second uses a semicolon:

```basic title="A prompt that ends with a comma" stdin="36"
' With a comma after the prompt, Input prints the prompt and no question mark
Dim age As Integer
Input "How old are you: ", age
Print "Next year you will be " & (age + 1)
```
```output
How old are you: 36
Next year you will be 37
```

The prompt `How old are you: ` is printed exactly as it is written, with its colon and its space. The answer `36`
follows directly after it on the same line. The `Print` uses parentheses around `age + 1`, so the addition is done
first, as Chapter 4 explained. Without the parentheses, `&` would join the text to `age` first, and `+ 1` would fail.

Without a prompt, `Input` shows a question mark and a space, and nothing else. The next program has no prompt:

```basic title="Input without a prompt" stdin="2.5"
' Without a prompt, Input shows a question mark and waits
Dim weight As Double
Input weight
Print "Double the weight is " & weight * 2
```
```output
? 2.5
Double the weight is 5
```

The variable `weight` is a `Double`, so the answer 2.5 is stored as a decimal number. Multiplying it by 2 gives 5, and
the `Print` writes it without a decimal point, because the number is whole.

> [!NOTE]
> A question mark or a prompt is printed on the screen, and the answer you type is printed after it. The Output block
> shows both, on one line, because the answer appears where the cursor waits. The text of the answer is not printed a
> second time by the program.

## Several answers on one line

A single `Input` statement can ask for several answers at once. Separate the variables with commas. The user then
types the answers on one line, separated by commas as well:

```basic title="Two numbers on one line" stdin="3, 4"
' One line can hold several answers, separated by commas
Dim width As Integer
Dim height As Integer
Input "Width and height"; width, height
Print "Area: " & width * height
```
```output
Width and height? 3, 4
Area: 12
```

The first answer, 3, goes into `width`, and the second answer, 4, goes into `height`. The `Print` multiplies the two
numbers and joins the result to the text, as the `&` operator does.

A text answer may contain commas too. Put the whole text in quotation marks, and the comma inside the quotation marks
belongs to the text. The next program asks for a name and an age on one line:

```basic title="Quoted text keeps its commas" stdin="\"Smith, John\", 36"
' Quotation marks keep the comma inside the name
Dim name As String
Dim age As Integer
Input "Name and age"; name, age
Print name & " is " & age
```
```output
Name and age? "Smith, John", 36
Smith, John is 36
```

The first field is the text `Smith, John`, which contains a comma. The quotation marks around it are not part of the
name. The second field is the number 36.

When the user types fewer answers than the program asks for, the missing answers are left empty. A missing number
becomes 0, and a missing text becomes the empty text. The next example shows what happens to the second number:

```basic title="A missing field counts as zero" stdin="7"
' The second number is missing from the line, so height becomes 0
Dim width As Integer
Dim height As Integer
Input "Width and height"; width, height
Print "Area: " & width * height
```
```output
Width and height? 7
Area: 0
```

The program does not ask again. It takes the answers that it has, and the missing number becomes 0. Chapter 22 explains
how to check the answers that the user types.

## Reading a whole line with LineInput

The statement `LineInput` reads the whole line that the user types, and it stores that line in a `String` variable.
It does not split the line at commas. Use `LineInput` for text answers that may contain commas, such as an address,
a sentence or a title. Its form is this:

```syntax
LineInput [*prompt* {; | ,}] *variable*
```

The prompt works as it does in `Input`, with one difference. `LineInput` prints the prompt exactly as it is written,
and it never adds a question mark. The next program reads a whole line:

```basic title="Reading a whole line" stdin="Ada Lovelace, 1815"
' LineInput keeps the whole line, commas and all
Dim answer As String
LineInput "Tell me about yourself: "; answer
Print "You wrote: [" & answer & "]"
```
```output
Tell me about yourself: Ada Lovelace, 1815
You wrote: [Ada Lovelace, 1815]
```

The prompt appears exactly as written, and the answer follows it. The whole line, including the comma and the year,
goes into `answer`. The square brackets in the second line show where the text begins and ends, so that you can see
any spaces at its ends.

> [!WARNING]
> The target of `LineInput` must be a `String`. A number cannot hold a line of text. Use `Input` when the answer is a
> number, and `LineInput` when the answer is text. The entry for [[WB2104]] shows the error that a number target
> causes. The example in section "Common mistakes" below shows it too.

The word `LineInput` has a second spelling. Two words, `Line Input`, mean the same statement, and the handbook writes
the one-word form in its examples. Chapter 3 described the rule for capital letters: WasBas does not care about them.

## Converting text to numbers

Often the user types a number, but the program receives the answer as text. A line that is read with `LineInput` is
always text, even when it looks like a number. To calculate with it, convert the text into a number. Two functions
do most of this work: `Val` and `CInt`.

The function `Val` reads a number from the start of a text. It reads as far as the number goes, and it stops at the
first character that does not belong to a number. A text that does not begin with a number gives the number 0. The
next program reads a text with `LineInput`, converts it with `Val`, and calculates with the result:

```basic title="Converting text with Val" stdin="12 apples"
' Val turns the text into a number; the text after the number is ignored
Dim reply As String
Dim count As Integer
LineInput "How many: "; reply
count = CInt(Val(reply))
Print "Twice that is " & count * 2
```
```output
How many: 12 apples
Twice that is 24
```

The text `12 apples` starts with the number 12, so `Val` gives 12. The words after the number are ignored. The
function `CInt` converts the decimal result of `Val` into an `Integer`. Multiplying it by 2 gives 24.

Val reads only as far as a number can go. The next program shows two cases:

```basic title="Val reads as far as it can"
' Val stops at the first character that cannot be part of a number
Print Val("12abc")
Print Val("3.5 kg")
```
```output
 12
 3.5
```

In the first case the letters `abc` end the number, and `Val` returns 12. In the second case the space after `3.5`
ends the number, and `Val` returns 3.5. `Val` accepts a decimal point and a sign, such as `-3.5`.

### Rounding with CInt

The function `CInt` converts a number into an `Integer`. A decimal number is rounded to the nearest whole number.
When the fraction is exactly one half, the result is the even whole number. The rule is the same as the rule that
applies when you store a decimal number in an `Integer`, which Chapter 4 showed:

```basic title="Rounding with CInt"
' CInt rounds to the nearest whole number; a half goes to the even number
Print CInt(2.5); CInt(3.5)
```
```output
 2 4
```

The number 2.5 is exactly between 2 and 3. The even number is 2, so `CInt(2.5)` is 2. The number 3.5 is between 3 and 4,
and the even number is 4. Use `CInt` whenever you want the conversion to be visible in your program, and not hidden
in an assignment.

### A complete conversion

The next program asks for a temperature in degrees Celsius, and it prints the same temperature in degrees Fahrenheit.
It asks with `Input`, because the answer is a number, and it calculates with the number that it receives:

```basic title="Temperature in Fahrenheit" stdin="100"
' Convert a temperature from Celsius to Fahrenheit
Dim celsius As Integer
Input "Celsius"; celsius
Print "Fahrenheit: " & (celsius * 9 / 5 + 32)
```
```output
Celsius? 100
Fahrenheit: 212
```

The formula multiplies the Celsius value by 9, divides it by 5 and adds 32. The division `/` gives a decimal number, as
Chapter 4 explained, so the result is a `Double`. The result is a whole number here, so it prints without a decimal
point.

## Common mistakes

Input in WasBas is strict about the types of its variables, and it is forgiving about the text the user types. The
following mistakes are the ones that readers meet most often.

### Text that is not a number

When the user types text that does not start with a number, and the variable is a number, `Input` does not report an
error. It stores 0 and continues. The next program shows the result:

```basic title="Text that is not a number" stdin="forty"
' The text is not a number, so Input stores 0 and does not ask again
Dim age As Integer
Input "Age"; age
Print "Age is " & age
```
```output
Age? forty
Age is 0
```

The program has no way to tell that the answer was wrong. Read a text with `LineInput`, check it, and convert it with
`Val` when you need to report the mistake to the user. Chapter 22 shows how to handle such answers.

### LineInput into a number

`LineInput` stores text, so its target must be a `String`. A number as the target is an error:

```basic error=WB2104 title="LineInput into a number"
Dim age As Integer
LineInput age
```

The error WB2104 says that the text cannot be assigned to an `Integer`. The fix is either to read the answer with
`Input`, or to read it with `LineInput` into a `String` and convert it with `Val`.

## Summary

- `Input` asks a question and stores the answer in one or more variables. The character after the prompt decides how
  the question looks: a semicolon adds a question mark, a comma prints the prompt as it is, and no prompt gives a
  question mark alone.
- Several answers can be typed on one line, separated by commas. A text in quotation marks keeps its commas. A missing
  answer becomes 0 or the empty text.
- `LineInput` reads a whole line into a `String`, with the prompt printed exactly as written.
- `Val` reads a number from the start of a text, and it returns 0 when the text does not begin with a number.
- `CInt` converts a number into an `Integer`, and it rounds a half to the even whole number.
- A number target that receives text from `Input` gets 0. A `String` target for a number gives the error WB2104 in
  `LineInput`.

## Exercises

1. Ask the user for a name with `Input`, and print the greeting `Welcome, ` followed by the name. Use `&`.
2. Ask for two numbers on one line, separated by a comma, and print their sum. Use `Input` with two variables.
3. Ask for a place with `LineInput`. The answer may contain a comma, such as `Paris, France`. Print the place with
   the text `Your place: ` in front of it.
4. Ask for a price and a quantity on one line, with the prompt `Price and quantity` followed by a semicolon. Store
   the price in a `Double` and the quantity in an `Integer`. Print the total of the two.
5. Ask for a weight with `LineInput`, such as `9 kg`. Convert the text with `Val`, and print half of the weight.
6. Ask for a number of apples with `Input`. Print the number of pairs, and the number of apples left over, using `\`
   and `Mod`.

## Solutions

### Exercise 1

```basic title="Solution 1: a welcome" stdin="Grace"
' Greet the user by the name that was typed
Dim name As String
Input "Name"; name
Print "Welcome, " & name
```
```output
Name? Grace
Welcome, Grace
```

### Exercise 2

```basic title="Solution 2: the sum of two numbers" stdin="19, 23"
' Two numbers on one line give the sum
Dim first As Integer
Dim second As Integer
Input "Two numbers"; first, second
Print "Sum: " & first + second
```
```output
Two numbers? 19, 23
Sum: 42
```

### Exercise 3

```basic title="Solution 3: a place with a comma" stdin="Paris, France"
' LineInput keeps the comma, because it reads the whole line
Dim place As String
LineInput "Place: "; place
Print "Your place: " & place
```
```output
Place: Paris, France
Your place: Paris, France
```

### Exercise 4

```basic title="Solution 4: a price and a quantity" stdin="2.5, 4"
' Two answers on one line; the prompt ends with a semicolon and gets a question mark
Dim price As Double
Dim quantity As Integer
Input "Price and quantity"; price, quantity
Print "Total: " & price * quantity
```
```output
Price and quantity? 2.5, 4
Total: 10
```

### Exercise 5

```basic title="Solution 5: half of a weight" stdin="9 kg"
' Val reads the 9 from the text, and the division gives half of it
Dim reply As String
LineInput "Weight: "; reply
Print "Half: " & Val(reply) / 2
```
```output
Weight: 9 kg
Half: 4.5
```

### Exercise 6

```basic title="Solution 6: pairs and apples" stdin="13"
' \ counts the whole pairs, and Mod gives the apple that is left over
Dim apples As Integer
Input "Apples"; apples
Print "Pairs: " & apples \ 2
Print "Left over: " & apples Mod 2
```
```output
Apples? 13
Pairs: 6
Left over: 1
```
