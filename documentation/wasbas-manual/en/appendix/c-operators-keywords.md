---
id: operators-keywords
title: Operators and keywords
summary: The precedence table with associativity, the literal forms, the 80 reserved words, the contextual words, and the words this version does not support.
---

This appendix collects the grammar that the other chapters use one piece at a time. The first part gives the order in
which the operators of an expression run, and the literal forms of numbers. The second part lists every keyword, the
words that only have a meaning in one place, and the words that this version of WasBas reads but does not support.
The operators themselves are described in [[operators]], and the types of their values in [[types]].

## Operator precedence

When an expression has more than one operator, the operator with the higher level runs first. Operators on the same
level run from left to right, since all binary operators are left-associative. Parentheses change the order, and they
are the clearest way to show it.

| Level | Operators | Kind |
| --- | --- | --- |
| 14 | `^` | binary |
| 13 | `-`, `+` | unary |
| 12 | `*`, `/` | binary |
| 11 | `\` | binary |
| 10 | `Mod` | binary |
| 9 | `+`, `-` | binary |
| 8 | `&`, `<<`, `>>` | binary |
| 7 | `=`, `<>`, `<`, `<=`, `>`, `>=`, `Is`, `IsNot` | binary |
| 6 | `Not` | unary |
| 5 | `And`, `AndAlso` | binary |
| 4 | `Or`, `OrElse` | binary |
| 3 | `Xor` | binary |
| 2 | `Eqv` | binary |
| 1 | `Imp` | binary |

Three rows behave in a way that is easy to miss:

- The unary minus binds less tightly than `^`, so `-2 ^ 2` is `-(2 ^ 2)`, which is -4.
- The operand of `Not` is read at the level of the comparisons, so `Not 1 = 2` is `Not (1 = 2)`.
- `^` is left-associative, so `2 ^ 3 ^ 2` is `(2 ^ 3) ^ 2`, which is 64. Many texts on mathematics read it the other way,
  so add parentheses when you mean `2 ^ (3 ^ 2)`.

The `&` operator has a lower level than `+` and `*`, so `"x" & 2 * 3` joins `"x"` with the product 6.

```basic
Print 2 + 3 * 4
Print -2 ^ 2
Print 2 ^ 3 ^ 2
Print Not 1 = 2
Print "x" & 2 * 3
```
```output
 14
-4
 64
True
x6
```

The compound assignments are `+=`, `-=`, `*=`, `/=`, `\=`, `^=` and `&=`. Each one is the same as the assignment of the
operator's result to the variable. There is no `Mod=`, so write `x = x Mod 3` for that case.

```basic
Dim x As Integer = 10
x += 5
x \= 4
Print x
```
```output
 3
```

## Literals

A literal is a number or a text written directly in the program. The following forms are accepted.

| Form | Example | Value |
| --- | --- | --- |
| Whole number | `42`, `5000000000` | `Integer` if it fits in 32 bits, otherwise `Long` |
| Digit separator | `1_000_000` | An underscore may stand between two digits only |
| Hexadecimal | `&HFF` | 255, with `&H` before the digits |
| Octal | `&O17` | 15, with `&O` before the digits |
| Binary | `&B1010` | 10, with `&B` before the digits |
| Suffix `%` | `7%` | `Integer` |
| Suffix `&` | `7&` | `Long` |
| Suffix `!` | `3.5!` | `Single` |
| Suffix `#` | `7#` | `Double` |
| Exponent | `1E+16`, `1e-6` | `Double`, unless a suffix says otherwise |
| Text | `"Hello"` | `String`. Two quotation marks inside the text stand for one. |

The digits of a hexadecimal, octal or binary literal are read as unsigned bits. So `&HFFFFFFFF` is the `Long` value
4294967295, and not -1.

```basic
Print 1_000_000
Print &HFF
Print &O17
Print &B1010
Print 3.5!
Print 7#
```
```output
 1000000
 255
 15
 10
 3.5
 7
```

## Keywords

