# WasBas Handbook — Part M8: Part IV, Advanced

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the complete content of Part IV, Advanced, in the approved style of the M4 sample (Part 0 H-18), with every example proven on the interpreter.

**Architecture:** Part 0 §20.3. Each task writes one Markdown file of the handbook, lists it in `manual.json`, builds the text outputs and screenshots without the PDF (`--no-pdf`, M4b B1), runs the manual tests and commits. The last task builds the PDF of the part (H-20). The Markdown below is byte-identical to the files the dry run built and proved; this plan was generated from them by `C:/disposable/wasbas/manual/m5plan/gen-content-plan.mjs`.

**Tech Stack:** Markdown with the handbook extensions (Part 0 §4), `node scripts/wasbas-manual/build.mjs`, Go tests in `internal/wasbas/manual`, Git Bash.

**Files:**
- `documentation/wasbas-manual/en/32-classes.md`: Chapter 32, Classes and objects
- `documentation/wasbas-manual/en/33-inheritance.md`: Chapter 33, Inheritance
- `documentation/wasbas-manual/en/34-interfaces.md`: Chapter 34, Interfaces
- `documentation/wasbas-manual/en/35-enums-operators.md`: Chapter 35, Enums and operators
- `documentation/wasbas-manual/en/36-lambdas.md`: Chapter 36, Lambdas and closures
- `documentation/wasbas-manual/en/37-generics.md`: Chapter 37, Generics
- `documentation/wasbas-manual/en/38-collections.md`: Chapter 38, Collections
- `documentation/wasbas-manual/en/39-exceptions.md`: Chapter 39, Exceptions
- `documentation/wasbas-manual/en/40-performance.md`: Chapter 40, Performance and Limits
- `documentation/wasbas-manual/manual.json`: the part's chapter list
- `ui/wasbas-manual/**`: generated outputs (HTML fragments, JSON, screenshots, `build.json`, and in the last task the PDF)

---

## Part 0 change requests

None.

**Rules for the executor:** apply every File/Edit block with `C:/disposable/wasbas/plan-dryrun/apply-step.mjs`, never by retyping; run each command from the repo root; stop and report on any build error or failing test; commit only with `commit-paths.sh` (Part 0 §14). Other sessions commit to main in the same checkout.

### Task M8-1: Chapter 32, Classes and objects

**Files:**
- Create: `documentation/wasbas-manual/en/32-classes.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `advanced` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 32**

File: `documentation/wasbas-manual/en/32-classes.md`
`````markdown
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
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": []},
```
New:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 32, Classes and objects" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M8-2: Chapter 33, Inheritance

**Files:**
- Create: `documentation/wasbas-manual/en/33-inheritance.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `advanced` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 33**

File: `documentation/wasbas-manual/en/33-inheritance.md`
`````markdown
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
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes"]},
```
New:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 33, Inheritance" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M8-3: Chapter 34, Interfaces

**Files:**
- Create: `documentation/wasbas-manual/en/34-interfaces.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `advanced` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 34**

File: `documentation/wasbas-manual/en/34-interfaces.md`
`````markdown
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
operators, and no `Shared` members. It cannot inherit from another interface, so `Inherits` is not allowed in an
interface. A member that breaks one of these rules is reported as [[WB1031]], and the rules are shown under "Common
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

Remove the `Public`. Interfaces cannot inherit from one another either, so a second interface that begins with
`Inherits` is also reported as [[WB1031]]:

```basic error=WB1031 title="Inherits in an interface"
Interface IPriced
    Function Price() As Integer
End Interface

Interface ISale
    Inherits IPriced
    Function Discount() As Integer
End Interface
```

List the members that the second interface needs, and write them again.

## Summary

- An interface lists members without bodies: `Sub` and `Function` headers, and `Property` lines.
- An interface has no fields, constants, constructors, operators or modifiers, and it cannot inherit from another
  interface.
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
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance"]},
```
New:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance", "34-interfaces"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 34, Interfaces" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M8-4: Chapter 35, Enums and operators

**Files:**
- Create: `documentation/wasbas-manual/en/35-enums-operators.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `advanced` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 35**

File: `documentation/wasbas-manual/en/35-enums-operators.md`
`````markdown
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
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance", "34-interfaces"]},
```
New:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance", "34-interfaces", "35-enums-operators"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 35, Enums and operators" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M8-5: Chapter 36, Lambdas and closures

**Files:**
- Create: `documentation/wasbas-manual/en/36-lambdas.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `advanced` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 36**

File: `documentation/wasbas-manual/en/36-lambdas.md`
`````markdown
---
id: lambdas
title: Lambdas and closures
summary: Write small functions inside expressions, store them in variables and fields, pass them to procedures, and let them remember local variables.
---

A *lambda* is a function that has no name and is written where it is needed. You have already used functions and
procedures, which have a name and a place in the program. A lambda is a value. You can store it in a variable, pass it
to a procedure, return it from a function, or keep it in a field. When a lambda uses a local variable of the procedure
in which it was written, it keeps that variable alive, and such a lambda is called a *closure*. This chapter shows the
types of function values, the forms of lambda, how a lambda gets its parameter types, and the rules for the variables
that a closure captures. Chapter [[procedures]] describes the named `Function` and `Sub`, and chapter [[classes]]
describes the fields and methods that a lambda can use inside a class.

## Function types

A function value has a *function type*, which says how many parameters it takes and what it returns. The type is
written as `Function(T1, T2) As R` for a function that returns a value, and as `Sub(T1, T2)` for a `Sub` that returns
nothing. Each parameter type is written in the parentheses. `Function()` and `Sub()` have no parameters.

A variable of a function type is declared like any other variable. Calling the value uses parentheses after the
variable name, as in `square(7)`. A `Sub` value is called as a statement, as in `shout("hello")`:

```basic title="Storing a function in a variable"
Dim square As Function(Integer) As Integer = Function(n As Integer) n * n
Dim shout As Sub(String) = Sub(s As String) Print s & "!"
Print "square of 7 is " & square(7)
shout("hello")
```
```output
square of 7 is 49
hello!
```

A function value that has not been given a value is `Nothing`. The next program checks for it with `Is Nothing`, and it
shows that two variables can hold the same function value:

```basic title="Function values and Nothing"
Dim twice As Function(Integer) As Integer = Function(v As Integer) v * 2
Dim later As Function(Integer) As Integer
Print "unset " & (later Is Nothing)
later = twice
Print "same " & (later Is twice) & " " & later(6)
```
```output
unset True
same True 12
```

`later` starts as `Nothing`. After the assignment it refers to the same function as `twice`, so `Is` is true. Calling the
value runs the function, and calling a `Nothing` value is a run-time error, which the common mistakes section shows.

Two function types are the same when they have the same parameter types and the same result type. The names of the
parameters do not matter. There is no conversion between different function types, so a value of one type cannot be
given to a variable of another.

## Single-line lambdas

A single-line lambda is one expression for a `Function`, and one statement for a `Sub`:

```syntax
Function(*parameters*) *expression*
Sub(*parameters*) *statement*
```

The lambda extends as far to the right as it can, so it ends at the end of the line or at a comma or closing parenthesis
of the call that contains it. A `Function` lambda gives the value of its expression, and that is its result. The
single-line forms work well for short procedures that a program passes around:

```basic title="Single-line lambdas"
Dim triple As Function(Integer) As Integer = Function(n As Integer) n * 3
Dim report As Sub(String) = Sub(s As String) Print "report: " & s
Print "triple of 4 is " & triple(4)
report("ok")
```
```output
triple of 4 is 12
report: ok
```

## Multi-line lambdas

A longer lambda is written over several lines. A multi-line `Function` gives its result type after the parameters, with
`As`, and ends with `End Function`. A multi-line `Sub` ends with `End Sub`. Within the body, `Return` gives the value
of a `Function`:

```syntax
Function(*parameters*) As *type*
    *statements*
End Function

Sub(*parameters*)
    *statements*
End Sub
```

```basic title="Multi-line lambdas"
Dim distance As Function(Integer, Integer) As Integer = Function(a As Integer, b As Integer) As Integer
    Dim gap As Integer = a - b
    If gap < 0 Then gap = -gap
    Return gap
End Function
Print "distance 3 to 10: " & distance(3, 10)
Print "distance 10 to 3: " & distance(10, 3)

Dim report As Sub(String) = Sub(text As String)
    Print "[" & text & "]"
End Sub
report("done")
```
```output
distance 3 to 10: 7
distance 10 to 3: 7
[done]
```

The body of a lambda may declare its own variables, such as `gap`, and they exist for one call. A lambda body sees the
parameters and the variables of the procedure it is written in, as the closure sections below explain.

## Target typing

A lambda needs a type for each parameter and for its result. When the place where the lambda is written has a function
type, WasBas takes the types from there. The place is called the *target*. A target can be a variable declaration with a
function type, a parameter of a function type, the `Return` of a function whose result is a function type, or an element
of an array with a function element type. With a target, the parameters need no `As`:

```basic title="Lambdas take their types from the target"
Function Apply(op As Function(Integer) As Integer, v As Integer) As Integer
    Return op(v)
End Function

Function Doubler() As Function(Integer) As Integer
    Return Function(n) n * 2
End Function

Dim inc As Function(Integer) As Integer = Function(n) n + 1
Print "inc 4 is " & inc(4)
Print "apply 7 with minus 100: " & Apply(Function(n) n - 100, 7)
Dim d As Function(Integer) As Integer = Doubler()
Print "doubler 21 is " & d(21)
```
```output
inc 4 is 5
apply 7 with minus 100: -93
doubler 21 is 42
```

`inc` gets the type of its variable, `Apply` gets its lambda from the parameter type, and `Doubler` returns its lambda with
the result type of the function. Without a target, every parameter needs `As`. The note below states the full rule.

> [!NOTE]
> A lambda without a target must give the type of every parameter with `As`. A single-line `Function` without a target
> takes the type of its expression as its result. A multi-line `Function` without a target needs `As` for its result.

## Lambdas as callbacks

A procedure may take a function value as a parameter and call it. The parameter is then a *callback*, and the caller
decides what happens. The next program passes a `Sub` to `Repeat`, which calls it three times with the numbers 1, 2 and 3:

```basic title="A callback passed to a procedure"
Sub Repeat(times As Integer, act As Sub(Integer))
    Dim i As Integer
    For i = 1 To times
        act(i)
    Next
End Sub

Dim total As Integer
Dim add As Sub(Integer) = Sub(k) total += k
Repeat(3, add)
Print "total " & total
```
```output
total 6
```

`add` is a `Sub(Integer)`, so `Repeat` can call it with the loop counter. The variable `total` is a module variable, so the
lambda reads and changes it directly.

## Closures

A lambda may use the local variables and the parameters of the procedure in which it is written. Such a variable is
*captured*: it lives on for as long as a lambda refers to it. The procedure and its lambdas share the one variable, so
a change made by either one is seen by the other. Each call of the procedure creates its own variable. The next program
returns a lambda that counts. The function `Counter` is called twice, and each returned lambda keeps its own count:

```basic title="A closure keeps its variables"
Function Counter(start As Integer) As Function() As Integer
    Dim n As Integer = start
    Return Function() As Integer
        n += 1
        Return n
    End Function
End Function

Dim first As Function() As Integer = Counter(10)
Dim second As Function() As Integer = Counter(20)
Print first() & " " & first() & " " & second() & " " & first()
```
```output
11 12 21 13
```

`Counter` creates `n` once for each call. The lambda in the `Return` keeps that `n`, so every call of `first` adds 1 to
the same variable. `second` has its own `n`, which started at 20.

The procedure may also change the variable after the lambda was created. Both see the change:

```basic title="The procedure and its lambda share a variable"
Sub Tally()
    Dim total As Integer
    Dim plus As Sub(Integer) = Sub(v) total += v
    plus(3)
    plus(4)
    Print "total " & total
    total = 100
    plus(1)
    Print "after reset " & total
End Sub

Tally()
```
```output
total 7
after reset 101
```

The lambda adds to `total` from inside, and the procedure reads and writes the same `total`.

## Loops and closures

A `Dim` inside a loop body creates a new variable every time the body runs. A lambda written in that body therefore
captures a different variable on each pass. The counter of a `For` loop, and the variable of a `For Each` loop, is one
variable for the whole loop, so every lambda that captures it sees its final value. The program below puts the loops in
a `Sub`, because the rule applies to local variables only:

```basic title="Each pass gets its own variable"
Function Fetch(f As Function() As Integer) As Integer
    Return f()
End Function

Sub Run()
    Dim fresh(2) As Function() As Integer
    Dim same(2) As Function() As Integer
    Dim i As Integer
    For i = 0 To 2
        Dim k As Integer = i * 10
        fresh(i) = Function() k
        same(i) = Function() i
    Next
    Print "fresh " & Fetch(fresh(0)) & " " & Fetch(fresh(1)) & " " & Fetch(fresh(2))
    Print "same " & Fetch(same(0)) & " " & Fetch(same(2))
End Sub

Run()
```
```output
fresh 0 10 20
same 3 3
```

The `Dim k` runs three times, so there are three variables, and each lambda keeps its own: 0, 10 and 20. The counter `i`
is one variable. After the loop has ended it holds 3, and both `same` lambdas read it at that value.

> [!WARNING]
> Variables at the top level of a module are not captured. A lambda that uses a module variable reads it directly, at
> the time the lambda runs. Put the loop in a `Sub`, as the example does, when every pass must keep its own value.

## Lambdas in instance members

Inside a method of a class, a lambda may use the fields and the methods of the object. It captures `Me`, the object the
method was called on, so the lambda works on that same object later on. The next program creates two lambdas in methods
of an `Account`. They read and change the private `balance` of the account:

```basic title="A lambda in an instance member"
Class Account
    Public Owner As String
    Private balance As Integer
    Sub New(who As String)
        Owner = who
    End Sub
    Function Depositor() As Sub(Integer)
        Return Sub(v) balance += v
    End Function
    Function Reporter() As Function() As String
        Return Function() Owner & " has " & balance
    End Function
End Class

Dim acc As New Account("ann")
Dim pay As Sub(Integer) = acc.Depositor()
Dim report As Function() As String = acc.Reporter()
pay(5)
pay(7)
Print report()
acc.Owner = "bob"
Print report()
```
```output
ann has 12
bob has 12
```

`pay` and `report` keep the account they came from. Changing `Owner` later is seen by the reporter, because it reads the
field each time it runs.

## Function values in fields and collections

A field may have a function type, and a field of a `Sub` type is a *callback slot*. The class calls the callback when it
has one. The class below keeps a `Sub(String)` in the field `OnPress`, and it does nothing when the field is `Nothing`:

```basic title="A callback in a field"
Class Button
    Public Caption As String
    Public OnPress As Sub(String)
    Sub Press()
        Dim act As Sub(String) = OnPress
        If act Is Nothing Then
            Print Caption & " does nothing"
        Else
            act(Caption)
        End If
    End Sub
End Class

Dim runButton As New Button
runButton.Caption = "run"
runButton.Press()
runButton.OnPress = Sub(name As String) Print UCase(name) & "!"
runButton.Press()
```
```output
run does nothing
RUN!
```

The method copies the field into a local variable before it calls the value, so the test and the call read the same
value.

An array may hold function values too. Each element is called separately, and a `For Each` loop calls them one after
another:

```basic title="A table of operations"
Dim ops() As Function(Integer, Integer) As Integer = {Function(a, b) a + b, Function(a, b) a - b, Function(a, b) a * b}
For Each op As Function(Integer, Integer) As Integer In ops
    Print "7 and 3: " & op(7, 3)
Next
```
```output
7 and 3: 10
7 and 3: 4
7 and 3: 21
```

The array literal takes its element type from the declared array, which is the target of each lambda. Chapter [[arrays]]
describes arrays, and [[For]] describes `For Each`.

## No AddressOf

WasBas has no `AddressOf` operator for passing a named procedure. To pass a procedure by its name, write a lambda that
calls it. The lambda `Function(a, b) Compare(a, b)` passes the procedure `Compare` with the same effect. The keyword
`AddressOf` itself is not supported and is reported as [[WB4001]].

## Common mistakes

### A parameter without a type and without a target

A lambda that is not given a target, and whose parameter has no `As`, has no type for that parameter. The compiler
reports it as [[WB2217]]:

```basic error=WB2217 title="A parameter with no type"
Dim twice = Function(n) n * 2
```

Write `Function(n As Integer) n * 2`, or declare the variable with its function type.

### A Sub value used inside an expression

A `Sub` does not return a value, so a call of a `Sub` value cannot be part of an expression. The compiler reports it as
[[WB2005]]:

```basic error=WB2005 title="A Sub value used as a value"
Dim shout As Sub(String) = Sub(s As String) Print s
Print shout("hi")
```

Call the `Sub` as a statement, as in `shout("hi")`, or write a `Function` if the caller needs a value.

### A lambda that captures a ByRef parameter

A lambda cannot use a parameter that is passed `ByRef`, because the lambda may outlive the call. The compiler reports
the use as [[WB2218]]:

```basic error=WB2218 title="A lambda with a ByRef parameter"
Sub Count(ByRef total As Integer)
    Dim bump As Sub() = Sub() total += 1
    bump()
End Sub

Dim n As Integer
Count(n)
```

Copy the value into a local variable first, or pass the value by `ByVal`.

### Parameters of a lambda are always ByVal

A lambda's parameters are passed by value. A `ByRef` or `Optional` parameter in a lambda, or a `ParamArray` parameter,
is not supported, and the compiler reports it as [[WB4001]]:

```basic error=WB4001 title="A ByRef parameter in a lambda"
Dim addOne As Sub(Integer) = Sub(ByRef n As Integer) n += 1
```

Declare the parameter without `ByRef`, and return the new value from a `Function` if the caller needs it.

### Calling a function value that is Nothing

A function variable that holds `Nothing` cannot be called. The call stops the program with runtime error 91, "Object
variable not set", and the output before it stays:

```basic runtime-error=91 title="Calling a function value that is Nothing"
Dim twice As Function(Integer) As Integer = Function(v As Integer) v * 2
Dim later As Function(Integer) As Integer
later = twice
Print "twice 4 is " & later(4)
later = Nothing
Print "before"
Print later(1)
Print "after"
```
```output
twice 4 is 8
before
```

Test for `Nothing` with `Is Nothing` before calling a value that may be unset, as the callback example does.

## Summary

- A function type is written `Function(T1, ...) As R` or `Sub(T1, ...)`. A variable of such a type holds a function value
  that is `Nothing` until it is assigned.
- A single-line lambda is one expression or statement. A multi-line lambda ends with `End Function` or `End Sub`.
- A lambda takes the types of its parameters from the target: a variable declaration, a parameter, a `Return` or an array
  element of a function type.
- A lambda that uses a local variable or a parameter captures it. The procedure and the lambda share the variable.
- A `Dim` in a loop body creates a new variable on each pass. The `For` counter is one variable for the whole loop.
- A lambda in an instance member captures `Me`, so it can use the fields and methods of the object.
- Lambda parameters are `ByVal`. A lambda cannot use a `ByRef` parameter of the procedure around it.
- A `Sub` value cannot be used inside an expression. Calling a function value that is `Nothing` is runtime error 91.

The reference entries [[Function]] and [[Sub]] describe the named procedures, and the lambda forms appear in both.

## Exercises

1. Write a function `Twice(op As Function(Integer) As Integer, v As Integer) As Integer` that applies `op` two times.
   Pass the lambda `Function(n) n + 3` and the value 1, and print the result.
2. Write a `Sub Visit(xs() As Integer, act As Sub(Integer))` that calls `act` with every element of `xs`. Use it with a
   lambda that adds each element to a module variable `sum`, and print `sum` for the array 4, 5 and 6.
3. Write a function `MakeAdder(amount As Integer) As Function(Integer) As Integer` that returns a lambda adding `amount`.
   Create one adder for 5 and one for 10, and print the results of both for the number 1.
4. In a `Sub`, create three lambdas in a loop, each returning the square of its counter. Declare the square with `Dim`
   inside the loop, and print the three results.

## Solutions

### Exercise 1

The function calls `op` once on the result of the first call:

```basic title="Solution 1: applying a function twice"
Function Twice(op As Function(Integer) As Integer, v As Integer) As Integer
    Return op(op(v))
End Function

Dim add3 As Function(Integer) As Integer = Function(n) n + 3
Print "twice: " & Twice(add3, 1)
```
```output
twice: 7
```

### Exercise 2

The lambda adds to the module variable, and the procedure calls it once per element:

```basic title="Solution 2: visiting elements"
Dim sum As Integer

Sub Visit(xs() As Integer, act As Sub(Integer))
    Dim i As Integer
    For i = 0 To UBound(xs)
        act(xs(i))
    Next
End Sub

Dim add As Sub(Integer) = Sub(v) sum += v
Dim nums() As Integer = {4, 5, 6}
Visit(nums, add)
Print "sum " & sum
```
```output
sum 15
```

### Exercise 3

Each call of `MakeAdder` creates its own `amount`, so the two adders do not interfere:

```basic title="Solution 3: adders"
Function MakeAdder(amount As Integer) As Function(Integer) As Integer
    Return Function(n) n + amount
End Function

Dim add5 As Function(Integer) As Integer = MakeAdder(5)
Dim add10 As Function(Integer) As Integer = MakeAdder(10)
Print "1 + 5 = " & add5(1) & ", 1 + 10 = " & add10(1)
```
```output
1 + 5 = 6, 1 + 10 = 11
```

### Exercise 4

The `Dim sq` in the loop body gives each lambda its own square:

```basic title="Solution 4: squares from a loop"
Sub Squares()
    Dim funcs(2) As Function() As Integer
    Dim i As Integer
    For i = 1 To 3
        Dim sq As Integer = i * i
        funcs(i - 1) = Function() sq
    Next
    Dim first As Function() As Integer = funcs(0)
    Dim second As Function() As Integer = funcs(1)
    Dim third As Function() As Integer = funcs(2)
    Print "squares " & first() & " " & second() & " " & third()
End Sub

Squares()
```
```output
squares 1 4 9
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance", "34-interfaces", "35-enums-operators"]},
```
New:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance", "34-interfaces", "35-enums-operators", "36-lambdas"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 36, Lambdas and closures" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M8-6: Chapter 37, Generics

**Files:**
- Create: `documentation/wasbas-manual/en/37-generics.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `advanced` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 37**

File: `documentation/wasbas-manual/en/37-generics.md`
`````markdown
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
> QBasic has no generic procedures. Visual Basic .NET writes them with the same `(Of T)` syntax as WasBas, but it also lets you add constraints with `As`. WasBas has no constraints, as the section on limits explains.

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

- **No constraints.** Writing `As` after a type parameter, as in `Of T As Integer`, is a syntax error, [[WB1010]]. A type parameter can stand for any type, and the body is checked for each type that is used, as the previous section explains.
- **No generic interfaces and no generic TYPE values.** Writing `(Of T)` after the name of an `Interface` or of a `Type` is a syntax error, [[WB1012]]. Only `Class`, `Sub` and `Function` take type parameters.
- **No generic methods.** A method of a class cannot declare its own type parameters, so `Sub Put(Of T)(item As T)` inside a class is [[WB1031]]. Calling a method with a type argument, as in `bag.Has(Of Integer)(3)`, is [[WB4001]], "Generic methods". A class can have type parameters, and its methods then use them.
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

### A method with its own type parameters

A method of a class cannot have type parameters. The class may have type parameters, and its methods use them, as `Box` does above. The next class puts `(Of T)` on a method, and the compiler reports [[WB1031]]:

```basic error=WB1031 title="A method with its own type parameter"
Class Bag
    Private items As Integer
    Sub Put(Of T)(item As T)
        items += 1
    End Sub
End Class
```

Move the type parameter to the class: `Class Bag(Of T)` with `Sub Put(item As T)`.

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
- WasBas has no constraints, no generic interfaces, no generic TYPE values and no generic methods.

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
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance", "34-interfaces", "35-enums-operators", "36-lambdas"]},
```
New:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance", "34-interfaces", "35-enums-operators", "36-lambdas", "37-generics"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 37, Generics" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M8-7: Chapter 38, Collections

**Files:**
- Create: `documentation/wasbas-manual/en/38-collections.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `advanced` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 38**

File: `documentation/wasbas-manual/en/38-collections.md`
`````markdown
---
id: collections
title: Collections
summary: Store groups of values in List, Map, Set, Queue and Stack, walk them with For Each, sort them, and use the Vec2 and Vec3 types.
---

Most programs keep groups of values: the scores of a game, the rooms of a map, the names of the players who joined, the jobs waiting for a printer. A *collection* holds such a group and gives you operations on it. WasBas ships five collections in its prelude, which are ordinary generic classes written in WasBas itself: `List(Of T)` for items in a row, `Map(Of K, V)` for values that you look up by a key, `Set(Of T)` for items that appear only once, `Queue(Of T)` for first in, first out work, and `Stack(Of T)` for last in, first out work. The prelude also has two small value types, `Vec2` and `Vec3`, for points and directions.

You use every collection without writing an import. The examples of this chapter declare collections with `Dim … As New`, as chapter [[classes]] describes for any class. The collections are generic, so chapter [[generics]] explains the `(Of T)` in their names. Each collection keeps its items in the order in which you added them, so a program that walks a collection gets the same order every time.

## Why collections

Suppose a program needs the scores of five players. Without a collection, you need five variables and five statements that do the same thing to each. A `List` keeps the scores in one object, and a loop works on all of them:

```basic title="Five scores in one list"
Dim scores As New List(Of Integer)
Dim player As Integer
For player = 1 To 5
    scores.Add(player * 10)
Next
Print "players " & scores.Count & ", last score " & scores(4)
```
```output
players 5, last score 50
```

`scores.Add` puts a value at the end of the list, and `scores.Count` tells you how many values the list holds. `scores(4)` reads the item at index 4, and indexes start at 0, as in an array. The sections below describe each collection, its members, and what it costs.

## Lists

A `List(Of T)` holds any number of items of type `T`. Its items have positions, starting at 0, and the list grows as you add items. The members of `List(Of T)` are:

| Member | What it does |
|---|---|
| [[List.Add]](item) | adds item at the end |
| [[List.Insert]](index, item) | puts item at index and moves the later items one place up; index may be the Count, which adds at the end |
| [[List.Item]](index) | reads or writes the item at index; `list(index)` is the same as `list.Item(index)` |
| [[List.Count]] | the number of items |
| [[List.RemoveAt]](index) | removes the item at index |
| [[List.Remove]](item) | removes the first item equal to item and returns True, or returns False when no item is equal |
| [[List.RemoveAll]](match) | calls the test match on every item in order, removes each item for which it is True, and returns how many it removed |
| [[List.Contains]](item) | True when an item is equal to item |
| [[List.IndexOf]](item) | the index of the first item equal to item, or -1 |
| [[List.Sort]](compare) | sorts the items with a comparison function, described below |
| [[List.ToArray]] | a new array with the items, starting at index 0 |
| [[List.Clear]] | removes every item |

The next program uses most of them. Each line of output shows what one member did:

```basic title="Adding, inserting, searching and removing"
Dim scores As New List(Of Integer)
scores.Add(70)
scores.Add(85)
scores.Add(90)
scores.Insert(0, 60)
Print "count " & scores.Count & ", first " & scores(0) & ", last " & scores(scores.Count - 1)
Dim total As Integer
For Each score As Integer In scores
    total += score
Next
Print "total " & total
Print "contains 85: " & scores.Contains(85)
Print "index of 90: " & scores.IndexOf(90)
scores.RemoveAt(1)
Print "after RemoveAt(1): " & scores(1)
Print "removed 70: " & scores.Remove(70)
Print "items " & scores.Count
```
```output
count 4, first 60, last 90
total 305
contains 85: True
index of 90: 3
after RemoveAt(1): 85
removed 70: False
items 3
```

`Insert(0, 60)` puts 60 in front of the other items. The list then holds 60, 70, 85 and 90. `RemoveAt(1)` removes the item at index 1, which is 70, so the item at index 1 is now 85. `Remove(70)` looks for 70 among the remaining items, does not find it, and returns False.

Copying the items into an array takes one call, and `Clear` empties the list. The copy is independent of the list afterwards:

```basic title="Copying to an array and clearing a list"
Dim letters As New List(Of String)
letters.Add("a")
letters.Add("b")
letters.Add("c")
Dim copy() As String = letters.ToArray()
Print "array holds " & (UBound(copy) + 1) & " items, first " & copy(0)
letters.Clear()
Print "list now has " & letters.Count & " items"
Print "copy upper bound " & UBound(copy)
```
```output
array holds 3 items, first a
list now has 0 items
copy upper bound 2
```

`ToArray` returns an array whose first index is 0, so the upper bound of a three-item array is 2. The `Clear` call does not change `copy`.

### Sorting a list

`Sort` takes a *comparison function*. The function receives two items, `p` and `q`, and returns an Integer:

- a negative number when `p` comes before `q`;
- 0 when the two items are equal;
- a positive number when `p` comes after `q`.

Sorting in ascending order returns `p - q`, and sorting in descending order returns `q - p`. The lambda passed to `Sort` takes its parameter types from `Sort`, so the parameters need no `As`. The next program sorts both ways and then removes the young ages with `RemoveAll`:

```basic title="Sorting and filtering with a comparison"
Dim ages As New List(Of Integer)
For Each age As Integer In {34, 12, 58, 7, 23}
    ages.Add(age)
Next
ages.Sort(Function(p, q) p - q)
Print "ascending: " & ages(0) & " " & ages(1) & " " & ages(2) & " " & ages(3) & " " & ages(4)
ages.Sort(Function(p, q) q - p)
Print "descending: " & ages(0) & " " & ages(1) & " " & ages(2) & " " & ages(3) & " " & ages(4)
Dim removed As Integer = ages.RemoveAll(Function(a) a < 18)
Print "removed " & removed & ", left " & ages.Count
```
```output
ascending: 7 12 23 34 58
descending: 58 34 23 12 7
removed 2, left 3
```

`RemoveAll` calls its test once for each item, in order, and keeps the items for which the test is False. It returns the number of items that it removed.

Strings have no subtraction, so a comparison of two strings needs a longer function. Write it on several lines and store it in a variable of the function type first, then pass the variable to `Sort`:

```basic title="Sorting words with a multi-line comparison"
Dim words As New List(Of String)
words.Add("pear")
words.Add("fig")
words.Add("apple")
Dim byText As Function(String, String) As Integer = Function(p As String, q As String) As Integer
    If p < q Then Return -1
    If p > q Then Return 1
    Return 0
End Function
words.Sort(byText)
Print "sorted: " & words(0) & ", " & words(1) & ", " & words(2)
```
```output
sorted: apple, fig, pear
```

`Sort` is *stable*: items that compare as equal keep the order they had before the sort. The next program has two items with the key 1 and two with the key 2, and it prints them in the order that the sort leaves them:

```basic title="Sorting keeps equal items in their order"
Class Note
    Public Key As Integer
    Public Tag As String
    Sub New(k As Integer, t As String)
        Key = k
        Tag = t
    End Sub
End Class

Dim notes As New List(Of Note)
notes.Add(New Note(2, "a"))
notes.Add(New Note(1, "b"))
notes.Add(New Note(2, "c"))
notes.Add(New Note(1, "d"))
notes.Sort(Function(p, q) p.Key - q.Key)
For Each item As Note In notes
    Print item.Key & item.Tag
Next
```
```output
1b
1d
2a
2c
```

The two items with key 1 come out as `b` then `d`, the order in which they were added. The same holds for the two with key 2.

## Maps

A `Map(Of K, V)` stores a value for each key. A key is of type `K`, and a value is of type `V`. You write a value with `map(key) = value`, and you read it with `map(key)`. A map keeps each key once: writing a value for a key that is already there replaces the old value, and it does not add a second entry.

| Member | What it does |
|---|---|
| [[Map.Item]](key) | reads or writes the value of key; reading a key that is not in the map is runtime error 9 |
| [[Map.Count]] | the number of entries |
| [[Map.ContainsKey]](key) | True when key has a value |
| [[Map.GetOrDefault]](key, fallback) | the value of key, or fallback when key is not in the map |
| [[Map.Remove]](key) | removes the entry of key and returns True, or returns False when key is not in the map |
| [[Map.Keys]] | a new list with the keys, in insertion order |
| [[Map.Values]] | a new list with the values, in the same order as the keys |
| [[Map.Clear]] | removes every entry |

The next program stores stock counts by name and reads them back:

```basic title="Looking up values by key"
Dim stock As New Map(Of String, Integer)
stock("apple") = 12
stock("pear") = 5
stock("apple") = 9
Print "apples: " & stock("apple")
Print "plums: " & stock.GetOrDefault("plum", 0)
Print "has pear: " & stock.ContainsKey("pear")
Print "removed pear: " & stock.Remove("pear")
Print "removed pear again: " & stock.Remove("pear")
stock("pear") = 7
Dim names As List(Of String) = stock.Keys()
For Each name As String In names
    Print name & " = " & stock(name)
