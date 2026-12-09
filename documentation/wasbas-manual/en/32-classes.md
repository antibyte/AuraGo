---
id: classes
title: Classes and objects
summary: Declare a class with fields, constructors, methods, properties and shared members, and create objects with New.
---

A *class* is a plan for objects. It describes the data that each object holds, which are its *fields*, and the
procedures that work on that data, which are its *methods*. Each object that you make from a class is an *instance* of
it. Every instance has its own fields, so two objects from one class can hold different values. This chapter shows how
to declare a class, create objects with `New`, and give a class constructors, properties and shared members. Chapter
[[inheritance]] extends classes, and chapter [[interfaces]] describes what an object can do without saying what it is.

## Why classes

Suppose a program needs two counters, one for red balls and one for blue balls. Without a class, you need two
variables and two procedures that differ only in the variable they change. A class states the counter once, and each
object gets its own copy of the data:

```basic title="Two counters with a class"
' Each Counter object keeps its own Count
Class Counter
    Public Count As Integer
    Sub Hit()
        Count += 1
    End Sub
End Class

Dim red As New Counter
Dim blue As New Counter
red.Hit()
red.Hit()
blue.Hit()
Print "red " & red.Count & ", blue " & blue.Count
```
```output
red 2, blue 1
```

`Class Counter` declares the class. `Dim red As New Counter` creates an object from it and stores a reference to that
object in `red`. The statement `red.Hit()` calls the method `Hit` on that one object, so only `red.Count` changes. The
same method runs for `blue` on its own object.

## Declaring a class

A class declaration starts with `Class` and ends with `End Class`. Between them you write the members: fields,
constants, constructors, methods, properties and operators. The general form is:

```syntax
[Public | Private] Class *name*
    [Inherits *base*]
    [Implements *interface*, ...]
    *members*
End Class
```

`Inherits` and `Implements` must come before every other member. Chapters [[inheritance]] and [[interfaces]] explain
them. A `Class` at the top of a module is private to that module unless you write `Public`. A class can stand only at
the top level of a module, not inside a `Sub` or `Function`; the compiler reports that as [[WB1019]].

## Fields

A *field* is a variable that belongs to an object. You declare a field inside the class, with or without `Dim`. A
field that has no initializer starts with the default value of its type: 0 for numbers, `""` for strings, `False`
for `Boolean` and `Nothing` for an object. An initializer, written after `=`, sets another starting value:

```basic title="Field defaults and initializers"
' A field without an initializer gets the default of its type
Class Lamp
    Public Watts As Integer = 40
    Public Brand As String
    Public Lit As Boolean
End Class

Dim desk As New Lamp
Print "watts " & desk.Watts
Print "brand [" & desk.Brand & "]"
Print "lit " & desk.Lit
```
```output
watts 40
brand []
lit False
```

A field can also hold an object. `Name As New Type` creates a new object for the field each time an object of the
class is created, so no two owners share one lamp:

```basic title="A field that creates its own object"
Class Lamp
    Public Watts As Integer = 40
End Class

Class Room
    Public Light As New Lamp
End Class

Dim kitchen As New Room
Dim hall As New Room
kitchen.Light.Watts = 75
Print "kitchen " & kitchen.Light.Watts & ", hall " & hall.Light.Watts
```
```output
kitchen 75, hall 40
```

## Access modifiers

Each member has an *access level* that says where code may use it. There are three levels:

| Modifier | Visible from |
|---|---|
| `Public` | everywhere the class is visible |
| `Protected` | the class itself and the classes that inherit from it ([[inheritance]]) |
| `Private` | the class itself only |

When you write no modifier, the default depends on the member. Fields declared with `Dim` or with no modifier are
`Private`. Methods, properties, constructors, operators and constants are `Public`. Members of a `Type` are always
`Public`. The fields of a class are therefore hidden by default, and you choose which parts of an object other code
may use.

A `Private` field is usually read and changed through methods. The class then decides what values are allowed:

```basic title="Keeping a field private"
' balance is private: only the methods of Account read or change it
Class Account
    Private balance As Integer
    Sub Deposit(amount As Integer)
        balance += amount
    End Sub
    Function Total() As Integer
        Return balance
    End Function
End Class

Dim acc As New Account
acc.Deposit(50)
acc.Deposit(25)
Print "total " & acc.Total()
```
```output
total 75
```

