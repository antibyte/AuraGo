---
id: data
title: Reading DATA
summary: Store values inside a program with Data, read them in order with Read, and move the read position with Restore.
---

Some values never change while a program runs: the names of the months, the levels of a game, the starting scores of
the players. You can put such values in the program text itself with the `Data` statement. The program then reads them
with `Read`, one after another, into variables. This chapter describes both statements and `Restore`, which moves the
read position back to the start or to a label.

## Storing values with Data

A `Data` statement lists values, separated by commas. It stands among the other statements, and it does nothing when the
program runs. Its values are collected before the program starts, in the order in which the `Data` statements appear
in the program text:

```syntax
Data *item* [, *item*] ...
```

Each item is either a number or a string. A *number* is a number literal, with an optional `+` or `-` in front. A
*string* is text in double quotes. The string may contain commas, because the quotes mark where it begins and ends.
Any other item is an error, WB1010, and a sign in front of a string is also an error.

The next program reads three values from the `Data` statement at its end. The statement can stand after the code that
reads it, because the values are collected before the program starts:

```basic title="Reading three values"
' Read takes the DATA items in order, one per variable
Dim name As String
Dim age As Integer
Dim height As Double
Read name, age, height
Print name & " is " & age & " years old and " & height & " m tall"
Data "Ada", 36, 1.68
```
```output
Ada is 36 years old and 1.68 m tall
```

Each `Read` takes the next items in order, so the first `Read` gets `"Ada"`, `36` and `1.68`.

## Reading the items

[[Read]] takes a list of variables, and it fills them from the items in the order of the `Data` statements. A variable
can be an ordinary variable, an array element or a field of a type. Every `Read` continues where the last one stopped,
and so the program can read one value at a time in a loop:

```syntax
Read *variable* [, *variable*] ...
```

The first item is the count, and the rest are the values that the count describes. The loop reads the count first and
then reads that many values:

```basic title="A count followed by its values"
' The first DATA item tells the program how many values follow
Dim count As Integer
Dim value As Double
Dim total As Double
Dim i As Integer
Read count
For i = 1 To count
    Read value
    total += value
Next
Print "count " & count & ", total " & total & ", average " & total / count
Data 4
Data 0.5, 1.25, 2, 4.25
```
```output
count 4, total 8, average 2
```

The `Data` statements can be split as the program needs. Here the count is in one statement and the values in another,
and the program reads them as one list.

### Numbers and text

A numeric item can go into a numeric variable, and it can also go into a `String` variable. Reading a number into a
`String` gives its text exactly as it is written in the `Data` statement, with the sign, the zeros and the exponent
letter. That is different from reading it into a `Double`, which gives the number:

```basic title="Numbers as text"
' A String variable receives a number exactly as it is written in DATA
Dim text As String
Dim number As Double
Dim i As Integer
For i = 1 To 4
    Read text
    Print "[" & text & "]"
Next
Restore
Read number
Print "as a number: " & number
Data 1.50, -007, +25, 2.5e1
```
```output
[1.50]
[-007]
[+25]
[2.5e1]
as a number: 1.5
```

The `Restore` in the middle of the program puts the read position back to the first item, so the last `Read` gets
`1.50` again and stores it as the number 1.5. [[Restore]] is described in its own section below.

A string item must be read into a `String` variable or the program stops. Reading a text item into a numeric variable
gives runtime error 13, and the common mistake section shows that case.

### Whole numbers and Booleans

A number item can go into an `Integer` or `Long` variable too. The value is rounded to the nearest whole number, and a
half goes to the even neighbor, as [[CInt]] does. A value that does not fit the variable stops the program with error
6. A `Read` target must be a numeric variable or a `String`. A `Boolean` target is not accepted, and the compiler
reports it, as the common mistakes section shows.

```basic title="Numbers that become whole numbers"
' An Integer takes a DATA number rounded to the nearest whole number
Dim a As Integer
Dim b As Integer
Dim c As Integer
Dim d As Integer
Read a, b, c, d
Print "Integers: " & a & " " & b & " " & c & " " & d
Data 2.5, 3.5, -0.4, 0
```
```output
Integers: 2 4 0 0
```

The value 2.5 becomes 2 and 3.5 becomes 4, because the halves go to the even neighbor. The value -0.4 rounds to 0.