Next
Print "entries: " & stock.Count
Dim amounts As List(Of Integer) = stock.Values()
Print "amounts: " & amounts(0) & " " & amounts(1)
stock.Clear()
Print "after Clear: " & stock.Count
```
```output
apples: 9
plums: 0
has pear: True
removed pear: True
removed pear again: False
apple = 9
pear = 7
entries: 2
amounts: 9 7
after Clear: 0
```

The second write to `"apple"` replaced 12 with 9 and kept the entry where it was. `Remove` deleted `"pear"`, so the later write `stock("pear") = 7` added it again. A key that is added again goes to the end of the insertion order, after every key that was still there.

Reading a key that is not in the map is an error, and it is not the same as `GetOrDefault`. `stock("plum")` stops the program with runtime error 9, and `GetOrDefault` returns the fallback. Use `ContainsKey` first when a missing key is a normal case.

> [!TIP]
> Put a value in a map with `map(key) = value`, and change it with `map(key) += 1`. Both forms work on a `Map(Of String, Integer)`, as the counter in the exercises shows.

## Sets

A `Set(Of T)` holds each item once. Adding an item that is already in the set does nothing, and the operation tells you so: `Add` returns True when it added the item and False when the item was already there.

| Member | What it does |
|---|---|
| [[Set.Add]](item) | adds item; returns True when the item was new |
| [[Set.Contains]](item) | True when item is in the set |
| [[Set.Remove]](item) | removes item; returns True when it was there |
| [[Set.Count]] | the number of items |
| [[Set.ToList]] | a new list with the items, in insertion order |
| [[Set.Clear]] | removes every item |

The next program records the towns that a traveller visits, and it reports each visit as new or repeated:

```basic title="Sets keep one copy of each item"
Dim visited As New Set(Of String)
Dim trail As String
For Each town As String In {"Oslo", "Rome", "Oslo", "Lima", "Rome"}
    If visited.Add(town) Then
        trail &= " new:" & town
    Else
        trail &= " again:" & town
    End If
Next
Print "trail" & trail
Print "towns: " & visited.Count
Print "Lima seen: " & visited.Contains("Lima")
Print "removed Rome: " & visited.Remove("Rome")
Dim names As List(Of String) = visited.ToList()
Print "left: " & names(0) & " " & names(1)
visited.Clear()
Print "after Clear: " & visited.Count
```
```output
trail new:Oslo new:Rome again:Oslo new:Lima again:Rome
towns: 3
Lima seen: True
removed Rome: True
left: Oslo Lima
after Clear: 0
```

`If visited.Add(town)` tests the result of `Add` directly, so the program needs no separate `Contains` call. Use the form that reads best in your program.

## Queues and stacks

A `Queue(Of T)` serves its items in the order in which they came in: the first item added is the first item removed. A `Stack(Of T)` removes the item that it added last. Both are small, and both have the same kinds of members.

| Member | Queue | Stack |
|---|---|---|
| add an item | [[Queue.Enqueue]](item) puts item at the back | [[Stack.Push]](item) puts item on the top |
| take an item | [[Queue.Dequeue]] removes and returns the front item | [[Stack.Pop]] removes and returns the top item |
| look at the next item | [[Queue.Peek]] returns the front item without removing it | [[Stack.Peek]] returns the top item without removing it |
| size | [[Queue.Count]] | [[Stack.Count]] |
| empty | [[Queue.Clear]] | [[Stack.Clear]] |

Taking an item from an empty queue or stack is runtime error 5 (Illegal function call), and the next section shows it. The program below uses both collections:

```basic title="First in, first out and last in, first out"
Dim waiting As New Queue(Of String)
waiting.Enqueue("ann")
waiting.Enqueue("ben")
waiting.Enqueue("cy")
Print "next: " & waiting.Peek() & ", waiting: " & waiting.Count
Print "served: " & waiting.Dequeue()
Print "served: " & waiting.Dequeue()
waiting.Clear()
Print "left after Clear: " & waiting.Count
Dim plates As New Stack(Of Integer)
plates.Push(1)
plates.Push(2)
plates.Push(3)
Print "top: " & plates.Peek()
Print "took: " & plates.Pop()
Print "took: " & plates.Pop()
Print "left: " & plates.Count
plates.Clear()
Print "left after Clear: " & plates.Count
```
```output
next: ann, waiting: 3
served: ann
served: ben
left after Clear: 0
top: 3
took: 3
took: 2
left: 1
left after Clear: 0
```

`Peek` looks at the item that the next `Dequeue` or `Pop` would take, and it leaves the item in place.

> [!QBASIC]
> QBasic has no queues and no stacks in its language. Programs there keep an array and an index of their own, which WasBas allows too (chapter [[arrays]]). The prelude classes do that work for you, and they check for an empty collection.

## Walking through a collection

`For Each` runs its body once for each item of a collection, in order. A `List` is walked directly:

```basic title="For Each over a list"
Dim crew As New List(Of String)
crew.Add("Ada")
crew.Add("Grace")
For Each who As String In crew
    Print who & " has " & Len(who) & " letters"
Next
```
```output
Ada has 3 letters
Grace has 5 letters
```

`Map` and `Set` cannot be walked directly. A `Map` gives its keys with [[Map.Keys]] and its values with [[Map.Values]], and a `Set` gives its items with [[Set.ToList]]. Each of those is a `List`, so `For Each` works on it. A `Queue` and a `Stack` have no `For Each` form either, because they hide their storage. Take items out of them with `Dequeue` or `Pop` instead.

The walk and the body must agree on the type of the variable. `For Each who As String In crew` declares the variable as a `String`, and an item of another type is converted to it or is a compile error, as chapter [[loops]] explains for every `For Each`.

## Equality and hashing

Some members compare items, and some look keys up. `Contains`, `IndexOf` and `Remove` on a list compare items for equality, and `Map` and `Set` compare keys in the same way. A `Map` or a `Set` also *hashes* its keys, which means it computes a number from each key to find the place where the key is stored. The rules are as follows.

| Kind of value | Two values are equal when |
|---|---|
| `Integer`, `Long`, `Single`, `Double`, `Boolean`, `String` | they hold the same value; the value 0 and the value -0 of a `Double` are equal |
| enum | they name the same member |
| class object, array, function value | they are the same object, as with `Is` |
| `TYPE` value, such as `Vec2` | their fields are equal, or the type's own `Operator =` says so |

A key of a `Map` and an item of a `Set` must be hashable. The hashable types are `Integer`, `Long`, `Single`, `Double`, `Boolean`, `String` and enums. A class, a `TYPE` such as `Vec2`, an array or a function value is not hashable, and the compiler reports the mistake as [[WB2301]], as the common mistakes section shows.

The next program uses a `Double` key with two values that are equal. The result of `zero * 0` is -0, and it is the same key as 0:

```basic title="Double keys: 0 and -0 are one key"
Dim byValue As New Map(Of Double, String)
Dim zero As Double = -1
zero = zero * 0
byValue(0.5) = "half"
byValue(zero) = "zero"
Print "keys: " & byValue.Count & ", value at 0: " & byValue(0)
```
```output
keys: 2, value at 0: zero
```

The second write did not add a key. It replaced nothing, because 0.5 is a different key, so it added the key -0 that is equal to 0. Reading `byValue(0)` finds that entry. Floating-point values are compared exactly, so the sum 0.1 + 0.2 is not the same key as 0.3.

## Costs

The costs below describe how the work grows with the number of items *n*. They come from the way the prelude classes store their items. Costs are a guide for choosing a collection, and they are not measurements of the browser.

| Operation | Cost | Why |
|---|---|---|
| `List.Add`, `Stack.Push`, `Queue.Enqueue` | constant on average | the storage grows by about doubling, so the copying happens rarely |
| `List.Item`, `List.Count`, `Map.Count`, `Set.Count` | constant | the position or the count is stored |
| `List.Insert`, `List.RemoveAt` | proportional to *n* | the later items each move one place |
| `List.Contains`, `List.IndexOf`, `List.Remove` | proportional to *n* | the items are compared one by one from the start |
| `List.RemoveAll` | proportional to *n* | one pass over the items |
| `List.Sort` | proportional to *n* × log *n* | a stable merge sort that uses a second array of the same size |
| `Map` and `Set` reads, writes, `Add`, `Contains`, `Remove` | constant on average | the hash picks a short chain of entries; a `String` key takes time in proportion to its length |
| `Map.Keys`, `Map.Values`, `Set.ToList`, `List.ToArray` | proportional to *n* | each builds a new collection |
| `Queue.Dequeue`, `Queue.Peek`, `Stack.Pop`, `Stack.Peek` | constant | the front or the top is stored at a known place |

Two rules follow from the table. A `List` is fast at the end and slow in the middle, so a loop that calls `RemoveAt(0)` on a long list takes time in proportion to the square of its length. A `Queue` takes its items from the front in constant time. Asking for `Keys()` inside a loop that tests `Count` builds a new list in every pass, so compute the keys once before the loop.

## Choosing a collection

| You need | Use |
|---|---|
| items in an order, and access by position | `List(Of T)` |
| a value for each key, and lookup by key | `Map(Of K, V)` |
| to know whether an item is present, with each item once | `Set(Of T)` |
| items served in the order they came | `Queue(Of T)` |
| the most recent item first, and undo-like work | `Stack(Of T)` |

## Vec2 and Vec3

`Vec2` and `Vec3` are value types for points, directions and speeds in two or three dimensions. Each has the fields `X` and `Y`, and `Vec3` also has `Z`. A `Vec2` value is a `TYPE`, so an assignment copies it and a procedure that receives it gets its own copy. The reference entries [[Vec2]] and [[Vec3]] describe each member in full. This section shows the common ones.

| Member | What it does |
|---|---|
| [[Vec2.Length]] and [[Vec3.Length]] | the distance from the origin |
| [[Vec2.Normalized]] and [[Vec3.Normalized]] | a vector with the same direction and length 1; the zero vector stays zero |
| [[Vec2.Dot]] and [[Vec3.Dot]] | the dot product of two vectors, a `Double` |
| [[Vec3.Cross]] | the cross product of two `Vec3` values, a vector at right angles to both |

The operators work on the vectors as expected. `+` and `-` combine two vectors, `-` on one vector negates it, `*` and `/` scale a vector by a `Double`, and `=` and `<>` compare two vectors. Multiplication works in both orders, so `3 * a` and `a * 3` are the same. The next program uses the members and the operators:

```basic title="Vectors with members and operators"
Dim a As Vec2 = Vec2(3, 4)
Dim b As Vec2 = Vec2(1, -2)
Print "length " & a.Length()
Print "dot " & a.Dot(b)
Dim plus As Vec2 = a + b
Dim minus As Vec2 = a - b
Print "sum " & plus.X & "," & plus.Y & "; diff " & minus.X & "," & minus.Y
Dim doubled As Vec2 = a * 2
Dim halved As Vec2 = a / 2
Print "scaled " & doubled.X & "," & doubled.Y & "; half " & halved.X & "," & halved.Y
Dim negated As Vec2 = -a
Dim tripled As Vec2 = 3 * a
Print "negated " & negated.X & "," & negated.Y & "; tripled " & tripled.X & "," & tripled.Y
Print "same " & (a = Vec2(3, 4)) & ", differ " & (a <> b)
Dim up As Vec2 = Vec2(0, 5)
Dim unit As Vec2 = up.Normalized()
Print "unit " & unit.Y
```
```output
length 5
dot -5
sum 4,2; diff 2,6
scaled 6,8; half 1.5,2
negated -3,-4; tripled 9,12
same True, differ True
unit 1
```

The `Double` results print without a fraction when the fraction is 0, as `5` and `1` do above. A `Vec3` works in the same way, and `Cross` is the member that a `Vec2` does not have:

```basic title="The cross product of two Vec3 values"
Dim x As Vec3 = Vec3(1, 0, 0)
Dim y As Vec3 = Vec3(0, 1, 0)
Dim z As Vec3 = x.Cross(y)
Print "cross " & z.X & "," & z.Y & "," & z.Z
Print "dot of Vec3 " & z.Dot(Vec3(0, 0, 2))
```
```output
cross 0,0,1
dot of Vec3 2
```

A `Vec2` or a `Vec3` can be an item of a `List`, and `Contains` and `IndexOf` compare the vectors with their `=` operator:

```basic title="Vectors in a list"
Dim points As New List(Of Vec2)
points.Add(Vec2(1, 2))
points.Add(Vec2(3, 4))
Print "found (3, 4): " & points.Contains(Vec2(3, 4))
Print "index of (1, 2): " & points.IndexOf(Vec2(1, 2))
Dim moved As Vec2 = points(1) + Vec2(1, 1)
Print "moved: " & moved.X & "," & moved.Y
```
```output
found (3, 4): True
index of (1, 2): 0
moved: 4,5
```

A `Vec2` cannot be a key of a `Map` or an item of a `Set`, because a `TYPE` is not hashable. Use a `String` or an `Integer` key that stands for the point, such as `"3,4"` or the index of the point in a list.

## Common mistakes

### A key that is not in the map

Reading a missing key stops the program with runtime error 9, "Subscript out of range". The output before the error stays:

```basic runtime-error=9 title="Reading a key that is not in the map"
Dim ages As New Map(Of String, Integer)
ages("ann") = 31
Print "ann is " & ages("ann")
Print "bob is " & ages("bob")
Print "never"
```
```output
ann is 31
```

Check the key with `ContainsKey` first, or read it with `GetOrDefault` and a fallback value, as the map example above does with `"plum"`.

### An empty queue

Taking an item from an empty `Queue` or `Stack` stops the program with runtime error 5, "Illegal function call". Test `Count` before the take:

```basic runtime-error=5 title="Taking from an empty queue"
Dim jobs As New Queue(Of String)
jobs.Enqueue("wash")
Print "took " & jobs.Dequeue()
Print "took " & jobs.Dequeue()
Print "never"
```
```output
took wash
```

A loop that takes items until the collection is empty tests `Count > 0` at the top, as the `Do While` loop in the exercises does.

### For Each over a set

A `Set` has a `Count` but no way to read an item by its position, so `For Each` cannot walk it directly. The compiler reports [[WB2129]]:

```basic error=WB2129 title="Walking a set with For Each"
Dim tags As New Set(Of String)
tags.Add("red")
For Each tag As String In tags
    Print tag
