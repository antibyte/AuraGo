---
id: enums-operators
title: Enums and operators
summary: Give names to a set of numbers with Enum, and let your own classes and types use the + and other operators with Operator.
---

Two features let you give your own types the same kind of readability as the built-in ones. An *enumeration*, declared
with `Enum`, names a small set of values such as `Low`, `Medium` and `High`, so that a program says `Level.High` instead
of a bare number. An *operator* is a procedure that gives a class or a `Type` one of the symbols `+`, `-`, `=` and the
others, so that `total = wallet + coin` works for your own objects. An enum is declared at the top level of a module, and an operator is declared inside a
class or a `Type`. This chapter covers the declaration and use of enums,
the conversions between enums and numbers, and the declaration of operators for classes and `Type` values. Chapter
[[classes]] describes the classes that hold operators, and chapter [[user-types]] describes the `Type` declaration.

## Declaring an enum

An enum begins with `Enum` and ends with `End Enum`. Each line between them names one member. A member may be given a
value with `=`:

```syntax
[Public | Private] Enum *name*
    *member* [= *value*]
    ...
End Enum
```

The first member has the value 0. Each member without a value has the value of the member before it plus 1. A value
you give must be an `Integer` constant, such as `5` or `-1`:

```basic title="Declaring an enum"
Enum Level
    Low
    Medium = 5
    High
End Enum

Dim lv As Level = Level.Medium
Print "medium is " & lv
Print "high is " & Level.High
```
```output
medium is 5
high is 6
```

`Low` is 0, `Medium` is 5 because it is given, and `High` is 6 because it follows `Medium`. The members are used
as `Level.Medium` and never as bare names, except inside the enum itself. An enum is a type of its own. A variable of
type `Level` takes `Level` values, and a number needs a conversion, as the next sections show.

When the program prints an enum value with `&` or `Print`, it shows the number of the member and not its name, as the
output above shows. A program that needs a name for each member keeps the text itself, for example in a `Select Case`
or in an array of strings.

## Comparing and selecting

Two values of the same enum can be compared with `=`, `<>`, `<`, `<=`, `>` and `>=`. The comparison uses the numbers
of the members, so `Level.Medium < Level.High` is true. `Select Case` also takes an enum, and each `Case` names a member:

```basic title="Comparing and selecting enum values"
Enum Level
    Low
    Medium
    High
End Enum

Function Advice(lv As Level) As String
    Select Case lv
        Case Level.Low
            Return "rest"
        Case Level.Medium, Level.High
            Return "work"
    End Select
    Return "unknown"
End Function

Dim current As Level = Level.Medium
Print "medium below high: " & (current < Level.High)
Print "advice for low: " & Advice(Level.Low)
Print "advice for high: " & Advice(Level.High)
```
```output
medium below high: True
advice for low: rest
advice for high: work
```

A `Case` may list several members, as `Case Level.Medium, Level.High` does. The function ends with `Return "unknown"`
for a value that matches no `Case`, which is only possible for a number that was converted into the enum. The next
section shows how such a conversion is written.

## Converting between enums and numbers

An enum is not a number. Arithmetic on an enum is not defined, and an enum never converts to or from a number on its
own. You convert explicitly with the functions and casts below:

- `CInt`, `CLng`, `CSng` and `CDbl` give the number of an enum value.
- `CType(n, Heading)` and `DirectCast(n, Heading)` turn an `Integer` into the enum.

The conversion from an integer does not check the value. `CType(9, Heading)` gives a `Heading` whose number is 9, even
when `Heading` has no member with that number.

```basic title="Converting enums to numbers and back"
Enum Heading
    North
    East
    South
    West
End Enum

Dim h As Heading = Heading.West
Print "west is " & CInt(h)
Dim turned As Heading = CType((CInt(h) + 1) Mod 4, Heading)
Print "turned is " & CInt(turned)
Dim n As Integer = 2
Dim fromNumber As Heading = DirectCast(n, Heading)
Print "two is " & fromNumber & " and " & (fromNumber = Heading.South)
```
```output
west is 3
turned is 0
two is 2 and True
```