Code outside the class cannot read `acc.balance`. The mistake is shown under "Common mistakes".

## Creating objects with New

`New` creates an object. You can write it in several places:

```basic title="The forms of New"
Class Note
    Public Text As String
End Class

Dim a As New Note          ' the declaration creates the object
Dim b As New Note()        ' the same, with parentheses
Dim c As Note = New Note() ' the object is created in the initializer
a.Text = "first"
b.Text = "second"
c.Text = "third"
Print a.Text & " " & b.Text & " " & c.Text
```
```output
first second third
```

A variable of a class type holds a *reference* to an object, not the object itself. A declaration with no `New` gives
a variable that refers to nothing, which is the value `Nothing`. When you assign one object variable to another, both
variables refer to the same object:

```basic title="Two variables, one object"
Class Note
    Public Text As String
End Class

Dim first As New Note
first.Text = "draft"
Dim second As Note = first
second.Text = "final"
Print "first sees " & first.Text
Print "same object " & (first Is second)
Dim third As New Note
Print "third is new " & (third IsNot first)
```
```output
first sees final
same object True
third is new True
```

Use `Is` and `IsNot` to ask whether two references point to the same object. They compare references, not the values
in the fields. Chapter [[inheritance]] shows the same test for an object and a class type.

## Constructors

A *constructor* is a `Sub New` in the class. WasBas runs it once for every `New`, after the object exists. A constructor
receives the arguments of the `New` statement and sets the object up:

```basic title="A constructor sets up the object"
Class Robot
    Public Name As String
    Public Battery As Integer = 100
    Sub New(who As String)
        Name = who
        Battery -= 10
        Print "built " & Name
    End Sub
End Class

Dim r1 As New Robot("Bolt")
Dim r2 As New Robot("Nut")
Print r1.Name & " " & r1.Battery & " / " & r2.Name & " " & r2.Battery
```
```output
built Bolt
built Nut
Bolt 90 / Nut 90
```

Inside a constructor, the field initializers have already run. The body then runs, and the new object is ready when
`New` returns. A class with no `Sub New` gets a constructor with no parameters, so `New Note()` works for the `Note`
class of the examples above.

You can write several constructors with different parameters. WasBas chooses the one whose parameters match the
arguments, as it does for any procedure. Two constructors with the same parameter types are a compile error, [[WB2125]].
An `Optional` parameter with a constant default lets a constructor take one argument less:

```basic title="Overloaded constructors and an optional argument"
Class Panel
    Public W As Integer
    Public H As Integer
    Public Kind As String = "rect"
    Sub New(side As Integer)
        W = side
        H = side
        Kind = "square"
    End Sub
    Sub New(w0 As Integer, h0 As Integer, Optional k As String = "custom")
        W = w0
        H = h0
        Kind = k
    End Sub
    Function Describe() As String
        Return Kind & " " & W & "x" & H
    End Function
End Class

Dim a As New Panel(4)
Dim b As New Panel(2, 5)
Dim c As Panel = New Panel(3, 7, "tall")
Print a.Describe()
Print b.Describe()
Print c.Describe()
```
```output
square 4x4
custom 2x5
tall 3x7
```

> [!WARNING]
> WasBas names are not case-sensitive, so a parameter called `size` hides a field called `Size`. An assignment such as
> `Size = size` then assigns the parameter to itself, and the field keeps its starting value:

```basic title="A parameter that hides a field"
Class Crate
    Public Size As Integer
    Sub New(size As Integer)
        Size = size
    End Sub
End Class

Dim k As New Crate(7)
Print "size " & k.Size
```
```output
size 0
```

Give the parameter a different name, such as `amount`, so that `Size = amount` sets the field. The rule that a name
matches a field in any letter case applies to every parameter and local variable.

A constructor is not a function. It has no return type and cannot be called again on an existing object; use a method
for that. Chapter [[inheritance]] describes the constructor of a derived class, and it runs `MyBase.New` first.

## Me

Inside a method or a constructor, `Me` is the object that the method was called on. You need `Me` when a parameter or
a local variable has the same name as a field, and when a method must pass its own object on. A name that is not a
local variable or a parameter refers to a field or method of the current object, so `count` in the example below needs
no `Me`.