Next
```

Walk `tags.ToList()` instead, which gives a `List` with the same items in insertion order.

### A class as a key

A class object is not hashable, so a `Map` or a `Set` of class objects is an error. The compiler reports [[WB2301]] at the declaration, because the error is inside the instance of the `Map` class for the key type:

```basic error=WB2301 title="A class as a Map key"
Class Cell
    Public Row As Integer
End Class

Dim seen As New Map(Of Cell, Boolean)
```

Use a `List(Of Cell)` when you need the objects themselves, and a key such as the row number, which is an `Integer`, when you need a lookup.

## Summary

- `List(Of T)` keeps items in a row, with positions starting at 0. Its members add, insert, remove, search, sort and copy the items.
- `Sort` takes a comparison function that returns a negative number, 0 or a positive number. The sort is stable.
- `Map(Of K, V)` stores one value for each key. Reading a missing key is runtime error 9, so test it with `ContainsKey` or read it with `GetOrDefault`.
- `Set(Of T)` keeps each item once. `Add` returns True when the item is new.
- `Queue(Of T)` serves items first in, first out. `Stack(Of T)` removes the item it added last. Taking from an empty one is runtime error 5.
- `For Each` walks a `List`, and the `Keys()`, `Values()` and `ToList()` results of the others.
- Map keys and set items must be numbers, Booleans, strings or enums. A class or a `TYPE` in that place is [[WB2301]].
- `Vec2` and `Vec3` are value types with `Length`, `Normalized`, `Dot`, `Cross` and the usual operators.

## Exercises

1. Create a `List(Of Integer)` with the values 5, 3, 8 and 1. Sort it in ascending order with a comparison function and print each item on its own line with `For Each`.
2. Count the distinct letters of the word "mississippi". Add each letter to a `Set(Of String)`, using `Mid` to take one letter at a time, and print the number of distinct letters and the first letter that was added.
3. Use a `Map(Of String, Integer)` to count how often each word of the list {"the", "cat", "and", "the", "hat"} occurs. Print the count of "the" and the count of "dog", which occurs 0 times.
4. Simulate a print queue. Enqueue the jobs "report", "letter" and "photo". Take the jobs one by one and print "printing" and the job's name. Print the number of jobs that are left at the end.
5. Push the words "one", "two" and "three" onto a `Stack(Of String)`. Pop them all and print the words on one line, in the order in which they are popped.
6. Write a function `Longest(points As List(Of Vec2)) As Double` that returns the greatest length of the vectors in the list. Print the result for the points (3, 4), (1, 1) and (0, 6).

## Solutions

### Exercise 1

The comparison `p - q` sorts the numbers in ascending order:

```basic title="Solution 1: sorting five numbers"
Dim nums As New List(Of Integer)
nums.Add(5)
nums.Add(3)
nums.Add(8)
nums.Add(1)
nums.Sort(Function(p, q) p - q)
For Each n As Integer In nums
    Print n
Next
```
```output
 1
 3
 5
 8
```

### Exercise 2

The set keeps the letters once, in the order in which they were first added:

```basic title="Solution 2: distinct letters"
Dim word As String = "mississippi"
Dim letters As New Set(Of String)
Dim first As String
Dim i As Integer
For i = 1 To Len(word)
    Dim ch As String = Mid(word, i, 1)
    If letters.Add(ch) And first = "" Then first = ch
Next
Print "distinct letters: " & letters.Count
Print "first letter: " & first
```
```output
distinct letters: 4
first letter: m
```

Note that `letters.Add(ch) And first = ""` calls `Add` in every pass. The `And` operator does not stop early, and `first` is set only once, in the first pass.

### Exercise 3

The map adds 1 to the count of each word. `GetOrDefault` gives 0 for a word that has not been counted yet:

```basic title="Solution 3: counting words"
Dim counts As New Map(Of String, Integer)
For Each word As String In {"the", "cat", "and", "the", "hat"}
    counts(word) = counts.GetOrDefault(word, 0) + 1
Next
Print "the: " & counts("the")
Print "dog: " & counts.GetOrDefault("dog", 0)
```
```output
the: 2
dog: 0
```

### Exercise 4

The queue serves its items in the order in which they were added, and `Count` shows how many are left:

```basic title="Solution 4: a print queue"
Dim printer As New Queue(Of String)
printer.Enqueue("report")
printer.Enqueue("letter")
printer.Enqueue("photo")
Do While printer.Count > 0
    Print "printing " & printer.Dequeue()
Loop
Print "jobs left: " & printer.Count
```
```output
printing report
printing letter
printing photo
jobs left: 0
```

### Exercise 5

The stack gives the words back in the reverse order of the pushes:

```basic title="Solution 5: a stack of words"
Dim words As New Stack(Of String)
words.Push("one")
words.Push("two")
words.Push("three")
Dim row As String
Do While words.Count > 0
    If row <> "" Then row &= " "
    row &= words.Pop()
Loop
Print row
```
```output
three two one
```

### Exercise 6

The function keeps the greatest length it has seen so far. The lengths are 5, about 1.41 and 6, so the result is 6:

```basic title="Solution 6: the longest vector"
Function Longest(points As List(Of Vec2)) As Double
    Dim best As Double
    For Each p As Vec2 In points
        If p.Length() > best Then best = p.Length()
    Next
    Return best
End Function

Dim pts As New List(Of Vec2)
pts.Add(Vec2(3, 4))
pts.Add(Vec2(1, 1))
pts.Add(Vec2(0, 6))
Print "longest " & Longest(pts)
```
```output
longest 6
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance", "34-interfaces", "35-enums-operators", "36-lambdas", "37-generics"]},
```
New:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance", "34-interfaces", "35-enums-operators", "36-lambdas", "37-generics", "38-collections"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 38, Collections" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M8-8: Chapter 39, Exceptions

**Files:**
- Create: `documentation/wasbas-manual/en/39-exceptions.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `advanced` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 39**

File: `documentation/wasbas-manual/en/39-exceptions.md`
`````markdown
---
id: exceptions
title: Exceptions
summary: Catch runtime errors and your own exceptions with Try, Catch, When and Finally, throw exceptions with Throw, and learn which errors cannot be caught.
---

A program that is correct in every case still meets errors that it cannot prevent: a file is missing, a list is empty, a number is divided by zero. An *exception* is the way a program receives such an error at the place where it can deal with it, instead of stopping. A `Try` block runs statements that may fail. A `Catch` block runs when the statements fail, and a `Finally` block runs in every case, whether the statements failed or not. You raise your own exceptions with `Throw`, and you can define your own kinds of exception as classes.

This chapter covers the `Try`, `Catch`, `When`, `Finally` and `Throw` statements, the prelude classes `Exception` and `RuntimeError`, and the errors that no `Catch` can receive. Chapter [[errors]] describes the error messages that the runtime shows when no handler exists, and chapter [[classes]] describes the classes that the custom exceptions of this chapter are built from. The runtime errors that a `Try` block receives are the numbers that the chapter [[errors]] lists.

## Why exceptions

Without exceptions, a program checks every step that can fail. The next program divides numbers from a list, and it skips the zero by testing it first:

```basic title="Checking before the division"
Dim values() As Integer = {4, 0, 2}
Dim i As Integer
For i = 0 To 2
    If values(i) = 0 Then
        Print "skip zero"
    Else
        Print 12 \ values(i)
    End If
