---
id: generics
title: Generics
summary: Write a class or procedure once for many types with (Of T), and learn how WasBas infers type arguments and reports generic errors.
---

Many jobs are the same for every type: finding the larger of two values, keeping a box for one value, remembering a pair of values. A *generic* class or procedure states the job once and leaves the type open. The open type is a *type parameter*, a name such as `T` that you write after the name of the class or procedure, in `(Of T)`. When the code uses the generic, the compiler gives `T` a real type, such as `Integer` or `String`, and builds an ordinary version of the class or procedure for that type.

This chapter shows generic procedures and generic classes, the rules that decide which type a type parameter gets, and the errors that generics report. The prelude collections of chapter [[collections]] are generic classes too. Chapter [[classes]] describes the class syntax that this chapter builds on, and chapter [[procedures]] describes the `Sub` and `Function` syntax.

## Why generics

Without generics, a procedure works for one type only. These two functions differ in their types and in nothing else:

```basic title="Two procedures for two types"
Function LargerInt(a As Integer, b As Integer) As Integer
    If a > b Then Return a
    Return b
End Function

Function LargerText(a As String, b As String) As String
    If a > b Then Return a
    Return b
End Function

Print "int: " & LargerInt(3, 9)
Print "text: " & LargerText("pear", "apple")
```
```output
int: 9
text: pear
```

A third type would need a third copy of the same comparison. A generic procedure removes the copies.

## Generic procedures

A generic procedure lists its type parameters after its name. The `Function` form and the `Sub` form look like this:

```syntax
Function *name*(Of *T*, ...)([*parameter*, ...]) As *type*
    *statements*
End Function

Sub *name*(Of *T*, ...)([*parameter*, ...])
    *statements*
End Sub
```

Inside the procedure, a type parameter works like a type. You can declare variables of type `T`, pass `T` values to other procedures and return a `T`. The next program has one `Larger` for every type it is used with:

```basic title="One generic function for every type"
Function Larger(Of T)(a As T, b As T) As T
    If a > b Then Return a
    Return b
End Function

Print "int: " & Larger(3, 9)
Print "text: " & Larger("pear", "apple")
Print "double: " & Larger(2.5, 1)
```
```output
int: 9
text: pear
double: 2.5
```

No call writes `Of` in this program. The compiler reads the arguments and decides the type itself. Both `3` and `9` are `Integer`, so `T` is `Integer` in the first call. The last call mixes a `Double` with an `Integer`. Both are numbers, so `T` becomes the wider of the two, `Double`, and the result is a `Double`. Section [[generics--how-the-compiler-infers-type-arguments|How the compiler infers type arguments]] lists every rule.

> [!QBASIC]
> Use `As` after a type parameter to specify a constraint, such as `Of T As Class`.

### Giving the type argument explicitly

When the arguments do not tell the compiler the type you want, write the type argument yourself. The `Of` list goes between the name and the argument list:

```basic title="A type argument written with Of"
Function Larger(Of T)(a As T, b As T) As T
    If a > b Then Return a
    Return b
End Function

Print "as Double: " & Larger(Of Double)(3, 5)
```
```output
as Double: 5
```

Both arguments are converted to `Double` before the comparison, so the result is the `Double` 5. A `Double` that holds a whole number prints without a fraction, as in `5`.

### A generic Sub with ByRef parameters

A generic `Sub` works the same way. The next program swaps two variables of any type. The `ByRef` parameters let the `Sub` change the variables that the caller passed:

```basic title="A generic Sub with ByRef parameters"
Sub Swap(Of T)(ByRef a As T, ByRef b As T)
    Dim saved As T = a
    a = b
    b = saved
End Sub

Dim first As String = "red"
Dim second As String = "blue"
Swap first, second
Print "first is " & first & ", second is " & second
Dim x As Integer = 1
Dim y As Integer = 2
Swap x, y
Print "x is " & x & ", y is " & y
```
```output
first is blue, second is red
x is 2, y is 1
```