```basic title="Returning Me for chained calls"
Class Basket
    Private items As String
    Private count As Integer
    Function Add(item As String) As Basket
        If count > 0 Then items &= ", "
        items &= item
        count += 1
        Return Me
    End Function
    Function Summary() As String
        Return count & " item(s): " & items
    End Function
End Class

Dim basket As New Basket
Print basket.Add("tea").Add("cake").Add("jam").Summary()
Print "same object " & (basket.Add("bread") Is basket)
Print basket.Summary()
```
```output
3 item(s): tea, cake, jam
same object True
4 item(s): tea, cake, jam, bread
```

`Add` returns `Me`, so the next call applies to the same object. The function result is typed `Order`, which lets the
chain continue.

## Methods

A method is a `Sub` or a `Function` inside the class. You call it with the object and a dot, as `red.Hit()`. A
method reads and writes the fields of the object it was called on, and it may call other methods of the same object
by name. A `Function` returns a value with `Return`, as `Total` does above.

A call without arguments may leave out its parentheses, but this handbook always writes them, as in `acc.Total()`. A
`Sub` is called as a statement, as in `acc.Deposit(50)`. A `Function` is called inside an expression, as in
`Print "total " & acc.Total()`.

## Nothing

Every variable of a class type starts as `Nothing`, which means that it refers to no object. `Nothing` is the default
value of every type, but for classes it is the one that matters most. Test for it with `Is Nothing` or `IsNot Nothing`:

```basic title="Nothing and Is"
Class Token
    Public Label As String
End Class

Dim slot As Token
Print "empty " & (slot Is Nothing)
slot = New Token()
slot.Label = "key"
Print "filled " & slot.Label
slot = Nothing
Print "cleared " & (slot Is Nothing)
```
```output
empty True
filled key
cleared True
```

Assigning `Nothing` to a variable releases the reference. When no variable refers to an object any more, the object is
gone. A member access through a variable that holds `Nothing` is an error at run time, as the next section shows under
"Common mistakes".

## Properties

A *property* looks like a field from outside and runs code when it is read or written. A *full* property has a `Get`
accessor, which returns the value, and a `Set` accessor, which stores the new value in the parameter `value`. Use it
when a value needs checking or calculation:

```basic title="A full property with a check"
Class Thermometer
    Private degrees As Integer
    Public Property Celsius As Integer
        Get
            Return degrees
        End Get
        Set(value As Integer)
            If value < -273 Then value = -273
            degrees = value
        End Set
    End Property
    Public ReadOnly Property Fahrenheit As Integer
        Get
            Return degrees * 9 \ 5 + 32
        End Get
    End Property
End Class

Dim t As New Thermometer
t.Celsius = 100
Print "C " & t.Celsius & ", F " & t.Fahrenheit
t.Celsius = -500
Print "clamped " & t.Celsius
t.Celsius += 10
Print "after +10 " & t.Celsius
```
```output
C 100, F 212
clamped -273
after +10 -263
```

`Celsius` has both accessors, so you can read it, write it and change it with `+=`. The compound assignment reads with
`Get`, adds 10, and writes with `Set`. `Fahrenheit` is `ReadOnly`: it has a `Get` and no `Set`. Writing to it is an
error, [[WB2003]].

An *auto-property* stores its value like a field, so it needs no accessors. Write it on one line with an optional
initializer:

```basic title="Auto-properties"
Class Badge
    Public Property Owner As String = "guest"
    Public Property Stock As Integer
End Class

Dim badge As New Badge
Print badge.Owner & " " & badge.Stock
badge.Owner = "ann"
badge.Stock = 4
Print badge.Owner & " " & badge.Stock
```
```output
guest 0
ann 4
```

A `ReadOnly` field, declared with `Public ReadOnly Name As Type`, is a field that only a constructor of its class may
assign. The common mistakes section below shows what happens when another method tries to assign one.

### Default properties

A parameterized property, one that has parameters after its name, can be the class's *default property* with the word
`Default`. The class then accepts an argument list directly, so `shelf(1)` means `shelf.Item(1)`. A class or `Type`
may have one default property, and it must have parameters:

```basic title="A default property"
Class Bookcase
    Private books(3) As String
    Public Default Property Item(slot As Integer) As String
        Get
            Return books(slot)
        End Get
        Set(value As String)
            books(slot) = value
        End Set
    End Property
End Class

Dim shelf As New Bookcase
shelf(1) = "Dune"
shelf.Item(2) = "Emma"
shelf(1) &= "!"
Print shelf(1) & " / " & shelf.Item(2) & " / [" & shelf(0) & "]"
```
```output
Dune! / Emma / []
```

The `For Each` loop also walks a class that has an integer `Count` property and a default `Item` property. Chapter
[[loops]] describes `For Each`, and chapter [[collections]] shows the prelude classes that work this way.

## Shared members

A `Shared` member belongs to the class, not to an object. There is one copy of it, and every object sees that copy. A
`Shared` field is the place for a total that counts all objects. You reach a shared member through the class name, and
you may also reach it through an object. A `Const` in a class is read the same way, through the class name, as the
example below shows:

```basic title="Shared fields, a constant and a shared function"
Class Ticket
    Public Shared Issued As Integer = 100
    Public Const Limit As Integer = 103
    Public Number As Integer
    Sub New()
        Issued += 1
        Number = Issued
    End Sub
    Public Shared Function Remaining() As Integer
        Return Limit - Issued
    End Function
End Class

Dim a As New Ticket
Dim b As New Ticket
Print "a " & a.Number & ", b " & b.Number
Print "issued " & Ticket.Issued & ", left " & Ticket.Remaining()
Print "limit " & Ticket.Limit
```
```output
a 101, b 102
issued 102, left 1
limit 103
```

Each `New Ticket` adds 1 to the shared `Issued`, so the first ticket gets 101 and the second gets 102. The shared
function `Remaining` has no object, so it cannot use `Number`. Only shared members may be used there, and the compiler
reports any other member as an error, [[WB2209]].

The `Shared` modifier is not allowed on a constructor. A class has no shared constructor, and the compiler reports the
modifier as [[WB2214]].

## Common mistakes

### Reading a private field from outside

A `Private` member is visible inside its class only. Code outside the class that names it gets [[WB2123]]:

```basic error=WB2123 title="A private field read from outside"
Class Account
    Private balance As Integer
End Class

Dim acc As New Account
Print acc.balance
```

Read the value through a method or a `Public` property instead, as the `Account` example above does with `Total`.

### Changing a ReadOnly field outside its constructor

A `ReadOnly` field can be set only in a constructor of its own class. A method that sets it is an error, [[WB2003]]:

```basic error=WB2003 title="A ReadOnly field set by a method"
Class Ticket
    Public ReadOnly Number As Integer
    Sub New(n As Integer)
        Number = n
    End Sub
    Sub Renumber(n As Integer)
        Number = n
    End Sub
End Class

Dim t As New Ticket(5)
t.Renumber(6)
```

The fix is to pass the value to the constructor, or to make the field a normal `Public` field if it must change.

### Calling an instance member through the class name

The name of a class names the class, not an object. An instance method or field has no object to work on when you
reach it through the class name, so the compiler reports [[WB2209]]:

```basic error=WB2209 title="An instance method through the class name"
Class Ticket
    Public Number As Integer
    Function Label() As String
        Return "T" & Number
    End Function
End Class

Print Ticket.Label()
```

Create an object first, as in `Dim t As New Ticket` followed by `t.Label()`.

### Using an object that is Nothing

A member access through a variable that holds `Nothing` stops the program with runtime error 91, "Object variable not
set". The statements before it still run:

```basic runtime-error=91 title="A member of Nothing"
Class Token
    Public Label As String
End Class

Dim slot As New Token
slot.Label = "key"
Print "label " & slot.Label
slot = Nothing
Print "reading"
Print slot.Label
Print "not reached"
```
```output
label key
reading
```

Check that an object variable holds an object before you use it. A test such as `If slot IsNot Nothing Then` makes the
program safe.

### Declaring a class inside a procedure

A class belongs at the top level of a module. A `Class` inside a `Sub` is an error, [[WB1019]]:

```basic error=WB1019 title="A class inside a Sub"
Sub Build()
    Class Inner
        Public Size As Integer
    End Class
End Sub
Build()
```