Next
```
```output
 3
skip zero
 6
```

That works because the program knows which value is dangerous. When the danger is hidden in a called procedure, a test in the caller is not enough. An exception lets the failure travel up to a `Catch` that knows what to do.

## Try and Catch

A `Try` block holds the statements that may fail. A `Catch` clause follows it and names the kind of exception it receives:

```syntax
Try
    *statements*
Catch *name* As RuntimeError
    *statements*
End Try
```

When a statement in the `Try` block fails, the rest of the block is skipped and the `Catch` block runs. The next program divides by zero inside the `Try` block, and the `Catch` block reports it:

```basic title="Catching a division by zero"
Dim d As Integer
Try
    Print "before"
    Print 10 \ d
    Print "never printed"
Catch e As RuntimeError
    Print "caught " & e.Number & ": " & e.Message
End Try
Print "after the Try"
```
```output
before
caught 11: Division by zero
after the Try
```

The statement `Print 10 \ d` raised runtime error 11. The `Catch` clause received the error as the variable `e`, which has the type `RuntimeError`. The program then continued after `End Try`. The statement `Print "never printed"` did not run.

`RuntimeError` is a class from the prelude. It has a `Number`, which is the runtime error number, and a `Message`, which is the text of the error. Both are read-only.

### A Catch without a name

A `Catch` may leave out the name and the type. It then receives every exception, and it cannot read the exception. Use it only when the handler does not need the details:

```basic title="A Catch that does not name the exception"
Dim d As Integer
Try
    Print 10 \ d
Catch
    Print "something went wrong"
End Try
```
```output
something went wrong
```

## Your own exceptions

A class that inherits `Exception` is a custom exception. The prelude class `Exception` has the read-only property `Message`, and a `Sub New` that takes the message. Your class calls `MyBase.New` with the message, and then it can be thrown:

```basic title="A custom exception class"
Class BadInput
    Inherits Exception
    Sub New(text As String)
        MyBase.New(text)
    End Sub
End Class

Sub Check(n As Integer)
    If n < 0 Then Throw New BadInput("negative: " & n)
    Print "ok " & n
End Sub

Try
    Check(4)
    Check(-2)
    Print "never printed"
Catch e As BadInput
    Print "caught " & e.Message
End Try
```
```output
ok 4
caught negative: -2
```

`Throw New BadInput("negative: " & n)` creates the exception and throws it. The `Catch e As BadInput` clause receives only exceptions of the class `BadInput`, or of a class that inherits from it.

A `Catch` clause receives its exception when the type of the exception matches the type of the clause. The types are tested in the order in which the clauses are written. A `Catch e As Exception` clause after the others receives every exception that the earlier clauses did not, because each class inherits from `Exception`.

## Several Catch clauses and When

A `Try` block may have several `Catch` clauses. Each one has a type. The first clause whose type matches receives the exception. A `When` condition adds a test that the exception must also pass. The next program has two clauses for runtime errors, and it sends the errors to different handlers:

```basic title="Two Catch clauses with When"
Function Describe(n As Integer) As String
    Dim d As Integer
    Dim q As Integer
    Dim a(1) As Integer
    Try
        If n = 1 Then q = 10 \ d
        If n = 2 Then a(5) = 1
        Return "fine"
    Catch e As RuntimeError When e.Number = 11
        Return "division by zero"
    Catch e As RuntimeError
        Return "runtime error " & e.Number
    End Try
End Function

Print Describe(0)
Print Describe(1)
Print Describe(2)
```
```output
fine
division by zero
runtime error 9
```

Calling `Describe(2)` raised runtime error 9 inside the `Try` block. The first clause has a `When` test that fails for number 9, so the second clause receives the error. The `Return` statements in the handlers end the function, and the `Finally` section of the next example shows how a `Return` interacts with the clean-up code.

> [!QBASIC]
> QBasic has `ON ERROR GOTO` and `RESUME`, which run code at a label after an error. WasBas uses `Try`, `Catch` and `End Try` instead, and the handler is a block of statements, not a jump to a label. Code in the `Catch` block continues after `End Try`.

## Finally

A `Finally` block runs after the `Try` block, whether the block finished, failed or left early with `Exit`, `Continue` or `Return`. It is the place for clean-up, such as closing a file or resetting a counter. The next program runs the clean-up in each of three cases:

```basic title="Finally runs on every path"
Dim trace As String
Function Early(n As Integer) As Integer
    Try
        If n > 0 Then Return n * 2
        trace &= "[body]"
    Finally
        trace &= "[fin " & n & "]"
    End Try
    Return -1
End Function

Dim r As Integer
r = Early(3)
Print r & " " & trace
trace = ""
r = Early(0)
Print r & " " & trace
```
```output
6 [fin 3]
-1 [body][fin 0]
```

With `n = 3`, the `Return` runs first, and the `Finally` block runs before the function returns the value 6. With `n = 0`, the body runs to its end, then the `Finally` block runs, and the statement after `End Try` returns -1.

A `Finally` block may not leave with a `Return`, `Exit` or `Continue` statement. The compiler reports [[WB2404]] for that, as the common mistakes section shows.

The next example shows `Finally` with a `Try` block that is left by `Continue For`. The loop still runs the clean-up for each pass:

```basic title="Finally with Continue and Exit"
Dim trace As String
Dim i As Integer
For i = 1 To 5
    Try
        If i = 2 Then Continue For
        If i = 4 Then Exit For
        trace &= "<" & i & ">"
    Finally
        trace &= "f" & i
    End Try
Next
Print trace & " i=" & i
```
```output
<1>f1f2<3>f3f4 i=4
```

Pass 2 ran its clean-up before `Continue For` moved to the next pass. Pass 4 ran its clean-up before `Exit For` left the loop, so `i` is 4 after the loop.

## Nested handlers and Throw

An exception that no handler in the current procedure receives travels up to the caller. The procedure's `Finally` blocks run on the way, and the caller's `Catch` clauses are tried. A bare `Throw` inside a `Catch` block raises the same exception again, so the outer handler gets the original error:

```basic title="Rethrowing to an outer handler"
Sub Inner()
    Dim d As Integer
    Print 1 \ d
End Sub

Sub Middle()
    Try
        Inner()
    Catch e As RuntimeError
        Print "middle saw " & e.Number
        Throw
    End Try
End Sub

Try
    Middle()
Catch e As RuntimeError
    Print "outer saw " & e.Message
End Try
```
```output
middle saw 11
outer saw Division by zero
```

`Throw` without an expression is allowed only inside a `Catch` block. Outside one, the compiler reports [[WB2402]].

`Throw` with an expression raises any object of a class that inherits `Exception`. The next program creates the exception with `New` and checks that the program recovered from the first error:

```basic title="Throw with a new exception"
Dim attempts As Integer
Try
    attempts += 1
    Throw New Exception("first try failed")
Catch e As Exception
    Print e.Message & " after " & attempts & " attempt"
End Try
```
```output
first try failed after 1 attempt
```

`Exception` is the base class of every exception, so a `Catch e As Exception` clause receives the program's own exceptions and the runtime errors alike. A runtime error is a `RuntimeError`, which inherits from `Exception`.

### Throwing an empty variable

A `Throw` of an object variable that holds nothing raises runtime error 91, "Object variable not set", so the error is a runtime error and a `RuntimeError` clause receives it:

```basic title="Throwing Nothing"
Dim none As Exception
Try
    Throw none
Catch e As RuntimeError
    Print "error " & e.Number & " " & e.Message
End Try
```
```output
error 91 Object variable not set
```

## Errors that cannot be caught

Some errors stop the program at once. No `Catch` clause receives them, and a `Finally` block does not run. These errors are:

- error 7, "Out of memory", which a string of more than 16,777,216 code units raises, and other allocations that do not fit;
- error 28, "Out of stack space", for a recursion that goes too deep;
- the `End` and `Stop` statements, which end the program on purpose;
- the limits of the run, such as the step count and the time limit of the host, which are described in chapter [[performance]].

Because a `Catch` clause cannot receive these errors, do not write a `Try` block around a loop that might use all the memory and rely on a handler. Limit the size of the data instead.

## Uncaught exceptions

When an exception reaches the top of the program with no handler, the program stops with the error. For a `RuntimeError` the error is the runtime error number, and for your own exception the error is number 1000. The following program stops after a `Finally` block has run:

```basic runtime-error=1000 title="An exception nobody catches"
Sub Launch(code As Integer)
    Try
        Print "countdown " & code
        If code > 2 Then
            Print "abort"
            Throw New Exception("launch aborted")
        End If
    Finally
        Print "pad cleared"
    End Try
End Sub

Launch(1)
Launch(3)
Print "never printed"
```
```output
countdown 1
pad cleared
countdown 3
abort
pad cleared
```

The statement `Print "never printed"` did not run. The `Finally` block ran in both calls, and then the exception stopped the program with error 1000 at the `Throw` line.

> [!NOTE]
> The text of the message that the IDE shows for error 1000 can differ from the headless run. The program stops either way, and the error number is the same.

## Common mistakes

### An empty Try

A `Try` must have a `Catch` clause or a `Finally` block. A `Try` with neither has nothing to do, and the compiler reports [[WB1013]]:

```basic error=WB1013 title="A Try with no Catch and no Finally"
Dim d As Integer
Try
    Print 10 \ d
End Try
```

Add a `Catch` clause, or a `Finally` block when the statements need clean-up only.

### A Throw of a class that is not an exception

`Throw` raises objects of classes that inherit `Exception`. A class that does not inherit it is not an exception, and the compiler reports [[WB2401]]:

```basic error=WB2401 title="Throwing a class that is not an exception"
Class Oops
    Public Note As String
End Class

Throw New Oops()
```

Write `Inherits Exception` in the class, and call `MyBase.New` in its constructor.

### A bare Throw outside a Catch

A `Throw` with no expression rethrows the exception that the `Catch` block is handling. Outside a `Catch` block there is nothing to rethrow, and the compiler reports [[WB2402]]:

```basic error=WB2402 title="A bare Throw outside a Catch"
Print "start"
Throw
```

### A Return inside a Finally

A `Finally` block may not leave the procedure. The `Return` below would replace the value of the `Try` block, so the compiler reports [[WB2404]]:

```basic error=WB2404 title="A Return inside a Finally block"
Function Value() As Integer
    Try
        Return 1
    Finally
        Return 2
    End Try