A keyword is a word that has a meaning in the language. Keywords are reserved, so a variable, a procedure, a class or a
field cannot have the name of a keyword. Keywords are not case-sensitive: `dim`, `DIM` and `Dim` are the same word, and
the IDE writes each keyword in the spelling of the table below. The table lists all 80 keywords. A keyword that the
language does not support is marked, and its entry in [[compile-errors]] or in [[differences]] explains it.

| Keyword | Used for |
| --- | --- |
| [[And]] | The logical and, or the bitwise and of integers, as a binary operator |
| [[AndAlso]] | The logical and that does not evaluate its right operand when the left one is False |
| [[As]] | Giving a variable, parameter or result a type |
| [[ByRef]] | A parameter that receives the variable itself |
| [[ByVal]] | A parameter that receives a copy of the value |
| [[Call]] | Calling a `Sub` with the statement form |
| [[Case]] | A branch of a `Select Case` statement |
| [[Catch]] | The clause of a `Try` block that receives a runtime error or an exception |
| [[Class]] | Declaring a class |
| [[Const]] | Declaring a named constant |
| [[Continue]] | Going on with the next step of a `For`, `Do` or `While` loop |
| [[CType]] | Converting a value to a type |
| [[Data]] | Listing the values that `Read` takes in order |
| [[Dim]] | Declaring a variable, an array or an object |
| [[DirectCast]] | Converting an object to a class that it already is |
| [[Do]] | A `Do` loop |
| [[Else]] | The branch of an `If` or `Select` statement when no other applies |
| [[ElseIf]] | A further condition of an `If` block |
| [[End]] | Ending a block, as `End If`, `End Sub`, `End Function`, and the statement that stops the program |
| [[Enum]] | Declaring a set of named integer values |
| [[Eqv]] | The logical or bitwise equivalence, as a binary operator |
| [[Erase]] | Clearing an array |
| [[Exit]] | Leaving a `For`, `Do`, `While`, `Sub` or `Function` block |
| [[False]] | The Boolean value False |
| [[Finally]] | The clause of a `Try` block that always runs |
| [[For]] | A counted loop, or a `For Each` loop over the items of a collection |
| [[Function]] | Declaring a procedure that returns a value |
| [[GoSub]] | A subroutine with a return, in QB mode only |
| [[GoTo]] | A jump to a label |
| [[If]] | A conditional statement or block |
| [[Imp]] | The logical implication, as a binary operator |
| [[Implements]] | Stating that a class provides the members of an interface |
| [[Import]] | Importing a module |
| [[Inherits]] | Stating the base class of a class |
| [[Input]] | Reading values that the user types |
| [[Interface]] | Declaring a set of members that a class must provide |
| [[Is]] | Comparing object references, as a binary operator |
| [[IsNot]] | Comparing object references for inequality, as a binary operator |
| [[Let]] | An assignment with the optional keyword `Let` |
| [[Line]] | Drawing a line on the screen, and the first word of `Line Input` |
| [[LineInput]] | Reading a whole line of text into a string |
| [[Loop]] | The end of a `Do` loop |
| [[Me]] | The object in which the current member runs |
| [[Mod]] | The remainder of an integer division, as a binary operator |
| [[MyBase]] | The base class of the current class, used to call its members |
| [[New]] | Creating an object, or giving a constructor |
| [[Next]] | The end of a `For` loop |
| [[Not]] | The logical not, as a unary operator |
| [[Nothing]] | The value of a variable that holds no object |
| [[On]] | The `On ... GoTo`, `On ... GoSub` and `On Error` branches, in QB mode only |
| [[Operator]] | Declaring an operator for a class |
| [[Option]] | Setting a compile option such as `Option Explicit` |
| [[Optional]] | A parameter that may be left out of a call |
| [[Or]] | The logical or, or the bitwise or of integers, as a binary operator |
| [[OrElse]] | The logical or that does not evaluate its right operand when the left one is True |
| [[Preserve]] | Keeping the values of an array when `ReDim` changes its size |
| [[Print]] | Writing values to the screen |
| [[Property]] | Declaring a property of a class |
| [[Read]] | Reading the next value from the `Data` statements |
| [[ReDim]] | Changing the size of an array |
| [[Restore]] | Moving the `Read` position back to the start of the `Data` statements, or to a label |
| [[Return]] | Ending a `Sub` or `Function`, and giving its result |
| [[Select]] | A `Select Case` statement |
| [[Shared]] | A member that belongs to the class, not to an object |
| [[Static]] | A local variable that keeps its value between calls |
| [[Step]] | The increase of a `For` loop, and the step of a `Line` drawing |
| [[Stop]] | Ending the program normally |
| [[Sub]] | Declaring a procedure that returns no value |
| [[Then]] | The word that begins the statement block of an `If` |
| [[Throw]] | Raising an exception |
| [[To]] | The end value of a `For` loop, and the upper bound of an array dimension |
| [[True]] | The Boolean value True |
| [[Try]] | A block that catches errors and exceptions |
| [[TryCast]] | Converting an object to a class, giving Nothing when it is not that class |
| [[Type]] | Declaring a record with named fields |
| [[TypeOf]] | Testing the class of an object |
| [[Until]] | The condition at the end of a `Loop Until` |
| [[Wend]] | The end of a `While` loop |
| [[While]] | A `While` loop, or the condition of a `Do` loop |
| [[Xor]] | The logical exclusive or, or the bitwise one of integers, as a binary operator |