`Swap first, second` calls the `Sub` in the statement form, without parentheses, as any `Sub` is called. The local variable `saved` has type `T`, so it holds a `String` in the first call and an `Integer` in the second. The compiler makes one version of `Swap` for `String` and one for `Integer`.

## How the compiler infers type arguments

When a call leaves out `(Of ...)`, the compiler looks at each parameter of the generic procedure. A parameter can give the type of one type parameter, and only in the forms of this table:

| Parameter declaration | Gives `T` from the argument |
|---|---|
| `a As T` | yes, the type of the argument |
| `xs() As T` or `xs As T()` | yes, the element type of a one-dimensional array argument |
| `b As Box(Of T)` | no, the call must write `Of` |
| `f As Function(T) As Boolean` | no, the call must write `Of` |

Once the arguments give their candidates, the compiler decides the type with two rules:

- When every candidate is a number, `T` is the widest of the number types. `Larger(2.5, 1)` gives `T` the type `Double`.
- Otherwise every candidate must have the same type. Candidates of different types, such as `Integer` and `String`, leave `T` undecided, and the compiler reports [[WB2220]].

Two kinds of argument give no candidate at all. An argument that is `Nothing` gives none, and so does a lambda, because a lambda takes its parameter types from the procedure. A type parameter that no argument gives must be written with `Of`.

The next program shows an array parameter, which the compiler reads, and an explicit type argument for an array literal:

```basic title="Inference from arrays and an explicit type argument"
Function FirstOf(Of T)(xs() As T) As T
    Return xs(LBound(xs))
End Function

Dim words() As String = {"x", "y", "x"}
Dim nums() As Integer = {4, 8}
Print "first word: " & FirstOf(words)
Print "first number: " & FirstOf(nums)
Print "explicit: " & FirstOf(Of Double)({0.5, 1.5})
```
```output
first word: x
first number: 4
explicit: 0.5
```

`FirstOf(words)` finds `T` in the element type of `words`, which is `String`. The call `FirstOf(Of Double)({0.5, 1.5})` gives the type itself, and the array literal takes its element type from the parameter.

## Generic classes

A class can have type parameters as well. `Class Box(Of T)` declares a box that holds one value of type `T`. To create a box, give the type argument after the class name in the `New` expression:

```syntax
Class *name*(Of *T*, ...)
    *members*
End Class

New *name*(Of *type*, ...)([*arguments*])
```

The next program uses one class for two types. The property `Content` and the method `Describe` work on the type that the box was created with:

```basic title="A generic class with one type parameter"
Class Box(Of T)
    Private held As T
    Sub New(v As T)
        held = v
    End Sub
    Public Property Content As T
        Get
            Return held
        End Get
        Set(value As T)
            held = value
        End Set
    End Property
    Function Describe() As String
        Return "[" & held & "]"
    End Function
End Class

Dim number As Box(Of Integer) = New Box(Of Integer)(7)
Dim text As New Box(Of String)("seven")
number.Content = number.Content * 6
text.Content &= "!"
Print number.Describe() & " " & text.Describe()
```
```output
[42] [seven!]
```

`number` holds a `Box(Of Integer)` and `text` holds a `Box(Of String)`. Each list of type arguments gives a class of its own. The two classes are different types, so you cannot assign a `Box(Of String)` object to a variable declared as `Box(Of Integer)`.

Each class built from a generic class has its own copy of every `Shared` member too. The next program counts the boxes of each type separately:

```basic title="Shared fields belong to each type argument"
Class Tag(Of T)
    Public Shared Made As Integer
    Public Value As T
    Sub New(v As T)
        Value = v
        Made += 1
    End Sub
End Class

Dim a As New Tag(Of Integer)(1)
Dim b As New Tag(Of Integer)(2)
Dim c As New Tag(Of String)("c")
Print "integer " & a.Made & ", string " & c.Made
```
```output
integer 2, string 1
```

`Tag(Of Integer)` was created twice, so its `Made` is 2. `Tag(Of String)` was created once, so its `Made` is 1.

### Two type parameters

