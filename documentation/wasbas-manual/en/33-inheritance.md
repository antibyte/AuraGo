---
id: inheritance
title: Inheritance
summary: Derive a class from another with Inherits, override its methods, call the base class with MyBase, and convert between classes.
---

*Inheritance* lets one class take over the fields, methods and properties of another class. The class that is
inherited from is the *base class*, and the class that inherits is the *derived class*. The derived class states only
what is new or different. A `Dog` that inherits from `Animal` has every member of `Animal` and adds its own. Chapter
[[classes]] describes the classes that inheritance builds on, and chapter [[interfaces]] shows the other way to let
unrelated classes share behavior. This chapter covers `Inherits`, the overriding of methods and properties, abstract
classes, and the conversions between a base class and a derived class.

WasBas allows a class to inherit from one base class only. A class may have a chain of bases, so `Puppy` can inherit
from `Dog`, which inherits from `Animal`, but no class has two base classes.

## Inherits

The `Inherits` line names the base class. It must be the first line of the class body, before any member:

```syntax
[MustInherit | NotInheritable] Class *derived*
    Inherits *base*
    *members*
End Class
```

The derived class has the fields and methods of its base class, and you use them as if they were its own:

```basic title="A derived class uses inherited members"
Class Animal
    Public Name As String
    Function Describe() As String
        Return Name & " is an animal"
    End Function
End Class

Class Dog
    Inherits Animal
    Function Fetch() As String
        Return Name & " fetches the ball"
    End Function
End Class

Dim d As New Dog
d.Name = "Rex"
Print d.Describe()
Print d.Fetch()
```
```output
Rex is an animal
Rex fetches the ball
```

`Dog` declares no `Name` and no `Describe`, yet `d.Name` and `d.Describe()` both work. The field and the method come from
`Animal`. A `Private` member of the base class is not visible in the derived class, and a `Protected` member is, as
the section on protected members below shows.

## Constructors in a derived class

A constructor of a derived class must first build the base class part of the object. It does this with `MyBase.New`,
which calls one of the constructors of the base class. The order of a constructor call is always the same:

1. the base class constructor, either the explicit `MyBase.New(...)` or an implicit call of a constructor without
   parameters;
2. the field initializers of the derived class, in declaration order;
3. the rest of the body of the derived class constructor.

Each step prints a line in the next program, so the order is visible:

```basic title="The order of constructors in a chain"
' Each Announce call prints, so the order of the steps is visible
Function Announce(label As String) As Integer
    Print label
    Return 1
End Function

Class Vehicle
    Public Wheels As Integer = Announce("vehicle field")
    Sub New(kind As String)
        Print "vehicle " & kind
    End Sub
End Class

Class Car
    Inherits Vehicle
    Public Doors As Integer = Announce("car field")
    Sub New()
        MyBase.New("car")
        Print "car body"
    End Sub
End Class

Dim c As New Car
Print "wheels " & c.Wheels & ", doors " & c.Doors
```
```output
vehicle field
vehicle car
car field
car body
wheels 1, doors 1
```

`MyBase.New("car")` must be the first statement of the constructor. A later call is an error, [[WB2210]]. When the
derived class has no `MyBase.New` line, the base class needs a constructor that takes no arguments. The compiler
reports a base class without one as [[WB2211]], and the mistake is shown under "Common mistakes".

The base constructor runs first. If it calls an overridden method, the derived version of that method runs before the
field initializers of the derived class. The derived fields still hold their default values at that point. Avoid
calling overridable methods from a constructor.

## Overridable and Overrides

A derived class *overrides* a method of its base class by replacing it with its own version. The base method must be marked `Overridable`,
and the derived method must be marked `Overrides`. Both methods have the same name, the same parameters and the same
return type. When code calls the method, WasBas runs the version for the class of the object, not for the type of the
variable that holds it:

```basic title="Overrides and the class of the object"
Class Animal
    Overridable Function Noise() As String
        Return "..."
    End Function
End Class

Class Dog
    Inherits Animal
    Overrides Function Noise() As String
        Return "woof"
    End Function
End Class

Class Puppy
    Inherits Dog
End Class

Class Bird
    Inherits Animal
    Overrides Function Noise() As String
        Return "tweet"
    End Function
End Class

Sub Speak(a As Animal)
    Print a.Noise()
End Sub

Speak(New Animal())
Speak(New Dog())
Speak(New Puppy())
Speak(New Bird())
Dim pet As Animal = New Puppy()
Print "pet says " & pet.Noise()
```
```output
...
woof
woof
tweet
pet says woof
```

`Speak` receives an `Animal`, and each call prints the sound of the object it was given. `Puppy` does not override
`Noise`, so it uses the version of `Dog`, the nearest base class that has one. The variable `pet` has the type
`Animal`, yet its object is a `Puppy`, and the program prints `woof`.