## Contextual words

Some words are not keywords, so they can be used as names. They have a meaning only in one place:

| Word | Meaning | Where |
| --- | --- | --- |
| `Each` | The word after `For` in a `For Each` loop | `For Each item In items` |
| `Of` | Gives the type arguments of a generic class or procedure | `List(Of Integer)` |
| `Get`, `Set` | The accessors of a property | Inside a `Property` block |
| `Public`, `Private`, `Protected` | Access to a member or a class | Before a declaration in a class |
| `Overridable`, `Overrides`, `MustOverride` | Whether a member can be replaced in a derived class, and the replacement | Before a member |
| `ReadOnly`, `Default` | A property with only a `Get`, and the default member of a class | Before a property or a member |
| `MustInherit`, `NotInheritable` | Whether a class can be a base class | Before `Class` |
| `With` | Binds a receiver for member access | `With obj … End With` or `New Box With {.Value = 3}` |

Outside the places in the table, these words are ordinary names. The words `Friend`, `Shadows`, `Overloads`, `WriteOnly`
and `NotOverridable` are not supported, and they are listed in the next section.

## Words not supported in this version

WasBas reads the following words so that the program shows a clear message, and then it does not run that part of the
program. Each one gives the compile error WB4001, `is not supported in this version of WasBas`, with the name of the
feature. The words are not keywords, so a variable of the same name is allowed except where a statement starts with the
word.

| Word | Feature |
| --- | --- |
| `WithEvents` | Automatic event binding |
| `Handles` | `Handles` |
| `Structure` | `Structure` |
| `Module` | `Module` |
| `Namespace` | `Namespace` |
| `Using` | `Using` |
| `SyncLock` | `SyncLock` |
| `Friend` | `Friend` |
| `Shadows` | `Shadows` |
| `Overloads` | `Overloads` |
| `WriteOnly` | `WriteOnly` |
| `NotOverridable` | `NotOverridable` |

The keywords [[GoSub]] and [[On]] work only in QB mode, which the metacommand `'$DIALECT: QB` selects. In a file of the
default dialect, each of them is WB4004. [[differences]] describes the features that differ from QBasic and Visual
Basic, and what to write in
their place.

## Names

A name starts with a letter, and then it may contain letters, digits and the underscore. A name of a variable may end
with a type suffix, as chapter [[types]] describes. Names are not case-sensitive, so `Total`, `total` and `TOTAL` are
the same name. A name may not be a keyword from the table above.

```basic
Dim total As Integer = 3
Dim Total2 As Integer = total + 1
Print total2
```
```output
 4
```