A class may take several type parameters, separated by commas. Its methods can create instances of the same class with other arguments. The next program swaps the two parts of a pair:

```basic title="Two type parameters and a Flip method"
Class Pair(Of A, B)
    Public First As A
    Public Second As B
    Sub New(x As A, y As B)
        First = x
        Second = y
    End Sub
    Function Flip() As Pair(Of B, A)
        Return New Pair(Of B, A)(Second, First)
    End Function
    Function Text() As String
        Return "(" & First & ", " & Second & ")"
    End Function
End Class

Dim p As New Pair(Of Integer, String)(1, "one")
Dim f As Pair(Of String, Integer) = p.Flip()
Print p.Text() & " " & f.Text()
```
```output
(1, one) (one, 1)
```

`Flip` returns a `Pair(Of B, A)`. Inside `Pair(Of Integer, String)`, the type `B` is `String` and `A` is `Integer`, so `Flip` creates a `Pair(Of String, Integer)`.

A generic class may also refer to itself. A linked list node declares `Public Rest As Chain(Of T)` and uses that field for the next node. A type argument may be any type, including another generic instance, as in `Chain(Of Chain(Of String))`. The chain of instances that one class creates from another has a limit of 16 levels, which section [[generics--checking-generic-code|Checking generic code]] describes.

## Checking generic code

The compiler does not check a generic class or procedure as a whole. It checks the body once for each list of type arguments that a program uses. This has two consequences.

First, an operation in the body works only if the type supports it. `a > b` works for `Integer`, `Double` and `String`, so `Larger` works for all three. An operator that a type does not have, such as `\` for a `String`, is an error for that type, and only for that type.

Second, a generic that no program uses is not checked. A mistake in an unused generic is not reported, so test each generic with the types that you use.

When the body fails for a type, the compiler reports the error as [[WB2301]] at the place where the generic was used. The message names the instance, such as `Half(Of String)`, and gives the original message. Section [[generics--common-mistakes|Common mistakes]] shows an example.

A runtime error inside a generic instance stops the program like any other runtime error, and the report gives the line of the statement in the generic class. The next program fails in the `Store` method of a `Grid` of strings:

```basic runtime-error=9 title="A runtime error inside a generic class"
Class Grid(Of T)
    Private cells(3) As T
    Sub Store(i As Integer, v As T)
        cells(i) = v
    End Sub
End Class

Dim names As New Grid(Of String)
names.Store(1, "one")
Print "stored one"
names.Store(4, "four")
Print "never"
```
```output
stored one
```

The array `cells` holds the indexes 0 to 3, so the store at index 4 raises runtime error 9. The statement `Print "never"` does not run.

## What generics do not have

WasBas has a deliberately small set of generic features. Each of the following is a compile error, and the table in the next section gives the code:

- **Constraint forms.** Use `As Class`, `As Structure` or a named type constraint after a type parameter. The compiler checks it when specializing the declaration.
- **Generic declarations.** Classes, interfaces, procedures and methods can take type parameters. A `Type` value cannot.
- **No generic function without its arguments.** Naming a generic procedure with `Of` and no argument list is [[WB4001]], "Generic call without an argument list".
- **No Shared initializers in a generic class.** A `Shared` member of a generic class may not have an initial value, because no program statement creates the instances that could run it. The compiler reports [[WB4001]].
- **No variance.** A `Box(Of Integer)` is never a `Box(Of Object)`, and no conversion connects two instances.

> [!WARNING]
> Generic code that compiles for one type can still fail for another. Test every generic class and procedure with each type that your program passes to it, because the compiler checks only the types that are used.

## Generic diagnostics

The compiler reports the following codes for generic code. The appendix [[compile-errors]] gives the full entry for each code.

| Code | Reported when |
|---|---|
| [[WB1010]] | a constraint, `As`, follows a type parameter |
| [[WB1012]] | `(Of ...)` follows the name of an `Interface` or a `Type` |
| [[WB1031]] | a method of a class declares type parameters |
| [[WB2219]] | a generic class is used without type arguments, or with the wrong number of them |
| [[WB2220]] | a type parameter cannot be inferred from the arguments |
| [[WB2301]] | the body of an instance has an error |
| [[WB4001]] | a generic method call, a generic procedure without arguments, or a Shared initializer in a generic class |
| [[WB5009]] | generic instances are nested deeper than 16 levels |

## Common mistakes

### A type argument that cannot be inferred

The procedure `Describe` takes a `Box(Of T)`. That parameter gives no candidate, so the call `Describe(tag)` leaves `T` open. The compiler reports [[WB2220]] and asks for `(Of ...)`:

```basic error=WB2220 title="A type parameter that no argument gives"
Class Box(Of T)
    Public Content As T
    Sub New(v As T)
        Content = v
    End Sub