Overriding is checked by the compiler in both directions:

- `Overrides` needs a base member that is `Overridable` with the same name and parameters, else [[WB2207]].
- A method with the name and parameters of an inherited `Overridable` method must say `Overrides`, else [[WB2208]].

For a property, the override must also have the same accessors. A base property with a `Get` and a `Set` must be
overridden by a property with both. The next program overrides a property. It uses a field `reading`, and the
property `Level` is the one that other code uses:

```basic title="An overridden property"
Class Gauge
    Protected reading As Integer
    Public Overridable Property Level As Integer
        Get
            Return reading
        End Get
        Set(value As Integer)
            reading = value
        End Set
    End Property
End Class

Class CappedGauge
    Inherits Gauge
    Public Overrides Property Level As Integer
        Get
            Return reading
        End Get
        Set(value As Integer)
            If value > 10 Then value = 10
            reading = value
        End Set
    End Property
End Class

Sub Fill(g As Gauge)
    g.Level = 12
    Print "level " & g.Level
End Sub

Fill(New Gauge())
Fill(New CappedGauge())
```
```output
level 12
level 10
```

`Fill` sets `g.Level` to 12. The gauge that is a `CappedGauge` stores only 10, because its `Set` accessor caps the value.

## MyBase

Inside a derived class, `MyBase.Name` calls the version of a method that the base class defines. Unlike an ordinary
call, `MyBase` does not look at the class of the object. It calls the base version directly, and it never reaches a
further derived override. This makes it the right tool for extending a method:

```basic title="Extending a method with MyBase"
Class Shape
    Overridable Function Describe() As String
        Return "shape"
    End Function
End Class

Class Square
    Inherits Shape
    Overrides Function Describe() As String
        Return "square, a " & MyBase.Describe()
    End Function
End Class

Class Labelled
    Inherits Square
    Overrides Function Describe() As String
        Return "[" & MyBase.Describe() & "]"
    End Function
End Class

Dim s As New Labelled
Print s.Describe()
```
```output
[square, a shape]
```

`Labelled.Describe` calls `MyBase.Describe`, which runs the `Square` version. That version calls `MyBase.Describe`, which
runs the `Shape` version. If `Square` wrote `Describe()` without `MyBase`, the call would dispatch to `Labelled` again,
which calls `Square` again, and the program would recurse until it runs out of stack space, runtime error 28.

## Abstract classes

A *MustInherit* class is an abstract class. You cannot create an object from it, but it may hold members that its
derived classes must supply. A member marked `MustOverride` has no body. Each class that inherits from the abstract
class must override every `MustOverride` member, unless that class is also `MustInherit`:

```basic title="An abstract class with a MustOverride member"
MustInherit Class Shape
    Public Label As String
    MustOverride Function Area() As Integer
    Function Info() As String
        Return Label & " area " & Area()
    End Function
End Class

Class Square
    Inherits Shape
    Public Side As Integer
    Overrides Function Area() As Integer
        Return Side * Side
    End Function
End Class

Dim sq As New Square
sq.Label = "square"
sq.Side = 4
Print sq.Info()
Dim s As Shape = sq
Print "as shape " & s.Area()
```
```output
square area 16
as shape 16
```

`Info` is written in `Shape` and calls `Area`, which `Shape` declares without a body. The call runs the `Area` of the
object, the `Square` version, because `Area` is virtual. A variable of type `Shape` holds a `Square`, and calling `Area`
through it runs the same version.

The rules for abstract members are:

- `MustOverride` is allowed only in a `MustInherit` class. Elsewhere it is [[WB2214]].
- A `MustOverride` member has no body, so `Function Area() As Integer` ends with its header.
- A `New` of a `MustInherit` class is [[WB2205]].
- A class that inherits an abstract member and is not `MustInherit` must override it. A missing override is
  [[WB2206]].

## NotInheritable

A class marked `NotInheritable` cannot be a base class. Use it for a class whose behavior must not change through
inheritance:

```basic error=WB2204 title="Inheriting from a NotInheritable class"
NotInheritable Class Vault
End Class

Class SafeVault
    Inherits Vault
End Class
```

The compiler reports the inheritance as [[WB2204]]. A class cannot inherit from itself either, which is [[WB2201]].

## Protected members

A `Protected` member is visible in its own class and in every class that inherits from it, but not in other code. It
lets a base class share a value with its derived classes without making it public:

```basic title="Protected fields"
Class Account
    Protected fee As Integer = 2
    Function Charge(amount As Integer) As Integer
        Return amount + fee
    End Function
End Class

Class Premium
    Inherits Account
    Sub Waive()
        fee = 0
    End Sub
End Class

Dim p As New Premium
p.Waive()
Print "charge " & p.Charge(10)
```
```output
charge 10
```