`CInt(h)` is 3, the number of `West`. Adding 1 and taking the remainder after division by 4 wraps the value back to 0,
which is `North`. The conversion `CType` then turns the number back into a `Heading`. The comparison with `Heading.South`
is allowed because both values have the same enum type.

## Operators

An *operator* is a procedure whose name is an operator symbol. You declare it inside a `Class` or a `Type`, with the word
`Operator` followed by the symbol and the parameters:

```syntax
[Public | Private | Protected] Operator *symbol*(*parameters*) As *type*
    *statements*
End Operator
```

The symbols you may declare are the binary operators `+`, `-`, `*`, `/`, `\`, `^`, `&`, `=`, `<>`, `<`, `>`, `<=`,
`>=`, `Mod`, `And`, `Or` and `Xor`, and the unary operators `-`, `+` and `Not`. An operator is always `Shared`, so it
is called with its operands and does not belong to one object. The rules are:

- A binary operator takes two parameters, and a unary operator takes one. The operators `+` and `-` take one or two.
- At least one parameter has the type of the class or `Type` that declares the operator.
- The operators `AndAlso`, `OrElse`, `Is` and `IsNot` cannot be declared.

A class with a `+` operator can add two of its objects. The operator is a procedure, so it returns the new value
with `Return`. The program below declares `+` and unary `-` for a `Money` class:

```basic title="A binary and a unary operator"
Class Money
    Public Cents As Integer
    Sub New(c As Integer)
        Cents = c
    End Sub
    Public Operator +(a As Money, b As Money) As Money
        Return New Money(a.Cents + b.Cents)
    End Operator
    Public Operator -(a As Money) As Money
        Return New Money(-a.Cents)
    End Operator
    Function Show() As String
        Return "$" & Cents
    End Function
End Class

Dim wallet As New Money(250)
Dim coin As New Money(75)
Dim total As Money = wallet + coin
Print "total " & total.Show()
Dim debt As Money = -wallet
Print "debt " & debt.Show()
```
```output
total $325
debt $-250
```

`wallet + coin` calls the first operator, which builds a new `Money` from the two amounts. `-wallet` calls the unary
version. Neither operator changes its operands, so `wallet` still holds 250 cents.

An operator can take an `Integer` as its second operand, and then the expression `price * 3` calls it with the number 3.
Several operators with the same symbol may exist, if their parameter types differ. The compiler then chooses the
operator whose parameter types fit the operands best, as it does for procedures.

```basic title="An operator with an Integer operand"
Class Money
    Public Cents As Integer
    Sub New(c As Integer)
        Cents = c
    End Sub
    Public Operator *(a As Money, k As Integer) As Money
        Return New Money(a.Cents * k)
    End Operator
    Function Show() As String
        Return "$" & Cents
    End Function
End Class

Dim price As New Money(250)
Dim triple As Money = price * 3
Print "triple " & triple.Show()
```
```output
triple $750
```

## Equality operators

`=` and `<>` are not defined for classes or `Type` values unless you declare them. `Is` and `IsNot` always compare the
references, as chapter [[classes]] describes. An `=` operator that compares the contents therefore gives a second kind
of equality beside `Is`:

```basic title="Declaring equality for a class"
Class Money
    Public Cents As Integer
    Sub New(c As Integer)
        Cents = c
    End Sub
    Public Operator =(a As Money, b As Money) As Boolean
        Return a.Cents = b.Cents
    End Operator
    Public Operator <>(a As Money, b As Money) As Boolean
        Return a.Cents <> b.Cents
    End Operator
End Class

Dim a As New Money(250)
Dim b As New Money(250)
Print "equal " & (a = b) & ", not equal " & (a <> b) & ", same object " & (a Is b)
```
```output
equal True, not equal False, same object False
```

The two objects have the same contents, so `=` is true. They are two different objects, so `Is` is false. The operator
`=` returns a `Boolean`, which the `&` shows as `True` or `False`.

## Operators on a Type

A `Type` may declare operators too. Its members are always `Public`, and its operators are `Shared`, as they are for a
class. An operator returns a new value and does not change its operands. The compound assignment `v += w` is the same
as `v = v + w`. The next program declares `+` for a two-dimensional vector:

```basic title="Operators on a Type"
Type Vec
    X As Integer
    Y As Integer
    Sub New(ax As Integer, ay As Integer)
        X = ax
        Y = ay
    End Sub
    Operator +(a As Vec, b As Vec) As Vec
        Return Vec(a.X + b.X, a.Y + b.Y)
    End Operator
    Function Show() As String
        Return "(" & X & "," & Y & ")"
    End Function