End Class

Function Describe(Of T)(b As Box(Of T)) As String
    Return "box holds " & b.Content
End Function

Dim tag As New Box(Of String)("open")
Print Describe(tag)
```

Write the type argument: `Describe(Of String)(tag)`. The rules of the section [[generics--how-the-compiler-infers-type-arguments|How the compiler infers type arguments]] explain which parameters give a type.

### A generic class used without type arguments

A generic class is a template, not a type. Declaring a variable with the bare name `Box` gives [[WB2219]], which says how many type arguments the class needs:

```basic error=WB2219 title="A generic class used without type arguments"
Class Box(Of T)
    Public Content As T
End Class

Dim b As Box
```

Write `Dim b As Box(Of Integer)` or whichever type the box holds.

### An error inside an instance

The next function divides its parameter by 2. The division is legal for `Integer` but not for `String`. When the program passes a `String`, the compiler reports the error inside the instance as [[WB2301]], at the call:

```basic error=WB2301 title="An error inside an instance"
Function Half(Of T)(v As T) As T
    Return v \ 2
End Function

Print "half: " & Half("ten")
```

The message names the instance `Half(Of String)` and the operator that the type lacks. The fix is to call the function with a number, such as `Half(20)`, or to write a separate function for text.

### A method with its own type parameter

A method can declare a type parameter for just one operation. This method accepts both numbers and text.
The compiler infers a separate type for each call.

```basic title="A method with its own type parameter"
Class Bag
    Public Function Echo(Of T)(item As T) As T
        Return item
    End Function
End Class
Dim bag1 As New Bag()
Print bag1.Echo(42)
Print bag1.Echo("note")
```

### A Shared initializer in a generic class

A `Shared` field with an initial value needs a program statement to run the initializer once. A generic class has no such statement, because each instance has its own statements. The compiler reports [[WB4001]]:

```basic error=WB4001 title="A Shared initializer in a generic class"
Class Counter(Of T)
    Public Shared Total As Integer = 5
End Class
```

Remove the initializer and set the value in a `Sub New` that runs for each object, or make the class ordinary.

## Summary

- A type parameter, written in `(Of T)` after a `Class`, `Sub` or `Function` name, stands for a type that the code gives at each use.
- The compiler infers type arguments from parameters declared as `T` or `T()`. Parameters such as `Box(Of T)` need an explicit `Of`.
- When every candidate is a number, the widest number type is chosen. Other candidates must agree, or the compiler reports [[WB2220]].
- Each list of type arguments makes a separate class or procedure, with its own `Shared` members.
- The body is checked for each type that is used. An error in an instance is reported as [[WB2301]] at the use.
- A generic method can implement an interface or override a base method. The type parameters may have different names in the override.

The reference entries [[Class]], [[Function]] and [[Sub]] describe the declarations that this chapter uses.

## Exercises

1. Write a generic function `Smaller(Of T)(a As T, b As T) As T`. Print the smaller of 8 and 3, and the smaller of "pear" and "apple".
2. Write a generic `Sub ShowAll(Of T)(xs() As T)` that prints the items of an array on one line, separated by spaces. Call it with an array of integers and with an array of strings.
3. Write a generic class `Holder(Of T)` with a public field `Value` and a function `Replace(v As T) As T`. The function stores `v` and returns the old value. Create a holder of integers with the value 10, replace the value with 20, and print the old and the new value.
4. Write a generic function `CountOf(Of T)(xs() As T, want As T) As Integer` that counts the items equal to `want`. Use it on an array of strings and on an array of integers.
5. Write a generic `Sub Show(Of T)(label As String, v As T)` that prints `label & ": " & v`. Call it with an integer, a `Double` and a string.

## Solutions

### Exercise 1

The function returns `a` when `a` is smaller, and `b` otherwise:

```basic title="Solution 1: the smaller value"
Function Smaller(Of T)(a As T, b As T) As T
    If a < b Then Return a
    Return b