End Function
```

Move the clean-up out of the `Finally` block, or keep the value in a variable and return it after `End Try`.

### A When test that does not match

A `When` test that is False for the error leaves the `Catch` clause unused, and the error travels on. The next program divides by zero, and its handler is for error 9 only. The error is not handled, so the program stops with error 11:

```basic runtime-error=11 title="A When test that does not match"
Dim d As Integer
Try
    Print "dividing"
    Print 10 \ d
Catch e As RuntimeError When e.Number = 9
    Print "index problem"
End Try
Print "never printed"
```
```output
dividing
```

Catch only the errors you can handle, and give a handler a `When` test that says which errors it handles. A handler that catches everything and does nothing hides the cause of the error.

### An error inside the Finally block

An error raised inside a `Finally` block is not caught by the `Catch` clauses of the same `Try`. Keep the clean-up block short and free of operations that can fail.

## Summary

- `Try` holds the statements that may fail. A `Catch` clause receives the exception when its type matches, and a `When` condition adds a test.
- `RuntimeError` is the class of runtime errors, with the read-only properties `Number` and `Message`.
- A class that inherits `Exception` is a custom exception. Its constructor calls `MyBase.New` with the message.
- `Finally` runs on every path out of its `Try` block, including `Exit`, `Continue` and `Return`. It may not leave with `Return`, `Exit` or `Continue`.
- `Throw` raises an exception. A bare `Throw` inside a `Catch` rethrows the exception that the handler received.
- Errors 7 and 28, and the `End` and `Stop` statements, cannot be caught. An uncaught custom exception stops the program with error 1000.

## Exercises

1. Write a function `SafeDiv(a As Integer, b As Integer) As String` that returns the quotient as text, or the text "undefined" when `b` is zero, using a `Try` block and a `Catch` clause. Print the results for 12 and 4, and for 12 and 0.
2. Write a custom exception class `TooLarge` that inherits `Exception`. Write a `Sub Store(n As Integer)` that throws `TooLarge` with the message "too large: " followed by n when n is greater than 100, and otherwise prints "stored". Call `Store` with 5 and 500 inside a `Try` block with a `Catch` clause for `TooLarge`.
3. Write a `Function Lookup(i As Integer) As Integer` that reads an element of a 3-element array with the index `i`, and returns -1 when the index is outside the array. Use a `Try` block with a `Catch` clause for `RuntimeError` that uses a `When` test for error 9. Print the results for index 1 and index 7.
4. Write a `Finally` block that prints "cleanup" and runs when a `For` loop leaves early with `Exit For`. Use the loop from 1 to 10, and exit when the loop variable is 3. Print the loop variable after the loop.
5. Write a program that calls a `Sub` which divides by zero, catches the error in the `Sub` with a `Catch` clause that prints the number, and then rethrows the error with a bare `Throw`. In the caller, catch it again and print "main saw" with the number.

## Solutions

### Exercise 1

The `Try` block returns the quotient. The `Catch` clause returns the fallback:

```basic title="Solution 1: a safe division"
Function SafeDiv(a As Integer, b As Integer) As String
    Try
        Return "" & (a \ b)
    Catch e As RuntimeError
        Return "undefined"
    End Try
End Function

Print SafeDiv(12, 4)
Print SafeDiv(12, 0)
```
```output
3
undefined
```

The `&` operator joins the number to an empty string, so the text has no leading space.

### Exercise 2

The `Sub` throws only when the number is too large. The caller catches the exception and prints its message:

```basic title="Solution 2: a custom exception"
Class TooLarge
    Inherits Exception
    Sub New(text As String)
        MyBase.New(text)
    End Sub
End Class

Sub Store(n As Integer)
    If n > 100 Then Throw New TooLarge("too large: " & n)
    Print "stored"
End Sub

Try
    Store(5)
    Store(500)
Catch e As TooLarge
    Print e.Message
End Try
```
```output
stored
too large: 500
```

### Exercise 3

The `When` test matches only error 9, which is the index error. Any other runtime error stays uncaught, as the common mistakes section explains:

```basic title="Solution 3: a lookup with a fallback"
Dim items(2) As Integer

Function Lookup(i As Integer) As Integer
    Try
        Return items(i)
    Catch e As RuntimeError When e.Number = 9
        Return -1
    End Try
End Function

items(0) = 10
items(1) = 20
items(2) = 30
Print Lookup(1)
Print Lookup(7)
```
```output
 20
-1
```

### Exercise 4

The `Finally` block runs when `Exit For` leaves the loop. The loop variable keeps the value 3 after the loop:

```basic title="Solution 4: clean-up on Exit For"
Dim i As Integer
For i = 1 To 10
    Try
        If i = 3 Then Exit For
    Finally
        Print "cleanup"
    End Try
Next
Print "stopped at " & i
```
```output
cleanup
cleanup
cleanup
stopped at 3
```

Passes 1 and 2 ran the clean-up and continued. Pass 3 ran the clean-up when `Exit For` left the loop, so the clean-up ran three times.

### Exercise 5

The `Sub` catches the error, prints its number, and rethrows it. The caller receives it and prints its own message:

```basic title="Solution 5: rethrowing to the caller"
Sub Divide()
    Dim d As Integer
    Try
        Print 1 \ d
    Catch e As RuntimeError
        Print "sub saw " & e.Number
        Throw
    End Try
End Sub

Try
    Divide()
Catch e As RuntimeError
    Print "main saw " & e.Number
End Try
```
```output
sub saw 11
main saw 11
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance", "34-interfaces", "35-enums-operators", "36-lambdas", "37-generics", "38-collections"]},
```
New:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance", "34-interfaces", "35-enums-operators", "36-lambdas", "37-generics", "38-collections", "39-exceptions"]},
```

- [ ] **Step 3: Build without the PDF**

```bash
node scripts/wasbas-manual/build.mjs --no-pdf
```
Expected: exit 0. New graphics examples get a `screenshot` line. `pending link` lines are expected until the targets exist; any other `wasbas-manual:` error line is a failure: stop and report it.

- [ ] **Step 4: Run the manual tests**

```bash
go test ./internal/wasbas/manual -count=1
```
Expected: `ok`. `TestFresh` may log that the PDF is stale (B1); that is expected until the part ends.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 39, Exceptions" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

### Task M8-9: Chapter 40, Performance and Limits

**Files:**
- Create: `documentation/wasbas-manual/en/40-performance.md`
- Modify: `documentation/wasbas-manual/manual.json` (the `advanced` line)
- Generated: changed and new files under `ui/wasbas-manual/`

- [ ] **Step 1: Write chapter 40**

File: `documentation/wasbas-manual/en/40-performance.md`
`````markdown
---
id: performance
title: Performance and Limits
summary: Learn how WasBas compiles programs to WebAssembly, what the build profiles change, which operations are fast or slow, and which limits stop a program.
---

A WasBas program is not interpreted line by line in the browser. The compiler turns it into WebAssembly, a compact binary format that the browser runs at close to native speed. The same program runs in the headless service too, and there it is interpreted from an intermediate form. This chapter explains what happens between your source file and the running code, which build profile you should choose, which operations cost more than others, and which limits stop a program that runs too long or uses too much.

Most programs need none of this. Write clear code first, then measure. Come back to this chapter when a loop is slow, a string grows too large, or a program stops with a limit. The collection costs in chapter [[collections]] and the cost of generic instances in chapter [[generics]] are the parts of the language where the choice of structure matters most.

## From source to WebAssembly

Compilation has four steps, and each one leaves its result for the next:

1. The parser reads the source text and builds a syntax tree. Errors such as [[WB1013]] are reported here.
2. The checker, called sema, resolves names, types and generic instances. Errors such as [[WB2301]] are reported here.
3. The lowering step turns the checked program into an intermediate representation, called IR. Exception handling, loops and procedure calls become IR operations.
4. The code generator turns the IR into WebAssembly. The result is a module that the browser instantiates.

Before code generation, an optimizer may improve the IR. It has four passes only: constant folding (`constfold`), copy propagation (`copyprop`), dead code elimination (`dce`) and simplification of the control flow (`simplifycfg`). The optimizer does not unroll loops, inline procedures or change the layout of data. A program that the optimizer changes runs the same statements in the same order, and it has the same results.

The headless service, which runs programs for tests and for the command-line tools, does not produce WebAssembly. It compiles the IR at level 1 and runs it in an interpreter. The results are the same, but the interpreter is slower than the browser, and its limits are stricter.

## Build profiles

A build profile sets how the compiler treats a program. The profile labels that the editor shows are Debug, IDE and Release. The differences are these:

| Profile | Target | Optimizer | Fuel checks | Names kept | Use it for |
|---|---|---|---|---|---|
| Debug | WebAssembly | off | on | yes | finding the cause of a wrong result |
| IDE | WebAssembly | on | on | yes | everyday editing and running; the default |
| Release | WebAssembly | on | off | no | a finished program that runs fast |

*Fuel checks* are counters that the compiled code updates at each loop back-edge and at each entry into a recursive procedure. When the counter runs out, the program stops with a limit error. Fuel checks protect the browser from a program that never ends, and they cost a little time in every pass. Release leaves them out, so a Release program that loops forever keeps running until the page stops it. Test a program in IDE before you choose Release.

*Names kept* means that the compiled module carries the names of procedures and variables, so the debugger can show them. Debug and IDE keep the names, and Release drops them, which makes the module smaller.

Debug does not optimize, so every operation runs as you wrote it. Use Debug when you want the statements to behave exactly as written while you trace a wrong result, and IDE or Release when you want speed.

> [!QBASIC]
> QBasic has no build profiles. Its programs run in one mode, and the profiles of this chapter are specific to WasBas.

## Integers, Longs and Doubles

The integer types have a fixed size, and an operation that goes beyond the size wraps around. `Integer` is 32 bits, so the largest value is 2147483647, and adding 1 gives -2147483648. `Long` is 64 bits, and `Double` is a 64-bit floating-point number. Arithmetic on `Integer` and `Long` is fast, because the processor does it in one step. Arithmetic on `Double` is also fast, but its results are approximate.

The next program adds 1 to the largest `Integer`. Nothing stops the addition, so the value wraps:

```basic title="Integer arithmetic wraps around"
Dim x As Integer = 2147483647
x = x + 1
Print x
```
```output
-2147483648
```

The option `Option Checked On` changes the wrap into an error. The next program does the same addition with the option on, and the program stops with runtime error 6, "Overflow":

```basic runtime-error=6 title="Checked arithmetic raises an error"
Option Checked On
Dim x As Integer = 2147483647
Print "before"
x = x + 1
Print x
```
```output
before
```

The option adds a check to the integer operations. Use it while you test a program, and leave it off when the wrapping is the intended result. A `Long` holds larger values, and it is the type to choose for totals that may grow large:

```basic title="A Long holds the larger sum"
Dim big As Long = 2147483647
big = big + 1
Print big
```
```output
 2147483648