### Text with commas and quotes

A quoted text item keeps everything between its quotes, including commas and spaces. The comma between two items is
only a separator when it stands outside the quotes:

```basic title="Text items with commas"
' Quoted text may contain commas; numbers are not quoted
Dim n As Integer
Dim s As String
Dim d As Double
Dim t As String
Read n, d, s
Print n; d; " "; s
Read n, t
Print n; " "; t
Data 10, 2.5, "ten"
Data -3, "minus, three"
```
```output
 10 2.5 ten
-3 minus, three
```

The `Data` statements of this program add up to five items: 10, 2.5, `ten`, -3 and `minus, three`. The first `Read`
takes the first three of them, and the second `Read` takes the last two.

## Restore

[[Restore]] moves the read position. Without a label, it moves to the first item of the program. With a label, it moves to
the first item in the `Data` statements that follow the label:

```syntax
Restore [*label*]
```

A label is a name followed by a colon on a line of its own. The next program shows both forms, and it places the
labels in front of the `Data` statements that they select:

```basic title="Moving the read position with Restore"
' Restore without a label goes to the first item; with a label, to the first item after the label
Dim n As Integer
Dim i As Integer
Restore Second
Read n
Print "after Restore Second: " & n
Restore
Read n
Print "after Restore: " & n
Restore Second
For i = 1 To 3
    Read n
    Print n;
Next
Print
First:
Data 1, 2
Second:
Data 30, 40
Data 50
```
```output
after Restore Second: 30
after Restore: 1
 30 40 50
```

The first [[Restore]] names `Second`, so the first `Read` gets 30. The second [[Restore]] has no label, and the next `Read`
starts again at the first item, 1. The third [[Restore]] names `Second` again, and the loop reads 30, 40 and 50.

A label can come before or after the [[Restore]] that uses it. The label must exist, however, and a [[Restore]] to a
label that is not defined is an error, WB2007.

If no `Data` statement follows the label, the next `Read` finds no item and stops the program with error 4. So a label
at the end of the program is a way to make a program run out of data on purpose.

## DATA inside procedures

`Read` and `Restore` work inside a procedure too. The DATA items are one list for the whole program, so a `Function`
reads the same items that the main program would read. Each call takes the next item:

```basic title="DATA works from a procedure"
' A Function reads one DATA item per call, and Restore starts again from the top
Function NextWord() As String
    Dim w As String
    Read w
    Return w
End Function
Print NextWord(); " "; NextWord()
Restore
Print NextWord()
Data "alpha", "beta"
```
```output
alpha beta
alpha
```

The first line calls the function twice, and each call reads one item. The `Restore` moves back to the start, so the
next call reads `alpha` again.

## Common mistakes

Three mistakes cause most trouble with DATA: text without quotes, a text item read as a number, and reading more
values than exist. The first one is a compile error. Text in a `Data` statement must be in quotes:

```basic error=WB1010 title="Unquoted text in DATA"
' Mistake: text in a Data statement needs quotes
Dim word As String
Read word
Data hello
```

A `Restore` to a label that is not in the program is also a compile error. The compiler reports it with WB2007:

```basic error=WB2007 title="A label that does not exist"
' Mistake: Restore names a label that the program does not define
Restore Missing
Data 1
```

The next mistake compiles, and it fails when the program runs. The variable `word` takes the first text item, and then the
program reads the second text item into a number:

```basic runtime-error=13 title="A word where a number belongs"
' Mistake: the second DATA item is text, but the variable is a number
Dim n As Integer
Dim word As String
Read word
Print "word: " & word
Read n
Data "first", "second"
```
```output
word: first
```

The program stops at the `Read n` line with error 13, "Type mismatch". Read the text into a `String` variable, or
change the `Data` item to a number.

A `Read` into a `Boolean` variable is also a compile error. The compiler accepts only numeric and `String` targets, so
the program does not run:

```basic error=WB2101 title="Read into a Boolean"
' Mistake: Read accepts numeric and String variables only, not Boolean
Dim done As Boolean
Read done
Data 1
```

Read the number into an `Integer` and compare it with 0 when you need the flag.

The third mistake is reading past the end of the data. The loop below reads three values, but the `Data` statement
holds only two:

```basic runtime-error=4 title="Running out of DATA"
' Mistake: the program reads one value more than DATA holds
Dim i As Integer
Dim n As Integer
For i = 1 To 3
    Read n
    Print "read " & n
Next
Data 1, 2
```
```output
read 1
read 2
```

The third `Read` finds no item and stops the program with runtime error 4, "Out of DATA". The loop must count no
more values than the `Data` statements hold, or the program must test for the end before it reads.

## Summary

- A `Data` statement lists number and string items. It does nothing when the program runs, and its items are collected in
  the order of the program text.
- Numbers may have a sign. Text must be in double quotes. Any other item is error WB1010.
- [[Read]] takes the next items in order. A number read into a `String` gives its text as written.
- A number read into an `Integer` or `Long` is rounded to the nearest whole number, and a value out of range is error 6.
  A `Read` target must be numeric or a `String`. A `Boolean` target is WB2101.
- A text item read into a numeric variable is error 13. Reading past the last item is error 4.
- [[Restore]] without a label moves to the first item. With a label, it moves to the first item after the label.
  A label that does not exist is error WB2007.

## Exercises

1. Store five names in a `Data` statement, and read them in a loop. Print each name with its number, as `1. Ann`.
2. Store three prices, 2.5, 4 and 1.25, in a `Data` statement. Read them, add them up and print `total: 7.75`.
3. Read the same three prices twice, with a [[Restore]] in between, and compare the two totals. Print
   `sums match: True`.
4. Store three pairs of a name and a score in a `Data` statement. Read the pairs in a loop, and print the name of the
   player with the highest score.
5. Store the words of a short sentence in a `Data` statement, and print them joined by spaces. Use a count item in front
   of the words, as the program in the section on reading does.

## Solutions

### Exercise 1

The loop reads one name per pass and prints it with its number:

```basic title="Solution 1: numbered names"
' Five names, read one per pass and printed with their numbers
Dim name As String
Dim i As Integer
For i = 1 To 5
    Read name
    Print i & ". " & name
Next
Data "Ann", "Ben", "Cy", "Dana", "Eli"
```
```output
1. Ann
2. Ben
3. Cy
4. Dana
5. Eli
```

### Exercise 2

The prices are read into a `Double` variable, so the total is a `Double` too:

```basic title="Solution 2: total of the prices"
' Three prices read from DATA and added up
Dim price As Double
Dim total As Double
Dim i As Integer
For i = 1 To 3
    Read price
    total += price
Next
Print "total: " & total
Data 2.5, 4, 1.25
```
```output
total: 7.75
```

### Exercise 3

The first loop reads the prices and adds them. The [[Restore]] moves back to the start, and the second loop adds them
again:

```basic title="Solution 3: reading twice"
' Read the same prices twice; Restore starts the second pass at the first price
Dim price As Double
Dim first As Double
Dim second As Double
Dim i As Integer
For i = 1 To 3
    Read price
    first += price
Next
Restore
For i = 1 To 3
    Read price
    second += price
Next
Print "sums match: " & (first = second)
Data 2.5, 4, 1.25
```
```output
sums match: True
```

### Exercise 4

Each pass reads a name and a score. The program keeps the name of the best score so far:

```basic title="Solution 4: the best player"
' Pairs of name and score; print the name with the highest score
Dim name As String
Dim score As Integer
Dim bestName As String
Dim bestScore As Integer
Dim i As Integer
For i = 1 To 3
    Read name, score
    If score > bestScore Then
        bestScore = score
        bestName = name
    End If
Next
Print "best: " & bestName & " with " & bestScore
Data "Ann", 40, "Ben", 75, "Cy", 60
```
```output
best: Ben with 75
```

### Exercise 5

The first item is the count of words. The loop reads the count, then reads that many words and joins them with a space
in front of every word after the first:

```basic title="Solution 5: a sentence from DATA"
' A count followed by the words of a sentence
Dim count As Integer
Dim word As String
Dim sentence As String
Dim i As Integer
Read count
For i = 1 To count
    Read word
    If i = 1 Then
        sentence = word
    Else
        sentence = sentence & " " & word
    End If
Next
Print sentence
Data 5, "the", "data", "is", "read", "in", "order"
```
```output
the data is read in
```