End Type

Dim v As Vec = Vec(1, 2)
Dim w As Vec = Vec(10, 20)
Dim s As Vec = v + w
Print s.Show()
v += w
Print v.Show() & " " & w.Show()
```
```output
(11,22)
(11,22) (10,20)
```

`Vec(1, 2)` creates a value through the `Sub New` of the `Type`, as chapter [[user-types]] describes. The `+` builds
a new `Vec` in `s`. The compound assignment `v += w` stores the sum in `v`, and `w` keeps its value.

## How the compiler chooses an operator

When an operand is an object or a `Type` value, the compiler looks first at the operators declared for that type, and it
picks the one whose parameter types fit the operands best. For `wallet + coin` above, that is the `+` of `Money`. When
no declared operator fits, the built-in rules for the operand types apply, and for objects they define almost nothing,
so the result is [[WB2102]]. Where two declared operators fit the operands equally well, the compiler reports an
ambiguous call, as it does for procedures, rather than choosing one.

## Common mistakes

### Arithmetic on an enum

An enum has no arithmetic. Adding 1 to a member gives an error, [[WB2102]], because the operator `+` is not defined for
an enum and an `Integer`:

```basic error=WB2102 title="Adding to an enum member"
Enum Level
    Low
    Medium
    High
End Enum

Print Level.Low + 1
```

Convert the enum to a number first with `CInt`, and then convert the result back with `CType` if it must be an enum.

### Comparing an enum with a number

A comparison of an enum with an `Integer` is also an error, because the two types differ. Compare the enum with its
members, and convert the number with `CType` when you need the comparison:

```basic error=WB2102 title="Comparing an enum with a number"
Enum Level
    Low
    Medium
    High
End Enum

Dim current As Level = Level.Medium
If current = 1 Then Print "medium"
```

Write `If current = Level.Medium Then` instead.

### Assigning a number to an enum variable

An `Integer` does not convert to an enum by assignment. The compiler reports the assignment as a type mismatch,
[[WB2104]]:

```basic error=WB2104 title="Assigning a number to an enum"
Enum Level
    Low
    Medium
End Enum

Dim lv As Level = 1
```

Use `CType(1, Level)` for an explicit conversion, or write `Level.Medium`.

### An enum value that is not an integer

The value of an enum member must be an `Integer` constant. A `Double` value is reported as [[WB2215]]:

```basic error=WB2215 title="A non-integer enum value"
Enum Grade
    Low = 1.5
    High
End Enum
```

### A line other than a member in an enum

An enum body holds only member names and their values. Any other statement is reported as [[WB1031]]:

```basic error=WB1031 title="A statement inside an enum"
Enum Suit
    Hearts
    Print "spades"
    Clubs
End Enum
```

### An operator without the declaring type

At least one parameter of an operator must have the type of the class or `Type` that declares it. An operator for two
integers would be an operator of the language, not of the class, and the compiler reports it as [[WB2212]]:

```basic error=WB2212 title="An operator without the declaring type"
Class Money
    Public Cents As Integer
    Public Operator +(a As Integer, b As Integer) As Integer
        Return a + b
    End Operator
End Class
```

### An operator with the wrong number of parameters

A binary operator takes two parameters. An operator with one parameter that is not `+` or `-` is reported as [[WB2213]]:

```basic error=WB2213 title="A unary multiplication"
Class Money
    Public Cents As Integer
    Public Operator *(a As Money) As Money
        Return a
    End Operator
End Class
```

### Comparing objects without an equality operator

Without an `=` operator, two objects of a class cannot be compared with `=`. The compiler reports the comparison as
[[WB2102]]. Compare the references with `Is`, or declare the operator:

```basic error=WB2102 title="Comparing objects without an operator"
Class Money
    Public Cents As Integer