`Waive` changes `fee`, a field of the base class, and `Charge` reads it through the base class. Code outside the two
classes, such as `p.fee` in the main program, cannot use the field. The mistake is shown under "Common mistakes".

## Casts between classes

An object of a derived class is also an object of its base class. A variable of the base type can therefore hold a
derived object without any conversion. The reverse direction needs a *cast*, and WasBas offers three of them:

- `DirectCast(x, T)` converts `x` to the class `T`. When `x` is not an object of `T`, the program stops with runtime
  error 13, "Type mismatch". `Nothing` stays `Nothing`.
- `TryCast(x, T)` returns `Nothing` when `x` is not an object of `T`. It never stops the program.
- `CType(x, T)` converts with the same check as `DirectCast`. It also converts numbers, and chapter [[types]] describes
  the number conversions.

```basic title="Converting between base and derived classes"
Class Animal
    Public Name As String
End Class

Class Dog
    Inherits Animal
    Function Bark() As String
        Return Name & " barks"
    End Function
End Class

Class Cat
    Inherits Animal
End Class

Dim pet As Animal = New Dog()
pet.Name = "Rex"
Dim dog As Dog = DirectCast(pet, Dog)
Print dog.Bark()
Dim cat As Cat = TryCast(pet, Cat)
Print "cat is nothing: " & (cat Is Nothing)
Dim back As Animal = CType(dog, Animal)
Print "same object: " & (back Is pet)
```
```output
Rex barks
cat is nothing: True
same object: True
```

A wrong `DirectCast` stops the program. The next example has a `Cat` in a variable of type `Animal`, and the cast to
`Dog` fails at run time:

```basic runtime-error=13 title="A DirectCast that fails"
Class Animal
End Class

Class Dog
    Inherits Animal
End Class

Class Cat
    Inherits Animal
End Class

Dim pet As Animal = New Cat()
Print "converting"
Dim dog As Dog = DirectCast(pet, Dog)
Print "not reached"
```
```output
converting
```

The cast fails when the program runs, because the variable holds a `Cat` only at that point. When the static type of
the operand is already unrelated to the target class, for example a variable declared as `Cat` cast to `Dog`, the
compiler reports the cast at compile time instead, as [[WB2132]].

## Testing the class of an object

`TypeOf x Is T` is `True` when `x` is an object of class `T` or of a class that inherits from `T`. It is `False` for
`Nothing`. `x Is y` is a different test: it asks whether two references point to the same object. `TypeOf` checks the
class of an object, and `Is` checks the identity of two references.

```basic title="TypeOf with a class hierarchy"
Class Vehicle
End Class

Class Car
    Inherits Vehicle
End Class

Class Truck
    Inherits Vehicle
End Class

Function Kind(v As Vehicle) As String
    If TypeOf v Is Car Then Return "car"
    If TypeOf v Is Truck Then Return "truck"
    Return "vehicle"
End Function

Print Kind(New Car())
Print Kind(New Truck())
Print Kind(New Vehicle())
Print Kind(Nothing)
```
```output
car
truck
vehicle
vehicle
```

`Kind` tests the more specific classes first. Test a derived class before its base class, because `TypeOf v Is Vehicle`
is also true for a `Car`.

## Common mistakes

### Inherits after a member

`Inherits` must come before every member of the class. Put it after a field, and the compiler reports [[WB1031]]:

```basic error=WB1031 title="Inherits after a member"
Class Animal
End Class

Class Dog
    Public Name As String
    Inherits Animal
End Class
```

Move the `Inherits` line to the top of the class body.

### MyBase.New that is not the first statement

`MyBase.New` runs the base constructor before anything else in the derived constructor. A statement before it is an
error, [[WB2210]]:

```basic error=WB2210 title="MyBase.New after another statement"
Class Animal
    Sub New(name As String)
    End Sub
End Class

Class Dog
    Inherits Animal
    Sub New()
        Print "starting"
        MyBase.New("rex")
    End Sub
End Class
```

### A base class without a constructor without parameters

When a derived constructor does not call `MyBase.New`, WasBas calls the base constructor that takes no arguments. If the
base class has only constructors with parameters, the program has no call to make, and the compiler reports
[[WB2211]]:

```basic error=WB2211 title="No default constructor in the base class"
Class Animal
    Sub New(name As String)
    End Sub
End Class

Class Dog
    Inherits Animal
    Sub New()
        Print "dog"
    End Sub
End Class
```

Add `MyBase.New("rex")` as the first statement, or give `Animal` a constructor with no parameters.

### An override without Overridable in the base class

`Overrides` refers to a base method that is `Overridable`. If the base method is not marked, the compiler reports
[[WB2207]]:

```basic error=WB2207 title="Overrides without Overridable"
Class Animal
    Function Noise() As String
        Return "..."
    End Function
End Class

Class Cat
    Inherits Animal
    Overrides Function Noise() As String
        Return "meow"
    End Function
End Class
```

