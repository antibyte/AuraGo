---
id: interfaces
title: Interfaces
summary: Describe what an object can do with an interface, let unrelated classes implement it, and write code that works with any of them.
---

An *interface* is a list of members, such as methods and properties, without any code. It says what an object can do,
and it does not say what the object is. A class that *implements* an interface promises to have every member of that
interface. Code that is written against the interface then works with any object of any class that implements it, even
when those classes have nothing else in common. A `Bird` and a `Printer` may both implement `IFly`, although one
inherits from `Animal` and the other from nothing at all. Chapter [[classes]] describes classes, and chapter
[[inheritance]] shows the other way to share code, through a base class. This chapter covers the declaration of an
interface, the rules of implementation, the use of interface values, and the tests that connect them to classes.

## Declaring an interface

An interface begins with `Interface` and ends with `End Interface`. Its members are *headers only*: a `Sub` or
`Function` line with the parameters and the result type, or a `Property` line. Members have no body, and they have no
modifiers. The general form is:

```syntax
[Public | Private] Interface *name*
    Sub *name*([*parameters*])
    Function *name*([*parameters*]) As *type*
    [ReadOnly] Property *name* As *type*
End Interface
```

An interface may contain only these three kinds of member. It has no fields, no constants, no constructors, no
operators, and no `Shared` members. An interface may inherit from other interfaces using `Inherits` before its members. A member that breaks one of these rules is reported as [[WB1031]], and the rules are shown under "Common
mistakes".

The first program declares an interface, two classes that implement it, and a `Sub` that works with either class:

```basic title="Two unrelated classes, one interface"
Interface IGreeter
    Function Greet(who As String) As String
End Interface

Class English
    Implements IGreeter
    Function Greet(who As String) As String
        Return "hello " & who
    End Function
End Class

Class Pirate
    Implements IGreeter
    Public Ship As String = "pearl"
    Function Greet(who As String) As String
        Return "ahoy " & who & " from the " & Ship
    End Function
End Class

Sub Welcome(g As IGreeter, who As String)
    Print g.Greet(who)
End Sub

Welcome(New English(), "ann")
Welcome(New Pirate(), "bob")
```
```output
hello ann
ahoy bob from the pearl
```

`English` and `Pirate` have nothing in common except the `Implements` line. `Welcome` takes an `IGreeter`, so it does
not care which class the object comes from. The call `g.Greet(who)` runs the `Greet` of the object that was passed in.

## Implementing an interface

A class lists the interfaces it implements in an `Implements` line. The line comes after `Inherits`, if there is one,
and before the members. The class then needs a member for every member of the interface. WasBas matches them by
name, and the match must be exact in these three points:

- the member is `Public` and not `Shared`;
- the parameter types are identical, in number and in type;
- the return type is identical, and a property has the same accessors: a `Get`, a `Set`, or both.

A `Private` method therefore does not implement an interface method, however closely it matches. The compiler reports
a class that lacks a required member as [[WB2206]].

A class may implement several interfaces. List them with commas, as in `Implements IPrice, ILabel`.

## Interface values

A variable can have an interface as its type. It may hold any object whose class implements the interface, and it may
hold `Nothing`. Assigning a class value to such a variable is an implicit conversion, so no cast is needed. The
conversion works only for an interface that the class lists in its `Implements` line, or that one of its base classes
lists. Two interface variables can be compared with `Is` and `IsNot`, as two class variables can.

```basic title="Interface variables"
Interface IGreeter
    Function Greet(who As String) As String
    Sub Wave(times As Integer)
End Interface

Class English
    Implements IGreeter
    Function Greet(who As String) As String
        Return "hello " & who
    End Function
    Sub Wave(times As Integer)
        Print "waves " & times
    End Sub
End Class

Class Pirate
    Implements IGreeter
    Function Greet(who As String) As String
        Return "ahoy " & who
    End Function
    Sub Wave(times As Integer)
        Print "yo ho ho " & times
    End Sub
End Class

Dim g1 As IGreeter = New Pirate()
Dim g2 As IGreeter = g1
Print "same: " & (g1 Is g2)
g1.Wave(2)
g1 = New English()
Print g1.Greet("cy")
g1.Wave(2)
g1 = Nothing
Print "cleared: " & (g1 Is Nothing)
```
```output
same: True
yo ho ho 2
hello cy
waves 2
cleared: True
```

`g2` refers to the same `Pirate` as `g1`, so the comparison is true. The variable `g1` then holds an `English` object,
and the calls to `Greet` and `Wave` run its methods. Assigning `Nothing` clears the variable, as it does for a class.

To get the class back from an interface value, use a cast such as `DirectCast`, as chapter [[inheritance]] describes
for classes. A class that is not listed in the `Implements` line cannot be assigned to the interface at all, which
the common mistakes section shows.

## Interfaces with properties

An interface may declare properties. A property line is `Property name As type` for a property with a `Get` and a
`Set`, and `ReadOnly Property name As type` for a property with only a `Get`. A class implements such a property with
a `Public` property of the same type and with the same accessors. The implementing class may use an auto-property,
which has both accessors, or a full property with its own `Get` and `Set`:

```basic title="Interface properties"
Interface IHasTitle
    Property Title As String
    ReadOnly Property Size As Integer
End Interface

Class Book
    Implements IHasTitle
    Public Property Title As String = "untitled"
    Public Pages As Integer = 100
    Public ReadOnly Property Size As Integer
        Get
            Return Pages
        End Get
    End Property
End Class

Class Song
    Implements IHasTitle
    Private text As String
    Public Property Title As String
        Get
            Return "~" & text & "~"
        End Get
        Set(value As String)
            text = UCase(value)
        End Set
    End Property
    Public ReadOnly Property Size As Integer
        Get
            Return Len(text)
        End Get
    End Property
End Class

Sub Retitle(h As IHasTitle, t As String)
    Print "before: " & h.Title & " (" & h.Size & ")"
    h.Title = t
    Print "after: " & h.Title & " (" & h.Size & ")"
End Sub

Retitle(New Book(), "Dune")
Retitle(New Song(), "tune")
```
```output
before: untitled (100)
after: Dune (100)
before: ~~ (0)
after: ~TUNE~ (4)
```

`Retitle` uses the property through the interface. For the `Book`, the setter is an auto-property, so the value is stored
as it is. For the `Song`, the setter converts the text to upper case, and the getter adds the tildes. The same `Sub`
gives different results for the two classes, because each class implements the property in its own way.

## Interfaces and base classes

A class that inherits from a base class also inherits the interfaces that the base class implements. The derived class
needs no `Implements` line of its own, and its members may come from the base class. The next program converts objects
of two derived classes to the interface. The `Price` that runs is the nearest override in the chain of base classes:

```basic title="An interface implemented by a base class"
Interface IPrice
    Function Price() As Integer
End Interface

Class Item
    Implements IPrice
    Public Cost As Integer = 10
    Overridable Function Price() As Integer
        Return Cost
    End Function
End Class

Class Sale
    Inherits Item
    Overrides Function Price() As Integer
        Return MyBase.Price() - 3
    End Function
End Class

Class Gift
    Inherits Sale
End Class

Sub Bill(p As IPrice)
    Print "price " & p.Price()
End Sub

Bill(New Item())
Bill(New Sale())
Dim g As New Gift
g.Cost = 20
Bill(g)
```
```output
price 10
price 7
price 17
```

`Gift` has no `Implements` line, but it inherits `IPrice` from `Item`, so it converts to `IPrice` like any other
implementing class. The call `p.Price()` runs the version of `Sale`, which is the nearest override of the object's class.

## Testing for an interface

`TypeOf x Is I` asks whether the object of `x` implements the interface `I`. As for classes, it is `False` for `Nothing`.
The test works on a class variable, because `x` must be a class or interface value. The next program holds a base class
type, and it finds out with `TypeOf` which objects can fly. `TryCast` then converts the object to the interface, and it
returns `Nothing` if the object does not implement it:

```basic title="Testing for an interface with TypeOf and TryCast"
Interface IFly
    Sub Fly()
End Interface

Class Thing
End Class

Class Bird
    Inherits Thing
    Implements IFly
    Sub Fly()
        Print "flap"
    End Sub
End Class

Class Rock
    Inherits Thing
End Class

Sub Test(t As Thing)
    If TypeOf t Is IFly Then
        Dim flyer As IFly = TryCast(t, IFly)
        flyer.Fly()
    Else
        Print "no flight"
    End If
End Sub

Test(New Bird())
Test(New Rock())
```
```output
flap
no flight
```

## Common mistakes

### A class that leaves out a member

A class that lists an interface must have every member of it. The compiler reports the first missing member as
[[WB2206]]:

```basic error=WB2206 title="A missing interface member"
Interface IPriced
    Function Price() As Integer
    Function Label() As String
End Interface

Class Book
    Implements IPriced
    Function Price() As Integer
        Return 12
    End Function
End Class
```

Add the `Label` function to `Book`, with the same return type as the interface.

### A class without Implements

A class that has the right members is not an interface value by that fact alone. Without the `Implements` line the
assignment is a type mismatch, [[WB2104]]:

```basic error=WB2104 title="A class that forgets Implements"
Interface IPriced
    Function Price() As Integer
End Interface

Class Book
    Function Price() As Integer
        Return 12
    End Function
End Class

Dim item As IPriced = New Book()
```

Add `Implements IPriced` to the class.

### A private member that does not implement

The interface method is public. A `Private` method with the same name is not an implementation, so the class is
still missing the member, [[WB2206]]:

```basic error=WB2206 title="A private method does not implement a member"
Interface IPriced
    Function Price() As Integer
End Interface

Class Book
    Implements IPriced
    Private Function Price() As Integer
        Return 12
    End Function
End Class
```

Make the method `Public`.

### Implements with a class name

`Implements` names interfaces only. A class is not an interface, and the compiler reports it as [[WB2203]]:

```basic error=WB2203 title="Implements a class"
Class Animal
End Class

Class Dog
    Implements Animal
End Class
```