End Function

Print "smaller number: " & Smaller(8, 3)
Print "smaller word: " & Smaller("pear", "apple")
```
```output
smaller number: 3
smaller word: apple
```

### Exercise 2

The `Sub` adds a space before every item except the first. The check `row <> ""` tells the two cases apart:

```basic title="Solution 2: printing any array"
Sub ShowAll(Of T)(xs() As T)
    Dim row As String
    For Each x As T In xs
        If row <> "" Then row &= " "
        row &= x
    Next
    Print row
End Sub

Dim primes() As Integer = {2, 3, 5}
Dim colours() As String = {"red", "green"}
ShowAll(primes)
ShowAll(colours)
```
```output
2 3 5
red green
```

### Exercise 3

The method keeps the old value in a local variable of type `T` before it stores the new one:

```basic title="Solution 3: a holder"
Class Holder(Of T)
    Public Value As T
    Sub New(start As T)
        Value = start
    End Sub
    Function Replace(v As T) As T
        Dim old As T = Value
        Value = v
        Return old
    End Function
End Class

Dim h As New Holder(Of Integer)(10)
Dim before As Integer = h.Replace(20)
Print "old " & before & ", now " & h.Value
```
```output
old 10, now 20
```

### Exercise 4

Each item is compared with `want`, and the count rises for every match:

```basic title="Solution 4: counting matches"
Function CountOf(Of T)(xs() As T, want As T) As Integer
    Dim n As Integer
    For Each x As T In xs
        If x = want Then n += 1
    Next
    Return n
End Function

Dim words() As String = {"a", "b", "a"}
Dim digits() As Integer = {1, 2, 2, 2}
Print "a appears " & CountOf(words, "a") & " times"
Print "2 appears " & CountOf(digits, 2) & " times"
```
```output
a appears 2 times
2 appears 3 times
```

### Exercise 5

The `Sub` joins its label and its value. Each call gives `T` the type of the value:

```basic title="Solution 5: a labelled value"
Sub Show(Of T)(label As String, v As T)
    Print label & ": " & v
End Sub

Show("answer", 42)
Show("ratio", 0.5)
Show("status", "ok")
```
```output
answer: 42
ratio: 0.5
status: ok
```

## Generic methods and interfaces

A method can declare type parameters after its name, as in `Function Echo(Of T)(value As T) As T`. Call it with `obj.Echo(42)` or `obj.Echo(Of Integer)(42)`. Generic interfaces use the same `Interface IBox(Of T)` syntax and can be implemented with concrete type arguments.

A type parameter may have an `As Class`, `As Structure` or named type constraint. The compiler checks the constraint when it specializes the declaration. Type inference uses array literal element types when they have a common type. An override must match the parameter types, passing modes, result and constraints of the base declaration. Use `MyBase` to call a concrete base implementation.

The variable below has type `Formatter`. Its object chooses the method body, and the argument determines the type parameter.

```basic title="Overriding a generic method"
Class Formatter
    Overridable Function LabelFor(Of T)(item As T) As String
        Return "item"
    End Function
End Class
Class ShortFormatter
    Inherits Formatter
    Overrides Function LabelFor(Of A)(item As A) As String
        Return MyBase.LabelFor(item) & "!"
    End Function
End Class
Dim view As Formatter = New ShortFormatter()
Print view.LabelFor(42)
Print view.LabelFor(Of String)("hello")
```