## Summary

- A class describes objects. Each object made with `New` has its own fields.
- Fields without a modifier are `Private`. Methods, properties, constructors and operators are `Public` by default.
- `Dim a As New C` and `Dim a As C = New C()` create an object. A variable that has no object holds `Nothing`.
- Two variables that are assigned from one another refer to the same object. Compare with `Is`.
- `Sub New` is the constructor. The field initializers run before its body.
- `Me` is the current object. A method can return `Me` so that calls can be chained.
- A `Property` with `Get` and `Set` looks like a field from outside. A `ReadOnly` property has no `Set`.
- A `Default` property lets you write `obj(i)` for `obj.Item(i)`.
- `Shared` members belong to the class and are reached through the class name.

The reference entry [[Class]] collects every rule for the `Class` declaration, and [[New]] covers object creation.

## Exercises

1. Write a class `Lamp` with a field `Public Watts As Integer = 60` and a `Public Lit As Boolean` field. Add the
   methods `TurnOn` and `TurnOff`. Create one lamp, turn it on, print its state, turn it off and print the state again.
2. Write a class `Robot` with a `Shared` counter `Made`. Each constructor adds 1 to it and stores the new value in a
   field `Serial`. Create three robots and print how many were made and the serial of the last one.
3. Write a class `Dimmer` with a private field and a full property `Level`. The `Set` accessor keeps the value between
   0 and 100. Set the level to 150, then to -5, then to 40, and print the level after each change.
4. Write a class `Pizza` with a method `Add(topping As String) As Pizza` that returns `Me`, and a function `Describe`
   that returns a sentence with all toppings. Chain two calls of `Add` and print the description.

## Solutions

### Exercise 1

Each method changes the field, and the program prints the state after each call:

```basic title="Solution 1: a lamp"
' The methods change the state of one lamp
Class Lamp
    Public Watts As Integer = 60
    Public Lit As Boolean
    Sub TurnOn()
        Lit = True
    End Sub
    Sub TurnOff()
        Lit = False
    End Sub
End Class

Dim desk As New Lamp
desk.TurnOn()
Print "lit " & desk.Lit & " at " & desk.Watts & " W"
desk.TurnOff()
Print "lit " & desk.Lit & " at " & desk.Watts & " W"
```
```output
lit True at 60 W
lit False at 60 W
```

### Exercise 2

The constructor increases the shared counter first, so the first robot gets serial 1:

```basic title="Solution 2: counting robots"
' Made is shared: every robot adds 1 to the same counter
Class Robot
    Public Shared Made As Integer
    Public Serial As Integer
    Sub New()
        Made += 1
        Serial = Made
    End Sub
End Class

Dim r1 As New Robot
Dim r2 As New Robot
Dim r3 As New Robot
Print "made " & Robot.Made & ", last serial " & r3.Serial
```
```output
made 3, last serial 3
```

### Exercise 3

The setter changes the value before it stores it, so the stored level never leaves the range:

```basic title="Solution 3: a dimmer"
' The Set accessor keeps the level between 0 and 100
Class Dimmer
    Private amount As Integer
    Public Property Level As Integer
        Get
            Return amount
        End Get
        Set(value As Integer)
            If value < 0 Then value = 0
            If value > 100 Then value = 100
            amount = value
        End Set
    End Property
End Class

Dim lamp As New Dimmer
lamp.Level = 150
Print "after 150: " & lamp.Level
lamp.Level = -5
Print "after -5: " & lamp.Level
lamp.Level = 40
Print "after 40: " & lamp.Level
```
```output
after 150: 100
after -5: 0
after 40: 40
```

### Exercise 4

Each `Add` returns `Me`, so the second call adds to the same object:

```basic title="Solution 4: a pizza order"
' Add returns Me, so the calls form a chain
Class Pizza
    Private toppings As String
    Private count As Integer
    Function Add(topping As String) As Pizza
        If count > 0 Then toppings &= ", "
        toppings &= topping
        count += 1
        Return Me
    End Function
    Function Describe() As String
        Return "pizza with " & toppings
    End Function
End Class

Dim order As New Pizza
Print order.Add("ham").Add("olives").Describe()
```
```output
pizza with ham, olives
```