End Class

Dim a As New Money
Dim b As New Money
Print a = b
```

## Summary

- An enum names a set of `Integer` values. The first member is 0, and each later member without a value is the one
  before it plus 1.
- Enum values compare with each other and work with `Select Case`. They have no arithmetic, and they convert to numbers
  with `CInt`, `CLng`, `CSng` and `CDbl`.
- `CType` and `DirectCast` convert an `Integer` into an enum without a range check.
- An `Operator` in a class or `Type` gives its symbol a meaning for the objects of that type. It is always `Shared`.
- A binary operator takes two parameters, a unary operator one. One parameter has the declaring type.
- `=` and `<>` on objects are defined only when you declare them. `Is` and `IsNot` always compare references.
- `v += w` calls the `+` operator and stores the result in `v`.

The reference entries [[Enum]] and [[Operator]] collect every rule of the two declarations.

## Exercises

1. Declare an enum `Season` with the members `Winter`, `Spring`, `Summer` and `Autumn`. Write a function `NextSeason`
   that returns the season after the one it is given, with `CType` and `Mod`, and wraps from `Autumn` to `Winter`.
   Print the number of the next season after `Autumn` and after `Winter`.
2. Write a class `Temperature` with a field `Degrees` and a constructor. Declare a `+` operator that takes a
   `Temperature` and an `Integer` and returns a new `Temperature`. Add 7 to a temperature of 12, and print both values.
3. Write a `Type` `Pair` with two `Integer` fields and a constructor. Declare an `=` operator that returns `True` when
   both fields are equal. Compare two equal pairs and two pairs that differ.
4. Declare an enum `Light` with `Red`, `Amber` and `Green`. Write a `Sub Signal` that prints "stop" for `Red`, "wait" for
   `Amber` and "go" for `Green`, using `Select Case`. Call it with `Light.Green` and with `CType(0, Light)`.

## Solutions

### Exercise 1

`CType` converts the number back into a `Season`, and the remainder after division by 4 wraps the value:

```basic title="Solution 1: the next season"
Enum Season
    Winter
    Spring
    Summer
    Autumn
End Enum

Function NextSeason(s As Season) As Season
    Return CType((CInt(s) + 1) Mod 4, Season)
End Function

Print "after autumn: " & CInt(NextSeason(Season.Autumn))
Print "after winter: " & CInt(NextSeason(Season.Winter))
```
```output
after autumn: 0
after winter: 1
```

### Exercise 2

The operator builds a new object, so the first temperature keeps its value:

```basic title="Solution 2: adding degrees"
Class Temperature
    Public Degrees As Integer
    Sub New(d As Integer)
        Degrees = d
    End Sub
    Public Operator +(t As Temperature, k As Integer) As Temperature
        Return New Temperature(t.Degrees + k)
    End Operator
End Class

Dim morning As New Temperature(12)
Dim noon As Temperature = morning + 7
Print "noon " & noon.Degrees & ", morning " & morning.Degrees
```
```output
noon 19, morning 12
```

### Exercise 3

The parentheses make each comparison a `Boolean` before `And` combines them:

```basic title="Solution 3: comparing pairs"
Type Pair
    A As Integer
    B As Integer
    Sub New(first As Integer, second As Integer)
        A = first
        B = second
    End Sub
    Operator =(p As Pair, q As Pair) As Boolean
        Return (p.A = q.A) And (p.B = q.B)
    End Operator
End Type

Dim x As Pair = Pair(1, 2)
Dim y As Pair = Pair(1, 2)
Dim z As Pair = Pair(1, 3)
Print "x=y " & (x = y) & ", x=z " & (x = z)
```
```output
x=y True, x=z False
```

### Exercise 4

`CType(0, Light)` gives `Red`, because `Red` is the first member:

```basic title="Solution 4: a traffic light"
Enum Light
    Red
    Amber
    Green
End Enum

Sub Signal(l As Light)
    Select Case l
        Case Light.Red
            Print "stop"
        Case Light.Amber
            Print "wait"
        Case Light.Green
            Print "go"
    End Select
End Sub

Signal(Light.Green)
Signal(CType(0, Light))
```
```output
go
stop
```