Mark the base method `Overridable`.

### A method that hides an overridable one

A derived method with the same name and parameters as an `Overridable` base method must say `Overrides`. Without it, the
derived method would hide the base method, and the compiler reports [[WB2208]] to make the intent explicit:

```basic error=WB2208 title="A method without Overrides"
Class Animal
    Overridable Function Noise() As String
        Return "..."
    End Function
End Class

Class Cat
    Inherits Animal
    Function Noise() As String
        Return "meow"
    End Function
End Class
```

Write `Overrides` in front of `Function Noise`.

## Summary

- `Inherits Base` must come first in the body. The derived class has every member of the base class. Its `Private`
  members exist in the object but are not accessible there.
- A constructor calls `MyBase.New` as its first statement, or the base class must have a constructor with no
  parameters. Then the field initializers run, and the body runs last.
- `Overridable` marks a method or property that a derived class may replace. `Overrides` marks the replacement. The
  same name, parameters and return type are required.
- The method that runs is the one of the object's class. `MyBase.Name` calls the base version directly.
- `MustInherit` makes a class abstract, and `MustOverride` members have no body. Every concrete derived class must
  override them.
- `NotInheritable` forbids inheritance. `Protected` members are visible in derived classes only.
- `DirectCast` and `CType` convert to a class with a check and stop with runtime error 13 on a mismatch. `TryCast`
  returns `Nothing` instead. `TypeOf x Is T` tests the class of an object.

The reference entries [[Inherits]] and [[MyBase]] collect the rules of each keyword, and [[DirectCast]] and [[TryCast]]
describe the casts. The entry [[Class]] lists the forms of a class declaration.

## Exercises

1. Write a class `Vehicle` with a field `Speed` and a function `Describe` that returns the speed as text. Derive `Bike`
   from it. Make `Bike` override `Describe` so that it adds the word "bike" in front of the base result, using `MyBase`.
2. Write a `MustInherit` class `Employee` with a `MustOverride` function `Pay` that returns an `Integer`, and a
   `Sub` named `Report` that prints the pay. Derive `Hourly` from it, with a field `Hours` and a pay of 15 per hour.
3. Write two classes `Dog` and `Cat` that both inherit from `Animal`. Make `Animal` have an `Overridable` function
   `Sound` that returns "...". Put the two objects in a `Sub` that takes an `Animal` and prints each sound.
4. Write a class `Account` with a `Protected` field `balance`, starting at 100, and a `Function Total`. Derive `Savings`
   that adds 10 to `balance` in a `Sub Pay`. Print the total after one call of `Pay`.

## Solutions

### Exercise 1

`Bike.Describe` calls the base version and adds a prefix:

```basic title="Solution 1: a bike"
Class Vehicle
    Public Speed As Integer
    Overridable Function Describe() As String
        Return "speed " & Speed
    End Function
End Class

Class Bike
    Inherits Vehicle
    Overrides Function Describe() As String
        Return "bike, " & MyBase.Describe()
    End Function
End Class

Dim b As New Bike
b.Speed = 18
Print b.Describe()
```
```output
bike, speed 18
```

### Exercise 2

The `Report` method of the abstract class calls `Pay`, which the derived class supplies:

```basic title="Solution 2: hourly pay"
MustInherit Class Employee
    MustOverride Function Pay() As Integer
    Sub Report()
        Print "pay " & Pay()
    End Sub
End Class

Class Hourly
    Inherits Employee
    Public Hours As Integer
    Overrides Function Pay() As Integer
        Return Hours * 15
    End Function
End Class

Dim worker As New Hourly
worker.Hours = 8
worker.Report()
```
```output
pay 120
```

### Exercise 3

The `Sub` takes the base type, and the override of each class supplies its sound:

```basic title="Solution 3: sounds"
Class Animal
    Overridable Function Sound() As String
        Return "..."
    End Function
End Class

Class Dog
    Inherits Animal
    Overrides Function Sound() As String
        Return "woof"
    End Function
End Class

Class Cat
    Inherits Animal
    Overrides Function Sound() As String
        Return "meow"
    End Function
End Class

Sub Listen(a As Animal)
    Print a.Sound()
End Sub

Listen(New Dog())
Listen(New Cat())
Listen(New Animal())
```
```output
woof
meow
...
```

### Exercise 4

`Savings` reaches the protected field of `Account` directly:

```basic title="Solution 4: savings"
Class Account
    Protected balance As Integer = 100
    Function Total() As Integer
        Return balance
    End Function
End Class

Class Savings
    Inherits Account
    Sub Pay()
        balance += 10
    End Sub
End Class

Dim s As New Savings
s.Pay()
Print "total " & s.Total()
```
```output
total 110
```