Use `Inherits` to build on a class, and `Implements` only for an interface.

### Access modifiers and Inherits in an interface

Members of an interface have no modifiers, because every member is public. A `Public` in front of a member is an error,
[[WB1031]]:

```basic error=WB1031 title="A modifier in an interface"
Interface IShape
    Public Function Area() As Integer
End Interface
```

Remove the `Public` modifier from the member declaration. To extend an interface, place `Inherits` before the
new members. A class that implements `ISale` supplies both `Price` and `Discount`.

```basic title="Inheriting an interface"
Interface IPriced
    Function Price() As Integer
End Interface
Interface ISale
    Inherits IPriced
    Function Discount() As Integer
End Interface
```

## Summary

- An interface lists members without bodies: `Sub` and `Function` headers, and `Property` lines.
- An interface can inherit members from another interface. It declares public members without an access modifier.
- A class lists the interfaces it implements in `Implements`, after `Inherits` and before its members.
- A class implements a member with a `Public`, non-shared member of the same name, parameter types, return type and
  property accessors. A missing member is [[WB2206]].
- An interface variable may hold any object whose class implements the interface, or `Nothing`. A class value converts to
  the interface without a cast.
- `TypeOf x Is I` tests for an interface, and `TryCast(x, I)` converts to it, returning `Nothing` when that fails.

The reference entry [[Interface]] collects the declaration rules, and [[Implements]] describes the clause in a class.

## Exercises

1. Write an interface `IShape` with a function `Area` that returns an `Integer`. Write two classes `Square` and `Oblong`
   that implement it, with a field for each size. Print the area of one of each class.
2. Write an interface `ISpeaker` with a function `Say` that returns a `String`. Implement it in a class `Robot` and in a
   class `Parrot`. Write a `Sub Chorus` that takes two `ISpeaker` values and prints what each one says.
3. Write an interface `INamed` with a `ReadOnly Property Name As String`. Implement it in a class `Cat` with a property
   that returns "cat". Print the name through an `INamed` variable.
4. Write a class `Thing` and two classes `Bike` and `Car` that inherit from it. Write an interface `IRideable` with a
   `Sub Ride`, implemented by `Bike` only. In a `Sub Tour(t As Thing)`, call `Ride` for every object that can be ridden,
   and print "no ride" for the others.

## Solutions

### Exercise 1

Each class implements `Area` with its own fields:

```basic title="Solution 1: shapes"
Interface IShape
    Function Area() As Integer
End Interface

Class Square
    Implements IShape
    Public Side As Integer
    Function Area() As Integer
        Return Side * Side
    End Function
End Class

Class Oblong
    Implements IShape
    Public W As Integer
    Public H As Integer
    Function Area() As Integer
        Return W * H
    End Function
End Class

Dim sq As New Square
sq.Side = 4
Dim ob As New Oblong
ob.W = 3
ob.H = 5
Dim shape As IShape = sq
Print "square " & shape.Area()
shape = ob
Print "oblong " & shape.Area()
```
```output
square 16
oblong 15
```

### Exercise 2

The `Sub` takes two interface values, so it accepts a `Robot` and a `Parrot` alike:

```basic title="Solution 2: a chorus"
Interface ISpeaker
    Function Say() As String
End Interface

Class Robot
    Implements ISpeaker
    Function Say() As String
        Return "beep"
    End Function
End Class

Class Parrot
    Implements ISpeaker
    Function Say() As String
        Return "squawk"
    End Function
End Class

Sub Chorus(a As ISpeaker, b As ISpeaker)
    Print a.Say() & " and " & b.Say()
End Sub

Chorus(New Robot(), New Parrot())
```
```output
beep and squawk
```

### Exercise 3

The property is read-only in the interface, so the class needs only a `Get`:

```basic title="Solution 3: a named cat"
Interface INamed
    ReadOnly Property Name As String
End Interface

Class Cat
    Implements INamed
    Public ReadOnly Property Name As String
        Get
            Return "cat"
        End Get
    End Property
End Class

Dim n As INamed = New Cat()
Print "name: " & n.Name
```
```output
name: cat
```

### Exercise 4

`TypeOf` finds the objects that implement `IRideable`, and `TryCast` gives the interface value for the call:

```basic title="Solution 4: a tour"
Interface IRideable
    Sub Ride()
End Interface

Class Thing
End Class

Class Bike
    Inherits Thing
    Implements IRideable
    Sub Ride()
        Print "pedal, pedal"
    End Sub
End Class

Class Car
    Inherits Thing
End Class

Sub Tour(t As Thing)
    If TypeOf t Is IRideable Then
        Dim rider As IRideable = TryCast(t, IRideable)
        rider.Ride()
    Else
        Print "no ride"
    End If
End Sub

Tour(New Bike())
Tour(New Car())
```
```output
pedal, pedal
no ride
```

## Inheriting interfaces

An interface can list base interfaces in an `Inherits` line before its members. A class implementing the derived interface must provide the members of its base interfaces too. A value of the derived interface can be assigned to a variable of a base interface type.