```

## Loops and procedure calls

A loop costs one check of its condition and one jump for each pass. A procedure call costs the call and the copy of its arguments. A `ByVal` parameter that is a `TYPE` value is copied when the procedure starts, so a large `TYPE` passed by value in a loop costs a copy on every call. Pass such a value `ByRef` when the procedure does not change it and the copy is not needed.

The next program sums the numbers from 1 to 100000 with a `Long`. The loop runs 100000 passes, and the sum is kept in a `Long` so that it does not wrap:

```basic title="A loop that sums a hundred thousand numbers"
Dim total As Long
Dim i As Long
For i = 1 To 100000
    total += i
Next
Print total
```
```output
 5000050000
```

The sum is the formula n times n+1 divided by 2, which gives 5000050000 for n = 100000. The loop does the same work in both the browser and the headless service, so a loop of this size completes quickly in either.

Recursion costs a call for each level. The interpreter has a limit on the depth of nested calls, and deep recursion stops with error 28. A loop that does the same work usually needs no more memory and runs without the depth limit.

## Strings

A string is a sequence of characters, and its length is limited, as the next section explains. Joining two strings with `&` creates a new string and copies both parts into it. A loop that adds one character to a string at the end copies the whole string in every pass, so the total work grows with the square of the length. The next program builds a string of 1000 characters, one at a time, and prints its length:

```basic title="Building a string in a loop"
Dim s As String
Dim i As Integer
For i = 1 To 1000
    s = s & "a"
Next
Print Len(s)
```
```output
 1000
```

For a few hundred characters, the copy costs nothing you would notice. For many thousands, collect the pieces in a `List(Of String)` and join them once at the end, as the exercises show.

The limit of a string is 16,777,216 code units. A concatenation that would make a longer string stops the program with error 7, "Out of memory". Error 7 cannot be caught, as chapter [[exceptions]] explains. Keep the text that you build well below the limit.

## Collections

The costs of the prelude collections are in the table of chapter [[collections]]. The most important rule is that a `List` is fast when you add or remove at its end, and slow when you insert or remove in front of its items. A loop that calls `RemoveAt(0)` on a list of ten thousand items moves almost fifty million items in total. Use a `Queue` when items leave from the front.

A `Map` or a `Set` is fast for lookups by key, but a `String` key takes time in proportion to its length, because the key must be read in full. Keys that are short numbers are the fastest choice.

`Keys()`, `Values()`, `ToList()` and `ToArray()` build a new collection each time they are called. Calling `Keys()` in the test of a loop builds a list in every pass. Store the result in a variable before the loop.

## Generic instances

Each list of type arguments makes a separate copy of a generic class or procedure, as chapter [[generics]] explains. A generic class used with ten different types has ten copies of its code. The copies make the program larger, but they do not make it slower. A generic procedure used with one type is as fast as an ordinary procedure.

The compiler limits how deeply generic instances may nest. An instance that creates an instance that creates an instance, and so on, stops at 16 levels, and the compiler reports [[WB5009]] at the place where the chain goes too deep.

## Limits

A program may not run forever, and it may not use all the memory of the host. The limits below are the ones that a program can reach. Their values are the defaults, and the host may set them differently.

| Limit | Default | What happens |
|---|---|---|
| steps in the interpreter | 50,000,000 | the program stops with a limit error |
| time of a headless run | 5 seconds | the run stops |
| time of an interpreter run | 10 seconds | the run stops |
| output of a headless run | 1 MiB | the run stops |
| depth of nested calls | 10,000 | error 28, "Out of stack space" |
| code units in a string | 16,777,216 | error 7, "Out of memory" |
| source files in a project | 200 | the project is refused |
| size of the source of a project | 2 MiB | the project is refused |
| characters in one source line | 10,000 | the line is refused |
| nesting of blocks | 256 | the source is refused |
| nesting of expressions | 512 | the source is refused |
| nesting of generic instances | 16 | [[WB5009]] |

In the browser, the fuel checks of Debug and IDE stop a loop that never ends. The stop is an error that cannot be caught, the same as the limits above. Release has no fuel checks, so a loop that never ends runs until the page is closed or the host stops it.

The headless service stops a program by counting steps in the interpreter, and by the time of the run. A program that is close to 50 million steps is close to the limit, and a change of a few lines can push it over. Test a long-running program with the headless service before you rely on it in a larger program.

> [!NOTE]
> The limit values are the defaults of the compiler and the service. They may change between versions. Read the reference topic for the version you use if a program stops at a limit that this table does not list.

## What is fast and what is slow

The following list gives the rough order of the costs. The most expensive items come first.

- A string that is built by repeated concatenation, or a list whose front is removed in a loop: the cost grows with the square of the size.
- A collection operation that scans all its items, such as `Contains` on a list: the cost grows with the size.
- A `Map` or `Set` lookup by a `String` key: the cost depends on the length of the key.
- Arithmetic on integers and doubles, and loops over arrays: each pass is a few steps.
- A call of a procedure with a small argument: a few steps.

When a program is slow, look for the first item in the list above. Changing a list to a map, or a string build to a list join, is often the whole fix.

## Common mistakes

### A loop that never ends in Release

A Release build has no fuel checks. A loop whose condition never becomes false runs until the page is stopped. Test a program in IDE, which keeps the checks, before you choose Release.

### A string that outgrows its limit

Building a string without a check on its length can reach the limit, and the program then stops with error 7. The limit cannot be caught, so the handler never runs. Keep the string small, or split the work into several strings.

### Relying on integer wrap-around by accident

Integer arithmetic wraps, and it does so silently unless the option `Option Checked On` is set. A total that grows past 2147483647 becomes negative without a warning. Use `Long` for totals that may grow large.

## Summary

- WasBas compiles a program through a syntax tree, a checker, an intermediate representation and an optimizer to WebAssembly. The headless service interprets the intermediate form instead.
- The optimizer has four passes: constant folding, copy propagation, dead code elimination and control-flow simplification.
- Debug runs without an optimizer and with fuel checks, IDE is the default, and Release has no fuel checks and no names.
- Integer arithmetic wraps around. `Option Checked On` turns an overflow into runtime error 6.
- A string that is built by concatenation in a loop costs more with each pass, and its length is limited to 16,777,216 code units.
- The limits are the step count, the time of a run, the output size, the depth of calls, the size of strings and the size of the source.

## Exercises

1. Sum the numbers from 1 to 100000 in a `Long`, but add only the even numbers. Print the sum. Hint: use `Step 2` in the `For` loop, starting at 2.
2. Show that an `Integer` product wraps: print 65536 times 65536. The result is 2 to the power of 32, which does not fit in an `Integer`.
3. Build a string of 500 copies of the letter "x" with a loop and print its length. Then build the same text by collecting 500 copies in a `List(Of String)` and joining them with a loop, and print its length too.
4. Count the prime numbers below 100 with a loop and trial division, and print the count. A number is prime when no number from 2 up to its square root divides it.
5. Move a `Vec2` point 4 times by the velocity `Vec2(0.5, 0.25)` and print its X and Y values. Use a loop and the `+` operator.

## Solutions

### Exercise 1

The loop starts at 2 and steps by 2, so it visits only the even numbers. The sum of the even numbers up to 100000 is 50000 times 50001, which is 2500050000:

```basic title="Solution 1: the sum of the even numbers"
Dim total As Long
Dim i As Long
For i = 2 To 100000 Step 2
    total += i
Next
Print total
```
```output
 2500050000
```

### Exercise 2

The product 2 to the power of 32 wraps to 0, because the low 32 bits of the product are all zero:

```basic title="Solution 2: an Integer product that wraps"
Dim p As Integer = 65536 * 65536
Print p
```
```output
 0
```

### Exercise 3

Both loops build the same text. The first concatenates the letter in each pass, and the second collects the pieces in a list and joins them at the end:

```basic title="Solution 3: concatenation and a list join"
Dim s As String
Dim i As Integer
For i = 1 To 500
    s = s & "x"
Next
Print "by concatenation: " & Len(s)

Dim parts As New List(Of String)
For i = 1 To 500
    parts.Add("x")
Next
Dim joined As String
For i = 0 To parts.Count - 1
    joined = joined & parts(i)
Next
Print "by list: " & Len(joined)
```
```output
by concatenation: 500
by list: 500
```

The join in the second part still concatenates, so this exercise shows the form of the code, not a speed gain for 500 items. The gain appears for many thousands of items, where the list avoids the repeated copies of the first loop.

### Exercise 4

Each candidate is tested against the primes up to its square root. The primes below 100 are 25 in number:

```basic title="Solution 4: counting primes below 100"
Dim count As Integer
Dim n As Integer
Dim d As Integer
Dim prime As Boolean
For n = 2 To 99
    prime = True
    For d = 2 To n - 1
        If d * d > n Then Exit For
        If n Mod d = 0 Then
            prime = False
            Exit For
        End If
    Next
    If prime Then count += 1
Next
Print "primes below 100: " & count
```
```output
primes below 100: 25
```

### Exercise 5

Each pass adds the velocity to the point. Four passes move the point by (2, 1):

```basic title="Solution 5: moving a point"
Dim point As Vec2 = Vec2(0, 0)
Dim velocity As Vec2 = Vec2(0.5, 0.25)
Dim i As Integer
For i = 1 To 4
    point = point + velocity
Next
Print point.X & "," & point.Y
```
```output
2,1
```
`````

- [ ] **Step 2: List it in the manual**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance", "34-interfaces", "35-enums-operators", "36-lambdas", "37-generics", "38-collections", "39-exceptions"]},
```
New:
```json
    {"id": "advanced", "numeral": "IV", "title": "Advanced", "color": "#6D4FC4", "chapters": ["32-classes", "33-inheritance", "34-interfaces", "35-enums-operators", "36-lambdas", "37-generics", "38-collections", "39-exceptions", "40-performance"]},
```

- [ ] **Step 3: Run the full build (the part's PDF, H-20)**

```bash
npm run build:wasbas-manual
```
Expected: exit 0 and the lines `pdf: <N> pages, <M> bytes` and `pdf: <k> fonts embedded`; no Type 3 font for Inter (B4). `pending link` lines are expected until M9.

- [ ] **Step 4: Check freshness and run the tests**

```bash
node scripts/wasbas-manual/build.mjs --check
go test ./internal/wasbas/manual/... ./cmd/wasbas-dev -count=1
```
Expected: `wasbas-manual: up to date` and `ok` for every package.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas-manual): chapter 40, Performance and Limits and the part PDF" -- $(git status --porcelain -uall -- documentation/wasbas-manual ui/wasbas-manual | cut -c4-)
```
Expected: the commit lists the Markdown file, `manual.json` and the generated files under `ui/wasbas-manual/`, including `wasbas-handbook.pdf`. Afterwards `git status --short -- documentation/wasbas-manual ui/wasbas-manual` prints nothing.

